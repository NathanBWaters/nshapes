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

export const SoundStorage: BoolPrefStore = createBoolPref(
  storage,
  STORAGE_KEYS.SOUND_ENABLED,
  true
);

const rawMusicStorage = createBoolPref(
  storage,
  STORAGE_KEYS.MUSIC_ENABLED,
  () => SoundStorage.get()
);

/**
 * Music preference store that falls back to `SoundStorage` when unset,
 * cleanly forwarding `SoundStorage` updates without monkey-patching `.subscribe`.
 */
export const MusicStorage: BoolPrefStore = {
  hasValue: () => rawMusicStorage.hasValue(),
  get: () => rawMusicStorage.get(),
  set: (enabled: boolean) => rawMusicStorage.set(enabled),
  subscribe: (listener: BoolPrefListener) => {
    const unsubMusic = rawMusicStorage.subscribe(listener);
    const unsubSound = SoundStorage.subscribe(enabled => {
      if (!rawMusicStorage.hasValue()) listener(enabled);
    });
    return () => {
      unsubMusic();
      unsubSound();
    };
  },
};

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
