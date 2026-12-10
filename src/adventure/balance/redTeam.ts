/**
 * Red-Team / Archetype Synergy Balance Stress Suite.
 *
 * Catches runaway cross-layer builds (Fighter skill tree + 4-weapon Synergy belt +
 * 4 equipped evolutions), Turn-0/Turn-1 multi-evolution spikes, and Starfall Wager (+2)
 * boss/trial blowouts on BOTH 3-trait (World 2–3) and 4/5-trait (endgame) boards.
 *
 * Pure TypeScript (zero React Native / fs dependencies) so unit tests, CLI scripts,
 * and balance reports share identical definitions and deterministic math.
 */
import type { AttributeName, CharacterName } from '@/types';
import type { AdventureSave, LevelDef, RunState, SynergyAttrId } from '../types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '../data/armory';
import { evolutionsForWeapon, getWeaponEvolution } from '../data/evolutions';
import { FIGHTERS } from '../data/fighters';
import { getLevel } from '../data/levels';
import { resolveParrySpec } from '../data/parry';
import { getCauldronWager, type CauldronWagerTier } from '../data/relief';
import { ACTIVE_TREE_CAP, exclusiveConflictFor, getSkillNode, skillTreeOf } from '../data/skillTrees';
import { beltSynergyOverlap, weaponSynergyAttrs } from '../data/synergy';
import { weaponRole } from '../data/weaponRoles';
import { MAX_TUNING_TIER, MAX_WEAPON_LEVEL, weaponStatLines } from '../data/weaponStats';
import { BOTS, simulateRun, type BotProfile } from '../engine/bot';
import { PARTNER_WEAPON_IDS } from './targets';
import { buyTree, fixUnderstudyOrder, levelsBefore, worldOf } from '../engine/botBuilds';
import { createRng } from '../engine/rng';
import { charmSlotsOf } from '../loadout';
import { createMaxedSave } from '../progress';

// ─── Public Types ────────────────────────────────────────────────────────────

export interface RedTeamShell {
  id: string;
  name: string;
  fighter: CharacterName;
  archetype: string;
  /** Equipped charms in exact belt order (`understudy` must never sit in slot 0). */
  charms: readonly string[];
  /** Per-weapon equipped evolution map (`weaponId -> evoId`). */
  equippedEvolutions: Readonly<Record<string, string>>;
  /** Ordered skill-tree nodes for `fighter` (root-outwards, zero exclusive conflicts). */
  skillNodes: readonly string[];
  /** Primary Synergy Graph attributes targeted by this shell. */
  synergyFocus: readonly SynergyAttrId[];
  /** Short design note on why this build is a balance stress test. */
  notes?: string;
}

export interface RedTeamRunOptions {
  /** Seeded fights to run (default 8). */
  runs?: number;
  /** Starfall Cauldron upward difficulty wager tier (default 0). */
  cauldronWager?: CauldronWagerTier;
  /** Bot profile driving the fight reducer (default BOTS.average). */
  bot?: BotProfile;
  /** Base RNG seed offset (default 1000). */
  seedBase?: number;
  /** Skip mid-fight level-up picks & shops to isolate the brought shell (default true). */
  skipPicks?: boolean;
  /** Override weapon level across the belt (default scales by level world: W1=1..W5=5). */
  weaponLevel?: number;
  /** Override Workshop tuning (default true in World 4+, false in World 1–3). */
  tuned?: boolean;
  /** Override Evolution Lab tier (default scales by world: W1=0, W2=1, W3=1, W4=2, W5=3). */
  evolutionLabTier?: number;
  /** Extra Workshop upgrade overrides merged on top of world defaults. */
  upgrades?: Readonly<Record<string, number>>;
  /** Override star budget available for skill nodes (default realistic stars earned before levelId). */
  starBudget?: number;
  /** Override board attributes (e.g. 5-trait endgame board). */
  attributes?: readonly AttributeName[];
  /** Override board size (e.g. 18 cards for 5-trait endgame board). */
  boardSize?: number;
  /** Override Shading Surge toggle when customizing board rules. */
  shadingSurge?: boolean;
}

export interface RedTeamShellResult {
  shellId: string;
  shellName: string;
  fighter: CharacterName;
  levelId: string;
  cauldronWager: CauldronWagerTier;
  traits: number;
  runs: number;
  /** Share of runs that defeated every foe (KO, stars >= 2). */
  winRate: number;
  /** Share of runs that earned 3 stars (KO + stage challenge). */
  star3Rate: number;
  /** Mean valid Sets matched per fight. */
  avgSets: number;
  /** Minimum Sets-to-Kill among KO runs (or overall minimum if 0 KOs). */
  minSets: number;
  /** Mean fight duration in seconds. */
  avgElapsedSec: number;
  /** Mean total damage dealt across the fight. */
  avgDamage: number;
  /** Mean damage per minute (`avgDamage / (avgElapsedSec / 60)`). */
  dpm: number;
  /** Mean peak pre-multiplier base damage achieved on any single Set. */
  avgPeakBaseDamage: number;
  /** Aggregate share of Set damage coming from pre-multiplier base damage (0..1). */
  meanBaseDamageShare: number;
  /** Mean evolutions ignited at Turn 0 (before Set 1 is even matched). */
  avgSet0Evos: number;
  /** Max evolutions ignited at Turn 0 across seeded runs. */
  maxSet0Evos: number;
  /** Mean evolutions ignited through Set 1 (Turn 0 + Set 1 + Set-1 burn cascade). */
  avgSet1Evos: number;
  /** Max evolutions ignited through Set 1 across seeded runs. */
  maxSet1Evos: number;
  /** Mean evolutions ignited through Set 2 (Turn 0..Set 2 + Set-2 burn cascade). */
  avgSet2Evos: number;
  /** Max evolutions ignited through Set 2 across seeded runs. */
  maxSet2Evos: number;
  /** Mean total per-weapon evolutions ignited over the whole fight. */
  avgTotalEvos: number;
  /** Mean remaining clock share at fight end (0..1; 0 on untimed fights). */
  avgTimeLeftShare: number;
  /** Mean elapsed time as a share of the stage's base timer (0..1+; 0 on untimed fights). */
  avgElapsedShare: number;
  /** True when the shell deletes the encounter in a blowout per RED_TEAM_GUARDRAILS. */
  isBlowout: boolean;
}

export interface SearchRunawayOptions {
  /** Starfall Cauldron wager tier to optimize against (default 2). */
  cauldronWager?: CauldronWagerTier;
  /** Number of belt slots to optimize (default 4). */
  beltSize?: number;
  /** Seeded fights per candidate evaluation during search (default 3). */
  runsPerCandidate?: number;
  /** Seeded fights for final verification of the winning shell (default 6). */
  finalRuns?: number;
  /** Maximum candidate evaluations including the starting belt (default 20). */
  maxEvaluations?: number;
  /** Deterministic RNG seed (default 42). */
  seed?: number;
  /** Bot profile (default BOTS.average). */
  bot?: BotProfile;
  /** Optional board attribute override (e.g. 5-trait board). */
  attributes?: readonly AttributeName[];
  /** Optional board size override. */
  boardSize?: number;
  /** Optional Shading Surge override. */
  shadingSurge?: boolean;
  /** Optional weapon level override. */
  weaponLevel?: number;
  /** Optional tuning override. */
  tuned?: boolean;
  /** Optional Evolution Lab tier override. */
  evolutionLabTier?: number;
  /** Optional subset of weapon IDs to search over (default all 60 Armory weapons). */
  candidateWeapons?: readonly string[];
}

export interface SearchRunawayResult {
  fighter: CharacterName;
  levelId: string;
  cauldronWager: CauldronWagerTier;
  shell: RedTeamShell;
  metrics: RedTeamShellResult;
  initialMetrics: RedTeamShellResult;
  evaluations: number;
  improvements: number;
  objectiveScore: number;
}

export type RedTeamViolationRule =
  | 'set0_evo_spike'
  | 'set1_evo_spike'
  | 'set2_evo_spike'
  | 'starfall_blowout_avg_sets'
  | 'starfall_blowout_min_sets'
  | 'starfall_blowout_clock'
  | 'base_damage_share';

export interface RedTeamViolation {
  rule: RedTeamViolationRule;
  severity: 'error' | 'warn';
  shellId: string;
  fighter: CharacterName;
  levelId: string;
  cauldronWager: CauldronWagerTier;
  actual: number;
  threshold: number;
  message: string;
}

export interface RedTeamAuditCase {
  shellId: string;
  levelId: string;
  cauldronWager?: CauldronWagerTier;
  attributes?: readonly AttributeName[];
  boardSize?: number;
  shadingSurge?: boolean;
  label?: string;
}

export interface RedTeamAuditOptions {
  /** Shells to audit (default ARCHETYPE_SHELLS). */
  shells?: readonly RedTeamShell[];
  /** Explicit test matrix; if omitted, audits each shell across `levels` with `cauldronWager`. */
  cases?: readonly RedTeamAuditCase[];
  /** Levels to test when `cases` is omitted (default `['2-9P', '2-10', '3-10', '4-11']`). */
  levels?: readonly string[];
  /** Default Starfall wager tier when `cases` is omitted (default 2). */
  cauldronWager?: CauldronWagerTier;
  /** Seeded runs per case (default 6). */
  runs?: number;
  /** Bot profile (default BOTS.average). */
  bot?: BotProfile;
  /** Optional extra board override applied to all default cases. */
  attributes?: readonly AttributeName[];
  boardSize?: number;
}

