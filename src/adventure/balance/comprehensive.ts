/**
 * Comprehensive Multi-Lens Balance Pipeline Engine (`npm run balance:comprehensive`).
 *
 * Pure TypeScript (zero React Native / fs dependencies) so unit tests, parallel
 * CLI worker shards, and CI verification share identical types and math.
 *
 * Measures NShapes across 7 orthogonal lenses with zero artificial weapon/evo caps:
 *   1. Static Architecture, Effort-Tier & Zero-Cap Hygiene Scan
 *   2. 60-Weapon Multi-Horizon (Early / Campaign 3T+Surge / Late 5T Nov-Avg-Exp / In-Build / Set Trajectory)
 *   3. 180-Evolution Multi-Board + Shared `{evo}` Counter + Synergy-Partnered + Oracle Bot-Blindness Scan
 *   4. Real-Enemy 6-Tier Gauntlet (`BOTS.average` vs `calibrated_human`, Adventure + Summit A0/A18, all 15 Fighters)
 *   5. Adversarial Red-Team (15 Shells × W2–W5 + 3 Overlords + Summit A18 KO-vs-Survival) + Runaway Combo Hunter + Synergy-Pair Epistasis
 *   6. Starfall Summit Endless Scaling-Rate Sweep (`1.0× → 1.8× → 3.0× → 6.0×`) & 3-Axis Contribution Decomposition
 *   7. Health Scorecard (0–100), Causal Triage Buckets, and Before-vs-After Movers Diff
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
import { createMaxedSave } from '../progress';
import { generateSpireEncounter } from '@/spire/data/encounters';
import { ALL_EVOLUTION_IDS, spireEncounterToLevel } from '@/spire/engine/bridge';
import { createSpireRun } from '@/spire/engine/runState';
import { benches, gearAt, play } from './lab';
import { PARTNER_WEAPON_IDS, type Tier } from './targets';
import {
  DEFAULT_CALIBRATED_HUMAN_BOT,
  runGauntlet,
  type GauntletEvolutionRow,
  type GauntletFighterRow,
  type GauntletReport,
  type GauntletWeaponRow,
} from './gauntlet';
import {
  ARCHETYPE_SHELLS,
  auditRedTeam,
  searchRunawayBelt,
  type RedTeamViolation,
} from './redTeam';

// ─── Mode Budgets ────────────────────────────────────────────────────────────

export type ComprehensiveMode = 'quick' | 'standard' | 'deep';

export interface ComprehensiveConfig {
  mode: ComprehensiveMode;
  weaponSoloRuns: number;
  weaponInBuildShells: number;
  weaponInBuildSeeds: number;
  weaponTrajectoryRuns: number;
  evoRuns3T: number;
  evoRuns5T: number;
  evoRunsExpert: number;
  gauntletSeedScale: number;
  redTeamRuns: number;
  comboHunterFighters: readonly CharacterName[];
  comboHunterEvals: number;
  epistasisPairLimit: number;
  epistasisRuns: number;
  endlessRuns: number;
}

export const COMPREHENSIVE_PRESETS: Readonly<Record<ComprehensiveMode, ComprehensiveConfig>> = {
  quick: {
    mode: 'quick',
    weaponSoloRuns: 5,
    weaponInBuildShells: 5,
    weaponInBuildSeeds: 3,
    weaponTrajectoryRuns: 4,
    evoRuns3T: 4,
    evoRuns5T: 4,
    evoRunsExpert: 3,
    gauntletSeedScale: 0.45,
    redTeamRuns: 4,
    comboHunterFighters: ['Bandit Raccoon', 'Emperor Penguin', 'Monkey', 'Sly Fox'],
    comboHunterEvals: 18,
    epistasisPairLimit: 50,
    epistasisRuns: 3,
    endlessRuns: 3,
  },
  standard: {
    mode: 'standard',
    weaponSoloRuns: 8,
    weaponInBuildShells: 8,
    weaponInBuildSeeds: 4,
    weaponTrajectoryRuns: 5,
    evoRuns3T: 6,
    evoRuns5T: 6,
    evoRunsExpert: 4,
    gauntletSeedScale: 0.7,
    redTeamRuns: 5,
    comboHunterFighters: ['Bandit Raccoon', 'Emperor Penguin', 'Monkey', 'Sly Fox', 'Plump Pig', 'Orange Tabby'],
    comboHunterEvals: 28,
    epistasisPairLimit: 85,
    epistasisRuns: 4,
    endlessRuns: 4,
  },
  deep: {
    mode: 'deep',
    weaponSoloRuns: 12,
    weaponInBuildShells: 12,
    weaponInBuildSeeds: 5,
    weaponTrajectoryRuns: 7,
    evoRuns3T: 10,
    evoRuns5T: 8,
    evoRunsExpert: 6,
    gauntletSeedScale: 1.0,
    redTeamRuns: 8,
    comboHunterFighters: FIGHTERS.map(f => f.name),
    comboHunterEvals: 40,
    epistasisPairLimit: 150,
    epistasisRuns: 5,
    endlessRuns: 6,
  },
};

// ─── Public Data Types ───────────────────────────────────────────────────────

export type EffortTier = 1 | 2 | 3;

export type EvoTriageBucket =
  | 'OK'
  | 'RUNAWAY_OP'
  | 'STRONG_OP'
  | 'UNTRIGGERABLE'
  | 'GENUINELY_WEAK'
  | 'NET_NEGATIVE_TRAP'
  | 'BOT_OR_5T_BLIND_ILLUSION';

export interface StaticAuditResult {
  counts: {
    weapons: number;
    evolutions: number;
    permanentEvos: number;
    oneShotEvos: number;
    fighters: number;
    evoCounterIntegrated: number;
    weaponsWithGrowth: number;
    weaponsWithCompoundingGrowth: number;
    weaponsWithSoftCap: number;
    evosWithFightMultMultiply: number;
    evosWithOnAscendMult: number;
    evosWithFlatStep0AscendMult: number;
    evosWithExplicitCap: number;
  };
  flatStep0AscendMultIds: string[];
  weaponsWithSoftCapIds: string[];
  conditionKindHistogram: [string, number][];
  effortTierByWeapon: Record<string, EffortTier>;
}

export interface ComprehensiveWeaponRow {
  id: string;
  name: string;
  role: WeaponRole;
  effortTier: EffortTier;
  partner: boolean;
  hasCompoundingGrowth: boolean;
  hasSoftCap: boolean;
  earlyLift: number;
  campaignLift: number;
  lateNovLift: number;
  lateAvgLift: number;
  lateExpLift: number;
  skillLeanExpOverNov: number;
  inBuildCampaign: number;
  inBuildLate: number;
  inBuildGeo: number;
  deadShareCampaign: number;
  deadShareLate: number;
  baseDamageShareLate: number;
  survivalLate: number;
  traj: {
    finalDmgRatio: number;
    finalMult: number;
    maxFinalMult: number;
    peakSetDmg: number;
    avgSets: number;
    avgGrowthStacks: number;
    liftAtSet: Record<number, number | null>;
    ramp8to25: number | null;
  };
  // Filled during merge with Gauntlet
  gauntletAvg?: number;
  gauntletHuman?: number;
  gauntletSpire?: number;
  gauntletHumanWinDelta?: number;
  gauntletHumanSurvDelta?: number;
  gauntletHumanVsAvg?: number;
  unifiedScore?: number;
}

export interface ComprehensiveEvoRow {
  id: string;
  name: string;
  weaponId: string;
  slotIndex: number;
  lifecycle: 'permanent' | 'one_shot' | 'timed';
  condKind: string;
  ascensionTargetStep: number | null;
  hasEvoCounterScaling: boolean;
  synPartner: string;
  needsParry: boolean;
  lift3TSolo: number;
  lift3TSyn: number;
  liftOracle: number;
  lift5TAvg: number;
  lift5TExp: number;
  igniteRate3TSyn: number;
  igniteRateOracle: number;
  igniteRate5TAvg: number;
  meanTrigs3TSyn: number;
  meanTrigsOracle: number;
  meanTrigs5TAvg: number;
  maxAscensionOracle: number;
  maxEvoCounterOracle: number;
  set1IgniteRate3TSyn: number;
  peakEvoMultOracle: number;
  peakEvoMult3TSyn: number;
  peakTotalMultOracle: number;
  authoredRuleCount: number;
  tagline: string;
  // Filled during merge with Gauntlet
  gauntletAvg?: number;
  gauntletHuman?: number;
  gauntletSpire?: number;
  gauntletHumanTrigs?: number;
  gauntletHumanWinDelta?: number;
  triage?: EvoTriageBucket;
}

export interface IntraWeaponSpreadRow {
  weaponId: string;
  weaponName: string;
  spread3TSyn: number;
  spreadOracle: number;
  bestId: string;
  bestName: string;
  bestLift3T: number;
  worstId: string;
  worstName: string;
  worstLift3T: number;
}

export interface SpireA18ShellRow {
  shellId: string;
  fighter: CharacterName;
  winRateA18: number;
  koWinRateA18: number;
  timerWinRateA18: number;
  avgSetsA18: number;
  minSetsA18: number;
  avgDmgA18: number;
  avgFightMultA18: number;
  maxFightMultA18: number;
  avgEvoCounterA18: number;
}

export interface RunawaySearchRow {
  fighter: CharacterName;
  levelId: string;
  charms: readonly string[];
  equippedEvolutions: Readonly<Record<string, string>>;
  initialAvgSets: number;
  finalAvgSets: number;
  finalMinSets: number;
  finalWinRate: number;
  finalDpm: number;
  isBlowout: boolean;
  avgSet1Evos: number;
  avgSet2Evos: number;
  baseDamageShare: number;
}

export interface EpistasisPairRow {
  a: string;
  b: string;
  evoA: string;
  evoB: string;
  overlap: number;
  liftA: number;
  liftB: number;
  liftPair: number;
  epistasis: number;
  pairMaxMult: number;
  pairMaxEvoCounter: number;
}

export interface RedTeamComprehensiveResult {
  passed: boolean;
  violationCount: number;
  violationsByRule: Record<string, number>;
  nonBaseShareViolations: RedTeamViolation[];
  spireA18Shells: SpireA18ShellRow[];
  runawaySearches: RunawaySearchRow[];
  topEpistasisPairs: EpistasisPairRow[];
  topRawPairs: EpistasisPairRow[];
  bottomEpistasisPairs: EpistasisPairRow[];
}

export interface EndlessRatePoint {
  rate: number;
  avgDmg: number;
  maxDmg: number;
  avgFightMult: number;
  maxFightMult: number;
  avgEvoCounter: number;
  clippedCap: boolean;
}

export interface EndlessShellRow {
  label: string;
  fighter: CharacterName;
  charms: readonly string[];
  points: EndlessRatePoint[];
}

export interface AxisDecompRow {
  shellId: string;
  fighter: CharacterName;
  bareDmg: number;
  wepsDmg: number;
  evosDmg: number;
  wepsLift: number;
  evosLift: number;
  totalLift: number;
  evosAvgMult: number;
  evosAvgCounter: number;
}

export interface EndlessAndAxisResult {
  endlessShells: EndlessShellRow[];
  axisDecomp: AxisDecompRow[];
  rate1SpreadMaxOverMin: number;
  rate1CapClipCount: number;
  rate3CapClipCount: number;
}

export interface ComprehensiveHealthScore {
  total: number; // 0..100
  components: {
    zeroCapHygiene: number; // 0..10
    effortTierOrder: number; // 0..15
    evoTriggerability: number; // 0..20
    evoParityAndNoRunaways: number; // 0..20
    endlessAndRedTeamStability: number; // 0..20
    fighterParity: number; // 0..15
  };
  metrics: {
    weaponsWithSoftCap: number;
    tier1MeanGauntletHuman: number;
    tier2MeanGauntletHuman: number;
    tier3MeanGauntletHuman: number;
    effortTierMonotonic: boolean;
    weaponEarlyMax: number;
    weakWeaponsCount: number;
    untriggerableEvosCount: number;
    genuinelyWeakEvosCount: number;
    runawayEvosCount: number;
    botBlindIllusionEvosCount: number;
    weaponsWithHighIntraSpread: number; // spread > 2.5x
    maxIntraEvoSpread: number;
    permMean3TSyn: number;
    oneShotMean3TSyn: number;
    oneShotDeadCount: number;
    fighterHumanSpread: number;
    fighterSpireSpread: number;
    endlessRate1Spread: number;
    endlessRate1CapClips: number;
    redTeamHardViolations: number;
  };
}

export interface ComprehensiveBalanceReport {
  schemaVersion: 1;
  appVersion: string;
  generatedAt: string;
  mode: ComprehensiveMode;
  durationSec: number;
  staticAudit: StaticAuditResult;
  weapons: ComprehensiveWeaponRow[];
  evolutions: ComprehensiveEvoRow[];
  intraWeaponSpreads: IntraWeaponSpreadRow[];
  fighters: GauntletFighterRow[];
  gauntletMovers: GauntletReport['movers'];
  redTeam: RedTeamComprehensiveResult;
  endlessAndAxis: EndlessAndAxisResult;
  health: ComprehensiveHealthScore;
  posthogAlerts?: { mode: string; kind: string; category?: string; itemId?: string; detail?: string }[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round3 = (x: number): number => Math.round(x * 1000) / 1000;
const geoRatio = (a: readonly number[], b: readonly number[]): number => {
  const n = Math.min(a.length, b.length);
  if (!n) return 1;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.log(Math.max(1, a[i]) / Math.max(1, b[i]));
  return Math.exp(sum / n);
};

const PARTNER_ANCHOR = 'blast-powder';

const TIER1_UTILITY_GROWTH = new Set([
  'chrono-shard',
  'crystal-orb',
  'life-vessel',
  'wild-card',
  'growth-seed',
]);

const TIER3_HIGH_RISK_WEAPONS = new Set([
  'decoy',
  'long-fuse',
  'cursed-idol',
  'thorn-bush',
  'hot-potato',
  'tightrope',
  'glass-sword',
  'devils-bargain',
  'collectors-album',
  'ice-block',
  'rust',
  'greedy-chest',
  'chain-gang',
  'fog-lantern',
]);

export const weaponEffortTier = (id: string): EffortTier => {
  if (TIER3_HIGH_RISK_WEAPONS.has(id)) return 3;
  const g = WEAPON_GROWTH[id] ?? [];
  if (g.some(t => (t.compoundingMult ?? 1) > 1) || id === 'rally-horn') return 2;
  if (TIER1_UTILITY_GROWTH.has(id) || id in NO_GROWTH) return 1;
  return 1;
};

const ENABLER_FOR_TAG: Partial<Record<SynergyAttrId, string>> = {
  burn: 'flint-spark',
  destruction: 'blast-powder',
  echoes: 'echo-stone',
  links: 'connector',
  marks: 'pinata',
  sticky: 'tar-pit',
  holo: 'wild-card',
  board_power: 'mirror-shard',
  field_size: 'field-stone',
  prism: 'rainbow-charm',
  coins: 'fortunes-favor',
  hints: 'crystal-orb',
  vitality: 'mending-charm',
  max_hearts: 'life-vessel',
  shields: 'life-link',
  time: 'time-drop',
  streaks: 'war-drum',
  parries: 'glass-sword',
  hazards: 'thorn-bush',
  shading: 'field-stone',
  board_wipe: 'pinata',
  evolutions: 'catalyst-prism',
  color_orange: 'flint-spark',
  color_blue: 'ice-block',
  color_pink: 'echo-stone',
  shape_circle: 'growth-seed',
  shape_triangle: 'thorn-bush',
  shape_bolt: 'rally-horn',
  number_diff: 'blast-powder',
};

const pickSynergyPartner = (weaponId: string, tags: readonly SynergyAttrId[]): string => {
  for (const tag of tags) {
    const p = ENABLER_FOR_TAG[tag];
    if (p && p !== weaponId) return p;
  }
  return weaponId === 'blast-powder' ? 'echo-stone' : 'blast-powder';
};

/** Fast, high-focus bot used to separate bot-blind illusions from truly dead/untriggerable rules. */
export const EVO_ORACLE_BOT: BotProfile = {
  name: 'expert',
  secondsPerAttribute: 0.55,
  baseReactionSec: 0.35,
  mistakeRate: 0.01,
  huntsRainbows: true,
  hintEagerness: 0.45,
  nearMissRate: 0.8,
  boldness: 0.5,
  perfectParryWaitChance: 0.75,
  searchCare: 0.99,
  parryFocus: 0.99,
};

