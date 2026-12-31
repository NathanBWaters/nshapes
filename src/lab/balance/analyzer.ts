/**
 * Summit Peak 5-Pillar Balance & Simulation Analyzer (`src/lab/balance/analyzer.ts` — Master Plan v3 §9).
 *
 * Pure TypeScript multi-lens Adventure-grade balance suite:
 *  Pillar 1 — PostHog Human-Frequency Calibration Drift Check (`botCalibrator.ts`, >25% drift alert)
 *  Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations: Hero 20–35%, Weapons 30–45%,
 *             Relics+Deck 25–40%, Single Non-Hero Relic Dominance <= 45%)
 *  Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet (`standard`, `challenging`, `big_brain`;
 *             `Pure1Bot`, `Dual2Bot`, `LooperBot`, `ZeroRerollHumanBot`, `BlindSoupBot`; Path Spread <= 12pt;
 *             15-Hero Power Ratio <= 1.45×; BlindSoup < 25% Std ceiling)
 *  Pillar 4 — Counterfactual Lift, 72-Evo Branch Audit, Phase-1 Union Lift, Dead-Item Sweep &
 *             Evolutionary Combo Hunter (`searchRunawayBelt`) + Curated Red-Team Shells
 *  Regression Probe — Nathan's exact `seed=66294` Big Brain Emperor Penguin replay
 *  Output — 0–100 Health Scorecard + Crisp Markdown & JSON report
 */
import type { CharacterName } from '@/types';
import {
  LAB_FIGHTER_PASSIVES,
  LAB_RELICS,
  LAB_WEAPONS,
  LAB_WEAPON_UNIONS,
} from '../catalog';
import { LAB_DIFFICULTIES } from '../difficulty';
import { LAB_FINAL_FLOOR, nextLabRand } from '../engine';
import { NEUTRAL_SIM_FIGHTER } from '../heroRules';
import type { LabAttrId, LabDifficultyId } from '../types';
import {
  LAB_ARCHETYPE_MANIFEST,
  type LabArchetypeId,
  type LabArchetypeSpec,
} from './archetypeManifest';
import {
  evaluateCalibrationDrift,
  evaluateMultiProfileCalibrationDrift,
  type CalibrationDriftReport,
  type CalibrationSampleSummary,
  type LabCalibrationProfileId,
} from './botCalibrator';
import {
  formatShopReachabilityMarkdown,
  runShopReachabilityAudit,
  type ShopReachabilityReport,
} from './shopReachability';
import {
  ALL_SIM_PERSONAS,
  simulateCairnTurtleF6Probe,
  simulateNathanAxolotl99740Probe,
  simulateNathanSeed66294Probe,
  simulateOrangeTabby2HeartProbe,
  simulateSlyFox3TProbe,
  simulateSummitPeakRun,
  type SimBotPersona,
  type SimRunResult,
} from './simBot';
import { configForStyle, playStyle } from './styles';

export type BalanceMode = 'quick' | 'standard' | 'deep' | 'marathon';
export type ArchetypePace = 'slow' | 'average' | 'fast';

export interface BalanceAuditOptions {
  /** Deterministic seed offset separating Tuning Seeds (`0`) from Held-Out Validation Seeds (`50000+`). */
  seedOffset?: number;
  /** Override Monte-Carlo climbs per cell in Gate B Shop Reachability. */
  runsPerCell?: number;
}

export interface ArchetypeBalanceRow {
  archetypeId: LabArchetypeId;
  name: string;
  difficulty: LabDifficultyId;
  pace: ArchetypePace;
  ceilingClearRate: number;
  naturalNativeClearRate: number;
  naturalPivotClearRate: number;
  unanchoredPivotClearRate?: number;
  reachabilityGapPts: number;
  f1MedianDmgPerSet: number;
  f6MedianDmgPerSet: number;
  scalingSlope: number;
  f6DpmP10: number;
  f6DpmP50: number;
  f6DpmP90: number;
  avgBossSets: number;
  avgWinClockLeftPct: number;
  blowoutRate: number;
  compositePower: number;
  powerMult: number;
  status: 'OK' | 'SCALING_STARVED' | 'SHOP_STARVED' | 'RUNAWAY_OP';
}

export interface ArchetypeAuditResult {
  mode: BalanceMode;
  generatedAt: string;
  seedOffset: number;
  totalSimulatedClimbs: number;
  shopReachability: ShopReachabilityReport;
  archetypeMatrix: ArchetypeBalanceRow[];
  topBottomRatio: number;
  scalingStarved: LabArchetypeId[];
  shopStarved: LabArchetypeId[];
  runawayOp: LabArchetypeId[];
}

/**
 * Authoritative Experience Pacing Targets (calibrated for real PostHog `sigma = 0.73` human drought variance & `balanceCanary <= 58%`):
 * Under realistic Lognormal find-times (`CV ≈ 0.55`), clearing 85%+ of Standard climbs (97%+ per floor) naturally places
 * winning F3–F6 clocks around 35–55% remaining with 6–9 Sets per floor, while still banning <=3-Set or >76%-clock blowouts!
 */
export const SUMMIT_EXPERIENCE_TARGETS = {
  /** Target remaining clock % band [min, max] on Standard wins by floor (1..6). */
  clockLeftBandByFloor: {
    1: [20, 74],
    2: [18, 70],
    3: [15, 56],
    4: [15, 56],
    5: [15, 56],
    6: [15, 56],
  } as Readonly<Record<number, readonly [number, number]>>,
  /** Minimum average Sets on winning Standard floors (prevents 2–3 Set deletions!). */
  minAvgWinSetsByFloor: { 1: 3.0, 2: 3.5, 3: 5.0, 4: 5.5, 5: 6.0, 6: 6.5 } as Readonly<Record<number, number>>,
  /** Blowout threshold: winning F3–F6 in <= 3 Sets OR > 76% clock remaining. */
  blowoutMaxSets: 3,
  blowoutClockLeftShare: 0.76,
  /** Nail-biter threshold: winning with <= 30% clock left OR <= 2 Hearts left. */
  nailBiterClockLeftShare: 0.3,
  nailBiterHeartsLeft: 2,
  /** Red-Team Boss minimum average Sets (restored from Adventure `RED_TEAM_GUARDRAILS`). */
  redTeamMinBossAvgSets: 4.0,
  redTeamMaxBossClockLeftPct: 72,
  /** Max allowed blowout rate on Standard F3–F6 for baseline focused builds. */
  maxBaselineBlowoutRate: 0.22,
} as const;

export interface ClearRateCI {
  wins: number;
  runs: number;
  rate: number;
  ciLow: number;
  ciHigh: number;
}

export interface FighterBalanceRow {
  fighter: CharacterName;
  badge: string;
  /** REAL Standard clear rate on `calibrated_human` independent seeds (NO `scoreRun()` compression!). */
  clearRate: number;
  clearRateCI: ClearRateCI;
  challengingClearRate: number;
  challengingClearRateCI: ClearRateCI;
  bigBrainClearRate: number;
  bigBrainClearRateCI: ClearRateCI;
  zeroRerollStdClearRate: number;
  zeroRerollChalClearRate: number;
  zeroRerollBBClearRate: number;
  slowAccurateStdClearRate: number;
  slowAccurateChalClearRate: number;
  slowAccurateBBClearRate: number;
  /** Weighted honest human clear rate across personas & difficulties (used for truthful ranking!). */
  humanCompositeClearRate: number;
  /** Per-hero F1–F6 death counts on `calibrated_human` Standard runs. */
  deathFloorCounts: Record<1 | 2 | 3 | 4 | 5 | 6, number>;
  /** Per-hero F1–F6 death rate share (0..1) on `calibrated_human` Standard runs. */
  deathFloorRates: Record<1 | 2 | 3 | 4 | 5 | 6, number>;
  timeoutDeaths: number;
  heartDeaths: number;
  timeoutDeathShare: number;
  avgHintsUnusedOnLoss: number;
  s4ZeroBoardRate: number;
  avgFloorsCleared: number;
  avgDpm: number;
  avgMatchesFloor6: number;
  avgF6DmgPerSet: number;
  avgFightDurationSec: number;
  compositePower: number;
  powerMult: number;
  status: 'OK' | 'STRONG_OP' | 'WEAK';
}

export interface HeroParitySummary {
  mode: BalanceMode;
  seedsPerHeroStd: number;
  seedsPerHeroChal: number;
  seedsPerHeroBB: number;
  calHumanStdMinClear: number;
  calHumanStdMaxClear: number;
  calHumanStdSpreadPp: number;
  calHumanChalSpreadPp: number;
  calHumanBBSpreadPp: number;
  slowAccurateStdMinClear: number;
  zeroRerollStdMinClear: number;
  weakestHero: CharacterName;
  strongestHero: CharacterName;
  tabbySaneStdClear: number;
  tabbyAggressiveStdClear: number;
  gatePassed: boolean;
  gateFailures: string[];
}

export interface CohortRegressionProbeReport {
  id: 'cairn_turtle_f6' | 'sly_fox_3t' | 'orange_tabby_2h';
  label: string;
  fighter: CharacterName;
  difficulty: LabDifficultyId;
  seeds: number[];
  runs: number;
  clears: number;
  clearRate: number;
  keyFloorSurvivalLabel: string;
  keyFloorSurvivalRate: number;
  s4ZeroBoardRate?: number;
  timeoutDeaths: number;
  heartDeaths: number;
  verdict: 'PASS' | 'REGRESSION';
  notes: string;
}

export interface PersonaDifficultyRow {
  persona: SimBotPersona;
  difficulty: LabDifficultyId;
  runs: number;
  clearRate: number;
  avgFloorsCleared: number;
  avgF6DmgPerSet: number;
  avgF6Sets: number;
  avgFightDurationSec: number;
  avgWinClockLeftPct: number;
  blowoutRate: number;
  nailBiterRate: number;
  avgUnspentCoinPct: number;
  avgHintsUsed: number;
  avgMistakes: number;
  avgCraftActions: number;
  avgUnionsFused: number;
  targetMinClear: number;
  targetMaxClear: number;
  withinTarget: boolean;
}

export interface PlayerArchetypeRow {
  profileId: LabCalibrationProfileId;
  label: string;
  difficulty: LabDifficultyId;
  runs: number;
  clearRate: number;
  avgFloorsCleared: number;
  avgWinClockLeftPct: number;
  avgF6Sets: number;
  avgFightDurationSec: number;
  blowoutRate: number;
  nailBiterRate: number;
}

export interface SynergyPairEpistasisRow {
  relicA: string;
  relicB: string;
  fighter: CharacterName;
  liftA: number;
  liftB: number;
  pairLift: number;
  epistasis: number;
  avgBossSets: number;
  status: 'OK' | 'RUNAWAY_PAIR';
}

export interface MultiPathParitySummary {
  standardClearByPath: Record<'Pure1Bot' | 'Dual2Bot' | 'LooperBot', number>;
  standardSpreadPts: number;
  challengingSpreadPts: number;
  bigBrainSpreadPts: number;
  maxAllowedSpreadPts: number;
  parityPassed: boolean;
  blindSoupStandardClear: number;
  blindSoupF6AvgDmg: number;
  blindSoupPassed: boolean;
  zeroRerollStandardClear: number;
  zeroRerollUnspentCoinPct: number;
}

export interface TriContributionAxisRow {
  heroSharePct: number;
  weaponsSharePct: number;
  relicsDeckSharePct: number;
  directAttributionPct: {
    baseBoard: number;
    hero: number;
    weapons: number;
    relicsAndDeck: number;
  };
  maxSingleRelicId: string | null;
  maxSingleRelicSharePct: number;
  ablationPairsEvaluated: number;
  perHeroShares: {
    fighter: CharacterName;
    heroPct: number;
    weaponsPct: number;
    relicsDeckPct: number;
  }[];
  passedBands: {
    heroInBand: boolean;
    weaponsInBand: boolean;
    relicsDeckInBand: boolean;
    dominanceCapOk: boolean;
  };
}

export interface WeaponBalanceRow {
  id: string;
  name: string;
  rarity: number;
  clearRate: number;
  basePower: number;
  evolvedPower: number;
  evolvedPowerA: number;
  evolvedPowerB: number;
  evoLift: number;
  evoLiftA: number;
  evoLiftB: number;
  branchSkewRatio: number;
  triggerRate: number;
  powerMult: number;
  status: 'OK' | 'RUNAWAY_OP' | 'WEAK' | 'DEAD_EVO' | 'DEAD_EVO_BRANCH';
}

export interface UnionBalanceRow {
  id: string;
  name: string;
  parentA: string;
  parentB: string;
  basePower: number;
  unionPower: number;
  unionLift: number;
  status: 'OK' | 'WEAK_UNION' | 'RUNAWAY_OP';
}

export interface RelicBalanceRow {
  id: string;
  name: string;
  rarity: number;
  bridgeLabel: string;
  dmgLift: number;
  neutralDmgLift: number;
  clearLift: number;
  triggerCount: number;
  compositeLift: number;
  neutralCompositeLift: number;
  status:
    | 'OK'
    | 'RUNAWAY_OP'
    | 'UNIVERSAL_SOUP_OP'
    | 'DEAD_ITEM'
    | 'TRAP'
    | 'NEVER_TRIGGERED';
}

export interface FloorCurveRow {
  difficulty: LabDifficultyId;
  floor: number;
  attempts: number;
  clearRate: number;
  avgMatches: number;
  minWinSets: number;
  avgDurationSec: number;
  avgDmgPerSet: number;
  avgTimeLeftPct: number;
  avgWinClockLeftPct: number;
  blowoutRate: number;
  nailBiterRate: number;
  clockInTargetBand: boolean;
  avgBiggestChain: number;
}

export interface RedTeamComboRow {
  id: string;
  label: string;
  fighter: CharacterName;
  clearRate: number;
  avgBossMatches: number;
  avgBossClockLeftPct: number;
  blowoutRate: number;
  maxChainDamage: number;
  avgFloor8Reached: number;
  violation: string | null;
}

export interface RunawayBeltFinding {
  trial: number;
  fighter: CharacterName;
  weaponId: string;
  relicIds: string[];
  bossMatches: number;
  bossClockLeftPct: number;
  maxChainDamage: number;
  floorsCleared: number;
  reason: string;
}

export interface NathanSeed66294ProbeReport {
  seed: number;
  fighter: CharacterName;
  difficulty: LabDifficultyId;
  clearedMainClimb: boolean;
  floorsCleared: number;
  totalDurationSec: number;
  totalMatches: number;
  biggestChainDamage: number;
  finalWeapons: string[];
  finalRelics: string[];
  floors: {
    floor: number;
    won: boolean;
    matches: number;
    durationSec: number;
    clockLeftPct: number;
    avgDmgPerSet: number;
    foeMaxHp: number;
    biggestChain: number;
  }[];
  verdict: 'PASS' | 'REGRESSION';
}

export interface SummitPeakHealthScorecard {
  total: number;
  pillars: {
    // 7-Pillar v4 Scorecard (10 + 15 + 15 + 15 + 20 + 15 + 10 = 100)
    calibrationAccuracy: number;
    triContributionBalance: number;
    multiPathAndDifficulty: number;
    heroParity: number;
    archetypeParityAndReachability: number;
    weaponAndEvoCraft: number;
    relicHonestyAndRedTeam: number;
    // Legacy aliases preserved for backward compatibility
    multiPathAndHeroParity: number;
    relicHonestyAndLift: number;
    floorCurveAndRedTeam: number;
    fighterParity: number;
    weaponParity: number;
    relicTriggerability: number;
    floorCurve: number;
    redTeamSafety: number;
    evoValue: number;
  };
  hardFailures: string[];
  advisoryOutliers: string[];
}

export interface SummitPeakBalanceReport {
  mode: BalanceMode;
  generatedAt: string;
  seedOffset: number;
  totalSimulatedClimbs: number;
  calibration: CalibrationDriftReport;
  triShare: TriContributionAxisRow;
  personaMatrix: PersonaDifficultyRow[];
  multiPathParity: MultiPathParitySummary;
  fighters: FighterBalanceRow[];
  heroParitySummary: HeroParitySummary;
  weapons: WeaponBalanceRow[];
  unions: UnionBalanceRow[];
  relics: RelicBalanceRow[];
  floorCurve: FloorCurveRow[];
  playerArchetypes: PlayerArchetypeRow[];
  shopReachability: ShopReachabilityReport;
  archetypeMatrix: ArchetypeBalanceRow[];
  synergyEpistasis: SynergyPairEpistasisRow[];
  redTeam: RedTeamComboRow[];
  runawaySearch: {
    trialsRun: number;
    violations: RunawayBeltFinding[];
  };
  nathanProbe: NathanSeed66294ProbeReport;
  nathanAxolotlProbe: NathanSeed66294ProbeReport;
  wifeRegressionProbes: {
    cairnTurtleF6: CohortRegressionProbeReport;
    slyFox3T: CohortRegressionProbeReport;
    orangeTabby2Heart: CohortRegressionProbeReport;
  };
  scorecard: SummitPeakHealthScorecard;
}

const avg = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length;

const percentile = (xs: readonly number[], p: number): number => {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1))));
  return sorted[idx];
};

const median = (xs: readonly number[]): number => percentile(xs, 0.5);

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Wilson score 95% confidence interval for binomial clear rates (z = 1.96). */
export const wilsonCI95 = (wins: number, runs: number): ClearRateCI => {
  if (runs <= 0) return { wins: 0, runs: 0, rate: 0, ciLow: 0, ciHigh: 0 };
  const z = 1.96;
  const p = wins / runs;
  const z2 = z * z;
  const denom = 1 + z2 / runs;
  const center = (p + z2 / (2 * runs)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * runs)) / runs)) / denom;
  return {
    wins,
    runs,
    rate: round3(p),
    ciLow: round3(Math.max(0, center - half)),
    ciHigh: round3(Math.min(1, center + half)),
  };
};

