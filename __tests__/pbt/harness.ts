/** Shared helpers for the property-based tests: run settings, a seed generator and a deep freeze. */
import * as fc from 'fast-check';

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

/** Deterministic positive 32-bit PRNG seed arbitrary. */
export const arbSeed: fc.Arbitrary<number> = fc.integer({ min: 1, max: 0x7fffffff });

/** Objects already recursively deep-frozen (including Set/Map mutator traps). */
const DEEP_FROZEN_CACHE = new WeakSet<object>();

const throwFrozenSet = (): never => {
  throw new TypeError('Cannot mutate deep-frozen Set');
};

const throwFrozenMap = (): never => {
  throw new TypeError('Cannot mutate deep-frozen Map');
};

const throwFrozenArray = (): never => {
  throw new TypeError('Cannot mutate deep-frozen Array');
};

const makeFrozenSetter = (key: string | symbol) => (): never => {
  throw new TypeError(`Cannot mutate deep-frozen property "${String(key)}"`);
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
  if (ArrayBuffer.isView(value)) return;
  const obj = value as object;
  if (DEEP_FROZEN_CACHE.has(obj) || visiting.has(obj)) return;
  visiting.add(obj);

  if (obj instanceof Set) {
    for (const item of obj.values()) {
      freezeRecursive(item, visiting);
    }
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
 * Mutating any property, array element, Map entry, or Set member throws `TypeError`
 * immediately so calling the engine on a frozen state catches any illegal
 * in-place state mutation.
 */
export const deepFreeze = <T>(obj: T): T => {
  if (obj === null || typeof obj !== 'object') return obj;
  freezeRecursive(obj, new WeakSet<object>());
  return obj;
};
