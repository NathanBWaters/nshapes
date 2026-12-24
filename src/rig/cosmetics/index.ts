import {
  CosmeticColorSet,
  CosmeticItemDef,
  CosmeticSlot,
} from '../types';
import { CAPES, CAPES_BY_ID } from './capes';
import { EYEWEAR, EYEWEAR_BY_ID } from './eyewear';
import { HATS, HATS_BY_ID } from './hats';
import { LIVING_ITEMS } from './living';
import { NECKWEAR, NECKWEAR_BY_ID } from './neck';
import { OUTFITS, OUTFITS_BY_ID } from './outfits';
import { PROPS, PROPS_BY_ID } from './props';

export { CAPES, CAPES_BY_ID } from './capes';
export { EYEWEAR, EYEWEAR_BY_ID } from './eyewear';
export { HATS, HATS_BY_ID } from './hats';
export { LIVING_ITEMS } from './living';
export { NECKWEAR, NECKWEAR_BY_ID } from './neck';
export { OUTFITS, OUTFITS_BY_ID } from './outfits';
export { PROPS, PROPS_BY_ID } from './props';

/** Full 100% free Style Store cosmetic catalog (149 items in several colours and 24 living ones, across 6 slots, all painted). */
export const COSMETICS: readonly CosmeticItemDef[] = [
  ...HATS,
  ...EYEWEAR,
  ...NECKWEAR,
  ...OUTFITS,
  ...CAPES,
  ...PROPS,
  ...LIVING_ITEMS,
];

const withLiving = (slot: CosmeticSlot, items: readonly CosmeticItemDef[]): readonly CosmeticItemDef[] => [...LIVING_ITEMS.filter((i) => i.slot === slot), ...items];

/** Cosmetics grouped by wardrobe slot. */
export const COSMETICS_BY_SLOT: Readonly<Record<CosmeticSlot, readonly CosmeticItemDef[]>> = {
  hat: withLiving('hat', HATS),
  eyewear: withLiving('eyewear', EYEWEAR),
  neck: withLiving('neck', NECKWEAR),
  outfit: withLiving('outfit', OUTFITS),
  cape: withLiving('cape', CAPES),
  prop: withLiving('prop', PROPS),
};

/** Fast O(1) lookup table from cosmetic ID to definition. */
export const COSMETICS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = {
  ...HATS_BY_ID,
  ...EYEWEAR_BY_ID,
  ...NECKWEAR_BY_ID,
  ...OUTFITS_BY_ID,
  ...CAPES_BY_ID,
  ...PROPS_BY_ID,
  ...Object.fromEntries(LIVING_ITEMS.map((i) => [i.id, i])),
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

export interface CosmeticSwatchOption {
  /** Persisted swatch value (`null` selects `defaultColors`). */
  value: string | null;
  /** Optional swatch ID that maps to the exact same colors as `defaultColors` (for active-state matching). */
  aliasSwatchId?: string;
  /** Stable testID suffix (`'default'` for the default pill, else swatch `id`). */
  key: string;
  name: string;
  colors: CosmeticColorSet;
  isDefault: boolean;
}

function sameColorSet(a: CosmeticColorSet, b: CosmeticColorSet): boolean {
  return (
    a.primary.trim().toLowerCase() === b.primary.trim().toLowerCase() &&
    a.secondary.trim().toLowerCase() === b.secondary.trim().toLowerCase() &&
    a.accent.trim().toLowerCase() === b.accent.trim().toLowerCase()
  );
}

/**
 * Returns deduplicated, visually distinct colorway options for any cosmetic item.
 *
 * When a cosmetic's first swatch repeats `defaultColors` (e.g. Sprout Leaf's `Garden Sage`),
 * it is merged into the single default colorway pill instead of rendering two identical swatches.
 */
export function getCosmeticSwatchOptions(
  item: CosmeticItemDef
): readonly CosmeticSwatchOption[] {
  const swatches = item.swatches ?? [];
  if (swatches.length === 0) return [];

  const matchingDefault = swatches.find((sw) => sameColorSet(sw.colors, item.defaultColors));
  const options: CosmeticSwatchOption[] = [
    {
      value: null,
      aliasSwatchId: matchingDefault?.id,
      key: 'default',
      name: matchingDefault?.name ?? 'Classic',
      colors: item.defaultColors,
      isDefault: true,
    },
  ];

  const seenColors: CosmeticColorSet[] = [item.defaultColors];
  for (const sw of swatches) {
    if (seenColors.some((existing) => sameColorSet(existing, sw.colors))) {
      continue;
    }
    seenColors.push(sw.colors);
    options.push({
      value: sw.id,
      key: sw.id,
      name: sw.name,
      colors: sw.colors,
      isDefault: false,
    });
  }

  return options;
}
