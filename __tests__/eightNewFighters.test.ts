/**
 * End-to-End Regression Suite for the 8 New Brotato +/- Playable Fighters
 * and 14-Fighter Cross-System Integrity.
 *
 * Covers every combat mechanic, edge case, anti-soft-lock safeguard, and guardrail:
 *  1. Cairn Turtle    (`living_monument`)
 *  2. Ember Tiger     (`crucible_blaze`)
 *  3. Plump Pig       (`chromatic_ladder`)
 *  4. Bandit Raccoon  (`counterfeit_stamp`)
 *  5. Crafty Platypus (`three_shell_finale`)
 *  6. Chill Capybara  (`voltaic_storm`)
 *  7. Sleepy Sloth    (`coiled_ambush`)
 *  8. March Hare      (`four_four_pocket`)
 *  9. Cross-system integrity: Map Keys (`key-6..key-13`), Save Migration,
 *     Co-Op allowlist, 14 Mashimaro Rigs (`validateCharacterSockets`), and
 *     8 24-node 6-Branch Skill Webs (30/30 SYNERGY_ATTR_IDS, TREE_BUDGET,
 *     ACTIVE_TREE_CAP, SEALED_AT, 2 exclusivePairs, 0 laser effects).
 */
import type { Card, CharacterName, Color, Shape } from '@/types';
import type { RunState } from '@/adventure/types';
import { FIGHTERS, STARTING_FIGHTERS } from '@/adventure/data/fighters';
import { LEVELS } from '@/adventure/data/levels';
import { MAP_KEYS, RESCUABLE_FIGHTERS } from '@/adventure/data/mapKeys';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import {
  ACTIVE_TREE_CAP,
  FIGHTER_ARCHETYPES,
  SEALED_AT,
  SKILL_NODES,
  TREE_BUDGET,
  archetypesOf,
  skillTreeOf,
  skillTreeRoots,
} from '@/adventure/data/skillTrees';
import { auditSynergyGraph } from '@/adventure/data/synergyAudit';
import { SYNERGY_ATTR_IDS, type SynergyAttrId } from '@/adventure/data/synergyIds';
import { isCardWhiteHotEmber } from '@/adventure/engine/passives';
import { baseCardReward, runReducer } from '@/adventure/engine/run';
import { allSets, countDifferentAttributes, hasAnySet, isSelectable } from '@/adventure/engine/sets';
import {
  COOP_FIGHTER_NAMES,
  isCoopFighterName,
  normalizeCoopFighterName,
  parseClientMessage,
} from '@/coop/protocol';
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import { validateCharacterSockets } from '@/rig/mannequin';
import {
  CHARACTER_NAME_TO_RIG_ID,
  RIG_CHARACTER_IDS,
  RIG_ID_TO_CHARACTER_NAME,
} from '@/rig/types';
import {
  migrateCharacterName,
  migrateClaimedMapKeys,
  migrateFighterList,
  normalizeFighterName,
} from '@/utils/fighterMigration';
import {
  eventsOf,
  plainRewards,
  playSet,
  relic,
  startFight,
  testLevel,
  tick,
  withWeapons,
} from './testUtils/adventureFight';

const NEW_EIGHT_FIGHTERS: readonly CharacterName[] = [
  'Cairn Turtle',
  'Ember Tiger',
  'Plump Pig',
  'Bandit Raccoon',
  'Crafty Platypus',
  'Chill Capybara',
  'Sleepy Sloth',
  'March Hare',
];

const SINGLE_ROOT_FIGHTERS: readonly CharacterName[] = [...NEW_EIGHT_FIGHTERS, 'Monkey'];

const mkCard = (
  id: string,
  shape: Shape,
  color: Color,
  number: Card['number'],
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  background: 'white',
  selected: false,
  ...extra,
});

/** Build a deterministic 12-card 3-trait board where slots 0-2, 3-5, 6-8, 9-11 are each valid Sets. */
const makeStructuredBoard = (overrides?: Partial<Record<number, Partial<Card>>>): Card[] => {
  const base: Card[] = [
    // Set A (slots 0, 1, 2): 1-diff (shape differs: oval/diamond/squiggle; red, 1)
    mkCard('c0', 'oval', 'red', 1),
    mkCard('c1', 'diamond', 'red', 1),
    mkCard('c2', 'squiggle', 'red', 1),
    // Set B (slots 3, 4, 5): 2-diff (shape & color differ; number=2)
    mkCard('c3', 'oval', 'red', 2),
    mkCard('c4', 'diamond', 'green', 2),
    mkCard('c5', 'squiggle', 'purple', 2),
    // Set C (slots 6, 7, 8): 3-diff Rainbow (shape, color, number all differ)
    mkCard('c6', 'oval', 'green', 1),
    mkCard('c7', 'diamond', 'purple', 2),
    mkCard('c8', 'squiggle', 'red', 3),
    // Set D (slots 9, 10, 11): All-Bolt 1-diff (shape='squiggle', color differs, number=3)
    mkCard('c9', 'squiggle', 'red', 3),
    mkCard('c10', 'squiggle', 'green', 3),
    mkCard('c11', 'squiggle', 'purple', 3),
  ];
  if (!overrides) return base;
  return base.map((c, i) => (overrides[i] ? { ...c, ...overrides[i] } : c));
};

const lastSetEntry = (s: RunState) => {
  for (let i = s.log.length - 1; i >= 0; i--) {
    if (s.log[i].kind === 'set') return s.log[i];
  }
  return undefined;
};

const clearEvents = (s: RunState): RunState => {
  const maxId = s.events.reduce((mx, e) => Math.max(mx, e.id), 0);
  return maxId > 0 ? runReducer(s, { type: 'CLEAR_EVENTS', upTo: maxId }) : s;
};

const matchAndReplace = (
  s: RunState,
  cards: Card[],
  opts?: { hinted?: boolean; resolveWeapons?: boolean }
): RunState => {
  let next = runReducer(s, {
    type: 'MATCH',
    cards,
    rewards: plainRewards(cards),
    ...(opts?.hinted ? { hinted: true } : {}),
    ...(opts?.resolveWeapons ? { resolveWeapons: true } : {}),
  });
  next = runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
  return next;
};

// ─── 1. Cairn Turtle ────────────────────────────────────────────────────────

