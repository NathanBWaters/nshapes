/**
 * Deep Multi-Hour "State of Balance" Marathon Benchmark Engine (`npm run balance:marathon`).
 *
 * Pure TypeScript (zero React Native / `fs` dependencies) so parallel CPU worker shards,
 * resumable checkpoints, and Jest tests all share identical deterministic math.
 *
 * Closes the 4 major simulation gaps of fast (~2 min) balance checks:
 *   M1. Exhaustive All-1,540 Weapon Pairs Matrix (`56 × 55 / 2`) — true epistasis + 95% CI + anti-synergy traps
 *   M2. Multi-Generation Evolutionary 4- & 6-Weapon Belt × All-168-Evolutions Discovery across all 15 Fighters
 *   M3. 8 Distinct Human Player Archetypes × All 56 Weapons & All 168 Evolutions (Playstyle Sensitivity + 95% CI)
 *   M4. 8 Real Enemy / Hazard / Board-Dimension / Endless Encounter Buckets × All 56 Weapons & All 15 Fighters
 *   M5. Organic Starfall Summit Draft Runs (`simulateSpireClimb` across 15 Fighters × A0/A8/A15/A20 + Endless)
 *   M6. Full 61-Level Campaign Audit × 4 Real Player Archetypes (authentic progression saves, spikes & lethality walls)
 */
import type { CharacterName } from '@/types';
import type { AdventureSave, LevelDef } from '../types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '../data/armory';
import { WEAPON_EVOLUTIONS, defaultEvolutionForWeapon, evolutionsForWeapon } from '../data/evolutions';
import { FIGHTERS } from '../data/fighters';
import { LEVELS, getLevel } from '../data/levels';
import { weaponRole, type WeaponRole } from '../data/weaponRoles';
import { MAX_WEAPON_LEVEL } from '../data/weaponStats';
import {
  BOTS,
  CALIBRATED_HUMAN_CLEAN,
  simulateRun,
  type BotProfile,
} from '../engine/bot';
import { fixUnderstudyOrder, typicalMaxBelt } from '../engine/botBuilds';
import { totalCompoundingFightMult } from '../engine/fight';
import { createRng } from '../engine/rng';
import { createMaxedSave } from '../progress';
import { generateSpireEncounter } from '@/spire/data/encounters';
import { spireEncounterToLevel } from '@/spire/engine/bridge';
import { createSpireRun } from '@/spire/engine/runState';
import { simulateSpireClimb } from '@/spire/engine/bot';
import { computeClearScore } from './gauntlet';
import { benches, gearAt } from './lab';
import { buildRedTeamLevel, buildRedTeamSave } from './redTeam';

// ─── Presets & Mode Budgets ──────────────────────────────────────────────────

export type MarathonMode = 'smoke' | 'deep' | 'marathon';

export interface MarathonConfig {
  mode: MarathonMode;
  /** M1: Seeds per unordered weapon pair (1,540 total pairs in deep/marathon; subset in smoke) */
  pairLimit: number;
  pairSeeds: number;
  /** M2: Evolutionary belt × all-168-evo search across all 15 fighters */
  evoSearchFighters: readonly CharacterName[];
  evoSearchPopulation: number;
  evoSearchGenerations: number;
  evoSearchSeedsPerEval: number;
  /** M3: 8 Player Archetypes × Weapons & 6 Player Archetypes × Evolutions */
  archetypeWeaponSeeds: number;
  archetypeEvoSeeds: number;
  archetypeEvoLimit: number;
  /** M4: 8 Encounter Buckets × Weapons & Fighters */
  encounterWeaponSeeds: number;
  encounterFighterSeeds: number;
  /** M5: Full Organic Starfall Summit Climbs */
  spireA0RunsPerFighterPerBot: number;
  spireHighAscRunsPerFighter: number;
  spireEndlessRunsPerFighter: number;
  /** M6: Full 61-Level Campaign × 4 Player Archetypes */
  campaignLevelLimit: number;
  campaignSeedsPerLevelPerBot: number;
}

export const MARATHON_PRESETS: Readonly<Record<MarathonMode, MarathonConfig>> = {
  smoke: {
    mode: 'smoke',
    pairLimit: 24,
    pairSeeds: 2,
    evoSearchFighters: ['Orange Tabby', 'Emperor Penguin', 'Sly Fox'],
    evoSearchPopulation: 6,
    evoSearchGenerations: 2,
    evoSearchSeedsPerEval: 2,
    archetypeWeaponSeeds: 2,
    archetypeEvoSeeds: 2,
    archetypeEvoLimit: 18,
    encounterWeaponSeeds: 2,
    encounterFighterSeeds: 2,
    spireA0RunsPerFighterPerBot: 1,
    spireHighAscRunsPerFighter: 1,
    spireEndlessRunsPerFighter: 1,
    campaignLevelLimit: 12,
    campaignSeedsPerLevelPerBot: 2,
  },
  deep: {
    mode: 'deep',
    pairLimit: 2346,
    pairSeeds: 3,
    evoSearchFighters: FIGHTERS.map(f => f.name),
    evoSearchPopulation: 16,
    evoSearchGenerations: 5,
    evoSearchSeedsPerEval: 3,
    archetypeWeaponSeeds: 6,
    archetypeEvoSeeds: 4,
    archetypeEvoLimit: 207,
    encounterWeaponSeeds: 4,
    encounterFighterSeeds: 6,
    spireA0RunsPerFighterPerBot: 4,
    spireHighAscRunsPerFighter: 3,
    spireEndlessRunsPerFighter: 3,
    campaignLevelLimit: 61,
    campaignSeedsPerLevelPerBot: 6,
  },
  marathon: {
    mode: 'marathon',
    pairLimit: 2346,
    pairSeeds: 64,
    evoSearchFighters: FIGHTERS.map(f => f.name),
    evoSearchPopulation: 69,
    evoSearchGenerations: 24,
    evoSearchSeedsPerEval: 10,
    archetypeWeaponSeeds: 120,
    archetypeEvoSeeds: 110,
    archetypeEvoLimit: 207,
    encounterWeaponSeeds: 112,
    encounterFighterSeeds: 180,
    spireA0RunsPerFighterPerBot: 300,
    spireHighAscRunsPerFighter: 200,
    spireEndlessRunsPerFighter: 150,
    campaignLevelLimit: 61,
    campaignSeedsPerLevelPerBot: 160,
  },
};

// ─── 8 Orthogonal Human Player Archetypes ────────────────────────────────────

export type PlayerArchetypeId =
  | 'calibrated_human'
  | 'slow_accurate'
  | 'fast_sloppy'
  | 'parry_master'
  | 'parry_skipper'
  | 'hint_hoarder'
  | 'hint_heavy'
  | 'evo_strategist';

export interface PlayerArchetypeDef {
  id: PlayerArchetypeId;
  label: string;
  summary: string;
  profile: BotProfile;
}

export const PLAYER_ARCHETYPES: readonly PlayerArchetypeDef[] = [
  {
    id: 'calibrated_human',
    label: 'Calibrated Human',
    summary: 'PostHog-calibrated median player (4.0s 3T, 6.4% mistakes, balanced parries/hints)',
    profile: CALIBRATED_HUMAN_CLEAN,
  },
  {
    id: 'slow_accurate',
    label: 'Slow & Careful',
    summary: 'Deliberate casual/older player (6.0s 3T, 2% mistakes, patient 5s+ matches)',
    profile: {
      ...CALIBRATED_HUMAN_CLEAN,
      name: 'slow_accurate',
      baseReactionSec: 1.2,
      secondsPerAttribute: 1.6,
      highTraitSecondsPerAttribute: 2.1,
      mistakeRate: 0.02,
      hintEagerness: 0.35,
      boldness: 0.08,
      searchCare: 0.55,
      parryFocus: 0.65,
      perfectParryWaitChance: 0.04,
    },
  },
  {
    id: 'fast_sloppy',
    label: 'Fast & Sloppy',
    summary: 'Speed-clicker (2.3s 3T, 18% mistakes, high boldness, breaks Glass/Snowball often)',
    profile: {
      ...CALIBRATED_HUMAN_CLEAN,
      name: 'fast_sloppy',
      baseReactionSec: 0.45,
      secondsPerAttribute: 0.62,
      highTraitSecondsPerAttribute: 1.05,
      mistakeRate: 0.18,
      nearMissRate: 0.78,
      hintEagerness: 0.05,
      boldness: 0.55,
      searchCare: 0.15,
      parryFocus: 0.45,
      perfectParryWaitChance: 0.0,
    },
  },
  {
    id: 'parry_master',
    label: 'Parry Master',
    summary: 'Defensive rhythm specialist (3.2s 3T, 4% mistakes, 98% parry focus, 55% perfect parry wait)',
    profile: {
      ...CALIBRATED_HUMAN_CLEAN,
      name: 'parry_master',
      baseReactionSec: 0.65,
      secondsPerAttribute: 0.85,
      highTraitSecondsPerAttribute: 1.25,
      mistakeRate: 0.04,
      hintEagerness: 0.15,
      searchCare: 0.65,
      parryFocus: 0.98,
      perfectParryWaitChance: 0.55,
    },
  },
  {
    id: 'parry_skipper',
    label: 'Parry Skipper',
    summary: 'Pure board-aggro player who ignores telegraphed parries (3.4s 3T, 5% parry focus)',
    profile: {
      ...CALIBRATED_HUMAN_CLEAN,
      name: 'parry_skipper',
      baseReactionSec: 0.7,
      secondsPerAttribute: 0.9,
      highTraitSecondsPerAttribute: 1.35,
      mistakeRate: 0.06,
      hintEagerness: 0.12,
      searchCare: 0.45,
      parryFocus: 0.05,
      perfectParryWaitChance: 0.0,
    },
  },
  {
    id: 'hint_hoarder',
    label: 'Hint Hoarder',
    summary: 'Never touches the hint bulb (3.8s 3T, 0% hint usage — rewards Seeker Lens / Blind Genius)',
    profile: {
      ...CALIBRATED_HUMAN_CLEAN,
      name: 'hint_hoarder',
      baseReactionSec: 0.75,
      secondsPerAttribute: 1.0,
      highTraitSecondsPerAttribute: 1.45,
      mistakeRate: 0.05,
      hintEagerness: 0.0,
      searchCare: 0.55,
      parryFocus: 0.7,
    },
  },
  {
    id: 'hint_heavy',
    label: 'Hint Spammer',
    summary: 'Leans heavily on Hints whenever scanning slows (4.5s 3T, 95% hint eagerness)',
    profile: {
      ...CALIBRATED_HUMAN_CLEAN,
      name: 'hint_heavy',
      baseReactionSec: 0.9,
      secondsPerAttribute: 1.2,
      highTraitSecondsPerAttribute: 1.7,
      mistakeRate: 0.07,
      hintEagerness: 0.95,
      searchCare: 0.3,
      parryFocus: 0.6,
    },
  },
  {
    id: 'evo_strategist',
    label: 'Evo Strategist',
    summary: 'High-skill optimizer (2.4s 3T, 3% mistakes, 92% search care, chases Rainbows/Evos/Parries)',
    profile: {
      ...CALIBRATED_HUMAN_CLEAN,
      name: 'evo_strategist',
      baseReactionSec: 0.5,
      secondsPerAttribute: 0.65,
      highTraitSecondsPerAttribute: 1.0,
      findTimeSigma: 0.55,
      mistakeRate: 0.03,
      huntsRainbows: true,
      hintEagerness: 0.1,
      searchCare: 0.92,
      parryFocus: 0.88,
      perfectParryWaitChance: 0.3,
    },
  },
];

export const EVO_ARCHETYPE_IDS: readonly PlayerArchetypeId[] = [
  'calibrated_human',
  'slow_accurate',
  'fast_sloppy',
  'parry_master',
  'parry_skipper',
  'hint_hoarder',
  'hint_heavy',
  'evo_strategist',
];

