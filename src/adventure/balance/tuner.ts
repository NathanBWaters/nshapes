/**
 * Two-Stage Closed-Form Ghost-Quantile + CRN Safeguarded Log-Secant HP & Timer Solver.
 * Stage 0: Timer hygiene · Stage 1: Ghost Probe · Stage 2: Log-Secant/Illinois · Stage 3: 4-Cohort Audit & Curve Projection.
 */
import type { AdventureSave, LevelDef, RunReliefOptions } from '../types';
import { createFoe } from '../data/foes';
import { LEVELS, LONG_ROUNDS } from '../data/levels';
import { BOTS, simulateRun, type BotProfile } from '../engine/bot';
import {
  BREATHER_LEVEL_IDS, campaignSave, cohortTargets, fighterSpread, gearUp, guidedSlowLearner,
  inexperiencedSlowNonRpg, investedMaxBelt, PUZZLE_CHARMS, slowerHuman, stageArchetype,
  stratifiedFighter, typicalMaxBelt, worldOf,
  type BuildPlan, type CohortRunSpec, type StageArchetype,
} from '../engine/botBuilds';
import { mdTable, pct, signed } from './md';
import { clockLeftShare } from './simUtils';
import { clamp, invNormalCdf, mean, median, normPdf, quantile, sampleStdDev, seedOf } from './stats';

export { PUZZLE_CHARMS, campaignSave };

// ─── Public Types ────────────────────────────────────────────────────────────

export interface Stage0TimerResult { currentTimer: number | null; recommendedTimer: number | null; needsTimerFix: boolean; adjustedLevel: LevelDef }
export interface CohortEvalMetrics {
  runs: number; dist: [number, number, number, number]; clearRate: number; koRate: number; star3Rate: number;
  timeoutRate: number; heartLoss: number; meanHpLeftShare: number; challengeMetGivenKo: number;
  avgSets: number; avgWinSets: number; minWinSets: number; meanClockLeftShare: number; waveClearRates: number[];
}
export interface FighterSpreadRow {
  fighter: string; runs: number; koRate: number; clearRate: number; timeoutRate: number;
  heartLoss: number; avgWinSets: number; meanClockLeftShare: number; p50Damage: number;
}
export interface FighterSpreadAudit {
  perFighter: FighterSpreadRow[]; weakestFighter: string; strongestFighter: string;
  minFighterKo: number; maxFighterKo: number; maxFighterClockLeft: number; p50DamageRatio: number;
}
export interface GhostProbeResult {
  runs: number; mu: number; sigma: number; p10: number; p50: number; p90: number;
  heartLoss: number; stage1Hp: number; stage1Scale: number;
}
export interface TuneBounds { minScale?: number; maxScale?: number }
export interface SlowLearnerAudit {
  c5a: CohortEvalMetrics;
  c5aTailwind: CohortEvalMetrics;
  c5b: CohortEvalMetrics;
}
export interface Rates {
  scale: number; bareClear: number; bare: number; investedClear: number; invested: number;
  investedStar3: number; expertStar3: number; investedHeartLoss: number; investedTimeout: number;
  meanHpLeftShare: number; challengeMetGivenKo: number; waveClearRates: number[];
  lethalityWall: boolean; loss: number;
  c1?: CohortEvalMetrics; c2?: CohortEvalMetrics;
  c3?: CohortEvalMetrics | null; c4?: FighterSpreadAudit | null;
  c5?: SlowLearnerAudit | null;
  recommendedTimer?: number | null; stage1JumpScale?: number; stage2Iters?: number; lethalityNote?: string | null;
}
export interface SolveOptions {
  probeRuns?: number; solveRuns?: number; auditRuns?: number; fighterSpreadRuns?: number;
  maxIters?: number; koTolerance?: number; bounds?: TuneBounds; applyStage0Timer?: boolean;
  fullAudit?: boolean; includeSlowCohorts?: boolean;
}
export interface SolveLevelResult {
  levelId: string; name: string; world: number; archetype: StageArchetype;
  oldRuntimeHp: number; oldEffHp: number; stage1JumpHp: number; finalRuntimeHp: number; finalEffHp: number; scale: number;
  oldTimer: number | null; recommendedTimer: number | null; needsTimerFix: boolean; targetKo: number;
  probe: GhostProbeResult; stage2Iters: number; converged: boolean; lethalityWall: boolean; lethalityNote: string | null;
  c1: CohortEvalMetrics; c2: CohortEvalMetrics | null;
  c3: CohortEvalMetrics | null; c4: FighterSpreadAudit | null; c5: SlowLearnerAudit | null;
  best: Rates; tried: Rates[];
}
export interface HpCurveValidation {
  ok: boolean; violations: string[]; breatherWarnings: string[];
  bossEffHp: Record<number, { id: string; runtimeHp: number; effHp: number }>;
}
export interface CampaignSolveReport {
  results: SolveLevelResult[]; scales: Record<string, number>; timers: Record<string, number>;
  curveBefore: HpCurveValidation; curveAfter: HpCurveValidation; projectionAdjustments: string[];
}