// ─── Suite 1: Static Audit ───────────────────────────────────────────────────

const effectHasFightMultMultiply = (eff: Effect): boolean => {
  if (eff.do === 'addFightMult' && (eff.mode ?? 'multiply') === 'multiply') return true;
  if ('thenEffects' in eff && Array.isArray(eff.thenEffects)) {
    return eff.thenEffects.some(effectHasFightMultMultiply);
  }
  return false;
};

const effectHasExplicitCap = (eff: Effect): boolean => {
  if (eff.do === 'addFightMult' && eff.cap !== undefined) return true;
  if ('thenEffects' in eff && Array.isArray(eff.thenEffects)) {
    return eff.thenEffects.some(effectHasExplicitCap);
  }
  return false;
};

const ruleListHasFightMult = (rules: readonly Rule[] | undefined): boolean =>
  Boolean(rules?.some(r => r.effects.some(effectHasFightMultMultiply)));

export const runStaticAudit = (): StaticAuditResult => {
  const effortTierByWeapon: Record<string, EffortTier> = {};
  const weaponsWithSoftCapIds: string[] = [];
  let weaponsWithGrowth = 0;
  let weaponsWithCompoundingGrowth = 0;

  for (const id of ALL_ARMORY_WEAPON_IDS) {
    effortTierByWeapon[id] = weaponEffortTier(id);
    const g = WEAPON_GROWTH[id] ?? [];
    if (g.length > 0) weaponsWithGrowth += 1;
    if (g.some(t => (t.compoundingMult ?? 1) > 1)) weaponsWithCompoundingGrowth += 1;
    if (g.some(t => t.softCap !== undefined)) weaponsWithSoftCapIds.push(id);
  }

  let permanentEvos = 0;
  let oneShotEvos = 0;
  let evosWithFightMultMultiply = 0;
  let evosWithOnAscendMult = 0;
  let evosWithExplicitCap = 0;
  const flatStep0AscendMultIds: string[] = [];
  const condCounts: Record<string, number> = {};

  for (const evo of WEAPON_EVOLUTIONS) {
    const life = evo.lifecycle ?? (evo.oneShot ? 'one_shot' : 'permanent');
    if (life === 'one_shot') oneShotEvos += 1;
    else permanentEvos += 1;
    condCounts[evo.condition.kind] = (condCounts[evo.condition.kind] ?? 0) + 1;

    const hasRuleMult = ruleListHasFightMult(evo.source.rules);
    const hasOpenMult = Boolean(evo.openingEffects?.some(effectHasFightMultMultiply));
    const hasAscMult = Boolean(evo.onAscend?.some(effectHasFightMultMultiply));
    if (hasRuleMult || hasOpenMult) evosWithFightMultMultiply += 1;
    if (hasAscMult) {
      evosWithOnAscendMult += 1;
      if (life === 'permanent' && (evo.ascensionTargetStep ?? 1) === 0) {
        flatStep0AscendMultIds.push(evo.id);
      }
    }
    const hasCap =
      evo.evoScaling?.cap !== undefined ||
      Boolean(evo.source.rules?.some(r => r.effects.some(effectHasExplicitCap))) ||
      Boolean(evo.onAscend?.some(effectHasExplicitCap));
    if (hasCap) evosWithExplicitCap += 1;
  }

  return {
    counts: {
      weapons: ALL_ARMORY_WEAPON_IDS.length,
      evolutions: WEAPON_EVOLUTIONS.length,
      permanentEvos,
      oneShotEvos,
      fighters: FIGHTERS.length,
      evoCounterIntegrated: Object.keys(EVO_COUNTER_PASS).length,
      weaponsWithGrowth,
      weaponsWithCompoundingGrowth,
      weaponsWithSoftCap: weaponsWithSoftCapIds.length,
      evosWithFightMultMultiply,
      evosWithOnAscendMult,
      evosWithFlatStep0AscendMult: flatStep0AscendMultIds.length,
      evosWithExplicitCap,
    },
    flatStep0AscendMultIds,
    weaponsWithSoftCapIds,
    conditionKindHistogram: Object.entries(condCounts).sort((a, b) => b[1] - a[1]),
    effortTierByWeapon,
  };
};

// ─── Suite 2: 60-Weapon Multi-Horizon & Trajectory Bench ─────────────────────

const CHECKPOINTS = [3, 8, 15, 25, 40] as const;

