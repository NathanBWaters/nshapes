/**
 * WardrobeContext — React provider synchronizing free character cosmetics,
 * swappable eye styles, and global Style Store modal state across NShapes.
 *
 * Safe outside `<WardrobeProvider>` (e.g. isolated Jest component tests) by
 * falling back cleanly to `WardrobeStorage`.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { CharacterName } from '@/types';
import { resolveRigCharacterId } from '@/rig/mannequin';
import type {
  CharacterWardrobeMap,
  CosmeticItemDef,
  CosmeticSlot,
  EmoteDef,
  EyeStyleDef,
  EyeStyleSelection,
  RigCharacterId,
  WardrobeLoadout,
} from '@/rig/types';
import {
  STARTER_WARDROBE_ASSET_SET,
  cosmeticAssetKey,
  emoteAssetKey,
  eyeAssetKey,
  type WardrobeAssetKey,
} from '@/rig/cosmeticUnlocks';
import {
  WardrobeStorage,
  createDefaultWardrobeMap,
  createEmptyLoadout,
  randomizeLoadoutForCharacter,
} from '@/rig/wardrobeStore';

export interface WardrobeContextValue {
  /** Saved per-character cosmetic loadouts for all 14 playable fighters */
  loadouts: CharacterWardrobeMap;
  /** Set of all unlocked wardrobe asset keys (always includes starter pack) */
  unlockedAssets: ReadonlySet<WardrobeAssetKey>;
  /** Set of newly unlocked non-starter asset keys not yet inspected/equipped in Style Store */
  unseenAssets: ReadonlySet<WardrobeAssetKey>;
  /** Number of newly unlocked unseen wardrobe assets */
  unseenCount: number;
  /** True when an unlocked wardrobe asset key still has an active NEW badge */
  isAssetNew: (key: WardrobeAssetKey) => boolean;
  /** Clear the NEW badge for a single wardrobe asset key */
  markAssetSeen: (key: WardrobeAssetKey) => void;
  /** Clear the NEW badge for multiple wardrobe asset keys */
  markAssetsSeen: (keys: readonly WardrobeAssetKey[]) => void;
  /** True when a wardrobe asset key is unlocked */
  isAssetUnlocked: (key: WardrobeAssetKey) => boolean;
  /** True when a wearable cosmetic ID is unlocked */
  isCosmeticUnlocked: (cosmeticId: string) => boolean;
  /** True when an eye style (`'default'` or `EyeStyleId`) is unlocked */
  isEyeStyleUnlocked: (eyeStyle: EyeStyleSelection) => boolean;
  /** True when an emote ID is unlocked */
  isEmoteUnlocked: (emoteId: string) => boolean;
  /** Persist newly unlocked wardrobe assets and return only those that were newly earned */
  unlockAssets: (
    keys: readonly WardrobeAssetKey[],
    options?: { silent?: boolean }
  ) => WardrobeAssetKey[];
  /** Retrieve the active loadout for any character name or rig ID */
  getLoadout: (character?: CharacterName | RigCharacterId | string | null) => WardrobeLoadout;
  /** Equip (or unequip when cosmeticId is null) a free cosmetic item for a character */
  equipCosmetic: (
    character: CharacterName | RigCharacterId | string,
    slot: CosmeticSlot,
    cosmeticId: string | null,
    swatchId?: string | null
  ) => void;
  /** Unequip a single cosmetic slot for a character */
  unequipSlot: (
    character: CharacterName | RigCharacterId | string,
    slot: CosmeticSlot
  ) => void;
  /** Pick a free colorway swatch for an equipped slot */
  setSwatch: (
    character: CharacterName | RigCharacterId | string,
    slot: CosmeticSlot,
    swatchId: string | null
  ) => void;
  /** Pick a free swappable eye style (`'default'` restores the fighter's signature eyes) */
  setEyeStyle: (
    character: CharacterName | RigCharacterId | string,
    eyeStyle: EyeStyleSelection | null
  ) => void;
  /** Set a character's favorite emote */
  setFavoriteEmote: (
    character: CharacterName | RigCharacterId | string,
    emoteId: string | null
  ) => void;
  /** Replace a character's full loadout */
  setLoadout: (
    character: CharacterName | RigCharacterId | string,
    loadout: WardrobeLoadout
  ) => void;
  /** Generate & save a playful random loadout for a character */
  randomizeCharacter: (
    character: CharacterName | RigCharacterId | string,
    catalog: {
      bySlot: Readonly<Record<CosmeticSlot, readonly CosmeticItemDef[]>>;
      emotes?: readonly EmoteDef[];
      eyeStyles?: readonly EyeStyleDef[];
    },
    rng?: () => number
  ) => WardrobeLoadout;
  /** Reset a single character back to their natural unaccessorized look */
  resetCharacter: (character: CharacterName | RigCharacterId | string) => void;
  /** Reset every character's saved wardrobe */
  resetAll: () => void;
  /** Global Style Store modal visibility & focused character */
  isStoreOpen: boolean;
  storeCharacter: RigCharacterId;
  setStoreCharacter: (character: CharacterName | RigCharacterId | string) => void;
  openStyleStore: (character?: CharacterName | RigCharacterId | string) => void;
  closeStyleStore: () => void;
  /** True when mounted inside a root `<WardrobeProvider hasGlobalHost>` */
  hasGlobalHost: boolean;
}

