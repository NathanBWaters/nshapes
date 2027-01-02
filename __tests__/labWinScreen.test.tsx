/** The screen of a won floor: all the coins it brought, who dealt the damage, and one timetable for pictures and sounds. */
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import React from 'react';
import { CoopDamageComparisonCard } from '@/coop/components/CoopDamageComparisonCard';
import { bootLabState } from '@/dev/labBoot';
import { bestItems, creditsOf, dealtBy, seatRef } from '@/lab/credit';
import { advanceAfterLabFloorWin, resolveLabMatch } from '@/lab/engine';
import { LabEndScreen } from '@/lab/LabEndScreen';
import { LabWinScreen } from '@/lab/LabWinScreen';
import { useFitDensity } from '@/lab/useFitDensity';
import { purseWeight, winShow } from '@/lab/winShow';
import type { LabFightState, LabRunState } from '@/lab/types';
import { WIN_SCREEN } from '@/utils/motion';
import { allSets } from '@/utils/setMath';

const boot = (view: 'fight' | 'shop', floor: number, seed: number, fighter = 'Ember Tiger') =>
  bootLabState(view, { fighter, floor, seed } as Parameters<typeof bootLabState>[1]);
const sum = (by: Record<string, number>) => Object.values(by).reduce((a, b) => a + b, 0);

/** Plays a floor to its end, Set by Set. */
const played = (floor: number, seed: number, fighter?: string): { run: LabRunState; fight: LabFightState } | null => {
  const booted = boot('fight', floor, seed, fighter);
  if (!booted.fight) return null;
  let { run } = booted, fight: LabFightState = booted.fight;
  for (let i = 0; i < 60 && fight.status === 'playing'; i++) {
    const set = allSets(fight.board, fight.activeAttributes)[0];
    if (!set) return null;
    ({ run, fight } = resolveLabMatch(run, fight, set));
  }
  return fight.status === 'won' ? { run, fight } : null;
};
const FLOORS = ([[2, 3], [3, 7], [4, 14], [5, 2], [5, 39], [6, 14], [6, 20]] as const)
  .flatMap(([floor, seed], i) => played(floor, seed, ['Ember Tiger', 'Panda', 'Corgi', 'Plump Pig'][i % 4]) ?? []);

describe('who dealt the damage', () => {
  it('loses nothing and counts nothing twice', () => {
    expect(FLOORS.length).toBeGreaterThan(4);
    for (const { run, fight } of FLOORS) {
      const dealt = dealtBy(run, fight);
      expect(sum(dealt)).toBeCloseTo(sum(fight.sourceDamage), 3);
      for (const damage of Object.values(dealt)) expect(damage).toBeGreaterThan(0);
    }
  });

  it('pays an item for what it added to somebody else\'s hit', () => {
    const step = { sourceRef: 'board', damageDelta: 60, story: { from: 10, boosts: [{ ref: 'card:spots', to: 20 }, { ref: 'relic:glass-furnace', to: 60 }] } } as Parameters<typeof creditsOf>[0];
    expect(creditsOf(step)).toEqual([{ ref: 'board', damage: 20 }, { ref: 'relic:glass-furnace', damage: 40 }]);
    // The foe takes half of it off: from everybody alike.
    expect(creditsOf({ ...step, damageDelta: 30 })).toEqual([{ ref: 'board', damage: 10 }, { ref: 'relic:glass-furnace', damage: 20 }]);
    expect(creditsOf({ ...step, damageDelta: 0 })).toEqual([]);
    expect(creditsOf({ ...step, story: undefined })).toEqual([{ ref: 'board', damage: 60 }]);
  });

  it('keeps each weapon, relic, and board seat distinct on the podium', () => {
    const run = { weaponSlots: [{ uid: 'w1', id: 'flint-spark', level: 3 }, { uid: 'w2', id: 'war-drum', level: 2 }] } as unknown as LabRunState;
    expect(['weapon:flint-spark', 'weapon:war-drum', 'relic:union-nova-cannon', 'board'].map(ref => seatRef(run, ref)))
      .toEqual(['weapon:flint-spark', 'weapon:war-drum', 'relic:union-nova-cannon', 'board']);
  });

  it('puts weapons and items on the podium, the best one first, never the hero or a plain Match', () => {
    const best = bestItems({ lastFloorSourceDamage: { board: 900, 'fighter:Panda': 800, 'weapon:a': 40.4, 'relic:b': 70, 'relic:c': 5, 'relic:d': 1, 'relic:e': 0 } });
    expect(best).toEqual([{ ref: 'relic:b', damage: 70 }, { ref: 'weapon:a', damage: 40 }, { ref: 'relic:c', damage: 5 }]);
  });
});

describe('the coins of a floor', () => {
  it('are all of them: what the purse holds now, less what it held when the floor began', () => {
    let hidden = 0;
    for (const { run, fight } of FLOORS) {
      const start = run.floorEntrySnapshot?.coins ?? run.coins - fight.coinsEarnedThisFight;
      const next = advanceAfterLabFloorWin(run, fight);
      expect(next.lastVictory?.coinsEarned).toBe(next.coins - start);
      hidden += (next.lastVictory?.coinsEarned ?? 0) - (next.lastVictory?.coinReward ?? 0);
    }
    // The prize for the foe alone was what the screen used to show.
    expect(hidden).toBeGreaterThan(0);
  });
});