export interface RedTeamAuditEntry {
  shell: RedTeamShell;
  result: RedTeamShellResult;
  violations: RedTeamViolation[];
  label: string;
}

export interface RedTeamAuditReport {
  entries: RedTeamAuditEntry[];
  violations: RedTeamViolation[];
  passed: boolean;
  summaryTable: string;
}

// ─── Guardrail Thresholds ────────────────────────────────────────────────────

export const FIVE_TRAIT_ATTRIBUTES: readonly AttributeName[] = [
  'shape',
  'color',
  'number',
  'shading',
  'background',
];

/** All World 2–5 Campaign Bosses included in the Starfall +2 blowout sweep. */
export const CAMPAIGN_BOSS_SWEEP_LEVELS = ['2-10', '3-10', '4-11', '5-5'] as const;

/** All World 2–3 Fighter Trials included in the Starfall +2 blowout sweep. */
export const CAMPAIGN_TRIAL_SWEEP_LEVELS = ['2-5C', '2-8B', '2-9P', '3-5P'] as const;

/** Full Campaign Boss & Trial Starfall +2 sweep in campaign progression order. */
export const CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS = [
  '2-5C',
  '2-8B',
  '2-9P',
  '2-10',
  '3-5P',
  '3-10',
  '4-11',
  '5-5',
] as const;

export const RED_TEAM_GUARDRAILS = {
  /** Zero evolutions may auto-ignite at Turn 0 (before Set 1 is matched). */
  maxSet0Evos: 0,
  /**
   * With `MIN_EVOLUTION_TARGET = 3`, no shell may trigger multi-evolution spikes on Set 1
   * (zero on World 2–3; at most 1 on Lv4+ tuned synchronous burn cascades like Cinder Trail).
   */
  maxSet1Evos: 1,
  /** Mean Set-1 evolutions across seeded runs must stay <= 1.0. */
  maxAvgSet1Evos: 1.0,
  /**
   * Through Set 2, evolutions remain bounded (`<= 2` on standard 3-trait/Surge campaign levels,
   * `<= 3` hard cap including 5-trait stress boards; never a 4-evo Turn-2 cascade).
   */
  maxSet2Evos: 3,
  /** Standard campaign (3-trait / Shading Surge) cap on Set-2 evolutions. */
  maxCampaignSet2Evos: 2,
  /** Mean Set-2 evolutions across seeded runs must stay <= 2.2. */
  maxAvgSet2Evos: 2.2,
  /**
   * Minimum average Sets-to-Kill on a Starfall Wager (+2, +50% foe HP) encounter
   * when the shell achieves >= 50% KO rate.
   */
  minStarfallAvgSets: 4.5,
  /**
   * Minimum single-seed Sets-to-Kill on a Starfall Wager (+2) encounter:
   * deleting a +50% HP trial/boss in < 4 Sets (1–3 Sets) is a blowout.
   */
  minStarfallMinSets: 4,
  /**
   * Blowout clock ceiling: winning Starfall +2 in under 25% of the allotted active clock
   * with > 85% clock remaining and < 4.75 Sets signals an uninteractive insta-delete
   * (without falsely penalizing Freeze / +time sustain builds like Penguin on 2-8B/2-9P
   * that fight ~5 Sets while pausing `elapsedMs` and preserving the clock).
   */
  maxStarfallBlowoutTimeLeftShare: 0.85,
  /** Maximum elapsed-to-timer ratio paired with `maxStarfallBlowoutTimeLeftShare`. */
  maxStarfallBlowoutElapsedShare: 0.25,
  /** Blowout average Set threshold paired with `maxStarfallBlowoutTimeLeftShare`. */
  blowoutClockSetsCeiling: 4.75,
  /** Minimum KO win rate required before flagging an encounter as a blowout. */
  blowoutMinWinRate: 0.5,
  /**
   * Minimum aggregate pre-multiplier base damage share (guards against pure
   * multiplicative stacking eclipsing base damage).
   */
  minMeanBaseDamageShare: 0.3,
} as const;

// ─── Curated Archetype Synergy Shells (All 6 Fighters) ───────────────────────

