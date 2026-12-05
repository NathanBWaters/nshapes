/**
 * Starfall Summit — starter kits, Act themes, and encounter generator.
 *
 * ZERO duplicate enemy, weapon, taunt, parry, or hazard specs:
 * - Weapon pool is re-exported directly from Adventure's `ALL_ARMORY_WEAPON_IDS`.
 * - Act themes pull biome names straight from Adventure's `BIOMES`.
 * - Every encounter draws its enemy, taunt, board hazards, and telegraphed
 *   Set-Parry directly from Adventure's canonical `LEVELS` + `resolveParrySpec`,
 *   scaling only HP, clock, Ascension speed, and Summit loot rewards.
 *
 * HP curves are empirically validated via `__tests__/spireBalance.test.ts`.
 */
import type { CharacterName, Color, Shape } from '@/types';
import type { BiomeId, LevelHazards, ParryRequirement, ParrySpec } from '@/adventure/types';
import { getBiome } from '@/adventure/data/biomes';
import { getLevel } from '@/adventure/data/levels';
import { PARRY_RULES, resolveParrySpec } from '@/adventure/data/parry';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import type { Rng } from '@/adventure/engine/rng';
import type { SummitDailyMutatorId } from '@/adventure/dailySeed';
import type { SpireEncounter } from '../types';
import { ascensionModifiers } from './ascensions';
import { dailyMutatorModifiers } from './dailyModifiers';

const SIMPLE_PARRY_COLORS: readonly Color[] = ['red', 'green', 'purple'];
const SIMPLE_PARRY_SHAPES: readonly Shape[] = ['oval', 'squiggle', 'diamond'];

/** Every valid Armory weapon id shared between Adventure Mode and Starfall Summit. */
export const SPIRE_WEAPON_POOL: readonly string[] = ALL_ARMORY_WEAPON_IDS;

/** Every fighter brings a thematic starter charm & crisp opening kit to Starfall Summit. */
export interface FighterStarterKit {
  fighter: CharacterName;
  starterWeapon: string;
  bonusWeapon: string;
  maxHearts: number;
  startingCoins: number;
  startingHints: number;
  startingGraces: number;
  tagline: string;
}

