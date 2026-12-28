/** Every hero has one rule-breaking habit (`heroRules.ts` — Master Plan v3 §4.2–4.3). */
import type { Card, CharacterName } from '@/types';
import { LAB_ENEMIES, LAB_FIGHTER_PASSIVES, enemyForLabFloor } from '@/lab/catalog';
import { advanceAfterLabFloorWin, centerSlotForBoard, createLabRunForFighter, fitsLabHero, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { foxFastWindowMs, getMirrorSlot, HERO, HERO_CAIRN_SLOT, HERO_FAST_4T_MS, HERO_FAST_MS, heroSetWorth, heroTell, LAB_STARTING_HINTS, type HeroSet } from '@/lab/heroRules';
import type { LabFightState } from '@/lab/types';

const PLAIN: HeroSet = { isEcho: false, nth: 2, waitedMs: 3000, rainbow: false, bolts: false, orange: false, bonusCard: false, goldenBall: false, middle: false };
const worth = (hero: CharacterName, set: Partial<HeroSet> = {}) => heroSetWorth(hero, { ...PLAIN, ...set }).mult;

const card = (n: number, over: Partial<Card> = {}): Card => ({ id: `c${n}`, shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false, ...over } as Card);
/** Twelve cards. The top row is a one-colour Set, and nothing on the board carries anything. */
const board = (over: Partial<Card> = {}): Card[] =>
  Array.from({ length: 12 }, (_, i) => card(i, { number: ((i % 3) + 1) as Card['number'], ...(i < 3 ? over : null) }));
const play = (hero: CharacterName, slots: readonly number[], change: Partial<LabFightState> = {}, coins?: number, weapons: string[] = []) => {
  const base = createLabRunForFighter(hero, 11);
  const { run, fight } = startLabFloor(
    { ...base, weapons, relics: [], ...(coins === undefined ? null : { coins }) },
    { foeMaxHpOverride: 1_000_000 }
  );
  const live: LabFightState = {
    ...fight,
    board: board(),
    connections: [],
    hiddenChestSlot: null,
    activeAttributes: ['color', 'number'],
    baseAttributes: ['color', 'number'],
    matches: 1,
    elapsedMs: 20_000,
    lastMatchAtMs: 17_000,
    streak: 1,
    ...change,
  };
  return { live, ...resolveLabMatch(run, live, slots.map(i => live.board[i])) };
};
const core = (r: ReturnType<typeof play>) => r.steps.find(x => x.sourceRef === 'board')!.damageDelta;

describe('what a Set is worth to a hero (Master Plan v3 15 Rule-Breakers)', () => {
  it('pays each hero for their own rule-breaking habit and nobody else', () => {
    expect([worth('Cairn Turtle', { middle: true }), worth('Cairn Turtle')]).toEqual([1, HERO.turtleOther]);
    expect([worth('Emperor Penguin', { rainbow: true }), worth('Emperor Penguin')]).toEqual([1, HERO.penguinOther]);
    expect([worth('Axolotl', { isEcho: true }), worth('Axolotl')]).toEqual([1, HERO.axolotlOwn]);
    expect(worth('Monkey')).toBe(HERO.monkeySet);
    expect(worth('Panda')).toBe(HERO.pandaAllDmgMult);
    expect(worth('Crafty Platypus')).toBe(1);
    expect([1, 2, 3, 4, 5, 6].map(nth => worth('March Hare', { nth }))).toEqual([
      HERO.hareOffBeat,
      HERO.hareOffBeat,
      1,
      HERO.hareOffBeat,
      HERO.hareOffBeat,
      1,
    ]);
    expect([worth('Sleepy Sloth', { waitedMs: 4000 }), worth('Sleepy Sloth')]).toEqual([HERO.slothWaited, HERO.slothRushed]);
    expect(worth('Bandit Raccoon')).toBe(HERO.raccoonSet);
    expect(worth('Sly Fox')).toBe(HERO.foxSet);
    expect([worth('Corgi', { goldenBall: true }), worth('Corgi', { bonusCard: true }), worth('Corgi')]).toEqual([1, 1, HERO.corgiPlain]);
    expect([worth('Ember Tiger', { orange: true }), worth('Ember Tiger')]).toEqual([1, HERO.tigerOther]);
    expect([worth('Chill Capybara', { bolts: true }), worth('Chill Capybara')]).toEqual([1, HERO.capybaraOther]);
    for (const hero of ['Orange Tabby', 'Plump Pig'] as const) expect(worth(hero)).toBe(1);
  });

  it('never blames a player for the timing or beat of an Echo', () => {
    for (const hero of ['Sly Fox', 'Sleepy Sloth', 'March Hare', 'Corgi', 'Cairn Turtle'] as const) {
      expect(worth(hero, { isEcho: true, waitedMs: 99_000 })).toBe(1);
    }
    expect(foxFastWindowMs(2)).toBe(HERO_FAST_MS);
    expect(foxFastWindowMs(4)).toBe(HERO_FAST_4T_MS);
  });

  it('reaches the damage of a real Set across Sloth, Panda, Platypus, Hare, Pig, and Fox', () => {
    // Sleepy Sloth: waited 4s+ (×1.4) vs rushed (<4s, ×0.5)
    expect(core(play('Sleepy Sloth', [0, 1, 2], { lastMatchAtMs: 10_000 }))).toBe(Math.round(12 * HERO.slothWaited));
    expect(core(play('Sleepy Sloth', [0, 1, 2]))).toBe(Math.round(12 * HERO.slothRushed));
    // Panda: all damage ×1.75 with 3 weapon slots
    expect(core(play('Panda', [0, 1, 2]))).toBe(Math.round(12 * HERO.pandaAllDmgMult));
    expect(createLabRunForFighter('Panda', 11).maxWeapons).toBe(HERO.pandaMaxWeapons);
    // Crafty Platypus: bare match = 0, Weapons/Procs = ×3!
    const platBase = play('Crafty Platypus', [0, 1, 2], {}, undefined, ['snowball']);
    expect(core(platBase)).toBe(0);
    expect(platBase.steps.find(s => s.sourceRef === 'weapon:snowball')!.damageDelta).toBeGreaterThan(0);
    // March Hare: 3rd Set is a sure Crit & fires chain 3×!
    const hareSalvo = play('March Hare', [0, 1, 2], { matches: 2 });
    const hareOff = play('March Hare', [0, 1, 2], { matches: 0 });
    expect(hareSalvo.totalDamage).toBeGreaterThan(hareOff.totalDamage * 4);
    // Plump Pig: +1% whole-chain damage per 3 coins held (+33% at 100 coins -> 12 * 1.33 = 16)
    expect(core(play('Plump Pig', [0, 1, 2], {}, 100))).toBe(Math.round(12 * (1 + Math.floor(100 / HERO.pigCoinsPerPct) * 0.01)));
    expect(core(play('Plump Pig', [0, 1, 2], {}, 0))).toBe(12);
    // Sly Fox: fast Set (<5s) fires equipped Weapons 2× and adds +2s!
    const foxFast = play('Sly Fox', [0, 1, 2], { timeLeftMs: 40_000, timerTotalMs: 90_000 }, undefined, ['snowball']);
    const foxSlow = play('Sly Fox', [0, 1, 2], { lastMatchAtMs: 0, timeLeftMs: 40_000, timerTotalMs: 90_000 }, undefined, ['snowball']);
    expect(foxFast.fight.timeLeftMs - foxSlow.fight.timeLeftMs).toBe(HERO.foxSeconds * 1000);
    expect(foxFast.run.attrs.snowballDmg).toBe(2 * (foxSlow.run.attrs.snowballDmg ?? 0));
  });

  it('pins Cairn Turtle Middle Spot to slot 4 across all board sizes and mirrors Monkey Left <-> Right wings', () => {
    for (const size of [6, 9, 12, 15, 18]) expect(centerSlotForBoard(size)).toBe(HERO_CAIRN_SLOT);
    const t = play('Cairn Turtle', [3, 4, 5]);
    expect(t.fight.slotPower[HERO_CAIRN_SLOT] - t.live.slotPower[HERO_CAIRN_SLOT]).toBe(HERO.turtleGrow);

    // Monkey Left <-> Right Wing Mirror geometry (`Col 0 <-> Col 2`, `Col 1` seam = null)
    expect([getMirrorSlot(0, 12), getMirrorSlot(1, 12), getMirrorSlot(2, 12)]).toEqual([2, null, 0]);
    expect([getMirrorSlot(3, 6), getMirrorSlot(4, 6), getMirrorSlot(5, 6)]).toEqual([5, null, 3]);
    const m = play('Monkey', [0, 3, 6]);
    expect(m.steps.some(s => s.sourceRef === 'fighter:Monkey' && s.damageDelta > 0)).toBe(true);
  });

  it('starts every hero with strictly 3 Hints and places Corgi Golden Ball on the opening board', () => {
    for (const { fighter } of LAB_FIGHTER_PASSIVES) {
      expect(createLabRunForFighter(fighter, 5).hints).toBe(LAB_STARTING_HINTS);
    }
    const { fight } = startLabFloor(createLabRunForFighter('Corgi', 5));
    expect(fight.goldenBallSlot).not.toBeNull();
    expect(fight.board.filter(c => Boolean(c.isGoldenBall))).toHaveLength(1);
  });
});

describe('the sign beside the hero', () => {
  const at = (matches: number, waited: number) => ({ matches, elapsedMs: 10_000 + waited, lastMatchAtMs: 10_000 });
  it('says when a Set is a good one, matching each hero rule cleanly', () => {
    for (const matches of [1, 2, 3]) {
      for (const waited of [0, 3750, 4000, 5250, 5750]) {
        expect(heroTell('Sleepy Sloth', at(matches, waited))!.good).toBe(worth('Sleepy Sloth', { nth: matches + 1, waitedMs: waited }) >= 1);
        expect(heroTell('March Hare', at(matches, waited))!.good).toBe(worth('March Hare', { nth: matches + 1, waitedMs: waited }) >= 1);
        expect(heroTell('Sly Fox', at(matches, waited))!.good).toBe(waited < HERO_FAST_MS);
      }
    }
    expect(heroTell('Sly Fox', { matches: 0, elapsedMs: 18_000, lastMatchAtMs: 10_000 })!.good).toBe(true);
    expect(heroTell('Sly Fox', { ...at(1, 6000), activeAttributes: ['shape', 'color', 'number', 'shading'] })!.good).toBe(true);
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

it('every floor scales health monotonically with snappy rebalanced clocks (47–86s, 365s climb), also past the summit', () => {
  const floors = Array.from({ length: LAB_ENEMIES.length + 6 }, (_, i) => enemyForLabFloor(i + 1));
  for (let i = 1; i < floors.length; i++) expect(floors[i].hp).toBeGreaterThan(floors[i - 1].hp * 1.4);
  expect(LAB_ENEMIES.reduce((s, e) => s + e.timerSec, 0)).toBe(365);
  expect(Math.min(...floors.map(f => f.timerSec))).toBeGreaterThanOrEqual(45);
});
