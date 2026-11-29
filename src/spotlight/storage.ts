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
import type { TourStorage } from 'guideway';
import { storage } from '@/utils/storage';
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

const hasMmkv = (): boolean =>
  Boolean(
    storage &&
      typeof storage.getString === 'function' &&
      typeof storage.set === 'function'
  );

const sanitize = (raw: unknown): SpotlightPersistedState => {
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

const write = (next: SpotlightPersistedState): SpotlightPersistedState => {
  memoryFallback = next;
  if (hasMmkv()) {
    try {
      storage.set(SPOTLIGHT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable (private mode etc.)
    }
  }
  emit(next);
  return next;
};

const read = (): SpotlightPersistedState => {
  if (hasMmkv()) {
    try {
      const raw = storage.getString(SPOTLIGHT_STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = sanitize(JSON.parse(raw));
      memoryFallback = parsed;
      return parsed;
    } catch {
      return defaultState();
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

  resetAll: (): SpotlightPersistedState => {
    if (hasMmkv()) {
      try {
        const s = storage as { remove?: (k: string) => unknown; delete?: (k: string) => unknown };
        if (typeof s.remove === 'function') s.remove(SPOTLIGHT_STORAGE_KEY);
        else if (typeof s.delete === 'function') s.delete(SPOTLIGHT_STORAGE_KEY);
      } catch {
        // ignore removal errors
      }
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

/**
 * `guideway` `TourStorage` adapter backed by `SpotlightStorage` / MMKV.
 */
export const guidewayMmkvStorage: TourStorage = {
  getItem: (key: string): string | null => {
    if (!hasMmkv()) return null;
    try {
      return storage.getString(key) ?? null;
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    if (!hasMmkv()) return;
    try {
      storage.set(key, value);
    } catch {
      // ignore storage errors
    }
  },
  removeItem: (key: string): void => {
    if (!hasMmkv()) return;
    try {
      const s = storage as { remove?: (k: string) => unknown; delete?: (k: string) => unknown };
      if (typeof s.remove === 'function') s.remove(key);
      else if (typeof s.delete === 'function') s.delete(key);
    } catch {
      // ignore storage errors
    }
  },
};
