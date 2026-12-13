/** MMKV-backed reactive preference stores for screen shake, flashes, fight FX, and finisher tuning. */
import { useSyncExternalStore } from 'react';
import { storage } from '@/utils/storage';
import { createBoolPref, createNumberPref } from '@/utils/storageHelpers';

const usePref = <T,>(store: { subscribe: (fn: (v: T) => void) => () => void; get: () => T }): T =>
  useSyncExternalStore(store.subscribe, store.get, store.get);

export const SCREEN_SHAKE_STORAGE_KEY = 'screen_shake_enabled';
export const SCREEN_FLASH_STORAGE_KEY = 'screen_flash_enabled';
export const FIGHT_EFFECTS_STORAGE_KEY = 'fight_effects_enabled';
export const DOPAMINE_MAX_STORAGE_KEY = 'dopamine_max_enabled';
export const EDGE_BOUNCE_STORAGE_KEY = 'dopamine_edge_bounce_enabled';

export const ScreenShakeStorage = createBoolPref(storage, SCREEN_SHAKE_STORAGE_KEY, true);
export const ScreenFlashStorage = createBoolPref(storage, SCREEN_FLASH_STORAGE_KEY, true);
export const FightEffectsStorage = createBoolPref(storage, FIGHT_EFFECTS_STORAGE_KEY, true);
export const DopamineMaxStorage = createBoolPref(storage, DOPAMINE_MAX_STORAGE_KEY, true);
export const EdgeBounceStorage = createBoolPref(storage, EDGE_BOUNCE_STORAGE_KEY, true);

export const useScreenShakeEnabled = (): boolean => usePref(ScreenShakeStorage);
export const useScreenFlashEnabled = (): boolean => usePref(ScreenFlashStorage);
export const useDopamineMaxEnabled = (): boolean => usePref(DopamineMaxStorage);
export const useEdgeBounceEnabled = (): boolean => usePref(EdgeBounceStorage);

export const FINISHER_SLOWMO_BASE_HOLD_MS = 1280;
export const FINISHER_SLOWMO_DEFAULT_EXTRA_MS = 520;
export const FINISHER_SLOWMO_DEFAULT_HOLD_MS = FINISHER_SLOWMO_BASE_HOLD_MS + FINISHER_SLOWMO_DEFAULT_EXTRA_MS;
export const FINISHER_DEFEAT_BASE_HOLD_MS = 1050;
export const FINISHER_SLOWMO_HOLD_MIN_MS = 600;
export const FINISHER_SLOWMO_HOLD_MAX_MS = 10000;

export const FINISHER_DEFAULT_BULLET_SPEED = 0.1;
export const FINISHER_BULLET_SPEED_MIN = 0.04;
export const FINISHER_BULLET_SPEED_MAX = 0.5;

export const FINISHER_DEFAULT_DAMAGE_MULT = 5;
export const FINISHER_DAMAGE_MULT_MIN = 1;
export const FINISHER_DAMAGE_MULT_MAX = 10;

export const FINISHER_DEFAULT_NORMAL_LEAD_MS = 80;
export const FINISHER_NORMAL_LEAD_MIN_MS = 0;
export const FINISHER_NORMAL_LEAD_MAX_MS = 1500;

export const FINISHER_DEFAULT_EASE_MS = 380;
export const FINISHER_EASE_MIN_MS = 0;
export const FINISHER_EASE_MAX_MS = 1000;

export const FINISHER_BANNER_DELAY_OFF = -1;
export const FINISHER_DEFAULT_BANNER_DELAY_MS = 1800;
export const FINISHER_BANNER_DELAY_MIN_MS = -1;
export const FINISHER_BANNER_DELAY_MAX_MS = 8000;

