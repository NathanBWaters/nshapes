/**
 * Fight recordings: every action the screen sent to the run reducer, small
 * enough to ship in one analytics event, and enough to play the fight again.
 *
 * A run is a pure function of (level, save, seed, actions) — card draws go
 * through the seeded RNG in state — so a recording rebuilds the whole fight:
 * every Set, every weapon trigger, every damage number.
 *
 * Compaction:
 *  - Cards and card ids inside an action are named by board slot or deck
 *    position (ids differ between processes; the seeded deal does not).
 *  - Runs of identical TICKs collapse into one entry with a count.
 *  - CLEAR_EVENTS is UI bookkeeping and is dropped.
 * Each kept action carries the fight clock when it was sent (`at`, ms).
 */
import type { IconName } from '@/components/Icon';
import type { BoardConnection, Card, CharacterName, Weapon } from '@/types';
import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { normalizeLoadout } from '@/rig/loadout';
import type { WardrobeLoadout } from '@/rig/types';
import type { FightReplayData } from '../history';
import { getArmoryWeapon, resolveLegacyWeapon } from '../data/armory';
import { normalizeLegacyEvolutionId } from '../data/evolutions';
import { getLevel } from '../data/levels';
import { resolveRunReliefOptions } from '../data/relief';
import { createInitialFightMetrics } from '../data/synergy';
import { createEmptySynergyCounters } from '../data/synergyIds';
import { createNewSave } from '../progress';
import type { AdventureSave, AppliedWeaponSwap, BiomeId, FightLogEntry, LevelDef, RunEvent, RunState, SetFollowUpItem, SetIgnition } from '../types';
import { initGear } from './gear';
import { restingPassiveState } from './passives';
import { createRun, runReducer, type RunAction, type RunOverrides } from './run';

/** Bump when the recording format changes (not when the engine does: `appVersion` covers that). */
export const RECORDING_FORMAT = 1;

export type RecordedAction =
  | { type: 'TICK'; ms: number; n: number }
  | {
      at: number;
      a: Record<string, unknown>;
      /** Exact relative card-tap timestamps `[0, dt1, dt2]` (ms from 1st tap) for authentic highlight replay cadence. */
      picks?: number[];
    };

export interface FightRecording {
  format: typeof RECORDING_FORMAT;
  seed: number;
  actions: RecordedAction[];
}

const isCard = (v: unknown): v is Card =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as Card).id === 'string' && 'shape' in (v as object);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Card ids come from process-wide counters, so the same fight played twice
 * gets different ids. A recording names a card by where it is instead: board
 * slot "b3" or deck position "d12", which the seeded deal makes the same on replay.
 */
type Where = Pick<RunState, 'board' | 'deck'>;

const placesOf = (s: Where) => {
  const byId = new Map<string, string>();
  s.deck.forEach((c, i) => byId.set(c.id, `d${i}`));
  s.board.forEach((c, i) => byId.set(c.id, `b${i}`));
  return byId;
};

const cardAt = (s: Where, place: string): Card | undefined =>
  place[0] === 'b' ? s.board[Number(place.slice(1))] : place[0] === 'd' ? s.deck[Number(place.slice(1))] : undefined;

/**
 * Deep: a card exactly as the state has it becomes { $c: place }; a card the
 * screen changed stays whole with { $id: place } for its id; a bare id string
 * becomes "@place".
 */
const squeeze = (v: unknown, s: Where, places: Map<string, string>): unknown => {
  if (isCard(v)) {
    const place = places.get(v.id);
    if (!place) return v;
    if (same(cardAt(s, place), v)) return { $c: place };
    const { id: _id, ...rest } = v;
    return { ...squeeze(rest, s, places) as object, $id: place };
  }
  if (typeof v === 'string') return places.has(v) ? `@${places.get(v)}` : v;
  if (Array.isArray(v)) return v.map(x => squeeze(x, s, places));
  if (typeof v === 'object' && v !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = squeeze(x, s, places);
    return out;
  }
  return v;
};

/** Maximum synthetic TICK iterations replayed per compacted TICK entry across all replay entrypoints. */
const MAX_REPLAY_TICKS_PER_ENTRY = 4000;

/** Field names inside recorded actions / cards that hold card IDs (so arbitrary strings like `fromName: "@b0"` are never mis-inflated). */
const CARD_ID_KEYS = new Set([
  'id',
  'cardId',
  'ids',
  'cardIds',
  'shackle',
  'twinOf',
  'decoyOf',
  'giantHostId',
]);
const PLACE_REF_RE = /^@[bd]\d+$/;

const inflateInner = (v: unknown, s: Where, allowCardIdRef: boolean): unknown => {
  if (typeof v === 'string') {
    return allowCardIdRef && PLACE_REF_RE.test(v) ? cardAt(s, v.slice(1))?.id ?? v : v;
  }
  if (Array.isArray(v)) {
    const out: unknown[] = [];
    for (const x of v) {
      const inflated = inflateInner(x, s, allowCardIdRef);
      if (inflated !== undefined) out.push(inflated);
    }
    return out;
  }
  if (typeof v === 'object' && v !== null) {
    const o = v as Record<string, unknown>;
    if (typeof o.$c === 'string') return cardAt(s, o.$c);
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) {
      if (k !== '$id') out[k] = inflateInner(x, s, CARD_ID_KEYS.has(k));
    }
    if (typeof o.$id === 'string') out.id = cardAt(s, o.$id)?.id ?? o.$id;
    return out;
  }
  return v;
};

/** Internal non-enumerable marker for MATCH actions inflated from historical FightRecordings (lets older-version drifted replays play through without weakening live INV-011 validation). */
export const REPLAY_INFLATED_MATCH = Symbol.for('trioevo.replayInflatedMatch');

/** Undo squeeze against the replay's own state. */
export const inflateAction = (v: unknown, s: Where): unknown => {
  const out = inflateInner(v, s, false);
  if (typeof out === 'object' && out !== null && !Array.isArray(out) && (out as { type?: unknown }).type === 'MATCH') {
    Object.defineProperty(out, REPLAY_INFLATED_MATCH, { value: true, enumerable: false });
  }
  return out;
};

const isActionRunnable = (a: unknown): a is RunAction =>
  typeof a === 'object' && a !== null && !Array.isArray(a) && typeof (a as { type?: unknown }).type === 'string';

const inflate = inflateAction;

/** Offer/pick/buy ledger captured alongside the fight recording for balance telemetry. */
export interface FightChoices {
  offered: string[];
  picked: string[];
  bought: string[];
  rerolls: number;
}

