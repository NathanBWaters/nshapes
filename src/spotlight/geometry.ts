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
  /** Which side the fighter portrait sits on (`left` in combat, `right` in menus). */
  avatarSide: 'left' | 'right';
  /** True when the dialogue had to flip vertically to avoid overlapping the spotlight target. */
  dodged: boolean;
  /** Exact offset from top or bottom edge (px). */
  edgeOffset: number;
}

const ESTIMATED_DIALOGUE_HEIGHT = 188;

/**
 * Compute where the character dialogue docks:
 * - Combat (`combat-top-left`): fighter stays on the LEFT, anchored at the TOP-LEFT
 *   (right by the live fighter portrait) — smoothly shifts to bottom-left ONLY if
 *   the spotlighted element itself sits in the top band and would be covered.
 * - Menu (`menu-bottom-right`): fighter stays on the RIGHT, anchored at the BOTTOM-RIGHT
 *   — smoothly shifts to top-right ONLY if the spotlighted element sits in the bottom
 *   band and would be covered.
 */
export const resolveDialogueDock = (
  placement: SpeakerPlacement,
  hole: TargetRect | null,
  screen: ScreenSize,
  insets: SafeInsets
): DialogueDockLayout => {
  const isCombat = placement === 'combat-top-left';
  const preferredVertical: 'top' | 'bottom' = isCombat ? 'top' : 'bottom';
  const avatarSide: 'left' | 'right' = isCombat ? 'left' : 'right';
  const topOffset = Math.max(insets.top + 8, 12);
  const bottomOffset = Math.max(insets.bottom + 10, 14);

  if (!hole) {
    return {
      vertical: preferredVertical,
      avatarSide,
      dodged: false,
      edgeOffset: preferredVertical === 'top' ? topOffset : bottomOffset,
    };
  }

  const cardH = Math.min(ESTIMATED_DIALOGUE_HEIGHT, Math.round(screen.height * 0.34));
  const topBandBottom = topOffset + cardH;
  const bottomBandTop = screen.height - bottomOffset - cardH;
  const holeTop = hole.y;
  const holeBottom = hole.y + hole.height;

  const overlapsTop = holeTop < topBandBottom + 8;
  const overlapsBottom = holeBottom > bottomBandTop - 8;

  if (preferredVertical === 'top') {
    // Only dodge to bottom if the spotlighted target overlaps the top band AND bottom has more room
    if (overlapsTop && (!overlapsBottom || screen.height - holeBottom > holeTop)) {
      return {
        vertical: 'bottom',
        avatarSide,
        dodged: true,
        edgeOffset: bottomOffset,
      };
    }
    return { vertical: 'top', avatarSide, dodged: false, edgeOffset: topOffset };
  }

  // Preferred bottom (menus): dodge to top if spotlighted target overlaps bottom band AND top has more room
  if (overlapsBottom && (!overlapsTop || holeTop > screen.height - holeBottom)) {
    return {
      vertical: 'top',
      avatarSide,
      dodged: true,
      edgeOffset: topOffset,
    };
  }
  return { vertical: 'bottom', avatarSide, dodged: false, edgeOffset: bottomOffset };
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
