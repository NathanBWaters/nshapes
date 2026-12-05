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
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render } from '@testing-library/react-native';
import UnlockReveal, { groupUnlockSteps } from '@/adventure/components/UnlockReveal';
import { WardrobeUnlockModal } from '@/components/wardrobe/WardrobeUnlockModal';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeProvider } from '@/context/WardrobeContext';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { applyLevelResult, createNewSave, createSaveBefore, type Unlock } from '@/adventure/progress';
import {
  ALL_WARDROBE_ASSET_KEYS,
  STARTER_WARDROBE_ASSET_KEYS,
  WARDROBE_UNLOCK_RULES,
  evaluateFreePlayWardrobeUnlocks,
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

  describe('1. Complete 68/68 Wardrobe Asset Distribution & Storage Persistence', () => {
    it('accounts for 100% of cosmetics (50), eye styles (10), and emotes (8) with zero duplicates or orphans', () => {
      expect(ALL_WARDROBE_ASSET_KEYS.length).toBe(68);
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

    it('awards Adventure cosmetics cleanly starting on 1-2 (keeping 1-1 focused on Blast Powder) and never duplicates', () => {
      const fresh = createNewSave();
      const res11 = applyLevelResult(fresh, getLevel('1-1'), 3, 20);
      expect(res11.unlocks.some(u => u.kind === 'cosmetic')).toBe(false);
      expect(res11.unlocks.some(u => u.kind === 'weapon' && u.id === 'blast-powder')).toBe(true);

      const res12 = applyLevelResult(res11.save, getLevel('1-2'), 3, 20);
      const cos12 = res12.unlocks.filter(u => u.kind === 'cosmetic').map(u => u.id);
      expect(cos12).toEqual(['cosmetic:sprout_leaf', 'eye:cozy_dots']);
      expect(res12.save.unlockedCosmetics).toEqual(expect.arrayContaining(['cosmetic:sprout_leaf', 'eye:cozy_dots']));

      // Replaying 1-2 does not re-unlock already earned cosmetics
      const replay12 = applyLevelResult(res12.save, getLevel('1-2'), 3, 20);
      expect(replay12.unlocks.filter(u => u.kind === 'cosmetic')).toEqual([]);
    });

    it('evaluates Starfall Summit & Free Play cosmetic milestones and persists unlocks idempotently', () => {
      expect(evaluateSpireWardrobeUnlocks({ clearedAct1Boss: true })).toEqual([
        'cosmetic:star_backpack',
        'eye:target_rings',
      ]);
      expect(evaluateSpireWardrobeUnlocks({ wonClimb: true })).toEqual(
        expect.arrayContaining(['cosmetic:champion_trophy', 'cosmetic:tiny_top_hat', 'cosmetic:dapper_tuxedo'])
      );
      expect(evaluateSpireWardrobeUnlocks({ highestAscensionCleared: 1 })).toEqual(
        expect.arrayContaining(['cosmetic:cyber_visor', 'emote:counter_stance'])
      );
      expect(evaluateSpireWardrobeUnlocks({ completedDaily: true })).toEqual(['emote:cool_shades_flex']);

      expect(evaluateFreePlayWardrobeUnlocks({ setsMatched: 10 })).toEqual([
        'eye:googly_wide',
        'emote:dramatic_oops',
      ]);
      expect(evaluateFreePlayWardrobeUnlocks({ completedDaily: true })).toEqual(['cosmetic:pixel_shades']);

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

      // Header shows unlock progress (10/68 starter items)
      expect(view.getByTestId('style-store-unlock-count')).toBeTruthy();
      expect(view.getByText('10/68')).toBeTruthy();

      // Locked Royal Crown displays lock badge and cannot be equipped
      expect(view.getByTestId('style-store-locked-royal_crown')).toBeTruthy();
      fireEvent.press(view.getByTestId('style-store-item-royal_crown'));
      expect(WardrobeStorage.get('orange_tabby').hat).toBeNull();
      expect(view.getByText(/Locked · Defeat Boss 5-5 Starfall/)).toBeTruthy();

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
});
