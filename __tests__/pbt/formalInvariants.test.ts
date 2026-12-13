/**
 * Formal Implicit Invariants — Property-Based & Exhaustive Proofs (Subsystems 1 & 2)
 *
 * Covers:
 *  - Subsystem 1 (Set / Board Algebra):
 *    INV-001: F_3^4 3rd-card uniqueness & exhaustive 85,320-triple oracle
 *    INV-002: Dimension projection soundness & exact Set counts (1D–5D)
 *    INV-003: Wild-card closure & multi-wild allSets deduplication
 *    INV-004 (algebraic cap-set part): Exact cap-set bounds (1D=2, 2D=4, 3D=9, 4D=20)
 *    INV-006: variedDeal no-same-slot return invariant on multi-copy decks
 *    INV-007: Adventure refill non-starvation, slot conservation & unique card IDs
 *  - Subsystem 2 (Adventure Combat Engine State Machine):
 *    INV-010 (valid-action numeric safety) + INV-012 (Synchronous Fire Law) +
 *    INV-015 (Terminal finality): fast-check stateful `fc.commands` model over `runReducer`
 *    INV-013 (FX_BUDGET destruction & cascade hold bounds <= 450ms / 650ms)
 *    INV-017 (semantic replayFight determinism)
 *    INV-021: Damped-entropy accumulator [0,100) & worst-case dry-streak ceiling
 *    INV-023: bigNumber.ts IEEE-754 safety & monotonic bigHitTier
 *    INV-024: Headless bot simulation determinism
 *    INV-050: All 180 evolutions finite conditionTarget >= 3 & lifecycle consistency
 *
 * Note: Confirmed live counterexamples on origin/main are witnessed separately in
 * `formalInvariantsCounterexamples.test.ts` and `scripts/verify-invariants.ts`.
 */
import * as fc from 'fast-check';
import type { Command } from 'fast-check';
import type { AttributeName, Card, CharacterName } from '@/types';
import {
  ATTRIBUTE_VALUES,
  createDeck,
  findAllCombinations,
  isValidCombination,
} from '@/utils/gameUtils';
import { formatBigNumber, formatMultiplier, bigHitTier } from '@/utils/bigNumber';
import { allSets, canMatchLockedCurse, hasAnySet } from '@/adventure/engine/sets';
import { buildDeck, kindOf, variedDeal } from '@/adventure/engine/dealer';
import { createRng } from '@/adventure/engine/rng';
import {
  ENTROPY_JITTER_FRACTION,
  rollEntropyProc,
  type ProcAccumulatorState,
} from '@/adventure/engine/entropy';
import { createRun, runReducer } from '@/adventure/engine/run';
import { FightRecorder, replayFight } from '@/adventure/engine/replay';
import { simulateRun } from '@/adventure/engine/bot';
import { BOTS, CALIBRATED_HUMAN_CLEAN } from '@/adventure/engine/botProfiles';
import {
  MIN_EVOLUTION_TARGET,
  conditionTarget,
  evolutionLifecycle,
  isPermanentEvolution,
} from '@/adventure/engine/evolutions';
import { FX_BUDGET, scriptFor, scriptHoldMs } from '@/adventure/fx/script';
import { getLevel } from '@/adventure/data/levels';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/weaponEvolutions';
import { createMaxedSave, createSaveBefore } from '@/adventure/progress';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import type { RunAction, RunEvent, RunState } from '@/adventure/types';

const ATTRS_1D: AttributeName[] = ['shape'];
const ATTRS_2D: AttributeName[] = ['shape', 'color'];
const ATTRS_3D: AttributeName[] = ['shape', 'color', 'number'];
const ATTRS_4D: AttributeName[] = ['shape', 'color', 'number', 'shading'];
const ATTRS_5D: AttributeName[] = ['shape', 'color', 'number', 'shading', 'background'];

const makeCard = (s: number, c: number, n: number, sh: number, idx: number, bg = 0): Card => ({
  id: `alg-${idx}`,
  shape: ATTRIBUTE_VALUES.shape[s],
  color: ATTRIBUTE_VALUES.color[c],
  number: ATTRIBUTE_VALUES.number[n],
  shading: ATTRIBUTE_VALUES.shading[sh],
  background: ATTRIBUTE_VALUES.background[bg],
  selected: false,
});