describe('1. Cairn Turtle (living_monument)', () => {
  const T = PASSIVE_TUNING.living_monument;
  const startTurtle = () =>
    startFight({
      save: { selectedFighter: 'Cairn Turtle' },
      level: testLevel({ rules: { timer: 90, hearts: 5 } }),
      features: ['hearts', 'gear'],
    });

  it('petrifies center card on unanchored Set (×0.80), chisels T1→T3, and fires Grand Shatter (2×2 blast + folded bounty)', () => {
    const baseBounty = T['cairn.baseBounty'];
    const stepBounty = T['cairn.stepBounty'];
    const stepPower = T['cairn.stepPower'];
    const erosion = T['cairn.erosionSets'];

    let s: RunState = { ...startTurtle(), board: makeStructuredBoard() };

    // Unanchored Set (slots 0, 1, 2): slot 1 is center column (col=1)
    const set1 = [s.board[0], s.board[1], s.board[2]];
    s = matchAndReplace(s, set1);

    const log1 = lastSetEntry(s)!;
    expect(log1.set?.multItems?.some(m => m.label === 'Unanchored' && m.amount === 0.8)).toBe(true);
    expect(eventsOf(s, 'cairn_petrify')).toHaveLength(1);

    // Slot 1 survived REPLACE as a Sticky T1 Cairn with base bounty & erosion counter
    const cairnT1 = s.board[1];
    expect(cairnT1.id).toBe('c1');
    expect(cairnT1.cairnTier).toBe(1);
    expect(cairnT1.health).toBe(2);
    expect(cairnT1.bounty).toBe(baseBounty);
    expect(cairnT1.cairnErosion).toBe(erosion);

    // Chisel T1 → T2 by matching a valid Set containing cairnT1
    const mateA = mkCard('m1', 'oval', 'red', 1);
    const mateB = mkCard('m2', 'squiggle', 'red', 1);
    s = clearEvents({ ...s, board: [mateA, cairnT1, mateB, ...s.board.slice(3)] });
    s = matchAndReplace(s, [mateA, s.board[1], mateB]);

    const cairnT2 = s.board[1];
    expect(cairnT2.id).toBe('c1');
    expect(cairnT2.cairnTier).toBe(2);
    expect(cairnT2.bounty).toBe(baseBounty + stepBounty);
    expect(cairnT2.bonusPoints).toBe(stepPower);
    expect(cairnT2.health).toBe(2);
    expect(cairnT2.cairnErosion).toBe(erosion);
    expect(eventsOf(s, 'cairn_chisel')).toHaveLength(1);

    // Chisel T2 → T3 Capstone (health clears, wasSticky becomes true)
    const mateC = mkCard('m3', 'oval', 'red', 1);
    const mateD = mkCard('m4', 'squiggle', 'red', 1);
    s = clearEvents({ ...s, board: [mateC, cairnT2, mateD, ...s.board.slice(3)] });
    s = matchAndReplace(s, [mateC, s.board[1], mateD]);

    const cairnT3 = s.board[1];
    const t3Bounty = baseBounty + stepBounty * 2;
    const t3Power = stepPower * 2;
    expect(cairnT3.id).toBe('c1');
    expect(cairnT3.cairnTier).toBe(3);
    expect(cairnT3.bounty).toBe(t3Bounty);
    expect(cairnT3.bonusPoints).toBe(t3Power);
    expect(cairnT3.health).toBeUndefined();
    expect(cairnT3.wasSticky).toBe(true);

    // Grand Shatter T3: folds full bounty before multipliers, fires 2×2 explosion, increments counter, zero double-pay
    const mateE = mkCard('m5', 'oval', 'red', 1);
    const mateF = mkCard('m6', 'squiggle', 'red', 1);
    s = clearEvents({ ...s, board: [mateE, cairnT3, mateF, ...s.board.slice(3)] });
    const hpBefore = s.foeHp;
    s = matchAndReplace(s, [mateE, s.board[1], mateF]);

    const shatterLog = lastSetEntry(s)!;
    expect(shatterLog.set?.flatItems?.some(f => f.label === 'Cairn Shatter' && f.amount === t3Bounty)).toBe(true);
    expect(s.passive.cairnShatteredCount).toBe(1);
    expect(eventsOf(s, 'cairn_shatter')).toHaveLength(1);
    expect(eventsOf(s, 'blast').length).toBeGreaterThanOrEqual(1);
    // Bounty was folded into Set damage — any visual pinata_break event must carry zero extra damage!
    expect(eventsOf(s, 'pinata_break').every(e => !e.amount)).toBe(true);
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(6 + t3Power + t3Bounty);
    expect(s.board[1].id).not.toBe('c1');
  });

  it('triggers Monolith Crash when 2 Cairns are matched in the same Set', () => {
    const board = makeStructuredBoard({
      0: { cairnTier: 1, health: 2, bounty: 14, cairnErosion: 2 },
      1: { cairnTier: 2, health: 2, bounty: 30, bonusPoints: 4, cairnErosion: 2 },
    });
    let s: RunState = clearEvents({ ...startTurtle(), board });
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);

    const crashLog = lastSetEntry(s)!;
    expect(crashLog.set?.flatItems?.some(f => f.label === 'Monolith Crash!' && f.amount === 44)).toBe(true);
    expect(s.passive.cairnShatteredCount).toBe(2);
    expect(eventsOf(s, 'cairn_shatter')).toHaveLength(2);
    expect(s.board[0].id).not.toBe('c0');
    expect(s.board[1].id).not.toBe('c1');
  });

  it('erodes a neglected Cairn after 2 ignored Sets into a 1-Set Rubble dud that clears on the next Set', () => {
    const board = makeStructuredBoard({
      11: { cairnTier: 1, health: 2, bounty: 14, cairnErosion: 2 },
    });
    let s: RunState = clearEvents({ ...startTurtle(), board });

    // Ignore Cairn on Set 1 (match slots 0-2) → erosion 2 → 1
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.board[11].cairnTier).toBe(1);
    expect(s.board[11].cairnErosion).toBe(1);

    // Ignore Cairn on Set 2 (match slots 3-5) → crumbles to 1-Set temporary dud!
    s = clearEvents(s);
    s = matchAndReplace(s, [s.board[3], s.board[4], s.board[5]]);
    expect(eventsOf(s, 'cairn_crumble')).toHaveLength(1);
    expect(s.board[11].cairnTier).toBeUndefined();
    expect(s.board[11].isDud).toBe(true);
    expect(s.board[11].ashSetsLeft).toBe(1);

    // 1 more valid Set clears the temporary Rubble dud cleanly
    s = matchAndReplace(s, [s.board[6], s.board[7], s.board[8]]);
    expect(s.board[11].isDud).toBeFalsy();
    expect(s.board[11].ashSetsLeft).toBeUndefined();
  });

  it('pays full Cairn shatter & stored bounty on a Board Wipe', () => {
    const board = makeStructuredBoard({
      9: { cairnTier: 1, health: 2, bounty: 14, cairnErosion: 2 },
      10: { cairnTier: 2, health: 2, bounty: 30, cairnErosion: 2 },
    });
    let s: RunState = withWeapons(
      clearEvents({ ...startTurtle(), board }),
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'cleanse' }] }], undefined, 'wipe-relic')
    );
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);

    // Both live Cairns (slots 9 & 10) shattered by the Board Wipe and paid their stored bounties (scaled by Unanchored ×0.80)
    expect(s.passive.cairnShatteredCount).toBe(2);
    expect(eventsOf(s, 'cairn_shatter')).toHaveLength(2);
    const totalWipeBounty = eventsOf(s, 'pinata_break').reduce((sum, e) => sum + (e.amount ?? 0), 0);
    expect(totalWipeBounty).toBeGreaterThanOrEqual(Math.floor((14 + 30) * 0.8));
  });
});

// ─── 2. Ember Tiger ─────────────────────────────────────────────────────────

describe('2. Ember Tiger (crucible_blaze)', () => {
  const T = PASSIVE_TUNING.crucible_blaze;
  const startDrake = (timed = true) =>
    startFight({
      save: { selectedFighter: 'Ember Tiger' },
      level: testLevel({
        rules: timed ? { timer: 90, hearts: 5 } : { moves: 15, hearts: 5 },
      }),
      features: ['hearts', 'gear'],
    });

  it('converts ignitions to slow-smolder Embers with card.onFire===false invariant, pays White-Hot (+14 <2.5s) vs Smolder, and applies Cold-Bite ×0.75', () => {
    const durMs = T['ember.durationMs'];
    const whMs = T['ember.whiteHotMs'];
    const smolderFlat = T['ember.smolderFlat'];
    const whiteHotFlat = T['ember.whiteHotFlat'];
    const perCardMult = 1 + T['ember.perCardMult'];
    expect(whMs).toBe(2500);
    expect(whiteHotFlat).toBe(14);

    let s: RunState = withWeapons(
      { ...startDrake(true), board: makeStructuredBoard() },
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 2 }] }], undefined, 'fire-relic')
    );

    // First manual Set kindles Embers (both passive + ignite rule) and NEVER leaves any card onFire
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.board.every(c => !c.onFire)).toBe(true);
    expect(s.board.some(c => c.emberUntil !== undefined)).toBe(true);

    // Cold-Bite ×0.75 when matching 0 Embers while live Embers exist
    const coldBoard = makeStructuredBoard({
      11: { emberUntil: s.elapsedMs + durMs },
    });
    s = clearEvents({ ...startDrake(true), board: coldBoard });
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.board.every(c => !c.onFire)).toBe(true);
    expect(lastSetEntry(s)!.set?.multItems?.some(m => m.label === 'Cold-Bite' && m.amount === 0.75)).toBe(true);

    // Smoldering Ember (>2.5s left): smolderFlat & Crucible Blaze mult
    const smolderBoard = makeStructuredBoard({
      0: { emberUntil: durMs },
    });
    let sm = clearEvents({ ...startDrake(true), board: smolderBoard });
    sm = tick(sm, 1000); // > 2500ms remaining
    expect(isCardWhiteHotEmber(sm.board[0], sm)).toBe(false);
    sm = matchAndReplace(sm, [sm.board[0], sm.board[1], sm.board[2]]);
    expect(sm.board.every(c => !c.onFire)).toBe(true);
    expect(lastSetEntry(sm)!.set?.flatItems?.some(f => f.label === 'Ember Devour' && f.amount === smolderFlat)).toBe(true);
    expect(
      lastSetEntry(sm)!.set?.multItems?.some(
        m => m.label === 'Crucible Blaze' && Math.abs(m.amount - perCardMult) < 0.001
      )
    ).toBe(true);

    // White-Hot Ember (<2.5s left): +14 flat & Crucible Blaze mult + WHITE-HOT callout
    const whBoard = makeStructuredBoard({
      0: { emberUntil: durMs },
    });
    let wh = clearEvents({ ...startDrake(true), board: whBoard });
    wh = tick(wh, durMs - 2000); // 2000ms left (< 2500ms)
    expect(isCardWhiteHotEmber(wh.board[0], wh)).toBe(true);
    wh = matchAndReplace(wh, [wh.board[0], wh.board[1], wh.board[2]]);
    expect(wh.board.every(c => !c.onFire)).toBe(true);
    expect(lastSetEntry(wh)!.set?.flatItems?.some(f => f.label === 'White-Hot Ember' && f.amount === 14)).toBe(true);
    expect(eventsOf(wh, 'ember_devour').some(e => e.text === 'WHITE-HOT!')).toBe(true);
  });

  it('caps expired Embers at 2 Ash Duds so a 3rd simultaneous expiry never deadlocks the board', () => {
    const board = makeStructuredBoard({
      0: { emberUntil: 500 },
      1: { emberUntil: 500 },
      2: { emberUntil: 500 },
    });
    let s: RunState = clearEvents({ ...startDrake(true), board });
    s = tick(s, 750);

    const ashDuds = s.board.filter(c => c.isDud && c.ashSetsLeft !== undefined);
    expect(ashDuds).toHaveLength(2);
    expect(s.board.every(c => !c.onFire)).toBe(true);
    // 3rd expired Ember cleared cleanly without adding a 3rd dud
    expect(s.board[2].emberUntil).toBeUndefined();
    expect(s.board[2].isDud).toBeFalsy();
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
  });

  it('runs real-time Ember timers and expires into Ash Duds on untimed tutorial & practice levels too', () => {
    const durMs = T['ember.durationMs'];
    const whMs = T['ember.whiteHotMs'];
    let s: RunState = clearEvents({ ...startDrake(false), board: makeStructuredBoard() });
    expect(s.timeLeft).toBeNull();

    // Set 1 on an untimed/tutorial/practice level kindles a real-time Ember (emberUntil), NOT emberSetsLeft
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    const kindledIdx = s.board.findIndex(c => c.emberUntil !== undefined);
    expect(kindledIdx).toBeGreaterThanOrEqual(0);
    expect(s.board[kindledIdx].emberSetsLeft).toBeUndefined();
    expect(s.board[kindledIdx].emberUntil).toBe(s.elapsedMs + durMs);

    // Tick down into the White-Hot window (<= 2.5s left) on untimed level
    s = tick(s, durMs - whMs + 200);
    expect(isCardWhiteHotEmber(s.board[kindledIdx], s)).toBe(true);

    // Tick past emberUntil → Ember actually expires into a temporary Ash Dud (with 6s auto-clear)
    s = tick(s, whMs + 200);
    expect(s.board[kindledIdx].emberUntil).toBeUndefined();
    expect(s.board[kindledIdx].isDud).toBe(true);
    expect(s.board[kindledIdx].ashUntil).toBeDefined();
    expect(eventsOf(s, 'ember_ash').length).toBeGreaterThanOrEqual(1);

    // Tick another 6.2s → Ash Dud auto-clears and recycles back into a playable card
    s = tick(s, 6200);
    expect(s.board[kindledIdx].isDud).toBeFalsy();
    expect(s.board[kindledIdx].ashUntil).toBeUndefined();

    // Backwards-compat: any legacy serialized emberSetsLeft still ticks down cleanly
    const boardLegacy = makeStructuredBoard({ 11: { emberSetsLeft: 2 } });
    let u: RunState = clearEvents({ ...startDrake(false), board: boardLegacy });
    u = matchAndReplace(u, [u.board[0], u.board[1], u.board[2]]);
    expect(u.board[11].emberSetsLeft).toBe(1);
    expect(isCardWhiteHotEmber(u.board[11], u)).toBe(true);
  });
});

