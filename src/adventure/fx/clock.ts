import { getDevOverrides, subscribeDevOverrides } from '../engine/devOverrides';

/** Live slow-mo factor shared across Reanimated worklets (`1` = normal speed). */
export const fxClock = { slow: Math.round(1 / getDevOverrides().slowMoRate) };

subscribeDevOverrides(s => {
  fxClock.slow = Math.round(1 / s.slowMoRate);
});

export const fxMs = (ms: number): number => ms * fxClock.slow;
