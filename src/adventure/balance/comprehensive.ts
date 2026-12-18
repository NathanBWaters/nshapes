/**
 * Comprehensive Multi-Lens Balance Pipeline Engine (`npm run balance:comprehensive`).
 * Pure TypeScript (zero RN/fs deps) covering Static Audit, 60-Weapon Multi-Horizon,
 * 180-Evolution Multi-Board/Oracle, 6-Tier Gauntlet, Red-Team/Combo-Hunter/Epistasis,
 * Endless Scaling & 3-Axis Decomposition, and 0–100 Health Scorecard.
 */
import type { CharacterName } from '@/types';
import type { AdventureSave, LevelDef, SynergyAttrId, WeaponEvolutionDef } from '../types';
import type { Effect, Rule } from '../rules/types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '../data/armory';
import { WEAPON_EVOLUTIONS, defaultEvolutionForWeapon, evolutionsForWeapon } from '../data/evolutions';
import { EVO_COUNTER_PASS } from '../data/evoCounterPass';
import { FIGHTERS } from '../data/fighters';
import { getLevel } from '../data/levels';
import { BASE_RULES } from '../data/rules';
import { weaponSynergyAttrs } from '../data/synergy';
import { NO_GROWTH, WEAPON_GROWTH, growthStacks } from '../data/weaponGrowth';
import { weaponRole, type WeaponRole } from '../data/weaponRoles';
import { MAX_WEAPON_LEVEL } from '../data/weaponStats';
import { BOTS, simulateRun, type BotProfile } from '../engine/bot';
import { fixUnderstudyOrder } from '../engine/botBuilds';
import { totalCompoundingFightMult } from '../engine/fight';
import { createRng } from '../engine/rng';
import { generateSpireEncounter } from '@/spire/data/encounters';
import { ALL_EVOLUTION_IDS, spireEncounterToLevel } from '@/spire/engine/bridge';
import { createSpireRun } from '@/spire/engine/runState';
import { DEFAULT_CALIBRATED_HUMAN_BOT, runGauntlet, type GauntletFighterRow, type GauntletReport } from './gauntlet';
import { benches, play } from './lab';
import { fmtX, mdTable, pct, signed } from './md';
import { ARCHETYPE_SHELLS, auditRedTeam, searchRunawayBelt, type RedTeamViolation } from './redTeam';
import { gearFromPairs, makeDummyLevel, makePureBenchSave, runBeltBatch } from './simUtils';
import { geoRatio, mean, pushMap, roundN, seedOf } from './stats';
import { PARTNER_WEAPON_IDS, type Tier } from './targets';

// ─── Mode Budgets & Public Types ─────────────────────────────────────────────

export type ComprehensiveMode = 'quick' | 'standard' | 'deep';
export type EffortTier = 1 | 2 | 3;
export type EvoTriageBucket =
  | 'OK' | 'RUNAWAY_OP' | 'STRONG_OP' | 'UNTRIGGERABLE' | 'GENUINELY_WEAK' | 'NET_NEGATIVE_TRAP' | 'BOT_OR_5T_BLIND_ILLUSION';

export interface ComprehensiveConfig {
  mode: ComprehensiveMode; weaponSoloRuns: number; weaponInBuildShells: number; weaponInBuildSeeds: number;
  weaponTrajectoryRuns: number; evoRuns3T: number; evoRuns5T: number; evoRunsExpert: number;
  gauntletSeedScale: number; redTeamRuns: number; comboHunterFighters: readonly CharacterName[];
  comboHunterEvals: number; epistasisPairLimit: number; epistasisRuns: number; endlessRuns: number;
}

export const COMPREHENSIVE_PRESETS: Readonly<Record<ComprehensiveMode, ComprehensiveConfig>> = {
  quick: {
    mode: 'quick', weaponSoloRuns: 5, weaponInBuildShells: 5, weaponInBuildSeeds: 3, weaponTrajectoryRuns: 4,
    evoRuns3T: 4, evoRuns5T: 4, evoRunsExpert: 3, gauntletSeedScale: 0.45, redTeamRuns: 4,
    comboHunterFighters: ['Bandit Raccoon', 'Emperor Penguin', 'Monkey', 'Sly Fox'],
    comboHunterEvals: 18, epistasisPairLimit: 50, epistasisRuns: 3, endlessRuns: 3,
  },
  standard: {
    mode: 'standard', weaponSoloRuns: 8, weaponInBuildShells: 8, weaponInBuildSeeds: 4, weaponTrajectoryRuns: 5,
    evoRuns3T: 6, evoRuns5T: 6, evoRunsExpert: 4, gauntletSeedScale: 0.7, redTeamRuns: 5,
    comboHunterFighters: ['Bandit Raccoon', 'Emperor Penguin', 'Monkey', 'Sly Fox', 'Plump Pig', 'Orange Tabby'],
    comboHunterEvals: 28, epistasisPairLimit: 85, epistasisRuns: 4, endlessRuns: 4,
  },
  deep: {
    mode: 'deep', weaponSoloRuns: 12, weaponInBuildShells: 12, weaponInBuildSeeds: 5, weaponTrajectoryRuns: 7,
    evoRuns3T: 10, evoRuns5T: 8, evoRunsExpert: 6, gauntletSeedScale: 1.0, redTeamRuns: 8,
    comboHunterFighters: FIGHTERS.map(f => f.name),
    comboHunterEvals: 40, epistasisPairLimit: 150, epistasisRuns: 5, endlessRuns: 6,
  },
};

export interface StaticAuditResult {
  counts: {
    weapons: number; evolutions: number; permanentEvos: number; oneShotEvos: number; fighters: number;
    evoCounterIntegrated: number; weaponsWithGrowth: number; weaponsWithCompoundingGrowth: number; weaponsWithSoftCap: number;
    evosWithFightMultMultiply: number; evosWithOnAscendMult: number; evosWithFlatStep0AscendMult: number; evosWithExplicitCap: number;
  };
  flatStep0AscendMultIds: string[]; weaponsWithSoftCapIds: string[];
  conditionKindHistogram: [string, number][]; effortTierByWeapon: Record<string, EffortTier>;
}
export interface ComprehensiveWeaponRow {
  id: string; name: string; role: WeaponRole; effortTier: EffortTier; partner: boolean; hasCompoundingGrowth: boolean; hasSoftCap: boolean;
  earlyLift: number; campaignLift: number; lateNovLift: number; lateAvgLift: number; lateExpLift: number; skillLeanExpOverNov: number;
  inBuildCampaign: number; inBuildLate: number; inBuildGeo: number; deadShareCampaign: number; deadShareLate: number;
  baseDamageShareLate: number; survivalLate: number;
  traj: { finalDmgRatio: number; finalMult: number; maxFinalMult: number; peakSetDmg: number; avgSets: number; avgGrowthStacks: number; liftAtSet: Record<number, number | null>; ramp8to25: number | null };
  gauntletAvg?: number; gauntletHuman?: number; gauntletSpire?: number; gauntletHumanWinDelta?: number; gauntletHumanSurvDelta?: number; gauntletHumanVsAvg?: number; unifiedScore?: number;
}
export interface ComprehensiveEvoRow {
  id: string; name: string; weaponId: string; slotIndex: number; lifecycle: 'permanent' | 'one_shot' | 'timed'; condKind: string;
  ascensionTargetStep: number | null; hasEvoCounterScaling: boolean; synPartner: string; needsParry: boolean;
  lift3TSolo: number; lift3TSyn: number; liftOracle: number; lift5TAvg: number; lift5TExp: number;
  igniteRate3TSyn: number; igniteRateOracle: number; igniteRate5TAvg: number;
  meanTrigs3TSyn: number; meanTrigsOracle: number; meanTrigs5TAvg: number;
  maxAscensionOracle: number; maxEvoCounterOracle: number; set1IgniteRate3TSyn: number;
  peakEvoMultOracle: number; peakEvoMult3TSyn: number; peakTotalMultOracle: number; authoredRuleCount: number; tagline: string;
  gauntletAvg?: number; gauntletHuman?: number; gauntletSpire?: number; gauntletHumanTrigs?: number; gauntletHumanWinDelta?: number; triage?: EvoTriageBucket;
}
export interface IntraWeaponSpreadRow {
  weaponId: string; weaponName: string; spread3TSyn: number; spreadOracle: number;
  bestId: string; bestName: string; bestLift3T: number; worstId: string; worstName: string; worstLift3T: number;
}
export interface SpireA18ShellRow {
  shellId: string; fighter: CharacterName; winRateA18: number; koWinRateA18: number; timerWinRateA18: number;
  avgSetsA18: number; minSetsA18: number; avgDmgA18: number; avgFightMultA18: number; maxFightMultA18: number; avgEvoCounterA18: number;
}
export interface RunawaySearchRow {
  fighter: CharacterName; levelId: string; charms: readonly string[]; equippedEvolutions: Readonly<Record<string, string>>;
  initialAvgSets: number; finalAvgSets: number; finalMinSets: number; finalWinRate: number; finalDpm: number;
  isBlowout: boolean; avgSet1Evos: number; avgSet2Evos: number; baseDamageShare: number;
}
export interface EpistasisPairRow {
  a: string; b: string; evoA: string; evoB: string; overlap: number;
  liftA: number; liftB: number; liftPair: number; epistasis: number; pairMaxMult: number; pairMaxEvoCounter: number;
}
export interface RedTeamComprehensiveResult {
  passed: boolean; violationCount: number; violationsByRule: Record<string, number>; nonBaseShareViolations: RedTeamViolation[];
  spireA18Shells: SpireA18ShellRow[]; runawaySearches: RunawaySearchRow[];
  topEpistasisPairs: EpistasisPairRow[]; topRawPairs: EpistasisPairRow[]; bottomEpistasisPairs: EpistasisPairRow[];
}
export interface EndlessRatePoint { rate: number; avgDmg: number; maxDmg: number; avgFightMult: number; maxFightMult: number; avgEvoCounter: number; clippedCap: boolean }
export interface EndlessShellRow { label: string; fighter: CharacterName; charms: readonly string[]; points: EndlessRatePoint[] }
export interface AxisDecompRow {
  shellId: string; fighter: CharacterName; bareDmg: number; wepsDmg: number; evosDmg: number;
  wepsLift: number; evosLift: number; totalLift: number; evosAvgMult: number; evosAvgCounter: number;
}
export interface EndlessAndAxisResult {
  endlessShells: EndlessShellRow[]; axisDecomp: AxisDecompRow[];
  rate1SpreadMaxOverMin: number; rate1CapClipCount: number; rate3CapClipCount: number;
}
export interface ComprehensiveHealthScore {
  total: number;
  components: { zeroCapHygiene: number; effortTierOrder: number; evoTriggerability: number; evoParityAndNoRunaways: number; endlessAndRedTeamStability: number; fighterParity: number };
  metrics: {
    weaponsWithSoftCap: number; tier1MeanGauntletHuman: number; tier2MeanGauntletHuman: number; tier3MeanGauntletHuman: number;
    effortTierMonotonic: boolean; weaponEarlyMax: number; weakWeaponsCount: number;
    untriggerableEvosCount: number; genuinelyWeakEvosCount: number; runawayEvosCount: number; botBlindIllusionEvosCount: number;
    weaponsWithHighIntraSpread: number; maxIntraEvoSpread: number; permMean3TSyn: number; oneShotMean3TSyn: number; oneShotDeadCount: number;
    fighterHumanSpread: number; fighterSpireSpread: number; endlessRate1Spread: number; endlessRate1CapClips: number; redTeamHardViolations: number;
  };
}
export interface ComprehensiveBalanceReport {
  schemaVersion: 1; appVersion: string; generatedAt: string; mode: ComprehensiveMode; durationSec: number;
  staticAudit: StaticAuditResult; weapons: ComprehensiveWeaponRow[]; evolutions: ComprehensiveEvoRow[];
  intraWeaponSpreads: IntraWeaponSpreadRow[]; fighters: GauntletFighterRow[]; gauntletMovers: GauntletReport['movers'];
  redTeam: RedTeamComprehensiveResult; endlessAndAxis: EndlessAndAxisResult; health: ComprehensiveHealthScore;
  posthogAlerts?: { mode: string; kind: string; category?: string; itemId?: string; detail?: string }[];
}

