/**
 * Shared Property-Based Testing (PBT) harness for NShapes.
 *
 * Provides:
 *  1. Canonical full registries (all 60 Armory weapons, all 180 weapon evolutions,
 *     all 14 fighters, all core passives, all 42 scaling passives, all skill trees,
 *     and representative timed / untimed / sandbox levels).
 *  2. Deterministic `fast-check` arbitraries for seeds, weapon loadouts, evolutions,
 *     fighters, scaling passives, skill nodes, Workshop tiers, levels, and action scripts.
 *  3. Lean headless fight drivers (`startPbtFight`, `playValidMatch`, `playFightSequence`)
 *     wrapping `createRun` / `runReducer` / `allSets` with exact engine action semantics.
 *  4. Universal structural invariant assertions (`assertCoreRunInvariants`).
 */
import * as fc from 'fast-check';
import type { AttributeName, Card, CharacterName, Weapon } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import type {
  AdventureSave,
  FeatureFlag,
  LevelDef,
  LevelRules,
  ParryRequirement,
  PassiveDef,
  PassiveId,
  RunAction,
  RunReliefOptions,
  RunState,
  ScalingPassiveDef,
  ScalingPassiveId,
  SkillNode,
  WeaponBuild,
  WeaponBuilds,
  WeaponEvolutionDef,
} from '@/adventure/types';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import {
  EVOLUTION_COUNT,
  EVOLUTION_WEAPON_COUNT,
  WEAPON_EVOLUTIONS,
  WEAPON_EVOLUTION_MAP,
  evolutionsForWeapon,
  getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { FIGHTERS, getFighter } from '@/adventure/data/fighters';
import {
  ALL_SCALING_PASSIVES,
  PASSIVES,
  SCALING_PASSIVES,
  getPassive,
  getScalingPassive,
  scalingPassivesForFighter,
} from '@/adventure/data/passives';
import {
  SKILL_NODES,
  exclusiveConflictFor,
  getSkillNode,
  isGlassCannonNode,
  skillTreeOf,
} from '@/adventure/data/skillTrees';
import { LEVELS, PRACTICE_LEVELS, getLevel } from '@/adventure/data/levels';
import { WEAPON_GROWTH } from '@/adventure/data/weaponGrowth';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergy';
import { createNewSave } from '@/adventure/progress';
import {
  baseCardReward,
  computeStars,
  createRun,
  runReducer,
  type RunOverrides,
} from '@/adventure/engine/run';
import {
  allSets,
  canMatchLockedCurse,
  canSelectCard,
  hasAnySet,
  isCardSelectable,
  isSelectable,
} from '@/adventure/engine/sets';
import { setMatchesCounter } from '@/adventure/engine/parry';
import { createRng, type Rng } from '@/adventure/engine/rng';

// ─── 1. Canonical Full Registries ───────────────────────────────────────────

export {
  ALL_ARMORY_WEAPON_IDS,
  armoryBaseWeapon,
  getArmoryWeapon,
  EVOLUTION_COUNT,
  EVOLUTION_WEAPON_COUNT,
  WEAPON_EVOLUTIONS,
  WEAPON_EVOLUTION_MAP,
  evolutionsForWeapon,
  getWeaponEvolution,
  FIGHTERS,
  getFighter,
  PASSIVES,
  getPassive,
  SCALING_PASSIVES,
  ALL_SCALING_PASSIVES,
  getScalingPassive,
  scalingPassivesForFighter,
  SKILL_NODES,
  skillTreeOf,
  getSkillNode,
  exclusiveConflictFor,
  isGlassCannonNode,
  LEVELS,
  PRACTICE_LEVELS,
  getLevel,
  WEAPON_GROWTH,
  SYNERGY_ATTR_IDS,
  // Core engine re-exports for convenience
  createRun,
  runReducer,
  baseCardReward,
  computeStars,
  allSets,
  hasAnySet,
  isSelectable,
  isCardSelectable,
  canSelectCard,
  canMatchLockedCurse,
  setMatchesCounter,
  createRng,
};
export type { Rng, RunOverrides, WeaponBuild, WeaponBuilds, PassiveDef, ScalingPassiveDef };

/** All 60 Armory weapon base definitions (level 1, untuned). */
export const ALL_ARMORY_WEAPONS: readonly Weapon[] = ALL_ARMORY_WEAPON_IDS.map(id => {
  const w = armoryBaseWeapon(id);
  if (!w) throw new Error(`Missing Armory base weapon definition for "${id}"`);
  return w;
});

/** All 180 weapon evolution IDs (`<weaponId>:<slug>`). */
export const ALL_EVOLUTION_IDS: readonly string[] = WEAPON_EVOLUTIONS.map(e => e.id);

/** Per-weapon lookup map of all 3 authored evolutions (`weaponId -> WeaponEvolutionDef[]`). */
export const EVOLUTIONS_BY_WEAPON: Readonly<Record<string, readonly WeaponEvolutionDef[]>> = Object.fromEntries(
  ALL_ARMORY_WEAPON_IDS.map(id => [id, evolutionsForWeapon(id)])
);

/** All canonical playable fighter names (14 fighters). */
export const ALL_FIGHTER_NAMES: readonly CharacterName[] = FIGHTERS.map(f => f.name);

/** All canonical core fighter passive IDs. */
export const ALL_PASSIVE_IDS: readonly PassiveId[] = Object.keys(PASSIVES) as PassiveId[];

/** All 42 late-game scaling passive IDs across all fighters. */
export const ALL_SCALING_PASSIVE_IDS: readonly ScalingPassiveId[] = ALL_SCALING_PASSIVES.map(p => p.id);

/** Canonical skill tree map keyed by every fighter (`CharacterName -> readonly SkillNode[]`). */
export const SKILL_TREES: Readonly<Record<CharacterName, readonly SkillNode[]>> = ALL_FIGHTER_NAMES.reduce(
  (acc, name) => {
    acc[name] = skillTreeOf(name);
    return acc;
  },
  {} as Record<CharacterName, readonly SkillNode[]>
);

/** Every skill node ID across all fighters. */
export const ALL_SKILL_NODE_IDS: readonly string[] = SKILL_NODES.map(n => n.id);

/** Every campaign + practice level (`LEVELS` + `PRACTICE_LEVELS`). */
export const ALL_LEVELS: readonly LevelDef[] = [...LEVELS, ...PRACTICE_LEVELS];

/** Sandbox practice level ID (`The Back Field` — immortal dummy, untimed). */
export const SANDBOX_LEVEL_ID = '1-4D' as const;

/** All timed level IDs across the campaign. */
export const ALL_TIMED_LEVEL_IDS: readonly string[] = ALL_LEVELS
  .filter(l => typeof l.rules.timer === 'number' && l.rules.timer > 0)
  .map(l => l.id);

/** All untimed (move-limited + sandbox) level IDs across campaign + practice. */
export const ALL_UNTIMED_LEVEL_IDS: readonly string[] = ALL_LEVELS
  .filter(l => !l.rules.timer)
  .map(l => l.id);

/**
 * Curated representative timed levels covering standard timed, snares, boss/parry,
 * Shading Surge, multi-wave, high-HP late boss, and 5-5 finale.
 */
export const REPRESENTATIVE_TIMED_LEVEL_IDS: readonly string[] = [
  '2-1',  // Standard timed 3-trait + timing parry
  '2-3',  // Timed + snares hazard
  '2-10', // Timed W2 boss + shape counter-parry
  '3-1',  // Timed + Shading Surge + color counter-parry
  '3-3',  // Timed + Shading Surge + 3 waves
  '4-11', // Timed 18-card boss + high HP + all_different parry
  '5-5',  // Timed 3-wave finale + Shading Surge + all_different parry
] as const;

/**
 * Curated representative untimed levels covering sandbox (1-4D), 3-trait move-limited,
 * parry, time-bomb hazards, W1 boss, and Peaks move-limited elite.
 */
export const REPRESENTATIVE_UNTIMED_LEVEL_IDS: readonly string[] = [
  SANDBOX_LEVEL_ID, // Immortal sandbox dummy (untimed; resolved to 3-trait / 12 cards by default)
  '1-5',            // 3-trait, 12-card, move-limited
  '1-6',            // 3-trait, 12-card, move-limited + parry
  '1-9',            // 3-trait, 12-card, move-limited + time bombs
  '1-10',           // 3-trait, 15-card, move-limited W1 boss + 5 hearts
  '4-2E',           // 3-trait, 15-card, move-limited Peaks elite + exact_diff parry
] as const;

/** Combined representative pool of both untimed/sandbox and timed levels. */
export const REPRESENTATIVE_LEVEL_IDS: readonly string[] = [
  ...REPRESENTATIVE_UNTIMED_LEVEL_IDS,
  ...REPRESENTATIVE_TIMED_LEVEL_IDS,
];

/** Full Adventure feature set enabled by default in headless PBT fights. */
export const ALL_FEATURES: readonly FeatureFlag[] = [
  'hearts',
  'gear',
  'power',
  'rainbow',
  'purity',
  'coins',
  'hints',
  'graces',
  'evolutions',
];

// ─── 2. Deterministic fast-check Arbitraries & Runner Defaults ──────────────

/**
 * Build deterministic `fc.assert` parameters that stay snappy in `npm run test:fast`
 * while honoring `PBT_NUM_RUNS` and `PBT_SEED` env overrides for deeper standalone sweeps.
 */
export const pbtParams = <T = unknown>(overrides: fc.Parameters<T> = {}): fc.Parameters<T> => {
  const envRuns = process.env.PBT_NUM_RUNS ? Number(process.env.PBT_NUM_RUNS) : NaN;
  const envSeed = process.env.PBT_SEED ? Number(process.env.PBT_SEED) : NaN;
  const defaultNumRuns = Number.isFinite(envRuns) && envRuns > 0 ? Math.floor(envRuns) : 25;
  const defaultSeed = Number.isFinite(envSeed) ? Math.floor(envSeed) : 20260417;
  return {
    seed: defaultSeed,
    numRuns: defaultNumRuns,
    ...overrides,
    ...(Number.isFinite(envRuns) && envRuns > 0 && overrides.numRuns !== undefined
      ? { numRuns: Math.max(1, Math.round(envRuns)) }
      : {}),
  };
};

/** Weapon loadout item generated by `arbWeaponLoadout`. */
export interface WeaponLoadoutItem {
  id: string;
  level: number;
  tuning?: Readonly<Record<string, number>>;
}

/** Deterministic positive 32-bit PRNG seed arbitrary. */
export const arbSeed: fc.Arbitrary<number> = fc.integer({ min: 1, max: 0x7fffffff });

/** Any of the 60 canonical Armory weapon IDs. */
export const arbWeaponId: fc.Arbitrary<string> = fc.constantFrom(
  ...(ALL_ARMORY_WEAPON_IDS as [string, ...string[]])
);

/** Valid Adventure weapon level (`1..5`). */
export const arbWeaponLevel: fc.Arbitrary<number> = fc.integer({ min: 1, max: 5 });

/**
 * Unique weapon loadout of length `[min, max]` where each item has a unique Armory
 * weapon ID and a level in `1..5`.
 */
export const arbWeaponLoadout = (min = 1, max = 6): fc.Arbitrary<WeaponLoadoutItem[]> => {
  const clampedMin = Math.max(0, Math.min(min, ALL_ARMORY_WEAPON_IDS.length));
  const clampedMax = Math.max(clampedMin, Math.min(max, ALL_ARMORY_WEAPON_IDS.length));
  return fc
    .uniqueArray(arbWeaponId, { minLength: clampedMin, maxLength: clampedMax })
    .chain(ids => {
      if (ids.length === 0) return fc.constant<WeaponLoadoutItem[]>([]);
      return fc.tuple(
        ...ids.map(id => arbWeaponLevel.map(level => ({ id, level })))
      ) as fc.Arbitrary<WeaponLoadoutItem[]>;
    });
};

/** Any of the 180 canonical weapon evolution IDs. */
export const arbEvoId: fc.Arbitrary<string> = fc.constantFrom(
  ...(ALL_EVOLUTION_IDS as [string, ...string[]])
);

/** Any of the 3 valid evolution IDs for a specific Armory weapon. */
export const arbEvoIdForWeapon = (weaponId: string): fc.Arbitrary<string> => {
  const evos = evolutionsForWeapon(weaponId);
  if (evos.length === 0) {
    throw new Error(`No evolutions registered for weapon "${weaponId}"`);
  }
  const ids = evos.map(e => e.id);
  return fc.constantFrom(...(ids as [string, ...string[]]));
};

export interface ArbEvoMapOptions {
  /** When true, each weapon may also be left without an equipped evolution (default: false — equips every weapon). */
  optional?: boolean;
}

/**
 * Valid `equippedEvolutions` map (`weaponId -> evoId`) for the given list of weapon IDs.
 * Every assigned `evoId` is guaranteed to belong to its `weaponId`.
 */
export const arbEvoMapForWeapons = (
  weaponIds: readonly string[],
  opts?: ArbEvoMapOptions
): fc.Arbitrary<Record<string, string>> => {
  const unique = [...new Set(weaponIds)].filter(id => evolutionsForWeapon(id).length > 0);
  if (unique.length === 0) return fc.constant({});
  const entryArbs = unique.map(wId => {
    const evoArb = arbEvoIdForWeapon(wId);
    if (opts?.optional) {
      return fc.option(evoArb, { nil: undefined }).map(evoId => [wId, evoId] as const);
    }
    return evoArb.map(evoId => [wId, evoId] as const);
  });
  return fc.tuple(...entryArbs).map(entries => {
    const map: Record<string, string> = {};
    for (const [wId, evoId] of entries) {
      if (evoId !== undefined) map[wId] = evoId;
    }
    return map;
  });
};

/** Any of the 14 playable fighter names. */
export const arbFighterName: fc.Arbitrary<CharacterName> = fc.constantFrom(
  ...(ALL_FIGHTER_NAMES as [CharacterName, ...CharacterName[]])
);

/** Any of the 3 scaling passive IDs for `fighter` (optionally nullable via `{ nullable: true }`). */
export function arbScalingPassiveForFighter(fighter: CharacterName): fc.Arbitrary<ScalingPassiveId>;
export function arbScalingPassiveForFighter(
  fighter: CharacterName,
  opts: { nullable: true }
): fc.Arbitrary<ScalingPassiveId | null>;
export function arbScalingPassiveForFighter(
  fighter: CharacterName,
  opts?: { nullable?: boolean }
): fc.Arbitrary<ScalingPassiveId | null>;
export function arbScalingPassiveForFighter(
  fighter: CharacterName,
  opts?: { nullable?: boolean }
): fc.Arbitrary<ScalingPassiveId | null> {
  const ids = scalingPassivesForFighter(fighter).map(d => d.id);
  const base = fc.constantFrom(...(ids as [ScalingPassiveId, ...ScalingPassiveId[]]));
  return opts?.nullable ? fc.option(base, { nil: null }) : base;
}

export interface ArbSkillNodesOptions {
  min?: number;
  max?: number;
  /** Include the fighter's 1-HP Glass Cannon keystone in the candidate pool (default: true). */
  includeGlassCannon?: boolean;
  /** Include the 3 `scale-*` scaling-passive crown nodes in the candidate pool (default: true). */
  includeScalingNodes?: boolean;
  /** Enforce in-game mutual exclusivity (`exclusiveWith` / `exclusiveGroup`) (default: true). */
  respectExclusives?: boolean;
}

/**
 * Subset of valid skill node IDs belonging to `fighter`.
 * By default enforces mutual-exclusivity rules so generated skill builds are legal in-game.
 */
export const arbSkillNodesForFighter = (
  fighter: CharacterName,
  opts?: ArbSkillNodesOptions
): fc.Arbitrary<string[]> => {
  const includeGlass = opts?.includeGlassCannon ?? true;
  const includeScaling = opts?.includeScalingNodes ?? true;
  const respectExclusives = opts?.respectExclusives ?? true;

  const pool = SKILL_TREES[fighter]
    .filter(n => (includeGlass || !isGlassCannonNode(n)) && (includeScaling || !n.scalingPassiveId))
    .map(n => n.id);

  if (pool.length === 0) return fc.constant([]);

  const minLength = Math.max(0, Math.min(opts?.min ?? 0, pool.length));
  const maxLength = Math.max(minLength, Math.min(opts?.max ?? Math.min(10, pool.length), pool.length));

  const rawArb = fc.subarray(pool, { minLength, maxLength });
  if (!respectExclusives) return rawArb;

  return rawArb.map(chosen => {
    const legal: string[] = [];
    for (const id of chosen) {
      if (!exclusiveConflictFor(legal, id)) {
        legal.push(id);
      }
    }
    return legal;
  });
};

/** Workshop Evolution Lab tier (`0..3`). */
export const arbLabTier: fc.Arbitrary<0 | 1 | 2 | 3> = fc.constantFrom<0 | 1 | 2 | 3>(0, 1, 2, 3);

/** Workshop Heavy Hitter tier (`0..3`). */
export const arbHeavyHitterTier: fc.Arbitrary<0 | 1 | 2 | 3> = fc.constantFrom<0 | 1 | 2 | 3>(0, 1, 2, 3);

/** Representative level ID (includes both timed levels and untimed/sandbox `1-4D`). */
export const arbLevelId: fc.Arbitrary<string> = fc.constantFrom(
  ...(REPRESENTATIVE_LEVEL_IDS as [string, ...string[]])
);

/** Representative timed level ID. */
export const arbTimedLevelId: fc.Arbitrary<string> = fc.constantFrom(
  ...(REPRESENTATIVE_TIMED_LEVEL_IDS as [string, ...string[]])
);

/** Representative untimed / move-limited / sandbox level ID. */
export const arbUntimedLevelId: fc.Arbitrary<string> = fc.constantFrom(
  ...(REPRESENTATIVE_UNTIMED_LEVEL_IDS as [string, ...string[]])
);

/** Any level ID across the entire campaign + practice catalog. */
export const arbAnyCampaignLevelId: fc.Arbitrary<string> = fc.constantFrom(
  ...(ALL_LEVELS.map(l => l.id) as [string, ...string[]])
);

// ─── 3. Headless Fight Driver ───────────────────────────────────────────────

export type WeaponSpec = string | WeaponLoadoutItem;

export interface PbtFightConfig {
  /** Playable fighter (default: `'Orange Tabby'`). */
  fighter?: CharacterName;
  /** Equipped Armory weapons as bare IDs (Lv 1) or `{ id, level, tuning? }` objects. */
  weapons?: readonly WeaponSpec[];
  /** Equipped evolution per weapon (`weaponId -> evoId`); automatically marked unlocked. */
  equippedEvolutions?: Readonly<Record<string, string>>;
  /** Extra unlocked evolution IDs merged with `Object.values(equippedEvolutions)`. */
  unlockedWeaponEvolutions?: readonly string[];
  /**
   * Explicit scaling passive override (`null` forces none; `undefined` uses any `scale-*`
   * node in `skillNodes`, or none).
   */
  scalingPassive?: ScalingPassiveId | null;
  /** Skill node IDs owned for `fighter`. */
  skillNodes?: readonly string[];
  /** Level ID from `LEVELS` or `PRACTICE_LEVELS` (default: `'1-4D'` sandbox). */
  levelId?: string;
  /** Explicit `LevelDef` override (takes precedence over `levelId`). */
  level?: LevelDef;
  /**
   * Override timed vs untimed mode:
   * - `true` / `'timed'`: forces `rules.timer` (default `timerSeconds ?? existing ?? 120`) and clears `rules.moves`
   * - `false` / `'untimed'`: clears `rules.timer` (preserving `rules.moves` or using `movesLimit`)
   */
  timed?: boolean | 'timed' | 'untimed';
  /** Explicit timer duration in seconds (applied when timed or overriding timer). */
  timerSeconds?: number;
  /** Explicit move limit override (pass `null` to clear `moves`). */
  movesLimit?: number | null;
  /** Override `level.rules.sandbox` (immortal dummy when `true`). */
  sandbox?: boolean;
  /** Override HP for every foe in `level.foes`. */
  foeHp?: number;
  /** Override active board attributes (on `1-4D`, defaults to 3-trait `['shape','color','number']`). */
  attributes?: AttributeName[];
  /** Override board size. */
  boardSize?: number;
  /** Override level starting hearts (`rules.hearts`). */
  hearts?: number;
  /** Override level starting hints (`rules.startingHints`). */
  startingHints?: number;
  /** Override level starting graces (`rules.startingGraces`). */
  startingGraces?: number;
  /** Workshop Evolution Lab tier `0..3` (default: `0`). */
  evolutionLabTier?: number;
  /** Workshop Heavy Hitter tier `0..3` (default: `0`). */
  heavyHitterTier?: number;
  /** Additional Workshop upgrades merged into `save.upgrades` (`charm_belt: 1` enabled by default). */
  upgrades?: Readonly<Record<string, number>>;
  /** Enabled Adventure feature flags (default: `ALL_FEATURES`). */
  features?: readonly FeatureFlag[];
  /** Deterministic PRNG seed (default: `1`). */
  seed?: number;
  /** Additional `RunOverrides` passed to `createRun`. */
  overrides?: Partial<RunOverrides>;
  /** Optional Tailwind / Cauldron Wager relief options. */
  relief?: RunReliefOptions;
  /** Enable opt-in rule firing telemetry in `RunState`. */
  trackRuleFirings?: boolean;
}

const normalizeWeaponSpecs = (specs: readonly WeaponSpec[] | undefined): WeaponLoadoutItem[] => {
  if (!specs || specs.length === 0) return [];
  const seen = new Set<string>();
  const out: WeaponLoadoutItem[] = [];
  for (const item of specs) {
    const id = typeof item === 'string' ? item : item.id;
    if (seen.has(id)) continue;
    seen.add(id);
    const rawLevel = typeof item === 'string' ? 1 : item.level;
    const level = Math.max(1, Math.min(5, Math.floor(Number.isFinite(rawLevel) ? rawLevel : 1)));
    out.push({
      id,
      level,
      ...(typeof item !== 'string' && item.tuning ? { tuning: item.tuning } : {}),
    });
  }
  return out;
};

/** Build a clean `AdventureSave` matching `config` (useful for both fight and UI/loadout PBTs). */
export const createPbtSave = (config: PbtFightConfig = {}): AdventureSave => {
  const fighter: CharacterName = config.fighter ?? 'Orange Tabby';
  const loadout = normalizeWeaponSpecs(config.weapons);
  const weaponIds = loadout.map(w => w.id);
  const equippedEvolutions: Record<string, string> = { ...(config.equippedEvolutions ?? {}) };
  const unlockedSet = new Set<string>([
    ...(config.unlockedWeaponEvolutions ?? []),
    ...Object.values(equippedEvolutions),
  ]);

  const labTier = Math.max(0, Math.min(3, Math.floor(config.evolutionLabTier ?? 0)));
  const heavyTier = Math.max(0, Math.min(3, Math.floor(config.heavyHitterTier ?? 0)));
  const upgrades: Record<string, number> = {
    charm_belt: 1,
    ...(config.upgrades ?? {}),
    ...(labTier > 0 ? { evolution_lab: labTier } : {}),
    ...(heavyTier > 0 ? { heavy_hitter: heavyTier } : {}),
  };

  const base = createNewSave();
  return {
    ...base,
    selectedFighter: fighter,
    unlockedFighters: [...ALL_FIGHTER_NAMES],
    armory: [...weaponIds],
    charms: [...weaponIds],
    coinsUnlocked: true,
    workshopUnlocked: true,
    stars: {
      ...base.stars,
      '1-1': 3,
      '1-5': 3,
      '1-10': 3,
      '2-4': 3,
      '2-8': 3,
      '2-10': 3,
    },
    upgrades,
    skillNodes: {
      ...base.skillNodes,
      [fighter]: [...(config.skillNodes ?? [])],
    },
    equippedEvolutions,
    unlockedWeaponEvolutions: [...unlockedSet],
  };
};

/** Resolve the `LevelDef` for `config`, applying sandbox 3-trait defaults and timed/untimed overrides. */
export const resolvePbtLevel = (config: PbtFightConfig = {}): LevelDef => {
  const base = config.level ?? getLevel(config.levelId ?? SANDBOX_LEVEL_ID);
  const rules: LevelRules = { ...base.rules };

  // Upgrade sandbox 1-4D to post-1-5 3-trait / 12-card layout unless caller explicitly requests attributes/boardSize
  if (base.id === SANDBOX_LEVEL_ID && !config.level) {
    if (!config.attributes) rules.attributes = ['shape', 'color', 'number'];
    if (config.boardSize === undefined) rules.boardSize = 12;
    if (config.startingHints === undefined) rules.startingHints = base.rules.startingHints ?? 3;
    if (config.startingGraces === undefined) rules.startingGraces = base.rules.startingGraces ?? 2;
  }

  if (config.timed === true || config.timed === 'timed') {
    rules.timer = config.timerSeconds ?? rules.timer ?? 120;
    delete rules.moves;
  } else if (config.timed === false || config.timed === 'untimed') {
    delete rules.timer;
  }

  if (config.timerSeconds !== undefined && config.timed !== false && config.timed !== 'untimed') {
    rules.timer = config.timerSeconds;
  }
  if (config.movesLimit !== undefined) {
    if (config.movesLimit === null) delete rules.moves;
    else rules.moves = config.movesLimit;
  }
  if (config.sandbox !== undefined) rules.sandbox = config.sandbox;
  if (config.attributes !== undefined) rules.attributes = [...config.attributes];
  if (config.boardSize !== undefined) rules.boardSize = config.boardSize;
  if (config.hearts !== undefined) rules.hearts = config.hearts;
  if (config.startingHints !== undefined) rules.startingHints = config.startingHints;
  if (config.startingGraces !== undefined) rules.startingGraces = config.startingGraces;

  const foes =
    config.foeHp !== undefined
      ? base.foes.map(f => ({ ...f, hp: Math.max(1, Math.round(config.foeHp!)) }))
      : base.foes;

  return { ...base, rules, foes };
};

/**
 * Start a deterministic headless Adventure fight configured for property-based testing.
 * Wraps `createRun` with exact weapon levels (1..5), equipped/unlocked evolutions,
 * skill nodes, scaling passives, Workshop tiers, and timed/untimed overrides.
 */
export const startPbtFight = (config: PbtFightConfig = {}): RunState => {
  const loadout = normalizeWeaponSpecs(config.weapons);
  const save = createPbtSave(config);
  const level = resolvePbtLevel(config);

  const explicitBuilds: Record<string, WeaponBuild> = {};
  for (const item of loadout) {
    explicitBuilds[item.id] = { level: item.level, tuning: item.tuning ?? {} };
  }

  const overrides: RunOverrides = {
    ...(config.overrides ?? {}),
    ...(loadout.length > 6 ? { uncappedCharms: true } : {}),
    weaponBuilds: {
      ...explicitBuilds,
      ...(config.overrides?.weaponBuilds ?? {}),
    },
    ...(config.scalingPassive !== undefined ? { scalingPassive: config.scalingPassive } : {}),
  };

  return createRun(level, save, {
    seed: config.seed ?? 1,
    features: new Set(config.features ?? ALL_FEATURES),
    overrides,
    ...(config.relief ? { relief: config.relief } : {}),
    ...(config.trackRuleFirings ? { trackRuleFirings: true } : {}),
  });
};

/** All currently legal, selectable, non-replacing Sets on `state.board`. */
export const findValidSets = (
  state: RunState,
  predicate?: (set: Card[], state: RunState) => boolean
): Card[][] => {
  const replacingSet = new Set(state.replacing);
  const available = replacingSet.size > 0 ? state.board.filter(c => !replacingSet.has(c.id)) : state.board;
  const sets = allSets(available, state.attributes, canMatchLockedCurse(state));
  return predicate ? sets.filter(set => predicate(set, state)) : sets;
};

/** Find a 3-card invalid triple among selectable non-replacing cards (optionally preferring a 1-trait near-miss). */
export const findInvalidTriple = (
  state: RunState,
  opts?: { nearMiss?: boolean; index?: number }
): Card[] | null => {
  const replacingSet = new Set(state.replacing);
  const allowCurse = canMatchLockedCurse(state);
  const selectable = state.board.filter(c => !replacingSet.has(c.id) && isCardSelectable(c, allowCurse));
  if (selectable.length < 3) return null;

  const nearMisses: Card[][] = [];
  const otherInvalids: Card[][] = [];
  const n = selectable.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const triple = [selectable[i], selectable[j], selectable[k]];
        const check = isValidCombination(triple, state.attributes);
        if (check.isValid) continue;
        if (check.invalidAttributes.length === 1) {
          nearMisses.push(triple);
        } else {
          otherInvalids.push(triple);
        }
        // Cap work on large 18-21 card boards while keeping deterministic variety
        if (nearMisses.length >= 16 && otherInvalids.length >= 16) break;
      }
      if (nearMisses.length >= 16 && otherInvalids.length >= 16) break;
    }
    if (nearMisses.length >= 16 && otherInvalids.length >= 16) break;
  }

  const pool =
    opts?.nearMiss && nearMisses.length > 0
      ? nearMisses
      : otherInvalids.length > 0
        ? otherInvalids
        : nearMisses;
  if (pool.length === 0) return null;
  const idx = opts?.index ?? 0;
  return pool[((Math.floor(idx) % pool.length) + pool.length) % pool.length];
};

