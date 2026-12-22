import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { loadAdventureSave, writeAdventureSave } from '@/adventure/save';
import type { AdventureSave } from '@/adventure/types';
import { loadSpireMeta } from '@/spire/save';
import { evaluateSpireWardrobeUnlocks, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import type { CharacterName } from '@/types';
import { band } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LazyModalBoundary, LazyScreenBoundary, prefetchOnIdle } from '@/utils/lazySplit';
import {
  LazyAdventureMode, LazyLabMode, LazyLeaderboardModal, LazySettingsSheet, LazySharedReplayLandingModal,
  LazySpireMode, LazyStyleStoreModal, deferredBundleLoader, preloadDeferredBundle,
} from '@/utils/lazyRegistry';
import { BTN_PRESS, EASE, MS, OVERLAP, exitMs, reducedFadeMs, stayTiming, textHoldMs } from '@/utils/motion';
import Icon from '@/components/Icon';
import { INK, TactilePressable } from '@/adventure/components/ui';
import { fetchSocialReplay, pairSocialFriend } from '@/social/client';
import { SocialReplayHost, useSocialReplayHost } from '@/social/components/SocialReplayHost';
import {
  adventureLeaderboardScope, type PaceTracePoint, type SocialAudience,
  type SocialLeaderboardEntry, type SocialMetric, type SocialReplayResponse,
} from '@/social/protocol';
import MainMenu from './MainMenu';
import { useScreenTransition, type ScreenDirection } from './ScreenTransition';

const SUMMIT_ACT_ROWS = 9;
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const TOAST_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const LabModeScreen = LazyLabMode as React.ComponentType<
  React.ComponentProps<typeof LazyLabMode> & {
    initialCoopCode?: string;
    initialCoopServer?: string;
    initialFighter?: CharacterName;
  }
>;

