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
import type { BiomeId, FinaleBossSlug, LevelHazards, ParryRequirement, ParrySpec } from '@/adventure/types';
import { buildSpireDimensionProfile, canReach4D, FINALE_BOSS_DIMENSIONS } from '@/adventure/data/dimensions';
import { getLevel } from '@/adventure/data/levels';
import { FINALE_BOSS_PARRIES, PARRY_RULES, resolveParrySpec } from '@/adventure/data/parry';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import {
  FINALE_BOSS_PROFILES,
  FINALE_BOSS_SLUGS,
  resolveAlienSlug,
  resolveCanonicalEnemyName,
} from '@/utils/alienRoster';
import type { Rng } from '@/adventure/engine/rng';
import type { SummitDailyMutatorId } from '@/adventure/dailySeed';
import type { SpireEncounter } from '../types';
import { ascensionModifiers } from './ascensions';
import { dailyMutatorModifiers } from './dailyModifiers';

/** All 3 Slay-the-Spire Finale Overlords rotating across Starfall Summit Peak Boss climbs. */
export const SUMMIT_FINALE_BOSS_SLUGS: readonly FinaleBossSlug[] = FINALE_BOSS_SLUGS;

const SIMPLE_PARRY_COLORS: readonly Color[] = ['red', 'green', 'purple'];
const SIMPLE_PARRY_SHAPES: readonly Shape[] = ['oval', 'squiggle', 'diamond'];

/** Every valid Armory weapon id shared between Adventure Mode and Starfall Summit. */
export const SPIRE_WEAPON_POOL: readonly string[] = ALL_ARMORY_WEAPON_IDS;

/** Standard Starfall Summit runs complete after defeating the Act 1 Final Summit Boss (9 rows: Act 1 + 2 extra enemies + Final Boss). */
export const FINAL_SUMMIT_ACT = 1;

/** Every fighter brings 1 static, strongly synergistic damaging starter weapon to Starfall Summit. */
export interface FighterStarterKit {
  fighter: CharacterName;
  starterWeapon: string;
  maxHearts: number;
  startingCoins: number;
  startingHints: number;
  tagline: string;
}

