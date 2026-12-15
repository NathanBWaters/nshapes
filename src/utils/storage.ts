import { createMMKV } from 'react-native-mmkv';
import { createBoolPref, type BoolPrefListener, type BoolPrefStore } from './storageHelpers';
import { LEGACY_STORAGE_ID, runLegacyStorageMigration } from './storageMigration';

export const storage = createMMKV({
  id: 'trioevo-storage',
});

/** One-time quota-safe, recovery-aware migration from pre-rebrand MMKV/localStorage keys. */
export function migrateLegacyStorage(): void {
  try {
    const legacy = createMMKV({ id: LEGACY_STORAGE_ID });
    let webLocalStorage: Storage | null = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) webLocalStorage = window.localStorage;
    } catch {
      webLocalStorage = null;
    }
    runLegacyStorageMigration(legacy, storage, webLocalStorage);
  } catch {
    // Migration must never block app startup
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
