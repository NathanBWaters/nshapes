/**
 * The deck: what is in it, and which of its cards are dealt next.
 *
 * Pure functions (no random numbers, no state): the fight (`engine/fight.ts`)
 * shuffles, draws and puts cards back. The numbers are in `DECK_RULES`
 * (data/rules.ts), which also says why each rule is there.
 *
 * Also handles 28-Node Board Sculpting & Trait Banishment (`RefillBiasSpec`)
 * and Compact-Board (`MIN_BOARD = 6`) guaranteed-Set deal support.
 */
import type { AttributeName, Card, Color, Shape } from '@/types';
import { ATTRIBUTE_VALUES, createDeck } from '@/utils/gameUtils';
import {
  attrsToMask,
  DIFF_MASK,
  encodeCard,
  MAX_CARD_CODES,
  THIRD_CODE,
} from '@/utils/setMath';
import { getBoardSizeForAttributes } from '@/utils/gameConfig';
import { DECK_RULES } from '../data/rules';
import type { LevelDef, TraitLocks } from '../types';
import type { RefillBiasSpec } from '../rules/types';
import { allSets, isSelectable } from './sets';

/** Compact-board lower bound (2×3 grid, mirroring MAX_BOARD = 21). */
export const MIN_BOARD = 6;

const ALL_COLORS: readonly Color[] = ATTRIBUTE_VALUES.color;
const ALL_SHAPES: readonly Shape[] = ATTRIBUTE_VALUES.shape;
const ALL_NUMBERS: readonly (1 | 2 | 3)[] = ATTRIBUTE_VALUES.number;

const valueOf = (c: Card, a: AttributeName) => (a === 'background' ? c.background ?? 'white' : c[a]);

/** Two cards of one kind look the same: they agree on every trait in play. */
export const kindOf = (c: Card, attrs: readonly AttributeName[]): string => attrs.map(a => valueOf(c, a)).join('|');

/**
 * How many of each card a level's deck holds: one, unless every card the
 * level's traits can make would fit on its board at once (e.g. 1D makes 3
 * unique cards, 2D makes 9 unique cards). Ensures refills never run dry even
 * on 1D 9/12/15-card boards.
 */
export const deckCopies = (level: LevelDef, attrsOverride?: readonly AttributeName[]): number => {
  const traits = Math.max(1, (attrsOverride ?? level.rules.attributes).length);
  const board = level.rules.boardSize ?? getBoardSizeForAttributes(traits);
  const uniqueCards = 3 ** traits;
  if (uniqueCards <= board) {
    return Math.max(DECK_RULES.copies, Math.ceil((board + 9) / uniqueCards));
  }
  return 1;
};

/** A level's deck, in order (the fight shuffles it). Inactive traits honor `locks`. */
export const buildDeck = (
  level: LevelDef,
  attrsOverride?: readonly AttributeName[],
  locks?: TraitLocks | null
): Card[] => {
  const attrs = attrsOverride ? [...attrsOverride] : level.rules.attributes;
  const cards = createDeck(attrs, locks ?? undefined);
  const deck = [...cards];
  for (let n = 2; n <= deckCopies(level, attrs); n++) deck.push(...cards.map(c => ({ ...c, id: `${c.id}-copy${n}` })));
  return deck;
};

/** Which traits differ across a Set: "same color, three shapes" is one kind of Set, "nothing in common" another. */
const kindOfSet = (set: readonly Card[], attrs: readonly AttributeName[]): string =>
  attrs.map(a => (valueOf(set[0], a) === valueOf(set[1], a) ? 's' : 'd')).join('');

/** Every kind of Set a level's traits allow (two traits: same color, same shape, all different). */
export const kindsOfSet = (attrs: readonly AttributeName[]): number => 2 ** attrs.length - 1;

