import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { TactilePressable } from '@/adventure/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { WEB_POINTER } from '@/utils/webStyle';

export interface PaperSliderProps {
  value: number; onChange: (nextValue: number) => void;
  min?: number; max?: number; step?: number; label?: string;
  formatValue?: (value: number) => string; showStepButtons?: boolean; showValueBadge?: boolean;
  disabled?: boolean; accessibilityLabel?: string; style?: StyleProp<ViewStyle>; testID?: string;
}

const STEP_BTN_HIT_SLOP = { top: 8, bottom: 8, left: 6, right: 6 } as const;
const THUMB_SIZE = 24;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const snapToStep = (val: number, min: number, max: number, step: number): number => {
  const c = clamp(val, min, max);
  return step <= 0 ? c : Number(clamp(min + Math.round((c - min) / step) * step, min, max).toFixed(4));
};

export const PaperSlider: React.FC<PaperSliderProps> = memo(function PaperSlider({
  value, onChange, min = 0, max = 1, step = 0.1, label, formatValue,
  showStepButtons = true, showValueBadge = true, disabled = false, accessibilityLabel, style, testID,
}) {
  const reducedMotion = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(140);
  const trackWidthRef = useRef(140);
  const draggingRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const ratio = clamp((value - min) / Math.max(0.0001, max - min), 0, 1);
  const thumbLeft = clamp(ratio * trackWidth - THUMB_SIZE / 2, -2, Math.max(0, trackWidth - THUMB_SIZE + 2));

  const fillScale = useSharedValue(ratio);
  const thumbX = useSharedValue(thumbLeft);
  const thumbScale = useSharedValue(1);
  const prevRatioRef = useRef(ratio);

  useEffect(() => {
    const ratioChanged = prevRatioRef.current !== ratio;
    prevRatioRef.current = ratio;
    if (draggingRef.current || reducedMotion || !ratioChanged) {
      cancelAnimation(fillScale); cancelAnimation(thumbX);
      fillScale.value = ratio;
      thumbX.value = thumbLeft;
    } else {
      fillScale.value = withTiming(ratio, { duration: MS.feedback, easing: EASE.ui });
      thumbX.value = withTiming(thumbLeft, { duration: MS.feedback, easing: EASE.ui });
    }
  }, [ratio, thumbLeft, reducedMotion, fillScale, thumbX]);

  useEffect(() => () => {
    cancelAnimation(fillScale); cancelAnimation(thumbX); cancelAnimation(thumbScale);
  }, [fillScale, thumbX, thumbScale]);

  const handleTrackLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) { trackWidthRef.current = w; setTrackWidth(w); }
  }, []);

  const updateFromX = useCallback((localX: number) => {
    if (disabled) return;
    const raw = min + clamp(localX / Math.max(1, trackWidthRef.current), 0, 1) * (max - min);
    onChangeRef.current(snapToStep(raw, min, max, step));
  }, [disabled, min, max, step]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !disabled,
    onMoveShouldSetPanResponder: () => !disabled,
    onPanResponderGrant: (evt) => {
      draggingRef.current = true;
      if (!reducedMotion) thumbScale.value = withTiming(SCALE.pop, { duration: BTN_PRESS.pressInMs, easing: EASE.ui });
      updateFromX(evt.nativeEvent.locationX);
    },
    onPanResponderMove: (evt) => updateFromX(evt.nativeEvent.locationX),
    onPanResponderRelease: () => {
      draggingRef.current = false;
      thumbScale.value = reducedMotion ? 1 : withSpring(1, SPRING.snappy);
    },
    onPanResponderTerminate: () => {
      draggingRef.current = false;
      thumbScale.value = reducedMotion ? 1 : withSpring(1, SPRING.snappy);
    },
  }), [disabled, reducedMotion, thumbScale, updateFromX]);

  const handleStep = useCallback((delta: number) => {
    if (!disabled) onChange(snapToStep(value + delta, min, max, step));
  }, [disabled, onChange, value, min, max, step]);

  const fillAnimStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, fillScale.value) }] }));
  const thumbAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.value }, { scale: thumbScale.value }],
  }));

  const displayValue = formatValue ? formatValue(value) : `${Math.round(ratio * 100)}%`;

  const renderStepButton = (dir: 'dec' | 'inc') => {
    const isInc = dir === 'inc';
    const isDisabled = disabled || (isInc ? value >= max : value <= min);
    return (
      <TactilePressable
        testID={testID ? `${testID}-${dir}` : undefined}
        accessibilityRole="button"
        accessibilityLabel={`${isInc ? 'Increase' : 'Decrease'} ${label ?? 'value'}`}
        disabled={isDisabled}
        hitSlop={STEP_BTN_HIT_SLOP}
        pressScale={BTN_PRESS.scale}
        translateY={BTN_PRESS.smallTranslateY}
        onPress={() => handleStep(isInc ? step : -step)}
        style={[styles.stepBtn, PAPER_SHADOW.sm, isDisabled && styles.stepBtnDisabled]}
      >
        <View pointerEvents="none" style={styles.stepTopRim} />
        <View pointerEvents="none" style={styles.stepStitch} />
        {isInc ? <View style={styles.plusWrap}><View style={styles.minusBar} /><View style={styles.plusVertBar} /></View> : <View style={styles.minusBar} />}
      </TactilePressable>
    );
  };

  return (
    <View
      testID={testID} accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel ?? label ?? 'Slider'}
      accessibilityValue={{ min, max, now: value, text: displayValue }}
      style={[styles.row, disabled && styles.disabled, style]}
    >
      {label ? <Text numberOfLines={1} style={styles.label}>{label}</Text> : null}
      {showStepButtons && renderStepButton('dec')}

      <View testID={testID ? `${testID}-track` : undefined} onLayout={handleTrackLayout} {...panResponder.panHandlers} style={[!disabled && WEB_POINTER, styles.trackTouchArea]}>
        <View style={styles.trackOuter}>
          <PaperTextureLayer tone="kraft" opacity={0.28} blendMode="multiply" borderRadius={999} />
          <View style={styles.trackSlot}><Animated.View style={[styles.trackFill, fillAnimStyle]} /></View>
          <View pointerEvents="none" style={styles.trackStitch} />
        </View>
        <Animated.View pointerEvents="none" style={[styles.thumbOuter, PAPER_SHADOW.sm, { width: THUMB_SIZE, height: THUMB_SIZE, borderRadius: THUMB_SIZE / 2 }, thumbAnimStyle]}>
          <View style={styles.thumbMid}><View style={styles.thumbCore} /></View>
        </Animated.View>
      </View>

      {showStepButtons && renderStepButton('inc')}

      {showValueBadge && (
        <View style={styles.valueBadge}>
          <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={6} />
          <Text numberOfLines={1} style={styles.valueText}>{displayValue}</Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  disabled: { opacity: 0.5 },
  label: { width: 72, flexShrink: 0, fontFamily: BODY_FONT, fontSize: 13.5, fontWeight: '700', color: PAPER.ink },
  stepBtn: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.kraftDark,
    borderBottomWidth: 2.5, borderBottomColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden',
  },
  stepTopRim: { position: 'absolute', top: 0, left: 2, right: 2, height: 1, backgroundColor: PAPER_RIM.light },
  stepBtnDisabled: { opacity: 0.45 },
  stepStitch: { position: 'absolute', top: 2.5, right: 2.5, bottom: 2.5, left: 2.5, borderRadius: 11, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.stitchDark },
  minusBar: { width: 10, height: 2, borderRadius: 1, backgroundColor: PAPER.ink },
  plusWrap: { width: 10, height: 10, alignItems: 'center', justifyContent: 'center' },
  plusVertBar: { position: 'absolute', width: 2, height: 10, borderRadius: 1, backgroundColor: PAPER.ink },
  trackTouchArea: { flex: 1, height: 32, justifyContent: 'center', position: 'relative' },
  trackOuter: { height: 16, borderRadius: 999, backgroundColor: PAPER.creamMuted, borderWidth: 1.25, borderColor: PAPER.kraftDark, padding: 3, justifyContent: 'center', position: 'relative' },
  trackSlot: { flex: 1, borderRadius: 999, backgroundColor: '#DFD2BC', overflow: 'hidden' },
  trackFill: { width: '100%', height: '100%', borderRadius: 999, backgroundColor: PAPER.gold, transformOrigin: 'left center' },
  trackStitch: { position: 'absolute', top: 1.5, right: 2, bottom: 1.5, left: 2, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.stitchDark },
  thumbOuter: { position: 'absolute', left: 0, backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center' },
  thumbMid: { width: 16, height: 16, borderRadius: 8, backgroundColor: PAPER.kraftLight, borderWidth: 1, borderColor: PAPER.kraftDark, alignItems: 'center', justifyContent: 'center' },
  thumbCore: { width: 8, height: 8, borderRadius: 4, backgroundColor: PAPER.cream },
  valueBadge: { position: 'relative', overflow: 'hidden', minWidth: 46, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#CBB694', alignItems: 'center', justifyContent: 'center' },
  valueText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, fontVariant: ['tabular-nums'] },
});

export default PaperSlider;