const SocialToastBanner: React.FC<{
  message: string | null; top: number; textScale: number; onDismiss: () => void;
}> = ({ message, top, textScale, onDismiss }) => {
  const reduced = useReducedMotion();
  const [rendered, setRendered] = useState(Boolean(message));
  const lastMessageRef = useRef<string | null>(message);
  if (message) lastMessageRef.current = message;
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(reduced ? 0 : -12);

  useEffect(() => {
    cancelAnimation(opacity); cancelAnimation(translateY);
    if (message) {
      setRendered(true);
      const enterDur = reduced ? reducedFadeMs(MS.quick) : MS.quick;
      opacity.value = 0;
      translateY.value = reduced ? 0 : -12;
      opacity.value = stayTiming(1, { duration: enterDur, easing: EASE.ui });
      if (!reduced) translateY.value = withTiming(0, { duration: enterDur, easing: EASE.enter });
      return;
    }
    if (!rendered) return;
    if (TOAST_INSTANT) { setRendered(false); return; }
    const outDur = reduced ? reducedFadeMs(exitMs(MS.quick)) : exitMs(MS.quick);
    let done = false;
    const finish = () => { if (done) return; done = true; setRendered(false); };
    if (!reduced) translateY.value = withTiming(-8, { duration: outDur, easing: EASE.exitSoft });
    opacity.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft }, finished => {
      'worklet';
      if (finished) runOnJS(finish)();
    });
    const fallback = done ? null : setTimeout(finish, outDur + OVERLAP.uiContentMs);
    return () => { done = true; if (fallback !== null) clearTimeout(fallback); };
  }, [message, rendered, reduced, opacity, translateY]);

  useEffect(() => () => { cancelAnimation(opacity); cancelAnimation(translateY); }, [opacity, translateY]);
  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  const displayMsg = message ?? lastMessageRef.current;
  if (!rendered || !displayMsg) return null;

  return (
    <Animated.View style={[styles.toastWrap, { top }, animStyle]} pointerEvents={message ? 'box-none' : 'none'}
      accessibilityRole="alert" accessibilityLiveRegion="polite">
      <TactilePressable testID="social-toast" style={styles.toast} onPress={onDismiss}
        pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
        accessibilityRole="button" accessibilityLabel="Dismiss notification">
        <Icon name="lorc/trophy" size={16} color={INK} />
        <Text style={[styles.toastText, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={2}>{displayMsg}</Text>
      </TactilePressable>
    </Animated.View>
  );
};

export interface ActiveChallengeRival {
  replayId: string;
  displayName: string;
  paceTrace: readonly PaceTracePoint[];
}

interface GameProps {
  autoPlayer?: boolean;
  initialMode?: 'summit' | 'adventure' | 'lab';
  initialSeed?: string;
  initialNumericSeed?: number;
  initialDaily?: boolean;
  initialDailyDate?: string;
  initialLevelId?: string;
  initialFighter?: CharacterName;
  initialAscension?: number;
  initialCoopCode?: string;
  initialCoopServer?: string;
  initialFriendCode?: string;
  initialReplayId?: string;
}

type AppPhase = 'main_menu' | 'adventure' | 'spire' | 'lab';
const initialPhaseFor = (mode?: GameProps['initialMode']): AppPhase =>
  mode === 'summit' ? 'spire' : mode === 'adventure' ? 'adventure' : mode === 'lab' ? 'lab' : 'main_menu';

const Game: React.FC<GameProps> = ({
  autoPlayer = false, initialMode, initialNumericSeed, initialDaily, initialDailyDate,
  initialLevelId, initialFighter, initialAscension, initialCoopCode, initialCoopServer,
  initialFriendCode, initialReplayId,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const textScale = useTextScale();
  const handledCoopDeepLinkRef = useRef<string | undefined>(
    initialCoopCode ? `${initialMode ?? 'summit'}:${initialCoopCode}` : undefined,
  );
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [hasOpenedOptions, setHasOpenedOptions] = useState(false);
  const [resetRevision, setResetRevision] = useState(0);
  const [socialToast, setSocialToast] = useState<string | null>(null);
  const [leaderboardState, setLeaderboardState] = useState<{
    visible: boolean; scope?: string; view?: SocialAudience; metric?: SocialMetric; lockScope?: boolean;
  }>({ visible: false });
  const [hasOpenedLeaderboard, setHasOpenedLeaderboard] = useState(false);
  const [sharedReplayLanding, setSharedReplayLanding] = useState<SocialReplayResponse | null>(null);
  const [hasOpenedSharedReplay, setHasOpenedSharedReplay] = useState(false);
  const [adventureSaveSnapshot, setAdventureSaveSnapshot] = useState<AdventureSave | null>(() => {
    try { return loadAdventureSave(); } catch { return null; }
  });

  const [summitLaunchParams, setSummitLaunchParams] = useState<{
    seed?: number; daily?: boolean; dailyDate?: string; fighter?: CharacterName;
    ascension?: number; coopCode?: string; coopServer?: string; challengeRival?: ActiveChallengeRival | null;
  } | null>(() =>
    initialMode === 'summit' || (!initialMode && Boolean(initialCoopCode))
      ? { seed: initialNumericSeed, daily: initialDaily, dailyDate: initialDailyDate, fighter: initialFighter, ascension: initialAscension, coopCode: initialCoopCode, coopServer: initialCoopServer }
      : null
  );
  const [adventureLaunchParams, setAdventureLaunchParams] = useState<{
    levelId?: string; seed?: number; forceOpeningTutorial?: boolean; coopCode?: string; coopServer?: string; challengeRival?: ActiveChallengeRival | null;
  } | null>(() =>
    initialMode === 'adventure' && (initialLevelId || initialCoopCode)
      ? { levelId: initialLevelId, seed: initialNumericSeed, coopCode: initialCoopCode, coopServer: initialCoopServer }
      : null
  );
  const [labLaunchParams, setLabLaunchParams] = useState<{
    coopCode?: string; coopServer?: string; fighter?: CharacterName;
  } | null>(() =>
    initialMode === 'lab'
      ? { coopCode: initialCoopCode, coopServer: initialCoopServer, fighter: initialFighter }
      : null
  );
  const [phase, setPhase] = useState<AppPhase>(() => initialPhaseFor(initialMode ?? (initialCoopCode ? 'summit' : undefined)));
  const transition = useScreenTransition({ enterOnMount: false, axis: 'y', durationMs: MS.quick });

  const showToast = useCallback((msg: string) => { setSocialToast(msg); }, []);
  const replayHost = useSocialReplayHost({ serverBaseUrl: initialCoopServer, onError: showToast });

  useEffect(() => {
    if (!socialToast) return;
    const words = socialToast.trim().split(/\s+/).filter(Boolean).length;
    const holdMs = Math.max(4500, MS.quick + textHoldMs(Math.max(1, words)));
    const t = setTimeout(() => setSocialToast(null), holdMs);
    return () => clearTimeout(t);
  }, [socialToast]);

  // Quietly sync all previously earned wardrobe assets from Adventure and Starfall Summit saves
  useEffect(() => {
    try {
      const earned: WardrobeAssetKey[] = [];
      const adv = loadAdventureSave();
      if (adv.unlockedCosmetics?.length) earned.push(...adv.unlockedCosmetics);
      const sm = loadSpireMeta();
      earned.push(...evaluateSpireWardrobeUnlocks({
        clearedAct1Boss: sm.victories > 0 || sm.bestFloor >= SUMMIT_ACT_ROWS,
        wonClimb: sm.victories > 0,
        highestAscensionCleared: sm.highestAscensionCleared,
        completedDaily: (sm.completedDailyDates?.length ?? 0) > 0,
      }));
      if (earned.length > 0) WardrobeStorage.unlockAssets(earned, { silent: true });
    } catch { /* ignore startup storage failure */ }
  }, [resetRevision]);

  const goPhase = useCallback((next: AppPhase, direction: ScreenDirection, beforeSwap?: () => void) => {
    if (typeof band?.cushion === 'function') band.cushion(3.2);
    transition.go(() => { beforeSwap?.(); setPhase(next); }, direction);
  }, [transition]);

  useEffect(() => {
    const deepKey = initialCoopCode ? `${initialMode ?? 'summit'}:${initialCoopCode}` : undefined;
    if (!initialCoopCode || handledCoopDeepLinkRef.current === deepKey) return;
    handledCoopDeepLinkRef.current = deepKey;
    if (initialMode === 'adventure') {
      goPhase('adventure', 1, () =>
        setAdventureLaunchParams({ levelId: initialLevelId, seed: initialNumericSeed, coopCode: initialCoopCode, coopServer: initialCoopServer })
      );
      return;
    }
    if (initialMode === 'lab') {
      goPhase('lab', 1, () =>
        setLabLaunchParams({ coopCode: initialCoopCode, coopServer: initialCoopServer, fighter: initialFighter })
      );
      return;
    }
    goPhase('spire', 1, () =>
      setSummitLaunchParams({ seed: initialNumericSeed, daily: initialDaily, dailyDate: initialDailyDate, fighter: initialFighter, ascension: initialAscension, coopCode: initialCoopCode, coopServer: initialCoopServer })
    );
  }, [goPhase, initialMode, initialLevelId, initialCoopCode, initialCoopServer, initialNumericSeed, initialDaily, initialDailyDate, initialFighter, initialAscension]);

  useEffect(() => {
    if (!initialFriendCode) return;
    let cancelled = false;
    (async () => {
      const res = await pairSocialFriend(initialFriendCode, loadAdventureSave().selectedFighter, { serverBaseUrl: initialCoopServer });
      if (cancelled) return;
      showToast(res.ok
        ? (res.data.alreadyFriends ? `You and ${res.data.friend.displayName} are already friends!` : `You and ${res.data.friend.displayName} are now friends!`)
        : res.error);
    })();
    return () => { cancelled = true; };
  }, [initialFriendCode, initialCoopServer, showToast]);

  useEffect(() => {
    if (!initialReplayId) return;
    let cancelled = false;
    (async () => {
      const res = await fetchSocialReplay(initialReplayId, { serverBaseUrl: initialCoopServer });
      if (cancelled) return;
      if (res.ok) { setHasOpenedSharedReplay(true); setSharedReplayLanding(res.data); }
      else showToast(`Could not load replay #${initialReplayId}`);
    })();
    return () => { cancelled = true; };
  }, [initialReplayId, initialCoopServer, showToast]);

  useEffect(() => {
    if (phase !== 'main_menu') return;
    return prefetchOnIdle([LazySettingsSheet.preload, LazyLeaderboardModal.preload, LazyStyleStoreModal.preload, preloadDeferredBundle], 1800, 450);
  }, [phase]);

  const openLeaderboard = useCallback((scope?: string, view?: SocialAudience, metric: SocialMetric = 'dpm', options?: { lockScope?: boolean }) => {
    try { setAdventureSaveSnapshot(loadAdventureSave()); } catch { /* ignore */ }
    setHasOpenedLeaderboard(true);
    setLeaderboardState({ visible: true, scope, view, metric, lockScope: Boolean(options?.lockScope) });
  }, []);

  const handleWatchReplayId = useCallback(async (replayId: string) => {
    if (await replayHost.openReplayById(replayId, { mode: 'full' })) setLeaderboardState(s => ({ ...s, visible: false }));
  }, [replayHost]);

  const handleLaunchChallenge = useCallback((target: {
    replayId: string; displayName: string; mode: 'adventure' | 'summit'; scope: string; seed: number;
    fighter: string; paceTrace: readonly PaceTracePoint[];
    build: { levelId?: string; dailyDate?: string; ascension?: number };
  }) => {
    setLeaderboardState(s => ({ ...s, visible: false }));
    setSharedReplayLanding(null);
    replayHost.close();
    const challengeRival: ActiveChallengeRival = { replayId: target.replayId, displayName: target.displayName, paceTrace: target.paceTrace };
    if (target.mode === 'summit') {
      goPhase('spire', 1, () => setSummitLaunchParams({
        seed: target.seed, daily: Boolean(target.build.dailyDate), dailyDate: target.build.dailyDate,
        fighter: target.fighter as CharacterName, ascension: target.build.ascension ?? 0, coopServer: initialCoopServer, challengeRival,
      }));
    } else {
      goPhase('adventure', 1, () => setAdventureLaunchParams({
        levelId: target.build.levelId ?? target.scope.replace(/^adventure:/, ''), seed: target.seed, challengeRival,
      }));
    }
  }, [goPhase, initialCoopServer, replayHost]);

  const handleApplyCopiedBuild = useCallback((nextSave: AdventureSave, summary: string) => {
    writeAdventureSave(nextSave);
    setAdventureSaveSnapshot(nextSave);
    setResetRevision(r => r + 1);
    showToast(summary);
  }, [showToast]);

  const handleCopyBuildFromReplay = useCallback((replay: SocialReplayResponse) => {
    const applyWith = (fn: typeof import('@/social/copyBuild').applyCopiedBuild) => {
      const res = fn(loadAdventureSave(), replay.build);
      handleApplyCopiedBuild(res.save, res.summary);
    };
    const cached = deferredBundleLoader.getCached();
    if (cached) { applyWith(cached.applyCopiedBuild); return; }
    void deferredBundleLoader.load().then(mod => applyWith(mod.applyCopiedBuild));
  }, [handleApplyCopiedBuild]);

  useAndroidBackHandler(() => {
    if (replayHost.isOpen) { replayHost.close(); return true; }
    if (sharedReplayLanding) { setSharedReplayLanding(null); return true; }
    if (leaderboardState.visible) { setLeaderboardState(s => ({ ...s, visible: false })); return true; }
    if (showOptionsModal) { setShowOptionsModal(false); return true; }
    return false;
  }, phase === 'main_menu' || showOptionsModal || leaderboardState.visible || replayHost.isOpen || Boolean(sharedReplayLanding));

  const exitToMenu = useCallback((clearParams?: () => void) => { goPhase('main_menu', -1, clearParams); }, [goPhase]);
  const handleResetGame = useCallback(() => {
    try { setAdventureSaveSnapshot(loadAdventureSave()); } catch { /* ignore */ }
    setResetRevision(r => r + 1);
  }, []);
  const handleOpenLeaderboard = (scope?: string, view?: SocialAudience, metric?: SocialMetric, options?: { lockScope?: boolean }) =>
    openLeaderboard(scope, view, metric ?? 'dpm', options);

  const renderPhase = () => {
    if (phase === 'main_menu') {
      return (
        <>
          <MainMenu key={`menu-${resetRevision}`}
            paused={Boolean(showOptionsModal || leaderboardState.visible || replayHost.state || sharedReplayLanding)}
            onSelectAdventure={() => goPhase('adventure', 1, () => setAdventureLaunchParams(null))}
            onSelectLab={() => goPhase('lab', 1, () => setLabLaunchParams(null))}
            onSelectOptions={() => { setHasOpenedOptions(true); setShowOptionsModal(true); }}
            onSelectLeaderboard={() => openLeaderboard(adventureLeaderboardScope('1-1'), undefined, 'dpm', { lockScope: false })} />
          {hasOpenedOptions && (
            <LazyModalBoundary>
              <LazySettingsSheet visible={showOptionsModal} onClose={() => setShowOptionsModal(false)}
                onResetGame={handleResetGame} onSaveRestored={handleResetGame}
                onReplayWalkthrough={() => goPhase('adventure', 1, () => setAdventureLaunchParams({ levelId: '1-1', forceOpeningTutorial: true }))} />
            </LazyModalBoundary>
          )}
        </>
      );
    }
    if (phase === 'adventure') {
      return (
        <LazyScreenBoundary>
          <LazyAdventureMode
            key={`adv-${resetRevision}-${adventureLaunchParams?.levelId ?? ''}-${adventureLaunchParams?.seed ?? ''}-${adventureLaunchParams?.forceOpeningTutorial ? 'tut' : ''}-${adventureLaunchParams?.coopCode ?? ''}-${adventureLaunchParams?.challengeRival?.replayId ?? ''}`}
            hostTransition onExit={() => exitToMenu(() => setAdventureLaunchParams(null))}
            onOpenSummit={() => goPhase('lab', 1, () => setLabLaunchParams(null))}
            autoPlayer={autoPlayer} devLevelId={adventureLaunchParams?.levelId} devSeed={adventureLaunchParams?.seed}
            devForceOpeningTutorial={adventureLaunchParams?.forceOpeningTutorial}
            initialCoopCode={adventureLaunchParams?.coopCode} initialCoopServer={adventureLaunchParams?.coopServer ?? initialCoopServer}
            challengeRival={adventureLaunchParams?.challengeRival} socialServerBaseUrl={initialCoopServer}
            onOpenLeaderboard={handleOpenLeaderboard} onWatchReplayId={handleWatchReplayId} onChallengeEntry={handleLaunchChallenge} />
        </LazyScreenBoundary>
      );
    }
    if (phase === 'lab') {
      return (
        <LazyScreenBoundary>
          <LabModeScreen
            key={`lab-${resetRevision}-${labLaunchParams?.coopCode ?? ''}`}
            onExit={() => exitToMenu(() => setLabLaunchParams(null))}
            initialCoopCode={labLaunchParams?.coopCode}
            initialCoopServer={labLaunchParams?.coopServer ?? initialCoopServer}
            initialFighter={labLaunchParams?.fighter}
          />
        </LazyScreenBoundary>
      );
    }
    return (
      <LazyScreenBoundary>
        <LazySpireMode
          key={`spire-${resetRevision}-${summitLaunchParams?.seed ?? ''}-${summitLaunchParams?.daily ? '1' : '0'}-${summitLaunchParams?.coopCode ?? ''}-${summitLaunchParams?.challengeRival?.replayId ?? ''}`}
          onExit={() => exitToMenu(() => setSummitLaunchParams(null))}
          autoPlayer={autoPlayer} initialSeed={summitLaunchParams?.seed} initialDaily={summitLaunchParams?.daily}
          initialDailyDate={summitLaunchParams?.dailyDate} initialFighter={summitLaunchParams?.fighter}
          initialAscension={summitLaunchParams?.ascension} initialCoopCode={summitLaunchParams?.coopCode}
          initialCoopServer={summitLaunchParams?.coopServer ?? initialCoopServer} challengeRival={summitLaunchParams?.challengeRival}
          onOpenLeaderboard={handleOpenLeaderboard} onWatchReplayId={handleWatchReplayId} onChallengeEntry={handleLaunchChallenge} />
      </LazyScreenBoundary>
    );
  };

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.screen, transition.style]} pointerEvents={transition.leaving ? 'none' : 'auto'}>
        {renderPhase()}
      </Animated.View>

      <SocialToastBanner message={socialToast} top={Math.max(12, insets.top + 8)} textScale={textScale} onDismiss={() => setSocialToast(null)} />

      {(hasOpenedLeaderboard || leaderboardState.visible) && (
        <LazyModalBoundary>
          <LazyLeaderboardModal visible={leaderboardState.visible} initialScope={leaderboardState.scope}
            initialView={leaderboardState.view} initialMetric={leaderboardState.metric} scopeLocked={leaderboardState.lockScope}
            adventureSave={adventureSaveSnapshot} serverBaseUrl={initialCoopServer}
            onApplyCopiedSave={(nextSave, res) => handleApplyCopiedBuild(nextSave, res.summary)}
            onWatchReplay={replay => { setLeaderboardState(s => ({ ...s, visible: false })); replayHost.openReplay(replay, { mode: 'full' }); }}
            onChallengeEntry={(entry: SocialLeaderboardEntry) => handleLaunchChallenge(entry)}
            onClose={() => setLeaderboardState(s => ({ ...s, visible: false }))} />
        </LazyModalBoundary>
      )}

      <SocialReplayHost state={replayHost.state} serverBaseUrl={initialCoopServer} onCopyBuild={handleCopyBuildFromReplay}
        onChallenge={replay => handleLaunchChallenge(replay)} onToast={showToast} onClose={replayHost.close} />

      {(hasOpenedSharedReplay || Boolean(sharedReplayLanding)) && (
        <LazyModalBoundary>
          <LazySharedReplayLandingModal visible={Boolean(sharedReplayLanding)} replay={sharedReplayLanding} serverBaseUrl={initialCoopServer}
            onWatch={replay => { setSharedReplayLanding(null); replayHost.openReplay(replay, { mode: 'full' }); }}
            onWatchHighlights={replay => { setSharedReplayLanding(null); replayHost.openReplay(replay, { mode: 'highlights' }); }}
            onChallenge={replay => handleLaunchChallenge(replay)} onCopyBuild={handleCopyBuildFromReplay}
            onShareStatus={showToast} onClose={() => setSharedReplayLanding(null)} />
        </LazyModalBoundary>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBeige, overflow: 'hidden' },
  screen: { flex: 1 },
  toastWrap: { position: 'absolute', top: 12, left: 16, right: 16, alignItems: 'center', zIndex: 999 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.actionYellow, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9, maxWidth: 420 },
  toastText: { fontSize: 12.5, fontWeight: '900', color: INK, flexShrink: 1 },
});

export default Game;
