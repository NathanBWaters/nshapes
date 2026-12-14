/**
 * Difficulty Relief ("Friendly Tailwind"), World 3–5 Loss-Streak Stuck Nudge,
 * Pre-1-8 Hidden Purse, Retreat Coin Retention & "Starfall Cauldron" Upward Wager.
 *
 * Pure data & helper functions consumed by progress.ts, save.ts, LevelPreview.tsx,
 * AdventureMode.tsx, AdventureRun.tsx, coach.ts, fightEvent.ts, and engine/run.ts.
 */
import type { AdventureSave, LevelDef, RunReliefOptions } from '../types';
import { worldNumber } from './biomes';
import { composeChallengeModifiers, levelChallengesOf } from './levelChallenges';

/** Upward difficulty wager tier on LevelPreview (World 2+). */
export type CauldronWagerTier = 0 | 1 | 2;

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

// ─── Starfall Cauldron (World 2+ Optional Upward Coin Wager) ──────────────────

export interface CauldronWagerDef {
  tier: CauldronWagerTier;
  id: 'standard' | 'bold' | 'starfall';
  label: string;
  shortLabel: string;
  stakeCoins: number;
  foeHpScale: number;
  /** Multiplier on Parry wind-up duration (0.9 = 10% faster, 0.8 = 20% faster) */
  parryWindupScale: number;
  /** Multiplier on earned fight coin payout */
  coinMultiplier: number;
  summary: string;
}

export const CAULDRON_WAGERS: readonly CauldronWagerDef[] = [
  {
    tier: 0,
    id: 'standard',
    label: 'Standard',
    shortLabel: '0 · Standard',
    stakeCoins: 0,
    foeHpScale: 1,
    parryWindupScale: 1,
    coinMultiplier: 1,
    summary: 'Default rules, 1.0× coins.',
  },
  {
    tier: 1,
    id: 'bold',
    label: 'Bold Wager',
    shortLabel: '+1 · Bold (50)',
    stakeCoins: 50,
    foeHpScale: 1.25,
    parryWindupScale: 0.9,
    coinMultiplier: 1.5,
    summary: '+25% foe HP, 10% faster Parries → 1.5× coins + 2× stake on Knock Out.',
  },
  {
    tier: 2,
    id: 'starfall',
    label: 'Starfall Wager',
    shortLabel: '+2 · Starfall (150)',
    stakeCoins: 150,
    foeHpScale: 1.5,
    parryWindupScale: 0.8,
    coinMultiplier: 2,
    summary: '+50% foe HP, 20% faster Parries → 2.0× coins + 2× stake on Knock Out.',
  },
] as const;

export const getCauldronWager = (tier: CauldronWagerTier | number | undefined): CauldronWagerDef =>
  CAULDRON_WAGERS[tier === 1 || tier === 2 ? tier : 0];

/** True when Starfall Cauldron wagers are available on this level (World 2+, non-practice, coins unlocked). */
export const isCauldronAvailable = (level: LevelDef, save: Pick<AdventureSave, 'coinsUnlocked'>): boolean =>
  !level.rules.sandbox && !level.rules.noGear && save.coinsUnlocked && worldNumber(level.biome) >= 2;

/** True when the player can afford the chosen wager tier's upfront stake. */
export const canAffordCauldronWager = (save: Pick<AdventureSave, 'coins'>, tier: CauldronWagerTier): boolean =>
  (tier === 0 || tier === 1 || tier === 2) &&
  Number.isFinite(save.coins) &&
  save.coins >= getCauldronWager(tier).stakeCoins;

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
 * Friendly Tailwind and Starfall Cauldron wagers are mutually exclusive (Tailwind takes
 * precedence when enabled, zeroing any wager stake).
 */
export const resolveRunReliefOptions = (
  level: LevelDef,
  save: Pick<
    AdventureSave,
    'coins' | 'coinsUnlocked' | 'consecutiveLosses' | 'cauldronWager' | 'tailwindActive' | 'activeChallengeToggles'
  >,
  overrides?: {
    tailwindActive?: boolean;
    cauldronWager?: CauldronWagerTier;
    activeChallengeIds?: readonly string[];
  }
): RunReliefOptions => {
  const tailwindRequested = overrides?.tailwindActive ?? Boolean(save.tailwindActive);
  const tailwindActive = tailwindRequested && isTailwindOffered(level, save);
  if (tailwindActive) {
    return {
      tailwindActive: true,
      cauldronWager: 0,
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

  const requestedTier = overrides?.cauldronWager ?? save.cauldronWager ?? 0;
  const wagerTier: CauldronWagerTier =
    (requestedTier === 1 || requestedTier === 2) &&
    isCauldronAvailable(level, save) &&
    canAffordCauldronWager(save, requestedTier)
      ? requestedTier
      : 0;
  const wager = getCauldronWager(wagerTier);
  const hpBonus = challengeModifier.foeHpBonusPct ?? 0;
  const parrySpeedBonus = challengeModifier.parrySpeedBonusPct ?? 0;
  const clockPenalty = challengeModifier.clockPenaltyPct ?? 0;

  return {
    tailwindActive: false,
    cauldronWager: wager.tier,
    extraHearts: 0,
    timerScale: clockPenalty > 0 ? Math.max(0.5, 1 - clockPenalty) : 1,
    parryWindupScale: Math.max(0.55, wager.parryWindupScale * (1 - parrySpeedBonus)),
    foeHpScale: Math.round(wager.foeHpScale * (1 + hpBonus) * 1000) / 1000,
    coinMultiplier: wager.coinMultiplier,
    ...(activeChallengeIds.length > 0 ? { activeChallengeIds, challengeModifier } : {}),
  };
};

/**
 * Compute Cauldron wager coin settlement after a fight ends:
 * - Cleared (`won === true`): net `+stakeCoins` bonus + coin multiplier on fight coins!
 * - Defeat (`won === false`): loses staked coins (`-Math.min(save.coins, stakeCoins)`).
 */
export const settleCauldronWager = (
  tier: CauldronWagerTier,
  wonOrStars: boolean | number,
  runCoins: number,
  availableCoins: number
): {
  /** Adjusted run coins after wager multiplier (only multiplied on KO / victory) */
  adjustedRunCoins: number;
  /** Net stake gain/loss (+stake on KO, -stake on defeat) */
  stakeDelta: number;
} => {
  const safeRunCoins = Number.isFinite(runCoins) ? Math.max(0, Math.floor(runCoins)) : 0;
  const safeAvailCoins = Number.isFinite(availableCoins) ? Math.max(0, Math.floor(availableCoins)) : 0;
  const won = typeof wonOrStars === 'boolean' ? wonOrStars : Number.isFinite(wonOrStars) && wonOrStars >= 2;
  const survivedLegacy = typeof wonOrStars === 'number' && wonOrStars === 1;
  const wager = getCauldronWager(tier);
  if (wager.tier === 0) {
    return { adjustedRunCoins: safeRunCoins, stakeDelta: 0 };
  }
  if (won) {
    return {
      adjustedRunCoins: Math.round(safeRunCoins * wager.coinMultiplier),
      stakeDelta: wager.stakeCoins,
    };
  }
  if (survivedLegacy) {
    return { adjustedRunCoins: safeRunCoins, stakeDelta: 0 };
  }
  const loss = Math.min(safeAvailCoins, wager.stakeCoins);
  return {
    adjustedRunCoins: safeRunCoins,
    stakeDelta: loss > 0 ? -loss : 0,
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
