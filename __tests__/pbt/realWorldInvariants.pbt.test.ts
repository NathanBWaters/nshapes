/**
 * PBT 3.0 — Real-World PostHog & Historical Bug Invariant Suite.
 *
 * Encodes invariants directly distilled from live PostHog gameplay telemetry audits
 * and Nathan's historical bug reports so every class of real-world bug is permanently
 * fenced off by randomized fast-check properties:
 *
 *  1. Action-Agnostic `biggestHit` & `maxSingleHit` Accounting (PostHog Bug #1):
 *     Every combat action (`MATCH`, `USE_HINT`, `TICK`, `REPLACE`, `SACRIFICE`,
 *     `GRACE_SAVE`, `INVALID`, `BURN`, `NEXT_WAVE`) keeps `biggestHit === maxSingleHit`,
 *     `biggestHit >= max(log.damage)`, `totalDamage <= biggestHit * positiveLogCount`,
 *     and `biggestHit <= totalDamage`.
 *  2. UI-Gate vs. Reducer-Gate Hint Contract (PostHog Bug #2):
 *     Wiping a hinted card (`manualHintCardIds` non-empty -> empty without manual `MATCH`)
 *     ALWAYS resets `hintUsedThisSet = false`, and whenever the UI Hint-enabled predicate
 *     holds, dispatching `USE_HINT` is NEVER a silent no-op.
 *  3. Starfall Summit Full Telemetry -> Replay Round-Trip & `computeJourneyStage`
 *     Invariants (PostHog Bugs #3 & #4):
 *     Arbitrary Acts 1–5 + Endless Spire fights with full `summitScaling`, `scalingPassive`,
 *     `weaponStarforge`, and overrides round-trip through `fightEventProps` ->
 *     `replayAndAttributeFight` / `replaySpireFight` with 100% exact parity; active Spire
 *     players never get stuck in `'onboarding'` and `computeJourneyStage` is monotonic.
 *  4. Adversarial Idle-Expiry & `Encore Mask` Provenance Properties (PostHog Bugs #5a–5c):
 *     Every `oneShot` evolution expiring idle with zero matches never double-dips its
 *     opening effects, never fires an `Encore!` blast, and never double-increments
 *     `encore-mask` growth; every real `Encore!` hit carries `sourceRef === 'weapon:encore-mask'`
 *     and no `weapon:*` growth bucket is poisoned with an unrelated `causedByEvoId`.
 *  5. Pure-Node Runtime Boundary Check (PostHog Bug #6):
 *     `src/adventure/engine/replay.ts` and `src/analytics/posthogBreakdown.ts` have ZERO
 *     transitive value imports of `react-native`, `react-native-mmkv`, or `expo-*` and
 *     evaluate cleanly in pure Node (`tsx`) with zero RN mocks.
 */
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as fc from 'fast-check';
import * as ts from 'typescript';
import type { AttributeName, Card, CharacterName, Color, Shape } from '@/types';
import type {
  AdventureSave,
  BiomeId,
  ChallengeDef,
  LevelDef,
  LevelHazards,
  ParrySpec,
  ParryState,
  RunAction,
  RunState,
  ScalingPassiveId,
  SummitRunScaling,
} from '@/adventure/types';
import { getArmoryWeapon, resolveLegacyWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, getWeaponEvolution } from '@/adventure/data/evolutions';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { ACTIVE_TREE_CAP, exclusiveConflictFor, skillTreeOf } from '@/adventure/data/skillTrees';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { growthStacks } from '@/adventure/data/weaponGrowth';
import {
  computeLiveGuidance,
  evaluateTripleTraits,
  parryOnboardingCallout,
  predictThirdCard,
} from '@/adventure/coach';
import { evaluateChallenge, explainStarBreakdown } from '@/adventure/engine/challenges';
import { isPermanentEvolution } from '@/adventure/engine/evolutions';
import { setWouldGrow } from '@/adventure/engine/growth';
import { isInPerfectWindow } from '@/adventure/engine/parry';
import {
  FightRecorder,
  synthesizeHighlightSnapshot,
  type FightRecording,
  type FightTape,
} from '@/adventure/engine/replay';
import { HINT_COOLDOWN_MS, createRun, runReducer } from '@/adventure/engine/run';
import { battleRecord, fightReplayOf } from '@/adventure/history';
import { isBareTutorialRun } from '@/adventure/loadout';
import { reorderCharmSlots } from '@/adventure/loadoutPresets';
import {
  applyLevelResult,
  availableStars,
  buyNode,
  canBuyNode,
  createNewSave,
  fighterStarsSpent,
  hasUnspentStars,
  refundFighter,
  refundNode,
  totalStarsEarned,
} from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import {
  SAVE_BACKUP_PREFIX,
  computeBackupChecksum,
  decodeFullSaveBackup,
  encodeFullSaveBackup,
} from '@/adventure/saveShare';
import { resolveVictoryCallout } from '@/adventure/victoryCallout';
import { normalizePostHogLikeEvent } from '@/analytics/dashboardEngine';
import { fightEventProps, type SpireFightMeta } from '@/analytics/fightEvent';
import {
  computeJourneyStage,
  type JourneyStage,
  type PlayerAnalyticsProfile,
} from '@/analytics/posthog';
import * as posthogBreakdown from '@/analytics/posthogBreakdown';
import { filterFightEvents } from '@/analytics/posthogRules';
import { COOP_FIGHTER_NAMES } from '@/coop/protocol';
import {
  castSpell,
  createRun as createPrismRun,
  discardSelected,
  playSelectedSet,
  scoreSet,
  selectBlind,
  type PrismRun,
} from '@/prism';
import { applyCopiedBuild } from '@/social/copyBuild';
import type { SocialBuildSnapshot } from '@/social/protocol';
import { FINAL_SUMMIT_ACT, generateSpireEncounter } from '@/spire/data/encounters';
import { SPIRE_EVENTS } from '@/spire/data/events';
import {
  SPIRE_FIGHT_FEATURES,
  buildSpireWeaponBuilds,
  computeSpireSummitScaling,
  spireEncounterToLevel,
  spireEquippedEvolutions,
  spireRunOverrides,
  spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import { generateSpireChallenges, weaponCanTriggerExplosions } from '@/spire/engine/challenges';
import {
  chooseEventOption,
  claimRewardWeapon,
  createSpireRun,
  reconcileShopOffersWithRun,
  resolveEventPendingForge,
  rollSkillNodeOptions,
  shopBuyUpgrade,
  shopForgeWeapon,
  shopSellWeapon,
  shopToggleLock,
} from '@/spire/engine/runState';
import { createInitialSpireMeta } from '@/spire/save';
import type { SpireRun, SpireShopState } from '@/spire/types';
import { encodeBase64Url } from '@/utils/codec';
import { normalizeFighterName } from '@/utils/fighterMigration';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import { isValidCombination } from '@/utils/gameUtils';
import {
  ALL_ARMORY_WEAPON_IDS,
  ALL_EVOLUTION_IDS,
  SANDBOX_LEVEL_ID,
  SKILL_TREES,
  arbEvoMapForWeapons,
  arbFighterName,
  arbScalingPassiveForFighter,
  arbSeed,
  arbSkillNodesForFighter,
  arbWeaponLoadout,
  assertCoreRunInvariants,
  createRng,
  findInvalidTriple,
  findValidSets,
  pbtParams,
  playValidMatchDetailed,
  startPbtFight,
  type WeaponLoadoutItem,
} from './harness';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const ONE_SHOT_EVOLUTIONS = WEAPON_EVOLUTIONS.filter(e => Boolean(e.oneShot));
const PERMANENT_EVOLUTIONS = WEAPON_EVOLUTIONS.filter(e => isPermanentEvolution(e));

// ─── Shared Helpers ─────────────────────────────────────────────────────────

/** Assert all 4 action-agnostic biggestHit / maxSingleHit accounting laws after any step. */
const assertBiggestHitAccounting = (state: RunState, ctx: string): void => {
  expect({ ctx, biggestHit: state.biggestHit, maxSingleHit: state.fightMetrics.maxSingleHit }).toEqual({
    ctx,
    biggestHit: state.biggestHit,
    maxSingleHit: state.biggestHit,
  });

  const maxLogDmg = state.log.reduce((m, e) => Math.max(m, e.damage), 0);
  if (state.biggestHit < maxLogDmg) {
    throw new Error(
      `[PBT biggestHit${ctx}] biggestHit (${state.biggestHit}) < max(log.damage) (${maxLogDmg}); ` +
        `totalDamage=${state.totalDamage}, logKinds=[${state.log.slice(-5).map(e => `${e.kind}:${e.damage}`).join(', ')}]`
    );
  }

  if (state.biggestHit > state.totalDamage) {
    throw new Error(
      `[PBT biggestHit${ctx}] biggestHit (${state.biggestHit}) > totalDamage (${state.totalDamage})`
    );
  }

  if (state.totalDamage > 0) {
    const positiveLogCount = state.log.filter(e => e.damage > 0).length;
    if (positiveLogCount <= 0) {
      throw new Error(
        `[PBT biggestHit${ctx}] totalDamage=${state.totalDamage} > 0 but 0 log entries recorded positive damage`
      );
    }
    const upperBound = state.biggestHit * positiveLogCount;
    if (state.totalDamage > upperBound) {
      throw new Error(
        `[PBT biggestHit${ctx}] totalDamage (${state.totalDamage}) > biggestHit (${state.biggestHit}) * positiveLogCount (${positiveLogCount}) = ${upperBound}`
      );
    }
  }
};

/** Exact UI Hint-enabled predicate (matching AdventureRun.tsx + run.ts reducer contract). */
const isUiHintEnabled = (s: RunState): boolean =>
  s.status === 'playing' &&
  !s.caged &&
  s.manualHintCardIds.length === 0 &&
  s.stats.hints > 0 &&
  (s.hintCooldownMs ?? 0) <= 0 &&
  !s.hintUsedThisSet;

/** Dispatch a single reducer action while checking core + biggestHit invariants. */
const stepAndCheck = (
  state: RunState,
  action: RunAction,
  ctx: string,
  extra?: (prev: RunState, next: RunState, act: RunAction) => void
): RunState => {
  const next = runReducer(state, action);
  assertCoreRunInvariants(next, state, {
    allowNoSet: next.replacing.length > 0,
    allowDamageReset: action.type === 'DEV_RESET_DUMMY',
    context: `${ctx}/${action.type}`,
  });
  assertBiggestHitAccounting(next, ` ${ctx}/${action.type}`);
  extra?.(state, next, action);
  return next;
};

type MixedActionOp =
  | { kind: 'match'; setIdx: number; splitReplace: boolean }
  | { kind: 'hint' }
  | { kind: 'tick'; ms: number }
  | { kind: 'sacrifice'; preferHinted: boolean; idx: number }
  | { kind: 'grace'; preferHinted: boolean; idx: number }
  | { kind: 'invalid'; nearMiss: boolean; idx: number }
  | { kind: 'burn'; idx: number }
  | { kind: 'triggerEvo'; weaponIdx: number }
  | { kind: 'replace' };

const arbMixedActionOp: fc.Arbitrary<MixedActionOp> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant<'match'>('match'),
      setIdx: fc.integer({ min: 0, max: 15 }),
      splitReplace: fc.boolean(),
    }),
  },
  { weight: 3, arbitrary: fc.constant<MixedActionOp>({ kind: 'hint' }) },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant<'tick'>('tick'),
      ms: fc.constantFrom(250, 500, 1000, 2500, 4500, HINT_COOLDOWN_MS),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant<'sacrifice'>('sacrifice'),
      preferHinted: fc.boolean(),
      idx: fc.integer({ min: 0, max: 11 }),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant<'grace'>('grace'),
      preferHinted: fc.boolean(),
      idx: fc.integer({ min: 0, max: 11 }),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant<'invalid'>('invalid'),
      nearMiss: fc.boolean(),
      idx: fc.integer({ min: 0, max: 11 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant<'burn'>('burn'),
      idx: fc.integer({ min: 0, max: 11 }),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant<'triggerEvo'>('triggerEvo'),
      weaponIdx: fc.integer({ min: 0, max: 5 }),
    }),
  },
  { weight: 1, arbitrary: fc.constant<MixedActionOp>({ kind: 'replace' }) }
);

const pickGraceOrInvalidCards = (
  state: RunState,
  opts: { preferHinted: boolean; nearMiss: boolean; idx: number }
): Card[] | null => {
  const replacingSet = new Set(state.replacing);
  const avail = state.board.filter(c => !replacingSet.has(c.id));
  if (avail.length < 3) return null;
  if (opts.preferHinted && state.manualHintCardIds.length > 0) {
    const hintedSet = new Set(state.manualHintCardIds);
    const hintedCard = avail.find(c => hintedSet.has(c.id));
    if (hintedCard) {
      const others = avail.filter(c => c.id !== hintedCard.id);
      if (others.length >= 2) {
        return [hintedCard, others[0], others[1]];
      }
    }
  }
  return findInvalidTriple(state, { nearMiss: opts.nearMiss, index: opts.idx }) ?? findValidSets(state)[0] ?? null;
};