/** Choose the best matching archetype host fighter + enabler weapon for testing a relic or weapon! */
const hostShellForRelic = (
  relicId: string,
  from: readonly LabAttrId[],
  to: readonly LabAttrId[]
): { fighter: CharacterName; injectWeaponId?: string } => {
  if (relicId === 'northern-lights') return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  if (relicId === 'living-mountain') return { fighter: 'Cairn Turtle', injectWeaponId: 'mirror-shard' };
  if (relicId === 'high-tide') return { fighter: 'Axolotl', injectWeaponId: 'echo-stone' };
  if (relicId === 'top-banana') return { fighter: 'Monkey', injectWeaponId: 'clone-mirror' };
  if (relicId === 'iron-bamboo') return { fighter: 'Panda', injectWeaponId: 'blast-powder' };
  if (relicId === 'super-ball') return { fighter: 'Crafty Platypus', injectWeaponId: 'chaos-shard' };
  if (relicId === 'fourth-beat') return { fighter: 'March Hare', injectWeaponId: 'sniper-lens' };
  if (relicId === 'power-nap') return { fighter: 'Sleepy Sloth', injectWeaponId: 'sniper-lens' };
  if (relicId === 'money-cannon') return { fighter: 'Plump Pig', injectWeaponId: 'greedy-chest' };
  if (relicId === 'black-market') return { fighter: 'Bandit Raccoon', injectWeaponId: 'card-lasso' };
  if (relicId === 'nine-lives') return { fighter: 'Orange Tabby', injectWeaponId: 'link-stone' };
  if (relicId === 'lightning-tail') return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  if (relicId === 'golden-bone') return { fighter: 'Corgi', injectWeaponId: 'pinata' };
  if (relicId === 'eternal-flame') return { fighter: 'Ember Tiger', injectWeaponId: 'flint-spark' };
  if (relicId === 'thunderhead') return { fighter: 'Chill Capybara', injectWeaponId: 'overvolt-coil' };
  if (
    relicId === 'sticky-shrapnel' ||
    relicId === 'amber-hammer' ||
    relicId === 'double-dip-sap' ||
    relicId === 'candy-cannon' ||
    relicId === 'tar-detonator' ||
    relicId === 'confetti-nova'
  ) {
    return { fighter: 'Corgi', injectWeaponId: 'pinata' };
  }
  if (
    relicId === 'mark-spread' ||
    relicId === 'bounty-mint' ||
    relicId === 'marked-column' ||
    relicId === 'target-surge' ||
    relicId === 'mark-dominion' ||
    relicId === 'chain-bounty'
  ) {
    return { fighter: 'Monkey', injectWeaponId: 'magnet' };
  }
  if (relicId === 'static-mint' || relicId === 'arc-conductor' || relicId === 'storm-capacitor') {
    return { fighter: 'Chill Capybara', injectWeaponId: 'overvolt-coil' };
  }
  if (relicId === 'lightning-rod') {
    return { fighter: 'Chill Capybara', injectWeaponId: 'magnet' };
  }
  if (relicId === 'hot-spot') return { fighter: 'Cairn Turtle', injectWeaponId: 'mirror-shard' };
  if (relicId === 'twin-mint') return { fighter: 'Monkey', injectWeaponId: 'clone-mirror' };
  if (relicId === 'mirror-echo') return { fighter: 'Axolotl', injectWeaponId: 'echo-stone' };
  if (relicId === 'pressure-cooker') return { fighter: 'Panda', injectWeaponId: 'trash-compactor' };
  if (relicId === 'kinetic-coil' || relicId === 'ricochet-prism') {
    return { fighter: 'Crafty Platypus', injectWeaponId: 'chaos-shard' };
  }
  if (relicId === 'unique-snowball') {
    return { fighter: 'Panda', injectWeaponId: 'blast-powder' };
  }
  if (relicId === 'bulwark-bash' || relicId === 'aegis-nova') {
    return { fighter: 'Corgi', injectWeaponId: 'aegis-ward' };
  }
  if (relicId === 'web-conductor') return { fighter: 'Orange Tabby', injectWeaponId: 'link-stone' };
  if (relicId === 'blood-pact' || relicId === 'devils-bargain') {
    return { fighter: 'Orange Tabby', injectWeaponId: 'keen-dagger' };
  }
  if (relicId === 'tempo-engine') return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  if (relicId === 'gilded-deck') return { fighter: 'Corgi', injectWeaponId: 'golden-goose' };
  if (relicId === 'heart-siphon') return { fighter: 'March Hare', injectWeaponId: 'keen-dagger' };
  if (relicId === 'medic-pouch') return { fighter: 'Axolotl', injectWeaponId: 'echo-stone' };
  if (relicId === 'link-mender') return { fighter: 'Orange Tabby', injectWeaponId: 'link-stone' };
  if (relicId === 'phoenix-feather') return { fighter: 'Panda', injectWeaponId: 'blast-powder' };
  if (relicId === 'holo-fuse' || relicId === 'holo-mint') {
    return { fighter: 'Plump Pig', injectWeaponId: 'golden-goose' };
  }
  if (relicId === 'tardigrade-shell') return { fighter: 'Corgi', injectWeaponId: 'aegis-ward' };
  if (relicId === 'silver-bullet') return { fighter: 'March Hare', injectWeaponId: 'sniper-lens' };
  if (relicId === 'flawless-crystal') return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  if (relicId === 'miracle-fertilizer' || relicId === 'harvest-scythe') {
    return { fighter: 'Plump Pig', injectWeaponId: 'bonsai-sapling' };
  }
  if (relicId === 'optic-focus' || relicId === 'pure-optics-rig') {
    return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  }
  if (relicId === 'smelt-hammer' || relicId === 'kintsugi-gold' || relicId === 'slim-deck-blade') {
    return { fighter: 'Panda', injectWeaponId: 'trash-compactor' };
  }

  const primary = from.length > 0 ? from : to;
  if (primary.includes('clones')) return { fighter: 'Monkey', injectWeaponId: 'clone-mirror' };
  if (primary.includes('links')) return { fighter: 'Orange Tabby', injectWeaponId: 'link-stone' };
  if (primary.includes('echo')) return { fighter: 'Axolotl', injectWeaponId: 'echo-stone' };
  if (primary.includes('laser')) return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  if (primary.includes('crit')) return { fighter: 'March Hare', injectWeaponId: 'keen-dagger' };
  if (primary.includes('vitality')) return { fighter: 'Axolotl', injectWeaponId: 'aegis-ward' };
  if (primary.includes('bolts')) return { fighter: 'Chill Capybara', injectWeaponId: 'rally-horn' };
  if (primary.includes('rainbow')) return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  if (primary.includes('prism')) return { fighter: 'Emperor Penguin', injectWeaponId: 'prism-compass' };
  if (primary.includes('fire')) return { fighter: 'Ember Tiger', injectWeaponId: 'flint-spark' };
  if (primary.includes('blast')) return { fighter: 'Panda', injectWeaponId: 'blast-powder' };
  if (primary.includes('ricochet')) return { fighter: 'Crafty Platypus', injectWeaponId: 'chaos-shard' };
  if (primary.includes('marks')) return { fighter: 'Monkey', injectWeaponId: 'magnet' };
  if (primary.includes('shields')) return { fighter: 'Corgi', injectWeaponId: 'aegis-ward' };
  if (primary.includes('streak')) return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  if (primary.includes('luck') || primary.includes('coins')) return { fighter: 'Plump Pig', injectWeaponId: 'greedy-chest' };
  if (primary.includes('slot_power') || primary.includes('board')) return { fighter: 'Cairn Turtle', injectWeaponId: 'mirror-shard' };
  return { fighter: 'Panda' };
};

const hostFighterForAttrs = (attrs: readonly LabAttrId[]): CharacterName =>
  hostShellForRelic('', attrs, attrs).fighter;

const NEUTRAL_RELIC_TEST_WEAPONS = ['field-stone', 'war-drum', 'link-stone', 'keen-dagger'] as const;

/** Pick 2 clean neutral starter weapons whose `produces` do NOT overlap the relic's `from`/`to` attrs. */
const neutralStarterWeaponsForRelic = (from: readonly LabAttrId[], to: readonly LabAttrId[]): readonly string[] => {
  const avoid = new Set<LabAttrId>([...from, ...to]);
  const clean: string[] = [];
  for (const wid of NEUTRAL_RELIC_TEST_WEAPONS) {
    const w = LAB_WEAPONS.find(def => def.id === wid);
    if (!w) continue;
    if (!w.produces.some(a => avoid.has(a))) clean.push(wid);
    if (clean.length === 2) break;
  }
  while (clean.length < 2) {
    const fallback = NEUTRAL_RELIC_TEST_WEAPONS[clean.length];
    if (!clean.includes(fallback)) clean.push(fallback);
    else clean.push('war-drum');
  }
  return clean;
};

/** Smooth, unclipped run performance score (strictly > 0) for composite geometric rankings. */
const scoreRun = (r: SimRunResult): number => {
  const floorScore = (r.floorsCleared + 0.5) / (LAB_FINAL_FLOOR + 0.5);
  const dpmScore = Math.max(0.25, Math.log1p(Math.max(0, r.avgDpm) / 450));
  const clearBonus = r.clearedMainClimb ? 1.2 : 0.86;
  const heartBonus = 0.9 + 0.2 * (r.finalHearts / Math.max(1, r.finalMaxHearts));
  return Math.max(0.05, Math.pow(floorScore, 0.45) * Math.pow(dpmScore, 0.4) * clearBonus * heartBonus);
};

/** All 15 Hero Red-Team Shells (restored from Adventure `redTeam.ts` — including Nathan's Axolotl Econ-Echo-Blast!). */
const RED_TEAM_SHELLS: readonly {
  id: string;
  label: string;
  fighter: CharacterName;
  weapon: string;
  relics: readonly string[];
}[] = [
  {
    id: 'axolotl-econ-echo-blast',
    label: 'Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon)',
    fighter: 'Axolotl',
    weapon: 'blast-powder',
    relics: ['high-tide', 'golden-catalyst', 'powder-purse', 'midas-debt', 'money-cannon'],
  },
  {
    id: 'crit-overdrive',
    label: 'Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner)',
    fighter: 'March Hare',
    weapon: 'sniper-lens',
    relics: ['glass-lance', 'crit-echo', 'executioners-crown'],
  },
  {
    id: 'overheal-fortress',
    label: 'Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide)',
    fighter: 'Axolotl',
    weapon: 'echo-stone',
    relics: ['heart-siphon', 'overheal-cannon', 'immortal-bloom', 'high-tide'],
  },
  {
    id: 'inferno-glass',
    label: 'Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal)',
    fighter: 'Ember Tiger',
    weapon: 'oil-canister',
    relics: ['glass-furnace', 'inferno-core', 'eternal-flame'],
  },
  {
    id: 'pure-laser-penguin',
    label: 'Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics)',
    fighter: 'Emperor Penguin',
    weapon: 'prismatic-ray',
    relics: ['northern-lights', 'optic-focus', 'pure-optics-rig'],
  },
  {
    id: 'titan-socket',
    label: 'Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil)',
    fighter: 'Cairn Turtle',
    weapon: 'mirror-shard',
    relics: ['living-mountain', 'omega-anvil'],
  },
  {
    id: 'links-coins-bombs',
    label: 'Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom)',
    fighter: 'Orange Tabby',
    weapon: 'link-stone',
    relics: ['gilded-tethers', 'powder-purse', 'shrapnel-loom'],
  },
  {
    id: 'pig-coin-looper',
    label: 'Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas)',
    fighter: 'Plump Pig',
    weapon: 'golden-goose',
    relics: ['money-cannon', 'coin-beam', 'midas-debt', 'laser-mint'],
  },
  {
    id: 'bolt-storm-capy',
    label: 'Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist)',
    fighter: 'Chill Capybara',
    weapon: 'overvolt-coil',
    relics: ['thunderhead', 'bolt-surge', 'volt-purist'],
  },
  {
    id: 'fox-blitz-echo',
    label: 'Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless)',
    fighter: 'Sly Fox',
    weapon: 'war-drum',
    relics: ['speed-sparks', 'flawless-crystal', 'silver-bullet'],
  },
  {
    id: 'panda-3slot-blast',
    label: 'Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace)',
    fighter: 'Panda',
    weapon: 'blast-powder',
    relics: ['iron-bamboo', 'glass-furnace', 'powder-purse'],
  },
  {
    id: 'platypus-bounce-cannon',
    label: 'Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin)',
    fighter: 'Crafty Platypus',
    weapon: 'chaos-shard',
    relics: ['super-ball', 'bouncer-pin', 'crit-shrapnel'],
  },
  {
    id: 'sloth-patient-crit',
    label: 'Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance)',
    fighter: 'Sleepy Sloth',
    weapon: 'sniper-lens',
    relics: ['executioners-crown', 'glass-lance', 'silver-bullet'],
  },
  {
    id: 'raccoon-9slot-luck',
    label: 'Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip)',
    fighter: 'Bandit Raccoon',
    weapon: 'blast-powder',
    relics: ['black-market', 'jackpot-crown', 'coupon-clip', 'powder-purse'],
  },
  {
    id: 'corgi-golden-holo',
    label: 'Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst)',
    fighter: 'Corgi',
    weapon: 'pinata',
    relics: ['holo-fuse', 'golden-catalyst', 'shield-mint'],
  },
  {
    id: 'monkey-mirror-marks',
    label: 'Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Glass Lance)',
    fighter: 'Monkey',
    weapon: 'crossbow-sight',
    relics: ['top-banana', 'mark-dominion', 'glass-lance'],
  },
  {
    id: 'mark-storm-monkey',
    label: 'Mark Storm (Monkey + Magnet + Mark Spread + Mark Dominion + Chain Bounty)',
    fighter: 'Monkey',
    weapon: 'magnet',
    relics: ['mark-spread', 'mark-dominion', 'chain-bounty'],
  },
  {
    id: 'sticky-bomb-corgi',
    label: 'Sticky Confetti Bomb (Corgi + Pinata + Double-Dip Sap + Candy Cannon + Confetti Nova)',
    fighter: 'Corgi',
    weapon: 'pinata',
    relics: ['double-dip-sap', 'candy-cannon', 'confetti-nova'],
  },
  {
    id: 'tiny-board-fortress',
    label: 'Tiny Board Fortress (Panda + Aegis Ward + Pressure Cooker + Bulwark Bash + Aegis Nova)',
    fighter: 'Panda',
    weapon: 'aegis-ward',
    relics: ['pressure-cooker', 'bulwark-bash', 'aegis-nova'],
  },
  {
    id: 'pinball-tether-platypus',
    label: 'Pinball Tether (Platypus + Chaos Shard + Super Ball + Kinetic Coil + Web Conductor)',
    fighter: 'Crafty Platypus',
    weapon: 'chaos-shard',
    relics: ['super-ball', 'kinetic-coil', 'web-conductor'],
  },
  {
    id: 'storm-capacitor-capy',
    label: 'Storm Capacitor (Capybara + Overvolt + Static Mint + Arc Conductor + Storm Capacitor)',
    fighter: 'Chill Capybara',
    weapon: 'overvolt-coil',
    relics: ['static-mint', 'arc-conductor', 'storm-capacitor'],
  },
];

/** Curated explosive cross-lane Relic pairs scanned for multiplicative epistasis (`pairLift / (liftA * liftB)`). */
const EPISTASIS_PAIRS: readonly { relicA: string; relicB: string; fighter: CharacterName; weapon: string }[] = [
  { relicA: 'midas-debt', relicB: 'golden-catalyst', fighter: 'Axolotl', weapon: 'echo-stone' },
  { relicA: 'midas-debt', relicB: 'powder-purse', fighter: 'Axolotl', weapon: 'blast-powder' },
  { relicA: 'midas-debt', relicB: 'money-cannon', fighter: 'Plump Pig', weapon: 'golden-goose' },
  { relicA: 'high-tide', relicB: 'golden-catalyst', fighter: 'Axolotl', weapon: 'echo-stone' },
  { relicA: 'powder-purse', relicB: 'money-cannon', fighter: 'Axolotl', weapon: 'blast-powder' },
  { relicA: 'glass-furnace', relicB: 'high-tide', fighter: 'Axolotl', weapon: 'echo-stone' },
  { relicA: 'optic-focus', relicB: 'northern-lights', fighter: 'Emperor Penguin', weapon: 'prismatic-ray' },
  { relicA: 'pure-optics-rig', relicB: 'coin-beam', fighter: 'Emperor Penguin', weapon: 'prismatic-ray' },
  { relicA: 'duplicator-mirror', relicB: 'golden-catalyst', fighter: 'Axolotl', weapon: 'echo-stone' },
  { relicA: 'flawless-crystal', relicB: 'silver-bullet', fighter: 'Sly Fox', weapon: 'war-drum' },
  { relicA: 'living-mountain', relicB: 'omega-anvil', fighter: 'Cairn Turtle', weapon: 'mirror-shard' },
  { relicA: 'bolt-surge', relicB: 'volt-purist', fighter: 'Chill Capybara', weapon: 'overvolt-coil' },
  { relicA: 'gilded-ember', relicB: 'eternal-flame', fighter: 'Ember Tiger', weapon: 'oil-canister' },
  { relicA: 'overheal-cannon', relicB: 'immortal-bloom', fighter: 'Axolotl', weapon: 'echo-stone' },
  { relicA: 'mark-dominion', relicB: 'chain-bounty', fighter: 'Monkey', weapon: 'magnet' },
  { relicA: 'candy-cannon', relicB: 'confetti-nova', fighter: 'Corgi', weapon: 'pinata' },
  { relicA: 'arc-conductor', relicB: 'storm-capacitor', fighter: 'Chill Capybara', weapon: 'overvolt-coil' },
  { relicA: 'bulwark-bash', relicB: 'aegis-nova', fighter: 'Corgi', weapon: 'aegis-ward' },
];

/** Relaxed is not audited here: its foes have no habits, and `npm run balance` says how often its players win. */
type AuditedDifficultyId = Exclude<LabDifficultyId, 'relaxed'>;
const AUDITED_DIFFICULTIES = LAB_DIFFICULTIES.filter((d): d is (typeof LAB_DIFFICULTIES)[number] & { id: AuditedDifficultyId } => d.id !== 'relaxed');

const PERSONA_CLEAR_BANDS: Readonly<
  Record<SimBotPersona, Readonly<Record<AuditedDifficultyId, readonly [number, number]>>>
> = {
  Pure1Bot: { standard: [0.75, 0.94], challenging: [0.55, 0.74], big_brain: [0.40, 0.62] },
  Dual2Bot: { standard: [0.75, 0.94], challenging: [0.55, 0.74], big_brain: [0.40, 0.62] },
  LooperBot: { standard: [0.75, 0.94], challenging: [0.55, 0.74], big_brain: [0.40, 0.62] },
  VeteranEconBot: { standard: [0.88, 1.0], challenging: [0.70, 0.92], big_brain: [0.55, 0.82] },
  ZeroRerollHumanBot: { standard: [0.60, 0.85], challenging: [0.35, 0.60], big_brain: [0.20, 0.45] },
  BlindSoupBot: { standard: [0.0, 0.18], challenging: [0.0, 0.08], big_brain: [0.0, 0.04] },
};

/**
 * Pure passive stat/multiplier/shop/refill modifiers evaluated inside `computeLabLiveStats` or shop rules
 * without emitting a dedicated `relic:<id>` damage step.
 *
 * NOTE: Survival/heal/revive (`heart-siphon`, `medic-pouch`, `link-mender`, `phoenix-feather`, `nine-lives`,
 * `tardigrade-shell`) and Deck-Craft/Sticky relics (`kintsugi-gold`, `slim-deck-blade`, `smelt-hammer`,
 * `double-dip-sap`) are intentionally EXCLUDED here so our 4-Harness Relic Evaluator proves they genuinely fire!
 */
const PASSIVE_OR_ECONOMY_RELIC_IDS = new Set([
  'piggy-bank',
  'coupon-clip',
  'lucky-bunny',
  'bone-dice',
  'duplicator-mirror',
  'cursed-hook',
  'dread-banner',
  'treasure-map',
  'master-anvil',
  'black-market',
  'clarity-lens',
  'clean-floor',
  'miracle-fertilizer',
  'harvest-scythe',
  'piggy-nest',
  'prism-chrysalis',
  'ascending-ladder',
  'color-waltz',
  'count-cadence',
  'shape-carousel',
  'five-star-genius',
  'chameleon-crown',
  'lucky-clover',
  'copper-coil',
  'prism-shard',
  'bouncer-pin',
  'sharp-whetstone',
  'trait-sculptor',
  'rainbow-focus',
  'volt-purist',
  'unique-purist',
  'heavy-purse',
  'cramped-dynamite',
  'devils-bargain',
  'flawless-crystal',
  'optic-focus',
  'midas-debt',
  'razor-links',
  'silver-bullet',
  'prism-veil',
  'pure-optics-rig',
  'glass-furnace',
  'bolt-surge',
  'jackpot-crown',
  'omega-anvil',
  'executioners-crown',
  'immortal-bloom',
  'chain-reaction',
  'iron-bamboo',
  'super-ball',
  'top-banana',
  'living-mountain',
  'loaded-dice',
  // Pure passive stat/multiplier relics among Phase-2 additions
  'target-surge',
  'pressure-cooker',
  'blood-pact',
  'tempo-engine',
  'gilded-deck',
  'aegis-nova',
]);

type RelicHarnessKind = 'combat' | 'survival_mistake' | 'shop_economy' | 'deck_craft';
interface RelicHarnessSpec {
  kind: RelicHarnessKind;
  disableShopBuys: boolean;
  disableMistakes: boolean;
  calibrationProfileId?: LabCalibrationProfileId;
  startHeartDeficit?: number;
  injectCrafts?: readonly string[];
  overrideWeaponId?: string;
  maxFloorQuick: number;
  maxFloorStd: number;
}

