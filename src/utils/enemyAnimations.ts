import { COLORS } from './colors';
import { CreatureHealthState, MoodMotionTable, getCreatureHealthState } from './creatureAnimations';
import { ENEMY_ATTACK, MASS_CLASS, MassClass, PHASE } from './motion';

export type EnemyHealthState = CreatureHealthState;
export type EnemySpeciesClass = 'standard' | 'winged' | 'hydra' | 'pincer' | 'boss';

export const ENEMY_AMBIENT_MOODS = [
  'idle', 'menacing', 'enraged', 'cornered', 'sleepy', 'victory', 'defeat',
] as const;
export type EnemyAmbientMood = (typeof ENEMY_AMBIENT_MOODS)[number];

export const ENEMY_REACTION_TYPES = [
  'pain', 'crit_pain', 'taunt', 'attack', 'regen', 'poke', 'rage_spin', 'entrance',
] as const;
export type EnemyReactionType = (typeof ENEMY_REACTION_TYPES)[number];

export interface EnemyReactionEvent {
  type: EnemyReactionType;
  id: number;
}

export type EnemyExpression =
  | 'menacing' | 'blink' | 'wicked_glee' | 'enraged' | 'wince'
  | 'ko' | 'bruised_grit' | 'sleepy' | 'startled';

export interface EnemyPersonalityProfile {
  name: string;
  auraColor: string;
  breathCycleMs: number;
  breathIntensity: number;
  earSwayDeg: number;
  tailCycleMs: number;
  tailWagDeg: number;
  idleTiltDeg: number;
  naturallySleepy?: boolean;
}

export const ENEMY_REACTION_HOLD_MS: Record<EnemyReactionType, number> = {
  pain: 760, crit_pain: 920, taunt: 840, attack: 820,
  regen: 860, poke: 640, rage_spin: 880, entrance: 640,
};

export type EnemyTier = 1 | 2 | 3 | 4;

export const TIER_AURA_COLORS: Record<EnemyTier, string> = {
  1: COLORS.logicTeal, 2: COLORS.impactOrange, 3: COLORS.impactRed, 4: '#7C3AED',
};

export type EnemyMotionClass = 'fast' | 'heavy';

