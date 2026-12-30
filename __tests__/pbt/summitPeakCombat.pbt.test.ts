/**
 * Summit Peak PBT Suite 1 — Core Combat, Set Algebra, Crit Soundness,
 * Vitality / Phoenix Feather & Co-Op Trait-Shift Invariants.
 *
 * Properties:
 *  1. S3 Set permutation symmetry & `ensureLabBoardHasSet` zero-deadlock across
 *     board sizes `{6, 9, 12, 15, 18}`, trait counts `{2, 3, 4}`, and random seeds.
 *  2. `resolveLabMatch` under `deepFreeze(prevRun)` & `deepFreeze(prevFight)` across
 *     arbitrary fighters, weapon belts (1–6), relic stacks (0–8), and floors NEVER
 *     mutates inputs, NEVER emits `NaN`/`Infinity`, conserves exact step damage/coins,
 *     and satisfies `assertSummitPeakInvariants` + `buildLabFloorDamageStory` conservation.
 *  3. Crit algebra soundness (`critPct >= 100` -> guaranteed Crit `>= 2×`; `critPct >= 200`
 *     -> guaranteed 3×+ Super Crit; `critPct === 0` without `crossbow-sight` -> zero Crits).
 *  4. Vitality / Overheal, Phoenix Feather Second Wind, and Co-Op Boss HP Trait Shift /
 *     Caged KO / Gift invariants across random seeds.
 */
import * as fc from 'fast-check';
import type { Card,Color,Shading,Shape } from '@/types';
import { ATTRIBUTE_VALUES,isValidCombination } from '@/utils/gameUtils';
import { allSets } from '@/utils/setMath';
import { buildLabFloorDamageStory } from '@/lab/damageStory';
import { activeTraitMultiplier } from '@/lab/difficulty';
import {
applyCoopLabBossHp,
applyCoopLabGift,
applyLabMistake,
computeLabLiveStats,
createLabRun,
createLabRunForFighter,
ensureLabBoardHasSet,
isSlotAoEImmune,
LAB_MAX_CHAIN_STEPS,
maxLabWeaponsFor,
nextLabRand,
resolveLabMatch,
startLabFloor,
} from '@/lab/engine';
import type { LabRunState } from '@/lab/types';
import {
ALL_LAB_FIGHTERS,
arbLabBoardSize,
arbLabFighter,
arbLabFloor,
arbLabRelicLoadout,
arbLabSeed,
arbLabSmartGoal,
arbLabTraitSet,
arbLabWeaponBelt,
assertSummitPeakInvariants,
deepFreeze,
pbtParams,
selectLabSmartSet,
} from './summitPeakHarness';

const SHAPES: readonly Shape[] = ATTRIBUTE_VALUES.shape;
const COLORS: readonly Color[] = ATTRIBUTE_VALUES.color;
const NUMBERS: readonly (1 | 2 | 3)[] = ATTRIBUTE_VALUES.number;
const SHADINGS: readonly Shading[] = ATTRIBUTE_VALUES.shading;

const arbCard = (id: string): fc.Arbitrary<Card> =>
  fc.record({
    id: fc.constant(id),
    shape: fc.constantFrom(...(SHAPES as [Shape, ...Shape[]])),
    color: fc.constantFrom(...(COLORS as [Color, ...Color[]])),
    number: fc.constantFrom(...(NUMBERS as [1 | 2 | 3, ...(1 | 2 | 3)[]])),
    shading: fc.constantFrom(...(SHADINGS as [Shading, ...Shading[]])),
    selected: fc.constant(false),
  });

const makeRngFromSeed = (seed: number): (() => number) => {
  const ref = { rngState: seed | 0 };
  return () => nextLabRand(ref);
};