// ─── Stage 0: HP & Timer Helpers ────────────────────────────────────────────

export const totalRuntimeHp = (level: LevelDef): number => Math.max(1, level.foes.reduce((sum, f) => sum + f.hp, 0));

export const scaleLevelDefHp = (level: LevelDef, scale: number): LevelDef => ({
  ...level,
  foes: level.foes.map(f => ({ ...f, hp: Math.max(1, Math.round(f.hp * scale)) })),
});

const SPECIAL_MIN_TIMERS: Readonly<Record<string, number>> = { '4-11': 320, '5-5': 360, '5-5B': 360, '5-5C': 360, '4-10': 210, '5-2': 200 };

export const recommendedMinTimer = (level: LevelDef): number | null => {
  const cur = level.rules.timer;
  if (typeof cur !== 'number' || cur <= 0) return null;
  if (level.id in SPECIAL_MIN_TIMERS) return Math.max(cur, SPECIAL_MIN_TIMERS[level.id]);
  const w = worldOf(level), arch = stageArchetype(level), board = level.rules.boardSize ?? 12;
  if (w === 2) return Math.max(cur, arch === 'boss' ? 190 : 160);
  return w >= 3 ? Math.max(cur, arch === 'boss' ? 220 : board >= 18 ? 210 : arch === 'breather' ? 200 : 190) : cur;
};

export const stage0TimerHygiene = (level: LevelDef): Stage0TimerResult => {
  const currentTimer = typeof level.rules.timer === 'number' ? level.rules.timer : null;
  const recommendedTimer = recommendedMinTimer(level);
  const needsTimerFix = currentTimer !== null && recommendedTimer !== null && recommendedTimer > currentTimer;
  return { currentTimer, recommendedTimer, needsTimerFix, adjustedLevel: needsTimerFix ? { ...level, rules: { ...level.rules, timer: recommendedTimer } } : level };
};

// ─── CRN Cohort Evaluation Harness ──────────────────────────────────────────

interface CrnTuple { seed: number; gearedSave: AdventureSave; chase: boolean }

const buildCrnTuples = (level: LevelDef, save: AdventureSave, plan: BuildPlan, runs: number, salt = 0): CrnTuple[] =>
  Array.from({ length: runs }, (_, i) => {
    const seed = seedOf(i, 1000, salt);
    const fighter = plan.fighter && plan.fighter !== 'any' ? plan.fighter : stratifiedFighter(save, i, level);
    return { seed, gearedSave: gearUp(save, { ...plan, fighter }, seed), chase: plan.chaseRecipes !== false };
  });

const runCrnMetrics = (level: LevelDef, tuples: readonly CrnTuple[], bot: BotProfile, relief?: RunReliefOptions) => {
  const runs = Math.max(1, tuples.length);
  const dist: [number, number, number, number] = [0, 0, 0, 0];
  let heartLoss = 0, timeout = 0, hpLeftSum = 0, koCount = 0, challengeOnKo = 0, setsSum = 0, winSetsSum = 0, minWinSets = Infinity, clockSum = 0;
  const totalHp = totalRuntimeHp(level), waveClears = Array(level.foes.length).fill(0), damages: number[] = [];
  const simOpts = relief ? { relief } : undefined;

  for (const t of tuples) {
    const r = simulateRun(level, t.gearedSave, bot, t.seed, undefined, simOpts);
    const st = r.state, won = st.status === 'won', ko = won && st.endReason === 'defeated';
    damages.push(st.totalDamage);
    dist[!won ? 0 : !ko ? 1 : r.stars > 0 ? 3 : 2] += 1;
    setsSum += st.matches;
    if (st.endReason === 'hearts') heartLoss += 1;
    else if (st.endReason === 'survived' || !won) timeout += 1;
    if (ko) {
      koCount += 1; winSetsSum += st.matches;
      if (st.matches < minWinSets) minWinSets = st.matches;
      if (r.stars > 0 || st.challengeMet) challengeOnKo += 1;
    }
    const remLater = level.foes.slice(st.wave + 1).reduce((s, f) => s + f.hp, 0);
    hpLeftSum += Math.min(1, ((ko ? 0 : Math.max(0, st.foeHp)) + remLater) / totalHp);
    clockSum += clockLeftShare(level, st, 0);
    const cleared = ko ? level.foes.length : st.wave;
    for (let w = 0; w < cleared && w < waveClears.length; w++) waveClears[w] += 1;
  }

  const normDist: [number, number, number, number] = [dist[0] / runs, dist[1] / runs, dist[2] / runs, dist[3] / runs];
  const metrics: CohortEvalMetrics = {
    runs, dist: normDist, clearRate: normDist[1] + normDist[2] + normDist[3], koRate: normDist[2] + normDist[3],
    star3Rate: normDist[3], timeoutRate: timeout / runs, heartLoss: heartLoss / runs, meanHpLeftShare: hpLeftSum / runs,
    challengeMetGivenKo: koCount > 0 ? challengeOnKo / koCount : 0, avgSets: setsSum / runs,
    avgWinSets: koCount > 0 ? winSetsSum / koCount : 0, minWinSets: koCount > 0 ? minWinSets : 0,
    meanClockLeftShare: clockSum / runs, waveClearRates: level.foes.length > 1 ? waveClears.map(n => n / runs) : [],
  };
  return { metrics, damages };
};