const applyMixedOp = (
  state: RunState,
  op: MixedActionOp,
  ctx: string,
  extra?: (prev: RunState, next: RunState, act: RunAction) => void
): RunState => {
  let cur = state;
  if (cur.status === 'won' || cur.status === 'lost') return cur;
  if (cur.status === 'intermission') {
    cur = stepAndCheck(cur, { type: 'NEXT_WAVE' }, ctx, extra);
    if (cur.status !== 'playing') return cur;
  }

  switch (op.kind) {
    case 'replace': {
      if (cur.replacing.length > 0) {
        return stepAndCheck(cur, { type: 'REPLACE', ids: [...cur.replacing] }, ctx, extra);
      }
      return cur;
    }

    case 'match': {
      if (cur.replacing.length > 0) {
        cur = stepAndCheck(cur, { type: 'REPLACE', ids: [...cur.replacing] }, ctx, extra);
        if (cur.status !== 'playing') return cur;
      }
      const sets = findValidSets(cur);
      if (sets.length === 0) return cur;
      const picked = sets[op.setIdx % sets.length];
      cur = stepAndCheck(cur, { type: 'MATCH', cards: picked, resolveWeapons: true }, ctx, extra);
      if (!op.splitReplace && cur.status === 'playing' && cur.replacing.length > 0) {
        cur = stepAndCheck(cur, { type: 'REPLACE', ids: [...cur.replacing] }, ctx, extra);
      }
      return cur;
    }

    case 'hint': {
      if (cur.stats.hints <= 0) return cur;
      return stepAndCheck(cur, { type: 'USE_HINT' }, ctx, extra);
    }

    case 'tick': {
      return stepAndCheck(cur, { type: 'TICK', ms: op.ms }, ctx, extra);
    }

    case 'sacrifice': {
      const replacingSet = new Set(cur.replacing);
      const eligible = cur.board.filter(c => !replacingSet.has(c.id));
      if (eligible.length === 0) return cur;
      const pickedIds: string[] = [];
      if (op.preferHinted && cur.manualHintCardIds.length > 0) {
        const firstHinted = eligible.find(c => cur.manualHintCardIds.includes(c.id));
        if (firstHinted) pickedIds.push(firstHinted.id);
      }
      const start = op.idx % eligible.length;
      for (let k = 0; k < eligible.length && pickedIds.length < Math.min(3, eligible.length); k++) {
        const id = eligible[(start + k) % eligible.length].id;
        if (!pickedIds.includes(id)) pickedIds.push(id);
      }
      return stepAndCheck(cur, { type: 'SACRIFICE', cardIds: pickedIds }, ctx, extra);
    }

    case 'grace': {
      const cards = pickGraceOrInvalidCards(cur, {
        preferHinted: op.preferHinted,
        nearMiss: true,
        idx: op.idx,
      });
      if (!cards) return cur;
      cur = stepAndCheck(cur, { type: 'GRACE_SAVE', cards }, ctx, extra);
      if (cur.status === 'playing' && cur.replacing.length > 0) {
        cur = stepAndCheck(cur, { type: 'REPLACE', ids: [...cur.replacing] }, ctx, extra);
      }
      return cur;
    }

    case 'invalid': {
      const cards = findInvalidTriple(cur, { nearMiss: op.nearMiss, index: op.idx });
      if (!cards) return cur;
      cur = stepAndCheck(cur, { type: 'INVALID', cards }, ctx, extra);
      if (cur.status === 'playing' && cur.replacing.length > 0) {
        cur = stepAndCheck(cur, { type: 'REPLACE', ids: [...cur.replacing] }, ctx, extra);
      }
      return cur;
    }

    case 'burn': {
      const card = cur.board[op.idx % Math.max(1, cur.board.length)];
      if (!card) return cur;
      return stepAndCheck(cur, { type: 'BURN', card }, ctx, extra);
    }

    case 'triggerEvo': {
      if (cur.weaponEvolutions.length === 0) return cur;
      const evo = cur.weaponEvolutions[op.weaponIdx % cur.weaponEvolutions.length];
      return stepAndCheck(cur, { type: 'DEV_TRIGGER_EVO', weaponId: evo.weaponId }, ctx, extra);
    }
  }
};

// ─── Suite 1: Action-Agnostic biggestHit & maxSingleHit Accounting ──────────

describe('PBT 3.0 — 1. Action-Agnostic biggestHit & maxSingleHit Accounting', () => {
  it('maintains biggestHit === maxSingleHit >= max(log.damage) and damage bounds across arbitrary interleaved actions', () => {
    const coreWeapons = ['seeker-lens', 'echo-stone', 'cascade-core', 'encore-mask'] as const;
    let observedNonMatchDamage = 0;

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.constantFrom(SANDBOX_LEVEL_ID, '1-5', '1-10', '2-1', '3-1', '4-11'),
        fc.subarray([...coreWeapons], { minLength: 2, maxLength: 4 }),
        arbWeaponLoadout(1, 2),
        fc.array(arbMixedActionOp, { minLength: 10, maxLength: 24 }),
        (seed, fighter, levelId, corePicked, extras, ops) => {
          const weaponIds = [...new Set<string>([...corePicked, ...extras.map(e => e.id)])].slice(0, 6);
          const equippedEvolutions: Record<string, string> = {};
          for (const wid of weaponIds) {
            if (wid === 'seeker-lens') {
              equippedEvolutions[wid] = 'seeker-lens:seeker-swarm';
            } else {
              const firstEvo = WEAPON_EVOLUTIONS.find(e => e.weaponId === wid);
              if (firstEvo) equippedEvolutions[wid] = firstEvo.id;
            }
          }

          let s = startPbtFight({
            seed,
            fighter,
            levelId,
            weapons: weaponIds.map((id, i) => ({ id, level: ((seed + i) % 5) + 1 })),
            equippedEvolutions,
            startingHints: 6,
            startingGraces: 4,
            hearts: 10,
            foeHp: levelId === SANDBOX_LEVEL_ID ? undefined : 50000,
            timed: levelId === '2-1' || levelId === '3-1' || levelId === '4-11' ? true : undefined,
            timerSeconds: levelId === '2-1' || levelId === '3-1' || levelId === '4-11' ? 180 : undefined,
          });
          assertBiggestHitAccounting(s, `init(${seed})`);

          for (let i = 0; i < ops.length; i++) {
            s = applyMixedOp(s, ops[i], `seed=${seed}#${i}`, (prev, next, act) => {
              if (act.type !== 'MATCH' && next.totalDamage > prev.totalDamage) {
                observedNonMatchDamage += 1;
              }
            });
            if (s.status === 'won' || s.status === 'lost') break;
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );

    expect(observedNonMatchDamage).toBeGreaterThan(0);
  });

  it('records massive non-MATCH killing blows & procs (USE_HINT, SACRIFICE, GRACE_SAVE, TICK, INVALID, REPLACE) identically in biggestHit and maxSingleHit', () => {
    let hintDmgHits = 0;
    let sacrificeOrGraceDmgHits = 0;
    let evoOrTickDmgHits = 0;

    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 1, max: 3 }),
        fc.boolean(),
        (seed, preMatches, lowFoeHp) => {
          // Bandit Raccoon + b6-1 (Casing: +6 dmg on USE_HINT) + seeker-lens:seeker-swarm + encore-mask + echo-stone + cascade-core + thorn-bush
          const weapons: WeaponLoadoutItem[] = [
            { id: 'seeker-lens', level: 5 },
            { id: 'encore-mask', level: 5 },
            { id: 'echo-stone', level: 4 },
            { id: 'cascade-core', level: 4 },
            { id: 'thorn-bush', level: 4 },
            { id: 'grace-conduit', level: 4 },
          ];
          let s = startPbtFight({
            seed,
            fighter: 'Bandit Raccoon',
            levelId: '2-1',
            timed: true,
            timerSeconds: 180,
            foeHp: lowFoeHp ? 150 : 250000,
            hearts: 10,
            startingHints: 8,
            startingGraces: 5,
            weapons,
            skillNodes: ['raccoon-b6-1'],
            equippedEvolutions: {
              'seeker-lens': 'seeker-lens:seeker-swarm',
              'encore-mask': 'encore-mask:second-act',
              'echo-stone': 'echo-stone:resonance-wave',
              'cascade-core': 'cascade-core:wildfire-echo',
            },
          });

          // Activate seeker-lens:seeker-swarm + encore-mask so hints & ascensions deal huge non-MATCH bursts
          s = stepAndCheck(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'seeker-lens' }, 'hint-setup-1');
          s = stepAndCheck(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'encore-mask' }, 'hint-setup-2');

          for (let m = 0; m < preMatches && s.status === 'playing'; m++) {
            const res = playValidMatchDetailed(s, m, { replace: false });
            if (res.cards) {
              s = stepAndCheck(s, { type: 'MATCH', cards: res.cards, resolveWeapons: true }, `preMatch-${m}`);
              if (s.status === 'playing' && s.replacing.length > 0) {
                s = stepAndCheck(s, { type: 'REPLACE', ids: [...s.replacing] }, `preReplace-${m}`);
              }
            }
          }

          // Drive a chain of non-MATCH damaging actions: USE_HINT (3x with cooldown ticks to trigger Ascension/Encore), SACRIFICE, GRACE_SAVE, INVALID, TICK
          for (let h = 0; h < 3 && s.status === 'playing'; h++) {
            if ((s.hintCooldownMs ?? 0) > 0) {
              s = stepAndCheck(s, { type: 'TICK', ms: s.hintCooldownMs! }, `hintCdTick-${h}`, (p, n) => {
                if (n.totalDamage > p.totalDamage) evoOrTickDmgHits += 1;
              });
              if (s.status !== 'playing') break;
            }
            if (s.hintUsedThisSet && s.manualHintCardIds.length > 0 && (s.hearts ?? 0) > 1) {
              // Sacrifice a hinted card to wipe it without a manual MATCH!
              s = stepAndCheck(
                s,
                { type: 'SACRIFICE', cardIds: [s.manualHintCardIds[0]] },
                `sacHint-${h}`,
                (p, n) => {
                  if (n.totalDamage > p.totalDamage) sacrificeOrGraceDmgHits += 1;
                }
              );
              if (s.status !== 'playing') break;
            }
            if (isUiHintEnabled(s)) {
              s = stepAndCheck(s, { type: 'USE_HINT' }, `useHint-${h}`, (p, n) => {
                if (n.totalDamage > p.totalDamage) hintDmgHits += 1;
              });
              if (s.status !== 'playing') break;
            }
          }

          // Exercise GRACE_SAVE and INVALID if still playing
          if (s.status === 'playing') {
            const graceCards = pickGraceOrInvalidCards(s, { preferHinted: true, nearMiss: true, idx: seed });
            if (graceCards && s.stats.graces > 0) {
              s = stepAndCheck(s, { type: 'GRACE_SAVE', cards: graceCards }, 'graceSave', (p, n) => {
                if (n.totalDamage > p.totalDamage) sacrificeOrGraceDmgHits += 1;
              });
              if (s.status === 'playing' && s.replacing.length > 0) {
                s = stepAndCheck(s, { type: 'REPLACE', ids: [...s.replacing] }, 'graceReplace');
              }
            }
          }
          if (s.status === 'playing') {
            const inv = findInvalidTriple(s, { nearMiss: false, index: seed });
            if (inv) {
              s = stepAndCheck(s, { type: 'INVALID', cards: inv }, 'invalidHit', (p, n) => {
                if (n.totalDamage > p.totalDamage) evoOrTickDmgHits += 1;
              });
            }
          }
          if (s.status === 'playing') {
            s = stepAndCheck(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'seeker-lens' }, 'ascendEvo', (p, n) => {
              if (n.totalDamage > p.totalDamage) evoOrTickDmgHits += 1;
            });
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    expect(hintDmgHits).toBeGreaterThan(0);
    expect(evoOrTickDmgHits + sacrificeOrGraceDmgHits).toBeGreaterThan(0);
  });

  it('DEV_RESET_DUMMY resets both biggestHit and fightMetrics.maxSingleHit cleanly to 0', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, (seed, fighter) => {
        let s = startPbtFight({
          seed,
          fighter,
          levelId: SANDBOX_LEVEL_ID,
          weapons: ['blast-powder', 'encore-mask'],
          startingHints: 4,
        });
        const sets = findValidSets(s);
        expect(sets.length).toBeGreaterThan(0);
        s = stepAndCheck(s, { type: 'MATCH', cards: sets[0], resolveWeapons: true }, 'preResetMatch');
        expect(s.biggestHit).toBeGreaterThan(0);
        expect(s.fightMetrics.maxSingleHit).toBe(s.biggestHit);

        s = runReducer(s, { type: 'DEV_RESET_DUMMY' });
        assertCoreRunInvariants(s, undefined, { context: 'devResetDummy/DEV_RESET_DUMMY' });
        assertBiggestHitAccounting(s, ' devResetDummy/DEV_RESET_DUMMY');
        expect(s.biggestHit).toBe(0);
        expect(s.fightMetrics.maxSingleHit).toBe(0);
        expect(s.totalDamage).toBe(0);
      }),
      pbtParams({ numRuns: 15 })
    );
  });
});

// ─── Suite 2: UI-Gate vs. Reducer-Gate Hint Contract ────────────────────────

