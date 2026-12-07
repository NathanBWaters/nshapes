/**
 * MMKV-backed reactive preference stores for screen shake, screen flashes,
 * global fight effects, and Dopamine Max mode.
 */
import { useEffect, useState } from 'react';
import { storage } from '@/utils/storage';
import { createBoolPref, createNumberPref } from '@/utils/storageHelpers';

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

/** Dopamine Max screen-edge bounce preference for particles & card remnants (default ON). */
export const EdgeBounceStorage = createBoolPref(storage, EDGE_BOUNCE_STORAGE_KEY, true);

/** Reactive hook for the Dopamine Max user preference (default ON). */
export const useDopamineMaxEnabled = (): boolean => {
  const [enabled, setEnabled] = useState<boolean>(() => DopamineMaxStorage.get());
  useEffect(() => {
    setEnabled(DopamineMaxStorage.get());
    return DopamineMaxStorage.subscribe(setEnabled);
  }, []);
  return enabled;
};

/** Reactive hook for Dopamine Max screen-edge particle & card-remnant bouncing (default ON). */
export const useEdgeBounceEnabled = (): boolean => {
  const [enabled, setEnabled] = useState<boolean>(() => EdgeBounceStorage.get());
  useEffect(() => {
    setEnabled(EdgeBounceStorage.get());
    return EdgeBounceStorage.subscribe(setEnabled);
  }, []);
  return enabled;
};

// ─── Finishing Blow Slow-Mo Feel Lab Parameters ─────────────────────────────

/** Original baseline victory bullet-time hold before the +3.0 s real-time extension. */
export const FINISHER_SLOWMO_BASE_HOLD_MS = 1280;
/** Default extra real-time slow-mo duration added to finishing blows (+3.0 s). */
export const FINISHER_SLOWMO_DEFAULT_EXTRA_MS = 3000;
/** Default victory slow-mo hold in real time (4,280 ms = 1,280 ms base + 3,000 ms). */
export const FINISHER_SLOWMO_DEFAULT_HOLD_MS =
  FINISHER_SLOWMO_BASE_HOLD_MS + FINISHER_SLOWMO_DEFAULT_EXTRA_MS;
/** Original baseline defeat bullet-time hold before the +3.0 s real-time extension. */
export const FINISHER_DEFEAT_BASE_HOLD_MS = 1050;
/** Clamped tuning range for real-time slow-mo hold duration (0.6 s .. 10.0 s). */
export const FINISHER_SLOWMO_HOLD_MIN_MS = 600;
export const FINISHER_SLOWMO_HOLD_MAX_MS = 10000;

/** Default Tarantino bullet-time playback speed (0.1× = 10× slower particle/VFX time). */
export const FINISHER_DEFAULT_BULLET_SPEED = 0.1;
export const FINISHER_BULLET_SPEED_MIN = 0.04;
export const FINISHER_BULLET_SPEED_MAX = 0.5;

/** Default simulated VFX damage multiplier on finishing blows (2×). */
export const FINISHER_DEFAULT_DAMAGE_MULT = 2;
export const FINISHER_DAMAGE_MULT_MIN = 1;
export const FINISHER_DAMAGE_MULT_MAX = 10;

/** Default full-speed 1× normal window AFTER particles pop before slow-mo begins (260 ms). */
export const FINISHER_DEFAULT_NORMAL_LEAD_MS = 260;
export const FINISHER_NORMAL_LEAD_MIN_MS = 0;
export const FINISHER_NORMAL_LEAD_MAX_MS = 1500;

/** Default smooth time-dilation ease duration from 1.0× down into bullet-time (220 ms; 0 = instant snap). */
export const FINISHER_DEFAULT_EASE_MS = 220;
export const FINISHER_EASE_MIN_MS = 0;
export const FINISHER_EASE_MAX_MS = 1000;

/** Sentinel value meaning "never cover the slow-mo chaos with a mid-screen banner". */
export const FINISHER_BANNER_DELAY_OFF = -1;
/** Default unobstructed slow-mo chaos duration before the victory screen/banner appears (2.3 s). */
export const FINISHER_DEFAULT_BANNER_DELAY_MS = 2300;
export const FINISHER_BANNER_DELAY_MIN_MS = -1;
export const FINISHER_BANNER_DELAY_MAX_MS = 8000;

export const FINISHER_SLOWMO_HOLD_MS_STORAGE_KEY = 'finisher_slowmo_hold_ms';
export const FINISHER_BULLET_SPEED_STORAGE_KEY = 'finisher_bullet_speed';
export const FINISHER_DAMAGE_MULT_STORAGE_KEY = 'finisher_vfx_damage_mult';
export const FINISHER_NORMAL_LEAD_MS_STORAGE_KEY = 'finisher_normal_lead_ms';
export const FINISHER_EASE_MS_STORAGE_KEY = 'finisher_slowmo_ease_ms';
export const FINISHER_BANNER_DELAY_MS_STORAGE_KEY = 'finisher_banner_delay_ms';

/** Real-time finishing-blow slow-mo hold duration (ms, default 4,280 ms = +3.0 s over original 1,280 ms). */
export const FinisherSlowMoHoldMsStorage = createNumberPref(
  storage,
  FINISHER_SLOWMO_HOLD_MS_STORAGE_KEY,
  FINISHER_SLOWMO_DEFAULT_HOLD_MS,
  { min: FINISHER_SLOWMO_HOLD_MIN_MS, max: FINISHER_SLOWMO_HOLD_MAX_MS }
);

/** Tarantino bullet-time playback speed during battle-end finishers (default 0.1×). */
export const FinisherBulletSpeedStorage = createNumberPref(
  storage,
  FINISHER_BULLET_SPEED_STORAGE_KEY,
  FINISHER_DEFAULT_BULLET_SPEED,
  { min: FINISHER_BULLET_SPEED_MIN, max: FINISHER_BULLET_SPEED_MAX }
);