export const evaluateCohort = (level: LevelDef, spec: CohortRunSpec, runs = 48, salt = 0): CohortEvalMetrics =>
  runCrnMetrics(level, buildCrnTuples(level, spec.save, spec.plan, runs, salt), spec.bot, spec.relief).metrics;

/** Evaluate C5a (unassisted slow non-RPG, standard & Tailwind) and C5b (guided slow learner) on `level`. */
export const evaluateSlowLearnerAudit = (level: LevelDef, runs = 36): SlowLearnerAudit => ({
  c5a: evaluateCohort(level, inexperiencedSlowNonRpg(level), runs, 51),
  c5aTailwind: evaluateCohort(level, inexperiencedSlowNonRpg(level, { tailwind: true }), runs, 52),
  c5b: evaluateCohort(level, guidedSlowLearner(level), runs, 53),
});

export const evaluateFighterSpread = (level: LevelDef, runsPerFighter = 12, opts: { unlockedOnly?: boolean } = {}): FighterSpreadAudit => {
  const perFighter: FighterSpreadRow[] = fighterSpread(level, opts).map(spec => {
    const { metrics: m, damages } = runCrnMetrics(level, buildCrnTuples(level, spec.save, spec.plan, runsPerFighter, 17), spec.bot);
    return {
      fighter: spec.save.selectedFighter, runs: runsPerFighter, koRate: m.koRate, clearRate: m.clearRate,
      timeoutRate: m.timeoutRate, heartLoss: m.heartLoss, avgWinSets: m.avgWinSets,
      meanClockLeftShare: m.meanClockLeftShare, p50Damage: quantile(damages, 0.5),
    };
  });
  const byKo = [...perFighter].sort((a, b) => a.koRate - b.koRate || a.p50Damage - b.p50Damage);
  const p50s = perFighter.map(f => f.p50Damage).filter(d => d > 0);
  return {
    perFighter, weakestFighter: byKo[0]?.fighter ?? '', strongestFighter: byKo[byKo.length - 1]?.fighter ?? '',
    minFighterKo: byKo[0]?.koRate ?? 0, maxFighterKo: byKo[byKo.length - 1]?.koRate ?? 0,
    maxFighterClockLeft: Math.max(0, ...perFighter.map(f => f.meanClockLeftShare)),
    p50DamageRatio: (p50s.length ? Math.max(...p50s) : 1) / Math.max(1, p50s.length ? Math.min(...p50s) : 1),
  };
};

// ─── Stage 1–3: Ghost Probe, Rates & Log-Secant Solver ──────────────────────

const clampScale = (s: number, bounds?: TuneBounds): number => +clamp(s, bounds?.minScale ?? 0.15, bounds?.maxScale ?? 4.0).toFixed(3);

export const ghostProbeLevel = (level: LevelDef, runs = 24, bounds?: TuneBounds, preTuples?: readonly CrnTuple[]): GhostProbeResult => {
  const spec = typicalMaxBelt(level), targets = cohortTargets(level);
  const tuples = preTuples ? preTuples.slice(0, runs) : buildCrnTuples(level, spec.save, spec.plan, runs, 0);
  const probeLevel: LevelDef = { ...level, foes: level.foes.map((f, idx) => ({ ...f, hp: idx === 0 ? 999_999 : Math.max(999_999, f.hp * 20) })) };
  const damages: number[] = [];
  let heartDeaths = 0;
  for (const t of tuples) {
    const r = simulateRun(probeLevel, t.gearedSave, spec.bot, t.seed);
    damages.push(Math.max(1, r.state.totalDamage));
    if (r.state.endReason === 'hearts') heartDeaths += 1;
  }
  const logD = damages.map(Math.log), mu = mean(logD), sigma = Math.max(0.08, sampleStdDev(logD));
  const stage1Hp = Math.max(1, Math.round(Math.exp(mu - invNormalCdf(clamp(targets.c1KoTarget, 0.05, 0.98)) * sigma)));
  return {
    runs: tuples.length, mu, sigma, p10: Math.round(quantile(damages, 0.1)), p50: Math.round(quantile(damages, 0.5)),
    p90: Math.round(quantile(damages, 0.9)), heartLoss: heartDeaths / Math.max(1, tuples.length),
    stage1Hp, stage1Scale: clampScale(stage1Hp / totalRuntimeHp(level), bounds),
  };
};

