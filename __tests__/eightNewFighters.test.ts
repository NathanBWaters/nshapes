/**
 * End-to-End Regression Suite for the 9 Single-Root +/- Trade-Off Playable Fighters & 15-Fighter Integrity.
 */
import type { Card, CharacterName, Color, Shape } from '@/types';
import type { FeatureFlag, RunState } from '@/adventure/types';
import { FIGHTERS, STARTING_FIGHTERS } from '@/adventure/data/fighters';
import { LEVELS } from '@/adventure/data/levels';
import { MAP_KEYS, RESCUABLE_FIGHTERS } from '@/adventure/data/mapKeys';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import { auditSynergyGraph } from '@/adventure/data/synergyAudit';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergyIds';
import { isCardWhiteHotEmber } from '@/adventure/engine/passives';
import { baseCardReward, runReducer } from '@/adventure/engine/run';
import { allSets, countDifferentAttributes, hasAnySet, isSelectable } from '@/adventure/engine/sets';
import { COOP_FIGHTER_NAMES, isCoopFighterName, normalizeCoopFighterName, parseClientMessage } from '@/coop/protocol';
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import { validateCharacterSockets } from '@/rig/mannequin';
import { CHARACTER_NAME_TO_RIG_ID, RIG_CHARACTER_IDS, RIG_ID_TO_CHARACTER_NAME } from '@/rig/types';
import { migrateCharacterName, migrateClaimedMapKeys, migrateFighterList, normalizeFighterName } from '@/utils/fighterMigration';
import { eventsOf, plainRewards, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

const NEW_EIGHT_FIGHTERS: readonly CharacterName[] = [
  'Cairn Turtle', 'Ember Tiger', 'Plump Pig', 'Bandit Raccoon',
  'Crafty Platypus', 'Chill Capybara', 'Sleepy Sloth', 'March Hare',
];
const SINGLE_ROOT_FIGHTERS: readonly CharacterName[] = [...NEW_EIGHT_FIGHTERS, 'Monkey'];

const mkCard = (id: string, shape: Shape, color: Color, number: Card['number'], extra: Partial<Card> = {}): Card =>
  ({ id, shape, color, number, shading: 'solid', background: 'white', selected: false, ...extra });

const makeStructuredBoard = (overrides?: Partial<Record<number, Partial<Card>>>): Card[] => {
  const base: Card[] = [
    mkCard('c0', 'oval', 'red', 1), mkCard('c1', 'diamond', 'red', 1), mkCard('c2', 'squiggle', 'red', 1),
    mkCard('c3', 'oval', 'red', 2), mkCard('c4', 'diamond', 'green', 2), mkCard('c5', 'squiggle', 'purple', 2),
    mkCard('c6', 'oval', 'green', 1), mkCard('c7', 'diamond', 'purple', 2), mkCard('c8', 'squiggle', 'red', 3),
    mkCard('c9', 'squiggle', 'red', 3), mkCard('c10', 'squiggle', 'green', 3), mkCard('c11', 'squiggle', 'purple', 3),
  ];
  return overrides ? base.map((c, i) => (overrides[i] ? { ...c, ...overrides[i] } : c)) : base;
};

const lastSetEntry = (s: RunState) => [...s.log].reverse().find(e => e.kind === 'set');
const hasFlat = (s: RunState, label: string, amount: number) =>
  Boolean(lastSetEntry(s)?.set?.flatItems?.some(f => f.label === label && f.amount === amount));
const hasMult = (s: RunState, label: string, amount: number) =>
  Boolean(lastSetEntry(s)?.set?.multItems?.some(m => m.label === label && Math.abs(m.amount - amount) < 0.001));
const clearEvents = (s: RunState): RunState => {
  const maxId = s.events.reduce((mx, e) => Math.max(mx, e.id), 0);
  return maxId > 0 ? runReducer(s, { type: 'CLEAR_EVENTS', upTo: maxId }) : s;
};
const matchAndReplace = (s: RunState, cards: Card[], opts?: { hinted?: boolean; resolveWeapons?: boolean }): RunState => {
  const next = runReducer(s, {
    type: 'MATCH', cards, rewards: plainRewards(cards),
    ...(opts?.hinted ? { hinted: true } : {}), ...(opts?.resolveWeapons ? { resolveWeapons: true } : {}),
  });
  const ids = next.replacing.length > 0 ? next.replacing : cards.map(c => c.id);
  return runReducer(next, { type: 'REPLACE', ids });
};
const startF = (fighter: CharacterName, opts?: { features?: FeatureFlag[]; timed?: boolean; waves?: number }) => startFight({
  save: { selectedFighter: fighter },
  level: testLevel({
    ...(opts?.waves === 2 ? { foes: [{ name: 'Wave 1', hp: 5 }, { name: 'Wave 2', hp: 999_000 }] } : opts?.waves === 1 ? { foes: [{ name: 'Dummy', hp: 999_000 }] } : {}),
    rules: opts?.timed === false ? { moves: 15, hearts: 5 } : { attributes: ['shape', 'color', 'number'], timer: 90, hearts: 5 },
  }),
  features: opts?.features ?? ['hearts', 'gear'],
});

describe('1. Cairn Turtle (living_monument)', () => {
  const T = PASSIVE_TUNING.living_monument;
  const startTurtle = (waves: 1 | 2 = 1) => startF('Cairn Turtle', { waves });

  it('starts with Turtle Spot (+10) on center slot, pays and grows +10 per match on it, and resets miss counter on hit', () => {
    const startDmg = T['cairn.startDamage'];
    const stepDmg = T['cairn.stepDamage'];
    const offMult = T['cairn.unanchoredMult'];
    let s: RunState = { ...startTurtle(), board: makeStructuredBoard() };
    const slot = s.passive.turtleSlot!;
    expect(slot).toBe(4);
    expect(s.passive.turtleSpotDamage).toBe(startDmg);
    expect(s.passive.turtleSpotMisses).toBe(0);

    // Match 1 on the Turtle Spot (slots 3, 4, 5): pays +10, grows to +20, no Off-Spot penalty
    s = matchAndReplace(clearEvents(s), [s.board[3], s.board[4], s.board[5]]);
    expect(hasFlat(s, 'Turtle Spot', startDmg)).toBe(true);
    expect(hasMult(s, 'Off-Spot', offMult)).toBe(false);
    expect(s.passive.turtleSpotDamage).toBe(startDmg + stepDmg);
    expect(s.passive.turtleSpotMisses).toBe(0);
    expect(eventsOf(s, 'cairn_chisel')).toHaveLength(1);

    // Off-spot match (slots 0, 1, 2): applies -20% (×0.80) and increments misses to 1
    s = matchAndReplace(clearEvents(s), [s.board[0], s.board[1], s.board[2]]);
    expect(hasMult(s, 'Off-Spot', offMult)).toBe(true);
    expect(s.passive.turtleSpotDamage).toBe(startDmg + stepDmg);
    expect(s.passive.turtleSpotMisses).toBe(1);

    // Match 2 on the Turtle Spot (slots 3, 4, 5): pays +20, grows to +30, resets misses to 0
    s = { ...s, board: makeStructuredBoard() };
    s = matchAndReplace(clearEvents(s), [s.board[3], s.board[4], s.board[5]]);
    expect(hasFlat(s, 'Turtle Spot', startDmg + stepDmg)).toBe(true);
    expect(s.passive.turtleSpotDamage).toBe(startDmg + stepDmg * 2);
    expect(s.passive.turtleSpotMisses).toBe(0);
  });

  it('shatters after 3 consecutive off-spot matches for 2× accumulated damage, vanishes permanently across waves, and ends the off-spot penalty', () => {
    const startDmg = T['cairn.startDamage'];
    const stepDmg = T['cairn.stepDamage'];
    const offMult = T['cairn.unanchoredMult'];
    const shatterMult = T['cairn.shatterMult'];
    let s: RunState = { ...startTurtle(1), board: makeStructuredBoard() };
    // Grow twice: start → +step → +2*step
    s = matchAndReplace(clearEvents(s), [s.board[3], s.board[4], s.board[5]]);
    s = { ...s, board: makeStructuredBoard() };
    s = matchAndReplace(clearEvents(s), [s.board[3], s.board[4], s.board[5]]);
    const grownDmg = startDmg + stepDmg * 2;
    expect(s.passive.turtleSpotDamage).toBe(grownDmg);

    // 2 consecutive off-spot matches: spot stays alive at 2 misses
    s = { ...s, board: makeStructuredBoard() };
    s = matchAndReplace(clearEvents(s), [s.board[0], s.board[1], s.board[2]]);
    expect(s.passive.turtleSpotMisses).toBe(1);
    expect(s.passive.turtleSlot).toBe(4);
    s = matchAndReplace(clearEvents(s), [s.board[6], s.board[7], s.board[8]]);
    expect(s.passive.turtleSpotMisses).toBe(2);
    expect(s.passive.turtleSlot).toBe(4);

    // 3rd consecutive off-spot match: shatters for exact 2× accumulated damage (×dimMult) and disappears permanently!
    const dimMult = 5; // 3 active traits (shape, color, number) => ×5
    const beforeHp = s.foeHp;
    s = matchAndReplace(clearEvents(s), [s.board[9], s.board[10], s.board[11]]);
    expect(hasMult(s, 'Off-Spot', offMult)).toBe(true);
    expect(s.passive.turtleSlot).toBeNull();
    expect(s.passive.turtleSpotDamage).toBe(0);
    expect(s.passive.turtleSpotMisses).toBe(0);
    expect(s.passive.cairnShatteredCount).toBe(1);
    const shatterEvents = eventsOf(s, 'cairn_shatter');
    expect(shatterEvents).toHaveLength(1);
    const expectedShatter = Math.round(grownDmg * shatterMult * dimMult);
    expect(shatterEvents[0].amount).toBe(expectedShatter);
    // Total turn damage = off-spot Set hit + shatter burst
    expect(beforeHp - s.foeHp).toBe(Math.round(6 * offMult * dimMult) + expectedShatter);

    // Subsequent match after shatter NO LONGER suffers Off-Spot penalty and does NOT respawn the Turtle Spot
    s = { ...s, board: makeStructuredBoard() };
    s = matchAndReplace(clearEvents(s), [s.board[3], s.board[4], s.board[5]]);
    expect(hasMult(s, 'Off-Spot', offMult)).toBe(false);
    expect(s.passive.turtleSlot).toBeNull();

    // Even across a wave transition (NEXT_WAVE), a shattered Turtle Spot stays permanently gone
    const twoWave: RunState = {
      ...startTurtle(2),
      passive: { ...s.passive },
      board: makeStructuredBoard(),
    };
    const killedWave1 = runReducer(clearEvents(twoWave), {
      type: 'MATCH',
      cards: [twoWave.board[0], twoWave.board[1], twoWave.board[2]],
      rewards: plainRewards([twoWave.board[0], twoWave.board[1], twoWave.board[2]]),
    });
    expect(killedWave1.status).toBe('intermission');
    const wave2 = runReducer(killedWave1, { type: 'NEXT_WAVE' });
    expect(wave2.status).toBe('playing');
    expect(wave2.passive.turtleSlot).toBeNull();
    expect(wave2.passive.cairnShatteredCount).toBe(1);
  });

  it('still shatters cleanly and removes the spot permanently even if accumulated damage is 0', () => {
    let s: RunState = {
      ...startTurtle(1),
      board: makeStructuredBoard(),
    };
    s = { ...s, passive: { ...s.passive, turtleSpotDamage: 0, turtleSpotMisses: 2 } };
    s = matchAndReplace(clearEvents(s), [s.board[0], s.board[1], s.board[2]]);
    expect(s.passive.turtleSlot).toBeNull();
    expect(s.passive.turtleSpotDamage).toBe(0);
    expect(s.passive.cairnShatteredCount).toBe(1);
    expect(eventsOf(s, 'cairn_shatter')).toHaveLength(1);
    expect(eventsOf(s, 'cairn_shatter')[0].amount).toBe(0);
    // And Off-Spot penalty ends cleanly once shattered
    s = matchAndReplace(clearEvents(s), [s.board[3], s.board[4], s.board[5]]);
    expect(hasMult(s, 'Off-Spot', T['cairn.unanchoredMult'])).toBe(false);
  });
});

describe('2. Ember Tiger (crucible_blaze)', () => {
  const T = PASSIVE_TUNING.crucible_blaze;
  const startDrake = (timed = true) => startF('Ember Tiger', { timed });

  it('lights 1 guaranteed-matchable 8s Ember per match, scales +15/+30/+45 anytime within 8s, and resets on Cold-Bite ×0.80', () => {
    expect([T['ember.durationMs'], T['ember.startDamage'], T['ember.stepDamage'], T['ember.coldBiteMult']]).toEqual([8000, 15, 15, 0.8]);

    // Match 1 lights 1 random Ember guaranteed to belong to a valid Set (and preserves card.onFire === false even with fire relics)
    let s = withWeapons({ ...startDrake(true), board: makeStructuredBoard() }, relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 2 }] }], undefined, 'fire-relic'));
    s = matchAndReplace(clearEvents(s), [s.board[0], s.board[1], s.board[2]]);
    expect(s.board.every(c => !c.onFire)).toBe(true);
    const lit = s.board.filter(c => c.emberUntil !== undefined);
    expect(lit).toHaveLength(1);
    expect(lit[0].emberUntil).toBe(s.elapsedMs + T['ember.durationMs']);
    expect(allSets(s.board, s.attributes).some(trio => trio.some(c => c.id === lit[0].id))).toBe(true);

    // Early catch (only 1s elapsed — no waiting for final 2s!): full +15 bonus, streak 1
    let run = tick(clearEvents({ ...startDrake(true), board: makeStructuredBoard({ 0: { emberUntil: 8000 } }) }), 1000);
    run = matchAndReplace(run, [run.board[0], run.board[1], run.board[2]]);
    expect(run.board.every(c => !c.onFire)).toBe(true);
    expect(hasFlat(run, 'Ember Burn', 15)).toBe(true);
    expect(run.passive.emberStreak).toBe(1);
    expect(eventsOf(run, 'ember_devour').some(e => e.text === 'EMBER +15!')).toBe(true);

    // 2nd consecutive Ember catch (even late at 6.5s elapsed): scales up to +30, streak 2
    const ember2 = run.board.find(c => c.emberUntil !== undefined)!;
    expect(ember2).toBeDefined();
    const set2 = allSets(run.board, run.attributes).find(trio => trio.some(c => c.id === ember2.id))!;
    expect(set2).toBeDefined();
    run = tick(clearEvents(run), 6500);
    run = matchAndReplace(run, set2);
    expect(hasFlat(run, 'Ember Burn', 30)).toBe(true);
    expect(run.passive.emberStreak).toBe(2);

    // 3rd consecutive Ember catch immediately (0.5s elapsed): scales up to +45, streak 3
    const ember3 = run.board.find(c => c.emberUntil !== undefined)!;
    const set3 = allSets(run.board, run.attributes).find(trio => trio.some(c => c.id === ember3.id))!;
    expect(set3).toBeDefined();
    run = tick(clearEvents(run), 500);
    run = matchAndReplace(run, set3);
    expect(hasFlat(run, 'Ember Burn', 45)).toBe(true);
    expect(run.passive.emberStreak).toBe(3);

    // Skipping a live Ember triggers Cold-Bite ×0.80 (-20%) and resets streak back to 0
    let cold = clearEvents({ ...run, board: makeStructuredBoard({ 11: { emberUntil: run.elapsedMs + 8000 } }) });
    cold = matchAndReplace(cold, [cold.board[0], cold.board[1], cold.board[2]]);
    expect(cold.board.every(c => !c.onFire)).toBe(true);
    expect(hasMult(cold, 'Cold-Bite', 0.8)).toBe(true);
    expect(cold.passive.emberStreak).toBe(0);
  });

  it('caps expired Embers at 2 Ash Duds without deadlocking and resets emberStreak when an Ember burns out', () => {
    const base = { ...startDrake(true), board: makeStructuredBoard({ 0: { emberUntil: 500 }, 1: { emberUntil: 500 }, 2: { emberUntil: 500 } }) };
    const withStreak = { ...base, passive: { ...base.passive, emberStreak: 4 } };
    const s = tick(clearEvents(withStreak), 750);
    expect(s.passive.emberStreak).toBe(0);
    expect(s.board.filter(c => c.isDud && c.ashSetsLeft !== undefined)).toHaveLength(2);
    expect(s.board.every(c => !c.onFire)).toBe(true);
    expect(s.board[2].emberUntil).toBeUndefined();
    expect(s.board[2].isDud).toBeFalsy();
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
  });

  it('runs real-time 8s Ember timers and expires into Ash Duds on untimed tutorial & practice levels too', () => {
    const durMs = T['ember.durationMs'];
    let s = clearEvents({ ...startDrake(false), board: makeStructuredBoard() });
    expect(s.timeLeft).toBeNull();
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    const idx = s.board.findIndex(c => c.emberUntil !== undefined);
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(s.board[idx].emberSetsLeft).toBeUndefined();
    expect(s.board[idx].emberUntil).toBe(s.elapsedMs + durMs);
    expect(allSets(s.board, s.attributes).some(trio => trio.some(c => c.id === s.board[idx].id))).toBe(true);
    s = tick(s, durMs - 1500);
    expect(isCardWhiteHotEmber(s.board[idx], s)).toBe(true);
    s = tick(s, 1750);
    expect(s.board[idx].emberUntil).toBeUndefined();
    expect(s.board[idx].isDud).toBe(true);
    expect(s.board[idx].ashUntil).toBeDefined();
    expect(eventsOf(s, 'ember_ash').length).toBeGreaterThanOrEqual(1);
    s = tick(s, 6200);
    expect(s.board[idx].isDud).toBeFalsy();
    expect(s.board[idx].ashUntil).toBeUndefined();

    // All-Sticky 3-card match cracks cards in place without swapping them out and still lights 1 guaranteed-matchable Ember
    let sticky = clearEvents({
      ...startDrake(false),
      board: makeStructuredBoard({ 0: { health: 2 }, 1: { health: 2 }, 2: { health: 2 } }),
    });
    sticky = matchAndReplace(sticky, [sticky.board[0], sticky.board[1], sticky.board[2]]);
    expect(sticky.replacing).toHaveLength(0);
    expect([sticky.board[0].id, sticky.board[1].id, sticky.board[2].id]).toEqual(['c0', 'c1', 'c2']);
    const stickyLit = sticky.board.filter(c => c.emberUntil !== undefined);
    expect(stickyLit).toHaveLength(1);
    expect(allSets(sticky.board, sticky.attributes).some(trio => trio.some(c => c.id === stickyLit[0].id))).toBe(true);
  });
});

