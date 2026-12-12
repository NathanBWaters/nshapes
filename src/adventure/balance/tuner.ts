/**
 * Two-Stage Closed-Form Ghost-Quantile + CRN Safeguarded Log-Secant HP & Timer Solver.
 *
 * Replaces blind log-grid search against `bare`/`INV-God` with a 4-stage programmatic
 * roguelike balancing engine anchored on realistic max-weapon human cohorts (`C1`–`C4`):
 *
 *   Stage 0 — Timer & Board-Size Hygiene (2-knob check: restores short 18-card timers & breathers)
 *   Stage 1 — O(1) Unconstrained Ghost Probe (`foe.hp = 999,999`, 24 CRN seeds) ->
 *             closed-form lognormal quantile jump `H^(1) = exp(mu - Phi^-1(p_target) * sigma)`
 *   Stage 2 — Safeguarded CRN Log-Secant / Illinois root-finding (1–4 evals, 48 CRN seeds)
 *             with explicit `LETHALITY_WALL` detection (separating heart-deaths from DPS walls)
 *   Stage 3 — Full 4-Cohort Audit (`C1`, `C2`, `C2@Wager+2`, `C3`, `C4`) + cross-level
 *             campaign curve validation & bounded isotonic projection
 *
 * Callable both via `npm run balance:tune` (Jest harness) and directly via CLI:
 *   npx tsx src/adventure/balance/tuner.ts [--only 3-2,3-3] [--runs 48] [--audit] [--write]
 */
import type { AdventureSave, LevelDef, RunReliefOptions } from '../types';
import { createFoe } from '../data/foes';
import { LEVELS, LONG_ROUNDS } from '../data/levels';
import { BOTS, simulateRun, type BotProfile } from '../engine/bot';
import {
  BREATHER_LEVEL_IDS,
  campaignSave,
  cohortTargets,
  fighterSpread,
  gearUp,
  investedMaxBelt,
  PUZZLE_CHARMS,
  slowerHuman,
  stageArchetype,
  stratifiedFighter,
  typicalMaxBelt,
  worldOf,
  type BuildPlan,
  type CohortRunSpec,
  type StageArchetype,
} from '../engine/botBuilds';
import { invNormalCdf } from './botCalibrator';

export { PUZZLE_CHARMS, campaignSave };

// ─── Numeric Helpers ────────────────────────────────────────────────────────

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: readonly number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const quantile = (xs: readonly number[], p: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = (s.length - 1) * clamp(p, 0, 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
};
const sampleStdDev = (xs: readonly number[]): number => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let sumSq = 0;
  for (const x of xs) sumSq += (x - m) ** 2;
  return Math.sqrt(sumSq / (xs.length - 1));
};
const normPdf = (z: number): number => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
const seedOf = (i: number, salt = 0): number => (1000 + i * 7919 + salt * 104729) >>> 0;

export const totalRuntimeHp = (level: LevelDef): number =>
  Math.max(1, level.foes.reduce((sum, f) => sum + f.hp, 0));

export const scaleLevelDefHp = (level: LevelDef, scale: number): LevelDef => ({
  ...level,
  foes: level.foes.map(f => ({ ...f, hp: Math.max(1, Math.round(f.hp * scale)) })),
});

// ─── Stage 0: Timer & Board-Size Hygiene ────────────────────────────────────

export interface Stage0TimerResult {
  currentTimer: number | null;
  recommendedTimer: number | null;
  needsTimerFix: boolean;
  adjustedLevel: LevelDef;
}

/**
 * Computes minimum healthy runtime timer (seconds) by world, board size, and stage archetype:
 *  - W2 12-card timed: `80s` (boss `2-10` `95s`)
 *  - W3–5 15-card normal: `95s`; breathers (`3-4`, `3-7`, `4-3`, `4-7`, `5-2`): `100–105s`
 *  - W4–5 18-card non-boss (`4-10`, `5-2`): `>= 100–105s` (`4-10` -> `105s`, `5-2` -> `100s`)
 *  - W4–5 Mega-Bosses: `4-11` `160s`, `5-5` `180s`
 */
export const recommendedMinTimer = (level: LevelDef): number | null => {
  const cur = level.rules.timer;
  if (typeof cur !== 'number' || cur <= 0) return null;
  const w = worldOf(level);
  const arch = stageArchetype(level);
  const board = level.rules.boardSize ?? 12;

  if (level.id === '4-11') return Math.max(cur, 160);
  if (level.id === '5-5' || level.id === '5-5B' || level.id === '5-5C') return Math.max(cur, 180);
  if (level.id === '4-10') return Math.max(cur, 105);
  if (level.id === '5-2') return Math.max(cur, 100);

  if (w === 2) {
    return Math.max(cur, arch === 'boss' ? 95 : 80);
  }
  if (w >= 3) {
    if (arch === 'boss') return Math.max(cur, 110);
    if (board >= 18) return Math.max(cur, 105);
    if (arch === 'breather') return Math.max(cur, 100);
    return Math.max(cur, 95);
  }
  return cur;
};

export const stage0TimerHygiene = (level: LevelDef): Stage0TimerResult => {
  const currentTimer = typeof level.rules.timer === 'number' ? level.rules.timer : null;
  const recommendedTimer = recommendedMinTimer(level);
  const needsTimerFix =
    currentTimer !== null && recommendedTimer !== null && recommendedTimer > currentTimer;
  const adjustedLevel: LevelDef = needsTimerFix
    ? { ...level, rules: { ...level.rules, timer: recommendedTimer } }
    : level;
  return { currentTimer, recommendedTimer, needsTimerFix, adjustedLevel };
};

// ─── CRN Cohort Evaluation Harness ──────────────────────────────────────────

export interface CohortEvalMetrics {
  runs: number;
  dist: [number, number, number, number];
  clearRate: number;
  koRate: number;
  star3Rate: number;
  timeoutRate: number;
  heartLoss: number;
  meanHpLeftShare: number;
  challengeMetGivenKo: number;
  avgSets: number;
  avgWinSets: number;
  minWinSets: number;
  meanClockLeftShare: number;
  waveClearRates: number[];
}

export interface FighterSpreadRow {
  fighter: string;
  runs: number;
  koRate: number;
  clearRate: number;
  timeoutRate: number;
  heartLoss: number;
  avgWinSets: number;
  meanClockLeftShare: number;
  p50Damage: number;
}

export interface FighterSpreadAudit {
  perFighter: FighterSpreadRow[];
  weakestFighter: string;
  strongestFighter: string;
  minFighterKo: number;
  maxFighterKo: number;
  maxFighterClockLeft: number;
  /** Ratio of strongest-fighter P50 damage to weakest-fighter P50 damage (target <= 1.50x). */
  p50DamageRatio: number;
}

interface CrnTuple {
  seed: number;
  gearedSave: AdventureSave;
  chase: boolean;
}

