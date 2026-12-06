/**
 * Free Wardrobe Persistence & Loadout Helpers for NShapes.
 *
 * Every character, hat, eyewear, neckwear, outfit, cape, prop, colorway,
 * eye style, and emote is 100% unlocked and free to equip. Per-character
 * loadouts persist via MMKV (`storage`) so styled critters survive reloads
 * and appear across all modes, with automatic legacy migration for
 * `'badger'` -> `'panda'` and `'pelican'` -> `'axolotl'`.
 *
 * Guardrails:
 * - Zero PostHog / analytics calls on equip or browse (1-wide-event-per-fight rule).
 * - Pure deterministic helpers for unit tests + clean listener notifications.
 */
import type { CharacterName } from '@/types';
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { getCosmeticById, resolveCosmeticColors } from './cosmetics';
import {
  ALL_WARDROBE_ASSET_KEYS,
  STARTER_WARDROBE_ASSET_KEYS,
  cosmeticAssetKey,
  emoteAssetKey,
  eyeAssetKey,
  isValidWardrobeAssetKey,
  type WardrobeAssetKey,
} from './cosmeticUnlocks';
import { isValidEyeStyleId } from './emotions';
import { resolveRigCharacterId } from './mannequin';
import {
  COSMETIC_SLOTS,
  EYE_STYLE_IDS,
  RIG_CHARACTER_IDS,
  type CharacterWardrobeMap,
  type CosmeticColorSet,
  type CosmeticItemDef,
  type CosmeticSlot,
  type EmoteDef,
  type EyeStyleDef,
  type EyeStyleSelection,
  type RigCharacterId,
  type WardrobeLoadout,
} from './types';

export const WARDROBE_STORAGE_KEY = 'nshapes_wardrobe_v1';
const WARDROBE_STORAGE_VERSION = 3;

interface PersistedWardrobePayload {
  version: number;
  loadouts: Partial<Record<RigCharacterId, WardrobeLoadout>>;
  unlockedAssets?: WardrobeAssetKey[];
  unseenUnlockedAssets?: WardrobeAssetKey[];
}

export type WardrobeListener = (map: CharacterWardrobeMap) => void;
export type WardrobeUnlockListener = (unlocked: ReadonlySet<WardrobeAssetKey>) => void;
export type WardrobeUnseenListener = (unseen: ReadonlySet<WardrobeAssetKey>) => void;

const listeners = new Set<WardrobeListener>();
const unlockListeners = new Set<WardrobeUnlockListener>();
const unseenListeners = new Set<WardrobeUnseenListener>();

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

export function createDefaultWardrobeMap(): CharacterWardrobeMap {
  const map = {} as CharacterWardrobeMap;
  for (const id of RIG_CHARACTER_IDS) {
    map[id] = createEmptyLoadout();
  }
  return map;
}

function cleanId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 64 ? trimmed : null;
}

export function cleanEyeStyle(raw: unknown): EyeStyleSelection {
  if (typeof raw !== 'string') return 'default';
  const trimmed = raw.trim();
  if (trimmed === 'default' || trimmed.length === 0) return 'default';
  return isValidEyeStyleId(trimmed) ? trimmed : 'default';
}

export function normalizeLoadout(raw: unknown): WardrobeLoadout {
  const base = createEmptyLoadout();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  for (const slot of COSMETIC_SLOTS) {
    base[slot] = cleanId(obj[slot]);
  }
  base.eyeStyle = cleanEyeStyle(obj.eyeStyle);
  const rawSwatches = obj.swatches;
  if (rawSwatches && typeof rawSwatches === 'object' && !Array.isArray(rawSwatches)) {
    const cleanSwatches: Partial<Record<CosmeticSlot, string>> = {};
    for (const slot of COSMETIC_SLOTS) {
      const swatch = cleanId((rawSwatches as Record<string, unknown>)[slot]);
      if (swatch && base[slot]) {
        cleanSwatches[slot] = swatch;
      }
    }
    base.swatches = cleanSwatches;
  }
  base.favoriteEmoteId = cleanId(obj.favoriteEmoteId);
  return base;
}

function isLoadoutEmpty(loadout: WardrobeLoadout): boolean {
  return (
    countEquippedCosmetics(loadout) === 0 &&
    cleanEyeStyle(loadout.eyeStyle) === 'default' &&
    !loadout.favoriteEmoteId
  );
}

