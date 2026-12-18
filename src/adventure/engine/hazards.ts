/**
 * Level traps (spec §7): Time Bombs / Countdowns tick down and hurt when they go off;
 * Snares hurt when matched and are defused by matching the safe neighbor card they point at.
 * Defusing any heart-damaging trap (Time Bomb, Countdown, Snare) triggers a 3×3 "Uno Reverse"
 * counter-blast centered on the trap's slot (+10 base damage per card removed, up to 9×10 = +90!).
 * Placement lives in fight.ts because every refill can bring one.
 */
import type { Card } from '@/types';
import type { FightLogMathItem } from '../types';
import {
  bumpSynergy, consumeTriggeredConnections, emit, enqueue, GRID_COLS, hurt, notifyEvoEvent,
  placeSnare, placeTimeBomb, recycle, snareTarget, syncTraps, updateCards, wipeBoard, type Draft,
} from './fight';

export const TRAP_REVERSE_DAMAGE_PER_CARD = 10;
export const BOMB_DEFUSE_BASE_DAMAGE = 8;
export const BOMB_DEFUSE_HOT_DAMAGE = 14;
export const BOMB_DEFUSE_CLUTCH_DAMAGE = 24;
export const BOMB_HOT_THRESHOLD_SEC = 8;
export const BOMB_CLUTCH_THRESHOLD_SEC = 5;

export interface SprungSnareEntry {
  slot: number;
  card: Card;
}

export interface ResolveTrapsResult {
  bonus: number;
  sprung: number;
  sprungSlots: SprungSnareEntry[];
  blastSlots: number[];
  items: FightLogMathItem[];
}

/** Collect all board slot indices in the 3×3 zone centered on `centerSlot` (`|dr| <= 1 && |dc| <= 1`). */
export const trapReverseZoneSlots = (centerSlot: number, boardLength: number, cols = GRID_COLS): number[] => {
  if (centerSlot < 0 || centerSlot >= boardLength || cols <= 0) return [];
  const centerR = Math.floor(centerSlot / cols);
  const centerC = centerSlot % cols;
  const out: number[] = [];
  for (let i = 0; i < boardLength; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    if (Math.abs(r - centerR) <= 1 && Math.abs(c - centerC) <= 1) {
      out.push(i);
    }
  }
  return out;
};

const defused = (
  d: Draft,
  kind: 'bomb' | 'snare',
  bonus: number | undefined,
  slots: number[],
  cards?: (Card | null)[],
  clutch = false
) => {
  d.trapsDefused += 1;
  d.fightMetrics.trapsDefused += 1;
  bumpSynergy(d, 'hazards', clutch ? 2 : 1);
  emit(
    d,
    'trap_defused',
    bonus,
    kind,
    slots.length > 0 ? { slots, ...(cards ? { cards } : {}) } : undefined
  );
  enqueue(d, 'trapDefused');
  notifyEvoEvent(d, { on: 'hazard', hazardKind: kind });
};

/**
 * Traps touched by the Set being scored.
 * Defusing a heart-damaging trap (Time Bomb, Countdown, or Snare via its safe neighbor)
 * blasts the 3×3 zone centered on the trap's slot for +10 base damage per card removed
 * (up to 9 cards = +90 base damage!). Passive Face-Down / Dud cards do NOT trigger this.
 */
