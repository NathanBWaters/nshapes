/**
 * Free Wardrobe Persistence & Loadout Helpers for TrioEvo.
 * Zero PostHog calls on equip/browse; automatic legacy migration ('badger'->'panda', 'pelican'->'axolotl').
 */
import type { CharacterName } from '@/types';
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { getCosmeticById, resolveCosmeticColors } from './cosmetics';
import {
  ALL_WARDROBE_ASSET_KEYS, STARTER_WARDROBE_ASSET_KEYS,
  cosmeticAssetKey, emoteAssetKey, eyeAssetKey, isValidWardrobeAssetKey,
  type WardrobeAssetKey,
} from './cosmeticUnlocks';
import { cleanEyeStyle, cleanLoadoutId as cleanId, createEmptyLoadout, normalizeLoadout } from './loadout';
import { resolveRigCharacterId } from './mannequin';
import {
  COSMETIC_SLOTS, EYE_STYLE_IDS, RIG_CHARACTER_IDS,
  type CharacterWardrobeMap, type CosmeticColorSet, type CosmeticItemDef, type CosmeticSlot,
  type EmoteDef, type EyeStyleDef, type EyeStyleSelection, type RigCharacterId, type WardrobeLoadout,
} from './types';

export const WARDROBE_STORAGE_KEY = 'trioevo_wardrobe_v1';
const WARDROBE_STORAGE_VERSION = 3;
const STARTER_KEY_SET = new Set<string>(STARTER_WARDROBE_ASSET_KEYS);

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

export { createEmptyLoadout, cleanEyeStyle, normalizeLoadout };

export function createDefaultWardrobeMap(): CharacterWardrobeMap {
  const map = {} as CharacterWardrobeMap;
  for (const id of RIG_CHARACTER_IDS) map[id] = createEmptyLoadout();
  return map;
}

const isLoadoutEmpty = (lo: WardrobeLoadout): boolean =>
  countEquippedCosmetics(lo) === 0 && cleanEyeStyle(lo.eyeStyle) === 'default' && !lo.favoriteEmoteId && !lo.coat && !lo.iris;

function cloneMap(map: CharacterWardrobeMap): CharacterWardrobeMap {
  const next = createDefaultWardrobeMap();
  for (const id of RIG_CHARACTER_IDS) {
    const src = map[id] ?? createEmptyLoadout();
    next[id] = {
      hat: src.hat ?? null, eyewear: src.eyewear ?? null, neck: src.neck ?? null,
      outfit: src.outfit ?? null, cape: src.cape ?? null, prop: src.prop ?? null,
      eyeStyle: cleanEyeStyle(src.eyeStyle),
      swatches: { ...(src.swatches ?? {}) },
      favoriteEmoteId: src.favoriteEmoteId ?? null,
      ...(src.coat ? { coat: src.coat } : null), ...(src.iris ? { iris: src.iris } : null),
    };
  }
  return next;
}

interface CachedWardrobeSnapshot {
  raw: string | undefined;
  loadouts: CharacterWardrobeMap;
  unlocked: Set<WardrobeAssetKey>;
  unseen: Set<WardrobeAssetKey>;
}

let cachedSnapshot: CachedWardrobeSnapshot | null = null;

function readRawStorage(): string | undefined {
  try {
    const val = storage.getString(WARDROBE_STORAGE_KEY);
    if (typeof val === 'string') return val;
  } catch { /* fallback to localStorage */ }
  if (typeof window !== 'undefined' && window.localStorage) {
    try { return window.localStorage.getItem(WARDROBE_STORAGE_KEY) ?? undefined; } catch { return undefined; }
  }
  return undefined;
}

function writeRawStorage(serialized: string): void {
  try {
    storage.set(WARDROBE_STORAGE_KEY, serialized);
    return;
  } catch { /* fall back to localStorage only when primary storage fails */ }
  if (typeof window !== 'undefined' && window.localStorage) {
    try { window.localStorage.setItem(WARDROBE_STORAGE_KEY, serialized); } catch { /* ignore web storage */ }
  }
}

function clearRawStorage(): void {
  cachedSnapshot = null;
  safeStorageRemove(storage, WARDROBE_STORAGE_KEY);
  if (typeof window !== 'undefined' && window.localStorage) {
    try { window.localStorage.removeItem(WARDROBE_STORAGE_KEY); } catch { /* ignore web storage */ }
  }
}

function notifyAll<T>(set: Set<(val: T) => void>, snapshot: T): void {
  set.forEach((fn) => { try { fn(snapshot); } catch { /* isolate subscribers */ } });
}