describe('PBT 3.0 — 2. UI-Gate vs. Reducer-Gate Hint Contract', () => {
  it('resets hintUsedThisSet whenever a hinted card is wiped without a manual MATCH and never silently no-ops USE_HINT when UI-enabled', () => {
    let observedNonMatchHintWipe = 0;
    let observedReHintAfterWipe = 0;

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.boolean(),
        fc.array(arbMixedActionOp, { minLength: 10, maxLength: 22 }),
        (seed, fighter, includeCrystalShrink, ops) => {
          const weapons: WeaponLoadoutItem[] = [
            { id: 'echo-stone', level: 4 },
            { id: 'blast-powder', level: 4 },
            { id: 'chain-reaction', level: 4 },
            { id: 'cascade-core', level: 4 },
            ...(includeCrystalShrink
              ? [{ id: 'crystal-orb', level: 4 }]
              : [{ id: 'flint-spark', level: 4 }]),
          ];
          const equippedEvolutions: Record<string, string> = {
            'echo-stone': 'echo-stone:resonance-wave',
            'blast-powder': 'blast-powder:cluster-charge',
            ...(includeCrystalShrink ? { 'crystal-orb': 'crystal-orb:crystal-garden' } : {}),
          };

          let s = startPbtFight({
            seed,
            fighter,
            levelId: '2-1',
            timed: true,
            timerSeconds: 180,
            foeHp: 250000,
            hearts: 10,
            startingHints: 10,
            startingGraces: 5,
            weapons,
            equippedEvolutions,
          });

          if (includeCrystalShrink) {
            s = stepAndCheck(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'crystal-orb' }, 'hint-crystal-evo');
          }

          const checkHintContract = (prev: RunState, next: RunState, act: RunAction) => {
            // Contract A: Any transition that wipes a previously hinted card off the board
            // (manualHintCardIds goes non-empty -> empty) MUST clear hintUsedThisSet to false!
            if (prev.manualHintCardIds.length > 0 && next.manualHintCardIds.length === 0) {
              if (next.hintUsedThisSet) {
                throw new Error(
                  `[PBT Hint Contract] Action ${act.type} cleared manualHintCardIds (${prev.manualHintCardIds.length} -> 0) ` +
                    `without resetting hintUsedThisSet=false (seed=${seed}, fighter=${fighter})`
                );
              }
              if (act.type !== 'MATCH') {
                observedNonMatchHintWipe += 1;
              }
            }

            // Contract B: Whenever the UI Hint button would appear enabled
            // (playing, !caged, manualHintCardIds empty, hints > 0, cooldown === 0, !hintUsedThisSet),
            // dispatching USE_HINT on `next` MUST NEVER be a silent no-op!
            if (isUiHintEnabled(next)) {
              const probe = runReducer(next, { type: 'USE_HINT' });
              if (probe === next) {
                throw new Error(
                  `[PBT Hint Contract] UI-enabled USE_HINT silently no-oped! ` +
                    `hintUsedThisSet=${String(next.hintUsedThisSet)}, cd=${String(next.hintCooldownMs)}, hints=${next.stats.hints}`
                );
              }
              expect(probe.roundStats.hintsUsed).toBe(next.roundStats.hintsUsed + 1);
              expect(probe.fightMetrics.hintsUsed).toBe(next.fightMetrics.hintsUsed + 1);
              // Account for any synchronous hint-refund events fired during USE_HINT (e.g. crystal-orb growth every 3 hints)
              const hintRefunds = probe.events
                .filter(e => e.id > next.eventSeq && e.type === 'hint')
                .reduce((sum, e) => sum + Math.max(0, e.amount ?? 1), 0);
              const expectedHints = Math.min(
                probe.stats.maxHints,
                Math.max(0, next.stats.hints - 1) + hintRefunds
              );
              expect(probe.stats.hints).toBe(expectedHints);
            }
          };

          // Deterministic wipe scenario upfront: USE_HINT -> SACRIFICE a hinted card -> TICK cooldown -> USE_HINT again!
          if (isUiHintEnabled(s)) {
            s = stepAndCheck(s, { type: 'USE_HINT' }, 'det-hint-1', checkHintContract);
          }
          if (s.status === 'playing' && s.manualHintCardIds.length > 0 && (s.hearts ?? 0) > 1) {
            const hintedId = s.manualHintCardIds[0];
            s = stepAndCheck(s, { type: 'SACRIFICE', cardIds: [hintedId] }, 'det-sac-hint', checkHintContract);
            expect(s.manualHintCardIds).toHaveLength(0);
            expect(s.hintUsedThisSet).toBe(false);
            if ((s.hintCooldownMs ?? 0) > 0 && s.status === 'playing') {
              s = stepAndCheck(s, { type: 'TICK', ms: s.hintCooldownMs! }, 'det-cd-tick', checkHintContract);
            }
            if (isUiHintEnabled(s)) {
              const hintsBefore = s.stats.hints;
              const usedBefore = s.roundStats.hintsUsed;
              s = stepAndCheck(s, { type: 'USE_HINT' }, 'det-hint-2', checkHintContract);
              expect(s.roundStats.hintsUsed).toBe(usedBefore + 1);
              const refunds = s.events
                .filter(e => e.type === 'hint')
                .reduce((sum, e) => sum + Math.max(0, e.amount ?? 1), 0);
              if (refunds === 0) {
                expect(s.stats.hints).toBe(hintsBefore - 1);
              }
              observedReHintAfterWipe += 1;
            }
          }

          // Now run randomized interleaved ops checking Contract A & B after every single transition
          for (let i = 0; i < ops.length; i++) {
            s = applyMixedOp(s, ops[i], `hintSeq=${seed}#${i}`, checkHintContract);
            if (s.status === 'won' || s.status === 'lost') break;
          }
        }
      ),
      pbtParams({ numRuns: 25 })
    );

    expect(observedNonMatchHintWipe).toBeGreaterThan(0);
    expect(observedReHintAfterWipe).toBeGreaterThan(0);
  });

  it('AdventureRun.tsx UI Hint guards check hintUsedThisSet alongside manualHintCardIds (zero UI/reducer predicate drift)', () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'src/adventure/components/AdventureRun.tsx'),
      'utf8'
    );
    const handleMatch = src.match(/const handleUseHint = useCallback\(\(\) => \{[\s\S]*?\}, \[[^\]]+\]\);/);
    const canUseMatch = src.match(/const canUseHint =[\s\S]*?;/);
    expect(handleMatch).not.toBeNull();
    expect(canUseMatch).not.toBeNull();
    expect(handleMatch![0]).toContain('hintUsedThisSet');
    expect(canUseMatch![0]).toContain('hintUsedThisSet');
  });
});

// ─── Suite 3: Starfall Summit Telemetry -> Replay Round-Trip & Journey Stage ─