export const resolveTrapsOnSet = (
  d: Draft,
  matched: Card[]
): ResolveTrapsResult => {
  const ids = new Set(matched.map(c => c.id));
  let bonus = 0;
  let sprung = 0;
  const sprungSlots: SprungSnareEntry[] = [];
  const items: FightLogMathItem[] = [];
  const claimedZoneSlots = new Set<number>();
  const blastSlotSet = new Set<number>();

  const applyUnoReverseZone = (trapSlot: number, kind: 'bomb' | 'snare', clutch = false) => {
    const rawZone = trapSlot >= 0 ? trapReverseZoneSlots(trapSlot, d.board.length, GRID_COLS) : [];
    const freshSlots = rawZone.filter(
      i => d.board[i] != null && !d.board[i].giantHostId && !claimedZoneSlots.has(i)
    );
    for (const i of freshSlots) {
      claimedZoneSlots.add(i);
      const card = d.board[i];
      if (card && !ids.has(card.id) && !d.replacing.includes(card.id)) {
        blastSlotSet.add(i);
      }
    }
    const cardCount = freshSlots.length;
    const dmg = cardCount * TRAP_REVERSE_DAMAGE_PER_CARD;
    if (dmg > 0) {
      const label =
        kind === 'bomb'
          ? `Bomb Reverse! (${cardCount}×${TRAP_REVERSE_DAMAGE_PER_CARD})`
          : `Snare Reverse! (${cardCount}×${TRAP_REVERSE_DAMAGE_PER_CARD})`;
      const note =
        kind === 'bomb'
          ? `3×3 Uno-Reverse bomb blast (${cardCount} cards × ${TRAP_REVERSE_DAMAGE_PER_CARD})`
          : `3×3 Uno-Reverse snare blast (${cardCount} cards × ${TRAP_REVERSE_DAMAGE_PER_CARD})`;
      bonus += dmg;
      items.push({ label, amount: dmg, note, sourceRef: 'bonus:traps' });
    }
    const eventSlots = freshSlots.length > 0 ? freshSlots : trapSlot >= 0 ? [trapSlot] : [];
    const eventCards = eventSlots.map(i => (d.board[i] && !ids.has(d.board[i].id) ? d.board[i] : null));
    defused(d, kind, dmg > 0 ? dmg : undefined, eventSlots, eventCards, clutch);
  };

  // Defuse BOTH stage Time Bombs (`d.timeBombIds`) AND enemy-placed Bombs / Countdowns (`hasBomb`/`hasCountdown`)!
  const bombIds = new Set<string>();
  for (const id of d.timeBombIds) {
    if (ids.has(id)) bombIds.add(id);
  }
  for (const c of matched) {
    const live = d.board.find(b => b.id === c.id) ?? c;
    if (live.hasBomb || live.hasCountdown || c.hasBomb || c.hasCountdown) {
      bombIds.add(c.id);
    }
  }
  if (bombIds.size > 0) {
    const toSec = (raw?: number): number | undefined => {
      if (raw === undefined || !Number.isFinite(raw)) return undefined;
      return raw > 120 ? raw / 1000 : raw;
    };
    const bombInfo = [...bombIds].map(id => {
      const slot = d.board.findIndex(c => c.id === id);
      const live = slot >= 0 ? d.board[slot] : matched.find(c => c.id === id);
      const remaining =
        toSec(live?.countdownTimer) ??
        toSec(live?.bombTimer) ??
        BOMB_HOT_THRESHOLD_SEC;
      return { id, slot, remaining };
    });
    if (d.timeBombIds.length > 0) {
      d.timeBombIds = d.timeBombIds.filter(id => !bombIds.has(id));
    }
    updateCards(
      d,
      d.board
        .map((c, i) => (bombIds.has(c.id) && (c.hasCountdown || c.hasBomb) ? i : -1))
        .filter(i => i >= 0),
      c => ({
        ...c,
        hasCountdown: false,
        countdownTimer: undefined,
        hasBomb: false,
        bombTimer: undefined,
      })
    );
    for (const b of bombInfo) {
      const clutch = b.remaining < BOMB_CLUTCH_THRESHOLD_SEC;
      applyUnoReverseZone(b.slot, 'bomb', clutch);
    }
  }

  const clear: number[] = [];
  d.board.forEach((c, i) => {
    if (!c.snare) return;
    const t = snareTarget(i, c.snare, d.board.length);
    if (t !== null && ids.has(d.board[t].id)) {
      clear.push(i);
      applyUnoReverseZone(i, 'snare');
    } else if (ids.has(c.id)) {
      clear.push(i);
      sprung += 1;
      sprungSlots.push({ slot: i, card: c });
    }
  });
  updateCards(d, clear, c => ({ ...c, snare: undefined }));
  return { bonus, sprung, sprungSlots, blastSlots: [...blastSlotSet].sort((a, b) => a - b), items };
};

/**
 * Synchronously blast & replace all non-matched cards caught in a 3×3 Uno-Reverse trap defusal zone
 * (respecting FX_BUDGET synchronous resolution and cleanly sweeping caught hazards/duds/face-down cards).
 */
