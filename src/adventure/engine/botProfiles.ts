/**
 * Calibrated bot profiles and visual-scan difficulty factors.
 * Leaf module shared by `bot.ts` and `botBuilds.ts` without cycles.
 */
import type { Weapon } from '@/types';
import { weaponRole, type WeaponRole } from '../data/weaponRoles';

export interface BotProfile {
  name: string;
  /** Seconds to find a Set, per active attribute */
  secondsPerAttribute: number;
  /** Chance a "found" Set is actually a mistake */
  mistakeRate: number;
  /** Prefers rainbow Sets when one exists */
  huntsRainbows: boolean;
  /** Chance to press the hint bulb when a search is running slow */
  hintEagerness: number;
  /** Share of mistakes that are near misses (one trait off): relevant for Bandit Raccoon's Stamp */
  nearMissRate: number;
  /** Chance to guess boldly on a slow search */
  boldness: number;
  findTimeSigma?: number;
  maxPaceMultiplier?: number;
  baseReactionSec?: number;
  cognitiveLoadByWeapon?: Readonly<Record<string, number>>;
  cognitiveLoadByRole?: Readonly<Partial<Record<WeaponRole, number>>>;
  perfectParryWaitChance?: number;
  /** Probability of choosing the highest-scoring payoff Set over a natural valid Set (default: huntsRainbows ? 0.6 : 0.3) */
  searchCare?: number;
  /** Probability of prioritizing urgent survival/parry/goal Sets (default: expert ? 0.96 : huntsRainbows ? 0.85 : 0.6) */
  parryFocus?: number;
  /** Seconds per attribute beyond 3 traits (convex 4T/5T slowdown guard when `traitScanSecByCount` is unset) */
  highTraitSecondsPerAttribute?: number;
  /** Optional explicit median scan seconds by trait count `[1T, 2T, 3T, 4T, 5T]` */
  traitScanSecByCount?: readonly number[];
}

/**
 * Empirical PostHog 3D -> 4D median visual-scan slowdown (`~2.8×`; combinatorial valid-Set
 * density drops `3.01×` on 15 cards with a 67% 4th-trait false-alarm rate).
 */
export const FOURTH_TRAIT_SCAN_RATIO = 2.8;
/** Combinatorial 4D -> 5D visual-scan slowdown beyond 4 traits (`~3.2×`). */
export const FIFTH_TRAIT_SCAN_RATIO = 3.2;

/**
 * Compute median base scan time (seconds, before Lognormal pace / crowd / cognitive-load
 * multipliers) for `traits` active dimensions:
 *  - `1..3` traits: `baseReactionSec + secondsPerAttribute * traits` (preserves 1D–3D calibration).
 *  - `4+` traits: convex slowdown (`>= 2.8×` from 3D→4D, `×3.2` per additional trait beyond 4D)
 *    unless explicitly overridden via `bot.traitScanSecByCount`.
 */
export const baseThinkSecondsForTraits = (bot: BotProfile, traits: number): number => {
  const t = Math.max(1, Math.floor(traits));
  const explicit = bot.traitScanSecByCount?.[t - 1];
  if (explicit !== undefined && Number.isFinite(explicit) && explicit > 0) return explicit;
  const base =
    bot.baseReactionSec !== undefined && Number.isFinite(bot.baseReactionSec)
      ? Math.max(0, bot.baseReactionSec)
      : 0;
  if (t <= 3) return base + bot.secondsPerAttribute * t;
  const think3 = base + bot.secondsPerAttribute * 3;
  const step4 = bot.highTraitSecondsPerAttribute ?? bot.secondsPerAttribute;
  const think4 = Math.max(think3 * FOURTH_TRAIT_SCAN_RATIO, think3 + step4);
  if (t === 4) return think4;
  return think4 * Math.pow(FIFTH_TRAIT_SCAN_RATIO, t - 4);
};

/**
 * Cognitive-load multiplier across equipped weapons. Clamped strictly to `>= 1.00`
 * per weapon (`[1.0, 1.35]`) and `[1.0, 1.45]` total so equipping more weapons can
 * add scanning overhead or be neutral, never artificially speeding up the bot.
 */
export const beltCognitiveLoadFactor = (weapons: readonly Weapon[], bot: BotProfile): number => {
  const byWeapon = bot.cognitiveLoadByWeapon;
  const byRole = bot.cognitiveLoadByRole;
  if (!byWeapon && !byRole) return 1;
  let factor = 1;
  for (const w of weapons) {
    const raw = byWeapon?.[w.id] ?? byRole?.[weaponRole(w.id)];
    if (raw !== undefined && Number.isFinite(raw) && raw > 0) {
      factor *= Math.min(1.35, Math.max(1.0, raw));
    }
  }
  return Math.min(1.45, Math.max(1.0, factor));
};

/**
 * Board-density scan multiplier referenced to a 12-card board:
 *  - `<= 12` cards: scales down smoothly when fewer cards are selectable (`sqrt(selectable / fullBoard)`).
 *  - `> 12` cards: adds realistic visual-search overflow `(selectable / 12)^0.35`
 *    (`15 -> 1.08×`, `18 -> 1.15×`, `21 -> 1.22×`).
 */
export const boardCrowdFactor = (selectableCount: number, fullBoard: number): number => {
  const baseCrowd = Math.sqrt(Math.min(1, Math.max(0.25, selectableCount / Math.max(1, fullBoard))));
  const overflowScan = selectableCount > 12 ? Math.pow(selectableCount / 12, 0.35) : 1;
  return baseCrowd * overflowScan;
};