const buildCrnTuples = (
  level: LevelDef,
  save: AdventureSave,
  plan: BuildPlan,
  runs: number,
  salt = 0
): CrnTuple[] => {
  const tuples: CrnTuple[] = [];
  for (let i = 0; i < runs; i++) {
    const seed = seedOf(i, salt);
    const fighter =
      plan.fighter && plan.fighter !== 'any'
        ? plan.fighter
        : stratifiedFighter(save, i, level);
    const gearedSave = gearUp(save, { ...plan, fighter }, seed);
    tuples.push({ seed, gearedSave, chase: plan.chaseRecipes !== false });
  }
  return tuples;
};

const evaluateCrnTuples = (
  level: LevelDef,
  tuples: readonly CrnTuple[],
  bot: BotProfile,
  relief?: RunReliefOptions
): CohortEvalMetrics => {
  const runs = Math.max(1, tuples.length);
  const dist: [number, number, number, number] = [0, 0, 0, 0];
  let heartLoss = 0;
  let timeout = 0;
  let hpLeftSum = 0;
  let koCount = 0;
  let challengeOnKo = 0;
  let setsSum = 0;
  let winSetsSum = 0;
  let minWinSets = Infinity;
  let clockShareSum = 0;
  const totalHp = totalRuntimeHp(level);
  const waveClears = Array(level.foes.length).fill(0);
  const simOpts = relief ? { relief } : {};

  for (const t of tuples) {
    const r = simulateRun(level, t.gearedSave, bot, t.seed, undefined, simOpts);
    const st = r.state;
    const won = st.status === 'won';
    const knockedOut = won && st.endReason === 'defeated';
    const bucket: 0 | 1 | 2 | 3 = !won ? 0 : !knockedOut ? 1 : r.stars > 0 ? 3 : 2;
    dist[bucket] += 1;
    setsSum += st.matches;
    if (st.endReason === 'hearts') heartLoss += 1;
    else if (st.endReason === 'survived' || !won) timeout += 1;
    if (knockedOut) {
      koCount += 1;
      winSetsSum += st.matches;
      if (st.matches < minWinSets) minWinSets = st.matches;
      if (r.stars > 0 || st.challengeMet) challengeOnKo += 1;
    }
    const remainingCurrent =
      st.status === 'won' && st.endReason === 'defeated' ? 0 : Math.max(0, st.foeHp);
    const remainingLater = level.foes.slice(st.wave + 1).reduce((s, f) => s + f.hp, 0);
    hpLeftSum += Math.min(1, (remainingCurrent + remainingLater) / totalHp);

    const tShare =
      level.rules.timer && st.timeLeft !== null
        ? Math.max(0, st.timeLeft) / level.rules.timer
        : level.rules.moves && st.movesLeft !== null
          ? Math.max(0, st.movesLeft) / level.rules.moves
          : 0;
    clockShareSum += tShare;

    const clearedWaves =
      st.status === 'won' && st.endReason === 'defeated' ? level.foes.length : st.wave;
    for (let w = 0; w < clearedWaves && w < waveClears.length; w++) waveClears[w] += 1;
  }

  const normDist: [number, number, number, number] = [
    dist[0] / runs,
    dist[1] / runs,
    dist[2] / runs,
    dist[3] / runs,
  ];
  return {
    runs,
    dist: normDist,
    clearRate: normDist[1] + normDist[2] + normDist[3],
    koRate: normDist[2] + normDist[3],
    star3Rate: normDist[3],
    timeoutRate: timeout / runs,
    heartLoss: heartLoss / runs,
    meanHpLeftShare: hpLeftSum / runs,
    challengeMetGivenKo: koCount > 0 ? challengeOnKo / koCount : 0,
    avgSets: setsSum / runs,
    avgWinSets: koCount > 0 ? winSetsSum / koCount : 0,
    minWinSets: koCount > 0 ? minWinSets : 0,
    meanClockLeftShare: clockShareSum / runs,
    waveClearRates: level.foes.length > 1 ? waveClears.map(n => n / runs) : [],
  };
};

/** Evaluate any CohortRunSpec (`C1`, `C2`, `C2@Wager+2`, `C3`) on `level` with CRN seeds. */
export const evaluateCohort = (
  level: LevelDef,
  spec: CohortRunSpec,
  runs = 48,
  salt = 0
): CohortEvalMetrics => {
  const tuples = buildCrnTuples(level, spec.save, spec.plan, runs, salt);
  return evaluateCrnTuples(level, tuples, spec.bot, spec.relief);
};

/** Evaluate Cohort C4 (`fighterSpread`) across all unlocked (or all 6) fighters. */
export const evaluateFighterSpread = (
  level: LevelDef,
  runsPerFighter = 12,
  opts: { unlockedOnly?: boolean } = {}
): FighterSpreadAudit => {
  const specs = fighterSpread(level, opts);
  const perFighter: FighterSpreadRow[] = [];

  for (const spec of specs) {
    const fighter = spec.save.selectedFighter;
    const tuples = buildCrnTuples(level, spec.save, spec.plan, runsPerFighter, 17);
    let ko = 0;
    let clear = 0;
    let timeout = 0;
    let heartLoss = 0;
    let winSetsSum = 0;
    let clockSum = 0;
    const damages: number[] = [];

    for (const t of tuples) {
      const r = simulateRun(level, t.gearedSave, spec.bot, t.seed);
      const st = r.state;
      const won = st.status === 'won';
      const knockedOut = won && st.endReason === 'defeated';
      damages.push(st.totalDamage);
      if (won) clear += 1;
      if (knockedOut) {
        ko += 1;
        winSetsSum += st.matches;
      }
      if (st.endReason === 'hearts') heartLoss += 1;
      else if (st.endReason === 'survived' || !won) timeout += 1;
      const tShare =
        level.rules.timer && st.timeLeft !== null
          ? Math.max(0, st.timeLeft) / level.rules.timer
          : level.rules.moves && st.movesLeft !== null
            ? Math.max(0, st.movesLeft) / level.rules.moves
            : 0;
      clockSum += tShare;
    }

    perFighter.push({
      fighter,
      runs: runsPerFighter,
      koRate: ko / runsPerFighter,
      clearRate: clear / runsPerFighter,
      timeoutRate: timeout / runsPerFighter,
      heartLoss: heartLoss / runsPerFighter,
      avgWinSets: ko > 0 ? winSetsSum / ko : 0,
      meanClockLeftShare: clockSum / runsPerFighter,
      p50Damage: quantile(damages, 0.5),
    });
  }

  const byKo = [...perFighter].sort((a, b) => a.koRate - b.koRate || a.p50Damage - b.p50Damage);
  const weakest = byKo[0];
  const strongest = byKo[byKo.length - 1];
  const p50s = perFighter.map(f => f.p50Damage).filter(d => d > 0);
  const minP50 = p50s.length ? Math.min(...p50s) : 1;
  const maxP50 = p50s.length ? Math.max(...p50s) : 1;

  return {
    perFighter,
    weakestFighter: weakest?.fighter ?? '',
    strongestFighter: strongest?.fighter ?? '',
    minFighterKo: weakest?.koRate ?? 0,
    maxFighterKo: strongest?.koRate ?? 0,
    maxFighterClockLeft: Math.max(0, ...perFighter.map(f => f.meanClockLeftShare)),
    p50DamageRatio: maxP50 / Math.max(1, minP50),
  };
};

