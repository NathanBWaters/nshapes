/**
 * Summit Peak PostHog Human-Frequency Bot Calibrator (`src/lab/balance/botCalibrator.ts`).
 *
 * Pillar 1 of Master Plan v3 §9:
 *  - Grounds headless simulation pacing, droughts, mistakes, Hint usage, and habit hit-rates
 *    in empirical PostHog prod telemetry (Project 738615: 912 prod fights / 9,437 human Sets).
 *  - Pure TypeScript (zero RN / fs dependencies) so CLI analyzers, Jest tests, and fuzz suites
 *    share the exact same deterministic Lognormal human behavioral model.
 */
import type { CharacterName } from '@/types';
import { HERO } from '../heroRules';

export type LabCalibrationProfileId =
  | 'calibrated_human'
  | 'focused_expert'
  | 'veteran_expert'
  | 'slow_accurate'
  | 'fast_sloppy'
  | 'zero_reroll_casual'
  | 'blind_soup';

export interface PostHogTraitTruth {
  readonly traits: 2 | 3 | 4;
  readonly medianFindMs: number;
  readonly p95DroughtMs: number;
  readonly accuracy: number;
  readonly mistakeRate: number;
  readonly hintsPerSet: number;
  readonly fastSetRate: number;
}

export interface PostHogHabitTruth {
  readonly naturalRate: number;
  readonly huntedRate: number;
  readonly relativeToAllUnique3T: number;
}

/**
 * Empirical PostHog Ground Truth (`Project 738615`, 912 prod fights / 9,437 human Sets).
 * Reference: `trioevo_master_plan_v3.md` §1.1 & §9.2, `v3-adventure-balance-and-bugs.md` §4.
 */
export const POSTHOG_HUMAN_GROUND_TRUTH = {
  source: 'PostHog Project 738615 (912 prod fights / 9,437 human Sets)',
  findTimeSigma: 0.73,
  maxDroughtMult: 5.0,
  minPaceMult: 0.32,
  boardCrowdExponent: 0.35,
  byTraits: {
    2: {
      traits: 2,
      medianFindMs: 4188,
      p95DroughtMs: 8125,
      accuracy: 0.954,
      mistakeRate: 0.046,
      hintsPerSet: 0.008,
      fastSetRate: 0.712,
    },
    3: {
      traits: 3,
      medianFindMs: 5500,
      p95DroughtMs: 15875,
      accuracy: 0.919,
      mistakeRate: 0.081,
      hintsPerSet: 0.039,
      fastSetRate: 0.42,
    },
    4: {
      traits: 4,
      medianFindMs: 8438,
      p95DroughtMs: 24500,
      accuracy: 0.871,
      mistakeRate: 0.129,
      hintsPerSet: 0.123,
      fastSetRate: 0.178,
    },
  } as Readonly<Record<2 | 3 | 4, PostHogTraitTruth>>,
  nathanBigBrain15Card4TMedianMs: 10250,
  habits: {
    wait4s: { naturalRate: 0.5, huntedRate: 0.806, relativeToAllUnique3T: 4.1 },
    fast5s: { naturalRate: 0.58, huntedRate: 0.514, relativeToAllUnique3T: 4.7 },
    rainbow: { naturalRate: 0.347, huntedRate: 0.726, relativeToAllUnique3T: 2.5 },
    allUnique3T: { naturalRate: 0.122, huntedRate: 0.45, relativeToAllUnique3T: 1.0 },
    allUnique4T: { naturalRate: 0.155, huntedRate: 0.45, relativeToAllUnique3T: 1.27 },
    allBolts: { naturalRate: 0.095, huntedRate: 0.36, relativeToAllUnique3T: 0.78 },
  } as Readonly<Record<string, PostHogHabitTruth>>,
} as const;