export const runWeaponsSuite = (cfg: ComprehensiveConfig): ComprehensiveWeaponRow[] => {
  const b = benches();
  const runsSolo = cfg.weaponSoloRuns;

  const baseEarly = play(b.early, [], 'average', runsSolo);
  const baseCampaign = play(b.campaign, [], 'average', runsSolo);
  const baseLate: Record<Tier, ReturnType<typeof play>> = {
    novice: play(b.late, [], 'novice', runsSolo),
    average: play(b.late, [], 'average', runsSolo),
    expert: play(b.late, [], 'expert', runsSolo),
  };
  const anchorEarly = play(b.early, [PARTNER_ANCHOR], 'average', runsSolo);
  const anchorCampaign = play(b.campaign, [PARTNER_ANCHOR], 'average', runsSolo);
  const anchorLate: Record<Tier, ReturnType<typeof play>> = {
    novice: play(b.late, [PARTNER_ANCHOR], 'novice', runsSolo),
    average: play(b.late, [PARTNER_ANCHOR], 'average', runsSolo),
    expert: play(b.late, [PARTNER_ANCHOR], 'expert', runsSolo),
  };

  const ref44 = getLevel('4-4');
  const trajLevel: LevelDef = {
    ...ref44,
    foes: [{ name: 'Trajectory Dummy', icon: ref44.foes[0].icon, hp: 1e8, parry: null }],
    rules: {
      ...ref44.rules,
      attributes: ['shape', 'color', 'number'],
      boardSize: 15,
      shadingSurge: true,
      hazards: undefined,
      moves: undefined,
      timer: 240,
      hearts: 5,
    },
    challenge: { kind: 'noMistakes' },
  };
  const trajBaseSave: AdventureSave = {
    ...createMaxedSave(),
    ...gearAt(MAX_WEAPON_LEVEL, true, 6),
    charms: [],
    unlockedWeaponEvolutions: [],
    equippedEvolutions: {},
  };

  const measureTrajectory = (charms: readonly string[]) => {
    const cpDmg: Record<number, number[]> = { 3: [], 8: [], 15: [], 25: [], 40: [] };
    const finalMults: number[] = [];
    const peakSetDmgs: number[] = [];
    const totalSets: number[] = [];
    const growthStackCounts: number[] = [];
    const finalDmgs: number[] = [];

    for (let i = 0; i < cfg.weaponTrajectoryRuns; i++) {
      const seed = 5000 + i * 7919;
      const { state } = simulateRun(trajLevel, { ...trajBaseSave, charms: [...charms] }, BOTS.average, seed, undefined, {
        skipPicks: true,
      });
      finalDmgs.push(state.totalDamage);
      finalMults.push(totalCompoundingFightMult(state));
      totalSets.push(state.matches);
      const wId = charms[charms.length - 1];
      growthStackCounts.push(wId ? growthStacks(state.growth ?? {}, wId) : 0);

      let setIdx = 0;
      let cumDmg = 0;
      let peakSet = 0;
      const recorded = new Set<number>();
      for (const entry of state.log) {
        if (entry.kind === 'set') {
          setIdx += 1;
          cumDmg += entry.setDamage;
          if (entry.setDamage > peakSet) peakSet = entry.setDamage;
          for (const cp of CHECKPOINTS) {
            if (setIdx === cp && !recorded.has(cp)) {
              cpDmg[cp].push(cumDmg);
              recorded.add(cp);
            }
          }
        }
      }
      peakSetDmgs.push(peakSet);
    }
    return {
      finalDmg: mean(finalDmgs),
      finalMult: round3(mean(finalMults)),
      maxFinalMult: round3(Math.max(1, ...finalMults)),
      peakSetDmg: Math.round(mean(peakSetDmgs)),
      avgSets: round3(mean(totalSets)),
      avgGrowthStacks: round3(mean(growthStackCounts)),
      cpDmg: Object.fromEntries(CHECKPOINTS.map(cp => [cp, cpDmg[cp].length ? Math.round(mean(cpDmg[cp])) : null])),
    };
  };

  const baseTraj = measureTrajectory([]);
  const anchorTraj = measureTrajectory([PARTNER_ANCHOR]);

  // Deterministic 4-weapon shells for restricted-play In-Build tests
  const rngShell = createRng(20261212);
  const shells: string[][] = [];
  const nonPartnerPool = ALL_ARMORY_WEAPON_IDS.filter(id => !PARTNER_WEAPON_IDS.has(id));
  for (let s = 0; s < cfg.weaponInBuildShells; s++) {
    const picked: string[] = [];
    while (picked.length < 4) {
      const candidate = nonPartnerPool[Math.floor(rngShell.next() * nonPartnerPool.length)];
      if (!picked.includes(candidate)) picked.push(candidate);
    }
    shells.push(picked);
  }
  const shellBaseCamp = shells.map(sh => play(b.campaign, sh, 'average', cfg.weaponInBuildSeeds));
  const shellBaseLate = shells.map(sh => play(b.late, sh, 'average', cfg.weaponInBuildSeeds));

  const rows: ComprehensiveWeaponRow[] = [];
  for (const id of ALL_ARMORY_WEAPON_IDS) {
    const w = getArmoryWeapon(id)!;
    const partner = PARTNER_WEAPON_IDS.has(id);
    const soloCharms = partner ? [PARTNER_ANCHOR, id] : [id];

    const sEarly = play(b.early, soloCharms, 'average', runsSolo);
    const sCamp = play(b.campaign, soloCharms, 'average', runsSolo);
    const sLateNov = play(b.late, soloCharms, 'novice', runsSolo);
    const sLateAvg = play(b.late, soloCharms, 'average', runsSolo);
    const sLateExp = play(b.late, soloCharms, 'expert', runsSolo);

    const refEarly = partner ? anchorEarly : baseEarly;
    const refCamp = partner ? anchorCampaign : baseCampaign;
    const refLate = partner ? anchorLate : baseLate;

    const earlyLift = round3(geoRatio(sEarly.damage, refEarly.damage));
    const campaignLift = round3(geoRatio(sCamp.damage, refCamp.damage));
    const lateNovLift = round3(geoRatio(sLateNov.damage, refLate.novice.damage));
    const lateAvgLift = round3(geoRatio(sLateAvg.damage, refLate.average.damage));
    const lateExpLift = round3(geoRatio(sLateExp.damage, refLate.expert.damage));

    const deadShareCampaign = round3(
      sCamp.damage.filter((d, i) => d === refCamp.damage[i] && sCamp.events[i] === refCamp.events[i]).length / runsSolo
    );
    const deadShareLate = round3(
      sLateAvg.damage.filter((d, i) => d === refLate.average.damage[i] && sLateAvg.events[i] === refLate.average.events[i]).length / runsSolo
    );

    const ibCampRatios: number[] = [];
    const ibLateRatios: number[] = [];
    for (let si = 0; si < shells.length; si++) {
      const sh = shells[si];
      if (sh.includes(id)) continue;
      const belt = fixUnderstudyOrder([...sh, id]);
      const withCamp = play(b.campaign, belt, 'average', cfg.weaponInBuildSeeds);
      const withLate = play(b.late, belt, 'average', cfg.weaponInBuildSeeds);
      ibCampRatios.push(geoRatio(withCamp.damage, shellBaseCamp[si].damage));
      ibLateRatios.push(geoRatio(withLate.damage, shellBaseLate[si].damage));
    }
    const inBuildCampaign = round3(Math.exp(mean(ibCampRatios.map(r => Math.log(Math.max(0.05, r))))));
    const inBuildLate = round3(Math.exp(mean(ibLateRatios.map(r => Math.log(Math.max(0.05, r))))));

    const traj = measureTrajectory(soloCharms);
    const refTraj = partner ? anchorTraj : baseTraj;
    const liftAtSet: Record<number, number | null> = {};
    for (const cp of CHECKPOINTS) {
      const num = traj.cpDmg[cp];
      const den = refTraj.cpDmg[cp];
      liftAtSet[cp] = num && den ? round3(num / den) : null;
    }
    const ramp8to25 = liftAtSet[25] && liftAtSet[8] ? round3(liftAtSet[25]! / liftAtSet[8]!) : null;
    const gTracks = WEAPON_GROWTH[id] ?? [];

    rows.push({
      id,
      name: w.name,
      role: weaponRole(id),
      effortTier: weaponEffortTier(id),
      partner,
      hasCompoundingGrowth: gTracks.some(t => (t.compoundingMult ?? 1) > 1),
      hasSoftCap: gTracks.some(t => t.softCap !== undefined),
      earlyLift,
      campaignLift,
      lateNovLift,
      lateAvgLift,
      lateExpLift,
      skillLeanExpOverNov: round3(lateExpLift / Math.max(0.1, lateNovLift)),
      inBuildCampaign,
      inBuildLate,
      inBuildGeo: round3(Math.sqrt(inBuildCampaign * inBuildLate)),
      deadShareCampaign,
      deadShareLate,
      baseDamageShareLate: round3(sLateAvg.baseDamageShare),
      survivalLate: round3(sLateAvg.survival),
      traj: {
        finalDmgRatio: round3(traj.finalDmg / Math.max(1, refTraj.finalDmg)),
        finalMult: traj.finalMult,
        maxFinalMult: traj.maxFinalMult,
        peakSetDmg: traj.peakSetDmg,
        avgSets: traj.avgSets,
        avgGrowthStacks: traj.avgGrowthStacks,
        liftAtSet,
        ramp8to25,
      },
    });
  }

  return rows;
};

// ─── Suite 3: 180-Evolution Multi-Board & Oracle Suite (Shardable) ───────────

interface EvoBatchOut {
  damages: number[];
  ignitedFights: number;
  trigs: number[];
  maxAsc: number[];
  maxEvoCounter: number[];
  set1Ignites: number;
  peakMults: number[];
  evoMultVal: number[];
}