// ─── Stage 1: O(1) Unconstrained Ghost Probe ────────────────────────────────

export interface GhostProbeResult {
  runs: number;
  mu: number;
  sigma: number;
  p10: number;
  p50: number;
  p90: number;
  heartLoss: number;
  stage1Hp: number;
  stage1Scale: number;
}

export interface TuneBounds {
  minScale?: number;
  maxScale?: number;
}

const clampScale = (s: number, bounds?: TuneBounds): number => {
  const lo = bounds?.minScale ?? 0.15;
  const hi = bounds?.maxScale ?? 4.0;
  return +clamp(s, lo, hi).toFixed(3);
};

/**
 * Stage 1 Ghost Probe: runs `C1` (`typicalMaxBelt`) with `foe.hp = 999,999` (preserving exact
 * timer/moves, board size, shading surge, hazards, and parries) to measure uncensored Total
 * Damage Capacity `D_i` and compute the closed-form lognormal quantile jump:
 *   `H^(1) = exp(mu - Phi^-1(p_target) * sigma)`
 */
export const ghostProbeLevel = (
  level: LevelDef,
  runs = 24,
  bounds?: TuneBounds,
  precomputedTuples?: readonly CrnTuple[]
): GhostProbeResult => {
  const spec = typicalMaxBelt(level);
  const targets = cohortTargets(level);
  const tuples = precomputedTuples
    ? precomputedTuples.slice(0, runs)
    : buildCrnTuples(level, spec.save, spec.plan, runs, 0);

  // Preserve enemy mechanics/parries/hazards while preventing early KO right-censoring
  const probeLevel: LevelDef = {
    ...level,
    foes: level.foes.map((f, idx) => ({
      ...f,
      hp: idx === 0 ? 999_999 : Math.max(999_999, f.hp * 20),
    })),
  };

  const damages: number[] = [];
  let heartDeaths = 0;
  for (const t of tuples) {
    const r = simulateRun(probeLevel, t.gearedSave, spec.bot, t.seed);
    damages.push(Math.max(1, r.state.totalDamage));
    if (r.state.endReason === 'hearts') heartDeaths += 1;
  }

  const logD = damages.map(d => Math.log(d));
  const mu = mean(logD);
  const sigma = Math.max(0.08, sampleStdDev(logD));
  const zTarget = invNormalCdf(clamp(targets.c1KoTarget, 0.05, 0.98));
  const stage1Hp = Math.max(1, Math.round(Math.exp(mu - zTarget * sigma)));
  const h0 = totalRuntimeHp(level);
  const stage1Scale = clampScale(stage1Hp / h0, bounds);

  return {
    runs: tuples.length,
    mu,
    sigma,
    p10: Math.round(quantile(damages, 0.1)),
    p50: Math.round(quantile(damages, 0.5)),
    p90: Math.round(quantile(damages, 0.9)),
    heartLoss: heartDeaths / Math.max(1, tuples.length),
    stage1Hp,
    stage1Scale,
  };
};

// ─── Backwards-Compatible Rates + Full 4-Stage Solver ───────────────────────

export interface Rates {
  scale: number;
  /** C1 (`typicalMaxBelt`) ★1+ clear rate (backwards-compatible field name) */
  bareClear: number;
  /** C1 (`typicalMaxBelt`) ★★+ KO rate (backwards-compatible field name) */
  bare: number;
  /** C2 (`investedMaxBelt`) ★1+ clear rate */
  investedClear: number;
  /** C2 (`investedMaxBelt`) ★★+ KO rate */
  invested: number;
  /** C1/C2 ★★★ mastery rate */
  investedStar3: number;
  expertStar3: number;
  /** Share of C1 runs lost by running out of hearts (not clock) */
  investedHeartLoss: number;
  /** Share of C1 runs surviving to timeout (1★) without KO */
  investedTimeout: number;
  /** Mean remaining foe HP share across C1 runs */
  meanHpLeftShare: number;
  /** P(challengeMet | stars >= 2) for C1 runs */
  challengeMetGivenKo: number;
  /** Wave-by-wave clear rate for multi-wave levels (`foes.length > 1`) */
  waveClearRates: number[];
  /** True when heart deaths exceed the lethality threshold (tune hearts/parries/hazards, not HP!) */
  lethalityWall: boolean;
  /** Distance from C1/C2/C3/timeout targets */
  loss: number;
  // Extended Stage 2A 4-cohort diagnostics
  c1?: CohortEvalMetrics;
  c2?: CohortEvalMetrics;
  c2Wager2?: CohortEvalMetrics | null;
  c3?: CohortEvalMetrics | null;
  c4?: FighterSpreadAudit | null;
  recommendedTimer?: number | null;
  stage1JumpScale?: number;
  stage2Iters?: number;
  lethalityNote?: string | null;
}

const buildRatesFromEvals = (
  level: LevelDef,
  scale: number,
  c1: CohortEvalMetrics,
  c2: CohortEvalMetrics,
  expertStar3: number,
  extras?: {
    c2Wager2?: CohortEvalMetrics | null;
    c3?: CohortEvalMetrics | null;
    c4?: FighterSpreadAudit | null;
    recommendedTimer?: number | null;
    stage1JumpScale?: number;
    stage2Iters?: number;
  }
): Rates => {
  const t = cohortTargets(level);
  const c1Lethality = c1.heartLoss > 0.6 * (1 - t.c1KoTarget) && c1.koRate < t.c1KoTarget;
  const wagerLethality =
    !!extras?.c2Wager2 &&
    extras.c2Wager2.heartLoss > 0.35 &&
    extras.c2Wager2.koRate < (t.c2Wager2KoMin ?? 0.4);
  const lethalityWall = c1Lethality || wagerLethality;
  const lethalityNote = c1Lethality
    ? `LETHALITY_WALL: C1 heartLoss=${Math.round(c1.heartLoss * 100)}% > 60% of failure budget (${Math.round((1 - t.c1KoTarget) * 100)}%) — inspect hearts/parry.windupMs/hazards`
    : wagerLethality && extras?.c2Wager2
      ? `LETHALITY_WALL: Wager +2 heartLoss=${Math.round(extras.c2Wager2.heartLoss * 100)}% (KO=${Math.round(extras.c2Wager2.koRate * 100)}%) — inspect bombs/parry.windupMs`
      : null;

  const koError = Math.abs(c1.koRate - t.c1KoTarget);
  const clearPenalty = Math.max(0, t.c1ClearFloor - c1.clearRate) * 1.5;
  const timeoutPenalty = Math.max(0, c1.timeoutRate - t.c1TimeoutCap) * 1.2;
  const c2FloorPenalty = Math.max(0, t.c2KoFloor - c2.koRate) * 1.0;
  const star3Penalty = Math.max(0, t.c1Star3Floor - c1.star3Rate) * 0.5;
  const tieBreak = c1.koRate === 0 || c1.koRate === 1 ? c1.meanHpLeftShare * 0.005 : 0;

  return {
    scale,
    bareClear: c1.clearRate,
    bare: c1.koRate,
    investedClear: c2.clearRate,
    invested: c2.koRate,
    investedStar3: c1.star3Rate,
    expertStar3,
    investedHeartLoss: c1.heartLoss,
    investedTimeout: c1.timeoutRate,
    meanHpLeftShare: c1.meanHpLeftShare,
    challengeMetGivenKo: c1.challengeMetGivenKo,
    waveClearRates: c1.waveClearRates,
    lethalityWall,
    loss: koError + clearPenalty + timeoutPenalty + c2FloorPenalty + star3Penalty + tieBreak,
    c1,
    c2,
    c2Wager2: extras?.c2Wager2 ?? null,
    c3: extras?.c3 ?? null,
    c4: extras?.c4 ?? null,
    recommendedTimer: extras?.recommendedTimer ?? null,
    stage1JumpScale: extras?.stage1JumpScale,
    stage2Iters: extras?.stage2Iters,
    lethalityNote,
  };
};

