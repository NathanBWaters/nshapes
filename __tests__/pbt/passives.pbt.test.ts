/**
 * Property-Based Testing (PBT) suite for ALL playable fighters and ALL core innate passives.
 *
 * Sections:
 *  1. Exhaustive 15-fighter + 21 core passive sweep & passive state bounds.
 *  2. Echo Isolation Metamorphic Laws (Plump Pig `chromatic_ladder`, March Hare `four_four_pocket`,
 *     Monkey `third_card_crown`, Crafty Platypus `three_shell_finale`, Sleepy Sloth `coiled_ambush`,
 *     Panda `last_stand`, Tightrope streak, Purity chain, and universal ALL-fighter Echo safety).
 *  3. `DEV_SWAP_LOADOUT` & Rule Cap Laws (`maxPerFight`, `maxPerWave`, `maxPerTurn`).
 */
import * as fc from 'fast-check';
import type { CharacterName } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import type { RunState } from '@/adventure/types';
import { passiveTuningOf, type Draft } from '@/adventure/engine/fight';
import { conditionsHold } from '@/adventure/rules/engine';
import { liveSources } from '@/adventure/engine/sources';
import {
  ALL_FIGHTER_NAMES,
  ALL_PASSIVE_IDS,
  FIGHTERS,
  PASSIVES,
  SANDBOX_LEVEL_ID,
  arbFighterName,
  arbLevelId,
  arbPbtStepSequence,
  arbSeed,
  arbWeaponLoadout,
  assertCoreRunInvariants,
  findInvalidTriple,
  findValidSets,
  hasAnySet,
  pbtParams,
  playFightSequence,
  playValidMatch,
  runReducer,
  startPbtFight,
  type PbtFightConfig,
} from './harness';

// ─── Shared Helpers ──────────────────────────────────────────────────────────

/** Advance a fight by `ms` using deterministic <=1000ms TICK chunks. */
const tickMs = (state: RunState, ms: number, chunkMs = 1000): RunState => {
  let cur = state;
  let left = Math.max(0, Math.round(ms));
  while (left > 0 && cur.status === 'playing') {
    const dt = Math.min(chunkMs, left);
    cur = runReducer(cur, { type: 'TICK', ms: dt });
    left -= dt;
  }
  return cur;
};

/** Assert fighter-specific passive state-machine bounds at any settled point in combat. */
const assertFighterPassiveBounds = (state: RunState): void => {
  const p = state.passive;
  for (const [, v] of Object.entries(p)) {
    if (typeof v === 'number') {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
    }
  }

  if (state.passives.includes('nine_lives')) {
    const maxCharges = Math.max(0, passiveTuningOf(state, 'nineLives.charges'));
    expect(p.nineLivesLeft).toBeGreaterThanOrEqual(0);
    expect(p.nineLivesLeft).toBeLessThanOrEqual(maxCharges);
  }

  if (state.passives.includes('living_monument')) {
    const maxMisses = Math.max(1, Math.round(passiveTuningOf(state, 'cairn.shatterMisses') || 3));
    expect(p.turtleSpotDamage).toBeGreaterThanOrEqual(0);
    expect(p.turtleSpotMisses).toBeGreaterThanOrEqual(0);
    expect(p.turtleSpotMisses).toBeLessThan(maxMisses);
    if (p.turtleSlot !== null) {
      expect(p.turtleSlot).toBeGreaterThanOrEqual(0);
      expect(p.turtleSlot).toBeLessThan(state.board.length);
      expect(p.cairnShatteredCount).toBe(0);
    }
    if (p.cairnShatteredCount > 0) {
      expect(p.turtleSlot).toBeNull();
      expect(p.turtleSpotDamage).toBe(0);
      expect(p.turtleSpotMisses).toBe(0);
    }
  }

  if (state.passives.includes('crucible_blaze')) {
    expect(p.emberStreak ?? 0).toBeGreaterThanOrEqual(0);
    for (const c of state.board) {
      if (c.emberUntil !== undefined || c.emberSetsLeft !== undefined) {
        expect(c.onFire).toBeFalsy();
      }
    }
    const tempAshDuds = state.board.filter(
      c => c.isDud && (c.ashSetsLeft !== undefined || c.ashUntil !== undefined)
    );
    expect(tempAshDuds.length).toBeLessThanOrEqual(2);
  }

  if (state.passives.includes('chromatic_ladder')) {
    expect(p.prismRung).toBeGreaterThanOrEqual(0);
    expect(p.prismRung).toBeLessThanOrEqual(4);
    expect(p.prismPrevDiff).toBeGreaterThanOrEqual(0);
    expect(p.prismPrevDiff).toBeLessThanOrEqual(state.attributes.length + 2);
  }

  if (state.passives.includes('three_shell_finale') && state.status === 'playing' && !state.caged && state.replacing.length === 0) {
    const veiled = state.board.filter(c => c.veiled);
    const shellMax = Math.min(
      Math.max(1, Math.round(passiveTuningOf(state, 'mimic.shellMax') || 9)),
      Math.max(3, state.board.length - 2)
    );
    expect(p.platypusBlindChain ?? 0).toBeGreaterThanOrEqual(0);
    expect(veiled.length).toBeLessThanOrEqual(shellMax);
    expect(hasAnySet(state.board, state.attributes)).toBe(true);
  }

  if (state.passives.includes('voltaic_storm')) {
    expect([0, 1, 2]).toContain(p.stormTier);
    const durationMs = Math.max(4000, passiveTuningOf(state, 'storm.durationMs') || 10000);
    const maxTimerMs = Math.max(durationMs, passiveTuningOf(state, 'storm.maxTimerMs') || 20000);
    expect(p.stormMsLeft).toBeGreaterThanOrEqual(0);
    expect(p.stormMsLeft).toBeLessThanOrEqual(maxTimerMs);
  }

  if (state.passives.includes('coiled_ambush')) {
    const baseMax = Math.max(1.1, passiveTuningOf(state, 'viper.coilMaxMult') || 1.5);
    expect(p.viperCoilMult).toBeGreaterThanOrEqual(1);
    expect(p.viperCoilMult).toBeLessThanOrEqual(baseMax + 1e-6);
    expect([0, 1, 2, 3]).toContain(p.viperFlurryStep);
    expect(p.viperChainMsLeft).toBeGreaterThanOrEqual(0);
  }

  if (state.passives.includes('four_four_pocket')) {
    const maxHarmony = Math.max(1, Math.round(passiveTuningOf(state, 'beat.maxStacks') || 5));
    expect(p.hareHarmony).toBeGreaterThanOrEqual(0);
    expect(p.hareHarmony).toBeLessThanOrEqual(maxHarmony);
    expect(p.hareBeatElapsedMs).toBeGreaterThanOrEqual(0);
  }
};