export const runEvolutionsSuite = (
  cfg: ComprehensiveConfig,
  opts?: { shard?: number; shards?: number; evolutionIds?: readonly string[] }
): ComprehensiveEvoRow[] => {
  const shard = opts?.shard ?? 0;
  const shards = opts?.shards ?? 1;
  const filterSet = opts?.evolutionIds ? new Set(opts.evolutionIds) : null;

  const ref44 = getLevel('4-4');
  const level3TSurge: LevelDef = {
    ...ref44,
    foes: [{ name: 'Evo 3T Surge Dummy', icon: ref44.foes[0].icon, hp: 1e8, parry: null }],
    rules: {
      ...ref44.rules,
      attributes: ['shape', 'color', 'number'],
      boardSize: 15,
      shadingSurge: true,
      hazards: undefined,
      moves: undefined,
      timer: 150,
      hearts: 5,
    },
    challenge: { kind: 'noMistakes' },
  };
  const level5TLate: LevelDef = {
    ...ref44,
    foes: [{ name: 'Evo 5T Late Dummy', icon: ref44.foes[0].icon, hp: 1e8, parry: null }],
    rules: {
      ...ref44.rules,
      attributes: ['shape', 'color', 'number', 'shading', 'background'],
      boardSize: 18,
      shadingSurge: false,
      hazards: undefined,
      moves: undefined,
      timer: 180,
      hearts: 5,
    },
    challenge: { kind: 'noMistakes' },
  };
  const ref29 = getLevel('2-9P');
  const level3TParry: LevelDef = {
    ...ref29,
    foes: [{ ...ref29.foes[0], name: 'Parry Training Foe', hp: 1e7 }],
    rules: {
      ...ref29.rules,
      attributes: ['shape', 'color', 'number'],
      boardSize: 15,
      shadingSurge: true,
      timer: 150,
      hearts: 6,
    },
  };

  const baseSave3T: AdventureSave = {
    ...createMaxedSave(),
    ...gearAt(3, true, 6),
    charms: [],
    unlockedWeaponEvolutions: [],
    equippedEvolutions: {},
  };
  const baseSave5T: AdventureSave = {
    ...createMaxedSave(),
    ...gearAt(MAX_WEAPON_LEVEL, true, 6),
    charms: [],
    unlockedWeaponEvolutions: [],
    equippedEvolutions: {},
  };

  const runBatch = (
    level: LevelDef,
    baseSave: AdventureSave,
    charms: readonly string[],
    evoId: string | null,
    weaponId: string,
    bot: BotProfile,
    runs: number,
    seedOffset: number
  ): EvoBatchOut => {
    const save: AdventureSave = {
      ...baseSave,
      charms: [...charms],
      unlockedWeaponEvolutions: evoId ? [evoId] : [],
      equippedEvolutions: evoId ? { [weaponId]: evoId } : {},
    };
    const out: EvoBatchOut = {
      damages: [],
      ignitedFights: 0,
      trigs: [],
      maxAsc: [],
      maxEvoCounter: [],
      set1Ignites: 0,
      peakMults: [],
      evoMultVal: [],
    };
    for (let i = 0; i < runs; i++) {
      const seed = seedOffset + i * 7919;
      const { state } = simulateRun(level, save, bot, seed, undefined, { skipPicks: true });
      out.damages.push(state.totalDamage);
      const tCount = state.fightMetrics?.weaponEvos?.[weaponId] ?? 0;
      out.trigs.push(tCount);
      if (tCount > 0) out.ignitedFights += 1;
      const tracker = state.weaponEvolutions.find(t => t.weaponId === weaponId);
      out.maxAsc.push(tracker?.ascensionTier ?? 0);
      out.maxEvoCounter.push(state.evoCounter ?? 0);
      out.peakMults.push(totalCompoundingFightMult(state));

      let evoBucketProd = 1;
      if (evoId && state.fightScaling?.fightMults) {
        for (const b of Object.values(state.fightScaling.fightMults)) {
          if (b.sourceRef === `evo:${evoId}` || b.causedByEvoId === evoId || b.key.includes(evoId)) {
            evoBucketProd *= b.value;
          }
        }
      }
      out.evoMultVal.push(evoBucketProd);

      let setCount = 0;
      let firstSet = -1;
      for (const e of state.log) {
        if (e.kind === 'set') setCount += 1;
        if (firstSet < 0 && e.lines.some(l => l.text?.toLowerCase().includes('evolv'))) {
          firstSet = setCount;
        }
      }
      if (firstSet >= 0 && firstSet <= 1) out.set1Ignites += 1;
    }
    return out;
  };

  const offCache = new Map<string, EvoBatchOut>();
  const getOff = (
    key: string,
    level: LevelDef,
    baseSave: AdventureSave,
    charms: readonly string[],
    weaponId: string,
    bot: BotProfile,
    runs: number,
    seedOffset: number
  ) => {
    const fullKey = `${key}:${charms.join(',')}`;
    let hit = offCache.get(fullKey);
    if (!hit) {
      hit = runBatch(level, baseSave, charms, null, weaponId, bot, runs, seedOffset);
      offCache.set(fullKey, hit);
    }
    return hit;
  };

  const targetEvos: WeaponEvolutionDef[] = WEAPON_EVOLUTIONS.filter((evo, idx) => {
    if (filterSet && !filterSet.has(evo.id)) return false;
    return idx % shards === shard;
  });

  const rows: ComprehensiveEvoRow[] = [];
  for (const evo of targetEvos) {
    const wid = evo.weaponId;
    const partnerOnly = PARTNER_WEAPON_IDS.has(wid);
    const soloCharms = partnerOnly ? [PARTNER_ANCHOR, wid] : [wid];
    const synPartner = pickSynergyPartner(wid, evo.synergyTags);
    const synCharms = fixUnderstudyOrder(partnerOnly ? [synPartner, wid] : [wid, synPartner]);

    const needsParry =
      evo.condition.kind === 'parry_feat' ||
      evo.synergyTags.includes('parries') ||
      evo.synergyTags.includes('vitality') ||
      evo.synergyTags.includes('shields');
    const primaryLevel = needsParry ? level3TParry : level3TSurge;
    const primaryKey = needsParry ? '3Tp' : '3T';

    const off3TSolo = getOff(`${primaryKey}-solo`, primaryLevel, baseSave3T, soloCharms, wid, BOTS.average, cfg.evoRuns3T, 2000);
    const on3TSolo = runBatch(primaryLevel, baseSave3T, soloCharms, evo.id, wid, BOTS.average, cfg.evoRuns3T, 2000);

    const off3TSyn = getOff(`${primaryKey}-syn`, primaryLevel, baseSave3T, synCharms, wid, BOTS.average, cfg.evoRuns3T, 3000);
    const on3TSyn = runBatch(primaryLevel, baseSave3T, synCharms, evo.id, wid, BOTS.average, cfg.evoRuns3T, 3000);

    const offOracle = getOff(`${primaryKey}-orc`, primaryLevel, baseSave3T, synCharms, wid, EVO_ORACLE_BOT, cfg.evoRuns3T, 4000);
    const onOracle = runBatch(primaryLevel, baseSave3T, synCharms, evo.id, wid, EVO_ORACLE_BOT, cfg.evoRuns3T, 4000);

    const off5TAvg = getOff('5T-avg', level5TLate, baseSave5T, soloCharms, wid, BOTS.average, cfg.evoRuns5T, 5000);
    const on5TAvg = runBatch(level5TLate, baseSave5T, soloCharms, evo.id, wid, BOTS.average, cfg.evoRuns5T, 5000);

    const off5TExp = getOff('5T-exp', level5TLate, baseSave5T, soloCharms, wid, BOTS.expert, cfg.evoRunsExpert, 6000);
    const on5TExp = runBatch(level5TLate, baseSave5T, soloCharms, evo.id, wid, BOTS.expert, cfg.evoRunsExpert, 6000);

    rows.push({
      id: evo.id,
      name: evo.name,
      weaponId: wid,
      slotIndex: evo.slotIndex,
      lifecycle: evo.lifecycle ?? (evo.oneShot ? 'one_shot' : 'permanent'),
      condKind: evo.condition.kind,
      ascensionTargetStep: evo.ascensionTargetStep ?? null,
      hasEvoCounterScaling: evo.id in EVO_COUNTER_PASS,
      synPartner,
      needsParry,
      lift3TSolo: round3(geoRatio(on3TSolo.damages, off3TSolo.damages)),
      lift3TSyn: round3(geoRatio(on3TSyn.damages, off3TSyn.damages)),
      liftOracle: round3(geoRatio(onOracle.damages, offOracle.damages)),
      lift5TAvg: round3(geoRatio(on5TAvg.damages, off5TAvg.damages)),
      lift5TExp: round3(geoRatio(on5TExp.damages, off5TExp.damages)),
      igniteRate3TSyn: round3(on3TSyn.ignitedFights / cfg.evoRuns3T),
      igniteRateOracle: round3(onOracle.ignitedFights / cfg.evoRuns3T),
      igniteRate5TAvg: round3(on5TAvg.ignitedFights / cfg.evoRuns5T),
      meanTrigs3TSyn: round3(mean(on3TSyn.trigs)),
      meanTrigsOracle: round3(mean(onOracle.trigs)),
      meanTrigs5TAvg: round3(mean(on5TAvg.trigs)),
      maxAscensionOracle: Math.max(0, ...onOracle.maxAsc),
      maxEvoCounterOracle: Math.max(0, ...onOracle.maxEvoCounter),
      set1IgniteRate3TSyn: round3(on3TSyn.set1Ignites / cfg.evoRuns3T),
      peakEvoMultOracle: round3(Math.max(1, ...onOracle.evoMultVal)),
      peakEvoMult3TSyn: round3(Math.max(1, ...on3TSyn.evoMultVal)),
      peakTotalMultOracle: round3(Math.max(1, ...onOracle.peakMults)),
      authoredRuleCount: evo.source.rules?.length ?? 0,
      tagline: evo.tagline,
    });
  }

  return rows;
};

// ─── Suite 4: Fresh 6-Tier Gauntlet (All 60 Weapons, 180 Evos, 15 Fighters) ──

export const runGauntletSuite = (
  cfg: ComprehensiveConfig,
  humanBot: BotProfile = DEFAULT_CALIBRATED_HUMAN_BOT,
  onProgress?: (msg: string) => void
): GauntletReport =>
  runGauntlet({
    humanBot,
    seedScale: cfg.gauntletSeedScale,
    fighterNames: FIGHTERS.map(f => f.name),
    onProgress,
  });

// ─── Suite 5: Red-Team, 3 Overlords, Summit A18, Combo Hunter & Epistasis ───