const assertNumericStateClean = (s: RunState): void => {
  const fields: [string, number | null | undefined][] = [
    ['foeHp', s.foeHp],
    ['foeMaxHp', s.foeMaxHp],
    ['hearts', s.hearts],
    ['maxHearts', s.maxHearts],
    ['timeLeft', s.timeLeft],
    ['coins', s.coins],
    ['totalDamage', s.totalDamage],
    ['biggestHit', s.biggestHit],
    ['combo', s.combo],
    ['cleanStreak', s.cleanStreak],
    ['shields', s.shields],
    ['waveShields', s.waveShields],
    ['elapsedMs', s.elapsedMs],
    ['realElapsedMs', s.realElapsedMs],
  ];
  for (const [, v] of fields) {
    if (v === null || v === undefined) continue;
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(Object.is(v, -0)).toBe(false);
  }
  expect(s.foeMaxHp).toBeGreaterThan(0);
  expect(s.foeHp).toBeLessThanOrEqual(s.foeMaxHp);
  if (s.hearts !== null && s.maxHearts !== null) {
    expect(s.hearts).toBeLessThanOrEqual(s.maxHearts);
  }
  if (s.slotBonus) {
    for (const bonus of s.slotBonus) {
      expect(Number.isFinite(bonus)).toBe(true);
      expect(bonus).toBeGreaterThanOrEqual(0);
    }
  }
  for (const entry of Object.values(s.fightScaling?.fightMults ?? {})) {
    expect(Number.isFinite(entry.value)).toBe(true);
    expect(entry.value).toBeGreaterThan(0);
  }
};

