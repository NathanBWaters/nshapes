/**
 * MMKV-backed reactive preference store for tactile haptic feedback.
 */
import { storage } from '@/utils/storage';
import { createBoolPref } from '@/utils/storageHelpers';

export const HAPTICS_STORAGE_KEY = 'haptics_enabled';

/** Haptics preference helper (default ON; gates all `src/utils/haptics.ts` triggers). */
export const HapticsStorage = createBoolPref(storage, HAPTICS_STORAGE_KEY, true);
