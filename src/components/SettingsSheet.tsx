/**
 * Unified Global Settings Sheet & 1-Tap `<PauseAudioPills>`.
 *
 * Consolidates Audio & Haptics, Visual Comfort, Colorblind Mode (with live 3-card preview),
 * Text Size, Audio Mixer, Controls & Guides, Save Backup Code, and Data & Support.
 */
import React, { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Image, Linking, PanResponder, Platform, ScrollView, StyleSheet, Text, TextInput,
  TouchableOpacity, View, type Insets, type LayoutChangeEvent, type StyleProp, type ViewStyle, useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Circle, Defs, Line, LinearGradient, Path, Pattern, Polygon, Rect, Stop, Svg } from 'react-native-svg';
import type { Card as CardType } from '@/types';
import { AnimatedDisclosure, TactilePressable } from '@/adventure/components/ui';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { copyToClipboard } from '@/utils/clipboard';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { getStoreConfig } from '@/utils/storeUrls';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { setMusicEnabled, setSfxOverride, unlockAudio } from '@/audio';
import { AudioConfigStore, SONG_CATALOG, SONG_IDS, useAudioConfig } from '@/audio/config';
import type { SongId } from '@/audio/types';
import { setAudioEnabled } from '@/utils/sounds';
import { triggerHaptic } from '@/utils/haptics';
import { HapticsStorage } from '@/utils/hapticsStorage';
import {
  DopamineMaxStorage, FIGHT_EFFECTS_STORAGE_KEY, FightEffectsStorage, ScreenFlashStorage, ScreenShakeStorage,
} from '@/utils/fxSettingsStorage';
import { scaleText, TEXT_SIZE_SCALES, TextSizeStorage, useTextScale, useTextSize, type TextSizeMode } from '@/utils/textSizeStorage';
import { ColorblindStorage, MusicStorage, SoundStorage, storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import {
  analyticsOptedOut, clearAnalyticsInspectorHistory, playerCode, setAnalyticsEnabled, startAnalytics,
} from '@/analytics/posthog';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { useFeedbackStore } from '@/feedback/store';
import { useWardrobe } from '@/context/WardrobeContext';
import { clearLoadoutPreset } from '@/adventure/loadoutPresets';
import {
  ADVENTURE_IMPORT_BACKUP_KEY, hydrateAdventureSave, resetAdventureSave, writeAdventureSave,
} from '@/adventure/save';
import * as saveShareModule from '@/adventure/saveShare';
import { exportFullSaveBackup, importFullSaveBackup } from '@/adventure/saveShare';
import {
  hydrateSpireMeta, hydrateSpireRun, resetSpireStorage, writeSpireMeta, writeSpireRun,
} from '@/spire/save';
import { SPOTLIGHT_CATALOG, SpotlightStorage, useSpotlightOptional } from '@/spotlight';
import { cardBgPatternMeta, cardColorCode, cardColorHex } from '@/utils/cardColors';
import { WEB_POINTER } from '@/utils/webStyle';
import { openRewardsStudio } from '@/dev/RewardsStudioHost';
import { useSocialProfile } from '@/social/profile';
import UsernameModal from '@/social/components/UsernameModal';
import { version as BUILD_VERSION } from '../../package.json';
import Icon, { type IconName } from './Icon';
import KeybindingSheet from './KeybindingSheet';
import { MotionModal } from './MotionModal';
import { CorrugatedFrame, PaperTitle } from './papercraft';
import { NineSlicePlate } from './papercraft/NineSlicePlate';
import { NB3_ASSETS } from './papercraft/nb3Assets';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from './papercraft/nb3BattleUiAssets';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from './papercraft/nb3HubAssets';
import { useModalMotion } from './ScreenTransition';
import { SongSwitcherPill } from './SongSwitcherPill';
import { AudioStudioSheet } from './audio-studio/AudioStudioSheet';

export { FIGHT_EFFECTS_STORAGE_KEY, FightEffectsStorage };

const SOUNDTRACK_PAPER_TONES = [
  { bg: PAPER.cream, border: '#D4C3A8' },
  { bg: '#F7E3E2', border: '#DFB6B4' },
  { bg: '#F7C998', border: '#D4985A' },
  { bg: '#DCECF7', border: '#A8C7DF' },
] as const;

const HIT_SLOP_STEP = { top: 10, bottom: 10, left: 8, right: 8 } as const;
const HIT_SLOP_CHIP = { top: 4, bottom: 4, left: 4, right: 4 } as const;
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const SPIRE_META_IMPORT_BACKUP_KEY = 'spire_v1_meta_pre_import';
const SPIRE_RUN_IMPORT_BACKUP_KEY = 'spire_v1_run_pre_import';
const FEEDBACK_RESET_KEYS = [
  'trioevo_item_feedback_entries_v1',
  'trioevo_item_feedback_pending_v1',
  'trioevo_item_feedback_author_v1',
] as const;

const isDevBuild = (): boolean => typeof __DEV__ !== 'undefined' && __DEV__;

interface SaveShareBackupHelpers {
  hasPreImportSaveBackup?: () => boolean;
  restorePreImportSaveBackup?: () => { ok: boolean; error?: string };
}

const hasLocalPreImportBackup = (): boolean => {
  const mod = saveShareModule as unknown as SaveShareBackupHelpers;
  if (typeof mod.hasPreImportSaveBackup === 'function') {
    try { return mod.hasPreImportSaveBackup(); } catch { /* fallback */ }
  }
  try {
    return Boolean(storage.getString(ADVENTURE_IMPORT_BACKUP_KEY) || storage.getString(SPIRE_META_IMPORT_BACKUP_KEY));
  } catch {
    return false;
  }
};

const restoreLocalPreImportBackup = (): { ok: boolean; error?: string } => {
  const mod = saveShareModule as unknown as SaveShareBackupHelpers;
  if (typeof mod.restorePreImportSaveBackup === 'function') {
    try { return mod.restorePreImportSaveBackup(); } catch { /* fallback */ }
  }
  try {
    const rawAdv = storage.getString(ADVENTURE_IMPORT_BACKUP_KEY);
    const rawMeta = storage.getString(SPIRE_META_IMPORT_BACKUP_KEY);
    const rawRun = storage.getString(SPIRE_RUN_IMPORT_BACKUP_KEY);
    if (!rawAdv && !rawMeta) return { ok: false, error: 'No previous save backup was found.' };
    let restoredAny = false;
    if (rawAdv) {
      const adv = hydrateAdventureSave(JSON.parse(rawAdv));
      if (adv) { writeAdventureSave(adv); restoredAny = true; }
    }
    if (rawMeta) {
      const meta = hydrateSpireMeta(JSON.parse(rawMeta));
      if (meta) { writeSpireMeta(meta); restoredAny = true; }
    }
    if (rawRun) {
      const run = hydrateSpireRun(JSON.parse(rawRun));
      if (run) writeSpireRun(run);
    }
    if (!restoredAny) return { ok: false, error: 'Could not read the previous save backup.' };
    safeStorageRemove(storage, ADVENTURE_IMPORT_BACKUP_KEY);
    safeStorageRemove(storage, SPIRE_META_IMPORT_BACKUP_KEY);
    safeStorageRemove(storage, SPIRE_RUN_IMPORT_BACKUP_KEY);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not restore the previous save backup.' };
  }
};

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const snapVol = (n: number): number => Number((Math.round(clamp01(n) / 0.05) * 0.05).toFixed(4));
const isSvgNode = (c: unknown): boolean => typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);

const CAN_RENDER_PREVIEW_SVG = isSvgNode(Svg) && isSvgNode(Path) && isSvgNode(Circle) && isSvgNode(Polygon);
const CAN_RENDER_FADE_SVG = isSvgNode(Svg) && isSvgNode(Defs) && isSvgNode(LinearGradient) && isSvgNode(Stop) && isSvgNode(Rect);
const HAS_PREVIEW_PATTERN = isSvgNode(Defs) && isSvgNode(Pattern) && isSvgNode(Line) && isSvgNode(Rect);

const readMusicPref = (): boolean => (typeof MusicStorage?.get === 'function' ? MusicStorage.get() : true);
const readSoundPref = (): boolean => (typeof SoundStorage?.get === 'function' ? SoundStorage.get() : true);
const readColorblindPref = (): boolean => (typeof ColorblindStorage?.get === 'function' ? ColorblindStorage.get() : false);

const FX_FEEDBACK_TYPES = new Set(['weapon_fx', 'board_fx', 'weapon_sfx', 'board_sfx']);

const SWATCH_PALETTES = {
  white: { bg: '#FAF6EE', border: '#D4C3A6', ledge: '#BFA988', badgeBg: 'rgba(58,43,32,0.08)' },
  mist: { bg: '#D9EFE9', border: '#9CC4BA', ledge: '#7BA89D', badgeBg: 'rgba(30,78,72,0.1)' },
  charcoal: { bg: '#383130', border: '#241F1E', ledge: '#1A1615', badgeBg: 'rgba(255,248,236,0.14)' },
} as const;

const PREVIEW_CARDS: readonly {
  id: 'white' | 'mist' | 'charcoal';
  card: CardType;
  stockLabel: string;
  colorLabel: string;
  cbTag: string;
}[] = [
  { id: 'white', card: { id: 'settings-preview-white', shape: 'oval', color: 'red', number: 1, shading: 'solid', background: 'white', selected: false }, stockLabel: 'White', colorLabel: 'Orange', cbTag: 'W · O' },
  { id: 'mist', card: { id: 'settings-preview-mist', shape: 'diamond', color: 'green', number: 2, shading: 'striped', background: 'beige', selected: false }, stockLabel: 'Mist', colorLabel: 'Blue', cbTag: 'M · B' },
  { id: 'charcoal', card: { id: 'settings-preview-charcoal', shape: 'squiggle', color: 'purple', number: 3, shading: 'open', background: 'charcoal', selected: false }, stockLabel: 'Charcoal', colorLabel: 'Purple', cbTag: 'D · P' },
];