export const runRedTeamSuite = (cfg: ComprehensiveConfig): RedTeamComprehensiveResult => {
  const auditReport = auditRedTeam({
    shells: ARCHETYPE_SHELLS,
    levels: ['2-9P', '2-10', '3-10', '4-11', '5-5', '5-5B', '5-5C'],
    cauldronWager: 2,
    runs: cfg.redTeamRuns,
    bot: BOTS.average,
  });

  const violationsByRule: Record<string, number> = {};
  for (const v of auditReport.violations) {
    violationsByRule[v.rule] = (violationsByRule[v.rule] ?? 0) + 1;
  }

  // Summit Act 3 Boss A18 across all 15 archetype shells with explicit KO vs timer-survival separation
  const encA3A18 = generateSpireEncounter({
    act: 3,
    row: 7,
    kind: 'boss',
    ascension: 18,
    rng: createRng(1001),
    id: 'comp-a3-a18',
  });
  const spireRunA18 = createSpireRun('Orange Tabby', 18, 1001);
  const levelA3A18 = spireEncounterToLevel({ ...spireRunA18, act: 3, floor: 21 }, encA3A18);

  const spireA18Shells: SpireA18ShellRow[] = [];
  for (const sh of ARCHETYPE_SHELLS) {
    const save: AdventureSave = {
      ...createMaxedSave(),
      ...gearAt(MAX_WEAPON_LEVEL, true, 6),
      selectedFighter: sh.fighter,
      charms: [...sh.charms],
      unlockedWeaponEvolutions: [...ALL_EVOLUTION_IDS],
      equippedEvolutions: { ...sh.equippedEvolutions },
    };
    let wins = 0;
    let koWins = 0;
    let timerWins = 0;
    const sets: number[] = [];
    const dmgs: number[] = [];
    const mults: number[] = [];
    const evos: number[] = [];
    const runsA18 = Math.max(4, cfg.redTeamRuns);
    for (let i = 0; i < runsA18; i++) {
      const { state } = simulateRun(levelA3A18, save, BOTS.average, 4000 + i * 7919, undefined, { skipPicks: true });
      if (state.status === 'won') {
        wins += 1;
        if (state.endReason === 'defeated' || state.foeHp <= 0) koWins += 1;
        else timerWins += 1;
      }
      sets.push(state.matches);
      dmgs.push(state.totalDamage);
      mults.push(totalCompoundingFightMult(state));
      evos.push(state.evoCounter ?? 0);
    }
    spireA18Shells.push({
      shellId: sh.id,
      fighter: sh.fighter,
      winRateA18: round3(wins / runsA18),
      koWinRateA18: round3(koWins / runsA18),
      timerWinRateA18: round3(timerWins / runsA18),
      avgSetsA18: round3(mean(sets)),
      minSetsA18: Math.min(...sets),
      avgDmgA18: Math.round(mean(dmgs)),
      avgFightMultA18: round3(mean(mults)),
      maxFightMultA18: round3(Math.max(1, ...mults)),
      avgEvoCounterA18: round3(mean(evos)),
    });
  }

  // Automated runaway belt search across configured fighters on 5-5 Starfall Wager +2
  const runawaySearches: RunawaySearchRow[] = [];
  for (const fighter of cfg.comboHunterFighters) {
    const res = searchRunawayBelt(fighter, '5-5', {
      cauldronWager: 2,
      beltSize: 4,
      runsPerCandidate: 3,
      finalRuns: Math.max(4, cfg.redTeamRuns),
      maxEvaluations: cfg.comboHunterEvals,
      seed: 2026 + fighter.length * 131,
      bot: BOTS.average,
    });
    runawaySearches.push({
      fighter,
      levelId: '5-5',
      charms: res.shell.charms,
      equippedEvolutions: res.shell.equippedEvolutions,
      initialAvgSets: round3(res.initialMetrics.avgSets),
      finalAvgSets: round3(res.metrics.avgSets),
      finalMinSets: res.metrics.minSets,
      finalWinRate: round3(res.metrics.winRate),
      finalDpm: Math.round(res.metrics.dpm),
      isBlowout: res.metrics.isBlowout,
      avgSet1Evos: round3(res.metrics.avgSet1Evos),
      avgSet2Evos: round3(res.metrics.avgSet2Evos),
      baseDamageShare: round3(res.metrics.meanBaseDamageShare),
    });
  }

  // High-overlap Synergy Pair Epistasis Matrix (with Evolutions ON)
  const ref44 = getLevel('4-4');
  const epLevel: LevelDef = {
    ...ref44,
    foes: [{ name: 'Epistasis Dummy', icon: ref44.foes[0].icon, hp: 1e10, parry: null }],
    rules: {
      ...ref44.rules,
      attributes: ['shape', 'color', 'number'],
      boardSize: 15,
      shadingSurge: true,
      timer: 150,
      hearts: 5,
    },
  };
  const epBaseSave: AdventureSave = {
    ...createMaxedSave(),
    ...gearAt(4, true, 6),
    charms: [],
    unlockedWeaponEvolutions: [...ALL_EVOLUTION_IDS],
    equippedEvolutions: {},
  };

  const evalBelt = (charms: readonly string[], evos: Record<string, string>) => {
    const save: AdventureSave = { ...epBaseSave, charms: [...charms], equippedEvolutions: evos };
    const dmgs: number[] = [];
    const mults: number[] = [];
    const counters: number[] = [];
    for (let i = 0; i < cfg.epistasisRuns; i++) {
      const { state } = simulateRun(epLevel, save, BOTS.average, 8000 + i * 7919, undefined, { skipPicks: true });
      dmgs.push(state.totalDamage);
      mults.push(totalCompoundingFightMult(state));
      counters.push(state.evoCounter ?? 0);
    }
    return { dmg: mean(dmgs), maxMult: Math.max(1, ...mults), maxEvo: Math.max(0, ...counters) };
  };

  const epEmpty = evalBelt([], {});
  const soloCache = new Map<string, { dmg: number; evoId: string }>();
  const nonPartner = ALL_ARMORY_WEAPON_IDS.filter(id => !PARTNER_WEAPON_IDS.has(id));
  for (const wid of nonPartner) {
    const evoId = defaultEvolutionForWeapon(wid)?.id ?? evolutionsForWeapon(wid)[0]?.id ?? '';
    const r = evalBelt([wid], evoId ? { [wid]: evoId } : {});
    soloCache.set(wid, { dmg: r.dmg, evoId });
  }

  const candidatePairs: { a: string; b: string; overlap: number }[] = [];
  for (let i = 0; i < nonPartner.length; i++) {
    const a = nonPartner[i];
    const ta = new Set(weaponSynergyAttrs(a));
    for (let j = i + 1; j < nonPartner.length; j++) {
      const b = nonPartner[j];
      const tb = weaponSynergyAttrs(b);
      let overlap = 0;
      for (const t of tb) if (ta.has(t)) overlap += 1;
      if (overlap >= 2) candidatePairs.push({ a, b, overlap });
    }
  }
  candidatePairs.sort((x, y) => y.overlap - x.overlap || x.a.localeCompare(y.a) || x.b.localeCompare(y.b));
  const selectedPairs = candidatePairs.slice(0, cfg.epistasisPairLimit);

  const epistasisRows: EpistasisPairRow[] = [];
  for (const { a, b, overlap } of selectedPairs) {
    const sa = soloCache.get(a)!;
    const sb = soloCache.get(b)!;
    const evos: Record<string, string> = {};
    if (sa.evoId) evos[a] = sa.evoId;
    if (sb.evoId) evos[b] = sb.evoId;
    const pairRes = evalBelt(fixUnderstudyOrder([a, b]), evos);
    const liftA = sa.dmg / Math.max(1, epEmpty.dmg);
    const liftB = sb.dmg / Math.max(1, epEmpty.dmg);
    const liftPair = pairRes.dmg / Math.max(1, epEmpty.dmg);
    const epistasis = liftPair / Math.max(0.05, liftA * liftB);
    epistasisRows.push({
      a,
      b,
      evoA: sa.evoId,
      evoB: sb.evoId,
      overlap,
      liftA: round3(liftA),
      liftB: round3(liftB),
      liftPair: round3(liftPair),
      epistasis: round3(epistasis),
      pairMaxMult: round3(pairRes.maxMult),
      pairMaxEvoCounter: pairRes.maxEvo,
    });
  }

  epistasisRows.sort((x, y) => y.epistasis - x.epistasis);
  return {
    passed: auditReport.passed,
    violationCount: auditReport.violations.length,
    violationsByRule,
    nonBaseShareViolations: auditReport.violations.filter(v => v.rule !== 'base_damage_share'),
    spireA18Shells: spireA18Shells.sort((a, b) => a.avgSetsA18 - b.avgSetsA18),
    runawaySearches,
    topEpistasisPairs: epistasisRows.slice(0, 15),
    topRawPairs: epistasisRows.slice().sort((a, b) => b.liftPair - a.liftPair).slice(0, 15),
    bottomEpistasisPairs: epistasisRows.slice(-10),
  };
};

// ─── Suite 6: Endless Rate Sweep & 3-Axis Contribution Decomposition ─────────