export type SetSelector = number | Rng | (() => number);

const pickBySelector = <T>(items: readonly T[], selector?: SetSelector): T => {
  if (typeof selector === 'number') {
    const i = ((Math.floor(selector) % items.length) + items.length) % items.length;
    return items[i];
  }
  if (typeof selector === 'function') {
    const i = Math.min(items.length - 1, Math.max(0, Math.floor(selector() * items.length)));
    return items[i];
  }
  if (selector && typeof selector.next === 'function') {
    return selector.pick(items);
  }
  return items[0];
};

export interface PlayValidMatchOptions {
  /** Hint flag passed to `MATCH` (default: `false`). */
  hinted?: boolean;
  /** Grace flag passed to `MATCH` (default: `false`). */
  graceUsed?: boolean;
  /** Run engine weapon resolution via `resolveMatch` (default: `true`). */
  resolveWeapons?: boolean;
  /** Optional filter preferring matching Sets (falls back to any legal Set unless `strictPredicate: true`). */
  predicate?: (set: Card[], state: RunState) => boolean;
  /** When `true` and no Set matches `predicate`, skip matching instead of falling back. */
  strictPredicate?: boolean;
  /** Explicit 3 cards to match (bypasses board Set search). */
  cards?: Card[];
  /** Dispatch `REPLACE` immediately after `MATCH` for all `replacing` card IDs (default: `true`). */
  replace?: boolean;
  /** Automatically dispatch `NEXT_WAVE` if the match transitions to `'intermission'` (default: `false`). */
  autoNextWave?: boolean;
}

