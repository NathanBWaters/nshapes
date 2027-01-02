/**
 * The Treasure Chest of a floor: found in the fight without stopping it, opened after the win and before the Shop. And the
 * words that say you won.
 */
import React from 'react';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import KillCamOverlay from '@/fx/KillCamOverlay';
import { LAB_RELIC_MAP } from '@/lab/catalog';
import {
  advanceAfterLabFloorWin, continueLabEndless, claimLabTreasureChoice, createLabRunForFighter, createLabTreasurePreview, LAB_FINAL_FLOOR, LAB_SHOP_SIZE,
  skipLabTreasureChest, startLabFloor,
} from '@/lab/engine';
import { itemHow } from '@/lab/itemHow';
import { sanitizeSetWord } from '@/lab/LabBullets';
import { LabMode } from '@/lab/LabMode';
import { LabTreasureChestModal } from '@/lab/LabTreasureChestModal';
import { loadLabRun, saveLabRun } from '@/lab/runSave';
import type { LabFightState, LabPendingTreasureChest, LabRunState } from '@/lab/types';
import { makeStubAnchors } from './testUtils/audioFxTestHarness';
import { collectText } from './testUtils/coopSpireTestHarness';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn(() => Promise.resolve()), triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const withChest = (seed = 4242, over: Partial<LabRunState> = {}): { run: LabRunState; fight: LabFightState } => {
  const { run, fight } = startLabFloor({ ...createLabRunForFighter('Orange Tabby', seed), ...over });
  return { run: { ...run, pendingTreasure: createLabTreasurePreview(run, run.floor, 4) }, fight: { ...fight, hiddenChestSlot: null, hiddenChestFound: true } };
};
const win = ({ run, fight }: { run: LabRunState; fight: LabFightState }) => advanceAfterLabFloorWin(run, { ...fight, foeHp: 0, status: 'won' });

describe('the chest, in the rules', () => {
  it('respects maxStacks=1 relics after chest claim and keeps a full Shop of distinct offers (allowing weapon stacking)', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const { run, claimed } = claimLabTreasureChoice(win(withChest(seed)), seed % 3);
      if (!claimed) continue;
      const offerIds = run.shop!.offers.map(o => o.itemId);
      if (claimed.kind === 'relic' && LAB_RELIC_MAP.get(claimed.itemId)?.maxStacks === 1) {
        expect(offerIds).not.toContain(claimed.itemId);
      }
      // Within any single Shop roll, weapon offers remain distinct even though owned weapons can stack
      const weaponOfferIds = run.shop!.offers.filter(o => o.kind === 'weapon').map(o => o.itemId);
      expect(new Set(weaponOfferIds).size).toBe(weaponOfferIds.length);
      expect(run.shop!.offers.length).toBe(LAB_SHOP_SIZE);
    }
  });

  it('keeps the offers you locked through a chest', () => {
    const start = withChest(7);
    const shop = skipLabTreasureChest(win(withChest(8))).shop!;
    const locked = { ...shop.offers[2], locked: true };
    const won = win({ ...start, run: { ...start.run, lockedShopOffers: [locked] } });
    expect(won.lockedShopOffers.map(o => o.itemId)).toEqual([locked.itemId]);
    expect(skipLabTreasureChest(won).shop!.offers.map(o => o.itemId)).toContain(locked.itemId);
  });

  it('pays the coins of a chest nobody opened when a party climbs on, and nothing for one lost with its floor', () => {
    const won = win(withChest(11));
    const plain = startLabFloor({ ...won, pendingTreasure: null }).run;
    const moved = startLabFloor(won).run;
    expect(moved.pendingTreasure).toBeNull();
    expect(moved.coins).toBe(plain.coins + won.pendingTreasure!.skipCoins);
    const { run } = withChest(11);
    expect(startLabFloor(run).run.coins).toBe(startLabFloor({ ...run, pendingTreasure: null }).run.coins);
  });

  it('hides none on the last floor, and waits for the Shop when a won climb goes on', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const base = createLabRunForFighter('Orange Tabby', seed);
      expect(startLabFloor({ ...base, floor: LAB_FINAL_FLOOR, relics: ['dread-banner'] }).fight.hiddenChestSlot).toBeNull();
    }
    const top = win(withChest(5, { floor: LAB_FINAL_FLOOR }));
    expect([top.phase, Boolean(top.pendingTreasure)]).toEqual(['victory', true]);
    const on = continueLabEndless(top);
    expect([on.phase, on.shop, Boolean(on.pendingTreasure)]).toEqual(['shop', null, true]);
  });

  it('comes back with the chest still closed when the app was closed on it', () => {
    const won = win(withChest(3));
    saveLabRun(won, null);
    expect(loadLabRun()?.run.pendingTreasure?.id).toBe(won.pendingTreasure!.id);
  });
});

