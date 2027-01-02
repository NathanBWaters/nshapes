import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { bootLabState } from '@/dev/labBoot';
import { applyShopCraftAction, createInitialRunDeck, createSeededDeckRng } from '@/lab/deckEngine';
import { bornAs, countDeckChanges, deckCardChanges, deckCardName, sortDeckByChanges } from '@/lab/deckChanges';
import type { ChangedDeckCard } from '@/lab/deckChanges';
import { LabDeckCards, LabDeckReading } from '@/lab/LabDeckCards';
import { computeLabLiveStats, createLabRunForFighter, startLabFloor } from '@/lab/engine';
import { LAB_EXTRA_WORDS, LAB_WORD_MEANINGS } from '@/lab/itemBullets';
import type { LabDeckCard } from '@/lab/types';

const deckOf = (seed = 7) => createInitialRunDeck(createSeededDeckRng(seed));
const ids = (card: LabDeckCard) => deckCardChanges(card).map(c => c.id);
const card = (over: Partial<LabDeckCard> = {}): LabDeckCard =>
  ({ id: 'deck-oval-red-1-solid', shape: 'oval', color: 'red', number: 1, shading: 'solid', material: 'paper', ...over });

describe('what was done to a card of the deck', () => {
  it('finds nothing on the 81 cards a climb starts with', () => {
    const { changed, plain } = sortDeckByChanges(deckOf());
    expect(changed).toHaveLength(0);
    expect(plain).toHaveLength(81);
    for (const c of plain) expect(bornAs(c)).toEqual({ shape: c.shape, color: c.color, number: c.number, shading: c.shading });
  });

  it('says what a painted card was and what it is now', () => {
    const changes = deckCardChanges(card({ shape: 'squiggle', number: 3 }));
    expect(changes.map(c => c.says)).toEqual(['It was a circle. Now it is a bolt', 'It was 1. Now it is 3']);
    expect(deckCardName(card({ shape: 'squiggle', number: 3 }))).toBe('3 solid orange bolts');
  });

  it('names every change a card can carry, once', () => {
    const every = card({
      material: 'glass', holo: true, wildMask: { color: true }, retriggerCount: 2, stickyCharges: 2, marked: true, bonusPoints: 6, bonusMoney: 20,
      stamps: ['sticky', 'retrigger', 'oil', 'powder', 'prism', 'mirror', 'time_crystal'], isCursedChest: true, isBombedChest: true, isTrapSpike: true, isChrysalis: true, isMirrorSplitter: true,
      shape: 'diamond', color: 'green', number: 2, shading: 'open',
    });
    const found = ids(every);
    expect(new Set(found).size).toBe(found.length);
    expect(found).toHaveLength(22);
    for (const c of deckCardChanges(every)) expect(`${c.name}${c.says}`).not.toMatch(/undefined|NaN/);
    expect(ids(card({ material: 'steel' }))).toEqual(['steel']);
    expect(ids(card({ material: 'gold' }))).toEqual(['gold']);
    expect(ids(card({ isCursedChest: false, stamps: [] }))).toEqual([]);
  });

  it('tells a card that joined later from one of the first 81', () => {
    expect(ids(card({ id: 'deck-craft-82' }))).toEqual(['added']);
    expect(ids(card({ id: 'tardi-trap-81-3-0', isTrapSpike: true }))).toEqual(['spike']);
    expect(ids(card({ id: 'chrysalis-81-3-0', isChrysalis: true }))).toEqual(['chrysalis']);
  });

  it('sees every card the Shop works on, and no other', () => {
    for (const kind of ['glass_coat', 'gold_dip', 'gold_bonus', 'steel_forge', 'sticky_coat', 'wild_stamp', 'mark_coat', 'repaint_8_bolts'] as const) {
      const done = applyShopCraftAction(deckOf(), [], { kind }, createSeededDeckRng(3));
      expect(done.affectedCardIds.length).toBeGreaterThan(0);
      expect(sortDeckByChanges(done.deck).changed.map(c => c.card.id).sort()).toEqual([...done.affectedCardIds].sort());
    }
  });

  it('puts the most changed first and loses no card, on decks from real climbs', () => {
    for (const fighter of ['Corgi', 'Chill Capybara'] as const) {
      const deck = bootLabState('shop', { fighter, seed: 7, floor: 4 }).run.deck ?? [];
      const { changed, plain } = sortDeckByChanges(deck);
      expect(changed.length).toBeGreaterThan(0);
      expect([...changed.map(c => c.card.id), ...plain.map(c => c.id)].sort()).toEqual(deck.map(c => c.id).sort());
      const counts = changed.map(c => c.changes.length);
      expect(counts).toEqual([...counts].sort((a, b) => b - a));
      expect(countDeckChanges(changed).reduce((n, k) => n + k.count, 0)).toBe(counts.reduce((n, k) => n + k, 0));
    }
  });

  it('does not give away the order cards will come in', () => {
    const deck = deckOf();
    const order = (d: LabDeckCard[]) => { const { changed, plain } = sortDeckByChanges(d); return [...changed.map(c => c.card.id), ...plain.map(c => c.id)]; };
    expect(order([...deck].reverse())).toEqual(order(deck));
  });
});

