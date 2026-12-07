/**
 * MMKV-backed reactive preference stores for screen shake, screen flashes,
 * global fight effects, and Dopamine Max mode.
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

// ─── Dopamine Max (removable mode preference) ───────────────────────────────

export const DOPAMINE_MAX_STORAGE_KEY = 'dopamine_max_enabled';
export const EDGE_BOUNCE_STORAGE_KEY = 'dopamine_edge_bounce_enabled';

/** Dopamine Max visual overdrive preference helper (default ON; removable feature gate). */
export const DopamineMaxStorage = createBoolPref(storage, DOPAMINE_MAX_STORAGE_KEY, true);

/** Experimental Dopamine Max screen-edge bounce preference for particles & card remnants (default OFF; toggle in VFX debugger). */
export const EdgeBounceStorage = createBoolPref(storage, EDGE_BOUNCE_STORAGE_KEY, false);

/** Reactive hook for the Dopamine Max user preference (default ON). */
export const useDopamineMaxEnabled = (): boolean => {
  const [enabled, setEnabled] = useState<boolean>(() => DopamineMaxStorage.get());
  useEffect(() => {
    setEnabled(DopamineMaxStorage.get());
    return DopamineMaxStorage.subscribe(setEnabled);
  }, []);
  return enabled;
};

/** Reactive hook for Dopamine Max screen-edge particle & card-remnant bouncing (default OFF). */
export const useEdgeBounceEnabled = (): boolean => {
  const [enabled, setEnabled] = useState<boolean>(() => EdgeBounceStorage.get());
  useEffect(() => {
    setEnabled(EdgeBounceStorage.get());
    return EdgeBounceStorage.subscribe(setEnabled);
  }, []);
  return enabled;
};