const buildRatesFromEvals = (
  level: LevelDef, scale: number, c1: CohortEvalMetrics, c2: CohortEvalMetrics, expertStar3: number,
  extras?: Pick<Rates, 'c3' | 'c4' | 'c5' | 'recommendedTimer' | 'stage1JumpScale' | 'stage2Iters'>
): Rates => {
  const t = cohortTargets(level);
  const c1Lethal = c1.heartLoss > 0.6 * (1 - t.c1KoTarget) && c1.koRate < t.c1KoTarget;
  const lethalityNote = c1Lethal
    ? `LETHALITY_WALL: C1 heartLoss=${pct(c1.heartLoss)} > 60% of failure budget (${pct(1 - t.c1KoTarget)}) — inspect hearts/parry.windupMs/hazards`
    : null;
  const loss = Math.abs(c1.koRate - t.c1KoTarget) + Math.max(0, t.c1ClearFloor - c1.clearRate) * 1.5
    + Math.max(0, c1.timeoutRate - t.c1TimeoutCap) * 1.2 + Math.max(0, t.c2KoFloor - c2.koRate)
    + Math.max(0, t.c1Star3Floor - c1.star3Rate) * 0.5 + (c1.koRate === 0 || c1.koRate === 1 ? c1.meanHpLeftShare * 0.005 : 0);

  return {
    scale, bareClear: c1.clearRate, bare: c1.koRate, investedClear: c2.clearRate, invested: c2.koRate,
    investedStar3: c1.star3Rate, expertStar3, investedHeartLoss: c1.heartLoss, investedTimeout: c1.timeoutRate,
    meanHpLeftShare: c1.meanHpLeftShare, challengeMetGivenKo: c1.challengeMetGivenKo, waveClearRates: c1.waveClearRates,
    lethalityWall: c1Lethal, loss, c1, c2, c3: extras?.c3 ?? null,
    c4: extras?.c4 ?? null, c5: extras?.c5 ?? null, recommendedTimer: extras?.recommendedTimer ?? null,
    stage1JumpScale: extras?.stage1JumpScale, stage2Iters: extras?.stage2Iters, lethalityNote,
  };
};

const evalExpertStar3 = (level: LevelDef, c1: CohortEvalMetrics, c2: CohortEvalMetrics, runs: number): number =>
  worldOf(level) === 1 || !!level.isBoss || c1.star3Rate < cohortTargets(level).c1Star3Floor
    ? evaluateCohort(level, investedMaxBelt(level, { bot: BOTS.expert }), Math.max(16, Math.round(runs / 3)), 2).star3Rate
    : c2.star3Rate;

export const ratesAt = (level: LevelDef, scale: number, runs = 48): Rates => {
  const scaled = scaleLevelDefHp(level, scale);
  const c1 = evaluateCohort(scaled, typicalMaxBelt(scaled), runs, 0);
  const c2 = evaluateCohort(scaled, investedMaxBelt(scaled), runs, 1);
  return buildRatesFromEvals(level, scale, c1, c2, evalExpertStar3(scaled, c1, c2, runs));
};