export interface LabHumanCalibrationProfile {
  readonly id: LabCalibrationProfileId;
  readonly label: string;
  /** Median human search times (ms) on a 12-card clean board with 1..5 active traits. */
  readonly baseMedianMs: Readonly<Record<1 | 2 | 3 | 4 | 5, number>>;
  /** Lognormal σ controlling realistic drought tails (`0.73` empirically in PostHog). */
  readonly findTimeSigma: number;
  /** Hard clamp on worst-case single-Set drought multiple (`5.0×` median). */
  readonly maxDroughtMult: number;
  /** Hard floor on fastest snap-find multiple (`0.32×` median). */
  readonly minPaceMult: number;
  /** Global player speed scale (`1.0` = PostHog median, `<1` = veteran, `>1` = casual). */
  readonly paceScale: number;
  /** Board crowding penalty exponent: `(boardSize / 12) ^ boardCrowdExponent`. */
  readonly boardCrowdExponent: number;
  /** Per-Set mistake probability scaled by active trait count (`2T / 3T / 4T`). */
  readonly mistakeRateByTraits: Readonly<Record<2 | 3 | 4, number>>;
  /** Drought duration (ms) where a player reaches for a Hint if available. */
  readonly droughtHintThresholdMs: number;
  /** Probability of using a Hint when stuck past `droughtHintThresholdMs` on 2T/3T. */
  readonly hintEagerness: number;
  /** Probability of burning a Hint proactively on 4T boards (high for BlindSoup, near-0 for skilled!). */
  readonly fourTraitHintTendency: number;
  /** Whether this player knows to respect Sloth's 4s wait window & Fox's fast blitz cadence. */
  readonly honorsHeroCadence: boolean;
}

export const LAB_CALIBRATED_PROFILES: Readonly<
  Record<LabCalibrationProfileId, LabHumanCalibrationProfile>
> = {
  calibrated_human: {
    id: 'calibrated_human',
    label: 'PostHog Calibrated Human (912-Fight Median)',
    baseMedianMs: { 1: 2200, 2: 4188, 3: 5500, 4: 8438, 5: 12200 },
    findTimeSigma: POSTHOG_HUMAN_GROUND_TRUTH.findTimeSigma,
    maxDroughtMult: POSTHOG_HUMAN_GROUND_TRUTH.maxDroughtMult,
    minPaceMult: POSTHOG_HUMAN_GROUND_TRUTH.minPaceMult,
    paceScale: 1.0,
    boardCrowdExponent: POSTHOG_HUMAN_GROUND_TRUTH.boardCrowdExponent,
    mistakeRateByTraits: { 2: 0.046, 3: 0.081, 4: 0.129 },
    droughtHintThresholdMs: 14500,
    hintEagerness: 0.24,
    fourTraitHintTendency: 0.08,
    honorsHeroCadence: true,
  },
  focused_expert: {
    id: 'focused_expert',
    label: 'Focused Strategist (Paths A/B/C Baseline)',
    baseMedianMs: { 1: 2100, 2: 3950, 3: 5250, 4: 8050, 5: 11600 },
    findTimeSigma: 0.68,
    maxDroughtMult: 4.5,
    minPaceMult: 0.34,
    paceScale: 0.96,
    boardCrowdExponent: POSTHOG_HUMAN_GROUND_TRUTH.boardCrowdExponent,
    mistakeRateByTraits: { 2: 0.035, 3: 0.06, 4: 0.095 },
    droughtHintThresholdMs: 17500,
    hintEagerness: 0.16,
    fourTraitHintTendency: 0.02,
    honorsHeroCadence: true,
  },
  veteran_expert: {
    id: 'veteran_expert',
    label: 'Veteran Expert (Nathan PostHog Pace · ~1% Mistakes)',
    baseMedianMs: { 1: 1500, 2: 2850, 3: 3750, 4: 5800, 5: 8400 },
    findTimeSigma: 0.54,
    maxDroughtMult: 3.4,
    minPaceMult: 0.4,
    paceScale: 1.0,
    boardCrowdExponent: 0.28,
    mistakeRateByTraits: { 2: 0.008, 3: 0.015, 4: 0.025 },
    droughtHintThresholdMs: 22000,
    hintEagerness: 0.05,
    fourTraitHintTendency: 0.0,
    honorsHeroCadence: true,
  },
  slow_accurate: {
    id: 'slow_accurate',
    label: 'Slow & Careful (Deliberate Casual / Older Player)',
    baseMedianMs: { 1: 2600, 2: 4900, 3: 6450, 4: 9700, 5: 13600 },
    findTimeSigma: 0.68,
    maxDroughtMult: 4.5,
    minPaceMult: 0.42,
    paceScale: 1.0,
    boardCrowdExponent: 0.34,
    mistakeRateByTraits: { 2: 0.02, 3: 0.035, 4: 0.055 },
    droughtHintThresholdMs: 13000,
    hintEagerness: 0.4,
    fourTraitHintTendency: 0.14,
    honorsHeroCadence: true,
  },
  fast_sloppy: {
    id: 'fast_sloppy',
    label: 'Fast & Sloppy (Speed-Clicker · High Mistakes)',
    baseMedianMs: { 1: 1450, 2: 2700, 3: 3600, 4: 5600, 5: 8200 },
    findTimeSigma: 0.65,
    maxDroughtMult: 4.0,
    minPaceMult: 0.32,
    paceScale: 1.0,
    boardCrowdExponent: 0.3,
    mistakeRateByTraits: { 2: 0.14, 3: 0.18, 4: 0.24 },
    droughtHintThresholdMs: 16000,
    hintEagerness: 0.08,
    fourTraitHintTendency: 0.04,
    honorsHeroCadence: false,
  },
  zero_reroll_casual: {
    id: 'zero_reroll_casual',
    label: 'Zero-Reroll Casual Human (Mom-Style)',
    baseMedianMs: { 1: 2300, 2: 4188, 3: 5500, 4: 8438, 5: 12400 },
    findTimeSigma: 0.73,
    maxDroughtMult: 4.8,
    minPaceMult: 0.35,
    paceScale: 1.02,
    boardCrowdExponent: POSTHOG_HUMAN_GROUND_TRUTH.boardCrowdExponent,
    mistakeRateByTraits: { 2: 0.05, 3: 0.085, 4: 0.13 },
    droughtHintThresholdMs: 13500,
    hintEagerness: 0.28,
    fourTraitHintTendency: 0.12,
    honorsHeroCadence: true,
  },
  blind_soup: {
    id: 'blind_soup',
    label: 'Blind sets[0] Soup Control (Unfocused)',
    baseMedianMs: { 1: 2400, 2: 4450, 3: 5950, 4: 9200, 5: 13400 },
    findTimeSigma: 0.76,
    maxDroughtMult: 5.0,
    minPaceMult: 0.36,
    paceScale: 1.06,
    boardCrowdExponent: 0.38,
    mistakeRateByTraits: { 2: 0.075, 3: 0.125, 4: 0.185 },
    droughtHintThresholdMs: 10500,
    hintEagerness: 0.55,
    fourTraitHintTendency: 0.65,
    honorsHeroCadence: false,
  },
} as const;

