/** Where a guide puts things: the lit hole, the dark around it, the card beside it and the pointing hand. */
import type { Cutout, CutoutShape, HandDirection, TargetRect } from './types';

export interface ScreenSize { width: number; height: number; }
export interface SafeInsets { top: number; right: number; bottom: number; left: number; }
export interface ScrimBands { top: TargetRect; bottom: TargetRect; left: TargetRect; right: TargetRect; }
export interface GuideCardPlace {
  left: number; top: number; width: number;
  /** The side of the lit thing the card is on: the hand comes from the other one. */
  side: 'above' | 'below';
}
export interface HandPlacement { x: number; y: number; direction: HandDirection; }

export const DEFAULT_CUTOUT: Required<Cutout> = { shape: 'rounded', padding: 8, radius: 14 };

const CARD = { maxWidth: 380, inset: 12, gap: 16, minLane: 210 };
const HAND = 52;

const nn = (n: number) => (n < 0 ? 0 : n);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const intersectRect = (a: TargetRect, b: TargetRect): TargetRect | null => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

export const padTargetRect = (rect: TargetRect, padding: number, screen: ScreenSize): TargetRect => {
  const x = Math.max(2, rect.x - padding);
  const y = Math.max(2, rect.y - padding);
  const right = Math.min(screen.width - 2, rect.x + rect.width + padding);
  const bottom = Math.min(screen.height - 2, rect.y + rect.height + padding);
  return { x, y, width: Math.max(16, right - x), height: Math.max(16, bottom - y) };
};

export const resolveCutoutRadius = (shape: CutoutShape, width: number, height: number, radius: number): number => {
  const half = Math.min(width, height) / 2;
  return shape === 'rect' ? 0 : shape === 'circle' || shape === 'pill' ? half : Math.min(radius, half);
};

export const buildRoundedRectSubpath = (x: number, y: number, w: number, h: number, r: number): string => {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr <= 0.5) return `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
  return (
    `M${x + rr} ${y} H${x + w - rr} A${rr} ${rr} 0 0 1 ${x + w} ${y + rr} ` +
    `V${y + h - rr} A${rr} ${rr} 0 0 1 ${x + w - rr} ${y + h} ` +
    `H${x + rr} A${rr} ${rr} 0 0 1 ${x} ${y + h - rr} ` +
    `V${y + rr} A${rr} ${rr} 0 0 1 ${x + rr} ${y} Z`
  );
};

export const buildSpotlightSvgPath = (screen: ScreenSize, hole: (TargetRect & { radius: number }) | null): string => {
  const outer = `M0 0 H${screen.width} V${screen.height} H0 Z`;
  return !hole || hole.width <= 0 || hole.height <= 0
    ? outer
    : `${outer} ${buildRoundedRectSubpath(hole.x, hole.y, hole.width, hole.height, hole.radius)}`;
};

export const computeScrimBands = (hole: TargetRect, screen: ScreenSize): ScrimBands => {
  const r = hole.x + hole.width;
  const b = hole.y + hole.height;
  return {
    top: { x: 0, y: 0, width: screen.width, height: nn(hole.y) },
    bottom: { x: 0, y: nn(b), width: screen.width, height: nn(screen.height - b) },
    left: { x: 0, y: nn(hole.y), width: nn(hole.x), height: nn(hole.height) },
    right: { x: nn(r), y: nn(hole.y), width: nn(screen.width - r), height: nn(hole.height) },
  };
};

/**
 * The card stands right beside what it talks about, on the side with more room, and never leaves the screen. On a phone
 * on its side there is no room above or below, so it stands next to it. With nothing to show it is in the middle.
 */
export const placeGuideCard = (hole: TargetRect | null, screen: ScreenSize, insets: SafeInsets, cardHeight: number): GuideCardPlace => {
  const [l, r] = [Math.max(CARD.inset, insets.left + 8), screen.width - Math.max(CARD.inset, insets.right + 8)];
  const [lo, hi] = [Math.max(10, insets.top + 8), screen.height - Math.max(10, insets.bottom + 10)];
  const width = Math.min(CARD.maxWidth, r - l);
  const inside = (y: number) => clamp(y, lo, Math.max(lo, hi - cardHeight));
  const middle = l + (r - l - width) / 2;
  if (!hole) return { left: middle, top: inside((lo + hi - cardHeight) / 2), width, side: 'below' };
  const [above, below] = [hole.y - lo, hi - (hole.y + hole.height)];
  const side = below >= above ? 'below' : 'above';
  const lanes = { left: hole.x - CARD.gap - l, right: r - (hole.x + hole.width) - CARD.gap };
  const lane = lanes.left >= lanes.right ? 'left' : 'right';
  if (Math.max(above, below) < cardHeight && lanes[lane] >= CARD.minLane) {
    const w = Math.min(width, lanes[lane]);
    return { left: lane === 'left' ? hole.x - CARD.gap - w : hole.x + hole.width + CARD.gap, top: inside(hole.y + hole.height / 2 - cardHeight / 2), width: w, side };
  }
  return { left: middle, top: inside(side === 'below' ? hole.y + hole.height + CARD.gap : hole.y - CARD.gap - cardHeight), width, side };
};

export const resolveHandPlacement = (
  hole: TargetRect,
  screen: ScreenSize,
  cardSide: GuideCardPlace['side'],
  preferred?: HandDirection
): HandPlacement => {
  const [below, above, right, left] = [screen.height - (hole.y + hole.height), hole.y, screen.width - (hole.x + hole.width), hole.x];
  const s = HAND;
  const dir: HandDirection = preferred
    ?? (cardSide === 'below' && above >= s + 8 ? 'down'
      : cardSide === 'above' && below >= s + 8 ? 'up'
      : below >= s + 12 ? 'up'
      : above >= s + 12 ? 'down'
      : right >= s + 8 ? 'left'
      : left >= s + 8 ? 'right' : 'up');
  const [maxX, maxY] = [screen.width - s - 8, screen.height - s - 8];
  const sweetX = clamp(hole.x + hole.width * 0.62 - s / 2, 8, maxX);
  const midY = clamp(hole.y + hole.height / 2 - s / 2, 8, maxY);
  const [x, y] = dir === 'up' ? [sweetX, Math.min(maxY, hole.y + hole.height + 2)]
    : dir === 'down' ? [sweetX, Math.max(8, hole.y - s - 2)]
    : dir === 'left' ? [Math.min(maxX, hole.x + hole.width + 2), midY]
    : [Math.max(8, hole.x - s - 2), midY];
  return { x: Math.round(x), y: Math.round(y), direction: dir };
};
