/**
 * Adventure Mode root: map ⇄ preview ⇄ lesson ⇄ run ⇄ results ⇄ unlock reveals,
 * plus Camp (fighters, armory, Workshop, Bounties, battle history), the
 * Field Guide, and the 5-5 Hydra ending ceremony. Owns the save and the battle
 * history and persists every change.
 *
 * Uses a single discriminated-union `ActiveOverlay` state machine +
 * monotonic `navEpochRef` so overlapping modals and stale `starsLandedMs` timer
 * races are impossible by construction.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useScreenTransition, type ScreenDirection } from '@/components/ScreenTransition';
import { CraftIcon } from '@/components/papercraft';
import { FightEffectsStorage } from '@/utils/fxSettingsStorage';
import { SettingsSheet } from '@/components/SettingsSheet';
import { SongSwitcherPill } from '@/components/SongSwitcherPill';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import {
  LazyModalBoundary,
  LazyScreenBoundary,
  prefetchOnIdle,
} from '@/utils/lazySplit';
import {
  LazyCamp,
  LazyFieldGuide,
  LazyStoryEndingModal,
  LazyUnlockReveal,
} from '@/utils/lazyRegistry';
import { MS } from '@/utils/motion';
import { MusicStorage, SoundStorage } from '@/utils/storage';
import { band, music, setMusicEnabled, setSfxOverride, sfx } from '@/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import type { CharacterName } from '@/types';
import type { AdventureSave, FeatureDestination, LevelDef, MechanicDef, RunState } from './types';
import { LEVELS, MAIN_LEVELS, getLevel, isFinaleLevel, mainIndexOf } from './data/levels';
import { getMapKey, isMapKeyClaimed, isMapKeyReached, lockedFighters, mapKeyAfter } from './data/mapKeys';
import { CAMPAIGN_FEATURES } from './data/features';
import { MECHANICS } from './data/mechanics';
import { resolveParrySpec } from './data/parry';
import {
  applyLevelResult,
  applyRetreatResult,
  claimMapKey,
  equipCharm,
  equippedCharms,
  equipWeaponEvolution,
  getFrontierLevel,
  hasSeenFighterTutorial,
  isLevelCleared,
  isLevelUnlocked,
  isMapAndCampUnlocked,
  COACH_KEYS,
  LESSON_KEYS,
  markCoachMarkSeen,
  markEndingSeen,
  markMapProgressSeen,
  markMechanicSeen,
  markPathsRevealed,
  orderUnlocks,
  setCauldronWager,
  setTailwindActive,
  swapCharm,
  toggleCharm,
  toggleLevelChallenge,
  weaponLevel,
  type ResultApplication,
  type Unlock,
} from './progress';
import { TOGGLE_CHALLENGES_DEBUT_LEVEL } from './data/levelChallenges';
import { resolveRunReliefOptions } from './data/relief';
import { isFirstVisit, lessonsDueBefore, taughtOnPreview, type LessonPlan } from './lessons';
import { loadAdventureSave, loadBattleHistory, recordBattle, saveBattleFeedback, writeAdventureSave } from './save';
import type { FightTape } from './engine/replay';
import {
  commitAdventureFight,
  markReplayOpened,
  rateFight,
  stageAdventureFight,
  trackFight,
  type FunRating,
  type FunTag,
} from '@/analytics/fightEvent';
import { battleRecord, bestDpmOn, wasFought, type BattleRecord } from './history';
import { randomSeed } from './engine/rng';
import AdventureMap from './components/AdventureMap';
import LevelPreview from './components/LevelPreview';
import MechanicIntro from './components/MechanicIntro';
import AdventureRun, { type RecordedDefeat } from './components/AdventureRun';
import LevelResults from './components/LevelResults';
import type { CampTab } from './components/Camp';
import FriendRescueModal from './components/FriendRescueModal';
import FighterTutorialPrompt from './components/FighterTutorialPrompt';
import { buildFighterTutorialConfig } from './fighterTutorials';
import StoryIntro from './components/StoryIntro';
import { AdventureCoopBanner } from './components/AdventureCoopBanner';
import { AdventureCoopModal } from './components/AdventureCoopModal';
import type { AdventureCoopPreviewBarProps } from './components/AdventureCoopPreviewBar';
import {
  computeAdventureCoopStars,
  scaleAdventureLevelForCoop,
  useCoopAdventure,
  type UseCoopAdventureOptions,
} from './hooks/useCoopAdventure';
import type { CoopFightSnapshot } from '@/coop/protocol';
import { useSocialProfile } from '@/social/profile';
import { formatBattleShort } from './battleLabels';
import { useSpotlightOptional } from '@/spotlight';
import { submitSocialRun } from '@/social/client';
import { LocalSocialOverlay, useLocalSocialFallback } from '@/social/components/LocalSocialOverlay';
import { applyCopiedBuild } from '@/social/copyBuild';
import { buildAdventureSubmitRequest } from '@/social/pace';
import {
  adventureLeaderboardScope,
  type PaceTracePoint,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
  type SubmitRunResponse,
} from '@/social/protocol';

/** Count grouped UnlockReveal steps without statically importing UnlockReveal.tsx. */
const countUnlockSteps = (unlocks: readonly Unlock[]): number => {
  let count = 0;
  let hasLevelUpStep = false;
  let hasCosmeticStep = false;
  for (const u of unlocks) {
    if (u.kind === 'weapon' && u.level !== undefined) {
      if (!hasLevelUpStep) {
        hasLevelUpStep = true;
        count += 1;
      }
      continue;
    }
    if (u.kind === 'cosmetic') {
      if (!hasCosmeticStep) {
        hasCosmeticStep = true;
        count += 1;
      }
      continue;
    }
    count += 1;
  }
  return count;
};

type SandboxReturn =
  | { kind: 'map'; highlight?: string | null }
  | { kind: 'camp'; tab?: CampTab; returnLevelId?: string }
  | { kind: 'preview'; levelId: string };

type Screen =
  /** The cold open: the story, then straight into the first fight */
  | { kind: 'story' }
  | { kind: 'map'; highlight?: string | null }
  | { kind: 'run'; levelId: string; seed: number; isRetry?: boolean; forceOpeningTutorial?: boolean; fighterTutorial?: CharacterName; sandboxReturn?: SandboxReturn; coopFightId?: string }
  /** `bestDpm`: the best damage per minute on this level before this battle (null: first time) */
  | {
      kind: 'results';
      levelId: string;
      run: RunState;
      stars: number;
      result: ResultApplication;
      bestDpm: number | null;
      fightId: string;
      recordAt: number;
      funRating: FunRating | null;
      funTags: FunTag[];
      socialResult?: SubmitRunResponse | null;
      recording?: FightTape['recording'] | null;
      startSave?: AdventureSave | null;
    }
  | { kind: 'camp'; tab?: CampTab; returnLevelId?: string; highlightBountyId?: string }
  | { kind: 'guide' };

/** Lessons still to play before a fight starts; the first one is on screen. */
interface Teaching {
  plans: LessonPlan[];
  level: LevelDef;
}

/** Active post-battle reward sequence stepped through after tapping "See Rewards" on LevelResults. */
interface RewardSession {
  levelId: string;
  remainingUnlocks: Unlock[];
  completedSteps: number;
  totalSteps: number;
  pendingEnding?: boolean;
}

/** Pending rewards waiting on LevelResults until the player taps the bottom "See Rewards" CTA. */
interface PendingResultRewards {
  levelId: string;
  unlocks: Unlock[];
  totalSteps: number;
  hasMapKey: boolean;
  pendingEnding?: boolean;
}

/**
 * Single discriminated-union overlay mutex: concurrent overlapping
 * modals (preview + lesson + unlocks + rescue + ending) are impossible by construction.
 */
type ActiveOverlay =
  | { kind: 'none' }
  | { kind: 'preview'; level: LevelDef }
  | { kind: 'teaching'; teaching: Teaching }
  | { kind: 'reference'; mechanic: MechanicDef; returnPreviewLevel?: LevelDef }
  | { kind: 'unlocks'; unlocks: Unlock[]; rewardSession?: RewardSession }
  | { kind: 'rescue'; keyId: string; rewardSession?: RewardSession }
  | { kind: 'fighterTutorialPrompt'; fighter: CharacterName; returnTo: SandboxReturn }
  | { kind: 'ending'; returnToMapOnDone?: boolean; levelId?: string }
  | { kind: 'settings' };

/**
 * How deep each screen sits: a change to a screen as deep or deeper comes in
 * from the right ("deeper"), a change to a shallower one from the left ("back").
 */
const DEPTH: Record<Screen['kind'], number> = { story: 1, map: 1, camp: 2, guide: 2, run: 2, results: 2 };

const screenFor = (d: FeatureDestination, returnLevelId?: string): Screen => ({ kind: 'camp', tab: d.tab, returnLevelId });

