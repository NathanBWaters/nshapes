/** React provider syncing cosmetics, swappable eye styles, unlocks, and global Style Store modal state. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CharacterName } from '@/types';
import { resolveRigCharacterId } from '@/rig/mannequin';
import type {
  CharacterWardrobeMap, CosmeticItemDef, CosmeticSlot, EmoteDef,
  EyeStyleDef, EyeStyleSelection, RigCharacterId, WardrobeLoadout,
} from '@/rig/types';
import {
  STARTER_WARDROBE_ASSET_SET, cosmeticAssetKey, emoteAssetKey, eyeAssetKey,
  type WardrobeAssetKey,
} from '@/rig/cosmeticUnlocks';
import {
  WardrobeStorage, type HeroLook, createDefaultWardrobeMap, createEmptyLoadout, randomizeLoadoutForCharacter,
} from '@/rig/wardrobeStore';

type CharRef = CharacterName | RigCharacterId | string;
type RandomizeCatalog = {
  bySlot: Readonly<Record<CosmeticSlot, readonly CosmeticItemDef[]>>;
  emotes?: readonly EmoteDef[];
  eyeStyles?: readonly EyeStyleDef[];
};

export interface WardrobeContextValue {
  loadouts: CharacterWardrobeMap;
  unlockedAssets: ReadonlySet<WardrobeAssetKey>;
  unseenAssets: ReadonlySet<WardrobeAssetKey>;
  unseenCount: number;
  isAssetNew: (key: WardrobeAssetKey) => boolean;
  markAssetSeen: (key: WardrobeAssetKey) => void;
  markAssetsSeen: (keys: readonly WardrobeAssetKey[]) => void;
  isAssetUnlocked: (key: WardrobeAssetKey) => boolean;
  isCosmeticUnlocked: (cosmeticId: string) => boolean;
  isEyeStyleUnlocked: (eyeStyle: EyeStyleSelection) => boolean;
  isEmoteUnlocked: (emoteId: string) => boolean;
  unlockAssets: (keys: readonly WardrobeAssetKey[], options?: { silent?: boolean }) => WardrobeAssetKey[];
  getLoadout: (character?: CharRef | null) => WardrobeLoadout;
  equipCosmetic: (character: CharRef, slot: CosmeticSlot, cosmeticId: string | null, swatchId?: string | null) => void;
  unequipSlot: (character: CharRef, slot: CosmeticSlot) => void;
  setSwatch: (character: CharRef, slot: CosmeticSlot, swatchId: string | null) => void;
  setEyeStyle: (character: CharRef, eyeStyle: EyeStyleSelection | null) => void;
  setLook: (character: CharRef, look: HeroLook) => void;
  setFavoriteEmote: (character: CharRef, emoteId: string | null) => void;
  setLoadout: (character: CharRef, loadout: WardrobeLoadout) => void;
  randomizeCharacter: (character: CharRef, catalog: RandomizeCatalog, rng?: () => number) => WardrobeLoadout;
  resetCharacter: (character: CharRef) => void;
  resetAll: () => void;
  isStoreOpen: boolean;
  storeCharacter: RigCharacterId;
  storeUnlockedFighters: readonly CharacterName[] | null;
  setStoreCharacter: (character: CharRef) => void;
  openStyleStore: (character?: CharRef, options?: { unlockedFighters?: readonly CharacterName[] }) => void;
  closeStyleStore: () => void;
  hasGlobalHost: boolean;
}

const EMPTY_LOADOUT = createEmptyLoadout();
const EMPTY_UNSEEN_SET: ReadonlySet<WardrobeAssetKey> = new Set();

const FALLBACK_CONTEXT: WardrobeContextValue = {
  loadouts: createDefaultWardrobeMap(),
  unlockedAssets: STARTER_WARDROBE_ASSET_SET as ReadonlySet<WardrobeAssetKey>,
  unseenAssets: EMPTY_UNSEEN_SET,
  unseenCount: 0,
  isAssetNew: key => WardrobeStorage.isAssetNew(key),
  markAssetSeen: key => WardrobeStorage.markAssetSeen(key),
  markAssetsSeen: keys => WardrobeStorage.markAssetsSeen(keys),
  isAssetUnlocked: key => WardrobeStorage.isAssetUnlocked(key),
  isCosmeticUnlocked: id => WardrobeStorage.isCosmeticUnlocked(id),
  isEyeStyleUnlocked: eye => WardrobeStorage.isEyeStyleUnlocked(eye),
  isEmoteUnlocked: id => WardrobeStorage.isEmoteUnlocked(id),
  unlockAssets: (keys, options) => WardrobeStorage.unlockAssets(keys, options),
  getLoadout: character => (character ? WardrobeStorage.get(character) : EMPTY_LOADOUT),
  equipCosmetic: (c, slot, id, swatch) => { WardrobeStorage.equip(c, slot, id, swatch); },
  unequipSlot: (c, slot) => { WardrobeStorage.unequip(c, slot); },
  setSwatch: (c, slot, swatch) => { WardrobeStorage.setSwatch(c, slot, swatch); },
  setEyeStyle: (c, eye) => { WardrobeStorage.setEyeStyle(c, eye); },
  setLook: (c, look) => { WardrobeStorage.setLook(c, look); },
  setFavoriteEmote: (c, emote) => { WardrobeStorage.setFavoriteEmote(c, emote); },
  setLoadout: (c, loadout) => { WardrobeStorage.setLoadout(c, loadout); },
  randomizeCharacter: (c, catalog, rng) => {
    const next = randomizeLoadoutForCharacter(catalog, rng);
    WardrobeStorage.setLoadout(c, next);
    return next;
  },
  resetCharacter: c => { WardrobeStorage.resetCharacter(c); },
  resetAll: () => { WardrobeStorage.resetAll(); },
  isStoreOpen: false,
  storeCharacter: 'orange_tabby',
  storeUnlockedFighters: null,
  setStoreCharacter: () => {},
  openStyleStore: () => {},
  closeStyleStore: () => {},
  hasGlobalHost: false,
};

const WardrobeContext = createContext<WardrobeContextValue>(FALLBACK_CONTEXT);

export interface WardrobeProviderProps {
  children: ReactNode;
  hasGlobalHost?: boolean;
}

export const WardrobeProvider: React.FC<WardrobeProviderProps> = ({ children, hasGlobalHost = false }) => {
  const [loadouts, setLoadouts] = useState<CharacterWardrobeMap>(() => WardrobeStorage.getAll());
  const [unlockedAssets, setUnlockedAssets] = useState<ReadonlySet<WardrobeAssetKey>>(() => WardrobeStorage.getUnlockedAssets());
  const [unseenAssets, setUnseenAssets] = useState<ReadonlySet<WardrobeAssetKey>>(() => WardrobeStorage.getUnseenAssets());
  const [isStoreOpen, setIsStoreOpen] = useState(false);
  const [storeCharacter, setStoreCharacterState] = useState<RigCharacterId>('orange_tabby');
  const [storeUnlockedFighters, setStoreUnlockedFighters] = useState<readonly CharacterName[] | null>(null);

  useEffect(() => {
    const unsubs = [
      WardrobeStorage.subscribe(setLoadouts),
      WardrobeStorage.subscribeUnlocks(setUnlockedAssets),
      WardrobeStorage.subscribeUnseen(setUnseenAssets),
    ];
    return () => { unsubs.forEach(u => u()); };
  }, []);

  const actions = useMemo(() => ({
    markAssetSeen: (key: WardrobeAssetKey) => { WardrobeStorage.markAssetSeen(key); },
    markAssetsSeen: (keys: readonly WardrobeAssetKey[]) => { WardrobeStorage.markAssetsSeen(keys); },
    unlockAssets: (keys: readonly WardrobeAssetKey[], options?: { silent?: boolean }): WardrobeAssetKey[] => {
      const newly = WardrobeStorage.unlockAssets(keys, options);
      if (newly.length > 0) {
        setUnlockedAssets(WardrobeStorage.getUnlockedAssets());
        if (!options?.silent) setUnseenAssets(WardrobeStorage.getUnseenAssets());
      }
      return newly;
    },
    equipCosmetic: (c: CharRef, slot: CosmeticSlot, id: string | null, swatch?: string | null) =>
      setLoadouts(WardrobeStorage.equip(c, slot, id, swatch)),
    unequipSlot: (c: CharRef, slot: CosmeticSlot) => setLoadouts(WardrobeStorage.unequip(c, slot)),
    setSwatch: (c: CharRef, slot: CosmeticSlot, swatch: string | null) => setLoadouts(WardrobeStorage.setSwatch(c, slot, swatch)),
    setEyeStyle: (c: CharRef, eye: EyeStyleSelection | null) => setLoadouts(WardrobeStorage.setEyeStyle(c, eye)),
    setLook: (c: CharRef, look: HeroLook) => setLoadouts(WardrobeStorage.setLook(c, look)),
    setFavoriteEmote: (c: CharRef, emote: string | null) => setLoadouts(WardrobeStorage.setFavoriteEmote(c, emote)),
    setLoadout: (c: CharRef, loadout: WardrobeLoadout) => setLoadouts(WardrobeStorage.setLoadout(c, loadout)),
    randomizeCharacter: (c: CharRef, catalog: RandomizeCatalog, rng?: () => number): WardrobeLoadout => {
      const rolled = randomizeLoadoutForCharacter(catalog, rng);
      setLoadouts(WardrobeStorage.setLoadout(c, rolled));
      return rolled;
    },
    resetCharacter: (c: CharRef) => setLoadouts(WardrobeStorage.resetCharacter(c)),
    resetAll: () => setLoadouts(WardrobeStorage.resetAll()),
    setStoreCharacter: (c: CharRef) => {
      const id = resolveRigCharacterId(c);
      if (id) setStoreCharacterState(id);
    },
    openStyleStore: (c?: CharRef, options?: { unlockedFighters?: readonly CharacterName[] }) => {
      if (c) {
        const id = resolveRigCharacterId(c);
        if (id) setStoreCharacterState(id);
      }
      setStoreUnlockedFighters(options?.unlockedFighters ?? null);
      setIsStoreOpen(true);
    },
    closeStyleStore: () => {
      setIsStoreOpen(false);
      setStoreUnlockedFighters(null);
    },
  }), []);

  const getLoadout = useCallback(
    (character?: CharRef | null): WardrobeLoadout => {
      const id = character ? resolveRigCharacterId(character) : null;
      return id ? (loadouts[id] ?? EMPTY_LOADOUT) : EMPTY_LOADOUT;
    },
    [loadouts],
  );

  const value = useMemo<WardrobeContextValue>(
    () => ({
      loadouts,
      unlockedAssets,
      unseenAssets,
      unseenCount: unseenAssets.size,
      isAssetNew: key => unseenAssets.has(key),
      isAssetUnlocked: key => unlockedAssets.has(key),
      isCosmeticUnlocked: id => unlockedAssets.has(cosmeticAssetKey(id)),
      isEyeStyleUnlocked: eye => eye === 'default' || unlockedAssets.has(eyeAssetKey(eye)),
      isEmoteUnlocked: id => unlockedAssets.has(emoteAssetKey(id)),
      getLoadout,
      isStoreOpen,
      storeCharacter,
      storeUnlockedFighters,
      hasGlobalHost,
      ...actions,
    }),
    [loadouts, unlockedAssets, unseenAssets, getLoadout, isStoreOpen, storeCharacter, storeUnlockedFighters, hasGlobalHost, actions],
  );

  return <WardrobeContext.Provider value={value}>{children}</WardrobeContext.Provider>;
};

export function useWardrobe(): WardrobeContextValue {
  return useContext(WardrobeContext);
}

export function useCharacterLoadout(character?: CharRef | null): WardrobeLoadout {
  const { getLoadout } = useWardrobe();
  return useMemo(() => getLoadout(character), [getLoadout, character]);
}

export default WardrobeContext;