function subscribeSet<T>(set: Set<(val: T) => void>, listener: (val: T) => void): () => void {
  set.add(listener);
  return () => { set.delete(listener); };
}

function collectEquippedAssetKeys(map: CharacterWardrobeMap): WardrobeAssetKey[] {
  const out: WardrobeAssetKey[] = [];
  const pushValid = (k: WardrobeAssetKey) => { if (isValidWardrobeAssetKey(k)) out.push(k); };
  for (const id of RIG_CHARACTER_IDS) {
    const lo = map[id];
    if (!lo) continue;
    for (const slot of COSMETIC_SLOTS) if (lo[slot]) pushValid(cosmeticAssetKey(lo[slot]!));
    if (lo.eyeStyle && lo.eyeStyle !== 'default') pushValid(eyeAssetKey(lo.eyeStyle));
    if (lo.favoriteEmoteId) pushValid(emoteAssetKey(lo.favoriteEmoteId));
  }
  return out;
}

const normalizeLegacyAssetKey = (entry: unknown): unknown =>
  entry === 'cosmetic:scepter_of_nshapes' ? 'cosmetic:scepter_of_trioevo' : entry;

function normalizeUnlockedAssetSet(rawList: unknown, map?: CharacterWardrobeMap): Set<WardrobeAssetKey> {
  const set = new Set<WardrobeAssetKey>(STARTER_WARDROBE_ASSET_KEYS);
  if (Array.isArray(rawList)) {
    for (const rawEntry of rawList) {
      const entry = normalizeLegacyAssetKey(rawEntry);
      if (isValidWardrobeAssetKey(entry)) set.add(entry);
    }
  }
  if (map) for (const key of collectEquippedAssetKeys(map)) set.add(key);
  return set;
}

function normalizeUnseenAssetSet(rawList: unknown, unlockedSet: ReadonlySet<WardrobeAssetKey>): Set<WardrobeAssetKey> {
  const set = new Set<WardrobeAssetKey>();
  if (Array.isArray(rawList)) {
    for (const rawEntry of rawList) {
      const entry = normalizeLegacyAssetKey(rawEntry);
      if (isValidWardrobeAssetKey(entry) && unlockedSet.has(entry) && !STARTER_KEY_SET.has(entry)) set.add(entry);
    }
  }
  return set;
}

function parseSnapshotFromRaw(raw: string | undefined): CachedWardrobeSnapshot {
  const loadouts = createDefaultWardrobeMap();
  if (!raw) {
    return {
      raw,
      loadouts,
      unlocked: normalizeUnlockedAssetSet(undefined, loadouts),
      unseen: new Set<WardrobeAssetKey>(),
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedWardrobePayload> & Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return {
        raw,
        loadouts,
        unlocked: normalizeUnlockedAssetSet(undefined, loadouts),
        unseen: new Set<WardrobeAssetKey>(),
      };
    }
    const source = parsed.loadouts && typeof parsed.loadouts === 'object' ? (parsed.loadouts as Record<string, unknown>) : parsed;
    for (const id of RIG_CHARACTER_IDS) {
      if (source[id] && typeof source[id] === 'object' && !Array.isArray(source[id])) {
        loadouts[id] = normalizeLoadout(source[id]);
      }
    }
    for (const [rawKey, rawVal] of Object.entries(source)) {
      if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
      if ((RIG_CHARACTER_IDS as readonly string[]).includes(rawKey)) continue;
      const migratedId = resolveRigCharacterId(rawKey);
      if (!migratedId) continue;
      const candidate = normalizeLoadout(rawVal);
      if (isLoadoutEmpty(loadouts[migratedId]) && !isLoadoutEmpty(candidate)) loadouts[migratedId] = candidate;
    }
    const unlocked = normalizeUnlockedAssetSet(parsed.unlockedAssets, loadouts);
    const unseen = normalizeUnseenAssetSet(parsed.unseenUnlockedAssets, unlocked);
    return { raw, loadouts, unlocked, unseen };
  } catch {
    return {
      raw,
      loadouts,
      unlocked: normalizeUnlockedAssetSet(undefined, loadouts),
      unseen: new Set<WardrobeAssetKey>(),
    };
  }
}

function getCachedSnapshot(): CachedWardrobeSnapshot {
  const raw = readRawStorage();
  if (cachedSnapshot && cachedSnapshot.raw === raw) return cachedSnapshot;
  cachedSnapshot = parseSnapshotFromRaw(raw);
  return cachedSnapshot;
}

