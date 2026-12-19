import { volumeScale } from './motion';

export const TAU = Math.PI * 2;

export interface SecondOrderState { y: number; yd: number; xp: number; }

export interface MoodPoseTargets {
  leanX: number;
  leanY: number;
  bodyTiltDeg: number;
  headTiltDeg: number;
  headY: number;
  leftEarDeg: number;
  rightEarDeg: number;
  postureStretchY: number;
}

export interface MoodLoopRates {
  breathHz: number;
  wagHz: number;
  swayHz: number;
  breathAmpScale: number;
  wagAmpScale: number;
  swayAmpScale: number;
}

export function createSecondOrderState(initial = 0): SecondOrderState {
  'worklet';
  return { y: initial, yd: 0, xp: initial };
}

function wrapPhase(phase: number): number {
  'worklet';
  const wrapped = phase % TAU;
  return wrapped < 0 ? wrapped + TAU : wrapped;
}

export function advancePhase(phase: number, frequencyHz: number, dt: number): number {
  'worklet';
  return dt <= 0 || frequencyHz <= 0 ? wrapPhase(phase) : wrapPhase(phase + TAU * frequencyHz * dt);
}

export function expApproach(current: number, target: number, lambda: number, dt: number): number {
  'worklet';
  return dt <= 0 ? current : current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function stepSecondOrderInPlace(
  state: SecondOrderState, target: number, dtRaw: number, f: number, z: number, r: number,
): void {
  'worklet';
  const dt = Math.min(Math.max(dtRaw, 0.0005), 0.05);
  const safeF = Math.max(0.05, f);
  const w = TAU * safeF;
  const k1 = z / (Math.PI * safeF);
  const k2 = 1 / (w * w);
  const k3 = (r * z) / w;
  const k2Stable = Math.max(k2, (dt * dt) / 2 + (dt * k1) / 2, dt * k1);
  const xd = (target - state.xp) / dt;
  const nextY = state.y + dt * state.yd;
  state.yd += (dt * (target + k3 * xd - nextY - k1 * state.yd)) / k2Stable;
  state.y = nextY;
  state.xp = target;
}

export function stepSecondOrder(
  state: SecondOrderState, target: number, dtRaw: number, f: number, z: number, r: number,
): SecondOrderState {
  'worklet';
  const next: SecondOrderState = { y: state.y, yd: state.yd, xp: state.xp };
  stepSecondOrderInPlace(next, target, dtRaw, f, z, r);
  return next;
}

export function sampleOrganicBreath(phase: number, driftPhase = 0, skew = 0.32): number {
  'worklet';
  const skewed = phase + skew * Math.sin(phase);
  const depthMod = 1 + 0.13 * Math.sin(driftPhase) + 0.06 * Math.cos(driftPhase * 2);
  const raw = ((Math.sin(skewed) + 0.22 * Math.sin(2 * skewed - 0.55)) / 1.18) * depthMod;
  return Math.max(-1.15, Math.min(1.15, raw));
}

export function sampleOverlappingWave(phase: number, lagRad: number, tipHarmonic = 0.18): number {
  'worklet';
  const p = phase - lagRad;
  return (Math.sin(p) + tipHarmonic * Math.sin(2 * p - 0.75)) / (1 + Math.abs(tipHarmonic));
}

export function computeVolumePreservedScale(
  rawScaleY: number, minScaleY = 0.72, maxScaleY = 1.36,
): { scaleX: number; scaleY: number } {
  'worklet';
  return volumeScale(rawScaleY, 1.0, minScaleY, maxScaleY);
}

export function sampleBurstArcX(progress: number, spreadX: number, bowX = 0): number {
  'worklet';
  const t = Math.max(0, Math.min(1, progress));
  const x = spreadX * t + bowX * Math.sin(Math.PI * t);
  return x === 0 ? 0 : x;
}

export function sampleBurstArcY(progress: number, liftY: number, gravityY = 0): number {
  'worklet';
  const t = Math.max(0, Math.min(1, progress));
  const y = -liftY * (4 * t * (1 - t)) + gravityY * t * t;
  return y === 0 ? 0 : y;
}

export function sampleStaggeredProgress(progress: number, index: number, count: number, staggerShare = 0.28): number {
  'worklet';
  if (count <= 1) return Math.max(0, Math.min(1, progress));
  const clamped = Math.max(0, Math.min(0.75, staggerShare));
  const start = (index / (count - 1)) * clamped;
  return Math.max(0, Math.min(1, (progress - start) / Math.max(0.05, 1 - clamped)));
}

export function sampleFollowThroughWave(progress: number, overshoot = 0.16, cycles = 1.5): number {
  'worklet';
  const t = Math.max(0, Math.min(1, progress));
  const decay = (1 - t) * (1 - t);
  return Math.sin(t * cycles * TAU) * overshoot * decay;
}
