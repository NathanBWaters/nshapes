import React, { memo, useEffect } from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import Animated, {
  type SharedValue, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, HIT, type SpringSpec, geometricShakeKeyframes } from '@/utils/motion';

type TimingCfg = { duration: number; easing?: typeof EASE.enter };

/** 1-frame snap to `center`, decaying 1-frame micro-vibration across `holdMs`, then spring recovery. */
export function buildHitstopVibration(
  center: number, amp: number, holdMs: number, rest: number, spring: SpringSpec, sign: 1 | -1 = 1
) {
  const steps = Math.max(2, Math.floor(holdMs / HIT.vibStepMs));
  const offsets = geometricShakeKeyframes(amp, steps, HIT.vibDecay, sign);
  const vibSteps = [];
  let usedMs = 0;
  for (let i = 0; i < steps; i++) {
    const duration = i === steps - 1 ? Math.max(HIT.vibStepMs, holdMs - usedMs) : HIT.vibStepMs;
    usedMs += duration;
    vibSteps.push(withTiming(center + offsets[i], { duration, easing: i === 0 ? EASE.enter : EASE.linear }));
  }
  return withSequence(withTiming(center, { duration: HIT.snapMs, easing: EASE.enter }), ...vibSteps, withSpring(rest, spring));
}

export const windStrikeSettle = (
  windVal: number, windCfg: TimingCfg, coilHoldMs: number,
  strikeVal: number, strikeCfg: TimingCfg, apexHoldMs: number, restVal: number, spring: SpringSpec
) => withSequence(withTiming(windVal, windCfg), withDelay(coilHoldMs, withTiming(strikeVal, strikeCfg)), withDelay(apexHoldMs, withSpring(restVal, spring)));

export const pulseSpring = (
  target: number, cfg: TimingCfg, rest: number, spring: SpringSpec, delayMs = 0, holdMs = 0
) => {
  const seq = withSequence(withTiming(target, cfg), holdMs > 0 ? withDelay(holdMs, withSpring(rest, spring)) : withSpring(rest, spring));
  return delayMs > 0 ? withDelay(delayMs, seq) : seq;
};

export const twoStepSpring = (
  v1: number, c1: TimingCfg, v2: number, c2: TimingCfg, rest: number, spring: SpringSpec, delayMs = 0, holdMs = 0
) => {
  const seq = withSequence(withTiming(v1, c1), withTiming(v2, c2), holdMs > 0 ? withDelay(holdMs, withSpring(rest, spring)) : withSpring(rest, spring));
  return delayMs > 0 ? withDelay(delayMs, seq) : seq;
};

/** Shared guarded UI-thread clock driver advancing `clockSec` (seconds) while `active` (paced at 12fps by default). */
export const ClockDriver: React.FC<{ clockSec: SharedValue<number>; active: boolean; targetFps?: number }> = memo(
  function ClockDriver({ clockSec, active, targetFps = 12 }) {
    useGuardedFrameCallback((frameInfo) => {
      'worklet';
      const rawDt = frameInfo.timeSincePreviousFrame;
      clockSec.value += rawDt && rawDt > 0 ? (rawDt > 110 ? 0.11 : rawDt * 0.001) : 0.016;
    }, active, 'CreatureClockDriver', targetFps);
    return null;
  }
);

/** Battery-safe GPU-only breathing style for lightweight portraits (gated on `useAppActive` & `useReducedMotion`). */
export function useLightweightBreathStyle(
  enabled: boolean, phaseShare: number, breathCycleMs: number, breathIntensity: number, size: number, minHalfCycleMs = 300
): StyleProp<ViewStyle> {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const breath = useSharedValue(0);
  const active = enabled && appActive && !reducedMotion;

  useEffect(() => {
    if (!active) { cancelAnimation(breath); breath.value = 0; return; }
    const halfCycleMs = Math.max(minHalfCycleMs, Math.round(breathCycleMs / 2));
    breath.value = 0;
    breath.value = withDelay(Math.round(phaseShare * breathCycleMs), withRepeat(withTiming(1, { duration: halfCycleMs, easing: EASE.drift }), -1, true));
    return () => cancelAnimation(breath);
  }, [active, phaseShare, breathCycleMs, minHalfCycleMs, breath]);

  const footAnchorY = size * 0.35;
  return useAnimatedStyle(() => {
    const scaleY = 1 + breath.value * breathIntensity;
    return { transform: [{ translateY: footAnchorY }, { scaleX: 1 / scaleY }, { scaleY }, { translateY: -footAnchorY }] };
  }) as StyleProp<ViewStyle>;
}

export const SvgOverlayLayer: React.FC<{
  style?: StyleProp<ViewStyle>; testID?: string; overflowVisible?: boolean; children: React.ReactNode;
}> = ({ style, testID, overflowVisible, children }) => (
  <Animated.View style={[StyleSheet.absoluteFill, style]} testID={testID}>
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={overflowVisible ? styles.overflowVisible : undefined}>
      {children}
    </Svg>
  </Animated.View>
);

const styles = StyleSheet.create({ overflowVisible: { overflow: 'visible' } });
