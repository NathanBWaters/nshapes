/**
 * The purse. Every number of coins a player reads must be the number of coins they have: after buying, evolving,
 * coming back, trying again and playing a very long Set.
 */
import React from 'react';
import { render, type RenderAPI } from '@testing-library/react-native';
import { LabShopView } from '@/lab/LabShopView';
import type { LabRunState } from '@/lab/types';
import { allSets } from '@/utils/setMath';
import {
  advanceAfterLabFloorWin, createLabRunForFighter, evolveLabWeapon, LAB_MAX_CHAIN_STEPS, resolveLabMatch, retryLabFloor, startLabFloor,
} from '@/lab/engine';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { noop } from './testUtils/coopSpireTestHarness';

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
  <LabShopView run={run} funRating={null} funTags={[]} onRateFight={noop} onBuyOffer={noop} onToggleLock={noop} onReroll={noop}
    onOpenEvoModal={noop} onNextFloor={noop} onOpenBuild={noop} onExit={noop} />,
);

describe('the purse in the Shop', () => {
  it('shows exact purse after free Spark evolving (and never steals coins when unmastered with 0 Sparks)', () => {
    const before = wonShop(200);
    const first = render(shopOf(before));
    expect(purse(first)).toBe(before.coins);
    first.unmount();
    // Master Plan v3: 32¢ coin-steal evolution deleted! Without Mastery or a Forge Spark, evolve is a 0¢ no-op.
    const blocked = evolveLabWeapon({ ...before, freeEvoTokens: 0 }, before.weapons[0]);
    expect(blocked.coins).toBe(before.coins);
    expect(blocked.evolvedWeapons).toEqual(before.evolvedWeapons);
    // With a Forge Spark, evolving costs 0 coins and preserves purse across Shop close/reopen!
    const after = evolveLabWeapon({ ...before, freeEvoTokens: 1 }, before.weapons[0], 'A');
    expect(after.coins).toBe(before.coins);
    expect(after.freeEvoTokens).toBe(0);
    expect(after.evolvedWeapons).toContain(before.weapons[0]);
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

describe('the way out of the Shop', () => {
  const says = (run: LabRunState) => {
    const s = render(shopOf(run));
    const more = s.queryByText('You can buy more!');
    s.unmount();
    return more !== null;
  };

  it('tells somebody who bought next to nothing that there is money for another card', () => {
    const run = wonShop(200);
    expect(says(run)).toBe(true);
    // Not with an empty purse, not to somebody who has bought a few, and not to the hero who is paid for saving.
    expect(says({ ...run, coins: 0 })).toBe(false);
    expect(says({ ...run, stats: { ...run.stats, shopBuys: 2 } })).toBe(false);
    expect(says({ ...run, fighter: 'Plump Pig' })).toBe(false);
  });
});

describe('coins in the rules', () => {
  it('preserves 100% of coins AND damage across lossless 250-step CHAIN SUPERNOVA folding (Bug B1)', () => {
    const items = ['gilded-tethers', 'gilded-tethers', 'echo-mint', 'chain-reaction', 'laser-mint', 'rainbow-mint', 'coin-beam', 'powder-purse', 'shrapnel-loom', 'pinball-bombs', 'volatile-tethers', 'crit-echo', 'crit-shrapnel', 'inferno-core', 'money-cannon'];
    let capped = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const base = createLabRunForFighter('Axolotl', seed);
      let { run, fight } = startLabFloor(
        {
          ...base,
          weapons: ['blast-powder', 'prismatic-ray', 'flint-spark', 'chaos-shard', 'link-stone', 'war-drum'],
          relics: [...base.relics, ...items],
          attrs: {
            ...base.attrs,
            startingLinks: 6,
            bonusEchoPct: 400,
            bonusBlastPct: 900,
            bonusLaserPct: 900,
            bonusFirePct: 900,
            bonusRicochetPct: 900,
            bonusCritPct: 100,
          },
        },
        { foeMaxHpOverride: 99_000_000 }
      );
      fight = { ...fight, board: fight.board.map(c => ({ ...c, retriggerCount: 2 })) };
      for (let i = 0; i < 2; i++) {
        const res = resolveLabMatch(run, fight, allSets(fight.board, fight.activeAttributes)[0]);
        if (res.steps.length >= LAB_MAX_CHAIN_STEPS) capped += 1;
        expect(res.totalCoins).toBe(res.run.coins - run.coins);
        expect(res.steps.reduce((s, st) => s + st.coinsDelta, 0)).toBe(res.totalCoins);
        expect(res.steps.reduce((s, st) => s + st.damageDelta, 0)).toBe(res.totalDamage);
        ({ run, fight } = res);
      }
    }
    expect(capped).toBeGreaterThan(0);
  });

  it('Piggy Bank pays +15% once a floor: again on a new try, not again on coming back', () => {
    const base = { ...createLabRunForFighter('Orange Tabby', 7), coins: 100, relics: ['piggy-bank'] };
    const { run } = startLabFloor(base);
    expect(run.coins).toBe(115);
    expect(retryLabFloor({ ...run, coins: 160, phase: 'defeat', hearts: 0 })!.run.coins).toBe(115);
    const back = startLabFloor(run, { rejoining: true }).run;
    expect(back.coins).toBe(115);
    expect(retryLabFloor({ ...back, phase: 'defeat', hearts: 0 })!.run.coins).toBe(115);
  });
});
