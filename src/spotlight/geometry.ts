/** Pure spotlight cutout, 4-band interactive scrim, smart dialogue-dodge, and pointing-hand geometry. */
import type { Cutout, CutoutShape, HandDirection, SpeakerPlacement, TargetRect } from './types';

export interface ScreenSize { width: number; height: number; }
export interface SafeInsets { top: number; right: number; bottom: number; left: number; }
export interface ScrimBands { top: TargetRect; bottom: TargetRect; left: TargetRect; right: TargetRect; }
export interface DialogueDockLayout {
  vertical: 'top' | 'bottom';
  horizontal: 'left' | 'center' | 'right';
  avatarSide: 'left' | 'right';
  dodged: boolean;
  edgeOffset: number;
  maxWidth?: number;
}
export interface DialogueDockOptions { cardHeight?: number; cardMaxWidth?: number; }
export interface HandPlacement { x: number; y: number; direction: HandDirection; }

type V = 'top' | 'bottom';
type H = 'left' | 'center' | 'right';
type Cand = readonly [V, H, number?];

export const DEFAULT_CUTOUT: Required<Cutout> = { shape: 'rounded', padding: 8, radius: 14 };

const CFG = {
  maxW: 460, insetX: 10, margin: 8, wideBp: 720, minSideLaneW: 290,
  shortH: 500, shortRatio: 0.46, minShortLaneW: 200, handSize: 52,
};

const nn = (n: number) => (n < 0 ? 0 : n);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const intersectRect = (a: TargetRect, b: TargetRect): TargetRect | null => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

