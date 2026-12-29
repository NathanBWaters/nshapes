/**
 * Shared Property-Based Testing (PBT) Harness for Summit Peak (`src/lab/*`).
 *
 * Provides:
 *  1. `pbtParams(overrides?)` with deterministic defaults (`seed: 20260422`, `numRuns: 25`)
 *     and `PBT_NUM_RUNS` / `PBT_SEED` env overrides.
 *  2. `deepFreeze<T>(obj)` to catch any illegal in-place mutation across all pure engine APIs.
 *  3. `fast-check` arbitraries for seeds, canonical fighters, weapons, maxStacks-safe relics,
 *     board sizes, floors, and goal-directed Set selectors (`selectLabSmartSet`).
 *  4. Universal structural, conservation, and monotonicity checker (`assertSummitPeakInvariants`).
 *  5. State-space reachability tracker (`SummitPeakCoverageTracker`) covering deep combat
 *     and shop phenomena (`crit`, `superCrit`, `heal`, `overheal`, `blast`, `fire`, `laser`,
 *     `ricochet`, `echo`, `linkSnap`, `traitShift`, `shopLock`, `freeReroll`, `evoForge`, `endless`).
 */
import * as fc from 'fast-check';
import type { AttributeName,Card,CharacterName } from '@/types';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import {
  LAB_ATTRIBUTES,
  LAB_BIG_BRAIN_CHALLENGES,
  LAB_CRIMSON_DARE_MAP,
  LAB_CRIMSON_DARES,
  LAB_ENEMIES,
  LAB_ENEMY_ABILITIES,
  LAB_FIGHTER_PASSIVES,
  LAB_PEAK_BOSSES,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_SHOP_CRAFT_MAP,
  LAB_SHOP_CRAFTS,
  LAB_WEAPON_MAP,
  LAB_WEAPON_UNIONS,
  LAB_WEAPONS,
} from '@/lab/catalog';
import {
  allValidSetsWithWilds,
  classifyBoardSlot,
  createInitialRunDeck,
  createSeededDeckRng,
  DECK_MIN_CARDS,
  getBoardOccupancyBudget,
  isCardUnmatchable,
  type LabBoardCard,
} from '@/lab/deckEngine';
import { LAB_DIFFICULTIES } from '@/lab/difficulty';
import {
  computeLabLiveStats,
  findValidLabSets,
  getUnderstudyTargets,
  isLabCardMarked,
  LAB_FINAL_FLOOR,
  LAB_GRID_COLS,
  LAB_MAX_BOARD,
  LAB_MAX_CHAIN_STEPS,
  LAB_MAX_WEAPONS,
  LAB_MIN_BOARD,
  maxLabWeaponsFor,
} from '@/lab/engine';
import type {
  CardMaterial,
  CardStamp,
  ChainStep,
  CrimsonDareId,
  LabDeckCard,
  LabDifficultyId,
  LabEnemyAbilityId,
  LabFightState,
  LabPresetId,
  LabRunState,
  LabWeaponSlot,
} from '@/lab/types';

// ─── 1. Canonical Summit Peak Registries ─────────────────────────────────────

export const ALL_LAB_FIGHTERS: readonly CharacterName[] = [...CANONICAL_FIGHTER_LIST];
export const ALL_LAB_WEAPON_IDS: readonly string[] = LAB_WEAPONS.map(w => w.id);
export const ALL_LAB_RELIC_IDS: readonly string[] = LAB_RELICS.map(r => r.id);
export const ALL_LAB_PRESET_IDS: readonly LabPresetId[] = LAB_PRESETS.map(p => p.id);
export const ALL_LAB_DIFFICULTIES: readonly LabDifficultyId[] = LAB_DIFFICULTIES.map(d => d.id);
export const ALL_LAB_CRAFT_IDS: readonly string[] = LAB_SHOP_CRAFTS.map(c => c.id);
export const ALL_LAB_DARE_IDS: readonly CrimsonDareId[] = LAB_CRIMSON_DARES.map(d => d.id);
export const ALL_LAB_ENEMY_ABILITY_IDS: readonly LabEnemyAbilityId[] = LAB_ENEMY_ABILITIES.map(a => a.id);
export const ALL_LAB_PEAK_BOSS_SLUGS: readonly string[] = LAB_PEAK_BOSSES.map(b => b.slug);
export const ALL_LAB_ICONIC_UNION_IDS: readonly string[] = LAB_WEAPON_UNIONS.map(u => u.id);
export const ALL_LAB_BIG_BRAIN_RELIC_IDS: readonly string[] = LAB_BIG_BRAIN_CHALLENGES.map(c => c.relicId);
export const ALL_LAB_SIGNATURE_RELIC_IDS: readonly string[] = LAB_RELICS.filter(r => Boolean(r.signatureOf)).map(r => r.id);

export {
  LAB_ATTRIBUTES,
  LAB_BIG_BRAIN_CHALLENGES,
  LAB_CRIMSON_DARES,
  LAB_ENEMIES,
  LAB_ENEMY_ABILITIES,
  LAB_FIGHTER_PASSIVES,
  LAB_PEAK_BOSSES,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_SHOP_CRAFTS,
  LAB_WEAPON_MAP,
  LAB_WEAPON_UNIONS,
  LAB_WEAPONS,
};

// ─── 2. Deterministic Runner Defaults ────────────────────────────────────────

/**
 * Deterministic `fc.assert` parameters tuned to keep `npm run test:fast` snappy
 * while honoring `PBT_NUM_RUNS` and `PBT_SEED` overrides for deep sweeps.
 */
export const pbtParams = <T = unknown>(overrides: fc.Parameters<T> = {}): fc.Parameters<T> => {
  const envRuns = process.env.PBT_NUM_RUNS ? Number(process.env.PBT_NUM_RUNS) : NaN;
  const envSeed = process.env.PBT_SEED ? Number(process.env.PBT_SEED) : NaN;
  const defaultNumRuns = Number.isFinite(envRuns) && envRuns > 0 ? Math.floor(envRuns) : 25;
  const defaultSeed = Number.isFinite(envSeed) ? Math.floor(envSeed) : 20260422;
  return {
    seed: defaultSeed,
    numRuns: defaultNumRuns,
    ...overrides,
    ...(Number.isFinite(envRuns) && envRuns > 0 && overrides.numRuns !== undefined
      ? { numRuns: Math.max(1, Math.round(envRuns)) }
      : {}),
  };
};

// ─── 3. Cycle-Safe Deep-Freeze Immutability Guard ────────────────────────────

const DEEP_FROZEN_CACHE = new WeakSet<object>();

const makeFrozenSetter = (key: string | symbol) => () => {
  throw new TypeError(`[SummitPeak PBT deepFreeze] Illegal mutation of frozen property "${String(key)}"`);
};

const throwFrozenArray = () => {
  throw new TypeError('[SummitPeak PBT deepFreeze] Illegal mutation of frozen Array');
};

const throwFrozenMap = () => {
  throw new TypeError('[SummitPeak PBT deepFreeze] Illegal mutation of frozen Map');
};

const throwFrozenSet = () => {
  throw new TypeError('[SummitPeak PBT deepFreeze] Illegal mutation of frozen Set');
};

const ARRAY_MUTATORS = [
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
] as const;

