/**
 * Trit-packed Set math core (base-3 card encoding in 0..242 with precomputed
 * O(1) 243x243 third-card & differing-trait lookup tables).
 *
 * Pure, zero-allocation primitives for everything that looks for Sets.
 */
import type { AttributeName, Card } from '../types';

export const ATTR_BIT_SHAPE = 1;
export const ATTR_BIT_COLOR = 2;
export const ATTR_BIT_NUMBER = 4;
export const ATTR_BIT_SHADING = 8;
export const ATTR_BIT_BACKGROUND = 16;

/** Number of possible base-3 codes across all 5 attributes (3^5 = 243). */
export const MAX_CARD_CODES = 243;

/**
 * O(1) completing third-card LUT:
 * For any two trit-packed card codes `a, b in 0..242`, `THIRD_CODE[a * 243 + b]`
 * is the unique code `c` such that `(a_k + b_k + c_k) === 0 (mod 3)` on every trait.
 * Inactive traits have trit 0 on both `a` and `b`, yielding trit 0 in `c`, so
 * this single table works for every attribute subset (1D..5D).
 */
export const THIRD_CODE = new Uint8Array(MAX_CARD_CODES * MAX_CARD_CODES);

/**
 * O(1) differing-trait bitmask LUT:
 * Bit `k` (0=shape, 1=color, 2=number, 3=shading, 4=background) is 1 iff
 * codes `a` and `b` differ in trait `k`. For any valid Set `(a, b, c)`,
 * `DIFF_MASK[a * 243 + b]` equals the exact mask of all-different traits.
 */
export const DIFF_MASK = new Uint8Array(MAX_CARD_CODES * MAX_CARD_CODES);

/** Popcount for 5-bit masks (0..31). */
export const POPCOUNT_5 = new Uint8Array(32);

(() => {
  for (let m = 0; m < 32; m++) {
    let x = m;
    let c = 0;
    while (x) {
      c += x & 1;
      x >>>= 1;
    }
    POPCOUNT_5[m] = c;
  }

  for (let a = 0; a < MAX_CARD_CODES; a++) {
    const a0 = a % 3;
    const a1 = ((a / 3) | 0) % 3;
    const a2 = ((a / 9) | 0) % 3;
    const a3 = ((a / 27) | 0) % 3;
    const a4 = ((a / 81) | 0) % 3;
    const row = a * MAX_CARD_CODES;
    for (let b = 0; b < MAX_CARD_CODES; b++) {
      const b0 = b % 3;
      const b1 = ((b / 3) | 0) % 3;
      const b2 = ((b / 9) | 0) % 3;
      const b3 = ((b / 27) | 0) % 3;
      const b4 = ((b / 81) | 0) % 3;

      const c0 = a0 === b0 ? a0 : 3 - a0 - b0;
      const c1 = a1 === b1 ? a1 : 3 - a1 - b1;
      const c2 = a2 === b2 ? a2 : 3 - a2 - b2;
      const c3 = a3 === b3 ? a3 : 3 - a3 - b3;
      const c4 = a4 === b4 ? a4 : 3 - a4 - b4;

      THIRD_CODE[row + b] = c0 + c1 * 3 + c2 * 9 + c3 * 27 + c4 * 81;
      DIFF_MASK[row + b] =
        (a0 !== b0 ? 1 : 0) |
        (a1 !== b1 ? 2 : 0) |
        (a2 !== b2 ? 4 : 0) |
        (a3 !== b3 ? 8 : 0) |
        (a4 !== b4 ? 16 : 0);
    }
  }
})();

/** Convert an `AttributeName[]` list into a 5-bit attribute mask without allocating. */
export const attrsToMask = (attrs: readonly AttributeName[]): number => {
  let mask = 0;
  for (let i = 0; i < attrs.length; i++) {
    const a = attrs[i];
    if (a === 'shape') mask |= ATTR_BIT_SHAPE;
    else if (a === 'color') mask |= ATTR_BIT_COLOR;
    else if (a === 'number') mask |= ATTR_BIT_NUMBER;
    else if (a === 'shading') mask |= ATTR_BIT_SHADING;
    else if (a === 'background') mask |= ATTR_BIT_BACKGROUND;
  }
  return mask;
};

