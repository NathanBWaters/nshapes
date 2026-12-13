/**
 * Rolling numeric counter with tabular-nums alignment and Reanimated UI-thread interpolation.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle,
  useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING } from '@/utils/motion';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const defaultFormat = (n: number): string => Math.round(n).toLocaleString();

export interface RollingNumberProps {
  value: number; format?: (n: number) => string; style?: StyleProp<TextStyle>;
  testID?: string; popOnChange?: boolean; durationMs?: number; instant?: boolean;
  numberOfLines?: number; accessibilityLabel?: string;
}

export const RollingNumber: React.FC<RollingNumberProps> = ({
  value, format = defaultFormat, style, testID, popOnChange = false,
  durationMs = MS.quick, instant = IS_TEST, numberOfLines, accessibilityLabel,
}) => {
  const safeValue = Number.isFinite(value) ? value : 0;
  const reducedMotion = useReducedMotion();
  const skipMotion = instant || reducedMotion;
  const prevValueRef = useRef(safeValue);
  const animatedValue = useSharedValue(safeValue);
  const scale = useSharedValue(1);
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
    const rollMs = Math.max(16, durationMs);
    animatedValue.value = withTiming(safeValue, { duration: rollMs, easing: EASE.ui }, finished => {
      if (finished) runOnJS(setDisplayValue)(safeValue);
    });
    scale.value = popOnChange
      ? withSequence(withTiming(1, { duration: Math.max(0, rollMs - 40), easing: EASE.linear }), withTiming(1.09, { duration: 48, easing: EASE.ui }), withSpring(1, SPRING.snappy))
      : 1;
  }, [safeValue, skipMotion, popOnChange, durationMs, animatedValue, scale]);

  useAnimatedReaction(
    () => Math.round(animatedValue.value),
    (curr, prev) => { if (prev !== null && curr !== prev) runOnJS(setDisplayValue)(curr); },
    [setDisplayValue]
  );

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.Text testID={testID} numberOfLines={numberOfLines} accessibilityLabel={accessibilityLabel}
      style={[st.base, style, st.tabular, popOnChange ? popStyle : undefined]}>
      {format(displayValue)}
    </Animated.Text>
  );
};

const st = StyleSheet.create({
  base: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
  tabular: { fontVariant: ['tabular-nums'] },
});

export default RollingNumber;