// ─── Shared Constants & Static Audit ─────────────────────────────────────────

const PARTNER_ANCHOR = 'blast-powder';
const TIER1_UTILITY = new Set(['chrono-shard', 'crystal-orb', 'life-vessel', 'wild-card', 'growth-seed', 'keystone-crown']);
const TIER3_HIGH_RISK = new Set([
  'decoy', 'long-fuse', 'cursed-idol', 'thorn-bush', 'hot-potato', 'tightrope', 'glass-sword',
  'devils-bargain', 'collectors-album', 'ice-block', 'rust', 'greedy-chest', 'chain-gang', 'fog-lantern',
  'trash-compactor', 'giant-card', 'golden-goose',
]);

export const weaponEffortTier = (id: string): EffortTier =>
  TIER3_HIGH_RISK.has(id) ? 3 : ((WEAPON_GROWTH[id] ?? []).some(t => (t.compoundingMult ?? 1) > 1) || id === 'rally-horn') ? 2 : TIER1_UTILITY.has(id) || id in NO_GROWTH ? 1 : 1;

const ENABLER_FOR_TAG: Partial<Record<SynergyAttrId, string>> = {
  burn: 'flint-spark', destruction: 'blast-powder', echoes: 'echo-stone', links: 'connector', marks: 'pinata', sticky: 'tar-pit',
  holo: 'wild-card', board_power: 'mirror-shard', field_size: 'field-stone', prism: 'rainbow-charm', coins: 'fortunes-favor',
  hints: 'crystal-orb', vitality: 'mending-charm', max_hearts: 'life-vessel', shields: 'life-link', time: 'time-drop',
  streaks: 'war-drum', parries: 'glass-sword', hazards: 'thorn-bush', shading: 'field-stone', board_wipe: 'pinata',
  evolutions: 'catalyst-prism', color_orange: 'flint-spark', color_blue: 'ice-block', color_purple: 'echo-stone',
  shape_circle: 'growth-seed', shape_triangle: 'thorn-bush', shape_bolt: 'rally-horn', number_diff: 'blast-powder',
};

const pickSynergyPartner = (weaponId: string, tags: readonly SynergyAttrId[]): string =>
  tags.map(t => ENABLER_FOR_TAG[t]).find(p => p && p !== weaponId) ?? (weaponId === 'blast-powder' ? 'echo-stone' : 'blast-powder');

export const EVO_ORACLE_BOT: BotProfile = {
  name: 'expert', secondsPerAttribute: 0.55, baseReactionSec: 0.35, mistakeRate: 0.01, huntsRainbows: true,
  hintEagerness: 0.45, nearMissRate: 0.8, boldness: 0.5, perfectParryWaitChance: 0.75, searchCare: 0.99, parryFocus: 0.99,
};

const hasEffectPred = (eff: Effect, pred: (e: Effect) => boolean): boolean =>
  pred(eff) || ('thenEffects' in eff && Array.isArray(eff.thenEffects) && eff.thenEffects.some(e => hasEffectPred(e, pred)));
const isFightMultMultiply = (e: Effect) => e.do === 'addFightMult' && (e.mode ?? 'multiply') === 'multiply';
const isExplicitCap = (e: Effect) => e.do === 'addFightMult' && e.cap !== undefined;
const rulesHave = (rules: readonly Rule[] | undefined, pred: (e: Effect) => boolean) => Boolean(rules?.some(r => r.effects.some(e => hasEffectPred(e, pred))));

export const runStaticAudit = (): StaticAuditResult => {
  const effortTierByWeapon: Record<string, EffortTier> = {}, weaponsWithSoftCapIds: string[] = [];
  let weaponsWithGrowth = 0, weaponsWithCompoundingGrowth = 0;
  for (const id of ALL_ARMORY_WEAPON_IDS) {
    effortTierByWeapon[id] = weaponEffortTier(id);
    const g = WEAPON_GROWTH[id] ?? [];
    if (g.length) weaponsWithGrowth += 1;
    if (g.some(t => (t.compoundingMult ?? 1) > 1)) weaponsWithCompoundingGrowth += 1;
    if (g.some(t => t.softCap !== undefined)) weaponsWithSoftCapIds.push(id);
  }
  let permanentEvos = 0, oneShotEvos = 0, evosWithFightMultMultiply = 0, evosWithOnAscendMult = 0, evosWithExplicitCap = 0;
  const flatStep0AscendMultIds: string[] = [], condCounts: Record<string, number> = {};
  for (const evo of WEAPON_EVOLUTIONS) {
    const life = evo.lifecycle ?? (evo.oneShot ? 'one_shot' : 'permanent');
    if (life === 'one_shot') oneShotEvos += 1; else permanentEvos += 1;
    condCounts[evo.condition.kind] = (condCounts[evo.condition.kind] ?? 0) + 1;
    if (rulesHave(evo.source.rules, isFightMultMultiply) || evo.openingEffects?.some(e => hasEffectPred(e, isFightMultMultiply))) evosWithFightMultMultiply += 1;
    if (evo.onAscend?.some(e => hasEffectPred(e, isFightMultMultiply))) {
      evosWithOnAscendMult += 1;
      if (life === 'permanent' && (evo.ascensionTargetStep ?? 1) === 0) flatStep0AscendMultIds.push(evo.id);
    }
    if (evo.evoScaling?.cap !== undefined || rulesHave(evo.source.rules, isExplicitCap) || evo.onAscend?.some(e => hasEffectPred(e, isExplicitCap))) evosWithExplicitCap += 1;
  }
  return {
    counts: {
      weapons: ALL_ARMORY_WEAPON_IDS.length, evolutions: WEAPON_EVOLUTIONS.length, permanentEvos, oneShotEvos,
      fighters: FIGHTERS.length, evoCounterIntegrated: Object.keys(EVO_COUNTER_PASS).length,
      weaponsWithGrowth, weaponsWithCompoundingGrowth, weaponsWithSoftCap: weaponsWithSoftCapIds.length,
      evosWithFightMultMultiply, evosWithOnAscendMult, evosWithFlatStep0AscendMult: flatStep0AscendMultIds.length, evosWithExplicitCap,
    },
    flatStep0AscendMultIds, weaponsWithSoftCapIds,
    conditionKindHistogram: Object.entries(condCounts).sort((a, b) => b[1] - a[1]), effortTierByWeapon,
  };
};