function cloneMap(map: CharacterWardrobeMap): CharacterWardrobeMap {
  const next = createDefaultWardrobeMap();
  for (const id of RIG_CHARACTER_IDS) {
    const src = map[id] ?? createEmptyLoadout();
    next[id] = {
      hat: src.hat ?? null,
      eyewear: src.eyewear ?? null,
      neck: src.neck ?? null,
      outfit: src.outfit ?? null,
      cape: src.cape ?? null,
      prop: src.prop ?? null,
      eyeStyle: cleanEyeStyle(src.eyeStyle),
      swatches: { ...(src.swatches ?? {}) },
      favoriteEmoteId: src.favoriteEmoteId ?? null,
    };
  }
  return next;
}

function readRawStorage(): string | undefined {
  try {
    const val = storage.getString(WARDROBE_STORAGE_KEY);
    if (typeof val === 'string') return val;
  } catch {
    // Fallback below if storage throws in unusual environments
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(WARDROBE_STORAGE_KEY) ?? undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function writeRawStorage(serialized: string): void {
  try {
    storage.set(WARDROBE_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(WARDROBE_STORAGE_KEY, serialized);
    } catch {
      // Ignore web storage restrictions
    }
  }
}

function clearRawStorage(): void {
  safeStorageRemove(storage, WARDROBE_STORAGE_KEY);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(WARDROBE_STORAGE_KEY);
    } catch {
      // Ignore web storage restrictions
    }
  }
}

function notifyListeners(map: CharacterWardrobeMap): void {
  const snapshot = cloneMap(map);
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      // Never break sibling subscribers
    }
  });
}

function notifyUnlockListeners(unlocked: ReadonlySet<WardrobeAssetKey>): void {
  const snapshot = new Set<WardrobeAssetKey>(unlocked);
  unlockListeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      // Never break sibling subscribers
    }
  });
}

function notifyUnseenListeners(unseen: ReadonlySet<WardrobeAssetKey>): void {
  const snapshot = new Set<WardrobeAssetKey>(unseen);
  unseenListeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      // Never break sibling subscribers
    }
  });
}

/** Collects any wardrobe assets already equipped on any character so legacy players keep everything they wore. */
function collectEquippedAssetKeys(map: CharacterWardrobeMap): WardrobeAssetKey[] {
  const out: WardrobeAssetKey[] = [];
  for (const id of RIG_CHARACTER_IDS) {
    const lo = map[id];
    if (!lo) continue;
    for (const slot of COSMETIC_SLOTS) {
      const itemId = lo[slot];
      if (itemId) {
        const k = cosmeticAssetKey(itemId);
        if (isValidWardrobeAssetKey(k)) out.push(k);
      }
    }
    if (lo.eyeStyle && lo.eyeStyle !== 'default') {
      const k = eyeAssetKey(lo.eyeStyle);
      if (isValidWardrobeAssetKey(k)) out.push(k);
    }
    if (lo.favoriteEmoteId) {
      const k = emoteAssetKey(lo.favoriteEmoteId);
      if (isValidWardrobeAssetKey(k)) out.push(k);
    }
  }
  return out;
}

function normalizeUnlockedAssetSet(
  rawList: unknown,
  map?: CharacterWardrobeMap
): Set<WardrobeAssetKey> {
  const set = new Set<WardrobeAssetKey>(STARTER_WARDROBE_ASSET_KEYS);
  if (Array.isArray(rawList)) {
    for (const entry of rawList) {
      if (isValidWardrobeAssetKey(entry)) {
        set.add(entry);
      }
    }
  }
  if (map) {
    for (const key of collectEquippedAssetKeys(map)) {
      set.add(key);
    }
  }
  return set;
}

const STARTER_KEY_SET = new Set<string>(STARTER_WARDROBE_ASSET_KEYS);

function normalizeUnseenAssetSet(
  rawList: unknown,
  unlockedSet: ReadonlySet<WardrobeAssetKey>
): Set<WardrobeAssetKey> {
  const set = new Set<WardrobeAssetKey>();
  if (Array.isArray(rawList)) {
    for (const entry of rawList) {
      if (
        isValidWardrobeAssetKey(entry) &&
        unlockedSet.has(entry) &&
        !STARTER_KEY_SET.has(entry)
      ) {
        set.add(entry);
      }
    }
  }
  return set;
}

