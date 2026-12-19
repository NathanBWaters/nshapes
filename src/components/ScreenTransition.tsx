/**
 * Unified screen transition (`useScreenTransition`, `ScreenTransition`) and
 * modal enter/exit presence hook (`useModalMotion`).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  EASE,
  MODAL_MOTION,
  MS,
  OVERLAP,
  SCREEN_SHIFT,
  reducedFadeMs,
  stayDelay,
  stayTiming,
} from '@/utils/motion';

export type ScreenDirection = 1 | -1;

export const SCREEN_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export interface ScreenTransitionControl {
  go: (apply: () => void, direction: ScreenDirection) => void;
  style: StyleProp<ViewStyle>;
  leaving: boolean;
}

export function useScreenTransition({
  instant = SCREEN_INSTANT, enterOnMount = true, initialDirection = 1, axis = 'x', durationMs = MS.screen,
}: {
  instant?: boolean; enterOnMount?: boolean; initialDirection?: ScreenDirection; axis?: 'x' | 'y'; durationMs?: number;
} = {}): ScreenTransitionControl {
  const reduced = useReducedMotion();
  const enterShift = axis === 'y' ? SCREEN_SHIFT.subtlePx : SCREEN_SHIFT.majorPx;
  const animateMount = enterOnMount && !instant;
  const shift = useSharedValue(animateMount && !reduced ? initialDirection * enterShift : 0);
  const o = useSharedValue(
    animateMount ? (reduced ? SCREEN_SHIFT.reducedStartOpacity : SCREEN_SHIFT.enterStartOpacity) : 1
  );

  useEffect(() => () => { cancelAnimation(shift); cancelAnimation(o); }, [shift, o]);

  const enter = useCallback((direction: ScreenDirection) => {
    cancelAnimation(shift); cancelAnimation(o);
    shift.value = reduced ? 0 : direction * enterShift;
    o.value = reduced ? SCREEN_SHIFT.reducedStartOpacity : SCREEN_SHIFT.enterStartOpacity;
    if (!reduced) shift.value = withTiming(0, { duration: durationMs, easing: EASE.enter });
    o.value = stayTiming(1, {
      duration: reduced ? reducedFadeMs(durationMs) : Math.min(MS.feedback, durationMs),
      easing: EASE.ui,
    });
  }, [reduced, enterShift, durationMs, shift, o]);

  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    if (animateMount) enter(initialDirection);
  }, [animateMount, enter, initialDirection]);

  const go = useCallback((apply: () => void, direction: ScreenDirection) => {
    apply();
    if (!instant) enter(direction);
  }, [instant, enter]);

  const style = useAnimatedStyle(() => {
    const s = shift.value;
    const op = o.value;
    // Deliberately drop `transform` once settled so `position: fixed` web descendants/overlays
    // inside settled screens are not trapped in a transform containing block (transient during enter only).
    if (s === 0 && op === 1) return { opacity: 1 };
    return { opacity: op, transform: axis === 'y' ? [{ translateY: s }] : [{ translateX: s }] };
  });

  return { go, style, leaving: false };
}

export function ScreenTransition({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useScreenTransition();
  return <Animated.View style={[{ flex: 1 }, t.style, style]}>{children}</Animated.View>;
}

export function useModalMotion(
  visible: boolean,
  options: { travelY?: number; sheet?: boolean; instant?: boolean } = {}
) {
  const { travelY = 28, sheet = false, instant = SCREEN_INSTANT } = options;
  const reduced = useReducedMotion();
  const [rendered, setRendered] = useState(visible);

  const startOpen = instant && visible;
  const backdropO = useSharedValue(startOpen ? 1 : 0);
  const panelO = useSharedValue(startOpen ? 1 : 0);
  const panelY = useSharedValue(startOpen || reduced ? 0 : travelY);
  const panelS = useSharedValue(startOpen || reduced || sheet ? 1 : MODAL_MOTION.popInFromScale);
  const contentO = useSharedValue(startOpen ? 1 : 0);
  const contentY = useSharedValue(startOpen || reduced ? 0 : MODAL_MOTION.contentTravelY);

  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasVisible = useRef(visible);
  const exitingRef = useRef(false);
  const exitSeqRef = useRef(0);

  const clearExitTimer = useCallback(() => {
    if (exitTimer.current !== null) { clearTimeout(exitTimer.current); exitTimer.current = null; }
  }, []);

  useEffect(() => () => {
    clearExitTimer();
    exitSeqRef.current += 1;
    [backdropO, panelO, panelY, panelS, contentO, contentY].forEach(cancelAnimation);
  }, [clearExitTimer, backdropO, panelO, panelY, panelS, contentO, contentY]);

  useEffect(() => {
    clearExitTimer();
    if (visible) {
      const wasExiting = exitingRef.current;
      wasVisible.current = true;
      exitingRef.current = false;
      exitSeqRef.current += 1;
      setRendered(true);
      [backdropO, panelO, panelY, panelS, contentO, contentY].forEach(cancelAnimation);

      if (instant) {
        backdropO.value = 1; panelO.value = 1; panelY.value = 0; panelS.value = 1; contentO.value = 1; contentY.value = 0;
        return;
      }

      const enterDur = sheet ? MODAL_MOTION.sheetEnterMs : MODAL_MOTION.enterMs;
      const backdropDur = reduced ? reducedFadeMs(MODAL_MOTION.backdropEnterMs) : MODAL_MOTION.backdropEnterMs;

      if (reduced) {
        if (!wasExiting) {
          backdropO.value = 0; panelO.value = 0; contentO.value = 0;
        }
        panelY.value = 0; panelS.value = 1; contentY.value = 0;
        const fadeDur = reducedFadeMs(enterDur);
        backdropO.value = stayTiming(1, { duration: backdropDur, easing: EASE.ui });
        panelO.value = stayTiming(1, { duration: fadeDur, easing: EASE.ui });
        contentO.value = stayTiming(1, { duration: fadeDur, easing: EASE.ui });
      } else {
        // When interrupting an in-flight exit (`wasExiting`), animate smoothly from current
        // shared values instead of snapping back to 0 / `travelY` (zero 1-frame reopen blink).
        if (!wasExiting) {
          backdropO.value = 0;
          panelO.value = 0;
          contentO.value = 0;
          panelY.value = travelY;
          panelS.value = sheet ? 1 : MODAL_MOTION.popInFromScale;
          contentY.value = MODAL_MOTION.contentTravelY;
        }
        backdropO.value = stayTiming(1, { duration: backdropDur, easing: EASE.ui });
        panelO.value = stayTiming(1, { duration: MODAL_MOTION.backdropEnterMs, easing: EASE.ui });
        panelY.value = withTiming(0, { duration: enterDur, easing: EASE.enterSoft });
        if (!sheet) panelS.value = withTiming(1, { duration: enterDur, easing: EASE.enter });
        const contentLag = wasExiting ? 0 : MODAL_MOTION.contentLagMs;
        const contentFade = stayTiming(1, { duration: MODAL_MOTION.backdropEnterMs, easing: EASE.ui });
        const contentSlide = withTiming(0, { duration: MODAL_MOTION.enterMs, easing: EASE.enter });
        contentO.value = contentLag > 0 ? stayDelay(contentLag, contentFade) : contentFade;
        contentY.value = contentLag > 0 ? withDelay(contentLag, contentSlide) : contentSlide;
      }
      return;
    }

    if (!wasVisible.current && !exitingRef.current) return;
    wasVisible.current = false;
    exitingRef.current = true;
    const seq = ++exitSeqRef.current;

    if (instant) {
      exitingRef.current = false;
      backdropO.value = 0; panelO.value = 0; contentO.value = 0;
      setRendered(false);
      return;
    }

    const exitDur = sheet ? MODAL_MOTION.sheetExitMs : MODAL_MOTION.exitMs;
    const leadMs = reduced ? 0 : MODAL_MOTION.exitContentLeadMs;

    let settled = false;
    const finish = (targetSeq: number) => {
      if (settled || targetSeq !== exitSeqRef.current || wasVisible.current) return;
      settled = true;
      clearExitTimer();
      exitingRef.current = false;
      setRendered(false);
    };

    // In real Web/Native runtimes, finish directly from the Reanimated completion callback on the
    // exact final frame (with `exitTimer` as a backgrounding safety fallback). Under Jest's mock,
    // `withTiming` resolves synchronously ignoring duration, so let fake-timer `exitTimer` govern.
    const driveFromCallback = !SCREEN_INSTANT;
    const onAnimFinish = (targetSeq: number) => {
      finish(targetSeq);
    };

    if (reduced) {
      const fadeDur = reducedFadeMs(exitDur);
      const backdropOutDur = reducedFadeMs(MODAL_MOTION.backdropExitMs);
      contentO.value = stayTiming(0, { duration: fadeDur, easing: EASE.linear });
      backdropO.value = stayTiming(0, { duration: backdropOutDur, easing: EASE.linear });
      panelO.value = stayTiming(
        0,
        { duration: fadeDur, easing: EASE.linear },
        driveFromCallback ? (finished) => { 'worklet'; if (finished) runOnJS(onAnimFinish)(seq); } : undefined
      );
      if (!settled) exitTimer.current = setTimeout(() => finish(seq), fadeDur + OVERLAP.primaryMs);
    } else {
      const contentOutDur = Math.max(OVERLAP.secondaryMs, exitDur - leadMs);
      const backdropOutDur = Math.min(exitDur, MODAL_MOTION.backdropExitMs);
      contentO.value = stayTiming(0, { duration: contentOutDur, easing: EASE.linear });
      contentY.value = withTiming(MODAL_MOTION.contentExitY, { duration: contentOutDur, easing: EASE.exitSoft });
      panelY.value = withDelay(
        leadMs,
        withTiming(Math.round(travelY * MODAL_MOTION.contentExitRatio), { duration: exitDur, easing: EASE.exitSoft })
      );
      if (!sheet) {
        panelS.value = withDelay(leadMs, withTiming(MODAL_MOTION.popOutToScale, { duration: exitDur, easing: EASE.exitSoft }));
      }
      backdropO.value = stayDelay(leadMs, stayTiming(0, { duration: backdropOutDur, easing: EASE.linear }));
      panelO.value = stayDelay(
        leadMs,
        stayTiming(
          0,
          { duration: exitDur, easing: EASE.linear },
          driveFromCallback ? (finished) => { 'worklet'; if (finished) runOnJS(onAnimFinish)(seq); } : undefined
        )
      );
      if (!settled) exitTimer.current = setTimeout(() => finish(seq), exitDur + leadMs + OVERLAP.primaryMs);
    }
  }, [visible, instant, reduced, sheet, travelY, clearExitTimer, backdropO, panelO, panelY, panelS, contentO, contentY]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));
  const panelStyle = useAnimatedStyle(() => ({ opacity: panelO.value, transform: [{ translateY: panelY.value }, { scale: panelS.value }] }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: contentO.value, transform: [{ translateY: contentY.value }] }));

  return { rendered, closing: rendered && !visible, backdropStyle, panelStyle, contentStyle };
}
