/**
 * Property-Based Testing (PBT) suite for ALL 14 playable fighters, ALL 20 core passives,
 * ALL 42 late-term Scaling Passives, ALL 14 Glass Cannon (`*-glass-1`) keystones, and
 * EVERY skill tree node across all 14 fighters.
 *
 * Sections:
 *  1. Exhaustive 14-fighter + 20 core passive + 100% skill-tree node sweep & passive state bounds.
 *  2. Exhaustive 42 Scaling Passives sweep, decay honesty across all decay stances, and
 *     once-per-set (`consumeOncePerSetScaling`) Echo honesty.
 *  3. Echo Isolation Metamorphic Laws (Plump Pig `chromatic_ladder` / `frog-glass-1`,
 *     March Hare `harmonyAtLeast`, Crafty Platypus `focalCardTagged`, Sleepy Sloth `viperCoilAtLeast`,
 *     Panda `grudge`, Tightrope streak, Purity chain, and universal ALL-14-fighter Echo safety).
 *  4. Glass Cannon 1-HP Lock (all 14 `*-glass-1` keystones across healing, heart weapons,
 *     `emptyHeart`, `bankSoul`, `SACRIFICE`, `NEXT_WAVE`, `DEV_SET_HEARTS`, `DEV_SWAP_LOADOUT`)
 *     & Rule Cap Laws (`maxPerFight`, `maxPerWave`, `maxPerTurn`, `firstMistakeSinceSet`).
 */
import * as fc from 'fast-check';
import type { Card, CharacterName } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import type { RunState, ScalingPassiveId } from '@/adventure/types';
import { countDifferentAttributes } from '@/adventure/engine/sets';
import { passiveTuningOf, type Draft } from '@/adventure/engine/fight';
import { conditionsHold } from '@/adventure/rules/engine';
import { liveSources } from '@/adventure/engine/sources';
import {
  ALL_FIGHTER_NAMES,
  ALL_PASSIVE_IDS,
  ALL_SCALING_PASSIVES,
  ALL_SCALING_PASSIVE_IDS,
  ALL_SKILL_NODE_IDS,
  FIGHTERS,
  PASSIVES,
  SANDBOX_LEVEL_ID,
  SCALING_PASSIVES,
  SKILL_NODES,
  SKILL_TREES,
  arbFighterName,
  arbLevelId,
  arbPbtStepSequence,
  arbScalingPassiveForFighter,
  arbSeed,
  arbSkillNodesForFighter,
  arbWeaponLoadout,
  assertCoreRunInvariants,
  exclusiveConflictFor,
  findInvalidTriple,
  findValidSets,
  getScalingPassive,
  getSkillNode,
  hasAnySet,
  isGlassCannonNode,
  pbtParams,
  playFightSequence,
  playValidMatch,
  playValidMatchDetailed,
  runReducer,
  scalingPassivesForFighter,
  startPbtFight,
  type PbtFightConfig,
} from './harness';

// ─── Shared Helpers ──────────────────────────────────────────────────────────

/** Partition a fighter's complete skill tree into legal mutually-exclusive cover packs covering 100% of nodes. */
const buildLegalTreeCoverPacks = (fighter: CharacterName): string[][] => {
  const remaining = SKILL_TREES[fighter].map(n => n.id);
  const packs: string[][] = [];
  while (remaining.length > 0) {
    const pack: string[] = [];
    for (let i = 0; i < remaining.length; ) {
      const id = remaining[i];
      if (!exclusiveConflictFor(pack, id)) {
        pack.push(id);
        remaining.splice(i, 1);
      } else {
        i += 1;
      }
    }
    packs.push(pack);
  }
  return packs;
};

/** Resolve the single Glass Cannon (`*-glass-1`) keystone node ID for a fighter. */
const glassCannonNodeIdOf = (fighter: CharacterName): string => {
  const glassNodes = SKILL_TREES[fighter].filter(isGlassCannonNode);
  if (glassNodes.length !== 1) {
    throw new Error(`Expected exactly 1 Glass Cannon node for ${fighter}, found ${glassNodes.length}`);
  }
  return glassNodes[0].id;
};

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

/** Assert scaling passive synchronization and bounds on `state`. */
const assertScalingPassiveSync = (state: RunState, spId: ScalingPassiveId): void => {
  const def = getScalingPassive(spId);
  expect(def).toBeDefined();
  const cap = def?.tuning?.cap ?? 8.0;
  const stacks = state.passive.scalingStacks ?? 0;
  const mult = state.passive.scalingMult ?? 1;

  expect(Number.isFinite(stacks)).toBe(true);
  expect(Number.isInteger(stacks)).toBe(true);
  expect(stacks).toBeGreaterThanOrEqual(0);

  expect(Number.isFinite(mult)).toBe(true);
  expect(mult).toBeGreaterThanOrEqual(1);
  expect(mult).toBeLessThanOrEqual(cap + 1e-9);

  expect(Number.isFinite(state.passive.scalingAux ?? 0)).toBe(true);
  expect(Number.isFinite(state.passive.scalingAux2 ?? 0)).toBe(true);

  const key = `scaling_passive:${spId}`;
  const bucket = state.fightScaling?.fightMults?.[key];
  if (bucket) {
    expect(Number.isFinite(bucket.value)).toBe(true);
    expect(bucket.value).toBeLessThanOrEqual(cap + 1e-9);
    expect(bucket.value).toBeCloseTo(mult, 4);
  } else {
    expect(mult).toBe(1);
  }
};

