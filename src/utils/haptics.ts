/** Mobile haptic feedback gated by HapticsStorage (no-op on web/unsupported devices). */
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
  const h = activeNativeHaptics();
  if (!h) return Promise.resolve();
  try { return Promise.resolve(h.selectionAsync()).catch(() => undefined); } catch { return Promise.resolve(); }
};

export const triggerImpactHaptic = (tier: number): Promise<void> => {
  const clamped = Math.max(0, Math.round(tier));
  return triggerHaptic(clamped >= 2 ? 'heavy' : clamped === 1 ? 'medium' : 'light');
};

export const triggerParryHaptic = (perfect: boolean): Promise<void> => triggerHaptic(perfect ? 'success' : 'medium');
export const triggerHurtHaptic = (): Promise<void> => triggerHaptic('error');

export const triggerKoHaptic = async (isBoss = false): Promise<void> => {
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