export const STARTER_KITS: Record<CharacterName, FighterStarterKit> = {
  'Orange Tabby': {
    fighter: 'Orange Tabby',
    starterWeapon: 'blast-powder',
    bonusWeapon: 'hot-potato',
    maxHearts: 10,
    startingCoins: 215,
    startingHints: 3,
    startingGraces: 2,
    tagline: 'Blast & Burn brawler — detonates clusters, passes Hot Potatoes, and shrugs off hits.',
  },
  'Sly Fox': {
    fighter: 'Sly Fox',
    starterWeapon: 'snowball',
    bonusWeapon: 'tightrope',
    maxHearts: 5,
    startingCoins: 55,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'Blistering Streaks engine — fast combos ramp Snowball stacks & agile Tightrope plays.',
  },
  Corgi: {
    fighter: 'Corgi',
    starterWeapon: 'growth-seed',
    bonusWeapon: 'twin-seed',
    maxHearts: 9,
    startingCoins: 175,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'Wide-board Destruction — grows the field with Fetch bonus cards & twin-card blooms.',
  },
  Panda: {
    fighter: 'Panda',
    starterWeapon: 'thorn-bush',
    bonusWeapon: 'mending-charm',
    maxHearts: 9,
    startingCoins: 175,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'Grudge & Vitality tank — deep Heart pool turns every hit into compounding Thorn Karma & heals.',
  },
  'Emperor Penguin': {
    fighter: 'Emperor Penguin',
    starterWeapon: 'rainbow-charm',
    bonusWeapon: 'catalyst-prism',
    maxHearts: 4,
    startingCoins: 40,
    startingHints: 2,
    startingGraces: 1,
    tagline: 'Prism & Holo virtuoso — Rainbow bursts, Deep Freeze locks & extended Evolutions.',
  },
  Axolotl: {
    fighter: 'Axolotl',
    starterWeapon: 'echo-stone',
    bonusWeapon: 'chain-reaction',
    maxHearts: 7,
    startingCoins: 115,
    startingHints: 3,
    startingGraces: 2,
    tagline: 'Echo & Tidal Counter — wider Perfect Parries, Big Scoop Echoes, and Double-Echo chains.',
  },
  'Cairn Turtle': {
    fighter: 'Cairn Turtle',
    starterWeapon: 'pinata',
    bonusWeapon: 'tar-pit',
    maxHearts: 7,
    startingCoins: 110,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'Sticky Cairn architect — chisels living monoliths into shattering Piñata cascades.',
  },
  'Cinder Drake': {
    fighter: 'Cinder Drake',
    starterWeapon: 'flint-spark',
    bonusWeapon: 'hot-potato',
    maxHearts: 9,
    startingCoins: 205,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'White-Hot Crucible engine — sparks scorching Embers and passes explosive Hot Potatoes.',
  },
  'Prism Frog': {
    fighter: 'Prism Frog',
    starterWeapon: 'rainbow-charm',
    bonusWeapon: 'odd-one-out',
    maxHearts: 7,
    startingCoins: 115,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'Chromatic Ladder virtuoso — climbs 1→2→3 differing traits for soaring Apex multipliers.',
  },
  'Bandit Raccoon': {
    fighter: 'Bandit Raccoon',
    starterWeapon: 'second-chance',
    bonusWeapon: 'grace-conduit',
    maxHearts: 7,
    startingCoins: 190,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'Contraband Grace hustler — forges 1-trait near-misses into full-power heist Sets.',
  },
  'Mimic Octopus': {
    fighter: 'Mimic Octopus',
    starterWeapon: 'fog-lantern',
    bonusWeapon: 'magnet',
    maxHearts: 6,
    startingCoins: 100,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'Three-Shell blind magician — doubles 3rd-tap bonuses and cashes in Veiled memory shells.',
  },
  'Storm Jellyfish': {
    fighter: 'Storm Jellyfish',
    starterWeapon: 'rally-horn',
    bonusWeapon: 'amplifier-coil',
    maxHearts: 9,
    startingCoins: 220,
    startingHints: 3,
    startingGraces: 2,
    tagline: 'Voltaic Stormcaller — All-Bolt Sets ignite Rally storms and Amplifier Coil doubles your strikes.',
  },
  'Snap Viper': {
    fighter: 'Snap Viper',
    starterWeapon: 'war-drum',
    bonusWeapon: 'amplifier-coil',
    maxHearts: 6,
    startingCoins: 90,
    startingHints: 2,
    startingGraces: 2,
    tagline: 'Coiled ambush predator — charges patient strikes then chains 3-second double/triple fangs.',
  },
  'March Hare': {
    fighter: 'March Hare',
    starterWeapon: 'chrono-shard',
    bonusWeapon: 'encore-mask',
    maxHearts: 5,
    startingCoins: 55,
    startingHints: 2,
    startingGraces: 2,
    tagline: '4/4 Beat Pocket conductor — builds Harmony stacks on-beat to double weapon procs.',
  },
};

export interface ActTheme {
  title: string;
  subtitle: string;
  biome: BiomeId;
}

export const actThemeFor = (act: number): ActTheme => {
  if (act === 1) {
    return {
      title: `Act I · ${getBiome('woods').name}`,
      subtitle: 'Warm up your engine and forge your first Evolution.',
      biome: 'woods',
    };
  }
  if (act === 2) {
    return {
      title: `Act II · ${getBiome('canyon').name}`,
      subtitle: 'Counter-Parries intensify and builds catch fire.',
      biome: 'canyon',
    };
  }
  if (act === 3) {
    return {
      title: `Act III · ${getBiome('summit').name}`,
      subtitle: 'Shading Surge & Summit Titans stand at the peak.',
      biome: 'summit',
    };
  }
  const endlessBiomes: BiomeId[] = ['peaks', 'canyon', 'summit'];
  const biome = endlessBiomes[(act - 4) % endlessBiomes.length];
  return {
    title: `Endless Act ${act} · ${getBiome(biome).name}`,
    subtitle: 'Infinite Starfall scaling — push your build past all limits!',
    biome,
  };
};

/**
 * Canonical Adventure `LEVELS` IDs drawn for each Act & encounter tier.
 * Strictly non-overlapping across tiers within each Act AND across Acts 1–3
 * (53 unique levels / 53 unique canonical enemies). Every enemy name, taunt,
 * board hazard, and Set-Parry Counter comes directly from Adventure's shared
 * `LEVELS` + `resolveParrySpec` — zero custom copies.
 */
