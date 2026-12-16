/**
 * Unified 1.00x+ Power Ranking Engine for TrioEvo (Weapons, Evolutions, Fighters).
 *
 * Pure TypeScript (zero React Native / UI / filesystem dependencies) so it can be reused
 * identically across CLI (`scripts/balance-power-rank.ts`), unit tests, and dev tools.
 *
 * Core mathematical principle:
 *  - Every item gets a strictly positive Composite Combat Power Index `P_i > 0`
 *    (weighted geometric mean of counterfactual total-lift ratios from the Balance Lab
 *    and Balance Atlas).
 *  - Primary multiplier: `powerMult = P_i / min_j(P_j)` (weakest item in category === 1.00x).
 *    Strictly positive, scale-invariant, noise-resistant, directly interpretable as
 *    "total combat output ratio relative to the weakest item in the category".
 *  - Secondary multiplier: `addedMult = ln(P_i) / ln(P_min)` (guarded when `P_min >= 1.05`,
 *    else `null`). Strictly monotone with `powerMult` (identical rank order), expressing
 *    marginal bonus power added over an empty slot relative to the weakest item.
 *  - PostHog live telemetry blending (Empirical Bayes shrinkage in log-space):
 *      w_live = effectiveN / (effectiveN + 30)
 *      P_blend = P_sim * exp(w_live * liveLogLift)
 *    Re-anchored so the weakest blended item === 1.00x.
 */
import type { CharacterName } from '@/types';
import { normalizeFighterName } from '@/utils/fighterMigration';
import {
  BALANCE_ERA_MANIFEST,
  compareSemver,
  CURRENT_BALANCE_ERA,
  getMinValidVersion,
  type FightModeFilter,
} from '../../analytics/balanceEras';
import type {
  CredibilityTier,
  LiveItemSignal,
  PostHogAuditLedger,
  PostHogBalanceSignals,
} from '../../analytics/posthogRules';
import { ALL_ARMORY_WEAPON_IDS } from '../data/armory';
import { WEAPON_EVOLUTIONS } from '../data/evolutions';
import { roleLabel, WEAPON_ROLES, type WeaponRole } from '../data/weaponRoles';
import type { FullBalanceAtlasData, WeaponExtendedRow } from './analytics';
import type { GauntletMover, GauntletReport } from './gauntlet';
import type { Snapshot } from './report';

export type { CredibilityTier, LiveItemSignal, PostHogAuditLedger, PostHogBalanceSignals };

// ─── Public Constants & Formula Weights ──────────────────────────────────────

export const EMPIRICAL_BAYES_PRIOR_K = 30;
export const SOLO_TESTER_PRIOR_K = 12;
export const SOLO_TESTER_MIN_BLEND_FIGHTS = 3;
export const ADDED_MULT_MIN_FLOOR = 1.05;

export const WEAPON_COMPOSITE_WEIGHTS = {
  inBuild: 0.55,
  soloLate3Tier: 0.15,
  pressure: 0.15,
  campaign: 0.05,
  shapley: 0.10,
} as const;

export const EVOLUTION_COMPOSITE_WEIGHTS = {
  cleanTotal: 0.55,
  ruleLift: 0.45,
} as const;

export const EVOLUTION_BUILD_AROUND_WEIGHTS = {
  cleanTotal: 0.40,
  ruleLift: 0.35,
  weaponOutput: 0.25,
} as const;

export const FIGHTER_COMPOSITE_WEIGHTS = {
  shapley: 0.30,
  withWeapons90: 0.25,
  pressure160Surv: 0.25,
  dummy160: 0.20,
} as const;

export const DIVERGENCE_THRESHOLDS = {
  minEffectiveN: 15,
  /** ~+25% / -20% live-vs-sim residual relative to category peers */
  logResidualGap: 0.22,
  minFunCount: 10,
  lowFunRate: 0.50,
  highFunRate: 0.85,
} as const;

export const SOLO_TESTER_DIVERGENCE_THRESHOLDS = {
  minEffectiveN: 5,
  logResidualGap: 0.22,
  minFunCount: 3,
  lowFunRate: 0.50,
  highFunRate: 0.85,
} as const;

export const HUMAN_DROUGHT_GAP_THRESHOLDS = {
  /** Peer-normalized log shift between Lognormal calibrated_human and Uniform BOTS.average */
  weaponLogGap: 0.12,
  /** Evolutions span 192 per-weapon variants with fewer seeds per boss, so require a stronger shift (~±40%) */
  evolutionLogGap: 0.35,
  /** Fighters have tighter spreads (~±10%) across 36 seeds */
  fighterLogGap: 0.10,
} as const;

export const ABSOLUTE_COLLAPSE_THRESHOLDS = {
  /** Any lift-based category whose weakest item drops below 0.95× raw actively hurts the player */
  minRawFloor: 0.95,
  /** Median evolution raw composite lift below 1.05× flags dead/collapsed evolutions */
  evolutionMedianFloor: 1.05,
  /** Median weapon raw composite lift below 1.05× flags collapsed weapon power */
  weaponMedianFloor: 1.05,
} as const;

// ─── Categories, Lenses & Shared Live-Telemetry Contract ─────────────────────

export type PowerCategory = 'weapons' | 'evolutions' | 'fighters';

export type WeaponLens =
  | 'composite'
  | 'inBuild'
  | 'solo'
  | 'pressure'
  | 'shapley'
  | 'gauntlet'
  | 'gauntletHuman'
  | 'gauntletSpire';
export type EvolutionLens =
  | 'composite'
  | 'buildAround'
  | 'ruleLift'
  | 'weaponOutput'
  | 'gauntlet'
  | 'gauntletHuman'
  | 'gauntletSpire';
export type FighterLens =
  | 'composite'
  | 'fullBuild'
  | 'pressure160'
  | 'dummy160'
  | 'withWeapons90'
  | 'gauntlet'
  | 'gauntletHuman'
  | 'gauntletSpire';
export type AnyLens = WeaponLens | EvolutionLens | FighterLens;

export const CATEGORY_LENSES: Record<PowerCategory, readonly string[]> = {
  weapons: ['composite', 'inBuild', 'solo', 'pressure', 'shapley', 'gauntlet', 'gauntletHuman', 'gauntletSpire'],
  evolutions: ['composite', 'buildAround', 'ruleLift', 'weaponOutput', 'gauntlet', 'gauntletHuman', 'gauntletSpire'],
  fighters: ['composite', 'fullBuild', 'pressure160', 'dummy160', 'withWeapons90', 'gauntlet', 'gauntletHuman', 'gauntletSpire'],
};

/**
 * Accepts full `PostHogBalanceSignals` from `analyzePostHogForBalance(...)` as well as
 * partial signal subsets in unit tests or targeted CLI queries.
 */
export type LiveItemSignalLike = Omit<
  LiveItemSignal,
  | 'category'
  | 'koRate'
  | 'expectedKoRate'
  | 'adjustedKoDelta'
  | 'ridgeKoDelta'
  | 'clearRate'
  | 'timeoutRate'
  | 'ridgeWinDelta'
  | 'logDpmDelta'
  | 'ridgeLogDpmDelta'
> & {
  category: string;
  koRate?: number | null;
  expectedKoRate?: number | null;
  adjustedKoDelta?: number | null;
  ridgeKoDelta?: number | null;
  clearRate?: number | null;
  timeoutRate?: number | null;
  ridgeWinDelta?: number | null;
  logDpmDelta?: number | null;
  ridgeLogDpmDelta?: number | null;
};

export interface PostHogSignalsInput {
  audit?: PostHogAuditLedger;
  /** Backwards-compatible alias for `audit` */
  ledger?: PostHogAuditLedger;
  mode?: FightModeFilter | 'all';
  soloTester?: boolean;
  ridgeUsed?: boolean;
  decidedFights?: number;
  evolutionCohortFights?: number;
  weapons?: Readonly<Record<string, LiveItemSignalLike>> | readonly LiveItemSignalLike[];
  evolutions?: Readonly<Record<string, LiveItemSignalLike>> | readonly LiveItemSignalLike[];
  fighters?: Readonly<Record<string, LiveItemSignalLike>> | readonly LiveItemSignalLike[];
  byCategory?: Partial<
    Record<PowerCategory, Readonly<Record<string, LiveItemSignalLike>> | readonly LiveItemSignalLike[]>
  >;
}

export type DivergenceKind =
  | 'BOT_BLIND_SLEEPER'
  | 'BOT_FAVORED_TRAP'
  | 'FUN_POWER_GAP'
  | 'HUMAN_DROUGHT_GAP'
  | 'ABSOLUTE_COLLAPSE'
  | 'STALE_DATA';

export interface DivergenceAlert {
  kind: DivergenceKind;
  category: PowerCategory | 'global';
  itemId?: string;
  itemName?: string;
  severity: 'info' | 'warn';
  detail: string;
}

// ─── Output Types ────────────────────────────────────────────────────────────

export interface WeaponEntryMeta {
  kind: 'weapons';
  role: WeaponRole;
  roleLabel: string;
  partner: boolean;
  inBuildLift: number;
  soloEarly: number;
  soloCampaign: number;
  soloMid: number;
  soloLateNovice: number;
  soloLateAvg: number;
  soloLateExpert: number;
  soloLate3Tier: number;
  pressureAvg: number;
  pressureNovice: number;
  pressureSurvivalGain: number;
  shapleyMult: number;
  endDpmMultiple: number;
  baseDamageShare: number;
}

export interface EvolutionEntryMeta {
  kind: 'evolutions';
  weaponId: string;
  variantIndex: 0 | 1 | 2;
  conditionType: string;
  triggersPerFight: number;
  withinWeaponRank: 1 | 2 | 3;
  rawTotalLift: number;
  cleanTotalLift: number;
  ruleLift: number;
  weaponOutputLift: number;
  ruleFiringsPerFight: number;
  buildAroundMult: number;
}

export interface FighterEntryMeta {
  kind: 'fighters';
  passives: readonly string[];
  blurb: string;
  dummy0Stars: number;
  dummy60Stars: number;
  dummy160Stars: number;
  pressure0Stars: number;
  pressure60Stars: number;
  pressure160Stars: number;
  pressureSurvival160: number;
  withWeapons90Mean: number;
  shapleyMult: number;
  topWeaponSynergies: { weaponId: string; affinity: number; totalLift: number }[];
}

export type EntryMeta = WeaponEntryMeta | EvolutionEntryMeta | FighterEntryMeta;

export interface PowerRankEntry {
  rank: number;
  id: string;
  name: string;
  category: PowerCategory;
  /** Primary 1.00x+ multiplier (blended with PostHog when available, else equal to simMult). Weakest === 1.00. */
  powerMult: number;
  /** Secondary marginal added-value multiplier ln(P_i)/ln(P_min) (weakest === 1.00), or null when P_min < 1.05. */
  addedMult: number | null;
  /** Pure simulation 1.00x+ multiplier (weakest === 1.00). */
  simMult: number;
  /** Pure simulation added-value multiplier, or null when sim P_min < 1.05. */
  simAddedMult: number | null;
  /** Standalone PostHog live 1.00x+ multiplier among observed items in this category, or null if no live fights. */
  liveMult: number | null;
  /** 95% confidence interval around `powerMult` when live data is blended, else null. */
  ciLow: number | null;
  ciHigh: number | null;
  /** Empirical Bayes shrinkage weight on live telemetry: effectiveN / (effectiveN + 30). */
  liveWeight: number;
  /** Underlying strictly positive composite power index before min-anchoring. */
  rawSimIndex: number;
  rawBlendedIndex: number;
  /** 1.00x-anchored multiplier under every sub-lens of this category (pure simulation). */
  subLenses: Record<string, number>;
  /** PostHog telemetry metadata (defaults to sim_only when absent). */
  credibility: CredibilityTier;
  validSince: string | null;
  fights: number;
  effectiveN: number;
  uniquePlayers: number;
  winRate: number | null;
  koRate?: number | null;
  clearRate?: number | null;
  timeoutRate?: number | null;
  adjustedWinDelta: number | null;
  pickRate: number | null;
  funRate: number | null;
  funCount: number;
  alerts: DivergenceAlert[];
  meta: EntryMeta;
}

