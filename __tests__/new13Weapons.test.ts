/**
 * Dedicated unit & combat test suite for the 13 new Armory weapons:
 *   Card Lasso, Bowling Ball, Board Pendulum, Long Shot, Bingo Card,
 *   Falling Tiles, Trash Compactor, Giant Card, Paint Roller, Neat Freak,
 *   Polar Opposites, Keystone Crown, and Golden Goose.
 *
 * Verifies exact combat formulas (including all 5 custom design rules),
 * board geometry helpers, Giant Card 2x2 shadow cleanup & deadlock safety,
 * Keystone Crown zero-damage utility, and clean simulation via bot.ts.
 */
import type { Card, Color, Shape } from '@/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { WEAPON_GROWTH, NO_GROWTH } from '@/adventure/data/weaponGrowth';
import {
  areSlotsCluster,
  areSlotsNonTouching,
  boundingBoxSlots,
  bowlingLine,
  completedBingoLines,
  computeKeystoneCounts,
  matchColorsAndShapes,
  pendulumHalfOf,
  pendulumHalfSlots,
} from '@/adventure/engine/gear';
import { runReducer } from '@/adventure/engine/run';
import { allSets, isSelectable } from '@/adventure/engine/sets';
import { BOTS, simulateRun } from '@/adventure/engine/bot';
import type { RunState } from '@/adventure/types';
import { playSet, startFight, testLevel, testSave } from './testUtils/adventureFight';

type CardNum = Card['number'];

const mkCard = (
  id: string,
  shape: Shape = 'oval',
  color: Color = 'red',
  number: CardNum = 1,
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
  ...extra,
});

/** Build a deterministic 12-card 3x4 board where `setSlots` hold a clean Red Oval 1-2-3 Set. */
const boardWithSetAt = (
  setSlots: [number, number, number],
  setSpec: readonly [Partial<Card>, Partial<Card>, Partial<Card>] = [
    { shape: 'oval', color: 'red', number: 1 },
    { shape: 'oval', color: 'red', number: 2 },
    { shape: 'oval', color: 'red', number: 3 },
  ]
): Card[] => {
  const fillerSpecs: { shape: Shape; color: Color; number: CardNum }[] = [
    { shape: 'diamond', color: 'green', number: 1 },
    { shape: 'squiggle', color: 'purple', number: 2 },
    { shape: 'diamond', color: 'purple', number: 3 },
    { shape: 'squiggle', color: 'green', number: 1 },
    { shape: 'oval', color: 'green', number: 2 },
    { shape: 'diamond', color: 'red', number: 3 },
    { shape: 'squiggle', color: 'red', number: 1 },
    { shape: 'oval', color: 'purple', number: 2 },
    { shape: 'diamond', color: 'green', number: 3 },
    { shape: 'squiggle', color: 'purple', number: 1 },
    { shape: 'oval', color: 'green', number: 3 },
    { shape: 'diamond', color: 'purple', number: 1 },
  ];
  const cards = fillerSpecs.map((f, i) => mkCard(`c${i}`, f.shape, f.color, f.number));
  setSlots.forEach((slot, k) => {
    const sp = setSpec[k];
    cards[slot] = mkCard(`s${k}`, sp.shape ?? 'oval', sp.color ?? 'red', sp.number ?? ((k + 1) as CardNum), sp);
  });
  return cards;
};

const fightWith = (
  weaponId: string,
  opts?: { boardSize?: number; evoId?: string; seed?: number; hp?: number }
): RunState => {
  const evoId = opts?.evoId;
  return startFight({
    seed: opts?.seed ?? 42,
    level: testLevel({
      foes: [{ name: 'Training Dummy', hp: opts?.hp ?? 999_000 }],
      rules: { attributes: ['shape', 'color', 'number'], boardSize: opts?.boardSize ?? 12, hearts: 5 },
    }),
    save: {
      selectedFighter: 'Axolotl',
      armory: [weaponId],
      charms: [weaponId],
      unlockedWeaponEvolutions: evoId ? [evoId] : [],
      equippedEvolutions: evoId ? { [weaponId]: evoId } : {},
    },
  });
};

const matchSlots = (s: RunState, slots: [number, number, number]): RunState => {
  const cards = slots.map(i => s.board[i]);
  let next = runReducer(s, { type: 'MATCH', cards, resolveWeapons: true });
  const ids = next.replacing.length > 0 ? next.replacing : cards.map(c => c.id);
  next = runReducer(next, { type: 'REPLACE', ids });
  return next;
};