/** Encode a card's active attributes into a base-3 integer in `0..242`. */
export const encodeCard = (c: Card, mask: number): number => {
  let code = 0;
  if (mask & ATTR_BIT_SHAPE) {
    const s = c.shape;
    if (s === 'squiggle') code += 1;
    else if (s === 'diamond') code += 2;
  }
  if (mask & ATTR_BIT_COLOR) {
    const col = c.color;
    if (col === 'green') code += 3;
    else if (col === 'purple') code += 6;
  }
  if (mask & ATTR_BIT_NUMBER) {
    const num = c.number;
    if (num === 2) code += 9;
    else if (num === 3) code += 18;
  }
  if (mask & ATTR_BIT_SHADING) {
    const sh = c.shading;
    if (sh === 'striped') code += 27;
    else if (sh === 'open') code += 54;
  }
  if (mask & ATTR_BIT_BACKGROUND) {
    const bg = c.background;
    if (bg === 'beige') code += 81;
    else if (bg === 'charcoal') code += 162;
  }
  return code;
};

// Reusable single-threaded scratch buffers (avoid per-call allocations in hot loops).
const _head = new Int16Array(MAX_CARD_CODES).fill(-1);
const _tail = new Int16Array(MAX_CARD_CODES).fill(-1);
const _usedCodes = new Uint8Array(MAX_CARD_CODES);
let _codes = new Int16Array(256);
let _next = new Int16Array(256);
let _wilds = new Int16Array(256);
let _selIdx = new Int16Array(256);

const ensureScratchCapacity = (n: number) => {
  if (n <= _codes.length) return;
  let cap = _codes.length;
  while (cap < n) cap *= 2;
  _codes = new Int16Array(cap);
  _next = new Int16Array(cap);
  _wilds = new Int16Array(cap);
  _selIdx = new Int16Array(cap);
};

/**
 * Find ALL valid Sets among selectable cards on `board` in O(n²), preserving
 * a fixed two-phase order (all non-wild
 * triples in `(i, j, k)` order, followed by wild triples sorted by index).
 */
export const allSelectableSetsFast = (
  board: readonly Card[],
  attrs: readonly AttributeName[]
): Card[][] => {
  const bLen = board.length;
  if (bLen < 3) return [];
  ensureScratchCapacity(bLen);
  const mask = attrsToMask(attrs);

  let n = 0;
  let wildLen = 0;
  let usedLen = 0;

  for (let bi = 0; bi < bLen; bi++) {
    const c = board[bi];
    if (c.locked) continue;

    const idx = n++;
    _selIdx[idx] = bi;
    if (c.isWild) {
      _codes[idx] = -1;
      _wilds[wildLen++] = idx;
      continue;
    }
    const code = encodeCard(c, mask);
    _codes[idx] = code;
    _next[idx] = -1;
    const t = _tail[code];
    if (t === -1) {
      _head[code] = idx;
      _tail[code] = idx;
      _usedCodes[usedLen++] = code;
    } else {
      _next[t] = idx;
      _tail[code] = idx;
    }
  }

  if (n < 3) {
    for (let u = 0; u < usedLen; u++) {
      const code = _usedCodes[u];
      _head[code] = -1;
      _tail[code] = -1;
    }
    return [];
  }

  const out: Card[][] = [];

  for (let i = 0; i < n; i++) {
    const ci = _codes[i];
    if (ci === -1) continue;
    const ciCard = board[_selIdx[i]];
    const row = ci * MAX_CARD_CODES;
    for (let j = i + 1; j < n; j++) {
      const cj = _codes[j];
      if (cj === -1) continue;
      const third = THIRD_CODE[row + cj];
      if (_tail[third] <= j) continue;
      let k = _head[third];
      while (k <= j) k = _next[k];
      const cjCard = board[_selIdx[j]];
      while (k !== -1) {
        out.push([ciCard, cjCard, board[_selIdx[k]]]);
        k = _next[k];
      }
    }
  }

  if (wildLen > 0) {
    for (let wi = 0; wi < wildLen; wi++) {
      const w = _wilds[wi];
      const wCard = board[_selIdx[w]];
      for (let i = 0; i < n; i++) {
        if (i === w || (_codes[i] === -1 && i < w)) continue;
        const iCard = board[_selIdx[i]];
        for (let j = i + 1; j < n; j++) {
          if (j === w || (_codes[j] === -1 && j < w)) continue;
          const jCard = board[_selIdx[j]];
          if (w < i) out.push([wCard, iCard, jCard]);
          else if (w < j) out.push([iCard, wCard, jCard]);
          else out.push([iCard, jCard, wCard]);
        }
      }
    }
  }

  for (let u = 0; u < usedLen; u++) {
    const code = _usedCodes[u];
    _head[code] = -1;
    _tail[code] = -1;
  }
  return out;
};

/** Every distinct Set among the selectable cards. */
export const allSets = (board: readonly Card[], attrs: readonly AttributeName[]): Card[][] => allSelectableSetsFast(board, attrs);