const SHOP_ECONOMY_RELIC_IDS = new Set([
  'midas-debt',
  'piggy-bank',
  'coupon-clip',
  'lucky-bunny',
  'dread-banner',
  'black-market',
  'duplicator-mirror',
  'cursed-hook',
  'bone-dice',
  'treasure-map',
  'master-anvil',
]);

const SURVIVAL_MISTAKE_RELIC_IDS = new Set([
  'heart-siphon',
  'medic-pouch',
  'link-mender',
  'phoenix-feather',
  'nine-lives',
  'tardigrade-shell',
  'devils-bargain',
  'flawless-crystal',
  'blood-pact',
]);

const relicHarnessFor = (relicId: string): RelicHarnessSpec => {
  if (SURVIVAL_MISTAKE_RELIC_IDS.has(relicId)) {
    const isRevive = relicId === 'phoenix-feather' || relicId === 'nine-lives';
    const isHealOrLowHp =
      relicId === 'heart-siphon' ||
      relicId === 'medic-pouch' ||
      relicId === 'link-mender' ||
      relicId === 'devils-bargain' ||
      relicId === 'blood-pact';
    return {
      kind: 'survival_mistake',
      disableShopBuys: true,
      disableMistakes: false,
      calibrationProfileId: relicId === 'flawless-crystal' ? 'calibrated_human' : 'fast_sloppy',
      startHeartDeficit: isRevive ? 10 : isHealOrLowHp ? 2 : 0,
      maxFloorQuick: 4,
      maxFloorStd: 5,
    };
  }
  if (SHOP_ECONOMY_RELIC_IDS.has(relicId)) {
    return {
      kind: 'shop_economy',
      disableShopBuys: false,
      disableMistakes: true,
      maxFloorQuick: 5,
      maxFloorStd: 6,
    };
  }
  if (relicId === 'kintsugi-gold') {
    return {
      kind: 'deck_craft',
      disableShopBuys: true,
      disableMistakes: true,
      injectCrafts: ['craft-glass-6'],
      maxFloorQuick: 4,
      maxFloorStd: 5,
    };
  }
  if (relicId === 'slim-deck-blade') {
    return {
      kind: 'deck_craft',
      disableShopBuys: true,
      disableMistakes: true,
      injectCrafts: ['craft-remove-5', 'craft-remove-5'],
      maxFloorQuick: 4,
      maxFloorStd: 5,
    };
  }
  if (relicId === 'smelt-hammer') {
    return {
      kind: 'deck_craft',
      disableShopBuys: true,
      disableMistakes: true,
      injectCrafts: ['craft-steel-2'],
      overrideWeaponId: 'blast-powder',
      maxFloorQuick: 4,
      maxFloorStd: 5,
    };
  }
  if (relicId === 'gilded-deck') {
    return {
      kind: 'deck_craft',
      disableShopBuys: true,
      disableMistakes: true,
      injectCrafts: ['craft-glass-6', 'craft-gold-4'],
      maxFloorQuick: 4,
      maxFloorStd: 5,
    };
  }
  if (
    relicId === 'amber-hammer' ||
    relicId === 'double-dip-sap' ||
    relicId === 'sticky-shrapnel' ||
    relicId === 'candy-cannon' ||
    relicId === 'tar-detonator' ||
    relicId === 'confetti-nova'
  ) {
    return {
      kind: 'deck_craft',
      disableShopBuys: true,
      disableMistakes: true,
      injectCrafts: ['craft-sticky-7'],
      overrideWeaponId: 'pinata',
      maxFloorQuick: 4,
      maxFloorStd: 5,
    };
  }
  return {
    kind: 'combat',
    disableShopBuys: true,
    disableMistakes: true,
    maxFloorQuick: 4,
    maxFloorStd: 5,
  };
};

const isBlowoutFloor = (fl: SimRunResult['floors'][number]): boolean =>
  fl.won &&
  (fl.floor === LAB_FINAL_FLOOR
    ? fl.matches <= SUMMIT_EXPERIENCE_TARGETS.blowoutMaxSets ||
      fl.timeLeftShare > SUMMIT_EXPERIENCE_TARGETS.blowoutClockLeftShare
    : fl.matches <= 2 || (fl.floor >= 3 && fl.timeLeftShare > 0.72));

const isNailBiterFloor = (fl: SimRunResult['floors'][number]): boolean =>
  fl.won &&
  (fl.timeLeftShare <= SUMMIT_EXPERIENCE_TARGETS.nailBiterClockLeftShare ||
    fl.heartsLeft <= SUMMIT_EXPERIENCE_TARGETS.nailBiterHeartsLeft);

const PACE_PROFILE_MAP: Readonly<
  Record<ArchetypePace, { persona: SimBotPersona; calibrationProfileId: LabCalibrationProfileId }>
> = {
  slow: { persona: 'Pure1Bot', calibrationProfileId: 'slow_accurate' },
  average: { persona: 'Pure1Bot', calibrationProfileId: 'calibrated_human' },
  fast: { persona: 'VeteranEconBot', calibrationProfileId: 'veteran_expert' },
};

const HEADLINE_PACE_ARCHETYPES = new Set<LabArchetypeId>([
  'lasers',
  'explosions',
  'bolts',
  'marks',
  'pinata_sticky',
  'deck_craft',
]);

const evaluateArchetypeMatrix = (
  mode: BalanceMode,
  seedOffset: number
): { rows: ArchetypeBalanceRow[]; climbs: number } => {
  const seedsPerCell = mode === 'quick' ? 4 : mode === 'marathon' ? 20 : mode === 'deep' ? 12 : 8;
  const slices: readonly { diff: LabDifficultyId; pace: ArchetypePace; onlyHeadline?: boolean }[] =
    mode === 'quick'
      ? [
          { diff: 'standard', pace: 'average' },
          { diff: 'standard', pace: 'slow', onlyHeadline: true },
          { diff: 'standard', pace: 'fast', onlyHeadline: true },
        ]
      : mode === 'standard'
        ? [
            { diff: 'standard', pace: 'average' },
            { diff: 'standard', pace: 'slow' },
            { diff: 'standard', pace: 'fast' },
            { diff: 'challenging', pace: 'average' },
            { diff: 'big_brain', pace: 'average' },
          ]
        : [
            { diff: 'standard', pace: 'slow' },
            { diff: 'standard', pace: 'average' },
            { diff: 'standard', pace: 'fast' },
            { diff: 'challenging', pace: 'slow' },
            { diff: 'challenging', pace: 'average' },
            { diff: 'challenging', pace: 'fast' },
            { diff: 'big_brain', pace: 'slow' },
            { diff: 'big_brain', pace: 'average' },
            { diff: 'big_brain', pace: 'fast' },
          ];

  let climbs = 0;
  const rows: ArchetypeBalanceRow[] = [];

  for (let slIdx = 0; slIdx < slices.length; slIdx++) {
    const { diff, pace, onlyHeadline } = slices[slIdx];
    const paceSpec = PACE_PROFILE_MAP[pace];
    const targetSpecs: readonly LabArchetypeSpec[] = onlyHeadline
      ? LAB_ARCHETYPE_MANIFEST.filter(a => HEADLINE_PACE_ARCHETYPES.has(a.id))
      : LAB_ARCHETYPE_MANIFEST;

    const rawSlice: (Omit<ArchetypeBalanceRow, 'powerMult' | 'status'>)[] = [];

    for (let aIdx = 0; aIdx < targetSpecs.length; aIdx++) {
      const spec = targetSpecs[aIdx];
      const ceilingRuns: SimRunResult[] = [];
      const nativeRuns: SimRunResult[] = [];
      const pivotRuns: SimRunResult[] = [];
      const unanchoredRuns: SimRunResult[] = [];

      for (let s = 0; s < seedsPerCell; s++) {
        const seed = 82000 + seedOffset + slIdx * 4001 + aIdx * 131 + s * 29;
        ceilingRuns.push(
          simulateSummitPeakRun(NEUTRAL_SIM_FIGHTER, seed, {
            maxFloor: LAB_FINAL_FLOOR,
            difficulty: diff,
            persona: paceSpec.persona,
            calibrationProfileId: paceSpec.calibrationProfileId,
            archetypeId: spec.id,
            neutralHero: true,
            requiredTraitAnchor: spec.requiredTrait,
            replaceStarterWeapons: spec.coreWeapons,
            extraRelicIds: spec.ceilingRelics,
            injectCrafts: spec.ceilingCrafts,
          })
        );
        nativeRuns.push(
          simulateSummitPeakRun(spec.nativeHeroes[s % spec.nativeHeroes.length], seed, {
            maxFloor: LAB_FINAL_FLOOR,
            difficulty: diff,
            persona: paceSpec.persona,
            calibrationProfileId: paceSpec.calibrationProfileId,
            archetypeId: spec.id,
          })
        );
        pivotRuns.push(
          simulateSummitPeakRun(NEUTRAL_SIM_FIGHTER, seed, {
            maxFloor: LAB_FINAL_FLOOR,
            difficulty: diff,
            persona: paceSpec.persona,
            calibrationProfileId: paceSpec.calibrationProfileId,
            archetypeId: spec.id,
            neutralHero: true,
            requiredTraitAnchor: spec.requiredTrait,
            replaceStarterWeapons: spec.coreWeapons,
          })
        );
        climbs += 3;

        if (spec.requiredTrait) {
          unanchoredRuns.push(
            simulateSummitPeakRun(NEUTRAL_SIM_FIGHTER, seed, {
              maxFloor: LAB_FINAL_FLOOR,
              difficulty: diff,
              persona: paceSpec.persona,
              calibrationProfileId: paceSpec.calibrationProfileId,
              archetypeId: spec.id,
              neutralHero: true,
              replaceStarterWeapons: spec.coreWeapons,
            })
          );
          climbs += 1;
        }
      }

      const ceilingClearRate = round2(avg(ceilingRuns.map(r => (r.clearedMainClimb ? 1 : 0))));
      const naturalNativeClearRate = round2(avg(nativeRuns.map(r => (r.clearedMainClimb ? 1 : 0))));
      const naturalPivotClearRate = round2(avg(pivotRuns.map(r => (r.clearedMainClimb ? 1 : 0))));
      const unanchoredPivotClearRate =
        unanchoredRuns.length > 0
          ? round2(avg(unanchoredRuns.map(r => (r.clearedMainClimb ? 1 : 0))))
          : undefined;
      const reachabilityGapPts = round1((ceilingClearRate - naturalNativeClearRate) * 100);

      const naturalRuns = [...nativeRuns, ...pivotRuns];
      const f1SetDmgs = naturalRuns.flatMap(r => r.floors.filter(f => f.floor === 1).map(f => f.avgDamagePerSet));
      const natF6Floors = naturalRuns.flatMap(r => r.floors.filter(f => f.floor === LAB_FINAL_FLOOR));
      const f6Pool =
        natF6Floors.length > 0
          ? natF6Floors
          : ceilingRuns.flatMap(r => r.floors.filter(f => f.floor === LAB_FINAL_FLOOR));
      const f6Dpms = f6Pool.map(f => (f.durationMs > 0 ? Math.round((f.damageDealt / f.durationMs) * 60_000) : 0));
      const f6Won = f6Pool.filter(f => f.won);
      const natWonMidLate = naturalRuns.flatMap(r => r.floors.filter(f => f.won && f.floor >= 3));

      const f1MedianDmgPerSet = Math.round(median(f1SetDmgs));
      const f6MedianDmgPerSet = Math.round(median(f6Pool.map(f => f.avgDamagePerSet)));
      const scalingSlope = round2(f6MedianDmgPerSet / Math.max(1, f1MedianDmgPerSet));
      const compositePower = 0.5 * avg(ceilingRuns.map(scoreRun)) + 0.5 * avg(nativeRuns.map(scoreRun));

      rawSlice.push({
        archetypeId: spec.id,
        name: spec.name,
        difficulty: diff,
        pace,
        ceilingClearRate,
        naturalNativeClearRate,
        naturalPivotClearRate,
        ...(unanchoredPivotClearRate !== undefined ? { unanchoredPivotClearRate } : {}),
        reachabilityGapPts,
        f1MedianDmgPerSet,
        f6MedianDmgPerSet,
        scalingSlope,
        f6DpmP10: Math.round(percentile(f6Dpms, 0.1)),
        f6DpmP50: Math.round(percentile(f6Dpms, 0.5)),
        f6DpmP90: Math.round(percentile(f6Dpms, 0.9)),
        avgBossSets: f6Won.length > 0 ? round1(avg(f6Won.map(f => f.matches))) : 0,
        avgWinClockLeftPct:
          natWonMidLate.length > 0 ? Math.round(avg(natWonMidLate.map(f => f.timeLeftShare)) * 100) : 0,
        blowoutRate:
          natWonMidLate.length > 0
            ? round2(natWonMidLate.filter(isBlowoutFloor).length / natWonMidLate.length)
            : 0,
        compositePower,
      });
    }

    const minPower = Math.max(0.05, Math.min(...rawSlice.map(r => r.compositePower)));
    const medPower = Math.max(0.05, median(rawSlice.map(r => r.compositePower)));
    const ceilMin =
      diff === 'standard'
        ? pace === 'slow'
          ? 0.55
          : pace === 'fast'
            ? 0.85
            : 0.75
        : diff === 'challenging'
          ? pace === 'slow'
            ? 0.30
            : pace === 'fast'
              ? 0.65
              : 0.50
          : pace === 'slow'
            ? 0.20
            : pace === 'fast'
              ? 0.50
              : 0.35;

    for (const r of rawSlice) {
      const powerMult = round2(r.compositePower / minPower);
      const status: ArchetypeBalanceRow['status'] =
        r.ceilingClearRate < ceilMin || r.compositePower < medPower * 0.75
          ? 'SCALING_STARVED'
          : r.ceilingClearRate >= ceilMin &&
              r.naturalNativeClearRate < ceilMin &&
              r.reachabilityGapPts > 18
            ? 'SHOP_STARVED'
            : powerMult > 1.40 ||
                (r.avgBossSets > 0 && r.avgBossSets < 4.0) ||
                (diff === 'standard' && pace === 'average' && r.blowoutRate > 0.25)
              ? 'RUNAWAY_OP'
              : 'OK';
      rows.push({
        ...r,
        compositePower: round2(r.compositePower),
        powerMult,
        status,
      });
    }
  }

  return { rows, climbs };
};

/** Fast Gate B + Gate C runner (`--archetypes-only`, ~12–15s in quick mode) for Phase-3 inner-loop tuning. */
export const runArchetypesOnlyAudit = (
  mode: BalanceMode = 'quick',
  opts: BalanceAuditOptions = {}
): ArchetypeAuditResult => {
  const seedOffset = opts.seedOffset ?? 0;
  const runsPerCell =
    opts.runsPerCell ?? (mode === 'quick' ? 200 : mode === 'standard' ? 400 : mode === 'deep' ? 500 : 1000);
  const shopReachability = runShopReachabilityAudit({ runsPerCell, seedOffset });
  const { rows: archetypeMatrix, climbs } = evaluateArchetypeMatrix(mode, seedOffset);
  const stdAvg = archetypeMatrix.filter(r => r.difficulty === 'standard' && r.pace === 'average');
  const topBottomRatio = stdAvg.length > 0 ? round2(Math.max(...stdAvg.map(r => r.powerMult))) : 1;
  return {
    mode,
    generatedAt: new Date().toISOString(),
    seedOffset,
    totalSimulatedClimbs: climbs,
    shopReachability,
    archetypeMatrix,
    topBottomRatio,
    scalingStarved: stdAvg.filter(r => r.status === 'SCALING_STARVED').map(r => r.archetypeId),
    shopStarved: stdAvg.filter(r => r.status === 'SHOP_STARVED').map(r => r.archetypeId),
    runawayOp: stdAvg.filter(r => r.status === 'RUNAWAY_OP').map(r => r.archetypeId),
  };
};

export const formatArchetypeMatrixMarkdown = (rows: readonly ArchetypeBalanceRow[]): string => {
  const lines: string[] = [
    '## Gate C — 14-Archetype Paired Ceiling vs Natural-Shop Matrix',
    '',
    '| Diff / Pace | Archetype | Power | Ceil % | Native % | Pivot % | Gap | Unanch % | F1→F6 Slope | F6 DPM (p10/p50/p90) | Boss Sets | Clock % | Status |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---|',
    ...rows.map(
      r =>
        `| ${r.difficulty}/${r.pace} | ${r.name} | **${r.powerMult.toFixed(2)}×** | ${Math.round(r.ceilingClearRate * 100)}% | ${Math.round(r.naturalNativeClearRate * 100)}% | ${Math.round(r.naturalPivotClearRate * 100)}% | ${r.reachabilityGapPts > 0 ? `+${r.reachabilityGapPts}` : r.reachabilityGapPts}pt | ${r.unanchoredPivotClearRate !== undefined ? `${Math.round(r.unanchoredPivotClearRate * 100)}%` : '—'} | ${r.f1MedianDmgPerSet}→${r.f6MedianDmgPerSet} (${r.scalingSlope.toFixed(1)}×) | ${r.f6DpmP10}/${r.f6DpmP50}/${r.f6DpmP90} | ${r.avgBossSets.toFixed(1)} | ${r.avgWinClockLeftPct}% | **${r.status}** |`
    ),
    '',
  ];
  return lines.join('\n');
};

export const formatArchetypesOnlyMarkdown = (res: ArchetypeAuditResult): string =>
  [
    `# Summit Peak Gate B + Gate C Archetype Audit (${res.mode})`,
    '',
    `Generated: ${res.generatedAt} · Seed Offset: ${res.seedOffset} · Simulated Climbs: **${res.totalSimulatedClimbs}** · Std Avg Top/Bottom Ratio: **${res.topBottomRatio.toFixed(2)}×**`,
    '',
    formatShopReachabilityMarkdown(res.shopReachability),
    formatArchetypeMatrixMarkdown(res.archetypeMatrix),
  ].join('\n');

