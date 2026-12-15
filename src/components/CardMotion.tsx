/**
 * How a card moves in its slot: deal sweep, pick lift, hint hop, and wrong-pick shake + crimson X.
 * Pure GPU transform/opacity, gated on `useAppActive()` with `cancelAnimation` cleanup.
 */
import React, { memo, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, ReduceMotion, useAnimatedStyle, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, MS, SHAKE, SPRING, SQUASH_TIER, STAYS, exitMs, geometricShakeKeyframes, volumeScale } from '@/utils/motion';
import { PAPER, RADIUS } from '@/utils/colors';

const MISS_SHAKE_PX = geometricShakeKeyframes(12, 3, SHAKE.decay, -1);

export const CARD_MOTION = {
  dealFromScale: 0.72, dealMs: 190, dealFadeMs: MS.feedback, dealSweepMs: 120,
  pickedScale: 1.045, pickedPopScale: 1.1, pickedPopMs: 80, confirmMs: 80,
  leaveAfterMs: 110, hopRestMs: 1500, hopCrouchMs: 32,
  missShakePx: MISS_SHAKE_PX, missShakeMs: [40, 56, 56, 68],
  missWashOpacity: 0.34, missWashColor: '#EF4444',
  missXPopScale: 1.38, missXPopMs: 96, missXHoldMs: 320, missXFadeMs: 140,
  missLeaveAtMs: 240, missLeaveScale: 0.88, missReturnAtMs: 700, missHoldMs: 900,
} as const;

const MISTAKE_X_STROKES: readonly [number, number, number, number, string, number][] = [
  [18, 20, 84, 86, 'rgba(54, 41, 32, 0.28)', 27],
  [17, 17, 83, 83, PAPER.stickerWhite, 26],
  [17, 17, 83, 83, PAPER.ink, 20],
  [17, 17, 83, 83, PAPER.crimson, 14],
  [19, 18, 81, 80, '#F07B72', 4.5],
];

