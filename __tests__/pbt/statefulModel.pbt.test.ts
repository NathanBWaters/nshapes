/**
 * PBT 2.0 — Stateful Model-Based Testing (`fc.commands` + `fc.modelRun`),
 * Deep-Freeze Immutability, State-Space Reachability Gate, Pure Determinism
 * & Zero-Wall-Clock Law, Replay / JSON Round-Trip Laws, and Metamorphic Combat Laws.
 */
import * as fc from 'fast-check';
import type { Command } from 'fast-check';
import type { Card, CharacterName } from '@/types';
import type {
  AdventureSave,
  LevelDef,
  RunAction,
  RunState,
  RunStatus,
  WeaponEvolutionPhase,
} from '@/adventure/types';
import {
  FightRecorder,
  buildReplayTimeline,
  replayFight,
  type FightRecording,
} from '@/adventure/engine/replay';
import {
  battleRecord,
  fightReplayOf,
  isBattleRecord,
  isFightReplayData,
  sanitizeBattleRecord,
} from '@/adventure/history';
import { resolveRunReliefOptions } from '@/adventure/data/relief';
import { isPermanentEvolution } from '@/adventure/engine/evolutions';
import {
  ALL_FIGHTER_NAMES,
  ALL_LEVELS,
  PbtCoverageTracker,
  REPRESENTATIVE_LEVEL_IDS,
  SANDBOX_LEVEL_ID,
  SKILL_TREES,
  arbAnyCampaignLevelId,
  arbEvoMapForWeapons,
  arbFighterName,
  arbHeavyHitterTier,
  arbLabTier,
  arbScalingPassiveForFighter,
  arbSeed,
  arbSkillNodesForFighter,
  arbWeaponLoadout,
  assertCoreRunInvariants,
  computeStars,
  createPbtSave,
  createRun,
  deepFreeze,
  findInvalidTriple,
  findValidSets,
  getLevel,
  getWeaponEvolution,
  isGlassCannonNode,
  pbtParams,
  runReducer,
  selectSmartSet,
  startPbtFight,
  type PbtCoverageKey,
  type PbtFightConfig,
  type SmartSetGoal,
  type WeaponLoadoutItem,
} from './harness';

// ─── Shared Helpers & Constants ─────────────────────────────────────────────

const BOARD_MIN = 6;
const BOARD_MAX = 21;

const ALL_SMART_GOALS: readonly SmartSetGoal[] = [
  'any',
  'climb',
  'rainbow',
  'same_color',
  'same_shape',
  'same_number',
  'diff_number',
  'marked',
  'holo',
  'hazard',
  'sticky',
  'evo_charge',
  'single_row',
  'corners',
  'parry_counter',
  'linked',
  'veiled',
  'ember',
] as const;

const arbSmartGoal: fc.Arbitrary<SmartSetGoal> = fc.constantFrom(
  ...(ALL_SMART_GOALS as [SmartSetGoal, ...SmartSetGoal[]])
);

/**
 * Curated campaign level pool guaranteeing timed, untimed, multi-wave, boss,
 * hazard (time bombs & snares), parry, and Shading Surge coverage.
 */
const CAMPAIGN_MODEL_LEVEL_IDS: readonly string[] = [
  SANDBOX_LEVEL_ID, // Untimed immortal sandbox
  '1-5',            // Untimed 3-trait move-limited
  '1-6',            // Untimed move-limited + parry
  '1-9',            // Untimed + time bombs
  '1-10',           // Untimed W1 boss + time bombs + 5 hearts
  '2-1',            // Timed + timing parry
  '2-3',            // Timed + snares hazard
  '2-10',           // Timed W2 boss + shape counter-parry
  '3-1',            // Timed + Shading Surge + color parry
  '3-3',            // Timed + Shading Surge + 3 waves
  '3-4',            // Timed + Shading Surge + 3 waves
  '4-2E',           // Untimed Peaks elite + exact_diff parry
  '4-11',           // Timed 18-card boss + all_different parry
  '5-5',            // Timed 3-wave Hydra finale + Shading Surge + parry
] as const;

const arbCampaignModelLevelId: fc.Arbitrary<string> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.constantFrom(
      ...(CAMPAIGN_MODEL_LEVEL_IDS as [string, ...string[]])
    ),
  },
  {
    weight: 1,
    arbitrary: arbAnyCampaignLevelId,
  }
);

const hasGlassCannonLock = (
  fighter: CharacterName,
  skillNodes: readonly string[] | undefined,
  state: RunState
): boolean => {
  if (!state.features.has('gear') || state.level.rules.noGear || state.maxHearts === null) {
    return false;
  }
  if (!skillNodes || skillNodes.length === 0) return false;
  const owned = new Set(skillNodes);
  return SKILL_TREES[fighter].some(
    node => owned.has(node.id) && (isGlassCannonNode(node) || (node.modifiers?.passiveTuning?.['glass.lockOneHp'] ?? 0) > 0)
  );
};

// ─── Shadow Model & Real System Wrapper for fc.modelRun ─────────────────────

interface ShadowEvoRecord {
  phase: WeaponEvolutionPhase;
  permanent: boolean;
  ascensionTier: number;
  triggersCount: number;
  activeRemainingMs: number;
  cooldownRemainingMs: number;
}

class RunShadowModel {
  status: RunStatus;
  caged: boolean;
  totalDamage: number;
  manualMatches: number;
  elapsedMs: number;
  realElapsedMs: number;
  eventSeq: number;
  wave: number;
  readonly totalWaves: number;
  readonly lockOneHp: boolean;
  canHint: boolean;
  canGrace: boolean;
  canSacrifice: boolean;
  hasVeiled: boolean;
  hasEvos: boolean;
  evoStates: Map<string, ShadowEvoRecord>;

  constructor(initial: RunState, lockOneHp: boolean) {
    this.status = initial.status;
    this.caged = Boolean(initial.caged);
    this.totalDamage = initial.totalDamage;
    this.manualMatches = initial.manualMatches;
    this.elapsedMs = initial.elapsedMs;
    this.realElapsedMs = initial.realElapsedMs;
    this.eventSeq = initial.eventSeq;
    this.wave = initial.wave;
    this.totalWaves = initial.level.foes.length;
    this.lockOneHp = lockOneHp;
    this.canHint = false;
    this.canGrace = false;
    this.canSacrifice = false;
    this.hasVeiled = false;
    this.hasEvos = false;
    this.evoStates = new Map();
    this.syncFlags(initial);
    for (const evo of initial.weaponEvolutions) {
      const def = getWeaponEvolution(evo.evoId);
      const permanent = Boolean(evo.permanent ?? (def ? isPermanentEvolution(def) : true));
      this.evoStates.set(evo.evoId, {
        phase: evo.phase,
        permanent,
        ascensionTier: evo.ascensionTier ?? 0,
        triggersCount: evo.triggersCount,
        activeRemainingMs: evo.activeRemainingMs,
        cooldownRemainingMs: evo.cooldownRemainingMs,
      });
    }
    this.assertStaticStateInvariants(initial, 'init');
  }

  private assertStaticStateInvariants(state: RunState, label: string): void {
    const ctx = `[ShadowModel ${label} (${state.fighter} @ ${state.level.id}, m=${state.matches}, status=${state.status})]`;

    // 1. Board length strictly in [6, 21]
    if (state.board.length < BOARD_MIN || state.board.length > BOARD_MAX) {
      throw new Error(
        `${ctx} board.length=${state.board.length} outside [${BOARD_MIN}, ${BOARD_MAX}]`
      );
    }

    // 2. Glass Cannon 1-HP ceiling
    if (this.lockOneHp) {
      if (state.maxHearts !== 1) {
        throw new Error(`${ctx} glass.lockOneHp violated: maxHearts=${String(state.maxHearts)} !== 1`);
      }
      if (state.hearts !== null && state.hearts > 1) {
        throw new Error(`${ctx} glass.lockOneHp violated: hearts=${state.hearts} > 1`);
      }
    }

    // 3. Wave bounds
    if (state.wave < 0 || state.wave >= this.totalWaves) {
      throw new Error(`${ctx} wave=${state.wave} outside [0, ${this.totalWaves - 1}]`);
    }
  }

