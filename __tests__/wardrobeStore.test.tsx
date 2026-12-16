import React from 'react';
import { Text, View } from 'react-native';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeProvider, useCharacterLoadout, useWardrobe } from '@/context/WardrobeContext';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { CAPES, COSMETICS_BY_SLOT, EMOTES, EYEWEAR, HATS, NECKWEAR, OUTFITS, PROPS, RIG_CHARACTER_IDS } from '@/rig';
import {
  WARDROBE_STORAGE_KEY, WardrobeStorage, areLoadoutsEqual, countEquippedCosmetics,
  createDefaultWardrobeMap, createEmptyLoadout, equipCosmeticInMap, loadWardrobeMap,
  normalizeLoadout, parseCoopLoadout, randomizeLoadoutForCharacter, resetCharacterLoadoutInMap,
  resolveLoadoutForRenderer, saveWardrobeMap, serializeLoadoutForCoop, setCosmeticSwatchInMap,
  setEyeStyleInMap, setFavoriteEmoteInMap,
} from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';
import { wrapWardrobe as wrap } from './testUtils/audioFxTestHarness';

const mockSfx = jest.fn();
jest.mock('@/audio', () => ({ sfx: (...a: unknown[]) => mockSfx(...a) }));
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn() }));
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

const press = (v: ReturnType<typeof render>, ...ids: string[]) => { for (const id of ids) fireEvent.press(v.getByTestId(id)); };

