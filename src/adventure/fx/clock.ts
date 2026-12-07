import { getDevOverrides, subscribeDevOverrides } from '../engine/devOverrides';

/** Convert a human playback speed multiplier (`0.1×`..`4×`) into `fxClock.slow` (`10`..`0.25`). */
export const fxClockSlowForSpeed = (speed: number): number => {
  if (!Number.isFinite(speed) || speed <= 0) return 1;
  return 1 / Math.max(0.05, Math.min(8, speed));
};

/**
 * Live duration multiplier shared across Reanimated worklets, Canvas2D & timers:
 * `1` = normal speed (`1×`), `> 1` = slow-mo (`2` = `0.5×`, `10` = `0.1×`),
 * `< 1` = fast-forward (`0.5` = `2×`, `0.25` = `4×`).
 */
export const fxClock = { slow: fxClockSlowForSpeed(getDevOverrides().slowMoRate) };

subscribeDevOverrides(s => {
  fxClock.slow = fxClockSlowForSpeed(s.slowMoRate);
});

export const fxMs = (ms: number): number => ms * fxClock.slow;
