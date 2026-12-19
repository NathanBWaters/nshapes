/** Adventure Mode root: map ⇄ preview ⇄ lesson ⇄ run ⇄ results ⇄ unlock reveals, Camp, Field Guide & 5-5 ending. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { useScreenTransition, type ScreenDirection } from '@/components/ScreenTransition';
import { CraftIcon } from '@/components/papercraft';
import { FightEffectsStorage } from '@/utils/fxSettingsStorage';
import { SettingsSheet } from '@/components/SettingsSheet';
import { SongSwitcherPill } from '@/components/SongSwitcherPill';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { useWardrobe } from '@/context/WardrobeContext';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { LazyModalBoundary, LazyScreenBoundary, prefetchOnIdle } from '@/utils/lazySplit';
import { LazyCamp, LazyFieldGuide, LazyStoryEndingModal, LazyUnlockReveal } from '@/utils/lazyRegistry';
import { MS, BTN_PRESS } from '@/utils/motion';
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
import { STARTER_SWAP_LENS_ID } from './swaps/catalog';
import { resolveParrySpec } from './data/parry';
import {
  applyLevelResult, applyRetreatResult, claimMapKey, equipCharm, equipSwapLens, equippedCharms, equipWeaponEvolution,
  getFrontierLevel, hasSeenFighterTutorial, isLevelCleared, isLevelUnlocked, isMapAndCampUnlocked,
  COACH_KEYS, LESSON_KEYS, markCoachMarkSeen, markEndingSeen, markMechanicSeen,
  markPathsRevealed, orderUnlocks, setTailwindActive, swapCharm, toggleActiveBlueprint, toggleCharm,
  toggleLevelChallenge, unequipSwapLens, weaponLevel, type ResultApplication, type Unlock,
} from './progress';
import { TOGGLE_CHALLENGES_DEBUT_LEVEL } from './data/levelChallenges';
import { resolveRunReliefOptions } from './data/relief';
import { CAMP_TOUR_MIN_COINS, getForcedCampTourStatus, totalWorkshopSpend } from './coach';
import { isFirstVisit, lessonsDueBefore, taughtOnPreview, type LessonPlan } from './lessons';
import { loadAdventureSave, loadBattleHistory, recordBattle, saveBattleFeedback, writeAdventureSave } from './save';
import type { FightTape } from './engine/replay';
import { commitAdventureFight, markReplayOpened, rateFight, stageAdventureFight, trackFight, type FunRating, type FunTag } from '@/analytics/fightEvent';
import { battleRecord, bestDpmOn, wasFought, type BattleRecord } from './history';
import { randomSeed } from './engine/rng';
import AdventureMap from './components/AdventureMap';
import LevelPreview, { shouldShowRainbowSwapCoach } from './components/LevelPreview';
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
import { AnimatedDisclosure, TactilePressable } from './components/ui';
import { computeAdventureCoopStars, scaleAdventureLevelForCoop, useCoopAdventure, type UseCoopAdventureOptions } from './hooks/useCoopAdventure';
import type { CoopFightSnapshot } from '@/coop/protocol';
import { useSocialProfile } from '@/social/profile';
import { formatBattleShort } from './battleLabels';
import { useSpotlightOptional } from '@/spotlight';
import { PLAYER_SWAPPED_BELT_COACH_KEY } from '@/spotlight/catalog';
import { submitSocialRun } from '@/social/client';
import { LocalSocialOverlay, useLocalSocialFallback } from '@/social/components/LocalSocialOverlay';
import { applyCopiedBuild } from '@/social/copyBuild';
import { buildAdventureSubmitRequest } from '@/social/pace';
import { adventureLeaderboardScope, type PaceTracePoint, type SocialAudience, type SocialLeaderboardEntry, type SocialMetric, type SubmitRunResponse } from '@/social/protocol';

const countUnlockSteps = (unlocks: readonly Unlock[]): number => {
  let count = 0; let hasLevelUp = false; let hasCosmetic = false;
  const hasSwapsFeature = unlocks.some(u => u.kind === 'feature' && u.feature === 'swaps');
  for (const u of unlocks) {
    if (hasSwapsFeature && u.kind === 'swap_lens' && u.id === STARTER_SWAP_LENS_ID && u.firstLens) continue;
    if (u.kind === 'weapon' && u.level !== undefined) { if (!hasLevelUp) { hasLevelUp = true; count++; } }
    else if (u.kind === 'cosmetic') { if (!hasCosmetic) { hasCosmetic = true; count++; } }
    else count++;
  }
  return count;
};

type SandboxReturn = { kind: 'map'; highlight?: string | null } | { kind: 'camp'; tab?: CampTab; returnLevelId?: string } | { kind: 'preview'; levelId: string };
type Screen =
  | { kind: 'story' } | { kind: 'map'; highlight?: string | null } | { kind: 'guide' }
  | { kind: 'camp'; tab?: CampTab; returnLevelId?: string; highlightBountyId?: string; forcedWorkshopTour?: boolean }
  | { kind: 'run'; levelId: string; seed: number; isRetry?: boolean; forceOpeningTutorial?: boolean; fighterTutorial?: CharacterName; sandboxReturn?: SandboxReturn; coopFightId?: string }
  | { kind: 'results'; levelId: string; run: RunState; stars: number; result: ResultApplication; bestDpm: number | null; fightId: string; recordAt: number; funRating: FunRating | null; funTags: FunTag[]; socialResult?: SubmitRunResponse | null; recording?: FightTape['recording'] | null; startSave?: AdventureSave | null };
interface Teaching { plans: LessonPlan[]; level: LevelDef; }
interface RewardSession { levelId: string; remainingUnlocks: Unlock[]; completedSteps: number; totalSteps: number; pendingEnding?: boolean; }
interface PendingResultRewards { levelId: string; unlocks: Unlock[]; totalSteps: number; hasMapKey: boolean; pendingEnding?: boolean; }
type ActiveOverlay =
  | { kind: 'none' } | { kind: 'preview'; level: LevelDef } | { kind: 'teaching'; teaching: Teaching }
  | { kind: 'reference'; mechanic: MechanicDef; returnPreviewLevel?: LevelDef }
  | { kind: 'unlocks'; unlocks: Unlock[]; rewardSession?: RewardSession }
  | { kind: 'rescue'; keyId: string; rewardSession?: RewardSession }
  | { kind: 'fighterTutorialPrompt'; fighter: CharacterName; returnTo: SandboxReturn }
  | { kind: 'ending'; returnToMapOnDone?: boolean; levelId?: string } | { kind: 'settings' };

const DEPTH: Record<Screen['kind'], number> = { story: 1, map: 1, camp: 2, guide: 2, run: 2, results: 2 };
const screenFor = (d: FeatureDestination, returnLevelId?: string): Screen => ({ kind: 'camp', tab: d.tab, returnLevelId });
const HIT_SLOP_5 = { top: 5, bottom: 5, left: 5, right: 5 };
const HIT_SLOP_4 = { top: 4, bottom: 4, left: 4, right: 4 };
const releaseMusic = (key?: 'map') => { if (typeof band?.releaseScreenMusic === 'function') band.releaseScreenMusic(key, 350); else music.stop(); };

interface Props {
  onExit: () => void; onOpenSummit?: () => void; autoPlayer?: boolean; initialSave?: AdventureSave; coldOpen?: boolean;
  devResult?: { levelId: string; run: RunState; stars: number }; devRescueKeyId?: string; devFighterTutorial?: CharacterName;
  devTutorialPrompt?: CharacterName; devLevelId?: string; devForceOpeningTutorial?: boolean; hostTransition?: boolean; devSeed?: number;
  challengeRival?: { replayId: string; displayName: string; paceTrace: readonly PaceTracePoint[] } | null;
  socialServerBaseUrl?: string | null; initialCoopCode?: string; initialCoopServer?: string;
  coopClientFactory?: UseCoopAdventureOptions['clientFactory'];
  onOpenLeaderboard?: (scope?: string, view?: SocialAudience, metric?: SocialMetric, options?: { lockScope?: boolean }) => void;
  onWatchReplayId?: (replayId: string) => void; onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
}

const AdventureMode: React.FC<Props> = ({
  onExit, onOpenSummit, autoPlayer, initialSave, coldOpen = true,
  devResult, devRescueKeyId, devFighterTutorial, devTutorialPrompt, devLevelId, devForceOpeningTutorial,
  devSeed, hostTransition = false, challengeRival, socialServerBaseUrl,
  initialCoopCode, initialCoopServer, coopClientFactory, onOpenLeaderboard, onWatchReplayId, onChallengeEntry,
}) => {
  const { isStoreOpen } = useWardrobe();
  const [save, setSaveState] = useState<AdventureSave>(() => initialSave ?? loadAdventureSave());
  const saveRef = useRef(save);
  saveRef.current = save;
  const socialProfile = useSocialProfile();
  const [coopModalOpen, setCoopModalOpen] = useState(false);

  useEffect(() => { if (save.unlockedCosmetics?.length) WardrobeStorage.unlockAssets(save.unlockedCosmetics, { silent: true }); }, [save.unlockedCosmetics]);

  const [history, setHistory] = useState<BattleRecord[]>(loadBattleHistory);
  const historyRef = useRef(history);
  historyRef.current = history;

  const [screen, setScreenNow] = useState<Screen>(() => {
    if (devFighterTutorial && !initialCoopCode) {
      const cfg = buildFighterTutorialConfig(devFighterTutorial, save);
      return { kind: 'run', levelId: cfg.level.id, seed: devSeed ?? cfg.seed, fighterTutorial: devFighterTutorial, sandboxReturn: { kind: 'map' } };
    }
    if (devLevelId && !initialCoopCode) return { kind: 'run', levelId: devLevelId, seed: devSeed ?? randomSeed(), ...(devForceOpeningTutorial ? { forceOpeningTutorial: true } : {}) };
    return coldOpen && isFirstVisit(save) && !initialCoopCode ? { kind: 'story' } : { kind: 'map', ...(devLevelId ? { highlight: devLevelId } : {}) };
  });

  const transition = useScreenTransition({ enterOnMount: !hostTransition, axis: 'y', durationMs: MS.quick });
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const insets = usePWASafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 500;
  const isCompactMapControls = winW < 640 || isShortLandscape;
  const reducedMotion = useReducedMotion();

  const [overlay, setOverlay] = useState<ActiveOverlay>(() =>
    devRescueKeyId ? { kind: 'rescue', keyId: devRescueKeyId }
      : devTutorialPrompt ? { kind: 'fighterTutorialPrompt', fighter: devTutorialPrompt, returnTo: { kind: 'map' } } : { kind: 'none' }
  );
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const pendingTutorialFighterRef = useRef<CharacterName | null>(null);
  const queuedHostPreviewRef = useRef<LevelDef | null>(null);
  const [hasOpenedEnding, setHasOpenedEnding] = useState(false);
  if (overlay.kind === 'ending' && !hasOpenedEnding) setHasOpenedEnding(true);
  const [previewExit, setPreviewExit] = useState<'slide' | 'screen' | 'cut'>('slide');
  const [unlocksRevealed, setUnlocksRevealed] = useState(true);
  const [pendingResultRewards, setPendingResultRewards] = useState<PendingResultRewards | null>(null);
  const pendingResultRewardsRef = useRef(pendingResultRewards);
  pendingResultRewardsRef.current = pendingResultRewards;
  const [walkingKeyId, setWalkingKeyId] = useState<string | null>(null);
  const deferredKeyIds = useRef<Set<string>>(new Set());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const navEpochRef = useRef(0);
  const spotlight = useSpotlightOptional();
  const setSpotlightSpeaker = spotlight?.setSpeaker;
  const dismissSpotlight = spotlight?.dismissTransient;
  const triggerSpotlightTour = spotlight?.triggerTour;
  const seenSpotlightIds = spotlight?.persisted.seenIds;

  const defaultLeaderboardScope = useCallback(() => adventureLeaderboardScope(getFrontierLevel(saveRef.current).id), []);
  const socialFallback = useLocalSocialFallback({
    defaultScope: defaultLeaderboardScope, externalOpenLeaderboard: onOpenLeaderboard,
    externalWatchReplayId: onWatchReplayId, serverBaseUrl: socialServerBaseUrl,
  });

  useEffect(() => { setSpotlightSpeaker?.(save.selectedFighter); }, [setSpotlightSpeaker, save.selectedFighter]);
  useEffect(() => () => { dismissSpotlight?.(); }, [dismissSpotlight]);

  const clearPendingTimers = useCallback(() => { timers.current.forEach(clearTimeout); timers.current = []; }, []);
  const cancelPendingUnlockReveal = useCallback(() => { setPendingResultRewards(null); setUnlocksRevealed(true); }, []);

  useEffect(() => {
    if (screen.kind !== 'map' && screen.kind !== 'run') return;
    return prefetchOnIdle([LazyCamp.preload, LazyUnlockReveal.preload, LazyFieldGuide.preload], 500, 400);
  }, [screen.kind]);

  // Trigger hands-on Swap Lenses tour cleanly when arriving directly in Armory after unlocking Swaps
  const unlockedSwapLensCount = save.unlockedSwapLenses?.length ?? 0;
  const activeCampTab = screen.kind === 'camp' ? screen.tab : undefined;
  useEffect(() => {
    if (!triggerSpotlightTour || overlay.kind !== 'none') return;
    if (screen.kind !== 'camp' || activeCampTab !== 'armory') return;
    if (!save.swapsUnlocked || unlockedSwapLensCount === 0) return;
    if (seenSpotlightIds?.includes('adv_swap_lenses_intro')) return;
    const t = setTimeout(() => {
      triggerSpotlightTour('adv_swap_lenses_intro', { speaker: save.selectedFighter });
    }, MS.panel);
    return () => clearTimeout(t);
  }, [
    triggerSpotlightTour,
    overlay.kind,
    screen.kind,
    activeCampTab,
    save.swapsUnlocked,
    unlockedSwapLensCount,
    seenSpotlightIds,
    save.selectedFighter,
  ]);
  const setScreen = useCallback((next: Screen, also?: () => void) => {
    navEpochRef.current += 1;
    clearPendingTimers();
    setPendingResultRewards(null);
    dismissSpotlight?.();
    if ((next.kind === 'map' || next.kind === 'camp' || next.kind === 'guide') && typeof band?.cushion === 'function') band.cushion(2.2);
    const direction: ScreenDirection = DEPTH[next.kind] >= DEPTH[screenRef.current.kind] ? 1 : -1;
    transition.go(() => { setOverlay({ kind: 'none' }); setScreenNow(next); also?.(); }, direction);
  }, [transition, clearPendingTimers, dismissSpotlight]);

  const setSave = useCallback((next: AdventureSave | ((s: AdventureSave) => AdventureSave)) => {
    setSaveState(prev => {
      const value = typeof next === 'function' ? next(prev) : next;
      saveRef.current = value;
      writeAdventureSave(value);
      return value;
    });
  }, []);

  const reloadSaveFromStorage = useCallback(() => { const r = loadAdventureSave(); setSaveState(r); saveRef.current = r; }, []);
  const handleToggleEffects = useCallback(() => { const next = !saveRef.current.effectsOn; FightEffectsStorage.set(next); setSave(s => ({ ...s, effectsOn: next })); }, [setSave]);
  const exitMap = useCallback(() => { const go = () => { releaseMusic('map'); onExit(); }; if (hostTransition) go(); else transition.go(go, -1); }, [hostTransition, onExit, transition]);

  const navigateSandboxReturn = useCallback((ret: SandboxReturn) => {
    if (ret.kind === 'map') setScreen({ kind: 'map', highlight: ret.highlight });
    else if (ret.kind === 'camp') setScreen({ kind: 'camp', tab: ret.tab, returnLevelId: ret.returnLevelId });
    else { const retLvl = getLevel(ret.levelId); setScreen({ kind: 'map', highlight: retLvl.id }, () => setOverlay({ kind: 'preview', level: retLvl })); }
  }, [setScreen]);

  const skipFighterTutorial = useCallback((fighter: CharacterName, returnTo: SandboxReturn) => {
    setSave(s => markCoachMarkSeen(s, COACH_KEYS.fighterTutorial(fighter)));
    setOverlay(returnTo.kind === 'preview' ? { kind: 'preview', level: getLevel(returnTo.levelId) } : { kind: 'none' });
  }, [setSave]);

  const goToMapFromResultsRef = useRef<((lvl: LevelDef) => void) | null>(null);

  useAndroidBackHandler(() => {
    if (coopModalOpen) { setCoopModalOpen(false); return true; }
    if (overlay.kind === 'settings') { setOverlay({ kind: 'none' }); return true; }
    if (overlay.kind === 'reference') { setOverlay(overlay.returnPreviewLevel ? { kind: 'preview', level: overlay.returnPreviewLevel } : { kind: 'none' }); return true; }
    if (overlay.kind === 'preview') { setPreviewExit('slide'); setOverlay({ kind: 'none' }); return true; }
    if (overlay.kind === 'fighterTutorialPrompt') { skipFighterTutorial(overlay.fighter, overlay.returnTo); return true; }
    if (overlay.kind === 'ending') {
      setSave(markEndingSeen);
      if (overlay.returnToMapOnDone && screenRef.current.kind !== 'results') {
        commitAdventureFight('results_map');
        setScreen({ kind: 'map', highlight: overlay.levelId ?? '5-5' });
      } else {
        setPendingResultRewards(null);
        setUnlocksRevealed(true);
        setOverlay({ kind: 'none' });
      }
      return true;
    }
    if (overlay.kind === 'teaching' || overlay.kind === 'rescue' || overlay.kind === 'unlocks') return true;
    if (screen.kind === 'camp' || screen.kind === 'guide') { setScreen({ kind: 'map' }); return true; }
    if (screen.kind === 'results' && isMapAndCampUnlocked(save)) {
      const lvl = getLevel(screen.levelId);
      if (goToMapFromResultsRef.current) goToMapFromResultsRef.current(lvl);
      else setScreen({ kind: 'map' });
      return true;
    }
    if (screen.kind === 'run') { if (screen.sandboxReturn) navigateSandboxReturn(screen.sandboxReturn); return true; }
    onExit();
    return true;
  });

  const [musicPref, setMusicPref] = useState<boolean>(() =>
    typeof MusicStorage?.hasValue === 'function' && MusicStorage.hasValue() ? MusicStorage.get()
      : typeof MusicStorage?.get === 'function' ? MusicStorage.get() : save.musicOn
  );
  const [sfxPref, setSfxPref] = useState<boolean>(() => (typeof SoundStorage?.get === 'function' ? SoundStorage.get() : save.musicOn));

  useEffect(() => {
    const uM = typeof MusicStorage?.subscribe === 'function' ? MusicStorage.subscribe(setMusicPref) : undefined;
    const uS = typeof SoundStorage?.subscribe === 'function' ? SoundStorage.subscribe(setSfxPref) : undefined;
    const uF = FightEffectsStorage.subscribe(enabled => setSave(s => (s.effectsOn === enabled ? s : { ...s, effectsOn: enabled })));
    return () => { uM?.(); uS?.(); uF(); };
  }, [setSave]);
  useEffect(() => { setMusicEnabled(musicPref); }, [musicPref]);
  useEffect(() => { setSfxOverride(sfxPref); }, [sfxPref]);
  useEffect(() => () => setSfxOverride(null), []);
  useEffect(() => {
    if (screen.kind === 'map' || screen.kind === 'guide') {
      if (typeof band?.playScreenMusic === 'function') band.playScreenMusic('map'); else music.play('map');
    }
  }, [screen.kind]);

  const prevPreviewWeaponsRef = useRef<readonly string[]>([]);
  const wasPreviewOpenRef = useRef(false);
  const previewWeapons = equippedCharms(save);
  const previewWeaponLevelsKey = previewWeapons.map(id => `${id}:${weaponLevel(save, id)}`).join('|');
  const isBeforeBattleOpen = screen.kind === 'map' && overlay.kind === 'preview';

  useEffect(() => {
    if (typeof band?.setLoadoutPreview !== 'function') return;
    if (!isBeforeBattleOpen) {
      if (wasPreviewOpenRef.current) { wasPreviewOpenRef.current = false; prevPreviewWeaponsRef.current = []; band.setLoadoutPreview(null); }
      return;
    }
    const newlyAdded = wasPreviewOpenRef.current ? previewWeapons.find(id => !prevPreviewWeaponsRef.current.includes(id)) ?? null : null;
    wasPreviewOpenRef.current = true;
    prevPreviewWeaponsRef.current = previewWeapons;
    const weaponLevels = Object.fromEntries(previewWeapons.map(id => [id, weaponLevel(save, id)]));
    band.setLoadoutPreview({ phase: 'intro', weapons: previewWeapons, weaponLevels, highlightWeaponId: newlyAdded });
  }, [isBeforeBattleOpen, previewWeaponLevelsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { navEpochRef.current += 1; commitAdventureFight('unmount'); releaseMusic(); clearPendingTimers(); }, [clearPendingTimers]);

  const startRun = useCallback((level: LevelDef, opts?: { also?: () => void; isRetry?: boolean; forceOpeningTutorial?: boolean; coopFightId?: string }) => {
    setUnlocksRevealed(true);
    setScreen({
      kind: 'run', levelId: level.id, seed: randomSeed(),
      ...(opts?.isRetry ? { isRetry: true } : {}), ...(opts?.forceOpeningTutorial ? { forceOpeningTutorial: true } : {}),
      ...(opts?.coopFightId ? { coopFightId: opts.coopFightId } : {}),
    }, opts?.also);
  }, [setScreen]);

  const activeRunLevel = useMemo(() => (screen.kind === 'run' ? getLevel(screen.levelId) : null), [screen]);
  const localWardrobe = useMemo(() => { try { return WardrobeStorage.get(save.selectedFighter); } catch { return undefined; } }, [save.selectedFighter]);

  const isRewardCeremonyActive = useCallback((): boolean => {
    const k = overlayRef.current.kind;
    return k === 'unlocks' || k === 'rescue' || k === 'ending' || pendingResultRewardsRef.current !== null;
  }, []);

  const coop = useCoopAdventure({
    initialCoopCode, initialCoopServer: initialCoopServer ?? socialServerBaseUrl ?? undefined,
    selectedFighter: save.selectedFighter, playerName: socialProfile?.displayName || save.selectedFighter,
    wardrobe: localWardrobe, activeLevel: activeRunLevel && !activeRunLevel.rules.sandbox ? activeRunLevel : null,
    clientFactory: coopClientFactory,
    onHostSelectedLevel: useCallback((levelId: string, openPreview: boolean) => {
      const lvl = LEVELS.find(l => l.id === levelId);
      if (!lvl) return;
      setCoopModalOpen(false);
      if (!openPreview || screenRef.current.kind === 'run') return;
      // Never stomp an active Guest UnlockReveal, FriendRescueModal, StoryEndingModal, or pending rewards
      if (isRewardCeremonyActive()) {
        queuedHostPreviewRef.current = lvl;
        return;
      }
      queuedHostPreviewRef.current = null;
      if (screenRef.current.kind === 'map') setOverlay({ kind: 'preview', level: lvl });
      else { cancelPendingUnlockReveal(); setScreen({ kind: 'map', highlight: lvl.id }, () => setOverlay({ kind: 'preview', level: lvl })); }
    }, [cancelPendingUnlockReveal, isRewardCeremonyActive, setScreen]),
    onFightStarted: useCallback((fight: CoopFightSnapshot) => {
      const lvl = LEVELS.find(l => l.id === (fight.levelId ?? fight.nodeId));
      if (!lvl) return;
      queuedHostPreviewRef.current = null;
      setCoopModalOpen(false); cancelPendingUnlockReveal(); setPreviewExit('cut');
      startRun(lvl, { coopFightId: fight.fightId });
    }, [cancelPendingUnlockReveal, startRun]),
    onReturnedToMap: useCallback(() => {
      if (isRewardCeremonyActive()) return;
      if (screenRef.current.kind === 'results') { cancelPendingUnlockReveal(); setScreen({ kind: 'map' }); }
      else if (screenRef.current.kind === 'map') { setPreviewExit('slide'); setOverlay(cur => (cur.kind === 'preview' ? { kind: 'none' } : cur)); }
    }, [cancelPendingUnlockReveal, isRewardCeremonyActive, setScreen]),
    onKickedByHost: useCallback(() => {
      queuedHostPreviewRef.current = null;
      cancelPendingUnlockReveal();
      if (screenRef.current.kind === 'run' || screenRef.current.kind === 'results') {
        setScreen({ kind: 'map' });
      }
      setOverlay(cur => (cur.kind === 'preview' ? { kind: 'none' } : cur));
      setCoopModalOpen(true);
    }, [cancelPendingUnlockReveal, setScreen]),
  });

  const startCoopFightWithRelief = useCallback((lvl: LevelDef) => {
    const startFn = coop.startFight as (
      l: LevelDef,
      opts?: { timerSec?: number; relief?: ReturnType<typeof resolveRunReliefOptions> }
    ) => void;
    startFn(lvl, { relief: resolveRunReliefOptions(lvl, saveRef.current) });
  }, [coop]);

  const notifyCoopExitFight = useCallback(() => {
    if (!coop.isCoop) return;
    if (coop.isHost) {
      coop.returnToMap();
    } else {
      const guestLeaveFight = (coop as { leaveFight?: () => void }).leaveFight;
      if (typeof guestLeaveFight === 'function') guestLeaveFight();
      else coop.leaveRoom();
    }
  }, [coop]);

  const handlePlay = (level: LevelDef) => {
    sfx('confirm');
    if (coop.isCoop && !level.rules.sandbox) {
      if (!coop.isHost) { coop.toggleReady(); return; }
      setPreviewExit('cut');
      const seenMarks = lessonsDueBefore(level, save).filter(p => taughtOnPreview(p, level)).flatMap(p => p.marks);
      if (seenMarks.length > 0) setSave(s => seenMarks.reduce(markMechanicSeen, s));
      startCoopFightWithRelief(level);
      return;
    }
    setPreviewExit('cut');
    if (level.id === MAIN_LEVELS[0].id) { setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(level.introduces))); startRun(level); return; }
    const due = lessonsDueBefore(level, save);
    const plans = due.filter(p => !taughtOnPreview(p, level));
    const parrySpec = resolveParrySpec(level, level.foes[level.foes.length - 1]);
    const parryMarks = parrySpec ? (parrySpec.counter.kind === 'any' ? [LESSON_KEYS.mechanic('set_parry')] : [LESSON_KEYS.mechanic('set_parry'), LESSON_KEYS.mechanic('counter_parry')]) : [];
    const seenMarks = [...due.filter(p => taughtOnPreview(p, level)).flatMap(p => p.marks), ...parryMarks];
    if (seenMarks.length > 0) setSave(s => seenMarks.reduce(markMechanicSeen, s));
    if (plans.length > 0) { setPreviewExit('screen'); setOverlay({ kind: 'teaching', teaching: { plans, level } }); }
    else startRun(level);
  };

  const startFirstFight = () => { const first = MAIN_LEVELS[0]; setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(first.introduces))); startRun(first); };
  const finishLesson = ({ plans: [done, ...rest], level }: Teaching) => {
    setSave(s => done.marks.reduce(markMechanicSeen, s));
    if (rest.length > 0) setOverlay({ kind: 'teaching', teaching: { plans: rest, level } });
    else { setOverlay({ kind: 'none' }); startRun(level); }
  };

  const remember = useCallback((record: BattleRecord) => {
    setHistory(h => { const next = recordBattle(h, record); historyRef.current = next; return next; });
  }, []);
  const nextLevelAfter = useCallback((level: LevelDef): LevelDef | null =>
    level.branchOf || isFinaleLevel(level) ? null : MAIN_LEVELS[mainIndexOf(level) + 1] ?? null, []);

  const showResults = useCallback((
    level: LevelDef, run: RunState, stars: number, result: ResultApplication, bestDpm: number | null, fightId: string, at: number,
    opts?: { triggerEnding?: boolean; recording?: FightTape['recording'] | null; startSave?: AdventureSave | null }
  ) => {
    const triggerEnding = Boolean(opts?.triggerEnding);
    const baseUnlocks = [...result.unlocks];
    if (result.cleared || stars >= 1) {
      const key = mapKeyAfter(level.id);
      if (key && isMapKeyReached(result.save, key) && !isMapKeyClaimed(result.save, key) && lockedFighters(result.save).length > 0 && !baseUnlocks.some(u => u.kind === 'map_key' && u.keyId === key.id)) {
        baseUnlocks.push({ kind: 'map_key', keyId: key.id, star: 1 });
      }
    }
    const orderedUnlocks = orderUnlocks(baseUnlocks);
    setScreen({
      kind: 'results', levelId: level.id, run, stars, result, bestDpm, fightId, recordAt: at,
      funRating: null, funTags: [], socialResult: null, recording: opts?.recording ?? null, startSave: opts?.startSave ?? null,
    }, () => {
      if (orderedUnlocks.length > 0 || triggerEnding) {
        setPendingResultRewards({ levelId: level.id, unlocks: orderedUnlocks, totalSteps: countUnlockSteps(orderedUnlocks), hasMapKey: orderedUnlocks.some(u => u.kind === 'map_key'), pendingEnding: triggerEnding });
        setUnlocksRevealed(false);
      } else { setPendingResultRewards(null); setUnlocksRevealed(true); }
    });
  }, [setScreen]);

  const finishRewardsToDestination = useCallback((levelId: string) => {
    const currentSave = saveRef.current;
    const lvl = getLevel(levelId);
    const nxt = nextLevelAfter(lvl);
    setPendingResultRewards(null);
    setUnlocksRevealed(true);
    if (!isMapAndCampUnlocked(currentSave)) {
      if (nxt && isLevelUnlocked(currentSave, nxt)) {
        commitAdventureFight('results_next');
        if (lvl.id === '1-1' && nxt.id === '1-2') { setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(nxt.introduces))); startRun(nxt); }
        else setOverlay({ kind: 'preview', level: nxt });
      } else setOverlay({ kind: 'none' });
      return;
    }
    // Keep LevelResults open so the player can inspect Damage Story, Replay, Share, and Fun Rating after claiming rewards
    if (screenRef.current.kind === 'results') {
      const queuedPreview = queuedHostPreviewRef.current;
      queuedHostPreviewRef.current = null;
      const queuedTutorial = pendingTutorialFighterRef.current;
      pendingTutorialFighterRef.current = null;
      if (queuedTutorial && !coop.isCoop && !hasSeenFighterTutorial(currentSave, queuedTutorial)) {
        const highlight = nxt && isLevelUnlocked(currentSave, nxt) ? nxt.id : lvl.id;
        setOverlay({ kind: 'fighterTutorialPrompt', fighter: queuedTutorial, returnTo: { kind: 'map', highlight } });
      } else if (queuedPreview && coop.isCoop) {
        commitAdventureFight('results_map');
        setScreen({ kind: 'map', highlight: queuedPreview.id }, () => setOverlay({ kind: 'preview', level: queuedPreview }));
      } else {
        setOverlay({ kind: 'none' });
      }
      return;
    }
    commitAdventureFight('results_map');
    if (coop.isCoop && coop.isHost) coop.returnToMap();
    const highlight = nxt && isLevelUnlocked(currentSave, nxt) ? nxt.id : lvl.id;
    const queued = pendingTutorialFighterRef.current;
    pendingTutorialFighterRef.current = null;
    const queuedPreview = queuedHostPreviewRef.current;
    queuedHostPreviewRef.current = null;
    setScreen(
      { kind: 'map', highlight: queuedPreview?.id ?? highlight },
      queued && !coop.isCoop && !hasSeenFighterTutorial(saveRef.current, queued)
        ? () => setOverlay({ kind: 'fighterTutorialPrompt', fighter: queued, returnTo: { kind: 'map', highlight } })
        : queuedPreview && coop.isCoop
          ? () => setOverlay({ kind: 'preview', level: queuedPreview })
          : undefined
    );
  }, [coop, nextLevelAfter, setSave, setScreen, startRun]);

  const advanceRewardSession = useCallback((session: RewardSession) => {
    const remaining = session.remainingUnlocks;
    if (remaining.length === 0) {
      if (session.pendingEnding) setOverlay({ kind: 'ending', returnToMapOnDone: true, levelId: session.levelId });
      else finishRewardsToDestination(session.levelId);
      return;
    }
    if (remaining[0].kind === 'map_key') {
      const rest = remaining.slice(1);
      const key = getMapKey(remaining[0].keyId);
      const curSave = saveRef.current;
      if (key && isMapKeyReached(curSave, key) && !isMapKeyClaimed(curSave, key) && lockedFighters(curSave).length > 0) {
        deferredKeyIds.current.delete(key.id);
        setOverlay({ kind: 'rescue', keyId: key.id, rewardSession: { ...session, remainingUnlocks: rest } });
      } else advanceRewardSession({ ...session, remainingUnlocks: rest, completedSteps: session.completedSteps + 1 });
      return;
    }
    const nextKeyIdx = remaining.findIndex(u => u.kind === 'map_key');
    setOverlay({
      kind: 'unlocks',
      unlocks: nextKeyIdx === -1 ? remaining : remaining.slice(0, nextKeyIdx),
      rewardSession: { ...session, remainingUnlocks: nextKeyIdx === -1 ? [] : remaining.slice(nextKeyIdx) },
    });
  }, [finishRewardsToDestination]);

  const handleOpenPendingRewards = useCallback(() => {
    if (!pendingResultRewards) return;
    const p = pendingResultRewards;
    setPendingResultRewards(null);
    advanceRewardSession({ levelId: p.levelId, remainingUnlocks: p.unlocks, completedSteps: 0, totalSteps: p.totalSteps, pendingEnding: p.pendingEnding });
  }, [pendingResultRewards, advanceRewardSession]);

  const handleClaimAllUnlocks = useCallback(() => {
    if (overlay.kind !== 'unlocks') return;
    if (!overlay.rewardSession) { setUnlocksRevealed(true); setOverlay({ kind: 'none' }); return; }
    const remainingKeys = overlay.rewardSession.remainingUnlocks.filter(u => u.kind === 'map_key');
    advanceRewardSession({ ...overlay.rewardSession, remainingUnlocks: remainingKeys, completedSteps: Math.max(0, overlay.rewardSession.totalSteps - remainingKeys.length) });
  }, [overlay, advanceRewardSession]);

  const recordRunOutcome = useCallback((level: LevelDef, run: RunState, tape: FightTape, unlockCosmetics: boolean) => {
    const canonicalLevel = getLevel(level.id);
    const before = saveRef.current;
    // Prevent 0-star / early-world Co-Op Guests from skipping campaign gates or triggering unreached endings
    const isGuestLockedCoopStage = Boolean(
      coop.isCoop && !coop.isHost && !canonicalLevel.rules.sandbox && !isLevelUnlocked(before, canonicalLevel)
    );
    const stars = isGuestLockedCoopStage ? 0 : computeAdventureCoopStars(run, canonicalLevel, coop.isCoop);
    const result: ResultApplication = isGuestLockedCoopStage
      ? (() => {
          const safeRunCoins = before.coinsUnlocked && Number.isFinite(run.coins) ? Math.max(0, Math.floor(run.coins)) : 0;
          const nextSave: AdventureSave = safeRunCoins > 0
            ? { ...before, coins: before.coins + safeRunCoins, lifetimeCoins: before.lifetimeCoins + safeRunCoins }
            : before;
          return {
            save: nextSave, granted: [], coinsBanked: safeRunCoins, starCoins: 0, bountyCoins: 0,
            completedBounties: [], unlocks: [], newlyOpenedBiomes: [],
            cleared: false, firstClear: false, newStarsEarned: 0,
          };
        })()
      : applyLevelResult(before, canonicalLevel, stars, run.coins, run);
    if (unlockCosmetics && result.save.unlockedCosmetics?.length) WardrobeStorage.unlockAssets(result.save.unlockedCosmetics);
    setSave(result.save);
    if (coop.isCoop && !canonicalLevel.rules.sandbox) coop.submitFightBreakdown(run, canonicalLevel);
    const bestDpm = bestDpmOn(historyRef.current, canonicalLevel.id);
    const at = Date.now();
    const fightId = `${at}-${tape.recording.seed}`;
    const record = battleRecord(canonicalLevel, run, { at, stars, coins: result.coinsBanked + result.starCoins + result.bountyCoins, fightId });
    remember(record);
    stageAdventureFight(canonicalLevel, run, record, tape, { fightId, afterSave: result.save });
    return { canonicalLevel, before, stars, result, bestDpm, at, fightId, isGuestLockedCoopStage };
  }, [coop, remember, setSave]);

  const handleFinish = (level: LevelDef, run: RunState, tape: FightTape) => {
    const { canonicalLevel, before, stars, result, bestDpm, at, fightId, isGuestLockedCoopStage } = recordRunOutcome(level, run, tape, true);
    showResults(canonicalLevel, run, stars, result, bestDpm, fightId, at, {
      triggerEnding: !isGuestLockedCoopStage && isFinaleLevel(canonicalLevel) && (result.cleared || stars >= 1) && !before.endingSeen,
      recording: tape.recording, startSave: tape.save,
    });
    if (!canonicalLevel.rules.sandbox && !devResult && !coop.isCoop) {
      const submitReq = buildAdventureSubmitRequest({ level: canonicalLevel, run, save: before, stars, recording: tape.recording, challengedReplayId: challengeRival?.replayId });
      void submitSocialRun(submitReq, { serverBaseUrl: socialServerBaseUrl }).then(res => {
        if (res.ok) setScreenNow(curr => (curr.kind === 'results' && curr.fightId === fightId ? { ...curr, socialResult: res.data } : curr));
      });
    }
  };

  const handleDefeatRecorded = useCallback((level: LevelDef, run: RunState, tape: FightTape): RecordedDefeat => {
    const { result, bestDpm, fightId, at } = recordRunOutcome(level, run, tape, false);
    return { result, bestDpm, fightId, recordAt: at, recording: tape.recording, startSave: tape.save };
  }, [recordRunOutcome]);

  const handleDefeatRetryStart = useCallback((level: LevelDef, opts?: { tailwindActive?: boolean }) => {
    commitAdventureFight('defeat_retry');
    if (opts?.tailwindActive !== undefined && saveRef.current.tailwindActive !== opts.tailwindActive) {
      const nextSave = setTailwindActive(saveRef.current, opts.tailwindActive);
      saveRef.current = nextSave;
      setSave(nextSave);
    }
    return {
      save: saveRef.current,
      relief: resolveRunReliefOptions(
        level,
        saveRef.current,
        opts?.tailwindActive !== undefined ? { tailwindActive: opts.tailwindActive } : undefined
      ),
    };
  }, [setSave]);

  useEffect(() => {
    if (!devResult) return;
    const level = getLevel(devResult.levelId);
    const result = applyLevelResult(save, level, devResult.stars, devResult.run.coins, devResult.run);
    setSaveState(result.save);
    saveRef.current = result.save;
    showResults(level, devResult.run, devResult.stars, result, null, `dev-${devResult.levelId}-${devResult.stars}`, Date.now());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  const updateBattleFeedback = (match: { fightId?: string; at: number; levelId: string }, rating: FunRating | null, tags: FunTag[]) => {
    setHistory(h => { const next = saveBattleFeedback(h, match, { funRating: rating, funTags: tags }); historyRef.current = next; return next; });
  };
  const handleResultsRateFun = (rating: FunRating | null, tags: FunTag[]) => {
    setScreenNow(prev => (prev.kind === 'results' ? { ...prev, funRating: rating, funTags: tags } : prev));
    if (screen.kind !== 'results') return;
    updateBattleFeedback({ fightId: screen.fightId, at: screen.recordAt, levelId: screen.levelId }, rating, tags);
    rateFight(screen.fightId, { funRating: rating, funTags: tags }, { source: 'results' });
  };
  const handleCampRateBattle = (battle: BattleRecord, rating: FunRating | null, tags: FunTag[]) => {
    updateBattleFeedback({ fightId: battle.fightId, at: battle.at, levelId: battle.levelId }, rating, tags);
    rateFight(battle.fightId ?? `${battle.at}-${battle.levelId}`, { funRating: rating, funTags: tags }, { source: 'history' });
  };

  const readyKeyAfter = (levelId: string) => {
    const key = mapKeyAfter(levelId);
    return key && isMapKeyReached(save, key) && !isMapKeyClaimed(save, key) && lockedFighters(save).length > 0 && !deferredKeyIds.current.has(key.id) ? key : null;
  };
  const retryFromResults = (lvl: LevelDef) => {
    cancelPendingUnlockReveal();
    commitAdventureFight('results_retry');
    if (coop.isCoop && !lvl.rules.sandbox) { if (coop.isHost) startCoopFightWithRelief(lvl); return; }
    startRun(lvl, { isRetry: true });
  };
  const goToMapFromResults = (lvl: LevelDef) => {
    cancelPendingUnlockReveal();
    commitAdventureFight('results_map');
    if (coop.isCoop && coop.isHost) coop.returnToMap();
    const nxt = nextLevelAfter(lvl);
    const key = readyKeyAfter(lvl.id);
    setScreen({ kind: 'map', highlight: key ? lvl.id : nxt && isLevelUnlocked(save, nxt) ? nxt.id : lvl.id }, () => { if (key) setWalkingKeyId(key.id); });
  };
  goToMapFromResultsRef.current = goToMapFromResults;
  const goToNextFromResults = (lvl: LevelDef, nxt: LevelDef | null, resultUnlocks: readonly Unlock[]) => {
    cancelPendingUnlockReveal();
    commitAdventureFight('results_next');
    if (coop.isCoop && coop.isHost && nxt) {
      coop.selectLevel(nxt.id, true);
      setScreen({ kind: 'map', highlight: nxt.id }, () => setOverlay({ kind: 'preview', level: nxt }));
      return;
    }
    const key = readyKeyAfter(lvl.id);
    const justUnlockedMapAndWorkshop = lvl.id === '1-3' && resultUnlocks.some(u => u.kind === 'feature' && (u.feature === 'workshop' || u.feature === 'coins'));
    const forceCampOnMap = !lvl.rules.sandbox && !coop.isCoop && getForcedCampTourStatus(saveRef.current).shouldForce;
    if (key) setScreen({ kind: 'map', highlight: lvl.id }, () => setWalkingKeyId(key.id));
    else if (justUnlockedMapAndWorkshop || forceCampOnMap) setScreen({ kind: 'map', highlight: nxt?.id ?? lvl.id });
    else if (nxt) {
      if (lvl.id === '1-1' && nxt.id === '1-2') { setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(nxt.introduces))); startRun(nxt); }
      else {
        const nextIsNew =
          !save.seenMechanics.includes(nxt.introduces) ||
          (nxt.id === TOGGLE_CHALLENGES_DEBUT_LEVEL && !isLevelCleared(save, nxt.id)) ||
          shouldShowRainbowSwapCoach(nxt, saveRef.current);
        if (!nextIsNew && !nxt.isBoss) startRun(nxt); else setOverlay({ kind: 'preview', level: nxt });
      }
    }
  };

  useKeyboardNav({ enabled: coopModalOpen, priority: KEY_PRIORITY.MODAL, onCancel: () => setCoopModalOpen(false) });
  useKeyboardNav({
    enabled: screen.kind === 'map' && overlay.kind === 'none' && !coopModalOpen, priority: KEY_PRIORITY.SCREEN,
    onConfirm: () => {
      const frontier = getFrontierLevel(save);
      setWalkingKeyId(null); sfx('click'); setOverlay({ kind: 'preview', level: frontier });
      if (coop.isCoop && coop.isHost && !frontier.rules.sandbox) coop.selectLevel(frontier.id, true);
    },
    onCancel: exitMap,
  });
  useKeyboardNav({
    enabled: overlay.kind === 'preview' && !coopModalOpen, priority: KEY_PRIORITY.SHEET,
    onConfirm: () => { if (overlay.kind === 'preview') handlePlay(overlay.level); },
    onCancel: () => { setPreviewExit('slide'); setOverlay({ kind: 'none' }); },
  });
  useKeyboardNav({
    enabled: overlay.kind === 'reference', priority: KEY_PRIORITY.MODAL,
    onCancel: () => setOverlay(overlay.kind === 'reference' && overlay.returnPreviewLevel ? { kind: 'preview', level: overlay.returnPreviewLevel } : { kind: 'none' }),
  });
  useKeyboardNav({ enabled: (screen.kind === 'camp' || screen.kind === 'guide') && overlay.kind === 'none', priority: KEY_PRIORITY.SCREEN, onCancel: () => setScreen({ kind: 'map' }) });
  useKeyboardNav({
    enabled: screen.kind === 'results' && overlay.kind === 'none' && !coopModalOpen, priority: KEY_PRIORITY.SCREEN,
    onConfirm: () => {
      if (screen.kind !== 'results') return;
      if (pendingResultRewards !== null) { sfx('confirm'); handleOpenPendingRewards(); return; }
      if (coop.isCoop && !coop.isHost) return;
      const lvl = getLevel(screen.levelId);
      const nxt = nextLevelAfter(lvl);
      if ((screen.result.cleared || screen.stars > 0) && nxt && isLevelUnlocked(save, nxt)) goToNextFromResults(lvl, nxt, screen.result.unlocks);
      else retryFromResults(lvl);
    },
    onRetry: () => { if (screen.kind === 'results' && (!coop.isCoop || coop.isHost)) retryFromResults(getLevel(screen.levelId)); },
    onCancel: () => { if (screen.kind === 'results' && isMapAndCampUnlocked(save)) goToMapFromResults(getLevel(screen.levelId)); },
  });

  const launchFighterTutorial = useCallback((fighter: CharacterName, returnTo: SandboxReturn) => {
    const cfg = buildFighterTutorialConfig(fighter, saveRef.current);
    setSave(s => markCoachMarkSeen(s, COACH_KEYS.fighterTutorial(fighter)));
    setPreviewExit('cut');
    setScreen({ kind: 'run', levelId: cfg.level.id, seed: cfg.seed, fighterTutorial: fighter, sandboxReturn: returnTo });
  }, [setSave, setScreen]);

  const maybePromptFighterTutorial = useCallback((fighter: CharacterName, returnTo: SandboxReturn) => {
    if (!coop.isCoop && !hasSeenFighterTutorial(saveRef.current, fighter)) setOverlay({ kind: 'fighterTutorialPrompt', fighter, returnTo });
  }, [coop.isCoop]);

  const selectFighterAndQueueTutorial = (name: CharacterName) => {
    const changed = name !== saveRef.current.selectedFighter;
    setSave(s => ({ ...s, selectedFighter: name }));
    if (changed && !coop.isCoop && !hasSeenFighterTutorial(saveRef.current, name)) pendingTutorialFighterRef.current = name;
  };
  const closeOverlayOrPromptTutorial = (skipTutorial = false) => {
    const queued = pendingTutorialFighterRef.current;
    pendingTutorialFighterRef.current = null;
    const queuedPreview = queuedHostPreviewRef.current;
    queuedHostPreviewRef.current = null;
    if (!skipTutorial && queued && !coop.isCoop && !hasSeenFighterTutorial(saveRef.current, queued)) {
      setOverlay({ kind: 'fighterTutorialPrompt', fighter: queued, returnTo: { kind: 'map' } });
    } else if (queuedPreview && coop.isCoop && screenRef.current.kind === 'map') {
      setOverlay({ kind: 'preview', level: queuedPreview });
    } else setOverlay({ kind: 'none' });
  };
  const resolveUnlockReturnLevelId = (session?: RewardSession): string | undefined => {
    const srcId = session?.levelId ?? (screen.kind === 'results' ? screen.levelId : undefined);
    if (!srcId) return undefined;
    const nxt = nextLevelAfter(getLevel(srcId));
    return nxt && isLevelUnlocked(save, nxt) ? nxt.id : srcId;
  };
  const saveMutClick = <A extends unknown[]>(fn: (s: AdventureSave, ...a: A) => AdventureSave) => (...a: A) => { sfx('click'); setSave(s => fn(s, ...a)); };

  const previewLevel = overlay.kind === 'preview' ? overlay.level : null;
  const activeTeaching = overlay.kind === 'teaching' ? overlay.teaching : null;
  const activeReference = overlay.kind === 'reference' ? overlay.mechanic : null;
  const activeUnlocks = overlay.kind === 'unlocks' ? overlay.unlocks : [];
  const activeRescueKeyId = overlay.kind === 'rescue' ? overlay.keyId : null;

  let body: React.ReactNode = null;
  if (screen.kind === 'story') {
    body = <StoryIntro fighter={save.selectedFighter} onDone={startFirstFight} />;
  } else if (screen.kind === 'map') {
    body = (
      <AdventureMap
        save={save} active={overlay.kind === 'none' && !coopModalOpen && !isStoreOpen} highlightLevelId={screen.highlight} walkingKeyId={walkingKeyId}
        onOpenMapKey={keyId => { setWalkingKeyId(null); setOverlay({ kind: 'rescue', keyId }); }}
        onWalkKeyArrived={keyId => { setWalkingKeyId(null); setOverlay({ kind: 'rescue', keyId }); }}
        onPathsRevealed={ids => setSave(s => markPathsRevealed(s, ids))}
        onSelectLevel={l => { setWalkingKeyId(null); sfx('click'); setOverlay({ kind: 'preview', level: l }); if (coop.isCoop && coop.isHost && !l.rules.sandbox) coop.selectLevel(l.id, true); }}
        onOpenCamp={() => { setWalkingKeyId(null); sfx('confirm'); setScreen({ kind: 'camp' }); }}
        onOpenCampFromForcedTour={() => {
          setWalkingKeyId(null);
          sfx('confirm');
          setScreen({
            kind: 'camp',
            ...(totalWorkshopSpend(saveRef.current) === 0 ? { forcedWorkshopTour: true } : {}),
          });
        }}
        onForcedCampTourShown={coachKey => setSave(s => markCoachMarkSeen(s, coachKey))}
        onOpenGuide={() => { setWalkingKeyId(null); sfx('confirm'); setScreen({ kind: 'guide' }); }}
        onOpenCoop={() => { setWalkingKeyId(null); setCoopModalOpen(true); }}
        coopPartyCount={coop.isCoop ? coop.connectedCount : 0}
        coopBanner={coop.isCoop && coop.roomCode ? (
          <AdventureCoopBanner roomCode={coop.roomCode} isHost={coop.isHost} connectedCount={coop.connectedCount} connectionState={coop.connectionState} spectatingFight={coop.spectatingFight} notice={coop.notice} onOpenModal={() => setCoopModalOpen(true)} onLeaveRoom={coop.leaveRoom} />
        ) : null}
        onExit={exitMap}
      />
    );
  } else if (screen.kind === 'run') {
    const fighterTutorial = screen.fighterTutorial;
    const tutorialConfig = fighterTutorial ? buildFighterTutorialConfig(fighterTutorial, save) : null;
    const rawLevel = tutorialConfig ? tutorialConfig.level : getLevel(screen.levelId);
    const baseLevel: LevelDef = !tutorialConfig && rawLevel.rules.sandbox && !save.seenMechanics.includes('attr_number') && !isLevelCleared(save, '1-5')
      ? { ...rawLevel, rules: { ...rawLevel.rules, attributes: ['shape', 'color'], boardSize: 9 } } : rawLevel;
    const isCoopFight = Boolean(coop.isCoop && screen.coopFightId && !baseLevel.rules.sandbox && !coop.spectatingFight);
    const level: LevelDef = isCoopFight ? scaleAdventureLevelForCoop(baseLevel, coop.partySize, coop.activeFight?.waveMaxHps) : baseLevel;
    const runSave = tutorialConfig ? tutorialConfig.tutorialSave : save;
    const runRelief = isCoopFight && !coop.isHost
      ? resolveRunReliefOptions(baseLevel, runSave, { tailwindActive: false, activeChallengeIds: [] })
      : resolveRunReliefOptions(baseLevel, runSave);
    const sandboxReturn = screen.sandboxReturn;
    const handleSandboxReturn = sandboxReturn ? () => navigateSandboxReturn(sandboxReturn) : undefined;
    const sandboxReturnLabel = sandboxReturn
      ? sandboxReturn.kind === 'preview' ? (fighterTutorial ? 'Back to Battle' : 'Back to Preview')
        : sandboxReturn.kind === 'camp' ? 'Back to Camp' : 'Back to Map' : undefined;
    body = (
      <AdventureRun
        key={`${screen.levelId}-${fighterTutorial ?? 'std'}-${screen.coopFightId ?? screen.seed}`}
        level={level} save={runSave} seed={screen.seed} relief={runRelief}
        featuresOverride={tutorialConfig?.features} fighterTutorial={fighterTutorial}
        runOverrides={screen.forceOpeningTutorial || isCoopFight ? { ...(screen.forceOpeningTutorial ? { forceOpeningTutorial: true } : {}), ...(isCoopFight ? { isCoop: true } : {}) } : undefined}
        coopSession={isCoopFight ? coop.combatSession : undefined}
        initialIsRetry={screen.isRetry} sandboxReturnLabel={sandboxReturnLabel} onSandboxReturn={handleSandboxReturn} autoPlayer={autoPlayer}
        onFinish={(run, tape) => handleFinish(level, run, tape)}
        onQuit={(run, tape) => {
          handleLeft(level, run, tape);
          if (isCoopFight) notifyCoopExitFight();
          if (handleSandboxReturn) { handleSandboxReturn(); return; }
          if (!isMapAndCampUnlocked(saveRef.current)) {
            if (level.id === MAIN_LEVELS[0].id) onExit();
            else setScreen({ kind: 'map', highlight: level.id }, () => setOverlay({ kind: 'preview', level: baseLevel }));
            return;
          }
          setScreen({ kind: 'map', highlight: level.id });
        }}
        onExitToMenu={(run, tape) => {
          handleLeft(level, run, tape);
          if (isCoopFight) notifyCoopExitFight();
          onExit();
        }}
        onRestart={(run, tape) => {
          handleLeft(level, run, tape);
          if (fighterTutorial) { launchFighterTutorial(fighterTutorial, sandboxReturn ?? { kind: 'map' }); return; }
          if (isCoopFight) { if (coop.isHost) startCoopFightWithRelief(baseLevel); return; }
          startRun(baseLevel, { isRetry: true });
        }}
        onCoachMarkSeen={id => setSave(s => markCoachMarkSeen(s, id))}
        onDefeatRecorded={(run, tape) => handleDefeatRecorded(baseLevel, run, tape)}
        onShowDefeatBreakdown={(run, recorded) =>
          showResults(baseLevel, run, computeAdventureCoopStars(run, baseLevel, isCoopFight), recorded.result, recorded.bestDpm, recorded.fightId, recorded.recordAt, { recording: recorded.recording, startSave: recorded.startSave })
        }
        onDefeatRetryStart={opts => handleDefeatRetryStart(baseLevel, opts)}
        onDefeatCamp={tab => {
          if (!isMapAndCampUnlocked(saveRef.current)) return;
          commitAdventureFight('results_camp');
          if (isCoopFight) notifyCoopExitFight();
          const forceShop =
            tab === 'workshop' &&
            Boolean(saveRef.current.workshopUnlocked) &&
            totalWorkshopSpend(saveRef.current) === 0 &&
            saveRef.current.coins >= CAMP_TOUR_MIN_COINS;
          setScreen({ kind: 'camp', tab, returnLevelId: level.id, ...(forceShop ? { forcedWorkshopTour: true } : {}) });
        }}
        onDefeatMap={() => { if (!isMapAndCampUnlocked(saveRef.current)) return; commitAdventureFight('results_map'); if (isCoopFight) notifyCoopExitFight(); setScreen({ kind: 'map', highlight: level.id }); }}
        onToggleTailwind={active => setSave(s => setTailwindActive(s, active))}
        effects={save.effectsOn && !reducedMotion} onToggleEffects={reducedMotion ? undefined : handleToggleEffects} challengeRival={challengeRival}
      />
    );
  } else if (screen.kind === 'results') {
    const level = getLevel(screen.levelId);
    const next = nextLevelAfter(level);
    const mapAndCampOpen = isMapAndCampUnlocked(save);
    const forcedCampStatus = !level.rules.sandbox && !coop.isCoop ? getForcedCampTourStatus(save) : { shouldForce: false, reason: null, coins: save.coins };
    body = (
      <LevelResults
        level={level} run={screen.run} fightId={screen.fightId} stars={screen.stars} result={screen.result}
        recording={screen.recording} startSave={screen.startSave} bestDpm={screen.bestDpm}
        unlocksRevealed={unlocksRevealed} mapUnlocked={mapAndCampOpen} campUnlocked={mapAndCampOpen}
        forceCampTourReason={forcedCampStatus.shouldForce ? forcedCampStatus.reason : null}
        pendingUnlocksCount={pendingResultRewards?.totalSteps ?? 0} pendingHasMapKey={pendingResultRewards?.hasMapKey ?? false}
        pendingEnding={pendingResultRewards?.pendingEnding ?? false} onOpenUnlocks={pendingResultRewards ? handleOpenPendingRewards : undefined}
        nextLevel={next} nextUnlocked={!!next && isLevelUnlocked(save, next)}
        funRating={screen.funRating} funTags={screen.funTags} onRateFun={handleResultsRateFun}
        onReplayOpened={() => { markReplayOpened(screen.fightId); }}
        socialResult={screen.socialResult ?? null} socialServerBaseUrl={socialServerBaseUrl}
        onOpenLeaderboard={() => socialFallback.openLeaderboard(adventureLeaderboardScope(level.id), undefined, undefined, { lockScope: true })}
        onWatchRival={socialFallback.watchReplayId}
        onCopyRivalBuild={screen.socialResult?.rival ? () => setSave(applyCopiedBuild(saveRef.current, screen.socialResult!.rival!.entry.build).save) : undefined}
        onRematchRival={screen.socialResult?.rival && onChallengeEntry ? () => { commitAdventureFight('results_rematch'); onChallengeEntry(screen.socialResult!.rival!.entry); } : undefined}
        onRetry={() => retryFromResults(level)}
        onWatchEnding={isFinaleLevel(level) && (isLevelCleared(save, level.id) || save.endingSeen) ? () => setOverlay({ kind: 'ending', levelId: level.id }) : undefined}
        onNext={() => goToNextFromResults(level, next, screen.result.unlocks)} onMap={() => goToMapFromResults(level)}
        coopComparison={coop.isCoop ? coop.lastFightComparison : null} coopBreakdowns={coop.isCoop ? coop.lastFightBreakdowns : undefined}
        coopRoomCode={coop.isCoop ? coop.roomCode : null} coopIsHost={coop.isHost} coopPartySize={coop.partySize}
        onCamp={requestedTab => {
          cancelPendingUnlockReveal();
          commitAdventureFight('results_camp');
          const tab: CampTab | undefined = requestedTab ??
            screen.result.unlocks.flatMap(u => (u.kind === 'feature' ? [CAMPAIGN_FEATURES[u.feature].open?.destination.tab] : []))[0] ??
            (screen.result.completedBounties.length > 0 ? 'bounties' : undefined);
          setScreen({ kind: 'camp', tab, returnLevelId: next && isLevelUnlocked(save, next) ? next.id : level.id });
        }}
      />
    );
  } else if (screen.kind === 'camp') {
    body = (
      <LazyScreenBoundary>
        <LazyCamp
          save={save} history={history} initialTab={screen.tab} initialBountyId={screen.highlightBountyId}
          forcedWorkshopTour={Boolean(screen.forcedWorkshopTour)}
          active={overlay.kind === 'none'}
          returnLevel={screen.returnLevelId ? getLevel(screen.returnLevelId) : null}
          onReturnToLevel={lvl => {
            sfx('confirm');
            if (coop.isCoop && !lvl.rules.sandbox) {
              if (coop.isHost) coop.selectLevel(lvl.id, true);
              setScreen({ kind: 'map', highlight: lvl.id }, () => setOverlay({ kind: 'preview', level: lvl }));
              return;
            }
            const extraLessons = lessonsDueBefore(lvl, save).filter(p => !taughtOnPreview(p, lvl));
            if (extraLessons.length === 0 && save.seenMechanics.includes(lvl.introduces)) startRun(lvl);
            else setScreen({ kind: 'map', highlight: lvl.id }, () => setOverlay({ kind: 'preview', level: lvl }));
          }}
          onChange={nextSave => {
            const prevFighter = saveRef.current.selectedFighter;
            setSave(nextSave);
            if (nextSave.selectedFighter !== prevFighter) maybePromptFighterTutorial(nextSave.selectedFighter, { kind: 'camp', tab: 'fighters', returnLevelId: screen.returnLevelId });
          }}
          onEquipSwapLens={(lensId, weaponId) => setSave(s => equipSwapLens(s, lensId, weaponId))}
          onUnequipSwapLens={lensId => setSave(s => unequipSwapLens(s, lensId))}
          onToggleBlueprint={blueprintId => setSave(s => toggleActiveBlueprint(s, blueprintId))}
          onPracticeFighterTutorial={fighter => launchFighterTutorial(fighter, { kind: 'camp', tab: 'fighters', returnLevelId: screen.returnLevelId })}
          onRateBattle={handleCampRateBattle}
          onTestLoadout={isLevelCleared(save, '1-4') ? activeTab => setScreen({ kind: 'run', levelId: '1-4D', seed: randomSeed(), sandboxReturn: { kind: 'camp', tab: activeTab ?? screen.tab, returnLevelId: screen.returnLevelId } }) : undefined}
          onClose={() => setScreen({ kind: 'map' })}
          onReplayWalkthrough={() => startRun(MAIN_LEVELS[0], { forceOpeningTutorial: true })}
          onSaveRestored={reloadSaveFromStorage}
        />
      </LazyScreenBoundary>
    );
  } else if (screen.kind === 'guide') {
    body = (
      <LazyScreenBoundary>
        <LazyFieldGuide
          save={save} onReplayWalkthrough={() => startRun(MAIN_LEVELS[0], { forceOpeningTutorial: true })}
          onJumpToBounty={save.bountiesUnlocked ? bountyId => setScreen({ kind: 'camp', tab: 'bounties', highlightBountyId: bountyId }) : undefined}
          onClose={() => setScreen({ kind: 'map' })}
        />
      </LazyScreenBoundary>
    );
  }

  const rewardSession = overlay.kind === 'unlocks' ? overlay.rewardSession : undefined;
  const rewardReturnsToResults = Boolean(rewardSession && isMapAndCampUnlocked(save) && screen.kind === 'results');
  const unlockFinalExitLabel = !rewardSession ? undefined : rewardReturnsToResults ? 'Back to Results' : isMapAndCampUnlocked(save) ? 'Go to Map' : (() => {
    const nxt = nextLevelAfter(getLevel(rewardSession.levelId));
    return nxt && isLevelUnlocked(save, nxt) ? `Next: ${formatBattleShort(nxt.id)}` : 'Continue';
  })();

  const leaderboardBtn = (hitSlop: typeof HIT_SLOP_5) => (
    <TactilePressable
      testID="adventure-leaderboard-trigger" accessibilityRole="button" accessibilityLabel="Leaderboards and Friends"
      hitSlop={hitSlop} translateY={BTN_PRESS.smallTranslateY} style={[st.mapUtilityBtn, PAPER_SHADOW.md]}
      onPress={() => { sfx('click'); socialFallback.openLeaderboard(adventureLeaderboardScope(getFrontierLevel(save).id), undefined, undefined, { lockScope: false }); }}
    ><CraftIcon name="trophy" size={22} /></TactilePressable>
  );
  const settingsBtn = (
    <TactilePressable
      testID="adventure-settings-trigger" accessibilityRole="button" accessibilityLabel="Settings"
      hitSlop={HIT_SLOP_5} translateY={BTN_PRESS.smallTranslateY} style={[st.mapUtilityBtn, PAPER_SHADOW.md]}
      onPress={() => { sfx('click'); setOverlay({ kind: 'settings' }); }}
    ><CraftIcon name="gear" size={22} /></TactilePressable>
  );

  const isPreviewPhase = coop.snapshot?.phase === 'preview';
  return (
    <View style={st.root}>
      <Animated.View style={[st.screen, transition.style]} pointerEvents={transition.leaving ? 'none' : 'auto'}>
        {body}
        <LevelPreview
          level={previewLevel} save={save} exit={previewExit}
          coopBar={coop.isCoop && coop.roomCode && previewLevel && !previewLevel.rules.sandbox ? ({
            roomCode: coop.roomCode, isHost: coop.isHost, players: coop.players, localPlayer: coop.localPlayer,
            partySize: coop.partySize, hpMultiplier: coop.hpMultiplier, spectatingFight: coop.spectatingFight,
            canStartFight: coop.canStartFight, allGuestsReady: coop.allGuestsReady, readyCount: coop.readyCount,
            connectedCount: coop.connectedCount, isPreviewPhase,
            onToggleReady: coop.toggleReady, onStartPartyFight: () => handlePlay(previewLevel), onOpenPartyModal: () => setCoopModalOpen(true),
          } satisfies AdventureCoopPreviewBarProps) : null}
          onClose={() => { setPreviewExit('slide'); setOverlay({ kind: 'none' }); }} onPlay={handlePlay}
          onSelectFighter={f => {
            sfx('click');
            const changed = f !== saveRef.current.selectedFighter;
            setSave(s => ({ ...s, selectedFighter: f }));
            if (changed && previewLevel) maybePromptFighterTutorial(f, { kind: 'preview', levelId: previewLevel.id });
          }}
          onSelectCharm={id => {
            sfx('click');
            setSave(s => {
              const wasEquipped = equippedCharms(s).includes(id);
              const next = toggleCharm(s, id);
              if (next === s) return s;
              return !wasEquipped ? markCoachMarkSeen(next, PLAYER_SWAPPED_BELT_COACH_KEY) : next;
            });
          }}
          onSelectEvolution={(weaponId, evoId) => setSave(s => equipWeaponEvolution(s, weaponId, evoId))}
          onEquipSwapLens={(lensId, weaponId) => setSave(s => equipSwapLens(s, lensId, weaponId))}
          onUnequipSwapLens={lensId => setSave(s => unequipSwapLens(s, lensId))}
          onToggleBlueprint={blueprintId => setSave(s => toggleActiveBlueprint(s, blueprintId))}
          onJumpToBounty={bountyId => { setPreviewExit('cut'); setScreen({ kind: 'camp', tab: 'bounties', returnLevelId: previewLevel?.id, highlightBountyId: bountyId }); }}
          onToggleChallenge={saveMutClick(toggleLevelChallenge)}
          onToggleTailwind={saveMutClick(setTailwindActive)}
          onApplyLoadout={nextSave => {
            setSave(s => {
              const prevCharms = equippedCharms(s);
              const nextCharms = equippedCharms(nextSave);
              const swappedIn = nextCharms.some(id => !prevCharms.includes(id));
              return swappedIn ? markCoachMarkSeen(nextSave, PLAYER_SWAPPED_BELT_COACH_KEY) : nextSave;
            });
          }}
          onTestLoadout={previewLevel && !previewLevel.rules.sandbox && isLevelCleared(save, '1-4') ? () => {
            sfx('confirm'); setPreviewExit('cut');
            setScreen({ kind: 'run', levelId: '1-4D', seed: randomSeed(), sandboxReturn: { kind: 'preview', levelId: previewLevel.id } });
          } : undefined}
          localBestDpm={previewLevel ? bestDpmOn(history, previewLevel.id) : null} socialServerBaseUrl={socialServerBaseUrl}
          onOpenLeaderboard={socialFallback.openLeaderboard} onWatchReplayId={socialFallback.watchReplayId} onChallengeEntry={onChallengeEntry}
          onShowMechanic={id => setOverlay({ kind: 'reference', mechanic: MECHANICS[id], returnPreviewLevel: previewLevel ?? undefined })}
          onOpenCamp={tab => {
            sfx('confirm');
            if (previewLevel) setSave(s => markMechanicSeen(s, LESSON_KEYS.mechanic(previewLevel.introduces)));
            setPreviewExit('cut');
            setScreen({ kind: 'camp', tab, returnLevelId: previewLevel?.id });
          }}
        />
      </Animated.View>
      {activeTeaching ? (
        <MechanicIntro
          mechanic={activeTeaching.plans[0].mechanic} prelude={activeTeaching.plans[0].prelude} fighter={save.selectedFighter} brief
          cta={activeTeaching.plans.length > 1 ? `Next: ${activeTeaching.plans[1].mechanic.title}` : activeTeaching.level.rules.sandbox ? 'Start practising' : "Let's play!"}
          onClose={() => finishLesson(activeTeaching)}
        />
      ) : (
        <MechanicIntro
          mechanic={activeReference} fighter={save.selectedFighter} cta="Close" quiz={false} dismissible
          onClose={() => setOverlay(overlay.kind === 'reference' && overlay.returnPreviewLevel ? { kind: 'preview', level: overlay.returnPreviewLevel } : { kind: 'none' })}
        />
      )}
      {activeUnlocks.length > 0 && (
        <LazyModalBoundary>
          <LazyUnlockReveal
            unlocks={activeUnlocks} save={save} stepOffset={rewardSession?.completedSteps ?? 0} totalSteps={rewardSession?.totalSteps}
            finalExitLabel={unlockFinalExitLabel} navigatesOnDone={Boolean(rewardSession) && !rewardReturnsToResults}
            onClaimAll={rewardSession ? handleClaimAllUnlocks : undefined} onUseFighter={selectFighterAndQueueTutorial}
            onCoachMarkSeen={id => setSave(s => markCoachMarkSeen(s, id))}
            onEquipCharm={id => setSave(s => {
              const next = equipCharm(s, id);
              return next !== s ? markCoachMarkSeen(next, PLAYER_SWAPPED_BELT_COACH_KEY) : s;
            })}
            onSwapCharm={(replaceId, withId) => {
              sfx('confirm');
              setSave(s => {
                const next = swapCharm(s, replaceId, withId);
                return next !== s ? markCoachMarkSeen(next, PLAYER_SWAPPED_BELT_COACH_KEY) : s;
              });
            }}
            onEquipEvolution={(weaponId: string, evoId: string) => { sfx('confirm'); setSave(s => equipWeaponEvolution(s, weaponId, evoId)); }}
            onOpenArmory={() => { commitAdventureFight('unlock_armory'); setScreen({ kind: 'camp', tab: 'armory', returnLevelId: resolveUnlockReturnLevelId(rewardSession) }); }}
            onOpenFeature={feature => {
              if (feature === 'workshop') {
                commitAdventureFight('unlock_feature');
                if (coop.isCoop && coop.isHost) coop.returnToMap();
                setScreen({ kind: 'map', highlight: MAIN_LEVELS[mainIndexOf(getLevel('1-3')) + 1]?.id ?? '1-4' });
                return;
              }
              const open = CAMPAIGN_FEATURES[feature].open;
              if (open) { commitAdventureFight('unlock_feature'); setScreen(screenFor(open.destination, resolveUnlockReturnLevelId(rewardSession))); }
            }}
            onShowPath={id => { commitAdventureFight('unlock_path'); if (coop.isCoop && coop.isHost) coop.returnToMap(); setScreen({ kind: 'map', highlight: id }); }}
            onDone={info => {
              if (info?.navigated) { setUnlocksRevealed(true); return; }
              if (rewardSession) { advanceRewardSession({ ...rewardSession, completedSteps: rewardSession.completedSteps + countUnlockSteps(activeUnlocks) }); return; }
              setUnlocksRevealed(true);
              closeOverlayOrPromptTutorial();
            }}
          />
        </LazyModalBoundary>
      )}
      <FriendRescueModal
        keyDef={activeRescueKeyId ? getMapKey(activeRescueKeyId) ?? null : null} save={save}
        allowDefer={overlay.kind === 'rescue' ? !overlay.rewardSession : true}
        rewardStepLabel={overlay.kind === 'rescue' && overlay.rewardSession && overlay.rewardSession.totalSteps > 1 ? `${overlay.rewardSession.completedSteps + 1} OF ${overlay.rewardSession.totalSteps}` : undefined}
        onRescue={(keyId, fighterName) => { deferredKeyIds.current.delete(keyId); setSave(s => claimMapKey(s, keyId, fighterName)); }}
        onUseFighter={selectFighterAndQueueTutorial}
        onClose={deferred => {
          const session = overlay.kind === 'rescue' ? overlay.rewardSession : undefined;
          if (session) { advanceRewardSession({ ...session, completedSteps: session.completedSteps + 1 }); return; }
          if (deferred && activeRescueKeyId) deferredKeyIds.current.add(activeRescueKeyId);
          closeOverlayOrPromptTutorial(Boolean(deferred));
        }}
      />
      <FighterTutorialPrompt
        fighter={overlay.kind === 'fighterTutorialPrompt' ? overlay.fighter : null}
        onStartTutorial={fighter => launchFighterTutorial(fighter, overlay.kind === 'fighterTutorialPrompt' ? overlay.returnTo : { kind: 'map' })}
        onSkip={fighter => skipFighterTutorial(fighter, overlay.kind === 'fighterTutorialPrompt' ? overlay.returnTo : { kind: 'map' })}
      />
      {(hasOpenedEnding || overlay.kind === 'ending') && (
        <LazyModalBoundary>
          <LazyStoryEndingModal
            visible={overlay.kind === 'ending'} save={save}
            onDone={() => {
              const returnToMap = overlay.kind === 'ending' && Boolean(overlay.returnToMapOnDone);
              const returnLevelId = overlay.kind === 'ending' && overlay.levelId ? overlay.levelId : '5-5';
              setSave(markEndingSeen);
              if (returnToMap) finishRewardsToDestination(returnLevelId); else setOverlay({ kind: 'none' });
            }}
            onOpenSummit={onOpenSummit ? () => { commitAdventureFight('ending_summit'); setSave(markEndingSeen); clearPendingTimers(); releaseMusic(); onOpenSummit(); } : undefined}
          />
        </LazyModalBoundary>
      )}
      {isCompactMapControls ? (
        <AnimatedDisclosure
          visible={screen.kind === 'map' && overlay.kind === 'none'}
          travelY={8}
          style={[st.mapUtilityRow, { right: Math.max(12, insets.right + 10), bottom: isShortLandscape ? Math.max(insets.bottom, 6) + 58 : 84 + insets.bottom }]}
        >
          {leaderboardBtn(HIT_SLOP_5)}
          <View style={[st.mapUtilityMusicWrap, PAPER_SHADOW.md]}>
            <SongSwitcherPill iconOnly testID="map-song-switcher" style={st.mapUtilityMusicTrigger} />
            <View pointerEvents="none" style={st.mapUtilityMusicOverlay}><CraftIcon name="music-note" size={21} /></View>
          </View>
          {settingsBtn}
        </AnimatedDisclosure>
      ) : (
        <>
          <AnimatedDisclosure
            visible={screen.kind === 'map' && overlay.kind === 'none'}
            travelY={8}
            style={[st.songSwitcherFabWrap, { left: Math.max(12, insets.left + 8), bottom: 92 + insets.bottom, maxWidth: 196 }]}
          >
            <SongSwitcherPill compact testID="map-song-switcher" style={[st.songSwitcherCraftPill, PAPER_SHADOW.sm]} />
          </AnimatedDisclosure>
          <AnimatedDisclosure
            visible={screen.kind === 'map' && overlay.kind === 'none'}
            travelY={8}
            style={[st.mapUtilityRow, { right: Math.max(12, insets.right + 10), bottom: 92 + insets.bottom }]}
          >
            {leaderboardBtn(HIT_SLOP_4)}{settingsBtn}
          </AnimatedDisclosure>
        </>
      )}
      <SettingsSheet
        visible={overlay.kind === 'settings'} onClose={() => setOverlay({ kind: 'none' })}
        effectsOn={save.effectsOn} onToggleEffects={handleToggleEffects}
        onMusicChange={enabled => setSave(s => (s.musicOn === enabled ? s : { ...s, musicOn: enabled }))}
        onReplayWalkthrough={() => { setOverlay({ kind: 'none' }); startRun(MAIN_LEVELS[0], { forceOpeningTutorial: true }); }}
        onSaveRestored={reloadSaveFromStorage}
        onResetGame={() => {
          reloadSaveFromStorage();
          const freshHistory = loadBattleHistory();
          setHistory(freshHistory); historyRef.current = freshHistory;
          setOverlay({ kind: 'none' }); setScreen({ kind: 'map' });
        }}
      />
      <AdventureCoopModal
        visible={coopModalOpen} roomCode={coop.roomCode} connectionState={coop.connectionState} errorMessage={coop.errorMessage}
        notice={coop.notice} isHost={coop.isHost} players={coop.players} localPlayer={coop.localPlayer}
        selectedLevelId={coop.selectedLevelId} spectatingFight={coop.spectatingFight}
        coopServer={initialCoopServer ?? socialServerBaseUrl ?? undefined} isPreviewPhase={isPreviewPhase}
        inActiveFight={screen.kind === 'run'}
        onCreateRoom={() => { void coop.createRoom(); }} onJoinRoom={coop.joinRoom} onLeaveRoom={coop.leaveRoom}
        onKickPlayer={coop.kickPlayer}
        onReconnect={coop.reconnectRoom} onToggleReady={coop.toggleReady} onClose={() => setCoopModalOpen(false)}
      />
      <LocalSocialOverlay
        modalRequest={socialFallback.modalRequest} spectatorReplay={socialFallback.spectatorReplay}
        adventureSave={save} serverBaseUrl={socialServerBaseUrl}
        onWatchReplay={socialFallback.openReplay} onChallengeEntry={onChallengeEntry}
        onCloseLeaderboard={socialFallback.closeLeaderboard} onCloseReplay={socialFallback.closeReplay}
      />
    </View>
  );
};

const CIRCLE_PAPER = { borderRadius: 21, backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#B89D7A', borderBottomColor: '#9E825E' } as const;
const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBeige, overflow: 'hidden' },
  screen: { flex: 1 },
  songSwitcherFabWrap: { position: 'absolute', left: 12, bottom: 92, maxWidth: 196, zIndex: 40 },
  mapUtilityRow: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 40 },
  mapUtilityBtn: { position: 'relative', width: 42, height: 42, alignItems: 'center', justifyContent: 'center', ...CIRCLE_PAPER },
  mapUtilityMusicWrap: { position: 'relative', width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  mapUtilityMusicTrigger: { width: 42, height: 42, ...CIRCLE_PAPER },
  mapUtilityMusicOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', zIndex: 3, ...CIRCLE_PAPER },
  songSwitcherCraftPill: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftDark, borderBottomColor: PAPER.kraftRim },
});

export default AdventureMode;