export const getCalibrationProfile = (
  id: LabCalibrationProfileId = 'calibrated_human'
): LabHumanCalibrationProfile => LAB_CALIBRATED_PROFILES[id] ?? LAB_CALIBRATED_PROFILES.calibrated_human;

/** Deterministic Box-Muller standard normal N(0, 1) draw from injected PRNG. */
export const sampleStandardNormal = (rng: () => number): number => {
  const u1 = Math.max(1e-7, Math.min(1 - 1e-7, rng()));
  const u2 = Math.max(1e-7, Math.min(1 - 1e-7, rng()));
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
};

const clampTraitBucket = (traits: number): 1 | 2 | 3 | 4 | 5 => {
  const t = Math.round(traits);
  if (t <= 1) return 1;
  if (t === 2) return 2;
  if (t === 3) return 3;
  if (t === 4) return 4;
  return 5;
};

const clampPostHogTraitBucket = (traits: number): 2 | 3 | 4 => {
  const t = Math.round(traits);
  if (t <= 2) return 2;
  if (t === 3) return 3;
  return 4;
};

export interface SampleFindTimeOptions {
  profile: LabHumanCalibrationProfile;
  activeTraitCount: number;
  /** True when Clarity Lens is actively easing 1 trait (speeds scanning without losing traitMult!). */
  simplifiedTrait?: boolean;
  boardSize: number;
  fighter: CharacterName;
  weapons: readonly string[];
  wildsOnBoard: number;
  paceMult?: number;
  /** Remaining floor clock ms (prevents Sloth from suiciding by waiting past clock 0). */
  timeLeftMs?: number;
  rng: () => number;
}