function readPersistedPayloadMeta(): {
  unlockedRaw: unknown;
  unseenRaw: unknown;
} {
  const raw = readRawStorage();
  if (!raw) return { unlockedRaw: undefined, unseenRaw: undefined };
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedWardrobePayload>;
    return {
      unlockedRaw: parsed?.unlockedAssets,
      unseenRaw: parsed?.unseenUnlockedAssets,
    };
  } catch {
    return { unlockedRaw: undefined, unseenRaw: undefined };
  }
}

function readPersistedUnlockedRaw(): unknown {
  return readPersistedPayloadMeta().unlockedRaw;
}

export function loadUnlockedWardrobeAssets(): Set<WardrobeAssetKey> {
  const map = loadWardrobeMap();
  return normalizeUnlockedAssetSet(readPersistedUnlockedRaw(), map);
}

export function loadUnseenWardrobeAssets(): Set<WardrobeAssetKey> {
  const map = loadWardrobeMap();
  const meta = readPersistedPayloadMeta();
  const unlocked = normalizeUnlockedAssetSet(meta.unlockedRaw, map);
  return normalizeUnseenAssetSet(meta.unseenRaw, unlocked);
}

export function saveWardrobeState(
  map: CharacterWardrobeMap,
  unlocked?: ReadonlySet<WardrobeAssetKey> | readonly WardrobeAssetKey[],
  unseen?: ReadonlySet<WardrobeAssetKey> | readonly WardrobeAssetKey[]
): void {
  const clean = cloneMap(map);
  const meta = readPersistedPayloadMeta();
  const resolvedSet =
    unlocked !== undefined
      ? normalizeUnlockedAssetSet(Array.isArray(unlocked) ? unlocked : [...unlocked], clean)
      : normalizeUnlockedAssetSet(meta.unlockedRaw, clean);
  const resolvedUnseen =
    unseen !== undefined
      ? normalizeUnseenAssetSet(Array.isArray(unseen) ? unseen : [...unseen], resolvedSet)
      : normalizeUnseenAssetSet(meta.unseenRaw, resolvedSet);
  const payload: PersistedWardrobePayload = {
    version: WARDROBE_STORAGE_VERSION,
    loadouts: clean,
    unlockedAssets: [...resolvedSet],
    unseenUnlockedAssets: [...resolvedUnseen],
  };
  writeRawStorage(JSON.stringify(payload));
  notifyListeners(clean);
  notifyUnlockListeners(resolvedSet);
  notifyUnseenListeners(resolvedUnseen);
}