const freezeRecursive = (value: unknown, visiting: WeakSet<object>): void => {
  if (value === null || typeof value !== 'object') return;
  const obj = value as object;
  if (DEEP_FROZEN_CACHE.has(obj) || visiting.has(obj)) return;
  visiting.add(obj);

  if (obj instanceof Set) {
    for (const item of obj) freezeRecursive(item, visiting);
    if (!Object.isFrozen(obj)) {
      Object.defineProperties(obj, {
        add: { value: throwFrozenSet, writable: false, configurable: false },
        delete: { value: throwFrozenSet, writable: false, configurable: false },
        clear: { value: throwFrozenSet, writable: false, configurable: false },
      });
      Object.freeze(obj);
    }
  } else if (obj instanceof Map) {
    for (const [k, v] of obj.entries()) {
      freezeRecursive(k, visiting);
      freezeRecursive(v, visiting);
    }
    if (!Object.isFrozen(obj)) {
      Object.defineProperties(obj, {
        set: { value: throwFrozenMap, writable: false, configurable: false },
        delete: { value: throwFrozenMap, writable: false, configurable: false },
        clear: { value: throwFrozenMap, writable: false, configurable: false },
      });
      Object.freeze(obj);
    }
  } else if (Array.isArray(obj)) {
    const canTrap = !Object.isFrozen(obj);
    for (let i = 0; i < obj.length; i++) {
      const desc = Object.getOwnPropertyDescriptor(obj, i);
      if (desc && 'value' in desc) {
        const itemVal = desc.value;
        freezeRecursive(itemVal, visiting);
        if (canTrap && desc.configurable) {
          Object.defineProperty(obj, i, {
            get: () => itemVal,
            set: makeFrozenSetter(String(i)),
            enumerable: desc.enumerable ?? true,
            configurable: false,
          });
        }
      }
    }
    if (canTrap) {
      for (const m of ARRAY_MUTATORS) {
        Object.defineProperty(obj, m, {
          value: throwFrozenArray,
          writable: false,
          configurable: false,
          enumerable: false,
        });
      }
      Object.freeze(obj);
    }
  } else {
    const canTrap = !Object.isFrozen(obj);
    const keys: (string | symbol)[] = [
      ...Object.getOwnPropertyNames(obj),
      ...Object.getOwnPropertySymbols(obj),
    ];
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const desc = Object.getOwnPropertyDescriptor(obj, key);
      if (desc && 'value' in desc) {
        const propVal = desc.value;
        freezeRecursive(propVal, visiting);
        if (canTrap && desc.configurable) {
          Object.defineProperty(obj, key, {
            get: () => propVal,
            set: makeFrozenSetter(key),
            enumerable: desc.enumerable ?? true,
            configurable: false,
          });
        }
      }
    }
    if (canTrap) Object.freeze(obj);
  }

  visiting.delete(obj);
  DEEP_FROZEN_CACHE.add(obj);
};

/**
 * Recursively freeze plain objects, arrays, Maps, and Sets (guarding cycles).
 * Any accidental in-place mutation throws `TypeError` immediately.
 */
export const deepFreeze = <T>(obj: T): T => {
  if (obj === null || typeof obj !== 'object') return obj;
  freezeRecursive(obj, new WeakSet<object>());
  return obj;
};

// ─── 4. Summit Peak fast-check Arbitraries ───────────────────────────────────

export const arbLabSeed: fc.Arbitrary<number> = fc.integer({ min: 1, max: 0x7fffffff });

export const arbLabFighter: fc.Arbitrary<CharacterName> = fc.constantFrom(
  ...(ALL_LAB_FIGHTERS as [CharacterName, ...CharacterName[]])
);

export const arbLabPresetId: fc.Arbitrary<LabPresetId> = fc.constantFrom(
  ...(ALL_LAB_PRESET_IDS as [LabPresetId, ...LabPresetId[]])
);

export const arbLabWeaponId: fc.Arbitrary<string> = fc.constantFrom(
  ...(ALL_LAB_WEAPON_IDS as [string, ...string[]])
);

export const arbLabRelicId: fc.Arbitrary<string> = fc.constantFrom(
  ...(ALL_LAB_RELIC_IDS as [string, ...string[]])
);

/** Unique Summit Peak weapon belt of length `[min, max]` (capped at `LAB_MAX_WEAPONS`). */
export const arbLabWeaponBelt = (min = 1, max = LAB_MAX_WEAPONS): fc.Arbitrary<string[]> => {
  const lo = Math.max(0, Math.min(min, LAB_MAX_WEAPONS));
  const hi = Math.max(lo, Math.min(max, LAB_MAX_WEAPONS));
  return fc.uniqueArray(arbLabWeaponId, { minLength: lo, maxLength: hi });
};

/**
 * Stackable Summit Peak relic loadout of length `[min, max]` that respects each
 * relic's `maxStacks` cap cleanly.
 */
export const arbLabRelicLoadout = (min = 0, max = 8): fc.Arbitrary<string[]> =>
  fc.array(arbLabRelicId, { minLength: min, maxLength: max }).map(raw => {
    const counts = new Map<string, number>();
    const out: string[] = [];
    for (const id of raw) {
      const def = LAB_RELIC_MAP.get(id);
      if (!def) continue;
      const cur = counts.get(id) ?? 0;
      if (def.maxStacks !== undefined && cur >= def.maxStacks) continue;
      counts.set(id, cur + 1);
      out.push(id);
    }
    return out;
  });

export const arbLabBoardSize: fc.Arbitrary<6 | 9 | 12 | 15 | 18> = fc.constantFrom(6, 9, 12, 15, 18);

export const arbLabAnyBoardSize: fc.Arbitrary<number> = fc.integer({ min: 3, max: 18 });

export const arbLabFloor = (min = 1, max = 12): fc.Arbitrary<number> =>
  fc.integer({ min, max });

export const arbLabDifficulty: fc.Arbitrary<LabDifficultyId> = fc.constantFrom(
  ...(ALL_LAB_DIFFICULTIES as [LabDifficultyId, ...LabDifficultyId[]])
);

export const arbLabCraftId: fc.Arbitrary<string> = fc.constantFrom(
  ...(ALL_LAB_CRAFT_IDS as [string, ...string[]])
);

export const arbLabDareId: fc.Arbitrary<CrimsonDareId> = fc.constantFrom(
  ...(ALL_LAB_DARE_IDS as [CrimsonDareId, ...CrimsonDareId[]])
);

export const arbLabEnemyAbilityId: fc.Arbitrary<LabEnemyAbilityId> = fc.constantFrom(
  ...(ALL_LAB_ENEMY_ABILITY_IDS as [LabEnemyAbilityId, ...LabEnemyAbilityId[]])
);

export const arbLabPeakBossSlug: fc.Arbitrary<string> = fc.constantFrom(
  ...(ALL_LAB_PEAK_BOSS_SLUGS as [string, ...string[]])
);

export const arbLabIconicUnionId: fc.Arbitrary<string> = fc.constantFrom(
  ...(ALL_LAB_ICONIC_UNION_IDS as [string, ...string[]])
);

export const arbLabEvoBranch: fc.Arbitrary<'A' | 'B'> = fc.constantFrom<'A' | 'B'>('A', 'B');

/**
 * Generates realistic multi-slot belts supporting duplicates, Self-Fuses,
 * Iconic Cross-Unions, and Branch A/B evolutions.
 */
export const arbLabWeaponSlots = (min = 1, max = LAB_MAX_WEAPONS): fc.Arbitrary<LabWeaponSlot[]> => {
  const lo = Math.max(0, Math.min(min, LAB_MAX_WEAPONS));
  const hi = Math.max(lo, Math.min(max, LAB_MAX_WEAPONS));
  const arbSlot: fc.Arbitrary<Omit<LabWeaponSlot, 'uid'>> = fc.oneof(
    {
      weight: 5,
      arbitrary: fc.record({
        id: arbLabWeaponId,
        evolvedBranch: fc.option(arbLabEvoBranch, { nil: undefined }),
      }),
    },
    {
      weight: 2,
      arbitrary: arbLabWeaponId.map(id => ({
        id,
        unionPartnerId: id,
        unionId: `self-union:${id}`,
        unionName: `Super ${LAB_WEAPON_MAP.get(id)?.name ?? id}`,
      })),
    },
    {
      weight: 2,
      arbitrary: arbLabIconicUnionId.map(uid => {
        const u = LAB_WEAPON_UNIONS.find(x => x.id === uid)!;
        return {
          id: u.parentA,
          unionPartnerId: u.parentB,
          unionId: u.id,
          unionName: u.name,
        };
      }),
    }
  );
  return fc.array(arbSlot, { minLength: lo, maxLength: hi }).map(list =>
    list.map((slot, idx) => ({ ...slot, uid: `pbt-slot-${idx}-${slot.id}` }))
  );
};