describe('PBT 3.0 — 3. Starfall Summit Telemetry -> Replay Round-Trip & computeJourneyStage', () => {
  it('replays arbitrary Acts 1–5 + Endless Spire fights with full summitScaling, scalingPassive & overrides at 100% exact parity', () => {
    const arbSpireCase = fc
      .record({
        seed: arbSeed,
        fightSeed: arbSeed,
        fighter: arbFighterName,
        act: fc.integer({ min: 1, max: 5 }),
        row: fc.integer({ min: 0, max: 6 }),
        nodeKind: fc.constantFrom<'skirmish' | 'elite' | 'boss'>('skirmish', 'elite', 'boss'),
        ascension: fc.integer({ min: 0, max: 20 }),
        weapons: arbWeaponLoadout(1, 6),
        scalingRateMult: fc.constantFrom(1, 1.35, 1.8225, 2.46, 3.32),
        resonanceMult: fc.constantFrom(1, 1.4, 1.96, 2.744),
        startingSlotPower: fc.integer({ min: 0, max: 30 }),
        awakenedEvoCount: fc.integer({ min: 0, max: 6 }),
        starforgeStacks: fc.integer({ min: 0, max: 4 }),
        startingHints: fc.integer({ min: 1, max: 6 }),
        startingGraces: fc.integer({ min: 1, max: 4 }),
        extraEvolutionDurationMs: fc.constantFrom(0, 2000, 5000),
        extraEvolutionChargeBonus: fc.constantFrom(0, 1, 2),
        heavyHitterTier: fc.integer({ min: 0, max: 3 }),
        evoLabTier: fc.integer({ min: 0, max: 3 }),
        stepsCount: fc.integer({ min: 5, max: 12 }),
      })
      .chain(base =>
        fc.tuple(
          fc.constant(base),
          arbScalingPassiveForFighter(base.fighter, { nullable: true }),
          arbEvoMapForWeapons(
            base.weapons.map(w => w.id),
            { optional: false }
          ),
          arbSkillNodesForFighter(base.fighter, { min: 0, max: 4, includeGlassCannon: false })
        )
      );

    fc.assert(
      fc.property(arbSpireCase, ([cfg, scalingPassive, equippedEvos, skillNodes]) => {
        const baseRun = createSpireRun(cfg.fighter, cfg.ascension, cfg.seed);
        const encRng = createRng(cfg.seed ^ 0x51f1e3);
        const encounter = generateSpireEncounter({
          act: cfg.act,
          row: cfg.nodeKind === 'boss' ? 8 : cfg.row,
          kind: cfg.nodeKind,
          ascension: cfg.ascension,
          rng: encRng,
          id: `enc-a${cfg.act}-r${cfg.nodeKind === 'boss' ? 8 : cfg.row}-c0`,
        });

        const weaponIds = cfg.weapons.map(w => w.id);
        const weaponLevels: Record<string, number> = {};
        const weaponStarforge: Record<string, number> = {};
        for (let i = 0; i < cfg.weapons.length; i++) {
          const w = cfg.weapons[i];
          weaponLevels[w.id] = w.level;
          if (cfg.starforgeStacks > 0 && i % 2 === 0) {
            weaponStarforge[w.id] = cfg.starforgeStacks;
          }
        }
        const awakenedEvoIds = ALL_EVOLUTION_IDS.slice(0, cfg.awakenedEvoCount);
        const startingHearts = Math.max(2, Math.min(baseRun.maxHearts, baseRun.maxHearts - (cfg.seed % 3)));

        const spireRun: SpireRun = {
          ...baseRun,
          act: cfg.act,
          endless: cfg.act >= 2,
          floor: (cfg.act - 1) * 9 + cfg.row + 1,
          hearts: startingHearts,
          startingHints: cfg.startingHints,
          startingGraces: cfg.startingGraces,
          extraEvolutionDurationMs: cfg.extraEvolutionDurationMs,
          extraEvolutionChargeBonus: cfg.extraEvolutionChargeBonus,
          weapons: weaponIds,
          weaponLevels,
          weaponStarforge,
          equippedEvolutions: equippedEvos,
          unlockedEvolutions: Object.values(equippedEvos),
          ...(scalingPassive ? { scalingPassive } : { scalingPassive: undefined }),
          summitScalingRateMult: cfg.scalingRateMult,
          summitResonanceMult: cfg.resonanceMult,
          summitSlotPower: cfg.startingSlotPower,
          awakenedEvoIds,
          skillNodes,
          upgrades: {
            ...baseRun.upgrades,
            heavy_hitter: cfg.heavyHitterTier,
            evolution_lab: cfg.evoLabTier,
          },
          activeEncounter: encounter,
        };

        const level = spireEncounterToLevel(spireRun, encounter);
        const virtualSave = spireRunToVirtualSave(spireRun);
        const overrides = spireRunOverrides(spireRun);

        let live = createRun(level, virtualSave, {
          seed: cfg.fightSeed,
          features: new Set(SPIRE_FIGHT_FEATURES),
          overrides,
        });
        const recorder = new FightRecorder(cfg.fightSeed);

        const dispatchRecorded = (act: RunAction) => {
          recorder.record(act, live);
          live = runReducer(live, act);
        };

        for (let step = 0; step < cfg.stepsCount && live.status === 'playing'; step++) {
          if (step % 4 === 2 && isUiHintEnabled(live)) {
            dispatchRecorded({ type: 'USE_HINT' });
          }
          if (live.status !== 'playing') break;
          dispatchRecorded({ type: 'TICK', ms: 1500 });
          if (live.status !== 'playing') break;

          const sets = findValidSets(live);
          if (sets.length === 0) break;
          const picked = sets[(cfg.fightSeed + step) % sets.length];
          dispatchRecorded({ type: 'MATCH', cards: picked, resolveWeapons: true });
          if (live.status === 'playing' && live.replacing.length > 0) {
            dispatchRecorded({ type: 'REPLACE', ids: [...live.replacing] });
          }
        }

        const recording: FightRecording = recorder.toJSON();
        const tape: FightTape = { recording, save: virtualSave };
        const record = battleRecord(level, live, { at: 1700000000000, fightId: `spire-pbt-${cfg.seed}` });
        const summitScaling: SummitRunScaling | undefined = computeSpireSummitScaling(spireRun);
        const spireMeta: SpireFightMeta = {
          runId: spireRun.id,
          act: spireRun.act,
          floor: spireRun.floor,
          ascension: spireRun.ascension,
          endless: spireRun.endless,
          nodeKind: encounter.kind,
          weaponLevels: { ...spireRun.weaponLevels },
          parries: live.parriesLanded,
          perfectParries: live.perfectParriesLanded,
          ...(summitScaling ? { summitScaling } : {}),
          scalingPassive: spireRun.scalingPassive ?? null,
          startingHearts: spireRun.hearts,
          baseMaxHearts: spireRun.maxHearts,
          startingHints: spireRun.startingHints,
          startingGraces: spireRun.startingGraces,
          boardSize: encounter.boardSize,
          timerSec: Math.max(45, encounter.timer),
          shadingSurge: encounter.shadingSurge,
          dimensions: encounter.dimensions ?? null,
          hazards: encounter.hazards ?? null,
          parry: encounter.foes[0]?.parry ?? null,
          biome: encounter.biome,
          difficulty: encounter.difficulty,
          extraEvolutionDurationMs: spireRun.extraEvolutionDurationMs,
          extraEvolutionChargeBonus: spireRun.extraEvolutionChargeBonus,
        };

        // Serialize through fightEventProps + JSON round-trip (exactly as PostHog ingests it!)
        const rawProps = fightEventProps(level, live, record, tape, { spire: spireMeta });
        const wire = JSON.parse(JSON.stringify(rawProps)) as Record<string, unknown>;

        const replayParams = {
          mode: 'spire' as const,
          levelId: wire.level_id as string,
          foe: wire.foe as string,
          foeMaxHp: wire.foe_max_hp as number,
          maxHearts: (wire.max_hearts as number | null) ?? null,
          baseMaxHearts: (wire.spire_base_max_hearts as number | null) ?? null,
          spireAct: (wire.spire_act as number | null) ?? null,
          spireAscension: (wire.spire_ascension as number | null) ?? null,
          spireNodeKind: (wire.spire_node_kind as string | null) ?? null,
          timeSlottedSec: (wire.spire_timer_sec as number | null) ?? null,
          spireWeaponLevels: (wire.spire_weapon_levels as Record<string, number>) ?? {},
          summitScaling: (wire.spire_summit_scaling as SummitRunScaling | null) ?? undefined,
          scalingPassive: (wire.spire_scaling_passive as ScalingPassiveId | null) ?? null,
          startingHearts: (wire.spire_starting_hearts as number | null) ?? null,
          startingHints: (wire.spire_starting_hints as number | null) ?? null,
          startingGraces: (wire.spire_starting_graces as number | null) ?? null,
          boardSize: (wire.spire_board_size as number | null) ?? null,
          shadingSurge: (wire.spire_shading_surge as boolean | null) ?? null,
          dimensions: (wire.spire_dimensions as import('@/adventure/types').DimensionProfile | null) ?? null,
          hazards: (wire.spire_hazards as LevelHazards | null) ?? null,
          parry: (wire.spire_parry as ParrySpec | null) ?? null,
          biome: (wire.spire_biome as BiomeId | null) ?? null,
          difficulty: (wire.spire_difficulty as number | null) ?? null,
          extraEvolutionDurationMs: (wire.spire_extra_evo_duration_ms as number) ?? 0,
          extraEvolutionChargeBonus: (wire.spire_extra_evo_charge_bonus as number) ?? 0,
          recordedDamage: wire.damage as number,
          weapons: wire.weapons as string[],
          save: wire.save as AdventureSave,
          recording: wire.recording as FightRecording,
        };

        const attr = posthogBreakdown.replayAndAttributeFight(replayParams);
        expect(attr.fidelity).toBe('exact');
        expect(Math.round(attr.replayedDamage)).toBe(live.totalDamage);
        expect(attr.replayedSets).toBe(live.log.filter(e => e.kind === 'set').length);
        expect(attr.replayedBiggestHit).toBe(live.biggestHit);
        expect(attr.replayedMatches).toBe(live.matches);
        expect(attr.replayedEvolutions).toBe(live.evolutionsTriggered);
        expect(attr.replayedStatus).toBe(live.status);

        // Direct replaySpireFight state-level exact parity across all 5 fields
        const replayed = posthogBreakdown.replaySpireFight(replayParams);
        expect(replayed.totalDamage).toBe(live.totalDamage);
        expect(replayed.biggestHit).toBe(live.biggestHit);
        expect(replayed.matches).toBe(live.matches);
        expect(replayed.evolutionsTriggered).toBe(live.evolutionsTriggered);
        expect(replayed.status).toBe(live.status);

        // Full PostHog HogQL JSON-string wire extraction (`spireReplayParamsFromEvent`) parity
        const hogqlWire: Record<string, unknown> = {
          ...wire,
          spire_weapon_levels: JSON.stringify(wire.spire_weapon_levels),
          spire_summit_scaling: wire.spire_summit_scaling ? JSON.stringify(wire.spire_summit_scaling) : null,
          spire_hazards: wire.spire_hazards ? JSON.stringify(wire.spire_hazards) : null,
          spire_parry: wire.spire_parry ? JSON.stringify(wire.spire_parry) : null,
          save: JSON.stringify(wire.save),
          recording: JSON.stringify(wire.recording),
        };
        const extracted = posthogBreakdown.spireReplayParamsFromEvent(hogqlWire);
        expect(extracted).not.toBeNull();
        const replayedWire = posthogBreakdown.replaySpireFight(extracted!);
        expect(replayedWire.totalDamage).toBe(live.totalDamage);
        expect(replayedWire.biggestHit).toBe(live.biggestHit);
        expect(replayedWire.matches).toBe(live.matches);
        expect(replayedWire.evolutionsTriggered).toBe(live.evolutionsTriggered);
        expect(replayedWire.status).toBe(live.status);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('computeJourneyStage graduates active Spire-only players out of onboarding and is monotonic under progress', () => {
    const makeProfile = (overrides: Partial<PlayerAnalyticsProfile>): PlayerAnalyticsProfile => ({
      firstSeenAt: '2026-01-01T00:00:00.000Z',
      lastSeenAt: '2026-01-02T00:00:00.000Z',
      firstSeenDate: '2026-01-01',
      firstAppVersion: '0.1.312',
      totalFights: 0,
      totalWins: 0,
      totalLosses: 0,
      totalAbandons: 0,
      totalPlayMs: 0,
      adventureFights: 0,
      spireFights: 0,
      freePlayFights: 0,
      classicFights: 0,
      funUpCount: 0,
      funDownCount: 0,
      highestWorldUnlocked: 1,
      highestLevelOrder: 0,
      highestLevelId: null,
      levelsClearedCount: 0,
      starsTotal: 0,
      unlocksCount: 0,
      favoriteFighter: null,
      favoriteWeapon: null,
      fighterCounts: {},
      weaponCounts: {},
      sessionCount: 1,
      initialMode: 'spire',
      ...overrides,
    });

    const stageRank = (stage: JourneyStage): number => {
      switch (stage) {
        case 'new_player':
          return 0;
        case 'onboarding':
          return 1;
        case 'free_play_explorer':
          return 1;
        case 'early_adventure':
          return 2;
        case 'mid_adventure':
          return 3;
        case 'late_adventure':
          return 4;
        case 'veteran':
          return 5;
      }
    };

    // 1. Spire-only players with >= 5 Spire fights MUST NEVER remain stuck in 'onboarding' or 'new_player'
    fc.assert(
      fc.property(
        fc.integer({ min: 5, max: 200 }),
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: 50 }),
        (spireFights, rawWins, freePlayFights) => {
          const totalFights = spireFights + freePlayFights;
          const totalWins = Math.min(totalFights, rawWins);
          const profile = makeProfile({
            spireFights,
            freePlayFights,
            adventureFights: 0,
            totalFights,
            totalWins,
            totalLosses: Math.max(0, totalFights - totalWins),
            highestWorldUnlocked: 1,
            highestLevelOrder: 0,
            levelsClearedCount: 0,
          });
          const stage = computeJourneyStage(profile);
          expect(stage).not.toBe('onboarding');
          expect(stage).not.toBe('new_player');
        }
      ),
      pbtParams({ numRuns: 50 })
    );

    // 2. Monotonicity: increasing wins, Spire fights, cleared levels, unlocked world, or level order never regresses stage
    fc.assert(
      fc.property(
        fc.record({
          adventureFights: fc.integer({ min: 0, max: 40 }),
          spireFights: fc.integer({ min: 0, max: 60 }),
          freePlayFights: fc.integer({ min: 0, max: 15 }),
          classicFights: fc.integer({ min: 0, max: 10 }),
          levelsClearedCount: fc.integer({ min: 0, max: 25 }),
          highestWorldUnlocked: fc.integer({ min: 1, max: 5 }),
          highestLevelOrder: fc.integer({ min: 0, max: 35 }),
          totalWins: fc.integer({ min: 0, max: 80 }),
        }),
        fc.record({
          dSpire: fc.integer({ min: 0, max: 25 }),
          dAdventure: fc.integer({ min: 0, max: 10 }),
          dCleared: fc.integer({ min: 0, max: 10 }),
          dWorld: fc.integer({ min: 0, max: 3 }),
          dOrder: fc.integer({ min: 0, max: 12 }),
          dWins: fc.integer({ min: 0, max: 20 }),
        }),
        (base, delta) => {
          const baseTotal =
            base.adventureFights + base.spireFights + base.freePlayFights + base.classicFights;
          const p1 = makeProfile({
            ...base,
            totalFights: baseTotal,
            totalWins: Math.min(baseTotal, base.totalWins),
          });
          const nextAdventure = base.adventureFights + delta.dAdventure;
          const nextSpire = base.spireFights + delta.dSpire;
          const nextTotal = nextAdventure + nextSpire + base.freePlayFights + base.classicFights;
          const p2 = makeProfile({
            ...p1,
            adventureFights: nextAdventure,
            spireFights: nextSpire,
            totalFights: nextTotal,
            totalWins: Math.min(nextTotal, p1.totalWins + delta.dWins),
            levelsClearedCount: p1.levelsClearedCount + delta.dCleared,
            highestWorldUnlocked: Math.min(5, p1.highestWorldUnlocked + delta.dWorld),
            highestLevelOrder: p1.highestLevelOrder + delta.dOrder,
          });
          const s1 = computeJourneyStage(p1);
          const s2 = computeJourneyStage(p2);
          expect(stageRank(s2)).toBeGreaterThanOrEqual(stageRank(s1));
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });
});

// ─── Suite 4: Adversarial Idle-Expiry & Encore Mask Provenance ──────────────

describe('PBT 3.0 — 4. Adversarial Idle-Expiry & Encore Mask Provenance', () => {
  it('never double-dips opening effects, fires Encore! blast, or double-grows Encore Mask when ANY oneShot evolution expires idle', () => {
    expect(ONE_SHOT_EVOLUTIONS.length).toBeGreaterThan(15);

    fc.assert(
      fc.property(
        fc.constantFrom(...ONE_SHOT_EVOLUTIONS),
        fc.constantFrom<string | null>(null, 'encore-mask:curtain-of-gold', 'encore-mask:second-act'),
        arbSeed,
        (oneShotDef, encoreEvoId, seed) => {
          const equippedEvolutions: Record<string, string> = {
            [oneShotDef.weaponId]: oneShotDef.id,
            ...(encoreEvoId ? { 'encore-mask': encoreEvoId } : {}),
          };
          const weapons: WeaponLoadoutItem[] = [
            { id: oneShotDef.weaponId, level: 4 },
            { id: 'encore-mask', level: 4 },
          ];
          let s = startPbtFight({
            seed,
            fighter: 'Orange Tabby',
            levelId: '2-1',
            timed: true,
            timerSeconds: 180,
            foeHp: 250000,
            hearts: 10,
            weapons,
            equippedEvolutions,
          });

          // If pairing with Quick Curtain / Encore Echo, ignite Encore Mask's permanent evo BEFORE igniting the 1-shot
          if (encoreEvoId) {
            s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'encore-mask' });
          }

          const encoreGrowthBefore = growthStacks(s.growth, 'encore-mask');

          // Ignite the 1-shot evolution
          s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: oneShotDef.weaponId });

          // Law 4a: A single 1-shot ignition must grow Encore Mask by AT MOST +1 (never +2 from start + end!)
          const encoreGrowthAfterStart = growthStacks(s.growth, 'encore-mask');
          expect(encoreGrowthAfterStart - encoreGrowthBefore).toBeLessThanOrEqual(1);

          const trackerAfterStart = s.weaponEvolutions.find(e => e.evoId === oneShotDef.id);
          expect(trackerAfterStart).toBeDefined();

          // If the 1-shot stays armed (did not immediately self-call endEvolution in openingEffects),
          // feed pure TICKs with ZERO matches until it expires idle!
          if (trackerAfterStart!.phase === 'active') {
            const nextSetMultAfterStart = s.nextSetMultiplier;
            const evoMultBucketAfterStart = s.fightScaling?.fightMults?.[`evo:${oneShotDef.id}`]?.value ?? 1;
            const echoDamageMultAfterStart = s.fightScaling?.echoDamageMult ?? 1;
            const totalDamageAfterStart = s.totalDamage;
            const coinsAfterStart = s.coins;
            const timeLeftAfterStart = s.timeLeft ?? 0;
            const durationToExpireMs = trackerAfterStart!.activeRemainingMs + 2000;
            const eventSeqAfterStart = s.eventSeq;

            let tickedMs = 0;
            while (tickedMs < durationToExpireMs && s.status === 'playing') {
              const dt = 1000;
              s = runReducer(s, { type: 'TICK', ms: dt });
              tickedMs += dt;
              const tr = s.weaponEvolutions.find(e => e.evoId === oneShotDef.id);
              if (tr && tr.phase !== 'active') break;
            }

            const trackerAfterExpiry = s.weaponEvolutions.find(e => e.evoId === oneShotDef.id);
            expect(trackerAfterExpiry?.phase).not.toBe('active');

            // Zero Encore! blast events on idle unspent 1-shot expiry!
            const newEvents = s.events.filter(e => e.id > eventSeqAfterStart);
            const idleEncoreHits = newEvents.filter(e => e.type === 'hit' && e.text === 'Encore!');
            expect(idleEncoreHits).toHaveLength(0);

            // Opening effects must NOT double-dip on idle expiry
            expect(s.nextSetMultiplier).toBe(nextSetMultAfterStart);
            expect(s.fightScaling?.fightMults?.[`evo:${oneShotDef.id}`]?.value ?? 1).toBe(
              evoMultBucketAfterStart
            );
            expect(s.fightScaling?.echoDamageMult ?? 1).toBe(echoDamageMultAfterStart);
            expect(s.totalDamage).toBe(totalDamageAfterStart);
            expect(s.coins).toBe(coinsAfterStart);

            // Encore Mask's own growth stacks must NOT increment again on idle expiry
            expect(growthStacks(s.growth, 'encore-mask')).toBe(encoreGrowthAfterStart);

            // Clock must NOT have an extra spendTime(5) or Quick Curtain spendTime(3) stolen while idle
            const expectedMinTimeLeft = Math.max(0, timeLeftAfterStart - tickedMs / 1000 - 1.5);
            expect(s.timeLeft ?? 0).toBeGreaterThanOrEqual(expectedMinTimeLeft);
          }
        }
      ),
      pbtParams({ numRuns: 45 })
    );
  });

  it('stamps every Encore! hit with sourceRef="weapon:encore-mask" and never poisons weapon:* fightMult buckets with unrelated causedByEvoId', () => {
    const permanentPool = PERMANENT_EVOLUTIONS.filter(e => e.weaponId !== 'encore-mask');
    const armedOneShotPool = ONE_SHOT_EVOLUTIONS.filter(
      e => e.id === 'amplifier-coil:harmonic-overload' || e.id === 'war-drum:warpath-crescendo' || e.id === 'growth-seed:sunflower-harvest'
    );

    let observedAscensionEncoreHits = 0;
    let observedOneShotEncoreHits = 0;
    let observedEncoreWeaponBuckets = 0;

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom(...permanentPool),
        fc.constantFrom(...armedOneShotPool),
        fc.constantFrom<string | null>(null, 'encore-mask:second-act', 'encore-mask:curtain-of-gold', 'encore-mask:standing-ovation'),
        (seed, permEvo, oneShotEvo, encoreEvoId) => {
          fc.pre(permEvo.weaponId !== oneShotEvo.weaponId);

          const equippedEvolutions: Record<string, string> = {
            [permEvo.weaponId]: permEvo.id,
            [oneShotEvo.weaponId]: oneShotEvo.id,
            ...(encoreEvoId ? { 'encore-mask': encoreEvoId } : {}),
          };
          const weapons: WeaponLoadoutItem[] = [
            { id: 'encore-mask', level: 4 },
            { id: permEvo.weaponId, level: 4 },
            { id: oneShotEvo.weaponId, level: 4 },
          ];

          let s = startPbtFight({
            seed,
            fighter: 'Orange Tabby',
            levelId: '2-1',
            timed: true,
            timerSeconds: 180,
            foeHp: 250000,
            hearts: 10,
            weapons,
            equippedEvolutions,
          });

          const assertProvenance = (state: RunState, phaseLabel: string) => {
            // Every Encore! hit in live events (`source`) and fight log (`sourceRef`) MUST carry 'weapon:encore-mask'
            for (const ev of state.events) {
              if (ev.type === 'hit' && ev.text === 'Encore!') {
                if (ev.source !== 'weapon:encore-mask') {
                  throw new Error(
                    `[PBT Encore provenance] Event Encore! in ${phaseLabel} had source=${String(ev.source)} (expected 'weapon:encore-mask')`
                  );
                }
              }
            }
            for (const entry of state.log) {
              for (const line of entry.lines) {
                if (line.type === 'hit' && line.text === 'Encore!') {
                  if (line.sourceRef !== 'weapon:encore-mask') {
                    throw new Error(
                      `[PBT Encore provenance] Log Encore! in ${phaseLabel} had sourceRef=${String(line.sourceRef)} (expected 'weapon:encore-mask')`
                    );
                  }
                }
              }
            }

            // No weapon:* growth bucket in fightScaling.fightMults may be stamped with an unrelated causedByEvoId
            for (const bucket of Object.values(state.fightScaling?.fightMults ?? {})) {
              if (bucket.sourceRef.startsWith('weapon:')) {
                const ownerWeaponId = bucket.sourceRef.slice('weapon:'.length);
                if (ownerWeaponId === 'encore-mask') {
                  observedEncoreWeaponBuckets += 1;
                }
                if (bucket.causedByEvoId !== undefined) {
                  const causedDef = getWeaponEvolution(bucket.causedByEvoId);
                  if (!causedDef || causedDef.weaponId !== ownerWeaponId) {
                    throw new Error(
                      `[PBT causedByEvoId] Bucket "${bucket.key}" (sourceRef="${bucket.sourceRef}") ` +
                        `was poisoned with unrelated causedByEvoId="${bucket.causedByEvoId}" in ${phaseLabel}`
                    );
                  }
                }
              }
            }
          };

          // 1. Ignite permanent evolution, then Ascend it twice (triggers Encore! inside ascendWeaponEvolution with permEvo on _chain!)
          s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: permEvo.weaponId });
          assertProvenance(s, `ignite-perm(${permEvo.id})`);

          const seqBeforeAscend = s.eventSeq;
          s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: permEvo.weaponId });
          assertProvenance(s, `ascend-perm-1(${permEvo.id})`);
          observedAscensionEncoreHits += s.events.filter(
            e => e.id > seqBeforeAscend && e.type === 'hit' && e.text === 'Encore!'
          ).length;

          // 2. Ignite 1-shot evolution and finish it via real endEvolution (either instant opening or matched set!)
          const seqBeforeOneShot = s.eventSeq;
          s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: oneShotEvo.weaponId });
          assertProvenance(s, `ignite-oneshot(${oneShotEvo.id})`);

          if (s.status === 'playing') {
            const tr = s.weaponEvolutions.find(e => e.evoId === oneShotEvo.id);
            if (tr?.phase === 'active') {
              const sets = findValidSets(s);
              if (sets.length > 0) {
                s = runReducer(s, { type: 'MATCH', cards: sets[0], resolveWeapons: true });
                assertProvenance(s, `spend-oneshot-match(${oneShotEvo.id})`);
                if (s.status === 'playing' && s.replacing.length > 0) {
                  s = runReducer(s, { type: 'REPLACE', ids: [...s.replacing] });
                  assertProvenance(s, `spend-oneshot-replace(${oneShotEvo.id})`);
                }
              }
            }
          }
          observedOneShotEncoreHits += s.events.filter(
            e => e.id > seqBeforeOneShot && e.type === 'hit' && e.text === 'Encore!'
          ).length;
        }
      ),
      pbtParams({ numRuns: 30 })
    );

    expect(observedAscensionEncoreHits).toBeGreaterThan(0);
    expect(observedOneShotEncoreHits).toBeGreaterThan(0);
    expect(observedEncoreWeaponBuckets).toBeGreaterThan(0);
  });
});

