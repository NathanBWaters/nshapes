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
import { allSets } from '@/utils/setMath';
import {
LAB_ATTRIBUTES,
LAB_CRIMSON_DARE_MAP,
LAB_ENEMIES,
LAB_FIGHTER_PASSIVES,
LAB_PRESETS,
LAB_RELIC_MAP,
LAB_RELICS,
LAB_SHOP_CRAFT_MAP,
LAB_WEAPON_MAP,
LAB_WEAPONS,
} from '@/lab/catalog';
import {
computeLabLiveStats,
findValidLabSets,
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
ChainStep,
LabFightState,
LabPresetId,
LabRunState,
} from '@/lab/types';

// ─── 1. Canonical Summit Peak Registries ─────────────────────────────────────

export const ALL_LAB_FIGHTERS: readonly CharacterName[] = [...CANONICAL_FIGHTER_LIST];
export const ALL_LAB_WEAPON_IDS: readonly string[] = LAB_WEAPONS.map(w => w.id);
export const ALL_LAB_RELIC_IDS: readonly string[] = LAB_RELICS.map(r => r.id);
export const ALL_LAB_PRESET_IDS: readonly LabPresetId[] = LAB_PRESETS.map(p => p.id);

export {
  LAB_ATTRIBUTES,
  LAB_ENEMIES,
  LAB_FIGHTER_PASSIVES,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_WEAPON_MAP,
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

export const arbLabFloor = (min = 1, max = 12): fc.Arbitrary<number> =>
  fc.integer({ min, max });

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
  opts?: { strict?: boolean }
): Card[] | null => {
  const sets = allSets(fight.board, fight.activeAttributes);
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

/**
 * Universal invariant oracle for Summit Peak (`LabRunState` + optional `LabFightState`
 * + optional `prevRun` / `prevFight` transition comparison).
 *
 * Enforces:
 *  - Zero `NaN` / `±Infinity` across every numeric field & `computeLabLiveStats`
 *  - Bounded hearts (`0 <= hearts <= maxHearts`, `maxHearts >= 3`)
 *  - Non-negative coins & uncapped non-negative `slotPower[]`
 *  - Valid weapon belt (`<= LAB_MAX_WEAPONS`, unique IDs, evolved subset)
 *  - Board validity: unique card IDs, `board.length` in `[6, 18]` multiple of 3,
 *    `allSets(board, activeAttributes).length >= 1` (zero deadlock!), valid link endpoints
 *  - Monotonicity across transitions (`damageDealt`, `matches`, `lastChainId`, `matchHistory.length`,
 *    `stats.totalDamage`, `attrs.totalCoinsEarned`, `foeHp <= foeMaxHp`, terminal status absorption)
 *  - Exact step damage & coin conservation (`steps.sum === lastChainTotalDamage`, `steps.length <= LAB_MAX_CHAIN_STEPS`)
 */
export const assertSummitPeakInvariants = (
  run: LabRunState,
  fight?: LabFightState | null,
  prevRun?: LabRunState,
  prevFight?: LabFightState | null,
  label = 'check'
): void => {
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
  for (const eid of run.evolvedWeapons) {
    if (!run.weapons.includes(eid)) {
      throw new Error(`${ctx} Evolved weapon "${eid}" is not in run.weapons`);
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
      if (p < 0 || (p === 0 && !o.gift && o.kind !== 'dare')) {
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

    // Zero deadlock: guaranteed >= 1 legal Set under activeAttributes (including Single-Trait Wilds)
    const validSets = findValidLabSets(fight.board, fight.activeAttributes, { limit: 1 });
    if (validSets.length < 1) {
      throw new Error(
        `${ctx} Board deadlock! 0 valid Sets on ${boardLen}-card board under [${fight.activeAttributes.join(', ')}]`
      );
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
