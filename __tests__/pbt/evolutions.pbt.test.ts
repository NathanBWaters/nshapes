/**
 * Property-Based Testing (PBT) suite for TrioEvo' 168 Per-Weapon Evolutions
 * (`WEAPON_EVOLUTIONS` — 158 permanent/ascending + 22 `one_shot`).
 *
 * Covers:
 *  1. Exhaustive 168-evolution structural integrity, Turn-0 clean slate, natural & dev
 *     lifecycle sweeps (all 158 permanent + all 22 `one_shot` including `endEvolution`),
 *     and fuzzed multi-evolution combat state machine + `setAdvancesChargingEvo` parity.
 *  2. Timed vs. Untimed Ascension parity, `extendEvolutions` sub-3s pacing, and
 *     single-manual-turn (`MATCH` + `REPLACE`) double-Ascension prevention.
 *  3. Ascension escalation (`overchargeTargetFor`) across Tiers 1..5, Lab Tiers 0..3,
 *     `trait_cycle`/`inSingleSet` soft-lock ceiling, and `sets_or_proc` escalation.
 *  4. Bounded single-source `addFightScaling` scaling (`holoMultBonus`, `cardPowerMult`,
 *     `slotPowerMult`, `linkDamageMult`, `burnMult`, `blastMult`, `echoDamageMult`,
 *     `markMult`), `fightMults` ceilings, and per-action collateral/Echo guardrails.
 *  5. Condition & rule isolation laws (`applyEffect` guard scoping, `emptyHeart` cap
 *     clamping, `special_cards_matched` `evoChargeSpeedBonus` parity, and post-KO
 *     zero-ignition guarantee).
 */
import * as fc from 'fast-check';
import type { Card } from '@/types';
import type { FightScalingKey, Trigger } from '@/adventure/rules/types';
import type { RunState, WeaponEvolutionDef } from '@/adventure/types';
import { BASE_RULES } from '@/adventure/data/rules';
import {
  MIN_EVOLUTION_TARGET,
  conditionTarget,
  effectiveCooldownMsFor,
  endEvolution,
  evaluateWeaponEvolutionsOnSet,
  evolutionLifecycle,
  extendEvolutions,
  isPermanentEvolution,
  setAdvancesChargingEvo,
  type SetEvalTelemetry,
} from '@/adventure/engine/evolutions';
import { addTime, begin, finish, mods, type Draft, type FightHooks } from '@/adventure/engine/fight';
import { countDifferentAttributes, differingAttributes, isRainbow } from '@/adventure/engine/sets';
import { activeWeaponEvolutions } from '@/adventure/engine/sources';
import {
  MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION,
  MAX_EVO_ECHOES_PER_ACTION,
  applyEffect,
} from '@/adventure/rules/engine';
import {
  ALL_ARMORY_WEAPON_IDS,
  ALL_EVOLUTION_IDS,
  EVOLUTIONS_BY_WEAPON,
  EVOLUTION_COUNT,
  EVOLUTION_WEAPON_COUNT,
  SANDBOX_LEVEL_ID,
  WEAPON_EVOLUTIONS,
  WEAPON_EVOLUTION_MAP,
  arbEvoMapForWeapons,
  arbFighterName,
  arbLabTier,
  arbLevelId,
  arbPbtStepSequence,
  arbSeed,
  arbWeaponLoadout,
  assertCoreRunInvariants,
  findValidSets,
  getWeaponEvolution,
  pbtParams,
  playFightSequence,
  playValidMatch,
  playValidMatchDetailed,
  runReducer,
  startPbtFight,
  type WeaponSpec,
} from './harness';

// ─── Shared Helpers & Arbitraries ───────────────────────────────────────────

const PERMANENT_EVOLUTIONS: readonly WeaponEvolutionDef[] = WEAPON_EVOLUTIONS.filter(
  e => isPermanentEvolution(e)
);
const ONE_SHOT_EVOLUTIONS: readonly WeaponEvolutionDef[] = WEAPON_EVOLUTIONS.filter(
  e => !isPermanentEvolution(e)
);

const arbPermanentEvo: fc.Arbitrary<WeaponEvolutionDef> = fc.constantFrom(
  ...(PERMANENT_EVOLUTIONS as [WeaponEvolutionDef, ...WeaponEvolutionDef[]])
);

const arbEvoDef: fc.Arbitrary<WeaponEvolutionDef> = fc.constantFrom(
  ...(WEAPON_EVOLUTIONS as [WeaponEvolutionDef, ...WeaponEvolutionDef[]])
);

const HIGH_FREQ_TRIGGER_KINDS = new Set<Trigger['on']>([
  'linkDestroyed',
  'linkCreated',
  'cardBurned',
  'weapon',
  'healed',
  'hurt',
  'stickyBroken',
  'stickyBurned',
  'comboStep',
]);

/** Minimal hooks for isolated draft-level evolution helper tests (`addTime`, `extendEvolutions`, `endEvolution`, `applyEffect`). */
const makeEvoDraftHooks = (): FightHooks => ({
  autoSet: () => false,
  burnPending: () => 0,
  applyEffect: (d, eff, label, ownerWeaponId) => applyEffect(d, eff, label, ownerWeaponId),
  endEvolution: (d, weaponId) => endEvolution(d, weaponId),
  extendEvolutions: (d, ms, scope, ownerWeaponId) => extendEvolutions(d, ms, scope, ownerWeaponId),
});

/** Equip a single evolution's owning weapon (giving `understudy` a valid left neighbor). */
const weaponsForEvo = (def: WeaponEvolutionDef, level = 3): WeaponSpec[] =>
  def.weaponId === 'understudy'
    ? [
        { id: 'blast-powder', level },
        { id: 'understudy', level },
      ]
    : [{ id: def.weaponId, level }];

/** Verify strict Turn-0 clean slate for every initialized evolution tracker. */
const assertTurnZeroCleanSlate = (state: RunState, expectedCount?: number) => {
  if (expectedCount !== undefined) {
    expect(state.weaponEvolutions).toHaveLength(expectedCount);
  }
  expect(state.evolutionsTriggered).toBe(0);
  for (const evo of state.weaponEvolutions) {
    expect(evo.phase).toBe('charging');
    expect(evo.progress).toBe(0);
    expect(evo.almostReady).toBe(false);
    expect(evo.ascensionTier ?? 0).toBe(0);
    expect(evo.triggersCount).toBe(0);
    expect(evo.overchargeProgress ?? 0).toBe(0);
    expect(evo.activeRemainingMs).toBe(0);
    expect(evo.cooldownRemainingMs).toBe(0);
    const minTarget = (state.evolutionLabTier ?? 0) >= 3 ? 1 : (state.evolutionLabTier ?? 0) >= 1 ? 2 : MIN_EVOLUTION_TARGET;
    expect(evo.target).toBeGreaterThanOrEqual(minTarget);
  }
};

/** Assert universal evolution runtime state machine invariants between consecutive states. */
const assertEvoStateMachineInvariants = (
  state: RunState,
  prevState?: RunState,
  context = ''
) => {
  const prevById = new Map((prevState?.weaponEvolutions ?? []).map(e => [e.evoId, e]));
  for (const evo of state.weaponEvolutions) {
    const def = getWeaponEvolution(evo.evoId);
    expect(def).toBeDefined();
    const isPerm = isPermanentEvolution(def!);
    expect(Boolean(evo.permanent)).toBe(isPerm);

    if (evo.phase === 'charging') {
      expect(evo.activeRemainingMs).toBe(0);
      expect(evo.cooldownRemainingMs).toBe(0);
      expect(evo.progress).toBeLessThan(evo.target);
    } else if (evo.phase === 'active') {
      expect(evo.cooldownRemainingMs).toBe(0);
      expect(evo.triggersCount).toBeGreaterThanOrEqual(1);
      expect(evo.ascensionTier ?? 0).toBeGreaterThanOrEqual(1);
      if (!isPerm) {
        expect(evo.activeRemainingMs).toBeGreaterThan(0);
      }
      if (evo.overchargeTarget !== undefined) {
        const ocFloor = (state.evolutionLabTier ?? 0) >= 2 ? 1 : 2;
        expect(evo.overchargeTarget).toBeGreaterThanOrEqual(ocFloor);
      }
    } else if (evo.phase === 'cooldown') {
      if (isPerm) {
        throw new Error(
          `[Evo state machine ${context}] Permanent evolution ${evo.evoId} entered cooldown phase`
        );
      }
      expect(evo.activeRemainingMs).toBe(0);
      expect(evo.cooldownRemainingMs).toBeGreaterThan(0);
      expect(evo.progress).toBe(0);
      expect(evo.almostReady).toBe(false);
    }

    const prev = prevById.get(evo.evoId);
    if (prev) {
      expect(evo.triggersCount).toBeGreaterThanOrEqual(prev.triggersCount);
      if (isPerm && prev.phase === 'active') {
        expect(evo.phase).toBe('active');
        expect(evo.ascensionTier ?? 0).toBeGreaterThanOrEqual(prev.ascensionTier ?? 0);
      }
    }
  }
};

