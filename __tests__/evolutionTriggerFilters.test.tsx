import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import Camp from '@/adventure/components/Camp';
import LevelPreview from '@/adventure/components/LevelPreview';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import {
  EVOLUTION_TRIGGER_GROUPS,
  EVOLUTION_TRIGGER_META,
  countEvolutionTriggersInPool,
  evolutionTriggerIds,
  isEvolutionTriggerGroupActive,
  matchArmoryWeaponEvolutionTriggers,
  selectEvolutionTriggerGroupAll,
  toggleEvolutionTriggerGroup,
  toggleEvolutionTriggerSub,
  type EvolutionTriggerFilterToken,
} from '@/adventure/data/evolutionTriggers';
import { getLevel } from '@/adventure/data/levels';
import { filterAndSortArmoryDetailed } from '@/adventure/loadoutPresets';
import { createMaxedSave, createNewSave, createSaveBefore } from '@/adventure/progress';
import type { AdventureSave } from '@/adventure/types';
import { SpotlightAppProvider, SpotlightStorage, useSpotlightOptional } from '@/spotlight';

const ICON_SRC = fs.readFileSync(path.join(process.cwd(), 'src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set(
  [...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1])
);

const noop = () => {};
const wrap = (ui: React.ReactElement) => require('./testUtils/mockPresets').wrapSafeArea(ui);
const prevCbs = { onClose: noop, onPlay: noop, onSelectFighter: noop, onSelectCharm: noop, onShowMechanic: noop };

