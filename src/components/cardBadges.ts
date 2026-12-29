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

/**
 * Priority ordering for card badges so critical gameplay hazards (Bomb countdown, Spike trap,
 * Frozen lock, Crystal lock) always surface ahead of secondary economy/synergy badges on compact 375px cards.
 */
export const BADGE_PRIORITY = {
  trapBomb: 10,
  trapSpike: 11,
  brainCard: 11.2,
  gleam: 11.3,
  frozen: 11.5,
  retrigger: 12,
  crystalLock: 13,
  goldenBall: 14,
  hazardChest: 15,
  orchard: 17,
  pinataMark: 18,
  stamp: 20,
  mark: 21.5,
  phantomWild: 23,
  deferredCoin: 24,
  sticky: 26,
  glass: 28,
  wildHalf: 29,
  twin: 43,
} as const;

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

export interface TopRailLayout {
  /** Whether the dedicated Top-Right corner anchor (Retrigger / Bomb / ½) fits without colliding with Top-Left. */
  showRight: boolean;
  /** Whether the Holo badge fits in the Top Rail beside Top-Left and Top-Right. */
  showHolo: boolean;
  /** Whether the full "HOLO" word fits (only when Top-Left is otherwise empty and room allows). */
  showHoloWord: boolean;
  /** Horizontal pixels reserved by the Top-Right corner anchor (including gap if shown). */
  rightReservedW: number;
  /** Horizontal pixels consumed by Top-Left + Holo. */
  leftUsedW: number;
}

/**
 * Splits the top rail cleanly between Top-Left (colorblind / 1·2·3 / coin / Holo) and Top-Right
 * (Retrigger ↻1/↻2, Bomb countdown 18s, or Full Wildcard ½) so the two corners can never overlap.
 */
export const layoutTopRail = (opts: {
  railW: number;
  leftW: number;
  rightW: number;
  hasHolo: boolean;
  holoWordW: number;
  holoIconW: number;
}): TopRailLayout => {
  const { railW, leftW, rightW, hasHolo, holoWordW, holoIconW } = opts;
  const needRight = rightW > 0;
  const rightWithGap = needRight ? rightW + (leftW > 0 ? BADGE_GAP : 0) : 0;
  const showRight = needRight && leftW + rightWithGap <= railW;
  const rightReservedW = showRight ? rightW + BADGE_GAP : 0;
  const availLeft = Math.max(0, railW - rightReservedW);

  if (!hasHolo) {
    return { showRight, showHolo: false, showHoloWord: false, rightReservedW, leftUsedW: leftW };
  }
  const canWord = leftW === 0 && holoWordW <= availLeft;
  if (canWord) {
    return { showRight, showHolo: true, showHoloWord: true, rightReservedW, leftUsedW: holoWordW };
  }
  const iconTotal = leftW > 0 ? leftW + BADGE_GAP + holoIconW : holoIconW;
  const showHolo = iconTotal <= availLeft;
  return {
    showRight,
    showHolo,
    showHoloWord: false,
    rightReservedW,
    leftUsedW: showHolo ? iconTotal : leftW,
  };
};

export interface BottomRailLayout {
  /** Whether a dedicated Bottom-Right Pop-Off Stamp / Orchard anchor fits beside Power without crowding Bottom-Left. */
  keepRightAnchor: boolean;
  /** Total pixels reserved on the right side of the bottom rail (Power + optional Right Anchor). */
  rightUsedW: number;
  /** Remaining pixels available for Bottom-Left prioritized chips (+ overflow pill). */
  leftAvailableW: number;
}

/**
 * Splits the bottom rail between Bottom-Left (Frost, Golden Ball, Phantom Wild, Sticky, Marks) and
 * Bottom-Right (Pop-Off Stamp / Orchard + Card Power) so badges never collide horizontally.
 */
export const layoutBottomRail = (opts: {
  railW: number;
  powerW: number;
  rightAnchorW: number;
  hasLeftChips: boolean;
  minLeftW?: number;
}): BottomRailLayout => {
  const { railW, powerW, rightAnchorW, hasLeftChips, minLeftW = PILL_W } = opts;
  const needAnchor = rightAnchorW > 0;
  if (!needAnchor) {
    const rightUsedW = powerW > 0 ? powerW + BADGE_GAP : 0;
    return { keepRightAnchor: false, rightUsedW, leftAvailableW: Math.max(0, railW - rightUsedW) };
  }
  const combinedRight = powerW > 0 ? powerW + BADGE_GAP + rightAnchorW : rightAnchorW;
  const leftReserve = hasLeftChips ? minLeftW + BADGE_GAP : 0;
  if (combinedRight + leftReserve <= railW) {
    const rightUsedW = combinedRight + (hasLeftChips ? BADGE_GAP : 0);
    return {
      keepRightAnchor: true,
      rightUsedW,
      leftAvailableW: Math.max(0, railW - rightUsedW),
    };
  }
  // Narrow cell: keep Power anchored on the right and fold Stamp/Orchard into the prioritized tray.
  const rightUsedW = powerW > 0 ? powerW + BADGE_GAP : 0;
  return {
    keepRightAnchor: false,
    rightUsedW,
    leftAvailableW: Math.max(0, railW - rightUsedW),
  };
};

export interface MatTabLayout {
  /** Height of the board-slot mat tab straddling the card's top edge. */
  height: number;
  /** Top offset relative to the card slot cell (negative = peeks cleanly above the card). */
  top: number;
  /** Maximum depth the mat tab reaches into the top of the card (strictly <= STICKER_DEPTH). */
  insetDepth: number;
}

/**
 * Places a permanent Board-Slot Mat Tab (Spot Power + Slot Stamp / Cairn emblem) straddling the
 * card's top edge so it stays completely outside the card's center shape zone on every board size.
 */
export const matTabLayout = (opts: { compact: boolean; textScale: number }): MatTabLayout => {
  const { compact, textScale } = opts;
  const height = Math.round((compact ? 14 : 16) * Math.min(1.15, Math.max(1, textScale)));
  const insetDepth = compact ? 4 : STICKER_DEPTH;
  return { height, top: insetDepth - height, insetDepth };
};