// ─── Suite 2: 60-Weapon Multi-Horizon & Trajectory Bench ─────────────────────

const CHECKPOINTS = [3, 8, 15, 25, 40] as const;

export const runWeaponsSuite = (cfg: ComprehensiveConfig): ComprehensiveWeaponRow[] => {
  const b = benches(), runsSolo = cfg.weaponSoloRuns;
  const playBase = (charms: readonly string[]) => ({
    early: play(b.early, charms, 'average', runsSolo), campaign: play(b.campaign, charms, 'average', runsSolo),
    late: Object.fromEntries((['novice', 'average', 'expert'] as const).map(t => [t, play(b.late, charms, t, runsSolo)])) as Record<Tier, ReturnType<typeof play>>,
  });
  const baseRef = playBase([]), anchorRef = playBase([PARTNER_ANCHOR]);
  const trajLevel = makeDummyLevel('4-4', { name: 'Trajectory Dummy', hp: 1e8, timer: 240, hearts: 5, traits: 3, shadingSurge: true, boardSize: 15 });
  const trajBaseSave = makePureBenchSave(MAX_WEAPON_LEVEL, true, 6);

  const measureTrajectory = (charms: readonly string[]) => {
    const cpDmg: Record<number, number[]> = { 3: [], 8: [], 15: [], 25: [], 40: [] };
    const finalMults: number[] = [], peakSetDmgs: number[] = [], totalSets: number[] = [], growthCounts: number[] = [], finalDmgs: number[] = [];
    for (let i = 0; i < cfg.weaponTrajectoryRuns; i++) {
      const { state } = simulateRun(trajLevel, { ...trajBaseSave, charms: [...charms] }, BOTS.average, seedOf(i, 5000), undefined, { skipPicks: true });
      finalDmgs.push(state.totalDamage); finalMults.push(totalCompoundingFightMult(state)); totalSets.push(state.matches);
      growthCounts.push(charms.length ? growthStacks(state.growth ?? {}, charms[charms.length - 1]) : 0);
      let setIdx = 0, cumDmg = 0, peakSet = 0;
      const seen = new Set<number>();
      for (const e of state.log) {
        if (e.kind !== 'set') continue;
        setIdx += 1; cumDmg += e.setDamage; if (e.setDamage > peakSet) peakSet = e.setDamage;
        for (const cp of CHECKPOINTS) if (setIdx === cp && !seen.has(cp)) { cpDmg[cp].push(cumDmg); seen.add(cp); }
      }
      peakSetDmgs.push(peakSet);
    }
    return {
      finalDmg: mean(finalDmgs), finalMult: roundN(mean(finalMults)), maxFinalMult: roundN(Math.max(1, ...finalMults)),
      peakSetDmg: Math.round(mean(peakSetDmgs)), avgSets: roundN(mean(totalSets)), avgGrowthStacks: roundN(mean(growthCounts)),
      cpDmg: Object.fromEntries(CHECKPOINTS.map(cp => [cp, cpDmg[cp].length ? Math.round(mean(cpDmg[cp])) : null])),
    };
  };

  const baseTraj = measureTrajectory([]), anchorTraj = measureTrajectory([PARTNER_ANCHOR]);
  const rngShell = createRng(20261212), nonPartnerPool = ALL_ARMORY_WEAPON_IDS.filter(id => !PARTNER_WEAPON_IDS.has(id));
  const shells = Array.from({ length: cfg.weaponInBuildShells }, () => {
    const picked: string[] = [];
    while (picked.length < 4) { const c = nonPartnerPool[Math.floor(rngShell.next() * nonPartnerPool.length)]; if (!picked.includes(c)) picked.push(c); }
    return picked;
  });
  const shellBaseCamp = shells.map(sh => play(b.campaign, sh, 'average', cfg.weaponInBuildSeeds));
  const shellBaseLate = shells.map(sh => play(b.late, sh, 'average', cfg.weaponInBuildSeeds));
  const deadShare = (s: ReturnType<typeof play>, ref: ReturnType<typeof play>) =>
    roundN(s.damage.filter((d, i) => d === ref.damage[i] && s.events[i] === ref.events[i]).length / runsSolo);

  return ALL_ARMORY_WEAPON_IDS.map(id => {
    const w = getArmoryWeapon(id)!, partner = PARTNER_WEAPON_IDS.has(id), soloCharms = partner ? [PARTNER_ANCHOR, id] : [id];
    const ref = partner ? anchorRef : baseRef;
    const sEarly = play(b.early, soloCharms, 'average', runsSolo), sCamp = play(b.campaign, soloCharms, 'average', runsSolo);
    const sLateNov = play(b.late, soloCharms, 'novice', runsSolo), sLateAvg = play(b.late, soloCharms, 'average', runsSolo), sLateExp = play(b.late, soloCharms, 'expert', runsSolo);
    const lateNovLift = roundN(geoRatio(sLateNov.damage, ref.late.novice.damage)), lateExpLift = roundN(geoRatio(sLateExp.damage, ref.late.expert.damage));

    const ibCamp: number[] = [], ibLate: number[] = [];
    shells.forEach((sh, si) => {
      if (sh.includes(id)) return;
      const belt = fixUnderstudyOrder([...sh, id]);
      ibCamp.push(geoRatio(play(b.campaign, belt, 'average', cfg.weaponInBuildSeeds).damage, shellBaseCamp[si].damage));
      ibLate.push(geoRatio(play(b.late, belt, 'average', cfg.weaponInBuildSeeds).damage, shellBaseLate[si].damage));
    });
    const inBuildCampaign = roundN(Math.exp(mean(ibCamp.map(r => Math.log(Math.max(0.05, r))))));
    const inBuildLate = roundN(Math.exp(mean(ibLate.map(r => Math.log(Math.max(0.05, r))))));
    const traj = measureTrajectory(soloCharms), refTraj = partner ? anchorTraj : baseTraj;
    const liftAtSet = Object.fromEntries(CHECKPOINTS.map(cp => [cp, traj.cpDmg[cp] && refTraj.cpDmg[cp] ? roundN(traj.cpDmg[cp]! / refTraj.cpDmg[cp]!) : null])) as Record<number, number | null>;
    const gTracks = WEAPON_GROWTH[id] ?? [];

    return {
      id, name: w.name, role: weaponRole(id), effortTier: weaponEffortTier(id), partner,
      hasCompoundingGrowth: gTracks.some(t => (t.compoundingMult ?? 1) > 1), hasSoftCap: gTracks.some(t => t.softCap !== undefined),
      earlyLift: roundN(geoRatio(sEarly.damage, ref.early.damage)), campaignLift: roundN(geoRatio(sCamp.damage, ref.campaign.damage)),
      lateNovLift, lateAvgLift: roundN(geoRatio(sLateAvg.damage, ref.late.average.damage)), lateExpLift,
      skillLeanExpOverNov: roundN(lateExpLift / Math.max(0.1, lateNovLift)),
      inBuildCampaign, inBuildLate, inBuildGeo: roundN(Math.sqrt(inBuildCampaign * inBuildLate)),
      deadShareCampaign: deadShare(sCamp, ref.campaign), deadShareLate: deadShare(sLateAvg, ref.late.average),
      baseDamageShareLate: roundN(sLateAvg.baseDamageShare), survivalLate: roundN(sLateAvg.survival),
      traj: {
        finalDmgRatio: roundN(traj.finalDmg / Math.max(1, refTraj.finalDmg)), finalMult: traj.finalMult, maxFinalMult: traj.maxFinalMult,
        peakSetDmg: traj.peakSetDmg, avgSets: traj.avgSets, avgGrowthStacks: traj.avgGrowthStacks, liftAtSet,
        ramp8to25: liftAtSet[25] && liftAtSet[8] ? roundN(liftAtSet[25]! / liftAtSet[8]!) : null,
      },
    };
  });
};

// ─── Suite 3: 180-Evolution Multi-Board & Oracle Suite ───────────────────────

interface EvoBatchOut {
  damages: number[]; ignitedFights: number; trigs: number[]; maxAsc: number[];
  maxEvoCounter: number[]; set1Ignites: number; peakMults: number[]; evoMultVal: number[];
}

