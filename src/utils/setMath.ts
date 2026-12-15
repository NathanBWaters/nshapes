/**
 * Trit-packed Set math core (base-3 card encoding in 0..242 with precomputed
 * O(1) 243x243 third-card & differing-trait lookup tables).
 *
 * Pure, zero-allocation hot primitives shared by `gameUtils.ts`,
 * `matchResolution.ts`, `weaponEffects.ts`, `adventure/engine/sets.ts`,
 * and `adventure/engine/dealer.ts`.
 */
import type { AttributeName, Card } from '../types';

export const ATTR_BIT_SHAPE = 1;
export const ATTR_BIT_COLOR = 2;
export const ATTR_BIT_NUMBER = 4;
export const ATTR_BIT_SHADING = 8;
export const ATTR_BIT_BACKGROUND = 16;

export const ATTR_MASK_4D = ATTR_BIT_SHAPE | ATTR_BIT_COLOR | ATTR_BIT_NUMBER | ATTR_BIT_SHADING;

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
const _count = new Uint16Array(MAX_CARD_CODES);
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
 * Exact O(1) validity check for 3 cards (no allocations, no error formatting).
 * Equivalent to `isValidCombination([a, b, c], activeAttributes).isValid`.
 */
export const isValidTripleFast = (a: Card, b: Card, c: Card, mask: number): boolean => {
  if (a.isWild || b.isWild || c.isWild) return true;
  if (mask & ATTR_BIT_SHAPE) {
    const x = a.shape;
    const y = b.shape;
    const z = c.shape;
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) return false;
  }
  if (mask & ATTR_BIT_COLOR) {
    const x = a.color;
    const y = b.color;
    const z = c.color;
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) return false;
  }
  if (mask & ATTR_BIT_NUMBER) {
    const x = a.number;
    const y = b.number;
    const z = c.number;
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) return false;
  }
  if (mask & ATTR_BIT_SHADING) {
    const x = a.shading;
    const y = b.shading;
    const z = c.shading;
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) return false;
  }
  if (mask & ATTR_BIT_BACKGROUND) {
    const x = a.background ?? 'white';
    const y = b.background ?? 'white';
    const z = c.background ?? 'white';
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) return false;
  }
  return true;
};

/**
 * Count how many active attributes are invalid (2 same, 1 different) across 3 cards.
 * Zero-allocation replacement for `isValidCombination(...).invalidAttributes.length`.
 */
export const countInvalidTripleAttrs = (a: Card, b: Card, c: Card, mask: number): number => {
  if (a.isWild || b.isWild || c.isWild) return 0;
  let bad = 0;
  if (mask & ATTR_BIT_SHAPE) {
    const x = a.shape;
    const y = b.shape;
    const z = c.shape;
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) bad++;
  }
  if (mask & ATTR_BIT_COLOR) {
    const x = a.color;
    const y = b.color;
    const z = c.color;
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) bad++;
  }
  if (mask & ATTR_BIT_NUMBER) {
    const x = a.number;
    const y = b.number;
    const z = c.number;
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) bad++;
  }
  if (mask & ATTR_BIT_SHADING) {
    const x = a.shading;
    const y = b.shading;
    const z = c.shading;
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) bad++;
  }
  if (mask & ATTR_BIT_BACKGROUND) {
    const x = a.background ?? 'white';
    const y = b.background ?? 'white';
    const z = c.background ?? 'white';
    if (!((x === y && y === z) || (x !== y && y !== z && x !== z))) bad++;
  }
  return bad;
};

/**
 * Find the lexicographically first valid Set `(i < j < k)` in `cards` in O(n²).
 * Produces the exact same triple as the naive O(n³) nested loop (including wilds).
 */