// ─── 3. Plump Pig ───────────────────────────────────────────────────────────

describe('3. Plump Pig (chromatic_ladder)', () => {
  const T = PASSIVE_TUNING.chromatic_ladder;
  const startFrog = () =>
    startFight({
      save: { selectedFighter: 'Plump Pig' },
      level: testLevel({ rules: { timer: 90, hearts: 5 } }),
      features: ['hearts', 'gear'],
    });

  it('climbs ascending diffCount (1→2→3), penalizes back-to-back repeat with ×0.75 & reset, and guards against soft-locks with Free Note', () => {
    let s: RunState = clearEvents({ ...startFrog(), board: makeStructuredBoard() });

    // Step 1: 1-diff Set (slots 0, 1, 2) → Rung 1
    const diff1 = [s.board[0], s.board[1], s.board[2]];
    expect(countDifferentAttributes(diff1, s.attributes)).toBe(1);
    s = matchAndReplace(s, diff1);
    expect(s.passive.prismPrevDiff).toBe(1);
    expect(s.passive.prismRung).toBe(1);

    // Step 2: 2-diff Set (slots 3, 4, 5) → Rung 2
    s = clearEvents({ ...s, board: makeStructuredBoard() });
    const diff2 = [s.board[3], s.board[4], s.board[5]];
    expect(countDifferentAttributes(diff2, s.attributes)).toBe(2);
    s = matchAndReplace(s, diff2);
    expect(s.passive.prismPrevDiff).toBe(2);
    expect(s.passive.prismRung).toBe(2);
    expect(
      lastSetEntry(s)!.set?.flatItems?.some(f => f.label === 'Chromatic Rung 2' && f.amount === T['ladder.rung2Flat'])
    ).toBe(true);
    expect(
      lastSetEntry(s)!.set?.multItems?.some(
        m => m.label === 'Chromatic Ladder' && Math.abs(m.amount - T['ladder.rung2Mult']) < 0.001
      )
    ).toBe(true);

    // Step 3: 3-diff Set (slots 6, 7, 8) → Rung 3 Apex (+2 prism synergy)
    s = clearEvents({ ...s, board: makeStructuredBoard() });
    const diff3 = [s.board[6], s.board[7], s.board[8]];
    expect(countDifferentAttributes(diff3, s.attributes)).toBe(3);
    const prismBefore = s.synergy.prism;
    s = matchAndReplace(s, diff3);
    expect(s.passive.prismPrevDiff).toBe(3);
    expect(s.passive.prismRung).toBe(3);
    expect(s.synergy.prism).toBeGreaterThanOrEqual(prismBefore + 2);
    expect(
      lastSetEntry(s)!.set?.flatItems?.some(
        f => f.label === 'Prism Apex (Rung 3)' && f.amount === T['ladder.rung3Flat']
      )
    ).toBe(true);
    expect(
      lastSetEntry(s)!.set?.multItems?.some(
        m => m.label === 'Chromatic Ladder' && Math.abs(m.amount - T['ladder.rung3Mult']) < 0.001
      )
    ).toBe(true);

    // Back-to-back repeat (another 3-diff Set when other diffCounts also exist) → ×0.75 & resets rung to 1!
    s = clearEvents({
      ...s,
      board: makeStructuredBoard(),
      passive: { ...s.passive, prismFreeNote: false },
    });
    s = matchAndReplace(s, [s.board[6], s.board[7], s.board[8]]);
    expect(s.passive.prismRung).toBe(1);
    expect(eventsOf(s, 'ladder_repeat')).toHaveLength(1);
    expect(lastSetEntry(s)!.set?.multItems?.some(m => m.label === 'Repeat Note' && m.amount === 0.75)).toBe(true);

    // Free Note safeguard: board where the ONLY valid Set has diffCount === 1 (zero soft-lock!)
    const onlyDiff1Board: Card[] = [
      mkCard('f0', 'oval', 'red', 1),
      mkCard('f1', 'diamond', 'red', 1),
      mkCard('f2', 'squiggle', 'red', 1),
      mkCard('f3', 'oval', 'green', 2),
      mkCard('f4', 'diamond', 'green', 2),
    ];
    const setsOnFreeBoard = allSets(onlyDiff1Board, ['shape', 'color', 'number']);
    expect(setsOnFreeBoard).toHaveLength(1);
    expect(countDifferentAttributes(setsOnFreeBoard[0], ['shape', 'color', 'number'])).toBe(1);

    let freeState: RunState = clearEvents({
      ...startFrog(),
      board: onlyDiff1Board,
      passive: { ...startFrog().passive, prismPrevDiff: 1, prismRung: 1, prismFreeNote: true },
    });
    freeState = matchAndReplace(freeState, [freeState.board[0], freeState.board[1], freeState.board[2]]);
    expect(eventsOf(freeState, 'ladder_repeat')).toHaveLength(0);
    expect(Boolean(lastSetEntry(freeState)!.set?.multItems?.some(m => m.label === 'Repeat Note'))).toBe(false);
  });
});

// ─── 4. Bandit Raccoon ──────────────────────────────────────────────────────

describe('4. Bandit Raccoon (counterfeit_stamp)', () => {
  const T = PASSIVE_TUNING.counterfeit_stamp;
  const startRaccoon = () =>
    startFight({
      save: { selectedFighter: 'Bandit Raccoon' },
      level: testLevel({ rules: { timer: 90, hearts: 5 } }),
      features: ['hearts', 'gear'],
    });

  it('starts with Graces + Stamp, forges 1-trait Contraband via Stamp (at 0 Graces) & via Grace preserving streaks, taxes Honest Sets, and busts 2+-trait misses for −2♥', () => {
    const contraFlat: number = T['contraband.flat'];
    const contraMult: number = T['contraband.mult'];
    const honestTax: number = T['contraband.honestFlatTax'];
    const honestMult: number = T['contraband.honestMult'];

    let s: RunState = clearEvents({ ...startRaccoon(), board: makeStructuredBoard() });
    expect(s.features.has('graces')).toBe(true);
    expect(s.stats.graces).toBeGreaterThanOrEqual(T['contraband.startGraces']);
    expect(s.passive.stampReady).toBe(true);

    // 1) Honest legal Set pays Honest Tax and builds combo=1, cleanStreak=1
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    const honestLog = lastSetEntry(s)!;
    if (honestTax !== 0) {
      expect(honestLog.set?.flatItems?.some(f => f.label === 'Honest Tax' && f.amount === honestTax)).toBe(true);
    }
    expect(
      honestLog.set?.multItems?.some(m => m.label === 'Honest Tax' && Math.abs(m.amount - honestMult) < 0.001)
    ).toBe(true);
    expect(s.combo).toBe(1);
    expect(s.cleanStreak).toBe(1);

    // 2) Exact 1-trait-off Contraband Set via Forgery Stamp EVEN AT 0 GRACES!
    const oneOffStampBoard = makeStructuredBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'diamond', color: 'red', number: 1 },
      2: { shape: 'diamond', color: 'red', number: 1 }, // only shape invalid!
    });
    s = clearEvents({
      ...s,
      board: oneOffStampBoard,
      stats: { ...s.stats, graces: 0 },
      passive: { ...s.passive, stampReady: true },
    });
    const hpBeforeStamp = s.foeHp;
    s = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[1], s.board[2]] });
    s = runReducer(s, { type: 'REPLACE', ids: ['c0', 'c1', 'c2'] });

    expect(s.passive.stampReady).toBe(false);
    expect(s.stats.graces).toBe(0);
    expect(s.combo).toBe(2); // Streaks preserved & advanced!
    expect(s.cleanStreak).toBe(2);
    expect(s.mistakes).toBe(0);
    expect(eventsOf(s, 'contraband')).toHaveLength(1);
    expect(hpBeforeStamp - s.foeHp).toBeGreaterThanOrEqual(Math.floor((6 + contraFlat) * contraMult));
    const contraLog = lastSetEntry(s)!;
    expect(contraLog.kind).toBe('set');
    expect(contraLog.set?.flatItems?.some(f => f.label === 'Contraband Match' && f.amount === contraFlat)).toBe(true);
    expect(
      contraLog.set?.multItems?.some(
        m => m.label === 'Counterfeit Stamp' && Math.abs(m.amount - contraMult) < 0.001
      )
    ).toBe(true);

    // 3) Exact 1-trait-off Contraband Set via Grace when Stamp is spent (consumes 1 Grace, preserves streaks!)
    const oneOffGraceBoard = makeStructuredBoard({
      0: { shape: 'oval', color: 'green', number: 2 },
      1: { shape: 'oval', color: 'green', number: 2 },
      2: { shape: 'oval', color: 'purple', number: 2 }, // only color invalid!
    });
    s = clearEvents({
      ...s,
      board: oneOffGraceBoard,
      stats: { ...s.stats, graces: 2 },
      passive: { ...s.passive, stampReady: false },
    });
    s = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[1], s.board[2]] });
    s = runReducer(s, { type: 'REPLACE', ids: ['c0', 'c1', 'c2'] });

    expect(s.stats.graces).toBe(1);
    expect(s.combo).toBe(3);
    expect(s.cleanStreak).toBe(3);
    expect(eventsOf(s, 'contraband')).toHaveLength(1);

    // 4) 2+-trait Felony Bust: fails both shape AND color -> −2♥ & confiscates 1 Grace, breaks streaks!
    const twoOffBoard = makeStructuredBoard({
      0: { shape: 'oval', color: 'red', number: 1 },
      1: { shape: 'oval', color: 'red', number: 1 },
      2: { shape: 'diamond', color: 'green', number: 1 }, // shape AND color invalid!
    });
    s = clearEvents({ ...s, board: twoOffBoard, hearts: 5, stats: { ...s.stats, graces: 2 } });
    s = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[1], s.board[2]] });

    expect(s.hearts).toBe(3); // −2♥ Felony Bust
    expect(s.stats.graces).toBe(1); // Confiscated 1 Grace
    expect(s.combo).toBe(0);
    expect(s.cleanStreak).toBe(0);
    expect(eventsOf(s, 'felony_bust')).toHaveLength(1);
  });
});