/** A recording plus the save the fight started from: everything a replay needs besides the level. */
export interface FightTape {
  recording: FightRecording;
  save: AdventureSave;
  choices?: FightChoices;
}

/** Collects the actions of one fight as they are dispatched. */
export class FightRecorder {
  readonly seed: number;
  private actions: RecordedAction[] = [];
  private offeredIds: string[] = [];
  private pickedIds: string[] = [];

  constructor(seed: number) {
    this.seed = seed;
  }

  /** Call with the state the action is applied to (for the fight clock). */
  record(
    action: RunAction,
    before: Pick<RunState, 'elapsedMs' | 'board' | 'deck'>,
    meta?: { pickOffsetsMs?: readonly number[] },
  ) {
    if (action.type === 'CLEAR_EVENTS') return;
    if (action.type === 'TICK') {
      const last = this.actions[this.actions.length - 1];
      if (last && 'type' in last && last.ms === action.ms) last.n += 1;
      else this.actions.push({ type: 'TICK', ms: action.ms, n: 1 });
      return;
    }

    const picks =
      meta?.pickOffsetsMs && meta.pickOffsetsMs.length >= 2
        ? meta.pickOffsetsMs.map(v => Math.max(0, Math.round(Number(v) || 0)))
        : undefined;
    this.actions.push({
      at: before.elapsedMs,
      a: squeeze(action, before, placesOf(before)) as Record<string, unknown>,
      ...(picks ? { picks } : {}),
    });
  }

  get length() {
    return this.actions.length;
  }

  choicesJSON(): FightChoices {
    return {
      offered: [...this.offeredIds],
      picked: [...this.pickedIds],
      bought: [],
      rerolls: 0,
    };
  }

  toJSON(): FightRecording {
    return { format: RECORDING_FORMAT, seed: this.seed, actions: this.actions.map(x => ('type' in x ? { ...x } : x)) };
  }
}

/** Play a recording again from the start. Returns the final state. */
export const replayFight = (
  level: LevelDef,
  save: AdventureSave,
  rec: FightRecording,
  overrides?: RunOverrides
): RunState => {
  const relief = resolveRunReliefOptions(level, save);
  let s = createRun(level, save, { seed: rec.seed, relief, ...(overrides ? { overrides } : {}) });
  for (const entry of rec.actions) {
    if (!entry || typeof entry !== 'object') continue;
    if ('type' in entry) {
      const ticks = Math.max(0, Math.min(MAX_REPLAY_TICKS_PER_ENTRY, Math.round(Number(entry.n) || 0)));
      const tickMs = Math.max(0, Math.min(60_000, Number(entry.ms) || 0));
      for (let i = 0; i < ticks; i++) s = runReducer(s, { type: 'TICK', ms: tickMs });
      continue;
    }
    const inflated = inflate(entry.a, s);
    if (isActionRunnable(inflated)) s = runReducer(s, inflated);
  }
  return s;
};

/** Reconstructed board, emitted events, and score equation snapshot for a single fight move. */
export interface MoveSnapshot {
  moveIndex: number;
  entry: FightLogEntry;
  boardBefore: Card[];
  boardAfter: Card[];
  events: RunEvent[];
  ignition: SetIgnition | null;
  weapons: Weapon[];
  /** Live weapon evolutions state right after this move (for authentic GearBelt glow/timers). */
  weaponEvolutions?: RunState['weaponEvolutions'];
  fighter: CharacterName;
  foeName: string;
  foeIcon: IconName;
  foeTier?: 1 | 2 | 3 | 4;
  biomeId?: LevelDef['biome'];
  foeHpBefore: number;
  foeHpAfter: number;
  foeMaxHp: number;
  heartsBefore?: number | null;
  maxHearts?: number | null;
  /** Active board card links right before this move fired. */
  connections?: BoardConnection[];
  /** Permanent Board-Slot Power values right before this move fired. */
  slotBonus?: number[];
  /** Active Shading Surge state right before this move fired. */
  surge?: RunState['surge'];
  /** Equipped weapon evolution map for accurate MultiplierIgnition / WeaponExplainer previews. */
  equippedEvolutions?: Record<string, string>;
  /** Unlocked weapon evolutions list for accurate preview rendering. */
  unlockedWeaponEvolutions?: string[];
  /** Active Weapon Swaps captured on this move for authentic replay HUD/inspect rendering. */
  weaponSwaps?: readonly AppliedWeaponSwap[];
  /** Optional frozen cosmetic loadout captured when this run was recorded. */
  loadout?: WardrobeLoadout | null;
  /** Full authentic `RunState` right before this move fired (powers live-identical HUD). */
  stateBefore?: RunState;
  /** Full authentic `RunState` right after this move fired (powers live-identical HUD). */
  stateAfter?: RunState;
  /** Card IDs scheduled for replacement on this move (`after.replacing`) so emptied slots match live `GameBoard`. */
  replacingIds?: string[];
  /** Authentic post-refill board once subsequent `REPLACE` actions finish dealing fresh cards. */
  boardReplaced?: Card[];
  /** Exact inflated `RunAction` that triggered this move (powers bit-exact replay through real `AdventureRun`). */
  action?: RunAction;
  /** Recorded relative card-tap timestamps `[0, dt1, dt2]` (ms from 1st tap) for authentic player selection pacing. */
  pickOffsetsMs?: number[];
  /** Fight clock delta (ms) since the previous logged move (fallback pace signal for legacy recordings without `pickOffsetsMs`). */
  moveGapMs?: number;
}

/** Attach real `Card` objects from `board` onto emitted events so `FxStage` throws authentic Cards (never red placeholder dots). */
export const attachEventCards = (events: readonly RunEvent[], board: readonly Card[]): RunEvent[] =>
  events.map(ev => {
    if (ev.cards && ev.cards.length > 0) return ev;
    if (!ev.slots || ev.slots.length === 0) return ev;
    const cards = ev.slots.map(idx => board[idx]).filter((c): c is Card => Boolean(c));
    return cards.length > 0 ? { ...ev, cards } : ev;
  });