describe('Free Wardrobe Store, Persistence, Legacy Migration & StyleStoreModal', () => {
  beforeEach(() => { WardrobeStorage.resetAll(); mockSfx.mockClear(); });
  afterEach(() => { WardrobeStorage.resetAll(); });

  describe('1. Pure Loadout Helpers, Normalization, Neck/Eyes & Co-Op Wire Format', () => {
    it('normalizes partial/malformed loadouts (incl. neck & eyeStyle) and strips swatches for empty slots', () => {
      expect([normalizeLoadout(null), normalizeLoadout(['not', 'an', 'object'])]).toEqual([createEmptyLoadout(), createEmptyLoadout()]);
      const cleaned = normalizeLoadout({
        hat: '  royal_crown  ', eyewear: '', neck: 'star_bandana', outfit: 12345, cape: 'hero_cape', prop: null,
        eyeStyle: 'spiral_swirl', swatches: { hat: 'emerald', eyewear: 'stale_swatch_should_be_dropped', neck: 'slate', cape: '  gold  ' },
        favoriteEmoteId: 'victory_boogie',
      });
      expect(cleaned).toEqual({
        hat: 'royal_crown', eyewear: null, neck: 'star_bandana', outfit: null, cape: 'hero_cape', prop: null,
        eyeStyle: 'spiral_swirl', swatches: { hat: 'emerald', neck: 'slate', cape: 'gold' }, favoriteEmoteId: 'victory_boogie',
      });
      expect([countEquippedCosmetics(cleaned), normalizeLoadout({ eyeStyle: 'not_a_real_eye' }).eyeStyle]).toEqual([3, 'default']);
    });

    it('mutates per-character loadouts immutably (incl. neck & eyeStyle) without cross-contaminating other characters', () => {
      const initial = createDefaultWardrobeMap();
      for (const id of RIG_CHARACTER_IDS) expect([countEquippedCosmetics(initial[id]), initial[id].eyeStyle]).toEqual([0, 'default']);

      const withFoxHat = equipCosmeticInMap(initial, 'sly_fox', 'hat', HATS[0].id, 'alt1');
      expect([withFoxHat.sly_fox.hat, withFoxHat.sly_fox.swatches?.hat, withFoxHat.panda.hat, initial.sly_fox.hat]).toEqual([HATS[0].id, 'alt1', null, null]);

      const withNewHat = equipCosmeticInMap(withFoxHat, 'sly_fox', 'hat', HATS[1].id);
      expect([withNewHat.sly_fox.hat, withNewHat.sly_fox.swatches?.hat]).toEqual([HATS[1].id, undefined]);

      const withEyes = setEyeStyleInMap(equipCosmeticInMap(withNewHat, 'sly_fox', 'neck', NECKWEAR[0].id), 'sly_fox', 'star_eyes');
      expect([withEyes.sly_fox.neck, withEyes.sly_fox.eyeStyle, withEyes.panda.eyeStyle]).toEqual([NECKWEAR[0].id, 'star_eyes', 'default']);

      const withSwatch = setCosmeticSwatchInMap(withEyes, 'sly_fox', 'hat', 'midnight');
      expect([withSwatch.sly_fox.swatches?.hat, setCosmeticSwatchInMap(withSwatch, 'sly_fox', 'cape', 'midnight').sly_fox.swatches?.cape]).toEqual(['midnight', undefined]);

      const withEmote = setFavoriteEmoteInMap(withSwatch, 'sly_fox', EMOTES[0].id);
      const unequipped = equipCosmeticInMap(withEmote, 'sly_fox', 'hat', null);
      expect([withEmote.sly_fox.favoriteEmoteId, unequipped.sly_fox.hat, unequipped.sly_fox.swatches?.hat, areLoadoutsEqual(resetCharacterLoadoutInMap(withEmote, 'sly_fox').sly_fox, createEmptyLoadout())])
        .toEqual([EMOTES[0].id, null, undefined, true]);
    });

    it('generates deterministic, non-empty free random loadouts via randomizeLoadoutForCharacter', () => {
      const makeSeededRng = (seed: number) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
      const catalog = { bySlot: COSMETICS_BY_SLOT, emotes: EMOTES };
      const [first, second] = [randomizeLoadoutForCharacter(catalog, makeSeededRng(42)), randomizeLoadoutForCharacter(catalog, makeSeededRng(42))];
      expect([areLoadoutsEqual(first, second), countEquippedCosmetics(first) >= 2, Boolean(first.favoriteEmoteId), countEquippedCosmetics(randomizeLoadoutForCharacter(catalog, () => 0.99)) >= 2]).toEqual([true, true, true, true]);
    });

    it('round-trips Co-op wire loadouts (incl. neck) and resolves renderer props (incl. eyeStyle) safely', () => {
      const loadout = { hat: HATS[0].id, eyewear: EYEWEAR[0].id, neck: NECKWEAR[0].id, outfit: OUTFITS[0].id, cape: CAPES[0].id, prop: PROPS[0].id, eyeStyle: 'plus_cross' as const, swatches: { hat: HATS[0].swatches?.[1]?.id } };
      const wire = serializeLoadoutForCoop(loadout);
      expect(wire).toEqual({ hat: HATS[0].id, eyewear: EYEWEAR[0].id, neck: NECKWEAR[0].id, outfit: OUTFITS[0].id, cape: CAPES[0].id, prop: PROPS[0].id, eyeStyle: 'plus_cross' });
      expect(parseCoopLoadout(wire)).toMatchObject({ hat: HATS[0].id, eyewear: EYEWEAR[0].id, neck: NECKWEAR[0].id });
      expect([parseCoopLoadout({}), parseCoopLoadout(null)]).toEqual([null, null]);

      const badSlot = resolveLoadoutForRenderer({ ...loadout, hat: EYEWEAR[0].id });
      expect([badSlot.equipped.hat, badSlot.equipped.eyewear?.id, badSlot.equipped.neck?.id, badSlot.eyeStyle]).toEqual([null, EYEWEAR[0].id, NECKWEAR[0].id, 'plus_cross']);
      const valid = resolveLoadoutForRenderer(loadout);
      expect([valid.equipped.hat?.id, valid.colorOverrides.hat]).toEqual([HATS[0].id, HATS[0].swatches?.[1]?.colors]);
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

      const reloaded = loadWardrobeMap();
      expect([reloaded.orange_tabby.hat, reloaded.orange_tabby.swatches?.hat, reloaded.axolotl.favoriteEmoteId, reloaded.sly_fox.hat])
        .toEqual([HATS[0].id, HATS[0].swatches?.[1]?.id, EMOTES[1].id, null]);
      expect(reloaded.panda).toMatchObject({ neck: NECKWEAR[0].id, eyeStyle: 'target_rings' });

      const beforeUnknown = WardrobeStorage.getAll();
      WardrobeStorage.equip('Junk Rat', 'hat', HATS[0].id);
      expect(WardrobeStorage.getAll()).toEqual(beforeUnknown);

      unsub(); listener.mockClear();
      WardrobeStorage.unequip('Orange Tabby', 'hat');
      expect([listener.mock.calls.length, WardrobeStorage.get('Orange Tabby').hat]).toEqual([0, null]);

      WardrobeStorage.resetCharacter('Panda');
      expect(WardrobeStorage.get('Panda')).toMatchObject({ neck: null, eyeStyle: 'default' });
      expect(WardrobeStorage.get('Axolotl').favoriteEmoteId).toBe(EMOTES[1].id);
      WardrobeStorage.resetAll();
      expect(WardrobeStorage.get('Axolotl').favoriteEmoteId).toBeNull();
    });

    it('migrates legacy persisted badger -> panda, pelican -> axolotl, and swapped 5-fighter wardrobe loadouts cleanly', () => {
      storage.set(WARDROBE_STORAGE_KEY, JSON.stringify({
        badger: { hat: 'explorer_cap', neck: 'explorer_neckerchief', eyeStyle: 'star_eyes' },
        pelican: { eyewear: EYEWEAR[0].id, favoriteEmoteId: EMOTES[0].id },
        cinder_drake: { hat: 'royal_crown' }, prism_frog: { neck: 'star_bandana' },
        mimic_octopus: { hat: 'tiny_green_fedora' }, storm_jellyfish: { hat: 'golden_halo' }, snap_viper: { eyewear: 'scholar_glasses' },
      }));
      const m = loadWardrobeMap();
      expect(m.panda).toMatchObject({ hat: 'explorer_cap', neck: 'explorer_neckerchief', eyeStyle: 'star_eyes' });
      expect(m.axolotl).toMatchObject({ eyewear: EYEWEAR[0].id, favoriteEmoteId: EMOTES[0].id });
      expect([m.ember_tiger.hat, m.plump_pig.neck, m.crafty_platypus.hat, m.chill_capybara.hat, m.sleepy_sloth.eyewear])
        .toEqual(['royal_crown', 'star_bandana', 'tiny_green_fedora', 'golden_halo', 'scholar_glasses']);

      storage.set(WARDROBE_STORAGE_KEY, JSON.stringify({ badger: { hat: 'explorer_cap' }, panda: { hat: 'propeller_beanie' } }));
      expect(loadWardrobeMap().panda.hat).toBe('propeller_beanie');
    });

    it('recovers cleanly from corrupted JSON in storage', () => {
      storage.set(WARDROBE_STORAGE_KEY, '{broken json!!!');
      const loaded = loadWardrobeMap();
      expect(loaded).toEqual(createDefaultWardrobeMap());
      saveWardrobeMap(equipCosmeticInMap(loaded, 'corgi', 'hat', HATS[2].id));
      expect(loadWardrobeMap().corgi.hat).toBe(HATS[2].id);
    });
  });

  describe('3. WardrobeProvider Context & Live FighterAvatar Integration', () => {
    it('syncs equip/unequip/eyeStyle/randomize/reset/modal state via WardrobeProvider and falls back outside provider', () => {
      const bare = renderHook(() => useCharacterLoadout('Sly Fox'));
      expect(bare.result.current.hat).toBeNull();
      bare.unmount();

      const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => <WardrobeProvider hasGlobalHost>{children}</WardrobeProvider>;
      const { result } = renderHook(() => useWardrobe(), { wrapper });
      expect([result.current.hasGlobalHost, result.current.isStoreOpen]).toEqual([true, false]);

      act(() => { result.current.openStyleStore('Sly Fox'); });
      expect([result.current.isStoreOpen, result.current.storeCharacter]).toEqual([true, 'sly_fox']);

      act(() => {
        result.current.equipCosmetic('Sly Fox', 'eyewear', EYEWEAR[0].id);
        result.current.equipCosmetic('Panda', 'hat', HATS[2].id);
        result.current.equipCosmetic('Panda', 'neck', NECKWEAR[0].id);
        result.current.setEyeStyle('Panda', 'sleepy_lids');
      });
      expect(result.current.getLoadout('Sly Fox').eyewear).toBe(EYEWEAR[0].id);
      expect(result.current.getLoadout('Panda')).toMatchObject({ hat: HATS[2].id, neck: NECKWEAR[0].id, eyeStyle: 'sleepy_lids' });

      act(() => { result.current.randomizeCharacter('Axolotl', { bySlot: COSMETICS_BY_SLOT, emotes: EMOTES }, () => 0.25); });
      expect(countEquippedCosmetics(result.current.getLoadout('Axolotl'))).toBeGreaterThanOrEqual(2);

      act(() => { result.current.unequipSlot('Sly Fox', 'eyewear'); result.current.resetCharacter('Axolotl'); result.current.closeStyleStore(); });
      expect([result.current.getLoadout('Sly Fox').eyewear, countEquippedCosmetics(result.current.getLoadout('Axolotl')), result.current.isStoreOpen]).toEqual([null, 0, false]);
    });

    it('renders FighterAvatar with WardrobeProvider cosmetics (incl. neck & eyeStyle) and respects loadoutOverride', () => {
      WardrobeStorage.equip('Sly Fox', 'hat', HATS[0].id);
      WardrobeStorage.equip('Sly Fox', 'neck', NECKWEAR[0].id);
      WardrobeStorage.setEyeStyle('Sly Fox', 'star_eyes');

      const view = render(<WardrobeProvider><FighterAvatar character="Sly Fox" size={96} animate={false} testID="fox-avatar" /></WardrobeProvider>);
      expect([Boolean(view.getByTestId('fox-avatar')), Boolean(view.getByTestId('fighter-skeletal-rig'))]).toEqual([true, true]);
      const dressedJson = JSON.stringify(view.toJSON());

      view.rerender(<WardrobeProvider><FighterAvatar character="Sly Fox" size={96} animate={false} loadoutOverride={createEmptyLoadout()} testID="fox-avatar" /></WardrobeProvider>);
      expect(dressedJson).not.toEqual(JSON.stringify(view.toJSON()));
      expect(WardrobeStorage.get('Sly Fox')).toMatchObject({ hat: HATS[0].id, neck: NECKWEAR[0].id, eyeStyle: 'star_eyes' });
      view.unmount();
    });

    it('wires new rich gameplay emotions (mistake_oops, counter_parry, shield_block, fired_up) via useFighterConductor', () => {
      let api!: ReturnType<typeof useFighterConductor>;
      const Harness: React.FC<{ isParryWindow?: boolean; hasShield?: boolean }> = ({ isParryWindow = false, hasShield = false }) => {
        api = useFighterConductor({ health: 3, maxHealth: 3, remainingTime: 40, score: 3, targetScore: 12, isActiveRound: true, isParryWindow, hasShield });
        return <View><Text testID="emotion">{api.emotion}</Text><Text testID="reaction-type">{api.reaction?.type ?? 'none'}</Text><Text testID="reaction-emotion">{api.reaction?.emotion ?? 'none'}</Text></View>;
      };
      const view = render(<Harness />);
      expect(view.getByTestId('emotion').props.children).toBe('neutral');
      for (const [trigger, type, emotion] of [
        [() => api.triggerMistake(), 'pain', 'mistake_oops'], [() => api.triggerParry(false), 'parry', 'counter_parry'],
        [() => api.triggerParry(true), 'perfect_parry', 'counter_parry'], [() => api.triggerBlock(), 'block', 'shield_block'],
      ] as const) {
        act(trigger);
        expect([view.getByTestId('reaction-type').props.children, view.getByTestId('reaction-emotion').props.children]).toEqual([type, emotion]);
      }
      view.rerender(<Harness isParryWindow hasShield />);
      expect(view.getByTestId('emotion').props.children).toBe('shield_block');
      view.unmount();
    });
  });

  describe('4. Free StyleStoreModal UI Flow (incl. Neck & Eyes Tabs)', () => {
    it('returns null when hidden and equips/swatches/neck/eyes/randomizes/resets/emotes cleanly when visible', () => {
      const onClose = jest.fn();
      const hidden = render(wrap(<StyleStoreModal visible={false} onClose={onClose} />));
      expect(hidden.queryByTestId('style-store-modal')).toBeNull();
      hidden.unmount();

      const view = render(wrap(<StyleStoreModal visible onClose={onClose} initialCharacter="orange_tabby" unlockedFighters={['Orange Tabby', 'Panda']} />));
      expect([Boolean(view.getByTestId('style-store-modal')), Boolean(view.getByTestId('style-store-free-banner')), Boolean(view.getByText('EARN BY PLAYING')), Boolean(view.getByText('0/6 WORN'))]).toEqual([true, true, true, true]);

      const firstHat = HATS[0];
      press(view, `style-store-item-${firstHat.id}`);
      expect([WardrobeStorage.get('orange_tabby').hat, Boolean(view.getByText('1/6 WORN')), Boolean(view.getByTestId('style-store-swatch-bar'))]).toEqual([firstHat.id, true, true]);
      const altSwatch = firstHat.swatches?.[1];
      if (altSwatch) { press(view, `style-store-swatch-${altSwatch.id}`); expect(WardrobeStorage.get('orange_tabby').swatches?.hat).toBe(altSwatch.id); }

      press(view, 'style-store-char-panda');
      expect(view.getByText('0/6 WORN')).toBeTruthy();
      press(view, 'style-store-tab-neck', `style-store-item-${NECKWEAR[0].id}`);
      expect([WardrobeStorage.get('panda').neck, Boolean(view.getByText('1/6 WORN')), WardrobeStorage.get('orange_tabby').hat]).toEqual([NECKWEAR[0].id, true, firstHat.id]);

      press(view, 'style-store-tab-eyes', 'style-store-eye-spiral_swirl');
      expect(WardrobeStorage.get('panda').eyeStyle).toBe('spiral_swirl');
      press(view, 'style-store-eye-default', 'style-store-quick-emotion-mistake_oops');
      expect([WardrobeStorage.get('panda').eyeStyle, Boolean(view.getByText(/Oops! Mistake/))]).toEqual(['default', true]);

      press(view, 'style-store-tab-emotes', `style-store-emote-${EMOTES[0].id}`);
      expect(view.getByTestId('style-store-stop-emote')).toBeTruthy();
      press(view, `style-store-emote-fav-${EMOTES[0].id}`, 'style-store-stop-emote');
      expect([WardrobeStorage.get('panda').favoriteEmoteId, view.queryByTestId('style-store-stop-emote')]).toEqual([EMOTES[0].id, null]);

      press(view, 'style-store-hero-tap', 'style-store-surprise');
      expect(countEquippedCosmetics(WardrobeStorage.get('panda'))).toBeGreaterThanOrEqual(2);
      press(view, 'style-store-reset');
      expect([countEquippedCosmetics(WardrobeStorage.get('panda')), Boolean(view.getByText('0/6 WORN'))]).toEqual([0, true]);
      press(view, 'style-store-close');
      expect(onClose).toHaveBeenCalledTimes(1);
      view.unmount();
    });
  });
});
