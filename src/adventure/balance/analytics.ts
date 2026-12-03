/**
 * Extended balance analytics, Synergy Graph combo discovery & fun/uniqueness telemetry.
 *
 * Complements `lab.ts` (fast guardrails) with deep multi-factor measurements:
 *  - `pressureBench`: real World 4–5 combat conditions (Shading Surge + Bombs + Snares + Set-Parry)
 *  - `measureWeaponsExtended`: 64 weapons across stages, Pressure lift, 6-window
 *    endgame DPM trajectories, Base-vs-Mult damage share (target >= 60% base),
 *    Synergy Graph score, Set-hit skewness (γ₁), pop-off multiples,
 *    8D behavioral fingerprints, cosine nearest neighbors & MAP-Elites 6×6 niche grid
 *  - `measurePairSynergyMatrix`: all C(64,2) = 2,016 Synergy Graph weapon pairs
 *    + complete 192-evolution Per-Weapon 3-Evolution Suite (`withinWeaponRank` 1..3)
 *  - `measureFighterMatrix`: all 6 fighters across star budgets (0★ / 60★ / 160★)
 *    and the complete 6 × 64 fighter-weapon affinity & anti-synergy matrix
 *  - `measureCoveringArrayShapley`: stratified 5-weapon + tree endgame
 *    builds (no Power scaling), Ridge-regression Shapley attribution & Base-vs-Mult fan curves
 *  - `measureCampaignSuspense`: campaign-wide Bare vs Invested knockout curves, timer/heart
 *    margins & Bayesian outcome-entropy suspense
 */
import type { AttributeName, CharacterName } from '@/types';
import type { AdventureSave, LevelDef, SynergyAttrId } from '../types';
import { LEVELS, getLevel } from '../data/levels';
import { FIGHTERS } from '../data/fighters';
import { WEAPON_EVOLUTIONS } from '../data/evolutions';
import { TREE_BUDGET } from '../data/skillTrees';
import { WEAPON_ROLES, weaponRole, type WeaponRole } from '../data/weaponRoles';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '../data/armory';
import { PARRY_RULES } from '../data/parry';
import { SYNERGY_ATTR_IDS, beltSynergyOverlap, getWeaponSynergyProfile } from '../data/synergy';
import { SPIRE_CLASH_PAIRS } from '@/spire/engine/bridge';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, weaponStatLines } from '../data/weaponStats';
import { WEAPON_GROWTH } from '../data/weaponGrowth';
import { createMaxedSave } from '../progress';
import { BOTS, simulateRun } from '../engine/bot';
import {
  barePlan,
  buyTree,
  campaignSave,
  investedPlan,
  isTrial,
  PUZZLE_CHARMS,
  starTargets,
  winTargets,
  worldOf,
  type BuildPlan,
} from '../engine/botBuilds';
import { createRng } from '../engine/rng';
import {
  benches,
  evolutionLifts,
  inBuild,
  mean,
  median,
  normalizeWeaponPair,
  play,
  scaleBench,
  solo,
  type Bench,
  type EvolutionLift,
} from './lab';
import { BALANCE_TARGETS, PARTNER_WEAPONS, TIERS, type Tier } from './targets';
import pkg from '../../../package.json';

const seedOf = (i: number) => 1000 + i * 7919;

const maxGearFields = (): Pick<
  AdventureSave,
  'armory' | 'stars' | 'completedBounties' | 'legacyWeaponTiers' | 'weaponTuning' | 'upgrades'
> => {
  const armory = [...ALL_ARMORY_WEAPON_IDS];
  return {
    armory,
    // World 1 & World 2 boss clears unlock 4th & 5th weapon slots; charm_belt: 1 adds optional 6th slot
    stars: { '1-10': 1, '2-10': 1 },
    completedBounties: [],
    upgrades: { charm_belt: 1 },
    legacyWeaponTiers: Object.fromEntries(armory.map(id => [id, MAX_WEAPON_LEVEL - 1])),
    weaponTuning: Object.fromEntries(
      armory.map(id => {
        const lines = weaponStatLines(getArmoryWeapon(id)!, { level: MAX_WEAPON_LEVEL, tuning: {} });
        return [id, Object.fromEntries(lines.filter(l => l.tunable).map(l => [l.key, MAX_TUNING_TIER]))];
      })
    ),
  };
};

const BASE_TRAITS: AttributeName[] = ['shape', 'color', 'number'];

let pressureCached: Bench | null = null;

/**
 * Real World 4–5 pressure bench: 3 base traits + Shading Surge (45s calm → 15s 4-trait ×1.8 +12 base surge)
 * + active level hazards (time bombs & snares) + explicit representative Set-Parry + 8 hearts + 150s timer
 * on an unkillable foe. Captures survival, grace, heal, hazard-clearing, parry, and surge-window burst value
 * that a calm 5-trait dummy bench cannot see.
 */
export const pressureBench = (): Bench => {
  if (pressureCached) return pressureCached;
  const ref = getLevel('4-4');
  const level: LevelDef = {
    ...ref,
    foes: [
      {
        name: 'Pressure Dummy',
        icon: ref.foes[0].icon,
        hp: 1e7,
        parry: {
          attackName: 'Pressure Strike',
          icon: 'lorc/sword-clash',
          counter: { kind: 'exact_same', count: 2 },
          cooldownMs: 14000,
          windupMs: 16000,
          perfectWindowMs: PARRY_RULES.perfectWindowMs,
          penalty: 'heart',
        },
      },
    ],
    rules: {
      ...ref.rules,
      attributes: [...BASE_TRAITS],
      boardSize: undefined,
      shadingSurge: true,
      hazards: { timeBombs: { every: 9, seconds: 14 }, snares: { every: 7 } },
      moves: undefined,
      timer: 150,
      hearts: 8,
    },
    challenge: { kind: 'noMistakes' },
  };
  const base = {
    ...createMaxedSave(),
    armory: [...ALL_ARMORY_WEAPON_IDS],
    skillNodes: {},
    charms: [],
  } as AdventureSave;
  pressureCached = {
    id: 'late',
    label: '3 traits + Shading Surge + Bombs/Snares + Set-Parry, level-5 tuned gear',
    level,
    save: { ...base, ...maxGearFields() },
  };
  return pressureCached;
};

// ─── Statistical & Linear Algebra Helpers ───────────────────────────────────

const percentile = (xs: readonly number[], p: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.floor((s.length - 1) * p)));
  return s[idx];
};

const stdDev = (xs: readonly number[]): number => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map(x => (x - m) ** 2)));
};

/** Fisher-Pearson standardized third central moment (γ₁): positive = thrilling pop-off tail. */
export const skewness = (xs: readonly number[]): number => {
  if (xs.length < 3) return 0;
  const m = mean(xs);
  const sd = stdDev(xs);
  if (sd < 1e-9) return 0;
  return mean(xs.map(x => ((x - m) / sd) ** 3));
};

/** Solve (XᵀX + λI)β = Xᵀy via Gaussian elimination with partial pivoting (intercept unpenalized at col 0). */
export const solveRidge = (X: readonly (readonly number[])[], y: readonly number[], lambda: number): number[] => {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  if (!n || !p) return [];
  const A: number[][] = Array.from({ length: p }, () => Array(p + 1).fill(0));
  for (let r = 0; r < n; r++) {
    const row = X[r];
    const yr = y[r];
    for (let i = 0; i < p; i++) {
      const xi = row[i];
      if (xi === 0) continue;
      A[i][p] += xi * yr;
      for (let j = i; j < p; j++) {
        if (row[j] !== 0) A[i][j] += xi * row[j];
      }
    }
  }
  for (let i = 0; i < p; i++) {
    for (let j = 0; j < i; j++) A[i][j] = A[j][i];
    if (i > 0) A[i][i] += lambda;
  }
  for (let col = 0; col < p; col++) {
    let pivot = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    if (pivot !== col) [A[col], A[pivot]] = [A[pivot], A[col]];
    const diag = Math.abs(A[col][col]) < 1e-12 ? 1e-12 : A[col][col];
    for (let j = col; j <= p; j++) A[col][j] /= diag;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      if (factor === 0) continue;
      for (let j = col; j <= p; j++) A[r][j] -= factor * A[col][j];
    }
  }
  return A.map(row => row[p]);
};

// ─── 1. Extended 64-Weapon Telemetry + 8D Fingerprints + MAP-Elites ─────────

export const SNOWBALL_WINDOWS_MS = [30000, 60000, 90000, 120000, 150000, 180000] as const;

export interface BehaviorVector8D {
  /** Share of bonus damage coming from direct weapon/rule strikes vs card points */
  directShare: number;
  /** Collateral cards destroyed per Set (explosions, lasers, fire, ricochet, links) */
  collateralRate: number;
  /** Clock extension + freeze shift relative to unarmed fight duration */
  tempoShift: number;
  /** Survival & heart preservation delta under Pressure hazards */
  safetyLift: number;
  /** Set cadence speedup (Sets/min vs unarmed baseline) */
  cadenceSpeedup: number;
  /** Pop-off burstiness (log(1 + max(0, γ₁)) + biggestHit share) */
  burstSkew: number;
  /** Late-fight vs opening-window acceleration + growth stacks */
  rampSlope: number;
  /** Skill expression slope: log(expertLate / noviceLate) */
  skillLean: number;
}

export interface WeaponExtendedRow {
  id: string;
  name: string;
  role: WeaponRole;
  partner: boolean;
  growthWhat: string;
  growthGives: string;
  synergyProduces: readonly SynergyAttrId[];
  synergyConsumes: readonly SynergyAttrId[];
  /** Dummy solo lifts across stages & skill tiers */
  earlyAvg: number;
  earlyMin: number;
  earlyMax: number;
  midAvg: number;
  lateNovice: number;
  lateAvg: number;
  lateExpert: number;
  audienceLean: number;
  deadShare: number;
  /** Restricted-play value inside 5-weapon builds */
  inBuildLift: number;
  /** Realistic World 4–5 Pressure + Shading Surge + Hazards lift & survival */
  pressureNovice: number;
  pressureAvg: number;
  pressureSurvivalGain: number;
  /** 3-minute endgame DPM trajectory (6 × 30s buckets normalized to unarmed start DPM) */
  snowballCurve: number[];
  /** Last-30s DPM ÷ Unarmed Last-30s DPM (Synergy + Evolution scaling, no Power) */
  endDpmMultiple: number;
  /** Weapon's own Last-30s DPM ÷ First-30s DPM */
  snowballAccel: number;
  /** Share of Set damage coming from pre-multiplier additive base (target >= 0.60) */
  baseDamageShare: number;
  /** Mean total Synergy Graph score accumulated over a 3-minute fight */
  meanSynergyScore: number;
  meanGrowthStacks: number;
  meanEvosTriggered: number;
  /** Fun & excitement distribution metrics */
  setSkewness: number;
  popOffMultiple: number;
  p95ToMedianHit: number;
  /** 8D behavioral uniqueness & MAP-Elites coordinates */
  behavior: BehaviorVector8D;
  nearestNeighborId: string;
  nearestNeighborName: string;
  nearestNeighborDist: number;
  uniquenessScore: number;
  /** [-1..1] Sustained Control (-) ↔ Spike/Collateral Burst (+) */
  styleAxis: number;
  /** [-1..1] Passive Comfort/Safety (-) ↔ Active Hunt/Skill Scaling (+) */
  agencyAxis: number;
  nicheCell: [number, number];
}

export interface NicheCellSummary {
  col: number;
  row: number;
  styleLabel: string;
  agencyLabel: string;
  weapons: { id: string; name: string; role: WeaponRole; score: number }[];
  eliteId: string | null;
}

export interface WeaponExtendedSuite {
  baselineStartDpm: number;
  baselineEndDpm: number;
  baselineSnowballCurve: number[];
  meanBaseDamageShare: number;
  weapons: WeaponExtendedRow[];
  nicheGrid: NicheCellSummary[];
  nicheCoverage: number;
}

interface RawTraceStats {
  dpmBuckets: number[];
  startDpm: number;
  endDpm: number;
  baseDamageShare: number;
  synergyScore: number;
  evosTriggered: number;
  growthStacks: number;
  elapsedMs: number;
  matches: number;
  setDamages: number[];
  biggestHit: number;
  totalDamage: number;
  collateralPerSet: number;
  directShare: number;
}

const traceScaleFight = (
  charms: readonly string[],
  runs: number,
  tier: Tier = 'average',
  extraSave: Partial<AdventureSave> = {}
): RawTraceStats => {
  const sb = scaleBench();
  const save: AdventureSave = { ...sb.save, ...extraSave, charms: [...charms] };
  const bucketSums = Array(SNOWBALL_WINDOWS_MS.length).fill(0);
  let startSum = 0;
  let endSum = 0;
  let synergySum = 0;
  let evoSum = 0;
  let growthSum = 0;
  let elapsedSum = 0;
  let matchSum = 0;
  let bigSum = 0;
  let totalSum = 0;
  let collateralSum = 0;
  let directDmgSum = 0;
  let bonusDmgSum = 0;
  let baseDmgTotal = 0;
  let setDmgTotal = 0;
  const allSetHits: number[] = [];

  for (let i = 0; i < runs; i++) {
    const { state } = simulateRun(sb.level, save, BOTS[tier], seedOf(i), undefined, { skipPicks: true });
    for (let b = 0; b < SNOWBALL_WINDOWS_MS.length; b++) {
      const lo = b === 0 ? 0 : SNOWBALL_WINDOWS_MS[b - 1];
      const hi = SNOWBALL_WINDOWS_MS[b];
      const dmg = state.log.filter(e => e.t >= lo && e.t < hi).reduce((a, e) => a + e.damage, 0);
      bucketSums[b] += dmg * 2; // 30s -> per minute
    }
    const endFrom = Math.max(0, state.elapsedMs - 30000);
    const endWinMs = Math.max(1000, state.elapsedMs - endFrom);
    const startWinMs = Math.max(1000, Math.min(30000, state.elapsedMs));
    startSum += state.log.filter(e => e.t < 30000).reduce((a, e) => a + e.damage, 0) * (60000 / startWinMs);
    endSum += state.log.filter(e => e.t >= endFrom).reduce((a, e) => a + e.damage, 0) * (60000 / endWinMs);
    synergySum += Object.values(state.synergy ?? {}).reduce((a, b) => a + b, 0);
    evoSum += state.evolutionsTriggered;
    growthSum += Object.values(state.growth).reduce((a, v) => a + v.stacks, 0);
    elapsedSum += state.elapsedMs;
    matchSum += state.matches;
    bigSum += state.biggestHit;
    totalSum += state.totalDamage;

    let runCollateral = 0;
    for (const e of state.log) {
      if (e.kind === 'set' && e.damage > 0) {
        allSetHits.push(e.damage);
        if (e.set) {
          const preMult = Math.max(0, e.set.baseDamageBeforeMult ?? e.set.cards + e.set.flatBonus);
          if (e.setDamage > 0) {
            baseDmgTotal += Math.min(e.setDamage, preMult);
            setDmgTotal += e.setDamage;
          }
          const col = Object.values(e.set.collateral).reduce((a, v) => a + (v ?? 0), 0);
          runCollateral += col;
          const triggered = Math.max(0, e.damage - e.setDamage) + Math.max(0, e.set.flatBonus);
          directDmgSum += triggered;
          bonusDmgSum += triggered + col;
        }
      }
    }
    collateralSum += runCollateral / Math.max(1, state.matches);
  }

  const denom = Math.max(1, runs);
  return {
    dpmBuckets: bucketSums.map(v => v / denom),
    startDpm: startSum / denom,
    endDpm: endSum / denom,
    baseDamageShare: setDmgTotal > 0 ? baseDmgTotal / setDmgTotal : 1,
    synergyScore: synergySum / denom,
    evosTriggered: evoSum / denom,
    growthStacks: growthSum / denom,
    elapsedMs: elapsedSum / denom,
    matches: matchSum / denom,
    setDamages: allSetHits,
    biggestHit: bigSum / denom,
    totalDamage: totalSum / denom,
    collateralPerSet: collateralSum / denom,
    directShare: bonusDmgSum > 0 ? directDmgSum / bonusDmgSum : 0.5,
  };
};

const pressureSample = (charms: readonly string[], tier: Tier, runs: number, over: Partial<AdventureSave> = {}) => {
  const pb = pressureBench();
  const save: AdventureSave = { ...pb.save, ...over, charms: [...charms] };
  const damages: number[] = [];
  let survived = 0;
  let endHearts = 0;
  for (let i = 0; i < runs; i++) {
    const { state } = simulateRun(pb.level, save, BOTS[tier], seedOf(i), undefined, { skipPicks: true });
    damages.push(state.totalDamage);
    if (state.endReason !== 'hearts') survived++;
    endHearts += state.hearts ?? 0;
  }
  const denom = Math.max(1, runs);
  return { meanDamage: mean(damages), survivalRate: survived / denom, meanHearts: endHearts / denom };
};

const STYLE_LABELS = ['Pure Tempo', 'Cadence', 'Balanced Control', 'Hybrid Payoff', 'Heavy Strike', 'Explosive Gamble'];
const AGENCY_LABELS = ['Comfort / Auto', 'Safety Anchor', 'Steady Passive', 'Tactical Read', 'Active Hunt', 'High-Skill Mastery'];

