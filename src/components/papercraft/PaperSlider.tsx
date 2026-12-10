import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';

export interface PaperSliderProps {
  /** Current slider value within `[min, max]`. */
  value: number;
  /** Change callback invoked on track drag/tap or `-`/`+` presses. */
  onChange: (nextValue: number) => void;
  /** Minimum value. Defaults to `0`. */
  min?: number;
  /** Maximum value. Defaults to `1`. */
  max?: number;
  /** Step increment for `-`/`+` buttons and snapping. Defaults to `0.1`. */
  step?: number;
  /** Optional left row label (e.g. `'Master'`, `'Music'`). */
  label?: string;
  /** Custom readout formatter for the right paper value tag. Defaults to percentage (`100%`). */
  formatValue?: (value: number) => string;
  /** Show stitched round `-` and `+` paper buttons flanking the track. Defaults to `true`. */
  showStepButtons?: boolean;
  /** Show tabular kraft-cream value badge on the right. Defaults to `true`. */
  showValueBadge?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const STEP_BTN_HIT_SLOP = { top: 8, bottom: 8, left: 6, right: 6 } as const;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

const snapToStep = (val: number, min: number, max: number, step: number): number => {
  const clamped = clamp(val, min, max);
  if (step <= 0) return clamped;
  const snapped = min + Math.round((clamped - min) / step) * step;
  // Clean floating point drift (e.g. 0.30000000000000004)
  return Number(clamp(snapped, min, max).toFixed(4));
};

/**
 * Stitched kraft pill slider with concentric layered paper-circle thumb,
 * stitched `-` / `+` round paper buttons, and tabular cream value badge.
 */
export const PaperSlider: React.FC<PaperSliderProps> = memo(function PaperSlider({
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.1,
  label,
  formatValue,
  showStepButtons = true,
  showValueBadge = true,
  disabled = false,
  accessibilityLabel,
  style,
  testID,
}) {
  const [trackWidth, setTrackWidth] = useState(140);
  const trackWidthRef = useRef(140);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const span = Math.max(0.0001, max - min);
  const ratio = clamp((value - min) / span, 0, 1);

  const handleTrackLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      trackWidthRef.current = w;
      setTrackWidth(w);
    }
  }, []);

  const updateFromX = useCallback(
    (localX: number) => {
      if (disabled) return;
      const w = Math.max(1, trackWidthRef.current);
      const nextRatio = clamp(localX / w, 0, 1);
      const raw = min + nextRatio * (max - min);
      onChangeRef.current(snapToStep(raw, min, max, step));
    },
    [disabled, min, max, step]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: (evt) => {
          updateFromX(evt.nativeEvent.locationX);
        },
        onPanResponderMove: (evt) => {
          updateFromX(evt.nativeEvent.locationX);
        },
      }),
    [disabled, updateFromX]
  );

  const handleStep = useCallback(
    (delta: number) => {
      if (disabled) return;
      onChange(snapToStep(value + delta, min, max, step));
    },
    [disabled, onChange, value, min, max, step]
  );

  const displayValue = formatValue ? formatValue(value) : `${Math.round(ratio * 100)}%`;
  const thumbSize = 24;
  const thumbLeft = clamp(ratio * trackWidth - thumbSize / 2, -2, Math.max(0, trackWidth - thumbSize + 2));

  return (
    <View
      testID={testID}
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel ?? label ?? 'Slider'}
      accessibilityValue={{ min, max, now: value, text: displayValue }}
      style={[styles.row, disabled && styles.disabled, style]}
    >
      {label ? (
        <Text numberOfLines={1} style={styles.label}>
          {label}
        </Text>
      ) : null}

      {showStepButtons && (
        <Pressable
          testID={testID ? `${testID}-dec` : undefined}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label ?? 'value'}`}
          disabled={disabled || value <= min}
          hitSlop={STEP_BTN_HIT_SLOP}
          onPress={() => handleStep(-step)}
          style={({ pressed }) => [
            !disabled && WEB_POINTER,
            WEB_TAP_CLEAN,
            styles.stepBtn,
            PAPER_SHADOW.sm,
            (disabled || value <= min) && styles.stepBtnDisabled,
            pressed && styles.stepBtnPressed,
          ]}
        >
          <View pointerEvents="none" style={styles.stepTopRim} />
          <View pointerEvents="none" style={styles.stepStitch} />
          <View style={styles.minusBar} />
        </Pressable>
      )}

      {/* Stitched kraft pill track + layered concentric paper thumb */}
      <View
        testID={testID ? `${testID}-track` : undefined}
        onLayout={handleTrackLayout}
        {...panResponder.panHandlers}
        style={[!disabled && WEB_POINTER, styles.trackTouchArea]}
      >
        <View style={styles.trackOuter}>
          <PaperTextureLayer tone="kraft" opacity={0.28} blendMode="multiply" borderRadius={999} />
          {/* Recessed inner track */}
          <View style={styles.trackSlot}>
            <View style={[styles.trackFill, { width: `${Math.round(ratio * 100)}%` }]} />
          </View>
          {/* Dashed stitching along track outer pill */}
          <View pointerEvents="none" style={styles.trackStitch} />
        </View>

        {/* Concentric layered paper-circle thumb */}
        <View
          pointerEvents="none"
          style={[
            styles.thumbOuter,
            PAPER_SHADOW.sm,
            {
              left: thumbLeft,
              width: thumbSize,
              height: thumbSize,
              borderRadius: thumbSize / 2,
            },
          ]}
        >
          <View style={styles.thumbMid}>
            <View style={styles.thumbCore} />
          </View>
        </View>
      </View>

      {showStepButtons && (
        <Pressable
          testID={testID ? `${testID}-inc` : undefined}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label ?? 'value'}`}
          disabled={disabled || value >= max}
          hitSlop={STEP_BTN_HIT_SLOP}
          onPress={() => handleStep(step)}
          style={({ pressed }) => [
            !disabled && WEB_POINTER,
            WEB_TAP_CLEAN,
            styles.stepBtn,
            PAPER_SHADOW.sm,
            (disabled || value >= max) && styles.stepBtnDisabled,
            pressed && styles.stepBtnPressed,
          ]}
        >
          <View pointerEvents="none" style={styles.stepTopRim} />
          <View pointerEvents="none" style={styles.stepStitch} />
          <View style={styles.plusWrap}>
            <View style={styles.minusBar} />
            <View style={styles.plusVertBar} />
          </View>
        </Pressable>
      )}

      {showValueBadge && (
        <View style={styles.valueBadge}>
          <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={6} />
          <Text numberOfLines={1} style={styles.valueText}>
            {displayValue}
          </Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    width: 72,
    flexShrink: 0,
    fontFamily: BODY_FONT,
    fontSize: 13.5,
    fontWeight: '700',
    color: PAPER.ink,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    borderBottomWidth: 2.5,
    borderBottomColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  stepTopRim: {
    position: 'absolute',
    top: 0,
    left: 2,
    right: 2,
    height: 1,
    backgroundColor: PAPER_RIM.light,
  },
  stepBtnDisabled: {
    opacity: 0.45,
  },
  stepBtnPressed: {
    transform: [{ scale: 0.94 }],
  },
  stepStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 11,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  minusBar: {
    width: 10,
    height: 2,
    borderRadius: 1,
    backgroundColor: PAPER.ink,
  },
  plusWrap: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusVertBar: {
    position: 'absolute',
    width: 2,
    height: 10,
    borderRadius: 1,
    backgroundColor: PAPER.ink,
  },
  trackTouchArea: {
    flex: 1,
    height: 32,
    justifyContent: 'center',
    position: 'relative',
  },
  trackOuter: {
    height: 16,
    borderRadius: 999,
    backgroundColor: PAPER.creamMuted,
    borderWidth: 1.25,
    borderColor: PAPER.kraftDark,
    padding: 3,
    justifyContent: 'center',
    position: 'relative',
  },
  trackSlot: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: '#DFD2BC',
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: PAPER.gold,
  },
  trackStitch: {
    position: 'absolute',
    top: 1.5,
    right: 2,
    bottom: 1.5,
    left: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  thumbOuter: {
    position: 'absolute',
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbMid: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: PAPER.kraftLight,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: PAPER.cream,
  },
  valueBadge: {
    position: 'relative',
    overflow: 'hidden',
    minWidth: 46,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderColor: '#CBB694',
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
});

export default PaperSlider;
