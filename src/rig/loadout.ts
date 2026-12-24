/**
 * Pure-TypeScript Wardrobe loadout normalization helpers.
 *
 * Intentionally free of React Native, MMKV, or Expo imports so headless Node
 * scripts (`replay.ts`, `posthogBreakdown.ts`, CLI replay/balance pipelines)
 * can normalize frozen cosmetic loadouts without pulling in native modules.
 */
import {
  COSMETIC_SLOTS,
  EYE_STYLE_IDS,
  type CosmeticSlot,
  type EyeStyleId,
  type EyeStyleSelection,
  type WardrobeLoadout,
} from './types';

const EYE_STYLE_ID_SET = new Set<string>(EYE_STYLE_IDS);

export function createEmptyLoadout(): WardrobeLoadout {
  return {
    hat: null,
    eyewear: null,
    neck: null,
    outfit: null,
    cape: null,
    prop: null,
    eyeStyle: 'default',
    swatches: {},
    favoriteEmoteId: null,
  };
}

const LEGACY_COSMETIC_ID_MAP: Readonly<Record<string, string>> = {
  scepter_of_nshapes: 'scepter_of_trioevo',
};

export function cleanLoadoutId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return null;
  return LEGACY_COSMETIC_ID_MAP[trimmed] ?? trimmed;
}

export function cleanEyeStyle(raw: unknown): EyeStyleSelection {
  if (typeof raw !== 'string') return 'default';
  const trimmed = raw.trim();
  if (trimmed === 'default' || trimmed.length === 0) return 'default';
  return EYE_STYLE_ID_SET.has(trimmed) ? (trimmed as EyeStyleId) : 'default';
}

export function normalizeLoadout(raw: unknown): WardrobeLoadout {
  const base = createEmptyLoadout();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  for (const slot of COSMETIC_SLOTS) {
    base[slot] = cleanLoadoutId(obj[slot]);
  }
  base.eyeStyle = cleanEyeStyle(obj.eyeStyle);
  const rawSwatches = obj.swatches;
  if (rawSwatches && typeof rawSwatches === 'object' && !Array.isArray(rawSwatches)) {
    const cleanSwatches: Partial<Record<CosmeticSlot, string>> = {};
    for (const slot of COSMETIC_SLOTS) {
      const swatch = cleanLoadoutId((rawSwatches as Record<string, unknown>)[slot]);
      if (swatch && base[slot]) {
        cleanSwatches[slot] = swatch;
      }
    }
    base.swatches = cleanSwatches;
  }
  base.favoriteEmoteId = cleanLoadoutId(obj.favoriteEmoteId);
  const coat = cleanLoadoutId(obj.coat), iris = cleanLoadoutId(obj.iris);
  if (coat) base.coat = coat;
  if (iris) base.iris = iris;
  return base;
}