export const STARTER_KITS: Record<CharacterName, FighterStarterKit> = {
  'Orange Tabby': {
    fighter: 'Orange Tabby',
    starterWeapon: 'blast-powder',
    maxHearts: 10,
    startingCoins: 165,
    startingHints: 3,
    tagline: 'Blast brawler — detonates clusters with Blast Powder and shrugs off early hits with Nine Lives.',
  },
  'Sly Fox': {
    fighter: 'Sly Fox',
    starterWeapon: 'snowball',
    maxHearts: 8,
    startingCoins: 115,
    startingHints: 2,
    tagline: 'Blistering Streaks engine — fast clean matches ramp Snowball stacks into huge bursts.',
  },
  Corgi: {
    fighter: 'Corgi',
    starterWeapon: 'twin-seed',
    maxHearts: 9,
    startingCoins: 150,
    startingHints: 2,
    tagline: 'Bonus-card engine — fills the board with Fetch Power cards and pops extra matches with Twin Seed.',
  },
  Panda: {
    fighter: 'Panda',
    starterWeapon: 'thorn-bush',
    maxHearts: 9,
    startingCoins: 150,
    startingHints: 2,
    tagline: 'Last Stand brawler — drop down to 1 heart to double all damage, backed by Thorn Bush.',
  },
  'Emperor Penguin': {
    fighter: 'Emperor Penguin',
    starterWeapon: 'rainbow-charm',
    maxHearts: 8,
    startingCoins: 135,
    startingHints: 2,
    tagline: 'Deliberate Rainbow sniper — Rainbow Charm bursts, Patience hits & Deep Freeze clock locks.',
  },
  Axolotl: {
    fighter: 'Axolotl',
    starterWeapon: 'echo-stone',
    maxHearts: 9,
    startingCoins: 130,
    startingHints: 3,
    tagline: 'Echo & Tidal Counter — wider Perfect Parries and Big Scoop Echo Stone chains.',
  },
  'Cairn Turtle': {
    fighter: 'Cairn Turtle',
    starterWeapon: 'mirror-shard',
    maxHearts: 9,
    startingCoins: 130,
    startingHints: 2,
    tagline: 'Turtle Spot anchor — grows one board spot +10 every match on it, stacking Mirror Shard slot power.',
  },
  'Ember Tiger': {
    fighter: 'Ember Tiger',
    starterWeapon: 'flint-spark',
    maxHearts: 9,
    startingCoins: 160,
    startingHints: 2,
    tagline: 'Escalating Ember chainer — lights 8s Embers for +15, +30, +45… streaks alongside scorching Flint Spark fire.',
  },
  'Plump Pig': {
    fighter: 'Plump Pig',
    starterWeapon: 'odd-one-out',
    maxHearts: 8,
    startingCoins: 130,
    startingHints: 2,
    tagline: 'Chromatic Ladder virtuoso — pairs Odd One Out strikes with escalating trait-count multipliers.',
  },
  'Bandit Raccoon': {
    fighter: 'Bandit Raccoon',
    starterWeapon: 'greedy-chest',
    maxHearts: 10,
    startingCoins: 175,
    startingHints: 2,
    tagline: 'Contraband Stamp hustler — turns 1-feature near-misses into heist matches while fattening Greedy Chests.',
  },
  'Crafty Platypus': {
    fighter: 'Crafty Platypus',
    starterWeapon: 'magnet',
    maxHearts: 8,
    startingCoins: 125,
    startingHints: 2,
    tagline: 'Shell-game memory trickster — pairs stacked Magnet Marks with rising face-down blind chains.',
  },
  'Chill Capybara': {
    fighter: 'Chill Capybara',
    starterWeapon: 'rally-horn',
    maxHearts: 10,
    startingCoins: 170,
    startingHints: 3,
    tagline: 'Voltaic Stormcaller — All-Bolt matches add +1/+2 extra board traits for huge trait-step bursts while Rally Horn amps every 4th match.',
  },
  'Sleepy Sloth': {
    fighter: 'Sleepy Sloth',
    starterWeapon: 'war-drum',
    maxHearts: 9,
    startingCoins: 120,
    startingHints: 2,
    tagline: 'Slow Stretch napper — pause to power up hits, then chain fast War Drum sets.',
  },
  'March Hare': {
    fighter: 'March Hare',
    starterWeapon: 'glass-sword',
    maxHearts: 8,
    startingCoins: 115,
    startingHints: 2,
    tagline: '4/4 Beat Pocket conductor — builds on-beat Harmony stacks to empower razor-sharp Glass Sword hits.',
  },
  Monkey: {
    fighter: 'Monkey',
    starterWeapon: 'bounty-poster',
    maxHearts: 8,
    startingCoins: 130,
    startingHints: 2,
    tagline: 'Tap-order trickster — save your strongest Power, Holo, or Gold card for 3rd to triple its value, paired with Bounty Poster.',
  },
};

export interface ActTheme {
  title: string;
  subtitle: string;
  biome: BiomeId;
}

export const SUMMIT_ALPINE_REGION_NAMES: Readonly<Record<BiomeId, string>> = {
  meadow: 'Foothill Pines',
  woods: 'Timberline Trail',
  canyon: 'Ember Ridge',
  peaks: 'Frostbite Crags',
  summit: 'Starfall Apex',
};

export const summitRegionNameFor = (biome: BiomeId): string =>
  SUMMIT_ALPINE_REGION_NAMES[biome] ?? SUMMIT_ALPINE_REGION_NAMES.woods;

