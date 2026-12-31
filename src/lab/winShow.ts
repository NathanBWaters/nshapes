/**
 * The timetable of the win screen. Pictures and sounds both read it, so a coin and its note, or an item and its hit,
 * cannot drift apart. All times are ms after the screen opens.
 */
import { GROWTH, MS, WIN_SCREEN as W } from '@/utils/motion';

export interface WinShow {
  /** When each coin drops into the purse. */
  coins: number[];
  /** The purse is full. */
  purse: number;
  /** When each place of the podium is taken, the best one first in the list and last in time. */
  places: number[];
  /** The breath before the best one. */
  hush: number;
  /** The rest comes up: what grew, and the question. */
  rest: number;
  /** When each number that grew starts to count. */
  grew: number[];
  end: number;
}

export const winShow = (coins: number, places: number, grew: number): WinShow => {
  const n = coins > 0 ? Math.min(coins, Math.max(W.coinsMin, Math.min(W.coinsMax, Math.round(coins / W.coinWorth)))) : 0;
  const first = W.coinFirstMs + W.coinFlyMs;
  const drops = Array.from({ length: n }, (_, i) => first + i * W.coinGapMs);
  const purse = n > 0 ? drops[n - 1] + W.coinGapMs : 0;
  const others = Math.max(0, places - 1);
  const start = purse + W.podiumAfterMs;
  const taken = Array.from({ length: others }, (_, i) => start + (others - 1 - i) * W.placeGapMs);
  const hush = others > 0 ? taken[0] + MS.feedback : start - MS.feedback;
  const best = hush + W.hushMs;
  const rest = places > 0 ? best + W.grewAfterMs : purse + MS.quick;
  const counts = Array.from({ length: grew }, (_, i) => rest + MS.feedback + i * GROWTH.gapMs);
  return {
    coins: drops, purse, places: places > 0 ? [best, ...taken] : [], hush, rest, grew: counts,
    end: grew > 0 ? counts[grew - 1] + GROWTH.countMs : rest + MS.quick,
  };
};

/** How loud the purse closes: 1 for small change, 5 for a fortune. */
export const purseWeight = (coins: number): number => 1 + [90, 140, 220, 360].filter(x => coins >= x).length;