const EMPTY_LOADOUT = createEmptyLoadout();

const EMPTY_UNSEEN_SET: ReadonlySet<WardrobeAssetKey> = new Set();

const FALLBACK_CONTEXT: WardrobeContextValue = {
  loadouts: createDefaultWardrobeMap(),
  unlockedAssets: STARTER_WARDROBE_ASSET_SET as ReadonlySet<WardrobeAssetKey>,
  unseenAssets: EMPTY_UNSEEN_SET,
  unseenCount: 0,
  isAssetNew: (key) => WardrobeStorage.isAssetNew(key),
  markAssetSeen: (key) => WardrobeStorage.markAssetSeen(key),
  markAssetsSeen: (keys) => WardrobeStorage.markAssetsSeen(keys),
  isAssetUnlocked: (key) => WardrobeStorage.isAssetUnlocked(key),
  isCosmeticUnlocked: (id) => WardrobeStorage.isCosmeticUnlocked(id),
  isEyeStyleUnlocked: (eye) => WardrobeStorage.isEyeStyleUnlocked(eye),
  isEmoteUnlocked: (id) => WardrobeStorage.isEmoteUnlocked(id),
  unlockAssets: (keys, options) => WardrobeStorage.unlockAssets(keys, options),
  getLoadout: (character) => (character ? WardrobeStorage.get(character) : EMPTY_LOADOUT),
  equipCosmetic: (character, slot, cosmeticId, swatchId) => {
    WardrobeStorage.equip(character, slot, cosmeticId, swatchId);
  },
  unequipSlot: (character, slot) => {
    WardrobeStorage.unequip(character, slot);
  },
  setSwatch: (character, slot, swatchId) => {
    WardrobeStorage.setSwatch(character, slot, swatchId);
  },
  setEyeStyle: (character, eyeStyle) => {
    WardrobeStorage.setEyeStyle(character, eyeStyle);
  },
  setFavoriteEmote: (character, emoteId) => {
    WardrobeStorage.setFavoriteEmote(character, emoteId);
  },
  setLoadout: (character, loadout) => {
    WardrobeStorage.setLoadout(character, loadout);
  },
  randomizeCharacter: (character, catalog, rng) => {
    const next = randomizeLoadoutForCharacter(catalog, rng);
    WardrobeStorage.setLoadout(character, next);
    return next;
  },
  resetCharacter: (character) => {
    WardrobeStorage.resetCharacter(character);
  },
  resetAll: () => {
    WardrobeStorage.resetAll();
  },
  isStoreOpen: false,
  storeCharacter: 'orange_tabby',
  setStoreCharacter: () => {},
  openStyleStore: () => {},
  closeStyleStore: () => {},
  hasGlobalHost: false,
};

const WardrobeContext = createContext<WardrobeContextValue>(FALLBACK_CONTEXT);

export interface WardrobeProviderProps {
  children: ReactNode;
  /** Set true in app/_layout.tsx when the root StyleStoreModal host is mounted */
  hasGlobalHost?: boolean;
}