export interface RoleRollup {
  role: WeaponRole;
  label: string;
  count: number;
  avgMult: number;
  medianMult: number;
  minMult: number;
  maxMult: number;
  topId: string;
  topName: string;
  topMult: number;
}

export interface CategoryRanking {
  category: PowerCategory;
  lens: string;
  count: number;
  weakestId: string;
  weakestName: string;
  strongestId: string;
  strongestName: string;
  minRawSim: number;
  maxRawSim: number;
  minRawBlended: number;
  maxRawBlended: number;
  /** Un-normalized absolute raw floor (`min(P_i)` before dividing by `P_min`). */
  rawMinIndex: number;
  /** Un-normalized absolute raw median (`median(P_i)` before dividing by `P_min`). */
  rawMedianIndex: number;
  /** Un-normalized absolute raw P90 (`p90(P_i)` before dividing by `P_min`). */
  rawP90Index: number;
  /** Un-normalized absolute raw ceiling (`max(P_i)` before dividing by `P_min`). */
  rawMaxIndex: number;
  medianMult: number;
  p90Mult: number;
  maxMult: number;
  maxAddedMult: number | null;
  liveObservedCount: number;
  entries: PowerRankEntry[];
  roleRollups?: RoleRollup[];
}

export interface EraContext {
  currentEraId: string;
  currentEraMinVersion: string;
  appVersion?: string;
  getMinValidVersion?: (category: PowerCategory, itemId?: string, mode?: string) => string;
}

export interface PowerRankInput {
  snapshot: Snapshot;
  analytics: FullBalanceAtlasData;
  posthog?: PostHogSignalsInput | null;
  /** Optional 6-tier multi-difficulty enemy gauntlet report (`docs/balance-gauntlet.json`). */
  gauntlet?: GauntletReport | null;
  lenses?: Partial<Record<PowerCategory, string>>;
  mode?: FightModeFilter;
  eraContext?: EraContext;
  /** Solo-tester / low-sample mode (`priorK = 12`, `minBlendFights = 3`, player-count-free alerts/tiers). */
  soloTester?: boolean;
  /** Prior strength `k` for Empirical Bayes live weight `n_eff / (n_eff + k)`. Default 30 (12 in soloTester mode). */
  priorK?: number;
}

export interface PowerRankReport {
  generatedAt: string;
  simAnalyticsVersion: string;
  simAnalyticsGeneratedAt: string;
  appVersion: string | null;
  mode: string;
  hasLiveData: boolean;
  hasGauntletData: boolean;
  soloTester: boolean;
  currentEraId: string | null;
  currentEraMinVersion: string | null;
  medianChassisLift: number;
  priorK: number;
  auditLedger: PostHogAuditLedger | null;
  gauntletMovers: {
    topHumanRisers: GauntletMover[];
    topHumanFallers: GauntletMover[];
  } | null;
  alerts: DivergenceAlert[];
  categories: Record<PowerCategory, CategoryRanking>;
}

export interface ComparisonResult {
  category: PowerCategory;
  a: PowerRankEntry;
  b: PowerRankEntry;
  /** `a.powerMult / b.powerMult` (>1 means A is stronger than B) */
  ratioAOverB: number;
  rankDelta: number;
  subLensRatios: Record<string, number>;
}

// ─── Numeric Helpers ─────────────────────────────────────────────────────────

const clampPos = (x: number, floor = 1e-4): number => (Number.isFinite(x) && x > floor ? x : floor);

const geoMean = (xs: readonly number[]): number => {
  if (!xs.length) return 1;
  let sum = 0;
  for (const x of xs) sum += Math.log(clampPos(x));
  return Math.exp(sum / xs.length);
};

const quantile = (xs: readonly number[], p: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = (s.length - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
};

const roundN = (x: number, digits = 4): number => {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
};

/** Extract the short slug from a per-weapon evolution ID (`"field-stone:fertile-expanse"` -> `"fertile-expanse"`). */
export const evolutionShortSlug = (id: string): string | null => {
  const idx = id.indexOf(':');
  return idx >= 0 && idx < id.length - 1 ? id.slice(idx + 1) : null;
};

const extractSignalsMap = (
  posthog: PostHogSignalsInput | null | undefined,
  category: PowerCategory
): Map<string, LiveItemSignalLike> => {
  const out = new Map<string, LiveItemSignalLike>();
  if (!posthog) return out;
  const raw = posthog.byCategory?.[category] ?? posthog[category];
  if (!raw) return out;
  const normalizeKey = (id: string) => (category === 'fighters' ? normalizeFighterName(id) : id);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item.id === 'string') {
        const key = normalizeKey(item.id);
        out.set(key, key === item.id ? item : { ...item, id: key });
      }
    }
  } else {
    for (const [k, item] of Object.entries(raw)) {
      if (item) {
        const key = normalizeKey(item.id || k);
        out.set(key, key === item.id ? item : { ...item, id: key });
      }
    }
  }
  return out;
};

const normalizeLens = (category: PowerCategory, requested?: string): string => {
  const valid = CATEGORY_LENSES[category];
  if (!requested) return valid[0];
  if (valid.includes(requested)) return requested;
  const low = requested.trim().toLowerCase();
  // Gauntlet lens aliases (weapons, evolutions, fighters)
  if (low === 'gauntlet' || low === 'gauntletavg' || low === 'gauntlet-avg') return 'gauntlet';
  if (low === 'gauntlethuman' || low === 'gauntlet-human' || low === 'human') return 'gauntletHuman';
  if (low === 'gauntletspire' || low === 'gauntlet-spire' || low === 'gauntletspirea20' || low === 'spire') {
    return 'gauntletSpire';
  }
  // Helpful aliases
  if (category === 'weapons' && (requested === 'soloLate' || requested === 'late')) return 'solo';
  if (category === 'weapons' && requested === 'in-build') return 'inBuild';
  if (category === 'evolutions' && (requested === 'build-around' || requested === 'e8')) return 'buildAround';
  if (category === 'evolutions' && (requested === 'rule' || requested === 'rule-lift')) return 'ruleLift';
  if (
    category === 'evolutions' &&
    (requested === 'pair' || requested === 'pairLift' || requested === 'pairOutput' || requested === 'weapon-output')
  ) {
    return 'weaponOutput';
  }
  if (category === 'fighters' && (requested === 'shapley' || requested === 'full-build')) return 'fullBuild';
  if (category === 'fighters' && requested === 'pressure') return 'pressure160';
  if (category === 'fighters' && requested === 'dummy') return 'dummy160';
  if (category === 'fighters' && requested === 'weapons') return 'withWeapons90';
  return valid[0];
};

// ─── Core Ranking Builder (shared across all 4 categories) ───────────────────

interface RawCategoryItem {
  id: string;
  name: string;
  category: PowerCategory;
  /** Raw positive index per lens for this category */
  lensRaw: Record<string, number>;
  /** Present when real gauntlet measurements exist for this item */
  hasGauntlet?: boolean;
  meta: EntryMeta;
}

