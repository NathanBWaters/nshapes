/**
 * Rolling numeric counter with tabular-nums alignment and Reanimated UI-thread interpolation.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle,
  useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { MONO_FONT } from '@/utils/fonts';
import { EASE, HIT, MS, OVERLAP, SCALE, SPRING, STAGGER } from '@/utils/motion';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const ROLL_THROTTLE_MS = 50;
const defaultFormat = (n: number): string => Math.round(n).toLocaleString();

export interface RollingNumberProps {
  value: number; format?: (n: number) => string; style?: StyleProp<TextStyle>;
  testID?: string; popOnChange?: boolean; durationMs?: number; instant?: boolean;
  numberOfLines?: number; accessibilityLabel?: string;
}

export const RollingNumber = React.memo(function RollingNumber({
  value, format = defaultFormat, style, testID, popOnChange = false,
  durationMs = MS.quick, instant = IS_TEST, numberOfLines, accessibilityLabel,
}: RollingNumberProps) {
  const safeValue = Number.isFinite(value) ? value : 0;
  const reducedMotion = useReducedMotion();
  const skipMotion = instant || reducedMotion;
  const prevValueRef = useRef(safeValue);
  const animatedValue = useSharedValue(safeValue);
  const scale = useSharedValue(1);
  const lastReportMs = useSharedValue(0);
  const [displayValue, setDisplayValue] = useState(safeValue);

  useEffect(() => () => { cancelAnimation(animatedValue); cancelAnimation(scale); }, [animatedValue, scale]);

  useEffect(() => {
    const prev = prevValueRef.current;
    prevValueRef.current = safeValue;
    if (skipMotion) {
      cancelAnimation(animatedValue); cancelAnimation(scale);
      animatedValue.value = safeValue; scale.value = 1; setDisplayValue(safeValue);
      return;
    }
    if (prev === safeValue) return;
    cancelAnimation(animatedValue); cancelAnimation(scale);
    lastReportMs.value = 0;
    const rollMs = Math.max(HIT.snapMs, durationMs);
    animatedValue.value = withTiming(safeValue, { duration: rollMs, easing: EASE.ui }, finished => {
      if (finished) runOnJS(setDisplayValue)(safeValue);
    });
    scale.value = popOnChange
      ? withDelay(
          Math.max(0, rollMs - STAGGER.card),
          withSequence(
            withTiming(SCALE.pop, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
            withSpring(1, SPRING.snappy),
          ),
        )
      : 1;
  }, [safeValue, skipMotion, popOnChange, durationMs, animatedValue, scale, lastReportMs]);

  useAnimatedReaction(
    () => Math.round(animatedValue.value),
    (curr, prev) => {
      if (prev !== null && curr !== prev) {
        const now = Date.now();
        if (now - lastReportMs.value >= ROLL_THROTTLE_MS) {
          lastReportMs.value = now;
          runOnJS(setDisplayValue)(curr);
        }
      }
    },
    [setDisplayValue]
  );

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.Text testID={testID} numberOfLines={numberOfLines} accessibilityLabel={accessibilityLabel}
      style={[st.base, style, st.tabular, popOnChange ? popStyle : undefined]}>
      {format(displayValue)}
    </Animated.Text>
  );
});

const st = StyleSheet.create({
  base: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
  tabular: { fontVariant: ['tabular-nums'] },
});

export default RollingNumber;
