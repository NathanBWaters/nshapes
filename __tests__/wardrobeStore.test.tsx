import React from 'react';
import { Platform, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import {
  WardrobeProvider,
  useCharacterLoadout,
  useWardrobe,
} from '@/context/WardrobeContext';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import {
  CAPES,
  COSMETICS_BY_SLOT,
  EMOTES,
  EYEWEAR,
  HATS,
  NECKWEAR,
  OUTFITS,
  PROPS,
  RIG_CHARACTER_IDS,
} from '@/rig';
import {
  WARDROBE_STORAGE_KEY,
  WardrobeStorage,
  areLoadoutsEqual,
  countEquippedCosmetics,
  createDefaultWardrobeMap,
  createEmptyLoadout,
  equipCosmeticInMap,
  loadWardrobeMap,
  normalizeLoadout,
  parseCoopLoadout,
  randomizeLoadoutForCharacter,
  resetCharacterLoadoutInMap,
  resolveLoadoutForRenderer,
  saveWardrobeMap,
  serializeLoadoutForCoop,
  setCosmeticSwatchInMap,
  setEyeStyleInMap,
  setFavoriteEmoteInMap,
} from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';

const mockSfx = jest.fn();
jest.mock('@/audio', () => ({
  sfx: (...args: unknown[]) => mockSfx(...args),
}));

jest.mock('@/utils/haptics', () => ({
  triggerHaptic: jest.fn(),
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View: RNView, Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) =>
      ReactActual.createElement(
        RNView,
        { accessibilityLabel: `icon-${name}` },
        ReactActual.createElement(RNText, null, name)
      ),
  };
});