const buildCategoryRanking = (
  category: PowerCategory,
  lens: string,
  items: readonly RawCategoryItem[],
  signals: Map<string, LiveItemSignalLike>,
  priorK: number,
  mode: string,
  soloTester: boolean,
  eraContext?: EraContext
): CategoryRanking => {
  // 1. Precompute 1.00x-anchored simulation multipliers for every sub-lens
  const lensNames = CATEGORY_LENSES[category];
  const lensMin: Record<string, number> = {};
  for (const l of lensNames) {
    const vals = items.map(it => clampPos(it.lensRaw[l] ?? it.lensRaw.composite));
    lensMin[l] = vals.length > 0 ? Math.min(...vals) : 1;
  }

  // Peer geometric means for Bot-vs-Human Gauntlet Delta detection
  const gauntletItems = items.filter(it => it.hasGauntlet);
  const gmGauntletAvg =
    gauntletItems.length > 0 ? geoMean(gauntletItems.map(it => clampPos(it.lensRaw.gauntlet ?? 1))) : null;
  const gmGauntletHuman =
    gauntletItems.length > 0 ? geoMean(gauntletItems.map(it => clampPos(it.lensRaw.gauntletHuman ?? 1))) : null;
  const droughtGapThreshold =
    category === 'fighters'
      ? HUMAN_DROUGHT_GAP_THRESHOLDS.fighterLogGap
      : category === 'weapons'
        ? HUMAN_DROUGHT_GAP_THRESHOLDS.weaponLogGap
        : HUMAN_DROUGHT_GAP_THRESHOLDS.evolutionLogGap;

  // 2. Active lens pure simulation index & peer geometric mean (for divergence detection)
  const rawSims = items.map(it => clampPos(it.lensRaw[lens] ?? it.lensRaw.composite));
  const minRawSim = rawSims.length > 0 ? Math.min(...rawSims) : 1;
  const maxRawSim = rawSims.length > 0 ? Math.max(...rawSims) : 1;
  const gmSim = rawSims.length > 0 ? geoMean(rawSims) : 1;

  const lookupSignal = (id: string): LiveItemSignalLike | undefined => {
    const direct = signals.get(id);
    if (direct) return direct;
    if (category === 'evolutions') {
      const slug = evolutionShortSlug(id);
      if (slug) return signals.get(slug);
    }
    return undefined;
  };

  // 3. Standalone live multipliers among observed items
  const rawLives: number[] = [];
  for (const it of items) {
    const sig = lookupSignal(it.id);
    if (sig && sig.fights > 0 && Number.isFinite(sig.liveLogLift)) {
      const clampedLift = soloTester && sig.fights < 10 ? Math.max(-0.5, Math.min(0.5, sig.liveLogLift)) : sig.liveLogLift;
      rawLives.push(Math.exp(clampedLift));
    }
  }
  const minRawLive = rawLives.length > 0 ? Math.min(...rawLives) : null;

  const divThresholds = soloTester ? SOLO_TESTER_DIVERGENCE_THRESHOLDS : DIVERGENCE_THRESHOLDS;
  const minBlendFights = soloTester ? SOLO_TESTER_MIN_BLEND_FIGHTS : 1;

  // 4. Apply Empirical Bayes shrinkage in log-space
  const preliminary = items.map((it, idx) => {
    const rawSim = rawSims[idx];
    const sig = lookupSignal(it.id);
    const fights = sig?.fights ?? 0;
    const effectiveN = sig?.effectiveN ?? 0;
    const eligibleToBlend = fights >= minBlendFights && effectiveN > 0;
    const liveWeight = eligibleToBlend ? effectiveN / (effectiveN + priorK) : 0;
    const rawLift = sig && Number.isFinite(sig.liveLogLift) ? sig.liveLogLift : 0;
    const liveLogLift = soloTester && fights < 10 ? Math.max(-0.5, Math.min(0.5, rawLift)) : rawLift;
    const rawBlended = clampPos(rawSim * Math.exp(liveWeight * liveLogLift));

    const validSince =
      sig?.validSince ??
      eraContext?.getMinValidVersion?.(category, it.id, mode) ??
      eraContext?.currentEraMinVersion ??
      null;

    const subLenses: Record<string, number> = {};
    for (const l of lensNames) {
      const val = clampPos(it.lensRaw[l] ?? it.lensRaw.composite);
      subLenses[l] = roundN(val / lensMin[l], 4);
    }

    return {
      it,
      sig,
      rawSim,
      rawBlended,
      fights,
      effectiveN,
      liveWeight,
      liveLogLift,
      validSince,
      subLenses,
    };
  });

  const blendedVals = preliminary.map(p => p.rawBlended);
  const minRawBlended = blendedVals.length > 0 ? Math.min(...blendedVals) : 1;
  const maxRawBlended = blendedVals.length > 0 ? Math.max(...blendedVals) : 1;
  const observedLiveCount = preliminary.filter(p => p.fights > 0).length;

  // Precompute blended powerMults so FUN_POWER_GAP can inspect p25/p75
  const allPowerMults = preliminary.map(p => p.rawBlended / minRawBlended);
  const p25Mult = quantile(allPowerMults, 0.25);
  const p75Mult = quantile(allPowerMults, 0.75);

  // Sort descending by unrounded rawBlended (guaranteeing monotone powerMult, addedMult,
  // and rawBlendedIndex after 4-decimal rounding), then unrounded rawSim, then id.
  preliminary.sort(
    (a, b) => b.rawBlended - a.rawBlended || b.rawSim - a.rawSim || a.it.id.localeCompare(b.it.id)
  );

  const entries: PowerRankEntry[] = preliminary.map((p, idx) => {
    const powerMult = p.rawBlended / minRawBlended;
    const simMult = p.rawSim / minRawSim;
    const addedMult =
      minRawBlended >= ADDED_MULT_MIN_FLOOR ? Math.log(p.rawBlended) / Math.log(minRawBlended) : null;
    const simAddedMult =
      minRawSim >= ADDED_MULT_MIN_FLOOR ? Math.log(p.rawSim) / Math.log(minRawSim) : null;

    const hasLive = !!(p.sig && p.sig.fights > 0 && Number.isFinite(p.sig.liveLogLift) && minRawLive !== null);
    const liveMult = hasLive ? Math.exp(p.liveLogLift) / minRawLive! : null;

    let ciLow: number | null = null;
    let ciHigh: number | null = null;
    if (p.liveWeight > 0 && p.effectiveN > 0) {
      const se =
        p.sig &&
        p.sig.liveLogLiftSE !== null &&
        Number.isFinite(p.sig.liveLogLiftSE) &&
        p.sig.liveLogLiftSE > 0
          ? p.sig.liveLogLiftSE
          : 1 / Math.sqrt(Math.max(1, p.effectiveN));
      const postSE = p.liveWeight * se;
      ciLow = roundN(powerMult * Math.exp(-1.96 * postSE), 4);
      ciHigh = roundN(powerMult * Math.exp(1.96 * postSE), 4);
    }

    // Divergence alerts (require >= 2 observed peer items + non-zero directional live lift,
    // and never emit BOT_BLIND_SLEEPER on 0%-KO timeout runs where liveLogLift === 0!)
    const alerts: DivergenceAlert[] = [];
    const simLogRel = Math.log(p.rawSim / gmSim);
    const effectiveKoRate = p.sig?.koRate ?? p.sig?.winRate ?? null;
    if (
      p.sig &&
      observedLiveCount >= 2 &&
      p.effectiveN >= divThresholds.minEffectiveN &&
      Number.isFinite(p.sig.liveLogLift)
    ) {
      const residualGap = p.liveLogLift - simLogRel;
      if (
        residualGap >= divThresholds.logResidualGap &&
        p.liveLogLift > 0.02 &&
        (effectiveKoRate === null || effectiveKoRate > 0)
      ) {
        const pctAhead = Math.round((Math.exp(residualGap) - 1) * 100);
        alerts.push({
          kind: 'BOT_BLIND_SLEEPER',
          category,
          itemId: p.it.id,
          itemName: p.it.name,
          severity: 'warn',
          detail: `Live players outperform simulation by +${pctAhead}% vs peers (n=${p.fights}, n_eff=${p.effectiveN.toFixed(1)}, sim=${simMult.toFixed(2)}×, live=${liveMult?.toFixed(2) ?? '—'}×)`,
        });
      } else if (residualGap <= -divThresholds.logResidualGap && p.liveLogLift < -0.02) {
        const pctBehind = Math.round((1 - Math.exp(residualGap)) * 100);
        alerts.push({
          kind: 'BOT_FAVORED_TRAP',
          category,
          itemId: p.it.id,
          itemName: p.it.name,
          severity: 'warn',
          detail: `Live players underperform simulation by -${pctBehind}% vs peers (n=${p.fights}, n_eff=${p.effectiveN.toFixed(1)}, sim=${simMult.toFixed(2)}×, live=${liveMult?.toFixed(2) ?? '—'}×)`,
        });
      }
    }

    if (
      p.sig &&
      p.sig.funCount >= divThresholds.minFunCount &&
      p.sig.funRate !== null &&
      Number.isFinite(p.sig.funRate)
    ) {
      if (powerMult >= p75Mult && p.sig.funRate <= divThresholds.lowFunRate) {
        alerts.push({
          kind: 'FUN_POWER_GAP',
          category,
          itemId: p.it.id,
          itemName: p.it.name,
          severity: 'info',
          detail: `High power (${powerMult.toFixed(2)}×) but low fun rating (${Math.round(p.sig.funRate * 100)}% 👍 across ${p.sig.funCount} ratings)`,
        });
      } else if (powerMult <= p25Mult && p.sig.funRate >= divThresholds.highFunRate) {
        alerts.push({
          kind: 'FUN_POWER_GAP',
          category,
          itemId: p.it.id,
          itemName: p.it.name,
          severity: 'info',
          detail: `Crowd pleaser (${Math.round(p.sig.funRate * 100)}% 👍 across ${p.sig.funCount} ratings) despite low power (${powerMult.toFixed(2)}×)`,
        });
      }
    }

    // Bot-vs-Human Gauntlet Delta (HUMAN_DROUGHT_GAP)
    if (p.it.hasGauntlet && gmGauntletAvg && gmGauntletHuman) {
      const gAvg = clampPos(p.it.lensRaw.gauntlet ?? 1);
      const gHum = clampPos(p.it.lensRaw.gauntletHuman ?? 1);
      const humanShiftLog = Math.log(gHum / gmGauntletHuman) - Math.log(gAvg / gmGauntletAvg);
      if (humanShiftLog >= droughtGapThreshold) {
        const pct = Math.round((Math.exp(humanShiftLog) - 1) * 100);
        alerts.push({
          kind: 'HUMAN_DROUGHT_GAP',
          category,
          itemId: p.it.id,
          itemName: p.it.name,
          severity: 'info',
          detail: `Rises +${pct}% vs peers under calibrated human Lognormal droughts & cognitive load (gauntlet=${p.subLenses.gauntlet?.toFixed(2) ?? '—'}× → human=${p.subLenses.gauntletHuman?.toFixed(2) ?? '—'}×)`,
        });
      } else if (humanShiftLog <= -droughtGapThreshold) {
        const pct = Math.round((1 - Math.exp(humanShiftLog)) * 100);
        alerts.push({
          kind: 'HUMAN_DROUGHT_GAP',
          category,
          itemId: p.it.id,
          itemName: p.it.name,
          severity: 'info',
          detail: `Drops -${pct}% vs peers under calibrated human Lognormal droughts & cognitive load (gauntlet=${p.subLenses.gauntlet?.toFixed(2) ?? '—'}× → human=${p.subLenses.gauntletHuman?.toFixed(2) ?? '—'}×)`,
        });
      }
    }

    return {
      rank: idx + 1,
      id: p.it.id,
      name: p.it.name,
      category,
      powerMult: roundN(powerMult, 4),
      addedMult: addedMult !== null ? roundN(addedMult, 4) : null,
      simMult: roundN(simMult, 4),
      simAddedMult: simAddedMult !== null ? roundN(simAddedMult, 4) : null,
      liveMult: liveMult !== null ? roundN(liveMult, 4) : null,
      ciLow,
      ciHigh,
      liveWeight: roundN(p.liveWeight, 4),
      rawSimIndex: roundN(p.rawSim, 4),
      rawBlendedIndex: roundN(p.rawBlended, 4),
      subLenses: p.subLenses,
      credibility: p.sig?.credibility ?? 'sim_only',
      validSince: p.validSince,
      fights: p.fights,
      effectiveN: roundN(p.effectiveN, 2),
      uniquePlayers: p.sig?.uniquePlayers ?? 0,
      winRate: p.sig?.koRate ?? p.sig?.winRate ?? null,
      ...(p.sig?.koRate !== undefined ? { koRate: p.sig.koRate } : {}),
      ...(p.sig?.clearRate !== undefined ? { clearRate: p.sig.clearRate } : {}),
      ...(p.sig?.timeoutRate !== undefined ? { timeoutRate: p.sig.timeoutRate } : {}),
      adjustedWinDelta: p.sig?.adjustedKoDelta ?? p.sig?.adjustedWinDelta ?? null,
      pickRate: p.sig?.pickRate ?? null,
      funRate: p.sig?.funRate ?? null,
      funCount: p.sig?.funCount ?? 0,
      alerts,
      meta: p.it.meta,
    };
  });

  const weakest = entries[entries.length - 1];
  const strongest = entries[0];
  const mults = entries.map(e => e.powerMult);
  const rawBlendedVals = preliminary.map(p => p.rawBlended);

  return {
    category,
    lens,
    count: entries.length,
    weakestId: weakest?.id ?? '',
    weakestName: weakest?.name ?? '',
    strongestId: strongest?.id ?? '',
    strongestName: strongest?.name ?? '',
    minRawSim: roundN(minRawSim, 4),
    maxRawSim: roundN(maxRawSim, 4),
    minRawBlended: roundN(minRawBlended, 4),
    maxRawBlended: roundN(maxRawBlended, 4),
    rawMinIndex: roundN(minRawBlended, 4),
    rawMedianIndex: roundN(quantile(rawBlendedVals, 0.5), 4),
    rawP90Index: roundN(quantile(rawBlendedVals, 0.9), 4),
    rawMaxIndex: roundN(maxRawBlended, 4),
    medianMult: roundN(quantile(mults, 0.5), 4),
    p90Mult: roundN(quantile(mults, 0.9), 4),
    maxMult: strongest?.powerMult ?? 1,
    maxAddedMult: strongest?.addedMult ?? null,
    liveObservedCount: entries.filter(e => e.fights > 0).length,
    entries,
  };
};

// ─── Category Builders ───────────────────────────────────────────────────────

const ACTIVE_ARMORY_SET: ReadonlySet<string> = new Set(ALL_ARMORY_WEAPON_IDS);
const ACTIVE_EVO_SET: ReadonlySet<string> = new Set(WEAPON_EVOLUTIONS.map(e => e.id));