export interface PlayValidMatchResult {
  state: RunState;
  afterMatch: RunState;
  cards: Card[] | null;
  actions: RunAction[];
  matched: boolean;
}

/**
 * Detailed variant of `playValidMatch` returning `{ state, afterMatch, cards, actions, matched }`.
 */
export const playValidMatchDetailed = (
  state: RunState,
  rngOrIndex?: SetSelector,
  opts?: PlayValidMatchOptions
): PlayValidMatchResult => {
  if (state.status !== 'playing' || state.caged) {
    return { state, afterMatch: state, cards: null, actions: [], matched: false };
  }

  let picked: Card[] | null = opts?.cards ?? null;
  if (!picked) {
    const all = findValidSets(state);
    if (all.length === 0) {
      return { state, afterMatch: state, cards: null, actions: [], matched: false };
    }
    const filtered = opts?.predicate ? all.filter(set => opts.predicate!(set, state)) : all;
    if (filtered.length === 0 && opts?.strictPredicate) {
      return { state, afterMatch: state, cards: null, actions: [], matched: false };
    }
    const pool = filtered.length > 0 ? filtered : all;
    picked = pickBySelector(pool, rngOrIndex);
  }

  const actions: RunAction[] = [];
  const matchAction: RunAction = {
    type: 'MATCH',
    cards: picked,
    resolveWeapons: opts?.resolveWeapons ?? true,
    hinted: opts?.hinted ?? false,
    graceUsed: opts?.graceUsed ?? false,
  };
  actions.push(matchAction);
  const afterMatch = runReducer(state, matchAction);

  let next = afterMatch;
  if (opts?.replace !== false && afterMatch.replacing.length > 0) {
    const replaceAction: RunAction = { type: 'REPLACE', ids: [...afterMatch.replacing] };
    actions.push(replaceAction);
    next = runReducer(afterMatch, replaceAction);
  }

  if (opts?.autoNextWave && next.status === 'intermission') {
    const waveAction: RunAction = { type: 'NEXT_WAVE' };
    actions.push(waveAction);
    next = runReducer(next, waveAction);
  }

  return { state: next, afterMatch, cards: picked, actions, matched: true };
};

