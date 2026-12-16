/**
 * Extended balance analytics, Synergy Graph combo discovery, fun/uniqueness telemetry,
 * and self-contained interactive HTML Balance Atlas renderer.
 */
import type { CharacterName } from '@/types';
import type { AdventureSave, LevelDef, SynergyAttrId } from '../types';
import { LEVELS } from '../data/levels';
import { FIGHTERS } from '../data/fighters';
import { WEAPON_EVOLUTIONS } from '../data/evolutions';
import { WEAPON_ROLES, weaponRole, type WeaponRole } from '../data/weaponRoles';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '../data/armory';
import { PARRY_RULES } from '../data/parry';
import { SYNERGY_ATTR_IDS, beltSynergyOverlap, getWeaponSynergyProfile } from '../data/synergy';
import { SPIRE_CLASH_PAIRS } from '@/spire/engine/bridge';
import { MAX_WEAPON_LEVEL } from '../data/weaponStats';
import { WEAPON_GROWTH } from '../data/weaponGrowth';
import { createMaxedSave } from '../progress';
import { BOTS, simulateRun } from '../engine/bot';
import { investedMaxBeltPlan, isTrial, PUZZLE_CHARMS, realisticCampaignSave, starTargets, typicalMaxBeltPlan, winTargets, worldOf, type BuildPlan } from '../engine/botBuilds';
import { createRng } from '../engine/rng';
import { benches, evolutionLifts, gearAt, inBuild, normalizeWeaponPair, play, scaleBench, solo, type Bench, type EvolutionLift } from './lab';
import { clockLeftShare, makeDummyLevel, runBeltBatch, scanSetDamage, windowDpm } from './simUtils';
import { clamp, mean, median, percentile, pushMap, roundN, seedOf, skewness, solveRidge, stdDev, sumVals } from './stats';
import { BALANCE_TARGETS, PARTNER_WEAPONS, TIERS, type Tier } from './targets';
import pkg from '../../../package.json';

export { skewness, solveRidge };

const maxGearFields = () => gearAt(MAX_WEAPON_LEVEL, true, 6);
let pressureCached: Bench | null = null;

/** World 4–5 pressure bench: 3 traits + Shading Surge + Time Bombs/Snares + Set-Parry + 8 hearts + 150s timer. */
export const pressureBench = (): Bench => (pressureCached ??= {
  id: 'late',
  label: '3 traits + Shading Surge + Bombs/Snares + Set-Parry, level-5 tuned gear',
  level: makeDummyLevel('4-4', {
    name: 'Pressure Dummy', hp: 1e7, timer: 150, hearts: 8, traits: 3, shadingSurge: true, boardSize: undefined, useExplicitBoardSize: true,
    parry: { attackName: 'Pressure Strike', icon: 'lorc/sword-clash', counter: { kind: 'exact_same', count: 2 }, cooldownMs: 14000, windupMs: 16000, perfectWindowMs: PARRY_RULES.perfectWindowMs, penalty: 'heart' },
    hazards: { timeBombs: { every: 9, seconds: 14 }, snares: { every: 7 } },
  }),
  save: { ...createMaxedSave(), charms: [], ...maxGearFields() },
});

// ─── 1. Extended Weapon Telemetry + 8D Fingerprints + MAP-Elites ────────────

export const SNOWBALL_WINDOWS_MS = [30000, 60000, 90000, 120000, 150000, 180000] as const;

export interface BehaviorVector8D {
  directShare: number; collateralRate: number; tempoShift: number; safetyLift: number;
  cadenceSpeedup: number; burstSkew: number; rampSlope: number; skillLean: number;
}
export interface WeaponExtendedRow {
  id: string; name: string; role: WeaponRole; partner: boolean; growthWhat: string; growthGives: string;
  synergyProduces: readonly SynergyAttrId[]; synergyConsumes: readonly SynergyAttrId[];
  earlyAvg: number; earlyMin: number; earlyMax: number; midAvg: number;
  lateNovice: number; lateAvg: number; lateExpert: number; audienceLean: number; deadShare: number;
  inBuildLift: number; pressureNovice: number; pressureAvg: number; pressureSurvivalGain: number;
  snowballCurve: number[]; endDpmMultiple: number; snowballAccel: number; baseDamageShare: number;
  meanSynergyScore: number; meanGrowthStacks: number; meanEvosTriggered: number;
  setSkewness: number; popOffMultiple: number; p95ToMedianHit: number;
  behavior: BehaviorVector8D; nearestNeighborId: string; nearestNeighborName: string;
  nearestNeighborDist: number; uniquenessScore: number; styleAxis: number; agencyAxis: number; nicheCell: [number, number];
}
export interface NicheCellSummary {
  col: number; row: number; styleLabel: string; agencyLabel: string;
  weapons: { id: string; name: string; role: WeaponRole; score: number }[]; eliteId: string | null;
}
export interface WeaponExtendedSuite {
  baselineStartDpm: number; baselineEndDpm: number; baselineSnowballCurve: number[];
  meanBaseDamageShare: number; weapons: WeaponExtendedRow[]; nicheGrid: NicheCellSummary[]; nicheCoverage: number;
}

const traceScaleFight = (charms: readonly string[], runs: number, tier: Tier = 'average', extraSave: Partial<AdventureSave> = {}) => {
  const sb = scaleBench(), save: AdventureSave = { ...sb.save, ...extraSave, charms: [...charms] };
  const buckets = Array(SNOWBALL_WINDOWS_MS.length).fill(0);
  let startSum = 0, endSum = 0, synSum = 0, evoSum = 0, growthSum = 0, elapsedSum = 0, matchSum = 0;
  let bigSum = 0, totalSum = 0, colSum = 0, directSum = 0, bonusSum = 0, baseDmg = 0, setDmg = 0;
  const setHits: number[] = [];

  for (let i = 0; i < runs; i++) {
    const { state } = simulateRun(sb.level, save, BOTS[tier], seedOf(i), undefined, { skipPicks: true });
    SNOWBALL_WINDOWS_MS.forEach((hi, b) => {
      const lo = b === 0 ? 0 : SNOWBALL_WINDOWS_MS[b - 1];
      buckets[b] += state.log.filter(e => e.t >= lo && e.t < hi).reduce((a, e) => a + e.damage, 0) * 2;
    });
    const w = windowDpm(state.log, state.elapsedMs, 30000);
    startSum += w.start; endSum += w.end; synSum += sumVals(state.synergy);
    evoSum += state.evolutionsTriggered; growthSum += Object.values(state.growth).reduce((a, v) => a + v.stacks, 0);
    elapsedSum += state.elapsedMs; matchSum += state.matches; bigSum += state.biggestHit; totalSum += state.totalDamage;
    const d = scanSetDamage(state.log); baseDmg += d.baseDmg; setDmg += d.setDmg;
    let runCol = 0;
    for (const e of state.log) {
      if (e.kind !== 'set' || e.damage <= 0) continue;
      setHits.push(e.damage);
      if (!e.set) continue;
      const col = sumVals(e.set.collateral as Record<string, number>);
      runCol += col;
      const trig = Math.max(0, e.damage - e.setDamage) + Math.max(0, e.set.flatBonus);
      directSum += trig; bonusSum += trig + col;
    }
    colSum += runCol / Math.max(1, state.matches);
  }
  const d = Math.max(1, runs);
  return {
    dpmBuckets: buckets.map(v => v / d), startDpm: startSum / d, endDpm: endSum / d,
    baseDamageShare: setDmg > 0 ? baseDmg / setDmg : 1, synergyScore: synSum / d, evosTriggered: evoSum / d,
    growthStacks: growthSum / d, elapsedMs: elapsedSum / d, matches: matchSum / d, setDamages: setHits,
    biggestHit: bigSum / d, totalDamage: totalSum / d, collateralPerSet: colSum / d, directShare: bonusSum > 0 ? directSum / bonusSum : 0.5,
  };
};

const pressureSample = (charms: readonly string[], tier: Tier, runs: number, over: Partial<AdventureSave> = {}) => {
  const pb = pressureBench(), b = runBeltBatch(pb.level, { ...pb.save, ...over, charms: [...charms] }, runs, 1000, BOTS[tier]), d = Math.max(1, runs);
  return { meanDamage: mean(b.damages), survivalRate: b.survived / d, meanHearts: b.endHeartsSum / d };
};

const STYLE_LABELS = ['Pure Tempo', 'Cadence', 'Balanced Control', 'Hybrid Payoff', 'Heavy Strike', 'Explosive Gamble'];
const AGENCY_LABELS = ['Comfort / Auto', 'Safety Anchor', 'Steady Passive', 'Tactical Read', 'Active Hunt', 'High-Skill Mastery'];
const BEHAVIOR_KEYS: (keyof BehaviorVector8D)[] = ['directShare', 'collateralRate', 'tempoShift', 'safetyLift', 'cadenceSpeedup', 'burstSkew', 'rampSlope', 'skillLean'];

const cosineDist = (a: readonly number[], b: readonly number[]): number => {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom < 1e-9 ? 1 : Math.max(0, 1 - dot / denom);
};