const buildWeaponItems = (
  snapshot: Snapshot,
  analytics: FullBalanceAtlasData,
  gauntlet?: GauntletReport | null
): RawCategoryItem[] => {
  const weapons: readonly WeaponExtendedRow[] = analytics.weaponsSuite.weapons.filter(w =>
    ACTIVE_ARMORY_SET.has(w.id)
  );
  const shapById = new Map(analytics.coveringSuite.weaponShapley.map(s => [s.id, s.shapleyMult]));
  const gauntletById = new Map((gauntlet?.weapons ?? []).map(w => [w.id, w]));

  const pre = weapons.map(w => {
    const snapEarly = snapshot[`weapon:${w.id}:early`];
    const snapCamp = snapshot[`weapon:${w.id}:campaign`];
    const snapLate = snapshot[`weapon:${w.id}:late`];
    const snapInB = snapshot[`weapon:${w.id}:inBuild`];

    const inBuildBlend =
      snapInB !== undefined
        ? Math.pow(clampPos(snapInB), 0.65) * Math.pow(clampPos(w.inBuildLift), 0.35)
        : clampPos(w.inBuildLift);
    const lateAvgVal = clampPos(snapLate ?? w.lateAvg);
    const soloLate3Tier = Math.cbrt(clampPos(w.lateNovice) * lateAvgVal * clampPos(w.lateExpert));
    const pressVal = clampPos(w.pressureAvg);
    const campVal = clampPos(snapCamp ?? w.earlyAvg);
    const shapVal = clampPos(shapById.get(w.id) ?? 1);

    return {
      w,
      snapEarly: snapEarly ?? w.earlyAvg,
      snapCamp: campVal,
      snapLate: lateAvgVal,
      inBuildBlend,
      soloLate3Tier,
      pressVal,
      shapVal,
    };
  });

  const nonPartner = pre.filter(p => !p.w.partner);
  const gmInB = geoMean(pre.map(p => p.inBuildBlend));
  const gmLate = geoMean(nonPartner.map(p => p.soloLate3Tier));
  const gmPress = geoMean(nonPartner.map(p => p.pressVal));
  const gmCamp = geoMean(nonPartner.map(p => p.snapCamp));

  return pre.map(p => {
    const ratio = p.inBuildBlend / gmInB;
    const effLate = p.w.partner ? gmLate * ratio : p.soloLate3Tier;
    const effPress = p.w.partner ? gmPress * ratio : p.pressVal;
    const effCamp = p.w.partner ? gmCamp * ratio : p.snapCamp;

    const composite =
      Math.pow(p.inBuildBlend, WEAPON_COMPOSITE_WEIGHTS.inBuild) *
      Math.pow(effLate, WEAPON_COMPOSITE_WEIGHTS.soloLate3Tier) *
      Math.pow(effPress, WEAPON_COMPOSITE_WEIGHTS.pressure) *
      Math.pow(effCamp, WEAPON_COMPOSITE_WEIGHTS.campaign) *
      Math.pow(p.shapVal, WEAPON_COMPOSITE_WEIGHTS.shapley);

    const gRow = gauntletById.get(p.w.id);

    return {
      id: p.w.id,
      name: p.w.name,
      category: 'weapons',
      hasGauntlet: !!gRow,
      lensRaw: {
        composite,
        inBuild: p.inBuildBlend,
        // Floor solo RNG noise at 1.00 so pure utility weapons never push partner-only weapons above 1.00×.
        solo: Math.max(1, p.soloLate3Tier),
        pressure: p.pressVal,
        shapley: p.shapVal,
        gauntlet: gRow ? clampPos(gRow.avgBotLift) : composite,
        gauntletHuman: gRow ? clampPos(gRow.humanBotLift) : composite,
        gauntletSpire: gRow ? clampPos(gRow.spireLift) : composite,
      },
      meta: {
        kind: 'weapons',
        role: p.w.role,
        roleLabel: roleLabel(p.w.role),
        partner: p.w.partner,
        inBuildLift: roundN(p.inBuildBlend, 3),
        soloEarly: roundN(p.snapEarly, 3),
        soloCampaign: roundN(p.snapCamp, 3),
        soloMid: roundN(p.w.midAvg, 3),
        soloLateNovice: roundN(p.w.lateNovice, 3),
        soloLateAvg: roundN(p.snapLate, 3),
        soloLateExpert: roundN(p.w.lateExpert, 3),
        soloLate3Tier: roundN(p.soloLate3Tier, 3),
        pressureAvg: roundN(p.pressVal, 3),
        pressureNovice: roundN(p.w.pressureNovice, 3),
        pressureSurvivalGain: roundN(p.w.pressureSurvivalGain, 3),
        shapleyMult: roundN(p.shapVal, 3),
        endDpmMultiple: roundN(
          p.w.endDpmMultiple ?? (p.w as unknown as { powerEndMultiple?: number }).powerEndMultiple ?? 1,
          2
        ),
        baseDamageShare: roundN(p.w.baseDamageShare ?? 1, 3),
      },
    };
  });
};

const computeWeaponRoleRollups = (entries: readonly PowerRankEntry[]): RoleRollup[] => {
  const byRole = new Map<WeaponRole, PowerRankEntry[]>();
  for (const e of entries) {
    if (e.meta.kind !== 'weapons') continue;
    const list = byRole.get(e.meta.role) ?? [];
    list.push(e);
    byRole.set(e.meta.role, list);
  }
  const rollups: RoleRollup[] = [];
  for (const roleDef of WEAPON_ROLES) {
    const list = byRole.get(roleDef.id);
    if (!list || !list.length) continue;
    const sorted = [...list].sort((a, b) => b.powerMult - a.powerMult);
    const mults = sorted.map(e => e.powerMult);
    rollups.push({
      role: roleDef.id,
      label: roleDef.label,
      count: sorted.length,
      avgMult: roundN(geoMean(mults), 3),
      medianMult: roundN(quantile(mults, 0.5), 3),
      minMult: sorted[sorted.length - 1].powerMult,
      maxMult: sorted[0].powerMult,
      topId: sorted[0].id,
      topName: sorted[0].name,
      topMult: sorted[0].powerMult,
    });
  }
  return rollups.sort((a, b) => b.avgMult - a.avgMult);
};

const buildEvolutionItems = (
  snapshot: Snapshot,
  analytics: FullBalanceAtlasData,
  gauntlet?: GauntletReport | null
): {
  items: RawCategoryItem[];
  medianChassisLift: number;
  schema: 'per_weapon_192' | 'legacy_recipes';
  snapshotEvoMatches: number;
  gauntletEvoMatches: number;
} => {
  const gauntletById = new Map((gauntlet?.evolutions ?? []).map(e => [e.id, e]));
  const gauntletBySlug = new Map<string, GauntletReport['evolutions'][number]>();
  for (const e of gauntlet?.evolutions ?? []) {
    const slug = evolutionShortSlug(e.id);
    if (slug && !gauntletBySlug.has(slug)) gauntletBySlug.set(slug, e);
  }

  // Primary path: 192 per-weapon timed evolutions (`analytics.pairSuite.evolutions`).
  // Gracefully tolerates legacy pre-redesign `analytics.pairSuite.recipes` snapshots until atlas is regenerated.
  type LegacyRecipeRow = {
    id: string;
    name?: string;
    pair: [string, string];
    ratio: number;
    ruleLift: number;
    starts?: number;
    ruleFirings?: number;
  };
  const legacyPairSuite = analytics.pairSuite as FullBalanceAtlasData['pairSuite'] & {
    recipes?: LegacyRecipeRow[];
  };
  const evoRows = (analytics.pairSuite.evolutions ?? []).filter(e => ACTIVE_EVO_SET.has(e.id));
  const schema: 'per_weapon_192' | 'legacy_recipes' = evoRows.length > 0 ? 'per_weapon_192' : 'legacy_recipes';

  interface NormalizedEvoInput {
    id: string;
    name: string;
    weaponId: string;
    variantIndex: 0 | 1 | 2;
    conditionType: string;
    withinWeaponRank?: 1 | 2 | 3;
    ratio: number;
    ruleLift: number;
    weaponOutputLift: number;
    triggersPerFight: number;
    ruleFirings: number;
  }

  const normalized: NormalizedEvoInput[] =
    evoRows.length > 0
      ? evoRows.map(e => ({
          id: e.id,
          name: e.name || e.id,
          weaponId: e.weaponId,
          variantIndex: (e.variantIndex === 0 || e.variantIndex === 1 || e.variantIndex === 2 ? e.variantIndex : 0),
          conditionType: e.conditionType,
          withinWeaponRank: e.withinWeaponRank,
          ratio: e.ratio,
          ruleLift: e.ruleLift,
          weaponOutputLift: e.weaponOutputLift ?? Math.max(0.1, (analytics.pairSuite.soloLifts?.[e.weaponId] ?? 1) * e.ratio),
          triggersPerFight: e.triggersPerFight ?? 0,
          ruleFirings: e.ruleFirings ?? 0,
        }))
      : (legacyPairSuite.recipes ?? []).map((r, idx) => ({
          id: r.id,
          name: r.name || r.id,
          weaponId: r.pair[0] ?? 'unknown',
          variantIndex: (idx % 3) as 0 | 1 | 2,
          conditionType: 'legacy',
          ratio: r.ratio,
          ruleLift: r.ruleLift,
          weaponOutputLift: Math.max(0.1, (analytics.pairSuite.soloLifts?.[r.pair[0]] ?? 1) * r.ratio),
          triggersPerFight: r.starts ?? 0,
          ruleFirings: r.ruleFirings ?? 0,
        }));

  let snapshotEvoMatches = 0;
  const chassisRatios: number[] = [];
  for (const e of normalized) {
    const sEvo = snapshot[`evo:${e.id}`];
    if (sEvo !== undefined) snapshotEvoMatches += 1;
    const tot = sEvo ?? snapshot[`recipe:${e.id}`] ?? e.ratio;
    const rule = snapshot[`evo:${e.id}:ruleLift`] ?? snapshot[`recipe:${e.id}:ruleLift`] ?? e.ruleLift;
    if (tot > 0 && rule > 0) chassisRatios.push(tot / rule);
  }
  const medianChassisLift = chassisRatios.length ? quantile(chassisRatios, 0.5) : 1.15;

  const prelim = normalized.map(e => {
    const sTot = snapshot[`evo:${e.id}`] ?? snapshot[`recipe:${e.id}`];
    const sRule = snapshot[`evo:${e.id}:ruleLift`] ?? snapshot[`recipe:${e.id}:ruleLift`];
    const ruleBlend =
      sRule !== undefined
        ? Math.pow(clampPos(sRule), 0.7) * Math.pow(clampPos(e.ruleLift), 0.3)
        : clampPos(e.ruleLift);
    const ratioVal = e.ratio > 0 ? clampPos(e.ratio) : 1;
    const cleanTotal =
      sTot !== undefined
        ? Math.pow(clampPos(sTot), 0.7) * Math.pow(ratioVal, 0.3)
        : ratioVal;
    const weaponOutputLift = clampPos(e.weaponOutputLift);

    const composite =
      Math.pow(cleanTotal, EVOLUTION_COMPOSITE_WEIGHTS.cleanTotal) *
      Math.pow(ruleBlend, EVOLUTION_COMPOSITE_WEIGHTS.ruleLift);
    const buildAround =
      Math.pow(cleanTotal, EVOLUTION_BUILD_AROUND_WEIGHTS.cleanTotal) *
      Math.pow(ruleBlend, EVOLUTION_BUILD_AROUND_WEIGHTS.ruleLift) *
      Math.pow(weaponOutputLift, EVOLUTION_BUILD_AROUND_WEIGHTS.weaponOutput);

    return {
      e,
      rawTotalLift: sTot ?? e.ratio,
      cleanTotal,
      ruleBlend,
      weaponOutputLift,
      composite,
      buildAround,
    };
  });

  // Compute within-weapon rank (1..3) per weapon across Evo A / B / C
  const computedWithinRank = new Map<string, 1 | 2 | 3>();
  const byWeapon = new Map<string, typeof prelim>();
  for (const p of prelim) {
    const list = byWeapon.get(p.e.weaponId) ?? [];
    list.push(p);
    byWeapon.set(p.e.weaponId, list);
  }
  for (const list of byWeapon.values()) {
    const sorted = [...list].sort((a, b) => b.composite - a.composite || a.e.variantIndex - b.e.variantIndex);
    sorted.forEach((p, idx) => {
      computedWithinRank.set(p.e.id, Math.min(3, idx + 1) as 1 | 2 | 3);
    });
  }

  const minBuildAround = prelim.length ? Math.min(...prelim.map(p => p.buildAround)) : 1;

  let gauntletEvoMatches = 0;
  const items: RawCategoryItem[] = prelim.map(p => {
    const slug = evolutionShortSlug(p.e.id);
    const gRow = gauntletById.get(p.e.id) ?? (slug ? gauntletById.get(slug) ?? gauntletBySlug.get(slug) : undefined);
    if (gRow) gauntletEvoMatches += 1;
    const withinWeaponRank = p.e.withinWeaponRank ?? computedWithinRank.get(p.e.id) ?? 1;
    return {
      id: p.e.id,
      name: p.e.name,
      category: 'evolutions',
      hasGauntlet: !!gRow,
      lensRaw: {
        composite: p.composite,
        buildAround: p.buildAround,
        ruleLift: p.ruleBlend,
        weaponOutput: p.weaponOutputLift,
        gauntlet: gRow ? clampPos(gRow.avgBotLift) : p.composite,
        gauntletHuman: gRow ? clampPos(gRow.humanBotLift) : p.composite,
        gauntletSpire: gRow ? clampPos(gRow.spireLift) : p.composite,
      },
      meta: {
        kind: 'evolutions',
        weaponId: p.e.weaponId,
        variantIndex: p.e.variantIndex,
        conditionType: p.e.conditionType,
        triggersPerFight: roundN(p.e.triggersPerFight, 2),
        withinWeaponRank,
        rawTotalLift: roundN(p.rawTotalLift, 3),
        cleanTotalLift: roundN(p.cleanTotal, 3),
        ruleLift: roundN(p.ruleBlend, 3),
        weaponOutputLift: roundN(p.weaponOutputLift, 3),
        ruleFiringsPerFight: roundN(p.e.ruleFirings, 1),
        buildAroundMult: roundN(p.buildAround / minBuildAround, 4),
      },
    };
  });

  return {
    items,
    medianChassisLift: roundN(medianChassisLift, 4),
    schema,
    snapshotEvoMatches,
    gauntletEvoMatches,
  };
};

