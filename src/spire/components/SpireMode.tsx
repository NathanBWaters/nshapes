/**
 * Starfall Summit — Root Mode Coordinator.
 *
 * Self-contained screen router for the roguelike climb:
 *   setup ⇄ map ⇄ preview ⇄ fight (shared AdventureRun!) ⇄ reward / shop /
 *   campfire / event / treasure ⇄ victory (→ Endless!) / defeat.
 *
 * Persists every decision automatically to MMKV and syncs newly discovered
 * Per-Weapon Evolutions back into Adventure Mode's shared Field Guide!
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PAPER } from '@/utils/colors';
import type { CharacterName } from '@/types';
import { band, music, setMusicEnabled, setSfxOverride, sfx } from '@/audio';
import { setAudioEnabled } from '@/utils/sounds';
import { MusicStorage, SoundStorage } from '@/utils/storage';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { loadAdventureSave, writeAdventureSave } from '@/adventure/save';
import { markCoachMarkSeen } from '@/adventure/progress';
import { WardrobeUnlockModal } from '@/components/wardrobe/WardrobeUnlockModal';
import { useCharacterLoadout } from '@/context/WardrobeContext';
import { evaluateSpireWardrobeUnlocks, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { getBiome } from '@/adventure/data/biomes';
import { battleRecord, wasFought } from '@/adventure/history';
import type { FightTape } from '@/adventure/engine/replay';
import AdventureRun from '@/adventure/components/AdventureRun';
import type { RunState } from '@/adventure/types';
import {
  commitSpireFight,
  markReplayOpened,
  rateFight,
  stageSpireFight,
  trackFight,
  type FunRating,
  type FunTag,
  type SpireFightMeta,
} from '@/analytics/fightEvent';
import {
  buildSpireWeaponBuilds,
  computeSpireSummitScaling,
  isCoopPartySize,
  SPIRE_FIGHT_FEATURES,
  spireEncounterToLevel,
  spireHeldWeapons,
  spireRunOverrides,
  spireRunToVirtualSave,
} from '../engine/bridge';
import { randomSeed } from '@/adventure/engine/rng';
import { MAX_ASCENSION } from '../data/ascensions';
import { FINAL_SUMMIT_ACT } from '../data/encounters';
import { SUMMIT_MAP_ROWS } from '../engine/mapGen';
import { useCoopSummit } from '../hooks/useCoopSummit';
import {
  campfireForge,
  campfireMeditate,
  campfireRest,
  cancelSpirePreview,
  chooseEventOption,
  claimRewardEvolution,
  claimRewardPassive,
  claimRewardSkillNode,
  claimRewardWeapon,
  claimTreasure,
  completeSpireBattle,
  createSpireRun,
  type CreateSpireRunOptions,
  enterEndlessSpire,
  equipSpireWeaponEvolution,
  finishSpireRewards,
  leaveCampfire,
  leaveEvent,
  leaveShop,
  leaveTreasure,
  reorderSpireWeapon,
  rerollRewardEvolutions,
  rerollRewardWeapons,
  resolveEventPendingForge,
  resolveEventPendingSkill,
  resolveEventPendingWeapon,
  retreatSpireBattle,
  selectSpireNode,
  shopBuyHeal,
  shopBuyUpgrade,
  shopBuyWeapon,
  shopForgeWeapon,
  shopReroll,
  shopSellWeapon,
  shopToggleLock,
  skipEventPendingWeapon,
  skipRewardEvolution,
  skipRewardPassive,
  skipRewardSkillNode,
  skipRewardWeapon,
  startSpireEncounter,
} from '../engine/runState';
import {
  loadSpireMeta,
  loadSpireRun,
  recordSpireRunEnd,
  syncSpireDiscoveriesToAdventure,
  writeSpireRun,
} from '../save';
import { extractFloorHighlight, mergeClimbHighlights } from '../engine/summitRecap';
import type { SpireLastFightSnapshot, SpireMeta, SpireRun } from '../types';
import SpireSetup from './SpireSetup';
import SpireHeader from './SpireHeader';
import SpireCoopBanner from './SpireCoopBanner';
import SpireMap from './SpireMap';
import SpireEncounterPreview from './SpireEncounterPreview';
import SpireRewardScreen from './SpireRewardScreen';
import SpireShop from './SpireShop';
import SpireCampfire from './SpireCampfire';
import SpireEvent from './SpireEvent';
import SpireTreasure from './SpireTreasure';
import SpireEndScreen from './SpireEndScreen';
import SpireBuildModal from './SpireBuildModal';
import { useSpireScreenTransition } from './SpireMotion';
import { useSpotlightOptional } from '@/spotlight';
import { submitSocialRun } from '@/social/client';
import { LocalSocialOverlay, useLocalSocialFallback } from '@/social/components/LocalSocialOverlay';
import { buildSummitSubmitRequest } from '@/social/pace';
import {
  summitDailyLeaderboardScope,
  summitStandardLeaderboardScope,
  type PaceTracePoint,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
  type SubmitRunResponse,
} from '@/social/protocol';

interface Props {
  onExit: () => void;
  autoPlayer?: boolean;
  /** Dev helper: skip setup and immediately open a fresh run */
  initialRun?: SpireRun | null;
  /** Optional URL deep-link parameters (`?mode=summit&seed=<N>&daily=YYYY-MM-DD&fighter=...&asc=...&coop=FOX7`) */
  initialSeed?: number;
  initialDaily?: boolean;
  initialDailyDate?: string;
  initialFighter?: CharacterName;
  initialAscension?: number;
  initialCoopCode?: string;
  initialCoopServer?: string;
  challengeRival?: {
    replayId: string;
    displayName: string;
    paceTrace: readonly PaceTracePoint[];
  } | null;
  onOpenLeaderboard?: (
    scope?: string,
    view?: SocialAudience,
    metric?: SocialMetric,
    options?: { lockScope?: boolean },
  ) => void;
  onWatchReplayId?: (replayId: string) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
}

