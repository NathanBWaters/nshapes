/**
 * The one screen change of the game (docs/motion/reviews/screen-change.md),
 * plus shared Disney-12 modal enter/exit presence (`useModalMotion`) so sheets
 * and dialogs animate cleanly both in and out with overlapping content choreography.
 *
 * A screen change is seen hundreds of times, so it answers on the very next
 * frame with zero blocked exit-before-mount dead air: `go(apply, direction)`
 * mounts the target screen immediately (`leaving: false`, never blocking taps)
 * and glides it cleanly into place from the directional offset (`MS.screen` /
 * `MS.quick`, `EASE.enter`) while fading up from `0.35 → 1` (`MS.feedback`,
 * `EASE.ui`). "Deeper" comes in from the right/below; "back" from the left/above.
 *
 * Reduced motion: no travel, a short `STAYS` fade (`0.45 → 1`).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, MODAL_MOTION, MS, OVERLAP, STAYS, reducedMs } from '@/utils/motion';

/** Which way a change goes: 1 deeper (the new screen comes from the right), -1 back */
export type ScreenDirection = 1 | -1;

/**
 * How far the new screen travels in.
 * ~10% of a phone's width for horizontal routes; subtle 14 px vertical lift for y-axis routes.
 */
const ENTER_SHIFT = 40;
/** Subtle vertical lift for in-screen section swaps (e.g. Camp hub ↔ tabs): zero horizontal viewport drift. */
const SECTION_ENTER_Y = 14;
/** Frame-1 visible opacity floor so incoming screens read immediately with zero blank-paper flash. */
const ENTER_START_OPACITY = 0.35;
const REDUCED_START_OPACITY = 0.45;

/**
 * Jest renders screen/modal transitions at once, so tests that tap and immediately
 * assert the next screen or unmounted modal keep working.
 * `__tests__/screenTransition.test.tsx` exercises the real animated path with `instant: false`.
 */
export const SCREEN_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export interface ScreenTransitionControl {
  /** Mount the target screen immediately via `apply` and glide it in from `direction` (0 ms dead air) */
  go: (apply: () => void, direction: ScreenDirection) => void;
  /** Style for the view that holds the current screen */
  style: StyleProp<ViewStyle>;
  /** Always `false` — immediate-mount transitions never block incoming screen taps */
  leaving: boolean;
}

/**
 * The screen change as a hook, for components that switch their own screens
 * (`Game`, `AdventureMode`, `Camp`). The first screen enters on mount when `enterOnMount` is true.
 */
export function useScreenTransition({
  instant = SCREEN_INSTANT,
  enterOnMount = true,
  initialDirection = 1,
  axis = 'x',
  durationMs = MS.screen,
}: {
  instant?: boolean;
  enterOnMount?: boolean;
  initialDirection?: ScreenDirection;
  /** `'x'` for full-screen routes (default); `'y'` for in-screen section swaps (zero horizontal overflow). */
  axis?: 'x' | 'y';
  /** Enter duration token from `MS` (default `MS.screen`). */
  durationMs?: number;
} = {}): ScreenTransitionControl {
  const reduced = useReducedMotion();
  const enterShift = axis === 'y' ? SECTION_ENTER_Y : ENTER_SHIFT;
  const animateMount = enterOnMount && !instant;
  const shift = useSharedValue(animateMount && !reduced ? initialDirection * enterShift : 0);
  const o = useSharedValue(animateMount ? (reduced ? REDUCED_START_OPACITY : ENTER_START_OPACITY) : 1);

  useEffect(() => () => {
    cancelAnimation(shift);
    cancelAnimation(o);
  }, [shift, o]);

  const enter = useCallback((direction: ScreenDirection) => {
    cancelAnimation(shift);
    cancelAnimation(o);
    shift.value = reduced ? 0 : direction * enterShift;
    o.value = reduced ? REDUCED_START_OPACITY : ENTER_START_OPACITY;
    if (!reduced) {
      shift.value = withTiming(0, { duration: durationMs, easing: EASE.enter });
    }
    o.value = withTiming(1, {
      duration: reduced ? reducedMs(durationMs) : Math.min(MS.feedback, durationMs),
      easing: EASE.ui,
      ...STAYS,
    });
  }, [reduced, enterShift, durationMs, shift, o]);

  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    if (animateMount) enter(initialDirection);
  }, [animateMount, enter, initialDirection]);

  const go = useCallback((apply: () => void, direction: ScreenDirection) => {
    // Immediate mount: run `apply` on the tap tick (0 ms blocked exit-before-mount dead air)
    // and smoothly glide the newly mounted screen into place.
    apply();
    if (!instant) {
      enter(direction);
    }
  }, [instant, enter]);

  const style = useAnimatedStyle(() => {
    const s = shift.value;
    const op = o.value;
    if (s === 0 && op === 1) {
      return { opacity: 1 };
    }
    return {
      opacity: op,
      transform: axis === 'y' ? [{ translateY: s }] : [{ translateX: s }],
    };
  });

  return { go, style, leaving: false };
}