/**
 * Samples a realistic PostHog-calibrated Lognormal Set find time (ms):
 *  - Uses `baseMedianMs[effectiveTraits] * (boardSize / 12)^0.35 * exp(sigma * Z)`
 *  - Models board crowding (15–18 cards slow scan; 6–9 cards speed scan)
 *  - Models wilds easing visual scan, Fox fast cadence, Sloth deliberate 4s wait, and selective habit scan overhead
 */
export const sampleLognormalFindTimeMs = (opts: SampleFindTimeOptions): number => {
  const {
    profile,
    activeTraitCount,
    simplifiedTrait = false,
    boardSize,
    fighter,
    weapons,
    wildsOnBoard,
    paceMult = 1.0,
    timeLeftMs,
    rng,
  } = opts;

  const scanTraits = clampTraitBucket(simplifiedTrait ? Math.max(1, activeTraitCount - 1) : activeTraitCount);
  const medianMs = profile.baseMedianMs[scanTraits];

  // Board crowding factor: `(boardSize / 12) ^ 0.35`
  const safeBoard = Math.max(6, Math.min(18, boardSize));
  const boardCrowdMult = Math.pow(safeBoard / 12, profile.boardCrowdExponent);

  // Wildcards on board make Sets slightly quicker to spot (bounded floor 0.78x)
  const wildEaseMult = wildsOnBoard > 0 ? Math.max(0.78, Math.pow(0.92, Math.min(3, wildsOnBoard))) : 1.0;

  // Hero & weapon rhythm/cognitive adjustment
  let heroCogMult = 1.0;
  if (profile.honorsHeroCadence) {
    if (fighter === 'Sly Fox' || weapons.includes('war-drum')) {
      heroCogMult = 0.84;
    } else if (fighter === 'Emperor Penguin' || fighter === 'Chill Capybara' || fighter === 'Ember Tiger') {
      // Slight selective scan cost when specifically hunting Rainbows / Bolts / Orange
      heroCogMult = 1.04;
    } else if (fighter === 'Cairn Turtle' || fighter === 'Corgi') {
      // Anchoring onto slot 4 or Golden Ball actually narrows search space slightly
      heroCogMult = 0.96;
    }
  }

  const z = sampleStandardNormal(rng);
  const lognormalFactor = Math.max(
    profile.minPaceMult,
    Math.min(profile.maxDroughtMult, Math.exp(profile.findTimeSigma * z))
  );

  let findMs = Math.max(
    900,
    Math.round(medianMs * boardCrowdMult * wildEaseMult * heroCogMult * profile.paceScale * paceMult * lognormalFactor)
  );

  // Sleepy Sloth deliberately rests until >= 4.0s to earn x2 damage (unless clock is nearly dry!)
  if (fighter === 'Sleepy Sloth' && profile.honorsHeroCadence) {
    const restTarget = HERO.slothWaitMs + 150;
    if (findMs < restTarget && (timeLeftMs === undefined || timeLeftMs > restTarget + 1500)) {
      findMs = restTarget;
    }
  }

  return findMs;
};

/**
 * Rolls whether a human makes a wrong-tap mistake before completing the Set.
 * Scales naturally with active trait count (`4.6% / 8.1% / 12.9%` baseline) and board crowd.
 */
export const rollHumanMistake = (opts: {
  profile: LabHumanCalibrationProfile;
  activeTraitCount: number;
  simplifiedTrait?: boolean;
  boardSize: number;
  rng: () => number;
}): boolean => {
  const effectiveTraits = clampPostHogTraitBucket(
    opts.simplifiedTrait ? Math.max(2, opts.activeTraitCount - 1) : opts.activeTraitCount
  );
  const baseRate = opts.profile.mistakeRateByTraits[effectiveTraits];
  const crowdAdj = Math.pow(Math.max(6, opts.boardSize) / 12, 0.15);
  const finalRate = Math.max(0, Math.min(0.45, baseRate * crowdAdj));
  return opts.rng() < finalRate;
};

/**
 * Decides whether a human clicks Hint on this Set (triggering v3's 1-tier active-trait step-down!).
 *  - Respects strict Hint scarcity (`hintsLeft > 0`) and Lethal Trap Hint lock (`!lethalTrapArmed`).
 *  - Skilled personas protect 4T ×8 manual credit and only Hint during long droughts / emergencies.
 *  - BlindSoupBot leans on Hints heavily on 4T boards, exposing the `×8 → ×2` step-down!
 */