describe('3. Plump Pig (chromatic_ladder)', () => {
  const T = PASSIVE_TUNING.chromatic_ladder;
  const startFrog = () => startF('Plump Pig');

  it('climbs ascending diffCount (1→2→3), penalizes back-to-back repeat with ×0.75 & reset, and guards against soft-locks with Free Note', () => {
    let s = clearEvents({ ...startFrog(), board: makeStructuredBoard() });
    const diff1 = [s.board[0], s.board[1], s.board[2]];
    expect(countDifferentAttributes(diff1, s.attributes)).toBe(1);
    s = matchAndReplace(s, diff1);
    expect(s.passive).toMatchObject({ prismPrevDiff: 1, prismRung: 1 });

    s = clearEvents({ ...s, board: makeStructuredBoard() });
    const diff2 = [s.board[3], s.board[4], s.board[5]];
    expect(countDifferentAttributes(diff2, s.attributes)).toBe(2);
    s = matchAndReplace(s, diff2);
    expect(s.passive).toMatchObject({ prismPrevDiff: 2, prismRung: 2 });
    expect(hasFlat(s, 'Chromatic Rung 2', T['ladder.rung2Flat'])).toBe(true);
    expect(hasMult(s, 'Chromatic Ladder', T['ladder.rung2Mult'])).toBe(true);

    s = clearEvents({ ...s, board: makeStructuredBoard() });
    const diff3 = [s.board[6], s.board[7], s.board[8]];
    expect(countDifferentAttributes(diff3, s.attributes)).toBe(3);
    const prismBefore = s.synergy.prism;
    s = matchAndReplace(s, diff3);
    expect(s.passive).toMatchObject({ prismPrevDiff: 3, prismRung: 3 });
    expect(s.synergy.prism).toBeGreaterThanOrEqual(prismBefore + 2);
    expect(hasFlat(s, 'Prism Apex (Rung 3)', T['ladder.rung3Flat'])).toBe(true);
    expect(hasMult(s, 'Chromatic Ladder', T['ladder.rung3Mult'])).toBe(true);

    s = clearEvents({ ...s, board: makeStructuredBoard(), passive: { ...s.passive, prismFreeNote: false } });
    s = matchAndReplace(s, [s.board[6], s.board[7], s.board[8]]);
    expect(s.passive.prismRung).toBe(1);
    expect(eventsOf(s, 'ladder_repeat')).toHaveLength(1);
    expect(hasMult(s, 'Repeat Note', T['ladder.repeatMult'])).toBe(true);

    const onlyDiff1Board: Card[] = [
      mkCard('f0', 'oval', 'red', 1), mkCard('f1', 'diamond', 'red', 1), mkCard('f2', 'squiggle', 'red', 1),
      mkCard('f3', 'oval', 'green', 2), mkCard('f4', 'diamond', 'green', 2),
    ];
    const setsOnFree = allSets(onlyDiff1Board, ['shape', 'color', 'number']);
    expect(setsOnFree).toHaveLength(1);
    expect(countDifferentAttributes(setsOnFree[0], ['shape', 'color', 'number'])).toBe(1);
    const baseFree = startFrog();
    let freeState = clearEvents({ ...baseFree, board: onlyDiff1Board, passive: { ...baseFree.passive, prismPrevDiff: 1, prismRung: 1, prismFreeNote: true } });
    freeState = matchAndReplace(freeState, [freeState.board[0], freeState.board[1], freeState.board[2]]);
    expect(eventsOf(freeState, 'ladder_repeat')).toHaveLength(0);
    expect(Boolean(lastSetEntry(freeState)!.set?.multItems?.some(m => m.label === 'Repeat Note'))).toBe(false);
  });
});