export const runSummitPeakBalanceAudit = (
  mode: BalanceMode = 'standard',
  opts: BalanceAuditOptions = {}
): SummitPeakBalanceReport => {
  const seedOffset = opts.seedOffset ?? 0;
  // Careful mode sizing: quick <= 25s, standard ~55s, deep ~130s, marathon ~18,000+ climbs!
  const gauntletSeedsByDiff: Record<AuditedDifficultyId, number> =
    mode === 'quick'
      ? { standard: 1, challenging: 1, big_brain: 1 }
      : mode === 'marathon'
        ? { standard: 24, challenging: 18, big_brain: 18 } // 15×6×60 = 5,400 gauntlet climbs!
        : mode === 'deep'
          ? { standard: 6, challenging: 5, big_brain: 5 }
          : { standard: 3, challenging: 2, big_brain: 2 };

  const ablationSeedsPerHero = mode === 'quick' ? 1 : mode === 'marathon' ? 16 : mode === 'deep' ? 8 : 3;
  const weaponSeeds = mode === 'quick' ? 2 : mode === 'marathon' ? 12 : mode === 'deep' ? 6 : 4;
  const relicSeeds = mode === 'quick' ? 2 : mode === 'marathon' ? 12 : mode === 'deep' ? 6 : 3;
  const unionLimit = mode === 'quick' ? 8 : LAB_WEAPON_UNIONS.length;
  const unionSeeds = mode === 'quick' ? 1 : mode === 'marathon' ? 8 : mode === 'deep' ? 4 : 2;
  const redTeamSeeds = mode === 'quick' ? 2 : mode === 'marathon' ? 16 : mode === 'deep' ? 6 : 4;
  const runawayTrials = mode === 'quick' ? 24 : mode === 'marathon' ? 800 : mode === 'deep' ? 300 : 80;
  const archetypeSeedsPerHero = mode === 'quick' ? 1 : mode === 'marathon' ? 10 : mode === 'deep' ? 3 : 2;
  const epistasisSeeds = mode === 'quick' ? 1 : mode === 'marathon' ? 8 : mode === 'deep' ? 3 : 2;
  const shopReachRunsPerCell =
    opts.runsPerCell ?? (mode === 'quick' ? 120 : mode === 'standard' ? 300 : mode === 'deep' ? 500 : 1000);

  let totalSimulatedClimbs = 0;

  // ── PILLAR 3 + PILLAR 1: 15 Heroes × 3 Difficulties × 6 Personas Gauntlet ─
  const allGauntletRuns: SimRunResult[] = [];
  const floorBuckets = new Map<
    string,
    {
      difficulty: LabDifficultyId;
      floor: number;
      wins: number;
      attempts: number;
      matches: number[];
      winSets: number[];
      durations: number[];
      dmgPerSet: number[];
      timeShares: number[];
      winTimeShares: number[];
      blowouts: number;
      nailBiters: number;
      bigChains: number[];
    }
  >();

  // Direct source damage tracker across focused runs (for Single-Relic Dominance check)
  const focusedSourceDamage: Record<string, number> = {};
  let focusedTotalSourceDamage = 0;

  for (const diffDef of AUDITED_DIFFICULTIES) {
    const diff = diffDef.id;
    const seedsCount = gauntletSeedsByDiff[diff];
    for (const persona of ALL_SIM_PERSONAS) {
      for (let fIdx = 0; fIdx < LAB_FIGHTER_PASSIVES.length; fIdx++) {
        const fp = LAB_FIGHTER_PASSIVES[fIdx];
        for (let s = 0; s < seedsCount; s++) {
          const seed =
            1000 +
            seedOffset +
            fIdx * 97 +
            s * 31 +
            (diff === 'challenging' ? 4001 : diff === 'big_brain' ? 8009 : 0);
          const r = simulateSummitPeakRun(fp.fighter, seed, {
            maxFloor: LAB_FINAL_FLOOR,
            persona,
            difficulty: diff,
          });
          totalSimulatedClimbs += 1;
          allGauntletRuns.push(r);

          if (persona === 'Pure1Bot' || persona === 'Dual2Bot' || persona === 'LooperBot') {
            for (const [k, dmg] of Object.entries(r.sourceDamage)) {
              if (!Number.isFinite(dmg) || dmg <= 0) continue;
              focusedSourceDamage[k] = (focusedSourceDamage[k] ?? 0) + dmg;
              focusedTotalSourceDamage += dmg;
            }
            for (const fl of r.floors) {
              const key = `${diff}:${fl.floor}`;
              const b = floorBuckets.get(key) ?? {
                difficulty: diff,
                floor: fl.floor,
                wins: 0,
                attempts: 0,
                matches: [],
                winSets: [],
                durations: [],
                dmgPerSet: [],
                timeShares: [],
                winTimeShares: [],
                blowouts: 0,
                nailBiters: 0,
                bigChains: [],
              };
              b.attempts += 1;
              if (fl.won) {
                b.wins += 1;
                b.winSets.push(fl.matches);
                b.winTimeShares.push(fl.timeLeftShare);
                if (isBlowoutFloor(fl)) b.blowouts += 1;
                if (isNailBiterFloor(fl)) b.nailBiters += 1;
              }
              b.matches.push(fl.matches);
              b.durations.push(fl.durationMs / 1000);
              b.dmgPerSet.push(fl.avgDamagePerSet);
              b.timeShares.push(fl.timeLeftShare);
              b.bigChains.push(fl.biggestChainDamage);
              floorBuckets.set(key, b);
            }
          }
        }
      }
    }
  }

  // ── HONEST PILLAR 4 + PILLAR 1: Independent-Seed Multi-Persona Human Parity Gauntlet ──
  // Truly independent seeds across ALL 15 heroes × ALL 3 difficulties × ALL 3 human personas
  // (`calibrated_human`, `zero_reroll_casual`, `slow_accurate`) + Sane-vs-Aggressive Tabby!
  const calHumanSeedsByDiff: Record<AuditedDifficultyId, number> =
    mode === 'quick'
      ? { standard: 8, challenging: 4, big_brain: 4 }
      : mode === 'marathon'
        ? { standard: 80, challenging: 32, big_brain: 32 }
        : mode === 'deep'
          ? { standard: 64, challenging: 24, big_brain: 24 }
          : { standard: 24, challenging: 12, big_brain: 12 };

  const secondaryHumanSeedsByDiff: Record<AuditedDifficultyId, number> =
    mode === 'quick'
      ? { standard: 4, challenging: 2, big_brain: 2 }
      : mode === 'marathon'
        ? { standard: 32, challenging: 16, big_brain: 16 }
        : mode === 'deep'
          ? { standard: 24, challenging: 12, big_brain: 12 }
          : { standard: 12, challenging: 6, big_brain: 6 };

  type HumanCalProfileId = 'calibrated_human' | 'zero_reroll_casual' | 'slow_accurate';
  const humanParityRuns: Record<HumanCalProfileId, SimRunResult[]> = {
    calibrated_human: [],
    zero_reroll_casual: [],
    slow_accurate: [],
  };

  const makeCalSampleAcc = () => ({
    findTimesByTraits: { 2: [] as number[], 3: [] as number[], 4: [] as number[] },
    totalSets: 0,
    totalMistakes: 0,
    totalHintedMatches: 0,
  });
  const calAccByProfile: Record<HumanCalProfileId, ReturnType<typeof makeCalSampleAcc>> = {
    calibrated_human: makeCalSampleAcc(),
    zero_reroll_casual: makeCalSampleAcc(),
    slow_accurate: makeCalSampleAcc(),
  };
  const pushCalSample = (pid: HumanCalProfileId, r: SimRunResult) => {
    const acc = calAccByProfile[pid];
    acc.findTimesByTraits[2].push(...r.findTimesByTraits[2]);
    acc.findTimesByTraits[3].push(...r.findTimesByTraits[3]);
    acc.findTimesByTraits[4].push(...r.findTimesByTraits[4]);
    acc.totalSets += r.totalMatches;
    acc.totalMistakes += r.totalMistakes;
    acc.totalHintedMatches += r.totalHintedMatches;
  };

  const diffSeedStride = (d: LabDifficultyId): number =>
    d === 'standard' ? 0 : d === 'challenging' ? 30_000 : 60_000;

  for (const diffDef of AUDITED_DIFFICULTIES) {
    const diff = diffDef.id;
    const dOff = diffSeedStride(diff);
    const nCal = calHumanSeedsByDiff[diff];
    const nSec = secondaryHumanSeedsByDiff[diff];

    for (let fIdx = 0; fIdx < LAB_FIGHTER_PASSIVES.length; fIdx++) {
      const fp = LAB_FIGHTER_PASSIVES[fIdx];
      // 1. The typical player, measured from real fights and Shops (`styles.ts`): the same one `npm run balance` uses.
      for (let s = 0; s < nCal; s++) {
        const seed = 100_000 + seedOffset + dOff + fIdx * 1009 + s * 37;
        const r = simulateSummitPeakRun(fp.fighter, seed, {
          maxFloor: LAB_FINAL_FLOOR,
          ...configForStyle(playStyle('typical'), s),
          difficulty: diff,
        });
        totalSimulatedClimbs += 1;
        humanParityRuns.calibrated_human.push(r);
        pushCalSample('calibrated_human', r);
      }
      // 2. Zero-Reroll Casual (strictly independent seeds!)
      for (let s = 0; s < nSec; s++) {
        const seed = 200_000 + seedOffset + dOff + fIdx * 1009 + s * 41;
        const r = simulateSummitPeakRun(fp.fighter, seed, {
          maxFloor: LAB_FINAL_FLOOR,
          persona: 'ZeroRerollHumanBot',
          calibrationProfileId: 'zero_reroll_casual',
          difficulty: diff,
        });
        totalSimulatedClimbs += 1;
        humanParityRuns.zero_reroll_casual.push(r);
        pushCalSample('zero_reroll_casual', r);
      }
      // 3. The slow player of `styles.ts`
      for (let s = 0; s < nSec; s++) {
        const seed = 300_000 + seedOffset + dOff + fIdx * 1009 + s * 43;
        const r = simulateSummitPeakRun(fp.fighter, seed, {
          maxFloor: LAB_FINAL_FLOOR,
          ...configForStyle(playStyle('slow'), s),
          difficulty: diff,
        });
        totalSimulatedClimbs += 1;
        humanParityRuns.slow_accurate.push(r);
        pushCalSample('slow_accurate', r);
      }
    }
  }

  // Aggressive Orange Tabby (`<= 7` Hearts) comparison cohort alongside default Sane-Heart Tabby (`<= 3` Hearts)!
  const tabbyAggressiveRuns: SimRunResult[] = [];
  for (let s = 0; s < calHumanSeedsByDiff.standard; s++) {
    const seed = 400_000 + seedOffset + s * 53;
    tabbyAggressiveRuns.push(
      simulateSummitPeakRun('Orange Tabby', seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: s % 2 === 0 ? 'Dual2Bot' : 'Pure1Bot',
        calibrationProfileId: 'calibrated_human',
        maxBloodHeartsSpent: 7,
        difficulty: 'standard',
      })
    );
    totalSimulatedClimbs += 1;
  }

  // Pillar 1 Calibration Drift Report across ALL 3 human personas (`<= 10%` in std/deep, `<= 12%` in quick)!
  const calibrationDriftCap = mode === 'quick' ? 12 : 10;
  const calibration = evaluateMultiProfileCalibrationDrift(
    calAccByProfile as Record<HumanCalProfileId, CalibrationSampleSummary>,
    calibrationDriftCap
  );
  void evaluateCalibrationDrift;

  // Build 6-Persona × 3-Difficulty Matrix (including experience clock-left, blowout & nail-biter metrics!)
  const personaMatrix: PersonaDifficultyRow[] = [];
  for (const diffDef of AUDITED_DIFFICULTIES) {
    const diff = diffDef.id;
    for (const persona of ALL_SIM_PERSONAS) {
      const subset = allGauntletRuns.filter(r => r.difficulty === diff && r.persona === persona);
      const clearRate = round2(avg(subset.map(r => (r.clearedMainClimb ? 1 : 0))));
      const f6Floors = subset.flatMap(r => r.floors.filter(fl => fl.floor === LAB_FINAL_FLOOR));
      const f6Won = f6Floors.filter(fl => fl.won);
      const allFloors = subset.flatMap(r => r.floors);
      const wonMidLate = allFloors.filter(fl => fl.won && fl.floor >= 3);
      const wonAll = allFloors.filter(fl => fl.won);
      const [minC, maxC] = PERSONA_CLEAR_BANDS[persona][diff];
      personaMatrix.push({
        persona,
        difficulty: diff,
        runs: subset.length,
        clearRate,
        avgFloorsCleared: round2(avg(subset.map(r => r.floorsCleared))),
        avgF6DmgPerSet: Math.round(avg(f6Floors.map(fl => fl.avgDamagePerSet))),
        avgF6Sets: f6Won.length > 0 ? round1(avg(f6Won.map(fl => fl.matches))) : 0,
        avgFightDurationSec: round1(avg(allFloors.map(fl => fl.durationMs / 1000))),
        avgWinClockLeftPct: wonMidLate.length > 0 ? Math.round(avg(wonMidLate.map(fl => fl.timeLeftShare)) * 100) : wonAll.length > 0 ? Math.round(avg(wonAll.map(fl => fl.timeLeftShare)) * 100) : 0,
        blowoutRate: wonMidLate.length > 0 ? round2(wonMidLate.filter(isBlowoutFloor).length / wonMidLate.length) : 0,
        nailBiterRate: wonMidLate.length > 0 ? round2(wonMidLate.filter(isNailBiterFloor).length / wonMidLate.length) : 0,
        avgUnspentCoinPct: round1(avg(subset.map(r => r.unspentCoinShare * 100))),
        avgHintsUsed: round2(avg(subset.map(r => r.totalHintsUsed))),
        avgMistakes: round2(avg(subset.map(r => r.totalMistakes))),
        avgCraftActions: round2(avg(subset.map(r => r.craftActionsUsed))),
        avgUnionsFused: round2(avg(subset.map(r => r.unionsFused))),
        targetMinClear: minC,
        targetMaxClear: maxC,
        withinTarget: clearRate >= minC && clearRate <= maxC,
      });
    }
  }

  const getRow = (p: SimBotPersona, d: LabDifficultyId) =>
    personaMatrix.find(r => r.persona === p && r.difficulty === d)!;

  const spreadOf = (d: LabDifficultyId): number => {
    const vals = (['Pure1Bot', 'Dual2Bot', 'LooperBot'] as const).map(p => getRow(p, d).clearRate * 100);
    return round1(Math.max(...vals) - Math.min(...vals));
  };

  const standardSpreadPts = spreadOf('standard');
  const challengingSpreadPts = spreadOf('challenging');
  const bigBrainSpreadPts = spreadOf('big_brain');
  const blindStd = getRow('BlindSoupBot', 'standard');
  const zeroStd = getRow('ZeroRerollHumanBot', 'standard');

  const multiPathParity: MultiPathParitySummary = {
    standardClearByPath: {
      Pure1Bot: getRow('Pure1Bot', 'standard').clearRate,
      Dual2Bot: getRow('Dual2Bot', 'standard').clearRate,
      LooperBot: getRow('LooperBot', 'standard').clearRate,
    },
    standardSpreadPts,
    challengingSpreadPts,
    bigBrainSpreadPts,
    maxAllowedSpreadPts: 12,
    parityPassed: standardSpreadPts <= 12,
    blindSoupStandardClear: blindStd.clearRate,
    blindSoupF6AvgDmg: blindStd.avgF6DmgPerSet,
    blindSoupPassed: blindStd.clearRate < 0.25,
    zeroRerollStandardClear: zeroStd.clearRate,
    zeroRerollUnspentCoinPct: zeroStd.avgUnspentCoinPct,
  };

  // ── HONEST 15-HERO PARITY GRADING (REAL Clear % + Wilson 95% CI + F1–F6 Death Curves!) ──
  const rawFighters = LAB_FIGHTER_PASSIVES.map(fp => {
    const pick = (pid: HumanCalProfileId, diff: LabDifficultyId) =>
      humanParityRuns[pid].filter(r => r.fighter === fp.fighter && r.difficulty === diff);

    const calStd = pick('calibrated_human', 'standard');
    const calChal = pick('calibrated_human', 'challenging');
    const calBB = pick('calibrated_human', 'big_brain');
    const zeroStd = pick('zero_reroll_casual', 'standard');
    const zeroChal = pick('zero_reroll_casual', 'challenging');
    const zeroBB = pick('zero_reroll_casual', 'big_brain');
    const slowStd = pick('slow_accurate', 'standard');
    const slowChal = pick('slow_accurate', 'challenging');
    const slowBB = pick('slow_accurate', 'big_brain');

    const ciOf = (runs: readonly SimRunResult[]) =>
      wilsonCI95(runs.filter(r => r.clearedMainClimb).length, runs.length);

    const clearRateCI = ciOf(calStd);
    const challengingClearRateCI = ciOf(calChal);
    const bigBrainClearRateCI = ciOf(calBB);

    const zeroRerollStdClearRate = round2(avg(zeroStd.map(r => (r.clearedMainClimb ? 1 : 0))));
    const zeroRerollChalClearRate = round2(avg(zeroChal.map(r => (r.clearedMainClimb ? 1 : 0))));
    const zeroRerollBBClearRate = round2(avg(zeroBB.map(r => (r.clearedMainClimb ? 1 : 0))));
    const slowAccurateStdClearRate = round2(avg(slowStd.map(r => (r.clearedMainClimb ? 1 : 0))));
    const slowAccurateChalClearRate = round2(avg(slowChal.map(r => (r.clearedMainClimb ? 1 : 0))));
    const slowAccurateBBClearRate = round2(avg(slowBB.map(r => (r.clearedMainClimb ? 1 : 0))));

    // Per-hero F1–F6 death curve & timeout vs heart-loss split on `calibrated_human` Standard!
    const deathFloorCounts: Record<1 | 2 | 3 | 4 | 5 | 6, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    let timeoutDeaths = 0;
    let heartDeaths = 0;
    const hintsUnusedOnLoss: number[] = [];
    let s4ZeroSum = 0;
    let boardSum = 0;

    for (const r of calStd) {
      s4ZeroSum += r.s4ZeroBoards;
      boardSum += r.totalBoards;
      if (!r.clearedMainClimb) {
        const lf = Math.max(1, Math.min(6, r.lossFloor ?? r.maxFloorReached)) as 1 | 2 | 3 | 4 | 5 | 6;
        deathFloorCounts[lf] += 1;
        if (r.lossReason === 'heart_loss') heartDeaths += 1;
        else timeoutDeaths += 1;
        hintsUnusedOnLoss.push(r.hintsLeftAtEnd);
      }
    }
    const nCalStd = Math.max(1, calStd.length);
    const deathFloorRates: Record<1 | 2 | 3 | 4 | 5 | 6, number> = {
      1: round2(deathFloorCounts[1] / nCalStd),
      2: round2(deathFloorCounts[2] / nCalStd),
      3: round2(deathFloorCounts[3] / nCalStd),
      4: round2(deathFloorCounts[4] / nCalStd),
      5: round2(deathFloorCounts[5] / nCalStd),
      6: round2(deathFloorCounts[6] / nCalStd),
    };
    const totalDeaths = timeoutDeaths + heartDeaths;

    const f6Floors = calStd.flatMap(r => r.floors.filter(f => f.floor === LAB_FINAL_FLOOR));
    const f6WonMatches = f6Floors.filter(f => f.won).map(f => f.matches);
    const allFloors = calStd.flatMap(r => r.floors);

    const clearRate = round2(clearRateCI.rate);
    const challengingClearRate = round2(challengingClearRateCI.rate);
    const bigBrainClearRate = round2(bigBrainClearRateCI.rate);
    const humanCompositeClearRate = round3(
      0.40 * clearRateCI.rate +
        0.15 * slowAccurateStdClearRate +
        0.15 * zeroRerollStdClearRate +
        0.18 * challengingClearRateCI.rate +
        0.12 * bigBrainClearRateCI.rate
    );
    const compositePower = avg(calStd.map(scoreRun));

    return {
      fighter: fp.fighter,
      badge: fp.badge,
      clearRate,
      clearRateCI,
      challengingClearRate,
      challengingClearRateCI,
      bigBrainClearRate,
      bigBrainClearRateCI,
      zeroRerollStdClearRate,
      zeroRerollChalClearRate,
      zeroRerollBBClearRate,
      slowAccurateStdClearRate,
      slowAccurateChalClearRate,
      slowAccurateBBClearRate,
      humanCompositeClearRate,
      deathFloorCounts,
      deathFloorRates,
      timeoutDeaths,
      heartDeaths,
      timeoutDeathShare: totalDeaths > 0 ? round2(timeoutDeaths / totalDeaths) : 0,
      avgHintsUnusedOnLoss: hintsUnusedOnLoss.length > 0 ? round2(avg(hintsUnusedOnLoss)) : 0,
      s4ZeroBoardRate: boardSum > 0 ? round3(s4ZeroSum / boardSum) : 0,
      avgFloorsCleared: round2(avg(calStd.map(r => r.floorsCleared))),
      avgDpm: Math.round(avg(calStd.map(r => r.avgDpm))),
      avgMatchesFloor6: round2(avg(f6WonMatches)),
      avgF6DmgPerSet: Math.round(avg(f6Floors.map(f => f.avgDamagePerSet))),
      avgFightDurationSec: round1(avg(allFloors.map(f => f.durationMs / 1000))),
      compositePower,
    };
  });

  const minHumanClear = Math.max(0.05, Math.min(...rawFighters.map(f => f.humanCompositeClearRate)));
  const fighters: FighterBalanceRow[] = rawFighters
    .map(f => {
      const powerMult = round2(f.humanCompositeClearRate / minHumanClear);
      const isWeak =
        f.clearRate < 0.55 ||
        f.slowAccurateStdClearRate < 0.40 ||
        f.zeroRerollStdClearRate < 0.40 ||
        f.challengingClearRate < 0.30;
      const isStrongOp =
        f.clearRate >= 0.96 && f.challengingClearRate >= 0.85 && f.bigBrainClearRate >= 0.72;
      const status: FighterBalanceRow['status'] = isWeak ? 'WEAK' : isStrongOp ? 'STRONG_OP' : 'OK';
      return { ...f, compositePower: round2(f.compositePower), powerMult, status };
    })
    .sort((a, b) => b.humanCompositeClearRate - a.humanCompositeClearRate);

  // Compute Honest Hero Parity Summary & Hard CI Gate
  const sortedByCalStd = [...fighters].sort((a, b) => b.clearRateCI.rate - a.clearRateCI.rate);
  const strongestStdHero = sortedByCalStd[0];
  const weakestStdHero = sortedByCalStd[sortedByCalStd.length - 1];
  const calHumanStdMaxClear = round3(strongestStdHero?.clearRateCI.rate ?? 0);
  const calHumanStdMinClear = round3(weakestStdHero?.clearRateCI.rate ?? 0);
  const calHumanStdSpreadPp = round1((calHumanStdMaxClear - calHumanStdMinClear) * 100);
  const calHumanChalSpreadPp = round1(
    (Math.max(...fighters.map(f => f.challengingClearRateCI.rate)) -
      Math.min(...fighters.map(f => f.challengingClearRateCI.rate))) *
      100
  );
  const calHumanBBSpreadPp = round1(
    (Math.max(...fighters.map(f => f.bigBrainClearRateCI.rate)) -
      Math.min(...fighters.map(f => f.bigBrainClearRateCI.rate))) *
      100
  );
  const slowAccurateStdMinClear = round2(Math.min(...fighters.map(f => f.slowAccurateStdClearRate)));
  const zeroRerollStdMinClear = round2(Math.min(...fighters.map(f => f.zeroRerollStdClearRate)));
  const tabbyRow = fighters.find(f => f.fighter === 'Orange Tabby');
  const tabbySaneStdClear = round3(tabbyRow?.clearRateCI.rate ?? 0);
  const tabbyAggressiveStdClear = round3(
    avg(tabbyAggressiveRuns.map(r => (r.clearedMainClimb ? 1 : 0)))
  );

  const heroGateFailures: string[] = [];
  if (mode === 'quick') {
    // Statistically non-flaky Wilson 95% CI gate for fast `--mode quick --check` (`N = 8/hero`):
    for (const f of fighters) {
      if (f.clearRateCI.ciHigh < 0.55) {
        heroGateFailures.push(
          `Hero Parity (quick Wilson 95% CI): ${f.fighter} Std clear ${Math.round(f.clearRateCI.rate * 100)}% [CI ${Math.round(f.clearRateCI.ciLow * 100)}–${Math.round(f.clearRateCI.ciHigh * 100)}%] proven < 55%.`
        );
      }
    }
    if (strongestStdHero && weakestStdHero) {
      const ciProvenGapPp = round1(
        (strongestStdHero.clearRateCI.ciLow - weakestStdHero.clearRateCI.ciHigh) * 100
      );
      if (ciProvenGapPp > 22) {
        heroGateFailures.push(
          `Hero Parity (quick Wilson 95% CI): proven spread ${ciProvenGapPp}pp > 22pp (${strongestStdHero.fighter} vs ${weakestStdHero.fighter}).`
        );
      }
    }
  } else {
    // Strict Honest Hero Parity Gate in `standard` / `deep` / `marathon` (`N >= 20–64` independent seeds/hero):
    if (calHumanStdSpreadPp > 22) {
      heroGateFailures.push(
        `Hero Parity (calibrated_human Std): spread ${calHumanStdSpreadPp}pp > 22pp (${strongestStdHero.fighter} ${Math.round(calHumanStdMaxClear * 100)}% vs ${weakestStdHero.fighter} ${Math.round(calHumanStdMinClear * 100)}%).`
      );
    }
    for (const f of fighters) {
      if (f.clearRateCI.rate < 0.55) {
        heroGateFailures.push(
          `Hero Parity (calibrated_human Std): ${f.fighter} clear ${Math.round(f.clearRateCI.rate * 100)}% [CI ${Math.round(f.clearRateCI.ciLow * 100)}–${Math.round(f.clearRateCI.ciHigh * 100)}%] < 55% floor.`
        );
      }
    }
    if (tabbySaneStdClear < 0.55) {
      heroGateFailures.push(
        `Hero Parity (Sane-Heart Tabby <=3H): Std clear ${Math.round(tabbySaneStdClear * 100)}% < 55% (Aggressive <=7H = ${Math.round(tabbyAggressiveStdClear * 100)}%).`
      );
    }
  }

  const heroParitySummary: HeroParitySummary = {
    mode,
    seedsPerHeroStd: calHumanSeedsByDiff.standard,
    seedsPerHeroChal: calHumanSeedsByDiff.challenging,
    seedsPerHeroBB: calHumanSeedsByDiff.big_brain,
    calHumanStdMinClear,
    calHumanStdMaxClear,
    calHumanStdSpreadPp,
    calHumanChalSpreadPp,
    calHumanBBSpreadPp,
    slowAccurateStdMinClear,
    zeroRerollStdMinClear,
    weakestHero: weakestStdHero?.fighter ?? 'Corgi',
    strongestHero: strongestStdHero?.fighter ?? 'Axolotl',
    tabbySaneStdClear,
    tabbyAggressiveStdClear,
    gatePassed: heroGateFailures.length === 0,
    gateFailures: heroGateFailures,
  };

  const floorCurve: FloorCurveRow[] = [...floorBuckets.values()]
    .sort((a, b) =>
      a.difficulty === b.difficulty
        ? a.floor - b.floor
        : LAB_DIFFICULTIES.findIndex(d => d.id === a.difficulty) -
          LAB_DIFFICULTIES.findIndex(d => d.id === b.difficulty)
    )
    .map(b => {
      const avgWinClockLeftPct = b.winTimeShares.length > 0 ? Math.round(avg(b.winTimeShares) * 100) : 0;
      const band = SUMMIT_EXPERIENCE_TARGETS.clockLeftBandByFloor[b.floor] ?? [15, 42];
      return {
        difficulty: b.difficulty,
        floor: b.floor,
        attempts: b.attempts,
        clearRate: round2(b.attempts > 0 ? b.wins / b.attempts : 0),
        avgMatches: round2(avg(b.matches)),
        minWinSets: b.winSets.length > 0 ? Math.min(...b.winSets) : 0,
        avgDurationSec: round1(avg(b.durations)),
        avgDmgPerSet: Math.round(avg(b.dmgPerSet)),
        avgTimeLeftPct: Math.round(avg(b.timeShares) * 100),
        avgWinClockLeftPct,
        blowoutRate: b.wins > 0 ? round2(b.blowouts / b.wins) : 0,
        nailBiterRate: b.wins > 0 ? round2(b.nailBiters / b.wins) : 0,
        clockInTargetBand: avgWinClockLeftPct >= band[0] && avgWinClockLeftPct <= band[1],
        avgBiggestChain: Math.round(avg(b.bigChains)),
      };
    });

  // ── PILLAR 5: Orthogonal Player Skill Archetypes (reusing exact humanParityRuns for zero duplication!) ──
  const ARCHETYPE_SPECS: readonly { profileId: LabCalibrationProfileId; label: string; persona: SimBotPersona }[] = [
    { profileId: 'calibrated_human', label: 'Calibrated Human (Median)', persona: 'Dual2Bot' },
    { profileId: 'veteran_expert', label: 'Veteran Expert (Nathan Pace)', persona: 'VeteranEconBot' },
    { profileId: 'slow_accurate', label: 'Slow & Careful (Casual)', persona: 'Dual2Bot' },
    { profileId: 'fast_sloppy', label: 'Fast & Sloppy (High Mistakes)', persona: 'Dual2Bot' },
    { profileId: 'zero_reroll_casual', label: 'Zero-Reroll Casual', persona: 'ZeroRerollHumanBot' },
  ];
  const playerArchetypes: PlayerArchetypeRow[] = [];
  const archetypeDiffs: readonly LabDifficultyId[] = ['standard', 'challenging', 'big_brain'];
  for (const diff of archetypeDiffs) {
    for (const spec of ARCHETYPE_SPECS) {
      let runs: SimRunResult[];
      if (
        spec.profileId === 'calibrated_human' ||
        spec.profileId === 'zero_reroll_casual' ||
        spec.profileId === 'slow_accurate'
      ) {
        runs = humanParityRuns[spec.profileId].filter(r => r.difficulty === diff);
      } else {
        runs = [];
        for (let fIdx = 0; fIdx < LAB_FIGHTER_PASSIVES.length; fIdx++) {
          for (let s = 0; s < archetypeSeedsPerHero; s++) {
            runs.push(
              simulateSummitPeakRun(
                LAB_FIGHTER_PASSIVES[fIdx].fighter,
                51000 + seedOffset + fIdx * 83 + s * 29 + (diff === 'challenging' ? 997 : diff === 'big_brain' ? 1993 : 0),
                {
                  maxFloor: LAB_FINAL_FLOOR,
                  persona: spec.persona,
                  calibrationProfileId: spec.profileId,
                  difficulty: diff,
                }
              )
            );
            totalSimulatedClimbs += 1;
          }
        }
      }
      const allFloors = runs.flatMap(r => r.floors);
      const wonMidLate = allFloors.filter(fl => fl.won && fl.floor >= 3);
      const wonAll = allFloors.filter(fl => fl.won);
      const f6Won = allFloors.filter(fl => fl.won && fl.floor === LAB_FINAL_FLOOR);
      playerArchetypes.push({
        profileId: spec.profileId,
        label: spec.label,
        difficulty: diff,
        runs: runs.length,
        clearRate: round2(avg(runs.map(r => (r.clearedMainClimb ? 1 : 0)))),
        avgFloorsCleared: round2(avg(runs.map(r => r.floorsCleared))),
        avgWinClockLeftPct:
          wonMidLate.length > 0
            ? Math.round(avg(wonMidLate.map(fl => fl.timeLeftShare)) * 100)
            : wonAll.length > 0
              ? Math.round(avg(wonAll.map(fl => fl.timeLeftShare)) * 100)
              : 0,
        avgF6Sets: f6Won.length > 0 ? round1(avg(f6Won.map(fl => fl.matches))) : 0,
        avgFightDurationSec: round1(avg(allFloors.map(fl => fl.durationMs / 1000))),
        blowoutRate: wonMidLate.length > 0 ? round2(wonMidLate.filter(isBlowoutFloor).length / wonMidLate.length) : 0,
        nailBiterRate: wonMidLate.length > 0 ? round2(wonMidLate.filter(isNailBiterFloor).length / wonMidLate.length) : 0,
      });
    }
  }

  // ── PILLAR 2: Tri-Contribution Share Audit (Paired Same-Seed Ablations!) ──
  const perHeroShares: TriContributionAxisRow['perHeroShares'] = [];
  let sumHeroDelta = 0;
  let sumWeaponsDelta = 0;
  let sumRelicsDelta = 0;
  let ablationPairsEvaluated = 0;

  for (let fIdx = 0; fIdx < LAB_FIGHTER_PASSIVES.length; fIdx++) {
    const fp = LAB_FIGHTER_PASSIVES[fIdx];
    let hAcc = 0;
    let wAcc = 0;
    let rAcc = 0;

    for (let s = 0; s < ablationSeedsPerHero; s++) {
      const seed = 31000 + fIdx * 67 + s * 23;
      const full = simulateSummitPeakRun(fp.fighter, seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: 'Pure1Bot',
        difficulty: 'standard',
        disableMistakes: true,
      });
      const noHero = simulateSummitPeakRun(fp.fighter, seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: 'Pure1Bot',
        difficulty: 'standard',
        disableMistakes: true,
        ablateHero: true,
      });
      const noWeapons = simulateSummitPeakRun(fp.fighter, seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: 'Pure1Bot',
        difficulty: 'standard',
        disableMistakes: true,
        ablateWeapons: true,
      });
      const noRelics = simulateSummitPeakRun(fp.fighter, seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: 'Pure1Bot',
        difficulty: 'standard',
        disableMistakes: true,
        ablateRelicsAndDeck: true,
      });
      totalSimulatedClimbs += 4;
      ablationPairsEvaluated += 1;

      const delta = (base: SimRunResult, ablated: SimRunResult): number => {
        const dpmLog = Math.log(Math.max(100, base.avgDpm) / Math.max(100, ablated.avgDpm));
        const floorDelta = (base.floorsCleared - ablated.floorsCleared) * 0.25;
        return Math.max(0.02, Math.abs(dpmLog) * (dpmLog >= 0 ? 1 : 0.35) + Math.max(0, floorDelta));
      };

      const dH = delta(full, noHero);
      const dW = delta(full, noWeapons);
      const dR = delta(full, noRelics);
      hAcc += dH;
      wAcc += dW;
      rAcc += dR;
      sumHeroDelta += dH;
      sumWeaponsDelta += dW;
      sumRelicsDelta += dR;
    }

    const totHero = Math.max(0.01, hAcc + wAcc + rAcc);
    perHeroShares.push({
      fighter: fp.fighter,
      heroPct: round1((hAcc / totHero) * 100),
      weaponsPct: round1((wAcc / totHero) * 100),
      relicsDeckPct: round1((rAcc / totHero) * 100),
    });
  }

  const grandDelta = Math.max(0.01, sumHeroDelta + sumWeaponsDelta + sumRelicsDelta);
  const heroSharePct = round1((sumHeroDelta / grandDelta) * 100);
  const weaponsSharePct = round1((sumWeaponsDelta / grandDelta) * 100);
  const relicsDeckSharePct = round1(100 - heroSharePct - weaponsSharePct);

  // Direct source-damage attribution & Single Non-Hero Relic Dominance Cap (<= 45%)
  const directTot = Math.max(1, focusedTotalSourceDamage);
  let directBase = 0;
  let directHero = 0;
  let directWeapons = 0;
  let directRelics = 0;
  let maxSingleRelicId: string | null = null;
  let maxSingleRelicDmg = 0;

  for (const [k, dmg] of Object.entries(focusedSourceDamage)) {
    if (k.startsWith('fighter:')) directHero += dmg;
    else if (k.startsWith('weapon:')) directWeapons += dmg;
    else if (k.startsWith('relic:')) {
      directRelics += dmg;
      if (dmg > maxSingleRelicDmg) {
        maxSingleRelicDmg = dmg;
        maxSingleRelicId = k.slice('relic:'.length);
      }
    } else if (k.startsWith('deck:') || k.startsWith('stamp:')) {
      directRelics += dmg;
    } else {
      directBase += dmg;
    }
  }
  const maxSingleRelicSharePct = round1((maxSingleRelicDmg / directTot) * 100);

  const triShare: TriContributionAxisRow = {
    heroSharePct,
    weaponsSharePct,
    relicsDeckSharePct,
    directAttributionPct: {
      baseBoard: round1((directBase / directTot) * 100),
      hero: round1((directHero / directTot) * 100),
      weapons: round1((directWeapons / directTot) * 100),
      relicsAndDeck: round1((directRelics / directTot) * 100),
    },
    maxSingleRelicId,
    maxSingleRelicSharePct,
    ablationPairsEvaluated,
    perHeroShares,
    passedBands: {
      heroInBand: heroSharePct >= 20 && heroSharePct <= 35,
      weaponsInBand: weaponsSharePct >= 30 && weaponsSharePct <= 45,
      relicsDeckInBand: relicsDeckSharePct >= 25 && relicsDeckSharePct <= 40,
      dominanceCapOk: maxSingleRelicSharePct <= 45,
    },
  };

  // ── PILLAR 4A: 36 Weapons × Base vs Branch A vs Branch B (72 Evo Branches!) ─
  const matchedFloorEvoLift = (baseList: readonly SimRunResult[], evoList: readonly SimRunResult[]): number => {
    const lifts: number[] = [];
    for (let i = 0; i < Math.min(baseList.length, evoList.length); i++) {
      const b = baseList[i];
      const e = evoList[i];
      const shared = Math.max(1, Math.min(b.floors.length, e.floors.length));
      const bDmg = Math.max(1, avg(b.floors.slice(0, shared).map(f => f.avgDamagePerSet)));
      const eDmg = Math.max(1, avg(e.floors.slice(0, shared).map(f => f.avgDamagePerSet)));
      const dmgRatio = Math.min(3.5, Math.max(0.4, eDmg / bDmg));
      const scoreRatio = scoreRun(e) / Math.max(0.05, scoreRun(b));
      const coinBonus =
        1 +
        Math.max(
          0,
          Math.min(0.35, Math.log(Math.max(20, e.coinsEarned) / Math.max(20, b.coinsEarned)) * 0.45)
        );
      lifts.push(Math.sqrt(dmgRatio * scoreRatio) * coinBonus);
    }
    return lifts.length > 0 ? avg(lifts) : 1;
  };

  const weaponMaxFloor = mode === 'quick' ? 5 : LAB_FINAL_FLOOR;
  const rawWeapons = LAB_WEAPONS.map((w, wIdx) => {
    const synHost = hostFighterForAttrs(w.produces);
    const weaponTraitAnchor: 'color' | 'shape' | undefined = w.produces.includes('bolts')
      ? 'shape'
      : w.produces.includes('rainbow') || w.produces.includes('fire') || w.produces.includes('laser')
        ? 'color'
        : undefined;
    const baseRuns: SimRunResult[] = [];
    const neutralBaseRuns: SimRunResult[] = [];
    const evoARuns: SimRunResult[] = [];
    const evoBRuns: SimRunResult[] = [];

    for (let s = 0; s < weaponSeeds; s++) {
      const isNeutral = s % 2 === 1;
      const host = isNeutral ? NEUTRAL_SIM_FIGHTER : synHost;
      const seed = 5000 + seedOffset + wIdx * 53 + s * 19;
      const neutralPartners = isNeutral
        ? w.id === 'understudy'
          ? (['blast-powder', 'prismatic-ray'] as const)
          : w.id === 'field-stone'
            ? (['field-stone', 'keen-dagger'] as const)
            : ([w.id, 'field-stone'] as const)
        : undefined;
      const sharedCfg = {
        maxFloor: weaponMaxFloor,
        injectWeaponId: w.id,
        replaceStarterWeapons: neutralPartners,
        neutralHero: isNeutral,
        requiredTraitAnchor: isNeutral ? weaponTraitAnchor : undefined,
        disableShopBuys: true,
        disableMistakes: true,
        disableBoundedHabitScan: true,
      };
      const baseSim = simulateSummitPeakRun(host, seed, sharedCfg);
      baseRuns.push(baseSim);
      if (isNeutral) neutralBaseRuns.push(baseSim);
      evoARuns.push(
        simulateSummitPeakRun(host, seed, {
          ...sharedCfg,
          injectWeaponEvolved: true,
          injectEvoBranch: 'A',
        })
      );
      evoBRuns.push(
        simulateSummitPeakRun(host, seed, {
          ...sharedCfg,
          injectWeaponEvolved: true,
          injectEvoBranch: 'B',
        })
      );
      totalSimulatedClimbs += 3;
    }

    // Balanced 50/50 synergy + neutral-partner base power avoids the bare-neutral F1/F2 cliff on utility weapons (`link-stone`, `world-brush`) while halving hero bias!
    const basePower = avg(baseRuns.map(scoreRun));
    const evolvedPowerA = avg(evoARuns.map(scoreRun));
    const evolvedPowerB = avg(evoBRuns.map(scoreRun));
    const evoLiftA = matchedFloorEvoLift(baseRuns, evoARuns);
    const evoLiftB = matchedFloorEvoLift(baseRuns, evoBRuns);
    const evolvedPower = Math.max(evolvedPowerA, evolvedPowerB);
    const evoLift = Math.max(evoLiftA, evoLiftB);
    const branchSkewRatio =
      Math.min(evoLiftA, evoLiftB) > 0
        ? Math.max(evoLiftA, evoLiftB) / Math.min(evoLiftA, evoLiftB)
        : 1;
    const triggerKey = `weapon:${w.id}`;
    const triggeredRuns = baseRuns.filter(r => (r.sourceTriggers[triggerKey] ?? 0) > 0).length;

    return {
      id: w.id,
      name: w.name,
      rarity: w.rarity,
      clearRate: round2(avg(baseRuns.map(r => (r.floorsCleared >= weaponMaxFloor ? 1 : 0)))),
      basePower,
      evolvedPower,
      evolvedPowerA,
      evolvedPowerB,
      evoLift: round2(evoLift),
      evoLiftA: round2(evoLiftA),
      evoLiftB: round2(evoLiftB),
      branchSkewRatio: round2(branchSkewRatio),
      triggerRate: round2(triggeredRuns / Math.max(1, weaponSeeds)),
    };
  });

  const minWeaponPower = Math.max(0.05, Math.min(...rawWeapons.map(w => w.basePower)));
  const weapons: WeaponBalanceRow[] = rawWeapons
    .map(w => {
      const powerMult = round2(w.basePower / minWeaponPower);
      const status: WeaponBalanceRow['status'] =
        powerMult > 2.35
          ? 'RUNAWAY_OP'
          : w.evoLift < 1.05
            ? 'DEAD_EVO'
            : w.branchSkewRatio > 1.35 || w.evoLiftA < 1.05 || w.evoLiftB < 1.05
              ? 'DEAD_EVO_BRANCH'
              : powerMult < 0.55
                ? 'WEAK'
                : 'OK';
      return {
        ...w,
        basePower: round2(w.basePower),
        evolvedPower: round2(w.evolvedPower),
        evolvedPowerA: round2(w.evolvedPowerA),
        evolvedPowerB: round2(w.evolvedPowerB),
        powerMult,
        status,
      };
    })
    .sort((a, b) => b.powerMult - a.powerMult);

  // ── PILLAR 4B: Phase-1 Iconic Cross-Unions Counterfactual Lift ────────────
  const unions: UnionBalanceRow[] = LAB_WEAPON_UNIONS.slice(0, unionLimit).map((u, uIdx) => {
    const baseRuns: SimRunResult[] = [];
    const unionRuns: SimRunResult[] = [];
    for (let s = 0; s < unionSeeds; s++) {
      const seed = 7700 + seedOffset + uIdx * 43 + s * 17;
      baseRuns.push(
        simulateSummitPeakRun('Panda', seed, {
          maxFloor: 4,
          injectWeaponId: u.parentA,
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      unionRuns.push(
        simulateSummitPeakRun('Panda', seed, {
          maxFloor: 4,
          injectUnionPair: [u.parentA, u.parentB],
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      totalSimulatedClimbs += 2;
    }
    const basePower = Math.max(0.05, avg(baseRuns.map(scoreRun)));
    const unionPower = avg(unionRuns.map(scoreRun));
    const unionLift = round2(unionPower / basePower);
    const status: UnionBalanceRow['status'] =
      unionLift > 2.4 ? 'RUNAWAY_OP' : unionLift < 0.98 ? 'WEAK_UNION' : 'OK';
    return {
      id: u.id,
      name: u.name,
      parentA: u.parentA,
      parentB: u.parentB,
      basePower: round2(basePower),
      unionPower: round2(unionPower),
      unionLift,
      status,
    };
  });

  // ── PILLAR 4C: 4-Harness Counterfactual Lift & Dead-Item Sweep (All Relics) ──
  const relics: RelicBalanceRow[] = LAB_RELICS.map((r, rIdx) => {
    const shell = hostShellForRelic(r.id, r.from, r.to);
    const harness = relicHarnessFor(r.id);
    const relicMaxFloor = mode === 'quick' ? harness.maxFloorQuick : harness.maxFloorStd;
    const weaponForRelic = harness.overrideWeaponId ?? shell.injectWeaponId;
    const baseRuns: SimRunResult[] = [];
    const withRuns: SimRunResult[] = [];
    const neutralBaseRuns: SimRunResult[] = [];
    const neutralWithRuns: SimRunResult[] = [];

    for (let s = 0; s < relicSeeds; s++) {
      const seed = 9000 + seedOffset + rIdx * 41 + s * 17;
      const synCfg = {
        maxFloor: relicMaxFloor,
        injectWeaponId: weaponForRelic,
        injectCrafts: harness.injectCrafts,
        disableShopBuys: harness.disableShopBuys,
        disableMistakes: harness.disableMistakes,
        calibrationProfileId: harness.calibrationProfileId,
        startHeartDeficit: harness.startHeartDeficit,
        disableBoundedHabitScan: true,
      };
      baseRuns.push(simulateSummitPeakRun(shell.fighter, seed, synCfg));
      withRuns.push(
        simulateSummitPeakRun(shell.fighter, seed, {
          ...synCfg,
          injectRelicId: r.id,
        })
      );
      totalSimulatedClimbs += 2;

      // Truly neutral host check (`__neutral__` + 2 off-synergy starter weapons) catches UNIVERSAL_SOUP_OP!
      const neutralStarters = neutralStarterWeaponsForRelic(r.from, r.to);
      const neutralCfg = {
        maxFloor: relicMaxFloor,
        neutralHero: true,
        replaceStarterWeapons: neutralStarters,
        disableShopBuys: harness.disableShopBuys,
        disableMistakes: harness.disableMistakes,
        calibrationProfileId: harness.calibrationProfileId,
        startHeartDeficit: harness.startHeartDeficit,
        disableBoundedHabitScan: true,
      };
      neutralBaseRuns.push(simulateSummitPeakRun(NEUTRAL_SIM_FIGHTER, seed + 101, neutralCfg));
      neutralWithRuns.push(
        simulateSummitPeakRun(NEUTRAL_SIM_FIGHTER, seed + 101, {
          ...neutralCfg,
          injectRelicId: r.id,
        })
      );
      totalSimulatedClimbs += 2;
    }

    const baseDpm = Math.max(1, avg(baseRuns.map(x => x.avgDpm)));
    const withDpm = Math.max(1, avg(withRuns.map(x => x.avgDpm)));
    const baseScore = Math.max(0.05, avg(baseRuns.map(scoreRun)));
    const withScore = Math.max(0.05, avg(withRuns.map(scoreRun)));
    const nMatchedDmgLifts: number[] = [];
    for (let i = 0; i < Math.min(neutralBaseRuns.length, neutralWithRuns.length); i++) {
      const nb = neutralBaseRuns[i];
      const nw = neutralWithRuns[i];
      const shared = Math.max(1, Math.min(nb.floors.length, nw.floors.length));
      const bDmg = Math.max(1, avg(nb.floors.slice(0, shared).map(f => f.avgDamagePerSet)));
      const wDmg = Math.max(1, avg(nw.floors.slice(0, shared).map(f => f.avgDamagePerSet)));
      nMatchedDmgLifts.push(wDmg / bDmg);
    }
    const nBaseScore = Math.max(0.05, avg(neutralBaseRuns.map(scoreRun)));
    const nWithScore = Math.max(0.05, avg(neutralWithRuns.map(scoreRun)));

    const synMatchedDmgLifts: number[] = [];
    for (let i = 0; i < Math.min(baseRuns.length, withRuns.length); i++) {
      const sb = baseRuns[i];
      const sw = withRuns[i];
      const shared = Math.max(1, Math.min(sb.floors.length, sw.floors.length));
      const bDmg = Math.max(1, avg(sb.floors.slice(0, shared).map(f => f.avgDamagePerSet)));
      const wDmg = Math.max(1, avg(sw.floors.slice(0, shared).map(f => f.avgDamagePerSet)));
      synMatchedDmgLifts.push(wDmg / bDmg);
    }
    const synMatchedDmgLift = synMatchedDmgLifts.length > 0 ? avg(synMatchedDmgLifts) : 1;

    const dmgLift = round2(withDpm / baseDpm);
    const neutralDmgLift = round2(nMatchedDmgLifts.length > 0 ? avg(nMatchedDmgLifts) : 1);
    const clearLift = round2(avg(withRuns.map(x => x.floorsCleared)) - avg(baseRuns.map(x => x.floorsCleared)));
    const compositeLift = round2(withScore / baseScore);
    const neutralCompositeLift = round2(nWithScore / nBaseScore);
    const trigKey = `relic:${r.id}`;
    const triggerCount = withRuns.reduce((sum, x) => sum + (x.sourceTriggers[trigKey] ?? 0), 0);

    const isPassiveOrEco = PASSIVE_OR_ECONOMY_RELIC_IDS.has(r.id);
    const hasMeasurableDelta = Math.abs(compositeLift - 1) >= 0.02 || Math.abs(dmgLift - 1) >= 0.02;

    const isPureDefenseOrRevive =
      harness.kind === 'survival_mistake' &&
      (r.id === 'phoenix-feather' ||
        r.id === 'nine-lives' ||
        r.id === 'heart-siphon' ||
        r.id === 'medic-pouch' ||
        r.id === 'link-mender' ||
        r.id === 'tardigrade-shell');

    const status: RelicBalanceRow['status'] =
      triggerCount === 0 && !isPassiveOrEco && !hasMeasurableDelta
        ? 'NEVER_TRIGGERED'
        : compositeLift > 2.35
          ? 'RUNAWAY_OP'
          : neutralCompositeLift > 1.55 &&
              neutralDmgLift > 1.45 &&
              !r.signatureOf &&
              harness.kind !== 'shop_economy' &&
              !isPureDefenseOrRevive &&
              (harness.kind !== 'survival_mistake' || neutralDmgLift > 1.55)
            ? 'UNIVERSAL_SOUP_OP'
            : compositeLift < 0.78 && synMatchedDmgLift < 0.92 && !(isPassiveOrEco && !r.tradeoffLabel)
              ? 'TRAP'
              : !isPassiveOrEco && dmgLift < 1.04 && compositeLift < 1.04 && triggerCount === 0
                ? 'DEAD_ITEM'
                : 'OK';

    return {
      id: r.id,
      name: r.name,
      rarity: r.rarity,
      bridgeLabel: r.bridgeLabel,
      dmgLift,
      neutralDmgLift,
      clearLift,
      triggerCount,
      compositeLift,
      neutralCompositeLift,
      status,
    };
  }).sort((a, b) => b.compositeLift - a.compositeLift);

  // ── GATE B & GATE C: Shop Reachability & 14-Archetype Paired Matrix ────────
  const shopReachability = runShopReachabilityAudit({
    runsPerCell: shopReachRunsPerCell,
    seedOffset,
  });
  const archEval = evaluateArchetypeMatrix(mode, seedOffset);
  const archetypeMatrix = archEval.rows;
  totalSimulatedClimbs += archEval.climbs;

  // ── PILLAR 6 (Restored from Adventure `comprehensive.ts` / `marathon.ts` M1): Cross-Lane Synergy Epistasis ──
  const synergyEpistasis: SynergyPairEpistasisRow[] = EPISTASIS_PAIRS.map((ep, idx) => {
    const baseRuns: SimRunResult[] = [];
    const aRuns: SimRunResult[] = [];
    const bRuns: SimRunResult[] = [];
    const pairRuns: SimRunResult[] = [];
    for (let s = 0; s < epistasisSeeds; s++) {
      const seed = 61000 + idx * 53 + s * 19;
      const baseCfg = { maxFloor: LAB_FINAL_FLOOR, injectWeaponId: ep.weapon, persona: 'VeteranEconBot' as const };
      baseRuns.push(simulateSummitPeakRun(ep.fighter, seed, baseCfg));
      aRuns.push(simulateSummitPeakRun(ep.fighter, seed, { ...baseCfg, injectRelicId: ep.relicA }));
      bRuns.push(simulateSummitPeakRun(ep.fighter, seed, { ...baseCfg, injectRelicId: ep.relicB }));
      pairRuns.push(simulateSummitPeakRun(ep.fighter, seed, { ...baseCfg, extraRelicIds: [ep.relicA, ep.relicB] }));
      totalSimulatedClimbs += 4;
    }
    const baseScore = Math.max(0.05, avg(baseRuns.map(scoreRun)));
    const liftA = round2(Math.max(0.5, avg(aRuns.map(scoreRun)) / baseScore));
    const liftB = round2(Math.max(0.5, avg(bRuns.map(scoreRun)) / baseScore));
    const pairLift = round2(avg(pairRuns.map(scoreRun)) / baseScore);
    const epistasis = round2(pairLift / Math.max(0.25, liftA * liftB));
    const f6Sets = pairRuns.flatMap(r => r.floors.filter(fl => fl.floor === LAB_FINAL_FLOOR && fl.won).map(fl => fl.matches));
    const avgBossSets = f6Sets.length > 0 ? round1(avg(f6Sets)) : 0;
    const status: SynergyPairEpistasisRow['status'] =
      (pairLift > 1.35 && epistasis > 2.2 && (f6Sets.length === 0 || avgBossSets < 6.0)) ||
      (f6Sets.length > 0 && avgBossSets < 3.5)
        ? 'RUNAWAY_PAIR'
        : 'OK';
    return {
      relicA: ep.relicA,
      relicB: ep.relicB,
      fighter: ep.fighter,
      liftA,
      liftB,
      pairLift,
      epistasis,
      avgBossSets,
      status,
    };
  }).sort((a, b) => b.epistasis - a.epistasis);

  // ── PILLAR 4D: All-15-Hero Curated Red-Team Shells (Floor 1–8) & Evolutionary Combo Hunter ─
  const redTeam: RedTeamComboRow[] = RED_TEAM_SHELLS.map((shell, idx) => {
    const runs: SimRunResult[] = [];
    for (let s = 0; s < redTeamSeeds; s++) {
      runs.push(
        simulateSummitPeakRun(shell.fighter, 15000 + idx * 71 + s * 29, {
          maxFloor: 8,
          injectWeaponId: shell.weapon,
          extraRelicIds: shell.relics,
          persona: 'VeteranEconBot',
        })
      );
      totalSimulatedClimbs += 1;
    }
    const bossFloors = runs.flatMap(r => r.floors.filter(f => f.floor === LAB_FINAL_FLOOR && f.won));
    const bossMatches = bossFloors.map(f => f.matches);
    const avgBossMatches = bossMatches.length > 0 ? round2(avg(bossMatches)) : 0;
    const avgBossClockLeftPct = bossFloors.length > 0 ? Math.round(avg(bossFloors.map(f => f.timeLeftShare)) * 100) : 0;
    const blowoutRate = bossFloors.length > 0 ? round2(bossFloors.filter(isBlowoutFloor).length / bossFloors.length) : 0;
    const maxChainDamage = Math.max(0, ...runs.map(r => r.biggestChainDamage));
    const avgFloor8Reached = round2(avg(runs.map(r => r.floorsCleared)));
    const violation = !Number.isFinite(maxChainDamage)
      ? 'Non-finite damage overflow!'
      : bossMatches.length > 0 && avgBossMatches < SUMMIT_EXPERIENCE_TARGETS.redTeamMinBossAvgSets
        ? `Boss blowout (${avgBossMatches} avg Sets < ${SUMMIT_EXPERIENCE_TARGETS.redTeamMinBossAvgSets}, ${avgBossClockLeftPct}% clock left)`
        : bossMatches.length > 0 && avgBossClockLeftPct > 78 && avgBossMatches < 5.0
          ? `Boss clock blowout (${avgBossClockLeftPct}% clock left in ${avgBossMatches} Sets)`
          : null;
    return {
      id: shell.id,
      label: shell.label,
      fighter: shell.fighter,
      clearRate: round2(avg(runs.map(r => (r.clearedMainClimb ? 1 : 0)))),
      avgBossMatches,
      avgBossClockLeftPct,
      blowoutRate,
      maxChainDamage,
      avgFloor8Reached,
      violation,
    };
  });

  // Evolutionary `searchRunawayBelt`: explores high-rarity/econ hero + weapon + 3-relic shells under VeteranEconBot!
  const searchRng = { rngState: 0x13572468 };
  const highTierRelics = LAB_RELICS.filter(r => r.rarity >= 3 || r.from.includes('coins') || r.to.includes('coins'));
  const runawayViolations: RunawayBeltFinding[] = [];
  let eliteCandidate = {
    fighter: LAB_FIGHTER_PASSIVES[0].fighter,
    weaponId: LAB_WEAPONS[0].id,
    relicIds: highTierRelics.slice(0, 3).map(r => r.id),
    score: 0,
  };

  for (let t = 0; t < runawayTrials; t++) {
    const mutateElite = t > 0 && nextLabRand(searchRng) < 0.55;
    const fighter = mutateElite
      ? eliteCandidate.fighter
      : LAB_FIGHTER_PASSIVES[Math.floor(nextLabRand(searchRng) * LAB_FIGHTER_PASSIVES.length)].fighter;
    const weaponId = mutateElite && nextLabRand(searchRng) < 0.5
      ? eliteCandidate.weaponId
      : LAB_WEAPONS[Math.floor(nextLabRand(searchRng) * LAB_WEAPONS.length)].id;

    const relicSet = new Set<string>(mutateElite ? eliteCandidate.relicIds.slice(0, 2) : []);
    while (relicSet.size < 3 && highTierRelics.length >= 3) {
      const pick = highTierRelics[Math.floor(nextLabRand(searchRng) * highTierRelics.length)].id;
      relicSet.add(pick);
    }
    const relicIds = [...relicSet];
    const sim = simulateSummitPeakRun(fighter, 44000 + t * 37, {
      maxFloor: LAB_FINAL_FLOOR,
      injectWeaponId: weaponId,
      injectWeaponEvolved: true,
      extraRelicIds: relicIds,
      persona: 'VeteranEconBot',
      disableMistakes: true,
    });
    totalSimulatedClimbs += 1;

    const f6 = sim.floors.find(fl => fl.floor === LAB_FINAL_FLOOR && fl.won);
    const fitness = sim.avgDpm + (f6 ? 100_000 / Math.max(1, f6.matches) : 0);
    if (fitness > eliteCandidate.score) {
      eliteCandidate = { fighter, weaponId, relicIds, score: fitness };
    }

    const f6ClockPct = f6 ? Math.round(f6.timeLeftShare * 100) : 0;
    if (!Number.isFinite(sim.biggestChainDamage) || !Number.isFinite(sim.totalDamage)) {
      runawayViolations.push({
        trial: t,
        fighter,
        weaponId,
        relicIds,
        bossMatches: f6?.matches ?? 0,
        bossClockLeftPct: f6ClockPct,
        maxChainDamage: sim.biggestChainDamage,
        floorsCleared: sim.floorsCleared,
        reason: 'Non-finite damage explosion!',
      });
    } else if (f6 && f6.matches < 3) {
      runawayViolations.push({
        trial: t,
        fighter,
        weaponId,
        relicIds,
        bossMatches: f6.matches,
        bossClockLeftPct: f6ClockPct,
        maxChainDamage: sim.biggestChainDamage,
        floorsCleared: sim.floorsCleared,
        reason: `Floor-6 Boss <=2-Set blowout (${f6.matches} matches, ${f6ClockPct}% clock left!)`,
      });
    }
  }

  // ── REGRESSION PROBES: Nathan (#66294 & #99740) + Wife PostHog (#68371/#91333, #49104/#34904, #43864) ─
  const nathanSim = simulateNathanSeed66294Probe();
  const nathanAxoSim = simulateNathanAxolotl99740Probe();
  const cairnProbeRuns = simulateCairnTurtleF6Probe();
  const foxProbeRuns = simulateSlyFox3TProbe();
  const tabby2HProbeRuns = simulateOrangeTabby2HeartProbe();
  totalSimulatedClimbs += 2 + cairnProbeRuns.length + foxProbeRuns.length + tabby2HProbeRuns.length;

  const summarizeCohortProbe = (opts: {
    id: CohortRegressionProbeReport['id'];
    label: string;
    fighter: CharacterName;
    runs: readonly SimRunResult[];
    keyFloorSurvivalLabel: string;
    keyFloorPredicate: (r: SimRunResult) => boolean;
    minClears: number;
    minKeySurvivalRate: number;
    includeS4Zero?: boolean;
    maxS4ZeroRate?: number;
  }): CohortRegressionProbeReport => {
    const clears = opts.runs.filter(r => r.clearedMainClimb).length;
    const clearRate = round2(clears / Math.max(1, opts.runs.length));
    const keyFloorSurvivalRate = round2(
      opts.runs.filter(opts.keyFloorPredicate).length / Math.max(1, opts.runs.length)
    );
    const timeoutDeaths = opts.runs.filter(r => !r.clearedMainClimb && r.lossReason !== 'heart_loss').length;
    const heartDeaths = opts.runs.filter(r => !r.clearedMainClimb && r.lossReason === 'heart_loss').length;
    const s4ZeroSum = opts.runs.reduce((s, r) => s + r.s4ZeroBoards, 0);
    const totalBoardsSum = opts.runs.reduce((s, r) => s + r.totalBoards, 0);
    const s4ZeroBoardRate = opts.includeS4Zero
      ? round3(totalBoardsSum > 0 ? s4ZeroSum / totalBoardsSum : 0)
      : undefined;
    const s4Ok =
      opts.maxS4ZeroRate === undefined ||
      s4ZeroBoardRate === undefined ||
      s4ZeroBoardRate <= opts.maxS4ZeroRate;
    const verdict =
      clears >= opts.minClears && keyFloorSurvivalRate >= opts.minKeySurvivalRate && s4Ok
        ? 'PASS'
        : 'REGRESSION';
    const notesParts: string[] = [
      `${clears}/${opts.runs.length} clears (${Math.round(clearRate * 100)}%)`,
      `${opts.keyFloorSurvivalLabel}=${Math.round(keyFloorSurvivalRate * 100)}%`,
    ];
    if (s4ZeroBoardRate !== undefined) {
      notesParts.push(`s4=0 rate=${round1(s4ZeroBoardRate * 100)}%`);
    }
    if (timeoutDeaths + heartDeaths > 0) {
      notesParts.push(`losses=${timeoutDeaths} timeout / ${heartDeaths} heart`);
    }
    return {
      id: opts.id,
      label: opts.label,
      fighter: opts.fighter,
      difficulty: 'standard',
      seeds: opts.runs.map(r => r.seed),
      runs: opts.runs.length,
      clears,
      clearRate,
      keyFloorSurvivalLabel: opts.keyFloorSurvivalLabel,
      keyFloorSurvivalRate,
      ...(s4ZeroBoardRate !== undefined ? { s4ZeroBoardRate } : {}),
      timeoutDeaths,
      heartDeaths,
      verdict,
      notes: notesParts.join(' · '),
    };
  };

  const wifeRegressionProbes = {
    cairnTurtleF6: summarizeCohortProbe({
      id: 'cairn_turtle_f6',
      label: 'Cairn Turtle F6 (#68371/#91333 class · calibrated_human)',
      fighter: 'Cairn Turtle',
      runs: cairnProbeRuns,
      keyFloorSurvivalLabel: 'F5+ reach',
      keyFloorPredicate: r => r.maxFloorReached >= 5,
      minClears: 3,
      minKeySurvivalRate: 0.67,
      includeS4Zero: true,
      maxS4ZeroRate: 0.10,
    }),
    slyFox3T: summarizeCohortProbe({
      id: 'sly_fox_3t',
      label: 'Sly Fox 3T (#49104/#34904 class · calibrated_human)',
      fighter: 'Sly Fox',
      runs: foxProbeRuns,
      keyFloorSurvivalLabel: 'F1–F4 3T survival',
      keyFloorPredicate: r => r.floorsCleared >= 4,
      minClears: 3,
      minKeySurvivalRate: 0.67,
    }),
    orangeTabby2Heart: summarizeCohortProbe({
      id: 'orange_tabby_2h',
      label: 'Orange Tabby 2-Heart (#43864 class · <=2H Blood Shop)',
      fighter: 'Orange Tabby',
      runs: tabby2HProbeRuns,
      keyFloorSurvivalLabel: 'F3 survival',
      keyFloorPredicate: r => r.floorsCleared >= 3,
      minClears: 3,
      minKeySurvivalRate: 0.67,
    }),
  };

  const nathanTotalSec = Math.round(nathanSim.totalDurationMs / 1000);
  const nathanProbe: NathanSeed66294ProbeReport = {
    seed: 66294,
    fighter: 'Emperor Penguin',
    difficulty: 'big_brain',
    clearedMainClimb: nathanSim.clearedMainClimb,
    floorsCleared: nathanSim.floorsCleared,
    totalDurationSec: nathanTotalSec,
    totalMatches: nathanSim.totalMatches,
    biggestChainDamage: nathanSim.biggestChainDamage,
    finalWeapons: nathanSim.finalWeapons,
    finalRelics: nathanSim.finalRelics,
    floors: nathanSim.floors.map(fl => ({
      floor: fl.floor,
      won: fl.won,
      matches: fl.matches,
      durationSec: round1(fl.durationMs / 1000),
      clockLeftPct: Math.round(fl.timeLeftShare * 100),
      avgDmgPerSet: fl.avgDamagePerSet,
      foeMaxHp: fl.foeMaxHp,
      biggestChain: fl.biggestChainDamage,
    })),
    verdict: nathanSim.clearedMainClimb && nathanTotalSec <= 600 ? 'PASS' : 'REGRESSION',
  };

  const nathanAxoSec = Math.round(nathanAxoSim.totalDurationMs / 1000);
  const axoF6 = nathanAxoSim.floors.find(fl => fl.floor === LAB_FINAL_FLOOR);
  const nathanAxolotlProbe: NathanSeed66294ProbeReport = {
    seed: 99740,
    fighter: 'Axolotl',
    difficulty: 'standard',
    clearedMainClimb: nathanAxoSim.clearedMainClimb,
    floorsCleared: nathanAxoSim.floorsCleared,
    totalDurationSec: nathanAxoSec,
    totalMatches: nathanAxoSim.totalMatches,
    biggestChainDamage: nathanAxoSim.biggestChainDamage,
    finalWeapons: nathanAxoSim.finalWeapons,
    finalRelics: nathanAxoSim.finalRelics,
    floors: nathanAxoSim.floors.map(fl => ({
      floor: fl.floor,
      won: fl.won,
      matches: fl.matches,
      durationSec: round1(fl.durationMs / 1000),
      clockLeftPct: Math.round(fl.timeLeftShare * 100),
      avgDmgPerSet: fl.avgDamagePerSet,
      foeMaxHp: fl.foeMaxHp,
      biggestChain: fl.biggestChainDamage,
    })),
    verdict:
      nathanAxoSim.clearedMainClimb &&
      Boolean(axoF6 && axoF6.matches >= 4 && nathanAxoSim.biggestChainDamage < 90_000)
        ? 'PASS'
        : 'REGRESSION',
  };

  // ── 0–100 HEALTH SCORECARD (7 PILLARS) & EXPERIENCE PACING TRIAGE ─────────
  const stdMidLateFloors = floorCurve.filter(fl => fl.difficulty === 'standard' && fl.floor >= 3);
  const stdBlowoutFloors = stdMidLateFloors.filter(
    fl => fl.avgWinClockLeftPct > 56 || fl.blowoutRate > SUMMIT_EXPERIENCE_TARGETS.maxBaselineBlowoutRate
  );
  const vetStdRow = getRow('VeteranEconBot', 'standard');
  const epistasisRunaways = synergyEpistasis.filter(e => e.status === 'RUNAWAY_PAIR');
  const steamrollerHeroes = fighters.filter(
    f => f.clearRate >= 0.95 && f.challengingClearRate >= 0.90 && f.avgFightDurationSec < 28
  );

  // Pillar 1: Multi-Persona PostHog Calibration & Habit Realism (10 pts; strict <=10% drift cap!)
  const calibrationAccuracy = calibration.passed
    ? 10
    : Math.max(0, Math.round(10 - Math.max(0, calibration.maxObservedDriftPct - calibration.maxAllowedDriftPct) * 0.6));

  // Pillar 2: Tri-Contribution Share (15 pts)
  const triBandHits =
    (triShare.passedBands.heroInBand ? 1 : 0) +
    (triShare.passedBands.weaponsInBand ? 1 : 0) +
    (triShare.passedBands.relicsDeckInBand ? 1 : 0) +
    (triShare.passedBands.dominanceCapOk ? 1 : 0);
  const triContributionBalance = Math.round((triBandHits / 4) * 15);

  // Pillar 3: Difficulty × Pace Curve & Multi-Path Parity (15 pts)
  const slowStdRow = playerArchetypes.find(a => a.difficulty === 'standard' && a.profileId === 'slow_accurate');
  const calStdRow = playerArchetypes.find(a => a.difficulty === 'standard' && a.profileId === 'calibrated_human');
  const calChalRow = playerArchetypes.find(a => a.difficulty === 'challenging' && a.profileId === 'calibrated_human');
  const multiPathAndDifficulty = Math.max(
    0,
    Math.min(
      15,
      15 -
        Math.max(0, Math.round((standardSpreadPts - 12) * 0.5)) -
        (multiPathParity.blindSoupPassed ? 0 : 4) -
        (slowStdRow && slowStdRow.clearRate < 0.65 ? 3 : 0) -
        (calStdRow && (calStdRow.clearRate < 0.78 || calStdRow.clearRate > 0.95) ? 2 : 0) -
        (calChalRow && (calChalRow.clearRate < 0.55 || calChalRow.clearRate > 0.76) ? 2 : 0)
    )
  );

  // Pillar 4: Honest 15-Hero Parity on REAL Clear % (15 pts — NO `scoreRun()` compression!)
  const weakHeroes = fighters.filter(f => f.status === 'WEAK').length;
  const heroParity = Math.max(
    0,
    Math.min(
      15,
      15 -
        Math.max(0, Math.round((heroParitySummary.calHumanStdSpreadPp - 18) * 0.45)) -
        weakHeroes * 2 -
        (heroParitySummary.tabbySaneStdClear < 0.65 ? 2 : 0)
    )
  );

  // Pillar 5: 14-Archetype Parity & Shop Reachability (20 pts)
  const stdAvgArchetypes = archetypeMatrix.filter(r => r.difficulty === 'standard' && r.pace === 'average');
  const maxArchetypeMult =
    stdAvgArchetypes.length > 0 ? Math.max(...stdAvgArchetypes.map(r => r.powerMult)) : 1;
  const scalingStarvedArch = stdAvgArchetypes.filter(r => r.status === 'SCALING_STARVED');
  const shopStarvedArch = stdAvgArchetypes.filter(r => r.status === 'SHOP_STARVED');
  const runawayArch = stdAvgArchetypes.filter(r => r.status === 'RUNAWAY_OP');
  const archetypeParityAndReachability = Math.max(
    0,
    Math.min(
      20,
      20 -
        Math.max(0, Math.round((maxArchetypeMult - 1.40) * 12)) -
        scalingStarvedArch.length * 2 -
        shopStarvedArch.length * 2 -
        runawayArch.length * 2 -
        Math.min(6, shopReachability.hardFailures.length * 2)
    )
  );

  // Pillar 6: 36 Weapons, 72 Evos & Unions (15 pts)
  const maxWeaponMult = weapons[0]?.powerMult ?? 1;
  const deadEvos = weapons.filter(w => w.status === 'DEAD_EVO' || w.status === 'DEAD_EVO_BRANCH').length;
  const weakUnions = unions.filter(u => u.status === 'WEAK_UNION').length;
  const medianEvoLift = round2(median(weapons.map(w => w.evoLift)));
  const weaponAndEvoCraft = Math.max(
    0,
    Math.min(
      15,
      15 -
        Math.max(0, Math.round((maxWeaponMult - 1.85) * 8)) -
        Math.min(8, deadEvos) -
        Math.min(3, weakUnions) -
        (medianEvoLift < 1.12 ? 2 : 0)
    )
  );

  // Pillar 7: Relic Honesty, Pacing & Red-Team (10 pts)
  const neverTriggered = relics.filter(r => r.status === 'NEVER_TRIGGERED');
  const trapRelics = relics.filter(r => r.status === 'TRAP');
  const deadItems = relics.filter(r => r.status === 'DEAD_ITEM');
  const soupOpRelics = relics.filter(r => r.status === 'UNIVERSAL_SOUP_OP');
  const redTeamViolations = redTeam.filter(rt => rt.violation !== null);
  const hardRedTeamViolations = redTeamViolations.filter(
    rt => rt.violation?.includes('Non-finite') || (rt.avgBossMatches > 0 && rt.avgBossMatches < 2.5)
  );
  const relicHonestyAndRedTeam = Math.max(
    0,
    Math.min(
      10,
      10 -
        neverTriggered.length * 3 -
        trapRelics.length * 2 -
        Math.floor(deadItems.length / 2) -
        soupOpRelics.length -
        Math.min(3, stdBlowoutFloors.length) -
        Math.min(3, redTeamViolations.length) -
        Math.min(2, runawayViolations.length) -
        (nathanProbe.verdict === 'PASS' ? 0 : 1) -
        (nathanAxolotlProbe.verdict === 'PASS' ? 0 : 1)
    )
  );

  const hardFailures: string[] = [];
  const advisoryOutliers: string[] = [];

  for (const rt of hardRedTeamViolations) {
    hardFailures.push(`Red-Team severe blowout [${rt.id}]: ${rt.violation}`);
  }
  for (const rt of redTeamViolations) {
    if (!hardRedTeamViolations.includes(rt)) {
      advisoryOutliers.push(`Red-Team pacing alert [${rt.id}]: ${rt.violation}`);
    }
  }
  for (const rv of runawayViolations.slice(0, 5)) {
    if (rv.reason.includes('Non-finite')) {
      hardFailures.push(`Runaway non-finite explosion [${rv.fighter} + ${rv.weaponId}]: ${rv.reason}`);
    } else {
      advisoryOutliers.push(`Combo Hunter blowout [${rv.fighter} + ${rv.weaponId} + ${rv.relicIds.join('/')}]: ${rv.reason}`);
    }
  }
  if (neverTriggered.length > 0) {
    hardFailures.push(`Untriggered relics (${neverTriggered.length}): ${neverTriggered.map(r => r.id).join(', ')}`);
  }
  // REAL CI/check fail gates on Pillar 1 Calibration (<10% / <=12% quick) & Honest Pillar 4 Hero Parity!
  if (!calibration.passed) {
    hardFailures.push(
      `Pillar 1 calibration drift ${calibration.maxObservedDriftPct}% > ${calibration.maxAllowedDriftPct}% cap (${calibration.notes.join('; ')})`
    );
  }
  for (const hf of heroParitySummary.gateFailures) {
    hardFailures.push(hf);
  }

  // Gate B & Gate C advisory signals
  for (const bf of shopReachability.hardFailures.slice(0, 6)) {
    advisoryOutliers.push(bf);
  }
  for (const a of scalingStarvedArch) {
    advisoryOutliers.push(
      `Gate C SCALING_STARVED [${a.archetypeId}]: Ceiling ${Math.round(a.ceilingClearRate * 100)}%, Pivot ${Math.round(a.naturalPivotClearRate * 100)}%, Slope ${a.scalingSlope}×.`
    );
  }
  for (const a of shopStarvedArch) {
    advisoryOutliers.push(
      `Gate C SHOP_STARVED [${a.archetypeId}]: Ceiling ${Math.round(a.ceilingClearRate * 100)}% vs Pivot ${Math.round(a.naturalPivotClearRate * 100)}% (gap +${a.reachabilityGapPts}pt).`
    );
  }
  for (const a of runawayArch) {
    advisoryOutliers.push(
      `Gate C RUNAWAY_OP [${a.archetypeId}]: power=${a.powerMult.toFixed(2)}×, Boss=${a.avgBossSets} Sets, Blowout=${Math.round(a.blowoutRate * 100)}%.`
    );
  }
  if (medianEvoLift < 1.12) {
    advisoryOutliers.push(`ABSOLUTE_COLLAPSE warning: median weapon Evo lift is ${medianEvoLift.toFixed(2)}× (< 1.12×).`);
  }

  for (const fl of stdBlowoutFloors) {
    advisoryOutliers.push(
      `Experience Pacing: Standard F${fl.floor} too easy (${fl.avgWinClockLeftPct}% clock left vs 15–42% target, ${Math.round(fl.blowoutRate * 100)}% blowouts, ${fl.avgMatches.toFixed(1)} avg Sets).`
    );
  }
  if (vetStdRow.avgF6Sets > 0 && vetStdRow.avgF6Sets < 4.5) {
    advisoryOutliers.push(
      `VeteranEconBot Standard F6 Boss blowout (${vetStdRow.avgF6Sets} avg Sets, ${vetStdRow.avgWinClockLeftPct}% clock left).`
    );
  }
  for (const sh of steamrollerHeroes) {
    advisoryOutliers.push(
      `Hero steamroller: ${sh.fighter} (${Math.round(sh.clearRate * 100)}% Std / ${Math.round(sh.challengingClearRate * 100)}% Chal in ${sh.avgFightDurationSec}s avg fight).`
    );
  }
  for (const ep of epistasisRunaways.slice(0, 4)) {
    advisoryOutliers.push(
      `Synergy Epistasis runaway: ${ep.relicA} + ${ep.relicB} on ${ep.fighter} (pairLift=${ep.pairLift}×, epistasis=${ep.epistasis}×, F6=${ep.avgBossSets} Sets).`
    );
  }
  if (nathanAxolotlProbe.verdict !== 'PASS') {
    const f6a = nathanAxolotlProbe.floors.find(fl => fl.floor === LAB_FINAL_FLOOR);
    advisoryOutliers.push(
      `Nathan seed=99740 Standard Axolotl anti-blowout probe failed (cleared=${nathanAxolotlProbe.clearedMainClimb}, F6=${f6a?.matches ?? 0} Sets, ${f6a?.clockLeftPct ?? 0}% clock left).`
    );
  }

  // Advisory balance tuning signals (help us tune knobs cleanly without falsely breaking structural CI!)
  if (!triShare.passedBands.heroInBand) {
    advisoryOutliers.push(`Pillar 2 Hero share ${triShare.heroSharePct}% outside 20–35% target band.`);
  }
  if (!triShare.passedBands.weaponsInBand) {
    advisoryOutliers.push(`Pillar 2 Weapons share ${triShare.weaponsSharePct}% outside 30–45% target band.`);
  }
  if (!triShare.passedBands.relicsDeckInBand) {
    advisoryOutliers.push(`Pillar 2 Relics+Deck share ${triShare.relicsDeckSharePct}% outside 25–40% target band.`);
  }
  if (!triShare.passedBands.dominanceCapOk) {
    advisoryOutliers.push(`Pillar 2 Single relic dominance: ${triShare.maxSingleRelicId} at ${triShare.maxSingleRelicSharePct}% (>45% cap).`);
  }
  if (!multiPathParity.parityPassed) {
    advisoryOutliers.push(`Pillar 3 Multi-Path spread ${standardSpreadPts}pt (>12pt target).`);
  }
  if (!multiPathParity.blindSoupPassed) {
    advisoryOutliers.push(`Pillar 3 BlindSoupBot Standard clear ${Math.round(blindStd.clearRate * 100)}% (>=25% ceiling).`);
  }
  if (heroParitySummary.calHumanStdSpreadPp > 18) {
    advisoryOutliers.push(
      `Pillar 4 Honest Hero Parity spread ${heroParitySummary.calHumanStdSpreadPp}pp (top=${heroParitySummary.strongestHero} ${Math.round(heroParitySummary.calHumanStdMaxClear * 100)}%, bottom=${heroParitySummary.weakestHero} ${Math.round(heroParitySummary.calHumanStdMinClear * 100)}%).`
    );
  }
  if (nathanProbe.verdict !== 'PASS') {
    advisoryOutliers.push(`Nathan seed=66294 Big Brain Penguin did not clear F6 within 10m (cleared F${nathanProbe.floorsCleared} in ${nathanProbe.totalDurationSec}s).`);
  }
  for (const wp of Object.values(wifeRegressionProbes)) {
    if (wp.verdict !== 'PASS') {
      advisoryOutliers.push(`Regression probe [${wp.id}] REGRESSION: ${wp.notes}.`);
    }
  }

  const total =
    calibrationAccuracy +
    triContributionBalance +
    multiPathAndDifficulty +
    heroParity +
    archetypeParityAndReachability +
    weaponAndEvoCraft +
    relicHonestyAndRedTeam;

  return {
    mode,
    generatedAt: new Date().toISOString(),
    seedOffset,
    totalSimulatedClimbs,
    calibration,
    triShare,
    personaMatrix,
    multiPathParity,
    fighters,
    heroParitySummary,
    weapons,
    unions,
    relics,
    floorCurve,
    playerArchetypes,
    shopReachability,
    archetypeMatrix,
    synergyEpistasis,
    redTeam,
    runawaySearch: {
      trialsRun: runawayTrials,
      violations: runawayViolations,
    },
    nathanProbe,
    nathanAxolotlProbe,
    wifeRegressionProbes,
    scorecard: {
      total,
      pillars: {
        calibrationAccuracy,
        triContributionBalance,
        multiPathAndDifficulty,
        heroParity,
        archetypeParityAndReachability,
        weaponAndEvoCraft,
        relicHonestyAndRedTeam,
        // Backward-compatible legacy keys
        multiPathAndHeroParity: Math.round(((multiPathAndDifficulty + heroParity) / 30) * 20),
        relicHonestyAndLift: Math.round((relicHonestyAndRedTeam / 10) * 15),
        floorCurveAndRedTeam: Math.round((relicHonestyAndRedTeam / 10) * 15),
        fighterParity: heroParity,
        weaponParity: weaponAndEvoCraft,
        relicTriggerability: Math.max(0, 15 - neverTriggered.length * 3),
        floorCurve: Math.max(0, 15 - stdBlowoutFloors.length * 2),
        redTeamSafety: Math.max(0, 15 - redTeamViolations.length * 5),
        evoValue: Math.max(0, 10 - deadEvos),
      },
      hardFailures,
      advisoryOutliers,
    },
  };
};

export const formatSummitPeakBalanceMarkdown = (report: SummitPeakBalanceReport): string => {
  const lines: string[] = [
    `# Summit Peak 7-Pillar Balance Report (${report.mode})`,
    '',
    `Generated: ${report.generatedAt} · Seed Offset: ${report.seedOffset} · Total Simulated Climbs: **${report.totalSimulatedClimbs}**`,
    '',
    `## Executive Health Scorecard: **${report.scorecard.total} / 100**`,
    '',
    '| Pillar | Score |',
    '|---|---:|',
    `| 1. PostHog Human Calibration & Habit Realism | ${report.scorecard.pillars.calibrationAccuracy} / 10 |`,
    `| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | ${report.scorecard.pillars.triContributionBalance} / 15 |`,
    `| 3. Difficulty × Pace Curve & Multi-Path Parity | ${report.scorecard.pillars.multiPathAndDifficulty} / 15 |`,
    `| 4. 15-Hero Parity | ${report.scorecard.pillars.heroParity} / 15 |`,
    `| 5. 14-Archetype Parity & Shop Reachability (Gates B + C) | ${report.scorecard.pillars.archetypeParityAndReachability} / 20 |`,
    `| 6. 36-Weapon, 72-Evo Branch & Union Craft | ${report.scorecard.pillars.weaponAndEvoCraft} / 15 |`,
    `| 7. Relic Honesty (${report.relics.length}), Pacing & Red-Team | ${report.scorecard.pillars.relicHonestyAndRedTeam} / 10 |`,
    '',
  ];

  if (report.scorecard.hardFailures.length > 0) {
    lines.push('### Hard Failures', ...report.scorecard.hardFailures.map(f => `- **FAIL:** ${f}`), '');
  }
  if (report.scorecard.advisoryOutliers.length > 0) {
    lines.push('### Tuning Outliers to Address Next', ...report.scorecard.advisoryOutliers.map(f => `- ${f}`), '');
  }

  const calProfiles = (['calibrated_human', 'zero_reroll_casual', 'slow_accurate'] as const)
    .map(pid => ({ pid, rep: report.calibration.byProfile?.[pid] }))
    .filter((x): x is { pid: 'calibrated_human' | 'zero_reroll_casual' | 'slow_accurate'; rep: CalibrationDriftReport } => Boolean(x.rep));

  lines.push(
    '## Pillar 1 — Multi-Persona PostHog Human Calibration Drift Check',
    '',
    `Status: **${report.calibration.passed ? 'PASS' : 'DRIFT'}** (Max Drift: ${report.calibration.maxObservedDriftPct}% / ${report.calibration.maxAllowedDriftPct}% cap · CalHuman Mistake Rate: ${(report.calibration.observedMistakeRate * 100).toFixed(1)}% · Hint Rate: ${(report.calibration.observedHintRate * 100).toFixed(1)}%)`,
    '',
    '| Human Persona | 2T Sim / Target (Drift) | 3T Sim / Target (Drift) | 4T Sim / Target (Drift) | Max Drift | Verdict |',
    '|---|---|---|---|---:|---|',
    ...(calProfiles.length > 0
      ? calProfiles.map(({ pid, rep }) => {
          const fmt = (t: 2 | 3 | 4) => {
            const c = rep.traitChecks.find(x => x.traits === t);
            return c ? `${c.observedMedianMs}ms / ${c.targetMedianMs}ms (${c.driftPct}%)` : '—';
          };
          return `| \`${pid}\` | ${fmt(2)} | ${fmt(3)} | ${fmt(4)} | **${rep.maxObservedDriftPct}%** | ${rep.passed ? 'PASS' : 'DRIFT'} |`;
        })
      : report.calibration.traitChecks.map(
          c =>
            `| \`calibrated_human\` ${c.traits}T | ${c.observedMedianMs}ms / ${c.targetMedianMs}ms (${c.driftPct}%) | — | — | ${c.driftPct}% | ${c.withinBudget ? 'PASS' : 'DRIFT'} |`
        )),
    '',
    '## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)',
    '',
    `Ablation Pairs: **${report.triShare.ablationPairsEvaluated}** · Single Relic Dominance: **${report.triShare.maxSingleRelicId ?? 'none'} (${report.triShare.maxSingleRelicSharePct}%)** (Cap <= 45%)`,
    '',
    '| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |',
    '|---|---:|---|---:|---|',
    `| Hero Passive & Rule-Breaker | **${report.triShare.heroSharePct}%** | 20% – 35% | ${report.triShare.directAttributionPct.hero}% | ${report.triShare.passedBands.heroInBand ? 'PASS' : 'OUTSIDE'} |`,
    `| Weapons, Evos, Unions & Procs | **${report.triShare.weaponsSharePct}%** | 30% – 45% | ${report.triShare.directAttributionPct.weapons}% | ${report.triShare.passedBands.weaponsInBand ? 'PASS' : 'OUTSIDE'} |`,
    `| Relics, Deck & Board Forge | **${report.triShare.relicsDeckSharePct}%** | 25% – 40% | ${report.triShare.directAttributionPct.relicsAndDeck}% (Base ${report.triShare.directAttributionPct.baseBoard}%) | ${report.triShare.passedBands.relicsDeckInBand ? 'PASS' : 'OUTSIDE'} |`,
    '',
    '## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet',
    '',
    `Multi-Path Spread (A/B/C): **Std ${report.multiPathParity.standardSpreadPts}pt** (Cap <= 12pt) · Chal ${report.multiPathParity.challengingSpreadPts}pt · BB ${report.multiPathParity.bigBrainSpreadPts}pt · BlindSoup Std: **${Math.round(report.multiPathParity.blindSoupStandardClear * 100)}%** (<25% cap) · ZeroReroll Unspent Coins: **${report.multiPathParity.zeroRerollUnspentCoinPct}%** (<25% target)`,
    '',
    '| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |',
    '|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|',
    ...report.personaMatrix.map(
      r =>
        `| ${r.difficulty} | ${r.persona} | ${r.runs} | **${Math.round(r.clearRate * 100)}%** | ${Math.round(r.targetMinClear * 100)}–${Math.round(r.targetMaxClear * 100)}% | ${r.avgFloorsCleared.toFixed(1)} | ${r.avgF6DmgPerSet} | ${r.avgFightDurationSec}s | ${r.avgUnspentCoinPct}% | ${r.avgHintsUsed.toFixed(1)} | ${r.avgCraftActions.toFixed(1)} | ${r.avgUnionsFused.toFixed(1)} | ${r.withinTarget ? 'PASS' : 'TUNE'} |`
    ),
    '',
    `## Honest 15-Hero Parity Matrix (REAL Clear % · Independent Seeds: ${report.heroParitySummary.seedsPerHeroStd} Std / ${report.heroParitySummary.seedsPerHeroChal} Chal / ${report.heroParitySummary.seedsPerHeroBB} BB per Hero)`,
    '',
    `Calibrated Human Std Spread: **${report.heroParitySummary.calHumanStdSpreadPp}pp** (${report.heroParitySummary.strongestHero} **${Math.round(report.heroParitySummary.calHumanStdMaxClear * 100)}%** vs ${report.heroParitySummary.weakestHero} **${Math.round(report.heroParitySummary.calHumanStdMinClear * 100)}%**) · ` +
      `Chal Spread: **${report.heroParitySummary.calHumanChalSpreadPp}pp** · BB Spread: **${report.heroParitySummary.calHumanBBSpreadPp}pp** · ` +
      `Orange Tabby Sane (<=3H) **${Math.round(report.heroParitySummary.tabbySaneStdClear * 100)}%** vs Aggressive (<=7H) **${Math.round(report.heroParitySummary.tabbyAggressiveStdClear * 100)}%** · Gate: **${report.heroParitySummary.gatePassed ? 'PASS' : 'FAIL'}**`,
    '',
    '| Rank | Hero | CalHuman Std (Wilson 95% CI) | Slow Std | ZeroRR Std | Chal % | BB % | F1–F6 Deaths (Std) | Timeout/Heart | Hints@Loss | Status |',
    '|---:|---|---|---:|---:|---:|---:|---|---|---:|---|',
    ...report.fighters.map((f, i) => {
      const ci = f.clearRateCI;
      const deathStr = `F1:${f.deathFloorCounts[1]} F2:${f.deathFloorCounts[2]} F3:${f.deathFloorCounts[3]} F4:${f.deathFloorCounts[4]} F5:${f.deathFloorCounts[5]} F6:${f.deathFloorCounts[6]}`;
      const splitStr = `${f.timeoutDeaths}T / ${f.heartDeaths}H (${Math.round(f.timeoutDeathShare * 100)}% T)`;
      return `| ${i + 1} | ${f.fighter} | **${Math.round(ci.rate * 100)}%** [${Math.round(ci.ciLow * 100)}–${Math.round(ci.ciHigh * 100)}%] | ${Math.round(f.slowAccurateStdClearRate * 100)}% | ${Math.round(f.zeroRerollStdClearRate * 100)}% | ${Math.round(f.challengingClearRate * 100)}% | ${Math.round(f.bigBrainClearRate * 100)}% | ${deathStr} | ${splitStr} | ${f.avgHintsUnusedOnLoss.toFixed(1)} | **${f.status}** |`;
    }),
    '',
    '## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)',
    '',
    '| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|',
    ...report.floorCurve.map(
      fl =>
        `| ${fl.difficulty} | F${fl.floor} | ${Math.round(fl.clearRate * 100)}% | ${fl.avgMatches.toFixed(1)} (${fl.minWinSets}) | ${fl.avgDurationSec}s | ${fl.avgDmgPerSet} | **${fl.avgWinClockLeftPct}%** | ${Math.round(fl.blowoutRate * 100)}% | ${Math.round(fl.nailBiterRate * 100)}% | ${fl.clockInTargetBand ? 'OK' : 'TUNE'} | ${fl.avgBiggestChain} |`
    ),
    '',
    '## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)',
    '',
    '| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...report.playerArchetypes.map(
      a =>
        `| ${a.difficulty} | ${a.label} | ${a.runs} | **${Math.round(a.clearRate * 100)}%** | ${a.avgFloorsCleared.toFixed(1)} | **${a.avgWinClockLeftPct}%** | ${a.avgF6Sets.toFixed(1)} | ${a.avgFightDurationSec}s | ${Math.round(a.blowoutRate * 100)}% | ${Math.round(a.nailBiterRate * 100)}% |`
    ),
    '',
    formatShopReachabilityMarkdown(report.shopReachability),
    formatArchetypeMatrixMarkdown(report.archetypeMatrix),
    '## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit',
    '',
    '| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |',
    '|---|---|---:|---:|---:|---:|---:|---|',
    ...report.synergyEpistasis.map(
      e =>
        `| \`${e.relicA}\` + \`${e.relicB}\` | ${e.fighter} | ${e.liftA.toFixed(2)}× | ${e.liftB.toFixed(2)}× | **${e.pairLift.toFixed(2)}×** | ${e.epistasis.toFixed(2)}× | ${e.avgBossSets.toFixed(1)} | ${e.status} |`
    ),
    '',
    '## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe',
    '',
    `Verdict: **${report.nathanProbe.verdict}** · Cleared Main Climb: **${report.nathanProbe.clearedMainClimb ? 'YES' : 'NO'}** (F${report.nathanProbe.floorsCleared}/6) · Total Combat: **${report.nathanProbe.totalDurationSec}s** (${(report.nathanProbe.totalDurationSec / 60).toFixed(1)}m vs. v0.1.480 18.2m F5 loss!) · Sets: ${report.nathanProbe.totalMatches} · Peak Chain: **${report.nathanProbe.biggestChainDamage}**`,
    '',
    '| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |',
    '|---:|:---:|---:|---:|---:|---:|---:|---:|',
    ...report.nathanProbe.floors.map(
      fl =>
        `| F${fl.floor} | ${fl.won ? 'YES' : 'NO'} | ${fl.matches} | ${fl.durationSec}s | ${fl.clockLeftPct}% | ${fl.avgDmgPerSet} | ${fl.foeMaxHp} | ${fl.biggestChain} |`
    ),
    '',
    '## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)',
    '',
    `Verdict: **${report.nathanAxolotlProbe.verdict}** · Cleared Main Climb: **${report.nathanAxolotlProbe.clearedMainClimb ? 'YES' : 'NO'}** (F${report.nathanAxolotlProbe.floorsCleared}/6) · Total Combat: **${report.nathanAxolotlProbe.totalDurationSec}s** · Sets: ${report.nathanAxolotlProbe.totalMatches} · Peak Chain: **${report.nathanAxolotlProbe.biggestChainDamage}**`,
    '',
    '| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |',
    '|---:|:---:|---:|---:|---:|---:|---:|---:|',
    ...report.nathanAxolotlProbe.floors.map(
      fl =>
        `| F${fl.floor} | ${fl.won ? 'YES' : 'NO'} | ${fl.matches} | ${fl.durationSec}s | ${fl.clockLeftPct}% | ${fl.avgDmgPerSet} | ${fl.foeMaxHp} | ${fl.biggestChain} |`
    ),
    '',
    '## Wife PostHog Regression Probes (Cairn Turtle F6 · Sly Fox 3T · Orange Tabby 2-Heart)',
    '',
    '| Probe | Hero | Seeds | Clears | Key Survival | Extra | Verdict |',
    '|---|---|---|---:|---:|---|---|',
    ...Object.values(report.wifeRegressionProbes).map(
      p =>
        `| ${p.label} | ${p.fighter} | ${p.seeds.slice(0, 2).join(', ')} (+${Math.max(0, p.seeds.length - 2)}) | **${p.clears}/${p.runs}** (${Math.round(p.clearRate * 100)}%) | ${p.keyFloorSurvivalLabel}: ${Math.round(p.keyFloorSurvivalRate * 100)}% | ${p.s4ZeroBoardRate !== undefined ? `s4=0: ${round1(p.s4ZeroBoardRate * 100)}% · ` : ''}${p.timeoutDeaths}T/${p.heartDeaths}H | **${p.verdict}** |`
    ),
    '',
    `## Pillar 4 — 36 Weapons & 72 Evolution Branches`,
    '',
    '| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |',
    '|---|---:|---:|---:|---:|---:|---:|---|',
    ...report.weapons.map(
      w =>
        `| ${w.name} | T${w.rarity} | ${w.powerMult.toFixed(2)}× | ${w.evoLiftA.toFixed(2)}× | ${w.evoLiftB.toFixed(2)}× | ${w.branchSkewRatio.toFixed(2)}× | ${Math.round(w.clearRate * 100)}% | ${w.status} |`
    ),
    '',
    `## Phase-1 Iconic Cross-Unions (${report.unions.length} Evaluated)`,
    '',
    '| Union | Pair | Lift vs Base | Status |',
    '|---|---|---:|---|',
    ...report.unions.map(u => `| ${u.name} | ${u.parentA} + ${u.parentB} | ${u.unionLift.toFixed(2)}× | ${u.status} |`),
    '',
    `## Flagged Relics (${report.relics.filter(r => r.status !== 'OK').length} / ${report.relics.length})`,
    '',
    '| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |',
    '|---|---:|---:|---:|---:|---:|---|',
    ...report.relics
      .filter(r => r.status !== 'OK')
      .map(
        r =>
          `| ${r.name} (\`${r.id}\`) | T${r.rarity} | ${r.compositeLift.toFixed(2)}× | ${r.neutralCompositeLift.toFixed(2)}× | ${r.dmgLift.toFixed(2)}× | ${r.triggerCount} | ${r.status} |`
      ),
    '',
    `## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (${report.runawaySearch.trialsRun} trials · ${report.runawaySearch.violations.length} findings)`,
    '',
    '| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |',
    '|---|---:|---:|---:|---:|---:|---:|---|',
    ...report.redTeam.map(
      rt =>
        `| ${rt.label} | ${Math.round(rt.clearRate * 100)}% | ${rt.avgBossMatches.toFixed(1)} | ${rt.avgBossClockLeftPct}% | ${Math.round(rt.blowoutRate * 100)}% | ${rt.maxChainDamage} | ${rt.avgFloor8Reached.toFixed(1)} | ${rt.violation ?? 'OK'} |`
    ),
    ''
  );

  return lines.join('\n');
};