export const shouldUseHumanHint = (opts: {
  profile: LabHumanCalibrationProfile;
  activeTraitCount: number;
  findMs: number;
  timeLeftMs: number;
  hintsLeft: number;
  hasUrgentBomb: boolean;
  lethalTrapArmed: boolean;
  rng: () => number;
}): boolean => {
  if (opts.hintsLeft <= 0 || opts.lethalTrapArmed) return false;
  if (opts.hasUrgentBomb && opts.findMs >= 9000) return true;

  // Low-clock rescue cue (matches §5.3 calm golden Hint ring at < 25s left)
  if (opts.timeLeftMs <= 22_000 && opts.findMs >= 9000) {
    return opts.rng() < Math.min(0.85, opts.profile.hintEagerness + 0.35);
  }

  // Proactive 4T Hint lean (high for BlindSoupBot, tiny for focused players protecting ×8!)
  if (opts.activeTraitCount >= 4 && opts.profile.fourTraitHintTendency > 0) {
    if (opts.rng() < opts.profile.fourTraitHintTendency) return true;
  }

  // Long drought rescue (>= threshold)
  if (opts.findMs >= opts.profile.droughtHintThresholdMs) {
    return opts.rng() < opts.profile.hintEagerness;
  }

  return false;
};

// ─── Calibration Drift Evaluator & Telemetry Fitter (Pillar 1) ───────────────

export interface CalibrationSampleSummary {
  readonly findTimesByTraits: Readonly<Record<2 | 3 | 4, readonly number[]>>;
  readonly totalSets: number;
  readonly totalMistakes: number;
  readonly totalHintedMatches: number;
  readonly habitRates?: {
    rainbowRate: number;
    allUniqueRate: number;
    allBoltsRate: number;
    fastSetRate: number;
    restedSetRate: number;
  };
}

export interface TraitCalibrationCheck {
  readonly traits: 2 | 3 | 4;
  readonly sampleCount: number;
  readonly targetMedianMs: number;
  readonly observedMedianMs: number;
  readonly driftPct: number;
  readonly withinBudget: boolean;
}

export interface CalibrationDriftReport {
  readonly passed: boolean;
  readonly maxAllowedDriftPct: number;
  readonly maxObservedDriftPct: number;
  readonly traitChecks: readonly TraitCalibrationCheck[];
  readonly observedMistakeRate: number;
  readonly targetMistakeRate: number;
  readonly observedHintRate: number;
  readonly notes: readonly string[];
}