export const CAMPAIGN_ARCHETYPE_IDS: readonly PlayerArchetypeId[] = [
  'slow_accurate',
  'calibrated_human',
  'fast_sloppy',
  'parry_master',
  'parry_skipper',
  'evo_strategist',
];

export const getArchetype = (id: PlayerArchetypeId): PlayerArchetypeDef =>
  PLAYER_ARCHETYPES.find(a => a.id === id) ?? PLAYER_ARCHETYPES[0];

// ─── 8 Real Enemy / Hazard / Dimension / Endless Encounter Buckets ───────────

export type EncounterBucketId =
  | 'early_3d'
  | 'trap_hazard'
  | 'multi_wave'
  | 'mid_4d_surge'
  | 'endgame_5d_overlord'
  | 'fast_parry_a18'
  | 'summit_mid'
  | 'endless_stress';

export interface EncounterBucketDef {
  id: EncounterBucketId;
  label: string;
  mode: 'adventure' | 'spire';
  gearLevel: number;
  fighter: CharacterName;
  baseBelt: readonly string[];
  backupWeapons: readonly string[];
  fighterBelt: readonly string[];
  scalingRateMult?: number;
  buildLevels: () => LevelDef[];
}

const spireBucketLevel = (act: number, row: number, kind: 'skirmish' | 'elite' | 'boss', ascension: number, seed: number): LevelDef => {
  const run = createSpireRun('Panda', ascension, seed);
  const enc = generateSpireEncounter({
    act,
    row,
    kind,
    ascension,
    rng: createRng(seed),
    id: `marathon-${act}-${row}-${kind}-a${ascension}-${seed}`,
  });
  return spireEncounterToLevel(run, enc);
};

export const ENCOUNTER_BUCKETS: readonly EncounterBucketDef[] = [
  {
    id: 'early_3d',
    label: 'Early 3D Skirmish',
    mode: 'adventure',
    gearLevel: 2,
    fighter: 'Orange Tabby',
    baseBelt: ['flint-spark', 'mending-charm'],
    backupWeapons: ['blast-powder', 'field-stone'],
    fighterBelt: ['blast-powder', 'mending-charm'],
    buildLevels: () => [getLevel('1-5'), getLevel('2-1')],
  },
  {
    id: 'trap_hazard',
    label: 'Trap & Hazard Spam',
    mode: 'adventure',
    gearLevel: 3,
    fighter: 'Corgi',
    baseBelt: ['blast-powder', 'mending-charm', 'field-stone'],
    backupWeapons: ['flint-spark', 'echo-stone', 'war-drum'],
    fighterBelt: ['blast-powder', 'mending-charm', 'field-stone'],
    buildLevels: () => [getLevel('2-3'), getLevel('3-2'), getLevel('4-6')],
  },
  {
    id: 'multi_wave',
    label: 'Multi-Wave Endurance',
    mode: 'adventure',
    gearLevel: 4,
    fighter: 'Panda',
    baseBelt: ['blast-powder', 'rainbow-charm', 'mending-charm'],
    backupWeapons: ['war-drum', 'echo-stone', 'field-stone'],
    fighterBelt: ['blast-powder', 'rainbow-charm', 'mending-charm'],
    buildLevels: () => [getLevel('3-3'), getLevel('5-5B')],
  },
  {
    id: 'mid_4d_surge',
    label: '4D & Shading Surge',
    mode: 'adventure',
    gearLevel: 4,
    fighter: 'Sly Fox',
    baseBelt: ['flint-spark', 'echo-stone', 'mending-charm'],
    backupWeapons: ['blast-powder', 'war-drum', 'mirror-shard'],
    fighterBelt: ['flint-spark', 'echo-stone', 'mending-charm'],
    buildLevels: () => [getLevel('3-1'), getLevel('4-8'), getLevel('4-11')],
  },
  {
    id: 'endgame_5d_overlord',
    label: '5D Endgame Overlords',
    mode: 'adventure',
    gearLevel: 5,
    fighter: 'Axolotl',
    baseBelt: ['blast-powder', 'echo-stone', 'rainbow-charm', 'mending-charm'],
    backupWeapons: ['war-drum', 'mirror-shard', 'snowball'],
    fighterBelt: ['blast-powder', 'echo-stone', 'rainbow-charm', 'mending-charm'],
    buildLevels: () => [getLevel('5-5'), getLevel('5-5C')],
  },
  {
    id: 'fast_parry_a18',
    label: 'Fast-Parry A18 Boss',
    mode: 'spire',
    gearLevel: 4,
    fighter: 'Emperor Penguin',
    baseBelt: ['blast-powder', 'rainbow-charm', 'mirror-shard', 'mending-charm'],
    backupWeapons: ['war-drum', 'echo-stone', 'snowball'],
    fighterBelt: ['blast-powder', 'rainbow-charm', 'mirror-shard', 'mending-charm'],
    buildLevels: () => [spireBucketLevel(1, 8, 'boss', 18, 9101), spireBucketLevel(2, 6, 'elite', 18, 9102)],
  },
  {
    id: 'summit_mid',
    label: 'Summit Act 1–2 Bosses',
    mode: 'spire',
    gearLevel: 4,
    fighter: 'Panda',
    baseBelt: ['rainbow-charm', 'time-drop', 'mending-charm'],
    backupWeapons: ['blast-powder', 'war-drum', 'echo-stone'],
    fighterBelt: ['rainbow-charm', 'time-drop', 'mending-charm'],
    buildLevels: () => [spireBucketLevel(1, 8, 'boss', 0, 9201), spireBucketLevel(2, 8, 'boss', 0, 9202)],
  },
  {
    id: 'endless_stress',
    label: 'Endless Act 3 (3× Scale)',
    mode: 'spire',
    gearLevel: 5,
    fighter: 'Monkey',
    baseBelt: ['blast-powder', 'rainbow-charm', 'mirror-shard', 'snowball', 'mending-charm'],
    backupWeapons: ['war-drum', 'echo-stone', 'catalyst-prism'],
    fighterBelt: ['blast-powder', 'rainbow-charm', 'mirror-shard', 'snowball', 'mending-charm'],
    scalingRateMult: 3.0,
    buildLevels: () => [spireBucketLevel(3, 8, 'boss', 0, 9301)],
  },
];

// ─── Statistical Helpers ─────────────────────────────────────────────────────

export const statMean = (xs: readonly number[]): number =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

export const statStdErr = (xs: readonly number[]): number => {
  if (xs.length < 2) return 0;
  const m = statMean(xs);
  let sumSq = 0;
  for (const x of xs) sumSq += (x - m) * (x - m);
  return Math.sqrt(sumSq / (xs.length * (xs.length - 1)));
};

export const statCi95 = (xs: readonly number[]): number => 1.96 * statStdErr(xs);

export const statGeomean = (xs: readonly number[]): number => {
  const pos = xs.filter(x => Number.isFinite(x) && x > 0);
  if (pos.length === 0) return 0;
  return Math.exp(pos.reduce((acc, x) => acc + Math.log(x), 0) / pos.length);
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

const buildSaveForBelt = (params: {
  fighter: CharacterName;
  belt: readonly string[];
  level: number;
  evos?: Record<string, string>;
  extraArmory?: readonly string[];
}): AdventureSave => {
  const ordered = fixUnderstudyOrder([...params.belt]);
  const base = createMaxedSave();
  const lv = Math.min(MAX_WEAPON_LEVEL, Math.max(1, params.level));
  const gear = gearAt(lv, false);
  const equippedEvolutions: Record<string, string> = {};
  for (const id of ordered) {
    const evoId = params.evos?.[id] ?? defaultEvolutionForWeapon(id)?.id;
    if (evoId) equippedEvolutions[id] = evoId;
  }
  return {
    ...base,
    ...gear,
    selectedFighter: params.fighter,
    armory: Array.from(new Set([...ordered, ...(params.extraArmory ?? [])])),
    charms: ordered,
    equippedEvolutions,
  };
};

const dedupBeltWithCandidate = (
  baseBelt: readonly string[],
  backupWeapons: readonly string[],
  candidateId: string,
): string[] => {
  const belt = [...baseBelt];
  if (belt.includes(candidateId)) {
    const replacement = backupWeapons.find(b => b !== candidateId && !belt.includes(b));
    if (replacement) belt[belt.indexOf(candidateId)] = replacement;
  }
  return fixUnderstudyOrder([...belt, candidateId]);
};

// ─── Result Interfaces ───────────────────────────────────────────────────────

export interface PairMatrixRow {
  a: string;
  b: string;
  pairLift: number;
  pairLiftCi95: number;
  soloA: number;
  soloB: number;
  epistasis: number;
  meanDamage: number;
  maxMult: number;
  maxEvoCounter: number;
  seeds: number;
}

export interface PairsShardResult {
  soloDamage: Record<string, number>;
  emptyDamage: number;
  rows: PairMatrixRow[];
  fightsRun: number;
}

export interface DiscoveredBuildRow {
  arena: 'adv_5_5_stress' | 'summit_a18_endless';
  fighter: CharacterName;
  weapons: string[];
  evolutions: Record<string, string>;
  fitness: number;
  winRate: number;
  avgSets: number;
  minSets: number;
  blowoutRate: number;
  meanDamage: number;
  maxMult: number;
}

export interface EvolutionaryShardResult {
  topBuilds: DiscoveredBuildRow[];
  weaponEliteCounts: Record<string, number>;
  evoEliteCounts: Record<string, number>;
  weaponTestedCounts: Record<string, number>;
  evoTestedCounts: Record<string, number>;
  evaluationsRun: number;
  fightsRun: number;
}

export interface ArchetypeWeaponCell {
  meanScore: number;
  ci95: number;
  winRate: number;
  survRate: number;
  meanDamage: number;
}

export interface ArchetypeWeaponRow {
  weaponId: string;
  name: string;
  role: WeaponRole;
  byArchetype: Record<PlayerArchetypeId, ArchetypeWeaponCell>;
  overallMean: number;
  sensitivityMaxOverMin: number;
  bestArchetype: PlayerArchetypeId;
  worstArchetype: PlayerArchetypeId;
}

export interface ArchetypeEvoRow {
  evoId: string;
  name: string;
  weaponId: string;
  byArchetype: Record<string, { lift: number; ci95: number; igniteRate: number; trigs: number }>;
  overallLift: number;
  sensitivityMaxOverMin: number;
  bestArchetype: PlayerArchetypeId;
  worstArchetype: PlayerArchetypeId;
}

export interface ArchetypesShardResult {
  weapons: ArchetypeWeaponRow[];
  evolutions: ArchetypeEvoRow[];
  fightsRun: number;
}

export interface EncounterCell {
  meanScore: number;
  ci95: number;
  winRate: number;
  survRate: number;
  meanDamage: number;
}

export interface EncounterWeaponRow {
  weaponId: string;
  name: string;
  role: WeaponRole;
  byBucket: Record<EncounterBucketId, EncounterCell>;
  overallMean: number;
  sensitivityMaxOverMin: number;
  bestBucket: EncounterBucketId;
  worstBucket: EncounterBucketId;
}

export interface EncounterFighterRow {
  fighter: CharacterName;
  byBucket: Record<EncounterBucketId, EncounterCell>;
  overallMean: number;
  sensitivityMaxOverMin: number;
  bestBucket: EncounterBucketId;
  worstBucket: EncounterBucketId;
}

export interface EncountersShardResult {
  weapons: EncounterWeaponRow[];
  fighters: EncounterFighterRow[];
  fightsRun: number;
}

export interface SpireOrganicWeaponStat {
  weaponId: string;
  picks: number;
  wins: number;
  sumFloors: number;
}

export interface SpireOrganicEvoStat {
  evoId: string;
  picks: number;
  wins: number;
  sumFloors: number;
}

export interface SpireFighterTierStat {
  fighter: CharacterName;
  tierKey: string;
  runs: number;
  winsAct1: number;
  winsAct2: number;
  winsAct3: number;
  sumFloors: number;
  sumSpendRatio: number;
}

export interface OrganicSpireShardResult {
  fighterStats: SpireFighterTierStat[];
  weaponStats: Record<string, SpireOrganicWeaponStat>;
  evoStats: Record<string, SpireOrganicEvoStat>;
  deathFloorHistogram: Record<number, number>;
  runsCompleted: number;
  battlesSimulated: number;
}

export interface CampaignLevelArchetypeCell {
  winRate: number;
  threeStarRate: number;
  heartLossRate: number;
  timerLossRate: number;
  meanSets: number;
  winCi95: number;
}

export interface CampaignLevelRow {
  levelId: string;
  name: string;
  world: number;
  hp: number;
  timer: number | null;
  byArchetype: Record<string, CampaignLevelArchetypeCell>;
  humanWinRate: number;
  slowWinRate: number;
  strategistWinRate: number;
  flag: 'OK' | 'SPIKE_WALL' | 'LETHALITY_WALL' | 'TOO_FREE' | 'SLOW_ACCESSIBILITY_GAP';
}

export interface CampaignShardResult {
  levels: CampaignLevelRow[];
  fightsRun: number;
}

export interface MarathonBalanceReport {
  schemaVersion: 1;
  appVersion: string;
  mode: MarathonMode;
  generatedAt: string;
  durationSec: number;
  cpuWorkers: number;
  totalFightsSimulated: number;
  totalOrganicRuns: number;
  m1Pairs: {
    totalPairsTested: number;
    topCombos: PairMatrixRow[];
    topEpistasis: PairMatrixRow[];
    antiSynergyTraps: PairMatrixRow[];
    weaponAvgPairLift: { weaponId: string; name: string; meanPairLift: number; meanEpistasis: number; strongPartners: number }[];
  };
  m2Evolutionary: {
    evaluationsRun: number;
    topAdventureBuilds: DiscoveredBuildRow[];
    topSummitBuilds: DiscoveredBuildRow[];
    weaponMetaShare: { weaponId: string; name: string; eliteRate: number; eliteCount: number; testedCount: number }[];
    evoMetaShare: { evoId: string; name: string; weaponId: string; eliteRate: number; eliteCount: number; testedCount: number }[];
    zeroSelectionWeapons: string[];
    zeroSelectionEvos: string[];
  };
  m3Archetypes: {
    weapons: ArchetypeWeaponRow[];
    evolutions: ArchetypeEvoRow[];
    universalOpWeapons: string[];
    universalWeakWeapons: string[];
    playstyleSensitiveWeapons: ArchetypeWeaponRow[];
    universalOpEvos: string[];
    universalWeakEvos: string[];
    playstyleSensitiveEvos: ArchetypeEvoRow[];
  };
  m4Encounters: {
    weapons: EncounterWeaponRow[];
    fighters: EncounterFighterRow[];
    mostEncounterSensitiveWeapons: EncounterWeaponRow[];
    bucketDifficulty: { bucketId: EncounterBucketId; label: string; avgWeaponWinRate: number; avgFighterWinRate: number }[];
  };
  m5OrganicSpire: {
    totalRuns: number;
    totalBattles: number;
    tierSummary: { tierKey: string; runs: number; winRateAct1: number; avgFloors: number; avgSpendRatio: number }[];
    fighterEquity: {
      fighter: CharacterName;
      a0HumanWin: number;
      a0AvgWin: number;
      a0ExpWin: number;
      a8ExpWin: number;
      a15ExpWin: number;
      a20ExpWin: number;
      endlessA2Win: number;
      avgFloorsA0Human: number;
    }[];
    topOrganicWeapons: { weaponId: string; name: string; picks: number; winRate: number; avgFloors: number; liftVsBaseline: number }[];
    bottomOrganicWeapons: { weaponId: string; name: string; picks: number; winRate: number; avgFloors: number; liftVsBaseline: number }[];
    topOrganicEvos: { evoId: string; name: string; picks: number; winRate: number; avgFloors: number; liftVsBaseline: number }[];
    bottomOrganicEvos: { evoId: string; name: string; picks: number; winRate: number; avgFloors: number; liftVsBaseline: number }[];
    deathFloorHistogram: [number, number][];
  };
  m6Campaign: {
    totalLevels: number;
    levels: CampaignLevelRow[];
    flaggedSpikes: CampaignLevelRow[];
    flaggedLethalityWalls: CampaignLevelRow[];
    flaggedTooFree: CampaignLevelRow[];
    flaggedSlowGaps: CampaignLevelRow[];
  };
}

// ─── Suite M1: Exhaustive All-1,540 Weapon Pairs Matrix ──────────────────────

export const allUnorderedWeaponPairs = (limit = Infinity): [string, string][] => {
  const ids = [...ALL_ARMORY_WEAPON_IDS];
  const pairs: [string, string][] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      pairs.push([ids[i], ids[j]]);
    }
  }
  if (limit >= pairs.length) return pairs;
  // Deterministic stratified sample when limit < total pairs (smoke mode)
  const step = Math.max(1, Math.floor(pairs.length / limit));
  const out: [string, string][] = [];
  for (let k = 0; k < pairs.length && out.length < limit; k += step) out.push(pairs[k]);
  return out;
};

