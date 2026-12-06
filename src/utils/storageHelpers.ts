/**
 * Pure MMKV helper combinators (zero imports so partial `@/utils/storage`
 * Jest mocks pass their mocked `storage` instance cleanly with zero cycle).
 */

export type BoolPrefListener = (enabled: boolean) => void;

export interface BoolPrefStore {
  hasValue: () => boolean;
  get: () => boolean;
  set: (enabled: boolean) => void;
  subscribe: (listener: BoolPrefListener) => () => void;
}

export interface StorageLike {
  getBoolean?: (key: string) => boolean | undefined;
  getString?: (key: string) => string | undefined;
  set?: (key: string, value: string | number | boolean) => void;
  remove?: (key: string) => unknown;
  delete?: (key: string) => unknown;
}

export const hasMmkv = (store: StorageLike | null | undefined, kind: 'boolean' | 'string' = 'boolean'): boolean =>
  Boolean(
    store &&
      typeof store.set === 'function' &&
      typeof (kind === 'string' ? store.getString : store.getBoolean) === 'function'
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