function persistPayload(
  loadouts: CharacterWardrobeMap,
  unlockedSet: ReadonlySet<WardrobeAssetKey>,
  unseenSet: ReadonlySet<WardrobeAssetKey>
): void {
  const payload: PersistedWardrobePayload = {
    version: WARDROBE_STORAGE_VERSION,
    loadouts,
    unlockedAssets: [...unlockedSet],
    unseenUnlockedAssets: [...unseenSet],
  };
  const serialized = JSON.stringify(payload);
  writeRawStorage(serialized);
  cachedSnapshot = {
    raw: serialized,
    loadouts: cloneMap(loadouts),
    unlocked: new Set(unlockedSet),
    unseen: new Set(unseenSet),
  };
}

export function loadUnlockedWardrobeAssets(): Set<WardrobeAssetKey> {
  return new Set(getCachedSnapshot().unlocked);
}

export function loadUnseenWardrobeAssets(): Set<WardrobeAssetKey> {
  return new Set(getCachedSnapshot().unseen);
}

export function saveWardrobeState(
  map: CharacterWardrobeMap,
  unlocked?: ReadonlySet<WardrobeAssetKey> | readonly WardrobeAssetKey[],
  unseen?: ReadonlySet<WardrobeAssetKey> | readonly WardrobeAssetKey[]
): void {
  const clean = cloneMap(map);
  const snap = getCachedSnapshot();
  const resolvedSet = normalizeUnlockedAssetSet(
    unlocked !== undefined ? (Array.isArray(unlocked) ? unlocked : [...unlocked]) : [...snap.unlocked],
    clean
  );
  const resolvedUnseen = normalizeUnseenAssetSet(
    unseen !== undefined ? (Array.isArray(unseen) ? unseen : [...unseen]) : [...snap.unseen],
    resolvedSet
  );
  persistPayload(clean, resolvedSet, resolvedUnseen);
  notifyAll(listeners, cloneMap(clean));
  notifyAll(unlockListeners, new Set(resolvedSet));
  notifyAll(unseenListeners, new Set(resolvedUnseen));
}

export function loadWardrobeMap(): CharacterWardrobeMap {
  return cloneMap(getCachedSnapshot().loadouts);
}

export function saveWardrobeMap(map: CharacterWardrobeMap): void {
  const clean = cloneMap(map);
  const snap = getCachedSnapshot();
  const unlockedSet = normalizeUnlockedAssetSet([...snap.unlocked], clean);
  const unseenSet = normalizeUnseenAssetSet([...snap.unseen], unlockedSet);
  persistPayload(clean, unlockedSet, unseenSet);
  notifyAll(listeners, cloneMap(clean));
}

/* -------------------------------------------------------------------------- */
/* Pure Loadout Mutations                                                     */
/* -------------------------------------------------------------------------- */

function updateChar(
  map: CharacterWardrobeMap,
  characterId: RigCharacterId,
  mutate: (current: WardrobeLoadout) => WardrobeLoadout | void
): CharacterWardrobeMap {
  const next = cloneMap(map);
  const current = next[characterId] ?? createEmptyLoadout();
  next[characterId] = mutate(current) ?? current;
  return next;
}

export function equipCosmeticInMap(
  map: CharacterWardrobeMap, characterId: RigCharacterId, slot: CosmeticSlot,
  cosmeticId: string | null, swatchId?: string | null
): CharacterWardrobeMap {
  return updateChar(map, characterId, (current) => {
    const cleaned = cleanId(cosmeticId);
    const prevItem = current[slot] ?? null;
    current[slot] = cleaned;
    const swatches = { ...(current.swatches ?? {}) };
    if (!cleaned) delete swatches[slot];
    else if (swatchId !== undefined) {
      const cleanedSwatch = cleanId(swatchId);
      if (cleanedSwatch) swatches[slot] = cleanedSwatch;
      else delete swatches[slot];
    } else if (prevItem !== cleaned) delete swatches[slot];
    current.swatches = swatches;
  });
}

export function setCosmeticSwatchInMap(
  map: CharacterWardrobeMap, characterId: RigCharacterId, slot: CosmeticSlot, swatchId: string | null
): CharacterWardrobeMap {
  return updateChar(map, characterId, (current) => {
    const swatches = { ...(current.swatches ?? {}) };
    const cleaned = cleanId(swatchId);
    if (cleaned && current[slot]) swatches[slot] = cleaned;
    else delete swatches[slot];
    current.swatches = swatches;
  });
}

