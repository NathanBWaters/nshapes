import { getIsAppActive } from './appLifecycle';
import { SettingsStorage, SoundStorage } from './storage';
import { sfx, band, audioSupported, setSfxEnabled, unlockAudio, type SfxName } from '@/audio';

export type SoundCategory =
  | 'cardSlide'
  | 'laser'
  | 'explosion'
  | 'ricochet'
  | 'matchValid'
  | 'matchInvalid'
  | 'graceUsed'
  | 'gainHeart'
  | 'gainHint'
  | 'gainGrace'
  | 'gainMoney'
  | 'click'
  | 'confirm'
  | 'confirmExit'
  | 'gameOver';

const CHIP_SFX: Record<SoundCategory, SfxName> = {
  cardSlide: 'deal',
  laser: 'laser',
  explosion: 'explosion',
  ricochet: 'ricochet',
  matchValid: 'match',
  matchInvalid: 'invalid',
  graceUsed: 'grace',
  gainHeart: 'heart',
  gainHint: 'hint',
  gainGrace: 'graceGain',
  gainMoney: 'coin',
  click: 'click',
  confirm: 'confirm',
  confirmExit: 'back',
  gameOver: 'gameOver',
};

const BAND_OWNED: ReadonlySet<SoundCategory> = new Set<SoundCategory>([
  'matchValid',
  'matchInvalid',
  'graceUsed',
  'explosion',
  'laser',
  'ricochet',
  'click',
]);

let audioEnabled = true;

try {
  audioEnabled = SettingsStorage.getSoundEnabled();
  if (typeof setSfxEnabled === 'function') {
    setSfxEnabled(audioEnabled);
  }
} catch {
  audioEnabled = true;
}

if (typeof SoundStorage?.subscribe === 'function') {
  SoundStorage.subscribe((enabled) => {
    audioEnabled = enabled;
    if (typeof setSfxEnabled === 'function') {
      setSfxEnabled(enabled);
    }
  });
}

const isChipReady = (): boolean =>
  typeof audioSupported === 'function' && audioSupported();

export const playSelect = (selectedCount: number): void => {
  if (band.inFight) {
    if (selectedCount > 0) band.select(selectedCount);
    else band.deselect();
    return;
  }
  if (!audioEnabled) return;
  void playSound('click');
};

export const initAudio = async (): Promise<void> => {
  if (!isChipReady() || !audioEnabled || !getIsAppActive()) return;
  if (typeof unlockAudio === 'function') {
    unlockAudio();
  }
};

export const playSound = async (category: SoundCategory): Promise<void> => {
  if (!audioEnabled || !getIsAppActive()) return;
  if (band.inFight && BAND_OWNED.has(category)) return;
  if (isChipReady()) {
    sfx(CHIP_SFX[category]);
  }
};

export const playCardDealing = (count: number, delayMs: number = 50): void => {
  if (!audioEnabled || !isChipReady()) return;
  const maxSounds = Math.min(count, 8);
  for (let i = 0; i < maxSounds; i++) {
    setTimeout(() => {
      void playSound('cardSlide');
    }, i * delayMs);
  }
};

export const setAudioEnabled = (enabled: boolean): void => {
  audioEnabled = enabled;
  if (typeof setSfxEnabled === 'function') {
    setSfxEnabled(enabled);
  }
};