describe('the timetable', () => {
  it('goes coins, third, second, a breath, the best one, what grew', () => {
    const show = winShow(151, 3, 2);
    const [best, second, third] = show.places;
    const beats = [...show.coins, show.purse, third, second, show.hush, best, show.rest, ...show.grew, show.end];
    expect([...beats].sort((a, b) => a - b)).toEqual(beats);
    expect(best - show.hush).toBe(WIN_SCREEN.hushMs);
    expect(show.end).toBeLessThan(3200);
  });
  it('drops never more coins than there are, and never fewer or more than can be seen', () => {
    expect([0, 3, 20, 151, 9000].map(c => winShow(c, 3, 0).coins.length)).toEqual([0, 3, WIN_SCREEN.coinsMin, WIN_SCREEN.coinsMax, WIN_SCREEN.coinsMax]);
  });
  it('works with one item, with none, and with nothing at all', () => {
    expect(winShow(60, 1, 1).places).toHaveLength(1);
    expect(winShow(60, 0, 1).places).toEqual([]);
    expect(winShow(0, 0, 0).end).toBeGreaterThan(0);
    expect(winShow(60, 1, 0).hush).toBeGreaterThanOrEqual(winShow(60, 1, 0).purse);
  });
  it('closes louder on a bigger purse', () => expect([10, 100, 150, 300, 900].map(purseWeight)).toEqual([1, 2, 3, 4, 5]));
});

describe('the screen', () => {
  const show = (run: LabRunState) => render(<LabWinScreen run={run} onNext={jest.fn()} onExit={jest.fn()} topInset={0} bottomInset={0} />);

  it('says the whole sum and names the best items with what they dealt', () => {
    const { run } = boot('shop', 6, 14);
    const best = bestItems(run);
    const screen = show(run);
    expect(screen.getByLabelText(`${run.lastVictory?.coinsEarned} coins from this floor`)).toBeTruthy();
    expect(best.length).toBe(3);
    best.forEach((b, i) => expect(screen.getByLabelText(new RegExp(`^${['Best', 'Second', 'Third'][i]}: .+, ${b.damage.toLocaleString('en-US')} damage$`))).toBeTruthy());
  });

  it('says in one row what each friend dealt', () => {
    const { run } = boot('shop', 4, 14);
    const players = (['Panda', 'Corgi', 'Sly Fox'] as const).map((fighter, i) => ({ playerId: fighter, name: `Friend ${i}`, fighter, isLocal: i === 0, totalDamage: 12_345 - i * 1000, sets: 5, color: '#16A34A' }));
    const screen = render(
      <LabWinScreen run={run} onNext={jest.fn()} onExit={jest.fn()} topInset={0} bottomInset={0}>
        <CoopDamageComparisonCard brief comparison={{ mode: 'fight', durationMs: 60_000, players, points: [] }} testID="lab-win-coop-damage" />
      </LabWinScreen>,
    );
    expect(screen.getByLabelText('You: 12,345 damage')).toBeTruthy();
    expect(screen.getByLabelText('Friend 2: 10,345 damage')).toBeTruthy();
  });

  it('has no podium when no item dealt anything, and an older save still tells its prize', () => {
    const { run } = boot('shop', 3, 7);
    const screen = show({ ...run, lastFloorSourceDamage: { board: 40 }, lastVictory: { ...run.lastVictory!, coinsEarned: undefined, coinReward: 61 } });
    expect(screen.queryByTestId('lab-win-best')).toBeNull();
    expect(screen.getByLabelText('61 coins from this floor')).toBeTruthy();
    fireEvent.press(screen.getByTestId('lab-win-next'));
  });

  it('uses "Best Match" (never "Best Set") on LabEndScreen', () => {
    const { run } = boot('shop', 4, 7);
    const defeatedRun: LabRunState = {
      ...run,
      phase: 'defeat',
      stats: { ...run.stats, biggestChainDamage: 320 },
    };
    const end = render(
      <LabEndScreen
        run={defeatedRun}
        foeHpLeft={150}
        coop={{ on: false, host: true }}
        crew={[]}
        topInset={0}
        bottomInset={0}
        onRetry={jest.fn()}
        onEndless={jest.fn()}
        onRematch={jest.fn()}
        onNewClimb={jest.fn()}
        onExit={jest.fn()}
        onBuild={jest.fn()}
      >
        {null}
      </LabEndScreen>
    );
    fireEvent.press(end.getByTestId('lab-end-numbers'));
    const text = JSON.stringify(end.toJSON());
    expect(text).toContain('Best Match');
    expect(text).not.toContain('Best Set');
    end.unmount();
  });
});

it('a screen whose room grows with a smaller size judges both heights together', () => {
  const frames: FrameRequestCallback[] = [];
  const raf = jest.spyOn(global, 'requestAnimationFrame').mockImplementation(fn => frames.push(fn));
  const { result, unmount } = renderHook(() => useFitDensity('roomy', '375x667', true));
  const layout = (height: number) => ({ nativeEvent: { layout: { height, width: 375, x: 0, y: 0 } } }) as Parameters<typeof result.current.fit.onLayout>[0];
  act(() => { result.current.fit.onLayout(layout(200)); result.current.fit.onContentSizeChange(375, 240); });
  expect(result.current.density).toBe('roomy');
  act(() => frames[frames.length - 1](0));
  expect(result.current.density).toBe('compact');
  // Smaller: the list has more room now, but not enough. It is still as tall, so nobody measures it again.
  act(() => result.current.fit.onLayout(layout(225)));
  act(() => frames[frames.length - 1](0));
  expect(result.current.density).toBe('snug');
  act(() => { result.current.fit.onContentSizeChange(375, 230); result.current.fit.onLayout(layout(244)); });
  act(() => frames[frames.length - 1](0));
  expect(result.current.density).toBe('snug');
  unmount();
  raf.mockRestore();
});
