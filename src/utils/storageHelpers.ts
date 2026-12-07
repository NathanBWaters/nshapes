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
}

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

/** Reactive MMKV-backed boolean preference store with safe in-memory fallback. */
export const createBoolPref = (
  store: StorageLike | null | undefined,
  key: string,
  defaultValue: boolean | (() => boolean),
  onAfterSet?: (enabled: boolean) => void
): BoolPrefStore => {
  const listeners = new Set<BoolPrefListener>();
  let memoryValue: boolean | undefined;
  let writeFailed = false;

  const fallbackDefault = () => (typeof defaultValue === 'function' ? defaultValue() : defaultValue);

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
      if (hasMmkv(store, 'boolean')) {
        try {
          if (store!.getBoolean!(key) !== undefined) return true;
          return writeFailed && memoryValue !== undefined;
        } catch {
          return memoryValue !== undefined;
        }
      }
      return memoryValue !== undefined;
    },
    get: () => {
      if (hasMmkv(store, 'boolean')) {
        try {
          const persisted = store!.getBoolean!(key);
          if (persisted !== undefined) {
            return writeFailed && memoryValue !== undefined ? memoryValue : persisted;
          }
          return writeFailed && memoryValue !== undefined ? memoryValue : fallbackDefault();
        } catch {
          return memoryValue ?? fallbackDefault();
        }
      }
      return memoryValue ?? fallbackDefault();
    },
    set: (enabled: boolean) => {
      memoryValue = enabled;
      if (hasMmkv(store, 'boolean')) {
        try {
          store!.set!(key, enabled);
          writeFailed = false;
        } catch {
          // Storage quota exceeded or private-browsing SecurityError: preserve in-memory state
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

/** Reactive MMKV-backed numeric preference store with clamping and safe in-memory fallback. */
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
  let memoryValue: number | undefined;
  let writeFailed = false;

  const clampValue = (raw: number): number => {
    if (!Number.isFinite(raw)) return defaultValue;
    let v = raw;
    if (opts?.min !== undefined && v < opts.min) v = opts.min;
    if (opts?.max !== undefined && v > opts.max) v = opts.max;
    return v;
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
      if (hasMmkv(store, 'number')) {
        try {
          if (store!.getNumber!(key) !== undefined) return true;
          return writeFailed && memoryValue !== undefined;
        } catch {
          return memoryValue !== undefined;
        }
      }
      return memoryValue !== undefined;
    },
    get: () => {
      if (hasMmkv(store, 'number')) {
        try {
          const persisted = store!.getNumber!(key);
          if (persisted !== undefined && Number.isFinite(persisted)) {
            return clampValue(writeFailed && memoryValue !== undefined ? memoryValue : persisted);
          }
          return clampValue(writeFailed && memoryValue !== undefined ? memoryValue : defaultValue);
        } catch {
          return clampValue(memoryValue ?? defaultValue);
        }
      }
      return clampValue(memoryValue ?? defaultValue);
    },
    set: (raw: number) => {
      const next = clampValue(raw);
      memoryValue = next;
      if (hasMmkv(store, 'number')) {
        try {
          store!.set!(key, next);
          writeFailed = false;
        } catch {
          writeFailed = true;
        }
      }
      notify(next);
      opts?.onAfterSet?.(next);
    },
    reset: () => {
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
