/** Mobile & Web haptic feedback gated by HapticsStorage (expo-haptics on native, Web Vibration API fallback on web). */
import { Platform } from 'react-native';
import { HapticsStorage } from './hapticsStorage';

export { HapticsStorage };

export interface HapticsModuleLike {
  ImpactFeedbackStyle: { Light: unknown; Medium: unknown; Heavy: unknown };
  NotificationFeedbackType: { Success: unknown; Error: unknown; Warning: unknown };
  impactAsync: (style: unknown) => Promise<void>;
  notificationAsync: (type: unknown) => Promise<void>;
  selectionAsync: () => Promise<void>;
}

/** Crisp short vibration patterns (ms) for browsers supporting the Web Vibration API (e.g. Android Chrome/PWA). */
export const WEB_VIBRATION_PATTERNS = {
  selection: 6,
  light: 10,
  medium: 18,
  heavy: 28,
  success: [12, 40, 16],
  warning: [14, 28, 14],
  error: [18, 35, 22],
  bossKo: [26, 60, 20],
  counterExplode: [24, 30, 34],
} as const satisfies Record<string, number | readonly number[]>;

let nativeHaptics: HapticsModuleLike | null = null;
let testHapticsOverride: HapticsModuleLike | null = null;

if (Platform?.OS !== 'web') {
  try { nativeHaptics = require('expo-haptics') as HapticsModuleLike; } catch { /* unavailable */ }
}

export const __setHapticsModuleForTests = (mod: HapticsModuleLike | null): void => {
  testHapticsOverride = mod;
};

export type HapticType = 'light' | 'medium' | 'heavy' | 'success' | 'error' | 'warning';

const activeNativeHaptics = (): HapticsModuleLike | null => {
  try {
    const os = Platform?.OS;
    if (!os || os === 'web' || !HapticsStorage.get()) return null;
    return testHapticsOverride ?? nativeHaptics;
  } catch {
    return null;
  }
};

const vibrateWeb = (pattern: number | readonly number[]): boolean => {
  try {
    if (Platform?.OS !== 'web' || !HapticsStorage.get()) return false;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
    const arg: number | number[] = Array.isArray(pattern) ? [...pattern] : (pattern as number);
    return Boolean(navigator.vibrate(arg));
  } catch {
    return false;
  }
};

const scheduleFollowUpSuccess = (delayMs: number): void => {
  const haptics = activeNativeHaptics();
  if (!haptics) return;
  const timer = setTimeout(() => {
    if (!HapticsStorage.get()) return;
    try { void Promise.resolve(haptics.notificationAsync(haptics.NotificationFeedbackType.Success)).catch(() => undefined); } catch { /* ignore */ }
  }, delayMs);
  (timer as unknown as { unref?: () => void })?.unref?.();
};

export const triggerHaptic = async (type: HapticType = 'light'): Promise<void> => {
  if (Platform?.OS === 'web') {
    vibrateWeb(WEB_VIBRATION_PATTERNS[type]);
    return;
  }
  const h = activeNativeHaptics();
  if (!h) return;
  try {
    const impact = { light: h.ImpactFeedbackStyle.Light, medium: h.ImpactFeedbackStyle.Medium, heavy: h.ImpactFeedbackStyle.Heavy };
    const notif = { success: h.NotificationFeedbackType.Success, error: h.NotificationFeedbackType.Error, warning: h.NotificationFeedbackType.Warning };
    if (type in impact) await h.impactAsync(impact[type as keyof typeof impact]);
    else await h.notificationAsync(notif[type as keyof typeof notif]);
  } catch { /* ignore */ }
};

export const selectionHaptic = (): Promise<void> => {
  if (Platform?.OS === 'web') {
    vibrateWeb(WEB_VIBRATION_PATTERNS.selection);
    return Promise.resolve();
  }
  const h = activeNativeHaptics();
  if (!h) return Promise.resolve();
  try { return Promise.resolve(h.selectionAsync()).catch(() => undefined); } catch { return Promise.resolve(); }
};

export const triggerImpactHaptic = (tier: number): Promise<void> => {
  const clamped = Math.max(0, Math.round(tier));
  return triggerHaptic(clamped >= 2 ? 'heavy' : clamped === 1 ? 'medium' : 'light');
};

export const triggerParryHaptic = (perfect: boolean): Promise<void> => triggerHaptic(perfect ? 'success' : 'medium');

/** Heavy tactile shatter pulse for Counter & Perfect Gold-Zone Counter Bar explosions. */
export const triggerCounterExplosionHaptic = async (perfect: boolean): Promise<void> => {
  if (Platform?.OS === 'web') {
    vibrateWeb(perfect ? WEB_VIBRATION_PATTERNS.counterExplode : WEB_VIBRATION_PATTERNS.heavy);
    return;
  }
  if (perfect) {
    await triggerHaptic('heavy');
    scheduleFollowUpSuccess(60);
    return;
  }
  await triggerHaptic('medium');
};

export const triggerHurtHaptic = (): Promise<void> => triggerHaptic('error');

export const triggerKoHaptic = async (isBoss = false): Promise<void> => {
  if (Platform?.OS === 'web') {
    vibrateWeb(isBoss ? WEB_VIBRATION_PATTERNS.bossKo : WEB_VIBRATION_PATTERNS.heavy);
    return;
  }
  await triggerHaptic('heavy');
  if (isBoss) scheduleFollowUpSuccess(95);
};

export const triggerStarStampHaptic = async (starIndex: number): Promise<void> => {
  if (starIndex >= 2) {
    await triggerHaptic('heavy');
    scheduleFollowUpSuccess(70);
    return;
  }
  await triggerHaptic('medium');
};

export const triggerHealHaptic = (): Promise<void> => triggerHaptic('light');
export const triggerEvolutionHaptic = (): Promise<void> => triggerHaptic('heavy');
export const triggerRankSealHaptic = (): Promise<void> => triggerHaptic('light');
