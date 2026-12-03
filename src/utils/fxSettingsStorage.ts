/**
 * MMKV-backed reactive preference stores for screen shake, screen flashes,
 * and global fight effects.
 */
import { useEffect, useState } from 'react';
import { storage } from '@/utils/storage';
import { createBoolPref } from '@/utils/storageHelpers';

export const SCREEN_SHAKE_STORAGE_KEY = 'screen_shake_enabled';
export const SCREEN_FLASH_STORAGE_KEY = 'screen_flash_enabled';
export const FIGHT_EFFECTS_STORAGE_KEY = 'fight_effects_enabled';

/** Screen shake preference helper (default ON; gates `useCombatShake`). */
export const ScreenShakeStorage = createBoolPref(storage, SCREEN_SHAKE_STORAGE_KEY, true);

/** Screen flash preference helper (default ON; gates `ChiaroscuroFlash`). */
export const ScreenFlashStorage = createBoolPref(storage, SCREEN_FLASH_STORAGE_KEY, true);

/** Global Fight Effects MMKV store (default ON). */
export const FightEffectsStorage = createBoolPref(storage, FIGHT_EFFECTS_STORAGE_KEY, true);

/** Reactive hook for the Screen Shake user preference. */
export const useScreenShakeEnabled = (): boolean => {
  const [enabled, setEnabled] = useState<boolean>(() => ScreenShakeStorage.get());
  useEffect(() => {
    setEnabled(ScreenShakeStorage.get());
    return ScreenShakeStorage.subscribe(setEnabled);
  }, []);
  return enabled;
};

/** Reactive hook for the Screen Flash user preference. */
export const useScreenFlashEnabled = (): boolean => {
  const [enabled, setEnabled] = useState<boolean>(() => ScreenFlashStorage.get());
  useEffect(() => {
    setEnabled(ScreenFlashStorage.get());
    return ScreenFlashStorage.subscribe(setEnabled);
  }, []);
  return enabled;
};
