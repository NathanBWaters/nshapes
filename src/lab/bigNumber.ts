/** The one number of a Set, adding up in the middle of the board: how hot it is, how big, how hard each hit kicks it. */

import type { ComboState } from './combo';

export type BigHeat = 0 | 1 | 2 | 3 | 4;

export interface BigNumberState {
  /** One per Set. */
  id: number;
  /** Goes up on every step of the chain, whether it adds damage or not. */
  beat: number;
  total: number;
  coins: number;
  /** Which items did it, in order, and what they raised. */
  combo: ComboState;
  /** `total` as a share of the foe's health (of your part of it, in a party). */
  share: number;
  /** The chain is over: this is the number the Set is worth. */
  final: boolean;
  /** It has passed every earlier Set of this climb. */
  best: boolean;
  /** This Set beats the foe: the number stays for the slow motion. */
  ko: boolean;
  /** How long it stays once final. */
  holdMs: number;
  /** The player is back on the board: get out of the way. */
  leaving: boolean;
}

/**
 * Shares of the foe's health where the number gets hotter. From 5,587 Sets of 150 bot climbs: half take 15% or more,
 * a quarter 23%, one in twenty 40%. So white-hot stays rare on every floor, however big the numbers get.
 */
export const HEAT_AT = [0.08, 0.15, 0.25, 0.4] as const;

export const bigHeat = (share: number): BigHeat => HEAT_AT.filter(at => share >= at).length as BigHeat;

/** Numeral height in points: every hit makes it bigger, up to the share where it is white-hot. */
export const NUMERAL_MIN = 84;
export const NUMERAL_MAX = 140;
export const numeralSize = (share: number): number =>
  NUMERAL_MIN + (NUMERAL_MAX - NUMERAL_MIN) * Math.sqrt(Math.min(1, Math.max(0, share) / HEAT_AT[3]));

/** Fill and the darker paper under it. The hottest number has one colour per numeral. */
export const HEAT_PAPER: readonly { fill: string; under: string }[] = [
  { fill: '#F5B21A', under: '#A35A0B' },
  { fill: '#F5821F', under: '#9A3412' },
  { fill: '#E3342F', under: '#7F1D1D' },
  { fill: '#A034E8', under: '#4C1D95' },
  { fill: '#E3342F', under: '#7F1D1D' },
];
export const WHITE_HOT: readonly { fill: string; under: string }[] = [
  { fill: '#E3342F', under: '#7F1D1D' }, { fill: '#F5821F', under: '#9A3412' }, { fill: '#F5B21A', under: '#A35A0B' },
  { fill: '#22A652', under: '#14532D' }, { fill: '#2B7DE9', under: '#1E3A8A' }, { fill: '#A034E8', under: '#4C1D95' },
];

/** How far a hit throws the number: a scratch nudges it, a hit worth a sixth of the foe is a real blow. */
export const bigKick = (addedShare: number): number =>
  addedShare <= 0 ? 0.05 : Math.min(0.42, 0.13 + addedShare * 1.8);

export interface Glyph { char: string; x: number; tilt: number; lift: number; digit: number }

const ADVANCE = 0.64;
const COMMA = 0.3;
const TILT = [-3.5, 2.5, -1.5, 3.5, -2.5, 1.5] as const;
const LIFT = [0, 0.025, -0.015, 0.02, -0.02, 0.01] as const;

/** Numerals set by hand: each one a little crooked. Counted from the right, so a numeral keeps its tilt when the number grows. */
export const layoutNumerals = (value: number): { glyphs: Glyph[]; width: number } => {
  const text = Math.max(0, Math.round(value)).toLocaleString('en-US');
  const digits = text.replace(/\D/g, '').length;
  let x = 0;
  let seen = 0;
  const glyphs = [...text].map(char => {
    const isDigit = char !== ',';
    const w = isDigit ? ADVANCE : COMMA;
    const fromRight = digits - 1 - seen;
    const g: Glyph = {
      char, x: x + w / 2, digit: seen,
      tilt: isDigit ? TILT[fromRight % TILT.length] : 0, lift: isDigit ? LIFT[fromRight % LIFT.length] : 0,
    };
    x += w;
    if (isDigit) seen += 1;
    return g;
  });
  return { glyphs, width: x };
};

/** What the numerals show on each tick while they roll from one total to the next. The last one is always the total. */
export const rollValues = (from: number, to: number, ticks: number): number[] => {
  if (to === from || ticks <= 1) return [to];
  return Array.from({ length: ticks }, (_, i) => {
    const u = (i + 1) / ticks;
    return i === ticks - 1 ? to : Math.round(from + (to - from) * (1 - (1 - u) * (1 - u)));
  });
};

/** Always the same "random" number for the same seed, so a drawing never changes between two renders. */
const noise = (n: number): number => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** Spikes cut by hand: no two the same length, none quite where it should be. Each `drawing` is another go at the same star. */
export const raggedStar = (spikes: number, outer: number, inner: number, wild: number, drawing: number, cx: number, cy = cx): string =>
  Array.from({ length: spikes * 2 }, (_, i) => {
    const tip = i % 2 === 0;
    const n = noise(i + drawing * 53);
    const r = tip ? outer * (1 - wild * n) : inner * (1 + 0.1 * (n - 0.5));
    const a = (Math.PI * (i + (tip ? (noise(i * 3 + drawing * 17) - 0.5) * 0.55 : 0))) / spikes - Math.PI / 2;
    return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');