export const ARCHETYPE_SHELLS: readonly RedTeamShell[] = [
  {
    id: 'penguin-prism-battery',
    name: 'Penguin Prism Battery',
    fighter: 'Emperor Penguin',
    archetype: 'Rainbow / Prism / Holo Battery',
    charms: ['field-stone', 'rainbow-charm', 'prismatic-ray', 'catalyst-prism'],
    equippedEvolutions: {
      'field-stone': 'field-stone:fertile-expanse',
      'rainbow-charm': 'rainbow-charm:prismatic-apotheosis',
      'prismatic-ray': 'prismatic-ray:sweep-beam',
      'catalyst-prism': 'catalyst-prism:ignition-catalyst',
    },
    skillNodes: [
      'penguin-1-1',
      'penguin-1-2',
      'penguin-1-3',
      'penguin-1-4',
      'penguin-1-5',
      'penguin-1-8',
      'penguin-1-9',
      'penguin-1-10',
      'penguin-cap-2',
    ],
    synergyFocus: ['prism', 'holo', 'field_size'],
    notes: 'Exact World-2 Rainbow/Prism battery that caused Turn-1 multi-evo spikes and 2-Set 2-9P Starfall +2 blowouts.',
  },
  {
    id: 'corgi-mega-board',
    name: 'Corgi Mega-Board Holo',
    fighter: 'Corgi',
    archetype: 'Mega-Board / Bonus Cards / Holo Growth',
    charms: ['field-stone', 'growth-seed', 'wild-card', 'twin-seed'],
    equippedEvolutions: {
      'field-stone': 'field-stone:fertile-expanse',
      'growth-seed': 'growth-seed:overgrowth-bloom',
      'wild-card': 'wild-card:jokers-rainbow',
      'twin-seed': 'twin-seed:sprouting-doubles',
    },
    skillNodes: [
      'corgi-0-2',
      'corgi-0-4',
      'corgi-0-7',
      'corgi-0-9',
      'corgi-1-1',
      'corgi-1-2',
      'corgi-1-3',
      'corgi-1-5',
      'corgi-1-7',
      'corgi-1-9',
    ],
    synergyFocus: ['field_size', 'holo', 'destruction'],
    notes: 'Starts with an 18-card Stampede board (`Big Yard` + `Field Stone`), bonus Power/Holo generation, and board-growth evolutions.',
  },
  {
    id: 'fox-speed-fire',
    name: 'Fox Speed Burn-Echo',
    fighter: 'Sly Fox',
    archetype: 'Speed Combo / Burn / Echo Cascade',
    charms: ['war-drum', 'flint-spark', 'echo-stone', 'amplifier-coil'],
    equippedEvolutions: {
      'war-drum': 'war-drum:thunder-anthem',
      'flint-spark': 'flint-spark:cinder-trail',
      'echo-stone': 'echo-stone:resonance-wave',
      'amplifier-coil': 'amplifier-coil:overvolt-arc',
    },
    skillNodes: [
      'fox-0-1',
      'fox-0-2',
      'fox-1-1',
      'fox-1-3',
      'fox-1-2',
      'fox-1-4',
      'fox-1-6',
      'fox-1-5',
      'fox-1-9',
      'fox-1-8',
      'fox-x-1',
    ],
    synergyFocus: ['streaks', 'burn', 'echoes'],
    notes: 'Chains fast Combo Sets into War Drum cadence, Flint Spark burns, Echo Stone echoes, and Amplifier Coil doubled triggers.',
  },
  {
    id: 'panda-grudge-blast',
    name: 'Panda Grudge Blast',
    fighter: 'Panda',
    archetype: 'Grace / Grudge / Explosion Shell',
    charms: ['blast-powder', 'second-chance', 'grace-conduit', 'chaos-conduit'],
    equippedEvolutions: {
      'blast-powder': 'blast-powder:cluster-charge',
      'second-chance': 'second-chance:steady-hands',
      'grace-conduit': 'grace-conduit:judgement-beam',
      'chaos-conduit': 'chaos-conduit:short-fuse-mercy',
    },
    skillNodes: [
      'panda-0-2',
      'panda-0-1',
      'panda-0-3',
      'panda-0-4',
      'panda-1-1',
      'panda-1-3',
      'panda-1-4',
      'panda-1-5',
      'panda-1-7',
      'panda-1-8',
      'panda-1-9',
    ],
    synergyFocus: ['graces', 'destruction', 'burn'],
    notes: 'Stacks Bamboo Stance + Stubborn Grace scaling with Blast Powder, Grace Conduit, and Chaos Conduit explosions.',
  },
  {
    id: 'axolotl-tidal-counter',
    name: 'Axolotl Tidal Counter',
    fighter: 'Axolotl',
    archetype: 'Parry / Stagger / Big Scoop Echo',
    charms: ['echo-stone', 'glass-sword', 'temporal-rift', 'second-chance'],
    equippedEvolutions: {
      'echo-stone': 'echo-stone:resonance-wave',
      'glass-sword': 'glass-sword:knife-edge-parry',
      'temporal-rift': 'temporal-rift:rewind-ward',
      'second-chance': 'second-chance:steady-hands',
    },
    skillNodes: [
      'axolotl-0-2',
      'axolotl-0-3',
      'axolotl-1-2',
      'axolotl-1-3',
      'axolotl-1-1',
      'axolotl-1-5',
      'axolotl-1-6',
      'axolotl-x-1',
      'axolotl-1-4',
      'axolotl-1-7',
      'axolotl-1-8',
    ],
    synergyFocus: ['parries', 'echoes', 'graces'],
    notes: 'Widens Perfect Parries, surges Big Scoop directly into Staggered foes, and juggles Stagger with echoing cascades.',
  },
  {
    id: 'tabby-heal-encore',
    name: 'Tabby Heal Encore Blast',
    fighter: 'Orange Tabby',
    archetype: 'Heal-to-Blast / Understudy / Encore Partner',
    charms: ['mending-charm', 'blast-powder', 'understudy', 'encore-mask'],
    equippedEvolutions: {
      'mending-charm': 'mending-charm:sanctuary-pulse',
      'blast-powder': 'blast-powder:cluster-charge',
      'understudy': 'understudy:dress-rehearsal',
      'encore-mask': 'encore-mask:standing-ovation',
    },
    skillNodes: [
      'tabby-0-2',
      'tabby-0-1',
      'tabby-1-2',
      'tabby-1-5',
      'tabby-1-6',
      'tabby-1-3',
      'tabby-x-1',
      'tabby-0-6',
      'tabby-x-2',
      'tabby-cap-2',
    ],
    synergyFocus: ['vitality', 'destruction', 'echoes'],
    notes: 'Pairs Tabby heal-trigger blasts + Purrfect Storm with Understudy copying Blast Powder and Encore Mask amplifying evolutions.',
  },
  {
    id: 'turtle-cairn-monolith',
    name: 'Cairn Turtle Monolith',
    fighter: 'Cairn Turtle',
    archetype: 'Sticky Cairn / Piñata / Blast Shatter',
    charms: ['pinata', 'tar-pit', 'blast-powder', 'field-stone'],
    equippedEvolutions: {
      pinata: 'pinata:candy-barrage',
      'tar-pit': 'tar-pit:quicksand-snare',
      'blast-powder': 'blast-powder:cluster-charge',
      'field-stone': 'field-stone:fertile-expanse',
    },
    skillNodes: [
      'turtle-b1-1',
      'turtle-b1-2',
      'turtle-b1-3',
      'turtle-b2-1',
      'turtle-b2-2',
      'turtle-b3-1',
      'turtle-b3-2',
      'turtle-b4-1',
      'turtle-b4-2',
      'turtle-b5-1',
      'turtle-b6-1',
    ],
    synergyFocus: ['sticky', 'marks', 'destruction'],
    notes: 'Chisels Sticky Cairns alongside Piñata and Tar Pit for folded shatter payouts and 2×2 blast cascades.',
  },
  {
    id: 'drake-crucible-ember',
    name: 'Ember Tiger Crucible',
    fighter: 'Ember Tiger',
    archetype: 'White-Hot Ember / Burn / Fuse Harvest',
    charms: ['flint-spark', 'long-fuse', 'blast-powder', 'mending-charm'],
    equippedEvolutions: {
      'flint-spark': 'flint-spark:smelting-forge',
      'long-fuse': 'long-fuse:countdown-rush',
      'blast-powder': 'blast-powder:napalm-payload',
      'mending-charm': 'mending-charm:sanctuary-pulse',
    },
    skillNodes: [
      'drake-b1-1',
      'drake-b1-2',
      'drake-b1-3',
      'drake-b2-1',
      'drake-b2-2',
      'drake-b3-1',
      'drake-b3-2',
      'drake-b4-1',
      'drake-b4-2',
      'drake-b5-1',
      'drake-b6-1',
    ],
    synergyFocus: ['burn', 'hazards', 'vitality'],
    notes: 'Harvests timed Embers and Long Fuse detonations while Mending Charm cushions Ash Overflow pressure.',
  },
  {
    id: 'frog-chromatic-ladder',
    name: 'Plump Pig Chromatic',
    fighter: 'Plump Pig',
    archetype: 'Diff-Count Ladder / Prism / Album',
    charms: ['rainbow-charm', 'odd-one-out', 'collectors-album', 'field-stone'],
    equippedEvolutions: {
      'rainbow-charm': 'rainbow-charm:spectrum-flare',
      'odd-one-out': 'odd-one-out:spot-the-difference',
      'collectors-album': 'collectors-album:sticker-book',
      'field-stone': 'field-stone:fertile-expanse',
    },
    skillNodes: [
      'frog-b1-1',
      'frog-b1-2',
      'frog-b1-3',
      'frog-b2-1',
      'frog-b2-2',
      'frog-b3-1',
      'frog-b3-2',
      'frog-b4-1',
      'frog-b4-2',
      'frog-b5-1',
      'frog-b6-1',
    ],
    synergyFocus: ['prism', 'holo', 'field_size'],
    notes: 'Climbs 1→2→3 differing-trait rungs into Rainbow Apex hits and Catalyst Prism evolution acceleration.',
  },
  {
    id: 'raccoon-contraband-heist',
    name: 'Bandit Raccoon Heist',
    fighter: 'Bandit Raccoon',
    archetype: 'Contraband Grace / Stamp / Coin Engine',
    charms: ['second-chance', 'grace-conduit', 'greedy-chest', 'mending-charm'],
    equippedEvolutions: {
      'second-chance': 'second-chance:steady-hands',
      'grace-conduit': 'grace-conduit:judgement-beam',
      'greedy-chest': 'greedy-chest:treasure-hunt',
      'mending-charm': 'mending-charm:sanctuary-pulse',
    },
    skillNodes: [
      'raccoon-b1-1',
      'raccoon-b1-2',
      'raccoon-b1-3',
      'raccoon-b2-1',
      'raccoon-b2-2',
      'raccoon-b3-1',
      'raccoon-b3-2',
      'raccoon-b4-1',
      'raccoon-b4-2',
      'raccoon-b5-1',
      'raccoon-b6-1',
    ],
    synergyFocus: ['graces', 'coins', 'shields'],
    notes: 'Cycles Graces and the Forgery Stamp into full-multiplier Contraband Sets with Grace Conduit payoffs.',
  },
  {
    id: 'octopus-three-shell',
    name: 'Crafty Platypus Shell Game',
    fighter: 'Crafty Platypus',
    archetype: 'Blind Shell Chain (×1.30 + 30%) / Multi-Shell Sweep',
    charms: ['fog-lantern', 'magnet', 'mirror-shard', 'echo-stone'],
    equippedEvolutions: {
      'fog-lantern': 'fog-lantern:lighthouse-beam',
      magnet: 'magnet:lodestone-pull',
      'mirror-shard': 'mirror-shard:hall-of-mirrors',
      'echo-stone': 'echo-stone:resonance-wave',
    },
    skillNodes: [
      'octopus-b1-1',
      'octopus-b1-2',
      'octopus-b1-3',
      'octopus-b2-1',
      'octopus-b2-2',
      'octopus-b3-1',
      'octopus-b3-2',
      'octopus-b4-1',
      'octopus-b4-2',
      'octopus-b5-1',
      'octopus-b6-1',
    ],
    synergyFocus: ['marks', 'board_power', 'holo'],
    notes: 'Chains consecutive face-down Shell matches for rising ×1.30/+30% multipliers and multi-shell sweeps.',
  },
  {
    id: 'jellyfish-voltaic-storm',
    name: 'Chill Capybara Supercell',
    fighter: 'Chill Capybara',
    archetype: 'All-Bolt Storm / Extra Trait / Rally',
    charms: ['prismatic-ray', 'rally-horn', 'catalyst-prism', 'time-drop'],
    equippedEvolutions: {
      'prismatic-ray': 'prismatic-ray:sweep-beam',
      'rally-horn': 'rally-horn:vanguard-blast',
      'catalyst-prism': 'catalyst-prism:ignition-catalyst',
      'time-drop': 'time-drop:golden-hour',
    },
    skillNodes: [
      'jellyfish-b1-1',
      'jellyfish-b1-2',
      'jellyfish-b1-3',
      'jellyfish-b2-1',
      'jellyfish-b2-2',
      'jellyfish-b3-1',
      'jellyfish-b3-2',
      'jellyfish-b4-1',
      'jellyfish-b4-2',
      'jellyfish-b5-1',
      'jellyfish-b6-1',
    ],
    synergyFocus: ['shape_bolt', 'prism', 'time'],
    notes: 'Triggers All-Bolt Voltaic Storms to stack Rally Horn scaling and Storm Tier 1/2 multipliers.',
  },
  {
    id: 'viper-coiled-fangs',
    name: 'Sleepy Sloth Ambush',
    fighter: 'Sleepy Sloth',
    archetype: 'Patient Coil / 3s Triple Fang Chain',
    charms: ['war-drum', 'amplifier-coil', 'snowball', 'time-drop'],
    equippedEvolutions: {
      'war-drum': 'war-drum:battle-cadence',
      'amplifier-coil': 'amplifier-coil:overvolt-arc',
      snowball: 'snowball:avalanche-roll',
      'time-drop': 'time-drop:golden-hour',
    },
    skillNodes: [
      'viper-b1-1',
      'viper-b1-2',
      'viper-b1-3',
      'viper-b2-1',
      'viper-b2-2',
      'viper-b3-1',
      'viper-b3-2',
      'viper-b4-1',
      'viper-b4-2',
      'viper-b5-1',
      'viper-b6-1',
    ],
    synergyFocus: ['streaks', 'time', 'echoes'],
    notes: 'Charges patient Coil up to ×1.50 then unleashes rapid 3-second Twin Fang and ×2.00 Deathstrike chains.',
  },
  {
    id: 'hare-pocket-tempo',
    name: 'March Hare Metronome',
    fighter: 'March Hare',
    archetype: '4/4 Beat Pocket / Harmony / Encore',
    charms: ['chrono-shard', 'echo-stone', 'time-drop', 'encore-mask'],
    equippedEvolutions: {
      'chrono-shard': 'chrono-shard:tempo-lock',
      'echo-stone': 'echo-stone:resonance-wave',
      'time-drop': 'time-drop:golden-hour',
      'encore-mask': 'encore-mask:second-act',
    },
    skillNodes: [
      'hare-b1-1',
      'hare-b1-2',
      'hare-b1-3',
      'hare-b2-1',
      'hare-b2-2',
      'hare-b3-1',
      'hare-b3-2',
      'hare-b4-1',
      'hare-b4-2',
      'hare-b5-1',
      'hare-b6-1',
    ],
    synergyFocus: ['time', 'echoes', 'parries'],
    notes: 'Locks inside the 2.2s–4.4s Beat Pocket to climb Harmony 0→5 and double Echo/Encore procs at Peak.',
  },
  {
    id: 'monkey-third-crown',
    name: 'Monkey Third-Card Crown',
    fighter: 'Monkey',
    archetype: '0.5× / 0.5× / 3× Tap Order / Power & Marks',
    charms: ['bounty-poster', 'mirror-shard', 'pinata', 'echo-stone'],
    equippedEvolutions: {
      'bounty-poster': 'bounty-poster:dead-or-alive',
      'mirror-shard': 'mirror-shard:hall-of-mirrors',
      pinata: 'pinata:candy-barrage',
      'echo-stone': 'echo-stone:resonance-wave',
    },
    skillNodes: [
      'monkey-b1-1',
      'monkey-b1-2',
      'monkey-b1-3',
      'monkey-b2-1',
      'monkey-b2-2',
      'monkey-b3-1',
      'monkey-b3-2',
      'monkey-b4-1',
      'monkey-b4-2',
      'monkey-b5-1',
      'monkey-b6-1',
    ],
    synergyFocus: ['board_power', 'holo', 'marks'],
    notes: 'Taps two cheap cards first and crowns a high-power, Holo, or Wanted Mark card 3rd for 3× value.',
  },
];

