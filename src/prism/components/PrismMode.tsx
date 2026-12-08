/**
 * Prism Deck — Root Mode Controller.
 *
 * Manages:
 * - First-visit 45s interactive tutorial (auto-shown once, replayable from Setup)
 * - Setup / Daily Challenge hub & URL-shared seed/daily pre-population
 * - Phase routing: blind_select ⇄ playing ⇄ shop ⇄ victory (→ Endless!) / defeat
 * - MMKV persistence, single-fire career meta recording, and quota-safe warning banner
 * - Decoupled Music/SFX/Colorblind/Blueprint settings and safe Pause Modal
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { band, music, setMusicEnabled, setSfxOverride } from '@/audio';
import { setAudioEnabled } from '@/utils/sounds';
import { ColorblindStorage, MusicStorage, SoundStorage, storage } from '@/utils/storage';
import { loadAdventureSave } from '@/adventure/save';
import { totalStars } from '@/adventure/progress';
import { loadSpireMeta } from '@/spire/save';
import { SpotlightStorage, useSpotlightOptional } from '@/spotlight';
import {
  PRISM_TUTORIAL_KEY,
  STARTER_DECK_BY_ID,
  buyShopCharm,
  buySpell,
  buyStarChart,
  buyVoucher,
  cashOutToShop,
  clearPrismStorageError,
  continueEndless,
  createRun,
  getPrismStorageError,
  getTodayDateString,
  leaveShop,
  loadPrismMeta,
  loadPrismRun,
  normalizeSeed,
  recordPrismRunEnd,
  reorderCharm,
  rerollShop,
  selectBlind,
  sellCharm,
  skipBlind,
  writePrismRun,
} from '@/prism';
import type { PrismMeta, PrismRun, StarterDeckId } from '@/prism';
import PrismBlindSelect from './PrismBlindSelect';
import PrismCashOutOverlay from './PrismCashOutOverlay';
import PrismPlayScreen from './PrismPlayScreen';
import PrismResults from './PrismResults';
import PrismSetup from './PrismSetup';
import PrismShop from './PrismShop';
import PrismTutorial from './PrismTutorial';
import { PRISM_THEME, playPrismSfx } from './prismTheme';

export interface PrismModeProps {
  onExit: () => void;
  initialSeed?: string;
  initialDaily?: boolean;
  initialDailyDate?: string;
  initialDeckId?: StarterDeckId;
}

const BLUEPRINT_KEY = 'prism_v1_blueprint_assist';

const readTutorialCompleted = (meta: PrismMeta): boolean => {
  if (meta.totalRuns > 0) return true;
  try {
    return storage.getBoolean(PRISM_TUTORIAL_KEY) === true;
  } catch {
    return false;
  }
};

const writeTutorialCompleted = (): void => {
  try {
    storage.set(PRISM_TUTORIAL_KEY, true);
  } catch {
    // ignore storage errors
  }
};

const isGuidedTipsDisabled = (): boolean => {
  try {
    return typeof SpotlightStorage?.isDisabled === 'function' ? SpotlightStorage.isDisabled() : false;
  } catch {
    return false;
  }
};

const isVeteranNShapesPlayer = (): boolean => {
  try {
    if (totalStars(loadAdventureSave()) > 0) return true;
  } catch {
    // ignore storage errors
  }
  try {
    if (loadSpireMeta().totalRuns > 0) return true;
  } catch {
    // ignore storage errors
  }
  return false;
};

const readBlueprintAssist = (): boolean => {
  try {
    return storage.getBoolean(BLUEPRINT_KEY) ?? true;
  } catch {
    return true;
  }
};

const writeBlueprintAssist = (enabled: boolean): void => {
  try {
    storage.set(BLUEPRINT_KEY, enabled);
  } catch {
    // ignore storage errors
  }
};

const safeGetBool = (getter: (() => boolean) | undefined, fallback: boolean): boolean => {
  try {
    return typeof getter === 'function' ? getter() : fallback;
  } catch {
    return fallback;
  }
};

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const PrismMode: React.FC<PrismModeProps> = ({
  onExit,
  initialSeed,
  initialDaily,
  initialDailyDate,
  initialDeckId,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width, height } = useWindowDimensions();
  const isCompactPauseHeight = height < 520;
  const isCompactPauseWide = isCompactPauseHeight && width >= 460;
  const [meta, setMeta] = useState<PrismMeta>(() => loadPrismMeta());
  const [run, setRun] = useState<PrismRun | null>(() => loadPrismRun());

  const cleanInitialSeed = normalizeSeed(initialSeed);
  const hasUrlLaunch = Boolean(cleanInitialSeed || initialDaily || initialDailyDate);

  const hasInitialActiveRun = Boolean(
    run && run.phase !== 'victory' && run.phase !== 'defeat'
  );

  const [showTutorial, setShowTutorial] = useState<boolean>(
    () =>
      !hasUrlLaunch &&
      !hasInitialActiveRun &&
      !isGuidedTipsDisabled() &&
      !readTutorialCompleted(meta) &&
      !isVeteranNShapesPlayer()
  );
  const [inSetup, setInSetup] = useState<boolean>(true);
  const spotlight = useSpotlightOptional();
  const dismissSpotlight = spotlight?.dismissTransient;
  useEffect(() => {
    dismissSpotlight?.();
  }, [dismissSpotlight]);
  const [newlyUnlockedDecks, setNewlyUnlockedDecks] = useState<StarterDeckId[]>([]);
  const [storageWarning, setStorageWarning] = useState<string | null>(() => getPrismStorageError());

  // Settings (reactive with shared storage gateways)
  const [musicOn, setMusicOn] = useState<boolean>(() => safeGetBool(MusicStorage?.get, true));
  const [sfxOn, setSfxOn] = useState<boolean>(() => safeGetBool(SoundStorage?.get, true));
  const [colorblind, setColorblind] = useState<boolean>(() =>
    safeGetBool(ColorblindStorage?.get, false)
  );
  const [blueprintAssist, setBlueprintAssist] = useState<boolean>(readBlueprintAssist);

  // Pause modal state
  const [pauseOpen, setPauseOpen] = useState(false);
  useKeepAwake(!inSetup && !pauseOpen, 'nshapes-prism');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Guard so `recordPrismRunEnd` fires at most once per run outcome (prevents double-counting on re-renders)
  const recordedEndKeysRef = useRef<Set<string>>(new Set());

  const syncStorageWarning = useCallback(() => {
    const err = getPrismStorageError();
    setStorageWarning(err);
  }, []);

  useAndroidBackHandler(() => {
    if (pauseOpen) {
      setPauseOpen(false);
      return true;
    }
    if (showTutorial) {
      writeTutorialCompleted();
      setShowTutorial(false);
      return true;
    }
    if (inSetup) {
      onExit();
      return true;
    }
    if (!run || run.phase === 'victory' || run.phase === 'defeat') {
      setInSetup(true);
      return true;
    }
    setPauseOpen(true);
    return true;
  });

  // Subscribe to global sound/music/colorblind stores
  useEffect(() => {
    const unsubMusic =
      typeof MusicStorage?.subscribe === 'function'
        ? MusicStorage.subscribe(v => setMusicOn(v))
        : undefined;
    const unsubSfx =
      typeof SoundStorage?.subscribe === 'function'
        ? SoundStorage.subscribe(v => setSfxOn(v))
        : undefined;
    const unsubCb =
      typeof ColorblindStorage?.subscribe === 'function'
        ? ColorblindStorage.subscribe(v => setColorblind(v))
        : undefined;
    return () => {
      unsubMusic?.();
      unsubSfx?.();
      unsubCb?.();
    };
  }, []);

  useEffect(() => {
    setMusicEnabled(musicOn);
  }, [musicOn]);

  useEffect(() => {
    setSfxOverride(sfxOn);
    if (typeof setAudioEnabled === 'function') {
      setAudioEnabled(sfxOn);
    }
  }, [sfxOn]);

  // Play calm tabletop theme while inside Prism Deck; hand off smoothly on unmount
  useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') band.playScreenMusic('map');
    else music.play('map');
    return () => {
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
      setSfxOverride(null);
      band?.cushion?.(2.2);
      band?.releaseScreenMusic?.('map', 350);
    };
  }, []);

  const audioState: 'all' | 'sfx' | 'music' | 'muted' =
    musicOn && sfxOn ? 'all' : sfxOn ? 'sfx' : musicOn ? 'music' : 'muted';

  const handleToggleMusic = useCallback(() => {
    const next = !musicOn;
    setMusicOn(next);
    if (typeof MusicStorage?.set === 'function') MusicStorage.set(next);
    playPrismSfx('click');
  }, [musicOn]);

  const handleToggleSfx = useCallback(() => {
    const next = !sfxOn;
    if (typeof MusicStorage?.hasValue === 'function' && !MusicStorage.hasValue()) {
      MusicStorage.set(musicOn);
    }
    setSfxOn(next);
    if (typeof SoundStorage?.set === 'function') SoundStorage.set(next);
    if (typeof setAudioEnabled === 'function') setAudioEnabled(next);
    setSfxOverride(next);
    if (next) {
      playPrismSfx('click');
    }
  }, [musicOn, sfxOn]);

  const handleCycleAudio = useCallback(() => {
    // Cycle: all -> sfx -> muted -> all (and music-only -> muted)
    const nextMusic = audioState === 'muted';
    const nextSfx = audioState === 'all' || audioState === 'muted';
    setMusicOn(nextMusic);
    setSfxOn(nextSfx);
    if (typeof MusicStorage?.set === 'function') MusicStorage.set(nextMusic);
    if (typeof SoundStorage?.set === 'function') SoundStorage.set(nextSfx);
    if (typeof setAudioEnabled === 'function') setAudioEnabled(nextSfx);
    setSfxOverride(nextSfx);
    if (nextSfx) {
      playPrismSfx('click');
    }
  }, [audioState]);

  const handleToggleColorblind = useCallback(() => {
    const next = !colorblind;
    setColorblind(next);
    if (typeof ColorblindStorage?.set === 'function') ColorblindStorage.set(next);
    playPrismSfx('click');
  }, [colorblind]);

  const handleToggleBlueprint = useCallback(() => {
    setBlueprintAssist(prev => {
      const next = !prev;
      writeBlueprintAssist(next);
      return next;
    });
    playPrismSfx('click');
  }, []);

  const commitRun = useCallback(
    (next: PrismRun) => {
      setRun(next);
      let recordedErr: string | null = null;

      if (next.phase === 'victory' || next.phase === 'defeat') {
        const recordKey = `${next.runId}:${next.phase}:${next.isEndless ? 'endless' : 'main'}`;
        if (!recordedEndKeysRef.current.has(recordKey)) {
          recordedEndKeysRef.current.add(recordKey);
          const currentMeta = loadPrismMeta();
          const prevUnlocked = new Set(currentMeta.unlockedDecks);
          const updatedMeta = recordPrismRunEnd(
            next,
            next.phase === 'victory' ? true : undefined
          );
          recordedErr = getPrismStorageError();
          const freshUnlocks = updatedMeta.unlockedDecks.filter(id => !prevUnlocked.has(id));
          setMeta(updatedMeta);
          setNewlyUnlockedDecks(freshUnlocks);
          playPrismSfx(next.phase === 'victory' ? 'win' : 'lose');
        }
        if (next.phase === 'defeat') {
          writePrismRun(null);
        } else {
          writePrismRun(next);
        }
      } else {
        writePrismRun(next);
      }

      const finalErr = recordedErr ?? getPrismStorageError();
      if (finalErr) {
        setStorageWarning(finalErr);
      } else {
        syncStorageWarning();
      }
    },
    [syncStorageWarning]
  );

  const handleStartStandard = useCallback(
    ({ deckId, seed }: { deckId: StarterDeckId; seed: string }) => {
      const fresh = createRun({
        deckId,
        seed: seed || undefined,
      });
      setNewlyUnlockedDecks([]);
      setInSetup(false);
      setPauseOpen(false);
      commitRun(fresh);
    },
    [commitRun]
  );

  const handleStartDaily = useCallback(
    (dailyDate: string) => {
      const fresh = createRun({
        isDaily: true,
        dailyDate: dailyDate || getTodayDateString(),
        deckId: 'classic_prism',
      });
      setNewlyUnlockedDecks([]);
      setInSetup(false);
      setPauseOpen(false);
      commitRun(fresh);
    },
    [commitRun]
  );

  const handleResumeRun = useCallback(() => {
    if (run && run.phase !== 'victory' && run.phase !== 'defeat') {
      setInSetup(false);
    }
  }, [run]);

  const handleAbandonRun = useCallback(() => {
    writePrismRun(null);
    setRun(null);
    setNewlyUnlockedDecks([]);
    syncStorageWarning();
  }, [syncStorageWarning]);

  const handleReplaySameSeed = useCallback(() => {
    if (!run) return;
    const fresh = createRun(
      run.isDaily && run.dailyDate
        ? { isDaily: true, dailyDate: run.dailyDate, deckId: run.deckId }
        : { seed: run.seed, deckId: run.deckId }
    );
    setNewlyUnlockedDecks([]);
    setPauseOpen(false);
    setConfirmRestart(false);
    setInSetup(false);
    commitRun(fresh);
  }, [run, commitRun]);

  const handleContinueEndless = useCallback(() => {
    if (!run || run.phase !== 'victory') return;
    setNewlyUnlockedDecks([]);
    commitRun(continueEndless(run));
  }, [run, commitRun]);

  const handleExitToMenu = useCallback(() => {
    if (run && (run.phase === 'victory' || run.phase === 'defeat')) {
      writePrismRun(null);
    } else if (run) {
      writePrismRun(run);
    }
    setPauseOpen(false);
    band?.cushion?.(2.2);
    band?.releaseScreenMusic?.('map', 350);
    onExit();
  }, [run, onExit]);

  const handleSaveAndReturnToSetup = useCallback(() => {
    if (run && (run.phase === 'victory' || run.phase === 'defeat')) {
      writePrismRun(null);
      setRun(null);
    } else if (run) {
      writePrismRun(run);
    }
    setPauseOpen(false);
    setConfirmRestart(false);
    setInSetup(true);
    syncStorageWarning();
  }, [run, syncStorageWarning]);

  const handleCompleteTutorial = useCallback(() => {
    writeTutorialCompleted();
    setShowTutorial(false);
  }, []);

  const handleDismissWarning = useCallback(() => {
    clearPrismStorageError();
    setStorageWarning(null);
  }, []);

  const handleFirstRestartTap = () => {
    playPrismSfx('click');
    setConfirmRestart(true);
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = setTimeout(() => setConfirmRestart(false), 4500);
  };

  // Shared link banner message for Setup
  const sharedBannerText =
    initialDaily || initialDailyDate
      ? `Opened Daily Challenge link${initialDailyDate ? ` (${initialDailyDate})` : ''} — ready to play!`
      : cleanInitialSeed
        ? `Loaded shared Seed "${cleanInitialSeed}" — pick a deck and hit Start Run!`
        : null;

  const safeWrapStyle = {
    flex: 1,
    paddingTop: insets.top,
    paddingBottom: insets.bottom,
    paddingLeft: insets.left,
    paddingRight: insets.right,
    backgroundColor: PRISM_THEME.feltBg,
  } as const;

  // ── 1. 45-Second Interactive Cold Open Tutorial ────────────────────────────
  if (showTutorial) {
    return (
      <View style={safeWrapStyle}>
        <PrismTutorial onComplete={handleCompleteTutorial} />
      </View>
    );
  }

  // ── 2. Setup / Daily Hub ───────────────────────────────────────────────────
  if (inSetup || !run) {
    return (
      <View style={safeWrapStyle}>
        <PrismSetup
          meta={meta}
          activeRun={run}
          initialTab={initialDaily || initialDailyDate ? 'daily' : 'standard'}
          initialSeed={cleanInitialSeed}
          initialDeckId={initialDeckId}
          initialDailyDate={initialDailyDate}
          sharedBannerText={sharedBannerText}
          storageWarning={storageWarning}
          onDismissStorageWarning={handleDismissWarning}
          onStartStandard={handleStartStandard}
          onStartDaily={handleStartDaily}
          onResumeRun={handleResumeRun}
          onAbandonRun={handleAbandonRun}
          onOpenTutorial={() => setShowTutorial(true)}
          onBackupRestored={(restoredMeta, restoredRun) => {
            setMeta(restoredMeta);
            setRun(restoredRun);
            syncStorageWarning();
          }}
          onExit={handleExitToMenu}
        />
      </View>
    );
  }

  // ── 3. Victory / Defeat / Endless Summary ──────────────────────────────────
  if (run.phase === 'victory' || run.phase === 'defeat') {
    return (
      <View style={safeWrapStyle}>
        <PrismResults
          run={run}
          newlyUnlockedDecks={newlyUnlockedDecks}
          storageWarning={storageWarning}
          onDismissStorageWarning={handleDismissWarning}
          onContinueEndless={run.phase === 'victory' ? handleContinueEndless : undefined}
          onReplaySeed={handleReplaySameSeed}
          onNewRun={handleSaveAndReturnToSetup}
          onMainMenu={handleExitToMenu}
        />
      </View>
    );
  }

  // ── 4. Active Run Phases (Blind Select / Playing / Shop) + Pause Modal ─────
  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {storageWarning && (
        <View style={styles.floatingWarning}>
          <Icon name="lorc/laser-warning" size={16} color={PRISM_THEME.gold} />
          <Text style={styles.floatingWarningText}>
            Storage unavailable ({storageWarning}). Progress may not persist on reload.
          </Text>
          <Pressable onPress={handleDismissWarning} style={styles.floatingWarningClose}>
            <Text style={styles.floatingWarningCloseText}>OK</Text>
          </Pressable>
        </View>
      )}

      {run.phase === 'blind_select' && (
        <PrismBlindSelect
          run={run}
          onPlayBlind={() => commitRun(selectBlind(run))}
          onSkipBlind={() => commitRun(skipBlind(run))}
          onReorderCharm={(from, to) => commitRun(reorderCharm(run, from, to))}
          onSellCharm={idx => commitRun(sellCharm(run, idx))}
          onOpenPause={() => setPauseOpen(true)}
        />
      )}

      {(run.phase === 'playing' || run.phase === 'cash_out') && (
        <PrismPlayScreen
          run={run}
          blueprintAssist={blueprintAssist}
          colorblind={colorblind}
          audioState={audioState}
          shortcutsDisabled={pauseOpen || run.phase === 'cash_out'}
          onToggleBlueprint={handleToggleBlueprint}
          onToggleColorblind={handleToggleColorblind}
          onCycleAudio={handleCycleAudio}
          onDispatch={commitRun}
          onOpenPauseMenu={() => setPauseOpen(true)}
          onClosePauseMenu={() => {
            setPauseOpen(false);
            setConfirmRestart(false);
          }}
        />
      )}

      {run.phase === 'cash_out' && (
        <PrismCashOutOverlay
          run={run}
          disabled={pauseOpen}
          onCashOut={() => commitRun(cashOutToShop(run))}
        />
      )}

      {run.phase === 'shop' && (
        <PrismShop
          run={run}
          onBuyCharm={idx => commitRun(buyShopCharm(run, idx))}
          onBuyStarChart={idx => commitRun(buyStarChart(run, idx))}
          onBuySpell={idx => commitRun(buySpell(run, idx))}
          onBuyVoucher={() => commitRun(buyVoucher(run))}
          onReroll={() => commitRun(rerollShop(run))}
          onReorderCharm={(from, to) => commitRun(reorderCharm(run, from, to))}
          onSellCharm={idx => commitRun(sellCharm(run, idx))}
          onLeaveShop={() => commitRun(leaveShop(run))}
          onOpenPause={() => setPauseOpen(true)}
        />
      )}

      {/* Safe Pause Modal (no accidental 1-tap forfeit) */}
      <MotionModal
        visible={pauseOpen}
        interactive={pauseOpen}
        transparent
        onRequestClose={() => {
          setPauseOpen(false);
          setConfirmRestart(false);
        }}
      >
        <View
          style={[
            styles.pauseBackdrop,
            {
              paddingTop: Math.max(isCompactPauseHeight ? 10 : 16, insets.top + 8),
              paddingBottom: Math.max(isCompactPauseHeight ? 10 : 16, insets.bottom + 8),
              paddingLeft: Math.max(14, insets.left + 12),
              paddingRight: Math.max(14, insets.right + 12),
            },
          ]}
        >
          <View
            style={[
              styles.pauseCard,
              isCompactPauseHeight && styles.pauseCardCompact,
              isCompactPauseWide && styles.pauseCardWide,
            ]}
            testID="prism-pause-modal"
          >
            <View style={styles.pauseHeader}>
              <View style={styles.pauseTitleRow}>
                <Icon name="lorc/crystal-shine" size={isCompactPauseHeight ? 18 : 20} color={PRISM_THEME.gold} />
                <Text style={[styles.pauseTitle, isCompactPauseHeight && styles.pauseTitleCompact]}>
                  PAUSED
                </Text>
              </View>
              <Text style={styles.pauseMeta} numberOfLines={2}>
                {run.isEndless ? `Endless Ante ${run.ante}` : `Ante ${run.ante}`} ·{' '}
                {STARTER_DECK_BY_ID[run.deckId]?.name ?? 'Prism'} · Seed {run.seed}
              </Text>
            </View>

            <ScrollView
              style={styles.pauseScroll}
              contentContainerStyle={[
                styles.pauseScrollContent,
                isCompactPauseHeight && styles.pauseScrollContentCompact,
              ]}
              showsVerticalScrollIndicator={false}
            >
              {/* Quick Preferences */}
              <View
                style={[
                  styles.togglesGrid,
                  isCompactPauseWide && styles.togglesGridWide,
                ]}
              >
                <Pressable
                  testID="prism-pause-music"
                  onPress={handleToggleMusic}
                  style={[
                    styles.toggleRow,
                    isCompactPauseHeight && styles.toggleRowCompact,
                    isCompactPauseWide && styles.toggleRowWide,
                    musicOn && styles.toggleRowOn,
                  ]}
                >
                  <Icon name="delapouite/harp" size={16} color={musicOn ? PRISM_THEME.gold : PRISM_THEME.textMuted} />
                  <Text style={styles.toggleLabel} numberOfLines={1}>Music</Text>
                  <Text style={[styles.toggleState, musicOn && styles.toggleStateOn]}>
                    {musicOn ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>

                <Pressable
                  testID="prism-pause-sfx"
                  onPress={handleToggleSfx}
                  style={[
                    styles.toggleRow,
                    isCompactPauseHeight && styles.toggleRowCompact,
                    isCompactPauseWide && styles.toggleRowWide,
                    sfxOn && styles.toggleRowOn,
                  ]}
                >
                  <Icon name="delapouite/sound-on" size={16} color={sfxOn ? PRISM_THEME.gold : PRISM_THEME.textMuted} />
                  <Text style={styles.toggleLabel} numberOfLines={1}>Sound FX</Text>
                  <Text style={[styles.toggleState, sfxOn && styles.toggleStateOn]}>
                    {sfxOn ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>

                <Pressable
                  testID="prism-pause-colorblind"
                  onPress={handleToggleColorblind}
                  style={[
                    styles.toggleRow,
                    isCompactPauseHeight && styles.toggleRowCompact,
                    isCompactPauseWide && styles.toggleRowWide,
                    colorblind && styles.toggleRowOn,
                  ]}
                >
                  <Icon name="lorc/third-eye" size={16} color={colorblind ? PRISM_THEME.gold : PRISM_THEME.textMuted} />
                  <Text style={styles.toggleLabel} numberOfLines={1}>Colorblind</Text>
                  <Text style={[styles.toggleState, colorblind && styles.toggleStateOn]}>
                    {colorblind ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>

                <Pressable
                  testID="prism-pause-blueprint"
                  onPress={handleToggleBlueprint}
                  style={[
                    styles.toggleRow,
                    isCompactPauseHeight && styles.toggleRowCompact,
                    isCompactPauseWide && styles.toggleRowWide,
                    blueprintAssist && styles.toggleRowOn,
                  ]}
                >
                  <Icon name="lorc/light-bulb" size={16} color={blueprintAssist ? PRISM_THEME.gold : PRISM_THEME.textMuted} />
                  <Text style={styles.toggleLabel} numberOfLines={1}>Match Helper</Text>
                  <Text style={[styles.toggleState, blueprintAssist && styles.toggleStateOn]}>
                    {blueprintAssist ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>
              </View>

              {/* Secondary Navigation Buttons */}
              <View style={[styles.pauseBtnStack, isCompactPauseHeight && styles.pauseBtnStackCompact]}>
                {!confirmRestart ? (
                  <Pressable
                    testID="prism-pause-restart"
                    onPress={handleFirstRestartTap}
                    style={({ pressed }) => [
                      styles.pauseSecondaryBtn,
                      isCompactPauseHeight && styles.pauseBtnCompact,
                      pressed && styles.pressed,
                      Platform.OS === 'web' && { cursor: 'pointer' as never },
                    ]}
                  >
                    <Text style={styles.pauseSecondaryText}>Restart Same Seed</Text>
                  </Pressable>
                ) : (
                  <View style={styles.confirmRow}>
                    <Pressable
                      onPress={() => setConfirmRestart(false)}
                      style={[styles.confirmCancelBtn, isCompactPauseHeight && styles.pauseBtnCompact]}
                    >
                      <Text style={styles.pauseSecondaryText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      testID="prism-pause-confirm-restart"
                      onPress={() => {
                        playPrismSfx('play');
                        handleReplaySameSeed();
                      }}
                      style={[styles.confirmDangerBtn, isCompactPauseHeight && styles.pauseBtnCompact]}
                    >
                      <Text style={styles.confirmDangerText}>Confirm Restart?</Text>
                    </Pressable>
                  </View>
                )}

                <View style={isCompactPauseWide ? styles.pauseExitRow : styles.pauseBtnStack}>
                  <Pressable
                    testID="prism-pause-setup"
                    onPress={() => {
                      playPrismSfx('click');
                      handleSaveAndReturnToSetup();
                    }}
                    style={({ pressed }) => [
                      styles.pauseSecondaryBtn,
                      isCompactPauseHeight && styles.pauseBtnCompact,
                      isCompactPauseWide && styles.pauseExitRowBtn,
                      pressed && styles.pressed,
                      Platform.OS === 'web' && { cursor: 'pointer' as never },
                    ]}
                  >
                    <Text style={styles.pauseSecondaryText} numberOfLines={1}>
                      Save &amp; Exit to Setup
                    </Text>
                  </Pressable>

                  <Pressable
                    testID="prism-pause-menu"
                    onPress={() => {
                      playPrismSfx('click');
                      handleExitToMenu();
                    }}
                    style={({ pressed }) => [
                      styles.pauseSubtleBtn,
                      isCompactPauseHeight && styles.pauseBtnCompact,
                      isCompactPauseWide && styles.pauseExitRowBtn,
                      pressed && styles.pressed,
                      Platform.OS === 'web' && { cursor: 'pointer' as never },
                    ]}
                  >
                    <Text style={styles.pauseSubtleText} numberOfLines={1}>
                      Save &amp; Main Menu
                    </Text>
                  </Pressable>
                </View>
              </View>
            </ScrollView>

            {/* Pinned Primary Resume CTA — always visible & clickable without scrolling */}
            <Pressable
              testID="prism-pause-resume"
              onPress={() => {
                playPrismSfx('click');
                setPauseOpen(false);
                setConfirmRestart(false);
              }}
              style={({ pressed }) => [
                styles.pausePrimaryBtn,
                isCompactPauseHeight && styles.pausePrimaryBtnCompact,
                pressed && styles.pressed,
                Platform.OS === 'web' && { cursor: 'pointer' as never },
              ]}
            >
              <Text style={styles.pausePrimaryText}>Resume Run</Text>
            </Pressable>
          </View>
        </View>
      </MotionModal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PRISM_THEME.feltBg,
  },
  floatingWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: 'rgba(242, 201, 76, 0.16)',
    borderBottomWidth: 1,
    borderBottomColor: PRISM_THEME.gold,
  },
  floatingWarningText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  floatingWarningClose: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: PRISM_THEME.feltElevated,
  },
  floatingWarningCloseText: {
    fontSize: 12,
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  pauseBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 12, 10, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '92%',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: PRISM_THEME.goldDark,
    padding: 18,
    gap: 14,
    overflow: 'hidden',
  },
  pauseCardCompact: {
    padding: 12,
    gap: 8,
    borderRadius: 15,
  },
  pauseCardWide: {
    maxWidth: 480,
  },
  pauseScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  pauseScrollContent: {
    gap: 12,
  },
  pauseScrollContentCompact: {
    gap: 8,
  },
  pauseHeader: {
    gap: 4,
    alignItems: 'center',
  },
  pauseTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pauseTitle: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: PRISM_THEME.gold,
  },
  pauseTitleCompact: {
    fontSize: 17,
  },
  pauseMeta: {
    fontSize: 12,
    color: PRISM_THEME.textMuted,
    textAlign: 'center',
  },
  togglesGrid: {
    gap: 8,
  },
  togglesGridWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    backgroundColor: PRISM_THEME.feltBg,
  },
  toggleRowCompact: {
    minHeight: 40,
    paddingHorizontal: 10,
    gap: 7,
  },
  toggleRowWide: {
    width: '48.8%',
  },
  toggleRowOn: {
    borderColor: PRISM_THEME.goldDark,
    backgroundColor: PRISM_THEME.feltElevated,
  },
  toggleLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
  },
  toggleState: {
    fontSize: 12,
    fontWeight: '900',
    color: PRISM_THEME.textMuted,
  },
  toggleStateOn: {
    color: PRISM_THEME.gold,
  },
  pauseBtnStack: {
    gap: 8,
  },
  pauseBtnStackCompact: {
    gap: 6,
  },
  pauseExitRow: {
    flexDirection: 'row',
    gap: 6,
  },
  pauseExitRowBtn: {
    flex: 1,
    paddingHorizontal: 8,
  },
  pauseBtnCompact: {
    minHeight: 40,
    borderRadius: 10,
  },
  pausePrimaryBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 2,
    borderColor: '#FFF3C4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pausePrimaryBtnCompact: {
    minHeight: 44,
    borderRadius: 10,
  },
  pausePrimaryText: {
    fontSize: 15,
    fontWeight: '900',
    color: PRISM_THEME.feltBg,
  },
  pauseSecondaryBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    backgroundColor: PRISM_THEME.feltElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseSecondaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
  },
  pauseSubtleBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    backgroundColor: PRISM_THEME.feltBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseSubtleText: {
    fontSize: 13,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 8,
  },
  confirmCancelBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    backgroundColor: PRISM_THEME.feltBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDangerBtn: {
    flex: 1.5,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDangerText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.985 }],
  },
});

export default PrismMode;