export const ACT_LEVEL_POOLS: Record<1 | 2 | 3, Record<'skirmish' | 'elite' | 'boss', readonly string[]>> = {
  1: {
    skirmish: ['1-7', '1-8', '1-9', '1-5F', '2-1', '2-2', '2-3', '2-4', '2-5', '2-6', '2-7', '2-8', '2-9'],
    elite: ['2-5C', '2-8B', '2-9P', '3-7'],
    boss: ['1-10', '2-10'],
  },
  2: {
    skirmish: ['3-1', '3-2', '3-3', '3-4', '3-5', '3-5P', '3-6', '3-8', '3-9'],
    elite: ['3-3E', '3-3E2', '3-8E', '4-8'],
    boss: ['3-10', '4-5E'],
  },
  3: {
    skirmish: ['4-1', '4-2', '4-3', '4-4', '4-5', '4-6', '4-7', '4-9', '4-10', '5-4'],
    elite: ['4-2E', '4-2E2', '4-7E', '4-7E2', '5-3'],
    boss: ['4-11', '5-1', '5-2', '5-5'],
  },
};

const ALL_POOL_LEVEL_IDS: readonly string[] = [
  ...ACT_LEVEL_POOLS[1].skirmish,
  ...ACT_LEVEL_POOLS[1].elite,
  ...ACT_LEVEL_POOLS[1].boss,
  ...ACT_LEVEL_POOLS[2].skirmish,
  ...ACT_LEVEL_POOLS[2].elite,
  ...ACT_LEVEL_POOLS[2].boss,
  ...ACT_LEVEL_POOLS[3].skirmish,
  ...ACT_LEVEL_POOLS[3].elite,
  ...ACT_LEVEL_POOLS[3].boss,
];

/** Canonical enemy display name for a given Adventure level id. */
export const canonicalLevelEnemyName = (levelId: string): string => {
  const srcLevel = getLevel(levelId);
  const srcFoe = srcLevel.foes[0];
  return srcFoe.enemy ?? srcFoe.name ?? srcLevel.name;
};

export interface SpireActCurve {
  start: number;
  end: number;
  eliteMult: number;
  boss: number;
  timer: number;
  skirmishTimer: number;
}

/**
 * Exponential Starfall Summit HP curve per Act (row 0..5 = floors, row 6 = Boss).
 * Externalized as a single tunable table (Sakurai Ep. #162) shared verbatim by
 * encounter generation and `posthogBreakdown.ts` analytics.
 *
 * Calibrated empirically via `SPIRE_BALANCE_REPORT=1` for 9–13 Set climax fights
 * under the 4-axis multiplicative engine, permanent ascending Evolutions, late-term
 * Scaling Passives, uncapped Weapon Growth, and rate-amplifying cross-floor Resonance:
 *  - Act 1 F1 (`100`) → Act 1 Boss (`1,650`, 16.5× F1)
 *  - Act 2 F8 (`1,750`) → Act 2 Boss (`42,000`, 420× F1)
 *  - Act 3 F15 (`34,000`) → Act 3 Boss (`1,050,000`, 10,500× F1)
 *  - Endless Act 4+ compounds `8.0×` per Act (`11.3M` → `90.7M` → `725M+`)
 */
export const SUMMIT_HP_CURVE: Readonly<Record<1 | 2 | 3, SpireActCurve>> = {
  1: { start: 100, end: 640, eliteMult: 1.3, boss: 1650, timer: 112, skirmishTimer: 88 },
  2: { start: 1750, end: 13000, eliteMult: 1.36, boss: 42000, timer: 110, skirmishTimer: 96 },
  3: { start: 34000, end: 260000, eliteMult: 1.44, boss: 1050000, timer: 92, skirmishTimer: 92 },
};

export const SUMMIT_ENDLESS_ACT_SCALE = 8.0;

