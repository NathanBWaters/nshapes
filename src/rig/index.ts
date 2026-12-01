/**
 * Public API for NShapes' pure-code 2D vector skeletal rig system (Phase 2 Mochi Plush Rig).
 *
 * Exports core types, unified front-facing 100x100 mochi mannequin & parametric socket fitters,
 * 10 swappable doc Eye Styles, 23 gameplay emotions, Mashimaro expression renderer, nested bone
 * SkeletalRigRenderer, all 6 playable characters (Orange Tabby, Sly Fox, Panda, Emperor Penguin,
 * Corgi, Axolotl), all free cosmetics (hat, eyewear, neck, outfit, cape, prop), all 8 reusable
 * emotes, and the unified `WARDROBE_CATALOG`.
 */

import { CHARACTERS, CHARACTERS_BY_ID } from './characters';
import {
  COSMETICS,
  COSMETICS_BY_ID,
  COSMETICS_BY_SLOT,
  getCosmeticById,
  resolveCosmeticColors,
} from './cosmetics';
import { EYE_STYLES, EYE_STYLES_BY_ID } from './emotions';
import { EMOTES, EMOTES_BY_ID } from './emotes';
import {
  COSMETIC_SLOTS,
  type CosmeticColorSet,
  type CosmeticItemDef,
  type CosmeticSlot,
  type EyeStyleSelection,
  type WardrobeCatalog,
  type WardrobeLoadout,
} from './types';

export * from './types';
export * from './mannequin';
export * from './emotions';
export { RigFaceExpressions } from './expressions';
export type { RigFaceExpressionsProps } from './expressions';
export { FaceRig, FACE_BUF, FACE_BUF_LEN, makeNeutralFaceBuffer } from './FaceRig';
export type { FaceRigProps } from './FaceRig';
export { RigVfxLayer, VFX_CODE, makeEmptyVfxBuffer } from './RigVfxLayer';
export type { RigVfxLayerProps } from './RigVfxLayer';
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
  eyeStyles: EYE_STYLES,
  eyeStylesById: EYE_STYLES_BY_ID,
  emotes: EMOTES,
  emotesById: EMOTES_BY_ID,
};

/**
 * Resolves a persisted `WardrobeLoadout` (6 cosmetic slots + optional swatch IDs + `eyeStyle`)
 * directly into `{ equipped, colorOverrides, eyeStyle }` ready to spread onto `<SkeletalRigRenderer />`.
 */
export function resolveLoadoutToRigProps(loadout?: WardrobeLoadout | null): {
  equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
  colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;
  eyeStyle: EyeStyleSelection;
} {
  const equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>> = {};
  const colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>> = {};
  const eyeStyle: EyeStyleSelection = loadout?.eyeStyle ?? 'default';

  if (!loadout) {
    return { equipped, colorOverrides, eyeStyle };
  }

  for (const slot of COSMETIC_SLOTS) {
    const item = getCosmeticById(loadout[slot]);
    equipped[slot] = item;
    if (item) {
      const swatchId = loadout.swatches?.[slot];
      colorOverrides[slot] = swatchId ? resolveCosmeticColors(item, swatchId) : item.defaultColors;
    }
  }

  return { equipped, colorOverrides, eyeStyle };
}
