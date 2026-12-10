/**
 * Pure MMKV helper combinators (zero imports so partial `@/utils/storage`
 * Jest mocks pass their mocked `storage` instance cleanly with zero cycle).
 */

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
  set?: (key: string, value: string | number | boolean) => void;
  remove?: (key: string) => unknown;
  delete?: (key: string) => unknown;
  clearAll?: () => void;
}

/**
 * Per-store `clearAll()` cache-invalidation registry so in-memory pref caches stay
 * 100% consistent whenever tests or "Reset All Data" clear the backing MMKV store.
 */
const storeClearHooks = new WeakMap<StorageLike, Set<() => void>>();

const registerClearAllInvalidator = (
  store: StorageLike | null | undefined,
  invalidate: () => void
): void => {
  if (!store || typeof store.clearAll !== 'function') return;
  let hooks = storeClearHooks.get(store);
  if (!hooks) {
    hooks = new Set();
    storeClearHooks.set(store, hooks);
    const origClearAll = store.clearAll.bind(store);
    try {
      store.clearAll = () => {
        origClearAll();
        hooks!.forEach(fn => {
          try {
            fn();
          } catch {
            // Ignore invalidator errors
          }
        });
      };
    } catch {
      // Frozen / non-writable store mock
    }
  }
  hooks.add(invalidate);
};

export const hasMmkv = (
  store: StorageLike | null | undefined,
  kind: 'boolean' | 'string' | 'number' = 'boolean'
): boolean =>
  Boolean(
    store &&
      typeof store.set === 'function' &&
      typeof (
        kind === 'string'
          ? store.getString
          : kind === 'number'
            ? store.getNumber
            : store.getBoolean
      ) === 'function'
  );

/** Remove an MMKV key safely across native/web MMKV APIs and partial test mocks. */
export const safeStorageRemove = (
  store: StorageLike | null | undefined,
  key: string,
  fallbackEmptyString = false
): void => {
  if (!store) return;
  try {
    if (typeof store.remove === 'function') store.remove(key);
    else if (typeof store.delete === 'function') store.delete(key);
    else if (fallbackEmptyString && typeof store.set === 'function') store.set(key, '');
  } catch {
    // Ignore storage errors or partial mock gaps
  }
};

/** Reactive MMKV-backed boolean preference store with first-read memory cache & safe fallback. */
export const createBoolPref = (
  store: StorageLike | null | undefined,
  key: string,
  defaultValue: boolean | (() => boolean),
  onAfterSet?: (enabled: boolean) => void
): BoolPrefStore => {
  const listeners = new Set<BoolPrefListener>();
  let hydrated = false;
  let hasPersisted = false;
  let memoryValue: boolean | undefined;
  let writeFailed = false;

  registerClearAllInvalidator(store, () => {
    hydrated = false;
    hasPersisted = false;
    memoryValue = undefined;
    writeFailed = false;
  });

  const fallbackDefault = () => (typeof defaultValue === 'function' ? defaultValue() : defaultValue);

  const hydrateOnce = () => {
    if (hydrated) return;
    hydrated = true;
    if (hasMmkv(store, 'boolean')) {
      try {
        const persisted = store!.getBoolean!(key);
        if (persisted !== undefined) {
          hasPersisted = true;
          memoryValue = persisted;
        }
      } catch {
        hasPersisted = false;
      }
    }
  };

  const notify = (value: boolean) => {
    listeners.forEach(fn => {
      try {
        fn(value);
      } catch {
        // Ignore subscriber errors
      }
    });
  };

  return {
    hasValue: () => {
      hydrateOnce();
      return hasPersisted || (writeFailed && memoryValue !== undefined);
    },
    get: () => {
      hydrateOnce();
      if (hasPersisted || (writeFailed && memoryValue !== undefined)) {
        return memoryValue!;
      }
      return memoryValue !== undefined ? memoryValue : fallbackDefault();
    },
    set: (enabled: boolean) => {
      hydrated = true;
      memoryValue = enabled;
      if (hasMmkv(store, 'boolean')) {
        try {
          store!.set!(key, enabled);
          hasPersisted = true;
          writeFailed = false;
        } catch {
          // Storage quota exceeded or private-browsing SecurityError: preserve in-memory state
          hasPersisted = false;
          writeFailed = true;
        }
      }
      notify(enabled);
      onAfterSet?.(enabled);
    },
    subscribe: (listener: BoolPrefListener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

/** Reactive MMKV-backed numeric preference store with clamping, first-read memory cache & safe fallback. */
export const createNumberPref = (
  store: StorageLike | null | undefined,
  key: string,
  defaultValue: number,
  opts?: {
    min?: number;
    max?: number;
    onAfterSet?: (value: number) => void;
  }
): NumberPrefStore => {
  const listeners = new Set<NumberPrefListener>();
  let hydrated = false;
  let hasPersisted = false;
  let memoryValue: number | undefined;
  let writeFailed = false;

  registerClearAllInvalidator(store, () => {
    hydrated = false;
    hasPersisted = false;
    memoryValue = undefined;
    writeFailed = false;
  });

  const clampValue = (raw: number): number => {
    if (!Number.isFinite(raw)) return defaultValue;
    let v = raw;
    if (opts?.min !== undefined && v < opts.min) v = opts.min;
    if (opts?.max !== undefined && v > opts.max) v = opts.max;
    return v;
  };

  const hydrateOnce = () => {
    if (hydrated) return;
    hydrated = true;
    if (hasMmkv(store, 'number')) {
      try {
        const persisted = store!.getNumber!(key);
        if (persisted !== undefined && Number.isFinite(persisted)) {
          hasPersisted = true;
          memoryValue = clampValue(persisted);
        }
      } catch {
        hasPersisted = false;
      }
    }
  };

  const notify = (value: number) => {
    listeners.forEach(fn => {
      try {
        fn(value);
      } catch {
        // Ignore subscriber errors
      }
    });
  };

  return {
    hasValue: () => {
      hydrateOnce();
      return hasPersisted || (writeFailed && memoryValue !== undefined);
    },
    get: () => {
      hydrateOnce();
      if (hasPersisted || (writeFailed && memoryValue !== undefined)) {
        return memoryValue!;
      }
      return clampValue(memoryValue ?? defaultValue);
    },
    set: (raw: number) => {
      const next = clampValue(raw);
      hydrated = true;
      memoryValue = next;
      if (hasMmkv(store, 'number')) {
        try {
          store!.set!(key, next);
          hasPersisted = true;
          writeFailed = false;
        } catch {
          hasPersisted = false;
          writeFailed = true;
        }
      }
      notify(next);
      opts?.onAfterSet?.(next);
    },
    reset: () => {
      hydrated = true;
      hasPersisted = false;
      memoryValue = undefined;
      writeFailed = false;
      safeStorageRemove(store, key);
      notify(defaultValue);
      opts?.onAfterSet?.(defaultValue);
    },
    subscribe: (listener: NumberPrefListener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
