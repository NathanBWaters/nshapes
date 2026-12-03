/**
 * Self-drawing storybook ink SVG strokes (`AnimatedInkLine` & `AnimatedInkCheck`).
 *
 * Drives `strokeDashoffset` from `length -> 0` on a module-top-level Reanimated
 * SVG component using `EASE.enter` (`MS.move` default). Zero `Math.random()`,
 * zero infinite loops, and guaranteed `cancelAnimation` cleanup on unmount.
 * Under Reduced Motion (`reduced === true`), renders `strokeDashoffset: 0`
 * immediately with a crisp `STAYS` opacity fade (`reducedMs(MS.quick)`).
 */
import React, { useEffect } from 'react';
import Animated, {
  cancelAnimation,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Line, Path, Svg } from 'react-native-svg';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, MS, STAYS, reducedMs } from '@/utils/motion';

const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const CHECK_PATH_D = 'M 5 12.5 L 10 17.5 L 19.5 7';
export const INK_CHECK_LENGTH = Math.ceil(Math.hypot(5, 5) + Math.hypot(9.5, 10.5)) + 1;

/** Pure deterministic line length clamped to >= 1 so degenerate zero-length dashes never occur. */
export const inkLineLength = (x1: number, y1: number, x2: number, y2: number): number =>
  Math.max(1, Math.hypot(x2 - x1, y2 - y1));

function useInkDrawProps(
  length: number,
  durationMs: number,
  delayMs: number,
  active: boolean,
  reduced: boolean
) {
  const offset = useSharedValue(active && reduced ? 0 : length);
  const strokeOpacity = useSharedValue(active ? (reduced || delayMs > 0 ? 0 : 1) : 0);

  useEffect(() => {
    cancelAnimation(offset);
    cancelAnimation(strokeOpacity);

    if (!active) {
      offset.value = length;
      strokeOpacity.value = 0;
      return;
    }

    if (reduced) {
      offset.value = 0;
      strokeOpacity.value = 0;
      const fade = withTiming(1, {
        duration: reducedMs(MS.quick),
        easing: EASE.ui,
        ...STAYS,
      });
      strokeOpacity.value =
        delayMs > 0 ? withDelay(delayMs, fade, STAYS.reduceMotion) : fade;
      return () => {
        cancelAnimation(offset);
        cancelAnimation(strokeOpacity);
      };
    }

    offset.value = length;
    const draw = withTiming(0, { duration: durationMs, easing: EASE.enter });
    if (delayMs > 0) {
      strokeOpacity.value = 0;
      strokeOpacity.value = withDelay(
        delayMs,
        withTiming(1, { duration: 16, easing: EASE.linear })
      );
      offset.value = withDelay(delayMs, draw);
    } else {
      strokeOpacity.value = 1;
      offset.value = draw;
    }

    return () => {
      cancelAnimation(offset);
      cancelAnimation(strokeOpacity);
    };
  }, [active, reduced, length, durationMs, delayMs, offset, strokeOpacity]);

  return useAnimatedProps(() => ({
    strokeDashoffset: offset.value,
    strokeOpacity: strokeOpacity.value,
  }));
}

export interface AnimatedInkLineProps {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeWidth: number;
  durationMs?: number;
  delayMs?: number;
  active?: boolean;
  reduced?: boolean;
  testID?: string;
}

/**
 * Self-drawing SVG `<Line>` stroke for use inside `<Svg>` (or standalone Jest render).
 */
export const AnimatedInkLine: React.FC<AnimatedInkLineProps> = ({
  x1,
  y1,
  x2,
  y2,
  stroke,
  strokeWidth,
  durationMs = MS.move,
  delayMs = 0,
  active = true,
  reduced,
  testID,
}) => {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;
  const length = inkLineLength(x1, y1, x2, y2);
  const animatedProps = useInkDrawProps(length, durationMs, delayMs, active, isReduced);

  return (
    <AnimatedLine
      testID={testID}
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeDasharray={[length, length]}
      animatedProps={animatedProps}
    />
  );
};

export interface AnimatedInkCheckProps {
  size: number;
  color: string;
  strokeWidth?: number;
  delayMs?: number;
  durationMs?: number;
  active?: boolean;
  reduced?: boolean;
  testID?: string;
}

/**
 * Self-drawing SVG checkmark badge icon in a crisp `24x24` coordinate box.
 */
export const AnimatedInkCheck: React.FC<AnimatedInkCheckProps> = ({
  size,
  color,
  strokeWidth = 3,
  delayMs = 0,
  durationMs = MS.move,
  active = true,
  reduced,
  testID,
}) => {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;
  const animatedProps = useInkDrawProps(INK_CHECK_LENGTH, durationMs, delayMs, active, isReduced);

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={testID}>
      <AnimatedPath
        d={CHECK_PATH_D}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={[INK_CHECK_LENGTH, INK_CHECK_LENGTH]}
        animatedProps={animatedProps}
      />
    </Svg>
  );
};