export const getRedTeamShell = (id: string): RedTeamShell | undefined =>
  ARCHETYPE_SHELLS.find(s => s.id === id);

// ─── Progression & Level Scaling Helpers ─────────────────────────────────────

const PARTNER_SET = PARTNER_WEAPON_IDS;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const roundN = (x: number, digits = 3): number => {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
};
const seedOf = (index: number, seedBase = 1000): number => (seedBase + index * 7919) >>> 0;

/** Apply Starfall Cauldron wager HP + Parry wind-up scaling and optional board overrides to a LevelDef. */
export const buildRedTeamLevel = (
  levelId: string,
  opts: Pick<RedTeamRunOptions, 'cauldronWager' | 'attributes' | 'boardSize' | 'shadingSurge'> = {}
): LevelDef => {
  const base = getLevel(levelId);
  const wager = getCauldronWager(opts.cauldronWager ?? 0);
  const foes =
    wager.tier === 0
      ? base.foes
      : base.foes.map(foe => {
          const rawParry = resolveParrySpec(base, foe);
          const scaledParry = rawParry
            ? {
                ...rawParry,
                windupMs: Math.max(4000, Math.round(rawParry.windupMs * wager.parryWindupScale)),
              }
            : rawParry;
          return {
            ...foe,
            hp: Math.max(1, Math.round(foe.hp * wager.foeHpScale)),
            parry: scaledParry,
          };
        });

  const hasRuleOverride =
    opts.attributes !== undefined || opts.boardSize !== undefined || opts.shadingSurge !== undefined;
  if (wager.tier === 0 && !hasRuleOverride) return base;

  return {
    ...base,
    foes,
    rules: {
      ...base.rules,
      ...(opts.attributes !== undefined ? { attributes: [...opts.attributes] } : {}),
      ...(opts.boardSize !== undefined ? { boardSize: opts.boardSize } : {}),
      ...(opts.shadingSurge !== undefined ? { shadingSurge: opts.shadingSurge } : {}),
    },
  };
};

/** World-appropriate default weapon level, tuning, charm slots, and Workshop upgrades. */
const progressionDefaultsFor = (level: LevelDef) => {
  const world = worldOf(level);
  const weaponLevel = clamp(world, 1, MAX_WEAPON_LEVEL);
  const tuned = world >= 4;
  const evolutionLabTier = world <= 1 ? 0 : world <= 3 ? 1 : world === 4 ? 2 : 3;
  const heavyHitterTier = world <= 1 ? 0 : world <= 3 ? 1 : world === 4 ? 2 : 3;
  const beltSlots = world <= 1 ? 3 : world === 2 ? 4 : world <= 4 ? 5 : 6;
  return { world, weaponLevel, tuned, evolutionLabTier, heavyHitterTier, beltSlots };
};

/**
 * Filter a shell's authored skill nodes to those legally purchasable within `starBudget`
 * (respecting tree connectivity, sealed star gates, active cap, and mutually exclusive pairs).
 */
export const resolveAffordableSkillNodes = (
  fighter: CharacterName,
  requestedNodes: readonly string[],
  earnedStars: number
): string[] => {
  const tree = skillTreeOf(fighter);
  const byId = new Map(tree.map(n => [n.id, n]));
  const cap = Math.min(Math.max(0, earnedStars), ACTIVE_TREE_CAP);
  const owned = new Set<string>();
  const ordered: string[] = [];
  let spent = 0;

  // Multi-pass so out-of-order lists still unlock if connected, while preserving preference order.
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const id of requestedNodes) {
      if (owned.has(id)) continue;
      const node = byId.get(id);
      if (!node) continue;
      if (node.requires && earnedStars < node.requires.starsEarned) continue;
      if (spent + node.cost > cap) continue;
      if (exclusiveConflictFor(ordered, id)) continue;
      const open = node.roots.length > 0 || node.links.some(link => owned.has(link));
      if (!open) continue;
      owned.add(id);
      ordered.push(id);
      spent += node.cost;
      progressed = true;
    }
  }
  return ordered;
};

/** Construct a realistic AdventureSave for running `shell` on `level`. */
export const buildRedTeamSave = (
  shell: RedTeamShell,
  level: LevelDef,
  opts: RedTeamRunOptions = {}
): AdventureSave => {
  const defaults = progressionDefaultsFor(level);
  const weaponLevel = clamp(opts.weaponLevel ?? defaults.weaponLevel, 1, MAX_WEAPON_LEVEL);
  const tuned = opts.tuned ?? defaults.tuned;
  const evolutionLabTier = Math.max(0, opts.evolutionLabTier ?? defaults.evolutionLabTier);

  const priorLevels = levelsBefore(level);
  const realisticStars = priorLevels.length * 3;
  const earnedStars = opts.starBudget ?? Math.max(realisticStars, defaults.world >= 2 ? 54 : 18);

  const stars: Record<string, number> = {};
  for (const prev of priorLevels) stars[prev.id] = 3;
  // Guarantee boss belt-slot unlocks match the shell & level progression (World 2 = 4 slots, World 3+ = 5 slots).
  const neededSlots = Math.max(defaults.beltSlots, shell.charms.length);
  if (neededSlots >= 4) stars['1-10'] = Math.max(stars['1-10'] ?? 0, 3);
  if (neededSlots >= 5) stars['2-10'] = Math.max(stars['2-10'] ?? 0, 3);

  const upgrades: Record<string, number> = {
    ...(defaults.heavyHitterTier > 0 ? { heavy_hitter: defaults.heavyHitterTier } : {}),
    ...(evolutionLabTier > 0 ? { evolution_lab: evolutionLabTier } : {}),
    ...(neededSlots >= 6 ? { charm_belt: 1 } : {}),
    ...(opts.upgrades ?? {}),
  };

  const armory = [...ALL_ARMORY_WEAPON_IDS];
  const legacyWeaponTiers = Object.fromEntries(armory.map(id => [id, Math.max(0, weaponLevel - 1)]));
  const weaponTuning = tuned
    ? Object.fromEntries(
        armory.map(id => {
          const w = getArmoryWeapon(id);
          if (!w) return [id, {}];
          const lines = weaponStatLines(w, { level: weaponLevel, tuning: {} });
          return [id, Object.fromEntries(lines.filter(l => l.tunable).map(l => [l.key, MAX_TUNING_TIER]))];
        })
      )
    : {};

  const charms = fixUnderstudyOrder(shell.charms);
  const equippedEvolutions: Record<string, string> = {};
  const unlockedWeaponEvolutions: string[] = [];
  for (const wId of charms) {
    const evoId = shell.equippedEvolutions[wId];
    if (evoId && getWeaponEvolution(evoId)) {
      equippedEvolutions[wId] = evoId;
      unlockedWeaponEvolutions.push(evoId);
    }
  }

  const activeNodes = resolveAffordableSkillNodes(shell.fighter, shell.skillNodes, earnedStars);
  const base = createMaxedSave();

  return {
    ...base,
    selectedFighter: shell.fighter,
    armory,
    charms,
    stars,
    completedBounties: [],
    upgrades,
    coinsUnlocked: true,
    workshopUnlocked: defaults.world >= 2,
    legacyWeaponTiers,
    weaponTuning,
    skillNodes: { [shell.fighter]: activeNodes },
    unlockedWeaponEvolutions,
    equippedEvolutions,
  };
};