export const FINISHER_SLOWMO_HOLD_MS_STORAGE_KEY = 'finisher_slowmo_hold_ms';
export const FINISHER_BULLET_SPEED_STORAGE_KEY = 'finisher_bullet_speed';
export const FINISHER_DAMAGE_MULT_STORAGE_KEY = 'finisher_vfx_damage_mult';
export const FINISHER_NORMAL_LEAD_MS_STORAGE_KEY = 'finisher_normal_lead_ms';
export const FINISHER_EASE_MS_STORAGE_KEY = 'finisher_slowmo_ease_ms';
export const FINISHER_BANNER_DELAY_MS_STORAGE_KEY = 'finisher_banner_delay_ms';

export const FinisherSlowMoHoldMsStorage = createNumberPref(
  storage, FINISHER_SLOWMO_HOLD_MS_STORAGE_KEY, FINISHER_SLOWMO_DEFAULT_HOLD_MS,
  { min: FINISHER_SLOWMO_HOLD_MIN_MS, max: FINISHER_SLOWMO_HOLD_MAX_MS },
);
export const FinisherBulletSpeedStorage = createNumberPref(
  storage, FINISHER_BULLET_SPEED_STORAGE_KEY, FINISHER_DEFAULT_BULLET_SPEED,
  { min: FINISHER_BULLET_SPEED_MIN, max: FINISHER_BULLET_SPEED_MAX },
);
export const FinisherDamageMultStorage = createNumberPref(
  storage, FINISHER_DAMAGE_MULT_STORAGE_KEY, FINISHER_DEFAULT_DAMAGE_MULT,
  { min: FINISHER_DAMAGE_MULT_MIN, max: FINISHER_DAMAGE_MULT_MAX },
);
export const FinisherNormalLeadMsStorage = createNumberPref(
  storage, FINISHER_NORMAL_LEAD_MS_STORAGE_KEY, FINISHER_DEFAULT_NORMAL_LEAD_MS,
  { min: FINISHER_NORMAL_LEAD_MIN_MS, max: FINISHER_NORMAL_LEAD_MAX_MS },
);
export const FinisherSlowMoEaseMsStorage = createNumberPref(
  storage, FINISHER_EASE_MS_STORAGE_KEY, FINISHER_DEFAULT_EASE_MS,
  { min: FINISHER_EASE_MIN_MS, max: FINISHER_EASE_MAX_MS },
);
export const FinisherBannerDelayMsStorage = createNumberPref(
  storage, FINISHER_BANNER_DELAY_MS_STORAGE_KEY, FINISHER_DEFAULT_BANNER_DELAY_MS,
  { min: FINISHER_BANNER_DELAY_MIN_MS, max: FINISHER_BANNER_DELAY_MAX_MS },
);

const FINISHER_STORES = [
  FinisherSlowMoHoldMsStorage, FinisherBulletSpeedStorage, FinisherDamageMultStorage,
  FinisherNormalLeadMsStorage, FinisherSlowMoEaseMsStorage, FinisherBannerDelayMsStorage,
];

export const resolveDefeatBulletTimeMs = (winHoldMs: number = FinisherSlowMoHoldMsStorage.get()): number =>
  Math.max(
    FINISHER_SLOWMO_HOLD_MIN_MS,
    Math.min(FINISHER_SLOWMO_HOLD_MAX_MS, Math.round(FINISHER_DEFEAT_BASE_HOLD_MS + (winHoldMs - FINISHER_SLOWMO_BASE_HOLD_MS))),
  );

export const resetFinisherTuningDefaults = (): void => { FINISHER_STORES.forEach(s => s.reset()); };

export const useFinisherSlowMoHoldMs = (): number => usePref(FinisherSlowMoHoldMsStorage);
export const useFinisherBulletSpeed = (): number => usePref(FinisherBulletSpeedStorage);
export const useFinisherDamageMult = (): number => usePref(FinisherDamageMultStorage);
export const useFinisherNormalLeadMs = (): number => usePref(FinisherNormalLeadMsStorage);
export const useFinisherSlowMoEaseMs = (): number => usePref(FinisherSlowMoEaseMsStorage);
export const useFinisherBannerDelayMs = (): number => usePref(FinisherBannerDelayMsStorage);