export const actThemeFor = (act: number): ActTheme => {
  const safeAct = Math.max(1, Math.floor(Number.isFinite(act) ? act : 1));
  if (safeAct === 1) {
    return {
      title: `Starfall Summit · ${SUMMIT_ALPINE_REGION_NAMES.woods}`,
      subtitle: 'Build your 6-weapon deck, awaken Elite Evolutions, and topple the Final Boss.',
      biome: 'woods',
    };
  }
  if (safeAct === 2) {
    return {
      title: `Endless Act 2 · ${SUMMIT_ALPINE_REGION_NAMES.canyon}`,
      subtitle: 'Counter-Parries intensify and builds catch fire.',
      biome: 'canyon',
    };
  }
  if (safeAct === 3) {
    return {
      title: `Endless Act 3 · ${SUMMIT_ALPINE_REGION_NAMES.summit}`,
      subtitle: 'Shading Surge & Summit Titans stand at the peak.',
      biome: 'summit',
    };
  }
  const endlessBiomes: BiomeId[] = ['peaks', 'canyon', 'summit'];
  const biome = endlessBiomes[(safeAct - 4) % endlessBiomes.length];
  return {
    title: `Endless Act ${safeAct} · ${SUMMIT_ALPINE_REGION_NAMES[biome]}`,
    subtitle: 'Infinite Starfall scaling — push your build past all limits!',
    biome,
  };
};

/**
 * Canonical Adventure `LEVELS` IDs drawn for each Act & encounter tier.
 * Strictly non-overlapping across tiers within each Act AND across Acts 1–3
 * (61 unique levels / 61 unique canonical enemies, including all 3 forked World 5
 * Finale Overlords). Every enemy name, taunt, board hazard, and Set-Parry Counter
 * comes directly from Adventure's shared `LEVELS` + `resolveParrySpec` — zero custom copies.
 */
export const ACT_LEVEL_POOLS: Record<1 | 2 | 3, Record<'skirmish' | 'elite' | 'boss', readonly string[]>> = {
  1: {
    skirmish: [
      '1-1',
      '1-2',
      '1-3',
      '1-4',
      '1-5',
      '1-6',
      '1-7',
      '1-8',
      '1-9',
      '1-5F',
      '2-1',
      '2-2',
      '2-3',
      '2-4',
      '2-5',
      '2-6',
      '2-7',
      '2-8',
      '2-9',
    ],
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
    boss: ['4-11', '5-1', '5-2', '5-5', '5-5B', '5-5C'],
  },
};

/**
 * Iconic early Adventure 1D→2D and 1D→2D→3D characters reserved for Summit Act 1
 * Battle 1 (Row 0), matching Battle 1's snappy 1-weapon 1D→2D (late 3D) pacing.
 */
export const ACT1_ROW0_OPENER_POOL: readonly string[] = [
  '1-1',
  '1-2',
  '1-3',
  '1-4',
  '1-5',
  '1-6',
  '1-7',
  '1-8',
  '1-5F',
  '2-1',
  '2-2',
  '2-3',
];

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
 * Act 1 skirmish & elite timer ramp by row (0..6):
 *  - Row 0 (Battle 1, 1 weapon): ~half timer (`85s`) for a brisk opener into Weapon #2.
 *  - Rows 1–4: ramp smoothly as the belt grows from 2 -> 4 weapons.
 *  - Rows 5–6 & Boss: full meaty length (`170–205s`) so 5–6 weapon builds & Evolutions shine.
 */
const ACT1_SKIRMISH_TIMER_BY_ROW: readonly number[] = [85, 115, 145, 155, 165, 175, 180];
const ACT1_ELITE_TIMER_BY_ROW: readonly number[] = [150, 155, 170, 180, 190, 195, 200];

/**
 * Exponential Starfall Summit HP curve per Act (9-row standard Summit: rows 0..6 = combat,
 * row 7 = Pre-Boss Prep, row 8 = Final Summit Boss).
 * Externalized as a single tunable table (Sakurai Ep. #162) shared verbatim by
 * encounter generation and `posthogBreakdown.ts` analytics.
 *
 * Calibrated empirically via headless simulation under unified convex trait scaling
 * (1T=×1, 2T=×2, 3T=×5, 4T=×25, 5T=×150) with a brisk 1-weapon Battle 1 opener (~half HP & ~half clock)
 * ramping into meatier ~14–19 match mid/late battles where Evolutions, trait ladders,
 * and scaling tracks shine.
 */