  /**
   * Verify all shadow-model monotonicities, terminal immutability, glass ceiling,
   * board bounds, wave progression, and evolution lifecycle state machines, then
   * advance the shadow model to match `next`.
   */
  verifyAndAdvance(prev: RunState, next: RunState, action: RunAction): void {
    const ctx = `[ShadowModel after ${action.type} (${next.fighter} @ ${next.level.id}, m=${next.matches})]`;

    // 1. Terminal immutability
    if (this.status === 'won' || this.status === 'lost') {
      if (next.status !== this.status) {
        throw new Error(`${ctx} Terminal status mutated: ${this.status} -> ${next.status}`);
      }
      if (action.type !== 'REPLACE' && next !== prev) {
        throw new Error(`${ctx} Terminal RunState mutated on ${action.type}`);
      }
    }

    // 2. Monotonicities
    if (next.totalDamage < this.totalDamage) {
      throw new Error(`${ctx} totalDamage regressed: ${this.totalDamage} -> ${next.totalDamage}`);
    }
    if (next.manualMatches < this.manualMatches) {
      throw new Error(`${ctx} manualMatches regressed: ${this.manualMatches} -> ${next.manualMatches}`);
    }
    if (next.elapsedMs < this.elapsedMs) {
      throw new Error(`${ctx} elapsedMs regressed: ${this.elapsedMs} -> ${next.elapsedMs}`);
    }
    if (next.realElapsedMs < this.realElapsedMs) {
      throw new Error(`${ctx} realElapsedMs regressed: ${this.realElapsedMs} -> ${next.realElapsedMs}`);
    }
    if (next.eventSeq < this.eventSeq) {
      throw new Error(`${ctx} eventSeq regressed: ${this.eventSeq} -> ${next.eventSeq}`);
    }
    if (next.wave < this.wave) {
      throw new Error(`${ctx} wave regressed: ${this.wave} -> ${next.wave}`);
    }
    if (action.type === 'NEXT_WAVE' && prev.status === 'intermission') {
      if (next.wave !== this.wave + 1) {
        throw new Error(`${ctx} NEXT_WAVE did not increment wave: ${this.wave} -> ${next.wave}`);
      }
      if (next.status !== 'playing') {
        throw new Error(`${ctx} NEXT_WAVE did not resume playing: status=${next.status}`);
      }
      if (next.setsThisWave !== 0) {
        throw new Error(`${ctx} NEXT_WAVE did not reset setsThisWave: ${next.setsThisWave}`);
      }
    }

    // 3. Static state invariants (board length, glass 1-HP ceiling, wave bounds)
    this.assertStaticStateInvariants(next, action.type);

    // 4. Evolution lifecycle state machine
    for (const evo of next.weaponEvolutions) {
      const def = getWeaponEvolution(evo.evoId);
      const permanent = Boolean(evo.permanent ?? (def ? isPermanentEvolution(def) : true));
      const before = this.evoStates.get(evo.evoId);
      const curTier = evo.ascensionTier ?? 0;

      if (before) {
        if (evo.triggersCount < before.triggersCount) {
          throw new Error(
            `${ctx} evo[${evo.evoId}] triggersCount regressed: ${before.triggersCount} -> ${evo.triggersCount}`
          );
        }
        if (permanent) {
          if (before.phase === 'active' && evo.phase !== 'active') {
            throw new Error(
              `${ctx} permanent evo[${evo.evoId}] reverted from active -> ${evo.phase}`
            );
          }
          if (evo.phase === 'cooldown') {
            throw new Error(`${ctx} permanent evo[${evo.evoId}] entered forbidden cooldown phase`);
          }
          if (curTier < before.ascensionTier) {
            throw new Error(
              `${ctx} permanent evo[${evo.evoId}] ascensionTier regressed: ${before.ascensionTier} -> ${curTier}`
            );
          }
        } else {
          // Non-permanent (1-shot / timed): charging -> active -> cooldown -> charging
          if (before.phase === 'charging' && evo.phase === 'cooldown' && evo.triggersCount <= before.triggersCount) {
            throw new Error(
              `${ctx} 1-shot evo[${evo.evoId}] jumped charging -> cooldown without igniting`
            );
          }
          if (
            before.phase === 'active' &&
            evo.phase === 'charging' &&
            !(action.type === 'TICK' && action.ms >= before.activeRemainingMs)
          ) {
            throw new Error(
              `${ctx} 1-shot evo[${evo.evoId}] jumped active -> charging without cooldown tick (action=${action.type})`
            );
          }
          if (
            before.phase === 'cooldown' &&
            evo.phase === 'active' &&
            action.type !== 'DEV_TRIGGER_EVO'
          ) {
            throw new Error(
              `${ctx} 1-shot evo[${evo.evoId}] jumped cooldown -> active illegally on ${action.type}`
            );
          }
        }
      }

      this.evoStates.set(evo.evoId, {
        phase: evo.phase,
        permanent,
        ascensionTier: curTier,
        triggersCount: evo.triggersCount,
        activeRemainingMs: evo.activeRemainingMs,
        cooldownRemainingMs: evo.cooldownRemainingMs,
      });
    }

    // Advance shadow state
    this.status = next.status;
    this.caged = Boolean(next.caged);
    this.totalDamage = next.totalDamage;
    this.manualMatches = next.manualMatches;
    this.elapsedMs = next.elapsedMs;
    this.realElapsedMs = next.realElapsedMs;
    this.eventSeq = next.eventSeq;
    this.wave = next.wave;
    this.syncFlags(next);
  }

  private syncFlags(state: RunState): void {
    const playing = state.status === 'playing' && !state.caged;
    this.canHint =
      playing &&
      state.features.has('hints') &&
      state.stats.hints > 0 &&
      !state.hintUsedThisSet &&
      (state.hintCooldownMs ?? 0) <= 0;
    const canStamp = state.passives.includes('counterfeit_stamp') && state.passive.stampReady;
    this.canGrace = playing && (state.stats.graces > 0 || canStamp);
    const isTimed = state.timeLeft !== null;
    this.canSacrifice =
      playing &&
      state.hearts !== null &&
      state.hearts > 1 &&
      (isTimed ? (state.sacrificeCooldownMs ?? 0) <= 0 : !state.sacrificeUsedThisWave);
    this.hasVeiled = playing && state.board.some(c => Boolean(c.veiled));
    this.hasEvos = playing && state.weaponEvolutions.length > 0;
  }
}

class RealRunSystem {
  state: RunState;
  readonly tracker?: PbtCoverageTracker;
  readonly dispatched: RunAction[] = [];

  constructor(initial: RunState, tracker?: PbtCoverageTracker) {
    this.state = initial;
    this.tracker = tracker;
    this.tracker?.observeRunStart(initial);
    assertCoreRunInvariants(initial, undefined, { context: 'init' });
  }

  /**
   * Deep-freeze `this.state` BEFORE passing it to `runReducer`, catching ANY
   * in-place mutation of `prevState` immediately, then verify core invariants
   * and update the shadow model & coverage tracker.
   */
  step(
    model: RunShadowModel,
    action: RunAction,
    opts?: { allowNoSet?: boolean }
  ): { prev: RunState; next: RunState } {
    const prev = deepFreeze(this.state);
    this.dispatched.push(action);
    const next = runReducer(prev, action);
    this.state = next;
    this.tracker?.observeTransition(prev, next, action);
    assertCoreRunInvariants(next, prev, {
      allowNoSet: opts?.allowNoSet,
      context: action.type,
    });
    model.verifyAndAdvance(prev, next, action);
    return { prev, next };
  }
}

// ─── 10 Stateful fc.Command Classes ─────────────────────────────────────────

class MatchSetCommand implements Command<RunShadowModel, RealRunSystem> {
  constructor(
    readonly goal: SmartSetGoal,
    readonly pickIndex: number,
    readonly hinted: boolean
  ) {}

  check(m: RunShadowModel): boolean {
    return m.status === 'playing' && !m.caged;
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const effectiveGoal: SmartSetGoal =
      r.state.parry?.phase === 'windup' && this.goal !== 'any'
        ? 'parry_counter'
        : this.goal;
    const picked = selectSmartSet(r.state, effectiveGoal, this.pickIndex);
    if (!picked) return;

    const { next: afterMatch } = r.step(
      m,
      {
        type: 'MATCH',
        cards: picked,
        resolveWeapons: true,
        hinted: this.hinted,
      },
      { allowNoSet: true }
    );

    if (afterMatch.replacing.length > 0) {
      r.step(m, { type: 'REPLACE', ids: [...afterMatch.replacing] });
    }
  }

  toString(): string {
    return `MatchSet(goal=${this.goal}, idx=${this.pickIndex}, hinted=${this.hinted})`;
  }
}

class MatchAndReplaceSplitCommand implements Command<RunShadowModel, RealRunSystem> {
  constructor(
    readonly goal: SmartSetGoal,
    readonly pickIndex: number,
    readonly midTickMs: number
  ) {}