export const measureWeaponsExtended = (runs = 10, buildCount = 10): WeaponExtendedSuite => {
  const bs = benches(), armory = bs.late.save.armory, nonPartner = armory.filter(id => !PARTNER_WEAPONS.includes(id));
  const noneEarly = Object.fromEntries(TIERS.map(t => [t, play(bs.early, [], t, runs)])) as Record<Tier, ReturnType<typeof play>>;
  const noneMid = play(bs.mid, [], 'average', runs);
  const noneLate = Object.fromEntries(TIERS.map(t => [t, play(bs.late, [], t, runs)])) as Record<Tier, ReturnType<typeof play>>;
  const pBaseNov = pressureSample([], 'novice', runs), pBaseAvg = pressureSample([], 'average', runs);
  const baseTrace = traceScaleFight([], runs, 'average'), normDpm = Math.max(1, baseTrace.startDpm);
  const baseRate = baseTrace.matches / Math.max(0.1, baseTrace.elapsedMs / 60000);

  const prelim = armory.map(id => {
    const w = getArmoryWeapon(id)!, g = WEAPON_GROWTH[id] ?? [], synProfile = getWeaponSynergyProfile(id);
    const earlyByTier = TIERS.map(t => solo(bs.early, id, t, runs, noneEarly[t]));
    const midLift = solo(bs.mid, id, 'average', runs, noneMid);
    const lateByTier = Object.fromEntries(TIERS.map(t => [t, solo(bs.late, id, t, runs, noneLate[t])])) as Record<Tier, ReturnType<typeof solo>>;
    const buildLift = inBuild(bs.late, id, 'average', Math.max(4, Math.floor(runs / 2)), nonPartner, 5, buildCount);
    const pNov = pressureSample([id], 'novice', runs), pAvg = pressureSample([id], 'average', runs), tr = traceScaleFight([id], runs, 'average');
    const medHit = Math.max(1, median(tr.setDamages)), p95Hit = Math.max(1, percentile(tr.setDamages, 0.95)), skew = skewness(tr.setDamages);
    const audienceLean = lateByTier.expert.ratio / Math.max(0.01, lateByTier.novice.ratio), accel = tr.endDpm / Math.max(1, tr.startDpm);
    const wepRate = tr.matches / Math.max(0.1, tr.elapsedMs / 60000);

    const behavior: BehaviorVector8D = {
      directShare: tr.directShare, collateralRate: tr.collateralPerSet, tempoShift: (tr.elapsedMs - baseTrace.elapsedMs) / 180000,
      safetyLift: (pNov.survivalRate - pBaseNov.survivalRate) + 0.15 * (pNov.meanHearts - pBaseNov.meanHearts),
      cadenceSpeedup: wepRate / Math.max(0.1, baseRate) - 1, burstSkew: Math.log1p(Math.max(0, skew)) + tr.biggestHit / Math.max(1, tr.totalDamage),
      rampSlope: Math.log(Math.max(0.2, accel)) + 0.08 * tr.growthStacks, skillLean: Math.log(Math.max(0.2, audienceLean)),
    };
    return {
      id, name: w.name, role: weaponRole(id), partner: PARTNER_WEAPONS.includes(id),
      growthWhat: g.map(d => d.look).join('; '), growthGives: g.map(d => d.gives).join('; '),
      synergyProduces: synProfile.produces, synergyConsumes: synProfile.consumes,
      earlyAvg: earlyByTier[1].ratio, earlyMin: Math.min(...earlyByTier.map(x => x.ratio)), earlyMax: Math.max(...earlyByTier.map(x => x.ratio)),
      midAvg: midLift.ratio, lateNovice: lateByTier.novice.ratio, lateAvg: lateByTier.average.ratio, lateExpert: lateByTier.expert.ratio,
      audienceLean, deadShare: Math.min(earlyByTier[1].dead, midLift.dead, lateByTier.average.dead), inBuildLift: buildLift.ratio,
      pressureNovice: pNov.meanDamage / Math.max(1, pBaseNov.meanDamage), pressureAvg: pAvg.meanDamage / Math.max(1, pBaseAvg.meanDamage),
      pressureSurvivalGain: pNov.survivalRate - pBaseNov.survivalRate, snowballCurve: tr.dpmBuckets.map(v => v / normDpm),
      endDpmMultiple: tr.endDpm / Math.max(1, baseTrace.endDpm), snowballAccel: accel, baseDamageShare: tr.baseDamageShare,
      meanSynergyScore: tr.synergyScore, meanGrowthStacks: tr.growthStacks, meanEvosTriggered: tr.evosTriggered,
      setSkewness: skew, popOffMultiple: tr.biggestHit / medHit, p95ToMedianHit: p95Hit / medHit, behavior,
    };
  });

  const bStats = Object.fromEntries(
    BEHAVIOR_KEYS.map(k => {
      const vs = prelim.map(w => w.behavior[k]);
      return [k, { m: mean(vs), sd: Math.max(1e-6, stdDev(vs)) }];
    })
  ) as Record<keyof BehaviorVector8D, { m: number; sd: number }>;
  const zVecs = prelim.map(w => BEHAVIOR_KEYS.map(k => (w.behavior[k] - bStats[k].m) / bStats[k].sd));
  const normAxis = (xs: readonly number[]) => {
    const p5 = percentile(xs, 0.04), sp = Math.max(1e-6, percentile(xs, 0.96) - p5);
    return xs.map(x => clamp(((x - p5) / sp) * 2 - 1, -0.98, 0.98));
  };
  const styleCoords = normAxis(zVecs.map(z => 0.4 * z[1] + 0.45 * z[5] + 0.2 * z[0] - 0.45 * z[2] - 0.35 * z[4]));
  const agencyCoords = normAxis(zVecs.map(z => 0.5 * z[7] + 0.35 * z[6] - 0.45 * z[3] - 0.2 * z[4]));

  const weapons: WeaponExtendedRow[] = prelim.map((w, i) => {
    let bestJ = -1, bestD = Infinity, sumD = 0;
    for (let j = 0; j < prelim.length; j++) if (i !== j) { const d = cosineDist(zVecs[i], zVecs[j]); sumD += d; if (d < bestD) { bestD = d; bestJ = j; } }
    const sx = styleCoords[i], ay = agencyCoords[i];
    return {
      ...w, nearestNeighborId: prelim[bestJ]?.id ?? '', nearestNeighborName: prelim[bestJ]?.name ?? '',
      nearestNeighborDist: bestD, uniquenessScore: sumD / Math.max(1, prelim.length - 1), styleAxis: sx, agencyAxis: ay,
      nicheCell: [clamp(Math.floor(((sx + 1) / 2) * 6), 0, 5), clamp(Math.floor(((ay + 1) / 2) * 6), 0, 5)],
    };
  });

  const nicheGrid: NicheCellSummary[] = [];
  let occupied = 0;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 6; col++) {
      const cw = weapons.filter(w => w.nicheCell[0] === col && w.nicheCell[1] === row).map(w => ({ id: w.id, name: w.name, role: w.role, score: w.inBuildLift })).sort((a, b) => b.score - a.score);
      if (cw.length) occupied++;
      nicheGrid.push({ col, row, styleLabel: STYLE_LABELS[col], agencyLabel: AGENCY_LABELS[row], weapons: cw, eliteId: cw[0]?.id ?? null });
    }
  }
  return {
    baselineStartDpm: baseTrace.startDpm, baselineEndDpm: baseTrace.endDpm,
    baselineSnowballCurve: baseTrace.dpmBuckets.map(v => v / normDpm),
    meanBaseDamageShare: mean(weapons.filter(w => !w.partner).map(w => w.baseDamageShare)),
    weapons, nicheGrid, nicheCoverage: occupied / 36,
  };
};

// ─── 2. Pair Synergy Matrix & Per-Weapon 3-Evolution Suite ──────────────────

export interface PairSynergyEntry { a: string; b: string; sharedSynergyAttrs: SynergyAttrId[]; pairLift: number; additiveLift: number; synergy: number; epistasis: number; evoStarts: number }
export interface EvolutionExtendedRow extends EvolutionLift { name: string; withinWeaponRank: 1 | 2 | 3; weaponOutputLift: number }
export interface PairSynergySuite {
  armoryIds: string[]; soloLifts: Record<string, number>; totalPairs: number; synergyPairCount: number; nonSynergyPairCount: number;
  pairs: PairSynergyEntry[]; topSynergyGraphPairs: PairSynergyEntry[]; topEmergentSynergies: PairSynergyEntry[];
  clashes: PairSynergyEntry[]; evolutions: EvolutionExtendedRow[];
}

export const measurePairSynergyMatrix = (pairRuns = 3, evoRuns = 8): PairSynergySuite => {
  const bench = benches().late, armory = bench.save.armory, baseDmg = Math.max(1, mean(play(bench, [], 'average', pairRuns).damage));
  const soloDmg: Record<string, number> = {}, soloLifts: Record<string, number> = {};
  for (const id of armory) { const m = mean(play(bench, [id], 'average', pairRuns).damage); soloDmg[id] = m; soloLifts[id] = m / baseDmg; }

  const recheckRuns = Math.max(pairRuns, 10), recheckSolo = new Map<string, number>();
  let noneRecheck: ReturnType<typeof play> | null = null;
  const getRecheckSolo = (id: string) => { let m = recheckSolo.get(id); if (m === undefined) { m = mean(play(bench, [id], 'average', recheckRuns).damage); recheckSolo.set(id, m); } return m; };

  const pairs: PairSynergyEntry[] = [];
  for (let i = 0; i < armory.length; i++) {
    for (let j = i + 1; j < armory.length; j++) {
      const a = armory[i], b = armory[j], ordered = normalizeWeaponPair(a, b);
      let both = play(bench, ordered, 'average', pairRuns), meanBoth = mean(both.damage), curBase = baseDmg, curA = soloDmg[a], curB = soloDmg[b];
      let syn = (meanBoth - curBase) / Math.max(1, curA - curBase + (curB - curBase));
      if (pairRuns <= 4 && (syn < 0.85 || syn > 1.5)) {
        curBase = Math.max(1, mean((noneRecheck ??= play(bench, [], 'average', recheckRuns)).damage));
        curA = getRecheckSolo(a); curB = getRecheckSolo(b);
        both = play(bench, ordered, 'average', recheckRuns); meanBoth = mean(both.damage);
        syn = (meanBoth - curBase) / Math.max(1, curA - curBase + (curB - curBase));
      }
      const pairLift = meanBoth / curBase;
      pairs.push({
        a, b, sharedSynergyAttrs: beltSynergyOverlap(a, [b]), pairLift, additiveLift: (curA + curB - curBase) / curBase,
        synergy: syn, epistasis: Math.log(Math.max(0.05, pairLift) / Math.max(0.05, (curA / curBase) * (curB / curBase))), evoStarts: mean(both.evolutions),
      });
    }
  }

  const evoNameById = Object.fromEntries(WEAPON_EVOLUTIONS.map(e => [e.id, e.name]));
  const rawEvos = evolutionLifts(bench, 'average', evoRuns), byWeapon = new Map<string, EvolutionLift[]>(), rankByEvo = new Map<string, 1 | 2 | 3>();
  for (const e of rawEvos) pushMap(byWeapon, e.weaponId, e);
  for (const list of byWeapon.values()) {
    const sc = (e: EvolutionLift) => Math.pow(Math.max(0.05, e.ratio), 0.55) * Math.pow(Math.max(0.05, e.ruleLift), 0.45);
    [...list].sort((x, y) => sc(y) - sc(x) || x.variantIndex - y.variantIndex).forEach((e, idx) => rankByEvo.set(e.id, Math.min(3, idx + 1) as 1 | 2 | 3));
  }
  const withSyn = pairs.filter(p => p.sharedSynergyAttrs.length > 0), withoutSyn = pairs.filter(p => p.sharedSynergyAttrs.length === 0);
  return {
    armoryIds: [...armory], soloLifts, totalPairs: pairs.length, synergyPairCount: withSyn.length, nonSynergyPairCount: withoutSyn.length, pairs,
    topSynergyGraphPairs: [...withSyn].sort((x, y) => y.pairLift - x.pairLift).slice(0, 30),
    topEmergentSynergies: [...withoutSyn].sort((x, y) => y.synergy - x.synergy).slice(0, 30),
    clashes: pairs.filter(p => p.synergy < 0.78 || p.pairLift < Math.max(soloLifts[p.a], soloLifts[p.b]) * 0.92).sort((x, y) => x.synergy - y.synergy).slice(0, 30),
    evolutions: rawEvos.map(e => ({ ...e, name: evoNameById[e.id] ?? e.id, withinWeaponRank: rankByEvo.get(e.id) ?? 1, weaponOutputLift: Math.max(0.1, (soloLifts[e.weaponId] ?? 1) * Math.max(0.5, e.ratio)) })),
  };
};

export interface GambleClashRow { a: string; b: string; pairLift: number; synergy: number; survivalRate: number; survivalDelta: number; documented: boolean }

export const measureGambleClashes = (runs = 4, onlyPairs?: readonly (readonly [string, string])[]): GambleClashRow[] => {
  const gambles = ALL_ARMORY_WEAPON_IDS.filter(id => weaponRole(id) === 'gambles');
  const pairList: [string, string][] = onlyPairs ? onlyPairs.map(([a, b]) => [a, b]) : gambles.flatMap((a, i) => gambles.slice(i + 1).map((b): [string, string] => [a, b]));
  const base = pressureSample([], 'average', runs), soloCache = new Map<string, ReturnType<typeof pressureSample>>();
  const getSolo = (id: string) => { let h = soloCache.get(id); if (!h) { h = pressureSample([id], 'average', runs); soloCache.set(id, h); } return h; };
  return pairList.map(([a, b]) => {
    const sa = getSolo(a), sb = getSolo(b), both = pressureSample([a, b], 'average', runs);
    return {
      a, b, pairLift: both.meanDamage / Math.max(1, base.meanDamage),
      synergy: (both.meanDamage - base.meanDamage) / Math.max(1, sa.meanDamage - base.meanDamage + (sb.meanDamage - base.meanDamage)),
      survivalRate: both.survivalRate, survivalDelta: both.survivalRate - Math.min(sa.survivalRate, sb.survivalRate),
      documented: SPIRE_CLASH_PAIRS.some(p => (p.a === a && p.b === b) || (p.a === b && p.b === a)),
    };
  });
};

// ─── 3. Fighters × Weapons Affinity Matrix ──────────────────────────────────

export interface FighterCurveRow {
  fighter: CharacterName; passives: readonly string[]; blurb: string;
  dummy0Stars: number; dummy60Stars: number; dummy160Stars: number;
  pressure0Stars: number; pressure60Stars: number; pressure160Stars: number; pressureSurvival160: number;
}
export interface FighterWeaponCell { fighter: CharacterName; weaponId: string; totalLift: number; weaponOnFighterLift: number; affinity: number }
export interface FighterMatrixSuite { curves: FighterCurveRow[]; cells: FighterWeaponCell[]; signatureSynergies: FighterWeaponCell[]; antiSynergies: FighterWeaponCell[] }

const playFighterBench = (bench: Bench, fighter: CharacterName, charms: readonly string[], tier: Tier, runs: number) => {
  const b = runBeltBatch(bench.level, { ...bench.save, selectedFighter: fighter, unlockedFighters: FIGHTERS.map(f => f.name), charms: [...charms] }, runs, 1000, BOTS[tier]);
  return { meanDamage: mean(b.damages), survival: b.survived / Math.max(1, runs) };
};