const overlapArea = (a: TargetRect, b: TargetRect): number => {
  const inter = intersectRect(a, b);
  return inter ? inter.width * inter.height : 0;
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

const isShortLandscape = (s: ScreenSize) => s.width > s.height && s.height < CFG.shortH;

const estimateDialogueHeight = (screen: ScreenSize): number =>
  isShortLandscape(screen)
    ? Math.min(148, Math.round(screen.height * 0.4))
    : Math.min(screen.width < 360 ? 236 : screen.width < CFG.wideBp ? 204 : 196, Math.round(screen.height * 0.42));

export const resolveDialogueDock = (
  placement: SpeakerPlacement,
  hole: TargetRect | null,
  screen: ScreenSize,
  insets: SafeInsets,
  options?: DialogueDockOptions
): DialogueDockLayout => {
  const isCombat = placement === 'combat-top-left';
  const prefV: V = isCombat ? 'top' : 'bottom';
  const avatarSide: 'left' | 'right' = isCombat ? 'left' : 'right';
  const isShort = isShortLandscape(screen);
  const topOff = Math.max(insets.top + (isShort ? 6 : 8), isShort ? 8 : 12);
  const botOff = Math.max(insets.bottom + (isShort ? 6 : 10), isShort ? 8 : 14);
  const leftIn = Math.max(CFG.insetX, insets.left + 8);
  const rightIn = Math.max(CFG.insetX, insets.right + 8);
  const isWide = screen.width >= CFG.wideBp;
  const prefH: H = isWide || isShort ? (isCombat ? 'left' : 'right') : 'center';
  const defaultMaxW = options?.cardMaxWidth ?? CFG.maxW;

  const dock = (vertical: V, horizontal: H, maxWidth?: number, dodged = vertical !== prefV || horizontal !== prefH): DialogueDockLayout => ({
    vertical, horizontal, avatarSide, dodged,
    edgeOffset: vertical === 'top' ? topOff : botOff,
    ...(maxWidth !== undefined ? { maxWidth } : null),
  });

  if (!hole) {
    return dock(prefV, prefH, isShort ? Math.min(defaultMaxW, Math.floor(screen.width * CFG.shortRatio)) : undefined, false);
  }

  const maxH = Math.max(100, screen.height - topOff - botOff);
  const cardH = options?.cardHeight && options.cardHeight > 40 ? Math.min(Math.ceil(options.cardHeight), maxH) : estimateDialogueHeight(screen);
  const usableW = Math.max(200, screen.width - leftIn - rightIn);
  const cardW = Math.min(defaultMaxW, usableW);
  const padHole: TargetRect = {
    x: hole.x - CFG.margin, y: hole.y - CFG.margin,
    width: hole.width + CFG.margin * 2, height: hole.height + CFG.margin * 2,
  };

  const overlapOf = (v: V, h: H, w = cardW): number => {
    const availW = Math.max(0, screen.width - leftIn - rightIn);
    const x = h === 'left' ? leftIn : h === 'right' ? Math.max(leftIn, screen.width - rightIn - w) : Math.max(leftIn, leftIn + (availW - w) / 2);
    const y = v === 'top' ? topOff : Math.max(topOff, screen.height - botOff - cardH);
    return overlapArea({ x, y, width: w, height: cardH }, padHole);
  };

  const pickBest = (list: readonly Cand[]) => {
    let best = list[0];
    let bestArea = Number.POSITIVE_INFINITY;
    for (const c of list) {
      const area = overlapOf(c[0], c[1], c[2] ?? cardW);
      if (area === 0) return { cand: c, area: 0 };
      if (area < bestArea) {
        bestArea = area;
        best = c;
      }
    }
    return { cand: best, area: bestArea };
  };

  const leftLaneW = Math.floor(hole.x - leftIn - CFG.margin - 2);
  const rightLaneW = Math.floor(screen.width - (hole.x + hole.width) - rightIn - CFG.margin - 2);
  const pickLane = (leftFirst: boolean, minW: number, cap: number) => {
    const lanes = leftFirst
      ? ([['left', leftLaneW], ['right', rightLaneW]] as const)
      : ([['right', rightLaneW], ['left', leftLaneW]] as const);
    const hit = lanes.find(([, w]) => w >= minW);
    return hit ? ([hit[0], Math.min(cap, hit[1])] as const) : null;
  };
  const vOrder: V[] = prefV === 'top' ? ['top', 'bottom'] : ['bottom', 'top'];

  if (isShort) {
    const halfCap = Math.min(defaultMaxW, Math.max(CFG.minShortLaneW, Math.floor(screen.width * CFG.shortRatio)), usableW);
    const opp: 'left' | 'right' = hole.x + hole.width / 2 >= screen.width / 2 ? 'left' : 'right';
    const other: 'left' | 'right' = opp === 'left' ? 'right' : 'left';
    const vPick = pickBest(vOrder.flatMap(v => ([prefH, opp, 'center'] as const).map<Cand>(h => [v, h, h === 'center' ? cardW : halfCap])));
    if (vPick.area === 0) return dock(vPick.cand[0], vPick.cand[1], vPick.cand[2]);
    const lane = pickLane(leftLaneW >= rightLaneW, CFG.minShortLaneW, halfCap);
    if (lane) return dock(prefV, lane[0], lane[1], true);
    const corner = pickBest([[vOrder[0], opp, halfCap], [vOrder[1], opp, halfCap], [vOrder[0], other, halfCap], [vOrder[1], other, halfCap]]);
    return dock(corner.cand[0], corner.cand[1], halfCap);
  }

  if (!isWide) {
    const [topO, botO] = [overlapOf('top', 'center'), overlapOf('bottom', 'center')];
    const preferTop = prefV === 'top';
    const [prefO, altO] = preferTop ? [topO, botO] : [botO, topO];
    const [prefS, altS] = preferTop ? [hole.y, screen.height - (hole.y + hole.height)] : [screen.height - (hole.y + hole.height), hole.y];
    const flip = prefO > 0 && (altO === 0 || altO < prefO || (altO === prefO && altS > prefS));
    return dock(flip ? (preferTop ? 'bottom' : 'top') : prefV, 'center');
  }

  const hOrder: H[] = isCombat ? ['left', 'right', 'center'] : ['right', 'left', 'center'];
  const widePick = pickBest(hOrder.flatMap(h => vOrder.map<Cand>(v => [v, h])));
  if (widePick.area === 0) return dock(widePick.cand[0], widePick.cand[1]);
  const lane = pickLane(isCombat, CFG.minSideLaneW, defaultMaxW);
  if (lane) return dock(prefV, lane[0], lane[1], lane[0] !== prefH);
  return dock(widePick.cand[0], widePick.cand[1]);
};

export const resolveHandPlacement = (
  hole: TargetRect,
  screen: ScreenSize,
  dock: DialogueDockLayout,
  preferred?: HandDirection
): HandPlacement => {
  const [below, above, right, left] = [screen.height - (hole.y + hole.height), hole.y, screen.width - (hole.x + hole.width), hole.x];
  const s = CFG.handSize;
  const dir: HandDirection = preferred
    ?? (dock.vertical === 'bottom' && above >= s + 8 ? 'down'
      : dock.vertical === 'top' && below >= s + 8 ? 'up'
      : below >= s + 12 ? 'up'
      : above >= s + 12 ? 'down'
      : dock.horizontal === 'right' && left >= s + 8 ? 'right'
      : dock.horizontal === 'left' && right >= s + 8 ? 'left'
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