/**
 * Generates mutated persistent decks (`15..81` cards) carrying arbitrary
 * Glass/Gold/Steel materials, single-trait wildMasks, pop-off stamps,
 * Retrigger, Sticky charges, and Cursed Chests.
 */
export const arbLabMutatedDeck = (minSize = DECK_MIN_CARDS, maxSize = 81): fc.Arbitrary<LabDeckCard[]> =>
  fc
    .record({
      seed: arbLabSeed,
      targetSize: fc.integer({ min: Math.max(DECK_MIN_CARDS, minSize), max: Math.min(81, maxSize) }),
      steelCount: fc.integer({ min: 0, max: 6 }),
      glassCount: fc.integer({ min: 0, max: 8 }),
      goldCount: fc.integer({ min: 0, max: 6 }),
      wildCount: fc.integer({ min: 0, max: 5 }),
      stampCount: fc.integer({ min: 0, max: 8 }),
      stickyCount: fc.integer({ min: 0, max: 6 }),
      retriggerCount: fc.integer({ min: 0, max: 4 }),
      cursedChestCount: fc.integer({ min: 0, max: 4 }),
    })
    .map(cfg => {
      const rng = createSeededDeckRng(cfg.seed);
      const base = createInitialRunDeck(rng).slice(0, cfg.targetSize);
      const stampsPool: readonly CardStamp[] = ['oil', 'powder', 'prism', 'mirror', 'time_crystal'];
      const traitsPool = ['shape', 'color', 'number', 'shading'] as const;
      const pickIdx = (offset: number) => (Math.floor(rng() * base.length) + offset) % base.length;
      const applyMat = (count: number, material: CardMaterial) => {
        for (let i = 0; i < Math.min(count, base.length); i++) {
          const idx = pickIdx(i * 7);
          base[idx] = { ...base[idx], material };
        }
      };
      applyMat(cfg.glassCount, 'glass');
      applyMat(cfg.goldCount, 'gold');
      applyMat(cfg.steelCount, 'steel');
      for (let i = 0; i < Math.min(cfg.wildCount, base.length); i++) {
        const idx = pickIdx(i * 11 + 3);
        const t = traitsPool[i % traitsPool.length];
        if (base[idx].material !== 'steel') {
          base[idx] = { ...base[idx], wildMask: { [t]: true } };
        }
      }
      for (let i = 0; i < Math.min(cfg.stampCount, base.length); i++) {
        const idx = pickIdx(i * 13 + 5);
        const st = stampsPool[i % stampsPool.length];
        base[idx] = { ...base[idx], stamps: [...new Set([...(base[idx].stamps ?? []), st])] };
      }
      for (let i = 0; i < Math.min(cfg.stickyCount, base.length); i++) {
        const idx = pickIdx(i * 5 + 2);
        if (base[idx].material !== 'steel') {
          base[idx] = { ...base[idx], stickyCharges: 2 };
        }
      }
      for (let i = 0; i < Math.min(cfg.retriggerCount, base.length); i++) {
        const idx = pickIdx(i * 3 + 1);
        if (base[idx].material !== 'steel') {
          base[idx] = { ...base[idx], retriggerCount: 1 };
        }
      }
      for (let i = 0; i < Math.min(cfg.cursedChestCount, base.length); i++) {
        const idx = pickIdx(i * 17 + 1);
        if (base[idx].material !== 'steel') {
          base[idx] = { ...base[idx], isCursedChest: true };
        }
      }
      return base;
    });

/** Adversarial timer delta inputs covering `NaN`, `±Infinity`, negative, zero, and realistic ms ticks. */
export const arbAdversarialDt: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -5000, -1, -0, 0),
  fc.integer({ min: 1, max: 60_000 })
);

export const arbLabTraitSet: fc.Arbitrary<AttributeName[]> = fc.constantFrom(
  ['shape', 'color'],
  ['color', 'number'],
  ['shape', 'number'],
  ['shape', 'color', 'number'],
  ['shape', 'color', 'shading'],
  ['color', 'number', 'shading'],
  ['shape', 'number', 'shading'],
  ['shape', 'color', 'number', 'shading']
);

export const arbLabAllTraitSubsets: fc.Arbitrary<AttributeName[]> = fc.constantFrom(
  ['shape'],
  ['color'],
  ['number'],
  ['shading'],
  ['shape', 'color'],
  ['shape', 'number'],
  ['shape', 'shading'],
  ['color', 'number'],
  ['color', 'shading'],
  ['number', 'shading'],
  ['shape', 'color', 'number'],
  ['shape', 'color', 'shading'],
  ['shape', 'number', 'shading'],
  ['color', 'number', 'shading'],
  ['shape', 'color', 'number', 'shading']
);

// ─── 5. Smart Goal-Seeking Set Selector for Summit Peak ──────────────────────

export type LabSmartSetGoal =
  | 'any'
  | 'rainbow'
  | 'all_unique'
  | 'all_bolts'
  | 'same_shape'
  | 'same_color'
  | 'marked'
  | 'holo'
  | 'linked'
  | 'touching'
  | 'gold'
  | 'high_slot';

export const ALL_LAB_SMART_GOALS: readonly LabSmartSetGoal[] = [
  'any',
  'rainbow',
  'all_unique',
  'all_bolts',
  'same_shape',
  'same_color',
  'marked',
  'holo',
  'linked',
  'touching',
  'gold',
  'high_slot',
] as const;

export const arbLabSmartGoal: fc.Arbitrary<LabSmartSetGoal> = fc.constantFrom(
  ...(ALL_LAB_SMART_GOALS as [LabSmartSetGoal, ...LabSmartSetGoal[]])
);

const areThreeTouching = (slots: readonly number[], cols = LAB_GRID_COLS): boolean => {
  if (slots.length !== 3) return false;
  const adj = (a: number, b: number) =>
    Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) + Math.abs((a % cols) - (b % cols)) === 1;
  const [a, b, c] = slots;
  const ab = adj(a, b);
  const bc = adj(b, c);
  const ac = adj(a, c);
  return (ab && bc) || (ab && ac) || (bc && ac);
};

/**
 * Pick a legal Set on `fight.board` targeting a specific Summit Peak synergy
 * (`rainbow`, `all_unique`, `all_bolts`, `marked`, `holo`, `linked`, `touching`, etc.).
 * Falls back to any legal Set when no Set matches `goal` unless `strict: true`.
 */
export const selectLabSmartSet = (
  fight: LabFightState,
  goal: LabSmartSetGoal = 'any',
  index = 0,
  opts?: { strict?: boolean; avoidSpikes?: boolean }
): Card[] | null => {
  const rawSets = findValidLabSets(fight.board, fight.activeAttributes);
  const sets =
    opts?.avoidSpikes
      ? (() => {
          const clean = rawSets.filter(s => s.every(c => !(c as LabBoardCard).isTrapSpike));
          return clean.length > 0 ? clean : rawSets;
        })()
      : rawSets;
  if (sets.length === 0) return null;

  const pick = (pool: Card[][]): Card[] => {
    const i = ((Math.floor(index) % pool.length) + pool.length) % pool.length;
    return pool[i];
  };

  if (goal === 'any') return pick(sets);

  const slotById = new Map<string, number>();
  fight.board.forEach((c, idx) => slotById.set(c.id, idx));
  const slotsOf = (set: readonly Card[]): number[] => set.map(c => slotById.get(c.id) ?? -1);

  const linkedSlots = new Set<number>();
  for (const conn of fight.connections) {
    linkedSlots.add(conn.positionA);
    linkedSlots.add(conn.positionB);
  }

  const colorActive = fight.activeAttributes.includes('color');
  const shapeActive = fight.activeAttributes.includes('shape');

  let candidates: Card[][] = [];
  switch (goal) {
    case 'rainbow':
      if (colorActive) {
        candidates = sets.filter(set => new Set(set.map(c => c.color)).size === 3);
      }
      break;
    case 'all_unique':
      candidates = sets.filter(set =>
        fight.activeAttributes.every(attr => new Set(set.map(c => c[attr])).size === 3)
      );
      break;
    case 'all_bolts':
      if (shapeActive) {
        candidates = sets.filter(set => set.every(c => c.shape === 'squiggle'));
      }
      break;
    case 'same_shape':
      if (shapeActive) {
        candidates = sets.filter(set => set[0].shape === set[1].shape && set[1].shape === set[2].shape);
      }
      break;
    case 'same_color':
      if (colorActive) {
        candidates = sets.filter(set => set[0].color === set[1].color && set[1].color === set[2].color);
      }
      break;
    case 'marked':
      candidates = sets.filter(set => set.some(isLabCardMarked));
      break;
    case 'holo':
      candidates = sets.filter(set => set.some(c => Boolean(c.holo)));
      break;
    case 'linked':
      candidates = sets.filter(set => slotsOf(set).some(s => linkedSlots.has(s)));
      break;
    case 'touching':
      candidates = sets.filter(set => areThreeTouching(slotsOf(set)));
      break;
    case 'gold':
      candidates = sets.filter(set => set.some(c => (c.bonusMoney ?? 0) > 0));
      break;
    case 'high_slot': {
      let bestSum = 0;
      for (const set of sets) {
        const sum = slotsOf(set).reduce((acc, s) => acc + (s >= 0 ? (fight.slotPower[s] ?? 0) : 0), 0);
        if (sum > bestSum) {
          bestSum = sum;
          candidates = [set];
        } else if (sum > 0 && sum === bestSum) {
          candidates.push(set);
        }
      }
      break;
    }
  }

  if (candidates.length > 0) return pick(candidates);
  return opts?.strict ? null : pick(sets);
};

