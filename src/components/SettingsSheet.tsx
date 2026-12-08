/**
 * Unified Global Settings Sheet & 1-Tap `<PauseAudioPills>`.
 *
 * Consolidates every player preference into one truthful, accessible sheet:
 * - Audio & Haptics: independent Music (`MusicStorage`), Sound Effects (`SoundStorage`),
 *   and Haptics (`HapticsStorage`)
 * - Visual Comfort: Fight Effects (synced cleanly with `save.effectsOn` & global MMKV),
 *   Dopamine Max (`DopamineMaxStorage`), Screen Shake (`ScreenShakeStorage`),
 *   Screen Flash (`ScreenFlashStorage`) — always visible even when OS Reduced Motion is enabled
 * - Colorblind Mode (`ColorblindStorage`) with a LIVE 3-card preview across White,
 *   Blueprint Mist (`#E2ECF7`), and Charcoal (`#383838`) using real `<Card>` components
 * - Text Size (`Normal` / `Large`, persisted in MMKV with live sample preview)
 * - Controls & Guides: Keyboard Controls launcher (`KeybindingSheet`), Replay 1-1 Walkthrough
 * - Save Backup Code export & checksummed restore (`src/adventure/saveShare.ts` )
 * - Data & Store Compliance: Gameplay Analytics opt-out, Player ID copy, Privacy Policy,
 *   Support & FAQ, guarded Reset Game, and version caption
 *
 * Also exports `<PauseAudioPills>` (`pause-toggle-music`, `pause-toggle-sfx`,
 * `pause-toggle-haptics`, `"All Settings"`) for 1-line drop-in inside AdventureRun Pause & Camp.
 */
import React, { useCallback, useContext, useEffect, useState } from 'react';
import {
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { Card as CardType } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { copyToClipboard } from '@/utils/clipboard';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { getStoreConfig } from '@/utils/storeUrls';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { setMusicEnabled, setSfxOverride, unlockAudio } from '@/audio';
import {
  AudioConfigStore,
  SONG_CATALOG,
  SONG_IDS,
  useAudioConfig,
} from '@/audio/config';
import type { SongId } from '@/audio/types';
import { setAudioEnabled } from '@/utils/sounds';
import { triggerHaptic } from '@/utils/haptics';
import { HapticsStorage } from '@/utils/hapticsStorage';
import {
  DopamineMaxStorage,
  FIGHT_EFFECTS_STORAGE_KEY,
  FightEffectsStorage,
  ScreenFlashStorage,
  ScreenShakeStorage,
} from '@/utils/fxSettingsStorage';
import {
  TEXT_SIZE_SCALES,
  TextSizeStorage,
  useTextSize,
  type TextSizeMode,
} from '@/utils/textSizeStorage';
import {
  ColorblindStorage,
  MusicStorage,
  SoundStorage,
} from '@/utils/storage';
import { analyticsOptedOut, playerCode, setAnalyticsEnabled } from '@/analytics/posthog';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { useFeedbackStore } from '@/feedback/store';
import { resetAdventureSave } from '@/adventure/save';
import { exportFullSaveBackup, importFullSaveBackup } from '@/adventure/saveShare';
import { resetSpireStorage } from '@/spire/save';
import { resetPrismStorage, resetPrismTutorialCompleted } from '@/prism/save';
import { SPOTLIGHT_CATALOG, SpotlightStorage, useSpotlightOptional } from '@/spotlight';
import SvgDefault, { Path, Svg } from 'react-native-svg';
import { version as BUILD_VERSION } from '../../package.json';
import { cardBgPatternMeta, cardColorCode, cardColorHex } from '@/utils/cardColors';
import { getCardStockBackground } from '@/utils/cardVisuals';
import Animated from 'react-native-reanimated';
import Card, { CardBoardProvider } from './Card';
import Icon from './Icon';
import KeybindingSheet from './KeybindingSheet';
import { MotionModal } from './MotionModal';
import {
  CorrugatedFrame,
  PaperSlider,
  PaperTextureLayer,
  ScallopedHeader,
  StitchedButton,
} from './papercraft';
import { useModalMotion } from './ScreenTransition';
import { SongSwitcherPill } from './SongSwitcherPill';
import { AudioStudioSheet } from './audio-studio';
import { openRewardsStudio } from '@/dev/RewardsStudioHost';
import { useSocialProfile } from '@/social/profile';
import UsernameModal from '@/social/components/UsernameModal';

const SOUNDTRACK_PAPER_TONES: readonly { bg: string; border: string }[] = [
  { bg: PAPER.cream, border: '#D4C3A8' },
  { bg: '#F7E3E2', border: '#DFB6B4' },
  { bg: '#F7C998', border: '#D4985A' },
  { bg: '#DCECF7', border: '#A8C7DF' },
];

const SettingsVolumeRow: React.FC<{
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (val: number) => void;
  testID: string;
}> = ({ label, value, disabled = false, onChange, testID }) => {
  const ratio = Math.max(0, Math.min(1, value));
  const pctText = `${Math.round(ratio * 100)}%`;

  return (
    <View style={[styles.slimVolRow, disabled && styles.slimVolDisabled]}>
      <PaperSlider
        testID={testID}
        label={label}
        value={value}
        min={0}
        max={1}
        step={0.05}
        disabled={disabled}
        showStepButtons
        showValueBadge={false}
        accessibilityLabel={`${label} Volume`}
        onChange={onChange}
        style={styles.paperSliderFlex}
      />
      <View style={styles.volTicketBadge}>
        <Text testID={`${testID}-value`} style={styles.slimVolValue} numberOfLines={1}>
          {pctText}
        </Text>
      </View>
    </View>
  );
};

/** True whenever `react-native-svg` default export is a valid React element type (always true at runtime; guards legacy Jest mocks). */
const CAN_RENDER_LIVE_SVG_CARD =
  typeof SvgDefault === 'function' || typeof SvgDefault === 'string';

export { FIGHT_EFFECTS_STORAGE_KEY, FightEffectsStorage };

// ─── Live 3-Card Preview Fixtures (White / Blueprint Mist / Charcoal) ───────

const PREVIEW_CARDS: readonly {
  id: string;
  card: CardType;
  stockLabel: string;
  colorLabel: string;
  cbTag: string;
}[] = [
  {
    id: 'white',
    card: {
      id: 'settings-preview-white',
      shape: 'oval',
      color: 'red',
      number: 1,
      shading: 'solid',
      background: 'white',
      selected: false,
    },
    stockLabel: 'White',
    colorLabel: 'Orange',
    cbTag: 'W · O',
  },
  {
    id: 'mist',
    card: {
      id: 'settings-preview-mist',
      shape: 'diamond',
      color: 'green',
      number: 2,
      shading: 'striped',
      background: 'beige',
      selected: false,
    },
    stockLabel: 'Mist',
    colorLabel: 'Blue',
    cbTag: 'M · B',
  },
  {
    id: 'charcoal',
    card: {
      id: 'settings-preview-charcoal',
      shape: 'squiggle',
      color: 'purple',
      number: 3,
      shading: 'open',
      background: 'charcoal',
      selected: false,
    },
    stockLabel: 'Charcoal',
    colorLabel: 'Pink',
    cbTag: 'D · P',
  },
] as const;

const PREVIEW_BOARD_OVERLAY = { backgroundAttributeActive: true } as const;
const NOOP = () => {};

// ─── Shared SettingsSheet Component ─────────────────────────────────────────

export interface SettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Called after Reset Game clears all saved progress. */
  onResetGame?: () => void;
  /** Optional controlled Fight Effects state (e.g. AdventureMode `save.effectsOn`). */
  effectsOn?: boolean;
  /** Optional controlled Fight Effects toggle handler (e.g. AdventureMode). */
  onToggleEffects?: () => void;
  /** Optional Music change callback (e.g. mirroring into Adventure `save.musicOn`). */
  onMusicChange?: (enabled: boolean) => void;
  /** Optional callback to launch the 1-1 walkthrough directly from Settings. */
  onReplayWalkthrough?: () => void;
  /** Optional callback after a Save Backup Code is successfully restored. */
  onSaveRestored?: () => void;
  /** Hide the destructive Reset Game section when opened mid-battle (default true). */
  showReset?: boolean;
}

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const readMusicPref = (): boolean =>
  typeof MusicStorage?.get === 'function' ? MusicStorage.get() : true;
const readSoundPref = (): boolean =>
  typeof SoundStorage?.get === 'function' ? SoundStorage.get() : true;
