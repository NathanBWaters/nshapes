/**
 * Public API for NShapes' pure-code 2D vector skeletal rig system.
 *
 * Exports core types, 100x100 chibi mannequin & 9-slice parametric socket fitters,
 * 23-state gameplay emotion taxonomy, cartoon expression renderer, nested bone
 * SkeletalRigRenderer, all 6 playable characters, all 38 free cosmetics, all 8
 * reusable emotes, and the unified `WARDROBE_CATALOG`.
 */

import { CHARACTERS, CHARACTERS_BY_ID } from './characters';
import {
  COSMETICS,
  COSMETICS_BY_ID,
  COSMETICS_BY_SLOT,
  getCosmeticById,
  resolveCosmeticColors,
} from './cosmetics';
import { EMOTES, EMOTES_BY_ID } from './emotes';
import {
  COSMETIC_SLOTS,
  type CosmeticColorSet,
  type CosmeticItemDef,
  type CosmeticSlot,
  type WardrobeCatalog,
  type WardrobeLoadout,
} from './types';

export * from './types';
export * from './mannequin';
export * from './emotions';
export { RigFaceExpressions } from './expressions';
export type { RigFaceExpressionsProps } from './expressions';
export { SkeletalRigRenderer } from './SkeletalRigRenderer';

export * from './characters';
export * from './cosmetics';
export * from './emotes';

/** Complete unified free Style Store & Skeletal Rig catalog. */
export const WARDROBE_CATALOG: WardrobeCatalog = {
  characters: CHARACTERS,
  charactersById: CHARACTERS_BY_ID,
  cosmetics: COSMETICS,
  bySlot: COSMETICS_BY_SLOT,
  byId: COSMETICS_BY_ID,
  emotes: EMOTES,
  emotesById: EMOTES_BY_ID,
};

/**
 * Resolves a persisted `WardrobeLoadout` (slot cosmetic IDs + optional swatch IDs)
 * directly into `{ equipped, colorOverrides }` ready to pass to `<SkeletalRigRenderer />`.
 */
export function resolveLoadoutToRigProps(loadout?: WardrobeLoadout | null): {
  equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
  colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;
} {
  const equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>> = {};
  const colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>> = {};

  if (!loadout) {
    return { equipped, colorOverrides };
  }

  for (const slot of COSMETIC_SLOTS) {
    const item = getCosmeticById(loadout[slot]);
    equipped[slot] = item;
    if (item) {
      const swatchId = loadout.swatches?.[slot];
      colorOverrides[slot] = swatchId ? resolveCosmeticColors(item, swatchId) : item.defaultColors;
    }
  }

  return { equipped, colorOverrides };
}