/** Advance a fight's clock by `totalMs` in realistic 1s chunks. */
const tickMs = (state: RunState, totalMs: number, chunkMs = 1000): RunState => {
  let cur = state;
  let left = Math.max(0, Math.round(totalMs));
  while (left > 0 && cur.status === 'playing') {
    const dt = Math.min(chunkMs, left);
    cur = runReducer(cur, { type: 'TICK', ms: dt });
    left -= dt;
  }
  return cur;
};

/** Collect all linked board slot indices from `state.connections`. */
const linkedSlotSetOf = (state: RunState): Set<number> => {
  const out = new Set<number>();
  for (const conn of state.connections) {
    out.add(conn.positionA);
    out.add(conn.positionB);
  }
  return out;
};

/** Check whether an evolution definition has an `endEvolution` effect anywhere in its opening or rules. */
const hasEndEvolutionEffect = (def: WeaponEvolutionDef): boolean => {
  const check = (effects: readonly unknown[] | undefined): boolean => {
    if (!effects) return false;
    for (const raw of effects) {
      const eff = raw as { do?: string; thenEffects?: readonly unknown[] };
      if (eff.do === 'endEvolution') return true;
      if (eff.thenEffects && check(eff.thenEffects)) return true;
    }
    return false;
  };
  if (check(def.openingEffects)) return true;
  for (const r of def.source.rules ?? []) {
    if (check(r.effects)) return true;
  }
  return false;
};

// ─── 1. Exhaustive 168-Evolution Structural & Lifecycle Sweep ───────────────