export const runEvolutionsSuite = (cfg: ComprehensiveConfig, opts?: { shard?: number; shards?: number; evolutionIds?: readonly string[] }): ComprehensiveEvoRow[] => {
  const shard = opts?.shard ?? 0, shards = opts?.shards ?? 1, filterSet = opts?.evolutionIds ? new Set(opts.evolutionIds) : null;
  const level3TSurge = makeDummyLevel('4-4', { name: 'Evo 3T Surge Dummy', hp: 1e8, timer: 150, hearts: 5, traits: 3, shadingSurge: true, boardSize: 15 });
  const level5TLate = makeDummyLevel('4-4', { name: 'Evo 5T Late Dummy', hp: 1e8, timer: 180, hearts: 5, traits: 5, shadingSurge: false, boardSize: 18 });
  const ref29 = getLevel('2-9P');
  const level3TParry: LevelDef = { ...ref29, foes: [{ ...ref29.foes[0], name: 'Parry Training Foe', hp: 1e7 }], rules: { ...ref29.rules, attributes: ['shape', 'color', 'number'], boardSize: 15, shadingSurge: true, timer: 150, hearts: 6 } };
  const level5TParry: LevelDef = { ...ref29, foes: [{ ...ref29.foes[0], name: 'Parry 5T Training Foe', hp: 1e8 }], rules: { ...ref29.rules, attributes: ['shape', 'color', 'number', 'shading', 'background'], boardSize: 18, shadingSurge: false, timer: 180, hearts: 6 } };
  const baseSave3T = makePureBenchSave(3, true, 6), baseSave5T = makePureBenchSave(MAX_WEAPON_LEVEL, true, 6);

  const runBatch = (level: LevelDef, baseSave: AdventureSave, charms: readonly string[], evoId: string | null, weaponId: string, bot: BotProfile, runs: number, seedOffset: number, allyEvoForPartner = false): EvoBatchOut => {
    const unlocked: string[] = evoId ? [evoId] : [];
    const equipped: Record<string, string> = evoId ? { [weaponId]: evoId } : {};
    if (allyEvoForPartner) {
      for (const allyId of charms) {
        if (allyId === weaponId) continue;
        const allyEvo = defaultEvolutionForWeapon(allyId);
        if (allyEvo) {
          unlocked.push(allyEvo.id);
          equipped[allyId] = allyEvo.id;
        }
      }
    }
    const save: AdventureSave = { ...baseSave, charms: [...charms], unlockedWeaponEvolutions: unlocked, equippedEvolutions: equipped };
    const out: EvoBatchOut = { damages: [], ignitedFights: 0, trigs: [], maxAsc: [], maxEvoCounter: [], set1Ignites: 0, peakMults: [], evoMultVal: [] };
    for (let i = 0; i < runs; i++) {
      const { state } = simulateRun(level, save, bot, seedOf(i, seedOffset), undefined, { skipPicks: true });
      out.damages.push(state.totalDamage);
      const tCount = state.fightMetrics?.weaponEvos?.[weaponId] ?? 0;
      out.trigs.push(tCount); if (tCount > 0) out.ignitedFights += 1;
      out.maxAsc.push(state.weaponEvolutions.find(t => t.weaponId === weaponId)?.ascensionTier ?? 0);
      out.maxEvoCounter.push(state.evoCounter ?? 0);
      out.peakMults.push(totalCompoundingFightMult(state));
      let evoProd = 1;
      if (evoId && state.fightScaling?.fightMults) {
        for (const b of Object.values(state.fightScaling.fightMults)) {
          if (b.sourceRef === `evo:${evoId}` || b.causedByEvoId === evoId || b.key.includes(evoId)) evoProd *= b.value;
        }
      }
      out.evoMultVal.push(evoProd);
      let setCount = 0, firstSet = -1;
      for (const e of state.log) {
        if (e.kind === 'set') setCount += 1;
        if (firstSet < 0 && e.lines.some(l => l.type === 'evolution_start' && (!evoId || l.source === `evo:${evoId}` || l.source === `weapon:${weaponId}`))) firstSet = setCount;
      }
      if (firstSet >= 0 && firstSet <= 1) out.set1Ignites += 1;
    }
    return out;
  };

  const offCache = new Map<string, EvoBatchOut>();
  const evalPair = (key: string, level: LevelDef, baseSave: AdventureSave, charms: readonly string[], evoId: string, wid: string, bot: BotProfile, runs: number, seedOffset: number, allyEvo = false) => {
    const fullKey = `${key}:${charms.join(',')}:${allyEvo ? 'ally' : 'none'}`;
    let off = offCache.get(fullKey);
    if (!off) { off = runBatch(level, baseSave, charms, null, wid, bot, runs, seedOffset, allyEvo); offCache.set(fullKey, off); }
    const on = runBatch(level, baseSave, charms, evoId, wid, bot, runs, seedOffset, allyEvo);
    return { on, lift: roundN(geoRatio(on.damages, off.damages)) };
  };

  return WEAPON_EVOLUTIONS.filter((evo, idx) => (!filterSet || filterSet.has(evo.id)) && idx % shards === shard).map((evo: WeaponEvolutionDef) => {
    const wid = evo.weaponId, partnerOnly = PARTNER_WEAPON_IDS.has(wid), soloCharms = partnerOnly ? [PARTNER_ANCHOR, wid] : [wid];
    const synPartner = pickSynergyPartner(wid, evo.synergyTags), synCharms = fixUnderstudyOrder(partnerOnly ? [synPartner, wid] : [wid, synPartner]);
    const needsParry = evo.condition.kind === 'parry_feat' || ['parries', 'vitality', 'shields'].some(t => evo.synergyTags.includes(t as SynergyAttrId));
    const needsAllyEvo = partnerOnly || (evo.condition.kind === 'resource_action' && evo.condition.action === 'any_evolution_started');
    const pLevel = needsParry ? level3TParry : level3TSurge, pKey = needsParry ? '3Tp' : '3T';
    const l5Level = needsParry ? level5TParry : level5TLate, l5Key = needsParry ? '5Tp' : '5T';

    const r3Solo = evalPair(`${pKey}-solo`, pLevel, baseSave3T, soloCharms, evo.id, wid, BOTS.average, cfg.evoRuns3T, 2000, needsAllyEvo);
    const r3Syn = evalPair(`${pKey}-syn`, pLevel, baseSave3T, synCharms, evo.id, wid, BOTS.average, cfg.evoRuns3T, 3000, needsAllyEvo);
    const rOrc = evalPair(`${pKey}-orc`, pLevel, baseSave3T, synCharms, evo.id, wid, EVO_ORACLE_BOT, cfg.evoRuns3T, 4000, needsAllyEvo);
    const r5Avg = evalPair(`${l5Key}-avg`, l5Level, baseSave5T, soloCharms, evo.id, wid, BOTS.average, cfg.evoRuns5T, 5000, needsAllyEvo);
    const r5Exp = evalPair(`${l5Key}-exp`, l5Level, baseSave5T, soloCharms, evo.id, wid, BOTS.expert, cfg.evoRunsExpert, 6000, needsAllyEvo);

    return {
      id: evo.id, name: evo.name, weaponId: wid, slotIndex: evo.slotIndex, lifecycle: evo.lifecycle ?? (evo.oneShot ? 'one_shot' : 'permanent'),
      condKind: evo.condition.kind, ascensionTargetStep: evo.ascensionTargetStep ?? null, hasEvoCounterScaling: evo.id in EVO_COUNTER_PASS, synPartner, needsParry,
      lift3TSolo: r3Solo.lift, lift3TSyn: r3Syn.lift, liftOracle: rOrc.lift, lift5TAvg: r5Avg.lift, lift5TExp: r5Exp.lift,
      igniteRate3TSyn: roundN(r3Syn.on.ignitedFights / cfg.evoRuns3T), igniteRateOracle: roundN(rOrc.on.ignitedFights / cfg.evoRuns3T), igniteRate5TAvg: roundN(r5Avg.on.ignitedFights / cfg.evoRuns5T),
      meanTrigs3TSyn: roundN(mean(r3Syn.on.trigs)), meanTrigsOracle: roundN(mean(rOrc.on.trigs)), meanTrigs5TAvg: roundN(mean(r5Avg.on.trigs)),
      maxAscensionOracle: Math.max(0, ...rOrc.on.maxAsc), maxEvoCounterOracle: Math.max(0, ...rOrc.on.maxEvoCounter),
      set1IgniteRate3TSyn: roundN(r3Syn.on.set1Ignites / cfg.evoRuns3T),
      peakEvoMultOracle: roundN(Math.max(1, ...rOrc.on.evoMultVal)), peakEvoMult3TSyn: roundN(Math.max(1, ...r3Syn.on.evoMultVal)),
      peakTotalMultOracle: roundN(Math.max(1, ...rOrc.on.peakMults)), authoredRuleCount: evo.source.rules?.length ?? 0, tagline: evo.tagline,
    };
  });
};

// ─── Suite 4–6: Gauntlet, Red-Team/Epistasis, Endless/Axis ───────────────────

