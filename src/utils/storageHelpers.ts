/** Pure MMKV preference combinators with clearAll invalidation and quota-safe fallbacks. */
import { safeStorageSetWithRescue } from './storageQuota';

export type BoolPrefListener = (enabled: boolean) => void;
export type NumberPrefListener = (value: number) => void;

export interface BoolPrefStore {
  hasValue: () => boolean;
  get: () => boolean;
  set: (enabled: boolean) => void;
  subscribe: (listener: BoolPrefListener) => () => void;
}

export interface NumberPrefStore {
  hasValue: () => boolean;
  get: () => number;
  set: (value: number) => void;
  reset: () => void;
  subscribe: (listener: NumberPrefListener) => () => void;
}

export interface StorageLike {
  getBoolean?: (key: string) => boolean | undefined;
  getNumber?: (key: string) => number | undefined;
  getString?: (key: string) => string | undefined;
  getAllKeys?: () => string[];
  set?: (key: string, value: string | number | boolean) => void;
  remove?: (key: string) => unknown;
  delete?: (key: string) => unknown;
  clearAll?: () => void;
}

const storeClearHooks = new WeakMap<StorageLike, Set<() => void>>();

const registerClearAllInvalidator = (store: StorageLike | null | undefined, invalidate: () => void): void => {
  if (!store || typeof store.clearAll !== 'function') return;
  let hooks = storeClearHooks.get(store);
  if (!hooks) {
    hooks = new Set();
    storeClearHooks.set(store, hooks);
    const origClearAll = store.clearAll.bind(store);
    try {
      store.clearAll = () => {
        origClearAll();
        hooks!.forEach(fn => { try { fn(); } catch { /* ignore */ } });
      };
    } catch { /* frozen store mock */ }
  }
  hooks.add(invalidate);
};

export const hasMmkv = (
  store: StorageLike | null | undefined,
  kind: 'boolean' | 'string' | 'number' = 'boolean',
): boolean =>
  Boolean(
    store &&
      typeof store.set === 'function' &&
      typeof (kind === 'string' ? store.getString : kind === 'number' ? store.getNumber : store.getBoolean) === 'function',
  );

export const safeStorageRemove = (
  store: StorageLike | null | undefined,
  key: string,
  fallbackEmptyString = false,
): void => {
  if (!store) return;
  try {
    if (typeof store.remove === 'function') store.remove(key);
    else if (typeof store.delete === 'function') store.delete(key);
    else if (fallbackEmptyString && typeof store.set === 'function') store.set(key, '');
  } catch { /* ignore */ }
};

function createPref<T extends boolean | number>(
  store: StorageLike | null | undefined,
  key: string,
  kind: 'boolean' | 'number',
  read: (s: StorageLike, k: string) => T | undefined,
  normalize: (raw: T) => T,
  fallback: () => T,
  onAfterSet?: (val: T) => void,
) {
  const listeners = new Set<(val: T) => void>();
  let hydrated = false;
  let hasPersisted = false;
  let memoryValue: T | undefined;
  let writeFailed = false;

  const clearMem = () => {
    hydrated = false;
    hasPersisted = false;
    memoryValue = undefined;
    writeFailed = false;
  };
  registerClearAllInvalidator(store, clearMem);

  const hydrateOnce = () => {
    if (hydrated) return;
    hydrated = true;
    if (!hasMmkv(store, kind)) return;
    try {
      const persisted = read(store!, key);
      if (persisted !== undefined && (kind !== 'number' || Number.isFinite(persisted))) {
        hasPersisted = true;
        memoryValue = normalize(persisted);
      }
    } catch {
      hasPersisted = false;
    }
  };

  const notify = (value: T) => {
    listeners.forEach(fn => { try { fn(value); } catch { /* ignore */ } });
  };

  return {
    hasValue: () => {
      hydrateOnce();
      return hasPersisted || (writeFailed && memoryValue !== undefined);
    },
    get: () => {
      hydrateOnce();
      if (hasPersisted || (writeFailed && memoryValue !== undefined)) return memoryValue!;
      return memoryValue !== undefined ? normalize(memoryValue) : fallback();
    },
    set: (raw: T) => {
      const next = normalize(raw);
      hydrated = true;
      memoryValue = next;
      if (hasMmkv(store, kind)) {
        const res = safeStorageSetWithRescue(store, key, next);
        hasPersisted = res.ok;
        writeFailed = !res.ok;
      }
      notify(next);
      onAfterSet?.(next);
    },
    reset: () => {
      hydrated = true;
      hasPersisted = false;
      memoryValue = undefined;
      writeFailed = false;
      safeStorageRemove(store, key);
      const def = fallback();
      notify(def);
      onAfterSet?.(def);
    },
    subscribe: (listener: (val: T) => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const createBoolPref = (
  store: StorageLike | null | undefined,
  key: string,
  defaultValue: boolean | (() => boolean),
  onAfterSet?: (enabled: boolean) => void,
): BoolPrefStore => {
  const { hasValue, get, set, subscribe } = createPref<boolean>(
    store,
    key,
    'boolean',
    (s, k) => s.getBoolean!(k),
    v => v,
    () => (typeof defaultValue === 'function' ? defaultValue() : defaultValue),
    onAfterSet,
  );
  return { hasValue, get, set, subscribe };
};

export const createNumberPref = (
  store: StorageLike | null | undefined,
  key: string,
  defaultValue: number,
  opts?: { min?: number; max?: number; onAfterSet?: (value: number) => void },
): NumberPrefStore => {
  const clamp = (raw: number) => {
    if (!Number.isFinite(raw)) return defaultValue;
    let v = raw;
    if (opts?.min !== undefined && v < opts.min) v = opts.min;
    if (opts?.max !== undefined && v > opts.max) v = opts.max;
    return v;
  };
  return createPref<number>(
    store,
    key,
    'number',
    (s, k) => s.getNumber!(k),
    clamp,
    () => clamp(defaultValue),
    opts?.onAfterSet,
  );
};