export const computeMedian = (values: readonly number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Evaluates simulated find-time medians and mistake rates against `POSTHOG_HUMAN_GROUND_TRUTH`,
 * flagging `> maxDriftPct` (default `25%`, per Master Plan v3 §9.3 Pillar 1) automatically!
 */
export const evaluateCalibrationDrift = (
  observed: CalibrationSampleSummary,
  maxAllowedDriftPct = 25
): CalibrationDriftReport => {
  const traitChecks: TraitCalibrationCheck[] = [];
  const notes: string[] = [];
  let maxObservedDriftPct = 0;

  for (const traits of [2, 3, 4] as const) {
    const samples = observed.findTimesByTraits[traits] ?? [];
    const truth = POSTHOG_HUMAN_GROUND_TRUTH.byTraits[traits];
    const observedMedianMs = Math.round(computeMedian(samples));
    const driftPct =
      samples.length >= 10 && truth.medianFindMs > 0
        ? Math.round((Math.abs(observedMedianMs - truth.medianFindMs) / truth.medianFindMs) * 1000) / 10
        : 0;
    const withinBudget = samples.length < 10 || driftPct <= maxAllowedDriftPct;
    if (samples.length >= 10) {
      maxObservedDriftPct = Math.max(maxObservedDriftPct, driftPct);
      if (!withinBudget) {
        notes.push(
          `${traits}T median ${observedMedianMs}ms drifted ${driftPct}% from PostHog truth ${truth.medianFindMs}ms (limit ${maxAllowedDriftPct}%).`
        );
      }
    }
    traitChecks.push({
      traits,
      sampleCount: samples.length,
      targetMedianMs: truth.medianFindMs,
      observedMedianMs,
      driftPct,
      withinBudget,
    });
  }

  const observedMistakeRate =
    observed.totalSets > 0
      ? Math.round((observed.totalMistakes / (observed.totalSets + observed.totalMistakes)) * 1000) / 1000
      : 0;
  const targetMistakeRate = 0.081;
  const observedHintRate =
    observed.totalSets > 0
      ? Math.round((observed.totalHintedMatches / observed.totalSets) * 1000) / 1000
      : 0;

  const passed = traitChecks.every(c => c.withinBudget);

  return {
    passed,
    maxAllowedDriftPct,
    maxObservedDriftPct,
    traitChecks,
    observedMistakeRate,
    targetMistakeRate,
    observedHintRate,
    notes,
  };
};

/**
 * Fits a fresh `LabHumanCalibrationProfile` from raw PostHog fight samples (used by `--live` syncs).
 */
export const fitLabBotCalibrationFromTelemetry = (
  samples: readonly { traits: number; findMs: number; mistake?: boolean; hinted?: boolean }[]
): LabHumanCalibrationProfile => {
  const byT: Record<2 | 3 | 4, number[]> = { 2: [], 3: [], 4: [] };
  const mistakesByT: Record<2 | 3 | 4, { m: number; n: number }> = {
    2: { m: 0, n: 0 },
    3: { m: 0, n: 0 },
    4: { m: 0, n: 0 },
  };
  const logRatios: number[] = [];

  for (const s of samples) {
    if (!Number.isFinite(s.findMs) || s.findMs <= 200) continue;
    const bucket = clampPostHogTraitBucket(s.traits);
    byT[bucket].push(s.findMs);
    mistakesByT[bucket].n += 1;
    if (s.mistake) mistakesByT[bucket].m += 1;
  }

  const med2 = byT[2].length >= 10 ? Math.round(computeMedian(byT[2])) : POSTHOG_HUMAN_GROUND_TRUTH.byTraits[2].medianFindMs;
  const med3 = byT[3].length >= 10 ? Math.round(computeMedian(byT[3])) : POSTHOG_HUMAN_GROUND_TRUTH.byTraits[3].medianFindMs;
  const med4 = byT[4].length >= 10 ? Math.round(computeMedian(byT[4])) : POSTHOG_HUMAN_GROUND_TRUTH.byTraits[4].medianFindMs;

  const medians: Record<2 | 3 | 4, number> = { 2: med2, 3: med3, 4: med4 };
  for (const bucket of [2, 3, 4] as const) {
    const med = Math.max(500, medians[bucket]);
    for (const v of byT[bucket]) {
      logRatios.push(Math.log(Math.max(200, v) / med));
    }
  }

  let sigma: number = POSTHOG_HUMAN_GROUND_TRUTH.findTimeSigma;
  if (logRatios.length >= 20) {
    const mean = logRatios.reduce((a, b) => a + b, 0) / logRatios.length;
    const variance =
      logRatios.reduce((acc, x) => acc + (x - mean) * (x - mean), 0) / Math.max(1, logRatios.length - 1);
    sigma = Math.max(0.35, Math.min(1.15, Math.round(Math.sqrt(variance) * 1000) / 1000));
  }

  const rate = (b: 2 | 3 | 4): number =>
    mistakesByT[b].n >= 20
      ? Math.max(0.01, Math.min(0.35, Math.round((mistakesByT[b].m / mistakesByT[b].n) * 1000) / 1000))
      : POSTHOG_HUMAN_GROUND_TRUTH.byTraits[b].mistakeRate;

  return {
    ...LAB_CALIBRATED_PROFILES.calibrated_human,
    baseMedianMs: {
      1: Math.round(med2 * 0.52),
      2: med2,
      3: med3,
      4: med4,
      5: Math.round(med4 * 1.45),
    },
    findTimeSigma: sigma,
    mistakeRateByTraits: { 2: rate(2), 3: rate(3), 4: rate(4) },
  };
};

/** Exports the JSON artifact payload for `docs/lab-calibrated-bot.json`. */
export const buildLabCalibratedBotArtifact = () => ({
  schemaVersion: 3,
  generatedAt: new Date().toISOString(),
  groundTruth: POSTHOG_HUMAN_GROUND_TRUTH,
  profiles: LAB_CALIBRATED_PROFILES,
});