const snapshotOfStep = (
  moveIndex: number,
  before: RunState,
  after: RunState,
  prevEventSeq: number,
  biomeId: LevelDef['biome'],
  action?: RunAction,
  pickOffsetsMs?: readonly number[],
): MoveSnapshot => {
  const entry = after.log[moveIndex];
  const prevEntry = moveIndex > 0 ? after.log[moveIndex - 1] : null;
  const moveGapMs =
    entry && prevEntry ? Math.max(0, entry.t - prevEntry.t) : entry ? Math.max(0, entry.t) : undefined;
  return {
    moveIndex,
    entry,
    boardBefore: [...before.board],
    boardAfter: [...after.board],
    events: attachEventCards(after.events.filter(ev => ev.id > prevEventSeq), before.board),
    ignition: after.lastSetIgnition,
    weapons: [...after.weapons],
    weaponEvolutions: [...after.weaponEvolutions],
    fighter: after.fighter,
    foeName: after.foeName,
    foeIcon: after.foeIcon,
    foeTier: after.foe.tier,
    biomeId,
    foeHpBefore: before.foeHp,
    foeHpAfter: after.foeHp,
    foeMaxHp: after.foeMaxHp,
    heartsBefore: before.hearts,
    maxHearts: after.maxHearts,
    connections: [...before.connections],
    slotBonus: before.slotBonus ? [...before.slotBonus] : undefined,
    surge: before.surge,
    equippedEvolutions: { ...after.equippedEvolutions },
    unlockedWeaponEvolutions: [...after.unlockedWeaponEvolutions],
    ...(after.weaponSwaps && after.weaponSwaps.length > 0 ? { weaponSwaps: [...after.weaponSwaps] } : {}),
    stateBefore: before,
    stateAfter: after,
    replacingIds: after.replacing.length > 0 ? [...after.replacing] : undefined,
    action,
    ...(pickOffsetsMs && pickOffsetsMs.length >= 2 ? { pickOffsetsMs: [...pickOffsetsMs] } : {}),
    ...(moveGapMs !== undefined ? { moveGapMs } : {}),
  };
};

/**
 * Single-pass batch replay: replays `rec` once and captures exact `MoveSnapshot`s
 * for every requested 0-based `run.log` index, plus returns the final `RunState`.
 */
export const replayMoveSnapshots = (
  level: LevelDef,
  save: AdventureSave,
  rec: FightRecording,
  targetIndices: readonly number[],
): { snapshots: Map<number, MoveSnapshot>; finalState: RunState } => {
  const snapshots = new Map<number, MoveSnapshot>();
  const wanted = new Set(targetIndices.filter(i => i >= 0));
  const relief = resolveRunReliefOptions(level, save);
  let s = createRun(level, save, { seed: rec.seed, relief });

  const captureNewlyLogged = (
    before: RunState,
    after: RunState,
    prevLogLen: number,
    prevEventSeq: number,
    action?: RunAction,
    pickOffsetsMs?: readonly number[],
  ) => {
    for (let idx = prevLogLen; idx < after.log.length; idx++) {
      if (wanted.has(idx) && !snapshots.has(idx)) {
        snapshots.set(idx, snapshotOfStep(idx, before, after, prevEventSeq, level.biome, action, pickOffsetsMs));
      }
    }
  };

  if (wanted.has(0) && s.log.length > 0) {
    snapshots.set(0, {
      moveIndex: 0,
      entry: s.log[0],
      boardBefore: [...s.board],
      boardAfter: [...s.board],
      events: [...s.events],
      ignition: s.lastSetIgnition,
      weapons: [...s.weapons],
      weaponEvolutions: [...s.weaponEvolutions],
      fighter: s.fighter,
      foeName: s.foeName,
      foeIcon: s.foeIcon,
      foeTier: s.foe.tier,
      biomeId: level.biome,
      foeHpBefore: s.foeHp,
      foeHpAfter: s.foeHp,
      foeMaxHp: s.foeMaxHp,
      heartsBefore: s.hearts,
      maxHearts: s.maxHearts,
      stateBefore: s,
      stateAfter: s,
    });
  }

  let pendingReplaceIdx: number | null = null;
  for (const recEntry of rec.actions) {
    if (!recEntry || typeof recEntry !== 'object') continue;
    if ('type' in recEntry) {
      const ticks = Math.max(0, Math.min(MAX_REPLAY_TICKS_PER_ENTRY, Math.round(Number(recEntry.n) || 0)));
      const tickMs = Math.max(0, Math.min(60_000, Number(recEntry.ms) || 0));
      for (let i = 0; i < ticks; i++) {
        const before = s;
        const prevLogLen = before.log.length;
        const prevEventSeq = before.eventSeq;
        s = runReducer(s, { type: 'TICK', ms: tickMs });
        if (s.log.length > prevLogLen) {
          captureNewlyLogged(before, s, prevLogLen, prevEventSeq, { type: 'TICK', ms: tickMs });
        }
      }
      continue;
    }

    const before = s;
    const prevLogLen = before.log.length;
    const prevEventSeq = before.eventSeq;
    const inflatedRaw = inflate(recEntry.a, s);
    if (!isActionRunnable(inflatedRaw)) continue;
    const inflated = inflatedRaw;
    s = runReducer(s, inflated);
    if (inflated.type === 'REPLACE' && pendingReplaceIdx !== null) {
      const snap = snapshots.get(pendingReplaceIdx);
      if (snap) {
        snap.boardReplaced = [...s.board];
        if (s.replacing.length === 0) pendingReplaceIdx = null;
      }
    }
    if (s.log.length > prevLogLen) {
      captureNewlyLogged(before, s, prevLogLen, prevEventSeq, inflated, recEntry.picks);
      const latestIdx = s.log.length - 1;
      if (wanted.has(latestIdx) && s.replacing.length > 0) {
        pendingReplaceIdx = latestIdx;
      } else if (inflated.type !== 'REPLACE') {
        pendingReplaceIdx = null;
      }
    }
  }

  return { snapshots, finalState: s };
};

/**
 * Replay a deterministic `FightRecording` up to `moveIndex` (0-based
 * index into `run.log`) and capture the exact pre-move board, emitted
 * `RunEvent[]`, and `SetIgnition` for slow-motion visual highlight playback.
 */
export const replayMoveSnapshot = (
  level: LevelDef,
  save: AdventureSave,
  rec: FightRecording,
  moveIndex: number
): MoveSnapshot | null => {
  if (moveIndex < 0) return null;
  const { snapshots } = replayMoveSnapshots(level, save, rec, [moveIndex]);
  return snapshots.get(moveIndex) ?? null;
};

const FALLBACK_SHAPES: readonly Card['shape'][] = ['oval', 'diamond', 'squiggle'];
const FALLBACK_COLORS: readonly Card['color'][] = ['red', 'green', 'purple'];
const FALLBACK_SHADINGS: readonly Card['shading'][] = ['solid', 'striped', 'open'];

/**
 * Synthesize a visual `MoveSnapshot` directly from saved `FightReplayData`
 * (used when opening "Watch Highlight (0.5×)" from persisted Battle History
 * where a full action tape was not attached).
 */