export const findFirstSetFast = (cards: readonly Card[], attrs: readonly AttributeName[]): Card[] | null => {
  const n = cards.length;
  if (n < 3) return null;
  ensureScratchCapacity(n);
  const mask = attrsToMask(attrs);

  let wildLen = 0;
  let usedLen = 0;

  for (let i = 0; i < n; i++) {
    const c = cards[i];
    if (c.isWild) {
      _codes[i] = -1;
      _wilds[wildLen++] = i;
      continue;
    }
    const code = encodeCard(c, mask);
    _codes[i] = code;
    _next[i] = -1;
    const t = _tail[code];
    if (t === -1) {
      _head[code] = i;
      _tail[code] = i;
      _usedCodes[usedLen++] = code;
    } else {
      _next[t] = i;
      _tail[code] = i;
    }
  }

  let result: Card[] | null = null;

  if (wildLen === 0) {
    outer: for (let i = 0; i < n - 2; i++) {
      const row = _codes[i] * MAX_CARD_CODES;
      for (let j = i + 1; j < n - 1; j++) {
        const third = THIRD_CODE[row + _codes[j]];
        if (_tail[third] <= j) continue;
        let k = _head[third];
        while (k <= j) k = _next[k];
        result = [cards[i], cards[j], cards[k]];
        break outer;
      }
    }
  } else {
    let wPtrI = 0;
    outerW: for (let i = 0; i < n - 2; i++) {
      const ci = _codes[i];
      if (ci === -1) {
        result = [cards[i], cards[i + 1], cards[i + 2]];
        break outerW;
      }
      while (wPtrI < wildLen && _wilds[wPtrI] <= i) wPtrI++;
      let wPtr = wPtrI;
      const row = ci * MAX_CARD_CODES;
      for (let j = i + 1; j < n - 1; j++) {
        const cj = _codes[j];
        if (cj === -1) {
          result = [cards[i], cards[j], cards[j + 1]];
          break outerW;
        }
        while (wPtr < wildLen && _wilds[wPtr] <= j) wPtr++;
        let kCode = _head[THIRD_CODE[row + cj]];
        while (kCode !== -1 && kCode <= j) kCode = _next[kCode];
        const kWild = wPtr < wildLen ? _wilds[wPtr] : -1;
        let kBest = -1;
        if (kCode !== -1 && kWild !== -1) kBest = kCode < kWild ? kCode : kWild;
        else if (kCode !== -1) kBest = kCode;
        else if (kWild !== -1) kBest = kWild;
        if (kBest !== -1) {
          result = [cards[i], cards[j], cards[kBest]];
          break outerW;
        }
      }
    }
  }

  for (let u = 0; u < usedLen; u++) {
    const code = _usedCodes[u];
    _head[code] = -1;
    _tail[code] = -1;
  }
  return result;
};

/**
 * Find ALL valid Sets `(i < j < k)` in `board` in O(n²), preserving exact
 * lexicographical `(i, j, k)` order (matching `gameUtils.findAllCombinations`).
 */