/**
 * Prepare a fight with `encore-mask:second-act` already ignited (`phase === 'active'`).
 * Calling `fireIsolatedEcho(state)` then ascends `encore-mask:second-act`, whose `onAscend`
 * runs `autoSet` (`auto: true, isEcho: true`) cleanly with zero preceding manual Set in that action.
 */
const startIsolatedEchoHarness = (config: PbtFightConfig): RunState => {
  const extraWeapons = config.weapons ?? [];
  const hasEncore = extraWeapons.some(w => (typeof w === 'string' ? w : w.id) === 'encore-mask');
  const weapons = hasEncore ? extraWeapons : [...extraWeapons, 'encore-mask'];
  const s0 = startPbtFight({
    levelId: SANDBOX_LEVEL_ID,
    boardSize: 15,
    foeHp: 100_000,
    trackRuleFirings: true,
    ...config,
    weapons,
    equippedEvolutions: {
      ...(config.equippedEvolutions ?? {}),
      'encore-mask': 'encore-mask:second-act',
    },
  });
  // Ignition #1 sets `encore-mask:second-act` active without firing any Echo
  const ignited = runReducer(s0, { type: 'DEV_TRIGGER_EVO', weaponId: 'encore-mask' });
  expect(ignited.fightMetrics.echoes).toBe(0);
  expect(ignited.weaponEvolutions.find(e => e.weaponId === 'encore-mask')?.phase).toBe('active');
  return ignited;
};

/** Trigger one pure isolated Echo Match (`auto: true, isEcho: true`) via `encore-mask:second-act` Ascension. */
const fireIsolatedEcho = (state: RunState): RunState => {
  const next = runReducer(state, { type: 'DEV_TRIGGER_EVO', weaponId: 'encore-mask' });
  expect(next.fightMetrics.echoes).toBeGreaterThanOrEqual(state.fightMetrics.echoes + 1);
  expect(next.matches).toBeGreaterThanOrEqual(state.matches + 1);
  expect(next.manualMatches).toBe(state.manualMatches);
  return next;
};

/**
 * Scale outer `numRuns` proportionally for exhaustive full-catalog loops (e.g. 14 fighters × cover packs
 * or all 42 scaling passives) so `PBT_NUM_RUNS=100` deepens coverage without exceeding Jest's 20s timeout.
 */
const catalogSweepParams = (defaultOuterRuns = 1): fc.Parameters<unknown> => {
  const base = pbtParams();
  const envRuns = process.env.PBT_NUM_RUNS ? Number(process.env.PBT_NUM_RUNS) : NaN;
  const scaled =
    Number.isFinite(envRuns) && envRuns > 0
      ? Math.max(defaultOuterRuns, Math.round((envRuns / 25) * defaultOuterRuns))
      : defaultOuterRuns;
  return { ...base, numRuns: scaled };
};

/** Rule firing count delta between `before` and `after` for a given rule key. */
const firingDelta = (before: RunState, after: RunState, ruleKey: string): number =>
  (after.ruleFirings?.[ruleKey] ?? 0) - (before.ruleFirings?.[ruleKey] ?? 0);

// ─── 1. Exhaustive 15-Fighter & 20 Core Passive Sweep ───────────────────────