// ─── 5. Crafty Platypus ─────────────────────────────────────────────────────

describe('5. Crafty Platypus (three_shell_finale — Shell Game)', () => {
  const T = PASSIVE_TUNING.three_shell_finale;
  const startPlatypus = (skillNodes: string[] = []) =>
    startFight({
      save: {
        selectedFighter: 'Crafty Platypus',
        ...(skillNodes.length > 0 ? { skillNodes: { 'Crafty Platypus': skillNodes } } : {}),
      },
      level: testLevel({ rules: { timer: 90, hearts: 5 } }),
      features: ['hearts', 'gear', 'coins'],
    });

  it('previews 1 new card for 2.5s after every manual match before flipping face-down, chains ×1.30 → ×1.60 → ×1.90 → ×2.20, and is card-order commutative (zero 3rd-tap focal bonus)', () => {
    expect(T['mimic.shellFlashMs']).toBe(2500);
    expect(T['mimic.blindChainStep']).toBe(0.3);
    expect(T['mimic.refillShellCount']).toBe(1);
    expect(T['mimic.shellMax']).toBe(9);

    // 1) ZERO 3rd-tap focal bonus: placing a loaded special card 1st vs 3rd deals identical damage & coins!
    const orderBoard = makeStructuredBoard({
      0: { bonusPoints: 5, holo: true, bonusMoney: 3 },
    });
    const orderBase = clearEvents({ ...startPlatypus(), board: orderBoard });
    const firstOrder = matchAndReplace(orderBase, [orderBase.board[0], orderBase.board[1], orderBase.board[2]]);
    const thirdOrder = matchAndReplace(orderBase, [orderBase.board[1], orderBase.board[2], orderBase.board[0]]);
    expect(orderBase.foeHp - firstOrder.foeHp).toBe(orderBase.foeHp - thirdOrder.foeHp);
    expect(firstOrder.coins - orderBase.coins).toBe(thirdOrder.coins - orderBase.coins);
    expect(Boolean(lastSetEntry(firstOrder)!.set?.multItems?.some(m => m.label === 'Plain Tell'))).toBe(false);
    expect(Boolean(lastSetEntry(thirdOrder)!.set?.flatItems?.some(f => f.label === '3rd-Tap Finale'))).toBe(false);

    // 2) Manual match refill spawns exactly 1 preview card flashing for 2.5s before flipping veiled
    const flashingCards = firstOrder.board.filter(c => c.veiledFlashUntilMs !== undefined && !c.veiled);
    expect(flashingCards).toHaveLength(1);
    expect(flashingCards[0].veiledFlashUntilMs).toBe(firstOrder.elapsedMs + 2500);

    // Still face-up at 2.25s, then flips face-down (`veiled: true`) at 2.5s
    const beforeFlip = tick(firstOrder, 2250);
    expect(beforeFlip.board.find(c => c.id === flashingCards[0].id)?.veiled).toBeFalsy();
    const afterFlip = tick(beforeFlip, 250);
    expect(afterFlip.board.find(c => c.id === flashingCards[0].id)?.veiled).toBe(true);

    // 3) Consecutive face-down matches climb blind chain: 1.30× → 1.60× → 1.90× → 2.20×
    let s: RunState = clearEvents({ ...startPlatypus(), board: makeStructuredBoard() });
    const expectedMults = [1.3, 1.6, 1.9, 2.2];
    for (let chain = 1; chain <= expectedMults.length; chain++) {
      s = clearEvents({
        ...s,
        board: makeStructuredBoard({ 0: { veiled: true } }),
      });
      s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
      expect(s.passive.platypusBlindChain).toBe(chain);
      expect(
        lastSetEntry(s)!.set?.multItems?.some(
          m => m.label === 'Shell Game' && Math.abs(m.amount - expectedMults[chain - 1]) < 0.001
        )
      ).toBe(true);
      expect(eventsOf(s, 'shell_match')).toHaveLength(1);
    }

    // 4) Skipping face-down cards (0 veiled in manual match) resets blind chain to 0
    s = clearEvents({ ...s, board: makeStructuredBoard({ 11: { veiled: true } }) });
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.passive.platypusBlindChain).toBe(0);
  });

  it('supports Safety Net chainKeepSkip wave guard, PEEK_SHELL, Shell Snap −3s + chain reset on mistake, veiled pile-up sweeps, and strict Echo isolation', () => {
    // 1) Safety Net (`octopus-b6-2`, mimic.chainKeepSkip=1) saves the 1st skip per wave, 2nd skip resets chain
    let guarded = clearEvents({
      ...startPlatypus(['octopus-b6-2']),
      board: makeStructuredBoard({ 0: { veiled: true } }),
    });
    guarded = matchAndReplace(guarded, [guarded.board[0], guarded.board[1], guarded.board[2]]);
    expect(guarded.passive.platypusBlindChain).toBe(1);

    // 1st skip preserved!
    guarded = clearEvents({ ...guarded, board: makeStructuredBoard({ 11: { veiled: true } }) });
    guarded = matchAndReplace(guarded, [guarded.board[0], guarded.board[1], guarded.board[2]]);
    expect(guarded.passive.platypusBlindChain).toBe(1);

    // 2nd skip in the same wave resets chain to 0
    guarded = clearEvents({ ...guarded, board: makeStructuredBoard({ 11: { veiled: true } }) });
    guarded = matchAndReplace(guarded, [guarded.board[0], guarded.board[1], guarded.board[2]]);
    expect(guarded.passive.platypusBlindChain).toBe(0);

    // 2) Selectability, PEEK_SHELL (0 heart/time penalty), and Shell Snap −3s + blindChain reset on INVALID
    const veiledBoard = makeStructuredBoard({ 2: { veiled: true } });
    expect(isSelectable(veiledBoard[2])).toBe(true);
    expect(allSets(veiledBoard, ['shape', 'color', 'number']).some(set => set.some(c => c.id === 'c2'))).toBe(true);

    let s: RunState = clearEvents({ ...startPlatypus(), board: veiledBoard });
    const peeked = runReducer(s, { type: 'PEEK_SHELL', cardId: 'c2' });
    expect(peeked.board[2].veiled).toBe(false);
    expect(peeked.hearts).toBe(s.hearts);
    expect(peeked.timeLeft).toBe(s.timeLeft);
    expect(eventsOf(peeked, 'shell_peek')).toHaveLength(1);

    // Build blind chain = 1, then trigger INVALID containing a veiled shell → Shell Snap −3s, flips up, resets chain!
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.passive.platypusBlindChain).toBe(1);
    s = clearEvents({ ...s, board: makeStructuredBoard({ 2: { veiled: true } }) });
    const timeBefore = s.timeLeft!;
    const snapped = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[3], s.board[2]] });
    expect(snapped.board[2].veiled).toBe(false);
    expect(snapped.timeLeft).toBe(timeBefore - 3);
    expect(snapped.passive.platypusBlindChain).toBe(0);
    expect(eventsOf(snapped, 'shell_snap')).toHaveLength(1);

    // 3) Skipped face-down cards pile up (up to shellMax = 9 / board.length - 2) and can be swept 2–3 at once!
    const piledBoard = makeStructuredBoard({
      0: { veiled: true },
      1: { veiled: true },
      2: { veiled: true },
      3: { veiled: true },
      4: { veiled: true },
      5: { veiled: true },
      6: { veiled: true },
      7: { veiled: true },
      8: { veiled: true },
    });
    let piled: RunState = clearEvents({
      ...startPlatypus(['octopus-x-2']), // Board Sweeper: +35% per extra veiled card
      board: piledBoard,
    });
    piled = tick(piled, 500);
    expect(piled.board.filter(c => c.veiled)).toHaveLength(9);
    expect(hasAnySet(piled.board, piled.attributes)).toBe(true);
    piled = matchAndReplace(piled, [piled.board[0], piled.board[1], piled.board[2]]);
    expect(piled.passive.platypusBlindChain).toBe(1);
    expect(
      lastSetEntry(piled)!.set?.multItems?.some(
        m => m.label === 'Multi-Shell Sweep' && Math.abs(m.amount - 1.7) < 0.001
      )
    ).toBe(true);

    // 4) Strict Echo isolation: Echo Match hitting veiled cards must NOT increment or reset platypusBlindChain
    const echoBoard = makeStructuredBoard({
      3: { veiled: true },
      4: { veiled: true },
      5: { veiled: true },
      6: { veiled: true },
      7: { veiled: true },
      8: { veiled: true },
      9: { veiled: true },
      10: { veiled: true },
      11: { veiled: true },
    });
    let echoRun: RunState = withWeapons(
      clearEvents({ ...startPlatypus(), board: echoBoard }),
      relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'autoSet' }] }], undefined, 'echo-test')
    );
    // Manual Set 1 has 0 veiled cards -> chain stays 0; Echo auto-matches one of the all-veiled Sets -> MUST stay 0!
    const hpBeforeEcho = echoRun.foeHp;
    echoRun = matchAndReplace(echoRun, [echoRun.board[0], echoRun.board[1], echoRun.board[2]]);
    expect(echoRun.fightMetrics.echoes).toBe(1);
    expect(eventsOf(echoRun, 'shell_match')).toHaveLength(0);
    expect(echoRun.passive.platypusBlindChain).toBe(0);
    // Manual Set (6) + neutral Echo Set (6) = 12 (zero 1.30× Shell Game mult on Echo!)
    expect(hpBeforeEcho - echoRun.foeHp).toBe(12);
  });
});

