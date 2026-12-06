import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import { loadAdventureSave, writeAdventureSave } from '@/adventure/save';
import type { AdventureSave } from '@/adventure/types';
import SpireMode from '@/spire/components/SpireMode';
import { SUMMIT_MAP_ROWS } from '@/spire/engine/mapGen';
import { loadSpireMeta } from '@/spire/save';
import {
  evaluateFreePlayWardrobeUnlocks,
  evaluateSpireWardrobeUnlocks,
  type WardrobeAssetKey,
} from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import PrismMode from '@/prism/components/PrismMode';
import { resetPrismStorage } from '@/prism/save';
import type { StarterDeckId } from '@/prism/types';
import type { CharacterName } from '@/types';
import { band } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { COLORS } from '@/utils/colors';
import { MS } from '@/utils/motion';
import {
  FreePlayDifficultyStorage,
  FreePlayRecordsStorage,
  LabsStorage,
} from '@/utils/freePlayStorage';
import Icon from '@/components/Icon';
import { INK } from '@/adventure/components/ui';
import { fetchSocialReplay, pairSocialFriend } from '@/social/client';
import { applyCopiedBuild } from '@/social/copyBuild';
import { buildHighlightReelFromSocialReplay, type HighlightReelPlan } from '@/social/highlightReel';
import { isOnDeviceVideoCaptureSupported } from '@/social/videoCapture';
import HighlightReelModal from '@/social/components/HighlightReelModal';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import SpectatorReplayModal from '@/social/components/SpectatorReplayModal';
import SharedReplayLandingModal from '@/social/components/SharedReplayLandingModal';
import {
  adventureLeaderboardScope,
  type PaceTracePoint,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
  type SocialReplayResponse,
} from '@/social/protocol';
import MainMenu from './MainMenu';
import FreePlayMode from './FreePlayMode';
import { SettingsSheet } from './SettingsSheet';
import { useScreenTransition, type ScreenDirection } from './ScreenTransition';

export interface ActiveChallengeRival {
  replayId: string;
  displayName: string;
  paceTrace: readonly PaceTracePoint[];
}

interface GameProps {
  autoPlayer?: boolean;
  /** Enables experimental Labs entries (e.g. Prism Deck on Main Menu) */
  labsEnabled?: boolean;
  /** Optional deep-link mode (`?mode=summit|adventure|freeplay|prism&seed=...&daily=YYYY-MM-DD`) */
  initialMode?: 'prism' | 'summit' | 'adventure' | 'freeplay';
  initialSeed?: string;
  initialNumericSeed?: number;
  initialDaily?: boolean;
  initialDailyDate?: string;
  initialDeckId?: StarterDeckId;
  initialLevelId?: string;
  initialFighter?: CharacterName;
  initialAscension?: number;
  initialCoopCode?: string;
  initialCoopServer?: string;
  /** Optional 1-tap Mutual Friend Invite Code (`?friend=FOX942`) */
  initialFriendCode?: string;
  /** Optional Shared Replay / Challenge short ID (`?replay=K7M2P9X`) */
  initialReplayId?: string;
}

type AppPhase = 'main_menu' | 'adventure' | 'spire' | 'prism' | 'free_play';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const initialPhaseFor = (mode?: GameProps['initialMode']): AppPhase => {
  switch (mode) {
    case 'prism':
      return 'prism';
    case 'summit':
      return 'spire';
    case 'adventure':
      return 'adventure';
    case 'freeplay':
      return 'free_play';
    default:
      return 'main_menu';
  }
};

/**
 * Lean top-level app router between MainMenu, Adventure Mode, Starfall Summit,
 * Free Play, Labs-gated Prism Deck, and global Social Leaderboards / Spectator Replay.
 */