export const runEndlessAndAxisSuite = (cfg: ComprehensiveConfig): EndlessAndAxisResult => {
  const ref44 = getLevel('4-4');
  const endlessDummy: LevelDef = {
    ...ref44,
    foes: [{ name: 'Endless Stress Dummy', icon: ref44.foes[0].icon, hp: 1e12, parry: null }],
    rules: {
      ...ref44.rules,
      attributes: ['shape', 'color', 'number'],
      boardSize: 15,
      shadingSurge: true,
      timer: 180,
      hearts: 6,
    },
  };

  const endlessDefs: {
    label: string;
    fighter: CharacterName;
    charms: readonly string[];
    evos: Record<string, string>;
  }[] = [
    {
      label: 'Tier1-Utility (Tabby)',
      fighter: 'Orange Tabby',
      charms: ['blast-powder', 'field-stone', 'mending-charm', 'chrono-shard'],
      evos: {
        'blast-powder': 'blast-powder:cluster-charge',
        'field-stone': 'field-stone:fertile-expanse',
        'mending-charm': 'mending-charm:sanctuary-pulse',
        'chrono-shard': 'chrono-shard:chronosphere',
      },
    },
    {
      label: 'Penguin-Prism-Battery',
      fighter: 'Emperor Penguin',
      charms: ['field-stone', 'rainbow-charm', 'prismatic-ray', 'catalyst-prism'],
      evos: {
        'field-stone': 'field-stone:fertile-expanse',
        'rainbow-charm': 'rainbow-charm:prismatic-apotheosis',
        'prismatic-ray': 'prismatic-ray:sweep-beam',
        'catalyst-prism': 'catalyst-prism:ignition-catalyst',
      },
    },
    {
      label: 'Understudy-Shaded (Fox)',
      fighter: 'Sly Fox',
      charms: ['flint-spark', 'understudy', 'encore-mask', 'echo-stone'],
      evos: {
        'flint-spark': 'flint-spark:cinder-trail',
        understudy: 'understudy:body-double',
        'encore-mask': 'encore-mask:standing-ovation',
        'echo-stone': 'echo-stone:resonance-wave',
      },
    },
    {
      label: 'Compact-Nuke (Raccoon)',
      fighter: 'Bandit Raccoon',
      charms: ['tightrope', 'greedy-chest', 'neural-network', 'bounty-poster'],
      evos: {
        tightrope: 'tightrope:high-wire-act',
        'greedy-chest': 'greedy-chest:mimic-bite',
        'neural-network': 'neural-network:hivemind-singularity',
        'bounty-poster': 'bounty-poster:dead-or-alive',
      },
    },
    {
      label: 'Monkey-Holo-Encore',
      fighter: 'Monkey',
      charms: ['pinata', 'wild-card', 'understudy', 'mirror-shard'],
      evos: {
        pinata: 'pinata:gilded-jackpot',
        'wild-card': 'wild-card:stacked-deck',
        understudy: 'understudy:doppelganger-cast',
        'mirror-shard': 'mirror-shard:hall-of-mirrors',
      },
    },
    {
      label: 'Wild-Anchor-Nova (Peng)',
      fighter: 'Emperor Penguin',
      charms: ['blast-powder', 'wild-card', 'rust', 'ice-block'],
      evos: {
        'blast-powder': 'blast-powder:supernova-core',
        'wild-card': 'wild-card:chaos-royal',
        rust: 'rust:patina-polish',
        'ice-block': 'ice-block:glacier-clock',
      },
    },
  ];

  const rates = [1.0, 1.8, 3.0, 6.0];
  const endlessShells: EndlessShellRow[] = [];

  for (const sh of endlessDefs) {
    const save: AdventureSave = {
      ...createMaxedSave(),
      ...gearAt(MAX_WEAPON_LEVEL, true, 6),
      selectedFighter: sh.fighter,
      charms: [...sh.charms],
      unlockedWeaponEvolutions: [...ALL_EVOLUTION_IDS],
      equippedEvolutions: sh.evos,
    };
    const points: EndlessRatePoint[] = [];
    for (const rate of rates) {
      const dmgs: number[] = [];
      const mults: number[] = [];
      const evos: number[] = [];
      for (let i = 0; i < cfg.endlessRuns; i++) {
        const { state } = simulateRun(endlessDummy, save, BOTS.average, 9000 + i * 7919, undefined, {
          skipPicks: true,
          overrides: {
            summitScaling: rate > 1 ? { scalingRateMult: rate, evoMasteryMult: 1 + (rate - 1) * 0.5 } : undefined,
          },
        });
        dmgs.push(state.totalDamage);
        mults.push(totalCompoundingFightMult(state));
        evos.push(state.evoCounter ?? 0);
      }
      const maxMult = Math.max(1, ...mults);
      points.push({
        rate,
        avgDmg: Math.round(mean(dmgs)),
        maxDmg: Math.round(Math.max(...dmgs)),
        avgFightMult: round3(mean(mults)),
        maxFightMult: round3(maxMult),
        avgEvoCounter: round3(mean(evos)),
        clippedCap: maxMult >= BASE_RULES.maxTotalMultiplier * 0.99,
      });
    }
    endlessShells.push({ label: sh.label, fighter: sh.fighter, charms: sh.charms, points });
  }

  // 3-axis decomposition (Bare Fighter → +Base Weapons → +Evolutions) across 8 iconic shells
  const axisIds = [
    'penguin-prism-battery',
    'fox-speed-fire',
    'tabby-heal-encore',
    'monkey-third-crown',
    'turtle-cairn-monolith',
    'panda-grudge-blast',
    'corgi-mega-board',
    'hare-pocket-tempo',
  ];
  const axisDummy: LevelDef = { ...endlessDummy, rules: { ...endlessDummy.rules, timer: 150, hearts: 5 } };
  const axisDecomp: AxisDecompRow[] = [];

  for (const sid of axisIds) {
    const sh = ARCHETYPE_SHELLS.find(s => s.id === sid);
    if (!sh) continue;
    const runStep = (weps: boolean, evos: boolean) => {
      const save: AdventureSave = {
        ...createMaxedSave(),
        ...gearAt(4, true, 6),
        selectedFighter: sh.fighter,
        charms: weps ? [...sh.charms] : [],
        unlockedWeaponEvolutions: evos ? [...ALL_EVOLUTION_IDS] : [],
        equippedEvolutions: evos ? { ...sh.equippedEvolutions } : {},
      };
      const dmgs: number[] = [];
      const mults: number[] = [];
      const counters: number[] = [];
      for (let i = 0; i < cfg.endlessRuns; i++) {
        const { state } = simulateRun(axisDummy, save, BOTS.average, 8800 + i * 7919, undefined, { skipPicks: true });
        dmgs.push(state.totalDamage);
        mults.push(totalCompoundingFightMult(state));
        counters.push(state.evoCounter ?? 0);
      }
      return { dmg: Math.round(mean(dmgs)), mult: round3(mean(mults)), evo: round3(mean(counters)) };
    };
    const s0 = runStep(false, false);
    const s1 = runStep(true, false);
    const s2 = runStep(true, true);
    axisDecomp.push({
      shellId: sh.id,
      fighter: sh.fighter,
      bareDmg: s0.dmg,
      wepsDmg: s1.dmg,
      evosDmg: s2.dmg,
      wepsLift: round3(s1.dmg / Math.max(1, s0.dmg)),
      evosLift: round3(s2.dmg / Math.max(1, s1.dmg)),
      totalLift: round3(s2.dmg / Math.max(1, s0.dmg)),
      evosAvgMult: s2.mult,
      evosAvgCounter: s2.evo,
    });
  }

  const r1Dmgs = endlessShells.map(s => Math.max(1, s.points[0].avgDmg));
  const rate1SpreadMaxOverMin = round3(Math.max(...r1Dmgs) / Math.min(...r1Dmgs));
  const rate1CapClipCount = endlessShells.filter(s => s.points[0].clippedCap).length;
  const rate3CapClipCount = endlessShells.filter(s => s.points[2].clippedCap).length;

  return { endlessShells, axisDecomp, rate1SpreadMaxOverMin, rate1CapClipCount, rate3CapClipCount };
};

// ─── Merge, Triage & 0–100 Health Scorecard ──────────────────────────────────

export const classifyEvolutionTriage = (e: ComprehensiveEvoRow): EvoTriageBucket => {
  const gHum = e.gauntletHuman ?? 1;
  const gHumTrigs = e.gauntletHumanTrigs ?? 0;
  if (e.igniteRateOracle < 0.25 && gHumTrigs < 0.25) return 'UNTRIGGERABLE';
  if (e.peakEvoMultOracle >= 25 || e.lift3TSyn >= 5.0 || e.liftOracle >= 15.0 || e.lift5TExp >= 8.0) return 'RUNAWAY_OP';
  if (e.lift3TSyn >= 3.0 || e.lift5TAvg >= 3.0 || gHum >= 1.6) return 'STRONG_OP';
  if (e.lift5TAvg <= 1.08 && (e.lift3TSyn >= 1.35 || e.liftOracle >= 1.5 || gHum >= 1.15)) return 'BOT_OR_5T_BLIND_ILLUSION';
  if (e.lift3TSyn < 0.96 && e.liftOracle < 0.96 && gHum < 0.98) return 'NET_NEGATIVE_TRAP';
  if (e.lift3TSyn < 1.06 && e.liftOracle < 1.12 && e.lift5TAvg < 1.06 && gHum < 1.04) return 'GENUINELY_WEAK';
  return 'OK';
};