export function setEyeStyleInMap(
  map: CharacterWardrobeMap, characterId: RigCharacterId, eyeStyle: EyeStyleSelection | null
): CharacterWardrobeMap {
  return updateChar(map, characterId, (current) => { current.eyeStyle = cleanEyeStyle(eyeStyle); });
}

export interface HeroLook { coat?: string | null; iris?: string | null; }
/** Change the coat or the eye colour; `null` goes back to natural, leaving one out keeps it. */
export function setLookInMap(map: CharacterWardrobeMap, characterId: RigCharacterId, look: HeroLook): CharacterWardrobeMap {
  return updateChar(map, characterId, (current) => {
    for (const key of ['coat', 'iris'] as const) {
      if (look[key] === undefined) continue;
      const id = cleanId(look[key]);
      if (id) current[key] = id; else delete current[key];
    }
  });
}

export function setFavoriteEmoteInMap(
  map: CharacterWardrobeMap, characterId: RigCharacterId, emoteId: string | null
): CharacterWardrobeMap {
  return updateChar(map, characterId, (current) => { current.favoriteEmoteId = cleanId(emoteId); });
}

export function resetCharacterLoadoutInMap(map: CharacterWardrobeMap, characterId: RigCharacterId): CharacterWardrobeMap {
  return updateChar(map, characterId, () => createEmptyLoadout());
}

export function countEquippedCosmetics(loadout?: WardrobeLoadout | null): number {
  if (!loadout) return 0;
  let count = 0;
  for (const slot of COSMETIC_SLOTS) if (loadout[slot]) count += 1;
  return count;
}

export function hasCustomWardrobeStyle(loadout?: WardrobeLoadout | null): boolean {
  return Boolean(loadout && (countEquippedCosmetics(loadout) > 0 || cleanEyeStyle(loadout.eyeStyle) !== 'default' || loadout.coat || loadout.iris));
}

export function areLoadoutsEqual(a?: WardrobeLoadout | null, b?: WardrobeLoadout | null): boolean {
  const na = normalizeLoadout(a), nb = normalizeLoadout(b);
  for (const slot of COSMETIC_SLOTS) {
    if ((na[slot] ?? null) !== (nb[slot] ?? null)) return false;
    if ((na.swatches?.[slot] ?? null) !== (nb.swatches?.[slot] ?? null)) return false;
  }
  if (na.coat !== nb.coat || na.iris !== nb.iris) return false;
  return cleanEyeStyle(na.eyeStyle) === cleanEyeStyle(nb.eyeStyle) && (na.favoriteEmoteId ?? null) === (nb.favoriteEmoteId ?? null);
}

const SLOT_CHANCE: Readonly<Record<CosmeticSlot, number>> = {
  hat: 1.0, eyewear: 0.72, neck: 0.85, outfit: 0.82, cape: 0.55, prop: 0.65,
};

export function randomizeLoadoutForCharacter(
  catalog: {
    bySlot: Readonly<Record<CosmeticSlot, readonly CosmeticItemDef[]>>;
    emotes?: readonly EmoteDef[];
    eyeStyles?: readonly EyeStyleDef[];
  },
  rng: () => number = Math.random
): WardrobeLoadout {
  const pick = <T,>(arr: readonly T[]): T | null =>
    arr && arr.length > 0 ? arr[Math.floor(Math.max(0, Math.min(0.999999, rng())) * arr.length)] ?? null : null;

  const loadout = createEmptyLoadout();
  const swatches: Partial<Record<CosmeticSlot, string>> = {};

  for (const slot of COSMETIC_SLOTS) {
    const items = catalog.bySlot[slot] ?? [];
    if (items.length === 0 || rng() > SLOT_CHANCE[slot]) continue;
    const chosen = pick(items);
    if (!chosen) continue;
    loadout[slot] = chosen.id;
    if (chosen.swatches && chosen.swatches.length > 0 && rng() < 0.55) {
      const swatch = pick(chosen.swatches);
      if (swatch) swatches[slot] = swatch.id;
    }
  }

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

  if (rng() < 0.45) {
    const eyePool = catalog.eyeStyles !== undefined ? catalog.eyeStyles.map((e) => e.id) : EYE_STYLE_IDS;
    loadout.eyeStyle = eyePool.length > 0 ? (pick(eyePool) ?? 'default') : 'default';
  } else {
    loadout.eyeStyle = 'default';
  }

  loadout.swatches = swatches;
  if (catalog.emotes && catalog.emotes.length > 0) loadout.favoriteEmoteId = pick(catalog.emotes)?.id ?? null;
  return loadout;
}