export const synthesizeHighlightSnapshot = (
  data: FightReplayData,
  moveIndex: number,
  weapons: Weapon[],
  foeIcon: IconName = 'lorc/daemon-skull'
): MoveSnapshot | null => {
  const entry = data.log[moveIndex];
  if (!entry) return null;

  const boardCount = Math.max(6, Math.min(18, data.boardSize ?? 12));
  const board: Card[] = Array.from({ length: boardCount }, (_, i) => ({
    id: `hl-${moveIndex}-${i}`,
    shape: FALLBACK_SHAPES[i % 3],
    color: FALLBACK_COLORS[Math.floor(i / 3) % 3],
    number: ((i % 3) + 1) as Card['number'],
    shading: FALLBACK_SHADINGS[(i + Math.floor(i / 3)) % 3],
    selected: false,
  }));

  const setSlots = boardCount >= 9 ? [0, 4, 8] : [0, 2, 4];
  if (entry.cards && entry.cards.length > 0) {
    entry.cards.slice(0, 3).forEach((c, i) => {
      const slot = setSlots[i] ?? i;
      board[slot] = {
        id: `hl-set-${moveIndex}-${i}`,
        shape: c.shape,
        color: c.color,
        number: c.number,
        shading: c.shading,
        background: c.background,
        bonusPoints: c.bonusPoints,
        selected: false,
      };
    });
  }

  const events: RunEvent[] = [];
  let seq = 1;
  if (entry.kind === 'set' && entry.set) {
    const type: RunEvent['type'] =
      (entry.set.surgeMultiplier ?? 1) > 1
        ? 'surge_hit'
        : entry.set.rainbow
          ? 'rainbow'
          : 'hit';
    const safeSetSlots = setSlots.filter(idx => idx >= 0 && idx < board.length && board[idx] !== undefined);
    events.push({
      id: seq++,
      type,
      amount: Number.isFinite(entry.setDamage) ? entry.setDamage : 0,
      slots: safeSetSlots,
      cards: safeSetSlots.map(idx => board[idx]).filter((c): c is Card => c !== undefined),
    });
  }

  const followUps: SetFollowUpItem[] = [];
  const effectSlotPools: number[][] = [
    [1, 5],
    [3, 4, 5],
    [2, 6, 10],
    [7, 11],
  ];
  (entry.lines ?? []).forEach((line, idx) => {
    const rawPool = effectSlotPools[idx % effectSlotPools.length];
    const slots = [...new Set(rawPool.map(i => ((i % board.length) + board.length) % board.length))].filter(
      i => i >= 0 && i < board.length && board[i] !== undefined
    );
    const cards = slots.map(i => board[i]).filter((c): c is Card => c !== undefined);
    const sourceWeaponId = line.sourceRef?.startsWith('weapon:') ? line.sourceRef.slice(7) : undefined;
    const weaponIdx = sourceWeaponId ? weapons.findIndex(w => w.id === sourceWeaponId) : -1;
    events.push({
      id: seq++,
      type: line.type,
      amount: line.amount,
      text: line.text,
      slots,
      cards,
      ...(weaponIdx >= 0 && sourceWeaponId ? { source: `w${weaponIdx}:${sourceWeaponId}#0` } : {}),
    });
    if (line.amount && line.amount > 0 && line.type !== 'hit' && line.type !== 'rainbow' && line.type !== 'surge_hit') {
      const isDestroyCountLine = line.type === 'blast' || line.type === 'laser' || line.type === 'ricochet';
      const ownerName = isDestroyCountLine && weaponIdx >= 0 ? weapons[weaponIdx]?.name : undefined;
      const safeText = isDestroyCountLine && /^\d+$/.test(line.text ?? '') ? undefined : line.text;
      const fallbackLabel =
        line.type === 'blast'
          ? 'Explosion'
          : line.type === 'laser'
            ? 'Laser'
            : line.type === 'ricochet'
              ? 'Ricochet'
              : line.type === 'pinata_break'
                ? 'Piñata'
                : line.type;
      followUps.push({
        label: line.source ?? ownerName ?? safeText ?? fallbackLabel,
        amount: line.amount,
        sourceRef: line.sourceRef,
      });
    }
  });

  const ignition: SetIgnition | null = entry.set
    ? {
        id: moveIndex + 1,
        math: entry.set,
        followUps: followUps.length > 0 ? followUps : undefined,
        turnDamage: entry.damage,
        lethal: entry.foeHp <= 0,
        isBossOrElite: false,
        foeName: data.foeName,
      }
    : null;

  const prevEntry = moveIndex > 0 ? data.log[moveIndex - 1] : null;
  const crossedWave =
    !prevEntry ||
    prevEntry.wave !== entry.wave ||
    prevEntry.foeHp <= 0 ||
    prevEntry.foeMaxHp !== entry.foeMaxHp;
  const prevHp = crossedWave ? entry.foeMaxHp : prevEntry.foeHp;
  return {
    moveIndex,
    entry,
    boardBefore: board,
    boardAfter: board,
    events,
    ignition,
    weapons,
    fighter: data.fighter,
    foeName: data.foeName,
    foeIcon,
    foeHpBefore: Math.max(entry.foeHp, prevHp),
    foeHpAfter: entry.foeHp,
    foeMaxHp: entry.foeMaxHp,
  };
};

// ─── Single Canonical Replay Timeline & Social Bundle Hydration ─────────────

export interface ReplayTimelineFrame {
  stepIndex: number;
  atMs: number;
  /** Exact board right before this step's action fired (aligns with `newEvents` slots/cards). */
  boardBefore: Card[];
  /** Exact board right after this step's action resolved. */
  boardAfter: Card[];
  state: RunState;
  newEvents: RunEvent[];
  isSetAction: boolean;
  /** 0-based index into `run.log` if this step appended a log entry, else null. */
  logIndex: number | null;
  /** Damage dealt on this step (from the newly appended log entry, or 0). */
  damage: number;
}

export interface ReplayTimeline {
  frames: ReplayTimelineFrame[];
  finalState: RunState;
  peakFrameIndex: number;
  totalMs: number;
  biomeId: BiomeId;
  snapshotsByMoveIndex: Map<number, MoveSnapshot>;
}

/**
 * Single-pass canonical replay: steps through a deterministic `FightRecording`
 * ONCE and emits BOTH the full continuous `frames` timeline (with `boardBefore`,
 * `boardAfter`, and card-attached `newEvents`) AND exact `snapshotsByMoveIndex`
 * for every logged move, plus `finalState`, `peakFrameIndex`, and `totalMs`.
 */
