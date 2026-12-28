/** All 15 Global Signatures do exactly what their Master Plan v3 §4.4 cards say. */
import { applyLabMistake, computeLabLiveStats, createLabRunForFighter, generateLabShop, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { HERO } from '@/lab/heroRules';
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
    expect(doubledHit).toBe(baseHit * 2);
    // Second knockout on the same floor defeats cleanly
    ({ run, fight } = applyLabMistake(run, fight));
    expect([run.hearts, fight.status]).toEqual([0, 'lost']);
  });

  it('Lightning Tail: Sets under 5s add +2 seconds and trigger 1 sure Echo', () => {
    const now = { matches: 3, streak: 1, timeLeftMs: 50_000, timerTotalMs: 90_000 };
    const s = setup('Sly Fox', true, {}, now);
    const out = play({ ...s, fight: { ...s.fight, lastMatchAtMs: s.fight.elapsedMs } as LabFightState }, ROW);
    expect(fired('Sly Fox', out)).toBe(true);
    expect(out.fight.timeLeftMs).toBeGreaterThanOrEqual(52_000);
    expect(count(out, 'echo')).toBeGreaterThan(0);
  });

  it('Golden Bone: on Corgi Fetch upgrades 2 deck cards; on other heroes upgrades 1 deck card every 3rd Set', () => {
    // 1. Non-Corgi cameo: upgrades 1 deck card to permanent Holo & Gold on every 3rd Set (not 1st or 2nd!)
    const firstSetup = setup('Orange Tabby', false, { relics: ['golden-bone'] }, { matches: 0 });
    const first = play(firstSetup, ROW);
    expect(fired('Corgi', first)).toBe(false);

    const thirdSetup = setup('Orange Tabby', false, { relics: ['golden-bone'] }, { matches: 2 });
    const targetDeckId = thirdSetup.fight.board[0].deckCardId!;
    const third = play(thirdSetup, ROW);
    expect(fired('Corgi', third)).toBe(true);
    const upgradedCameo = third.run.deck?.find(d => d.id === targetDeckId);
    expect(upgradedCameo?.holo).toBe(true);
    expect(upgradedCameo?.material).toBe('gold');

    // 2. Corgi with Golden Bone: fetching the Golden Ball upgrades 2 matched deck cards to Holo & Gold!
    const corgiSetup = setup('Corgi', true);
    corgiSetup.fight.board[0] = { ...corgiSetup.fight.board[0], isGoldenBall: true };
    corgiSetup.fight.goldenBallSlot = 0;
    corgiSetup.fight.goldenBallCardId = corgiSetup.fight.board[0].id;
    const trioDeckIds = ROW.map(i => corgiSetup.fight.board[i].deckCardId!);
    const fetched = play(corgiSetup, ROW);
    const upgradedCount = trioDeckIds.filter(did => {
      const dc = fetched.run.deck?.find(d => d.id === did);
      return Boolean(dc?.holo && dc?.material === 'gold');
    }).length;
    expect(upgradedCount).toBe(2);
  });

  it('Northern Lights: Rainbow Sets fire 1 extra Laser and boost all Laser damage by +35%; non-Rainbow does not', () => {
    expect(fired('Emperor Penguin', play(setup('Emperor Penguin', true), ROW))).toBe(true);
    expect(fired('Emperor Penguin', play(setup('Emperor Penguin', true), COLUMN))).toBe(false);
    const [mine, plain] = both('Emperor Penguin', ROW);
    expect(count(mine, 'laser')).toBeGreaterThanOrEqual(count(plain, 'laser') + 1);
    expect(mine.totalDamage).toBeGreaterThan(plain.totalDamage * 1.5);
  });

  it('High Tide: Echoes deal ×1.35 damage and add +1 Max Heart at full hearts, up to 6', () => {
    const [mine, plain] = both('Axolotl', ROW, {}, { matches: 3 }, true);
    expect(mine.steps.find(s => s.damageDelta > 0)!.damageDelta).toBe(
      Math.round(plain.steps.find(s => s.damageDelta > 0)!.damageDelta * 1.35)
    );
    let s = setup('Axolotl', true);
    const hearts = s.run.maxHearts;
    for (let i = 0; i < 9; i++) {
      const out = play({ run: { ...s.run, hearts: s.run.maxHearts }, fight: setup('Axolotl', true).fight }, ROW, true);
      s = { run: out.run, fight: s.fight };
    }
    expect(s.run.attrs.highTide).toBe(6);
    expect(s.run.maxHearts).toBeGreaterThanOrEqual(hearts + 6);
  });

  it('Iron Bamboo: your first 3 Weapons on your belt fire TWICE every Set', () => {
    const [mine, plain] = both('Panda', COLUMN, { weapons: ['snowball', 'aegis-ward', 'blast-powder'], attrs: { ...createLabRunForFighter('Panda', 77).attrs, snowballDmg: 10 } });
    // Snowball grows +3 normally (13 * 1 * Panda 1.75 = 23) vs +6 with Iron Bamboo (16 * 2 * Panda 1.75 = 56)!
    expect(mine.run.attrs.snowballDmg).toBe(16);
    expect(plain.run.attrs.snowballDmg).toBe(13);
    const snowDmg = (o: typeof mine) => o.steps.find(s => s.sourceRef === 'weapon:snowball')!.damageDelta;
    expect(snowDmg(plain)).toBe(Math.round(13 * HERO.pandaAllDmgMult));
    expect(snowDmg(mine)).toBe(Math.round(16 * 2 * HERO.pandaAllDmgMult));
  });

  it('Living Mountain (Bug B5 FIXED): using your strongest spot counts its Spot Power 3× and splashes +4 to neighbors (no Echo fire)', () => {
    const withPower = (own: boolean) => {
      const s = setup('Cairn Turtle', own);
      return { ...s, fight: { ...s.fight, slotPower: s.fight.slotPower.map((_, i) => (i === 4 ? 40 : 0)) } };
    };
    const mine = play(withPower(true), MIDDLE_ROW);
    const plain = play(withPower(false), MIDDLE_ROW);
    expect(fired('Cairn Turtle', mine)).toBe(true);
    // Base counts 1× (40), Living Mountain adds +2× (80) so strongest spot counts 3× total!
    expect(mine.steps.find(s => s.sourceRef === ref('Cairn Turtle'))!.damageDelta).toBe(80);
    // Splashes +4 Spot Power to orthogonal neighbors of slot 4 (slots 1, 3, 5, 7)
    expect(mine.fight.slotPower[1] - plain.fight.slotPower[1]).toBe(4);
    // Does NOT fire on Echoes or when strongest spot is not matched
    expect(fired('Cairn Turtle', play(withPower(true), MIDDLE_ROW, true))).toBe(false);
    expect(fired('Cairn Turtle', play(withPower(true), ROW))).toBe(false);
  });

  it('Eternal Flame: every 3rd Fire ignites the entire board', () => {
    // Ember Tiger with no extra Fire weapons fires exactly 1 free Fire per All-Orange COLUMN Set!
    let state = setup('Ember Tiger', true, { weapons: [] });
    const firedBySet: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      const out = play(state, COLUMN);
      firedBySet.push(fired('Ember Tiger', out));
      const nextBase = setup('Ember Tiger', true, { weapons: [] });
      state = { run: out.run, fight: { ...out.fight, board: nextBase.fight.board, foeHp: 9e6 } };
    }
    expect(firedBySet).toEqual([false, false, true]);
  });

  it('Money Cannon: every coin earned in a Set deals 1 damage (scaled through whole-chain multiplier)', () => {
    // Plump Pig at 0 coins -> pigSavingsMult = 1.0, exact 1 damage per coin!
    const out = play(setup('Plump Pig', true, { coins: 0 }), ROW);
    expect(out.totalCoins).toBeGreaterThan(0);
    expect(out.steps.find(s => s.sourceRef === ref('Plump Pig'))!.damageDelta).toBe(out.totalCoins);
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

  it('Fourth Beat: every 4th Set is a sure Crit and fires every Weapon 2 times', () => {
    expect([1, 2, 3, 4].map(n => fired('March Hare', play(setup('March Hare', true, {}, { matches: n - 1 }), ROW)))).toEqual([false, false, false, true]);
    const [beat4, plain4] = both('March Hare', ROW, { weapons: ['snowball'], attrs: { ...createLabRunForFighter('March Hare', 77).attrs, snowballDmg: 10 } }, { matches: 3 });
    expect(beat4.steps[0].isCrit).toBe(true);
    expect(beat4.run.attrs.snowballDmg).toBe(16); // +3 * 2 = +6!
    expect(plain4.run.attrs.snowballDmg).toBe(13);
  });

  it('Top Banana: 3rd tapped Left/Right card mirrors across on other heroes; Monkey Mirrors deal ×1.35 damage', () => {
    // Non-Monkey cameo: 3rd tapped slot is slot 6 (Left wing) -> mirrors across to slot 8!
    const cameo = play(setup('Orange Tabby', false, { relics: ['top-banana'] }), COLUMN);
    expect(fired('Monkey', cameo)).toBe(true);
    expect(cameo.steps.find(s => s.sourceRef === ref('Monkey'))!.affectedSlots).toContain(8);

    // On Monkey: Top Banana raises Monkey's Mirror damage from HERO.monkeyMirrorMult (1.0) -> 1.35!
    const [monkeyFull, monkeyBase] = both('Monkey', COLUMN);
    const mirrorDmg = (o: typeof monkeyFull) => o.steps.find(s => s.sourceRef === 'fighter:Monkey')!.damageDelta;
    const expectedRatio = 1.35 / HERO.monkeyMirrorMult;
    expect(Math.abs(mirrorDmg(monkeyFull) - Math.round(mirrorDmg(monkeyBase) * expectedRatio))).toBeLessThanOrEqual(2);
    expect(mirrorDmg(monkeyFull)).toBeGreaterThan(mirrorDmg(monkeyBase) * (expectedRatio - 0.08));
  });
});