  check(m: RunShadowModel): boolean {
    return m.status === 'playing' && !m.caged;
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const picked = selectSmartSet(r.state, this.goal, this.pickIndex);
    if (!picked) return;

    // 1. MATCH without immediate REPLACE — assert invariants BETWEEN MATCH and REPLACE
    const { next: afterMatch } = r.step(
      m,
      { type: 'MATCH', cards: picked, resolveWeapons: true },
      { allowNoSet: true }
    );

    // Every ID recorded in `replacing` must exist on the board and have zero lingering fire
    const boardIds = new Set(afterMatch.board.map(c => c.id));
    for (const id of afterMatch.replacing) {
      if (!boardIds.has(id)) {
        throw new Error(
          `[MatchReplaceSplit] replacing ID "${id}" missing from board right after MATCH`
        );
      }
    }

    // 2. Optional interleaved TICK while cards are in `replacing` (mirrors live UI animation frame!)
    if (this.midTickMs > 0 && afterMatch.status === 'playing' && afterMatch.replacing.length > 0) {
      r.step(m, { type: 'TICK', ms: this.midTickMs }, { allowNoSet: true });
    }

    // 3. REPLACE all pending IDs and assert full settled invariants (including >= 1 valid Set)
    if (r.state.replacing.length > 0) {
      const toReplace = [...r.state.replacing];
      const { next: afterReplace } = r.step(m, { type: 'REPLACE', ids: toReplace });
      const stillPending = toReplace.filter(id => afterReplace.replacing.includes(id));
      if (stillPending.length > 0) {
        throw new Error(
          `[MatchReplaceSplit] IDs remained in replacing after REPLACE: [${stillPending.join(', ')}]`
        );
      }
    }
  }

  toString(): string {
    return `MatchReplaceSplit(goal=${this.goal}, idx=${this.pickIndex}, midTick=${this.midTickMs}ms)`;
  }
}

class TickCommand implements Command<RunShadowModel, RealRunSystem> {
  constructor(readonly ms: number) {}

  check(m: RunShadowModel): boolean {
    return m.status === 'playing';
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const { prev, next } = r.step(m, { type: 'TICK', ms: this.ms });
    if (!prev.devClockFrozen && prev.status === 'playing') {
      if (next.realElapsedMs !== prev.realElapsedMs + this.ms) {
        throw new Error(
          `[Tick(${this.ms}ms)] realElapsedMs mismatch: expected ${prev.realElapsedMs + this.ms}, got ${next.realElapsedMs}`
        );
      }
    }
  }

  toString(): string {
    return `Tick(${this.ms}ms)`;
  }
}

class MistakeCommand implements Command<RunShadowModel, RealRunSystem> {
  constructor(
    readonly nearMiss: boolean,
    readonly pickIndex: number
  ) {}

  check(m: RunShadowModel): boolean {
    return m.status === 'playing' && !m.caged;
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const triple = findInvalidTriple(r.state, {
      nearMiss: this.nearMiss,
      index: this.pickIndex,
    });
    if (!triple) return;

    const { next: afterInv } = r.step(
      m,
      { type: 'INVALID', cards: triple },
      { allowNoSet: true }
    );
    if (afterInv.replacing.length > 0) {
      r.step(m, { type: 'REPLACE', ids: [...afterInv.replacing] });
    }
  }

  toString(): string {
    return `Mistake(nearMiss=${this.nearMiss}, idx=${this.pickIndex})`;
  }
}

class UseHintCommand implements Command<RunShadowModel, RealRunSystem> {
  check(m: RunShadowModel): boolean {
    return m.canHint;
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const { prev, next } = r.step(m, { type: 'USE_HINT' });
    if (next.stats.hints > prev.stats.hints) {
      throw new Error(
        `[UseHint] hints unexpectedly increased: ${prev.stats.hints} -> ${next.stats.hints}`
      );
    }
    if (!next.hintUsedThisSet) {
      throw new Error('[UseHint] hintUsedThisSet was not set after USE_HINT');
    }
  }

  toString(): string {
    return 'UseHint()';
  }
}

class GraceSaveCommand implements Command<RunShadowModel, RealRunSystem> {
  constructor(readonly pickIndex: number) {}

  check(m: RunShadowModel): boolean {
    return m.canGrace;
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const cards =
      findInvalidTriple(r.state, { nearMiss: true, index: this.pickIndex }) ??
      findValidSets(r.state)[0] ??
      null;
    if (!cards) return;

    const { next: afterGrace } = r.step(
      m,
      { type: 'GRACE_SAVE', cards },
      { allowNoSet: true }
    );
    if (afterGrace.replacing.length > 0) {
      r.step(m, { type: 'REPLACE', ids: [...afterGrace.replacing] });
    }
  }

  toString(): string {
    return `GraceSave(idx=${this.pickIndex})`;
  }
}

class SacrificeCommand implements Command<RunShadowModel, RealRunSystem> {
  constructor(readonly pickIndex: number) {}

  check(m: RunShadowModel): boolean {
    return m.canSacrifice;
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const replacingSet = new Set(r.state.replacing);
    const eligible = r.state.board.filter(c => !replacingSet.has(c.id));
    if (eligible.length === 0) return;

    const start = ((this.pickIndex % eligible.length) + eligible.length) % eligible.length;
    const cardIds: string[] = [];
    for (let k = 0; k < Math.min(3, eligible.length); k++) {
      cardIds.push(eligible[(start + k) % eligible.length].id);
    }

    const { prev, next } = r.step(m, { type: 'SACRIFICE', cardIds });
    if (prev.hearts !== null && next.hearts !== null && !prev.level.rules.sandbox && next.hearts > prev.hearts) {
      throw new Error(`[Sacrifice] hearts increased: ${prev.hearts} -> ${next.hearts}`);
    }
  }

  toString(): string {
    return `Sacrifice(idx=${this.pickIndex})`;
  }
}

class PeekShellCommand implements Command<RunShadowModel, RealRunSystem> {
  check(m: RunShadowModel): boolean {
    return m.hasVeiled;
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const veiled = r.state.board.find(c => Boolean(c.veiled));
    if (!veiled) return;
    const { next } = r.step(m, { type: 'PEEK_SHELL', cardId: veiled.id });
    const after = next.board.find(c => c.id === veiled.id);
    if (after?.veiled) {
      throw new Error(`[PeekShell] card ${veiled.id} remained veiled after PEEK_SHELL`);
    }
  }

  toString(): string {
    return 'PeekShell()';
  }
}

class NextWaveCommand implements Command<RunShadowModel, RealRunSystem> {
  check(m: RunShadowModel): boolean {
    return m.status === 'intermission';
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    r.step(m, { type: 'NEXT_WAVE' });
  }

  toString(): string {
    return 'NextWave()';
  }
}

class TriggerEvoCommand implements Command<RunShadowModel, RealRunSystem> {
  constructor(readonly weaponIndex: number) {}

  check(m: RunShadowModel): boolean {
    return m.hasEvos;
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const evos = r.state.weaponEvolutions;
    if (evos.length === 0) return;
    const target = evos[((this.weaponIndex % evos.length) + evos.length) % evos.length];
    r.step(m, { type: 'DEV_TRIGGER_EVO', weaponId: target.weaponId });
  }

  toString(): string {
    return `TriggerEvo(slot=${this.weaponIndex})`;
  }
}

/** Verifies terminal states (`won` / `lost`) are strictly immutable under any subsequent non-REPLACE action. */
class TerminalProbeCommand implements Command<RunShadowModel, RealRunSystem> {
  constructor(readonly kind: 'tick' | 'hint' | 'nextWave') {}

  check(m: RunShadowModel): boolean {
    return m.status === 'won' || m.status === 'lost';
  }

  run(m: RunShadowModel, r: RealRunSystem): void {
    const action: RunAction =
      this.kind === 'tick'
        ? { type: 'TICK', ms: 1000 }
        : this.kind === 'hint'
          ? { type: 'USE_HINT' }
          : { type: 'NEXT_WAVE' };
    r.step(m, action);
  }

  toString(): string {
    return `TerminalProbe(${this.kind})`;
  }
}

// ─── Command & Fight Config Arbitraries ─────────────────────────────────────

const buildModelCommandsArb = (opts?: { maxCommands?: number; includeDevEvo?: boolean }) =>
  fc.commands(
    [
      fc
        .tuple(arbSmartGoal, fc.integer({ min: 0, max: 15 }), fc.boolean())
        .map(([goal, idx, hinted]) => new MatchSetCommand(goal, idx, hinted)),
      fc
        .tuple(arbSmartGoal, fc.integer({ min: 0, max: 15 }), fc.constantFrom(0, 250, 1000))
        .map(([goal, idx, midTick]) => new MatchAndReplaceSplitCommand(goal, idx, midTick)),
      fc.constantFrom(250, 1000, 3000, 8000).map(ms => new TickCommand(ms)),
      fc
        .tuple(fc.boolean(), fc.integer({ min: 0, max: 11 }))
        .map(([nearMiss, idx]) => new MistakeCommand(nearMiss, idx)),
      fc.constant(new UseHintCommand()),
      fc.integer({ min: 0, max: 11 }).map(idx => new GraceSaveCommand(idx)),
      fc.integer({ min: 0, max: 11 }).map(idx => new SacrificeCommand(idx)),
      fc.constant(new PeekShellCommand()),
      fc.constant(new NextWaveCommand()),
      ...(opts?.includeDevEvo !== false
        ? [fc.integer({ min: 0, max: 7 }).map(idx => new TriggerEvoCommand(idx))]
        : []),
      fc.constantFrom<'tick' | 'hint' | 'nextWave'>('tick', 'hint', 'nextWave').map(k => new TerminalProbeCommand(k)),
    ],
    { maxCommands: opts?.maxCommands ?? 18 }
  );