export const buildReplayTimeline = (
  level: LevelDef,
  save: AdventureSave,
  rec: FightRecording,
  options?: { tickCoalesceMs?: number; loadout?: WardrobeLoadout | null },
): ReplayTimeline => {
  const tickCoalesceMs = Math.max(50, options?.tickCoalesceMs ?? 400);
  const loadout = options?.loadout;
  const relief = resolveRunReliefOptions(level, save);
  let state = createRun(level, save, { seed: rec.seed, relief });

  const snapshotsByMoveIndex = new Map<number, MoveSnapshot>();
  const attachLoadout = (snap: MoveSnapshot): MoveSnapshot =>
    loadout !== undefined ? { ...snap, loadout } : snap;

  if (state.log.length > 0) {
    snapshotsByMoveIndex.set(
      0,
      attachLoadout({
        moveIndex: 0,
        entry: state.log[0],
        boardBefore: [...state.board],
        boardAfter: [...state.board],
        events: attachEventCards([...state.events], state.board),
        ignition: state.lastSetIgnition,
        weapons: [...state.weapons],
        weaponEvolutions: [...state.weaponEvolutions],
        fighter: state.fighter,
        foeName: state.foeName,
        foeIcon: state.foeIcon,
        foeTier: state.foe.tier,
        biomeId: level.biome,
        foeHpBefore: state.foeHp,
        foeHpAfter: state.foeHp,
        foeMaxHp: state.foeMaxHp,
        heartsBefore: state.hearts,
        maxHearts: state.maxHearts,
        connections: [...state.connections],
        slotBonus: state.slotBonus ? [...state.slotBonus] : undefined,
        surge: state.surge,
        equippedEvolutions: { ...state.equippedEvolutions },
        unlockedWeaponEvolutions: [...state.unlockedWeaponEvolutions],
        ...(state.weaponSwaps && state.weaponSwaps.length > 0 ? { weaponSwaps: [...state.weaponSwaps] } : {}),
        stateBefore: state,
        stateAfter: state,
      }),
    );
  }

  const frames: ReplayTimelineFrame[] = [
    {
      stepIndex: 0,
      atMs: 0,
      boardBefore: [...state.board],
      boardAfter: [...state.board],
      state,
      newEvents: [],
      isSetAction: false,
      logIndex: state.log.length > 0 ? 0 : null,
      damage: 0,
    },
  ];

  let peakDmg = -1;
  let peakFrameIndex = 0;
  let pendingTimelineReplaceIdx: number | null = null;

  const recordSnapshots = (
    before: RunState,
    after: RunState,
    prevLogLen: number,
    prevEventSeq: number,
    action?: RunAction,
    pickOffsetsMs?: readonly number[],
  ) => {
    for (let idx = prevLogLen; idx < after.log.length; idx++) {
      if (!snapshotsByMoveIndex.has(idx)) {
        snapshotsByMoveIndex.set(
          idx,
          attachLoadout(snapshotOfStep(idx, before, after, prevEventSeq, level.biome, action, pickOffsetsMs)),
        );
      }
    }
  };

  for (const entry of rec.actions) {
    if (!entry || typeof entry !== 'object') continue;

    if ('type' in entry && entry.type === 'TICK') {
      const ticks = Math.max(0, Math.min(MAX_REPLAY_TICKS_PER_ENTRY, Math.round(Number(entry.n) || 0)));
      const tickMs = Math.max(0, Math.min(60_000, Number(entry.ms) || 0));
      let batchBoardBefore = state.board;
      const batchEvents: RunEvent[] = [];
      let batchLogIdx: number | null = null;
      let batchDmg = 0;

      for (let i = 0; i < ticks; i++) {
        const before = state;
        const prevSeq = before.eventSeq;
        const prevLogLen = before.log.length;
        state = runReducer(before, { type: 'TICK', ms: tickMs });
        const stepEvs = attachEventCards(
          state.events.filter(ev => ev.id > prevSeq),
          before.board,
        );
        if (stepEvs.length > 0 && batchEvents.length === 0) {
          batchBoardBefore = before.board;
        }
        if (stepEvs.length > 0) {
          batchEvents.push(...stepEvs);
        }
        if (state.log.length > prevLogLen) {
          recordSnapshots(before, state, prevLogLen, prevEventSeqOr(prevSeq), { type: 'TICK', ms: tickMs });
          batchLogIdx = state.log.length - 1;
          for (let li = prevLogLen; li < state.log.length; li++) {
            batchDmg += Math.max(0, state.log[li].damage);
          }
        }
      }

      const lastFrame = frames[frames.length - 1];
      if (
        batchEvents.length > 0 ||
        batchLogIdx !== null ||
        state.elapsedMs - lastFrame.atMs >= tickCoalesceMs
      ) {
        const frameIdx = frames.length;
        frames.push({
          stepIndex: frameIdx,
          atMs: state.elapsedMs,
          boardBefore: [...batchBoardBefore],
          boardAfter: [...state.board],
          state,
          newEvents: batchEvents,
          isSetAction: false,
          logIndex: batchLogIdx,
          damage: batchDmg,
        });
        if (batchDmg > peakDmg) {
          peakDmg = batchDmg;
          peakFrameIndex = frameIdx;
        }
      }
      continue;
    }

    if ('a' in entry) {
      const before = state;
      const prevSeq = before.eventSeq;
      const prevLogLen = before.log.length;
      const inflatedRaw = inflateAction(entry.a, before);
      if (!isActionRunnable(inflatedRaw)) continue;
      const inflated = inflatedRaw;
      state = runReducer(before, inflated);
      if (inflated.type === 'REPLACE' && pendingTimelineReplaceIdx !== null) {
        const snap = snapshotsByMoveIndex.get(pendingTimelineReplaceIdx);
        if (snap) {
          snap.boardReplaced = [...state.board];
          if (state.replacing.length === 0) pendingTimelineReplaceIdx = null;
        }
      }
      const evs = attachEventCards(
        state.events.filter(ev => ev.id > prevSeq),
        before.board,
      );
      if (state.log.length > prevLogLen) {
        recordSnapshots(before, state, prevLogLen, prevSeq, inflated, entry.picks);
        const latestLogIdxForReplace = state.log.length - 1;
        if (state.replacing.length > 0) {
          pendingTimelineReplaceIdx = latestLogIdxForReplace;
        } else if (inflated.type !== 'REPLACE') {
          pendingTimelineReplaceIdx = null;
        }
      }
      const isSetAction = inflated.type === 'MATCH' || state.log.length > prevLogLen;
      const latestLogIdx = state.log.length > prevLogLen ? state.log.length - 1 : null;
      const latestLog = latestLogIdx !== null ? state.log[latestLogIdx] : null;
      const stepDamage = latestLog ? Math.max(0, latestLog.damage) : 0;
      const frameIdx = frames.length;
      frames.push({
        stepIndex: frameIdx,
        atMs: Math.max(Number(entry.at) || 0, state.elapsedMs),
        boardBefore: [...before.board],
        boardAfter: [...state.board],
        state,
        newEvents: evs,
        isSetAction,
        logIndex: latestLogIdx,
        damage: stepDamage,
      });
      if (latestLog && latestLog.damage > peakDmg) {
        peakDmg = latestLog.damage;
        peakFrameIndex = frameIdx;
      }
    }
  }

  const totalMs = Math.max(1000, frames[frames.length - 1]?.atMs ?? state.elapsedMs);
  return {
    frames,
    finalState: state,
    peakFrameIndex,
    totalMs,
    biomeId: level.biome,
    snapshotsByMoveIndex,
  };
};