export const measureFighterMatrix = (curveRuns = 8, cellRuns = 4): FighterMatrixSuite => {
  const late = benches().late, press = pressureBench(), armory = [...ALL_ARMORY_WEAPON_IDS];
  const bareBenchDmg = (b: Bench) => Math.max(1, mean(runBeltBatch(b.level, b.save, curveRuns, 1000, BOTS.average, { disablePassives: true }).damages));
  const bareDummyDmg = bareBenchDmg(late), barePressDmg = bareBenchDmg(press);

  const curves: FighterCurveRow[] = FIGHTERS.map(f => {
    const d0 = playFighterBench(late, f.name, [], 'average', curveRuns).meanDamage / bareDummyDmg;
    const p0 = playFighterBench(press, f.name, [], 'average', curveRuns), pLift = p0.meanDamage / barePressDmg;
    return { fighter: f.name, passives: f.passives, blurb: f.blurb, dummy0Stars: d0, dummy60Stars: d0, dummy160Stars: d0, pressure0Stars: pLift, pressure60Stars: pLift, pressure160Stars: pLift, pressureSurvival160: p0.survival };
  });

  const fighterBase = Object.fromEntries(FIGHTERS.map(f => [f.name, playFighterBench(press, f.name, [], 'average', cellRuns).meanDamage])) as Record<CharacterName, number>;
  const rawCells: Omit<FighterWeaponCell, 'affinity'>[] = [];
  for (const f of FIGHTERS) {
    for (const wId of armory) {
      const partner = PARTNER_WEAPONS.includes(wId);
      const base = partner ? playFighterBench(press, f.name, ['blast-powder'], 'average', cellRuns).meanDamage : fighterBase[f.name];
      const res = playFighterBench(press, f.name, partner ? ['blast-powder', wId] : [wId], 'average', cellRuns);
      rawCells.push({ fighter: f.name, weaponId: wId, totalLift: res.meanDamage / barePressDmg, weaponOnFighterLift: res.meanDamage / Math.max(1, base) });
    }
  }
  const meanByW = Object.fromEntries(armory.map(wId => [wId, Math.max(0.01, mean(rawCells.filter(c => c.weaponId === wId).map(c => c.weaponOnFighterLift)))]));
  const cells: FighterWeaponCell[] = rawCells.map(c => ({ ...c, affinity: c.weaponOnFighterLift / meanByW[c.weaponId] }));
  return {
    curves, cells,
    signatureSynergies: [...cells].sort((a, b) => b.affinity - a.affinity).slice(0, 24),
    antiSynergies: cells.filter(c => c.weaponOnFighterLift < 0.97 || c.affinity < 0.85).sort((a, b) => a.weaponOnFighterLift - b.weaponOnFighterLift).slice(0, 24),
  };
};

// ─── 4. Covering-Array Endgame Shapley & Campaign Suspense ──────────────────

export interface FanBandWindow { windowLabel: string; p10: number; median: number; mean: number; p90: number }
export interface ShapleyAttribution { id: string; name: string; kind: 'weapon' | 'fighter'; role?: WeaponRole; shapleyMult: number; appearances: number }
export interface CoveringArraySuite {
  buildCount: number; meanBaseDamageShare: number; meanSynergyScore: number;
  snowballTiers: { unarmed: FanBandWindow[]; singleWeapon: FanBandWindow[]; synergyPair: FanBandWindow[]; fullBuild: FanBandWindow[] };
  endMultipleStats: { singleMedian: number; pairMedian: number; fullMedian: number; fullMean: number; fullP10: number; fullP90: number };
  weaponShapley: ShapleyAttribution[]; fighterShapley: ShapleyAttribution[];
}

const WINDOW_LABELS = ['0–30s', '30–60s', '60–90s', '90–120s', '120–150s', '150–180s'];
const summarizeFan = (curves: readonly (readonly number[])[]): FanBandWindow[] =>
  WINDOW_LABELS.map((windowLabel, idx) => { const c = curves.map(x => x[idx] ?? 0); return { windowLabel, p10: percentile(c, 0.1), median: median(c), mean: mean(c), p90: percentile(c, 0.9) }; });

export const measureCoveringArrayShapley = (passesPerSlot = 15, runsPerBuild = 3): CoveringArraySuite => {
  const armory = scaleBench().save.armory, rng = createRng(20261115);
  const baseTrace = traceScaleFight([], Math.max(6, runsPerBuild * 2), 'average');
  const baseEnd = Math.max(1, baseTrace.endDpm), baseStart = Math.max(1, baseTrace.startDpm);
  const traceGroup = (belts: readonly (readonly string[])[]) => {
    const curves: number[][] = [], ends: number[] = [];
    for (const belt of belts) { const tr = traceScaleFight(belt, runsPerBuild, 'average'); curves.push(tr.dpmBuckets.map(v => v / baseStart)); ends.push(tr.endDpm / baseEnd); }
    return { curves, ends };
  };

  const single = traceGroup(armory.filter(x => !PARTNER_WEAPONS.includes(x)).map(id => [id]));
  const allSynPairs: [string, string][] = [];
  for (let i = 0; i < armory.length; i++) for (let j = i + 1; j < armory.length; j++) if (beltSynergyOverlap(armory[i], [armory[j]]).length > 0) allSynPairs.push(normalizeWeaponPair(armory[i], armory[j]));
  const pair = traceGroup(rng.shuffle(allSynPairs).slice(0, 36));

  const pool: string[] = [], totalBuilds = passesPerSlot * 13;
  while (pool.length < totalBuilds * 5 + 10) pool.push(...rng.shuffle([...armory]));
  const fullCurves: number[][] = [], fullEnds: number[] = [], fullBase: number[] = [], fullSyn: number[] = [], X: number[][] = [], y: number[] = [];
  const wAppear = Array(armory.length).fill(0), fAppear = Array(FIGHTERS.length).fill(0);
  const upgrades = { heavy_hitter: 3, tough_hide: 3, hourglass: 3, sharp_eyes: 3, charm_belt: 1, evolution_lab: 2 };

  for (let b = 0, cursor = 0; b < totalBuilds; b++) {
    const charms: string[] = [];
    while (charms.length < 5) { const cand = pool[cursor++ % pool.length]; if (!charms.includes(cand)) charms.push(cand); }
    if (charms[0] === 'understudy') [charms[0], charms[1]] = [charms[1], charms[0]];
    const fIdx = b % FIGHTERS.length;
    const tr = traceScaleFight(charms, runsPerBuild, 'average', { ...createMaxedSave(), ...maxGearFields(), upgrades, selectedFighter: FIGHTERS[fIdx].name });
    const effEnd = tr.endDpm / baseEnd;
    fullCurves.push(tr.dpmBuckets.map(v => v / baseStart)); fullEnds.push(effEnd); fullBase.push(tr.baseDamageShare); fullSyn.push(tr.synergyScore);

    const row = Array(1 + armory.length + (FIGHTERS.length - 1)).fill(0);
    row[0] = 1;
    for (const cId of charms) { const wi = armory.indexOf(cId); if (wi >= 0) { row[1 + wi] = 1; wAppear[wi]++; } }
    fAppear[fIdx]++; if (fIdx > 0) row[1 + armory.length + (fIdx - 1)] = 1;
    X.push(row); y.push(Math.log(Math.max(0.2, effEnd)));
  }

  const beta = solveRidge(X, y, 2.5), wBetas = armory.map((_, i) => beta[1 + i]), wMean = mean(wBetas);
  const fBetas = FIGHTERS.map((_, i) => (i === 0 ? 0 : beta[1 + armory.length + (i - 1)])), fMean = mean(fBetas);
  return {
    buildCount: totalBuilds, meanBaseDamageShare: mean(fullBase), meanSynergyScore: mean(fullSyn),
    snowballTiers: { unarmed: summarizeFan([baseTrace.dpmBuckets.map(v => v / baseStart)]), singleWeapon: summarizeFan(single.curves), synergyPair: summarizeFan(pair.curves), fullBuild: summarizeFan(fullCurves) },
    endMultipleStats: { singleMedian: median(single.ends), pairMedian: median(pair.ends), fullMedian: median(fullEnds), fullMean: mean(fullEnds), fullP10: percentile(fullEnds, 0.1), fullP90: percentile(fullEnds, 0.9) },
    weaponShapley: armory
      .map((id, i): ShapleyAttribution => ({
        id, name: getArmoryWeapon(id)!.name, kind: 'weapon', role: weaponRole(id),
        shapleyMult: Math.exp(wBetas[i] - wMean), appearances: wAppear[i],
      }))
      .sort((a, b) => b.shapleyMult - a.shapleyMult),
    fighterShapley: FIGHTERS
      .map((f, i): ShapleyAttribution => ({
        id: f.name, name: f.name, kind: 'fighter', shapleyMult: Math.exp(fBetas[i] - fMean), appearances: fAppear[i],
      }))
      .sort((a, b) => b.shapleyMult - a.shapleyMult),
  };
};

export interface CampaignLevelRow {
  id: string; title: string; world: number; kind: string; bareStar1Rate: number; bareWinRate: number; bareStar3Rate: number; bareTarget: number;
  investedStar1Rate: number; investedWinRate: number; investedStar3Rate: number; investedTarget: number; investedStar3Target: number;
  progressionGap: number; meanTimeLeftShare: number; meanHeartsLeftShare: number; suspenseScore: number; status: 'ok' | 'blowout' | 'wall' | 'drifted';
}
export interface CampaignSuspenseSuite {
  levels: CampaignLevelRow[];
  byWorld: { world: number; bareStar1Mean: number; bareMean: number; bareTarget: number; investedStar1Mean: number; investedMean: number; investedTarget: number; investedStar3Mean: number; meanSuspense: number }[];
}

export const measureCampaignSuspense = (runs = 20): CampaignSuspenseSuite => {
  const evalPlan = (level: LevelDef, basePlan: BuildPlan, tier: 'typical' | 'invested') => {
    const plan: BuildPlan = { ...basePlan, keepCharms: basePlan.keepCharms ?? !!PUZZLE_CHARMS[level.id] };
    const save = realisticCampaignSave(level, tier);
    let star1 = 0, wins = 0, star3 = 0, timeShares = 0, heartShares = 0;
    for (let i = 0; i < runs; i++) {
      const { state, stars } = simulateRun(level, save, BOTS.average, seedOf(i), plan);
      if (state.status === 'won') { star1++; if (state.endReason === 'defeated') wins++; if (stars > 0) star3++; }
      timeShares += clockLeftShare(level, state, 0.35);
      heartShares += state.maxHearts && state.hearts !== null ? Math.max(0, state.hearts) / state.maxHearts : 1;
    }
    const d = Math.max(1, runs);
    return { star1Rate: star1 / d, winRate: wins / d, star3Rate: star3 / d, meanTimeLeftShare: timeShares / d, meanHeartsLeftShare: heartShares / d };
  };

  const levels: CampaignLevelRow[] = LEVELS.map(l => {
    const t = winTargets(l), st = starTargets(l), bare = evalPlan(l, typicalMaxBeltPlan(l), 'typical'), inv = evalPlan(l, investedMaxBeltPlan(l), 'invested');
    const suspenseScore = Math.min(1, 0.55 * (4 * inv.winRate * (1 - inv.winRate)) + 0.45 * (Math.max(0, 1 - inv.meanTimeLeftShare * 1.4) * 0.6 + Math.max(0, 1 - inv.meanHeartsLeftShare) * 0.4));
    const drifted = Math.abs(bare.winRate - t.bare) > 0.22 || Math.abs(inv.winRate - t.invested) > 0.22;
    const status: CampaignLevelRow['status'] = drifted ? 'drifted' : inv.winRate < 0.3 ? 'wall' : (l.isBoss || !!l.branchOf) && inv.winRate > 0.95 && inv.meanTimeLeftShare > 0.55 ? 'blowout' : 'ok';
    return {
      id: l.id, title: l.name, world: worldOf(l), kind: l.isBoss ? 'boss' : isTrial(l) ? 'trial' : l.branchOf ? 'side' : 'main',
      bareStar1Rate: bare.star1Rate, bareWinRate: bare.winRate, bareStar3Rate: bare.star3Rate, bareTarget: t.bare,
      investedStar1Rate: inv.star1Rate, investedWinRate: inv.winRate, investedStar3Rate: inv.star3Rate, investedTarget: t.invested,
      investedStar3Target: st.investedStar3, progressionGap: inv.winRate - bare.winRate,
      meanTimeLeftShare: inv.meanTimeLeftShare, meanHeartsLeftShare: inv.meanHeartsLeftShare, suspenseScore, status,
    };
  });

  const byWorld = [1, 2, 3, 4, 5].map(w => {
    const rs = levels.filter(r => r.world === w && r.kind === 'main' && r.id !== '1-1');
    return {
      world: w, bareStar1Mean: mean(rs.map(r => r.bareStar1Rate)), bareMean: mean(rs.map(r => r.bareWinRate)), bareTarget: mean(rs.map(r => r.bareTarget)),
      investedStar1Mean: mean(rs.map(r => r.investedStar1Rate)), investedMean: mean(rs.map(r => r.investedWinRate)), investedTarget: mean(rs.map(r => r.investedTarget)),
      investedStar3Mean: mean(rs.map(r => r.investedStar3Rate)), meanSuspense: mean(rs.map(r => r.suspenseScore)),
    };
  });
  return { levels, byWorld };
};