/** Assert fighter-specific passive state-machine bounds at any settled point in combat. */
const assertFighterPassiveBounds = (state: RunState): void => {
  const p = state.passive;
  for (const [k, v] of Object.entries(p)) {
    if (typeof v === 'number') {
      expect(Number.isFinite(v)).toBe(true);
      if (k !== 'scalingAux' && k !== 'scalingAux2') {
        expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  }

  if (state.passives.includes('nine_lives')) {
    const maxCharges = Math.max(0, passiveTuningOf(state, 'nineLives.charges'));
    expect(p.nineLivesLeft).toBeGreaterThanOrEqual(0);
    expect(p.nineLivesLeft).toBeLessThanOrEqual(maxCharges);
  }

  if (state.passives.includes('living_monument')) {
    const maxTier = Math.min(4, Math.max(2, Math.round(passiveTuningOf(state, 'cairn.maxTier') || 3)));
    const extraCairns =
      state.scalingPassive === 'cairn_avalanche_quarry'
        ? Math.min(SCALING_PASSIVES.cairn_avalanche_quarry.tuning?.maxExtraCairns ?? 2, p.scalingStacks ?? 0)
        : 0;
    const maxCount = Math.max(1, Math.round(passiveTuningOf(state, 'cairn.maxCount') || 2)) + extraCairns;
    const liveCairns = state.board.filter(c => (c.cairnTier ?? 0) > 0 && !state.replacing.includes(c.id));
    expect(liveCairns.length).toBeLessThanOrEqual(maxCount);
    for (const c of liveCairns) {
      expect(c.cairnTier).toBeGreaterThanOrEqual(1);
      expect(c.cairnTier).toBeLessThanOrEqual(maxTier);
    }
    const tempAshDuds = state.board.filter(
      c => c.isDud && (c.ashSetsLeft !== undefined || c.ashUntil !== undefined)
    );
    expect(tempAshDuds.length).toBeLessThanOrEqual(2);
  }

  if (state.passives.includes('crucible_blaze')) {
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
    const monsoonAdd = state.scalingPassive === 'jellyfish_tempest_conductor' ? (p.scalingAux ?? 0) : 0;
    const durationMs = Math.max(4000, (passiveTuningOf(state, 'storm.durationMs') || 10000) + monsoonAdd);
    const maxTimerMs = Math.max(durationMs, (passiveTuningOf(state, 'storm.maxTimerMs') || 20000) + monsoonAdd);
    expect(p.stormMsLeft).toBeGreaterThanOrEqual(0);
    expect(p.stormMsLeft).toBeLessThanOrEqual(maxTimerMs);
  }

  if (state.passives.includes('coiled_ambush')) {
    const baseMax = Math.max(1.1, passiveTuningOf(state, 'viper.coilMaxMult') || 1.5);
    const neuroCap =
      state.scalingPassive === 'viper_neurotoxin_fangs'
        ? Math.max(baseMax, SCALING_PASSIVES.viper_neurotoxin_fangs.tuning?.coilCeilingCap ?? 3.0)
        : baseMax;
    expect(p.viperCoilMult).toBeGreaterThanOrEqual(1);
    expect(p.viperCoilMult).toBeLessThanOrEqual(neuroCap + 1e-6);
    expect([0, 1, 2, 3]).toContain(p.viperFlurryStep);
    expect(p.viperChainMsLeft).toBeGreaterThanOrEqual(0);
  }

  if (state.passives.includes('four_four_pocket')) {
    const baseMax = Math.max(1, Math.round(passiveTuningOf(state, 'beat.maxStacks') || 5));
    const maxHarmony =
      state.scalingPassive === 'hare_symphonic_crescendo'
        ? Math.min(
            SCALING_PASSIVES.hare_symphonic_crescendo.tuning?.maxHarmonyCap ?? 10,
            baseMax + (p.scalingStacks ?? 0)
          )
        : baseMax;
    expect(p.hareHarmony).toBeGreaterThanOrEqual(0);
    expect(p.hareHarmony).toBeLessThanOrEqual(maxHarmony);
    expect(p.hareBeatElapsedMs).toBeGreaterThanOrEqual(0);
  }

  if (state.scalingPassive) {
    assertScalingPassiveSync(state, state.scalingPassive);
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

// ─── 1. Exhaustive 15-Fighter, 21 Core Passive & Full Skill-Tree Sweep ──────

describe('1. Exhaustive 15-fighter, 21 core passive & full skill-tree sweep', () => {
  it('validates canonical counts & integrity: 15 fighters, 21 core passives, 45 scaling passives, 15 glass keystones, and valid skill trees', () => {
    expect(FIGHTERS.length).toBeGreaterThanOrEqual(15);
    expect(ALL_FIGHTER_NAMES).toHaveLength(FIGHTERS.length);
    expect(ALL_PASSIVE_IDS.length).toBeGreaterThanOrEqual(21);
    expect(ALL_SCALING_PASSIVES).toHaveLength(FIGHTERS.length * 3);
    expect(ALL_SCALING_PASSIVE_IDS).toHaveLength(ALL_SCALING_PASSIVES.length);

    const seenCorePassives = new Set<string>();
    const seenScalingIds = new Set<string>();
    const glassNodes: string[] = [];

    for (const fighter of FIGHTERS) {
      expect(fighter.passives.length).toBeGreaterThanOrEqual(1);
      expect(fighter.passives.length).toBeLessThanOrEqual(2);
      for (const pid of fighter.passives) {
        expect(PASSIVES[pid]).toBeDefined();
        seenCorePassives.add(pid);
      }

      const spDefs = scalingPassivesForFighter(fighter.name);
      expect(spDefs).toHaveLength(3);
      expect(spDefs.map(d => d.slotIndex)).toEqual([0, 1, 2]);
      for (const spDef of spDefs) {
        expect(spDef.fighter).toBe(fighter.name);
        expect(seenScalingIds.has(spDef.id)).toBe(false);
        seenScalingIds.add(spDef.id);
        expect(spDef.tuning?.cap ?? 0).toBeGreaterThan(1);
      }

      const tree = SKILL_TREES[fighter.name];
      expect(tree.length).toBeGreaterThanOrEqual(20);
      const treeIds = new Set(tree.map(n => n.id));
      const fighterGlass = tree.filter(isGlassCannonNode);
      expect(fighterGlass).toHaveLength(1);
      expect(fighterGlass[0].modifiers?.passiveTuning?.['glass.lockOneHp']).toBe(1);
      expect(fighterGlass[0].modifiers?.maxHearts).toBeLessThanOrEqual(-999);
      glassNodes.push(fighterGlass[0].id);

      const fighterScaleNodes = tree.filter(n => Boolean(n.scalingPassiveId));
      expect(fighterScaleNodes).toHaveLength(3);
      expect(new Set(fighterScaleNodes.map(n => n.scalingPassiveId))).toEqual(new Set(spDefs.map(d => d.id)));

      for (const node of tree) {
        expect(node.fighter).toBe(fighter.name);
        if (node.exclusiveWith) {
          expect(treeIds.has(node.exclusiveWith)).toBe(true);
        }
        for (const linkId of node.links) {
          expect(treeIds.has(linkId)).toBe(true);
        }
      }
    }

    expect(seenCorePassives.size).toBe(ALL_PASSIVE_IDS.length);
    expect(seenScalingIds.size).toBe(ALL_SCALING_PASSIVE_IDS.length);
    expect(glassNodes).toHaveLength(FIGHTERS.length);
  });

  it('exercises ALL 14 fighters and EVERY single skill node in SKILL_TREES in live combat with zero invariant failures', () => {
    const exercisedNodes = new Set<string>();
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
            const packs = buildLegalTreeCoverPacks(fighter);
            exercisedFighters.add(fighter);
            for (const pid of FIGHTERS[fi].passives) exercisedCorePassives.add(pid);

            for (let pi = 0; pi < packs.length; pi++) {
              const pack = packs[pi];
              for (const nodeId of pack) exercisedNodes.add(nodeId);
              const initial = startPbtFight({
                seed: ((seed + fi * 131 + pi * 17) % 0x7fffffff) + 1,
                fighter,
                skillNodes: pack,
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
        }
      ),
      catalogSweepParams(1)
    );

    expect(exercisedFighters.size).toBe(FIGHTERS.length);
    expect(exercisedCorePassives.size).toBe(ALL_PASSIVE_IDS.length);
    expect(exercisedNodes.size).toBe(ALL_SKILL_NODE_IDS.length);
    for (const id of ALL_SKILL_NODE_IDS) {
      expect(exercisedNodes.has(id)).toBe(true);
    }
  });

  it('maintains core & passive invariants across randomized 14-fighter builds, legal skill subsets, 1-6 weapon loadouts, and mixed actions', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName.chain(fighter =>
          fc.record({
            fighter: fc.constant(fighter),
            scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
            skillNodes: arbSkillNodesForFighter(fighter, { min: 1, max: 14 }),
          })
        ),
        arbWeaponLoadout(1, 6),
        arbLevelId,
        arbPbtStepSequence(6, 12),
        (seed, build, weapons, levelId, steps) => {
          const initial = startPbtFight({
            seed,
            fighter: build.fighter,
            scalingPassive: build.scalingPassive,
            skillNodes: build.skillNodes,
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
            skillNodes: ['tabby-0-3'], // +1 Nine Lives charge => 2 total
            levelId: '1-5',
            hearts: 1,
            foeHp: 5000,
          });
          // Clear Wave-1 shield first so mistakes hit hearts
          st = { ...st, waveShields: 0, shields: 0 };
          expect(st.passive.nineLivesLeft).toBe(2);
          for (let save = 2; save >= 1; save--) {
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
          const baseAttrs = [...st.level.rules.attributes];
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

  it('Cairn Turtle (living_monument): Linked Sticky Cairns in replacing never cause live Cairns to exceed cairn.maxCount', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        let st = startPbtFight({
          seed,
          fighter: 'Cairn Turtle',
          weapons: [{ id: 'web-weaver', level: 3 }],
          boardSize: 15,
          foeHp: 100_000,
        });
        const maxCount = Math.max(1, Math.round(passiveTuningOf(st, 'cairn.maxCount') || 2));

        // Build up to `maxCount` (2) live Sticky Cairns via unanchored matches
        for (let i = 0; i < 6; i++) {
          const liveCairns = st.board.filter(c => (c.cairnTier ?? 0) > 0);
          if (liveCairns.length >= maxCount) break;
          const unanchored = findValidSets(st, set => set.every(c => !(c.cairnTier ?? 0)));
          if (unanchored.length === 0) break;
          st = playValidMatch(st, 0, { cards: unanchored[0] });
        }

        const cairnSlots = st.board
          .map((c, idx) => ((c.cairnTier ?? 0) > 0 && (c.health ?? 1) >= 2 ? idx : -1))
          .filter(idx => idx >= 0);
        const unanchoredSet = findValidSets(st, set => set.every(c => !(c.cairnTier ?? 0)))[0];
        fc.pre(cairnSlots.length >= maxCount && Boolean(unanchoredSet));

        const matchedSlot = st.board.findIndex(b => b.id === unanchoredSet[0].id);
        const linkedCairnSlot = cairnSlots[0];
        // Link a live Sticky Cairn to one card in the unanchored manual Set (identical to a Web Weaver Link)
        const linkedState: RunState = {
          ...st,
          connections: [
            ...st.connections,
            {
              id: 'pbt-cairn-link',
              positionA: Math.min(linkedCairnSlot, matchedSlot),
              positionB: Math.max(linkedCairnSlot, matchedSlot),
              createdAt: st.elapsedMs,
              createdBy: 'weapon:web-weaver',
            },
          ],
        };

        const after = playValidMatch(linkedState, 0, { cards: unanchoredSet });
        const afterCairns = after.board.filter(c => (c.cairnTier ?? 0) > 0 && !after.replacing.includes(c.id));
        expect(afterCairns.length).toBeLessThanOrEqual(maxCount);
      }),
      pbtParams({ numRuns: 15 })
    );
  });
});

// ─── 2. Exhaustive 45 Scaling Passives Sweep, Decay & Once-Per-Set Honesty ──

describe('2. Exhaustive 45 Scaling Passives sweep, decay honesty & once-per-set honesty', () => {
  it('activates via scale-* skill nodes and maintains bounds + fightMults sync across ALL 45 scaling passives', () => {
    const covered = new Set<ScalingPassiveId>();

    fc.assert(
      fc.property(arbSeed, arbWeaponLoadout(1, 3), arbPbtStepSequence(4, 7), (seed, loadout, steps) => {
        for (let i = 0; i < ALL_SCALING_PASSIVES.length; i++) {
          const def = ALL_SCALING_PASSIVES[i];
          covered.add(def.id);
          const scaleNode = SKILL_TREES[def.fighter].find(n => n.scalingPassiveId === def.id);
          expect(scaleNode).toBeDefined();

          // Activate solely via owning the fighter's scale-* skill node (no explicit override!)
          const initial = startPbtFight({
            seed: ((seed + i * 37) % 0x7fffffff) + 1,
            fighter: def.fighter,
            skillNodes: [scaleNode!.id],
            weapons: loadout,
            levelId: i % 2 === 0 ? SANDBOX_LEVEL_ID : '3-1',
            foeHp: 8000,
          });
          expect(initial.scalingPassive).toBe(def.id);
          assertScalingPassiveSync(initial, def.id);

          const res = playFightSequence(initial, steps, {
            checkInvariants: true,
            onStep: rec => assertScalingPassiveSync(rec.state, def.id),
          });
          assertScalingPassiveSync(res.finalState, def.id);
        }
      }),
      catalogSweepParams(1)
    );

    expect(covered.size).toBe(ALL_SCALING_PASSIVES.length);
  });

  // ── Decay Honesty Laws across all 6 named decay stances (+ Crafty Platypus Grand Prestige) ──

  it('decay honesty [fox_afterburner]: dropping Combo after hitting cap + extra Hot Streaks strictly reduces scalingMult', () => {
    const cap = SCALING_PASSIVES.fox_afterburner.tuning!.cap;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 14 }), (seed, extraPastCap) => {
        let st = startPbtFight({
          seed,
          fighter: 'Sly Fox',
          scalingPassive: 'fox_afterburner',
          skillNodes: ['fox-0-9', 'fox-1-1'], // Fox Trot (+2 combo per 3 fast matches) + Warm Up
          foeHp: 1_000_000,
        });
        let capStacks = 0;
        for (let iter = 0; iter < 120; iter++) {
          st = tickMs(st, 300);
          st = playValidMatch(st, iter);
          const mult = st.passive.scalingMult ?? 1;
          const stacks = st.passive.scalingStacks ?? 0;
          if (mult >= cap - 1e-6) {
            if (capStacks === 0) capStacks = stacks;
            if (stacks >= capStacks + extraPastCap && st.combo >= 2) break;
          }
        }
        expect(st.passive.scalingMult).toBeGreaterThanOrEqual(cap - 1e-6);
        expect(st.combo).toBeGreaterThanOrEqual(2);
        const beforeMult = st.passive.scalingMult ?? 1;

        // Drop Combo via timeout (> 5000ms combo window for fox_afterburner)
        const afterDecay = tickMs(st, 7000);
        expect(afterDecay.combo).toBe(0);
        assertScalingPassiveSync(afterDecay, 'fox_afterburner');
        expect(afterDecay.passive.scalingMult!).toBeLessThan(beforeMult);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('decay honesty [penguin_permafrost_canvas]: rushing <2.5s after hitting cap + extra Patient matches strictly reduces scalingMult', () => {
    const cap = SCALING_PASSIVES.penguin_permafrost_canvas.tuning!.cap;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 6 }), (seed, extraPastCap) => {
        let st = startPbtFight({
          seed,
          fighter: 'Emperor Penguin',
          scalingPassive: 'penguin_permafrost_canvas',
          foeHp: 1_000_000,
        });
        let capStacks = 0;
        for (let iter = 0; iter < 40; iter++) {
          st = tickMs(st, 7000); // > 6500ms patience window
          st = playValidMatch(st, iter);
          const mult = st.passive.scalingMult ?? 1;
          const stacks = st.passive.scalingStacks ?? 0;
          if (mult >= cap - 1e-6) {
            if (capStacks === 0) capStacks = stacks;
            if (stacks >= capStacks + extraPastCap) break;
          }
        }
        expect(st.passive.scalingMult).toBeGreaterThanOrEqual(cap - 1e-6);
        const beforeMult = st.passive.scalingMult ?? 1;

        // Rush match (< 2500ms) must strictly reduce scalingMult
        const rushed = playValidMatch(tickMs(st, 500), 0);
        assertScalingPassiveSync(rushed, 'penguin_permafrost_canvas');
        expect(rushed.passive.scalingMult!).toBeLessThan(beforeMult);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('decay honesty [penguin_permafrost_canvas]: losing 1 boost after Shading/Freeze boostStep (×1.25) stacks must not retroactively downgrade earlier stacks to ×1.15', () => {
    const boostStep = SCALING_PASSIVES.penguin_permafrost_canvas.tuning!.boostStep;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 2, max: 5 }), (seed, boostedCount) => {
        let st = startPbtFight({
          seed,
          fighter: 'Emperor Penguin',
          scalingPassive: 'penguin_permafrost_canvas',
          foeHp: 1_000_000,
        });
        // Keep Shading active so every Patient match compounds with boostStep (×1.25)
        for (let i = 0; i < boostedCount; i++) {
          st = { ...st, shadingOverrideUntilMs: st.elapsedMs + 30_000 };
          st = tickMs(st, 7000);
          st = playValidMatch(st, i);
        }
        const beforeMult = st.passive.scalingMult ?? 1;
        expect(st.passive.scalingStacks).toBe(boostedCount);
        expect(beforeMult).toBeCloseTo(Math.pow(boostStep, boostedCount), 2);

        // Losing 1 boost (< 2.5s rush) must undo at most 1 boostStep (leaving >= beforeMult / boostStep)
        const rushed = playValidMatch(tickMs(st, 500), 0);
        assertScalingPassiveSync(rushed, 'penguin_permafrost_canvas');
        expect(rushed.passive.scalingMult!).toBeLessThan(beforeMult);
        expect(rushed.passive.scalingMult!).toBeGreaterThanOrEqual(beforeMult / boostStep - 1e-3);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('decay honesty [axolotl_abyssal_undertow]: skipping a Parry after hitting cap + extra Parries strictly reduces scalingMult', () => {
    const cap = SCALING_PASSIVES.axolotl_abyssal_undertow.tuning!.cap;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 4 }), (seed, extraParriesPastCap) => {
        let st = startPbtFight({
          seed,
          fighter: 'Axolotl',
          scalingPassive: 'axolotl_abyssal_undertow',
          foeHp: 1_000_000,
        });
        let extraDone = 0;
        let hitCap = false;
        for (let iter = 0; iter < 25; iter++) {
          st = runReducer(st, { type: 'DEV_TRIGGER_PARRY', window: 'perfect' });
          st = playValidMatch(st, iter);
          if ((st.passive.scalingMult ?? 1) >= cap - 1e-6) {
            if (!hitCap) hitCap = true;
            else extraDone += 1;
            if (extraDone >= extraParriesPastCap) break;
          }
        }
        expect(st.passive.scalingMult).toBeGreaterThanOrEqual(cap - 1e-6);
        const beforeMult = st.passive.scalingMult ?? 1;

        // Trigger parrySkipped by letting a windup expire unparried
        st = runReducer(st, { type: 'DEV_TRIGGER_PARRY', window: 'windup' });
        const afterSkip = tickMs(st, 12000);
        assertScalingPassiveSync(afterSkip, 'axolotl_abyssal_undertow');
        expect(afterSkip.passive.scalingMult!).toBeLessThan(beforeMult);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('decay honesty [frog_harmonic_crescendo]: Repeat Note after hitting cap + extra Rung-3 climbs strictly reduces scalingMult', () => {
    const cap = SCALING_PASSIVES.frog_harmonic_crescendo.tuning!.cap;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 4 }), (seed, extraPastCap) => {
        let st = startPbtFight({
          seed,
          fighter: 'Plump Pig',
          scalingPassive: 'frog_harmonic_crescendo',
          skillNodes: ['frog-b1-2'], // Vault Step: diff 1 -> diff 3 jumps directly to Rung 3
          boardSize: 15,
          foeHp: 1_000_000,
        });
        let capStacks = 0;
        for (let iter = 0; iter < 80; iter++) {
          const sets = findValidSets(st);
          if (sets.length === 0) break;
          const prev = st.passive.prismPrevDiff;
          // Prefer a climbing Set (diff > prev) when possible, else pick lowest diffCount to prime next climb
          const climbs = sets
            .map(s => ({ s, diff: countDifferentAttributes(s, st.attributes) }))
            .sort((a, b) => b.diff - a.diff);
          const climbPick = prev > 0 ? climbs.find(x => x.diff > prev) : undefined;
          const resetPick = climbs[climbs.length - 1];
          const chosen = (climbPick ?? resetPick).s;
          st = playValidMatch(st, 0, { cards: chosen });
          const mult = st.passive.scalingMult ?? 1;
          const stacks = st.passive.scalingStacks ?? 0;
          if (mult >= cap - 1e-6) {
            if (capStacks === 0) capStacks = stacks;
            if (stacks >= capStacks + extraPastCap) break;
          }
        }
        expect(st.passive.scalingMult).toBeGreaterThanOrEqual(cap - 1e-6);

        // Ensure we can execute a genuine Repeat Note (prismPrevDiff match while !prismFreeNote)
        let repeatCards: Card[] | null = null;
        for (let tries = 0; tries < 6; tries++) {
          const sets = findValidSets(st);
          const diffs = new Set(sets.map(s => countDifferentAttributes(s, st.attributes)));
          if (!st.passive.prismFreeNote && st.passive.prismPrevDiff > 0 && diffs.size >= 2) {
            repeatCards = sets.find(s => countDifferentAttributes(s, st.attributes) === st.passive.prismPrevDiff) ?? null;
            if (repeatCards) break;
          }
          // Play a non-repeating Set to land on a board with >=2 diff counts
          const nonRep = sets.find(s => countDifferentAttributes(s, st.attributes) !== st.passive.prismPrevDiff) ?? sets[0];
          st = playValidMatch(st, 0, { cards: nonRep });
        }
        expect(repeatCards).not.toBeNull();
        const beforeMult = st.passive.scalingMult ?? 1;
        const afterRepeat = playValidMatch(st, 0, { cards: repeatCards! });
        assertScalingPassiveSync(afterRepeat, 'frog_harmonic_crescendo');
        expect(afterRepeat.passive.scalingMult!).toBeLessThan(beforeMult);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('decay honesty [raccoon_master_forger]: Felony Bust after hitting cap + extra Contrabands strictly reduces scalingMult', () => {
    const cap = SCALING_PASSIVES.raccoon_master_forger.tuning!.cap;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 14 }), (seed, extraPastCap) => {
        let st = startPbtFight({
          seed,
          fighter: 'Bandit Raccoon',
          scalingPassive: 'raccoon_master_forger',
          startingGraces: 40,
          foeHp: 1_000_000,
        });
        let capStacks = 0;
        for (let iter = 0; iter < 50; iter++) {
          const nearMiss = findInvalidTriple(st, { nearMiss: true, index: iter });
          if (!nearMiss) break;
          const afterG = runReducer(st, { type: 'GRACE_SAVE', cards: nearMiss });
          st = afterG.replacing.length ? runReducer(afterG, { type: 'REPLACE', ids: [...afterG.replacing] }) : afterG;
          const mult = st.passive.scalingMult ?? 1;
          const stacks = st.passive.scalingStacks ?? 0;
          if (mult >= cap - 1e-6) {
            if (capStacks === 0) capStacks = stacks;
            if (stacks >= capStacks + extraPastCap) break;
          }
        }
        expect(st.passive.scalingMult).toBeGreaterThanOrEqual(cap - 1e-6);
        const beforeMult = st.passive.scalingMult ?? 1;

        // 2+-trait mistake triggers Felony Bust -> wipes shields and halves scalingStacks
        const bigMiss = findInvalidTriple(st, { nearMiss: false });
        expect(bigMiss).not.toBeNull();
        expect(isValidCombination(bigMiss!, st.attributes).invalidAttributes.length).toBeGreaterThanOrEqual(2);
        const afterBust = runReducer(st, { type: 'INVALID', cards: bigMiss! });
        expect(afterBust.mistakes).toBe(st.mistakes + 1);
        expect(afterBust.shields).toBe(0);
        expect(afterBust.waveShields).toBe(0);
        assertScalingPassiveSync(afterBust, 'raccoon_master_forger');
        expect(afterBust.passive.scalingMult!).toBeLessThan(beforeMult);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('decay honesty [hare_symphonic_crescendo]: Off-Beat match after hitting cap + extra Peak Beats strictly reduces scalingMult', () => {
    const cap = SCALING_PASSIVES.hare_symphonic_crescendo.tuning!.cap;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 5 }), (seed, extraPastCap) => {
        let st = startPbtFight({
          seed,
          fighter: 'March Hare',
          scalingPassive: 'hare_symphonic_crescendo',
          foeHp: 1_000_000,
        });
        let capStacks = 0;
        for (let iter = 0; iter < 40; iter++) {
          st = tickMs(st, 3000); // inside [2200, 4400] beat window
          st = playValidMatch(st, iter);
          const mult = st.passive.scalingMult ?? 1;
          const stacks = st.passive.scalingStacks ?? 0;
          if (mult >= cap - 1e-6) {
            if (capStacks === 0) capStacks = stacks;
            if (stacks >= capStacks + extraPastCap) break;
          }
        }
        expect(st.passive.scalingMult).toBeGreaterThanOrEqual(cap - 1e-6);
        expect(st.passive.hareFermataShield).toBe(false);
        const beforeMult = st.passive.scalingMult ?? 1;

        // Rushed off-beat match (< 2200ms) must strictly reduce scalingMult
        const afterOffBeat = playValidMatch(tickMs(st, 100), 0);
        expect(afterOffBeat.passive.hareHarmony).toBe(0);
        assertScalingPassiveSync(afterOffBeat, 'hare_symphonic_crescendo');
        expect(afterOffBeat.passive.scalingMult!).toBeLessThan(beforeMult);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('decay honesty [octopus_grand_prestige]: PEEK_SHELL after hitting cap + extra blind matches strictly reduces scalingMult', () => {
    const cap = SCALING_PASSIVES.octopus_grand_prestige.tuning!.cap;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 4 }), (seed, extraPastCap) => {
        let st = startPbtFight({
          seed,
          fighter: 'Crafty Platypus',
          scalingPassive: 'octopus_grand_prestige',
          boardSize: 15,
          foeHp: 1_000_000,
        });
        let capStacks = 0;
        for (let iter = 0; iter < 60; iter++) {
          st = tickMs(st, 3000); // flip previewing shells face-down
          const sets = findValidSets(st);
          const veiledSet = sets.find(s => s.some(c => c.veiled));
          if (veiledSet) {
            st = playValidMatch(st, 0, { cards: veiledSet });
          } else {
            st = playValidMatch(st, iter);
          }
          const mult = st.passive.scalingMult ?? 1;
          const stacks = st.passive.scalingStacks ?? 0;
          if (mult >= cap - 1e-6) {
            if (capStacks === 0) capStacks = stacks;
            if (stacks >= capStacks + extraPastCap) break;
          }
        }
        expect(st.passive.scalingMult).toBeGreaterThanOrEqual(cap - 1e-6);
        st = tickMs(st, 3500);
        const veiled = st.board.find(c => c.veiled);
        expect(veiled).toBeDefined();
        const beforeMult = st.passive.scalingMult ?? 1;

        const afterPeek = runReducer(st, { type: 'PEEK_SHELL', cardId: veiled!.id });
        assertScalingPassiveSync(afterPeek, 'octopus_grand_prestige');
        expect(afterPeek.passive.scalingMult!).toBeLessThan(beforeMult);
      }),
      pbtParams({ numRuns: 8 })
    );
  });

  it('decay honesty [monkey_bounty_king]: skipping a Marked/Sticky/Hazard 3rd card after hitting cap + extra hits strictly reduces scalingMult', () => {
    const cap = SCALING_PASSIVES.monkey_bounty_king.tuning!.cap;
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 4 }), (seed, extraPastCap) => {
        let st = startPbtFight({
          seed,
          fighter: 'Monkey',
          scalingPassive: 'monkey_bounty_king',
          boardSize: 15,
          foeHp: 1_000_000,
        });
        let capStacks = 0;
        for (let iter = 0; iter < 30; iter++) {
          const sets = findValidSets(st);
          expect(sets.length).toBeGreaterThan(0);
          const chosen = sets[0];
          const thirdId = chosen[2].id;
          // Stamp the 3rd tapped card Marked so Showstopper Mark reliably compounds past cap
          st = {
            ...st,
            board: st.board.map(c => (c.id === thirdId ? { ...c, marked: true } : c)),
          };
          const refreshed = chosen.map(c => st.board.find(b => b.id === c.id)!);
          st = playValidMatch(st, 0, { cards: refreshed });
          const mult = st.passive.scalingMult ?? 1;
          const stacks = st.passive.scalingStacks ?? 0;
          if (mult >= cap - 1e-6) {
            if (capStacks === 0) capStacks = stacks;
            if (stacks >= capStacks + extraPastCap) break;
          }
        }
        expect(st.passive.scalingMult).toBeGreaterThanOrEqual(cap - 1e-6);
        const beforeMult = st.passive.scalingMult ?? 1;

        // Play a manual match whose 3rd card is completely plain (not Marked/Sticky/Hazard) -> must strictly reduce scalingMult
        const sets = findValidSets(st);
        expect(sets.length).toBeGreaterThan(0);
        const chosen = sets[0];
        const thirdId = chosen[2].id;
        st = {
          ...st,
          gear: { ...st.gear, bounty: null },
          board: st.board.map(c =>
            c.id === thirdId
              ? {
                  ...c,
                  marked: false,
                  health: undefined,
                  tar: undefined,
                  frozen: undefined,
                  fogged: undefined,
                  cairnTier: undefined,
                  bomb: undefined,
                  cursed: undefined,
                  isDud: undefined,
                }
              : c
          ),
        };
        const plainRefreshed = chosen.map(c => st.board.find(b => b.id === c.id)!);
        const afterSkip = playValidMatch(st, 0, { cards: plainRefreshed });
        assertScalingPassiveSync(afterSkip, 'monkey_bounty_king');
        expect(afterSkip.passive.scalingMult!).toBeLessThan(beforeMult);
      }),
      pbtParams({ numRuns: 8 })
    );
  });

  it('once-per-set scaling honesty: consumeOncePerSetScaling must not double-fire within the same manual turn via Echoes', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<'penguin_aurora_refraction' | 'frog_four_trait_virtuoso'>(
          'penguin_aurora_refraction',
          'frog_four_trait_virtuoso'
        ),
        (seed, spId) => {
          const fighter: CharacterName = spId === 'penguin_aurora_refraction' ? 'Emperor Penguin' : 'Plump Pig';
          let st = startPbtFight({
            seed,
            fighter,
            scalingPassive: spId,
            boardSize: spId === 'frog_four_trait_virtuoso' ? 21 : 15,
            attributes: spId === 'frog_four_trait_virtuoso' ? ['shape', 'color', 'number', 'shading'] : ['shape', 'color', 'number'],
            foeHp: 100_000,
          });
          // Mark every card Holo (for Aurora) and force guaranteed same-turn Echo via echoChanceBonus: 100
          st = {
            ...st,
            board: st.board.map(c => ({ ...c, holo: true })),
            fightScaling: { ...(st.fightScaling ?? {}), echoChanceBonus: 100 },
          };
          const setsWithEcho = findValidSets(st).filter(s => {
            const ids = new Set(s.map(c => c.id));
            return hasAnySet(
              st.board.filter(c => !ids.has(c.id)),
              st.attributes
            );
          });
          fc.pre(setsWithEcho.length > 0);
          const picked =
            spId === 'frog_four_trait_virtuoso'
              ? setsWithEcho.find(s => countDifferentAttributes(s, st.attributes) === 4) ?? setsWithEcho[0]
              : setsWithEcho[0];
          expect(picked).toBeDefined();

          const beforeStacks = st.passive.scalingStacks ?? 0;
          const after = playValidMatch(st, 0, { cards: picked });
          expect(after.manualMatches).toBe(st.manualMatches + 1);
          expect(after.fightMetrics.echoes).toBeGreaterThanOrEqual(st.fightMetrics.echoes + 1);

          const stacksGained = (after.passive.scalingStacks ?? 0) - beforeStacks;
          // A "once per match" (consumeOncePerSetScaling) scaling passive must gain at most 1 stack per manual turn!
          expect(stacksGained).toBeLessThanOrEqual(1);
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });
});

// ─── 3. Echo Isolation Metamorphic Laws (Plump Pig & ALL 14 Fighters) ───────

describe('3. Echo Isolation Metamorphic Laws (Plump Pig & all 14 fighters)', () => {
  it('Plump Pig (chromatic_ladder): Echo Match produces identical damage & rule firings regardless of prismRung (1 vs 3) and never fires ladderRungAtLeast nodes', () => {
    const climbOnlyNodes = ['frog-b2-2', 'frog-b6-1', 'frog-b6-3', 'frog-x-3', 'frog-x-5'];
    fc.assert(
      fc.property(arbSeed, seed => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'Plump Pig',
          skillNodes: climbOnlyNodes,
          startingHints: 3,
          levelId: SANDBOX_LEVEL_ID,
          timed: 'timed',
          timerSeconds: 90,
        });
        // Prime shading ON, every card marked + bonus Power, so Glossy Coat / Glass Eye / Spotlight Sight / Shimmer Beat / Echo Meadow are all armed if prismRung leaks!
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

        // Metamorphic invariants: identical Echo count, damage, and 0 climb-only firings regardless of prismRung (1 vs 3)
        expect(after3.fightMetrics.echoes).toBe(after1.fightMetrics.echoes);
        expect(after3.totalDamage).toBe(after1.totalDamage);

        // Climb-only rules must NEVER fire off a non-climbing Echo Match
        expect(firingDelta(twinRung3, after3, 'node:frog-b6-1#1')).toBe(0); // Glass Eye
        expect(firingDelta(twinRung3, after3, 'node:frog-x-3#0')).toBe(0); // Shimmer Beat extend
        expect(firingDelta(twinRung3, after3, 'node:frog-x-3#1')).toBe(0); // Shimmer Beat time
        expect(firingDelta(twinRung3, after3, 'node:frog-x-5#0')).toBe(0); // Echo Meadow
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Plump Pig (frog-glass-1 Crystal Prism): Echo Match ignores prismRung (1 vs 3) for climb multiplier', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'Plump Pig',
          skillNodes: ['frog-glass-1'],
        });
        const twinRung1: RunState = {
          ...ignited,
          passive: { ...ignited.passive, prismRung: 1, prismPrevDiff: 1 },
        };
        const twinRung3: RunState = {
          ...ignited,
          passive: { ...ignited.passive, prismRung: 3, prismPrevDiff: 3 },
        };

        const after1 = fireIsolatedEcho(twinRung1);
        const after3 = fireIsolatedEcho(twinRung3);

        // Echo Match does not climb the Chromatic Ladder, so Crystal Prism's ×1.6/×2.4 climb mult must NOT leak onto Echoes
        expect(after3.totalDamage).toBe(after1.totalDamage);
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('March Hare (four_four_pocket): Echo Match never inherits hareHarmony on harmonyAtLeast beat-only nodes and never mutates hareHarmony/hareBeatElapsedMs', () => {
    const beatOnlyNodes = ['hare-b1-2', 'hare-b4-2', 'hare-b6-1', 'hare-b6-3', 'hare-x-3'];
    fc.assert(
      fc.property(arbSeed, seed => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'March Hare',
          skillNodes: beatOnlyNodes,
        });
        // Prime marked cards & elapsedMs === lastMatchAtMs (0ms since last match -> arms fastSet(1300) if harmonyAtLeast leaks!)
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

        // Metamorphic invariant: beat-only harmonyAtLeast nodes must NOT fire or add damage on Echoes
        expect(after4.totalDamage).toBe(after0.totalDamage);
        expect(firingDelta(twinH4, after4, 'node:hare-b4-2#0')).toBe(0); // Rest Measure
        expect(firingDelta(twinH4, after4, 'node:hare-b6-1#0')).toBe(0); // Polyrhythm
        expect(firingDelta(twinH4, after4, 'node:hare-b6-3#1')).toBe(0); // Harmonic Arc (rainbow)
        expect(firingDelta(twinH4, after4, 'node:hare-x-3#1')).toBe(0); // Beat Mark
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Monkey (third_card_crown): Echo Match never fires 3rd-tap focalCardTagged nodes (Prism Finale, Bullseye Toss, Treasure Grab)', () => {
    const focalNodes = ['monkey-b1-3', 'monkey-b3-2', 'monkey-b4-2'];
    fc.assert(
      fc.property(arbSeed, seed => {
        const baseIgnited = startIsolatedEchoHarness({
          seed,
          fighter: 'Monkey',
          skillNodes: [],
        });
        const focalIgnited = startIsolatedEchoHarness({
          seed,
          fighter: 'Monkey',
          skillNodes: focalNodes,
        });

        // Stamp every card holo + marked + Power so any Echo Set's 3rd card carries all focal tags
        const tagBoard = (b: Card[]) => b.map(c => ({ ...c, holo: true, marked: true, bonusPoints: 5 }));
        const baseReady: RunState = { ...baseIgnited, board: tagBoard(baseIgnited.board) };
        const focalReady: RunState = { ...focalIgnited, board: tagBoard(focalIgnited.board) };

        const afterBase = fireIsolatedEcho(baseReady);
        const afterFocal = fireIsolatedEcho(focalReady);

        // Echo Matches have no player 3rd tap: focalCardTagged nodes must NOT add damage, coins, or rule firings!
        expect(afterFocal.totalDamage).toBe(afterBase.totalDamage);
        expect(afterFocal.coins).toBe(afterBase.coins);
        expect(firingDelta(focalReady, afterFocal, 'node:monkey-b3-2#0')).toBe(0);
        expect(firingDelta(focalReady, afterFocal, 'node:monkey-b4-2#0')).toBe(0);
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
          skillNodes: ['octopus-b1-3', 'octopus-b5-3', 'octopus-b6-3'],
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

        // Echo Match never increments/resets platypusBlindChain or inherits Shell Game / blindChainAtLeast bonuses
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
          skillNodes: ['viper-b3-1', 'viper-b5-1', 'viper-b6-1'],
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

  it('Panda (grudge): Echo Match never steals or zeroes primed Grudge in passiveSetDamageBreakdown', () => {
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 4 }), (seed, grudgeStacks) => {
        const ignited = startIsolatedEchoHarness({
          seed,
          fighter: 'Panda',
          skillNodes: [],
        });
        const twinZero: RunState = { ...ignited, passive: { ...ignited.passive, grudge: 0 } };
        const twinPrimed: RunState = { ...ignited, passive: { ...ignited.passive, grudge: grudgeStacks } };

        const afterZero = fireIsolatedEcho(twinZero);
        const afterPrimed = fireIsolatedEcho(twinPrimed);

        // Echo Match must NOT steal primed Grudge stacks or unleash Grudge damage
        expect(afterPrimed.passive.grudge).toBe(grudgeStacks);
        expect(afterPrimed.totalDamage).toBe(afterZero.totalDamage);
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

// ─── 4. Glass Cannon 1-HP Lock & Skill-Tree Rule Cap Laws ───────────────────

describe('4. Glass Cannon 1-HP Lock (all 14 keystones) & Skill-Tree Rule Cap Laws', () => {
  it('locks maxHearts === 1 and hearts <= 1 across ALL 14 *-glass-1 keystones through Life Vessel, Life Link, Soul Harvest, emptyHeart, bankSoul, healing, SACRIFICE, and wave transitions', () => {
    const emptyHeartNodesByFighter: Partial<Record<CharacterName, string[]>> = {
      'Orange Tabby': ['tabby-0-7'],
      'Cairn Turtle': ['turtle-b6-3'],
      'Ember Tiger': ['drake-b5-3'],
      'Sleepy Sloth': ['viper-b6-3'],
    };

    const testedGlassFighters = new Set<CharacterName>();

    fc.assert(
      fc.property(arbSeed, seed => {
        for (let fi = 0; fi < ALL_FIGHTER_NAMES.length; fi++) {
          const fighter = ALL_FIGHTER_NAMES[fi];
          testedGlassFighters.add(fighter);
          const glassId = glassCannonNodeIdOf(fighter);
          const extraNodes = emptyHeartNodesByFighter[fighter] ?? [];

          let st = startPbtFight({
            seed: ((seed + fi * 53) % 0x7fffffff) + 1,
            fighter,
            skillNodes: [glassId, ...extraNodes],
            weapons: [
              { id: 'life-vessel', level: 5 },
              { id: 'life-link', level: 5 },
              { id: 'soul-harvest', level: 5 },
              { id: 'mending-charm', level: 5 },
            ],
            equippedEvolutions: {
              'life-vessel': 'life-vessel:vital-bastion',
              'life-link': 'life-link:heartblast-ward',
              'soul-harvest': fi % 2 === 0 ? 'soul-harvest:reapers-toll' : 'soul-harvest:spectral-choir',
            },
            levelId: '3-3', // multi-wave level
            hearts: 5,
            relief: { extraHearts: 2 },
            foeHp: 45, // low HP so waves transition cleanly
          });

          const assertOneHp = (s: RunState) => {
            expect(s.maxHearts).toBe(1);
            expect(s.hearts).not.toBeNull();
            expect(s.hearts!).toBeLessThanOrEqual(1);
            expect(s.hearts!).toBeGreaterThanOrEqual(0);
            assertCoreRunInvariants(s);
          };

          assertOneHp(st);

          // SACRIFICE must be strictly rejected at 1 HP
          const sacTarget = st.board.slice(0, 3).map(c => c.id);
          const afterSac = runReducer(st, { type: 'SACRIFICE', cardIds: sacTarget });
          expect(afterSac).toBe(st);
          assertOneHp(afterSac);

          // Ignite heart/soul evolutions, parry (triggers emptyHeart on Cat Reflexes), match across waves
          for (let step = 0; step < 8 && st.status !== 'won' && st.status !== 'lost'; step++) {
            if (st.status === 'intermission') {
              st = runReducer(st, { type: 'NEXT_WAVE' });
              assertOneHp(st);
              continue;
            }
            if (step === 0) {
              st = runReducer(st, { type: 'DEV_TRIGGER_EVO', weaponId: 'soul-harvest' });
              assertOneHp(st);
              st = runReducer(st, { type: 'DEV_TRIGGER_EVO', weaponId: 'life-vessel' });
              assertOneHp(st);
            }
            if (step === 1) {
              st = runReducer(st, { type: 'DEV_TRIGGER_PARRY', window: 'perfect' });
            }
            // Repeatedly trigger Soul Harvest `bankSoul` overheals via matches + heals
            st = playValidMatch(st, step);
            assertOneHp(st);
          }
        }
      }),
      pbtParams({ numRuns: 2 })
    );

    expect(testedGlassFighters.size).toBe(FIGHTERS.length);
  });

  it('DEV_SET_HEARTS strictly honors the 1-HP Glass Cannon lock across all 14 *-glass-1 keystones', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, fc.integer({ min: 2, max: 10 }), (seed, fighter, targetHearts) => {
        const glassId = glassCannonNodeIdOf(fighter);
        const st = startPbtFight({
          seed,
          fighter,
          skillNodes: [glassId],
          levelId: SANDBOX_LEVEL_ID,
        });
        expect(st.maxHearts).toBe(1);
        expect(st.hearts).toBe(1);

        const after = runReducer(st, { type: 'DEV_SET_HEARTS', hearts: targetHearts });
        expect(after.maxHearts).toBe(1);
        expect(after.hearts).toBeLessThanOrEqual(1);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('DEV_SWAP_LOADOUT preserves 1-HP Glass Cannon lock and keeps WeaponBuild.tuning as a record (not numeric 0)', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, fc.integer({ min: 1, max: 5 }), (seed, fighter, lv) => {
        const glassId = glassCannonNodeIdOf(fighter);
        const st = startPbtFight({
          seed,
          fighter,
          skillNodes: [glassId],
          levelId: SANDBOX_LEVEL_ID,
        });
        expect(st.maxHearts).toBe(1);

        const afterSwap = runReducer(st, {
          type: 'DEV_SWAP_LOADOUT',
          weaponId: 'life-vessel',
          weaponLevel: lv,
        });
        expect(afterSwap.maxHearts).toBe(1);
        expect(afterSwap.hearts).toBeLessThanOrEqual(1);

        // WeaponBuild.tuning contract: must be a plain record `{}`, never numeric `0`
        const build = afterSwap.weaponBuilds['life-vessel'];
        expect(build).toBeDefined();
        expect(typeof build.tuning).toBe('object');
        expect(build.tuning).not.toBeNull();
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('enforces maxPerFight, maxPerWave, maxPerTurn, and firstMistakeSinceSet caps across skill tree rules and evolutions', () => {
    const cappedNodeFixtures: readonly { fighter: CharacterName; nodes: readonly string[] }[] = [
      { fighter: 'Sly Fox', nodes: ['fox-0-2', 'fox-0-8', 'fox-0-9', 'fox-x-1'] },
      { fighter: 'Emperor Penguin', nodes: ['penguin-0-3', 'penguin-1-3', 'penguin-cap-2'] },
      { fighter: 'Axolotl', nodes: ['axolotl-0-8'] },
      { fighter: 'Bandit Raccoon', nodes: ['raccoon-b4-1', 'raccoon-b5-2', 'raccoon-b6-1', 'raccoon-b6-2', 'raccoon-x-3'] },
      { fighter: 'Crafty Platypus', nodes: ['octopus-b6-3', 'octopus-x-3'] },
      { fighter: 'Sleepy Sloth', nodes: ['viper-b3-3', 'viper-b6-1', 'viper-x-4'] },
      { fighter: 'March Hare', nodes: ['hare-b3-1'] },
      { fighter: 'Orange Tabby', nodes: ['tabby-0-7'] },
    ];

    // 1. maxPerFight & maxPerWave across multi-wave combat (`3-3`)
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom(...(cappedNodeFixtures as [(typeof cappedNodeFixtures)[number], ...(typeof cappedNodeFixtures)[number][]])),
        arbPbtStepSequence(8, 14),
        (seed, fixture, steps) => {
          const initial = startPbtFight({
            seed,
            fighter: fixture.fighter,
            skillNodes: fixture.nodes,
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
              skillNodes: cur.skillNodes,
              weapons: cur.weapons,
              weaponEvolutions: cur.weaponEvolutions,
              scalingPassive: cur.scalingPassive,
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

    // 2. firstMistakeSinceSet fires at most once across consecutive mistakes until reset by a valid Set
    fc.assert(
      fc.property(arbSeed, seed => {
        let st = startPbtFight({
          seed,
          fighter: 'Panda',
          skillNodes: ['panda-0-7', 'panda-0-9', 'panda-1-2'], // Hard Lesson, Payback, Scavenger (all firstMistakeSinceSet)
          levelId: SANDBOX_LEVEL_ID,
          trackRuleFirings: true,
        });
        st = { ...st, waveShields: 0, shields: 0 };

        // Make 3 consecutive mistakes with zero valid Sets between them
        for (let m = 0; m < 3; m++) {
          const bad = findInvalidTriple(st, { index: m });
          if (!bad) break;
          const after = runReducer(st, { type: 'INVALID', cards: bad });
          st = after.replacing.length ? runReducer(after, { type: 'REPLACE', ids: [...after.replacing] }) : after;
        }
        expect(st.mistakes).toBe(3);
        expect(st.ruleFirings?.['node:panda-0-7#0'] ?? 0).toBeLessThanOrEqual(1);
        expect(st.ruleFirings?.['node:panda-0-9#0'] ?? 0).toBeLessThanOrEqual(1);
        expect(st.ruleFirings?.['node:panda-1-2#0'] ?? 0).toBeLessThanOrEqual(1);

        // One valid Set resets `mistakeRewardUsedThisSet` so the next mistake can trigger once more
        const afterSet = playValidMatchDetailed(st, 0).state;
        expect(afterSet.mistakeRewardUsedThisSet).toBe(false);
        const badAfterSet = findInvalidTriple(afterSet);
        if (badAfterSet) {
          const after4 = runReducer(afterSet, { type: 'INVALID', cards: badAfterSet });
          expect(after4.ruleFirings?.['node:panda-0-7#0'] ?? 0).toBe(2);
          expect(after4.ruleFirings?.['node:panda-1-2#0'] ?? 0).toBe(2);
        }
      }),
      pbtParams({ numRuns: 10 })
    );

    // Sanity check: confirm every single node in SKILL_NODES resolves via getSkillNode
    for (const node of SKILL_NODES) {
      expect(getSkillNode(node.id)?.id).toBe(node.id);
    }
  });
});