/**
 * Evaluates realistic max-weapon cohorts `C1` & `C2` at foe HP × `scale`.
 */
export const ratesAt = (level: LevelDef, scale: number, runs = 48): Rates => {
  const scaled = scaleLevelDefHp(level, scale);
  const c1 = evaluateCohort(scaled, typicalMaxBelt(scaled), runs, 0);
  const c2 = evaluateCohort(scaled, investedMaxBelt(scaled), runs, 1);
  const t = cohortTargets(level);
  const needsExpert = worldOf(level) === 1 || !!level.isBoss || c1.star3Rate < t.c1Star3Floor;
  const expertRuns = needsExpert ? Math.max(16, Math.round(runs / 3)) : 0;
  const expertStar3 =
    expertRuns > 0
      ? evaluateCohort(scaled, investedMaxBelt(scaled, { bot: BOTS.expert }), expertRuns, 2).star3Rate
      : c2.star3Rate;
  return buildRatesFromEvals(level, scale, c1, c2, expertStar3);
};

export interface SolveOptions {
  /** Seeds for Stage 1 Ghost Probe (default `24`). */
  probeRuns?: number;
  /** CRN seeds per evaluation during Stage 2 Secant root-finding (default `48`). */
  solveRuns?: number;
  /** Seeds for Stage 3 audit cohorts `C1`/`C2`/`C2@Wager+2`/`C3` (default `48`). */
  auditRuns?: number;
  /** Per-fighter seeds for Stage 3 `C4` fighter spread audit (default `10`). */
  fighterSpreadRuns?: number;
  /** Maximum Stage 2 root-finding evaluations (default `4`). */
  maxIters?: number;
  /** Convergence tolerance `|KO_C1 - targetKo|` (default `0.025`). */
  koTolerance?: number;
  /** Scale bounds (default `[0.15, 4.0]`). */
  bounds?: TuneBounds;
  /** Apply Stage 0 minimum pacing timer hygiene before solving HP (default `true`). */
  applyStage0Timer?: boolean;
  /** Run full Stage 3 4-cohort audit (`C2`, `C2@Wager+2`, `C3`, `C4`) after convergence (default `true`). */
  fullAudit?: boolean;
}

export interface SolveLevelResult {
  levelId: string;
  name: string;
  world: number;
  archetype: StageArchetype;
  oldRuntimeHp: number;
  oldEffHp: number;
  stage1JumpHp: number;
  finalRuntimeHp: number;
  finalEffHp: number;
  scale: number;
  oldTimer: number | null;
  recommendedTimer: number | null;
  needsTimerFix: boolean;
  targetKo: number;
  probe: GhostProbeResult;
  stage2Iters: number;
  converged: boolean;
  lethalityWall: boolean;
  lethalityNote: string | null;
  c1: CohortEvalMetrics;
  c2: CohortEvalMetrics | null;
  c2Wager2: CohortEvalMetrics | null;
  c3: CohortEvalMetrics | null;
  c4: FighterSpreadAudit | null;
  best: Rates;
  tried: Rates[];
}

/**
 * Full 4-Stage Programmatic Encounter HP & Timer Solver:
 *  - Stage 0: Timer & board-size hygiene pre-check
 *  - Stage 1: O(1) Ghost Probe (`foe.hp = 999,999`) closed-form lognormal quantile jump
 *  - Stage 2: Safeguarded CRN Log-Secant / Illinois root-finding (<= 4 evals)
 *  - Stage 3: Full 4-cohort audit (`C1`, `C2`, `C2@Wager+2`, `C3`, `C4`)
 */