export const MistakeXOverlay: React.FC<{ effects?: boolean; holdMs?: number }> = ({
  effects = true, holdMs = CARD_MOTION.missXHoldMs,
}) => {
  const reduced = useReducedMotion();
  const allowMotion = effects && !reduced;
  const xOp = useSharedValue(0);
  const xScale = useSharedValue(allowMotion ? CARD_MOTION.missXPopScale : 1);
  const xRot = useSharedValue(allowMotion ? -7 : 0);

  useEffect(() => {
    const safeHold = Math.max(160, holdMs);
    xOp.value = withSequence(
      withTiming(1, { duration: 42, easing: EASE.ui, ...STAYS }),
      withDelay(safeHold, withTiming(0, { duration: CARD_MOTION.missXFadeMs, easing: EASE.exitSoft, ...STAYS }), STAYS.reduceMotion)
    );
    if (allowMotion) {
      xScale.value = CARD_MOTION.missXPopScale;
      xScale.value = withTiming(1, { duration: CARD_MOTION.missXPopMs, easing: EASE.pop });
      xRot.value = -7;
      xRot.value = withTiming(0, { duration: CARD_MOTION.missXPopMs, easing: EASE.pop });
    } else {
      xScale.value = 1; xRot.value = 0;
    }
    return () => { cancelAnimation(xOp); cancelAnimation(xScale); cancelAnimation(xRot); };
  }, [allowMotion, holdMs, xOp, xScale, xRot]);

  const xStyle = useAnimatedStyle(() => ({
    opacity: xOp.value,
    transform: [{ scale: xScale.value }, { rotate: `${xRot.value}deg` }],
  }));

  return (
    <View testID="card-miss-x" pointerEvents="none" style={st.missXWrap}>
      <Animated.View style={[st.missXBadge, xStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          {MISTAKE_X_STROKES.map(([x1, y1, x2, y2, stroke, sw], i) => (
            <React.Fragment key={i}>
              <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
              <Line x1={x2} y1={y1} x2={x1} y2={y2} stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
            </React.Fragment>
          ))}
        </Svg>
      </Animated.View>
    </View>
  );
};

interface Props {
  selected: boolean; pointedOut: boolean; dealDelayMs: number;
  missed?: boolean; keepVisibleOnMiss?: boolean; effects?: boolean; children: React.ReactNode;
}

const CardMotion: React.FC<Props> = memo(function CardMotion({
  selected, pointedOut, dealDelayMs, missed = false, keepVisibleOnMiss = false, effects = true, children,
}) {
  const reduced = useReducedMotion();
  const appActive = useAppActive();
  const moves = effects && !reduced;
  const dealShown = useSharedValue(0);
  const dealScale = useSharedValue(moves ? CARD_MOTION.dealFromScale : 1);
  const lift = useSharedValue(1);
  const hop = useSharedValue(0);
  const hopSquashY = useSharedValue(1);
  const missX = useSharedValue(0);
  const missWash = useSharedValue(0);
  const missLeaveOp = useSharedValue(0);
  const missLeaveScale = useSharedValue(0);
  const mounted = useRef(false);

  useEffect(() => {
    if (!moves) {
      dealScale.value = 1;
      dealShown.value = withTiming(1, { duration: CARD_MOTION.dealFadeMs / 2, easing: EASE.ui, ...STAYS });
    } else {
      dealShown.value = withDelay(dealDelayMs, withTiming(1, { duration: CARD_MOTION.dealFadeMs, easing: EASE.ui }));
      dealScale.value = withDelay(dealDelayMs, withTiming(1, { duration: CARD_MOTION.dealMs, easing: EASE.pop }));
    }
    return () => { cancelAnimation(dealShown); cancelAnimation(dealScale); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!moves) { cancelAnimation(lift); lift.value = 1; return; }
    if (!mounted.current) return;
    lift.value = selected
      ? withSequence(withTiming(CARD_MOTION.pickedPopScale, { duration: CARD_MOTION.pickedPopMs, easing: EASE.ui }), withSpring(CARD_MOTION.pickedScale, SPRING.lively))
      : withTiming(1, { duration: MS.feedback, easing: EASE.ui });
    return () => cancelAnimation(lift);
  }, [selected, moves, lift]);

  const hopping = pointedOut && !selected && moves && appActive;
  const hopPhaseOffsetMs = Math.min(180, Math.round(dealDelayMs * 0.9));
  useEffect(() => {
    if (!hopping) {
      cancelAnimation(hop); cancelAnimation(hopSquashY);
      if (hop.value !== 0) hop.value = withTiming(0, { duration: 90, easing: EASE.ui });
      if (hopSquashY.value !== 1) hopSquashY.value = withTiming(1, { duration: 90, easing: EASE.ui });
      return;
    }
    const c = CARD_MOTION.hopCrouchMs;
    const hopCycle = withSequence(
      withTiming(0, { duration: c, easing: EASE.ui }), withTiming(1, { duration: 136, easing: EASE.enter }),
      withTiming(0, { duration: 118, easing: EASE.impact }), withTiming(0, { duration: c, easing: EASE.ui }),
      withTiming(0.48, { duration: 96, easing: EASE.enter }), withTiming(0, { duration: 88, easing: EASE.impact }),
      withDelay(CARD_MOTION.hopRestMs, withTiming(0, { duration: 1, easing: EASE.linear }))
    );
    const squashCycle = withSequence(
      withTiming(0.94, { duration: c, easing: EASE.ui }), withTiming(1.04, { duration: 64, easing: EASE.enter }),
      withTiming(1, { duration: 72, easing: EASE.ui }), withTiming(1.02, { duration: 118, easing: EASE.impact }),
      withTiming(0.95, { duration: c, easing: EASE.ui }), withTiming(1.025, { duration: 96, easing: EASE.enter }),
      withTiming(0.98, { duration: 88, easing: EASE.impact }), withTiming(1, { duration: 80, easing: EASE.ui }),
      withDelay(Math.max(1, CARD_MOTION.hopRestMs - 80), withTiming(1, { duration: 1, easing: EASE.linear }))
    );
    // 2 lively attention hop cycles (~4 hops), then rests cleanly on the golden highlight (0 idle RAFs)
    hop.value = withDelay(hopPhaseOffsetMs, withRepeat(hopCycle, 2));
    hopSquashY.value = withDelay(hopPhaseOffsetMs, withRepeat(squashCycle, 2));
    return () => { cancelAnimation(hop); cancelAnimation(hopSquashY); };
  }, [hopping, hopPhaseOffsetMs, hop, hopSquashY]);

  useEffect(() => {
    if (!missed) return;
    const keep = { reduceMotion: ReduceMotion.Never } as const;
    missWash.value = withSequence(
      withTiming(CARD_MOTION.missWashOpacity, { duration: MS.feedback, easing: EASE.ui, ...keep }),
      withDelay(CARD_MOTION.missReturnAtMs - MS.feedback, withTiming(0, { duration: MS.feedback, easing: EASE.ui, ...keep }), ReduceMotion.Never)
    );
    if (!keepVisibleOnMiss) {
      const leaveMs = exitMs(MS.quick);
      const returnDelay = CARD_MOTION.missReturnAtMs - CARD_MOTION.missLeaveAtMs - leaveMs;
      missLeaveOp.value = withSequence(
        withDelay(CARD_MOTION.missLeaveAtMs, withTiming(1, { duration: leaveMs, easing: EASE.exitSoft, ...keep }), ReduceMotion.Never),
        withDelay(returnDelay, withTiming(0, { duration: MS.feedback, easing: EASE.ui, ...keep }), ReduceMotion.Never)
      );
      missLeaveScale.value = withSequence(
        withDelay(CARD_MOTION.missLeaveAtMs, withTiming(1, { duration: leaveMs, easing: EASE.ui, ...keep }), ReduceMotion.Never),
        withDelay(returnDelay, withTiming(0, { duration: MS.feedback, easing: EASE.ui, ...keep }), ReduceMotion.Never)
      );
    } else {
      missLeaveOp.value = 0; missLeaveScale.value = 0;
    }
    if (moves) {
      const last = CARD_MOTION.missShakePx.length - 1;
      missX.value = withSequence(...CARD_MOTION.missShakePx.map((px, i) =>
        withTiming(px, { duration: CARD_MOTION.missShakeMs[i], easing: i === 0 || i === last ? EASE.ui : EASE.drift })
      ));
    }
    return () => {
      [missX, missWash, missLeaveOp, missLeaveScale].forEach(sv => { cancelAnimation(sv); sv.value = 0; });
    };
  }, [missed, keepVisibleOnMiss, moves, missX, missWash, missLeaveOp, missLeaveScale]);

  useEffect(() => { mounted.current = true; }, []);

  const style = useAnimatedStyle(() => {
    const baseScale = dealScale.value * lift.value * (moves ? 1 - (1 - CARD_MOTION.missLeaveScale) * missLeaveScale.value : 1);
    const vol = volumeScale(hopSquashY.value, SQUASH_TIER.ui.conserve, 0.9, 1.08);
    return {
      opacity: dealShown.value * (1 - missLeaveOp.value),
      transform: [{ translateX: missX.value }, { translateY: -8 * hop.value }, { scaleX: baseScale * vol.scaleX }, { scaleY: baseScale * vol.scaleY }],
    };
  });
  const washStyle = useAnimatedStyle(() => ({ opacity: missWash.value }));

  return (
    <Animated.View style={[st.fill, style]}>
      {children}
      {missed && <Animated.View pointerEvents="none" style={[st.wash, washStyle]} />}
      {missed && <MistakeXOverlay effects={effects} holdMs={keepVisibleOnMiss ? 540 : CARD_MOTION.missXHoldMs} />}
    </Animated.View>
  );
});

export const CardLeaving: React.FC<{ effects?: boolean; children: React.ReactNode }> = memo(function CardLeaving({ children }) {
  const shown = useSharedValue(1);
  useEffect(() => {
    shown.value = withDelay(CARD_MOTION.leaveAfterMs, withTiming(0, { duration: 1, ...STAYS }), STAYS.reduceMotion);
    return () => cancelAnimation(shown);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View pointerEvents="none" style={[st.fill, style]}>{children}</Animated.View>;
});

const st = StyleSheet.create({
  fill: { flex: 1 },
  wash: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS.module, backgroundColor: CARD_MOTION.missWashColor },
  missXWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', zIndex: 25 },
  missXBadge: { width: '80%', height: '80%', alignItems: 'center', justifyContent: 'center' },
});

export default CardMotion;