/* -------------------------------------------------------------------------- */
/* Co-Op Wire Serialization & Renderer Resolution                             */
/* -------------------------------------------------------------------------- */

export type CoopWardrobeWirePayload = Partial<Record<CosmeticSlot, string>> & { eyeStyle?: EyeStyleSelection };

export function serializeLoadoutForCoop(loadout?: WardrobeLoadout | null): CoopWardrobeWirePayload {
  const out: CoopWardrobeWirePayload = {};
  if (!loadout) return out;
  for (const slot of COSMETIC_SLOTS) {
    const id = cleanId(loadout[slot]);
    if (id) out[slot] = id;
  }
  const eyeStyle = cleanEyeStyle(loadout.eyeStyle);
  if (eyeStyle !== 'default') out.eyeStyle = eyeStyle;
  return out;
}

export function parseCoopLoadout(raw: unknown): WardrobeLoadout | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const normalized = normalizeLoadout(raw);
  return hasCustomWardrobeStyle(normalized) ? normalized : null;
}

export function resolveLoadoutForRenderer(loadout?: WardrobeLoadout | null): {
  equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
  colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;
  eyeStyle: EyeStyleSelection;
  coat?: string;
  iris?: string;
} {
  const equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>> = {};
  const colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>> = {};
  const eyeStyle = cleanEyeStyle(loadout?.eyeStyle);
  if (!loadout) return { equipped, colorOverrides, eyeStyle };
  for (const slot of COSMETIC_SLOTS) {
    const item = getCosmeticById(loadout[slot]);
    if (item && item.slot === slot) {
      equipped[slot] = item;
      const swatchId = loadout.swatches?.[slot];
      if (swatchId) colorOverrides[slot] = resolveCosmeticColors(item, swatchId);
    } else {
      equipped[slot] = null;
    }
  }
  return { equipped, colorOverrides, eyeStyle, coat: loadout.coat, iris: loadout.iris };
}

/* -------------------------------------------------------------------------- */
/* Imperative Storage Facade                                                  */
/* -------------------------------------------------------------------------- */

type CharInput = CharacterName | RigCharacterId | string;

function mutateAndSave(
  character: CharInput,
  transform: (map: CharacterWardrobeMap, id: RigCharacterId) => CharacterWardrobeMap,
  seenKey?: WardrobeAssetKey | null
): CharacterWardrobeMap {
  const id = resolveRigCharacterId(character);
  const current = loadWardrobeMap();
  if (!id) return current;
  const next = transform(current, id);
  saveWardrobeMap(next);
  if (seenKey) WardrobeStorage.markAssetSeen(seenKey);
  return next;
}