/** Visual-only simulated damage multiplier on finishing blows (default 2×; zero gameplay impact). */
export const FinisherDamageMultStorage = createNumberPref(
  storage,
  FINISHER_DAMAGE_MULT_STORAGE_KEY,
  FINISHER_DEFAULT_DAMAGE_MULT,
  { min: FINISHER_DAMAGE_MULT_MIN, max: FINISHER_DAMAGE_MULT_MAX }
);

/** Real-time 1× normal speed window after match pop before slow-mo engages (default 260 ms). */
export const FinisherNormalLeadMsStorage = createNumberPref(
  storage,
  FINISHER_NORMAL_LEAD_MS_STORAGE_KEY,
  FINISHER_DEFAULT_NORMAL_LEAD_MS,
  { min: FINISHER_NORMAL_LEAD_MIN_MS, max: FINISHER_NORMAL_LEAD_MAX_MS }
);

/** Smooth deceleration ease duration from 1× into bullet-time slow-mo (default 220 ms; 0 = instant snap). */
export const FinisherSlowMoEaseMsStorage = createNumberPref(
  storage,
  FINISHER_EASE_MS_STORAGE_KEY,
  FINISHER_DEFAULT_EASE_MS,
  { min: FINISHER_EASE_MIN_MS, max: FINISHER_EASE_MAX_MS }
);

/** Delay (ms) into slow-mo before the victory banner appears, keeping slow-mo chaos unobstructed (default 2,300 ms; -1 = Off). */
export const FinisherBannerDelayMsStorage = createNumberPref(
  storage,
  FINISHER_BANNER_DELAY_MS_STORAGE_KEY,
  FINISHER_DEFAULT_BANNER_DELAY_MS,
  { min: FINISHER_BANNER_DELAY_MIN_MS, max: FINISHER_BANNER_DELAY_MAX_MS }
);

/** Derive the matching defeat bullet-time hold from the victory slow-mo hold (4,050 ms at default). */
export const resolveDefeatBulletTimeMs = (winHoldMs: number = FinisherSlowMoHoldMsStorage.get()): number => {
  const delta = winHoldMs - FINISHER_SLOWMO_BASE_HOLD_MS;
  return Math.max(
    FINISHER_SLOWMO_HOLD_MIN_MS,
    Math.min(FINISHER_SLOWMO_HOLD_MAX_MS, Math.round(FINISHER_DEFEAT_BASE_HOLD_MS + delta))
  );
};

/** Reset all Finishing Blow Feel Lab parameters back to shipped defaults. */
export const resetFinisherTuningDefaults = (): void => {
  FinisherSlowMoHoldMsStorage.reset();
  FinisherBulletSpeedStorage.reset();
  FinisherDamageMultStorage.reset();
  FinisherNormalLeadMsStorage.reset();
  FinisherSlowMoEaseMsStorage.reset();
  FinisherBannerDelayMsStorage.reset();
};

/** Reactive hook for the real-time finishing-blow slow-mo hold duration (ms). */
export const useFinisherSlowMoHoldMs = (): number => {
  const [ms, setMs] = useState<number>(() => FinisherSlowMoHoldMsStorage.get());
  useEffect(() => {
    setMs(FinisherSlowMoHoldMsStorage.get());
    return FinisherSlowMoHoldMsStorage.subscribe(setMs);
  }, []);
  return ms;
};

/** Reactive hook for the Tarantino bullet-time playback speed (e.g. 0.1 = 0.1×). */
export const useFinisherBulletSpeed = (): number => {
  const [speed, setSpeed] = useState<number>(() => FinisherBulletSpeedStorage.get());
  useEffect(() => {
    setSpeed(FinisherBulletSpeedStorage.get());
    return FinisherBulletSpeedStorage.subscribe(setSpeed);
  }, []);
  return speed;
};

/** Reactive hook for the visual-only finishing-blow simulated damage multiplier (default 2×). */
export const useFinisherDamageMult = (): number => {
  const [mult, setMult] = useState<number>(() => FinisherDamageMultStorage.get());
  useEffect(() => {
    setMult(FinisherDamageMultStorage.get());
    return FinisherDamageMultStorage.subscribe(setMult);
  }, []);
  return mult;
};

/** Reactive hook for the full-speed 1× normal lead-in duration before slow-mo begins (ms). */
export const useFinisherNormalLeadMs = (): number => {
  const [ms, setMs] = useState<number>(() => FinisherNormalLeadMsStorage.get());
  useEffect(() => {
    setMs(FinisherNormalLeadMsStorage.get());
    return FinisherNormalLeadMsStorage.subscribe(setMs);
  }, []);
  return ms;
};

/** Reactive hook for the smooth time-dilation ease duration from 1× into bullet-time (ms). */
export const useFinisherSlowMoEaseMs = (): number => {
  const [ms, setMs] = useState<number>(() => FinisherSlowMoEaseMsStorage.get());
  useEffect(() => {
    setMs(FinisherSlowMoEaseMsStorage.get());
    return FinisherSlowMoEaseMsStorage.subscribe(setMs);
  }, []);
  return ms;
};

/** Reactive hook for the unobstructed slow-mo delay before the victory banner appears (ms; -1 = Off). */
export const useFinisherBannerDelayMs = (): number => {
  const [ms, setMs] = useState<number>(() => FinisherBannerDelayMsStorage.get());
  useEffect(() => {
    setMs(FinisherBannerDelayMsStorage.get());
    return FinisherBannerDelayMsStorage.subscribe(setMs);
  }, []);
  return ms;
};