describe('the words say what the engine does', () => {
  it('Steel', () => {
    const { run, fight } = startLabFloor(createLabRunForFighter('Panda', 5));
    const plain = { ...fight, board: fight.board.map(c => ({ ...c, material: 'paper' as const })) };
    const steel = { ...plain, board: plain.board.map((c, i) => (i === 0 ? { ...c, material: 'steel' as const } : c)) };
    const mult = computeLabLiveStats(run, steel).procDamageMult / computeLabLiveStats(run, plain).procDamageMult;
    expect(LAB_EXTRA_WORDS.steel.meaning).toContain(`+${Math.round((mult - 1) * 100)}% damage`);
  });
  it('Holo', () => { expect(LAB_WORD_MEANINGS.holo).toContain('+15% damage'); });
});

const Page: React.FC<{ deck: LabDeckCard[] }> = ({ deck }) => {
  const [picked, setPicked] = React.useState<ChangedDeckCard | null>(null);
  return <><LabDeckCards deck={deck} picked={picked} onPick={setPicked} /><LabDeckReading of={picked} maxHeight={300} onClose={() => setPicked(null)} onHeight={() => {}} /></>;
};

describe('<LabDeckCards>', () => {
  it('opens the card you tap, closes it on a second tap, and leaves plain cards alone', () => {
    const [a, b, ...rest] = deckOf();
    const screen = render(<Page deck={[{ ...a, material: 'glass' }, { ...b, holo: true, material: 'gold' }, ...rest]} />);
    expect(screen.queryByTestId('lab-deck-reading')).toBeNull();
    fireEvent.press(screen.getByTestId(`lab-deck-card-${b.id}`));
    expect(screen.getByTestId('lab-deck-change-gold')).toBeTruthy();
    expect(screen.getByTestId('lab-deck-change-holo')).toBeTruthy();
    fireEvent.press(screen.getByTestId(`lab-deck-card-${a.id}`));
    expect(screen.getByTestId('lab-deck-change-glass')).toBeTruthy();
    expect(screen.queryByTestId('lab-deck-change-gold')).toBeNull();
    fireEvent.press(screen.getByTestId(`lab-deck-card-${a.id}`));
    expect(screen.queryByTestId('lab-deck-reading')).toBeNull();
    expect(screen.queryByTestId(`lab-deck-card-${rest[0].id}`)).toBeNull();
  });

  it('says so when nothing was changed yet', () => {
    expect(render(<Page deck={deckOf()} />).getByTestId('lab-deck-no-changed')).toBeTruthy();
  });
});