const runPairEval = (
  bench: ReturnType<typeof benches>['campaign'],
  belt: readonly string[],
  seeds: number,
  bot: BotProfile,
  baseSeed: number,
): { damages: number[]; maxMult: number; maxEvo: number } => {
  const ordered = fixUnderstudyOrder([...belt]);
  const evos: Record<string, string> = {};
  for (const id of ordered) {
    const def = defaultEvolutionForWeapon(id);
    if (def) evos[id] = def.id;
  }
  const save: AdventureSave = {
    ...bench.save,
    charms: ordered,
    equippedEvolutions: evos,
  };
  const damages: number[] = [];
  let maxMult = 1;
  let maxEvo = 0;
  for (let s = 0; s < seeds; s++) {
    const res = simulateRun(bench.level, save, bot, baseSeed + s * 1009);
    damages.push(res.state.totalDamage);
    const evC = res.state.evoCounter ?? 0;
    if (evC > maxEvo) maxEvo = evC;
    const mult = totalCompoundingFightMult(res.state);
    if (mult > maxMult) maxMult = mult;
  }
  return { damages, maxMult, maxEvo };
};

export const runMarathonPairsShard = (
  cfg: MarathonConfig,
  shard: number,
  shards: number,
): PairsShardResult => {
  const allBenches = benches();
  const pairBenches = [
    { bench: allBenches.campaign, bot: CALIBRATED_HUMAN_CLEAN, seedBase: 71001 },
    { bench: allBenches.late, bot: getArchetype('evo_strategist').profile, seedBase: 75001 },
  ];
  const allPairs = allUnorderedWeaponPairs(cfg.pairLimit);
  const myPairs = allPairs.filter((_, idx) => idx % shards === shard);

  // Determine exact solo weapons needed by this shard
  const neededSolos = new Set<string>();
  for (const [a, b] of myPairs) {
    neededSolos.add(a);
    neededSolos.add(b);
  }

  let fightsRun = 0;
  const seedsPerArena = Math.max(1, Math.ceil(cfg.pairSeeds / 2));
  const soloSeedsPerArena = Math.max(4, Math.min(16, seedsPerArena));

  const emptyByArena: number[] = [];
  const soloByArena: Record<string, number>[] = [];
  for (const pb of pairBenches) {
    const emptyRes = runPairEval(pb.bench, [], soloSeedsPerArena, pb.bot, pb.seedBase);
    fightsRun += emptyRes.damages.length;
    emptyByArena.push(Math.max(1, statMean(emptyRes.damages)));

    const soloMap: Record<string, number> = {};
    for (const id of neededSolos) {
      const r = runPairEval(pb.bench, [id], soloSeedsPerArena, pb.bot, pb.seedBase + 1000);
      fightsRun += r.damages.length;
      soloMap[id] = Math.max(1, statMean(r.damages));
    }
    soloByArena.push(soloMap);
  }

  const soloDamage: Record<string, number> = {};
  for (const id of neededSolos) {
    soloDamage[id] = statMean(soloByArena.map(m => m[id]));
  }
  const emptyDamage = statMean(emptyByArena);

  const rows: PairMatrixRow[] = [];
  for (let idx = 0; idx < myPairs.length; idx++) {
    const [a, b] = myPairs[idx];
    const normLifts: number[] = [];
    const rawDamages: number[] = [];
    const soloALifts: number[] = [];
    const soloBLifts: number[] = [];
    let maxMult = 1;
    let maxEvo = 0;

    for (let ai = 0; ai < pairBenches.length; ai++) {
      const pb = pairBenches[ai];
      const r = runPairEval(pb.bench, [a, b], seedsPerArena, pb.bot, pb.seedBase + 2000 + idx * 17);
      fightsRun += r.damages.length;
      const eDmg = emptyByArena[ai];
      for (const d of r.damages) {
        normLifts.push(d / eDmg);
        rawDamages.push(d);
      }
      soloALifts.push(soloByArena[ai][a] / eDmg);
      soloBLifts.push(soloByArena[ai][b] / eDmg);
      if (r.maxMult > maxMult) maxMult = r.maxMult;
      if (r.maxEvo > maxEvo) maxEvo = r.maxEvo;
    }

    const pairLift = statMean(normLifts);
    const soloA = statMean(soloALifts);
    const soloB = statMean(soloBLifts);
    const expected = Math.max(0.1, soloA * soloB);
    rows.push({
      a,
      b,
      pairLift: round3(pairLift),
      pairLiftCi95: round3(statCi95(normLifts)),
      soloA: round3(soloA),
      soloB: round3(soloB),
      epistasis: round3(pairLift / expected),
      meanDamage: Math.round(statMean(rawDamages)),
      maxMult: round2(maxMult),
      maxEvoCounter: maxEvo,
      seeds: normLifts.length,
    });
  }

  return { soloDamage, emptyDamage, rows, fightsRun };
};

// ─── Suite M2: Multi-Generation Evolutionary 4- & 6-Weapon Belt × All-168-Evos ─

interface CandidateGenome {
  weapons: string[];
  evolutions: Record<string, string>;
}

const randomGenome = (rng: ReturnType<typeof createRng>, beltSize: number): CandidateGenome => {
  const pool = [...ALL_ARMORY_WEAPON_IDS];
  const weapons: string[] = [];
  while (weapons.length < beltSize && pool.length > 0) {
    const idx = Math.floor(rng.next() * pool.length);
    weapons.push(pool.splice(idx, 1)[0]);
  }
  const ordered = fixUnderstudyOrder(weapons);
  const evolutions: Record<string, string> = {};
  for (const w of ordered) {
    const opts = evolutionsForWeapon(w);
    if (opts.length > 0) evolutions[w] = opts[Math.floor(rng.next() * opts.length)].id;
  }
  return { weapons: ordered, evolutions };
};

const mutateGenome = (rng: ReturnType<typeof createRng>, parent: CandidateGenome): CandidateGenome => {
  const weapons = [...parent.weapons];
  const evolutions = { ...parent.evolutions };
  const roll = rng.next();
  if (roll < 0.55) {
    // Replace 1 weapon + pick random evo from all 3 slots
    const slot = Math.floor(rng.next() * weapons.length);
    const available = ALL_ARMORY_WEAPON_IDS.filter(id => !weapons.includes(id));
    if (available.length > 0) {
      const nextW = available[Math.floor(rng.next() * available.length)];
      delete evolutions[weapons[slot]];
      weapons[slot] = nextW;
      const opts = evolutionsForWeapon(nextW);
      if (opts.length > 0) evolutions[nextW] = opts[Math.floor(rng.next() * opts.length)].id;
    }
  } else {
    // Mutate 1 or 2 evolution slots to explore non-default evos!
    const count = roll < 0.85 ? 1 : 2;
    for (let k = 0; k < count; k++) {
      const w = weapons[Math.floor(rng.next() * weapons.length)];
      const opts = evolutionsForWeapon(w);
      if (opts.length > 1) {
        const other = opts.filter(e => e.id !== evolutions[w]);
        evolutions[w] = other[Math.floor(rng.next() * other.length)].id;
      }
    }
  }
  return { weapons: fixUnderstudyOrder(weapons), evolutions };
};

