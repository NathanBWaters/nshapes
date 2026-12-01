import {
  CosmeticColorSet,
  CosmeticItemDef,
  CosmeticSlot,
} from '../types';
import { CAPES, CAPES_BY_ID } from './capes';
import { EYEWEAR, EYEWEAR_BY_ID } from './eyewear';
import { HATS, HATS_BY_ID } from './hats';
import { NECKWEAR, NECKWEAR_BY_ID } from './neck';
import { OUTFITS, OUTFITS_BY_ID } from './outfits';
import { PROPS, PROPS_BY_ID } from './props';

export { CAPES, CAPES_BY_ID } from './capes';
export { EYEWEAR, EYEWEAR_BY_ID } from './eyewear';
export { HATS, HATS_BY_ID } from './hats';
export { NECKWEAR, NECKWEAR_BY_ID } from './neck';
export { OUTFITS, OUTFITS_BY_ID } from './outfits';
export { PROPS, PROPS_BY_ID } from './props';

/** Full 100% free Style Store cosmetic catalog (50 hand-inked mochi storybook items across 6 slots). */
export const COSMETICS: readonly CosmeticItemDef[] = [
  ...HATS,
  ...EYEWEAR,
  ...NECKWEAR,
  ...OUTFITS,
  ...CAPES,
  ...PROPS,
];

/** Cosmetics grouped by wardrobe slot. */
export const COSMETICS_BY_SLOT: Readonly<Record<CosmeticSlot, readonly CosmeticItemDef[]>> = {
  hat: HATS,
  eyewear: EYEWEAR,
  neck: NECKWEAR,
  outfit: OUTFITS,
  cape: CAPES,
  prop: PROPS,
};

/** Fast O(1) lookup table from cosmetic ID to definition. */
export const COSMETICS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = {
  ...HATS_BY_ID,
  ...EYEWEAR_BY_ID,
  ...NECKWEAR_BY_ID,
  ...OUTFITS_BY_ID,
  ...CAPES_BY_ID,
  ...PROPS_BY_ID,
};

export function getCosmeticById(id?: string | null): CosmeticItemDef | null {
  if (!id) return null;
  return COSMETICS_BY_ID[id] ?? null;
}

export function getCosmeticsForSlot(slot: CosmeticSlot): readonly CosmeticItemDef[] {
  return COSMETICS_BY_SLOT[slot];
}

/**
 * Resolves a cosmetic item's active `CosmeticColorSet` from an optional swatch ID,
 * falling back cleanly to `item.defaultColors`.
 */
export function resolveCosmeticColors(
  item: CosmeticItemDef,
  swatchId?: string | null
): CosmeticColorSet {
  if (!swatchId || !item.swatches?.length) {
    return item.defaultColors;
  }
  const match = item.swatches.find((s) => s.id === swatchId);
  return match ? match.colors : item.defaultColors;
}