const buildFighterItems = (
  analytics: FullBalanceAtlasData,
  gauntlet?: GauntletReport | null
): RawCategoryItem[] => {
  const shapByFighter = new Map(
    analytics.coveringSuite.fighterShapley.map(s => [normalizeFighterName(s.id), s.shapleyMult])
  );
  const gauntletByFighter = new Map(
    (gauntlet?.fighters ?? []).map(f => [normalizeFighterName(f.id), f])
  );
  const cellsByFighter = new Map<CharacterName, typeof analytics.fighterSuite.cells>();
  for (const cell of analytics.fighterSuite.cells) {
    const fighter = normalizeFighterName(cell.fighter) as CharacterName;
    const list = cellsByFighter.get(fighter) ?? [];
    list.push(cell);
    cellsByFighter.set(fighter, list);
  }

  return analytics.fighterSuite.curves.map(c => {
    const fighter = normalizeFighterName(c.fighter) as CharacterName;
    const shap = clampPos(shapByFighter.get(fighter) ?? 1);
    const cells = cellsByFighter.get(fighter) ?? [];
    const withWeapons90 = cells.length ? geoMean(cells.map(x => Math.max(0.1, x.totalLift))) : 1;
    const p160 = clampPos(c.pressure160Stars);
    const p160Surv = clampPos(p160 * (0.65 + 0.35 * Math.min(1, Math.max(0, c.pressureSurvival160))));
    const d160 = clampPos(c.dummy160Stars);

    const composite =
      Math.pow(shap, FIGHTER_COMPOSITE_WEIGHTS.shapley) *
      Math.pow(withWeapons90, FIGHTER_COMPOSITE_WEIGHTS.withWeapons90) *
      Math.pow(p160Surv, FIGHTER_COMPOSITE_WEIGHTS.pressure160Surv) *
      Math.pow(d160, FIGHTER_COMPOSITE_WEIGHTS.dummy160);

    const topWeaponSynergies = [...cells]
      .sort((a, b) => b.affinity - a.affinity)
      .slice(0, 3)
      .map(x => ({
        weaponId: x.weaponId,
        affinity: roundN(x.affinity, 2),
        totalLift: roundN(x.totalLift, 2),
      }));

    const gRow = gauntletByFighter.get(fighter);

    return {
      id: fighter,
      name: fighter,
      category: 'fighters',
      hasGauntlet: !!gRow,
      lensRaw: {
        composite,
        fullBuild: shap,
        pressure160: p160,
        dummy160: d160,
        withWeapons90,
        gauntlet: gRow ? clampPos(gRow.avgBotScore) : composite,
        gauntletHuman: gRow ? clampPos(gRow.humanBotScore) : composite,
        gauntletSpire: gRow ? clampPos(gRow.spireScore) : composite,
      },
      meta: {
        kind: 'fighters',
        passives: c.passives,
        blurb: c.blurb,
        dummy0Stars: roundN(c.dummy0Stars, 3),
        dummy60Stars: roundN(c.dummy60Stars, 3),
        dummy160Stars: roundN(c.dummy160Stars, 3),
        pressure0Stars: roundN(c.pressure0Stars, 3),
        pressure60Stars: roundN(c.pressure60Stars, 3),
        pressure160Stars: roundN(c.pressure160Stars, 3),
        pressureSurvival160: roundN(c.pressureSurvival160, 3),
        withWeapons90Mean: roundN(withWeapons90, 3),
        shapleyMult: roundN(shap, 3),
        topWeaponSynergies,
      },
    };
  });
};

const minValidVersionCache = new Map<string, string>();
const cachedMinValidVersion = (cat: PowerCategory, itemId: string | undefined, mode: FightModeFilter): string => {
  const key = `${cat}|${itemId ?? ''}|${mode}`;
  let hit = minValidVersionCache.get(key);
  if (hit === undefined) {
    hit = getMinValidVersion(cat, itemId, mode);
    minValidVersionCache.set(key, hit);
  }
  return hit;
};

// ─── Main Public Entry Point ─────────────────────────────────────────────────

export const computePowerRankings = (input: PowerRankInput): PowerRankReport => {
  const soloTester = input.soloTester ?? input.posthog?.soloTester ?? false;
  const priorK = input.priorK ?? (soloTester ? SOLO_TESTER_PRIOR_K : EMPIRICAL_BAYES_PRIOR_K);
  const rawMode = input.mode ?? input.posthog?.mode;
  const mode: FightModeFilter = rawMode && rawMode !== 'all' ? rawMode : 'adventure';
  const ledger = input.posthog?.audit ?? input.posthog?.ledger ?? null;
  const gauntlet = input.gauntlet ?? null;
  const hasGauntletData = !!(
    gauntlet &&
    (gauntlet.weapons.length > 0 || gauntlet.evolutions.length > 0 || gauntlet.fighters.length > 0)
  );
  const eraContext: EraContext = input.eraContext ?? {
    currentEraId: CURRENT_BALANCE_ERA.id,
    currentEraMinVersion: CURRENT_BALANCE_ERA.minVersion,
    appVersion: BALANCE_ERA_MANIFEST.currentAppVersion,
    getMinValidVersion: (cat, itemId, m) => cachedMinValidVersion(cat, itemId, (m as FightModeFilter | undefined) ?? mode),
  };

  const weaponItems = buildWeaponItems(input.snapshot, input.analytics, gauntlet);
  const {
    items: evoItems,
    medianChassisLift,
    schema: evoSchema,
    snapshotEvoMatches,
    gauntletEvoMatches,
  } = buildEvolutionItems(input.snapshot, input.analytics, gauntlet);
  const fighterItems = buildFighterItems(input.analytics, gauntlet);

  const wLens = normalizeLens('weapons', input.lenses?.weapons);
  const eLens = normalizeLens('evolutions', input.lenses?.evolutions);
  const fLens = normalizeLens('fighters', input.lenses?.fighters);

  const weapons = buildCategoryRanking(
    'weapons',
    wLens,
    weaponItems,
    extractSignalsMap(input.posthog, 'weapons'),
    priorK,
    mode,
    soloTester,
    eraContext
  );
  weapons.roleRollups = computeWeaponRoleRollups(weapons.entries);

  const evolutions = buildCategoryRanking(
    'evolutions',
    eLens,
    evoItems,
    extractSignalsMap(input.posthog, 'evolutions'),
    priorK,
    mode,
    soloTester,
    eraContext
  );
  const fighters = buildCategoryRanking(
    'fighters',
    fLens,
    fighterItems,
    extractSignalsMap(input.posthog, 'fighters'),
    priorK,
    mode,
    soloTester,
    eraContext
  );

  const categories: Record<PowerCategory, CategoryRanking> = { weapons, evolutions, fighters };
  const hasLiveData =
    weapons.liveObservedCount +
      evolutions.liveObservedCount +
      fighters.liveObservedCount >
    0;

  // Global & per-item divergence alerts
  const alerts: DivergenceAlert[] = [];
  if (ledger && ledger.droppedByVersion > 0 && ledger.kept === 0) {
    alerts.push({
      kind: 'STALE_DATA',
      category: 'global',
      severity: 'warn',
      detail: `All ${ledger.droppedByVersion} PostHog fights were excluded by balance-era minVersion ${ledger.activeMinVersion} (era ${ledger.currentEraId}); rankings fell back to simulation priors.`,
    });
  }
  if (
    eraContext.currentEraMinVersion &&
    (!input.analytics.version || compareSemver(input.analytics.version, eraContext.currentEraMinVersion) < 0)
  ) {
    alerts.push({
      kind: 'STALE_DATA',
      category: 'global',
      severity: 'warn',
      detail: `balance-analytics.json is stamped ${input.analytics.version ? `v${input.analytics.version}` : 'missing/unversioned'} (generated ${input.analytics.generatedAt}) while current era ${eraContext.currentEraId} starts at v${eraContext.currentEraMinVersion}. Re-run \`npm run balance:atlas\` to refresh simulation priors.`,
    });
  }
  if (evoSchema === 'legacy_recipes') {
    alerts.push({
      kind: 'STALE_DATA',
      category: 'evolutions',
      severity: 'warn',
      detail: `balance-analytics.json uses the legacy pair-recipe schema (${evoItems.length} recipes) instead of the 192 per-weapon evolutions (\`pairSuite.evolutions\`). Re-run \`npm run balance:atlas\`.`,
    });
  } else {
    const snapshotHasLegacyRecipes = Object.keys(input.snapshot).some(k => k.startsWith('recipe:'));
    if (snapshotEvoMatches === 0 && snapshotHasLegacyRecipes) {
      alerts.push({
        kind: 'STALE_DATA',
        category: 'evolutions',
        severity: 'warn',
        detail: `balance-snapshot.json contains legacy \`recipe:*\` keys with 0 matching \`evo:*\` keys for the 192-evolution schema. Re-run \`npm run balance:report\`.`,
      });
    }
    if (gauntlet && gauntlet.evolutions.length > 0 && gauntletEvoMatches === 0) {
      alerts.push({
        kind: 'STALE_DATA',
        category: 'evolutions',
        severity: 'warn',
        detail: `balance-gauntlet.json (${gauntlet.evolutions.length} evolution rows) has 0 matching IDs for the 192-evolution schema. Re-run \`npm run balance:gauntlet -- --write\`.`,
      });
    }
  }

  // Absolute power floor & median collapse guardrails (so dead 1.00× items never hide behind a <1.00× anchor!)
  const meanCenteredLenses = new Set(['shapley', 'fullBuild']);
  for (const cat of ['weapons', 'evolutions', 'fighters'] as const) {
    const cr = categories[cat];
    if (meanCenteredLenses.has(cr.lens)) continue;
    if (cr.rawMinIndex < ABSOLUTE_COLLAPSE_THRESHOLDS.minRawFloor) {
      alerts.push({
        kind: 'ABSOLUTE_COLLAPSE',
        category: cat,
        itemId: cr.weakestId,
        itemName: cr.weakestName,
        severity: 'warn',
        detail: `Weakest ${cat.slice(0, -1)} (${cr.weakestName}) dropped to raw ×${cr.rawMinIndex.toFixed(2)} (< ${ABSOLUTE_COLLAPSE_THRESHOLDS.minRawFloor.toFixed(2)}× — actively hurts output and inflates 1.00×-anchored peers; raw median ×${cr.rawMedianIndex.toFixed(2)}).`,
      });
    }
    if (cat === 'evolutions' && cr.rawMedianIndex < ABSOLUTE_COLLAPSE_THRESHOLDS.evolutionMedianFloor) {
      alerts.push({
        kind: 'ABSOLUTE_COLLAPSE',
        category: 'evolutions',
        severity: 'warn',
        detail: `Median evolution raw lift collapsed to ×${cr.rawMedianIndex.toFixed(2)} (< ${ABSOLUTE_COLLAPSE_THRESHOLDS.evolutionMedianFloor.toFixed(2)}× floor; raw floor ×${cr.rawMinIndex.toFixed(2)}, anchored median ${cr.medianMult.toFixed(2)}×).`,
      });
    }
    if (cat === 'weapons' && cr.rawMedianIndex < ABSOLUTE_COLLAPSE_THRESHOLDS.weaponMedianFloor) {
      alerts.push({
        kind: 'ABSOLUTE_COLLAPSE',
        category: 'weapons',
        severity: 'warn',
        detail: `Median weapon raw lift collapsed to ×${cr.rawMedianIndex.toFixed(2)} (< ${ABSOLUTE_COLLAPSE_THRESHOLDS.weaponMedianFloor.toFixed(2)}× floor; raw floor ×${cr.rawMinIndex.toFixed(2)}, anchored median ${cr.medianMult.toFixed(2)}×).`,
      });
    }
  }

  for (const cat of Object.values(categories)) {
    for (const entry of cat.entries) {
      for (const a of entry.alerts) alerts.push(a);
    }
  }

  const normalizeMover = (m: GauntletMover): GauntletMover =>
    m.category === 'fighters'
      ? { ...m, id: normalizeFighterName(m.id), name: normalizeFighterName(m.name) }
      : m;
  const normalizedGauntletMovers =
    hasGauntletData && gauntlet?.movers
      ? {
          topHumanRisers: (gauntlet.movers.topHumanRisers ?? []).map(normalizeMover),
          topHumanFallers: (gauntlet.movers.topHumanFallers ?? []).map(normalizeMover),
        }
      : null;

  return {
    generatedAt: new Date().toISOString(),
    simAnalyticsVersion: input.analytics.version,
    simAnalyticsGeneratedAt: input.analytics.generatedAt,
    appVersion: eraContext.appVersion ?? null,
    mode,
    hasLiveData,
    hasGauntletData,
    soloTester,
    currentEraId: ledger?.currentEraId ?? eraContext.currentEraId ?? null,
    currentEraMinVersion: ledger?.activeMinVersion ?? eraContext.currentEraMinVersion ?? null,
    medianChassisLift,
    priorK,
    auditLedger: ledger,
    gauntletMovers: normalizedGauntletMovers,
    alerts,
    categories,
  };
};