const crossoverGenomes = (
  rng: ReturnType<typeof createRng>,
  a: CandidateGenome,
  b: CandidateGenome,
  beltSize: number,
): CandidateGenome => {
  const combined: string[] = [];
  const evolutions: Record<string, string> = {};
  const src = [...a.weapons, ...b.weapons];
  while (combined.length < beltSize && src.length > 0) {
    const idx = Math.floor(rng.next() * src.length);
    const w = src.splice(idx, 1)[0];
    if (!combined.includes(w)) {
      combined.push(w);
      evolutions[w] =
        (rng.next() < 0.5 ? a.evolutions[w] ?? b.evolutions[w] : b.evolutions[w] ?? a.evolutions[w]) ??
        defaultEvolutionForWeapon(w)?.id ??
        '';
    }
  }
  const ordered = fixUnderstudyOrder(combined);
  return { weapons: ordered, evolutions };
};

export const runMarathonEvolutionaryShard = (
  cfg: MarathonConfig,
  shard: number,
  shards: number,
): EvolutionaryShardResult => {
  const bot = getArchetype('evo_strategist').profile;
  const arenas: { id: 'adv_5_5_stress' | 'summit_a18_endless'; beltSize: number; level: LevelDef; isSummit: boolean }[] = [
    {
      id: 'adv_5_5_stress',
      beltSize: 4,
      level: buildRedTeamLevel('5-5', { foeHpScale: 1.5, parryWindupScale: 0.8 }),
      isSummit: false,
    },
    {
      id: 'summit_a18_endless',
      beltSize: 6,
      level: spireBucketLevel(3, 8, 'boss', 18, 9401),
      isSummit: true,
    },
  ];

  // Pair every (fighter, arena) job and shard cleanly across workers
  const jobs: { fighter: CharacterName; arena: (typeof arenas)[number]; jobIdx: number }[] = [];
  let jIdx = 0;
  for (const fighter of cfg.evoSearchFighters) {
    for (const arena of arenas) {
      jobs.push({ fighter, arena, jobIdx: jIdx++ });
    }
  }
  const myJobs = jobs.filter((_, idx) => idx % shards === shard);

  const topBuilds: DiscoveredBuildRow[] = [];
  const weaponEliteCounts: Record<string, number> = {};
  const evoEliteCounts: Record<string, number> = {};
  const weaponTestedCounts: Record<string, number> = {};
  const evoTestedCounts: Record<string, number> = {};
  let evaluationsRun = 0;
  let fightsRun = 0;

  for (const { fighter, arena, jobIdx } of myJobs) {
    const rng = createRng(88001 + jobIdx * 997);
    const popSize = Math.max(4, cfg.evoSearchPopulation);
    const gens = Math.max(1, cfg.evoSearchGenerations);
    let population: CandidateGenome[] = Array.from({ length: popSize }, () =>
      randomGenome(rng, arena.beltSize),
    );
    const seenBest = new Map<string, DiscoveredBuildRow>();

    for (let g = 0; g < gens; g++) {
      const scored: { genome: CandidateGenome; row: DiscoveredBuildRow }[] = [];
      for (let p = 0; p < population.length; p++) {
        const genome = population[p];
        evaluationsRun += 1;
        for (const w of genome.weapons) {
          weaponTestedCounts[w] = (weaponTestedCounts[w] ?? 0) + 1;
          const e = genome.evolutions[w];
          if (e) evoTestedCounts[e] = (evoTestedCounts[e] ?? 0) + 1;
        }
        const save = arena.isSummit
          ? buildSaveForBelt({
              fighter,
              belt: genome.weapons,
              level: 5,
              evos: genome.evolutions,
            })
          : buildRedTeamSave(
              {
                id: `evo-search-${fighter}`,
                name: fighter,
                fighter,
                archetype: 'evolutionary-search',
                charms: genome.weapons,
                equippedEvolutions: genome.evolutions,
                synergyFocus: [],
              },
              arena.level,
            );
        let wins = 0;
        let blowouts = 0;
        let sumSets = 0;
        let minSets = 999;
        let sumDmg = 0;
        let maxMult = 1;
        for (let s = 0; s < cfg.evoSearchSeedsPerEval; s++) {
          const res = simulateRun(
            arena.level,
            save,
            bot,
            89001 + jobIdx * 1000 + g * 97 + s * 31,
            undefined,
            arena.isSummit
              ? {
                  overrides: {
                    uncappedCharms: true,
                    summitScaling: { scalingRateMult: 2.0 },
                  },
                }
              : undefined,
          );
          fightsRun += 1;
          const won = res.state.status === 'won' && res.state.foeHp <= 0;
          if (won) wins += 1;
          const sets = Math.max(1, res.state.matches ?? 0);
          if (won && sets <= 4) blowouts += 1;
          sumSets += sets;
          if (sets < minSets) minSets = sets;
          sumDmg += res.state.totalDamage;
          const m = totalCompoundingFightMult(res.state);
          if (m > maxMult) maxMult = m;
        }
        const n = cfg.evoSearchSeedsPerEval;
        const winRate = wins / n;
        const avgSets = sumSets / n;
        const meanDamage = sumDmg / n;
        // Fitness rewards high win rate, fast clear (low sets), and huge damage ceiling
        const dmgLog = Math.log10(Math.max(10, meanDamage));
        const fitness = winRate * 100 + (winRate > 0 ? Math.max(0, 30 - avgSets) * 2.5 : 0) + dmgLog * 6;
        const row: DiscoveredBuildRow = {
          arena: arena.id,
          fighter,
          weapons: genome.weapons,
          evolutions: genome.evolutions,
          fitness: round2(fitness),
          winRate: round3(winRate),
          avgSets: round2(avgSets),
          minSets: minSets === 999 ? 0 : minSets,
          blowoutRate: round3(blowouts / n),
          meanDamage: Math.round(meanDamage),
          maxMult: round2(maxMult),
        };
        scored.push({ genome, row });
        const key = `${genome.weapons.join(',')}|${genome.weapons.map(w => genome.evolutions[w] ?? '').join(',')}`;
        const prev = seenBest.get(key);
        if (!prev || row.fitness > prev.fitness) seenBest.set(key, row);
      }

      scored.sort((x, y) => y.row.fitness - x.row.fitness);
      // Record top 25% elites for meta dominance share
      const eliteCount = Math.max(2, Math.floor(popSize * 0.25));
      if (g === gens - 1) {
        for (let k = 0; k < eliteCount && k < scored.length; k++) {
          for (const w of scored[k].genome.weapons) {
            weaponEliteCounts[w] = (weaponEliteCounts[w] ?? 0) + 1;
            const e = scored[k].genome.evolutions[w];
            if (e) evoEliteCounts[e] = (evoEliteCounts[e] ?? 0) + 1;
          }
        }
      } else {
        // Produce next generation: keep top elites + crossovers + mutations + fresh immigrants
        const nextPop: CandidateGenome[] = scored.slice(0, eliteCount).map(s => s.genome);
        const parents = scored.slice(0, Math.max(4, Math.floor(popSize * 0.5))).map(s => s.genome);
        while (nextPop.length < popSize - 2) {
          const pA = parents[Math.floor(rng.next() * parents.length)];
          if (rng.next() < 0.45 && parents.length >= 2) {
            const pB = parents[Math.floor(rng.next() * parents.length)];
            nextPop.push(mutateGenome(rng, crossoverGenomes(rng, pA, pB, arena.beltSize)));
          } else {
            nextPop.push(mutateGenome(rng, pA));
          }
        }
        while (nextPop.length < popSize) nextPop.push(randomGenome(rng, arena.beltSize));
        population = nextPop;
      }
    }

    const bestForJob = [...seenBest.values()].sort((a, b) => b.fitness - a.fitness).slice(0, 3);
    topBuilds.push(...bestForJob);
  }

  return {
    topBuilds,
    weaponEliteCounts,
    evoEliteCounts,
    weaponTestedCounts,
    evoTestedCounts,
    evaluationsRun,
    fightsRun,
  };
};

// ─── Suite M3: 8 Human Player Archetypes × All 56 Weapons & All 168 Evos ─────

export const runMarathonArchetypesShard = (
  cfg: MarathonConfig,
  shard: number,
  shards: number,
): ArchetypesShardResult => {
  const allWeapons = [...ALL_ARMORY_WEAPON_IDS];
  const myWeapons = allWeapons.filter((_, idx) => idx % shards === shard);

  const allEvos = WEAPON_EVOLUTIONS.slice(0, cfg.archetypeEvoLimit);
  const myEvos = allEvos.filter((_, idx) => idx % shards === shard);

  // Two representative real combat arenas (mid 4D adventure + Summit A0 boss)
  const weaponLevels = [getLevel('4-8'), spireBucketLevel(1, 8, 'boss', 0, 9501)];
  const baseBelt = ['blast-powder', 'rainbow-charm', 'mending-charm'];
  const backupWeapons = ['war-drum', 'echo-stone', 'field-stone'];

  let fightsRun = 0;
  const weapons: ArchetypeWeaponRow[] = [];

  for (const wid of myWeapons) {
    const belt = dedupBeltWithCandidate(baseBelt, backupWeapons, wid);
    const save = buildSaveForBelt({ fighter: 'Panda', belt, level: 4 });
    const byArchetype = {} as Record<PlayerArchetypeId, ArchetypeWeaponCell>;
    let bestArch: PlayerArchetypeId = 'calibrated_human';
    let worstArch: PlayerArchetypeId = 'calibrated_human';
    let bestVal = -1;
    let worstVal = Infinity;
    const archMeans: number[] = [];

    for (const arch of PLAYER_ARCHETYPES) {
      const scores: number[] = [];
      let wins = 0;
      let survs = 0;
      let sumDmg = 0;
      for (let li = 0; li < weaponLevels.length; li++) {
        const lvl = weaponLevels[li];
        const isSpire = li === 1;
        for (let s = 0; s < cfg.archetypeWeaponSeeds; s++) {
          const res = simulateRun(
            lvl,
            save,
            arch.profile,
            61001 + li * 500 + s * 37,
            undefined,
            isSpire ? { overrides: { uncappedCharms: true } } : undefined,
          );
          fightsRun += 1;
          const m = computeClearScore(res.state, lvl);
          scores.push(m.clearScore);
          if (m.winRate > 0) wins += 1;
          if (m.survivalRate > 0) survs += 1;
          sumDmg += res.state.totalDamage;
        }
      }
      const m = statMean(scores);
      byArchetype[arch.id] = {
        meanScore: round3(m),
        ci95: round3(statCi95(scores)),
        winRate: round3(wins / scores.length),
        survRate: round3(survs / scores.length),
        meanDamage: Math.round(sumDmg / scores.length),
      };
      archMeans.push(m);
      if (m > bestVal) {
        bestVal = m;
        bestArch = arch.id;
      }
      if (m < worstVal) {
        worstVal = m;
        worstArch = arch.id;
      }
    }

    const wDef = getArmoryWeapon(wid);
    weapons.push({
      weaponId: wid,
      name: wDef?.name ?? wid,
      role: weaponRole(wid),
      byArchetype,
      overallMean: round3(statMean(archMeans)),
      sensitivityMaxOverMin: round2(bestVal / Math.max(0.05, worstVal)),
      bestArchetype: bestArch,
      worstArchetype: worstArch,
    });
  }

  // Evolutions × 6 Contrasting Player Archetypes (with vs without evolution equipped)
  const evoLevel = getLevel('4-11'); // Dragon's Peak — meaty boss with parries, 4D traits, long enough for evos to ignite & ascend
  const evolutions: ArchetypeEvoRow[] = [];

  for (const evo of myEvos) {
    const belt = dedupBeltWithCandidate(['rainbow-charm', 'mending-charm'], ['blast-powder', 'field-stone'], evo.weaponId);
    const saveWith = buildSaveForBelt({
      fighter: 'Axolotl',
      belt,
      level: 4,
      evos: { [evo.weaponId]: evo.id },
    });
    const saveWithout = {
      ...saveWith,
      equippedEvolutions: { ...saveWith.equippedEvolutions },
    };
    delete saveWithout.equippedEvolutions[evo.weaponId];
    saveWithout.unlockedWeaponEvolutions = (saveWithout.unlockedWeaponEvolutions ?? []).filter(
      id => !id.startsWith(`${evo.weaponId}:`),
    );

    const byArchetype: Record<string, { lift: number; ci95: number; igniteRate: number; trigs: number }> = {};
    let bestArch: PlayerArchetypeId = 'calibrated_human';
    let worstArch: PlayerArchetypeId = 'calibrated_human';
    let bestLift = -1;
    let worstLift = Infinity;
    const lifts: number[] = [];

    for (const archId of EVO_ARCHETYPE_IDS) {
      const arch = getArchetype(archId);
      const ratios: number[] = [];
      let ignited = 0;
      let sumTrigs = 0;
      for (let s = 0; s < cfg.archetypeEvoSeeds; s++) {
        const seed = 64001 + s * 43;
        const rBase = simulateRun(evoLevel, saveWithout, arch.profile, seed);
        const rWith = simulateRun(evoLevel, saveWith, arch.profile, seed);
        fightsRun += 2;
        const ratio = Math.max(0.1, rWith.state.totalDamage) / Math.max(1, rBase.state.totalDamage);
        ratios.push(ratio);
        const tr = rWith.state.weaponEvolutions.find(t => t.evoId === evo.id);
        if (tr && (tr.triggersCount > 0 || tr.phase === 'active')) ignited += 1;
        sumTrigs += tr?.triggersCount ?? 0;
      }
      const m = statMean(ratios);
      byArchetype[archId] = {
        lift: round3(m),
        ci95: round3(statCi95(ratios)),
        igniteRate: round3(ignited / ratios.length),
        trigs: round2(sumTrigs / ratios.length),
      };
      lifts.push(m);
      if (m > bestLift) {
        bestLift = m;
        bestArch = archId;
      }
      if (m < worstLift) {
        worstLift = m;
        worstArch = archId;
      }
    }

    evolutions.push({
      evoId: evo.id,
      name: evo.name,
      weaponId: evo.weaponId,
      byArchetype,
      overallLift: round3(statGeomean(lifts)),
      sensitivityMaxOverMin: round2(bestLift / Math.max(0.1, worstLift)),
      bestArchetype: bestArch,
      worstArchetype: worstArch,
    });
  }

  return { weapons, evolutions, fightsRun };
};

