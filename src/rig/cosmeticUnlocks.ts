/**
 * How every style (cosmetics, eyes, emotes) is unlocked, and how it is described.
 */
import type { IconName } from '@/components/Icon';
import { COSMETICS, COSMETICS_BY_ID, LIVING_ITEMS } from './cosmetics';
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

/** Every style is yours from the start, follows you home from a climb (`src/lab/souvenirs.ts`), or is picked after a win. */
export type WardrobeUnlockSource = 'starter' | 'peak_souvenir' | 'win';

export const STARTER_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  'cosmetic:propeller_beanie', 'cosmetic:cool_shades', 'cosmetic:star_bandana',
  'cosmetic:explorer_vest', 'cosmetic:hero_cape', 'cosmetic:foam_finger',
  'cosmetic:goldfish_bowl', 'cosmetic:googly_goggles', 'cosmetic:banana_phone',
  'eye:happy_arcs', 'eye:spiral_swirl', 'emote:victory_boogie', 'emote:bouncy_vibe',
];

export const STARTER_WARDROBE_ASSET_SET: ReadonlySet<string> = new Set(STARTER_WARDROBE_ASSET_KEYS);

/** Living things you do not start with: each finished Summit Peak climb brings one home. */
export const PEAK_SOUVENIRS: readonly WardrobeAssetKey[] = LIVING_ITEMS.map((c) => cosmeticAssetKey(c.id)).filter((k) => !STARTER_WARDROBE_ASSET_SET.has(k));

export const ALL_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  ...COSMETICS.map((c) => cosmeticAssetKey(c.id)),
  ...EYE_STYLES.map((e) => eyeAssetKey(e.id)),
  ...EMOTES.map((e) => emoteAssetKey(e.id)),
];

const SOUVENIR_SET: ReadonlySet<WardrobeAssetKey> = new Set(PEAK_SOUVENIRS);

export function getWardrobeUnlockSource(key: WardrobeAssetKey): WardrobeUnlockSource {
  return STARTER_WARDROBE_ASSET_SET.has(key) ? 'starter' : SOUVENIR_SET.has(key) ? 'peak_souvenir' : 'win';
}

const SHORT_HINT: Readonly<Record<WardrobeUnlockSource, string>> = { starter: 'FREE', peak_souvenir: 'Floor 3+', win: 'Win a climb' };
const FULL_HINT: Readonly<Record<WardrobeUnlockSource, string>> = {
  starter: 'Yours from the start!',
  peak_souvenir: 'Climb to floor 3 or higher. Something will follow you home',
  win: 'Reach the top of Summit Peak and pick your prize',
};

export const formatWardrobeUnlockShortHint = (source: WardrobeUnlockSource): string => SHORT_HINT[source];
export const formatWardrobeUnlockHint = (source: WardrobeUnlockSource): string => FULL_HINT[source];

const SLOT_LABEL: Readonly<Record<CosmeticSlot, string>> = {
  hat: 'Hat', eyewear: 'Shades', neck: 'Neckwear', outfit: 'Outfit', cape: 'Cape', prop: 'Prop',
};
const SLOT_ICON: Readonly<Record<CosmeticSlot, IconName>> = {
  hat: 'delapouite/jester-hat', eyewear: 'lorc/spectacles', neck: 'lorc/gem-pendant',
  outfit: 'lorc/angel-outfit', cape: 'lorc/angel-wings', prop: 'lorc/crystal-wand',
};

export interface WardrobeAssetDisplay {
  key: WardrobeAssetKey; kind: WardrobeAssetKind; id: string; name: string; tagline: string;
  categoryLabel: string; icon: IconName; source: WardrobeUnlockSource; shortHint: string; fullHint: string;
  slot?: CosmeticSlot; cosmetic?: CosmeticItemDef; eyeStyle?: EyeStyleDef; emote?: EmoteDef;
}

export function describeWardrobeAsset(key: WardrobeAssetKey): WardrobeAssetDisplay | null {
  const parsed = parseWardrobeAssetKey(key);
  if (!parsed) return null;
  const source = getWardrobeUnlockSource(key);
  const base = { key, source, shortHint: formatWardrobeUnlockShortHint(source), fullHint: formatWardrobeUnlockHint(source) };

  if (parsed.kind === 'cosmetic') {
    const item = COSMETICS_BY_ID[parsed.id];
    return item ? { ...base, kind: 'cosmetic', id: item.id, name: item.name, tagline: item.tagline, categoryLabel: SLOT_LABEL[item.slot], icon: SLOT_ICON[item.slot], slot: item.slot, cosmetic: item } : null;
  }
  if (parsed.kind === 'eye') {
    const eye = EYE_STYLES_BY_ID[parsed.id as EyeStyleId];
    return eye ? { ...base, kind: 'eye', id: eye.id, name: eye.name, tagline: eye.tagline, categoryLabel: 'Eye Style', icon: eye.icon, eyeStyle: eye } : null;
  }
  const emote = getEmoteById(parsed.id);
  return emote ? { ...base, kind: 'emote', id: emote.id, name: emote.name, tagline: emote.tagline, categoryLabel: 'Emote', icon: emote.icon, emote } : null;
}
