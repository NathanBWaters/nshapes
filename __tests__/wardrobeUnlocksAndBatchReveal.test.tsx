/**
 * Comprehensive tests for:
 *  1. Complete 68/68 Wardrobe Asset Distribution across Adventure Mode,
 *     Starfall Summit, and Free Play (zero orphans, zero duplicates).
 *  2. Batched Adventure Weapon Level-Ups screen (1 screen for all level-ups,
 *     crystal-clear before -> after stat diffs) vs. individual milestone
 *     screens for brand-new weapons & evolutions.
 *  3. Batched Live-Equip Wardrobe Unlock screen (`UnlockReveal` + standalone
 *     `WardrobeUnlockModal`) with immediate 1-tap equip, Equip All, and live
 *     WardrobeStorage persistence.
 */
import React from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render } from '@testing-library/react-native';
import UnlockReveal, { groupUnlockSteps } from '@/adventure/components/UnlockReveal';
import { WardrobeUnlockModal } from '@/components/wardrobe/WardrobeUnlockModal';
import { WardrobeUnlockView } from '@/components/wardrobe/WardrobeUnlockView';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeProvider } from '@/context/WardrobeContext';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { applyLevelResult, createNewSave, createSaveBefore, type Unlock } from '@/adventure/progress';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { MOCHI_INK } from '@/rig/mannequin';
import { COSMETICS, COSMETICS_BY_ID, getCosmeticSwatchOptions } from '@/rig/cosmetics';
import { EYEWEAR_BY_ID } from '@/rig/cosmetics/eyewear';
import { SkeletalRigRenderer } from '@/rig';
import {
  ALL_WARDROBE_ASSET_KEYS,
  EARLY_CAMPAIGN_COSMETIC_PAIRS,
  STARTER_WARDROBE_ASSET_KEYS,
  WARDROBE_UNLOCK_RULES,
  cosmeticsForAdventureStar,
  evaluateSpireWardrobeUnlocks,
  parseWardrobeAssetKey,
} from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';

const mockSfx = jest.fn();
const mockCue = jest.fn();
const mockAudition = jest.fn();
const mockAuditionEvolution = jest.fn();