// ─── Suite M4: 8 Real Encounter / Enemy / Dimension Buckets ──────────────────

export const runMarathonEncountersShard = (
  cfg: MarathonConfig,
  shard: number,
  shards: number,
): EncountersShardResult => {
  const bot = CALIBRATED_HUMAN_CLEAN;
  const bucketLevels = ENCOUNTER_BUCKETS.map(b => ({ bucket: b, levels: b.buildLevels() }));
  const myWeapons = ALL_ARMORY_WEAPON_IDS.filter((_, idx) => idx % shards === shard);
  const myFighters = FIGHTERS.map(f => f.name).filter((_, idx) => idx % shards === shard);

  let fightsRun = 0;
  const weapons: EncounterWeaponRow[] = [];

  for (const wid of myWeapons) {
    const byBucket = {} as Record<EncounterBucketId, EncounterCell>;
    let bestBucket: EncounterBucketId = 'early_3d';
    let worstBucket: EncounterBucketId = 'early_3d';
    let bestVal = -1;
    let worstVal = Infinity;
    const vals: number[] = [];

    for (const { bucket, levels } of bucketLevels) {
      const belt = dedupBeltWithCandidate(bucket.baseBelt, bucket.backupWeapons, wid);
      const save = buildSaveForBelt({ fighter: bucket.fighter, belt, level: bucket.gearLevel });
      const scores: number[] = [];
      let wins = 0;
      let survs = 0;
      let sumDmg = 0;
      for (let li = 0; li < levels.length; li++) {
        for (let s = 0; s < cfg.encounterWeaponSeeds; s++) {
          const res = simulateRun(
            levels[li],
            save,
            bot,
            51001 + li * 300 + s * 53,
            undefined,
            bucket.mode === 'spire'
              ? {
                  overrides: {
                    uncappedCharms: true,
                    ...(bucket.scalingRateMult ? { summitScaling: { scalingRateMult: bucket.scalingRateMult } } : {}),
                  },
                }
              : undefined,
          );
          fightsRun += 1;
          const m = computeClearScore(res.state, levels[li]);
          scores.push(m.clearScore);
          if (m.winRate > 0) wins += 1;
          if (m.survivalRate > 0) survs += 1;
          sumDmg += res.state.totalDamage;
        }
      }
      const m = statMean(scores);
      byBucket[bucket.id] = {
        meanScore: round3(m),
        ci95: round3(statCi95(scores)),
        winRate: round3(wins / scores.length),
        survRate: round3(survs / scores.length),
        meanDamage: Math.round(sumDmg / scores.length),
      };
      vals.push(m);
      if (m > bestVal) {
        bestVal = m;
        bestBucket = bucket.id;
      }
      if (m < worstVal) {
        worstVal = m;
        worstBucket = bucket.id;
      }
    }

    const wDef = getArmoryWeapon(wid);
    weapons.push({
      weaponId: wid,
      name: wDef?.name ?? wid,
      role: weaponRole(wid),
      byBucket,
      overallMean: round3(statMean(vals)),
      sensitivityMaxOverMin: round2(bestVal / Math.max(0.05, worstVal)),
      bestBucket,
      worstBucket,
    });
  }

  const fighters: EncounterFighterRow[] = [];
  for (const fighter of myFighters) {
    const byBucket = {} as Record<EncounterBucketId, EncounterCell>;
    let bestBucket: EncounterBucketId = 'early_3d';
    let worstBucket: EncounterBucketId = 'early_3d';
    let bestVal = -1;
    let worstVal = Infinity;
    const vals: number[] = [];

    for (const { bucket, levels } of bucketLevels) {
      const save = buildSaveForBelt({ fighter, belt: bucket.fighterBelt, level: bucket.gearLevel });
      const scores: number[] = [];
      let wins = 0;
      let survs = 0;
      let sumDmg = 0;
      for (let li = 0; li < levels.length; li++) {
        for (let s = 0; s < cfg.encounterFighterSeeds; s++) {
          const res = simulateRun(
            levels[li],
            save,
            bot,
            55001 + li * 300 + s * 59,
            undefined,
            bucket.mode === 'spire'
              ? {
                  overrides: {
                    uncappedCharms: true,
                    ...(bucket.scalingRateMult ? { summitScaling: { scalingRateMult: bucket.scalingRateMult } } : {}),
                  },
                }
              : undefined,
          );
          fightsRun += 1;
          const m = computeClearScore(res.state, levels[li]);
          scores.push(m.clearScore);
          if (m.winRate > 0) wins += 1;
          if (m.survivalRate > 0) survs += 1;
          sumDmg += res.state.totalDamage;
        }
      }
      const m = statMean(scores);
      byBucket[bucket.id] = {
        meanScore: round3(m),
        ci95: round3(statCi95(scores)),
        winRate: round3(wins / scores.length),
        survRate: round3(survs / scores.length),
        meanDamage: Math.round(sumDmg / scores.length),
      };
      vals.push(m);
      if (m > bestVal) {
        bestVal = m;
        bestBucket = bucket.id;
      }
      if (m < worstVal) {
        worstVal = m;
        worstBucket = bucket.id;
      }
    }

    fighters.push({
      fighter,
      byBucket,
      overallMean: round3(statMean(vals)),
      sensitivityMaxOverMin: round2(bestVal / Math.max(0.05, worstVal)),
      bestBucket,
      worstBucket,
    });
  }

  return { weapons, fighters, fightsRun };
};

// ─── Suite M5: Organic Multi-Floor Starfall Summit Draft Runs ────────────────

export const runMarathonOrganicSpireShard = (
  cfg: MarathonConfig,
  shard: number,
  shards: number,
): OrganicSpireShardResult => {
  const humanBot = CALIBRATED_HUMAN_CLEAN;
  const strategistBot = getArchetype('evo_strategist').profile;

  interface ClimbJob {
    fighter: CharacterName;
    tierKey: string;
    ascension: number;
    bot: BotProfile;
    playEndless: boolean;
    maxAct: number;
    seed: number;
  }

  const jobs: ClimbJob[] = [];
  for (let fi = 0; fi < FIGHTERS.length; fi++) {
    const fighter = FIGHTERS[fi].name;
    for (let k = 0; k < cfg.spireA0RunsPerFighterPerBot; k++) {
      const baseSeed = 11000 + k * 7919 + fi * 131;
      jobs.push({ fighter, tierKey: 'A0_human', ascension: 0, bot: humanBot, playEndless: false, maxAct: 1, seed: baseSeed });
      jobs.push({ fighter, tierKey: 'A0_avg', ascension: 0, bot: BOTS.average, playEndless: false, maxAct: 1, seed: baseSeed + 1 });
      jobs.push({ fighter, tierKey: 'A0_exp', ascension: 0, bot: strategistBot, playEndless: false, maxAct: 1, seed: baseSeed + 2 });
    }
    for (let k = 0; k < cfg.spireHighAscRunsPerFighter; k++) {
      const baseSeed = 31000 + k * 7919 + fi * 137;
      jobs.push({ fighter, tierKey: 'A8_exp', ascension: 8, bot: strategistBot, playEndless: false, maxAct: 1, seed: baseSeed });
      jobs.push({ fighter, tierKey: 'A15_exp', ascension: 15, bot: strategistBot, playEndless: false, maxAct: 1, seed: baseSeed + 1 });
      jobs.push({ fighter, tierKey: 'A20_exp', ascension: 20, bot: strategistBot, playEndless: false, maxAct: 1, seed: baseSeed + 2 });
    }
    for (let k = 0; k < cfg.spireEndlessRunsPerFighter; k++) {
      const baseSeed = 45000 + k * 7919 + fi * 149;
      jobs.push({ fighter, tierKey: 'Endless_A2_3_exp', ascension: 0, bot: strategistBot, playEndless: true, maxAct: 3, seed: baseSeed });
    }
  }

  const myJobs = jobs.filter((_, idx) => idx % shards === shard);
  const fMap = new Map<string, SpireFighterTierStat>();
  const weaponStats: Record<string, SpireOrganicWeaponStat> = {};
  const evoStats: Record<string, SpireOrganicEvoStat> = {};
  const deathFloorHistogram: Record<number, number> = {};
  let runsCompleted = 0;
  let battlesSimulated = 0;

  for (const job of myJobs) {
    const res = simulateSpireClimb({
      fighter: job.fighter,
      ascension: job.ascension,
      seed: job.seed,
      bot: job.bot,
      playEndless: job.playEndless,
      maxAct: job.maxAct,
    });
    runsCompleted += 1;
    battlesSimulated += res.battles.length;

    const fk = `${job.fighter}|${job.tierKey}`;
    let st = fMap.get(fk);
    if (!st) {
      st = {
        fighter: job.fighter,
        tierKey: job.tierKey,
        runs: 0,
        winsAct1: 0,
        winsAct2: 0,
        winsAct3: 0,
        sumFloors: 0,
        sumSpendRatio: 0,
      };
      fMap.set(fk, st);
    }
    st.runs += 1;
    if (res.wonAct1) st.winsAct1 += 1;
    if (res.wonAct2) st.winsAct2 += 1;
    if (res.wonAct3) st.winsAct3 += 1;
    st.sumFloors += res.finalFloor;
    const avail = res.run.stats.coinsSpent + res.run.coins;
    st.sumSpendRatio += avail > 0 ? res.run.stats.coinsSpent / avail : 0;

    if (!res.wonAct1) {
      deathFloorHistogram[res.finalFloor] = (deathFloorHistogram[res.finalFloor] ?? 0) + 1;
    }

    // Track organic drafted weapons (skip index 0 starter so pick-lift measures drafted weapons cleanly!)
    const draftedWeapons = new Set(res.run.weapons.slice(1));
    for (const wid of draftedWeapons) {
      const ws = (weaponStats[wid] ??= { weaponId: wid, picks: 0, wins: 0, sumFloors: 0 });
      ws.picks += 1;
      if (res.wonAct1) ws.wins += 1;
      ws.sumFloors += res.finalFloor;
    }
    for (const eid of new Set(res.run.unlockedEvolutions ?? [])) {
      const es = (evoStats[eid] ??= { evoId: eid, picks: 0, wins: 0, sumFloors: 0 });
      es.picks += 1;
      if (res.wonAct1) es.wins += 1;
      es.sumFloors += res.finalFloor;
    }
  }

  return {
    fighterStats: [...fMap.values()],
    weaponStats,
    evoStats,
    deathFloorHistogram,
    runsCompleted,
    battlesSimulated,
  };
};