describe('4. Bandit Raccoon (counterfeit_stamp)', () => {
  const T = PASSIVE_TUNING.counterfeit_stamp;

  it('starts with Stamp ready, forges 1-trait Contraband preserving streaks, recharges Stamp every 2 Honest Sets, taxes Honest Sets, and busts 2+-trait misses for −2♥', () => {
    const [contraFlat, contraMult, honestMult, stampEvery]: number[] = [
      T['contraband.flat'], T['contraband.mult'], T['contraband.honestMult'], T['contraband.stampEvery'],
    ];
    let s = clearEvents({ ...startF('Bandit Raccoon'), board: makeStructuredBoard() });
    expect(s.passive.stampReady).toBe(true);
    expect(stampEvery).toBe(2);

    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(hasMult(s, 'Honest Tax', honestMult)).toBe(true);
    expect([s.combo, s.cleanStreak]).toEqual([1, 1]);

    s = clearEvents({ ...s, board: makeStructuredBoard({ 0: { shape: 'oval', color: 'red', number: 1 }, 1: { shape: 'diamond', color: 'red', number: 1 }, 2: { shape: 'diamond', color: 'red', number: 1 } }), passive: { ...s.passive, stampReady: true } });
    const hpBefore = s.foeHp;
    s = runReducer(runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[1], s.board[2]] }), { type: 'REPLACE', ids: ['c0', 'c1', 'c2'] });
    expect(s.passive.stampReady).toBe(false);
    expect([s.combo, s.cleanStreak, s.mistakes]).toEqual([2, 2, 0]);
    expect(eventsOf(s, 'contraband')).toHaveLength(1);
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(Math.floor((6 + contraFlat) * contraMult));
    expect(lastSetEntry(s)!.kind).toBe('set');
    expect(hasFlat(s, 'Contraband Match', contraFlat)).toBe(true);
    expect(hasMult(s, 'Counterfeit Stamp', contraMult)).toBe(true);

    for (let i = 0; i < stampEvery; i++) {
      s = clearEvents({ ...s, board: makeStructuredBoard() });
      s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    }
    expect(s.passive.stampReady).toBe(true);
    expect(eventsOf(s, 'stamp_ready')).toHaveLength(1);

    s = clearEvents({ ...s, board: makeStructuredBoard({ 0: { shape: 'oval', color: 'green', number: 2 }, 1: { shape: 'oval', color: 'green', number: 2 }, 2: { shape: 'oval', color: 'purple', number: 2 } }) });
    s = runReducer(runReducer(s, { type: 'MATCH', cards: [s.board[0], s.board[1], s.board[2]], contraband: true }), { type: 'REPLACE', ids: ['c0', 'c1', 'c2'] });
    expect(s.passive.stampReady).toBe(false);
    expect([s.combo, s.cleanStreak]).toEqual([2 + stampEvery + 1, 2 + stampEvery + 1]);
    expect(eventsOf(s, 'contraband')).toHaveLength(1);

    s = clearEvents({ ...s, board: makeStructuredBoard({ 0: { shape: 'oval', color: 'red', number: 1 }, 1: { shape: 'oval', color: 'red', number: 1 }, 2: { shape: 'diamond', color: 'green', number: 1 } }), hearts: 5 });
    s = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[1], s.board[2]] });
    expect([s.hearts, s.combo, s.cleanStreak]).toEqual([3, 0, 0]);
    expect(eventsOf(s, 'felony_bust')).toHaveLength(1);
  });
});