/**
 * Pick a legal Set on `state.board` (honoring `isSelectable` / `Blood Curse`),
 * dispatch `MATCH` (`resolveWeapons: true` by default) + `REPLACE`, and return the resulting `RunState`.
 */
export const playValidMatch = (
  state: RunState,
  rngOrIndex?: SetSelector,
  opts?: PlayValidMatchOptions
): RunState => playValidMatchDetailed(state, rngOrIndex, opts).state;

// ─── Mixed Action Sequence Driver ───────────────────────────────────────────

export type PbtStep =
  | {
      kind: 'match';
      setIndex?: number;
      hinted?: boolean;
      graceUsed?: boolean;
      resolveWeapons?: boolean;
      predicate?: (set: Card[], state: RunState) => boolean;
    }
  | {
      kind: 'tick';
      /** Milliseconds to advance (clamped `>= 1`). */
      ms: number;
      /** Optional tick chunk size in ms (default: `1000`). */
      chunkMs?: number;
    }
  | {
      kind: 'mistake';
      /** Prefer a 1-trait near-miss when available (exercises Bandit Raccoon Contraband). */
      nearMiss?: boolean;
      index?: number;
    }
  | { kind: 'hint' }
  | {
      kind: 'grace';
      index?: number;
    }
  | {
      kind: 'sacrifice';
      index?: number;
    }
  | { kind: 'peekShell' }
  | {
      kind: 'triggerEvo';
      weaponId?: string;
      weaponIndex?: number;
    }
  | {
      kind: 'parry';
      window?: 'windup' | 'perfect';
      counter?: ParryRequirement;
      /** Also immediately match a counter Set if `true` (default: `true`). */
      executeMatch?: boolean;
    }
  | { kind: 'nextWave' };