// ─── Suite M6: Full 61-Level Campaign Audit × 4 Player Archetypes ────────────

export const runMarathonCampaignShard = (
  cfg: MarathonConfig,
  shard: number,
  shards: number,
): CampaignShardResult => {
  const targetLevels = LEVELS.slice(0, cfg.campaignLevelLimit);
  const myLevels = targetLevels.filter((_, idx) => idx % shards === shard);
  let fightsRun = 0;
  const levels: CampaignLevelRow[] = [];

  for (const lvl of myLevels) {
    const spec = typicalMaxBelt(lvl);
    const byArchetype: Record<string, CampaignLevelArchetypeCell> = {};

    for (const archId of CAMPAIGN_ARCHETYPE_IDS) {
      const bot = getArchetype(archId).profile;
      const winFlags: number[] = [];
      let threeStars = 0;
      let heartLosses = 0;
      let timerLosses = 0;
      let sumSets = 0;

      for (let s = 0; s < cfg.campaignSeedsPerLevelPerBot; s++) {
        const res = simulateRun(lvl, spec.save, bot, 97001 + s * 67, spec.plan);
        fightsRun += 1;
        const won = res.state.status === 'won' && res.state.foeHp <= 0;
        winFlags.push(won ? 1 : 0);
        if (won && res.stars > 0) threeStars += 1;
        if (!won) {
          if (res.state.endReason === 'hearts' || (res.state.hearts !== null && res.state.hearts <= 0)) {
            heartLosses += 1;
          } else {
            timerLosses += 1;
          }
        }
        sumSets += res.state.matches ?? 0;
      }

      const n = winFlags.length;
      byArchetype[archId] = {
        winRate: round3(statMean(winFlags)),
        threeStarRate: round3(threeStars / n),
        heartLossRate: round3(heartLosses / n),
        timerLossRate: round3(timerLosses / n),
        meanSets: round2(sumSets / n),
        winCi95: round3(statCi95(winFlags)),
      };
    }

    const hum = byArchetype.calibrated_human;
    const slow = byArchetype.slow_accurate;
    const strat = byArchetype.evo_strategist;
    const worldNum = Number(lvl.id.split('-')[0]) || 1;
    const totalHp = lvl.foes.reduce((a, f) => a + f.hp, 0);

    let flag: CampaignLevelRow['flag'] = 'OK';
    if (hum.heartLossRate >= 0.45 && hum.winRate < 0.5) flag = 'LETHALITY_WALL';
    else if (hum.winRate < 0.35 && strat.winRate < 0.75) flag = 'SPIKE_WALL';
    else if (worldNum >= 2 && hum.winRate >= 0.98 && slow.winRate >= 0.95 && hum.meanSets < 7) flag = 'TOO_FREE';
    else if (hum.winRate >= 0.65 && slow.winRate < 0.25) flag = 'SLOW_ACCESSIBILITY_GAP';

    levels.push({
      levelId: lvl.id,
      name: lvl.name,
      world: worldNum,
      hp: totalHp,
      timer: lvl.rules.timer ?? null,
      byArchetype,
      humanWinRate: hum.winRate,
      slowWinRate: slow.winRate,
      strategistWinRate: strat.winRate,
      flag,
    });
  }

  return { levels, fightsRun };
};

// ─── Assembly & Markdown Report Renderer ─────────────────────────────────────

