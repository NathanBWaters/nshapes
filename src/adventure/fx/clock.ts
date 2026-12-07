import { FinisherBulletSpeedStorage } from '@/utils/fxSettingsStorage';
import { getDevOverrides, subscribeDevOverrides } from '../engine/devOverrides';

/** Default Tarantino battle-end slow-motion playback speed (`0.1×` = 10× slower particle/VFX time). */
export const TARANTINO_BULLET_TIME_SPEED = 0.1;
export const TARANTINO_BULLET_TIME_SLOW = 1 / TARANTINO_BULLET_TIME_SPEED;

/** Active bullet-time slow divisor derived from the tunable Finisher Feel Lab speed (`1 / speed`). */
export const activeBulletTimeSlow = (): number => {
  const speed = FinisherBulletSpeedStorage.get();
  if (!Number.isFinite(speed) || speed <= 0) return TARANTINO_BULLET_TIME_SLOW;
  return 1 / Math.max(0.04, Math.min(0.5, speed));
};

/** Convert a human playback speed multiplier (`0.1×`..`4×`) into `fxClock.slow` (`10`..`0.25`). */
export const fxClockSlowForSpeed = (speed: number): number => {
  if (!Number.isFinite(speed) || speed <= 0) return 1;
  return 1 / Math.max(0.05, Math.min(8, speed));
};

const clockNowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

interface BulletTimeRamp {
  startMs: number;
  durationMs: number;
  targetSlow: number;
}

/**
 * Live duration multiplier shared across Reanimated worklets, Canvas2D & timers:
 * - `slow`: global preview / dev speed divisor (`1` = normal, `10` = `0.1×`, `0.25` = `4×`).
 * - `bulletTime`: battle-end Tarantino finisher slow-mo (`1` = normal, `10` = `0.1×`).
 *   Slows live Canvas2D particles & flying card shards mid-flight without stretching
 *   UI cinema hold timers or blocking results handoff.
 * - `bulletTimeRamp`: optional smooth cubic ease-out time-dilation curve from `1.0×`
 *   down into `bulletTime` speed so particles smoothly decelerate instead of snapping abruptly.
 */
export const fxClock: {
  slow: number;
  bulletTime: number;
  bulletTimeRamp: BulletTimeRamp | null;
} = {
  slow: fxClockSlowForSpeed(getDevOverrides().slowMoRate),
  bulletTime: 1,
  bulletTimeRamp: null,
};

subscribeDevOverrides(s => {
  fxClock.slow = fxClockSlowForSpeed(s.slowMoRate);
});

/**
 * Engage or release Tarantino bullet-time slow-mo.
 * Pass `easeInMs > 0` to smoothly ease Canvas2D physics speed from `1.0×` down into
 * `targetSpeed` via a cubic ease-out curve (zero extra timers — sampled on every rAF frame).
 */
export const setBulletTime = (active: boolean, easeInMs = 0): void => {
  if (!active) {
    fxClock.bulletTime = 1;
    fxClock.bulletTimeRamp = null;
    return;
  }
  const targetSlow = activeBulletTimeSlow();
  fxClock.bulletTime = targetSlow;
  const dur = Number.isFinite(easeInMs) && easeInMs > 0 ? Math.min(2000, easeInMs) : 0;
  fxClock.bulletTimeRamp =
    dur > 0
      ? {
          startMs: clockNowMs(),
          durationMs: dur,
          targetSlow,
        }
      : null;
};

/**
 * Sample the live bullet-time slow divisor at `nowMs`, applying smooth cubic ease-out
 * speed deceleration (`1.0× → targetSpeed`) while a ramp is active.
 */
export const sampleBulletTimeSlow = (nowMs: number = clockNowMs()): number => {
  const ramp = fxClock.bulletTimeRamp;
  if (!ramp || fxClock.bulletTime <= 1) return fxClock.bulletTime;
  const elapsed = Math.max(0, nowMs - ramp.startMs);
  if (elapsed >= ramp.durationMs) {
    fxClock.bulletTimeRamp = null;
    return ramp.targetSlow;
  }
  const u = elapsed / ramp.durationMs;
  const eased = 1 - Math.pow(1 - u, 3); // easeOutCubic: drops cleanly from 1× into silken slow-mo
  const targetSpeed = 1 / Math.max(1, ramp.targetSlow);
  const currentSpeed = 1 + (targetSpeed - 1) * eased;
  return 1 / Math.max(targetSpeed, Math.min(1, currentSpeed));
};

/** Combined duration multiplier applied to live battlefield Canvas2D particle physics. */
export const effectiveCanvasSlow = (nowMs?: number): number => fxClock.slow * sampleBulletTimeSlow(nowMs);

export const fxMs = (ms: number): number => ms * fxClock.slow;