export interface PbtStepRecord {
  index: number;
  step: PbtStep;
  actions: RunAction[];
  prevState: RunState;
  state: RunState;
  skipped: boolean;
}

export interface PbtSequenceOptions {
  /** Automatically advance `NEXT_WAVE` when a fight enters `'intermission'` (default: `true`). */
  autoNextWave?: boolean;
  /** Run `assertCoreRunInvariants(rec.state, rec.prevState)` after every executed step (default: `false`). */
  checkInvariants?: boolean;
  /** Optional callback invoked after each step. */
  onStep?: (record: PbtStepRecord) => void;
}

export interface PbtSequenceResult {
  initialState: RunState;
  finalState: RunState;
  steps: PbtStepRecord[];
  /** All states in chronological order: `[initialState, ...steps.map(s => s.state)]`. */
  states: RunState[];
}

/**
 * Execute a mixed sequence of combat actions (`match`, `tick`, `mistake`, `hint`,
 * `grace`, `sacrifice`, `peekShell`, `triggerEvo`, `parry`, `nextWave`) and return
 * every step-by-step state snapshot and dispatched `RunAction[]`.
 */
export const playFightSequence = (
  initialState: RunState,
  steps: readonly PbtStep[],
  opts?: PbtSequenceOptions
): PbtSequenceResult => {
  const autoNextWave = opts?.autoNextWave ?? true;
  const records: PbtStepRecord[] = [];
  const states: RunState[] = [initialState];
  let cur = initialState;

  if (opts?.checkInvariants) {
    assertCoreRunInvariants(cur);
  }

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (cur.status === 'won' || cur.status === 'lost') break;

    const prevState = cur;
    const actions: RunAction[] = [];
    let skipped = false;

    if (cur.status === 'intermission' && step.kind !== 'nextWave') {
      if (autoNextWave) {
        const waveAction: RunAction = { type: 'NEXT_WAVE' };
        actions.push(waveAction);
        cur = runReducer(cur, waveAction);
      } else {
        skipped = true;
      }
    }

    if (!skipped) {
      switch (step.kind) {
        case 'match': {
          const res = playValidMatchDetailed(cur, step.setIndex ?? 0, {
            hinted: step.hinted,
            graceUsed: step.graceUsed,
            resolveWeapons: step.resolveWeapons ?? true,
            predicate: step.predicate,
          });
          actions.push(...res.actions);
          cur = res.state;
          skipped = !res.matched;
          break;
        }

        case 'tick': {
          const totalMs = Math.max(0, Math.round(step.ms));
          const chunkMs = Math.max(1, Math.round(step.chunkMs ?? 1000));
          if (totalMs <= 0 || cur.status !== 'playing') {
            skipped = true;
            break;
          }
          let left = totalMs;
          while (left > 0 && cur.status === 'playing') {
            const dt = Math.min(chunkMs, left);
            const act: RunAction = { type: 'TICK', ms: dt };
            actions.push(act);
            cur = runReducer(cur, act);
            left -= dt;
          }
          break;
        }

        case 'mistake': {
          const triple = findInvalidTriple(cur, {
            nearMiss: step.nearMiss,
            index: step.index,
          });
          if (!triple) {
            skipped = true;
            break;
          }
          const invAct: RunAction = { type: 'INVALID', cards: triple };
          actions.push(invAct);
          const afterInv = runReducer(cur, invAct);
          if (afterInv.replacing.length > 0) {
            const repAct: RunAction = { type: 'REPLACE', ids: [...afterInv.replacing] };
            actions.push(repAct);
            cur = runReducer(afterInv, repAct);
          } else {
            cur = afterInv;
          }
          break;
        }

        case 'hint': {
          const canHint =
            cur.status === 'playing' &&
            !cur.caged &&
            cur.features.has('hints') &&
            cur.stats.hints > 0 &&
            !cur.hintUsedThisSet &&
            (cur.hintCooldownMs ?? 0) <= 0;
          if (!canHint) {
            skipped = true;
            break;
          }
          const act: RunAction = { type: 'USE_HINT' };
          actions.push(act);
          cur = runReducer(cur, act);
          break;
        }

        case 'grace': {
          const canStamp = cur.passives.includes('counterfeit_stamp') && cur.passive.stampReady;
          if (cur.status !== 'playing' || cur.caged || (cur.stats.graces <= 0 && !canStamp)) {
            skipped = true;
            break;
          }
          const cards =
            findInvalidTriple(cur, { nearMiss: true, index: step.index }) ??
            findValidSets(cur)[0] ??
            null;
          if (!cards) {
            skipped = true;
            break;
          }
          const graceAct: RunAction = { type: 'GRACE_SAVE', cards };
          actions.push(graceAct);
          const afterGrace = runReducer(cur, graceAct);
          if (afterGrace.replacing.length > 0) {
            const repAct: RunAction = { type: 'REPLACE', ids: [...afterGrace.replacing] };
            actions.push(repAct);
            cur = runReducer(afterGrace, repAct);
          } else {
            cur = afterGrace;
          }
          break;
        }

        case 'sacrifice': {
          const isTimed = cur.timeLeft !== null;
          const canSac =
            cur.status === 'playing' &&
            !cur.caged &&
            cur.hearts !== null &&
            cur.hearts > 1 &&
            (isTimed ? (cur.sacrificeCooldownMs ?? 0) <= 0 : !cur.sacrificeUsedThisWave);
          if (!canSac) {
            skipped = true;
            break;
          }
          const replacingSet = new Set(cur.replacing);
          const eligible = cur.board.filter(c => !replacingSet.has(c.id));
          if (eligible.length === 0) {
            skipped = true;
            break;
          }
          const start = ((step.index ?? 0) % eligible.length + eligible.length) % eligible.length;
          const pickedIds: string[] = [];
          for (let k = 0; k < Math.min(3, eligible.length); k++) {
            pickedIds.push(eligible[(start + k) % eligible.length].id);
          }
          const sacAct: RunAction = { type: 'SACRIFICE', cardIds: pickedIds };
          actions.push(sacAct);
          cur = runReducer(cur, sacAct);
          break;
        }

        case 'peekShell': {
          const veiled = cur.board.find(c => c.veiled);
          if (!veiled || cur.status !== 'playing' || cur.caged) {
            skipped = true;
            break;
          }
          const peekAct: RunAction = { type: 'PEEK_SHELL', cardId: veiled.id };
          actions.push(peekAct);
          cur = runReducer(cur, peekAct);
          break;
        }

        case 'triggerEvo': {
          if (cur.status !== 'playing' || cur.weaponEvolutions.length === 0) {
            skipped = true;
            break;
          }
          const resolvedWeaponId =
            step.weaponId ??
            (step.weaponIndex !== undefined
              ? cur.weaponEvolutions[
                  ((Math.floor(step.weaponIndex) % cur.weaponEvolutions.length) + cur.weaponEvolutions.length) %
                    cur.weaponEvolutions.length
                ]?.weaponId
              : undefined);
          const evoAct: RunAction = { type: 'DEV_TRIGGER_EVO', weaponId: resolvedWeaponId };
          actions.push(evoAct);
          cur = runReducer(cur, evoAct);
          break;
        }

        case 'parry': {
          if (cur.status !== 'playing' || cur.caged) {
            skipped = true;
            break;
          }
          const parryAct: RunAction = {
            type: 'DEV_TRIGGER_PARRY',
            window: step.window ?? 'perfect',
            ...(step.counter ? { counter: step.counter } : {}),
          };
          actions.push(parryAct);
          cur = runReducer(cur, parryAct);
          if (step.executeMatch !== false && cur.status === 'playing' && cur.parry) {
            const counterReq = cur.parry.spec.counter;
            const res = playValidMatchDetailed(cur, 0, {
              resolveWeapons: true,
              predicate: (set, st) => setMatchesCounter(set, st.attributes, counterReq),
            });
            actions.push(...res.actions);
            cur = res.state;
          }
          break;
        }

        case 'nextWave': {
          if (cur.status !== 'intermission') {
            skipped = true;
            break;
          }
          const waveAct: RunAction = { type: 'NEXT_WAVE' };
          actions.push(waveAct);
          cur = runReducer(cur, waveAct);
          break;
        }
      }
    }

    const record: PbtStepRecord = {
      index: i,
      step,
      actions,
      prevState,
      state: cur,
      skipped,
    };
    records.push(record);
    states.push(cur);

    if (opts?.checkInvariants) {
      assertCoreRunInvariants(cur, prevState);
    }
    opts?.onStep?.(record);
  }

  return {
    initialState,
    finalState: cur,
    steps: records,
    states,
  };
};

