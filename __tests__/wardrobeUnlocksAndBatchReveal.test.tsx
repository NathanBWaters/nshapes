/**
 * Tests for 191/191 Wardrobe Asset Distribution, batched Adventure weapon level-ups,
 * batched live-equip Wardrobe unlocks (`UnlockReveal`, `WardrobeUnlockModal`, `WardrobeUnlockView`),
 * and playtest cosmetic regressions.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import UnlockReveal, { groupUnlockSteps } from '@/adventure/components/UnlockReveal';
import { WardrobeUnlockModal } from '@/components/wardrobe/WardrobeUnlockModal';
import { WardrobeUnlockView } from '@/components/wardrobe/WardrobeUnlockView';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { COACH_KEYS, applyLevelResult, createMaxedSave, createNewSave, createSaveBefore, markCoachMarkSeen, type Unlock } from '@/adventure/progress';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { MOCHI_INK } from '@/rig/mannequin';
import { COSMETICS, COSMETICS_BY_ID, getCosmeticSwatchOptions } from '@/rig/cosmetics';
import { EYEWEAR_BY_ID } from '@/rig/cosmetics/eyewear';
import { SkeletalRigRenderer } from '@/rig';
import {
  ALL_WARDROBE_ASSET_KEYS, EARLY_CAMPAIGN_COSMETIC_PAIRS, STARTER_WARDROBE_ASSET_KEYS,
  WARDROBE_UNLOCK_RULES, cosmeticsForAdventureStar, evaluateSpireWardrobeUnlocks, formatWardrobeUnlockHint,
  getWardrobeUnlockSource, parseWardrobeAssetKey, type WardrobeAssetKey,
} from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { collectAllText, wrapWardrobe as wrap } from './testUtils/audioFxTestHarness';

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
const renderReveal = (unlocks: Unlock[], save: ReturnType<typeof createNewSave>, onDone: () => void = noop) =>
  render(wrap(<UnlockReveal unlocks={unlocks} save={save} onUseFighter={noop} onEquipCharm={noop} onDone={onDone} />));
const renderUnlockView = (assetKeys: readonly WardrobeAssetKey[], character: 'Orange Tabby' = 'Orange Tabby') =>
  render(wrap(<WardrobeUnlockView assetKeys={assetKeys} character={character} />));

describe('Wardrobe Asset Distribution & Batched Adventure Unlock Screens', () => {
  beforeEach(() => { WardrobeStorage.resetAll(); mockSfx.mockClear(); mockCue.mockClear(); mockAudition.mockClear(); mockAuditionEvolution.mockClear(); });
  afterEach(() => { WardrobeStorage.resetAll(); });

  describe('1. Complete 191/191 Wardrobe Asset Distribution & Storage Persistence', () => {
    it('accounts for 100% of cosmetics (173), eye styles (10), and emotes (8) with zero duplicates or orphans', () => {
      expect(ALL_WARDROBE_ASSET_KEYS.length).toBe(191);
      const seen = new Set<string>();
      const levelById = new Map(LEVELS.map(l => [l.id, l]));
      for (const k of STARTER_WARDROBE_ASSET_KEYS) {
        expect([seen.has(k), parseWardrobeAssetKey(k) !== null]).toEqual([false, true]);
        seen.add(k);
      }
      for (const rule of WARDROBE_UNLOCK_RULES) {
        expect([seen.has(rule.key), parseWardrobeAssetKey(rule.key) !== null]).toEqual([false, true]);
        seen.add(rule.key);
        if (rule.source.kind === 'adventure_star') expect(levelById.get(rule.source.levelId)?.name).toBe(rule.source.levelName);
      }
      expect(seen.size).toBe(ALL_WARDROBE_ASSET_KEYS.length);
      for (const k of ALL_WARDROBE_ASSET_KEYS) expect(seen.has(k)).toBe(true);
    });

    it('awards 5 early-campaign alien cosmetic sets across Levels 1-1 through 1-5 with zero slot collisions and never duplicates on replay', () => {
      expect(EARLY_CAMPAIGN_COSMETIC_PAIRS).toHaveLength(5);
      for (const drop of EARLY_CAMPAIGN_COSMETIC_PAIRS) {
        expect([drop.cosmeticIds.length >= 2, new Set(drop.slots).size]).toEqual([true, drop.slots.length]);
        drop.cosmeticIds.forEach((id, i) => expect(COSMETICS_BY_ID[id]?.slot).toBe(drop.slots[i]));
        expect([1, 2, 3].flatMap(s => cosmeticsForAdventureStar(drop.levelId, s as 1 | 2 | 3)).filter(k => k.startsWith('cosmetic:'))).toEqual(drop.assetKeys);
      }
      const res11 = applyLevelResult(createNewSave(), getLevel('1-1'), 3, 20);
      expect(res11.unlocks.filter(u => u.kind === 'cosmetic').map(u => u.id)).toEqual(['cosmetic:antennae_bobble_band', 'cosmetic:wooden_spoon_scepter', 'cosmetic:pajama_cape_blanket']);
      expect(res11.unlocks.some(u => u.kind === 'weapon' && u.id === 'blast-powder')).toBe(true);

      const res12 = applyLevelResult(res11.save, getLevel('1-2'), 3, 20);
      const expected12 = ['cosmetic:blast_powder_belt', 'cosmetic:pinata_confetti_pack', 'eye:cozy_dots'];
      expect(res12.unlocks.filter(u => u.kind === 'cosmetic').map(u => u.id)).toEqual(expected12);
      expect(res12.save.unlockedCosmetics).toEqual(expect.arrayContaining(expected12));
      expect(applyLevelResult(res12.save, getLevel('1-2'), 3, 20).unlocks.filter(u => u.kind === 'cosmetic')).toEqual([]);
    });

    it('evaluates Starfall Summit cosmetic milestones (including former Free Play rewards) and persists unlocks idempotently', () => {
      expect(evaluateSpireWardrobeUnlocks({ clearedAct1Boss: true })).toEqual(['cosmetic:star_backpack', 'eye:target_rings', 'eye:googly_wide', 'emote:dramatic_oops']);
      expect(evaluateSpireWardrobeUnlocks({ wonClimb: true })).toEqual(expect.arrayContaining(['cosmetic:champion_trophy', 'cosmetic:tiny_top_hat', 'cosmetic:dapper_tuxedo']));
      expect(evaluateSpireWardrobeUnlocks({ highestAscensionCleared: 1 })).toEqual(expect.arrayContaining(['cosmetic:cyber_visor', 'emote:counter_stance']));
      expect(evaluateSpireWardrobeUnlocks({ completedDaily: true })).toEqual(['emote:cool_shades_flex', 'cosmetic:pixel_shades']);

      expect(WardrobeStorage.isCosmeticUnlocked('royal_crown')).toBe(false);
      expect(WardrobeStorage.unlockAssets(['cosmetic:royal_crown', 'cosmetic:propeller_beanie'])).toEqual(['cosmetic:royal_crown']);
      expect([WardrobeStorage.isCosmeticUnlocked('royal_crown'), WardrobeStorage.unlockAssets(['cosmetic:royal_crown'])]).toEqual([true, []]);
    });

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

  describe('2. Batched Adventure Level-Ups vs. Individual New Weapons & Evolutions', () => {
    it('groups all weapon level-ups into 1 step (merging same-weapon multi-levels) and all cosmetics into 1 step while keeping new weapons & evolutions individual', () => {
      const [evoA] = evolutionsForWeapon('blast-powder');
      const queue: Unlock[] = [
        { kind: 'weapon', id: 'twin-seed', star: 1, firstWeapon: false },
        { kind: 'weapon', id: 'flint-spark', star: 1, firstWeapon: false, level: 2, fromLevel: 1 },
        { kind: 'evolution', id: evoA.id, weaponId: 'blast-powder', star: 2, firstEvolution: true },
        { kind: 'weapon', id: 'blast-powder', star: 2, firstWeapon: false, level: 3, fromLevel: 2 },
        { kind: 'weapon', id: 'flint-spark', star: 3, firstWeapon: false, level: 3, fromLevel: 2 },
        { kind: 'cosmetic', id: 'cosmetic:wizard_hat', star: 1 },
        { kind: 'cosmetic', id: 'cosmetic:wizard_robe', star: 1 },
      ];
      expect(groupUnlockSteps(queue)).toEqual([
        { kind: 'single', unlock: queue[0] },
        { kind: 'weapon_level_ups', stars: [1, 2, 3], items: [{ weaponId: 'flint-spark', fromLevel: 1, toLevel: 3, stars: [1, 3] }, { weaponId: 'blast-powder', fromLevel: 2, toLevel: 3, stars: [2] }] },
        { kind: 'single', unlock: queue[2] },
        { kind: 'cosmetics', stars: [1], assetKeys: ['cosmetic:wizard_hat', 'cosmetic:wizard_robe'] },
      ]);
    });

    it('renders all Adventure weapon level-ups on ONE screen with crystal-clear Level X -> Level Y stat changes', () => {
      jest.useFakeTimers();
      try {
        const onDone = jest.fn();
        const view = renderReveal([
          { kind: 'weapon', id: 'blast-powder', star: 1, firstWeapon: false, level: 2, fromLevel: 1 },
          { kind: 'weapon', id: 'flint-spark', star: 2, firstWeapon: false, level: 2, fromLevel: 1 },
          { kind: 'weapon', id: 'snowball', star: 3, firstWeapon: false, level: 2, fromLevel: 1 },
        ], createSaveBefore('3-1'), onDone);

        expect([view.queryByTestId('unlock-reveal'), view.queryByTestId('unlock-claim-all'), Boolean(view.getByText('3 Weapons Leveled Up!'))]).toEqual([null, null, true]);
        for (const id of ['unlock-batched-level-ups', 'unlock-levelup-card-blast-powder', 'unlock-levelup-card-flint-spark', 'unlock-levelup-card-snowball']) expect(view.getByTestId(id)).toBeTruthy();
        const copy = collectAllText(view.toJSON()).join(' ');
        expect(copy.includes('Level 1 → Level 2') && copy.includes('→')).toBe(true);
        expect(mockCue).toHaveBeenCalledWith('levelUp');

        press(view, 'unlock-primary');
        act(() => { jest.advanceTimersByTime(500); });
        expect(onDone).toHaveBeenCalledTimes(1);
        view.unmount();
      } finally { jest.clearAllTimers(); jest.useRealTimers(); }
    });
  });

  describe('3. Batched Live-Equip Wardrobe Reveal Screen (Adventure + Standalone Summit/Free Play Modal)', () => {
    it('batches multiple unlocked cosmetics in UnlockReveal and immediately equips them onto the active fighter', () => {
      WardrobeStorage.unlockAssets(['cosmetic:wizard_hat', 'cosmetic:wizard_robe', 'eye:cozy_dots']);
      const view = renderReveal([
        { kind: 'cosmetic', id: 'cosmetic:wizard_hat', star: 1 },
        { kind: 'cosmetic', id: 'cosmetic:wizard_robe', star: 1 },
        { kind: 'cosmetic', id: 'eye:cozy_dots', star: 3 },
      ], { ...createNewSave(), selectedFighter: 'Corgi' });

      expect([Boolean(view.getByText('3 New Looks Unlocked!')), Boolean(view.getByTestId('unlock-batched-cosmetics')), Boolean(view.getByText('Wearing on Corgi'))]).toEqual([true, true, true]);
      press(view, 'wardrobe-unlock-card-wizard_hat');
      expect(WardrobeStorage.get('Corgi').hat).toBe('wizard_hat');
      press(view, 'wardrobe-unlock-equip-all');
      expect(WardrobeStorage.get('Corgi')).toMatchObject({ hat: 'wizard_hat', outfit: 'wizard_robe', eyeStyle: 'cozy_dots' });
      expect(view.getByText('All Equipped ✓')).toBeTruthy();
      view.unmount();
    });

    it('renders standalone WardrobeUnlockModal for Starfall Summit multi-asset drops with immediate Equip All', () => {
      const assets = ['cosmetic:champion_trophy', 'cosmetic:tiny_top_hat', 'cosmetic:dapper_tuxedo'] as const;
      WardrobeStorage.unlockAssets(assets);
      const onClose = jest.fn();
      const view = render(wrap(<WardrobeUnlockModal visible assetKeys={assets} character="Axolotl" eyebrow="STARFALL SUMMIT VICTORY" onClose={onClose} />));
      expect([Boolean(view.getByTestId('wardrobe-unlock-modal')), Boolean(view.getByText('STARFALL SUMMIT VICTORY')), Boolean(view.getByText('3 New Looks Unlocked!')), Boolean(view.getByText('Wearing on Axolotl'))]).toEqual([true, true, true, true]);
      press(view, 'wardrobe-unlock-equip-all');
      expect(WardrobeStorage.get('Axolotl')).toMatchObject({ prop: 'champion_trophy', hat: 'tiny_top_hat', outfit: 'dapper_tuxedo' });
      press(view, 'wardrobe-unlock-continue');
      expect(onClose).toHaveBeenCalledTimes(1);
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

    it('restores previously worn Sprout Leaf (with swatch) when trying on & unequipping Perched Tangerine in WardrobeUnlockView', () => {
      WardrobeStorage.unlockAssets(['cosmetic:sprout_leaf', 'cosmetic:perched_tangerine']);
      WardrobeStorage.equip('Orange Tabby', 'hat', 'sprout_leaf', 'autumn_maple');
      expect(WardrobeStorage.get('Orange Tabby')).toMatchObject({ hat: 'sprout_leaf', swatches: { hat: 'autumn_maple' } });
      const view = renderUnlockView(['cosmetic:perched_tangerine']);
      press(view, 'wardrobe-unlock-card-perched_tangerine');
      expect(WardrobeStorage.get('Orange Tabby').hat).toBe('perched_tangerine');
      press(view, 'wardrobe-unlock-card-perched_tangerine');
      expect(WardrobeStorage.get('Orange Tabby')).toMatchObject({ hat: 'sprout_leaf', swatches: { hat: 'autumn_maple' } });
      expect(view.getByText(/Restored Sprout Leaf/)).toBeTruthy();
      view.unmount();
    });

    it('shows Cozy Dots immediately in WardrobeUnlockView without forcing closed smiling victory eyes', () => {
      WardrobeStorage.unlockAssets(['eye:cozy_dots']);
      const view = renderUnlockView(['eye:cozy_dots']);
      press(view, 'wardrobe-unlock-card-cozy_dots');
      expect([WardrobeStorage.get('Orange Tabby').eyeStyle, Boolean(view.getByText(/Cozy Dots eyes equipped/))]).toEqual(['cozy_dots', true]);
      view.unmount();
    });

    it('shows a Pick-1 choice header for 1-1 same-slot pairs instead of Equip All', () => {
      const pair = ['cosmetic:bunny_ears_headband', 'cosmetic:sleepy_nightcap'] as const;
      WardrobeStorage.unlockAssets(pair);
      const view = renderUnlockView(pair);
      expect([view.queryByTestId('wardrobe-unlock-equip-all'), Boolean(view.getByTestId('wardrobe-unlock-same-slot-badge'))]).toEqual([null, true]);
      press(view, 'wardrobe-unlock-card-bunny_ears_headband');
      expect(WardrobeStorage.get('Orange Tabby').hat).toBe('bunny_ears_headband');
      press(view, 'wardrobe-unlock-card-sleepy_nightcap');
      expect(WardrobeStorage.get('Orange Tabby').hat).toBe('sleepy_nightcap');
      view.unmount();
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

    it('keeps Pick-1 badge on 1-2..1-5 first-clear 3-star reveals (2 same-slot + 1 bonus) and never clobbers choice A with choice B on Equip All', () => {
      const trio = ['cosmetic:clover_leaf_collar', 'cosmetic:prickle_quill_scarf', 'eye:cozy_dots'] as const;
      WardrobeStorage.unlockAssets(trio);
      const view = renderUnlockView(trio);
      expect([Boolean(view.getByTestId('wardrobe-unlock-same-slot-badge')), Boolean(view.getByText('Pick 1 Neckwear')), Boolean(view.getByTestId('wardrobe-unlock-equip-all'))]).toEqual([true, true, true]);
      press(view, 'wardrobe-unlock-card-clover_leaf_collar');
      expect([WardrobeStorage.get('Orange Tabby').neck, Boolean(view.getByText('Picked ✓'))]).toEqual(['clover_leaf_collar', true]);
      press(view, 'wardrobe-unlock-equip-all');
      expect(WardrobeStorage.get('Orange Tabby')).toMatchObject({ neck: 'clover_leaf_collar', eyeStyle: 'cozy_dots' });
      expect([WardrobeStorage.isAssetNew('cosmetic:prickle_quill_scarf'), view.queryByText(/Equipped all 3/)]).toEqual([true, null]);
      view.unmount();

      WardrobeStorage.resetCharacter('Orange Tabby');
      const view2 = renderUnlockView(trio);
      press(view2, 'wardrobe-unlock-equip-all');
      expect(WardrobeStorage.get('Orange Tabby')).toMatchObject({ neck: 'clover_leaf_collar', eyeStyle: 'cozy_dots' });
      view2.unmount();
    });

    it('uses MOCHI_INK for Ember Tiger iris, masks eyes under sunbeam_shades, and aligns raisedEyes lens glints', () => {
      expect(CHARACTERS_BY_ID.ember_tiger.palette.iris).toBe(MOCHI_INK);
      const { sockets } = CHARACTERS_BY_ID.orange_tabby;
      const [cool, sun] = [EYEWEAR_BY_ID.cool_shades, EYEWEAR_BY_ID.sunbeam_shades];
      expect(cool.renderAnimated!(sockets, cool.defaultColors, 'orange_tabby').length > 0 && sun.renderAnimated!(sockets, sun.defaultColors, 'orange_tabby').length > 0).toBe(true);
      expect(cool.animatedAnchor!(sockets).y).toBeCloseTo(sockets.eyes.y - 1.65 + 1.1, 2);
      expect(sun.animatedAnchor!(sockets).y).toBeCloseTo(sockets.eyes.y - 1.3 + 0.8, 2);
      const withSunbeam = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.plump_pig} equipped={{ eyewear: sun }} eyeStyle="googly_wide" size={120} animate={false} />);
      const withGecko = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.plump_pig} equipped={{ eyewear: EYEWEAR_BY_ID.gecko_goggles }} eyeStyle="googly_wide" size={120} animate={false} />);
      expect(JSON.stringify(withSunbeam.toJSON())).not.toEqual(JSON.stringify(withGecko.toJSON()));
      withSunbeam.unmount(); withGecko.unmount();
    });

    it('discreetly locks unrescued fighters in StyleStoreModal switcher and blocks locked emotes', () => {
      const view = render(wrap(<StyleStoreModal visible onClose={noop} initialCharacter="orange_tabby" />));
      expect([view.queryByTestId('style-store-char-locked-orange_tabby'), Boolean(view.getByTestId('style-store-char-locked-panda'))]).toEqual([null, true]);
      press(view, 'style-store-tab-emotes');
      expect(WardrobeStorage.isEmoteUnlocked('counter_stance')).toBe(false);
      press(view, 'style-store-emote-counter_stance');
      expect(view.queryByTestId('style-store-stop-emote')).toBeNull();
      view.unmount();
    });

    it('shows the "Just for fun!" cosmetic mini-tutorial on a player’s first cosmetic unlock and marks COACH_KEYS.firstCosmeticFun seen', () => {
      expect(COACH_KEYS.firstCosmeticFun).toBe('wardrobe:first_cosmetic_fun');
      expect(createMaxedSave().seenCoachMarks).toContain(COACH_KEYS.firstCosmeticFun);

      WardrobeStorage.unlockAssets(['cosmetic:wizard_hat']);
      const onCoachMarkSeen = jest.fn();
      const firstView = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'cosmetic', id: 'cosmetic:wizard_hat', star: 1 }]}
            save={createNewSave()}
            onUseFighter={noop}
            onEquipCharm={noop}
            onCoachMarkSeen={onCoachMarkSeen}
            onDone={noop}
          />
        )
      );
      expect(firstView.getByTestId('wardrobe-cosmetic-only-badge')).toBeTruthy();
      expect(firstView.getByTestId('wardrobe-first-cosmetic-callout')).toBeTruthy();
      expect(firstView.getByText('Just for fun!')).toBeTruthy();
      expect(firstView.getByText(/purely cosmetic \(no combat stats\)/i)).toBeTruthy();
      expect(onCoachMarkSeen).toHaveBeenCalledWith(COACH_KEYS.firstCosmeticFun);
      firstView.unmount();

      // Once seen, subsequent cosmetic unlocks still show the subtle badge but NOT the first-time callout
      const seenSave = markCoachMarkSeen(createNewSave(), COACH_KEYS.firstCosmeticFun);
      const onSeenAgain = jest.fn();
      const repeatView = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'cosmetic', id: 'cosmetic:wizard_hat', star: 1 }]}
            save={seenSave}
            onUseFighter={noop}
            onEquipCharm={noop}
            onCoachMarkSeen={onSeenAgain}
            onDone={noop}
          />
        )
      );
      expect(repeatView.getByTestId('wardrobe-cosmetic-only-badge')).toBeTruthy();
      expect(repeatView.queryByTestId('wardrobe-first-cosmetic-callout')).toBeNull();
      expect(onSeenAgain).not.toHaveBeenCalled();
      repeatView.unmount();
    });
  });
});
