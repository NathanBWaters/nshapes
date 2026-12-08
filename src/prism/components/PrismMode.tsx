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
import {
  CorrugatedFrame,
  PaperTextureLayer,
  PaperTitle,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { band, music, setMusicEnabled, setSfxOverride } from '@/audio';
import { PAPER, PAPER_RIM } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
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
  const maxPauseHeight = Math.max(260, height - insets.top - insets.bottom - (isCompactPauseHeight ? 38 : 64));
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

      {/* Safe Pause Modal (Corrugated Cardboard Clipboard — no accidental 1-tap forfeit) */}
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
          <View style={[styles.pauseFrameWrap, isCompactPauseWide && styles.pauseCardWide]}>
            <WashiTape variant="cream" angle={-2} width={66} height={14} style={styles.pauseTapeTop} />
            <CorrugatedFrame
              innerTone="none"
              radius={18}
              framePadding={isCompactPauseHeight ? 5 : 7}
              corrugatedDepth={6}
              showStackedPages={!isCompactPauseHeight}
            >
              <View
                style={[
                  styles.pauseCard,
                  isCompactPauseHeight && styles.pauseCardCompact,
                  { maxHeight: maxPauseHeight },
                ]}
                testID="prism-pause-modal"
              >
                <PaperTextureLayer tone="felt" opacity={0.74} />
                <View style={styles.pauseTopRim} pointerEvents="none" />
                <View style={styles.pauseStitchInner} pointerEvents="none" />

                <View style={styles.pauseHeader}>
                  <View style={styles.pauseTitleRow}>
                    <Icon name="lorc/crystal-shine" size={isCompactPauseHeight ? 18 : 20} color={PRISM_THEME.gold} noShadow />
                    <PaperTitle
                      text="PAUSED"
                      size={isCompactPauseHeight ? 'sm' : 'md'}
                      color={PAPER.gold}
                      outlineColor={PAPER.ink}
                      extrudeColor="#081A16"
                      outlineWidth={2}
                      extrudeDepth={2}
                    />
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
                      <Icon name="delapouite/harp" size={16} color={musicOn ? PRISM_THEME.gold : PRISM_THEME.textMuted} noShadow />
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
                      <Icon name="delapouite/sound-on" size={16} color={sfxOn ? PRISM_THEME.gold : PRISM_THEME.textMuted} noShadow />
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
                      <Icon name="lorc/third-eye" size={16} color={colorblind ? PRISM_THEME.gold : PRISM_THEME.textMuted} noShadow />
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
                      <Icon name="lorc/light-bulb" size={16} color={blueprintAssist ? PRISM_THEME.gold : PRISM_THEME.textMuted} noShadow />
                      <Text style={styles.toggleLabel} numberOfLines={1}>Match Helper</Text>
                      <Text style={[styles.toggleState, blueprintAssist && styles.toggleStateOn]}>
                        {blueprintAssist ? 'ON' : 'OFF'}
                      </Text>
                    </Pressable>
                  </View>

                  {/* Secondary Navigation Buttons */}
                  <View style={[styles.pauseBtnStack, isCompactPauseHeight && styles.pauseBtnStackCompact]}>
                    {!confirmRestart ? (
                      <StitchedButton
                        testID="prism-pause-restart"
                        variant="dark"
                        size={isCompactPauseHeight ? 'sm' : 'md'}
                        fullWidth
                        label="Restart Same Seed"
                        onPress={handleFirstRestartTap}
                      />
                    ) : (
                      <View style={styles.confirmRow}>
                        <View style={styles.confirmCancelWrap}>
                          <StitchedButton
                            variant="dark"
                            size={isCompactPauseHeight ? 'sm' : 'md'}
                            fullWidth
                            label="Cancel"
                            onPress={() => setConfirmRestart(false)}
                          />
                        </View>
                        <View style={styles.confirmDangerWrap}>
                          <StitchedButton
                            testID="prism-pause-confirm-restart"
                            variant="crimson"
                            size={isCompactPauseHeight ? 'sm' : 'md'}
                            fullWidth
                            label="Confirm Restart?"
                            onPress={() => {
                              playPrismSfx('play');
                              handleReplaySameSeed();
                            }}
                          />
                        </View>
                      </View>
                    )}

                    <View style={isCompactPauseWide ? styles.pauseExitRow : styles.pauseBtnStack}>
                      <View style={isCompactPauseWide ? styles.pauseExitRowBtn : undefined}>
                        <StitchedButton
                          testID="prism-pause-setup"
                          variant="teal"
                          size={isCompactPauseHeight ? 'sm' : 'md'}
                          fullWidth
                          label="Save & Exit to Setup"
                          onPress={() => {
                            playPrismSfx('click');
                            handleSaveAndReturnToSetup();
                          }}
                        />
                      </View>

                      <View style={isCompactPauseWide ? styles.pauseExitRowBtn : undefined}>
                        <StitchedButton
                          testID="prism-pause-menu"
                          variant="dark"
                          size={isCompactPauseHeight ? 'sm' : 'md'}
                          fullWidth
                          label="Save & Main Menu"
                          onPress={() => {
                            playPrismSfx('click');
                            handleExitToMenu();
                          }}
                        />
                      </View>
                    </View>
                  </View>
                </ScrollView>

                {/* Pinned Primary Resume CTA — always visible & clickable without scrolling */}
                <StitchedButton
                  testID="prism-pause-resume"
                  variant="gold"
                  size={isCompactPauseHeight ? 'sm' : 'md'}
                  fullWidth
                  staples={!isCompactPauseHeight}
                  label="Resume Run"
                  onPress={() => {
                    playPrismSfx('click');
                    setPauseOpen(false);
                    setConfirmRestart(false);
                  }}
                />
              </View>
            </CorrugatedFrame>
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
    backgroundColor: 'rgba(6, 18, 15, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseFrameWrap: {
    width: '100%',
    maxWidth: 432,
    position: 'relative',
  },
  pauseCardWide: {
    maxWidth: 492,
  },
  pauseTapeTop: {
    position: 'absolute',
    top: -8,
    alignSelf: 'center',
    zIndex: 12,
  },
  pauseCard: {
    position: 'relative',
    width: '100%',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.goldDark,
    padding: 16,
    gap: 12,
    overflow: 'hidden',
  },
  pauseCardCompact: {
    padding: 11,
    gap: 8,
    borderRadius: 10,
  },
  pauseTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.dark,
    zIndex: 5,
  },
  pauseStitchInner: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 1,
  },
  pauseScroll: {
    flexShrink: 1,
    minHeight: 0,
    zIndex: 2,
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
    zIndex: 2,
  },
  pauseTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  pauseMeta: {
    fontSize: 12,
    fontFamily: MONO_FONT,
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
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltDeep,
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
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  toggleState: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: MONO_FONT,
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
    minWidth: 0,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 8,
  },
  confirmCancelWrap: {
    flex: 1,
  },
  confirmDangerWrap: {
    flex: 1.4,
  },
});

export default PrismMode;