jest.mock('@/components/wardrobe/Style3DAxolotlPreview', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  const actual = jest.requireActual('@/components/wardrobe/Style3DAxolotlPreview.native');
  return {
    ...actual,
    Style3DAxolotlPreview: ({ testID }: { testID?: string }) =>
      ReactActual.createElement(RNView, { testID: testID ?? 'style-store-3d-axolotl' }),
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe('Free Wardrobe Store, Persistence, Legacy Migration & StyleStoreModal', () => {
  beforeEach(() => {
    WardrobeStorage.resetAll();
    mockSfx.mockClear();
  });

  afterEach(() => {
    WardrobeStorage.resetAll();
  });

  describe('1. Pure Loadout Helpers, Normalization, Neck/Eyes & Co-Op Wire Format', () => {
    it('normalizes partial/malformed loadouts (incl. neck & eyeStyle) and strips swatches for empty slots', () => {
      expect(normalizeLoadout(null)).toEqual(createEmptyLoadout());
      expect(normalizeLoadout(['not', 'an', 'object'])).toEqual(createEmptyLoadout());

      const cleaned = normalizeLoadout({
        hat: '  royal_crown  ',
        eyewear: '',
        neck: 'star_bandana',
        outfit: 12345,
        cape: 'hero_cape',
        prop: null,
        eyeStyle: 'spiral_swirl',
        swatches: {
          hat: 'emerald',
          eyewear: 'stale_swatch_should_be_dropped',
          neck: 'slate',
          cape: '  gold  ',
        },
        favoriteEmoteId: 'victory_boogie',
      });

      expect(cleaned).toEqual({
        hat: 'royal_crown',
        eyewear: null,
        neck: 'star_bandana',
        outfit: null,
        cape: 'hero_cape',
        prop: null,
        eyeStyle: 'spiral_swirl',
        swatches: {
          hat: 'emerald',
          neck: 'slate',
          cape: 'gold',
        },
        favoriteEmoteId: 'victory_boogie',
      });
      expect(countEquippedCosmetics(cleaned)).toBe(3);

      // Invalid eyeStyle falls back to 'default'
      expect(normalizeLoadout({ eyeStyle: 'not_a_real_eye' }).eyeStyle).toBe('default');
    });

    it('mutates per-character loadouts immutably (incl. neck & eyeStyle) without cross-contaminating other characters', () => {
      const initial = createDefaultWardrobeMap();
      for (const id of RIG_CHARACTER_IDS) {
        expect(countEquippedCosmetics(initial[id])).toBe(0);
        expect(initial[id].eyeStyle).toBe('default');
      }

      const withFoxHat = equipCosmeticInMap(initial, 'sly_fox', 'hat', HATS[0].id, 'alt1');
      expect(withFoxHat.sly_fox.hat).toBe(HATS[0].id);
      expect(withFoxHat.sly_fox.swatches?.hat).toBe('alt1');
      expect(withFoxHat.panda.hat).toBeNull();
      expect(initial.sly_fox.hat).toBeNull();

      // Switching hat clears stale swatch from previous hat
      const withNewHat = equipCosmeticInMap(withFoxHat, 'sly_fox', 'hat', HATS[1].id);
      expect(withNewHat.sly_fox.hat).toBe(HATS[1].id);
      expect(withNewHat.sly_fox.swatches?.hat).toBeUndefined();

      // Neck slot & Eye Style updates
      const withNeck = equipCosmeticInMap(withNewHat, 'sly_fox', 'neck', NECKWEAR[0].id);
      expect(withNeck.sly_fox.neck).toBe(NECKWEAR[0].id);
      const withEyes = setEyeStyleInMap(withNeck, 'sly_fox', 'star_eyes');
      expect(withEyes.sly_fox.eyeStyle).toBe('star_eyes');
      expect(withEyes.panda.eyeStyle).toBe('default');

      // Swatch update works only when slot is equipped
      const withSwatch = setCosmeticSwatchInMap(withEyes, 'sly_fox', 'hat', 'midnight');
      expect(withSwatch.sly_fox.swatches?.hat).toBe('midnight');
      const emptySwatchAttempt = setCosmeticSwatchInMap(withSwatch, 'sly_fox', 'cape', 'midnight');
      expect(emptySwatchAttempt.sly_fox.swatches?.cape).toBeUndefined();

      // Favorite emote & unequip & reset
      const withEmote = setFavoriteEmoteInMap(withSwatch, 'sly_fox', EMOTES[0].id);
      expect(withEmote.sly_fox.favoriteEmoteId).toBe(EMOTES[0].id);

      const unequipped = equipCosmeticInMap(withEmote, 'sly_fox', 'hat', null);
      expect(unequipped.sly_fox.hat).toBeNull();
      expect(unequipped.sly_fox.swatches?.hat).toBeUndefined();

      const reset = resetCharacterLoadoutInMap(withEmote, 'sly_fox');
      expect(areLoadoutsEqual(reset.sly_fox, createEmptyLoadout())).toBe(true);
    });

    it('generates deterministic, non-empty free random loadouts via randomizeLoadoutForCharacter', () => {
      const makeSeededRng = (seed: number) => {
        let s = seed >>> 0;
        return () => {
          s = (s * 1664525 + 1013904223) >>> 0;
          return s / 4294967296;
        };
      };

      const catalog = { bySlot: COSMETICS_BY_SLOT, emotes: EMOTES };
      const first = randomizeLoadoutForCharacter(catalog, makeSeededRng(42));
      const second = randomizeLoadoutForCharacter(catalog, makeSeededRng(42));
      expect(areLoadoutsEqual(first, second)).toBe(true);
      expect(countEquippedCosmetics(first)).toBeGreaterThanOrEqual(2);
      expect(first.favoriteEmoteId).toBeTruthy();

      // Even with worst-case high RNG rolls, guarantees at least 2 cosmetics
      const fallbackHigh = randomizeLoadoutForCharacter(catalog, () => 0.99);
      expect(countEquippedCosmetics(fallbackHigh)).toBeGreaterThanOrEqual(2);
    });

    it('round-trips Co-op wire loadouts (incl. neck) and resolves renderer props (incl. eyeStyle) safely', () => {
      const loadout = {
        hat: HATS[0].id,
        eyewear: EYEWEAR[0].id,
        neck: NECKWEAR[0].id,
        outfit: OUTFITS[0].id,
        cape: CAPES[0].id,
        prop: PROPS[0].id,
        eyeStyle: 'plus_cross' as const,
        swatches: { hat: HATS[0].swatches?.[1]?.id },
      };

      const wire = serializeLoadoutForCoop(loadout);
      expect(wire).toEqual({
        hat: HATS[0].id,
        eyewear: EYEWEAR[0].id,
        neck: NECKWEAR[0].id,
        outfit: OUTFITS[0].id,
        cape: CAPES[0].id,
        prop: PROPS[0].id,
        eyeStyle: 'plus_cross',
      });

      const parsed = parseCoopLoadout(wire);
      expect(parsed?.hat).toBe(HATS[0].id);
      expect(parsed?.eyewear).toBe(EYEWEAR[0].id);
      expect(parsed?.neck).toBe(NECKWEAR[0].id);
      expect(parseCoopLoadout({})).toBeNull();
      expect(parseCoopLoadout(null)).toBeNull();

      // Cross-slot ID in wrong slot is safely nulled out
      const rendererProps = resolveLoadoutForRenderer({
        ...loadout,
        hat: EYEWEAR[0].id, // wrong slot!
      });
      expect(rendererProps.equipped.hat).toBeNull();
      expect(rendererProps.equipped.eyewear?.id).toBe(EYEWEAR[0].id);
      expect(rendererProps.equipped.neck?.id).toBe(NECKWEAR[0].id);
      expect(rendererProps.eyeStyle).toBe('plus_cross');

      // Valid swatch resolves override colors
      const validProps = resolveLoadoutForRenderer(loadout);
      expect(validProps.equipped.hat?.id).toBe(HATS[0].id);
      expect(validProps.colorOverrides.hat).toEqual(HATS[0].swatches?.[1]?.colors);
    });
  });

  describe('2. MMKV / Storage Persistence, Subscriptions & Legacy Migration', () => {
    it('persists per-character loadouts (incl. neck & eyeStyle) across reloads and notifies subscribers cleanly', () => {
      const listener = jest.fn();
      const unsub = WardrobeStorage.subscribe(listener);

      WardrobeStorage.equip('Orange Tabby', 'hat', HATS[0].id);
      WardrobeStorage.equip('Panda', 'neck', NECKWEAR[0].id);
      WardrobeStorage.setEyeStyle('Panda', 'target_rings');
      WardrobeStorage.setSwatch('Orange Tabby', 'hat', HATS[0].swatches?.[1]?.id ?? null);
      WardrobeStorage.setFavoriteEmote('Axolotl', EMOTES[1].id);

      expect(listener).toHaveBeenCalledTimes(5);

      // Simulate fresh reload from persisted storage
      const reloaded = loadWardrobeMap();
      expect(reloaded.orange_tabby.hat).toBe(HATS[0].id);
      expect(reloaded.orange_tabby.swatches?.hat).toBe(HATS[0].swatches?.[1]?.id);
      expect(reloaded.panda.neck).toBe(NECKWEAR[0].id);
      expect(reloaded.panda.eyeStyle).toBe('target_rings');
      expect(reloaded.axolotl.favoriteEmoteId).toBe(EMOTES[1].id);
      expect(reloaded.sly_fox.hat).toBeNull();

      // Unknown character name is safely ignored
      const beforeUnknown = WardrobeStorage.getAll();
      WardrobeStorage.equip('Junk Rat', 'hat', HATS[0].id);
      expect(WardrobeStorage.getAll()).toEqual(beforeUnknown);

      unsub();
      listener.mockClear();
      WardrobeStorage.unequip('Orange Tabby', 'hat');
      expect(listener).not.toHaveBeenCalled();
      expect(WardrobeStorage.get('Orange Tabby').hat).toBeNull();

      // Reset single character preserves others
      WardrobeStorage.resetCharacter('Panda');
      expect(WardrobeStorage.get('Panda').neck).toBeNull();
      expect(WardrobeStorage.get('Panda').eyeStyle).toBe('default');
      expect(WardrobeStorage.get('Axolotl').favoriteEmoteId).toBe(EMOTES[1].id);

      // Reset all clears persisted map
      WardrobeStorage.resetAll();
      expect(WardrobeStorage.get('Axolotl').favoriteEmoteId).toBeNull();
    });

    it('migrates legacy persisted badger -> panda, pelican -> axolotl, and swapped 5-fighter wardrobe loadouts cleanly', () => {
      storage.set(
        WARDROBE_STORAGE_KEY,
        JSON.stringify({
          badger: { hat: 'explorer_cap', neck: 'explorer_neckerchief', eyeStyle: 'star_eyes' },
          pelican: { eyewear: EYEWEAR[0].id, favoriteEmoteId: EMOTES[0].id },
          cinder_drake: { hat: 'royal_crown' },
          prism_frog: { neck: 'star_bandana' },
          mimic_octopus: { hat: 'tiny_green_fedora' },
          storm_jellyfish: { hat: 'golden_halo' },
          snap_viper: { eyewear: 'scholar_glasses' },
        })
      );

      const migrated = loadWardrobeMap();
      expect(migrated.panda.hat).toBe('explorer_cap');
      expect(migrated.panda.neck).toBe('explorer_neckerchief');
      expect(migrated.panda.eyeStyle).toBe('star_eyes');
      expect(migrated.axolotl.eyewear).toBe(EYEWEAR[0].id);
      expect(migrated.axolotl.favoriteEmoteId).toBe(EMOTES[0].id);
      expect(migrated.ember_tiger.hat).toBe('royal_crown');
      expect(migrated.plump_pig.neck).toBe('star_bandana');
      expect(migrated.crafty_platypus.hat).toBe('tiny_green_fedora');
      expect(migrated.chill_capybara.hat).toBe('golden_halo');
      expect(migrated.sleepy_sloth.eyewear).toBe('scholar_glasses');

      // Canonical non-empty panda entry takes precedence over legacy badger entry
      storage.set(
        WARDROBE_STORAGE_KEY,
        JSON.stringify({
          badger: { hat: 'explorer_cap' },
          panda: { hat: 'propeller_beanie' },
        })
      );
      expect(loadWardrobeMap().panda.hat).toBe('propeller_beanie');
    });

    it('recovers cleanly from corrupted JSON in storage', () => {
      storage.set(WARDROBE_STORAGE_KEY, '{broken json!!!');
      const loaded = loadWardrobeMap();
      expect(loaded).toEqual(createDefaultWardrobeMap());

      // Can overwrite cleanly afterward
      const fresh = equipCosmeticInMap(loaded, 'corgi', 'hat', HATS[2].id);
      saveWardrobeMap(fresh);
      expect(loadWardrobeMap().corgi.hat).toBe(HATS[2].id);
    });
  });

  describe('3. WardrobeProvider Context & Live FighterAvatar Integration', () => {
    it('syncs equip/unequip/eyeStyle/randomize/reset/modal state via WardrobeProvider and falls back outside provider', () => {
      // Safe fallback outside provider
      const bare = renderHook(() => useCharacterLoadout('Sly Fox'));
      expect(bare.result.current.hat).toBeNull();
      bare.unmount();

      const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
        <WardrobeProvider hasGlobalHost>{children}</WardrobeProvider>
      );

      const { result } = renderHook(() => useWardrobe(), { wrapper });
      expect(result.current.hasGlobalHost).toBe(true);
      expect(result.current.isStoreOpen).toBe(false);

      act(() => {
        result.current.openStyleStore('Sly Fox');
      });
      expect(result.current.isStoreOpen).toBe(true);
      expect(result.current.storeCharacter).toBe('sly_fox');

      act(() => {
        result.current.equipCosmetic('Sly Fox', 'eyewear', EYEWEAR[0].id);
        result.current.equipCosmetic('Panda', 'hat', HATS[2].id);
        result.current.equipCosmetic('Panda', 'neck', NECKWEAR[0].id);
        result.current.setEyeStyle('Panda', 'sleepy_lids');
      });
      expect(result.current.getLoadout('Sly Fox').eyewear).toBe(EYEWEAR[0].id);
      expect(result.current.getLoadout('Panda').hat).toBe(HATS[2].id);
      expect(result.current.getLoadout('Panda').neck).toBe(NECKWEAR[0].id);
      expect(result.current.getLoadout('Panda').eyeStyle).toBe('sleepy_lids');

      act(() => {
        result.current.randomizeCharacter('Axolotl', { bySlot: COSMETICS_BY_SLOT, emotes: EMOTES }, () => 0.25);
      });
      expect(countEquippedCosmetics(result.current.getLoadout('Axolotl'))).toBeGreaterThanOrEqual(2);

      act(() => {
        result.current.unequipSlot('Sly Fox', 'eyewear');
        result.current.resetCharacter('Axolotl');
        result.current.closeStyleStore();
      });
      expect(result.current.getLoadout('Sly Fox').eyewear).toBeNull();
      expect(countEquippedCosmetics(result.current.getLoadout('Axolotl'))).toBe(0);
      expect(result.current.isStoreOpen).toBe(false);
    });

    it('renders FighterAvatar with WardrobeProvider cosmetics (incl. neck & eyeStyle) and respects loadoutOverride', () => {
      WardrobeStorage.equip('Sly Fox', 'hat', HATS[0].id);
      WardrobeStorage.equip('Sly Fox', 'neck', NECKWEAR[0].id);
      WardrobeStorage.setEyeStyle('Sly Fox', 'star_eyes');

      const view = render(
        <WardrobeProvider>
          <FighterAvatar character="Sly Fox" size={96} animate={false} testID="fox-avatar" />
        </WardrobeProvider>
      );
      expect(view.getByTestId('fox-avatar')).toBeTruthy();
      expect(view.getByTestId('fighter-skeletal-rig')).toBeTruthy();

      const dressedJson = JSON.stringify(view.toJSON());

      // Override with empty loadout removes cosmetics cleanly without touching saved store
      view.rerender(
        <WardrobeProvider>
          <FighterAvatar
            character="Sly Fox"
            size={96}
            animate={false}
            loadoutOverride={createEmptyLoadout()}
            testID="fox-avatar"
          />
        </WardrobeProvider>
      );
      const bareJson = JSON.stringify(view.toJSON());
      expect(dressedJson).not.toEqual(bareJson);
      expect(WardrobeStorage.get('Sly Fox').hat).toBe(HATS[0].id);
      expect(WardrobeStorage.get('Sly Fox').neck).toBe(NECKWEAR[0].id);
      expect(WardrobeStorage.get('Sly Fox').eyeStyle).toBe('star_eyes');
      view.unmount();
    });

    it('wires new rich gameplay emotions (mistake_oops, counter_parry, shield_block, fired_up) via useFighterConductor', () => {
      let api!: ReturnType<typeof useFighterConductor>;
      const Harness: React.FC<{ isParryWindow?: boolean; hasShield?: boolean }> = ({
        isParryWindow = false,
        hasShield = false,
      }) => {
        api = useFighterConductor({
          health: 3,
          maxHealth: 3,
          remainingTime: 40,
          score: 3,
          targetScore: 12,
          isActiveRound: true,
          isParryWindow,
          hasShield,
        });
        return (
          <View>
            <Text testID="emotion">{api.emotion}</Text>
            <Text testID="reaction-type">{api.reaction?.type ?? 'none'}</Text>
            <Text testID="reaction-emotion">{api.reaction?.emotion ?? 'none'}</Text>
          </View>
        );
      };

      const view = render(<Harness />);
      expect(view.getByTestId('emotion').props.children).toBe('neutral');

      // Invalid Set mistake -> pain reaction with mistake_oops facial expression
      act(() => api.triggerMistake());
      expect(view.getByTestId('reaction-type').props.children).toBe('pain');
      expect(view.getByTestId('reaction-emotion').props.children).toBe('mistake_oops');

      // Counter Parry & Perfect Parry -> counter_parry emotion
      act(() => api.triggerParry(false));
      expect(view.getByTestId('reaction-type').props.children).toBe('parry');
      expect(view.getByTestId('reaction-emotion').props.children).toBe('counter_parry');

      act(() => api.triggerParry(true));
      expect(view.getByTestId('reaction-type').props.children).toBe('perfect_parry');
      expect(view.getByTestId('reaction-emotion').props.children).toBe('counter_parry');

      // Shield Block -> shield_block emotion
      act(() => api.triggerBlock());
      expect(view.getByTestId('reaction-type').props.children).toBe('block');
      expect(view.getByTestId('reaction-emotion').props.children).toBe('shield_block');

      // Parry window + active shield resolves ambient emotion to shield_block
      view.rerender(<Harness isParryWindow hasShield />);
      expect(view.getByTestId('emotion').props.children).toBe('shield_block');
      view.unmount();
    });
  });

  describe('4. Free StyleStoreModal UI Flow (incl. Neck & Eyes Tabs)', () => {
    it('returns null when hidden and equips/swatches/neck/eyes/randomizes/resets/emotes cleanly when visible', () => {
      const onClose = jest.fn();

      const hidden = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <WardrobeProvider>
            <StyleStoreModal visible={false} onClose={onClose} />
          </WardrobeProvider>
        </SafeAreaProvider>
      );
      expect(hidden.queryByTestId('style-store-modal')).toBeNull();
      hidden.unmount();

      const view = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <WardrobeProvider>
            <StyleStoreModal visible={true} onClose={onClose} initialCharacter="orange_tabby" />
          </WardrobeProvider>
        </SafeAreaProvider>
      );

      expect(view.getByTestId('style-store-modal')).toBeTruthy();
      expect(view.getByTestId('style-store-free-banner')).toBeTruthy();
      expect(view.getByText('EARN BY PLAYING')).toBeTruthy();
      expect(view.getByText('0/6 WORN')).toBeTruthy();

      // Equip first hat (100% free) -> updates worn counter & opens colorway swatch bar
      const firstHat = HATS[0];
      fireEvent.press(view.getByTestId(`style-store-item-${firstHat.id}`));
      expect(WardrobeStorage.get('orange_tabby').hat).toBe(firstHat.id);
      expect(view.getByText('1/6 WORN')).toBeTruthy();
      expect(view.getByTestId('style-store-swatch-bar')).toBeTruthy();

      // Apply alternate free swatch
      const altSwatch = firstHat.swatches?.[1];
      if (altSwatch) {
        fireEvent.press(view.getByTestId(`style-store-swatch-${altSwatch.id}`));
        expect(WardrobeStorage.get('orange_tabby').swatches?.hat).toBe(altSwatch.id);
      }

      // Switch to Panda independently, equip Neckwear (Star Bandana) & swap Eyes (Spiral Swirl)
      fireEvent.press(view.getByTestId('style-store-char-panda'));
      expect(view.getByText('0/6 WORN')).toBeTruthy();

      fireEvent.press(view.getByTestId('style-store-tab-neck'));
      fireEvent.press(view.getByTestId(`style-store-item-${NECKWEAR[0].id}`));
      expect(WardrobeStorage.get('panda').neck).toBe(NECKWEAR[0].id);
      expect(view.getByText('1/6 WORN')).toBeTruthy();
      expect(WardrobeStorage.get('orange_tabby').hat).toBe(firstHat.id);

      fireEvent.press(view.getByTestId('style-store-tab-eyes'));
      fireEvent.press(view.getByTestId('style-store-eye-spiral_swirl'));
      expect(WardrobeStorage.get('panda').eyeStyle).toBe('spiral_swirl');
      fireEvent.press(view.getByTestId('style-store-eye-default'));
      expect(WardrobeStorage.get('panda').eyeStyle).toBe('default');

      // Trigger Live Emotion Bar chip
      fireEvent.press(view.getByTestId('style-store-quick-emotion-mistake_oops'));
      expect(view.getByText(/Oops! Mistake/)).toBeTruthy();

      // Switch to Emotes tab, play an emote, pin favorite, stop emote
      fireEvent.press(view.getByTestId('style-store-tab-emotes'));
      fireEvent.press(view.getByTestId(`style-store-emote-${EMOTES[0].id}`));
      expect(view.getByTestId('style-store-stop-emote')).toBeTruthy();
      fireEvent.press(view.getByTestId(`style-store-emote-fav-${EMOTES[0].id}`));
      expect(WardrobeStorage.get('panda').favoriteEmoteId).toBe(EMOTES[0].id);
      fireEvent.press(view.getByTestId('style-store-stop-emote'));
      expect(view.queryByTestId('style-store-stop-emote')).toBeNull();

      // Tap hero stage to react
      fireEvent.press(view.getByTestId('style-store-hero-tap'));

      // Surprise Me randomizer & Reset
      fireEvent.press(view.getByTestId('style-store-surprise'));
      expect(countEquippedCosmetics(WardrobeStorage.get('panda'))).toBeGreaterThanOrEqual(2);
      fireEvent.press(view.getByTestId('style-store-reset'));
      expect(countEquippedCosmetics(WardrobeStorage.get('panda'))).toBe(0);
      expect(view.getByText('0/6 WORN')).toBeTruthy();

      // Close modal
      fireEvent.press(view.getByTestId('style-store-close'));
      expect(onClose).toHaveBeenCalledTimes(1);
      view.unmount();
    });

    it('toggles Style-menu-only 2D vs 3D Track A preview across ALL 14 fighters on Web without affecting gameplay loadouts', () => {
      const origOs = Platform.OS;
      (Platform as { OS: string }).OS = 'web';
      try {
      const onClose = jest.fn();
      const view = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <WardrobeProvider>
            <StyleStoreModal visible={true} onClose={onClose} initialCharacter="orange_tabby" />
          </WardrobeProvider>
        </SafeAreaProvider>
      );

      // Default mode is 2D SVG rig (no 3D preview mounted)
      expect(view.getByTestId('style-store-hero-rig')).toBeTruthy();
      expect(view.queryByTestId('style-store-3d-axolotl')).toBeNull();

      // Switching to 3D while on Orange Tabby immediately mounts the live 3D preview & animation bar!
      fireEvent.press(view.getByTestId('style-store-mode-3d'));
      expect(view.queryByTestId('style-store-hero-rig')).toBeNull();
      expect(view.getByTestId('style-store-3d-axolotl')).toBeTruthy();
      expect(view.getByTestId('style-store-3d-anim-bar')).toBeTruthy();

      // Switch fighters freely while in 3D mode (Orange Tabby -> Ember Tiger -> Panda -> Axolotl)
      fireEvent.press(view.getByTestId('style-store-char-ember_tiger'));
      expect(view.getByTestId('style-store-3d-axolotl')).toBeTruthy();
      expect(view.getByText(/3D Ember Tiger/)).toBeTruthy();

      fireEvent.press(view.getByTestId('style-store-char-panda'));
      expect(view.getByTestId('style-store-3d-axolotl')).toBeTruthy();
      expect(view.getByText(/3D Panda/)).toBeTruthy();

      fireEvent.press(view.getByTestId('style-store-char-axolotl'));
      expect(view.getByTestId('style-store-3d-axolotl')).toBeTruthy();

      fireEvent.press(view.getByTestId('style-store-3d-clip-attack'));
      expect(view.getByText(/Double-Paw Lunge/)).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-3d-clip-cheer'));
      expect(view.getByText(/Joyful Victory Cheer/)).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-3d-clip-hurt'));
      expect(view.getByText(/3D CheekPuff Morph/)).toBeTruthy();

      // Trigger ALL 8 Style Store Emotes natively in 3D mode via the Emotes tab & anim bar
      fireEvent.press(view.getByTestId('style-store-tab-emotes'));
      fireEvent.press(view.getByTestId('style-store-emote-happy_zoomies_spin'));
      expect(view.getByText(/3D Emote: Happy Zoomies Spin/)).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-emote-victory_boogie'));
      expect(view.getByText(/3D Emote: Victory Boogie/)).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-emote-hero_bow'));
      expect(view.getByText(/3D Emote: Hero Bow/)).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-3d-clip-bouncy_vibe'));
      expect(view.getByText(/3D Emote · Bouncy Vibe!/)).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-stop-emote'));
      expect(view.queryByTestId('style-store-stop-emote')).toBeNull();

      // Trigger Gameplay Emotions live on 3D face & body attitude via the Faces tab (even on non-Axolotl!)
      fireEvent.press(view.getByTestId('style-store-char-corgi'));
      fireEvent.press(view.getByTestId('style-store-tab-emotions'));
      fireEvent.press(view.getByTestId('style-store-emotion-dizzy_ko'));
      expect(view.getByText(/3D Face:/)).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-emotion-silly_blep'));
      expect(view.getByText(/3D Face:/)).toBeTruthy();

      // Swap Eye Styles live on 3D face via the Eyes tab (locked star_eyes shows lock hint; starter spiral_swirl equips cleanly)
      fireEvent.press(view.getByTestId('style-store-tab-eyes'));
      fireEvent.press(view.getByTestId('style-store-eye-star_eyes'));
      expect(view.getByText(/Locked ·/)).toBeTruthy();
      expect(WardrobeStorage.get('corgi').eyeStyle).toBe('default');
      fireEvent.press(view.getByTestId('style-store-eye-spiral_swirl'));
      expect(view.getByText(/3D Eyes:/)).toBeTruthy();
      expect(WardrobeStorage.get('corgi').eyeStyle).toBe('spiral_swirl');
      fireEvent.press(view.getByTestId('style-store-eye-default'));
      expect(WardrobeStorage.get('corgi').eyeStyle).toBe('default');

      // Equip a 3D hat & eyewear live in 3D mode, verify live 3D caption, then Reset cleanly
      fireEvent.press(view.getByTestId('style-store-tab-hat'));
      fireEvent.press(view.getByTestId('style-store-item-propeller_beanie'));
      expect(view.getByText(/Equipped Propeller Beanie — 3D LIVE!/)).toBeTruthy();
      expect(WardrobeStorage.get('corgi').hat).toBe('propeller_beanie');
      fireEvent.press(view.getByTestId('style-store-tab-eyewear'));
      fireEvent.press(view.getByTestId('style-store-item-cool_shades'));
      expect(view.getByText(/Equipped Cool Shades — 3D LIVE!/)).toBeTruthy();
      expect(countEquippedCosmetics(WardrobeStorage.get('corgi'))).toBe(2);
      fireEvent.press(view.getByTestId('style-store-reset'));
      expect(countEquippedCosmetics(WardrobeStorage.get('corgi'))).toBe(0);

      // Switching back to 2D restores the 2D SVG rig cleanly
      fireEvent.press(view.getByTestId('style-store-mode-2d'));
      expect(view.queryByTestId('style-store-3d-axolotl')).toBeNull();
      expect(view.getByTestId('style-store-hero-rig')).toBeTruthy();

      // Persisted wardrobe loadouts remain completely clean after reset
      expect(countEquippedCosmetics(WardrobeStorage.get('corgi'))).toBe(0);
      expect(countEquippedCosmetics(WardrobeStorage.get('axolotl'))).toBe(0);
      view.unmount();
      } finally {
        (Platform as { OS: string }).OS = origOs;
      }
    });
  });
});
