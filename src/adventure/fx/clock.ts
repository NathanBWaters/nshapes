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

/**
 * Live duration multiplier shared across Reanimated worklets, Canvas2D & timers:
 * - `slow`: global preview / dev speed divisor (`1` = normal, `10` = `0.1×`, `0.25` = `4×`).
 * - `bulletTime`: battle-end Tarantino finisher slow-mo (`1` = normal, `10` = `0.1×`).
 *   Slows live Canvas2D particles & flying card shards mid-flight without stretching
 *   UI cinema hold timers or blocking results handoff.
 */
export const fxClock = {
  slow: fxClockSlowForSpeed(getDevOverrides().slowMoRate),
  bulletTime: 1,
};

subscribeDevOverrides(s => {
  fxClock.slow = fxClockSlowForSpeed(s.slowMoRate);
});

export const setBulletTime = (active: boolean): void => {
  fxClock.bulletTime = active ? activeBulletTimeSlow() : 1;
};

/** Combined duration multiplier applied to live battlefield Canvas2D particle physics. */
export const effectiveCanvasSlow = (): number => fxClock.slow * fxClock.bulletTime;

export const fxMs = (ms: number): number => ms * fxClock.slow;