// ─── 6. Chill Capybara ──────────────────────────────────────────────────────

describe('6. Chill Capybara (voltaic_storm)', () => {
  const T = PASSIVE_TUNING.voltaic_storm;
  const startJelly = (waves = 1) =>
    startFight({
      save: { selectedFighter: 'Chill Capybara' },
      level: testLevel({
        foes:
          waves === 1
            ? [{ name: 'Dummy', hp: 999 }]
            : [
                { name: 'Wave 1', hp: 5 },
                { name: 'Wave 2', hp: 999 },
              ],
        rules: { attributes: ['shape', 'color', 'number'], timer: 90, hearts: 5 },
      }),
      features: ['hearts', 'gear', 'hints'],
    });

  it('triggers +1 trait & 10s timer on All-Bolt, ignores hinted Sets for satisfaction, deals −1♥ backlash on failure, and escalates to +2 traits & +10s on 2nd All-Bolt', () => {
    const t1Flat = T['storm.tier1Flat'];
    const t1Mult = T['storm.tier1Mult'];
    const t2Flat = T['storm.tier2Flat'];
    const t2Mult = T['storm.tier2Mult'];
    const calmMult = T['storm.calmMult'];
    expect(T['storm.durationMs']).toBe(10000);

    let s: RunState = clearEvents({ ...startJelly(), board: makeStructuredBoard() });

    // Calm non-Bolt Set pays Calm Damper
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.passive.stormTier).toBe(0);
    expect(
      lastSetEntry(s)!.set?.multItems?.some(m => m.label === 'Calm Damper' && Math.abs(m.amount - calmMult) < 0.001)
    ).toBe(true);

    // All-Bolt Set (slots 9, 10, 11: shape='squiggle') flips ON Storm Tier 1 (+1 trait, 10s timer)
    s = clearEvents({ ...s, board: makeStructuredBoard() });
    s = matchAndReplace(s, [s.board[9], s.board[10], s.board[11]]);
    expect(s.passive.stormTier).toBe(1);
    expect(s.passive.stormMsLeft).toBe(10000);
    expect(s.passive.stormSatisfied).toBe(false);
    expect(s.attributes).toHaveLength(4);
    expect(s.passive.stormAddedAttrs).toHaveLength(1);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
    expect(eventsOf(s, 'storm_start')).toHaveLength(1);

    // Branch A: Hinted Set during Tier 1 does NOT satisfy the Storm → expiring after 10s loses 1♥!
    let hintedBranch = clearEvents(s);
    const t1Set = allSets(hintedBranch.board, hintedBranch.attributes)[0];
    expect(t1Set).toBeDefined();
    hintedBranch = matchAndReplace(hintedBranch, t1Set, { hinted: true });
    expect(hintedBranch.passive.stormSatisfied).toBe(false);
    expect(
      lastSetEntry(hintedBranch)!.set?.flatItems?.some(f => f.label === 'Voltaic Storm I' && f.amount === t1Flat)
    ).toBe(true);
    expect(
      lastSetEntry(hintedBranch)!.set?.multItems?.some(
        m => m.label === 'Voltaic Storm I' && Math.abs(m.amount - t1Mult) < 0.001
      )
    ).toBe(true);

    const heartsBeforeBacklash = hintedBranch.hearts!;
    hintedBranch = tick(hintedBranch, 10250);
    expect(hintedBranch.hearts).toBe(heartsBeforeBacklash - 1);
    expect(eventsOf(hintedBranch, 'storm_backlash')).toHaveLength(1);
    expect(hintedBranch.passive.stormTier).toBe(0);
    expect(hintedBranch.attributes).toEqual(['shape', 'color', 'number']);

    // Branch B: 2nd All-Bolt Set during Tier 1 escalates to Tier 2 (+2 total extra traits & extends timer +10s!)
    let escalateBranch = clearEvents(tick(s, 2000)); // 8000ms left
    const extraAttr = escalateBranch.passive.stormAddedAttrs[0];
    const boltT2Board = makeStructuredBoard({
      9: { shape: 'squiggle', color: 'red', number: 3, [extraAttr]: 'solid' } as Partial<Card>,
      10: { shape: 'squiggle', color: 'green', number: 3, [extraAttr]: 'solid' } as Partial<Card>,
      11: { shape: 'squiggle', color: 'purple', number: 3, [extraAttr]: 'solid' } as Partial<Card>,
    });
    escalateBranch = { ...escalateBranch, board: boltT2Board };
    escalateBranch = matchAndReplace(escalateBranch, [
      escalateBranch.board[9],
      escalateBranch.board[10],
      escalateBranch.board[11],
    ]);
    expect(escalateBranch.passive.stormTier).toBe(2);
    expect(escalateBranch.attributes).toHaveLength(5);
    expect(escalateBranch.passive.stormAddedAttrs).toHaveLength(2);
    expect(escalateBranch.passive.stormMsLeft).toBe(18000); // 8s + 10s extension
    expect(eventsOf(escalateBranch, 'storm_escalate')).toHaveLength(1);

    // Unhinted Set during Tier 2 pays Tier 2 bonus, satisfies storm, and expires with 0 heart loss
    const t2Set = allSets(escalateBranch.board, escalateBranch.attributes)[0];
    expect(t2Set).toBeDefined();
    escalateBranch = clearEvents(escalateBranch);
    escalateBranch = matchAndReplace(escalateBranch, t2Set);
    expect(escalateBranch.passive.stormSatisfied).toBe(true);
    expect(
      lastSetEntry(escalateBranch)!.set?.flatItems?.some(f => f.label === 'Voltaic Storm II' && f.amount === t2Flat)
    ).toBe(true);
    expect(
      lastSetEntry(escalateBranch)!.set?.multItems?.some(
        m => m.label === 'Voltaic Storm II' && Math.abs(m.amount - t2Mult) < 0.001
      )
    ).toBe(true);

    const heartsSafe = escalateBranch.hearts!;
    escalateBranch = tick(escalateBranch, 18500);
    expect(escalateBranch.hearts).toBe(heartsSafe);
    expect(escalateBranch.passive.stormTier).toBe(0);
    expect(escalateBranch.attributes).toEqual(['shape', 'color', 'number']);
    expect(eventsOf(escalateBranch, 'storm_end')).toHaveLength(1);
  });

  it('cleanly restores d.attributes and board card traits across wave transitions (NEXT_WAVE)', () => {
    let s: RunState = clearEvents({ ...startJelly(2), board: makeStructuredBoard() });
    s = runReducer(s, {
      type: 'MATCH',
      cards: [s.board[9], s.board[10], s.board[11]],
      rewards: plainRewards([s.board[9], s.board[10], s.board[11]]),
    });
    expect(s.status).toBe('intermission');
    expect(s.passive.stormTier).toBe(0);
    expect(s.attributes).toEqual(['shape', 'color', 'number']);

    s = runReducer(s, { type: 'NEXT_WAVE' });
    expect(s.status).toBe('playing');
    expect(s.wave).toBe(1);
    expect(s.attributes).toEqual(['shape', 'color', 'number']);
    expect(s.passive.stormTier).toBe(0);
    expect(s.passive.stormAddedAttrs).toEqual([]);
    expect(s.board.every(c => c.shading === 'solid' && (c.background ?? 'white') === 'white')).toBe(true);
  });
});

// ─── 7. Sleepy Sloth ────────────────────────────────────────────────────────

