/** Every hero has one habit (`heroRules.ts`): the Set that is worth more to them than to anybody else. */
import type { Card, CharacterName } from '@/types';
import { LAB_ENEMIES, LAB_FIGHTER_PASSIVES, enemyForLabFloor } from '@/lab/catalog';
import { advanceAfterLabFloorWin, centerSlotForBoard, createLabRunForFighter, fitsLabHero, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { HERO, HERO_FAST_MS, heroSetWorth, heroTell, type HeroSet } from '@/lab/heroRules';
import type { LabFightState } from '@/lab/types';

const PLAIN: HeroSet = { isEcho: false, nth: 2, waitedMs: 3000, rainbow: false, bolts: false, bonusCard: false, middle: false };
const worth = (hero: CharacterName, set: Partial<HeroSet> = {}) => heroSetWorth(hero, { ...PLAIN, ...set }).mult;

const card = (n: number, over: Partial<Card> = {}): Card => ({ id: `c${n}`, shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false, ...over } as Card);
/** Twelve cards. The top row is a one-colour Set, and nothing on the board carries anything. */
const board = (over: Partial<Card> = {}): Card[] =>
  Array.from({ length: 12 }, (_, i) => card(i, { number: ((i % 3) + 1) as Card['number'], ...(i < 3 ? over : null) }));
const play = (hero: CharacterName, slots: readonly number[], change: Partial<LabFightState> = {}, coins?: number) => {
  const base = createLabRunForFighter(hero, 11);
  const { run, fight } = startLabFloor({ ...base, weapons: [], relics: [], ...(coins === undefined ? null : { coins }) }, { foeMaxHpOverride: 1_000_000 });
  const live: LabFightState = { ...fight, board: board(), connections: [], hiddenChestSlot: null, activeAttributes: ['color', 'number'], baseAttributes: ['color', 'number'], matches: 1, elapsedMs: 20_000, lastMatchAtMs: 17_000, streak: 1, ...change };
  return { live, ...resolveLabMatch(run, live, slots.map(i => live.board[i])) };
};
const core = (r: ReturnType<typeof play>) => r.steps.find(x => x.sourceRef === 'board')!.damageDelta;

describe('what a Set is worth to a hero', () => {
  it('pays each hero for their own habit and nobody else', () => {
    expect([worth('Sly Fox'), worth('Sly Fox', { waitedMs: HERO_FAST_MS + 1 })]).toEqual([1, HERO.foxSlow]);
    expect([worth('Sleepy Sloth', { waitedMs: 4000 }), worth('Sleepy Sloth')]).toEqual([HERO.slothWaited, HERO.slothRushed]);
    expect([1, 2, 3, 4, 5, 6].map(nth => worth('March Hare', { nth }))).toEqual([0.7, 0.7, 2, 0.7, 0.7, 2]);
    expect([worth('Corgi', { bonusCard: true }), worth('Corgi')]).toEqual([1, HERO.corgiPlain]);
    expect([worth('Emperor Penguin', { rainbow: true }), worth('Emperor Penguin')]).toEqual([1, HERO.penguinOther]);
    expect([worth('Chill Capybara', { bolts: true }), worth('Chill Capybara')]).toEqual([1, HERO.capybaraOther]);
    expect([worth('Cairn Turtle', { middle: true }), worth('Cairn Turtle')]).toEqual([1, HERO.turtleOther]);
    expect([worth('Axolotl', { isEcho: true }), worth('Axolotl')]).toEqual([1, HERO.axolotlOwn]);
    for (const hero of ['Orange Tabby', 'Panda', 'Plump Pig', 'Crafty Platypus', 'Monkey'] as const) expect(worth(hero)).toBe(1);
  });

  it('never blames a player for the timing of an Echo, or for the first Set of a floor', () => {
    for (const hero of ['Sly Fox', 'Sleepy Sloth', 'March Hare', 'Corgi', 'Cairn Turtle'] as const) expect(worth(hero, { isEcho: true, waitedMs: 99_000 })).toBe(1);
    expect(worth('Sly Fox', { nth: 1, waitedMs: 30_000 })).toBe(1);
  });

  it('reaches the damage of a real Set', () => {
    expect(core(play('Sleepy Sloth', [0, 1, 2], { lastMatchAtMs: 10_000 }))).toBeGreaterThan(3 * core(play('Sleepy Sloth', [0, 1, 2])));
    expect(core(play('Sly Fox', [0, 1, 2]))).toBe(2 * core(play('Sly Fox', [0, 1, 2], { lastMatchAtMs: 0 })));
    expect(core(play('March Hare', [0, 1, 2], { matches: 2 }))).toBeGreaterThan(4 * core(play('March Hare', [0, 1, 2])));
    expect(core(play('Plump Pig', [0, 1, 2], {}, 100)) - core(play('Plump Pig', [0, 1, 2], {}, 0))).toBe(25);
  });

  it('grows the turtle’s middle spot and the monkey’s last one', () => {
    const middle = centerSlotForBoard(12);
    const t = play('Cairn Turtle', [3, 4, 5]);
    expect(middle).toBe(4);
    expect(t.fight.slotPower[4] - t.live.slotPower[4]).toBe(HERO.turtleGrow);
    const m = play('Monkey', [2, 0, 1]);
    expect(m.fight.slotPower[1] - m.live.slotPower[1]).toBe(HERO.monkeySpot);
  });

  it('puts two fetched cards on the corgi’s board before the first Set', () => {
    const { fight } = startLabFloor(createLabRunForFighter('Corgi', 5));
    expect(fight.board.filter(c => (c.bonusPoints ?? 0) >= HERO.corgiPower)).toHaveLength(HERO.corgiCards);
  });
});

describe('the sign beside the hero', () => {
  const at = (matches: number, waited: number) => ({ matches, elapsedMs: 10_000 + waited, lastMatchAtMs: 10_000 });
  it('says when a Set is a good one, exactly when the rule does', () => {
    for (const hero of ['Sly Fox', 'Sleepy Sloth', 'March Hare'] as const) {
      for (const matches of [1, 2, 3]) for (const waited of [0, 3750, 4000, 5250, 5750]) {
        expect(heroTell(hero, at(matches, waited))!.good).toBe(worth(hero, { nth: matches + 1, waitedMs: waited }) >= 1);
      }
    }
    expect(heroTell('Panda', at(1, 0))).toBeNull();
  });
});

describe('the Shop leans towards the hero', () => {
  it('nearly always has something for them, and marks it', () => {
    for (const { fighter } of LAB_FIGHTER_PASSIVES) {
      let had = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const { run, fight } = startLabFloor(createLabRunForFighter(fighter, seed));
        const offers = advanceAfterLabFloorWin(run, { ...fight, status: 'won', foeHp: 0 }).shop!.offers;
        for (const o of offers) expect(Boolean(o.fitsHero)).toBe(fitsLabHero(fighter, o.kind, o.itemId));
        if (offers.some(o => o.fitsHero)) had += 1;
      }
      expect({ fighter, enough: had >= 25 }).toEqual({ fighter, enough: true });
    }
  });
});

it('every floor is a longer fight than the one before, with no less time, also past the summit', () => {
  const floors = Array.from({ length: LAB_ENEMIES.length + 6 }, (_, i) => enemyForLabFloor(i + 1));
  for (let i = 1; i < floors.length; i++) expect(floors[i].hp).toBeGreaterThan(floors[i - 1].hp * 1.4);
  expect(Math.min(...floors.map(f => f.timerSec))).toBeGreaterThanOrEqual(120);
});