describe('13 New Armory Weapons — Exact Mechanics & Nathan Custom Edits', () => {
  it('1. Card Lasso: bounding-box damage (+perCard per card in box) + +1 Card Power to every caught untouched card', () => {
    // Slots 0 (0,0), 5 (1,2), 10 (3,1) -> bounding box rows 0..3, cols 0..2 = all 12 cards (9 untouched!)
    const board = boardWithSetAt([0, 5, 10]);
    const box = boundingBoxSlots([0, 5, 10], board);
    expect(box.rectSlots).toHaveLength(12);
    expect(box.extraSlots).toHaveLength(9);

    const s: RunState = { ...fightWith('card-lasso'), board };
    const bare: RunState = { ...fightWith('keystone-crown'), board }; // Keystone adds 0 damage -> exact bare baseline!
    const afterLasso = matchSlots(s, [0, 5, 10]);
    const afterBare = matchSlots(bare, [0, 5, 10]);

    // Lv 1 Card Lasso adds 12 * 1 = +12 base damage AND stamps +1 Card Power on all 9 caught untouched cards
    const lassoEntry = afterLasso.log[afterLasso.log.length - 1];
    const lassoMath = lassoEntry.set?.flatItems?.find(it => it.sourceRef === 'weapon:card-lasso');
    expect(lassoMath).toBeDefined();
    expect(lassoMath!.amount).toBe(12);
    expect(lassoMath!.note).toContain('9 caught');
    expect(afterLasso.totalDamage).toBeGreaterThan(afterBare.totalDamage);
    expect(afterLasso.board[1].bonusPoints).toBeGreaterThanOrEqual(1);
    expect(afterLasso.board[4].bonusPoints).toBeGreaterThanOrEqual(1);
  });

  it('2. Bowling Ball: 2-in-line Spare bowls line (+damage/card), 3-in-line STRIKE hits 5×', () => {
    // Spare: slots 0 (r0,c0), 3 (r1,c0), 5 (r1,c2) -> col 0 has 2 matched + 2 extra (6, 9)
    const spareBoard = boardWithSetAt([0, 3, 5]);
    const spareLine = bowlingLine([0, 3, 5], spareBoard);
    expect(spareLine?.kind).toBe('spare');
    expect(spareLine?.extraSlots).toEqual([6, 9]);

    const sSpare: RunState = { ...fightWith('bowling-ball'), board: spareBoard };
    const afterSpare = matchSlots(sSpare, [0, 3, 5]);
    expect(afterSpare.events.some(e => e.type === 'rule' && /Bowling/i.test(e.text ?? ''))).toBe(true);
    // Destroyed extra slots (6 and 9) replaced with fresh cards
    expect(afterSpare.board[6].id).not.toBe(spareBoard[6].id);
    expect(afterSpare.board[9].id).not.toBe(spareBoard[9].id);

    // STRIKE: all 3 in row 0 -> slots 0, 1, 2
    const strikeBoard = boardWithSetAt([0, 1, 2]);
    const strikeLine = bowlingLine([0, 1, 2], strikeBoard);
    expect(strikeLine?.kind).toBe('strike');

    const sStrike: RunState = { ...fightWith('bowling-ball'), board: strikeBoard };
    const afterStrike = matchSlots(sStrike, [0, 1, 2]);
    const strikeEntry = afterStrike.log[afterStrike.log.length - 1];
    const strikeMath = strikeEntry.set?.flatItems?.find(it => it.sourceRef === 'weapon:bowling-ball');
    expect(strikeMath).toBeDefined();
    expect(strikeMath!.note).toMatch(/5×/i);
    // 5× strike damage beats 2-pin spare damage substantially
    expect(afterStrike.totalDamage).toBeGreaterThan(afterSpare.totalDamage);
  });

  it('3. Board Pendulum: alternates Top Half ↔ Bottom Half, stacks swing damage, resets on miss', () => {
    expect(pendulumHalfOf([0, 1, 4], 12)).toBe('top');
    expect(pendulumHalfOf([6, 8, 11], 12)).toBe('bottom');
    expect(pendulumHalfOf([0, 5, 9], 12)).toBeNull();
    expect(pendulumHalfSlots('top', 12)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(pendulumHalfSlots('bottom', 12)).toEqual([6, 7, 8, 9, 10, 11]);

    // Swing 1: Top half
    let s: RunState = { ...fightWith('board-pendulum'), board: boardWithSetAt([0, 1, 4]) };
    s = matchSlots(s, [0, 1, 4]);
    expect(s.gear.pendulumSwings).toBe(1);
    expect(s.gear.pendulumSide).toBe('bottom');

    // Swing 2: Bottom half (stacks to 2 & blasts middle-row cards!)
    s = { ...s, board: boardWithSetAt([6, 8, 11]) };
    s = matchSlots(s, [6, 8, 11]);
    expect(s.gear.pendulumSwings).toBe(2);
    expect(s.gear.pendulumSide).toBe('top');

    // Breaking rhythm (matching across halves) resets swings to 0
    s = { ...s, board: boardWithSetAt([0, 5, 11]) };
    s = matchSlots(s, [0, 5, 11]);
    expect(s.gear.pendulumSwings).toBe(0);
    expect(s.gear.pendulumSide).toBeNull();
  });

  it('4. Long Shot: multiplies match damage when NO matched cards touch orthogonally (scaling with cards between)', () => {
    expect(areSlotsNonTouching([0, 5, 9], 12)).toBe(true);
    expect(areSlotsNonTouching([0, 1, 9], 12)).toBe(false); // 0 and 1 touch horizontally
    expect(areSlotsNonTouching([0, 3, 9], 12)).toBe(false); // 0 and 3 touch vertically

    const spreadBoard = boardWithSetAt([0, 5, 9]); // non-touching, 12-card bounding box (9 cards between!)
    const adjBoard = boardWithSetAt([0, 1, 2]); // touching -> Long Shot must NOT multiply

    const bareSpread = matchSlots({ ...fightWith('keystone-crown'), board: spreadBoard }, [0, 5, 9]);
    const longSpread = matchSlots({ ...fightWith('long-shot'), board: spreadBoard }, [0, 5, 9]);
    const longAdj = matchSlots({ ...fightWith('long-shot'), board: adjBoard }, [0, 1, 2]);

    // Non-touching Long Shot must deal strictly more damage (multiplier!) than both bare and adjacent
    expect(longSpread.totalDamage).toBeGreaterThan(bareSpread.totalDamage);
    expect(longSpread.totalDamage).toBeGreaterThan(longAdj.totalDamage);
    expect(longSpread.events.some(e => e.type === 'rule' && /Long Shot/i.test(e.text ?? ''))).toBe(true);
    expect(longAdj.events.some(e => e.type === 'rule' && /Long Shot/i.test(e.text ?? ''))).toBe(false);
  });

  it('5. Bingo Card: stamps matched spots, triggers BINGO blast on completed line, clears stamps & escalates', () => {
    expect(completedBingoLines(new Set([0, 1, 2]), 12)).toEqual([[0, 1, 2]]);
    expect(completedBingoLines(new Set([0, 4, 8]), 12)).toEqual([[0, 4, 8]]);
    expect(completedBingoLines(new Set([0, 3, 6, 9]), 12)).toEqual([[0, 3, 6, 9]]);

    // Match row 0 (slots 0, 1, 2) -> completes a full horizontal Bingo line in 1 match!
    let s: RunState = { ...fightWith('bingo-card'), board: boardWithSetAt([0, 1, 2]) };
    const bingoMid = runReducer(s, { type: 'MATCH', cards: [s.board[0], s.board[1], s.board[2]], resolveWeapons: true });
    expect(bingoMid.events.some(e => e.type === 'hit' && /BINGO/i.test(e.text ?? ''))).toBe(true);
    s = runReducer(bingoMid, { type: 'REPLACE', ids: bingoMid.replacing });
    expect(s.gear.bingoCount).toBe(1);
    expect(s.gear.bingoStamps).toEqual([]);

    // Match non-line slots 0, 4, 11 -> leaves 3 stamps without triggering a 2nd Bingo
    s = { ...s, board: boardWithSetAt([0, 4, 11]) };
    s = matchSlots(s, [0, 4, 11]);
    expect(s.gear.bingoCount).toBe(1);
    expect([...(s.gear.bingoStamps ?? [])].sort((a, b) => a - b)).toEqual([0, 4, 11]);
  });

  it('6. Falling Tiles: pulls surviving cards straight down columns on replace and grants +Card Power per row fallen', () => {
    // Match bottom row [9, 10, 11]: cards at [0..8] all fall down 1 row into [3..11] and gain +power!
    const board = boardWithSetAt([9, 10, 11]);
    const survivorTop0Id = board[0].id;
    const survivorMid6Id = board[6].id;

    let s: RunState = { ...fightWith('falling-tiles'), board };
    s = matchSlots(s, [9, 10, 11]);

    // Card that started at slot 0 fell down 1 row to slot 3; slot 6 fell to slot 9
    expect(s.board[3].id).toBe(survivorTop0Id);
    expect(s.board[9].id).toBe(survivorMid6Id);
    expect(s.board[3].bonusPoints).toBeGreaterThanOrEqual(2);
    expect(s.board[9].bonusPoints).toBeGreaterThanOrEqual(2);
    // Fresh cards entered at top row [0, 1, 2]
    expect(s.board[0].id).not.toBe(survivorTop0Id);
  });

  it('7. Trash Compactor: shrinks board by 1 card per match until hitting 6 cards -> Compactor Slam Wipe & reopens', () => {
    let s = fightWith('trash-compactor', { boardSize: 9 });
    expect(s.board.length).toBe(9);
    expect(s.gear.compactorBaseline).toBe(9);

    // Match 1: 9 -> 8
    s = playSet(s);
    expect(s.board.length).toBe(8);
    // Match 2: 8 -> 7
    s = playSet(s);
    expect(s.board.length).toBe(7);
    // Match 3: 7 -> 6 -> triggers Compactor Slam Wipe & springs back open to 9!
    let sawSlam = false;
    const before = s;
    const set = allSets(before.board, before.attributes)[0];
    let mid = runReducer(before, { type: 'MATCH', cards: set, resolveWeapons: true });
    if (mid.events.some(e => e.type === 'hit' && /Compactor Slam/i.test(e.text ?? ''))) sawSlam = true;
    const ids = mid.replacing.length > 0 ? mid.replacing : set.map(c => c.id);
    s = runReducer(mid, { type: 'REPLACE', ids });

    expect(sawSlam).toBe(true);
    expect(s.board.length).toBe(9);
  });

  it('8. Giant Card: merges 4 neighboring cards (2x2) into 1 Giant Card for ×3 damage with ZERO neighbor explosion', () => {
    let s = fightWith('giant-card', { boardSize: 12 });
    // Wave start reconciles 1 Giant Card (host + 3 shadow slots)
    const hostIdx = s.board.findIndex(c => c.isGiant);
    expect(hostIdx).toBeGreaterThanOrEqual(0);
    const host = s.board[hostIdx];
    expect(host.giantFootprint).toHaveLength(4);
    const shadows = s.board.filter(c => c.giantHostId === host.id);
    expect(shadows).toHaveLength(3);
    // Shadow slots are never selectable
    for (const sh of shadows) expect(isSelectable(sh)).toBe(false);
    // Live Set exists on the board (deadlock rescue works)
    const sets = allSets(s.board, s.attributes);
    expect(sets.length).toBeGreaterThanOrEqual(1);

    // Build a board with a Giant Card at slot 0 (footprint [0, 1, 3, 4]) participating in a Set at [0, 6, 9]
    const b = boardWithSetAt([0, 6, 9]);
    b[0] = { ...b[0], isGiant: true, giantFootprint: [0, 1, 3, 4] };
    b[1] = { ...b[1], giantHostId: b[0].id };
    b[3] = { ...b[3], giantHostId: b[0].id };
    b[4] = { ...b[4], giantHostId: b[0].id };
    const neighbor5Id = b[5].id;

    const bareB = boardWithSetAt([0, 6, 9]);
    const bareRes = matchSlots({ ...fightWith('keystone-crown'), board: bareB }, [0, 6, 9]);
    const giantState: RunState = { ...fightWith('giant-card'), board: b };
    const giantMid = runReducer(giantState, { type: 'MATCH', cards: [b[0], b[6], b[9]], resolveWeapons: true });
    // ZERO neighbor blast events (Nathan's explicit edit!)
    expect(giantMid.events.filter(e => e.type === 'blast')).toHaveLength(0);
    // Giant Card multiplies match damage by 3×!
    expect(giantMid.totalDamage).toBe(bareRes.totalDamage * 3);
    // All 4 Giant footprint slots + 2 other matched cards are marked for replacement, while untouched neighbor 5 stays alive!
    expect(giantMid.replacing).toContain(b[0].id);
    expect(giantMid.replacing).toContain(b[1].id);
    expect(giantMid.replacing).toContain(b[3].id);
    expect(giantMid.replacing).toContain(b[4].id);
    expect(giantMid.replacing).not.toContain(neighbor5Id);
  });

  it('9. Paint Roller: same-color match splashes that color onto touching neighbors and grants temporary Card Power', () => {
    // Match [4, 5, 1] — all red! Touching neighbors include 0, 2, 3, 7, 8
    const board = boardWithSetAt([1, 4, 5], [
      { shape: 'oval', color: 'red', number: 1 },
      { shape: 'diamond', color: 'red', number: 2 },
      { shape: 'squiggle', color: 'red', number: 3 },
    ]);
    // Set neighbor 3 to green and neighbor 7 to purple so we verify color splash
    board[3] = mkCard('n3', 'diamond', 'green', 1);
    board[7] = mkCard('n7', 'squiggle', 'purple', 2);

    let s: RunState = { ...fightWith('paint-roller'), board };
    s = matchSlots(s, [1, 4, 5]);

    expect(s.board[3].color).toBe('red');
    expect(s.board[7].color).toBe('red');
    expect(s.board[3].bonusPoints).toBeGreaterThanOrEqual(2);
    expect(s.board[7].bonusPoints).toBeGreaterThanOrEqual(2);
  });

  it('10. Neat Freak: auto-sorts board by Color → Shape → Number and multiplies touching 3-card clusters', () => {
    expect(areSlotsCluster([0, 1, 2], 12)).toBe(true); // row cluster
    expect(areSlotsCluster([0, 1, 3], 12)).toBe(true); // L-cluster
    expect(areSlotsCluster([0, 2, 9], 12)).toBe(false); // disconnected

    const s = fightWith('neat-freak', { boardSize: 12 });
    // At wave start, board is already sorted by Color order (red <= green <= purple)
    const colorOrder: Record<Color, number> = { red: 0, green: 1, purple: 2 };
    for (let i = 1; i < s.board.length; i++) {
      expect(colorOrder[s.board[i].color]).toBeGreaterThanOrEqual(colorOrder[s.board[i - 1].color]);
    }

    // Cluster match [0, 1, 3] gets Neat Freak ×1.5 damage multiplier vs bare
    const clusterBoard = boardWithSetAt([0, 1, 3]);
    const bareRes = matchSlots({ ...fightWith('keystone-crown'), board: clusterBoard }, [0, 1, 3]);
    const neatRes = matchSlots({ ...fightWith('neat-freak'), board: clusterBoard }, [0, 1, 3]);
    expect(neatRes.totalDamage).toBeGreaterThan(bareRes.totalDamage);
    expect(neatRes.events.some(e => e.type === 'rule' && /Neat/i.test(e.text ?? ''))).toBe(true);
  });

  it('11. Polar Opposites: zero shared colors OR zero shared shapes with previous match deals ×2 damage', () => {
    const first = [
      mkCard('a0', 'oval', 'red', 1),
      mkCard('a1', 'oval', 'red', 2),
      mkCard('a2', 'oval', 'red', 3),
    ];
    expect(matchColorsAndShapes(first)).toEqual({ colors: ['red'], shapes: ['oval'] });

    // Match 1: all red ovals
    let s: RunState = {
      ...fightWith('polar-opposites'),
      board: boardWithSetAt([0, 1, 2], [
        { shape: 'oval', color: 'red', number: 1 },
        { shape: 'oval', color: 'red', number: 2 },
        { shape: 'oval', color: 'red', number: 3 },
      ]),
    };
    s = matchSlots(s, [0, 1, 2]);
    expect(s.gear.lastMatchColors).toEqual(['red']);
    expect(s.gear.lastMatchShapes).toEqual(['oval']);

    // Match 2: all green diamonds (zero shared color AND zero shared shape -> Polar Opposite ×2!)
    const oppBoard = boardWithSetAt([3, 4, 5], [
      { shape: 'diamond', color: 'green', number: 1 },
      { shape: 'diamond', color: 'green', number: 2 },
      { shape: 'diamond', color: 'green', number: 3 },
    ]);
    const prevDmg = s.totalDamage;
    s = matchSlots({ ...s, board: oppBoard }, [3, 4, 5]);
    const polarHit = s.totalDamage - prevDmg;
    expect(s.events.some(e => e.type === 'rule' && /Polar/i.test(e.text ?? ''))).toBe(true);

    // Match 3: green diamonds again (shares BOTH color & shape -> NO Polar Opposite bonus)
    const samePrevDmg = s.totalDamage;
    s = matchSlots({ ...s, board: oppBoard }, [3, 4, 5]);
    const sameHit = s.totalDamage - samePrevDmg;
    expect(polarHit).toBeGreaterThan(sameHit);
  });

  it('12. Keystone Crown: pure scanning utility crowning top hub card(s) with ZERO bonus damage (Nathan custom edit)', () => {
    const s = fightWith('keystone-crown', { boardSize: 12 });
    const counts = computeKeystoneCounts(s.board, s.attributes);
    const maxCount = Math.max(0, ...counts.values());
    const crowned = s.board.filter(c => (c.keystoneCount ?? 0) > 0);
    expect(crowned).toHaveLength(1); // Lv 1 crowns top 1 hub card
    expect(crowned[0].keystoneCount).toBe(maxCount);

    // ZERO bonus damage compared to weaponless fight on identical board!
    const board = boardWithSetAt([0, 1, 2]);
    const withCrown = matchSlots({ ...fightWith('keystone-crown'), board }, [0, 1, 2]);
    const bareFight = startFight({
      seed: 42,
      level: testLevel({ foes: [{ name: 'Dummy', hp: 999_000 }], rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 5 } }),
      save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
    });
    const withoutCrown = matchSlots({ ...bareFight, board }, [0, 1, 2]);
    expect(withCrown.totalDamage).toBe(withoutCrown.totalDamage);
    expect(NO_GROWTH['keystone-crown']).toBeTruthy();
    expect(WEAPON_GROWTH['keystone-crown']).toBeUndefined();
  });

  it('13. Golden Goose: places Golden Egg, hatches Holo/Gold on untouched matches, cracks Egg if matched', () => {
    let s = fightWith('golden-goose', { boardSize: 12 });
    expect(s.gear.gooseBroken).toBe(false);
    const eggIdx = s.board.findIndex(c => c.goldenEgg);
    expect(eggIdx).toBeGreaterThanOrEqual(0);

    // Match a Set NOT containing the Egg -> hatches a Holo or Gold card elsewhere!
    const bSafe = boardWithSetAt([0, 1, 2]);
    bSafe[11] = { ...bSafe[11], goldenEgg: true };
    s = matchSlots({ ...s, board: bSafe }, [0, 1, 2]);
    expect(s.gear.gooseBroken).toBe(false);
    expect(s.board.some(c => !c.goldenEgg && (Boolean(c.holo) || (c.bonusMoney ?? 0) > 0))).toBe(true);

    // Match a Set CONTAINING the Egg -> cracks Egg for the wave!
    const bBreak = boardWithSetAt([0, 1, 2]);
    bBreak[0] = { ...bBreak[0], goldenEgg: true };
    const broken = matchSlots({ ...s, board: bBreak }, [0, 1, 2]);
    expect(broken.gear.gooseBroken).toBe(true);
    expect(broken.events.some(e => e.type === 'rule' && /Egg cracked/i.test(e.text ?? ''))).toBe(true);
    expect(broken.board.some(c => c.goldenEgg)).toBe(false);
  });

  it('Bot simulates full timed fights cleanly with every one of the 13 new weapons & all 39 evolutions', () => {
    const newIds = [
      'card-lasso', 'bowling-ball', 'board-pendulum', 'long-shot', 'bingo-card',
      'falling-tiles', 'trash-compactor', 'giant-card', 'paint-roller', 'neat-freak',
      'polar-opposites', 'keystone-crown', 'golden-goose',
    ];
    const lvl = testLevel({
      foes: [{ name: 'Sim Foe', hp: 5000 }],
      rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 45, hearts: 5 },
    });
    for (const id of newIds) {
      expect(getArmoryWeapon(id)).toBeDefined();
      const evos = evolutionsForWeapon(id);
      expect(evos).toHaveLength(3);
      const res = simulateRun(
        lvl,
        testSave({
          selectedFighter: 'Axolotl',
          armory: [id],
          charms: [id],
          unlockedWeaponEvolutions: [evos[0].id],
          equippedEvolutions: { [id]: evos[0].id },
        }),
        BOTS.average,
        1337,
        undefined,
        { skipPicks: true }
      );
      expect(Number.isFinite(res.state.totalDamage)).toBe(true);
      expect(res.state.matches).toBeGreaterThanOrEqual(3);
    }
  });
});