// ─── Log Inspection Helpers ──────────────────────────────────────────────────

/** Count Turn-0 (pre-Set-1), Set-1, and Set-2 cumulative evolution ignitions (including immediate synchronous burn cascades). */
const countEarlyEvolutionIgnitions = (
  state: RunState
): { set0Evos: number; set1Evos: number; set2Evos: number } => {
  const log = state.log;
  const setIndices: number[] = [];
  for (let i = 0; i < log.length; i++) {
    if (log[i].kind === 'set') {
      setIndices.push(i);
      if (setIndices.length >= 2) break;
    }
  }

  let set0Evos = 0;
  let set1Evos = 0;
  let set2Evos = 0;

  const countEvoStarts = (lines: RunState['log'][number]['lines']): number => {
    let n = 0;
    for (const l of lines) if (l.type === 'evolution_start') n += 1;
    return n;
  };

  const firstSetIdx = setIndices[0] ?? -1;
  if (firstSetIdx === -1) {
    for (const e of log) {
      const c = countEvoStarts(e.lines);
      set0Evos += c;
      set1Evos += c;
      set2Evos += c;
    }
    return { set0Evos, set1Evos, set2Evos };
  }

  for (let i = 0; i < firstSetIdx; i++) {
    const c = countEvoStarts(log[i].lines);
    set0Evos += c;
    set1Evos += c;
    set2Evos += c;
  }

  const firstSet = log[firstSetIdx];
  const firstSetCount = countEvoStarts(firstSet.lines);
  set1Evos += firstSetCount;
  set2Evos += firstSetCount;

  // Include immediate synchronous burn cascades resolved on the exact same timestamp as Set 1.
  let afterSet1Idx = firstSetIdx + 1;
  for (; afterSet1Idx < log.length; afterSet1Idx++) {
    const e = log[afterSet1Idx];
    if (e.kind === 'burn' && e.t === firstSet.t) {
      const c = countEvoStarts(e.lines);
      set1Evos += c;
      set2Evos += c;
    } else {
      break;
    }
  }

  const secondSetIdx = setIndices[1] ?? -1;
  if (secondSetIdx === -1) {
    for (let i = afterSet1Idx; i < log.length; i++) {
      set2Evos += countEvoStarts(log[i].lines);
    }
    return { set0Evos, set1Evos, set2Evos };
  }

  for (let i = afterSet1Idx; i <= secondSetIdx; i++) {
    set2Evos += countEvoStarts(log[i].lines);
  }

  const secondSet = log[secondSetIdx];
  for (let i = secondSetIdx + 1; i < log.length; i++) {
    const e = log[i];
    if (e.kind === 'burn' && e.t === secondSet.t) {
      set2Evos += countEvoStarts(e.lines);
    } else {
      break;
    }
  }

  return { set0Evos, set1Evos, set2Evos };
};

/** Determine whether a shell's result constitutes a blowout under RED_TEAM_GUARDRAILS. */
export const evaluateIsBlowout = (params: {
  winRate: number;
  avgSets: number;
  minSets: number;
  avgTimeLeftShare: number;
  avgElapsedShare: number;
  cauldronWager: CauldronWagerTier;
}): boolean => {
  if (params.winRate < RED_TEAM_GUARDRAILS.blowoutMinWinRate) return false;
  if (params.avgSets < RED_TEAM_GUARDRAILS.minStarfallAvgSets) return true;
  if (params.minSets < RED_TEAM_GUARDRAILS.minStarfallMinSets) return true;
  if (
    params.cauldronWager >= 2 &&
    params.avgElapsedShare > 0 &&
    params.avgElapsedShare < RED_TEAM_GUARDRAILS.maxStarfallBlowoutElapsedShare &&
    params.avgTimeLeftShare > RED_TEAM_GUARDRAILS.maxStarfallBlowoutTimeLeftShare &&
    params.avgSets < RED_TEAM_GUARDRAILS.blowoutClockSetsCeiling
  ) {
    return true;
  }
  return false;
};

// ─── Core Shell Simulator ────────────────────────────────────────────────────

/**
 * Simulate `runs` seeded fights of `shell` on `levelId` through the real `simulateRun`
 * reducer, applying Starfall Cauldron wager scaling (`getCauldronWager`) and realistic
 * progression for that level.
 */
export const runRedTeamShell = (
  shell: RedTeamShell,
  levelId: string,
  opts: RedTeamRunOptions = {}
): RedTeamShellResult => {
  const runs = Math.max(1, opts.runs ?? 8);
  const cauldronWager: CauldronWagerTier = opts.cauldronWager ?? 0;
  const bot = opts.bot ?? BOTS.average;
  const seedBase = opts.seedBase ?? 1000;
  const skipPicks = opts.skipPicks ?? true;

  const level = buildRedTeamLevel(levelId, {
    cauldronWager,
    attributes: opts.attributes,
    boardSize: opts.boardSize,
    shadingSurge: opts.shadingSurge,
  });
  const save = buildRedTeamSave(shell, level, opts);

  let wins = 0;
  let star3s = 0;
  let setsSum = 0;
  let minWinSets = Infinity;
  let minAllSets = Infinity;
  let elapsedSum = 0;
  let dmgSum = 0;
  let peakBaseSum = 0;
  let baseDmgTotal = 0;
  let setDmgTotal = 0;
  let set0EvoSum = 0;
  let maxSet0Evos = 0;
  let set1EvoSum = 0;
  let maxSet1Evos = 0;
  let set2EvoSum = 0;
  let maxSet2Evos = 0;
  let totalEvoSum = 0;
  let timeLeftShareSum = 0;

  for (let i = 0; i < runs; i++) {
    const res = simulateRun(level, save, bot, seedOf(i, seedBase), undefined, { skipPicks });
    const s = res.state;
    const won = s.status === 'won' && s.foeHp <= 0;
    if (won) {
      wins += 1;
      if (s.matches < minWinSets) minWinSets = s.matches;
    }
    if (res.stars >= 3) star3s += 1;
    if (s.matches < minAllSets) minAllSets = s.matches;

    setsSum += s.matches;
    elapsedSum += s.elapsedMs / 1000;
    dmgSum += s.totalDamage;
    peakBaseSum += s.fightMetrics?.maxBaseDamage ?? 0;
    totalEvoSum += s.evolutionsTriggered;

    const { set0Evos, set1Evos, set2Evos } = countEarlyEvolutionIgnitions(s);
    set0EvoSum += set0Evos;
    if (set0Evos > maxSet0Evos) maxSet0Evos = set0Evos;
    set1EvoSum += set1Evos;
    if (set1Evos > maxSet1Evos) maxSet1Evos = set1Evos;
    set2EvoSum += set2Evos;
    if (set2Evos > maxSet2Evos) maxSet2Evos = set2Evos;

    if (typeof level.rules.timer === 'number' && level.rules.timer > 0) {
      timeLeftShareSum += clamp((s.timeLeft ?? 0) / level.rules.timer, 0, 1);
    }

    for (const e of s.log) {
      if (e.kind === 'set' && e.set && e.setDamage > 0) {
        const preMult = Math.max(0, e.set.baseDamageBeforeMult ?? e.set.cards + e.set.flatBonus);
        const dimScale = Math.max(1, e.set.dimensionMultiplier ?? 1);
        baseDmgTotal += Math.min(e.setDamage, preMult * dimScale);
        setDmgTotal += e.setDamage;
      }
    }
  }

  const winRate = wins / runs;
  const star3Rate = star3s / runs;
  const avgSets = setsSum / runs;
  const minSets = wins > 0 ? minWinSets : minAllSets === Infinity ? 0 : minAllSets;
  const avgElapsedSec = elapsedSum / runs;
  const avgDamage = dmgSum / runs;
  const dpm = avgElapsedSec > 0 ? avgDamage / (avgElapsedSec / 60) : avgDamage;
  const avgPeakBaseDamage = peakBaseSum / runs;
  const meanBaseDamageShare = setDmgTotal > 0 ? baseDmgTotal / setDmgTotal : 1;
  const avgSet0Evos = set0EvoSum / runs;
  const avgSet1Evos = set1EvoSum / runs;
  const avgSet2Evos = set2EvoSum / runs;
  const avgTotalEvos = totalEvoSum / runs;
  const avgTimeLeftShare = timeLeftShareSum / runs;
  const avgElapsedShare =
    typeof level.rules.timer === 'number' && level.rules.timer > 0 ? avgElapsedSec / level.rules.timer : 0;

  const isBlowout = evaluateIsBlowout({
    winRate,
    avgSets,
    minSets,
    avgTimeLeftShare,
    avgElapsedShare,
    cauldronWager,
  });

  return {
    shellId: shell.id,
    shellName: shell.name,
    fighter: shell.fighter,
    levelId,
    cauldronWager,
    traits: level.rules.attributes.length,
    runs,
    winRate: roundN(winRate, 3),
    star3Rate: roundN(star3Rate, 3),
    avgSets: roundN(avgSets, 2),
    minSets,
    avgElapsedSec: roundN(avgElapsedSec, 2),
    avgDamage: roundN(avgDamage, 1),
    dpm: roundN(dpm, 1),
    avgPeakBaseDamage: roundN(avgPeakBaseDamage, 1),
    meanBaseDamageShare: roundN(meanBaseDamageShare, 3),
    avgSet0Evos: roundN(avgSet0Evos, 2),
    maxSet0Evos,
    avgSet1Evos: roundN(avgSet1Evos, 2),
    maxSet1Evos,
    avgSet2Evos: roundN(avgSet2Evos, 2),
    maxSet2Evos,
    avgTotalEvos: roundN(avgTotalEvos, 2),
    avgTimeLeftShare: roundN(avgTimeLeftShare, 3),
    avgElapsedShare: roundN(avgElapsedShare, 3),
    isBlowout,
  };
};