export const WardrobeProvider: React.FC<WardrobeProviderProps> = ({
  children,
  hasGlobalHost = false,
}) => {
  const [loadouts, setLoadouts] = useState<CharacterWardrobeMap>(() =>
    WardrobeStorage.getAll()
  );
  const [unlockedAssets, setUnlockedAssets] = useState<ReadonlySet<WardrobeAssetKey>>(() =>
    WardrobeStorage.getUnlockedAssets()
  );
  const [unseenAssets, setUnseenAssets] = useState<ReadonlySet<WardrobeAssetKey>>(() =>
    WardrobeStorage.getUnseenAssets()
  );
  const [isStoreOpen, setIsStoreOpen] = useState(false);
  const [storeCharacter, setStoreCharacterState] = useState<RigCharacterId>('orange_tabby');

  useEffect(() => {
    const unsubLoadouts = WardrobeStorage.subscribe((next) => {
      setLoadouts(next);
    });
    const unsubUnlocks = WardrobeStorage.subscribeUnlocks((next) => {
      setUnlockedAssets(next);
    });
    const unsubUnseen = WardrobeStorage.subscribeUnseen((next) => {
      setUnseenAssets(next);
    });
    return () => {
      unsubLoadouts();
      unsubUnlocks();
      unsubUnseen();
    };
  }, []);

  const isAssetNew = useCallback(
    (key: WardrobeAssetKey): boolean => unseenAssets.has(key),
    [unseenAssets]
  );

  const markAssetSeen = useCallback((key: WardrobeAssetKey) => {
    WardrobeStorage.markAssetSeen(key);
  }, []);

  const markAssetsSeen = useCallback((keys: readonly WardrobeAssetKey[]) => {
    WardrobeStorage.markAssetsSeen(keys);
  }, []);

  const isAssetUnlocked = useCallback(
    (key: WardrobeAssetKey): boolean => unlockedAssets.has(key),
    [unlockedAssets]
  );

  const isCosmeticUnlocked = useCallback(
    (cosmeticId: string): boolean => unlockedAssets.has(cosmeticAssetKey(cosmeticId)),
    [unlockedAssets]
  );

  const isEyeStyleUnlocked = useCallback(
    (eyeStyle: EyeStyleSelection): boolean =>
      eyeStyle === 'default' || unlockedAssets.has(eyeAssetKey(eyeStyle)),
    [unlockedAssets]
  );

  const isEmoteUnlocked = useCallback(
    (emoteId: string): boolean => unlockedAssets.has(emoteAssetKey(emoteId)),
    [unlockedAssets]
  );

  const unlockAssets = useCallback(
    (keys: readonly WardrobeAssetKey[], options?: { silent?: boolean }): WardrobeAssetKey[] => {
      const newly = WardrobeStorage.unlockAssets(keys, options);
      if (newly.length > 0) {
        setUnlockedAssets(WardrobeStorage.getUnlockedAssets());
        if (!options?.silent) {
          setUnseenAssets(WardrobeStorage.getUnseenAssets());
        }
      }
      return newly;
    },
    []
  );

  const getLoadout = useCallback(
    (character?: CharacterName | RigCharacterId | string | null): WardrobeLoadout => {
      if (!character) return EMPTY_LOADOUT;
      const id = resolveRigCharacterId(character);
      if (!id) return EMPTY_LOADOUT;
      return loadouts[id] ?? EMPTY_LOADOUT;
    },
    [loadouts]
  );

  const equipCosmetic = useCallback(
    (
      character: CharacterName | RigCharacterId | string,
      slot: CosmeticSlot,
      cosmeticId: string | null,
      swatchId?: string | null
    ) => {
      const next = WardrobeStorage.equip(character, slot, cosmeticId, swatchId);
      setLoadouts(next);
    },
    []
  );

  const unequipSlot = useCallback(
    (character: CharacterName | RigCharacterId | string, slot: CosmeticSlot) => {
      const next = WardrobeStorage.unequip(character, slot);
      setLoadouts(next);
    },
    []
  );

  const setSwatch = useCallback(
    (
      character: CharacterName | RigCharacterId | string,
      slot: CosmeticSlot,
      swatchId: string | null
    ) => {
      const next = WardrobeStorage.setSwatch(character, slot, swatchId);
      setLoadouts(next);
    },
    []
  );

  const setEyeStyle = useCallback(
    (
      character: CharacterName | RigCharacterId | string,
      eyeStyle: EyeStyleSelection | null
    ) => {
      const next = WardrobeStorage.setEyeStyle(character, eyeStyle);
      setLoadouts(next);
    },
    []
  );

  const setFavoriteEmote = useCallback(
    (character: CharacterName | RigCharacterId | string, emoteId: string | null) => {
      const next = WardrobeStorage.setFavoriteEmote(character, emoteId);
      setLoadouts(next);
    },
    []
  );

  const setLoadout = useCallback(
    (character: CharacterName | RigCharacterId | string, loadout: WardrobeLoadout) => {
      const next = WardrobeStorage.setLoadout(character, loadout);
      setLoadouts(next);
    },
    []
  );

  const randomizeCharacter = useCallback(
    (
      character: CharacterName | RigCharacterId | string,
      catalog: {
        bySlot: Readonly<Record<CosmeticSlot, readonly CosmeticItemDef[]>>;
        emotes?: readonly EmoteDef[];
        eyeStyles?: readonly EyeStyleDef[];
      },
      rng?: () => number
    ): WardrobeLoadout => {
      const rolled = randomizeLoadoutForCharacter(catalog, rng);
      const next = WardrobeStorage.setLoadout(character, rolled);
      setLoadouts(next);
      return rolled;
    },
    []
  );

  const resetCharacter = useCallback(
    (character: CharacterName | RigCharacterId | string) => {
      const next = WardrobeStorage.resetCharacter(character);
      setLoadouts(next);
    },
    []
  );

  const resetAll = useCallback(() => {
    const next = WardrobeStorage.resetAll();
    setLoadouts(next);
  }, []);

  const setStoreCharacter = useCallback(
    (character: CharacterName | RigCharacterId | string) => {
      const id = resolveRigCharacterId(character);
      if (id) setStoreCharacterState(id);
    },
    []
  );

  const openStyleStore = useCallback(
    (character?: CharacterName | RigCharacterId | string) => {
      if (character) {
        const id = resolveRigCharacterId(character);
        if (id) setStoreCharacterState(id);
      }
      setIsStoreOpen(true);
    },
    []
  );

  const closeStyleStore = useCallback(() => {
    setIsStoreOpen(false);
  }, []);

  const value = useMemo<WardrobeContextValue>(
    () => ({
      loadouts,
      unlockedAssets,
      unseenAssets,
      unseenCount: unseenAssets.size,
      isAssetNew,
      markAssetSeen,
      markAssetsSeen,
      isAssetUnlocked,
      isCosmeticUnlocked,
      isEyeStyleUnlocked,
      isEmoteUnlocked,
      unlockAssets,
      getLoadout,
      equipCosmetic,
      unequipSlot,
      setSwatch,
      setEyeStyle,
      setFavoriteEmote,
      setLoadout,
      randomizeCharacter,
      resetCharacter,
      resetAll,
      isStoreOpen,
      storeCharacter,
      setStoreCharacter,
      openStyleStore,
      closeStyleStore,
      hasGlobalHost,
    }),
    [
      loadouts,
      unlockedAssets,
      unseenAssets,
      isAssetNew,
      markAssetSeen,
      markAssetsSeen,
      isAssetUnlocked,
      isCosmeticUnlocked,
      isEyeStyleUnlocked,
      isEmoteUnlocked,
      unlockAssets,
      getLoadout,
      equipCosmetic,
      unequipSlot,
      setSwatch,
      setEyeStyle,
      setFavoriteEmote,
      setLoadout,
      randomizeCharacter,
      resetCharacter,
      resetAll,
      isStoreOpen,
      storeCharacter,
      setStoreCharacter,
      openStyleStore,
      closeStyleStore,
      hasGlobalHost,
    ]
  );

  return <WardrobeContext.Provider value={value}>{children}</WardrobeContext.Provider>;
};

export function useWardrobe(): WardrobeContextValue {
  return useContext(WardrobeContext);
}

export function useCharacterLoadout(
  character?: CharacterName | RigCharacterId | string | null
): WardrobeLoadout {
  const { getLoadout } = useWardrobe();
  return useMemo(() => getLoadout(character), [getLoadout, character]);
}

export default WardrobeContext;