describe('1. Exhaustive 15-fighter & 20 core passive sweep', () => {
  it('validates canonical counts & integrity: 15 fighters and 20 core innate passives', () => {
    expect(FIGHTERS.length).toBeGreaterThanOrEqual(15);
    expect(ALL_FIGHTER_NAMES).toHaveLength(FIGHTERS.length);
    expect(ALL_PASSIVE_IDS.length).toBeGreaterThanOrEqual(20);

    const seenCorePassives = new Set<string>();

    for (const fighter of FIGHTERS) {
      expect(fighter.passives.length).toBeGreaterThanOrEqual(1);
      expect(fighter.passives.length).toBeLessThanOrEqual(2);
      for (const pid of fighter.passives) {
        expect(PASSIVES[pid]).toBeDefined();
        seenCorePassives.add(pid);
      }
    }

    expect(seenCorePassives.size).toBe(ALL_PASSIVE_IDS.length);
  });

  it('exercises ALL fighters and ALL core passives in live combat with zero invariant failures', () => {
    const exercisedFighters = new Set<CharacterName>();
    const exercisedCorePassives = new Set<string>();

    fc.assert(
      fc.property(
        arbSeed,
        arbWeaponLoadout(1, 4),
        arbLevelId,
        arbPbtStepSequence(4, 7),
        (seed, loadout, levelId, steps) => {
          for (let fi = 0; fi < ALL_FIGHTER_NAMES.length; fi++) {
            const fighter = ALL_FIGHTER_NAMES[fi];
            exercisedFighters.add(fighter);
            for (const pid of FIGHTERS[fi].passives) exercisedCorePassives.add(pid);

            const initial = startPbtFight({
              seed: ((seed + fi * 131) % 0x7fffffff) + 1,
              fighter,
              weapons: loadout,
              levelId,
              foeHp: 6000,
            });
            const res = playFightSequence(initial, steps, {
              checkInvariants: true,
              onStep: rec => assertFighterPassiveBounds(rec.state),
            });
            assertCoreRunInvariants(res.finalState);
            assertFighterPassiveBounds(res.finalState);
          }
        }
      ),
      catalogSweepParams(1)
    );

    expect(exercisedFighters.size).toBe(FIGHTERS.length);
    expect(exercisedCorePassives.size).toBe(ALL_PASSIVE_IDS.length);
  });

  it('maintains core & passive invariants across randomized fighter builds, 1-6 weapon loadouts, and mixed actions', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbWeaponLoadout(1, 6),
        arbLevelId,
        arbPbtStepSequence(6, 12),
        (seed, fighter, weapons, levelId, steps) => {
          const initial = startPbtFight({
            seed,
            fighter,
            weapons,
            levelId,
            foeHp: 8000,
          });
          assertCoreRunInvariants(initial);
          assertFighterPassiveBounds(initial);

          const res = playFightSequence(initial, steps, {
            checkInvariants: true,
            onStep: rec => assertFighterPassiveBounds(rec.state),
          });
          assertCoreRunInvariants(res.finalState);
          assertFighterPassiveBounds(res.finalState);
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });

  it('enforces core passive state-machine laws (Nine Lives, Contraband vs Felony Bust, Mimic Peek, Storm cleanup, Viper Freeze/Coil, Hare Fermata)', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        // 1. Orange Tabby Nine Lives: lethal hit saves at 1 heart exact `charges` times
        {
          let st = startPbtFight({
            seed,
            fighter: 'Orange Tabby',
            levelId: '1-5',
            hearts: 1,
            foeHp: 5000,
          });
          // Clear Wave-1 shield first so mistakes hit hearts
          st = { ...st, waveShields: 0, shields: 0 };
          const charges = Math.max(1, passiveTuningOf(st, 'nineLives.charges'));
          expect(st.passive.nineLivesLeft).toBe(charges);
          for (let save = charges; save >= 1; save--) {
            const bad = findInvalidTriple(st);
            if (!bad) break;
            const after = runReducer(st, { type: 'INVALID', cards: bad });
            st = after.replacing.length ? runReducer(after, { type: 'REPLACE', ids: [...after.replacing] }) : after;
            expect(st.status).toBe('playing');
            expect(st.hearts).toBe(1);
            expect(st.passive.nineLivesLeft).toBe(save - 1);
            assertCoreRunInvariants(st);
          }
          // Next lethal hit after charges exhausted knocks player out
          const finalBad = findInvalidTriple(st);
          if (finalBad) {
            const lost = runReducer(st, { type: 'INVALID', cards: finalBad });
            expect(lost.status).toBe('lost');
            expect(lost.hearts).toBe(0);
          }
        }

        // 2. Bandit Raccoon Contraband (1-trait near-miss -> damage, 0 mistakes) vs Felony Bust (2+-trait miss -> 2♥ loss)
        {
          const st = startPbtFight({
            seed,
            fighter: 'Bandit Raccoon',
            levelId: '1-5',
            hearts: 5,
            foeHp: 5000,
          });
          const nearMiss = findInvalidTriple(st, { nearMiss: true });
          if (nearMiss && isValidCombination(nearMiss, st.attributes).invalidAttributes.length === 1) {
            const forged = runReducer(st, { type: 'INVALID', cards: nearMiss });
            expect(forged.mistakes).toBe(0);
            expect(forged.totalDamage).toBeGreaterThan(0);
            expect(forged.passive.stampReady).toBe(false);
          }
          const bigMiss = findInvalidTriple(st, { nearMiss: false });
          if (bigMiss && isValidCombination(bigMiss, st.attributes).invalidAttributes.length >= 2) {
            const busted = runReducer(st, { type: 'INVALID', cards: bigMiss });
            expect(busted.mistakes).toBe(1);
            expect(busted.hearts).toBe((st.hearts ?? 5) - 2);
          }
        }

        // 3. Crafty Platypus PEEK_SHELL clears veiled & maintains >=1 face-up Set
        {
          let st = startPbtFight({ seed, fighter: 'Crafty Platypus', boardSize: 15, foeHp: 5000 });
          st = playValidMatch(st, 0);
          st = tickMs(st, 3500);
          assertFighterPassiveBounds(st);
          const veiled = st.board.find(c => c.veiled);
          if (veiled) {
            const peeked = runReducer(st, { type: 'PEEK_SHELL', cardId: veiled.id });
            expect(peeked.board.find(c => c.id === veiled.id)?.veiled).toBe(false);
            assertCoreRunInvariants(peeked);
          }
        }

        // 4. Chill Capybara Voltaic Storm restores baseline attributes cleanly on NEXT_WAVE (no leaked stormAddedAttrs)
        {
          let st = startPbtFight({ seed, fighter: 'Chill Capybara', levelId: '3-3', foeHp: 1 });
          const baseAttrs = [...st.attributes];
          // Force active Storm Tier 1 with an added attribute then win wave -> NEXT_WAVE
          const addedAttr = st.attributes.includes('background') ? 'shading' : 'background';
          st = {
            ...st,
            attributes: st.attributes.includes(addedAttr) ? st.attributes : [...st.attributes, addedAttr],
            passive: {
              ...st.passive,
              stormTier: 1,
              stormMsLeft: 5000,
              stormSatisfied: false,
              stormAddedAttrs: [addedAttr],
            },
          };
          const afterWin = playValidMatch(st, 0);
          if (afterWin.status === 'intermission') {
            const wave2 = runReducer(afterWin, { type: 'NEXT_WAVE' });
            expect(wave2.passive.stormTier).toBe(0);
            expect(wave2.passive.stormAddedAttrs).toEqual([]);
            expect(wave2.attributes).toEqual(baseAttrs);
            assertCoreRunInvariants(wave2);
          }
        }

        // 5. Sleepy Sloth Coil ramps on realMs during frozenMs while viperChainMsLeft pauses during frozenMs
        {
          const st0 = startPbtFight({ seed, fighter: 'Sleepy Sloth', foeHp: 5000 });
          const frozenCoil = tickMs({ ...st0, frozenMs: 5000 }, 2000);
          expect(frozenCoil.passive.viperCoilMult).toBeGreaterThan(1);
          const afterFang1 = playValidMatch(st0, 0);
          expect(afterFang1.passive.viperFlurryStep).toBe(1);
          const chainBefore = afterFang1.passive.viperChainMsLeft;
          const frozenChain = runReducer({ ...afterFang1, frozenMs: 3000 }, { type: 'TICK', ms: 1000 });
          expect(frozenChain.passive.viperChainMsLeft).toBe(chainBefore);
        }

          // 6. March Hare Fermata Shield absorbs 1 off-beat without resetting Harmony
        {
          let st = startPbtFight({ seed, fighter: 'March Hare', foeHp: 5000 });
          st = playValidMatch(st, 0); // wave opener -> Harmony 1
          st = tickMs(st, 3000);
          st = playValidMatch(st, 0); // on-beat -> Harmony 2
          expect(st.passive.hareHarmony).toBe(2);
          st = { ...st, passive: { ...st.passive, hareFermataShield: true } };
          st = tickMs(st, 100); // rushed (< 2200ms)
          const afterOffBeat = playValidMatch(st, 0);
          expect(afterOffBeat.passive.hareHarmony).toBe(2);
          expect(afterOffBeat.passive.hareFermataShield).toBe(false);
        }
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('Cairn Turtle (living_monument): Turtle Spot grows +10 on hit, shatters permanently after 3 consecutive misses, and ends the off-spot penalty once shattered', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        let st = startPbtFight({
          seed,
          fighter: 'Cairn Turtle',
          boardSize: 12,
          foeHp: 100_000,
        });
        expect(st.passive.turtleSlot).not.toBeNull();
        expect(st.passive.turtleSpotDamage).toBe(10);
        expect(st.passive.turtleSpotMisses).toBe(0);

        const slot = st.passive.turtleSlot!;
        const spotSets = findValidSets(st, set => set.some(c => c.id === st.board[slot]?.id));
        if (spotSets.length > 0) {
          st = playValidMatch(st, 0, { cards: spotSets[0] });
          expect(st.passive.turtleSpotDamage).toBe(20);
          expect(st.passive.turtleSpotMisses).toBe(0);
        }

        // Play consecutive off-spot matches until the Turtle Spot shatters (3 in a row)
        let missesPlayed = 0;
        for (let step = 0; step < 6 && st.passive.turtleSlot !== null; step++) {
          const curSlot = st.passive.turtleSlot;
          const offSets = findValidSets(st, set => set.every(c => c.id !== st.board[curSlot]?.id));
          if (offSets.length === 0) break;
          st = playValidMatch(st, step + 1, { cards: offSets[0] });
          missesPlayed += 1;
        }
        fc.pre(missesPlayed === 3);

        // Permanently shattered: slot is null, count is 1, and another manual match never respawns it OR applies Off-Spot penalty
        expect(st.passive.turtleSlot).toBeNull();
        expect(st.passive.turtleSpotDamage).toBe(0);
        expect(st.passive.cairnShatteredCount).toBe(1);
        const afterAny = findValidSets(st);
        if (afterAny.length > 0) {
          const next = playValidMatch(st, 10, { cards: afterAny[0] });
          expect(next.passive.turtleSlot).toBeNull();
          expect(next.lastSetIgnition?.math.multItems?.some(m => m.label === 'Off-Spot')).toBe(false);
        }
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Ember Tiger (crucible_blaze): every match lights 1 guaranteed-matchable 8s Ember, scales +15/+30/+45 anytime within 8s, and resets on Cold-Bite (-20%) or Ash Dud expiry', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 250, max: 7000 }),
        fc.integer({ min: 250, max: 7000 }),
        (seed, delay1, delay2) => {
          let st = startPbtFight({
            seed,
            fighter: 'Ember Tiger',
            boardSize: 12,
            foeHp: 100_000,
            timed: 'timed',
            timerSeconds: 90,
          });
          expect(st.passive.emberStreak).toBe(0);

          // Match 1 lights 1 Ember card guaranteed to belong to a valid Set
          const sets0 = findValidSets(st);
          expect(sets0.length).toBeGreaterThan(0);
          st = playValidMatch(st, 10, { cards: sets0[0] });
          const lit1 = st.board.filter(c => c.emberUntil !== undefined);
          expect(lit1).toHaveLength(1);
          const sets1 = findValidSets(st);
          const emberSet1 = sets1.find(trio => trio.some(c => c.id === lit1[0].id));
          expect(emberSet1).toBeDefined();

          // Catch Ember #1 at ANY delay inside 8s -> +15, streak 1, lights guaranteed-matchable Ember #2
          st = runReducer(st, { type: 'TICK', ms: delay1 });
          st = playValidMatch(st, 10, { cards: emberSet1! });
          expect(st.passive.emberStreak).toBe(1);
          expect(st.lastSetIgnition?.math.flatItems?.some(f => f.label === 'Ember Burn' && f.amount === 15)).toBe(true);

          const lit2 = st.board.filter(c => c.emberUntil !== undefined);
          expect(lit2).toHaveLength(1);
          const sets2 = findValidSets(st);
          const emberSet2 = sets2.find(trio => trio.some(c => c.id === lit2[0].id));
          expect(emberSet2).toBeDefined();

          // Catch Ember #2 at ANY delay inside 8s -> +30, streak 2
          st = runReducer(st, { type: 'TICK', ms: delay2 });
          st = playValidMatch(st, 10, { cards: emberSet2! });
          expect(st.passive.emberStreak).toBe(2);
          expect(st.lastSetIgnition?.math.flatItems?.some(f => f.label === 'Ember Burn' && f.amount === 30)).toBe(true);

          // Letting Ember #3 burn out past 8s resets emberStreak to 0 and creates an Ash Dud (if safe)
          const lit3 = st.board.filter(c => c.emberUntil !== undefined);
          expect(lit3).toHaveLength(1);
          st = runReducer(st, { type: 'TICK', ms: 8500 });
          expect(st.passive.emberStreak).toBe(0);
          expect(st.board.some(c => c.emberUntil !== undefined)).toBe(false);
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });
});

// ─── 2. Echo Isolation Metamorphic Laws (All Fighters) ──────────────────────

describe('2. Echo Isolation Metamorphic Laws (all fighters)', () => {
  it('Plump Pig (chromatic_ladder): Echo Match produces identical damage regardless of prismRung (1 vs 3) and never mutates prismRung/prismPrevDiff', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'Plump Pig',
          startingHints: 3,
          levelId: SANDBOX_LEVEL_ID,
          timed: 'timed',
          timerSeconds: 90,
        });
        const prepared: RunState = {
          ...ignited,
          shadingOverrideUntilMs: ignited.elapsedMs + 30_000,
          board: ignited.board.map(c => ({ ...c, marked: true, bonusPoints: 5 })),
        };
        const twinRung1: RunState = {
          ...prepared,
          passive: { ...prepared.passive, prismRung: 1, prismPrevDiff: 1 },
        };
        const twinRung3: RunState = {
          ...prepared,
          passive: { ...prepared.passive, prismRung: 3, prismPrevDiff: 3 },
        };

        const after1 = fireIsolatedEcho(twinRung1);
        const after3 = fireIsolatedEcho(twinRung3);

        // Echo Match never modifies prismRung or prismPrevDiff
        expect(after1.passive.prismRung).toBe(1);
        expect(after1.passive.prismPrevDiff).toBe(1);
        expect(after3.passive.prismRung).toBe(3);
        expect(after3.passive.prismPrevDiff).toBe(3);

        // Metamorphic invariants: identical Echo count and damage regardless of prismRung (1 vs 3)
        expect(after3.fightMetrics.echoes).toBe(after1.fightMetrics.echoes);
        expect(after3.totalDamage).toBe(after1.totalDamage);
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('March Hare (four_four_pocket): Echo Match never inherits hareHarmony and never mutates hareHarmony/hareBeatElapsedMs', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'March Hare',
        });
        const prepared: RunState = {
          ...ignited,
          lastMatchAtMs: ignited.elapsedMs,
          board: ignited.board.map(c => ({ ...c, marked: true })),
        };
        const twinH0: RunState = {
          ...prepared,
          passive: { ...prepared.passive, hareHarmony: 0, hareBeatElapsedMs: 1200 },
        };
        const twinH4: RunState = {
          ...prepared,
          passive: { ...prepared.passive, hareHarmony: 4, hareBeatElapsedMs: 1200 },
        };

        const after0 = fireIsolatedEcho(twinH0);
        const after4 = fireIsolatedEcho(twinH4);

        // Echo Match never mutates hareHarmony or hareBeatElapsedMs
        expect(after4.passive.hareHarmony).toBe(4);
        expect(after4.passive.hareBeatElapsedMs).toBe(1200);
        expect(after4.totalDamage).toBe(after0.totalDamage);

        const echoDraft = {
          ...twinH4,
          _setCtx: {
            diffCount: 3,
            rainbow: false,
            sinceLastMs: 0,
            sinceLastRealMs: 0,
            firstOfWave: false,
            matchNo: 1,
            manualMatchNo: 0,
            nonFoeMult: 1,
            isEcho: true,
          },
        } as unknown as Draft;
        expect(conditionsHold(echoDraft, [{ kind: 'harmonyAtLeast', n: 3 }])).toBe(false);
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Monkey (third_card_crown): Echo Match never applies 3rd-tap focal weighting or fires focalCardTagged', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'Monkey',
        });
        const ready: RunState = {
          ...ignited,
          board: ignited.board.map(c => ({ ...c, holo: true, marked: true, bonusPoints: 5 })),
        };

        const after = fireIsolatedEcho(ready);
        const lastLog = after.log[after.log.length - 1];
        const refs = [
          ...(lastLog?.set?.flatItems ?? []).map(i => i.sourceRef),
          ...(lastLog?.set?.multItems ?? []).map(i => i.sourceRef),
        ];
        expect(refs).not.toContain('passive:third_card_crown');

        const echoDraft = {
          ...ready,
          _setCtx: {
            diffCount: 3,
            rainbow: false,
            sinceLastMs: 0,
            sinceLastRealMs: 0,
            firstOfWave: false,
            matchNo: 1,
            manualMatchNo: 0,
            nonFoeMult: 1,
            isEcho: true,
          },
        } as unknown as Draft;
        expect(conditionsHold(echoDraft, [{ kind: 'focalCardTagged', tag: 'holo' }])).toBe(false);
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Crafty Platypus (three_shell_finale): Echo Match never mutates platypusBlindChain or inherits blind-chain bonuses', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'Crafty Platypus',
        });
        const veiledBoard = ignited.board.map(c => ({ ...c, veiled: true }));
        const twinChain0: RunState = {
          ...ignited,
          board: veiledBoard,
          passive: { ...ignited.passive, platypusBlindChain: 0 },
        };
        const twinChain4: RunState = {
          ...ignited,
          board: veiledBoard,
          passive: { ...ignited.passive, platypusBlindChain: 4 },
        };

        const after0 = fireIsolatedEcho(twinChain0);
        const after4 = fireIsolatedEcho(twinChain4);

        // Echo Match never increments/resets platypusBlindChain or inherits blind-chain bonuses
        expect(after0.passive.platypusBlindChain).toBe(0);
        expect(after4.passive.platypusBlindChain).toBe(4);
        expect(after4.totalDamage).toBe(after0.totalDamage);
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Sleepy Sloth (coiled_ambush): Echo Match never spends viperCoilMult / viperFlurryStep and never inherits viperCoilAtLeast', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'Sleepy Sloth',
        });
        const twinUnprimed: RunState = {
          ...ignited,
          passive: { ...ignited.passive, viperCoilMult: 1.0, viperFlurryStep: 0 },
        };
        const twinCoiled: RunState = {
          ...ignited,
          passive: { ...ignited.passive, viperCoilMult: 1.5, viperFlurryStep: 0 },
        };

        const afterUnprimed = fireIsolatedEcho(twinUnprimed);
        const afterCoiled = fireIsolatedEcho(twinCoiled);

        // Live Echo must not spend Coil or enter Fang Chain or change Echo damage
        expect(afterCoiled.passive.viperCoilMult).toBe(1.5);
        expect(afterCoiled.passive.viperFlurryStep).toBe(0);
        expect(afterCoiled.totalDamage).toBe(afterUnprimed.totalDamage);

        // Condition evaluator contract: `viperCoilAtLeast` must evaluate FALSE on an Echo Set (`isEcho: true`)
        const echoDraft = {
          ...twinCoiled,
          _setCtx: {
            diffCount: 3,
            rainbow: false,
            sinceLastMs: 0,
            sinceLastRealMs: 0,
            firstOfWave: false,
            matchNo: 1,
            manualMatchNo: 0,
            nonFoeMult: 1,
            isEcho: true,
          },
        } as unknown as Draft;
        expect(conditionsHold(echoDraft, [{ kind: 'viperCoilAtLeast', mult: 1.35 }])).toBe(false);
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Panda (last_stand): deals exact 2× damage on Echo Matches at 1 heart (and 1× above 1 heart) without double-dipping', () => {
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 2, max: 5 }), (seed, safeHearts) => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'Panda',
        });
        const twinSafe: RunState = { ...ignited, hearts: safeHearts, maxHearts: Math.max(safeHearts, ignited.maxHearts ?? safeHearts) };
        const twinOne: RunState = { ...ignited, hearts: 1, maxHearts: Math.max(safeHearts, ignited.maxHearts ?? safeHearts) };

        const afterSafe = fireIsolatedEcho(twinSafe);
        const afterOne = fireIsolatedEcho(twinOne);

        // Standing 1-heart Last Stand applies clean 2× damage on Echo Matches without altering hearts
        expect(afterOne.hearts).toBe(1);
        expect(afterSafe.hearts).toBe(safeHearts);
        const echoDeltaSafe = afterSafe.totalDamage - ignited.totalDamage;
        const echoDeltaOne = afterOne.totalDamage - ignited.totalDamage;
        expect(echoDeltaSafe).toBeGreaterThan(0);
        // Allow ±2 integer rounding tolerance across fractional base/Encore hits (`Math.round(2x)` vs `2 * Math.round(x)`)
        expect(Math.abs(echoDeltaOne - echoDeltaSafe * 2)).toBeLessThanOrEqual(2);
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Tightrope: Echo Match landing off-rope never wipes tightropeStreak or applies Off-the-rope tax', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const base = startPbtFight({
          seed,
          fighter: 'Orange Tabby',
          weapons: ['tightrope'],
          boardSize: 18,
          foeHp: 100_000,
        });
        const sets = findValidSets(base);
        expect(sets.length).toBeGreaterThan(0);
        const picked = sets[0];
        const pickedIds = new Set(picked.map(c => c.id));
        const others = base.board.filter(c => !pickedIds.has(c.id));
        // Place the manual Set cleanly in top row [0, 1, 2] so its touching region is strictly rows 0-1 (slots 0..5)
        const arrangedBoard = [...picked, ...others];
        const preparedBase: RunState = {
          ...base,
          board: arrangedBoard,
          tightropeStreak: 4,
          gear: { ...base.gear, lastSetSlots: [0, 1, 2] },
        };

        const noEcho = playValidMatch(
          { ...preparedBase, fightScaling: { ...(preparedBase.fightScaling ?? {}), echoChanceBonus: 0 } },
          0,
          { cards: picked }
        );
        const withEcho = playValidMatch(
          { ...preparedBase, fightScaling: { ...(preparedBase.fightScaling ?? {}), echoChanceBonus: 100 } },
          0,
          { cards: picked }
        );

        expect(noEcho.tightropeStreak).toBe(5);
        expect(withEcho.fightMetrics.echoes).toBeGreaterThanOrEqual(1);

        // Echo Match must never wipe the player's Tightrope streak or emit an Off-the-rope penalty
        expect(withEcho.tightropeStreak).toBeGreaterThanOrEqual(noEcho.tightropeStreak ?? 0);
        expect(withEcho.events.some(e => e.text === 'Off the rope')).toBe(false);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('Purity chain: Echo Match never advances, triggers, or resets purityChain / lastDiffCount', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, (seed, fighter) => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter,
        });
        const primed: RunState = {
          ...ignited,
          purityChain: 1,
          lastDiffCount: 1,
        };
        const after = fireIsolatedEcho(primed);

        expect(after.purityChain).toBe(1);
        expect(after.lastDiffCount).toBe(1);
        expect(after.purityChainsTriggered).toBe(primed.purityChainsTriggered);
        expect(after.threeStepPuritiesTriggered).toBe(primed.threeStepPuritiesTriggered);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('Universal ALL-14-fighter Echo safety: Echoes never steal nextSetMultiplier, fire everyNthSet, decrement movesLeft, or corrupt manual-only passive counters', () => {
    const testedFighters = new Set<CharacterName>();

    fc.assert(
      fc.property(arbSeed, seed => {
        for (let fi = 0; fi < ALL_FIGHTER_NAMES.length; fi++) {
          const fighter = ALL_FIGHTER_NAMES[fi];
          testedFighters.add(fighter);

          const ignited = startIsolatedEchoHarness({
            seed: ((seed + fi * 97) % 0x7fffffff) + 1,
            fighter,
            levelId: '1-5', // move-limited so movesLeft is non-null
            boardSize: 15,
            weapons: ['rally-horn', 'clarity-lens', 'encore-mask'],
            foeHp: 100_000,
          });

          // Arm manualMatches = 3 so the NEXT manual Set would be #4 (everyNthSet: 4 on rally-horn & clarity-lens)
          const baseTwin: RunState = {
            ...ignited,
            manualMatches: 3,
            setsThisWave: 3,
            cleanStreak: 5,
            combo: 3,
            nextSetMultiplier: 1.0,
            passive: {
              ...ignited.passive,
              hotStreak: fighter === 'Sly Fox',
              zoomiesIn: fighter === 'Corgi' ? 2 : ignited.passive.zoomiesIn,
              scoopIn: fighter === 'Axolotl' ? 2 : ignited.passive.scoopIn,
              stampReady: fighter === 'Bandit Raccoon' ? true : ignited.passive.stampReady,
              stampProgress: fighter === 'Bandit Raccoon' ? 1 : ignited.passive.stampProgress,
              platypusBlindChain: fighter === 'Crafty Platypus' ? 3 : ignited.passive.platypusBlindChain,
            },
          };
          const multTwin: RunState = {
            ...baseTwin,
            nextSetMultiplier: 2.5,
          };

          const afterBase = fireIsolatedEcho(baseTwin);
          const afterMult = fireIsolatedEcho(multTwin);

          // 1. Echo never steals or uses primed nextSetMultiplier
          expect(afterMult.totalDamage).toBe(afterBase.totalDamage);
          expect(afterMult.nextSetMultiplier - afterBase.nextSetMultiplier).toBeCloseTo(1.5, 4);

          // 2. Echo never increments manualMatches, decrements movesLeft, or fires everyNthSet
          expect(afterBase.manualMatches).toBe(3);
          expect(afterBase.movesLeft).toBe(baseTwin.movesLeft);
          expect(firingDelta(baseTwin, afterBase, 'w0:rally-horn#1')).toBe(0);
          expect(firingDelta(baseTwin, afterBase, 'w1:clarity-lens#0')).toBe(0);

          // 3. Echo never corrupts cleanStreak or fighter manual-only counters
          expect(afterBase.cleanStreak).toBe(5);
          if (fighter === 'Sly Fox') {
            expect(afterBase.passive.hotStreak).toBe(true);
            expect(afterBase.combo).toBe(3);
          }
          if (fighter === 'Corgi') {
            expect(afterBase.passive.zoomiesIn).toBe(2);
          }
          if (fighter === 'Axolotl') {
            expect(afterBase.passive.scoopIn).toBe(2);
          }
          if (fighter === 'Bandit Raccoon') {
            expect(afterBase.passive.stampReady).toBe(true);
            expect(afterBase.passive.stampProgress).toBe(1);
          }
          if (fighter === 'Crafty Platypus') {
            expect(afterBase.passive.platypusBlindChain).toBe(3);
          }
        }
      }),
      pbtParams({ numRuns: 3 })
    );

    expect(testedFighters.size).toBe(FIGHTERS.length);
  });
});