// ─── Query & Comparison Helpers ──────────────────────────────────────────────

const normQuery = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

export const findItemInReport = (
  report: PowerRankReport,
  query: string,
  category?: PowerCategory
): PowerRankEntry | undefined => {
  const mappedQuery = normalizeFighterName(query);
  const qRaw = mappedQuery.trim().toLowerCase();
  const qClean = qRaw.replace(/^(?:evo|recipe|weapon):/, '');
  const qNorm = normQuery(mappedQuery);
  const qCleanNorm = normQuery(qClean);
  if (!qClean && !qCleanNorm) return undefined;

  const pools: CategoryRanking[] = category ? [report.categories[category]] : Object.values(report.categories);

  // 1. Exact ID or display-name match (supports full 192-evo ID like `field-stone:fertile-expanse` and `Fertile Expanse`)
  for (const pool of pools) {
    const exact = pool.entries.find(
      e =>
        e.id.toLowerCase() === qRaw ||
        e.name.toLowerCase() === qRaw ||
        (qClean !== qRaw && e.id.toLowerCase() === qClean)
    );
    if (exact) return exact;
  }

  // 2. Exact short-slug match for per-weapon evolutions (e.g. `fertile-expanse` -> `field-stone:fertile-expanse`)
  for (const pool of pools) {
    const bySlug = pool.entries.find(e => {
      const slug = evolutionShortSlug(e.id);
      return slug !== null && slug.toLowerCase() === qClean;
    });
    if (bySlug) return bySlug;
  }

  // 3. Normalized ID, short-slug, or display-name match (diacritic- & punctuation-insensitive)
  for (const pool of pools) {
    const normalized = pool.entries.find(e => {
      const slug = evolutionShortSlug(e.id);
      return (
        normQuery(e.id) === qNorm ||
        normQuery(e.id) === qCleanNorm ||
        normQuery(e.name) === qNorm ||
        normQuery(e.name) === qCleanNorm ||
        (slug !== null && (normQuery(slug) === qNorm || normQuery(slug) === qCleanNorm))
      );
    });
    if (normalized) return normalized;
  }

  // 4. Partial substring match across normalized ID, short slug, and display name
  if (qCleanNorm.length > 0) {
    for (const pool of pools) {
      const partial = pool.entries.find(e => {
        const slug = evolutionShortSlug(e.id);
        return (
          normQuery(e.id).includes(qCleanNorm) ||
          normQuery(e.name).includes(qCleanNorm) ||
          (slug !== null && normQuery(slug).includes(qCleanNorm))
        );
      });
      if (partial) return partial;
    }
  }

  return undefined;
};

export const compareItems = (
  report: PowerRankReport,
  queryA: string,
  queryB: string
): ComparisonResult | null => {
  const a = findItemInReport(report, queryA);
  if (!a) return null;
  const b = findItemInReport(report, queryB, a.category);
  if (!b) return null;
  const subLensRatios: Record<string, number> = {};
  for (const k of Object.keys(a.subLenses)) {
    const va = a.subLenses[k];
    const vb = b.subLenses[k];
    if (va > 0 && vb > 0) subLensRatios[k] = roundN(va / vb, 3);
  }
  return {
    category: a.category,
    a,
    b,
    ratioAOverB: roundN(a.powerMult / Math.max(1e-6, b.powerMult), 3),
    rankDelta: b.rank - a.rank,
    subLensRatios,
  };
};

// ─── Renderers (Markdown & Compact CLI) ──────────────────────────────────────

const fx = (n: number | null | undefined): string => (n !== null && n !== undefined && Number.isFinite(n) ? `${n.toFixed(2)}×` : '—');
const fpct = (n: number | null | undefined): string =>
  n !== null && n !== undefined && Number.isFinite(n) ? `${Math.round(n * 100)}%` : '—';

export interface RenderMarkdownOptions {
  categories?: readonly PowerCategory[];
  top?: number;
  bottom?: number;
  role?: WeaponRole;
  includeAllEvolutions?: boolean;
  includeMethodology?: boolean;
}

const renderLiveColumns = (e: PowerRankEntry): string[] => {
  const ci = e.ciLow !== null && e.ciHigh !== null ? `${e.ciLow.toFixed(2)}–${e.ciHigh.toFixed(2)}×` : '—';
  const tags = e.alerts.map(a => a.kind).join(', ') || '—';
  return [
    fx(e.simMult),
    fx(e.liveMult),
    ci,
    `${e.fights} (${e.credibility})`,
    e.funCount > 0 ? `${fpct(e.funRate)} (${e.funCount})` : '—',
    tags,
  ];
};

const sliceEntries = (
  entries: readonly PowerRankEntry[],
  top?: number,
  bottom?: number
): { shown: PowerRankEntry[]; truncated: boolean } => {
  if (!top && !bottom) return { shown: [...entries], truncated: false };
  const t = top ?? 0;
  const b = bottom ?? 0;
  if (t + b >= entries.length) return { shown: [...entries], truncated: false };
  const head = t > 0 ? entries.slice(0, t) : [];
  const tail = b > 0 ? entries.slice(-b) : [];
  return { shown: [...head, ...tail], truncated: true };
};