// ─── 6. Universal Structural, Conservation & Monotonicity Invariants ─────────

const assertFiniteNumber = (val: unknown, path: string, ctx: string): number => {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`${ctx} Non-finite numeric field at ${path}: ${String(val)}`);
  }
  return val;
};

const assertNonNegativeFinite = (val: unknown, path: string, ctx: string): number => {
  const n = assertFiniteNumber(val, path, ctx);
  if (n < 0) {
    throw new Error(`${ctx} Negative numeric field at ${path}: ${n}`);
  }
  return n;
};

const assertAllObjectNumbersFinite = (
  obj: Record<string, unknown>,
  prefix: string,
  ctx: string,
  allowNegativeKeys?: ReadonlySet<string>
): void => {
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'number') {
      assertFiniteNumber(v, `${prefix}.${k}`, ctx);
      if (!allowNegativeKeys?.has(k) && v < 0) {
        throw new Error(`${ctx} Negative value at ${prefix}.${k}: ${v}`);
      }
    }
  }
};

const ATTR_ALLOW_NEGATIVE = new Set<string>(['boardSizeDelta']);

/** Canonical default values for every inactive card trait (`projectCardToActiveTraits`). */
export const CANONICAL_INACTIVE_TRAIT_VALUES = {
  shape: 'oval',
  color: 'red',
  number: 1,
  shading: 'solid',
} as const;

export interface SummitPeakInvariantOptions {
  /** Enforce canonical inactive-trait projection on every board card (default true). */
  strictProjection?: boolean;
  /** Enforce zero phantom `sourceRef` attribution to unowned gear (default true). */
  strictAttribution?: boolean;
  /** Enforce strict occupancy budget (`u <= maxClassU`, `u+p <= maxUP`, `|M\Spikes| >= 3`) & trap pointer integrity (default true). */
  strictOccupancy?: boolean;
  /** Enforce deck conservation & zero ephemeral/phantom leak into `run.deck` (default true). */
  strictDeck?: boolean;
}

const getOwnedWeaponIds = (run: LabRunState): Set<string> => {
  const owned = new Set<string>(run.weapons);
  if (Array.isArray(run.weaponSlots)) {
    for (const s of run.weaponSlots) {
      if (s?.id) owned.add(s.id);
      if (s?.unionPartnerId) owned.add(s.unionPartnerId);
    }
  }
  for (const t of getUnderstudyTargets(run)) {
    if (t) owned.add(t);
  }
  return owned;
};

/** Assert every card on `board` has canonical constant values on all traits not in `activeTraits`. */
export const assertCanonicalInactiveTraitProjection = (
  board: readonly Card[],
  activeTraits: readonly AttributeName[],
  ctx = 'projection'
): void => {
  const active = new Set<AttributeName>(activeTraits);
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (!active.has('shape') && c.shape !== CANONICAL_INACTIVE_TRAIT_VALUES.shape) {
      throw new Error(`${ctx}: board[${i}] (${c.id}) leaked inactive shape="${c.shape}" (active=[${activeTraits.join(',')}])`);
    }
    if (!active.has('color') && c.color !== CANONICAL_INACTIVE_TRAIT_VALUES.color) {
      throw new Error(`${ctx}: board[${i}] (${c.id}) leaked inactive color="${c.color}" (active=[${activeTraits.join(',')}])`);
    }
    if (!active.has('number') && c.number !== CANONICAL_INACTIVE_TRAIT_VALUES.number) {
      throw new Error(`${ctx}: board[${i}] (${c.id}) leaked inactive number=${c.number} (active=[${activeTraits.join(',')}])`);
    }
    if (!active.has('shading') && c.shading !== CANONICAL_INACTIVE_TRAIT_VALUES.shading) {
      throw new Error(`${ctx}: board[${i}] (${c.id}) leaked inactive shading="${c.shading}" (active=[${activeTraits.join(',')}])`);
    }
  }
};

/**
 * Universal invariant oracle for Summit Peak (`LabRunState` + optional `LabFightState`
 * + optional `prevRun` / `prevFight` transition comparison).
 *
 * Enforces:
 *  - Zero `NaN` / `±Infinity` across every numeric field & `computeLabLiveStats`
 *  - Bounded hearts (`0 <= hearts <= maxHearts`, `maxHearts >= 1`)
 *  - Non-negative coins & uncapped non-negative `slotPower[]`
 *  - Valid weapon belt (`<= maxLabWeaponsFor`, valid IDs, evolved subset)
 *  - Board validity: unique card IDs, `board.length` in `[6, 18]`,
 *    `findValidLabSets(...).length >= 1` (zero deadlock!), valid link endpoints
 *  - Canonical inactive-trait projection on every board card
 *  - Strict occupancy budget (`u <= maxClassU`, `u + p <= maxUP`, `|M \ Spikes| >= 3`) & trap pointer integrity
 *  - Zero phantom `sourceRef` attribution to unowned weapons/relics
 *  - Deck conservation (`|board_non_ephemeral| + |drawPile| + |discardPile| === |deck|`, zero ephemeral leaks)
 *  - Monotonicity across transitions & exact step damage/coin conservation
 */