interface RandomizedModelRunSpec {
  seed: number;
  fighter: CharacterName;
  scalingPassive: PbtFightConfig['scalingPassive'];
  skillNodes: string[];
  weapons: WeaponLoadoutItem[];
  equippedEvolutions: Record<string, string>;
  evolutionLabTier: 0 | 1 | 2 | 3;
  heavyHitterTier: 0 | 1 | 2 | 3;
  levelId: string;
}

const arbModelRunSpec: fc.Arbitrary<RandomizedModelRunSpec> = fc
  .tuple(
    arbSeed,
    arbFighterName.chain(fighter =>
      fc.record({
        fighter: fc.constant(fighter),
        scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
        skillNodes: arbSkillNodesForFighter(fighter, { min: 0, max: 10 }),
      })
    ),
    arbWeaponLoadout(1, 6).chain(weapons =>
      fc.record({
        weapons: fc.constant(weapons),
        equippedEvolutions: arbEvoMapForWeapons(weapons.map(w => w.id)),
      })
    ),
    arbLabTier,
    arbHeavyHitterTier,
    arbCampaignModelLevelId
  )
  .map(([seed, f, w, labTier, heavyTier, levelId]) => ({
    seed,
    fighter: f.fighter,
    scalingPassive: f.scalingPassive,
    skillNodes: f.skillNodes,
    weapons: w.weapons,
    equippedEvolutions: w.equippedEvolutions,
    evolutionLabTier: labTier,
    heavyHitterTier: heavyTier,
    levelId,
  }));

// ─── Normalization & JSON Round-Trip Utilities ──────────────────────────────

/**
 * Strip only process-global `card.id` / `card.twinId` instance suffixes (keeping exact
 * slot indices, twin partner slot mapping, and every single card attribute & modifier)
 * so two independent runs from the same seed can be compared deeply.
 */
const normalizeBoardForDeterminism = (state: RunState) => {
  const slotById = new Map<string, number>();
  state.board.forEach((c, idx) => slotById.set(c.id, idx));
  const mapCardRef = (ref: string | undefined) =>
    ref !== undefined ? (slotById.get(ref) ?? 'off_board') : undefined;
  return state.board.map((card, idx) => {
    const { id: _id, twinOf, shackle, decoyOf, ...rest } = card;
    return {
      slot: idx,
      ...rest,
      ...(twinOf !== undefined ? { twinOfSlot: mapCardRef(twinOf) } : {}),
      ...(shackle !== undefined ? { shackleSlot: mapCardRef(shackle) } : {}),
      ...(decoyOf !== undefined ? { decoyOfSlot: mapCardRef(decoyOf) } : {}),
    };
  });
};

const normalizeConnectionsForDeterminism = (state: RunState) =>
  state.connections.map(({ id: _id, ...rest }) => rest);

const extractDeterministicSnapshot = (state: RunState) => ({
  status: state.status,
  endReason: state.endReason,
  wave: state.wave,
  totalDamage: state.totalDamage,
  biggestHit: state.biggestHit,
  overkillDamage: state.overkillDamage,
  foeHp: state.foeHp,
  foeMaxHp: state.foeMaxHp,
  hearts: state.hearts,
  maxHearts: state.maxHearts,
  shields: state.shields,
  waveShields: state.waveShields,
  coins: state.coins,
  matches: state.matches,
  manualMatches: state.manualMatches,
  mistakes: state.mistakes,
  cleanStreak: state.cleanStreak,
  combo: state.combo,
  maxCombo: state.maxCombo,
  elapsedMs: state.elapsedMs,
  realElapsedMs: state.realElapsedMs,
  frozenMs: state.frozenMs,
  timeLeft: state.timeLeft,
  movesLeft: state.movesLeft,
  eventSeq: state.eventSeq,
  rng: state.rng,
  foeRng: state.foeRng,
  weaponRng: state.weaponRng,
  board: normalizeBoardForDeterminism(state),
  connections: normalizeConnectionsForDeterminism(state),
  slotBonus: state.slotBonus,
  log: state.log,
  fightScaling: state.fightScaling,
  weaponEvolutions: state.weaponEvolutions,
  synergy: state.synergy,
  synergyPeak: state.synergyPeak,
  passive: state.passive,
  fightMetrics: state.fightMetrics,
});

/**
 * Pass a mid-fight `RunState` through strict `JSON.parse(JSON.stringify(...))`,
 * rehydrating ONLY the 3 non-JSON JS container/handle fields (`features: Set`,
 * `roundStats` Sets/Map reconstructed from JSON arrays, and `foe` runtime instance)
 * while leaving every single data field straight from JSON.
 */
const jsonRoundTripRunState = (state: RunState): RunState => {
  const featuresJson: string[] = JSON.parse(JSON.stringify([...state.features]));
  const rsShapesJson: string[] = JSON.parse(JSON.stringify([...state.roundStats.shapesMatched]));
  const rsColorsJson: string[] = JSON.parse(JSON.stringify([...state.roundStats.colorsMatched]));
  const rsColorCountsJson: [string, number][] = JSON.parse(
    JSON.stringify([...state.roundStats.colorMatchCounts.entries()])
  );
  const rsEffectsJson: string[] = JSON.parse(
    JSON.stringify([...state.roundStats.weaponEffectsTriggered])
  );

  const parsed = JSON.parse(JSON.stringify(state)) as RunState;
  return {
    ...parsed,
    features: new Set(featuresJson) as RunState['features'],
    foe: state.foe,
    roundStats: {
      ...parsed.roundStats,
      shapesMatched: new Set(rsShapesJson) as RunState['roundStats']['shapesMatched'],
      colorsMatched: new Set(rsColorsJson) as RunState['roundStats']['colorsMatched'],
      colorMatchCounts: new Map(rsColorCountsJson) as RunState['roundStats']['colorMatchCounts'],
      weaponEffectsTriggered: new Set(rsEffectsJson),
    },
  };
};

// ─── Shared Reachability Tracker Aggregated Across Stateful Runs ────────────

const sharedCoverage = new PbtCoverageTracker();

// ─── 1. Stateful Model-Based Testing (`fc.commands` + `fc.modelRun`) ────────

describe('PBT 2.0 — Deep-Freeze Guard Self-Verification', () => {
  it('deepFreeze recursively freezes nested objects, arrays, Sets, and Maps while safely guarding cycles', () => {
    interface CyclicNode {
      label: string;
      items: { n: number }[];
      tags: Set<string>;
      lookup: Map<string, { score: number }>;
      self?: CyclicNode;
    }
    const root: CyclicNode = {
      label: 'root',
      items: [{ n: 1 }],
      tags: new Set(['alpha']),
      lookup: new Map([['k', { score: 10 }]]),
    };
    root.self = root;

    const frozen = deepFreeze(root);
    expect(frozen).toBe(root);
    expect(() => {
      frozen.label = 'mutated';
    }).toThrow(TypeError);
    expect(() => {
      frozen.items.push({ n: 2 });
    }).toThrow(TypeError);
    expect(() => {
      frozen.items[0].n = 99;
    }).toThrow(TypeError);
    expect(() => {
      frozen.tags.add('beta');
    }).toThrow(TypeError);
    expect(() => {
      frozen.tags.delete('alpha');
    }).toThrow(TypeError);
    expect(() => {
      frozen.lookup.set('x', { score: 1 });
    }).toThrow(TypeError);
    expect(() => {
      frozen.lookup.get('k')!.score = 20;
    }).toThrow(TypeError);
    // Read operations continue working cleanly
    expect(frozen.tags.has('alpha')).toBe(true);
    expect(frozen.lookup.get('k')?.score).toBe(10);
    expect(frozen.self).toBe(frozen);
  });

  it('selectSmartSet targets requested mechanics and falls back cleanly unless strict is enabled', () => {
    const state = startPbtFight({
      seed: 42,
      fighter: 'Plump Pig',
      levelId: SANDBOX_LEVEL_ID,
      weapons: [{ id: 'crystal-orb', level: 5 }, { id: 'magnet', level: 5 }],
      equippedEvolutions: { 'crystal-orb': 'crystal-orb:crystal-garden' },
    });
    for (const goal of ALL_SMART_GOALS) {
      const picked = selectSmartSet(state, goal, 0);
      expect(picked).not.toBeNull();
      expect(picked).toHaveLength(3);
    }
    const strictRainbow = selectSmartSet(state, 'rainbow', 0, { strict: true });
    if (strictRainbow) {
      expect(new Set(strictRainbow.map(c => c.color)).size).toBe(3);
    }

    // Fail-fast harness guard: unknown weapon or evolution IDs must throw immediately
    expect(() => startPbtFight({ weapons: ['prism-glass'] })).toThrow(/Unknown Armory weapon ID/);
    expect(() =>
      startPbtFight({
        weapons: ['echo-stone'],
        equippedEvolutions: { 'echo-stone': 'echo-stone:non-existent-evo' },
      })
    ).toThrow(/Unknown weapon evolution ID/);
  });
});