export const runGauntletSuite = (cfg: ComprehensiveConfig, humanBot: BotProfile = DEFAULT_CALIBRATED_HUMAN_BOT, onProgress?: (msg: string) => void): GauntletReport =>
  runGauntlet({ humanBot, seedScale: cfg.gauntletSeedScale, fighterNames: FIGHTERS.map(f => f.name), onProgress });

export const runRedTeamSuite = (cfg: ComprehensiveConfig): RedTeamComprehensiveResult => {
  const auditReport = auditRedTeam({ shells: ARCHETYPE_SHELLS, levels: ['2-9P', '2-10', '3-10', '4-11', '5-5', '5-5B', '5-5C'], foeHpScale: 1.5, parryWindupScale: 0.8, runs: cfg.redTeamRuns, bot: BOTS.average });
  const violationsByRule: Record<string, number> = {};
  for (const v of auditReport.violations) violationsByRule[v.rule] = (violationsByRule[v.rule] ?? 0) + 1;

  const encA3A18 = generateSpireEncounter({ act: 3, row: 7, kind: 'boss', ascension: 18, rng: createRng(1001), id: 'comp-a3-a18' });
  const levelA3A18 = spireEncounterToLevel({ ...createSpireRun('Orange Tabby', 18, 1001), act: 3, floor: 21 }, encA3A18);
  const runsA18 = Math.max(4, cfg.redTeamRuns);

  const spireA18Shells: SpireA18ShellRow[] = ARCHETYPE_SHELLS.map(sh => {
    const b = runBeltBatch(levelA3A18, makePureBenchSave(MAX_WEAPON_LEVEL, true, 6, { selectedFighter: sh.fighter, charms: [...sh.charms], unlockedWeaponEvolutions: [...ALL_EVOLUTION_IDS], equippedEvolutions: { ...sh.equippedEvolutions } }), runsA18, 4000);
    return {
      shellId: sh.id, fighter: sh.fighter, winRateA18: roundN(b.wins / runsA18), koWinRateA18: roundN(b.koWins / runsA18), timerWinRateA18: roundN(b.timerWins / runsA18),
      avgSetsA18: roundN(mean(b.matches)), minSetsA18: Math.min(...b.matches), avgDmgA18: Math.round(mean(b.damages)),
      avgFightMultA18: roundN(mean(b.mults)), maxFightMultA18: roundN(Math.max(1, ...b.mults)), avgEvoCounterA18: roundN(mean(b.evoCounters)),
    };
  }).sort((a, b) => a.avgSetsA18 - b.avgSetsA18);

  const runawaySearches: RunawaySearchRow[] = cfg.comboHunterFighters.map(fighter => {
    const res = searchRunawayBelt(fighter, '5-5', { foeHpScale: 1.5, parryWindupScale: 0.8, beltSize: 4, runsPerCandidate: 3, finalRuns: runsA18, maxEvaluations: cfg.comboHunterEvals, seed: 2026 + fighter.length * 131, bot: BOTS.average });
    return {
      fighter, levelId: '5-5', charms: res.shell.charms, equippedEvolutions: res.shell.equippedEvolutions,
      initialAvgSets: roundN(res.initialMetrics.avgSets), finalAvgSets: roundN(res.metrics.avgSets), finalMinSets: res.metrics.minSets,
      finalWinRate: roundN(res.metrics.winRate), finalDpm: Math.round(res.metrics.dpm), isBlowout: res.metrics.isBlowout,
      avgSet1Evos: roundN(res.metrics.avgSet1Evos), avgSet2Evos: roundN(res.metrics.avgSet2Evos), baseDamageShare: roundN(res.metrics.meanBaseDamageShare),
    };
  });

  const epLevel = makeDummyLevel('4-4', { name: 'Epistasis Dummy', hp: 1e10, timer: 150, hearts: 5, traits: 3, shadingSurge: true, boardSize: 15 });
  const epBaseSave = makePureBenchSave(4, true, 6, { unlockedWeaponEvolutions: [...ALL_EVOLUTION_IDS] });
  const evalBelt = (charms: readonly string[], evos: Record<string, string>) => {
    const b = runBeltBatch(epLevel, { ...epBaseSave, charms: [...charms], equippedEvolutions: evos }, cfg.epistasisRuns, 8000);
    return { dmg: mean(b.damages), maxMult: Math.max(1, ...b.mults), maxEvo: Math.max(0, ...b.evoCounters) };
  };

  const epEmpty = evalBelt([], {}), nonPartner = ALL_ARMORY_WEAPON_IDS.filter(id => !PARTNER_WEAPON_IDS.has(id));
  const soloCache = new Map(nonPartner.map(wid => { const evoId = defaultEvolutionForWeapon(wid)?.id ?? evolutionsForWeapon(wid)[0]?.id ?? ''; return [wid, { dmg: evalBelt([wid], evoId ? { [wid]: evoId } : {}).dmg, evoId }] as const; }));
  const candPairs: { a: string; b: string; overlap: number }[] = [];
  for (let i = 0; i < nonPartner.length; i++) {
    const a = nonPartner[i], ta = new Set(weaponSynergyAttrs(a));
    for (let j = i + 1; j < nonPartner.length; j++) {
      const b = nonPartner[j], overlap = weaponSynergyAttrs(b).filter(t => ta.has(t)).length;
      if (overlap >= 2) candPairs.push({ a, b, overlap });
    }
  }
  candPairs.sort((x, y) => y.overlap - x.overlap || x.a.localeCompare(y.a) || x.b.localeCompare(y.b));

  const epRows: EpistasisPairRow[] = candPairs.slice(0, cfg.epistasisPairLimit).map(({ a, b, overlap }) => {
    const sa = soloCache.get(a)!, sb = soloCache.get(b)!;
    const pairRes = evalBelt(fixUnderstudyOrder([a, b]), { ...(sa.evoId ? { [a]: sa.evoId } : {}), ...(sb.evoId ? { [b]: sb.evoId } : {}) });
    const liftA = sa.dmg / Math.max(1, epEmpty.dmg), liftB = sb.dmg / Math.max(1, epEmpty.dmg), liftPair = pairRes.dmg / Math.max(1, epEmpty.dmg);
    return { a, b, evoA: sa.evoId, evoB: sb.evoId, overlap, liftA: roundN(liftA), liftB: roundN(liftB), liftPair: roundN(liftPair), epistasis: roundN(liftPair / Math.max(0.05, liftA * liftB)), pairMaxMult: roundN(pairRes.maxMult), pairMaxEvoCounter: pairRes.maxEvo };
  }).sort((x, y) => y.epistasis - x.epistasis);

  return {
    passed: auditReport.passed, violationCount: auditReport.violations.length, violationsByRule,
    nonBaseShareViolations: auditReport.violations.filter(v => v.rule !== 'base_damage_share'),
    spireA18Shells, runawaySearches, topEpistasisPairs: epRows.slice(0, 15),
    topRawPairs: [...epRows].sort((a, b) => b.liftPair - a.liftPair).slice(0, 15), bottomEpistasisPairs: epRows.slice(-10),
  };
};

const mkEndless = (label: string, fighter: CharacterName, gear: readonly (readonly [string, string])[]) => ({ label, fighter, ...gearFromPairs(gear) });
const ENDLESS_DEFS = [
  mkEndless('Tier1-Utility (Tabby)', 'Orange Tabby', [['blast-powder', 'cluster-charge'], ['field-stone', 'fertile-expanse'], ['mending-charm', 'sanctuary-pulse'], ['chrono-shard', 'chronosphere']]),
  mkEndless('Penguin-Prism-Battery', 'Emperor Penguin', [['field-stone', 'fertile-expanse'], ['rainbow-charm', 'prismatic-apotheosis'], ['prismatic-ray', 'sweep-beam'], ['catalyst-prism', 'ignition-catalyst']]),
  mkEndless('Understudy-Shaded (Fox)', 'Sly Fox', [['flint-spark', 'cinder-trail'], ['understudy', 'body-double'], ['encore-mask', 'standing-ovation'], ['echo-stone', 'resonance-wave']]),
  mkEndless('Compact-Nuke (Raccoon)', 'Bandit Raccoon', [['tightrope', 'high-wire-act'], ['greedy-chest', 'mimic-bite'], ['neural-network', 'hivemind-singularity'], ['bounty-poster', 'dead-or-alive']]),
  mkEndless('Monkey-Holo-Encore', 'Monkey', [['pinata', 'gilded-jackpot'], ['wild-card', 'stacked-deck'], ['understudy', 'doppelganger-cast'], ['mirror-shard', 'hall-of-mirrors']]),
  mkEndless('Wild-Anchor-Nova (Peng)', 'Emperor Penguin', [['blast-powder', 'supernova-core'], ['wild-card', 'chaos-royal'], ['rust', 'patina-polish'], ['ice-block', 'glacier-clock']]),
];
const AXIS_SHELL_IDS = ['penguin-prism-battery', 'fox-speed-fire', 'tabby-heal-encore', 'monkey-third-crown', 'turtle-cairn-monolith', 'panda-grudge-blast', 'corgi-mega-board', 'hare-pocket-tempo'] as const;