describe('1. Exhaustive 168-evolution structural & lifecycle sweep', () => {
  it('enforces static registry, slot, condition target, and lifecycle invariants across all 207 evolutions', () => {
    expect(WEAPON_EVOLUTIONS).toHaveLength(207);
    expect(EVOLUTION_COUNT).toBe(207);
    expect(EVOLUTION_WEAPON_COUNT).toBe(69);
    expect(ALL_EVOLUTION_IDS).toHaveLength(207);
    expect(new Set(ALL_EVOLUTION_IDS).size).toBe(207);
    expect(WEAPON_EVOLUTION_MAP.size).toBe(207);

    expect(PERMANENT_EVOLUTIONS).toHaveLength(181);
    expect(ONE_SHOT_EVOLUTIONS).toHaveLength(26);

    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      const evos = EVOLUTIONS_BY_WEAPON[weaponId];
      expect(evos).toHaveLength(3);
      expect(evos.map(e => e.slotIndex).sort((a, b) => a - b)).toEqual([0, 1, 2]);
      for (const evo of evos) {
        expect(evo.weaponId).toBe(weaponId);
        expect(evo.id.startsWith(`${weaponId}:`)).toBe(true);
      }
    }

    for (const def of WEAPON_EVOLUTIONS) {
      expect(conditionTarget(def.condition)).toBeGreaterThanOrEqual(MIN_EVOLUTION_TARGET);
      expect(def.durationMs).toBeGreaterThan(0);

      const lifecycle = evolutionLifecycle(def);
      if (def.oneShot) {
        expect(lifecycle).toBe('one_shot');
        expect(isPermanentEvolution(def)).toBe(false);
        const canEnd =
          hasEndEvolutionEffect(def) || Boolean(def.source.modifiers?.cancelEchoIgnitions);
        expect(canEnd).toBe(true);
      } else {
        expect(lifecycle).toBe('permanent');
        expect(isPermanentEvolution(def)).toBe(true);
        expect((def.onAscend && def.onAscend.length > 0) || Boolean(def.evoScaling)).toBe(true);
      }
    }
  });

  it('guarantees Turn-0 clean slate across randomized evolutions, Lab tiers, and Turn-0 proc weapons', () => {
    const turnZeroWeapons = ['web-weaver', 'field-stone', 'life-vessel'];

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbLabTier,
        arbLevelId,
        fc.boolean(),
        arbWeaponLoadout(1, 6).chain(loadout =>
          fc.record({
            loadout: fc.constant(loadout),
            evos: arbEvoMapForWeapons(loadout.map(w => w.id)),
          })
        ),
        (seed, fighter, labTier, levelId, includeTurnZeroPack, build) => {
          const loadout = includeTurnZeroPack
            ? [
                ...turnZeroWeapons.map(id => ({ id, level: 5 })),
                ...build.loadout.filter(w => !turnZeroWeapons.includes(w.id)).slice(0, 1),
              ]
            : build.loadout;
          const equipped: Record<string, string> = {};
          for (const w of loadout) {
            equipped[w.id] = build.evos[w.id] ?? EVOLUTIONS_BY_WEAPON[w.id][seed % 3].id;
          }
          const state = startPbtFight({
            seed,
            fighter,
            weapons: loadout,
            equippedEvolutions: equipped,
            evolutionLabTier: labTier,
            levelId,
          });
          assertTurnZeroCleanSlate(state, loadout.length);
          assertCoreRunInvariants(state);
          assertEvoStateMachineInvariants(state);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('sweeps ALL 158 permanent evolutions through equip -> natural progress -> ignite -> ascend -> tick non-expiry -> combat', () => {
    for (let idx = 0; idx < PERMANENT_EVOLUTIONS.length; idx++) {
      const def = PERMANENT_EVOLUTIONS[idx];
      const labTier = (idx % 4) as 0 | 1 | 2 | 3;
      const timed = idx % 2 === 0;
      const seed = 1001 + idx * 17;

      const s0 = startPbtFight({
        seed,
        weapons: weaponsForEvo(def, 3),
        equippedEvolutions: { [def.weaponId]: def.id },
        evolutionLabTier: labTier,
        levelId: SANDBOX_LEVEL_ID,
        timed: timed ? 'timed' : 'untimed',
        timerSeconds: timed ? 180 : undefined,
        sandbox: true,
        foeHp: 100_000,
      });

      assertTurnZeroCleanSlate(s0);
      assertCoreRunInvariants(s0, undefined, { context: `perm-init:${def.id}` });

      const tracker0 = s0.weaponEvolutions.find(e => e.evoId === def.id);
      expect(tracker0).toBeDefined();
      const target = tracker0!.target;

      // 1. Natural progress up to target - 1 -> stays charging + almostReady (when target >= 2)
      let sAlmost = s0;
      if (target > 1) {
        sAlmost = runReducer(s0, {
          type: 'DEV_ADVANCE_EVO',
          weaponId: def.weaponId,
          amount: target - 1,
        });
        const tAlmost = sAlmost.weaponEvolutions.find(e => e.evoId === def.id)!;
        expect(tAlmost.phase).toBe('charging');
        expect(tAlmost.progress).toBe(target - 1);
        expect(tAlmost.almostReady).toBe(true);
        assertCoreRunInvariants(sAlmost, s0, { context: `perm-almost:${def.id}` });
      }

      // 2. Final natural progress step -> ignites to Tier 1 active
      const sIgnited = runReducer(sAlmost, {
        type: 'DEV_ADVANCE_EVO',
        weaponId: def.weaponId,
        amount: 1,
      });
      const tIgnited = sIgnited.weaponEvolutions.find(e => e.evoId === def.id)!;
      expect(tIgnited.phase).toBe('active');
      expect(tIgnited.ascensionTier).toBe(1);
      expect(tIgnited.triggersCount).toBe(1);
      expect(tIgnited.overchargeProgress).toBe(0);
      assertCoreRunInvariants(sIgnited, sAlmost, { context: `perm-ignite:${def.id}` });
      assertEvoStateMachineInvariants(sIgnited, sAlmost, def.id);

      // 3. Ascend via DEV_TRIGGER_EVO -> Tier 2 active
      const sAscended = runReducer(sIgnited, {
        type: 'DEV_TRIGGER_EVO',
        weaponId: def.weaponId,
      });
      const tAscended = sAscended.weaponEvolutions.find(e => e.evoId === def.id)!;
      expect(tAscended.phase).toBe('active');
      expect(tAscended.ascensionTier).toBe(2);
      expect(tAscended.triggersCount).toBe(2);
      assertCoreRunInvariants(sAscended, sIgnited, { context: `perm-ascend:${def.id}` });
      assertEvoStateMachineInvariants(sAscended, sIgnited, def.id);

      // 4. Permanent evolutions NEVER expire on TICK (even past durationMs)
      const sTicked = tickMs(sAscended, 25_000, 5000);
      const tTicked = sTicked.weaponEvolutions.find(e => e.evoId === def.id)!;
      expect(tTicked.phase).toBe('active');
      expect(tTicked.ascensionTier ?? 0).toBeGreaterThanOrEqual(2);
      assertCoreRunInvariants(sTicked, sAscended, { context: `perm-tick:${def.id}` });

      // 5. Run live combat turns with invariant checks at every step
      const seq = playFightSequence(
        sTicked,
        [
          { kind: 'match', setIndex: idx },
          { kind: 'tick', ms: 1500 },
          { kind: 'match', setIndex: idx + 1 },
        ],
        {
          checkInvariants: true,
          onStep: rec => assertEvoStateMachineInvariants(rec.state, rec.prevState, def.id),
        }
      );
      const tEnd = seq.finalState.weaponEvolutions.find(e => e.evoId === def.id)!;
      expect(tEnd.phase).toBe('active');
      expect(tEnd.ascensionTier ?? 0).toBeGreaterThanOrEqual(2);
    }
  });

  it('sweeps ALL 22 one_shot evolutions through active -> endEvolution/expiry -> cooldown -> charging -> re-ignite cleanly', () => {
    for (let idx = 0; idx < ONE_SHOT_EVOLUTIONS.length; idx++) {
      const def = ONE_SHOT_EVOLUTIONS[idx];
      const labTier = (idx % 4) as 0 | 1 | 2 | 3;
      const timed = idx % 2 === 0;
      const seed = 4001 + idx * 23;
      const instantOpeningEnd = (def.openingEffects ?? []).some(e => e.do === 'endEvolution');

      const s0 = startPbtFight({
        seed,
        weapons: weaponsForEvo(def, 4),
        equippedEvolutions: { [def.weaponId]: def.id },
        evolutionLabTier: labTier,
        levelId: SANDBOX_LEVEL_ID,
        timed: timed ? 'timed' : 'untimed',
        timerSeconds: timed ? 240 : undefined,
        sandbox: true,
        foeHp: 100_000,
      });

      assertTurnZeroCleanSlate(s0);
      assertCoreRunInvariants(s0, undefined, { context: `oneshot-init:${def.id}` });

      // Ignite via DEV_TRIGGER_EVO
      const sIgnited = runReducer(s0, { type: 'DEV_TRIGGER_EVO', weaponId: def.weaponId });
      assertCoreRunInvariants(sIgnited, s0, { context: `oneshot-ignite:${def.id}` });
      assertEvoStateMachineInvariants(sIgnited, s0, def.id);

      const tIgnited = sIgnited.weaponEvolutions.find(e => e.evoId === def.id)!;
      expect(tIgnited.triggersCount).toBe(1);

      let sInCooldown: RunState;
      if (instantOpeningEnd) {
        // Instant-opening 1-shots must emit evolution_start BEFORE evo_ended_early / evolution_end
        const startEv = sIgnited.events.find(e => e.type === 'evolution_start');
        const earlyEv = sIgnited.events.find(e => e.type === 'evo_ended_early');
        const endEv = sIgnited.events.find(e => e.type === 'evolution_end');
        expect(startEv).toBeDefined();
        expect(earlyEv).toBeDefined();
        expect(endEv).toBeDefined();
        expect(startEv!.id).toBeLessThan(earlyEv!.id);
        expect(earlyEv!.id).toBeLessThan(endEv!.id);

        expect(tIgnited.phase).toBe('cooldown');
        expect(tIgnited.activeRemainingMs).toBe(0);
        expect(tIgnited.cooldownRemainingMs).toBeGreaterThan(0);
        expect(tIgnited.progress).toBe(0);
        expect(activeWeaponEvolutions(sIgnited.weaponEvolutions).some(e => e.evoId === def.id)).toBe(false);
        sInCooldown = sIgnited;
      } else {
        expect(tIgnited.phase).toBe('active');
        expect(tIgnited.activeRemainingMs).toBeGreaterThan(0);
        expect(activeWeaponEvolutions(sIgnited.weaponEvolutions).some(e => e.evoId === def.id)).toBe(true);

        // Part A: Direct `endEvolution` early-termination must cleanly transition active -> cooldown & clear stale modifiers/counters
        const draft = begin(sIgnited, makeEvoDraftHooks());
        draft.evoCounters = { ...(draft.evoCounters ?? {}), feedbackEchoes: 4 };
        const ended = endEvolution(draft, def.weaponId);
        const sEndedDirect = finish(draft, sIgnited);
        expect(ended).toBe(true);
        const tDirect = sEndedDirect.weaponEvolutions.find(e => e.evoId === def.id)!;
        expect(tDirect.phase).toBe('cooldown');
        expect(tDirect.activeRemainingMs).toBe(0);
        expect(tDirect.cooldownRemainingMs).toBe(effectiveCooldownMsFor(def, labTier));
        expect(tDirect.progress).toBe(0);
        expect(tDirect.almostReady).toBe(false);
        expect(tDirect.altSetsProgress ?? 0).toBe(0);
        expect(activeWeaponEvolutions(sEndedDirect.weaponEvolutions).some(e => e.evoId === def.id)).toBe(false);
        expect(sEndedDirect.evoCounters?.feedbackEchoes ?? 0).toBe(0);
        expect(sEndedDirect.events.some(e => e.type === 'evo_ended_early')).toBe(true);
        expect(sEndedDirect.events.some(e => e.type === 'evolution_end')).toBe(true);

        // Part B: Live combat + timer expiry through runReducer
        const seq = playFightSequence(
          sIgnited,
          [
            { kind: 'match', setIndex: idx },
            { kind: 'tick', ms: 1000 },
          ],
          {
            checkInvariants: true,
            onStep: rec => assertEvoStateMachineInvariants(rec.state, rec.prevState, def.id),
          }
        );
        const tMid = seq.finalState.weaponEvolutions.find(e => e.evoId === def.id)!;
        sInCooldown =
          tMid.phase === 'active'
            ? tickMs(seq.finalState, tMid.activeRemainingMs + 1000, 5000)
            : seq.finalState;
      }

      const tCooldown = sInCooldown.weaponEvolutions.find(e => e.evoId === def.id)!;
      expect(tCooldown.phase).toBe('cooldown');
      expect(tCooldown.activeRemainingMs).toBe(0);
      expect(tCooldown.cooldownRemainingMs).toBeGreaterThan(0);
      expect(tCooldown.progress).toBe(0);
      expect(tCooldown.almostReady).toBe(false);
      expect(activeWeaponEvolutions(sInCooldown.weaponEvolutions).some(e => e.evoId === def.id)).toBe(false);
      assertCoreRunInvariants(sInCooldown, undefined, { context: `oneshot-cd:${def.id}` });

      // Tick past cooldown -> cleanly returns to charging
      const sRecharging = tickMs(sInCooldown, tCooldown.cooldownRemainingMs + 1000, 5000);
      const tRecharging = sRecharging.weaponEvolutions.find(e => e.evoId === def.id)!;
      expect(tRecharging.phase).toBe('charging');
      expect(tRecharging.cooldownRemainingMs).toBe(0);
      expect(tRecharging.activeRemainingMs).toBe(0);
      expect(tRecharging.progress).toBe(0);
      expect(tRecharging.almostReady).toBe(false);
      assertCoreRunInvariants(sRecharging, sInCooldown, { context: `oneshot-charging:${def.id}` });

      // Re-ignite cleanly and confirm per-evo rule counters reset
      const seededRuleState: RunState = {
        ...sRecharging,
        ruleState: {
          ...sRecharging.ruleState,
          [`evo:${def.id}#0`]: { evoFirings: 9 },
          [`__wipeIntercepted:evo:${def.id}`]: { evoFirings: 1 },
          [`__evoHeal:${def.id}`]: { evoFirings: 3 },
        },
      };
      const sReignited = runReducer(seededRuleState, {
        type: 'DEV_TRIGGER_EVO',
        weaponId: def.weaponId,
      });
      const tReignited = sReignited.weaponEvolutions.find(e => e.evoId === def.id)!;
      expect(tReignited.triggersCount).toBe(2);
      expect(sReignited.ruleState[`evo:${def.id}#0`]?.evoFirings ?? 0).toBe(0);
      expect(sReignited.ruleState[`__wipeIntercepted:evo:${def.id}`]).toBeUndefined();
      expect(sReignited.ruleState[`__evoHeal:${def.id}`]).toBeUndefined();
      assertCoreRunInvariants(sReignited, undefined, { context: `oneshot-reignite:${def.id}` });
    }
  });

  it('maintains evolution state machine invariants across fuzzed multi-evolution combat runs', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbLabTier,
        arbLevelId,
        arbWeaponLoadout(1, 6).chain(loadout =>
          fc.record({
            loadout: fc.constant(loadout),
            evos: arbEvoMapForWeapons(loadout.map(w => w.id)),
          })
        ),
        arbPbtStepSequence(6, 12),
        (seed, fighter, labTier, levelId, build, steps) => {
          const initial = startPbtFight({
            seed,
            fighter,
            weapons: build.loadout,
            equippedEvolutions: build.evos,
            evolutionLabTier: labTier,
            levelId,
            foeHp: 25_000,
          });
          assertTurnZeroCleanSlate(initial, build.loadout.length);
          playFightSequence(initial, steps, {
            checkInvariants: true,
            onStep: rec => assertEvoStateMachineInvariants(rec.state, rec.prevState, `seed=${seed}`),
          });
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });

  it('keeps setAdvancesChargingEvo predictor honest against live evaluateWeaponEvolutionsOnSet execution', () => {
    const predictorConditionKinds = new Set([
      'color_set',
      'shape_set',
      'number_set',
      'exact_diff_traits',
      'rainbow_set',
      'trait_cycle',
      'board_geometry',
      'special_cards_matched',
      'parry_feat',
      'resource_action',
    ]);
    const predictableEvos = WEAPON_EVOLUTIONS.filter(
      e =>
        predictorConditionKinds.has(e.condition.kind) &&
        !(e.condition.kind === 'resource_action' && e.condition.action !== 'non_marked_set') &&
        !(e.condition.kind === 'parry_feat' && e.condition.mode !== 'parry_or_rainbow')
    );

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom(...(predictableEvos as [WeaponEvolutionDef, ...WeaponEvolutionDef[]])),
        arbLabTier,
        (seed, def, labTier) => {
          const s0 = startPbtFight({
            seed,
            weapons: weaponsForEvo(def, 2),
            equippedEvolutions: { [def.weaponId]: def.id },
            evolutionLabTier: labTier,
            levelId: SANDBOX_LEVEL_ID,
            sandbox: true,
            foeHp: 100_000,
          });
          const tracker = s0.weaponEvolutions.find(e => e.evoId === def.id);
          if (!tracker) return;

          const linked = linkedSlotSetOf(s0);
          const sets = findValidSets(s0);
          const predictedSet = sets.find(set => {
            const slots = set.map(c => s0.board.findIndex(b => b.id === c.id));
            return setAdvancesChargingEvo(s0, set, slots, linked, tracker);
          });
          if (!predictedSet) return;

          const res = playValidMatchDetailed(s0, 0, {
            cards: predictedSet,
            resolveWeapons: true,
          });
          const after = res.afterMatch.weaponEvolutions.find(e => e.evoId === def.id)!;
          const advanced =
            after.progress > tracker.progress ||
            after.phase !== tracker.phase ||
            (after.ascensionTier ?? 0) > (tracker.ascensionTier ?? 0) ||
            after.triggersCount > tracker.triggersCount;
          expect(advanced).toBe(true);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });
});

// ─── 2. Timed vs. Untimed Ascension Parity & extendEvolutions Pacing Law ────

describe('2. Timed vs. Untimed Ascension parity & extendEvolutions pacing law', () => {
  it('small untimed time gains (+1s/+2s) and sub-3s extendEvolutions must not grant full Ascension ticks to every active permanent evo', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbPermanentEvo,
        fc.constantFrom(1, 2),
        fc.constantFrom(250, 500, 1000, 1500, 2000),
        (seed, def, smallSeconds, subThresholdMs) => {
          const base = startPbtFight({
            seed,
            weapons: weaponsForEvo(def, 3),
            equippedEvolutions: { [def.weaponId]: def.id },
            levelId: SANDBOX_LEVEL_ID,
            timed: 'untimed',
            sandbox: true,
            foeHp: 100_000,
          });
          const ignited = runReducer(base, { type: 'DEV_TRIGGER_EVO', weaponId: def.weaponId });
          const beforeTracker = ignited.weaponEvolutions.find(e => e.evoId === def.id)!;
          expect(beforeTracker.phase).toBe('active');
          expect(beforeTracker.overchargeProgress ?? 0).toBe(0);

          // Part A: Untimed `addTime(d, +1s | +2s)` must not hand out a full Ascension tick to every active permanent evo
          const dTime = begin(ignited, makeEvoDraftHooks());
          addTime(dTime, smallSeconds);
          const afterTime = finish(dTime, ignited);
          const tAfterTime = afterTime.weaponEvolutions.find(e => e.evoId === def.id)!;
          expect(tAfterTime.overchargeProgress ?? 0).toBe(0);
          expect(tAfterTime.ascensionTier).toBe(beforeTracker.ascensionTier);

          // Part B: Sub-3s `extendEvolutions(d, ms)` (< 3000ms) must not round up via Math.max(1, ...) into a full Ascension tick
          const dExt = begin(ignited, makeEvoDraftHooks());
          extendEvolutions(dExt, subThresholdMs, 'all');
          const afterExt = finish(dExt, ignited);
          const tAfterExt = afterExt.weaponEvolutions.find(e => e.evoId === def.id)!;
          expect(tAfterExt.overchargeProgress ?? 0).toBe(0);
          expect(tAfterExt.ascensionTier).toBe(beforeTracker.ascensionTier);
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });

  it('metamorphic Timed vs. Untimed parity: untimed time-gaining builds must never ascend active permanent evos faster than timed play', () => {
    // Evolutions whose own condition (parries / heart loss / thorns) occurs 0 times during plain matches
    const nonMatchingConditionEvos: readonly { weaponId: string; evoId: string }[] = [
      { weaponId: 'glass-sword', evoId: 'glass-sword:knife-edge-parry' },
      { weaponId: 'devils-bargain', evoId: 'devils-bargain:blood-tithe' },
      { weaponId: 'thorn-bush', evoId: 'thorn-bush:rose-garden' },
    ];

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom(...nonMatchingConditionEvos),
        fc.constantFrom<'time-drop' | 'fox-nodes'>('time-drop', 'fox-nodes'),
        arbLabTier,
        (seed, bystander, timeSource, labTier) => {
          const sharedConfig = {
            seed,
            fighter: (timeSource === 'fox-nodes' ? 'Sly Fox' : 'Orange Tabby') as 'Sly Fox' | 'Orange Tabby',
            skillNodes:
              timeSource === 'fox-nodes' ? ['fox-0-2', 'fox-0-8', 'fox-0-9', 'fox-x-1'] : [],
            weapons:
              timeSource === 'time-drop'
                ? [
                    { id: 'time-drop', level: 5 },
                    { id: bystander.weaponId, level: 3 },
                  ]
                : [{ id: bystander.weaponId, level: 3 }],
            equippedEvolutions:
              timeSource === 'time-drop'
                ? { 'time-drop': 'time-drop:golden-hour', [bystander.weaponId]: bystander.evoId }
                : { [bystander.weaponId]: bystander.evoId },
            evolutionLabTier: labTier,
            levelId: SANDBOX_LEVEL_ID,
            sandbox: true,
            foeHp: 1_000_000,
          };

          let timedState = startPbtFight({ ...sharedConfig, timed: 'timed', timerSeconds: 180 });
          let untimedState = startPbtFight({ ...sharedConfig, timed: 'untimed' });

          // Tick 10s on timed so `timeLeft < timeCap` and time gains actually execute identically on both
          timedState = tickMs(timedState, 10_000, 2000);
          untimedState = tickMs(untimedState, 10_000, 2000);

          // Ignite the bystander permanent evolution on both
          timedState = runReducer(timedState, { type: 'DEV_TRIGGER_EVO', weaponId: bystander.weaponId });
          untimedState = runReducer(untimedState, { type: 'DEV_TRIGGER_EVO', weaponId: bystander.weaponId });

          // Play 8 identical plain manual matches (zero parries, zero heart loss, zero thorns)
          for (let turn = 0; turn < 8; turn++) {
            timedState = playValidMatch(timedState, turn);
            untimedState = playValidMatch(untimedState, turn);
          }

          const timedTracker = timedState.weaponEvolutions.find(e => e.evoId === bystander.evoId)!;
          const untimedTracker = untimedState.weaponEvolutions.find(e => e.evoId === bystander.evoId)!;

          // Untimed play must never ascend the bystander evo faster than equivalent timed play,
          // nor ascend an evolution whose own condition never occurred via pure addTime spam.
          expect(untimedTracker.ascensionTier ?? 0).toBeLessThanOrEqual(timedTracker.ascensionTier ?? 0);
          expect(untimedTracker.triggersCount).toBeLessThanOrEqual(timedTracker.triggersCount);
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('no single manual match (MATCH + REPLACE) may ascend or trigger the same evolution twice', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        // Timed sandbox fight (zero untimed addTime involvement!) with Lab 3 (`pinata:candy-barrage` overchargeTarget = 2)
        // + `chrono-shard:chronosphere` (`E.ascend('other', 1)` on Bolt match).
        let s = startPbtFight({
          seed,
          weapons: [
            { id: 'chrono-shard', level: 3 },
            { id: 'pinata', level: 3 },
          ],
          equippedEvolutions: {
            'chrono-shard': 'chrono-shard:chronosphere',
            pinata: 'pinata:candy-barrage',
          },
          evolutionLabTier: 3,
          levelId: SANDBOX_LEVEL_ID,
          timed: 'timed',
          timerSeconds: 180,
          sandbox: true,
          foeHp: 1_000_000,
        });

        // Ignite both permanent evolutions cleanly to Tier 1
        s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'chrono-shard' });
        s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'pinata' });

        // Find any legal Bolt Set (or fall back to transforming 3 cards in a legal Set to squiggle)
        // and place 2 cracked Piñatas (reachable board state after 1 Piñata hit) in that Set,
        // with `pinata:candy-barrage` at overchargeProgress = 1 (1 step away from Tier 2).
        const sets = findValidSets(s);
        expect(sets.length).toBeGreaterThan(0);
        const pickedSet = sets[0];
        const setIds = new Set(pickedSet.map(c => c.id));
        const pinataCardIds = new Set(pickedSet.slice(0, 2).map(c => c.id));

        const primed: RunState = {
          ...s,
          board: s.board.map(c => {
            if (!setIds.has(c.id)) return c;
            return {
              ...c,
              shape: 'squiggle',
              ...(pinataCardIds.has(c.id) ? { bounty: 14, health: undefined, wasSticky: true } : {}),
            };
          }),
          weaponEvolutions: s.weaponEvolutions.map(e =>
            e.evoId === 'pinata:candy-barrage' ? { ...e, overchargeProgress: 1 } : e
          ),
        };

        const beforeById = new Map(primed.weaponEvolutions.map(e => [e.evoId, e]));
        const matchCards = primed.board.filter(c => setIds.has(c.id));
        const res = playValidMatchDetailed(primed, 0, {
          cards: matchCards,
          resolveWeapons: true,
          replace: true,
        });
        expect(res.matched).toBe(true);

        // Across the COMPLETE single manual turn (MATCH + REPLACE), every evolution may trigger/ascend at most ONCE!
        for (const after of res.state.weaponEvolutions) {
          const before = beforeById.get(after.evoId)!;
          const tierDelta = (after.ascensionTier ?? 0) - (before.ascensionTier ?? 0);
          const triggerDelta = after.triggersCount - before.triggersCount;
          expect(tierDelta).toBeLessThanOrEqual(1);
          expect(triggerDelta).toBeLessThanOrEqual(1);
        }
      }),
      pbtParams({ numRuns: 20 })
    );
  });
});

