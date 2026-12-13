/**
 * Unified screen transition (`useScreenTransition`, `ScreenTransition`) and
 * modal enter/exit presence hook (`useModalMotion`).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, MODAL_MOTION, MS, OVERLAP, STAYS, reducedMs } from '@/utils/motion';

export type ScreenDirection = 1 | -1;

const ENTER_SHIFT = 40;
const SECTION_ENTER_Y = 14;
const ENTER_START_OPACITY = 0.35;
const REDUCED_START_OPACITY = 0.45;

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
  const enterShift = axis === 'y' ? SECTION_ENTER_Y : ENTER_SHIFT;
  const animateMount = enterOnMount && !instant;
  const shift = useSharedValue(animateMount && !reduced ? initialDirection * enterShift : 0);
  const o = useSharedValue(animateMount ? (reduced ? REDUCED_START_OPACITY : ENTER_START_OPACITY) : 1);

  useEffect(() => () => { cancelAnimation(shift); cancelAnimation(o); }, [shift, o]);

  const enter = useCallback((direction: ScreenDirection) => {
    cancelAnimation(shift); cancelAnimation(o);
    shift.value = reduced ? 0 : direction * enterShift;
    o.value = reduced ? REDUCED_START_OPACITY : ENTER_START_OPACITY;
    if (!reduced) shift.value = withTiming(0, { duration: durationMs, easing: EASE.enter });
    o.value = withTiming(1, { duration: reduced ? reducedMs(durationMs) : Math.min(MS.feedback, durationMs), easing: EASE.ui, ...STAYS });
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
  const contentY = useSharedValue(startOpen || reduced ? 0 : 8);

  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasVisible = useRef(visible);
  const exitingRef = useRef(false);

  const clearExitTimer = useCallback(() => {
    if (exitTimer.current !== null) { clearTimeout(exitTimer.current); exitTimer.current = null; }
  }, []);

  useEffect(() => () => {
    clearExitTimer();
    [backdropO, panelO, panelY, panelS, contentO, contentY].forEach(cancelAnimation);
  }, [clearExitTimer, backdropO, panelO, panelY, panelS, contentO, contentY]);

  useEffect(() => {
    clearExitTimer();
    if (visible) {
      wasVisible.current = true;
      exitingRef.current = false;
      setRendered(true);
      if (instant) {
        backdropO.value = 1; panelO.value = 1; panelY.value = 0; panelS.value = 1; contentO.value = 1; contentY.value = 0;
        return;
      }
      const enterDur = sheet ? MODAL_MOTION.sheetEnterMs : MODAL_MOTION.enterMs;
      const backdropDur = reduced ? reducedMs(MODAL_MOTION.backdropEnterMs) : MODAL_MOTION.backdropEnterMs;
      backdropO.value = 0; panelO.value = 0; contentO.value = 0;

      if (reduced) {
        panelY.value = 0; panelS.value = 1; contentY.value = 0;
        const fadeDur = reducedMs(enterDur);
        backdropO.value = withTiming(1, { duration: backdropDur, easing: EASE.ui, ...STAYS });
        panelO.value = withTiming(1, { duration: fadeDur, easing: EASE.ui, ...STAYS });
        contentO.value = withTiming(1, { duration: fadeDur, easing: EASE.ui, ...STAYS });
      } else {
        panelY.value = travelY;
        panelS.value = sheet ? 1 : MODAL_MOTION.popInFromScale;
        contentY.value = 8;
        backdropO.value = withTiming(1, { duration: backdropDur, easing: EASE.ui, ...STAYS });
        panelO.value = withTiming(1, { duration: MODAL_MOTION.backdropEnterMs, easing: EASE.ui, ...STAYS });
        panelY.value = withTiming(0, { duration: enterDur, easing: EASE.enterSoft });
        if (!sheet) panelS.value = withTiming(1, { duration: enterDur, easing: EASE.enter });
        contentO.value = withDelay(MODAL_MOTION.contentLagMs, withTiming(1, { duration: MODAL_MOTION.backdropEnterMs, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
        contentY.value = withDelay(MODAL_MOTION.contentLagMs, withTiming(0, { duration: MODAL_MOTION.enterMs, easing: EASE.enter }));
      }
      return;
    }

    if (!wasVisible.current && !exitingRef.current) return;
    wasVisible.current = false;
    exitingRef.current = true;
    if (instant) {
      exitingRef.current = false;
      backdropO.value = 0; panelO.value = 0; contentO.value = 0;
      setRendered(false);
      return;
    }

    const exitDur = sheet ? MODAL_MOTION.sheetExitMs : MODAL_MOTION.exitMs;
    const leadMs = reduced ? 0 : MODAL_MOTION.exitContentLeadMs;
    const finish = () => {
      exitTimer.current = null;
      if (wasVisible.current) return;
      exitingRef.current = false;
      setRendered(false);
    };

    if (reduced) {
      const fadeDur = reducedMs(exitDur);
      const t = { duration: fadeDur, easing: EASE.linear, ...STAYS };
      contentO.value = withTiming(0, t);
      panelO.value = withTiming(0, t);
      backdropO.value = withTiming(0, t);
      exitTimer.current = setTimeout(finish, fadeDur + OVERLAP.primaryMs);
    } else {
      const contentOutDur = Math.max(OVERLAP.secondaryMs, exitDur - leadMs);
      contentO.value = withTiming(0, { duration: contentOutDur, easing: EASE.linear, ...STAYS });
      contentY.value = withTiming(6, { duration: contentOutDur, easing: EASE.exitSoft });
      panelY.value = withDelay(leadMs, withTiming(Math.round(travelY * 0.72), { duration: exitDur, easing: EASE.exitSoft }));
      if (!sheet) panelS.value = withDelay(leadMs, withTiming(MODAL_MOTION.popOutToScale, { duration: exitDur, easing: EASE.exitSoft }));
      panelO.value = withDelay(leadMs, withTiming(0, { duration: exitDur, easing: EASE.linear, ...STAYS }), STAYS.reduceMotion);
      backdropO.value = withDelay(leadMs, withTiming(0, { duration: exitDur, easing: EASE.linear, ...STAYS }), STAYS.reduceMotion);
      exitTimer.current = setTimeout(finish, exitDur + leadMs + OVERLAP.primaryMs);
    }
  }, [visible, instant, reduced, sheet, travelY, clearExitTimer, backdropO, panelO, panelY, panelS, contentO, contentY]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));
  const panelStyle = useAnimatedStyle(() => ({ opacity: panelO.value, transform: [{ translateY: panelY.value }, { scale: panelS.value }] }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: contentO.value, transform: [{ translateY: contentY.value }] }));

  return { rendered, closing: rendered && !visible, backdropStyle, panelStyle, contentStyle };
}