export const BOTS: Record<'novice' | 'average' | 'expert', BotProfile> = {
  novice: { name: 'novice', secondsPerAttribute: 3.2, mistakeRate: 0.18, huntsRainbows: false, hintEagerness: 0.75, nearMissRate: 0.6, boldness: 0.4 },
  average: { name: 'average', secondsPerAttribute: 2.2, mistakeRate: 0.1, huntsRainbows: true, hintEagerness: 0.5, nearMissRate: 0.7, boldness: 0.3 },
  expert: { name: 'expert', secondsPerAttribute: 1.4, mistakeRate: 0.04, huntsRainbows: true, hintEagerness: 0.3, nearMissRate: 0.8, boldness: 0.2 },
};

/**
 * Clean PostHog-calibrated human profile (`4.0s` 3T median, Lognormal `σ=0.75`,
 * cognitive load strictly `>= 1.0`, realistic `searchCare=0.35`, `parryFocus=0.70`,
 * `perfectParryWaitChance=0.05`, and conservative 4T/5T overflow slope).
 * Primary anchor for C1 (`typicalMaxBelt`), C2 (`investedMaxBelt`), and C4 (`fighterSpread`).
 */
export const CALIBRATED_HUMAN_CLEAN: BotProfile = {
  name: 'calibrated_human_clean',
  baseReactionSec: 0.8,
  secondsPerAttribute: 1.067,
  highTraitSecondsPerAttribute: 7.2,
  findTimeSigma: 0.75,
  maxPaceMultiplier: 5.0,
  mistakeRate: 0.064,
  huntsRainbows: true,
  hintEagerness: 0.143,
  nearMissRate: 0.722,
  boldness: 0.193,
  perfectParryWaitChance: 0.05,
  searchCare: 0.35,
  parryFocus: 0.7,
  cognitiveLoadByWeapon: {
    'rainbow-charm': 1.121,
    pinata: 1.047,
    'rally-horn': 1.043,
    'amplifier-coil': 1.039,
    'echo-stone': 1.036,
    'chrono-shard': 1.035,
    'field-stone': 1.032,
    'blast-powder': 1.023,
  },
  cognitiveLoadByRole: {
    chains: 1.023,
    insight: 1.019,
  },
};

/**
 * Sakurai Ep. 254 slower median human profile (`5.0s` 3T median, Lognormal `σ=0.75`).
 * Used by cohort C3 (`slowerHuman`) to enforce accessibility floors across Worlds 1–5.
 */
export const HUMAN_5S_MEDIAN: BotProfile = {
  name: 'human_5s_median',
  baseReactionSec: 1.0,
  secondsPerAttribute: 1.333,
  highTraitSecondsPerAttribute: 9.0,
  findTimeSigma: 0.75,
  maxPaceMultiplier: 5.0,
  mistakeRate: 0.08,
  huntsRainbows: true,
  hintEagerness: 0.18,
  nearMissRate: 0.7,
  boldness: 0.18,
  perfectParryWaitChance: 0.03,
  searchCare: 0.25,
  parryFocus: 0.65,
  cognitiveLoadByWeapon: CALIBRATED_HUMAN_CLEAN.cognitiveLoadByWeapon,
  cognitiveLoadByRole: CALIBRATED_HUMAN_CLEAN.cognitiveLoadByRole,
};

/**
 * Cohort C5a (`inexperiencedSlowNonRpg`): calibrated from live non-gamer / parent
 * telemetry (`TRIO-A2383A2A` & `NSH-19D4FE55`) — `9.5s` 3T median (`1.4 + 2.7*3`),
 * heavy tail (`σ=0.80`), `15%` mistakes, zero manual hint usage, low counter awareness,
 * natural first-seen Sets (`searchCare=0.10`), starter belt + `0` Workshop upgrades + Tabby.
 */
export const INEXPERIENCED_SLOW_NON_RPG: BotProfile = {
  name: 'inexperienced_slow_non_rpg',
  baseReactionSec: 1.4,
  secondsPerAttribute: 2.7,
  highTraitSecondsPerAttribute: 14.0,
  findTimeSigma: 0.8,
  maxPaceMultiplier: 5.0,
  mistakeRate: 0.15,
  huntsRainbows: false,
  hintEagerness: 0.0,
  nearMissRate: 0.6,
  boldness: 0.22,
  perfectParryWaitChance: 0.0,
  searchCare: 0.1,
  parryFocus: 0.35,
  cognitiveLoadByWeapon: CALIBRATED_HUMAN_CLEAN.cognitiveLoadByWeapon,
  cognitiveLoadByRole: CALIBRATED_HUMAN_CLEAN.cognitiveLoadByRole,
};

/**
 * Cohort C5b (`guidedSlowLearner`): same slower non-RPG player after our guided
 * Camp -> Workshop tour and Hints debut (`2-3`) — `8.5s` 3T median (`1.3 + 2.4*3`),
 * `σ=0.78`, `12%` mistakes, occasional manual Hints (`0.20`), basic `heavy_hitter`
 * + `hourglass` Workshop investment.
 */
export const GUIDED_SLOW_LEARNER: BotProfile = {
  name: 'guided_slow_learner',
  baseReactionSec: 1.3,
  secondsPerAttribute: 2.4,
  highTraitSecondsPerAttribute: 12.5,
  findTimeSigma: 0.78,
  maxPaceMultiplier: 5.0,
  mistakeRate: 0.12,
  huntsRainbows: false,
  hintEagerness: 0.2,
  nearMissRate: 0.65,
  boldness: 0.18,
  perfectParryWaitChance: 0.01,
  searchCare: 0.15,
  parryFocus: 0.45,
  cognitiveLoadByWeapon: CALIBRATED_HUMAN_CLEAN.cognitiveLoadByWeapon,
  cognitiveLoadByRole: CALIBRATED_HUMAN_CLEAN.cognitiveLoadByRole,
};
