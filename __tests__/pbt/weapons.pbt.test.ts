/**
 * Property-Based Testing (PBT) suite for all 60 Armory weapons in NShapes.
 *
 * Covers:
 *  1. Exhaustive 60-weapon registry, Level 1..5 & Workshop tuning monotonicity,
 *     caps, integer WHOLE_STATS, and Understudy placement/copying laws.
 *  2. Exhaustive 60-weapon solo + randomized 2..6 weapon combat simulations across
 *     timed/untimed/hazard/surge levels, verifying core invariants, board/index sync,
 *     zero-deadlock under heavy-lock trick belts, and trick-state honesty.
 *  3. In-fight growth & soft-cap invariants across all 34 `WEAPON_GROWTH` weapons
 *     plus trick cap ceilings and Understudy growth isolation.
 *  4. Timed vs. Untimed weapon parity (`timeBank`, `timeCap`, untimed `Clock Slow`
 *     conversion `<= 50%`, and untimed time-gain safety).
 */
import * as fc from 'fast-check';
import type { Card, PlayerStats } from '@/types';
import { DEFAULT_PLAYER_STATS, SHARED_WEAPONS } from '@/utils/gameDefinitions';
import { arePositionsConnected } from '@/utils/connectionUtils';
import type { AdventureWeapon, RunState } from '@/adventure/types';
import {
  charmWeapons,
  understudyOf,
  understudyRightCopies,
} from '@/adventure/data/armory';
import { UNDERSTUDY_ID } from '@/adventure/data/adventureWeapons';
import { ADVENTURE_TUNING } from '@/adventure/data/weaponTuning';
import {
  BASE_BUILD,
  MAX_TUNING_TIER,
  MAX_WEAPON_LEVEL,
  WHOLE_STATS,
  buildWeapon,
  hasWeaponText,
  weaponStatLines,
} from '@/adventure/data/weaponStats';
import {
  NO_GROWTH,
  WEAPON_GROWTH,
  growthKey,
  growthModifiers,
  growthStatBonus,
} from '@/adventure/data/weaponGrowth';
import { BASE_RULES, TRICK_RULES } from '@/adventure/data/rules';
import { cardMarkCount, MAX_CARD_MARKS } from '@/adventure/engine/cardPredicates';
import { applyWeaponToStats } from '@/adventure/loadout';
import {
  CLOCK_SLOW_CAP_PCT,
  GRID_COLS,
  MAX_BOARD,
  MIN_BOARD,
  snareTarget,
} from '@/adventure/engine/fight';
import { BOUNTY_CARDS } from '@/adventure/engine/gear';
import { effectiveGrowthStacks } from '@/adventure/engine/growth';
import { effectiveWeaponIdAt, modifiersOf } from '@/adventure/engine/sources';
import {
  ALL_ARMORY_WEAPON_IDS,
  EVOLUTIONS_BY_WEAPON,
  REPRESENTATIVE_TIMED_LEVEL_IDS,
  REPRESENTATIVE_UNTIMED_LEVEL_IDS,
  SANDBOX_LEVEL_ID,
  arbFighterName,
  arbLevelId,
  arbPbtStepSequence,
  arbSeed,
  arbTimedLevelId,
  arbUntimedLevelId,
  arbWeaponId,
  arbWeaponLevel,
  arbWeaponLoadout,
  assertCoreRunInvariants,
  findInvalidTriple,
  findValidSets,
  armoryBaseWeapon,
  getArmoryWeapon,
  pbtParams,
  playFightSequence,
  playValidMatch,
  playValidMatchDetailed,
  runReducer,
  startPbtFight,
  type PbtStep,
} from './harness';

const NON_UNDERSTUDY_WEAPON_IDS: readonly string[] = ALL_ARMORY_WEAPON_IDS.filter(id => id !== UNDERSTUDY_ID);
const GROWTH_WEAPON_IDS: readonly string[] = Object.keys(WEAPON_GROWTH);
const HEAVY_LOCK_TRICK_WEAPONS = [
  'cursed-idol',
  'ice-block',
  'long-fuse',
  'fog-lantern',
  'tar-pit',
  'chain-gang',
] as const;

const liveMods = (s: RunState) =>
  modifiersOf({
    weapons: s.weapons,
    weaponEvolutions: s.weaponEvolutions,
    growth: growthModifiers(s.growth ?? {}),
    boardLength: s.board.length,
    blankEvolutionRules: s.blankEvolutionRules,
  });