export const assembleComprehensiveReport = (params: {
  appVersion: string;
  mode: ComprehensiveMode;
  durationSec: number;
  staticAudit: StaticAuditResult;
  weapons: ComprehensiveWeaponRow[];
  evolutions: ComprehensiveEvoRow[];
  gauntlet: GauntletReport;
  redTeam: RedTeamComprehensiveResult;
  endlessAndAxis: EndlessAndAxisResult;
  posthogAlerts?: ComprehensiveBalanceReport['posthogAlerts'];
}): ComprehensiveBalanceReport => {
  const gWepMap = new Map<string, GauntletWeaponRow>(params.gauntlet.weapons.map(w => [w.id, w]));
  const gEvoMap = new Map<string, GauntletEvolutionRow>(params.gauntlet.evolutions.map(e => [e.id, e]));

  const weapons: ComprehensiveWeaponRow[] = params.weapons
    .map(w => {
      const gw = gWepMap.get(w.id);
      const gHum = gw?.humanBotLift ?? 1;
      const unified = Math.pow(
        Math.max(0.2, w.inBuildCampaign) * Math.max(0.2, w.inBuildLate) * Math.pow(Math.max(0.2, gHum), 2),
        0.25
      );
      return {
        ...w,
        gauntletAvg: round3(gw?.avgBotLift ?? 1),
        gauntletHuman: round3(gHum),
        gauntletSpire: round3(gw?.spireLift ?? 1),
        gauntletHumanWinDelta: round3(gw?.humanWinDelta ?? 0),
        gauntletHumanSurvDelta: round3(gw?.humanSurvDelta ?? 0),
        gauntletHumanVsAvg: round3(gw?.humanVsAvgRatio ?? 1),
        unifiedScore: round3(unified),
      };
    })
    .sort((a, b) => (b.unifiedScore ?? 1) - (a.unifiedScore ?? 1));

  const evolutions: ComprehensiveEvoRow[] = params.evolutions.map(e => {
    const ge = gEvoMap.get(e.id);
    const merged: ComprehensiveEvoRow = {
      ...e,
      gauntletAvg: round3(ge?.avgBotLift ?? 1),
      gauntletHuman: round3(ge?.humanBotLift ?? 1),
      gauntletSpire: round3(ge?.spireLift ?? 1),
      gauntletHumanTrigs: round3(ge?.humanTriggersPerFight ?? 0),
      gauntletHumanWinDelta: round3(ge?.humanWinDelta ?? 0),
    };
    merged.triage = classifyEvolutionTriage(merged);
    return merged;
  });

  // Intra-weapon evo spreads
  const byWeapon = new Map<string, ComprehensiveEvoRow[]>();
  for (const e of evolutions) {
    const list = byWeapon.get(e.weaponId) ?? [];
    list.push(e);
    byWeapon.set(e.weaponId, list);
  }
  const intraWeaponSpreads: IntraWeaponSpreadRow[] = [];
  for (const [wid, list] of byWeapon.entries()) {
    const sorted = [...list].sort((a, b) => b.lift3TSyn - a.lift3TSyn);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const orcVals = list.map(x => x.liftOracle);
    intraWeaponSpreads.push({
      weaponId: wid,
      weaponName: getArmoryWeapon(wid)?.name ?? wid,
      spread3TSyn: round3(best.lift3TSyn / Math.max(0.5, worst.lift3TSyn)),
      spreadOracle: round3(Math.max(...orcVals) / Math.max(0.5, Math.min(...orcVals))),
      bestId: best.id,
      bestName: best.name,
      bestLift3T: best.lift3TSyn,
      worstId: worst.id,
      worstName: worst.name,
      worstLift3T: worst.lift3TSyn,
    });
  }
  intraWeaponSpreads.sort((a, b) => b.spread3TSyn - a.spread3TSyn);

  // Health Score (0..100)
  const nonPartnerWeps = weapons.filter(w => !w.partner);
  const t1Mean = round3(mean(nonPartnerWeps.filter(w => w.effortTier === 1).map(w => w.gauntletHuman ?? 1)));
  const t2Mean = round3(mean(nonPartnerWeps.filter(w => w.effortTier === 2).map(w => w.gauntletHuman ?? 1)));
  const t3Mean = round3(mean(nonPartnerWeps.filter(w => w.effortTier === 3).map(w => w.gauntletHuman ?? 1)));
  const effortTierMonotonic = t1Mean <= t2Mean && t2Mean <= t3Mean;
  const weaponEarlyMax = round3(Math.max(...nonPartnerWeps.map(w => w.earlyLift)));
  const weakWeaponsCount = nonPartnerWeps.filter(w => (w.gauntletHuman ?? 1) < 0.99 && w.inBuildGeo < 1.12).length;

  const untriggerableEvosCount = evolutions.filter(e => e.triage === 'UNTRIGGERABLE').length;
  const genuinelyWeakEvosCount = evolutions.filter(e => e.triage === 'GENUINELY_WEAK' || e.triage === 'NET_NEGATIVE_TRAP').length;
  const runawayEvosCount = evolutions.filter(e => e.triage === 'RUNAWAY_OP').length;
  const botBlindIllusionEvosCount = evolutions.filter(e => e.triage === 'BOT_OR_5T_BLIND_ILLUSION').length;
  const weaponsWithHighIntraSpread = intraWeaponSpreads.filter(x => x.spread3TSyn > 2.5).length;
  const maxIntraEvoSpread = intraWeaponSpreads[0]?.spread3TSyn ?? 1;

  const permEvos = evolutions.filter(e => e.lifecycle === 'permanent');
  const oneEvos = evolutions.filter(e => e.lifecycle === 'one_shot');
  const permMean3TSyn = round3(mean(permEvos.map(e => e.lift3TSyn)));
  const oneShotMean3TSyn = round3(mean(oneEvos.map(e => e.lift3TSyn)));
  const oneShotDeadCount = oneEvos.filter(e => e.lift3TSyn <= 1.03 && e.liftOracle <= 1.05 && (e.gauntletHuman ?? 1) <= 1.03).length;

  const fighters = [...params.gauntlet.fighters].sort((a, b) => b.humanBotScore - a.humanBotScore);
  const fighterHumanSpread = round3(
    Math.max(...fighters.map(f => f.humanMult)) / Math.max(0.1, Math.min(...fighters.map(f => f.humanMult)))
  );
  const fighterSpireSpread = round3(
    Math.max(...fighters.map(f => f.spireMult)) / Math.max(0.1, Math.min(...fighters.map(f => f.spireMult)))
  );

  const zeroCapHygiene = Math.max(0, 10 - params.staticAudit.counts.weaponsWithSoftCap * 0.35 - params.staticAudit.counts.evosWithExplicitCap);
  const effortTierOrder = Math.max(
    0,
    (effortTierMonotonic ? 9 : t3Mean >= t1Mean ? 6 : 3) +
      Math.max(0, 3 - Math.max(0, weaponEarlyMax - 3.0) * 1.0) +
      Math.max(0, 3 - weakWeaponsCount * 0.5)
  );
  const evoTriggerability = Math.max(0, 20 - untriggerableEvosCount * 2.5 - genuinelyWeakEvosCount * 1.5 - oneShotDeadCount * 1.0);
  const evoParityAndNoRunaways = Math.max(
    0,
    20 - Math.min(12, runawayEvosCount * 0.25) - Math.min(8, weaponsWithHighIntraSpread * 0.4)
  );
  const redTeamHardViolations = params.redTeam.nonBaseShareViolations.filter(v => v.severity === 'error').length;
  const endlessPenalty =
    params.endlessAndAxis.rate1CapClipCount * 4 +
    Math.max(0, Math.log10(Math.max(1, params.endlessAndAxis.rate1SpreadMaxOverMin)) - 2.5) * 3;
  const endlessAndRedTeamStability = Math.max(0, 20 - endlessPenalty - redTeamHardViolations * 2);
  const fighterParity = Math.max(0, 15 - Math.max(0, fighterHumanSpread - 1.25) * 20 - Math.max(0, fighterSpireSpread - 1.5) * 6);

  const total = Math.round(
    (zeroCapHygiene + effortTierOrder + evoTriggerability + evoParityAndNoRunaways + endlessAndRedTeamStability + fighterParity) * 10
  ) / 10;

  return {
    schemaVersion: 1,
    appVersion: params.appVersion,
    generatedAt: new Date().toISOString(),
    mode: params.mode,
    durationSec: round3(params.durationSec),
    staticAudit: params.staticAudit,
    weapons,
    evolutions,
    intraWeaponSpreads,
    fighters,
    gauntletMovers: params.gauntlet.movers,
    redTeam: params.redTeam,
    endlessAndAxis: params.endlessAndAxis,
    health: {
      total,
      components: {
        zeroCapHygiene: round3(zeroCapHygiene),
        effortTierOrder: round3(effortTierOrder),
        evoTriggerability: round3(evoTriggerability),
        evoParityAndNoRunaways: round3(evoParityAndNoRunaways),
        endlessAndRedTeamStability: round3(endlessAndRedTeamStability),
        fighterParity: round3(fighterParity),
      },
      metrics: {
        weaponsWithSoftCap: params.staticAudit.counts.weaponsWithSoftCap,
        tier1MeanGauntletHuman: t1Mean,
        tier2MeanGauntletHuman: t2Mean,
        tier3MeanGauntletHuman: t3Mean,
        effortTierMonotonic,
        weaponEarlyMax,
        weakWeaponsCount,
        untriggerableEvosCount,
        genuinelyWeakEvosCount,
        runawayEvosCount,
        botBlindIllusionEvosCount,
        weaponsWithHighIntraSpread,
        maxIntraEvoSpread,
        permMean3TSyn,
        oneShotMean3TSyn,
        oneShotDeadCount,
        fighterHumanSpread,
        fighterSpireSpread,
        endlessRate1Spread: params.endlessAndAxis.rate1SpreadMaxOverMin,
        endlessRate1CapClips: params.endlessAndAxis.rate1CapClipCount,
        redTeamHardViolations,
      },
    },
    ...(params.posthogAlerts ? { posthogAlerts: params.posthogAlerts } : {}),
  };
};

// ─── Markdown Report Renderer (with optional Before/After Movers Diff) ───────

const fmtX = (x: number | null | undefined, digits = 2): string =>
  x == null || !Number.isFinite(x) ? '—' : `${x.toFixed(digits)}×`;