export const spireActCurve = (act: number): SpireActCurve => {
  if (act <= 1) return SUMMIT_HP_CURVE[1];
  if (act === 2) return SUMMIT_HP_CURVE[2];
  if (act === 3) return SUMMIT_HP_CURVE[3];
  const endlessStep = act - 3;
  const scale = Math.pow(SUMMIT_ENDLESS_ACT_SCALE, endlessStep);
  return {
    start: Math.round(SUMMIT_HP_CURVE[3].end * 1.15 * scale),
    end: Math.round(SUMMIT_HP_CURVE[3].boss * 1.15 * scale),
    eliteMult: 1.48,
    boss: Math.round(SUMMIT_HP_CURVE[3].boss * 1.35 * scale),
    timer: Math.max(90, 125 - endlessStep * 4),
    skirmishTimer: Math.max(85, 114 - endlessStep * 4),
  };
};

/**
 * Canonical 1P Solo encounter HP & slotted timer for any `(act, row, kind, ascension)`.
 * Uses geometric per-row compounding (`start * (end / start)^rowFrac`) so every floor
 * accelerates smoothly on a log scale. Imported directly by `posthogBreakdown.ts`.
 */
export const expectedSpireEncounterBudget = (opts: {
  act: number;
  row: number;
  kind: 'skirmish' | 'elite' | 'boss';
  ascension?: number;
}): { hp: number; timer: number } => {
  const act = Math.max(1, Math.floor(opts.act));
  const curve = spireActCurve(act);
  const asc = ascensionModifiers(opts.ascension ?? 0);
  const rowFrac = Math.max(0, Math.min(1, opts.row / 5));
  const geometricRowHp = curve.start * Math.pow(curve.end / Math.max(1, curve.start), rowFrac);
  let hp =
    opts.kind === 'boss'
      ? curve.boss
      : Math.round(geometricRowHp * (opts.kind === 'elite' ? curve.eliteMult : 1));
  hp = Math.round(hp * asc.foeHpScale * (opts.kind === 'skirmish' ? 1 : asc.bossHpScale));

  const timerBase =
    opts.kind === 'boss'
      ? curve.timer + 20
      : opts.kind === 'elite'
        ? curve.timer + 10
        : curve.skirmishTimer + (act === 1 ? opts.row * 3 : 0);
  const timer = Math.max(60, Math.round(timerBase * asc.timerScale));
  return { hp, timer };
};

