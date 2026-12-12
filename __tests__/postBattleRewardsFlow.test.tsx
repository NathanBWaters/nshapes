/**
 * Post-Battle Linear Flow, Guiding Reward Ordering & Mandatory Golden Key Tests.
 *
 * Verifies:
 *  1. Battle Results stays undisturbed (zero auto-pop UnlockReveal timer) and
 *     replaces Map/Next/Camp in the pinned bottom footer with `See Rewards`.
 *  2. Rewards are ordered so standard loot comes first, Golden Rescue Keys come
 *     next (before any destination jump), passive intros (`coins`) flow into
 *     their guiding feature, and guiding-destination rewards (`workshop`,
 *     `bounties`, `weapon_slot`, `path`) ALWAYS land at the very end.
 *  3. Golden Rescue Keys are first-class mandatory steps inside the rewards flow:
 *     cannot be deferred ("Save key for later" hidden), cannot be skipped via
 *     `Claim All`, and open before trailing Secret Path map jumps.
 *  4. Finishing rewards transitions directly to the Adventure Map (or guiding
 *     destination like Camp Armory / Bounties) — never bouncing back to Results.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import { groupUnlockSteps } from '@/adventure/components/UnlockReveal';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import {
  applyLevelResult,
  createMaxedSave,
  createSaveBefore,
  orderUnlocks,
  type Unlock,
} from '@/adventure/progress';
import type { AdventureSave, RunState } from '@/adventure/types';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockKvStore.get(key),
    set: (key: string, val: string) => { mockKvStore.set(key, val); },
    remove: (key: string) => { mockKvStore.delete(key); },
  },
}));

jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, gridMs: 62.5 } as Record<string, unknown>,
    {
      get(target, key: string) {
        if (key in target) return target[key];
        return () => undefined;
      },
    }
  );
  return {
    sfx: jest.fn(),
    music: { play: jest.fn(), stop: jest.fn() },
    band,
    setMusicEnabled: jest.fn(),
    setSfxOverride: jest.fn(),
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(RNText, { testID }, character),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy: { name: string } }) =>
      ReactActual.createElement(RNText, { testID }, enemy.name),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon: { name: string } }) =>
      ReactActual.createElement(RNText, { testID }, weapon.name),
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, props, props?.children as React.ReactNode);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, bottom: 34, left: 0, right: 0 },
};
const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>
);

const collectText = (node: unknown): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  const n = node as { children?: unknown[] };
  return (n.children ?? []).map(collectText).join(' ');
};

const makeWonRun = (levelId: string, save: AdventureSave, seed = 7): RunState => {
  const level = getLevel(levelId);
  return {
    ...createRun(level, save, { seed }),
    status: 'won',
    endReason: 'defeated',
    foeHp: 0,
    challengeMet: true,
    matches: 8,
  };
};

describe('Post-Battle Linear Flow, Guiding Reward Ordering & Mandatory Golden Keys', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockKvStore.clear();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('orders guiding-destination rewards last across 1-3, 1-4, 1-10 (with retroactive bounties), and groupUnlockSteps', () => {
    // 1-3: Cosmetics & Life Vessel -> Coin Drops -> The Workshop (LAST!)
    const before13 = createSaveBefore('1-3');
    const res13 = applyLevelResult(before13, getLevel('1-3'), 3, 25);
    const last13 = res13.unlocks[res13.unlocks.length - 1];
    expect(last13).toMatchObject({ kind: 'feature', feature: 'workshop' });
    const coinsIdx = res13.unlocks.findIndex(u => u.kind === 'feature' && u.feature === 'coins');
    const lifeVesselIdx = res13.unlocks.findIndex(u => u.kind === 'weapon' && u.id === 'life-vessel');
    expect(lifeVesselIdx).toBeGreaterThanOrEqual(0);
    expect(coinsIdx).toBeGreaterThan(lifeVesselIdx);
    expect(res13.unlocks.length - 1).toBeGreaterThan(coinsIdx);

    // 1-4: Cosmetics & Prismatic Ray -> Golden Rescue Key #1 -> Secret Path 1-4D (LAST!)
    const before14 = createSaveBefore('1-4');
    const res14 = applyLevelResult(before14, getLevel('1-4'), 2, 20);
    const keyIdx = res14.unlocks.findIndex(u => u.kind === 'map_key' && u.keyId === 'key-1');
    const weaponIdx = res14.unlocks.findIndex(u => u.kind === 'weapon' && u.id === 'prismatic-ray');
    const pathIdx = res14.unlocks.findIndex(u => u.kind === 'path' && u.levelId === '1-4D');
    expect(weaponIdx).toBeGreaterThanOrEqual(0);
    expect(keyIdx).toBeGreaterThan(weaponIdx);
    expect(pathIdx).toBe(res14.unlocks.length - 1);
    expect(pathIdx).toBeGreaterThan(keyIdx);

    // 1-10 with heavy retroactive bounty stats: Bounty loot comes BEFORE Bounty Board & 4th Weapon Slot!
    const before110: AdventureSave = {
      ...createSaveBefore('1-10'),
      bountyStats: {
        ...createSaveBefore('1-10').bountyStats,
        totalSets: 250,
        rainbowSets: 50,
        destructiveFights: 25,
      },
    };
    const res110 = applyLevelResult(before110, getLevel('1-10'), 3, 40);
    expect(res110.completedBounties.length).toBeGreaterThan(0);
    const bountiesFeatureIdx = res110.unlocks.findIndex(u => u.kind === 'feature' && u.feature === 'bounties');
    const slot4Idx = res110.unlocks.findIndex(u => u.kind === 'weapon_slot' && u.slotNumber === 4);
    expect(bountiesFeatureIdx).toBeGreaterThanOrEqual(0);
    expect(slot4Idx).toBe(res110.unlocks.length - 1);
    expect(slot4Idx).toBeGreaterThan(bountiesFeatureIdx);
    // Every weapon / evolution / cosmetic (including retroactive bounty unlocks!) lands before Bounties & Slot 4
    for (let idx = 0; idx < res110.unlocks.length; idx++) {
      const u = res110.unlocks[idx];
      if (u.kind === 'weapon' || u.kind === 'evolution' || u.kind === 'cosmetic') {
        expect(idx).toBeLessThan(bountiesFeatureIdx);
      }
    }

    // groupUnlockSteps also enforces guiding-destination ordering even on unsorted inputs
    const scrambled: Unlock[] = [
      { kind: 'feature', feature: 'workshop', star: 1 },
      { kind: 'path', levelId: '1-4D', star: 1 },
      { kind: 'weapon', id: 'snowball', star: 2, firstWeapon: false },
      { kind: 'map_key', keyId: 'key-1', star: 1 },
      { kind: 'weapon_slot', slotNumber: 4, levelId: '1-10', star: 1 },
      { kind: 'cosmetic', id: 'cosmetic:wizard_hat', star: 1 },
    ];
    const grouped = groupUnlockSteps(scrambled);
    expect(grouped.map(s => (s.kind === 'single' ? s.unlock.kind : s.kind))).toEqual([
      'weapon',
      'cosmetics',
      'map_key',
      'feature',
      'weapon_slot',
      'path',
    ]);
    expect(orderUnlocks(scrambled)[orderUnlocks(scrambled).length - 1]).toMatchObject({ kind: 'path' });
  });

  it('flows linearly from Results -> bottom See Rewards -> UnlockReveal -> Adventure Map without ever returning to Results (1-5)', () => {
    const before15 = createSaveBefore('1-5');
    const won15 = makeWonRun('1-5', before15, 15);
    const view = render(
      wrap(
        <AdventureMode
          initialSave={before15}
          coldOpen={false}
          devResult={{ levelId: '1-5', run: won15, stars: 3 }}
          onExit={() => {}}
        />
      )
    );

    // 1. Stays peacefully on Results even after 10 seconds (zero auto-yank!)
    act(() => { jest.advanceTimersByTime(10_000); });
    expect(view.getByTestId('results-title')).toBeTruthy();
    expect(view.queryByTestId('unlock-modal')).toBeNull();
    // Bottom footer shows See Rewards instead of Map / Next / Camp
    expect(view.getByTestId('results-claim-rewards')).toBeTruthy();
    expect(view.queryByTestId('results-map')).toBeNull();
    expect(view.queryByTestId('results-next')).toBeNull();
    expect(view.queryByTestId('results-camp')).toBeNull();

    // 2. Tap See Rewards at the bottom -> step through all reveals
    fireEvent.press(view.getByTestId('results-claim-rewards'));
    expect(view.getByTestId('unlock-modal')).toBeTruthy();

    let finalPrimaryLabel = '';
    let guard = 0;
    while ((view.queryByTestId('unlock-reveal') || view.queryByTestId('unlock-primary')) && guard++ < 10) {
      if (view.queryByTestId('unlock-reveal')) {
        fireEvent.press(view.getByTestId('unlock-reveal'));
        act(() => { jest.advanceTimersByTime(1100); });
      }
      if (view.queryByTestId('unlock-primary')) {
        finalPrimaryLabel = collectText(view.getByTestId('unlock-primary'));
        fireEvent.press(view.getByTestId('unlock-primary'));
        act(() => { jest.advanceTimersByTime(500); });
      }
    }

    // 3. Lands directly on the Adventure Map (NOT back on LevelResults!)
    expect(finalPrimaryLabel).toMatch(/Go to Map|Equip on belt|Continue/i);
    expect(view.queryByTestId('unlock-modal')).toBeNull();
    expect(view.queryByTestId('results-title')).toBeNull();
    expect(view.getByTestId('map-dock-camp')).toBeTruthy();
    view.unmount();
  });

  it('orders 1-3 rewards so Workshop ("Explore the Map") comes last and lands straight on the Map with no Stay on results button', () => {
    const before13 = createSaveBefore('1-3');
    const won13 = makeWonRun('1-3', before13, 13);
    const view = render(
      wrap(
        <AdventureMode
          initialSave={before13}
          coldOpen={false}
          devResult={{ levelId: '1-3', run: won13, stars: 3 }}
          onExit={() => {}}
        />
      )
    );

    fireEvent.press(view.getByTestId('results-claim-rewards'));
    const seenModals: string[] = [];
    let guard = 0;
    while ((view.queryByTestId('unlock-reveal') || view.queryByTestId('unlock-primary')) && guard++ < 12) {
      if (view.queryByTestId('unlock-reveal')) {
        fireEvent.press(view.getByTestId('unlock-reveal'));
        act(() => { jest.advanceTimersByTime(1100); });
      }
      const modalText = collectText(view.getByTestId('unlock-modal'));
      seenModals.push(modalText);
      // On the Workshop step (last!), verify Explore the Map is shown with NO Stay on results secondary button
      if (/The Workshop/i.test(modalText)) {
        expect(view.getByText('Explore the Map')).toBeTruthy();
        expect(view.queryByText('Stay on results')).toBeNull();
        expect(view.queryByTestId('unlock-later')).toBeNull();
      }
      fireEvent.press(view.getByTestId('unlock-primary'));
      act(() => { jest.advanceTimersByTime(500); });
    }

    expect(seenModals.length).toBeGreaterThanOrEqual(3);
    expect(seenModals[seenModals.length - 1]).toMatch(/The Workshop/i);
    // Lands directly on the Adventure Map!
    expect(view.queryByTestId('results-title')).toBeNull();
    expect(view.getByTestId('map-dock-camp')).toBeTruthy();
    view.unmount();
  });

  it('opens key-2 as a mandatory reward on 1-6 (1★, key only) and goes directly to Map once a friend is freed', () => {
    // 1-6 1★: no star-1 weapon or secret path, so Golden Rescue Key #2 (plus 1★ cosmetic if any) opens directly in rewards!
    const before16 = createSaveBefore('1-6');
    const won16 = makeWonRun('1-6', before16, 16);
    const view = render(
      wrap(
        <AdventureMode
          initialSave={before16}
          coldOpen={false}
          devResult={{ levelId: '1-6', run: won16, stars: 1 }}
          onExit={() => {}}
        />
      )
    );

    expect(view.getByTestId('results-claim-rewards')).toBeTruthy();
    expect(view.queryByTestId('results-map')).toBeNull();

    fireEvent.press(view.getByTestId('results-claim-rewards'));
    // Step through any 1★ cosmetic reveal if present
    let guard = 0;
    while (!view.queryByTestId('friend-rescue-modal') && guard++ < 6) {
      if (view.queryByTestId('unlock-reveal')) {
        fireEvent.press(view.getByTestId('unlock-reveal'));
        act(() => { jest.advanceTimersByTime(1100); });
      }
      if (view.queryByTestId('unlock-primary')) {
        fireEvent.press(view.getByTestId('unlock-primary'));
        act(() => { jest.advanceTimersByTime(500); });
      }
    }

    expect(view.getByTestId('friend-rescue-modal')).toBeTruthy();
    // Cannot defer / accidentally skip!
    expect(view.queryByTestId('rescue-later-btn')).toBeNull();

    fireEvent.press(view.getByTestId('rescue-confirm-btn'));
    act(() => { jest.advanceTimersByTime(800); });
    fireEvent.press(view.getByTestId('rescue-use-fighter'));
    act(() => { jest.advanceTimersByTime(500); });

    // Step through any trailing destination reveal (e.g. secret path unlocked alongside key-2)
    let afterGuard = 0;
    while (view.queryByTestId('unlock-modal') && afterGuard++ < 6) {
      if (view.queryByTestId('unlock-reveal')) {
        fireEvent.press(view.getByTestId('unlock-reveal'));
        act(() => { jest.advanceTimersByTime(1100); });
      }
      if (view.queryByTestId('unlock-primary')) {
        fireEvent.press(view.getByTestId('unlock-primary'));
        act(() => { jest.advanceTimersByTime(500); });
      }
    }

    // Lands directly on the Adventure Map (never back on Results!)
    expect(view.queryByTestId('friend-rescue-modal')).toBeNull();
    expect(view.queryByTestId('results-title')).toBeNull();
    expect(view.getByTestId('map-dock-camp')).toBeTruthy();
    view.unmount();
  });

  it('shows Map and Next directly on Results when replaying a level with zero new rewards', () => {
    const maxed = createMaxedSave();
    const won11 = makeWonRun('1-1', maxed, 1);
    const view = render(
      wrap(
        <AdventureMode
          initialSave={maxed}
          coldOpen={false}
          devResult={{ levelId: '1-1', run: won11, stars: 3 }}
          onExit={() => {}}
        />
      )
    );

    expect(view.queryByTestId('results-claim-rewards')).toBeNull();
    expect(view.getByTestId('results-next')).toBeTruthy();
    expect(view.getByTestId('results-map')).toBeTruthy();
    expect(view.getByTestId('results-camp')).toBeTruthy();
    view.unmount();
  });
});
