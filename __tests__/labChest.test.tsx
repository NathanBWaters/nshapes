/**
 * The Treasure Chest of a floor: found in the fight without stopping it, opened after the win and before the Shop. And the
 * words that say you won.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import CoopLobby from '@/coop/components/CoopLobby';
import KillCamOverlay from '@/fx/KillCamOverlay';
import { LAB_RELIC_MAP } from '@/lab/catalog';
import {
  advanceAfterLabFloorWin, continueLabEndless, claimLabTreasureChoice, createLabRunForFighter, createLabTreasurePreview, LAB_FINAL_FLOOR, LAB_SHOP_SIZE,
  skipLabTreasureChest, startLabFloor,
} from '@/lab/engine';
import { LabMode } from '@/lab/LabMode';
import { loadLabRun, saveLabRun } from '@/lab/runSave';
import type { LabFightState, LabRunState } from '@/lab/types';
import { makeStubAnchors } from './testUtils/audioFxTestHarness';
import { coopLobbyProps } from './testUtils/coopSpireTestHarness';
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
  });

  it('is opened before the Shop, and the Shop opens after it', () => {
    const s = render(wrap(<LabMode onExit={jest.fn()} devBoot={{ run: win(withChest()), fight: null }} />));
    expect(s.getByTestId('lab-treasure-modal')).toBeTruthy();
    expect(s.queryByTestId('lab-shop-view')).toBeNull();
    fireEvent.press(s.getByTestId('lab-treasure-choice-0'));
    expect(s.queryByTestId('lab-treasure-modal')).toBeNull();
    expect(s.getByTestId('lab-shop-view')).toBeTruthy();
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
  });

  it('says it without movement too', () => {
    const s = render(overlay({ reduced: true, heartsLeft: 1 }));
    act(() => { jest.advanceTimersByTime(50); });
    expect(s.getByTestId('lab-you-win-line').props.children).toBe('With 1 heart left!');
  });
});

describe('joining a party', () => {
  it('shows no made-up code in the empty box', () => {
    const s = render(wrap(<CoopLobby {...coopLobbyProps({ roomCode: null })} />));
    expect(s.getByTestId('coop-join-input').props.placeholder).toMatch(/^[-–\s]*$/);
  });
});