describe('5. Crafty Platypus (three_shell_finale — Shell Game)', () => {
  const T = PASSIVE_TUNING.three_shell_finale;
  const startPlatypus = () => startF('Crafty Platypus', { features: ['hearts', 'gear', 'coins'] });

  it('previews 1 new card for 2.5s after every manual match before flipping face-down, chains ×1.30 → ×1.60 → ×1.90 → ×2.20, and is card-order commutative (zero 3rd-tap focal bonus)', () => {
    expect([T['mimic.shellFlashMs'], T['mimic.blindChainStep'], T['mimic.refillShellCount'], T['mimic.shellMax']]).toEqual([2500, 0.3, 1, 9]);
    const orderBase = clearEvents({ ...startPlatypus(), board: makeStructuredBoard({ 0: { bonusPoints: 5, holo: true, bonusMoney: 3 } }) });
    const firstOrder = matchAndReplace(orderBase, [orderBase.board[0], orderBase.board[1], orderBase.board[2]]);
    const thirdOrder = matchAndReplace(orderBase, [orderBase.board[1], orderBase.board[2], orderBase.board[0]]);
    expect(orderBase.foeHp - firstOrder.foeHp).toBe(orderBase.foeHp - thirdOrder.foeHp);
    expect(firstOrder.coins - orderBase.coins).toBe(thirdOrder.coins - orderBase.coins);
    expect(Boolean(lastSetEntry(firstOrder)!.set?.multItems?.some(m => m.label === 'Plain Tell'))).toBe(false);
    expect(Boolean(lastSetEntry(thirdOrder)!.set?.flatItems?.some(f => f.label === '3rd-Tap Finale'))).toBe(false);

    const flashing = firstOrder.board.filter(c => c.veiledFlashUntilMs !== undefined && !c.veiled);
    expect(flashing).toHaveLength(1);
    expect(flashing[0].veiledFlashUntilMs).toBe(firstOrder.elapsedMs + 2500);
    const beforeFlip = tick(firstOrder, 2250);
    expect(beforeFlip.board.find(c => c.id === flashing[0].id)?.veiled).toBeFalsy();
    expect(tick(beforeFlip, 250).board.find(c => c.id === flashing[0].id)?.veiled).toBe(true);

    let s = clearEvents({ ...startPlatypus(), board: makeStructuredBoard() });
    for (const [idx, mult] of [1.3, 1.6, 1.9, 2.2].entries()) {
      s = clearEvents({ ...s, board: makeStructuredBoard({ 0: { veiled: true } }) });
      s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
      expect(s.passive.platypusBlindChain).toBe(idx + 1);
      expect(hasMult(s, 'Shell Game', mult)).toBe(true);
      expect(eventsOf(s, 'shell_match')).toHaveLength(1);
    }
    s = clearEvents({ ...s, board: makeStructuredBoard({ 11: { veiled: true } }) });
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.passive.platypusBlindChain).toBe(0);
  });

  it('supports PEEK_SHELL, Shell Snap −3s + chain reset on mistake, veiled pile-up sweeps, and strict Echo isolation', () => {
    const veiledBoard = makeStructuredBoard({ 2: { veiled: true } });
    expect(isSelectable(veiledBoard[2])).toBe(true);
    expect(allSets(veiledBoard, ['shape', 'color', 'number']).some(set => set.some(c => c.id === 'c2'))).toBe(true);

    let s = clearEvents({ ...startPlatypus(), board: veiledBoard });
    const peeked = runReducer(s, { type: 'PEEK_SHELL', cardId: 'c2' });
    expect([peeked.board[2].veiled, peeked.hearts, peeked.timeLeft]).toEqual([false, s.hearts, s.timeLeft]);
    expect(eventsOf(peeked, 'shell_peek')).toHaveLength(1);

    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.passive.platypusBlindChain).toBe(1);
    s = clearEvents({ ...s, board: makeStructuredBoard({ 2: { veiled: true } }) });
    const snapped = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[3], s.board[2]] });
    expect([snapped.board[2].veiled, snapped.timeLeft, snapped.passive.platypusBlindChain]).toEqual([false, s.timeLeft! - 3, 0]);
    expect(eventsOf(snapped, 'shell_snap')).toHaveLength(1);

    const veilMask = (from: number, to: number) => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [from + i, { veiled: true }]));
    let piled = tick(clearEvents({ ...startPlatypus(), board: makeStructuredBoard(veilMask(0, 9)) }), 500);
    expect(piled.board.filter(c => c.veiled)).toHaveLength(9);
    expect(hasAnySet(piled.board, piled.attributes)).toBe(true);
    piled = matchAndReplace(piled, [piled.board[0], piled.board[1], piled.board[2]]);
    expect(piled.passive.platypusBlindChain).toBe(1);

    let echoRun = withWeapons(clearEvents({ ...startPlatypus(), board: makeStructuredBoard(veilMask(3, 12)) }), relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'autoSet' }] }], undefined, 'echo-test'));
    const hpBefore = echoRun.foeHp;
    echoRun = matchAndReplace(echoRun, [echoRun.board[0], echoRun.board[1], echoRun.board[2]]);
    expect([echoRun.fightMetrics.echoes, eventsOf(echoRun, 'shell_match').length, echoRun.passive.platypusBlindChain, hpBefore - echoRun.foeHp]).toEqual([1, 0, 0, 60]);
  });
});

