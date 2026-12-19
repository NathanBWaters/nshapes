import { IDLE_LOOP } from './motion';
import { MoodLoopRates, MoodPoseTargets } from './proceduralMotion';

export type CreatureHealthState = 'pristine' | 'scuffed' | 'battered' | 'critical' | 'knocked_out';

export function getCreatureHealthState(health?: number, maxHealth = 3): CreatureHealthState {
  const safeMax = Math.max(1, maxHealth);
  const safeHealth = health === undefined ? safeMax : health;
  if (safeHealth <= 0) return 'knocked_out';
  if (safeHealth >= safeMax) return 'pristine';
  const ratio = safeHealth / safeMax;
  if (safeHealth === 1 || ratio <= 0.25) return 'critical';
  return ratio <= 0.5 ? 'battered' : 'scuffed';
}

export interface MoodRateMultipliers {
  breath?: number;
  wag?: number;
  sway?: number;
  breathAmp?: number;
  wagAmp?: number;
  swayAmp?: number;
}

export interface MoodPoseOffsets {
  leanY?: number;
  bodyTiltDeg?: number;
  headTiltDeg?: number;
  headY?: number;
  leftEarDeg?: number;
  rightEarDeg?: number;
  postureStretchY?: number;
}

export interface MoodMotionTable<Mood extends string> {
  rates: Partial<Record<Mood, MoodRateMultipliers>>;
  knockedOutRates?: MoodLoopRates;
  criticalBreath: { rate: number; amp: number };
  batteredBreath: { rate: number; amp: number };
  gazeFollow: { leanX: number; bodyTiltDeg: number; headTiltDeg: number; headY: number };
  poses: Partial<Record<Mood, MoodPoseOffsets>>;
  knockedOutPose: Required<MoodPoseOffsets> & { leanX: number };
  criticalPose: { leanY: number; bodyTiltDeg: number; postureStretchYScale: number };
  batteredLeanY: number;
  celebrationMood: Mood;
}

export function computeMoodLoopRates<Mood extends string>(
  table: MoodMotionTable<Mood>,
  mood: Mood,
  healthState: CreatureHealthState,
  breathCycleMs: number,
  tailCycleMs: number,
): MoodLoopRates {
  if (healthState === 'knocked_out' && table.knockedOutRates) return table.knockedOutRates;
  const m = table.rates[mood] ?? {};
  const wound = healthState === 'critical' ? table.criticalBreath : healthState === 'battered' ? table.batteredBreath : null;
  const baseBreathHz = 1000 / Math.max(600, breathCycleMs);
  const baseWagHz = 1000 / Math.max(400, tailCycleMs);
  return {
    breathHz: baseBreathHz * (m.breath ?? 1) * (wound?.rate ?? 1),
    wagHz: baseWagHz * (m.wag ?? 1),
    swayHz: baseBreathHz * IDLE_LOOP.goldenSwayRatio * (m.sway ?? 1),
    breathAmpScale: (m.breathAmp ?? 1) * (wound?.amp ?? 1),
    wagAmpScale: m.wagAmp ?? 1,
    swayAmpScale: m.swayAmp ?? 1,
  };
}

export function computeMoodPoseTargets<Mood extends string>(
  table: MoodMotionTable<Mood>,
  mood: Mood,
  healthState: CreatureHealthState,
  size: number,
  gazeX = 0,
  gazeY = 0,
): MoodPoseTargets {
  if (healthState === 'knocked_out') {
    const ko = table.knockedOutPose;
    return {
      leanX: size * ko.leanX, leanY: size * ko.leanY, bodyTiltDeg: ko.bodyTiltDeg,
      headTiltDeg: ko.headTiltDeg, headY: size * ko.headY,
      leftEarDeg: ko.leftEarDeg, rightEarDeg: ko.rightEarDeg, postureStretchY: ko.postureStretchY,
    };
  }
  const f = table.gazeFollow;
  const p = table.poses[mood] ?? {};
  let leanY = size * (p.leanY ?? 0);
  let bodyTiltDeg = gazeX * f.bodyTiltDeg + (p.bodyTiltDeg ?? 0);
  let postureStretchY = p.postureStretchY ?? 1;
  if (mood !== table.celebrationMood) {
    if (healthState === 'critical') {
      leanY += size * table.criticalPose.leanY;
      bodyTiltDeg += table.criticalPose.bodyTiltDeg;
      postureStretchY *= table.criticalPose.postureStretchYScale;
    } else if (healthState === 'battered') {
      leanY += size * table.batteredLeanY;
    }
  }
  return {
    leanX: gazeX * size * f.leanX,
    leanY,
    bodyTiltDeg,
    headTiltDeg: gazeX * f.headTiltDeg + (p.headTiltDeg ?? 0),
    headY: gazeY * size * f.headY + size * (p.headY ?? 0),
    leftEarDeg: p.leftEarDeg ?? 0,
    rightEarDeg: p.rightEarDeg ?? 0,
    postureStretchY,
  };
}
