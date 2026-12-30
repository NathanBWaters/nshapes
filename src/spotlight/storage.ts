/** Shared Spotlight Coach persistence (MMKV). */
import { storage } from '@/utils/storage';
import { hasMmkv, safeStorageRemove } from '@/utils/storageHelpers';
import { safeStorageSetWithRescue } from '@/utils/storageQuota';
import type { SpotlightPersistedState } from './types';

export const SPOTLIGHT_STORAGE_KEY = 'spotlight_guides_v1';

type Listener = (state: SpotlightPersistedState) => void;
const listeners = new Set<Listener>();
const defaultState = (): SpotlightPersistedState => ({ version: 1, seenIds: [], disabledAll: false });
let memoryFallback = defaultState();
let writeFailed = false;

export const sanitizeSpotlightState = (raw: unknown): SpotlightPersistedState => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultState();
  const rec = raw as Record<string, unknown>;
  const seenIds = Array.isArray(rec.seenIds)
    ? Array.from(new Set(rec.seenIds.filter((x): x is string => typeof x === 'string' && x.length > 0)))
    : [];
  return { version: 1, seenIds, disabledAll: Boolean(rec.disabledAll) };
};

const write = (next: SpotlightPersistedState): SpotlightPersistedState => {
  memoryFallback = next;
  if (hasMmkv(storage, 'string')) {
    const payload = JSON.stringify(next);
    const res = safeStorageSetWithRescue(storage, SPOTLIGHT_STORAGE_KEY, payload);
    try {
      writeFailed = !res.ok || storage.getString(SPOTLIGHT_STORAGE_KEY) !== payload;
    } catch {
      writeFailed = true;
    }
  }
  listeners.forEach(fn => {
    try {
      fn(next);
    } catch {
      // ignore subscriber errors
    }
  });
  return next;
};

const read = (): SpotlightPersistedState => {
  if (!hasMmkv(storage, 'string') || writeFailed) return memoryFallback;
  try {
    const raw = storage.getString(SPOTLIGHT_STORAGE_KEY);
    return raw ? (memoryFallback = sanitizeSpotlightState(JSON.parse(raw))) : defaultState();
  } catch {
    return memoryFallback;
  }
};

const update = (fn: (cur: SpotlightPersistedState) => SpotlightPersistedState | null) => {
  const cur = read();
  const next = fn(cur);
  return next ? write(next) : cur;
};

export const SpotlightStorage = {
  get: read,
  hasSeen: (tourId: string) => read().seenIds.includes(tourId),
  isDisabled: () => read().disabledAll,
  markSeen: (id: string) => update(c => (id && !c.seenIds.includes(id) ? { ...c, seenIds: [...c.seenIds, id] } : null)),
  markManySeen: (ids: readonly string[]) => update(c => {
    const add = ids.filter(id => id.length > 0 && !c.seenIds.includes(id));
    return add.length ? { ...c, seenIds: [...c.seenIds, ...add] } : null;
  }),
  clearSeen: (id: string) => update(c => (c.seenIds.includes(id) ? { ...c, seenIds: c.seenIds.filter(x => x !== id) } : null)),
  /** Every tip can show again. Tips that were turned off stay off. */
  forgetSeen: () => update(c => (c.seenIds.length ? { ...c, seenIds: [] } : null)),
  setDisabled: (disabledAll: boolean) => update(c => (c.disabledAll === disabledAll ? null : { ...c, disabledAll })),
  restore: (raw: Partial<SpotlightPersistedState> | SpotlightPersistedState) => write(sanitizeSpotlightState(raw)),
  reload: () => {
    writeFailed = false;
    const next = read();
    listeners.forEach(fn => {
      try {
        fn(next);
      } catch {
        // ignore subscriber errors
      }
    });
    return next;
  },
  resetAll: () => {
    writeFailed = false;
    memoryFallback = defaultState();
    if (hasMmkv(storage, 'string')) safeStorageRemove(storage, SPOTLIGHT_STORAGE_KEY);
    return write(defaultState());
  },
  subscribe: (listener: Listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