describe('Evolution Trigger Taxonomy & Two-Filter Weapon Loadout', () => {
  describe('1. Taxonomy coverage & pure helpers', () => {
    it('maps 100% of all 207 weapon evolutions to at least one EvolutionTriggerId with valid icons and plain labels', () => {
      expect(WEAPON_EVOLUTIONS.length).toBeGreaterThanOrEqual(207);

      for (const evo of WEAPON_EVOLUTIONS) {
        const ids = evolutionTriggerIds(evo);
        expect(ids.length).toBeGreaterThanOrEqual(1);
        for (const id of ids) {
          expect(EVOLUTION_TRIGGER_META[id]).toBeDefined();
        }
      }

      for (const def of Object.values(EVOLUTION_TRIGGER_META)) {
        expect(VALID_ICONS.has(def.icon)).toBe(true);
        expect(def.label).not.toMatch(/\b(Trio|Evos|Dmg|1-varied|Traits)\b/i);
      }
      for (const grp of EVOLUTION_TRIGGER_GROUPS) {
        expect(VALID_ICONS.has(grp.icon)).toBe(true);
        expect(grp.triggers.length).toBeGreaterThan(0);
        expect(grp.label).not.toMatch(/\b(Trio|Evos|Dmg|1-varied|Traits)\b/i);
      }
    });

    it('counts distinct evolutions per group without double-counting multi-tag conditions', () => {
      const paintEvos = WEAPON_EVOLUTIONS.filter(e => e.weaponId === 'paint-roller');
      expect(paintEvos).toHaveLength(3);
      const counts = countEvolutionTriggersInPool(paintEvos);
      // Paint Roller's single-color evolutions match Orange, Blue, Purple, and Single Color,
      // but the parent Color group must count each evolution only once (3, not 12).
      expect(counts.byGroup.trigger_color).toBe(3);
      expect(counts.byTrigger.trigger_color_blue).toBe(3);
      expect(counts.byTrigger.trigger_color_orange).toBe(3);
      expect(counts.byTrigger.trigger_color_purple).toBe(3);
      expect(counts.byTrigger.trigger_color_same).toBe(3);
    });

    it('supports expandable group toggle, sub-trigger narrowing, and select-all transitions', () => {
      let sel: EvolutionTriggerFilterToken[] = toggleEvolutionTriggerGroup([], 'trigger_color');
      expect(sel).toEqual(['trigger_color']);
      expect(isEvolutionTriggerGroupActive(sel, 'trigger_color')).toBe(true);

      sel = toggleEvolutionTriggerSub(sel, 'trigger_color_blue');
      expect(sel).toEqual(['trigger_color_blue']);
      expect(isEvolutionTriggerGroupActive(sel, 'trigger_color')).toBe(true);

      sel = toggleEvolutionTriggerSub(sel, 'trigger_color_orange');
      expect(sel).toEqual(['trigger_color_blue', 'trigger_color_orange']);

      sel = selectEvolutionTriggerGroupAll(sel, 'trigger_color');
      expect(sel).toEqual(['trigger_color']);

      sel = toggleEvolutionTriggerGroup(sel, 'trigger_color');
      expect(sel).toEqual([]);
      expect(isEvolutionTriggerGroupActive(sel, 'trigger_color')).toBe(false);
    });
  });

  describe('2. Armory filtering pipeline (spoiler-free, union/all, and cross-axis intersection)', () => {
    const maxedSave = createMaxedSave();
    const baseOpts = { quick: 'all' as const, query: '', sort: 'az' as const };

    it('keeps evolution trigger filters strictly spoiler-free (locked evolutions never match)', () => {
      const lockedSave: AdventureSave = { ...maxedSave, unlockedWeaponEvolutions: [] };
      const lockedBlue = filterAndSortArmoryDetailed(lockedSave, {
        ...baseOpts,
        evolutionTriggerFilters: ['trigger_color_blue'],
      });
      expect(lockedBlue).toHaveLength(0);

      const oneUnlocked: AdventureSave = {
        ...lockedSave,
        unlockedWeaponEvolutions: ['flint-spark:smelting-forge'],
      };
      const unlockedBlue = filterAndSortArmoryDetailed(oneUnlocked, {
        ...baseOpts,
        evolutionTriggerFilters: ['trigger_color_blue'],
      });
      expect(unlockedBlue.map(m => m.weapon.id)).toEqual(['flint-spark']);
      expect(unlockedBlue[0].baseMatches).toBe(false);
      expect(unlockedBlue[0].matchingEvoIds).toEqual(['flint-spark:smelting-forge']);
      expect(unlockedBlue[0].matchingTriggerEvoIds).toEqual(['flint-spark:smelting-forge']);
    });

    it('defaults trigger multi-select to Any (union) and supports All (intersection)', () => {
      const unionRes = filterAndSortArmoryDetailed(maxedSave, {
        ...baseOpts,
        evolutionTriggerFilters: ['trigger_color_blue', 'trigger_parries'],
        evolutionTriggerMatchMode: 'any',
      });
      const allRes = filterAndSortArmoryDetailed(maxedSave, {
        ...baseOpts,
        evolutionTriggerFilters: ['trigger_color_blue', 'trigger_parries'],
        evolutionTriggerMatchMode: 'all',
      });
      expect(unionRes.length).toBeGreaterThanOrEqual(10);
      expect(unionRes.some(m => m.weapon.id === 'flint-spark')).toBe(true);
      expect(unionRes.some(m => m.weapon.id === 'rally-horn')).toBe(true);
      expect(allRes.length).toBeLessThan(unionRes.length);

      expect(
        matchArmoryWeaponEvolutionTriggers('flint-spark', ['trigger_color_blue'], 'any', ['flint-spark:smelting-forge'])
      ).toEqual({ matches: true, matchingEvoIds: ['flint-spark:smelting-forge'] });
    });

    it('intersects Effects + Evolution Triggers honestly and rejects impossible cross-evolution pairings', () => {
      // Case A: Base weapon has Burn (flint-spark), unlocked evolution triggers on Blue (smelting-forge) -> MATCH
      const flintSave: AdventureSave = {
        ...createNewSave(),
        armory: ['flint-spark', 'blast-powder', 'ice-block', 'rally-horn', 'magnet', 'war-drum'],
        charms: ['flint-spark'],
        unlockedWeaponEvolutions: [
          'flint-spark:smelting-forge',
          'blast-powder:cluster-charge',
          'blast-powder:napalm-payload',
          'ice-block:glacier-clock',
        ],
      };

      const burnAndBlue = filterAndSortArmoryDetailed(flintSave, {
        ...baseOpts,
        synergyFilters: ['burn'],
        evolutionTriggerFilters: ['trigger_color_blue'],
      });
      expect(burnAndBlue.map(m => m.weapon.id)).toEqual(['flint-spark']);
      expect(burnAndBlue[0].matchingTriggerEvoIds).toEqual(['flint-spark:smelting-forge']);

      // Case B: blast-powder does NOT have Marks on base; cluster-charge has Marks (Explosion trigger),
      // while napalm-payload triggers on Orange (Burn, not Marks). Because only 1 evolution can be equipped
      // at once, Marks + Orange trigger must NOT match blast-powder!
      const marksAndOrange = filterAndSortArmoryDetailed(flintSave, {
        ...baseOpts,
        synergyFilters: ['marks'],
        evolutionTriggerFilters: ['trigger_color_orange'],
      });
      expect(marksAndOrange.some(m => m.weapon.id === 'blast-powder')).toBe(false);

      // Case C: blast-powder:napalm-payload has BOTH Burn effect AND Orange trigger -> MUST match!
      const burnAndOrange = filterAndSortArmoryDetailed(flintSave, {
        ...baseOpts,
        synergyFilters: ['burn'],
        evolutionTriggerFilters: ['trigger_color_orange'],
      });
      expect(burnAndOrange.map(m => m.weapon.id)).toEqual(['blast-powder']);
      expect(burnAndOrange[0].matchingTriggerEvoIds).toEqual(['blast-powder:napalm-payload']);
    });
  });

  describe('3. UI progressive disclosure, two-filter workflow & tutorial tooltips', () => {
    const sixWeaponArmory = ['blast-powder', 'flint-spark', 'ice-block', 'rally-horn', 'magnet', 'war-drum'];
    const level22 = getLevel('2-2')!;

    beforeEach(() => {
      SpotlightStorage.resetAll();
    });

    it('hides the Evolution Triggers tab and filter tutorial tooltip when the player has zero unlocked evolutions', () => {
      const noEvoSave: AdventureSave = {
        ...createNewSave(),
        stars: { '1-1': 3, '2-1': 3 },
        clearedLevels: ['1-1', '1-10', '2-1'],
        armory: sixWeaponArmory,
        charms: ['blast-powder', 'flint-spark'],
        unlockedWeaponEvolutions: [],
        equippedEvolutions: {},
      };

      const preview = render(
        wrap(<LevelPreview level={level22} save={noEvoSave} initialTab="loadout" {...prevCbs} />)
      );
      expect(preview.getByTestId('preview-synergy-filter-bar')).toBeTruthy();
      expect(preview.queryByTestId('preview-filter-mode-row')).toBeNull();
      expect(preview.queryByTestId('preview-filter-tab-triggers')).toBeNull();
      expect(preview.queryByTestId('preview-filter-help-btn')).toBeNull();
      preview.unmount();

      const camp = render(
        wrap(<Camp save={noEvoSave} onChange={noop} onClose={noop} initialTab="armory" />)
      );
      fireEvent.press(camp.getByTestId('camp-armory-filter-toggle'));
      expect(camp.getByTestId('camp-synergy-filter-bar')).toBeTruthy();
      expect(camp.queryByTestId('camp-filter-mode-row')).toBeNull();
      expect(camp.queryByTestId('camp-filter-tab-triggers')).toBeNull();
      expect(camp.queryByTestId('camp-filter-help-btn')).toBeNull();
      camp.unmount();
    });

    it('shows Effects & Evolution Triggers tabs once evolutions unlock, filters weapons, highlights TRIGGER MATCH, and opens the ? tutorial tooltip', () => {
      const evoSave: AdventureSave = {
        ...createNewSave(),
        stars: { '1-1': 3, '1-10': 3, '2-1': 3 },
        clearedLevels: ['1-1', '1-10', '2-1'],
        seenMechanics: ['evolutions'],
        armory: sixWeaponArmory,
        charms: ['blast-powder', 'rally-horn'],
        unlockedWeaponEvolutions: [
          'blast-powder:napalm-payload',
          'flint-spark:smelting-forge',
          'ice-block:glacier-clock',
          'rally-horn:counter-fanfare',
        ],
        equippedEvolutions: {
          'blast-powder': 'blast-powder:napalm-payload',
          'flint-spark': 'flint-spark:smelting-forge',
          'ice-block': 'ice-block:glacier-clock',
          'rally-horn': 'rally-horn:counter-fanfare',
        },
      };

      const view = render(
        wrap(<LevelPreview level={level22} save={evoSave} initialTab="loadout" {...prevCbs} />)
      );

      // Both tabs + help button appear now that player has unlocked evolutions
      expect(view.getByTestId('preview-filter-mode-row')).toBeTruthy();
      expect(view.getByTestId('preview-filter-tab-effects')).toBeTruthy();
      expect(view.getByTestId('preview-filter-tab-triggers')).toBeTruthy();
      expect(view.getByTestId('preview-filter-help-btn')).toBeTruthy();

      // Open and dismiss the inline ? tutorial tooltip
      expect(view.queryByTestId('preview-filter-help-tooltip')).toBeNull();
      fireEvent.press(view.getByTestId('preview-filter-help-btn'));
      expect(view.getByTestId('preview-filter-help-tooltip')).toBeTruthy();
      expect(view.getByText('HOW WEAPON FILTERS WORK')).toBeTruthy();
      fireEvent.press(view.getByTestId('preview-filter-help-close'));
      expect(view.queryByTestId('preview-filter-help-tooltip')).toBeNull();

      // Switch to Evolution Triggers -> expand Color -> pick Blue
      fireEvent.press(view.getByTestId('preview-filter-tab-triggers'));
      expect(view.getByTestId('preview-trigger-filter-bar')).toBeTruthy();
      // Only unlocked trigger groups appear (no Links unlocked in this save!)
      expect(view.queryByTestId('preview-trigger-group-trigger_links')).toBeNull();
      expect(view.getByTestId('preview-trigger-group-trigger_color')).toBeTruthy();
      expect(view.getByTestId('preview-trigger-group-trigger_parries')).toBeTruthy();

      fireEvent.press(view.getByTestId('preview-trigger-group-trigger_color'));
      expect(view.getByTestId('preview-trigger-subrow-trigger_color')).toBeTruthy();
      fireEvent.press(view.getByTestId('preview-trigger-sub-trigger_color_blue'));

      // Only Blue-triggered unlocked weapons remain (flint-spark & ice-block)
      expect(view.getByTestId('charm-flint-spark')).toBeTruthy();
      expect(view.getByTestId('charm-ice-block')).toBeTruthy();
      expect(view.queryByTestId('charm-blast-powder')).toBeNull();
      expect(view.queryByTestId('charm-rally-horn')).toBeNull();

      // First matching weapon auto-focuses and immediately shows its TRIGGER evolution badge!
      expect(view.getByTestId('weapon-explainer-evo-selector-flint-spark')).toBeTruthy();
      expect(view.getByTestId('evo-trigger-match-flint-spark:smelting-forge')).toBeTruthy();
      expect(view.getByText('TRIGGER')).toBeTruthy();

      // Combine with Effects tab -> Burn narrows to just flint-spark
      fireEvent.press(view.getByTestId('preview-filter-tab-effects'));
      expect(view.getByTestId('preview-filter-jump-triggers')).toBeTruthy();
      fireEvent.press(view.getByTestId('preview-synergy-group-burn'));
      expect(view.getByTestId('charm-flint-spark')).toBeTruthy();
      expect(view.queryByTestId('charm-ice-block')).toBeNull();

      // Clear All restores all 6 weapons
      fireEvent.press(view.getByTestId('preview-synergy-clear'));
      expect(view.getByTestId('charm-blast-powder')).toBeTruthy();
      expect(view.getByTestId('charm-rally-horn')).toBeTruthy();
      view.unmount();
    });

    it('auto-triggers the first-time adv_weapon_filters Spotlight tooltip ONLY when evolutions are unlocked', () => {
      jest.useFakeTimers();
      try {
        let activeTourId: string | null = null;
        const Probe: React.FC = () => {
          const sp = useSpotlightOptional();
          activeTourId = sp?.session?.tour.id ?? null;
          return null;
        };

        const baseSave = createSaveBefore('2-3');
        const noEvoSave: AdventureSave = {
          ...baseSave,
          armory: sixWeaponArmory,
          charms: ['blast-powder'],
          unlockedWeaponEvolutions: [],
          equippedEvolutions: {},
        };

        const noEvoView = render(
          wrap(
            <SpotlightAppProvider>
              <LevelPreview level={level22} save={noEvoSave} initialTab="loadout" {...prevCbs} />
              <Probe />
            </SpotlightAppProvider>
          )
        );
        act(() => { jest.advanceTimersByTime(360); });
        expect(activeTourId).not.toBe('adv_weapon_filters');
        noEvoView.unmount();

        SpotlightStorage.resetAll();
        SpotlightStorage.markSeen('adv_level_preview');
        activeTourId = null;

        const evoSave: AdventureSave = {
          ...noEvoSave,
          seenMechanics: [...new Set([...noEvoSave.seenMechanics, 'evolutions'])],
          unlockedWeaponEvolutions: ['flint-spark:smelting-forge'],
        };
        const evoView = render(
          wrap(
            <SpotlightAppProvider>
              <LevelPreview level={level22} save={evoSave} initialTab="loadout" {...prevCbs} />
              <Probe />
            </SpotlightAppProvider>
          )
        );
        act(() => { jest.advanceTimersByTime(360); });
        expect(activeTourId).toBe('adv_weapon_filters');
        evoView.unmount();
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