export const executeTrapReverseBlast = (d: Draft, blastSlots: readonly number[]): number => {
  const liveSlots = [...new Set(blastSlots)]
    .filter(
      i =>
        i >= 0 &&
        i < d.board.length &&
        d.board[i] != null &&
        !d.board[i].giantHostId &&
        !d.replacing.includes(d.board[i].id)
    )
    .sort((a, b) => a - b);
  if (liveSlots.length === 0) return 0;

  const blastedIds = new Set(liveSlots.map(i => d.board[i].id));
  if (d.timeBombIds.length > 0) {
    d.timeBombIds = d.timeBombIds.filter(id => !blastedIds.has(id));
  }
  const consumedLinks = consumeTriggeredConnections(d, new Set(liveSlots), { deferRefill: true });
  if (consumedLinks.snappedCount > 0) {
    d.fightMetrics.linksDestroyed += consumedLinks.snappedCount;
    bumpSynergy(d, 'links', consumedLinks.snappedCount);
  }
  d._turnCardsDestroyed += liveSlots.length;
  bumpSynergy(d, 'destruction', liveSlots.length);

  recycle(d, liveSlots, { skipFoeDrawEffects: true, quiet: true });
  syncTraps(d);
  return liveSlots.length;
};

/** Sprung snares bite after the Set has landed (so the lost heart doesn't feed this Set). */
export const springSnares = (d: Draft, sprung: number | readonly SprungSnareEntry[]) => {
  if (typeof sprung === 'number') {
    for (let k = 0; k < sprung; k++) {
      emit(d, 'trap_sprung', 1, 'snare');
      hurt(d, 1, 'snare');
    }
    return;
  }
  for (const entry of sprung) {
    emit(d, 'trap_sprung', 1, 'snare', { slots: [entry.slot], cards: [entry.card] });
    hurt(d, 1, { source: 'snare', slots: [entry.slot], cards: [entry.card] });
  }
};

/** Fuses burn down (in seconds); a bomb that goes off costs a heart and its card is replaced. */
export const tickTimeBombs = (d: Draft, ms: number) => {
  if (d.timeBombIds.length === 0) return;
  const ids = new Set(d.timeBombIds);
  const expired: number[] = [];
  d.board = d.board.map((c, i) => {
    if (!ids.has(c.id) || !c.hasCountdown || d.replacing.includes(c.id)) return c;
    const left = Math.max(0, (c.countdownTimer ?? 0) - ms / 1000);
    if (left <= 0) expired.push(i);
    return { ...c, countdownTimer: left };
  });
  if (expired.length === 0) return;
  const expiredCards = expired.map(i => d.board[i]);
  const gone = new Set(expiredCards.map(c => c.id));
  d.timeBombIds = d.timeBombIds.filter(id => !gone.has(id));
  updateCards(d, expired, c => ({ ...c, hasCountdown: false, countdownTimer: undefined }));
  expired.forEach((i, k) => {
    const card = expiredCards[k];
    emit(d, 'trap_sprung', 1, 'bomb', { slots: [i], cards: [card] });
    hurt(d, 1, { source: 'time_bomb', slots: [i], cards: [card] });
  });
  // Re-locate expired cards by ID in case `hurt` triggered a board-mutating onHealthLoss rule (e.g. Falling Tiles / Neat Freak)
  const stillPresent = d.board
    .map((c, idx) => (gone.has(c.id) ? idx : -1))
    .filter(idx => idx >= 0);
  if (stillPresent.length > 0) recycle(d, stillPresent);
};

/** Each fight opens with one trap of every kind the level uses. */
export const placeOpeningTraps = (d: Draft) => {
  const all = d.board.map((_, i) => i);
  if (d.level.rules.hazards?.timeBombs) placeTimeBomb(d, all);
  if (d.level.rules.hazards?.snares) placeSnare(d, all);
};

/** Cleanse executes a full clean Board Wipe (destroying every card including locked, defusing all bombs/snares). */
export const cleanseBoard = (d: Draft) => {
  wipeBoard(d, { includeLocked: true });
};