const Game: React.FC<GameProps> = ({
  autoPlayer = false,
  labsEnabled = false,
  initialMode,
  initialSeed,
  initialNumericSeed,
  initialDaily,
  initialDailyDate,
  initialDeckId,
  initialLevelId,
  initialFighter,
  initialAscension,
  initialCoopCode,
  initialCoopServer,
  initialFriendCode,
  initialReplayId,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const handledCoopDeepLinkRef = useRef<string | undefined>(initialCoopCode);
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [resetRevision, setResetRevision] = useState(0);
  const [socialToast, setSocialToast] = useState<string | null>(null);
  const [leaderboardState, setLeaderboardState] = useState<{
    visible: boolean;
    scope?: string;
    view?: SocialAudience;
    metric?: SocialMetric;
    lockScope?: boolean;
  }>({ visible: false });
  const [spectatorReplay, setSpectatorReplay] = useState<SocialReplayResponse | null>(null);
  const [highlightReelPlan, setHighlightReelPlan] = useState<HighlightReelPlan | null>(null);
  const [highlightReelAutoRecord, setHighlightReelAutoRecord] = useState(false);
  const [sharedReplayLanding, setSharedReplayLanding] = useState<SocialReplayResponse | null>(null);
  const [adventureSaveSnapshot, setAdventureSaveSnapshot] = useState<AdventureSave | null>(() => {
    try {
      return loadAdventureSave();
    } catch {
      return null;
    }
  });

  const [prismLaunchParams, setPrismLaunchParams] = useState<{
    seed?: string;
    daily?: boolean;
    dailyDate?: string;
    deckId?: StarterDeckId;
  } | null>(() =>
    initialMode === 'prism'
      ? { seed: initialSeed, daily: initialDaily, dailyDate: initialDailyDate, deckId: initialDeckId }
      : null
  );
  const [summitLaunchParams, setSummitLaunchParams] = useState<{
    seed?: number;
    daily?: boolean;
    dailyDate?: string;
    fighter?: CharacterName;
    ascension?: number;
    coopCode?: string;
    coopServer?: string;
    challengeRival?: ActiveChallengeRival | null;
  } | null>(() =>
    initialMode === 'summit' || initialCoopCode
      ? {
          seed: initialNumericSeed,
          daily: initialDaily,
          dailyDate: initialDailyDate,
          fighter: initialFighter,
          ascension: initialAscension,
          coopCode: initialCoopCode,
          coopServer: initialCoopServer,
        }
      : null
  );
  const [adventureLaunchParams, setAdventureLaunchParams] = useState<{
    levelId?: string;
    seed?: number;
    challengeRival?: ActiveChallengeRival | null;
  } | null>(() =>
    initialMode === 'adventure' && initialLevelId
      ? { levelId: initialLevelId, seed: initialNumericSeed }
      : null
  );
  const [freePlayLaunchParams, setFreePlayLaunchParams] = useState<{
    daily?: boolean;
    dailyDate?: string;
  } | null>(() =>
    initialMode === 'freeplay' && initialDaily
      ? { daily: true, dailyDate: initialDailyDate }
      : null
  );
  const [phase, setPhase] = useState<AppPhase>(() =>
    initialPhaseFor(initialMode ?? (initialCoopCode ? 'summit' : undefined))
  );
  // Crisp vertical route transition (0px horizontal viewport drift even under heavy CI CPU throttling)
  const transition = useScreenTransition({ enterOnMount: false, axis: 'y', durationMs: MS.quick });

  const showToast = useCallback((msg: string) => {
    setSocialToast(msg);
  }, []);

  // Auto-dismiss social toast after 4.5s
  useEffect(() => {
    if (!socialToast) return;
    const t = setTimeout(() => setSocialToast(null), 4500);
    return () => clearTimeout(t);
  }, [socialToast]);

  // Quietly sync all previously earned wardrobe assets from Adventure, Starfall Summit, and Free Play saves on startup
  useEffect(() => {
    try {
      const earned: WardrobeAssetKey[] = [];
      const adv = loadAdventureSave();
      if (adv.unlockedCosmetics && adv.unlockedCosmetics.length > 0) {
        earned.push(...adv.unlockedCosmetics);
      }
      const spireMeta = loadSpireMeta();
      earned.push(
        ...evaluateSpireWardrobeUnlocks({
          clearedAct1Boss: spireMeta.victories > 0 || spireMeta.bestFloor >= SUMMIT_MAP_ROWS,
          wonClimb: spireMeta.victories > 0,
          highestAscensionCleared: spireMeta.highestAscensionCleared,
          completedDaily: (spireMeta.completedDailyDates?.length ?? 0) > 0,
        })
      );
      const fp = FreePlayRecordsStorage.load();
      const maxDailySets = Object.values(fp.dailyHistory).reduce(
        (m, entry) => Math.max(m, entry.bestSets),
        0
      );
      earned.push(
        ...evaluateFreePlayWardrobeUnlocks({
          setsMatched: Math.max(fp.zen.totalSets, maxDailySets),
          completedDaily: Object.keys(fp.dailyHistory).length > 0,
        })
      );
      if (earned.length > 0) {
        WardrobeStorage.unlockAssets(earned, { silent: true });
      }
    } catch {
      // Ignore storage failures on startup reconciliation
    }
  }, [resetRevision]);

  // Handle warm `nshapes://?coop=ABCD` deep links when the app is already open
  useEffect(() => {
    if (!initialCoopCode || handledCoopDeepLinkRef.current === initialCoopCode) return;
    handledCoopDeepLinkRef.current = initialCoopCode;
    setSummitLaunchParams({
      seed: initialNumericSeed,
      daily: initialDaily,
      dailyDate: initialDailyDate,
      fighter: initialFighter,
      ascension: initialAscension,
      coopCode: initialCoopCode,
      coopServer: initialCoopServer,
    });
    setPhase('spire');
  }, [
    initialCoopCode,
    initialCoopServer,
    initialNumericSeed,
    initialDaily,
    initialDailyDate,
    initialFighter,
    initialAscension,
  ]);

  // Handle `?friend=<CODE>` 1-tap Mutual Friend Invite on startup
  useEffect(() => {
    if (!initialFriendCode) return;
    let cancelled = false;
    (async () => {
      const save = loadAdventureSave();
      const res = await pairSocialFriend(initialFriendCode, save.selectedFighter, {
        serverBaseUrl: initialCoopServer,
      });
      if (cancelled) return;
      if (res.ok) {
        showToast(
          res.data.alreadyFriends
            ? `You and ${res.data.friend.displayName} are already friends!`
            : `You and ${res.data.friend.displayName} are now friends!`,
        );
      } else {
        showToast(res.error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialFriendCode, initialCoopServer, showToast]);

  // Handle `?replay=<ID>` Shared Replay / Challenge landing card on startup
  useEffect(() => {
    if (!initialReplayId) return;
    let cancelled = false;
    (async () => {
      const res = await fetchSocialReplay(initialReplayId, {
        serverBaseUrl: initialCoopServer,
      });
      if (cancelled) return;
      if (res.ok) {
        setSharedReplayLanding(res.data);
      } else {
        showToast(`Could not load replay #${initialReplayId}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialReplayId, initialCoopServer, showToast]);

  const goPhase = useCallback(
    (next: AppPhase, direction: ScreenDirection, beforeSwap?: () => void) => {
      // Pre-fill native Web Audio lookahead before heavy route transitions (e.g. MainMenu → AdventureMap)
      // so even 2.5–3.0 s Low Power Mode mounts stay 100% glitch-free on the hardware audio thread.
      if (typeof band?.cushion === 'function') band.cushion(3.2);
      transition.go(() => {
        if (typeof band?.cushion === 'function') band.cushion(3.2);
        beforeSwap?.();
        setPhase(next);
      }, direction);
    },
    [transition]
  );

  const openLeaderboard = useCallback(
    (
      scope?: string,
      view: SocialAudience = 'friends',
      metric: SocialMetric = 'dpm',
      options?: { lockScope?: boolean },
    ) => {
      try {
        setAdventureSaveSnapshot(loadAdventureSave());
      } catch {
        // ignore
      }
      setLeaderboardState({
        visible: true,
        scope,
        view,
        metric,
        lockScope: Boolean(options?.lockScope),
      });
    },
    [],
  );

  const handleWatchReplayId = useCallback(
    async (replayId: string) => {
      const res = await fetchSocialReplay(replayId, { serverBaseUrl: initialCoopServer });
      if (res.ok) {
        setLeaderboardState(s => ({ ...s, visible: false }));
        setSpectatorReplay(res.data);
      } else {
        showToast(res.error);
      }
    },
    [initialCoopServer, showToast],
  );

  const handleLaunchChallenge = useCallback(
    (target: {
      replayId: string;
      displayName: string;
      mode: 'adventure' | 'summit';
      scope: string;
      seed: number;
      fighter: string;
      paceTrace: readonly PaceTracePoint[];
      build: { levelId?: string; dailyDate?: string; ascension?: number };
    }) => {
      setLeaderboardState(s => ({ ...s, visible: false }));
      setSharedReplayLanding(null);
      setSpectatorReplay(null);
      const challengeRival: ActiveChallengeRival = {
        replayId: target.replayId,
        displayName: target.displayName,
        paceTrace: target.paceTrace,
      };
      if (target.mode === 'summit') {
        goPhase('spire', 1, () => {
          setSummitLaunchParams({
            seed: target.seed,
            daily: Boolean(target.build.dailyDate),
            dailyDate: target.build.dailyDate,
            fighter: target.fighter as CharacterName,
            ascension: target.build.ascension ?? 0,
            coopServer: initialCoopServer,
            challengeRival,
          });
        });
      } else {
        const levelId = target.build.levelId ?? target.scope.replace(/^adventure:/, '');
        goPhase('adventure', 1, () => {
          setAdventureLaunchParams({
            levelId,
            seed: target.seed,
            challengeRival,
          });
        });
      }
    },
    [goPhase, initialCoopServer],
  );

  const handleApplyCopiedBuild = useCallback(
    (nextSave: AdventureSave, summary: string) => {
      writeAdventureSave(nextSave);
      setAdventureSaveSnapshot(nextSave);
      setResetRevision(r => r + 1);
      showToast(summary);
    },
    [showToast],
  );

  const handleCopyBuildFromReplay = useCallback(
    (replay: SocialReplayResponse) => {
      const current = loadAdventureSave();
      const res = applyCopiedBuild(current, replay.build);
      handleApplyCopiedBuild(res.save, res.summary);
    },
    [handleApplyCopiedBuild],
  );

  // Android hardware back button handling for Main Menu / global modals (sub-modes own their own back stack)
  useAndroidBackHandler(
    () => {
      if (highlightReelPlan) {
        setHighlightReelPlan(null);
        return true;
      }
      if (spectatorReplay) {
        setSpectatorReplay(null);
        return true;
      }
      if (sharedReplayLanding) {
        setSharedReplayLanding(null);
        return true;
      }
      if (leaderboardState.visible) {
        setLeaderboardState(s => ({ ...s, visible: false }));
        return true;
      }
      if (showOptionsModal) {
        setShowOptionsModal(false);
        return true;
      }
      return false;
    },
    phase === 'main_menu' ||
      leaderboardState.visible ||
      Boolean(spectatorReplay) ||
      Boolean(sharedReplayLanding) ||
      Boolean(highlightReelPlan)
  );

  const exitToMenu = useCallback((clearParams?: () => void) => {
    goPhase('main_menu', -1, clearParams);
  }, [goPhase]);

  const handleResetGame = useCallback(() => {
    resetPrismStorage();
    FreePlayDifficultyStorage.clear();
    FreePlayRecordsStorage.clear();
    LabsStorage.clear();
    setResetRevision(r => r + 1);
  }, []);

  const renderPhase = () => {
    switch (phase) {
      case 'main_menu':
        return (
          <>
            <MainMenu
              key={`menu-${resetRevision}`}
              onSelectAdventure={() => {
                goPhase('adventure', 1, () => setAdventureLaunchParams(null));
              }}
              onSelectSpire={() => {
                goPhase('spire', 1, () => setSummitLaunchParams(null));
              }}
              onSelectPrism={() => {
                goPhase('prism', 1, () => setPrismLaunchParams(null));
              }}
              showPrismLabs={labsEnabled}
              onSelectFreeplay={() => {
                goPhase('free_play', 1, () => setFreePlayLaunchParams(null));
              }}
              onSelectOptions={() => setShowOptionsModal(true)}
              onSelectLeaderboard={() => openLeaderboard(adventureLeaderboardScope('1-1'), 'friends', 'dpm', { lockScope: false })}
            />
            <SettingsSheet
              visible={showOptionsModal}
              onClose={() => setShowOptionsModal(false)}
              onResetGame={handleResetGame}
            />
          </>
        );

      case 'adventure':
        return (
          <AdventureMode
            key={`adv-${resetRevision}-${adventureLaunchParams?.levelId ?? ''}-${adventureLaunchParams?.seed ?? ''}-${adventureLaunchParams?.challengeRival?.replayId ?? ''}`}
            hostTransition
            onExit={() => {
              exitToMenu(() => setAdventureLaunchParams(null));
            }}
            onOpenSummit={() => {
              goPhase('spire', 1, () => setSummitLaunchParams(null));
            }}
            autoPlayer={autoPlayer}
            devLevelId={adventureLaunchParams?.levelId}
            devSeed={adventureLaunchParams?.seed}
            challengeRival={adventureLaunchParams?.challengeRival}
            socialServerBaseUrl={initialCoopServer}
            onOpenLeaderboard={(scope, view, metric, options) =>
              openLeaderboard(scope, view ?? 'friends', metric ?? 'dpm', options)
            }
            onWatchReplayId={handleWatchReplayId}
            onChallengeEntry={handleLaunchChallenge}
          />
        );

      case 'spire':
        return (
          <SpireMode
            key={`spire-${resetRevision}-${summitLaunchParams?.seed ?? ''}-${summitLaunchParams?.daily ? '1' : '0'}-${summitLaunchParams?.coopCode ?? ''}-${summitLaunchParams?.challengeRival?.replayId ?? ''}`}
            onExit={() => {
              exitToMenu(() => setSummitLaunchParams(null));
            }}
            autoPlayer={autoPlayer}
            initialSeed={summitLaunchParams?.seed}
            initialDaily={summitLaunchParams?.daily}
            initialDailyDate={summitLaunchParams?.dailyDate}
            initialFighter={summitLaunchParams?.fighter}
            initialAscension={summitLaunchParams?.ascension}
            initialCoopCode={summitLaunchParams?.coopCode}
            initialCoopServer={summitLaunchParams?.coopServer ?? initialCoopServer}
            challengeRival={summitLaunchParams?.challengeRival}
            onOpenLeaderboard={(scope, view, metric, options) =>
              openLeaderboard(scope, view ?? 'friends', metric ?? 'dpm', options)
            }
            onWatchReplayId={handleWatchReplayId}
            onChallengeEntry={handleLaunchChallenge}
          />
        );

      case 'prism':
        return (
          <PrismMode
            key={`prism-${resetRevision}-${prismLaunchParams?.seed ?? ''}-${prismLaunchParams?.daily ? '1' : '0'}`}
            onExit={() => {
              exitToMenu(() => setPrismLaunchParams(null));
            }}
            initialSeed={prismLaunchParams?.seed}
            initialDaily={prismLaunchParams?.daily}
            initialDailyDate={prismLaunchParams?.dailyDate}
            initialDeckId={prismLaunchParams?.deckId}
          />
        );

      case 'free_play':
        return (
          <FreePlayMode
            key={`freeplay-${resetRevision}-${freePlayLaunchParams?.daily ? freePlayLaunchParams.dailyDate ?? '1' : '0'}`}
            onExit={() => {
              exitToMenu(() => setFreePlayLaunchParams(null));
            }}
            autoPlayer={autoPlayer}
            initialSubMode={freePlayLaunchParams?.daily ? 'daily' : undefined}
            initialDailyDate={freePlayLaunchParams?.dailyDate}
          />
        );
    }
  };

  return (
    <View style={styles.root}>
      <Animated.View
        style={[styles.screen, transition.style]}
        pointerEvents={transition.leaving ? 'none' : 'auto'}
      >
        {renderPhase()}
      </Animated.View>

      {/* Non-blocking Social Toast (friend pairing, copy build, share status) */}
      {socialToast && (
        <View style={[styles.toastWrap, { top: Math.max(12, insets.top + 8) }]} pointerEvents="box-none">
          <TouchableOpacity
            testID="social-toast"
            style={styles.toast}
            onPress={() => setSocialToast(null)}
            activeOpacity={0.9}
          >
            <Icon name="lorc/trophy" size={16} color={INK} />
            <Text style={styles.toastText} numberOfLines={2}>
              {socialToast}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Global & Friends Leaderboard Modal */}
      <LeaderboardModal
        visible={leaderboardState.visible}
        initialScope={leaderboardState.scope}
        initialView={leaderboardState.view}
        initialMetric={leaderboardState.metric}
        scopeLocked={leaderboardState.lockScope}
        adventureSave={adventureSaveSnapshot}
        serverBaseUrl={initialCoopServer}
        onApplyCopiedSave={(nextSave, res) => handleApplyCopiedBuild(nextSave, res.summary)}
        onWatchReplay={replay => {
          setLeaderboardState(s => ({ ...s, visible: false }));
          setSpectatorReplay(replay);
        }}
        onChallengeEntry={(entry: SocialLeaderboardEntry) => handleLaunchChallenge(entry)}
        onClose={() => setLeaderboardState(s => ({ ...s, visible: false }))}
      />

      {/* Live Visual Spectator Replay Modal */}
      <SpectatorReplayModal
        visible={Boolean(spectatorReplay)}
        replay={spectatorReplay}
        onCopyBuild={handleCopyBuildFromReplay}
        onChallenge={replay => handleLaunchChallenge(replay)}
        onSaveVideo={({ replay }) => {
          const plan = buildHighlightReelFromSocialReplay(replay);
          setSpectatorReplay(null);
          setHighlightReelAutoRecord(isOnDeviceVideoCaptureSupported());
          setHighlightReelPlan(plan);
        }}
        onClose={() => setSpectatorReplay(null)}
      />

      {/* Unified Real-React Highlight Reel Player & Video Recorder */}
      {highlightReelPlan && (
        <HighlightReelModal
          visible
          plan={highlightReelPlan}
          autoRecord={highlightReelAutoRecord}
          onVideoExported={out => showToast(out.message)}
          onClose={() => setHighlightReelPlan(null)}
        />
      )}

      {/* Shared Replay Deep-Link Landing Card (`?replay=K7M2P9X`) */}
      <SharedReplayLandingModal
        visible={Boolean(sharedReplayLanding)}
        replay={sharedReplayLanding}
        onWatch={replay => {
          setSharedReplayLanding(null);
          setSpectatorReplay(replay);
        }}
        onChallenge={replay => handleLaunchChallenge(replay)}
        onCopyBuild={handleCopyBuildFromReplay}
        onClose={() => setSharedReplayLanding(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBeige, overflow: 'hidden' },
  screen: { flex: 1 },
  toastWrap: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    maxWidth: 420,
  },
  toastText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
});

export default Game;