export const measureWeaponsExtended = (runs = 10, buildCount = 10): WeaponExtendedSuite => {
  const bs = benches();
  const armory = bs.late.save.armory;
  const nonPartner = armory.filter(id => !PARTNER_WEAPONS.includes(id));

  const noneEarly = Object.fromEntries(TIERS.map(t => [t, play(bs.early, [], t, runs)])) as Record<Tier, ReturnType<typeof play>>;
  const noneMid = play(bs.mid, [], 'average', runs);
  const noneLate = Object.fromEntries(TIERS.map(t => [t, play(bs.late, [], t, runs)])) as Record<Tier, ReturnType<typeof play>>;

  const pBaseNovice = pressureSample([], 'novice', runs);
  const pBaseAvg = pressureSample([], 'average', runs);
  const baseTrace = traceScaleFight([], runs, 'average');
  const normDpm = Math.max(1, baseTrace.startDpm);

  const prelim: Omit<
    WeaponExtendedRow,
    'nearestNeighborId' | 'nearestNeighborName' | 'nearestNeighborDist' | 'uniquenessScore' | 'styleAxis' | 'agencyAxis' | 'nicheCell'
  >[] = armory.map(id => {
    const w = getArmoryWeapon(id)!;
    const g = WEAPON_GROWTH[id];
    const synProfile = getWeaponSynergyProfile(id);
    const earlyByTier = TIERS.map(t => solo(bs.early, id, t, runs, noneEarly[t]));
    const midLift = solo(bs.mid, id, 'average', runs, noneMid);
    const lateByTier = Object.fromEntries(TIERS.map(t => [t, solo(bs.late, id, t, runs, noneLate[t])])) as Record<Tier, ReturnType<typeof solo>>;
    const buildLift = inBuild(bs.late, id, 'average', Math.max(4, Math.floor(runs / 2)), nonPartner, 5, buildCount);

    const pNovice = pressureSample([id], 'novice', runs);
    const pAvg = pressureSample([id], 'average', runs);
    const trace = traceScaleFight([id], runs, 'average');

    const medHit = Math.max(1, median(trace.setDamages));
    const p95Hit = Math.max(1, percentile(trace.setDamages, 0.95));
    const skew = skewness(trace.setDamages);
    const popOff = trace.biggestHit / medHit;

    const baseRate = baseTrace.matches / Math.max(0.1, baseTrace.elapsedMs / 60000);
    const wepRate = trace.matches / Math.max(0.1, trace.elapsedMs / 60000);
    const audienceLean = lateByTier.expert.ratio / Math.max(0.01, lateByTier.novice.ratio);
    const accel = trace.endDpm / Math.max(1, trace.startDpm);

    const behavior: BehaviorVector8D = {
      directShare: trace.directShare,
      collateralRate: trace.collateralPerSet,
      tempoShift: (trace.elapsedMs - baseTrace.elapsedMs) / 180000,
      safetyLift: (pNovice.survivalRate - pBaseNovice.survivalRate) + 0.15 * (pNovice.meanHearts - pBaseNovice.meanHearts),
      cadenceSpeedup: wepRate / Math.max(0.1, baseRate) - 1,
      burstSkew: Math.log1p(Math.max(0, skew)) + trace.biggestHit / Math.max(1, trace.totalDamage),
      rampSlope: Math.log(Math.max(0.2, accel)) + 0.08 * trace.growthStacks,
      skillLean: Math.log(Math.max(0.2, audienceLean)),
    };

    return {
      id,
      name: w.name,
      role: weaponRole(id),
      partner: PARTNER_WEAPONS.includes(id),
      growthWhat: (g ?? []).map(d => d.look).join('; '),
      growthGives: (g ?? []).map(d => d.gives).join('; '),
      synergyProduces: synProfile.produces,
      synergyConsumes: synProfile.consumes,
      earlyAvg: earlyByTier[1].ratio,
      earlyMin: Math.min(...earlyByTier.map(x => x.ratio)),
      earlyMax: Math.max(...earlyByTier.map(x => x.ratio)),
      midAvg: midLift.ratio,
      lateNovice: lateByTier.novice.ratio,
      lateAvg: lateByTier.average.ratio,
      lateExpert: lateByTier.expert.ratio,
      audienceLean,
      deadShare: Math.min(earlyByTier[1].dead, midLift.dead, lateByTier.average.dead),
      inBuildLift: buildLift.ratio,
      pressureNovice: pNovice.meanDamage / Math.max(1, pBaseNovice.meanDamage),
      pressureAvg: pAvg.meanDamage / Math.max(1, pBaseAvg.meanDamage),
      pressureSurvivalGain: pNovice.survivalRate - pBaseNovice.survivalRate,
      snowballCurve: trace.dpmBuckets.map(v => v / normDpm),
      endDpmMultiple: trace.endDpm / Math.max(1, baseTrace.endDpm),
      snowballAccel: accel,
      baseDamageShare: trace.baseDamageShare,
      meanSynergyScore: trace.synergyScore,
      meanGrowthStacks: trace.growthStacks,
      meanEvosTriggered: trace.evosTriggered,
      setSkewness: skew,
      popOffMultiple: popOff,
      p95ToMedianHit: p95Hit / medHit,
      behavior,
    };
  });

  // Standardize 8D behavioral vectors for Cosine Nearest-Neighbor & 2D MAP-Elites projection
  const keys: (keyof BehaviorVector8D)[] = [
    'directShare',
    'collateralRate',
    'tempoShift',
    'safetyLift',
    'cadenceSpeedup',
    'burstSkew',
    'rampSlope',
    'skillLean',
  ];
  const statsByKey = Object.fromEntries(
    keys.map(k => {
      const vals = prelim.map(w => w.behavior[k]);
      return [k, { m: mean(vals), sd: Math.max(1e-6, stdDev(vals)) }];
    })
  ) as Record<keyof BehaviorVector8D, { m: number; sd: number }>;

  const zVectors = prelim.map(w => keys.map(k => (w.behavior[k] - statsByKey[k].m) / statsByKey[k].sd));

  const cosineDist = (a: readonly number[], b: readonly number[]): number => {
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    return denom < 1e-9 ? 1 : Math.max(0, 1 - dot / denom);
  };

  // Raw 2D behavioral scores before [-1, 1] rank-anchored scaling
  const rawStyle = zVectors.map(
    z => 0.4 * z[1] + 0.45 * z[5] + 0.2 * z[0] - 0.45 * z[2] - 0.35 * z[4]
  );
  const rawAgency = zVectors.map(
    z => 0.5 * z[7] + 0.35 * z[6] - 0.45 * z[3] - 0.2 * z[4]
  );

  const normalizeAxis = (xs: readonly number[]): number[] => {
    const p5 = percentile(xs, 0.04);
    const p95 = percentile(xs, 0.96);
    const span = Math.max(1e-6, p95 - p5);
    return xs.map(x => Math.max(-0.98, Math.min(0.98, ((x - p5) / span) * 2 - 1)));
  };
  const styleCoords = normalizeAxis(rawStyle);
  const agencyCoords = normalizeAxis(rawAgency);

  const weapons: WeaponExtendedRow[] = prelim.map((w, i) => {
    let bestJ = -1;
    let bestD = Infinity;
    let sumD = 0;
    for (let j = 0; j < prelim.length; j++) {
      if (i === j) continue;
      const d = cosineDist(zVectors[i], zVectors[j]);
      sumD += d;
      if (d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    const sx = styleCoords[i];
    const ay = agencyCoords[i];
    const col = Math.min(5, Math.max(0, Math.floor(((sx + 1) / 2) * 6)));
    const row = Math.min(5, Math.max(0, Math.floor(((ay + 1) / 2) * 6)));

    return {
      ...w,
      nearestNeighborId: prelim[bestJ]?.id ?? '',
      nearestNeighborName: prelim[bestJ]?.name ?? '',
      nearestNeighborDist: bestD,
      uniquenessScore: sumD / Math.max(1, prelim.length - 1),
      styleAxis: sx,
      agencyAxis: ay,
      nicheCell: [col, row],
    };
  });

  const nicheGrid: NicheCellSummary[] = [];
  let occupied = 0;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 6; col++) {
      const cellWeapons = weapons
        .filter(w => w.nicheCell[0] === col && w.nicheCell[1] === row)
        .map(w => ({ id: w.id, name: w.name, role: w.role, score: w.inBuildLift }))
        .sort((a, b) => b.score - a.score);
      if (cellWeapons.length > 0) occupied++;
      nicheGrid.push({
        col,
        row,
        styleLabel: STYLE_LABELS[col],
        agencyLabel: AGENCY_LABELS[row],
        weapons: cellWeapons,
        eliteId: cellWeapons[0]?.id ?? null,
      });
    }
  }

  const nonPartnerWeapons = weapons.filter(w => !w.partner);
  return {
    baselineStartDpm: baseTrace.startDpm,
    baselineEndDpm: baseTrace.endDpm,
    baselineSnowballCurve: baseTrace.dpmBuckets.map(v => v / normDpm),
    meanBaseDamageShare: mean(nonPartnerWeapons.map(w => w.baseDamageShare)),
    weapons,
    nicheGrid,
    nicheCoverage: occupied / 36,
  };
};

// ─── 2. Complete C(64,2) Synergy Graph Pair Matrix & 192-Evolution Suite ────

export interface PairSynergyEntry {
  a: string;
  b: string;
  /** Shared Synergy Graph nodes between weapon `a` and weapon `b` */
  sharedSynergyAttrs: SynergyAttrId[];
  /** Mean damage(a,b) ÷ mean damage(none) */
  pairLift: number;
  /** (gainA + gainB) ÷ base + 1 */
  additiveLift: number;
  /** Actual combined gain ÷ (gainA + gainB); >1 = super-additive synergy, <1 = clash */
  synergy: number;
  /** Multiplicative epistasis: log(pairLift / (liftA * liftB)) */
  epistasis: number;
  evoStarts: number;
}

export interface EvolutionExtendedRow extends EvolutionLift {
  name: string;
  /** 1 = strongest of this weapon's 3 evolutions, 2 = middle, 3 = weakest */
  withinWeaponRank: 1 | 2 | 3;
  /** Total combat lift of this weapon (with this evolution) vs unarmed baseline */
  weaponOutputLift: number;
}

export interface PairSynergySuite {
  armoryIds: string[];
  soloLifts: Record<string, number>;
  totalPairs: number;
  synergyPairCount: number;
  nonSynergyPairCount: number;
  pairs: PairSynergyEntry[];
  topSynergyGraphPairs: PairSynergyEntry[];
  topEmergentSynergies: PairSynergyEntry[];
  clashes: PairSynergyEntry[];
  /** All 192 per-weapon timed evolutions (64 weapons × 3 variants: Evo A / B / C) */
  evolutions: EvolutionExtendedRow[];
}

export const measurePairSynergyMatrix = (pairRuns = 3, evoRuns = 8): PairSynergySuite => {
  const bench = benches().late;
  const armory = bench.save.armory;
  const none = play(bench, [], 'average', pairRuns);
  const baseDmg = Math.max(1, mean(none.damage));

  // Precompute all 64 solo samples once on the exact same seeds
  const soloDmg: Record<string, number> = {};
  const soloLifts: Record<string, number> = {};
  for (const id of armory) {
    const s = play(bench, [id], 'average', pairRuns);
    const m = mean(s.damage);
    soloDmg[id] = m;
    soloLifts[id] = m / baseDmg;
  }

  const pairs: PairSynergyEntry[] = [];
  const recheckRuns = Math.max(pairRuns, 10);
  let noneRecheck: ReturnType<typeof play> | null = null;
  const soloRecheckCache = new Map<string, number>();
  const getRecheckBase = () => (noneRecheck ??= play(bench, [], 'average', recheckRuns));
  const getRecheckSolo = (id: string) => {
    const hit = soloRecheckCache.get(id);
    if (hit !== undefined) return hit;
    const m = mean(play(bench, [id], 'average', recheckRuns).damage);
    soloRecheckCache.set(id, m);
    return m;
  };

  for (let i = 0; i < armory.length; i++) {
    const a = armory[i];
    for (let j = i + 1; j < armory.length; j++) {
      const b = armory[j];
      const ordered = normalizeWeaponPair(a, b);
      let both = play(bench, ordered, 'average', pairRuns);
      let meanBoth = mean(both.damage);
      let curBase = baseDmg;
      let curA = soloDmg[a];
      let curB = soloDmg[b];
      let syn = (meanBoth - curBase) / Math.max(1, curA - curBase + (curB - curBase));

      // Adaptive outlier recheck: when a fast 3-run sample looks suspicious, re-measure on 10 seeds to kill noise
      if (pairRuns <= 4 && (syn < 0.85 || syn > 1.5)) {
        curBase = Math.max(1, mean(getRecheckBase().damage));
        curA = getRecheckSolo(a);
        curB = getRecheckSolo(b);
        both = play(bench, ordered, 'average', recheckRuns);
        meanBoth = mean(both.damage);
        syn = (meanBoth - curBase) / Math.max(1, curA - curBase + (curB - curBase));
      }

      const gainA = curA - curBase;
      const gainB = curB - curBase;
      const pairLift = meanBoth / curBase;
      const additiveLift = (curBase + gainA + gainB) / curBase;
      const epi = Math.log(Math.max(0.05, pairLift) / Math.max(0.05, (curA / curBase) * (curB / curBase)));
      const sharedSynergyAttrs = beltSynergyOverlap(a, [b]);
      pairs.push({
        a,
        b,
        sharedSynergyAttrs,
        pairLift,
        additiveLift,
        synergy: syn,
        epistasis: epi,
        evoStarts: mean(both.evolutions),
      });
    }
  }

  // Per-Weapon 3-Evolution Suite (all 192 evolutions: Evo A / B / C per weapon)
  const evoNameById = Object.fromEntries(WEAPON_EVOLUTIONS.map(e => [e.id, e.name]));
  const rawEvos = evolutionLifts(bench, 'average', evoRuns);

  // Rank each weapon's 3 evolutions (1 = strongest, 2 = middle, 3 = weakest) by pure evo composite
  const byWeapon = new Map<string, EvolutionLift[]>();
  for (const e of rawEvos) {
    const list = byWeapon.get(e.weaponId) ?? [];
    list.push(e);
    byWeapon.set(e.weaponId, list);
  }
  const rankWithinWeapon = new Map<string, 1 | 2 | 3>();
  for (const list of byWeapon.values()) {
    const scored = [...list].sort((x, y) => {
      const sx = Math.pow(Math.max(0.05, x.ratio), 0.55) * Math.pow(Math.max(0.05, x.ruleLift), 0.45);
      const sy = Math.pow(Math.max(0.05, y.ratio), 0.55) * Math.pow(Math.max(0.05, y.ruleLift), 0.45);
      return sy - sx || x.variantIndex - y.variantIndex;
    });
    scored.forEach((e, idx) => {
      rankWithinWeapon.set(e.id, Math.min(3, idx + 1) as 1 | 2 | 3);
    });
  }

  const evolutions: EvolutionExtendedRow[] = rawEvos.map(e => ({
    ...e,
    name: evoNameById[e.id] ?? e.id,
    withinWeaponRank: rankWithinWeapon.get(e.id) ?? 1,
    weaponOutputLift: Math.max(0.1, (soloLifts[e.weaponId] ?? 1) * Math.max(0.5, e.ratio)),
  }));

  const withSynergy = pairs.filter(p => p.sharedSynergyAttrs.length > 0);
  const withoutSynergy = pairs.filter(p => p.sharedSynergyAttrs.length === 0);

  return {
    armoryIds: [...armory],
    soloLifts,
    totalPairs: pairs.length,
    synergyPairCount: withSynergy.length,
    nonSynergyPairCount: withoutSynergy.length,
    pairs,
    topSynergyGraphPairs: [...withSynergy].sort((x, y) => y.pairLift - x.pairLift).slice(0, 30),
    topEmergentSynergies: [...withoutSynergy].sort((x, y) => y.synergy - x.synergy).slice(0, 30),
    clashes: [...pairs]
      .filter(p => p.synergy < 0.78 || p.pairLift < Math.max(soloLifts[p.a], soloLifts[p.b]) * 0.92)
      .sort((x, y) => x.synergy - y.synergy)
      .slice(0, 30),
    evolutions,
  };
};

export interface GambleClashRow {
  a: string;
  b: string;
  pairLift: number;
  synergy: number;
  survivalRate: number;
  survivalDelta: number;
  documented: boolean;
}

const isDocumentedClash = (a: string, b: string) =>
  SPIRE_CLASH_PAIRS.some(p => (p.a === a && p.b === b) || (p.a === b && p.b === a));

/**
 * Audit Gamble weapon pairs on `pressureBench` (with active hazards, Shading Surge & Set-Parry)
 * for both DPS anti-synergy AND survival cliffs, flagging any severe undocumented clash.
 */
export const measureGambleClashes = (runs = 4, onlyPairs?: readonly (readonly [string, string])[]): GambleClashRow[] => {
  const gambles = ALL_ARMORY_WEAPON_IDS.filter(id => weaponRole(id) === 'gambles');
  const pairList: [string, string][] = onlyPairs
    ? onlyPairs.map(([a, b]) => [a, b])
    : gambles.flatMap((a, i) => gambles.slice(i + 1).map((b): [string, string] => [a, b]));
  const base = pressureSample([], 'average', runs);
  const soloCache = new Map<string, ReturnType<typeof pressureSample>>();
  const getSolo = (id: string) => {
    let hit = soloCache.get(id);
    if (!hit) {
      hit = pressureSample([id], 'average', runs);
      soloCache.set(id, hit);
    }
    return hit;
  };
  return pairList.map(([a, b]) => {
    const sa = getSolo(a);
    const sb = getSolo(b);
    const both = pressureSample([a, b], 'average', runs);
    const gainA = sa.meanDamage - base.meanDamage;
    const gainB = sb.meanDamage - base.meanDamage;
    return {
      a,
      b,
      pairLift: both.meanDamage / Math.max(1, base.meanDamage),
      synergy: (both.meanDamage - base.meanDamage) / Math.max(1, gainA + gainB),
      survivalRate: both.survivalRate,
      survivalDelta: both.survivalRate - Math.min(sa.survivalRate, sb.survivalRate),
      documented: isDocumentedClash(a, b),
    };
  });
};

// ─── 3. 6 Fighters (Passives + Skill Trees) × 64 Weapons Matrix ─────────────