export interface FullBalanceAtlasData {
  generatedAt: string; version: string; roles: typeof WEAPON_ROLES; targets: typeof BALANCE_TARGETS;
  weaponsSuite: WeaponExtendedSuite; pairSuite: PairSynergySuite; fighterSuite: FighterMatrixSuite;
  coveringSuite: CoveringArraySuite; campaignSuite: CampaignSuspenseSuite;
}

export const runFullBalanceAtlas = (opts?: {
  weaponRuns?: number; buildCount?: number; pairRuns?: number; evoRuns?: number;
  fighterRuns?: number; coveringPasses?: number; campaignRuns?: number; version?: string;
}): FullBalanceAtlasData => ({
  generatedAt: new Date().toISOString(), version: opts?.version ?? pkg.version, roles: WEAPON_ROLES, targets: BALANCE_TARGETS,
  weaponsSuite: measureWeaponsExtended(opts?.weaponRuns ?? 10, opts?.buildCount ?? 10),
  pairSuite: measurePairSynergyMatrix(opts?.pairRuns ?? 3, opts?.evoRuns ?? 8),
  fighterSuite: measureFighterMatrix(opts?.fighterRuns ?? 8, Math.max(3, Math.floor((opts?.fighterRuns ?? 8) / 2))),
  coveringSuite: measureCoveringArrayShapley(opts?.coveringPasses ?? 14, 3),
  campaignSuite: measureCampaignSuspense(opts?.campaignRuns ?? 20),
});

// ─── 5. Standalone Interactive HTML Balance Atlas Renderer ──────────────────

const r2 = (n: number) => roundN(n, 2), r3 = (n: number) => roundN(n, 3);
const htmlTable = (id: string, cols: readonly string[], cls = '') =>
  `<div class="tw ${cls}"><table id="${id}"><thead><tr>${cols.map(c => (c.includes(':') ? `<th data-sort="${c.split(':')[0]}">${c.split(':')[1]}</th>` : `<th>${c}</th>`)).join('')}</tr></thead><tbody></tbody></table></div>`;
const htmlSelect = (id: string, opts: readonly (readonly [string, string])[]) =>
  `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`;

const ATLAS_CSS = `:root{--bg:#0f1117;--fg:#f4f4f5;--card:#171a23;--bdr:rgba(244,244,245,.14);--mut:#a1a1aa;--pri:#6366f1}
@media(prefers-color-scheme:light){:root:not(.dark){--bg:#f8fafc;--fg:#0f172a;--card:#fff;--bdr:rgba(15,23,42,.13);--mut:#64748b;--pri:#4f46e5}}
*{box-sizing:border-box}body{margin:0;padding:20px;background:var(--bg);color:var(--fg);font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif}
.wrap{max-width:1440px;margin:0 auto;display:flex;flex-direction:column;gap:18px}.card{background:var(--card);border:1px solid var(--bdr);border-radius:12px;padding:18px}
.sub{background:color-mix(in srgb,var(--fg) 4%,var(--card));border:1px solid var(--bdr);border-radius:10px;padding:12px}.mut{color:var(--mut)}.bold{font-weight:700}.mono{font-family:ui-monospace,Menlo,monospace}.hidden{display:none!important}
.row,.between{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.between{justify-content:space-between}.stack,.stack-sm{display:flex;flex-direction:column;gap:12px}.stack-sm{gap:6px}
.hdr h1{margin:4px 0;font-size:22px;font-weight:800}.hdr p,h2,h3{margin:0}h2,h3{font-size:15px;font-weight:700}.kpi-val{font-size:21px;font-weight:800;margin-top:2px}
.g6{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}.g4{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}.g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.g2{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:16px}.g12{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px}
.c8{grid-column:span 8}.c7{grid-column:span 7}.c5{grid-column:span 5}.c4{grid-column:span 4}@media(max-width:1024px){.c8,.c7,.c5,.c4{grid-column:span 12}}
.tab-btn,.chip-btn{border-radius:8px;font:600 12px/1 inherit;color:var(--mut);cursor:pointer;white-space:nowrap}.tab-btn{padding:8px 13px;border:1px solid transparent;background:transparent}.chip-btn{padding:5px 10px;border-radius:999px;border:1px solid var(--bdr);background:var(--card)}
.tab-btn.active,.chip-btn.active{color:var(--fg);background:color-mix(in srgb,var(--pri) 19%,var(--card));border-color:color-mix(in srgb,var(--pri) 52%,var(--bdr))}
.pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:600;border:1px solid var(--bdr);background:color-mix(in srgb,var(--fg) 5%,var(--card));white-space:nowrap}
input[type=search],select{background:var(--card);color:var(--fg);border:1px solid var(--bdr);border-radius:8px;padding:6px 10px;font-size:12.5px}
.tw{overflow:auto}.mh520{max-height:520px}.mh420{max-height:420px}.mh380{max-height:380px}table{width:100%;border-collapse:collapse;font-size:12.5px}
th{text-align:left;padding:8px 9px;font-size:11.5px;color:var(--mut);border-bottom:1px solid var(--bdr);position:sticky;top:0;background:var(--card);cursor:pointer;white-space:nowrap;z-index:2}
td{padding:7px 9px;border-bottom:1px solid color-mix(in srgb,var(--bdr) 60%,transparent)}tr.irow{cursor:pointer}tr.irow:hover td{background:color-mix(in srgb,var(--pri) 8%,var(--card))}tr.sel td{background:color-mix(in srgb,var(--pri) 16%,var(--card))}
.dot{display:inline-block;width:9px;height:9px;border-radius:999px;margin-right:6px}.cbox{width:100%;position:relative}canvas{width:100%;height:100%;display:block}
.tip{position:fixed;pointer-events:none;z-index:50;background:var(--card);color:var(--fg);border:1px solid var(--bdr);border-radius:10px;padding:10px 12px;font-size:12px;box-shadow:0 10px 28px rgba(0,0,0,.32);max-width:330px;display:none}
.ngrid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}.ncell{min-height:74px;padding:8px;border-radius:8px;border:1px solid var(--bdr);font-size:11.5px;cursor:pointer}.nempty{border-style:dashed;background:color-mix(in srgb,var(--fg) 2%,var(--bg))}.nfilled{background:color-mix(in srgb,var(--pri) 11%,var(--card))}
.trunc{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.status-ok{color:#10b981;border-color:rgba(16,185,129,.4)}.status-blowout{color:#f59e0b;border-color:rgba(245,158,11,.45)}.status-drifted{color:#38bdf8;border-color:rgba(56,189,248,.45)}.status-wall{color:#ef4444;border-color:rgba(239,68,68,.45)}`;

