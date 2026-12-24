/**
 * Every style (cosmetics, eyes, emotes): its key, which ones are free from the start, and how it is described.
 * Who wins the rest is in `src/lab/looks.ts`.
 */
import type { IconName } from '@/components/Icon';
import { COSMETICS, COSMETICS_BY_ID } from './cosmetics';
import { EYE_STYLES, EYE_STYLES_BY_ID } from './emotions';
import { EMOTES, getEmoteById } from './emotes';
import type { CosmeticItemDef, CosmeticSlot, EmoteDef, EyeStyleDef, EyeStyleId } from './types';

export type WardrobeAssetKind = 'cosmetic' | 'eye' | 'emote';
export type WardrobeAssetKey = `cosmetic:${string}` | `eye:${EyeStyleId}` | `emote:${string}`;

export const cosmeticAssetKey = (cosmeticId: string): WardrobeAssetKey => `cosmetic:${cosmeticId}`;
export const eyeAssetKey = (eyeStyleId: EyeStyleId): WardrobeAssetKey => `eye:${eyeStyleId}`;
export const emoteAssetKey = (emoteId: string): WardrobeAssetKey => `emote:${emoteId}`;

export interface ParsedWardrobeAssetKey { kind: WardrobeAssetKind; id: string; }

export function parseWardrobeAssetKey(key: string): ParsedWardrobeAssetKey | null {
  const colon = key.indexOf(':');
  if (colon <= 0) return null;
  const kind = key.slice(0, colon), id = key.slice(colon + 1);
  if (!id) return null;
  if (kind === 'cosmetic' && COSMETICS_BY_ID[id]) return { kind: 'cosmetic', id };
  if (kind === 'eye' && EYE_STYLES_BY_ID[id as EyeStyleId]) return { kind: 'eye', id };
  if (kind === 'emote' && getEmoteById(id)) return { kind: 'emote', id };
  return null;
}

export function isValidWardrobeAssetKey(key: unknown): key is WardrobeAssetKey {
  return typeof key === 'string' && parseWardrobeAssetKey(key) !== null;
}

export const STARTER_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  'cosmetic:propeller_beanie', 'cosmetic:cool_shades', 'cosmetic:star_bandana',
  'cosmetic:explorer_vest', 'cosmetic:hero_cape', 'cosmetic:foam_finger',
  'cosmetic:goldfish_bowl', 'cosmetic:googly_goggles', 'cosmetic:banana_phone',
  'eye:happy_arcs', 'eye:spiral_swirl', 'emote:victory_boogie', 'emote:bouncy_vibe',
];

export const STARTER_WARDROBE_ASSET_SET: ReadonlySet<string> = new Set(STARTER_WARDROBE_ASSET_KEYS);

export const ALL_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  ...COSMETICS.map((c) => cosmeticAssetKey(c.id)),
  ...EYE_STYLES.map((e) => eyeAssetKey(e.id)),
  ...EMOTES.map((e) => emoteAssetKey(e.id)),
];

const SLOT_LABEL: Readonly<Record<CosmeticSlot, string>> = {
  hat: 'Hat', eyewear: 'Shades', neck: 'Neckwear', outfit: 'Outfit', cape: 'Cape', prop: 'Prop',
};
const SLOT_ICON: Readonly<Record<CosmeticSlot, IconName>> = {
  hat: 'delapouite/jester-hat', eyewear: 'lorc/spectacles', neck: 'lorc/gem-pendant',
  outfit: 'lorc/angel-outfit', cape: 'lorc/angel-wings', prop: 'lorc/crystal-wand',
};

export interface WardrobeAssetDisplay {
  key: WardrobeAssetKey; kind: WardrobeAssetKind; id: string; name: string; tagline: string;
  categoryLabel: string; icon: IconName;
  slot?: CosmeticSlot; cosmetic?: CosmeticItemDef; eyeStyle?: EyeStyleDef; emote?: EmoteDef;
}

export function describeWardrobeAsset(key: WardrobeAssetKey): WardrobeAssetDisplay | null {
  const parsed = parseWardrobeAssetKey(key);
  if (!parsed) return null;

  if (parsed.kind === 'cosmetic') {
    const item = COSMETICS_BY_ID[parsed.id];
    return item ? { key, kind: 'cosmetic', id: item.id, name: item.name, tagline: item.tagline, categoryLabel: SLOT_LABEL[item.slot], icon: SLOT_ICON[item.slot], slot: item.slot, cosmetic: item } : null;
  }
  if (parsed.kind === 'eye') {
    const eye = EYE_STYLES_BY_ID[parsed.id as EyeStyleId];
    return eye ? { key, kind: 'eye', id: eye.id, name: eye.name, tagline: eye.tagline, categoryLabel: 'Eye Style', icon: eye.icon, eyeStyle: eye } : null;
  }
  const emote = getEmoteById(parsed.id);
  return emote ? { key, kind: 'emote', id: emote.id, name: emote.name, tagline: emote.tagline, categoryLabel: 'Emote', icon: emote.icon, emote } : null;
}
