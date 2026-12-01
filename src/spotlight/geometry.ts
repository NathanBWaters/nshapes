/**
 * Pure spotlight cutout, 4-band interactive scrim, smart dialogue-dodge, and
 * pointing-hand placement geometry. Framework-free so every calculation is
 * unit-tested in milliseconds.
 */
import type { Cutout, CutoutShape, HandDirection, SpeakerPlacement, TargetRect } from './types';

export interface ScreenSize {
  width: number;
  height: number;
}

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ScrimBands {
  top: TargetRect;
  bottom: TargetRect;
  left: TargetRect;
  right: TargetRect;
}

export const DEFAULT_CUTOUT: Required<Cutout> = {
  shape: 'rounded',
  padding: 8,
  radius: 14,
};

const clampNonNeg = (n: number): number => (n < 0 ? 0 : n);

/** Intersect two rectangles, returning `null` if they do not overlap with positive area. */
export const intersectRect = (a: TargetRect, b: TargetRect): TargetRect | null => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  const width = right - x;
  const height = bottom - y;
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
};

const rectOverlapArea = (a: TargetRect, b: TargetRect): number => {
  const inter = intersectRect(a, b);
  return inter ? inter.width * inter.height : 0;
};

/** Expand a target rectangle by `padding` and clamp cleanly inside the viewport. */
export const padTargetRect = (
  rect: TargetRect,
  padding: number,
  screen: ScreenSize
): TargetRect => {
  const x = Math.max(2, rect.x - padding);
  const y = Math.max(2, rect.y - padding);
  const right = Math.min(screen.width - 2, rect.x + rect.width + padding);
  const bottom = Math.min(screen.height - 2, rect.y + rect.height + padding);
  return {
    x,
    y,
    width: Math.max(16, right - x),
    height: Math.max(16, bottom - y),
  };
};

/** Resolve corner radius for a cutout shape. */
export const resolveCutoutRadius = (
  shape: CutoutShape,
  width: number,
  height: number,
  radius: number
): number => {
  const half = Math.min(width, height) / 2;
  switch (shape) {
    case 'rect':
      return 0;
    case 'circle':
    case 'pill':
      return half;
    case 'rounded':
    default:
      return Math.min(radius, half);
  }
};