// ─── 3. Ascension Escalation & Lab Tier Invariants ──────────────────────────

describe('3. Ascension escalation & Lab tier invariants', () => {
  it('enforces overchargeTarget escalation across Tiers 1..5, Lab 0..3 reduction (floor 2 at T0–T1, floor 1 at T2–T3), and trait_cycle/inSingleSet <= 3 for all permanent evolutions', () => {
    for (let idx = 0; idx < PERMANENT_EVOLUTIONS.length; idx++) {
      const def = PERMANENT_EVOLUTIONS[idx];
      const targetsByLab: number[][] = [];
      const isSoftLockCapped =
        def.condition.kind === 'trait_cycle' ||
        (def.condition.kind === 'special_cards_matched' && Boolean(def.condition.inSingleSet));

      for (const labTier of [0, 1, 2, 3] as const) {
        let s = startPbtFight({
          seed: 7001 + idx,
          weapons: weaponsForEvo(def, 2),
          equippedEvolutions: { [def.weaponId]: def.id },
          evolutionLabTier: labTier,
          levelId: SANDBOX_LEVEL_ID,
          sandbox: true,
          foeHp: 1_000_000,
        });

        const tierTargets: number[] = [];
        for (let tier = 1; tier <= 5; tier++) {
          s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: def.weaponId });
          const tracker = s.weaponEvolutions.find(e => e.evoId === def.id)!;
          expect(tracker.ascensionTier).toBe(tier);
          const ocTarget = tracker.overchargeTarget!;
          expect(ocTarget).toBeGreaterThanOrEqual(labTier >= 2 ? 1 : 2);
          if (isSoftLockCapped) {
            expect(ocTarget).toBeLessThanOrEqual(3);
          }
          tierTargets.push(ocTarget);
        }

        // Monotonic non-decreasing across Tiers 1..5
        for (let k = 1; k < tierTargets.length; k++) {
          expect(tierTargets[k]).toBeGreaterThanOrEqual(tierTargets[k - 1]);
        }

        // Strict escalation for evolutions with ascensionTargetStep > 0 (when not soft-lock capped at 3)
        const base = conditionTarget(def.condition);
        const effStep = def.ascensionTargetStep ?? Math.max(1, Math.ceil(base * 0.5));
        if (effStep > 0 && !isSoftLockCapped) {
          expect(tierTargets[4]).toBeGreaterThan(tierTargets[0]);
        }

        targetsByLab.push(tierTargets);
      }

      // Lab Tiers 0..3 monotonically reduce overchargeTarget (floor 2 at T1, floor 1 at T2/T3)
      for (let tierIdx = 0; tierIdx < 5; tierIdx++) {
        const t0 = targetsByLab[0][tierIdx];
        const t1 = targetsByLab[1][tierIdx];
        const t2 = targetsByLab[2][tierIdx];
        const t3 = targetsByLab[3][tierIdx];
        expect(t0).toBeGreaterThanOrEqual(t1);
        expect(t1).toBeGreaterThanOrEqual(t2);
        expect(t2).toBeGreaterThanOrEqual(t3);
        expect(t3).toBeGreaterThanOrEqual(1);
        if (!isSoftLockCapped) {
          expect(t1).toBe(Math.max(2, t0 - 1));
          expect(t2).toBe(Math.max(1, t0 - 2));
          expect(t3).toBe(Math.max(1, t0 - 3));
        }
      }
    }
  });

  it('keeps overchargeTarget >= 1 even when Encore Mask otherEvoDurationScale (0.75) stacks with Lab Tier 3', () => {
    fc.assert(
      fc.property(arbSeed, arbPermanentEvo, (seed, def) => {
        if (def.weaponId === 'encore-mask') return;
        let s = startPbtFight({
          seed,
          weapons: [
            { id: 'encore-mask', level: 3 },
            ...weaponsForEvo(def, 3),
          ],
          equippedEvolutions: {
            'encore-mask': 'encore-mask:curtain-of-gold',
            [def.weaponId]: def.id,
          },
          evolutionLabTier: 3,
          levelId: SANDBOX_LEVEL_ID,
          sandbox: true,
          foeHp: 1_000_000,
        });
        s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'encore-mask' });
        for (let tier = 1; tier <= 3; tier++) {
          s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: def.weaponId });
          const t = s.weaponEvolutions.find(e => e.evoId === def.id)!;
          expect(t.overchargeTarget!).toBeGreaterThanOrEqual(1);
          if (def.condition.kind === 'trait_cycle') {
            expect(t.overchargeTarget!).toBeLessThanOrEqual(3);
          }
        }
      }),
      pbtParams({ numRuns: 30 })
    );
  });

  it('sets_or_proc (time-drop:broken-hourglass) fallback Sets threshold must escalate with Ascension tiers', () => {
    fc.assert(
      fc.property(arbSeed, fc.constantFrom<0 | 1 | 2>(0, 1, 2), (seed, labTier) => {
        // Play plain Sets with `rewards: [], resolveWeapons: false` so `time-drop` weapon procs never fire
        // and every Ascension exercises the `sets_or_proc` alternate Sets path purely!
        let s = startPbtFight({
          seed,
          weapons: [{ id: 'time-drop', level: 1 }],
          equippedEvolutions: { 'time-drop': 'time-drop:broken-hourglass' },
          evolutionLabTier: labTier,
          levelId: SANDBOX_LEVEL_ID,
          timed: 'timed',
          timerSeconds: 180,
          sandbox: true,
          foeHp: 1_000_000,
        });

        s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'time-drop' }); // Tier 1
        const setsPerTier: { tier: number; overchargeTarget: number; setsNeeded: number }[] = [];

        for (let nextTier = 2; nextTier <= 4; nextTier++) {
          const startTracker = s.weaponEvolutions[0];
          const ocTarget = startTracker.overchargeTarget!;
          let matches = 0;
          while ((s.weaponEvolutions[0].ascensionTier ?? 0) < nextTier && matches < 25) {
            const set = findValidSets(s)[0];
            expect(set).toBeDefined();
            const afterMatch = runReducer(s, {
              type: 'MATCH',
              cards: set,
              rewards: [],
              resolveWeapons: false,
            });
            s =
              afterMatch.replacing.length > 0
                ? runReducer(afterMatch, { type: 'REPLACE', ids: [...afterMatch.replacing] })
                : afterMatch;
            matches += 1;
          }
          expect(s.weaponEvolutions[0].ascensionTier).toBe(nextTier);
          setsPerTier.push({ tier: nextTier - 1, overchargeTarget: ocTarget, setsNeeded: matches });
        }

        // With `ascensionTargetStep: 2`, Tier 3 (`overchargeTarget = 7 - labTier`) and Tier 2 (`5 - labTier`)
        // MUST escalate the fallback Sets path instead of staying fixed at `altSetsTarget = 5`.
        expect(setsPerTier[1].setsNeeded).toBeGreaterThan(setsPerTier[0].setsNeeded);
        expect(setsPerTier[2].setsNeeded).toBeGreaterThan(setsPerTier[1].setsNeeded);
        for (const row of setsPerTier) {
          expect(row.setsNeeded).toBeGreaterThanOrEqual(row.overchargeTarget);
        }
      }),
      pbtParams({ numRuns: 10 })
    );
  });
});