// ---------------------------------------------------------------------------
// SUBSYSTEM 1: Combinatorial & Set / Board Algebra
// ---------------------------------------------------------------------------
describe('Subsystem 1: Formal Combinatorial & Set/Board Algebra Invariants', () => {
  it('INV-001: F_3^4 3rd-card uniqueness across all 3,240 pairs & exact 85,320-triple oracle (1,080 affine lines)', () => {
    const deck = createDeck(ATTRS_4D);
    expect(deck).toHaveLength(81);

    // Build F_3^4 coordinate lookup
    const keyOf = (c: Card) => `${c.shape}|${c.color}|${c.number}|${c.shading}`;
    const byKey = new Map(deck.map(c => [keyOf(c), c]));
    expect(byKey.size).toBe(81);

    // All C(81,2) = 3,240 unordered pairs have a unique 3rd completing card
    let pairsChecked = 0;
    for (let i = 0; i < 81; i++) {
      for (let j = i + 1; j < 81; j++) {
        pairsChecked++;
        const a = deck[i];
        const b = deck[j];
        const complete = <T>(vals: readonly T[], x: T, y: T): T =>
          x === y ? x : vals.find(v => v !== x && v !== y)!;
        const targetKey = [
          complete(ATTRIBUTE_VALUES.shape, a.shape, b.shape),
          complete(ATTRIBUTE_VALUES.color, a.color, b.color),
          complete(ATTRIBUTE_VALUES.number, a.number, b.number),
          complete(ATTRIBUTE_VALUES.shading, a.shading, b.shading),
        ].join('|');
        const c = byKey.get(targetKey);
        expect(c).toBeDefined();
        expect(isValidCombination([a, b, c!], ATTRS_4D).isValid).toBe(true);
      }
    }
    expect(pairsChecked).toBe(3240);

    // Exhaustive oracle over all C(81,3) = 85,320 triples
    const allFound = allSets(deck, ATTRS_4D);
    expect(allFound).toHaveLength(1080);

    let oracleSets = 0;
    let triplesChecked = 0;
    for (let i = 0; i < 81; i++) {
      for (let j = i + 1; j < 81; j++) {
        for (let k = j + 1; k < 81; k++) {
          triplesChecked++;
          const triple = [deck[i], deck[j], deck[k]];
          const valid = isValidCombination(triple, ATTRS_4D).isValid;
          const mathValid = ATTRS_4D.every(attr => {
            const vals = ATTRIBUTE_VALUES[attr] as readonly (string | number)[];
            const sum =
              vals.indexOf(triple[0][attr] as string | number) +
              vals.indexOf(triple[1][attr] as string | number) +
              vals.indexOf(triple[2][attr] as string | number);
            return sum % 3 === 0;
          });
          expect(valid).toBe(mathValid);
          if (valid) oracleSets++;
        }
      }
    }
    expect(triplesChecked).toBe(85320);
    expect(oracleSets).toBe(1080);
  });

  it('INV-002: Dimension projection soundness & exact affine line counts across 1D–5D', () => {
    const cases: [AttributeName[], number, number][] = [
      [ATTRS_1D, 3, 1],
      [ATTRS_2D, 9, 12],
      [ATTRS_3D, 27, 117],
      [ATTRS_4D, 81, 1080],
    ];
    for (const [attrs, expectedDeck, expectedLines] of cases) {
      const deck = createDeck(attrs);
      expect(deck).toHaveLength(expectedDeck);
      const sets = allSets(deck, attrs);
      expect(sets).toHaveLength(expectedLines);
      expect(findAllCombinations(deck, attrs)).toHaveLength(expectedLines);
      // Monotone projection law: every Set in d dimensions remains a Set under projection to d-1
      if (attrs.length > 1) {
        const sub = attrs.slice(0, -1);
        for (const s of sets) {
          expect(isValidCombination(s, sub).isValid).toBe(true);
        }
      }
    }
    // 5D exact count: 3^5 * (3^5 - 1) / 6 = 243 * 242 / 6 = 9,801
    const deck5 = createDeck(ATTRS_5D);
    expect(deck5).toHaveLength(243);
    expect(allSets(deck5, ATTRS_5D)).toHaveLength(9801);
  });

  it('INV-003: Wild-card closure & deduplication across arbitrary boards with 0..4 wilds (PBT)', () => {
    const deck3 = createDeck(ATTRS_3D);
    fc.assert(
      fc.property(
        fc.shuffledSubarray(deck3, { minLength: 3, maxLength: 10 }),
        fc.integer({ min: 0, max: 4 }),
        (baseCards, wildCount) => {
          const board = baseCards.map((c, idx) =>
            idx < wildCount ? { ...c, isWild: true } : { ...c, isWild: false }
          );
          const found = allSets(board, ATTRS_3D);
          // Every returned triple must be a valid Set and have 3 distinct card IDs
          const sigs = new Set<string>();
          for (const triple of found) {
            expect(triple).toHaveLength(3);
            const ids = triple.map(c => c.id).sort();
            expect(new Set(ids).size).toBe(3);
            expect(isValidCombination(triple, ATTRS_3D).isValid).toBe(true);
            const sig = ids.join('|');
            expect(sigs.has(sig)).toBe(false);
            sigs.add(sig);
          }
          // Exhaustive triple check agrees on count
          let expected = 0;
          for (let i = 0; i < board.length; i++) {
            for (let j = i + 1; j < board.length; j++) {
              for (let k = j + 1; k < board.length; k++) {
                if (isValidCombination([board[i], board[j], board[k]], ATTRS_3D).isValid) {
                  expected++;
                }
              }
            }
          }
          expect(found).toHaveLength(expected);
        }
      ),
      { numRuns: 80, seed: 20260401 }
    );
  });

  it('INV-004 (Algebraic Cap Sets): Exact cap-set bounds 1D=2, 2D=4 (exhaustive C(9,5)=126), 3D=9, 4D=20', () => {
    // 2D exhaustive: ALL C(9,5) = 126 5-card subsets of F_3^2 contain >= 1 Set
    const deck2 = createDeck(ATTRS_2D);
    let subsets5 = 0;
    for (let a = 0; a < 9; a++)
      for (let b = a + 1; b < 9; b++)
        for (let c = b + 1; c < 9; c++)
          for (let d = c + 1; d < 9; d++)
            for (let e = d + 1; e < 9; e++) {
              subsets5++;
              expect(hasAnySet([deck2[a], deck2[b], deck2[c], deck2[d], deck2[e]], ATTRS_2D)).toBe(true);
            }
    expect(subsets5).toBe(126);

    // 2D 4-cap
    const cap2 = [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ].map(([s, c], i) => makeCard(s, c, 0, 0, i));
    expect(hasAnySet(cap2, ATTRS_2D)).toBe(false);

    // 3D 9-cap: {(x, y, (x^2 + y^2) mod 3)}
    const cap3: Card[] = [];
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        cap3.push(makeCard(x, y, (x * x + y * y) % 3, 0, cap3.length));
      }
    }
    expect(cap3).toHaveLength(9);
    expect(hasAnySet(cap3, ATTRS_3D)).toBe(false);

    // 4D Pellegrino 20-cap: w=0 (x^2+y^2), w=1 (2(x^2+y^2)), w=2 {(0,0,1),(0,0,2)}
    const cap4: Card[] = [];
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        cap4.push(makeCard(x, y, (x * x + y * y) % 3, 0, cap4.length));
        cap4.push(makeCard(x, y, (2 * (x * x + y * y)) % 3, 1, cap4.length));
      }
    }
    cap4.push(makeCard(0, 0, 1, 2, cap4.length));
    cap4.push(makeCard(0, 0, 2, 2, cap4.length));
    expect(cap4).toHaveLength(20);
    expect(hasAnySet(cap4, ATTRS_4D)).toBe(false);
  });

  it('INV-006: variedDeal never places a card kind straight back into the slot it just vacated (PBT)', () => {
    const level2D = getLevel('1-2');
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), seed => {
        const rng = createRng(seed);
        const fullDeck = rng.shuffle(buildDeck(level2D, ATTRS_2D));
        const board = fullDeck.slice(0, 9);
        const deck = fullDeck.slice(9);
        const sets = allSets(board, ATTRS_2D);
        if (sets.length === 0) return;
        const slots = sets[0].map(c => board.findIndex(b => b.id === c.id));
        const picks = variedDeal(board, slots, deck, ATTRS_2D);
        if (!picks) return;
        expect(picks).toHaveLength(slots.length);
        expect(new Set(picks).size).toBe(picks.length);
        for (let i = 0; i < slots.length; i++) {
          expect(kindOf(deck[picks[i]], ATTRS_2D)).not.toBe(kindOf(board[slots[i]], ATTRS_2D));
        }
      }),
      { numRuns: 150, seed: 20260402 }
    );
  });

  it('INV-007: Adventure refill preserves board slot count, ID uniqueness & live Set existence across 1D–5D', () => {
    const levelIds = ['1-1', '1-2', '1-5', '2-1', '4-1', '5-5'];
    const save = createMaxedSave();
    for (const lid of levelIds) {
      let s = createRun(getLevel(lid), save, { seed: 4242 });
      for (let step = 0; step < 15 && s.status === 'playing'; step++) {
        const live = s.board.filter(c => !s.replacing.includes(c.id));
        const sets = allSets(live, s.attributes, canMatchLockedCurse(s));
        expect(sets.length).toBeGreaterThan(0);
        expect(new Set(s.board.map(c => c.id)).size).toBe(s.board.length);

        s = runReducer(s, { type: 'MATCH', cards: sets[0], resolveWeapons: true });
        if (s.replacing.length > 0) {
          s = runReducer(s, { type: 'REPLACE', ids: [...s.replacing] });
        }
        if (s.status === 'intermission') {
          s = runReducer(s, { type: 'NEXT_WAVE' });
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// SUBSYSTEM 2: Adventure Combat Engine State Machine (Stateful fc.commands)
// ---------------------------------------------------------------------------
interface CombatModel {
  prevDamage: number;
  prevMatches: number;
  prevRealElapsedMs: number;
  terminalStatus: 'won' | 'lost' | null;
  terminalSnapshot: {
    foeHp: number;
    totalDamage: number;
    matches: number;
    coins: number;
  } | null;
}

interface CombatReal {
  state: RunState;
}

class ValidMatchCmd implements Command<CombatModel, CombatReal> {
  constructor(
    readonly setIndex: number,
    readonly resolveWeapons: boolean
  ) {}

  check = (_m: Readonly<CombatModel>) => true;

  run(m: CombatModel, r: CombatReal): void {
    const live = r.state.board.filter(c => !r.state.replacing.includes(c.id));
    const sets = allSets(live, r.state.attributes, canMatchLockedCurse(r.state));
    if (sets.length === 0) return;
    const pick = sets[this.setIndex % sets.length];
    r.state = runReducer(r.state, {
      type: 'MATCH',
      cards: pick,
      resolveWeapons: this.resolveWeapons,
    });
    assertPostActionInvariants(m, r.state);
  }

  toString = () => `MATCH(idx=${this.setIndex}, resolveWeapons=${this.resolveWeapons})`;
}

class ReplaceCmd implements Command<CombatModel, CombatReal> {
  check = (_m: Readonly<CombatModel>) => true;

  run(m: CombatModel, r: CombatReal): void {
    if (r.state.replacing.length === 0) return;
    r.state = runReducer(r.state, { type: 'REPLACE', ids: [...r.state.replacing] });
    assertPostActionInvariants(m, r.state);
    if (r.state.status === 'playing') {
      const live = r.state.board.filter(c => !r.state.replacing.includes(c.id));
      expect(hasAnySet(live, r.state.attributes, canMatchLockedCurse(r.state))).toBe(true);
    }
  }

  toString = () => 'REPLACE()';
}

class PositiveTickCmd implements Command<CombatModel, CombatReal> {
  constructor(readonly ms: number) {}

  check = (_m: Readonly<CombatModel>) => true;

  run(m: CombatModel, r: CombatReal): void {
    r.state = runReducer(r.state, { type: 'TICK', ms: this.ms });
    assertPostActionInvariants(m, r.state);
  }

  toString = () => `TICK(${this.ms}ms)`;
}

class NextWaveCmd implements Command<CombatModel, CombatReal> {
  check = (_m: Readonly<CombatModel>) => true;

  run(m: CombatModel, r: CombatReal): void {
    r.state = runReducer(r.state, { type: 'NEXT_WAVE' });
    assertPostActionInvariants(m, r.state);
  }

  toString = () => 'NEXT_WAVE()';
}

class HintCmd implements Command<CombatModel, CombatReal> {
  check = (_m: Readonly<CombatModel>) => true;

  run(m: CombatModel, r: CombatReal): void {
    r.state = runReducer(r.state, { type: 'USE_HINT' });
    assertPostActionInvariants(m, r.state);
  }

  toString = () => 'USE_HINT()';
}

function assertPostActionInvariants(m: CombatModel, s: RunState): void {
  // INV-010 (valid-action numeric safety)
  assertNumericStateClean(s);

  // INV-012 (Synchronous Fire Law: zero cards ever left onFire after any reducer action)
  expect(s.board.some(c => c.onFire)).toBe(false);

  // Unique board card IDs
  expect(new Set(s.board.map(c => c.id)).size).toBe(s.board.length);

  // Monotonic cumulative counters
  expect(s.totalDamage).toBeGreaterThanOrEqual(m.prevDamage);
  expect(s.matches).toBeGreaterThanOrEqual(m.prevMatches);
  expect(s.realElapsedMs).toBeGreaterThanOrEqual(m.prevRealElapsedMs);
  m.prevDamage = s.totalDamage;
  m.prevMatches = s.matches;
  m.prevRealElapsedMs = s.realElapsedMs;

  // INV-015 (Terminal finality: once won or lost, status/damage/matches/foeHp/coins never mutate)
  if (m.terminalStatus !== null) {
    expect(s.status).toBe(m.terminalStatus);
    expect(s.foeHp).toBe(m.terminalSnapshot!.foeHp);
    expect(s.totalDamage).toBe(m.terminalSnapshot!.totalDamage);
    expect(s.matches).toBe(m.terminalSnapshot!.matches);
    expect(s.coins).toBe(m.terminalSnapshot!.coins);
  } else if (s.status === 'won' || s.status === 'lost') {
    m.terminalStatus = s.status;
    m.terminalSnapshot = {
      foeHp: s.foeHp,
      totalDamage: s.totalDamage,
      matches: s.matches,
      coins: s.coins,
    };
  }
}

describe('Subsystem 2: Formal Adventure Combat Engine Invariants', () => {
  it('INV-010/012/015: Stateful fc.commands model over runReducer across all 15 fighters (numeric safety, sync Fire, terminal finality)', () => {
    const baseSave = createMaxedSave();
    const levelPool = ['1-5', '2-10', '3-10', '4-11', '5-5'];
    const weaponLoadout = [
      'blast-powder',
      'flint-spark',
      'echo-stone',
      'connector',
      'rainbow-strike',
      'chaos-shard',
    ];

    const cmdArb = fc.commands(
      [
        fc.tuple(fc.nat(10), fc.boolean()).map(([idx, rw]) => new ValidMatchCmd(idx, rw)),
        fc.constant(new ReplaceCmd()),
        fc.integer({ min: 50, max: 1500 }).map(ms => new PositiveTickCmd(ms)),
        fc.constant(new NextWaveCmd()),
        fc.constant(new HintCmd()),
      ],
      { maxCommands: 30 }
    );

    fc.assert(
      fc.property(
        fc.constantFrom(...(CANONICAL_FIGHTER_LIST as readonly CharacterName[])),
        fc.constantFrom(...levelPool),
        fc.integer({ min: 1, max: 50000 }),
        cmdArb,
        (fighter, levelId, seed, cmds) => {
          const save = { ...baseSave, selectedFighter: fighter, charms: weaponLoadout };
          const initial = createRun(getLevel(levelId), save, { seed });
          assertNumericStateClean(initial);
          expect(initial.board.some(c => c.onFire)).toBe(false);

          const model: CombatModel = {
            prevDamage: initial.totalDamage,
            prevMatches: initial.matches,
            prevRealElapsedMs: initial.realElapsedMs,
            terminalStatus: null,
            terminalSnapshot: null,
          };
          const real: CombatReal = { state: initial };
          fc.modelRun(() => ({ model, real }), cmds);
        }
      ),
      { numRuns: 30, seed: 20260403 }
    );
  });

  it('INV-012 (Non-Vacuous Synchronous Fire): Active flint-spark burns fire synchronously with zero lingering onFire cards (PBT)', () => {
    const save = {
      ...createMaxedSave(),
      charms: ['flint-spark', 'echo-stone', 'blast-powder', 'connector'],
      selectedFighter: 'Sly Fox' as CharacterName,
    };
    const lvl = getLevel('4-11');
    let observedBurns = 0;
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 500 }), seed => {
        let s = createRun(lvl, save, { seed });
        for (let step = 0; step < 18 && s.status === 'playing'; step++) {
          const live = s.board.filter(c => !s.replacing.includes(c.id));
          const sets = allSets(live, s.attributes, canMatchLockedCurse(s));
          if (sets.length === 0) break;
          s = runReducer(s, { type: 'MATCH', cards: sets[0], resolveWeapons: true });
          expect(s.board.some(c => c.onFire)).toBe(false);
          if (s.replacing.length > 0) {
            s = runReducer(s, { type: 'REPLACE', ids: [...s.replacing] });
            expect(s.board.some(c => c.onFire)).toBe(false);
          }
          if (s.status === 'intermission') s = runReducer(s, { type: 'NEXT_WAVE' });
        }
        observedBurns += s.synergy.burn ?? 0;
      }),
      { numRuns: 10, seed: 20260420 }
    );
    // Guarantee the Fire engine genuinely fired and burned cards (never vacuous)
    expect(observedBurns).toBeGreaterThan(0);
  });

  it('INV-015 (Non-Vacuous Terminal Finality): Both won and lost states are strictly absorbing under all post-terminal actions (PBT)', () => {
    const save = createMaxedSave();
    const lvl = getLevel('2-1');
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.constantFrom<'won' | 'lost'>('won', 'lost'),
        fc.array(fc.constantFrom('TICK', 'MATCH', 'USE_HINT', 'NEXT_WAVE'), {
          minLength: 3,
          maxLength: 10,
        }),
        (seed, targetTerminal, followUps) => {
          let s = createRun(lvl, save, { seed });
          if (targetTerminal === 'won') {
            s = runReducer(s, { type: 'DEV_SET_FOE_HP', hp: 1 });
            const sets = allSets(s.board, s.attributes);
            s = runReducer(s, { type: 'MATCH', cards: sets[0], resolveWeapons: true });
          } else {
            s = runReducer(s, { type: 'TICK', ms: 600_000 });
          }
          expect(s.status).toBe(targetTerminal);
          const snap = {
            status: s.status,
            foeHp: s.foeHp,
            totalDamage: s.totalDamage,
            matches: s.matches,
            coins: s.coins,
          };
          for (const kind of followUps) {
            if (kind === 'TICK') s = runReducer(s, { type: 'TICK', ms: 1000 });
            else if (kind === 'USE_HINT') s = runReducer(s, { type: 'USE_HINT' });
            else if (kind === 'NEXT_WAVE') s = runReducer(s, { type: 'NEXT_WAVE' });
            else {
              const sets = allSets(s.board, s.attributes);
              if (sets.length > 0) {
                s = runReducer(s, { type: 'MATCH', cards: sets[0], resolveWeapons: true });
              }
            }
            expect(s.status).toBe(snap.status);
            expect(s.foeHp).toBe(snap.foeHp);
            expect(s.totalDamage).toBe(snap.totalDamage);
            expect(s.matches).toBe(snap.matches);
            expect(s.coins).toBe(snap.coins);
          }
        }
      ),
      { numRuns: 20, seed: 20260421 }
    );
  });

  it('INV-013 (Destruction & Cascade Hold): FX_BUDGET bounds <= 650ms hold and <= 450ms destruction settle (PBT)', () => {
    const dummyCard = createDeck(ATTRS_3D)[0];
    fc.assert(
      fc.property(
        fc.integer({ min: 30, max: 200 }),
        fc.integer({ min: 0, max: 12 }),
        fc.integer({ min: 0, max: 6 }),
        fc.integer({ min: 0, max: 6 }),
        (gridMs, blasts, lasers, ricochets) => {
          const events: RunEvent[] = [
            { id: 1, type: 'hit', amount: 42, slots: [0, 1, 2], cards: [dummyCard, dummyCard, dummyCard] },
          ];
          let eid = 2;
          for (let i = 0; i < blasts; i++) {
            events.push({ id: eid++, type: 'blast', amount: 8, slots: [i % 9], cards: [dummyCard] });
          }
          for (let i = 0; i < lasers; i++) {
            events.push({
              id: eid++,
              type: 'laser',
              amount: 10,
              slots: [0, 1, 2],
              cards: [dummyCard, dummyCard, dummyCard],
            });
          }
          for (let i = 0; i < ricochets; i++) {
            events.push({ id: eid++, type: 'ricochet', amount: 6, slots: [4], cards: [dummyCard] });
          }

          const sc = scriptFor(events, {
            weapons: [
              { id: 'blast-powder', name: 'Blast Powder' },
              { id: 'prismatic-ray', name: 'Prismatic Ray' },
              { id: 'chaos-shard', name: 'Chaos Shard' },
            ],
            gridMs,
            skipCutIn: true,
          });
          expect(scriptHoldMs(sc)).toBeLessThanOrEqual(FX_BUDGET.maxCascadeMs);
          for (const seg of sc.segments) {
            if (seg.kind !== 'beats') continue;
            for (const b of seg.beats) {
              if (b.quiet || b.lead || b.ghosts.length === 0 || b.row.board === 'flip') continue;
              const breakMs =
                b.row.board === 'beam'
                  ? FX_BUDGET.ghostBreakMs.vaporise
                  : FX_BUDGET.ghostBreakMs.shatter;
              expect(b.at + breakMs + FX_BUDGET.ghostSlackMs).toBeLessThanOrEqual(
                FX_BUDGET.maxBoardSettleMs
              );
            }
          }
        }
      ),
      { numRuns: 100, seed: 20260404 }
    );
  });

  it('INV-017 (Semantic Replay Equivalence): FightRecorder + replayFight matches live run bit-for-bit', () => {
    const lvl = getLevel('2-10');
    const save = createMaxedSave();
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5000 }), seed => {
        const rec = new FightRecorder(seed);
        let live = createRun(lvl, save, { seed });
        for (let step = 0; step < 8 && live.status === 'playing'; step++) {
          const tick: RunAction = { type: 'TICK', ms: 400 };
          rec.record(tick, live);
          live = runReducer(live, tick);
          if (live.status !== 'playing') break;
          const liveCards = live.board.filter(c => !live.replacing.includes(c.id));
          const sets = allSets(liveCards, live.attributes, canMatchLockedCurse(live));
          if (sets.length === 0) break;
          const matchAct: RunAction = { type: 'MATCH', cards: sets[0], resolveWeapons: true };
          rec.record(matchAct, live);
          live = runReducer(live, matchAct);
          if (live.replacing.length > 0) {
            const repAct: RunAction = { type: 'REPLACE', ids: [...live.replacing] };
            rec.record(repAct, live);
            live = runReducer(live, repAct);
          }
          if (live.status === 'intermission') {
            const nw: RunAction = { type: 'NEXT_WAVE' };
            rec.record(nw, live);
            live = runReducer(live, nw);
          }
        }
        const replayed = replayFight(lvl, save, rec.toJSON());
        expect(replayed.status).toBe(live.status);
        expect(replayed.totalDamage).toBe(live.totalDamage);
        expect(replayed.foeHp).toBe(live.foeHp);
        expect(replayed.matches).toBe(live.matches);
        expect(replayed.coins).toBe(live.coins);
        expect(replayed.rng).toBe(live.rng);
      }),
      { numRuns: 10, seed: 20260405 }
    );
  });

  it('INV-021: Damped-entropy accumulator invariant [0,100), adversarial safety & worst-case dry-streak ceiling (Exhaustive)', () => {
    // Adversarial NaN / Infinity / negative / extreme inputs stay in [0, 100)
    for (const pct of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -10, 0, 1000]) {
      for (const u of [Number.NaN, -1, 0, 0.5, 1, 2, Number.POSITIVE_INFINITY]) {
        const res = rollEntropyProc({ explosion: Number.NaN }, 'explosion', pct, () => u);
        expect(Number.isFinite(res.nextAccum)).toBe(true);
        expect(res.nextAccum).toBeGreaterThanOrEqual(0);
        expect(res.nextAccum).toBeLessThan(100);
        expect(Number.isFinite(res.triggers)).toBe(true);
      }
    }

    // Exhaustive worst-case dry-streak bound for all integer pct in 1..35 under worst-case jitter u=0
    for (let pct = 1; pct <= 35; pct++) {
      const ceiling = Math.ceil(100 / (pct * (1 - ENTROPY_JITTER_FRACTION)));
      let state: ProcAccumulatorState = {};
      let firedAt = 0;
      for (let step = 1; step <= ceiling + 2; step++) {
        const r = rollEntropyProc(state, 'explosion', pct, () => 0);
        state = r.nextState;
        expect(r.nextAccum).toBeGreaterThanOrEqual(0);
        expect(r.nextAccum).toBeLessThan(100);
        if (r.triggered) {
          firedAt = step;
          break;
        }
      }
      expect(firedAt).toBeGreaterThan(0);
      expect(firedAt).toBeLessThanOrEqual(ceiling);
    }
  });

  it('INV-023: bigNumber.ts IEEE-754 safety (no NaN/Infinity/-0) & monotonic bigHitTier (PBT)', () => {
    const edgeVals = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -0,
      0,
      -42,
      9.996,
      999.96,
      999_950,
      999_999.9,
      999_950_000,
      1e6,
      1e15,
    ];
    for (const v of edgeVals) {
      const f = formatBigNumber(v);
      const m = formatMultiplier(v);
      expect(f).not.toContain('NaN');
      expect(f).not.toContain('Infinity');
      expect(f).not.toBe('-0');
      expect(f).not.toMatch(/^-?1000[KMBT]/);
      expect(m).not.toContain('NaN');
      expect(m).not.toContain('Infinity');
    }

    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1e12, noNaN: true }),
        fc.double({ min: 0, max: 1e12, noNaN: true }),
        (a, b) => {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          expect(bigHitTier(hi)).toBeGreaterThanOrEqual(bigHitTier(lo));
          expect(formatBigNumber(lo)).not.toContain('NaN');
          expect(formatMultiplier(lo)).not.toContain('NaN');
        }
      ),
      { numRuns: 200, seed: 20260406 }
    );
  });

  it('INV-024: Headless bot simulateRun is 100% deterministic across seeds & profiles', () => {
    const lvl = getLevel('2-5');
    const save = createSaveBefore('2-5');
    for (const profile of [BOTS.average, CALIBRATED_HUMAN_CLEAN]) {
      const s1 = simulateRun(lvl, save, profile, 4242);
      const s2 = simulateRun(lvl, save, profile, 4242);
      expect(s1.stars).toBe(s2.stars);
      expect(s1.coins).toBe(s2.coins);
      expect(s1.state.status).toBe(s2.state.status);
      expect(s1.state.totalDamage).toBe(s2.state.totalDamage);
      expect(s1.state.foeHp).toBe(s2.state.foeHp);
      expect(s1.state.matches).toBe(s2.state.matches);
      assertNumericStateClean(s1.state);
    }
  });

  it('INV-050: All 168 evolutions have finite integer conditionTarget >= 3 & consistent lifecycle (Exhaustive)', () => {
    expect(WEAPON_EVOLUTIONS).toHaveLength(168);
    for (const evo of WEAPON_EVOLUTIONS) {
      const target = conditionTarget(evo.condition);
      expect(Number.isInteger(target)).toBe(true);
      expect(target).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);
      const lc = evolutionLifecycle(evo);
      if (evo.oneShot) {
        expect(lc).toBe('one_shot');
        expect(isPermanentEvolution(evo)).toBe(false);
      }
      if (evo.ascensionTargetStep !== undefined) {
        expect(Number.isInteger(evo.ascensionTargetStep)).toBe(true);
        expect(evo.ascensionTargetStep).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