// ─── Greedy / Hill-Climbing Synergy Belt Searcher ────────────────────────────

const FIGHTER_SIGNATURE_SYNERGIES: Readonly<Record<CharacterName, readonly SynergyAttrId[]>> = {
  'Orange Tabby': ['vitality', 'destruction', 'echoes'],
  'Sly Fox': ['burn', 'echoes', 'streaks'],
  Panda: ['graces', 'destruction', 'burn'],
  'Emperor Penguin': ['prism', 'holo', 'field_size'],
  Corgi: ['field_size', 'holo', 'destruction'],
  Axolotl: ['hints', 'prism', 'holo'],
  'Cairn Turtle': ['sticky', 'marks', 'destruction'],
  'Ember Tiger': ['burn', 'destruction', 'echoes'],
  'Plump Pig': ['prism', 'shading', 'holo'],
  'Bandit Raccoon': ['graces', 'coins', 'destruction'],
  'Crafty Platypus': ['holo', 'marks', 'board_power'],
  'Chill Capybara': ['shape_bolt', 'shading', 'prism'],
  'Sleepy Sloth': ['streaks', 'time', 'parries'],
  'March Hare': ['time', 'echoes', 'parries'],
  Monkey: ['board_power', 'holo', 'marks', 'coins'],
};

/** Pick the evolution for `weaponId` whose synergy tags best align with `targetSynergies` (falling back to Slot A). */
const bestEvolutionForSynergy = (
  weaponId: string,
  targetSynergies: readonly SynergyAttrId[]
): string | undefined => {
  const evos = evolutionsForWeapon(weaponId);
  if (evos.length === 0) return undefined;
  const targetSet = new Set(targetSynergies);
  let best = evos[0];
  let bestScore = -1;
  for (const evo of evos) {
    const overlap = evo.synergyTags.filter(t => targetSet.has(t)).length;
    // Slight tie-break toward earlier slot index (core engine) for consistency
    const score = overlap * 10 - evo.slotIndex;
    if (score > bestScore) {
      bestScore = score;
      best = evo;
    }
  }
  return best.id;
};

/** Composite objective that rewards high DPM, reliable KOs, and minimal Sets-to-Kill. */
const runawayObjectiveScore = (m: RedTeamShellResult): number => {
  const koBonus = m.winRate >= 0.5 ? 2000 * m.winRate : 600 * m.winRate;
  const fastKillBonus = m.winRate > 0 ? 1500 / Math.max(1, m.avgSets) : 0;
  const earlyEvoBonus = m.avgSet1Evos * 120;
  return roundN(m.dpm + koBonus + fastKillBonus + earlyEvoBonus, 2);
};

/**
 * Deterministic greedy / hill-climbing synergy belt searcher (~15–25 candidate evaluations).
 *
 * Starts from a Synergy-overlapping belt aligned with `fighter`'s signature Synergy Graph
 * attributes + planned skill tree for `levelId`, then tries 1-weapon swaps drawn from the
 * highest-overlap candidate pool to maximize DPM and minimize Sets-to-Kill.
 */
export const searchRunawayBelt = (
  fighter: CharacterName,
  levelId: string,
  opts: SearchRunawayOptions = {}
): SearchRunawayResult => {
  const cauldronWager: CauldronWagerTier = opts.cauldronWager ?? 2;
  const runsPerCandidate = Math.max(1, opts.runsPerCandidate ?? 3);
  const finalRuns = Math.max(runsPerCandidate, opts.finalRuns ?? 6);
  const maxEvaluations = Math.max(5, opts.maxEvaluations ?? 20);
  const seed = opts.seed ?? 42;
  const rng = createRng(seed ^ (fighter.length * 2654435761));

  const level = buildRedTeamLevel(levelId, {
    cauldronWager,
    attributes: opts.attributes,
    boardSize: opts.boardSize,
    shadingSurge: opts.shadingSurge,
  });
  const defaults = progressionDefaultsFor(level);
  const beltSize = clamp(opts.beltSize ?? Math.min(4, defaults.beltSlots), 2, 6);
  const pool = [...(opts.candidateWeapons ?? ALL_ARMORY_WEAPON_IDS)];
  const focus = FIGHTER_SIGNATURE_SYNERGIES[fighter];

  // Plan a fighter skill tree affordable at this level (respecting exclusive conflicts & sealed gates).
  const priorStars = Math.max(levelsBefore(level).length * 3, defaults.world >= 2 ? 54 : 18);
  const curated = ARCHETYPE_SHELLS.find(s => s.fighter === fighter);
  const skillNodes = curated
    ? resolveAffordableSkillNodes(fighter, curated.skillNodes, priorStars)
    : resolveAffordableSkillNodes(fighter, buyTree(fighter, Math.min(priorStars, ACTIVE_TREE_CAP), 'plan', rng), priorStars);

  // Build an initial Synergy-overlapping seed belt anchored on the fighter's theme.
  const weaponAffinity = (id: string): number => {
    const attrs = weaponSynergyAttrs(id);
    const focusHits = attrs.filter(a => focus.includes(a)).length;
    const roleBonus = weaponRole(id) === 'damage' ? 1.5 : 0;
    return focusHits * 3 + roleBonus;
  };

  const buildSeedBelt = (): string[] => {
    const ranked = [...pool]
      .filter(id => !PARTNER_SET.has(id))
      .sort((a, b) => weaponAffinity(b) - weaponAffinity(a) || a.localeCompare(b));
    const belt: string[] = [];
    if (ranked.length > 0) belt.push(ranked[0]);
    while (belt.length < beltSize) {
      const remaining = pool.filter(id => !belt.includes(id));
      if (remaining.length === 0) break;
      let bestId = remaining[0];
      let bestScore = -Infinity;
      for (const id of remaining) {
        const overlap = beltSynergyOverlap(id, belt).length;
        const score = overlap * 4 + weaponAffinity(id) + rng.next() * 0.5;
        if (score > bestScore) {
          bestScore = score;
          bestId = id;
        }
      }
      belt.push(bestId);
    }
    return fixUnderstudyOrder(belt);
  };

  const makeShell = (belt: readonly string[], labelSuffix: string): RedTeamShell => {
    const ordered = fixUnderstudyOrder(belt);
    const beltAttrs = [...new Set([...focus, ...ordered.flatMap(w => weaponSynergyAttrs(w))])];
    const equippedEvolutions: Record<string, string> = {};
    for (const w of ordered) {
      const evo = bestEvolutionForSynergy(w, beltAttrs);
      if (evo) equippedEvolutions[w] = evo;
    }
    return {
      id: `search-${fighter.toLowerCase().replace(/\s+/g, '-')}-${levelId}-${labelSuffix}`,
      name: `${fighter} Discovered (${levelId})`,
      fighter,
      archetype: `Discovered ${focus.join('/')}`,
      charms: ordered,
      equippedEvolutions,
      skillNodes,
      synergyFocus: focus,
    };
  };

  const runOpts = (runs: number): RedTeamRunOptions => ({
    runs,
    cauldronWager,
    bot: opts.bot,
    attributes: opts.attributes,
    boardSize: opts.boardSize,
    shadingSurge: opts.shadingSurge,
    weaponLevel: opts.weaponLevel,
    tuned: opts.tuned,
    evolutionLabTier: opts.evolutionLabTier,
    skipPicks: true,
    seedBase: 2000 + seed * 31,
  });

  let bestBelt = buildSeedBelt();
  let bestShell = makeShell(bestBelt, 'seed');
  const initialMetrics = runRedTeamShell(bestShell, levelId, runOpts(runsPerCandidate));
  let bestMetrics = initialMetrics;
  let bestScore = runawayObjectiveScore(bestMetrics);
  let evaluations = 1;
  let improvements = 0;

  // Build prioritized swap candidate list: highest synergy overlap + signature affinity + small deterministic shuffle.
  const triedKeys = new Set<string>([bestBelt.join('|')]);

  while (evaluations < maxEvaluations) {
    // Score candidate replacements for each slot and pick top untested 1-weapon swaps.
    const candidates: { belt: string[]; priority: number }[] = [];
    for (let slot = 0; slot < bestBelt.length; slot++) {
      const others = bestBelt.filter((_, idx) => idx !== slot);
      for (const w of pool) {
        if (bestBelt.includes(w)) continue;
        const nextBelt = fixUnderstudyOrder([...bestBelt.slice(0, slot), w, ...bestBelt.slice(slot + 1)]);
        const key = nextBelt.join('|');
        if (triedKeys.has(key)) continue;
        const overlap = beltSynergyOverlap(w, others).length;
        const priority = overlap * 5 + weaponAffinity(w) + rng.next() * 2.5;
        candidates.push({ belt: nextBelt, priority });
      }
    }
    if (candidates.length === 0) break;
    candidates.sort((a, b) => b.priority - a.priority);

    // Evaluate top batch of distinct 1-weapon swaps until we find an improvement or exhaust budget.
    let improvedThisPass = false;
    const batchLimit = Math.min(candidates.length, Math.min(6, maxEvaluations - evaluations));
    for (let i = 0; i < batchLimit && evaluations < maxEvaluations; i++) {
      const candBelt = candidates[i].belt;
      const key = candBelt.join('|');
      if (triedKeys.has(key)) continue;
      triedKeys.add(key);

      const candShell = makeShell(candBelt, `e${evaluations}`);
      const candMetrics = runRedTeamShell(candShell, levelId, runOpts(runsPerCandidate));
      evaluations += 1;

      const candScore = runawayObjectiveScore(candMetrics);
      if (candScore > bestScore) {
        bestBelt = candBelt;
        bestShell = candShell;
        bestMetrics = candMetrics;
        bestScore = candScore;
        improvements += 1;
        improvedThisPass = true;
        break;
      }
    }

    if (!improvedThisPass && evaluations >= maxEvaluations) break;
    // If the top batch didn't improve, keep probing next highest-priority swaps until budget finishes.
  }

  // Re-evaluate final winning shell with `finalRuns` for stable summary metrics.
  const finalShell = makeShell(bestBelt, 'best');
  const finalMetrics =
    finalRuns === runsPerCandidate
      ? { ...bestMetrics, shellId: finalShell.id, shellName: finalShell.name }
      : runRedTeamShell(finalShell, levelId, runOpts(finalRuns));

  return {
    fighter,
    levelId,
    cauldronWager,
    shell: finalShell,
    metrics: finalMetrics,
    initialMetrics,
    evaluations,
    improvements,
    objectiveScore: runawayObjectiveScore(finalMetrics),
  };
};