describe('6. Chill Capybara (voltaic_storm)', () => {
  const T = PASSIVE_TUNING.voltaic_storm;
  const startJelly = (waves = 1) => startF('Chill Capybara', { waves, features: ['hearts', 'gear', 'hints'] });

  it('triggers +1D & 9s timer on All-Bolt, ignores hinted Sets for satisfaction, deals −1♥ backlash on failure, and escalates to +2D & +9s on 2nd All-Bolt', () => {
    expect([T['storm.durationMs'], T['storm.tier1Flat'], T['storm.tier1Mult'], T['storm.tier2Flat'], T['storm.tier2Mult']]).toEqual([9000, 0, 1, 0, 1]);
    let s = clearEvents({ ...startJelly(), board: makeStructuredBoard() });
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.passive.stormTier).toBe(0);
    expect(hasMult(s, 'Calm Damper', T['storm.calmMult'])).toBe(true);

    s = clearEvents({ ...s, board: makeStructuredBoard() });
    s = matchAndReplace(s, [s.board[9], s.board[10], s.board[11]]);
    expect(s.passive).toMatchObject({ stormTier: 1, stormMsLeft: 9000, stormSatisfied: false });
    expect([s.attributes.length, s.passive.stormAddedAttrs.length, hasAnySet(s.board, s.attributes), eventsOf(s, 'storm_start').length]).toEqual([4, 1, true, 1]);

    let hinted = clearEvents(s);
    const t1Set = allSets(hinted.board, hinted.attributes)[0];
    expect(t1Set).toBeDefined();
    hinted = matchAndReplace(hinted, t1Set, { hinted: true });
    expect(hinted.passive.stormSatisfied).toBe(false);
    // Hinted 4D match steps down 1 trait tier to 3D (×5 instead of ×25) while active board stays 4D
    expect(lastSetEntry(hinted)!.set).toMatchObject({ dimensionMultiplier: 5, effectiveDimensions: 4 });
    const heartsBefore = hinted.hearts!;
    hinted = tick(hinted, 9250);
    expect([hinted.hearts, eventsOf(hinted, 'storm_backlash').length, hinted.passive.stormTier]).toEqual([heartsBefore - 1, 1, 0]);
    expect(hinted.attributes).toEqual(['shape', 'color', 'number']);

    let esc = clearEvents(tick(s, 2000));
    const extraAttr = esc.passive.stormAddedAttrs[0];
    esc = { ...esc, board: makeStructuredBoard({ 9: { shape: 'squiggle', color: 'red', number: 3, [extraAttr]: 'solid' } as Partial<Card>, 10: { shape: 'squiggle', color: 'green', number: 3, [extraAttr]: 'solid' } as Partial<Card>, 11: { shape: 'squiggle', color: 'purple', number: 3, [extraAttr]: 'solid' } as Partial<Card> }) };
    esc = matchAndReplace(esc, [esc.board[9], esc.board[10], esc.board[11]]);
    expect(esc.passive).toMatchObject({ stormTier: 2, stormMsLeft: 16000 });
    expect([esc.attributes.length, esc.passive.stormAddedAttrs.length, eventsOf(esc, 'storm_escalate').length]).toEqual([5, 2, 1]);

    const t2Set = allSets(esc.board, esc.attributes)[0];
    expect(t2Set).toBeDefined();
    esc = matchAndReplace(clearEvents(esc), t2Set);
    expect(esc.passive.stormSatisfied).toBe(true);
    expect(lastSetEntry(esc)!.set).toMatchObject({ dimensionMultiplier: 150, effectiveDimensions: 5 });
    const heartsSafe = esc.hearts!;
    esc = tick(esc, 16500);
    expect([esc.hearts, esc.passive.stormTier, eventsOf(esc, 'storm_end').length]).toEqual([heartsSafe, 0, 1]);
    expect(esc.attributes).toEqual(['shape', 'color', 'number']);
  });

  it('cleanly restores d.attributes and board card traits across wave transitions (NEXT_WAVE)', () => {
    let s = clearEvents({ ...startJelly(2), board: makeStructuredBoard() });
    s = runReducer(s, { type: 'MATCH', cards: [s.board[9], s.board[10], s.board[11]], rewards: plainRewards([s.board[9], s.board[10], s.board[11]]) });
    expect([s.status, s.passive.stormTier]).toEqual(['intermission', 0]);
    expect(s.attributes).toEqual(['shape', 'color', 'number']);
    s = runReducer(s, { type: 'NEXT_WAVE' });
    expect([s.status, s.wave, s.passive.stormTier]).toEqual(['playing', 1, 0]);
    expect(s.attributes).toEqual(['shape', 'color', 'number']);
    expect(s.passive.stormAddedAttrs).toEqual([]);
    expect(s.board.every(c => c.shading === 'solid' && (c.background ?? 'white') === 'white')).toBe(true);
  });
});