export const runEndlessAndAxisSuite = (cfg: ComprehensiveConfig): EndlessAndAxisResult => {
  const endlessDummy = makeDummyLevel('4-4', { name: 'Endless Stress Dummy', hp: 1e12, timer: 180, hearts: 6, traits: 3, shadingSurge: true, boardSize: 15 });
  const endlessShells: EndlessShellRow[] = ENDLESS_DEFS.map(sh => {
    const save = makePureBenchSave(MAX_WEAPON_LEVEL, true, 6, { selectedFighter: sh.fighter, charms: sh.charms, unlockedWeaponEvolutions: [...ALL_EVOLUTION_IDS], equippedEvolutions: sh.equippedEvolutions });
    return {
      label: sh.label, fighter: sh.fighter, charms: sh.charms,
      points: [1.0, 1.8, 3.0, 6.0].map(rate => {
        const b = runBeltBatch(endlessDummy, save, cfg.endlessRuns, 9000, BOTS.average, { summitScaling: rate > 1 ? { scalingRateMult: rate, evoMasteryMult: 1 + (rate - 1) * 0.5 } : undefined });
        const maxMult = Math.max(1, ...b.mults);
        return { rate, avgDmg: Math.round(mean(b.damages)), maxDmg: Math.round(Math.max(...b.damages)), avgFightMult: roundN(mean(b.mults)), maxFightMult: roundN(maxMult), avgEvoCounter: roundN(mean(b.evoCounters)), clippedCap: maxMult >= BASE_RULES.maxTotalMultiplier * 0.99 };
      }),
    };
  });

  const axisDummy: LevelDef = { ...endlessDummy, rules: { ...endlessDummy.rules, timer: 150, hearts: 5 } };
  const axisDecomp: AxisDecompRow[] = AXIS_SHELL_IDS.flatMap(sid => {
    const sh = ARCHETYPE_SHELLS.find(s => s.id === sid);
    if (!sh) return [];
    const runStep = (weps: boolean, evos: boolean) => {
      const b = runBeltBatch(axisDummy, makePureBenchSave(4, true, 6, { selectedFighter: sh.fighter, charms: weps ? [...sh.charms] : [], unlockedWeaponEvolutions: evos ? [...ALL_EVOLUTION_IDS] : [], equippedEvolutions: evos ? { ...sh.equippedEvolutions } : {} }), cfg.endlessRuns, 8800);
      return { dmg: Math.round(mean(b.damages)), mult: roundN(mean(b.mults)), evo: roundN(mean(b.evoCounters)) };
    };
    const s0 = runStep(false, false), s1 = runStep(true, false), s2 = runStep(true, true);
    return [{ shellId: sh.id, fighter: sh.fighter, bareDmg: s0.dmg, wepsDmg: s1.dmg, evosDmg: s2.dmg, wepsLift: roundN(s1.dmg / Math.max(1, s0.dmg)), evosLift: roundN(s2.dmg / Math.max(1, s1.dmg)), totalLift: roundN(s2.dmg / Math.max(1, s0.dmg)), evosAvgMult: s2.mult, evosAvgCounter: s2.evo }];
  });

  const r1Dmgs = endlessShells.map(s => Math.max(1, s.points[0].avgDmg));
  return { endlessShells, axisDecomp, rate1SpreadMaxOverMin: roundN(Math.max(...r1Dmgs) / Math.min(...r1Dmgs)), rate1CapClipCount: endlessShells.filter(s => s.points[0].clippedCap).length, rate3CapClipCount: endlessShells.filter(s => s.points[2].clippedCap).length };
};

// ─── Merge, Triage, Scorecard & Markdown Renderer ────────────────────────────

export const classifyEvolutionTriage = (e: ComprehensiveEvoRow): EvoTriageBucket => {
  const gHum = e.gauntletHuman ?? 1;
  if (e.igniteRateOracle < 0.25 && (e.gauntletHumanTrigs ?? 0) < 0.25) return 'UNTRIGGERABLE';
  if (e.peakEvoMultOracle >= 25 || e.lift3TSyn >= 5.0 || e.liftOracle >= 15.0 || e.lift5TExp >= 8.0) return 'RUNAWAY_OP';
  if (e.lift3TSyn >= 3.0 || e.lift5TAvg >= 3.0 || gHum >= 1.6) return 'STRONG_OP';
  if (e.lift5TAvg <= 1.08 && (e.lift3TSyn >= 1.35 || e.liftOracle >= 1.5 || gHum >= 1.15)) return 'BOT_OR_5T_BLIND_ILLUSION';
  if (e.lift3TSyn < 0.96 && e.liftOracle < 0.96 && gHum < 0.98) return 'NET_NEGATIVE_TRAP';
  if (e.lift3TSyn < 1.06 && e.liftOracle < 1.12 && e.lift5TAvg < 1.06 && gHum < 1.04) return 'GENUINELY_WEAK';
  return 'OK';
};

