/**
 * Tests for 191/191 Wardrobe Asset Distribution, batched Adventure weapon level-ups,
 * batched live-equip Wardrobe unlocks (`UnlockReveal`, `WardrobeUnlockModal`, `WardrobeUnlockView`),
 * and playtest cosmetic regressions.
 */
import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { wornOf } from '@/heroes/wardrobe';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { MOCHI_INK } from '@/rig/mannequin';
import { COSMETICS,COSMETICS_BY_ID,getCosmeticSwatchOptions } from '@/rig/cosmetics';
import { EYEWEAR_BY_ID } from '@/rig/cosmetics/eyewear';
import { SkeletalRigRenderer } from '@/rig';
import { formatWardrobeUnlockHint,getWardrobeUnlockSource } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { wrapWardrobe as wrap } from './testUtils/audioFxTestHarness';

const mockSfx = jest.fn();
const mockCue = jest.fn();
const mockAudition = jest.fn();
const mockAuditionEvolution = jest.fn();

jest.mock('@/audio', () => ({
  sfx: (...a: unknown[]) => mockSfx(...a),
  band: { inFight: false, cue: (...a: unknown[]) => mockCue(...a), audition: (...a: unknown[]) => mockAudition(...a), auditionEvolution: (...a: unknown[]) => mockAuditionEvolution(...a) },
  music: { play: jest.fn(), stop: jest.fn() }, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn(),
}));
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn() }));
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

const noop = () => {};
const press = (v: ReturnType<typeof render>, ...ids: string[]) => { for (const id of ids) fireEvent.press(v.getByTestId(id)); };

describe('Wardrobe Asset Distribution & Batched Adventure Unlock Screens', () => {
  beforeEach(() => { WardrobeStorage.resetAll(); mockSfx.mockClear(); mockCue.mockClear(); mockAudition.mockClear(); mockAuditionEvolution.mockClear(); });
  afterEach(() => { WardrobeStorage.resetAll(); });

  describe('1. Complete 191/191 Wardrobe Asset Distribution & Storage Persistence', () => {

    it('gates locked cosmetics in StyleStoreModal with clear unlock hints and restricts Surprise Me! to unlocked items', () => {
      const view = render(wrap(<StyleStoreModal visible onClose={noop} initialCharacter="orange_tabby" />));
      expect([Boolean(view.getByTestId('style-store-unlock-count')), Boolean(view.getByText('13/191')), Boolean(view.getByTestId('style-store-locked-royal_crown'))]).toEqual([true, true, true]);
      press(view, 'style-store-item-royal_crown');
      const royalCrownHint = formatWardrobeUnlockHint(getWardrobeUnlockSource('cosmetic:royal_crown'));
      expect([
        WardrobeStorage.get('orange_tabby').hat,
        Boolean(view.getByText(new RegExp(royalCrownHint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))),
      ]).toEqual([null, true]);

      press(view, 'style-store-surprise');
      const lo = WardrobeStorage.get('orange_tabby');
      for (const slot of ['hat', 'eyewear', 'outfit', 'cape', 'prop'] as const) if (lo[slot]) expect(WardrobeStorage.isCosmeticUnlocked(lo[slot]!)).toBe(true);
      view.unmount();
    });
  });

  describe('4. Playtest Cosmetic Regressions (Sprout Leaf swatches, Tangerine unequip, Cozy Dots preview, NEW badges)', () => {
    it('deduplicates Sprout Leaf and every cosmetic swatch so no item shows two identical color swatches', () => {
      const sproutOpts = getCosmeticSwatchOptions(COSMETICS_BY_ID.sprout_leaf);
      expect([sproutOpts.length, new Set(sproutOpts.map(o => o.colors.primary.toLowerCase())).size]).toEqual([4, 4]);
      for (const item of COSMETICS) {
        const opts = getCosmeticSwatchOptions(item);
        expect(new Set(opts.map(o => `${o.colors.primary}|${o.colors.secondary}|${o.colors.accent}`.toLowerCase())).size).toBe(opts.length);
      }
    });

    it('tracks newly unlocked items with NEW badges in StyleStoreModal and clears NEW upon equip', () => {
      expect(WardrobeStorage.getUnseenAssets().size).toBe(0);
      WardrobeStorage.unlockAssets(['cosmetic:bunny_ears_headband']);
      expect(WardrobeStorage.isAssetNew('cosmetic:bunny_ears_headband')).toBe(true);
      const view = render(wrap(<StyleStoreModal visible onClose={noop} initialCharacter="orange_tabby" />));
      for (const id of ['style-store-group-outfit', 'style-store-group-style', 'style-store-new-banner', 'style-store-tab-new-hat', 'style-store-new-bunny_ears_headband']) expect(view.getByTestId(id)).toBeTruthy();
      press(view, 'style-store-item-bunny_ears_headband');
      expect([WardrobeStorage.isAssetNew('cosmetic:bunny_ears_headband'), view.queryByTestId('style-store-new-bunny_ears_headband'), view.queryByTestId('style-store-new-banner')]).toEqual([false, null, null]);
      view.unmount();
    });

    it('supports WardrobeStorage.unlockAssets({ silent: true }) for quiet startup backfills without flooding NEW badges', () => {
      expect(WardrobeStorage.unlockAssets(['cosmetic:clover_leaf_collar', 'eye:cozy_dots'], { silent: true })).toEqual(['cosmetic:clover_leaf_collar', 'eye:cozy_dots']);
      expect([
        WardrobeStorage.isCosmeticUnlocked('clover_leaf_collar'), WardrobeStorage.isEyeStyleUnlocked('cozy_dots'),
        WardrobeStorage.isAssetNew('cosmetic:clover_leaf_collar'), WardrobeStorage.isAssetNew('eye:cozy_dots'), WardrobeStorage.getUnseenAssets().size,
      ]).toEqual([true, true, false, false, 0]);
    });

    it('uses MOCHI_INK for Ember Tiger iris, and hides the eyes behind dark glasses but not clear ones', () => {
      expect(CHARACTERS_BY_ID.ember_tiger.palette.iris).toBe(MOCHI_INK);
      const sun = EYEWEAR_BY_ID.sunbeam_shades;
      expect([EYEWEAR_BY_ID.cool_shades, sun, EYEWEAR_BY_ID.scholar_glasses].map((i) => wornOf(i)?.hidesEyes)).toEqual([true, true, false]);
      const withSunbeam = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.plump_pig} equipped={{ eyewear: sun }} eyeStyle="googly_wide" size={120} animate={false} />);
      const withGecko = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.plump_pig} equipped={{ eyewear: EYEWEAR_BY_ID.gecko_goggles }} eyeStyle="googly_wide" size={120} animate={false} />);
      expect(JSON.stringify(withSunbeam.toJSON())).not.toEqual(JSON.stringify(withGecko.toJSON()));
      withSunbeam.unmount(); withGecko.unmount();
    });

    it('discreetly locks unrescued fighters in StyleStoreModal switcher and blocks locked emotes', () => {
      const view = render(wrap(<StyleStoreModal visible onClose={noop} initialCharacter="orange_tabby" />));
      expect([view.queryByTestId('style-store-char-locked-orange_tabby'), Boolean(view.getByTestId('style-store-char-locked-monkey'))]).toEqual([null, true]);
      press(view, 'style-store-tab-emotes');
      expect(WardrobeStorage.isEmoteUnlocked('counter_stance')).toBe(false);
      press(view, 'style-store-emote-counter_stance');
      expect(view.queryByTestId('style-store-stop-emote')).toBeNull();
      view.unmount();
    });
  });
});