export const SUMMIT_HP_CURVE: Readonly<Record<1 | 2 | 3, SpireActCurve>> = {
  1: { start: 580, end: 36000, eliteMult: 1.25, boss: 53000, timer: 190, skirmishTimer: 170 },
  2: { start: 90000, end: 650000, eliteMult: 1.3, boss: 1750000, timer: 175, skirmishTimer: 160 },
  3: { start: 2250000, end: 12500000, eliteMult: 1.35, boss: 32000000, timer: 170, skirmishTimer: 155 },
};

export const SUMMIT_ENDLESS_ACT_SCALE = 5.0;

/**
 * Maximum safe 1P Endless curve base HP so even Ascension 20 × 8P Co-Op Boss HP
 * stays strictly below `1e15` (`COOP_MAX_BOSS_HP`) and `Number.MAX_SAFE_INTEGER`
 * while preserving strict `Boss > Elite > Row6Skirmish > Row0Skirmish` ordering.
 */
export const MAX_SAFE_ENDLESS_HP = 1_000_000_000_000_000;
const MAX_SAFE_ENDLESS_BASE = 25_000_000_000_000;
const DEEP_ENDLESS_ACT_GROWTH = 1.5;

export const spireActCurve = (act: number): SpireActCurve => {
  const safeAct = Math.max(1, Math.floor(Number.isFinite(act) ? act : 1));
  if (safeAct <= 1) return SUMMIT_HP_CURVE[1];
  if (safeAct === 2) return SUMMIT_HP_CURVE[2];
  if (safeAct === 3) return SUMMIT_HP_CURVE[3];
  const endlessStep = safeAct - 3;
  if (safeAct === 4) {
    const scale = SUMMIT_ENDLESS_ACT_SCALE;
    return {
      start: Math.round(SUMMIT_HP_CURVE[3].end * 1.15 * scale),
      end: Math.round(SUMMIT_HP_CURVE[3].boss * 1.15 * scale),
      eliteMult: 1.45,
      // Row 6 Elite = end * eliteMult (1.15 * 1.45 = 1.6675x), so Boss sits cleanly
      // above Row 6 Elite (~1.35x) while staying below Act+1 Floor 1.
      boss: Math.round(SUMMIT_HP_CURVE[3].boss * 2.25 * scale),
      timer: Math.max(135, 160 - endlessStep * 4),
      skirmishTimer: Math.max(125, 148 - endlessStep * 4),
    };
  }
  // Deep Endless (Act 5+): taper per-act growth cleanly so Acts 5..20+ stay strictly
  // monotonic (`nextStart > prevBoss` and `Boss > Elite > Skirmish`) without ever
  // overflowing `Number.MAX_SAFE_INTEGER` or `COOP_MAX_BOSS_HP` even at Asc 20 × 8P.
  const act4Boss = Math.round(SUMMIT_HP_CURVE[3].boss * 2.25 * SUMMIT_ENDLESS_ACT_SCALE);
  const deepStep = safeAct - 5;
  const rawBase = act4Boss * 1.08 * Math.pow(DEEP_ENDLESS_ACT_GROWTH, deepStep);
  const base = Number.isFinite(rawBase) ? Math.min(MAX_SAFE_ENDLESS_BASE, rawBase) : MAX_SAFE_ENDLESS_BASE;
  return {
    start: Math.round(base),
    end: Math.round(base * 1.18),
    eliteMult: 1.15,
    // Row 6 Elite = end * eliteMult = 1.357 * base < 1.45 * base = Boss < 1.50 * base = Act+1 Start
    boss: Math.round(base * 1.45),
    timer: Math.max(135, 160 - endlessStep * 4),
    skirmishTimer: Math.max(125, 148 - endlessStep * 4),
  };
};