const ATLAS_SCRIPT = `(() => {
const D = JSON.parse(document.getElementById('atlas-data').textContent);
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const RC = { damage:'#ef4444', tricks:'#f59e0b', gambles:'#ec4899', board:'#8b5cf6', survival:'#10b981', insight:'#06b6d4', tempo:'#3b82f6', chains:'#eab308' };
const RL = Object.fromEntries(D.roles.map(r => [r.id, r.label])), SLOTS = ['A','B','C'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const pct = n => Math.round(n * 100) + '%', x2 = n => '×' + n.toFixed(2);
const S = { tab:'overview', overlay:'blast-powder', sel:'blast-powder', role:'all', wq:'', ws:'shapley', wasc:false, mm:'synergy', pm:'synergy', pq:'', eq:'', ef:'all', es:'ratio-desc', cf:'all', cq:'' };
const tip = $('#tooltip');
const showTip = (e, h) => { tip.innerHTML = h; tip.style.display = 'block'; tip.style.left = Math.max(8, Math.min(innerWidth - 340, e.clientX + 14)) + 'px'; tip.style.top = Math.max(8, Math.min(innerHeight - 190, e.clientY + 14)) + 'px'; };
const hideTip = () => { tip.style.display = 'none'; };
const hiDPI = cv => {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
  const w = Math.max(200, r.width), h = Math.max(160, r.height);
  if (cv.width !== Math.round(w*d) || cv.height !== Math.round(h*d)) { cv.width = Math.round(w*d); cv.height = Math.round(h*d); }
  const ctx = cv.getContext('2d'), cs = getComputedStyle(document.documentElement);
  ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
  return { ctx, w, h, p: { fg: cs.getPropertyValue('--fg').trim() || '#f4f4f5', mut: cs.getPropertyValue('--mut').trim() || '#a1a1aa', bdr: cs.getPropertyValue('--bdr').trim() || 'rgba(244,244,245,.16)', grid: 'rgba(148,163,184,.16)' } };
};
const rows = (sel, rs) => {
  $(sel + ' tbody').innerHTML = rs.map(r => typeof r === 'string' ? r : '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('');
};
const bindChips = (sel, items, key, fn) => {
  const w = $(sel);
  w.innerHTML = items.map(c => '<button class="chip-btn ' + (c.id === S[key] ? 'active' : '') + '" data-v="' + esc(c.id) + '">' + esc(c.label) + '</button>').join('');
  w.querySelectorAll('button').forEach(b => b.onclick = () => {
    S[key] = b.dataset.v;
    w.querySelectorAll('button').forEach(o => o.classList.toggle('active', o === b));
    fn();
  });
};
const bindTip = (cv, fn) => {
  cv.onmousemove = e => { const r = cv.getBoundingClientRect(), h = fn(e.clientX - r.left, e.clientY - r.top); h ? showTip(e, h) : hideTip(); };
  cv.onmouseleave = hideTip;
};
const drawGridY = (ctx, pad, pw, ticks, yOf, fmt, p) => {
  ctx.font = '11.5px -apple-system,sans-serif';
  ticks.forEach(t => {
    const y = yOf(t); ctx.strokeStyle = p.grid;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
    ctx.fillStyle = p.mut; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(fmt(t), pad.l - 7, y);
  });
};
const heatRGBA = (v, hiSpan, loSpan) => v >= 1 ? 'rgba(16,185,129,'+(0.16+0.76*Math.min(1,(v-1)/hiSpan))+')' : 'rgba(244,63,94,'+(0.12+0.65*Math.min(1,(1-v)/loSpan))+')';
const healthyEvo = e => e.ratio >= 1.04 && e.ratio <= 2.2 && e.triggers >= 0.15 && e.dead === 0;

// Overview & KPIs
(() => {
  const s = D.snowball.stats, ev = D.evolutions, lv = D.campaign.levels;
  $('#kpi-strip').innerHTML = [
    ['Base-vs-Mult Share', pct(s.meanBaseDamageShare)+' / '+pct(s.soloBaseDamageShare), 'Full build / Solo (Target ≥ 60%)', s.meanBaseDamageShare>=0.6?'#10b981':'#f59e0b'],
    ['Synergy Scaling Medians', '×'+s.singleMedian+' / ×'+s.pairMedian, '1-Weapon / Synergy Pair end DPM', '#3b82f6'],
    ['Full 5-Weapon Endgame', '×'+Math.round(s.fullMean), 'Med ×'+Math.round(s.fullMedian)+' · P10 ×'+Math.round(s.fullP10)+' – P90 ×'+Math.round(s.fullP90), '#ec4899'],
    [ev.length+' Per-Weapon Evos', ev.filter(healthyEvo).length+' / '+ev.length, ev.filter(e=>e.triggers===0).length+' zero-trigger solo · Evo A/B/C', '#8b5cf6'],
    ['Synergy Pair Matrix', D.pairSummary.totalPairs.toLocaleString(), D.pairSummary.synergyPairCount+' Linked + '+D.pairSummary.nonSynergyPairCount+' Emergent', '#06b6d4'],
    ['Campaign & Niches', lv.filter(l=>l.status==='ok').length+'/'+lv.length+' OK', lv.filter(l=>l.status==='blowout').length+' blowout · '+lv.filter(l=>l.status==='wall').length+' wall · '+lv.filter(l=>l.status==='drifted').length+' drifted · '+pct(D.nicheCoverage)+' niches', '#10b981'],
  ].map(([l,v,sub,c]) => '<div class="card" style="padding:14px"><div class="mut bold" style="font-size:11.5px">'+esc(l)+'</div><div class="kpi-val" style="color:'+c+'">'+esc(v)+'</div><div class="mut" style="font-size:11.5px;margin-top:2px">'+esc(sub)+'</div></div>').join('');
  $('#covering-build-count').textContent = String(s.buildCount);
  const ov = $('#snowball-weapon-overlay');
  ov.innerHTML = '<option value="">None (Tier Bands Only)</option>' + [...D.weapons].sort((a,b)=>a.name.localeCompare(b.name)).map(w => '<option value="'+esc(w.id)+'"'+(w.id===S.overlay?' selected':'')+'>'+esc(w.name)+' (×'+w.endDpm+')</option>').join('');
  ov.onchange = () => { S.overlay = ov.value; drawSnowball(); };
  $('#snowball-tier-cards').innerHTML = [['Unarmed Baseline','×1.0','Pure Set speed','#94a3b8'],['1 Maxed Weapon','×'+s.singleMedian,'Solo 3m end median','#3b82f6'],['Synergy Pair','×'+s.pairMedian,'Shared Synergy Graph link','#f59e0b'],['Full 5W + 160★ Build','×'+Math.round(s.fullMean),'Mean Syn Score '+s.meanSynergyScore.toLocaleString(),'#ec4899']].map(([t,v,sub,c]) => '<div class="sub"><div class="bold" style="font-size:11.5px;color:'+c+'">'+esc(t)+'</div><div style="font-size:16px;font-weight:800;margin-top:2px">'+esc(v)+'</div><div class="mut" style="font-size:11.5px">'+esc(sub)+'</div></div>').join('');
  $('#top-shapley-list').innerHTML = [...D.weapons].sort((a,b)=>b.shapley-a.shapley).slice(0,8).map(w => '<div class="between" style="padding:4px 0;border-bottom:1px solid var(--bdr)"><div><span class="dot" style="background:'+(RC[w.role]||'#6366f1')+'"></span><b>'+esc(w.name)+'</b> <span class="mut">('+esc(RL[w.role])+')</span></div><b>'+x2(w.shapley)+'</b></div>').join('');
  const sp = a => (Math.max(...a)/Math.max(0.01,Math.min(...a))).toFixed(2), ratios = ev.map(e=>e.ratio);
  $('#invariant-summary').innerHTML = '• '+ev.length+' evos lift range: <b>'+x2(Math.min(...ratios))+'</b> – <b>'+x2(Math.max(...ratios))+'</b><br/>• Fighter spread: <b>'+sp(D.fighters.curves.map(f=>f.p160))+'×</b> Press · <b>'+sp(D.fighters.curves.map(f=>f.shapley))+'×</b> Shapley<br/>• Generated: <span class="mono">'+esc(D.generatedAt.slice(0,19).replace('T',' '))+'Z</span>';
  rows('#table-world-summary', D.campaign.byWorld.map(w => ['<b>World '+w.world+'</b>', pct(w.bareS1), pct(w.bare)+' <span class="mut">('+pct(w.bareT)+')</span>', pct(w.invS1), '<b>'+pct(w.inv)+'</b> <span class="mut">('+pct(w.invT)+')</span>', pct(w.invS3), w.suspense.toFixed(2)]));
})();

function drawSnowball() {
  const cv = $('#canvas-snowball'); if (!cv || S.tab !== 'overview') return;
  const { ctx, w, h, p } = hiDPI(cv), pad = { l:54, r:22, t:22, b:34 }, pw = w-pad.l-pad.r, ph = h-pad.t-pad.b;
  const maxV = Math.max(300, D.snowball.stats.fullP90 * 1.4), minL = Math.log10(0.8), maxL = Math.log10(maxV);
  const xOf = i => pad.l + (i/5)*pw, yOf = v => pad.t + ph - ((Math.log10(Math.max(0.8,v)) - minL)/(maxL - minL))*ph;
  drawGridY(ctx, pad, pw, [1,3,10,30,100,300].filter(t=>t<=maxV), yOf, t=>'×'+t, p);
  D.snowball.windows.forEach((l,i) => { ctx.fillStyle=p.mut; ctx.textAlign='center'; ctx.textBaseline='top'; ctx.fillText(l, xOf(i), pad.t+ph+10); });
  const ser = [['unarmed','Unarmed','#94a3b8','rgba(148,163,184,.12)'],['singleWeapon','1 Weapon','#3b82f6','rgba(59,130,246,.16)'],['synergyPair','Synergy Pair','#f59e0b','rgba(245,158,11,.16)'],['fullBuild','Full 5W Build','#ec4899','rgba(236,72,153,.18)']];
  ser.forEach(([k,,c,f]) => {
    const pts = D.snowball.tiers[k]; ctx.fillStyle = f; ctx.beginPath();
    pts.forEach((pt,i) => i ? ctx.lineTo(xOf(i),yOf(pt.p90)) : ctx.moveTo(xOf(i),yOf(pt.p90)));
    for (let i = pts.length-1; i >= 0; i--) ctx.lineTo(xOf(i),yOf(pts[i].p10));
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 2.4; ctx.beginPath();
    pts.forEach((pt,i) => i ? ctx.lineTo(xOf(i),yOf(pt.median)) : ctx.moveTo(xOf(i),yOf(pt.median))); ctx.stroke();
    pts.forEach((pt,i) => { ctx.fillStyle=c; ctx.beginPath(); ctx.arc(xOf(i),yOf(pt.median),3.5,0,Math.PI*2); ctx.fill(); });
  });
  const wo = D.weapons.find(x => x.id === S.overlay);
  if (wo) { ctx.strokeStyle='#10b981'; ctx.setLineDash([6,4]); ctx.lineWidth=2.5; ctx.beginPath(); wo.curve.forEach((v,i)=>i?ctx.lineTo(xOf(i),yOf(v)):ctx.moveTo(xOf(i),yOf(v))); ctx.stroke(); ctx.setLineDash([]); wo.curve.forEach((v,i)=>{ctx.fillStyle='#10b981';ctx.beginPath();ctx.arc(xOf(i),yOf(v),4,0,Math.PI*2);ctx.fill();}); }
  let lx = pad.l+8; ctx.font = '600 12px -apple-system,sans-serif'; ctx.textAlign='left'; ctx.textBaseline='middle';
  ser.forEach(([,l,c]) => { ctx.fillStyle=c; ctx.fillRect(lx,pad.t+1,10,10); ctx.fillStyle=p.fg; ctx.fillText(l,lx+14,pad.t+6); lx += ctx.measureText(l).width + 26; });
}

// Weapons
let wPts = [];
const filtW = () => D.weapons.filter(w => (S.role==='all'||w.role===S.role) && (!S.wq || (w.name+' '+w.id+' '+w.produces.join(' ')+' '+w.consumes.join(' ')+' '+w.growthWhat).toLowerCase().includes(S.wq))).sort((a,b) => { const d = S.wasc?1:-1, k = S.ws; return typeof a[k]==='string' ? a[k].localeCompare(b[k])*d : ((a[k]||0)-(b[k]||0))*d; });
const renderWInspector = () => {
  const w = D.weapons.find(x=>x.id===S.sel)||D.weapons[0], b = D.targets.soloLate[w.role]||[1,7], evs = D.evolutions.filter(e=>e.weaponId===w.id);
  const box = (k,v) => '<div class="sub"><div class="mut">'+k+'</div><div class="bold trunc">'+v+'</div></div>';
  $('#weapon-inspector').innerHTML = '<div class="between"><div><div class="row"><span class="dot" style="background:'+(RC[w.role]||'#6366f1')+'"></span><h3>'+esc(w.name)+'</h3><span class="pill">'+esc(RL[w.role])+'</span></div><p class="mut" style="margin:6px 0 0;font-size:12px"><b>Synergy:</b> produces ['+esc(w.produces.join(', ')||'—')+'] · consumes ['+esc(w.consumes.join(', ')||'—')+']</p></div><div style="text-align:right"><div class="mut" style="font-size:11px">Shapley</div><div style="font-size:18px;font-weight:800;color:var(--pri)">'+x2(w.shapley)+'</div></div></div><div class="g3">'+box('Shelf Band','['+b[0]+'× – '+b[1]+'×]')+box('Dummy / Press','×'+w.lateAvg+' / ×'+w.pressAvg)+box('3m End / Base','×'+w.endDpm+' ('+pct(w.baseShare)+')')+box('Nov / Avg / Exp',w.lateNovice+' / '+w.lateAvg+' / '+w.lateExpert)+box('Skew γ₁ / Pop',w.skew+' / '+w.popOff+'×')+box('8D Twin',esc(w.nnName)+' ('+w.nnDist+')')+'</div><div class="stack-sm"><div class="bold" style="font-size:12px">Per-Weapon Evolutions (Evo A / B / C)</div>'+evs.map(e => '<div class="between sub" style="padding:6px 10px"><div><b>Evo '+SLOTS[e.slotIndex]+' · '+esc(e.name)+'</b> <span class="mut">(#'+e.rank+')</span></div><div class="mono">'+x2(e.ratio)+' · rule '+x2(e.ruleLift)+' · '+e.triggers.toFixed(1)+'/f</div></div>').join('')+'</div>';
};
const renderWTable = () => {
  rows('#table-weapons', filtW().map(w => '<tr class="irow '+(w.id===S.sel?'sel':'')+'" data-wid="'+esc(w.id)+'"><td class="bold"><span class="dot" style="background:'+(RC[w.role]||'#6366f1')+'"></span>'+esc(w.name)+'</td><td class="mut">'+esc(RL[w.role])+'</td><td>'+x2(w.earlyMax)+'</td><td>'+x2(w.lateAvg)+'</td><td class="bold">'+x2(w.pressAvg)+'</td><td>'+x2(w.inBuild)+'</td><td class="bold" style="color:var(--pri)">'+x2(w.shapley)+'</td><td>×'+w.endDpm.toFixed(1)+'</td><td>'+pct(w.baseShare)+'</td><td>'+w.skew.toFixed(2)+'</td><td>'+w.lean.toFixed(2)+'</td><td class="mut">'+esc(w.nnName)+' ('+w.nnDist.toFixed(2)+')</td></tr>'));
  $$('#table-weapons tbody tr').forEach(tr => tr.onclick = () => { S.sel = tr.dataset.wid; renderWInspector(); renderWTable(); drawWScatter(); });
};
function drawWScatter() {
  const cv = $('#canvas-weapon-scatter'); if (!cv || S.tab !== 'weapons') return;
  const { ctx, w, h, p } = hiDPI(cv), rs = filtW(), pad = { l:50, r:20, t:16, b:36 }, pw = w-pad.l-pad.r, ph = h-pad.t-pad.b;
  const minV = 0.8, maxV = Math.max(4.5, ...rs.map(r => Math.max(r.lateAvg, r.pressAvg))) + 0.5, step = maxV > 8 ? 2 : 1;
  const xOf = v => pad.l + ((v-minV)/(maxV-minV))*pw, yOf = v => pad.t + ph - ((v-minV)/(maxV-minV))*ph;
  const ticks = []; for (let v = 1; v <= maxV; v += step) ticks.push(v);
  drawGridY(ctx, pad, pw, ticks, yOf, v => '×'+v, p);
  ticks.forEach(v => { ctx.strokeStyle=p.grid; ctx.beginPath(); ctx.moveTo(xOf(v),pad.t); ctx.lineTo(xOf(v),pad.t+ph); ctx.stroke(); ctx.fillStyle=p.mut; ctx.textAlign='center'; ctx.fillText('×'+v,xOf(v),pad.t+ph+14); });
  ctx.strokeStyle=p.mut; ctx.setLineDash([5,5]); ctx.beginPath(); ctx.moveTo(xOf(minV),yOf(minV)); ctx.lineTo(xOf(maxV),yOf(maxV)); ctx.stroke(); ctx.setLineDash([]);
  wPts = rs.map(it => { const x = xOf(it.lateAvg), y = yOf(it.pressAvg), sel = it.id===S.sel; ctx.fillStyle = RC[it.role]||'#6366f1'; ctx.beginPath(); ctx.arc(x,y,sel?7:5,0,Math.PI*2); ctx.fill(); if (sel) { ctx.strokeStyle=p.fg; ctx.lineWidth=2; ctx.stroke(); } return { x, y, w: it }; });
}
bindChips('#role-filter-chips', [{ id:'all', label:'All ('+D.weapons.length+')' }, ...D.roles.map(r => ({ id:r.id, label:r.label }))], 'role', () => { renderWTable(); drawWScatter(); });
$('#weapon-search').oninput = e => { S.wq = e.target.value.trim().toLowerCase(); renderWTable(); drawWScatter(); };
$('#weapon-sort').onchange = e => { S.ws = e.target.value; S.wasc = false; renderWTable(); };
$$('#table-weapons th[data-sort]').forEach(th => th.onclick = () => { const k = th.dataset.sort; S.wasc = S.ws === k ? !S.wasc : ['name','role','nnDist'].includes(k); S.ws = k; renderWTable(); });
const wCv = $('#canvas-weapon-scatter');
bindTip(wCv, (mx, my) => { const h = wPts.find(pt => Math.hypot(pt.x-mx, pt.y-my) < 9); return h && '<div class="bold">'+esc(h.w.name)+' <span class="mut">('+esc(RL[h.w.role])+')</span></div><div>Dummy Late: <b>×'+h.w.lateAvg+'</b> · Pressure: <b>×'+h.w.pressAvg+'</b></div><div>In-Build: <b>×'+h.w.inBuild+'</b> · Shapley: <b>×'+h.w.shapley+'</b></div>'; });
wCv.onclick = e => { const r = wCv.getBoundingClientRect(), h = wPts.find(pt => Math.hypot(pt.x-(e.clientX-r.left), pt.y-(e.clientY-r.top)) < 10); if (h) { S.sel = h.w.id; renderWInspector(); renderWTable(); drawWScatter(); } };
renderWInspector(); renderWTable();

// Pairs & Evolutions
let mGeom = null; const pMap = new Map(); D.pairs.forEach(p => { pMap.set(p[0]+'|'+p[1], p); pMap.set(p[1]+'|'+p[0], p); });
const renderPairs = () => {
  let ls = D.pairs.map(p => ({ a: D.armoryOrder[p[0]], b: D.armoryOrder[p[1]], lift: p[2], syn: p[3], attrs: p[5] || [] }));
  ls = S.pm === 'synergy' ? ls.filter(x => x.attrs.length).sort((a,b) => b.lift - a.lift) : S.pm === 'emergent' ? ls.filter(x => !x.attrs.length).sort((a,b) => b.syn - a.syn) : ls.sort((a,b) => a.syn - b.syn);
  if (S.pq) ls = ls.filter(x => (x.a.name+' '+x.b.name+' '+x.attrs.join(' ')).toLowerCase().includes(S.pq));
  rows('#table-pairs', ls.slice(0,60).map(x => ['<b>'+esc(x.a.name)+' + '+esc(x.b.name)+'</b>', x2(x.lift), '<b style="color:'+(x.syn>=1.1?'#10b981':x.syn<0.85?'#ef4444':'inherit')+'">'+x.syn.toFixed(2)+'×</b>', '<span class="mut">'+(x.attrs.length ? '★ '+esc(x.attrs.join(', ')) : 'Emergent')+'</span>']));
};
const renderEvos = () => {
  const fns = { healthy: healthyEvo, 'zero-trig': e => e.triggers===0||e.dead>0, 'over-cap': e => e.ratio>2.2, rank1: e => e.rank===1 };
  let ls = fns[S.ef] ? D.evolutions.filter(fns[S.ef]) : [...D.evolutions];
  if (S.eq) ls = ls.filter(e => (e.name+' '+e.id+' '+e.weaponName+' '+e.conditionType).toLowerCase().includes(S.eq));
  const cmp = { 'ratio-desc':(a,b)=>b.ratio-a.ratio, 'ratio-asc':(a,b)=>a.ratio-b.ratio, 'rule-desc':(a,b)=>b.ruleLift-a.ruleLift, 'trig-desc':(a,b)=>b.triggers-a.triggers, 'trig-asc':(a,b)=>a.triggers-b.triggers, weapon:(a,b)=>a.weaponName.localeCompare(b.weaponName)||a.slotIndex-b.slotIndex };
  ls.sort(cmp[S.es] || cmp.weapon);
  rows('#table-evos', ls.map(e => { const ok = healthyEvo(e), ov = e.ratio > 2.2; return ['<b>'+esc(e.weaponName)+'</b>', '<b>'+esc(e.name)+'</b> <span class="mut mono" style="font-size:11px">'+esc(e.id)+'</span>', 'Evo '+SLOTS[e.slotIndex]+' · #'+e.rank, '<span class="mut mono">'+esc(e.conditionType)+'</span>', '<b>'+x2(e.ratio)+'</b>', x2(e.ruleLift), e.triggers.toFixed(2), e.dead, '<span class="pill '+(ok?'status-ok':ov?'status-wall':'status-blowout')+'">'+(ok?'Healthy':ov?'Over Cap':e.triggers===0?'0-Trig Solo':e.dead>0?'Dead Rule':'Watch')+'</span>']; }));
};
function drawMatrix() {
  const cv = $('#canvas-pair-matrix'); if (!cv || S.tab !== 'pairs') return;
  const { ctx, w, h, p } = hiDPI(cv), N = D.armoryOrder.length, sz = Math.min(w-40, h-40), cell = sz/N, ox = (w-sz)/2, oy = (h-sz)/2;
  mGeom = { ox, oy, cell };
  for (let i = 0; i < N; i++) { ctx.fillStyle = RC[D.armoryOrder[i].role]||'#6366f1'; ctx.fillRect(ox+i*cell, oy-8, Math.max(1,cell-.5), 5); ctx.fillRect(ox-8, oy+i*cell, 5, Math.max(1,cell-.5)); }
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const x = ox+c*cell, y = oy+r*cell; if (r === c) { ctx.fillStyle = p.grid; ctx.fillRect(x,y,cell,cell); continue; }
    const pr = pMap.get(r+'|'+c); if (!pr) continue;
    ctx.fillStyle = S.mm === 'synergy' ? heatRGBA(pr[3], 0.85, 0.45) : 'rgba(99,102,241,'+(0.12+0.82*Math.min(1,Math.max(0,(pr[2]-1.5)/10)))+')';
    ctx.fillRect(x, y, Math.max(1,cell-.4), Math.max(1,cell-.4));
    if (pr[5]?.length && cell >= 4.5) { ctx.fillStyle='#f59e0b'; ctx.fillRect(x+cell*.34, y+cell*.34, Math.max(1.4,cell*.32), Math.max(1.4,cell*.32)); }
  }
}
$('#matrix-metric').onchange = e => { S.mm = e.target.value; drawMatrix(); };
bindChips('#pair-mode-chips', [{id:'synergy',label:'Top Synergy Graph Pairs'},{id:'emergent',label:'Emergent Non-Link Combos'},{id:'clash',label:'Sub-Additive Overlaps'}], 'pm', renderPairs);
$('#pair-search').oninput = e => { S.pq = e.target.value.trim().toLowerCase(); renderPairs(); };
$('#evo-search').oninput = e => { S.eq = e.target.value.trim().toLowerCase(); renderEvos(); };
$('#evo-filter').onchange = e => { S.ef = e.target.value; renderEvos(); };
$('#evo-sort').onchange = e => { S.es = e.target.value; renderEvos(); };
bindTip($('#canvas-pair-matrix'), (mx, my) => { if (!mGeom) return null; const c = Math.floor((mx-mGeom.ox)/mGeom.cell), r = Math.floor((my-mGeom.oy)/mGeom.cell), N = D.armoryOrder.length, pr = c>=0&&c<N&&r>=0&&r<N&&c!==r ? pMap.get(r+'|'+c) : null; return pr && '<div class="bold">'+esc(D.armoryOrder[r].name)+' + '+esc(D.armoryOrder[c].name)+'</div><div>Pair Lift: <b>'+x2(pr[2])+'</b> · Synergy: <b>'+pr[3].toFixed(2)+'×</b></div><div>'+(pr[5]?.length ? '<span style="color:#f59e0b">★ Shared: '+esc(pr[5].join(', '))+'</span>' : '<span class="mut">Emergent</span>')+'</div>'; });
renderPairs(); renderEvos();

// Fighters
let fwGeom = null; const fwMap = new Map(D.fighters.cells.map(c => [c[0]+'|'+c[1], c]));
rows('#table-fighters', D.fighters.curves.map(f => ['<b title="'+esc(f.blurb)+'">'+esc(f.fighter)+'</b>', x2(f.p0), x2(f.p60), '<b>'+x2(f.p160)+'</b>', x2(f.d160), pct(f.surv160), '<b style="color:var(--pri)">'+x2(f.shapley)+'</b>']));
const fwList = (sel, xs, clr) => { $(sel).innerHTML = xs.slice(0,8).map(c => '<div class="between"><span><b>'+esc(c.fighter)+'</b> × '+esc(c.weaponName)+'</span><b'+(clr?' style="color:'+clr+'"':'')+'>'+x2(c.lift)+' ('+c.affinity.toFixed(2)+'× aff)</b></div>').join(''); };
fwList('#list-fw-best', D.fighters.topSynergies, '#10b981');
fwList('#list-fw-watch', D.fighters.antiSynergies.length ? D.fighters.antiSynergies : [{ fighter:'All Fighters', weaponName:'All Weapons', lift:1, affinity:1 }], '');
$('#fighter-cards').innerHTML = D.fighters.curves.map((f, fi) => '<div class="sub stack-sm"><div class="between"><span class="bold" style="font-size:14px">'+esc(f.fighter)+'</span><span class="pill">Shapley '+x2(f.shapley)+'</span></div><div class="mut" style="font-size:12px">'+esc(f.blurb)+'</div><div style="font-size:11.5px"><b>Top Affinities:</b> '+D.fighters.cells.filter(c=>c[0]===fi).sort((a,b)=>b[3]-a[3]).slice(0,4).map(c=>esc(D.armoryOrder[c[1]].name)+' ('+c[3].toFixed(2)+'×)').join(' · ')+'</div></div>').join('');
bindTip($('#canvas-fighter-weapons'), (mx, my) => { if (!fwGeom) return null; const c = Math.floor((mx-fwGeom.ox)/fwGeom.cw), r = Math.floor((my-fwGeom.oy)/fwGeom.rh), cell = r>=0&&r<D.fighters.curves.length&&c>=0&&c<D.armoryOrder.length ? fwMap.get(r+'|'+c) : null; return cell && '<div class="bold">'+esc(D.fighters.curves[r].fighter)+' × '+esc(D.armoryOrder[c].name)+'</div><div>Lift: <b>'+x2(cell[2])+'</b> · Affinity: <b>'+cell[3].toFixed(2)+'×</b></div>'; });
function drawFighters() {
  const fCv = $('#canvas-fighters'); if (!fCv || S.tab !== 'fighters') return;
  const { ctx, w, h, p } = hiDPI(fCv), pad = { l:44, r:16, t:16, b:40 }, pw = w-pad.l-pad.r, ph = h-pad.t-pad.b;
  const maxY = Math.max(6, ...D.fighters.curves.map(f=>f.p160)) + 1, yOf = v => pad.t+ph-(v/maxY)*ph, st = maxY>8?2:1, ticks = [];
  for (let v = st; v <= maxY; v += st) ticks.push(v);
  drawGridY(ctx, pad, pw, ticks, yOf, v => '×'+v, p);
  const gw = pw / D.fighters.curves.length, cols = ['#94a3b8','#3b82f6','#10b981'];
  D.fighters.curves.forEach((f, i) => { const gx = pad.l+i*gw+gw*.14, bw = gw*.72/3; [f.p0,f.p60,f.p160].forEach((v,bi) => { ctx.fillStyle=cols[bi]; ctx.fillRect(gx+bi*bw, yOf(v), bw-2, pad.t+ph-yOf(v)); }); ctx.fillStyle=p.fg; ctx.textAlign='center'; ctx.fillText(f.fighter.replace('Orange ','').replace('Emperor ',''), pad.l+i*gw+gw/2, pad.t+ph+16); });
  const g2 = hiDPI($('#canvas-fighter-weapons')), ctx2 = g2.ctx, ox = 112, oy = 12, cw = (g2.w-ox-12)/D.armoryOrder.length, rh = (g2.h-oy-14)/D.fighters.curves.length;
  fwGeom = { ox, oy, cw, rh }; ctx2.font = '600 12px -apple-system,sans-serif';
  D.fighters.curves.forEach((f, r) => { const y = oy+r*rh; ctx2.fillStyle=p.fg; ctx2.textAlign='right'; ctx2.textBaseline='middle'; ctx2.fillText(f.fighter.replace('Orange ','').replace('Emperor ',''), ox-8, y+rh/2); for (let c = 0; c < D.armoryOrder.length; c++) { const cell = fwMap.get(r+'|'+c); if (!cell) continue; ctx2.fillStyle = heatRGBA(cell[3], 0.35, 0.25); ctx2.fillRect(ox+c*cw, y+1, Math.max(1,cw-.6), Math.max(2,rh-2)); } });
}

// MAP-Elites & Campaign
let cBars = [];
(() => {
  let html = '<div class="ngrid" style="text-align:center;font-size:11.5px;font-weight:600;margin-bottom:4px">' + ['Pure Tempo','Cadence','Balanced','Hybrid Payoff','Heavy Strike','Explosive Gamble'].map(s=>'<div class="mut">'+esc(s)+'</div>').join('') + '</div><div class="ngrid">';
  for (let r = 5; r >= 0; r--) for (let c = 0; c < 6; c++) {
    const cell = D.nicheGrid.find(x=>x.col===c&&x.row===r), cnt = cell.weapons.length, el = cell.weapons[0];
    html += '<div class="ncell '+(cnt?'nfilled':'nempty')+'" data-c="'+c+'" data-r="'+r+'"><div class="mut trunc">'+esc(cell.agencyLabel.split(' ')[0])+'</div>'+(cnt?'<div class="bold trunc" style="margin-top:2px">'+esc(el.name)+'</div><div class="mut" style="margin-top:2px">'+cnt+' · ×'+el.score+'</div>':'<div class="mut bold" style="margin-top:4px">Open</div><div class="mut">0 weapons</div>')+'</div>';
  }
  $('#niche-grid-container').innerHTML = html + '</div>';
  $$('#niche-grid-container .ncell').forEach(el => el.onclick = () => {
    const cell = D.nicheGrid.find(x=>x.col===+el.dataset.c&&x.row===+el.dataset.r);
    $('#niche-cell-detail').innerHTML = cell.weapons.length ? '<div class="bold">'+esc(cell.styleLabel)+' × '+esc(cell.agencyLabel)+' ('+cell.weapons.length+')</div>'+cell.weapons.map((w,i)=>'<div>'+(i?'• ':'★ ')+'<b>'+esc(w.name)+'</b> ('+esc(RL[w.role])+') — In-Build ×'+w.score+'</div>').join('') : '<div class="bold" style="color:#f59e0b">Open: '+esc(cell.styleLabel)+' × '+esc(cell.agencyLabel)+'</div>';
  });
  const seen = new Set(), twins = [];
  [...D.weapons].sort((a,b)=>a.nnDist-b.nnDist).forEach(w => { const k = [w.id,w.nnId].sort().join('|'); if (!seen.has(k)) { seen.add(k); twins.push(w); } });
  $('#list-nearest-twins').innerHTML = twins.slice(0,6).map(w => '<div class="between"><span><b>'+esc(w.name)+'</b> ↔ '+esc(w.nnName)+'</span><span class="mut mono">dist '+w.nnDist.toFixed(3)+'</span></div>').join('');
  $('#list-popoff-leaders').innerHTML = [...D.weapons].sort((a,b)=>b.skew-a.skew).slice(0,6).map(w => '<div class="between"><span><b>'+esc(w.name)+'</b> ('+esc(RL[w.role])+')</span><b style="color:#ec4899">γ₁ '+w.skew.toFixed(2)+' · '+w.popOff.toFixed(1)+'×</b></div>').join('');
  $('#world-summary-pills').innerHTML = D.campaign.byWorld.map(w => '<span class="pill">W'+w.world+': Bare '+pct(w.bare)+' / Inv '+pct(w.inv)+' · Susp '+w.suspense.toFixed(2)+'</span>').join('');
  const lv = D.campaign.levels;
  bindChips('#campaign-filter-chips', [{id:'all',label:'All ('+lv.length+')'},{id:'flagged',label:'Flagged ('+lv.filter(l=>l.status!=='ok').length+')'},{id:'blowout',label:'Blowout ('+lv.filter(l=>l.status==='blowout').length+')'},{id:'wall',label:'Wall ('+lv.filter(l=>l.status==='wall').length+')'},{id:'drifted',label:'Drifted ('+lv.filter(l=>l.status==='drifted').length+')'},{id:'boss-trial',label:'Bosses & Trials'}], 'cf', renderCamp);
  $('#campaign-search').oninput = e => { S.cq = e.target.value.trim().toLowerCase(); renderCamp(); };
  bindTip($('#canvas-campaign'), mx => { const h = cBars.find(b => mx >= b.x && mx <= b.x+b.w); return h && '<div class="bold">Level '+esc(h.l.id)+': '+esc(h.l.title)+' ('+esc(h.l.status)+')</div><div>Bare: <b>'+pct(h.l.bare)+'</b> · Inv: <b>'+pct(h.l.inv)+'</b> · Susp: <b>'+h.l.suspense.toFixed(2)+'</b></div>'; });
  renderCamp();
})();
function renderCamp() {
  let ls = [...D.campaign.levels];
  if (S.cf === 'flagged') ls = ls.filter(l => l.status !== 'ok');
  else if (S.cf === 'boss-trial') ls = ls.filter(l => l.kind === 'boss' || l.kind === 'trial');
  else if (S.cf !== 'all') ls = ls.filter(l => l.status === S.cf);
  if (S.cq) ls = ls.filter(l => (l.id+' '+l.title).toLowerCase().includes(S.cq));
  rows('#table-campaign', ls.map(l => ['<b class="mono">'+esc(l.id)+'</b>', '<b>'+esc(l.title)+'</b>', 'W'+l.world, '<span class="mut">'+esc(l.kind)+'</span>', '<span class="pill status-'+esc(l.status)+'">'+esc(l.status)+'</span>', pct(l.bare)+' <span class="mut">('+pct(l.bareT)+')</span>', '<b>'+pct(l.inv)+'</b> <span class="mut">('+pct(l.invT)+')</span>', pct(l.invS3), pct(l.timeLeft), pct(l.heartsLeft), l.suspense.toFixed(2)]));
}
function drawCamp() {
  const cv = $('#canvas-campaign'); if (!cv || S.tab !== 'fun') return;
  const { ctx, w, h, p } = hiDPI(cv), pad = { l:46, r:16, t:16, b:36 }, pw = w-pad.l-pad.r, ph = h-pad.t-pad.b, yOf = v => pad.t+ph-v*ph;
  drawGridY(ctx, pad, pw, [0,.25,.5,.75,1], yOf, pct, p);
  const lv = D.campaign.levels, slot = pw / lv.length;
  cBars = lv.map((l, i) => {
    const x = pad.l+i*slot, yI = yOf(l.inv), yB = yOf(l.bare);
    ctx.fillStyle = l.status==='blowout'?'rgba(245,158,11,.35)':l.status==='drifted'?'rgba(56,189,248,.32)':'rgba(59,130,246,.26)';
    ctx.fillRect(x+1, Math.min(yI,yB), Math.max(2,slot-2), Math.max(2,Math.abs(yB-yI)));
    ctx.fillStyle = l.status==='blowout'?'#f59e0b':l.status==='wall'?'#ef4444':'#10b981'; ctx.beginPath(); ctx.arc(x+slot/2, yI, 3, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#94a3b8'; ctx.beginPath(); ctx.arc(x+slot/2, yB, 2.5, 0, Math.PI*2); ctx.fill();
    if (!i || lv[i-1].world !== l.world) { ctx.strokeStyle=p.bdr; ctx.beginPath(); ctx.moveTo(x,pad.t); ctx.lineTo(x,pad.t+ph); ctx.stroke(); ctx.fillStyle=p.fg; ctx.textAlign='left'; ctx.fillText('W'+l.world, x+4, pad.t+ph+16); }
    return { x, w: slot, l };
  });
  ctx.strokeStyle='#f59e0b'; ctx.lineWidth=2; ctx.beginPath();
  lv.forEach((l,i) => { const x = pad.l+i*slot+slot/2, y = yOf(l.suspense); i ? ctx.lineTo(x,y) : ctx.moveTo(x,y); }); ctx.stroke();
}

const redraw = () => ({ overview:drawSnowball, weapons:drawWScatter, pairs:drawMatrix, fighters:drawFighters, fun:drawCamp })[S.tab]?.();
$$('.tab-btn').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; $$('.tab-btn').forEach(o => o.classList.toggle('active', o === b)); $$('.tab-panel').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + S.tab)); requestAnimationFrame(redraw); });
requestAnimationFrame(redraw); addEventListener('resize', redraw);
})();`;