export const solveLevelHp = (level: LevelDef, opts: SolveOptions = {}): SolveLevelResult => {
  const probeRuns = opts.probeRuns ?? 24;
  const solveRuns = opts.solveRuns ?? 48;
  const auditRuns = opts.auditRuns ?? solveRuns;
  const fighterSpreadRuns = opts.fighterSpreadRuns ?? 10;
  const maxIters = Math.max(1, opts.maxIters ?? 4);
  const koTol = opts.koTolerance ?? 0.025;
  const bounds: TuneBounds = {
    minScale: opts.bounds?.minScale ?? 0.15,
    maxScale: opts.bounds?.maxScale ?? 4.0,
  };
  const applyStage0 = opts.applyStage0Timer ?? true;
  const fullAudit = opts.fullAudit ?? true;

  // Stage 0: Timer hygiene
  const stage0 = stage0TimerHygiene(level);
  const workLevel = applyStage0 ? stage0.adjustedLevel : level;
  const targets = cohortTargets(workLevel);
  const targetKo = targets.c1KoTarget;
  const oldRuntimeHp = totalRuntimeHp(level);
  const oldEffHp = effectiveLevelHp(level);

  // Build fixed CRN tuples for C1 once so f(x) = KO(e^x) - targetKo is strictly monotone!
  const c1Spec = typicalMaxBelt(workLevel);
  const maxC1Runs = Math.max(probeRuns, solveRuns, auditRuns);
  const c1AllTuples = buildCrnTuples(workLevel, c1Spec.save, c1Spec.plan, maxC1Runs, 0);
  const solveTuples = c1AllTuples.slice(0, solveRuns);

  // Stage 1: Ghost Probe closed-form quantile jump
  const probe = ghostProbeLevel(workLevel, probeRuns, bounds, c1AllTuples);

  // Stage 2: Safeguarded Log-Secant / Illinois root-finding on x = ln(scale)
  const loX = Math.log(bounds.minScale!);
  const hiX = Math.log(bounds.maxScale!);
  const zTarget = invNormalCdf(clamp(targetKo, 0.05, 0.98));
  const phiTarget = Math.max(0.05, normPdf(zTarget));

  interface StepEval {
    x: number;
    scale: number;
    f: number;
    c1: CohortEvalMetrics;
  }
  const evals: StepEval[] = [];
  const seenScales = new Set<number>();

  const bracket: { lo: StepEval | null; hi: StepEval | null } = {
    lo: null, // f > 0 (KO too high / HP too low)
    hi: null, // f < 0 (KO too low / HP too high)
  };
  let stage2Lethality = false;
  let converged = false;

  const evalX = (rawX: number): StepEval => {
    const x = clamp(rawX, loX, hiX);
    const scale = clampScale(Math.exp(x), bounds);
    const scaled = scaleLevelDefHp(workLevel, scale);
    const c1 = evaluateCrnTuples(scaled, solveTuples, c1Spec.bot);
    const f = c1.koRate - targetKo;
    const step: StepEval = { x: Math.log(scale), scale, f, c1 };
    evals.push(step);
    seenScales.add(scale);

    if (f > 0 && (!bracket.lo || step.x > bracket.lo.x)) bracket.lo = step;
    if (f < 0 && (!bracket.hi || step.x < bracket.hi.x)) bracket.hi = step;
    if (c1.heartLoss > 0.6 * (1 - targetKo) && c1.koRate < targetKo) {
      stage2Lethality = true;
    }
    return step;
  };

  let cur = evalX(Math.log(probe.stage1Scale));
  if (Math.abs(cur.f) <= koTol) {
    converged = true;
  }

  // Track Illinois damping when one bracket endpoint stalls
  let prev: StepEval | null = null;
  let loStalls = 0;
  let hiStalls = 0;

  while (!converged && evals.length < maxIters) {
    // Do not crush Boss HP below 0.35× when heart-deaths cause the failure wall
    if (stage2Lethality && cur.f < 0 && cur.scale <= Math.max(bounds.minScale!, 0.35)) {
      break;
    }

    let nextX: number;
    if (evals.length === 1 || !prev) {
      // Analytical probit-Newton step: f'(x) ≈ -phi(z) / sigma
      const delta = clamp((cur.f * probe.sigma) / phiTarget, -0.35, 0.35);
      nextX = cur.x + delta;
    } else {
      const fCur = cur.f;
      let fPrev = prev.f;
      if (bracket.lo && bracket.hi) {
        if (prev === bracket.lo && loStalls >= 2) fPrev *= 0.5;
        if (prev === bracket.hi && hiStalls >= 2) fPrev *= 0.5;
      }
      const df = fCur - fPrev;
      const dx = cur.x - prev.x;
      const secantValid = Math.abs(df) >= 0.02 && Math.abs(dx) >= 1e-4;
      const secX = secantValid ? cur.x - fCur * (dx / df) : NaN;

      if (bracket.lo && bracket.hi) {
        const insideBracket = Number.isFinite(secX) && secX > bracket.lo.x + 1e-3 && secX < bracket.hi.x - 1e-3;
        nextX = insideBracket ? secX : 0.5 * (bracket.lo.x + bracket.hi.x);
      } else if (secantValid && Number.isFinite(secX) && Math.abs(secX - cur.x) <= 0.4) {
        nextX = secX;
      } else {
        const delta = clamp((cur.f * probe.sigma) / phiTarget, -0.35, 0.35);
        nextX = cur.x + delta;
      }
    }

    // Enforce lethality floor if heart-deaths dominate
    if (stage2Lethality && nextX < Math.log(Math.max(bounds.minScale!, 0.35))) {
      nextX = Math.log(Math.max(bounds.minScale!, 0.35));
    }

    const candScale = clampScale(Math.exp(clamp(nextX, loX, hiX)), bounds);
    if (seenScales.has(candScale)) {
      if (bracket.lo && bracket.hi) {
        const midX = 0.5 * (bracket.lo.x + bracket.hi.x);
        const midScale = clampScale(Math.exp(midX), bounds);
        if (seenScales.has(midScale)) break;
        nextX = midX;
      } else {
        break;
      }
    }

    const prevLo = bracket.lo;
    const prevHi = bracket.hi;
    prev = cur;
    cur = evalX(nextX);
    loStalls = bracket.lo === prevLo && bracket.lo !== null ? loStalls + 1 : 0;
    hiStalls = bracket.hi === prevHi && bracket.hi !== null ? hiStalls + 1 : 0;

    if (Math.abs(cur.f) <= koTol) {
      converged = true;
    }
  }

  // Pick closest step to targetKo (tie-break by smaller meanHpLeftShare difference / closer to 1.0)
  const bestStep = evals.reduce((a, b) => {
    const ea = Math.abs(a.f);
    const eb = Math.abs(b.f);
    if (eb < ea - 1e-9) return b;
    if (Math.abs(eb - ea) <= 1e-9 && Math.abs(b.scale - 1) < Math.abs(a.scale - 1)) return b;
    return a;
  }, evals[0]);

  const finalScale = bestStep.scale;
  const finalLevel = scaleLevelDefHp(workLevel, finalScale);
  const finalRuntimeHp = totalRuntimeHp(finalLevel);
  const finalEffHp = effectiveLevelHp(finalLevel);

  // Stage 3: Full 4-cohort audit at H*
  const c1Audit =
    auditRuns === solveRuns
      ? bestStep.c1
      : evaluateCrnTuples(finalLevel, c1AllTuples.slice(0, auditRuns), c1Spec.bot);

  let c2Audit: CohortEvalMetrics | null = null;
  let c2Wager2Audit: CohortEvalMetrics | null = null;
  let c3Audit: CohortEvalMetrics | null = null;
  let c4Audit: FighterSpreadAudit | null = null;
  let expertStar3 = c1Audit.star3Rate;

  if (fullAudit) {
    c2Audit = evaluateCohort(finalLevel, investedMaxBelt(finalLevel), auditRuns, 1);
    if (worldOf(finalLevel) >= 2 && targets.archetype !== 'tutorial') {
      c2Wager2Audit = evaluateCohort(
        finalLevel,
        investedMaxBelt(finalLevel, { wager: 2 }),
        Math.min(auditRuns, 36),
        3
      );
    }
    c3Audit = evaluateCohort(finalLevel, slowerHuman(finalLevel), Math.min(auditRuns, 36), 4);
    c4Audit = evaluateFighterSpread(finalLevel, fighterSpreadRuns, { unlockedOnly: true });

    const needsExpert =
      worldOf(finalLevel) === 1 || !!finalLevel.isBoss || c1Audit.star3Rate < targets.c1Star3Floor;
    if (needsExpert) {
      const expRuns = Math.max(16, Math.round(auditRuns / 3));
      expertStar3 = evaluateCohort(
        finalLevel,
        investedMaxBelt(finalLevel, { bot: BOTS.expert }),
        expRuns,
        2
      ).star3Rate;
    } else {
      expertStar3 = c2Audit.star3Rate;
    }
  }

  const bestRates = buildRatesFromEvals(
    workLevel,
    finalScale,
    c1Audit,
    c2Audit ?? c1Audit,
    expertStar3,
    {
      c2Wager2: c2Wager2Audit,
      c3: c3Audit,
      c4: c4Audit,
      recommendedTimer: stage0.recommendedTimer,
      stage1JumpScale: probe.stage1Scale,
      stage2Iters: evals.length,
    }
  );

  const tried: Rates[] = evals.map(ev =>
    buildRatesFromEvals(workLevel, ev.scale, ev.c1, c2Audit ?? ev.c1, expertStar3, {
      recommendedTimer: stage0.recommendedTimer,
      stage1JumpScale: probe.stage1Scale,
      stage2Iters: evals.length,
    })
  );

  return {
    levelId: level.id,
    name: level.name,
    world: worldOf(level),
    archetype: targets.archetype,
    oldRuntimeHp,
    oldEffHp,
    stage1JumpHp: probe.stage1Hp,
    finalRuntimeHp,
    finalEffHp,
    scale: finalScale,
    oldTimer: stage0.currentTimer,
    recommendedTimer: stage0.recommendedTimer,
    needsTimerFix: stage0.needsTimerFix,
    targetKo,
    probe,
    stage2Iters: evals.length,
    converged,
    lethalityWall: bestRates.lethalityWall,
    lethalityNote: bestRates.lethalityNote ?? null,
    c1: c1Audit,
    c2: c2Audit,
    c2Wager2: c2Wager2Audit,
    c3: c3Audit,
    c4: c4Audit,
    best: bestRates,
    tried,
  };
};