/** Fast-check arbitrary producing weighted mixed `PbtStep` actions suitable for `playFightSequence`. */
export const arbPbtStep: fc.Arbitrary<PbtStep> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant<'match'>('match'),
      setIndex: fc.integer({ min: 0, max: 31 }),
      hinted: fc.boolean(),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant<'tick'>('tick'),
      ms: fc.constantFrom(250, 500, 1000, 2000, 3500, 5500),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant<'mistake'>('mistake'),
      nearMiss: fc.boolean(),
      index: fc.integer({ min: 0, max: 15 }),
    }),
  },
  { weight: 1, arbitrary: fc.constant<PbtStep>({ kind: 'hint' }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant<'grace'>('grace'),
      index: fc.integer({ min: 0, max: 15 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant<'triggerEvo'>('triggerEvo'),
      weaponIndex: fc.integer({ min: 0, max: 7 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant<'parry'>('parry'),
      window: fc.constantFrom<'windup' | 'perfect'>('windup', 'perfect'),
      executeMatch: fc.boolean(),
    }),
  }
);

/** Fast-check arbitrary producing a sequence of `[min, max]` mixed fight steps. */
export const arbPbtStepSequence = (min = 4, max = 16): fc.Arbitrary<PbtStep[]> =>
  fc.array(arbPbtStep, { minLength: min, maxLength: max });

// ─── 4. Universal Core Run Invariants ───────────────────────────────────────

export interface CoreInvariantOptions {
  /** Skip checking `hasAnySet` (useful only when inspecting raw pre-REPLACE intermediate states). */
  allowNoSet?: boolean;
  /** Allow `totalDamage` to reset (only after `DEV_RESET_DUMMY`). */
  allowDamageReset?: boolean;
  /** Optional label prepended to failure messages. */
  context?: string;
}

const assertFinite = (val: unknown, label: string, ctx: string): number => {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`[PBT invariant${ctx}] Expected finite number for ${label}, got ${String(val)}`);
  }
  return val;
};

