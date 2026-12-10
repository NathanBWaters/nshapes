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
import { getBoardSizeForAttributes } from '@/utils/gameConfig';
import { DECK_RULES } from '../data/rules';
import type { LevelDef, TraitLocks } from '../types';
import type { RefillBiasSpec } from '../rules/types';
import { allSets } from './sets';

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

/**
 * What a board offers: how many different Sets (two copies of a card make the
 * same Set, counted once) and how many kinds of Set.
 */
export const boardVariety = (board: Card[], attrs: AttributeName[]): { sets: number; kinds: number } => {
  const sets = new Set<string>();
  const kinds = new Set<string>();
  for (const set of allSets(board, attrs)) {
    sets.add(set.map(c => kindOf(c, attrs)).sort().join(' '));
    kinds.add(kindOfSet(set, attrs));
  }
  return { sets: sets.size, kinds: kinds.size };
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
    // 1. Apply global banishments to every drawn card
    if (!allowedColors.includes(c.color)) {
      c = { ...c, color: pickFrom(allowedColors, ctx.rng) };
    }
    if (!allowedShapes.includes(c.shape)) {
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

    // 3. Apply explicit sculpting to up to `limit` cards (strictly constrained by banishments)
    if (idx < limit) {
      if (bias.triColorHolo) {
        const triColor = allowedColors[idx % allowedColors.length];
        c = { ...c, color: triColor, holo: true };
      } else if (bias.forceColor) {
        const forcedColor = allowedColors.includes(bias.forceColor)
          ? bias.forceColor
          : pickFrom(allowedColors, ctx.rng);
        c = { ...c, color: forcedColor };
      }
      if (bias.forceShape) {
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
  const leaving = new Set(slots);
  const staying = board.filter((_, i) => !leaving.has(i));
  const leftKinds = slots.map(i => kindOf(board[i], attrs));
  const left = new Set(leftKinds);
  const deckKinds = deck.slice(0, reach).map(c => kindOf(c, attrs));
  // One slot: a kind that came back would land where it left.
  // On 1D boards (3 unique kinds total), allow returning kinds when all/most kinds just left so refills never starve.
  const uniqueKinds = 3 ** Math.max(1, attrs.length);
  const maxReturning =
    uniqueKinds <= left.size + 1
      ? n
      : n > 1
        ? DECK_RULES.maxReturning
        : 0;

  const best: { score: number; picks: number[] | null } = { score: -Infinity, picks: null };
  const picked: number[] = [];
  const walk = (from: number, returning: number) => {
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
      walk(p + 1, returning + back);
      picked.pop();
    }
  };
  walk(0, 0);
  const chosen = best.picks;
  if (!chosen) return null;
  // Seat them so no kind lands in the slot it just left (turn the order until none does)
  for (let turn = 0; turn < n; turn++) {
    const seated = chosen.map((_, i) => chosen[(i + turn) % n]);
    if (seated.every((p, i) => deckKinds[p] !== leftKinds[i])) return seated;
  }
  return chosen;
};