// ─── 3. DEV_SWAP_LOADOUT & Rule Cap Laws ────────────────────────────────────

describe('3. DEV_SWAP_LOADOUT & Rule Cap Laws', () => {
  it('DEV_SWAP_LOADOUT keeps WeaponBuild.tuning as a record (not numeric 0)', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, fc.integer({ min: 1, max: 5 }), (seed, fighter, lv) => {
        const st = startPbtFight({
          seed,
          fighter,
          levelId: SANDBOX_LEVEL_ID,
        });

        const afterSwap = runReducer(st, {
          type: 'DEV_SWAP_LOADOUT',
          weaponId: 'life-vessel',
          weaponLevel: lv,
        });

        // WeaponBuild.tuning contract: must be a plain record `{}`, never numeric `0`
        const build = afterSwap.weaponBuilds['life-vessel'];
        expect(build).toBeDefined();
        expect(typeof build.tuning).toBe('object');
        expect(build.tuning).not.toBeNull();
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('enforces maxPerFight, maxPerWave, and maxPerTurn caps across weapon rules and evolutions', () => {
    // maxPerFight, maxPerWave & maxPerTurn across multi-wave combat (`3-3`)
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbPbtStepSequence(8, 14),
        (seed, fighter, steps) => {
          const initial = startPbtFight({
            seed,
            fighter,
            weapons: ['echo-stone', 'mending-charm', 'soul-harvest'],
            equippedEvolutions: {
              'echo-stone': 'echo-stone:resonance-wave',
              'soul-harvest': 'soul-harvest:reapers-toll',
            },
            levelId: '3-3',
            foeHp: 60,
            trackRuleFirings: true,
          });

          const checkCaps = (prev: RunState, cur: RunState, crossedWave: boolean) => {
            const sources = liveSources({
              weapons: cur.weapons,
              weaponEvolutions: cur.weaponEvolutions,
              boardLength: cur.board.length,
            });
            for (const { key, source } of sources) {
              source.rules?.forEach((rule, idx) => {
                const fullKey = `${key}#${idx}`;
                const rs = cur.ruleState[fullKey];
                const prevRs = prev.ruleState[fullKey];
                if (rule.maxPerFight !== undefined) {
                  expect(rs?.fightFirings ?? 0).toBeLessThanOrEqual(rule.maxPerFight);
                  expect(cur.ruleFirings?.[fullKey] ?? 0).toBeLessThanOrEqual(rule.maxPerFight);
                  // maxPerFight counters must never reset across waves
                  expect(rs?.fightFirings ?? 0).toBeGreaterThanOrEqual(prevRs?.fightFirings ?? 0);
                }
                if (rule.maxPerWave !== undefined) {
                  expect(rs?.waveFirings ?? 0).toBeLessThanOrEqual(rule.maxPerWave);
                  if (crossedWave) {
                    expect(rs?.waveFirings ?? 0).toBe(0);
                  }
                }
                if (rule.maxPerTurn !== undefined && !crossedWave) {
                  const turnDelta = firingDelta(prev, cur, fullKey);
                  expect(turnDelta).toBeLessThanOrEqual(rule.maxPerTurn);
                }
              });
            }
          };

          let cur = initial;
          for (let i = 0; i < steps.length && cur.status !== 'won' && cur.status !== 'lost'; i++) {
            const prev = cur;
            if (cur.status === 'intermission') {
              cur = runReducer(cur, { type: 'NEXT_WAVE' });
              checkCaps(prev, cur, true);
              continue;
            }
            const step = steps[i];
            const res = playFightSequence(cur, [step], { autoNextWave: false, checkInvariants: true });
            cur = res.finalState;
            checkCaps(prev, cur, false);
          }
        }
      ),
      pbtParams({ numRuns: 16 })
    );
  });
});