export const solveLevelHp = (level: LevelDef, opts: SolveOptions = {}): SolveLevelResult => {
  const probeRuns = opts.probeRuns ?? 24, solveRuns = opts.solveRuns ?? 48, auditRuns = opts.auditRuns ?? solveRuns;
  const maxIters = Math.max(1, opts.maxIters ?? 4), koTol = opts.koTolerance ?? 0.025;
  const bounds: TuneBounds = { minScale: opts.bounds?.minScale ?? 0.15, maxScale: opts.bounds?.maxScale ?? 4.0 };
  const stage0 = stage0TimerHygiene(level);
  const workLevel = (opts.applyStage0Timer ?? true) ? stage0.adjustedLevel : level;
  const targets = cohortTargets(workLevel), targetKo = targets.c1KoTarget;

  const c1Spec = typicalMaxBelt(workLevel);
  const c1AllTuples = buildCrnTuples(workLevel, c1Spec.save, c1Spec.plan, Math.max(probeRuns, solveRuns, auditRuns), 0);
  const solveTuples = c1AllTuples.slice(0, solveRuns);
  const probe = ghostProbeLevel(workLevel, probeRuns, bounds, c1AllTuples);

  const loX = Math.log(bounds.minScale!), hiX = Math.log(bounds.maxScale!);
  const phiTarget = Math.max(0.05, normPdf(invNormalCdf(clamp(targetKo, 0.05, 0.98))));
  const lethalFloorX = Math.log(Math.max(bounds.minScale!, 0.35));

  interface Step { x: number; scale: number; f: number; c1: CohortEvalMetrics }
  const evals: Step[] = [], seenScales = new Set<number>();
  const bracket: { lo: Step | null; hi: Step | null } = { lo: null, hi: null };
  let stage2Lethality = false;

  const evalX = (rawX: number): Step => {
    const scale = clampScale(Math.exp(clamp(rawX, loX, hiX)), bounds);
    const c1 = runCrnMetrics(scaleLevelDefHp(workLevel, scale), solveTuples, c1Spec.bot).metrics;
    const step: Step = { x: Math.log(scale), scale, f: c1.koRate - targetKo, c1 };
    evals.push(step); seenScales.add(scale);
    if (step.f > 0 && (!bracket.lo || step.x > bracket.lo.x)) bracket.lo = step;
    if (step.f < 0 && (!bracket.hi || step.x < bracket.hi.x)) bracket.hi = step;
    if (c1.heartLoss > 0.6 * (1 - targetKo) && c1.koRate < targetKo) stage2Lethality = true;
    return step;
  };

  let cur = evalX(Math.log(probe.stage1Scale)), converged = Math.abs(cur.f) <= koTol;
  let prev: Step | null = null, loStalls = 0, hiStalls = 0;

  while (!converged && evals.length < maxIters) {
    if (stage2Lethality && cur.f < 0 && cur.scale <= Math.max(bounds.minScale!, 0.35)) break;
    let nextX = cur.x + clamp((cur.f * probe.sigma) / phiTarget, -0.35, 0.35);
    if (evals.length > 1 && prev) {
      let fPrev = prev.f;
      if (bracket.lo && bracket.hi && ((prev === bracket.lo && loStalls >= 2) || (prev === bracket.hi && hiStalls >= 2))) fPrev *= 0.5;
      const df = cur.f - fPrev, dx = cur.x - prev.x;
      const secX = Math.abs(df) >= 0.02 && Math.abs(dx) >= 1e-4 ? cur.x - cur.f * (dx / df) : NaN;
      if (bracket.lo && bracket.hi) nextX = Number.isFinite(secX) && secX > bracket.lo.x + 1e-3 && secX < bracket.hi.x - 1e-3 ? secX : 0.5 * (bracket.lo.x + bracket.hi.x);
      else if (Number.isFinite(secX) && Math.abs(secX - cur.x) <= 0.4) nextX = secX;
    }
    if (stage2Lethality && nextX < lethalFloorX) nextX = lethalFloorX;
    if (seenScales.has(clampScale(Math.exp(clamp(nextX, loX, hiX)), bounds))) {
      if (!bracket.lo || !bracket.hi) break;
      nextX = 0.5 * (bracket.lo.x + bracket.hi.x);
      if (seenScales.has(clampScale(Math.exp(nextX), bounds))) break;
    }
    const pLo = bracket.lo, pHi = bracket.hi;
    prev = cur; cur = evalX(nextX);
    loStalls = bracket.lo === pLo && bracket.lo !== null ? loStalls + 1 : 0;
    hiStalls = bracket.hi === pHi && bracket.hi !== null ? hiStalls + 1 : 0;
    if (Math.abs(cur.f) <= koTol) converged = true;
  }

  const bestStep = evals.reduce((a, b) =>
    Math.abs(b.f) < Math.abs(a.f) - 1e-9 || (Math.abs(Math.abs(b.f) - Math.abs(a.f)) <= 1e-9 && Math.abs(b.scale - 1) < Math.abs(a.scale - 1)) ? b : a
  );
  const finalLevel = scaleLevelDefHp(workLevel, bestStep.scale);
  const c1Audit = auditRuns === solveRuns ? bestStep.c1 : runCrnMetrics(finalLevel, c1AllTuples.slice(0, auditRuns), c1Spec.bot).metrics;
  const doAudit = opts.fullAudit ?? true;
  const c2Audit = doAudit ? evaluateCohort(finalLevel, investedMaxBelt(finalLevel), auditRuns, 1) : null;
  const c3Audit = doAudit ? evaluateCohort(finalLevel, slowerHuman(finalLevel), Math.min(auditRuns, 36), 4) : null;
  const c4Audit = doAudit ? evaluateFighterSpread(finalLevel, opts.fighterSpreadRuns ?? 10, { unlockedOnly: true }) : null;
  const c5Audit = opts.includeSlowCohorts ? evaluateSlowLearnerAudit(finalLevel, Math.min(auditRuns, 36)) : null;
  const expertStar3 = c2Audit ? evalExpertStar3(finalLevel, c1Audit, c2Audit, auditRuns) : c1Audit.star3Rate;

  const meta = { recommendedTimer: stage0.recommendedTimer, stage1JumpScale: probe.stage1Scale, stage2Iters: evals.length };
  const bestRates = buildRatesFromEvals(workLevel, bestStep.scale, c1Audit, c2Audit ?? c1Audit, expertStar3, { ...meta, c3: c3Audit, c4: c4Audit, c5: c5Audit });

  return {
    levelId: level.id, name: level.name, world: worldOf(level), archetype: targets.archetype,
    oldRuntimeHp: totalRuntimeHp(level), oldEffHp: effectiveLevelHp(level), stage1JumpHp: probe.stage1Hp,
    finalRuntimeHp: totalRuntimeHp(finalLevel), finalEffHp: effectiveLevelHp(finalLevel), scale: bestStep.scale,
    oldTimer: stage0.currentTimer, recommendedTimer: stage0.recommendedTimer, needsTimerFix: stage0.needsTimerFix,
    targetKo, probe, stage2Iters: evals.length, converged, lethalityWall: bestRates.lethalityWall, lethalityNote: bestRates.lethalityNote ?? null,
    c1: c1Audit, c2: c2Audit, c3: c3Audit, c4: c4Audit, c5: c5Audit, best: bestRates,
    tried: evals.map(ev => buildRatesFromEvals(workLevel, ev.scale, ev.c1, c2Audit ?? ev.c1, expertStar3, meta)),
  };
};