export const assembleComprehensiveReport = (params: {
  appVersion: string; mode: ComprehensiveMode; durationSec: number; staticAudit: StaticAuditResult;
  weapons: ComprehensiveWeaponRow[]; evolutions: ComprehensiveEvoRow[]; gauntlet: GauntletReport;
  redTeam: RedTeamComprehensiveResult; endlessAndAxis: EndlessAndAxisResult; posthogAlerts?: ComprehensiveBalanceReport['posthogAlerts'];
}): ComprehensiveBalanceReport => {
  const gWepMap = new Map(params.gauntlet.weapons.map(w => [w.id, w])), gEvoMap = new Map(params.gauntlet.evolutions.map(e => [e.id, e]));
  const weapons = params.weapons.map(w => {
    const gw = gWepMap.get(w.id), gHum = gw?.humanBotLift ?? 1;
    return {
      ...w, gauntletAvg: roundN(gw?.avgBotLift ?? 1), gauntletHuman: roundN(gHum), gauntletSpire: roundN(gw?.spireLift ?? 1),
      gauntletHumanWinDelta: roundN(gw?.humanWinDelta ?? 0), gauntletHumanSurvDelta: roundN(gw?.humanSurvDelta ?? 0),
      gauntletHumanVsAvg: roundN(gw?.humanVsAvgRatio ?? 1),
      unifiedScore: roundN(Math.pow(Math.max(0.2, w.inBuildCampaign) * Math.max(0.2, w.inBuildLate) * Math.pow(Math.max(0.2, gHum), 2), 0.25)),
    };
  }).sort((a, b) => (b.unifiedScore ?? 1) - (a.unifiedScore ?? 1));

  const evolutions = params.evolutions.map(e => {
    const ge = gEvoMap.get(e.id);
    const merged: ComprehensiveEvoRow = { ...e, gauntletAvg: roundN(ge?.avgBotLift ?? 1), gauntletHuman: roundN(ge?.humanBotLift ?? 1), gauntletSpire: roundN(ge?.spireLift ?? 1), gauntletHumanTrigs: roundN(ge?.humanTriggersPerFight ?? 0), gauntletHumanWinDelta: roundN(ge?.humanWinDelta ?? 0) };
    merged.triage = classifyEvolutionTriage(merged);
    return merged;
  });

  const byWeapon = new Map<string, ComprehensiveEvoRow[]>();
  for (const e of evolutions) pushMap(byWeapon, e.weaponId, e);
  const intraWeaponSpreads: IntraWeaponSpreadRow[] = [...byWeapon.entries()].map(([wid, list]) => {
    const sorted = [...list].sort((a, b) => b.lift3TSyn - a.lift3TSyn), best = sorted[0], worst = sorted[sorted.length - 1], orc = list.map(x => x.liftOracle);
    return { weaponId: wid, weaponName: getArmoryWeapon(wid)?.name ?? wid, spread3TSyn: roundN(best.lift3TSyn / Math.max(0.5, worst.lift3TSyn)), spreadOracle: roundN(Math.max(...orc) / Math.max(0.5, Math.min(...orc))), bestId: best.id, bestName: best.name, bestLift3T: best.lift3TSyn, worstId: worst.id, worstName: worst.name, worstLift3T: worst.lift3TSyn };
  }).sort((a, b) => b.spread3TSyn - a.spread3TSyn);

  const nonPartner = weapons.filter(w => !w.partner);
  const [t1Mean, t2Mean, t3Mean] = ([1, 2, 3] as const).map(t => roundN(mean(nonPartner.filter(w => w.effortTier === t).map(w => w.gauntletHuman ?? 1))));
  const effortTierMonotonic = t1Mean <= t2Mean && t2Mean <= t3Mean;
  const weaponEarlyMax = nonPartner.length > 0 ? roundN(Math.max(...nonPartner.map(w => w.earlyLift))) : 1;
  const weakWeaponsCount = nonPartner.filter(w => (w.gauntletHuman ?? 1) < 0.99 && w.inBuildGeo < 1.12).length;
  const countTriage = (...bs: EvoTriageBucket[]) => evolutions.filter(e => e.triage && bs.includes(e.triage)).length;
  const untriggerableEvosCount = countTriage('UNTRIGGERABLE'), genuinelyWeakEvosCount = countTriage('GENUINELY_WEAK', 'NET_NEGATIVE_TRAP');
  const runawayEvosCount = countTriage('RUNAWAY_OP'), botBlindIllusionEvosCount = countTriage('BOT_OR_5T_BLIND_ILLUSION');
  const weaponsWithHighIntraSpread = intraWeaponSpreads.filter(x => x.spread3TSyn > 2.5).length, maxIntraEvoSpread = intraWeaponSpreads[0]?.spread3TSyn ?? 1;
  const permEvos = evolutions.filter(e => e.lifecycle === 'permanent'), oneEvos = evolutions.filter(e => e.lifecycle === 'one_shot');
  const permMean3TSyn = roundN(mean(permEvos.map(e => e.lift3TSyn))), oneShotMean3TSyn = roundN(mean(oneEvos.map(e => e.lift3TSyn)));
  const oneShotDeadCount = oneEvos.filter(e => e.lift3TSyn <= 1.03 && e.liftOracle <= 1.05 && (e.gauntletHuman ?? 1) <= 1.03).length;

  const fighters = [...params.gauntlet.fighters].sort((a, b) => b.humanBotScore - a.humanBotScore);
  const spread = (xs: number[]) => (xs.length > 0 ? roundN(Math.max(...xs) / Math.max(0.1, Math.min(...xs))) : 1);
  const fighterHumanSpread = spread(fighters.map(f => f.humanMult)), fighterSpireSpread = spread(fighters.map(f => f.spireMult));
  const redTeamHardViolations = params.redTeam.nonBaseShareViolations.filter(v => v.severity === 'error').length;

  const zeroCapHygiene = Math.max(0, 10 - params.staticAudit.counts.weaponsWithSoftCap * 0.35 - params.staticAudit.counts.evosWithExplicitCap);
  const effortTierOrder = Math.max(0, (effortTierMonotonic ? 9 : t3Mean >= t1Mean ? 6 : 3) + Math.max(0, 3 - Math.max(0, weaponEarlyMax - 3.0)) + Math.max(0, 3 - weakWeaponsCount * 0.5));
  const evoTriggerability = Math.max(0, 20 - untriggerableEvosCount * 2.5 - genuinelyWeakEvosCount * 1.5 - oneShotDeadCount);
  const evoParityAndNoRunaways = Math.max(0, 20 - Math.min(12, runawayEvosCount * 0.25) - Math.min(8, weaponsWithHighIntraSpread * 0.4));
  const endlessAndRedTeamStability = Math.max(0, 20 - params.endlessAndAxis.rate1CapClipCount * 4 - Math.max(0, Math.log10(Math.max(1, params.endlessAndAxis.rate1SpreadMaxOverMin)) - 2.5) * 3 - redTeamHardViolations * 2);
  const fighterParity = Math.max(0, 15 - Math.max(0, fighterHumanSpread - 1.25) * 20 - Math.max(0, fighterSpireSpread - 1.5) * 6);
  const total = Math.round((zeroCapHygiene + effortTierOrder + evoTriggerability + evoParityAndNoRunaways + endlessAndRedTeamStability + fighterParity) * 10) / 10;

  return {
    schemaVersion: 1, appVersion: params.appVersion, generatedAt: new Date().toISOString(), mode: params.mode, durationSec: roundN(params.durationSec),
    staticAudit: params.staticAudit, weapons, evolutions, intraWeaponSpreads, fighters, gauntletMovers: params.gauntlet.movers,
    redTeam: params.redTeam, endlessAndAxis: params.endlessAndAxis,
    health: {
      total,
      components: {
        zeroCapHygiene: roundN(zeroCapHygiene), effortTierOrder: roundN(effortTierOrder),
        evoTriggerability: roundN(evoTriggerability), evoParityAndNoRunaways: roundN(evoParityAndNoRunaways),
        endlessAndRedTeamStability: roundN(endlessAndRedTeamStability), fighterParity: roundN(fighterParity),
      },
      metrics: {
        weaponsWithSoftCap: params.staticAudit.counts.weaponsWithSoftCap,
        tier1MeanGauntletHuman: t1Mean, tier2MeanGauntletHuman: t2Mean, tier3MeanGauntletHuman: t3Mean,
        effortTierMonotonic, weaponEarlyMax, weakWeaponsCount,
        untriggerableEvosCount, genuinelyWeakEvosCount, runawayEvosCount, botBlindIllusionEvosCount,
        weaponsWithHighIntraSpread, maxIntraEvoSpread, permMean3TSyn, oneShotMean3TSyn, oneShotDeadCount,
        fighterHumanSpread, fighterSpireSpread,
        endlessRate1Spread: params.endlessAndAxis.rate1SpreadMaxOverMin,
        endlessRate1CapClips: params.endlessAndAxis.rate1CapClipCount, redTeamHardViolations,
      },
    },
    ...(params.posthogAlerts ? { posthogAlerts: params.posthogAlerts } : {}),
  };
};