const prevEventSeqOr = (seq: number): number => seq;

/** Loose structural input accepted by `parseSocialReplayBundle` (stays compatible across protocol versions). */
export interface SocialReplayBundleInput {
  scope?: string;
  mode?: string;
  build?: {
    levelId?: string;
    appearance?: unknown;
    wardrobe?: unknown;
    loadout?: unknown;
  } | null;
  appearance?: unknown;
  wardrobe?: unknown;
  replayBundle?: {
    recordingJson?: string;
    saveSnapshotJson?: string;
    levelSnapshotJson?: string;
  } | null;
}

export interface ParsedSocialReplayBundle {
  recording: FightRecording;
  level: LevelDef;
  save: AdventureSave;
  rawSaveSnapshot: Record<string, unknown> | null;
  /** Frozen wardrobe snapshot from the submitted run if present, else `null`. */
  frozenWardrobe: WardrobeLoadout | null;
}

const WARDROBE_HINT_KEYS = [
  'hat',
  'eyewear',
  'neck',
  'outfit',
  'cape',
  'prop',
  'eyeStyle',
  'swatches',
  'favoriteEmoteId',
] as const;

function looksLikeWardrobeRecord(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return WARDROBE_HINT_KEYS.some(k => k in obj);
}

/**
 * Safely extract a frozen `WardrobeLoadout` from an appearance/build/save payload
 * regardless of whether cosmetics are nested under `.wardrobe`, `.loadout`,
 * `.appearance`, or stored directly on the object. Returns `null` when absent.
 */
export function extractFrozenWardrobe(
  ...candidates: unknown[]
): WardrobeLoadout | null {
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const obj = raw as Record<string, unknown>;
    if (looksLikeWardrobeRecord(obj.wardrobe)) return normalizeLoadout(obj.wardrobe);
    if (looksLikeWardrobeRecord(obj.loadout)) return normalizeLoadout(obj.loadout);
    if (looksLikeWardrobeRecord(obj.cosmetics)) return normalizeLoadout(obj.cosmetics);
    if (looksLikeWardrobeRecord(obj.appearance)) return normalizeLoadout(obj.appearance);
    if (obj.appearance && typeof obj.appearance === 'object' && !Array.isArray(obj.appearance)) {
      const nested = extractFrozenWardrobe(obj.appearance);
      if (nested) return nested;
    }
    if (looksLikeWardrobeRecord(obj)) return normalizeLoadout(obj);
  }
  return null;
}

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const sanitizeStringArray = (raw: unknown): string[] | undefined =>
  Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string' && x.length > 0))] : undefined;

const sanitizeWeaponList = (raw: unknown): string[] | undefined => {
  const list = sanitizeStringArray(raw);
  if (!list) return undefined;
  const out: string[] = [];
  for (const id of list) {
    const resolved = getArmoryWeapon(id) ? id : resolveLegacyWeapon(id)?.id;
    if (resolved && getArmoryWeapon(resolved) && !out.includes(resolved)) out.push(resolved);
  }
  return out;
};

const sanitizeNumRecord = (raw: unknown): Record<string, number> | undefined => {
  if (!isPlainRecord(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = Math.floor(v);
  }
  return out;
};

const sanitizeStringArrayMap = (raw: unknown): Record<string, string[]> | undefined => {
  if (!isPlainRecord(raw)) return undefined;
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw)) {
    const arr = sanitizeStringArray(v);
    if (arr && arr.length > 0) out[k] = arr;
  }
  return out;
};

/**
 * Safely hydrate a partial/untrusted social replay save snapshot without crashing
 * `getFighter` / `startingLoadout` and without destructively pruning the player's
 * recorded build/loadout.
 */