const readColorblindPref = (): boolean =>
  typeof ColorblindStorage?.get === 'function' ? ColorblindStorage.get() : false;

export const SettingsSheet: React.FC<SettingsSheetProps> = (props) => {
  const [mounted, setMounted] = useState(props.visible);
  useEffect(() => {
    if (props.visible && !mounted) setMounted(true);
  }, [props.visible, mounted]);
  if (!mounted && !props.visible) return null;
  return <SettingsSheetBody {...props} />;
};

const SettingsSheetBody: React.FC<SettingsSheetProps> = ({
  visible,
  onClose,
  onResetGame,
  effectsOn: controlledEffectsOn,
  onToggleEffects: controlledOnToggleEffects,
  onMusicChange,
  onReplayWalkthrough,
  onSaveRestored,
  showReset = true,
}) => {
  const osReducedMotion = useReducedMotion();
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { height: winH } = useWindowDimensions();
  const maxInnerSheetH = Math.max(260, Math.floor((winH - insets.top - insets.bottom - 20) * 0.92) - 22);
  const storeConfig = getStoreConfig();
  const displayStoreVersion = storeConfig.storeVersion;
  const displayBuildVersion = storeConfig.buildVersion ?? BUILD_VERSION;

  // Audio & Haptics
  const [soundEnabled, setSoundEnabledState] = useState(readSoundPref);
  const [musicEnabled, setMusicEnabledState] = useState(readMusicPref);
  const [hapticsEnabled, setHapticsEnabledState] = useState(() => HapticsStorage.get());

  // Visual Comfort
  const [localEffectsOn, setLocalEffectsOn] = useState(() => FightEffectsStorage.get());
  const [dopamineMaxEnabled, setDopamineMaxEnabledState] = useState(() => DopamineMaxStorage.get());
  const [shakeEnabled, setShakeEnabledState] = useState(() => ScreenShakeStorage.get());
  const [flashEnabled, setFlashEnabledState] = useState(() => ScreenFlashStorage.get());

  // Readability & Accessibility
  const [colorblindOn, setColorblindOn] = useState(readColorblindPref);
  // Reactive read of the single global TextSizeStorage (no local copy to drift out of sync)
  const textSize = useTextSize();

  // Sub-sheets & Data Controls
  const [showKeybindings, setShowKeybindings] = useState(false);
  const [showAudioStudio, setShowAudioStudio] = useState(false);
  const audioSnap = useAudioConfig();
  const spotlight = useSpotlightOptional();
  const [spotlightState, setSpotlightState] = useState(() => SpotlightStorage.get());
  const [guidesResetDone, setGuidesResetDone] = useState(false);
  const [analyticsOn, setAnalyticsOn] = useState(() => !analyticsOptedOut());

  useEffect(() => SpotlightStorage.subscribe(setSpotlightState), []);
  const [copiedCode, setCopiedCode] = useState(false);
  const [backupCode, setBackupCode] = useState<string | null>(null);
  const [backupCopied, setBackupCopied] = useState(false);
  const [showRestoreBox, setShowRestoreBox] = useState(false);
  const [restoreInput, setRestoreInput] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState(false);

  // Reset confirmation & external link fallback status
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);

  const effectiveEffectsOn =
    controlledEffectsOn !== undefined ? controlledEffectsOn : localEffectsOn;

  useEffect(() => {
    if (!visible) {
      setShowKeybindings(false);
      setShowAudioStudio(false);
      return;
    }
    setSoundEnabledState(readSoundPref());
    setMusicEnabledState(readMusicPref());
    setHapticsEnabledState(HapticsStorage.get());
    setLocalEffectsOn(FightEffectsStorage.get());
    setDopamineMaxEnabledState(DopamineMaxStorage.get());
    setShakeEnabledState(ScreenShakeStorage.get());
    setFlashEnabledState(ScreenFlashStorage.get());
    setColorblindOn(readColorblindPref());
    setAnalyticsOn(!analyticsOptedOut());
    setCopiedCode(false);
    setBackupCode(null);
    setBackupCopied(false);
    setShowRestoreBox(false);
    setRestoreInput('');
    setRestoreError(null);
    setRestoreSuccess(false);
    setConfirmingReset(false);
    setResetDone(false);
    setGuidesResetDone(false);
    setLinkNotice(null);
  }, [visible]);

  // Keep synced with external mutations (e.g. PauseAudioPills or other screens)
  useEffect(() => {
    if (!visible) return;
    const unsubs = [
      typeof SoundStorage?.subscribe === 'function' ? SoundStorage.subscribe(setSoundEnabledState) : undefined,
      typeof MusicStorage?.subscribe === 'function' ? MusicStorage.subscribe(setMusicEnabledState) : undefined,
      HapticsStorage.subscribe(setHapticsEnabledState),
      FightEffectsStorage.subscribe(setLocalEffectsOn),
      DopamineMaxStorage.subscribe(setDopamineMaxEnabledState),
      ScreenShakeStorage.subscribe(setShakeEnabledState),
      ScreenFlashStorage.subscribe(setFlashEnabledState),
      typeof ColorblindStorage?.subscribe === 'function' ? ColorblindStorage.subscribe(setColorblindOn) : undefined,
    ];
    return () => {
      unsubs.forEach(u => u?.());
    };
  }, [visible]);

  // Escape closes SettingsSheet (paused while KeybindingSheet or AudioStudioSheet is stacked on top)
  useKeyboardNav({
    enabled: visible && !showKeybindings && !showAudioStudio,
    priority: KEY_PRIORITY.MODAL,
    onCancel: onClose,
  });

  const handleToggleMusic = () => {
    const next = !musicEnabled;
    setMusicEnabledState(next);
    MusicStorage.set(next);
    if (typeof setMusicEnabled === 'function') {
      setMusicEnabled(next);
    }
    onMusicChange?.(next);
  };

  const handleToggleSfx = () => {
    if (!MusicStorage.hasValue()) {
      MusicStorage.set(musicEnabled);
    }
    const next = !soundEnabled;
    setSoundEnabledState(next);
    if (typeof setAudioEnabled === 'function') {
      setAudioEnabled(next);
    }
    SoundStorage.set(next);
    if (typeof setSfxOverride === 'function') {
      setSfxOverride(next);
    }
  };

  const handleToggleHaptics = () => {
    const next = !hapticsEnabled;
    setHapticsEnabledState(next);
    HapticsStorage.set(next);
    if (next) {
      void triggerHaptic('light');
    }
  };

  const handleSelectSong = (id: SongId) => {
    if (typeof unlockAudio === 'function') unlockAudio();
    AudioConfigStore.setActiveSong(id, { persist: true });
  };

  const handleTogglePitchShift = () => {
    if (typeof unlockAudio === 'function') unlockAudio();
    AudioConfigStore.setDynamicPitchShift(!audioSnap.draft.soundtrack.dynamicPitchShift, { persist: true });
  };

  const handleToggleOverworldSnare = () => {
    if (typeof unlockAudio === 'function') unlockAudio();
    AudioConfigStore.setOverworldLightSnare(!audioSnap.draft.soundtrack.overworldLightSnare, { persist: true });
  };

  const handleToggleEffects = () => {
    const next = !effectiveEffectsOn;
    setLocalEffectsOn(next);
    FightEffectsStorage.set(next);
    controlledOnToggleEffects?.();
  };

  const handleToggleDopamineMax = () => {
    const next = !dopamineMaxEnabled;
    setDopamineMaxEnabledState(next);
    DopamineMaxStorage.set(next);
  };

  const handleToggleShake = () => {
    const next = !shakeEnabled;
    setShakeEnabledState(next);
    ScreenShakeStorage.set(next);
  };

  const handleToggleFlash = () => {
    const next = !flashEnabled;
    setFlashEnabledState(next);
    ScreenFlashStorage.set(next);
  };

  const handleToggleColorblind = () => {
    const next = !colorblindOn;
    setColorblindOn(next);
    ColorblindStorage.set(next);
  };

  const handleSelectTextSize = (size: TextSizeMode) => {
    TextSizeStorage.set(size);
  };

  const handleToggleAnalytics = () => {
    const next = !analyticsOn;
    setAnalyticsEnabled(next);
    setAnalyticsOn(next);
  };

  const handleExportBackup = async () => {
    const exported = exportFullSaveBackup();
    setBackupCode(exported);
    setRestoreError(null);
    setRestoreSuccess(false);
    const copied = await copyToClipboard(exported);
    setBackupCopied(copied);
  };

  const handleImportBackup = () => {
    setRestoreError(null);
    setRestoreSuccess(false);
    const res = importFullSaveBackup(restoreInput);
    if (!res.ok) {
      setRestoreError(res.error);
      return;
    }
    setRestoreSuccess(true);
    setRestoreInput('');
    setShowRestoreBox(false);
    onSaveRestored?.();
  };

  const handleConfirmReset = () => {
    resetAdventureSave();
    resetSpireStorage();
    resetPrismStorage();
    SpotlightStorage.resetAll();
    setConfirmingReset(false);
    setResetDone(true);
    onResetGame?.();
  };

  const openExternalUrl = (url: string) => {
    setLinkNotice(null);
    void Promise.resolve(Linking.openURL(url)).catch(async () => {
      const copied = await copyToClipboard(url);
      setLinkNotice(
        copied
          ? 'Could not open browser — link copied to clipboard.'
          : `Could not open browser. Visit: ${url}`
      );
    });
  };

  const code = playerCode();
  const socialProfile = useSocialProfile();
  const [showUsernameModal, setShowUsernameModal] = useState(false);
  const { openFeedbackDeck, openFxFeedbackDeck } = useItemFeedback();
  const feedbackStore = useFeedbackStore();
  const addressedFeedbackCount = Object.values(feedbackStore.entriesByKey).filter(
    entry =>
      entry.status === 'addressed' &&
      entry.targetType !== 'weapon_fx' &&
      entry.targetType !== 'board_fx' &&
      entry.targetType !== 'weapon_sfx' &&
      entry.targetType !== 'board_sfx',
  ).length;
  const addressedFxFeedbackCount = Object.values(feedbackStore.entriesByKey).filter(
    entry =>
      entry.status === 'addressed' &&
      (entry.targetType === 'weapon_fx' ||
        entry.targetType === 'board_fx' ||
        entry.targetType === 'weapon_sfx' ||
        entry.targetType === 'board_sfx'),
  ).length;

  const handleOpenFeedback = () => {
    onClose();
    openFeedbackDeck();
  };

  const handleOpenFxFeedback = () => {
    onClose();
    openFxFeedbackDeck();
  };

  const handleOpenRewardsStudio = () => {
    onClose();
    openRewardsStudio();
  };

  const handleOpenDevRoute = (href: '/dev/rewards' | '/dev/fx' | '/dev') => {
    onClose();
    try {
      // Lazy require keeps non-router Jest tests & production bundles completely isolated
      const mod = require('expo-router') as { router?: { push?: (path: string) => void } };
      mod?.router?.push?.(href);
    } catch {
      // Ignore outside Expo Router host
    }
  };

  const handleCopyCode = async () => {
    const copied = await copyToClipboard(code);
    if (copied) setCopiedCode(true);
  };

  const textScale = TEXT_SIZE_SCALES[textSize];
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, {
    travelY: 32,
    sheet: true,
  });

  if (!rendered && !showKeybindings && !showAudioStudio && !showUsernameModal) return null;

  return (
    <>
      <MotionModal
        visible={rendered}
        interactive={!closing}
        transparent
        onRequestClose={showKeybindings || showAudioStudio || showUsernameModal ? undefined : onClose}
      >
        <View
          style={[
            styles.overlay,
            {
              paddingTop: Math.max(10, insets.top + 8),
              paddingBottom: Math.max(10, insets.bottom + 8),
              paddingLeft: Math.max(10, insets.left),
              paddingRight: Math.max(10, insets.right),
            },
          ]}
          testID="settings-sheet"
          pointerEvents={closing ? 'none' : 'auto'}
        >
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.overlayBackdrop, backdropStyle]} />
          <Animated.View style={[styles.container, panelStyle]}>
            <CorrugatedFrame
              framePadding={7}
              corrugatedDepth={6}
              innerTone="cream"
              stitched
              showStackedPages={false}
              style={styles.frameOuter}
              innerStyle={[styles.frameInner, { maxHeight: maxInnerSheetH }]}
            >
              <PaperTextureLayer tone="cream" opacity={0.55} />
              <ScallopedHeader
                tone="teal"
                title="SETTINGS"
                usePaperTitle
                icon="lorc/gear-hammer"
                rightSlot={
                  <TouchableOpacity
                    testID="options-close"
                    onPress={onClose}
                    accessibilityRole="button"
                    accessibilityLabel="Close Settings"
                    style={styles.closeButton}
                  >
                    <View pointerEvents="none" style={styles.closeButtonStitch} />
                    {Svg && Path ? (
                      <Svg width={15} height={15} viewBox="0 0 16 16">
                        <Path
                          d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5"
                          stroke={PAPER.cream}
                          strokeWidth={2.4}
                          strokeLinecap="round"
                        />
                      </Svg>
                    ) : (
                      <Text style={styles.closeFallbackText}>X</Text>
                    )}
                  </TouchableOpacity>
                }
              />

              <Animated.View style={[{ flexShrink: 1, minHeight: 0 }, contentStyle]}>
              <ScrollView
                style={styles.scrollArea}
                contentContainerStyle={styles.content}
                bounces={false}
              >
              {/* ─── Audio & Touch ─── */}
              <Text style={[styles.groupHeading, styles.groupHeadingFirst]}>AUDIO &amp; TOUCH</Text>

              <View style={styles.quickToggleGrid}>
                <TouchableOpacity
                  testID="options-music-toggle"
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="button"
                  accessibilityState={{ checked: musicEnabled }}
                  accessibilityLabel={`Music ${musicEnabled ? 'on' : 'off'}`}
                  style={[
                    styles.quickToggleChip,
                    musicEnabled ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleMusic}
                >
                  <View
                    pointerEvents="none"
                    style={[styles.chipStitch, musicEnabled ? styles.chipStitchLight : styles.chipStitchDark]}
                  />
                  <Icon
                    name="delapouite/harp"
                    size={15}
                    color={musicEnabled ? COLORS.canvasWhite : COLORS.slateCharcoal}
                    noShadow
                  />
                  <Text
                    style={[
                      styles.quickToggleLabel,
                      musicEnabled ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                    numberOfLines={1}
                  >
                    Music
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="options-sfx-toggle"
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="button"
                  accessibilityState={{ checked: soundEnabled }}
                  accessibilityLabel={`Sound Effects ${soundEnabled ? 'on' : 'off'}`}
                  style={[
                    styles.quickToggleChip,
                    soundEnabled ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleSfx}
                >
                  <View
                    pointerEvents="none"
                    style={[styles.chipStitch, soundEnabled ? styles.chipStitchLight : styles.chipStitchDark]}
                  />
                  <Icon
                    name="delapouite/sound-on"
                    size={15}
                    color={soundEnabled ? COLORS.canvasWhite : COLORS.slateCharcoal}
                    noShadow
                  />
                  <Text
                    style={[
                      styles.quickToggleLabel,
                      soundEnabled ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                    numberOfLines={1}
                  >
                    SFX
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="options-haptics-toggle"
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="button"
                  accessibilityState={{ checked: hapticsEnabled }}
                  accessibilityLabel={`Haptics ${hapticsEnabled ? 'on' : 'off'}`}
                  style={[
                    styles.quickToggleChip,
                    hapticsEnabled ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleHaptics}
                >
                  <View
                    pointerEvents="none"
                    style={[styles.chipStitch, hapticsEnabled ? styles.chipStitchLight : styles.chipStitchDark]}
                  />
                  <Icon
                    name="lorc/echo-ripples"
                    size={15}
                    color={hapticsEnabled ? COLORS.canvasWhite : COLORS.slateCharcoal}
                    noShadow
                  />
                  <Text
                    style={[
                      styles.quickToggleLabel,
                      hapticsEnabled ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                    numberOfLines={1}
                  >
                    Haptics
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Slim borderless Volume Sliders */}
              <View style={styles.volumeSection} testID="options-volume-sliders">
                <SettingsVolumeRow
                  testID="options-vol-master"
                  label="Master"
                  value={audioSnap.draft.volumes.master}
                  onChange={(v) => AudioConfigStore.setVolume('master', v, { persist: true })}
                />
                <SettingsVolumeRow
                  testID="options-vol-music"
                  label="Music"
                  value={audioSnap.draft.volumes.music}
                  disabled={!musicEnabled}
                  onChange={(v) => AudioConfigStore.setVolume('music', v, { persist: true })}
                />
                <SettingsVolumeRow
                  testID="options-vol-sfx"
                  label="SFX"
                  value={audioSnap.draft.volumes.sfx}
                  disabled={!soundEnabled}
                  onChange={(v) => AudioConfigStore.setVolume('sfx', v, { persist: true })}
                />
                <SettingsVolumeRow
                  testID="options-vol-ambience"
                  label="Ambience"
                  value={audioSnap.draft.volumes.ambience}
                  disabled={!musicEnabled && !soundEnabled}
                  onChange={(v) => AudioConfigStore.setVolume('ambience', v, { persist: true })}
                />
              </View>

              {/* Compact Horizontal Soundtrack Strip */}
              <View style={styles.soundtrackSection} testID="settings-soundtrack-section">
                <View style={styles.soundtrackHeader}>
                  <Icon name="delapouite/harp" size={14} color={COLORS.slateCharcoal} noShadow />
                  <Text style={styles.soundtrackHeading} numberOfLines={1}>
                    SOUNDTRACK
                  </Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.soundtrackChipRow}
                >
                  {SONG_IDS.map((id, idx) => {
                    const meta = SONG_CATALOG[id];
                    const selected = audioSnap.draft.soundtrack.activeSong === id;
                    const paperTone = SOUNDTRACK_PAPER_TONES[idx % SOUNDTRACK_PAPER_TONES.length];
                    return (
                      <TouchableOpacity
                        key={id}
                        testID={`settings-song-${id}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`${meta.title}, ${meta.bpm} BPM, ${meta.genre}`}
                        onPress={() => handleSelectSong(id)}
                        style={[
                          styles.songChip,
                          !selected && {
                            backgroundColor: paperTone.bg,
                            borderColor: paperTone.border,
                          },
                          selected && styles.songChipSelected,
                        ]}
                      >
                        <View
                          pointerEvents="none"
                          style={[styles.songChipStitch, selected && styles.songChipStitchSelected]}
                        />
                        <View
                          style={[
                            styles.songDot,
                            { backgroundColor: meta.accentHex },
                            selected && styles.songDotSelected,
                          ]}
                        />
                        <Text
                          style={[styles.songChipTitle, selected && styles.songChipTitleSelected]}
                          numberOfLines={1}
                        >
                          {meta.title}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* ─── Visual Comfort & Accessibility (surfaced above the fold!) ─── */}
              <View style={styles.sectionDivider} />
              <Text style={styles.groupHeading}>VISUAL COMFORT</Text>

              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="delapouite/sparkles" size={18} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Fight Effects</Text>
                    {osReducedMotion && (
                      <Text style={styles.settingSubtext}>
                        OS Reduced Motion detected — calm visuals stay active
                      </Text>
                    )}
                  </View>
                </View>
                <TouchableOpacity
                  testID="options-effects-toggle"
                  accessibilityRole="button"
                  accessibilityState={{ checked: effectiveEffectsOn }}
                  style={[
                    styles.toggleButton,
                    effectiveEffectsOn ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleEffects}
                >
                  <Text
                    style={[
                      styles.toggleButtonText,
                      effectiveEffectsOn ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                  >
                    {effectiveEffectsOn ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* ─── Dopamine Max (removable mode toggle) ─── */}
              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="lorc/bright-explosion" size={18} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Dopamine Max</Text>
                    <Text style={styles.settingSubtext}>
                      Vivid weapon destruction &amp; particle bursts right after each match
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="settings-dopamine-max-toggle"
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: dopamineMaxEnabled }}
                  accessibilityLabel={`Dopamine Max ${dopamineMaxEnabled ? 'on' : 'off'}`}
                  style={[
                    styles.toggleButton,
                    dopamineMaxEnabled ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleDopamineMax}
                >
                  <Text
                    style={[
                      styles.toggleButtonText,
                      dopamineMaxEnabled ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                  >
                    {dopamineMaxEnabled ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.comfortChipsRow}>
                <TouchableOpacity
                  testID="options-shake-toggle"
                  hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
                  accessibilityRole="button"
                  accessibilityState={{ checked: shakeEnabled }}
                  accessibilityLabel={`Screen Shake ${shakeEnabled ? 'on' : 'off'}`}
                  style={[
                    styles.comfortHalfChip,
                    shakeEnabled ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleShake}
                >
                  <View
                    pointerEvents="none"
                    style={[styles.chipStitch, shakeEnabled ? styles.chipStitchLight : styles.chipStitchDark]}
                  />
                  <Icon
                    name="lorc/big-wave"
                    size={15}
                    color={shakeEnabled ? COLORS.canvasWhite : COLORS.slateCharcoal}
                    noShadow
                  />
                  <Text
                    style={[
                      styles.quickToggleLabel,
                      shakeEnabled ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                    numberOfLines={1}
                  >
                    Shake {shakeEnabled ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="options-flash-toggle"
                  hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
                  accessibilityRole="button"
                  accessibilityState={{ checked: flashEnabled }}
                  accessibilityLabel={`Screen Flash ${flashEnabled ? 'on' : 'off'}`}
                  style={[
                    styles.comfortHalfChip,
                    flashEnabled ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleFlash}
                >
                  <View
                    pointerEvents="none"
                    style={[styles.chipStitch, flashEnabled ? styles.chipStitchLight : styles.chipStitchDark]}
                  />
                  <Icon
                    name="lorc/sun"
                    size={15}
                    color={flashEnabled ? COLORS.canvasWhite : COLORS.slateCharcoal}
                    noShadow
                  />
                  <Text
                    style={[
                      styles.quickToggleLabel,
                      flashEnabled ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                    numberOfLines={1}
                  >
                    Flash {flashEnabled ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.colorblindBlock}>
                <View style={styles.settingRowNoBorder}>
                  <View style={styles.settingLabel}>
                    <Icon name="lorc/spectacles" size={18} color={COLORS.slateCharcoal} noShadow />
                    <View style={styles.labelCol}>
                      <Text style={styles.settingText}>Colorblind Mode</Text>
                      <Text style={styles.settingSubtext}>
                        Adds letter labels (O/B/P) on cards to tell colors apart
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    testID="options-colorblind-toggle"
                    accessibilityRole="button"
                    accessibilityState={{ checked: colorblindOn }}
                    style={[
                      styles.toggleButton,
                      colorblindOn ? styles.toggleButtonOn : styles.toggleButtonOff,
                    ]}
                    onPress={handleToggleColorblind}
                  >
                    <Text
                      style={[
                        styles.toggleButtonText,
                        colorblindOn ? styles.toggleTextOn : styles.toggleTextOff,
                      ]}
                    >
                      {colorblindOn ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.previewStrip} testID="settings-colorblind-preview">
                  <CardBoardProvider overlay={PREVIEW_BOARD_OVERLAY} clockMs={null}>
                    <View style={styles.previewCardsRow}>
                      {PREVIEW_CARDS.map(item => {
                        const shapeHex = cardColorHex(item.card.color, item.card.background, colorblindOn);
                        const bgHex = getCardStockBackground(item.card.background);
                        const bgMeta = cardBgPatternMeta(item.card.background, colorblindOn);
                        const cbCode = cardColorCode(item.card.color, colorblindOn);
                        return (
                          <View key={item.id} style={styles.previewCardCol}>
                            <View style={styles.previewCardFrame} pointerEvents="none">
                              {CAN_RENDER_LIVE_SVG_CARD ? (
                                <Card card={item.card} onClick={NOOP} disabled />
                              ) : (
                                <View
                                  style={[
                                    styles.previewFallbackCard,
                                    { backgroundColor: bgHex },
                                  ]}
                                >
                                  {colorblindOn && (
                                    <View style={styles.previewFallbackBadgeRow}>
                                      <Text style={[styles.previewFallbackBadge, { color: shapeHex }]}>
                                        {cbCode}
                                      </Text>
                                      <Text style={[styles.previewFallbackBadge, { color: bgMeta.badgeText }]}>
                                        {bgMeta.code}
                                      </Text>
                                    </View>
                                  )}
                                  <View style={[styles.previewFallbackDot, { backgroundColor: shapeHex }]} />
                                </View>
                              )}
                            </View>
                            <Text style={styles.previewCaption}>
                              {colorblindOn
                                ? item.cbTag
                                : `${item.stockLabel} · ${item.colorLabel}`}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </CardBoardProvider>
                </View>
              </View>

              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="lorc/open-book" size={18} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Text Size</Text>
                    <Text
                      testID="options-text-size-sample"
                      style={[styles.settingSubtext, { fontSize: Math.round(11 * textScale) }]}
                    >
                      Sample: Match 3 cards to fire your weapons!
                    </Text>
                  </View>
                </View>
                <View style={styles.segmentedGroup}>
                  <TouchableOpacity
                    testID="options-text-size-normal"
                    accessibilityRole="button"
                    accessibilityState={{ selected: textSize === 'normal' }}
                    onPress={() => handleSelectTextSize('normal')}
                    style={[
                      styles.segmentBtn,
                      textSize === 'normal' ? styles.segmentBtnOn : styles.segmentBtnOff,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        textSize === 'normal' ? styles.toggleTextOn : styles.toggleTextOff,
                      ]}
                    >
                      Normal
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="options-text-size-large"
                    accessibilityRole="button"
                    accessibilityState={{ selected: textSize === 'large' }}
                    onPress={() => handleSelectTextSize('large')}
                    style={[
                      styles.segmentBtn,
                      textSize === 'large' ? styles.segmentBtnOn : styles.segmentBtnOff,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        textSize === 'large' ? styles.toggleTextOn : styles.toggleTextOff,
                      ]}
                    >
                      Large
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* ─── Advanced Audio & Mixer ─── */}
              <Text style={styles.groupHeading}>AUDIO MIXER</Text>

              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="skoll/sound-waves" size={18} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Dynamic Pitch Shifts</Text>
                    <Text style={styles.settingSubtext}>
                      Lift key during hot streaks &amp; evolutions
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="settings-toggle-pitch-shift"
                  accessibilityRole="switch"
                  accessibilityState={{ checked: audioSnap.draft.soundtrack.dynamicPitchShift }}
                  style={[
                    styles.toggleButton,
                    audioSnap.draft.soundtrack.dynamicPitchShift
                      ? styles.toggleButtonOn
                      : styles.toggleButtonOff,
                  ]}
                  onPress={handleTogglePitchShift}
                >
                  <Text
                    style={[
                      styles.toggleButtonText,
                      audioSnap.draft.soundtrack.dynamicPitchShift
                        ? styles.toggleTextOn
                        : styles.toggleTextOff,
                    ]}
                  >
                    {audioSnap.draft.soundtrack.dynamicPitchShift ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="delapouite/drum" size={18} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Overworld Light Snare</Text>
                    <Text style={styles.settingSubtext}>
                      Soft brush snare on calm screens
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="settings-toggle-overworld-snare"
                  accessibilityRole="switch"
                  accessibilityState={{ checked: audioSnap.draft.soundtrack.overworldLightSnare }}
                  style={[
                    styles.toggleButton,
                    audioSnap.draft.soundtrack.overworldLightSnare
                      ? styles.toggleButtonOn
                      : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleOverworldSnare}
                >
                  <Text
                    style={[
                      styles.toggleButtonText,
                      audioSnap.draft.soundtrack.overworldLightSnare
                        ? styles.toggleTextOn
                        : styles.toggleTextOff,
                    ]}
                  >
                    {audioSnap.draft.soundtrack.overworldLightSnare ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="skoll/sound-waves" size={18} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Audio Studio &amp; Mixer</Text>
                    <Text style={styles.settingSubtext}>
                      {audioSnap.modifiedSections.length > 0
                        ? `${audioSnap.modifiedSections.length} customized section${audioSnap.modifiedSections.length === 1 ? '' : 's'}`
                        : 'EQ, synths, tracks & JSON export'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="options-audio-studio"
                  accessibilityRole="button"
                  style={[styles.toggleButton, styles.studioLaunchButton]}
                  onPress={() => setShowAudioStudio(true)}
                >
                  <Text style={styles.studioLaunchText}>MIXER</Text>
                </TouchableOpacity>
              </View>

              {/* ─── Controls & Walkthrough ─── */}
              <Text style={styles.groupHeading}>CONTROLS &amp; GUIDE</Text>

              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="lorc/light-bulb" size={20} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Guided Spotlights</Text>
                    <Text style={styles.settingSubtext}>
                      {spotlightState.disabledAll
                        ? 'Paused — turn on for step-by-step feature walkthroughs'
                        : `Active (${spotlightState.seenIds.length}/${SPOTLIGHT_CATALOG.length} seen)`}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="options-spotlight-guides-toggle"
                  accessibilityRole="switch"
                  accessibilityState={{ checked: !spotlightState.disabledAll }}
                  style={[
                    styles.toggleButton,
                    !spotlightState.disabledAll ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={() => {
                    triggerHaptic('light');
                    setGuidesResetDone(false);
                    const nextDisabled = !spotlightState.disabledAll;
                    if (spotlight) {
                      spotlight.setGuidesDisabled(nextDisabled);
                    } else {
                      SpotlightStorage.setDisabled(nextDisabled);
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.toggleButtonText,
                      !spotlightState.disabledAll ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                  >
                    {spotlightState.disabledAll ? 'OFF' : 'ON'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="lorc/open-book" size={20} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Reset Guided Spotlights</Text>
                    <Text style={styles.settingSubtext}>
                      {guidesResetDone
                        ? 'All guides reset — they will walk you through again!'
                        : 'Replay every combat & menu spotlight tutorial from scratch'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="options-spotlight-guides-reset"
                  accessibilityRole="button"
                  style={[styles.toggleButton, styles.actionOutlineButton]}
                  onPress={() => {
                    triggerHaptic('light');
                    SpotlightStorage.resetAll();
                    resetPrismTutorialCompleted();
                    setGuidesResetDone(true);
                  }}
                >
                  <Text style={styles.actionOutlineText}>
                    {guidesResetDone ? 'DONE' : 'RESET'}
                  </Text>
                </TouchableOpacity>
              </View>

              {Platform.OS === 'web' && (
                <View style={styles.settingRow}>
                  <View style={styles.settingLabel}>
                    <Icon name="lorc/gear-hammer" size={20} color={COLORS.slateCharcoal} noShadow />
                    <View style={styles.labelCol}>
                      <Text style={styles.settingText}>Keyboard Controls</Text>
                      <Text style={styles.settingSubtext}>Customize board hotkeys &amp; swap Confirm/Back</Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    testID="options-keyboard-controls"
                    accessibilityRole="button"
                    style={[styles.toggleButton, styles.actionOutlineButton]}
                    onPress={() => setShowKeybindings(true)}
                  >
                    <Text style={styles.actionOutlineText}>KEYS</Text>
                  </TouchableOpacity>
                </View>
              )}

              {onReplayWalkthrough && (
                <View style={styles.settingRow}>
                  <View style={styles.settingLabel}>
                    <Icon name="lorc/return-arrow" size={20} color={COLORS.slateCharcoal} noShadow />
                    <View style={styles.labelCol}>
                      <Text style={styles.settingText}>Replay 1-1 Walkthrough</Text>
                      <Text style={styles.settingSubtext}>Practice the opening guided level again</Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    testID="options-replay-walkthrough"
                    accessibilityRole="button"
                    style={[styles.toggleButton, styles.actionOutlineButton]}
                    onPress={() => {
                      onClose();
                      onReplayWalkthrough();
                    }}
                  >
                    <Text style={styles.actionOutlineText}>PLAY</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* ─── Save Backup Code ─── */}
              <Text style={styles.groupHeading}>SAVE BACKUP CODE</Text>

              <View style={styles.backupBox} testID="settings-save-backup">
                <View style={styles.backupHeader}>
                  <Icon name="lorc/scroll-unfurled" size={20} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Export or Restore Save</Text>
                    <Text style={styles.settingSubtext}>
                      Transfer Adventure &amp; Starfall Summit progress between browsers or devices
                    </Text>
                  </View>
                </View>

                <View style={styles.backupButtonsRow}>
                  <TouchableOpacity
                    testID="options-backup-export"
                    accessibilityRole="button"
                    style={[styles.backupBtn, styles.toggleButtonOn]}
                    onPress={handleExportBackup}
                  >
                    <Text style={[styles.toggleButtonText, styles.toggleTextOn]}>
                      {backupCopied ? 'COPIED CODE' : 'EXPORT CODE'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="options-backup-restore-toggle"
                    accessibilityRole="button"
                    style={[styles.backupBtn, styles.actionOutlineButton]}
                    onPress={() => {
                      setShowRestoreBox(v => !v);
                      setRestoreError(null);
                      setRestoreSuccess(false);
                    }}
                  >
                    <Text style={styles.actionOutlineText}>
                      {showRestoreBox ? 'HIDE RESTORE' : 'RESTORE CODE'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {backupCode && (
                  <View style={styles.backupCodeDisplay}>
                    <Text
                      testID="options-backup-code"
                      selectable
                      numberOfLines={3}
                      style={styles.backupCodeText}
                    >
                      {backupCode}
                    </Text>
                  </View>
                )}

                {showRestoreBox && (
                  <View style={styles.restorePanel}>
                    <TextInput
                      testID="options-backup-input"
                      value={restoreInput}
                      onChangeText={setRestoreInput}
                      placeholder="Paste NSHAPES1:... code here"
                      placeholderTextColor="#6B655D"
                      autoCapitalize="none"
                      autoCorrect={false}
                      multiline
                      style={styles.restoreInput}
                    />
                    <TouchableOpacity
                      testID="options-backup-import"
                      accessibilityRole="button"
                      style={[styles.backupBtn, styles.toggleButtonOn]}
                      onPress={handleImportBackup}
                    >
                      <Text style={[styles.toggleButtonText, styles.toggleTextOn]}>
                        APPLY BACKUP
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {restoreError && (
                  <Text testID="options-backup-error" style={styles.backupErrorText}>
                    {restoreError}
                  </Text>
                )}
                {restoreSuccess && (
                  <Text testID="options-backup-success" style={styles.backupSuccessText}>
                    Save restored cleanly! Previous save was backed up first.
                  </Text>
                )}
              </View>

              {/* ─── Privacy, Player ID & Reset ─── */}
              <Text style={styles.groupHeading}>DATA &amp; SUPPORT</Text>

              <View style={styles.settingRow}>
                <View style={[styles.settingLabel, { flex: 1 }]}>
                  <Icon name="delapouite/scroll-quill" size={20} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Feedback</Text>
                    <Text style={styles.settingSubtext}>
                      {addressedFeedbackCount > 0
                        ? `${addressedFeedbackCount} updated — tap to re-check!`
                        : 'Rate weapons, evolutions, passives & fighters'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="options-feedback-open"
                  accessibilityRole="button"
                  accessibilityLabel="Open Feedback Deck"
                  style={[styles.toggleButton, styles.toggleButtonOn]}
                  onPress={handleOpenFeedback}
                >
                  <Text style={[styles.toggleButtonText, styles.toggleTextOn]}>OPEN</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingRow}>
                <View style={[styles.settingLabel, { flex: 1 }]}>
                  <Icon name="lorc/bright-explosion" size={20} color="#D97706" noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Visual &amp; Sound FX</Text>
                    <Text style={styles.settingSubtext}>
                      {addressedFxFeedbackCount > 0
                        ? `${addressedFxFeedbackCount} FX updated — tap to inspect!`
                        : 'Grade looping weapon visuals, SFX & battle songs'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="options-fx-feedback-open"
                  accessibilityRole="button"
                  accessibilityLabel="Open Visual and Sound FX Grading Deck"
                  style={[styles.toggleButton, styles.toggleButtonOn]}
                  onPress={handleOpenFxFeedback}
                >
                  <Text style={[styles.toggleButtonText, styles.toggleTextOn]}>OPEN</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingRow} testID="options-dev-rewards-row">
                <View style={[styles.settingLabel, { flex: 1 }]}>
                  <Icon name="lorc/trophy" size={20} color="#D97706" noShadow />
                  <View style={styles.labelCol}>
                    <Text style={styles.settingText}>Victory &amp; Summit Studio</Text>
                    <Text style={styles.settingSubtext}>
                      Preview Adventure wins, Summit awards (1–8P), Highlight Reel &amp; Crew Photo
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="options-dev-rewards-open"
                  accessibilityRole="button"
                  accessibilityLabel="Open Victory and Summit Studio"
                  style={[styles.toggleButton, styles.toggleButtonOn]}
                  onPress={handleOpenRewardsStudio}
                >
                  <Text style={[styles.toggleButtonText, styles.toggleTextOn]}>OPEN</Text>
                </TouchableOpacity>
              </View>

              {typeof __DEV__ !== 'undefined' && __DEV__ && (
                <View style={styles.settingRow} testID="options-dev-fx-row">
                  <View style={[styles.settingLabel, { flex: 1 }]}>
                    <Icon name="lorc/gear-hammer" size={20} color={COLORS.slateCharcoal} noShadow />
                    <View style={styles.labelCol}>
                      <Text style={styles.settingText}>Weapon FX Studio</Text>
                      <Text style={styles.settingSubtext}>
                        Dev sandbox: trigger every weapon FX, cascade &amp; slow-mo
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    testID="options-dev-fx-open"
                    accessibilityRole="button"
                    accessibilityLabel="Open Weapon FX Dev Studio"
                    style={[styles.toggleButton, styles.toggleButtonOff]}
                    onPress={() => handleOpenDevRoute('/dev/fx')}
                  >
                    <Text style={[styles.toggleButtonText, styles.toggleTextOff]}>OPEN</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.settingRow}>
                <View style={styles.settingLabel}>
                  <Icon name="delapouite/chart" size={20} color={COLORS.slateCharcoal} noShadow />
                  <Text style={styles.settingText}>Gameplay Analytics</Text>
                </View>
                <TouchableOpacity
                  testID="options-analytics-toggle"
                  accessibilityRole="button"
                  accessibilityState={{ checked: analyticsOn }}
                  style={[
                    styles.toggleButton,
                    analyticsOn ? styles.toggleButtonOn : styles.toggleButtonOff,
                  ]}
                  onPress={handleToggleAnalytics}
                >
                  <Text
                    style={[
                      styles.toggleButtonText,
                      analyticsOn ? styles.toggleTextOn : styles.toggleTextOff,
                    ]}
                  >
                    {analyticsOn ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingRow} testID="options-username-row">
                <View style={[styles.settingLabel, { flex: 1 }]}>
                  <Icon name="delapouite/scroll-quill" size={20} color={COLORS.slateCharcoal} noShadow />
                  <View style={styles.labelCol}>
                    <View style={styles.usernameTitleRow}>
                      <Text style={styles.settingText}>Player Username</Text>
                      {!socialProfile?.hasCustomName && (
                        <View style={styles.usernameDefaultBadge}>
                          <Text style={styles.usernameDefaultBadgeText}>Default</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.settingSubtext} testID="options-username-value" numberOfLines={1}>
                      {socialProfile?.displayName ?? 'Not set yet'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  testID="options-edit-username"
                  accessibilityRole="button"
                  accessibilityLabel="Edit Player Username"
                  style={[styles.toggleButton, styles.toggleButtonOn]}
                  onPress={() => {
                    triggerHaptic('light');
                    setShowUsernameModal(true);
                  }}
                >
                  <Text style={[styles.toggleButtonText, styles.toggleTextOn]}>
                    {socialProfile?.hasCustomName ? 'EDIT' : 'SET'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingRow}>
                <View style={styles.labelCol}>
                  <Text style={styles.settingText}>Player ID</Text>
                  <Text style={styles.playerCodeText} testID="options-player-code">
                    {code}
                  </Text>
                </View>
                <TouchableOpacity
                  testID="options-copy-player-code"
                  accessibilityRole="button"
                  style={[styles.toggleButton, styles.toggleButtonOff]}
                  onPress={handleCopyCode}
                >
                  <Text style={[styles.toggleButtonText, styles.toggleTextOff]}>
                    {copiedCode ? 'COPIED' : 'COPY'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.legalLinksRow}>
                <TouchableOpacity
                  testID="options-privacy-link"
                  accessibilityRole="link"
                  style={styles.legalLinkButton}
                  onPress={() => openExternalUrl(storeConfig.privacyPolicyUrl)}
                >
                  <Text style={styles.legalLinkText}>Privacy Policy</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="options-support-link"
                  accessibilityRole="link"
                  style={styles.legalLinkButton}
                  onPress={() => openExternalUrl(storeConfig.supportUrl)}
                >
                  <Text style={styles.legalLinkText}>Support &amp; FAQ</Text>
                </TouchableOpacity>
              </View>

              {linkNotice && (
                <Text style={styles.linkNoticeText} testID="options-link-notice">
                  {linkNotice}
                </Text>
              )}

              {showReset && (
                <View style={styles.resetBlock}>
                  <View style={styles.resetHeaderRow}>
                    <View style={[styles.settingLabel, { flex: 1 }]}>
                      <Icon name="lorc/recycle" size={20} color={COLORS.redSurface} noShadow />
                      <View style={styles.labelCol}>
                        <Text style={styles.settingText}>Reset Game</Text>
                        <Text style={styles.resetSubtext}>
                          Erase all stars, unlocks &amp; saved progress
                        </Text>
                      </View>
                    </View>
                    {!confirmingReset && (
                      <TouchableOpacity
                        testID="options-reset-game"
                        accessibilityRole="button"
                        accessibilityLabel="Reset Game"
                        style={[
                          styles.toggleButton,
                          resetDone ? styles.resetDoneBadge : styles.resetOutlineButton,
                        ]}
                        onPress={() => {
                          setResetDone(false);
                          setConfirmingReset(true);
                        }}
                      >
                        {resetDone ? (
                          <View style={styles.resetDoneInline}>
                            <Icon name="lorc/checked-shield" size={14} color={COLORS.canvasWhite} noShadow />
                            <Text style={[styles.toggleButtonText, styles.toggleTextOn]}>DONE</Text>
                          </View>
                        ) : (
                          <Text style={[styles.toggleButtonText, styles.resetOutlineText]}>RESET</Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>

                  {confirmingReset && (
                    <View style={styles.confirmBox} testID="options-reset-confirm-box">
                      <Text style={styles.confirmWarningText}>
                        Start over from scratch? This permanently erases all Adventure stars, coins,
                        weapons, fighters, battle history, and saved runs.
                      </Text>
                      <View style={styles.confirmButtonsRow}>
                        <TouchableOpacity
                          testID="options-reset-cancel"
                          accessibilityRole="button"
                          style={[styles.confirmActionBtn, styles.toggleButtonOff]}
                          onPress={() => setConfirmingReset(false)}
                        >
                          <Text style={[styles.toggleButtonText, styles.toggleTextOff]}>CANCEL</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID="options-reset-confirm"
                          accessibilityRole="button"
                          style={[styles.confirmActionBtn, styles.dangerSolidButton]}
                          onPress={handleConfirmReset}
                        >
                          <Text style={[styles.toggleButtonText, styles.toggleTextOn]}>
                            START OVER
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {resetDone && !confirmingReset && (
                    <Text style={styles.resetDoneText} testID="options-reset-done">
                      All progress cleared — ready for a fresh start!
                    </Text>
                  )}
                </View>
              )}

              <Text style={styles.versionCaption} testID="options-version">
                TrioEvo v{displayStoreVersion} (build {displayBuildVersion}) · © 2026 PlayAid LLC
              </Text>
            </ScrollView>

              <View style={styles.doneBar}>
                <StitchedButton
                  testID="options-done"
                  variant="gold"
                  size="md"
                  fullWidth
                  label="DONE"
                  onPress={onClose}
                />
              </View>
              </Animated.View>
            </CorrugatedFrame>
          </Animated.View>
        </View>
      </MotionModal>

      <KeybindingSheet visible={showKeybindings} onClose={() => setShowKeybindings(false)} />
      <AudioStudioSheet visible={showAudioStudio} onClose={() => setShowAudioStudio(false)} />
      <UsernameModal
        visible={showUsernameModal}
        onClose={() => setShowUsernameModal(false)}
        testID="options-username-modal"
      />
    </>
  );
};

// ─── 1-Tap Pause Audio Pills (Drop-In for AdventureRun Pause & Camp) ────────

export interface PauseAudioPillsProps {
  /** Optional external handler for "All Settings". When omitted, mounts an inline SettingsSheet. */
  onOpenAllSettings?: () => void;
  /** Optional callback mirrored to Adventure `save.musicOn`. */
  onMusicChange?: (enabled: boolean) => void;
  /** Optional callback forwarded to built-in fallback SettingsSheet. */
  onReplayWalkthrough?: () => void;
  /** Optional controlled effects state forwarded to built-in fallback SettingsSheet. */
  effectsOn?: boolean;
  onToggleEffects?: () => void;
  /** Optional save-restored callback forwarded to built-in fallback SettingsSheet. */
  onSaveRestored?: () => void;
}

export const PauseAudioPills: React.FC<PauseAudioPillsProps> = ({
  onOpenAllSettings,
  onMusicChange,
  onReplayWalkthrough,
  effectsOn,
  onToggleEffects,
  onSaveRestored,
}) => {
  const [musicOn, setMusicOn] = useState(readMusicPref);
  const [sfxOn, setSfxOn] = useState(readSoundPref);
  const [hapticsOn, setHapticsOn] = useState(() => HapticsStorage.get());
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setMusicOn(readMusicPref());
    setSfxOn(readSoundPref());
    setHapticsOn(HapticsStorage.get());
    const unsubs = [
      typeof MusicStorage?.subscribe === 'function' ? MusicStorage.subscribe(setMusicOn) : undefined,
      typeof SoundStorage?.subscribe === 'function' ? SoundStorage.subscribe(setSfxOn) : undefined,
      HapticsStorage.subscribe(setHapticsOn),
    ];
    return () => {
      unsubs.forEach(u => u?.());
    };
  }, []);

  const toggleMusic = useCallback(() => {
    const next = !musicOn;
    setMusicOn(next);
    MusicStorage.set(next);
    if (typeof setMusicEnabled === 'function') {
      setMusicEnabled(next);
    }
    onMusicChange?.(next);
  }, [musicOn, onMusicChange]);

  const toggleSfx = useCallback(() => {
    if (!MusicStorage.hasValue()) {
      MusicStorage.set(musicOn);
    }
    const next = !sfxOn;
    setSfxOn(next);
    setAudioEnabled(next);
    SoundStorage.set(next);
    if (typeof setSfxOverride === 'function') {
      setSfxOverride(next);
    }
  }, [musicOn, sfxOn]);

  const toggleHaptics = useCallback(() => {
    const next = !hapticsOn;
    setHapticsOn(next);
    HapticsStorage.set(next);
    if (next) {
      void triggerHaptic('light');
    }
  }, [hapticsOn]);

  const handleOpenSettings = () => {
    if (onOpenAllSettings) {
      onOpenAllSettings();
    } else {
      setSheetOpen(true);
    }
  };

  return (
    <View style={pillStyles.wrap} testID="pause-audio-pills">
      <View style={pillStyles.row}>
        <TouchableOpacity
          testID="pause-toggle-music"
          accessibilityRole="button"
          accessibilityState={{ checked: musicOn }}
          accessibilityLabel={`Music ${musicOn ? 'on' : 'off'}`}
          onPress={toggleMusic}
          style={[pillStyles.pill, musicOn ? pillStyles.pillOn : pillStyles.pillOff]}
        >
          <Icon
            name="delapouite/harp"
            size={15}
            color={musicOn ? COLORS.canvasWhite : COLORS.slateCharcoal}
            noShadow
          />
          <Text style={[pillStyles.pillText, musicOn ? pillStyles.textOn : pillStyles.textOff]}>
            Music {musicOn ? 'ON' : 'OFF'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="pause-toggle-sfx"
          accessibilityRole="button"
          accessibilityState={{ checked: sfxOn }}
          accessibilityLabel={`Sound Effects ${sfxOn ? 'on' : 'off'}`}
          onPress={toggleSfx}
          style={[pillStyles.pill, sfxOn ? pillStyles.pillOn : pillStyles.pillOff]}
        >
          <Icon
            name="delapouite/sound-on"
            size={15}
            color={sfxOn ? COLORS.canvasWhite : COLORS.slateCharcoal}
            noShadow
          />
          <Text style={[pillStyles.pillText, sfxOn ? pillStyles.textOn : pillStyles.textOff]}>
            SFX {sfxOn ? 'ON' : 'OFF'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="pause-toggle-haptics"
          accessibilityRole="button"
          accessibilityState={{ checked: hapticsOn }}
          accessibilityLabel={`Haptics ${hapticsOn ? 'on' : 'off'}`}
          onPress={toggleHaptics}
          style={[pillStyles.pill, hapticsOn ? pillStyles.pillOn : pillStyles.pillOff]}
        >
          <Icon
            name="lorc/echo-ripples"
            size={15}
            color={hapticsOn ? COLORS.canvasWhite : COLORS.slateCharcoal}
            noShadow
          />
          <Text style={[pillStyles.pillText, hapticsOn ? pillStyles.textOn : pillStyles.textOff]}>
            Haptics {hapticsOn ? 'ON' : 'OFF'}
          </Text>
        </TouchableOpacity>
      </View>

      <SongSwitcherPill compact testID="pause-song-switcher" style={pillStyles.songSwitcher} />

      <TouchableOpacity
        testID="pause-all-settings"
        accessibilityRole="button"
        accessibilityLabel="All Settings"
        onPress={handleOpenSettings}
        style={pillStyles.allSettingsBtn}
      >
        <Icon name="lorc/gear-hammer" size={16} color={COLORS.deepOnyx} noShadow />
        <Text style={pillStyles.allSettingsText}>All Settings</Text>
      </TouchableOpacity>

      {!onOpenAllSettings && (
        <SettingsSheet
          visible={sheetOpen}
          onClose={() => setSheetOpen(false)}
          onMusicChange={onMusicChange}
          onReplayWalkthrough={onReplayWalkthrough}
          effectsOn={effectsOn}
          onToggleEffects={onToggleEffects}
          onSaveRestored={onSaveRestored}
          showReset={false}
        />
      )}
    </View>
  );
};

const pillStyles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pill: {
    flex: 1,
    minWidth: 92,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
  },
  pillOn: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  pillOff: {
    backgroundColor: PAPER.creamDeep,
    borderColor: PAPER.kraftDark,
  },
  pillText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '800',
  },
  textOn: {
    color: COLORS.canvasWhite,
  },
  textOff: {
    color: PAPER.ink,
  },
  songSwitcher: {
    width: '100%',
    minHeight: 42,
    borderRadius: 10,
    justifyContent: 'center',
  },
  allSettingsBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  allSettingsText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: PAPER.ink,
  },
});

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 10,
  },
  overlayBackdrop: {
    backgroundColor: 'rgba(24, 18, 14, 0.72)',
  },
  container: {
    width: '100%',
    maxWidth: 448,
    maxHeight: '94%',
  },
  frameOuter: {
    width: '100%',
  },
  frameInner: {
    flexShrink: 1,
    overflow: 'hidden',
  },
  scrollArea: {
    flexShrink: 1,
    minHeight: 0,
  },
  closeButton: {
    position: 'relative',
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: PAPER.walnut,
    borderWidth: 2,
    borderColor: PAPER.cream,
    justifyContent: 'center',
    alignItems: 'center',
    ...PAPER_SHADOW.sm,
  },
  closeButtonStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 19,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
  },
  closeFallbackText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: PAPER.cream,
  },
  content: {
    paddingHorizontal: 15,
    paddingVertical: 7,
  },
  groupHeading: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: PAPER.teal,
    marginTop: 6,
    marginBottom: 4,
  },
  groupHeadingFirst: {
    marginTop: 0,
  },
  sectionDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(92, 68, 44, 0.22)',
    marginTop: 4,
  },
  quickToggleGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 5,
  },
  quickToggleChip: {
    position: 'relative',
    flex: 1,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    ...PAPER_SHADOW.sm,
  },
  chipStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  chipStitchLight: {
    borderColor: PAPER.stitchLight,
  },
  chipStitchDark: {
    borderColor: PAPER.stitchDark,
  },
  quickToggleLabel: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
  },
  volumeSection: {
    paddingVertical: 1,
    gap: 2,
  },
  slimVolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 30,
  },
  slimVolDisabled: {
    opacity: 0.45,
  },
  paperSliderFlex: {
    flex: 1,
    minWidth: 0,
  },
  volTicketBadge: {
    minWidth: 44,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderColor: '#D6C6AC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slimVolValue: {
    textAlign: 'center',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  soundtrackSection: {
    marginTop: 5,
    gap: 3,
  },
  soundtrackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  soundtrackHeading: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.teal,
  },
  soundtrackChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 1,
  },
  songChip: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 31,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D4C3A8',
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  songChipSelected: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  songChipStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  songChipStitchSelected: {
    borderColor: PAPER.stitchLight,
  },
  songDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  songDotSelected: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
  },
  songChipTitle: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: PAPER.ink,
  },
  songChipTitleSelected: {
    color: COLORS.canvasWhite,
  },
  comfortChipsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(92, 68, 44, 0.2)',
  },
  comfortHalfChip: {
    position: 'relative',
    flex: 1,
    minHeight: 33,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    paddingHorizontal: 10,
    paddingVertical: 4,
    ...PAPER_SHADOW.sm,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(92, 68, 44, 0.2)',
  },
  settingRowNoBorder: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 3,
  },
  studioLaunchButton: {
    backgroundColor: PAPER.creamDeep,
    borderColor: PAPER.kraftDark,
  },
  studioLaunchText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: PAPER.ink,
  },
  settingLabel: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  labelCol: {
    flex: 1,
    minWidth: 0,
  },
  settingText: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '800',
    color: PAPER.ink,
  },
  settingSubtext: {
    fontFamily: BODY_FONT,
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '500',
    color: PAPER.inkMuted,
    marginTop: 1,
  },
  colorblindBlock: {
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(92, 68, 44, 0.2)',
    gap: 4,
  },
  previewStrip: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 12,
    borderWidth: 1.25,
    borderColor: '#D6C6AC',
    padding: 5,
  },
  previewCardsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  previewCardCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 2,
  },
  previewCardFrame: {
    width: '100%',
    height: 46,
  },
  previewFallbackCard: {
    flex: 1,
    borderRadius: RADIUS.module,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    gap: 4,
  },
  previewFallbackBadgeRow: {
    flexDirection: 'row',
    gap: 4,
  },
  previewFallbackBadge: {
    fontSize: 11,
    fontWeight: '900',
  },
  previewFallbackDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  previewCaption: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
    textAlign: 'center',
  },
  segmentedGroup: {
    flexDirection: 'row',
    backgroundColor: COLORS.paperBeige,
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    minWidth: 60,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  segmentBtnOn: {
    backgroundColor: COLORS.tealSurface,
  },
  segmentBtnOff: {
    backgroundColor: 'transparent',
  },
  segmentText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
  },
  toggleButton: {
    paddingHorizontal: 14,
    minHeight: 34,
    minWidth: 64,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  toggleButtonOn: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  toggleButtonOff: {
    backgroundColor: PAPER.creamDeep,
    borderColor: PAPER.kraftDark,
  },
  actionOutlineButton: {
    backgroundColor: PAPER.creamDeep,
    borderColor: PAPER.kraftDark,
  },
  actionOutlineText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  toggleButtonText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
  },
  toggleTextOn: {
    color: COLORS.canvasWhite,
  },
  toggleTextOff: {
    color: PAPER.ink,
  },
  backupBox: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 12,
    borderWidth: 1.25,
    borderColor: '#D6C6AC',
    padding: 10,
    gap: 8,
    marginBottom: 6,
  },
  backupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backupButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  backupBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.button,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backupCodeDisplay: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CFC8BD',
    padding: 8,
  },
  backupCodeText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    color: COLORS.deepOnyx,
  },
  restorePanel: {
    gap: 8,
  },
  restoreInput: {
    minHeight: 56,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    padding: 8,
    fontFamily: MONO_FONT,
    fontSize: 12,
    color: COLORS.deepOnyx,
    textAlignVertical: 'top',
  },
  backupErrorText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.redSurface,
  },
  backupSuccessText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.tealSurface,
  },
  usernameTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  usernameDefaultBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#D97706',
  },
  usernameDefaultBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
  },
  playerCodeText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    color: COLORS.slateCharcoal,
    marginTop: 2,
  },
  legalLinksRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.paperBeige,
  },
  legalLinkButton: {
    flex: 1,
    minHeight: 44,
    backgroundColor: COLORS.paperBeige,
    borderRadius: RADIUS.button,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legalLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.tealSurface,
  },
  resetBlock: {
    paddingVertical: 10,
    gap: 10,
  },
  resetHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  resetSubtext: {
    flexShrink: 1,
    fontSize: 11.5,
    color: COLORS.slateCharcoal,
    marginTop: 2,
  },
  resetOutlineButton: {
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderColor: COLORS.redSurface,
  },
  resetOutlineText: {
    color: COLORS.redSurface,
  },
  resetDoneBadge: {
    backgroundColor: COLORS.tealSurface,
  },
  resetDoneInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  confirmBox: {
    backgroundColor: '#FFF5F5',
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: COLORS.redSurface,
    padding: 12,
    gap: 10,
  },
  confirmWarningText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: COLORS.deepOnyx,
  },
  confirmButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmActionBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    borderRadius: RADIUS.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerSolidButton: {
    backgroundColor: COLORS.redSurface,
  },
  resetDoneText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.tealSurface,
  },
  linkNoticeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.tealSurface,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  versionCaption: {
    textAlign: 'center',
    fontSize: 11,
    color: COLORS.slateCharcoal,
    opacity: 0.65,
    paddingTop: 6,
    paddingBottom: 10,
  },
  doneBar: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 12,
  },
});

export default SettingsSheet;
