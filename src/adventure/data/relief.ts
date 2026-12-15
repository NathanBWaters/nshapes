/**
 * Difficulty Relief ("Friendly Tailwind"), World 3–5 Loss-Streak Stuck Nudge,
 * Pre-1-8 Hidden Purse & Retreat Coin Retention.
 *
 * Pure data & helper functions consumed by progress.ts, save.ts, LevelPreview.tsx,
 * AdventureMode.tsx, AdventureRun.tsx, coach.ts, fightEvent.ts, and engine/run.ts.
 */
import type { AdventureSave, LevelDef, RunReliefOptions } from '../types';
import { EXTRA_TRAIT_HP_SCALE } from '../engine/dimensions';
import { worldNumber } from './biomes';
import { composeChallengeModifiers, levelChallengesOf } from './levelChallenges';

export type { RunReliefOptions };

// ─── Friendly Tailwind (Loss-Streak Relief) ──────────────────────────────────

/**
 * Maximum Optional Challenge stars earnable with Friendly Tailwind ON (`0` lets
 * Tailwind clear the Main Objective & unlock the road ahead while keeping
 * Optional Challenge stars full-strength).
 */
export const TAILWIND_STAR_CAP: 0 | 1 | 3 = 0;

/** Consecutive defeats on a level before Friendly Tailwind becomes available. */
export const TAILWIND_LOSS_THRESHOLD = 2;

/** Consecutive defeats on a World 3–5 level before the gentle 25s stuck-nudge activates. */
export const STUCK_NUDGE_LOSS_THRESHOLD = 3;

/** Seconds without a Set before World 3–5 3-loss stuck-nudge highlights a single card. */
export const LOSS_STREAK_ASSIST_STEPS: readonly number[] = [25];

/** Friendly Tailwind combat modifiers applied when toggled ON. */
export const FRIENDLY_TAILWIND = {
  extraHearts: 2,
  /** +20% clock / move budget */
  timerScale: 1.2,
  moveScale: 1.2,
  /** +25% slower Parry wind-ups */
  parryWindupScale: 1.25,
  starCap: TAILWIND_STAR_CAP,
} as const;

/** Minimum Sets matched in a fight to retain partial coins on Retreat. */
export const RETREAT_COIN_MIN_SETS = 5;

/** Share of earned fight coins retained when retreating after ≥ RETREAT_COIN_MIN_SETS. */
export const RETREAT_COIN_RETENTION = 0.5;

// ─── Pre-1-8 Hidden Purse (Progress Feel Before Coin Drops Unlock) ───────────

/** Coins quietly banked per pre-1-8 defeat (scales gently from 5 to 10 coins with progress). */
export const HIDDEN_PURSE_MIN_COINS = 5;
export const HIDDEN_PURSE_MAX_COINS = 10;

/** Compute how many coins a pre-1-8 defeat quietly tucks into the hidden purse (5–10 coins). */
export const computeHiddenPurseDeposit = (matchesMade: number, foeHpPctRemaining: number): number => {
  const safeHpPct = Number.isFinite(foeHpPctRemaining) ? foeHpPctRemaining : 1;
  const safeMatches = Number.isFinite(matchesMade) ? matchesMade : 0;
  const progressRatio = Math.max(0, Math.min(1, 1 - safeHpPct));
  const effort = Math.min(1, Math.max(0, safeMatches / 8));
  const blended = Math.max(progressRatio, effort * 0.6);
  return Math.round(
    HIDDEN_PURSE_MIN_COINS + blended * (HIDDEN_PURSE_MAX_COINS - HIDDEN_PURSE_MIN_COINS)
  );
};

/** Number of consecutive defeats recorded on a level. */
export const consecutiveLossesFor = (
  save: Pick<AdventureSave, 'consecutiveLosses'>,
  levelId: string
): number => Math.max(0, save.consecutiveLosses?.[levelId] ?? 0);

/** True once the player has lost this level at least `TAILWIND_LOSS_THRESHOLD` times in a row. */
export const isTailwindOffered = (
  level: LevelDef,
  save: Pick<AdventureSave, 'consecutiveLosses'>
): boolean =>
  !level.rules.sandbox &&
  !level.rules.noGear &&
  level.starRule?.kind !== 'accuracy' &&
  consecutiveLossesFor(save, level.id) >= TAILWIND_LOSS_THRESHOLD;