const sanitizeReplaySaveSnapshot = (
  baseSave: AdventureSave,
  raw: Record<string, unknown>,
): AdventureSave => {
  const selectedFighter =
    typeof raw.selectedFighter === 'string' && raw.selectedFighter
      ? migrateCharacterName(raw.selectedFighter)
      : baseSave.selectedFighter;
  const unlockedFighters = Array.isArray(raw.unlockedFighters)
    ? [...new Set(raw.unlockedFighters.filter((x): x is string => typeof x === 'string' && x.length > 0).map(x => migrateCharacterName(x)))]
    : baseSave.unlockedFighters;
  if (!unlockedFighters.includes(selectedFighter)) unlockedFighters.push(selectedFighter);

  const charms = sanitizeWeaponList(raw.charms) ?? baseSave.charms;
  const armory = sanitizeWeaponList(raw.armory) ?? [...new Set([...baseSave.armory, ...charms])];
  const fullArmory = [...new Set([...armory, ...charms])];

  let equippedEvolutions = baseSave.equippedEvolutions;
  if (isPlainRecord(raw.equippedEvolutions)) {
    const nextEvos: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw.equippedEvolutions)) {
      if (typeof k === 'string' && k && typeof v === 'string' && v) {
        const wid = getArmoryWeapon(k) ? k : resolveLegacyWeapon(k)?.id;
        if (wid && getArmoryWeapon(wid)) nextEvos[wid] = normalizeLegacyEvolutionId(v);
      }
    }
    equippedEvolutions = nextEvos;
  }

  let weaponTuning = baseSave.weaponTuning;
  if (isPlainRecord(raw.weaponTuning)) {
    const nextTuning: Record<string, Record<string, number>> = {};
    for (const [k, v] of Object.entries(raw.weaponTuning)) {
      const wid = getArmoryWeapon(k) ? k : resolveLegacyWeapon(k)?.id;
      const stats = sanitizeNumRecord(v);
      if (wid && stats && Object.keys(stats).length > 0) nextTuning[wid] = stats;
    }
    weaponTuning = nextTuning;
  }

  const unlockedWeaponEvolutions = Array.isArray(raw.unlockedWeaponEvolutions)
    ? [...new Set(raw.unlockedWeaponEvolutions.filter((x): x is string => typeof x === 'string' && x.length > 0).map(normalizeLegacyEvolutionId))]
    : baseSave.unlockedWeaponEvolutions;

  return {
    ...baseSave,
    selectedFighter,
    unlockedFighters,
    armory: fullArmory,
    charms,
    upgrades: sanitizeNumRecord(raw.upgrades) ?? baseSave.upgrades,
    stars: sanitizeNumRecord(raw.stars) ?? baseSave.stars,
    clearedLevels: sanitizeStringArray(raw.clearedLevels) ?? baseSave.clearedLevels,
    completedChallenges: sanitizeStringArrayMap(raw.completedChallenges) ?? baseSave.completedChallenges,
    activeChallengeToggles: sanitizeStringArrayMap(raw.activeChallengeToggles) ?? baseSave.activeChallengeToggles,
    completedBounties: sanitizeStringArray(raw.completedBounties) ?? baseSave.completedBounties,
    seenMechanics: sanitizeStringArray(raw.seenMechanics) ?? baseSave.seenMechanics,
    unlockedWeaponEvolutions,
    equippedEvolutions,
    weaponUpgrades: sanitizeNumRecord(raw.weaponUpgrades) ?? baseSave.weaponUpgrades,
    weaponTuning,
    legacyWeaponTiers: sanitizeNumRecord(raw.legacyWeaponTiers) ?? baseSave.legacyWeaponTiers,
    consecutiveLosses: sanitizeNumRecord(raw.consecutiveLosses) ?? baseSave.consecutiveLosses,
    tailwindActive: typeof raw.tailwindActive === 'boolean' ? raw.tailwindActive : baseSave.tailwindActive,
    coinsUnlocked: typeof raw.coinsUnlocked === 'boolean' ? raw.coinsUnlocked : baseSave.coinsUnlocked,
    workshopUnlocked: typeof raw.workshopUnlocked === 'boolean' ? raw.workshopUnlocked : baseSave.workshopUnlocked,
  };
};

/**
 * Parse a `SocialReplayResponse` (or compatible bundle) into its verified
 * `FightRecording`, `LevelDef`, hydrated `AdventureSave`, and optional frozen
 * `WardrobeLoadout` in one canonical place.
 */
export function parseSocialReplayBundle(
  replay: SocialReplayBundleInput | null | undefined,
): ParsedSocialReplayBundle | null {
  const bundle = replay?.replayBundle;
  if (!replay || !bundle?.recordingJson) return null;

  let recording: FightRecording;
  try {
    const parsed = JSON.parse(bundle.recordingJson) as FightRecording;
    if (!parsed || !Array.isArray(parsed.actions)) return null;
    recording = parsed;
  } catch {
    return null;
  }

  let level: LevelDef | null = null;
  if (bundle.levelSnapshotJson) {
    try {
      const parsed = JSON.parse(bundle.levelSnapshotJson) as LevelDef;
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.foes)) {
        level = parsed;
      }
    } catch {
      level = null;
    }
  }
  if (!level) {
    const levelId = replay.build?.levelId ?? (replay.scope ? replay.scope.replace(/^adventure:/, '') : '');
    if (levelId) {
      try {
        level = getLevel(levelId);
      } catch {
        level = null;
      }
    }
  }
  if (!level) return null;

  let rawSaveSnapshot: Record<string, unknown> | null = null;
  if (bundle.saveSnapshotJson) {
    try {
      const parsed = JSON.parse(bundle.saveSnapshotJson) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        rawSaveSnapshot = parsed as Record<string, unknown>;
      }
    } catch {
      rawSaveSnapshot = null;
    }
  }

  const baseSave = createNewSave();
  const save: AdventureSave = rawSaveSnapshot
    ? sanitizeReplaySaveSnapshot(baseSave, rawSaveSnapshot)
    : baseSave;

  const frozenWardrobe = extractFrozenWardrobe(
    replay.appearance,
    replay.wardrobe,
    replay.build?.appearance,
    replay.build?.wardrobe,
    replay.build?.loadout,
    rawSaveSnapshot?.frozenWardrobe,
    rawSaveSnapshot?.wardrobe,
    rawSaveSnapshot?.loadout,
    rawSaveSnapshot?.appearance,
  );

  return {
    recording,
    level,
    save,
    rawSaveSnapshot,
    frozenWardrobe,
  };
}

function createPreviewEnemy(snapshot: MoveSnapshot): EnemyInstance {
  return {
    name: snapshot.foeName,
    icon: snapshot.foeIcon,
    tier: snapshot.foeTier ?? 1,
    description: '',
    defeatConditionText: '',
    onRoundStart: () => ({ cardModifications: [], events: [] }),
    onTick: () => ({
      scoreDelta: 0,
      healthDelta: 0,
      timeDelta: 0,
      cardsToRemove: [],
      cardModifications: [],
      cardsToFlip: [],
      events: [],
      instantDeath: false,
    }),
    onValidMatch: () => ({
      timeDelta: 0,
      pointsMultiplier: 1,
      cardsToRemove: [],
      cardsToFlip: [],
      events: [],
    }),
    onInvalidMatch: () => ({
      timeDelta: 0,
      pointsMultiplier: 1,
      cardsToRemove: [],
      cardsToFlip: [],
      events: [],
    }),
    onCardDraw: card => card,
    checkDefeatCondition: () => false,
    onRoundEnd: () => {},
    getUIModifiers: () => ({}),
    getStatModifiers: () => ({}),
  };
}

function createPreviewRoundStats(boardLen: number): RoundStats {
  return {
    totalMatches: 0,
    currentStreak: 0,
    maxStreak: 0,
    invalidMatches: 0,
    matchTimes: [],
    timeRemaining: 0,
    cardsRemaining: boardLen,
    tripleCardsCleared: 0,
    faceDownCardsMatched: 0,
    bombsDefused: 0,
    countdownCardsMatched: 0,
    shapesMatched: new Set(),
    colorsMatched: new Set(),
    colorMatchCounts: new Map(),
    allDifferentMatches: 0,
    allSameColorMatches: 0,
    squiggleMatches: 0,
    hintsUsed: 0,
    hintsRemaining: 0,
    damageReceived: 0,
    weaponEffectsTriggered: new Set(),
    currentScore: 0,
    targetScore: 0,
    timeGainTriggersThisRound: 0,
    timeGainTriggerCapBonus: 0,
    consecutiveInvalidMatches: 0,
    prismaticPerfectionTriggered: false,
    tabulaRasaTriggered: false,
  };
}