describe('the chest, on screen', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('stands by your hero while the fight and its clock go on', () => {
    const { run, fight } = withChest();
    const s = render(wrap(<LabMode onExit={jest.fn()} devBoot={{ run, fight }} />));
    expect(s.getByTestId('lab-chest-carried')).toBeTruthy();
    expect(s.queryByTestId('lab-treasure-modal')).toBeNull();
    const clock = () => Number(/(\d+) seconds left/.exec(JSON.stringify(s.toJSON()))?.[1]);
    const before = clock();
    act(() => { jest.advanceTimersByTime(3000); });
    expect(clock()).toBeLessThan(before);
    s.unmount();
  });

  it('is opened before the Shop, and the Shop opens after it', () => {
    const s = render(wrap(<LabMode onExit={jest.fn()} devBoot={{ run: win(withChest()), fight: null }} />));
    expect(s.getByTestId('lab-treasure-modal')).toBeTruthy();
    expect(s.queryByTestId('lab-shop-view')).toBeNull();
    fireEvent.press(s.getByTestId('lab-treasure-choice-0'));
    expect(s.queryByTestId('lab-treasure-modal')).toBeNull();
    expect(s.getByTestId('lab-shop-view')).toBeTruthy();
    s.unmount();
  });

  it('opens ? Info above the chest for every choice kind (weapon, relic, craft, dare, evo, Lv 1..5 upgrade) without claiming or dismissing the chest', () => {
    const mixedChest: LabPendingTreasureChest = {
      id: 'chest-mixed-kinds',
      floor: 3,
      slotIndex: 4,
      peakRarity: 4,
      skipCoins: 21,
      choices: [
        { id: 'c0', kind: 'craft', itemId: 'craft-glass-6', rarity: 2 },
        { id: 'c1', kind: 'dare', itemId: 'glass_vow', rarity: 3 },
        { id: 'c2', kind: 'weapon', itemId: 'blast-powder', rarity: 4, branch: 'A' } as LabPendingTreasureChest['choices'][number],
      ],
    };
    const onClaim = jest.fn();
    const onSkip = jest.fn();
    const s = render(wrap(<LabTreasureChestModal chest={mixedChest} onClaimChoice={onClaim} onSkipForCoins={onSkip} />));

    // Craft choice
    fireEvent.press(s.getByTestId('lab-treasure-why-0'));
    let page = within(s.getByTestId('lab-item-explain'));
    expect(collectText(page.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('craft', 'craft-glass-6')!));
    fireEvent.press(page.getByTestId('lab-item-explain-got-it'));

    // Dare choice
    fireEvent.press(s.getByTestId('lab-treasure-why-1'));
    page = within(s.getByTestId('lab-item-explain'));
    expect(collectText(page.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('dare', 'glass_vow')!));
    fireEvent.press(page.getByTestId('lab-item-explain-got-it'));

    // Evolved weapon choice passes branch: 'A'
    fireEvent.press(s.getByTestId('lab-treasure-why-2'));
    page = within(s.getByTestId('lab-item-explain'));
    expect(collectText(page.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('weapon', 'blast-powder', 'A')!));
    fireEvent.press(page.getByTestId('lab-item-explain-got-it'));

    expect(onClaim).not.toHaveBeenCalled();
    expect(onSkip).not.toHaveBeenCalled();
    expect(s.getByTestId('lab-treasure-modal')).toBeTruthy();

    // Owned weapon in chest opens Lv 1..5 upgrade preview cleanly
    const ownedRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 19),
      weapons: ['flint-spark'],
      weaponSlots: [{ uid: 'w0', id: 'flint-spark', level: 2 }],
    };
    const upgradeChest: LabPendingTreasureChest = {
      ...mixedChest,
      id: 'chest-upgrade',
      choices: [
        { id: 'u0', kind: 'weapon', itemId: 'flint-spark', rarity: 2 },
        { id: 'r1', kind: 'relic', itemId: 'hot-spot', rarity: 2 },
        { id: 'r2', kind: 'relic', itemId: 'union-nova-cannon', rarity: 4 },
      ],
    };
    s.rerender(wrap(<LabTreasureChestModal chest={upgradeChest} run={ownedRun} onClaimChoice={onClaim} onSkipForCoins={onSkip} />));
    expect(collectText(s.getByTestId('lab-treasure-choice-0'))).toContain('Lv 2→3');
    fireEvent.press(s.getByTestId('lab-treasure-why-0'));
    page = within(s.getByTestId('lab-item-explain'));
    expect(page.getByTestId('lab-item-explain-levels')).toBeTruthy();
    fireEvent.press(page.getByTestId('lab-item-explain-got-it'));
    fireEvent.press(s.getByTestId('lab-treasure-why-2'));
    expect(collectText(s.getByTestId('lab-item-explain'))).toContain('Nova Cannon');
    expect(onClaim).not.toHaveBeenCalled();
    s.unmount();
  });

  it('displays the Treasure Map +20¢/copy bonus pill and adds it to the skip-for-coins readout', () => {
    const baseChest = createLabTreasurePreview(createLabRunForFighter('Corgi', 19), 2, 4);
    const chestWithMap = { ...baseChest, mapBonusCoins: 20 };
    const s = render(wrap(<LabTreasureChestModal chest={chestWithMap} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
    expect(collectText(s.getByTestId('lab-treasure-map-bonus'))).toContain('Treasure Map: +20 coins');
    expect(collectText(s.getByTestId('lab-treasure-skip'))).toContain(`Take ${baseChest.skipCoins + 20} coins instead`);
    s.unmount();

    // Also supports deriving from `run` prop (2 copies = +40 coins).
    const runWith2Maps = { ...createLabRunForFighter('Corgi', 19), relics: ['treasure-map', 'treasure-map'] };
    const s2 = render(wrap(<LabTreasureChestModal chest={baseChest} run={runWith2Maps} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
    expect(collectText(s2.getByTestId('lab-treasure-map-bonus'))).toContain('Treasure Map: +40 coins');
    expect(collectText(s2.getByTestId('lab-treasure-skip'))).toContain(`Take ${baseChest.skipCoins + 40} coins instead`);
    s2.unmount();
  });

  it('flags permanent max-heart costs right beside FREE on heart-priced Treasure Chest choices', () => {
    const heartChest: LabPendingTreasureChest = {
      id: 'chest-heart-costs',
      floor: 4,
      slotIndex: 4,
      peakRarity: 4,
      skipCoins: 24,
      choices: [
        { id: 'h0', kind: 'relic', itemId: 'glass-furnace', rarity: 4 },
        { id: 'h1', kind: 'relic', itemId: 'harvest-scythe', rarity: 3 },
        { id: 'h2', kind: 'relic', itemId: 'hot-spot', rarity: 2 },
      ],
    };
    const s = render(wrap(<LabTreasureChestModal chest={heartChest} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
    const c0 = s.getByTestId('lab-treasure-choice-0');
    const c1 = s.getByTestId('lab-treasure-choice-1');
    const c2 = s.getByTestId('lab-treasure-choice-2');
    expect(collectText(c0)).toContain('FREE');
    expect(collectText(c0)).toContain('−3');
    expect(c0.props.accessibilityLabel).toContain('costs 3 max hearts');
    expect(collectText(c1)).toContain('−1');
    expect(c1.props.accessibilityLabel).toContain('costs 1 max heart');
    expect(c2.props.accessibilityLabel).not.toContain('costs');
    s.unmount();
  });

  it('disables and dims unaffordable heart-cost chest rewards as "Low hearts" so a 1-heart player cannot soft-lock', () => {
    const heartChest: LabPendingTreasureChest = {
      id: 'chest-low-hearts-lock-guard',
      floor: 4,
      slotIndex: 4,
      peakRarity: 4,
      skipCoins: 24,
      choices: [
        { id: 'h0', kind: 'relic', itemId: 'harvest-scythe', rarity: 3 },
        { id: 'h1', kind: 'relic', itemId: 'glass-furnace', rarity: 4 },
        { id: 'h2', kind: 'relic', itemId: 'hot-spot', rarity: 2 },
      ],
    };
    const lowHeartRun = { ...createLabRunForFighter('Corgi', 19), hearts: 1, maxHearts: 5 };
    const onClaim = jest.fn();
    const onSkip = jest.fn();
    const s = render(wrap(<LabTreasureChestModal chest={heartChest} run={lowHeartRun} onClaimChoice={onClaim} onSkipForCoins={onSkip} />));

    const c0 = s.getByTestId('lab-treasure-choice-0');
    const c1 = s.getByTestId('lab-treasure-choice-1');
    const c2 = s.getByTestId('lab-treasure-choice-2');
    expect(collectText(c0)).toContain('Low hearts');
    expect(collectText(c1)).toContain('Low hearts');
    expect(collectText(c2)).toContain('FREE');
    expect(c0.props.accessibilityState?.disabled).toBe(true);
    expect(c1.props.accessibilityState?.disabled).toBe(true);
    expect(c2.props.accessibilityState?.disabled).toBe(false);

    // Pressing unaffordable −1♥ / −3♥ choices does not fire onClaimChoice or lock out other actions
    fireEvent.press(c0);
    fireEvent.press(c1);
    expect(onClaim).not.toHaveBeenCalled();

    // ? Info still opens on unaffordable choices
    fireEvent.press(s.getByTestId('lab-treasure-why-1'));
    expect(s.getByTestId('lab-item-explain')).toBeTruthy();
    fireEvent.press(within(s.getByTestId('lab-item-explain')).getByTestId('lab-item-explain-got-it'));

    // Affordable choice (and skip) still work normally afterward
    fireEvent.press(c2);
    expect(onClaim).toHaveBeenCalledWith(2);
    s.unmount();

    // At 2 hearts: −1♥ is affordable (FREE), −3♥ stays disabled (Low hearts)
    const twoHeartRun = { ...lowHeartRun, hearts: 2 };
    const s2 = render(wrap(<LabTreasureChestModal chest={heartChest} run={twoHeartRun} onClaimChoice={onClaim} onSkipForCoins={onSkip} />));
    expect(collectText(s2.getByTestId('lab-treasure-choice-0'))).toContain('FREE');
    expect(s2.getByTestId('lab-treasure-choice-0').props.accessibilityState?.disabled).toBe(false);
    expect(collectText(s2.getByTestId('lab-treasure-choice-1'))).toContain('Low hearts');
    expect(s2.getByTestId('lab-treasure-choice-1').props.accessibilityState?.disabled).toBe(true);
    s2.unmount();
  });

  it('fits compact phone (375x667), landscape phone (667x375), and desktop (1280x800) with all 3 ? Info tabs rendered', () => {
    const dimSpy = jest.spyOn(require('react-native'), 'useWindowDimensions');
    const chest = createLabTreasurePreview(createLabRunForFighter('Corgi', 19), 2, 4);
    try {
      for (const dims of [
        { width: 375, height: 667, scale: 2, fontScale: 1 },
        { width: 667, height: 375, scale: 2, fontScale: 1 },
        { width: 1280, height: 800, scale: 2, fontScale: 1 },
      ]) {
        dimSpy.mockReturnValue(dims);
        const s = render(wrap(<LabTreasureChestModal chest={chest} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
        for (const i of [0, 1, 2]) {
          expect(s.getByTestId(`lab-treasure-choice-${i}`)).toBeTruthy();
          expect(s.getByTestId(`lab-treasure-why-${i}`)).toBeTruthy();
        }
        s.unmount();
      }
    } finally {
      dimSpy.mockRestore();
    }
  });

  it('uses locked-chest ribbon icon and disables maxed Lv 5 weapons, belt-full weapons, and 0-unevolved master-anvil cleanly', () => {
    const base = createLabRunForFighter('Panda', 7711);
    const fullRun: LabRunState = {
      ...base,
      floor: 4,
      weapons: ['trash-compactor', 'blast-powder', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'w0', id: 'trash-compactor', level: 5, evolvedBranch: 'A' },
        { uid: 'w1', id: 'blast-powder', level: 2, evolvedBranch: 'A' },
        { uid: 'w2', id: 'prismatic-ray', level: 2, evolvedBranch: 'B' },
      ],
      evolvedWeapons: ['trash-compactor', 'blast-powder', 'prismatic-ray'],
      evolvedBranches: { 'trash-compactor': 'A', 'blast-powder': 'A', 'prismatic-ray': 'B' },
    };
    const chest: LabPendingTreasureChest = {
      id: 'chest-r7-guards',
      floor: 4,
      slotIndex: 4,
      peakRarity: 4,
      skipCoins: 24,
      choices: [
        { id: 'c0', kind: 'weapon', itemId: 'trash-compactor', rarity: 3 },
        { id: 'c1', kind: 'weapon', itemId: 'flint-spark', rarity: 2 },
        { id: 'c2', kind: 'relic', itemId: 'master-anvil', rarity: 4 },
      ],
    };
    const onClaim = jest.fn();
    const s = render(wrap(<LabTreasureChestModal chest={chest} run={fullRun} onClaimChoice={onClaim} onSkipForCoins={jest.fn()} />));

    // Ribbon uses locked-chest icon (matching board Hidden Chest mark), not Greedy Chest mimic
    const modalText = collectText(s.getByTestId('lab-treasure-modal'));
    expect(modalText).toContain('lorc/locked-chest');
    expect(modalText).not.toContain('skoll/open-treasure-chest');

    // c0: owned Lv 5 weapon shows Max Lv 5 (preserving Lv 5 preview, NOT Lv 1) & disabled
    const c0 = s.getByTestId('lab-treasure-choice-0');
    expect(collectText(c0)).toContain('Max Lv 5');
    expect(collectText(c0)).toContain('Lv 5');
    expect(c0.props.accessibilityState?.disabled).toBe(true);

    // c1: new weapon on 3/3 Panda belt shows Belt full & disabled
    const c1 = s.getByTestId('lab-treasure-choice-1');
    expect(collectText(c1)).toContain('Belt full');
    expect(c1.props.accessibilityState?.disabled).toBe(true);

    // c2: master-anvil with 0 unevolved weapons shows All evolved & disabled
    const c2 = s.getByTestId('lab-treasure-choice-2');
    expect(collectText(c2)).toContain('All evolved');
    expect(c2.props.accessibilityState?.disabled).toBe(true);

    fireEvent.press(c0);
    fireEvent.press(c1);
    fireEvent.press(c2);
    expect(onClaim).not.toHaveBeenCalled();
    s.unmount();
  });

  it('wraps LabPriceTag inside narrow mobile rails and omits redundant heartCost on compact Low hearts pills (0px clip)', () => {
    const dimSpy = jest.spyOn(require('react-native'), 'useWindowDimensions');
    const heartChest: LabPendingTreasureChest = {
      id: 'chest-r8-mobile-clip',
      floor: 4,
      slotIndex: 4,
      peakRarity: 3,
      skipCoins: 24,
      choices: [
        { id: 'h0', kind: 'relic', itemId: 'glass-lance', rarity: 3 },
        { id: 'h1', kind: 'weapon', itemId: 'proximity-mine', rarity: 2 },
        { id: 'h2', kind: 'relic', itemId: 'hot-spot', rarity: 2 },
      ],
    };
    const lowRun = { ...createLabRunForFighter('Corgi', 8201), hearts: 1, maxHearts: 5 };
    try {
      // Mobile 375x667 (compact row rail 54px): LabPriceTag wraps cleanly & omits redundant −1 on Low hearts
      dimSpy.mockReturnValue({ width: 375, height: 667, scale: 2, fontScale: 1 });
      const mob = render(wrap(<LabTreasureChestModal chest={heartChest} run={lowRun} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
      const mobPrice = mob.getByTestId('lab-treasure-price-0');
      const mobStyle = StyleSheet.flatten(mobPrice.props.style);
      expect(mobStyle.flexWrap).toBe('wrap');
      expect(mobStyle.justifyContent).toBe('center');
      expect(mobStyle.maxWidth).toBe('100%');
      expect(collectText(mobPrice)).toBe('Low hearts');
      mob.unmount();

      // Desktop 1280x800 (wide tile): keeps Low hearts + −1 heartCost together
      dimSpy.mockReturnValue({ width: 1280, height: 800, scale: 2, fontScale: 1 });
      const desk = render(wrap(<LabTreasureChestModal chest={heartChest} run={lowRun} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
      const deskPrice = desk.getByTestId('lab-treasure-price-0');
      expect(collectText(deskPrice)).toContain('Low hearts');
      expect(collectText(deskPrice)).toContain('−1');
      desk.unmount();
    } finally {
      dimSpy.mockRestore();
    }
  });

  it('registers Android Back handler to absorb hardware Back mid-chest and yields to ? Info while open', () => {
    const origOS = Platform.OS;
    const listeners: (() => boolean | null | undefined)[] = [];
    const removeMock = jest.fn();
    const backSpy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_evt, cb) => {
      listeners.push(cb);
      return { remove: removeMock };
    });
    const chest = createLabTreasurePreview(createLabRunForFighter('Corgi', 8202), 2, 4);
    try {
      (Platform as { OS: string }).OS = 'android';
      const s = render(wrap(<LabTreasureChestModal chest={chest} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
      expect(backSpy).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
      const chestHandler = listeners[listeners.length - 1];
      // Absorbs Android Back once cards are ready without exiting
      expect(chestHandler()).toBe(true);

      // Opening ? Info removes chest's Back listener so LabItemExplain owns Back
      const removesBefore = removeMock.mock.calls.length;
      fireEvent.press(s.getByTestId('lab-treasure-why-0'));
      expect(removeMock.mock.calls.length).toBeGreaterThan(removesBefore);

      // Closing ? Info re-subscribes the chest's Back handler
      const addsBefore = backSpy.mock.calls.length;
      fireEvent.press(within(s.getByTestId('lab-item-explain')).getByTestId('lab-item-explain-got-it'));
      expect(backSpy.mock.calls.length).toBeGreaterThan(addsBefore);
      s.unmount();
    } finally {
      (Platform as { OS: string }).OS = origOS;
      backSpy.mockRestore();
    }
  });

  it('shows compact Pure Optics partial-pause pill & a11y note on claimable chest choices and omits it on blocked/unaffected choices', () => {
    const opticsRun: LabRunState = {
      ...createLabRunForFighter('Corgi', 10201),
      floor: 4,
      hearts: 6,
      maxHearts: 6,
      weapons: ['snowball'],
      weaponSlots: [{ uid: 'w0', id: 'snowball', level: 2, evolvedBranch: 'A' }],
      evolvedWeapons: ['snowball'],
      evolvedBranches: { snowball: 'A' },
      relics: ['pure-optics-rig', 'amber-hammer'],
    };
    const partialChest: LabPendingTreasureChest = {
      id: 'chest-r10-partial-optics',
      floor: 4,
      slotIndex: 2,
      peakRarity: 4,
      skipCoins: 24,
      choices: [
        { id: 'p0', kind: 'weapon', itemId: 'snowball', rarity: 2 },
        { id: 'p1', kind: 'weapon', itemId: 'prism-compass', rarity: 3 },
        { id: 'p2', kind: 'relic', itemId: 'jackpot-crown', rarity: 4 },
      ],
    };
    const s1 = render(wrap(<LabTreasureChestModal chest={partialChest} run={opticsRun} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
    for (const i of [0, 1, 2]) {
      expect(collectText(s1.getByTestId(`lab-treasure-partial-paused-${i}`))).toBe('Blast paused · Pure Optics Rig');
      expect(s1.getByTestId(`lab-treasure-choice-${i}`).props.accessibilityLabel).toContain('Blast paused by Pure Optics Rig');
    }
    s1.unmount();

    // Active Tar Detonator & Chroma Supernova show pill; fully paused Blast Powder & unaffected Prismatic Ray do not
    const mixChest: LabPendingTreasureChest = {
      ...partialChest,
      id: 'chest-r10-partial-mix',
      choices: [
        { id: 'm0', kind: 'relic', itemId: 'tar-detonator', rarity: 2 },
        { id: 'm1', kind: 'weapon', itemId: 'blast-powder', rarity: 2 },
        { id: 'm2', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2 },
      ],
    };
    const s2 = render(wrap(<LabTreasureChestModal chest={mixChest} run={opticsRun} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />));
    expect(collectText(s2.getByTestId('lab-treasure-partial-paused-0'))).toBe('Blast paused · Pure Optics Rig');
    expect(s2.getByTestId('lab-treasure-choice-0').props.accessibilityLabel).toContain('Blast paused by Pure Optics Rig');
    expect(s2.queryByTestId('lab-treasure-partial-paused-1')).toBeNull();
    expect(s2.queryByTestId('lab-treasure-partial-paused-2')).toBeNull();
    s2.unmount();

    // Low-heart blocked Jackpot Crown (2 hearts <= 2♥ price) omits partial-pause pill
    const lowHeartView = render(
      wrap(<LabTreasureChestModal chest={partialChest} run={{ ...opticsRun, hearts: 2 }} onClaimChoice={jest.fn()} onSkipForCoins={jest.fn()} />)
    );
    expect(lowHeartView.queryByTestId('lab-treasure-partial-paused-2')).toBeNull();
    lowHeartView.unmount();
  });

  it('labels master-anvil "Paused" under Pure Optics Rig when unevolved weapons are all Optics-paused, and keeps "All evolved" when truly evolved', () => {
    const anvilChest: LabPendingTreasureChest = {
      id: 'chest-r11-anvil-optics',
      floor: 4,
      slotIndex: 2,
      peakRarity: 4,
      skipCoins: 24,
      choices: [
        { id: 'a0', kind: 'relic', itemId: 'master-anvil', rarity: 4 },
        { id: 'a1', kind: 'relic', itemId: 'hot-spot', rarity: 2 },
        { id: 'a2', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2 },
      ],
    };
    const base = createLabRunForFighter('Corgi', 11201);

    // 1. Only unevolved Blast/Fire weapon owned under Pure Optics Rig -> Paused (NOT All evolved)
    const pausedOnlyRun: LabRunState = {
      ...base,
      floor: 4,
      relics: ['pure-optics-rig'],
      weapons: ['blast-powder'],
      weaponSlots: [{ uid: 'w0', id: 'blast-powder', level: 1 }],
      evolvedWeapons: [],
      evolvedBranches: {},
      freeEvoTokens: 0,
    };
    const onClaim = jest.fn();
    const s1 = render(wrap(<LabTreasureChestModal chest={anvilChest} run={pausedOnlyRun} onClaimChoice={onClaim} onSkipForCoins={jest.fn()} />));
    const c0 = s1.getByTestId('lab-treasure-choice-0');
    expect(collectText(s1.getByTestId('lab-treasure-price-0'))).toBe('Paused');
    expect(collectText(c0)).not.toContain('All evolved');
    expect(c0.props.accessibilityLabel).toContain('paused by Pure Optics Rig');
    expect(c0.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(c0);
    expect(onClaim).not.toHaveBeenCalled();
    s1.unmount();

    // 2. Mixed belt: evolved Prismatic Ray + unevolved Optics-paused Blast Powder -> still Paused
    const mixedPausedRun: LabRunState = {
      ...pausedOnlyRun,
      weapons: ['blast-powder', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 1 },
        { uid: 'w1', id: 'prismatic-ray', level: 2, evolvedBranch: 'A' },
      ],
      evolvedWeapons: ['prismatic-ray'],
      evolvedBranches: { 'prismatic-ray': 'A' },
    };
    const s2 = render(wrap(<LabTreasureChestModal chest={anvilChest} run={mixedPausedRun} onClaimChoice={onClaim} onSkipForCoins={jest.fn()} />));
    expect(collectText(s2.getByTestId('lab-treasure-price-0'))).toBe('Paused');
    expect(s2.getByTestId('lab-treasure-choice-0').props.accessibilityLabel).toContain('paused by Pure Optics Rig');
    s2.unmount();

    // 3. Every owned weapon genuinely evolved (even with Pure Optics Rig) -> All evolved
    const allEvolvedRun: LabRunState = {
      ...mixedPausedRun,
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 1, evolvedBranch: 'A' },
        { uid: 'w1', id: 'prismatic-ray', level: 2, evolvedBranch: 'A' },
      ],
      evolvedWeapons: ['blast-powder', 'prismatic-ray'],
      evolvedBranches: { 'blast-powder': 'A', 'prismatic-ray': 'A' },
    };
    const s3 = render(wrap(<LabTreasureChestModal chest={anvilChest} run={allEvolvedRun} onClaimChoice={onClaim} onSkipForCoins={jest.fn()} />));
    expect(collectText(s3.getByTestId('lab-treasure-price-0'))).toBe('All evolved');
    expect(s3.getByTestId('lab-treasure-choice-0').props.accessibilityLabel).toContain('all weapons already evolved');
    s3.unmount();
  });
});

describe('YOU WIN!', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const overlay = (over: Partial<React.ComponentProps<typeof KillCamOverlay>> = {}) => (
    <KillCamOverlay blow={{ id: 1, damage: 90 }} heartsLeft={4} foeName="Scout Bloop" anchors={makeStubAnchors({})} stageSize={{ w: 390, h: 844 }} impactDelayMs={80} holdMs={1800} {...over} />
  );

  it('says it over the slow motion, and a tap meant for a card does not skip past it', () => {
    const onSkip = jest.fn();
    const s = render(overlay({ onSkip }));
    act(() => { jest.advanceTimersByTime(400); });
    expect(s.queryByTestId('kill-cam-skip')).toBeNull();
    expect(onSkip).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(200); });
    expect(s.getByTestId('lab-you-win').props.accessibilityLabel).toBe('You win! Scout Bloop is beaten!');
    act(() => { jest.advanceTimersByTime(600); });
    fireEvent.press(s.getByTestId('kill-cam-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
    s.unmount();
  });

  it('says it without movement too', () => {
    const s = render(overlay({ reduced: true, heartsLeft: 1 }));
    act(() => { jest.advanceTimersByTime(50); });
    expect(s.getByTestId('lab-you-win-line').props.children).toBe('With 1 heart left!');
    s.unmount();
  });
});
