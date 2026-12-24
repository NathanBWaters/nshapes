/** Live FX duration & Tarantino bullet-time clock shared by Reanimated & Canvas2D. */
import { FinisherBulletSpeedStorage } from '@/utils/fxSettingsStorage';
import { getDevOverrides, subscribeDevOverrides } from '../engine/devOverrides';

export const TARANTINO_BULLET_TIME_SPEED = 0.1;
export const TARANTINO_BULLET_TIME_SLOW = 1 / TARANTINO_BULLET_TIME_SPEED;

export const activeBulletTimeSlow = (): number => {
  const speed = FinisherBulletSpeedStorage.get();
  return !Number.isFinite(speed) || speed <= 0 ? TARANTINO_BULLET_TIME_SLOW : 1 / Math.max(0.04, Math.min(0.5, speed));
};

export const fxClockSlowForSpeed = (speed: number): number =>
  !Number.isFinite(speed) || speed <= 0 ? 1 : 1 / Math.max(0.05, Math.min(8, speed));

const clockNowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

/** `release`: time is rushing back to full speed (the ramp in slows down, this one speeds up). */
interface BulletTimeRamp { startMs: number; durationMs: number; targetSlow: number; release?: boolean }

export const fxClock: { slow: number; bulletTime: number; bulletTimeRamp: BulletTimeRamp | null } = {
  slow: fxClockSlowForSpeed(getDevOverrides().slowMoRate),
  bulletTime: 1,
  bulletTimeRamp: null,
};

const fxClockListeners = new Set<() => void>();
const notifyFxClock = (): void => {
  fxClockListeners.forEach(fn => {
    try { fn(); } catch { /* ignore listener errors */ }
  });
};

export const subscribeFxClock = (listener: () => void): (() => void) => {
  fxClockListeners.add(listener);
  return () => { fxClockListeners.delete(listener); };
};

subscribeDevOverrides(s => {
  fxClock.slow = fxClockSlowForSpeed(s.slowMoRate);
  notifyFxClock();
});

export const setBulletTime = (active: boolean, easeInMs = 0): void => {
  if (!active) {
    fxClock.bulletTime = 1;
    fxClock.bulletTimeRamp = null;
    notifyFxClock();
    return;
  }
  const targetSlow = activeBulletTimeSlow();
  fxClock.bulletTime = targetSlow;
  const dur = Number.isFinite(easeInMs) && easeInMs > 0 ? Math.min(2000, easeInMs) : 0;
  fxClock.bulletTimeRamp = dur > 0 ? { startMs: clockNowMs(), durationMs: dur, targetSlow } : null;
  notifyFxClock();
};

/**
 * Let time rush back: from bullet-time up to full speed over `easeOutMs`, still inside the hold
 * (`bulletTime` stays engaged until `setBulletTime(false)`), so the ending never jumps 10x in one frame.
 */
export const releaseBulletTime = (easeOutMs: number): void => {
  if (fxClock.bulletTime <= 1 || !(easeOutMs > 0)) return;
  fxClock.bulletTimeRamp = { startMs: clockNowMs(), durationMs: Math.min(2000, easeOutMs), targetSlow: fxClock.bulletTime, release: true };
  notifyFxClock();
};

/** Speed (1 = full) at `u` (0..1) of a release: starts at the bullet-time speed and accelerates. */
export const releaseSpeedAt = (u: number, targetSpeed: number): number => {
  'worklet';
  const t = u < 0 ? 0 : u > 1 ? 1 : u;
  return targetSpeed + (1 - targetSpeed) * t * t;
};

export const sampleBulletTimeSlow = (nowMs: number = clockNowMs()): number => {
  const ramp = fxClock.bulletTimeRamp;
  if (!ramp || fxClock.bulletTime <= 1) return fxClock.bulletTime;
  const elapsed = Math.max(0, nowMs - ramp.startMs);
  if (ramp.release) return 1 / releaseSpeedAt(elapsed / ramp.durationMs, 1 / Math.max(1, ramp.targetSlow));
  if (elapsed >= ramp.durationMs) { fxClock.bulletTimeRamp = null; return ramp.targetSlow; }
  const eased = 1 - Math.pow(1 - elapsed / ramp.durationMs, 3);
  const targetSpeed = 1 / Math.max(1, ramp.targetSlow);
  return 1 / Math.max(targetSpeed, Math.min(1, 1 + (targetSpeed - 1) * eased));
};

export const effectiveCanvasSlow = (nowMs?: number): number => fxClock.slow * sampleBulletTimeSlow(nowMs);
export const fxMs = (ms: number): number => ms * fxClock.slow;