export const renderPowerRankMarkdown = (
  report: PowerRankReport,
  opts: RenderMarkdownOptions = {}
): string => {
  const out: string[] = [];
  const row = (cells: (string | number)[]) => out.push(`| ${cells.join(' | ')} |`);
  const cats: readonly PowerCategory[] = opts.categories ?? ['weapons', 'evolutions', 'fighters'];
  const includeAllEvos = opts.includeAllEvolutions ?? true;
  const includeMethodology = opts.includeMethodology ?? true;

  out.push('# TrioEvo Power Rankings (`1.00×` Weakest-Anchored)', '');
  if (report.soloTester) {
    out.push(
      `> **[SOLO-TESTER]** Low-sample single-tester blending active (\`priorK = ${report.priorK}\`, \`minBlendFights = ${SOLO_TESTER_MIN_BLEND_FIGHTS}\`, uniform fight weights, low-N lift guard \`±0.50\` for \`n < 10\`, player-count-free credibility & alerts at \`fights >= ${SOLO_TESTER_DIVERGENCE_THRESHOLDS.minEffectiveN}\` / \`funCount >= ${SOLO_TESTER_DIVERGENCE_THRESHOLDS.minFunCount}\`).`,
      ''
    );
  }
  out.push(
    `Generated by \`npm run balance:power\` (see [balance-system.md](./balance-system.md) & [analytics.md](./analytics.md)). Every item in a category is expressed as a multiplier over the **weakest item in that category (\`1.00×\`)**.`,
    ''
  );
  const simVersionLabel = report.simAnalyticsVersion ? `sim v${report.simAnalyticsVersion}` : 'sim unversioned';
  const versionSummary =
    report.appVersion && report.appVersion !== report.simAnalyticsVersion
      ? `v${report.appVersion} / ${simVersionLabel}`
      : report.appVersion
        ? `v${report.appVersion}`
        : simVersionLabel;
  out.push(
    `- **App / Sim Data:** ${versionSummary} (atlas generated \`${report.simAnalyticsGeneratedAt}\`) | **Mode:** \`${report.mode}\`${report.hasGauntletData ? ' | **Enemy Gauntlet:** loaded (`gauntlet`, `gauntletHuman`, `gauntletSpire` lenses)' : ''}`
  );
  out.push(
    `- **Balance Era:** \`${report.currentEraId ?? 'unknown'}\` (PostHog valid-from \`>= v${report.currentEraMinVersion ?? 'n/a'}\`) | **Telemetry Mode:** ${
      report.hasLiveData
        ? `**Blended (Simulation Prior + PostHog Empirical Bayes${report.soloTester ? ', Solo-Tester' : ''})**`
        : '**Simulation-Only** *(no era-valid PostHog telemetry loaded; pass `--live` or `--posthog <file>` to blend)*'
    }`
  );
  if (report.auditLedger) {
    const l = report.auditLedger;
    const e2eNote = l.droppedByE2eBot ? `, ${l.droppedByE2eBot} e2e-bot` : '';
    out.push(
      `- **PostHog Filter Audit:** ${l.kept} kept / ${l.totalRaw} raw (dropped: ${l.droppedByVersion} stale-era, ${l.droppedByEnv} dev-env${e2eNote}, ${l.droppedByMode} other-mode, ${l.droppedByPractice} practice, ${l.droppedByBug} bug-tagged, ${l.droppedByShort} short, ${l.droppedByCoached} coached; ${l.deduped} deduped, ${l.ratedFolds} \`fight_rated\` folds)`
    );
  }
  out.push('');

  // Executive Summary
  out.push('## Executive Summary', '');
  row(['Category', 'Items', 'Active Lens', 'Weakest (`1.00×`)', 'Raw Floor', 'Median', 'Raw Median', 'P90', 'Strongest', 'Added-Power Span']);
  row(['---', '---', '---', '---', '---', '---', '---', '---', '---', '---']);
  for (const c of cats) {
    const cr = report.categories[c];
    row([
      `**${c[0].toUpperCase() + c.slice(1)}**`,
      cr.count,
      `\`${cr.lens}\``,
      `${cr.weakestName} (\`1.00×\`)`,
      `×${cr.rawMinIndex.toFixed(2)}`,
      fx(cr.medianMult),
      `×${cr.rawMedianIndex.toFixed(2)}`,
      fx(cr.p90Mult),
      `${cr.strongestName} (**${fx(cr.maxMult)}**)`,
      cr.maxAddedMult !== null ? `1.00× – ${fx(cr.maxAddedMult)}` : '—',
    ]);
  }
  out.push('');

  // Divergence & Freshness Alerts (scoped to requested categories + global alerts)
  const catSet = new Set<string>(cats);
  const itemAlerts = report.alerts.filter(
    a => a.kind !== 'STALE_DATA' && a.kind !== 'HUMAN_DROUGHT_GAP' && (a.category === 'global' || catSet.has(a.category))
  );
  const staleAlerts = report.alerts.filter(a => a.kind === 'STALE_DATA');
  if (itemAlerts.length || staleAlerts.length) {
    out.push('## Diagnostics & Divergence Alerts', '');
    for (const a of [...staleAlerts, ...itemAlerts]) {
      const tag = a.itemName ? `\`${a.kind}\` **${a.itemName}** (${a.category})` : `\`${a.kind}\``;
      out.push(`- ${tag}: ${a.detail}`);
    }
    out.push('');
  }

  // Bot-vs-Human Gauntlet Delta Highlights (when docs/balance-gauntlet.json is loaded)
  if (report.hasGauntletData) {
    const droughtAlerts = report.alerts.filter(
      a => a.kind === 'HUMAN_DROUGHT_GAP' && catSet.has(a.category)
    );
    const gauntletCats: readonly PowerCategory[] = cats;
    const highlightRows: {
      cat: PowerCategory;
      name: string;
      id: string;
      avg: number;
      hum: number;
      ratio: number;
    }[] = [];
    for (const c of gauntletCats) {
      const entries = report.categories[c].entries;
      const gmAvg = geoMean(entries.map(e => clampPos(e.subLenses.gauntlet ?? 1)));
      const gmHum = geoMean(entries.map(e => clampPos(e.subLenses.gauntletHuman ?? 1)));
      const scored = entries.map(e => {
        const avg = e.subLenses.gauntlet ?? 1;
        const hum = e.subLenses.gauntletHuman ?? 1;
        return {
          cat: c,
          name: e.name,
          id: e.id,
          avg,
          hum,
          ratio: (hum / gmHum) / Math.max(1e-4, avg / gmAvg),
        };
      });
      const riseMin = c === 'evolutions' ? 1.3 : c === 'fighters' ? 1.07 : 1.08;
      const fallMax = c === 'evolutions' ? 0.72 : c === 'fighters' ? 0.93 : 0.92;
      const risers = [...scored].filter(x => x.ratio >= riseMin).sort((a, b) => b.ratio - a.ratio).slice(0, 3);
      const fallers = [...scored].filter(x => x.ratio <= fallMax).sort((a, b) => a.ratio - b.ratio).slice(0, 3);
      highlightRows.push(...risers, ...fallers);
    }
    if (highlightRows.length > 0) {
      out.push(
        `## Bot-vs-Human Gauntlet Delta Highlights (\`HUMAN_DROUGHT_GAP\`: ${droughtAlerts.length} flagged)`,
        '',
        'Items whose relative standing shifts most between Uniform `BOTS.average` and PostHog-calibrated Lognormal + cognitive-load `calibrated_human` across the 6-tier real-enemy gauntlet:',
        ''
      );
      row(['Direction', 'Category', 'Item', 'Gauntlet Avg (`1.00×`)', 'Gauntlet Human (`1.00×`)', 'Human/Avg Peer Shift']);
      row(['---', '---', '---', '---', '---', '---']);
      for (const h of highlightRows) {
        row([
          h.ratio >= 1 ? '↑ Human Riser' : '↓ Bot-Favored',
          h.cat,
          `**${h.name}** (\`${h.id}\`)`,
          fx(h.avg),
          `**${fx(h.hum)}**`,
          `${h.ratio >= 1 ? '+' : ''}${Math.round((h.ratio - 1) * 100)}% (${h.ratio.toFixed(2)}×)`,
        ]);
      }
      out.push('');
    }
  }

  // ── WEAPONS ───────────────────────────────────────────────────────────────
  if (cats.includes('weapons')) {
    const cr = report.categories.weapons;
    const filtered = opts.role
      ? cr.entries.filter(e => e.meta.kind === 'weapons' && e.meta.role === opts.role)
      : cr.entries;
    const { shown } = sliceEntries(filtered, opts.top, opts.bottom);

    out.push(`## Weapons (${filtered.length}${opts.role ? ` in role \`${opts.role}\`` : ''} · Lens: \`${cr.lens}\` · raw floor ×${cr.rawMinIndex.toFixed(2)}, raw median ×${cr.rawMedianIndex.toFixed(2)})`, '');
    out.push(
      `Composite index \`W8\` = \`inBuild^0.55 · soloLate3T^0.15 · pressure^0.15 · campaign^0.05 · shapley^0.10\` (partner-safe for \`understudy\` & \`encore-mask\`). Weakest = **${cr.weakestName} (\`1.00×\`)**, Strongest = **${cr.strongestName} (${fx(cr.maxMult)})**.`,
      ''
    );

    if (cr.roleRollups && !opts.role) {
      out.push('### Role Averages', '');
      row(['Role', 'Weapons', 'Geom Mean', 'Median', 'Range', 'Top Weapon']);
      row(['---', '---', '---', '---', '---', '---']);
      for (const rr of cr.roleRollups) {
        row([rr.label, rr.count, `**${fx(rr.avgMult)}**`, fx(rr.medianMult), `${fx(rr.minMult)} – ${fx(rr.maxMult)}`, `${rr.topName} (${fx(rr.topMult)})`]);
      }
      out.push('');
    }

    const gauntletHeaders = report.hasGauntletData ? ['Gauntlet (Hum)'] : [];
    const liveHeaders = report.hasLiveData ? ['Sim', 'Live', '95% CI', 'Fights (Tier)', 'Fun 👍', 'Flags'] : [];
    row(['#', 'Weapon', 'Role', 'Power', 'Added', 'In-Build', 'Solo 3T', 'Pressure', 'Shapley', ...gauntletHeaders, ...liveHeaders]);
    row(['---', '---', '---', '---', '---', '---', '---', '---', '---', ...gauntletHeaders.map(() => '---'), ...liveHeaders.map(() => '---')]);
    for (const e of shown) {
      const m = e.meta as WeaponEntryMeta;
      row([
        e.rank,
        `${e.name}${m.partner ? ' *' : ''}`,
        m.role,
        `**${fx(e.powerMult)}**`,
        fx(e.addedMult),
        `${fx(e.subLenses.inBuild)} (${m.inBuildLift.toFixed(2)})`,
        m.partner ? 'partner' : `${fx(e.subLenses.solo)} (${m.soloLate3Tier.toFixed(2)})`,
        m.partner ? 'partner' : `${fx(e.subLenses.pressure)} (${m.pressureAvg.toFixed(2)})`,
        `${fx(e.subLenses.shapley)} (${m.shapleyMult.toFixed(2)})`,
        ...(report.hasGauntletData ? [fx(e.subLenses.gauntletHuman)] : []),
        ...(report.hasLiveData ? renderLiveColumns(e) : []),
      ]);
    }
    out.push('', '*\\* Partner-only weapons (`understudy`, `encore-mask`) cannot trigger alone; composite imputes solo/pressure/campaign neutrally from their in-build rank.*', '');
  }

  // ── EVOLUTIONS ────────────────────────────────────────────────────────────
  if (cats.includes('evolutions')) {
    const cr = report.categories.evolutions;
    const slotLabels = ['A', 'B', 'C'] as const;
    out.push(`## Evolutions (${cr.count} · Lens: \`${cr.lens}\` · raw floor ×${cr.rawMinIndex.toFixed(2)}, raw median ×${cr.rawMedianIndex.toFixed(2)})`, '');
    out.push(
      `Default lens \`composite\` (\`E7\`) measures **Pure Evolution Upgrade Power** = \`cleanTotal^0.55 · ruleLift^0.45\` across all 64 Armory weapons × 3 timed evolutions (median chassis lift \`×${report.medianChassisLift.toFixed(3)}\`). **Build-Around (\`E8\`)** adds 25% weight on total evolved-weapon combat output (\`weaponOutputLift\`).`,
      ''
    );

    const gauntletHeaders = report.hasGauntletData ? ['Gauntlet (Hum)'] : [];
    const liveHeaders = report.hasLiveData ? ['Sim', 'Live', '95% CI', 'Fights (Tier)', 'Fun 👍', 'Flags'] : [];
    const renderEvoTable = (rows: readonly PowerRankEntry[]) => {
      row(['#', 'Evolution', 'Weapon (Slot)', 'Trigger', 'In-Wep', 'Power', 'Added', 'Build-Around (E8)', 'Clean Lift', 'Rule Lift', 'Trigs', ...gauntletHeaders, ...liveHeaders]);
      row(['---', '---', '---', '---', '---', '---', '---', '---', '---', '---', '---', ...gauntletHeaders.map(() => '---'), ...liveHeaders.map(() => '---')]);
      for (const e of rows) {
        const m = e.meta as EvolutionEntryMeta;
        row([
          e.rank,
          e.name,
          `\`${m.weaponId}\` (${slotLabels[m.variantIndex]})`,
          m.conditionType,
          `#${m.withinWeaponRank}/3`,
          `**${fx(e.powerMult)}**`,
          fx(e.addedMult),
          fx(m.buildAroundMult),
          `×${m.cleanTotalLift.toFixed(2)}`,
          `×${m.ruleLift.toFixed(2)}`,
          m.triggersPerFight.toFixed(1),
          ...(report.hasGauntletData ? [fx(e.subLenses.gauntletHuman)] : []),
          ...(report.hasLiveData ? renderLiveColumns(e) : []),
        ]);
      }
    };

    if (opts.top || opts.bottom) {
      const { shown } = sliceEntries(cr.entries, opts.top, opts.bottom);
      renderEvoTable(shown);
      out.push('');
    } else {
      out.push('### Top 25 Evolutions (Pure Evolution Power)', '');
      renderEvoTable(cr.entries.slice(0, 25));
      out.push('', '### Top 10 Build-Around Evolutions (`E8`: Evolution Lift + Carrier Weapon Output)', '');
      const topBuildAround = [...cr.entries]
        .sort((a, b) => (b.meta as EvolutionEntryMeta).buildAroundMult - (a.meta as EvolutionEntryMeta).buildAroundMult)
        .slice(0, 10);
      row(['E8 #', 'Evolution', 'Weapon (Slot)', 'Build-Around (E8)', 'Pure Evo (E7)', 'Wep Output', 'Rule Lift']);
      row(['---', '---', '---', '---', '---', '---', '---']);
      topBuildAround.forEach((e, idx) => {
        const m = e.meta as EvolutionEntryMeta;
        row([
          idx + 1,
          e.name,
          `\`${m.weaponId}\` (${slotLabels[m.variantIndex]})`,
          `**${fx(m.buildAroundMult)}**`,
          fx(e.powerMult),
          `×${m.weaponOutputLift.toFixed(2)}`,
          `×${m.ruleLift.toFixed(2)}`,
        ]);
      });

      out.push('', '### Bottom 15 Evolutions', '');
      renderEvoTable(cr.entries.slice(-15));
      out.push('');

      if (includeAllEvos) {
        out.push(`<details><summary>Complete All ${cr.count} Evolutions Ranked (1.00× – ${fx(cr.maxMult)})</summary>`, '');
        renderEvoTable(cr.entries);
        out.push('', '</details>', '');
      }
    }
    out.push('*Each Armory weapon carries 3 unlockable timed evolutions (Slot A Core Engine, Slot B Synergy Bridge, Slot C Apex Overdrive); `In-Wep` ranks its 3 variants `#1/3` to `#3/3`.*', '');
  }

  // ── FIGHTERS ──────────────────────────────────────────────────────────────
  if (cats.includes('fighters')) {
    const cr = report.categories.fighters;
    const { shown } = sliceEntries(cr.entries, opts.top, opts.bottom);
    out.push(`## Fighters (${cr.count} · Lens: \`${cr.lens}\` · raw floor ×${cr.rawMinIndex.toFixed(2)}, raw median ×${cr.rawMedianIndex.toFixed(2)})`, '');
    out.push(
      `Composite index \`F7\` = \`fullBuildShapley^0.30 · withWeapons90^0.25 · (pressure160 · (0.65 + 0.35·surv))^0.25 · dummy160^0.20\`. Weakest = **${cr.weakestName} (\`1.00×\`)**, Strongest = **${cr.strongestName} (${fx(cr.maxMult)})**.`,
      ''
    );

    const gauntletHeaders = report.hasGauntletData ? ['Gauntlet (Hum)', 'Gauntlet (Avg)'] : [];
    const liveHeaders = report.hasLiveData ? ['Sim', 'Live', '95% CI', 'Fights (Tier)', 'Fun 👍', 'Flags'] : [];
    row(['#', 'Fighter', 'Power', 'Added', 'Full-Build Shapley', '90★ + Weapon', '160★ Pressure', '160★ Dummy', 'Surv (160★)', 'Top Weapon Synergies', ...gauntletHeaders, ...liveHeaders]);
    row(['---', '---', '---', '---', '---', '---', '---', '---', '---', '---', ...gauntletHeaders.map(() => '---'), ...liveHeaders.map(() => '---')]);
    for (const e of shown) {
      const m = e.meta as FighterEntryMeta;
      const syns = m.topWeaponSynergies.map(s => `\`${s.weaponId}\` (${s.affinity.toFixed(2)}×)`).join(', ');
      row([
        e.rank,
        `**${e.name}**`,
        `**${fx(e.powerMult)}**`,
        fx(e.addedMult),
        `${fx(e.subLenses.fullBuild)} (${m.shapleyMult.toFixed(3)})`,
        `${fx(e.subLenses.withWeapons90)} (×${m.withWeapons90Mean.toFixed(2)})`,
        `${fx(e.subLenses.pressure160)} (×${m.pressure160Stars.toFixed(2)})`,
        `${fx(e.subLenses.dummy160)} (×${m.dummy160Stars.toFixed(2)})`,
        fpct(m.pressureSurvival160),
        syns || '—',
        ...(report.hasGauntletData ? [fx(e.subLenses.gauntletHuman), fx(e.subLenses.gauntlet)] : []),
        ...(report.hasLiveData ? renderLiveColumns(e) : []),
      ]);
    }
    out.push(
      '',
      '> **Fighter simulation nuances & data gaps to keep in mind:**',
      '> - **Full-build compression:** Inside a maxed 5-weapon + Synergy-Graph build (`fullBuild` lens), weapons & Synergy hooks carry most endgame output, compressing fighters into a tighter spread than unarmed benches.',
      '> - **90★ vs 160★ capstone jump:** `fighterSuite.cells` evaluates with-weapon performance at 90★ (below the World 4 `SEALED_AT` capstone gate), whereas `dummy160`, `pressure160`, and `fullBuild` include sealed capstones.',
      '> - **Speed-vs-survival tradeoffs:** Fast combo fighters can lead unarmed Pressure damage on 3-trait boards while paying a survival penalty or dipping on slower 5-trait boards.',
      '> - **Current fighter sim gaps:** `balance-snapshot.json` does not yet track fighters, and `fighterSuite.curves` runs average-bot only (unarmed). Live PostHog data with Simpson-adjusted win/DPM deltas & real-enemy `gauntletHuman` rankings are essential alongside dummy lenses.',
      ''
    );
  }

  if (includeMethodology) {
    out.push(
      '## Methodology Appendix',
      '',
      '1. **Why Positive-Anchored Geometric Composites (`P_i / P_min`):** Every component is a strictly positive damage multiplier ratio (`> 0`). A weighted geometric mean preserves multiplicative symmetry, guarantees zero division-by-zero or negative singularities, and resists Monte Carlo noise in the weakest item.',
      '2. **Primary (`Power`) vs Secondary (`Added`):** `Power = P_i / P_min` answers *"how many times more total combat output does a fight/build get with X vs the weakest item?"*. `Added = ln(P_i) / ln(P_min)` (shown whenever `P_min >= 1.05`) has identical rank order and answers *"how many times more bonus power above bare baseline does X add?"*.',
      `3. **PostHog Empirical Bayes Blending:** Live fight events are filtered by \`src/analytics/balanceEras.json\` + \`src/analytics/posthogRules.ts\` (numeric semver \`>= minValidVersion\`, \`env='prod'\`, mode isolation, no practice/bug/short/coached runs, \`fight_id\` dedup, player-weight cap, leave-one-out Simpson's-paradox level stratification, L2 Ridge co-occurrence debiasing). Live log-lift residuals shrink toward the simulation prior with \`w_live = effectiveN / (effectiveN + ${report.priorK})\`: \`P_blend = P_sim × exp(w_live × liveLogLift)\`, then re-anchored to \`1.00×\`.`,
      `4. **Multi-Difficulty Enemy Gauntlet Lenses:** When \`docs/balance-gauntlet.json\` is loaded (\`npm run balance:gauntlet -- --write\`), Weapons, Evolutions, and Fighters expose \`--lens gauntlet\` (Uniform \`BOTS.average\`), \`--lens gauntletHuman\` (PostHog-calibrated Lognormal + cognitive-load \`calibrated_human\`), and \`--lens gauntletSpire\` (Starfall Summit Act 2/3 A0 & A18 bosses), flagging significant Bot-vs-Human shifts as \`HUMAN_DROUGHT_GAP\`.`,
      '5. **Re-running on demand:** `npm run balance:power` (sim-only), `npm run balance:power -- --live --solo-tester --era all` (auto-reads `.env.local` for solo-tester PostHog blending), `npm run balance:power -- --lens gauntletHuman --top 15`, `npm run balance:power -- --compare blast-powder,chrono-shard`.',
      ''
    );
  }

  return out.join('\n');
};