// ─── Guardrail Evaluation & Audit Runner ─────────────────────────────────────

/** Check a single `RedTeamShellResult` against `RED_TEAM_GUARDRAILS`. */
export const checkRedTeamGuardrails = (r: RedTeamShellResult): RedTeamViolation[] => {
  const violations: RedTeamViolation[] = [];

  if (r.maxSet0Evos > RED_TEAM_GUARDRAILS.maxSet0Evos) {
    violations.push({
      rule: 'set0_evo_spike',
      severity: 'error',
      shellId: r.shellId,
      fighter: r.fighter,
      levelId: r.levelId,
      cauldronWager: r.cauldronWager,
      actual: r.maxSet0Evos,
      threshold: RED_TEAM_GUARDRAILS.maxSet0Evos,
      message: `${r.shellId} on ${r.levelId} (+${r.cauldronWager}) ignited ${r.maxSet0Evos} evo(s) at Turn 0 before Set 1 (max ${RED_TEAM_GUARDRAILS.maxSet0Evos})`,
    });
  }

  if (
    r.maxSet1Evos > RED_TEAM_GUARDRAILS.maxSet1Evos ||
    r.avgSet1Evos > RED_TEAM_GUARDRAILS.maxAvgSet1Evos
  ) {
    const spikeByMax = r.maxSet1Evos > RED_TEAM_GUARDRAILS.maxSet1Evos;
    violations.push({
      rule: 'set1_evo_spike',
      severity: 'error',
      shellId: r.shellId,
      fighter: r.fighter,
      levelId: r.levelId,
      cauldronWager: r.cauldronWager,
      actual: spikeByMax ? r.maxSet1Evos : r.avgSet1Evos,
      threshold: spikeByMax ? RED_TEAM_GUARDRAILS.maxSet1Evos : RED_TEAM_GUARDRAILS.maxAvgSet1Evos,
      message: `${r.shellId} on ${r.levelId} (+${r.cauldronWager}) spiked Set-1 evos: max=${r.maxSet1Evos} (cap ${RED_TEAM_GUARDRAILS.maxSet1Evos}), avg=${r.avgSet1Evos} (cap ${RED_TEAM_GUARDRAILS.maxAvgSet1Evos})`,
    });
  }

  const set2Cap = r.traits <= 3 ? RED_TEAM_GUARDRAILS.maxCampaignSet2Evos : RED_TEAM_GUARDRAILS.maxSet2Evos;
  if (r.maxSet2Evos > set2Cap || r.avgSet2Evos > RED_TEAM_GUARDRAILS.maxAvgSet2Evos) {
    const spikeByMax = r.maxSet2Evos > set2Cap;
    violations.push({
      rule: 'set2_evo_spike',
      severity: 'error',
      shellId: r.shellId,
      fighter: r.fighter,
      levelId: r.levelId,
      cauldronWager: r.cauldronWager,
      actual: spikeByMax ? r.maxSet2Evos : r.avgSet2Evos,
      threshold: spikeByMax ? set2Cap : RED_TEAM_GUARDRAILS.maxAvgSet2Evos,
      message: `${r.shellId} on ${r.levelId} (+${r.cauldronWager}) spiked Set-2 evos: max=${r.maxSet2Evos} (cap ${set2Cap}), avg=${r.avgSet2Evos} (cap ${RED_TEAM_GUARDRAILS.maxAvgSet2Evos})`,
    });
  }

  if (r.cauldronWager >= 2 && r.winRate >= RED_TEAM_GUARDRAILS.blowoutMinWinRate) {
    if (r.avgSets < RED_TEAM_GUARDRAILS.minStarfallAvgSets) {
      violations.push({
        rule: 'starfall_blowout_avg_sets',
        severity: 'error',
        shellId: r.shellId,
        fighter: r.fighter,
        levelId: r.levelId,
        cauldronWager: r.cauldronWager,
        actual: r.avgSets,
        threshold: RED_TEAM_GUARDRAILS.minStarfallAvgSets,
        message: `${r.shellId} on ${r.levelId} (Starfall +2) blew out the fight in avg ${r.avgSets} Sets (floor ${RED_TEAM_GUARDRAILS.minStarfallAvgSets})`,
      });
    }

    if (r.minSets < RED_TEAM_GUARDRAILS.minStarfallMinSets) {
      violations.push({
        rule: 'starfall_blowout_min_sets',
        severity: 'error',
        shellId: r.shellId,
        fighter: r.fighter,
        levelId: r.levelId,
        cauldronWager: r.cauldronWager,
        actual: r.minSets,
        threshold: RED_TEAM_GUARDRAILS.minStarfallMinSets,
        message: `${r.shellId} on ${r.levelId} (Starfall +2) deleted the foe in ${r.minSets} Sets (floor ${RED_TEAM_GUARDRAILS.minStarfallMinSets})`,
      });
    }

    if (
      r.avgElapsedShare > 0 &&
      r.avgElapsedShare < RED_TEAM_GUARDRAILS.maxStarfallBlowoutElapsedShare &&
      r.avgTimeLeftShare > RED_TEAM_GUARDRAILS.maxStarfallBlowoutTimeLeftShare &&
      r.avgSets < RED_TEAM_GUARDRAILS.blowoutClockSetsCeiling
    ) {
      violations.push({
        rule: 'starfall_blowout_clock',
        severity: 'error',
        shellId: r.shellId,
        fighter: r.fighter,
        levelId: r.levelId,
        cauldronWager: r.cauldronWager,
        actual: r.avgTimeLeftShare,
        threshold: RED_TEAM_GUARDRAILS.maxStarfallBlowoutTimeLeftShare,
        message: `${r.shellId} on ${r.levelId} (Starfall +2) finished in ${(r.avgElapsedShare * 100).toFixed(0)}% of base clock (${(r.avgTimeLeftShare * 100).toFixed(0)}% clock left) in ${r.avgSets} Sets`,
      });
    }
  }

  if (r.meanBaseDamageShare < RED_TEAM_GUARDRAILS.minMeanBaseDamageShare) {
    violations.push({
      rule: 'base_damage_share',
      severity: 'warn',
      shellId: r.shellId,
      fighter: r.fighter,
      levelId: r.levelId,
      cauldronWager: r.cauldronWager,
      actual: r.meanBaseDamageShare,
      threshold: RED_TEAM_GUARDRAILS.minMeanBaseDamageShare,
      message: `${r.shellId} on ${r.levelId} (+${r.cauldronWager}) base damage share dropped to ${(r.meanBaseDamageShare * 100).toFixed(1)}% (floor ${(RED_TEAM_GUARDRAILS.minMeanBaseDamageShare * 100).toFixed(0)}%)`,
    });
  }

  return violations;
};

