/** What a Set and a floor raise, and who did it: `growth.ts`, `combo.ts`, the seats above the big number, the Shop's strip. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { bootLabState } from '@/dev/labBoot';
import { comboAt, NO_COMBO, sayStep, seatsAbove } from '@/lab/combo';
import { resolveLabMatch } from '@/lab/engine';
import { addGains, gainsBetween, growthLook, LAB_GROWS, raisedNow } from '@/lab/growth';
import { LabComboGains, LabComboSeats } from '@/lab/LabCombo';
import { LabGrowthStrip } from '@/lab/LabGrowthStrip';
import type { ChainStep, LabGain, LabGrowth } from '@/lab/types';
import { allSets } from '@/utils/setMath';

const boot = (view: 'fight' | 'shop', floor: number, seed: number, fighter: 'Orange Tabby' | 'Sly Fox' = 'Sly Fox') =>
  bootLabState(view, { fighter, floor, seed } as Parameters<typeof bootLabState>[1]);
const byId = (gains: readonly LabGain[]) => Object.fromEntries(gains.map(g => [g.id, g.amount]));

describe('a Set', () => {
  const played = [[5, 14], [5, 39], [5, 42], [6, 13], [6, 20]].flatMap(([floor, seed]) => {
    const { run, fight } = boot('fight', floor, seed);
    if (!fight) return [];
    return allSets(fight.board, fight.activeAttributes).slice(0, 4).map(set => ({ run, fight, result: resolveLabMatch(run, fight, set) }));
  });

  it('tells every number it raised, once, on the steps of its chain', () => {
    expect(played.length).toBeGreaterThan(8);
    let raised = 0;
    for (const { run, fight, result } of played) {
      const told = result.steps.reduce<LabGain[]>((sum, step) => addGains(sum, step.gains ?? []), []);
      const truth = gainsBetween(raisedNow(run, fight), raisedNow(result.run, result.fight));
      expect(byId(told)).toEqual(byId(truth));
      raised += truth.length;
    }
    expect(raised).toBeGreaterThan(8);
  });

  it('never lowers a stat and lets uncapped Speed Sparks scale past old hidden 60% ceiling (Bug R4)', () => {
    // Master Plan v3 killed Speed Sparks's hidden 60% raiseTo cap: starting at 70% raises cleanly by +10% to 80%!
    const booted = boot('fight', 5, 39, 'Orange Tabby');
    if (!booted.fight) throw new Error('no fight');
    const run = { ...booted.run, relics: ['speed-sparks'] };
    const fight = { ...booted.fight, tempFireBonusPct: 70, lastMatchAtMs: booted.fight.elapsedMs };
    for (const set of allSets(fight.board, fight.activeAttributes)) {
      const { steps, fight: after } = resolveLabMatch(run, fight, set);
      expect(steps.some(x => x.sourceRef === 'relic:speed-sparks')).toBe(true);
      expect(after.tempFireBonusPct).toBe(80);
      expect(steps.flatMap(x => x.gains ?? []).filter(g => g.id === 'fire')).toEqual([{ id: 'fire', amount: 10 }]);
    }
  });

  it('gives each item one seat, in the order they went off, and the sums add up to the Set', () => {
    for (const { result } of played) {
      const end = comboAt(result.steps, result.steps.length - 1);
      expect(end.seats.map(x => x.ref)).toEqual([...new Set(result.steps.map(x => x.sourceRef))]);
      expect(end.places).toBe(end.seats.length);
      expect(end.seats.reduce((sum, x) => sum + x.damage, 0)).toBe(result.steps.reduce((sum, x) => sum + x.damageDelta, 0));
      expect(comboAt(result.steps, 0).places).toBe(end.places);
    }
  });

  it('says what a step did in a word', () => {
    const step = (over: Partial<ChainStep>) => ({ damageDelta: 0, coinsDelta: 0, badge: 'FREE LASER', ...over }) as ChainStep;
    expect(sayStep(step({ damageDelta: 1396, isCrit: true }))).toBe('CRIT +1,396');
    expect(sayStep(step({}))).toBe('FREE LASER');
    expect(sayStep(step({ coinsDelta: 4 }))).toBe('+4 coins');
    expect(sayStep(step({ gains: [{ id: 'crit', amount: 5 }] }))).toBe('+5% Crit');
    expect(sayStep(step({ gains: [{ id: 'heal', amount: 1 }] }))).toBe('+1 Heart');
    expect(sayStep(step({ damageDelta: 10, kind: 'boost', say: '×2' }))).toBe('×2');
  });
});

describe('the seats', () => {
  // [board width, room above the middle, roomy]: a small phone, a phone, a phone on its side, a desktop.
  const boards = [[308, 190, 1], [382, 317, 1], [480, 174, 1], [560, 440, 1.4]] as const;

  it.each(boards)('stay on a board %i wide with %i above, clear of the number, in reading order', (w, above, roomy) => {
    for (let places = 1; places <= 12; places++) {
      const seats = seatsAbove(places, w, above, 74 * roomy, roomy);
      expect(seats).toHaveLength(places);
      seats.forEach((seat, i) => {
        expect(Math.abs(seat.x) + seat.size / 2).toBeLessThanOrEqual(w / 2);
        expect(-seat.y + seat.size / 2).toBeLessThanOrEqual(above + 1);
        expect(-seat.y - seat.size / 2).toBeGreaterThan(74 * roomy - 12 * roomy);
        const next = seats[i + 1];
        if (next) expect(next.x > seat.x || next.y > seat.y + seat.size).toBe(true);
      });
    }
  });

  it('shows who went off, what they did, and what went up', () => {
    const seat = { name: 'Bomb', icon: 'lorc/fist' as const, accent: '#9A3412', coins: 0, hits: 1, did: '+12' };
    const combo = { ...NO_COMBO, places: 2, now: 1, say: 'CRIT +44', hit: 44, seats: [{ ...seat, ref: 'board', damage: 12 }, { ...seat, ref: 'relic:x', damage: 44 }] };
    const screen = render(<><LabComboSeats combo={combo} seats={seatsAbove(2, 382, 317, 74)} boardW={382} reduced /><LabComboGains coins={6} gains={[{ id: 'crit', amount: 5 }]} roomy={1} narrow={false} reduced /></>);
    expect(screen.getByText('+12')).toBeTruthy();
    expect(screen.getByText('CRIT +44')).toBeTruthy();
    expect(screen.getByLabelText('Crit up 5%')).toBeTruthy();
    expect(screen.getByTestId('lab-combo-coins')).toBeTruthy();
  });
});

describe('a floor', () => {
  it('tells the Shop what grew, the biggest step first, and only what grew', () => {
    const samples = [14, 20, 39, 40, 41, 42].map(seed => boot('shop', 5, seed, 'Sly Fox').run.lastVictory?.grew ?? []);
    const multi = samples.find(g => g.length >= 2) ?? [];
    expect(multi.length).toBeGreaterThanOrEqual(2);
    for (const grew of samples) {
      grew.forEach(g => expect(g.to).toBeGreaterThan(g.from));
      const step = (g: LabGrowth) => (g.to - g.from) / Math.max(10, g.from);
      grew.slice(1).forEach((g, i) => expect(step(g)).toBeLessThanOrEqual(step(grew[i])));
    }
  });

  it('shows from what to what, and keeps a long list behind a tap', () => {
    const grew = LAB_GROWS.slice(0, 8).map((g, i): LabGrowth => ({ id: g.id, from: 10, to: 15 + i }));
    const screen = render(<LabGrowthStrip grew={grew} play={false} countsAt={[]} />);
    expect(screen.getByText('You got stronger!')).toBeTruthy();
    expect(screen.getByLabelText('Crit: 10% to 15%')).toBeTruthy();
    expect(screen.queryByTestId(`lab-grew-${grew[7].id}`)).toBeNull();
    fireEvent.press(screen.getByTestId('lab-shop-growth-more'));
    expect(screen.getByTestId(`lab-grew-${grew[7].id}`)).toBeTruthy();
  });

  it('has a name, a picture and a colour for everything that can grow', () => {
    for (const g of LAB_GROWS) expect(growthLook(g.id)).toEqual(expect.objectContaining({ label: expect.any(String), icon: expect.any(String), color: expect.any(String) }));
  });
});