describe('7. Sleepy Sloth (coiled_ambush)', () => {
  const T = PASSIVE_TUNING.coiled_ambush;
  const startViper = (waves = 1) =>
    startFight({
      save: { selectedFighter: 'Sleepy Sloth' },
      level: testLevel({
        foes:
          waves === 1
            ? [{ name: 'Dummy', hp: 999 }]
            : [
                { name: 'Wave 1', hp: 5 },
                { name: 'Wave 2', hp: 999 },
              ],
        rules: { timer: 90, hearts: 5 },
      }),
      features: ['hearts', 'gear'],
    });

  it('ramps Coil up to 1.5×, loses 1♥ if Set 2 misses 3s chain, hits 1.15× on Set 2 & 2.0× on Set 3', () => {
    const chargeMs = T['viper.coilChargeMs'];
    expect(T['viper.coilMaxMult']).toBe(1.5);
    expect(T['viper.chainWindowMs']).toBe(3000);
    expect(T['viper.secondStrikeMult']).toBe(1.15);
    expect(T['viper.thirdStrikeMult']).toBe(2.0);

    let s: RunState = clearEvents({ ...startViper(), board: makeStructuredBoard() });
    expect(s.passive.viperCoilMult).toBe(1);

    // Waiting half of chargeMs ramps steadily midway; waiting full chargeMs + buffer caps at 1.50×
    s = tick(s, Math.round(chargeMs / 2));
    expect(s.passive.viperCoilMult).toBeGreaterThan(1.2);
    expect(s.passive.viperCoilMult).toBeLessThan(1.35);
    s = tick(s, chargeMs);
    expect(s.passive.viperCoilMult).toBe(1.5);

    // Set 1 consumes 1.50× Coil and arms 3.0s chain timer (step 1)
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(lastSetEntry(s)!.set?.multItems?.some(m => m.label === 'Coiled Ambush' && m.amount === 1.5)).toBe(true);
    expect(s.passive.viperCoilMult).toBe(1);
    expect(s.passive.viperFlurryStep).toBe(1);
    expect(s.passive.viperChainMsLeft).toBe(3000);
    expect(eventsOf(s, 'viper_strike').some(e => e.amount === 1)).toBe(true);

    // Branch A: Missing Set 2 within 3.0s triggers Overextend (−1♥)
    let missed = clearEvents(s);
    missed = tick(missed, 3250);
    expect(missed.hearts).toBe(4);
    expect(missed.passive.viperFlurryStep).toBe(0);
    expect(eventsOf(missed, 'viper_overextend')).toHaveLength(1);

    // Branch B: Set 2 within 3.0s hits 1.15× (Twin Fang), and Set 3 within 3.0s hits 2.00× (Triple Deathstrike)!
    let chained = clearEvents({ ...s, board: makeStructuredBoard() });
    chained = tick(chained, 1000); // 2s left
    chained = matchAndReplace(chained, [chained.board[3], chained.board[4], chained.board[5]]);
    expect(lastSetEntry(chained)!.set?.multItems?.some(m => m.label === 'Twin Fang' && m.amount === 1.15)).toBe(true);
    expect(chained.passive.viperFlurryStep).toBe(2);
    expect(chained.passive.viperChainMsLeft).toBe(3000);

    // Letting chain expire after Step 2 does NOT hurt!
    const safeAfter2 = tick(clearEvents(chained), 3500);
    expect(safeAfter2.hearts).toBe(5);
    expect(safeAfter2.passive.viperFlurryStep).toBe(0);

    // Landing Step 3 inside 3.0s unleashes ×2.00 Triple Deathstrike & cleanly closes chain
    chained = clearEvents({ ...chained, board: makeStructuredBoard() });
    chained = tick(chained, 1000);
    chained = matchAndReplace(chained, [chained.board[6], chained.board[7], chained.board[8]]);
    expect(lastSetEntry(chained)!.set?.multItems?.some(m => m.label === 'Triple Deathstrike' && m.amount === 2)).toBe(true);
    expect(chained.passive.viperFlurryStep).toBe(0);
    expect(chained.passive.viperChainMsLeft).toBe(0);
    expect(chained.hearts).toBe(5);
    expect(eventsOf(chained, 'viper_strike').some(e => e.amount === 3)).toBe(true);
  });

  it('safely disarms the 3s chain on foe KO / wave clear with zero heart loss', () => {
    let s: RunState = clearEvents({ ...startViper(2), board: makeStructuredBoard() });
    s = runReducer(s, {
      type: 'MATCH',
      cards: [s.board[0], s.board[1], s.board[2]],
      rewards: plainRewards([s.board[0], s.board[1], s.board[2]]),
    });
    expect(s.status).toBe('intermission');
    expect(s.passive.viperFlurryStep).toBe(0);
    expect(s.passive.viperChainMsLeft).toBe(0);

    s = runReducer(s, { type: 'NEXT_WAVE' });
    s = tick(s, 4000);
    expect(s.hearts).toBe(5);
    expect(eventsOf(s, 'viper_overextend')).toHaveLength(0);
  });
});

// ─── 8. March Hare ──────────────────────────────────────────────────────────

describe('8. March Hare (four_four_pocket)', () => {
  const T = PASSIVE_TUNING.four_four_pocket;
  const startHare = () =>
    startFight({
      save: { selectedFighter: 'March Hare' },
      level: testLevel({ rules: { timer: 90, hearts: 5 } }),
      features: ['hearts', 'gear'],
    });

  it('climbs Harmony 0→5 inside the 2.2s–4.4s Beat Pocket with Peak doubleNext, and resets with ×0.75 on Rush or Drag', () => {
    const flatPer = T['beat.flatPerStack'];
    const multPer = T['beat.multPerStack'];
    expect(T['beat.minMs']).toBe(2200);
    expect(T['beat.maxMs']).toBe(4400);
    expect(T['beat.offBeatMult']).toBe(0.75);

    let s: RunState = clearEvents({ ...startHare(), board: makeStructuredBoard() });
    expect(s.passive.hareHarmony).toBe(0);

    // Wave opener is always On-Beat (0 → 1)
    s = playSet(s);
    expect(s.passive.hareHarmony).toBe(1);
    expect(lastSetEntry(s)!.set?.flatItems?.some(f => f.label === 'On-Beat Harmony' && f.amount === flatPer)).toBe(true);
    expect(
      lastSetEntry(s)!.set?.multItems?.some(
        m => m.label === '4/4 Pocket' && Math.abs(m.amount - (1 + multPer)) < 0.001
      )
    ).toBe(true);

    // Climb 1 → 2 → 3 → 4 (Peak!) → 5 inside the 2.2s–4.4s Beat Pocket
    for (let target = 2; target <= 5; target++) {
      s = clearEvents({ ...s, board: makeStructuredBoard() });
      s = tick(s, 3000); // Dead center of [2200, 4400]
      s = playSet(s);
      expect(s.passive.hareHarmony).toBe(target);
      expect(
        lastSetEntry(s)!.set?.flatItems?.some(f => f.label === 'On-Beat Harmony' && f.amount === target * flatPer)
      ).toBe(true);
      expect(
        lastSetEntry(s)!.set?.multItems?.some(
          m => m.label === '4/4 Pocket' && Math.abs(m.amount - (1 + target * multPer)) < 0.001
        )
      ).toBe(true);
      if (target === 4) {
        expect(s.doubleNext).toBeGreaterThanOrEqual(1);
        expect(eventsOf(s, 'double_ready')).toHaveLength(1);
      }
    }

    // Rushing too early (< 2200ms) hits ×0.75 & resets Harmony to 0
    let rushed = clearEvents({ ...s, board: makeStructuredBoard() });
    rushed = tick(rushed, 1000);
    rushed = playSet(rushed);
    expect(rushed.passive.hareHarmony).toBe(0);
    expect(lastSetEntry(rushed)!.set?.multItems?.some(m => m.label === 'Rushed!' && m.amount === 0.75)).toBe(true);
    expect(eventsOf(rushed, 'beat_miss').some(e => e.text === 'Rushed!')).toBe(true);

    // Dragging too late (> 4400ms) hits ×0.75 & resets Harmony to 0
    let dragged = clearEvents({ ...s, board: makeStructuredBoard() });
    dragged = tick(dragged, 5000);
    dragged = playSet(dragged);
    expect(dragged.passive.hareHarmony).toBe(0);
    expect(lastSetEntry(dragged)!.set?.multItems?.some(m => m.label === 'Dragged!' && m.amount === 0.75)).toBe(true);
    expect(eventsOf(dragged, 'beat_miss').some(e => e.text === 'Dragged!')).toBe(true);
  });
});

// ─── 9. Monkey (Fighter #15 — Third-Card Crown) ─────────────────────────────