/**
 * True when World 3–5 3-loss stuck-nudge (`LOSS_STREAK_ASSIST_STEPS = [25]`) should help
 * highlight a single card after 25 quiet seconds without spoiling the whole Set.
 */
export const shouldEnableLossStreakNudge = (
  level: LevelDef,
  save: Pick<AdventureSave, 'consecutiveLosses'>
): boolean =>
  !level.rules.sandbox &&
  worldNumber(level.biome) >= 3 &&
  consecutiveLossesFor(save, level.id) >= STUCK_NUDGE_LOSS_THRESHOLD;

/**
 * Resolve the effective `RunReliefOptions` bundle for a level attempt.
 * Friendly Tailwind takes precedence over toggleable challenge modifiers when enabled.
 */
export const resolveRunReliefOptions = (
  level: LevelDef,
  save: Pick<AdventureSave, 'consecutiveLosses' | 'tailwindActive' | 'activeChallengeToggles'>,
  overrides?: {
    tailwindActive?: boolean;
    activeChallengeIds?: readonly string[];
  }
): RunReliefOptions => {
  const tailwindRequested = overrides?.tailwindActive ?? Boolean(save.tailwindActive);
  const tailwindActive = tailwindRequested && isTailwindOffered(level, save);
  if (tailwindActive) {
    return {
      tailwindActive: true,
      extraHearts: FRIENDLY_TAILWIND.extraHearts,
      timerScale: FRIENDLY_TAILWIND.timerScale,
      parryWindupScale: FRIENDLY_TAILWIND.parryWindupScale,
      foeHpScale: 1,
      coinMultiplier: 1,
      starCap: FRIENDLY_TAILWIND.starCap,
      activeChallengeIds: [],
    };
  }

  const levelChallenges = levelChallengesOf(level);
  const validToggleIds = new Set(levelChallenges.filter(c => c.mode === 'toggle').map(c => c.id));
  const rawActiveIds = overrides?.activeChallengeIds ?? save.activeChallengeToggles?.[level.id] ?? [];
  const activeChallengeIds = rawActiveIds.filter(id => validToggleIds.has(id));
  const challengeModifier = composeChallengeModifiers(levelChallenges, activeChallengeIds);

  const hpBonus = challengeModifier.foeHpBonusPct ?? 0;
  const extraTraitScale = challengeModifier.extraTraits ? EXTRA_TRAIT_HP_SCALE : 1;
  const parrySpeedBonus = challengeModifier.parrySpeedBonusPct ?? 0;
  const clockPenalty = challengeModifier.clockPenaltyPct ?? 0;

  return {
    tailwindActive: false,
    extraHearts: 0,
    timerScale: clockPenalty > 0 ? Math.max(0.5, 1 - clockPenalty) : 1,
    parryWindupScale: Math.max(0.55, 1 - parrySpeedBonus),
    foeHpScale: Math.round((1 + hpBonus) * extraTraitScale * 1000) / 1000,
    coinMultiplier: 1,
    ...(activeChallengeIds.length > 0 ? { activeChallengeIds, challengeModifier } : {}),
  };
};

/** Compute coins retained when retreating partway through a fight (50% once ≥5 Sets matched). */
export const computeRetreatCoins = (matchesMade: number, earnedRunCoins: number, coinsUnlocked: boolean): number => {
  if (!coinsUnlocked || !Number.isFinite(matchesMade) || !Number.isFinite(earnedRunCoins)) return 0;
  if (matchesMade < RETREAT_COIN_MIN_SETS || earnedRunCoins <= 0) return 0;
  return Math.floor(earnedRunCoins * RETREAT_COIN_RETENTION);
};

/** Apply Friendly Tailwind star cap cleanly (returns 0 challenge stars while Tailwind relief is ON). */
export const applyTailwindStarCap = (rawStars: number, tailwindActive: boolean): number => {
  const clamped = Number.isFinite(rawStars) ? Math.max(0, Math.floor(rawStars)) : 0;
  return tailwindActive ? Math.min(clamped, TAILWIND_STAR_CAP) : clamped;
};