describe('7. Sleepy Sloth (coiled_ambush)', () => {
  const T = PASSIVE_TUNING.coiled_ambush;
  const startViper = (waves = 1) => startF('Sleepy Sloth', { waves });

  it('ramps Coil up to 1.5×, loses 1♥ (non-lethal at 1♥) if Set 2 misses 4.5s chain, hits 1.25× on Set 2 & 2.0× on Set 3', () => {
    const chargeMs = T['viper.coilChargeMs'];
    expect([T['viper.coilMaxMult'], T['viper.chainWindowMs'], T['viper.secondStrikeMult'], T['viper.thirdStrikeMult']]).toEqual([1.5, 4500, 1.25, 2.0]);
    let s = clearEvents({ ...startViper(), board: makeStructuredBoard() });
    expect(s.passive.viperCoilMult).toBe(1);
    s = tick(s, Math.round(chargeMs / 2));
    expect(s.passive.viperCoilMult).toBeGreaterThan(1.2);
    expect(s.passive.viperCoilMult).toBeLessThan(1.35);
    s = tick(s, chargeMs);
    expect(s.passive.viperCoilMult).toBe(1.5);

    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(hasMult(s, 'Slow Stretch', 1.5)).toBe(true);
    expect(s.passive).toMatchObject({ viperCoilMult: 1, viperFlurryStep: 1, viperChainMsLeft: 4500 });
    expect(eventsOf(s, 'viper_strike').some(e => e.amount === 1)).toBe(true);

    const missed = tick(clearEvents(s), 4750);
    expect([missed.hearts, missed.passive.viperFlurryStep, eventsOf(missed, 'viper_overextend').length]).toEqual([4, 0, 1]);

    // Non-lethal at 1 heart: Winded without self-KO
    const lowHpMissed = tick(clearEvents({ ...s, hearts: 1 }), 4750);
    expect([lowHpMissed.hearts, lowHpMissed.status, lowHpMissed.passive.viperFlurryStep]).toEqual([1, 'playing', 0]);

    let chained = tick(clearEvents({ ...s, board: makeStructuredBoard() }), 1000);
    chained = matchAndReplace(chained, [chained.board[3], chained.board[4], chained.board[5]]);
    expect(hasMult(chained, 'Double Stretch', 1.25)).toBe(true);
    expect(chained.passive).toMatchObject({ viperFlurryStep: 2, viperChainMsLeft: 4500 });
    const safeAfter2 = tick(clearEvents(chained), 5000);
    expect([safeAfter2.hearts, safeAfter2.passive.viperFlurryStep]).toEqual([5, 0]);

    chained = tick(clearEvents({ ...chained, board: makeStructuredBoard() }), 1000);
    chained = matchAndReplace(chained, [chained.board[6], chained.board[7], chained.board[8]]);
    expect(hasMult(chained, 'Triple Stretch', 2)).toBe(true);
    expect(chained.passive).toMatchObject({ viperFlurryStep: 0, viperChainMsLeft: 0 });
    expect(chained.hearts).toBe(5);
    expect(eventsOf(chained, 'viper_strike').some(e => e.amount === 3)).toBe(true);
  });

  it('safely disarms the 3s chain on foe KO / wave clear with zero heart loss', () => {
    let s = clearEvents({ ...startViper(2), board: makeStructuredBoard() });
    s = runReducer(s, { type: 'MATCH', cards: [s.board[0], s.board[1], s.board[2]], rewards: plainRewards([s.board[0], s.board[1], s.board[2]]) });
    expect([s.status, s.passive.viperFlurryStep, s.passive.viperChainMsLeft]).toEqual(['intermission', 0, 0]);
    s = tick(runReducer(s, { type: 'NEXT_WAVE' }), 4000);
    expect([s.hearts, eventsOf(s, 'viper_overextend').length]).toEqual([5, 0]);
  });
});

