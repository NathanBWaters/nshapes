import { useCallback, useEffect, useMemo } from 'react';
import type { ViewStyle } from 'react-native';
import {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SPRING } from '@/utils/motion';
import { isFinePointerWeb } from '@/utils/webStyle';

export interface UsePointerTiltOptions {
  /** Maximum tilt angle in degrees around X/Y axes (default `3.5`). */
  maxDeg?: number;
  /** Upward hover lift in pixels on pointer enter/move (default `2`). */
  liftPx?: number;
  /** Disable tilt and pointer handlers regardless of platform. */
  disabled?: boolean;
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

/**
 * Subtle web fine-pointer (mouse/trackpad) 2.5D card micro-tilt + lift.
 * Strictly gated on `isFinePointerWeb() && !reducedMotion && !disabled`.
 * Zero frame callbacks, zero idle loops, and full `cancelAnimation` cleanup.
 */
export function usePointerTilt(options: UsePointerTiltOptions = {}): UsePointerTiltResult {
  const { maxDeg = 3.5, liftPx = 2, disabled = false } = options;
  const reducedMotion = useReducedMotion();
  const finePointerWeb = isFinePointerWeb();
  const enabled = finePointerWeb && !reducedMotion && !disabled;

  const rx = useSharedValue(0);
  const ry = useSharedValue(0);
  const lift = useSharedValue(0);
  const sheenX = useSharedValue(0);

  useEffect(() => {
    if (!enabled) {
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
      cancelAnimation(rx);
      cancelAnimation(ry);
      cancelAnimation(lift);
      cancelAnimation(sheenX);
    };
  }, [enabled, rx, ry, lift, sheenX]);

  const updateFromEvent = useCallback(
    (e: WebPointerEventLike, snapLift: boolean = true) => {
      if (!enabled) return;
      if (snapLift) {
        lift.value = -liftPx;
      }
      const rect = e?.currentTarget?.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const clientX = e.clientX ?? e.nativeEvent?.clientX ?? e.nativeEvent?.pageX;
      const clientY = e.clientY ?? e.nativeEvent?.clientY ?? e.nativeEvent?.pageY;
      if (typeof clientX !== 'number' || typeof clientY !== 'number') return;

      const nx = clampUnit(((clientX - rect.left) / rect.width) * 2 - 1);
      const ny = clampUnit(((clientY - rect.top) / rect.height) * 2 - 1);
      rx.value = -ny * maxDeg;
      ry.value = nx * maxDeg;
      sheenX.value = nx;
    },
    [enabled, lift, liftPx, maxDeg, rx, ry, sheenX]
  );

  const handlePointerEnter = useCallback(
    (e: WebPointerEventLike) => {
      if (!enabled) return;
      lift.value = withSpring(-liftPx, SPRING.snappy);
      updateFromEvent(e, false);
    },
    [enabled, lift, liftPx, updateFromEvent]
  );

  const handlePointerMove = useCallback(
    (e: WebPointerEventLike) => {
      updateFromEvent(e);
    },
    [updateFromEvent]
  );

  const handlePointerLeave = useCallback(() => {
    if (!enabled) return;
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
        { perspective: 700 },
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