export const renderComprehensiveBalanceMarkdown = (
  report: ComprehensiveBalanceReport,
  baseline?: ComprehensiveBalanceReport | null
): string => {
  const h = report.health;
  const m = h.metrics;
  const lines: string[] = [];

  lines.push('# NShapes Comprehensive Balance Pipeline Report');
  lines.push('');
  lines.push(
    `- **App Version:** \`v${report.appVersion}\` · **Mode:** \`${report.mode}\` · **Generated:** \`${report.generatedAt}\` · **Runtime:** \`${report.durationSec}s\``
  );
  lines.push(
    `- **Registry:** ${report.staticAudit.counts.weapons} weapons · ${report.staticAudit.counts.evolutions} evolutions (${report.staticAudit.counts.evoCounterIntegrated} \`{evo}\`-scaled; ${report.staticAudit.counts.permanentEvos} permanent, ${report.staticAudit.counts.oneShotEvos} one-shot) · ${report.staticAudit.counts.fighters} fighters`
  );
  const deltaHealth = baseline ? ` (${h.total - baseline.health.total >= 0 ? '+' : ''}${(h.total - baseline.health.total).toFixed(1)} vs baseline)` : '';
  lines.push(`- **Comprehensive Balance Health Score:** **${h.total.toFixed(1)} / 100**${deltaHealth}`);
  lines.push('');

  lines.push('## Executive Health Scorecard');
  lines.push('');
  lines.push('| Pillar | Score | Key Live Metric |');
  lines.push('|---|---:|---|');
  lines.push(`| Zero-Cap Hygiene | ${h.components.zeroCapHygiene.toFixed(1)} / 10 | Soft-capped weapon tracks: **${m.weaponsWithSoftCap}** · Explicit evo caps: **${report.staticAudit.counts.evosWithExplicitCap}** |`);
  lines.push(`| Weapon Effort-Tier Order | ${h.components.effortTierOrder.toFixed(1)} / 15 | Human Gauntlet T1=${m.tier1MeanGauntletHuman.toFixed(3)} / T2=${m.tier2MeanGauntletHuman.toFixed(3)} / T3=${m.tier3MeanGauntletHuman.toFixed(3)} (monotonic=${m.effortTierMonotonic ? 'YES' : 'NO'}) · Lv1 max=${fmtX(m.weaponEarlyMax)} · Weak=${m.weakWeaponsCount} |`);
  lines.push(`| Evolution Triggerability | ${h.components.evoTriggerability.toFixed(1)} / 20 | Untriggerable=**${m.untriggerableEvosCount}** · Genuinely Weak=**${m.genuinelyWeakEvosCount}** · Dead One-Shots=**${m.oneShotDeadCount}** · Bot-Blind Illusions=${m.botBlindIllusionEvosCount} |`);
  lines.push(`| Evolution Parity & Runaways | ${h.components.evoParityAndNoRunaways.toFixed(1)} / 20 | Runaway OP=**${m.runawayEvosCount}** · Weapons w/ >2.5× Intra-Spread=**${m.weaponsWithHighIntraSpread}** (max ${fmtX(m.maxIntraEvoSpread)}) · Perm=${fmtX(m.permMean3TSyn)} vs 1-Shot=${fmtX(m.oneShotMean3TSyn)} |`);
  lines.push(`| Endless & Red-Team Stability | ${h.components.endlessAndRedTeamStability.toFixed(1)} / 20 | Rate-1× Spread=**${fmtX(m.endlessRate1Spread, 1)}** · Rate-1× 10⁹ Cap Clips=**${m.endlessRate1CapClips}** · Hard Red-Team Violations=**${m.redTeamHardViolations}** |`);
  lines.push(`| 15-Fighter Parity | ${h.components.fighterParity.toFixed(1)} / 15 | Human Gauntlet spread=**${fmtX(m.fighterHumanSpread)}** · Summit spread=**${fmtX(m.fighterSpireSpread)}** |`);
  lines.push('');

  if (baseline) {
    lines.push('## Before vs. After Movers (vs. Baseline)');
    lines.push('');
    const bm = baseline.health.metrics;
    lines.push('| Metric | Before | After | Delta |');
    lines.push('|---|---:|---:|---:|');
    lines.push(`| Health Score | ${baseline.health.total.toFixed(1)} | **${h.total.toFixed(1)}** | ${(h.total - baseline.health.total >= 0 ? '+' : '') + (h.total - baseline.health.total).toFixed(1)} |`);
    lines.push(`| Soft-Capped Weapon Tracks | ${bm.weaponsWithSoftCap} | **${m.weaponsWithSoftCap}** | ${m.weaponsWithSoftCap - bm.weaponsWithSoftCap} |`);
    lines.push(`| Untriggerable Evolutions | ${bm.untriggerableEvosCount} | **${m.untriggerableEvosCount}** | ${m.untriggerableEvosCount - bm.untriggerableEvosCount} |`);
    lines.push(`| Runaway OP Evolutions | ${bm.runawayEvosCount} | **${m.runawayEvosCount}** | ${m.runawayEvosCount - bm.runawayEvosCount} |`);
    lines.push(`| Max Intra-Weapon Evo Spread | ${fmtX(bm.maxIntraEvoSpread)} | **${fmtX(m.maxIntraEvoSpread)}** | ${(m.maxIntraEvoSpread - bm.maxIntraEvoSpread).toFixed(2)}× |`);
    lines.push(`| Weapon Early Lv1 Max | ${fmtX(bm.weaponEarlyMax)} | **${fmtX(m.weaponEarlyMax)}** | ${(m.weaponEarlyMax - bm.weaponEarlyMax).toFixed(2)}× |`);
    lines.push(`| Rate-1× Endgame Build Spread | ${fmtX(bm.endlessRate1Spread, 1)} | **${fmtX(m.endlessRate1Spread, 1)}** | — |`);
    lines.push(`| Rate-1× 10⁹ Cap Clips | ${bm.endlessRate1CapClips} | **${m.endlessRate1CapClips}** | ${m.endlessRate1CapClips - bm.endlessRate1CapClips} |`);
    lines.push(`| 15-Fighter Human Spread | ${fmtX(bm.fighterHumanSpread)} | **${fmtX(m.fighterHumanSpread)}** | ${(m.fighterHumanSpread - bm.fighterHumanSpread).toFixed(2)}× |`);
    lines.push('');
  }

  lines.push(`## 1. Weapons (${report.weapons.length}) — Top 12 & Bottom 12 (Multi-Lens)`);
  lines.push('');
  lines.push('| Weapon | Tier | Role | Unified | IB-3T | IB-5T | Early Lv1 | Camp 3T | Late 5T (A/E) | Human Gauntlet | Spire | Mult@240s |');
  lines.push('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  const showWeps = [...report.weapons.slice(0, 12), ...report.weapons.slice(-12)];
  for (const w of showWeps) {
    lines.push(
      `| ${w.name} (\`${w.id}\`) | T${w.effortTier} | ${w.role} | **${fmtX(w.unifiedScore)}** | ${fmtX(w.inBuildCampaign)} | ${fmtX(w.inBuildLate)} | ${fmtX(w.earlyLift)} | ${fmtX(w.campaignLift)} | ${fmtX(w.lateAvgLift)} / ${fmtX(w.lateExpLift)} | ${(w.gauntletHuman ?? 1).toFixed(3)} | ${(w.gauntletSpire ?? 1).toFixed(3)} | ${fmtX(w.traj.finalMult)} |`
    );
  }
  lines.push('');

  lines.push(`## 2. Evolutions (${report.evolutions.length}) — Outliers, Dead Triggers & Intra-Weapon Parity`);
  lines.push('');
  const topEvos = [...report.evolutions]
    .sort((a, b) => Math.max(b.lift3TSyn, b.gauntletHuman ?? 1) - Math.max(a.lift3TSyn, a.gauntletHuman ?? 1))
    .slice(0, 15);
  lines.push('### Top 15 Evolutions (3T-Synergy & Human Gauntlet)');
  lines.push('| Evolution | Life | Cond | 3T-Solo | 3T-Syn | Oracle | 5T-Avg | Human G. | Spire | MaxEvo | Triage |');
  lines.push('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const e of topEvos) {
    lines.push(
      `| ${e.name} (\`${e.id}\`) | ${e.lifecycle === 'one_shot' ? '1-Shot' : 'Perm'} | ${e.condKind} | ${fmtX(e.lift3TSolo)} | **${fmtX(e.lift3TSyn)}** | ${fmtX(e.liftOracle)} | ${fmtX(e.lift5TAvg)} | ${(e.gauntletHuman ?? 1).toFixed(3)} | ${(e.gauntletSpire ?? 1).toFixed(3)} | ${e.maxEvoCounterOracle} | ${e.triage} |`
    );
  }
  lines.push('');

  const flaggedWeak = report.evolutions.filter(e =>
    e.triage === 'UNTRIGGERABLE' || e.triage === 'GENUINELY_WEAK' || e.triage === 'NET_NEGATIVE_TRAP'
  );
  lines.push(`### Flagged Untriggerable / Weak / Net-Negative Evolutions (${flaggedWeak.length})`);
  if (flaggedWeak.length === 0) {
    lines.push('_None! Every evolution ignites and contributes positive value._');
  } else {
    lines.push('| Evolution | Triage | Cond | 3T-Syn | Oracle | 5T-Avg | Human G. | Ign(Orc) | Trigs(Hum) |');
    lines.push('|---|---|---|---:|---:|---:|---:|---:|---:|');
    for (const e of flaggedWeak) {
      lines.push(
        `| ${e.name} (\`${e.id}\`) | \`${e.triage}\` | ${e.condKind} | ${fmtX(e.lift3TSyn)} | ${fmtX(e.liftOracle)} | ${fmtX(e.lift5TAvg)} | ${(e.gauntletHuman ?? 1).toFixed(3)} | ${(e.igniteRateOracle * 100).toFixed(0)}% | ${(e.gauntletHumanTrigs ?? 0).toFixed(2)} |`
      );
    }
  }
  lines.push('');

  lines.push('### Top 10 Intra-Weapon Evolution Spreads');
  lines.push('| Weapon | 3T-Syn Spread | Best Evolution | Worst Evolution |');
  lines.push('|---|---:|---|---|');
  for (const x of report.intraWeaponSpreads.slice(0, 10)) {
    lines.push(`| ${x.weaponName} (\`${x.weaponId}\`) | **${fmtX(x.spread3TSyn)}** | ${x.bestName} (${fmtX(x.bestLift3T)}) | ${x.worstName} (${fmtX(x.worstLift3T)}) |`);
  }
  lines.push('');

  lines.push('## 3. Starfall Summit Endless Scaling-Rate Sweep & 3-Axis Breakdown');
  lines.push('');
  lines.push('| Build Shell | `1.0×` (Adventure) | `1.8×` (Summit A2/3) | `3.0×` (Endless A4) | `6.0×` (Endless A6) |');
  lines.push('|---|---:|---:|---:|---:|');
  for (const sh of report.endlessAndAxis.endlessShells) {
    const cells = sh.points.map(
      p => `${p.avgDmg.toLocaleString()} (${fmtX(p.avgFightMult, 1)}${p.clippedCap ? ' CAP' : ''})`
    );
    lines.push(`| ${sh.label} | ${cells.join(' | ')} |`);
  }
  lines.push('');

  lines.push('## 4. 15 Fighters (Fresh Real-Enemy Gauntlet)');
  lines.push('');
  lines.push('| Fighter | Human Clear | Human Mult | Avg Mult | Spire Mult | Human Win% | Human Surv% |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const f of report.fighters) {
    lines.push(
      `| ${f.name} | ${f.humanBotScore.toFixed(3)} | **${fmtX(f.humanMult)}** | ${fmtX(f.avgMult)} | ${fmtX(f.spireMult)} | ${(f.humanWinRate * 100).toFixed(0)}% | ${(f.humanSurvivalRate * 100).toFixed(0)}% |`
    );
  }
  lines.push('');

  lines.push('## 5. Red-Team, Automated Combo Hunter & Top Synergy Epistasis');
  lines.push('');
  lines.push(`- Red-Team 15-shell audit (W2–W5 + 3 Overlords, Starfall Wager +2): **${report.redTeam.passed ? 'PASSED' : 'FAILED'}** (${report.redTeam.violationCount} notices: \`${JSON.stringify(report.redTeam.violationsByRule)}\`)`);
  lines.push('');
  lines.push('| Fighter (5-5 Wager +2 Search) | Belt | Avg Sets | Min Sets | Win% | Blowout |');
  lines.push('|---|---|---:|---:|---:|---|');
  for (const r of report.redTeam.runawaySearches) {
    lines.push(`| ${r.fighter} | \`${r.charms.join(', ')}\` | ${r.finalAvgSets.toFixed(1)} | ${r.finalMinSets} | ${(r.finalWinRate * 100).toFixed(0)}% | ${r.isBlowout ? 'YES' : 'no'} |`);
  }
  lines.push('');
  lines.push('| Top Synergy Pair (Evos ON) | Pair Lift | Epistasis | Max Mult | Max `{evo}` |');
  lines.push('|---|---:|---:|---:|---:|');
  for (const p of report.redTeam.topRawPairs.slice(0, 10)) {
    lines.push(`| \`${p.a}\` + \`${p.b}\` | **${fmtX(p.liftPair)}** | ${fmtX(p.epistasis)} | ${fmtX(p.pairMaxMult)} | ${p.pairMaxEvoCounter} |`);
  }
  lines.push('');

  if (report.posthogAlerts && report.posthogAlerts.length > 0) {
    lines.push('## 6. Live PostHog Divergence Alerts');
    lines.push('');
    for (const a of report.posthogAlerts.slice(0, 20)) {
      lines.push(`- **[${a.mode} / ${a.kind}]** \`${a.category ?? 'global'}:${a.itemId ?? '-'}\` — ${a.detail ?? ''}`);
    }
    lines.push('');
  }

  return lines.join('\n');
};
