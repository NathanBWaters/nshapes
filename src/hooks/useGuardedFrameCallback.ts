import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import {
  useFrameCallback,
  useSharedValue,
  type FrameCallback,
  type FrameInfo,
} from 'react-native-reanimated';
import { registerFrameLoop } from '@/utils/perfWatchdog';
import { useAppActive } from './useAppActive';

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

/**
 * Single sanctioned Reanimated `useFrameCallback` wrapper.
 * Automatically gates execution on `useAppActive()`, optionally paces the
 * callback to `targetFps` (passing accumulated `timeSincePreviousFrame` so
 * motion speed stays identical while skipping redundant 60–120Hz work), and
 * reports active loops to `perfWatchdog`.
 *
 * On Web, low-rate loops (`targetFps <= 30`, e.g. 12fps papercraft stop-motion)
 * run on a zero-RAF interval timer instead of registering a 60–120Hz
 * `requestAnimationFrame` callback, letting 120Hz ProMotion displays step down
 * between frames while seamlessly switching back to `useFrameCallback` whenever
 * `targetFps` boosts above 30fps (emotes/combat reactions).
 */
export function useGuardedFrameCallback(
  callback: (frameInfo: FrameInfo) => void,
  isActive: boolean,
  debugLabel: string,
  targetFps?: number
): FrameCallback {
  const appActive = useAppActive();
  const shouldRun = Boolean(isActive) && appActive;
  const hasValidTargetFps =
    typeof targetFps === 'number' && Number.isFinite(targetFps) && targetFps > 0;
  const useWebInterval =
    Platform.OS === 'web' && shouldRun && hasValidTargetFps && (targetFps as number) <= 30;
  const useRafLoop = shouldRun && !useWebInterval;

  const callbackRef = useRef(callback);
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  const webFrameInfoRef = useRef<FrameInfo>({
    timestamp: 0,
    timeSinceFirstFrame: 0,
    timeSincePreviousFrame: null,
  });

  const accMsSV = useSharedValue(0);
  const minStepMsSV = useSharedValue(hasValidTargetFps ? 1000 / (targetFps as number) : 0);

  useEffect(() => {
    minStepMsSV.value = hasValidTargetFps ? 1000 / (targetFps as number) : 0;
  }, [hasValidTargetFps, targetFps, minStepMsSV]);

  useEffect(() => {
    if (!shouldRun) {
      accMsSV.value = 0;
      return;
    }
    return registerFrameLoop(debugLabel);
  }, [shouldRun, debugLabel, accMsSV]);

  useEffect(() => {
    if (!useWebInterval || !hasValidTargetFps) return;
    accMsSV.value = 0;
    const stepMs = Math.max(16, Math.ceil(1000 / (targetFps as number)));
    const firstTs = nowMs();
    let lastTs = firstTs;
    const id = setInterval(() => {
      const now = nowMs();
      const dt = Math.max(1, now - lastTs);
      lastTs = now;
      const fi = webFrameInfoRef.current;
      fi.timestamp = now;
      fi.timeSinceFirstFrame = now - firstTs;
      fi.timeSincePreviousFrame = dt;
      callbackRef.current(fi);
    }, stepMs);
    return () => {
      clearInterval(id);
    };
  }, [useWebInterval, hasValidTargetFps, targetFps, accMsSV]);

  const pacedCallback = useCallback(
    (frameInfo: FrameInfo) => {
      'worklet';
      const minStep = minStepMsSV.value;
      if (minStep <= 0) {
        callback(frameInfo);
        return;
      }
      const rawDt = frameInfo.timeSincePreviousFrame;
      if (rawDt === null || rawDt <= 0) {
        callback(frameInfo);
        return;
      }
      const prevAcc = accMsSV.value;
      const nextAcc = prevAcc + rawDt;
      // 1.5ms tolerance prevents 60Hz vsync jitter (~16.67ms) from double-skipping at targetFps=60
      if (nextAcc < minStep - 1.5) {
        accMsSV.value = nextAcc;
        return;
      }
      accMsSV.value = 0;
      if (prevAcc === 0) {
        callback(frameInfo);
        return;
      }
      callback({
        timestamp: frameInfo.timestamp,
        timeSincePreviousFrame: nextAcc,
        timeSinceFirstFrame: frameInfo.timeSinceFirstFrame,
      });
    },
    [callback, accMsSV, minStepMsSV]
  );

  const frameCallback = useFrameCallback(pacedCallback, useRafLoop);

  // Reanimated's `useFrameCallback(cb, autostart)` only reads `autostart` on initial
  // mount and re-applies stale `ref.current.isActive` on subsequent renders, so we
  // must explicitly synchronize `setActive(useRafLoop)` to actually halt rAF loops
  // when backgrounded, deactivated, or handed off to Web interval pacing.
  useEffect(() => {
    if (!useRafLoop) accMsSV.value = 0;
    frameCallback?.setActive?.(useRafLoop);
  }, [frameCallback, useRafLoop, accMsSV]);

  return frameCallback;
}