// ─── Effective HP, Curve Validation & Bounded Isotonic Projection ───────────

/** Total runtime HP of a level normalized by its foe's `pointsMultiplier` (e.g. Scorpion/Porcupine/Reaper 2×). */
export const effectiveLevelHp = (level: LevelDef): number => {
  const totalHp = level.foes.reduce((sum, f) => sum + f.hp, 0);
  const lastFoe = level.foes[level.foes.length - 1];
  const pointsMult = createFoe(lastFoe).foe.getStatModifiers().pointsMultiplier || 1;
  return totalHp / pointsMult;
};

export interface HpCurveValidation {
  ok: boolean;
  violations: string[];
  breatherWarnings: string[];
  bossEffHp: Record<number, { id: string; runtimeHp: number; effHp: number }>;
}

/**
 * Cross-level & boss-hierarchy guardrails so single-level HP tuning can never
 * create cliffs where a World Boss has less HP than earlier trash or breathers
 * spike above surrounding main stages.
 */
export const validateCampaignHpCurve = (
  levels: readonly LevelDef[],
  opts: { strictBreathers?: boolean } = {}
): HpCurveValidation => {
  const violations: string[] = [];
  const breatherWarnings: string[] = [];
  const effById = new Map<string, number>();
  const levelById = new Map<string, LevelDef>();
  for (const l of levels) {
    effById.set(l.id, effectiveLevelHp(l));
    levelById.set(l.id, l);
  }

  const bossEffHp: Record<number, { id: string; runtimeHp: number; effHp: number }> = {};
  for (const w of [1, 2, 3, 4, 5]) {
    const worldMain = levels.filter(
      l => worldOf(l) === w && !l.branchOf && l.starRule?.kind !== 'accuracy'
    );
    const bosses = worldMain.filter(l => l.isBoss);
    const boss = bosses[0];
    const nonBoss = worldMain.filter(l => !l.isBoss);
    if (!boss || nonBoss.length === 0) continue;

    const bEff = effById.get(boss.id)!;
    const bRuntime = boss.foes.reduce((s, f) => s + f.hp, 0);
    bossEffHp[w] = { id: boss.id, runtimeHp: bRuntime, effHp: bEff };

    const nonBossEffs = nonBoss.map(l => effById.get(l.id)!);
    const med = median(nonBossEffs);
    const maxNonBoss = Math.max(...nonBossEffs);
    const minNonBoss = Math.min(...nonBossEffs);

    // 1. World Boss Floor vs World Median & Max Non-Boss (checked across all World 5 forked finale bosses too)
    for (const worldBoss of bosses) {
      const wbEff = effById.get(worldBoss.id)!;
      if (wbEff < 1.15 * med) {
        violations.push(
          `World ${w} Boss ${worldBoss.id} effHp (${Math.round(wbEff)}) < 1.15× world median (${Math.round(med)}, min ${Math.round(1.15 * med)})`
        );
      }
      if (wbEff < 0.85 * maxNonBoss) {
        const topLevel = nonBoss.find(l => effById.get(l.id) === maxNonBoss)!;
        violations.push(
          `World ${w} Boss ${worldBoss.id} effHp (${Math.round(wbEff)}) < 0.85× max non-boss ${topLevel.id} (${Math.round(maxNonBoss)}, min ${Math.round(0.85 * maxNonBoss)})`
        );
      }
      // 2. Strictly rising Boss progression World 1 -> 5
      if (w > 1 && bossEffHp[w - 1] && wbEff <= bossEffHp[w - 1].effHp) {
        violations.push(
          `World ${w} Boss ${worldBoss.id} effHp (${Math.round(wbEff)}) <= World ${w - 1} Boss ${bossEffHp[w - 1].id} (${Math.round(bossEffHp[w - 1].effHp)})`
        );
      }
    }
    // 3. Intra-World Outlier Clamp (Worlds 2-5 main non-bosses, and World 1's 3-trait stretch 1-5..1-9)
    const clampPool = w === 1 ? nonBoss.filter(l => l.rules.attributes.length >= 3) : nonBoss;
    if (clampPool.length >= 2) {
      const cEffs = clampPool.map(l => effById.get(l.id)!);
      const cMax = Math.max(...cEffs);
      const cMin = Math.min(...cEffs);
      if (cMax / Math.max(1, cMin) > 3.5) {
        const hi = clampPool.find(l => effById.get(l.id) === cMax)!;
        const lo = clampPool.find(l => effById.get(l.id) === cMin)!;
        violations.push(
          `World ${w} intra-world effHp spread too wide: ${hi.id} (${Math.round(cMax)}) / ${lo.id} (${Math.round(cMin)}) = ${(cMax / Math.max(1, cMin)).toFixed(2)}× (> 3.5×)`
        );
      }
    }
    // World 1 intro guard: no early non-boss should exceed the World 1 Boss
    if (w === 1 && minNonBoss > 0 && maxNonBoss > bEff * 1.15) {
      const hi = nonBoss.find(l => effById.get(l.id) === maxNonBoss)!;
      violations.push(
        `World 1 non-boss ${hi.id} effHp (${Math.round(maxNonBoss)}) exceeds Boss ${boss.id} (${Math.round(bEff)})`
      );
    }

    // 4. Sakurai Ep. 105 Breather Valley check: breather effHp <= 0.95x surrounding non-breather main median
    const standardMain = nonBoss.filter(l => !BREATHER_LEVEL_IDS.has(l.id));
    if (standardMain.length > 0) {
      const stdMed = median(standardMain.map(l => effById.get(l.id)!));
      for (const b of nonBoss.filter(l => BREATHER_LEVEL_IDS.has(l.id))) {
        const eff = effById.get(b.id)!;
        if (eff > stdMed * 0.95) {
          const msg = `Breather ${b.id} effHp (${Math.round(eff)}) > 0.95× World ${w} main median (${Math.round(stdMed)})`;
          breatherWarnings.push(msg);
          if (opts.strictBreathers) violations.push(msg);
        }
      }
    }
  }

  // 5. Chained elite vs parent guard (no chained elite may collapse below 0.50× its parent)
  for (const l of levels) {
    if (!l.branchOf) continue;
    const parent = levelById.get(l.branchOf);
    if (!parent || !parent.branchOf) continue;
    const lEff = effById.get(l.id)!;
    const pEff = effById.get(parent.id)!;
    if (lEff < 0.5 * pEff) {
      violations.push(
        `Chained elite ${l.id} effHp (${Math.round(lEff)}) < 0.50× parent ${parent.id} (${Math.round(pEff)})`
      );
    }
  }

  return { ok: violations.length === 0, violations, breatherWarnings, bossEffHp };
};

