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
import type { Card, CharacterName, Weapon } from '@/types';
import type { FightReplayData } from '../history';
import { resolveRunReliefOptions } from '../data/relief';
import type { AdventureSave, FightLogEntry, LevelDef, RunEvent, RunState, SetFollowUpItem, SetIgnition } from '../types';
import { createRun, runReducer, type RunAction } from './run';

/** Bump when the recording format changes (not when the engine does: `appVersion` covers that). */
export const RECORDING_FORMAT = 1;

export type RecordedAction =
  | { type: 'TICK'; ms: number; n: number }
  | { at: number; a: Record<string, unknown> };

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

/** Undo squeeze against the replay's own state. */
const inflate = (v: unknown, s: Where): unknown => {
  if (typeof v === 'string') return v.startsWith('@') ? cardAt(s, v.slice(1))?.id ?? v : v;
  if (Array.isArray(v)) return v.map(x => inflate(x, s));
  if (typeof v === 'object' && v !== null) {
    const o = v as Record<string, unknown>;
    if (typeof o.$c === 'string') return cardAt(s, o.$c);
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) if (k !== '$id') out[k] = inflate(x, s);
    if (typeof o.$id === 'string') out.id = cardAt(s, o.$id)?.id ?? o.$id;
    return out;
  }
  return v;
};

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
    before: Pick<RunState, 'elapsedMs' | 'board' | 'deck'>
  ) {
    if (action.type === 'CLEAR_EVENTS') return;
    if (action.type === 'TICK') {
      const last = this.actions[this.actions.length - 1];
      if (last && 'type' in last && last.ms === action.ms) last.n += 1;
      else this.actions.push({ type: 'TICK', ms: action.ms, n: 1 });
      return;
    }

    this.actions.push({ at: before.elapsedMs, a: squeeze(action, before, placesOf(before)) as Record<string, unknown> });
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
export const replayFight = (level: LevelDef, save: AdventureSave, rec: FightRecording): RunState => {
  const relief = resolveRunReliefOptions(level, save);
  let s = createRun(level, save, { seed: rec.seed, relief });
  for (const entry of rec.actions) {
    if ('type' in entry) {
      for (let i = 0; i < entry.n; i++) s = runReducer(s, { type: 'TICK', ms: entry.ms });
      continue;
    }
    s = runReducer(s, inflate(entry.a, s) as RunAction);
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
}

/** Attach real `Card` objects from `board` onto emitted events so `FxStage` throws authentic Cards (never red placeholder dots). */
const attachEventCards = (events: readonly RunEvent[], board: readonly Card[]): RunEvent[] =>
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
): MoveSnapshot => ({
  moveIndex,
  entry: after.log[moveIndex],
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
});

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

  const captureNewlyLogged = (before: RunState, after: RunState, prevLogLen: number, prevEventSeq: number) => {
    for (let idx = prevLogLen; idx < after.log.length; idx++) {
      if (wanted.has(idx) && !snapshots.has(idx)) {
        snapshots.set(idx, snapshotOfStep(idx, before, after, prevEventSeq, level.biome));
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
    });
  }

  for (const recEntry of rec.actions) {
    if ('type' in recEntry) {
      for (let i = 0; i < recEntry.n; i++) {
        const before = s;
        const prevLogLen = before.log.length;
        const prevEventSeq = before.eventSeq;
        s = runReducer(s, { type: 'TICK', ms: recEntry.ms });
        if (s.log.length > prevLogLen) {
          captureNewlyLogged(before, s, prevLogLen, prevEventSeq);
        }
      }
      continue;
    }

    const before = s;
    const prevLogLen = before.log.length;
    const prevEventSeq = before.eventSeq;
    s = runReducer(s, inflate(recEntry.a, s) as RunAction);
    if (s.log.length > prevLogLen) {
      captureNewlyLogged(before, s, prevLogLen, prevEventSeq);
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
      followUps.push({
        label: line.source ?? line.text ?? line.type,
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