export const assertSummitPeakInvariants = (
  run: LabRunState,
  fight?: LabFightState | null,
  prevRun?: LabRunState,
  prevFight?: LabFightState | null,
  label = 'check',
  opts: SummitPeakInvariantOptions = {}
): void => {
  const strictProjection = opts.strictProjection ?? true;
  const strictAttribution = opts.strictAttribution ?? true;
  const strictOccupancy = opts.strictOccupancy ?? true;
  const strictDeck = opts.strictDeck ?? true;
  const ctx = `[SummitPeakInvariant:${label} (${run.fighter} F${run.floor} ${run.phase}${fight ? ` fight=${fight.status} m=${fight.matches}` : ''})]`;

  // 1. Run-level finiteness, bounds & catalogs
  assertFiniteNumber(run.seed, 'run.seed', ctx);
  assertFiniteNumber(run.rngState, 'run.rngState', ctx);
  const floor = assertNonNegativeFinite(run.floor, 'run.floor', ctx);
  if (floor < 1 || !Number.isInteger(floor)) {
    throw new Error(`${ctx} Invalid floor: ${floor}`);
  }

  const maxHearts = assertNonNegativeFinite(run.maxHearts, 'run.maxHearts', ctx);
  const hearts = assertNonNegativeFinite(run.hearts, 'run.hearts', ctx);
  if (maxHearts < 1) {
    throw new Error(`${ctx} maxHearts (${maxHearts}) fell below hard floor of 1`);
  }
  if (hearts < 0 || hearts > maxHearts) {
    throw new Error(`${ctx} hearts (${hearts}) out of bounds [0, ${maxHearts}]`);
  }

  assertNonNegativeFinite(run.coins, 'run.coins', ctx);
  assertNonNegativeFinite(run.hints, 'run.hints', ctx);
  assertNonNegativeFinite(run.freeEvoTokens, 'run.freeEvoTokens', ctx);

  for (let i = 0; i < run.slotPower.length; i++) {
    assertNonNegativeFinite(run.slotPower[i], `run.slotPower[${i}]`, ctx);
  }

  assertAllObjectNumbersFinite(run.attrs as unknown as Record<string, unknown>, 'run.attrs', ctx, ATTR_ALLOW_NEGATIVE);
  assertAllObjectNumbersFinite(run.stats as unknown as Record<string, unknown>, 'run.stats', ctx);

  const heroMaxWeapons = maxLabWeaponsFor(run);
  if (run.weapons.length > heroMaxWeapons) {
    throw new Error(`${ctx} weapons.length (${run.weapons.length}) > maxLabWeaponsFor (${heroMaxWeapons})`);
  }
  for (const wid of run.weapons) {
    if (!LAB_WEAPON_MAP.has(wid)) {
      throw new Error(`${ctx} Unknown weapon ID in run.weapons: "${wid}"`);
    }
  }
  const ownedWeaponIds = getOwnedWeaponIds(run);
  for (const eid of run.evolvedWeapons) {
    if (!ownedWeaponIds.has(eid)) {
      throw new Error(`${ctx} Evolved weapon "${eid}" is not owned on belt (weapons or unionPartnerId)`);
    }
  }
  if (new Set(run.evolvedWeapons).size !== run.evolvedWeapons.length) {
    throw new Error(`${ctx} Duplicate evolved weapon IDs: [${run.evolvedWeapons.join(', ')}]`);
  }
  for (const rid of run.relics) {
    if (!LAB_RELIC_MAP.has(rid)) {
      throw new Error(`${ctx} Unknown relic ID in run.relics: "${rid}"`);
    }
  }

  // Shop invariants if open
  if (run.shop) {
    assertNonNegativeFinite(run.shop.rerollCost, 'run.shop.rerollCost', ctx);
    assertNonNegativeFinite(run.shop.rerolls, 'run.shop.rerolls', ctx);
    assertNonNegativeFinite(run.shop.freeRerollsLeft, 'run.shop.freeRerollsLeft', ctx);
    assertNonNegativeFinite(run.shop.slotForgeCount, 'run.shop.slotForgeCount', ctx);
    assertNonNegativeFinite(run.shop.linkForgeCount, 'run.shop.linkForgeCount', ctx);
    if (run.shop.rarityOdds.length !== 4) {
      throw new Error(`${ctx} shop.rarityOdds length !== 4`);
    }
    const oddsSum = run.shop.rarityOdds.reduce((s, x) => s + x, 0);
    if (oddsSum !== 100 || run.shop.rarityOdds.some(x => !Number.isInteger(x) || x < 0)) {
      throw new Error(`${ctx} Invalid shop.rarityOdds: [${run.shop.rarityOdds.join(', ')}]`);
    }
    if (run.shop.offers.length > 4) {
      throw new Error(`${ctx} shop.offers.length (${run.shop.offers.length}) > 4`);
    }
    for (let i = 0; i < run.shop.offers.length; i++) {
      const o = run.shop.offers[i];
      const p = assertFiniteNumber(o.price, `run.shop.offers[${i}].price`, ctx);
      if (p < 0 || (p === 0 && !o.gift)) {
        throw new Error(`${ctx} Invalid offer price at index ${i}: ${p}`);
      }
      if (o.kind === 'weapon' && !LAB_WEAPON_MAP.has(o.itemId)) {
        throw new Error(`${ctx} Unknown weapon offer "${o.itemId}"`);
      }
      if (o.kind === 'relic' && !LAB_RELIC_MAP.has(o.itemId)) {
        throw new Error(`${ctx} Unknown relic offer "${o.itemId}"`);
      }
      if (o.kind === 'craft' && !LAB_SHOP_CRAFT_MAP.has(o.itemId)) {
        throw new Error(`${ctx} Unknown craft offer "${o.itemId}"`);
      }
      if (o.kind === 'dare' && !LAB_CRIMSON_DARE_MAP.has(o.itemId)) {
        throw new Error(`${ctx} Unknown dare offer "${o.itemId}"`);
      }
    }
  }

  // 2. Live stats derivation must always be completely finite & non-negative
  const liveStats = computeLabLiveStats(run, fight ?? null);
  assertAllObjectNumbersFinite(liveStats as unknown as Record<string, unknown>, 'liveStats', ctx);
  if (liveStats.critMult < 2.0) {
    throw new Error(`${ctx} liveStats.critMult (${liveStats.critMult}) < 2.0`);
  }
  if (
    !Number.isInteger(liveStats.boardSize) ||
    liveStats.boardSize < LAB_MIN_BOARD ||
    liveStats.boardSize > LAB_MAX_BOARD ||
    (!fight && liveStats.boardSize % 3 !== 0)
  ) {
    throw new Error(`${ctx} Invalid liveStats.boardSize: ${liveStats.boardSize}`);
  }

  // 3. Fight-level validity, zero-deadlock & conservation
  if (fight) {
    const foeMaxHp = assertNonNegativeFinite(fight.foeMaxHp, 'fight.foeMaxHp', ctx);
    const foeHp = assertNonNegativeFinite(fight.foeHp, 'fight.foeHp', ctx);
    if (foeMaxHp < 1) {
      throw new Error(`${ctx} foeMaxHp (${foeMaxHp}) < 1`);
    }
    if (foeHp > foeMaxHp) {
      throw new Error(`${ctx} foeHp (${foeHp}) > foeMaxHp (${foeMaxHp})`);
    }
    assertNonNegativeFinite(fight.timeLeftMs, 'fight.timeLeftMs', ctx);
    assertNonNegativeFinite(fight.timerTotalMs, 'fight.timerTotalMs', ctx);
    const shields = assertNonNegativeFinite(fight.shields, 'fight.shields', ctx);
    if (shields > 5) {
      throw new Error(`${ctx} shields (${shields}) > 5`);
    }
    assertNonNegativeFinite(fight.streak, 'fight.streak', ctx);
    assertNonNegativeFinite(fight.matches, 'fight.matches', ctx);
    assertNonNegativeFinite(fight.mistakes, 'fight.mistakes', ctx);
    assertNonNegativeFinite(fight.hintsUsed, 'fight.hintsUsed', ctx);
    assertNonNegativeFinite(fight.elapsedMs, 'fight.elapsedMs', ctx);
    assertNonNegativeFinite(fight.damageDealt, 'fight.damageDealt', ctx);
    assertNonNegativeFinite(fight.biggestChainDamage, 'fight.biggestChainDamage', ctx);
    assertNonNegativeFinite(fight.longestChainSteps, 'fight.longestChainSteps', ctx);
    assertNonNegativeFinite(fight.coinsEarnedThisFight, 'fight.coinsEarnedThisFight', ctx);
    assertNonNegativeFinite(fight.blastsThisFight, 'fight.blastsThisFight', ctx);
    assertNonNegativeFinite(fight.lasersThisFight, 'fight.lasersThisFight', ctx);
    assertNonNegativeFinite(fight.ricochetsThisFight, 'fight.ricochetsThisFight', ctx);
    assertNonNegativeFinite(fight.echoesThisFight, 'fight.echoesThisFight', ctx);
    assertNonNegativeFinite(fight.linksSnappedThisFight, 'fight.linksSnappedThisFight', ctx);
    assertNonNegativeFinite(fight.critsThisFight, 'fight.critsThisFight', ctx);
    assertNonNegativeFinite(fight.superCritsThisFight, 'fight.superCritsThisFight', ctx);
    assertNonNegativeFinite(fight.healsThisFight, 'fight.healsThisFight', ctx);
    assertNonNegativeFinite(fight.overhealsThisFight, 'fight.overhealsThisFight', ctx);
    assertNonNegativeFinite(fight.tempBlastBonusPct, 'fight.tempBlastBonusPct', ctx);
    assertNonNegativeFinite(fight.tempFireBonusPct, 'fight.tempFireBonusPct', ctx);
    assertNonNegativeFinite(fight.tempLaserBonusPct, 'fight.tempLaserBonusPct', ctx);
    assertNonNegativeFinite(fight.tempRicochetBonusPct, 'fight.tempRicochetBonusPct', ctx);
    assertNonNegativeFinite(fight.tempEchoBonusPct, 'fight.tempEchoBonusPct', ctx);
    assertNonNegativeFinite(fight.tempCritBonusPct, 'fight.tempCritBonusPct', ctx);
    assertNonNegativeFinite(fight.cardSeq, 'fight.cardSeq', ctx);
    assertNonNegativeFinite(fight.lastChainId, 'fight.lastChainId', ctx);
    assertNonNegativeFinite(fight.lastChainTotalDamage, 'fight.lastChainTotalDamage', ctx);
    assertNonNegativeFinite(fight.lastChainTotalCoins, 'fight.lastChainTotalCoins', ctx);

    for (let i = 0; i < fight.slotPower.length; i++) {
      assertNonNegativeFinite(fight.slotPower[i], `fight.slotPower[${i}]`, ctx);
    }

    // Board dimensions & unique IDs (Board Shrinker may shrink 1 card at a time down to LAB_MIN_BOARD=6!)
    const boardLen = fight.board.length;
    if (!Number.isInteger(boardLen) || boardLen < LAB_MIN_BOARD || boardLen > LAB_MAX_BOARD) {
      throw new Error(`${ctx} Invalid board.length=${boardLen} (expected integer in [${LAB_MIN_BOARD}, ${LAB_MAX_BOARD}])`);
    }
    const cardIds = new Set<string>();
    for (let i = 0; i < boardLen; i++) {
      const card = fight.board[i];
      if (!card || !card.id) {
        throw new Error(`${ctx} Missing card/id at board[${i}]`);
      }
      if (cardIds.has(card.id)) {
        throw new Error(`${ctx} Duplicate card ID "${card.id}" on board`);
      }
      cardIds.add(card.id);
    }

    // Zero deadlock: guaranteed >= 1 legal Set under activeAttributes (including Single-Trait Wilds & Phantom Wilds)
    const validSets = findValidLabSets(fight.board, fight.activeAttributes, {
      limit: 1,
    });
    if (validSets.length < 1) {
      throw new Error(
        `${ctx} Board deadlock! 0 valid Sets on ${boardLen}-card board under [${fight.activeAttributes.join(', ')}]`
      );
    }
    for (const c of validSets[0]) {
      if (isCardUnmatchable(c as LabBoardCard)) {
        throw new Error(`${ctx} Witness Set contains unmatchable card "${c.id}"`);
      }
    }

    // Canonical inactive-trait projection on every live board card (catches Seed 90993 leak!)
    if (strictProjection) {
      assertCanonicalInactiveTraitProjection(fight.board, fight.activeAttributes, ctx);
    }

    // Strict occupancy budget + trap/metadata slot pointer integrity
    if (strictOccupancy) {
      const budget = getBoardOccupancyBudget(boardLen);
      let uCount = 0;
      let pCount = 0;
      let mCount = 0;
      let spikeFreeM = 0;
      for (let i = 0; i < boardLen; i++) {
        const card = fight.board[i] as LabBoardCard;
        const cls = classifyBoardSlot(card);
        if (cls === 'U') uCount += 1;
        else if (cls === 'P') pCount += 1;
        else {
          mCount += 1;
          if (!card.isTrapSpike) spikeFreeM += 1;
        }
      }
      if (uCount > budget.maxClassU) {
        throw new Error(`${ctx} Occupancy violation: Class U (${uCount}) > maxClassU (${budget.maxClassU}) on size-${boardLen} board`);
      }
      if (uCount + pCount > budget.maxUnmatchableAndProtected) {
        throw new Error(`${ctx} Occupancy violation: U+P (${uCount + pCount}) > maxUP (${budget.maxUnmatchableAndProtected}) on size-${boardLen} board`);
      }
      if (mCount < budget.minMatchable) {
        throw new Error(`${ctx} Occupancy violation: Class M (${mCount}) < minMatchable (${budget.minMatchable}) on size-${boardLen} board`);
      }
      if (boardLen >= 3 && spikeFreeM < 3) {
        throw new Error(`${ctx} Spike trap violation: only ${spikeFreeM} spike-free matchable cards on size-${boardLen} board (< 3)`);
      }

      // Pointer integrity for attached card metadata & armed traps
      const checkOptSlot = (slot: number | null | undefined, name: string) => {
        if (slot !== null && slot !== undefined) {
          if (!Number.isInteger(slot) || slot < 0 || slot >= boardLen) {
            throw new Error(`${ctx} Out-of-bounds ${name}=${slot} for boardLen=${boardLen}`);
          }
        }
      };
      checkOptSlot(fight.goldenEggSlot, 'goldenEggSlot');
      checkOptSlot(fight.goldenBallSlot, 'goldenBallSlot');
      checkOptSlot(fight.cryoSlot, 'cryoSlot');
      if (fight.goldenBallSlot !== null && fight.goldenBallSlot !== undefined) {
        if (!fight.board[fight.goldenBallSlot]?.isGoldenBall) {
          throw new Error(
            `${ctx} goldenBallSlot=${fight.goldenBallSlot} desync: card "${fight.board[fight.goldenBallSlot]?.id}" is missing isGoldenBall=true`
          );
        }
      }
      if (
        prevFight &&
        fight.floor === prevFight.floor &&
        run.fighter === 'Corgi' &&
        fight.status === 'playing' &&
        fight.foeHp > 0 &&
        prevFight.board.some(c => Boolean(c.isGoldenBall)) &&
        !fight.board.some(c => Boolean(c.isGoldenBall))
      ) {
        throw new Error(`${ctx} Corgi Golden Ball conservation violation: vanished mid-floor while foeHp=${fight.foeHp}!`);
      }
      if (fight.oiledSlots) {
        for (const s of fight.oiledSlots) checkOptSlot(s, 'oiledSlots[]');
      }
      const rt = fight as LabFightState & {
        enemyRuntime?: {
          activeBombs?: readonly { slot: number; cardId?: string }[];
          gleamSlot?: number | null;
          activeCrystalQuills?: number;
        };
        dareRuntime?: {
          lethalTrap?: { slot: number; cardId?: string; defused?: boolean } | null;
          bombedChest?: { slot: number; cardId?: string; resolved?: boolean } | null;
        };
      };
      const allLiveSets = allValidSetsWithWilds(fight.board as LabBoardCard[], fight.activeAttributes, {
        simplifiedTrait: fight.simplifiedTrait,
      });
      const checkMandatoryBombSlot = (slot: number, cardId: string | undefined, labelName: string) => {
        if (!Number.isInteger(slot) || slot < 0 || slot >= boardLen) {
          throw new Error(`${ctx} Out-of-bounds ${labelName}.slot=${slot} for boardLen=${boardLen}`);
        }
        const bc = fight.board[slot] as LabBoardCard;
        if (cardId && bc.id !== cardId) {
          throw new Error(`${ctx} ${labelName} pointer desync: slot ${slot} has "${bc.id}", expected "${cardId}"`);
        }
        if (!bc.isTrapBomb) {
          throw new Error(`${ctx} ${labelName} card at slot ${slot} ("${bc.id}") is missing isTrapBomb=true`);
        }
        if (fight.status === 'playing' && !allLiveSets.some(triple => triple.includes(slot))) {
          throw new Error(`${ctx} Unsolvable ${labelName} at slot ${slot} ("${bc.id}"): 0 valid Sets include it!`);
        }
      };
      if (rt.enemyRuntime?.activeBombs) {
        for (let i = 0; i < rt.enemyRuntime.activeBombs.length; i++) {
          const b = rt.enemyRuntime.activeBombs[i];
          checkMandatoryBombSlot(b.slot, b.cardId, `enemyRuntime.activeBombs[${i}]`);
        }
      }
      checkOptSlot(rt.enemyRuntime?.gleamSlot, 'enemyRuntime.gleamSlot');
      if (typeof rt.enemyRuntime?.activeCrystalQuills === 'number' && fight.enemy.abilityId === 'boss_quill_star') {
        const liveCrystals = (fight.board as LabBoardCard[]).filter(c => c.isCrystalLocked).length;
        if (rt.enemyRuntime.activeCrystalQuills !== liveCrystals) {
          throw new Error(
            `${ctx} boss_quill_star activeCrystalQuills (${rt.enemyRuntime.activeCrystalQuills}) !== live isCrystalLocked cards (${liveCrystals})`
          );
        }
      }
      if (rt.dareRuntime?.lethalTrap && !rt.dareRuntime.lethalTrap.defused) {
        checkMandatoryBombSlot(rt.dareRuntime.lethalTrap.slot, rt.dareRuntime.lethalTrap.cardId, 'dareRuntime.lethalTrap');
      }
      if (rt.dareRuntime?.bombedChest && !rt.dareRuntime.bombedChest.resolved) {
        checkMandatoryBombSlot(rt.dareRuntime.bombedChest.slot, rt.dareRuntime.bombedChest.cardId, 'dareRuntime.bombedChest');
      }
    }

    // Deck conservation & zero ephemeral/phantom contamination
    if (strictDeck) {
      if (Array.isArray(run.deck)) {
        if (run.deck.length < DECK_MIN_CARDS) {
          throw new Error(`${ctx} run.deck.length (${run.deck.length}) < DECK_MIN_CARDS (${DECK_MIN_CARDS})`);
        }
        for (let i = 0; i < run.deck.length; i++) {
          const dc = run.deck[i] as LabDeckCard & { ephemeral?: boolean; phantomWildOverlay?: boolean };
          if (dc.ephemeral || dc.phantomWildOverlay) {
            throw new Error(`${ctx} Ephemeral/phantom card "${dc.id}" leaked into permanent run.deck[${i}]`);
          }
        }
      }
      const deckState = (fight as LabFightState & { deckState?: { deck: LabDeckCard[]; drawPile: LabDeckCard[]; discardPile: LabDeckCard[] } }).deckState;
      if (deckState && Array.isArray(deckState.deck)) {
        const nonEphemeralBoard = (fight.board as LabBoardCard[]).filter(c => !c.ephemeral && Boolean(c.deckCardId)).length;
        const accounted = nonEphemeralBoard + deckState.drawPile.length + deckState.discardPile.length;
        if (accounted > deckState.deck.length) {
          throw new Error(
            `${ctx} Deck duplication: board(${nonEphemeralBoard}) + draw(${deckState.drawPile.length}) + discard(${deckState.discardPile.length}) = ${accounted} > deck(${deckState.deck.length})`
          );
        }
      }
    }

    // No phantom sourceRef attribution on lastChain steps
    if (strictAttribution) {
      const ownedWeapons = getOwnedWeaponIds(run);
      const ownedRelics = new Set<string>(run.relics);
      const ownedUnions = new Set<string>(
        (run.weaponSlots ?? []).map(s => s.unionId).filter((x): x is string => Boolean(x))
      );
      for (let i = 0; i < fight.lastChain.length; i++) {
        const s = fight.lastChain[i];
        if (s.sourceRef.startsWith('weapon:')) {
          const wid = s.sourceRef.slice('weapon:'.length);
          if (!ownedWeapons.has(wid)) {
            throw new Error(`${ctx} Phantom weapon sourceRef "${s.sourceRef}" on step[${i}] ("${s.sourceName}") — not in owned belt [${[...ownedWeapons].join(', ')}]`);
          }
        } else if (s.sourceRef.startsWith('relic:')) {
          const rid = s.sourceRef.slice('relic:'.length);
          if (!ownedRelics.has(rid)) {
            throw new Error(`${ctx} Phantom relic sourceRef "${s.sourceRef}" on step[${i}] ("${s.sourceName}") — not in owned relics [${[...ownedRelics].join(', ')}]`);
          }
        } else if (s.sourceRef.startsWith('union:')) {
          const uid = s.sourceRef.slice('union:'.length);
          if (ownedUnions.size > 0 && !ownedUnions.has(uid) && !uid.startsWith('composed-')) {
            throw new Error(`${ctx} Phantom union sourceRef "${s.sourceRef}" on step[${i}] — not in owned unions [${[...ownedUnions].join(', ')}]`);
          }
        }
      }
    }

    // Connection bounds
    for (let i = 0; i < fight.connections.length; i++) {
      const c = fight.connections[i];
      if (
        !Number.isInteger(c.positionA) ||
        !Number.isInteger(c.positionB) ||
        c.positionA < 0 ||
        c.positionA >= boardLen ||
        c.positionB < 0 ||
        c.positionB >= boardLen ||
        c.positionA === c.positionB
      ) {
        throw new Error(
          `${ctx} Out-of-bounds or self-loop connection[${i}]: (${c.positionA}, ${c.positionB}) for boardLen=${boardLen}`
        );
      }
    }

    // Step conservation on lastChain
    if (fight.lastChain.length > LAB_MAX_CHAIN_STEPS) {
      throw new Error(`${ctx} lastChain.length (${fight.lastChain.length}) > LAB_MAX_CHAIN_STEPS (${LAB_MAX_CHAIN_STEPS})`);
    }
    let stepDmgSum = 0;
    let stepCoinsSum = 0;
    for (let i = 0; i < fight.lastChain.length; i++) {
      const s = fight.lastChain[i];
      stepDmgSum += assertNonNegativeFinite(s.damageDelta, `fight.lastChain[${i}].damageDelta`, ctx);
      stepCoinsSum += assertNonNegativeFinite(s.coinsDelta, `fight.lastChain[${i}].coinsDelta`, ctx);
    }
    if (stepDmgSum !== fight.lastChainTotalDamage) {
      throw new Error(`${ctx} Step damage sum (${stepDmgSum}) !== lastChainTotalDamage (${fight.lastChainTotalDamage})`);
    }
    if (stepCoinsSum !== fight.lastChainTotalCoins) {
      throw new Error(`${ctx} Step coins sum (${stepCoinsSum}) !== lastChainTotalCoins (${fight.lastChainTotalCoins})`);
    }

    // Source damage conservation across the whole fight
    let sourceDamageSum = 0;
    for (const [ref, amt] of Object.entries(fight.sourceDamage)) {
      sourceDamageSum += assertNonNegativeFinite(amt, `fight.sourceDamage["${ref}"]`, ctx);
    }
    if (sourceDamageSum !== fight.damageDealt) {
      throw new Error(`${ctx} sum(fight.sourceDamage)=${sourceDamageSum} !== fight.damageDealt=${fight.damageDealt}`);
    }

    // Match history step conservation
    for (let m = 0; m < fight.matchHistory.length; m++) {
      const rec = fight.matchHistory[m];
      if (rec.steps.length > LAB_MAX_CHAIN_STEPS) {
        throw new Error(`${ctx} matchHistory[${m}].steps.length (${rec.steps.length}) > ${LAB_MAX_CHAIN_STEPS}`);
      }
      const recStepSum = rec.steps.reduce((s, x) => s + x.damageDelta, 0);
      if (recStepSum !== rec.totalDamage) {
        throw new Error(`${ctx} matchHistory[${m}] step sum (${recStepSum}) !== totalDamage (${rec.totalDamage})`);
      }
    }
  }

  // 4. Transition monotonicity checks
  if (prevRun) {
    if (run.stats.totalDamage < prevRun.stats.totalDamage) {
      throw new Error(`${ctx} run.stats.totalDamage regressed: ${prevRun.stats.totalDamage} -> ${run.stats.totalDamage}`);
    }
    if (run.stats.totalMatches < prevRun.stats.totalMatches) {
      throw new Error(`${ctx} run.stats.totalMatches regressed: ${prevRun.stats.totalMatches} -> ${run.stats.totalMatches}`);
    }
    if (run.stats.floorsCleared < prevRun.stats.floorsCleared) {
      throw new Error(`${ctx} run.stats.floorsCleared regressed: ${prevRun.stats.floorsCleared} -> ${run.stats.floorsCleared}`);
    }
    if (run.attrs.totalCoinsEarned < prevRun.attrs.totalCoinsEarned) {
      throw new Error(`${ctx} run.attrs.totalCoinsEarned regressed: ${prevRun.attrs.totalCoinsEarned} -> ${run.attrs.totalCoinsEarned}`);
    }
    if (run.floor < prevRun.floor) {
      throw new Error(`${ctx} run.floor regressed: ${prevRun.floor} -> ${run.floor}`);
    }
  }

  if (prevFight && fight && fight.floor === prevFight.floor) {
    if (fight.damageDealt < prevFight.damageDealt) {
      throw new Error(`${ctx} fight.damageDealt regressed: ${prevFight.damageDealt} -> ${fight.damageDealt}`);
    }
    if (fight.matches < prevFight.matches) {
      throw new Error(`${ctx} fight.matches regressed: ${prevFight.matches} -> ${fight.matches}`);
    }
    if (fight.lastChainId < prevFight.lastChainId) {
      throw new Error(`${ctx} fight.lastChainId regressed: ${prevFight.lastChainId} -> ${fight.lastChainId}`);
    }
    if (fight.matchHistory.length < prevFight.matchHistory.length) {
      throw new Error(`${ctx} fight.matchHistory.length regressed: ${prevFight.matchHistory.length} -> ${fight.matchHistory.length}`);
    }
    if (fight.foeHp > fight.foeMaxHp) {
      throw new Error(`${ctx} fight.foeHp (${fight.foeHp}) exceeded foeMaxHp (${fight.foeMaxHp})`);
    }
    if ((prevFight.status === 'won' || prevFight.status === 'lost') && fight.status !== prevFight.status) {
      throw new Error(`${ctx} Terminal fight status escaped absorption: ${prevFight.status} -> ${fight.status}`);
    }
  }
};

