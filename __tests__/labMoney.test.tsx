/**
 * The purse. Every number of coins a player reads must be the number of coins they have: after buying, evolving,
 * gifting, being gifted, coming back, trying again and playing a very long Set.
 */
import React from 'react';
import { act, fireEvent, render, type RenderAPI } from '@testing-library/react-native';
import { LabMode } from '@/lab/LabMode';
import { LabShopView } from '@/lab/LabShopView';
import type { LabRunState } from '@/lab/types';
import { allSets } from '@/utils/setMath';
import {
  advanceAfterLabFloorWin, createLabRunForFighter, evolveLabWeapon, LAB_EVOLVE_SHOP_COST, LAB_MAX_CHAIN_STEPS, resolveLabMatch, retryLabFloor, startLabFloor,
} from '@/lab/engine';
import type { CoopRoomSnapshot, CoopServerMessage } from '@/coop/protocol';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { makeCoopFightSnapshot, makeCoopPlayer, makeCoopRoomSnapshot, MockCoopClient, noop } from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn(() => Promise.resolve()), triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const purse = (s: RenderAPI): number => Number([s.getByTestId('lab-shop-coins-total').props.children].flat().join('').replace(/[^\d-]/g, ''));

const wonShop = (coins: number): LabRunState => {
  const started = startLabFloor({ ...createLabRunForFighter('Axolotl', 9001), coins });
  return advanceAfterLabFloorWin(started.run, { ...started.fight, status: 'won', foeHp: 0 });
};
const shopOf = (run: LabRunState) => wrap(
  <LabShopView run={run} funRating={null} funTags={[]} onRateFight={noop} onBuyOffer={noop} onToggleLock={noop} onReroll={noop} onHeal={noop}
    onOpenEvoModal={noop} onNextFloor={noop} onOpenBuild={noop} onOpenBreakdown={noop} onExit={noop} />,
);

describe('the purse in the Shop', () => {
  it('shows what you have after evolving, though the Shop was closed and opened again', () => {
    const before = wonShop(200);
    const first = render(shopOf(before));
    expect(purse(first)).toBe(before.coins);
    first.unmount();
    const after = evolveLabWeapon({ ...before, freeEvoTokens: 0 }, before.weapons[0]);
    expect(after.coins).toBe(before.coins - LAB_EVOLVE_SHOP_COST);
    const again = render(shopOf(after));
    expect(purse(again)).toBe(after.coins);
    expect(again.queryByTestId('lab-shop-coin-earned')).toBeNull();
  });

  it('does not stick when the coins go down and come back to the same number', () => {
    const run = wonShop(100);
    const s = render(shopOf(run));
    s.rerender(shopOf({ ...run, coins: run.coins - 15 }));
    expect(purse(s)).toBe(run.coins - 15);
    s.rerender(shopOf(run));
    expect(purse(s)).toBe(run.coins);
  });
});

describe('coins in the rules', () => {
  it('shows every coin a Set paid, also the ones past the last step that is played', () => {
    const items = ['ink-spectrum', 'gilded-tethers', 'gilded-tethers', 'echo-mint', 'chain-reaction', 'chalk-stencil', 'anvil-quake', 'volatile-tethers', 'bolt-surge', 'rainbow-mint', 'coin-beam', 'singularity-crown'];
    let capped = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const base = createLabRunForFighter('Orange Tabby', seed);
      let { run, fight } = startLabFloor({ ...base, relics: [...base.relics, ...items], attrs: { ...base.attrs, bonusEchoPct: 250, bonusBlastPct: 200, bonusLaserPct: 200 } }, { foeMaxHpOverride: 9_000_000 });
      for (let i = 0; i < 4; i++) {
        const res = resolveLabMatch(run, fight, allSets(fight.board, fight.activeAttributes)[0]);
        if (res.steps.length >= LAB_MAX_CHAIN_STEPS) capped += 1;
        expect(res.totalCoins).toBe(res.run.coins - run.coins);
        ({ run, fight } = res);
      }
    }
    expect(capped).toBeGreaterThan(0);
  });

  it('Piggy Bank pays once a floor: again on a new try, not again on coming back', () => {
    const base = { ...createLabRunForFighter('Orange Tabby', 7), coins: 100, relics: ['piggy-bank'] };
    const { run } = startLabFloor(base);
    expect(run.coins).toBe(120);
    expect(retryLabFloor({ ...run, coins: 160, phase: 'defeat', hearts: 0 })!.run.coins).toBe(120);
    const back = startLabFloor(run, { rejoining: true }).run;
    expect(back.coins).toBe(120);
    expect(retryLabFloor({ ...back, phase: 'defeat', hearts: 0 })!.run.coins).toBe(120);
  });
});

