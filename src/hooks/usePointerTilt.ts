import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ViewStyle } from 'react-native';
import {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, SPRING, TILT } from '@/utils/motion';
import { isFinePointerWeb } from '@/utils/webStyle';

export interface UsePointerTiltOptions {
  /** Maximum tilt angle in degrees around X/Y axes (default `TILT.maxDeg`). */
  maxDeg?: number;
  /** Upward hover lift in pixels on pointer enter/move (default `TILT.liftPx`). */
  liftPx?: number;
  /** Disable tilt and pointer handlers regardless of platform. */
  disabled?: boolean;
  /** Snap tilt updates synchronously (defaults true under Jest so unit tests inspect targets immediately). */
  instant?: boolean;
}

export interface WebPointerEventLike {
  clientX?: number;
  clientY?: number;
  nativeEvent?: {
    clientX?: number;
    clientY?: number;
    pageX?: number;
    pageY?: number;
  };
  currentTarget?: {
    getBoundingClientRect?: () => {
      left: number;
      top: number;
      width: number;
      height: number;
    };
  } | null;
}

export interface WebPointerHandlers {
  onPointerEnter?: (e: WebPointerEventLike) => void;
  onPointerMove?: (e: WebPointerEventLike) => void;
  onPointerLeave?: () => void;
}

export interface UsePointerTiltResult {
  rx: SharedValue<number>;
  ry: SharedValue<number>;
  lift: SharedValue<number>;
  sheenX: SharedValue<number>;
  enabled: boolean;
  pointerHandlers: WebPointerHandlers;
  tiltStyle: ViewStyle;
}

const clampUnit = (v: number): number => Math.max(-1, Math.min(1, v));
const TILT_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

/**
 * Subtle web fine-pointer (mouse/trackpad) 2.5D card micro-tilt + lift.
 * Strictly gated on `isFinePointerWeb() && !reducedMotion && !disabled`.
 * Zero frame callbacks, zero idle loops, and full `cancelAnimation` cleanup.
 */
export function usePointerTilt(options: UsePointerTiltOptions = {}): UsePointerTiltResult {
  const { maxDeg = TILT.maxDeg, liftPx = TILT.liftPx, disabled = false, instant = TILT_INSTANT } = options;
  const reducedMotion = useReducedMotion();
  const finePointerWeb = isFinePointerWeb();
  const enabled = finePointerWeb && !reducedMotion && !disabled;

  const rx = useSharedValue(0);
  const ry = useSharedValue(0);
  const lift = useSharedValue(0);
  const sheenX = useSharedValue(0);
  const isHoveredRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      isHoveredRef.current = false;
      cancelAnimation(rx);
      cancelAnimation(ry);
      cancelAnimation(lift);
      cancelAnimation(sheenX);
      rx.value = 0;
      ry.value = 0;
      lift.value = 0;
      sheenX.value = 0;
    }
    return () => {
      isHoveredRef.current = false;
      cancelAnimation(rx);
      cancelAnimation(ry);
      cancelAnimation(lift);
      cancelAnimation(sheenX);
    };
  }, [enabled, rx, ry, lift, sheenX]);

  const updateFromEvent = useCallback(
    (e: WebPointerEventLike) => {
      if (!enabled) return;
      const rect = e?.currentTarget?.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const clientX = e.clientX ?? e.nativeEvent?.clientX ?? e.nativeEvent?.pageX;
      const clientY = e.clientY ?? e.nativeEvent?.clientY ?? e.nativeEvent?.pageY;
      if (typeof clientX !== 'number' || typeof clientY !== 'number') return;

      const nx = clampUnit(((clientX - rect.left) / rect.width) * 2 - 1);
      const ny = clampUnit(((clientY - rect.top) / rect.height) * 2 - 1);
      if (instant) {
        rx.value = -ny * maxDeg;
        ry.value = nx * maxDeg;
        sheenX.value = nx;
      } else {
        const smoothCfg = { duration: TILT.moveSmoothMs, easing: EASE.ui };
        rx.value = withTiming(-ny * maxDeg, smoothCfg);
        ry.value = withTiming(nx * maxDeg, smoothCfg);
        sheenX.value = withTiming(nx, smoothCfg);
      }
    },
    [enabled, instant, maxDeg, rx, ry, sheenX]
  );

  const handlePointerEnter = useCallback(
    (e: WebPointerEventLike) => {
      if (!enabled) return;
      isHoveredRef.current = true;
      lift.value = withSpring(-liftPx, SPRING.snappy);
      updateFromEvent(e);
    },
    [enabled, lift, liftPx, updateFromEvent]
  );

  const handlePointerMove = useCallback(
    (e: WebPointerEventLike) => {
      if (!enabled) return;
      // Lift is strictly spring-owned: fire enter spring once if move arrives without prior enter,
      // and never snap/overwrite `lift.value` mid-flight on subsequent pointer moves.
      if (!isHoveredRef.current) {
        isHoveredRef.current = true;
        lift.value = instant ? -liftPx : withSpring(-liftPx, SPRING.snappy);
      }
      updateFromEvent(e);
    },
    [enabled, instant, lift, liftPx, updateFromEvent]
  );

  const handlePointerLeave = useCallback(() => {
    if (!enabled) return;
    isHoveredRef.current = false;
    rx.value = withSpring(0, SPRING.snappy);
    ry.value = withSpring(0, SPRING.snappy);
    lift.value = withSpring(0, SPRING.snappy);
    sheenX.value = withSpring(0, SPRING.snappy);
  }, [enabled, rx, ry, lift, sheenX]);

  const pointerHandlers = useMemo<WebPointerHandlers>(() => {
    if (!enabled) return {};
    return {
      onPointerEnter: handlePointerEnter,
      onPointerMove: handlePointerMove,
      onPointerLeave: handlePointerLeave,
    };
  }, [enabled, handlePointerEnter, handlePointerMove, handlePointerLeave]);

  const tiltStyle = useAnimatedStyle(() => {
    if (!enabled) {
      return {};
    }
    return {
      transform: [
        { perspective: TILT.perspective },
        { translateY: lift.value },
        { rotateX: `${rx.value}deg` },
        { rotateY: `${ry.value}deg` },
      ],
    };
  });

  return {
    rx,
    ry,
    lift,
    sheenX,
    enabled,
    pointerHandlers,
    tiltStyle: tiltStyle as ViewStyle,
  };
}

export default usePointerTilt;