// ─── 7. State-Space Reachability / Coverage Tracker ──────────────────────────

export interface SummitPeakCoverageCounts {
  runs: number;
  actions: number;
  crit: number;
  superCrit: number;
  heal: number;
  overheal: number;
  blast: number;
  fire: number;
  laser: number;
  ricochet: number;
  echo: number;
  linkSnap: number;
  traitShift: number;
  shopLock: number;
  freeReroll: number;
  evoForge: number;
  endless: number;
}

export type SummitPeakCoverageKey = keyof SummitPeakCoverageCounts;

const emptySummitPeakCoverage = (): SummitPeakCoverageCounts => ({
  runs: 0,
  actions: 0,
  crit: 0,
  superCrit: 0,
  heal: 0,
  overheal: 0,
  blast: 0,
  fire: 0,
  laser: 0,
  ricochet: 0,
  echo: 0,
  linkSnap: 0,
  traitShift: 0,
  shopLock: 0,
  freeReroll: 0,
  evoForge: 0,
  endless: 0,
});

/**
 * Tracks deep combat and economy phenomena reached across Summit Peak PBT runs
 * so stateful suites prove genuine state-space exploration rather than shallow fuzzing.
 */
export class SummitPeakCoverageTracker {
  private counts: SummitPeakCoverageCounts = emptySummitPeakCoverage();