function hashName(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getEnemyAttackTimings(massClass: MassClass = 'standard') {
  if (massClass === 'boss') {
    const { bossWindMs: windMs, bossCoilHoldMs: coilHoldMs, bossApexHoldMs: apexHoldMs } = PHASE;
    return { windMs, coilHoldMs, strikeMs: ENEMY_ATTACK.strikeMs, apexHoldMs, strikeStartMs: windMs + coilHoldMs };
  }
  const m = MASS_CLASS[massClass].timeMult;
  const windMs = Math.round(ENEMY_ATTACK.windMs * m);
  const coilHoldMs = Math.round(ENEMY_ATTACK.coilHoldMs * m);
  return {
    windMs,
    coilHoldMs,
    strikeMs: ENEMY_ATTACK.strikeMs,
    apexHoldMs: Math.round(ENEMY_ATTACK.apexHoldMs * m),
    strikeStartMs: windMs + coilHoldMs,
  };
}

export function buildEnemyPersonality(params: {
  name: string;
  tier: EnemyTier;
  motionClass?: EnemyMotionClass;
  speciesClass?: EnemySpeciesClass;
  isBoss?: boolean;
  naturallySleepy?: boolean;
}): EnemyPersonalityProfile {
  const { name, tier, motionClass, speciesClass = 'standard', isBoss = false, naturallySleepy = false } = params;
  const h = hashName(name);
  const isFast = motionClass === 'fast';
  const isHeavy = motionClass === 'heavy';
  const isWinged = speciesClass === 'winged';
  const isHydra = speciesClass === 'hydra';

  const breathCycleMs = naturallySleepy ? 3400
    : isWinged && !isBoss ? (isFast ? 520 + (h % 120) : 920 + (h % 180))
    : isBoss || tier >= 4 ? (isWinged ? 2550 + (h % 250) : 2880 + (h % 380))
    : isFast ? 1450 + (h % 320)
    : isHeavy ? 2850 + (h % 450)
    : 2150 + (h % 420);

  return {
    name,
    auraColor: TIER_AURA_COLORS[tier],
    breathCycleMs,
    breathIntensity: isWinged && !isBoss ? (isFast ? 0.024 : 0.028) : isBoss || tier >= 4 ? 0.042 : isHeavy ? 0.038 : isFast ? 0.034 : 0.03,
    earSwayDeg: isWinged ? (isFast ? 26 : isBoss ? 15 : 19) : isHydra ? 14.5 : isFast ? 11 : isHeavy ? 6.5 : 8.5,
    tailCycleMs: isFast ? 780 + (h % 280) : isBoss || isHeavy ? 2100 + (h % 400) : 1480 + (h % 360),
    tailWagDeg: isHydra ? 15 : isFast ? 16 : isHeavy ? 10 : 13,
    idleTiltDeg: isWinged && isFast ? 3.2 : isBoss || isHeavy ? 1.6 : isFast ? 2.8 : 2.1,
    naturallySleepy,
  };
}

export const getEnemyHealthState = getCreatureHealthState;

export function resolveEnemyAmbientMood(params: {
  hp?: number;
  maxHp?: number;
  isBoss?: boolean;
  inactivityRatio?: number;
  isActiveCombat?: boolean;
  naturallySleepy?: boolean;
}): EnemyAmbientMood {
  const { hp, maxHp = 100, isBoss = false, inactivityRatio = 0, isActiveCombat = false, naturallySleepy = false } = params;
  if (hp !== undefined && hp <= 0) return 'defeat';
  const ratio = hp !== undefined && maxHp > 0 ? hp / maxHp : 1;
  if (inactivityRatio >= 0.65 || (isBoss && isActiveCombat && ratio <= 0.6)) return 'enraged';
  if (ratio <= 0.3) return 'cornered';
  if (naturallySleepy && ratio >= 0.95) return 'sleepy';
  return isActiveCombat ? 'menacing' : 'idle';
}

const REACTION_EXPR: Record<EnemyReactionType, EnemyExpression> = {
  pain: 'wince', crit_pain: 'wince', taunt: 'wicked_glee', regen: 'wicked_glee',
  attack: 'enraged', rage_spin: 'enraged', entrance: 'enraged', poke: 'startled',
};

const MOOD_EXPR: Partial<Record<EnemyAmbientMood, EnemyExpression>> = {
  defeat: 'ko', victory: 'wicked_glee', enraged: 'enraged', sleepy: 'sleepy',
};

export function resolveEnemyExpression(params: {
  healthState: EnemyHealthState;
  mood: EnemyAmbientMood;
  activeReaction: EnemyReactionType | null;
  isBlinking: boolean;
  blinkStage?: 0 | 1 | 2;
}): EnemyExpression {
  const { healthState, mood, activeReaction, isBlinking, blinkStage } = params;
  if (healthState === 'knocked_out' && activeReaction !== 'regen') return 'ko';
  if (activeReaction) return REACTION_EXPR[activeReaction];
  const moodExpr = MOOD_EXPR[mood];
  if (moodExpr) return moodExpr;
  if (blinkStage === 2 || (blinkStage === undefined && isBlinking)) return 'blink';
  if (healthState === 'critical' || healthState === 'battered' || mood === 'cornered') return 'bruised_grit';
  return 'menacing';
}

export const ENEMY_MOOD_MOTION: MoodMotionTable<EnemyAmbientMood> = {
  rates: {
    menacing: { breath: 1.16, wag: 1.25, sway: 1.12, breathAmp: 1.08, wagAmp: 1.15 },
    cornered: { breath: 1.65, wag: 1.5, sway: 1.45, breathAmp: 1.28, wagAmp: 1.18 },
    enraged: { breath: 1.52, wag: 1.95, sway: 1.55, breathAmp: 1.32, wagAmp: 1.45, swayAmp: 1.3 },
    victory: { breath: 1.45, wag: 1.8, sway: 1.4, breathAmp: 1.2, wagAmp: 1.35 },
    sleepy: { breath: 0.52, wag: 0.4, sway: 0.45, breathAmp: 1.22, wagAmp: 0.35, swayAmp: 0.5 },
    defeat: { breath: 0.62, wag: 0.25, sway: 0.42, breathAmp: 0.7, wagAmp: 0.08, swayAmp: 0.3 },
  },
  criticalBreath: { rate: 1.38, amp: 1.3 },
  batteredBreath: { rate: 1.14, amp: 1.12 },
  gazeFollow: { leanX: 0.013, bodyTiltDeg: 1.2, headTiltDeg: 2.9, headY: 0.012 },
  poses: {
    menacing: { leanY: 0.014, headTiltDeg: -2.2, headY: 0.008, leftEarDeg: -7, rightEarDeg: 7, postureStretchY: 0.985 },
    cornered: { leanY: 0.024, bodyTiltDeg: 2.5, headTiltDeg: -3.5, leftEarDeg: 9, rightEarDeg: -9, postureStretchY: 0.955 },
    enraged: { leanY: -0.02, headY: -0.015, leftEarDeg: -13, rightEarDeg: 13, postureStretchY: 1.045 },
    sleepy: { leanY: 0.026, bodyTiltDeg: 2.8, headTiltDeg: 5.5, headY: 0.028, leftEarDeg: 10, rightEarDeg: -10, postureStretchY: 0.955 },
    victory: { leanY: -0.028, leftEarDeg: -11, rightEarDeg: 11, postureStretchY: 1.05 },
    defeat: { leanY: 0.048, bodyTiltDeg: 6.0, headTiltDeg: 7.0, headY: 0.032, leftEarDeg: 12, rightEarDeg: -12, postureStretchY: 0.925 },
  },
  knockedOutPose: {
    leanX: 0.022, leanY: 0.07, bodyTiltDeg: 10.5, headTiltDeg: 8.0, headY: 0.034,
    leftEarDeg: 14, rightEarDeg: -14, postureStretchY: 0.9,
  },
  criticalPose: { leanY: 0.018, bodyTiltDeg: 2.2, postureStretchYScale: 0.968 },
  batteredLeanY: 0.008,
  celebrationMood: 'victory',
};