describe('gifts between friends', () => {
  const snap = (over: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot => makeCoopRoomSnapshot({
    code: 'PEAK', mode: 'lab', phase: 'lobby', act: 1, floor: 1, seed: 4242,
    players: [
      makeCoopPlayer({ playerId: 'p_host', role: 'host', name: 'Host', fighter: 'Corgi', ready: true, connected: true, hearts: 8, maxHearts: 8 }),
      makeCoopPlayer({ playerId: 'p_me', role: 'guest', name: 'Me', fighter: 'Orange Tabby', ready: true, connected: true, hearts: 8, maxHearts: 8 }),
    ],
    ...over,
  });
  const fight = makeCoopFightSnapshot({ fightId: 'peak-PEAK-f1', nodeId: 'lab-f1', foeName: 'Scout Bloop', bossHp: 300, bossMaxHp: 300, timerSec: 75, timerRemainingMs: 75_000 });
  const won = { ...fight, bossHp: 0, outcome: 'victory' as const };
  const gift = (from: string, to: string, seq: number): CoopServerMessage => ({
    type: 'GIFT_RECEIVED', fromPlayerId: from, toPlayerId: to, kind: 'shop_gift', shopGift: { giftType: 'heal', healAmount: 1, label: '+15¢ & +1 ♥ Care Package' }, label: 'coins:15', seq,
  });

  let me: MockCoopClient, sendGift: jest.Mock, spy: jest.SpyInstance;
  beforeEach(() => {
    jest.useFakeTimers();
    spy = jest.spyOn(require('@/coop/useCoopRoomSession'), 'loadDefaultCoopClient');
    spy.mockImplementation(() => {
      me = new MockCoopClient({ playerId: 'p_me' });
      sendGift = jest.fn(() => true);
      Object.assign(me, { sendGift });
      return me;
    });
  });
  afterEach(() => { spy.mockRestore(); jest.useRealTimers(); });

  const beatFloorOne = (): RenderAPI => {
    const s = render(wrap(<LabMode onExit={noop} initialCoopCode="PEAK" />));
    act(() => { me.emitStatus('connected'); me.emitSnapshot(snap()); });
    act(() => { me.emitMessage({ type: 'FIGHT_STARTED', fight, seq: 5 }); me.emitSnapshot(snap({ phase: 'fight', fight, seq: 6 })); });
    act(() => { me.emitMessage({ type: 'FIGHT_ENDED', outcome: 'victory', reason: 'boss_ko', fight: won, nextPhase: 'shop', seq: 10 }); me.emitSnapshot(snap({ phase: 'shop', floor: 2, fight: won, seq: 11 })); });
    return s;
  };
  const toShop = () => act(() => { jest.advanceTimersByTime(12_000); });

  it('takes the coins from the giver once the gift has arrived, and never tells them "+15"', () => {
    const s = beatFloorOne();
    toShop();
    const had = purse(s);
    fireEvent.press(s.getByTestId('lab-shop-gift-ally'));
    expect(sendGift).toHaveBeenCalledTimes(1);
    expect(purse(s)).toBe(had);
    act(() => me.emitMessage(gift('p_me', 'p_host', 12)));
    expect(purse(s)).toBe(had - 15);
    expect(JSON.stringify(s.toJSON())).not.toContain('+15');
    expect(s.getByTestId('lab-shop-gift-ally')).toBeTruthy();
    fireEvent.press(s.getByTestId('lab-shop-gift-ally'));
    expect(sendGift).toHaveBeenCalledTimes(1);
    act(() => me.emitMessage(gift('p_host', 'p_me', 13)));
    expect(purse(s)).toBe(had);
  });

  it('keeps the coins when the server says no, and when the friend is away', () => {
    const s = beatFloorOne();
    toShop();
    const had = purse(s);
    fireEvent.press(s.getByTestId('lab-shop-gift-ally'));
    act(() => me.emitMessage({ type: 'ERROR', code: 'INVALID_MESSAGE', message: 'You have already used your gift allowance at this stop.' } as CoopServerMessage));
    expect(purse(s)).toBe(had);
    const away = snap({ phase: 'shop', floor: 2, fight: won, seq: 14 });
    act(() => me.emitSnapshot({ ...away, players: away.players.map(p => (p.playerId === 'p_host' ? { ...p, connected: false } : p)) }));
    fireEvent.press(s.getByTestId('lab-shop-gift-ally'));
    expect(sendGift).toHaveBeenCalledTimes(1);
    expect(purse(s)).toBe(had);
  });

  it('keeps a gift that arrives while the last blow still plays', () => {
    const plain = beatFloorOne();
    toShop();
    const without = purse(plain);
    plain.unmount();
    const s = beatFloorOne();
    act(() => me.emitMessage(gift('p_host', 'p_me', 12)));
    toShop();
    expect(purse(s)).toBe(without + 15);
  });
});