// ─── 4. Bounded Single-Source Scaling Law & Collateral Guardrails ───────────

describe('4. Bounded single-source scaling law & collateral guardrails', () => {
  /** Sane fight ceiling for `holoMultBonus` (for reference, Penguin's Aurora Refraction caps at +0.60). */
  const MAX_SANE_HOLO_MULT_BONUS = 1.0;

  it('bounds holoMultBonus across repeated Piñata breaks + Gilded Jackpot Ascensions', () => {
    fc.assert(
      fc.property(arbSeed, arbLabTier, fc.boolean(), (seed, labTier, timed) => {
        let s = startPbtFight({
          seed,
          weapons: [
            { id: 'pinata', level: 5 },
            { id: 'blast-powder', level: 5 },
          ],
          equippedEvolutions: {
            pinata: 'pinata:gilded-jackpot',
            'blast-powder': 'blast-powder:cluster-charge',
          },
          evolutionLabTier: labTier,
          levelId: SANDBOX_LEVEL_ID,
          timed: timed ? 'timed' : 'untimed',
          timerSeconds: timed ? 300 : undefined,
          sandbox: true,
          foeHp: 1_000_000,
        });

        s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'pinata' });
        s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });

        for (let turn = 0; turn < 15; turn++) {
          // Prefer matching Piñata/marked Sets so Gilded Jackpot cracks Piñatas repeatedly
          s = playValidMatch(s, turn, {
            predicate: set => set.some(c => (c.bounty ?? 0) > 0 || Boolean(c.marked)),
          });
          assertCoreRunInvariants(s);
        }

        const holoBonus = s.fightScaling?.holoMultBonus ?? 0;
        expect(Number.isFinite(holoBonus)).toBe(true);
        expect(holoBonus).toBeLessThanOrEqual(MAX_SANE_HOLO_MULT_BONUS);
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('bounds holoMultBonus across repeated Snowball Frostbite Glide Ascensions', () => {
    fc.assert(
      fc.property(arbSeed, arbLabTier, (seed, labTier) => {
        let s = startPbtFight({
          seed,
          weapons: [{ id: 'snowball', level: 5 }],
          equippedEvolutions: { snowball: 'snowball:frostbite-glide' },
          evolutionLabTier: labTier,
          levelId: SANDBOX_LEVEL_ID,
          timed: 'timed',
          timerSeconds: 300,
          sandbox: true,
          foeHp: 1_000_000,
        });

        // Ignite + 8 Ascensions (each adds +0.15 holoMultBonus uncapped -> +1.20!)
        for (let k = 0; k < 9; k++) {
          s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'snowball' });
          assertCoreRunInvariants(s);
        }

        const holoBonus = s.fightScaling?.holoMultBonus ?? 0;
        expect(Number.isFinite(holoBonus)).toBe(true);
        expect(holoBonus).toBeLessThanOrEqual(MAX_SANE_HOLO_MULT_BONUS);
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('bounds multiplicative & additive addFightScaling stats under high-synergy 15-match builds', () => {
    const synergyPacks: readonly {
      name: string;
      weapons: readonly WeaponSpec[];
      evos: Readonly<Record<string, string>>;
    }[] = [
      {
        name: 'links-power-grid',
        weapons: [
          { id: 'amplifier-coil', level: 5 },
          { id: 'connector', level: 5 },
          { id: 'web-weaver', level: 5 },
        ],
        evos: { 'amplifier-coil': 'amplifier-coil:power-grid' },
      },
      {
        name: 'burn-napalm-cinder',
        weapons: [
          { id: 'blast-powder', level: 5 },
          { id: 'flint-spark', level: 5 },
          { id: 'cascade-core', level: 5 },
        ],
        evos: {
          'blast-powder': 'blast-powder:napalm-payload',
          'flint-spark': 'flint-spark:cinder-trail',
          'cascade-core': 'cascade-core:wildfire-echo',
        },
      },
      {
        name: 'laser-orbital-lance',
        weapons: [
          { id: 'prismatic-ray', level: 5 },
          { id: 'amplifier-coil', level: 5 },
          { id: 'flint-spark', level: 5 },
        ],
        evos: {
          'prismatic-ray': 'prismatic-ray:orbital-lance',
          'amplifier-coil': 'amplifier-coil:overvolt-arc',
        },
      },
      {
        name: 'mark-magnet-detector',
        weapons: [
          { id: 'magnet', level: 5 },
          { id: 'bounty-poster', level: 5 },
          { id: 'pinata', level: 5 },
        ],
        evos: {
          magnet: 'magnet:gold-detector',
          pinata: 'pinata:gilded-jackpot',
        },
      },
    ];

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom(...synergyPacks),
        arbLabTier,
        (seed, pack, labTier) => {
          let s = startPbtFight({
            seed,
            weapons: pack.weapons,
            equippedEvolutions: pack.evos,
            evolutionLabTier: labTier,
            levelId: SANDBOX_LEVEL_ID,
            timed: 'timed',
            timerSeconds: 300,
            sandbox: true,
            foeHp: 1_000_000,
          });
          for (const wId of Object.keys(pack.evos)) {
            s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: wId });
          }
          for (let turn = 0; turn < 15; turn++) {
            s = playValidMatch(s, turn);
            assertCoreRunInvariants(s);
          }

          const fs = s.fightScaling ?? {};
          // Every multiplicative / additive scaling bucket must remain bounded in a 15-match fight
          expect(fs.holoMultBonus ?? 0).toBeLessThanOrEqual(MAX_SANE_HOLO_MULT_BONUS);
          expect(fs.cardPowerMult ?? 1).toBeLessThanOrEqual(4.0);
          expect(fs.slotPowerMult ?? 1).toBeLessThanOrEqual(4.0);
          expect(fs.linkDamageMult ?? 1).toBeLessThanOrEqual(10.0);
          expect(fs.burnMult ?? 1).toBeLessThanOrEqual(10.0);
          expect(fs.blastMult ?? 1).toBeLessThanOrEqual(10.0);
          expect(fs.echoDamageMult ?? 1).toBeLessThanOrEqual(10.0);
          expect(fs.markMult ?? 1).toBeLessThanOrEqual(10.0);
          expect(fs.scalingGainMult ?? 1).toBeLessThanOrEqual(BASE_RULES.maxScalingGainMult);
        }
      ),
      pbtParams({ numRuns: 12 })
    );
  });

  it('fuzzes randomized 6-weapon + 6-evolution builds for finite fightScaling, fightMults caps, and per-action collateral/Echo guardrails', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbLabTier,
        fc.boolean(),
        arbWeaponLoadout(6, 6).chain(loadout =>
          fc.record({
            loadout: fc.constant(loadout),
            evos: arbEvoMapForWeapons(loadout.map(w => w.id)),
          })
        ),
        (seed, fighter, labTier, timed, build) => {
          let s = startPbtFight({
            seed,
            fighter,
            weapons: build.loadout,
            equippedEvolutions: build.evos,
            evolutionLabTier: labTier,
            levelId: SANDBOX_LEVEL_ID,
            timed: timed ? 'timed' : 'untimed',
            timerSeconds: timed ? 300 : undefined,
            sandbox: true,
            foeHp: 1_000_000,
            trackRuleFirings: true,
          });

          // Pre-ignite half of the equipped evolutions so collateral & Echo rules are immediately live
          const wIds = build.loadout.map(w => w.id);
          for (let i = 0; i < 3; i++) {
            s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: wIds[i] });
          }

          for (let turn = 0; turn < 10; turn++) {
            const beforeFirings = { ...(s.ruleFirings ?? {}) };
            const res = playValidMatchDetailed(s, turn, { resolveWeapons: true, replace: true });
            if (!res.matched) break;
            const afterMatch = res.afterMatch;
            s = res.state;

            assertCoreRunInvariants(afterMatch, undefined, { allowNoSet: true, context: `6evo-match:${seed}:${turn}` });
            assertCoreRunInvariants(s, undefined, { context: `6evo-replace:${seed}:${turn}` });

            // Check fightMults, nextSetMultiplier, scalingGainMult, and combined multiplier caps
            const fs = s.fightScaling ?? {};
            expect(fs.scalingGainMult ?? 1).toBeLessThanOrEqual(BASE_RULES.maxScalingGainMult);
            expect(s.nextSetMultiplier).toBeLessThanOrEqual(BASE_RULES.maxNextSetMultiplier);
            if (s.lastSetIgnition) {
              expect(s.lastSetIgnition.math.multiplier).toBeLessThanOrEqual(BASE_RULES.maxTotalMultiplier);
            }
            for (const bucket of Object.values(fs.fightMults ?? {})) {
              expect(Number.isFinite(bucket.value)).toBe(true);
              expect(bucket.value).toBeGreaterThan(0);
              expect(bucket.value).toBeLessThanOrEqual(BASE_RULES.maxFightMultBucket);
            }

            // Per-action collateral firing ceiling (`MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION`)
            // and per-action evo Echo ceiling (`MAX_EVO_ECHOES_PER_ACTION`) on the `MATCH` action
            const matchFirings = afterMatch.ruleFirings ?? {};
            let evoEchoesThisMatch = 0;
            for (const [key, count] of Object.entries(matchFirings)) {
              const delta = count - (beforeFirings[key] ?? 0);
              if (delta <= 0 || !key.startsWith('evo:')) continue;
              const match = /^evo:([^#]+)#(\d+)$/.exec(key);
              if (!match) continue;
              const evoDef = getWeaponEvolution(match[1]);
              const rule = evoDef?.source.rules?.[Number(match[2])];
              if (!rule) continue;

              if (HIGH_FREQ_TRIGGER_KINDS.has(rule.trigger.on)) {
                expect(delta).toBeLessThanOrEqual(MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION);
              }
              if (rule.effects.some(ef => ef.do === 'autoSet')) {
                evoEchoesThisMatch += delta;
              }
            }
            expect(evoEchoesThisMatch).toBeLessThanOrEqual(MAX_EVO_ECHOES_PER_ACTION);
          }
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });

  it('enforces MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION across the entire MATCH action even when Echoes re-drain', () => {
    fc.assert(
      fc.property(arbSeed, seed => {
        let s = startPbtFight({
          seed,
          weapons: [
            { id: 'flint-spark', level: 5 },
            { id: 'blast-powder', level: 5 },
            { id: 'cascade-core', level: 5 },
            { id: 'echo-stone', level: 5 },
            { id: 'chain-reaction', level: 5 },
          ],
          equippedEvolutions: {
            'flint-spark': 'flint-spark:cinder-trail',
            'blast-powder': 'blast-powder:supernova-core',
            'cascade-core': 'cascade-core:wildfire-echo',
          },
          evolutionLabTier: 3,
          levelId: SANDBOX_LEVEL_ID,
          timed: 'timed',
          timerSeconds: 300,
          sandbox: true,
          foeHp: 1_000_000,
          trackRuleFirings: true,
        });
        for (const wId of ['flint-spark', 'blast-powder', 'cascade-core']) {
          s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: wId });
        }

        for (let turn = 0; turn < 10; turn++) {
          const beforeFirings = { ...(s.ruleFirings ?? {}) };
          const res = playValidMatchDetailed(s, turn, { resolveWeapons: true, replace: true });
          if (!res.matched) break;
          for (const [key, count] of Object.entries(res.afterMatch.ruleFirings ?? {})) {
            const delta = count - (beforeFirings[key] ?? 0);
            if (delta <= 0 || !key.startsWith('evo:')) continue;
            const match = /^evo:([^#]+)#(\d+)$/.exec(key);
            if (!match) continue;
            const evoDef = getWeaponEvolution(match[1]);
            const rule = evoDef?.source.rules?.[Number(match[2])];
            if (rule && HIGH_FREQ_TRIGGER_KINDS.has(rule.trigger.on)) {
              expect(delta).toBeLessThanOrEqual(MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION);
            }
          }
          s = res.state;
        }
      }),
      pbtParams({ numRuns: 20 })
    );
  });
});

