/** All 15 Global Signatures do exactly what their Master Plan v3 §4.4 cards say. */
import { applyLabMistake, computeLabLiveStats, createLabRunForFighter, generateLabShop, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { HERO } from '@/lab/heroRules';
import { ITEM } from '@/lab/itemNumbers';
import { LAB_LANE_GIFTS } from '@/lab/prices';
import { LAB_SIGNATURE_ITEM } from '@/lab/signatures';
import type { LabFightState, LabRunState } from '@/lab/types';
import type { CharacterName } from '@/types';

const ROW = [0, 1, 2]; // Rainbow (red, green, purple) all oval
const COLUMN = [0, 3, 6]; // All Orange (red), all-diff shapes (oval, diamond, squiggle)
const MIDDLE_ROW = [3, 4, 5]; // Uses pinned slot 4
const BOLTS = [6, 7, 8]; // All Bolt (squiggle), Rainbow

/** Nine cards: a shape to a row, a color to a column, bolts at the bottom, linked to real deckCardIds. */
const setup = (hero: CharacterName, own: boolean, run: Partial<LabRunState> = {}, fight: Partial<LabFightState> = {}) => {
  const base = createLabRunForFighter(hero, 77);
  const start = startLabFloor({ ...base, weapons: [], relics: own ? [LAB_SIGNATURE_ITEM[hero]!] : [], ...run });
  const deck = start.run.deck ?? [];
  const board = Array.from({ length: 9 }, (_, i) => ({
    ...start.fight.board[i % start.fight.board.length],
    id: `t${i}`,
    deckCardId: deck[i]?.id,
    holo: false,
    isWild: false,
    marked: false,
    isGoldenBall: false,
    bonusPoints: 0,
    bonusMoney: 0,
    material: 'paper' as const,
    color: (['red', 'green', 'purple'] as const)[i % 3],
    shape: (['oval', 'diamond', 'squiggle'] as const)[Math.floor(i / 3)],
    number: 1 as const,
    shading: 'solid' as const,
  }));
  return {
    run: start.run,
    fight: {
      ...start.fight,
      board,
      activeAttributes: ['shape', 'color'],
      baseAttributes: ['shape', 'color'],
      connections: [],
      foeHp: 9e6,
      foeMaxHp: 9e6,
      hiddenChestSlot: null,
      ...fight,
    } as LabFightState,
  };
};
const play = (s: { run: LabRunState; fight: LabFightState }, slots: number[], isEcho = false) =>
  resolveLabMatch(s.run, s.fight, slots.map(i => s.fight.board[i]), { isEcho });
const ref = (hero: CharacterName) => `relic:${LAB_SIGNATURE_ITEM[hero]}`;
const fired = (hero: CharacterName, out: { steps: { sourceRef: string }[] }) => out.steps.some(s => s.sourceRef === ref(hero));
const count = (out: { steps: { kind: string }[] }, kind: string) => out.steps.filter(s => s.kind === kind).length;
/** The same Set with and without the item: [with, without]. */
const both = (hero: CharacterName, slots: number[], run: Partial<LabRunState> = {}, fight: Partial<LabFightState> = {}, echo = false) =>
  [true, false].map(own => play(setup(hero, own, run, fight), slots, echo));

describe('all 15 Master Plan v3 Global Signatures', () => {
  it('Nine Lives: once a floor, survives knockout at 1 heart and doubles damage (+100%)', () => {
    let { run, fight } = setup('Orange Tabby', true, { hearts: 1 }, { shields: 0 });
    const baseHit = play({ run, fight }, ROW).steps.find(s => s.damageDelta > 0)!.damageDelta;
    ({ run, fight } = applyLabMistake(run, fight));
    expect([run.hearts, fight.status, fight.nineLivesUsedThisFight]).toEqual([1, 'playing', true]);
    const doubledHit = play({ run, fight }, ROW).steps.find(s => s.damageDelta > 0)!.damageDelta;
    expect(Math.abs(doubledHit - baseHit * 2)).toBeLessThanOrEqual(1);
    // Second knockout on the same floor defeats cleanly
    ({ run, fight } = applyLabMistake(run, fight));
    expect([run.hearts, fight.status]).toEqual([0, 'lost']);
  });

  it('Lightning Tail: Sets under 5s add +1 second and a better chance to Echo', () => {
    const now = { matches: 3, streak: 1, timeLeftMs: 50_000, timerTotalMs: 90_000 };
    const s = setup('Sly Fox', true, {}, now);
    const out = play({ ...s, fight: { ...s.fight, lastMatchAtMs: s.fight.elapsedMs } as LabFightState }, ROW);
    expect(fired('Sly Fox', out)).toBe(true);
    expect(out.fight.timeLeftMs).toBeGreaterThanOrEqual(51_000);
    // It is a chance (+25%), not a promise.
    expect(out.fight.timeLeftMs).toBeGreaterThan(50_000);
  });

  it('Golden Bone: every 2nd Set turns 1 deck card Holo and Gold, for every hero', () => {
    for (const hero of ['Orange Tabby', 'Corgi'] as const) {
      const first = play(setup(hero, false, { relics: ['golden-bone'] }, { matches: 0 }), ROW);
      expect(first.steps.some(s => s.sourceRef === 'relic:golden-bone')).toBe(false);

      const before = setup(hero, false, { relics: ['golden-bone'] }, { matches: 1 });
      const second = play(before, ROW);
      expect(second.steps.some(s => s.sourceRef === 'relic:golden-bone')).toBe(true);
      const shiny = (deck: LabRunState['deck']) => deck?.filter(d => d.holo && d.material === 'gold').length ?? 0;
      expect(shiny(second.run.deck)).toBe(shiny(before.run.deck) + 1);
    }
  });

  it('Northern Lights: Rainbow Sets fire 1 extra Laser and boost all Laser damage by +35%; non-Rainbow does not', () => {
    expect(fired('Emperor Penguin', play(setup('Emperor Penguin', true), ROW))).toBe(true);
    expect(fired('Emperor Penguin', play(setup('Emperor Penguin', true), COLUMN))).toBe(false);
    const [mine, plain] = both('Emperor Penguin', ROW);
    expect(count(mine, 'laser')).toBeGreaterThanOrEqual(count(plain, 'laser') + 1);
    expect(mine.totalDamage).toBeGreaterThan(plain.totalDamage * 1.5);
  });

  it('High Tide: Echoes hit harder for every Echo card you hold, and the Sets you make do not', () => {
    const first = (o: ReturnType<typeof play>) => o.steps.find(s => s.damageDelta > 0)!.damageDelta;
    const { pct } = LAB_LANE_GIFTS['relic:high-tide'][0];
    const ratio = (relics: string[]) => {
      const echo = (own: boolean) => first(play(setup('Axolotl', false, { relics: own ? [...relics, 'high-tide'] : relics, attrs: { ...createLabRunForFighter('Axolotl', 77).attrs, bonusBaseDmg: 988 } }, { matches: 3 }), ROW, true));
      return echo(true) / echo(false);
    };
    expect(ratio([])).toBeCloseTo(1 + pct / 100, 1);
    expect(ratio(['echo-mint', 'volatile-tethers'])).toBeCloseTo(1 + (3 * pct) / 100, 1);
    const [mine, plain] = both('Axolotl', ROW, {}, { matches: 3 });
    expect(first(mine)).toBe(first(plain));
  });

  it('Iron Bamboo: your first 2 Weapons on your belt fire TWICE every Set', () => {
    const [mine, plain] = both('Panda', COLUMN, { weapons: ['snowball', 'aegis-ward', 'blast-powder'], attrs: { ...createLabRunForFighter('Panda', 77).attrs, snowballDmg: 10 } });
    // Snowball scales linearly with copies: +5 normally (15 * Panda mult) vs +10 with Iron Bamboo (20 * Panda mult; no quadratic copies² double-dip)!
    expect(mine.run.attrs.snowballDmg).toBe(20);
    expect(plain.run.attrs.snowballDmg).toBe(15);
    const snowDmg = (o: typeof mine) => o.steps.find(s => s.sourceRef === 'weapon:snowball')!.damageDelta;
    expect(snowDmg(plain)).toBe(Math.round(15 * HERO.pandaAllDmgMult));
    expect(snowDmg(mine)).toBe(Math.round(20 * HERO.pandaAllDmgMult));
  });

  it('Living Mountain (Bug B5 FIXED): using your strongest spot counts its damage 2× (no Echo fire)', () => {
    const withPower = (own: boolean) => {
      const s = setup('Cairn Turtle', own);
      return { ...s, fight: { ...s.fight, slotPower: s.fight.slotPower.map((_, i) => (i === 4 ? 40 : 0)) } };
    };
    const mine = play(withPower(true), MIDDLE_ROW);
    const plain = play(withPower(false), MIDDLE_ROW);
    expect(fired('Cairn Turtle', mine)).toBe(true);
    // Base counts 1× (40), Living Mountain adds +1× (40) so strongest spot counts 2× total!
    expect(mine.steps.find(s => s.sourceRef === ref('Cairn Turtle'))!.damageDelta).toBe(40);
    // And nothing else: the card says one thing
    expect(mine.fight.slotPower[1]).toBe(plain.fight.slotPower[1]);
    // Does NOT fire on Echoes or when strongest spot is not matched
    expect(fired('Cairn Turtle', play(withPower(true), MIDDLE_ROW, true))).toBe(false);
    expect(fired('Cairn Turtle', play(withPower(true), ROW))).toBe(false);
  });

  it('Eternal Flame: every 4th Fire ignites the entire board', () => {
    // Ember Tiger with no Fire weapons starts `HERO.tigerFires` free Fires with every orange Set: which Sets pass a 4th Fire?
    const passesFourth = (set: number) => Math.floor((set * HERO.tigerFires) / 4) > Math.floor(((set - 1) * HERO.tigerFires) / 4);
    let state = setup('Ember Tiger', true, { weapons: [] });
    const firedBySet: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const out = play(state, COLUMN);
      firedBySet.push(fired('Ember Tiger', out));
      const nextBase = setup('Ember Tiger', true, { weapons: [] });
      state = { run: out.run, fight: { ...out.fight, board: nextBase.fight.board, foeHp: 9e6 } };
    }
    expect(firedBySet).toEqual([1, 2, 3, 4].map(passesFourth));
    expect(firedBySet).toContain(false);
    expect(firedBySet).toContain(true);
  });

  it('Money Cannon: every 15 coins earned in a fight fire a shot (scaled through whole-chain multiplier)', () => {
    // Plump Pig at 0 coins -> pigSavingsMult = 1.0, exactly one shot for every 15 coins!
    const out = play(setup('Plump Pig', true, { coins: 0, attrs: { ...createLabRunForFighter('Plump Pig', 77).attrs, bonusCoinPerMatch: 14 } }), ROW);
    expect(out.totalCoins).toBeGreaterThanOrEqual(15);
    expect(out.steps.find(s => s.sourceRef === ref('Plump Pig'))!.damageDelta).toBe(ITEM.moneyCannon.damage * Math.floor(out.totalCoins / ITEM.moneyCannon.coins));
  });

  it('Black Market: 1 random Shop item is free every visit, and a Roll brings prices back', () => {
    const { run } = setup('Bandit Raccoon', true, { floor: 2 });
    const free = (r: LabRunState) => r.shop!.offers.filter(o => o.price === 0).length;
    const shop = generateLabShop(run).run;
    expect(free(shop)).toBe(1);
    expect(free(generateLabShop({ ...shop, floor: 2 }, 1).run)).toBe(0);
  });

  it('Super Ball: every Bounce splits into +2 extra Bounces across the board', () => {
    const [withSB, withoutSB] = [true, false].map(own => {
      const s = setup('Crafty Platypus', own, { weapons: ['chaos-shard'], attrs: { ...createLabRunForFighter('Crafty Platypus', 77).attrs, bonusRicochetPct: 100 } });
      return { stats: computeLabLiveStats(s.run, s.fight), out: play(s, ROW) };
    });
    expect(withSB.stats.extraRicochetBounces - withoutSB.stats.extraRicochetBounces).toBe(2);
    const bounceSlots = (o: typeof withSB.out) => o.steps.find(s => s.kind === 'ricochet')!.affectedSlots.length;
    expect(bounceSlots(withSB.out)).toBe(bounceSlots(withoutSB.out) + 2);
  });

  it('Thunderhead (Bug B6 FIXED): All-Bolt Sets supercharge Bolt zaps & fire 1 free Chain Bounce (and never fires when shape is inactive)', () => {
    // Put an extra Bolt on slot 0 so otherBolts > 0
    const mkBoltBoard = (hero: CharacterName, own: boolean, activeAttributes: LabFightState['activeAttributes'] = ['shape', 'color']) => {
      const s = setup(hero, own, {}, { activeAttributes, baseAttributes: activeAttributes });
      s.fight.board[0] = { ...s.fight.board[0], shape: 'squiggle' };
      return s;
    };
    // On Chill Capybara: All-Bolt Set boosts Storm Sculptor zap (1.5×), emits relic:thunderhead & fires a free Chain Bounce!
    const capMine = play(mkBoltBoard('Chill Capybara', true), BOLTS);
    const capPlain = play(mkBoltBoard('Chill Capybara', false), BOLTS);
    expect(fired('Chill Capybara', capMine)).toBe(true);
    expect(count(capMine, 'ricochet')).toBeGreaterThanOrEqual(1);
    expect(capMine.steps.find(s => s.sourceRef === 'fighter:Chill Capybara')!.damageDelta).toBeGreaterThan(
      capPlain.steps.find(s => s.sourceRef === 'fighter:Chill Capybara')!.damageDelta
    );

    // As a global cameo on Orange Tabby: emits relic:thunderhead zap step & fires a free Chain Bounce!
    const cameoSetup = mkBoltBoard('Orange Tabby', false);
    cameoSetup.run = { ...cameoSetup.run, relics: ['thunderhead'] };
    const cameo = play(cameoSetup, BOLTS);
    expect(fired('Chill Capybara', cameo)).toBe(true);
    expect(count(cameo, 'ricochet')).toBeGreaterThanOrEqual(1);

    // Bug B6 guard: when shape is NOT active, Thunderhead NEVER fires!
    const inactiveSetup = mkBoltBoard('Orange Tabby', false, ['color', 'number']);
    inactiveSetup.run = { ...inactiveSetup.run, relics: ['thunderhead'] };
    const inactiveShape = play(inactiveSetup, BOLTS);
    expect(fired('Chill Capybara', inactiveShape)).toBe(false);
    expect(count(inactiveShape, 'ricochet')).toBe(0);
  });

  it('Power Nap: Sets after waiting 4 seconds always Crit and add +1 second', () => {
    const s = (own: boolean) =>
      setup('Sleepy Sloth', own, {}, { matches: 2, streak: 0, elapsedMs: 30_000, lastMatchAtMs: 20_000, timeLeftMs: 60_000, timerTotalMs: 90_000 });
    const mine = play(s(true), COLUMN);
    const plain = play(s(false), COLUMN);
    expect(mine.steps[0].isCrit).toBe(true);
    expect(mine.steps[0].damageDelta).toBe(plain.steps[0].damageDelta * 2);
    expect(mine.fight.timeLeftMs - plain.fight.timeLeftMs).toBe(1000);
  });

  it('Fourth Beat: every 4th Set is a sure Crit and fires every Weapon 3 times', () => {
    expect([1, 2, 3, 4].map(n => fired('March Hare', play(setup('March Hare', true, {}, { matches: n - 1 }), ROW)))).toEqual([false, false, false, true]);
    const [beat4, plain4] = both('March Hare', ROW, { weapons: ['snowball'], attrs: { ...createLabRunForFighter('March Hare', 77).attrs, snowballDmg: 10 } }, { matches: 3 });
    expect(beat4.steps[0].isCrit).toBe(true);
    expect(beat4.run.attrs.snowballDmg).toBe(25); // +5 * 3 = +15!
    expect(plain4.run.attrs.snowballDmg).toBe(15);
  });

  it('Top Banana: 3rd tapped Left/Right card mirrors across on other heroes; Monkey Mirrors deal ×2 damage', () => {
    // Non-Monkey cameo: 3rd tapped slot is slot 6 (Left wing) -> mirrors across to slot 8!
    const cameo = play(setup('Orange Tabby', false, { relics: ['top-banana'] }), COLUMN);
    expect(fired('Monkey', cameo)).toBe(true);
    expect(cameo.steps.find(s => s.sourceRef === ref('Monkey'))!.affectedSlots).toContain(8);

    // On Monkey: Top Banana raises Monkey's Mirror damage from HERO.monkeyMirrorMult -> 2!
    const [monkeyFull, monkeyBase] = both('Monkey', COLUMN);
    const mirrorDmg = (o: typeof monkeyFull) => o.steps.find(s => s.sourceRef === 'fighter:Monkey')!.damageDelta;
    const expectedRatio = 2 / HERO.monkeyMirrorMult;
    expect(Math.abs(mirrorDmg(monkeyFull) - Math.round(mirrorDmg(monkeyBase) * expectedRatio))).toBeLessThanOrEqual(2);
    expect(mirrorDmg(monkeyFull)).toBeGreaterThan(mirrorDmg(monkeyBase) * (expectedRatio - 0.08));
  });
});