describe('9. Monkey (third_card_crown — Third-Card Crown)', () => {
  const T = PASSIVE_TUNING.third_card_crown;
  const startMonkey = (skillNodes: string[] = []) =>
    startFight({
      save: {
        selectedFighter: 'Monkey',
        ...(skillNodes.length > 0 ? { skillNodes: { Monkey: skillNodes } } : {}),
      },
      level: testLevel({ rules: { timer: 90, hearts: 5 } }),
      features: ['hearts', 'gear', 'coins'],
    });

  it('weights 1st & 2nd cards at 0.5× and 3rd card at 3× across card power, permanent slot power, Holo mult, and Gold coins, while isolating Echoes', () => {
    expect(T['monkey.earlyMult']).toBe(0.5);
    expect(T['monkey.thirdMult']).toBe(3);

    // 1) Plain [2, 2, 2] -> 1 + 1 + 6 = 8 (baseline 6, earlyDelta -2, thirdDelta +4)
    const plainBase = clearEvents({ ...startMonkey(), board: makeStructuredBoard() });
    const afterPlain = matchAndReplace(plainBase, [plainBase.board[0], plainBase.board[1], plainBase.board[2]]);
    expect(plainBase.foeHp - afterPlain.foeHp).toBe(8);
    expect(lastSetEntry(afterPlain)!.set?.flatItems?.some(f => f.label === '1st & 2nd Card (×0.5)' && f.amount === -2)).toBe(true);
    expect(lastSetEntry(afterPlain)!.set?.flatItems?.some(f => f.label === 'Third-Card Crown (×3)' && f.amount === 4)).toBe(true);

    // 2) Smart order [2, 2, 8] (+6 Power on 3rd) -> 1 + 1 + 24 = 26
    const smartBase = clearEvents({
      ...startMonkey(),
      board: makeStructuredBoard({ 2: { bonusPoints: 6 } }),
    });
    const afterSmart = matchAndReplace(smartBase, [smartBase.board[0], smartBase.board[1], smartBase.board[2]]);
    expect(smartBase.foeHp - afterSmart.foeHp).toBe(26);
    expect(eventsOf(afterSmart, 'monkey_crown')).toHaveLength(1);

    // 3) Bad order [8, 8, 2] (+6 Power on 1st & 2nd) -> 4 + 4 + 6 = 14
    const badBase = clearEvents({
      ...startMonkey(),
      board: makeStructuredBoard({ 0: { bonusPoints: 6 }, 1: { bonusPoints: 6 } }),
    });
    const afterBad = matchAndReplace(badBase, [badBase.board[0], badBase.board[1], badBase.board[2]]);
    expect(badBase.foeHp - afterBad.foeHp).toBe(14);

    // 4) Permanent Slot Power is weighted too! slotBonus[2] = 4 -> 3rd card val = 6 -> 1 + 1 + 18 = 20
    const slotBase = clearEvents({
      ...startMonkey(),
      board: makeStructuredBoard(),
      slotBonus: [0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    });
    const afterSlot = matchAndReplace(slotBase, [slotBase.board[0], slotBase.board[1], slotBase.board[2]]);
    expect(slotBase.foeHp - afterSlot.foeHp).toBe(20);

    // 5) Holo multiplier 0.5× / 0.5× / 3×: 1st Holo = 1.10× & flat 2+4=6 -> 3; 3rd Holo = 1.60× & flat 6 -> 18
    const holoBase = clearEvents({
      ...startMonkey(),
      board: makeStructuredBoard({ 0: { holo: true } }),
    });
    const holoFirst = matchAndReplace(holoBase, [holoBase.board[0], holoBase.board[1], holoBase.board[2]]);
    const holoThird = matchAndReplace(holoBase, [holoBase.board[1], holoBase.board[2], holoBase.board[0]]);
    // 1st Holo: base (3 + 1 + 6 = 10) × 1.10 = 11
    expect(holoBase.foeHp - holoFirst.foeHp).toBe(11);
    // 3rd Holo: base (1 + 1 + 18 = 20) × 1.60 = 32
    expect(holoBase.foeHp - holoThird.foeHp).toBe(32);

    // 6) Gold card coin weighting 0.5× / 0.5× / 3× (3 base coins + bonusMoney 4 -> +2 when 1st [5] vs +12 when 3rd [15]!)
    const goldBase = clearEvents({
      ...startMonkey(),
      board: makeStructuredBoard({ 0: { bonusMoney: 4 } }),
    });
    const goldCards1 = [goldBase.board[0], goldBase.board[1], goldBase.board[2]];
    const goldFirst = runReducer(goldBase, {
      type: 'MATCH',
      cards: goldCards1,
      rewards: goldCards1.map(baseCardReward),
    });
    const goldCards3 = [goldBase.board[1], goldBase.board[2], goldBase.board[0]];
    const goldThird = runReducer(goldBase, {
      type: 'MATCH',
      cards: goldCards3,
      rewards: goldCards3.map(baseCardReward),
    });
    expect(goldFirst.coins - goldBase.coins).toBe(5);
    expect(goldThird.coins - goldBase.coins).toBe(15);

    // 7) Strict Echo isolation: Echo Match stays completely neutral (no 0.5×/3× weighting)
    let echoRun: RunState = withWeapons(
      clearEvents({ ...startMonkey(), board: makeStructuredBoard() }),
      relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'autoSet' }] }], undefined, 'monkey-echo-test')
    );
    const hpBeforeEcho = echoRun.foeHp;
    echoRun = matchAndReplace(echoRun, [echoRun.board[0], echoRun.board[1], echoRun.board[2]]);
    expect(echoRun.fightMetrics.echoes).toBe(1);
    expect(eventsOf(echoRun, 'monkey_crown')).toHaveLength(0);
    // Manual plain Set [2,2,2] = 8 + neutral plain Echo Set [2,2,2] = 6 -> exact total 14 (NOT 8 + 8 = 16!)
    expect(hpBeforeEcho - echoRun.foeHp).toBe(14);
  });

  it('fires focalCardTagged on 3rd card, supports thirdInstaCrack, thirdSlotPaint, thirdEchoOnce, Glass Crown, and 28-node skill web + 4 archetypes', () => {
    // 1) focalCardTagged ('monkey-b1-3': ×1.30 when Holo is picked 3rd, NOT when picked 1st)
    const focalBase = clearEvents({
      ...startMonkey(['monkey-b1-3']),
      board: makeStructuredBoard({ 0: { holo: true } }),
    });
    const focal1 = matchAndReplace(focalBase, [focalBase.board[0], focalBase.board[1], focalBase.board[2]]);
    const focal3 = matchAndReplace(focalBase, [focalBase.board[1], focalBase.board[2], focalBase.board[0]]);
    expect(Boolean(lastSetEntry(focal1)!.set?.multItems?.some(m => Math.abs(m.amount - 1.3) < 0.001))).toBe(false);
    expect(lastSetEntry(focal3)!.set?.multItems?.some(m => Math.abs(m.amount - 1.3) < 0.001)).toBe(true);

    // 2) monkey.thirdInstaCrack ('monkey-b5-1'): Sticky 3rd card cracks immediately (wasSticky, replaced), 1st stays alive
    const stickyBase = clearEvents({
      ...startMonkey(['monkey-b5-1']),
      board: makeStructuredBoard({ 0: { health: 2 } }),
    });
    const sticky1 = matchAndReplace(stickyBase, [stickyBase.board[0], stickyBase.board[1], stickyBase.board[2]]);
    expect(sticky1.board[0].id).toBe('c0');
    expect(sticky1.board[0].wasSticky).toBe(true);
    expect(sticky1.board[0].health).toBeUndefined();
    const sticky3 = matchAndReplace(stickyBase, [stickyBase.board[1], stickyBase.board[2], stickyBase.board[0]]);
    expect(sticky3.board[0].id).not.toBe('c0'); // cracked instantly & replaced!

    // 3) monkey.thirdSlotPaint ('monkey-x-3'): special 3rd card stamps +2 permanent Slot Power onto slot 2
    const paintBase = clearEvents({
      ...startMonkey(['monkey-x-3']),
      board: makeStructuredBoard({ 2: { bonusPoints: 4 } }),
    });
    const afterPaint = matchAndReplace(paintBase, [paintBase.board[0], paintBase.board[1], paintBase.board[2]]);
    expect(afterPaint.slotBonus?.[2]).toBe(2);

    // 4) monkey.thirdEchoOnce ('monkey-x-4'): Holo/Marked/Sticky/Hazard 3rd triggers 1 Echo/wave (not 2nd)
    let encore = clearEvents({
      ...startMonkey(['monkey-x-4']),
      board: makeStructuredBoard({ 2: { holo: true } }),
    });
    encore = matchAndReplace(encore, [encore.board[0], encore.board[1], encore.board[2]]);
    expect(encore.fightMetrics.echoes).toBe(1);
    encore = clearEvents({ ...encore, board: makeStructuredBoard({ 2: { holo: true } }) });
    encore = matchAndReplace(encore, [encore.board[0], encore.board[1], encore.board[2]]);
    expect(encore.fightMetrics.echoes).toBe(1); // capped at once per wave!

    // 5) monkey-glass-1 (Glass Crown): maxHearts=1, 4.5× 3rd card value, and ×1.50 on special 3rd card
    const glassBase = clearEvents({
      ...startMonkey(['monkey-glass-1']),
      board: makeStructuredBoard({ 2: { bonusPoints: 6 } }), // val = 8 -> 4.5× = 36; early = 1 + 1 -> 38 × 1.5 = 57
    });
    expect(glassBase.maxHearts).toBe(1);
    expect(glassBase.hearts).toBe(1);
    const afterGlass = matchAndReplace(glassBase, [glassBase.board[0], glassBase.board[1], glassBase.board[2]]);
    expect(lastSetEntry(afterGlass)!.set?.flatItems?.some(f => f.label === 'Third-Card Crown (×4.5)' && f.amount === 28)).toBe(true);
    expect(lastSetEntry(afterGlass)!.set?.multItems?.some(m => m.label === 'Glass Crown' && m.amount === 1.5)).toBe(true);
    expect(glassBase.foeHp - afterGlass.foeHp).toBe(57);

    // 6) Skill tree structure & FIGHTER_ARCHETYPES['Monkey'] (28 nodes, 4 archetypes covering 28/28)
    const tree = skillTreeOf('Monkey');
    expect(tree).toHaveLength(28);
    expect(FIGHTER_ARCHETYPES.Monkey).toHaveLength(4);
    const archs = archetypesOf('Monkey');
    expect(archs).toHaveLength(4);
    expect(archs.some(a => a.id === 'glass-1hp')).toBe(true);
    const covered = new Set(archs.flatMap(a => a.nodeIds));
    for (const n of tree) expect(covered.has(n.id)).toBe(true);
  });
});

// ─── 10. Cross-System 15-Fighter Integrity ──────────────────────────────────