export interface FighterCurveRow {
  fighter: CharacterName;
  passives: readonly string[];
  blurb: string;
  dummy0Stars: number;
  dummy60Stars: number;
  dummy160Stars: number;
  pressure0Stars: number;
  pressure60Stars: number;
  pressure160Stars: number;
  pressureSurvival160: number;
}

export interface FighterWeaponCell {
  fighter: CharacterName;
  weaponId: string;
  /** Fighter + Weapon ÷ Unarmed No-Passive Dummy */
  totalLift: number;
  /** (Fighter + Weapon) ÷ Fighter Alone (does the weapon actually help THIS fighter?) */
  weaponOnFighterLift: number;
  /** weaponOnFighterLift ÷ mean(weaponOnFighterLift across all 6 fighters) */
  affinity: number;
}

export interface FighterMatrixSuite {
  curves: FighterCurveRow[];
  cells: FighterWeaponCell[];
  signatureSynergies: FighterWeaponCell[];
  antiSynergies: FighterWeaponCell[];
}

/** Play with a specific fighter's passives + bought tree enabled on a bench. */
const playFighterBench = (
  bench: Bench,
  fighter: CharacterName,
  stars: number,
  charms: readonly string[],
  tier: Tier,
  runs: number
) => {
  const rng = createRng(fighter.length * 97 + stars);
  const nodes = stars > 0 ? buyTree(fighter, stars, 'plan', rng) : [];
  const save: AdventureSave = {
    ...bench.save,
    selectedFighter: fighter,
    unlockedFighters: FIGHTERS.map(f => f.name),
    skillNodes: { [fighter]: nodes },
    charms: [...charms],
  };
  const damages: number[] = [];
  let survived = 0;
  for (let i = 0; i < runs; i++) {
    const { state } = simulateRun(bench.level, save, BOTS[tier], seedOf(i), undefined, { skipPicks: true });
    damages.push(state.totalDamage);
    if (state.endReason !== 'hearts') survived++;
  }
  return { meanDamage: mean(damages), survival: survived / Math.max(1, runs) };
};

export const measureFighterMatrix = (curveRuns = 8, cellRuns = 4): FighterMatrixSuite => {
  const late = benches().late;
  const press = pressureBench();
  const armory = [...ALL_ARMORY_WEAPON_IDS];

  // Unarmed baseline with passives stripped via `disablePassives` (keeps identical Parry/Surge/Rainbow/Purity rules!)
  const bareDummyDs: number[] = [];
  for (let i = 0; i < curveRuns; i++) {
    bareDummyDs.push(
      simulateRun(late.level, late.save, BOTS.average, seedOf(i), undefined, {
        skipPicks: true,
        overrides: { disablePassives: true },
      }).state.totalDamage
    );
  }
  const bareDummyDmg = Math.max(1, mean(bareDummyDs));

  const barePressDs: number[] = [];
  for (let i = 0; i < curveRuns; i++) {
    barePressDs.push(
      simulateRun(press.level, press.save, BOTS.average, seedOf(i), undefined, {
        skipPicks: true,
        overrides: { disablePassives: true },
      }).state.totalDamage
    );
  }
  const barePressDmg = Math.max(1, mean(barePressDs));

  const curves: FighterCurveRow[] = FIGHTERS.map(f => {
    const d0 = playFighterBench(late, f.name, 0, [], 'average', curveRuns);
    const d60 = playFighterBench(late, f.name, 60, [], 'average', curveRuns);
    const d160 = playFighterBench(late, f.name, TREE_BUDGET, [], 'average', curveRuns);
    const p0 = playFighterBench(press, f.name, 0, [], 'average', curveRuns);
    const p60 = playFighterBench(press, f.name, 60, [], 'average', curveRuns);
    const p160 = playFighterBench(press, f.name, TREE_BUDGET, [], 'average', curveRuns);
    return {
      fighter: f.name,
      passives: f.passives,
      blurb: f.blurb,
      dummy0Stars: d0.meanDamage / bareDummyDmg,
      dummy60Stars: d60.meanDamage / bareDummyDmg,
      dummy160Stars: d160.meanDamage / bareDummyDmg,
      pressure0Stars: p0.meanDamage / barePressDmg,
      pressure60Stars: p60.meanDamage / barePressDmg,
      pressure160Stars: p160.meanDamage / barePressDmg,
      pressureSurvival160: p160.survival,
    };
  });

  // 6 Fighters (at 90★ mid-late tree so passives + signature nodes are live) × 64 Weapons on Pressure bench
  const treeStars = 90;
  const fighterBase = Object.fromEntries(
    FIGHTERS.map(f => [f.name, playFighterBench(press, f.name, treeStars, [], 'average', cellRuns).meanDamage])
  ) as Record<CharacterName, number>;

  const rawCells: Omit<FighterWeaponCell, 'affinity'>[] = [];
  for (const f of FIGHTERS) {
    for (const wId of armory) {
      const charms = PARTNER_WEAPONS.includes(wId) ? ['blast-powder', wId] : [wId];
      const baseForCharms = PARTNER_WEAPONS.includes(wId)
        ? playFighterBench(press, f.name, treeStars, ['blast-powder'], 'average', cellRuns).meanDamage
        : fighterBase[f.name];
      const res = playFighterBench(press, f.name, treeStars, charms, 'average', cellRuns);
      rawCells.push({
        fighter: f.name,
        weaponId: wId,
        totalLift: res.meanDamage / barePressDmg,
        weaponOnFighterLift: res.meanDamage / Math.max(1, baseForCharms),
      });
    }
  }

  const meanByWeapon = Object.fromEntries(
    armory.map(wId => {
      const vals = rawCells.filter(c => c.weaponId === wId).map(c => c.weaponOnFighterLift);
      return [wId, Math.max(0.01, mean(vals))];
    })
  );

  const cells: FighterWeaponCell[] = rawCells.map(c => ({
    ...c,
    affinity: c.weaponOnFighterLift / meanByWeapon[c.weaponId],
  }));

  return {
    curves,
    cells,
    signatureSynergies: [...cells].sort((a, b) => b.affinity - a.affinity).slice(0, 24),
    antiSynergies: [...cells]
      .filter(c => c.weaponOnFighterLift < 0.97 || c.affinity < 0.85)
      .sort((a, b) => a.weaponOnFighterLift - b.weaponOnFighterLift)
      .slice(0, 24),
  };
};

// ─── 4. Covering-Array Endgame Shapley & Base-vs-Mult Scaling Fan ───────────

export interface FanBandWindow {
  windowLabel: string;
  p10: number;
  median: number;
  mean: number;
  p90: number;
}

export interface ShapleyAttribution {
  id: string;
  name: string;
  kind: 'weapon' | 'fighter';
  role?: WeaponRole;
  /** Multiplicative endgame DPM factor exp(β_i) inside full 5-weapon + Tree builds */
  shapleyMult: number;
  appearances: number;
}

export interface CoveringArraySuite {
  buildCount: number;
  meanBaseDamageShare: number;
  meanSynergyScore: number;
  snowballTiers: {
    unarmed: FanBandWindow[];
    singleWeapon: FanBandWindow[];
    synergyPair: FanBandWindow[];
    fullBuild: FanBandWindow[];
  };
  endMultipleStats: {
    singleMedian: number;
    pairMedian: number;
    fullMedian: number;
    fullMean: number;
    fullP10: number;
    fullP90: number;
  };
  weaponShapley: ShapleyAttribution[];
  fighterShapley: ShapleyAttribution[];
}

const WINDOW_LABELS = ['0–30s', '30–60s', '60–90s', '90–120s', '120–150s', '150–180s'];

const summarizeFan = (curves: readonly (readonly number[])[]): FanBandWindow[] =>
  WINDOW_LABELS.map((windowLabel, wIdx) => {
    const col = curves.map(c => c[wIdx] ?? 0);
    return {
      windowLabel,
      p10: percentile(col, 0.1),
      median: median(col),
      mean: mean(col),
      p90: percentile(col, 0.9),
    };
  });

export const measureCoveringArrayShapley = (passesPerSlot = 15, runsPerBuild = 3): CoveringArraySuite => {
  const sb = scaleBench();
  const armory = sb.save.armory;
  const rng = createRng(20261115);

  // Baseline unarmed curve (establishes ×1.0)
  const baseTrace = traceScaleFight([], Math.max(6, runsPerBuild * 2), 'average');
  const baseEnd = Math.max(1, baseTrace.endDpm);
  const baseStart = Math.max(1, baseTrace.startDpm);

  // Sample 1: Single weapons (all non-partner weapons)
  const singleCurves: number[][] = [];
  const singleEnds: number[] = [];
  for (const id of armory.filter(x => !PARTNER_WEAPONS.includes(x))) {
    const tr = traceScaleFight([id], runsPerBuild, 'average');
    singleCurves.push(tr.dpmBuckets.map(v => v / baseStart));
    singleEnds.push(tr.endDpm / baseEnd);
  }

  // Sample 2: 36 stratified Synergy-Graph-linked weapon pairs
  const allSynergyPairs: [string, string][] = [];
  for (let i = 0; i < armory.length; i++) {
    for (let j = i + 1; j < armory.length; j++) {
      if (beltSynergyOverlap(armory[i], [armory[j]]).length > 0) {
        allSynergyPairs.push(normalizeWeaponPair(armory[i], armory[j]));
      }
    }
  }
  const sampledPairs = rng.shuffle(allSynergyPairs).slice(0, 36);
  const pairCurves: number[][] = [];
  const pairEnds: number[] = [];
  for (const pair of sampledPairs) {
    const tr = traceScaleFight(pair, runsPerBuild, 'average');
    pairCurves.push(tr.dpmBuckets.map(v => v / baseStart));
    pairEnds.push(tr.endDpm / baseEnd);
  }

  // Sample 3: Stratified Latin Covering Array of Full 5-Weapon + Fighter (160★) + Maxed Workshop builds
  const pool: string[] = [];
  const totalBuilds = passesPerSlot * 13; // 15 * 13 = 195 builds -> 975 weapon slots -> ~15.2 appearances per weapon!
  while (pool.length < totalBuilds * 5 + 10) pool.push(...rng.shuffle([...armory]));

  const fullCurves: number[][] = [];
  const fullEnds: number[] = [];
  const fullBaseShares: number[] = [];
  const fullSynergyScores: number[] = [];
  const X: number[][] = [];
  const y: number[] = [];
  const wAppear = Array(armory.length).fill(0);
  const fAppear = Array(FIGHTERS.length).fill(0);

  let cursor = 0;
  for (let b = 0; b < totalBuilds; b++) {
    const charms: string[] = [];
    while (charms.length < 5) {
      const cand = pool[cursor++ % pool.length];
      if (!charms.includes(cand)) charms.push(cand);
    }
    // Ensure Understudy sits at index >= 1 so it copies a real charm
    if (charms[0] === 'understudy') [charms[0], charms[1]] = [charms[1], charms[0]];

    const fIdx = b % FIGHTERS.length;
    const fighter = FIGHTERS[fIdx].name;

    const nodes = buyTree(fighter, TREE_BUDGET, b % 2 === 0 ? 'plan' : 'spread', rng);
    const fullSave: Partial<AdventureSave> = {
      ...createMaxedSave(),
      ...maxGearFields(),
      upgrades: {
        heavy_hitter: 3,
        tough_hide: 3,
        hourglass: 3,
        sharp_eyes: 3,
        second_wind: 3,
        charm_belt: 1,
        evolution_lab: 2,
      },
      selectedFighter: fighter,
      skillNodes: { [fighter]: nodes },
    };

    const tr = traceScaleFight(charms, runsPerBuild, 'average', fullSave);
    const effBuckets = tr.dpmBuckets.map(v => v / baseStart);
    const effEndMultiple = tr.endDpm / baseEnd;

    fullCurves.push(effBuckets);
    fullEnds.push(effEndMultiple);
    fullBaseShares.push(tr.baseDamageShare);
    fullSynergyScores.push(tr.synergyScore);

    // Design row: [1 (intercept), 64 weapon indicators, 5 fighter contrasts (vs index 0)]
    const row = Array(1 + armory.length + (FIGHTERS.length - 1)).fill(0);
    row[0] = 1;
    for (const cId of charms) {
      const wi = armory.indexOf(cId);
      if (wi >= 0) {
        row[1 + wi] = 1;
        wAppear[wi]++;
      }
    }
    fAppear[fIdx]++;
    if (fIdx > 0) row[1 + armory.length + (fIdx - 1)] = 1;
    X.push(row);
    y.push(Math.log(Math.max(0.2, effEndMultiple)));
  }

  const beta = solveRidge(X, y, 2.5);
  const wBetas = armory.map((_, i) => beta[1 + i]);
  const wMeanBeta = mean(wBetas);

  const weaponShapley: ShapleyAttribution[] = armory.map((id, i) => ({
    id,
    name: getArmoryWeapon(id)!.name,
    kind: 'weapon',
    role: weaponRole(id),
    // Center around mean 5-slot peer contribution so >1.00 = beats average endgame weapon slot
    shapleyMult: Math.exp(wBetas[i] - wMeanBeta),
    appearances: wAppear[i],
  }));

  const rawFighterBetas = FIGHTERS.map((_, i) => (i === 0 ? 0 : beta[1 + armory.length + (i - 1)]));
  const meanFBeta = mean(rawFighterBetas);
  const fighterShapley: ShapleyAttribution[] = FIGHTERS.map((f, i) => ({
    id: f.name,
    name: f.name,
    kind: 'fighter',
    shapleyMult: Math.exp(rawFighterBetas[i] - meanFBeta),
    appearances: fAppear[i],
  }));

  return {
    buildCount: totalBuilds,
    meanBaseDamageShare: mean(fullBaseShares),
    meanSynergyScore: mean(fullSynergyScores),
    snowballTiers: {
      unarmed: summarizeFan([baseTrace.dpmBuckets.map(v => v / baseStart)]),
      singleWeapon: summarizeFan(singleCurves),
      synergyPair: summarizeFan(pairCurves),
      fullBuild: summarizeFan(fullCurves),
    },
    endMultipleStats: {
      singleMedian: median(singleEnds),
      pairMedian: median(pairEnds),
      fullMedian: median(fullEnds),
      fullMean: mean(fullEnds),
      fullP10: percentile(fullEnds, 0.1),
      fullP90: percentile(fullEnds, 0.9),
    },
    weaponShapley: weaponShapley.sort((a, b) => b.shapleyMult - a.shapleyMult),
    fighterShapley: fighterShapley.sort((a, b) => b.shapleyMult - a.shapleyMult),
  };
};

// ─── 6. Campaign Progression & Bayesian Suspense Audit ──────────────────────

export interface CampaignLevelRow {
  id: string;
  title: string;
  world: number;
  kind: string;
  bareStar1Rate: number;
  bareWinRate: number;
  bareStar3Rate: number;
  bareTarget: number;
  investedStar1Rate: number;
  investedWinRate: number;
  investedStar3Rate: number;
  investedTarget: number;
  investedStar3Target: number;
  progressionGap: number;
  meanTimeLeftShare: number;
  meanHeartsLeftShare: number;
  /** Shannon/Bernoulli suspense S(p) = 4p(1-p) combined with close-clock tension [0..1] */
  suspenseScore: number;
  status: 'ok' | 'blowout' | 'wall' | 'drifted';
}

export interface CampaignSuspenseSuite {
  levels: CampaignLevelRow[];
  byWorld: {
    world: number;
    bareStar1Mean: number;
    bareMean: number;
    bareTarget: number;
    investedStar1Mean: number;
    investedMean: number;
    investedTarget: number;
    investedStar3Mean: number;
    meanSuspense: number;
  }[];
}

export const measureCampaignSuspense = (runs = 20): CampaignSuspenseSuite => {
  const evalPlan = (level: LevelDef, basePlan: BuildPlan) => {
    const plan: BuildPlan = { ...basePlan, keepCharms: !!PUZZLE_CHARMS[level.id] };
    const save = campaignSave(level);
    let star1 = 0;
    let wins = 0;
    let star3 = 0;
    let timeShares = 0;
    let heartShares = 0;
    for (let i = 0; i < runs; i++) {
      const { state, stars } = simulateRun(level, save, BOTS.average, seedOf(i), plan);
      if (stars >= 1) star1++;
      if (stars >= 2) wins++;
      if (stars >= 3) star3++;
      const tShare =
        level.rules.timer && state.timeLeft !== null
          ? Math.max(0, state.timeLeft) / level.rules.timer
          : level.rules.moves && state.movesLeft !== null
            ? Math.max(0, state.movesLeft) / level.rules.moves
            : 0.35;
      const hShare = state.maxHearts && state.hearts !== null ? Math.max(0, state.hearts) / state.maxHearts : 1;
      timeShares += tShare;
      heartShares += hShare;
    }
    const denom = Math.max(1, runs);
    return {
      star1Rate: star1 / denom,
      winRate: wins / denom,
      star3Rate: star3 / denom,
      meanTimeLeftShare: timeShares / denom,
      meanHeartsLeftShare: heartShares / denom,
    };
  };

  const rows: CampaignLevelRow[] = LEVELS.map(l => {
    const targets = winTargets(l);
    const st = starTargets(l);
    const bare = evalPlan(l, barePlan(l));
    const inv = evalPlan(l, investedPlan(l));
    // Outcome uncertainty 4*p*(1-p) + close-finish tension when winning with <35% clock or <60% hearts
    const outcomeEntropy = 4 * inv.winRate * (1 - inv.winRate);
    const finishTension = Math.max(0, 1 - inv.meanTimeLeftShare * 1.4) * 0.6 + Math.max(0, 1 - inv.meanHeartsLeftShare) * 0.4;
    const suspense = Math.min(1, 0.55 * outcomeEntropy + 0.45 * finishTension);

    const drifted =
      Math.abs(bare.winRate - targets.bare) > 0.22 || Math.abs(inv.winRate - targets.invested) > 0.22;
    const kind = l.isBoss ? 'boss' : isTrial(l) ? 'trial' : l.branchOf ? 'side' : 'main';
    const status: CampaignLevelRow['status'] = drifted
      ? 'drifted'
      : inv.winRate < 0.3
      ? 'wall'
      : (l.isBoss || !!l.branchOf) && inv.winRate > 0.95 && inv.meanTimeLeftShare > 0.55
      ? 'blowout'
      : 'ok';

    return {
      id: l.id,
      title: l.name,
      world: worldOf(l),
      kind,
      bareStar1Rate: bare.star1Rate,
      bareWinRate: bare.winRate,
      bareStar3Rate: bare.star3Rate,
      bareTarget: targets.bare,
      investedStar1Rate: inv.star1Rate,
      investedWinRate: inv.winRate,
      investedStar3Rate: inv.star3Rate,
      investedTarget: targets.invested,
      investedStar3Target: st.investedStar3,
      progressionGap: inv.winRate - bare.winRate,
      meanTimeLeftShare: inv.meanTimeLeftShare,
      meanHeartsLeftShare: inv.meanHeartsLeftShare,
      suspenseScore: suspense,
      status,
    };
  });

  const byWorld = [1, 2, 3, 4, 5].map(w => {
    const wRows = rows.filter(r => r.world === w && r.kind === 'main' && r.id !== '1-1');
    return {
      world: w,
      bareStar1Mean: mean(wRows.map(r => r.bareStar1Rate)),
      bareMean: mean(wRows.map(r => r.bareWinRate)),
      bareTarget: mean(wRows.map(r => r.bareTarget)),
      investedStar1Mean: mean(wRows.map(r => r.investedStar1Rate)),
      investedMean: mean(wRows.map(r => r.investedWinRate)),
      investedTarget: mean(wRows.map(r => r.investedTarget)),
      investedStar3Mean: mean(wRows.map(r => r.investedStar3Rate)),
      meanSuspense: mean(wRows.map(r => r.suspenseScore)),
    };
  });

  return { levels: rows, byWorld };
};