// ─── Shared Audio / Haptics Hook ────────────────────────────────────────────

function useAudioHapticsPrefs(active: boolean, onMusicChange?: (enabled: boolean) => void) {
  const [musicOn, setMusicOn] = useState(readMusicPref);
  const [sfxOn, setSfxOn] = useState(readSoundPref);
  const [hapticsOn, setHapticsOn] = useState(() => HapticsStorage.get());

  useEffect(() => {
    if (!active) return;
    setMusicOn(readMusicPref());
    setSfxOn(readSoundPref());
    setHapticsOn(HapticsStorage.get());
    const unsubs = [
      typeof MusicStorage?.subscribe === 'function' ? MusicStorage.subscribe(setMusicOn) : undefined,
      typeof SoundStorage?.subscribe === 'function' ? SoundStorage.subscribe(setSfxOn) : undefined,
      HapticsStorage.subscribe(setHapticsOn),
    ];
    return () => { unsubs.forEach(u => u?.()); };
  }, [active]);

  const toggleMusic = useCallback(() => {
    const next = !musicOn;
    setMusicOn(next);
    MusicStorage.set(next);
    if (typeof setMusicEnabled === 'function') setMusicEnabled(next);
    if (next && typeof unlockAudio === 'function') unlockAudio();
    onMusicChange?.(next);
  }, [musicOn, onMusicChange]);

  const toggleSfx = useCallback(() => {
    if (!MusicStorage.hasValue()) MusicStorage.set(musicOn);
    const next = !sfxOn;
    setSfxOn(next);
    if (typeof setAudioEnabled === 'function') setAudioEnabled(next);
    SoundStorage.set(next);
    if (typeof setSfxOverride === 'function') setSfxOverride(next);
  }, [musicOn, sfxOn]);

  const toggleHaptics = useCallback(() => {
    const next = !hapticsOn;
    setHapticsOn(next);
    HapticsStorage.set(next);
    if (next) void triggerHaptic('light');
  }, [hapticsOn]);

  return { musicOn, sfxOn, hapticsOn, toggleMusic, toggleSfx, toggleHaptics };
}

// ─── Reusable Sub-Components ────────────────────────────────────────────────