  record(key: SummitPeakCoverageKey, amount = 1): void {
    if (amount > 0) this.counts[key] += amount;
  }

  observeRunStart(run: LabRunState): void {
    this.counts.runs += 1;
    if (run.floor > LAB_FINAL_FLOOR) this.counts.endless += 1;
  }

  observeFightTransition(
    prevRun: LabRunState,
    nextRun: LabRunState,
    prevFight: LabFightState,
    nextFight: LabFightState,
    steps: readonly ChainStep[] = nextFight.lastChain
  ): void {
    this.counts.actions += 1;
    this.counts.crit += Math.max(0, nextFight.critsThisFight - prevFight.critsThisFight);
    this.counts.superCrit += Math.max(0, nextFight.superCritsThisFight - prevFight.superCritsThisFight);
    this.counts.heal += Math.max(0, nextFight.healsThisFight - prevFight.healsThisFight);
    this.counts.overheal += Math.max(0, nextFight.overhealsThisFight - prevFight.overhealsThisFight);
    this.counts.blast += Math.max(0, nextFight.blastsThisFight - prevFight.blastsThisFight);
    this.counts.laser += Math.max(0, nextFight.lasersThisFight - prevFight.lasersThisFight);
    this.counts.ricochet += Math.max(0, nextFight.ricochetsThisFight - prevFight.ricochetsThisFight);
    this.counts.echo += Math.max(0, nextFight.echoesThisFight - prevFight.echoesThisFight);
    this.counts.linkSnap += Math.max(0, nextFight.linksSnappedThisFight - prevFight.linksSnappedThisFight);

    const fireSteps = steps.filter(s => s.kind === 'fire').length;
    const burnedDelta = Math.max(0, nextRun.attrs.totalCardsBurned - prevRun.attrs.totalCardsBurned);
    if (fireSteps > 0 || burnedDelta > 0) {
      this.counts.fire += Math.max(1, fireSteps);
    }

    if (!prevFight.traitShifted && nextFight.traitShifted) {
      this.counts.traitShift += 1;
    }

    if (nextRun.floor > LAB_FINAL_FLOOR && prevRun.floor <= LAB_FINAL_FLOOR) {
      this.counts.endless += 1;
    }
  }