export const generateSpireEncounter = (o: {
  act: number;
  row: number;
  kind: 'skirmish' | 'elite' | 'boss';
  ascension: number;
  rng: Rng;
  id: string;
  excludeEnemies?: ReadonlySet<string>;
  mustExcludeEnemies?: ReadonlySet<string>;
  dailyMutatorId?: SummitDailyMutatorId;
}): SpireEncounter => {
  const { act, row, kind, ascension, rng, id, excludeEnemies, mustExcludeEnemies, dailyMutatorId } = o;
  const theme = actThemeFor(act);
  const asc = ascensionModifiers(ascension);
  const dailyMod = dailyMutatorModifiers(dailyMutatorId);
  const { hp: baseHp, timer } = expectedSpireEncounterBudget({ act, row, kind, ascension });

  const actBucket: 1 | 2 | 3 = act <= 1 ? 1 : act === 2 ? 2 : 3;
  const primaryPool = ACT_LEVEL_POOLS[actBucket][kind];
  const notExcluded = (pool: readonly string[], excluded?: ReadonlySet<string>) =>
    excluded && excluded.size > 0
      ? pool.filter(lvlId => !excluded.has(canonicalLevelEnemyName(lvlId)))
      : [...pool];

  let candidates = notExcluded(primaryPool, excludeEnemies);
  if (candidates.length === 0 && excludeEnemies && excludeEnemies.size > 0) {
    // Fallback 1 (e.g. Endless Act 4+): unseen encounters of the same tier from other Acts
    const sameKindAllActs = [
      ...ACT_LEVEL_POOLS[1][kind],
      ...ACT_LEVEL_POOLS[2][kind],
      ...ACT_LEVEL_POOLS[3][kind],
    ];
    candidates = notExcluded(sameKindAllActs, excludeEnemies);
  }
  if (candidates.length === 0 && excludeEnemies && excludeEnemies.size > 0) {
    // Fallback 2 (deep Endless Act 5+): ANY unseen encounter across all pools before allowing a repeat
    candidates = notExcluded(ALL_POOL_LEVEL_IDS, excludeEnemies);
  }
  if (candidates.length === 0 && mustExcludeEnemies && mustExcludeEnemies.size > 0) {
    // Fallback 3 (ultra-deep Endless after all 53 unique enemies seen): still keep the current Act map duplicate-free
    candidates = notExcluded(primaryPool, mustExcludeEnemies);
    if (candidates.length === 0) {
      candidates = notExcluded(ALL_POOL_LEVEL_IDS, mustExcludeEnemies);
    }
  }
  const pickedLevelId = rng.pick(candidates.length > 0 ? candidates : primaryPool);
  const srcLevel = getLevel(pickedLevelId);
  const srcFoe = srcLevel.foes[0];
  const srcParry = resolveParrySpec(srcLevel, srcFoe);

  // Smooth Summit Parry Onboarding:
  // - Act 1 Skirmishes rows 0..2: pure timing `{ kind: 'any' }` (unless Ascension 5+)
  // - Act 1 Skirmishes rows 3..5: simple single-trait `{ kind: 'color' | 'shape' }` counters (unless Ascension 5+)
  // - Act 1 Elites, Act 1 Boss, and Act 2+: full canonical trait-count/number/Rainbow counters
  const rawCounter: ParryRequirement = srcParry?.counter ?? { kind: 'any' };
  let counter: ParryRequirement;
  if (act === 1 && kind === 'skirmish' && row <= 2 && !asc.earlySpecificCounters) {
    counter = { kind: 'any' };
  } else if (act === 1 && kind === 'skirmish' && row >= 3 && row <= 5 && !asc.earlySpecificCounters) {
    if (rawCounter.kind === 'color' || rawCounter.kind === 'shape') {
      counter = rawCounter;
    } else {
      counter =
        rng.next() < 0.5
          ? { kind: 'color', color: rng.pick(SIMPLE_PARRY_COLORS) }
          : { kind: 'shape', shape: rng.pick(SIMPLE_PARRY_SHAPES) };
    }
  } else {
    counter = rawCounter;
  }

  const baseCooldown = srcParry?.cooldownMs ?? (kind === 'boss' ? 12000 : kind === 'elite' ? 12500 : 13500);
  const baseWindup = srcParry?.windupMs ?? (counter.kind === 'any' ? 15000 : 15500);
  const effectiveParryScale = asc.parrySpeedScale * dailyMod.parrySpeedScale;
  const parry: ParrySpec = {
    ...(srcParry ?? {}),
    attackName: srcParry?.attackName ?? 'Wild Lunge',
    icon: srcParry?.icon ?? 'lorc/sword-clash',
    counter,
    cooldownMs: Math.max(8000, Math.round(baseCooldown * effectiveParryScale)),
    windupMs: Math.max(10500, Math.round(baseWindup * effectiveParryScale)),
    perfectWindowMs: srcParry?.perfectWindowMs ?? PARRY_RULES.perfectWindowMs,
    penalty: srcParry?.penalty === 'time' ? 'time' : 'heart',
  };

  let hazards: LevelHazards | undefined = srcLevel.rules.hazards ? { ...srcLevel.rules.hazards } : undefined;
  if (asc.extraHazards && kind !== 'skirmish' && !hazards) {
    hazards = { timeBombs: { every: 11, seconds: 16 } };
  }

  const shadingSurge = act >= 3 || (act === 2 && kind === 'boss');

  const rawCoinReward =
    kind === 'boss'
      ? 70 + act * 20
      : kind === 'elite'
        ? 52 + act * 16
        : 28 + act * 10 + row * 3;
  const coinReward =
    kind === 'elite' ? Math.round(rawCoinReward * dailyMod.eliteCoinScale) : rawCoinReward;

  const difficulty = Math.min(
    5,
    Math.max(1, act + (kind === 'boss' ? 2 : kind === 'elite' ? 1 : row >= 4 ? 1 : 0))
  ) as 1 | 2 | 3 | 4 | 5;

  const foeName = srcFoe.enemy ?? srcFoe.name ?? srcLevel.name;

  return {
    id,
    name: foeName,
    kind,
    biome: theme.biome,
    foes: [{ ...srcFoe, hp: baseHp, parry }],
    timer,
    boardSize: act >= 2 || kind !== 'skirmish' ? 15 : 12,
    shadingSurge,
    ...(hazards ? { hazards } : {}),
    coinReward,
    difficulty,
    parry,
  };
};