const assertNonNegFinite = (val: unknown, label: string, ctx: string): number => {
  const n = assertFinite(val, label, ctx);
  if (n < 0) {
    throw new Error(`[PBT invariant${ctx}] Expected ${label} >= 0, got ${n}`);
  }
  return n;
};

const assertCond = (cond: boolean, message: string, ctx: string): void => {
  if (!cond) {
    throw new Error(`[PBT invariant${ctx}] ${message}`);
  }
};

/**
 * Assert universal structural laws that must hold after EVERY settled reducer step:
 *  - Zero NaN / ±Infinity in damage, HP, coins, hearts, multipliers, synergy, scaling, passive, and evo trackers.
 *  - Zero cards left `onFire` after an action drains (synchronous Fire resolution).
 *  - No duplicate card IDs on `state.board`.
 *  - All board connections stay within valid board slot indices.
 *  - While `playing` (and not caged / mid-replace), `state.board` has >= 1 valid Set.
 *  - `hearts <= maxHearts` (and `>= 0`), `0 <= foeHp <= foeMaxHp`, `biggestHit <= totalDamage`.
 *  - When `prevState` is provided: `totalDamage`, `biggestHit`, `matches`, `manualMatches`,
 *    `elapsedMs`, `realElapsedMs`, `eventSeq`, and `log.length` are monotonic non-decreasing,
 *    and terminal states (`won` / `lost`) never revert.
 */