  observeShopTransition(
    prevRun: LabRunState,
    nextRun: LabRunState,
    kind: 'lock' | 'reroll' | 'evo' | 'heal' | 'endless' | 'buy' | 'forge' | 'advance'
  ): void {
    this.counts.actions += 1;
    if (kind === 'lock') {
      const prevLocked = prevRun.shop?.offers.filter(o => o.locked).length ?? 0;
      const nextLocked = nextRun.shop?.offers.filter(o => o.locked).length ?? 0;
      if (nextLocked > prevLocked) this.counts.shopLock += 1;
    } else if (kind === 'reroll') {
      if (
        prevRun.shop &&
        nextRun.shop &&
        prevRun.shop.freeRerollsLeft > 0 &&
        nextRun.stats.shopRerolls > prevRun.stats.shopRerolls &&
        nextRun.coins === prevRun.coins
      ) {
        this.counts.freeReroll += 1;
      }
    } else if (kind === 'evo') {
      if (nextRun.evolvedWeapons.length > prevRun.evolvedWeapons.length) {
        this.counts.evoForge += 1;
      }
    } else if (kind === 'heal') {
      if (nextRun.hearts > prevRun.hearts) {
        this.counts.heal += nextRun.hearts - prevRun.hearts;
      }
    } else if (kind === 'endless') {
      if (nextRun.floor > LAB_FINAL_FLOOR) {
        this.counts.endless += 1;
      }
    } else if (kind === 'advance') {
      if (nextRun.hearts > prevRun.hearts) {
        this.counts.heal += nextRun.hearts - prevRun.hearts;
      }
    }
  }

  merge(other: SummitPeakCoverageTracker): void {
    const snap = other.snapshot();
    for (const k of Object.keys(this.counts) as SummitPeakCoverageKey[]) {
      this.counts[k] += snap[k];
    }
  }

  snapshot(): Readonly<SummitPeakCoverageCounts> {
    return { ...this.counts };
  }

  assertReached(keys: readonly SummitPeakCoverageKey[], minCount = 1): void {
    const missing = keys.filter(k => this.counts[k] < minCount);
    if (missing.length > 0) {
      throw new Error(
        `[SummitPeak PBT reachability] Unreached phenomena (< ${minCount}): [${missing.join(', ')}]. Full coverage: ${JSON.stringify(this.counts)}`
      );
    }
  }
}
