/**
 * PBT 4.0 Layer 1 — Core Combat Soundness Property-Based Test Suite.
 *
 * Proves structural, algebraic, and multi-step invariants across:
 *  1. Cross-Engine Set Algebra & S3 Symmetry Oracle (`gameUtils.ts` ↔ `adventure/engine/sets.ts` ↔ `prism/engine/sets.ts`)
 *  2. Dealer, Sculpting & Zero-Deadlock Board Recovery (`sculptRefillCards`, `variedDeal`, `refill`, `ensureBoardHasSet`, `ensureSet`)
 *  3. Weapon Resolution Disjointness, Laser Cap & Entropy `< 100` / `NaN` Bounds
 *  4. `d.replacing` Isolation, Fire Bookkeeping & Surge/Reset Cleanliness
 *  5. Enemy Effects & Multi-Wave Board Integrity (active-trait confinement, `positions_shuffled`, `NEXT_WAVE`, `BombEffect`)
 *  6. Understudy × All-59-Weapon Matrix (`understudy_mirror`, `refireLeftWeapon` caps, Tight Stage right-copy parity)
 */
import * as fc from 'fast-check';
import type {
  AttributeName,
  Background,
  BoardConnection,
  Card,
  Color,
  Number as CardNumber,
  PlayerStats,
  Shading,
  Shape,
  Weapon,
} from '@/types';
import {
  ATTRIBUTE_VALUES,
  findAllCombinations,
  isValidCombination,
} from '@/utils/gameUtils';
import { DEFAULT_EFFECT_CAPS, DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import { processWeaponEffects } from '@/utils/weaponEffects';
import { resolveMatch } from '@/utils/matchResolution';
import { AttributeChangeEffect, BombEffect } from '@/utils/enemyEffects';
import type { PrismCard } from '@/prism/types';
import {
  ensurePlayableBoard,
  evaluateSet,
  findAllSetsOnBoard,
  hasAnySetOnBoard,
  isValidSetCards,
} from '@/prism/engine/sets';
import {
  ENTROPY_CHANNELS,
  rollEntropyBatch,
  rollEntropyProc,
  seedProcAccumulator,
  type ProcAccumulatorState,
} from '@/adventure/engine/entropy';
import {
  boardVariety,
  buildDeck,
  cardRespectsBanishment,
  deckCopies,
  sculptRefillCards,
  variedDeal,
} from '@/adventure/engine/dealer';
import {
  begin,
  clearCardLocks,
  ensureBoardHasSet,
  finish,
  liftFogSlots,
  refill,
  removeBoardSlots,
  recycle,
  returnToDeck,
  snareTarget,
  type FightHooks,
} from '@/adventure/engine/fight';
import { advanceTricks, syncGear } from '@/adventure/engine/gear';
import { quenchShading, shadeBoard, triggerShading } from '@/adventure/engine/surge';
import { liveSources, modifiersOf } from '@/adventure/engine/sources';
import {
  allSets,
  canMatchLockedCurse,
  countDifferentAttributes,
  differingAttributes,
  hasAnySet,
} from '@/adventure/engine/sets';
import { getArmoryWeapon, understudyRightCopies } from '@/adventure/data/armory';
import { UNDERSTUDY_ID } from '@/adventure/data/adventureWeapons';
import type { AdventureWeapon, LevelDef, RunState } from '@/adventure/types';
import type { RefillBiasSpec, Rule } from '@/adventure/rules/types';
import { createNewSave } from '@/adventure/progress';
import {
  ALL_ARMORY_WEAPON_IDS,
  SANDBOX_LEVEL_ID,
  arbSeed,
  createRng,
  createRun,
  getLevel,
  pbtParams,
  playValidMatch,
  runReducer,
  startPbtFight,
} from './harness';

// ─── Shared Arbitraries & Helpers ───────────────────────────────────────────

const ALL_SHAPES = ATTRIBUTE_VALUES.shape;
const ALL_COLORS = ATTRIBUTE_VALUES.color;
const ALL_NUMBERS = ATTRIBUTE_VALUES.number;
const ALL_SHADINGS = ATTRIBUTE_VALUES.shading;
const ALL_BACKGROUNDS = ATTRIBUTE_VALUES.background;
const ALL_ATTRS: readonly AttributeName[] = ['shape', 'color', 'number', 'shading', 'background'];

const arbShape = fc.constantFrom<Shape>(...ALL_SHAPES);
const arbColor = fc.constantFrom<Color>(...ALL_COLORS);
const arbNumber = fc.constantFrom<CardNumber>(...ALL_NUMBERS);
const arbShading = fc.constantFrom<Shading>(...ALL_SHADINGS);
const arbOptionalBg = fc.constantFrom<Background | undefined>('white', 'beige', 'charcoal', undefined);

const arbCard = (idPrefix: string, allowWild = true): fc.Arbitrary<Card> =>
  fc.record({
    id: fc.integer({ min: 0, max: 99999 }).map(n => `${idPrefix}-${n}`),
    shape: arbShape,
    color: arbColor,
    number: arbNumber,
    shading: arbShading,
    background: arbOptionalBg,
    selected: fc.constant(false),
    ...(allowWild ? { isWild: fc.boolean() } : {}),
  });

const arbActiveAttrs: fc.Arbitrary<AttributeName[]> = fc.oneof(
  fc.constant<AttributeName[]>(['shape', 'color']),
  fc.constant<AttributeName[]>(['shape', 'color', 'number']),
  fc.constant<AttributeName[]>(['shape', 'color', 'number', 'shading']),
  fc.constant<AttributeName[]>(['shape', 'color', 'number', 'shading', 'background']),
  fc.subarray([...ALL_ATTRS], { minLength: 2, maxLength: 5 })
);

const NOOP_HOOKS: FightHooks = {
  autoSet: () => false,
  burnPending: () => 0,
  applyEffect: () => false,
  endEvolution: () => false,
  extendEvolutions: () => false,
  chargeEvolutions: () => false,
  refireLeftWeapon: () => false,
};

const mkCard = (
  id: string,
  shape: Shape = 'oval',
  color: Color = 'red',
  number: CardNumber = 1,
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

const toPrismCard = (c: Card, idx: number): PrismCard => ({
  id: c.id,
  shape: c.shape,
  color: c.color,
  number: c.number,
  edition: c.isWild ? 'wild' : 'none',
  ...(c.isWild ? { tempWild: idx % 2 === 1 } : {}),
});

const mkConn = (positionA: number, positionB: number, idx = 0): BoardConnection => ({
  id: `conn-${idx}-${positionA}-${positionB}`,
  positionA,
  positionB,
  createdAt: 0,
});

const completingVal = <T>(domain: readonly T[], a: T, b: T): T => {
  if (a === b) return a;
  return domain.find(v => v !== a && v !== b)!;
};

const sortedTripleKey = (triple: readonly Card[]): string =>
  triple.map(c => c.id).sort().join('|');

const mkTestLevel = (overrides: Omit<Partial<LevelDef>, 'rules'> & { rules?: Partial<LevelDef['rules']> } = {}): LevelDef => {
  const base = getLevel('2-1');
  return {
    ...base,
    ...overrides,
    rules: {
      ...base.rules,
      dimensions: undefined,
      ...(overrides.rules ?? {}),
    },
  };
};

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 1: Cross-Engine Set Algebra & S3 Symmetry Oracle
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT Layer 1 — Suite 1: Cross-Engine Set Algebra & S3 Symmetry Oracle', () => {
  it('gameUtils.isValidCombination agrees 100% with adventure/engine/sets across 2..5 traits, background: undefined, and 0..3 Wilds + S3 symmetry', () => {
    fc.assert(
      fc.property(
        arbCard('c1'),
        arbCard('c2'),
        arbCard('c3'),
        arbActiveAttrs,
        (raw1, raw2, raw3, attrs) => {
          const c1 = { ...raw1, id: 'a' };
          const c2 = { ...raw2, id: 'b' };
          const c3 = { ...raw3, id: 'c' };
          const base = [c1, c2, c3];

          const expected = isValidCombination(base, attrs).isValid;
          expect(hasAnySet(base, attrs)).toBe(expected);
          expect(allSets(base, attrs).length === 1).toBe(expected);

          // S3 permutation symmetry (all 6 orderings)
          const perms: Card[][] = [
            [c1, c2, c3],
            [c1, c3, c2],
            [c2, c1, c3],
            [c2, c3, c1],
            [c3, c1, c2],
            [c3, c2, c1],
          ];
          const baseDiffCount = countDifferentAttributes(base, attrs);
          const baseDiffAttrs = [...differingAttributes(base, attrs)].sort();
          for (const p of perms) {
            expect(isValidCombination(p, attrs).isValid).toBe(expected);
            expect(hasAnySet(p, attrs)).toBe(expected);
            expect(countDifferentAttributes(p, attrs)).toBe(baseDiffCount);
            expect([...differingAttributes(p, attrs)].sort()).toEqual(baseDiffAttrs);
          }

          // When 3-trait ['shape', 'color', 'number'], also match Prism engine 100%
          const isThreeTrait =
            attrs.length === 3 &&
            attrs.includes('shape') &&
            attrs.includes('color') &&
            attrs.includes('number');
          if (isThreeTrait) {
            const pCards = base.map((c, i) => toPrismCard(c, i));
            expect(isValidSetCards(pCards)).toBe(expected);
            expect(evaluateSet(pCards).isValid).toBe(expected);
          }
        }
      ),
      pbtParams({ numRuns: 150 })
    );
  });

  it('Z_3^k unique completion law: every non-wild pair has a unique completing 3rd card, and perturbing any active trait breaks validity', () => {
    fc.assert(
      fc.property(
        arbCard('p1', false),
        arbCard('p2', false),
        arbActiveAttrs,
        fc.boolean(),
        (raw1, raw2, attrs, omitWhiteBg) => {
          const a: Card = { ...raw1, id: 'p1', isWild: false };
          const b: Card = { ...raw2, id: 'p2', isWild: false };
          const bgA = a.background ?? 'white';
          const bgB = b.background ?? 'white';
          const compBg = completingVal(ALL_BACKGROUNDS, bgA, bgB);
          const c: Card = {
            id: 'p3',
            shape: completingVal(ALL_SHAPES, a.shape, b.shape),
            color: completingVal(ALL_COLORS, a.color, b.color),
            number: completingVal(ALL_NUMBERS, a.number, b.number),
            shading: completingVal(ALL_SHADINGS, a.shading, b.shading),
            background: omitWhiteBg && compBg === 'white' ? undefined : compBg,
            selected: false,
            isWild: false,
          };

          expect(isValidCombination([a, b, c], attrs).isValid).toBe(true);
          expect(hasAnySet([a, b, c], attrs)).toBe(true);

          // Perturbing any single active attribute must strictly break validity
          for (const attr of attrs) {
            const domain = ATTRIBUTE_VALUES[attr] as readonly (string | number)[];
            const cur = attr === 'background' ? c.background ?? 'white' : c[attr];
            const alt = domain.find(v => v !== cur)!;
            const broken: Card = { ...c, [attr]: alt };
            expect(isValidCombination([a, b, broken], attrs).isValid).toBe(false);
            expect(hasAnySet([a, b, broken], attrs)).toBe(false);
          }
        }
      ),
      pbtParams({ numRuns: 80 })
    );
  });

  it('board-level findAllCombinations === allSets === findAllSetsOnBoard (3-trait) and ensurePlayableBoard preserves multiset & eliminates deadlocks', () => {
    fc.assert(
      fc.property(
        fc.array(arbCard('b'), { minLength: 3, maxLength: 10 }),
        arbActiveAttrs,
        arbSeed,
        (rawBoard, attrs, seed) => {
          const board = rawBoard.map((c, idx) => ({ ...c, id: `b-${idx}` }));
          const legacyKeys = findAllCombinations(board, attrs).map(sortedTripleKey).sort();
          const advKeys = allSets(board, attrs).map(sortedTripleKey).sort();
          expect(advKeys).toEqual(legacyKeys);

          // Prism board search & deadlock recovery on 3-trait boards
          const prismBoard = board.map((c, i) => toPrismCard(c, i));
          const prismKeys = findAllSetsOnBoard(prismBoard)
            .map(m => m.indices.map(idx => prismBoard[idx].id).sort().join('|'))
            .sort();
          const threeKeys = allSets(board, ['shape', 'color', 'number']).map(sortedTripleKey).sort();
          expect(prismKeys).toEqual(threeKeys);

          // Draw pile + discard pile for ensurePlayableBoard
          const drawPile: PrismCard[] = Array.from({ length: 6 }, (_, i) => ({
            id: `draw-${i}`,
            shape: ALL_SHAPES[i % 3],
            color: ALL_COLORS[Math.floor(i / 3) % 3],
            number: ALL_NUMBERS[i % 3],
            edition: 'none',
          }));
          const beforeIds = [...prismBoard.map(c => c.id), ...drawPile.map(c => c.id)].sort();
          const safe = ensurePlayableBoard(prismBoard, drawPile, [], seed);
          expect(hasAnySetOnBoard(safe.board)).toBe(true);
          const afterIds = [
            ...safe.board.map(c => c.id),
            ...safe.drawPile.map(c => c.id),
            ...safe.discardPile.map(c => c.id),
          ].sort();
          expect(afterIds).toEqual(beforeIds);
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 2: Dealer, Sculpting & Zero-Deadlock Board Recovery
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT Layer 1 — Suite 2: Dealer, Sculpting & Zero-Deadlock Board Recovery', () => {
  it('sculptRefillCards NEVER violates banishColors or banishShapes even under conflicting triColorHolo / forceColor / forceShape', () => {
    const arbBias: fc.Arbitrary<RefillBiasSpec> = fc.record(
      {
        banishColors: fc.subarray([...ALL_COLORS], { minLength: 0, maxLength: 2 }),
        banishShapes: fc.subarray([...ALL_SHAPES], { minLength: 0, maxLength: 2 }),
        forceColor: fc.option(arbColor, { nil: undefined }),
        forceShape: fc.option(arbShape, { nil: undefined }),
        forceNumber: fc.option(fc.constantFrom<1 | 2 | 3 | 'same_as_matched'>(1, 2, 3, 'same_as_matched'), {
          nil: undefined,
        }),
        triColorHolo: fc.boolean(),
        balanced123: fc.boolean(),
        makeHolo: fc.boolean(),
        forbid123: fc.boolean(),
        forbidSameNumber: fc.boolean(),
        count: fc.option(fc.integer({ min: 0, max: 6 }), { nil: undefined }),
      },
      { requiredKeys: [] }
    );

    fc.assert(
      fc.property(
        fc.array(arbCard('sc', false), { minLength: 1, maxLength: 6 }),
        arbBias,
        arbSeed,
        (rawDrawn, bias, seed) => {
          const drawn = rawDrawn.map((c, i) => ({ ...c, id: `sc-${i}` }));
          const rng = createRng(seed);
          const out = sculptRefillCards(drawn, bias, {
            matchedNumber: 2,
            attributes: ['shape', 'color', 'number'],
            rng: rng.next,
          });
          expect(out.length).toBe(drawn.length);
          for (let i = 0; i < out.length; i++) {
            expect(out[i].id).toBe(drawn[i].id);
            expect(cardRespectsBanishment(out[i], bias)).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 100 })
    );
  });

  it('variedDeal returns valid distinct in-window deck indices and maximizes Set variety on 2-trait copy decks', () => {
    const twoTraitLevel = mkTestLevel({
      rules: { attributes: ['shape', 'color'], boardSize: 9 },
    });
    expect(deckCopies(twoTraitLevel)).toBeGreaterThan(1);

    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 3 }), (seed, slotCount) => {
        const rng = createRng(seed);
        const fullDeck = rng.shuffle(buildDeck(twoTraitLevel));
        const board = fullDeck.slice(0, 9);
        const deck = fullDeck.slice(9);
        const slots = Array.from({ length: slotCount }, (_, i) => i);
        const picks = variedDeal(board, slots, deck, ['shape', 'color']);
        if (picks !== null) {
          expect(picks.length).toBe(slots.length);
          expect(new Set(picks).size).toBe(picks.length);
          for (const p of picks) {
            expect(p).toBeGreaterThanOrEqual(0);
            expect(p).toBeLessThan(deck.length);
          }
          const nextBoard = [...board];
          slots.forEach((s, i) => {
            nextBoard[s] = deck[picks[i]];
          });
          expect(boardVariety(nextBoard, ['shape', 'color']).sets).toBeGreaterThan(0);
        }
      }),
      pbtParams({ numRuns: 40 })
    );
  });

  it('refill retry loop returns UNMUTATED base cards to d.deck (never pollutes deck with simplified/dressed mutations)', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const run = startPbtFight({
          levelId: SANDBOX_LEVEL_ID,
          seed,
          weapons: [{ id: 'fog-lantern', level: 5 }],
        });
        const d = begin(run, NOOP_HOOKS);
        // Set up Clarity Lens simplifying color to 'red' and build a 6-card board with NO Sets unless refill retries
        d.simplified = { attribute: 'color', value: 'red', remainingMs: 10000 };
        d.board = [
          mkCard('stay-0', 'oval', 'red', 1),
          mkCard('stay-1', 'oval', 'red', 1),
          mkCard('stay-2', 'diamond', 'green', 2, { isDud: true }),
          mkCard('stay-3', 'squiggle', 'purple', 3, { isDud: true }),
          mkCard('stay-4', 'diamond', 'green', 3, { isDud: true }),
          mkCard('slot-5', 'oval', 'red', 2),
        ];
        // Snapshot every deck card's original attributes before refill
        const originalDeckAttrs = new Map<string, string>(
          d.deck.map(c => [c.id, `${c.shape}|${c.color}|${c.number}|${c.shading}`])
        );

        refill(d, [5]);

        // Every card still in d.deck that came from the original deck must retain its exact unmutated traits
        for (const c of d.deck) {
          const orig = originalDeckAttrs.get(c.id);
          if (orig !== undefined) {
            expect(`${c.shape}|${c.color}|${c.number}|${c.shading}`).toBe(orig);
          }
          // Deck cards must never retain dressed board hazards
          expect(c.isFaceDown).toBeFalsy();
          expect(c.isDud).toBeFalsy();
          expect(c.fogFlipAt).toBeUndefined();
        }
      }),
      pbtParams({ numRuns: 30 })
    );
  });

  it('4-card World Eater / heavy-lock boards (Ice Block + Ash Dud + Curse + Fog + replacing) NEVER permanently deadlock after ensureBoardHasSet or syncGear', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<4 | 5 | 6>(4, 5, 6),
        fc.boolean(),
        fc.boolean(),
        (seed, boardSize, addReplacing, addMarkers) => {
          const run = startPbtFight({
            levelId: SANDBOX_LEVEL_ID,
            seed,
            weapons: [
              { id: 'ice-block', level: 3 },
              { id: 'cursed-idol', level: 3 },
              { id: 'hot-potato', level: 2 },
              { id: 'greedy-chest', level: 2 },
            ],
          });
          const d = begin(run, NOOP_HOOKS);
          // Construct an adversarial tiny board with NO valid Set:
          // 1 Ash Dud, 1 Ice Block (frozen + locked), 1 Cursed/Fog card, and 1..3 plain cards that don't form a Set
          const baseCards: Card[] = [
            mkCard('we-0', 'oval', 'red', 1, { isDud: true }),
            mkCard('we-1', 'oval', 'red', 2, { frozen: 3, locked: true }),
            mkCard('we-2', 'diamond', 'green', 1, { isFaceDown: true, fogFlipAt: d.elapsedMs + 9000 }),
            mkCard('we-3', 'diamond', 'purple', 2, addMarkers ? { hot: true, chest: 12 } : {}),
          ];
          if (boardSize >= 5) {
            baseCards.push(mkCard('we-4', 'squiggle', 'red', 1, { locked: true, cursedUntil: d.elapsedMs + 9000 }));
          }
          if (boardSize >= 6) {
            baseCards.push(mkCard('we-5', 'oval', 'green', 3, addMarkers ? { doubler: true } : {}));
          }
          d.board = baseCards;
          // Optionally put 1 card in replacing (leaving >= 3 live cards)
          d.replacing = addReplacing && boardSize >= 5 ? ['we-4'] : [];

          // 1. clearCardLocks must clear frozen as well as locked/dud/faceDown/cursedUntil
          const cleared = clearCardLocks(baseCards[1]);
          expect(cleared.locked).toBe(false);
          expect(cleared.frozen ?? 0).toBe(0);

          // 2. syncGear -> ensureSet must rescue the board so a live Set exists among non-replacing cards
          syncGear(d);
          const liveAfterSync = d.board.filter(c => !d.replacing.includes(c.id));
          expect(hasAnySet(liveAfterSync, d.attributes, canMatchLockedCurse(d))).toBe(true);

          // 3. Direct ensureBoardHasSet on a fresh deadlocked candidate excluding replacing cards must also succeed
          const cand = baseCards.map(c => ({ ...c }));
          const ok = ensureBoardHasSet(d, cand, [3]);
          expect(ok).toBe(true);
          expect(
            hasAnySet(
              cand.filter(c => !d.replacing.includes(c.id)),
              d.attributes,
              canMatchLockedCurse(d)
            )
          ).toBe(true);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 3: Weapon Resolution Disjointness, Laser Cap & Entropy Bounds
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT Layer 1 — Suite 3: Weapon Resolution Disjointness, Laser Cap & Entropy Bounds', () => {
  const makeFullBoard12 = (): Card[] => {
    const out: Card[] = [];
    let idx = 0;
    for (const color of ALL_COLORS) {
      for (const shape of ALL_SHAPES) {
        if (out.length < 12) {
          out.push(mkCard(`wr-${idx}`, shape, color, ALL_NUMBERS[idx % 3]));
          idx += 1;
        }
      }
    }
    // Fill to 12 with distinct valid cards
    while (out.length < 12) {
      out.push(mkCard(`wr-${idx}`, ALL_SHAPES[idx % 3], ALL_COLORS[idx % 3], ALL_NUMBERS[(idx + 1) % 3]));
      idx += 1;
    }
    return out;
  };

  it('processWeaponEffects and resolveMatch NEVER duplicate card IDs even under graceUsed + Ricochet + Grace->Laser bridge + Echo + Links', () => {
    const graceLaserBridge: Weapon = {
      id: 'grace-conduit',
      name: 'Grace Conduit',
      rarity: 'rare',
      level: 5,
      description: 'Grace triggers laser',
      shortDescription: 'Grace triggers laser',
      price: 30,
      effects: { graces: 2, laserDamage: 5 },
      specialEffect: 'bridge',
      bridgeEffect: { trigger: 'onGraceUse', chance: 100, effect: 'triggerLaser' },
    };
    const rayWeapon: Weapon = {
      id: 'prismatic-ray',
      name: 'Prismatic Ray',
      rarity: 'rare',
      level: 5,
      description: 'Laser',
      shortDescription: 'Laser',
      price: 20,
      effects: { laserChance: 20, laserDamage: 4 },
      specialEffect: 'laser',
    };

    fc.assert(
      fc.property(
        arbSeed,
        fc.boolean(),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        (seed, graceUsed, expPct, laserPct, ricoPct, echoPct) => {
          const rng = createRng(seed);
          const board = makeFullBoard12();
          const selected = [board[0], board[4], board[8]];
          const stats: PlayerStats = {
            ...DEFAULT_PLAYER_STATS,
            explosionChance: expPct,
            laserChance: laserPct,
            ricochetChance: ricoPct,
            ricochetChainChance: 90,
            echoChance: echoPct,
            fireSpreadChance: 50,
            effectCaps: {
              ...DEFAULT_EFFECT_CAPS,
              explosion: 100,
              laser: 100,
              ricochet: 100,
              echo: 100,
              fire: 100,
            },
          };
          const connections: BoardConnection[] = [
            mkConn(0, 1, 0),
            mkConn(2, 5, 1),
          ];
          const weapons = [rayWeapon, graceLaserBridge];
          const res = resolveMatch({
            board,
            selected,
            playerStats: stats,
            weapons,
            activeAttributes: ['shape', 'color', 'number'],
            connections,
            graceUsed,
            rng: rng.next,
          });

          // 1. Primary weaponEffects buckets must be pairwise disjoint
          const fx = res.weaponEffects;
          const expIds = new Set(fx.explosiveCards.map(c => c.id));
          const lasIds = new Set(fx.laserCards.map(c => c.id));
          const ricIds = new Set(fx.ricochetCards.map(c => c.id));
          for (const id of lasIds) {
            expect(expIds.has(id)).toBe(false);
            expect(ricIds.has(id)).toBe(false);
          }
          for (const id of ricIds) {
            expect(expIds.has(id)).toBe(false);
          }

          // 2. resolveMatch output `cards` and `rewards` are 1:1 with strictly unique card IDs
          expect(res.cards.length).toBe(res.rewards.length);
          const seen = new Set<string>();
          for (let i = 0; i < res.cards.length; i++) {
            expect(res.rewards[i].cardId).toBe(res.cards[i].id);
            expect(seen.has(res.cards[i].id)).toBe(false);
            seen.add(res.cards[i].id);
          }
        }
      ),
      pbtParams({ numRuns: 100 })
    );
  });

  it('laser rolls strictly obey effectCaps.laser and NEVER fire when playerStats.laserChance <= 0 or effectCaps.laser <= 0', () => {
    const ray: Weapon = {
      id: 'prismatic-ray',
      name: 'Prismatic Ray',
      rarity: 'rare',
      level: 5,
      description: 'Laser',
      shortDescription: 'Laser',
      price: 20,
      effects: { laserChance: 80, laserDamage: 4 },
      specialEffect: 'laser',
    };

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 80 }),
        (copies, cap) => {
          const board = makeFullBoard12();
          const matched = [board[0], board[4], board[8]];
          const weapons = Array.from({ length: copies }, (_, i) => ({ ...ray, id: `ray-${i}` }));

          // 1. Zeroed playerStats.laserChance -> 0 fires even with rng = () => 0
          const zeroStats: PlayerStats = {
            ...DEFAULT_PLAYER_STATS,
            laserChance: 0,
            effectCaps: { ...DEFAULT_EFFECT_CAPS, laser: 100 },
          };
          const zeroRes = processWeaponEffects(
            board,
            matched,
            zeroStats,
            weapons,
            ['shape', 'color', 'number'],
            false,
            undefined,
            false,
            () => 0
          );
          expect(zeroRes.laserCount).toBe(0);
          expect(zeroRes.laserCards).toEqual([]);

          // 2. Zeroed effectCaps.laser -> 0 fires even with laserChance: 100 and rng = () => 0
          const zeroCapStats: PlayerStats = {
            ...DEFAULT_PLAYER_STATS,
            laserChance: 100,
            effectCaps: { ...DEFAULT_EFFECT_CAPS, laser: 0 },
          };
          const zeroCapRes = processWeaponEffects(
            board,
            matched,
            zeroCapStats,
            weapons,
            ['shape', 'color', 'number'],
            false,
            undefined,
            false,
            () => 0
          );
          expect(zeroCapRes.laserCount).toBe(0);

          // 3. Single laser with laserChance: 100 and cap < 100 must NOT fire when rng >= cap / 100
          const cappedStats: PlayerStats = {
            ...DEFAULT_PLAYER_STATS,
            laserChance: 100,
            effectCaps: { ...DEFAULT_EFFECT_CAPS, laser: cap },
          };
          const justAboveCap = Math.min(0.999999, (cap + 0.01) / 100);
          const cappedRes = processWeaponEffects(
            board,
            matched,
            cappedStats,
            [ray],
            ['shape', 'color', 'number'],
            false,
            undefined,
            false,
            () => justAboveCap
          );
          expect(cappedRes.laserCount).toBe(0);
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  it('rollEntropyProc & seedProcAccumulator strictly hold 0 <= nextAccum < 100 and resist NaN/Infinity/edge rounding', () => {
    const arbEdgeNum = fc.oneof(
      fc.double({ min: -50, max: 300, noNaN: false, noDefaultInfinity: false }),
      fc.constantFrom(NaN, Infinity, -Infinity, 0, 99.9999, 99.99999, 100, -0.0001)
    );
    const arbEdgeRand = fc.constantFrom(0, 0.5, 0.99999, 0.999999999999, 1, -0.5, NaN, Infinity);

    fc.assert(
      fc.property(arbEdgeNum, arbEdgeNum, arbEdgeNum, arbEdgeRand, (initVal, pct, jitter, rVal) => {
        const seeded = seedProcAccumulator(() => rVal);
        for (const ch of ENTROPY_CHANNELS) {
          const v = seeded[ch]!;
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(100);
        }

        const state: ProcAccumulatorState = { explosion: initVal };
        const res = rollEntropyProc(state, 'explosion', pct, () => rVal, jitter);
        expect(Number.isFinite(res.nextAccum)).toBe(true);
        expect(res.nextAccum).toBeGreaterThanOrEqual(0);
        expect(res.nextAccum).toBeLessThan(100);
        expect(Number.isInteger(res.triggers)).toBe(true);
        expect(res.triggers).toBeGreaterThanOrEqual(0);
        expect(res.triggered).toBe(res.triggers > 0);
        expect(Number.isFinite(res.chargeRatio)).toBe(true);
        expect(res.chargeRatio).toBeGreaterThanOrEqual(0);
        expect(res.chargeRatio).toBeLessThan(1);
      }),
      pbtParams({ numRuns: 150 })
    );

    // Dry-streak ceiling check across low-proc band
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 8, max: 35 }), (seed, pct) => {
        const rng = createRng(seed);
        let st = seedProcAccumulator(rng.next);
        const maxAllowedDry = Math.ceil(100 / (pct * 0.75)) + 1;
        let dry = 0;
        for (let step = 0; step < 120; step++) {
          const out = rollEntropyBatch(st, [['explosion', pct]], rng.next);
          st = out.nextState;
          expect(st.explosion!).toBeGreaterThanOrEqual(0);
          expect(st.explosion!).toBeLessThan(100);
          if ((out.triggers.explosion ?? 0) > 0) dry = 0;
          else dry += 1;
          expect(dry).toBeLessThanOrEqual(maxAllowedDry);
        }
      }),
      pbtParams({ numRuns: 40 })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 4: d.replacing Isolation, Fire Bookkeeping & Surge/Reset Cleanliness
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT Layer 1 — Suite 4: d.replacing Isolation, Fire Bookkeeping & Surge/Reset Cleanliness', () => {
  it('cards in d.replacing NEVER trigger Hot Potato mistake damage, Hot Potato jump, Fog Lantern flips, or Ice Block thaws', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        let s = startPbtFight({
          levelId: '2-1',
          seed,
          weapons: [
            { id: 'hot-potato', level: 2 },
            { id: 'fog-lantern', level: 2 },
            { id: 'ice-block', level: 2 },
          ],
          hearts: 5,
        });

        // Place a clean Set on slots 0,1,2 and stamp Hot Potato on slot 0 (matched -> enters d.replacing!)
        // Clear hot from all other cards; put Fog on slot 1 (d.replacing!) and Ice on slot 2 (d.replacing!)
        const board: Card[] = s.board.map(c => ({
          ...c,
          hot: false,
          isFaceDown: false,
          fogFlipAt: undefined,
          frozen: undefined,
          locked: false,
          isDud: false,
          health: undefined,
        }));
        board[0] = mkCard('rep-0', 'oval', 'red', 1, { hot: true });
        board[1] = mkCard('rep-1', 'diamond', 'green', 2);
        board[2] = mkCard('rep-2', 'squiggle', 'purple', 3);
        s = { ...s, board, hearts: 5, maxHearts: 5 };

        // 1. MATCH puts rep-0, rep-1, rep-2 into d.replacing
        const afterMatch = runReducer(s, {
          type: 'MATCH',
          cards: [s.board[0], s.board[1], s.board[2]],
        });
        expect(afterMatch.replacing).toContain('rep-0');

        // Manually tag rep-0 with hot, rep-1 with overdue fog, rep-2 with frozen: 1 while they sit in d.replacing
        const midBoard = afterMatch.board.map(c => {
          if (c.id === 'rep-0') return { ...c, hot: true };
          if (c.id === 'rep-1') return { ...c, isFaceDown: true, fogFlipAt: afterMatch.elapsedMs - 100 };
          if (c.id === 'rep-2') return { ...c, frozen: 1, locked: true };
          return { ...c, hot: false };
        });
        const midState: RunState = {
          ...afterMatch,
          board: midBoard,
          hearts: 5,
          maxHearts: 5,
          shields: 0,
          waveShields: 0,
          gear: { ...afterMatch.gear, potatoAtMs: afterMatch.elapsedMs - 100 },
        };

        // 2. TICK while rep-0/1/2 are in d.replacing:
        //    - rep-0 (hot) must NOT jump onto any live card
        //    - rep-1 (fog) must NOT be flipped by tickGear/liftFogSlots
        const afterTick = runReducer(midState, { type: 'TICK', ms: 500 });
        const rep1AfterTick = afterTick.board.find(c => c.id === 'rep-1');
        expect(rep1AfterTick?.isFaceDown).toBe(true);
        const liveHot = afterTick.board.filter(c => !afterTick.replacing.includes(c.id) && c.hot);
        expect(liveHot.length).toBe(0);

        // 3. Direct liftFogSlots & advanceTricks must skip cards in d.replacing
        const dCheck = begin(midState, NOOP_HOOKS);
        expect(liftFogSlots(dCheck, [1])).toEqual([]);
        advanceTricks(dCheck, 5000);
        expect(dCheck.board.find(c => c.id === 'rep-2')?.frozen).toBe(1);
        expect(dCheck.board.find(c => c.id === 'rep-2')?.thawed).toBeFalsy();

        // 4. INVALID mistake while ONLY replacing card rep-0 is hot: costs 1 base heart, NOT 1 + potatoHearts!
        const nonSet = [
          mkCard('inv-a', 'oval', 'red', 1),
          mkCard('inv-b', 'oval', 'red', 2),
          mkCard('inv-c', 'diamond', 'red', 3),
        ];
        const invState: RunState = {
          ...midState,
          board: midState.board.map((c, idx) =>
            idx === 3 ? nonSet[0] : idx === 4 ? nonSet[1] : idx === 5 ? nonSet[2] : c
          ),
          stats: { ...midState.stats, graces: 0 },
        };
        const afterInvalid = runReducer(invState, { type: 'INVALID', cards: nonSet });
        expect(afterInvalid.hearts).toBe(4); // Exactly -1 (base mistake), zero Hot Potato extra hurt!
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('returnToDeck / recycle / removeBoardSlots / DEV_RESET_DUMMY leave zero stale burnMults/burnIgnitedBy and clean temporary shading', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const s = startPbtFight({
          levelId: SANDBOX_LEVEL_ID,
          seed,
          weapons: [{ id: 'flint-spark', level: 3 }],
        });
        const d = begin(s, NOOP_HOOKS);
        const id0 = d.board[0].id;
        const id1 = d.board[1].id;
        const id2 = d.board[2].id;
        d.burnMults = { [id0]: 2, [id1]: 3, [id2]: 4 };
        d.burnIgnitedBy = { [id0]: 'weapon:flint-spark', [id1]: 'weapon:flint-spark', [id2]: 'weapon:flint-spark' };

        // recycle slot 0 -> id0 leaves board and must be pruned from burnMults & burnIgnitedBy
        recycle(d, [0], { quiet: true });
        expect(d.burnMults?.[id0]).toBeUndefined();
        expect(d.burnIgnitedBy?.[id0]).toBeUndefined();

        // direct returnToDeck on slot 1 -> id1 pruned
        returnToDeck(d, [d.board[1]]);
        expect(d.burnMults?.[id1]).toBeUndefined();
        expect(d.burnIgnitedBy?.[id1]).toBeUndefined();

        // removeBoardSlots removing slot 2 -> id2 pruned
        const keepMask = d.board.map((_, i) => i !== 2);
        removeBoardSlots(d, keepMask);
        expect(d.burnMults?.[id2]).toBeUndefined();
        expect(d.burnIgnitedBy?.[id2]).toBeUndefined();

        // DEV_RESET_DUMMY cleans burnMults, burnIgnitedBy, temporary shading & simplified shading
        const preReset = finish(d, s);
        const dirty: RunState = {
          ...preReset,
          attributes: ['shape', 'color', 'number', 'shading'],
          shadingOverrideUntilMs: preReset.elapsedMs + 8000,
          simplified: { attribute: 'shading', value: 'striped', remainingMs: 5000 },
          burnMults: { [preReset.board[0].id]: 2.5 },
          burnIgnitedBy: { [preReset.board[0].id]: 'weapon:flint-spark' },
          board: preReset.board.map((c, idx) => (idx % 2 === 0 ? { ...c, shading: 'striped' } : c)),
        };
        const afterReset = runReducer(dirty, { type: 'DEV_RESET_DUMMY' });
        expect(afterReset.burnMults).toEqual({});
        expect(afterReset.burnIgnitedBy).toEqual({});
        expect(afterReset.shadingOverrideUntilMs).toBeUndefined();
        expect(afterReset.attributes).not.toContain('shading');
        expect(afterReset.simplified).toBeNull();
        expect(afterReset.board.every(c => c.shading === 'solid')).toBe(true);
      }),
      pbtParams({ numRuns: 25 })
    );
  });

  it('quenchShading -> triggerShading on native 4-trait boards re-shades flattened cards and shadeBoard ignores d.replacing', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const s = startPbtFight({
          levelId: SANDBOX_LEVEL_ID,
          seed,
          attributes: ['shape', 'color', 'number', 'shading'],
          boardSize: 12,
        });
        const d = begin(s, NOOP_HOOKS);
        // Guarantee the non-replacing subset (slots 3..11) has at least one 3-trait Set so a 4-trait Set is mathematically possible
        d.board[3] = mkCard(d.board[3].id, 'oval', 'red', 1, { shading: 'solid' });
        d.board[4] = mkCard(d.board[4].id, 'diamond', 'green', 2, { shading: 'solid' });
        d.board[5] = mkCard(d.board[5].id, 'squiggle', 'purple', 3, { shading: 'solid' });
        // Ensure at least one non-solid card so quenchShading runs
        d.board[0] = { ...d.board[0], shading: 'open' };
        expect(quenchShading(d)).toBe(true);
        expect(d.board.every(c => c.shading === 'solid')).toBe(true);

        // Mark 3 cards as replacing with shading 'solid'
        const repIds = [d.board[0].id, d.board[1].id, d.board[2].id];
        d.replacing = [...repIds];

        // triggerShading must NOT no-op: it must re-shade live cards AND preserve a Set on live cards!
        expect(triggerShading(d, 10000)).toBe(true);
        const live = d.board.filter(c => !d.replacing.includes(c.id));
        expect(live.some(c => c.shading !== 'solid')).toBe(true);
        expect(hasAnySet(live, d.attributes, canMatchLockedCurse(d))).toBe(true);
        // Replacing cards were untouched
        for (const id of repIds) {
          expect(d.board.find(c => c.id === id)?.shading).toBe('solid');
        }

        // Direct shadeBoard call also keeps replacing cards untouched and preserves a live Set
        shadeBoard(d);
        const live2 = d.board.filter(c => !d.replacing.includes(c.id));
        expect(hasAnySet(live2, d.attributes, canMatchLockedCurse(d))).toBe(true);
        for (const id of repIds) {
          expect(d.board.find(c => c.id === id)?.shading).toBe('solid');
        }
      }),
      pbtParams({ numRuns: 35 })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 5: Enemy Effects & Multi-Wave Board Integrity
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT Layer 1 — Suite 5: Enemy Effects & Multi-Wave Board Integrity', () => {
  it('AttributeChangeEffect enemies NEVER mutate inactive shading on 3-trait boards, NEVER violate Clarity Lens, and NEVER mutate locked/replacing cards', () => {
    const enemyNames = [
      'Shifting Chameleon',
      'Venomous Cobra',
      'One-Eyed Terror',
      'The Hydra#1',
    ] as const;

    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 0, max: enemyNames.length - 1 }),
        fc.boolean(),
        (seed, enemyIdx, withClarity) => {
          const enemyKey = enemyNames[enemyIdx];
          const level = mkTestLevel({
            rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 120, hearts: 5 },
            foes: [{ enemy: enemyKey, hp: 999 }],
          });
          let s = createRun(level, createNewSave(), { seed });
          expect(s.foe.name).not.toBe('Sparring Foe');
          // Ensure board is all-solid, lock slot 0, put slot 1 in replacing, optionally enable Clarity Lens on color='red'
          const board: Card[] = s.board.map((c, idx) => ({
            ...c,
            shading: 'solid' as const,
            ...(withClarity ? { color: 'red' as const } : {}),
            ...(idx === 0 ? { locked: true, cursedUntil: s.elapsedMs + 99999 } : {}),
          }));
          const lockedSnap = `${board[0].shape}|${board[0].color}|${board[0].number}|${board[0].shading}`;
          const repSnap = `${board[1].shape}|${board[1].color}|${board[1].number}|${board[1].shading}`;
          s = {
            ...s,
            board,
            replacing: [board[1].id],
            simplified: withClarity ? { attribute: 'color', value: 'red', remainingMs: 99999 } : null,
          };

          // Tick past several attribute-change intervals (20s for Chameleon, 15s Cobra, 12s Terror, 10s Hydra)
          let sawShift = false;
          for (let t = 0; t < 4; t++) {
            s = runReducer(s, { type: 'TICK', ms: 6000 });
            if (s.events.some(e => e.type === 'attr_shift')) sawShift = true;
            // 1. Zero non-solid cards on a 3-trait board!
            expect(s.board.every(c => c.shading === 'solid')).toBe(true);
            // 2. Clarity Lens simplified attribute must hold for every card on board!
            if (withClarity && s.simplified) {
              expect(s.board.every(c => c.color === 'red')).toBe(true);
            }
            // 3. Locked card and replacing card traits must not be mutated
            const c0 = s.board.find(c => c.id === board[0].id);
            const c1 = s.board.find(c => c.id === board[1].id);
            if (c0) expect(`${c0.shape}|${c0.color}|${c0.number}|${c0.shading}`).toBe(lockedSnap);
            if (c1) expect(`${c1.shape}|${c1.color}|${c1.number}|${c1.shading}`).toBe(repSnap);
          }
          expect(sawShift).toBe(true);

          // Standalone AttributeChangeEffect with explicit allowedAttributes also skips locked cards & obeys allowedAttributes
          const st: Record<string, unknown> = {};
          const standalone = AttributeChangeEffect.onTick!(
            25000,
            [mkCard('lk', 'oval', 'red', 1, { locked: true }), mkCard('ok', 'oval', 'red', 1)],
            st,
            { intervalMs: 10000, allowedAttributes: ['shape', 'color', 'number'] },
            createRng(seed).next
          );
          for (const mod of standalone.cardModifications ?? []) {
            expect(mod.cardId).toBe('ok');
            expect(mod.changes.shading).toBeUndefined();
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('positions_shuffled conserves connection count (zero ghost links), moves Chain Gang/Twin links with their cards, and keeps all Snares in-bounds', () => {
    const shufflers = ['Wild Goose', 'Prowling Direwolf'] as const;

    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 0, max: shufflers.length - 1 }), (seed, idx) => {
        const enemyKey = shufflers[idx];
        const level = mkTestLevel({
          rules: {
            attributes: ['shape', 'color', 'number'],
            boardSize: 12,
            timer: 240,
            hearts: 5,
            hazards: { snares: { every: 3 } },
          },
          foes: [{ enemy: enemyKey, hp: 999 }],
        });
        let s = createRun(level, createNewSave(), { seed });
        expect(s.foe.name).toBe(enemyKey);

        // Wire a Chain Gang pair on cards 0 & 1 and a Twin pair on cards 2 & 3, plus 2 Snares
        const board: Card[] = s.board.map(c => ({ ...c, shackle: undefined, twinOf: undefined, snare: undefined }));
        const c0Id = board[0].id;
        const c1Id = board[1].id;
        const c2Id = board[2].id;
        const c3Id = board[3].id;
        board[0] = { ...board[0], shackle: c1Id };
        board[1] = { ...board[1], shackle: c0Id };
        board[2] = { ...board[2], twinOf: c3Id };
        board[3] = { ...board[3], twinOf: c2Id };
        board[4] = { ...board[4], snare: 'left' };
        board[7] = { ...board[7], snare: 'up' };

        s = {
          ...s,
          board,
          connections: [mkConn(0, 1, 0), mkConn(2, 3, 1)],
        };
        const initialConnCount = s.connections.length;

        // Tick repeatedly past multiple shuffle intervals (60s for Wild Goose, 40s for Prowling Direwolf)
        let sawShuffle = false;
        for (let step = 0; step < 5; step++) {
          s = runReducer(s, { type: 'TICK', ms: 25000 });
          if (s.events.some(e => e.type === 'shuffle')) sawShuffle = true;
          expect(s.connections.length).toBeLessThanOrEqual(initialConnCount);
          const pairSet = new Set<string>();
          for (const conn of s.connections) {
            expect(conn.positionA).toBeGreaterThanOrEqual(0);
            expect(conn.positionA).toBeLessThan(s.board.length);
            expect(conn.positionB).toBeGreaterThanOrEqual(0);
            expect(conn.positionB).toBeLessThan(s.board.length);
            expect(conn.positionA).not.toBe(conn.positionB);
            const key = `${Math.min(conn.positionA, conn.positionB)}:${Math.max(conn.positionA, conn.positionB)}`;
            expect(pairSet.has(key)).toBe(false);
            pairSet.add(key);
          }

          // Chain Gang & Twin Links must stay connected to their exact card partners
          const i0 = s.board.findIndex(c => c.id === c0Id);
          const i1 = s.board.findIndex(c => c.id === c1Id);
          if (i0 >= 0 && i1 >= 0) {
            expect(
              s.connections.some(
                c => (c.positionA === i0 && c.positionB === i1) || (c.positionA === i1 && c.positionB === i0)
              )
            ).toBe(true);
          }
          const i2 = s.board.findIndex(c => c.id === c2Id);
          const i3 = s.board.findIndex(c => c.id === c3Id);
          if (i2 >= 0 && i3 >= 0) {
            expect(
              s.connections.some(
                c => (c.positionA === i2 && c.positionB === i3) || (c.positionA === i3 && c.positionB === i2)
              )
            ).toBe(true);
          }

          // Every remaining Snare must point to an in-bounds board index
          s.board.forEach((card, slot) => {
            if (card.snare) {
              expect(snareTarget(slot, card.snare, s.board.length)).not.toBeNull();
            }
          });
        }
        expect(sawShuffle).toBe(true);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('NEXT_WAVE clears orphaned enemy hasCountdown/countdownTimer & hasBomb while preserving stage hazard timeBombIds', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const multiWaveLevel = mkTestLevel({
          rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 90, hearts: 5 },
          foes: [
            { name: 'Wave 1', hp: 1 },
            { name: 'Wave 2', hp: 100 },
          ],
        });
        let s = createRun(multiWaveLevel, createNewSave(), { seed });
        const stageBombId = s.board[0].id;
        const enemyCountdownId = s.board[1].id;
        const enemyBombId = s.board[2].id;
        s = {
          ...s,
          status: 'intermission',
          foeHp: 0,
          timeBombIds: [stageBombId],
          board: s.board.map(c => {
            if (c.id === stageBombId) return { ...c, hasCountdown: true, countdownTimer: 12 };
            if (c.id === enemyCountdownId) return { ...c, hasCountdown: true, countdownTimer: 8000 };
            if (c.id === enemyBombId) return { ...c, hasBomb: true, bombTimer: 5 };
            return c;
          }),
        };

        const wave2 = runReducer(s, { type: 'NEXT_WAVE' });
        expect(wave2.status).toBe('playing');
        expect(wave2.wave).toBe(1);

        // Orphaned enemy countdown & bomb must be completely stripped
        const cEnemyCd = wave2.board.find(c => c.id === enemyCountdownId)!;
        expect(cEnemyCd.hasCountdown).toBeFalsy();
        expect(cEnemyCd.countdownTimer).toBeUndefined();

        const cEnemyBomb = wave2.board.find(c => c.id === enemyBombId)!;
        expect(cEnemyBomb.hasBomb).toBeFalsy();
        expect(cEnemyBomb.bombTimer).toBeUndefined();

        // Stage hazard timeBomb (tracked in timeBombIds) must be preserved
        const cStage = wave2.board.find(c => c.id === stageBombId)!;
        expect(cStage.hasCountdown).toBe(true);
        expect(cStage.countdownTimer).toBe(12);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('BombEffect at minBoardSize never shrinks below minBoardSize and cleanly disarms blocked bombs (zero 0s zombies)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 4, max: 8 }),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 500, max: 5000 }),
        (boardLen, bombCountRaw, deltaMs) => {
          const minBoardSize = 6;
          const bombCount = Math.min(boardLen, bombCountRaw);
          let board: Card[] = Array.from({ length: boardLen }, (_, i) =>
            mkCard(`bm-${i}`, ALL_SHAPES[i % 3], ALL_COLORS[i % 3], ALL_NUMBERS[i % 3], {
              ...(i < bombCount ? { hasBomb: true, bombTimer: 0.4 } : {}),
            })
          );
          const internalState: Record<string, unknown> = {};
          const config = { bombChance: 100, bombTimerMs: 400, minBoardSize };

          // Initialize & tick past expiry
          BombEffect.onTick!(0, board, internalState, config);
          const res = BombEffect.onTick!(deltaMs, board, internalState, config);

          // Apply removals & cardModifications exactly like the fight engine
          const removed = new Set(res.cardsToRemove ?? []);
          expect(board.length - removed.size).toBeGreaterThanOrEqual(Math.min(boardLen, minBoardSize));
          board = board.filter(c => !removed.has(c.id));
          for (const mod of res.cardModifications ?? []) {
            board = board.map(c => (c.id === mod.cardId ? { ...c, ...mod.changes } : c));
          }

          // Zero permanent 0s zombie bombs remain on board or in UI modifiers
          for (const c of board) {
            expect(Boolean(c.hasBomb && (c.bombTimer ?? 0) <= 0)).toBe(false);
          }
          const ui = BombEffect.getUIModifiers!(internalState, config);
          for (const entry of ui.showBombCards ?? []) {
            expect(entry.timeRemaining).toBeGreaterThan(0);
          }
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// SUITE 6: Understudy × All-59-Weapon Matrix
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT Layer 1 — Suite 6: Understudy × All-59-Weapon Matrix', () => {
  const NON_UNDERSTUDY_IDS = ALL_ARMORY_WEAPON_IDS.filter(id => id !== UNDERSTUDY_ID);

  it('ALL 59 non-Understudy Armory weapons charge understudy_mirror on real combat contribution and NEVER ignite vacuously on Turn 0', () => {
    expect(NON_UNDERSTUDY_IDS.length).toBe(59);

    const uncharged: string[] = [];
    for (let idx = 0; idx < NON_UNDERSTUDY_IDS.length; idx++) {
      const leftId = NON_UNDERSTUDY_IDS[idx];
      let s = startPbtFight({
        levelId: '2-1',
        seed: 700 + idx,
        weapons: [
          { id: leftId, level: 5 },
          { id: UNDERSTUDY_ID, level: 5 },
          // Add an extra ally weapon with an easy evolution when testing encore-mask
          ...(leftId === 'encore-mask' ? [{ id: 'blast-powder', level: 3 }] : []),
        ],
        equippedEvolutions: {
          [UNDERSTUDY_ID]: 'understudy:body-double', // understudy_mirror, target 3
          ...(leftId === 'encore-mask' ? { 'blast-powder': 'blast-powder:cluster-charge' } : {}),
        },
        attributes: ['shape', 'color', 'number'],
        boardSize: 12,
        timerSeconds: 120,
        hearts: 5,
        foeHp: 500_000,
      });
      // Ensure static 3-trait board so 1-diff weapons (`odd-one-out`, `collectors-album`) evaluate on all 3 traits
      if (s.attributes.length < 3) {
        s = {
          ...s,
          attributes: ['shape', 'color', 'number'],
          dimension: null,
          gear: { ...s.gear, albumPages: ['shape', 'color', 'number'] },
        };
      }

      const initTracker = s.weaponEvolutions.find(t => t.weaponId === UNDERSTUDY_ID)!;
      expect(initTracker).toBeDefined();
      // Turn-0 non-vacuity: NEVER already ignited at fight start!
      expect(initTracker.phase).toBe('charging');
      const startProg = initTracker.progress;

      // Boost base proc chances so low-chance proc weapons trigger deterministically within a few Sets
      s = {
        ...s,
        baseChances: {
          ...s.baseChances,
          ...(s.baseChances.explosionChance ? { explosionChance: 100 } : {}),
          ...(s.baseChances.laserChance ? { laserChance: 100 } : {}),
          ...(s.baseChances.fireSpreadChance ? { fireSpreadChance: 100 } : {}),
          ...(s.baseChances.ricochetChance ? { ricochetChance: 100 } : {}),
          ...(s.baseChances.echoChance ? { echoChance: 100 } : {}),
          ...(s.baseChances.healingChance ? { healingChance: 100 } : {}),
          ...(s.baseChances.coinGainChance ? { coinGainChance: 100 } : {}),
          ...(s.baseChances.timeGainChance ? { timeGainChance: 100 } : {}),
          ...(s.baseChances.hintGainChance ? { hintGainChance: 100 } : {}),
          ...(s.baseChances.graceGainChance ? { graceGainChance: 100 } : {}),
          ...(s.baseChances.boardGrowthChance ? { boardGrowthChance: 100 } : {}),
          ...(s.baseChances.connectionChance ? { connectionChance: 100 } : {}),
        },
        stats: {
          ...s.stats,
          ...(s.stats.explosionChance ? { explosionChance: 100 } : {}),
          ...(s.stats.laserChance ? { laserChance: 100 } : {}),
          ...(s.stats.fireSpreadChance ? { fireSpreadChance: 100 } : {}),
          ...(s.stats.ricochetChance ? { ricochetChance: 100 } : {}),
          ...(s.stats.echoChance ? { echoChance: 100 } : {}),
          ...(s.stats.healingChance ? { healingChance: 100 } : {}),
          ...(s.stats.coinGainChance ? { coinGainChance: 100 } : {}),
          ...(s.stats.timeGainChance ? { timeGainChance: 100 } : {}),
          ...(s.stats.hintGainChance ? { hintGainChance: 100 } : {}),
          ...(s.stats.graceGainChance ? { graceGainChance: 100 } : {}),
          ...(s.stats.boardGrowthChance ? { boardGrowthChance: 100 } : {}),
          ...(s.stats.connectionChance ? { connectionChance: 100 } : {}),
          effectCaps: {
            ...s.stats.effectCaps!,
            explosion: 100,
            laser: 100,
            fire: 100,
            ricochet: 100,
            echo: 100,
            healing: 100,
            coinGain: 100,
            timeGain: 100,
            hint: 100,
            graceGain: 100,
            boardGrowth: 100,
          },
        },
      };

      // Exercise the weapon's real combat mechanic:
      if (leftId === 'crystal-orb') {
        s = runReducer(s, { type: 'USE_HINT' });
      } else if (leftId === 'encore-mask') {
        s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
      } else if (leftId === 'devils-bargain') {
        // Lose 1 heart so Devil's Bargain missing-heart bonus activates, then match
        s = { ...s, hearts: Math.max(1, (s.maxHearts ?? 4) - 1) };
        s = playValidMatch(s);
      } else if (leftId === 'rainbow-charm' || leftId === 'catalyst-prism') {
        // Match an explicit Rainbow Set
        const rbBoard = [...s.board];
        rbBoard[0] = mkCard('rb-0', 'oval', 'red', 1);
        rbBoard[1] = mkCard('rb-1', 'diamond', 'green', 2);
        rbBoard[2] = mkCard('rb-2', 'squiggle', 'purple', 3);
        s = { ...s, board: rbBoard };
        s = runReducer(s, { type: 'MATCH', cards: [rbBoard[0], rbBoard[1], rbBoard[2]] });
      } else if (leftId === 'odd-one-out' || leftId === 'collectors-album') {
        // Match a 1-diff Set (same color, same shape, different numbers)
        const oddBoard = [...s.board];
        oddBoard[0] = mkCard('od-0', 'oval', 'red', 1);
        oddBoard[1] = mkCard('od-1', 'oval', 'red', 2);
        oddBoard[2] = mkCard('od-2', 'oval', 'red', 3);
        s = { ...s, board: oddBoard };
        s = runReducer(s, { type: 'MATCH', cards: [oddBoard[0], oddBoard[1], oddBoard[2]] });
      } else if (leftId === 'magnet') {
        const b = [...s.board];
        b[0] = mkCard('mg-0', 'oval', 'red', 1, { magnet: true });
        b[1] = mkCard('mg-1', 'diamond', 'green', 2);
        b[2] = mkCard('mg-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'bounty-poster') {
        const b = [...s.board];
        const wantedColor = s.gear.bounty?.attribute === 'color' ? (s.gear.bounty.value as Color) : 'red';
        s = { ...s, gear: { ...s.gear, bounty: { attribute: 'color', value: wantedColor, left: 3 } } };
        b[0] = mkCard('bp-0', 'oval', wantedColor, 1);
        b[1] = mkCard('bp-1', 'diamond', wantedColor, 2);
        b[2] = mkCard('bp-2', 'squiggle', wantedColor, 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'mirror-shard' || leftId === 'tightrope') {
        const b = [...s.board];
        b[0] = mkCard('ms-0', 'oval', 'red', 1);
        b[1] = mkCard('ms-1', 'diamond', 'green', 2);
        b[2] = mkCard('ms-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b, gear: { ...s.gear, lastSetSlots: [0, 1, 2] } };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'wild-card') {
        const b = [...s.board];
        b[0] = mkCard('wc-0', 'oval', 'red', 1, { isWild: true });
        b[1] = mkCard('wc-1', 'diamond', 'green', 2);
        b[2] = mkCard('wc-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'twin-seed') {
        const b = [...s.board];
        b[0] = mkCard('tw-0', 'oval', 'red', 1, { twinOf: 'tw-3' });
        b[1] = mkCard('tw-1', 'diamond', 'green', 2);
        b[2] = mkCard('tw-2', 'squiggle', 'purple', 3);
        b[3] = mkCard('tw-3', 'oval', 'red', 1, { twinOf: 'tw-0' });
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'fog-lantern') {
        const b = [...s.board];
        b[4] = { ...b[4], isFaceDown: true, fogFlipAt: s.elapsedMs + 200 };
        s = { ...s, board: b };
        s = runReducer(s, { type: 'TICK', ms: 500 });
      } else if (leftId === 'cursed-idol') {
        const b = [...s.board];
        b[0] = mkCard('cu-0', 'oval', 'red', 1, { doubler: true });
        b[1] = mkCard('cu-1', 'diamond', 'green', 2);
        b[2] = mkCard('cu-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'chain-gang') {
        const b = [...s.board];
        b[0] = mkCard('cg-0', 'oval', 'red', 1, { shackle: 'cg-1' });
        b[1] = mkCard('cg-1', 'diamond', 'green', 2, { shackle: 'cg-0' });
        b[2] = mkCard('cg-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'thorn-bush') {
        const b = [...s.board];
        b[0] = mkCard('th-0', 'oval', 'red', 1, { thornAt: s.elapsedMs + 5000 });
        b[1] = mkCard('th-1', 'diamond', 'green', 2);
        b[2] = mkCard('th-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'rust') {
        const b = [...s.board];
        b[0] = mkCard('ru-0', 'oval', 'red', 1, { rusted: true });
        b[1] = mkCard('ru-1', 'diamond', 'green', 2);
        b[2] = mkCard('ru-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'tar-pit') {
        const b = [...s.board];
        b[0] = mkCard('tp-0', 'oval', 'red', 1, { health: 2 });
        b[1] = mkCard('tp-1', 'diamond', 'green', 2);
        b[2] = mkCard('tp-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b, gear: { ...s.gear, tarRow: 0 } };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'decoy') {
        const b = [...s.board];
        b[0] = mkCard('dc-0', 'oval', 'red', 1, { decoyOf: 'dc-1' });
        b[1] = mkCard('dc-1', 'diamond', 'green', 2);
        b[2] = mkCard('dc-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'long-fuse') {
        const b = [...s.board];
        b[0] = mkCard('lf-0', 'oval', 'red', 1, { fuseHot: true, fuseAt: s.elapsedMs + 1000 });
        b[1] = mkCard('lf-1', 'diamond', 'green', 2);
        b[2] = mkCard('lf-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'ice-block') {
        const b = [...s.board];
        b[0] = mkCard('ib-0', 'oval', 'red', 1, { thawed: true });
        b[1] = mkCard('ib-1', 'diamond', 'green', 2);
        b[2] = mkCard('ib-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'greedy-chest') {
        const b = [...s.board];
        b[0] = mkCard('gc-0', 'oval', 'red', 1, { chest: 15 });
        b[1] = mkCard('gc-1', 'diamond', 'green', 2);
        b[2] = mkCard('gc-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'hot-potato') {
        const b = [...s.board];
        b[0] = mkCard('hp-0', 'oval', 'red', 1, { hot: true });
        b[1] = mkCard('hp-1', 'diamond', 'green', 2);
        b[2] = mkCard('hp-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else if (leftId === 'web-weaver' || leftId === 'echo-chamber') {
        // Match a linked card to trigger link_destroyed
        const b = [...s.board];
        b[0] = mkCard('ln-0', 'oval', 'red', 1);
        b[1] = mkCard('ln-1', 'diamond', 'green', 2);
        b[2] = mkCard('ln-2', 'squiggle', 'purple', 3);
        s = { ...s, board: b, connections: [mkConn(0, 4, 0)] };
        s = runReducer(s, { type: 'MATCH', cards: [b[0], b[1], b[2]] });
      } else {
        // Standard proc / rule / stat weapons: play up to 4 Sets (covers everyNthSet n=3..4 and war-drum)
        if (leftId === 'life-vessel' || leftId === 'mending-charm') {
          s = { ...s, hearts: Math.max(1, (s.maxHearts ?? 5) - 1) };
        }
        for (let k = 0; k < 4; k++) {
          s = playValidMatch(s);
          const cur = s.weaponEvolutions.find(t => t.weaponId === UNDERSTUDY_ID)!;
          if (cur.phase === 'active' || cur.progress > startProg) break;
        }
      }

      const endTracker = s.weaponEvolutions.find(t => t.weaponId === UNDERSTUDY_ID)!;
      const advanced = endTracker.phase === 'active' || endTracker.progress > startProg;
      if (!advanced) uncharged.push(leftId);
    }

    expect(uncharged).toEqual([]);
  });

  it('refireLeftWeapon finds valid Understudy when another sits at slot 0 and respects finite maxPerTurn/maxPerWave/maxPerFight caps', () => {
    const cappedRule: Rule = {
      trigger: { on: 'set' },
      effects: [{ do: 'coins', amount: 10 }],
      maxPerTurn: 1,
      maxPerFight: 1,
      callout: 'CappedOnce!',
    };
    const cappedWeapon: AdventureWeapon = {
      id: 'test-capped-left',
      name: 'Capped Relic',
      rarity: 'rare',
      level: 1,
      description: 'Capped once per fight',
      shortDescription: 'Capped once',
      price: 10,
      effects: {},
      rules: [cappedRule],
    };
    const understudyBase = getArmoryWeapon(UNDERSTUDY_ID)!;

    let s = startPbtFight({
      levelId: SANDBOX_LEVEL_ID,
      seed: 901,
      weapons: [{ id: UNDERSTUDY_ID, level: 3 }],
      equippedEvolutions: { [UNDERSTUDY_ID]: 'understudy:doppelganger-cast' }, // Holo Encore -> refireLeftWeapon(times: 2)
    });
    // Put an Understudy at slot 0 (no left neighbor), cappedWeapon at slot 1, and a valid Understudy at slot 2!
    s = {
      ...s,
      weapons: [understudyBase, cappedWeapon, understudyBase],
      coins: 0,
      board: s.board.map((c, idx) => (idx === 5 ? { ...c, holo: true } : c)),
    };
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: UNDERSTUDY_ID });

    // Play a manual Set with Holo Encore active -> refireLeftWeapon(d, 2) must find slot-2 Understudy
    // AND cap Capped Relic at maxPerTurn: 1 / maxPerFight: 1 (exactly 1 firing of +10 coins, NOT 2× = +20!)
    const coinsBefore = s.coins;
    const afterSet = playValidMatch(s);
    const ruleStateKey = 'w1:test-capped-left#0';
    expect(afterSet.ruleState[ruleStateKey]?.fightFirings).toBe(1);
    // Playing a second Set with another Holo card must NOT fire Capped Relic a second time (maxPerFight: 1)
    const afterSet2 = playValidMatch({
      ...afterSet,
      board: afterSet.board.map((c, idx) => (idx === 5 ? { ...c, holo: true } : c)),
    });
    expect(afterSet2.ruleState[ruleStateKey]?.fightFirings).toBe(1);
    expect(afterSet.coins).toBeGreaterThanOrEqual(coinsBefore + 10);
  });

  it('Tight Stage copies right neighbor at max(understudy.level, right.level) untuned strictly when boardLength < 12', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 6, max: 15 }),
        (usLevel, rightLevel, boardLen) => {
          const left = getArmoryWeapon('blast-powder', { 'blast-powder': { level: 1, tuning: {} } })!;
          const us = getArmoryWeapon(UNDERSTUDY_ID, { [UNDERSTUDY_ID]: { level: usLevel, tuning: {} } })!;
          const right = getArmoryWeapon('magnet', { magnet: { level: rightLevel, tuning: {} } })!;
          const weapons = [left, us, right];
          const activeTightStage = [
            {
              weaponId: UNDERSTUDY_ID,
              evoId: 'understudy:dress-rehearsal',
              phase: 'active' as const,
              progress: 4,
              target: 4,
              activeRemainingMs: 15000,
              durationMs: 20000,
              cooldownRemainingMs: 0,
              triggersCount: 1,
              almostReady: false,
            },
          ];

          const builds = {
            'blast-powder': { level: 1, tuning: {} },
            [UNDERSTUDY_ID]: { level: usLevel, tuning: {} },
            magnet: { level: rightLevel, tuning: {} },
          };
          const sources = liveSources({
            skillNodes: [],
            weapons,
            weaponEvolutions: activeTightStage,
            boardLength: boardLen,
            weaponBuilds: builds,
          });
          const rightCopySrc = sources.find(x => x.key === 'w1:magnet:right');
          const expectedLevel = Math.max(usLevel, rightLevel);
          const expectedMagnet = getArmoryWeapon('magnet', { magnet: { level: expectedLevel, tuning: {} } }) as AdventureWeapon;

          if (boardLen < 12) {
            expect(rightCopySrc).toBeDefined();
            expect(rightCopySrc?.source.modifiers?.magnetDamage).toBe(expectedMagnet.modifiers?.magnetDamage);
            const extras = understudyRightCopies(weapons, builds);
            expect(extras.length).toBe(1);
            expect((extras[0] as AdventureWeapon).modifiers?.magnetDamage).toBe(expectedMagnet.modifiers?.magnetDamage);
            // Combined modifiers include both original magnet + right-copied magnet
            const m = modifiersOf({
              skillNodes: [],
              weapons,
              weaponEvolutions: activeTightStage,
              boardLength: boardLen,
              weaponBuilds: builds,
            });
            expect(m.magnetDamage).toBe(
              ((right as AdventureWeapon).modifiers?.magnetDamage ?? 0) +
                (expectedMagnet.modifiers?.magnetDamage ?? 0)
            );
          } else {
            expect(rightCopySrc).toBeUndefined();
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });
});