const SettingsVolumeRow: React.FC<{
  label: string; value: number; disabled?: boolean; onChange: (val: number) => void; testID: string; textScale?: number;
}> = ({ label, value, disabled = false, onChange, testID, textScale = 1 }) => {
  const reducedMotion = useReducedMotion();
  const [trackW, setTrackW] = useState(140);
  const trackWRef = useRef(140);
  const draggingRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const ratio = clamp01(value);
  const pctText = `${Math.round(ratio * 100)}%`;
  const knobLeft = Math.min(Math.max(-1, ratio * trackW - 9), Math.max(0, trackW - 17));

  const fillScale = useSharedValue(ratio);
  const knobX = useSharedValue(knobLeft);
  const knobScale = useSharedValue(1);
  const prevRatioRef = useRef(ratio);

  useEffect(() => {
    const ratioChanged = prevRatioRef.current !== ratio;
    prevRatioRef.current = ratio;
    if (draggingRef.current || reducedMotion || !ratioChanged) {
      cancelAnimation(fillScale); cancelAnimation(knobX);
      fillScale.value = ratio;
      knobX.value = knobLeft;
    } else {
      fillScale.value = withTiming(ratio, { duration: MS.feedback, easing: EASE.ui });
      knobX.value = withTiming(knobLeft, { duration: MS.feedback, easing: EASE.ui });
    }
  }, [ratio, knobLeft, reducedMotion, fillScale, knobX]);

  useEffect(() => () => {
    cancelAnimation(fillScale); cancelAnimation(knobX); cancelAnimation(knobScale);
  }, [fillScale, knobX, knobScale]);

  const handleTrackLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) { trackWRef.current = w; setTrackW(w); }
  }, []);

  const updateFromX = useCallback((localX: number) => {
    if (disabled) return;
    onChangeRef.current(snapVol(localX / Math.max(1, trackWRef.current)));
  }, [disabled]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !disabled,
    onMoveShouldSetPanResponder: () => !disabled,
    onPanResponderGrant: (e) => {
      draggingRef.current = true;
      if (!reducedMotion) knobScale.value = withTiming(SCALE.pop, { duration: BTN_PRESS.pressInMs, easing: EASE.ui });
      updateFromX(e.nativeEvent.locationX);
    },
    onPanResponderMove: (e) => updateFromX(e.nativeEvent.locationX),
    onPanResponderRelease: () => {
      draggingRef.current = false;
      knobScale.value = reducedMotion ? 1 : withSpring(1, SPRING.snappy);
    },
    onPanResponderTerminate: () => {
      draggingRef.current = false;
      knobScale.value = reducedMotion ? 1 : withSpring(1, SPRING.snappy);
    },
  }), [disabled, reducedMotion, knobScale, updateFromX]);

  const fillAnimStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, fillScale.value) }] }));
  const knobAnimStyle = useAnimatedStyle(() => ({ transform: [{ translateX: knobX.value }, { scale: knobScale.value }] }));

  return (
    <View testID={testID} accessibilityRole="adjustable" accessibilityLabel={`${label} Volume`}
      accessibilityValue={{ min: 0, max: 1, now: ratio, text: pctText }}
      style={[styles.slimVolRow, disabled && styles.slimVolDisabled]}>
      <Text numberOfLines={1} style={[styles.slimVolLabel, { fontSize: scaleText(12.5, textScale) }]}>{label}</Text>
      <TactilePressable testID={`${testID}-dec`} accessibilityRole="button" accessibilityLabel={`Decrease ${label}`}
        disabled={disabled || ratio <= 0} hitSlop={HIT_SLOP_STEP}
        pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
        onPress={() => onChange(snapVol(ratio - 0.05))}
        style={[styles.slimStepBtn, (disabled || ratio <= 0) && styles.slimStepBtnDisabled]}>
        <View pointerEvents="none" style={styles.slimStepStitch} />
        <View style={styles.slimMinusBar} />
      </TactilePressable>
      <View testID={`${testID}-track`} onLayout={handleTrackLayout} {...panResponder.panHandlers}
        style={[!disabled && WEB_POINTER, styles.slimTrackTouch]}>
        <View style={styles.slimTrackOuter}>
          <Animated.View style={[styles.slimTrackFill, fillAnimStyle]} />
          <View pointerEvents="none" style={styles.slimTrackStitch} />
        </View>
        <Animated.View pointerEvents="none" style={[styles.slimKnobOuter, PAPER_SHADOW.sm, knobAnimStyle]}>
          <View style={styles.slimKnobBrass} />
        </Animated.View>
      </View>
      <TactilePressable testID={`${testID}-inc`} accessibilityRole="button" accessibilityLabel={`Increase ${label}`}
        disabled={disabled || ratio >= 1} hitSlop={HIT_SLOP_STEP}
        pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
        onPress={() => onChange(snapVol(ratio + 0.05))}
        style={[styles.slimStepBtn, (disabled || ratio >= 1) && styles.slimStepBtnDisabled]}>
        <View pointerEvents="none" style={styles.slimStepStitch} />
        <View style={styles.slimPlusWrap}>
          <View style={styles.slimMinusBar} />
          <View style={styles.slimPlusVertBar} />
        </View>
      </TactilePressable>
      <View style={styles.slimVolBadge}>
        <View pointerEvents="none" style={styles.slimVolBadgeStitch} />
        <Text testID={`${testID}-value`} style={[styles.slimVolValue, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{pctText}</Text>
      </View>
    </View>
  );
};

const SoundtrackFadeMask: React.FC = () => {
  const safeId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!CAN_RENDER_FADE_SVG) return null;
  return (
    <View pointerEvents="none" style={styles.soundtrackFadeMask}>
      <Svg width="100%" height="100%" viewBox="0 0 18 32" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`st-fade-${safeId}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={PAPER.cream} stopOpacity={0} />
            <Stop offset="1" stopColor={PAPER.cream} stopOpacity={0.96} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={18} height={32} fill={`url(#st-fade-${safeId})`} />
      </Svg>
    </View>
  );
};

const ColorblindPreviewSwatch: React.FC<{
  kind: 'white' | 'mist' | 'charcoal'; shapeColor: string; colorblindOn: boolean;
  cbCode: string; bgCode: string; bgBadgeText: string;
}> = ({ kind, shapeColor, colorblindOn, cbCode, bgCode, bgBadgeText }) => {
  const p = SWATCH_PALETTES[kind];
  return (
    <View style={[styles.swatchCard, { backgroundColor: p.bg, borderColor: p.border, borderBottomColor: p.ledge }]}>
      {colorblindOn && (
        <View style={styles.swatchBadgeRow}>
          <Text testID="card-colorblind-badge" style={[styles.swatchBadgeText, { color: shapeColor, backgroundColor: p.badgeBg }]}>{cbCode}</Text>
          <Text testID="card-bg-code-badge" style={[styles.swatchBadgeText, { color: kind === 'charcoal' ? '#FAF4E6' : bgBadgeText, backgroundColor: p.badgeBg }]}>{bgCode}</Text>
        </View>
      )}
      {CAN_RENDER_PREVIEW_SVG ? (
        <Svg width={66} height={28} viewBox="0 0 66 28">
          {kind === 'mist' && HAS_PREVIEW_PATTERN && (
            <Defs>
              <Pattern id="cb-mint-stripe" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
                <Line x1="0" y1="0" x2="0" y2="4" stroke={shapeColor} strokeWidth="1.6" />
              </Pattern>
            </Defs>
          )}
          {kind === 'white' && <Circle cx={33} cy={14} r={9.5} fill={shapeColor} stroke="#C9642A" strokeWidth={0.8} />}
          {kind === 'mist' && [0, 24].map((dx) => (
            <Polygon key={dx} points={`${21 + dx},4 ${12 + dx},24 ${30 + dx},24`}
              fill={HAS_PREVIEW_PATTERN ? 'url(#cb-mint-stripe)' : shapeColor}
              stroke={shapeColor} strokeWidth={1.8} strokeLinejoin="round" />
          ))}
          {kind === 'charcoal' && [0, 20, 40].map((dx) => (
            <Path key={dx} d={`M ${15 + dx} 4 L ${8 + dx} 15 H ${14 + dx} L ${11 + dx} 24 L ${20 + dx} 13 H ${14 + dx} Z`}
              fill="none" stroke={shapeColor} strokeWidth={1.7} strokeLinejoin="round" />
          ))}
        </Svg>
      ) : <View style={[styles.previewFallbackDot, { backgroundColor: shapeColor }]} />}
    </View>
  );
};

const ToggleChip: React.FC<{
  testID: string; icon: IconName; label: string; a11yLabel: string; active: boolean;
  onPress: () => void; style?: StyleProp<ViewStyle>; hitSlop?: Insets; textScale?: number;
}> = ({ testID, icon, label, a11yLabel, active, onPress, style, hitSlop = HIT_SLOP_CHIP, textScale = 1 }) => (
  <TactilePressable testID={testID} hitSlop={hitSlop} accessibilityRole="button"
    accessibilityState={{ checked: active }} accessibilityLabel={a11yLabel}
    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
    style={[styles.quickToggleChip, style, active ? styles.toggleButtonOn : styles.toggleButtonOff]}
    onPress={onPress}>
    <View pointerEvents="none" style={[styles.chipStitch, active ? styles.chipStitchLight : styles.chipStitchDark]} />
    <Icon name={icon} size={15} color={active ? COLORS.canvasWhite : COLORS.slateCharcoal} noShadow />
    <Text style={[styles.quickToggleLabel, { fontSize: scaleText(12, textScale) }, active ? styles.toggleTextOn : styles.toggleTextOff]} numberOfLines={1}>
      {label}
    </Text>
  </TactilePressable>
);

const SettingRow: React.FC<{
  icon?: IconName; iconSize?: number; iconColor?: string; title: string; subtitle?: string;
  subtitleTestID?: string; subtitleFontSize?: number; titleBadge?: string; noBorder?: boolean;
  rowTestID?: string; textScale?: number; right: React.ReactNode;
}> = ({
  icon, iconSize = 18, iconColor = COLORS.slateCharcoal, title, subtitle, subtitleTestID,
  subtitleFontSize, titleBadge, noBorder, rowTestID, textScale = 1, right,
}) => (
  <View style={noBorder ? styles.settingRowNoBorder : styles.settingRow} testID={rowTestID}>
    <View style={styles.settingLabel}>
      {icon && <Icon name={icon} size={iconSize} color={iconColor} noShadow />}
      <View style={styles.labelCol}>
        {titleBadge ? (
          <View style={styles.usernameTitleRow}>
            <Text style={[styles.settingText, { fontSize: scaleText(13.5, textScale) }]}>{title}</Text>
            <View style={styles.usernameDefaultBadge}>
              <Text style={[styles.usernameDefaultBadgeText, { fontSize: scaleText(11, textScale) }]}>{titleBadge}</Text>
            </View>
          </View>
        ) : <Text style={[styles.settingText, { fontSize: scaleText(13.5, textScale) }]}>{title}</Text>}
        {subtitle !== undefined && (
          <Text testID={subtitleTestID} numberOfLines={subtitleTestID === 'options-username-value' ? 1 : undefined}
            style={[styles.settingSubtext, { fontSize: subtitleFontSize ?? scaleText(11, textScale) }]}>
            {subtitle}
          </Text>
        )}
      </View>
    </View>
    {right}
  </View>
);

const ToggleBtn: React.FC<{
  testID: string; on: boolean; onPress: () => void; label?: string; role?: 'button' | 'switch';
  a11yLabel?: string; stitched?: boolean; hitSlop?: Insets; letterSpacing?: number; textScale?: number;
}> = ({ testID, on, onPress, label, role = 'button', a11yLabel, stitched, hitSlop = HIT_SLOP_CHIP, letterSpacing, textScale = 1 }) => (
  <TactilePressable testID={testID} hitSlop={hitSlop} accessibilityRole={role}
    accessibilityState={label === undefined ? { checked: on } : undefined}
    accessibilityLabel={a11yLabel}
    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
    style={[styles.toggleButton, on ? styles.toggleButtonOn : styles.toggleButtonOff]}
    onPress={onPress}>
    {stitched && <View pointerEvents="none" style={[styles.chipStitch, on ? styles.chipStitchLight : styles.chipStitchDark]} />}
    <Text style={[styles.toggleButtonText, { fontSize: scaleText(12.5, textScale) }, on ? styles.toggleTextOn : styles.toggleTextOff, letterSpacing ? { letterSpacing } : undefined]}>
      {label ?? (on ? 'ON' : 'OFF')}
    </Text>
  </TactilePressable>
);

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

export const SettingsSheet: React.FC<SettingsSheetProps> = (props) => {
  const [mounted, setMounted] = useState(props.visible);
  useEffect(() => { if (props.visible && !mounted) setMounted(true); }, [props.visible, mounted]);
  if (!mounted && !props.visible) return null;
  return <SettingsSheetBody {...props} />;
};

const SettingsSheetBody: React.FC<SettingsSheetProps> = ({
  visible, onClose, onResetGame, effectsOn: controlledEffectsOn,
  onToggleEffects: controlledOnToggleEffects, onMusicChange, onReplayWalkthrough,
  onSaveRestored, showReset = true,
}) => {
  const osReducedMotion = useReducedMotion();
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { height: winH } = useWindowDimensions();
  const maxInnerSheetH = Math.max(260, Math.min(626, Math.floor((winH - insets.top - insets.bottom - 24) * 0.89) - 18));
  const storeConfig = getStoreConfig();
  const displayBuildVersion = storeConfig.buildVersion ?? BUILD_VERSION;

  const { musicOn: musicEnabled, sfxOn: soundEnabled, hapticsOn: hapticsEnabled,
    toggleMusic, toggleSfx, toggleHaptics } = useAudioHapticsPrefs(visible, onMusicChange);

  const [localEffectsOn, setLocalEffectsOn] = useState(() => FightEffectsStorage.get());
  const [dopamineMaxEnabled, setDopamineMax] = useState(() => DopamineMaxStorage.get());
  const [shakeEnabled, setShakeEnabled] = useState(() => ScreenShakeStorage.get());
  const [flashEnabled, setFlashEnabled] = useState(() => ScreenFlashStorage.get());
  const [colorblindOn, setColorblindOn] = useState(readColorblindPref);
  const textSize = useTextSize();
  const liveTextScale = useTextScale();
  const wardrobe = useWardrobe();
  const devEnabled = isDevBuild();

  const [showKeybindings, setShowKeybindings] = useState(false);
  const [showAudioStudio, setShowAudioStudio] = useState(false);
  const [showUsernameModal, setShowUsernameModal] = useState(false);
  const audioSnap = useAudioConfig();
  const spotlight = useSpotlightOptional();
  const [spotlightState, setSpotlightState] = useState(() => SpotlightStorage.get());
  const [guidesResetDone, setGuidesResetDone] = useState(false);
  const [analyticsOn, setAnalyticsOn] = useState(() => !analyticsOptedOut());
  const [copiedCode, setCopiedCode] = useState(false);
  const [backupCode, setBackupCode] = useState<string | null>(null);
  const [backupCopied, setBackupCopied] = useState(false);
  const [showRestoreBox, setShowRestoreBox] = useState(false);
  const [restoreInput, setRestoreInput] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState(false);
  const [hasPreImportBackup, setHasPreImportBackup] = useState(() => hasLocalPreImportBackup());
  const [preImportRestored, setPreImportRestored] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);

  useEffect(() => SpotlightStorage.subscribe(setSpotlightState), []);

  useEffect(() => {
    if (!visible) { setShowKeybindings(false); setShowAudioStudio(false); setShowUsernameModal(false); return; }
    setLocalEffectsOn(FightEffectsStorage.get());
    setDopamineMax(DopamineMaxStorage.get());
    setShakeEnabled(ScreenShakeStorage.get());
    setFlashEnabled(ScreenFlashStorage.get());
    setColorblindOn(readColorblindPref());
    setAnalyticsOn(!analyticsOptedOut());
    setCopiedCode(false); setBackupCode(null); setBackupCopied(false);
    setShowRestoreBox(false); setRestoreInput(''); setRestoreError(null); setRestoreSuccess(false);
    setHasPreImportBackup(hasLocalPreImportBackup()); setPreImportRestored(false);
    setConfirmingReset(false); setResetDone(false); setGuidesResetDone(false); setLinkNotice(null);
    const unsubs = [
      FightEffectsStorage.subscribe(setLocalEffectsOn),
      DopamineMaxStorage.subscribe(setDopamineMax),
      ScreenShakeStorage.subscribe(setShakeEnabled),
      ScreenFlashStorage.subscribe(setFlashEnabled),
      typeof ColorblindStorage?.subscribe === 'function' ? ColorblindStorage.subscribe(setColorblindOn) : undefined,
    ];
    return () => { unsubs.forEach(u => u?.()); };
  }, [visible]);

  useKeyboardNav({ enabled: visible && !showKeybindings && !showAudioStudio && !showUsernameModal, priority: KEY_PRIORITY.MODAL, onCancel: onClose });

  const effectiveEffectsOn = controlledEffectsOn !== undefined ? controlledEffectsOn : localEffectsOn;
  const withAudioUnlock = (fn: () => void) => () => { if (typeof unlockAudio === 'function') unlockAudio(); fn(); };

  const handleToggleEffects = () => {
    const next = !effectiveEffectsOn;
    setLocalEffectsOn(next);
    FightEffectsStorage.set(next);
    controlledOnToggleEffects?.();
  };

  const togglePref = (cur: boolean, setter: (v: boolean) => void, storage: { set: (v: boolean) => void }) => () => {
    const next = !cur; setter(next); storage.set(next);
  };

  const handleExportBackup = async () => {
    const exported = exportFullSaveBackup();
    setBackupCode(exported); setRestoreError(null); setRestoreSuccess(false);
    setBackupCopied(await copyToClipboard(exported));
  };

  const handleImportBackup = () => {
    setRestoreError(null); setRestoreSuccess(false); setPreImportRestored(false);
    const res = importFullSaveBackup(restoreInput);
    if (!res.ok) { setRestoreError(res.error); return; }
    setRestoreSuccess(true); setRestoreInput(''); setShowRestoreBox(false);
    setHasPreImportBackup(hasLocalPreImportBackup());
    onSaveRestored?.();
  };

  const handleRestorePreviousSave = () => {
    setRestoreError(null); setRestoreSuccess(false);
    const res = restoreLocalPreImportBackup();
    if (!res.ok) { setRestoreError(res.error ?? 'Could not restore previous save.'); return; }
    setPreImportRestored(true);
    setHasPreImportBackup(hasLocalPreImportBackup());
    onSaveRestored?.();
  };

  const handleConfirmReset = () => {
    resetAdventureSave();
    resetSpireStorage();
    SpotlightStorage.resetAll();
    wardrobe.resetAll();
    clearLoadoutPreset(0);
    clearLoadoutPreset(1);
    clearLoadoutPreset(2);
    clearAnalyticsInspectorHistory();
    for (const key of FEEDBACK_RESET_KEYS) safeStorageRemove(storage, key);
    setConfirmingReset(false); setResetDone(true);
    onResetGame?.();
  };

  const openExternalUrl = (url: string) => {
    setLinkNotice(null);
    void Promise.resolve(Linking.openURL(url)).catch(async () => {
      const copied = await copyToClipboard(url);
      setLinkNotice(copied ? 'Could not open browser — link copied to clipboard.' : `Could not open browser. Visit: ${url}`);
    });
  };

  const handleOpenDevRoute = (href: '/dev/rewards' | '/dev/fx' | '/dev') => {
    onClose();
    try {
      const mod = require('expo-router') as { router?: { push?: (path: string) => void } };
      mod?.router?.push?.(href);
    } catch { /* Ignore outside Expo Router host */ }
  };

  const code = playerCode();
  const socialProfile = useSocialProfile();
  const { openFeedbackDeck, openFxFeedbackDeck } = useItemFeedback();
  const feedbackEntries = Object.values(useFeedbackStore().entriesByKey);
  const addressedFeedbackCount = feedbackEntries.filter(e => e.status === 'addressed' && !FX_FEEDBACK_TYPES.has(e.targetType)).length;
  const addressedFxFeedbackCount = feedbackEntries.filter(e => e.status === 'addressed' && FX_FEEDBACK_TYPES.has(e.targetType)).length;
  const textScale = liveTextScale || TEXT_SIZE_SCALES[textSize];

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, { travelY: 32, sheet: true });
  if (!rendered && !showKeybindings && !showAudioStudio && !showUsernameModal) return null;

  const subOpen = showKeybindings || showAudioStudio || showUsernameModal;
  const soundtrack = audioSnap.draft.soundtrack;

  return (
    <>
      <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={subOpen ? undefined : onClose}>
        <View
          style={[styles.overlay, {
            paddingTop: Math.max(10, insets.top + 8), paddingBottom: Math.max(10, insets.bottom + 8),
            paddingLeft: Math.max(10, insets.left), paddingRight: Math.max(10, insets.right),
          }]}
          testID="settings-sheet" pointerEvents={closing ? 'none' : 'auto'}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.overlayBackdrop, backdropStyle]} />
          <Animated.View style={[styles.container, panelStyle]}>
            <CorrugatedFrame framePadding={7} corrugatedDepth={6} innerTone="cream" stitched showStackedPages={false}
              style={styles.frameOuter} innerStyle={[styles.frameInner, { maxHeight: maxInnerSheetH }]}>
              <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.briefingSheetCream} slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
                edgeWidth={{ top: 18, right: 18, bottom: 20, left: 18 }} />

              <View style={styles.clothHeader}>
                <NineSlicePlate source={NB3_HUB_ASSETS.pillTeal} slice={NB3_HUB_SLICES.pillTeal.slice}
                  edgeWidth={{ top: 8, right: 12, bottom: 10, left: 12 }} />
                <View style={styles.headerLeftGroup}>
                  <Image source={NB3_ASSETS.homeTileGear} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 34, height: 34 }} />
                  <PaperTitle text="SETTINGS" size={22} align="left" color={PAPER.stickerWhite} outlineColor="#0E3B35"
                    extrudeColor="#0A2B26" outlineWidth={2.8} extrudeDepth={2} style={styles.headerTitlePaper} />
                </View>
                <View style={styles.closeSlotWrap}>
                  <TactilePressable testID="options-close" onPress={onClose} accessibilityRole="button"
                    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                    accessibilityLabel="Close Settings" style={styles.closeButton}>
                    <Image source={NB3_BATTLE_UI_ASSETS.briefingCloseBtn} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 36, height: 36 }} />
                  </TactilePressable>
                </View>
              </View>

              <Animated.View style={[{ flexShrink: 1, minHeight: 0 }, contentStyle]}>
                <ScrollView style={styles.scrollArea} contentContainerStyle={styles.content} bounces={false}>
                  <Text style={[styles.groupHeading, styles.groupHeadingFirst, { fontSize: scaleText(11, textScale) }]}>AUDIO &amp; TOUCH</Text>
                  <View style={styles.quickToggleGrid}>
                    <ToggleChip testID="options-music-toggle" icon="delapouite/harp" label="Music" textScale={textScale}
                      a11yLabel={`Music ${musicEnabled ? 'on' : 'off'}`} active={musicEnabled} onPress={toggleMusic} />
                    <ToggleChip testID="options-sfx-toggle" icon="delapouite/sound-on" label="SFX" textScale={textScale}
                      a11yLabel={`Sound Effects ${soundEnabled ? 'on' : 'off'}`} active={soundEnabled} onPress={toggleSfx} />
                    <ToggleChip testID="options-haptics-toggle" icon="lorc/echo-ripples" label="Haptics" textScale={textScale}
                      a11yLabel={`Haptics ${hapticsEnabled ? 'on' : 'off'}`} active={hapticsEnabled} onPress={toggleHaptics} />
                  </View>

                  <View style={styles.volumeSection} testID="options-volume-sliders">
                    {([
                      ['master', 'Master', false],
                      ['music', 'Music', !musicEnabled],
                      ['sfx', 'SFX', !soundEnabled],
                      ['ambience', 'Ambience', !musicEnabled && !soundEnabled],
                    ] as const).map(([key, lbl, dis]) => (
                      <SettingsVolumeRow key={key} testID={`options-vol-${key}`} label={lbl} textScale={textScale}
                        value={audioSnap.draft.volumes[key]} disabled={dis}
                        onChange={(v) => AudioConfigStore.setVolume(key, v, { persist: true })} />
                    ))}
                  </View>

                  <View style={styles.soundtrackSection} testID="settings-soundtrack-section">
                    <View style={styles.soundtrackHeader}>
                      <Icon name="delapouite/harp" size={14} color="#176057" noShadow />
                      <Text style={[styles.soundtrackHeading, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>SOUNDTRACK</Text>
                    </View>
                    <View style={styles.soundtrackScrollWrap}>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.soundtrackChipRow}>
                        {SONG_IDS.map((id, idx) => {
                          const meta = SONG_CATALOG[id];
                          const selected = soundtrack.activeSong === id;
                          const tone = SOUNDTRACK_PAPER_TONES[idx % SOUNDTRACK_PAPER_TONES.length];
                          return (
                            <TactilePressable key={id} testID={`settings-song-${id}`} accessibilityRole="button"
                              hitSlop={HIT_SLOP_CHIP} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                              accessibilityState={{ selected }} accessibilityLabel={`${meta.title}, ${meta.bpm} BPM, ${meta.genre}`}
                              onPress={withAudioUnlock(() => AudioConfigStore.setActiveSong(id as SongId, { persist: true }))}
                              style={[styles.songChip, !selected && { backgroundColor: tone.bg, borderColor: tone.border }, selected && styles.songChipSelected]}>
                              <View pointerEvents="none" style={[styles.songChipStitch, selected && styles.songChipStitchSelected]} />
                              <View style={[styles.songDot, { backgroundColor: meta.accentHex }, selected && styles.songDotSelected]} />
                              <Text style={[styles.songChipTitle, { fontSize: scaleText(11.5, textScale) }, selected && styles.songChipTitleSelected]} numberOfLines={1}>{meta.title}</Text>
                            </TactilePressable>
                          );
                        })}
                      </ScrollView>
                      <SoundtrackFadeMask />
                    </View>
                  </View>

                  <View style={styles.sectionDivider} />
                  <View style={styles.groupHeadingRow}>
                    <Text style={[styles.groupHeading, { fontSize: scaleText(11, textScale) }]}>VISUAL COMFORT</Text>
                    {Svg && Path ? (
                      <View pointerEvents="none" style={styles.headingSparkles}>
                        <Svg width={15} height={14} viewBox="0 0 15 14">
                          <Path d="M 5 1 Q 5.6 4.4 9 5 Q 5.6 5.6 5 9 Q 4.4 5.6 1 5 Q 4.4 4.4 5 1 Z" fill="#B9A68B" />
                          <Path d="M 11.5 6.2 Q 11.9 8.6 14.3 9 Q 11.9 9.4 11.5 11.8 Q 11.1 9.4 8.7 9 Q 11.1 8.6 11.5 6.2 Z" fill="#CBB99F" />
                        </Svg>
                      </View>
                    ) : null}
                  </View>

                  <SettingRow icon="delapouite/sparkles" title="Fight Effects" textScale={textScale}
                    subtitle={osReducedMotion ? 'OS Reduced Motion detected — calm visuals stay active' : undefined}
                    right={<ToggleBtn testID="options-effects-toggle" on={effectiveEffectsOn} onPress={handleToggleEffects} stitched textScale={textScale} />} />

                  <SettingRow icon="lorc/bright-explosion" title="Dopamine Max" textScale={textScale}
                    subtitle="Vivid weapon destruction & particle bursts right after each match"
                    right={<ToggleBtn testID="settings-dopamine-max-toggle" role="switch" hitSlop={HIT_SLOP_CHIP}
                      a11yLabel={`Dopamine Max ${dopamineMaxEnabled ? 'on' : 'off'}`} on={dopamineMaxEnabled} stitched textScale={textScale}
                      onPress={togglePref(dopamineMaxEnabled, setDopamineMax, DopamineMaxStorage)} />} />

                  <View style={styles.comfortChipsRow}>
                    <ToggleChip testID="options-shake-toggle" icon="lorc/big-wave" label={`Shake ${shakeEnabled ? 'ON' : 'OFF'}`}
                      a11yLabel={`Screen Shake ${shakeEnabled ? 'on' : 'off'}`} active={shakeEnabled} textScale={textScale}
                      onPress={togglePref(shakeEnabled, setShakeEnabled, ScreenShakeStorage)}
                      hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }} style={{ paddingHorizontal: 8 }} />
                    <ToggleChip testID="options-flash-toggle" icon="lorc/sun" label={`Flash ${flashEnabled ? 'ON' : 'OFF'}`}
                      a11yLabel={`Screen Flash ${flashEnabled ? 'on' : 'off'}`} active={flashEnabled} textScale={textScale}
                      onPress={togglePref(flashEnabled, setFlashEnabled, ScreenFlashStorage)}
                      hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }} style={{ paddingHorizontal: 8 }} />
                  </View>

                  <View style={styles.colorblindBlock}>
                    <SettingRow noBorder icon="lorc/spectacles" title="Colorblind Mode" textScale={textScale}
                      subtitle="High-contrast palette + O/B/P color & W/M/D stock (White, Mist, Dark) tags"
                      right={<ToggleBtn testID="options-colorblind-toggle" on={colorblindOn} textScale={textScale}
                        onPress={togglePref(colorblindOn, setColorblindOn, ColorblindStorage)} />} />
                    <View style={styles.previewStrip} testID="settings-colorblind-preview">
                      <View style={styles.previewCardsRow}>
                        {PREVIEW_CARDS.map(item => {
                          const shapeHex = cardColorHex(item.card.color, item.card.background, colorblindOn);
                          const bgMeta = cardBgPatternMeta(item.card.background, colorblindOn);
                          return (
                            <View key={item.id} style={styles.previewCardCol}>
                              <View style={styles.previewCardFrame} pointerEvents="none">
                                <ColorblindPreviewSwatch kind={item.id} shapeColor={shapeHex} colorblindOn={colorblindOn}
                                  cbCode={cardColorCode(item.card.color, colorblindOn)} bgCode={bgMeta.code} bgBadgeText={bgMeta.badgeText} />
                              </View>
                              <Text style={[styles.previewCaption, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
                                {colorblindOn ? item.cbTag : `${item.stockLabel} · ${item.colorLabel}`}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                      <Text testID="settings-colorblind-legend" style={[styles.previewLegend, { fontSize: scaleText(11, textScale) }]}>
                        Stock: W = White · M = Mist · D = Dark   |   Ink: O = Orange · B = Blue · P = Purple
                      </Text>
                    </View>
                  </View>

                  <SettingRow icon="lorc/open-book" title="Text Size" subtitle="Sample: Match 3 cards to fire your weapons!" textScale={textScale}
                    subtitleTestID="options-text-size-sample" subtitleFontSize={scaleText(11.5, textScale)}
                    right={
                      <View style={styles.segmentedGroup}>
                        {(['normal', 'large'] as const).map((sz: TextSizeMode) => {
                          const sel = textSize === sz;
                          return (
                            <TouchableOpacity key={sz} testID={`options-text-size-${sz}`} accessibilityRole="button"
                              accessibilityState={{ selected: sel }} onPress={() => TextSizeStorage.set(sz)}
                              style={[styles.segmentBtn, sel ? styles.segmentBtnOn : styles.segmentBtnOff]}>
                              <Text style={[styles.segmentText, { fontSize: scaleText(12, textScale) }, sel ? styles.toggleTextOn : styles.toggleTextOff]}>
                                {sz === 'normal' ? 'Normal' : 'Large'}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    } />

                  <Text style={[styles.groupHeading, { fontSize: scaleText(11, textScale) }]}>AUDIO MIXER</Text>
                  <SettingRow icon="skoll/sound-waves" title="Dynamic Pitch Shifts" subtitle="Lift key during hot streaks & evolutions" textScale={textScale}
                    right={<ToggleBtn testID="settings-toggle-pitch-shift" role="switch" on={soundtrack.dynamicPitchShift} textScale={textScale}
                      onPress={withAudioUnlock(() => AudioConfigStore.setDynamicPitchShift(!soundtrack.dynamicPitchShift, { persist: true }))} />} />
                  <SettingRow icon="delapouite/drum" title="Overworld Light Snare" subtitle="Soft brush snare on calm screens" textScale={textScale}
                    right={<ToggleBtn testID="settings-toggle-overworld-snare" role="switch" on={soundtrack.overworldLightSnare} textScale={textScale}
                      onPress={withAudioUnlock(() => AudioConfigStore.setOverworldLightSnare(!soundtrack.overworldLightSnare, { persist: true }))} />} />
                  {devEnabled && (
                    <SettingRow icon="skoll/sound-waves" title="Audio Studio & Mixer" textScale={textScale}
                      subtitle={audioSnap.modifiedSections.length > 0
                        ? `${audioSnap.modifiedSections.length} customized section${audioSnap.modifiedSections.length === 1 ? '' : 's'}`
                        : 'EQ, synths, tracks & JSON export'}
                      right={<ToggleBtn testID="options-audio-studio" on={false} label="MIXER" letterSpacing={0.5} textScale={textScale}
                        onPress={() => setShowAudioStudio(true)} />} />
                  )}

                  <Text style={[styles.groupHeading, { fontSize: scaleText(11, textScale) }]}>CONTROLS &amp; GUIDE</Text>
                  <SettingRow icon="lorc/light-bulb" iconSize={20} title="Guided Spotlights" textScale={textScale}
                    subtitle={spotlightState.disabledAll
                      ? 'Paused — turn on for step-by-step feature walkthroughs'
                      : `Active (${spotlightState.seenIds.length}/${SPOTLIGHT_CATALOG.length} seen)`}
                    right={<ToggleBtn testID="options-spotlight-guides-toggle" role="switch" on={!spotlightState.disabledAll} textScale={textScale}
                      onPress={() => {
                        triggerHaptic('light'); setGuidesResetDone(false);
                        const nextDisabled = !spotlightState.disabledAll;
                        if (spotlight) spotlight.setGuidesDisabled(nextDisabled);
                        else SpotlightStorage.setDisabled(nextDisabled);
                      }} />} />
                  <SettingRow icon="lorc/open-book" iconSize={20} title="Reset Guided Spotlights" textScale={textScale}
                    subtitle={guidesResetDone ? 'All guides reset — they will walk you through again!' : 'Replay every combat & menu spotlight tutorial from scratch'}
                    right={<ToggleBtn testID="options-spotlight-guides-reset" on={false} label={guidesResetDone ? 'DONE' : 'RESET'} textScale={textScale}
                      onPress={() => { triggerHaptic('light'); SpotlightStorage.resetAll(); setGuidesResetDone(true); }} />} />
                  {Platform.OS === 'web' && (
                    <SettingRow icon="lorc/gear-hammer" iconSize={20} title="Keyboard Controls" subtitle="Customize board hotkeys & swap Confirm/Back" textScale={textScale}
                      right={<ToggleBtn testID="options-keyboard-controls" on={false} label="KEYS" textScale={textScale} onPress={() => setShowKeybindings(true)} />} />
                  )}
                  {onReplayWalkthrough && (
                    <SettingRow icon="lorc/return-arrow" iconSize={20} title="Replay 1-1 Walkthrough" subtitle="Practice the opening guided level again" textScale={textScale}
                      right={<ToggleBtn testID="options-replay-walkthrough" on={false} label="PLAY" textScale={textScale} onPress={() => { onClose(); onReplayWalkthrough(); }} />} />
                  )}

                  <Text style={[styles.groupHeading, { fontSize: scaleText(11, textScale) }]}>SAVE BACKUP CODE</Text>
                  <View style={styles.backupBox} testID="settings-save-backup">
                    <View style={styles.backupHeader}>
                      <Icon name="lorc/scroll-unfurled" size={20} color={COLORS.slateCharcoal} noShadow />
                      <View style={styles.labelCol}>
                        <Text style={[styles.settingText, { fontSize: scaleText(13.5, textScale) }]}>Export or Restore Save</Text>
                        <Text style={[styles.settingSubtext, { fontSize: scaleText(11, textScale) }]}>Transfer Adventure &amp; Starfall Summit progress between browsers or devices</Text>
                      </View>
                    </View>
                    <View style={styles.backupButtonsRow}>
                      <TouchableOpacity testID="options-backup-export" accessibilityRole="button"
                        style={[styles.backupBtn, styles.toggleButtonOn]} onPress={handleExportBackup}>
                        <Text style={[styles.toggleButtonText, { fontSize: scaleText(12.5, textScale) }, styles.toggleTextOn]}>{backupCopied ? 'COPIED CODE' : 'EXPORT CODE'}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity testID="options-backup-restore-toggle" accessibilityRole="button"
                        style={[styles.backupBtn, styles.toggleButtonOff]}
                        onPress={() => { setShowRestoreBox(v => !v); setRestoreError(null); setRestoreSuccess(false); setPreImportRestored(false); }}>
                        <Text style={[styles.toggleButtonText, { fontSize: scaleText(12.5, textScale) }, styles.toggleTextOff]}>{showRestoreBox ? 'HIDE RESTORE' : 'RESTORE CODE'}</Text>
                      </TouchableOpacity>
                    </View>
                    {hasPreImportBackup && (
                      <TouchableOpacity testID="options-backup-restore-previous" accessibilityRole="button"
                        style={[styles.backupBtn, styles.restorePrevBtn]} onPress={handleRestorePreviousSave}>
                        <Text style={[styles.toggleButtonText, { fontSize: scaleText(12, textScale) }, styles.toggleTextOff]}>RESTORE PREVIOUS SAVE BACKUP</Text>
                      </TouchableOpacity>
                    )}
                    <AnimatedDisclosure visible={Boolean(backupCode)}>
                      <View style={styles.backupCodeDisplay}>
                        <Text testID="options-backup-code" selectable numberOfLines={3} style={[styles.backupCodeText, { fontSize: scaleText(11, textScale) }]}>{backupCode}</Text>
                      </View>
                    </AnimatedDisclosure>
                    <AnimatedDisclosure visible={showRestoreBox}>
                      <View style={styles.restorePanel}>
                        <TextInput testID="options-backup-input" value={restoreInput} onChangeText={setRestoreInput}
                          placeholder="Paste TRIOEVO1:... code here" placeholderTextColor="#6B655D"
                          autoCapitalize="none" autoCorrect={false} multiline style={styles.restoreInput} />
                        <TactilePressable testID="options-backup-import" accessibilityRole="button"
                          pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                          style={[styles.backupBtn, styles.toggleButtonOn]} onPress={handleImportBackup}>
                          <Text style={[styles.toggleButtonText, { fontSize: scaleText(12.5, textScale) }, styles.toggleTextOn]}>APPLY BACKUP</Text>
                        </TactilePressable>
                      </View>
                    </AnimatedDisclosure>
                    {restoreError && <Text testID="options-backup-error" style={[styles.backupErrorText, { fontSize: scaleText(12, textScale) }]}>{restoreError}</Text>}
                    {restoreSuccess && <Text testID="options-backup-success" style={[styles.backupSuccessText, { fontSize: scaleText(12, textScale) }]}>Save restored cleanly! Previous save was backed up first.</Text>}
                    {preImportRestored && <Text testID="options-backup-restored-previous" style={[styles.backupSuccessText, { fontSize: scaleText(12, textScale) }]}>Previous save backup restored cleanly!</Text>}
                  </View>

                  <Text style={[styles.groupHeading, { fontSize: scaleText(11, textScale) }]}>DATA &amp; SUPPORT</Text>
                  {devEnabled && (
                    <>
                      <SettingRow icon="delapouite/scroll-quill" iconSize={20} title="Feedback" textScale={textScale}
                        subtitle={addressedFeedbackCount > 0 ? `${addressedFeedbackCount} updated — tap to re-check!` : 'Rate weapons, evolutions, passives & fighters'}
                        right={<ToggleBtn testID="options-feedback-open" on label="OPEN" a11yLabel="Open Feedback Deck" textScale={textScale}
                          onPress={() => { onClose(); openFeedbackDeck(); }} />} />
                      <SettingRow icon="lorc/bright-explosion" iconSize={20} iconColor="#D97706" title="Visual & Sound FX" textScale={textScale}
                        subtitle={addressedFxFeedbackCount > 0 ? `${addressedFxFeedbackCount} FX updated — tap to inspect!` : 'Grade looping weapon visuals, SFX & battle songs'}
                        right={<ToggleBtn testID="options-fx-feedback-open" on label="OPEN" a11yLabel="Open Visual and Sound FX Grading Deck" textScale={textScale}
                          onPress={() => { onClose(); openFxFeedbackDeck(); }} />} />
                      <SettingRow rowTestID="options-dev-rewards-row" icon="lorc/trophy" iconSize={20} iconColor="#D97706" textScale={textScale}
                        title="Victory & Summit Studio" subtitle="Preview Adventure wins, Summit awards (1–8P), Highlight Reel & Crew Photo"
                        right={<ToggleBtn testID="options-dev-rewards-open" on label="OPEN" a11yLabel="Open Victory and Summit Studio" textScale={textScale}
                          onPress={() => { onClose(); openRewardsStudio(); }} />} />
                      <SettingRow rowTestID="options-dev-fx-row" icon="lorc/gear-hammer" iconSize={20} title="Weapon FX Studio" textScale={textScale}
                        subtitle="Dev sandbox: trigger every weapon FX, cascade & slow-mo"
                        right={<ToggleBtn testID="options-dev-fx-open" on={false} label="OPEN" a11yLabel="Open Weapon FX Dev Studio" textScale={textScale}
                          onPress={() => handleOpenDevRoute('/dev/fx')} />} />
                    </>
                  )}
                  <SettingRow icon="delapouite/chart" iconSize={20} title="Gameplay Analytics" textScale={textScale}
                    right={<ToggleBtn testID="options-analytics-toggle" on={analyticsOn} textScale={textScale}
                      onPress={() => {
                        const next = !analyticsOn;
                        setAnalyticsEnabled(next);
                        if (next) startAnalytics();
                        setAnalyticsOn(next);
                      }} />} />
                  <SettingRow rowTestID="options-username-row" icon="delapouite/scroll-quill" iconSize={20} title="Player Username" textScale={textScale}
                    titleBadge={!socialProfile?.hasCustomName ? 'Default' : undefined}
                    subtitle={socialProfile?.displayName ?? 'Not set yet'} subtitleTestID="options-username-value"
                    right={<ToggleBtn testID="options-edit-username" on label={socialProfile?.hasCustomName ? 'EDIT' : 'SET'} textScale={textScale}
                      a11yLabel="Edit Player Username" onPress={() => { triggerHaptic('light'); setShowUsernameModal(true); }} />} />

                  <View style={styles.settingRow}>
                    <View style={styles.labelCol}>
                      <Text style={[styles.settingText, { fontSize: scaleText(13.5, textScale) }]}>Player ID</Text>
                      <Text style={[styles.playerCodeText, { fontSize: scaleText(12, textScale) }]} testID="options-player-code">{code}</Text>
                    </View>
                    <ToggleBtn testID="options-copy-player-code" on={false} label={copiedCode ? 'COPIED' : 'COPY'} textScale={textScale}
                      onPress={async () => { if (await copyToClipboard(code)) setCopiedCode(true); }} />
                  </View>

                  <View style={styles.legalLinksRow}>
                    <TouchableOpacity testID="options-privacy-link" accessibilityRole="link" style={styles.legalLinkButton}
                      onPress={() => openExternalUrl(storeConfig.privacyPolicyUrl)}>
                      <Text style={[styles.legalLinkText, { fontSize: scaleText(12, textScale) }]}>Privacy Policy</Text>
                    </TouchableOpacity>
                    <TouchableOpacity testID="options-support-link" accessibilityRole="link" style={styles.legalLinkButton}
                      onPress={() => openExternalUrl(storeConfig.supportUrl)}>
                      <Text style={[styles.legalLinkText, { fontSize: scaleText(12, textScale) }]}>Support &amp; FAQ</Text>
                    </TouchableOpacity>
                  </View>
                  {linkNotice && <Text style={[styles.linkNoticeText, { fontSize: scaleText(12, textScale) }]} testID="options-link-notice">{linkNotice}</Text>}

                  {showReset && (
                    <View style={styles.resetBlock}>
                      <View style={styles.resetHeaderRow}>
                        <View style={styles.settingLabel}>
                          <Icon name="lorc/recycle" size={20} color={COLORS.redSurface} noShadow />
                          <View style={styles.labelCol}>
                            <Text style={[styles.settingText, { fontSize: scaleText(13.5, textScale) }]}>Reset Game</Text>
                            <Text style={[styles.resetSubtext, { fontSize: scaleText(11.5, textScale) }]}>Erase all stars, unlocks, wardrobe, presets &amp; saved progress</Text>
                          </View>
                        </View>
                        {!confirmingReset && (
                          <TouchableOpacity testID="options-reset-game" accessibilityRole="button" accessibilityLabel="Reset Game"
                            style={[styles.toggleButton, resetDone ? styles.resetDoneBadge : styles.resetOutlineButton]}
                            onPress={() => { setResetDone(false); setConfirmingReset(true); }}>
                            {resetDone ? (
                              <View style={styles.resetDoneInline}>
                                <Icon name="lorc/checked-shield" size={14} color={COLORS.canvasWhite} noShadow />
                                <Text style={[styles.toggleButtonText, { fontSize: scaleText(12.5, textScale) }, styles.toggleTextOn]}>DONE</Text>
                              </View>
                            ) : <Text style={[styles.toggleButtonText, { fontSize: scaleText(12.5, textScale) }, styles.resetOutlineText]}>RESET</Text>}
                          </TouchableOpacity>
                        )}
                      </View>
                      <AnimatedDisclosure visible={confirmingReset}>
                        <View style={styles.confirmBox} testID="options-reset-confirm-box">
                          <Text style={[styles.confirmWarningText, { fontSize: scaleText(13, textScale) }]}>
                            Start over from scratch? This permanently erases all Adventure stars, coins, weapons, fighters, wardrobe outfits, presets, battle history, and saved runs.
                          </Text>
                          <View style={styles.confirmButtonsRow}>
                            <TactilePressable testID="options-reset-cancel" accessibilityRole="button"
                              pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                              style={[styles.confirmActionBtn, styles.toggleButtonOff]} onPress={() => setConfirmingReset(false)}>
                              <Text style={[styles.toggleButtonText, { fontSize: scaleText(12.5, textScale) }, styles.toggleTextOff]}>CANCEL</Text>
                            </TactilePressable>
                            <TactilePressable testID="options-reset-confirm" accessibilityRole="button"
                              pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                              style={[styles.confirmActionBtn, styles.dangerSolidButton]} onPress={handleConfirmReset}>
                              <Text style={[styles.toggleButtonText, { fontSize: scaleText(12.5, textScale) }, styles.toggleTextOn]}>START OVER</Text>
                            </TactilePressable>
                          </View>
                        </View>
                      </AnimatedDisclosure>
                      {resetDone && !confirmingReset && (
                        <Text style={[styles.resetDoneText, { fontSize: scaleText(13, textScale) }]} testID="options-reset-done">
                          All progress cleared — ready for a fresh start!
                        </Text>
                      )}
                    </View>
                  )}

                  <Text style={[styles.versionCaption, { fontSize: scaleText(11, textScale) }]} testID="options-version">
                    TrioEvo v{storeConfig.storeVersion} (build {displayBuildVersion}) · © 2026 PlayAid LLC
                  </Text>
                </ScrollView>

                <View style={styles.doneBar}>
                  <TactilePressable testID="options-done" onPress={onClose}
                    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.translateY}
                    accessibilityRole="button" accessibilityLabel="Done" style={[styles.doneSunnyBtn, PAPER_SHADOW.md]}>
                    <NineSlicePlate source={NB3_HUB_ASSETS.pillGold} slice={NB3_HUB_SLICES.pillGold.slice}
                      edgeWidth={{ top: 10, right: 14, bottom: 12, left: 14 }} />
                    <Text style={[styles.doneSunnyText, { fontSize: scaleText(15, textScale) }]}>DONE</Text>
                  </TactilePressable>
                </View>
              </Animated.View>
            </CorrugatedFrame>
          </Animated.View>
        </View>
      </MotionModal>

      <KeybindingSheet visible={showKeybindings} onClose={() => setShowKeybindings(false)} />
      {devEnabled && <AudioStudioSheet visible={showAudioStudio} onClose={() => setShowAudioStudio(false)} />}
      <UsernameModal visible={showUsernameModal} onClose={() => setShowUsernameModal(false)} testID="options-username-modal" />
    </>
  );
};

// ─── 1-Tap Pause Audio Pills (Drop-In for AdventureRun Pause & Camp) ────────

export interface PauseAudioPillsProps {
  onOpenAllSettings?: () => void;
  onMusicChange?: (enabled: boolean) => void;
  onReplayWalkthrough?: () => void;
  effectsOn?: boolean;
  onToggleEffects?: () => void;
  onSaveRestored?: () => void;
}

export const PauseAudioPills: React.FC<PauseAudioPillsProps> = ({
  onOpenAllSettings, onMusicChange, onReplayWalkthrough, effectsOn, onToggleEffects, onSaveRestored,
}) => {
  const { musicOn, sfxOn, hapticsOn, toggleMusic, toggleSfx, toggleHaptics } = useAudioHapticsPrefs(true, onMusicChange);
  const [sheetOpen, setSheetOpen] = useState(false);

  const pills: readonly { id: string; icon: IconName; label: string; a11y: string; on: boolean; toggle: () => void }[] = [
    { id: 'pause-toggle-music', icon: 'delapouite/harp', label: `Music ${musicOn ? 'ON' : 'OFF'}`, a11y: `Music ${musicOn ? 'on' : 'off'}`, on: musicOn, toggle: toggleMusic },
    { id: 'pause-toggle-sfx', icon: 'delapouite/sound-on', label: `SFX ${sfxOn ? 'ON' : 'OFF'}`, a11y: `Sound Effects ${sfxOn ? 'on' : 'off'}`, on: sfxOn, toggle: toggleSfx },
    { id: 'pause-toggle-haptics', icon: 'lorc/echo-ripples', label: `Haptics ${hapticsOn ? 'ON' : 'OFF'}`, a11y: `Haptics ${hapticsOn ? 'on' : 'off'}`, on: hapticsOn, toggle: toggleHaptics },
  ];

  return (
    <View style={pillStyles.wrap} testID="pause-audio-pills">
      <View style={pillStyles.row}>
        {pills.map((p) => (
          <TactilePressable key={p.id} testID={p.id} accessibilityRole="button"
            pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
            accessibilityState={{ checked: p.on }} accessibilityLabel={p.a11y} onPress={p.toggle}
            style={[pillStyles.pill, p.on ? pillStyles.pillOn : pillStyles.pillOff]}>
            <Icon name={p.icon} size={15} color={p.on ? COLORS.canvasWhite : COLORS.slateCharcoal} noShadow />
            <Text style={[pillStyles.pillText, p.on ? pillStyles.textOn : pillStyles.textOff]}>{p.label}</Text>
          </TactilePressable>
        ))}
      </View>
      <SongSwitcherPill compact testID="pause-song-switcher" style={pillStyles.songSwitcher} />
      <TactilePressable testID="pause-all-settings" accessibilityRole="button" accessibilityLabel="All Settings"
        pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
        onPress={onOpenAllSettings ?? (() => setSheetOpen(true))} style={pillStyles.allSettingsBtn}>
        <Icon name="lorc/gear-hammer" size={16} color={COLORS.deepOnyx} noShadow />
        <Text style={pillStyles.allSettingsText}>All Settings</Text>
      </TactilePressable>
      {!onOpenAllSettings && (
        <SettingsSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} onMusicChange={onMusicChange}
          onReplayWalkthrough={onReplayWalkthrough} effectsOn={effectsOn} onToggleEffects={onToggleEffects}
          onSaveRestored={onSaveRestored} showReset={false} />
      )}
    </View>
  );
};

// ─── Styles ─────────────────────────────────────────────────────────────────

const ROW_DIVIDER = { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(92, 68, 44, 0.2)' } as const;
const DASHED_INSET = (inset: number, radius: number, width = 1) => ({
  position: 'absolute' as const, top: inset, right: inset, bottom: inset, left: inset,
  borderRadius: radius, borderWidth: width, borderStyle: 'dashed' as const,
});

const pillStyles = StyleSheet.create({
  wrap: { width: '100%', gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    flex: 1, minWidth: 92, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 5, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
  },
  pillOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  pillOff: { backgroundColor: PAPER.creamDeep, borderColor: PAPER.kraftDark },
  pillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800' },
  textOn: { color: COLORS.canvasWhite },
  textOff: { color: PAPER.ink },
  songSwitcher: { width: '100%', minHeight: 42, borderRadius: 10, justifyContent: 'center' },
  allSettingsBtn: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3,
    borderColor: PAPER.kraftRim, paddingHorizontal: 14, paddingVertical: 8,
  },
  allSettingsText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '800', color: PAPER.ink },
});

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 10 },
  overlayBackdrop: { backgroundColor: 'rgba(24, 18, 14, 0.72)' },
  container: { width: '100%', maxWidth: 448, maxHeight: '94%' },
  frameOuter: { width: '100%' },
  frameInner: { flexShrink: 1, overflow: 'hidden' },
  scrollArea: { flexShrink: 1, minHeight: 0, overflow: 'hidden' },
  clothHeader: {
    position: 'relative', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingVertical: 9, backgroundColor: '#1B6B62', borderBottomWidth: 2,
    borderBottomColor: '#13544D', overflow: 'hidden',
  },
  headerLeftGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 4 },
  headerTitlePaper: { paddingVertical: 0, paddingHorizontal: 0 },
  closeSlotWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center', zIndex: 4 },
  closeButton: { minWidth: 44, minHeight: 44, margin: -7, justifyContent: 'center', alignItems: 'center' },
  content: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 18 },
  groupHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  headingSparkles: { marginTop: 2 },
  groupHeading: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: '#176057', marginTop: 5, marginBottom: 4 },
  groupHeadingFirst: { marginTop: 0 },
  sectionDivider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(92, 68, 44, 0.22)', marginTop: 4 },
  quickToggleGrid: { flexDirection: 'row', gap: 7, marginBottom: 4 },
  quickToggleChip: {
    position: 'relative', flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 5, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 3, paddingHorizontal: 7, paddingVertical: 5, ...PAPER_SHADOW.sm,
  },
  chipStitch: DASHED_INSET(3, 6),
  chipStitchLight: { borderColor: PAPER.stitchLight },
  chipStitchDark: { borderColor: PAPER.stitchDark },
  quickToggleLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800' },
  volumeSection: { paddingVertical: 1, gap: 4 },
  slimVolRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  slimVolDisabled: { opacity: 0.45 },
  slimVolLabel: { width: 68, flexShrink: 0, fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '700', color: PAPER.ink },
  slimStepBtn: {
    position: 'relative', width: 28, height: 28, borderRadius: 14, backgroundColor: PAPER.cream,
    borderWidth: 1.25, borderColor: '#BCA37F', alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm,
  },
  slimStepBtnDisabled: { opacity: 0.52 },
  slimStepBtnPressed: { transform: [{ scale: 0.93 }] },
  slimStepStitch: { ...DASHED_INSET(2, 12, 0.9), borderColor: 'rgba(122, 92, 54, 0.35)' },
  slimMinusBar: { width: 8, height: 1.8, borderRadius: 1, backgroundColor: PAPER.ink },
  slimPlusWrap: { width: 8, height: 8, alignItems: 'center', justifyContent: 'center' },
  slimPlusVertBar: { position: 'absolute', width: 1.8, height: 8, borderRadius: 1, backgroundColor: PAPER.ink },
  slimTrackTouch: { flex: 1, height: 36, justifyContent: 'center', position: 'relative' },
  slimTrackOuter: { height: 6, borderRadius: 999, backgroundColor: '#E6DAC4', borderWidth: 1, borderColor: '#C5B08F', overflow: 'hidden', position: 'relative' },
  slimTrackFill: { width: '100%', height: '100%', borderRadius: 999, backgroundColor: '#C9A777', transformOrigin: 'left center' },
  slimTrackStitch: { position: 'absolute', top: 1, right: 2, bottom: 1, left: 2, borderRadius: 999, borderWidth: 0.75, borderStyle: 'dashed', borderColor: 'rgba(92, 68, 44, 0.36)' },
  slimKnobOuter: { position: 'absolute', left: 0, width: 18, height: 18, borderRadius: 9, backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: '#9E7F56', alignItems: 'center', justifyContent: 'center' },
  slimKnobBrass: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#D6A445', borderWidth: 1, borderColor: '#9A6F1C' },
  slimVolBadge: { position: 'relative', minWidth: 42, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, backgroundColor: '#EFE4CE', borderWidth: 1, borderColor: '#CCB696', alignItems: 'center', justifyContent: 'center' },
  slimVolBadgeStitch: { ...DASHED_INSET(1.5, 4.5, 0.7), borderColor: 'rgba(122, 92, 54, 0.3)' },
  slimVolValue: { flexShrink: 1, textAlign: 'center', fontFamily: BODY_FONT, fontVariant: ['tabular-nums'], fontSize: 11, fontWeight: '800', color: PAPER.ink },
  soundtrackSection: { marginTop: 4, gap: 3 },
  soundtrackHeader: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  soundtrackHeading: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.9, color: '#176057' },
  soundtrackScrollWrap: { position: 'relative' },
  soundtrackFadeMask: { position: 'absolute', top: 0, right: 0, bottom: 0, width: 18 },
  soundtrackChipRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 2, paddingRight: 16 },
  songChip: {
    position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 38, paddingHorizontal: 10,
    paddingVertical: 5, borderRadius: 999, borderWidth: 1.25, borderColor: '#D4C3A8', backgroundColor: PAPER.cream, ...PAPER_SHADOW.sm,
  },
  songChipSelected: { backgroundColor: '#1B6B62', borderColor: '#124D46' },
  songChipStitch: { ...DASHED_INSET(2, 999, 0.9), borderColor: PAPER.stitchDark },
  songChipStitchSelected: { borderColor: PAPER.stitchLight },
  songDot: { width: 7, height: 7, borderRadius: 3.5, flexShrink: 0 },
  songDotSelected: { borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.85)' },
  songChipTitle: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  songChipTitleSelected: { color: COLORS.canvasWhite },
  comfortChipsRow: { flexDirection: 'row', gap: 7, paddingVertical: 4, ...ROW_DIVIDER },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 5, ...ROW_DIVIDER },
  settingRowNoBorder: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 3 },
  settingLabel: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
  labelCol: { flex: 1, minWidth: 0 },
  settingText: { fontFamily: DISPLAY_FONT, flexShrink: 1, fontSize: 13.5, fontWeight: '800', color: PAPER.ink },
  settingSubtext: { fontFamily: BODY_FONT, flexShrink: 1, fontSize: 11, fontWeight: '600', color: '#4A382B', marginTop: 1 },
  colorblindBlock: { paddingTop: 4, paddingBottom: 14, ...ROW_DIVIDER, gap: 5 },
  previewStrip: { backgroundColor: '#EADAC0', borderRadius: 11, borderWidth: 1.25, borderColor: '#CEB896', paddingHorizontal: 7, paddingVertical: 6, gap: 5 },
  previewCardsRow: { flexDirection: 'row', gap: 7 },
  previewCardCol: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  previewCardFrame: { width: '100%', height: 48 },
  swatchCard: { position: 'relative', flex: 1, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, ...PAPER_SHADOW.md },
  swatchBadgeRow: { position: 'absolute', top: 2, left: 3, right: 3, flexDirection: 'row', justifyContent: 'space-between', zIndex: 3 },
  swatchBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', paddingHorizontal: 3, borderRadius: 3, overflow: 'hidden' },
  previewFallbackDot: { width: 18, height: 18, borderRadius: 9 },
  previewCaption: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink, textAlign: 'center' },
  previewLegend: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.ink, textAlign: 'center' },
  segmentedGroup: { flexDirection: 'row', backgroundColor: COLORS.paperBeige, borderRadius: 10, padding: 3, gap: 3 },
  segmentBtn: { minWidth: 60, minHeight: 44, paddingHorizontal: 10, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  segmentBtnOn: { backgroundColor: '#1B6B62' },
  segmentBtnOff: { backgroundColor: 'transparent' },
  segmentText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800' },
  toggleButton: { position: 'relative', paddingHorizontal: 13, minHeight: 44, minWidth: 58, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 3, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  toggleButtonOn: { backgroundColor: '#1B6B62', borderColor: '#124D46' },
  toggleButtonOff: { backgroundColor: PAPER.creamDeep, borderColor: PAPER.kraftDark },
  toggleButtonText: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '800' },
  toggleTextOn: { color: COLORS.canvasWhite },
  toggleTextOff: { color: PAPER.ink },
  backupBox: { backgroundColor: PAPER.creamDeep, borderRadius: 12, borderWidth: 1.25, borderColor: '#D6C6AC', padding: 10, gap: 8, marginBottom: 6 },
  backupHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backupButtonsRow: { flexDirection: 'row', gap: 8 },
  backupBtn: { flex: 1, minHeight: 44, borderRadius: RADIUS.button, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  restorePrevBtn: { backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.kraftRim },
  backupCodeDisplay: { backgroundColor: COLORS.canvasWhite, borderRadius: 6, borderWidth: 1, borderColor: '#CFC8BD', padding: 8 },
  backupCodeText: { fontFamily: MONO_FONT, fontSize: 11, color: COLORS.deepOnyx },
  restorePanel: { gap: 8 },
  restoreInput: { minHeight: 56, backgroundColor: COLORS.canvasWhite, borderRadius: 6, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, padding: 8, fontFamily: MONO_FONT, fontSize: 12, color: COLORS.deepOnyx, textAlignVertical: 'top' },
  backupErrorText: { fontSize: 12, fontWeight: '700', color: COLORS.redSurface },
  backupSuccessText: { fontSize: 12, fontWeight: '700', color: COLORS.tealSurface },
  usernameTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  usernameDefaultBadge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#D97706' },
  usernameDefaultBadgeText: { fontSize: 11, fontWeight: '800', color: '#92400E' },
  playerCodeText: { fontSize: 12, fontWeight: '700', fontFamily: MONO_FONT, color: COLORS.slateCharcoal, marginTop: 2 },
  legalLinksRow: { flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.paperBeige },
  legalLinkButton: { flex: 1, minHeight: 44, backgroundColor: COLORS.paperBeige, borderRadius: RADIUS.button, paddingVertical: 10, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  legalLinkText: { fontSize: 12, fontWeight: '700', color: COLORS.tealSurface },
  resetBlock: { paddingVertical: 10, gap: 10 },
  resetHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  resetSubtext: { flexShrink: 1, fontSize: 11.5, color: COLORS.slateCharcoal, marginTop: 2 },
  resetOutlineButton: { backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderColor: COLORS.redSurface },
  resetOutlineText: { color: COLORS.redSurface },
  resetDoneBadge: { backgroundColor: COLORS.tealSurface },
  resetDoneInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  confirmBox: { backgroundColor: '#FFF5F5', borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.redSurface, padding: 12, gap: 10 },
  confirmWarningText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: COLORS.deepOnyx },
  confirmButtonsRow: { flexDirection: 'row', gap: 10 },
  confirmActionBtn: { flex: 1, minHeight: 44, paddingVertical: 10, borderRadius: RADIUS.button, alignItems: 'center', justifyContent: 'center' },
  dangerSolidButton: { backgroundColor: COLORS.redSurface },
  resetDoneText: { fontSize: 13, fontWeight: '700', color: COLORS.tealSurface },
  linkNoticeText: { fontSize: 12, fontWeight: '700', color: COLORS.tealSurface, textAlign: 'center', paddingHorizontal: 8 },
  versionCaption: { textAlign: 'center', fontSize: 11, color: PAPER.inkSoft, paddingTop: 6, paddingBottom: 10 },
  doneBar: { position: 'relative', zIndex: 5, backgroundColor: PAPER.cream, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(92, 68, 44, 0.16)' },
  doneSunnyBtn: { position: 'relative', width: '100%', minHeight: 46, borderRadius: 11, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  doneSunnyText: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', letterSpacing: 1.1, color: PAPER.ink },
});

export default SettingsSheet;