// ─── Suite 5: Pure-Node Runtime Boundary Check ──────────────────────────────

describe('PBT 3.0 — 5. Pure-Node Runtime Boundary Check', () => {
  const FORBIDDEN_SPECIFIER_RE = /^(react-native|react-native-mmkv|expo($|[-/]))/;

  const resolveLocalModule = (fromFile: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith('@/')) {
      base = path.join(REPO_ROOT, 'src', spec.slice(2));
    } else if (spec.startsWith('.')) {
      base = path.resolve(path.dirname(fromFile), spec);
    } else {
      return null;
    }
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.js`,
      `${base}.json`,
      path.join(base, 'index.ts'),
      path.join(base, 'index.tsx'),
      path.join(base, 'index.js'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    return null;
  };

  const extractValueImports = (filePath: string): string[] => {
    if (filePath.endsWith('.json')) return [];
    const text = fs.readFileSync(filePath, 'utf8');
    const sf = ts.createSourceFile(
      filePath,
      text,
      ts.ScriptTarget.Latest,
      true,
      filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    );
    const specs: string[] = [];

    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        if (!clause?.isTypeOnly) {
          // If named imports exist and ALL are `type`, skip
          const hasRuntimeBinding =
            !clause ||
            Boolean(clause.name) ||
            (clause.namedBindings !== undefined &&
              (ts.isNamespaceImport(clause.namedBindings) ||
                clause.namedBindings.elements.some(el => !el.isTypeOnly)));
          if (hasRuntimeBinding && ts.isStringLiteral(node.moduleSpecifier)) {
            specs.push(node.moduleSpecifier.text);
          }
        }
      } else if (ts.isExportDeclaration(node)) {
        if (!node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
          const hasRuntimeExport =
            !node.exportClause ||
            ts.isNamespaceExport(node.exportClause) ||
            node.exportClause.elements.some(el => !el.isTypeOnly);
          if (hasRuntimeExport) {
            specs.push(node.moduleSpecifier.text);
          }
        }
      } else if (ts.isCallExpression(node)) {
        // Ignore lazy try/catch-guarded require() fallbacks (e.g. cardColors.ts -> ./storage)
        let ancestor: ts.Node | undefined = node.parent;
        let insideTryBlock = false;
        while (ancestor) {
          if (ts.isTryStatement(ancestor)) {
            insideTryBlock = true;
            break;
          }
          ancestor = ancestor.parent;
        }
        const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require';
        const isDynImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
        if (
          !insideTryBlock &&
          (isRequire || isDynImport) &&
          node.arguments.length >= 1 &&
          ts.isStringLiteral(node.arguments[0])
        ) {
          specs.push(node.arguments[0].text);
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sf);
    return specs;
  };

  const findForbiddenImportChains = (entryRelPath: string): string[] => {
    const startAbs = path.join(REPO_ROOT, entryRelPath);
    const visited = new Set<string>();
    const violations: string[] = [];
    const queue: { file: string; chain: string[] }[] = [{ file: startAbs, chain: [entryRelPath] }];

    while (queue.length > 0) {
      const { file, chain } = queue.shift()!;
      if (visited.has(file)) continue;
      visited.add(file);

      for (const spec of extractValueImports(file)) {
        if (FORBIDDEN_SPECIFIER_RE.test(spec)) {
          violations.push([...chain, spec].join(' -> '));
          continue;
        }
        const resolved = resolveLocalModule(file, spec);
        if (resolved && !visited.has(resolved)) {
          queue.push({ file: resolved, chain: [...chain, path.relative(REPO_ROOT, resolved)] });
        }
      }
    }
    return violations;
  };

  it('src/adventure/engine/replay.ts and src/analytics/posthogBreakdown.ts have ZERO transitive value imports of react-native, react-native-mmkv, or expo-*', () => {
    const replayViolations = findForbiddenImportChains('src/adventure/engine/replay.ts');
    const breakdownViolations = findForbiddenImportChains('src/analytics/posthogBreakdown.ts');
    expect(replayViolations).toEqual([]);
    expect(breakdownViolations).toEqual([]);
  });

  it('evaluates replay.ts and posthogBreakdown.ts cleanly in pure Node (tsx) with zero RN mocks or NODE_OPTIONS stubs', () => {
    const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
    delete cleanEnv.NODE_OPTIONS;
    delete cleanEnv.JEST_WORKER_ID;

    const stdout = execFileSync(
      'npx',
      [
        'tsx',
        '-e',
        [
          "import * as replay from './src/adventure/engine/replay';",
          "import * as breakdown from './src/analytics/posthogBreakdown';",
          "if (typeof replay.replayFight !== 'function' || typeof replay.FightRecorder !== 'function') throw new Error('missing replay exports');",
          "if (typeof breakdown.replayAndAttributeFight !== 'function') throw new Error('missing breakdown exports');",
          "console.log('PURE_NODE_IMPORT_OK');",
        ].join(' '),
      ],
      {
        cwd: REPO_ROOT,
        env: cleanEnv,
        encoding: 'utf8',
        timeout: 30000,
      }
    );

    expect(stdout).toContain('PURE_NODE_IMPORT_OK');
  });
});

// ─── Suite 6: Historical Gap #1 — Challenge Feasibility, Anti-Repeat & bigHit Breakdown ─

describe('PBT 3.0 — 6. Historical Gap #1: Summit & Adventure Challenge Feasibility & Breakdown Honesty', () => {
  it('generateSpireChallenges enforces weapon/evo/hazard feasibility, anti-repeat variety, and empty final boss', () => {
    const ALL_CHALLENGE_KINDS = [
      'explosions',
      'rainbows',
      'comboReach',
      'bonusCards',
      'bigHit',
      'evolutions',
      'defuseTraps',
      'allDiffSets',
      'diffNumberSets',
      'sameColorSets',
      'purityChain',
      'fullHearts',
      'noMistakes',
      'timeLeft',
      'noGrace',
      'streak',
      'hintsLeft',
    ] as const;

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 6 }),
        fc.constantFrom<'skirmish' | 'elite' | 'boss'>('skirmish', 'elite', 'boss'),
        fc.boolean(),
        arbWeaponLoadout(1, 6),
        fc.boolean(),
        fc.subarray([...ALL_CHALLENGE_KINDS], { minLength: 0, maxLength: 2 }),
        (seed, fighter, act, row, kind, endless, weapons, allowEvos, lastChallengeKinds) => {
          const baseRun = createSpireRun(fighter, 0, seed);
          const weaponIds = weapons.map(w => w.id);
          const weaponLevels: Record<string, number> = Object.fromEntries(
            weapons.map(w => [w.id, w.level])
          );
          const equippedEvolutions: Record<string, string> = {};
          const unlockedEvolutions: string[] = [];
          if (allowEvos) {
            for (const wid of weaponIds) {
              const first = WEAPON_EVOLUTIONS.find(e => e.weaponId === wid);
              if (first) {
                equippedEvolutions[wid] = first.id;
                unlockedEvolutions.push(first.id);
              }
            }
          }

          const run: SpireRun = {
            ...baseRun,
            act,
            endless: act > FINAL_SUMMIT_ACT ? true : endless,
            weapons: weaponIds,
            weaponLevels,
            equippedEvolutions,
            unlockedEvolutions,
            lastChallengeKinds: [...lastChallengeKinds],
          };

          const enc = generateSpireEncounter({
            act,
            row: kind === 'boss' ? 8 : row,
            kind,
            ascension: 0,
            rng: createRng(seed ^ 0x13579b),
            id: `ch-a${act}-r${row}-${kind}`,
          });

          const challenges = generateSpireChallenges(run, enc, createRng(seed ^ 0x2468ac));

          if (kind === 'boss' && act === FINAL_SUMMIT_ACT && !run.endless) {
            expect(challenges).toEqual([]);
            return;
          }

          expect(challenges).toHaveLength(2);
          expect(challenges[0].challenge.kind).not.toBe(challenges[1].challenge.kind);

          const builds = buildSpireWeaponBuilds({ weaponLevels });
          const hasExplosiveWeapon = weaponIds.some(id => {
            const w = getArmoryWeapon(id, builds);
            return Boolean(w && weaponCanTriggerExplosions(w));
          });
          const hasEquippedEvo = Object.keys(spireEquippedEvolutions(run)).length > 0;
          const hasTraps = Boolean(enc.hazards?.snares || enc.hazards?.timeBombs);

          for (const ch of challenges) {
            expect(ch.text).toBeTruthy();
            expect(ch.text).not.toMatch(/\bundefined\b|\bNaN\b/);
            if (ch.challenge.kind === 'explosions') {
              expect(hasExplosiveWeapon).toBe(true);
            }
            if (ch.challenge.kind === 'evolutions') {
              expect(hasEquippedEvo).toBe(true);
            }
            if (ch.challenge.kind === 'defuseTraps') {
              expect(hasTraps).toBe(true);
            }
            // Anti-repeat: neither picked kind repeats the immediately preceding battle's <= 2 kinds
            if (lastChallengeKinds.length <= 2) {
              expect(lastChallengeKinds).not.toContain(ch.challenge.kind);
            }
          }
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  it('explainStarBreakdown & evaluateChallenge handle every ChallengeDef cleanly (bigHit reports damage, never NaN/undefined)', () => {
    const ALL_CHALLENGE_DEFS: readonly ChallengeDef[] = [
      { kind: 'noMistakes' },
      { kind: 'fullHearts' },
      { kind: 'movesLeft', n: 3 },
      { kind: 'timeLeft', n: 20 },
      { kind: 'rainbows', n: 2 },
      { kind: 'streak', n: 4 },
      { kind: 'noGrace' },
      { kind: 'hintsLeft', n: 1 },
      { kind: 'useHints', n: 2 },
      { kind: 'graceSaves', n: 1 },
      { kind: 'evolutions', n: 1 },
      { kind: 'defuseTraps', n: 2 },
      { kind: 'comboReach', n: 3 },
      { kind: 'bonusCards', n: 3 },
      { kind: 'explosions', n: 2 },
      { kind: 'purityChain', n: 2 },
      { kind: 'bigHit', n: 50 },
      { kind: 'surgeSets', n: 2 },
      { kind: 'colorSets', color: 'red', n: 2 },
      { kind: 'shapeSets', shape: 'oval', n: 2, consecutive: false },
      { kind: 'shapeSets', shape: 'diamond', n: 2, consecutive: true },
      { kind: 'sameColorSets', n: 2 },
      { kind: 'diffNumberSets', n: 2 },
      { kind: 'allDiffSets', n: 2 },
      { kind: 'pinatas', n: 2 },
    ];

    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_CHALLENGE_DEFS),
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 120 }),
        fc.integer({ min: 0, max: 6 }),
        fc.boolean(),
        (challenge, stars, biggestHit, maxStreak, defeated) => {
          const baseLevel = getLevel('1-5');
          const level: LevelDef = { ...baseLevel, challenge };
          const baseRun = startPbtFight({ level, seed: 7 });
          const run: RunState = {
            ...baseRun,
            status: defeated ? 'won' : stars > 0 ? 'won' : 'lost',
            endReason: defeated ? 'defeated' : stars > 0 ? 'survived' : 'hearts',
            biggestHit,
            totalDamage: Math.max(baseRun.totalDamage, biggestHit),
            roundStats: {
              ...baseRun.roundStats,
              maxStreak,
              damageReceived: defeated && stars === 3 ? 0 : 1,
            },
          };

          const prog = evaluateChallenge(run, challenge);
          expect(prog.text).not.toMatch(/\bNaN\b|\bundefined\b/);
          if (challenge.kind === 'bigHit') {
            expect(prog.met).toBe(biggestHit >= challenge.n);
            expect(prog.text).toContain(String(biggestHit));
          }
          if (challenge.kind === 'streak') {
            expect(prog.met).toBe(maxStreak >= challenge.n);
          }

          const rows = explainStarBreakdown(level, run, stars);
          expect(rows).toHaveLength(3);
          for (const row of rows) {
            expect(row.goal).toBeTruthy();
            expect(row.reason).toBeTruthy();
            expect(row.goal).not.toMatch(/\bNaN\b|\bundefined\b/);
            expect(row.reason).not.toMatch(/\bNaN\b|\bundefined\b/);
          }
          if (challenge.kind === 'bigHit') {
            // Regression check for BUG-ENG-26: bigHit must cite "Best hit <biggestHit>", never "<count>/<n> done!"
            expect(rows[2].reason).not.toMatch(/\/50 done/);
            if (defeated && stars >= 3 && biggestHit >= challenge.n) {
              expect(rows[2].reason).toContain(`Best hit ${biggestHit}`);
            } else if (biggestHit < challenge.n) {
              expect(rows[2].reason).toContain(`Best hit ${biggestHit}`);
            }
          }
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });
});

// ─── Suite 7: Historical Gap #2 — Save Hydration, Prototype Immunity & Skill Economy ─

describe('PBT 3.0 — 7. Historical Gap #2: Save Hydration, Prototype Immunity, Backup Share & Skill Economy', () => {
  const PROTO_KEYS = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty'] as const;

  it('survives hostile JSON & Object.prototype keys with zero crashes/function leaks and idempotent hydration', () => {
    for (const key of PROTO_KEYS) {
      const norm = normalizeFighterName(key);
      expect(typeof norm).toBe('string');
      expect(typeof getArmoryWeapon(key)).not.toBe('function');
      expect(getArmoryWeapon(key)).toBeUndefined();
      expect(typeof getWeaponEvolution(key)).not.toBe('function');
      expect(getWeaponEvolution(key)).toBeUndefined();
      expect(typeof resolveLegacyWeapon(key)).not.toBe('function');
      expect(resolveLegacyWeapon(key)).toEqual({ id: key, tier: 0 });
    }

    const arbHostileRaw = fc.oneof(
      fc.constant(null),
      fc.constant(undefined),
      fc.constant([]),
      fc.constant('corrupt'),
      fc.constant(42),
      fc.record({
        version: fc.constantFrom(1, 2, '2', NaN, null),
        coins: fc.constantFrom(-50, NaN, Infinity, '999', 150, null),
        selectedFighter: fc.constantFrom(...PROTO_KEYS, 'Orange Tabby', 'Badger', '', 123),
        unlockedFighters: fc.constantFrom([...PROTO_KEYS], 'not-array', ['Orange Tabby', 'Badger']),
        stars: fc.constantFrom(
          { '1-1': 5, '1-2': -3, '1-3': NaN, __proto__: 3, toString: 2 },
          'corrupt',
          { '1-1': 3 }
        ),
        charms: fc.constantFrom([...PROTO_KEYS, 'blast-powder'], null, [123, 'blast-powder']),
        armory: fc.constantFrom([...PROTO_KEYS, 'blast-powder'], 42),
        skillNodes: fc.constantFrom(
          { 'Orange Tabby': ['__proto__', 'toString', 'tabby-0-1', 'tabby-0-99'] },
          null
        ),
        upgrades: fc.constantFrom({ heavy_hitter: NaN, __proto__: 99, charm_belt: '2' }, null),
      })
    );

    fc.assert(
      fc.property(arbHostileRaw, raw => {
        const s1 = hydrateAdventureSave(raw);
        if (s1 === null) return; // null is valid rejection for unparseable / future-schema payloads
        expect(Number.isFinite(s1.coins)).toBe(true);
        expect(s1.coins).toBeGreaterThanOrEqual(0);
        expect(s1.unlockedFighters).toContain(s1.selectedFighter);
        for (const [lvlId, st] of Object.entries(s1.stars)) {
          expect(Number.isInteger(st)).toBe(true);
          expect(st).toBeGreaterThanOrEqual(0);
          expect(st).toBeLessThanOrEqual(3);
          expect(typeof lvlId).toBe('string');
        }
        for (const [fighter, nodes] of Object.entries(s1.skillNodes)) {
          const spent = fighterStarsSpent(s1, fighter as CharacterName);
          expect(spent).toBeLessThanOrEqual(ACTIVE_TREE_CAP);
          for (let i = 0; i < nodes.length; i++) {
            expect(exclusiveConflictFor(nodes.slice(0, i), nodes[i])).toBeUndefined();
          }
        }
        // Idempotence across JSON round-trip
        const s2 = hydrateAdventureSave(JSON.parse(JSON.stringify(s1)));
        expect(s2).toEqual(s1);
      }),
      pbtParams({ numRuns: 40 })
    );
  });

  it('encodeFullSaveBackup/decodeFullSaveBackup round-trips cleanly and strictly rejects corrupted non-null spireRun', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, fc.boolean(), (seed, fighter, includeSpire) => {
        const save = createNewSave();
        save.coins = (seed % 5000) + 10;
        save.stars['1-1'] = 3;
        save.selectedFighter = fighter;
        if (!save.unlockedFighters.includes(fighter)) {
          save.unlockedFighters = [...save.unlockedFighters, fighter];
        }
        const meta = createInitialSpireMeta();
        const spireRun = includeSpire ? createSpireRun(fighter, seed % 5, seed) : null;

        const code = encodeFullSaveBackup(save, meta, spireRun);
        const decoded = decodeFullSaveBackup(code);
        expect(decoded.ok).toBe(true);
        if (decoded.ok) {
          expect(decoded.adventure.coins).toBe(save.coins);
          expect(decoded.adventure.selectedFighter).toBe(fighter);
          if (spireRun) {
            expect(decoded.spireRun?.id).toBe(spireRun.id);
            expect(decoded.spireRun?.fighter).toBe(spireRun.fighter);
          } else {
            expect(decoded.spireRun).toBeNull();
          }
        }

        // Corrupting a non-null spireRun inside a checksum-valid payload MUST fail (never silently return spireRun: null)
        const corruptPayload = {
          v: 1,
          adventure: save,
          spireMeta: meta,
          spireRun: { version: 1, broken: true, map: 'not-a-map' },
        };
        const b64 = encodeBase64Url(JSON.stringify(corruptPayload));
        const checksum = computeBackupChecksum(b64);
        const corruptCode = `${SAVE_BACKUP_PREFIX}:${checksum}:${b64}`;
        const corruptRes = decodeFullSaveBackup(corruptCode);
        expect(corruptRes.ok).toBe(false);
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('conserves skill-tree stars, enforces ACTIVE_TREE_CAP & exclusiveWith, and keeps hasUnspentStars === exists(canBuyNode)', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        fc.integer({ min: 0, max: 35 }),
        fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 5, maxLength: 20 }),
        (fighter, starBudget, opSeeds) => {
          let save = createNewSave();
          save.selectedFighter = fighter;
          save.unlockedFighters = [fighter];
          // Grant exact starBudget across campaign levels
          let rem = starBudget;
          for (const lvl of LEVELS) {
            if (rem <= 0) break;
            const take = Math.min(3, rem);
            save.stars[lvl.id] = take;
            rem -= take;
          }

          const tree = skillTreeOf(fighter);
          const assertStarEconomy = (s: AdventureSave) => {
            const spent = fighterStarsSpent(s, fighter);
            const avail = availableStars(s, fighter);
            const earned = totalStarsEarned(s);
            expect(spent + avail).toBe(earned);
            expect(spent).toBeLessThanOrEqual(ACTIVE_TREE_CAP);
            expect(avail).toBeGreaterThanOrEqual(0);
            const owned = s.skillNodes[fighter] ?? [];
            for (let i = 0; i < owned.length; i++) {
              expect(exclusiveConflictFor(owned.slice(0, i), owned[i])).toBeUndefined();
            }
            const existsBuyable = s.unlockedFighters.some(f =>
              skillTreeOf(f).some(n => canBuyNode(s, n.id))
            );
            expect(hasUnspentStars(s)).toBe(existsBuyable);
          };

          assertStarEconomy(save);
          for (const op of opSeeds) {
            const buyable = tree.filter(n => canBuyNode(save, n.id));
            const owned = save.skillNodes[fighter] ?? [];
            if (op % 5 === 0 && owned.length > 0) {
              save = refundNode(save, owned[op % owned.length]);
            } else if (buyable.length > 0) {
              save = buyNode(save, buyable[op % buyable.length].id);
            }
            assertStarEconomy(save);
          }

          const refunded = refundFighter(save, fighter);
          expect(fighterStarsSpent(refunded, fighter)).toBe(0);
          assertStarEconomy(refunded);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('clamps applyLevelResult stars, preserves 1-1 replay gear, preserves reorderCharmSlots multiset, and keeps 15-fighter roster parity', () => {
    // 1. Canonical 15-fighter roster parity across core, Co-Op, and skill trees
    const canonicalSet = new Set<string>(CANONICAL_FIGHTER_LIST);
    const coopSet = new Set<string>(COOP_FIGHTER_NAMES);
    const skillTreeSet = new Set<string>(Object.keys(SKILL_TREES));
    expect(canonicalSet.size).toBeGreaterThanOrEqual(15);
    expect(coopSet).toEqual(canonicalSet);
    expect(skillTreeSet).toEqual(canonicalSet);

    // 2. applyLevelResult star clamping, 1-1 replay gear preservation, reorderCharmSlots safety
    const lvl11 = getLevel('1-1');
    fc.assert(
      fc.property(
        fc.constantFrom(-5, 0, 1, 2, 3, 4, 99, NaN, Infinity),
        fc.uniqueArray(fc.constantFrom(...ALL_ARMORY_WEAPON_IDS), { minLength: 0, maxLength: 6 }),
        fc.constantFrom(-3, 0, 1, 2, 5, 99, NaN, Infinity, -Infinity),
        fc.constantFrom(-3, 0, 1, 2, 5, 99, NaN, Infinity, -Infinity),
        (rawStars, charms, fromIdx, toIdx) => {
          const base = createNewSave();
          const res = applyLevelResult(base, lvl11, rawStars, 25);
          const storedStars = res.save.stars['1-1'] ?? 0;
          expect(Number.isInteger(storedStars)).toBe(true);
          expect(storedStars).toBeGreaterThanOrEqual(0);
          expect(storedStars).toBeLessThanOrEqual(3);

          // Once 1-1 has >= 1 star, replaying 1-1 must NEVER strip player gear (isBareTutorialRun === false)
          if (storedStars >= 1) {
            expect(isBareTutorialRun(lvl11, res.save)).toBe(false);
          }

          // reorderCharmSlots with arbitrary/NaN/OOB indices preserves exact weapon multiset & length
          const saveWithCharms: AdventureSave = {
            ...res.save,
            stars: { ...res.save.stars, '1-10': 3, '2-10': 3 },
            upgrades: { ...res.save.upgrades, charm_belt: 1 },
            armory: [...charms],
            charms: [...charms],
          };
          const reordered = reorderCharmSlots(saveWithCharms, fromIdx, toIdx);
          expect(reordered.charms).toHaveLength(charms.length);
          expect([...reordered.charms].sort()).toEqual([...charms].sort());
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });
});

// ─── Suite 8: Historical Gap #3 — Victory Callout, Wildcard Prediction & Growth Honesty ─

describe('PBT 3.0 — 8. Historical Gap #3: Victory Callout, Wildcard predictThirdCard, Parry & Growth Predictor Honesty', () => {
  it('resolveVictoryCallout never contradicts earned stars or damageReceived', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<number | null>(null, 0, 1, 2, 3),
        fc.constantFrom<RunState['endReason']>('defeated', 'survived', 'hearts', null),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 4 }),
        fc.boolean(),
        fc.constantFrom<number | null>(null, 0, 1, 2, 5),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (stars, endReason, damageReceived, mistakes, hasHearts, heartsLeft, isBoss, isElite, practice, newBest) => {
          const out = resolveVictoryCallout({
            stars,
            endReason,
            damageReceived,
            mistakes,
            hasHearts,
            heartsLeft,
            isBoss,
            isElite,
            practice,
            newBest,
          });
          const fullText = `${out.headline} ${out.eyebrow} ${out.rankSeal?.label ?? ''}`;
          expect(fullText).not.toMatch(/\bNaN\b|\bundefined\b/);

          if (practice) {
            expect(out.headline).toBe('PRACTICE OVER');
            return;
          }
          if (stars === 0 || endReason === 'hearts') {
            expect(out.headline).toBe('DEFEATED');
            return;
          }
          if (stars === 1) {
            expect(out.headline).toBe('NICE JOB!');
            expect(`${out.headline} ${out.eyebrow}`).not.toMatch(/flawless|vanquished/i);
          }
          if (stars === 2) {
            expect(out.headline).toBe('GREAT WORK!');
            expect(`${out.headline} ${out.eyebrow}`).not.toMatch(/flawless/i);
          }
          if (damageReceived > 0) {
            expect(fullText).not.toMatch(/flawless|untouched|no hearts lost/i);
          }
          if (stars === 3 && damageReceived <= 0) {
            expect(out.headline).toBe('FLAWLESS VICTORY!');
          }
        }
      ),
      pbtParams({ numRuns: 80 })
    );
  });

  it('predictThirdCard.existsOnBoard matches exact existential Set oracle (including Wildcards) and evaluateTripleTraits catches every invalid triple', () => {
    const arbCard = (id: string): fc.Arbitrary<Card> =>
      fc.record({
        id: fc.constant(id),
        shape: fc.constantFrom<Shape>('oval', 'squiggle', 'diamond'),
        color: fc.constantFrom<Color>('red', 'green', 'purple'),
        number: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
        shading: fc.constantFrom<'solid' | 'striped' | 'open'>('solid', 'striped', 'open'),
        background: fc.constantFrom<'white' | 'beige' | 'charcoal'>('white', 'beige', 'charcoal'),
        selected: fc.constant(false),
        isWild: fc.boolean().map(b => (b ? true : undefined)),
      });

    const arbAttrs = fc.constantFrom<AttributeName[]>(
      ['shape', 'color'],
      ['shape', 'color', 'number'],
      ['shape', 'color', 'number', 'shading'],
      ['shape', 'color', 'number', 'shading', 'background']
    );

    fc.assert(
      fc.property(
        arbAttrs,
        fc.tuple(
          arbCard('c0'),
          arbCard('c1'),
          arbCard('c2'),
          arbCard('c3'),
          arbCard('c4'),
          arbCard('c5'),
          arbCard('c6'),
          arbCard('c7')
        ),
        fc.boolean(),
        (attrs, board, colorblind) => {
          const [a, b] = board;
          const pred = predictThirdCard([a, b], attrs, board, colorblind);
          expect(pred).not.toBeNull();
          const oracleExists = board.some(
            c => c.id !== a.id && c.id !== b.id && isValidCombination([a, b, c], attrs).isValid
          );
          expect(pred!.existsOnBoard).toBe(oracleExists);

          // evaluateTripleTraits completeness on triple [board[0], board[1], board[2]]
          const triple = [board[0], board[1], board[2]];
          const valid = isValidCombination(triple, attrs).isValid;
          const pills = evaluateTripleTraits(triple, attrs, colorblind);
          expect(pills).toHaveLength(attrs.length);
          if (!valid) {
            expect(pills.some(p => p.status === 'fail')).toBe(true);
          } else if (!triple.some(c => c.isWild)) {
            expect(pills.every(p => p.status === 'pass')).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  it('parryOnboardingCallout aligns 1:1 with isInPerfectWindow and computeLiveGuidance never crashes on any Adventure or Spire level', () => {
    // 1. parryOnboardingCallout perfect window parity across arbitrary windup timing
    fc.assert(
      fc.property(
        fc.integer({ min: 8000, max: 16000 }),
        fc.integer({ min: 2500, max: 4500 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (windupMs, perfectWindowMs, fracRemaining) => {
          const parry: ParryState = {
            phase: 'windup',
            msLeft: Math.round(windupMs * fracRemaining),
            durationMs: windupMs,
            warned: false,
            stallsUsed: 0,
            parries: 0,
            perfectParries: 0,
            spec: {
              attackName: 'Test Slam',
              icon: 'lorc/sword-clash',
              counter: { kind: 'any' },
              cooldownMs: 10000,
              windupMs,
              perfectWindowMs,
              penalty: 'heart',
            },
          };
          const callout = parryOnboardingCallout(parry, {
            seenWindup: true,
            seenPerfect: false,
            seenCounter: true,
          });
          const inPerfect = isInPerfectWindow(parry);
          if (inPerfect) {
            expect(callout?.key).toBe('parry_first_perfect');
          } else {
            expect(callout).toBeNull();
          }
        }
      ),
      pbtParams({ numRuns: 50 })
    );

    // 2. computeLiveGuidance zero-crash across ALL Adventure levels + randomized Spire skirmish/elite/boss encounters
    for (const lvl of LEVELS) {
      const s = startPbtFight({ level: lvl, seed: 11 });
      const line = computeLiveGuidance(s, { selectedCount: 0, selectedCards: [] });
      if (line) expect(line.message).toBeTruthy();
    }

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.integer({ min: 1, max: 5 }),
        fc.constantFrom<'skirmish' | 'elite' | 'boss'>('skirmish', 'elite', 'boss'),
        (seed, fighter, act, kind) => {
          const spireRun = createSpireRun(fighter, 0, seed);
          const enc = generateSpireEncounter({
            act,
            row: kind === 'boss' ? 8 : 3,
            kind,
            ascension: 0,
            rng: createRng(seed),
            id: `guide-a${act}-${kind}`,
          });
          const lvl = spireEncounterToLevel({ ...spireRun, act }, enc);
          const s = createRun(lvl, spireRunToVirtualSave(spireRun), {
            seed,
            features: new Set(SPIRE_FIGHT_FEATURES),
            overrides: spireRunOverrides(spireRun),
          });
          const line = computeLiveGuidance(s, { selectedCount: 0, selectedCards: [] });
          if (line) expect(line.message).toBeTruthy();
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('setWouldGrow agrees with live growth rules for Set-shaped tests (allCircle, allDiffColor, oneTwoThree, corners, rainbow, Wildcards)', () => {
    const GROWTH_SHAPE_WEAPONS = [
      'growth-seed',    // allCircle
      'catalyst-prism', // rainbow
      'prism-lens',     // allDiffColor (or rainbow/prism)
      'corner-stone',   // corners (check if exists; filter to valid IDs)
      'odd-one-out',    // oneTwoThree / diffNumber
    ].filter(id => ALL_ARMORY_WEAPON_IDS.includes(id));

    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom(...GROWTH_SHAPE_WEAPONS),
        fc.boolean(),
        (seed, weaponId, injectWild) => {
          let s = startPbtFight({
            seed,
            levelId: SANDBOX_LEVEL_ID,
            weapons: [{ id: weaponId, level: 3 }],
          });
          if (injectWild && s.board.length > 0) {
            s = {
              ...s,
              board: s.board.map((c, i) => (i === 0 ? { ...c, isWild: true } : c)),
            };
          }
          const sets = findValidSets(s);
          for (const set of sets.slice(0, 6)) {
            const predicted = setWouldGrow(s, set, s.attributes);
            const beforeStacks = growthStacks(s.growth, weaponId);
            const beforeProgress = s.growth[`${weaponId}#0`]?.progress ?? 0;
            const after = runReducer(s, { type: 'MATCH', cards: set, resolveWeapons: true });
            const afterStacks = growthStacks(after.growth, weaponId);
            const afterProgress = after.growth[`${weaponId}#0`]?.progress ?? 0;
            const actuallyAdvanced = afterStacks > beforeStacks || afterProgress > beforeProgress;
            // For pure Set-test tracks (where every match triggers only on watch.on === 'set' & test),
            // if setWouldGrow returned true, the match MUST advance stacks or progress!
            if (predicted) {
              expect(actuallyAdvanced).toBe(true);
            }
          }
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });
});