const SpireMode: React.FC<Props> = ({
  onExit,
  autoPlayer,
  initialRun,
  initialSeed,
  initialDaily,
  initialDailyDate,
  initialFighter,
  initialAscension,
  initialCoopCode,
  initialCoopServer,
  challengeRival,
  onOpenLeaderboard,
  onWatchReplayId,
  onChallengeEntry,
}) => {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [prefs, setPrefs] = useState(() => {
    const adv = loadAdventureSave();
    const musicOn =
      typeof MusicStorage?.hasValue === 'function' && MusicStorage.hasValue()
        ? MusicStorage.get()
        : adv.musicOn && (typeof MusicStorage?.get === 'function' ? MusicStorage.get() : true);
    const sfxOn = typeof SoundStorage?.get === 'function' ? SoundStorage.get() : adv.musicOn;
    return { musicOn, sfxOn, effectsOn: adv.effectsOn };
  });
  const [seenCoachMarks, setSeenCoachMarks] = useState<string[]>(() => {
    try {
      return [...loadAdventureSave().seenCoachMarks];
    } catch {
      return [];
    }
  });
  const [meta, setMeta] = useState<SpireMeta>(loadSpireMeta);
  const [savedRun, setSavedRun] = useState<SpireRun | null>(() => initialRun ?? loadSpireRun());
  const [coopRun, setCoopRun] = useState<SpireRun | null>(null);
  const [inSetup, setInSetup] = useState<boolean>(() => !initialRun);
  const [coopFighter, setCoopFighter] = useState<CharacterName>(
    initialFighter ?? savedRun?.fighter ?? 'Orange Tabby'
  );
  const [coopAscension, setCoopAscension] = useState<number>(() =>
    typeof initialAscension === 'number' && Number.isFinite(initialAscension)
      ? Math.max(0, Math.min(MAX_ASCENSION, Math.floor(initialAscension)))
      : 0
  );
  const [coopSeed] = useState<number>(() =>
    typeof initialSeed === 'number' && initialSeed > 0 ? initialSeed : randomSeed()
  );
  const [buildOpen, setBuildOpen] = useState(false);
  const defaultSummitScope = useCallback(() => summitStandardLeaderboardScope(), []);
  const socialFallback = useLocalSocialFallback({
    defaultScope: defaultSummitScope,
    externalOpenLeaderboard: onOpenLeaderboard,
    externalWatchReplayId: onWatchReplayId,
    serverBaseUrl: initialCoopServer,
  });
  const [newlyUnlockedAscension, setNewlyUnlockedAscension] = useState<number | null>(null);
  const [pendingWardrobeUnlocks, setPendingWardrobeUnlocks] = useState<{
    assetKeys: WardrobeAssetKey[];
    character: CharacterName;
    eyebrow: string;
  } | null>(null);
  const [lastFight, setLastFight] = useState<SpireLastFightSnapshot | null>(null);

  // Quietly backfill any Summit cosmetics earned from prior saved runs/victories
  useEffect(() => {
    const earned = evaluateSpireWardrobeUnlocks({
      clearedAct1Boss: meta.victories > 0 || meta.bestFloor >= SUMMIT_MAP_ROWS,
      wonClimb: meta.victories > 0,
      highestAscensionCleared: meta.highestAscensionCleared,
      completedDaily: (meta.completedDailyDates?.length ?? 0) > 0,
    });
    if (earned.length > 0) {
      WardrobeStorage.unlockAssets(earned, { silent: true });
    }
  }, [meta.bestFloor, meta.victories, meta.highestAscensionCleared, meta.completedDailyDates?.length]);
  const [socialResult, setSocialResult] = useState<SubmitRunResponse | null>(null);
  const submittedRunIdRef = useRef<string | null>(null);
  const recordedRunEndKeyRef = useRef<string | null>(null);
  const wasInFightRef = useRef(false);
  const postFightMusicTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastFightFeedback, setLastFightFeedback] = useState<{
    fightId: string;
    funRating: FunRating | null;
    funTags: FunTag[];
  } | null>(null);
  const screenTx = useSpireScreenTransition({ enterOnMount: false });
  const roomTx = useSpireScreenTransition({ enterOnMount: false });
  const spotlight = useSpotlightOptional();
  const setSpotlightSpeaker = spotlight?.setSpeaker;
  const dismissSpotlight = spotlight?.dismissTransient;

  const run = coopRun ?? savedRun;
  const localWardrobe = useCharacterLoadout(run?.fighter ?? coopFighter);

  // Keep spotlight speaker matched to active Summit fighter & clear stale spotlights on phase change
  useEffect(() => {
    setSpotlightSpeaker?.(run?.fighter ?? coopFighter);
  }, [setSpotlightSpeaker, run?.fighter, coopFighter]);

  useEffect(() => {
    dismissSpotlight?.();
  }, [dismissSpotlight, inSetup, run?.phase]);

  useEffect(() => () => {
    dismissSpotlight?.();
  }, [dismissSpotlight]);

  const updateRun = useCallback((next: SpireRun | null) => {
    if (isCoopPartySize(next?.coopPartySize) || (next === null && coopRun !== null)) {
      setCoopRun(next);
      return;
    }
    setSavedRun(next);
    writeSpireRun(next);
  }, [coopRun]);

  const recordRunEndOnce = useCallback((target: SpireRun, victory: boolean) => {
    const endKey = `${target.id}:${victory ? 'victory' : 'defeat'}`;
    if (recordedRunEndKeyRef.current === endKey) return null;
    recordedRunEndKeyRef.current = endKey;
    const prevUnlocked = loadSpireMeta().highestAscensionUnlocked;
    const updated = recordSpireRunEnd(target, victory);
    setMeta(updated);
    const unlockedAsc =
      victory && !target.isDaily && updated.highestAscensionUnlocked > prevUnlocked
        ? updated.highestAscensionUnlocked
        : null;
    if (victory) {
      setNewlyUnlockedAscension(unlockedAsc);
    }
    return { updated, unlockedAsc };
  }, []);

  const handleSetCoopRun = useCallback(
    (next: SpireRun | null, opts?: { enterRun?: boolean; exitToSetup?: boolean; fromReward?: boolean }) => {
      if (opts?.fromReward) {
        commitSpireFight('spire_reward_continue');
        setLastFightFeedback(null);
      }
      if (next?.phase === 'victory') {
        recordRunEndOnce(next, true);
      }
      if (opts?.enterRun) {
        if (next && next.phase !== 'victory' && next.phase !== 'defeat') {
          recordedRunEndKeyRef.current = null;
        }
        screenTx.go(() => {
          if (next?.phase !== 'victory') setNewlyUnlockedAscension(null);
          setLastFight(null);
          setLastFightFeedback(null);
          setCoopRun(next);
          setInSetup(false);
        }, 'ascend');
        return;
      }
      if (opts?.exitToSetup) {
        recordedRunEndKeyRef.current = null;
        screenTx.go(() => {
          setNewlyUnlockedAscension(null);
          setCoopRun(null);
          setInSetup(true);
        }, 'descend');
        return;
      }
      setCoopRun(next);
    },
    [recordRunEndOnce, screenTx]
  );

  const coop = useCoopSummit({
    initialCoopCode,
    initialCoopServer,
    selectedFighter: coopFighter,
    ascension: coopAscension,
    seed: coopSeed,
    run: coopRun,
    inSetup,
    onSetCoopRun: handleSetCoopRun,
  });
  useKeepAwake(!inSetup || Boolean(coop.roomCode), 'nshapes-summit');

  // Keep partner's top banner hearts synced whenever local co-op hearts change outside combat
  useEffect(() => {
    if (coop.isCoopClimbActive && coopRun) {
      coop.syncHearts(coopRun.hearts, coopRun.maxHearts);
    }
  }, [coop.isCoopClimbActive, coopRun?.hearts, coopRun?.maxHearts, coop.syncHearts]); // eslint-disable-line react-hooks/exhaustive-deps

  useAndroidBackHandler(() => {
    if (buildOpen) {
      setBuildOpen(false);
      return true;
    }
    if (inSetup) {
      onExit();
      return true;
    }
    if (!run || run.phase === 'map' || run.phase === 'victory' || run.phase === 'defeat') {
      screenTx.go(() => {
        if (run?.phase === 'defeat' && !coopRun) setSavedRun(null);
        setInSetup(true);
      }, 'descend');
      return true;
    }
    if (run.phase === 'preview') {
      if (coop.isCoopClimbActive) {
        // Before Battle is locked in Co-Op once the party enters
        return true;
      }
      roomTx.go(() => updateRun(cancelSpirePreview(run)), 'descend');
      return true;
    }
    // Consume back during active fights/shops/rewards so players don't drop a run accidentally
    return true;
  });

  useEffect(() => {
    const unsubMusic =
      typeof MusicStorage?.subscribe === 'function'
        ? MusicStorage.subscribe(musicOn => setPrefs(prev => (prev.musicOn === musicOn ? prev : { ...prev, musicOn })))
        : undefined;
    const unsubSfx =
      typeof SoundStorage?.subscribe === 'function'
        ? SoundStorage.subscribe(sfxOn => setPrefs(prev => (prev.sfxOn === sfxOn ? prev : { ...prev, sfxOn })))
        : undefined;
    return () => {
      unsubMusic?.();
      unsubSfx?.();
    };
  }, []);

  useEffect(() => {
    setMusicEnabled(prefs.musicOn);
  }, [prefs.musicOn]);

  useEffect(() => {
    setSfxOverride(prefs.sfxOn);
  }, [prefs.sfxOn]);

  useEffect(() => () => {
    if (postFightMusicTimerRef.current) {
      clearTimeout(postFightMusicTimerRef.current);
      postFightMusicTimerRef.current = null;
    }
    commitSpireFight('spire_unmount');
    setSfxOverride(null);
    band?.setLoadoutPreview?.(null);
    band?.cushion?.(2.2);
    band?.releaseScreenMusic?.(undefined, 350);
  }, []);

  // Calm map/menu music outside combat (AdventureRun manages fight music during 'fight').
  // After leaving a completed fight, let band.finale(won)'s hall tail resolve (~2000 ms) before resuming map music.
  useEffect(() => {
    const inFight = !inSetup && Boolean(run && run.phase === 'fight');
    if (postFightMusicTimerRef.current) {
      clearTimeout(postFightMusicTimerRef.current);
      postFightMusicTimerRef.current = null;
    }
    if (inFight) {
      wasInFightRef.current = true;
      return;
    }
    const startMapMusic = () => {
      if (typeof band?.playScreenMusic === 'function') band.playScreenMusic('map');
      else music.play('map');
    };
    if (wasInFightRef.current) {
      wasInFightRef.current = false;
      // Immediately open the Tarantino muffle wide back up as Starfall Summit rewards appear!
      if (typeof band?.unmuffleMusic === 'function') band.unmuffleMusic(0.18, 0.96);
      postFightMusicTimerRef.current = setTimeout(() => {
        postFightMusicTimerRef.current = null;
        if (!band?.isPlaying) startMapMusic();
      }, 350);
      return () => {
        if (postFightMusicTimerRef.current) {
          clearTimeout(postFightMusicTimerRef.current);
          postFightMusicTimerRef.current = null;
        }
      };
    }
    startMapMusic();
  }, [inSetup, run?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Starfall Summit Before Battle (`preview`) live music escalation:
  // Enters `'intro'` spice (same BPM!) with the climber's equipped weapons calmly repeating.
  const spirePreviewWeaponsKey =
    !inSetup && run && run.phase === 'preview'
      ? run.weapons.map(id => `${id}:${run.weaponLevels[id] ?? 1}`).join('|')
      : '';
  useEffect(() => {
    if (typeof band?.setLoadoutPreview !== 'function') return;
    if (!inSetup && run && run.phase === 'preview') {
      band.setLoadoutPreview({
        phase: 'intro',
        weapons: run.weapons,
        weaponLevels: run.weaponLevels,
      });
    } else if (inSetup || !run || run.phase !== 'fight') {
      band.setLoadoutPreview(null);
    }
  }, [inSetup, run?.phase, spirePreviewWeaponsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleAudio = useCallback(() => {
    // Cycle: Music+SFX -> SFX only (music muted) -> All muted -> Music+SFX
    const nextMusic = !prefs.musicOn && !prefs.sfxOn;
    const nextSfx = prefs.musicOn && prefs.sfxOn ? true : !prefs.musicOn && !prefs.sfxOn;
    setPrefs(prev => ({ ...prev, musicOn: nextMusic, sfxOn: nextSfx }));
    setAudioEnabled(nextSfx);
    if (typeof MusicStorage?.set === 'function') MusicStorage.set(nextMusic);
    if (typeof SoundStorage?.set === 'function') SoundStorage.set(nextSfx);
    const adv = loadAdventureSave();
    if (adv.musicOn !== nextMusic) {
      writeAdventureSave({ ...adv, musicOn: nextMusic });
    }
    if (nextSfx) {
      setSfxOverride(true);
      sfx('click');
    }
  }, [prefs.musicOn, prefs.sfxOn]);

  const handleToggleEffects = useCallback(() => {
    setPrefs(prev => {
      const next = { ...prev, effectsOn: !prev.effectsOn };
      const adv = loadAdventureSave();
      writeAdventureSave({ ...adv, effectsOn: next.effectsOn });
      return next;
    });
  }, []);

  const handleStartNew = useCallback((
    fighter: CharacterName,
    ascension: number,
    seed: number,
    options?: CreateSpireRunOptions
  ) => {
    commitSpireFight('spire_new_run');
    recordedRunEndKeyRef.current = null;
    if (coopRun) coop.leaveRoom();
    const fresh = createSpireRun(fighter, ascension, seed, options);
    screenTx.go(() => {
      setNewlyUnlockedAscension(null);
      setLastFight(null);
      setLastFightFeedback(null);
      setCoopRun(null);
      setSavedRun(fresh);
      writeSpireRun(fresh);
      setInSetup(false);
    }, 'ascend');
  }, [coop, coopRun, screenTx]);

  const handleResume = useCallback(() => {
    if (savedRun) {
      if (coopRun) coop.leaveRoom();
      screenTx.go(() => {
        setNewlyUnlockedAscension(null);
        setCoopRun(null);
        setInSetup(false);
      }, 'ascend');
    }
  }, [coop, coopRun, savedRun, screenTx]);

  const handleAbandonActive = useCallback(() => {
    commitSpireFight('spire_abandon');
    updateRun(null);
    setLastFight(null);
    setLastFightFeedback(null);
  }, [updateRun]);

  const spireFightMeta = (spireRun: SpireRun, fightRun: RunState): SpireFightMeta => {
    const summitScaling = computeSpireSummitScaling(spireRun);
    const enc = spireRun.activeEncounter;
    return {
      runId: spireRun.id,
      act: spireRun.act,
      floor: spireRun.floor,
      ascension: spireRun.ascension,
      endless: spireRun.endless,
      nodeKind: enc?.kind ?? 'skirmish',
      weaponLevels: { ...spireRun.weaponLevels },
      parries: fightRun.parriesLanded,
      perfectParries: fightRun.perfectParriesLanded,
      ...(summitScaling ? { summitScaling } : {}),
      scalingPassive: spireRun.scalingPassive ?? null,
      startingHearts: spireRun.hearts,
      baseMaxHearts: spireRun.maxHearts,
      startingHints: spireRun.startingHints,
      startingGraces: spireRun.startingGraces,
      boardSize: enc?.boardSize,
      timerSec: enc ? Math.max(45, enc.timer) : undefined,
      shadingSurge: enc?.shadingSurge,
      dimensions: enc?.dimensions ?? null,
      hazards: enc?.hazards ?? null,
      parry: enc?.parry ?? enc?.foes?.[0]?.parry ?? null,
      biome: enc?.biome,
      difficulty: enc?.difficulty,
      extraEvolutionDurationMs: spireRun.extraEvolutionDurationMs,
      extraEvolutionChargeBonus: spireRun.extraEvolutionChargeBonus,
      ...(spireRun.pendingChoices ? { choices: spireRun.pendingChoices } : {}),
    };
  };

  const handleBattleFinish = useCallback((fightRun: RunState, tape: FightTape) => {
    if (!run || !run.activeEncounter) return;
    const isCoopRun = isCoopPartySize(run.coopPartySize);
    const level = spireEncounterToLevel(run, run.activeEncounter, {
      coopPartySize: run.coopPartySize,
    });
    const serverFight = isCoopRun ? coop.snapshot?.fight : null;
    const authoritativeCoopVictory =
      isCoopRun &&
      Boolean(
        (serverFight &&
          (!run.currentNodeId || serverFight.nodeId === run.currentNodeId) &&
          (serverFight.outcome === 'victory' || serverFight.bossHp <= 0)) ||
          (coop.snapshot?.phase === 'reward' &&
            (!run.currentNodeId || coop.snapshot.currentNodeId === run.currentNodeId)),
      );
    const localWon = fightRun.status === 'won' && fightRun.endReason === 'defeated';
    const effectiveFightRun: RunState =
      authoritativeCoopVictory && !localWon
        ? {
            ...fightRun,
            status: 'won',
            endReason: 'defeated',
            foeHp: 0,
            hearts: Math.max(1, fightRun.hearts ?? 1),
          }
        : fightRun;
    const won = effectiveFightRun.status === 'won' && effectiveFightRun.endReason === 'defeated';
    const at = Date.now();
    const fightId = `${at}-${tape.recording.seed}`;
    const record = {
      ...battleRecord(level, effectiveFightRun, { at, fightId }),
      outcome: (won ? 'won' : 'lost') as 'won' | 'lost',
    };
    stageSpireFight(level, effectiveFightRun, record, tape, {
      fightId,
      spire: spireFightMeta(run, effectiveFightRun),
    });
    if (effectiveFightRun.forgedEvolutions.length > 0) {
      syncSpireDiscoveriesToAdventure(effectiveFightRun.forgedEvolutions);
    }
    if (isCoopRun) {
      coop.submitFightBreakdown(effectiveFightRun, run);
    }
    const nextBase = completeSpireBattle(run, effectiveFightRun);
    const floorHighlight = extractFloorHighlight(effectiveFightRun, {
      floor: run.floor,
      act: run.act,
      enemyName: run.activeEncounter.name ?? effectiveFightRun.foeName ?? 'Foe',
      isBoss: run.activeEncounter.kind === 'boss',
      isElite: run.activeEncounter.kind === 'elite',
      won,
    });
    const climbHighlights = mergeClimbHighlights(nextBase.climbHighlights, floorHighlight);
    const next: SpireRun = { ...nextBase, climbHighlights };
    const snapshot: SpireLastFightSnapshot = {
      run: effectiveFightRun,
      weapons: spireHeldWeapons(run),
      builds: buildSpireWeaponBuilds(run),
      fightId,
      recording: tape.recording,
      level,
      saveSnapshot: spireRunToVirtualSave(run),
    };
    screenTx.go(() => {
      setLastFightFeedback({ fightId, funRating: null, funTags: [] });
      setLastFight(snapshot);
      if (next.phase === 'defeat') {
        recordRunEndOnce(next, false);
        if (next.isDaily) {
          const newly = WardrobeStorage.unlockAssets(
            evaluateSpireWardrobeUnlocks({ completedDaily: true })
          );
          if (newly.length > 0) {
            setPendingWardrobeUnlocks({
              assetKeys: newly,
              character: next.fighter,
              eyebrow: 'DAILY SUMMIT REWARD',
            });
          }
        }
        if (isCoopRun) {
          setCoopRun(next);
        } else {
          writeSpireRun(null);
          setSavedRun(next);
        }
      } else {
        if (won && run.activeEncounter?.kind === 'boss' && run.act === 1) {
          const newly = WardrobeStorage.unlockAssets(
            evaluateSpireWardrobeUnlocks({ clearedAct1Boss: true })
          );
          if (newly.length > 0) {
            setPendingWardrobeUnlocks({
              assetKeys: newly,
              character: next.fighter,
              eyebrow: 'ACT 1 BOSS REWARD',
            });
          }
        }
        updateRun(next);
      }
    }, 'ascend');
  }, [coop, recordRunEndOnce, run, screenTx, updateRun]);

  // Submit completed Starfall Summit run once when victory/defeat is reached
  useEffect(() => {
    if (!run || (run.phase !== 'victory' && run.phase !== 'defeat')) return;
    if (submittedRunIdRef.current === `${run.id}:${run.phase}`) return;
    submittedRunIdRef.current = `${run.id}:${run.phase}`;
    const submitReq = buildSummitSubmitRequest({
      spireRun: run,
      victory: run.phase === 'victory',
      lastFight,
      challengedReplayId: challengeRival?.replayId,
    });
    void submitSocialRun(submitReq, { serverBaseUrl: initialCoopServer }).then(res => {
      if (res.ok) setSocialResult(res.data);
    });
  }, [run, lastFight, challengeRival?.replayId, initialCoopServer]);

  const handleRateFun = useCallback((rating: FunRating | null, tags: FunTag[]) => {
    setLastFightFeedback(prev => {
      if (!prev) return prev;
      rateFight(prev.fightId, { funRating: rating, funTags: tags }, { source: 'spire' });
      return { ...prev, funRating: rating, funTags: tags };
    });
  }, []);

  const handleReplayOpened = useCallback(() => {
    if (lastFightFeedback) markReplayOpened(lastFightFeedback.fightId);
  }, [lastFightFeedback]);

  const handleFinishRewards = useCallback(() => {
    if (!run) return;
    if (coop.isCoopClimbActive && run.reward) {
      const nextPhase =
        run.reward.isActBoss && run.act === FINAL_SUMMIT_ACT && !run.endless ? 'victory' : 'map';
      const nextAct = run.reward.isActBoss && nextPhase === 'map' ? run.act + 1 : run.act;
      coop.markPhaseReady(nextPhase, { act: nextAct, floor: run.floor });
      return;
    }
    const next = finishSpireRewards(run);
    if (next.phase === 'victory') {
      screenTx.go(() => {
        const recorded = recordRunEndOnce(next, true);
        const updated = recorded?.updated ?? loadSpireMeta();
        const newly = WardrobeStorage.unlockAssets(
          evaluateSpireWardrobeUnlocks({
            clearedAct1Boss: true,
            wonClimb: true,
            highestAscensionCleared: updated.highestAscensionCleared,
            completedDaily: Boolean(next.isDaily || (updated.completedDailyDates?.length ?? 0) > 0),
          })
        );
        if (newly.length > 0) {
          setPendingWardrobeUnlocks({
            assetKeys: newly,
            character: next.fighter,
            eyebrow: next.isDaily ? 'DAILY SUMMIT VICTORY' : 'STARFALL SUMMIT VICTORY',
          });
        }
        updateRun(next);
      }, 'ascend');
    } else {
      const ascendingAct = next.act > run.act;
      roomTx.go(() => {
        commitSpireFight('spire_reward_continue');
        setLastFightFeedback(null);
        updateRun(next);
      }, ascendingAct ? 'ascend' : 'descend');
    }
  }, [coop, recordRunEndOnce, run, screenTx, roomTx, updateRun]);

  const handleCoachMarkSeen = useCallback((key: string) => {
    setSeenCoachMarks(prev => (prev.includes(key) ? prev : [...prev, key]));
    try {
      const adv = loadAdventureSave();
      const next = markCoachMarkSeen(adv, key);
      if (next !== adv) writeAdventureSave(next);
    } catch {
      // storage unavailable
    }
  }, []);

  const activeLevel = useMemo(
    () =>
      run && run.activeEncounter
        ? spireEncounterToLevel(run, run.activeEncounter, { coopPartySize: run.coopPartySize })
        : null,
    [run]
  );
  const virtualSave = useMemo(() => {
    if (!run) return null;
    const base = spireRunToVirtualSave(run, prefs);
    if (seenCoachMarks.length === 0) return base;
    return {
      ...base,
      seenCoachMarks: Array.from(new Set([...base.seenCoachMarks, ...seenCoachMarks])),
    };
  }, [run, prefs, seenCoachMarks]);
  const overrides = useMemo(
    () => (run ? spireRunOverrides(run) : undefined),
    [run]
  );

  const maxSelectableAsc = Math.max(
    1,
    meta.highestAscensionUnlocked,
    typeof initialAscension === 'number' ? Math.min(MAX_ASCENSION, initialAscension) : 0
  );

  let screenContent: React.ReactNode;

  if (inSetup || !run) {
    screenContent = (
      <SpireSetup
        activeRun={savedRun}
        meta={meta}
        initialTab={initialDaily ? 'daily' : 'standard'}
        initialSeed={initialSeed}
        initialFighter={initialFighter}
        initialAscension={initialAscension}
        initialDailyDate={initialDailyDate}
        initialCoopCode={initialCoopCode}
        coopLobbyProps={{
          roomCode: coop.roomCode,
          connectionState: coop.connectionState,
          errorMessage: coop.errorMessage,
          isHost: coop.isHost,
          localPlayer: coop.localPlayer,
          allyPlayer: coop.allyPlayer,
          allyPlayers: coop.allyPlayers,
          selectedFighter: coopFighter,
          fighterWins: meta.fighterWins,
          ascension: coop.roomCode && coop.snapshot ? coop.snapshot.ascension : coopAscension,
          maxSelectableAsc,
          initialCoopCode,
          coopServer: initialCoopServer,
          canStartClimb: coop.canStartClimb,
          onSelectFighter: next => {
            setCoopFighter(next);
            coop.updateFighter(next);
          },
          onChangeAscension: next => {
            setCoopAscension(next);
            coop.updateAscension(next);
          },
          onCreateRoom: () => { void coop.createRoom(); },
          onJoinRoom: code => coop.joinRoom(code),
          onLeaveRoom: () => coop.leaveRoom(),
          onToggleReady: () => coop.toggleLobbyReady(),
          onStartClimb: () => coop.startDuoClimb(),
        }}
        onStartNew={handleStartNew}
        onResume={handleResume}
        onAbandonActive={handleAbandonActive}
        socialServerBaseUrl={initialCoopServer}
        onOpenLeaderboard={socialFallback.openLeaderboard}
        onWatchReplayId={socialFallback.watchReplayId}
        onChallengeEntry={onChallengeEntry}
        onExit={() => {
          coop.leaveRoom();
          band?.setLoadoutPreview?.(null);
          band?.cushion?.(2.2);
          band?.releaseScreenMusic?.(undefined, 350);
          onExit();
        }}
      />
    );
  } else if (run.phase === 'fight' && activeLevel && virtualSave && run.activeEncounter) {
    const enc = run.activeEncounter;
    const floorLabel = run.endless ? `Endless Act ${run.act} · Fl ${run.floor}` : `Floor ${run.floor}`;
    const nodeLabel =
      enc.kind === 'boss'
        ? run.endless
          ? 'Act Boss'
          : 'Final Boss'
        : enc.kind === 'elite'
          ? 'Elite'
          : 'Battle';
    const fightSeed = (
      run.seed ^
      (run.floor * 7919) ^
      (run.act * 104729) ^
      ((run.retreats ?? 0) * 2654435761)
    ) >>> 0;
    const isLastHeart = run.hearts <= 1;
    screenContent = (
      <AdventureRun
        key={`spire-fight-${run.act}-${run.floor}-${enc.id}-${run.retreats ?? 0}`}
        level={activeLevel}
        save={virtualSave}
        seed={fightSeed}
        autoPlayer={autoPlayer}
        coopSession={coop.combatSession}
        onFinish={(fightRun, tape) => handleBattleFinish(fightRun, tape)}
        onQuit={(fightRun, tape) => {
          // Record retreats once a move was made, then charge 1 ♥ (or forfeit on 1 ♥) so combat cannot be save-scummed
          if (wasFought(fightRun)) {
            const at = Date.now();
            const fightId = `${at}-${tape.recording.seed}`;
            const record = battleRecord(activeLevel, fightRun, { at, left: true, fightId });
            trackFight(activeLevel, fightRun, record, tape, {
              fightId,
              spire: spireFightMeta(run, fightRun),
            });
          }
          // Retreat skips band.finale(), so keep the live beat grid flowing smoothly into preview/map
          wasInFightRef.current = false;
          band?.cushion?.(2.2);
          if (isCoopPartySize(run.coopPartySize)) {
            coop.leaveRoom();
            return;
          }
          const next = retreatSpireBattle(run, fightRun.foeName);
          screenTx.go(() => {
            if (next.phase === 'defeat') {
              setLastFight(null);
              setLastFightFeedback(null);
              recordRunEndOnce(next, false);
              writeSpireRun(null);
              setSavedRun(next);
            } else {
              updateRun(next);
            }
          }, 'descend');
        }}
        onRestart={() => {}}
        onCoachMarkSeen={handleCoachMarkSeen}
        effects={prefs.effectsOn && !reducedMotion}
        onToggleEffects={reducedMotion ? undefined : handleToggleEffects}
        runOverrides={overrides}
        featuresOverride={new Set(SPIRE_FIGHT_FEATURES)}
        challengeRival={challengeRival}
        chrome={{
          statusBanner: {
            icon: isCoopPartySize(run.coopPartySize) ? 'lorc/two-shadows' : 'lorc/mountaintop',
            text:
              isCoopPartySize(run.coopPartySize) && run.coopRoomCode
                ? `${run.coopPartySize}P ${run.coopRoomCode} · ${floorLabel} · ${nodeLabel}`
                : `${floorLabel} · ${nodeLabel}`,
            testID: 'run-spire-bar',
          },
          pauseSubtitle: `${floorLabel} · ${enc.name}`,
          alwaysShowHudStats: true,
          allowRestart: false,
          requireKnockoutToWin: true,
          starlessVictory: true,
          isEliteEncounter: enc.kind === 'elite',
          quitLabel: isCoopPartySize(run.coopPartySize) ? 'Leave Co-Op Climb' : isLastHeart ? 'Forfeit Run' : 'Retreat (−1 ♥)',
          quitHint:
            isCoopPartySize(run.coopPartySize)
              ? 'Disconnects from your Co-Op Room and returns to Setup.'
              : isLastHeart
                ? 'You are at 1 ♥ — retreating ends this climb.'
                : 'Costs 1 ♥ and reshuffles the board before returning to briefing.',
        }}
      />
    );
  } else if (run.phase === 'victory' || run.phase === 'defeat') {
    const resolvedClimbHighlights =
      isCoopPartySize(run.coopPartySize) &&
      coop.climbHighlights &&
      coop.climbHighlights.floors.length >= (run.climbHighlights?.floors.length ?? 0)
        ? coop.climbHighlights
        : run.climbHighlights;
    screenContent = (
      <SpireEndScreen
        run={run}
        victory={run.phase === 'victory'}
        newlyUnlockedAscension={newlyUnlockedAscension}
        lastFight={lastFight}
        climbHighlights={resolvedClimbHighlights}
        coopClimbComparison={coop.climbComparison}
        coopLastFightComparison={coop.lastFightComparison}
        coopBreakdowns={coop.lastFightBreakdowns}
        coopPlayers={coop.snapshot?.players ?? null}
        coopLocalPlayerId={coop.localPlayer?.playerId}
        localPlayerName={coop.localPlayer?.name}
        localWardrobe={localWardrobe}
        funRating={lastFightFeedback?.funRating ?? null}
        funTags={lastFightFeedback?.funTags}
        onRateFun={lastFightFeedback ? handleRateFun : undefined}
        onReplayOpened={handleReplayOpened}
        socialResult={socialResult}
        socialServerBaseUrl={initialCoopServer}
        onOpenLeaderboard={() =>
          socialFallback.openLeaderboard(
            run.isDaily && run.dailyDate
              ? summitDailyLeaderboardScope(run.dailyDate)
              : summitStandardLeaderboardScope(),
            undefined,
            undefined,
            { lockScope: true },
          )
        }
        onWatchRival={socialFallback.watchReplayId}
        onRematchRival={
          socialResult?.rival && onChallengeEntry
            ? () => onChallengeEntry(socialResult.rival!.entry)
            : undefined
        }
        onEnterEndless={
          run.phase === 'victory' && !isCoopPartySize(run.coopPartySize)
            ? () => {
                screenTx.go(() => {
                  commitSpireFight('spire_enter_endless');
                  setNewlyUnlockedAscension(null);
                  setLastFightFeedback(null);
                  updateRun(enterEndlessSpire(run));
                }, 'ascend');
              }
            : undefined
        }
        onNewRun={() => {
          screenTx.go(() => {
            commitSpireFight('spire_end_new_run');
            setLastFightFeedback(null);
            if (isCoopPartySize(run.coopPartySize)) {
              coop.leaveRoom();
            } else {
              writeSpireRun(null);
              setSavedRun(null);
              setInSetup(true);
            }
          }, 'descend');
        }}
        onExitToMenu={() => {
          commitSpireFight('spire_end_exit');
          setLastFightFeedback(null);
          if (isCoopPartySize(run.coopPartySize)) {
            coop.leaveRoom();
          } else if (run.phase === 'victory' || run.phase === 'defeat') {
            writeSpireRun(null);
            setSavedRun(null);
          }
          band?.setLoadoutPreview?.(null);
          band?.cushion?.(2.2);
          band?.releaseScreenMusic?.(undefined, 350);
          onExit();
        }}
      />
    );
  } else {
    const roomBg =
      run.phase === 'map' || run.phase === 'preview'
        ? getBiome(run.map.biome).colors.sky
        : '#2B2118';
    const usesShellBottomInset = run.phase === 'reward';
    screenContent = (
      <View
        style={[
          st.root,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
            paddingBottom: usesShellBottomInset ? 0 : insets.bottom,
            backgroundColor: roomBg,
          },
        ]}
      >
        <SpireHeader
          run={run}
          musicOn={prefs.musicOn}
          sfxOn={prefs.sfxOn}
          onToggleAudio={handleToggleAudio}
          onOpenBuild={() => setBuildOpen(true)}
          onExitToMenu={() => {
            screenTx.go(() => {
              commitSpireFight('spire_header_exit');
              setLastFightFeedback(null);
              if (isCoopPartySize(run.coopPartySize)) {
                coop.leaveRoom();
              } else {
                writeSpireRun(run);
                setInSetup(true);
              }
            }, 'descend');
          }}
        />

        {coop.isCoopClimbActive && coop.roomCode && (
          <SpireCoopBanner
            roomCode={coop.roomCode}
            connectionState={coop.connectionState}
            ally={coop.allyPlayer}
            allies={coop.allyPlayers}
            allyPhaseReady={coop.allyPhaseReady}
            phaseReadyByPlayer={coop.phaseReadyByPlayer}
            notice={coop.notice}
            errorMessage={coop.errorMessage}
            onReconnect={coop.reconnectRoom}
            canContinueWithoutOffline={coop.canContinueWithoutOffline}
            onContinueWithoutOffline={coop.continueWithoutOffline}
          />
        )}

        <Animated.View
          style={[st.roomViewport, roomTx.style]}
          pointerEvents={roomTx.leaving ? 'none' : 'auto'}
        >
          {run.phase === 'map' && (
            <SpireMap
              run={run}
              coopVotes={coop.mapVotes}
              onSelectNode={nodeId => {
                if (coop.isCoopClimbActive) {
                  coop.voteMapNode(nodeId);
                  return;
                }
                roomTx.go(() => updateRun(selectSpireNode(run, nodeId)), 'ascend');
              }}
              onReorderWeapon={(from, to) => updateRun(reorderSpireWeapon(run, from, to))}
              onSelectEvolution={(weaponId, evoId) => updateRun(equipSpireWeaponEvolution(run, weaponId, evoId))}
            />
          )}

          {run.phase === 'preview' && run.activeEncounter && (
            <SpireEncounterPreview
              run={run}
              encounter={run.activeEncounter}
              coopReady={coop.phaseReadyBarrier}
              onFight={() => {
                if (coop.isCoopClimbActive) {
                  coop.markPhaseReady('fight');
                  return;
                }
                screenTx.go(() => updateRun(startSpireEncounter(run)), 'ascend');
              }}
              onInspectBuild={() => setBuildOpen(true)}
              onReorderWeapon={(from, to) => updateRun(reorderSpireWeapon(run, from, to))}
              onSelectEvolution={(weaponId, evoId) => updateRun(equipSpireWeaponEvolution(run, weaponId, evoId))}
              onBack={
                coop.isCoopClimbActive
                  ? undefined
                  : run.prevNodeId !== undefined
                    ? () => roomTx.go(() => updateRun(cancelSpirePreview(run)), 'descend')
                    : undefined
              }
            />
          )}

          {run.phase === 'reward' && run.reward && (
            <SpireRewardScreen
              run={run}
              reward={run.reward}
              lastFight={lastFight}
              funRating={lastFightFeedback?.funRating ?? null}
              funTags={lastFightFeedback?.funTags}
              onRateFun={lastFightFeedback ? handleRateFun : undefined}
              onReplayOpened={handleReplayOpened}
              onClaimWeapon={(idx, replaceId) => updateRun(claimRewardWeapon(run, idx, replaceId))}
              onRerollWeapons={() => updateRun(rerollRewardWeapons(run))}
              onSkipWeapon={() => updateRun(skipRewardWeapon(run))}
              onClaimSkill={id => updateRun(claimRewardSkillNode(run, id))}
              onSkipSkill={() => updateRun(skipRewardSkillNode(run))}
              onClaimEvolution={evoId => updateRun(claimRewardEvolution(run, evoId))}
              onRerollEvolutions={() => updateRun(rerollRewardEvolutions(run))}
              onSkipEvolution={() => updateRun(skipRewardEvolution(run))}
              onClaimPassive={passiveId => updateRun(claimRewardPassive(run, passiveId))}
              onSkipPassive={() => updateRun(skipRewardPassive(run))}
              onReorderWeapon={(from, to) => updateRun(reorderSpireWeapon(run, from, to))}
              onSelectEvolution={(weaponId, evoId) => updateRun(equipSpireWeaponEvolution(run, weaponId, evoId))}
              coopReady={coop.rewardReadyBarrier}
              coopComparison={coop.lastFightComparison}
              coopBreakdowns={coop.lastFightBreakdowns}
              coopLocalPlayerId={coop.localPlayer?.playerId}
              onContinue={handleFinishRewards}
            />
          )}

          {run.phase === 'shop' && run.shop && (
            <SpireShop
              run={run}
              shop={run.shop}
              coopShop={coop.shopConfig}
              onBuyWeapon={(idx, replaceId) => updateRun(shopBuyWeapon(run, idx, replaceId))}
              onBuyUpgrade={idx => updateRun(shopBuyUpgrade(run, idx))}
              onBuyHeal={() => updateRun(shopBuyHeal(run))}
              onForgeWeapon={wId => updateRun(shopForgeWeapon(run, wId))}
              onReroll={() => updateRun(shopReroll(run))}
              onToggleLock={(kind, idx) => updateRun(shopToggleLock(run, kind, idx))}
              onSellWeapon={wId => updateRun(shopSellWeapon(run, wId))}
              onReorderWeapon={(from, to) => updateRun(reorderSpireWeapon(run, from, to))}
              onSelectEvolution={(weaponId, evoId) => updateRun(equipSpireWeaponEvolution(run, weaponId, evoId))}
              onLeave={() => {
                if (coop.isCoopClimbActive) {
                  coop.markPhaseReady('map');
                  return;
                }
                roomTx.go(() => updateRun(leaveShop(run)), 'descend');
              }}
            />
          )}

          {run.phase === 'campfire' && run.campfire && (
            <SpireCampfire
              run={run}
              campfire={run.campfire}
              coopCampfire={coop.campfireConfig}
              onRest={() => updateRun(campfireRest(run))}
              onForge={wId => updateRun(campfireForge(run, wId))}
              onMeditate={nodeId => updateRun(campfireMeditate(run, nodeId))}
              onReorderWeapon={(from, to) => updateRun(reorderSpireWeapon(run, from, to))}
              onSelectEvolution={(weaponId, evoId) => updateRun(equipSpireWeaponEvolution(run, weaponId, evoId))}
              onLeave={() => {
                if (coop.isCoopClimbActive) {
                  coop.markPhaseReady('map');
                  return;
                }
                roomTx.go(() => updateRun(leaveCampfire(run)), 'descend');
              }}
            />
          )}

          {run.phase === 'event' && run.event && (
            <SpireEvent
              run={run}
              eventState={run.event}
              coopReady={coop.phaseReadyBarrier}
              onChoose={optId => updateRun(chooseEventOption(run, optId))}
              onPickWeapon={(idx, replaceId) => updateRun(resolveEventPendingWeapon(run, idx, replaceId))}
              onSkipWeapon={() => updateRun(skipEventPendingWeapon(run))}
              onPickSkill={id => updateRun(resolveEventPendingSkill(run, id))}
              onPickForge={wId => updateRun(resolveEventPendingForge(run, wId))}
              onLeave={() => {
                if (coop.isCoopClimbActive) {
                  coop.markPhaseReady('map');
                  return;
                }
                const next = leaveEvent(run);
                roomTx.go(() => updateRun(next), next.phase === 'preview' ? 'ascend' : 'descend');
              }}
            />
          )}

          {run.phase === 'treasure' && run.treasure && (
            <SpireTreasure
              run={run}
              treasure={run.treasure}
              coopReady={coop.phaseReadyBarrier}
              onClaim={(choice, replaceId) => updateRun(claimTreasure(run, choice, replaceId))}
              onLeave={() => {
                if (coop.isCoopClimbActive) {
                  coop.markPhaseReady('map');
                  return;
                }
                roomTx.go(() => updateRun(leaveTreasure(run)), 'descend');
              }}
            />
          )}
        </Animated.View>

        <SpireBuildModal
          visible={buildOpen}
          run={run}
          onReorderWeapon={(from, to) => updateRun(reorderSpireWeapon(run, from, to))}
          onSelectEvolution={(weaponId, evoId) => updateRun(equipSpireWeaponEvolution(run, weaponId, evoId))}
          onClose={() => setBuildOpen(false)}
        />
      </View>
    );
  }

  return (
    <View style={st.shell}>
      <Animated.View
        style={[st.screenWrap, screenTx.style]}
        pointerEvents={screenTx.leaving ? 'none' : 'auto'}
      >
        {screenContent}
      </Animated.View>
      <LocalSocialOverlay
        modalRequest={socialFallback.modalRequest}
        spectatorReplay={socialFallback.spectatorReplay}
        serverBaseUrl={initialCoopServer}
        onWatchReplay={socialFallback.openReplay}
        onChallengeEntry={onChallengeEntry}
        onCloseLeaderboard={socialFallback.closeLeaderboard}
        onCloseReplay={socialFallback.closeReplay}
      />
      <WardrobeUnlockModal
        visible={Boolean(pendingWardrobeUnlocks)}
        assetKeys={pendingWardrobeUnlocks?.assetKeys ?? []}
        character={pendingWardrobeUnlocks?.character ?? run?.fighter ?? coopFighter}
        eyebrow={pendingWardrobeUnlocks?.eyebrow}
        onClose={() => setPendingWardrobeUnlocks(null)}
      />
    </View>
  );
};

const st = StyleSheet.create({
  shell: { flex: 1, backgroundColor: PAPER.walnut, overflow: 'hidden' },
  screenWrap: { flex: 1 },
  root: { flex: 1, backgroundColor: PAPER.walnut },
  roomViewport: { flex: 1, overflow: 'hidden' },
});

export default SpireMode;
