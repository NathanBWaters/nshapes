/**
 * What makes the game kind to somebody new: the easiest difficulty, a first climb that brings one new thing at a time,
 * a Shop of three cards, and prizes that are handed over one by one.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { LAB_FINAL_FLOOR, LAB_SHOP_SIZE, advanceAfterLabFloorWin, createLabRunForFighter, generateLabShop, rerollLabShop, startLabFloor, toggleLabShopLock } from '@/lab/engine';
import { LAB_DIFFICULTIES, labDifficulty, labDifficultyFromWire, labDifficultyToWire, labEnemyFor } from '@/lab/difficulty';
import { foeHasSomethingToSay } from '@/lab/LabFoeIntro';
import { LabMode } from '@/lab/LabMode';
import { labItemInfo } from '@/lab/LabItemCard';
import { winPrizes } from '@/lab/LabWinRewards';
import { LabWinScreen } from '@/lab/LabWinScreen';
import { loadSummitProgress, markDemoDone, markTaught } from '@/lab/progress';
import { loadLabRun } from '@/lab/runSave';
import { LAB_FIRST_HERO, LAB_STARTING_HEROES } from '@/lab/signatures';
import { storage } from '@/utils/storage';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { collectText, noop } from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn(() => Promise.resolve()), triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

beforeEach(() => { storage.clearAll(); });

describe('Relaxed', () => {
  it('is Standard with twice its time, against foes that do nothing until the boss', () => {
    for (let floor = 1; floor <= LAB_FINAL_FLOOR; floor++) {
      for (const seed of [1, 2, 3]) {
        const easy = labEnemyFor(floor, 'relaxed', { seed }), normal = labEnemyFor(floor, 'standard', { seed });
        expect([floor, easy.hp]).toEqual([floor, normal.hp]);
        expect(easy.timerSec / normal.timerSec).toBeCloseTo(2, 1);
        expect([floor, Boolean(easy.abilityId)]).toEqual([floor, floor === LAB_FINAL_FLOOR]);
        const run = { ...createLabRunForFighter('Panda', seed, { difficulty: 'relaxed' }), floor };
        expect([floor, foeHasSomethingToSay(run)]).toEqual([floor, floor === LAB_FINAL_FLOOR]);
      }
    }
  });

  it('is what a new player is offered first, and older versions of the app in the same party read it as Standard', () => {
    expect([LAB_DIFFICULTIES[0].id, loadSummitProgress().lastDifficulty]).toEqual(['relaxed', 'relaxed']);
    for (const d of LAB_DIFFICULTIES) expect(labDifficultyFromWire(labDifficultyToWire(d.id))).toBe(d.id);
    expect(labDifficultyToWire('relaxed').ascension).toBe(labDifficultyToWire('standard').ascension);
    expect(labDifficulty('standard').id).toBe('standard');
  });
});

describe('a first climb', () => {
  it('starts with Color and Shape, and brings one new trait on each of the next two floors', () => {
    for (const hero of LAB_STARTING_HEROES) for (const difficulty of ['relaxed', 'standard'] as const) for (let seed = 1; seed <= 12; seed++) {
      const plan = createLabRunForFighter(hero, seed, { difficulty, isFirstRun: true }).floorTraitPlan!;
      const known = new Set<string>(['shape', 'color']);
      expect([...plan[1].start].sort()).toEqual(['color', 'shape']);
      for (const floor of [2, 3]) {
        const fresh = plan[floor].start.filter(t => !known.has(t));
        expect([hero, seed, floor, fresh.length]).toEqual([hero, seed, floor, 1]);
        fresh.forEach(t => known.add(t));
      }
      // Nothing changes in the middle of the first two fights.
      expect([plan[1].shift, plan[2].shift]).toEqual([undefined, undefined]);
    }
  });

  it('has no glowing chest card in the first fight, and one in the second', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const run = createLabRunForFighter(LAB_FIRST_HERO, seed, { difficulty: 'relaxed', isFirstRun: true });
      expect([seed, startLabFloor(run).fight.hiddenChestSlot ?? null]).toEqual([seed, null]);
      expect([seed, typeof startLabFloor({ ...run, floor: 2 }).fight.hiddenChestSlot]).toEqual([seed, 'number']);
    }
  });

  it('opens with a fight that shows the foe, the clock and the board, and no numbers', () => {
    markDemoDone();
    markTaught(['color', 'shape']);
    const screen = render(wrap(<LabMode onExit={noop} />));
    expect(screen.getByTestId(`lab-hero-${LAB_FIRST_HERO}`)).toBeTruthy();
    fireEvent.press(screen.getByTestId('lab-start-run'));
    fireEvent.press(screen.getByTestId('lab-difficulty-relaxed'));
    expect(loadLabRun()!.run).toMatchObject({ difficulty: 'relaxed', fighter: LAB_FIRST_HERO, isFirstRun: true });
    expect(screen.getByTestId('lab-enemy-hp')).toBeTruthy();
    for (const id of ['lab-speed-toggle', 'lab-hero-tell']) expect([id, screen.queryByTestId(id)]).toEqual([id, null]);
    expect(collectText(screen.toJSON())).toMatch(/Find any Match/);
  });
});

describe('the Shop', () => {
  it('has three cards and one free Roll, every time, and a locked card is still there in the next one', () => {
    for (let floor = 2; floor <= 9; floor++) for (let seed = 1; seed <= 10; seed++) {
      const { run } = generateLabShop({ ...createLabRunForFighter('Panda', seed), floor, coins: 60 }, 0);
      expect([run.shop!.offers.length, run.shop!.freeRerollsLeft]).toEqual([LAB_SHOP_SIZE, 1]);
      const rolled = rerollLabShop(run);
      expect([rolled.coins, rolled.shop!.offers.length, rolled.shop!.freeRerollsLeft]).toEqual([60, LAB_SHOP_SIZE, 0]);
      const kept = toggleLabShopLock(run, 1);
      expect(rerollLabShop(kept).shop!.offers.map(o => o.itemId)).toContain(run.shop!.offers[1].itemId);
    }
  });
});

describe('what a win brings', () => {
  it('a won floor has a screen of its own: the coins, what grew, and one button', () => {
    const f = startLabFloor(createLabRunForFighter('Panda', 5));
    const won = advanceAfterLabFloorWin(f.run, { ...f.fight, foeHp: 0, status: 'won' });
    const onNext = jest.fn();
    const chest = { ...won, pendingTreasure: null };
    const screen = render(wrap(<LabWinScreen run={chest} onNext={onNext} onExit={noop} topInset={0} bottomInset={0} />));
    expect(screen.getByTestId('lab-win-coins')).toBeTruthy();
    expect(screen.queryByTestId('lab-shop-offer-0')).toBeNull();
    fireEvent.press(screen.getByTestId('lab-win-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('prizes come one at a time: the hardest look first, then the hero, then the item', () => {
    const prizes = winPrizes({ runId: 'r', hero: 'Sly Fox', item: 'iron-bamboo', looks: ['standard', 'challenging'] }, 'Panda');
    expect(prizes.map(p => (p.kind === 'look' ? p.look.difficulty : p.kind === 'hero' ? p.hero : p.item.name))).toEqual(['challenging', 'standard', 'Sly Fox', labItemInfo('relic', 'iron-bamboo')!.name]);
    expect(winPrizes(null, 'Panda')).toEqual([]);
  });
});