describe('8. March Hare (four_four_pocket)', () => {
  const T = PASSIVE_TUNING.four_four_pocket;

  it('climbs Harmony 0→5 inside the 1.8s–5.2s Beat Pocket with Peak doubleNext, and resets with ×0.85 on Rush or Drag', () => {
    const [flatPer, multPer] = [T['beat.flatPerStack'], T['beat.multPerStack']];
    expect([T['beat.minMs'], T['beat.maxMs'], T['beat.offBeatMult']]).toEqual([1800, 5200, 0.85]);
    let s = clearEvents({ ...startF('March Hare'), board: makeStructuredBoard() });
    expect(s.passive.hareHarmony).toBe(0);

    s = playSet(s);
    expect(s.passive.hareHarmony).toBe(1);
    expect(hasFlat(s, 'On-Beat Harmony', flatPer)).toBe(true);
    expect(hasMult(s, '4/4 Pocket', 1 + multPer)).toBe(true);

    for (let target = 2; target <= 5; target++) {
      s = playSet(tick(clearEvents({ ...s, board: makeStructuredBoard() }), 3000));
      expect(s.passive.hareHarmony).toBe(target);
      expect(hasFlat(s, 'On-Beat Harmony', target * flatPer)).toBe(true);
      expect(hasMult(s, '4/4 Pocket', 1 + target * multPer)).toBe(true);
      if (target === 4) { expect(s.doubleNext).toBeGreaterThanOrEqual(1); expect(eventsOf(s, 'double_ready')).toHaveLength(1); }
    }
    for (const [ms, label] of [[1000, 'Rushed!'], [6000, 'Dragged!']] as const) {
      const off = playSet(tick(clearEvents({ ...s, board: makeStructuredBoard() }), ms));
      expect(off.passive.hareHarmony).toBe(0);
      expect(hasMult(off, label, 0.85)).toBe(true);
      expect(eventsOf(off, 'beat_miss').some(e => e.text === label)).toBe(true);
    }
  });
});

describe('9. Monkey (third_card_crown — Third-Card Crown)', () => {
  const T = PASSIVE_TUNING.third_card_crown;
  const startMonkey = () => startF('Monkey', { features: ['hearts', 'gear', 'coins'] });

  it('weights 1st & 2nd cards at 0.5× and 3rd card at 3× across card power, permanent slot power, Holo mult, and Gold coins, while isolating Echoes', () => {
    expect([T['monkey.earlyMult'], T['monkey.thirdMult']]).toEqual([0.5, 3]);
    const plain = clearEvents({ ...startMonkey(), board: makeStructuredBoard() });
    const afterPlain = matchAndReplace(plain, [plain.board[0], plain.board[1], plain.board[2]]);
    expect(plain.foeHp - afterPlain.foeHp).toBe(8 * 5);
    expect(hasFlat(afterPlain, '1st & 2nd Card (×0.5)', -2)).toBe(true);
    expect(hasFlat(afterPlain, 'Third-Card Crown (×3)', 4)).toBe(true);

    const smart = clearEvents({ ...startMonkey(), board: makeStructuredBoard({ 2: { bonusPoints: 6 } }) });
    const afterSmart = matchAndReplace(smart, [smart.board[0], smart.board[1], smart.board[2]]);
    expect(smart.foeHp - afterSmart.foeHp).toBe(26 * 5);
    expect(eventsOf(afterSmart, 'monkey_crown')).toHaveLength(1);

    const bad = clearEvents({ ...startMonkey(), board: makeStructuredBoard({ 0: { bonusPoints: 6 }, 1: { bonusPoints: 6 } }) });
    expect(bad.foeHp - matchAndReplace(bad, [bad.board[0], bad.board[1], bad.board[2]]).foeHp).toBe(14 * 5);

    const slot = clearEvents({ ...startMonkey(), board: makeStructuredBoard(), slotBonus: [0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0] });
    expect(slot.foeHp - matchAndReplace(slot, [slot.board[0], slot.board[1], slot.board[2]]).foeHp).toBe(20 * 5);

    const holo = clearEvents({ ...startMonkey(), board: makeStructuredBoard({ 0: { holo: true } }) });
    expect(holo.foeHp - matchAndReplace(holo, [holo.board[0], holo.board[1], holo.board[2]]).foeHp).toBe(Math.round(10 * 1.1 * 5));
    expect(holo.foeHp - matchAndReplace(holo, [holo.board[1], holo.board[2], holo.board[0]]).foeHp).toBe(Math.round(20 * 1.6 * 5));

    const gold = clearEvents({ ...startMonkey(), board: makeStructuredBoard({ 0: { bonusMoney: 4 } }) });
    const g1 = [gold.board[0], gold.board[1], gold.board[2]];
    const g3 = [gold.board[1], gold.board[2], gold.board[0]];
    expect(runReducer(gold, { type: 'MATCH', cards: g1, rewards: g1.map(baseCardReward) }).coins - gold.coins).toBe(5);
    expect(runReducer(gold, { type: 'MATCH', cards: g3, rewards: g3.map(baseCardReward) }).coins - gold.coins).toBe(15);

    let echoRun = withWeapons(clearEvents({ ...startMonkey(), board: makeStructuredBoard() }), relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'autoSet' }] }], undefined, 'monkey-echo-test'));
    const hpBefore = echoRun.foeHp;
    echoRun = matchAndReplace(echoRun, [echoRun.board[0], echoRun.board[1], echoRun.board[2]]);
    expect([echoRun.fightMetrics.echoes, eventsOf(echoRun, 'monkey_crown').length, hpBefore - echoRun.foeHp]).toEqual([1, 0, 14 * 5]);
  });
});