export function loadWardrobeMap(): CharacterWardrobeMap {
  const fallback = createDefaultWardrobeMap();
  const raw = readRawStorage();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedWardrobePayload> & Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    const source =
      parsed.loadouts && typeof parsed.loadouts === 'object'
        ? (parsed.loadouts as Record<string, unknown>)
        : parsed;

    // Pass 1: Read canonical Phase 2 character IDs directly
    for (const id of RIG_CHARACTER_IDS) {
      if (source[id] && typeof source[id] === 'object' && !Array.isArray(source[id])) {
        fallback[id] = normalizeLoadout(source[id]);
      }
    }

    // Pass 2: Automatically migrate legacy keys ('badger' -> 'panda', 'pelican' -> 'axolotl', etc.)
    // Canonical non-empty loadouts always take priority if both exist.
    for (const [rawKey, rawVal] of Object.entries(source)) {
      if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
      if ((RIG_CHARACTER_IDS as readonly string[]).includes(rawKey)) continue;
      const migratedId = resolveRigCharacterId(rawKey);
      if (!migratedId) continue;
      const candidate = normalizeLoadout(rawVal);
      if (isLoadoutEmpty(fallback[migratedId]) && !isLoadoutEmpty(candidate)) {
        fallback[migratedId] = candidate;
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function saveWardrobeMap(map: CharacterWardrobeMap): void {
  const clean = cloneMap(map);
  const meta = readPersistedPayloadMeta();
  const unlockedSet = normalizeUnlockedAssetSet(meta.unlockedRaw, clean);
  const unseenSet = normalizeUnseenAssetSet(meta.unseenRaw, unlockedSet);
  const payload: PersistedWardrobePayload = {
    version: WARDROBE_STORAGE_VERSION,
    loadouts: clean,
    unlockedAssets: [...unlockedSet],
    unseenUnlockedAssets: [...unseenSet],
  };
  writeRawStorage(JSON.stringify(payload));
  notifyListeners(clean);
}

/* -------------------------------------------------------------------------- */
/* Pure Loadout Mutations                                                     */
/* -------------------------------------------------------------------------- */

export function equipCosmeticInMap(
  map: CharacterWardrobeMap,
  characterId: RigCharacterId,
  slot: CosmeticSlot,
  cosmeticId: string | null,
  swatchId?: string | null
): CharacterWardrobeMap {
  const next = cloneMap(map);
  const current = next[characterId] ?? createEmptyLoadout();
  const cleaned = cleanId(cosmeticId);
  const prevItem = current[slot] ?? null;
  current[slot] = cleaned;

  const swatches = { ...(current.swatches ?? {}) };
  if (!cleaned) {
    delete swatches[slot];
  } else if (swatchId !== undefined) {
    const cleanedSwatch = cleanId(swatchId);
    if (cleanedSwatch) swatches[slot] = cleanedSwatch;
    else delete swatches[slot];
  } else if (prevItem !== cleaned) {
    delete swatches[slot];
  }
  current.swatches = swatches;
  next[characterId] = current;
  return next;
}

export function setCosmeticSwatchInMap(
  map: CharacterWardrobeMap,
  characterId: RigCharacterId,
  slot: CosmeticSlot,
  swatchId: string | null
): CharacterWardrobeMap {
  const next = cloneMap(map);
  const current = next[characterId] ?? createEmptyLoadout();
  const swatches = { ...(current.swatches ?? {}) };
  const cleaned = cleanId(swatchId);
  if (cleaned && current[slot]) {
    swatches[slot] = cleaned;
  } else {
    delete swatches[slot];
  }
  current.swatches = swatches;
  next[characterId] = current;
  return next;
}

export function setEyeStyleInMap(
  map: CharacterWardrobeMap,
  characterId: RigCharacterId,
  eyeStyle: EyeStyleSelection | null
): CharacterWardrobeMap {
  const next = cloneMap(map);
  const current = next[characterId] ?? createEmptyLoadout();
  current.eyeStyle = cleanEyeStyle(eyeStyle);
  next[characterId] = current;
  return next;
}

export function setFavoriteEmoteInMap(
  map: CharacterWardrobeMap,
  characterId: RigCharacterId,
  emoteId: string | null
): CharacterWardrobeMap {
  const next = cloneMap(map);
  const current = next[characterId] ?? createEmptyLoadout();
  current.favoriteEmoteId = cleanId(emoteId);
  next[characterId] = current;
  return next;
}

export function resetCharacterLoadoutInMap(
  map: CharacterWardrobeMap,
  characterId: RigCharacterId
): CharacterWardrobeMap {
  const next = cloneMap(map);
  next[characterId] = createEmptyLoadout();
  return next;
}

export function countEquippedCosmetics(loadout?: WardrobeLoadout | null): number {
  if (!loadout) return 0;
  let count = 0;
  for (const slot of COSMETIC_SLOTS) {
    if (loadout[slot]) count += 1;
  }
  return count;
}

export function hasCustomWardrobeStyle(loadout?: WardrobeLoadout | null): boolean {
  if (!loadout) return false;
  return countEquippedCosmetics(loadout) > 0 || cleanEyeStyle(loadout.eyeStyle) !== 'default';
}

export function areLoadoutsEqual(
  a?: WardrobeLoadout | null,
  b?: WardrobeLoadout | null
): boolean {
  const na = normalizeLoadout(a);
  const nb = normalizeLoadout(b);
  for (const slot of COSMETIC_SLOTS) {
    if ((na[slot] ?? null) !== (nb[slot] ?? null)) return false;
    if ((na.swatches?.[slot] ?? null) !== (nb.swatches?.[slot] ?? null)) return false;
  }
  if (cleanEyeStyle(na.eyeStyle) !== cleanEyeStyle(nb.eyeStyle)) return false;
  return (na.favoriteEmoteId ?? null) === (nb.favoriteEmoteId ?? null);
}

/**
 * Generates a playful, non-empty "Surprise Me!" random loadout from the free catalog,
 * including hats, eyewear, neckwear, outfits, capes, props, color swatches, and eye styles.
 * Deterministic when passed a seeded `rng` function.
 */
export function randomizeLoadoutForCharacter(
  catalog: {
    bySlot: Readonly<Record<CosmeticSlot, readonly CosmeticItemDef[]>>;
    emotes?: readonly EmoteDef[];
    eyeStyles?: readonly EyeStyleDef[];
  },
  rng: () => number = Math.random
): WardrobeLoadout {
  const pick = <T,>(arr: readonly T[]): T | null => {
    if (!arr || arr.length === 0) return null;
    const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * arr.length);
    return arr[idx] ?? null;
  };

  const loadout = createEmptyLoadout();
  const swatches: Partial<Record<CosmeticSlot, string>> = {};

  const slotChance: Record<CosmeticSlot, number> = {
    hat: 1.0,
    eyewear: 0.72,
    neck: 0.85,
    outfit: 0.82,
    cape: 0.55,
    prop: 0.65,
  };

  for (const slot of COSMETIC_SLOTS) {
    const items = catalog.bySlot[slot] ?? [];
    if (items.length === 0) continue;
    if (rng() <= slotChance[slot]) {
      const chosen = pick(items);
      if (chosen) {
        loadout[slot] = chosen.id;
        if (chosen.swatches && chosen.swatches.length > 0 && rng() < 0.55) {
          const swatch = pick(chosen.swatches);
          if (swatch) swatches[slot] = swatch.id;
        }
      }
    }
  }

  // Guarantee at least 2 cosmetics if the catalog has enough slots populated
  if (countEquippedCosmetics(loadout) < 2) {
    for (const slot of COSMETIC_SLOTS) {
      if (loadout[slot]) continue;
      const chosen = pick(catalog.bySlot[slot] ?? []);
      if (chosen) {
        loadout[slot] = chosen.id;
        if (countEquippedCosmetics(loadout) >= 2) break;
      }
    }
  }

  // Playfully swap eye style ~45% of the time; otherwise keep signature species eyes.
  // When an explicit `catalog.eyeStyles` allowlist is provided (even `[]`), never leak locked eyes.
  if (rng() < 0.45) {
    const eyePool =
      catalog.eyeStyles !== undefined
        ? catalog.eyeStyles.map((e) => e.id)
        : EYE_STYLE_IDS;
    loadout.eyeStyle = eyePool.length > 0 ? (pick(eyePool) ?? 'default') : 'default';
  } else {
    loadout.eyeStyle = 'default';
  }

  loadout.swatches = swatches;
  if (catalog.emotes && catalog.emotes.length > 0) {
    loadout.favoriteEmoteId = pick(catalog.emotes)?.id ?? null;
  }
  return loadout;
}

/* -------------------------------------------------------------------------- */
/* Lightweight Co-Op Wire Serialization                                       */
/* -------------------------------------------------------------------------- */

export type CoopWardrobeWirePayload = Partial<Record<CosmeticSlot, string>> & {
  eyeStyle?: EyeStyleSelection;
};

export function serializeLoadoutForCoop(
  loadout?: WardrobeLoadout | null
): CoopWardrobeWirePayload {
  const out: CoopWardrobeWirePayload = {};
  if (!loadout) return out;
  for (const slot of COSMETIC_SLOTS) {
    const id = cleanId(loadout[slot]);
    if (id) out[slot] = id;
  }
  const eyeStyle = cleanEyeStyle(loadout.eyeStyle);
  if (eyeStyle !== 'default') {
    out.eyeStyle = eyeStyle;
  }
  return out;
}

export function parseCoopLoadout(raw: unknown): WardrobeLoadout | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const normalized = normalizeLoadout(raw);
  return hasCustomWardrobeStyle(normalized) ? normalized : null;
}

/**
 * Resolves a persisted `WardrobeLoadout` (IDs + optional swatch IDs + eyeStyle) into
 * `SkeletalRigRenderer`-ready `equipped` defs, `colorOverrides`, and `eyeStyle`.
 */
export function resolveLoadoutForRenderer(loadout?: WardrobeLoadout | null): {
  equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
  colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;
  eyeStyle: EyeStyleSelection;
} {
  const equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>> = {};
  const colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>> = {};
  const eyeStyle = cleanEyeStyle(loadout?.eyeStyle);
  if (!loadout) {
    return { equipped, colorOverrides, eyeStyle };
  }
  for (const slot of COSMETIC_SLOTS) {
    const item = getCosmeticById(loadout[slot]);
    if (item && item.slot === slot) {
      equipped[slot] = item;
      const swatchId = loadout.swatches?.[slot];
      if (swatchId) {
        colorOverrides[slot] = resolveCosmeticColors(item, swatchId);
      }
    } else {
      equipped[slot] = null;
    }
  }
  return { equipped, colorOverrides, eyeStyle };
}

/* -------------------------------------------------------------------------- */
/* Imperative Storage Facade                                                  */
/* -------------------------------------------------------------------------- */

function toRigId(character: CharacterName | RigCharacterId | string): RigCharacterId | null {
  return resolveRigCharacterId(character);
}

export const WardrobeStorage = {
  getAll: (): CharacterWardrobeMap => loadWardrobeMap(),

  get: (character: CharacterName | RigCharacterId | string): WardrobeLoadout => {
    const id = toRigId(character);
    if (!id) return createEmptyLoadout();
    return loadWardrobeMap()[id] ?? createEmptyLoadout();
  },

  equip: (
    character: CharacterName | RigCharacterId | string,
    slot: CosmeticSlot,
    cosmeticId: string | null,
    swatchId?: string | null
  ): CharacterWardrobeMap => {
    const id = toRigId(character);
    const current = loadWardrobeMap();
    if (!id) return current;
    const next = equipCosmeticInMap(current, id, slot, cosmeticId, swatchId);
    saveWardrobeMap(next);
    if (cosmeticId) {
      WardrobeStorage.markAssetSeen(cosmeticAssetKey(cosmeticId));
    }
    return next;
  },

  unequip: (
    character: CharacterName | RigCharacterId | string,
    slot: CosmeticSlot
  ): CharacterWardrobeMap => WardrobeStorage.equip(character, slot, null),

  setSwatch: (
    character: CharacterName | RigCharacterId | string,
    slot: CosmeticSlot,
    swatchId: string | null
  ): CharacterWardrobeMap => {
    const id = toRigId(character);
    const current = loadWardrobeMap();
    if (!id) return current;
    const next = setCosmeticSwatchInMap(current, id, slot, swatchId);
    saveWardrobeMap(next);
    return next;
  },

  setEyeStyle: (
    character: CharacterName | RigCharacterId | string,
    eyeStyle: EyeStyleSelection | null
  ): CharacterWardrobeMap => {
    const id = toRigId(character);
    const current = loadWardrobeMap();
    if (!id) return current;
    const next = setEyeStyleInMap(current, id, eyeStyle);
    saveWardrobeMap(next);
    if (eyeStyle && eyeStyle !== 'default') {
      WardrobeStorage.markAssetSeen(eyeAssetKey(eyeStyle));
    }
    return next;
  },

  setFavoriteEmote: (
    character: CharacterName | RigCharacterId | string,
    emoteId: string | null
  ): CharacterWardrobeMap => {
    const id = toRigId(character);
    const current = loadWardrobeMap();
    if (!id) return current;
    const next = setFavoriteEmoteInMap(current, id, emoteId);
    saveWardrobeMap(next);
    if (emoteId) {
      WardrobeStorage.markAssetSeen(emoteAssetKey(emoteId));
    }
    return next;
  },

  setLoadout: (
    character: CharacterName | RigCharacterId | string,
    loadout: WardrobeLoadout
  ): CharacterWardrobeMap => {
    const id = toRigId(character);
    const current = loadWardrobeMap();
    if (!id) return current;
    const next = cloneMap(current);
    next[id] = normalizeLoadout(loadout);
    saveWardrobeMap(next);
    return next;
  },

  resetCharacter: (
    character: CharacterName | RigCharacterId | string
  ): CharacterWardrobeMap => {
    const id = toRigId(character);
    const current = loadWardrobeMap();
    if (!id) return current;
    const next = resetCharacterLoadoutInMap(current, id);
    saveWardrobeMap(next);
    return next;
  },

  resetAll: (): CharacterWardrobeMap => {
    clearRawStorage();
    const empty = createDefaultWardrobeMap();
    notifyListeners(empty);
    notifyUnlockListeners(new Set<WardrobeAssetKey>(STARTER_WARDROBE_ASSET_KEYS));
    notifyUnseenListeners(new Set<WardrobeAssetKey>());
    return empty;
  },

  getUnlockedAssets: (): Set<WardrobeAssetKey> => loadUnlockedWardrobeAssets(),

  getUnseenAssets: (): Set<WardrobeAssetKey> => loadUnseenWardrobeAssets(),

  isAssetNew: (key: WardrobeAssetKey): boolean => loadUnseenWardrobeAssets().has(key),

  markAssetSeen: (key: WardrobeAssetKey): void => {
    WardrobeStorage.markAssetsSeen([key]);
  },

  markAssetsSeen: (keys: readonly WardrobeAssetKey[]): void => {
    if (!keys || keys.length === 0) return;
    const currentMap = loadWardrobeMap();
    const meta = readPersistedPayloadMeta();
    const unlockedSet = normalizeUnlockedAssetSet(meta.unlockedRaw, currentMap);
    const unseenSet = normalizeUnseenAssetSet(meta.unseenRaw, unlockedSet);
    let changed = false;
    for (const key of keys) {
      if (unseenSet.delete(key)) {
        changed = true;
      }
    }
    if (!changed) return;
    const payload: PersistedWardrobePayload = {
      version: WARDROBE_STORAGE_VERSION,
      loadouts: cloneMap(currentMap),
      unlockedAssets: [...unlockedSet],
      unseenUnlockedAssets: [...unseenSet],
    };
    writeRawStorage(JSON.stringify(payload));
    notifyUnseenListeners(unseenSet);
  },

  isAssetUnlocked: (key: WardrobeAssetKey): boolean => loadUnlockedWardrobeAssets().has(key),

  isCosmeticUnlocked: (cosmeticId: string): boolean =>
    loadUnlockedWardrobeAssets().has(cosmeticAssetKey(cosmeticId)),

  isEyeStyleUnlocked: (eyeStyleId: EyeStyleSelection): boolean =>
    eyeStyleId === 'default' || loadUnlockedWardrobeAssets().has(eyeAssetKey(eyeStyleId)),

  isEmoteUnlocked: (emoteId: string): boolean =>
    loadUnlockedWardrobeAssets().has(emoteAssetKey(emoteId)),

  /**
   * Persist newly unlocked wardrobe assets idempotently.
   * Returns ONLY the asset keys that were not previously unlocked so callers
   * know whether to present the live-equip unlock celebration screen.
   * Pass `{ silent: true }` for quiet startup backfills so newly reconciled
   * assets do not flood `unseenUnlockedAssets` (`NEW` badges).
   */
  unlockAssets: (
    keys: readonly WardrobeAssetKey[],
    options?: { silent?: boolean }
  ): WardrobeAssetKey[] => {
    if (!keys || keys.length === 0) return [];
    const currentMap = loadWardrobeMap();
    const meta = readPersistedPayloadMeta();
    const currentSet = normalizeUnlockedAssetSet(meta.unlockedRaw, currentMap);
    const unseenSet = normalizeUnseenAssetSet(meta.unseenRaw, currentSet);
    const newlyUnlocked: WardrobeAssetKey[] = [];
    let unseenChanged = false;
    for (const rawKey of keys) {
      if (!isValidWardrobeAssetKey(rawKey)) continue;
      if (!currentSet.has(rawKey)) {
        currentSet.add(rawKey);
        if (!STARTER_KEY_SET.has(rawKey) && !options?.silent) {
          unseenSet.add(rawKey);
          unseenChanged = true;
        }
        newlyUnlocked.push(rawKey);
      }
    }
    if (newlyUnlocked.length === 0) return [];
    const payload: PersistedWardrobePayload = {
      version: WARDROBE_STORAGE_VERSION,
      loadouts: cloneMap(currentMap),
      unlockedAssets: [...currentSet],
      unseenUnlockedAssets: [...unseenSet],
    };
    writeRawStorage(JSON.stringify(payload));
    notifyUnlockListeners(currentSet);
    if (unseenChanged) {
      notifyUnseenListeners(unseenSet);
    }
    return newlyUnlocked;
  },

  /** Dev/studio convenience: unlock every wardrobe asset in the catalog. */
  unlockAllAssets: (): WardrobeAssetKey[] => WardrobeStorage.unlockAssets(ALL_WARDROBE_ASSET_KEYS),

  subscribe: (listener: WardrobeListener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  subscribeUnlocks: (listener: WardrobeUnlockListener): (() => void) => {
    unlockListeners.add(listener);
    return () => {
      unlockListeners.delete(listener);
    };
  },

  subscribeUnseen: (listener: WardrobeUnseenListener): (() => void) => {
    unseenListeners.add(listener);
    return () => {
      unseenListeners.delete(listener);
    };
  },
};
