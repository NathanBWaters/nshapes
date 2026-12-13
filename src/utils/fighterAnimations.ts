import { CharacterName } from '@/types';
import { COLORS } from './colors';
import { CreatureHealthState, MoodMotionTable, getCreatureHealthState } from './creatureAnimations';

export type FighterHealthState = CreatureHealthState;

export const FIGHTER_AMBIENT_MOODS = [
  'idle', 'curious', 'anticipation', 'streak', 'urgent', 'sleepy', 'victory', 'defeat',
] as const;
export type FighterAmbientMood = (typeof FIGHTER_AMBIENT_MOODS)[number];

export const FIGHTER_REACTION_TYPES = [
  'joy', 'ecstatic', 'pain', 'relief', 'heal', 'powerup', 'hint', 'pet', 'dizzy_joy', 'entrance',
] as const;
export type FighterReactionType = (typeof FIGHTER_REACTION_TYPES)[number];

export interface FighterReactionEvent {
  type: FighterReactionType;
  id: number;
}

export type FighterExpression =
  | 'normal' | 'blink' | 'happy' | 'starry' | 'wince' | 'relieved' | 'eager'
  | 'panic' | 'sleepy' | 'determined' | 'bruised_grit' | 'ko' | 'sad' | 'blush' | 'aha';

export interface FighterPersonalityProfile {
  name: CharacterName | string;
  auraColor: string;
  breathCycleMs: number;
  breathIntensity: number;
  earSwayDeg: number;
  tailCycleMs: number;
  tailWagDeg: number;
  idleTiltDeg: number;
  signatureMotif: 'hearts' | 'embers' | 'frost' | 'stars' | 'splash' | 'shockwave';
}

export const FIGHTER_REACTION_HOLD_MS: Record<FighterReactionType, number> = {
  joy: 900, ecstatic: 1200, pain: 800, relief: 950, heal: 950,
  powerup: 1050, hint: 800, pet: 750, dizzy_joy: 1250, entrance: 750,
};

const FALLBACK_PERSONALITY: FighterPersonalityProfile = {
  name: 'Fighter',
  auraColor: COLORS.logicTeal,
  breathCycleMs: 2500,
  breathIntensity: 0.03,
  earSwayDeg: 7,
  tailCycleMs: 1800,
  tailWagDeg: 12,
  idleTiltDeg: 2.0,
  signatureMotif: 'stars',
};

export const fallbackFighterPersonality = (characterName?: string | null): FighterPersonalityProfile =>
  characterName ? { ...FALLBACK_PERSONALITY, name: characterName } : FALLBACK_PERSONALITY;

export const getFighterHealthState = getCreatureHealthState;