export const WardrobeStorage = {
  getAll: (): CharacterWardrobeMap => loadWardrobeMap(),
  get: (character: CharInput): WardrobeLoadout => {
    const id = resolveRigCharacterId(character);
    return (id ? loadWardrobeMap()[id] : null) ?? createEmptyLoadout();
  },
  equip: (character: CharInput, slot: CosmeticSlot, cosmeticId: string | null, swatchId?: string | null): CharacterWardrobeMap =>
    mutateAndSave(character, (m, id) => equipCosmeticInMap(m, id, slot, cosmeticId, swatchId), cosmeticId ? cosmeticAssetKey(cosmeticId) : null),
  unequip: (character: CharInput, slot: CosmeticSlot): CharacterWardrobeMap => WardrobeStorage.equip(character, slot, null),
  setSwatch: (character: CharInput, slot: CosmeticSlot, swatchId: string | null): CharacterWardrobeMap =>
    mutateAndSave(character, (m, id) => setCosmeticSwatchInMap(m, id, slot, swatchId)),
  setEyeStyle: (character: CharInput, eyeStyle: EyeStyleSelection | null): CharacterWardrobeMap =>
    mutateAndSave(character, (m, id) => setEyeStyleInMap(m, id, eyeStyle), eyeStyle && eyeStyle !== 'default' ? eyeAssetKey(eyeStyle) : null),
  setLook: (character: CharInput, look: HeroLook): CharacterWardrobeMap => mutateAndSave(character, (m, id) => setLookInMap(m, id, look)),
  setFavoriteEmote: (character: CharInput, emoteId: string | null): CharacterWardrobeMap =>
    mutateAndSave(character, (m, id) => setFavoriteEmoteInMap(m, id, emoteId), emoteId ? emoteAssetKey(emoteId) : null),
  setLoadout: (character: CharInput, loadout: WardrobeLoadout): CharacterWardrobeMap =>
    mutateAndSave(character, (m, id) => updateChar(m, id, () => normalizeLoadout(loadout))),
  resetCharacter: (character: CharInput): CharacterWardrobeMap =>
    mutateAndSave(character, resetCharacterLoadoutInMap),
  /** The saved text was replaced from outside (a restored backup): tell everyone what is there now. */
  reload: (): void => {
    const snap = getCachedSnapshot();
    notifyAll(listeners, cloneMap(snap.loadouts));
    notifyAll(unlockListeners, new Set(snap.unlocked));
    notifyAll(unseenListeners, new Set(snap.unseen));
  },
  resetAll: (): CharacterWardrobeMap => {
    clearRawStorage();
    const empty = createDefaultWardrobeMap();
    notifyAll(listeners, cloneMap(empty));
    notifyAll(unlockListeners, new Set<WardrobeAssetKey>(STARTER_WARDROBE_ASSET_KEYS));
    notifyAll(unseenListeners, new Set<WardrobeAssetKey>());
    return empty;
  },

  getUnlockedAssets: (): Set<WardrobeAssetKey> => loadUnlockedWardrobeAssets(),
  getUnseenAssets: (): Set<WardrobeAssetKey> => loadUnseenWardrobeAssets(),
  isAssetNew: (key: WardrobeAssetKey): boolean => getCachedSnapshot().unseen.has(key),
  markAssetSeen: (key: WardrobeAssetKey): void => WardrobeStorage.markAssetsSeen([key]),
  markAssetsSeen: (keys: readonly WardrobeAssetKey[]): void => {
    if (!keys || keys.length === 0) return;
    const snap = getCachedSnapshot();
    const unseenSet = new Set(snap.unseen);
    let changed = false;
    for (const key of keys) if (unseenSet.delete(key)) changed = true;
    if (!changed) return;
    persistPayload(cloneMap(snap.loadouts), snap.unlocked, unseenSet);
    notifyAll(unseenListeners, new Set(unseenSet));
  },

  isAssetUnlocked: (key: WardrobeAssetKey): boolean => getCachedSnapshot().unlocked.has(key),
  isCosmeticUnlocked: (cosmeticId: string): boolean => getCachedSnapshot().unlocked.has(cosmeticAssetKey(cosmeticId)),
  isEyeStyleUnlocked: (eyeStyleId: EyeStyleSelection): boolean =>
    eyeStyleId === 'default' || getCachedSnapshot().unlocked.has(eyeAssetKey(eyeStyleId)),
  isEmoteUnlocked: (emoteId: string): boolean => getCachedSnapshot().unlocked.has(emoteAssetKey(emoteId)),

  unlockAssets: (keys: readonly WardrobeAssetKey[], options?: { silent?: boolean }): WardrobeAssetKey[] => {
    if (!keys || keys.length === 0) return [];
    const snap = getCachedSnapshot();
    const currentSet = new Set(snap.unlocked);
    const unseenSet = new Set(snap.unseen);
    const newlyUnlocked: WardrobeAssetKey[] = [];
    let unseenChanged = false;
    for (const rawKey of keys) {
      if (!isValidWardrobeAssetKey(rawKey) || currentSet.has(rawKey)) continue;
      currentSet.add(rawKey);
      if (!STARTER_KEY_SET.has(rawKey) && !options?.silent) {
        unseenSet.add(rawKey);
        unseenChanged = true;
      }
      newlyUnlocked.push(rawKey);
    }
    if (newlyUnlocked.length === 0) return [];
    persistPayload(cloneMap(snap.loadouts), currentSet, unseenSet);
    notifyAll(unlockListeners, new Set(currentSet));
    if (unseenChanged) notifyAll(unseenListeners, new Set(unseenSet));
    return newlyUnlocked;
  },

  unlockAllAssets: (): WardrobeAssetKey[] => WardrobeStorage.unlockAssets(ALL_WARDROBE_ASSET_KEYS),
  subscribe: (listener: WardrobeListener): (() => void) => subscribeSet(listeners, listener),
  subscribeUnlocks: (listener: WardrobeUnlockListener): (() => void) => subscribeSet(unlockListeners, listener),
  subscribeUnseen: (listener: WardrobeUnseenListener): (() => void) => subscribeSet(unseenListeners, listener),
};
