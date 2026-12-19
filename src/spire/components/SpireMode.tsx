/**
 * Starfall Summit — Root Mode Coordinator.
 * Self-contained screen router: setup ⇄ map ⇄ preview ⇄ fight (AdventureRun)
 * ⇄ reward / shop / campfire / event / treasure ⇄ victory (→ Endless!) / defeat.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PAPER } from '@/utils/colors';
import type { CharacterName } from '@/types';
import { band, music, setMusicEnabled, setSfxOverride, sfx, unlockAudio } from '@/audio';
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
import { commitSpireFight, markReplayOpened, rateFight, stageSpireFight, trackFight, type FunRating, type FunTag, type SpireFightMeta } from '@/analytics/fightEvent';
import {
  buildSpireWeaponBuilds, computeSpireSummitScaling, isCoopPartySize, SPIRE_FIGHT_FEATURES,
  spireEncounterToLevel, spireHeldWeapons, spireRunOverrides, spireRunToVirtualSave,
} from '../engine/bridge';
import { randomSeed } from '@/adventure/engine/rng';
import { MAX_ASCENSION } from '../data/ascensions';
import { FINAL_SUMMIT_ACT } from '../data/encounters';
import { SUMMIT_MAP_ROWS } from '../engine/mapGen';
import { useCoopSummit } from '../hooks/useCoopSummit';
import * as RunStateOps from '../engine/runState';
import { clearRecordedSpireRunOutcomes, loadSpireMeta, loadSpireRun, recordSpireRunEnd, syncSpireDiscoveriesToAdventure, writeSpireRun } from '../save';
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
  summitDailyLeaderboardScope, summitStandardLeaderboardScope,
  type PaceTracePoint, type SocialAudience, type SocialLeaderboardEntry, type SocialMetric, type SubmitRunResponse,
} from '@/social/protocol';

interface Props {
  onExit: () => void;
  autoPlayer?: boolean;
  initialRun?: SpireRun | null;
  initialSeed?: number;
  initialDaily?: boolean;
  initialDailyDate?: string;
  initialFighter?: CharacterName;
  initialAscension?: number;
  initialCoopCode?: string;
  initialCoopServer?: string;
  challengeRival?: { replayId: string; displayName: string; paceTrace: readonly PaceTracePoint[] } | null;
  onOpenLeaderboard?: (scope?: string, view?: SocialAudience, metric?: SocialMetric, options?: { lockScope?: boolean }) => void;
  onWatchReplayId?: (replayId: string) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
}

const releaseSummitMusic = () => {
  band?.setLoadoutPreview?.(null);
  band?.cushion?.(2.2);
  band?.releaseScreenMusic?.(undefined, 350);
};

const buildSpireFightMeta = (spireRun: SpireRun, fightRun: RunState): SpireFightMeta => {
  const summitScaling = computeSpireSummitScaling(spireRun);
  const enc = spireRun.activeEncounter;
  return {
    runId: spireRun.id, act: spireRun.act, floor: spireRun.floor, ascension: spireRun.ascension,
    endless: spireRun.endless, nodeKind: enc?.kind ?? 'skirmish', weaponLevels: { ...spireRun.weaponLevels },
    parries: fightRun.parriesLanded, perfectParries: fightRun.perfectParriesLanded,
    ...(summitScaling ? { summitScaling } : {}),
    startingHearts: spireRun.hearts, baseMaxHearts: spireRun.maxHearts, startingHints: spireRun.startingHints,
    boardSize: enc?.boardSize, timerSec: enc ? Math.max(45, enc.timer) : undefined,
    shadingSurge: enc?.shadingSurge, dimensions: enc?.dimensions ?? null, hazards: enc?.hazards ?? null,
    parry: enc?.parry ?? enc?.foes?.[0]?.parry ?? null, biome: enc?.biome, difficulty: enc?.difficulty,
    extraEvolutionDurationMs: spireRun.extraEvolutionDurationMs,
    extraEvolutionChargeBonus: spireRun.extraEvolutionChargeBonus,
    ...(spireRun.pendingChoices ? { choices: spireRun.pendingChoices } : {}),
  };
};

const SpireMode: React.FC<Props> = ({
  onExit, autoPlayer, initialRun, initialSeed, initialDaily, initialDailyDate, initialFighter,
  initialAscension, initialCoopCode, initialCoopServer, challengeRival,
  onOpenLeaderboard, onWatchReplayId, onChallengeEntry,
}) => {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [prefs, setPrefs] = useState(() => {
    const adv = loadAdventureSave();
    const musicOn = typeof MusicStorage?.hasValue === 'function' && MusicStorage.hasValue()
      ? MusicStorage.get()
      : adv.musicOn && (typeof MusicStorage?.get === 'function' ? MusicStorage.get() : true);
    const sfxOn = typeof SoundStorage?.get === 'function' ? SoundStorage.get() : adv.musicOn;
    return { musicOn, sfxOn, effectsOn: adv.effectsOn };
  });
  const [seenCoachMarks, setSeenCoachMarks] = useState<string[]>(() => {
    try { return [...loadAdventureSave().seenCoachMarks]; } catch { return []; }
  });
  const [meta, setMeta] = useState<SpireMeta>(loadSpireMeta);
  const [savedRun, setSavedRun] = useState<SpireRun | null>(() => initialRun ?? loadSpireRun());
  const [coopRun, setCoopRun] = useState<SpireRun | null>(null);
  const [inSetup, setInSetup] = useState<boolean>(() => !initialRun);
  const [coopFighter, setCoopFighter] = useState<CharacterName>(initialFighter ?? savedRun?.fighter ?? 'Orange Tabby');
  const [coopAscension, setCoopAscension] = useState<number>(() =>
    typeof initialAscension === 'number' && Number.isFinite(initialAscension) ? Math.max(0, Math.min(MAX_ASCENSION, Math.floor(initialAscension))) : 0,
  );
  const [coopSeed] = useState<number>(() => (typeof initialSeed === 'number' && initialSeed > 0 ? initialSeed : randomSeed()));
  const [buildOpen, setBuildOpen] = useState(false);
  const defaultSummitScope = useCallback(() => summitStandardLeaderboardScope(), []);
  const socialFallback = useLocalSocialFallback({
    defaultScope: defaultSummitScope, externalOpenLeaderboard: onOpenLeaderboard,
    externalWatchReplayId: onWatchReplayId, serverBaseUrl: initialCoopServer,
  });
  const [newlyUnlockedAscension, setNewlyUnlockedAscension] = useState<number | null>(null);
  const [pendingWardrobeUnlocks, setPendingWardrobeUnlocks] = useState<{ assetKeys: WardrobeAssetKey[]; character: CharacterName; eyebrow: string } | null>(null);
  const [lastFight, setLastFight] = useState<SpireLastFightSnapshot | null>(null);
  const [socialResult, setSocialResult] = useState<SubmitRunResponse | null>(null);
  const [lastFightFeedback, setLastFightFeedback] = useState<{ fightId: string; funRating: FunRating | null; funTags: FunTag[] } | null>(null);

  const submittedRunIdRef = useRef<string | null>(null);
  const recordedRunEndKeyRef = useRef<string | null>(null);
  const wasInFightRef = useRef(false);
  const postFightMusicTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const screenTx = useSpireScreenTransition({ enterOnMount: false });
  const roomTx = useSpireScreenTransition({ enterOnMount: false });
  const spotlight = useSpotlightOptional();
  const setSpotlightSpeaker = spotlight?.setSpeaker;
  const dismissSpotlight = spotlight?.dismissTransient;

  const run = coopRun ?? savedRun;
  const localWardrobe = useCharacterLoadout(run?.fighter ?? coopFighter);

  const maybeNotifyWardrobeUnlocks = useCallback((criteria: Parameters<typeof evaluateSpireWardrobeUnlocks>[0], character: CharacterName, eyebrow: string) => {
    const newly = WardrobeStorage.unlockAssets(evaluateSpireWardrobeUnlocks(criteria));
    if (newly.length > 0) setPendingWardrobeUnlocks({ assetKeys: newly, character, eyebrow });
  }, []);

  useEffect(() => {
    const earned = evaluateSpireWardrobeUnlocks({
      clearedAct1Boss: meta.victories > 0 || meta.bestFloor >= SUMMIT_MAP_ROWS,
      wonClimb: meta.victories > 0,
      highestAscensionCleared: meta.highestAscensionCleared,
      completedDaily: (meta.completedDailyDates?.length ?? 0) > 0,
    });
    if (earned.length > 0) WardrobeStorage.unlockAssets(earned, { silent: true });
  }, [meta.bestFloor, meta.victories, meta.highestAscensionCleared, meta.completedDailyDates?.length]);

  useEffect(() => { setSpotlightSpeaker?.(run?.fighter ?? coopFighter); }, [setSpotlightSpeaker, run?.fighter, coopFighter]);
  useEffect(() => { dismissSpotlight?.(); }, [dismissSpotlight, inSetup, run?.phase]);
  useEffect(() => () => { dismissSpotlight?.(); }, [dismissSpotlight]);

  const updateRun = useCallback((next: SpireRun | null) => {
    if (isCoopPartySize(next?.coopPartySize) || (next === null && coopRun !== null)) { setCoopRun(next); return; }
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
    const unlockedAsc = victory && !target.isDaily && updated.highestAscensionUnlocked > prevUnlocked ? updated.highestAscensionUnlocked : null;
    if (victory) setNewlyUnlockedAscension(unlockedAsc);
    return { updated, unlockedAsc };
  }, []);

  const coopRunRef = useRef<SpireRun | null>(coopRun);
  coopRunRef.current = coopRun;

  const handleSetCoopRun = useCallback((next: SpireRun | null, opts?: { enterRun?: boolean; exitToSetup?: boolean; fromReward?: boolean }) => {
    if (opts?.fromReward) { commitSpireFight('spire_reward_continue'); setLastFightFeedback(null); }
    if (next?.phase === 'victory') recordRunEndOnce(next, true);
    else if (next?.phase === 'defeat') recordRunEndOnce(next, false);
    if (opts?.enterRun) {
      if (next && next.phase !== 'victory' && next.phase !== 'defeat') {
        recordedRunEndKeyRef.current = null;
        submittedRunIdRef.current = null;
        setSocialResult(null);
      }
      screenTx.go(() => {
        if (next?.phase !== 'victory') setNewlyUnlockedAscension(null);
        setLastFight(null); setLastFightFeedback(null); setCoopRun(next); setInSetup(false);
      }, 'ascend');
      return;
    }
    if (opts?.exitToSetup) {
      recordedRunEndKeyRef.current = null;
      submittedRunIdRef.current = null;
      setSocialResult(null);
      screenTx.go(() => { setNewlyUnlockedAscension(null); setCoopRun(null); setInSetup(true); }, 'descend');
      return;
    }
    const prev = coopRunRef.current;
    if (next && prev && next.phase !== prev.phase) {
      const dir = next.phase === 'map' && next.act <= prev.act ? 'descend' : 'ascend';
      const isFullScreenPhase =
        next.phase === 'fight' || next.phase === 'victory' || next.phase === 'defeat' ||
        prev.phase === 'fight' || prev.phase === 'victory' || prev.phase === 'defeat';
      (isFullScreenPhase ? screenTx : roomTx).go(() => setCoopRun(next), dir);
      return;
    }
    setCoopRun(next);
  }, [recordRunEndOnce, screenTx, roomTx]);

  const coop = useCoopSummit({
    initialCoopCode, initialCoopServer, selectedFighter: coopFighter,
    ascension: coopAscension, seed: coopSeed, run: coopRun, inSetup, onSetCoopRun: handleSetCoopRun,
  });
  useKeepAwake(
    Boolean(coop.roomCode) && run?.phase !== 'victory' && run?.phase !== 'defeat',
    'trioevo-summit'
  );

  useEffect(() => {
    if (coop.isCoopClimbActive && coopRun) coop.syncHearts(coopRun.hearts, coopRun.maxHearts);
  }, [coop.isCoopClimbActive, coopRun?.hearts, coopRun?.maxHearts, coop.syncHearts]); // eslint-disable-line react-hooks/exhaustive-deps

  useAndroidBackHandler(() => {
    if (buildOpen) { setBuildOpen(false); return true; }
    if (inSetup) {
      if (coop.roomCode) coop.leaveRoom();
      onExit();
      return true;
    }
    if (!run || run.phase === 'map' || run.phase === 'victory' || run.phase === 'defeat') {
      if (coop.isCoopClimbActive || coopRun) {
        coop.leaveRoom();
        return true;
      }
      screenTx.go(() => { if (run?.phase === 'defeat' && !coopRun) setSavedRun(null); setInSetup(true); }, 'descend');
      return true;
    }
    if (run.phase === 'preview' && !coop.isCoopClimbActive) roomTx.go(() => updateRun(RunStateOps.cancelSpirePreview(run)), 'descend');
    return true;
  });

  useEffect(() => {
    const unsubMusic = typeof MusicStorage?.subscribe === 'function' ? MusicStorage.subscribe(musicOn => setPrefs(p => (p.musicOn === musicOn ? p : { ...p, musicOn }))) : undefined;
    const unsubSfx = typeof SoundStorage?.subscribe === 'function' ? SoundStorage.subscribe(sfxOn => setPrefs(p => (p.sfxOn === sfxOn ? p : { ...p, sfxOn }))) : undefined;
    return () => { unsubMusic?.(); unsubSfx?.(); };
  }, []);

  useEffect(() => { setMusicEnabled(prefs.musicOn); }, [prefs.musicOn]);
  useEffect(() => { setSfxOverride(prefs.sfxOn); }, [prefs.sfxOn]);
  useEffect(() => () => {
    if (postFightMusicTimerRef.current) { clearTimeout(postFightMusicTimerRef.current); postFightMusicTimerRef.current = null; }
    commitSpireFight('spire_unmount'); setSfxOverride(null); releaseSummitMusic();
  }, []);

  useEffect(() => {
    const inFight = !inSetup && Boolean(run && run.phase === 'fight');
    if (postFightMusicTimerRef.current) { clearTimeout(postFightMusicTimerRef.current); postFightMusicTimerRef.current = null; }
    if (inFight) { wasInFightRef.current = true; return; }
    const startMapMusic = () => { if (typeof band?.playScreenMusic === 'function') band.playScreenMusic('map'); else music.play('map'); };
    if (wasInFightRef.current) {
      wasInFightRef.current = false;
      if (typeof band?.unmuffleMusic === 'function') band.unmuffleMusic(0.18, 0.96);
      postFightMusicTimerRef.current = setTimeout(() => { postFightMusicTimerRef.current = null; if (!band?.isPlaying) startMapMusic(); }, 350);
      return () => { if (postFightMusicTimerRef.current) { clearTimeout(postFightMusicTimerRef.current); postFightMusicTimerRef.current = null; } };
    }
    startMapMusic();
  }, [inSetup, run?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const previewWeaponsKey = !inSetup && run && run.phase === 'preview' ? run.weapons.map(id => `${id}:${run.weaponLevels[id] ?? 1}`).join('|') : '';
  useEffect(() => {
    if (typeof band?.setLoadoutPreview !== 'function') return;
    if (!inSetup && run && run.phase === 'preview') band.setLoadoutPreview({ phase: 'intro', weapons: run.weapons, weaponLevels: run.weaponLevels });
    else if (inSetup || !run || run.phase !== 'fight') band.setLoadoutPreview(null);
  }, [inSetup, run?.phase, previewWeaponsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleAudio = useCallback(() => {
    const nextMusic = !prefs.musicOn && !prefs.sfxOn;
    const nextSfx = prefs.musicOn && prefs.sfxOn ? true : !prefs.musicOn && !prefs.sfxOn;
    setPrefs(p => ({ ...p, musicOn: nextMusic, sfxOn: nextSfx }));
    setAudioEnabled(nextSfx);
    if (typeof MusicStorage?.set === 'function') MusicStorage.set(nextMusic);
    if (typeof SoundStorage?.set === 'function') SoundStorage.set(nextSfx);
    if (nextMusic && typeof setMusicEnabled === 'function') setMusicEnabled(true);
    if ((nextMusic || nextSfx) && typeof unlockAudio === 'function') unlockAudio();
    const adv = loadAdventureSave();
    if (adv.musicOn !== nextMusic) writeAdventureSave({ ...adv, musicOn: nextMusic });
    if (nextSfx) { setSfxOverride(true); sfx('click'); }
  }, [prefs.musicOn, prefs.sfxOn]);

  const handleToggleEffects = useCallback(() => {
    setPrefs(prev => {
      const next = { ...prev, effectsOn: !prev.effectsOn };
      writeAdventureSave({ ...loadAdventureSave(), effectsOn: next.effectsOn });
      return next;
    });
  }, []);

  const handleStartNew = useCallback((fighter: CharacterName, ascension: number, seed: number, options?: RunStateOps.CreateSpireRunOptions) => {
    commitSpireFight('spire_new_run');
    recordedRunEndKeyRef.current = null;
    submittedRunIdRef.current = null;
    setSocialResult(null);
    if (coopRun || coop.roomCode) coop.leaveRoom();
    const fresh = RunStateOps.createSpireRun(fighter, ascension, seed, options);
    clearRecordedSpireRunOutcomes(fresh.id);
    screenTx.go(() => {
      setNewlyUnlockedAscension(null); setLastFight(null); setLastFightFeedback(null);
      setCoopRun(null); setSavedRun(fresh); writeSpireRun(fresh); setInSetup(false);
    }, 'ascend');
  }, [coop, coopRun, screenTx]);

  const handleResume = useCallback(() => {
    if (!savedRun) return;
    if (coopRun || coop.roomCode) coop.leaveRoom();
    screenTx.go(() => { setNewlyUnlockedAscension(null); setCoopRun(null); setInSetup(false); }, 'ascend');
  }, [coop, coopRun, savedRun, screenTx]);

  const handleAbandonActive = useCallback(() => {
    commitSpireFight('spire_abandon'); updateRun(null); setLastFight(null); setLastFightFeedback(null);
  }, [updateRun]);

  const handleBattleFinish = useCallback((fightRun: RunState, tape: FightTape) => {
    if (!run || !run.activeEncounter) return;
    const isCoopRun = isCoopPartySize(run.coopPartySize);
    const level = spireEncounterToLevel(run, run.activeEncounter, { coopPartySize: run.coopPartySize });
    const serverFight = isCoopRun ? coop.snapshot?.fight : null;
    const authCoopWin = isCoopRun && Boolean(
      (serverFight && (!run.currentNodeId || serverFight.nodeId === run.currentNodeId) && (serverFight.outcome === 'victory' || serverFight.bossHp <= 0)) ||
      (coop.snapshot?.phase === 'reward' && (!run.currentNodeId || coop.snapshot.currentNodeId === run.currentNodeId)),
    );
    const localWon = fightRun.status === 'won' && fightRun.endReason === 'defeated';
    const effRun: RunState = authCoopWin && !localWon
      ? { ...fightRun, status: 'won', endReason: 'defeated', foeHp: 0, hearts: Math.max(1, fightRun.hearts ?? 1) }
      : fightRun;
    const won = effRun.status === 'won' && effRun.endReason === 'defeated';
    const at = Date.now();
    const fightId = `${at}-${tape.recording.seed}`;
    const record = { ...battleRecord(level, effRun, { at, fightId }), outcome: (won ? 'won' : 'lost') as 'won' | 'lost' };
    stageSpireFight(level, effRun, record, tape, { fightId, spire: buildSpireFightMeta(run, effRun) });
    if (effRun.forgedEvolutions.length > 0) syncSpireDiscoveriesToAdventure(effRun.forgedEvolutions);
    if (isCoopRun) coop.submitFightBreakdown(effRun, run);
    const nextBase = RunStateOps.completeSpireBattle(run, effRun);
    const floorHl = extractFloorHighlight(effRun, {
      floor: run.floor, act: run.act, enemyName: run.activeEncounter.name ?? effRun.foeName ?? 'Foe',
      isBoss: run.activeEncounter.kind === 'boss', isElite: run.activeEncounter.kind === 'elite', won,
    });
    const next: SpireRun = { ...nextBase, climbHighlights: mergeClimbHighlights(nextBase.climbHighlights, floorHl) };
    const snap: SpireLastFightSnapshot = {
      run: effRun, weapons: spireHeldWeapons(run), builds: buildSpireWeaponBuilds(run),
      fightId, recording: tape.recording, level, saveSnapshot: spireRunToVirtualSave(run),
    };
    screenTx.go(() => {
      setLastFightFeedback({ fightId, funRating: null, funTags: [] });
      setLastFight(snap);
      if (next.phase === 'defeat') {
        recordRunEndOnce(next, false);
        if (next.isDaily) maybeNotifyWardrobeUnlocks({ completedDaily: true }, next.fighter, 'DAILY SUMMIT REWARD');
        if (isCoopRun) setCoopRun(next); else { writeSpireRun(null); setSavedRun(next); }
      } else {
        if (won && run.activeEncounter?.kind === 'boss' && run.act === 1) maybeNotifyWardrobeUnlocks({ clearedAct1Boss: true }, next.fighter, 'ACT 1 BOSS REWARD');
        updateRun(next);
      }
    }, 'ascend');
  }, [coop, maybeNotifyWardrobeUnlocks, recordRunEndOnce, run, screenTx, updateRun]);

  useEffect(() => {
    if (!run || (run.phase !== 'victory' && run.phase !== 'defeat')) return;
    // Never pollute solo Summit leaderboards with 2–8P Co-Op runs.
    if (isCoopPartySize(run.coopPartySize)) return;
    if (submittedRunIdRef.current === `${run.id}:${run.phase}`) return;
    submittedRunIdRef.current = `${run.id}:${run.phase}`;
    const submitReq = buildSummitSubmitRequest({ spireRun: run, victory: run.phase === 'victory', lastFight, challengedReplayId: challengeRival?.replayId });
    void submitSocialRun(submitReq, { serverBaseUrl: initialCoopServer }).then(res => { if (res.ok) setSocialResult(res.data); });
  }, [run, lastFight, challengeRival?.replayId, initialCoopServer]);

  const handleRateFun = useCallback((rating: FunRating | null, tags: FunTag[]) => {
    setLastFightFeedback(prev => {
      if (!prev) return prev;
      rateFight(prev.fightId, { funRating: rating, funTags: tags }, { source: 'spire' });
      return { ...prev, funRating: rating, funTags: tags };
    });
  }, []);
  const handleReplayOpened = useCallback(() => { if (lastFightFeedback) markReplayOpened(lastFightFeedback.fightId); }, [lastFightFeedback]);

  const handleFinishRewards = useCallback(() => {
    if (!run) return;
    if (coop.isCoopClimbActive && run.reward) {
      const nextPhase = run.reward.isActBoss && run.act === FINAL_SUMMIT_ACT && !run.endless ? 'victory' : 'map';
      const nextAct = run.reward.isActBoss && nextPhase === 'map' ? run.act + 1 : run.act;
      coop.markPhaseReady(nextPhase, { act: nextAct, floor: run.floor });
      return;
    }
    const next = RunStateOps.finishSpireRewards(run);
    if (next.phase === 'victory') {
      screenTx.go(() => {
        const updated = recordRunEndOnce(next, true)?.updated ?? loadSpireMeta();
        maybeNotifyWardrobeUnlocks({
          clearedAct1Boss: true, wonClimb: true, highestAscensionCleared: updated.highestAscensionCleared,
          completedDaily: Boolean(next.isDaily || (updated.completedDailyDates?.length ?? 0) > 0),
        }, next.fighter, next.isDaily ? 'DAILY SUMMIT VICTORY' : 'STARFALL SUMMIT VICTORY');
        updateRun(next);
      }, 'ascend');
    } else {
      roomTx.go(() => { commitSpireFight('spire_reward_continue'); setLastFightFeedback(null); updateRun(next); }, next.act > run.act ? 'ascend' : 'descend');
    }
  }, [coop, maybeNotifyWardrobeUnlocks, recordRunEndOnce, run, screenTx, roomTx, updateRun]);

  const handleCoachMarkSeen = useCallback((key: string) => {
    setSeenCoachMarks(prev => (prev.includes(key) ? prev : [...prev, key]));
    try { const adv = loadAdventureSave(); const next = markCoachMarkSeen(adv, key); if (next !== adv) writeAdventureSave(next); } catch { /* ignore */ }
  }, []);

  const hasSeenCounter = useMemo(() => {
    try {
      const adv = loadAdventureSave();
      return adv.seenMechanics.includes('set_parry') || seenCoachMarks.includes('set_parry');
    } catch {
      return seenCoachMarks.includes('set_parry');
    }
  }, [seenCoachMarks]);

  const activeLevel = useMemo(() => (run?.activeEncounter ? spireEncounterToLevel(run, run.activeEncounter, { coopPartySize: run.coopPartySize }) : null), [run]);
  const virtualSave = useMemo(() => {
    if (!run) return null;
    const base = spireRunToVirtualSave(run, prefs);
    return seenCoachMarks.length === 0 ? base : { ...base, seenCoachMarks: Array.from(new Set([...base.seenCoachMarks, ...seenCoachMarks])) };
  }, [run, prefs, seenCoachMarks]);
  const overrides = useMemo(() => (run ? spireRunOverrides(run) : undefined), [run]);
  const maxSelectableAsc = Math.max(0, meta.highestAscensionUnlocked, typeof initialAscension === 'number' ? Math.min(MAX_ASCENSION, initialAscension) : 0);

  const makeRoomLeave = (leaveFn: (r: SpireRun) => SpireRun) => () => {
    if (!run) return;
    if (coop.isCoopClimbActive) { coop.markPhaseReady('map'); return; }
    const next = leaveFn(run);
    roomTx.go(() => updateRun(next), next.phase === 'preview' ? 'ascend' : 'descend');
  };

  let screenContent: React.ReactNode;
  if (inSetup || !run) {
    screenContent = (
      <SpireSetup
        activeRun={savedRun} meta={meta} initialTab={initialDaily ? 'daily' : 'standard'}
        initialSeed={initialSeed} initialFighter={initialFighter} initialAscension={initialAscension}
        initialDailyDate={initialDailyDate} initialCoopCode={initialCoopCode}
        coopLobbyProps={{
          roomCode: coop.roomCode, connectionState: coop.connectionState, errorMessage: coop.errorMessage,
          isHost: coop.isHost, localPlayer: coop.localPlayer, allyPlayer: coop.allyPlayer, allyPlayers: coop.allyPlayers,
          selectedFighter: coopFighter, fighterWins: meta.fighterWins,
          ascension: coop.roomCode && coop.snapshot ? coop.snapshot.ascension : coopAscension,
          maxSelectableAsc, initialCoopCode, coopServer: initialCoopServer, canStartClimb: coop.canStartClimb,
          onSelectFighter: next => { setCoopFighter(next); coop.updateFighter(next); },
          onChangeAscension: next => { setCoopAscension(next); coop.updateAscension(next); },
          onCreateRoom: () => { void coop.createRoom(); }, onJoinRoom: code => coop.joinRoom(code),
          onLeaveRoom: () => coop.leaveRoom(), onKickPlayer: playerId => coop.kickPlayer(playerId),
          onClearError: () => coop.clearError(),
          onToggleReady: () => coop.toggleLobbyReady(), onStartClimb: () => coop.startDuoClimb(),
        }}
        onStartNew={handleStartNew} onResume={handleResume} onAbandonActive={handleAbandonActive}
        socialServerBaseUrl={initialCoopServer} onOpenLeaderboard={socialFallback.openLeaderboard}
        onWatchReplayId={socialFallback.watchReplayId} onChallengeEntry={onChallengeEntry}
        onExit={() => { coop.leaveRoom(); releaseSummitMusic(); onExit(); }}
      />
    );
  } else if (run.phase === 'fight' && activeLevel && virtualSave && run.activeEncounter) {
    const enc = run.activeEncounter;
    const isCoop = isCoopPartySize(run.coopPartySize);
    const floorLabel = run.endless ? `Endless Act ${run.act} · Fl ${run.floor}` : `Floor ${run.floor}`;
    const bannerLabel =
      enc.kind === 'boss'
        ? run.endless ? `Act ${run.act} Boss` : 'Final Boss'
        : enc.kind === 'elite'
          ? run.endless ? `E${run.act} · Fl ${run.floor} Elite` : `Fl ${run.floor} · Elite`
          : run.endless ? `E${run.act} · Fl ${run.floor}` : `Floor ${run.floor}`;
    const fightSeed = (run.seed ^ (run.floor * 7919) ^ (run.act * 104729) ^ ((run.retreats ?? 0) * 2654435761)) >>> 0;
    const isLastHeart = run.hearts <= 1;
    screenContent = (
      <AdventureRun
        key={`spire-fight-${run.act}-${run.floor}-${enc.id}-${run.retreats ?? 0}`}
        level={activeLevel} save={virtualSave} seed={fightSeed} autoPlayer={autoPlayer} coopSession={coop.combatSession}
        onFinish={handleBattleFinish}
        onQuit={(fightRun, tape) => {
          if (wasFought(fightRun)) {
            const at = Date.now();
            const fightId = `${at}-${tape.recording.seed}`;
            trackFight(activeLevel, fightRun, battleRecord(activeLevel, fightRun, { at, left: true, fightId }), tape, { fightId, spire: buildSpireFightMeta(run, fightRun) });
          }
          wasInFightRef.current = false;
          band?.cushion?.(2.2);
          if (isCoop) { coop.leaveRoom(); return; }
          const next = RunStateOps.retreatSpireBattle(run, fightRun.foeName);
          screenTx.go(() => {
            if (next.phase === 'defeat') { setLastFight(null); setLastFightFeedback(null); recordRunEndOnce(next, false); writeSpireRun(null); setSavedRun(next); }
            else updateRun(next);
          }, 'descend');
        }}
        onRestart={() => {}} onCoachMarkSeen={handleCoachMarkSeen}
        effects={prefs.effectsOn && !reducedMotion} onToggleEffects={reducedMotion ? undefined : handleToggleEffects}
        runOverrides={overrides} featuresOverride={new Set(SPIRE_FIGHT_FEATURES)} challengeRival={challengeRival}
        chrome={{
          statusBanner: { icon: isCoop ? 'lorc/linked-rings' : 'lorc/mountaintop', text: isCoop && run.coopRoomCode ? `${run.coopPartySize}P ${run.coopRoomCode} · ${bannerLabel}` : bannerLabel, testID: 'run-spire-bar' },
          pauseSubtitle: `${floorLabel} · ${enc.name}`, alwaysShowHudStats: true, allowRestart: false,
          requireKnockoutToWin: true, starlessVictory: true, isEliteEncounter: enc.kind === 'elite',
          quitLabel: isCoop ? 'Leave Co-Op Climb' : isLastHeart ? 'Forfeit Run' : 'Retreat (−1 ♥)',
          quitHint: isCoop ? 'Disconnects from your Co-Op Room and returns to Setup.' : isLastHeart ? 'You are at 1 ♥ — retreating ends this climb.' : 'Costs 1 ♥ and reshuffles the board before returning to briefing.',
        }}
      />
    );
  } else if (run.phase === 'victory' || run.phase === 'defeat') {
    const isCoop = isCoopPartySize(run.coopPartySize);
    const resolvedHl = isCoop && coop.climbHighlights && coop.climbHighlights.floors.length >= (run.climbHighlights?.floors.length ?? 0) ? coop.climbHighlights : run.climbHighlights;
    screenContent = (
      <SpireEndScreen
        run={run} victory={run.phase === 'victory'} newlyUnlockedAscension={newlyUnlockedAscension} lastFight={lastFight}
        climbHighlights={resolvedHl} coopClimbComparison={coop.climbComparison} coopLastFightComparison={coop.lastFightComparison}
        coopBreakdowns={coop.lastFightBreakdowns} coopPlayers={coop.snapshot?.players ?? null}
        coopLocalPlayerId={coop.localPlayer?.playerId} localPlayerName={coop.localPlayer?.name} localWardrobe={localWardrobe}
        funRating={lastFightFeedback?.funRating ?? null} funTags={lastFightFeedback?.funTags}
        onRateFun={lastFightFeedback ? handleRateFun : undefined} onReplayOpened={handleReplayOpened}
        socialResult={socialResult} socialServerBaseUrl={initialCoopServer}
        onOpenLeaderboard={() => socialFallback.openLeaderboard(run.isDaily && run.dailyDate ? summitDailyLeaderboardScope(run.dailyDate) : summitStandardLeaderboardScope(), undefined, undefined, { lockScope: true })}
        onWatchRival={socialFallback.watchReplayId}
        onRematchRival={socialResult?.rival && onChallengeEntry ? () => onChallengeEntry(socialResult.rival!.entry) : undefined}
        onEnterEndless={
          run.phase === 'victory' && (!isCoop || coop.isHost)
            ? () => {
                commitSpireFight('spire_enter_endless');
                recordedRunEndKeyRef.current = null;
                submittedRunIdRef.current = null;
                setSocialResult(null);
                setNewlyUnlockedAscension(null);
                setLastFightFeedback(null);
                if (isCoop) {
                  coop.enterEndless();
                  return;
                }
                screenTx.go(() => { updateRun(RunStateOps.enterEndlessSpire(run)); }, 'ascend');
              }
            : undefined
        }
        onBlueprintSaved={bp => updateRun(RunStateOps.markSpireBlueprintSaved(run, bp.id))}
        onNewRun={() => screenTx.go(() => { commitSpireFight('spire_end_new_run'); submittedRunIdRef.current = null; setSocialResult(null); setLastFightFeedback(null); if (isCoop) coop.leaveRoom(); else { writeSpireRun(null); setSavedRun(null); setInSetup(true); } }, 'descend')}
        onExitToMenu={() => { commitSpireFight('spire_end_exit'); setLastFightFeedback(null); if (isCoop) coop.leaveRoom(); else { writeSpireRun(null); setSavedRun(null); } releaseSummitMusic(); onExit(); }}
      />
    );
  } else {
    const roomBg = run.phase === 'map' || run.phase === 'preview' ? getBiome(run.map.biome).colors.sky : '#2B2118';
    const beltHandlers = {
      onReorderWeapon: (from: number, to: number) => updateRun(RunStateOps.reorderSpireWeapon(run, from, to)),
      onSelectEvolution: (weaponId: string, evoId: string) => updateRun(RunStateOps.equipSpireWeaponEvolution(run, weaponId, evoId)),
    };
    screenContent = (
      <View style={[st.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: run.phase === 'reward' ? 0 : insets.bottom, backgroundColor: roomBg }]}>
        <SpireHeader
          run={run} musicOn={prefs.musicOn} sfxOn={prefs.sfxOn} onToggleAudio={handleToggleAudio} onOpenBuild={() => setBuildOpen(true)}
          onExitToMenu={() => screenTx.go(() => { commitSpireFight('spire_header_exit'); setLastFightFeedback(null); if (isCoopPartySize(run.coopPartySize)) coop.leaveRoom(); else { writeSpireRun(run); setInSetup(true); } }, 'descend')}
        />
        {coop.isCoopClimbActive && coop.roomCode && (
          <SpireCoopBanner
            roomCode={coop.roomCode} connectionState={coop.connectionState} ally={coop.allyPlayer} allies={coop.allyPlayers}
            allyPhaseReady={coop.allyPhaseReady} phaseReadyByPlayer={coop.phaseReadyByPlayer} notice={coop.notice}
            errorMessage={coop.errorMessage} onReconnect={coop.reconnectRoom}
            canContinueWithoutOffline={coop.canContinueWithoutOffline} onContinueWithoutOffline={coop.continueWithoutOffline}
            isHost={coop.isHost} onLeaveRoom={coop.leaveRoom}
            onKickPlayer={coop.isHost ? coop.kickPlayer : undefined}
          />
        )}
        <Animated.View style={[st.roomViewport, roomTx.style]} pointerEvents={roomTx.leaving ? 'none' : 'auto'}>
          {run.phase === 'map' && (
            <SpireMap run={run} coopVotes={coop.mapVotes} onSelectNode={nodeId => { if (coop.isCoopClimbActive) { coop.voteMapNode(nodeId); return; } roomTx.go(() => updateRun(RunStateOps.selectSpireNode(run, nodeId)), 'ascend'); }} {...beltHandlers} />
          )}
          {run.phase === 'preview' && run.activeEncounter && (
            <SpireEncounterPreview
              run={run} encounter={run.activeEncounter} coopReady={coop.phaseReadyBarrier}
              hasSeenCounter={hasSeenCounter}
              onFight={() => {
                if (run.activeEncounter?.parry) handleCoachMarkSeen('set_parry');
                if (coop.isCoopClimbActive) { coop.markPhaseReady('fight'); return; }
                screenTx.go(() => updateRun(RunStateOps.startSpireEncounter(run)), 'ascend');
              }}
              onInspectBuild={() => setBuildOpen(true)} {...beltHandlers}
              onBack={!coop.isCoopClimbActive && run.prevNodeId !== undefined ? () => roomTx.go(() => updateRun(RunStateOps.cancelSpirePreview(run)), 'descend') : undefined}
            />
          )}
          {run.phase === 'reward' && run.reward && (
            <SpireRewardScreen
              run={run} reward={run.reward} lastFight={lastFight} funRating={lastFightFeedback?.funRating ?? null}
              funTags={lastFightFeedback?.funTags} onRateFun={lastFightFeedback ? handleRateFun : undefined}
              onReplayOpened={handleReplayOpened}
              onClaimWeapon={(idx, repId) => updateRun(RunStateOps.claimRewardWeapon(run, idx, repId))}
              onRerollWeapons={() => updateRun(RunStateOps.rerollRewardWeapons(run))}
              onSkipWeapon={() => updateRun(RunStateOps.skipRewardWeapon(run))}
              onClaimEvolution={evoId => updateRun(RunStateOps.claimRewardEvolution(run, evoId))}
              onRerollEvolutions={() => updateRun(RunStateOps.rerollRewardEvolutions(run))}
              onSkipEvolution={() => updateRun(RunStateOps.skipRewardEvolution(run))}
              onClaimSwap={idx => updateRun(RunStateOps.claimRewardSwap(run, idx))}
              onRerollSwaps={() => updateRun(RunStateOps.rerollRewardSwaps(run))}
              onSkipSwap={() => updateRun(RunStateOps.skipRewardSwap(run))}
              {...beltHandlers} coopReady={coop.rewardReadyBarrier} coopComparison={coop.lastFightComparison}
              coopBreakdowns={coop.lastFightBreakdowns} coopLocalPlayerId={coop.localPlayer?.playerId} onContinue={handleFinishRewards}
            />
          )}
          {run.phase === 'shop' && run.shop && (
            <SpireShop
              run={run} shop={run.shop} coopShop={coop.shopConfig}
              onBuyWeapon={(idx, repId) => updateRun(RunStateOps.shopBuyWeapon(run, idx, repId))}
              onBuyUpgrade={idx => updateRun(RunStateOps.shopBuyUpgrade(run, idx))}
              onBuyHeal={() => updateRun(RunStateOps.shopBuyHeal(run))}
              onForgeWeapon={wId => updateRun(RunStateOps.shopForgeWeapon(run, wId))}
              onReroll={() => updateRun(RunStateOps.shopReroll(run))}
              onToggleLock={(kind, idx) => updateRun(RunStateOps.shopToggleLock(run, kind, idx))}
              onSellWeapon={wId => updateRun(RunStateOps.shopSellWeapon(run, wId))}
              {...beltHandlers} onLeave={makeRoomLeave(RunStateOps.leaveShop)}
            />
          )}
          {run.phase === 'campfire' && run.campfire && (
            <SpireCampfire run={run} campfire={run.campfire} coopCampfire={coop.campfireConfig} onRest={() => updateRun(RunStateOps.campfireRest(run))} onForge={wId => updateRun(RunStateOps.campfireForge(run, wId))} {...beltHandlers} onLeave={makeRoomLeave(RunStateOps.leaveCampfire)} />
          )}
          {run.phase === 'event' && run.event && (
            <SpireEvent run={run} eventState={run.event} coopReady={coop.phaseReadyBarrier} onChoose={id => updateRun(RunStateOps.chooseEventOption(run, id))} onPickWeapon={(idx, repId) => updateRun(RunStateOps.resolveEventPendingWeapon(run, idx, repId))} onSkipWeapon={() => updateRun(RunStateOps.skipEventPendingWeapon(run))} onPickForge={wId => updateRun(RunStateOps.resolveEventPendingForge(run, wId))} onLeave={makeRoomLeave(RunStateOps.leaveEvent)} />
          )}
          {run.phase === 'treasure' && run.treasure && (
            <SpireTreasure run={run} treasure={run.treasure} coopReady={coop.phaseReadyBarrier} onClaim={(c, repId) => updateRun(RunStateOps.claimTreasure(run, c, repId))} onLeave={makeRoomLeave(RunStateOps.leaveTreasure)} />
          )}
        </Animated.View>
        <SpireBuildModal visible={buildOpen} run={run} {...beltHandlers} onClose={() => setBuildOpen(false)} />
      </View>
    );
  }

  return (
    <View style={st.shell}>
      <Animated.View style={[st.screenWrap, screenTx.style]} pointerEvents={screenTx.leaving ? 'none' : 'auto'}>{screenContent}</Animated.View>
      <LocalSocialOverlay
        modalRequest={socialFallback.modalRequest} spectatorReplay={socialFallback.spectatorReplay}
        serverBaseUrl={initialCoopServer} onWatchReplay={socialFallback.openReplay} onChallengeEntry={onChallengeEntry}
        onCloseLeaderboard={socialFallback.closeLeaderboard} onCloseReplay={socialFallback.closeReplay}
      />
      <WardrobeUnlockModal
        visible={Boolean(pendingWardrobeUnlocks)} assetKeys={pendingWardrobeUnlocks?.assetKeys ?? []}
        character={pendingWardrobeUnlocks?.character ?? run?.fighter ?? coopFighter}
        eyebrow={pendingWardrobeUnlocks?.eyebrow} onClose={() => setPendingWardrobeUnlocks(null)}
      />
    </View>
  );
};

const st = StyleSheet.create({
  shell: { flex: 1, backgroundColor: PAPER.walnut, overflow: 'hidden' },
  screenWrap: { flex: 1, minHeight: 0 },
  root: { flex: 1, minHeight: 0, backgroundColor: PAPER.walnut },
  roomViewport: { flex: 1, minHeight: 0, overflow: 'hidden' },
});

export default SpireMode;