// ─── 5. Condition & Rule Isolation Laws ─────────────────────────────────────

describe('5. Condition & rule isolation laws', () => {
  it('applyEffect rules (openingEffects / onAscend) must not collide globally on oncePerFight, maxPerFight, or maxPerEvo guards', () => {
    const scalingStats: readonly FightScalingKey[] = [
      'echoChance',
      'burnDamage',
      'laserDamage',
      'blastDamage',
      'wildChance',
    ];

    fc.assert(
      fc.property(
        arbSeed,
        fc.tuple(arbEvoDef, arbEvoDef).filter(([a, b]) => a.id !== b.id && a.weaponId !== b.weaponId),
        fc.constantFrom(...scalingStats),
        (seed, [evoA, evoB], stat) => {
          const base = startPbtFight({
            seed,
            weapons: [
              { id: evoA.weaponId, level: 2 },
              { id: evoB.weaponId, level: 2 },
            ],
            equippedEvolutions: { [evoA.weaponId]: evoA.id, [evoB.weaponId]: evoB.id },
            levelId: SANDBOX_LEVEL_ID,
            hearts: 5,
            sandbox: true,
          });
          // Damage hearts slightly so heal effects can succeed
          const wounded: RunState = { ...base, hearts: 2, maxHearts: 5 };
          const d = begin(wounded, makeEvoDraftHooks());

          // 1. `oncePerFight` on `addFightScaling` via `applyEffect` must be isolated per evolution, not global `'scaling:<stat>'`
          d._chain = [`evo:${evoA.id}`];
          const firstA = applyEffect(
            d,
            { do: 'addFightScaling', stat, amount: 5, oncePerFight: true },
            evoA.name,
            evoA.weaponId
          );
          const secondA = applyEffect(
            d,
            { do: 'addFightScaling', stat, amount: 5, oncePerFight: true },
            evoA.name,
            evoA.weaponId
          );
          d._chain = [`evo:${evoB.id}`];
          const firstB = applyEffect(
            d,
            { do: 'addFightScaling', stat, amount: 5, oncePerFight: true },
            evoB.name,
            evoB.weaponId
          );
          expect(firstA).toBe(true);
          expect(secondA).toBe(false);
          expect(firstB).toBe(true);

          // 2. `emptyHeart` `maxPerFight` via `applyEffect` must be isolated per evolution, not global `'emptyHeart:maxHearts'`
          d._chain = [`evo:${evoA.id}`];
          const ehA = applyEffect(d, { do: 'emptyHeart', amount: 1, maxPerFight: 1 }, evoA.name, evoA.weaponId);
          d._chain = [`evo:${evoB.id}`];
          const ehB = applyEffect(d, { do: 'emptyHeart', amount: 1, maxPerFight: 1 }, evoB.name, evoB.weaponId);
          expect(ehA).toBe(true);
          expect(ehB).toBe(true);

          // 3. `heal` `maxPerEvo` via `applyEffect` must be isolated per evolution, not global `'__evoHeal:heal'`
          d._chain = [`evo:${evoA.id}`];
          const healA = applyEffect(d, { do: 'heal', amount: 1, maxPerEvo: 1 }, evoA.name, evoA.weaponId);
          d._chain = [`evo:${evoB.id}`];
          const healB = applyEffect(d, { do: 'heal', amount: 1, maxPerEvo: 1 }, evoB.name, evoB.weaponId);
          expect(healA).toBe(true);
          expect(healB).toBe(true);
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });

  it('emptyHeart never grants more maxHearts than maxPerFight even when amount > maxPerFight or maxPerFight % amount !== 0', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 5 }),
        (seed, amount, maxPerFight) => {
          const base = startPbtFight({
            seed,
            weapons: ['life-vessel'],
            levelId: SANDBOX_LEVEL_ID,
            hearts: 3,
            sandbox: true,
          });
          const initialMax = base.maxHearts!;
          const d = begin(base, makeEvoDraftHooks());
          d._chain = ['evo:mending-charm:immortal-bloom'];

          for (let i = 0; i < 6; i++) {
            applyEffect(
              d,
              { do: 'emptyHeart', amount, maxPerFight },
              'Immortal Bloom',
              'mending-charm'
            );
          }

          const gained = d.maxHearts! - initialMax;
          expect(gained).toBeLessThanOrEqual(maxPerFight);
          expect(gained).toBeGreaterThanOrEqual(0);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('special_cards_matched honors evoChargeSpeedBonus even when perSet is falsy', () => {
    const nonPerSetSpecialEvos = WEAPON_EVOLUTIONS.filter(
      e =>
        e.condition.kind === 'special_cards_matched' &&
        !e.condition.perSet &&
        !e.condition.inSingleSet &&
        !e.condition.exclude
    );
    expect(nonPerSetSpecialEvos.length).toBeGreaterThan(0);

    const tagCardFor = (
      card: Card,
      tag: 'holo' | 'wild' | 'boosted' | 'chained' | 'marked'
    ): Card => {
      switch (tag) {
        case 'holo': return { ...card, holo: true };
        case 'wild': return { ...card, isWild: true };
        case 'boosted': return { ...card, bonusPoints: 5 };
        case 'chained': return { ...card, shackle: 'pair-1' };
        case 'marked': return { ...card, marked: true };
      }
    };

    const runWithChargeBonus = (
      state: RunState,
      def: WeaponEvolutionDef,
      chargeBonus: number
    ): number => {
      const cond = def.condition as Extract<WeaponEvolutionDef['condition'], { kind: 'special_cards_matched' }>;
      const d: Draft = begin(state, makeEvoDraftHooks());
      // Prime cached modifiers with the requested `evoChargeSpeedBonus`
      d._mods = { ...mods(d), evoChargeSpeedBonus: chargeBonus };

      const stripSpecialTags = (c: Card): Card => ({
        ...c,
        marked: false,
        magnet: false,
        bounty: undefined,
        chest: undefined,
        hot: false,
        doubler: false,
        shackle: undefined,
        isWild: false,
        holo: false,
        bonusPoints: 0,
      });
      const rawSet = findValidSets(state)[0];
      const taggedSet: Card[] = [
        tagCardFor(stripSpecialTags(rawSet[0]), cond.cardTag),
        stripSpecialTags(rawSet[1]),
        stripSpecialTags(rawSet[2]),
      ];
      const slots = rawSet.map(c => state.board.findIndex(b => b.id === c.id));
      const diffs = differingAttributes(taggedSet, state.attributes);
      const tel: SetEvalTelemetry = {
        matched: taggedSet,
        slots,
        prevSetSlots: [],
        diffCount: countDifferentAttributes(taggedSet, state.attributes),
        differingAttrs: diffs,
        sameColor: false,
        color: null,
        sameShape: false,
        shape: null,
        numberMode: 'none',
        numberValue: null,
        rainbow: isRainbow(taggedSet, state.attributes),
        sinceLastMs: 1000,
        sinceLastRealMs: 1000,
        combo: 1,
        cleanStreak: 1,
        hinted: false,
        parryKind: null,
        tricksPaid: new Set(),
        boardLength: state.board.length,
        linkedSlotSet: new Set(),
        slotBonuses: state.board.map(() => 0),
        hearts: state.hearts,
        maxHearts: state.maxHearts,
        shields: state.shields,
        bounty: null,
      };

      const before = d.weaponEvolutions.find(e => e.evoId === def.id)!;
      evaluateWeaponEvolutionsOnSet(d, tel);
      const after = d.weaponEvolutions.find(e => e.evoId === def.id)!;
      return after.phase === 'active' ? before.target : after.progress - before.progress;
    };

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom(...(nonPerSetSpecialEvos as [WeaponEvolutionDef, ...WeaponEvolutionDef[]])),
        fc.constantFrom(1, 2),
        (seed, def, chargeBonus) => {
          const base = startPbtFight({
            seed,
            weapons: weaponsForEvo(def, 2),
            equippedEvolutions: { [def.weaponId]: def.id },
            levelId: SANDBOX_LEVEL_ID,
            sandbox: true,
          });
          const baseDelta = runWithChargeBonus(base, def, 0);
          const boostedDelta = runWithChargeBonus(base, def, chargeBonus);

          expect(baseDelta).toBe(1);
          expect(boostedDelta).toBeGreaterThan(baseDelta);
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('DEV_TRIGGER_EVO and DEV_ADVANCE_EVO never ignite or ascend after final foe HP has hit 0', () => {
    const singleWaveNonSandboxLevels = ['1-5', '1-6', '2-1', '2-3'] as const;

    fc.assert(
      fc.property(
        arbSeed,
        arbEvoDef,
        fc.constantFrom(...singleWaveNonSandboxLevels),
        (seed, def, levelId) => {
          // Case A: Final foe HP dropped to 0 via DEV_SET_FOE_HP -> neither DEV_TRIGGER_EVO nor DEV_ADVANCE_EVO may ignite
          const s0 = startPbtFight({
            seed,
            weapons: weaponsForEvo(def, 3),
            equippedEvolutions: { [def.weaponId]: def.id },
            levelId,
            sandbox: false,
            foeHp: 500,
          });
          const atZeroHp = runReducer(s0, { type: 'DEV_SET_FOE_HP', hp: 0 });
          expect(atZeroHp.foeHp).toBe(0);

          const afterDevTrigger = runReducer(atZeroHp, {
            type: 'DEV_TRIGGER_EVO',
            weaponId: def.weaponId,
          });
          const afterDevAdvance = runReducer(atZeroHp, {
            type: 'DEV_ADVANCE_EVO',
            weaponId: def.weaponId,
            amount: 99,
          });

          expect(afterDevTrigger.evolutionsTriggered).toBe(0);
          expect(afterDevTrigger.weaponEvolutions.find(e => e.evoId === def.id)?.phase).toBe('charging');
          expect(afterDevAdvance.evolutionsTriggered).toBe(0);
          expect(afterDevAdvance.weaponEvolutions.find(e => e.evoId === def.id)?.phase).toBe('charging');

          // Case B: Once status === 'won', DEV_TRIGGER_EVO is a strict no-op
          const won = playValidMatch(
            startPbtFight({
              seed,
              weapons: weaponsForEvo(def, 3),
              equippedEvolutions: { [def.weaponId]: def.id },
              levelId,
              sandbox: false,
              foeHp: 1,
            }),
            0
          );
          expect(won.status).toBe('won');
          expect(won.foeHp).toBe(0);
          expect(runReducer(won, { type: 'DEV_TRIGGER_EVO', weaponId: def.weaponId })).toBe(won);
          expect(runReducer(won, { type: 'DEV_ADVANCE_EVO', weaponId: def.weaponId, amount: 99 })).toBe(won);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('killing blow on final foe must not ignite a dead-on-arrival evolution mid-Set before damage resolves', () => {
    const singleWaveNonSandboxLevels = ['1-5', '1-6', '2-1', '2-3'] as const;

    fc.assert(
      fc.property(
        arbSeed,
        arbEvoDef,
        fc.constantFrom(...singleWaveNonSandboxLevels),
        (seed, def, levelId) => {
          const lowHp = startPbtFight({
            seed,
            weapons: weaponsForEvo(def, 3),
            equippedEvolutions: { [def.weaponId]: def.id },
            levelId,
            sandbox: false,
            foeHp: 1,
          });
          const target = lowHp.weaponEvolutions.find(e => e.evoId === def.id)!.target;
          const primed = runReducer(lowHp, {
            type: 'DEV_ADVANCE_EVO',
            weaponId: def.weaponId,
            amount: target - 1,
          });
          const won = playValidMatch(primed, 0);
          expect(won.status).toBe('won');
          expect(won.foeHp).toBe(0);
          expect(won.evolutionsTriggered).toBe(0);
          expect(won.weaponEvolutions.find(e => e.evoId === def.id)?.phase).toBe('charging');
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });
});