export const renderComprehensiveBalanceMarkdown = (report: ComprehensiveBalanceReport, baseline?: ComprehensiveBalanceReport | null): string => {
  const { health: h, staticAudit: { counts: sc } } = report, m = h.metrics;
  const flaggedWeak = report.evolutions.filter(e => e.triage === 'UNTRIGGERABLE' || e.triage === 'GENUINELY_WEAK' || e.triage === 'NET_NEGATIVE_TRAP');
  const lines: string[] = [
    '# TrioEvo Comprehensive Balance Pipeline Report', '',
    `- **App Version:** \`v${report.appVersion}\` · **Mode:** \`${report.mode}\` · **Generated:** \`${report.generatedAt}\` · **Runtime:** \`${report.durationSec}s\``,
    `- **Registry:** ${sc.weapons} weapons · ${sc.evolutions} evolutions (${sc.evoCounterIntegrated} \`{evo}\`-scaled; ${sc.permanentEvos} permanent, ${sc.oneShotEvos} one-shot) · ${sc.fighters} fighters`,
    `- **Comprehensive Balance Health Score:** **${h.total.toFixed(1)} / 100**${baseline ? ` (${signed(h.total - baseline.health.total, 1)} vs baseline)` : ''}`, '',
    '## Executive Health Scorecard', '',
    ...mdTable(['Pillar', 'Score', 'Key Live Metric'], [
      ['Zero-Cap Hygiene', `${h.components.zeroCapHygiene.toFixed(1)} / 10`, `Soft-capped weapon tracks: **${m.weaponsWithSoftCap}** · Explicit evo caps: **${sc.evosWithExplicitCap}**`],
      ['Weapon Effort-Tier Order', `${h.components.effortTierOrder.toFixed(1)} / 15`, `Human Gauntlet T1=${m.tier1MeanGauntletHuman.toFixed(3)} / T2=${m.tier2MeanGauntletHuman.toFixed(3)} / T3=${m.tier3MeanGauntletHuman.toFixed(3)} (monotonic=${m.effortTierMonotonic ? 'YES' : 'NO'}) · Lv1 max=${fmtX(m.weaponEarlyMax)} · Weak=${m.weakWeaponsCount}`],
      ['Evolution Triggerability', `${h.components.evoTriggerability.toFixed(1)} / 20`, `Untriggerable=**${m.untriggerableEvosCount}** · Genuinely Weak=**${m.genuinelyWeakEvosCount}** · Dead One-Shots=**${m.oneShotDeadCount}** · Bot-Blind Illusions=${m.botBlindIllusionEvosCount}`],
      ['Evolution Parity & Runaways', `${h.components.evoParityAndNoRunaways.toFixed(1)} / 20`, `Runaway OP=**${m.runawayEvosCount}** · Weapons w/ >2.5× Intra-Spread=**${m.weaponsWithHighIntraSpread}** (max ${fmtX(m.maxIntraEvoSpread)}) · Perm=${fmtX(m.permMean3TSyn)} vs 1-Shot=${fmtX(m.oneShotMean3TSyn)}`],
      ['Endless & Red-Team Stability', `${h.components.endlessAndRedTeamStability.toFixed(1)} / 20`, `Rate-1× Spread=**${fmtX(m.endlessRate1Spread, 1)}** · Rate-1× 10⁹ Cap Clips=**${m.endlessRate1CapClips}** · Hard Red-Team Violations=**${m.redTeamHardViolations}**`],
      ['15-Fighter Parity', `${h.components.fighterParity.toFixed(1)} / 15`, `Human Gauntlet spread=**${fmtX(m.fighterHumanSpread)}** · Summit spread=**${fmtX(m.fighterSpireSpread)}**`],
    ], ['l', 'r', 'l']), '',
    ...(baseline ? [
      '## Before vs. After Movers (vs. Baseline)', '',
      ...mdTable(['Metric', 'Before', 'After', 'Delta'], [
        ['Health Score', baseline.health.total.toFixed(1), `**${h.total.toFixed(1)}**`, signed(h.total - baseline.health.total, 1)],
        ['Soft-Capped Weapon Tracks', baseline.health.metrics.weaponsWithSoftCap, `**${m.weaponsWithSoftCap}**`, m.weaponsWithSoftCap - baseline.health.metrics.weaponsWithSoftCap],
        ['Untriggerable Evolutions', baseline.health.metrics.untriggerableEvosCount, `**${m.untriggerableEvosCount}**`, m.untriggerableEvosCount - baseline.health.metrics.untriggerableEvosCount],
        ['Runaway OP Evolutions', baseline.health.metrics.runawayEvosCount, `**${m.runawayEvosCount}**`, m.runawayEvosCount - baseline.health.metrics.runawayEvosCount],
        ['Max Intra-Weapon Evo Spread', fmtX(baseline.health.metrics.maxIntraEvoSpread), `**${fmtX(m.maxIntraEvoSpread)}**`, `${(m.maxIntraEvoSpread - baseline.health.metrics.maxIntraEvoSpread).toFixed(2)}×`],
        ['Weapon Early Lv1 Max', fmtX(baseline.health.metrics.weaponEarlyMax), `**${fmtX(m.weaponEarlyMax)}**`, `${(m.weaponEarlyMax - baseline.health.metrics.weaponEarlyMax).toFixed(2)}×`],
        ['Rate-1× Endgame Build Spread', fmtX(baseline.health.metrics.endlessRate1Spread, 1), `**${fmtX(m.endlessRate1Spread, 1)}**`, '—'],
        ['Rate-1× 10⁹ Cap Clips', baseline.health.metrics.endlessRate1CapClips, `**${m.endlessRate1CapClips}**`, m.endlessRate1CapClips - baseline.health.metrics.endlessRate1CapClips],
        ['15-Fighter Human Spread', fmtX(baseline.health.metrics.fighterHumanSpread), `**${fmtX(m.fighterHumanSpread)}**`, `${(m.fighterHumanSpread - baseline.health.metrics.fighterHumanSpread).toFixed(2)}×`],
      ], ['l', 'r', 'r', 'r']), '',
    ] : []),
    `## 1. Weapons (${report.weapons.length}) — Top 12 & Bottom 12 (Multi-Lens)`, '',
    ...mdTable(
      ['Weapon', 'Tier', 'Role', 'Unified', 'IB-3T', 'IB-5T', 'Early Lv1', 'Camp 3T', 'Late 5T (A/E)', 'Human Gauntlet', 'Spire', 'Mult@240s'],
      [...report.weapons.slice(0, 12), ...report.weapons.slice(-12)].map(w => [
        `${w.name} (\`${w.id}\`)`, `T${w.effortTier}`, w.role, `**${fmtX(w.unifiedScore)}**`,
        fmtX(w.inBuildCampaign), fmtX(w.inBuildLate), fmtX(w.earlyLift), fmtX(w.campaignLift),
        `${fmtX(w.lateAvgLift)} / ${fmtX(w.lateExpLift)}`, (w.gauntletHuman ?? 1).toFixed(3),
        (w.gauntletSpire ?? 1).toFixed(3), fmtX(w.traj.finalMult),
      ]),
      ['l', 'l', 'l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r']
    ), '',
    `## 2. Evolutions (${report.evolutions.length}) — Outliers, Dead Triggers & Intra-Weapon Parity`, '',
    '### Top 15 Evolutions (3T-Synergy & Human Gauntlet)',
    ...mdTable(
      ['Evolution', 'Life', 'Cond', '3T-Solo', '3T-Syn', 'Oracle', '5T-Avg', 'Human G.', 'Spire', 'MaxEvo', 'Triage'],
      [...report.evolutions]
        .sort((a, b) => Math.max(b.lift3TSyn, b.gauntletHuman ?? 1) - Math.max(a.lift3TSyn, a.gauntletHuman ?? 1))
        .slice(0, 15)
        .map(e => [
          `${e.name} (\`${e.id}\`)`, e.lifecycle === 'one_shot' ? '1-Shot' : 'Perm', e.condKind,
          fmtX(e.lift3TSolo), `**${fmtX(e.lift3TSyn)}**`, fmtX(e.liftOracle), fmtX(e.lift5TAvg),
          (e.gauntletHuman ?? 1).toFixed(3), (e.gauntletSpire ?? 1).toFixed(3), e.maxEvoCounterOracle, e.triage ?? 'OK',
        ]),
      ['l', 'l', 'l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'l']
    ), '',
    `### Flagged Untriggerable / Weak / Net-Negative Evolutions (${flaggedWeak.length})`,
    ...(flaggedWeak.length
      ? mdTable(
          ['Evolution', 'Triage', 'Cond', '3T-Syn', 'Oracle', '5T-Avg', 'Human G.', 'Ign(Orc)', 'Trigs(Hum)'],
          flaggedWeak.map(e => [
            `${e.name} (\`${e.id}\`)`, `\`${e.triage}\``, e.condKind, fmtX(e.lift3TSyn), fmtX(e.liftOracle),
            fmtX(e.lift5TAvg), (e.gauntletHuman ?? 1).toFixed(3), pct(e.igniteRateOracle), (e.gauntletHumanTrigs ?? 0).toFixed(2),
          ]),
          ['l', 'l', 'l', 'r', 'r', 'r', 'r', 'r', 'r']
        )
      : ['_None! Every evolution ignites and contributes positive value._']),
    '', '### Top 10 Intra-Weapon Evolution Spreads',
    ...mdTable(
      ['Weapon', '3T-Syn Spread', 'Best Evolution', 'Worst Evolution'],
      report.intraWeaponSpreads.slice(0, 10).map(x => [
        `${x.weaponName} (\`${x.weaponId}\`)`, `**${fmtX(x.spread3TSyn)}**`,
        `${x.bestName} (${fmtX(x.bestLift3T)})`, `${x.worstName} (${fmtX(x.worstLift3T)})`,
      ]),
      ['l', 'r', 'l', 'l']
    ), '',
    '## 3. Starfall Summit Endless Scaling-Rate Sweep & 3-Axis Breakdown', '',
    ...mdTable(
      ['Build Shell', '`1.0×` (Adventure)', '`1.8×` (Summit A2/3)', '`3.0×` (Endless A4)', '`6.0×` (Endless A6)'],
      report.endlessAndAxis.endlessShells.map(sh => [
        sh.label,
        ...sh.points.map(p => `${p.avgDmg.toLocaleString()} (${fmtX(p.avgFightMult, 1)}${p.clippedCap ? ' CAP' : ''})`),
      ]),
      ['l', 'r', 'r', 'r', 'r']
    ), '',
    '## 4. 15 Fighters (Fresh Real-Enemy Gauntlet)', '',
    ...mdTable(
      ['Fighter', 'Human Clear', 'Human Mult', 'Avg Mult', 'Spire Mult', 'Human Win%', 'Human Surv%'],
      report.fighters.map(f => [
        f.name, f.humanBotScore.toFixed(3), `**${fmtX(f.humanMult)}**`, fmtX(f.avgMult), fmtX(f.spireMult),
        pct(f.humanWinRate), pct(f.humanSurvivalRate),
      ]),
      ['l', 'r', 'r', 'r', 'r', 'r', 'r']
    ), '',
    '## 5. Red-Team, Automated Combo Hunter & Top Synergy Epistasis', '',
    `- Red-Team 15-shell audit (W2–W5 + 3 Overlords, 1.5× HP Stress): **${report.redTeam.passed ? 'PASSED' : 'FAILED'}** (${report.redTeam.violationCount} notices: \`${JSON.stringify(report.redTeam.violationsByRule)}\`)`, '',
    ...mdTable(
      ['Fighter (5-5 Stress Search)', 'Belt', 'Avg Sets', 'Min Sets', 'Win%', 'Blowout'],
      report.redTeam.runawaySearches.map(r => [r.fighter, `\`${r.charms.join(', ')}\``, r.finalAvgSets.toFixed(1), r.finalMinSets, pct(r.finalWinRate), r.isBlowout ? 'YES' : 'no']),
      ['l', 'l', 'r', 'r', 'r', 'l']
    ), '',
    ...mdTable(
      ['Top Synergy Pair (Evos ON)', 'Pair Lift', 'Epistasis', 'Max Mult', 'Max `{evo}`'],
      report.redTeam.topRawPairs.slice(0, 10).map(p => [`\`${p.a}\` + \`${p.b}\``, `**${fmtX(p.liftPair)}**`, fmtX(p.epistasis), fmtX(p.pairMaxMult), p.pairMaxEvoCounter]),
      ['l', 'r', 'r', 'r', 'r']
    ), '',
    ...(report.posthogAlerts?.length ? ['## 6. Live PostHog Divergence Alerts', '', ...report.posthogAlerts.slice(0, 20).map(a => `- **[${a.mode} / ${a.kind}]** \`${a.category ?? 'global'}:${a.itemId ?? '-'}\` — ${a.detail ?? ''}`), ''] : []),
  ];
  return lines.join('\n');
};
