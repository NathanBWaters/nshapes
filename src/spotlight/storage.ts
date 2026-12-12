/**
 * Shared Spotlight Coach persistence (MMKV, cross-mode across Adventure & Starfall Summit).
 *
 * Tracks:
 * - `seenIds`: spotlight tour IDs the player has already completed or skipped
 * - `disabledAll`: true if the player clicked "Exit All Guides" (re-enable anytime in Settings)
 *
 * Uses the exact same reactive listener pattern as `ColorblindStorage` and `FightEffectsStorage`
 * so SettingsSheet, AdventureMode, SpireMode, and SpotlightProvider stay instantly in sync.
 */
import { storage } from '@/utils/storage';
import { hasMmkv, safeStorageRemove } from '@/utils/storageHelpers';
import type { SpotlightPersistedState } from './types';

export const SPOTLIGHT_STORAGE_KEY = 'spotlight_guides_v1';

type Listener = (state: SpotlightPersistedState) => void;

const listeners = new Set<Listener>();

const defaultState = (): SpotlightPersistedState => ({
  version: 1,
  seenIds: [],
  disabledAll: false,
});

let memoryFallback: SpotlightPersistedState = defaultState();

export const sanitizeSpotlightState = (raw: unknown): SpotlightPersistedState => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultState();
  const rec = raw as Record<string, unknown>;
  const seenIds: string[] = [];
  if (Array.isArray(rec.seenIds)) {
    for (const item of rec.seenIds) {
      if (typeof item === 'string' && item.length > 0 && !seenIds.includes(item)) {
        seenIds.push(item);
      }
    }
  }
  return {
    version: 1,
    seenIds,
    disabledAll: Boolean(rec.disabledAll),
  };
};

const emit = (next: SpotlightPersistedState): void => {
  listeners.forEach(fn => {
    try {
      fn(next);
    } catch {
      // ignore subscriber errors
    }
  });
};

let writeFailed = false;

const write = (next: SpotlightPersistedState): SpotlightPersistedState => {
  memoryFallback = next;
  if (hasMmkv(storage, 'string')) {
    try {
      const payload = JSON.stringify(next);
      storage.set(SPOTLIGHT_STORAGE_KEY, payload);
      // Verify readback so silent storage write drops (quota/read-only WebView) fall back to memoryFallback
      writeFailed = storage.getString(SPOTLIGHT_STORAGE_KEY) !== payload;
    } catch {
      // storage unavailable (quota exceeded / private mode): serve from memoryFallback
      writeFailed = true;
    }
  }
  emit(next);
  return next;
};

const read = (): SpotlightPersistedState => {
  if (hasMmkv(storage, 'string')) {
    if (writeFailed) return memoryFallback;
    try {
      const raw = storage.getString(SPOTLIGHT_STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = sanitizeSpotlightState(JSON.parse(raw));
      memoryFallback = parsed;
      return parsed;
    } catch {
      return memoryFallback;
    }
  }
  return memoryFallback;
};

export const SpotlightStorage = {
  get: (): SpotlightPersistedState => read(),

  hasSeen: (tourId: string): boolean => read().seenIds.includes(tourId),

  isDisabled: (): boolean => read().disabledAll,

  markSeen: (tourId: string): SpotlightPersistedState => {
    const cur = read();
    if (!tourId || cur.seenIds.includes(tourId)) return cur;
    return write({ ...cur, seenIds: [...cur.seenIds, tourId] });
  },

  markManySeen: (tourIds: readonly string[]): SpotlightPersistedState => {
    const cur = read();
    const added = tourIds.filter(id => id.length > 0 && !cur.seenIds.includes(id));
    if (added.length === 0) return cur;
    return write({ ...cur, seenIds: [...cur.seenIds, ...added] });
  },

  clearSeen: (tourId: string): SpotlightPersistedState => {
    const cur = read();
    if (!cur.seenIds.includes(tourId)) return cur;
    return write({ ...cur, seenIds: cur.seenIds.filter(id => id !== tourId) });
  },

  setDisabled: (disabledAll: boolean): SpotlightPersistedState => {
    const cur = read();
    if (cur.disabledAll === disabledAll) return cur;
    return write({ ...cur, disabledAll });
  },

  restore: (raw: Partial<SpotlightPersistedState> | SpotlightPersistedState): SpotlightPersistedState =>
    write(sanitizeSpotlightState(raw)),

  resetAll: (): SpotlightPersistedState => {
    writeFailed = false;
    memoryFallback = defaultState();
    if (hasMmkv(storage, 'string')) {
      safeStorageRemove(storage, SPOTLIGHT_STORAGE_KEY);
    }
    return write(defaultState());
  },

  subscribe: (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