/**
 * Build a complete, strongly-typed preview `RunState` from a `MoveSnapshot`
 * (using the real `createEmptySynergyCounters()`, `createInitialFightMetrics()`,
 * `initGear()`, and `restingPassiveState()`) for `MultiplierIgnition`,
 * `BattleReplayStage`, and `HighlightStageModal` — zero `as unknown as RunState` stubs.
 */
export function buildPreviewRunState(
  snapshot: MoveSnapshot,
  overrides?: {
    equippedEvolutions?: Record<string, string>;
    unlockedWeaponEvolutions?: readonly string[];
    level?: LevelDef;
  },
): RunState {
  // Fast path: when a full authentic `RunState` was captured during replay, reuse it verbatim!
  const authentic = snapshot.stateAfter ?? snapshot.stateBefore;
  if (authentic) {
    return {
      ...authentic,
      ...(overrides?.level ? { level: overrides.level } : {}),
      equippedEvolutions: {
        ...authentic.equippedEvolutions,
        ...(snapshot.equippedEvolutions ?? {}),
        ...(overrides?.equippedEvolutions ?? {}),
      },
      unlockedWeaponEvolutions: [
        ...(overrides?.unlockedWeaponEvolutions ??
          snapshot.unlockedWeaponEvolutions ??
          authentic.unlockedWeaponEvolutions),
      ],
      lastSetIgnition: snapshot.ignition ?? authentic.lastSetIgnition,
    };
  }

  const boardSize = Math.max(1, snapshot.boardBefore.length);
  const zeroSynergy = createEmptySynergyCounters();
  const metrics = createInitialFightMetrics(boardSize);
  const baseLevel = getLevel('1-1');
  const fallbackLevel: LevelDef = overrides?.level ?? {
    ...baseLevel,
    id: 'preview',
    name: snapshot.foeName,
    biome: snapshot.biomeId ?? baseLevel.biome,
    rules: { ...baseLevel.rules, boardSize },
  };
  const hearts = snapshot.heartsBefore ?? snapshot.entry.hearts;
  const maxHearts = snapshot.maxHearts ?? snapshot.entry.hearts;

  return {
    level: fallbackLevel,
    fighter: snapshot.fighter,
    features: new Set(),
    rng: 1,
    attributes: fallbackLevel.rules.attributes,
    deck: [],
    board: [...snapshot.boardBefore],
    connections: snapshot.connections ? [...snapshot.connections] : [],
    slotBonus: snapshot.slotBonus ? [...snapshot.slotBonus] : undefined,
    stats: { ...DEFAULT_PLAYER_STATS },
    baseChances: {},
    weapons: [...snapshot.weapons],
    hearts,
    maxHearts,
    shields: 0,
    waveShields: 0,
    wave: snapshot.entry.wave,
    foe: createPreviewEnemy(snapshot),
    foeName: snapshot.foeName,
    foeIcon: snapshot.foeIcon,
    foeHp: snapshot.foeHpBefore,
    foeMaxHp: Math.max(1, snapshot.foeMaxHp),
    totalDamage: snapshot.entry.damage,
    biggestHit: snapshot.entry.damage,
    matches: 0,
    manualMatches: 0,
    mistakes: 0,
    cleanStreak: 0,
    maxCleanStreak: 0,
    movesLeft: null,
    timeLeft: null,
    timeCap: null,
    timeBank: null,
    gear: initGear(),
    growth: {},
    synergy: zeroSynergy,
    synergyPeak: { ...zeroSynergy },
    fightBaseDamageBonus: 0,
    growthMemo: { lastSetColor: null, lastHintAtMs: null },
    manualHintCardIds: [],
    elapsedMs: snapshot.entry.t,
    lastMatchAtMs: snapshot.entry.t,
    realElapsedMs: snapshot.entry.t,
    lastMatchRealMs: snapshot.entry.t,
    replacing: [],
    coins: 0,
    status: snapshot.foeHpAfter <= 0 ? 'won' : 'playing',
    endReason: snapshot.foeHpAfter <= 0 ? 'defeated' : null,
    challengeMet: false,
    roundStats: createPreviewRoundStats(boardSize),
    events: [...snapshot.events],
    eventSeq: snapshot.events.length,
    log: [snapshot.entry],
    bonusDamagePerMatch: 0,
    coinBonusPercent: 0,
    armory: [],
    weaponBuilds: {},
    passives: [],
    passive: restingPassiveState(),
    ruleState: {},
    doubleNext: 0,
    nextSetMultiplier: 1,
    frozenMs: 0,
    simplified: null,
    surge: snapshot.surge ?? null,
    combo: snapshot.entry.set?.combo ?? 0,
    maxCombo: snapshot.entry.set?.combo ?? 0,
    setsThisWave: 0,
    overkillDamage: 0,
    purityChain: 0,
    lastDiffCount: snapshot.entry.set?.diffTraits ?? 0,
    maxPurityChain: 0,
    purityChainsTriggered: 0,
    threeStepPuritiesTriggered: 0,
    equippedEvolutions: {
      ...(snapshot.equippedEvolutions ?? {}),
      ...(overrides?.equippedEvolutions ?? {}),
    },
    unlockedWeaponEvolutions: [
      ...(overrides?.unlockedWeaponEvolutions ?? snapshot.unlockedWeaponEvolutions ?? []),
    ],
    weaponEvolutions: snapshot.weaponEvolutions ? [...snapshot.weaponEvolutions] : [],
    ...(snapshot.weaponSwaps && snapshot.weaponSwaps.length > 0 ? { weaponSwaps: [...snapshot.weaponSwaps] } : {}),
    evolutionsTriggered: 0,
    evoCounter: 0,
    evolutionLabTier: 0,
    forgedEvolutions: [],
    timeBombIds: [],
    hazardRefills: { timeBombs: 0, snares: 0 },
    colorSets: { red: 0, green: 0, purple: 0 },
    trapsDefused: 0,
    explosionsTriggered: 0,
    bonusCardsMatched: 0,
    fightMetrics: metrics,
    parry: null,
    parriesLanded: 0,
    perfectParriesLanded: 0,
    lastSetIgnition: snapshot.ignition,
  };
}