export interface FullBalanceAtlasData {
  generatedAt: string;
  version: string;
  roles: typeof WEAPON_ROLES;
  targets: typeof BALANCE_TARGETS;
  weaponsSuite: WeaponExtendedSuite;
  pairSuite: PairSynergySuite;
  fighterSuite: FighterMatrixSuite;
  coveringSuite: CoveringArraySuite;
  campaignSuite: CampaignSuspenseSuite;
}

export const runFullBalanceAtlas = (opts?: {
  weaponRuns?: number;
  buildCount?: number;
  pairRuns?: number;
  evoRuns?: number;
  fighterRuns?: number;
  coveringPasses?: number;
  campaignRuns?: number;
  version?: string;
}): FullBalanceAtlasData => ({
  generatedAt: new Date().toISOString(),
  version: opts?.version ?? pkg.version,
  roles: WEAPON_ROLES,
  targets: BALANCE_TARGETS,
  weaponsSuite: measureWeaponsExtended(opts?.weaponRuns ?? 10, opts?.buildCount ?? 10),
  pairSuite: measurePairSynergyMatrix(opts?.pairRuns ?? 3, opts?.evoRuns ?? 8),
  fighterSuite: measureFighterMatrix(opts?.fighterRuns ?? 8, Math.max(3, Math.floor((opts?.fighterRuns ?? 8) / 2))),
  coveringSuite: measureCoveringArrayShapley(opts?.coveringPasses ?? 14, 3),
  campaignSuite: measureCampaignSuspense(opts?.campaignRuns ?? 20),
});

// ─── 6. Standalone Interactive HTML Balance Atlas Renderer ──────────────────

const r2 = (n: number): number => Math.round(n * 100) / 100;
const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * Render a self-contained, offline-ready interactive HTML Balance Atlas from a
 * `FullBalanceAtlasData` payload (64 weapons, 15-node Synergy Graph, 2,016 pairs,
 * 192 per-weapon evolutions, 6 canonical fighters, MAP-Elites, and 59 campaign levels).
 */