describe('10. 15-Fighter Cross-System Integrity (Map Keys, Migration, Co-Op, Rigs, 9 Skill Webs)', () => {
  it('places Golden Rescue Keys key-6..key-14 across Worlds 3–5 matching all 9 single-root fighters 1:1 before 5-5 Boss', () => {
    expect(FIGHTERS).toHaveLength(15);
    expect(STARTING_FIGHTERS).toEqual(['Orange Tabby']);
    expect(RESCUABLE_FIGHTERS).toHaveLength(14);
    expect(MAP_KEYS).toHaveLength(14);

    const lateKeys = MAP_KEYS.slice(5);
    expect(lateKeys.map(k => k.id)).toEqual([
      'key-6',
      'key-7',
      'key-8',
      'key-9',
      'key-10',
      'key-11',
      'key-12',
      'key-14',
      'key-13',
    ]);
    expect(lateKeys.map(k => k.defaultFighter)).toEqual([
      'Cairn Turtle',
      'Ember Tiger',
      'Plump Pig',
      'Bandit Raccoon',
      'Crafty Platypus',
      'Chill Capybara',
      'Sleepy Sloth',
      'Monkey',
      'March Hare',
    ]);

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
    expect(migrateCharacterName('Badger')).toBe('Panda');
    expect(migrateCharacterName('Pelican')).toBe('Axolotl');
    expect(migrateCharacterName('Cinder Drake')).toBe('Ember Tiger');
    expect(migrateCharacterName('Prism Frog')).toBe('Plump Pig');
    expect(migrateCharacterName('Mimic Octopus')).toBe('Crafty Platypus');
    expect(migrateCharacterName('Storm Jellyfish')).toBe('Chill Capybara');
    expect(migrateCharacterName('Snap Viper')).toBe('Sleepy Sloth');
    expect(normalizeCoopFighterName('Cinder Drake')).toBe('Ember Tiger');
    expect(normalizeCoopFighterName('Prism Frog')).toBe('Plump Pig');
    expect(normalizeCoopFighterName('Mimic Octopus')).toBe('Crafty Platypus');
    expect(normalizeCoopFighterName('Storm Jellyfish')).toBe('Chill Capybara');
    expect(normalizeCoopFighterName('Snap Viper')).toBe('Sleepy Sloth');
    expect(migrateFighterList(['Badger', 'Cinder Drake', 'Prism Frog', ...SINGLE_ROOT_FIGHTERS])).toEqual([
      'Panda',
      'Ember Tiger',
      'Plump Pig',
      ...SINGLE_ROOT_FIGHTERS.filter(n => n !== 'Ember Tiger' && n !== 'Plump Pig'),
    ]);
    expect(migrateClaimedMapKeys({ 'key-6': 'Cairn Turtle', 'key-14': 'Monkey', 'key-13': 'March Hare' })).toEqual({
      'key-6': 'Cairn Turtle',
      'key-14': 'Monkey',
      'key-13': 'March Hare',
    });

    // Co-Op wire allowlist contains all 15 canonical fighters and validates UPDATE_LOBBY payloads for all 9 single-root fighters
    expect(COOP_FIGHTER_NAMES).toHaveLength(15);
    expect(new Set(COOP_FIGHTER_NAMES)).toEqual(new Set(allNames));
    for (const fighter of SINGLE_ROOT_FIGHTERS) {
      expect(isCoopFighterName(fighter)).toBe(true);
      expect(normalizeCoopFighterName(fighter)).toBe(fighter);
      const msg = parseClientMessage({
        type: 'UPDATE_LOBBY',
        fighter,
      });
      expect(msg).not.toBeNull();
      expect(msg?.type === 'UPDATE_LOBBY' && msg.fighter).toBe(fighter);
    }
  });

  it('validates all 15 Mashimaro 16-bone skeletal rigs with zero socket errors', () => {
    expect(CHARACTERS).toHaveLength(15);
    expect(RIG_CHARACTER_IDS).toHaveLength(15);
    for (const rig of CHARACTERS) {
      expect(CHARACTERS_BY_ID[rig.id]).toBe(rig);
      expect(CHARACTER_NAME_TO_RIG_ID[rig.name]).toBe(rig.id);
      expect(RIG_ID_TO_CHARACTER_NAME[rig.id]).toBe(rig.name);
      const res = validateCharacterSockets(rig);
      expect({ id: rig.id, errors: res.errors }).toEqual({ id: rig.id, errors: [] });
      expect(res.valid).toBe(true);
    }
  });

  it('enforces 9 24-node 6-branch skill web invariants (TREE_BUDGET, ACTIVE_TREE_CAP, SEALED_AT, 2 exclusivePairs, 0 lasers, 30/30 SYNERGY_ATTR_IDS)', () => {
    for (const fighter of SINGLE_ROOT_FIGHTERS) {
      const nodes = skillTreeOf(fighter);
      const roots = skillTreeRoots(fighter);
      expect(roots).toHaveLength(1);
      // 24 core nodes + 3 mutually-exclusive late-tree passives (scale-1..3) + 1 additive 1-HP Glass Cannon keystone = 28
      expect(nodes).toHaveLength(28);
      expect(nodes.filter(n => n.scalingPassiveId)).toHaveLength(3);
      expect(nodes.reduce((sum, n) => sum + n.cost, 0)).toBe(TREE_BUDGET);
      expect(ACTIVE_TREE_CAP).toBe(Math.round(TREE_BUDGET * 0.65));

      const sealed = nodes.filter(n => n.requires);
      expect(sealed).toHaveLength(1);
      expect(sealed[0].id).toMatch(/-cap-1$/);
      expect(sealed[0].requires).toEqual({ starsEarned: SEALED_AT });

      // Exactly 2 mutually exclusive choice pairs (4 nodes, symmetric pointers)
      const exclusives = nodes.filter(n => n.exclusiveWith);
      expect(exclusives).toHaveLength(4);
      for (const n of exclusives) {
        const partner = nodes.find(x => x.id === n.exclusiveWith);
        expect(partner?.exclusiveWith).toBe(n.id);
      }
    }

    // Zero `{ do: 'laser' }` effects across ALL fighter skill trees ([GP-13])
    const laserEffectNodes = SKILL_NODES.filter(n =>
      (n.rules ?? []).some(r => r.effects.some(e => e.do === 'laser'))
    );
    expect(laserEffectNodes).toEqual([]);

    // 31/31 SYNERGY_ATTR_IDS registry health + mechanical representation across the 8 new skill webs
    expect(SYNERGY_ATTR_IDS).toHaveLength(31);
    const audit = auditSynergyGraph();
    expect(audit.passingNodes).toBe(31);
    expect(audit.totalNodes).toBe(31);
    expect(audit.honestyIssues).toEqual([]);

    const touched = new Set<SynergyAttrId>();
    const colorMap: Record<Color, SynergyAttrId> = {
      red: 'color_orange',
      green: 'color_blue',
      purple: 'color_pink',
    };
    const shapeMap: Record<Shape, SynergyAttrId> = {
      oval: 'shape_circle',
      diamond: 'shape_triangle',
      squiggle: 'shape_bolt',
    };
    const newNodes = SINGLE_ROOT_FIGHTERS.flatMap(f => skillTreeOf(f));
    for (const node of newNodes) {
      for (const r of node.rules ?? []) {
        const tr = r.trigger;
        if (tr.on === 'weapon') {
          if (tr.kind === 'explosion' || tr.kind === 'laser' || tr.kind === 'ricochet') touched.add('destruction');
          if (tr.kind === 'fire') touched.add('burn');
          if (tr.kind === 'echo') touched.add('echoes');
          if (tr.kind === 'heal') touched.add('vitality');
          if (tr.kind === 'coin') touched.add('coins');
          if (tr.kind === 'time') touched.add('time');
          if (tr.kind === 'hint') touched.add('hints');
          if (tr.kind === 'grace') touched.add('graces');
          if (tr.kind === 'growth') touched.add('field_size');
        }
        if (tr.on === 'stickyBroken' || tr.on === 'cairnChiseled' || tr.on === 'cairnShattered') {
          touched.add('sticky');
          touched.add('marks');
        }
        if (tr.on === 'markedMatched') touched.add('marks');
        if (tr.on === 'cardBurned' || tr.on === 'emberDevoured') touched.add('burn');
        if (tr.on === 'parry') touched.add('parries');
        if (tr.on === 'rainbow' || tr.on === 'ladderClimb') touched.add('prism');
        if (tr.on === 'trapDefused') touched.add('hazards');
        if (tr.on === 'shieldBlocked') touched.add('shields');
        if (tr.on === 'hintUsed') touched.add('hints');
        if (tr.on === 'graceUsed' || tr.on === 'contrabandSet') touched.add('graces');
        if (tr.on === 'healed' || tr.on === 'hurt') touched.add('vitality');

        for (const cond of r.when ?? []) {
          if (cond.kind === 'traitMatch') {
            const m = cond.match;
            if ('color' in m) touched.add(colorMap[m.color]);
            if ('shape' in m) touched.add(shapeMap[m.shape]);
            if ('allDiffShape' in m && m.allDiffShape) {
              touched.add('shape_circle');
              touched.add('shape_triangle');
              touched.add('shape_bolt');
            }
            if ('number' in m && m.number === 'same') touched.add('number_same');
            if ('number' in m && m.number === 'diff') touched.add('number_diff');
          }
          if (cond.kind === 'shadingActive') touched.add('shading');
          if (cond.kind === 'comboAtLeast') touched.add('streaks');
          if (cond.kind === 'pureColorOrShapeSet') {
            touched.add('color_orange');
            touched.add('color_blue');
            touched.add('color_pink');
            touched.add('shape_circle');
            touched.add('shape_triangle');
            touched.add('shape_bolt');
          }
        }

        for (const eff of r.effects) {
          if (eff.do === 'explode' || eff.do === 'ricochet') touched.add('destruction');
          if (eff.do === 'cleanse') touched.add('board_wipe');
          if (eff.do === 'growBoard') touched.add('field_size');
          if (eff.do === 'empowerBoard' || eff.do === 'empowerSlots') touched.add('board_power');
          if (eff.do === 'makeSticky' || eff.do === 'chiselCairns') touched.add('sticky');
          if (eff.do === 'markCard') touched.add('marks');
          if (eff.do === 'ignite' || eff.do === 'igniteEmbers' || eff.do === 'freezeEmbers') touched.add('burn');
          if (eff.do === 'link' || eff.do === 'snapAllLinks') touched.add('links');
          if (eff.do === 'convert' && eff.to === 'holo') touched.add('holo');
          if (eff.do === 'convert' && eff.to === 'power') touched.add('board_power');
          if (eff.do === 'convert' && eff.to === 'gold') touched.add('coins');
          if (eff.do === 'autoSet' || eff.do === 'doubleNext') touched.add('echoes');
          if (
            eff.do === 'time' ||
            eff.do === 'freeze' ||
            eff.do === 'extendEvolutions' ||
            eff.do === 'extendStorm' ||
            eff.do === 'extendViperChain'
          ) {
            touched.add('time');
          }
          if (eff.do === 'cleanseOneHazard') touched.add('hazards');
          if (eff.do === 'coins') touched.add('coins');
          if (eff.do === 'grace') touched.add('graces');
          if (eff.do === 'shield') touched.add('shields');
          if (eff.do === 'hint') touched.add('hints');
          if (eff.do === 'heal') touched.add('vitality');
          if (eff.do === 'emptyHeart') touched.add('max_hearts');
          if (eff.do === 'comboStep') touched.add('streaks');
          if (eff.do === 'triggerShading') touched.add('shading');
          if (eff.do === 'chargeEvolutions' || eff.do === 'extendEvolutions' || eff.do === 'bumpEvoCounter') {
            touched.add('evolutions');
          }
        }
      }
      const mods = node.modifiers;
      if (mods?.conditionalDamage || mods?.conditionalMultiplier) {
        for (const entry of [...(mods.conditionalDamage ?? []), ...(mods.conditionalMultiplier ?? [])]) {
          for (const cond of entry.when) {
            if (cond.kind === 'shadingActive') touched.add('shading');
            if (cond.kind === 'pureColorOrShapeSet') {
              touched.add('color_orange');
              touched.add('color_blue');
              touched.add('color_pink');
              touched.add('shape_circle');
              touched.add('shape_triangle');
              touched.add('shape_bolt');
            }
          }
        }
      }
      if (mods?.holoChance) touched.add('holo');
      if (mods?.rainbowMultiplierBonus) touched.add('prism');
    }

    const missing = SYNERGY_ATTR_IDS.filter(id => !touched.has(id));
    expect(missing).toEqual([]);
  });
});
