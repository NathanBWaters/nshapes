import { createMMKV } from 'react-native-mmkv';
import { createBoolPref, type BoolPrefListener, type BoolPrefStore } from './storageHelpers';

export const storage = createMMKV({
  id: 'nshapes-storage',
});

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