export const renderBalanceAtlasHtml = (atlas: FullBalanceAtlasData): string => {
  const roleOrder = new Map<string, number>(atlas.roles.map((r, i) => [r.id, i]));
  const armoryOrder = [...atlas.weaponsSuite.weapons].sort((a, b) => (roleOrder.get(a.role) ?? 99) - (roleOrder.get(b.role) ?? 99) || a.name.localeCompare(b.name)).map(w => ({ id: w.id, name: w.name, role: w.role }));
  const armoryIdx = new Map(armoryOrder.map((w, i) => [w.id, i])), weaponNameById = new Map(armoryOrder.map(w => [w.id, w.name]));
  const wShap = new Map(atlas.coveringSuite.weaponShapley.map(s => [s.id, s.shapleyMult])), fShap = new Map(atlas.coveringSuite.fighterShapley.map(s => [s.id, s.shapleyMult]));
  const fIdx = new Map(atlas.fighterSuite.curves.map((c, i) => [c.fighter, i]));
  const roundFan = (ws: FanBandWindow[]) => ws.map(w => ({ windowLabel: w.windowLabel, p10: r2(w.p10), median: r2(w.median), mean: r2(w.mean), p90: r2(w.p90) }));
  const roundFw = (xs: FighterWeaponCell[]) => xs.slice(0, 16).map(c => ({ fighter: c.fighter, weaponId: c.weaponId, weaponName: weaponNameById.get(c.weaponId) ?? c.weaponId, lift: r2(c.weaponOnFighterLift), affinity: r2(c.affinity) }));
  const { snowballTiers: st, endMultipleStats: em } = atlas.coveringSuite;

  const compactPayload = {
    generatedAt: atlas.generatedAt, version: atlas.version, roles: atlas.roles, targets: atlas.targets, armoryOrder,
    snowball: {
      windows: WINDOW_LABELS,
      tiers: { unarmed: roundFan(st.unarmed), singleWeapon: roundFan(st.singleWeapon), synergyPair: roundFan(st.synergyPair), fullBuild: roundFan(st.fullBuild) },
      stats: { singleMedian: r2(em.singleMedian), pairMedian: r2(em.pairMedian), fullMedian: r2(em.fullMedian), fullMean: r2(em.fullMean), fullP10: r2(em.fullP10), fullP90: r2(em.fullP90), buildCount: atlas.coveringSuite.buildCount, meanBaseDamageShare: r3(atlas.coveringSuite.meanBaseDamageShare), soloBaseDamageShare: r3(atlas.weaponsSuite.meanBaseDamageShare), meanSynergyScore: Math.round(atlas.coveringSuite.meanSynergyScore) },
    },
    weapons: atlas.weaponsSuite.weapons.map(w => ({
      id: w.id, name: w.name, role: w.role, partner: w.partner, growthWhat: w.growthWhat, growthGives: w.growthGives, produces: w.synergyProduces, consumes: w.synergyConsumes,
      earlyAvg: r2(w.earlyAvg), earlyMax: r2(w.earlyMax), midAvg: r2(w.midAvg), lateNovice: r2(w.lateNovice), lateAvg: r2(w.lateAvg), lateExpert: r2(w.lateExpert),
      lean: r2(w.audienceLean), deadShare: r2(w.deadShare), inBuild: r2(w.inBuildLift), shapley: r3(wShap.get(w.id) ?? 1), pressNov: r2(w.pressureNovice), pressAvg: r2(w.pressureAvg),
      survGain: r2(w.pressureSurvivalGain), curve: w.snowballCurve.map(r2), endDpm: r2(w.endDpmMultiple), accel: r2(w.snowballAccel), baseShare: r3(w.baseDamageShare),
      synScore: Math.round(w.meanSynergyScore), stacks: r2(w.meanGrowthStacks), skew: r2(w.setSkewness), popOff: r2(w.popOffMultiple), nnId: w.nearestNeighborId,
      nnName: w.nearestNeighborName, nnDist: r3(w.nearestNeighborDist), unique: r3(w.uniquenessScore), sx: r3(w.styleAxis), ay: r3(w.agencyAxis), cell: w.nicheCell,
    })),
    pairSummary: { totalPairs: atlas.pairSuite.totalPairs, synergyPairCount: atlas.pairSuite.synergyPairCount, nonSynergyPairCount: atlas.pairSuite.nonSynergyPairCount },
    pairs: atlas.pairSuite.pairs.map(p => [armoryIdx.get(p.a) ?? 0, armoryIdx.get(p.b) ?? 0, r2(p.pairLift), r2(p.synergy), r2(p.epistasis), p.sharedSynergyAttrs]),
    evolutions: atlas.pairSuite.evolutions.map(e => ({ id: e.id, weaponId: e.weaponId, weaponName: weaponNameById.get(e.weaponId) ?? e.weaponId, name: e.name, slotIndex: e.variantIndex, conditionType: e.conditionType, rank: e.withinWeaponRank, ratio: r3(e.ratio), ruleLift: r3(e.ruleLift), weaponOutputLift: r2(e.weaponOutputLift), triggers: r2(e.triggersPerFight), dead: e.deadRules.length, baseShare: r3(e.baseDamageShare) })),
    fighters: {
      curves: atlas.fighterSuite.curves.map(c => ({ fighter: c.fighter, passives: c.passives, blurb: c.blurb, d0: r2(c.dummy0Stars), d60: r2(c.dummy60Stars), d160: r2(c.dummy160Stars), p0: r2(c.pressure0Stars), p60: r2(c.pressure60Stars), p160: r2(c.pressure160Stars), surv160: r2(c.pressureSurvival160), shapley: r3(fShap.get(c.fighter) ?? 1) })),
      cells: atlas.fighterSuite.cells.map(c => [fIdx.get(c.fighter) ?? 0, armoryIdx.get(c.weaponId) ?? 0, r2(c.weaponOnFighterLift), r2(c.affinity), r2(c.totalLift)]),
      topSynergies: roundFw(atlas.fighterSuite.signatureSynergies), antiSynergies: roundFw(atlas.fighterSuite.antiSynergies),
    },
    nicheCoverage: r3(atlas.weaponsSuite.nicheCoverage),
    nicheGrid: atlas.weaponsSuite.nicheGrid.map(cell => ({ ...cell, weapons: cell.weapons.map(w => ({ ...w, score: r2(w.score) })) })),
    campaign: {
      levels: atlas.campaignSuite.levels.map(l => ({ id: l.id, title: l.title, world: l.world, kind: l.kind, bareS1: r2(l.bareStar1Rate), bare: r2(l.bareWinRate), bareS3: r2(l.bareStar3Rate), bareT: r2(l.bareTarget), invS1: r2(l.investedStar1Rate), inv: r2(l.investedWinRate), invS3: r2(l.investedStar3Rate), invT: r2(l.investedTarget), invS3T: r2(l.investedStar3Target), gap: r2(l.progressionGap), timeLeft: r2(l.meanTimeLeftShare), heartsLeft: r2(l.meanHeartsLeftShare), suspense: r2(l.suspenseScore), status: l.status })),
      byWorld: atlas.campaignSuite.byWorld.map(w => ({ world: w.world, bareS1: r2(w.bareStar1Mean), bare: r2(w.bareMean), bareT: r2(w.bareTarget), invS1: r2(w.investedStar1Mean), inv: r2(w.investedMean), invT: r2(w.investedTarget), invS3: r2(w.investedStar3Mean), suspense: r2(w.meanSuspense) })),
    },
  };

  const embeddedJson = JSON.stringify(compactPayload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  const wCount = atlas.weaponsSuite.weapons.length, pairCountStr = atlas.pairSuite.totalPairs.toLocaleString('en-US');
  const synPairCountStr = atlas.pairSuite.synergyPairCount.toLocaleString('en-US'), evoCount = atlas.pairSuite.evolutions.length;
  const fighterCount = atlas.fighterSuite.curves.length, levelCount = atlas.campaignSuite.levels.length;
  const nichePct = Math.round(atlas.weaponsSuite.nicheCoverage * 100), v = atlas.version.replace(/[<>&"]/g, '');

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>TrioEvo v${v} — Balance, Synergy Graph &amp; Evolution Atlas</title><style>${ATLAS_CSS}</style></head><body>
<div id="tooltip" class="tip"></div><div class="wrap">
<header class="card between hdr"><div>
  <div class="row"><span class="pill">TrioEvo v${v}</span><span class="pill status-ok">${SYNERGY_ATTR_IDS.length}-Node Synergy Graph · ${evoCount} Per-Weapon Evolutions</span><span class="pill">Ridge Shapley + MAP-Elites Telemetry</span></div>
  <h1>Adventure Balance, Synergy &amp; Evolution Atlas</h1>
  <p class="mut">Counterfactual simulation across <b>${wCount}</b> weapons, <b>${pairCountStr}</b> pairs (<b>${synPairCountStr}</b> Synergy links), <b>${evoCount}</b> evolutions, <b>${fighterCount}</b> fighters, and <b>${levelCount}</b> levels.</p>
</div><nav class="row" role="tablist">
  <button class="tab-btn active" data-tab="overview">1. Synergy &amp; Endgame</button><button class="tab-btn" data-tab="weapons">2. ${wCount} Weapons</button><button class="tab-btn" data-tab="pairs">3. ${pairCountStr} Pairs &amp; ${evoCount} Evos</button><button class="tab-btn" data-tab="fighters">4. ${fighterCount} Fighters × ${wCount}</button><button class="tab-btn" data-tab="fun">5. MAP-Elites &amp; ${levelCount} Levels</button>
</nav></header>
<section class="g6" id="kpi-strip"></section>
<section id="tab-overview" class="tab-panel stack">
  <div class="g12">
    <div class="card c8 stack"><div class="between"><div><h2>3-Minute Endgame DPM Trajectory (0s → 180s, Log Scale)</h2><p class="mut">Base-vs-Mult + ${SYNERGY_ATTR_IDS.length}-Node Synergy Graph scaling</p></div><div class="row"><label class="mut" for="snowball-weapon-overlay">Overlay:</label><select id="snowball-weapon-overlay"></select></div></div><div class="cbox" style="height:330px"><canvas id="canvas-snowball"></canvas></div><div class="g4" id="snowball-tier-cards"></div></div>
    <div class="card c4 stack" style="justify-content:space-between"><div class="stack-sm"><h2>Endgame Attribution (Ridge Shapley)</h2><p class="mut">L2 log-DPM regression across <b id="covering-build-count"></b> stratified 5-weapon builds.</p><div id="top-shapley-list" class="stack-sm"></div></div><div class="sub stack-sm"><div class="bold">v${v} Audit Snapshot</div><div class="mut" id="invariant-summary"></div></div></div>
  </div>
  <div class="card stack"><h2>Campaign Progression by World (Worlds 1–5 Main Path)</h2>${htmlTable('table-world-summary', ['World', 'Bare ★1', 'Bare ★★ (Target)', 'Invested ★1', 'Invested ★★ (Target)', 'Invested ★★★', 'Mean Suspense'])}</div>
</section>
<section id="tab-weapons" class="tab-panel hidden stack">
  <div class="g12"><div class="card c7 stack"><div><h2>Calm Dummy Late vs. World 4–5 Pressure+Surge Lift</h2><p class="mut">Click any dot to inspect.</p></div><div class="cbox" style="height:300px"><canvas id="canvas-weapon-scatter"></canvas></div></div><div class="card c5 stack" id="weapon-inspector"></div></div>
  <div class="card stack"><div class="between"><div class="row" id="role-filter-chips"></div><div class="row"><input type="search" id="weapon-search" placeholder="Search ${wCount} weapons..."/>${htmlSelect('weapon-sort', [['shapley', 'Sort: Shapley ×'], ['inBuild', 'Sort: In-Build ×'], ['pressAvg', 'Sort: Pressure ×'], ['lateAvg', 'Sort: Dummy Late ×'], ['earlyMax', 'Sort: Lv1 Max ×'], ['endDpm', 'Sort: 3m End ×'], ['baseShare', 'Sort: Base %'], ['skew', 'Sort: Skew γ₁'], ['unique', 'Sort: Uniqueness']])}</div></div>${htmlTable('table-weapons', ['name:Weapon', 'role:Shelf', 'earlyMax:Lv1 Max', 'lateAvg:Dummy Late', 'pressAvg:Pressure', 'inBuild:In-Build', 'shapley:Shapley', 'endDpm:3m End', 'baseShare:Base %', 'skew:Skew γ₁', 'lean:Skill Lean', 'nnDist:Nearest Twin'], 'mh520')}</div>
</section>
<section id="tab-pairs" class="tab-panel hidden stack">
  <div class="g12">
    <div class="card c7 stack"><div class="between"><div><h2>Complete ${wCount} × ${wCount} Synergy Matrix (${pairCountStr} Pairs)</h2><p class="mut">Green = super-additive; Rose = sub-additive; Gold dot = shared Synergy node.</p></div>${htmlSelect('matrix-metric', [['synergy', 'Color: Synergy'], ['pairLift', 'Color: Pair Lift']])}</div><div class="cbox" style="height:450px"><canvas id="canvas-pair-matrix"></canvas></div></div>
    <div class="card c5 stack"><div class="between"><h2>Synergy &amp; Emergent Combo Finder</h2><input type="search" id="pair-search" placeholder="Filter pairs..."/></div><div class="row" id="pair-mode-chips"></div>${htmlTable('table-pairs', ['Weapon Pair', 'Pair Lift', 'Synergy', 'Shared Synergy Nodes'], 'mh380')}</div>
  </div>
  <div class="card stack"><div class="between"><div><h2>All ${evoCount} Per-Weapon Evolutions Audit (Evo A / B / C)</h2><p class="mut">Target band: 1.04–2.20× lift, 1.05–1.85× ruleLift, ≥0.35 triggers/fight.</p></div><div class="row"><input type="search" id="evo-search" placeholder="Search ${evoCount} evos..."/>${htmlSelect('evo-filter', [['all', `Filter: All (${evoCount})`], ['healthy', 'Healthy'], ['zero-trig', 'Zero-Trigger / Dead'], ['over-cap', 'Above Ceiling (>2.20×)'], ['rank1', 'Within-Weapon #1']])}${htmlSelect('evo-sort', [['ratio-desc', 'Sort: Highest Lift'], ['ratio-asc', 'Sort: Lowest Lift'], ['rule-desc', 'Sort: Rule Lift'], ['trig-desc', 'Sort: Most Triggers'], ['trig-asc', 'Sort: Fewest Triggers'], ['weapon', 'Sort: Weapon & Slot']])}</div></div>${htmlTable('table-evos', ['Weapon', 'Evolution (ID)', 'Slot / Rank', 'Condition', 'Total Lift', 'Rule Lift', 'Triggers / Fight', 'Dead Rules', 'Status'], 'mh420')}</div>
</section>
<section id="tab-fighters" class="tab-panel hidden stack">
  <div class="g12">
    <div class="card c5 stack"><div><h2>${fighterCount} Canonical Fighters Scaling (0★ → 60★ → 160★)</h2></div><div class="cbox" style="height:260px"><canvas id="canvas-fighters"></canvas></div>${htmlTable('table-fighters', ['Fighter', '0★', '60★', '160★ Press', '160★ Dummy', 'Surv', 'Shapley'])}</div>
    <div class="card c7 stack"><div><h2>${fighterCount} Fighters × ${wCount} Weapons Affinity Matrix</h2></div><div class="cbox" style="height:250px"><canvas id="canvas-fighter-weapons"></canvas></div><div class="g2"><div class="sub stack-sm"><div class="bold">Top Fighter × Weapon Synergies</div><div id="list-fw-best" class="stack-sm"></div></div><div class="sub stack-sm"><div class="bold">Lowest Affinity Watchlist</div><div id="list-fw-watch" class="stack-sm"></div></div></div></div>
  </div>
  <div class="card stack"><h2>Canonical Fighter Profiles &amp; Top Weapon Affinities</h2><div class="g3" id="fighter-cards"></div></div>
</section>
<section id="tab-fun" class="tab-panel hidden stack">
  <div class="g12">
    <div class="card c7 stack"><div><h2>MAP-Elites 6 × 6 Behavioral Niche Grid (${nichePct}% Occupied)</h2></div><div id="niche-grid-container" class="stack-sm"></div></div>
    <div class="card c5 stack"><h2>8D Nearest-Neighbor &amp; Pop-Off Skewness</h2><div class="sub stack-sm"><div class="bold">Closest Behavioral Pairs</div><div id="list-nearest-twins" class="stack-sm"></div></div><div class="sub stack-sm"><div class="bold">Highest Set-Hit Skewness γ₁</div><div id="list-popoff-leaders" class="stack-sm"></div></div><div class="sub stack-sm" id="niche-cell-detail"><div class="bold">Click any MAP-Elites cell to inspect</div></div></div>
  </div>
  <div class="card stack"><div class="between"><div><h2>${levelCount}-Level Campaign Progression &amp; Suspense Curve</h2></div><div class="row" id="world-summary-pills"></div></div><div class="cbox" style="height:280px"><canvas id="canvas-campaign"></canvas></div><div class="between"><div class="row" id="campaign-filter-chips"></div><input type="search" id="campaign-search" placeholder="Filter levels..."/></div>${htmlTable('table-campaign', ['ID', 'Title', 'W', 'Kind', 'Status', 'Bare (Target)', 'Invested (Target)', 'Inv ★★★', 'Clock Left', 'Hearts Left', 'Suspense'], 'mh420')}</div>
</section></div>
<script id="atlas-data" type="application/json">${embeddedJson}</script>
<script>${ATLAS_SCRIPT}</script></body></html>\n`;
};