interface ScreenTransitionProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

/**
 * Wrapper for a screen that is simply mounted in place of another:
 * arrives the way every screen arrives, deeper.
 */
export function ScreenTransition({ children, style }: ScreenTransitionProps) {
  const t = useScreenTransition();
  return <Animated.View style={[{ flex: 1 }, t.style, style]}>{children}</Animated.View>;
}

/**
 * Disney-12 Modal & Sheet Presence Hook (`MODAL_MOTION`):
 * - Keeps the modal mounted through its exit transition in live builds (instant unmount under Jest).
 * - Backdrop fades independently (`backdropEnterMs` / `backdropExitMs`).
 * - Panel rises softly with `EASE.enterSoft` and departs in `exitMs` with `EASE.exitSoft`.
 * - Interior content trails panel on enter (`MODAL_MOTION.contentLagMs`) and leaves
 *   `MODAL_MOTION.exitContentLeadMs` BEFORE the panel collapses on exit!
 * - Reduced motion drops travel/scale and keeps crisp `STAYS` opacity crossfades.
 */
export function useModalMotion(
  visible: boolean,
  options: {
    /** Rise distance in px (default `28` for centered dialogs, `96` for bottom sheets) */
    travelY?: number;
    /** Whether this is a large sheet (`sheetEnterMs`/`sheetExitMs`) vs quick dialog (`enterMs`/`exitMs`) */
    sheet?: boolean;
    instant?: boolean;
  } = {}
) {
  const { travelY = 28, sheet = false, instant = SCREEN_INSTANT } = options;
  const reduced = useReducedMotion();
  const [rendered, setRendered] = useState(visible);
  const [closingState, setClosingState] = useState(false);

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
    if (exitTimer.current !== null) {
      clearTimeout(exitTimer.current);
      exitTimer.current = null;
    }
  }, []);

  useEffect(() => () => {
    clearExitTimer();
    cancelAnimation(backdropO);
    cancelAnimation(panelO);
    cancelAnimation(panelY);
    cancelAnimation(panelS);
    cancelAnimation(contentO);
    cancelAnimation(contentY);
  }, [clearExitTimer, backdropO, panelO, panelY, panelS, contentO, contentY]);

  useEffect(() => {
    clearExitTimer();

    if (visible) {
      wasVisible.current = true;
      exitingRef.current = false;
      setRendered(true);
      setClosingState(false);

      if (instant) {
        backdropO.value = 1;
        panelO.value = 1;
        panelY.value = 0;
        panelS.value = 1;
        contentO.value = 1;
        contentY.value = 0;
        return;
      }

      const enterDur = sheet ? MODAL_MOTION.sheetEnterMs : MODAL_MOTION.enterMs;
      const backdropDur = reduced ? reducedMs(MODAL_MOTION.backdropEnterMs) : MODAL_MOTION.backdropEnterMs;

      backdropO.value = 0;
      panelO.value = 0;
      contentO.value = 0;

      if (reduced) {
        panelY.value = 0;
        panelS.value = 1;
        contentY.value = 0;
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
        if (!sheet) {
          panelS.value = withTiming(1, { duration: enterDur, easing: EASE.enter });
        }
        // Content trails container by MODAL_MOTION.contentLagMs (48ms overlap)
        contentO.value = withDelay(
          MODAL_MOTION.contentLagMs,
          withTiming(1, { duration: MODAL_MOTION.backdropEnterMs, easing: EASE.ui, ...STAYS }),
          STAYS.reduceMotion
        );
        contentY.value = withDelay(
          MODAL_MOTION.contentLagMs,
          withTiming(0, { duration: MODAL_MOTION.enterMs, easing: EASE.enter })
        );
      }
      return;
    }

    if (!wasVisible.current && !exitingRef.current) return;
    wasVisible.current = false;
    exitingRef.current = true;

    if (instant) {
      exitingRef.current = false;
      backdropO.value = 0;
      panelO.value = 0;
      contentO.value = 0;
      setRendered(false);
      setClosingState(false);
      return;
    }

    setClosingState(true);
    const exitDur = sheet ? MODAL_MOTION.sheetExitMs : MODAL_MOTION.exitMs;
    const leadMs = reduced ? 0 : MODAL_MOTION.exitContentLeadMs;
    const totalOutMs = reduced ? reducedMs(exitDur) : exitDur + leadMs;

    const finish = () => {
      exitTimer.current = null;
      if (wasVisible.current) return;
      exitingRef.current = false;
      setRendered(false);
      setClosingState(false);
    };

    if (reduced) {
      const fadeDur = reducedMs(exitDur);
      contentO.value = withTiming(0, { duration: fadeDur, easing: EASE.linear, ...STAYS });
      panelO.value = withTiming(0, { duration: fadeDur, easing: EASE.linear, ...STAYS });
      backdropO.value = withTiming(0, { duration: fadeDur, easing: EASE.linear, ...STAYS });
      exitTimer.current = setTimeout(finish, fadeDur + OVERLAP.primaryMs);
    } else {
      // Exit inversion: content fades out 48ms BEFORE the panel collapses; linear fade reaches 0 cleanly before unmount
      const contentOutDur = Math.max(OVERLAP.secondaryMs, exitDur - leadMs);
      contentO.value = withTiming(0, { duration: contentOutDur, easing: EASE.linear, ...STAYS });
      contentY.value = withTiming(6, { duration: contentOutDur, easing: EASE.exitSoft });

      panelY.value = withDelay(leadMs, withTiming(Math.round(travelY * 0.72), { duration: exitDur, easing: EASE.exitSoft }));
      if (!sheet) {
        panelS.value = withDelay(leadMs, withTiming(MODAL_MOTION.popOutToScale, { duration: exitDur, easing: EASE.exitSoft }));
      }
      panelO.value = withDelay(
        leadMs,
        withTiming(0, { duration: exitDur, easing: EASE.linear, ...STAYS }),
        STAYS.reduceMotion
      );
      backdropO.value = withDelay(
        leadMs,
        withTiming(0, { duration: exitDur, easing: EASE.linear, ...STAYS }),
        STAYS.reduceMotion
      );
      exitTimer.current = setTimeout(finish, totalOutMs + OVERLAP.primaryMs);
    }
  }, [visible, instant, reduced, sheet, travelY, clearExitTimer, backdropO, panelO, panelY, panelS, contentO, contentY]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropO.value,
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelO.value,
    transform: [{ translateY: panelY.value }, { scale: panelS.value }],
  }));

  const contentStyle = useAnimatedStyle(() => ({
    opacity: contentO.value,
    transform: [{ translateY: contentY.value }],
  }));

  // Synchronous closing flag: flips to `true` on the exact render `visible` turns false so taps pass through immediately
  const closing = closingState || (rendered && !visible);

  return { rendered, closing, backdropStyle, panelStyle, contentStyle };
}