export const renderPowerRankCompact = (
  report: PowerRankReport,
  opts: { categories?: readonly PowerCategory[]; top?: number; bottom?: number; role?: WeaponRole } = {}
): string => {
  const cats = opts.categories ?? (['weapons', 'evolutions', 'fighters'] as const);
  const topN = opts.top ?? 10;
  const botN = opts.bottom ?? 5;
  const lines: string[] = [];
  const soloBanner = report.soloTester ? '[SOLO-TESTER] ' : '';
  lines.push(
    `${soloBanner}TrioEvo Power Rankings (era=${report.currentEraId ?? 'n/a'}, minVer=${report.currentEraMinVersion ?? 'n/a'}, simVer=${report.simAnalyticsVersion || 'n/a'}, live=${report.hasLiveData ? 'blended' : 'sim-only'}, k=${report.priorK}${report.hasGauntletData ? ', gauntlet=on' : ''})`
  );
  for (const a of report.alerts.filter(x => x.kind === 'STALE_DATA' || x.kind === 'ABSOLUTE_COLLAPSE')) {
    lines.push(`WARN [${a.kind}] ${a.detail}`);
  }
  for (const c of cats) {
    const cr = report.categories[c];
    const pool =
      c === 'weapons' && opts.role
        ? cr.entries.filter(e => e.meta.kind === 'weapons' && e.meta.role === opts.role)
        : cr.entries;
    const idWidth = c === 'evolutions' ? 36 : 24;
    lines.push(
      `\n[${c.toUpperCase()} | lens=${cr.lens} | n=${pool.length} | span 1.00x .. ${cr.maxMult.toFixed(2)}x | raw floor ×${cr.rawMinIndex.toFixed(2)} med ×${cr.rawMedianIndex.toFixed(2)}]`
    );
    const head = pool.slice(0, Math.min(topN, pool.length));
    for (const e of head) {
      const add = e.addedMult !== null ? ` (added ${e.addedMult.toFixed(2)}x)` : '';
      const live = e.fights > 0 ? ` | live ${fx(e.liveMult)} n=${e.fights}` : '';
      lines.push(`  #${String(e.rank).padStart(3)} ${e.id.padEnd(idWidth)} ${e.powerMult.toFixed(2)}x${add}${live}`);
    }
    if (pool.length > topN && botN > 0) {
      lines.push('  ...');
      for (const e of pool.slice(-Math.min(botN, pool.length - topN))) {
        const add = e.addedMult !== null ? ` (added ${e.addedMult.toFixed(2)}x)` : '';
        const live = e.fights > 0 ? ` | live ${fx(e.liveMult)} n=${e.fights}` : '';
        lines.push(`  #${String(e.rank).padStart(3)} ${e.id.padEnd(idWidth)} ${e.powerMult.toFixed(2)}x${add}${live}`);
      }
    }
  }
  return lines.join('\n') + '\n';
};