interface Props {
  onExit: () => void;
  /** Optional shortcut when Starfall Summit unlocks on clearing 1-10 or finishing 5-5 */
  onOpenSummit?: () => void;
  autoPlayer?: boolean;
  /** Dev: start with a specific save */
  initialSave?: AdventureSave;
  /**
   * A brand-new player opens on the story and goes straight into the first
   * fight, not on a map of padlocks (default). False: always open on the map.
   */
  coldOpen?: boolean;
  /** Dev (/dev/results): open on the results of this fight, as if it had just been won. Not recorded or sent. */
  devResult?: { levelId: string; run: RunState; stars: number };
  /** Dev (/dev/adventure?rescue=key-1): open the Friend Rescue modal directly for a map key */
  devRescueKeyId?: string;
  /** Dev (/dev/adventure?tutorial=Sly+Fox): jump straight into a fighter's Practice Mode tutorial */
  devFighterTutorial?: CharacterName;
  /** Dev (/dev/adventure?tutorialPrompt=Sly+Fox): open the optional fighter tutorial prompt directly */
  devTutorialPrompt?: CharacterName;
  /** Dev (/dev/adventure?level=5-4): jump straight into a live fight for this level id */
  devLevelId?: string;
  /** True when hosted inside `Game.tsx`'s top-level `ScreenTransition` (prevents double enter/exit) */
  hostTransition?: boolean;
  /** Dev (/dev/adventure?seed=4242): deterministic fight seed when devLevelId is used */
  devSeed?: number;
  /** Optional rival pace trace for explicit "Challenge [Friend]" runs */
  challengeRival?: {
    replayId: string;
    displayName: string;
    paceTrace: readonly PaceTracePoint[];
  } | null;
  socialServerBaseUrl?: string | null;
  /** Optional 4-char Adventure Co-Op invite code (`?mode=adventure&coop=CODE`) */
  initialCoopCode?: string;
  /** Optional Co-Op WebSocket server URL override (`?coopServer=...`) */
  initialCoopServer?: string;
  /** Optional Co-Op client factory override for integration tests */
  coopClientFactory?: UseCoopAdventureOptions['clientFactory'];
  onOpenLeaderboard?: (
    scope?: string,
    view?: SocialAudience,
    metric?: SocialMetric,
    options?: { lockScope?: boolean },
  ) => void;
  onWatchReplayId?: (replayId: string) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const AdventureMode: React.FC<Props> = ({
  onExit,
  onOpenSummit,
  autoPlayer,
  initialSave,
  coldOpen = true,
  devResult,
  devRescueKeyId,
  devFighterTutorial,
  devTutorialPrompt,
  devLevelId,
  devSeed,
  hostTransition = false,
  challengeRival,
  socialServerBaseUrl,
  initialCoopCode,
  initialCoopServer,
  coopClientFactory,
  onOpenLeaderboard,
  onWatchReplayId,
  onChallengeEntry,
}) => {
  const [save, setSaveState] = useState<AdventureSave>(() => initialSave ?? loadAdventureSave());
  const saveRef = useRef(save);
  saveRef.current = save;
  const socialProfile = useSocialProfile();
  const [coopModalOpen, setCoopModalOpen] = useState(false);

  // Keep global WardrobeStorage synced with all Adventure-earned cosmetics (quiet backfill on mount + after wins)
  useEffect(() => {
    const owned = save.unlockedCosmetics;
    if (owned && owned.length > 0) {
      WardrobeStorage.unlockAssets(owned, { silent: true });
    }
  }, [save.unlockedCosmetics]);
  const [history, setHistory] = useState<BattleRecord[]>(loadBattleHistory);
  const historyRef = useRef(history);
  historyRef.current = history;
  const [screen, setScreenNow] = useState<Screen>(() => {
    if (devFighterTutorial && !initialCoopCode) {
      const cfg = buildFighterTutorialConfig(devFighterTutorial, save);
      return {
        kind: 'run',
        levelId: cfg.level.id,
        seed: devSeed ?? cfg.seed,
        fighterTutorial: devFighterTutorial,
        sandboxReturn: { kind: 'map' },
      };
    }
    return devLevelId && !initialCoopCode
      ? { kind: 'run', levelId: devLevelId, seed: devSeed ?? randomSeed() }
      : coldOpen && isFirstVisit(save) && !initialCoopCode
        ? { kind: 'story' }
        : { kind: 'map', ...(devLevelId ? { highlight: devLevelId } : {}) };
  });
  // Every change of screen goes through the one shared transition (src/components/ScreenTransition.tsx);
  // vertical axis keeps transitions crisp (`<= 180ms` enter) with zero horizontal viewport overflow on slow devices.
  const transition = useScreenTransition({ enterOnMount: !hostTransition, axis: 'y', durationMs: MS.quick });
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 500;
  const isCompactMapControls = winW < 640 || isShortLandscape;
  const reducedMotion = useReducedMotion();

  // Single overlay state machine + monotonic navEpochRef guarding all delayed callbacks
  const [overlay, setOverlay] = useState<ActiveOverlay>(() =>
    devRescueKeyId
      ? { kind: 'rescue', keyId: devRescueKeyId }
      : devTutorialPrompt
        ? { kind: 'fighterTutorialPrompt', fighter: devTutorialPrompt, returnTo: { kind: 'map' } }
        : { kind: 'none' }
  );
  /** Deferred fighter tutorial prompt queued when selecting a new friend inside FriendRescueModal / UnlockReveal */
  const pendingTutorialFighterRef = useRef<CharacterName | null>(null);
  const [hasOpenedEnding, setHasOpenedEnding] = useState(false);
  if (overlay.kind === 'ending' && !hasOpenedEnding) {
    setHasOpenedEnding(true);
  }
  /** Put away by hand, the sheet slides down; leaving with its screen (Fight!, Camp), it fades with it */
  const [previewExit, setPreviewExit] = useState<'slide' | 'screen' | 'cut'>('slide');
  const [unlocksRevealed, setUnlocksRevealed] = useState(true);
  const [pendingResultRewards, setPendingResultRewards] = useState<PendingResultRewards | null>(null);
  const [walkingKeyId, setWalkingKeyId] = useState<string | null>(null);
  const deferredKeyIds = useRef<Set<string>>(new Set());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const navEpochRef = useRef(0);
  const spotlight = useSpotlightOptional();
  const setSpotlightSpeaker = spotlight?.setSpeaker;
  const dismissSpotlight = spotlight?.dismissTransient;
  const defaultLeaderboardScope = useCallback(
    () => adventureLeaderboardScope(getFrontierLevel(saveRef.current).id),
    [],
  );
  const socialFallback = useLocalSocialFallback({
    defaultScope: defaultLeaderboardScope,
    externalOpenLeaderboard: onOpenLeaderboard,
    externalWatchReplayId: onWatchReplayId,
    serverBaseUrl: socialServerBaseUrl,
  });

  useEffect(() => {
    setSpotlightSpeaker?.(save.selectedFighter);
  }, [setSpotlightSpeaker, save.selectedFighter]);

  useEffect(() => () => {
    dismissSpotlight?.();
  }, [dismissSpotlight]);

  const clearPendingTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  /** Clear any pending post-battle rewards state when leaving Results via an external transition (e.g. Co-Op host). */
  const cancelPendingUnlockReveal = useCallback(() => {
    setPendingResultRewards(null);
    setUnlocksRevealed(true);
  }, []);

  // Warm Camp, UnlockReveal, and FieldGuide in background idle slices once on map/run
  useEffect(() => {
    if (screen.kind !== 'map' && screen.kind !== 'run') return;
    return prefetchOnIdle(
      [LazyCamp.preload, LazyUnlockReveal.preload, LazyFieldGuide.preload],
      500,
      400,
    );
  }, [screen.kind]);

  /** Change screen: increments navEpochRef, clears stale timers, closes transient overlays, then runs `also` */
  const setScreen = useCallback((next: Screen, also?: () => void) => {
    navEpochRef.current += 1;
    clearPendingTimers();
    setPendingResultRewards(null);
    dismissSpotlight?.();
    const shouldCushion = next.kind === 'map' || next.kind === 'camp' || next.kind === 'guide';
    if (shouldCushion && typeof band?.cushion === 'function') band.cushion(2.2);
    const direction: ScreenDirection = DEPTH[next.kind] >= DEPTH[screenRef.current.kind] ? 1 : -1;
    transition.go(() => {
      setOverlay({ kind: 'none' });
      setScreenNow(next);
      also?.();
    }, direction);
  }, [transition, clearPendingTimers, dismissSpotlight]);

  const setSave = useCallback((next: AdventureSave | ((s: AdventureSave) => AdventureSave)) => {
    setSaveState(prev => {
      const value = typeof next === 'function' ? next(prev) : next;
      saveRef.current = value;
      writeAdventureSave(value);
      return value;
    });
  }, []);

  useAndroidBackHandler(() => {
    if (coopModalOpen) {
      setCoopModalOpen(false);
      return true;
    }
    if (overlay.kind === 'settings') {
      setOverlay({ kind: 'none' });
      return true;
    }
    if (overlay.kind === 'reference') {
      setOverlay(
        overlay.returnPreviewLevel
          ? { kind: 'preview', level: overlay.returnPreviewLevel }
          : { kind: 'none' }
      );
      return true;
    }
    if (overlay.kind === 'preview') {
      setPreviewExit('slide');
      setOverlay({ kind: 'none' });
      return true;
    }
    if (overlay.kind === 'fighterTutorialPrompt') {
      const { fighter, returnTo } = overlay;
      setSave(s => markCoachMarkSeen(s, COACH_KEYS.fighterTutorial(fighter)));
      setOverlay(
        returnTo.kind === 'preview'
          ? { kind: 'preview', level: getLevel(returnTo.levelId) }
          : { kind: 'none' }
      );
      return true;
    }
    if (overlay.kind === 'ending') {
      const returnToMap = Boolean(overlay.returnToMapOnDone);
      const returnLevelId = overlay.levelId ?? '5-5';
      setSave(markEndingSeen);
      if (returnToMap) {
        commitAdventureFight('results_map');
        setScreen({ kind: 'map', highlight: returnLevelId });
      } else {
        setOverlay({ kind: 'none' });
      }
      return true;
    }
    if (overlay.kind === 'teaching' || overlay.kind === 'rescue' || overlay.kind === 'unlocks' || pendingResultRewards !== null) {
      return true;
    }
    if (
      screen.kind === 'camp' ||
      screen.kind === 'guide' ||
      (screen.kind === 'results' && isMapAndCampUnlocked(save))
    ) {
      setScreen({ kind: 'map' });
      return true;
    }
    if (screen.kind === 'run') {
      if (screen.sandboxReturn) {
        const ret = screen.sandboxReturn;
        if (ret.kind === 'map') {
          setScreen({ kind: 'map', highlight: ret.highlight });
        } else if (ret.kind === 'camp') {
          setScreen({ kind: 'camp', tab: ret.tab, returnLevelId: ret.returnLevelId });
        } else {
          const retLvl = getLevel(ret.levelId);
          setScreen({ kind: 'map', highlight: retLvl.id }, () => setOverlay({ kind: 'preview', level: retLvl }));
        }
      }
      return true;
    }
    onExit();
    return true;
  });

  // Decoupled audio controls: Music (MusicStorage / Camp switch) and SFX (SoundStorage)
  // operate independently so players can mute background music while keeping crisp SFX.
  const [musicPref, setMusicPref] = useState<boolean>(() => {
    if (typeof MusicStorage?.hasValue === 'function' && MusicStorage.hasValue()) {
      return MusicStorage.get();
    }
    return typeof MusicStorage?.get === 'function' ? MusicStorage.get() : save.musicOn;
  });
  const [sfxPref, setSfxPref] = useState<boolean>(() =>
    typeof SoundStorage?.get === 'function' ? SoundStorage.get() : save.musicOn
  );

  useEffect(() => {
    const unsubMusic = typeof MusicStorage?.subscribe === 'function'
      ? MusicStorage.subscribe(setMusicPref)
      : undefined;
    const unsubSfx = typeof SoundStorage?.subscribe === 'function' ? SoundStorage.subscribe(setSfxPref) : undefined;
    const unsubEffects = FightEffectsStorage.subscribe(enabled => {
      setSave(s => (s.effectsOn === enabled ? s : { ...s, effectsOn: enabled }));
    });
    return () => {
      unsubMusic?.();
      unsubSfx?.();
      unsubEffects();
    };
  }, [setSave]);

  useEffect(() => {
    setMusicEnabled(musicPref);
  }, [musicPref]);

  useEffect(() => {
    setSfxOverride(sfxPref);
  }, [sfxPref]);

  useEffect(() => () => setSfxOverride(null), []);

  // Map / Field Guide music (StoryIntro plays 'story' and Camp plays 'camp' via )
  useEffect(() => {
    if (screen.kind === 'map' || screen.kind === 'guide') {
      if (typeof band?.playScreenMusic === 'function') band.playScreenMusic('map');
      else music.play('map');
    }
  }, [screen.kind]);

  // Before Battle (`LevelPreview`) live music escalation:
  // Enters spicier `'intro'` groove (same BPM!) and calmly repeats every equipped weapon's
  // own distinct instrument bar after bar as you add/swap/remove weapons in your loadout.
  const prevPreviewWeaponsRef = useRef<readonly string[]>([]);
  const wasPreviewOpenRef = useRef(false);
  const previewWeapons = equippedCharms(save);
  const previewWeaponLevelsKey = previewWeapons.map(id => `${id}:${weaponLevel(save, id)}`).join('|');
  const isBeforeBattleOpen = screen.kind === 'map' && overlay.kind === 'preview';

  useEffect(() => {
    if (typeof band?.setLoadoutPreview !== 'function') return;
    if (!isBeforeBattleOpen) {
      if (wasPreviewOpenRef.current) {
        wasPreviewOpenRef.current = false;
        prevPreviewWeaponsRef.current = [];
        band.setLoadoutPreview(null);
      }
      return;
    }

    const prevWeapons = wasPreviewOpenRef.current ? prevPreviewWeaponsRef.current : [];
    const newlyAdded = wasPreviewOpenRef.current
      ? previewWeapons.find(id => !prevWeapons.includes(id)) ?? null
      : null;
    wasPreviewOpenRef.current = true;
    prevPreviewWeaponsRef.current = previewWeapons;

    const weaponLevels: Record<string, number> = {};
    for (const id of previewWeapons) {
      weaponLevels[id] = weaponLevel(save, id);
    }
    band.setLoadoutPreview({
      phase: 'intro',
      weapons: previewWeapons,
      weaponLevels,
      highlightWeaponId: newlyAdded,
    });
  }, [isBeforeBattleOpen, previewWeaponLevelsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    navEpochRef.current += 1;
    commitAdventureFight('unmount');
    if (typeof band?.releaseScreenMusic === 'function') {
      band.releaseScreenMusic(undefined, 350);
    } else {
      music.stop();
    }
    clearPendingTimers();
  }, [clearPendingTimers]);

  const startRun = useCallback((level: LevelDef, opts?: { also?: () => void; isRetry?: boolean; forceOpeningTutorial?: boolean; coopFightId?: string }) => {
    setUnlocksRevealed(true);
    setScreen(
      {
        kind: 'run',
        levelId: level.id,
        seed: randomSeed(),
        ...(opts?.isRetry ? { isRetry: true } : {}),
        ...(opts?.forceOpeningTutorial ? { forceOpeningTutorial: true } : {}),
        ...(opts?.coopFightId ? { coopFightId: opts.coopFightId } : {}),
      },
      opts?.also
    );
  }, [setScreen]);

  const activeRunLevel = useMemo(
    () => (screen.kind === 'run' ? getLevel(screen.levelId) : null),
    [screen],
  );
  const localWardrobe = useMemo(() => {
    try {
      return WardrobeStorage.get(save.selectedFighter);
    } catch {
      return undefined;
    }
  }, [save.selectedFighter]);

  const coop = useCoopAdventure({
    initialCoopCode,
    initialCoopServer: initialCoopServer ?? socialServerBaseUrl ?? undefined,
    selectedFighter: save.selectedFighter,
    playerName: socialProfile?.displayName || save.selectedFighter,
    wardrobe: localWardrobe,
    activeLevel: activeRunLevel && !activeRunLevel.rules.sandbox ? activeRunLevel : null,
    clientFactory: coopClientFactory,
    onHostSelectedLevel: useCallback(
      (levelId: string, openPreview: boolean) => {
        const lvl = LEVELS.find(l => l.id === levelId);
        if (!lvl) return;
        setCoopModalOpen(false);
        if (openPreview) {
          if (screenRef.current.kind === 'run') return;
          if (screenRef.current.kind === 'map') {
            setOverlay({ kind: 'preview', level: lvl });
          } else {
            cancelPendingUnlockReveal();
            setScreen({ kind: 'map', highlight: lvl.id }, () => setOverlay({ kind: 'preview', level: lvl }));
          }
        }
      },
      [cancelPendingUnlockReveal, setScreen],
    ),
    onFightStarted: useCallback(
      (fight: CoopFightSnapshot) => {
        const targetId = fight.levelId ?? fight.nodeId;
        const lvl = LEVELS.find(l => l.id === targetId);
        if (!lvl) return;
        setCoopModalOpen(false);
        cancelPendingUnlockReveal();
        setPreviewExit('cut');
        startRun(lvl, { coopFightId: fight.fightId });
      },
      [cancelPendingUnlockReveal, startRun],
    ),
    onReturnedToMap: useCallback(() => {
      if (screenRef.current.kind === 'results') {
        cancelPendingUnlockReveal();
        setScreen({ kind: 'map' });
      } else if (screenRef.current.kind === 'map') {
        setPreviewExit('slide');
        setOverlay(cur => (cur.kind === 'preview' ? { kind: 'none' } : cur));
      }
    }, [cancelPendingUnlockReveal, setScreen]),
  });

  const handlePlay = (level: LevelDef) => {
    sfx('confirm');
    // Adventure Co-Op: Host launches authoritative shared fight; Guests toggle Ready instead
    if (coop.isCoop && !level.rules.sandbox) {
      if (!coop.isHost) {
        coop.toggleReady();
        return;
      }
      setPreviewExit('cut');
      const due = lessonsDueBefore(level, save);
      const seenMarks = due.flatMap(p => p.marks);
      if (seenMarks.length > 0) setSave(s => seenMarks.reduce(markMechanicSeen, s));
      coop.startFight(level);
      return;
    }
    // The sheet is part of the screen that leaves: it fades out with the map, as one
    // picture, and is taken away at the swap (never a frame of bare map before the fight)
    setPreviewExit('cut');
    if (level.id === MAIN_LEVELS[0].id) {
      setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(level.introduces)));
      startRun(level);
      return;
    }
    // What the preview sheet already taught is simply recorded; anything bigger gets its own lesson first
    const due = lessonsDueBefore(level, save);
    const taught = due.filter(p => taughtOnPreview(p, level));
    const plans = due.filter(p => !taughtOnPreview(p, level));
    const parrySpec = resolveParrySpec(level, level.foes[level.foes.length - 1]);
    const parryMarks: string[] = parrySpec
      ? parrySpec.counter.kind === 'any'
        ? [LESSON_KEYS.mechanic('set_parry')]
        : [LESSON_KEYS.mechanic('set_parry'), LESSON_KEYS.mechanic('counter_parry')]
      : [];
    const seenMarks = [...taught.flatMap(p => p.marks), ...parryMarks];
    if (seenMarks.length > 0) setSave(s => seenMarks.reduce(markMechanicSeen, s));
    if (plans.length > 0) {
      // A lesson card comes first, over the map: the sheet fades under it
      setPreviewExit('screen');
      setOverlay({ kind: 'teaching', teaching: { plans, level } });
    } else {
      startRun(level);
    }
  };

  /** The story is over (or skipped): the first fight starts at once, with no map and no preview in between. */
  const startFirstFight = () => {
    const first = MAIN_LEVELS[0];
    setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(first.introduces)));
    startRun(first);
  };

  /** The lesson on screen was accepted: record it, then show the next one or start the fight. */
  const finishLesson = ({ plans: [done, ...rest], level }: Teaching) => {
    setSave(s => done.marks.reduce(markMechanicSeen, s));
    if (rest.length > 0) setOverlay({ kind: 'teaching', teaching: { plans: rest, level } });
    else {
      setOverlay({ kind: 'none' });
      startRun(level);
    }
  };

  const remember = useCallback((record: BattleRecord) => {
    setHistory(h => {
      const next = recordBattle(h, record);
      historyRef.current = next;
      return next;
    });
  }, []);

  /** Next stop on the main path (side branches and forked World 5 final bosses lead back to the map). */
  const nextLevelAfter = useCallback((level: LevelDef): LevelDef | null =>
    level.branchOf || isFinaleLevel(level) ? null : MAIN_LEVELS[mainIndexOf(level) + 1] ?? null, []);

  /**
   * Show Battle Results cleanly with ZERO auto-pop interruption:
   * - If the fight earned rewards (unlocks, Golden Rescue Key, or 5-5 Ending),
   *   keep the player on LevelResults until they tap the bottom "See Rewards" CTA.
   * - Otherwise show normal Map / Next / Replay footer buttons directly.
   */
  const showResults = useCallback((
    level: LevelDef,
    run: RunState,
    stars: number,
    result: ResultApplication,
    bestDpm: number | null,
    fightId: string,
    at: number,
    opts?: { triggerEnding?: boolean; recording?: FightTape['recording'] | null; startSave?: AdventureSave | null }
  ) => {
    const triggerEnding = Boolean(opts?.triggerEnding);
    const baseUnlocks = [...result.unlocks];
    // Safety net: if this cleared node still has an unclaimed reached Golden Rescue Key,
    // always include it in the post-battle rewards flow so the player can never miss it.
    if (result.cleared || stars >= 1) {
      const key = mapKeyAfter(level.id);
      if (
        key &&
        isMapKeyReached(result.save, key) &&
        !isMapKeyClaimed(result.save, key) &&
        lockedFighters(result.save).length > 0 &&
        !baseUnlocks.some(u => u.kind === 'map_key' && u.keyId === key.id)
      ) {
        baseUnlocks.push({ kind: 'map_key', keyId: key.id, star: 1 });
      }
    }
    const orderedUnlocks = orderUnlocks(baseUnlocks);
    const totalSteps = countUnlockSteps(orderedUnlocks);
    const hasMapKey = orderedUnlocks.some(u => u.kind === 'map_key');

    setScreen({
      kind: 'results',
      levelId: level.id,
      run,
      stars,
      result,
      bestDpm,
      fightId,
      recordAt: at,
      funRating: null,
      funTags: [],
      socialResult: null,
      recording: opts?.recording ?? null,
      startSave: opts?.startSave ?? null,
    }, () => {
      if (orderedUnlocks.length > 0 || triggerEnding) {
        setPendingResultRewards({
          levelId: level.id,
          unlocks: orderedUnlocks,
          totalSteps,
          hasMapKey,
          pendingEnding: triggerEnding,
        });
        setUnlocksRevealed(false);
      } else {
        setPendingResultRewards(null);
        setUnlocksRevealed(true);
      }
    });
  }, [setScreen]);

  /** Navigate straight to the Adventure Map (or next onboarding battle pre-1-3) once all post-battle rewards finish. */
  const finishRewardsToDestination = useCallback((levelId: string) => {
    const currentSave = saveRef.current;
    const lvl = getLevel(levelId);
    const nxt = nextLevelAfter(lvl);
    setPendingResultRewards(null);
    setUnlocksRevealed(true);

    // Before 1-3 clears, Adventure Map & Camp are still locked: advance smoothly to the next onboarding fight.
    if (!isMapAndCampUnlocked(currentSave)) {
      if (nxt && isLevelUnlocked(currentSave, nxt)) {
        commitAdventureFight('results_next');
        if (lvl.id === '1-1' && nxt.id === '1-2') {
          setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(nxt.introduces)));
          startRun(nxt);
          return;
        }
        setOverlay({ kind: 'preview', level: nxt });
        return;
      }
      setOverlay({ kind: 'none' });
      return;
    }

    commitAdventureFight('results_map');
    if (coop.isCoop && coop.isHost) {
      coop.returnToMap();
    }
    const highlight = nxt && isLevelUnlocked(currentSave, nxt) ? nxt.id : lvl.id;
    const queuedTutorial = pendingTutorialFighterRef.current;
    pendingTutorialFighterRef.current = null;
    setScreen(
      { kind: 'map', highlight },
      queuedTutorial && !coop.isCoop && !hasSeenFighterTutorial(saveRef.current, queuedTutorial)
        ? () =>
            setOverlay({
              kind: 'fighterTutorialPrompt',
              fighter: queuedTutorial,
              returnTo: { kind: 'map', highlight },
            })
        : undefined
    );
  }, [coop, nextLevelAfter, setSave, setScreen, startRun]);

  /** Step forward through the ordered post-battle reward session (UnlockReveal slices + mandatory FriendRescueModal keys + 5-5 ending -> Map). */
  const advanceRewardSession = useCallback((session: RewardSession) => {
    const remaining = session.remainingUnlocks;
    if (remaining.length === 0) {
      if (session.pendingEnding) {
        setOverlay({ kind: 'ending', returnToMapOnDone: true, levelId: session.levelId });
        return;
      }
      finishRewardsToDestination(session.levelId);
      return;
    }

    const first = remaining[0];
    if (first.kind === 'map_key') {
      const rest = remaining.slice(1);
      const key = getMapKey(first.keyId);
      const curSave = saveRef.current;
      if (key && isMapKeyReached(curSave, key) && !isMapKeyClaimed(curSave, key) && lockedFighters(curSave).length > 0) {
        deferredKeyIds.current.delete(key.id);
        setOverlay({
          kind: 'rescue',
          keyId: key.id,
          rewardSession: {
            ...session,
            remainingUnlocks: rest,
          },
        });
        return;
      }
      advanceRewardSession({
        ...session,
        remainingUnlocks: rest,
        completedSteps: session.completedSteps + 1,
      });
      return;
    }

    const nextKeyIdx = remaining.findIndex(u => u.kind === 'map_key');
    const batch = nextKeyIdx === -1 ? remaining : remaining.slice(0, nextKeyIdx);
    const afterBatch = nextKeyIdx === -1 ? [] : remaining.slice(nextKeyIdx);
    setOverlay({
      kind: 'unlocks',
      unlocks: batch,
      rewardSession: {
        ...session,
        remainingUnlocks: afterBatch,
      },
    });
  }, [finishRewardsToDestination]);

  /** Open the post-battle rewards flow when the player taps the bottom "See Rewards" CTA on LevelResults. */
  const handleOpenPendingRewards = useCallback(() => {
    if (!pendingResultRewards) return;
    const pending = pendingResultRewards;
    setPendingResultRewards(null);
    advanceRewardSession({
      levelId: pending.levelId,
      remainingUnlocks: pending.unlocks,
      completedSteps: 0,
      totalSteps: pending.totalSteps,
      pendingEnding: pending.pendingEnding,
    });
  }, [pendingResultRewards, advanceRewardSession]);

  /** Claim All skips remaining non-key loot reveals but ALWAYS stops to open any queued Golden Rescue Key. */
  const handleClaimAllUnlocks = useCallback(() => {
    if (overlay.kind !== 'unlocks') return;
    const session = overlay.rewardSession;
    if (!session) {
      setUnlocksRevealed(true);
      setOverlay({ kind: 'none' });
      return;
    }
    const remainingKeys = session.remainingUnlocks.filter(u => u.kind === 'map_key');
    advanceRewardSession({
      ...session,
      remainingUnlocks: remainingKeys,
      completedSteps: Math.max(0, session.totalSteps - remainingKeys.length),
    });
  }, [overlay, advanceRewardSession]);

  const handleFinish = (level: LevelDef, run: RunState, tape: FightTape) => {
    const canonicalLevel = getLevel(level.id);
    const before = saveRef.current;
    const stars = computeAdventureCoopStars(run, canonicalLevel, coop.isCoop);
    const result = applyLevelResult(before, canonicalLevel, stars, run.coins, run);
    if (result.save.unlockedCosmetics && result.save.unlockedCosmetics.length > 0) {
      WardrobeStorage.unlockAssets(result.save.unlockedCosmetics);
    }
    setSave(result.save);
    if (coop.isCoop && !canonicalLevel.rules.sandbox) {
      coop.submitFightBreakdown(run, canonicalLevel);
    }
    const bestDpm = bestDpmOn(historyRef.current, canonicalLevel.id);
    const at = Date.now();
    const fightId = `${at}-${tape.recording.seed}`;
    const record = battleRecord(canonicalLevel, run, {
      at,
      stars,
      coins: result.coinsBanked + result.starCoins + result.bountyCoins,
      fightId,
    });
    remember(record);
    stageAdventureFight(canonicalLevel, run, record, tape, { fightId, afterSave: result.save });
    const triggerEnding = isFinaleLevel(canonicalLevel) && (result.cleared || stars >= 1) && !before.endingSeen;
    showResults(canonicalLevel, run, stars, result, bestDpm, fightId, at, {
      triggerEnding,
      recording: tape.recording,
      startSave: tape.save,
    });

    // Submit finished non-practice fight to SocialHub in background for Leaderboards, Replays & Rival Head-to-Head
    if (!canonicalLevel.rules.sandbox && !devResult && !coop.isCoop) {
      const submitReq = buildAdventureSubmitRequest({
        level: canonicalLevel,
        run,
        save: before,
        stars,
        recording: tape.recording,
        challengedReplayId: challengeRival?.replayId,
      });
      void submitSocialRun(submitReq, { serverBaseUrl: socialServerBaseUrl }).then(res => {
        if (!res.ok) return;
        setScreenNow(curr =>
          curr.kind === 'results' && curr.fightId === fightId
            ? { ...curr, socialResult: res.data }
            : curr
        );
      });
    }
  };

  /** Record a defeat once when DefeatOverlay mounts over the paused board (1 wide fight_ended event!). */
  const handleDefeatRecorded = useCallback((level: LevelDef, run: RunState, tape: FightTape): RecordedDefeat => {
    const canonicalLevel = getLevel(level.id);
    const before = saveRef.current;
    const stars = computeAdventureCoopStars(run, canonicalLevel, coop.isCoop);
    const result = applyLevelResult(before, canonicalLevel, stars, run.coins, run);
    setSave(result.save);
    if (coop.isCoop && !canonicalLevel.rules.sandbox) {
      coop.submitFightBreakdown(run, canonicalLevel);
    }
    const bestDpm = bestDpmOn(historyRef.current, canonicalLevel.id);
    const at = Date.now();
    const fightId = `${at}-${tape.recording.seed}`;
    const record = battleRecord(canonicalLevel, run, {
      at,
      stars,
      coins: result.coinsBanked + result.starCoins + result.bountyCoins,
      fightId,
    });
    remember(record);
    stageAdventureFight(canonicalLevel, run, record, tape, { fightId, afterSave: result.save });
    return { result, bestDpm, fightId, recordAt: at, recording: tape.recording, startSave: tape.save };
  }, [setSave, remember, coop]);

  /** Commit staged defeat telemetry and return fresh save/relief for `<250ms` in-place retry. */
  const handleDefeatRetryStart = useCallback((level: LevelDef) => {
    commitAdventureFight('defeat_retry');
    const nextSave = saveRef.current;
    const nextRelief = resolveRunReliefOptions(level, nextSave);
    return { save: nextSave, relief: nextRelief };
  }, []);

  // Dev: the results of a canned fight, through the same path as a real one (the save is not written)
  useEffect(() => {
    if (!devResult) return;
    const level = getLevel(devResult.levelId);
    const result = applyLevelResult(save, level, devResult.stars, devResult.run.coins, devResult.run);
    setSaveState(result.save);
    saveRef.current = result.save;
    showResults(level, devResult.run, devResult.stars, result, null, `dev-${devResult.levelId}-${devResult.stars}`, Date.now());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** A fight left partway through (retreat or restart) is still a battle, once a move was made. */
  const handleLeft = (level: LevelDef, run: RunState, tape: FightTape) => {
    if (!wasFought(run)) return;
    const { save: nextSave, coinsRetained } = applyRetreatResult(saveRef.current, level, run);
    if (nextSave !== saveRef.current) setSave(nextSave);
    const at = Date.now();
    const fightId = `${at}-${tape.recording.seed}`;
    const record = battleRecord(level, run, { at, left: true, coins: coinsRetained, fightId });
    remember(record);
    trackFight(level, run, record, tape, { fightId, afterSave: nextSave });
  };

  const handleResultsRateFun = (rating: FunRating | null, tags: FunTag[]) => {
    setScreenNow(prev => (prev.kind === 'results' ? { ...prev, funRating: rating, funTags: tags } : prev));
    if (screen.kind !== 'results') return;
    const { fightId, recordAt, levelId } = screen;
    setHistory(h => {
      const next = saveBattleFeedback(h, { fightId, at: recordAt, levelId }, { funRating: rating, funTags: tags });
      historyRef.current = next;
      return next;
    });
    rateFight(fightId, { funRating: rating, funTags: tags }, { source: 'results' });
  };

  const handleCampRateBattle = (battle: BattleRecord, rating: FunRating | null, tags: FunTag[]) => {
    const match = { fightId: battle.fightId, at: battle.at, levelId: battle.levelId };
    setHistory(h => {
      const next = saveBattleFeedback(h, match, { funRating: rating, funTags: tags });
      historyRef.current = next;
      return next;
    });
    rateFight(
      battle.fightId ?? `${battle.at}-${battle.levelId}`,
      { funRating: rating, funTags: tags },
      { source: 'history' }
    );
  };

  /** Unclaimed, reached Golden Rescue Key sitting right after `levelId` (Angry Birds 2 walk-over). */
  const readyKeyAfter = (levelId: string) => {
    const key = mapKeyAfter(levelId);
    if (!key) return null;
    if (!isMapKeyReached(save, key) || isMapKeyClaimed(save, key)) return null;
    if (lockedFighters(save).length === 0) return null;
    if (deferredKeyIds.current.has(key.id)) return null;
    return key;
  };

  useKeyboardNav({
    enabled: coopModalOpen,
    priority: KEY_PRIORITY.MODAL,
    onCancel: () => setCoopModalOpen(false),
  });

  // Unified web keyboard navigation across Map, Preview, Reference, Camp, FieldGuide & Results
  useKeyboardNav({
    enabled: screen.kind === 'map' && overlay.kind === 'none' && !coopModalOpen,
    priority: KEY_PRIORITY.SCREEN,
    onConfirm: () => {
      const frontier = getFrontierLevel(save);
      setWalkingKeyId(null);
      sfx('click');
      setOverlay({ kind: 'preview', level: frontier });
      if (coop.isCoop && coop.isHost && !frontier.rules.sandbox) {
        coop.selectLevel(frontier.id, true);
      }
    },
    onCancel: () => {
      if (hostTransition) {
        if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic('map', 350);
        else music.stop();
        onExit();
      } else {
        transition.go(() => {
          if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic('map', 350);
          else music.stop();
          onExit();
        }, -1);
      }
    },
  });

  useKeyboardNav({
    enabled: overlay.kind === 'preview' && !coopModalOpen,
    priority: KEY_PRIORITY.SHEET,
    onConfirm: () => {
      if (overlay.kind === 'preview') {
        handlePlay(overlay.level);
      }
    },
    onCancel: () => {
      setPreviewExit('slide');
      setOverlay({ kind: 'none' });
    },
  });

  useKeyboardNav({
    enabled: overlay.kind === 'reference',
    priority: KEY_PRIORITY.MODAL,
    onCancel: () =>
      setOverlay(
        overlay.kind === 'reference' && overlay.returnPreviewLevel
          ? { kind: 'preview', level: overlay.returnPreviewLevel }
          : { kind: 'none' }
      ),
  });

  useKeyboardNav({
    enabled: (screen.kind === 'camp' || screen.kind === 'guide') && overlay.kind === 'none',
    priority: KEY_PRIORITY.SCREEN,
    onCancel: () => setScreen({ kind: 'map' }),
  });

  useKeyboardNav({
    enabled: screen.kind === 'results' && overlay.kind === 'none' && !coopModalOpen,
    priority: KEY_PRIORITY.SCREEN,
    onConfirm: () => {
      if (screen.kind !== 'results') return;
      if (pendingResultRewards !== null) {
        sfx('confirm');
        handleOpenPendingRewards();
        return;
      }
      if (coop.isCoop && !coop.isHost) return;
      cancelPendingUnlockReveal();
      const lvl = getLevel(screen.levelId);
      const nxt = nextLevelAfter(lvl);
      const canNext = (screen.result.cleared || screen.stars > 0) && Boolean(nxt && isLevelUnlocked(save, nxt));
      if (canNext && nxt) {
        commitAdventureFight('results_next');
        if (coop.isCoop && coop.isHost) {
          coop.selectLevel(nxt.id, true);
          setScreen({ kind: 'map', highlight: nxt.id }, () => setOverlay({ kind: 'preview', level: nxt }));
          return;
        }
        const key = readyKeyAfter(lvl.id);
        const justUnlockedMapAndWorkshop =
          lvl.id === '1-3' &&
          screen.result.unlocks.some(u => u.kind === 'feature' && (u.feature === 'workshop' || u.feature === 'coins'));
        if (key) {
          setScreen({ kind: 'map', highlight: lvl.id }, () => setWalkingKeyId(key.id));
        } else if (justUnlockedMapAndWorkshop) {
          // Right after beating 1-3, bring the player onto the newly unlocked Adventure Map for the Map -> Camp -> Workshop walkthrough
          setScreen({ kind: 'map', highlight: nxt.id });
        } else if (lvl.id === '1-1' && nxt.id === '1-2') {
          // Seamless 1-1 -> 1-2 launch: skip preview menu churn since 1-2 teaches Hearts & Snowball live on the board!
          setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(nxt.introduces)));
          startRun(nxt);
        } else {
          const nextIsNew =
            !save.seenMechanics.includes(nxt.introduces) ||
            (nxt.id === TOGGLE_CHALLENGES_DEBUT_LEVEL && !isLevelCleared(save, nxt.id));
          if (!nextIsNew && !nxt.isBoss) {
            startRun(nxt);
          } else {
            setOverlay({ kind: 'preview', level: nxt });
          }
        }
      } else {
        commitAdventureFight('results_retry');
        if (coop.isCoop && !lvl.rules.sandbox) {
          if (coop.isHost) coop.startFight(lvl);
          return;
        }
        startRun(lvl, { isRetry: true });
      }
    },
    onRetry: () => {
      if (screen.kind !== 'results') return;
      if (pendingResultRewards !== null) return;
      if (coop.isCoop && !coop.isHost) return;
      cancelPendingUnlockReveal();
      const lvl = getLevel(screen.levelId);
      commitAdventureFight('results_retry');
      if (coop.isCoop && !lvl.rules.sandbox) {
        if (coop.isHost) coop.startFight(lvl);
        return;
      }
      startRun(lvl, { isRetry: true });
    },
    onCancel: () => {
      if (screen.kind !== 'results') return;
      if (pendingResultRewards !== null) return;
      if (!isMapAndCampUnlocked(save)) return;
      cancelPendingUnlockReveal();
      const lvl = getLevel(screen.levelId);
      const nxt = nextLevelAfter(lvl);
      commitAdventureFight('results_map');
      if (coop.isCoop && coop.isHost) {
        coop.returnToMap();
      }
      const key = readyKeyAfter(lvl.id);
      setScreen(
        { kind: 'map', highlight: key ? lvl.id : nxt && isLevelUnlocked(save, nxt) ? nxt.id : lvl.id },
        () => { if (key) setWalkingKeyId(key.id); }
      );
    },
  });

  const launchFighterTutorial = useCallback((fighter: CharacterName, returnTo: SandboxReturn) => {
    const cfg = buildFighterTutorialConfig(fighter, saveRef.current);
    setSave(s => markCoachMarkSeen(s, COACH_KEYS.fighterTutorial(fighter)));
    setPreviewExit('cut');
    setScreen({
      kind: 'run',
      levelId: cfg.level.id,
      seed: cfg.seed,
      fighterTutorial: fighter,
      sandboxReturn: returnTo,
    });
  }, [setSave, setScreen]);

  const maybePromptFighterTutorial = useCallback((fighter: CharacterName, returnTo: SandboxReturn) => {
    if (coop.isCoop) return;
    if (hasSeenFighterTutorial(saveRef.current, fighter)) return;
    setOverlay({ kind: 'fighterTutorialPrompt', fighter, returnTo });
  }, [coop.isCoop]);

  const previewLevel = overlay.kind === 'preview' ? overlay.level : null;
  const activeTeaching = overlay.kind === 'teaching' ? overlay.teaching : null;
  const activeReference = overlay.kind === 'reference' ? overlay.mechanic : null;
  const activeUnlocks = overlay.kind === 'unlocks' ? overlay.unlocks : [];
  const activeRescueKeyId = overlay.kind === 'rescue' ? overlay.keyId : null;

  let body: React.ReactNode = null;
  if (screen.kind === 'story') {
    body = <StoryIntro fighter={save.selectedFighter} onDone={startFirstFight} />;
  } else if (screen.kind === 'map') {
    const mapActive = overlay.kind === 'none';
    body = (
      <AdventureMap
        save={save}
        active={mapActive}
        highlightLevelId={screen.highlight}
        walkingKeyId={walkingKeyId}
        onOpenMapKey={keyId => { setWalkingKeyId(null); setOverlay({ kind: 'rescue', keyId }); }}
        onWalkKeyArrived={keyId => { setWalkingKeyId(null); setOverlay({ kind: 'rescue', keyId }); }}
        onPathsRevealed={ids => setSave(s => markPathsRevealed(s, ids))}
        onMapProgressSeen={levelId => setSave(s => markMapProgressSeen(s, levelId))}
        onSelectLevel={l => {
          setWalkingKeyId(null);
          sfx('click');
          setOverlay({ kind: 'preview', level: l });
          if (coop.isCoop && coop.isHost && !l.rules.sandbox) {
            coop.selectLevel(l.id, true);
          }
        }}
        onOpenCamp={() => { setWalkingKeyId(null); sfx('confirm'); setScreen({ kind: 'camp' }); }}
        onOpenGuide={() => { setWalkingKeyId(null); sfx('confirm'); setScreen({ kind: 'guide' }); }}
        onOpenCoop={() => { setWalkingKeyId(null); setCoopModalOpen(true); }}
        coopPartyCount={coop.isCoop ? coop.connectedCount : 0}
        coopBanner={
          coop.isCoop && coop.roomCode ? (
            <AdventureCoopBanner
              roomCode={coop.roomCode}
              isHost={coop.isHost}
              connectedCount={coop.connectedCount}
              connectionState={coop.connectionState}
              spectatingFight={coop.spectatingFight}
              notice={coop.notice}
              onOpenModal={() => setCoopModalOpen(true)}
            />
          ) : null
        }
        onExit={() => {
          if (hostTransition) {
            if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic('map', 350);
            else music.stop();
            onExit();
          } else {
            transition.go(() => {
              if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic('map', 350);
              else music.stop();
              onExit();
            }, -1);
          }
        }}
      />
    );
  } else if (screen.kind === 'run') {
    const fighterTutorial = screen.fighterTutorial;
    const tutorialConfig = fighterTutorial ? buildFighterTutorialConfig(fighterTutorial, save) : null;
    const rawLevel = tutorialConfig ? tutorialConfig.level : getLevel(screen.levelId);
    // Keep Practice Arena (`1-4D`) on 2-feature (Shape & Color) cards until the player reaches Battle 5 (`attr_number`)
    const baseLevel: LevelDef =
      !tutorialConfig && rawLevel.rules.sandbox && !save.seenMechanics.includes('attr_number') && !isLevelCleared(save, '1-5')
        ? { ...rawLevel, rules: { ...rawLevel.rules, attributes: ['shape', 'color'], boardSize: 9 } }
        : rawLevel;
    const isCoopFight = Boolean(coop.isCoop && !baseLevel.rules.sandbox && !coop.spectatingFight);
    const level: LevelDef = isCoopFight
      ? scaleAdventureLevelForCoop(baseLevel, coop.partySize, coop.activeFight?.waveMaxHps)
      : baseLevel;
    const runSave = tutorialConfig ? tutorialConfig.tutorialSave : save;
    const relief = resolveRunReliefOptions(baseLevel, runSave);
    const sandboxReturn = screen.sandboxReturn;
    const handleSandboxReturn = sandboxReturn
      ? () => {
          if (sandboxReturn.kind === 'map') {
            setScreen({ kind: 'map', highlight: sandboxReturn.highlight });
          } else if (sandboxReturn.kind === 'camp') {
            setScreen({ kind: 'camp', tab: sandboxReturn.tab, returnLevelId: sandboxReturn.returnLevelId });
          } else {
            const retLvl = getLevel(sandboxReturn.levelId);
            setScreen({ kind: 'map', highlight: retLvl.id }, () => setOverlay({ kind: 'preview', level: retLvl }));
          }
        }
      : undefined;
    const sandboxReturnLabel = sandboxReturn
      ? sandboxReturn.kind === 'preview'
        ? fighterTutorial
          ? 'Back to Battle'
          : 'Back to Preview'
        : sandboxReturn.kind === 'camp'
          ? 'Back to Camp'
          : 'Back to Map'
      : undefined;
    body = (
      <AdventureRun
        key={`${screen.levelId}-${fighterTutorial ?? 'std'}-${screen.coopFightId ?? screen.seed}`}
        level={level}
        save={runSave}
        seed={screen.seed}
        relief={relief}
        featuresOverride={tutorialConfig?.features}
        fighterTutorial={fighterTutorial}
        runOverrides={
          screen.forceOpeningTutorial || isCoopFight
            ? {
                ...(screen.forceOpeningTutorial ? { forceOpeningTutorial: true } : {}),
                ...(isCoopFight ? { isCoop: true } : {}),
              }
            : undefined
        }
        coopSession={isCoopFight ? coop.combatSession : undefined}
        initialIsRetry={screen.isRetry}
        sandboxReturnLabel={sandboxReturnLabel}
        onSandboxReturn={handleSandboxReturn}
        autoPlayer={autoPlayer}
        onFinish={(run, tape) => handleFinish(level, run, tape)}
        onQuit={(run, tape) => {
          handleLeft(level, run, tape);
          if (isCoopFight && coop.isHost) {
            coop.returnToMap();
          }
          if (handleSandboxReturn) {
            handleSandboxReturn();
            return;
          }
          if (!isMapAndCampUnlocked(saveRef.current)) {
            if (level.id === MAIN_LEVELS[0].id) {
              onExit();
            } else {
              setScreen({ kind: 'map', highlight: level.id }, () => setOverlay({ kind: 'preview', level: baseLevel }));
            }
            return;
          }
          setScreen({ kind: 'map', highlight: level.id });
        }}
        onExitToMenu={(run, tape) => {
          handleLeft(level, run, tape);
          onExit();
        }}
        onRestart={(run, tape) => {
          handleLeft(level, run, tape);
          if (fighterTutorial) {
            launchFighterTutorial(fighterTutorial, sandboxReturn ?? { kind: 'map' });
            return;
          }
          if (isCoopFight) {
            if (coop.isHost) coop.startFight(baseLevel);
            return;
          }
          startRun(baseLevel, { isRetry: true });
        }}
        onCoachMarkSeen={id => setSave(s => markCoachMarkSeen(s, id))}
        onDefeatRecorded={(run, tape) => handleDefeatRecorded(baseLevel, run, tape)}
        onShowDefeatBreakdown={(run, recorded) => {
          const stars = computeAdventureCoopStars(run, baseLevel, isCoopFight);
          showResults(baseLevel, run, stars, recorded.result, recorded.bestDpm, recorded.fightId, recorded.recordAt, {
            recording: recorded.recording,
            startSave: recorded.startSave,
          });
        }}
        onDefeatRetryStart={() => handleDefeatRetryStart(baseLevel)}
        onDefeatCamp={tab => {
          if (!isMapAndCampUnlocked(saveRef.current)) return;
          commitAdventureFight('results_camp');
          setScreen({ kind: 'camp', tab, returnLevelId: level.id });
        }}
        onDefeatMap={() => {
          if (!isMapAndCampUnlocked(saveRef.current)) return;
          commitAdventureFight('results_map');
          if (isCoopFight && coop.isHost) coop.returnToMap();
          setScreen({ kind: 'map', highlight: level.id });
        }}
        onToggleTailwind={active => setSave(s => setTailwindActive(s, active))}
        effects={save.effectsOn && !reducedMotion}
        onToggleEffects={
          reducedMotion
            ? undefined
            : () => {
                const next = !save.effectsOn;
                FightEffectsStorage.set(next);
                setSave(s => ({ ...s, effectsOn: next }));
              }
        }
        challengeRival={challengeRival}
      />
    );
  } else if (screen.kind === 'results') {
    const level = getLevel(screen.levelId);
    const next = nextLevelAfter(level);
    const mapAndCampOpen = isMapAndCampUnlocked(save);
    body = (
      <LevelResults
        level={level}
        run={screen.run}
        fightId={screen.fightId}
        stars={screen.stars}
        result={screen.result}
        recording={screen.recording}
        startSave={screen.startSave}
        bestDpm={screen.bestDpm}
        unlocksRevealed={unlocksRevealed}
        mapUnlocked={mapAndCampOpen}
        campUnlocked={mapAndCampOpen}
        pendingUnlocksCount={pendingResultRewards?.totalSteps ?? 0}
        pendingHasMapKey={pendingResultRewards?.hasMapKey ?? false}
        pendingEnding={pendingResultRewards?.pendingEnding ?? false}
        onOpenUnlocks={pendingResultRewards ? handleOpenPendingRewards : undefined}
        nextLevel={next}
        nextUnlocked={!!next && isLevelUnlocked(save, next)}
        funRating={screen.funRating}
        funTags={screen.funTags}
        onRateFun={handleResultsRateFun}
        onReplayOpened={() => {
          markReplayOpened(screen.fightId);
        }}
        socialResult={screen.socialResult ?? null}
        socialServerBaseUrl={socialServerBaseUrl}
        onOpenLeaderboard={() =>
          socialFallback.openLeaderboard(adventureLeaderboardScope(level.id), undefined, undefined, { lockScope: true })
        }
        onWatchRival={socialFallback.watchReplayId}
        onCopyRivalBuild={
          screen.socialResult?.rival
            ? () => {
                const res = applyCopiedBuild(saveRef.current, screen.socialResult!.rival!.entry.build);
                setSave(res.save);
              }
            : undefined
        }
        onRematchRival={
          screen.socialResult?.rival && onChallengeEntry
            ? () => {
                commitAdventureFight('results_rematch');
                onChallengeEntry(screen.socialResult!.rival!.entry);
              }
            : undefined
        }
        onRetry={() => {
          cancelPendingUnlockReveal();
          commitAdventureFight('results_retry');
          if (coop.isCoop && !level.rules.sandbox) {
            if (coop.isHost) coop.startFight(level);
            return;
          }
          startRun(level, { isRetry: true });
        }}
        onWatchEnding={isFinaleLevel(level) ? () => setOverlay({ kind: 'ending', levelId: level.id }) : undefined}
        onNext={() => {
          cancelPendingUnlockReveal();
          commitAdventureFight('results_next');
          if (coop.isCoop && coop.isHost && next) {
            coop.selectLevel(next.id, true);
            setScreen({ kind: 'map', highlight: next.id }, () => setOverlay({ kind: 'preview', level: next }));
            return;
          }
          const key = readyKeyAfter(level.id);
          const justUnlockedMapAndWorkshop =
            level.id === '1-3' &&
            screen.result.unlocks.some(u => u.kind === 'feature' && (u.feature === 'workshop' || u.feature === 'coins'));
          if (key) {
            setScreen({ kind: 'map', highlight: level.id }, () => setWalkingKeyId(key.id));
          } else if (justUnlockedMapAndWorkshop) {
            // Right after beating 1-3, take the player onto the newly unlocked Adventure Map for the Map -> Camp -> Workshop tour
            setScreen({ kind: 'map', highlight: next?.id ?? level.id });
          } else if (next) {
            if (level.id === '1-1' && next.id === '1-2') {
              // Seamless 1-1 -> 1-2 launch: jump straight onto the live 1-2 board with Blast Powder + Snowball!
              setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(next.introduces)));
              startRun(next);
            } else {
              // Keep LevelPreview for NEW mechanics, bosses, or the 1-8 toggle-challenge debut; fast-launch repeat levels!
              const nextIsNew =
                !save.seenMechanics.includes(next.introduces) ||
                (next.id === TOGGLE_CHALLENGES_DEBUT_LEVEL && !isLevelCleared(save, next.id));
              if (!nextIsNew && !next.isBoss) {
                startRun(next);
              } else {
                setOverlay({ kind: 'preview', level: next });
              }
            }
          }
        }}
        onMap={() => {
          cancelPendingUnlockReveal();
          commitAdventureFight('results_map');
          if (coop.isCoop && coop.isHost) {
            coop.returnToMap();
          }
          const key = readyKeyAfter(level.id);
          setScreen(
            { kind: 'map', highlight: key ? level.id : next && isLevelUnlocked(save, next) ? next.id : level.id },
            () => { if (key) setWalkingKeyId(key.id); }
          );
        }}
        coopComparison={coop.isCoop ? coop.lastFightComparison : null}
        coopBreakdowns={coop.isCoop ? coop.lastFightBreakdowns : undefined}
        coopRoomCode={coop.isCoop ? coop.roomCode : null}
        coopIsHost={coop.isHost}
        coopPartySize={coop.partySize}
        onCamp={requestedTab => {
          cancelPendingUnlockReveal();
          commitAdventureFight('results_camp');
          // Land on the requested tab (e.g. Skill Tree / Workshop quick-action), the unlocked feature tab, or Bounties
          const tab: CampTab | undefined =
            requestedTab ??
            screen.result.unlocks.flatMap(u => (u.kind === 'feature' ? [CAMPAIGN_FEATURES[u.feature].open?.destination.tab] : []))[0] ??
            (screen.result.completedBounties.length > 0 ? 'bounties' : undefined);
          const returnLevelId = next && isLevelUnlocked(save, next) ? next.id : level.id;
          setScreen({ kind: 'camp', tab, returnLevelId });
        }}
      />
    );
  } else if (screen.kind === 'camp') {
    const returnLevel = screen.returnLevelId ? getLevel(screen.returnLevelId) : null;
    body = (
      <LazyScreenBoundary>
        <LazyCamp
          save={save}
          history={history}
          initialTab={screen.tab}
          initialBountyId={screen.highlightBountyId}
          returnLevel={returnLevel}
          onReturnToLevel={lvl => {
            sfx('confirm');
            // Skip the Map + LevelPreview detour when the level's mechanic is already seen!
            const extraLessons = lessonsDueBefore(lvl, save).filter(p => !taughtOnPreview(p, lvl));
            if (extraLessons.length === 0 && save.seenMechanics.includes(lvl.introduces)) {
              startRun(lvl);
            } else {
              setScreen({ kind: 'map', highlight: lvl.id }, () => setOverlay({ kind: 'preview', level: lvl }));
            }
          }}
          onChange={nextSave => {
            const prevFighter = saveRef.current.selectedFighter;
            setSave(nextSave);
            if (nextSave.selectedFighter !== prevFighter) {
              maybePromptFighterTutorial(nextSave.selectedFighter, {
                kind: 'camp',
                tab: 'fighters',
                returnLevelId: screen.returnLevelId,
              });
            }
          }}
          onPracticeFighterTutorial={fighter =>
            launchFighterTutorial(fighter, {
              kind: 'camp',
              tab: 'fighters',
              returnLevelId: screen.returnLevelId,
            })
          }
          onRateBattle={handleCampRateBattle}
          onTestLoadout={
            isLevelCleared(save, '1-4')
              ? activeTab => {
                  setScreen({
                    kind: 'run',
                    levelId: '1-4D',
                    seed: randomSeed(),
                    sandboxReturn: {
                      kind: 'camp',
                      tab: activeTab ?? screen.tab,
                      returnLevelId: screen.returnLevelId,
                    },
                  });
                }
              : undefined
          }
          onClose={() => setScreen({ kind: 'map' })}
          onReplayWalkthrough={() => startRun(MAIN_LEVELS[0], { forceOpeningTutorial: true })}
          onSaveRestored={() => {
            const reloaded = loadAdventureSave();
            setSaveState(reloaded);
            saveRef.current = reloaded;
          }}
        />
      </LazyScreenBoundary>
    );
  } else if (screen.kind === 'guide') {
    body = (
      <LazyScreenBoundary>
        <LazyFieldGuide
          save={save}
          onReplayWalkthrough={() => startRun(MAIN_LEVELS[0], { forceOpeningTutorial: true })}
          onJumpToBounty={
            save.bountiesUnlocked
              ? bountyId => setScreen({ kind: 'camp', tab: 'bounties', highlightBountyId: bountyId })
              : undefined
          }
          onClose={() => setScreen({ kind: 'map' })}
        />
      </LazyScreenBoundary>
    );
  }

  return (
    <View style={st.root}>
      <Animated.View style={[st.screen, transition.style]} pointerEvents={transition.leaving ? 'none' : 'auto'}>
        {body}
        {/* Inside the screen layer: the sheet leaves with its screen, and its layer's one opacity keeps them one picture */}
        <LevelPreview
          level={previewLevel}
          save={save}
          exit={previewExit}
          coopBar={
            coop.isCoop && coop.roomCode && previewLevel && !previewLevel.rules.sandbox
              ? ({
                  roomCode: coop.roomCode,
                  isHost: coop.isHost,
                  players: coop.players,
                  localPlayer: coop.localPlayer,
                  partySize: coop.partySize,
                  hpMultiplier: coop.hpMultiplier,
                  spectatingFight: coop.spectatingFight,
                  canStartFight: coop.canStartFight,
                  allGuestsReady: coop.allGuestsReady,
                  readyCount: coop.readyCount,
                  connectedCount: coop.connectedCount,
                  isPreviewPhase: coop.snapshot?.phase === 'preview',
                  onToggleReady: coop.toggleReady,
                  onStartPartyFight: () => handlePlay(previewLevel),
                  onOpenPartyModal: () => setCoopModalOpen(true),
                } satisfies AdventureCoopPreviewBarProps)
              : null
          }
          onClose={() => { setPreviewExit('slide'); setOverlay({ kind: 'none' }); }}
          onPlay={handlePlay}
          onSelectFighter={f => {
            sfx('click');
            const changed = f !== saveRef.current.selectedFighter;
            setSave(s => ({ ...s, selectedFighter: f }));
            if (changed && previewLevel) {
              maybePromptFighterTutorial(f, { kind: 'preview', levelId: previewLevel.id });
            }
          }}
          onSelectCharm={id => { sfx('click'); setSave(s => toggleCharm(s, id)); }}
          onSelectEvolution={(weaponId, evoId) => { setSave(s => equipWeaponEvolution(s, weaponId, evoId)); }}
          onJumpToBounty={bountyId => {
            const returnLevelId = previewLevel?.id;
            setPreviewExit('cut');
            setScreen({ kind: 'camp', tab: 'bounties', returnLevelId, highlightBountyId: bountyId });
          }}
          onToggleChallenge={(levelId, challengeId) => { sfx('click'); setSave(s => toggleLevelChallenge(s, levelId, challengeId)); }}
          onToggleTailwind={active => { sfx('click'); setSave(s => setTailwindActive(s, active)); }}
          onSelectWager={tier => { sfx('click'); setSave(s => setCauldronWager(s, tier)); }}
          onApplyLoadout={nextSave => setSave(nextSave)}
          onTestLoadout={
            previewLevel && !previewLevel.rules.sandbox && isLevelCleared(save, '1-4')
              ? () => {
                  sfx('confirm');
                  const lvlId = previewLevel.id;
                  setPreviewExit('cut');
                  setScreen({
                    kind: 'run',
                    levelId: '1-4D',
                    seed: randomSeed(),
                    sandboxReturn: { kind: 'preview', levelId: lvlId },
                  });
                }
              : undefined
          }
          localBestDpm={previewLevel ? bestDpmOn(history, previewLevel.id) : null}
          socialServerBaseUrl={socialServerBaseUrl}
          onOpenLeaderboard={socialFallback.openLeaderboard}
          onWatchReplayId={socialFallback.watchReplayId}
          onChallengeEntry={onChallengeEntry}
          onShowMechanic={id =>
            setOverlay({
              kind: 'reference',
              mechanic: MECHANICS[id],
              returnPreviewLevel: previewLevel ?? undefined,
            })
          }
          onOpenCamp={tab => {
            // The lesson was read and is being acted on: it counts as seen, and the fight waits on the map
            sfx('confirm');
            const returnLevelId = previewLevel?.id;
            if (previewLevel) setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(previewLevel.introduces)));
            setPreviewExit('cut');
            setScreen({ kind: 'camp', tab, returnLevelId });
          }}
        />
      </Animated.View>
      {activeTeaching ? (
        <MechanicIntro
          mechanic={activeTeaching.plans[0].mechanic}
          prelude={activeTeaching.plans[0].prelude}
          fighter={save.selectedFighter}
          brief
          cta={activeTeaching.plans.length > 1 ? `Next: ${activeTeaching.plans[1].mechanic.title}` : activeTeaching.level.rules.sandbox ? 'Start practising' : 'Let\'s play!'}
          onClose={() => finishLesson(activeTeaching)}
        />
      ) : (
        <MechanicIntro
          mechanic={activeReference}
          fighter={save.selectedFighter}
          cta="Close"
          quiz={false}
          dismissible
          onClose={() =>
            setOverlay(
              overlay.kind === 'reference' && overlay.returnPreviewLevel
                ? { kind: 'preview', level: overlay.returnPreviewLevel }
                : { kind: 'none' }
            )
          }
        />
      )}
      {activeUnlocks.length > 0 && (() => {
        const rewardSession = overlay.kind === 'unlocks' ? overlay.rewardSession : undefined;
        const unlockFinalExitLabel = (() => {
          if (!rewardSession) return undefined;
          if (isMapAndCampUnlocked(save)) return 'Go to Map';
          const nxt = nextLevelAfter(getLevel(rewardSession.levelId));
          if (nxt && isLevelUnlocked(save, nxt)) return `Next: ${formatBattleShort(nxt.id)}`;
          return 'Continue';
        })();
        return (
        <LazyModalBoundary>
          <LazyUnlockReveal
            unlocks={activeUnlocks}
            save={save}
            stepOffset={rewardSession?.completedSteps ?? 0}
            totalSteps={rewardSession?.totalSteps}
            finalExitLabel={unlockFinalExitLabel}
            navigatesOnDone={Boolean(rewardSession)}
            onClaimAll={rewardSession ? handleClaimAllUnlocks : undefined}
            onUseFighter={name => {
              const changed = name !== saveRef.current.selectedFighter;
              setSave(s => ({ ...s, selectedFighter: name }));
              if (changed && !coop.isCoop && !hasSeenFighterTutorial(saveRef.current, name)) {
                pendingTutorialFighterRef.current = name;
              }
            }}
            onEquipCharm={id => setSave(s => equipCharm(s, id))}
            onSwapCharm={(replaceId, withId) => { sfx('confirm'); setSave(s => swapCharm(s, replaceId, withId)); }}
            onEquipEvolution={(weaponId: string, evoId: string) => {
              sfx('confirm');
              setSave(s => equipWeaponEvolution(s, weaponId, evoId));
            }}
            onOpenArmory={() => {
              commitAdventureFight('unlock_armory');
              let returnLevelId: string | undefined;
              const srcLevelId = rewardSession?.levelId ?? (screen.kind === 'results' ? screen.levelId : undefined);
              if (srcLevelId) {
                const lvl = getLevel(srcLevelId);
                const nxt = nextLevelAfter(lvl);
                returnLevelId = nxt && isLevelUnlocked(save, nxt) ? nxt.id : srcLevelId;
              }
              setScreen({ kind: 'camp', tab: 'armory', returnLevelId });
            }}
            onOpenFeature={feature => {
              if (feature === 'workshop') {
                // On 1-3 victory, land on AdventureMap first so adv_map_intro -> adv_camp_nudge guides the player into Camp & Workshop!
                commitAdventureFight('unlock_feature');
                if (coop.isCoop && coop.isHost) coop.returnToMap();
                const lvl = getLevel('1-3');
                const nxt = MAIN_LEVELS[mainIndexOf(lvl) + 1] ?? null;
                setScreen({ kind: 'map', highlight: nxt?.id ?? '1-4' });
                return;
              }
              const open = CAMPAIGN_FEATURES[feature].open;
              if (open) {
                commitAdventureFight('unlock_feature');
                let returnLevelId: string | undefined;
                const srcLevelId = rewardSession?.levelId ?? (screen.kind === 'results' ? screen.levelId : undefined);
                if (srcLevelId) {
                  const lvl = getLevel(srcLevelId);
                  const nxt = nextLevelAfter(lvl);
                  returnLevelId = nxt && isLevelUnlocked(save, nxt) ? nxt.id : srcLevelId;
                }
                setScreen(screenFor(open.destination, returnLevelId));
              }
            }}
            onShowPath={id => {
              commitAdventureFight('unlock_path');
              if (coop.isCoop && coop.isHost) coop.returnToMap();
              setScreen({ kind: 'map', highlight: id });
            }}
            onDone={info => {
              if (info?.navigated) {
                setUnlocksRevealed(true);
                return;
              }
              if (rewardSession) {
                advanceRewardSession({
                  ...rewardSession,
                  completedSteps: rewardSession.completedSteps + countUnlockSteps(activeUnlocks),
                });
                return;
              }
              setUnlocksRevealed(true);
              const queuedTutorial = pendingTutorialFighterRef.current;
              pendingTutorialFighterRef.current = null;
              if (queuedTutorial && !coop.isCoop && !hasSeenFighterTutorial(saveRef.current, queuedTutorial)) {
                setOverlay({
                  kind: 'fighterTutorialPrompt',
                  fighter: queuedTutorial,
                  returnTo: { kind: 'map' },
                });
              } else {
                setOverlay({ kind: 'none' });
              }
            }}
          />
        </LazyModalBoundary>
        );
      })()}
      <FriendRescueModal
        keyDef={activeRescueKeyId ? getMapKey(activeRescueKeyId) ?? null : null}
        save={save}
        allowDefer={overlay.kind === 'rescue' ? !overlay.rewardSession : true}
        rewardStepLabel={
          overlay.kind === 'rescue' && overlay.rewardSession && overlay.rewardSession.totalSteps > 1
            ? `${overlay.rewardSession.completedSteps + 1} OF ${overlay.rewardSession.totalSteps}`
            : undefined
        }
        onRescue={(keyId, fighterName) => {
          deferredKeyIds.current.delete(keyId);
          setSave(s => claimMapKey(s, keyId, fighterName));
        }}
        onUseFighter={fighterName => {
          const changed = fighterName !== saveRef.current.selectedFighter;
          setSave(s => ({ ...s, selectedFighter: fighterName }));
          if (changed && !coop.isCoop && !hasSeenFighterTutorial(saveRef.current, fighterName)) {
            pendingTutorialFighterRef.current = fighterName;
          }
        }}
        onClose={deferred => {
          const session = overlay.kind === 'rescue' ? overlay.rewardSession : undefined;
          if (session) {
            advanceRewardSession({
              ...session,
              completedSteps: session.completedSteps + 1,
            });
            return;
          }
          if (deferred && activeRescueKeyId) deferredKeyIds.current.add(activeRescueKeyId);
          const queuedTutorial = pendingTutorialFighterRef.current;
          pendingTutorialFighterRef.current = null;
          if (!deferred && queuedTutorial && !coop.isCoop && !hasSeenFighterTutorial(saveRef.current, queuedTutorial)) {
            setOverlay({
              kind: 'fighterTutorialPrompt',
              fighter: queuedTutorial,
              returnTo: { kind: 'map' },
            });
          } else {
            setOverlay({ kind: 'none' });
          }
        }}
      />
      <FighterTutorialPrompt
        fighter={overlay.kind === 'fighterTutorialPrompt' ? overlay.fighter : null}
        onStartTutorial={fighter => {
          const returnTo = overlay.kind === 'fighterTutorialPrompt' ? overlay.returnTo : { kind: 'map' as const };
          launchFighterTutorial(fighter, returnTo);
        }}
        onSkip={fighter => {
          const returnTo = overlay.kind === 'fighterTutorialPrompt' ? overlay.returnTo : { kind: 'map' as const };
          setSave(s => markCoachMarkSeen(s, COACH_KEYS.fighterTutorial(fighter)));
          setOverlay(
            returnTo.kind === 'preview'
              ? { kind: 'preview', level: getLevel(returnTo.levelId) }
              : { kind: 'none' }
          );
        }}
      />
      {(hasOpenedEnding || overlay.kind === 'ending') && (
        <LazyModalBoundary>
          <LazyStoryEndingModal
            visible={overlay.kind === 'ending'}
            save={save}
            onDone={() => {
              const returnToMap = overlay.kind === 'ending' && Boolean(overlay.returnToMapOnDone);
              const returnLevelId = overlay.kind === 'ending' && overlay.levelId ? overlay.levelId : '5-5';
              setSave(markEndingSeen);
              if (returnToMap) {
                finishRewardsToDestination(returnLevelId);
              } else {
                setOverlay({ kind: 'none' });
              }
            }}
            onOpenSummit={onOpenSummit ? () => {
              commitAdventureFight('ending_summit');
              setSave(markEndingSeen);
              clearPendingTimers();
              if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic(undefined, 350);
              else music.stop();
              onOpenSummit();
            } : undefined}
          />
        </LazyModalBoundary>
      )}
      {/* Quiet perimeter Soundtrack, Leaderboard & Settings medallions on Adventure Map */}
      {screen.kind === 'map' && overlay.kind === 'none' && (
        isCompactMapControls ? (
          <View
            pointerEvents="box-none"
            style={[
              st.mapUtilityRow,
              {
                right: Math.max(12, insets.right + 10),
                bottom: isShortLandscape
                  ? Math.max(insets.bottom, 6) + 58
                  : 84 + insets.bottom,
              },
            ]}
          >
            <TouchableOpacity
              testID="adventure-leaderboard-trigger"
              accessibilityRole="button"
              accessibilityLabel="Leaderboards and Friends"
              hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
              activeOpacity={0.85}
              onPress={() => {
                sfx('click');
                socialFallback.openLeaderboard(
                  adventureLeaderboardScope(getFrontierLevel(save).id),
                  undefined,
                  undefined,
                  { lockScope: false },
                );
              }}
              style={[st.mapUtilityBtn, PAPER_SHADOW.md]}
            >
              <CraftIcon name="trophy" size={22} />
            </TouchableOpacity>
            <View style={[st.mapUtilityMusicWrap, PAPER_SHADOW.md]}>
              <SongSwitcherPill
                iconOnly
                testID="map-song-switcher"
                style={st.mapUtilityMusicTrigger}
              />
              <View pointerEvents="none" style={st.mapUtilityMusicOverlay}>
                <CraftIcon name="music-note" size={21} />
              </View>
            </View>
            <TouchableOpacity
              testID="adventure-settings-trigger"
              accessibilityRole="button"
              accessibilityLabel="Settings"
              hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
              activeOpacity={0.85}
              onPress={() => {
                sfx('click');
                setOverlay({ kind: 'settings' });
              }}
              style={[st.mapUtilityBtn, PAPER_SHADOW.md]}
            >
              <CraftIcon name="gear" size={22} />
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View
              pointerEvents="box-none"
              style={[
                st.songSwitcherFabWrap,
                {
                  left: Math.max(12, insets.left + 8),
                  bottom: 92 + insets.bottom,
                  maxWidth: 196,
                },
              ]}
            >
              <SongSwitcherPill
                compact
                testID="map-song-switcher"
                style={[st.songSwitcherCraftPill, PAPER_SHADOW.sm]}
              />
            </View>
            <View
              pointerEvents="box-none"
              style={[
                st.mapUtilityRow,
                {
                  right: Math.max(12, insets.right + 10),
                  bottom: 92 + insets.bottom,
                },
              ]}
            >
              <TouchableOpacity
                testID="adventure-leaderboard-trigger"
                accessibilityRole="button"
                accessibilityLabel="Leaderboards and Friends"
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                activeOpacity={0.85}
                onPress={() => {
                  sfx('click');
                  socialFallback.openLeaderboard(
                    adventureLeaderboardScope(getFrontierLevel(save).id),
                    undefined,
                    undefined,
                    { lockScope: false },
                  );
                }}
                style={[st.mapUtilityBtn, PAPER_SHADOW.md]}
              >
                <CraftIcon name="trophy" size={22} />
              </TouchableOpacity>
              <TouchableOpacity
                testID="adventure-settings-trigger"
                accessibilityRole="button"
                accessibilityLabel="Settings"
                hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                activeOpacity={0.85}
                onPress={() => {
                  sfx('click');
                  setOverlay({ kind: 'settings' });
                }}
                style={[st.mapUtilityBtn, PAPER_SHADOW.md]}
              >
                <CraftIcon name="gear" size={22} />
              </TouchableOpacity>
            </View>
          </>
        )
      )}
      <SettingsSheet
        visible={overlay.kind === 'settings'}
        onClose={() => setOverlay({ kind: 'none' })}
        effectsOn={save.effectsOn}
        onToggleEffects={() => {
          const next = !save.effectsOn;
          FightEffectsStorage.set(next);
          setSave(s => ({ ...s, effectsOn: next }));
        }}
        onMusicChange={enabled => {
          setSave(s => (s.musicOn === enabled ? s : { ...s, musicOn: enabled }));
        }}
        onReplayWalkthrough={() => {
          setOverlay({ kind: 'none' });
          startRun(MAIN_LEVELS[0]);
        }}
        onSaveRestored={() => {
          const reloaded = loadAdventureSave();
          setSaveState(reloaded);
          saveRef.current = reloaded;
        }}
        onResetGame={() => {
          const fresh = loadAdventureSave();
          setSaveState(fresh);
          saveRef.current = fresh;
          const freshHistory = loadBattleHistory();
          setHistory(freshHistory);
          historyRef.current = freshHistory;
          setOverlay({ kind: 'none' });
          setScreen({ kind: 'map' });
        }}
      />
      <AdventureCoopModal
        visible={coopModalOpen}
        roomCode={coop.roomCode}
        connectionState={coop.connectionState}
        errorMessage={coop.errorMessage}
        notice={coop.notice}
        isHost={coop.isHost}
        players={coop.players}
        localPlayer={coop.localPlayer}
        selectedLevelId={coop.selectedLevelId}
        spectatingFight={coop.spectatingFight}
        coopServer={initialCoopServer ?? socialServerBaseUrl ?? undefined}
        isPreviewPhase={coop.snapshot?.phase === 'preview'}
        onCreateRoom={() => { void coop.createRoom(); }}
        onJoinRoom={coop.joinRoom}
        onLeaveRoom={coop.leaveRoom}
        onReconnect={coop.reconnectRoom}
        onToggleReady={coop.toggleReady}
        onClose={() => setCoopModalOpen(false)}
      />
      <LocalSocialOverlay
        modalRequest={socialFallback.modalRequest}
        spectatorReplay={socialFallback.spectatorReplay}
        adventureSave={save}
        serverBaseUrl={socialServerBaseUrl}
        onWatchReplay={socialFallback.openReplay}
        onChallengeEntry={onChallengeEntry}
        onCloseLeaderboard={socialFallback.closeLeaderboard}
        onCloseReplay={socialFallback.closeReplay}
      />
    </View>
  );
};

const st = StyleSheet.create({
  // Paper shows for the frame or two between one screen leaving and the next arriving
  root: { flex: 1, backgroundColor: COLORS.paperBeige, overflow: 'hidden' },
  screen: { flex: 1 },
  songSwitcherFabWrap: {
    position: 'absolute',
    left: 12,
    bottom: 92,
    maxWidth: 196,
    zIndex: 40,
  },
  mapUtilityRow: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 40,
  },
  mapUtilityBtn: {
    position: 'relative',
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#B89D7A',
    borderBottomColor: '#9E825E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapUtilityMusicWrap: {
    position: 'relative',
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapUtilityMusicTrigger: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#B89D7A',
    borderBottomColor: '#9E825E',
  },
  mapUtilityMusicOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 21,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#B89D7A',
    borderBottomColor: '#9E825E',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  songSwitcherCraftPill: {
    backgroundColor: PAPER.cream,
    borderColor: PAPER.kraftDark,
    borderBottomColor: PAPER.kraftRim,
  },
});

export default AdventureMode;