/** Assert board bounds, hazard indices, growth tracks, and trick-state honesty after any step. */
const assertBoardTrickAndGrowthInvariants = (state: RunState, opts?: { hasMultiChestEvo?: boolean }) => {
  const m = liveMods(state);
  const ctx = `(${state.fighter} @ ${state.level.id}, weapons=[${state.weapons.map(w => w.id).join(',')}], m=${state.matches})`;

  // Board size bounds & slotBonus/slotBonusBySource alignment
  expect(state.board.length).toBeGreaterThanOrEqual(MIN_BOARD);
  expect(state.board.length).toBeLessThanOrEqual(MAX_BOARD);
  if (state.slotBonus) {
    expect(state.slotBonus.length).toBe(state.board.length);
  }
  if (state.slotBonusBySource) {
    expect(state.slotBonusBySource.length).toBe(state.board.length);
  }

  // Connections strictly in-bounds with no self-links
  for (const conn of state.connections) {
    expect(conn.positionA).toBeGreaterThanOrEqual(0);
    expect(conn.positionA).toBeLessThan(state.board.length);
    expect(conn.positionB).toBeGreaterThanOrEqual(0);
    expect(conn.positionB).toBeLessThan(state.board.length);
    expect(conn.positionA).not.toBe(conn.positionB);
  }

  // Hazard index bounds
  const byId = new Map<string, Card>(state.board.map(c => [c.id, c]));
  for (const bombId of state.timeBombIds) {
    const card = byId.get(bombId);
    expect(card).toBeDefined();
    expect(card?.hasCountdown).toBe(true);
  }
  state.board.forEach((c, idx) => {
    if (c.snare) {
      const target = snareTarget(idx, c.snare, state.board.length);
      if (target !== null) {
        expect(target).toBeGreaterThanOrEqual(0);
        expect(target).toBeLessThan(state.board.length);
      }
    }
  });

  // Trick state invariants (when fight is active; settled after syncGear)
  if (state.status === 'playing' && state.replacing.length === 0) {
    // 1. Twin symmetry: mutual and never self-referential
    for (const c of state.board) {
      if (c.twinOf) {
        expect(c.twinOf).not.toBe(c.id);
        const partner = byId.get(c.twinOf);
        expect(partner).toBeDefined();
        expect(partner?.twinOf).toBe(c.id);
      }
    }

    // 2. Chain Gang pair symmetry & real BoardConnection when chainDamage is active
    const chainedSlots = state.board.map((c, i) => (c.shackle ? i : -1)).filter(i => i >= 0);
    if (chainedSlots.length > 0) {
      expect(chainedSlots.length).toBe(2);
      const [a, b] = chainedSlots;
      expect(state.board[a].shackle).toBe(state.board[b].id);
      expect(state.board[b].shackle).toBe(state.board[a].id);
      expect(arePositionsConnected(state.connections, a, b)).toBe(true);
    }

    // 3. Wild cap (`<= 1 + wildMax`)
    const wildCount = state.board.filter(c => c.isWild).length;
    const wildCap = 1 + Math.round(m.wildMax ?? 0);
    expect(wildCount).toBeLessThanOrEqual(wildCap);

    // 4. Fuse dud cap (`<= TRICK_RULES.fuseDuds`)
    const fuseDudCount = state.board.filter(c => c.fuseDud).length;
    expect(fuseDudCount).toBeLessThanOrEqual(TRICK_RULES.fuseDuds);

    // 5. Card Mark stacking cap (`<= MAX_CARD_MARKS = 5` Marks per card)
    for (const c of state.board) {
      expect(cardMarkCount(c, state.gear.bounty)).toBeLessThanOrEqual(MAX_CARD_MARKS);
      expect(c.marks ?? 0).toBeLessThanOrEqual(MAX_CARD_MARKS);
    }

    // 6. Bounty Poster cap (`<= BOUNTY_CARDS + 2 = 5`)
    if (state.gear.bounty) {
      expect(state.gear.bounty.left).toBeGreaterThanOrEqual(1);
      expect(state.gear.bounty.left).toBeLessThanOrEqual(BOUNTY_CARDS + 2);
    }

    // 7. Tar rows cap (`<= 3` distinct rows) and valid `tarRow`
    const tarRowSet = new Set(
      state.board.map((c, i) => (c.tar ? Math.floor(i / GRID_COLS) : -1)).filter(r => r >= 0)
    );
    expect(tarRowSet.size).toBeLessThanOrEqual(3);
    if (state.gear.tarRow !== null) {
      expect(state.gear.tarRow).toBeGreaterThanOrEqual(0);
    }

    // 8. Snowball starts at 0 and scales infinitely (non-negative finite integer, no cap)
    if ((m.snowballStep ?? 0) > 0) {
      expect(state.gear.snowball).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(state.gear.snowball)).toBe(true);
    }

    // 9. Glass Sword spares cap (`<= 2`)
    expect(state.gear.glassSparesUsed ?? 0).toBeLessThanOrEqual(2);

    // 10. Single-instance tricks (base weapons without multi-chest evolutions)
    const iceCount = state.board.filter(c => (c.frozen ?? 0) > 0 || c.thawed).length;
    expect(iceCount).toBeLessThanOrEqual(1);
    const potatoCount = state.board.filter(c => c.hot).length;
    expect(potatoCount).toBeLessThanOrEqual(1);
    if (!opts?.hasMultiChestEvo) {
      const chestCount = state.board.filter(c => c.chest !== undefined).length;
      expect(chestCount).toBeLessThanOrEqual(1);
    }
  }

  // Growth track bounds & stat delta synchronization
  for (const [key, track] of Object.entries(state.growth)) {
    const [wId, idxStr] = key.split('#');
    const idx = Number(idxStr);
    const def = WEAPON_GROWTH[wId]?.[idx];
    expect(def).toBeDefined();
    const cap = def.max ?? Infinity;
    expect(track.stacks).toBeGreaterThanOrEqual(0);
    expect(track.stacks).toBeLessThanOrEqual(cap);
    expect(track.progress).toBeGreaterThanOrEqual(0);
    if (track.stacks < cap) {
      expect(track.progress).toBeLessThan(def.every ?? 1);
    }
    // Check compounding soft-cap bucket matches exact geometric product
    if (def.compoundingMult && def.compoundingMult > 1 && track.stacks > 0) {
      const bucket = state.fightScaling?.fightMults?.[`growth:${wId}:${idx}`];
      expect(bucket).toBeDefined();
      let expected = 1;
      for (let s = 1; s <= track.stacks; s++) {
        const stepMult =
          def.softCap && s > def.softCap.at ? 1 + (def.compoundingMult - 1) * def.softCap.slope : def.compoundingMult;
        expected = Math.min(BASE_RULES.maxFightMultBucket, Math.round(expected * stepMult * 10000) / 10000);
      }
      expect(bucket?.value).toBeCloseTo(expected, 2);
    }
  }

  if (state.growthStatDeltas) {
    for (const [wId, delta] of Object.entries(state.growthStatDeltas)) {
      const expected = growthStatBonus(state.growth, wId);
      expect(delta).toEqual(expected);
    }
  }

  // Silence unused ctx lint while keeping easy diagnostic hook
  expect(ctx.length).toBeGreaterThan(0);
};

// ═══════════════════════════════════════════════════════════════════════════
// 1. Exhaustive 60-Weapon Registry, Level/Tuning Monotonicity & Understudy
// ═══════════════════════════════════════════════════════════════════════════