describe('PBT 2.0 — Stateful Model-Based Testing (fc.commands + deepFreeze)', () => {
  it('holds all ShadowModel invariants, evo lifecycles, glass ceiling, and zero-mutation deepFreeze across randomized fights', () => {
    fc.assert(
      fc.property(
        arbModelRunSpec,
        buildModelCommandsArb({ maxCommands: 18 }),
        (spec, cmds) => {
          const config: PbtFightConfig = {
            seed: spec.seed,
            fighter: spec.fighter,
            scalingPassive: spec.scalingPassive,
            skillNodes: spec.skillNodes,
            weapons: spec.weapons,
            equippedEvolutions: spec.equippedEvolutions,
            evolutionLabTier: spec.evolutionLabTier,
            heavyHitterTier: spec.heavyHitterTier,
            levelId: spec.levelId,
            startingHints: 3,
            startingGraces: 2,
          };
          const initial = startPbtFight(config);
          const lockOneHp = hasGlassCannonLock(spec.fighter, spec.skillNodes, initial);

          fc.modelRun(
            () => ({
              model: new RunShadowModel(initial, lockOneHp),
              real: new RealRunSystem(initial, sharedCoverage),
            }),
            cmds
          );
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });

  it('exercises high-leverage synergy & adversarial archetypes under deepFreeze (1-shots, echoes, fire, links, holo, marks, shrink/grow, multi-wave, traps, shading, parry)', () => {
    interface ArchetypeScenario {
      name: string;
      config: Omit<PbtFightConfig, 'seed'>;
      goals: readonly SmartSetGoal[];
      tickChoices?: readonly number[];
      extraMatchWeight?: number;
      extraTickWeight?: number;
      extraNextWaveWeight?: number;
      extraPeekWeight?: number;
      extraEvoWeight?: number;
    }

    const archetypes: readonly ArchetypeScenario[] = [
      {
        name: 'echo-links-fire-shrink-multi-evo',
        config: {
          fighter: 'Axolotl',
          levelId: '3-3',
          foeHp: 45,
          startingHints: 3,
          startingGraces: 2,
          evolutionLabTier: 3,
          weapons: [
            { id: 'echo-stone', level: 5 },
            { id: 'connector', level: 5 },
            { id: 'flint-spark', level: 5 },
            { id: 'field-stone', level: 5 },
            { id: 'web-weaver', level: 5 },
          ],
          equippedEvolutions: {
            'echo-stone': 'echo-stone:resonance-wave',
            connector: 'connector:living-loom',
            'flint-spark': 'flint-spark:cinder-trail',
            'field-stone': 'field-stone:fertile-expanse',
          },
        },
        goals: ['evo_charge', 'linked', 'parry_counter', 'rainbow', 'same_color'],
        extraMatchWeight: 3,
        extraNextWaveWeight: 3,
        extraEvoWeight: 2,
      },
      {
        name: 'holo-marks-wipe-overheal-oneshot',
        config: {
          fighter: 'Corgi',
          levelId: '3-4',
          foeHp: 140,
          hearts: 5,
          startingHints: 3,
          startingGraces: 2,
          evolutionLabTier: 3,
          weapons: [
            { id: 'crystal-orb', level: 5 },
            { id: 'magnet', level: 5 },
            { id: 'bounty-poster', level: 5 },
            { id: 'mending-charm', level: 5 },
            { id: 'blast-powder', level: 5 },
            { id: 'rainbow-charm', level: 5 },
          ],
          equippedEvolutions: {
            'crystal-orb': 'crystal-orb:crystal-garden',
            'mending-charm': 'mending-charm:immortal-bloom',
            'blast-powder': 'blast-powder:supernova-core',
            'rainbow-charm': 'rainbow-charm:prismatic-apotheosis',
          },
        },
        goals: ['holo', 'marked', 'rainbow', 'evo_charge', 'parry_counter'],
        extraMatchWeight: 2,
        extraNextWaveWeight: 2,
        extraEvoWeight: 2,
      },
      {
        name: 'traps-parry-stagger-snares-growth-shrink',
        config: {
          fighter: 'Axolotl',
          levelId: '2-3',
          foeHp: 950,
          hearts: 6,
          startingHints: 3,
          startingGraces: 2,
          evolutionLabTier: 3,
          weapons: [
            { id: 'growth-seed', level: 5 },
            { id: 'flint-spark', level: 5 },
            { id: 'connector', level: 5 },
            { id: 'pinata', level: 5 },
            { id: 'understudy', level: 5 },
            { id: 'war-drum', level: 5 },
          ],
          equippedEvolutions: {
            'growth-seed': 'growth-seed:sunflower-harvest',
            'flint-spark': 'flint-spark:cinder-trail',
            pinata: 'pinata:powder-keg',
            understudy: 'understudy:dress-rehearsal',
            'war-drum': 'war-drum:warpath-crescendo',
          },
        },
        goals: ['hazard', 'climb', 'marked', 'evo_charge', 'parry_counter'],
        tickChoices: [3000, 4000, 5000],
        extraTickWeight: 6,
        extraMatchWeight: 4,
        extraEvoWeight: 3,
      },
      {
        name: 'platypus-veiled-peeks',
        config: {
          fighter: 'Crafty Platypus',
          levelId: SANDBOX_LEVEL_ID,
          boardSize: 15,
          hearts: 6,
          startingHints: 3,
          startingGraces: 2,
          evolutionLabTier: 2,
          weapons: [{ id: 'connector', level: 3 }],
          equippedEvolutions: {},
        },
        goals: ['linked', 'corners', 'same_color', 'same_shape'],
        tickChoices: [3000, 4000],
        extraMatchWeight: 6,
        extraTickWeight: 6,
        extraPeekWeight: 10,
      },
      {
        name: 'capybara-shading-surge-compact',
        config: {
          fighter: 'Chill Capybara',
          levelId: '3-1',
          timerSeconds: 200,
          foeHp: 1500,
          hearts: 8,
          startingHints: 3,
          startingGraces: 2,
          evolutionLabTier: 3,
          weapons: [
            { id: 'field-stone', level: 5 },
            { id: 'crystal-orb', level: 5 },
            { id: 'flint-spark', level: 5 },
            { id: 'echo-stone', level: 5 },
            { id: 'mending-charm', level: 5 },
          ],
          equippedEvolutions: {
            'flint-spark': 'flint-spark:cinder-trail',
            'crystal-orb': 'crystal-orb:crystal-garden',
            'mending-charm': 'mending-charm:immortal-bloom',
          },
        },
        goals: ['same_shape', 'holo', 'evo_charge', 'parry_counter', 'single_row'],
        tickChoices: [12000, 16000, 20000],
        extraTickWeight: 8,
        extraEvoWeight: 2,
      },
    ];

    for (let aIdx = 0; aIdx < archetypes.length; aIdx++) {
      const arch = archetypes[aIdx];
      const goalArb = fc.constantFrom(...(arch.goals as [SmartSetGoal, ...SmartSetGoal[]]));
      const tickPool = (arch.tickChoices ?? [1000, 3000, 8000]) as [number, ...number[]];
      const matchArb = fc
        .tuple(goalArb, fc.integer({ min: 0, max: 7 }), fc.boolean())
        .map(([g, idx, hinted]) => new MatchSetCommand(g, idx, hinted));
      const tickArb = fc.constantFrom(...tickPool).map(ms => new TickCommand(ms));
      const nextWaveArb = fc.constant(new NextWaveCommand());
      const peekArb = fc.constant(new PeekShellCommand());
      const evoArb = fc.integer({ min: 0, max: 5 }).map(i => new TriggerEvoCommand(i));

      const cmdArbs: fc.Arbitrary<Command<RunShadowModel, RealRunSystem>>[] = [
        matchArb,
        matchArb,
        fc
          .tuple(goalArb, fc.integer({ min: 0, max: 7 }), fc.constantFrom(0, 250))
          .map(([g, idx, dt]) => new MatchAndReplaceSplitCommand(g, idx, dt)),
        tickArb,
        fc.tuple(fc.boolean(), fc.integer({ min: 0, max: 5 })).map(([nm, i]) => new MistakeCommand(nm, i)),
        fc.constant(new UseHintCommand()),
        fc.integer({ min: 0, max: 5 }).map(i => new GraceSaveCommand(i)),
        fc.integer({ min: 0, max: 5 }).map(i => new SacrificeCommand(i)),
        peekArb,
        nextWaveArb,
        evoArb,
      ];
      for (let k = 0; k < (arch.extraMatchWeight ?? 0); k++) cmdArbs.push(matchArb);
      for (let k = 0; k < (arch.extraTickWeight ?? 0); k++) cmdArbs.push(tickArb);
      for (let k = 0; k < (arch.extraNextWaveWeight ?? 0); k++) cmdArbs.push(nextWaveArb);
      for (let k = 0; k < (arch.extraPeekWeight ?? 0); k++) cmdArbs.push(peekArb);
      for (let k = 0; k < (arch.extraEvoWeight ?? 0); k++) cmdArbs.push(evoArb);

      const archCmds = fc.commands(cmdArbs, { maxCommands: 32 });

      const baseSeed = process.env.PBT_SEED && Number.isFinite(Number(process.env.PBT_SEED))
        ? Math.floor(Number(process.env.PBT_SEED))
        : 20260417;

      fc.assert(
        fc.property(arbSeed, archCmds, (seed, cmds) => {
          const initial = startPbtFight({ ...arch.config, seed });
          fc.modelRun(
            () => ({
              model: new RunShadowModel(initial, false),
              real: new RealRunSystem(initial, sharedCoverage),
            }),
            cmds
          );
        }),
        pbtParams({ numRuns: 14, seed: baseSeed + aIdx * 101 })
      );
    }
  });

  // ─── 2. State-Space Reachability Gate ────────────────────────────────────

  it('State-Space Reachability Gate: stateful fuzz runs genuinely exercised all major combat mechanics', () => {
    const requiredPhenomena: readonly PbtCoverageKey[] = [
      'echoes',
      'fireBurns',
      'linksCreated',
      'linksDestroyed',
      'holoCards',
      'marks',
      'evosIgnited',
      'multiEvoActive',
      'evoAscensions',
      'waveTransitions',
      'shadingSurges',
      'shadingActive',
      'parries',
      'staggers',
      'mistakes',
      'hints',
      'graces',
      'boardShrunk',
      'boardGrown',
      'trapsDefused',
      'overheals',
      'sacrifices',
      'peeks',
    ];
    sharedCoverage.assertReached(requiredPhenomena, 1);
  });
});

// ─── 3. Pure Determinism & Zero-Wall-Clock Law ──────────────────────────────

describe('PBT 2.0 — Pure Determinism & Zero-Wall-Clock Law', () => {
  it('re-running the exact same seed, config, and fc.commands under shifted Date.now and differing Math.random yields identical RunState', () => {
    fc.assert(
      fc.property(
        arbModelRunSpec,
        buildModelCommandsArb({ maxCommands: 14 }),
        (spec, cmds) => {
          const config: PbtFightConfig = {
            seed: spec.seed,
            fighter: spec.fighter,
            scalingPassive: spec.scalingPassive,
            skillNodes: spec.skillNodes,
            weapons: spec.weapons,
            equippedEvolutions: spec.equippedEvolutions,
            evolutionLabTier: spec.evolutionLabTier,
            heavyHitterTier: spec.heavyHitterTier,
            levelId: spec.levelId,
            startingHints: 3,
            startingGraces: 2,
          };

          const runOnce = (fakeNow: number, fakeRandomVal: number): { final: RunState; randomCalls: number } => {
            const origNow = Date.now;
            const origRandom = Math.random;
            let randomCalls = 0;
            Date.now = () => fakeNow;
            Math.random = () => {
              randomCalls += 1;
              return fakeRandomVal;
            };
            try {
              const initial = startPbtFight(config);
              const lockOneHp = hasGlassCannonLock(spec.fighter, spec.skillNodes, initial);
              const system = new RealRunSystem(initial);
              fc.modelRun(
                () => ({
                  model: new RunShadowModel(initial, lockOneHp),
                  real: system,
                }),
                cmds
              );
              return { final: system.state, randomCalls };
            } finally {
              Date.now = origNow;
              Math.random = origRandom;
            }
          };

          const runA = runOnce(1_700_000_000_000, 0.1357);
          const runB = runOnce(1_999_999_123_456, 0.8642);

          expect(runA.randomCalls).toBe(0);
          expect(runB.randomCalls).toBe(0);
          expect(extractDeterministicSnapshot(runB.final)).toEqual(
            extractDeterministicSnapshot(runA.final)
          );
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });
});

// ─── 4. Replay & JSON Serialization Round-Trip Law ──────────────────────────

describe('PBT 2.0 — Replay & JSON Serialization Round-Trip Laws', () => {
  const REPLAY_LEVEL_IDS: readonly string[] = [
    '1-5',
    '1-6',
    '1-9',
    '2-1',
    '2-3',
    '3-1',
    '3-3',
    '3-4',
    '4-11',
  ] as const;

  const arbReplayStep = fc.oneof(
    {
      weight: 5,
      arbitrary: fc.record({
        kind: fc.constant<'match'>('match'),
        goal: arbSmartGoal,
        idx: fc.integer({ min: 0, max: 11 }),
        hinted: fc.boolean(),
      }),
    },
    {
      weight: 3,
      arbitrary: fc.record({
        kind: fc.constant<'tick'>('tick'),
        ms: fc.constantFrom(250, 1000, 3000),
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant<'mistake'>('mistake'),
        nearMiss: fc.boolean(),
        idx: fc.integer({ min: 0, max: 7 }),
      }),
    },
    { weight: 1, arbitrary: fc.constant<{ kind: 'hint' }>({ kind: 'hint' }) },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant<'grace'>('grace'),
        idx: fc.integer({ min: 0, max: 7 }),
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant<'sacrifice'>('sacrifice'),
        idx: fc.integer({ min: 0, max: 7 }),
      }),
    },
    { weight: 1, arbitrary: fc.constant<{ kind: 'peekShell' }>({ kind: 'peekShell' }) },
    { weight: 2, arbitrary: fc.constant<{ kind: 'nextWave' }>({ kind: 'nextWave' }) }
  );

  type ReplayScriptStep =
    | { kind: 'match'; goal: SmartSetGoal; idx: number; hinted: boolean }
    | { kind: 'tick'; ms: number }
    | { kind: 'mistake'; nearMiss: boolean; idx: number }
    | { kind: 'hint' }
    | { kind: 'grace'; idx: number }
    | { kind: 'sacrifice'; idx: number }
    | { kind: 'peekShell' }
    | { kind: 'nextWave' };

  const executeReplayScriptStep = (
    cur: RunState,
    step: ReplayScriptStep,
    dispatch: (action: RunAction) => RunState
  ): RunState => {
    if (cur.status === 'won' || cur.status === 'lost') return cur;
    if (cur.status === 'intermission') {
      if (step.kind === 'nextWave') {
        return dispatch({ type: 'NEXT_WAVE' });
      }
      return cur;
    }

    switch (step.kind) {
      case 'match': {
        const picked = selectSmartSet(cur, step.goal, step.idx);
        if (!picked) return cur;
        const afterMatch = dispatch({
          type: 'MATCH',
          cards: picked,
          resolveWeapons: true,
          hinted: step.hinted,
        });
        if (afterMatch.replacing.length > 0) {
          return dispatch({ type: 'REPLACE', ids: [...afterMatch.replacing] });
        }
        return afterMatch;
      }
      case 'tick':
        return dispatch({ type: 'TICK', ms: step.ms });
      case 'mistake': {
        const triple = findInvalidTriple(cur, { nearMiss: step.nearMiss, index: step.idx });
        if (!triple) return cur;
        const afterInv = dispatch({ type: 'INVALID', cards: triple });
        if (afterInv.replacing.length > 0) {
          return dispatch({ type: 'REPLACE', ids: [...afterInv.replacing] });
        }
        return afterInv;
      }
      case 'hint': {
        const canHint =
          cur.features.has('hints') &&
          cur.stats.hints > 0 &&
          !cur.hintUsedThisSet &&
          (cur.hintCooldownMs ?? 0) <= 0;
        return canHint ? dispatch({ type: 'USE_HINT' }) : cur;
      }
      case 'grace': {
        const canStamp = cur.passives.includes('counterfeit_stamp') && cur.passive.stampReady;
        if (cur.stats.graces <= 0 && !canStamp) return cur;
        const cards =
          findInvalidTriple(cur, { nearMiss: true, index: step.idx }) ??
          findValidSets(cur)[0] ??
          null;
        if (!cards) return cur;
        const afterGrace = dispatch({ type: 'GRACE_SAVE', cards });
        if (afterGrace.replacing.length > 0) {
          return dispatch({ type: 'REPLACE', ids: [...afterGrace.replacing] });
        }
        return afterGrace;
      }
      case 'sacrifice': {
        const isTimed = cur.timeLeft !== null;
        const canSac =
          cur.hearts !== null &&
          cur.hearts > 1 &&
          (isTimed ? (cur.sacrificeCooldownMs ?? 0) <= 0 : !cur.sacrificeUsedThisWave);
        if (!canSac) return cur;
        const eligible = cur.board.filter(c => !cur.replacing.includes(c.id));
        if (eligible.length === 0) return cur;
        const start = ((step.idx % eligible.length) + eligible.length) % eligible.length;
        const cardIds: string[] = [];
        for (let k = 0; k < Math.min(3, eligible.length); k++) {
          cardIds.push(eligible[(start + k) % eligible.length].id);
        }
        return dispatch({ type: 'SACRIFICE', cardIds });
      }
      case 'peekShell': {
        const veiled = cur.board.find(c => Boolean(c.veiled));
        return veiled ? dispatch({ type: 'PEEK_SHELL', cardId: veiled.id }) : cur;
      }
      case 'nextWave':
        return cur;
    }
  };

  it('FightRecorder -> JSON round-trip -> replayFight & buildReplayTimeline & BattleRecord matches live fight exactly', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName.chain(fighter =>
          fc.record({
            fighter: fc.constant(fighter),
            skillNodes: arbSkillNodesForFighter(fighter, { min: 0, max: 8 }),
          })
        ),
        arbWeaponLoadout(1, 5).chain(weapons =>
          fc.record({
            weapons: fc.constant(weapons.map(w => w.id)),
            equippedEvolutions: arbEvoMapForWeapons(weapons.map(w => w.id)),
          })
        ),
        arbLabTier,
        arbHeavyHitterTier,
        fc.constantFrom(...(REPLAY_LEVEL_IDS as [string, ...string[]])),
        fc.array(arbReplayStep, { minLength: 5, maxLength: 14 }),
        (seed, f, w, labTier, heavyTier, levelId, steps) => {
          const level = getLevel(levelId);
          const save = createPbtSave({
            fighter: f.fighter,
            weapons: w.weapons,
            equippedEvolutions: w.equippedEvolutions,
            skillNodes: f.skillNodes,
            evolutionLabTier: labTier,
            heavyHitterTier: heavyTier,
          });
          const relief = resolveRunReliefOptions(level, save);
          let live = createRun(level, save, { seed, relief });
          const recorder = new FightRecorder(seed);

          for (const step of steps) {
            live = executeReplayScriptStep(live, step, action => {
              const frozen = deepFreeze(live);
              recorder.record(action, frozen);
              live = runReducer(frozen, action);
              return live;
            });
          }

          // Strict JSON serialization round-trip of recording, save, and level
          const serializedRecording = JSON.parse(JSON.stringify(recorder.toJSON())) as FightRecording;
          const serializedSave = JSON.parse(JSON.stringify(save)) as AdventureSave;
          const serializedLevel = JSON.parse(JSON.stringify(level)) as LevelDef;

          const replayed = replayFight(serializedLevel, serializedSave, serializedRecording);
          expect(replayed.totalDamage).toBe(live.totalDamage);
          expect(replayed.foeHp).toBe(live.foeHp);
          expect(replayed.hearts).toBe(live.hearts);
          expect(replayed.coins).toBe(live.coins);
          expect(replayed.matches).toBe(live.matches);
          expect(replayed.status).toBe(live.status);
          expect(replayed.log).toEqual(live.log);

          // Single-pass timeline replay must agree identically with live & replayFight
          const timeline = buildReplayTimeline(serializedLevel, serializedSave, serializedRecording);
          expect(timeline.finalState.totalDamage).toBe(live.totalDamage);
          expect(timeline.finalState.foeHp).toBe(live.foeHp);
          expect(timeline.finalState.hearts).toBe(live.hearts);
          expect(timeline.finalState.coins).toBe(live.coins);
          expect(timeline.finalState.matches).toBe(live.matches);
          expect(timeline.finalState.status).toBe(live.status);
          expect(timeline.finalState.log).toEqual(live.log);

          // Battle history & FightReplayData JSON round-trip
          const replayData = fightReplayOf(live);
          const replayDataJson = JSON.parse(JSON.stringify(replayData));
          expect(isFightReplayData(replayDataJson)).toBe(true);
          expect(replayDataJson.totalDamage).toBe(live.totalDamage);
          expect(replayDataJson.matches).toBe(live.matches);
          expect(replayDataJson.log).toEqual(live.log);

          const record = battleRecord(level, live, {
            at: 1_700_000_000_000,
            stars: computeStars(live),
            coins: live.coins,
          });
          const recordJson = JSON.parse(JSON.stringify(record));
          expect(isBattleRecord(recordJson)).toBe(true);
          const sanitized = sanitizeBattleRecord(recordJson);
          expect(sanitized).not.toBeNull();
          expect(sanitized!.damage).toBe(live.totalDamage);
          expect(sanitized!.sets).toBe(live.matches);
          expect(sanitized!.fighter).toBe(live.fighter);
          if (sanitized!.replay) {
            expect(sanitized!.replay.log).toEqual(live.log);
          }
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });

  it('mid-fight JSON.parse(JSON.stringify(state)) round-trip preserves identical subsequent runReducer evolution', () => {
    fc.assert(
      fc.property(
        arbModelRunSpec,
        fc.array(arbReplayStep, { minLength: 2, maxLength: 5 }),
        fc.array(arbReplayStep, { minLength: 3, maxLength: 7 }),
        (spec, prefixSteps, suffixSteps) => {
          const config: PbtFightConfig = {
            seed: spec.seed,
            fighter: spec.fighter,
            scalingPassive: spec.scalingPassive,
            skillNodes: spec.skillNodes,
            weapons: spec.weapons,
            equippedEvolutions: spec.equippedEvolutions,
            evolutionLabTier: spec.evolutionLabTier,
            heavyHitterTier: spec.heavyHitterTier,
            levelId: spec.levelId,
            startingHints: 3,
            startingGraces: 2,
          };

          // Two independent runs from the exact same seed so each holds its own `foe` closure state
          let stateA = startPbtFight(config);
          let stateB = startPbtFight(config);

          for (const step of prefixSteps) {
            stateA = executeReplayScriptStep(stateA, step, action => {
              stateA = runReducer(deepFreeze(stateA), action);
              return stateA;
            });
            stateB = executeReplayScriptStep(stateB, step, action => {
              stateB = runReducer(deepFreeze(stateB), action);
              return stateB;
            });
          }

          // Pass mid-fight stateB through strict JSON.parse(JSON.stringify(...))
          let stateBJson = jsonRoundTripRunState(stateB);

          // Advance both stateA and JSON-round-tripped stateBJson through identical suffix steps
          for (const step of suffixSteps) {
            stateA = executeReplayScriptStep(stateA, step, action => {
              stateA = runReducer(deepFreeze(stateA), action);
              return stateA;
            });
            stateBJson = executeReplayScriptStep(stateBJson, step, action => {
              stateBJson = runReducer(deepFreeze(stateBJson), action);
              return stateBJson;
            });
          }

          expect(JSON.parse(JSON.stringify(extractDeterministicSnapshot(stateBJson)))).toEqual(
            JSON.parse(JSON.stringify(extractDeterministicSnapshot(stateA)))
          );
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });
});

// ─── 5. Metamorphic Combat Laws ─────────────────────────────────────────────

describe('PBT 2.0 — Metamorphic Combat Laws', () => {
  it('Inert Slot-0 Understudy Invariance: inserting Lv-1 understudy at Slot 0 yields exact same main Set damage (set.hit)', () => {
    const nonUnderstudyWeaponArb = arbWeaponLoadout(0, 4).map(items =>
      items.filter(w => w.id !== 'understudy')
    );

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        nonUnderstudyWeaponArb,
        fc.constantFrom(...(REPRESENTATIVE_LEVEL_IDS as [string, ...string[]])),
        fc.integer({ min: 0, max: 15 }),
        (seed, fighter, baseWeapons, levelId, setIdx) => {
          const baseConfig: PbtFightConfig = {
            seed,
            fighter,
            levelId,
            weapons: baseWeapons,
            equippedEvolutions: {},
          };
          const withUnderstudyConfig: PbtFightConfig = {
            seed,
            fighter,
            levelId,
            weapons: [{ id: 'understudy', level: 1 }, ...baseWeapons],
            equippedEvolutions: {},
          };

          const runA = startPbtFight(baseConfig);
          const runB = startPbtFight(withUnderstudyConfig);

          const setsA = findValidSets(runA);
          const setsB = findValidSets(runB);
          expect(setsA.length).toBeGreaterThan(0);
          expect(setsB.length).toBe(setsA.length);

          const idx = setIdx % setsA.length;
          const afterA = runReducer(deepFreeze(runA), {
            type: 'MATCH',
            cards: setsA[idx],
            resolveWeapons: true,
          });
          const afterB = runReducer(deepFreeze(runB), {
            type: 'MATCH',
            cards: setsB[idx],
            resolveWeapons: true,
          });

          const mathA = afterA.lastSetIgnition?.math;
          const mathB = afterB.lastSetIgnition?.math;
          expect(mathA).toBeDefined();
          expect(mathB).toBeDefined();
          expect(mathB!.baseDamageBeforeMult).toBe(mathA!.baseDamageBeforeMult);
          expect(mathB!.hit).toBe(mathA!.hit);
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });

  it('Heavy Hitter Linearity: +1 heavyHitterTier adds exactly +2 baseDamageBeforeMult and round((base+2)*mult) - round(base*mult) to set.hit', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbWeaponLoadout(0, 4),
        fc.constantFrom<0 | 1 | 2>(0, 1, 2),
        fc.integer({ min: 0, max: 15 }),
        (seed, fighter, weapons, tier, setIdx) => {
          // Timed sandbox fight avoids untimed clockSlowPct secondary percentage scaling & lethal HP thresholds
          const baseConfig: PbtFightConfig = {
            seed,
            fighter,
            levelId: SANDBOX_LEVEL_ID,
            timed: true,
            timerSeconds: 90,
            weapons,
            equippedEvolutions: {},
          };

          const runLow = startPbtFight({ ...baseConfig, heavyHitterTier: tier });
          const runHigh = startPbtFight({ ...baseConfig, heavyHitterTier: tier + 1 });

          const setsLow = findValidSets(runLow);
          const setsHigh = findValidSets(runHigh);
          expect(setsLow.length).toBeGreaterThan(0);
          expect(setsHigh.length).toBe(setsLow.length);

          const idx = setIdx % setsLow.length;
          const afterLow = runReducer(deepFreeze(runLow), {
            type: 'MATCH',
            cards: setsLow[idx],
            resolveWeapons: true,
          });
          const afterHigh = runReducer(deepFreeze(runHigh), {
            type: 'MATCH',
            cards: setsHigh[idx],
            resolveWeapons: true,
          });

          const mathLow = afterLow.lastSetIgnition?.math;
          const mathHigh = afterHigh.lastSetIgnition?.math;
          expect(mathLow).toBeDefined();
          expect(mathHigh).toBeDefined();

          // Skip clamped 0-floor sets where unclampedFlat < 0 absorbed part of the +2 delta
          const wasFloorClamped = Boolean(
            mathLow!.flatItems?.some(item => item.label === 'Minimum damage floor')
          );
          if (wasFloorClamped) return;

          const baseLow = mathLow!.baseDamageBeforeMult ?? 0;
          const baseHigh = mathHigh!.baseDamageBeforeMult ?? 0;
          const mult = mathLow!.multiplier;

          expect(mathHigh!.multiplier).toBeCloseTo(mult, 6);
          expect(baseHigh).toBeCloseTo(baseLow + 2, 6);
          expect(mathHigh!.hit - mathLow!.hit).toBe(
            Math.round((baseLow + 2) * mult) - Math.round(baseLow * mult)
          );
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });

  it('Card-Order Commutativity: all 13 non-Platypus fighters yield identical set.hit across permutations [c0,c1,c2], [c2,c0,c1], [c1,c2,c0]', () => {
    const nonPlatypusFighters = ALL_FIGHTER_NAMES.filter(f => f !== 'Crafty Platypus');
    const arbNonPlatypus = fc.constantFrom(
      ...(nonPlatypusFighters as [CharacterName, ...CharacterName[]])
    );

    fc.assert(
      fc.property(
        arbSeed,
        arbNonPlatypus,
        arbWeaponLoadout(0, 4),
        fc.integer({ min: 0, max: 15 }),
        (seed, fighter, weapons, setIdx) => {
          const config: PbtFightConfig = {
            seed,
            fighter,
            levelId: SANDBOX_LEVEL_ID,
            weapons,
            equippedEvolutions: {},
          };

          const playPerm = (perm: readonly [number, number, number]): number => {
            const run = startPbtFight(config);
            const sets = findValidSets(run);
            expect(sets.length).toBeGreaterThan(0);
            const base = sets[setIdx % sets.length];
            const ordered: Card[] = [base[perm[0]], base[perm[1]], base[perm[2]]];
            const after = runReducer(deepFreeze(run), {
              type: 'MATCH',
              cards: ordered,
              resolveWeapons: true,
            });
            return after.lastSetIgnition!.math.hit;
          };

          const hit012 = playPerm([0, 1, 2]);
          const hit201 = playPerm([2, 0, 1]);
          const hit120 = playPerm([1, 2, 0]);

          expect(hit201).toBe(hit012);
          expect(hit120).toBe(hit012);
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });

  it('Crafty Platypus (three_shell_finale) Focal Sensitivity: placing a special/veiled/power card in the 3rd focal slot strictly out-damages placing a plain card 3rd', () => {
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 0, max: 15 }), (seed, setIdx) => {
        const config: PbtFightConfig = {
          seed,
          fighter: 'Crafty Platypus',
          levelId: SANDBOX_LEVEL_ID,
          weapons: [],
          equippedEvolutions: {},
        };

        // Advance 3s so newly flashed Veiled shells flip face-down and become blind-match eligible
        const prep = (): RunState => {
          let s = startPbtFight(config);
          s = runReducer(deepFreeze(s), { type: 'TICK', ms: 3000 });
          return s;
        };

        const probe = prep();
        const sets = findValidSets(probe);
        expect(sets.length).toBeGreaterThan(0);

        // Find a Set containing a mix of special (veiled / bonusPoints / holo / wild) and plain cards
        const isSpecial = (c: Card) =>
          Boolean(c.veiled || c.holo || c.isWild || (c.bonusPoints ?? 0) > 0);
        const mixedSets = sets.filter(set => set.some(isSpecial) && set.some(c => !isSpecial(c)));

        const chosenBase =
          mixedSets.length > 0
            ? mixedSets[setIdx % mixedSets.length]
            : sets[setIdx % sets.length];

        const runOrder = (specialInThirdSlot: boolean) => {
          const base = prep();
          const baseSets = findValidSets(base);
          const mixed = baseSets.filter(set => set.some(isSpecial) && set.some(c => !isSpecial(c)));
          const targetSet =
            mixed.length > 0
              ? mixed[setIdx % mixed.length]
              : baseSets[setIdx % baseSets.length];
          const specialCard =
            mixed.length > 0 ? targetSet.find(isSpecial)! : targetSet[0];
          const s =
            mixed.length > 0
              ? base
              : {
                  ...base,
                  board: base.board.map(c =>
                    c.id === specialCard.id ? { ...c, bonusPoints: 6 } : c
                  ),
                };
          const refreshed = targetSet.map(c => s.board.find(b => b.id === c.id)!);
          const special = refreshed.find(c => c.id === specialCard.id)!;
          // Guarantee an explicitly non-special card for the plain-3rd control branch
          const plain = refreshed.find(c => c.id !== special.id && !isSpecial(c))!;
          const middle = refreshed.find(c => c.id !== special.id && c.id !== plain.id)!;
          const ordered = specialInThirdSlot
            ? [plain, middle, special]
            : [special, middle, plain];
          return runReducer(deepFreeze(s), {
            type: 'MATCH',
            cards: ordered,
            resolveWeapons: true,
          });
        };

        const runSpecial3rd = runOrder(true);
        const runPlain3rd = runOrder(false);

        const hitSpecial3rd = runSpecial3rd.lastSetIgnition!.math.hit;
        const hitPlain3rd = runPlain3rd.lastSetIgnition!.math.hit;
        expect(chosenBase).toHaveLength(3);
        expect(hitSpecial3rd).toBeGreaterThan(hitPlain3rd);
      }),
      pbtParams({ numRuns: 20 })
    );
  });
});

// Sanity guard ensuring we actually imported the full campaign catalog
expect(ALL_LEVELS.length).toBeGreaterThan(0);
