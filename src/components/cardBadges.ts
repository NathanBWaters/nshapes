/**
 * Where a card's badges may sit, so that no badge ever covers a shape.
 *
 * Every badge lives in a rail along the top or bottom edge, and the shapes are laid out in what is left. The rails
 * are sized from the text size, and a short card (many cards, small phone) folds all of its badges into ONE rail so
 * the shapes keep their height. Stickers that belong to the board spot (Slot Power, hidden chest) straddle the card's
 * top edge: `STICKER_DEPTH` is how far they reach in.
 */

/** A card shorter than this keeps one badge rail instead of two. */
export const COMPACT_CARD_H = 132;
/** How far a spot's sticker reaches into the card from its top edge. */
export const STICKER_DEPTH = 7;
/** Space between a rail and the card's edge. */
export const RAIL_EDGE = 3;
/** Space between two badges in a rail. */
export const BADGE_GAP = 2;

export interface CardBadgeLayout {
  /** One rail (bottom) for everything. */
  compact: boolean;
  /** Height of every badge in a rail. */
  railH: number;
  /** Where the top rail starts. */
  railTop: number;
  /** Room kept free of shapes at the top and bottom of the card. */
  reserveTop: number;
  reserveBottom: number;
  /** Space between the bottom rail and the card's edge. */
  edge: number;
  /** Width a rail has for badges. */
  railW: number;
}

export const cardBadgeLayout = (opts: {
  cellW?: number; cellH?: number; textScale: number; hasTop: boolean; hasBottom: boolean;
  /** A warning across the top ("DON'T TAP"), which keeps its place on a short card too. */
  hasTopCenter?: boolean;
}): CardBadgeLayout => {
  const { cellW, cellH, textScale, hasTop, hasBottom, hasTopCenter = false } = opts;
  const compact = cellH !== undefined && cellH > 0 && cellH < COMPACT_CARD_H;
  const railH = Math.round((compact ? 15 : 19) * textScale);
  const railW = cellW ? cellW - RAIL_EDGE * 2 - 3 : Infinity;
  // On a board every card keeps the same room, badge or not: a shape that shrinks when its card gets a badge would
  // look like a different card.
  const onBoard = cellH !== undefined && cellH > 0;
  const any = onBoard || hasTop || hasBottom || hasTopCenter;
  if (compact) {
    // The card's own 3px padding is part of the room, so these are what must be added to it.
    return {
      compact, railH, railTop: STICKER_DEPTH, railW, edge: 1,
      reserveTop: hasTopCenter ? railH : 2, reserveBottom: railH,
    };
  }
  // Two equal rails keep the shapes in the middle of the card.
  const rail = any ? railH + STICKER_DEPTH : 0;
  return { compact, railH, railTop: STICKER_DEPTH, railW, edge: RAIL_EDGE, reserveTop: rail, reserveBottom: rail };
};

/** The "+2" pill that stands for the badges that did not fit. */
export const PILL_W = 26;
/** Width of a badge with this label, from the badge font (bold, about 0.66em a character). */
export const badgeWidth = (label: string, opts: { textScale: number; icon?: number; pad?: number }): number =>
  Math.ceil((opts.icon ? opts.icon + (label ? 2 : 0) : 0) + label.length * 11 * opts.textScale * 0.66 + (opts.pad ?? 5) * 2);

/** How many of these badges (in order) fit in a rail. When some do not, room is kept for the "+2" pill. */
export const fitBadges = (widths: readonly number[], available: number, max: number, pillW = PILL_W): number => {
  const fits = (n: number): boolean => {
    const shown = widths.slice(0, n);
    const parts = n < widths.length ? [...shown, pillW] : shown;
    return parts.reduce((sum, w) => sum + w, 0) + BADGE_GAP * Math.max(0, parts.length - 1) <= available;
  };
  for (let n = Math.min(max, widths.length); n > 0; n--) if (fits(n)) return n;
  return 0;
};

/**
 * What a short card's single rail keeps when everything does not fit. The numbers always stay (coins, power); the
 * sparkle goes first (the card is tinted anyway), then the coin's picture, then the "+2" pill.
 */
export const foldRail = (opts: {
  railW: number; coinW: number; codesW: number; holoW: number; powerW: number; chipsW: number; coinIconW?: number;
}): { holo: boolean; coinIcon: boolean; pill: boolean } => {
  const { railW, coinW, codesW, holoW, powerW, chipsW, coinIconW = 12 } = opts;
  const total = (parts: number[]): number => {
    const live = parts.filter(w => w > 0);
    return live.reduce((sum, w) => sum + w, 0) + BADGE_GAP * Math.max(0, live.length - 1);
  };
  if (total([coinW, codesW, holoW, powerW, chipsW]) <= railW) return { holo: true, coinIcon: true, pill: true };
  if (total([coinW, codesW, powerW, chipsW]) <= railW) return { holo: false, coinIcon: true, pill: true };
  if (total([coinW - coinIconW, codesW, powerW, chipsW]) <= railW) return { holo: false, coinIcon: false, pill: true };
  return { holo: false, coinIcon: false, pill: false };
};