/**
 * Bounded isotonic projection on solved scales so the resulting campaign levels satisfy
 * `validateCampaignHpCurve` (strictly rising World 1..5 bosses, boss >= 1.15× world median
 * and >= 0.85× max non-boss, chained elites >= 0.50× parent). Only adjusts levels where a
 * curve constraint actually binds.
 */
export const projectCampaignHpCurve = (
  levels: readonly LevelDef[],
  scales: Readonly<Record<string, number>>
): { scales: Record<string, number>; adjustments: string[] } => {
  const out: Record<string, number> = { ...scales };
  const adjustments: string[] = [];
  const baseEff = new Map<string, number>(levels.map(l => [l.id, effectiveLevelHp(l)]));
  const effOf = (id: string) => (baseEff.get(id) ?? 1) * (out[id] ?? 1);
  const levelById = new Map<string, LevelDef>(levels.map(l => [l.id, l]));

  let prevBossEff = 0;
  for (const w of [1, 2, 3, 4, 5]) {
    const worldMain = levels.filter(
      l => worldOf(l) === w && !l.branchOf && l.starRule?.kind !== 'accuracy'
    );
    const boss = worldMain.find(l => l.isBoss);
    const nonBoss = worldMain.filter(l => !l.isBoss);
    if (!boss || nonBoss.length === 0) continue;

    // Breather valley cap: gently cap breathers at 0.90× standard main median if they overshot
    const stdMain = nonBoss.filter(l => !BREATHER_LEVEL_IDS.has(l.id));
    if (stdMain.length > 0) {
      const stdMed = median(stdMain.map(l => effOf(l.id)));
      for (const br of nonBoss.filter(l => BREATHER_LEVEL_IDS.has(l.id))) {
        const cur = effOf(br.id);
        const cap = stdMed * 0.9;
        if (cur > cap && baseEff.get(br.id)! > 0) {
          const nextScale = +(cap / baseEff.get(br.id)!).toFixed(3);
          adjustments.push(
            `${br.id}: breather cap ×${(out[br.id] ?? 1).toFixed(3)} -> ×${nextScale.toFixed(3)}`
          );
          out[br.id] = nextScale;
        }
      }
    }

    const nonBossEffs = nonBoss.map(l => effOf(l.id));
    const med = median(nonBossEffs);
    const maxNonBoss = Math.max(...nonBossEffs);
    const minRequiredBossEff = Math.max(
      prevBossEff * 1.05,
      med * 1.18,
      maxNonBoss * 0.88
    );
    const curBossEff = effOf(boss.id);
    if (curBossEff < minRequiredBossEff && baseEff.get(boss.id)! > 0) {
      const nextScale = +(minRequiredBossEff / baseEff.get(boss.id)!).toFixed(3);
      adjustments.push(
        `${boss.id}: boss curve floor ×${(out[boss.id] ?? 1).toFixed(3)} -> ×${nextScale.toFixed(3)}`
      );
      out[boss.id] = nextScale;
    }
    prevBossEff = effOf(boss.id);
  }

  for (const l of levels) {
    if (!l.branchOf) continue;
    const parent = levelById.get(l.branchOf);
    if (!parent || !parent.branchOf) continue;
    const minEff = effOf(parent.id) * 0.52;
    if (effOf(l.id) < minEff && baseEff.get(l.id)! > 0) {
      const nextScale = +(minEff / baseEff.get(l.id)!).toFixed(3);
      adjustments.push(
        `${l.id}: chained elite floor ×${(out[l.id] ?? 1).toFixed(3)} -> ×${nextScale.toFixed(3)}`
      );
      out[l.id] = nextScale;
    }
  }

  return { scales: out, adjustments };
};

// ─── Backwards-Compatible Entry Point (`tuneLevel`) & Campaign Batch Solver ─

export const WIDE = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16];
export const COARSE = [0.7, 0.85, 1, 1.2, 1.45];
export const FINE = [0.92, 1.08];

/**
 * Solves for the HP scale that places `level` on its C1 realistic max-weapon KO target
 * using the Two-Stage Ghost-Quantile + CRN Log-Secant Solver (mean ~2–3 evals vs 7–15
 * in the legacy blind grid search).
 */
export const tuneLevel = (
  level: LevelDef,
  runs = 48,
  wide = false,
  bounds?: TuneBounds
): { best: Rates; tried: Rates[]; solve: SolveLevelResult } => {
  const resolvedBounds: TuneBounds = wide
    ? { minScale: bounds?.minScale ?? 0.08, maxScale: bounds?.maxScale ?? 16.0 }
    : { minScale: bounds?.minScale ?? 0.15, maxScale: bounds?.maxScale ?? 4.0 };
  const solve = solveLevelHp(level, {
    probeRuns: Math.min(24, Math.max(12, Math.round(runs / 2))),
    solveRuns: runs,
    auditRuns: runs,
    maxIters: 4,
    bounds: resolvedBounds,
    applyStage0Timer: true,
    fullAudit: true,
  });
  return { best: solve.best, tried: solve.tried, solve };
};

export interface CampaignSolveReport {
  results: SolveLevelResult[];
  scales: Record<string, number>;
  timers: Record<string, number>;
  curveBefore: HpCurveValidation;
  curveAfter: HpCurveValidation;
  projectionAdjustments: string[];
}