const popcount32 = (x: number): number => {
  let v = x;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

// Reusable zero-allocation scratch tables for `boardVariety` and `variedDeal`
const _bvSelCount = new Uint16Array(MAX_CARD_CODES);
const _bvUniq = new Uint8Array(MAX_CARD_CODES);
const _vdAllCount = new Uint16Array(MAX_CARD_CODES);
const _vdSelCount = new Uint16Array(MAX_CARD_CODES);
const _vdUniq = new Uint8Array(MAX_CARD_CODES);
const _vdLeftMark = new Uint8Array(MAX_CARD_CODES);
const _vdKindCounts = new Uint16Array(32);
const _vdLeftCodes = new Uint8Array(32);
const _vdDeckCodes = new Uint8Array(64);
const _vdDeckSel = new Uint8Array(64);
const _vdDeckRet = new Uint8Array(64);
const _vdStayPairSets = new Uint16Array(64);
const _vdStayPairMask = new Int32Array(64);
const _vdStayAllHas = new Uint8Array(64);
const _vdStaySelCnt = new Uint8Array(64);
const _vdTouchedAll = new Uint8Array(64);
const _vdPicked = new Int16Array(32);

/**
 * What a board offers: how many different Sets (two copies of a card make the
 * same Set, counted once) and how many kinds of Set.
 */
export const boardVariety = (board: Card[], attrs: AttributeName[]): { sets: number; kinds: number } => {
  const bLen = board.length;
  if (bLen < 3) return { sets: 0, kinds: 0 };

  const mask = attrsToMask(attrs);
  let uLen = 0;
  let hasWild = false;

  for (let i = 0; i < bLen; i++) {
    const c = board[i];
    if (!isSelectable(c)) continue;
    if (c.isWild) {
      hasWild = true;
      break;
    }
    const code = encodeCard(c, mask);
    if (_bvSelCount[code] === 0) _bvUniq[uLen++] = code;
    _bvSelCount[code]++;
  }

  if (hasWild) {
    for (let u = 0; u < uLen; u++) _bvSelCount[_bvUniq[u]] = 0;
    const sets = new Set<string>();
    const kinds = new Set<string>();
    const allSame = 's'.repeat(attrs.length);
    for (const set of allSets(board, attrs)) {
      sets.add(set.map(c => kindOf(c, attrs)).sort().join(' '));
      const k = kindOfSet(set, attrs);
      if (k !== allSame) kinds.add(k);
    }
    return { sets: sets.size, kinds: kinds.size };
  }

  let setsCount = 0;
  let kindsMask = 0;

  for (let i = 0; i < uLen; i++) {
    const a = _bvUniq[i];
    if (_bvSelCount[a] >= 3) {
      // Three identical copies form a valid Set on multi-copy decks, but do not add a synthetic 0-diff kind beyond kindsOfSet(attrs) = 2^k - 1
      setsCount++;
    }
    const row = a * MAX_CARD_CODES;
    for (let j = i + 1; j < uLen; j++) {
      const b = _bvUniq[j];
      const t = THIRD_CODE[row + b];
      if (t > a && t > b && _bvSelCount[t] > 0) {
        setsCount++;
        kindsMask |= 1 << DIFF_MASK[row + b];
      }
    }
  }

  for (let u = 0; u < uLen; u++) _bvSelCount[_bvUniq[u]] = 0;
  return { sets: setsCount, kinds: popcount32(kindsMask) };
};

/** Combine two `RefillBiasSpec` directives (standing banishment + scoped sculpting). */
export const mergeRefillBias = (
  a?: RefillBiasSpec | null,
  b?: RefillBiasSpec | null
): RefillBiasSpec | null => {
  if (!a && !b) return null;
  if (!a) return { ...b };
  if (!b) return { ...a };
  const banishColors = [...new Set([...(a.banishColors ?? []), ...(b.banishColors ?? [])])];
  const banishShapes = [...new Set([...(a.banishShapes ?? []), ...(b.banishShapes ?? [])])];
  return {
    ...(a.forceColor || b.forceColor ? { forceColor: b.forceColor ?? a.forceColor } : {}),
    ...(a.forceShape || b.forceShape ? { forceShape: b.forceShape ?? a.forceShape } : {}),
    ...(a.forceNumber !== undefined || b.forceNumber !== undefined
      ? { forceNumber: b.forceNumber ?? a.forceNumber }
      : {}),
    ...(a.balanced123 || b.balanced123 ? { balanced123: true } : {}),
    ...(a.triColorHolo || b.triColorHolo ? { triColorHolo: true } : {}),
    ...(a.makeHolo || b.makeHolo ? { makeHolo: true } : {}),
    ...(b.count !== undefined ? { count: b.count } : a.count !== undefined ? { count: a.count } : {}),
    ...(banishColors.length > 0 ? { banishColors } : {}),
    ...(banishShapes.length > 0 ? { banishShapes } : {}),
    ...(a.forbid123 || b.forbid123 ? { forbid123: true } : {}),
    ...(a.forbidSameNumber || b.forbidSameNumber ? { forbidSameNumber: true } : {}),
  };
};

/** Allowed colors after applying `banishColors` (always keeps >= 1 color to prevent impossible deals). */
export const allowedColorsForBias = (bias?: RefillBiasSpec | null): readonly Color[] => {
  if (!bias?.banishColors?.length) return ALL_COLORS;
  const banned = new Set(bias.banishColors);
  const kept = ALL_COLORS.filter(c => !banned.has(c));
  return kept.length > 0 ? kept : ALL_COLORS;
};

/** Allowed shapes after applying `banishShapes` (always keeps >= 1 shape). */
export const allowedShapesForBias = (bias?: RefillBiasSpec | null): readonly Shape[] => {
  if (!bias?.banishShapes?.length) return ALL_SHAPES;
  const banned = new Set(bias.banishShapes);
  const kept = ALL_SHAPES.filter(s => !banned.has(s));
  return kept.length > 0 ? kept : ALL_SHAPES;
};

/** Allowed numbers (always 1, 2, 3). */
export const allowedNumbersForBias = (_bias?: RefillBiasSpec | null): readonly (1 | 2 | 3)[] => ALL_NUMBERS;

/** True when `card` violates no banishment list in `bias`. */
export const cardRespectsBanishment = (card: Card, bias?: RefillBiasSpec | null): boolean => {
  if (!bias) return true;
  if (bias.banishColors?.length) {
    const allowed = allowedColorsForBias(bias);
    if (!allowed.includes(card.color)) return false;
  }
  if (bias.banishShapes?.length) {
    const allowed = allowedShapesForBias(bias);
    if (!allowed.includes(card.shape)) return false;
  }
  return true;
};

export interface SculptContext {
  matchedNumber?: 1 | 2 | 3 | null;
  attributes: readonly AttributeName[];
  rng: () => number;
}

const pickFrom = <T>(arr: readonly T[], rng: () => number): T =>
  arr[Math.floor(rng() * arr.length) % arr.length];

/**
 * Apply board sculpting (`forceColor`, `forceShape`, `forceNumber`, `balanced123`,
 * `triColorHolo`, `makeHolo`, `makeSticky`) and trait banishment (`banishColors`,
 * `banishShapes`, `banishNumbers`, `forbid123`, `forbidSameNumber`) cleanly onto a
 * batch of freshly drawn refill cards.
 */
export const sculptRefillCards = (
  drawn: readonly Card[],
  bias: RefillBiasSpec | null | undefined,
  ctx: SculptContext
): Card[] => {
  if (!bias || drawn.length === 0) return [...drawn];

  const allowedColors = allowedColorsForBias(bias);
  const allowedShapes = allowedShapesForBias(bias);
  const allowedNumbers = allowedNumbersForBias(bias);
  const limit = bias.count !== undefined ? Math.max(0, Math.min(drawn.length, Math.round(bias.count))) : drawn.length;
  const hasColor = ctx.attributes.includes('color');
  const hasShape = ctx.attributes.includes('shape');
  const hasNumber = ctx.attributes.includes('number');

  // Resolve target number for forceNumber or forbid123
  const resolvedForceNumber: 1 | 2 | 3 | undefined =
    bias.forceNumber === 'same_as_matched'
      ? (ctx.matchedNumber && allowedNumbers.includes(ctx.matchedNumber)
          ? ctx.matchedNumber
          : pickFrom(allowedNumbers, ctx.rng))
      : bias.forceNumber !== undefined
        ? (allowedNumbers.includes(bias.forceNumber) ? bias.forceNumber : pickFrom(allowedNumbers, ctx.rng))
        : undefined;

  const anchorNumForNo123: 1 | 2 | 3 =
    resolvedForceNumber ??
    (ctx.matchedNumber && allowedNumbers.includes(ctx.matchedNumber)
      ? ctx.matchedNumber
      : pickFrom(allowedNumbers, ctx.rng));

  // Pre-build shuffled 1-2-3 cycle for balanced123 / forbidSameNumber
  const spreadOrder: (1 | 2 | 3)[] = [...allowedNumbers];
  for (let i = spreadOrder.length - 1; i > 0; i--) {
    const j = Math.floor(ctx.rng() * (i + 1));
    [spreadOrder[i], spreadOrder[j]] = [spreadOrder[j], spreadOrder[i]];
  }

  return drawn.map((orig, idx) => {
    let c = orig;
    // 1. Apply global banishments to every drawn card (strictly gated on active attributes so locked traits are never mutated)
    if (hasColor && !allowedColors.includes(c.color)) {
      c = { ...c, color: pickFrom(allowedColors, ctx.rng) };
    }
    if (hasShape && !allowedShapes.includes(c.shape)) {
      c = { ...c, shape: pickFrom(allowedShapes, ctx.rng) };
    }
    if (hasNumber && !allowedNumbers.includes(c.number)) {
      c = { ...c, number: pickFrom(allowedNumbers, ctx.rng) };
    }

    // 2. Apply number-pattern bans
    if (hasNumber && bias.forbid123 && !bias.balanced123) {
      c = { ...c, number: anchorNumForNo123 };
    } else if (hasNumber && bias.forbidSameNumber && !resolvedForceNumber) {
      c = { ...c, number: spreadOrder[idx % spreadOrder.length] };
    }

    // 3. Apply explicit sculpting to up to `limit` cards (strictly constrained by active attributes & banishments)
    if (idx < limit) {
      if (bias.triColorHolo) {
        if (hasColor) {
          const triColor = allowedColors[idx % allowedColors.length];
          c = { ...c, color: triColor, holo: true };
        } else {
          c = { ...c, holo: true };
        }
      } else if (hasColor && bias.forceColor) {
        const forcedColor = allowedColors.includes(bias.forceColor)
          ? bias.forceColor
          : pickFrom(allowedColors, ctx.rng);
        c = { ...c, color: forcedColor };
      }
      if (hasShape && bias.forceShape) {
        const forcedShape = allowedShapes.includes(bias.forceShape)
          ? bias.forceShape
          : pickFrom(allowedShapes, ctx.rng);
        c = { ...c, shape: forcedShape };
      }
      if (hasNumber && bias.balanced123) {
        c = { ...c, number: allowedNumbers[idx % allowedNumbers.length] };
      } else if (hasNumber && resolvedForceNumber !== undefined) {
        c = { ...c, number: resolvedForceNumber };
      }
      if (bias.makeHolo && !c.holo) {
        c = { ...c, holo: true };
      }
    }

    return c;
  });
};

/**
 * A deck with copies is dealt for variety. The cards at `slots` are leaving the
 * board: this picks the deck cards that take their places, as deck positions in
 * slot order (or null: deal from the top).
 *
 * The board that results keeps as many kinds of Set as the deck allows, then
 * brings back as few of the kinds that just left as it can (never more than
 * `maxReturning`, and never into the slot the kind left), then has the most
 * Sets. Ties go to the cards nearest the top, so the shuffle still decides.
 */
export const variedDeal = (
  board: readonly Card[],
  slots: readonly number[],
  deck: readonly Card[],
  attrs: AttributeName[],
  bias?: RefillBiasSpec | null
): number[] | null => {
  const n = slots.length;
  const reach = Math.min(deck.length, DECK_RULES.dealWindow);
  if (n === 0 || reach < n) return null;
  // When active sculpting/banishment is present, let the sculpting pipeline pick cleanly
  if (
    bias &&
    (bias.forceColor ||
      bias.forceShape ||
      bias.forceNumber !== undefined ||
      bias.balanced123 ||
      bias.triColorHolo ||
      bias.banishColors?.length ||
      bias.banishShapes?.length ||
      bias.forbid123 ||
      bias.forbidSameNumber)
  ) {
    return null;
  }
  const mask = attrsToMask(attrs);
  const bLen = board.length;
  let hasWild = false;
  for (let i = 0; i < bLen; i++) {
    if (board[i].isWild) {
      hasWild = true;
      break;
    }
  }
  if (!hasWild) {
    for (let p = 0; p < reach; p++) {
      if (deck[p].isWild) {
        hasWild = true;
        break;
      }
    }
  }

  if (hasWild) {
    // Exact fallback when wild cards are present on staying board or deal window
    const leaving = new Set(slots);
    const staying = board.filter((_, i) => !leaving.has(i));
    const leftKinds = slots.map(i => kindOf(board[i], attrs));
    const left = new Set(leftKinds);
    const deckKinds = deck.slice(0, reach).map(c => kindOf(c, attrs));
    const uniqueKinds = 3 ** Math.max(1, attrs.length);
    const maxReturning =
      uniqueKinds <= left.size + 1
        ? n
        : n > 1
          ? DECK_RULES.maxReturning
          : 0;
    const best: { score: number; picks: number[] | null } = { score: -Infinity, picks: null };
    const picked: number[] = [];
    const walkWild = (from: number, returning: number) => {
      if (picked.length === n) {
        const candidateBoard = [...staying, ...picked.map(p => deck[p])];
        const { sets, kinds } = boardVariety(candidateBoard, attrs);
        const dupes = candidateBoard.length - new Set(candidateBoard.map(c => kindOf(c, attrs))).size;
        const score =
          kinds * DECK_RULES.kindOfSetWorth -
          returning * DECK_RULES.returningCost -
          dupes * DECK_RULES.duplicatePairCost +
          sets;
        if (score > best.score) {
          best.score = score;
          best.picks = [...picked];
        }
        return;
      }
      for (let p = from; p <= reach - (n - picked.length); p++) {
        const back = left.has(deckKinds[p]) ? 1 : 0;
        if (returning + back > maxReturning) continue;
        picked.push(p);
        walkWild(p + 1, returning + back);
        picked.pop();
      }
    };
    walkWild(0, 0);
    const chosen = best.picks;
    if (!chosen) return null;
    for (let turn = 0; turn < n; turn++) {
      const seated = chosen.map((_, i) => chosen[(i + turn) % n]);
      if (seated.every((p, i) => deckKinds[p] !== leftKinds[i])) return seated;
    }
    return chosen;
  }

  // Fast incremental zero-allocation search over trit-packed card codes
  const leftCodes = n <= _vdLeftCodes.length ? _vdLeftCodes : new Uint8Array(n);
  let leftUniqueCount = 0;
  for (let i = 0; i < n; i++) {
    const code = encodeCard(board[slots[i]], mask);
    leftCodes[i] = code;
    if (_vdLeftMark[code] === 0) {
      _vdLeftMark[code] = 1;
      leftUniqueCount++;
    }
  }

  // Track which board slots are leaving via a small stack-allocated bitmask (bLen <= 31) or fallback array
  let leavingBitMask = 0;
  let leavingLarge: Uint8Array | null = null;
  if (bLen <= 31) {
    for (let i = 0; i < n; i++) leavingBitMask |= 1 << slots[i];
  } else {
    leavingLarge = new Uint8Array(bLen);
    for (let i = 0; i < n; i++) leavingLarge[slots[i]] = 1;
  }

  let uLen = 0;
  let baseDupes = 0;
  let touchedAllLen = 0;
  const touchedAll = bLen <= _vdTouchedAll.length ? _vdTouchedAll : new Uint8Array(bLen);

  for (let i = 0; i < bLen; i++) {
    const isLeaving = leavingLarge ? leavingLarge[i] === 1 : (leavingBitMask & (1 << i)) !== 0;
    if (isLeaving) continue;
    const c = board[i];
    const code = encodeCard(c, mask);
    const prevAll = _vdAllCount[code];
    if (prevAll === 0) touchedAll[touchedAllLen++] = code;
    else baseDupes++;
    _vdAllCount[code] = prevAll + 1;

    if (isSelectable(c)) {
      if (_vdSelCount[code] === 0) _vdUniq[uLen++] = code;
      _vdSelCount[code]++;
    }
  }

  // Precompute staying-board sets, per-kind counts, and 32-bit kind bitmask ONCE
  let baseSets = 0;
  let baseKinds = 0;
  let baseKindsMask = 0;
  for (let i = 0; i < uLen; i++) {
    const a = _vdUniq[i];
    if (_vdSelCount[a] >= 3) {
      baseSets++;
      if (_vdKindCounts[0] === 0) {
        baseKinds++;
        baseKindsMask |= 1;
      }
      _vdKindCounts[0]++;
    }
    const row = a * MAX_CARD_CODES;
    for (let j = i + 1; j < uLen; j++) {
      const b = _vdUniq[j];
      const t = THIRD_CODE[row + b];
      if (t > a && t > b && _vdSelCount[t] > 0) {
        baseSets++;
        const dm = DIFF_MASK[row + b];
        if (_vdKindCounts[dm] === 0) {
          baseKinds++;
          baseKindsMask |= 1 << dm;
        }
        _vdKindCounts[dm]++;
      }
    }
  }

  const deckCodes = reach <= _vdDeckCodes.length ? _vdDeckCodes : new Uint8Array(reach);
  const deckSel = reach <= _vdDeckSel.length ? _vdDeckSel : new Uint8Array(reach);
  const deckRet = reach <= _vdDeckRet.length ? _vdDeckRet : new Uint8Array(reach);
  for (let p = 0; p < reach; p++) {
    const c = deck[p];
    const code = encodeCard(c, mask);
    deckCodes[p] = code;
    deckSel[p] = isSelectable(c) ? 1 : 0;
    deckRet[p] = _vdLeftMark[code];
  }

  // One slot: a kind that came back would land where it left.
  // On 1D boards (3 unique kinds total), allow returning kinds when all/most kinds just left so refills never starve.
  const uniqueKinds = 3 ** Math.max(1, attrs.length);
  const maxReturning =
    uniqueKinds <= leftUniqueCount + 1
      ? n
      : n > 1
        ? DECK_RULES.maxReturning
        : 0;

  const kindWorth = DECK_RULES.kindOfSetWorth;
  const retCost = DECK_RULES.returningCost;
  const dupCost = DECK_RULES.duplicatePairCost;

  let bestScore = -Infinity;
  let bestPicks: number[] | null = null;

  // Fast flat O(1)-per-candidate specialization for the 99% case: n === 3 (standard Set refill).
  // Precomputes each deck card's staying-board pair completions ONCE (O(reach * uLen)),
  // then scores all C(reach, 3) triples with ZERO inner loops and ZERO array mutations!
  if (n === 3) {
    for (let p = 0; p < reach; p++) {
      const c = deckCodes[p];
      _vdStayAllHas[p] = _vdAllCount[c] > 0 ? 1 : 0;
      const sc = _vdSelCount[c];
      _vdStaySelCnt[p] = sc > 3 ? 3 : sc;
      if (deckSel[p] === 1 && sc === 0) {
        let ps = 0;
        let pm = 0;
        const row = c * MAX_CARD_CODES;
        for (let i = 0; i < uLen; i++) {
          const a = _vdUniq[i];
          const b = THIRD_CODE[row + a];
          if (a < b && _vdSelCount[b] > 0) {
            ps++;
            pm |= 1 << DIFF_MASK[row + a];
          }
        }
        _vdStayPairSets[p] = ps;
        _vdStayPairMask[p] = pm;
      } else {
        _vdStayPairSets[p] = 0;
        _vdStayPairMask[p] = 0;
      }
    }

    let bp0 = -1;
    let bp1 = -1;
    let bp2 = -1;
    const lim0 = reach - 2;
    const lim1 = reach - 1;

    for (let p0 = 0; p0 < lim0; p0++) {
      const ret0 = deckRet[p0];
      if (ret0 > maxReturning) continue;
      const c0 = deckCodes[p0];
      const dupes0 = baseDupes + _vdStayAllHas[p0];
      const sel0 = deckSel[p0] === 1;
      const sc0 = _vdStaySelCnt[p0];
      const new0 = sel0 && sc0 === 0;
      let sets0 = baseSets;
      let kmask0 = baseKindsMask;
      if (new0) {
        sets0 += _vdStayPairSets[p0];
        kmask0 |= _vdStayPairMask[p0];
      } else if (sel0 && sc0 === 2) {
        sets0 += 1;
        kmask0 |= 1;
      }
      const row0 = c0 * MAX_CARD_CODES;

      for (let p1 = p0 + 1; p1 < lim1; p1++) {
        const ret1 = ret0 + deckRet[p1];
        if (ret1 > maxReturning) continue;
        const c1 = deckCodes[p1];
        const eq01 = c1 === c0;
        const dupes1 = dupes0 + (_vdStayAllHas[p1] || eq01 ? 1 : 0);
        const sel1 = deckSel[p1] === 1;
        const sc1 = _vdStaySelCnt[p1];
        // Is c1 a distinct NEW selectable code (not in staying and not already added as c0)?
        const new1 = sel1 && sc1 === 0 && !(sel0 && eq01);
        let sets1 = sets0;
        let kmask1 = kmask0;
        if (new1) {
          sets1 += _vdStayPairSets[p1];
          kmask1 |= _vdStayPairMask[p1];
          if (new0) {
            const t01 = THIRD_CODE[row0 + c1];
            if (_vdSelCount[t01] > 0) {
              sets1 += 1;
              kmask1 |= 1 << DIFF_MASK[row0 + c1];
            }
          }
        } else if (sel1) {
          const effBefore1 = sc1 + (sel0 && eq01 ? 1 : 0);
          if (effBefore1 === 2) {
            sets1 += 1;
            kmask1 |= 1;
          }
        }
        const row1 = c1 * MAX_CARD_CODES;

        for (let p2 = p1 + 1; p2 < reach; p2++) {
          const ret2 = ret1 + deckRet[p2];
          if (ret2 > maxReturning) continue;
          const c2 = deckCodes[p2];
          const eq02 = c2 === c0;
          const eq12 = c2 === c1;
          const dupes2 = dupes1 + (_vdStayAllHas[p2] || eq02 || eq12 ? 1 : 0);
          let sets2 = sets1;
          let kmask2 = kmask1;

          if (deckSel[p2] === 1) {
            const sc2 = _vdStaySelCnt[p2];
            const new2 = sc2 === 0 && !(sel0 && eq02) && !(sel1 && eq12);
            if (new2) {
              sets2 += _vdStayPairSets[p2];
              kmask2 |= _vdStayPairMask[p2];
              if (new0) {
                const t02 = THIRD_CODE[row0 + c2];
                if (_vdSelCount[t02] > 0) {
                  sets2 += 1;
                  kmask2 |= 1 << DIFF_MASK[row0 + c2];
                }
              }
              if (new1) {
                const t12 = THIRD_CODE[row1 + c2];
                if (_vdSelCount[t12] > 0) {
                  sets2 += 1;
                  kmask2 |= 1 << DIFF_MASK[row1 + c2];
                }
              }
              if (new0 && new1 && THIRD_CODE[row0 + c1] === c2) {
                sets2 += 1;
                kmask2 |= 1 << DIFF_MASK[row0 + c1];
              }
            } else {
              const effBefore2 = sc2 + (sel0 && eq02 ? 1 : 0) + (sel1 && eq12 ? 1 : 0);
              if (effBefore2 === 2) {
                sets2 += 1;
                kmask2 |= 1;
              }
            }
          }

          const kinds2 = kmask2 === baseKindsMask ? baseKinds : popcount32(kmask2);
          const score = kinds2 * kindWorth - ret2 * retCost - dupes2 * dupCost + sets2;
          if (score > bestScore) {
            bestScore = score;
            bp0 = p0;
            bp1 = p1;
            bp2 = p2;
          }
        }
      }
    }
    if (bp0 >= 0) bestPicks = [bp0, bp1, bp2];
  } else {
    const picked = n <= _vdPicked.length ? _vdPicked : new Int16Array(n);
    const walk = (
      from: number,
      depth: number,
      returning: number,
      curSets: number,
      curKinds: number,
      curKmask: number,
      curDupes: number
    ) => {
      const remaining = n - depth;
      const limit = reach - remaining;
      if (remaining === 1) {
        for (let p = from; p <= limit; p++) {
          const nextRet = returning + deckRet[p];
          if (nextRet > maxReturning) continue;
          const c = deckCodes[p];
          const nextDupes = _vdAllCount[c] > 0 ? curDupes + 1 : curDupes;
          let nextSets = curSets;
          let nextKmask = curKmask;
          if (deckSel[p] === 1) {
            const prevSel = _vdSelCount[c];
            if (prevSel === 0) {
              const row = c * MAX_CARD_CODES;
              for (let i = 0; i < uLen; i++) {
                const a = _vdUniq[i];
                const b = THIRD_CODE[row + a];
                if (a < b && _vdSelCount[b] > 0) {
                  nextSets++;
                  nextKmask |= 1 << DIFF_MASK[row + a];
                }
              }
            } else if (prevSel === 2) {
              nextSets++;
              nextKmask |= 1;
            }
          }
          const nextKinds = nextKmask === curKmask ? curKinds : popcount32(nextKmask);
          const score = nextKinds * kindWorth - nextRet * retCost - nextDupes * dupCost + nextSets;
          if (score > bestScore) {
            bestScore = score;
            if (!bestPicks) bestPicks = new Array<number>(n);
            for (let i = 0; i < depth; i++) bestPicks[i] = picked[i];
            bestPicks[depth] = p;
          }
        }
        return;
      }

      const nextDepth = depth + 1;
      for (let p = from; p <= limit; p++) {
        const nextRet = returning + deckRet[p];
        if (nextRet > maxReturning) continue;

        const c = deckCodes[p];
        const prevAll = _vdAllCount[c];
        _vdAllCount[c] = prevAll + 1;
        const nextDupes = prevAll > 0 ? curDupes + 1 : curDupes;

        let nextSets = curSets;
        let nextKinds = curKinds;
        let nextKmask = curKmask;
        const isSel = deckSel[p] === 1;
        let prevSel = 0;

        if (isSel) {
          prevSel = _vdSelCount[c];
          _vdSelCount[c] = prevSel + 1;
          if (prevSel === 0) {
            const row = c * MAX_CARD_CODES;
            for (let i = 0; i < uLen; i++) {
              const a = _vdUniq[i];
              const b = THIRD_CODE[row + a];
              if (a < b && _vdSelCount[b] > 0) {
                nextSets++;
                const dm = DIFF_MASK[row + a];
                if (_vdKindCounts[dm] === 0) {
                  nextKinds++;
                  nextKmask |= 1 << dm;
                }
                _vdKindCounts[dm]++;
              }
            }
            _vdUniq[uLen++] = c;
          } else if (prevSel === 2) {
            nextSets++;
            if (_vdKindCounts[0] === 0) {
              nextKinds++;
              nextKmask |= 1;
            }
            _vdKindCounts[0]++;
          }
        }

        picked[depth] = p;
        walk(p + 1, nextDepth, nextRet, nextSets, nextKinds, nextKmask, nextDupes);

        if (isSel) {
          if (prevSel === 0) {
            uLen--;
            const row = c * MAX_CARD_CODES;
            for (let i = 0; i < uLen; i++) {
              const a = _vdUniq[i];
              const b = THIRD_CODE[row + a];
              if (a < b && _vdSelCount[b] > 0) {
                _vdKindCounts[DIFF_MASK[row + a]]--;
              }
            }
          } else if (prevSel === 2) {
            _vdKindCounts[0]--;
          }
          _vdSelCount[c] = prevSel;
        }
        _vdAllCount[c] = prevAll;
      }
    };

    walk(0, 0, 0, baseSets, baseKinds, baseKindsMask, baseDupes);
  }

  // Clean up scratch tables
  for (let i = 0; i < n; i++) _vdLeftMark[leftCodes[i]] = 0;
  for (let i = 0; i < touchedAllLen; i++) _vdAllCount[touchedAll[i]] = 0;
  for (let i = 0; i < uLen; i++) _vdSelCount[_vdUniq[i]] = 0;
  if (baseKindsMask !== 0) {
    for (let dm = 0; dm < 32; dm++) {
      if ((baseKindsMask & (1 << dm)) !== 0) _vdKindCounts[dm] = 0;
    }
  }

  if (!bestPicks) return null;
  const chosen: number[] = bestPicks;
  // Seat them so no kind lands in the slot it just left (turn the order until none does)
  for (let turn = 0; turn < n; turn++) {
    let ok = true;
    for (let i = 0; i < n; i++) {
      if (deckCodes[chosen[(i + turn) % n]] === leftCodes[i]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      if (turn === 0) return chosen;
      const seated = new Array<number>(n);
      for (let i = 0; i < n; i++) seated[i] = chosen[(i + turn) % n];
      return seated;
    }
  }
  return chosen;
};