// ─── Effective HP, Curve Validation & Bounded Isotonic Projection ───────────

export const effectiveLevelHp = (level: LevelDef): number =>
  level.foes.reduce((sum, f) => sum + f.hp / (createFoe(f).foe.getStatModifiers().pointsMultiplier || 1), 0);

const worldMainGroups = (levels: readonly LevelDef[]) =>
  [1, 2, 3, 4, 5].flatMap(w => {
    const main = levels.filter(l => worldOf(l) === w && !l.branchOf && l.starRule?.kind !== 'accuracy');
    const bosses = main.filter(l => l.isBoss), nonBoss = main.filter(l => !l.isBoss);
    return bosses[0] && nonBoss.length ? [{ w, bosses, boss: bosses[0], nonBoss }] : [];
  });

export const validateCampaignHpCurve = (levels: readonly LevelDef[], opts: { strictBreathers?: boolean } = {}): HpCurveValidation => {
  const violations: string[] = [], breatherWarnings: string[] = [];
  const effById = new Map(levels.map(l => [l.id, effectiveLevelHp(l)])), levelById = new Map(levels.map(l => [l.id, l]));
  const bossEffHp: HpCurveValidation['bossEffHp'] = {};

  for (const { w, bosses, boss, nonBoss } of worldMainGroups(levels)) {
    const bEff = effById.get(boss.id)!;
    bossEffHp[w] = { id: boss.id, runtimeHp: boss.foes.reduce((s, f) => s + f.hp, 0), effHp: bEff };
    const effs = nonBoss.map(l => effById.get(l.id)!), med = median(effs), maxNB = Math.max(...effs), minNB = Math.min(...effs);
    const byEff = (pool: readonly LevelDef[], val: number) => pool.find(l => effById.get(l.id) === val)!;

    for (const wb of bosses) {
      const wbEff = effById.get(wb.id)!;
      if (wbEff < 1.15 * med) violations.push(`World ${w} Boss ${wb.id} effHp (${Math.round(wbEff)}) < 1.15× world median (${Math.round(med)}, min ${Math.round(1.15 * med)})`);
      if (wbEff < 0.85 * maxNB) violations.push(`World ${w} Boss ${wb.id} effHp (${Math.round(wbEff)}) < 0.85× max non-boss ${byEff(nonBoss, maxNB).id} (${Math.round(maxNB)}, min ${Math.round(0.85 * maxNB)})`);
      if (w > 1 && bossEffHp[w - 1] && wbEff <= bossEffHp[w - 1].effHp) violations.push(`World ${w} Boss ${wb.id} effHp (${Math.round(wbEff)}) <= World ${w - 1} Boss ${bossEffHp[w - 1].id} (${Math.round(bossEffHp[w - 1].effHp)})`);
    }
    const clampPool = w === 1 ? nonBoss.filter(l => l.rules.attributes.length >= 3) : nonBoss;
    if (clampPool.length >= 2) {
      const cEffs = clampPool.map(l => effById.get(l.id)!), cMax = Math.max(...cEffs), cMin = Math.min(...cEffs);
      if (cMax / Math.max(1, cMin) > 3.5) {
        violations.push(`World ${w} intra-world effHp spread too wide: ${byEff(clampPool, cMax).id} (${Math.round(cMax)}) / ${byEff(clampPool, cMin).id} (${Math.round(cMin)}) = ${(cMax / Math.max(1, cMin)).toFixed(2)}× (> 3.5×)`);
      }
    }
    if (w === 1 && minNB > 0 && maxNB > bEff * 1.15) violations.push(`World 1 non-boss ${byEff(nonBoss, maxNB).id} effHp (${Math.round(maxNB)}) exceeds Boss ${boss.id} (${Math.round(bEff)})`);

    const stdMain = nonBoss.filter(l => !BREATHER_LEVEL_IDS.has(l.id));
    if (stdMain.length) {
      const stdMed = median(stdMain.map(l => effById.get(l.id)!));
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
  for (const l of levels) {
    const parent = l.branchOf ? levelById.get(l.branchOf) : undefined;
    if (!parent?.branchOf) continue;
    const lEff = effById.get(l.id)!, pEff = effById.get(parent.id)!;
    if (lEff < 0.5 * pEff) violations.push(`Chained elite ${l.id} effHp (${Math.round(lEff)}) < 0.50× parent ${parent.id} (${Math.round(pEff)})`);
  }
  return { ok: violations.length === 0, violations, breatherWarnings, bossEffHp };
};

export const projectCampaignHpCurve = (levels: readonly LevelDef[], scales: Readonly<Record<string, number>>) => {
  const out: Record<string, number> = { ...scales }, adjustments: string[] = [];
  const baseEff = new Map(levels.map(l => [l.id, effectiveLevelHp(l)])), levelById = new Map(levels.map(l => [l.id, l]));
  const effOf = (id: string) => (baseEff.get(id) ?? 1) * (out[id] ?? 1);
  const adjust = (id: string, targetEff: number, label: string) => {
    const base = baseEff.get(id) ?? 0;
    if (base <= 0) return;
    const next = +(targetEff / base).toFixed(3);
    adjustments.push(`${id}: ${label} ×${(out[id] ?? 1).toFixed(3)} -> ×${next.toFixed(3)}`);
    out[id] = next;
  };

  let prevBossEff = 0;
  for (const { bosses, boss, nonBoss } of worldMainGroups(levels)) {
    const stdMain = nonBoss.filter(l => !BREATHER_LEVEL_IDS.has(l.id));
    if (stdMain.length) {
      const cap = median(stdMain.map(l => effOf(l.id))) * 0.9;
      for (const br of nonBoss.filter(l => BREATHER_LEVEL_IDS.has(l.id))) if (effOf(br.id) > cap) adjust(br.id, cap, 'breather cap');
    }
    const effs = nonBoss.map(l => effOf(l.id));
    const minBoss = Math.max(prevBossEff * 1.05, median(effs) * 1.18, Math.max(...effs) * 0.88);
    for (const wb of bosses) {
      if (effOf(wb.id) < minBoss) adjust(wb.id, minBoss, 'boss curve floor');
    }
    prevBossEff = effOf(boss.id);
  }
  for (const l of levels) {
    const parent = l.branchOf ? levelById.get(l.branchOf) : undefined;
    if (parent?.branchOf && effOf(l.id) < effOf(parent.id) * 0.52) adjust(l.id, effOf(parent.id) * 0.52, 'chained elite floor');
  }
  return { scales: out, adjustments };
};

// ─── Batch Solver, Formatting, Source Patchers & CLI ────────────────────────

export const WIDE = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16];
export const COARSE = [0.7, 0.85, 1, 1.2, 1.45];
export const FINE = [0.92, 1.08];

export const tuneLevel = (level: LevelDef, runs = 48, wide = false, bounds?: TuneBounds) => {
  const solve = solveLevelHp(level, {
    probeRuns: Math.min(24, Math.max(12, Math.round(runs / 2))), solveRuns: runs, auditRuns: runs, maxIters: 4,
    bounds: { minScale: bounds?.minScale ?? (wide ? 0.08 : 0.15), maxScale: bounds?.maxScale ?? (wide ? 16.0 : 4.0) },
    applyStage0Timer: true, fullAudit: true,
  });
  return { best: solve.best, tried: solve.tried, solve };
};

export const solveCampaign = (levels: readonly LevelDef[] = LEVELS, opts: SolveOptions & { onlyIds?: readonly string[]; projectCurve?: boolean } = {}): CampaignSolveReport => {
  const onlySet = opts.onlyIds?.length ? new Set(opts.onlyIds) : null;
  const results: SolveLevelResult[] = [], rawScales: Record<string, number> = {}, timers: Record<string, number> = {};
  for (const level of levels) {
    if (level.starRule?.kind === 'accuracy' || (onlySet && !onlySet.has(level.id))) continue;
    const res = solveLevelHp(level, opts);
    results.push(res); rawScales[level.id] = res.scale;
    if (res.needsTimerFix && res.recommendedTimer !== null) timers[level.id] = res.recommendedTimer;
  }
  const curveBefore = validateCampaignHpCurve(levels);
  const projected = opts.projectCurve !== false && !onlySet ? projectCampaignHpCurve(levels, rawScales) : { scales: rawScales, adjustments: [] };
  const projectedLevels = levels.map(l => {
    const s = projected.scales[l.id] ?? 1, t = timers[l.id];
    const scaled = s !== 1 ? scaleLevelDefHp(l, s) : l;
    return t !== undefined ? { ...scaled, rules: { ...scaled.rules, timer: t } } : scaled;
  });
  return { results, scales: projected.scales, timers, curveBefore, curveAfter: validateCampaignHpCurve(projectedLevels, { strictBreathers: true }), projectionAdjustments: projected.adjustments };
};

export const formatSolveReport = (report: CampaignSolveReport): string => {
  const hasC5 = report.results.some(r => Boolean(r.c5));
  const headers = [
    'Level', 'Arch', 'Old HP', 'Jump HP', 'Final HP', 'ΔHP', 'Timer', 'Iters', 'C1 KO (Tgt)', 'C1 1★', 'C2 KO', 'C3 5s', 'C4 Spread',
    ...(hasC5 ? ['C5a', 'C5a+TW', 'C5b'] : []),
    'Flags',
  ];
  const aligns = [
    'l', 'l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r',
    ...(hasC5 ? ['r', 'r', 'r'] : []),
    'l',
  ] as ('l' | 'r')[];
  const lines = mdTable(
    headers,
    report.results.map(r => {
      const s = report.scales[r.levelId] ?? r.scale;
      const timer = r.oldTimer === null ? 'moves' : r.needsTimerFix && r.recommendedTimer ? `${r.oldTimer}s→${r.recommendedTimer}s` : `${r.oldTimer}s`;
      const c4 = r.c4 ? `${pct(r.c4.minFighterKo)}–${pct(r.c4.maxFighterKo)} (${r.c4.p50DamageRatio.toFixed(2)}×)` : 'n/a';
      const flags = [r.lethalityWall ? 'LETHALITY_WALL' : '', !r.converged ? 'UNCONVERGED' : ''].filter(Boolean).join(', ') || '—';
      return [
        r.levelId, r.archetype, r.oldRuntimeHp, r.stage1JumpHp, Math.round(r.oldRuntimeHp * s), signed((s - 1) * 100, 0, '%'),
        timer, r.stage2Iters, `${pct(r.c1.koRate)} (${pct(r.targetKo)})`, pct(r.c1.clearRate), pct(r.c2?.koRate), pct(r.c3?.koRate), c4,
        ...(hasC5 ? [r.c5 ? pct(r.c5.c5a.koRate) : 'n/a', r.c5 ? pct(r.c5.c5aTailwind.koRate) : 'n/a', r.c5 ? pct(r.c5.c5b.koRate) : 'n/a'] : []),
        flags,
      ];
    }),
    aligns
  );
  if (report.projectionAdjustments.length) lines.push('', 'Curve projection adjustments:', ...report.projectionAdjustments.map(a => `- ${a}`));
  if (report.curveAfter.violations.length) lines.push('', 'Remaining HP curve violations:', ...report.curveAfter.violations.map(v => `- ${v}`));
  return lines.join('\n');
};

const patchLevelChunk = (source: string, levelId: string, fn: (chunk: string) => string): string => {
  const start = source.indexOf(`id: '${levelId}',`);
  if (start < 0) throw new Error(`Level ${levelId} not found in levels.ts`);
  const next = source.indexOf("id: '", start + 5), end = next < 0 ? source.length : next;
  return source.slice(0, start) + fn(source.slice(start, end)) + source.slice(end);
};

export const scaleLevelHp = (source: string, levelId: string, scale: number): string =>
  patchLevelChunk(source, levelId, c => c.replace(/\bhp: (\d+)/g, (_m, hp: string) => `hp: ${Math.max(1, Math.round(Number(hp) * scale))}`));

export const setLevelTimer = (source: string, levelId: string, runtimeTimerSec: number, isWorld1 = levelId.startsWith('1-')): string =>
  patchLevelChunk(source, levelId, chunk => {
    if (!/\btimer: \d+/.test(chunk)) throw new Error(`Level ${levelId} has no timer: field in levels.ts`);
    return chunk.replace(/\btimer: \d+/, `timer: ${Math.max(10, Math.round(isWorld1 ? runtimeTimerSec : runtimeTimerSec / LONG_ROUNDS.timer))}`);
  });

const runTunerCli = (): void => {
  const fs = require('fs') as typeof import('fs'), path = require('path') as typeof import('path'), argv = process.argv.slice(2);
  let onlyIds: string[] | undefined, runs = 48, fullAudit = true, includeSlowCohorts = false, write = false, outPath: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === '--only' && argv[i + 1]) onlyIds = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
    else if (t === '--runs' && argv[i + 1]) runs = Math.max(8, Number(argv[++i]) || 48);
    else if (t === '--no-audit') fullAudit = false;
    else if (t === '--audit') fullAudit = true;
    else if (t === '--slow') includeSlowCohorts = true;
    else if (t === '--write') write = true;
    else if (t === '--out' && argv[i + 1]) outPath = path.resolve(argv[++i]);
  }
  const report = solveCampaign(LEVELS, { onlyIds, solveRuns: runs, auditRuns: runs, fullAudit, includeSlowCohorts });
  console.log(formatSolveReport(report));
  if (outPath) { fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8'); console.error(`Wrote solver report to ${outPath}`); }
  if (write) {
    const levelsFile = path.resolve(__dirname, '..', 'data', 'levels.ts');
    let src = fs.readFileSync(levelsFile, 'utf8');
    for (const [id, scale] of Object.entries(report.scales)) if (Math.abs(scale - 1) >= 0.005) src = scaleLevelHp(src, id, scale);
    for (const [id, timer] of Object.entries(report.timers)) src = setLevelTimer(src, id, timer);
    fs.writeFileSync(levelsFile, src, 'utf8'); console.error(`Updated ${levelsFile}`);
  }
};

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) runTunerCli();