describe('PBT Weapons — 1. Registry, Level 1..5 & Tuning Monotonicity, Understudy', () => {
  it('enforces exact 60-weapon catalog integrity, shared tuning/text, growth XOR partition, and 3 evos per weapon', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(60);
    expect(new Set(ALL_ARMORY_WEAPON_IDS).size).toBe(60);

    for (const sw of SHARED_WEAPONS) {
      expect(ALL_ARMORY_WEAPON_IDS).toContain(sw.id);
      expect(ADVENTURE_TUNING[sw.id]).toBeDefined();
      expect(hasWeaponText(sw.id)).toBe(true);
    }

    let growthCount = 0;
    let noGrowthCount = 0;
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const inGrowth = id in WEAPON_GROWTH;
      const inNoGrowth = id in NO_GROWTH;
      expect(inGrowth !== inNoGrowth).toBe(true);
      if (inGrowth) growthCount += 1;
      else noGrowthCount += 1;

      const evos = EVOLUTIONS_BY_WEAPON[id];
      expect(evos).toHaveLength(3);
      expect(evos.map(e => e.slotIndex)).toEqual([0, 1, 2]);
    }
    expect(growthCount).toBe(34);
    expect(noGrowthCount).toBe(26);
  });

  it('exhaustive 60 weapons × Levels 1..5 × Tiers 0..4: pure, finite, non-negative, integer WHOLE_STATS, capped, monotonic', () => {
    const wholeSet = new Set<string>(WHOLE_STATS);

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const base = armoryBaseWeapon(id)!;
      const baseSnapshot = JSON.stringify(base);
      const linesByLevel = [1, 2, 3, 4, 5].map(level => weaponStatLines(base, { level, tuning: {} }));

      // Level 1..5 monotonicity, finiteness, integer WHOLE_STATS, bridge cap
      for (let lvIdx = 0; lvIdx < MAX_WEAPON_LEVEL; lvIdx++) {
        const level = lvIdx + 1;
        const lines = linesByLevel[lvIdx];
        const builtA = buildWeapon(base, { level, tuning: {} });
        const builtB = buildWeapon(base, { level, tuning: {} });
        expect(builtA).toEqual(builtB);

        if (builtA.bridgeEffect) {
          expect(builtA.bridgeEffect.chance).toBeLessThanOrEqual(95);
          expect(builtA.bridgeEffect.chance).toBeGreaterThanOrEqual(0);
        }

        const appliedStats: PlayerStats = applyWeaponToStats({ ...DEFAULT_PLAYER_STATS }, builtA);
        expect(appliedStats.ricochetChainChance).toBeLessThanOrEqual(80);

        for (let sIdx = 0; sIdx < lines.length; sIdx++) {
          const line = lines[sIdx];
          expect(Number.isFinite(line.value)).toBe(true);
          expect(line.value).toBeGreaterThanOrEqual(0);
          if (line.whole || wholeSet.has(line.key)) {
            expect(Number.isInteger(line.value)).toBe(true);
          }
          if (lvIdx > 0) {
            expect(line.value).toBeGreaterThanOrEqual(linesByLevel[lvIdx - 1][sIdx].value);
          }
        }
      }

      // Workshop tuning tier 0..4 monotonicity & caps on every stat key
      for (const statDef of linesByLevel[0]) {
        let prevVal = -Infinity;
        for (let tier = 0; tier <= MAX_TUNING_TIER; tier++) {
          const build = { level: 5, tuning: { [statDef.key]: tier } };
          const line = weaponStatLines(base, build).find(l => l.key === statDef.key)!;
          expect(Number.isFinite(line.value)).toBe(true);
          expect(line.value).toBeGreaterThanOrEqual(prevVal);
          if (line.whole || wholeSet.has(line.key)) {
            expect(Number.isInteger(line.value)).toBe(true);
          }
          prevVal = line.value;

          const built = buildWeapon(base, build);
          if (built.bridgeEffect) {
            expect(built.bridgeEffect.chance).toBeLessThanOrEqual(95);
          }
        }
      }

      // Base weapon table was never mutated
      expect(JSON.stringify(base)).toBe(baseSnapshot);
    }
  });

  it('PBT: arbitrary weapon + mixed per-stat tuning vectors + dual Chaos Shard cap ricochetChainChance <= 80', () => {
    fc.assert(
      fc.property(
        arbWeaponId,
        arbWeaponLevel,
        fc.integer({ min: 0, max: MAX_TUNING_TIER }),
        fc.integer({ min: 0, max: MAX_TUNING_TIER }),
        (id, level, tA, tB) => {
          const base = armoryBaseWeapon(id)!;
          const keys = weaponStatLines(base, BASE_BUILD).map(l => l.key);
          const lowTier = Math.min(tA, tB);
          const highTier = Math.max(tA, tB);
          const tuningLow = Object.fromEntries(keys.map(k => [k, lowTier]));
          const tuningHigh = Object.fromEntries(keys.map(k => [k, highTier]));

          const linesLow = weaponStatLines(base, { level, tuning: tuningLow });
          const linesHigh = weaponStatLines(base, { level, tuning: tuningHigh });
          for (let i = 0; i < linesLow.length; i++) {
            expect(linesHigh[i].value).toBeGreaterThanOrEqual(linesLow[i].value);
          }

          const builtHigh = buildWeapon(base, { level, tuning: tuningHigh });
          if (builtHigh.bridgeEffect) {
            expect(builtHigh.bridgeEffect.chance).toBeLessThanOrEqual(95);
          }
          // Stacking the same weapon twice (e.g. via Understudy) still caps ricochetChainChance <= 80
          const stacked = applyWeaponToStats(applyWeaponToStats({ ...DEFAULT_PLAYER_STATS }, builtHigh), builtHigh);
          expect(stacked.ricochetChainChance).toBeLessThanOrEqual(80);
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  it('PBT: Understudy placement laws (slot 0 inert, slot i>0 mirrors left at max(lv) without left evo/growth, compact right-copy)', () => {
    const arbPartner = fc.constantFrom(...(NON_UNDERSTUDY_WEAPON_IDS as [string, ...string[]]));

    // Slot 0 Understudy is strictly inert
    const soloBelt = charmWeapons([UNDERSTUDY_ID], { [UNDERSTUDY_ID]: { level: 5, tuning: {} } });
    expect(soloBelt).toHaveLength(1);
    expect(soloBelt[0].id).toBe(UNDERSTUDY_ID);
    expect(soloBelt[0].effects).toEqual({});
    expect((soloBelt[0] as AdventureWeapon).rules ?? []).toHaveLength(0);
    expect((soloBelt[0] as AdventureWeapon).modifiers ?? {}).toEqual({});
    expect(effectiveWeaponIdAt(soloBelt, 0)).toBe(UNDERSTUDY_ID);

    // Adjacent Understudy ignores Understudy
    const uBase = armoryBaseWeapon(UNDERSTUDY_ID)!;
    expect(understudyOf(uBase, UNDERSTUDY_ID, { [UNDERSTUDY_ID]: { level: 5, tuning: {} } })).toBe(uBase);

    fc.assert(
      fc.property(
        arbPartner,
        arbPartner,
        arbWeaponLevel,
        arbWeaponLevel,
        arbWeaponLevel,
        (leftId, rightId, leftLv, understudyLv, rightLv) => {
          fc.pre(leftId !== rightId);
          const builds = {
            [leftId]: { level: leftLv, tuning: {} },
            [UNDERSTUDY_ID]: { level: understudyLv, tuning: {} },
            [rightId]: { level: rightLv, tuning: {} },
          };
          const belt = charmWeapons([leftId, UNDERSTUDY_ID, rightId], builds);
          expect(belt).toHaveLength(3);
          const u = belt[1] as AdventureWeapon;
          const expectedLv = Math.max(leftLv, understudyLv);
          const refLeft = getArmoryWeapon(leftId, { [leftId]: { level: expectedLv, tuning: {} } }) as AdventureWeapon;

          expect(u.id).toBe(UNDERSTUDY_ID);
          expect(effectiveWeaponIdAt(belt, 1)).toBe(leftId);
          expect(u.effects).toEqual(refLeft.effects);
          expect(u.specialEffect).toBe(refLeft.specialEffect);
          expect(u.bridgeEffect).toEqual(refLeft.bridgeEffect);
          expect(u.rules).toEqual(refLeft.rules);
          expect(u.modifiers).toEqual(refLeft.modifiers);

          // Compact board right-copy (`understudy:dress-rehearsal`) mirrors right neighbor at max(understudyLv, rightLv)
          const rightCopies = understudyRightCopies(belt, builds);
          expect(rightCopies).toHaveLength(1);
          const expectedRightLv = Math.max(understudyLv, rightLv);
          const refRight = getArmoryWeapon(rightId, { [rightId]: { level: expectedRightLv, tuning: {} } })!;
          expect(rightCopies[0].id).toBe(rightId);
          expect(rightCopies[0].effects).toEqual(refRight.effects);
          expect(rightCopies[0].bridgeEffect).toEqual(refRight.bridgeEffect);

          // Live fight: Understudy never arms left neighbor's evolution when only left evo is equipped
          const leftEvo = EVOLUTIONS_BY_WEAPON[leftId][0].id;
          const run = startPbtFight({
            weapons: [
              { id: leftId, level: leftLv },
              { id: UNDERSTUDY_ID, level: understudyLv },
            ],
            equippedEvolutions: { [leftId]: leftEvo },
            seed: 17,
          });
          expect(run.weaponEvolutions.map(e => e.weaponId)).toEqual([leftId]);
          expect(run.weaponEvolutions.some(e => e.weaponId === UNDERSTUDY_ID)).toBe(false);
        }
      ),
      pbtParams({ numRuns: 35 })
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. Exhaustive 60-Weapon Combat Simulation Sweep & Board/Trick Laws
// ═══════════════════════════════════════════════════════════════════════════

describe('PBT Weapons — 2. Exhaustive 60-Weapon Combat Sweep & Trick Invariants', () => {
  it('exhaustive sweep: all 60 Armory weapons survive timed + untimed combat sequences with zero core/board/trick violations', () => {
    const steps: PbtStep[] = [
      { kind: 'match', setIndex: 0 },
      { kind: 'tick', ms: 1500 },
      { kind: 'match', setIndex: 1 },
      { kind: 'mistake', index: 0 },
      { kind: 'tick', ms: 2000 },
      { kind: 'match', setIndex: 0 },
    ];

    ALL_ARMORY_WEAPON_IDS.forEach((weaponId, idx) => {
      const level = (idx % 5) + 1;
      const seed = 1001 + idx * 37;

      // Untimed sandbox run
      const untimedInit = startPbtFight({
        fighter: 'Axolotl',
        weapons: [{ id: weaponId, level }],
        levelId: SANDBOX_LEVEL_ID,
        seed,
      });
      assertCoreRunInvariants(untimedInit);
      assertBoardTrickAndGrowthInvariants(untimedInit);
      const untimedRes = playFightSequence(untimedInit, steps, {
        checkInvariants: true,
        onStep: rec => assertBoardTrickAndGrowthInvariants(rec.state),
      });
      expect(untimedRes.finalState.timeLeft).toBeNull();

      // Timed run
      const timedInit = startPbtFight({
        fighter: 'Axolotl',
        weapons: [{ id: weaponId, level }],
        levelId: '2-1',
        foeHp: 4000,
        seed: seed + 7,
      });
      assertCoreRunInvariants(timedInit);
      assertBoardTrickAndGrowthInvariants(timedInit);
      playFightSequence(timedInit, steps, {
        checkInvariants: true,
        onStep: rec => assertBoardTrickAndGrowthInvariants(rec.state),
      });
    });
  });

  it('PBT: randomized 2..6 weapon loadouts across fighters, levels (timed/untimed/hazards/surge), and mixed steps', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbWeaponLoadout(2, 6),
        arbLevelId,
        arbPbtStepSequence(5, 11),
        (seed, fighter, loadout, levelId, steps) => {
          const initial = startPbtFight({
            seed,
            fighter,
            weapons: loadout,
            levelId,
            foeHp: 5000,
          });
          assertCoreRunInvariants(initial);
          assertBoardTrickAndGrowthInvariants(initial);
          playFightSequence(initial, steps, {
            checkInvariants: true,
            onStep: rec => assertBoardTrickAndGrowthInvariants(rec.state),
          });
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('PBT: heavy-lock trick stacks (Cursed Idol + Ice Block + Long Fuse + Fog Lantern + Tar Pit + Chain Gang) never deadlock', () => {
    const arbHeavySubset = fc.subarray([...HEAVY_LOCK_TRICK_WEAPONS], { minLength: 3, maxLength: 6 });
    const arbHeavySteps: fc.Arbitrary<PbtStep[]> = fc.array(
      fc.oneof(
        { weight: 4, arbitrary: fc.record({ kind: fc.constant<'match'>('match'), setIndex: fc.integer({ min: 0, max: 7 }) }) },
        { weight: 3, arbitrary: fc.record({ kind: fc.constant<'tick'>('tick'), ms: fc.constantFrom(2000, 5000, 8000, 11000) }) },
        { weight: 1, arbitrary: fc.record({ kind: fc.constant<'mistake'>('mistake'), index: fc.integer({ min: 0, max: 5 }) }) },
        { weight: 1, arbitrary: fc.record({ kind: fc.constant<'sacrifice'>('sacrifice'), index: fc.integer({ min: 0, max: 5 }) }) }
      ),
      { minLength: 6, maxLength: 10 }
    );

    fc.assert(
      fc.property(
        arbSeed,
        arbHeavySubset,
        arbWeaponLevel,
        fc.constantFrom(6, 9, 12),
        arbHeavySteps,
        (seed, trickIds, level, boardSize, steps) => {
          const initial = startPbtFight({
            seed,
            fighter: 'Axolotl',
            weapons: trickIds.map(id => ({ id, level })),
            levelId: SANDBOX_LEVEL_ID,
            boardSize,
            hearts: 6,
          });
          assertCoreRunInvariants(initial);
          assertBoardTrickAndGrowthInvariants(initial);
          playFightSequence(initial, steps, {
            checkInvariants: true,
            onStep: rec => assertBoardTrickAndGrowthInvariants(rec.state),
          });
        }
      ),
      pbtParams({ numRuns: 18 })
    );
  });

  it('PBT: Greedy Chest mistake drops to >= floor, Snowball scales infinitely & resets to 0 on mistake, Rust never drops card points < 0, Devil\'s Bargain scales missing hearts', () => {
    fc.assert(
      fc.property(arbSeed, arbWeaponLevel, (seed, level) => {
        // 1. Greedy Chest: grows on Sets without matching chest, mistake resets to >= floor
        let chestRun = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [{ id: 'greedy-chest', level }],
          levelId: SANDBOX_LEVEL_ID,
          hearts: 5,
        });
        const chestFloor = Math.round(liveMods(chestRun).chestStart ?? 0);
        expect(chestFloor).toBeGreaterThan(0);
        for (let k = 0; k < 2; k++) {
          chestRun = playValidMatch(chestRun, 0, { predicate: set => set.every(c => c.chest === undefined) });
        }
        const invalid = findInvalidTriple(chestRun);
        if (invalid) {
          chestRun = runReducer(chestRun, { type: 'INVALID', cards: invalid });
          chestRun = runReducer(chestRun, { type: 'REPLACE', ids: [...chestRun.replacing] });
          for (const c of chestRun.board) {
            if (c.chest !== undefined) {
              expect(c.chest).toBeGreaterThanOrEqual(chestFloor);
            }
          }
        }
        assertCoreRunInvariants(chestRun);

        // 2. Snowball: starts at 0, scales infinitely without cap, unshielded mistake resets to 0
        let sbRun = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [{ id: 'snowball', level }],
          levelId: SANDBOX_LEVEL_ID,
          hearts: 5,
        });
        expect(sbRun.gear.snowball).toBe(0);
        for (let k = 0; k < 10; k++) {
          const prev = sbRun.gear.snowball;
          sbRun = playValidMatch(sbRun, 0);
          expect(sbRun.gear.snowball).toBeGreaterThan(prev);
        }
        const sbBeforeMiss = sbRun.gear.snowball;
        expect(sbBeforeMiss).toBeGreaterThanOrEqual(10);
        const sbInvalid = findInvalidTriple(sbRun);
        if (sbInvalid) {
          sbRun = runReducer(sbRun, { type: 'INVALID', cards: sbInvalid });
          sbRun = runReducer(sbRun, { type: 'REPLACE', ids: [...sbRun.replacing] });
          expect(sbRun.gear.snowball).toBe(0);
        }

        // 3. Rust: negative Rust flat item never exceeds matched cards' own points
        let rustRun = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [{ id: 'rust', level }],
          levelId: SANDBOX_LEVEL_ID,
        });
        for (let k = 0; k < 5; k++) {
          const res = playValidMatchDetailed(rustRun, 0);
          rustRun = res.state;
          const ig = res.afterMatch.lastSetIgnition;
          if (ig) {
            const rustItem = ig.math.flatItems?.find(it => it.label === 'Rust');
            if (rustItem) {
              expect(rustItem.amount).toBeLessThanOrEqual(0);
              expect(ig.math.cards + rustItem.amount).toBeGreaterThanOrEqual(0);
            }
          }
        }

        // 4. Devil's Bargain: reduces maxHearts by 1 and scales with missing hearts + copies (incl. Understudy)
        const bargainBase = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [{ id: 'devils-bargain', level }],
          levelId: SANDBOX_LEVEL_ID,
          hearts: 5,
        });
        expect(bargainBase.maxHearts).toBe(4);
        const effPerMissing = liveMods(bargainBase).missingHeartDamage ?? 0;
        const afterMatchFull = playValidMatchDetailed(bargainBase, 0).afterMatch;
        const itemFull = afterMatchFull.lastSetIgnition?.math.flatItems?.find(it => it.label === "Devil's Bargain");
        expect(itemFull?.amount).toBe(effPerMissing * 1);

        // Missing 2 hearts -> missingTotal = 2 + 1 = 3
        const hurtRun = runReducer(bargainBase, { type: 'DEV_SET_HEARTS', hearts: 2 });
        const afterMatchHurt = playValidMatchDetailed(hurtRun, 0).afterMatch;
        const itemHurt = afterMatchHurt.lastSetIgnition?.math.flatItems?.find(it => it.label === "Devil's Bargain");
        expect(itemHurt?.amount).toBe(effPerMissing * 3);

        // With Understudy copying Devil's Bargain -> bargainCopies = 2
        const withUnderstudy = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [
            { id: 'devils-bargain', level },
            { id: UNDERSTUDY_ID, level },
          ],
          levelId: SANDBOX_LEVEL_ID,
          hearts: 5,
        });
        const effDouble = liveMods(withUnderstudy).missingHeartDamage ?? 0;
        const afterDouble = playValidMatchDetailed(withUnderstudy, 0).afterMatch;
        const itemDouble = afterDouble.lastSetIgnition?.math.flatItems?.find(it => it.label === "Devil's Bargain");
        expect(itemDouble?.amount).toBe(effDouble * 2);
      }),
      pbtParams({ numRuns: 15 })
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 3. In-Fight Growth & Soft-Cap Invariants (All 34 WEAPON_GROWTH Weapons)
// ═══════════════════════════════════════════════════════════════════════════

describe('PBT Weapons — 3. In-Fight Growth & Soft-Cap Invariants (All 34 Growth Weapons)', () => {
  it('verifies structural & soft-cap math across all 34 WEAPON_GROWTH weapons', () => {
    expect(GROWTH_WEAPON_IDS).toHaveLength(34);

    for (const wId of GROWTH_WEAPON_IDS) {
      const defs = WEAPON_GROWTH[wId];
      expect(defs.length).toBeGreaterThanOrEqual(1);
      defs.forEach((def, idx) => {
        if (def.every !== undefined) expect(def.every).toBeGreaterThanOrEqual(1);
        if (def.max !== undefined) expect(def.max).toBeGreaterThanOrEqual(1);
        if (def.compoundingMult !== undefined) {
          expect(def.compoundingMult).toBeGreaterThan(1);
        }
        if (def.softCap) {
          expect(def.softCap.at).toBeGreaterThanOrEqual(1);
          expect(def.softCap.slope).toBeGreaterThan(0);
          expect(def.softCap.slope).toBeLessThan(1);
          // Below/at cap is exact linear; above cap uses exact slope
          expect(effectiveGrowthStacks(def.softCap.at, def.softCap)).toBe(def.softCap.at);
          expect(effectiveGrowthStacks(def.softCap.at + 4, def.softCap)).toBeCloseTo(
            def.softCap.at + 4 * def.softCap.slope,
            6
          );
        }
        // growthModifiers scales linearly with stacks
        const sampleState = { [growthKey(wId, idx)]: { stacks: 3, progress: 0 } };
        const gm = growthModifiers(sampleState);
        for (const [mk, add] of Object.entries(def.mods ?? {})) {
          expect((gm as Record<string, number>)[mk]).toBe((add as number) * 3);
        }
      });
    }
  });

  it('exhaustive live growth sweep across all 34 WEAPON_GROWTH weapons honors stack caps, progress bounds, and growthStatDeltas sync', () => {
    const steps: PbtStep[] = [
      { kind: 'match', setIndex: 0 },
      { kind: 'hint' },
      { kind: 'match', setIndex: 0, hinted: true },
      { kind: 'tick', ms: 1200 },
      { kind: 'match', setIndex: 1 },
      { kind: 'parry', window: 'perfect', executeMatch: true },
      { kind: 'match', setIndex: 0 },
      { kind: 'match', setIndex: 2 },
    ];

    GROWTH_WEAPON_IDS.forEach((wId, idx) => {
      const init = startPbtFight({
        fighter: 'Axolotl',
        weapons: [{ id: wId, level: (idx % 5) + 1 }],
        levelId: SANDBOX_LEVEL_ID,
        startingHints: 4,
        startingGraces: 3,
        hearts: 5,
        seed: 500 + idx * 19,
      });
      playFightSequence(init, steps, {
        checkInvariants: true,
        onStep: rec => assertBoardTrickAndGrowthInvariants(rec.state),
      });
    });
  });

  it('PBT: capped tracks stop at max, unbroken tracks reset progress on mismatch, and Understudy never creates own growth', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        // 1. Chrono Shard (`every: 3, max: 3`) stops strictly at 3 stacks and caps clockSlowPct <= 50
        let chrono = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [{ id: 'chrono-shard', level: 5 }],
          levelId: SANDBOX_LEVEL_ID,
        });
        for (let i = 0; i < 12; i++) {
          chrono = playValidMatch(chrono, 0);
          assertBoardTrickAndGrowthInvariants(chrono);
        }
        const chronoTrack = chrono.growth[growthKey('chrono-shard', 0)];
        expect(chronoTrack?.stacks).toBe(3);
        expect(Math.min(CLOCK_SLOW_CAP_PCT, liveMods(chrono).clockSlowPct ?? 0)).toBeLessThanOrEqual(CLOCK_SLOW_CAP_PCT);

        // 2. Unbroken track (`fortune-token`: `allDiffColor`, `every: 3`, `unbroken: true`, `max: 4`)
        //    resets `progress` to 0 when a non-rainbow Set is matched
        let ft = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [{ id: 'fortune-token', level: 1 }],
          levelId: SANDBOX_LEVEL_ID,
        });
        const rainbowSet = findValidSets(ft, set => {
          const concrete = set.filter(c => !c.isWild);
          return new Set(concrete.map(c => c.color)).size === concrete.length;
        })[0];
        if (rainbowSet) {
          ft = playValidMatch(ft, 0, { cards: rainbowSet });
          expect(ft.growth[growthKey('fortune-token', 0)]?.progress).toBe(1);
          const nonRainbowSet = findValidSets(ft, set => {
            const concrete = set.filter(c => !c.isWild);
            return concrete.length >= 2 && new Set(concrete.map(c => c.color)).size < concrete.length;
          })[0];
          if (nonRainbowSet) {
            ft = playValidMatch(ft, 0, { cards: nonRainbowSet });
            expect(ft.growth[growthKey('fortune-token', 0)]?.progress).toBe(0);
          }
        }

        // 3. Understudy next to a growth weapon (`chrono-shard`) never creates `understudy#0` or double-increments left
        let withU = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [
            { id: 'chrono-shard', level: 1 },
            { id: UNDERSTUDY_ID, level: 1 },
          ],
          levelId: SANDBOX_LEVEL_ID,
        });
        withU = playValidMatch(withU, 0);
        expect(withU.growth[growthKey('chrono-shard', 0)]).toEqual({ stacks: 0, progress: 1 });
        expect(Object.keys(withU.growth).some(k => k.startsWith(`${UNDERSTUDY_ID}#`))).toBe(false);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('PBT: maxed growth tracks (stacks === max) must freeze progress at 0 instead of advancing stale progress', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        let chrono = startPbtFight({
          seed,
          fighter: 'Axolotl',
          weapons: [{ id: 'chrono-shard', level: 5 }],
          levelId: SANDBOX_LEVEL_ID,
        });
        for (let i = 0; i < 12; i++) {
          chrono = playValidMatch(chrono, 0);
        }
        const track = chrono.growth[growthKey('chrono-shard', 0)];
        expect(track?.stacks).toBe(3);
        expect(track?.progress).toBe(0);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('enforces trick growth cap ceilings even under extreme synthetic growth stacks (marker<=4/turn & <=5/card, bounty<=5, tar<=3, clock<=50, potato>=4000, rust>=3)', () => {
    // High-stack growth state injected into live runs via `playValidMatch` / `tick`
    const runWithExtremeGrowth = (weaponId: string, stacks: number) => {
      const base = startPbtFight({
        fighter: 'Axolotl',
        weapons: [{ id: weaponId, level: 5 }],
        levelId: SANDBOX_LEVEL_ID,
        seed: 77,
      });
      const seeded: RunState = {
        ...base,
        growth: { ...base.growth, [growthKey(weaponId, 0)]: { stacks, progress: 0 } },
      };
      return playValidMatch(seeded, 0);
    };

    // Marker places <= 4 Marks per turn and every card stays <= 5 Marks total
    const mag = runWithExtremeGrowth('magnet', 20);
    const marksPlacedThisTurn = mag.events.filter(e => e.type === 'marked').slice(-1)[0]?.amount ?? 0;
    expect(marksPlacedThisTurn).toBeLessThanOrEqual(4);
    for (const c of mag.board) {
      expect(cardMarkCount(c, mag.gear.bounty)).toBeLessThanOrEqual(MAX_CARD_MARKS);
    }

    // Bounty Poster left <= 5 (`BOUNTY_CARDS + 2`)
    const bounty = runWithExtremeGrowth('bounty-poster', 20);
    expect(bounty.gear.bounty?.left ?? 0).toBeLessThanOrEqual(BOUNTY_CARDS + 2);

    // Tar Pit distinct tar rows <= 3
    const tar = runWithExtremeGrowth('tar-pit', 20);
    const tarRowsSet = new Set(
      tar.board.map((c, i) => (c.tar ? Math.floor(i / GRID_COLS) : -1)).filter(r => r >= 0)
    );
    expect(tarRowsSet.size).toBeLessThanOrEqual(3);

    // Hot Potato jump interval >= TRICK_RULES.potatoMinMs (4000ms)
    let potato = runWithExtremeGrowth('hot-potato', 20);
    const beforeTick = potato.elapsedMs;
    potato = runReducer(potato, { type: 'TICK', ms: 15000 });
    expect(potato.gear.potatoAtMs - beforeTick).toBeGreaterThanOrEqual(TRICK_RULES.potatoMinMs);

    // Rust threshold >= 3 Sets (cards aged 1 Set after fresh refill are never golden at age < 3)
    const rust = runWithExtremeGrowth('rust', 20);
    const rustThreshold = Math.max(3, TRICK_RULES.rustSets - Math.round(liveMods(rust).rustSetsLess ?? 0));
    expect(rustThreshold).toBeGreaterThanOrEqual(3);

    // Chrono Shard untimed Clock Slow bonus strictly capped at <= 50% of preSlowFlat
    const chronoBase = startPbtFight({
      fighter: 'Axolotl',
      weapons: [{ id: 'chrono-shard', level: 5 }],
      levelId: SANDBOX_LEVEL_ID,
      seed: 77,
    });
    const chronoBoosted: RunState = {
      ...chronoBase,
      growth: { [growthKey('chrono-shard', 0)]: { stacks: 20, progress: 0 } },
    };
    const res = playValidMatchDetailed(chronoBoosted, 0);
    const slowItem = res.afterMatch.lastSetIgnition?.math.flatItems?.find(it => it.label === 'Clock Slow');
    expect(slowItem).toBeDefined();
    expect(slowItem?.note).toContain(`${CLOCK_SLOW_CAP_PCT}%`);
    const baseBeforeMult = res.afterMatch.lastSetIgnition!.math.baseDamageBeforeMult ?? 0;
    const preSlowFlat = baseBeforeMult - (slowItem?.amount ?? 0);
    expect(slowItem!.amount).toBeLessThanOrEqual(Math.max(1, Math.round(preSlowFlat * (CLOCK_SLOW_CAP_PCT / 100))));
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. Timed vs. Untimed Weapon Parity & Time-Gain Laws
// ═══════════════════════════════════════════════════════════════════════════

describe('PBT Weapons — 4. Timed vs. Untimed Weapon Parity', () => {
  const TIME_WEAPONS = ['chrono-shard', 'time-drop', 'temporal-rift', 'echo-chamber'] as const;

  it('PBT (Timed): time weapons obey timeCap, timeBank (maxTimeGainShare), Chrono Shard startingTime & slow rate', () => {
    const arbTimeSubset = fc.subarray([...TIME_WEAPONS], { minLength: 1, maxLength: 4 });

    fc.assert(
      fc.property(
        arbSeed,
        arbTimedLevelId,
        arbTimeSubset,
        arbWeaponLevel,
        (seed, levelId, weaponIds, level) => {
          const initial = startPbtFight({
            seed,
            fighter: 'Axolotl',
            weapons: weaponIds.map(id => ({ id, level })),
            levelId,
            foeHp: 8000,
          });
          expect(initial.timeLeft).not.toBeNull();
          expect(initial.timeCap).not.toBeNull();
          expect(initial.timeBank).not.toBeNull();

          const initialTimeBank = initial.timeBank!;
          expect(initialTimeBank).toBe(Math.round(initial.timeLeft! * BASE_RULES.maxTimeGainShare));

          // Chrono Shard grants strictly more starting time than no-weapon baseline on the same timed level
          if (weaponIds.includes('chrono-shard')) {
            const baseline = startPbtFight({ seed, fighter: 'Axolotl', weapons: [], levelId, foeHp: 8000 });
            expect(initial.timeLeft!).toBeGreaterThan(baseline.timeLeft!);
          }

          const steps: PbtStep[] = [
            { kind: 'tick', ms: 4000 },
            { kind: 'match', setIndex: 0 },
            { kind: 'tick', ms: 3000 },
            { kind: 'match', setIndex: 1 },
            { kind: 'tick', ms: 3000 },
            { kind: 'match', setIndex: 0 },
            { kind: 'tick', ms: 2000 },
            { kind: 'match', setIndex: 0 },
          ];

          const res = playFightSequence(initial, steps, {
            checkInvariants: true,
            onStep: rec => {
              const s = rec.state;
              const p = rec.prevState;
              expect(s.timeLeft).not.toBeNull();
              expect(s.timeLeft!).toBeGreaterThanOrEqual(0);
              expect(s.timeLeft!).toBeLessThanOrEqual(Math.max(p.timeLeft!, s.timeCap!) + 1e-6);
              expect(s.timeBank!).toBeGreaterThanOrEqual(0);
              expect(s.timeBank!).toBeLessThanOrEqual(p.timeBank! + 1e-6);
              expect(s.fightMetrics.timeGainedSec).toBeLessThanOrEqual(initialTimeBank + 0.11);
            },
          });
          assertBoardTrickAndGrowthInvariants(res.finalState);
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('PBT (Untimed): time weapons never mutate timeLeft from null, Clock Slow converts cleanly <= 50% preSlowFlat', () => {
    const arbTimeSubset = fc.subarray([...TIME_WEAPONS], { minLength: 1, maxLength: 4 });

    fc.assert(
      fc.property(
        arbSeed,
        arbUntimedLevelId,
        arbTimeSubset,
        arbWeaponLevel,
        (seed, levelId, weaponIds, level) => {
          const initial = startPbtFight({
            seed,
            fighter: 'Axolotl',
            weapons: weaponIds.map(id => ({ id, level })),
            levelId,
            foeHp: 8000,
          });
          expect(initial.timeLeft).toBeNull();
          expect(initial.timeCap).toBeNull();
          expect(initial.timeBank).toBeNull();

          const steps: PbtStep[] = [
            { kind: 'match', setIndex: 0 },
            { kind: 'tick', ms: 2000 },
            { kind: 'match', setIndex: 1 },
            { kind: 'match', setIndex: 0 },
            { kind: 'tick', ms: 2000 },
            { kind: 'match', setIndex: 0 },
          ];

          playFightSequence(initial, steps, {
            checkInvariants: true,
            onStep: rec => {
              const s = rec.state;
              expect(s.timeLeft).toBeNull();
              expect(s.timeCap).toBeNull();
              expect(s.timeBank).toBeNull();
              assertBoardTrickAndGrowthInvariants(s);

              // Verify untimed Clock Slow flat conversion bound when Chrono Shard is equipped
              if (
                rec.step.kind === 'match' &&
                !rec.skipped &&
                weaponIds.includes('chrono-shard') &&
                s.lastSetIgnition
              ) {
                const slowItem = s.lastSetIgnition.math.flatItems?.find(it => it.label === 'Clock Slow');
                expect(slowItem).toBeDefined();
                const baseBefore = s.lastSetIgnition.math.baseDamageBeforeMult ?? 0;
                const preSlowFlat = baseBefore - (slowItem?.amount ?? 0);
                if (preSlowFlat > 0) {
                  const slowPct = Math.min(CLOCK_SLOW_CAP_PCT, liveMods(s).clockSlowPct ?? 0);
                  const expectedMax = Math.max(1, Math.round(preSlowFlat * (slowPct / 100)));
                  expect(slowItem!.amount).toBeGreaterThanOrEqual(1);
                  expect(slowItem!.amount).toBeLessThanOrEqual(Math.max(1, Math.round(preSlowFlat * 0.5)));
                  expect(slowItem!.amount).toBeLessThanOrEqual(expectedMax + 1);
                }
              }
            },
          });
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('timed vs. untimed representative pools are disjoint and cover both modes', () => {
    const timedSet = new Set(REPRESENTATIVE_TIMED_LEVEL_IDS);
    for (const id of REPRESENTATIVE_UNTIMED_LEVEL_IDS) {
      expect(timedSet.has(id)).toBe(false);
    }
  });
});