describe('Summit Peak Combat PBT', () => {
  it('Property 1: S3 Set symmetry & ensureLabBoardHasSet zero-deadlock across board sizes 6..18, 2–4 traits & seeds', () => {
    // 1a. Full S3 permutation symmetry on arbitrary 3-card triples & active trait sets
    fc.assert(
      fc.property(
        arbCard('p-0'),
        arbCard('p-1'),
        arbCard('p-2'),
        arbLabTraitSet,
        (a, b, c, attrs) => {
          const perms: Card[][] = [
            [a, b, c],
            [a, c, b],
            [b, a, c],
            [b, c, a],
            [c, a, b],
            [c, b, a],
          ];
          const expected = isValidCombination(perms[0], attrs).isValid;
          for (const perm of perms) {
            expect(isValidCombination(perm, attrs).isValid).toBe(expected);
          }
        }
      ),
      pbtParams({ numRuns: 80 })
    );

    // 1b. ensureLabBoardHasSet guarantees >= 1 Set, preserves length & unique IDs, and never mutates frozen board
    fc.assert(
      fc.property(
        arbLabBoardSize,
        arbLabTraitSet,
        arbLabSeed,
        (boardSize, activeAttrs, seed) => {
          const rng = makeRngFromSeed(seed);
          const rawBoard: Card[] = Array.from({ length: boardSize }, (_, i) => ({
            id: `raw-${i}`,
            shape: activeAttrs.includes('shape') ? SHAPES[Math.floor(rng() * 3)] : 'oval',
            color: activeAttrs.includes('color') ? COLORS[Math.floor(rng() * 3)] : 'red',
            number: activeAttrs.includes('number') ? NUMBERS[Math.floor(rng() * 3)] : 1,
            shading: activeAttrs.includes('shading') ? SHADINGS[Math.floor(rng() * 3)] : 'solid',
            selected: false,
          }));

          const frozenBoard = deepFreeze(rawBoard);
          const seqRef = { cardSeq: boardSize };
          const repaired = ensureLabBoardHasSet(frozenBoard, activeAttrs, rng, seqRef);

          expect(repaired).toHaveLength(boardSize);
          expect(new Set(repaired.map(c => c.id)).size).toBe(boardSize);
          expect(allSets(repaired, activeAttrs).length).toBeGreaterThanOrEqual(1);
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  it('Property 2: resolveLabMatch never mutates deepFrozen state, conserves step totals, and satisfies all invariants across random builds', () => {
    fc.assert(
      fc.property(
        arbLabFighter,
        arbLabWeaponBelt(1, 6),
        arbLabRelicLoadout(0, 8),
        arbLabFloor(1, 10),
        arbLabSeed,
        fc.array(arbLabSmartGoal, { minLength: 2, maxLength: 5 }),
        fc.integer({ min: 0, max: 6 }),
        (fighter, weapons, relics, floor, seed, goals, evoMask) => {
          const base = createLabRunForFighter(fighter, seed);
          const boundedWeapons = weapons.slice(0, maxLabWeaponsFor(base));
          const evolvedWeapons = boundedWeapons.filter((_, idx) => ((evoMask >> idx) & 1) === 1 && idx < 2);
          const customRun: LabRunState = {
            ...base,
            floor,
            weapons: boundedWeapons,
            evolvedWeapons,
            relics,
            coins: 60,
            attrs: { ...base.attrs, totalCoinsEarned: 60 },
          };

          const started = startLabFloor(deepFreeze(customRun));
          let curRun = started.run;
          let curFight = started.fight;
          assertSummitPeakInvariants(curRun, curFight, undefined, undefined, 'floor-start');

          for (let stepIdx = 0; stepIdx < goals.length; stepIdx++) {
            if (curFight.status !== 'playing') break;

            const prevRun = deepFreeze(curRun);
            const prevFight = deepFreeze({
              ...curFight,
              elapsedMs: curFight.elapsedMs + 2500,
            });
            const picked = selectLabSmartSet(prevFight, goals[stepIdx], seed + stepIdx);
            expect(picked).not.toBeNull();

            const res = resolveLabMatch(prevRun, prevFight, deepFreeze(picked!));
            expect(res.valid).toBe(true);
            expect(res.steps.length).toBeLessThanOrEqual(LAB_MAX_CHAIN_STEPS);
            expect(res.steps.reduce((s, x) => s + x.damageDelta, 0)).toBe(res.totalDamage);
            expect(res.steps.reduce((s, x) => s + x.coinsDelta, 0)).toBe(res.totalCoins);

            assertSummitPeakInvariants(res.run, res.fight, prevRun, prevFight, `match-${stepIdx}`);
            curRun = res.run;
            curFight = res.fight;
          }

          // Damage Story built from randomized fight conserves exact total damage & monotonicity!
          const story = buildLabFloorDamageStory(curRun, curFight.matchHistory, curFight.floor, curFight.enemy.name);
          expect(story.totalDamage).toBe(curFight.damageDealt);
          expect(story.sources.reduce((s, x) => s + x.totalDamage, 0)).toBe(curFight.damageDealt);
          for (let i = 1; i < story.points.length; i++) {
            expect(story.points[i].totalCumulative).toBeGreaterThanOrEqual(story.points[i - 1].totalCumulative);
          }

          // Terminal absorption: if fight ended, another match call is a frozen no-op
          if (curFight.status !== 'playing') {
            const frozenEndRun = deepFreeze(curRun);
            const frozenEndFight = deepFreeze(curFight);
            const anySet = allSets(frozenEndFight.board, frozenEndFight.activeAttributes)[0];
            const afterTerminal = resolveLabMatch(frozenEndRun, frozenEndFight, anySet);
            expect(afterTerminal.valid).toBe(false);
            expect(afterTerminal.run).toBe(frozenEndRun);
            expect(afterTerminal.fight).toBe(frozenEndFight);
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('Property 3: Crit algebra soundness (critPct >= 100 guarantees >= 2× Crit, >= 200 guarantees Super Crit, 0% rolls zero Crits)', () => {
    // March Hare forces Crit on 3rd Set; Crafty Platypus zeros bare Set match damage (`steps[0].damageDelta === 0`).
    const critBaseFighters = ALL_LAB_FIGHTERS.filter(f => f !== 'March Hare' && f !== 'Crafty Platypus');
    const arbCritBaseFighter = fc.constantFrom(...(critBaseFighters as [typeof critBaseFighters[number], ...typeof critBaseFighters]));

    // 3a. Guaranteed Crit (>= 100% via sniper-lens + executioners-crown + sharp-whetstone + glass-lance) scales >= 2×
    fc.assert(
      fc.property(
        arbCritBaseFighter,
        arbLabFloor(1, 6),
        arbLabSeed,
        fc.integer({ min: 0, max: 120 }),
        (fighter, floor, seed, extraCritPct) => {
          const base = createLabRun('fresh', seed, fighter);
          const zeroCritRun: LabRunState = {
            ...base,
            floor,
            weapons: [],
            relics: [],
            attrs: { ...base.attrs, startingLinks: 0, bonusCritPct: 0 },
          };
          const startedZero = startLabFloor(deepFreeze(zeroCritRun));
          const highHpFight = deepFreeze({
            ...startedZero.fight,
            foeHp: 999_999,
            foeMaxHp: 999_999,
            elapsedMs: 0,
          });
          const picked = allSets(highHpFight.board, highHpFight.activeAttributes)[0];

          // 0% Crit baseline: ZERO crits allowed!
          const zeroRes = resolveLabMatch(deepFreeze(startedZero.run), highHpFight, picked);
          expect(zeroRes.valid).toBe(true);
          expect(zeroRes.steps[0].isCrit).toBe(false);
          expect(zeroRes.steps[0].isSuperCrit).toBe(false);
          expect(zeroRes.fight.critsThisFight).toBe(0);
          expect(zeroRes.fight.superCritsThisFight).toBe(0);

          // 100%+ Crit build: sniper-lens + keen-dagger + executioners-crown (×2 Crit damage -> 4×) + sharp-whetstone + glass-lance + heart-siphon + extraCritPct
          const critRun: LabRunState = {
            ...startedZero.run,
            weapons: ['sniper-lens', 'keen-dagger'],
            relics: ['executioners-crown', 'sharp-whetstone', 'glass-lance', 'heart-siphon'],
            attrs: { ...startedZero.run.attrs, bonusCritPct: extraCritPct },
          };
          const critStats = computeLabLiveStats(critRun, highHpFight);
          expect(critStats.critPct).toBeGreaterThanOrEqual(100);
          expect(critStats.critMult).toBeGreaterThanOrEqual(4);

          const critRes = resolveLabMatch(deepFreeze(critRun), highHpFight, picked);
          expect(critRes.valid).toBe(true);
          expect(critRes.steps[0].isCrit).toBe(true);
          expect(critRes.fight.critsThisFight).toBeGreaterThanOrEqual(1);
          expect(critRes.steps[0].damageDelta).toBeGreaterThanOrEqual((zeroRes.steps[0].damageDelta - 0.5) * 4 - 0.5); // both are rounded

          // At >= 200% total Crit, Super Crit (5× with Executioner's Crown) is 100% guaranteed!
          if (critStats.critPct >= 200) {
            expect(critRes.steps[0].isSuperCrit).toBe(true);
            expect(critRes.fight.superCritsThisFight).toBeGreaterThanOrEqual(1);
            expect(critRes.steps[0].damageDelta).toBeGreaterThanOrEqual((zeroRes.steps[0].damageDelta - 0.5) * 5 - 0.5);
          }

          assertSummitPeakInvariants(critRes.run, critRes.fight, critRun, highHpFight, 'crit-algebra');
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('Property 4: Vitality / Overheal, Phoenix Feather Second Wind & Co-Op Boss HP Trait-Shift invariants across random seeds', () => {
    // 4a. Vitality Heal vs Full-HP Overheal (never exceeds maxHearts; Medic Pouch every 3rd Set & Overheal Cannon fire cleanly)
    fc.assert(
      fc.property(
        arbLabFighter,
        arbLabSeed,
        fc.boolean(),
        (fighter, seed, startAtFullHp) => {
          const base = createLabRunForFighter(fighter, seed);
          const maxHearts = Math.max(4, base.maxHearts);
          const startHearts = startAtFullHp ? maxHearts : maxHearts - 2;
          const vitRun: LabRunState = {
            ...base,
            weapons: [],
            relics: ['medic-pouch', 'overheal-cannon'],
            maxHearts,
            hearts: startHearts,
          };
          const started = startLabFloor(deepFreeze(vitRun));
          const prevRun = deepFreeze(started.run);
          const prevFight = deepFreeze({
            ...started.fight,
            matches: 4, // The next Set is the 5th: Medic Pouch heals
            foeHp: 999_999,
            foeMaxHp: 999_999,
          });
          const picked = allSets(prevFight.board, prevFight.activeAttributes)[0];
          const res = resolveLabMatch(prevRun, prevFight, picked);

          assertSummitPeakInvariants(res.run, res.fight, prevRun, prevFight, 'vitality-overheal');
          if (startAtFullHp) {
            expect(res.run.hearts).toBe(maxHearts);
            expect(res.fight.overhealsThisFight).toBeGreaterThanOrEqual(1);
            expect(res.fight.blastsThisFight).toBeGreaterThanOrEqual(1);
          } else {
            // Axolotl Echo can stack an extra +1 ♥ on the same turn, bounded cleanly at maxHearts
            expect(res.run.hearts).toBeGreaterThanOrEqual(startHearts + 1);
            expect(res.run.hearts).toBeLessThanOrEqual(maxHearts);
            expect(res.fight.healsThisFight).toBeGreaterThanOrEqual(1);
          }
        }
      ),
      pbtParams({ numRuns: 25 })
    );

    // 4b. Phoenix Feather Second Wind rescues once per wave, then second lethal mistake defeats
    fc.assert(
      fc.property(
        arbLabFighter,
        arbLabFloor(1, 8),
        arbLabSeed,
        (fighter, floor, seed) => {
          const base = createLabRunForFighter(fighter, seed);
          const phxRun: LabRunState = {
            ...base,
            floor,
            weapons: [],
            relics: ['phoenix-feather'],
            hearts: 1,
          };
          const started = startLabFloor(deepFreeze(phxRun));
          const bareFight = deepFreeze({ ...started.fight, shields: 0 });
          const frozenRun = deepFreeze(started.run);

          const res1 = applyLabMistake(frozenRun, bareFight);
          const wipeable = bareFight.board.filter(c => !isSlotAoEImmune(c, true));
          const wipeRaw = wipeable.reduce((sum, c) => sum + 9 * (c.material === 'glass' ? 2 : 1), 0);
          const expectedRescueDmg = wipeable.length > 0
            ? Math.round(
                wipeRaw *
                  computeLabLiveStats(frozenRun, bareFight).procDamageMult *
                  activeTraitMultiplier(bareFight.baseAttributes.length) *
                  (fighter === 'Crafty Platypus' ? 3 : 1)
              )
            : 0;
          expect(res1.phoenixSaved).toBe(true);
          expect(res1.defeated).toBe(false);
          expect(res1.run.hearts).toBe(Math.min(frozenRun.maxHearts, 1));
          expect(res1.fight.phoenixUsedThisFight).toBe(true);
          expect(res1.fight.damageDealt).toBeGreaterThanOrEqual(expectedRescueDmg);
          assertSummitPeakInvariants(res1.run, res1.fight, frozenRun, bareFight, 'phoenix-rescue');

          // Second lethal mistake in the same wave cannot reuse Phoenix Feather -> defeats run!
          const fragileRun = deepFreeze({ ...res1.run, hearts: 1 });
          const res2 = applyLabMistake(fragileRun, deepFreeze(res1.fight));
          if (res1.fight.status === 'playing') {
            expect(res2.phoenixSaved).toBeUndefined();
            expect(res2.defeated).toBe(true);
            expect(res2.fight.status).toBe('lost');
            expect(res2.run.phase).toBe('defeat');
            assertSummitPeakInvariants(res2.run, res2.fight, fragileRun, res1.fight, 'phoenix-second-lethal');
          }
        }
      ),
      pbtParams({ numRuns: 25 })
    );

    // 4c. Co-Op Party Scaling, Authoritative Boss HP Trait Shift, Caged KO & Ally Gifts
    fc.assert(
      fc.property(
        arbLabFighter,
        fc.constantFrom(2, 3, 6, 7, 8), // All shifting floors!
        fc.integer({ min: 1, max: 6 }),
        arbLabSeed,
        fc.constantFrom<'heal' | 'wild_card' | 'cleanse'>('heal', 'wild_card', 'cleanse'),
        (fighter, shiftFloor, partySize, seed, gift) => {
          const base = createLabRunForFighter(fighter, seed);
          // Exclude prism-veil so shiftTraits visibly change activeAttributes on floors 2/3/6/7/8
          const runIn: LabRunState = {
            ...base,
            floor: shiftFloor,
            weapons: base.weapons.filter(w => w !== 'prism-veil'),
            relics: [],
          };
          const solo = startLabFloor(deepFreeze(runIn));
          const coop = startLabFloor(deepFreeze(runIn), { coopPartySize: partySize });
          expect(coop.fight.foeMaxHp).toBe(solo.fight.foeMaxHp * partySize);
          assertSummitPeakInvariants(coop.run, coop.fight, undefined, undefined, 'coop-start');

          // Drop boss HP below shift threshold (keeping HP >= 1)
          const threshold = coop.fight.enemy.shiftAtHpPct ?? 0.5;
          const targetHp = Math.max(1, Math.floor(coop.fight.foeMaxHp * threshold) - 1);
          const shifted = applyCoopLabBossHp(deepFreeze(coop.run), deepFreeze(coop.fight), targetHp);
          expect(shifted.traitShifted).toBe(true);
          expect(shifted.fight.traitShifted).toBe(true);
          expect(shifted.fight.foeHp).toBe(targetHp);
          expect(allSets(shifted.fight.board, shifted.fight.activeAttributes).length).toBeGreaterThanOrEqual(1);
          assertSummitPeakInvariants(shifted.run, shifted.fight, coop.run, coop.fight, 'coop-shift');

          // A second lower HP sync never triggers a duplicate Trait Shift
          const shiftedAgain = applyCoopLabBossHp(
            deepFreeze(shifted.run),
            deepFreeze(shifted.fight),
            Math.max(1, targetHp - 5)
          );
          expect(shiftedAgain.traitShifted).toBe(false);
          assertSummitPeakInvariants(shiftedAgain.run, shiftedAgain.fight, shifted.run, shifted.fight, 'coop-shift-2');

          // Ally gift always preserves invariants under deepFreeze
          const gifted = applyCoopLabGift(deepFreeze(shiftedAgain.run), deepFreeze(shiftedAgain.fight), gift);
          assertSummitPeakInvariants(gifted.run, gifted.fight, shiftedAgain.run, shiftedAgain.fight, `coop-gift-${gift}`);

          // Lethal mistake in Co-Op cages player at 0 ♥ instead of instant defeat
          const coopLow = deepFreeze({ ...gifted.run, hearts: 1, relics: [] });
          const coopBare = deepFreeze({ ...gifted.fight, shields: 0 });
          const caged = applyLabMistake(coopLow, coopBare, { isCoop: true });
          expect(caged.caged).toBe(true);
          expect(caged.fight.caged).toBe(true);
          expect(caged.defeated).toBe(false);
          expect(caged.run.hearts).toBe(0);
          expect(caged.fight.status).toBe('playing');
          assertSummitPeakInvariants(caged.run, caged.fight, coopLow, coopBare, 'coop-caged');
        }
      ),
      pbtParams({ numRuns: 25 })
    );

    // Exact activeTraitMultiplier truth table, chain cap & empty DamageStory totalDamage conservation
    expect(LAB_MAX_CHAIN_STEPS).toBe(250);
    expect([1, 2, 3, 4, 5].map(n => activeTraitMultiplier(n))).toEqual([1, 1, 2, 8, 24]);
    expect([1, 2, 3, 4, 5].map(n => activeTraitMultiplier(n, { usedFullWild: true }))).toEqual([0.5, 0.5, 1, 4, 12]);
    const emptyStory = buildLabFloorDamageStory(createLabRunForFighter('Corgi', 77), [], 1, 'Empty Check');
    expect(emptyStory.totalDamage).toBe(0);
    expect(emptyStory.sources).toEqual([]);
  });
});