export const assertCoreRunInvariants = (
  state: RunState,
  prevState?: RunState,
  opts?: CoreInvariantOptions
): void => {
  const ctx = ` ${opts?.context ? `${opts.context} ` : ''}(${state.fighter} @ ${state.level.id}, m=${state.matches}, status=${state.status})`;

  // 1. Finite core numeric scalars
  const totalDamage = assertNonNegFinite(state.totalDamage, 'totalDamage', ctx);
  const biggestHit = assertNonNegFinite(state.biggestHit, 'biggestHit', ctx);
  const foeHp = assertNonNegFinite(state.foeHp, 'foeHp', ctx);
  const foeMaxHp = assertFinite(state.foeMaxHp, 'foeMaxHp', ctx);
  assertCond(foeMaxHp >= 1, `foeMaxHp must be >= 1, got ${foeMaxHp}`, ctx);
  assertCond(foeHp <= foeMaxHp, `foeHp (${foeHp}) exceeded foeMaxHp (${foeMaxHp})`, ctx);
  assertCond(biggestHit <= totalDamage, `biggestHit (${biggestHit}) exceeded totalDamage (${totalDamage})`, ctx);

  assertNonNegFinite(state.coins, 'coins', ctx);
  assertNonNegFinite(state.coinsEarnedThisFight ?? 0, 'coinsEarnedThisFight', ctx);
  assertNonNegFinite(state.matches, 'matches', ctx);
  assertNonNegFinite(state.manualMatches, 'manualMatches', ctx);
  assertCond(
    state.manualMatches <= state.matches,
    `manualMatches (${state.manualMatches}) exceeded matches (${state.matches})`,
    ctx
  );
  assertNonNegFinite(state.mistakes, 'mistakes', ctx);
  assertNonNegFinite(state.cleanStreak, 'cleanStreak', ctx);
  assertNonNegFinite(state.maxCleanStreak, 'maxCleanStreak', ctx);
  assertNonNegFinite(state.combo, 'combo', ctx);
  assertNonNegFinite(state.maxCombo, 'maxCombo', ctx);
  assertNonNegFinite(state.bonusCombo ?? 0, 'bonusCombo', ctx);
  assertNonNegFinite(state.shields, 'shields', ctx);
  assertNonNegFinite(state.waveShields, 'waveShields', ctx);
  assertNonNegFinite(state.overkillDamage, 'overkillDamage', ctx);
  assertNonNegFinite(state.elapsedMs, 'elapsedMs', ctx);
  assertNonNegFinite(state.realElapsedMs, 'realElapsedMs', ctx);
  assertNonNegFinite(state.frozenMs, 'frozenMs', ctx);
  assertNonNegFinite(state.evolutionsTriggered, 'evolutionsTriggered', ctx);
  assertFinite(state.nextSetMultiplier, 'nextSetMultiplier', ctx);
  assertCond(
    state.nextSetMultiplier > 0,
    `nextSetMultiplier must be > 0, got ${state.nextSetMultiplier}`,
    ctx
  );
  assertFinite(state.fightBaseDamageBonus, 'fightBaseDamageBonus', ctx);
  assertFinite(state.bonusDamagePerMatch, 'bonusDamagePerMatch', ctx);
  assertFinite(state.coinBonusPercent, 'coinBonusPercent', ctx);

  // 2. Hearts, time, moves
  if (state.hearts !== null) {
    assertNonNegFinite(state.hearts, 'hearts', ctx);
  }
  if (state.maxHearts !== null) {
    const mh = assertFinite(state.maxHearts, 'maxHearts', ctx);
    assertCond(mh >= 1, `maxHearts must be >= 1, got ${mh}`, ctx);
    if (state.hearts !== null) {
      assertCond(
        state.hearts <= mh,
        `hearts (${state.hearts}) exceeded maxHearts (${mh})`,
        ctx
      );
    }
  }
  if (state.timeLeft !== null) assertNonNegFinite(state.timeLeft, 'timeLeft', ctx);
  if (state.timeCap !== null) assertNonNegFinite(state.timeCap, 'timeCap', ctx);
  if (state.timeBank !== null) assertNonNegFinite(state.timeBank, 'timeBank', ctx);
  if (state.movesLeft !== null) assertNonNegFinite(state.movesLeft, 'movesLeft', ctx);
  if (state.nextSetBonusDamage !== undefined) assertFinite(state.nextSetBonusDamage, 'nextSetBonusDamage', ctx);
  if (state.hintCooldownMs !== undefined) assertNonNegFinite(state.hintCooldownMs, 'hintCooldownMs', ctx);
  if (state.sacrificeCooldownMs !== undefined) assertNonNegFinite(state.sacrificeCooldownMs, 'sacrificeCooldownMs', ctx);

  // 3. Stats, Synergy, FightScaling, Passive, SlotBonus, Evolutions, Ignition math
  for (const [k, v] of Object.entries(state.stats)) {
    if (typeof v === 'number') assertFinite(v, `stats.${k}`, ctx);
  }
  for (const [k, v] of Object.entries(state.synergy)) {
    assertNonNegFinite(v, `synergy.${k}`, ctx);
  }
  for (const [k, v] of Object.entries(state.synergyPeak)) {
    assertNonNegFinite(v, `synergyPeak.${k}`, ctx);
  }
  if (state.fightScaling) {
    for (const [k, v] of Object.entries(state.fightScaling)) {
      if (typeof v === 'number') {
        assertFinite(v, `fightScaling.${k}`, ctx);
      } else if (v && typeof v === 'object') {
        for (const [mk, mv] of Object.entries(v as Record<string, unknown>)) {
          if (typeof mv === 'number') assertFinite(mv, `fightScaling.${k}.${mk}`, ctx);
        }
      }
    }
  }
  for (const [k, v] of Object.entries(state.passive)) {
    if (typeof v === 'number') assertFinite(v, `passive.${k}`, ctx);
  }
  if (state.slotBonus) {
    assertCond(
      state.slotBonus.length === state.board.length,
      `slotBonus.length (${state.slotBonus.length}) !== board.length (${state.board.length})`,
      ctx
    );
    state.slotBonus.forEach((v, idx) => assertNonNegFinite(v, `slotBonus[${idx}]`, ctx));
  }
  for (const evo of state.weaponEvolutions) {
    assertNonNegFinite(evo.progress, `evo[${evo.evoId}].progress`, ctx);
    assertNonNegFinite(evo.target, `evo[${evo.evoId}].target`, ctx);
    assertNonNegFinite(evo.activeRemainingMs, `evo[${evo.evoId}].activeRemainingMs`, ctx);
    assertNonNegFinite(evo.durationMs, `evo[${evo.evoId}].durationMs`, ctx);
    assertNonNegFinite(evo.cooldownRemainingMs, `evo[${evo.evoId}].cooldownRemainingMs`, ctx);
    assertNonNegFinite(evo.triggersCount, `evo[${evo.evoId}].triggersCount`, ctx);
    if (evo.overchargeProgress !== undefined) {
      assertNonNegFinite(evo.overchargeProgress, `evo[${evo.evoId}].overchargeProgress`, ctx);
    }
    if (evo.overchargeTarget !== undefined) {
      assertNonNegFinite(evo.overchargeTarget, `evo[${evo.evoId}].overchargeTarget`, ctx);
    }
    if (evo.ascensionTier !== undefined) {
      assertNonNegFinite(evo.ascensionTier, `evo[${evo.evoId}].ascensionTier`, ctx);
    }
  }
  if (state.lastSetIgnition) {
    const ig = state.lastSetIgnition;
    if (ig.turnDamage !== undefined) assertNonNegFinite(ig.turnDamage, 'lastSetIgnition.turnDamage', ctx);
    assertFinite(ig.math.cards, 'lastSetIgnition.math.cards', ctx);
    assertFinite(ig.math.flatBonus, 'lastSetIgnition.math.flatBonus', ctx);
    assertFinite(ig.math.multiplier, 'lastSetIgnition.math.multiplier', ctx);
    if (ig.math.baseDamageBeforeMult !== undefined) {
      assertFinite(ig.math.baseDamageBeforeMult, 'lastSetIgnition.math.baseDamageBeforeMult', ctx);
    }
    if (ig.math.slotBonus !== undefined) assertFinite(ig.math.slotBonus, 'lastSetIgnition.math.slotBonus', ctx);
    if (ig.math.cardBonus !== undefined) assertFinite(ig.math.cardBonus, 'lastSetIgnition.math.cardBonus', ctx);
    if (ig.math.holoMultiplier !== undefined) {
      assertFinite(ig.math.holoMultiplier, 'lastSetIgnition.math.holoMultiplier', ctx);
    }
    if (ig.math.compoundingMult !== undefined) {
      assertFinite(ig.math.compoundingMult, 'lastSetIgnition.math.compoundingMult', ctx);
    }
    ig.math.flatItems?.forEach((it, i) => assertFinite(it.amount, `lastSetIgnition.math.flatItems[${i}].amount`, ctx));
    ig.math.multItems?.forEach((it, i) => assertFinite(it.amount, `lastSetIgnition.math.multItems[${i}].amount`, ctx));
  }

  // 4. Board integrity: zero duplicate IDs, zero lingering onFire, valid connections, >= 1 valid Set while playing
  const seenIds = new Set<string>();
  const burningIds: string[] = [];
  for (const card of state.board) {
    assertCond(!seenIds.has(card.id), `Duplicate card ID "${card.id}" on board`, ctx);
    seenIds.add(card.id);
    if (card.onFire) burningIds.push(card.id);
    if (card.bonusPoints !== undefined) assertFinite(card.bonusPoints, `card[${card.id}].bonusPoints`, ctx);
    if (card.bonusMoney !== undefined) assertFinite(card.bonusMoney, `card[${card.id}].bonusMoney`, ctx);
    if (card.bounty !== undefined) assertFinite(card.bounty, `card[${card.id}].bounty`, ctx);
  }
  assertCond(
    burningIds.length === 0,
    `Cards left onFire after reducer drain: [${burningIds.join(', ')}]`,
    ctx
  );

  for (const conn of state.connections) {
    assertCond(
      Number.isInteger(conn.positionA) &&
        Number.isInteger(conn.positionB) &&
        conn.positionA >= 0 &&
        conn.positionA < state.board.length &&
        conn.positionB >= 0 &&
        conn.positionB < state.board.length &&
        conn.positionA !== conn.positionB,
      `Invalid board connection (${conn.positionA} <-> ${conn.positionB}) for board length ${state.board.length}`,
      ctx
    );
  }

  if (
    !opts?.allowNoSet &&
    state.status === 'playing' &&
    !state.caged &&
    state.replacing.length === 0 &&
    state.board.length >= 3
  ) {
    const validExists = hasAnySet(state.board, state.attributes, canMatchLockedCurse(state));
    assertCond(
      validExists,
      `Board has 0 valid Sets while playing (boardSize=${state.board.length}, attrs=[${state.attributes.join(',')}], selectable=${state.board.filter(c => canSelectCard(state, c)).length})`,
      ctx
    );
  }

  // 5. Monotonicity & terminal-state transition invariants
  if (prevState) {
    if (!opts?.allowDamageReset) {
      assertCond(
        state.totalDamage >= prevState.totalDamage,
        `totalDamage decreased: ${prevState.totalDamage} -> ${state.totalDamage}`,
        ctx
      );
      assertCond(
        state.biggestHit >= prevState.biggestHit,
        `biggestHit decreased: ${prevState.biggestHit} -> ${state.biggestHit}`,
        ctx
      );
      assertCond(
        state.matches >= prevState.matches,
        `matches decreased: ${prevState.matches} -> ${state.matches}`,
        ctx
      );
      assertCond(
        state.manualMatches >= prevState.manualMatches,
        `manualMatches decreased: ${prevState.manualMatches} -> ${state.manualMatches}`,
        ctx
      );
      assertCond(
        state.elapsedMs >= prevState.elapsedMs,
        `elapsedMs decreased: ${prevState.elapsedMs} -> ${state.elapsedMs}`,
        ctx
      );
      assertCond(
        state.realElapsedMs >= prevState.realElapsedMs,
        `realElapsedMs decreased: ${prevState.realElapsedMs} -> ${state.realElapsedMs}`,
        ctx
      );
    }
    assertCond(
      state.eventSeq >= prevState.eventSeq,
      `eventSeq decreased: ${prevState.eventSeq} -> ${state.eventSeq}`,
      ctx
    );
    assertCond(
      state.log.length >= prevState.log.length,
      `log.length decreased: ${prevState.log.length} -> ${state.log.length}`,
      ctx
    );
    if (prevState.status === 'won' || prevState.status === 'lost') {
      assertCond(
        state.status === prevState.status,
        `Terminal status mutated: ${prevState.status} -> ${state.status}`,
        ctx
      );
    }
  }
};
