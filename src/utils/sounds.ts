import { Platform } from 'react-native';
import { getIsAppActive } from './appLifecycle';
import { MusicStorage, SettingsStorage, SoundStorage } from './storage';
import {
  audioSupported, band, probeAutoplay, setMusicEnabled, setSfxEnabled, sfx, unlockAudio,
  type SfxName,
} from '@/audio';

export type SoundCategory =
  | 'cardSlide' | 'laser' | 'explosion' | 'ricochet' | 'matchValid' | 'matchInvalid'
  | 'gainHeart' | 'gainHint' | 'gainMoney' | 'click' | 'confirm' | 'confirmExit' | 'gameOver';

const CHIP_SFX: Record<SoundCategory, SfxName> = {
  cardSlide: 'deal', laser: 'laser', explosion: 'explosion', ricochet: 'ricochet',
  matchValid: 'match', matchInvalid: 'invalid', gainHeart: 'heart', gainHint: 'hint',
  gainMoney: 'coin', click: 'click', confirm: 'confirm', confirmExit: 'back', gameOver: 'gameOver',
};

const BAND_OWNED: ReadonlySet<SoundCategory> = new Set([
  'matchValid', 'matchInvalid', 'explosion', 'laser', 'ricochet', 'click',
]);

let audioEnabled = true;

try {
  audioEnabled = SettingsStorage.getSoundEnabled();
  if (typeof setSfxEnabled === 'function') setSfxEnabled(audioEnabled);
} catch {
  audioEnabled = true;
}

try {
  if (typeof SettingsStorage?.getMusicEnabled === 'function' && typeof setMusicEnabled === 'function') {
    setMusicEnabled(SettingsStorage.getMusicEnabled());
  }
} catch { /* default music flag stays true */ }

SoundStorage?.subscribe?.(enabled => {
  audioEnabled = enabled;
  if (typeof setSfxEnabled === 'function') setSfxEnabled(enabled);
});

MusicStorage?.subscribe?.(enabled => {
  if (typeof setMusicEnabled === 'function') setMusicEnabled(enabled);
});

const isChipReady = (): boolean => typeof audioSupported === 'function' && audioSupported();

export const playSelect = (selectedCount: number): void => {
  if (band.inFight) {
    if (selectedCount > 0) band.select(selectedCount);
    else band.deselect();
    return;
  }
  if (audioEnabled) void playSound('click');
};

export const initAudio = async (): Promise<void> => {
  if (!isChipReady() || !getIsAppActive()) return;
  if (Platform.OS === 'web') {
    const ua = typeof navigator !== 'undefined'
      ? (navigator as unknown as { userActivation?: { hasBeenActive?: boolean; isActive?: boolean } }).userActivation
      : undefined;
    if (!ua || ua.isActive !== true) {
      if (typeof probeAutoplay === 'function') probeAutoplay();
      return;
    }
  }
  if (typeof unlockAudio === 'function') unlockAudio();
};

export const playSound = async (category: SoundCategory): Promise<void> => {
  if (!audioEnabled || !getIsAppActive()) return;
  if (band.inFight && BAND_OWNED.has(category)) return;
  if (isChipReady()) sfx(CHIP_SFX[category]);
};

export const playLinkBurst = (count = 1): void => {
  if (!audioEnabled || !getIsAppActive() || band.inFight) return;
  if (typeof band?.cue === 'function') band.cue('linkBurst', { amount: count });
};

export const playCardDealing = (count: number, delayMs = 50): void => {
  if (!audioEnabled || !isChipReady()) return;
  for (let i = 0; i < Math.min(count, 8); i++) {
    setTimeout(() => { void playSound('cardSlide'); }, i * delayMs);
  }
};

export const setAudioEnabled = (enabled: boolean): void => {
  audioEnabled = enabled;
  if (typeof setSfxEnabled === 'function') setSfxEnabled(enabled);
};