export const assembleMarathonReport = (params: {
  appVersion: string;
  mode: MarathonMode;
  durationSec: number;
  cpuWorkers: number;
  pairShards: PairsShardResult[];
  evoShards: EvolutionaryShardResult[];
  archetypeShards: ArchetypesShardResult[];
  encounterShards: EncountersShardResult[];
  spireShards: OrganicSpireShardResult[];
  campaignShards: CampaignShardResult[];
}): MarathonBalanceReport => {
  const {
    appVersion,
    mode,
    durationSec,
    cpuWorkers,
    pairShards,
    evoShards,
    archetypeShards,
    encounterShards,
    spireShards,
    campaignShards,
  } = params;

  // M1 merge
  const allPairRows = pairShards.flatMap(s => s.rows);
  const pairsFights = pairShards.reduce((a, s) => a + s.fightsRun, 0);
  const topCombos = [...allPairRows].sort((a, b) => b.pairLift - a.pairLift).slice(0, 25);
  const topEpistasis = [...allPairRows].sort((a, b) => b.epistasis - a.epistasis).slice(0, 25);
  const antiSynergyTraps = [...allPairRows]
    .filter(r => r.epistasis < 0.8)
    .sort((a, b) => a.epistasis - b.epistasis)
    .slice(0, 20);

  const wPairAgg = new Map<string, { lifts: number[]; epis: number[]; strong: number }>();
  for (const r of allPairRows) {
    for (const id of [r.a, r.b]) {
      const slot = wPairAgg.get(id) ?? { lifts: [], epis: [], strong: 0 };
      slot.lifts.push(r.pairLift);
      slot.epis.push(r.epistasis);
      if (r.epistasis >= 1.25) slot.strong += 1;
      wPairAgg.set(id, slot);
    }
  }
  const weaponAvgPairLift = [...wPairAgg.entries()]
    .map(([weaponId, v]) => ({
      weaponId,
      name: getArmoryWeapon(weaponId)?.name ?? weaponId,
      meanPairLift: round3(statMean(v.lifts)),
      meanEpistasis: round3(statMean(v.epis)),
      strongPartners: v.strong,
    }))
    .sort((a, b) => b.meanPairLift - a.meanPairLift);

  // M2 merge
  const allBuilds = evoShards.flatMap(s => s.topBuilds);
  const evoFights = evoShards.reduce((a, s) => a + s.fightsRun, 0);
  const evaluationsRun = evoShards.reduce((a, s) => a + s.evaluationsRun, 0);
  const topAdventureBuilds = allBuilds
    .filter(b => b.arena === 'adv_5_5_stress')
    .sort((a, b) => b.fitness - a.fitness)
    .slice(0, 20);
  const topSummitBuilds = allBuilds
    .filter(b => b.arena === 'summit_a18_endless')
    .sort((a, b) => b.fitness - a.fitness)
    .slice(0, 20);

  const wElite: Record<string, number> = {};
  const wTested: Record<string, number> = {};
  const eElite: Record<string, number> = {};
  const eTested: Record<string, number> = {};
  for (const s of evoShards) {
    for (const [k, v] of Object.entries(s.weaponEliteCounts)) wElite[k] = (wElite[k] ?? 0) + v;
    for (const [k, v] of Object.entries(s.weaponTestedCounts)) wTested[k] = (wTested[k] ?? 0) + v;
    for (const [k, v] of Object.entries(s.evoEliteCounts)) eElite[k] = (eElite[k] ?? 0) + v;
    for (const [k, v] of Object.entries(s.evoTestedCounts)) eTested[k] = (eTested[k] ?? 0) + v;
  }
  const weaponMetaShare = ALL_ARMORY_WEAPON_IDS.map(weaponId => {
    const eliteCount = wElite[weaponId] ?? 0;
    const testedCount = wTested[weaponId] ?? 0;
    return {
      weaponId,
      name: getArmoryWeapon(weaponId)?.name ?? weaponId,
      eliteRate: testedCount > 0 ? round3(eliteCount / testedCount) : 0,
      eliteCount,
      testedCount,
    };
  }).sort((a, b) => b.eliteCount - a.eliteCount || b.eliteRate - a.eliteRate);

  const evoMetaShare = WEAPON_EVOLUTIONS.map(ev => {
    const eliteCount = eElite[ev.id] ?? 0;
    const testedCount = eTested[ev.id] ?? 0;
    return {
      evoId: ev.id,
      name: ev.name,
      weaponId: ev.weaponId,
      eliteRate: testedCount > 0 ? round3(eliteCount / testedCount) : 0,
      eliteCount,
      testedCount,
    };
  }).sort((a, b) => b.eliteCount - a.eliteCount || b.eliteRate - a.eliteRate);

  // M3 merge
  const archWeapons = archetypeShards
    .flatMap(s => s.weapons)
    .sort((a, b) => b.overallMean - a.overallMean);
  const archEvos = archetypeShards
    .flatMap(s => s.evolutions)
    .sort((a, b) => b.overallLift - a.overallLift);
  const archFights = archetypeShards.reduce((a, s) => a + s.fightsRun, 0);

  const archMeanById = Object.fromEntries(
    PLAYER_ARCHETYPES.map(a => [a.id, statMean(archWeapons.map(w => w.byArchetype[a.id].meanScore))])
  ) as Record<string, number>;
  const universalOpWeapons = archWeapons
    .filter(w => PLAYER_ARCHETYPES.every(a => w.byArchetype[a.id].meanScore >= archMeanById[a.id] * 1.15))
    .map(w => w.weaponId);
  const universalWeakWeapons = archWeapons
    .filter(w => PLAYER_ARCHETYPES.every(a => w.byArchetype[a.id].meanScore <= archMeanById[a.id] * 0.85))
    .map(w => w.weaponId);
  const playstyleSensitiveWeapons = [...archWeapons]
    .sort((a, b) => b.sensitivityMaxOverMin - a.sensitivityMaxOverMin)
    .slice(0, 15);

  const universalOpEvos = archEvos
    .filter(e => EVO_ARCHETYPE_IDS.every(a => (e.byArchetype[a]?.lift ?? 1) >= 1.5))
    .map(e => e.evoId);
  const universalWeakEvos = archEvos
    .filter(e => EVO_ARCHETYPE_IDS.every(a => (e.byArchetype[a]?.lift ?? 1) <= 1.04))
    .map(e => e.evoId);
  const playstyleSensitiveEvos = [...archEvos]
    .sort((a, b) => b.sensitivityMaxOverMin - a.sensitivityMaxOverMin)
    .slice(0, 15);

  // M4 merge
  const encWeapons = encounterShards
    .flatMap(s => s.weapons)
    .sort((a, b) => b.overallMean - a.overallMean);
  const encFighters = encounterShards
    .flatMap(s => s.fighters)
    .sort((a, b) => b.overallMean - a.overallMean);
  const encFights = encounterShards.reduce((a, s) => a + s.fightsRun, 0);
  const mostEncounterSensitiveWeapons = [...encWeapons]
    .sort((a, b) => b.sensitivityMaxOverMin - a.sensitivityMaxOverMin)
    .slice(0, 15);
  const bucketDifficulty = ENCOUNTER_BUCKETS.map(b => ({
    bucketId: b.id,
    label: b.label,
    avgWeaponWinRate: round3(statMean(encWeapons.map(w => w.byBucket[b.id]?.winRate ?? 0))),
    avgFighterWinRate: round3(statMean(encFighters.map(f => f.byBucket[b.id]?.winRate ?? 0))),
  }));

  // M5 merge
  const totalOrganicRuns = spireShards.reduce((a, s) => a + s.runsCompleted, 0);
  const totalOrganicBattles = spireShards.reduce((a, s) => a + s.battlesSimulated, 0);
  const tierAgg = new Map<string, { runs: number; wins1: number; floors: number; spend: number }>();
  const fighterTierAgg = new Map<string, { runs: number; wins1: number; wins2: number; floors: number }>();
  const orgWeapons: Record<string, SpireOrganicWeaponStat> = {};
  const orgEvos: Record<string, SpireOrganicEvoStat> = {};
  const deathHist: Record<number, number> = {};

  for (const s of spireShards) {
    for (const fs of s.fighterStats) {
      const t = tierAgg.get(fs.tierKey) ?? { runs: 0, wins1: 0, floors: 0, spend: 0 };
      t.runs += fs.runs;
      t.wins1 += fs.winsAct1;
      t.floors += fs.sumFloors;
      t.spend += fs.sumSpendRatio;
      tierAgg.set(fs.tierKey, t);

      const fk = `${fs.fighter}|${fs.tierKey}`;
      const ft = fighterTierAgg.get(fk) ?? { runs: 0, wins1: 0, wins2: 0, floors: 0 };
      ft.runs += fs.runs;
      ft.wins1 += fs.winsAct1;
      ft.wins2 += fs.winsAct2;
      ft.floors += fs.sumFloors;
      fighterTierAgg.set(fk, ft);
    }
    for (const [k, v] of Object.entries(s.weaponStats)) {
      const slot = (orgWeapons[k] ??= { weaponId: k, picks: 0, wins: 0, sumFloors: 0 });
      slot.picks += v.picks;
      slot.wins += v.wins;
      slot.sumFloors += v.sumFloors;
    }
    for (const [k, v] of Object.entries(s.evoStats)) {
      const slot = (orgEvos[k] ??= { evoId: k, picks: 0, wins: 0, sumFloors: 0 });
      slot.picks += v.picks;
      slot.wins += v.wins;
      slot.sumFloors += v.sumFloors;
    }
    for (const [fl, cnt] of Object.entries(s.deathFloorHistogram)) {
      const n = Number(fl);
      deathHist[n] = (deathHist[n] ?? 0) + cnt;
    }
  }

  const tierSummary = [...tierAgg.entries()].map(([tierKey, v]) => ({
    tierKey,
    runs: v.runs,
    winRateAct1: round3(v.wins1 / Math.max(1, v.runs)),
    avgFloors: round2(v.floors / Math.max(1, v.runs)),
    avgSpendRatio: round3(v.spend / Math.max(1, v.runs)),
  }));

  const overallRunWinRate =
    [...tierAgg.values()].reduce((a, v) => a + v.wins1, 0) /
    Math.max(1, [...tierAgg.values()].reduce((a, v) => a + v.runs, 0));

  const rateOf = (fighter: CharacterName, tierKey: string, act2 = false) => {
    const v = fighterTierAgg.get(`${fighter}|${tierKey}`);
    if (!v || v.runs === 0) return 0;
    return round3((act2 ? v.wins2 : v.wins1) / v.runs);
  };
  const floorsOf = (fighter: CharacterName, tierKey: string) => {
    const v = fighterTierAgg.get(`${fighter}|${tierKey}`);
    return v && v.runs > 0 ? round2(v.floors / v.runs) : 0;
  };
  const fighterEquity = FIGHTERS.map(f => ({
    fighter: f.name,
    a0HumanWin: rateOf(f.name, 'A0_human'),
    a0AvgWin: rateOf(f.name, 'A0_avg'),
    a0ExpWin: rateOf(f.name, 'A0_exp'),
    a8ExpWin: rateOf(f.name, 'A8_exp'),
    a15ExpWin: rateOf(f.name, 'A15_exp'),
    a20ExpWin: rateOf(f.name, 'A20_exp'),
    endlessA2Win: rateOf(f.name, 'Endless_A2_3_exp', true),
    avgFloorsA0Human: floorsOf(f.name, 'A0_human'),
  })).sort((a, b) => b.a0HumanWin - a.a0HumanWin);

  const organicWeaponsList = Object.values(orgWeapons)
    .filter(w => w.picks >= 3)
    .map(w => {
      const winRate = w.wins / w.picks;
      return {
        weaponId: w.weaponId,
        name: getArmoryWeapon(w.weaponId)?.name ?? w.weaponId,
        picks: w.picks,
        winRate: round3(winRate),
        avgFloors: round2(w.sumFloors / w.picks),
        liftVsBaseline: round2(winRate / Math.max(0.05, overallRunWinRate)),
      };
    })
    .sort((a, b) => b.winRate - a.winRate);

  const evoNameMap = new Map(WEAPON_EVOLUTIONS.map(e => [e.id, e.name]));
  const organicEvosList = Object.values(orgEvos)
    .filter(e => e.picks >= 3)
    .map(e => {
      const winRate = e.wins / e.picks;
      return {
        evoId: e.evoId,
        name: evoNameMap.get(e.evoId) ?? e.evoId,
        picks: e.picks,
        winRate: round3(winRate),
        avgFloors: round2(e.sumFloors / e.picks),
        liftVsBaseline: round2(winRate / Math.max(0.05, overallRunWinRate)),
      };
    })
    .sort((a, b) => b.winRate - a.winRate);

  // M6 merge
  const campaignLevels = campaignShards.flatMap(s => s.levels);
  const campaignFights = campaignShards.reduce((a, s) => a + s.fightsRun, 0);

  return {
    schemaVersion: 1,
    appVersion,
    mode,
    generatedAt: new Date().toISOString(),
    durationSec: round2(durationSec),
    cpuWorkers,
    totalFightsSimulated:
      pairsFights + evoFights + archFights + encFights + totalOrganicBattles + campaignFights,
    totalOrganicRuns,
    m1Pairs: {
      totalPairsTested: allPairRows.length,
      topCombos,
      topEpistasis,
      antiSynergyTraps,
      weaponAvgPairLift,
    },
    m2Evolutionary: {
      evaluationsRun,
      topAdventureBuilds,
      topSummitBuilds,
      weaponMetaShare,
      evoMetaShare,
      zeroSelectionWeapons: weaponMetaShare.filter(w => w.eliteCount === 0 && w.testedCount > 0).map(w => w.weaponId),
      zeroSelectionEvos: evoMetaShare.filter(e => e.eliteCount === 0 && e.testedCount > 0).map(e => e.evoId),
    },
    m3Archetypes: {
      weapons: archWeapons,
      evolutions: archEvos,
      universalOpWeapons,
      universalWeakWeapons,
      playstyleSensitiveWeapons,
      universalOpEvos,
      universalWeakEvos,
      playstyleSensitiveEvos,
    },
    m4Encounters: {
      weapons: encWeapons,
      fighters: encFighters,
      mostEncounterSensitiveWeapons,
      bucketDifficulty,
    },
    m5OrganicSpire: {
      totalRuns: totalOrganicRuns,
      totalBattles: totalOrganicBattles,
      tierSummary,
      fighterEquity,
      topOrganicWeapons: organicWeaponsList.slice(0, 15),
      bottomOrganicWeapons: organicWeaponsList.slice(-15).reverse(),
      topOrganicEvos: organicEvosList.slice(0, 15),
      bottomOrganicEvos: organicEvosList.slice(-15).reverse(),
      deathFloorHistogram: Object.entries(deathHist)
        .map(([fl, c]) => [Number(fl), c] as [number, number])
        .sort((a, b) => a[0] - b[0]),
    },
    m6Campaign: {
      totalLevels: campaignLevels.length,
      levels: campaignLevels,
      flaggedSpikes: campaignLevels.filter(l => l.flag === 'SPIKE_WALL'),
      flaggedLethalityWalls: campaignLevels.filter(l => l.flag === 'LETHALITY_WALL'),
      flaggedTooFree: campaignLevels.filter(l => l.flag === 'TOO_FREE'),
      flaggedSlowGaps: campaignLevels.filter(l => l.flag === 'SLOW_ACCESSIBILITY_GAP'),
    },
  };
};

const pct = (v: number): string => `${Math.round(v * 100)}%`;

