/**
 * Level traps (spec §7): Time Bombs tick down and hurt when they go off;
 * Snares hurt when matched and are defused by matching the card they point at.
 * Placement lives in fight.ts because every refill can bring one.
 */
import type { Card } from '@/types';
import type { FightLogMathItem } from '../types';
import {
  bumpSynergy, emit, enqueue, hurt, notifyEvoEvent, placeSnare, placeTimeBomb,
  recycle, snareTarget, SNARE_DEFUSE_DAMAGE, updateCards, wipeBoard, type Draft,
} from './fight';

export const BOMB_DEFUSE_BASE_DAMAGE = 8;
export const BOMB_DEFUSE_HOT_DAMAGE = 14;
export const BOMB_DEFUSE_CLUTCH_DAMAGE = 24;
export const BOMB_HOT_THRESHOLD_SEC = 8;
export const BOMB_CLUTCH_THRESHOLD_SEC = 5;

const defused = (d: Draft, kind: 'bomb' | 'snare', bonus?: number, slot?: number, clutch = false) => {
  d.trapsDefused += 1;
  d.fightMetrics.trapsDefused += 1;
  bumpSynergy(d, 'hazards', clutch ? 2 : 1);
  emit(d, 'trap_defused', bonus, kind, slot === undefined ? undefined : { slots: [slot] });
  enqueue(d, 'trapDefused');
  notifyEvoEvent(d, { on: 'hazard', hazardKind: kind });
};

/**
 * Traps touched by the Set being scored. Defusing a Time Bomb hurls it at the foe
 * for elevated fuse-proximity bonus damage (+8 / +14 hot / +24 clutch); a Set
 * that includes the card a snare points at defuses it for +8 damage.
 */
export const resolveTrapsOnSet = (
  d: Draft,
  matched: Card[]
): { bonus: number; sprung: number; items: FightLogMathItem[] } => {
  const ids = new Set(matched.map(c => c.id));
  let bonus = 0;
  let sprung = 0;
  const items: FightLogMathItem[] = [];

  const timeBombSet = new Set(d.timeBombIds);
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
      return { id, slot, remaining, wasStageBomb: timeBombSet.has(id) };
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
      let dmg = BOMB_DEFUSE_BASE_DAMAGE;
      let label = 'Bomb Throw';
      let note = 'defused bomb hurled at foe';
      let clutch = false;
      if (b.remaining < BOMB_CLUTCH_THRESHOLD_SEC) {
        dmg = BOMB_DEFUSE_CLUTCH_DAMAGE;
        label = 'Clutch Defuse!';
        note = 'bomb thrown with <5s left (+2 Hazards)';
        clutch = true;
      } else if (b.remaining < BOMB_HOT_THRESHOLD_SEC) {
        dmg = BOMB_DEFUSE_HOT_DAMAGE;
        label = 'Hot Defuse!';
        note = 'bomb thrown with <8s left';
      }
      bonus += dmg;
      items.push({ label, amount: dmg, note });
      defused(d, 'bomb', dmg, b.slot >= 0 ? b.slot : undefined, clutch);
    }
  }

  const clear: number[] = [];
  d.board.forEach((c, i) => {
    if (!c.snare) return;
    const t = snareTarget(i, c.snare, d.board.length);
    if (t !== null && ids.has(d.board[t].id)) {
      bonus += SNARE_DEFUSE_DAMAGE;
      items.push({ label: 'Snare Defused', amount: SNARE_DEFUSE_DAMAGE, note: 'cleared snare trap' });
      clear.push(i);
      defused(d, 'snare', SNARE_DEFUSE_DAMAGE, i);
    } else if (ids.has(c.id)) {
      clear.push(i);
      sprung += 1;
    }
  });
  updateCards(d, clear, c => ({ ...c, snare: undefined }));
  return { bonus, sprung, items };
};

/** Sprung snares bite after the Set has landed (so the lost heart doesn't feed this Set). */
export const springSnares = (d: Draft, n: number) => {
  for (let k = 0; k < n; k++) {
    emit(d, 'trap_sprung', 1, 'snare');
    hurt(d, 1);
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
  const gone = new Set(expired.map(i => d.board[i].id));
  d.timeBombIds = d.timeBombIds.filter(id => !gone.has(id));
  updateCards(d, expired, c => ({ ...c, hasCountdown: false, countdownTimer: undefined }));
  expired.forEach(i => {
    emit(d, 'trap_sprung', 1, 'bomb', { slots: [i], cards: [d.board[i]] });
    hurt(d, 1);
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