export const renderBalanceAtlasHtml = (atlas: FullBalanceAtlasData): string => {
  const roleOrder = new Map<string, number>(atlas.roles.map((r, i) => [r.id, i]));
  const armoryOrder = [...atlas.weaponsSuite.weapons]
    .sort((a, b) => (roleOrder.get(a.role) ?? 99) - (roleOrder.get(b.role) ?? 99) || a.name.localeCompare(b.name))
    .map(w => ({ id: w.id, name: w.name, role: w.role }));
  const armoryIdx = new Map<string, number>(armoryOrder.map((w, i) => [w.id, i]));
  const weaponNameById = new Map<string, string>(armoryOrder.map(w => [w.id, w.name]));

  const weaponShapleyMap = new Map<string, number>(
    atlas.coveringSuite.weaponShapley.map(s => [s.id, s.shapleyMult])
  );
  const fighterShapleyMap = new Map<string, number>(
    atlas.coveringSuite.fighterShapley.map(s => [s.id, s.shapleyMult])
  );
  const fighterIdx = new Map<string, number>(atlas.fighterSuite.curves.map((c, i) => [c.fighter, i]));

  const compactPayload = {
    generatedAt: atlas.generatedAt,
    version: atlas.version,
    roles: atlas.roles,
    targets: atlas.targets,
    armoryOrder,
    snowball: {
      windows: WINDOW_LABELS,
      tiers: {
        unarmed: atlas.coveringSuite.snowballTiers.unarmed.map(w => ({
          windowLabel: w.windowLabel,
          p10: r2(w.p10),
          median: r2(w.median),
          mean: r2(w.mean),
          p90: r2(w.p90),
        })),
        singleWeapon: atlas.coveringSuite.snowballTiers.singleWeapon.map(w => ({
          windowLabel: w.windowLabel,
          p10: r2(w.p10),
          median: r2(w.median),
          mean: r2(w.mean),
          p90: r2(w.p90),
        })),
        synergyPair: atlas.coveringSuite.snowballTiers.synergyPair.map(w => ({
          windowLabel: w.windowLabel,
          p10: r2(w.p10),
          median: r2(w.median),
          mean: r2(w.mean),
          p90: r2(w.p90),
        })),
        fullBuild: atlas.coveringSuite.snowballTiers.fullBuild.map(w => ({
          windowLabel: w.windowLabel,
          p10: r2(w.p10),
          median: r2(w.median),
          mean: r2(w.mean),
          p90: r2(w.p90),
        })),
      },
      stats: {
        singleMedian: r2(atlas.coveringSuite.endMultipleStats.singleMedian),
        pairMedian: r2(atlas.coveringSuite.endMultipleStats.pairMedian),
        fullMedian: r2(atlas.coveringSuite.endMultipleStats.fullMedian),
        fullMean: r2(atlas.coveringSuite.endMultipleStats.fullMean),
        fullP10: r2(atlas.coveringSuite.endMultipleStats.fullP10),
        fullP90: r2(atlas.coveringSuite.endMultipleStats.fullP90),
        buildCount: atlas.coveringSuite.buildCount,
        meanBaseDamageShare: r3(atlas.coveringSuite.meanBaseDamageShare),
        soloBaseDamageShare: r3(atlas.weaponsSuite.meanBaseDamageShare),
        meanSynergyScore: Math.round(atlas.coveringSuite.meanSynergyScore),
      },
    },
    weapons: atlas.weaponsSuite.weapons.map(w => ({
      id: w.id,
      name: w.name,
      role: w.role,
      partner: w.partner,
      growthWhat: w.growthWhat,
      growthGives: w.growthGives,
      produces: w.synergyProduces,
      consumes: w.synergyConsumes,
      earlyAvg: r2(w.earlyAvg),
      earlyMax: r2(w.earlyMax),
      midAvg: r2(w.midAvg),
      lateNovice: r2(w.lateNovice),
      lateAvg: r2(w.lateAvg),
      lateExpert: r2(w.lateExpert),
      lean: r2(w.audienceLean),
      deadShare: r2(w.deadShare),
      inBuild: r2(w.inBuildLift),
      shapley: r3(weaponShapleyMap.get(w.id) ?? 1),
      pressNov: r2(w.pressureNovice),
      pressAvg: r2(w.pressureAvg),
      survGain: r2(w.pressureSurvivalGain),
      curve: w.snowballCurve.map(r2),
      endDpm: r2(w.endDpmMultiple),
      accel: r2(w.snowballAccel),
      baseShare: r3(w.baseDamageShare),
      synScore: Math.round(w.meanSynergyScore),
      stacks: r2(w.meanGrowthStacks),
      skew: r2(w.setSkewness),
      popOff: r2(w.popOffMultiple),
      nnId: w.nearestNeighborId,
      nnName: w.nearestNeighborName,
      nnDist: r3(w.nearestNeighborDist),
      unique: r3(w.uniquenessScore),
      sx: r3(w.styleAxis),
      ay: r3(w.agencyAxis),
      cell: w.nicheCell,
    })),
    pairSummary: {
      totalPairs: atlas.pairSuite.totalPairs,
      synergyPairCount: atlas.pairSuite.synergyPairCount,
      nonSynergyPairCount: atlas.pairSuite.nonSynergyPairCount,
    },
    pairs: atlas.pairSuite.pairs.map(p => [
      armoryIdx.get(p.a) ?? 0,
      armoryIdx.get(p.b) ?? 0,
      r2(p.pairLift),
      r2(p.synergy),
      r2(p.epistasis),
      p.sharedSynergyAttrs,
    ]),
    evolutions: atlas.pairSuite.evolutions.map(e => ({
      id: e.id,
      weaponId: e.weaponId,
      weaponName: weaponNameById.get(e.weaponId) ?? e.weaponId,
      name: e.name,
      slotIndex: e.variantIndex,
      conditionType: e.conditionType,
      rank: e.withinWeaponRank,
      ratio: r3(e.ratio),
      ruleLift: r3(e.ruleLift),
      weaponOutputLift: r2(e.weaponOutputLift),
      triggers: r2(e.triggersPerFight),
      dead: e.deadRules.length,
      baseShare: r3(e.baseDamageShare),
    })),
    fighters: {
      curves: atlas.fighterSuite.curves.map(c => ({
        fighter: c.fighter,
        passives: c.passives,
        blurb: c.blurb,
        d0: r2(c.dummy0Stars),
        d60: r2(c.dummy60Stars),
        d160: r2(c.dummy160Stars),
        p0: r2(c.pressure0Stars),
        p60: r2(c.pressure60Stars),
        p160: r2(c.pressure160Stars),
        surv160: r2(c.pressureSurvival160),
        shapley: r3(fighterShapleyMap.get(c.fighter) ?? 1),
      })),
      cells: atlas.fighterSuite.cells.map(c => [
        fighterIdx.get(c.fighter) ?? 0,
        armoryIdx.get(c.weaponId) ?? 0,
        r2(c.weaponOnFighterLift),
        r2(c.affinity),
        r2(c.totalLift),
      ]),
      topSynergies: atlas.fighterSuite.signatureSynergies.slice(0, 16).map(c => ({
        fighter: c.fighter,
        weaponId: c.weaponId,
        weaponName: weaponNameById.get(c.weaponId) ?? c.weaponId,
        lift: r2(c.weaponOnFighterLift),
        affinity: r2(c.affinity),
      })),
      antiSynergies: atlas.fighterSuite.antiSynergies.slice(0, 16).map(c => ({
        fighter: c.fighter,
        weaponId: c.weaponId,
        weaponName: weaponNameById.get(c.weaponId) ?? c.weaponId,
        lift: r2(c.weaponOnFighterLift),
        affinity: r2(c.affinity),
      })),
    },
    nicheCoverage: r3(atlas.weaponsSuite.nicheCoverage),
    nicheGrid: atlas.weaponsSuite.nicheGrid.map(cell => ({
      col: cell.col,
      row: cell.row,
      styleLabel: cell.styleLabel,
      agencyLabel: cell.agencyLabel,
      eliteId: cell.eliteId,
      weapons: cell.weapons.map(w => ({ id: w.id, name: w.name, role: w.role, score: r2(w.score) })),
    })),
    campaign: {
      levels: atlas.campaignSuite.levels.map(l => ({
        id: l.id,
        title: l.title,
        world: l.world,
        kind: l.kind,
        bareS1: r2(l.bareStar1Rate),
        bare: r2(l.bareWinRate),
        bareS3: r2(l.bareStar3Rate),
        bareT: r2(l.bareTarget),
        invS1: r2(l.investedStar1Rate),
        inv: r2(l.investedWinRate),
        invS3: r2(l.investedStar3Rate),
        invT: r2(l.investedTarget),
        invS3T: r2(l.investedStar3Target),
        gap: r2(l.progressionGap),
        timeLeft: r2(l.meanTimeLeftShare),
        heartsLeft: r2(l.meanHeartsLeftShare),
        suspense: r2(l.suspenseScore),
        status: l.status,
      })),
      byWorld: atlas.campaignSuite.byWorld.map(w => ({
        world: w.world,
        bareS1: r2(w.bareStar1Mean),
        bare: r2(w.bareMean),
        bareT: r2(w.bareTarget),
        invS1: r2(w.investedStar1Mean),
        inv: r2(w.investedMean),
        invT: r2(w.investedTarget),
        invS3: r2(w.investedStar3Mean),
        suspense: r2(w.meanSuspense),
      })),
    },
  };

  const embeddedJson = JSON.stringify(compactPayload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  const wCount = atlas.weaponsSuite.weapons.length;
  const pairCountStr = atlas.pairSuite.totalPairs.toLocaleString('en-US');
  const synPairCountStr = atlas.pairSuite.synergyPairCount.toLocaleString('en-US');
  const evoCount = atlas.pairSuite.evolutions.length;
  const fighterCount = atlas.fighterSuite.curves.length;
  const levelCount = atlas.campaignSuite.levels.length;
  const nichePct = Math.round(atlas.weaponsSuite.nicheCoverage * 100);
  const versionSafe = atlas.version.replace(/[<>&"]/g, '');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NShapes v${versionSafe} — Balance, Synergy Graph &amp; Evolution Atlas</title>
  <style>
    :root {
      --background: #0f1117;
      --foreground: #f4f4f5;
      --card: #171a23;
      --border: rgba(244, 244, 245, 0.14);
      --muted-foreground: #a1a1aa;
      --primary: #6366f1;
    }
    @media (prefers-color-scheme: light) {
      :root:not(.dark) {
        --background: #f8fafc;
        --foreground: #0f172a;
        --card: #ffffff;
        --border: rgba(15, 23, 42, 0.13);
        --muted-foreground: #64748b;
        --primary: #4f46e5;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      background: var(--background);
      color: var(--foreground);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      font-size: 13px;
      line-height: 1.45;
    }
    .container { max-width: 1440px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
    .surface-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px;
    }
    .surface-subtle {
      background: color-mix(in srgb, var(--foreground) 4%, var(--card));
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
    }
    .muted { color: var(--muted-foreground); }
    .header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
    .header h1 { margin: 4px 0 4px; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .header p { margin: 0; font-size: 13px; }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .between { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
    .stack { display: flex; flex-direction: column; gap: 12px; }
    .stack-sm { display: flex; flex-direction: column; gap: 6px; }
    .grid-6 { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
    .grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; }
    .grid-12 { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; }
    .col-8 { grid-column: span 8; }
    .col-7 { grid-column: span 7; }
    .col-5 { grid-column: span 5; }
    .col-4 { grid-column: span 4; }
    @media (max-width: 1024px) {
      .col-8, .col-7, .col-5, .col-4 { grid-column: span 12; }
    }
    h2 { margin: 0 0 4px; font-size: 15px; font-weight: 700; }
    h3 { margin: 0; font-size: 15px; font-weight: 700; }
    .hidden { display: none !important; }
    .tab-btn {
      padding: 8px 13px;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--muted-foreground);
      border: 1px solid transparent;
      background: transparent;
      cursor: pointer;
      transition: all 0.14s ease;
      white-space: nowrap;
    }
    .tab-btn:hover { color: var(--foreground); background: color-mix(in srgb, var(--foreground) 6%, transparent); }
    .tab-btn.active {
      color: var(--foreground);
      background: color-mix(in srgb, var(--primary) 18%, var(--card));
      border-color: color-mix(in srgb, var(--primary) 50%, var(--border));
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: color-mix(in srgb, var(--foreground) 5%, var(--card));
      white-space: nowrap;
    }
    .chip-btn {
      padding: 5px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--muted-foreground);
      cursor: pointer;
    }
    .chip-btn.active {
      background: color-mix(in srgb, var(--primary) 20%, var(--card));
      color: var(--foreground);
      border-color: color-mix(in srgb, var(--primary) 55%, var(--border));
    }
    input[type="search"], select {
      background: var(--card);
      color: var(--foreground);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 6px 10px;
      font-size: 12.5px;
      outline: none;
    }
    input[type="search"]:focus, select:focus { border-color: var(--primary); }
    .table-wrap { overflow: auto; }
    .max-h-520 { max-height: 520px; }
    .max-h-420 { max-height: 420px; }
    .max-h-380 { max-height: 380px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th {
      text-align: left;
      padding: 8px 9px;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--muted-foreground);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      background: var(--card);
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
      z-index: 2;
    }
    td {
      padding: 7px 9px;
      border-bottom: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
      vertical-align: middle;
    }
    tr.interactive-row { cursor: pointer; }
    tr.interactive-row:hover td { background: color-mix(in srgb, var(--primary) 8%, var(--card)); }
    tr.selected-row td { background: color-mix(in srgb, var(--primary) 16%, var(--card)); }
    .dot { display: inline-block; width: 9px; height: 9px; border-radius: 999px; margin-right: 6px; vertical-align: middle; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace; }
    .bold { font-weight: 700; }
    .kpi-val { font-size: 21px; font-weight: 800; margin-top: 2px; }
    .canvas-box { width: 100%; position: relative; }
    canvas { width: 100%; height: 100%; display: block; }
    .floating-tip {
      position: fixed;
      pointer-events: none;
      z-index: 50;
      background: var(--card);
      color: var(--foreground);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 12px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
      max-width: 330px;
      display: none;
    }
    .niche-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
    .niche-cell {
      min-height: 74px;
      padding: 8px;
      border-radius: 8px;
      border: 1px solid var(--border);
      font-size: 11.5px;
      cursor: pointer;
      transition: transform 0.1s ease, border-color 0.1s ease;
    }
    .niche-cell:hover { transform: translateY(-1px); border-color: var(--primary); }
    .niche-empty { border-style: dashed; background: color-mix(in srgb, var(--foreground) 2%, var(--background)); }
    .niche-filled { background: color-mix(in srgb, var(--primary) 11%, var(--card)); }
    .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .status-ok { color: #10b981; border-color: rgba(16, 185, 129, 0.4); }
    .status-blowout { color: #f59e0b; border-color: rgba(245, 158, 11, 0.45); }
    .status-drifted { color: #38bdf8; border-color: rgba(56, 189, 248, 0.45); }
    .status-wall { color: #ef4444; border-color: rgba(239, 68, 68, 0.45); }
  </style>
</head>
<body>
  <div id="tooltip" class="floating-tip"></div>
  <div class="container">
    <header class="surface-card header">
      <div>
        <div class="row">
          <span class="pill">NShapes v${versionSafe}</span>
          <span class="pill status-ok">${SYNERGY_ATTR_IDS.length}-Node Synergy Graph · ${evoCount} Per-Weapon Evolutions</span>
          <span class="pill">Ridge Shapley + MAP-Elites Telemetry</span>
        </div>
        <h1>Adventure Balance, Synergy &amp; Evolution Atlas</h1>
        <p class="muted">
          Counterfactual simulation across <strong>${wCount}</strong> weapons, <strong>${pairCountStr}</strong> pairs (<strong>${synPairCountStr}</strong> Synergy Graph links), <strong>${evoCount}</strong> per-weapon timed evolutions, <strong>${fighterCount}</strong> fighters (160★ trees), and <strong>${levelCount}</strong> campaign levels.
        </p>
      </div>
      <nav class="row" role="tablist">
        <button class="tab-btn active" data-tab="overview">1. Synergy &amp; Endgame</button>
        <button class="tab-btn" data-tab="weapons">2. ${wCount} Weapons</button>
        <button class="tab-btn" data-tab="pairs">3. ${pairCountStr} Pairs &amp; ${evoCount} Evos</button>
        <button class="tab-btn" data-tab="fighters">4. ${fighterCount} Fighters × ${wCount}</button>
        <button class="tab-btn" data-tab="fun">5. MAP-Elites &amp; ${levelCount} Levels</button>
      </nav>
    </header>

    <section class="grid-6" id="kpi-strip"></section>

    <!-- TAB 1: SYNERGY & ENDGAME -->
    <section id="tab-overview" class="tab-panel stack">
      <div class="grid-12">
        <div class="surface-card col-8 stack">
          <div class="between">
            <div>
              <h2>3-Minute Endgame DPM Trajectory (0s → 180s, Log Scale)</h2>
              <p class="muted" style="margin:0">Power-free Base-vs-Mult + ${SYNERGY_ATTR_IDS.length}-Node Synergy Graph scaling: Unarmed (×1) → 1 Weapon → Synergy Pair → Full 5-Weapon + 160★ Tree Build</p>
            </div>
            <div class="row">
              <label class="muted" for="snowball-weapon-overlay">Overlay Weapon:</label>
              <select id="snowball-weapon-overlay"></select>
            </div>
          </div>
          <div class="canvas-box" style="height:330px"><canvas id="canvas-snowball"></canvas></div>
          <div class="grid-4" id="snowball-tier-cards"></div>
        </div>

        <div class="surface-card col-4 stack" style="justify-content:space-between">
          <div class="stack-sm">
            <h2>Endgame Attribution (Ridge Shapley)</h2>
            <p class="muted" style="margin:0">L2-regularized log-DPM regression across <strong id="covering-build-count"></strong> stratified 5-weapon + 160★ tree endgame builds.</p>
            <div id="top-shapley-list" class="stack-sm" style="margin-top:6px"></div>
          </div>
          <div class="surface-subtle stack-sm">
            <div class="bold">v${versionSafe} Audit Snapshot</div>
            <div class="muted" id="invariant-summary"></div>
          </div>
        </div>
      </div>

      <div class="surface-card stack">
        <div>
          <h2>Campaign Progression by World (Worlds 1–5 Main Path)</h2>
          <p class="muted" style="margin:0">Bare (no upgrades) vs. Invested knockout (★★) and mastery (★★★) rates alongside outcome-entropy suspense.</p>
        </div>
        <div class="table-wrap">
          <table id="table-world-summary">
            <thead>
              <tr>
                <th>World</th>
                <th>Bare ★1</th>
                <th>Bare ★★ (Target)</th>
                <th>Invested ★1</th>
                <th>Invested ★★ (Target)</th>
                <th>Invested ★★★</th>
                <th>Mean Suspense</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- TAB 2: 64 WEAPONS -->
    <section id="tab-weapons" class="tab-panel hidden stack">
      <div class="grid-12">
        <div class="surface-card col-7 stack">
          <div>
            <h2>Calm Dummy Late vs. World 4–5 Pressure+Surge Lift</h2>
            <p class="muted" style="margin:0">Above diagonal = shines under Shading Surge, Time Bombs, Snares &amp; Set-Parry. Click any dot to inspect.</p>
          </div>
          <div class="canvas-box" style="height:300px"><canvas id="canvas-weapon-scatter"></canvas></div>
        </div>
        <div class="surface-card col-5 stack" id="weapon-inspector"></div>
      </div>

      <div class="surface-card stack">
        <div class="between">
          <div class="row" id="role-filter-chips"></div>
          <div class="row">
            <input type="search" id="weapon-search" placeholder="Search ${wCount} weapons or Synergy tags..." />
            <select id="weapon-sort">
              <option value="shapley">Sort: Endgame Shapley ×</option>
              <option value="inBuild">Sort: In-Build Lift ×</option>
              <option value="pressAvg">Sort: Pressure+Surge ×</option>
              <option value="lateAvg">Sort: Dummy Late ×</option>
              <option value="earlyMax">Sort: Lv1 Early Max ×</option>
              <option value="endDpm">Sort: 3m End DPM ×</option>
              <option value="baseShare">Sort: Base Share %</option>
              <option value="skew">Sort: Pop-Off Skew (γ₁)</option>
              <option value="unique">Sort: Behavioral Uniqueness</option>
            </select>
          </div>
        </div>
        <div class="table-wrap max-h-520">
          <table id="table-weapons">
            <thead>
              <tr>
                <th data-sort="name">Weapon</th>
                <th data-sort="role">Shelf</th>
                <th data-sort="earlyMax">Lv1 Max</th>
                <th data-sort="lateAvg">Dummy Late</th>
                <th data-sort="pressAvg">Pressure</th>
                <th data-sort="inBuild">In-Build</th>
                <th data-sort="shapley">Shapley</th>
                <th data-sort="endDpm">3m End</th>
                <th data-sort="baseShare">Base %</th>
                <th data-sort="skew">Skew γ₁</th>
                <th data-sort="lean">Skill Lean</th>
                <th data-sort="nnDist">Nearest Twin</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- TAB 3: 2,016 PAIRS & 192 EVOLUTIONS -->
    <section id="tab-pairs" class="tab-panel hidden stack">
      <div class="grid-12">
        <div class="surface-card col-7 stack">
          <div class="between">
            <div>
              <h2>Complete ${wCount} × ${wCount} Synergy Matrix (${pairCountStr} Pairs)</h2>
              <p class="muted" style="margin:0">Grouped by Armory shelf. Green = super-additive (&gt;1.10×); Rose = sub-additive (&lt;0.85×); Gold dot = shared Synergy Graph node.</p>
            </div>
            <select id="matrix-metric">
              <option value="synergy">Color: Super-Additive Synergy</option>
              <option value="pairLift">Color: Total Pair Damage Lift</option>
            </select>
          </div>
          <div class="canvas-box" style="height:450px"><canvas id="canvas-pair-matrix"></canvas></div>
        </div>

        <div class="surface-card col-5 stack">
          <div class="between">
            <h2>Synergy Graph &amp; Emergent Combo Finder</h2>
            <input type="search" id="pair-search" placeholder="Filter by weapon or tag..." />
          </div>
          <div class="row" id="pair-mode-chips">
            <button class="chip-btn active" data-pairmode="synergy">Top Synergy Graph Pairs</button>
            <button class="chip-btn" data-pairmode="emergent">Emergent Non-Link Combos</button>
            <button class="chip-btn" data-pairmode="clash">Sub-Additive Overlaps</button>
          </div>
          <div class="table-wrap max-h-380">
            <table id="table-pairs">
              <thead>
                <tr>
                  <th>Weapon Pair</th>
                  <th>Pair Lift</th>
                  <th>Synergy</th>
                  <th>Shared Synergy Nodes</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="surface-card stack">
        <div class="between">
          <div>
            <h2>All ${evoCount} Per-Weapon Timed Evolutions Audit (Evo A / B / C)</h2>
            <p class="muted" style="margin:0">Each weapon's 3 evolutions measured vs. evolutions off (Total Lift) and vs. blank chassis (Rule Lift). Target band: 1.04–2.20× lift, 1.05–1.85× ruleLift, ≥0.35 triggers/fight.</p>
          </div>
          <div class="row">
            <input type="search" id="evo-search" placeholder="Search ${evoCount} evolutions or weapon..." />
            <select id="evo-filter">
              <option value="all">Filter: All (${evoCount})</option>
              <option value="healthy">Healthy (In Band &amp; 0 Dead)</option>
              <option value="zero-trig">Zero-Trigger / Dead Rules</option>
              <option value="over-cap">Above Ceiling (&gt;2.20×)</option>
              <option value="rank1">Within-Weapon #1 Only (64)</option>
            </select>
            <select id="evo-sort">
              <option value="ratio-desc">Sort: Highest Total Lift</option>
              <option value="ratio-asc">Sort: Lowest Total Lift</option>
              <option value="rule-desc">Sort: Highest Rule Lift</option>
              <option value="trig-desc">Sort: Most Triggers / Fight</option>
              <option value="trig-asc">Sort: Fewest Triggers / Fight</option>
              <option value="weapon">Sort: By Weapon &amp; Slot</option>
            </select>
          </div>
        </div>
        <div class="table-wrap max-h-420">
          <table id="table-evos">
            <thead>
              <tr>
                <th>Weapon</th>
                <th>Evolution (ID)</th>
                <th>Slot / Rank</th>
                <th>Condition</th>
                <th>Total Lift</th>
                <th>Rule Lift</th>
                <th>Triggers / Fight</th>
                <th>Dead Rules</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- TAB 4: 6 FIGHTERS -->
    <section id="tab-fighters" class="tab-panel hidden stack">
      <div class="grid-12">
        <div class="surface-card col-5 stack">
          <div>
            <h2>${fighterCount} Canonical Fighters × Skill Tree Scaling (0★ → 60★ → 160★)</h2>
            <p class="muted" style="margin:0">Unarmed World 4–5 Pressure+Surge lift across star budgets, survival rate, and full 5-weapon build Shapley multiplier.</p>
          </div>
          <div class="canvas-box" style="height:260px"><canvas id="canvas-fighters"></canvas></div>
          <div class="table-wrap">
            <table id="table-fighters">
              <thead>
                <tr>
                  <th>Fighter</th>
                  <th>0★</th>
                  <th>60★</th>
                  <th>160★ Press</th>
                  <th>160★ Dummy</th>
                  <th>Surv</th>
                  <th>Shapley</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>

        <div class="surface-card col-7 stack">
          <div>
            <h2>${fighterCount} Fighters × ${wCount} Weapons Affinity Matrix (${fighterCount * wCount} Cells)</h2>
            <p class="muted" style="margin:0">Measures (Fighter + Weapon) ÷ Fighter Alone at 90★ under Pressure+Surge. Green = high relative affinity; Rose = lower relative affinity.</p>
          </div>
          <div class="canvas-box" style="height:250px"><canvas id="canvas-fighter-weapons"></canvas></div>
          <div class="grid-2">
            <div class="surface-subtle stack-sm">
              <div class="bold">Top Signature Fighter × Weapon Synergies</div>
              <div id="list-fw-best" class="stack-sm"></div>
            </div>
            <div class="surface-subtle stack-sm">
              <div class="bold">Lowest Relative Affinity Watchlist</div>
              <div id="list-fw-watch" class="stack-sm"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="surface-card stack">
        <h2>Canonical Fighter Profiles &amp; Top Weapon Affinities</h2>
        <div class="grid-3" id="fighter-cards"></div>
      </div>
    </section>

    <!-- TAB 5: MAP-ELITES & 59 LEVELS -->
    <section id="tab-fun" class="tab-panel hidden stack">
      <div class="grid-12">
        <div class="surface-card col-7 stack">
          <div>
            <h2>MAP-Elites 6 × 6 Behavioral Niche Grid (${nichePct}% Occupied)</h2>
            <p class="muted" style="margin:0">Horizontal = Pure Tempo → Explosive Gamble. Vertical = Comfort/Auto → High-Skill Mastery. Click any cell to inspect.</p>
          </div>
          <div id="niche-grid-container" class="stack-sm"></div>
        </div>

        <div class="surface-card col-5 stack">
          <div>
            <h2>8D Cosine Nearest-Neighbor &amp; Pop-Off Skewness Audit</h2>
            <p class="muted" style="margin:0">Closest behavioral twins across all ${wCount} weapons + highest Set-hit skewness (γ₁) pop-off thrill picks.</p>
          </div>
          <div class="surface-subtle stack-sm">
            <div class="bold">Closest Behavioral Pairs (Lowest 8D Cosine Distance)</div>
            <div id="list-nearest-twins" class="stack-sm"></div>
          </div>
          <div class="surface-subtle stack-sm">
            <div class="bold">Highest Set-Hit Skewness γ₁ &amp; Pop-Off Leaders</div>
            <div id="list-popoff-leaders" class="stack-sm"></div>
          </div>
          <div class="surface-subtle stack-sm" id="niche-cell-detail">
            <div class="bold">Click any MAP-Elites cell to inspect its weapons or open design space</div>
          </div>
        </div>
      </div>

      <div class="surface-card stack">
        <div class="between">
          <div>
            <h2>${levelCount}-Level Campaign Progression Gap &amp; Bayesian Suspense Curve (Worlds 1–5)</h2>
            <p class="muted" style="margin:0">Bare vs. Invested knockout rates, clock/heart tension, and flagged blowout / wall / drifted audits.</p>
          </div>
          <div class="row" id="world-summary-pills"></div>
        </div>
        <div class="canvas-box" style="height:280px"><canvas id="canvas-campaign"></canvas></div>
        <div class="between">
          <div class="row" id="campaign-filter-chips"></div>
          <input type="search" id="campaign-search" placeholder="Filter by level ID or title..." />
        </div>
        <div class="table-wrap max-h-420">
          <table id="table-campaign">
            <thead>
              <tr>
                <th>ID</th>
                <th>Title</th>
                <th>W</th>
                <th>Kind</th>
                <th>Status</th>
                <th>Bare (Target)</th>
                <th>Invested (Target)</th>
                <th>Inv ★★★</th>
                <th>Clock Left</th>
                <th>Hearts Left</th>
                <th>Suspense</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
    </section>
  </div>

  <script id="atlas-data" type="application/json">${embeddedJson}</script>
  <script>
    (function () {
      const DATA = JSON.parse(document.getElementById('atlas-data').textContent);
      const ROLE_COLORS = {
        damage: '#ef4444',
        tricks: '#f59e0b',
        gambles: '#ec4899',
        board: '#8b5cf6',
        survival: '#10b981',
        insight: '#06b6d4',
        tempo: '#3b82f6',
        chains: '#eab308',
      };
      const ROLE_LABELS = Object.fromEntries(DATA.roles.map(function (r) { return [r.id, r.label]; }));
      const SLOT_LETTERS = ['A', 'B', 'C'];

      function esc(s) {
        return String(s == null ? '' : s)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      const state = {
        activeTab: 'overview',
        overlayWeaponId: 'blast-powder',
        selectedWeaponId: 'blast-powder',
        roleFilter: 'all',
        weaponSearch: '',
        weaponSort: 'shapley',
        weaponSortAsc: false,
        matrixMetric: 'synergy',
        pairMode: 'synergy',
        pairSearch: '',
        evoSearch: '',
        evoFilter: 'all',
        evoSort: 'ratio-desc',
        campaignFilter: 'all',
        campaignSearch: '',
      };

      function palette() {
        const cs = getComputedStyle(document.documentElement);
        return {
          text: cs.getPropertyValue('--foreground').trim() || '#f4f4f5',
          muted: cs.getPropertyValue('--muted-foreground').trim() || '#a1a1aa',
          grid: 'rgba(148,163,184,0.16)',
          border: cs.getPropertyValue('--border').trim() || 'rgba(244,244,245,0.16)',
          accent: cs.getPropertyValue('--primary').trim() || '#6366f1',
        };
      }

      const tip = document.getElementById('tooltip');
      function showTip(ev, html) {
        tip.innerHTML = html;
        tip.style.display = 'block';
        const x = Math.min(window.innerWidth - 340, ev.clientX + 14);
        const y = Math.min(window.innerHeight - 190, ev.clientY + 14);
        tip.style.left = Math.max(8, x) + 'px';
        tip.style.top = Math.max(8, y) + 'px';
      }
      function hideTip() { tip.style.display = 'none'; }

      function setupHiDPI(canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(200, rect.width);
        const h = Math.max(160, rect.height);
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { ctx: ctx, w: w, h: h };
      }

      function renderKPIs() {
        const s = DATA.snowball.stats;
        const evos = DATA.evolutions;
        const healthyEvos = evos.filter(function (e) { return e.ratio >= 1.04 && e.ratio <= 2.2 && e.triggers >= 0.15 && e.dead === 0; }).length;
        const zeroTrigEvos = evos.filter(function (e) { return e.triggers === 0; }).length;
        const lvls = DATA.campaign.levels;
        const okLvls = lvls.filter(function (l) { return l.status === 'ok'; }).length;
        const blowouts = lvls.filter(function (l) { return l.status === 'blowout'; }).length;
        const drifted = lvls.filter(function (l) { return l.status === 'drifted'; }).length;
        const walls = lvls.filter(function (l) { return l.status === 'wall'; }).length;

        const kpis = [
          {
            label: 'Base-vs-Mult Share',
            val: Math.round(s.meanBaseDamageShare * 100) + '% / ' + Math.round(s.soloBaseDamageShare * 100) + '%',
            sub: 'Full build / Solo (Target ≥ 60%)',
            color: s.meanBaseDamageShare >= 0.6 ? '#10b981' : '#f59e0b',
          },
          {
            label: 'Synergy Scaling Medians',
            val: '×' + s.singleMedian + ' / ×' + s.pairMedian,
            sub: '1-Weapon / Synergy Pair end DPM',
            color: '#3b82f6',
          },
          {
            label: 'Full 5-Weapon Endgame',
            val: '×' + Math.round(s.fullMean),
            sub: 'Med ×' + Math.round(s.fullMedian) + ' · P10 ×' + Math.round(s.fullP10) + ' – P90 ×' + Math.round(s.fullP90),
            color: '#ec4899',
          },
          {
            label: '192 Per-Weapon Evos',
            val: healthyEvos + ' / ' + evos.length,
            sub: zeroTrigEvos + ' zero-trigger solo · Evo A/B/C',
            color: '#8b5cf6',
          },
          {
            label: 'Synergy Pair Matrix',
            val: DATA.pairSummary.totalPairs.toLocaleString(),
            sub: DATA.pairSummary.synergyPairCount + ' Linked + ' + DATA.pairSummary.nonSynergyPairCount + ' Emergent',
            color: '#06b6d4',
          },
          {
            label: 'Campaign & Niches',
            val: okLvls + '/' + lvls.length + ' OK',
            sub: blowouts + ' blowout · ' + walls + ' wall · ' + drifted + ' drifted · ' + Math.round(DATA.nicheCoverage * 100) + '% niches',
            color: '#10b981',
          },
        ];
        document.getElementById('kpi-strip').innerHTML = kpis.map(function (k) {
          return '<div class="surface-card" style="padding:14px">' +
            '<div class="muted bold" style="font-size:11.5px">' + esc(k.label) + '</div>' +
            '<div class="kpi-val" style="color:' + k.color + '">' + esc(k.val) + '</div>' +
            '<div class="muted" style="font-size:11.5px;margin-top:2px">' + esc(k.sub) + '</div>' +
            '</div>';
        }).join('');
      }

      // ─── TAB 1: SYNERGY & ENDGAME ─────────────────────────────────────────
      function initTabOverview() {
        document.getElementById('covering-build-count').textContent = String(DATA.snowball.stats.buildCount);
        const sel = document.getElementById('snowball-weapon-overlay');
        const sortedWeapons = DATA.weapons.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
        sel.innerHTML = '<option value="">None (Tier Bands Only)</option>' + sortedWeapons.map(function (w) {
          return '<option value="' + esc(w.id) + '"' + (w.id === state.overlayWeaponId ? ' selected' : '') + '>' + esc(w.name) + ' (×' + w.endDpm + ')</option>';
        }).join('');
        sel.addEventListener('change', function () {
          state.overlayWeaponId = sel.value;
          drawSnowballChart();
        });

        const s = DATA.snowball.stats;
        const cards = [
          { title: 'Unarmed Baseline', val: '×1.0', sub: 'Pure Set speed', c: '#94a3b8' },
          { title: '1 Maxed Weapon', val: '×' + s.singleMedian, sub: 'Solo 3m end median', c: '#3b82f6' },
          { title: 'Synergy Pair', val: '×' + s.pairMedian, sub: 'Shared Synergy Graph link', c: '#f59e0b' },
          { title: 'Full 5W + 160★ Build', val: '×' + Math.round(s.fullMean), sub: 'Mean Syn Score ' + s.meanSynergyScore.toLocaleString(), c: '#ec4899' },
        ];
        document.getElementById('snowball-tier-cards').innerHTML = cards.map(function (c) {
          return '<div class="surface-subtle">' +
            '<div class="bold" style="font-size:11.5px;color:' + c.c + '">' + esc(c.title) + '</div>' +
            '<div style="font-size:16px;font-weight:800;margin-top:2px">' + esc(c.val) + '</div>' +
            '<div class="muted" style="font-size:11.5px">' + esc(c.sub) + '</div>' +
            '</div>';
        }).join('');

        const topShap = DATA.weapons.slice().sort(function (a, b) { return b.shapley - a.shapley; }).slice(0, 8);
        document.getElementById('top-shapley-list').innerHTML = topShap.map(function (w) {
          return '<div class="between" style="padding:4px 0;border-bottom:1px solid var(--border)">' +
            '<div><span class="dot" style="background:' + (ROLE_COLORS[w.role] || '#6366f1') + '"></span>' +
            '<span class="bold">' + esc(w.name) + '</span> <span class="muted">(' + esc(ROLE_LABELS[w.role]) + ')</span></div>' +
            '<span class="bold">×' + w.shapley.toFixed(2) + '</span></div>';
        }).join('');

        const p160s = DATA.fighters.curves.map(function (f) { return f.p160; });
        const fSpread = (Math.max.apply(null, p160s) / Math.max(0.01, Math.min.apply(null, p160s))).toFixed(2);
        const shapFs = DATA.fighters.curves.map(function (f) { return f.shapley; });
        const shapSpread = (Math.max.apply(null, shapFs) / Math.max(0.01, Math.min.apply(null, shapFs))).toFixed(2);
        const ratios = DATA.evolutions.map(function (e) { return e.ratio; });
        document.getElementById('invariant-summary').innerHTML =
          '• ' + DATA.evolutions.length + ' evos lift range: <strong>×' + Math.min.apply(null, ratios).toFixed(2) + '</strong> – <strong>×' + Math.max.apply(null, ratios).toFixed(2) + '</strong><br/>' +
          '• Fighter spread: <strong>' + fSpread + '×</strong> unarmed 160★ Press · <strong>' + shapSpread + '×</strong> full-build Shapley<br/>' +
          '• Generated: <span class="mono">' + esc(DATA.generatedAt.slice(0, 19).replace('T', ' ')) + 'Z</span>';

        document.querySelector('#table-world-summary tbody').innerHTML = DATA.campaign.byWorld.map(function (w) {
          return '<tr>' +
            '<td class="bold">World ' + w.world + '</td>' +
            '<td>' + Math.round(w.bareS1 * 100) + '%</td>' +
            '<td>' + Math.round(w.bare * 100) + '% <span class="muted">(' + Math.round(w.bareT * 100) + '%)</span></td>' +
            '<td>' + Math.round(w.invS1 * 100) + '%</td>' +
            '<td class="bold">' + Math.round(w.inv * 100) + '% <span class="muted">(' + Math.round(w.invT * 100) + '%)</span></td>' +
            '<td>' + Math.round(w.invS3 * 100) + '%</td>' +
            '<td>' + w.suspense.toFixed(2) + '</td>' +
            '</tr>';
        }).join('');
      }

      function drawSnowballChart() {
        const canvas = document.getElementById('canvas-snowball');
        if (!canvas || state.activeTab !== 'overview') return;
        const g = setupHiDPI(canvas);
        const ctx = g.ctx, w = g.w, h = g.h;
        const pal = palette();
        ctx.clearRect(0, 0, w, h);

        const pad = { l: 54, r: 22, t: 22, b: 34 };
        const pw = w - pad.l - pad.r;
        const ph = h - pad.t - pad.b;
        const maxVal = Math.max(300, DATA.snowball.stats.fullP90 * 1.4);
        const minLog = Math.log10(0.8);
        const maxLog = Math.log10(maxVal);
        const xOf = function (i) { return pad.l + (i / 5) * pw; };
        const yOf = function (val) {
          const lv = Math.log10(Math.max(0.8, val));
          return pad.t + ph - ((lv - minLog) / (maxLog - minLog)) * ph;
        };

        const ticks = [1, 3, 10, 30, 100, 300];
        ctx.font = '12px -apple-system, BlinkMacSystemFont, sans-serif';
        ticks.forEach(function (t) {
          if (t > maxVal) return;
          const y = yOf(t);
          ctx.strokeStyle = pal.grid;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(pad.l, y);
          ctx.lineTo(pad.l + pw, y);
          ctx.stroke();
          ctx.fillStyle = pal.muted;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText('×' + t, pad.l - 8, y);
        });

        DATA.snowball.windows.forEach(function (lbl, i) {
          ctx.fillStyle = pal.muted;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(lbl, xOf(i), pad.t + ph + 10);
        });

        const series = [
          { key: 'unarmed', label: 'Unarmed', color: '#94a3b8', fill: 'rgba(148,163,184,0.12)' },
          { key: 'singleWeapon', label: '1 Weapon', color: '#3b82f6', fill: 'rgba(59,130,246,0.16)' },
          { key: 'synergyPair', label: 'Synergy Pair', color: '#f59e0b', fill: 'rgba(245,158,11,0.16)' },
          { key: 'fullBuild', label: 'Full 5W Build', color: '#ec4899', fill: 'rgba(236,72,153,0.18)' },
        ];

        series.forEach(function (s) {
          const pts = DATA.snowball.tiers[s.key];
          ctx.fillStyle = s.fill;
          ctx.beginPath();
          pts.forEach(function (p, i) { i === 0 ? ctx.moveTo(xOf(i), yOf(p.p90)) : ctx.lineTo(xOf(i), yOf(p.p90)); });
          for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(xOf(i), yOf(pts[i].p10));
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = s.color;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          pts.forEach(function (p, i) { i === 0 ? ctx.moveTo(xOf(i), yOf(p.median)) : ctx.lineTo(xOf(i), yOf(p.median)); });
          ctx.stroke();

          pts.forEach(function (p, i) {
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(xOf(i), yOf(p.median), 3.5, 0, Math.PI * 2);
            ctx.fill();
          });
        });

        if (state.overlayWeaponId) {
          const wObj = DATA.weapons.find(function (x) { return x.id === state.overlayWeaponId; });
          if (wObj) {
            ctx.strokeStyle = '#10b981';
            ctx.setLineDash([6, 4]);
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            wObj.curve.forEach(function (v, i) { i === 0 ? ctx.moveTo(xOf(i), yOf(v)) : ctx.lineTo(xOf(i), yOf(v)); });
            ctx.stroke();
            ctx.setLineDash([]);
            wObj.curve.forEach(function (v, i) {
              ctx.fillStyle = '#10b981';
              ctx.beginPath();
              ctx.arc(xOf(i), yOf(v), 4, 0, Math.PI * 2);
              ctx.fill();
            });
          }
        }

        let lx = pad.l + 8;
        const ly = pad.t + 6;
        ctx.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
        series.forEach(function (s) {
          ctx.fillStyle = s.color;
          ctx.fillRect(lx, ly - 5, 10, 10);
          ctx.fillStyle = pal.text;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(s.label, lx + 14, ly);
          lx += ctx.measureText(s.label).width + 26;
        });
      }

      // ─── TAB 2: 64 WEAPONS ────────────────────────────────────────────────
      let weaponScatterPoints = [];

      function initTabWeapons() {
        const chipWrap = document.getElementById('role-filter-chips');
        const chips = [{ id: 'all', label: 'All (' + DATA.weapons.length + ')' }].concat(
          DATA.roles.map(function (r) { return { id: r.id, label: r.label }; })
        );
        chipWrap.innerHTML = chips.map(function (c) {
          return '<button class="chip-btn ' + (c.id === state.roleFilter ? 'active' : '') + '" data-role="' + esc(c.id) + '">' + esc(c.label) + '</button>';
        }).join('');
        chipWrap.querySelectorAll('button').forEach(function (btn) {
          btn.addEventListener('click', function () {
            state.roleFilter = btn.dataset.role;
            chipWrap.querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
            renderWeaponsTable();
            drawWeaponScatter();
          });
        });

        document.getElementById('weapon-search').addEventListener('input', function (e) {
          state.weaponSearch = e.target.value.trim().toLowerCase();
          renderWeaponsTable();
          drawWeaponScatter();
        });
        document.getElementById('weapon-sort').addEventListener('change', function (e) {
          state.weaponSort = e.target.value;
          state.weaponSortAsc = false;
          renderWeaponsTable();
        });
        document.querySelectorAll('#table-weapons th[data-sort]').forEach(function (th) {
          th.addEventListener('click', function () {
            const k = th.dataset.sort;
            if (state.weaponSort === k) state.weaponSortAsc = !state.weaponSortAsc;
            else {
              state.weaponSort = k;
              state.weaponSortAsc = k === 'name' || k === 'role' || k === 'nnDist';
            }
            renderWeaponsTable();
          });
        });

        const scatterCanvas = document.getElementById('canvas-weapon-scatter');
        scatterCanvas.addEventListener('mousemove', function (ev) {
          const rect = scatterCanvas.getBoundingClientRect();
          const mx = ev.clientX - rect.left;
          const my = ev.clientY - rect.top;
          const hit = weaponScatterPoints.find(function (p) { return Math.hypot(p.x - mx, p.y - my) < 9; });
          if (hit) {
            const w = hit.w;
            showTip(ev,
              '<div class="bold">' + esc(w.name) + ' <span class="muted">(' + esc(ROLE_LABELS[w.role]) + ')</span></div>' +
              '<div>Dummy Late: <strong>×' + w.lateAvg + '</strong> · Pressure: <strong>×' + w.pressAvg + '</strong></div>' +
              '<div>In-Build: <strong>×' + w.inBuild + '</strong> · Shapley: <strong>×' + w.shapley + '</strong></div>' +
              '<div>Base Share: <strong>' + Math.round(w.baseShare * 100) + '%</strong> · Skew γ₁: <strong>' + w.skew + '</strong></div>'
            );
          } else hideTip();
        });
        scatterCanvas.addEventListener('mouseleave', hideTip);
        scatterCanvas.addEventListener('click', function (ev) {
          const rect = scatterCanvas.getBoundingClientRect();
          const mx = ev.clientX - rect.left;
          const my = ev.clientY - rect.top;
          const hit = weaponScatterPoints.find(function (p) { return Math.hypot(p.x - mx, p.y - my) < 10; });
          if (hit) {
            state.selectedWeaponId = hit.w.id;
            renderWeaponInspector();
            renderWeaponsTable();
            drawWeaponScatter();
          }
        });

        renderWeaponInspector();
        renderWeaponsTable();
      }

      function filteredWeapons() {
        return DATA.weapons
          .filter(function (w) { return state.roleFilter === 'all' || w.role === state.roleFilter; })
          .filter(function (w) {
            if (!state.weaponSearch) return true;
            const q = state.weaponSearch;
            return w.name.toLowerCase().includes(q) ||
              w.id.includes(q) ||
              w.produces.join(' ').includes(q) ||
              w.consumes.join(' ').includes(q) ||
              w.growthWhat.toLowerCase().includes(q);
          })
          .sort(function (a, b) {
            const k = state.weaponSort;
            const dir = state.weaponSortAsc ? 1 : -1;
            if (typeof a[k] === 'string') return a[k].localeCompare(b[k]) * dir;
            return ((a[k] || 0) - (b[k] || 0)) * dir;
          });
      }

      function renderWeaponInspector() {
        const w = DATA.weapons.find(function (x) { return x.id === state.selectedWeaponId; }) || DATA.weapons[0];
        const band = DATA.targets.soloLate[w.role] || [1.0, 7.0];
        const evos = DATA.evolutions.filter(function (e) { return e.weaponId === w.id; });
        document.getElementById('weapon-inspector').innerHTML =
          '<div class="between">' +
            '<div>' +
              '<div class="row"><span class="dot" style="background:' + (ROLE_COLORS[w.role] || '#6366f1') + '"></span>' +
              '<h3>' + esc(w.name) + '</h3><span class="pill">' + esc(ROLE_LABELS[w.role]) + '</span></div>' +
              '<p class="muted" style="margin:6px 0 0;font-size:12px"><strong>Synergy:</strong> produces [' + esc(w.produces.join(', ') || '—') + '] · consumes [' + esc(w.consumes.join(', ') || '—') + ']</p>' +
            '</div>' +
            '<div style="text-align:right"><div class="muted" style="font-size:11px">Shapley</div><div style="font-size:18px;font-weight:800;color:var(--primary)">×' + w.shapley.toFixed(2) + '</div></div>' +
          '</div>' +
          '<div class="grid-3">' +
            '<div class="surface-subtle"><div class="muted">Shelf Band</div><div class="bold">[' + band[0] + '× – ' + band[1] + '×]</div></div>' +
            '<div class="surface-subtle"><div class="muted">Dummy / Press</div><div class="bold">×' + w.lateAvg + ' / ×' + w.pressAvg + '</div></div>' +
            '<div class="surface-subtle"><div class="muted">3m End / Base</div><div class="bold">×' + w.endDpm + ' (' + Math.round(w.baseShare * 100) + '%)</div></div>' +
            '<div class="surface-subtle"><div class="muted">Nov / Avg / Exp</div><div class="bold">' + w.lateNovice + ' / ' + w.lateAvg + ' / ' + w.lateExpert + '</div></div>' +
            '<div class="surface-subtle"><div class="muted">Skew γ₁ / Pop</div><div class="bold">' + w.skew + ' / ' + w.popOff + '×</div></div>' +
            '<div class="surface-subtle"><div class="muted">8D Twin</div><div class="bold truncate" title="' + esc(w.nnName) + '">' + esc(w.nnName) + ' (' + w.nnDist + ')</div></div>' +
          '</div>' +
          '<div class="stack-sm">' +
            '<div class="bold" style="font-size:12px">Per-Weapon Evolutions (Evo A / B / C)</div>' +
            evos.map(function (e) {
              return '<div class="between surface-subtle" style="padding:6px 10px">' +
                '<div><strong>Evo ' + SLOT_LETTERS[e.slotIndex] + ' · ' + esc(e.name) + '</strong> <span class="muted">(#' + e.rank + ')</span></div>' +
                '<div class="mono">×' + e.ratio.toFixed(2) + ' · rule ×' + e.ruleLift.toFixed(2) + ' · ' + e.triggers.toFixed(1) + '/f</div></div>';
            }).join('') +
          '</div>';
      }

      function renderWeaponsTable() {
        const rows = filteredWeapons();
        const tbody = document.querySelector('#table-weapons tbody');
        tbody.innerHTML = rows.map(function (w) {
          return '<tr class="interactive-row ' + (w.id === state.selectedWeaponId ? 'selected-row' : '') + '" data-wid="' + esc(w.id) + '">' +
            '<td class="bold"><span class="dot" style="background:' + (ROLE_COLORS[w.role] || '#6366f1') + '"></span>' + esc(w.name) + '</td>' +
            '<td class="muted">' + esc(ROLE_LABELS[w.role]) + '</td>' +
            '<td>×' + w.earlyMax.toFixed(2) + '</td>' +
            '<td>×' + w.lateAvg.toFixed(2) + '</td>' +
            '<td class="bold">×' + w.pressAvg.toFixed(2) + '</td>' +
            '<td>×' + w.inBuild.toFixed(2) + '</td>' +
            '<td class="bold" style="color:var(--primary)">×' + w.shapley.toFixed(2) + '</td>' +
            '<td>×' + w.endDpm.toFixed(1) + '</td>' +
            '<td>' + Math.round(w.baseShare * 100) + '%</td>' +
            '<td>' + w.skew.toFixed(2) + '</td>' +
            '<td>' + w.lean.toFixed(2) + '</td>' +
            '<td class="muted">' + esc(w.nnName) + ' (' + w.nnDist.toFixed(2) + ')</td>' +
            '</tr>';
        }).join('');

        tbody.querySelectorAll('tr').forEach(function (tr) {
          tr.addEventListener('click', function () {
            state.selectedWeaponId = tr.dataset.wid;
            renderWeaponInspector();
            renderWeaponsTable();
            drawWeaponScatter();
          });
        });
      }

      function drawWeaponScatter() {
        const canvas = document.getElementById('canvas-weapon-scatter');
        if (!canvas || state.activeTab !== 'weapons') return;
        const g = setupHiDPI(canvas);
        const ctx = g.ctx, w = g.w, h = g.h;
        const pal = palette();
        ctx.clearRect(0, 0, w, h);

        const rows = filteredWeapons();
        const pad = { l: 50, r: 20, t: 16, b: 36 };
        const pw = w - pad.l - pad.r;
        const ph = h - pad.t - pad.b;

        const minV = 0.8;
        const maxV = Math.max(4.5, Math.max.apply(null, rows.map(function (r) { return Math.max(r.lateAvg, r.pressAvg); }).concat([2]))) + 0.5;
        const xOf = function (v) { return pad.l + ((v - minV) / (maxV - minV)) * pw; };
        const yOf = function (v) { return pad.t + ph - ((v - minV) / (maxV - minV)) * ph; };

        ctx.font = '11.5px -apple-system, BlinkMacSystemFont, sans-serif';
        const step = maxV > 8 ? 2 : 1;
        for (let v = 1; v <= maxV; v += step) {
          ctx.strokeStyle = pal.grid;
          ctx.beginPath();
          ctx.moveTo(xOf(v), pad.t);
          ctx.lineTo(xOf(v), pad.t + ph);
          ctx.moveTo(pad.l, yOf(v));
          ctx.lineTo(pad.l + pw, yOf(v));
          ctx.stroke();
          ctx.fillStyle = pal.muted;
          ctx.textAlign = 'center';
          ctx.fillText('×' + v, xOf(v), pad.t + ph + 14);
          ctx.textAlign = 'right';
          ctx.fillText('×' + v, pad.l - 6, yOf(v) + 4);
        }

        ctx.strokeStyle = pal.muted;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(xOf(minV), yOf(minV));
        ctx.lineTo(xOf(maxV), yOf(maxV));
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = pal.muted;
        ctx.textAlign = 'center';
        ctx.fillText('Dummy Late Solo Lift →', pad.l + pw / 2, h - 4);

        weaponScatterPoints = [];
        rows.forEach(function (item) {
          const x = xOf(item.lateAvg);
          const y = yOf(item.pressAvg);
          const selected = item.id === state.selectedWeaponId;
          weaponScatterPoints.push({ x: x, y: y, w: item });
          ctx.fillStyle = ROLE_COLORS[item.role] || '#6366f1';
          ctx.beginPath();
          ctx.arc(x, y, selected ? 7 : 5, 0, Math.PI * 2);
          ctx.fill();
          if (selected) {
            ctx.strokeStyle = pal.text;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        });
      }

      // ─── TAB 3: 2,016 PAIRS & 192 EVOLUTIONS ──────────────────────────────
      let matrixGeom = null;
      const pairLookup = new Map();
      DATA.pairs.forEach(function (p) {
        pairLookup.set(p[0] + '|' + p[1], p);
        pairLookup.set(p[1] + '|' + p[0], p);
      });

      function initTabPairs() {
        document.getElementById('matrix-metric').addEventListener('change', function (e) {
          state.matrixMetric = e.target.value;
          drawPairMatrix();
        });
        document.querySelectorAll('#pair-mode-chips button').forEach(function (btn) {
          btn.addEventListener('click', function () {
            state.pairMode = btn.dataset.pairmode;
            document.querySelectorAll('#pair-mode-chips button').forEach(function (b) { b.classList.toggle('active', b === btn); });
            renderPairsTable();
          });
        });
        document.getElementById('pair-search').addEventListener('input', function (e) {
          state.pairSearch = e.target.value.trim().toLowerCase();
          renderPairsTable();
        });
        document.getElementById('evo-search').addEventListener('input', function (e) {
          state.evoSearch = e.target.value.trim().toLowerCase();
          renderEvosTable();
        });
        document.getElementById('evo-filter').addEventListener('change', function (e) {
          state.evoFilter = e.target.value;
          renderEvosTable();
        });
        document.getElementById('evo-sort').addEventListener('change', function (e) {
          state.evoSort = e.target.value;
          renderEvosTable();
        });

        const canvas = document.getElementById('canvas-pair-matrix');
        canvas.addEventListener('mousemove', function (ev) {
          if (!matrixGeom) return;
          const rect = canvas.getBoundingClientRect();
          const col = Math.floor((ev.clientX - rect.left - matrixGeom.ox) / matrixGeom.cell);
          const row = Math.floor((ev.clientY - rect.top - matrixGeom.oy) / matrixGeom.cell);
          const N = DATA.armoryOrder.length;
          if (col >= 0 && col < N && row >= 0 && row < N && col !== row) {
            const p = pairLookup.get(row + '|' + col);
            if (p) {
              const a = DATA.armoryOrder[row], b = DATA.armoryOrder[col];
              const attrs = p[5] || [];
              showTip(ev,
                '<div class="bold">' + esc(a.name) + ' + ' + esc(b.name) + '</div>' +
                '<div>Pair Lift: <strong>×' + p[2].toFixed(2) + '</strong> · Synergy: <strong>' + p[3].toFixed(2) + '×</strong></div>' +
                '<div>' + (attrs.length ? '<span style="color:#f59e0b">★ Shared Synergy: ' + esc(attrs.join(', ')) + '</span>' : '<span class="muted">Emergent Non-Link Pair</span>') + '</div>'
              );
              return;
            }
          }
          hideTip();
        });
        canvas.addEventListener('mouseleave', hideTip);

        renderPairsTable();
        renderEvosTable();
      }

      function drawPairMatrix() {
        const canvas = document.getElementById('canvas-pair-matrix');
        if (!canvas || state.activeTab !== 'pairs') return;
        const g = setupHiDPI(canvas);
        const ctx = g.ctx, w = g.w, h = g.h;
        const pal = palette();
        ctx.clearRect(0, 0, w, h);

        const N = DATA.armoryOrder.length;
        const pad = 20;
        const size = Math.min(w - pad * 2, h - pad * 2);
        const cell = size / N;
        const ox = (w - size) / 2;
        const oy = (h - size) / 2;
        matrixGeom = { ox: ox, oy: oy, cell: cell };

        for (let i = 0; i < N; i++) {
          ctx.fillStyle = ROLE_COLORS[DATA.armoryOrder[i].role] || '#6366f1';
          ctx.fillRect(ox + i * cell, oy - 8, Math.max(1, cell - 0.5), 5);
          ctx.fillRect(ox - 8, oy + i * cell, 5, Math.max(1, cell - 0.5));
        }

        for (let r = 0; r < N; r++) {
          for (let c = 0; c < N; c++) {
            const x = ox + c * cell, y = oy + r * cell;
            if (r === c) { ctx.fillStyle = pal.grid; ctx.fillRect(x, y, cell, cell); continue; }
            const p = pairLookup.get(r + '|' + c);
            if (!p) continue;
            if (state.matrixMetric === 'synergy') {
              const syn = p[3];
              if (syn >= 1.0) {
                const t = Math.min(1, (syn - 1.0) / 0.85);
                ctx.fillStyle = 'rgba(16, 185, 129, ' + (0.14 + 0.78 * t) + ')';
              } else {
                const t = Math.min(1, (1.0 - syn) / 0.45);
                ctx.fillStyle = 'rgba(244, 63, 94, ' + (0.10 + 0.65 * t) + ')';
              }
            } else {
              const lift = p[2];
              const t = Math.min(1, Math.max(0, (lift - 1.5) / 10));
              ctx.fillStyle = 'rgba(99, 102, 241, ' + (0.12 + 0.82 * t) + ')';
            }
            ctx.fillRect(x, y, Math.max(1, cell - 0.4), Math.max(1, cell - 0.4));
            if (p[5] && p[5].length > 0 && cell >= 4.5) {
              ctx.fillStyle = '#f59e0b';
              ctx.fillRect(x + cell * 0.34, y + cell * 0.34, Math.max(1.4, cell * 0.32), Math.max(1.4, cell * 0.32));
            }
          }
        }
      }

      function renderPairsTable() {
        let list = DATA.pairs.map(function (p) {
          return {
            a: DATA.armoryOrder[p[0]],
            b: DATA.armoryOrder[p[1]],
            pairLift: p[2],
            synergy: p[3],
            attrs: p[5] || [],
          };
        });
        if (state.pairMode === 'synergy') list = list.filter(function (x) { return x.attrs.length > 0; }).sort(function (a, b) { return b.pairLift - a.pairLift; });
        else if (state.pairMode === 'emergent') list = list.filter(function (x) { return x.attrs.length === 0; }).sort(function (a, b) { return b.synergy - a.synergy; });
        else list = list.sort(function (a, b) { return a.synergy - b.synergy; });

        if (state.pairSearch) {
          const q = state.pairSearch;
          list = list.filter(function (x) {
            return x.a.name.toLowerCase().includes(q) || x.b.name.toLowerCase().includes(q) || x.attrs.join(' ').includes(q);
          });
        }

        document.querySelector('#table-pairs tbody').innerHTML = list.slice(0, 60).map(function (x) {
          const col = x.synergy >= 1.1 ? '#10b981' : x.synergy < 0.85 ? '#ef4444' : 'inherit';
          return '<tr>' +
            '<td class="bold">' + esc(x.a.name) + ' + ' + esc(x.b.name) + '</td>' +
            '<td>×' + x.pairLift.toFixed(2) + '</td>' +
            '<td class="bold" style="color:' + col + '">' + x.synergy.toFixed(2) + '×</td>' +
            '<td class="muted">' + (x.attrs.length ? '★ ' + esc(x.attrs.join(', ')) : 'Emergent') + '</td>' +
            '</tr>';
        }).join('');
      }

      function renderEvosTable() {
        let list = DATA.evolutions.slice();
        if (state.evoFilter === 'healthy') list = list.filter(function (e) { return e.ratio >= 1.04 && e.ratio <= 2.2 && e.triggers >= 0.15 && e.dead === 0; });
        else if (state.evoFilter === 'zero-trig') list = list.filter(function (e) { return e.triggers === 0 || e.dead > 0; });
        else if (state.evoFilter === 'over-cap') list = list.filter(function (e) { return e.ratio > 2.2; });
        else if (state.evoFilter === 'rank1') list = list.filter(function (e) { return e.rank === 1; });

        if (state.evoSearch) {
          const q = state.evoSearch;
          list = list.filter(function (e) {
            return e.name.toLowerCase().includes(q) || e.id.includes(q) || e.weaponName.toLowerCase().includes(q) || e.conditionType.includes(q);
          });
        }

        list.sort(function (a, b) {
          if (state.evoSort === 'ratio-desc') return b.ratio - a.ratio;
          if (state.evoSort === 'ratio-asc') return a.ratio - b.ratio;
          if (state.evoSort === 'rule-desc') return b.ruleLift - a.ruleLift;
          if (state.evoSort === 'trig-desc') return b.triggers - a.triggers;
          if (state.evoSort === 'trig-asc') return a.triggers - b.triggers;
          return a.weaponName.localeCompare(b.weaponName) || a.slotIndex - b.slotIndex;
        });

        document.querySelector('#table-evos tbody').innerHTML = list.map(function (e) {
          const healthy = e.ratio >= 1.04 && e.ratio <= 2.2 && e.triggers >= 0.15 && e.dead === 0;
          const over = e.ratio > 2.2;
          const cls = healthy ? 'status-ok' : over ? 'status-wall' : 'status-blowout';
          const lbl = healthy ? 'Healthy' : over ? 'Over Cap' : e.triggers === 0 ? '0-Trig Solo' : e.dead > 0 ? 'Dead Rule' : 'Watch';
          return '<tr>' +
            '<td class="bold">' + esc(e.weaponName) + '</td>' +
            '<td><span class="bold">' + esc(e.name) + '</span> <span class="muted mono" style="font-size:11px">' + esc(e.id) + '</span></td>' +
            '<td>Evo ' + SLOT_LETTERS[e.slotIndex] + ' · #' + e.rank + '</td>' +
            '<td class="muted mono" style="font-size:11.5px">' + esc(e.conditionType) + '</td>' +
            '<td class="bold">×' + e.ratio.toFixed(2) + '</td>' +
            '<td>×' + e.ruleLift.toFixed(2) + '</td>' +
            '<td>' + e.triggers.toFixed(2) + '</td>' +
            '<td>' + e.dead + '</td>' +
            '<td><span class="pill ' + cls + '">' + lbl + '</span></td>' +
            '</tr>';
        }).join('');
      }

      // ─── TAB 4: 6 FIGHTERS ────────────────────────────────────────────────
      let fwGeom = null;
      const fwLookup = new Map();
      DATA.fighters.cells.forEach(function (c) { fwLookup.set(c[0] + '|' + c[1], c); });

      function initTabFighters() {
        document.querySelector('#table-fighters tbody').innerHTML = DATA.fighters.curves.map(function (f) {
          return '<tr>' +
            '<td class="bold" title="' + esc(f.blurb) + '">' + esc(f.fighter) + '</td>' +
            '<td>×' + f.p0.toFixed(2) + '</td>' +
            '<td>×' + f.p60.toFixed(2) + '</td>' +
            '<td class="bold">×' + f.p160.toFixed(2) + '</td>' +
            '<td>×' + f.d160.toFixed(2) + '</td>' +
            '<td>' + Math.round(f.surv160 * 100) + '%</td>' +
            '<td class="bold" style="color:var(--primary)">×' + f.shapley.toFixed(2) + '</td>' +
            '</tr>';
        }).join('');

        document.getElementById('list-fw-best').innerHTML = DATA.fighters.topSynergies.slice(0, 8).map(function (c) {
          return '<div class="between"><span><strong>' + esc(c.fighter) + '</strong> × ' + esc(c.weaponName) + '</span>' +
            '<span class="bold" style="color:#10b981">×' + c.lift.toFixed(2) + ' (' + c.affinity.toFixed(2) + '× aff)</span></div>';
        }).join('');

        document.getElementById('list-fw-watch').innerHTML = (DATA.fighters.antiSynergies.length
          ? DATA.fighters.antiSynergies.slice(0, 8)
          : [{ fighter: 'All 6 Fighters', weaponName: 'All Weapons', lift: 1.0, affinity: 1.0 }]
        ).map(function (c) {
          return '<div class="between"><span><strong>' + esc(c.fighter) + '</strong> × ' + esc(c.weaponName) + '</span>' +
            '<span class="bold">×' + c.lift.toFixed(2) + ' (' + c.affinity.toFixed(2) + '× aff)</span></div>';
        }).join('');

        document.getElementById('fighter-cards').innerHTML = DATA.fighters.curves.map(function (f, fi) {
          const topW = DATA.fighters.cells
            .filter(function (c) { return c[0] === fi; })
            .sort(function (a, b) { return b[3] - a[3]; })
            .slice(0, 4)
            .map(function (c) { return esc(DATA.armoryOrder[c[1]].name) + ' (' + c[3].toFixed(2) + '×)'; })
            .join(' · ');
          return '<div class="surface-subtle stack-sm">' +
            '<div class="between"><span class="bold" style="font-size:14px">' + esc(f.fighter) + '</span><span class="pill">Shapley ×' + f.shapley.toFixed(2) + '</span></div>' +
            '<div class="muted" style="font-size:12px">' + esc(f.blurb) + '</div>' +
            '<div style="font-size:11.5px"><strong>Top Affinities:</strong> ' + topW + '</div>' +
            '</div>';
        }).join('');

        const fwCanvas = document.getElementById('canvas-fighter-weapons');
        fwCanvas.addEventListener('mousemove', function (ev) {
          if (!fwGeom) return;
          const rect = fwCanvas.getBoundingClientRect();
          const col = Math.floor((ev.clientX - rect.left - fwGeom.ox) / fwGeom.cw);
          const row = Math.floor((ev.clientY - rect.top - fwGeom.oy) / fwGeom.rh);
          if (row >= 0 && row < DATA.fighters.curves.length && col >= 0 && col < DATA.armoryOrder.length) {
            const fname = DATA.fighters.curves[row].fighter;
            const wObj = DATA.armoryOrder[col];
            const cell = fwLookup.get(row + '|' + col);
            if (cell) {
              showTip(ev,
                '<div class="bold">' + esc(fname) + ' × ' + esc(wObj.name) + '</div>' +
                '<div>Weapon-on-Fighter Lift: <strong>×' + cell[2].toFixed(2) + '</strong></div>' +
                '<div>Relative Affinity: <strong>' + cell[3].toFixed(2) + '×</strong> · Total Lift: <strong>×' + cell[4].toFixed(2) + '</strong></div>'
              );
              return;
            }
          }
          hideTip();
        });
        fwCanvas.addEventListener('mouseleave', hideTip);
      }

      function drawFightersCharts() {
        const fCanvas = document.getElementById('canvas-fighters');
        if (!fCanvas || state.activeTab !== 'fighters') return;
        const g = setupHiDPI(fCanvas);
        const ctx = g.ctx, w = g.w, h = g.h;
        const pal = palette();
        ctx.clearRect(0, 0, w, h);

        const pad = { l: 44, r: 16, t: 16, b: 40 };
        const pw = w - pad.l - pad.r;
        const ph = h - pad.t - pad.b;
        const maxY = Math.max(6, Math.max.apply(null, DATA.fighters.curves.map(function (f) { return f.p160; }))) + 1;
        const yOf = function (v) { return pad.t + ph - (v / maxY) * ph; };

        ctx.font = '11.5px -apple-system, BlinkMacSystemFont, sans-serif';
        const step = maxY > 8 ? 2 : 1;
        for (let v = step; v <= maxY; v += step) {
          ctx.strokeStyle = pal.grid;
          ctx.beginPath();
          ctx.moveTo(pad.l, yOf(v));
          ctx.lineTo(pad.l + pw, yOf(v));
          ctx.stroke();
          ctx.fillStyle = pal.muted;
          ctx.textAlign = 'right';
          ctx.fillText('×' + v, pad.l - 6, yOf(v) + 4);
        }

        const gw = pw / DATA.fighters.curves.length;
        const colors = ['#94a3b8', '#3b82f6', '#10b981'];
        DATA.fighters.curves.forEach(function (f, i) {
          const gx = pad.l + i * gw + gw * 0.14;
          const bw = (gw * 0.72) / 3;
          [f.p0, f.p60, f.p160].forEach(function (val, bi) {
            const x = gx + bi * bw;
            const y = yOf(val);
            ctx.fillStyle = colors[bi];
            ctx.fillRect(x, y, bw - 2, pad.t + ph - y);
          });
          ctx.fillStyle = pal.text;
          ctx.textAlign = 'center';
          const shortName = f.fighter.replace('Orange ', '').replace('Emperor ', '');
          ctx.fillText(shortName, pad.l + i * gw + gw / 2, pad.t + ph + 16);
        });

        const fwCanvas = document.getElementById('canvas-fighter-weapons');
        const g2 = setupHiDPI(fwCanvas);
        const ctx2 = g2.ctx;
        ctx2.clearRect(0, 0, g2.w, g2.h);
        const ox = 112, oy = 12;
        const cw = (g2.w - ox - 12) / DATA.armoryOrder.length;
        const rh = (g2.h - oy - 14) / DATA.fighters.curves.length;
        fwGeom = { ox: ox, oy: oy, cw: cw, rh: rh };

        ctx2.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
        DATA.fighters.curves.forEach(function (f, r) {
          const y = oy + r * rh;
          ctx2.fillStyle = pal.text;
          ctx2.textAlign = 'right';
          ctx2.textBaseline = 'middle';
          ctx2.fillText(f.fighter.replace('Orange ', '').replace('Emperor ', ''), ox - 8, y + rh / 2);
          for (let c = 0; c < DATA.armoryOrder.length; c++) {
            const cell = fwLookup.get(r + '|' + c);
            if (!cell) continue;
            const aff = cell[3];
            if (aff >= 1.0) {
              const t = Math.min(1, (aff - 1.0) / 0.35);
              ctx2.fillStyle = 'rgba(16, 185, 129, ' + (0.18 + 0.75 * t) + ')';
            } else {
              const t = Math.min(1, (1.0 - aff) / 0.25);
              ctx2.fillStyle = 'rgba(244, 63, 94, ' + (0.14 + 0.65 * t) + ')';
            }
            ctx2.fillRect(ox + c * cw, y + 1, Math.max(1, cw - 0.6), Math.max(2, rh - 2));
          }
        });
      }

      // ─── TAB 5: MAP-ELITES & 59 CAMPAIGN LEVELS ───────────────────────────
      let campaignHoverBars = [];

      function initTabFun() {
        const container = document.getElementById('niche-grid-container');
        const styleHeaders = ['Pure Tempo', 'Cadence', 'Balanced', 'Hybrid Payoff', 'Heavy Strike', 'Explosive Gamble'];
        let html = '<div class="niche-grid" style="text-align:center;font-size:11.5px;font-weight:600;margin-bottom:4px">' +
          styleHeaders.map(function (s) { return '<div class="muted">' + esc(s) + '</div>'; }).join('') +
          '</div><div class="niche-grid">';

        for (let r = 5; r >= 0; r--) {
          for (let c = 0; c < 6; c++) {
            const cell = DATA.nicheGrid.find(function (x) { return x.col === c && x.row === r; });
            const count = cell.weapons.length;
            const elite = cell.weapons[0];
            html += '<div class="niche-cell ' + (count > 0 ? 'niche-filled' : 'niche-empty') + '" data-col="' + c + '" data-row="' + r + '">' +
              '<div class="muted truncate">' + esc(cell.agencyLabel.split(' ')[0]) + '</div>' +
              (count > 0
                ? '<div class="bold truncate" style="margin-top:2px" title="' + esc(elite.name) + '">' + esc(elite.name) + '</div>' +
                  '<div class="muted" style="margin-top:2px">' + count + ' · ×' + elite.score + '</div>'
                : '<div class="muted bold" style="margin-top:4px">Open</div><div class="muted">0 weapons</div>') +
              '</div>';
          }
        }
        html += '</div>';
        container.innerHTML = html;

        container.querySelectorAll('.niche-cell').forEach(function (el) {
          el.addEventListener('click', function () {
            const c = Number(el.dataset.col), r = Number(el.dataset.row);
            const cell = DATA.nicheGrid.find(function (x) { return x.col === c && x.row === r; });
            const detail = document.getElementById('niche-cell-detail');
            if (cell.weapons.length > 0) {
              detail.innerHTML = '<div class="bold">' + esc(cell.styleLabel) + ' × ' + esc(cell.agencyLabel) + ' (' + cell.weapons.length + ')</div>' +
                cell.weapons.map(function (w, idx) {
                  return '<div>' + (idx === 0 ? '★ ' : '• ') + '<strong>' + esc(w.name) + '</strong> (' + esc(ROLE_LABELS[w.role]) + ') — In-Build ×' + w.score + '</div>';
                }).join('');
            } else {
              detail.innerHTML = '<div class="bold" style="color:#f59e0b">Open Design Space: ' + esc(cell.styleLabel) + ' × ' + esc(cell.agencyLabel) + '</div>' +
                '<div class="muted">No current Armory weapon occupies this behavioral cell.</div>';
            }
          });
        });

        const seenTwin = new Set();
        const twins = [];
        DATA.weapons.slice().sort(function (a, b) { return a.nnDist - b.nnDist; }).forEach(function (w) {
          const key = [w.id, w.nnId].sort().join('|');
          if (!seenTwin.has(key)) { seenTwin.add(key); twins.push(w); }
        });
        document.getElementById('list-nearest-twins').innerHTML = twins.slice(0, 6).map(function (w) {
          return '<div class="between"><span><strong>' + esc(w.name) + '</strong> ↔ ' + esc(w.nnName) + '</span><span class="muted mono">dist ' + w.nnDist.toFixed(3) + '</span></div>';
        }).join('');

        document.getElementById('list-popoff-leaders').innerHTML = DATA.weapons.slice().sort(function (a, b) { return b.skew - a.skew; }).slice(0, 6).map(function (w) {
          return '<div class="between"><span><strong>' + esc(w.name) + '</strong> (' + esc(ROLE_LABELS[w.role]) + ')</span><span class="bold" style="color:#ec4899">γ₁ ' + w.skew.toFixed(2) + ' · ' + w.popOff.toFixed(1) + '×</span></div>';
        }).join('');

        document.getElementById('world-summary-pills').innerHTML = DATA.campaign.byWorld.map(function (w) {
          return '<span class="pill">W' + w.world + ': Bare ' + Math.round(w.bare * 100) + '% / Inv ' + Math.round(w.inv * 100) + '% · Susp ' + w.suspense.toFixed(2) + '</span>';
        }).join('');

        const lvls = DATA.campaign.levels;
        const cChips = [
          { id: 'all', label: 'All (' + lvls.length + ')' },
          { id: 'flagged', label: 'Flagged (' + lvls.filter(function (l) { return l.status !== 'ok'; }).length + ')' },
          { id: 'blowout', label: 'Blowout (' + lvls.filter(function (l) { return l.status === 'blowout'; }).length + ')' },
          { id: 'wall', label: 'Wall (' + lvls.filter(function (l) { return l.status === 'wall'; }).length + ')' },
          { id: 'drifted', label: 'Drifted (' + lvls.filter(function (l) { return l.status === 'drifted'; }).length + ')' },
          { id: 'boss-trial', label: 'Bosses & Trials' },
        ];
        const cWrap = document.getElementById('campaign-filter-chips');
        cWrap.innerHTML = cChips.map(function (c) {
          return '<button class="chip-btn ' + (c.id === state.campaignFilter ? 'active' : '') + '" data-cf="' + c.id + '">' + esc(c.label) + '</button>';
        }).join('');
        cWrap.querySelectorAll('button').forEach(function (btn) {
          btn.addEventListener('click', function () {
            state.campaignFilter = btn.dataset.cf;
            cWrap.querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
            renderCampaignTable();
          });
        });
        document.getElementById('campaign-search').addEventListener('input', function (e) {
          state.campaignSearch = e.target.value.trim().toLowerCase();
          renderCampaignTable();
        });
        renderCampaignTable();

        const cCanvas = document.getElementById('canvas-campaign');
        cCanvas.addEventListener('mousemove', function (ev) {
          const rect = cCanvas.getBoundingClientRect();
          const mx = ev.clientX - rect.left;
          const hit = campaignHoverBars.find(function (b) { return mx >= b.x && mx <= b.x + b.w; });
          if (hit) {
            const l = hit.l;
            showTip(ev,
              '<div class="bold">Level ' + esc(l.id) + ': ' + esc(l.title) + ' <span class="muted">(' + esc(l.kind) + ' · ' + esc(l.status) + ')</span></div>' +
              '<div>Bare Win: <strong>' + Math.round(l.bare * 100) + '%</strong> (target ' + Math.round(l.bareT * 100) + '%)</div>' +
              '<div>Invested Win: <strong>' + Math.round(l.inv * 100) + '%</strong> (target ' + Math.round(l.invT * 100) + '%) · ★★★ ' + Math.round(l.invS3 * 100) + '%</div>' +
              '<div>Suspense: <strong>' + l.suspense.toFixed(2) + '</strong> · Clock Left: ' + Math.round(l.timeLeft * 100) + '%</div>'
            );
          } else hideTip();
        });
        cCanvas.addEventListener('mouseleave', hideTip);
      }

      function renderCampaignTable() {
        let list = DATA.campaign.levels.slice();
        if (state.campaignFilter === 'flagged') list = list.filter(function (l) { return l.status !== 'ok'; });
        else if (state.campaignFilter === 'blowout' || state.campaignFilter === 'wall' || state.campaignFilter === 'drifted') {
          list = list.filter(function (l) { return l.status === state.campaignFilter; });
        } else if (state.campaignFilter === 'boss-trial') {
          list = list.filter(function (l) { return l.kind === 'boss' || l.kind === 'trial'; });
        }
        if (state.campaignSearch) {
          const q = state.campaignSearch;
          list = list.filter(function (l) { return l.id.toLowerCase().includes(q) || l.title.toLowerCase().includes(q); });
        }
        document.querySelector('#table-campaign tbody').innerHTML = list.map(function (l) {
          return '<tr>' +
            '<td class="bold mono">' + esc(l.id) + '</td>' +
            '<td class="bold">' + esc(l.title) + '</td>' +
            '<td>W' + l.world + '</td>' +
            '<td class="muted">' + esc(l.kind) + '</td>' +
            '<td><span class="pill status-' + esc(l.status) + '">' + esc(l.status) + '</span></td>' +
            '<td>' + Math.round(l.bare * 100) + '% <span class="muted">(' + Math.round(l.bareT * 100) + '%)</span></td>' +
            '<td class="bold">' + Math.round(l.inv * 100) + '% <span class="muted">(' + Math.round(l.invT * 100) + '%)</span></td>' +
            '<td>' + Math.round(l.invS3 * 100) + '%</td>' +
            '<td>' + Math.round(l.timeLeft * 100) + '%</td>' +
            '<td>' + Math.round(l.heartsLeft * 100) + '%</td>' +
            '<td>' + l.suspense.toFixed(2) + '</td>' +
            '</tr>';
        }).join('');
      }

      function drawCampaignChart() {
        const canvas = document.getElementById('canvas-campaign');
        if (!canvas || state.activeTab !== 'fun') return;
        const g = setupHiDPI(canvas);
        const ctx = g.ctx, w = g.w, h = g.h;
        const pal = palette();
        ctx.clearRect(0, 0, w, h);

        const pad = { l: 46, r: 16, t: 16, b: 36 };
        const pw = w - pad.l - pad.r;
        const ph = h - pad.t - pad.b;
        const yOf = function (v) { return pad.t + ph - v * ph; };

        ctx.font = '11.5px -apple-system, BlinkMacSystemFont, sans-serif';
        [0, 0.25, 0.5, 0.75, 1.0].forEach(function (v) {
          ctx.strokeStyle = pal.grid;
          ctx.beginPath();
          ctx.moveTo(pad.l, yOf(v));
          ctx.lineTo(pad.l + pw, yOf(v));
          ctx.stroke();
          ctx.fillStyle = pal.muted;
          ctx.textAlign = 'right';
          ctx.fillText(Math.round(v * 100) + '%', pad.l - 6, yOf(v) + 4);
        });

        const N = DATA.campaign.levels.length;
        const slot = pw / N;
        campaignHoverBars = [];

        DATA.campaign.levels.forEach(function (l, i) {
          const x = pad.l + i * slot;
          campaignHoverBars.push({ x: x, w: slot, l: l });
          const yInv = yOf(l.inv), yBare = yOf(l.bare);
          ctx.fillStyle = l.status === 'blowout' ? 'rgba(245, 158, 11, 0.35)' : l.status === 'drifted' ? 'rgba(56, 189, 248, 0.32)' : 'rgba(59, 130, 246, 0.26)';
          ctx.fillRect(x + 1, Math.min(yInv, yBare), Math.max(2, slot - 2), Math.max(2, Math.abs(yBare - yInv)));
          ctx.fillStyle = l.status === 'blowout' ? '#f59e0b' : l.status === 'wall' ? '#ef4444' : '#10b981';
          ctx.beginPath();
          ctx.arc(x + slot / 2, yInv, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#94a3b8';
          ctx.beginPath();
          ctx.arc(x + slot / 2, yBare, 2.5, 0, Math.PI * 2);
          ctx.fill();
          if (i === 0 || DATA.campaign.levels[i - 1].world !== l.world) {
            ctx.strokeStyle = pal.border;
            ctx.beginPath();
            ctx.moveTo(x, pad.t);
            ctx.lineTo(x, pad.t + ph);
            ctx.stroke();
            ctx.fillStyle = pal.text;
            ctx.textAlign = 'left';
            ctx.fillText('W' + l.world, x + 4, pad.t + ph + 16);
          }
        });

        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        DATA.campaign.levels.forEach(function (l, i) {
          const x = pad.l + i * slot + slot / 2;
          const y = yOf(l.suspense);
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      function redrawActiveCanvases() {
        if (state.activeTab === 'overview') drawSnowballChart();
        if (state.activeTab === 'weapons') drawWeaponScatter();
        if (state.activeTab === 'pairs') drawPairMatrix();
        if (state.activeTab === 'fighters') drawFightersCharts();
        if (state.activeTab === 'fun') drawCampaignChart();
      }

      document.querySelectorAll('.tab-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.activeTab = btn.dataset.tab;
          document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
          document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.toggle('hidden', p.id !== 'tab-' + state.activeTab); });
          requestAnimationFrame(redrawActiveCanvases);
        });
      });

      renderKPIs();
      initTabOverview();
      initTabWeapons();
      initTabPairs();
      initTabFighters();
      initTabFun();
      requestAnimationFrame(redrawActiveCanvases);
      window.addEventListener('resize', redrawActiveCanvases);
    })();
  </script>
</body>
</html>
`;
};