export const FIGHTER_MOOD_MOTION: MoodMotionTable<FighterAmbientMood> = {
  rates: {
    anticipation: { breath: 1.95, wag: 2.45, sway: 1.65, breathAmp: 1.15, wagAmp: 1.38, swayAmp: 0.85 },
    curious: { breath: 1.15, wag: 1.35, sway: 0.9, wagAmp: 1.12 },
    urgent: { breath: 2.35, wag: 2.1, sway: 2.4, breathAmp: 1.25, swayAmp: 1.35 },
    victory: { breath: 2.05, wag: 2.5, sway: 1.95, breathAmp: 1.3, wagAmp: 1.45, swayAmp: 1.65 },
    streak: { breath: 1.42, wag: 1.75, sway: 1.35, breathAmp: 1.15, wagAmp: 1.24 },
    sleepy: { breath: 0.52, wag: 0.42, sway: 0.48, breathAmp: 1.22, wagAmp: 0.35, swayAmp: 0.55 },
    defeat: { breath: 0.68, wag: 0.3, sway: 0.5, breathAmp: 0.75, wagAmp: 0.08, swayAmp: 0.35 },
  },
  knockedOutRates: {
    breathHz: 0.28, wagHz: 0.15, swayHz: 0.2,
    breathAmpScale: 0.22, wagAmpScale: 0, swayAmpScale: 0.12,
  },
  criticalBreath: { rate: 1.45, amp: 1.38 },
  batteredBreath: { rate: 1.15, amp: 1.12 },
  gazeFollow: { leanX: 0.012, bodyTiltDeg: 1.1, headTiltDeg: 2.8, headY: 0.012 },
  poses: {
    curious: { leanY: -0.015, headTiltDeg: 7.2, headY: -0.01, leftEarDeg: -11, rightEarDeg: 4, postureStretchY: 1.025 },
    anticipation: { leanY: 0.018, headTiltDeg: 2.2, headY: -0.016, leftEarDeg: -13, rightEarDeg: 13, postureStretchY: 0.965 },
    streak: { leanY: -0.02, leftEarDeg: -6, rightEarDeg: 6, postureStretchY: 1.035 },
    urgent: { leanY: 0.012, leftEarDeg: 6, rightEarDeg: -6, postureStretchY: 0.975 },
    sleepy: { leanY: 0.026, bodyTiltDeg: 2.5, headTiltDeg: 5.5, headY: 0.028, leftEarDeg: 9, rightEarDeg: -9, postureStretchY: 0.955 },
    victory: { leanY: -0.028, leftEarDeg: -10, rightEarDeg: 10, postureStretchY: 1.045 },
    defeat: { leanY: 0.045, bodyTiltDeg: -5.2, headTiltDeg: -6.5, headY: 0.03, leftEarDeg: 11, rightEarDeg: -11, postureStretchY: 0.935 },
  },
  knockedOutPose: {
    leanX: -0.02, leanY: 0.068, bodyTiltDeg: -9.5, headTiltDeg: -7.5, headY: 0.032,
    leftEarDeg: 13, rightEarDeg: -13, postureStretchY: 0.91,
  },
  criticalPose: { leanY: 0.018, bodyTiltDeg: -2.2, postureStretchYScale: 0.97 },
  batteredLeanY: 0.008,
  celebrationMood: 'victory',
};

export function resolveFighterAmbientMood(params: {
  health: number;
  remainingTime?: number;
  score?: number;
  targetScore?: number;
  selectedCount?: number;
  streak?: number;
  isBoardIdle?: boolean;
}): FighterAmbientMood {
  const { health, remainingTime, score = 0, targetScore = 0, selectedCount = 0, streak = 0, isBoardIdle = false } = params;
  if (health <= 0) return 'defeat';
  if (remainingTime !== undefined && remainingTime > 0 && remainingTime <= 10 && targetScore > 0 && score < targetScore) return 'urgent';
  if (selectedCount === 2) return 'anticipation';
  if (selectedCount === 1) return 'curious';
  if (streak >= 3) return 'streak';
  return isBoardIdle ? 'sleepy' : 'idle';
}

const REACTION_EXPR: Record<FighterReactionType, FighterExpression> = {
  joy: 'happy', heal: 'happy', ecstatic: 'starry', powerup: 'starry', dizzy_joy: 'starry',
  pain: 'wince', relief: 'relieved', hint: 'aha', pet: 'blush', entrance: 'eager',
};

const HIGH_PRIORITY_MOOD_EXPR: Partial<Record<FighterAmbientMood, FighterExpression>> = {
  victory: 'happy', defeat: 'sad', urgent: 'panic', anticipation: 'eager', sleepy: 'sleepy',
};

export function resolveFighterExpression(params: {
  healthState: FighterHealthState;
  mood: FighterAmbientMood;
  activeReaction: FighterReactionType | null;
  isBlinking: boolean;
}): FighterExpression {
  const { healthState, mood, activeReaction, isBlinking } = params;
  if (healthState === 'knocked_out' && activeReaction !== 'heal') return 'ko';
  if (activeReaction) return REACTION_EXPR[activeReaction];
  const highMood = HIGH_PRIORITY_MOOD_EXPR[mood];
  if (highMood) return highMood;
  if (isBlinking) return 'blink';
  if (mood === 'streak') return 'starry';
  if (mood === 'curious') return 'eager';
  if (healthState === 'critical' || healthState === 'battered') return 'bruised_grit';
  return healthState === 'scuffed' ? 'determined' : 'normal';
}