/** Build a clockwise rounded-rect SVG sub-path. */
export const buildRoundedRectSubpath = (
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): string => {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr <= 0.5) {
    return `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
  }
  return (
    `M${x + rr} ${y} ` +
    `H${x + w - rr} A${rr} ${rr} 0 0 1 ${x + w} ${y + rr} ` +
    `V${y + h - rr} A${rr} ${rr} 0 0 1 ${x + w - rr} ${y + h} ` +
    `H${x + rr} A${rr} ${rr} 0 0 1 ${x} ${y + h - rr} ` +
    `V${y + rr} A${rr} ${rr} 0 0 1 ${x + rr} ${y} Z`
  );
};

/**
 * Full-screen SVG path with an optional rounded-rect spotlight hole punched out
 * using `fillRule="evenodd"`.
 */
export const buildSpotlightSvgPath = (
  screen: ScreenSize,
  hole: (TargetRect & { radius: number }) | null
): string => {
  const outer = `M0 0 H${screen.width} V${screen.height} H0 Z`;
  if (!hole || hole.width <= 0 || hole.height <= 0) return outer;
  return `${outer} ${buildRoundedRectSubpath(hole.x, hole.y, hole.width, hole.height, hole.radius)}`;
};

/**
 * Four touch-blocking scrim rectangles framing the spotlight hole so real taps
 * inside `hole` fall straight through to the underlying UI button/node on Web,
 * iOS, and Android.
 */
export const computeScrimBands = (hole: TargetRect, screen: ScreenSize): ScrimBands => {
  const holeRight = hole.x + hole.width;
  const holeBottom = hole.y + hole.height;
  return {
    top: { x: 0, y: 0, width: screen.width, height: clampNonNeg(hole.y) },
    bottom: {
      x: 0,
      y: clampNonNeg(holeBottom),
      width: screen.width,
      height: clampNonNeg(screen.height - holeBottom),
    },
    left: {
      x: 0,
      y: clampNonNeg(hole.y),
      width: clampNonNeg(hole.x),
      height: clampNonNeg(hole.height),
    },
    right: {
      x: clampNonNeg(holeRight),
      y: clampNonNeg(hole.y),
      width: clampNonNeg(screen.width - holeRight),
      height: clampNonNeg(hole.height),
    },
  };
};

export interface DialogueDockLayout {
  /** Vertical anchor chosen so the dialogue box never covers the spotlighted target. */
  vertical: 'top' | 'bottom';
  /** Horizontal alignment of the dialogue row within the screen dock. */
  horizontal: 'left' | 'center' | 'right';
  /** Which side the fighter portrait sits on (`left` in combat, `right` in menus). */
  avatarSide: 'left' | 'right';
  /** True when the dialogue had to flip vertically or shift sides to avoid overlapping the target. */
  dodged: boolean;
  /** Exact offset from top or bottom edge (px). */
  edgeOffset: number;
  /** Optional width cap (px) when docking into a clear side lane on wide screens. */
  maxWidth?: number;
}

export interface DialogueDockOptions {
  /** Actual rendered dialogue height measured via `onLayout` (px). */
  cardHeight?: number;
  /** Preferred maximum width of the dialogue row (px, default 460). */
  cardMaxWidth?: number;
}

const DEFAULT_DIALOGUE_MAX_WIDTH = 460;
const DOCK_INSET_X = 10;
const HOLE_BREATHING_MARGIN = 8;
const WIDE_SCREEN_BREAKPOINT = 720;
const MIN_SIDE_LANE_WIDTH = 290;
const SHORT_LANDSCAPE_MAX_H = 500;
const SHORT_LANDSCAPE_MAX_WIDTH_RATIO = 0.46;
const MIN_LANDSCAPE_SIDE_LANE_WIDTH = 200;

const isShortLandscapeScreen = (screen: ScreenSize): boolean =>
  screen.width > screen.height && screen.height < SHORT_LANDSCAPE_MAX_H;

const estimateDialogueHeight = (screen: ScreenSize): number => {
  if (isShortLandscapeScreen(screen)) {
    return Math.min(148, Math.round(screen.height * 0.4));
  }
  const raw =
    screen.width < 360
      ? 236
      : screen.width < WIDE_SCREEN_BREAKPOINT
        ? 204
        : 196;
  return Math.min(raw, Math.round(screen.height * 0.42));
};

const computeCandidateCardRect = (
  vertical: 'top' | 'bottom',
  horizontal: 'left' | 'center' | 'right',
  cardW: number,
  cardH: number,
  topOffset: number,
  bottomOffset: number,
  screen: ScreenSize,
  leftInset = DOCK_INSET_X,
  rightInset = DOCK_INSET_X
): TargetRect => {
  const usableW = Math.max(0, screen.width - leftInset - rightInset);
  const x =
    horizontal === 'left'
      ? leftInset
      : horizontal === 'right'
        ? Math.max(leftInset, screen.width - rightInset - cardW)
        : Math.max(leftInset, leftInset + (usableW - cardW) / 2);
  const y =
    vertical === 'top'
      ? topOffset
      : Math.max(topOffset, screen.height - bottomOffset - cardH);
  return { x, y, width: cardW, height: cardH };
};

/**
 * Compute where the character dialogue docks:
 * - Combat (`combat-top-left`): fighter stays on the LEFT, anchored at the TOP-LEFT
 *   (right by the live fighter portrait) — smoothly shifts to bottom-left (or clear side
 *   lane on wide / short-landscape screens) whenever the spotlighted element would be covered.
 * - Menu (`menu-bottom-right`): fighter stays on the RIGHT, anchored at the BOTTOM-RIGHT
 *   — smoothly shifts to top-right (or clear side lane on wide / short-landscape screens)
 *   whenever the spotlighted element would be covered.
 */
export const resolveDialogueDock = (
  placement: SpeakerPlacement,
  hole: TargetRect | null,
  screen: ScreenSize,
  insets: SafeInsets,
  options?: DialogueDockOptions
): DialogueDockLayout => {
  const isCombat = placement === 'combat-top-left';
  const preferredVertical: 'top' | 'bottom' = isCombat ? 'top' : 'bottom';
  const avatarSide: 'left' | 'right' = isCombat ? 'left' : 'right';
  const isShortLandscape = isShortLandscapeScreen(screen);
  const topOffset = Math.max(insets.top + (isShortLandscape ? 6 : 8), isShortLandscape ? 8 : 12);
  const bottomOffset = Math.max(insets.bottom + (isShortLandscape ? 6 : 10), isShortLandscape ? 8 : 14);
  const leftInset = Math.max(DOCK_INSET_X, insets.left + 8);
  const rightInset = Math.max(DOCK_INSET_X, insets.right + 8);
  const isWide = screen.width >= WIDE_SCREEN_BREAKPOINT;
  const preferredHorizontal: 'left' | 'center' | 'right' =
    isWide || isShortLandscape
      ? isCombat
        ? 'left'
        : 'right'
      : 'center';

  if (!hole) {
    return {
      vertical: preferredVertical,
      horizontal: preferredHorizontal,
      avatarSide,
      dodged: false,
      edgeOffset: preferredVertical === 'top' ? topOffset : bottomOffset,
      ...(isShortLandscape
        ? { maxWidth: Math.min(options?.cardMaxWidth ?? DEFAULT_DIALOGUE_MAX_WIDTH, Math.floor(screen.width * SHORT_LANDSCAPE_MAX_WIDTH_RATIO)) }
        : null),
    };
  }

  const maxAvailableH = Math.max(100, screen.height - topOffset - bottomOffset);
  const cardH =
    options?.cardHeight && options.cardHeight > 40
      ? Math.min(Math.ceil(options.cardHeight), maxAvailableH)
      : estimateDialogueHeight(screen);
  const defaultMaxW = options?.cardMaxWidth ?? DEFAULT_DIALOGUE_MAX_WIDTH;
  const usableW = Math.max(200, screen.width - leftInset - rightInset);
  const cardW = Math.min(defaultMaxW, usableW);

  const paddedHole: TargetRect = {
    x: hole.x - HOLE_BREATHING_MARGIN,
    y: hole.y - HOLE_BREATHING_MARGIN,
    width: hole.width + HOLE_BREATHING_MARGIN * 2,
    height: hole.height + HOLE_BREATHING_MARGIN * 2,
  };

  // Short landscape (e.g. 667x375, 844x390, 915x412): try preferred top/bottom first,
  // and whenever vertical docking would intersect `hole`, dock horizontally into the
  // opposite left/right half (`maxWidth <= screen.width * 0.46`) so tap targets stay 100% clear.
  if (isShortLandscape) {
    const landscapeHalfCap = Math.min(
      defaultMaxW,
      Math.max(MIN_LANDSCAPE_SIDE_LANE_WIDTH, Math.floor(screen.width * SHORT_LANDSCAPE_MAX_WIDTH_RATIO)),
      usableW
    );
    const verticalOrder: ('top' | 'bottom')[] =
      preferredVertical === 'top' ? ['top', 'bottom'] : ['bottom', 'top'];
    const holeCenterX = hole.x + hole.width / 2;
    const oppositeSide: 'left' | 'right' = holeCenterX >= screen.width / 2 ? 'left' : 'right';
    const otherSide: 'left' | 'right' = oppositeSide === 'left' ? 'right' : 'left';

    // 1. Check clear vertical top/bottom dock first (preferring preferredHorizontal then oppositeSide)
    for (const v of verticalOrder) {
      for (const h of [preferredHorizontal, oppositeSide, 'center'] as const) {
        const w = h === 'center' ? cardW : landscapeHalfCap;
        const rect = computeCandidateCardRect(v, h, w, cardH, topOffset, bottomOffset, screen, leftInset, rightInset);
        if (rectOverlapArea(rect, paddedHole) === 0) {
          return {
            vertical: v,
            horizontal: h,
            avatarSide,
            dodged: v !== preferredVertical || h !== preferredHorizontal,
            edgeOffset: v === 'top' ? topOffset : bottomOffset,
            maxWidth: w,
          };
        }
      }
    }

    // 2. Vertical docking intersected `hole` — dock horizontally to the opposite clear left/right half
    const leftLaneW = Math.floor(hole.x - leftInset - HOLE_BREATHING_MARGIN - 2);
    const rightLaneW = Math.floor(screen.width - (hole.x + hole.width) - rightInset - HOLE_BREATHING_MARGIN - 2);
    const laneCandidates: { horizontal: 'left' | 'right'; laneW: number }[] =
      leftLaneW >= rightLaneW
        ? [
            { horizontal: 'left', laneW: leftLaneW },
            { horizontal: 'right', laneW: rightLaneW },
          ]
        : [
            { horizontal: 'right', laneW: rightLaneW },
            { horizontal: 'left', laneW: leftLaneW },
          ];

    for (const lane of laneCandidates) {
      if (lane.laneW >= MIN_LANDSCAPE_SIDE_LANE_WIDTH) {
        const fittedWidth = Math.min(landscapeHalfCap, lane.laneW);
        return {
          vertical: preferredVertical,
          horizontal: lane.horizontal,
          avatarSide,
          dodged: true,
          edgeOffset: preferredVertical === 'top' ? topOffset : bottomOffset,
          maxWidth: fittedWidth,
        };
      }
    }

    // 3. Fallback for ultra-wide targets: pick minimum-overlap corner capped at landscapeHalfCap
    const cornerCandidates: { vertical: 'top' | 'bottom'; horizontal: 'left' | 'right' }[] = [
      { vertical: verticalOrder[0], horizontal: oppositeSide },
      { vertical: verticalOrder[1], horizontal: oppositeSide },
      { vertical: verticalOrder[0], horizontal: otherSide },
      { vertical: verticalOrder[1], horizontal: otherSide },
    ];
    let best = cornerCandidates[0];
    let bestArea = Number.POSITIVE_INFINITY;
    for (const cand of cornerCandidates) {
      const rect = computeCandidateCardRect(
        cand.vertical,
        cand.horizontal,
        landscapeHalfCap,
        cardH,
        topOffset,
        bottomOffset,
        screen,
        leftInset,
        rightInset
      );
      const area = rectOverlapArea(rect, paddedHole);
      if (area < bestArea) {
        bestArea = area;
        best = cand;
      }
    }
    return {
      vertical: best.vertical,
      horizontal: best.horizontal,
      avatarSide,
      dodged: best.vertical !== preferredVertical || best.horizontal !== preferredHorizontal,
      edgeOffset: best.vertical === 'top' ? topOffset : bottomOffset,
      maxWidth: landscapeHalfCap,
    };
  }

  if (!isWide) {
    const topRect = computeCandidateCardRect(
      'top',
      'center',
      cardW,
      cardH,
      topOffset,
      bottomOffset,
      screen,
      leftInset,
      rightInset
    );
    const bottomRect = computeCandidateCardRect(
      'bottom',
      'center',
      cardW,
      cardH,
      topOffset,
      bottomOffset,
      screen,
      leftInset,
      rightInset
    );
    const topOverlap = rectOverlapArea(topRect, paddedHole);
    const bottomOverlap = rectOverlapArea(bottomRect, paddedHole);
    const holeTop = hole.y;
    const holeBottom = hole.y + hole.height;
    const spaceBelow = screen.height - holeBottom;

    let vertical: 'top' | 'bottom' = preferredVertical;
    if (preferredVertical === 'top') {
      if (topOverlap > 0) {
        if (bottomOverlap === 0 || bottomOverlap < topOverlap || (bottomOverlap === topOverlap && spaceBelow > holeTop)) {
          vertical = 'bottom';
        }
      }
    } else if (bottomOverlap > 0) {
      if (topOverlap === 0 || topOverlap < bottomOverlap || (topOverlap === bottomOverlap && holeTop > spaceBelow)) {
        vertical = 'top';
      }
    }

    return {
      vertical,
      horizontal: 'center',
      avatarSide,
      dodged: vertical !== preferredVertical,
      edgeOffset: vertical === 'top' ? topOffset : bottomOffset,
    };
  }

  // Wide screen (>= 720px): solve 2D placement over preferred corners first at full width.
  const candidates: { vertical: 'top' | 'bottom'; horizontal: 'left' | 'center' | 'right' }[] =
    isCombat
      ? [
          { vertical: 'top', horizontal: 'left' },
          { vertical: 'bottom', horizontal: 'left' },
          { vertical: 'top', horizontal: 'right' },
          { vertical: 'bottom', horizontal: 'right' },
          { vertical: 'top', horizontal: 'center' },
          { vertical: 'bottom', horizontal: 'center' },
        ]
      : [
          { vertical: 'bottom', horizontal: 'right' },
          { vertical: 'top', horizontal: 'right' },
          { vertical: 'bottom', horizontal: 'left' },
          { vertical: 'top', horizontal: 'left' },
          { vertical: 'bottom', horizontal: 'center' },
          { vertical: 'top', horizontal: 'center' },
        ];

  let bestCandidate = candidates[0];
  let bestOverlap = Number.POSITIVE_INFINITY;

  for (const cand of candidates) {
    const rect = computeCandidateCardRect(
      cand.vertical,
      cand.horizontal,
      cardW,
      cardH,
      topOffset,
      bottomOffset,
      screen,
      leftInset,
      rightInset
    );
    const overlap = rectOverlapArea(rect, paddedHole);
    if (overlap === 0) {
      return {
        vertical: cand.vertical,
        horizontal: cand.horizontal,
        avatarSide,
        dodged: cand.vertical !== preferredVertical || cand.horizontal !== preferredHorizontal,
        edgeOffset: cand.vertical === 'top' ? topOffset : bottomOffset,
      };
    }
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestCandidate = cand;
    }
  }

  // If tall/centered targets (e.g. desktop `combat:board`) clip the full 460px width,
  // check whether a clear left or right vertical lane (>= 290px) fits with ZERO overlap.
  const leftLaneW = Math.floor(hole.x - leftInset - HOLE_BREATHING_MARGIN - 2);
  const rightLaneW = Math.floor(
    screen.width - (hole.x + hole.width) - rightInset - HOLE_BREATHING_MARGIN - 2
  );
  const laneOrder: { horizontal: 'left' | 'right'; laneW: number }[] = isCombat
    ? [
        { horizontal: 'left', laneW: leftLaneW },
        { horizontal: 'right', laneW: rightLaneW },
      ]
    : [
        { horizontal: 'right', laneW: rightLaneW },
        { horizontal: 'left', laneW: leftLaneW },
      ];

  for (const lane of laneOrder) {
    if (lane.laneW >= MIN_SIDE_LANE_WIDTH) {
      const fittedWidth = Math.min(defaultMaxW, lane.laneW);
      return {
        vertical: preferredVertical,
        horizontal: lane.horizontal,
        avatarSide,
        dodged: lane.horizontal !== preferredHorizontal,
        edgeOffset: preferredVertical === 'top' ? topOffset : bottomOffset,
        maxWidth: fittedWidth,
      };
    }
  }

  return {
    vertical: bestCandidate.vertical,
    horizontal: bestCandidate.horizontal,
    avatarSide,
    dodged:
      bestCandidate.vertical !== preferredVertical ||
      bestCandidate.horizontal !== preferredHorizontal,
    edgeOffset: bestCandidate.vertical === 'top' ? topOffset : bottomOffset,
  };
};

export interface HandPlacement {
  x: number;
  y: number;
  direction: HandDirection;
}

const HAND_SIZE = 52;

/**
 * Position the animated pointing hand right beside an interactive `tap-target`
 * cutout without clipping off screen or colliding with the dialogue box.
 */
export const resolveHandPlacement = (
  hole: TargetRect,
  screen: ScreenSize,
  dock: DialogueDockLayout,
  preferred?: HandDirection
): HandPlacement => {
  const spaceBelow = screen.height - (hole.y + hole.height);
  const spaceAbove = hole.y;
  const spaceRight = screen.width - (hole.x + hole.width);
  const spaceLeft = hole.x;

  let dir: HandDirection;
  if (preferred) {
    dir = preferred;
  } else if (dock.vertical === 'bottom' && spaceAbove >= HAND_SIZE + 8) {
    dir = 'down';
  } else if (dock.vertical === 'top' && spaceBelow >= HAND_SIZE + 8) {
    dir = 'up';
  } else if (spaceBelow >= HAND_SIZE + 12) {
    dir = 'up';
  } else if (spaceAbove >= HAND_SIZE + 12) {
    dir = 'down';
  } else if (dock.horizontal === 'right' && spaceLeft >= HAND_SIZE + 8) {
    dir = 'right';
  } else if (dock.horizontal === 'left' && spaceRight >= HAND_SIZE + 8) {
    dir = 'left';
  } else if (spaceRight >= HAND_SIZE + 8) {
    dir = 'left';
  } else if (spaceLeft >= HAND_SIZE + 8) {
    dir = 'right';
  } else {
    dir = 'up';
  }

  const cx = hole.x + hole.width / 2;
  const cy = hole.y + hole.height / 2;

  let x = cx - HAND_SIZE / 2;
  let y = hole.y + hole.height + 2;

  if (dir === 'up') {
    // Hand sits below target, index finger pointing UP at target's lower-right sweet spot
    x = Math.min(screen.width - HAND_SIZE - 8, Math.max(8, hole.x + hole.width * 0.62 - HAND_SIZE / 2));
    y = Math.min(screen.height - HAND_SIZE - 8, hole.y + hole.height + 2);
  } else if (dir === 'down') {
    // Hand sits above target, pointing DOWN at target
    x = Math.min(screen.width - HAND_SIZE - 8, Math.max(8, hole.x + hole.width * 0.62 - HAND_SIZE / 2));
    y = Math.max(8, hole.y - HAND_SIZE - 2);
  } else if (dir === 'left') {
    // Hand sits to the right of target, pointing LEFT
    x = Math.min(screen.width - HAND_SIZE - 8, hole.x + hole.width + 2);
    y = Math.min(screen.height - HAND_SIZE - 8, Math.max(8, cy - HAND_SIZE / 2));
  } else {
    // Hand sits to the left of target, pointing RIGHT
    x = Math.max(8, hole.x - HAND_SIZE - 2);
    y = Math.min(screen.height - HAND_SIZE - 8, Math.max(8, cy - HAND_SIZE / 2));
  }

  return { x: Math.round(x), y: Math.round(y), direction: dir };
};