export const findAllSetsLexFast = (board: readonly Card[], attrs: readonly AttributeName[]): Card[][] => {
  const n = board.length;
  if (n < 3) return [];
  ensureScratchCapacity(n);
  const mask = attrsToMask(attrs);

  let wildLen = 0;
  let usedLen = 0;

  for (let i = 0; i < n; i++) {
    const c = board[i];
    if (c.isWild) {
      _codes[i] = -1;
      _wilds[wildLen++] = i;
      continue;
    }
    const code = encodeCard(c, mask);
    _codes[i] = code;
    _next[i] = -1;
    const t = _tail[code];
    if (t === -1) {
      _head[code] = i;
      _tail[code] = i;
      _usedCodes[usedLen++] = code;
    } else {
      _next[t] = i;
      _tail[code] = i;
    }
  }

  const out: Card[][] = [];

  if (wildLen === 0) {
    for (let i = 0; i < n - 2; i++) {
      const ciCard = board[i];
      const row = _codes[i] * MAX_CARD_CODES;
      for (let j = i + 1; j < n - 1; j++) {
        const third = THIRD_CODE[row + _codes[j]];
        if (_tail[third] <= j) continue;
        let k = _head[third];
        while (k <= j) k = _next[k];
        const cjCard = board[j];
        while (k !== -1) {
          out.push([ciCard, cjCard, board[k]]);
          k = _next[k];
        }
      }
    }
  } else {
    let wPtrI = 0;
    for (let i = 0; i < n - 2; i++) {
      const ci = _codes[i];
      const ciCard = board[i];
      while (wPtrI < wildLen && _wilds[wPtrI] <= i) wPtrI++;
      if (ci === -1) {
        for (let j = i + 1; j < n - 1; j++) {
          const cjCard = board[j];
          for (let k = j + 1; k < n; k++) {
            out.push([ciCard, cjCard, board[k]]);
          }
        }
        continue;
      }
      let wPtr = wPtrI;
      const row = ci * MAX_CARD_CODES;
      for (let j = i + 1; j < n - 1; j++) {
        const cj = _codes[j];
        const cjCard = board[j];
        if (cj === -1) {
          for (let k = j + 1; k < n; k++) {
            out.push([ciCard, cjCard, board[k]]);
          }
          continue;
        }
        while (wPtr < wildLen && _wilds[wPtr] <= j) wPtr++;
        let kCode = _head[THIRD_CODE[row + cj]];
        while (kCode !== -1 && kCode <= j) kCode = _next[kCode];
        let wp = wPtr;
        // Merge sorted non-wild `kCode` chain and sorted `_wilds[wp..wildLen-1]`
        while (kCode !== -1 || wp < wildLen) {
          if (wp >= wildLen || (kCode !== -1 && kCode < _wilds[wp])) {
            out.push([ciCard, cjCard, board[kCode]]);
            kCode = _next[kCode];
          } else {
            out.push([ciCard, cjCard, board[_wilds[wp++]]]);
          }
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

/**
 * Find ALL valid Sets among selectable cards on `board` in O(n²), preserving
 * the exact two-phase ordering of `adventure/engine/sets.ts` (all non-wild
 * triples in `(i, j, k)` order, followed by wild triples sorted by index).
 */
export const allSelectableSetsFast = (
  board: readonly Card[],
  attrs: readonly AttributeName[],
  allowLockedCurse: boolean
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
    if (c.isDud || c.isFaceDown || c.giantHostId) continue;
    if (c.locked && !(allowLockedCurse && c.cursedUntil !== undefined)) continue;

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

/**
 * Zero-allocation O(m²) existence check for any valid Set among selectable cards
 * on `board` (where `m <= n` is the number of unique card kinds).
 */
export const hasAnySelectableSetFast = (
  board: readonly Card[],
  attrs: readonly AttributeName[],
  allowLockedCurse: boolean
): boolean => {
  const bLen = board.length;
  if (bLen < 3) return false;
  const mask = attrsToMask(attrs);

  let n = 0;
  let hasWild = false;
  let usedLen = 0;
  let foundTriple = false;

  for (let bi = 0; bi < bLen; bi++) {
    const c = board[bi];
    if (c.isDud || c.isFaceDown || c.giantHostId) continue;
    if (c.locked && !(allowLockedCurse && c.cursedUntil !== undefined)) continue;

    n++;
    if (c.isWild) {
      hasWild = true;
      if (n >= 3) {
        foundTriple = true;
        break;
      }
      continue;
    }
    if (hasWild && n >= 3) {
      foundTriple = true;
      break;
    }

    const code = encodeCard(c, mask);
    const prev = _count[code];
    if (prev === 0) {
      _count[code] = 1;
      _usedCodes[usedLen++] = code;
    } else if (prev === 2) {
      foundTriple = true;
      break;
    } else {
      _count[code] = prev + 1;
    }
  }

  if (!foundTriple && n >= 3) {
    outer: for (let i = 0; i < usedLen; i++) {
      const row = _usedCodes[i] * MAX_CARD_CODES;
      for (let j = i + 1; j < usedLen; j++) {
        if (_count[THIRD_CODE[row + _usedCodes[j]]] > 0) {
          foundTriple = true;
          break outer;
        }
      }
    }
  }

  for (let u = 0; u < usedLen; u++) {
    _count[_usedCodes[u]] = 0;
  }
  return foundTriple;
};
