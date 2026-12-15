import { createMMKV } from 'react-native-mmkv';
import { createBoolPref, type BoolPrefListener, type BoolPrefStore } from './storageHelpers';

export const storage = createMMKV({
  id: 'trioevo-storage',
});

const LEGACY_STORAGE_ID = 'nshapes-storage';
const STORAGE_BOOL_KEYS = new Set(['sound_enabled', 'music_enabled', 'colorblind_mode']);

function remapLegacyStorageKey(key: string): string {
  if (key.startsWith('nshapes_')) return `trioevo_${key.slice('nshapes_'.length)}`;
  if (key.startsWith('nshapes:')) return `trioevo:${key.slice('nshapes:'.length)}`;
  return key;
}

/** One-time silent migration from pre-rebrand MMKV/localStorage keys so existing saves are never lost. */
export function migrateLegacyStorage(): void {
  try {
    const legacy = createMMKV({ id: LEGACY_STORAGE_ID });
    const keys = legacy.getAllKeys();
    for (const key of keys) {
      const destKey = remapLegacyStorageKey(key);
      if (!storage.contains(destKey)) {
        const strVal = legacy.getString(key);
        if (typeof strVal === 'string') {
          if (STORAGE_BOOL_KEYS.has(destKey) && (strVal === 'true' || strVal === 'false')) {
            storage.set(destKey, strVal === 'true');
          } else {
            storage.set(destKey, strVal);
          }
        } else {
          const boolVal = legacy.getBoolean(key);
          if (typeof boolVal === 'boolean') {
            storage.set(destKey, boolVal);
          } else {
            const numVal = legacy.getNumber(key);
            if (typeof numVal === 'number') storage.set(destKey, numVal);
          }
        }
      }
      legacy.remove(key);
    }
  } catch {
    // Migration must never block app startup
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const directPairs: readonly [string, string][] = [
        ['nshapes_wardrobe_v1', 'trioevo_wardrobe_v1'],
        ['nshapes:first_sub3_retry_nudge_seen', 'trioevo:first_sub3_retry_nudge_seen'],
        ['nshapes:hud_inspect_tip_seen', 'trioevo:hud_inspect_tip_seen'],
      ];
      for (const [oldKey, newKey] of directPairs) {
        const oldVal = window.localStorage.getItem(oldKey);
        if (oldVal !== null) {
          if (window.localStorage.getItem(newKey) === null) {
            window.localStorage.setItem(newKey, oldVal);
          }
          window.localStorage.removeItem(oldKey);
        }
      }
    } catch {
      // Ignore private-browsing / quota errors
    }
  }
}

migrateLegacyStorage();

const STORAGE_KEYS = {
  SOUND_ENABLED: 'sound_enabled',
  MUSIC_ENABLED: 'music_enabled',
  COLORBLIND_MODE: 'colorblind_mode',
} as const;

export const MusicStorage: BoolPrefStore = createBoolPref(
  storage,
  STORAGE_KEYS.MUSIC_ENABLED,
  () => SoundStorage.get()
);

const musicMirrorListeners = new Set<BoolPrefListener>();
const baseMusicSubscribe = MusicStorage.subscribe;
MusicStorage.subscribe = (listener: BoolPrefListener) => {
  const unsub = baseMusicSubscribe(listener);
  musicMirrorListeners.add(listener);
  return () => {
    unsub();
    musicMirrorListeners.delete(listener);
  };
};

export const SoundStorage: BoolPrefStore = createBoolPref(
  storage,
  STORAGE_KEYS.SOUND_ENABLED,
  true,
  enabled => {
    if (!MusicStorage.hasValue()) {
      musicMirrorListeners.forEach(fn => {
        try {
          fn(enabled);
        } catch {
          // Ignore subscriber errors
        }
      });
    }
  }
);

export const ColorblindStorage: BoolPrefStore = createBoolPref(
  storage,
  STORAGE_KEYS.COLORBLIND_MODE,
  false
);

export const SettingsStorage = {
  getSoundEnabled: (): boolean => SoundStorage.get(),
  setSoundEnabled: (enabled: boolean): void => SoundStorage.set(enabled),
  getMusicEnabled: (): boolean => MusicStorage.get(),
  setMusicEnabled: (enabled: boolean): void => MusicStorage.set(enabled),
  getColorblindMode: (): boolean => ColorblindStorage.get(),
  setColorblindMode: (enabled: boolean): void => ColorblindStorage.set(enabled),
};
