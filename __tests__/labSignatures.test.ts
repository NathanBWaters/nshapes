/** The item made for each hero does what its card says. */
import { applyLabMistake, computeLabLiveStats, createLabRunForFighter, generateLabShop, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { LAB_SIGNATURE_ITEM } from '@/lab/signatures';
import type { LabFightState, LabRunState } from '@/lab/types';
import type { CharacterName } from '@/types';

const ROW = [0, 1, 2], COLUMN = [0, 3, 6], BOLTS = [6, 7, 8];

/** Nine cards: a shape to a row, a color to a column, bolts at the bottom. No weapons, and a foe that cannot fall. */
const setup = (hero: CharacterName, own: boolean, run: Partial<LabRunState> = {}, fight: Partial<LabFightState> = {}) => {
  const base = createLabRunForFighter(hero, 77);
  const start = startLabFloor({ ...base, weapons: [], relics: own ? [LAB_SIGNATURE_ITEM[hero]!] : [], ...run });
  const board = Array.from({ length: 9 }, (_, i) => ({
    ...start.fight.board[0], id: `t${i}`, holo: false, isWild: false, marked: false, bonusPoints: 0, bonusMoney: 0,
    color: (['red', 'green', 'purple'] as const)[i % 3], shape: (['oval', 'diamond', 'squiggle'] as const)[Math.floor(i / 3)],
  }));
  return { run: start.run, fight: { ...start.fight, board, connections: [], foeHp: 9e6, foeMaxHp: 9e6, hiddenChestSlot: null, ...fight } as LabFightState };
};
const play = (s: { run: LabRunState; fight: LabFightState }, slots: number[], isEcho = false) =>
  resolveLabMatch(s.run, s.fight, slots.map(i => s.fight.board[i]), { isEcho });
const ref = (hero: CharacterName) => `relic:${LAB_SIGNATURE_ITEM[hero]}`;
const fired = (hero: CharacterName, out: { steps: { sourceRef: string }[] }) => out.steps.some(s => s.sourceRef === ref(hero));
const count = (out: { steps: { kind: string }[] }, kind: string) => out.steps.filter(s => s.kind === kind).length;
/** The same Set with and without the item: [with, without]. */
const both = (hero: CharacterName, slots: number[], run: Partial<LabRunState> = {}, fight: Partial<LabFightState> = {}, echo = false) =>
  [true, false].map(own => play(setup(hero, own, run, fight), slots, echo));

describe('signature items', () => {
  it('Nine Lives: one knockout a floor leaves 1 heart, and each lost heart adds 12 damage, 9 times', () => {
    let { run, fight } = setup('Orange Tabby', true, { hearts: 1 }, { shields: 0 });
    const before = run.attrs.bonusBaseDmg ?? 0;
    ({ run, fight } = applyLabMistake(run, fight));
    expect([run.hearts, fight.status, (run.attrs.bonusBaseDmg ?? 0) - before]).toEqual([1, 'playing', 12]);
    ({ run, fight } = applyLabMistake(run, fight));
    expect([run.hearts, fight.status]).toEqual([0, 'lost']);
  });

  it('Lightning Tail: a fast Set gives 2 seconds back, and every 2nd one in a row echoes', () => {
    const now = { matches: 3, streak: 1, timeLeftMs: 50_000, timerTotalMs: 90_000 };
    const s = setup('Sly Fox', true, {}, now);
    const out = play({ ...s, fight: { ...s.fight, lastMatchAtMs: s.fight.elapsedMs } as LabFightState }, ROW);
    expect(fired('Sly Fox', out)).toBe(true);
    expect(out.fight.timeLeftMs).toBeGreaterThanOrEqual(52_000);
    expect(count(out, 'echo')).toBeGreaterThan(0);
  });

  it('Golden Bone: on every 2nd Set the 3 new cards are Holo and carry 8 damage', () => {
    const second = play(setup('Corgi', true, {}, { matches: 1 }), ROW), first = play(setup('Corgi', true, {}, { matches: 0 }), ROW);
    expect(second.fight.board.filter(c => c.holo && (c.bonusPoints ?? 0) >= 8).length).toBeGreaterThanOrEqual(3);
    expect(fired('Corgi', first)).toBe(false);
  });

  it('Northern Lights: a Rainbow Set fires 3 Lasers, any other Set does not', () => {
    expect(fired('Emperor Penguin', play(setup('Emperor Penguin', true), ROW))).toBe(true);
    expect(fired('Emperor Penguin', play(setup('Emperor Penguin', true), COLUMN))).toBe(false);
    const [mine, plain] = both('Emperor Penguin', ROW);
    expect(mine.fight.sourceDamage).not.toEqual(plain.fight.sourceDamage);
    expect(mine.totalDamage).toBeGreaterThan(plain.totalDamage);
  });

  it('High Tide: an Echo hits 3 times as hard and grows a heart at full hearts, up to 6', () => {
    const [mine, plain] = both('Axolotl', ROW, {}, { matches: 3 }, true);
    expect(mine.steps.find(s => s.damageDelta > 0)!.damageDelta).toBeGreaterThanOrEqual(plain.steps.find(s => s.damageDelta > 0)!.damageDelta * 2.8);
    let s = setup('Axolotl', true);
    const hearts = s.run.maxHearts;
    for (let i = 0; i < 9; i++) { const out = play({ run: { ...s.run, hearts: s.run.maxHearts }, fight: setup('Axolotl', true).fight }, ROW, true); s = { run: out.run, fight: s.fight }; }
    expect(s.run.attrs.highTide).toBe(6);
    expect(s.run.maxHearts).toBeGreaterThanOrEqual(hearts + 6);
  });

  it('Iron Bamboo: 3 Blasts every Set, and double damage at 4 hearts or less', () => {
    const [healthy] = both('Panda', COLUMN, { hearts: 8, maxHearts: 8 }), [low] = both('Panda', COLUMN, { hearts: 4, maxHearts: 8 });
    expect(count(healthy, 'blast')).toBeGreaterThan(0);
    const hit = (o: typeof low) => o.steps.find(s => s.damageDelta > 0)!.damageDelta;
    expect(hit(low)).toBeGreaterThanOrEqual(hit(healthy) * 1.9);
  });

  it('Living Mountain: the middle spot grows by 8 every Set and hits from anywhere', () => {
    const power = (s: ReturnType<typeof setup>) => ({ ...s, fight: { ...s.fight, slotPower: s.fight.slotPower.map((v, i) => (i === 4 ? 40 : v)) } });
    const mine = play(power(setup('Cairn Turtle', true)), ROW), plain = play(power(setup('Cairn Turtle', false)), ROW);
    expect(mine.fight.slotPower[4] - plain.fight.slotPower[4]).toBe(8);
    expect(mine.totalDamage).toBeGreaterThanOrEqual(plain.totalDamage + 40);
  });

  it('Eternal Flame: only every 3rd Set burns the whole board', () => {
    expect([0, 1, 2, 3, 4, 5].map(matches => fired('Ember Tiger', play(setup('Ember Tiger', true, {}, { matches }), ROW)))).toEqual([false, false, true, false, false, true]);
  });

  it('Money Cannon: every coin a Set earns is 9 damage', () => {
    const out = play(setup('Plump Pig', true), ROW);
    expect(out.totalCoins).toBeGreaterThan(0);
    expect(out.steps.find(s => s.sourceRef === ref('Plump Pig'))!.damageDelta).toBe(out.totalCoins * 9);
  });

  it('Black Market: the 2 dearest items in a new Shop are free, a Roll brings prices back', () => {
    const { run } = setup('Bandit Raccoon', true, { floor: 2 });
    const free = (r: LabRunState) => r.shop!.offers.filter(o => o.price === 0).length;
    const shop = generateLabShop(run).run;
    expect(free(shop)).toBe(2);
    expect(free(generateLabShop({ ...shop, floor: 2 }, 1).run)).toBe(0);
  });

  it('Super Ball: +20% Bounce, and Marked cards are hit again', () => {
    const [a, b] = [true, false].map(own => { const s = setup('Crafty Platypus', own); return computeLabLiveStats(s.run, s.fight).ricochetPct; });
    expect(a - b).toBe(20);
    const s = setup('Crafty Platypus', true, { attrs: { ...createLabRunForFighter('Crafty Platypus', 7).attrs, bonusRicochetPct: 300 } });
    const marked = { ...s, fight: { ...s.fight, board: s.fight.board.map(c => ({ ...c, marked: true })) } };
    expect(fired('Crafty Platypus', play(marked, ROW))).toBe(true);
  });

  it('Thunderhead: one bolt is enough for an all-bolt Set', () => {
    const [mixed, plain] = both('Chill Capybara', COLUMN), [real] = both('Chill Capybara', BOLTS);
    expect(fired('Chill Capybara', mixed)).toBe(true);
    expect(mixed.totalDamage).toBeGreaterThan(plain.totalDamage);
    expect(fired('Chill Capybara', real)).toBe(false);
  });

  it('Power Nap: a Set after 4 quiet seconds hits 60% harder', () => {
    const s = (own: boolean) => setup('Sleepy Sloth', own, {}, { matches: 2, streak: 0, elapsedMs: 30_000, lastMatchAtMs: 20_000, timeLeftMs: 60_000, timerTotalMs: 90_000 });
    const mine = play(s(true), COLUMN), plain = play(s(false), COLUMN), hit = (o: typeof mine) => o.steps.find(x => x.damageDelta > 0)!.damageDelta;
    expect(hit(mine) / hit(plain)).toBeGreaterThan(1.5);
    expect(mine.fight.timeLeftMs - plain.fight.timeLeftMs).toBe(2000);
  });

  it('Fourth Beat: every 4th Set is a Crit with Blasts, Lasers and Bounces', () => {
    expect([1, 2, 3, 4].map(n => fired('March Hare', play(setup('March Hare', true, {}, { matches: n - 1 }), ROW)))).toEqual([false, false, false, true]);
    const out = play(setup('March Hare', true, {}, { matches: 3 }), ROW);
    expect(out.steps.some(s => s.isCrit || s.isSuperCrit)).toBe(true);
    for (const kind of ['blast', 'laser', 'ricochet']) expect([kind, count(out, kind) > 0]).toEqual([kind, true]);
  });

  it('Top Banana: the 3rd card you tap stays, 8 damage stronger', () => {
    const out = play(setup('Monkey', true), ROW);
    expect(out.fight.board[2]).toMatchObject({ id: 't2', bonusPoints: 8 });
    expect(out.fight.board[0].id).not.toBe('t0');
  });
});