// ─── Suite 9: Historical Gap #4 — Summit Shop Preservation, Maxed-Belt Events & Elite Swaps ─

describe('PBT 3.0 — 9. Historical Gap #4: Summit Shop Offer Preservation, Maxed-Belt Events & Elite Swaps', () => {
  it('preserves unheld standalone Lv 2–4 shop weapon offers across reconciliation/buy/forge/sell/lock and blocks locking maxed Lv 5 weapons', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.integer({ min: 2, max: 4 }),
        (seed, fighter, standaloneLevel) => {
          const base = createSpireRun(fighter, 0, seed);
          const heldWeapon = base.weapons[0];
          const secondHeld = ALL_ARMORY_WEAPON_IDS.find(id => id !== heldWeapon)!;
          const unheldOfferWeapon = ALL_ARMORY_WEAPON_IDS.find(
            id => id !== heldWeapon && id !== secondHeld
          )!;

          const shop: SpireShopState = {
            weapons: [
              {
                weaponId: unheldOfferWeapon,
                level: standaloneLevel,
                price: 90,
                isUpgradeOffer: false,
                sold: false,
                locked: false,
              },
              {
                weaponId: heldWeapon,
                level: MAX_WEAPON_LEVEL,
                price: 120,
                isUpgradeOffer: true,
                sold: false,
                locked: false,
              },
            ],
            upgrades: [{ upgradeId: 'heavy_hitter', price: 45, sold: false, locked: false }],
            evoTome: null,
            healCost: 30,
            healAmount: 2,
            healed: false,
            forgeCost: 40,
            forged: false,
            rerollCost: 25,
            rerolls: 0,
          };

          let run: SpireRun = {
            ...base,
            phase: 'shop',
            coins: 999,
            weapons: [heldWeapon, secondHeld],
            weaponLevels: { [heldWeapon]: MAX_WEAPON_LEVEL, [secondHeld]: 2 },
            shop,
          };

          // 1. reconcileShopOffersWithRun must NOT downgrade unheld standalone Lv 2..4 offer
          run = reconcileShopOffersWithRun(run);
          expect(run.shop!.weapons[0].level).toBe(standaloneLevel);

          // 2. shopToggleLock must BLOCK locking an already-maxed Lv 5 held weapon (index 1)
          const afterTryLockMaxed = shopToggleLock(run, 'weapon', 1);
          expect(afterTryLockMaxed.shop!.weapons[1].locked).toBe(false);

          // 3. Locking standalone offer (index 0), buying upgrade, forging, and selling secondHeld must preserve standalone level >= standaloneLevel
          run = shopToggleLock(run, 'weapon', 0);
          expect(run.shop!.weapons[0].locked).toBe(true);
          run = shopBuyUpgrade(run, 0);
          expect(run.shop!.weapons[0].level).toBe(standaloneLevel);
          run = shopForgeWeapon(run, secondHeld);
          expect(run.shop!.weapons[0].level).toBe(standaloneLevel);
          run = shopSellWeapon(run, secondHeld);
          expect(run.shop!.weapons[0].level).toBe(standaloneLevel);
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('guarantees zero soft-locks across ALL SPIRE_EVENTS x ALL options on empty, partial, and 6xLv5 maxed belts', () => {
    const beltConfigs: readonly ('empty' | 'partial' | 'maxed6')[] = ['empty', 'partial', 'maxed6'];

    for (const ev of SPIRE_EVENTS) {
      for (const opt of ev.options) {
        for (const beltKind of beltConfigs) {
          const base = createSpireRun('Orange Tabby', 0, 12345);
          const weapons =
            beltKind === 'empty'
              ? []
              : beltKind === 'partial'
                ? ALL_ARMORY_WEAPON_IDS.slice(0, 3)
                : ALL_ARMORY_WEAPON_IDS.slice(0, 6);
          const weaponLevels: Record<string, number> = Object.fromEntries(
            weapons.map(id => [id, beltKind === 'maxed6' ? MAX_WEAPON_LEVEL : 2])
          );

          const run: SpireRun = {
            ...base,
            phase: 'event',
            coins: 500,
            hearts: 8,
            maxHearts: 10,
            weapons: [...weapons],
            weaponLevels,
            event: { eventId: ev.id, resolved: false },
          };

          const after = chooseEventOption(run, opt.id);
          if (after.event?.outcomeText) {
            expect(after.event.outcomeText).not.toMatch(/\bundefined\b|\bNaN\b/);
          }
          // Never leave pendingForge with 0 held weapons (soft-lock!)
          if (after.event?.pendingForge) {
            expect(after.weapons.length).toBeGreaterThan(0);
            // resolveEventPendingForge MUST reject unheld weapon IDs
            const unheld = ALL_ARMORY_WEAPON_IDS.find(id => !after.weapons.includes(id))!;
            const rejected = resolveEventPendingForge(after, unheld);
            expect(rejected).toBe(after);
            // Resolving with a held weapon (even Lv 5 -> Starforge!) MUST complete cleanly without undefined/NaN
            const resolved = resolveEventPendingForge(after, after.weapons[0]);
            expect(resolved.event?.pendingForge).toBeFalsy();
            expect(resolved.event?.outcomeText ?? '').not.toMatch(/\bundefined\b|\bNaN\b/);
          }
          if (after.event?.pendingWeaponOptions) {
            expect(after.event.pendingWeaponOptions.length).toBeGreaterThan(0);
          }
          if (after.event?.pendingSkillOptions) {
            expect(after.event.pendingSkillOptions.length).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('prunes orphaned evolutions on 6-weapon Elite claimRewardWeapon swap and never repeats owned/exclusive skills in rollSkillNodeOptions', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, fc.integer({ min: 0, max: 5 }), (seed, fighter, replaceIdx) => {
        const base = createSpireRun(fighter, 0, seed);
        const sixWeapons = ALL_ARMORY_WEAPON_IDS.slice(0, 6);
        const newWeapon = ALL_ARMORY_WEAPON_IDS[6];
        const droppedWeapon = sixWeapons[replaceIdx];
        const droppedEvo = WEAPON_EVOLUTIONS.find(e => e.weaponId === droppedWeapon)!;
        const keptEvo = WEAPON_EVOLUTIONS.find(e => e.weaponId === sixWeapons[(replaceIdx + 1) % 6])!;

        const run: SpireRun = {
          ...base,
          phase: 'reward',
          weapons: [...sixWeapons],
          weaponLevels: Object.fromEntries(sixWeapons.map(id => [id, 2])),
          reward: {
            nodeKind: 'elite',
            foeName: 'Test Elite',
            coinsEarned: 50,
            parryBonusCoins: 0,
            dpm: 100,
            biggestHit: 50,
            parries: 0,
            perfectParries: 0,
            weaponOptions: [{ weaponId: newWeapon, level: 2 }],
            weaponClaimed: false,
            weaponRerolled: false,
            skillOptions: [],
            skillClaimed: true,
            evolutionOptions: [droppedEvo.id, keptEvo.id],
            evolutionClaimed: false,
            isActBoss: false,
          },
        };

        const afterSwap = claimRewardWeapon(run, 0, droppedWeapon);
        expect(afterSwap.weapons).toHaveLength(6);
        expect(afterSwap.weapons).toContain(newWeapon);
        expect(afterSwap.weapons).not.toContain(droppedWeapon);
        for (const evoId of afterSwap.reward?.evolutionOptions ?? []) {
          const def = getWeaponEvolution(evoId);
          expect(def).toBeDefined();
          expect(afterSwap.weapons).toContain(def!.weaponId);
        }

        // rollSkillNodeOptions never returns owned nodes or exclusiveWith conflicts
        const tree = skillTreeOf(fighter).filter(n => !n.scalingPassiveId);
        const ownedSample = tree.slice(0, 4).reduce<string[]>((acc, n) => {
          if (!exclusiveConflictFor(acc, n.id)) acc.push(n.id);
          return acc;
        }, []);
        const rolled = rollSkillNodeOptions({ fighter, skillNodes: ownedSample }, createRng(seed), 3);
        expect(new Set(rolled).size).toBe(rolled.length);
        for (const id of rolled) {
          expect(ownedSample).not.toContain(id);
          expect(exclusiveConflictFor(ownedSample, id)).toBeUndefined();
        }
      }),
      pbtParams({ numRuns: 25 })
    );
  });
});

// ─── Suite 10: Historical Gap #5 — PostHog Folding, Highlight Bounds, CopyBuild & Prism ─

describe('PBT 3.0 — 10. Historical Gap #5: PostHog Folding, Highlight Bounds, CopyBuild & Prism Rejection', () => {
  it('filterFightEvents is permutation-invariant with exact ledger conservation, latest rating wins, fun_tags=[] clears bug_in_game, and "false"/"0" stay false', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 1, max: 6 }),
        fc.boolean(),
        (seed, fightCount, clearBugTag) => {
          const events: Record<string, unknown>[] = [];
          for (let i = 0; i < fightCount; i++) {
            const fightId = `f-${seed}-${i}`;
            const t0 = 1_750_000_000_000 + i * 60_000;
            events.push({
              event: 'fight_ended',
              distinct_id: `player-${seed}`,
              timestamp: new Date(t0).toISOString(),
              properties: {
                fight_id: fightId,
                mode: 'adventure',
                env: 'prod',
                app_version: '9.9.9',
                level_id: '2-1',
                fighter: 'Orange Tabby',
                outcome: 'won',
                sets: 8,
                mistakes: 0,
                damage: 500 + i * 10,
                duration_ms: 45_000,
                practice: 'false',
                close_call: '0',
                tailwindActive: 'false',
                fun_rating: 'down',
                fun_tags: ['bug_in_game'],
              },
            });
            // Older retrospective rating
            events.push({
              event: 'fight_rated',
              distinct_id: `player-${seed}`,
              timestamp: new Date(t0 + 5_000).toISOString(),
              properties: {
                fight_id: fightId,
                fun_rating: 'down',
                fun_tags: ['bug_in_game'],
              },
            });
            // Newer retrospective rating (explicitly clears bug_in_game when clearBugTag === true)
            events.push({
              event: 'fight_rated',
              distinct_id: `player-${seed}`,
              timestamp: new Date(t0 + 15_000).toISOString(),
              properties: {
                fight_id: fightId,
                fun_rating: clearBugTag ? 'up' : 'down',
                fun_tags: clearBugTag ? [] : ['too_hard'],
              },
            });
          }

          // Deterministic Fisher-Yates shuffle + reversed order
          const rng = createRng(seed);
          const shuffled = [...events];
          for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(rng.next() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
          }
          const reversed = [...events].reverse();

          const opts = {
            mode: 'adventure' as const,
            minVersion: '0.0.1',
            soloTester: true,
            includeDev: false,
            excludeBugTagged: true,
          };
          const resAsc = filterFightEvents(events, opts);
          const resDesc = filterFightEvents(reversed, opts);
          const resShuf = filterFightEvents(shuffled, opts);

          const canonicalize = (r: ReturnType<typeof filterFightEvents>) =>
            r.fights
              .map(f => ({
                fightId: f.fightId,
                funRating: f.funRating,
                funTags: [...f.funTags].sort(),
              }))
              .sort((a, b) => a.fightId.localeCompare(b.fightId));

          expect(canonicalize(resDesc)).toEqual(canonicalize(resAsc));
          expect(canonicalize(resShuf)).toEqual(canonicalize(resAsc));

          // Latest rating wins & explicit fun_tags: [] cleared prior bug_in_game -> all fights kept!
          expect(resAsc.fights).toHaveLength(fightCount);
          for (const f of resAsc.fights) {
            expect(f.funRating).toBe(clearBugTag ? 'up' : 'down');
            expect(f.funTags).not.toContain('bug_in_game');
          }

          // Exact fight-ended ledger conservation & permutation invariance of audit across all orderings
          expect(resDesc.audit).toEqual(resAsc.audit);
          expect(resShuf.audit).toEqual(resAsc.audit);
          for (const r of [resAsc, resDesc, resShuf]) {
            const a = r.audit;
            const fightEndedTotal =
              a.kept +
              a.deduped +
              a.droppedByVersion +
              a.droppedByEnv +
              a.droppedByMode +
              a.droppedByPractice +
              (a.droppedByTailwind ?? 0) +
              a.droppedByE2eBot +
              a.droppedByBug +
              a.droppedByShort +
              a.droppedByCoached;
            expect(fightEndedTotal).toBe(fightCount);
            expect(a.ratedFolds).toBe(fightCount);
            expect(a.totalRaw).toBe(events.length);
          }

          // normalizePostHogLikeEvent never coerces "false" / "0" strings to true
          const norm = normalizePostHogLikeEvent(events[0]);
          expect(norm).not.toBeNull();
          expect(norm!.practice).toBe(false);
          expect(norm!.closeCall).toBe(false);
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });

  it('synthesizeHighlightSnapshot stays strictly in-bounds on 6/9-card boards and resets foeHpBefore on wave transitions', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom(6, 9, 12),
        (seed, boardSize) => {
          // Multi-wave level with forced small boardSize
          const baseLevel = getLevel('3-3');
          const tinyFoes = baseLevel.foes.slice(0, 2).map(f => ({ ...f, hp: 10 }));
          const level: LevelDef = {
            ...baseLevel,
            rules: { ...baseLevel.rules, boardSize },
            foes: tinyFoes,
          };
          let s = startPbtFight({ seed, level, weapons: ['blast-powder'] });
          for (let i = 0; i < 10 && s.status !== 'won' && s.status !== 'lost'; i++) {
            if (s.status === 'intermission') {
              s = runReducer(s, { type: 'NEXT_WAVE' });
              continue;
            }
            const sets = findValidSets(s);
            if (sets.length === 0) break;
            s = runReducer(s, { type: 'MATCH', cards: sets[0], resolveWeapons: true });
            if (s.status === 'playing' && s.replacing.length > 0) {
              s = runReducer(s, { type: 'REPLACE', ids: [...s.replacing] });
            }
          }

          const replayData = fightReplayOf(s);
          for (let idx = 0; idx < replayData.log.length; idx++) {
            const snap = synthesizeHighlightSnapshot(replayData, idx, s.weapons);
            expect(snap).not.toBeNull();
            expect(snap!.boardAfter.length).toBeGreaterThanOrEqual(6);
            expect(snap!.boardAfter.every(Boolean)).toBe(true);
            for (const ev of snap!.events) {
              for (const slot of ev.slots ?? []) {
                expect(slot).toBeGreaterThanOrEqual(0);
                expect(slot).toBeLessThan(snap!.boardBefore.length);
              }
            }
            const entry = replayData.log[idx];
            const prevEntry = idx > 0 ? replayData.log[idx - 1] : null;
            if (entry.wave > 0 && (!prevEntry || prevEntry.wave !== entry.wave)) {
              expect(snap!.foeHpBefore).toBe(entry.foeMaxHp);
            }
          }
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });

  it('applyCopiedBuild never wipes existing non-empty charms or fighter skillNodes when copied build items are unowned', () => {
    fc.assert(
      fc.property(arbFighterName, arbWeaponLoadout(1, 3), (fighter, existingWeapons) => {
        const save = createNewSave();
        save.selectedFighter = fighter;
        save.unlockedFighters = [fighter];
        const existingIds = existingWeapons.map(w => w.id);
        save.armory = [...existingIds];
        save.charms = [...existingIds];
        const tree = skillTreeOf(fighter);
        const rootNode = tree.find(n => n.roots.length > 0);
        if (rootNode) {
          save.stars['1-1'] = 3;
          save.skillNodes = { [fighter]: [rootNode.id] };
        }

        // Request weapons and skills that the player does NOT own / cannot buy
        const unownedWeapons = ALL_ARMORY_WEAPON_IDS.filter(id => !existingIds.includes(id)).slice(0, 3);
        const deepUnbuyableNode = tree.find(n => n.roots.length === 0 && n.id !== rootNode?.id);
        const targetBuild: SocialBuildSnapshot = {
          fighter,
          weapons: unownedWeapons.map(id => ({ id, level: 3 })),
          skillNodes: deepUnbuyableNode ? [deepUnbuyableNode.id] : [],
        };

        const res = applyCopiedBuild(save, targetBuild);
        expect(res.save.charms.length).toBeGreaterThan(0);
        expect(res.save.charms).toEqual(existingIds);
        if (rootNode) {
          expect(res.save.skillNodes[fighter]).toEqual([rootNode.id]);
        }
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  it('Prism playSelectedSet/scoreSet rejects duplicate/OOB indices and handsLeft<=0, discardSelected conserves cards, lastSetIndices stays in-bounds, and no-op stamps preserve spells', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: -2, max: 14 }),
        fc.integer({ min: -2, max: 14 }),
        (seed, idxA, idxB) => {
          const run: PrismRun = selectBlind(createPrismRun({ seed: String(seed) }));
          expect(run.phase).toBe('playing');

          // 1. Duplicate index triple [0, 0, 0] or OOB index triple MUST be rejected cleanly
          const dupIdx = Math.max(0, Math.min(run.board.length - 1, Math.abs(idxA) % run.board.length));
          const dupRun: PrismRun = { ...run, selectedIndices: [dupIdx, dupIdx, dupIdx] };
          const afterDup = playSelectedSet(dupRun);
          expect(afterDup.blindScore).toBe(run.blindScore);
          expect(afterDup.handsLeft).toBe(run.handsLeft);
          expect(afterDup.board).toEqual(run.board);

          const scoreDup = scoreSet(run, [dupIdx, dupIdx, dupIdx]);
          expect(scoreDup).toBeNull();

          const oobRun: PrismRun = { ...run, selectedIndices: [-1, 0, run.board.length + 3] };
          const afterOob = playSelectedSet(oobRun);
          expect(afterOob.blindScore).toBe(run.blindScore);
          expect(afterOob.handsLeft).toBe(run.handsLeft);

          // 2. handsLeft <= 0 MUST reject playSelectedSet even on a valid triple
          const zeroHandsRun: PrismRun = { ...run, handsLeft: 0, selectedIndices: [0, 1, 2] };
          const afterZero = playSelectedSet(zeroHandsRun);
          expect(afterZero.blindScore).toBe(run.blindScore);
          expect(afterZero.handsLeft).toBe(0);

          // 3. discardSelected with duplicate/OOB indices NEVER inflates total card count
          const totalCardsBefore = run.drawPile.length + run.board.length + run.discardPile.length;
          const afterDiscard = discardSelected({ ...run, selectedIndices: [dupIdx, dupIdx, idxB] });
          const totalCardsAfter =
            afterDiscard.drawPile.length + afterDiscard.board.length + afterDiscard.discardPile.length;
          expect(totalCardsAfter).toBeLessThanOrEqual(totalCardsBefore);

          // 4. prune compaction keeps lastSetIndices strictly within [0, board.length - 1]
          const withPrune: PrismRun = {
            ...run,
            lastSetIndices: [0, 1, run.board.length - 1],
            spells: [{ instanceId: 'sp-prune', spellId: 'prune' }],
          };
          const afterPrune = castSpell(withPrune, 0, withPrune.board[withPrune.board.length - 1].id);
          for (const idx of afterPrune.lastSetIndices) {
            expect(Number.isInteger(idx)).toBe(true);
            expect(idx).toBeGreaterThanOrEqual(0);
            expect(idx).toBeLessThan(afterPrune.board.length);
          }

          // 5. No-op edition stamp (casting wild-stamp on an already-wild card) MUST NOT consume the spell
          const stampedBoard = run.board.map((c, i) => (i === 0 ? { ...c, edition: 'wild' as const } : c));
          const withWildStamp: PrismRun = {
            ...run,
            board: stampedBoard,
            spells: [{ instanceId: 'sp-wild', spellId: 'wild-stamp' }],
          };
          const afterNoopStamp = castSpell(withWildStamp, 0, stampedBoard[0].id);
          expect(afterNoopStamp.spells).toHaveLength(1);
          expect(afterNoopStamp.stats.spellsUsed).toBe(withWildStamp.stats.spellsUsed);
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });
});