export const solveCampaign = (
  levels: readonly LevelDef[] = LEVELS,
  opts: SolveOptions & { onlyIds?: readonly string[]; projectCurve?: boolean } = {}
): CampaignSolveReport => {
  const onlySet = opts.onlyIds && opts.onlyIds.length > 0 ? new Set(opts.onlyIds) : null;
  const results: SolveLevelResult[] = [];
  const rawScales: Record<string, number> = {};
  const timers: Record<string, number> = {};

  for (const level of levels) {
    if (level.starRule?.kind === 'accuracy') continue;
    if (onlySet && !onlySet.has(level.id)) continue;
    const res = solveLevelHp(level, opts);
    results.push(res);
    rawScales[level.id] = res.scale;
    if (res.needsTimerFix && res.recommendedTimer !== null) {
      timers[level.id] = res.recommendedTimer;
    }
  }

  const curveBefore = validateCampaignHpCurve(levels);
  const projected =
    opts.projectCurve !== false && !onlySet
      ? projectCampaignHpCurve(levels, rawScales)
      : { scales: rawScales, adjustments: [] };

  const projectedLevels = levels.map(l => {
    const s = projected.scales[l.id] ?? 1;
    const t = timers[l.id];
    const scaled = s !== 1 ? scaleLevelDefHp(l, s) : l;
    return t !== undefined ? { ...scaled, rules: { ...scaled.rules, timer: t } } : scaled;
  });
  const curveAfter = validateCampaignHpCurve(projectedLevels, { strictBreathers: true });

  return {
    results,
    scales: projected.scales,
    timers,
    curveBefore,
    curveAfter,
    projectionAdjustments: projected.adjustments,
  };
};

export const formatSolveReport = (report: CampaignSolveReport): string => {
  const pct = (x: number | null | undefined) =>
    x !== null && x !== undefined ? `${Math.round(x * 100)}%` : 'n/a';
  const lines: string[] = [
    '| Level | Arch | Old HP | Jump HP | Final HP | ΔHP | Timer | Iters | C1 KO (Tgt) | C1 1★ | C2 KO | C2 W+2 | C3 5s | C4 Spread | Flags |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
  ];
  for (const r of report.results) {
    const finalScale = report.scales[r.levelId] ?? r.scale;
    const finalHp = Math.round(r.oldRuntimeHp * finalScale);
    const deltaPct = Math.round((finalScale - 1) * 100);
    const timerCol =
      r.oldTimer === null
        ? 'moves'
        : r.needsTimerFix && r.recommendedTimer
          ? `${r.oldTimer}s→${r.recommendedTimer}s`
          : `${r.oldTimer}s`;
    const c4Col = r.c4
      ? `${pct(r.c4.minFighterKo)}–${pct(r.c4.maxFighterKo)} (${r.c4.p50DamageRatio.toFixed(2)}×)`
      : 'n/a';
    const flags = [
      r.lethalityWall ? 'LETHALITY_WALL' : '',
      !r.converged ? 'UNCONVERGED' : '',
    ]
      .filter(Boolean)
      .join(', ');
    lines.push(
      `| ${r.levelId} | ${r.archetype} | ${r.oldRuntimeHp} | ${r.stage1JumpHp} | ${finalHp} | ${deltaPct >= 0 ? '+' : ''}${deltaPct}% | ${timerCol} | ${r.stage2Iters} | ${pct(r.c1.koRate)} (${pct(r.targetKo)}) | ${pct(r.c1.timeoutRate)} | ${pct(r.c2?.koRate)} | ${pct(r.c2Wager2?.koRate)} | ${pct(r.c3?.koRate)} | ${c4Col} | ${flags || '—'} |`
    );
  }
  if (report.projectionAdjustments.length > 0) {
    lines.push('', 'Curve projection adjustments:');
    for (const adj of report.projectionAdjustments) lines.push(`- ${adj}`);
  }
  if (report.curveAfter.violations.length > 0) {
    lines.push('', 'Remaining HP curve violations:');
    for (const v of report.curveAfter.violations) lines.push(`- ${v}`);
  }
  return lines.join('\n');
};

// ─── Source Patchers for `src/adventure/data/levels.ts` ─────────────────────

/** Multiply every `hp:` of one level in the text of `data/levels.ts`. */
export const scaleLevelHp = (source: string, levelId: string, scale: number): string => {
  const start = source.indexOf(`id: '${levelId}',`);
  if (start < 0) throw new Error(`Level ${levelId} not found in levels.ts`);
  const next = source.indexOf("id: '", start + 5);
  const end = next < 0 ? source.length : next;
  const chunk = source
    .slice(start, end)
    .replace(/\bhp: (\d+)/g, (_m, hp: string) => `hp: ${Math.max(1, Math.round(Number(hp) * scale))}`);
  return source.slice(0, start) + chunk + source.slice(end);
};

/**
 * Updates `timer:` of one level in the text of `data/levels.ts` to produce `runtimeTimerSec`
 * at runtime (automatically dividing by `LONG_ROUNDS.timer` = 1.25 for Worlds 2–5).
 */
export const setLevelTimer = (
  source: string,
  levelId: string,
  runtimeTimerSec: number,
  isWorld1 = levelId.startsWith('1-')
): string => {
  const start = source.indexOf(`id: '${levelId}',`);
  if (start < 0) throw new Error(`Level ${levelId} not found in levels.ts`);
  const next = source.indexOf("id: '", start + 5);
  const end = next < 0 ? source.length : next;
  const rawTimer = isWorld1
    ? Math.max(10, Math.round(runtimeTimerSec))
    : Math.max(10, Math.round(runtimeTimerSec / LONG_ROUNDS.timer));
  const chunk = source.slice(start, end);
  if (!/\btimer: \d+/.test(chunk)) {
    throw new Error(`Level ${levelId} has no timer: field in levels.ts`);
  }
  const patched = chunk.replace(/\btimer: \d+/, `timer: ${rawTimer}`);
  return source.slice(0, start) + patched + source.slice(end);
};

// ─── Direct CLI Runner (lazy Node imports only when executed directly) ──────

const runTunerCli = (): void => {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const argv = process.argv.slice(2);
  let onlyIds: string[] | undefined;
  let runs = 48;
  let fullAudit = true;
  let write = false;
  let outPath: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--only' && argv[i + 1]) {
      onlyIds = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
    } else if (tok === '--runs' && argv[i + 1]) {
      runs = Math.max(8, Number(argv[++i]) || 48);
    } else if (tok === '--no-audit') {
      fullAudit = false;
    } else if (tok === '--audit') {
      fullAudit = true;
    } else if (tok === '--write') {
      write = true;
    } else if (tok === '--out' && argv[i + 1]) {
      outPath = path.resolve(argv[++i]);
    }
  }

  const report = solveCampaign(LEVELS, {
    onlyIds,
    solveRuns: runs,
    auditRuns: runs,
    fullAudit,
  });

  console.log(formatSolveReport(report));

  if (outPath) {
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.error(`Wrote solver report to ${outPath}`);
  }
  if (write) {
    const levelsFile = path.resolve(__dirname, '..', 'data', 'levels.ts');
    let src = fs.readFileSync(levelsFile, 'utf8');
    for (const [id, scale] of Object.entries(report.scales)) {
      if (Math.abs(scale - 1) >= 0.005) src = scaleLevelHp(src, id, scale);
    }
    for (const [id, timer] of Object.entries(report.timers)) {
      src = setLevelTimer(src, id, timer);
    }
    fs.writeFileSync(levelsFile, src, 'utf8');
    console.error(`Updated ${levelsFile}`);
  }
};

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  runTunerCli();
}