export const renderMarathonMarkdown = (r: MarathonBalanceReport): string => {
  const lines: string[] = [];
  const mins = (r.durationSec / 60).toFixed(1);
  lines.push(`# TrioEvo Marathon "State of Balance" Report`);
  lines.push('');
  lines.push(
    `- **App Version:** \`v${r.appVersion}\` · **Mode:** \`${r.mode}\` · **Generated:** \`${r.generatedAt}\` · **Wall Time:** \`${mins} min\` (${r.cpuWorkers} workers)`,
  );
  lines.push(
    `- **Total Simulated Fights:** **${r.totalFightsSimulated.toLocaleString()}** · **Complete Organic Summit Runs:** **${r.totalOrganicRuns.toLocaleString()}** · **Pairs Tested:** **${r.m1Pairs.totalPairsTested.toLocaleString()}**`,
  );
  lines.push('');

  // M1
  lines.push(`## M1. Exhaustive Weapon Pairs Matrix (${r.m1Pairs.totalPairsTested} Pairs)`);
  lines.push('');
  lines.push(`### Top 15 Highest-Lift Weapon Pairs`);
  lines.push(`| Pair | Pair Lift (±95% CI) | Solo A | Solo B | Epistasis | Mean Dmg | Max Mult | Max \`{evo}\` |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|`);
  for (const p of r.m1Pairs.topCombos.slice(0, 15)) {
    lines.push(
      `| \`${p.a}\` + \`${p.b}\` | **${p.pairLift.toFixed(2)}×** (±${p.pairLiftCi95.toFixed(2)}) | ${p.soloA.toFixed(2)}× | ${p.soloB.toFixed(2)}× | ${p.epistasis.toFixed(2)}× | ${p.meanDamage.toLocaleString()} | ${p.maxMult.toFixed(2)}× | ${p.maxEvoCounter} |`,
    );
  }
  lines.push('');
  lines.push(`### Top 12 Pure Synergy Epistasis Pairs (True Multiplicative Synergy \`Pair / (A×B)\`)`);
  lines.push(`| Pair | Epistasis | Pair Lift | Solo A | Solo B |`);
  lines.push(`|---|---:|---:|---:|---:|`);
  for (const p of r.m1Pairs.topEpistasis.slice(0, 12)) {
    lines.push(`| \`${p.a}\` + \`${p.b}\` | **${p.epistasis.toFixed(2)}×** | ${p.pairLift.toFixed(2)}× | ${p.soloA.toFixed(2)}× | ${p.soloB.toFixed(2)}× |`);
  }
  lines.push('');
  if (r.m1Pairs.antiSynergyTraps.length > 0) {
    lines.push(`### Top 12 Anti-Synergy Clashes (\`Epistasis < 0.80×\`)`);
    lines.push(`| Pair | Epistasis | Pair Lift | Solo A | Solo B |`);
    lines.push(`|---|---:|---:|---:|---:|`);
    for (const p of r.m1Pairs.antiSynergyTraps.slice(0, 12)) {
      lines.push(`| \`${p.a}\` + \`${p.b}\` | **${p.epistasis.toFixed(2)}×** | ${p.pairLift.toFixed(2)}× | ${p.soloA.toFixed(2)}× | ${p.soloB.toFixed(2)}× |`);
    }
    lines.push('');
  }

  // M2
  lines.push(`## M2. Evolutionary Belt × All-168-Evolutions Discovery (${r.m2Evolutionary.evaluationsRun.toLocaleString()} Belts Evaluated)`);
  lines.push('');
  lines.push(`### Top 10 Discovered Adventure 5-5 Stress (1.5× HP) Builds (4 Weapons + Arbitrary Evos)`);
  lines.push(`| Fighter | Belt + Evolutions | Win% | Avg Sets (Min) | Blowout% | Mean Dmg |`);
  lines.push(`|---|---|---:|---:|---:|---:|`);
  for (const b of r.m2Evolutionary.topAdventureBuilds.slice(0, 10)) {
    const label = b.weapons.map(w => `${w}[${(b.evolutions[w] ?? '').split(':')[1] ?? 'none'}]`).join(', ');
    lines.push(`| ${b.fighter} | \`${label}\` | ${pct(b.winRate)} | ${b.avgSets} (${b.minSets}) | ${pct(b.blowoutRate)} | ${b.meanDamage.toLocaleString()} |`);
  }
  lines.push('');
  lines.push(`### Top 10 Discovered Summit Endless A18 Boss Builds (6 Weapons + Arbitrary Evos)`);
  lines.push(`| Fighter | Belt + Evolutions | Win% | Avg Sets (Min) | Blowout% | Mean Dmg |`);
  lines.push(`|---|---|---:|---:|---:|---:|`);
  for (const b of r.m2Evolutionary.topSummitBuilds.slice(0, 10)) {
    const label = b.weapons.map(w => `${w}[${(b.evolutions[w] ?? '').split(':')[1] ?? 'none'}]`).join(', ');
    lines.push(`| ${b.fighter} | \`${label}\` | ${pct(b.winRate)} | ${b.avgSets} (${b.minSets}) | ${pct(b.blowoutRate)} | ${b.meanDamage.toLocaleString()} |`);
  }
  lines.push('');
  lines.push(`### Meta Dominance — Top 12 Most-Selected Weapons & Evolutions in Elite Populations`);
  lines.push(`| Top Weapons | Elite Picks (Rate) | Top Evolutions | Elite Picks (Rate) |`);
  lines.push(`|---|---:|---|---:|`);
  for (let i = 0; i < 12; i++) {
    const w = r.m2Evolutionary.weaponMetaShare[i];
    const e = r.m2Evolutionary.evoMetaShare[i];
    lines.push(
      `| ${w ? `${w.name} (\`${w.weaponId}\`)` : '—'} | ${w ? `${w.eliteCount} (${pct(w.eliteRate)})` : '—'} | ${e ? `${e.name} (\`${e.evoId}\`)` : '—'} | ${e ? `${e.eliteCount} (${pct(e.eliteRate)})` : '—'} |`,
    );
  }
  lines.push(`- **Zero-Selection Weapons (never survived selection):** ${r.m2Evolutionary.zeroSelectionWeapons.length > 0 ? r.m2Evolutionary.zeroSelectionWeapons.map(id => `\`${id}\``).join(', ') : 'None'}`);
  lines.push(`- **Zero-Selection Evolutions:** ${r.m2Evolutionary.zeroSelectionEvos.length} / ${WEAPON_EVOLUTIONS.length}`);
  lines.push('');

  // M3
  lines.push(`## M3. 8 Human Player Archetypes × Weapons & Evolutions`);
  lines.push('');
  lines.push(`- **Universal OP Weapons (all 8 styles ≥ 1.15× avg):** ${r.m3Archetypes.universalOpWeapons.length ? r.m3Archetypes.universalOpWeapons.map(id => `\`${id}\``).join(', ') : 'None'}`);
  lines.push(`- **Universal Weak Weapons (all 8 styles ≤ 0.85× avg):** ${r.m3Archetypes.universalWeakWeapons.length ? r.m3Archetypes.universalWeakWeapons.map(id => `\`${id}\``).join(', ') : 'None'}`);
  lines.push(`- **Universal OP Evolutions (all 8 styles ≥ 1.50× lift):** ${r.m3Archetypes.universalOpEvos.length ? r.m3Archetypes.universalOpEvos.map(id => `\`${id}\``).join(', ') : 'None'}`);
  lines.push(`- **Universal Weak Evolutions (all 8 styles ≤ 1.04× lift):** ${r.m3Archetypes.universalWeakEvos.length} (${r.m3Archetypes.universalWeakEvos.slice(0, 15).map(id => `\`${id}\``).join(', ')}${r.m3Archetypes.universalWeakEvos.length > 15 ? ', ...' : ''})`);
  lines.push('');
  lines.push(`### Top 10 & Bottom 10 Weapons Across All 8 Player Styles`);
  lines.push(`| Weapon | Overall | Calib Hum | Slow Acc | Fast Slop | Parry Mstr | Parry Skip | Hint Heavy | Hint Hoard | Evo Strat | Max/Min |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
  const topBottomW = [...r.m3Archetypes.weapons.slice(0, 10), ...r.m3Archetypes.weapons.slice(-10)];
  for (const w of topBottomW) {
    const a = w.byArchetype;
    lines.push(
      `| ${w.name} (\`${w.weaponId}\`) | **${w.overallMean.toFixed(3)}** | ${a.calibrated_human.meanScore.toFixed(2)} | ${a.slow_accurate.meanScore.toFixed(2)} | ${a.fast_sloppy.meanScore.toFixed(2)} | ${a.parry_master.meanScore.toFixed(2)} | ${a.parry_skipper.meanScore.toFixed(2)} | ${a.hint_heavy.meanScore.toFixed(2)} | ${a.hint_hoarder.meanScore.toFixed(2)} | ${a.evo_strategist.meanScore.toFixed(2)} | ${w.sensitivityMaxOverMin.toFixed(2)}× |`,
    );
  }
  lines.push('');
  lines.push(`### Most Playstyle-Sensitive Evolutions (Big Gap Between Player Styles)`);
  lines.push(`| Evolution | Geo Lift | Best Style | Worst Style | Sensitivity |`);
  lines.push(`|---|---:|---|---|---:|`);
  for (const e of r.m3Archetypes.playstyleSensitiveEvos.slice(0, 12)) {
    const bVal = e.byArchetype[e.bestArchetype]?.lift ?? 1;
    const wVal = e.byArchetype[e.worstArchetype]?.lift ?? 1;
    lines.push(`| ${e.name} (\`${e.evoId}\`) | ${e.overallLift.toFixed(2)}× | ${e.bestArchetype} (${bVal.toFixed(2)}×) | ${e.worstArchetype} (${wVal.toFixed(2)}×) | **${e.sensitivityMaxOverMin.toFixed(2)}×** |`);
  }
  lines.push('');

  // M4
  lines.push(`## M4. 8 Real Enemy / Hazard / Dimension / Endless Encounter Buckets`);
  lines.push('');
  lines.push(`| Encounter Bucket | Avg Weapon Win% | Avg Fighter Win% |`);
  lines.push(`|---|---:|---:|`);
  for (const b of r.m4Encounters.bucketDifficulty) {
    lines.push(`| ${b.label} (\`${b.bucketId}\`) | ${pct(b.avgWeaponWinRate)} | ${pct(b.avgFighterWinRate)} |`);
  }
  lines.push('');
  lines.push(`### Most Encounter-Dependent Weapons (Best vs. Worst Real Enemy Context)`);
  lines.push(`| Weapon | Overall | Best Encounter | Worst Encounter | Spread |`);
  lines.push(`|---|---:|---|---|---:|`);
  for (const w of r.m4Encounters.mostEncounterSensitiveWeapons.slice(0, 12)) {
    lines.push(
      `| ${w.name} (\`${w.weaponId}\`) | ${w.overallMean.toFixed(3)} | ${w.bestBucket} (${w.byBucket[w.bestBucket].meanScore.toFixed(2)}) | ${w.worstBucket} (${w.byBucket[w.worstBucket].meanScore.toFixed(2)}) | **${w.sensitivityMaxOverMin.toFixed(2)}×** |`,
    );
  }
  lines.push('');

  // M5
  lines.push(`## M5. Organic Starfall Summit Draft Runs (${r.m5OrganicSpire.totalRuns.toLocaleString()} Climbs / ${r.m5OrganicSpire.totalBattles.toLocaleString()} Battles)`);
  lines.push('');
  lines.push(`| Climb Tier | Runs | Act 1 Win% | Avg Floors | Avg Spend% |`);
  lines.push(`|---|---:|---:|---:|---:|`);
  for (const t of r.m5OrganicSpire.tierSummary) {
    lines.push(`| \`${t.tierKey}\` | ${t.runs} | **${pct(t.winRateAct1)}** | ${t.avgFloors.toFixed(1)} | ${pct(t.avgSpendRatio)} |`);
  }
  lines.push('');
  lines.push(`### 15-Fighter True Organic Climb Equity`);
  lines.push(`| Fighter | A0 Hum | A0 Avg | A0 Exp | A8 Exp | A15 Exp | A20 Exp | End A2 | Avg Fl (A0 Hum) |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---:|---:|`);
  for (const f of r.m5OrganicSpire.fighterEquity) {
    lines.push(
      `| ${f.fighter} | **${pct(f.a0HumanWin)}** | ${pct(f.a0AvgWin)} | ${pct(f.a0ExpWin)} | ${pct(f.a8ExpWin)} | ${pct(f.a15ExpWin)} | ${pct(f.a20ExpWin)} | ${pct(f.endlessA2Win)} | ${f.avgFloorsA0Human.toFixed(1)} |`,
    );
  }
  lines.push('');
  lines.push(`### Organic Drafted Weapon Win Rates (Top 10 & Bottom 10)`);
  lines.push(`| Top Drafted Weapon | Picks | Win% (Lift) | Bottom Drafted Weapon | Picks | Win% (Lift) |`);
  lines.push(`|---|---:|---:|---|---:|---:|`);
  for (let i = 0; i < 10; i++) {
    const t = r.m5OrganicSpire.topOrganicWeapons[i];
    const b = r.m5OrganicSpire.bottomOrganicWeapons[i];
    lines.push(
      `| ${t ? `${t.name} (\`${t.weaponId}\`)` : '—'} | ${t ? t.picks : '—'} | ${t ? `${pct(t.winRate)} (${t.liftVsBaseline.toFixed(2)}×)` : '—'} | ${b ? `${b.name} (\`${b.weaponId}\`)` : '—'} | ${b ? b.picks : '—'} | ${b ? `${pct(b.winRate)} (${b.liftVsBaseline.toFixed(2)}×)` : '—'} |`,
    );
  }
  lines.push('');
  lines.push(`- **Death Floor Hotspots (Act 1 losses):** ${r.m5OrganicSpire.deathFloorHistogram.map(([fl, c]) => `F${fl}:${c}`).join(' · ')}`);
  lines.push('');

  // M6
  lines.push(`## M6. Full Campaign Audit (${r.m6Campaign.totalLevels} Levels × 6 Real Player Styles)`);
  lines.push('');
  lines.push(
    `- **Flagged:** Spike Walls = **${r.m6Campaign.flaggedSpikes.length}** · Lethality Walls = **${r.m6Campaign.flaggedLethalityWalls.length}** · Too Free = **${r.m6Campaign.flaggedTooFree.length}** · Slow-Player Accessibility Gaps = **${r.m6Campaign.flaggedSlowGaps.length}**`,
  );
  lines.push('');
  const flaggedAll = [
    ...r.m6Campaign.flaggedLethalityWalls,
    ...r.m6Campaign.flaggedSpikes,
    ...r.m6Campaign.flaggedSlowGaps,
    ...r.m6Campaign.flaggedTooFree,
  ];
  if (flaggedAll.length > 0) {
    lines.push(`| Level | Name | HP | Flag | Calib Hum Win% (Heart/Timer Loss) | Slow Acc Win% | Fast Slop Win% | Evo Strat Win% |`);
    lines.push(`|---|---|---:|---|---:|---:|---:|---:|`);
    for (const l of flaggedAll) {
      const h = l.byArchetype.calibrated_human;
      lines.push(
        `| \`${l.levelId}\` | ${l.name} | ${l.hp.toLocaleString()} | \`${l.flag}\` | ${pct(h.winRate)} (${pct(h.heartLossRate)}♥ / ${pct(h.timerLossRate)}⏱) | ${pct(l.slowWinRate)} | ${pct(l.byArchetype.fast_sloppy.winRate)} | ${pct(l.strategistWinRate)} |`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
};