describe('10. 15-Fighter Cross-System Integrity (Map Keys, Migration, Co-Op, Rigs, Synergy Graph)', () => {
  it('places Golden Rescue Keys key-6..key-14 in ascending order across Worlds 2–5 matching all 9 single-root fighters 1:1 before 5-5 Boss', () => {
    expect([FIGHTERS.length, RESCUABLE_FIGHTERS.length, MAP_KEYS.length]).toEqual([15, 14, 14]);
    expect(STARTING_FIGHTERS).toEqual(['Orange Tabby']);
    const lateKeys = MAP_KEYS.slice(5);
    expect(lateKeys.map(k => k.id)).toEqual(['key-6', 'key-7', 'key-8', 'key-9', 'key-10', 'key-11', 'key-12', 'key-13', 'key-14']);
    expect(lateKeys.map(k => k.defaultFighter)).toEqual(['Cairn Turtle', 'Ember Tiger', 'Plump Pig', 'Bandit Raccoon', 'Crafty Platypus', 'Chill Capybara', 'Sleepy Sloth', 'March Hare', 'Monkey']);
    const mainLevels = LEVELS.filter(l => !l.branchOf);
    const bossIndex = mainLevels.findIndex(l => l.id === '5-5');
    for (const k of lateKeys) {
      const a = mainLevels.findIndex(l => l.id === k.afterLevel);
      const b = mainLevels.findIndex(l => l.id === k.beforeLevel);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(b).toBe(a + 1);
      expect(mainLevels[a].biome).toBe(mainLevels[b].biome);
      expect(b).toBeLessThan(bossIndex);
    }
  });

  it('preserves all 15 canonical fighters in Save Migration and Co-Op protocol allowlists', () => {
    const allNames = FIGHTERS.map(f => f.name);
    for (const name of allNames) {
      expect(normalizeFighterName(name)).toBe(name);
      expect(migrateCharacterName(name)).toBe(name);
      expect(migrateCharacterName(name.toLowerCase())).toBe(name);
    }
    const legacyPairs: [string, CharacterName][] = [
      ['Badger', 'Panda'], ['Pelican', 'Axolotl'], ['Cinder Drake', 'Ember Tiger'],
      ['Prism Frog', 'Plump Pig'], ['Mimic Octopus', 'Crafty Platypus'],
      ['Storm Jellyfish', 'Chill Capybara'], ['Snap Viper', 'Sleepy Sloth'],
    ];
    for (const [legacy, canon] of legacyPairs) expect(migrateCharacterName(legacy)).toBe(canon);
    for (const [legacy, canon] of legacyPairs.slice(2)) expect(normalizeCoopFighterName(legacy)).toBe(canon);
    expect(migrateFighterList(['Badger', 'Cinder Drake', 'Prism Frog', ...SINGLE_ROOT_FIGHTERS])).toEqual([
      'Panda', 'Ember Tiger', 'Plump Pig', ...SINGLE_ROOT_FIGHTERS.filter(n => n !== 'Ember Tiger' && n !== 'Plump Pig'),
    ]);
    expect(migrateClaimedMapKeys({ 'key-6': 'Cairn Turtle', 'key-14': 'Monkey', 'key-13': 'March Hare' })).toEqual({
      'key-6': 'Cairn Turtle', 'key-14': 'Monkey', 'key-13': 'March Hare',
    });
    expect(COOP_FIGHTER_NAMES).toHaveLength(15);
    expect(new Set(COOP_FIGHTER_NAMES)).toEqual(new Set(allNames));
    for (const fighter of SINGLE_ROOT_FIGHTERS) {
      expect(isCoopFighterName(fighter)).toBe(true);
      expect(normalizeCoopFighterName(fighter)).toBe(fighter);
      const msg = parseClientMessage({ type: 'UPDATE_LOBBY', fighter });
      expect(msg?.type === 'UPDATE_LOBBY' && msg.fighter).toBe(fighter);
    }
  });

  it('validates all 15 Mashimaro 16-bone skeletal rigs with zero socket errors', () => {
    expect([CHARACTERS.length, RIG_CHARACTER_IDS.length]).toEqual([15, 15]);
    for (const rig of CHARACTERS) {
      expect(CHARACTERS_BY_ID[rig.id]).toBe(rig);
      expect(CHARACTER_NAME_TO_RIG_ID[rig.name]).toBe(rig.id);
      expect(RIG_ID_TO_CHARACTER_NAME[rig.id]).toBe(rig.name);
      const res = validateCharacterSockets(rig);
      expect({ id: rig.id, errors: res.errors }).toEqual({ id: rig.id, errors: [] });
      expect(res.valid).toBe(true);
    }
  });

  it('passes the 30-node SYNERGY_ATTR_IDS graph integrity & honesty audit', () => {
    expect(SYNERGY_ATTR_IDS).toHaveLength(30);
    const audit = auditSynergyGraph();
    expect([audit.passingNodes, audit.totalNodes]).toEqual([30, 30]);
    expect(audit.honestyIssues).toEqual([]);
  });
});