/** Render a compact, human-readable ASCII summary table of Red-Team audit results. */
export const formatRedTeamSummaryTable = (entries: readonly RedTeamAuditEntry[]): string => {
  const header = [
    'Shell'.padEnd(23),
    'Lvl'.padEnd(10),
    'Wgr',
    'Win%'.padStart(5),
    '3★%'.padStart(5),
    'Sets(min)'.padStart(10),
    'Sec'.padStart(6),
    'S0/S1/S2'.padStart(9),
    'Evos'.padStart(5),
    'Base%'.padStart(6),
    'Clk%'.padStart(5),
    'Status',
  ].join(' | ');
  const sep = '-'.repeat(header.length);
  const rows = entries.map(({ result: r, violations, label }) => {
    const errors = violations.filter(v => v.severity === 'error');
    const warns = violations.filter(v => v.severity === 'warn');
    const status =
      errors.length > 0
        ? `FAIL(${errors.map(e => e.rule).join(',')})`
        : warns.length > 0
          ? `WARN(${warns.map(w => w.rule).join(',')})`
          : 'OK';
    return [
      r.shellId.padEnd(23),
      label.padEnd(10),
      `+${r.cauldronWager}`.padStart(3),
      `${Math.round(r.winRate * 100)}%`.padStart(5),
      `${Math.round(r.star3Rate * 100)}%`.padStart(5),
      `${r.avgSets.toFixed(1)}(${r.minSets})`.padStart(10),
      r.avgElapsedSec.toFixed(1).padStart(6),
      `${r.maxSet0Evos}/${r.maxSet1Evos}/${r.maxSet2Evos}`.padStart(9),
      r.avgTotalEvos.toFixed(1).padStart(5),
      `${Math.round(r.meanBaseDamageShare * 100)}%`.padStart(6),
      `${Math.round(r.avgTimeLeftShare * 100)}%`.padStart(5),
      status,
    ].join(' | ');
  });
  return [header, sep, ...rows].join('\n');
};

/**
 * Build the full Campaign Boss & Trial Starfall +2 blowout sweep matrix covering all
 * World 2–5 Bosses (`2-10`, `3-10`, `4-11`, `5-5`), World 2–3 Fighter Trials
 * (`2-5C`, `2-8B`, `2-9P`, `3-5P`), and optionally a 5-trait endgame stress case (`4-11(5T)`).
 */
export const buildCampaignBossTrialSweepCases = (opts: {
  shells?: readonly RedTeamShell[];
  cauldronWager?: CauldronWagerTier;
  includeFiveTrait?: boolean;
} = {}): RedTeamAuditCase[] => {
  const shells = opts.shells ?? ARCHETYPE_SHELLS;
  const cauldronWager: CauldronWagerTier = opts.cauldronWager ?? 2;
  const baseCases: RedTeamAuditCase[] = shells.flatMap(shell =>
    CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS.map(levelId => ({
      shellId: shell.id,
      levelId,
      cauldronWager,
    }))
  );
  if (!opts.includeFiveTrait) return baseCases;
  return [
    ...baseCases,
    ...shells.map(shell => ({
      shellId: shell.id,
      levelId: '4-11',
      cauldronWager,
      attributes: FIVE_TRAIT_ATTRIBUTES,
      boardSize: 18,
      shadingSurge: false,
      label: '4-11(5T)',
    })),
  ];
};

/**
 * Audit curated archetype shells across target levels and Starfall wagers, returning
 * structured violations and a formatted summary table.
 */
export const auditRedTeam = (opts: RedTeamAuditOptions = {}): RedTeamAuditReport => {
  const shells = opts.shells ?? ARCHETYPE_SHELLS;
  const shellMap = new Map(shells.map(s => [s.id, s]));
  const runs = opts.runs ?? 6;
  const defaultWager: CauldronWagerTier = opts.cauldronWager ?? 2;
  const defaultLevels = opts.levels ?? CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS;

  const cases: RedTeamAuditCase[] =
    opts.cases !== undefined
      ? [...opts.cases]
      : shells.flatMap(s =>
          defaultLevels.map(levelId => ({
            shellId: s.id,
            levelId,
            cauldronWager: defaultWager,
            attributes: opts.attributes,
            boardSize: opts.boardSize,
          }))
        );

  const entries: RedTeamAuditEntry[] = [];
  const allViolations: RedTeamViolation[] = [];

  for (const c of cases) {
    const shell = shellMap.get(c.shellId) ?? getRedTeamShell(c.shellId);
    if (!shell) throw new Error(`Unknown Red-Team shell: ${c.shellId}`);
    const result = runRedTeamShell(shell, c.levelId, {
      runs,
      cauldronWager: c.cauldronWager ?? defaultWager,
      bot: opts.bot,
      attributes: c.attributes,
      boardSize: c.boardSize,
      shadingSurge: c.shadingSurge,
    });
    const violations = checkRedTeamGuardrails(result);
    const label = c.label ?? (c.attributes ? `${c.levelId}(${c.attributes.length}T)` : c.levelId);
    entries.push({ shell, result, violations, label });
    allViolations.push(...violations);
  }

  const passed = allViolations.every(v => v.severity !== 'error');
  const summaryTable = formatRedTeamSummaryTable(entries);

  return {
    entries,
    violations: allViolations,
    passed,
    summaryTable,
  };
};

/** Helper to verify structural validity of a `RedTeamShell` (useful in tests & tooling). */
export const validateRedTeamShell = (shell: RedTeamShell): string[] => {
  const errors: string[] = [];
  if (!FIGHTERS.some(f => f.name === shell.fighter)) {
    errors.push(`${shell.id}: unknown fighter "${shell.fighter}"`);
    return errors;
  }
  const tree = skillTreeOf(shell.fighter);
  const treeById = new Map(tree.map(n => [n.id, n]));

  if (shell.charms.length === 0) errors.push(`${shell.id}: charms is empty`);
  if (new Set(shell.charms).size !== shell.charms.length) {
    errors.push(`${shell.id}: duplicate charms in belt`);
  }
  if (shell.charms[0] === 'understudy') {
    errors.push(`${shell.id}: understudy cannot be in slot 0`);
  }
  for (const wId of shell.charms) {
    if (!ALL_ARMORY_WEAPON_IDS.includes(wId)) {
      errors.push(`${shell.id}: unknown weapon "${wId}"`);
    }
    const evoId = shell.equippedEvolutions[wId];
    if (!evoId) {
      errors.push(`${shell.id}: missing equipped evolution for "${wId}"`);
    } else {
      const def = getWeaponEvolution(evoId);
      if (!def || def.weaponId !== wId) {
        errors.push(`${shell.id}: invalid evolution "${evoId}" for weapon "${wId}"`);
      }
    }
  }
  for (const [wId, evoId] of Object.entries(shell.equippedEvolutions)) {
    if (!shell.charms.includes(wId)) {
      errors.push(`${shell.id}: equippedEvolutions references non-held weapon "${wId}" (${evoId})`);
    }
  }

  const owned = new Set<string>();
  for (const nodeId of shell.skillNodes) {
    const node = getSkillNode(nodeId);
    if (!node || !treeById.has(node.id)) {
      errors.push(`${shell.id}: unknown or wrong-fighter skill node "${nodeId}"`);
      continue;
    }
    if (owned.has(node.id)) {
      errors.push(`${shell.id}: duplicate skill node "${node.id}"`);
      continue;
    }
    const conflict = exclusiveConflictFor([...owned], node.id);
    if (conflict) {
      errors.push(`${shell.id}: exclusive conflict between "${node.id}" and "${conflict.id}"`);
    }
    owned.add(node.id);
  }

  // Verify every listed skill node is reachable from the fighter's roots via the shell's own nodes.
  const reachable = new Set<string>();
  const queue: string[] = [];
  for (const id of owned) {
    const n = treeById.get(id)!;
    if (n.roots.length > 0) {
      reachable.add(id);
      queue.push(id);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const n = treeById.get(cur)!;
    for (const next of n.links) {
      if (owned.has(next) && !reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }
  for (const id of owned) {
    if (!reachable.has(id)) {
      errors.push(`${shell.id}: skill node "${id}" is disconnected from passive roots`);
    }
  }

  // Verify realistic slot count sanity & belt has actual Synergy Graph overlap (across base profiles + equipped evolutions).
  const maxSlots = charmSlotsOf({ stars: { '1-10': 3, '2-10': 3 }, upgrades: { charm_belt: 1 } });
  if (shell.charms.length > maxSlots) {
    errors.push(`${shell.id}: ${shell.charms.length} charms exceeds max belt slots (${maxSlots})`);
  }
  const attrsWithEvo = (wId: string): Set<SynergyAttrId> => {
    const out = new Set<SynergyAttrId>(weaponSynergyAttrs(wId));
    const evoId = shell.equippedEvolutions[wId];
    const evoDef = evoId ? getWeaponEvolution(evoId) : undefined;
    if (evoDef) {
      for (const a of evoDef.enables ?? []) out.add(a);
      for (const a of evoDef.payoffs ?? []) out.add(a);
      for (const a of evoDef.anti ?? []) out.add(a);
      for (const a of evoDef.synergyTags ?? []) out.add(a);
    }
    return out;
  };
  const hasBeltOverlap =
    shell.charms.length >= 2 &&
    shell.charms.some((w, i) => {
      const a = attrsWithEvo(w);
      return shell.charms.some((other, j) => j !== i && [...attrsWithEvo(other)].some(attr => a.has(attr)));
    });
  if (shell.charms.length >= 2 && !hasBeltOverlap) {
    errors.push(`${shell.id}: belt has zero Synergy Graph overlap across charms`);
  }

  return errors;
};