/**
 * Canonical 1P Solo encounter HP & slotted timer for any `(act, row, kind, ascension)`.
 * Uses geometric per-row compounding (`start * (end / start)^rowFrac`) across combat rows 0..6
 * so every floor accelerates smoothly on a log scale. Imported directly by `posthogBreakdown.ts`.
 */
export const expectedSpireEncounterBudget = (opts: {
  act: number;
  row: number;
  kind: 'skirmish' | 'elite' | 'boss';
  ascension?: number;
}): { hp: number; timer: number } => {
  const act = Math.max(1, Math.floor(Number.isFinite(opts.act) ? opts.act : 1));
  const curve = spireActCurve(act);
  const asc = ascensionModifiers(opts.ascension ?? 0);
  const rowFrac = Math.max(0, Math.min(1, opts.row / 6));
  const geometricRowHp = curve.start * Math.pow(curve.end / Math.max(1, curve.start), rowFrac);
  let hp =
    opts.kind === 'boss'
      ? curve.boss
      : Math.round(geometricRowHp * (opts.kind === 'elite' ? curve.eliteMult : 1));
  hp = Math.min(
    MAX_SAFE_ENDLESS_HP,
    Math.max(1, Math.round(hp * asc.foeHpScale * (opts.kind === 'skirmish' ? 1 : asc.bossHpScale)))
  );

  const clampedRow = Math.max(0, Math.min(6, Math.round(opts.row)));
  const timerBase =
    opts.kind === 'boss'
      ? curve.timer + 20
      : opts.kind === 'elite'
        ? act === 1
          ? ACT1_ELITE_TIMER_BY_ROW[clampedRow]
          : curve.timer + 10
        : act === 1
          ? ACT1_SKIRMISH_TIMER_BY_ROW[clampedRow]
          : curve.skirmishTimer;
  const timer = Math.max(55, Math.round(timerBase * asc.timerScale));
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
  const effectiveParryScale = asc.parrySpeedScale * dailyMod.parrySpeedScale;

  // Slay-the-Spire 3-Boss Finale Pool:
  // Every Standard Summit climb (Act 1) and Endless Acts 2–3 deterministically selects
  // one of the THREE Supreme Alien Overlords (`all-the-brains`, `nebula-tri-hydra`,
  // `chrono-architect-zero`) without repeating until all 3 have been conquered!
  if (kind === 'boss') {
    const isExcludedBoss = (slug: FinaleBossSlug, set?: ReadonlySet<string>): boolean => {
      if (!set || set.size === 0) return false;
      const prof = FINALE_BOSS_PROFILES[slug];
      return (
        set.has(prof.alienName) ||
        set.has(prof.legacyKey) ||
        set.has(slug)
      );
    };
    const unseenFinale = SUMMIT_FINALE_BOSS_SLUGS.filter(
      slug => !isExcludedBoss(slug, excludeEnemies) && !isExcludedBoss(slug, mustExcludeEnemies)
    );
    const shouldPickFinaleOverlord =
      unseenFinale.length > 0 && (act <= 3 || unseenFinale.length > 0);
    if (shouldPickFinaleOverlord) {
      const pickedSlug = rng.pick(unseenFinale);
      const prof = FINALE_BOSS_PROFILES[pickedSlug];
      const rawParry = FINALE_BOSS_PARRIES[pickedSlug];
      const parry: ParrySpec = {
        ...rawParry,
        cooldownMs: Math.max(8000, Math.round(rawParry.cooldownMs * effectiveParryScale)),
        windupMs: Math.max(10500, Math.round(rawParry.windupMs * effectiveParryScale)),
      };
      const hazards: LevelHazards | undefined = asc.extraHazards
        ? { timeBombs: { every: 11, seconds: 16 } }
        : undefined;
      const dimensions = FINALE_BOSS_DIMENSIONS[pickedSlug];
      const coinReward = 90 + act * 25;
      const difficulty = Math.min(5, Math.max(1, act + 2)) as 1 | 2 | 3 | 4 | 5;
      return {
        id,
        name: prof.alienName,
        kind: 'boss',
        biome: theme.biome,
        foes: [
          {
            enemy: prof.alienName,
            alienSlug: prof.slug,
            name: prof.alienName,
            icon: prof.icon,
            hp: baseHp,
            taunt: prof.taunt,
            parry,
          },
        ],
        timer,
        boardSize: 15,
        shadingSurge: true,
        dimensions,
        ...(hazards ? { hazards } : {}),
        coinReward,
        difficulty,
        parry,
        finaleBossSlug: pickedSlug,
        bossArchetype: prof.archetype,
        prepHint: prof.prepHint,
      };
    }
  }

  // In the streamlined 9-row Act 1 Summit, rows 5 & 6 draw from Act 2 & Act 3 foe pools
  // and deep Endless Bosses (Act 4+ after all 3 Finale Overlords) draw from unseen Act Boss pools!
  const actBucket: 1 | 2 | 3 =
    act <= 1
      ? kind === 'boss'
        ? 3
        : row >= 6
          ? 3
          : row >= 5
            ? 2
            : 1
      : act === 2
        ? 2
        : 3;
  const primaryPool =
    act <= 1 && kind === 'boss'
      ? [...ACT_LEVEL_POOLS[1].boss, ...ACT_LEVEL_POOLS[2].boss, ...ACT_LEVEL_POOLS[3].boss]
      : act <= 1 && kind === 'skirmish' && row === 0
        ? ACT1_ROW0_OPENER_POOL
        : ACT_LEVEL_POOLS[actBucket][kind];
  const notExcluded = (pool: readonly string[], excluded?: ReadonlySet<string>) =>
    excluded && excluded.size > 0
      ? pool.filter(lvlId => {
          const enemyName = canonicalLevelEnemyName(lvlId);
          return !excluded.has(enemyName) && !excluded.has(resolveCanonicalEnemyName(enemyName));
        })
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
    // Fallback 3 (ultra-deep Endless after all 59 unique enemies seen): still keep the current Act map duplicate-free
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

  const dimensions = buildSpireDimensionProfile({
    act,
    row,
    kind,
    sourceLevelId: pickedLevelId,
    encounterId: id,
  });

  // Shading Surge is driven by the encounter's dimension profile (and always active on Endless Act 2 Boss / Act 3+)
  const shadingSurge = Boolean(dimensions.surge) || act >= 3 || (act === 2 && kind === 'boss');
  const boardSize = canReach4D(dimensions, shadingSurge) || act >= 2 || row >= 5 || kind !== 'skirmish' ? 15 : 12;

  const rawCoinReward =
    kind === 'boss'
      ? 90 + act * 25
      : kind === 'elite'
        ? 62 + act * 18
        : 32 + act * 10 + row * 4;
  const coinReward =
    kind === 'elite' ? Math.round(rawCoinReward * dailyMod.eliteCoinScale) : rawCoinReward;

  const difficulty = Math.min(
    5,
    Math.max(1, act + (kind === 'boss' ? 2 : kind === 'elite' ? 1 : row >= 5 ? 1 : 0))
  ) as 1 | 2 | 3 | 4 | 5;

  const foeName = srcFoe.enemy ?? srcFoe.name ?? srcLevel.name;
  const alienSlug = srcFoe.alienSlug ?? resolveAlienSlug(foeName);
  const { dimensions: _srcFoeDim, ...cleanSrcFoe } = srcFoe;

  return {
    id,
    name: foeName,
    kind,
    biome: theme.biome,
    foes: [{ ...cleanSrcFoe, ...(alienSlug ? { alienSlug } : {}), hp: baseHp, parry }],
    timer,
    boardSize,
    shadingSurge,
    dimensions,
    ...(hazards ? { hazards } : {}),
    coinReward,
    difficulty,
    parry,
  };
};