jest.mock('@/audio', () => ({
  sfx: (...args: unknown[]) => mockSfx(...args),
  band: {
    inFight: false,
    cue: (...args: unknown[]) => mockCue(...args),
    audition: (...args: unknown[]) => mockAudition(...args),
    auditionEvolution: (...args: unknown[]) => mockAuditionEvolution(...args),
  },
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));

jest.mock('@/utils/haptics', () => ({
  triggerHaptic: jest.fn(),
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View, Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) =>
      ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` }, ReactActual.createElement(Text, null, name)),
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

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>
    <WardrobeProvider>{node}</WardrobeProvider>
  </SafeAreaProvider>
);

function collectAllText(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === 'string' || typeof node === 'number') {
    const s = String(node).trim();
    if (s) out.push(s);
    return out;
  }
  if (Array.isArray(node)) {
    for (const c of node) collectAllText(c, out);
    return out;
  }
  if (typeof node === 'object') {
    const obj = node as { children?: unknown[] };
    if (obj.children) collectAllText(obj.children, out);
  }
  return out;
}

describe('Wardrobe Asset Distribution & Batched Adventure Unlock Screens', () => {
  beforeEach(() => {
    WardrobeStorage.resetAll();
    mockSfx.mockClear();
    mockCue.mockClear();
    mockAudition.mockClear();
    mockAuditionEvolution.mockClear();
  });

  afterEach(() => {
    WardrobeStorage.resetAll();
  });

  describe('1. Complete 167/167 Wardrobe Asset Distribution & Storage Persistence', () => {
    it('accounts for 100% of cosmetics (149), eye styles (10), and emotes (8) with zero duplicates or orphans', () => {
      expect(ALL_WARDROBE_ASSET_KEYS.length).toBe(167);
      const seen = new Set<string>();
      const levelById = new Map(LEVELS.map(l => [l.id, l]));

      for (const k of STARTER_WARDROBE_ASSET_KEYS) {
        expect(seen.has(k)).toBe(false);
        expect(parseWardrobeAssetKey(k)).not.toBeNull();
        seen.add(k);
      }
      for (const rule of WARDROBE_UNLOCK_RULES) {
        expect(seen.has(rule.key)).toBe(false);
        expect(parseWardrobeAssetKey(rule.key)).not.toBeNull();
        seen.add(rule.key);
        if (rule.source.kind === 'adventure_star') {
          const lvl = levelById.get(rule.source.levelId);
          expect(lvl).toBeDefined();
          expect(lvl!.name).toBe(rule.source.levelName);
        }
      }

      expect(seen.size).toBe(ALL_WARDROBE_ASSET_KEYS.length);
      for (const k of ALL_WARDROBE_ASSET_KEYS) {
        expect(seen.has(k)).toBe(true);
      }
    });

    it('awards 5 early-campaign alien cosmetic sets across Levels 1-1 through 1-5 with zero slot collisions and never duplicates on replay', () => {
      expect(EARLY_CAMPAIGN_COSMETIC_PAIRS).toHaveLength(5);
      for (const drop of EARLY_CAMPAIGN_COSMETIC_PAIRS) {
        expect(drop.cosmeticIds.length).toBeGreaterThanOrEqual(2);
        const defs = drop.cosmeticIds.map(id => COSMETICS_BY_ID[id]);
        for (let i = 0; i < defs.length; i++) {
          expect(defs[i]).toBeDefined();
          expect(defs[i].slot).toBe(drop.slots[i]);
        }
        expect(new Set(drop.slots).size).toBe(drop.slots.length);
        const allLevelCosmetics = [
          ...cosmeticsForAdventureStar(drop.levelId, 1),
          ...cosmeticsForAdventureStar(drop.levelId, 2),
          ...cosmeticsForAdventureStar(drop.levelId, 3),
        ].filter(k => k.startsWith('cosmetic:'));
        expect(allLevelCosmetics).toEqual(drop.assetKeys);
      }

      const fresh = createNewSave();
      const res11 = applyLevelResult(fresh, getLevel('1-1'), 3, 20);
      const cos11 = res11.unlocks.filter(u => u.kind === 'cosmetic').map(u => u.id);
      expect(cos11).toEqual([
        'cosmetic:antennae_bobble_band',
        'cosmetic:wooden_spoon_scepter',
        'cosmetic:pajama_cape_blanket',
      ]);
      expect(res11.unlocks.some(u => u.kind === 'weapon' && u.id === 'blast-powder')).toBe(true);

      const res12 = applyLevelResult(res11.save, getLevel('1-2'), 3, 20);
      const cos12 = res12.unlocks.filter(u => u.kind === 'cosmetic').map(u => u.id);
      expect(cos12).toEqual([
        'cosmetic:blast_powder_belt',
        'cosmetic:pinata_confetti_pack',
        'eye:cozy_dots',
      ]);
      expect(res12.save.unlockedCosmetics).toEqual(
        expect.arrayContaining([
          'cosmetic:blast_powder_belt',
          'cosmetic:pinata_confetti_pack',
          'eye:cozy_dots',
        ])
      );

      // Replaying 1-2 does not re-unlock already earned cosmetics
      const replay12 = applyLevelResult(res12.save, getLevel('1-2'), 3, 20);
      expect(replay12.unlocks.filter(u => u.kind === 'cosmetic')).toEqual([]);
    });

    it('evaluates Starfall Summit cosmetic milestones (including former Free Play rewards) and persists unlocks idempotently', () => {
      expect(evaluateSpireWardrobeUnlocks({ clearedAct1Boss: true })).toEqual([
        'cosmetic:star_backpack',
        'eye:target_rings',
        'eye:googly_wide',
        'emote:dramatic_oops',
      ]);
      expect(evaluateSpireWardrobeUnlocks({ wonClimb: true })).toEqual(
        expect.arrayContaining(['cosmetic:champion_trophy', 'cosmetic:tiny_top_hat', 'cosmetic:dapper_tuxedo'])
      );
      expect(evaluateSpireWardrobeUnlocks({ highestAscensionCleared: 1 })).toEqual(
        expect.arrayContaining(['cosmetic:cyber_visor', 'emote:counter_stance'])
      );
      expect(evaluateSpireWardrobeUnlocks({ completedDaily: true })).toEqual([
        'emote:cool_shades_flex',
        'cosmetic:pixel_shades',
      ]);

      // WardrobeStorage.unlockAssets returns ONLY newly added items
      expect(WardrobeStorage.isCosmeticUnlocked('royal_crown')).toBe(false);
      const first = WardrobeStorage.unlockAssets(['cosmetic:royal_crown', 'cosmetic:propeller_beanie']);
      expect(first).toEqual(['cosmetic:royal_crown']);
      expect(WardrobeStorage.isCosmeticUnlocked('royal_crown')).toBe(true);
      const second = WardrobeStorage.unlockAssets(['cosmetic:royal_crown']);
      expect(second).toEqual([]);
    });

    it('gates locked cosmetics in StyleStoreModal with clear unlock hints and restricts Surprise Me! to unlocked items', () => {
      const view = render(wrap(<StyleStoreModal visible onClose={() => {}} initialCharacter="orange_tabby" />));

      // Header shows unlock progress (10/167 starter items)
      expect(view.getByTestId('style-store-unlock-count')).toBeTruthy();
      expect(view.getByText('10/167')).toBeTruthy();

      // Locked Royal Crown displays lock badge and cannot be equipped
      expect(view.getByTestId('style-store-locked-royal_crown')).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-item-royal_crown'));
      expect(WardrobeStorage.get('orange_tabby').hat).toBeNull();
      expect(view.getByText(/Locked · Win a Starfall Summit climb/)).toBeTruthy();

      // Surprise Me! only picks from unlocked starter cosmetics
      fireEvent.press(view.getByTestId('style-store-surprise'));
      const lo = WardrobeStorage.get('orange_tabby');
      if (lo.hat) expect(WardrobeStorage.isCosmeticUnlocked(lo.hat)).toBe(true);
      if (lo.eyewear) expect(WardrobeStorage.isCosmeticUnlocked(lo.eyewear)).toBe(true);
      if (lo.outfit) expect(WardrobeStorage.isCosmeticUnlocked(lo.outfit)).toBe(true);
      if (lo.cape) expect(WardrobeStorage.isCosmeticUnlocked(lo.cape)).toBe(true);
      if (lo.prop) expect(WardrobeStorage.isCosmeticUnlocked(lo.prop)).toBe(true);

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

      const steps = groupUnlockSteps(queue);
      expect(steps).toHaveLength(4);
      expect(steps[0]).toEqual({ kind: 'single', unlock: queue[0] }); // New weapon: individual
      expect(steps[1]).toEqual({
        kind: 'weapon_level_ups',
        stars: [1, 2, 3],
        items: [
          { weaponId: 'flint-spark', fromLevel: 1, toLevel: 3, stars: [1, 3] },
          { weaponId: 'blast-powder', fromLevel: 2, toLevel: 3, stars: [2] },
        ],
      });
      expect(steps[2]).toEqual({ kind: 'single', unlock: queue[2] }); // New evolution: individual
      expect(steps[3]).toEqual({
        kind: 'cosmetics',
        stars: [1],
        assetKeys: ['cosmetic:wizard_hat', 'cosmetic:wizard_robe'],
      });
    });

    it('renders all Adventure weapon level-ups on ONE screen with crystal-clear Level X -> Level Y stat changes', () => {
      jest.useFakeTimers();
      try {
        const save = createSaveBefore('3-1');
        const onDone = jest.fn();
        const unlocks: Unlock[] = [
          { kind: 'weapon', id: 'blast-powder', star: 1, firstWeapon: false, level: 2, fromLevel: 1 },
          { kind: 'weapon', id: 'flint-spark', star: 2, firstWeapon: false, level: 2, fromLevel: 1 },
          { kind: 'weapon', id: 'snowball', star: 3, firstWeapon: false, level: 2, fromLevel: 1 },
        ];

        const view = render(
          wrap(
            <UnlockReveal
              unlocks={unlocks}
              save={save}
              onUseFighter={() => {}}
              onEquipCharm={() => {}}
              onDone={onDone}
            />
          )
        );

        // No mystery silhouette tap needed; all 3 weapon level-ups show immediately on 1 screen!
        expect(view.queryByTestId('unlock-reveal')).toBeNull();
        expect(view.queryByTestId('unlock-claim-all')).toBeNull();
        expect(view.getByText('3 Weapons Leveled Up!')).toBeTruthy();
        expect(view.getByTestId('unlock-batched-level-ups')).toBeTruthy();
        expect(view.getByTestId('unlock-levelup-card-blast-powder')).toBeTruthy();
        expect(view.getByTestId('unlock-levelup-card-flint-spark')).toBeTruthy();
        expect(view.getByTestId('unlock-levelup-card-snowball')).toBeTruthy();

        const copy = collectAllText(view.toJSON()).join(' ');
        expect(copy).toContain('Level 1 → Level 2');
        expect(copy).toContain('→');
        expect(mockCue).toHaveBeenCalledWith('levelUp');

        // 1 tap finishes all 3 level-ups immediately!
        fireEvent.press(view.getByTestId('unlock-primary'));
        act(() => {
          jest.advanceTimersByTime(500);
        });
        expect(onDone).toHaveBeenCalledTimes(1);
        view.unmount();
      } finally {
        jest.clearAllTimers();
        jest.useRealTimers();
      }
    });
  });

  describe('3. Batched Live-Equip Wardrobe Reveal Screen (Adventure + Standalone Summit/Free Play Modal)', () => {
    it('batches multiple unlocked cosmetics in UnlockReveal and immediately equips them onto the active fighter', () => {
      const save = { ...createNewSave(), selectedFighter: 'Corgi' as const };
      WardrobeStorage.unlockAssets(['cosmetic:wizard_hat', 'cosmetic:wizard_robe', 'eye:cozy_dots']);
      const unlocks: Unlock[] = [
        { kind: 'cosmetic', id: 'cosmetic:wizard_hat', star: 1 },
        { kind: 'cosmetic', id: 'cosmetic:wizard_robe', star: 1 },
        { kind: 'cosmetic', id: 'eye:cozy_dots', star: 3 },
      ];

      const view = render(
        wrap(
          <UnlockReveal
            unlocks={unlocks}
            save={save}
            onUseFighter={() => {}}
            onEquipCharm={() => {}}
            onDone={() => {}}
          />
        )
      );

      expect(view.getByText('3 New Looks Unlocked!')).toBeTruthy();
      expect(view.getByTestId('unlock-batched-cosmetics')).toBeTruthy();
      expect(view.getByText('Wearing on Corgi')).toBeTruthy();

      // Tap Wizard Hat -> immediately equipped on Corgi!
      fireEvent.press(view.getByTestId('wardrobe-unlock-card-wizard_hat'));
      expect(WardrobeStorage.get('Corgi').hat).toBe('wizard_hat');

      // Tap Equip All -> equips Wizard Hat, Wizard Robe, and Cozy Dots eyes all at once!
      fireEvent.press(view.getByTestId('wardrobe-unlock-equip-all'));
      const corgiLoadout = WardrobeStorage.get('Corgi');
      expect(corgiLoadout.hat).toBe('wizard_hat');
      expect(corgiLoadout.outfit).toBe('wizard_robe');
      expect(corgiLoadout.eyeStyle).toBe('cozy_dots');
      expect(view.getByText('All Equipped ✓')).toBeTruthy();

      view.unmount();
    });

    it('renders standalone WardrobeUnlockModal for Starfall Summit multi-asset drops with immediate Equip All', () => {
      WardrobeStorage.unlockAssets([
        'cosmetic:champion_trophy',
        'cosmetic:tiny_top_hat',
        'cosmetic:dapper_tuxedo',
      ]);
      const onClose = jest.fn();
      const view = render(
        wrap(
          <WardrobeUnlockModal
            visible
            assetKeys={[
              'cosmetic:champion_trophy',
              'cosmetic:tiny_top_hat',
              'cosmetic:dapper_tuxedo',
            ]}
            character="Axolotl"
            eyebrow="STARFALL SUMMIT VICTORY"
            onClose={onClose}
          />
        )
      );

      expect(view.getByTestId('wardrobe-unlock-modal')).toBeTruthy();
      expect(view.getByText('STARFALL SUMMIT VICTORY')).toBeTruthy();
      expect(view.getByText('3 New Looks Unlocked!')).toBeTruthy();
      expect(view.getByText('Wearing on Axolotl')).toBeTruthy();

      fireEvent.press(view.getByTestId('wardrobe-unlock-equip-all'));
      const axLoadout = WardrobeStorage.get('Axolotl');
      expect(axLoadout.prop).toBe('champion_trophy');
      expect(axLoadout.hat).toBe('tiny_top_hat');
      expect(axLoadout.outfit).toBe('dapper_tuxedo');

      fireEvent.press(view.getByTestId('wardrobe-unlock-continue'));
      expect(onClose).toHaveBeenCalledTimes(1);
      view.unmount();
    });
  });

  describe('4. Playtest Cosmetic Regressions (Sprout Leaf swatches, Tangerine unequip, Cozy Dots preview, NEW badges)', () => {
    it('deduplicates Sprout Leaf and every cosmetic swatch so no item shows two identical color swatches', () => {
      const sprout = COSMETICS_BY_ID.sprout_leaf;
      const sproutOpts = getCosmeticSwatchOptions(sprout);
      expect(sproutOpts.length).toBe(4);
      const primaryColors = sproutOpts.map(o => o.colors.primary.toLowerCase());
      expect(new Set(primaryColors).size).toBe(sproutOpts.length);

      // Every cosmetic in the entire 58-item catalog has zero duplicate colorways
      for (const item of COSMETICS) {
        const opts = getCosmeticSwatchOptions(item);
        const sigs = opts.map(
          o => `${o.colors.primary}|${o.colors.secondary}|${o.colors.accent}`.toLowerCase()
        );
        expect(new Set(sigs).size).toBe(opts.length);
      }
    });

    it('restores previously worn Sprout Leaf (with swatch) when trying on & unequipping Perched Tangerine in WardrobeUnlockView', () => {
      WardrobeStorage.unlockAssets(['cosmetic:sprout_leaf', 'cosmetic:perched_tangerine']);
      WardrobeStorage.equip('Orange Tabby', 'hat', 'sprout_leaf', 'autumn_maple');
      expect(WardrobeStorage.get('Orange Tabby').hat).toBe('sprout_leaf');
      expect(WardrobeStorage.get('Orange Tabby').swatches?.hat).toBe('autumn_maple');

      const view = render(
        wrap(
          <WardrobeUnlockView
            assetKeys={['cosmetic:perched_tangerine']}
            character="Orange Tabby"
          />
        )
      );

      // Try on Perched Tangerine -> replaces hat temporarily
      fireEvent.press(view.getByTestId('wardrobe-unlock-card-perched_tangerine'));
      expect(WardrobeStorage.get('Orange Tabby').hat).toBe('perched_tangerine');

      // Tap Perched Tangerine again to unequip -> restores Sprout Leaf & its Autumn Spice swatch!
      fireEvent.press(view.getByTestId('wardrobe-unlock-card-perched_tangerine'));
      const restored = WardrobeStorage.get('Orange Tabby');
      expect(restored.hat).toBe('sprout_leaf');
      expect(restored.swatches?.hat).toBe('autumn_maple');
      expect(view.getByText(/Restored Sprout Leaf/)).toBeTruthy();

      view.unmount();
    });

    it('shows Cozy Dots immediately in WardrobeUnlockView without forcing closed smiling victory eyes', () => {
      WardrobeStorage.unlockAssets(['eye:cozy_dots']);
      const view = render(
        wrap(
          <WardrobeUnlockView
            assetKeys={['eye:cozy_dots']}
            character="Orange Tabby"
          />
        )
      );

      fireEvent.press(view.getByTestId('wardrobe-unlock-card-cozy_dots'));
      expect(WardrobeStorage.get('Orange Tabby').eyeStyle).toBe('cozy_dots');
      expect(view.getByText(/Cozy Dots eyes equipped/)).toBeTruthy();
      view.unmount();
    });

    it('shows a Pick-1 choice header for 1-1 same-slot pairs instead of Equip All', () => {
      WardrobeStorage.unlockAssets(['cosmetic:bunny_ears_headband', 'cosmetic:sleepy_nightcap']);
      const view = render(
        wrap(
          <WardrobeUnlockView
            assetKeys={['cosmetic:bunny_ears_headband', 'cosmetic:sleepy_nightcap']}
            character="Orange Tabby"
          />
        )
      );

      expect(view.queryByTestId('wardrobe-unlock-equip-all')).toBeNull();
      expect(view.getByTestId('wardrobe-unlock-same-slot-badge')).toBeTruthy();

      fireEvent.press(view.getByTestId('wardrobe-unlock-card-bunny_ears_headband'));
      expect(WardrobeStorage.get('Orange Tabby').hat).toBe('bunny_ears_headband');

      fireEvent.press(view.getByTestId('wardrobe-unlock-card-sleepy_nightcap'));
      expect(WardrobeStorage.get('Orange Tabby').hat).toBe('sleepy_nightcap');

      view.unmount();
    });

    it('tracks newly unlocked items with NEW badges in StyleStoreModal and clears NEW upon equip', () => {
      // Starter items never show NEW
      expect(WardrobeStorage.getUnseenAssets().size).toBe(0);

      // Unlocking a non-starter cosmetic marks it NEW
      WardrobeStorage.unlockAssets(['cosmetic:bunny_ears_headband']);
      expect(WardrobeStorage.isAssetNew('cosmetic:bunny_ears_headband')).toBe(true);

      const view = render(
        wrap(<StyleStoreModal visible onClose={() => {}} initialCharacter="orange_tabby" />)
      );

      // Hierarchy groups + NEW header/tab/card indicators render cleanly
      expect(view.getByTestId('style-store-group-outfit')).toBeTruthy();
      expect(view.getByTestId('style-store-group-style')).toBeTruthy();
      expect(view.getByTestId('style-store-new-banner')).toBeTruthy();
      expect(view.getByTestId('style-store-tab-new-hat')).toBeTruthy();
      expect(view.getByTestId('style-store-new-bunny_ears_headband')).toBeTruthy();

      // Equipping clears the NEW badge!
      fireEvent.press(view.getByTestId('style-store-item-bunny_ears_headband'));
      expect(WardrobeStorage.isAssetNew('cosmetic:bunny_ears_headband')).toBe(false);
      expect(view.queryByTestId('style-store-new-bunny_ears_headband')).toBeNull();
      expect(view.queryByTestId('style-store-new-banner')).toBeNull();

      view.unmount();
    });

    it('supports WardrobeStorage.unlockAssets({ silent: true }) for quiet startup backfills without flooding NEW badges', () => {
      const added = WardrobeStorage.unlockAssets(
        ['cosmetic:clover_leaf_collar', 'eye:cozy_dots'],
        { silent: true }
      );
      expect(added).toEqual(['cosmetic:clover_leaf_collar', 'eye:cozy_dots']);
      expect(WardrobeStorage.isCosmeticUnlocked('clover_leaf_collar')).toBe(true);
      expect(WardrobeStorage.isEyeStyleUnlocked('cozy_dots')).toBe(true);
      expect(WardrobeStorage.isAssetNew('cosmetic:clover_leaf_collar')).toBe(false);
      expect(WardrobeStorage.isAssetNew('eye:cozy_dots')).toBe(false);
      expect(WardrobeStorage.getUnseenAssets().size).toBe(0);
    });

    it('keeps Pick-1 badge on 1-2..1-5 first-clear 3-star reveals (2 same-slot + 1 bonus) and never clobbers choice A with choice B on Equip All', () => {
      WardrobeStorage.unlockAssets([
        'cosmetic:clover_leaf_collar',
        'cosmetic:prickle_quill_scarf',
        'eye:cozy_dots',
      ]);

      const view = render(
        wrap(
          <WardrobeUnlockView
            assetKeys={[
              'cosmetic:clover_leaf_collar',
              'cosmetic:prickle_quill_scarf',
              'eye:cozy_dots',
            ]}
            character="Orange Tabby"
          />
        )
      );

      // Both Pick-1 badge and Equip All appear for 2-same-slot + 1-bonus drops
      expect(view.getByTestId('wardrobe-unlock-same-slot-badge')).toBeTruthy();
      expect(view.getByText('Pick 1 Neckwear')).toBeTruthy();
      expect(view.getByTestId('wardrobe-unlock-equip-all')).toBeTruthy();

      // Player picks choice A (Red Clover Bow), then taps Equip All -> keeps choice A (does NOT clobber with Prickle Knit Scarf!) and equips Cozy Dots
      fireEvent.press(view.getByTestId('wardrobe-unlock-card-clover_leaf_collar'));
      expect(WardrobeStorage.get('Orange Tabby').neck).toBe('clover_leaf_collar');
      expect(view.getByText('Picked ✓')).toBeTruthy();

      fireEvent.press(view.getByTestId('wardrobe-unlock-equip-all'));
      expect(WardrobeStorage.get('Orange Tabby').neck).toBe('clover_leaf_collar');
      expect(WardrobeStorage.get('Orange Tabby').eyeStyle).toBe('cozy_dots');
      expect(WardrobeStorage.isAssetNew('cosmetic:prickle_quill_scarf')).toBe(true);
      expect(view.queryByText(/Equipped all 3/)).toBeNull();
      view.unmount();

      // Also verify tapping Equip All from bare state equips at most 1 of the pair (never clobbering A with B)
      WardrobeStorage.resetCharacter('Orange Tabby');
      const view2 = render(
        wrap(
          <WardrobeUnlockView
            assetKeys={[
              'cosmetic:clover_leaf_collar',
              'cosmetic:prickle_quill_scarf',
              'eye:cozy_dots',
            ]}
            character="Orange Tabby"
          />
        )
      );
      fireEvent.press(view2.getByTestId('wardrobe-unlock-equip-all'));
      expect(WardrobeStorage.get('Orange Tabby').neck).toBe('clover_leaf_collar');
      expect(WardrobeStorage.get('Orange Tabby').eyeStyle).toBe('cozy_dots');
      view2.unmount();
    });

    it('uses MOCHI_INK for Ember Tiger iris, masks eyes under sunbeam_shades, and aligns raisedEyes lens glints', () => {
      expect(CHARACTERS_BY_ID.ember_tiger.palette.iris).toBe(MOCHI_INK);

      // Both cool_shades and sunbeam_shades align renderAnimated lens glint with raisedEyes from renderFront
      const sockets = CHARACTERS_BY_ID.orange_tabby.sockets;
      const coolColors = EYEWEAR_BY_ID.cool_shades.defaultColors;
      const sunColors = EYEWEAR_BY_ID.sunbeam_shades.defaultColors;
      const coolGlint = EYEWEAR_BY_ID.cool_shades.renderAnimated!(sockets, coolColors, 'orange_tabby');
      const sunGlint = EYEWEAR_BY_ID.sunbeam_shades.renderAnimated!(sockets, sunColors, 'orange_tabby');
      const coolAnchor = EYEWEAR_BY_ID.cool_shades.animatedAnchor!(sockets);
      const sunAnchor = EYEWEAR_BY_ID.sunbeam_shades.animatedAnchor!(sockets);
      expect(coolGlint.length).toBeGreaterThan(0);
      expect(sunGlint.length).toBeGreaterThan(0);
      expect(coolAnchor.y).toBeCloseTo(sockets.eyes.y - 1.65 + 1.1, 2);
      expect(sunAnchor.y).toBeCloseTo(sockets.eyes.y - 1.3 + 0.8, 2);

      // Verify sunbeam_shades renders with opaque eyewear masking (wide eyes don't poke behind shades)
      const withSunbeam = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.plump_pig}
          equipped={{ eyewear: EYEWEAR_BY_ID.sunbeam_shades }}
          eyeStyle="googly_wide"
          size={120}
          animate={false}
        />
      );
      const withGecko = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.plump_pig}
          equipped={{ eyewear: EYEWEAR_BY_ID.gecko_goggles }}
          eyeStyle="googly_wide"
          size={120}
          animate={false}
        />
      );
      // Translucent gecko_goggles renders underlying wide sclera/pupils; opaque sunbeam_shades suppresses them
      expect(JSON.stringify(withSunbeam.toJSON())).not.toEqual(JSON.stringify(withGecko.toJSON()));
      withSunbeam.unmount();
      withGecko.unmount();
    });

    it('clears locked 3D preview emotes when toggling back to 2D and discreetly locks unrescued fighters in StyleStoreModal switcher', () => {
      const origOs = Platform.OS;
      (Platform as { OS: string }).OS = 'web';
      try {
        const view = render(
          wrap(<StyleStoreModal visible onClose={() => {}} initialCharacter="orange_tabby" />)
        );

        // Unrescued fighters show discreet padlock badge in switcher while Orange Tabby does not
        expect(view.queryByTestId('style-store-char-locked-orange_tabby')).toBeNull();
        expect(view.getByTestId('style-store-char-locked-panda')).toBeTruthy();

        // Enter 3D mode, trigger a locked emote ('counter_stance'), then switch back to 2D
        fireEvent.press(view.getByTestId('style-store-mode-3d'));
        expect(WardrobeStorage.isEmoteUnlocked('counter_stance')).toBe(false);
        fireEvent.press(view.getByTestId('style-store-3d-clip-counter_stance'));
        expect(view.getByTestId('style-store-stop-emote')).toBeTruthy();

        fireEvent.press(view.getByTestId('style-store-mode-2d'));
        expect(view.queryByTestId('style-store-stop-emote')).toBeNull();

        view.unmount();
      } finally {
        (Platform as { OS: string }).OS = origOs;
      }
    });
  });
});
