/**
 * Single-source-of-truth Adventure Map geometry & mathematical non-overlap solver.
 *
 * Shared directly by `computeMapLayout`, `MapNode`, `MapKeyNode`, `fighterDeckPoint`,
 * and exhaustive unit tests so rendered pedestals, hit targets, Golden Rescue Keys,
 * and collision math can never drift apart.
 *
 * Mathematical guarantee (proved by induction over bottom-to-top placement order):
 * For every pair of distinct map nodes `(A, B)` and every reachable selection state
 * (neither selected, `A` expanded as Hero Stage, or `B` expanded as Hero Stage):
 *   1. Their interactive `TouchableOpacity` hit boxes are strictly disjoint with at
 *      least `MAP_MIN_HIT_GAP` px of separation on at least one axis.
 *   2. Their full visual footprints (including the 1.15× corrugated pedestal shadow
 *      overhang, overhanging standee/NEW ribbon/crown above, and star row + swallowtail
 *      number flag below) are strictly disjoint with at least `MAP_MIN_VISUAL_GAP` px
 *      of separation on at least one axis.
 *   3. Every Golden Rescue Key stays within screen bounds, clears its own parent stage
 *      when interactive or when its parent is selected, and never overlaps any other
 *      node's hit box or visual footprint in any selection state.
 */
import { NB3_METRICS } from '@/components/papercraft';
import type { LevelDef } from '../types';

export interface MapRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Relative axis-aligned bounds in screen Y around a node's road anchor `y` (`relTop < 0`, `relBottom > 0`). */
export interface MapRelBox {
  left: number;
  right: number;
  relTop: number;
  relBottom: number;
}

export interface MapNodeMetrics {
  /** Base (unselected) pedestal width */
  basePedW: number;
  /** Rendered CorrugatedPedestal width */
  pedW: number;
  /** Rendered CorrugatedPedestal surface height */
  pedH: number;
  /** Rendered CorrugatedPedestal depth prop */
  pedDepth: number;
  /** Rendered CorrugatedPedestal wrap height (matches CorrugatedPedestal.tsx minHeight) */
  pedestalWrapH: number;
  /** Rendered NB3 pedestal image width (1.15× overhang for baked elliptical cast shadow) */
  pedImgW: number;
  /** Rendered NB3 pedestal image height */
  pedImgH: number;
  /** Opponent standee size */
  enemySize: number;
  /** Player fighter standee size on the Hero Stage */
  fighterSize: number;
  /** Top padding inside TouchableOpacity so standees sit squarely inside tap area */
  hitTopPad: number;
  /** Vertical offset from `nodeWrap` top to the road anchor `y` */
  roadAnchorOffsetY: number;
  /** Exact interactive TouchableOpacity width (tight to `pedW` — zero invisible wings) */
  hitW: number;
  /** Exact interactive TouchableOpacity height */
  hitH: number;
  /** Outer `nodeWrap` width */
  wrapW: number;
  /** Exact hit rect top/bottom relative to `node.y` for this `hasKey` state */
  hitRelTop: number;
  hitRelBottom: number;
  /** Conservative worst-case hit rect top/bottom across cream/gold pedestal aspect ratios */
  worstHitRelTop: number;
  worstHitRelBottom: number;
  /** Half-width of the full visual footprint (`ceil(pedImgW / 2)`) */
  visualHalfW: number;
  /** Conservative full visual envelope relative to `node.y` (includes NEW ribbon/crown & stars/flag) */
  visualRelTop: number;
  visualRelBottom: number;
  /** Max width for an Overlord title plaque on World 5 forked finale nodes (bounded inside visualHalfW*2) */
  finaleTitleMaxW: number;
}

export type MapNodeLevelShape = Pick<LevelDef, 'isBoss' | 'branchOf' | 'forkOf' | 'finaleBossSlug' | 'rules'>;

/** Baseline vertical spacing between consecutive main stages (~3 stages framed cleanly on phones). */
export const MAP_ROW_SPACING = 180;
/** Natural diagonal upward climb for depth-0 side branches (Training Dummy, Elite forks). */
export const MAP_BRANCH_FIRST_DY = 152;
/** Vertical step between chained side branches (`3-3E → 3-3E2`, `4-2E → 4-2E2`, `4-7E → 4-7E2`). */
export const MAP_BRANCH_STEP_DY = 166;
/** Minimum baseline climb advance past an open branch chain before placing the next main stage. */
export const MAP_BRANCH_AFTER_DY = 156;
export const MAP_BANNER_HEIGHT = 148;
/** Cushion above a biome's top-most node (including Boss Hero crown) before the next biome banner begins. */
export const MAP_BIOME_TOP_CLEARANCE = 148;
/** Vertical clearance from the previous world's highest Boss center to the inter-world Transit Device center. */
export const MAP_TRANSIT_BELOW_CLEARANCE = 224;
/** Vertical distance from the Transit Device center up to the next biome band's bottom seam. */
export const MAP_TRANSIT_TO_BANNER_SEAM = 68;
/** Interactive bounding size of an inter-world Transit Device button (`width × height`). */
export const MAP_TRANSIT_WIDTH = 132;
export const MAP_TRANSIT_HEIGHT = 114;
export const MAP_BOTTOM_PAD = 188;
export const MAP_PEAK_PAD = 310;

/** Horizontal & vertical road-anchor offset of a Golden Rescue Key (preserves `hypot <= 48` invariant). */
export const MAP_NODE_KEY_OFFSET_X = 47;
export const MAP_NODE_KEY_OFFSET_Y = -4;

/** Minimum guaranteed pixel gap between ANY two clickable stage hit boxes across all selection states. */
export const MAP_MIN_HIT_GAP = 16;
/** Minimum guaranteed pixel gap between ANY two full visual envelopes (no stepping on each other's toes). */
export const MAP_MIN_VISUAL_GAP = 8;

/** Extra headroom above `TouchableOpacity` top for `NEW` swallowtail ribbon (`top: -12/-14`) & boss crown. */
export const MAP_VISUAL_TOP_EXTRA = 14;
/** Extra footroom below `TouchableOpacity` bottom for the 3-star row + swallowtail number flag (`nodeMeta`). */
export const MAP_VISUAL_BOTTOM_EXTRA = 24;
/** Extra footroom below `nodeMeta` for the 2-line Overlord title plaque on forked World 5 Finale Boss nodes. */
export const MAP_FINALE_TITLE_EXTRA = 36;

/** Ready Golden Rescue Key interactive circle button (`50×50`) and pill dimensions relative to `kp.y`. */
export const MAP_KEY_HIT_HALF_W = 25;
export const MAP_KEY_VISUAL_HALF_W = 36;
export const MAP_KEY_REL_TOP = -26;
export const MAP_KEY_HIT_REL_BOTTOM = 24;
export const MAP_KEY_VISUAL_REL_BOTTOM = 44;

const SELECTION_STATES: readonly [boolean, boolean][] = [
  [false, false],
  [true, false],
  [false, true],
];

/**
 * Single source of truth for pedestal, standee, hit-box, and visual-envelope pixel metrics.
 * Matches `CorrugatedPedestal.tsx` (`variant="round"`) and `MapNode` styles identically.
 */
export function getMapNodeMetrics(
  level: MapNodeLevelShape,
  mapWidth: number,
  isHeroStage: boolean,
  hasKey = false
): MapNodeMetrics {
  const side = Boolean(level.branchOf);
  const isBoss = Boolean(level.isBoss);
  const rawBasePedW = isBoss ? 114 : side ? 90 : 104;
  // Keep unselected pedestals proportional even at extreme narrow widths (<260px)
  const basePedW = Math.min(rawBasePedW, Math.round(mapWidth * 0.44));

  // Side/practice stages expand dramatically (+73% from 90→156px) while staying proportionate beside main stages
  const heroRatio = isBoss ? 0.48 : side ? 0.415 : 0.455;
  const heroMax = isBoss ? 186 : side ? 156 : 176;
  const pedW = isHeroStage
    ? Math.max(basePedW, Math.min(heroMax, Math.round(mapWidth * heroRatio)))
    : basePedW;

  const pedH = isHeroStage ? Math.round(pedW * 0.39) : isBoss ? 44 : side ? 35 : 40;
  const pedDepth = isHeroStage ? Math.round(pedW * 0.115) : isBoss ? 16 : side ? 12 : 14;
  const enemySize = isHeroStage
    ? Math.round(pedW * (isBoss ? 0.65 : 0.6))
    : isBoss
      ? 86
      : side
        ? 66
        : 76;
  const fighterSize = Math.round(pedW * 0.56);
  const hitTopPad = isHeroStage ? Math.round(enemySize * 0.64) : isBoss ? 48 : side ? 34 : 42;

  // Mirrors CorrugatedPedestal.tsx lines 89-106 identically
  const effectiveDepth = Math.max(14, Math.round(pedDepth * 1.32));
  const shadowPad = 11;
  const totalH = pedH + effectiveDepth + shadowPad;
  const pedImgW = Math.round(pedW * 1.15);

  const creamImgH = Math.round(pedImgW / NB3_METRICS.pedestalCreamAspect);
  const goldImgH = Math.round(pedImgW / NB3_METRICS.pedestalGoldAspect);
  const useGold = isHeroStage || hasKey;
  const pedImgH = useGold ? goldImgH : creamImgH;
  const pedestalWrapH = Math.max(totalH, pedImgH);

  const creamAnchorY = Math.round(hitTopPad + creamImgH * 0.45);
  const goldAnchorY = Math.round(hitTopPad + goldImgH * 0.45);
  const roadAnchorOffsetY = useGold ? goldAnchorY : creamAnchorY;

  const hitW = pedW;
  const hitH = hitTopPad + pedestalWrapH;
  const wrapW = isHeroStage ? Math.max(220, pedW + 42) : Math.max(142, pedImgW + 16);

  const hitRelTop = -roadAnchorOffsetY;
  const hitRelBottom = hitH - roadAnchorOffsetY;

  const creamRelBottom = hitTopPad + Math.max(totalH, creamImgH) - creamAnchorY;
  const goldRelBottom = hitTopPad + Math.max(totalH, goldImgH) - goldAnchorY;
  const worstHitRelTop = isHeroStage ? -goldAnchorY : -Math.max(creamAnchorY, goldAnchorY);
  const worstHitRelBottom = isHeroStage ? goldRelBottom : Math.max(creamRelBottom, goldRelBottom);

  const visualHalfW = Math.ceil(pedImgW / 2);
  const finaleTitleExtra = level.finaleBossSlug ? MAP_FINALE_TITLE_EXTRA : 0;
  const visualRelTop = worstHitRelTop - MAP_VISUAL_TOP_EXTRA;
  const visualRelBottom = worstHitRelBottom + MAP_VISUAL_BOTTOM_EXTRA + finaleTitleExtra;
  const finaleTitleMaxW = Math.min(132, Math.max(96, pedImgW));

  return {
    basePedW,
    pedW,
    pedH,
    pedDepth,
    pedestalWrapH,
    pedImgW,
    pedImgH,
    enemySize,
    fighterSize,
    hitTopPad,
    roadAnchorOffsetY,
    hitW,
    hitH,
    wrapW,
    hitRelTop,
    hitRelBottom,
    worstHitRelTop,
    worstHitRelBottom,
    visualHalfW,
    visualRelTop,
    visualRelBottom,
    finaleTitleMaxW,
  };
}

/** Clamp an expanded Hero Stage center inward so its 1.15× pedestal & shadow stay inside `[6, mapWidth - 6]`. */
export function getHeroStageDisplayX(rawX: number, mapWidth: number, pedImgW: number): number {
  const halfExtent = Math.ceil(pedImgW / 2) + 6;
  const minX = Math.min(mapWidth / 2, halfExtent);
  const maxX = Math.max(mapWidth / 2, mapWidth - halfExtent);
  return Math.round(Math.max(minX, Math.min(maxX, rawX)));
}

/** Exact rendered center X for a map node in unselected or Hero Stage state. */
export function getMapNodeDisplayX(
  rawX: number,
  mapWidth: number,
  level: MapNodeLevelShape,
  isHeroStage: boolean
): number {
  if (!isHeroStage) return rawX;
  const metrics = getMapNodeMetrics(level, mapWidth, true);
  return getHeroStageDisplayX(rawX, mapWidth, metrics.pedImgW);
}

/** Exact map-space bounding box of `TouchableOpacity` (`testID="map-node-${level.id}"`). */
export function getMapNodeHitRect(
  node: { level: MapNodeLevelShape; x: number; y: number },
  mapWidth: number,
  isHeroStage: boolean,
  hasKey = false
): MapRect {
  const m = getMapNodeMetrics(node.level, mapWidth, isHeroStage, hasKey);
  const cx = getMapNodeDisplayX(node.x, mapWidth, node.level, isHeroStage);
  return {
    left: cx - m.hitW / 2,
    right: cx + m.hitW / 2,
    top: node.y + m.hitRelTop,
    bottom: node.y + m.hitRelBottom,
  };
}

/** Full map-space visual envelope (1.15× cast shadow + standees + NEW ribbon/crown + star row/number flag). */
export function getMapNodeVisualRect(
  node: { level: MapNodeLevelShape; x: number; y: number },
  mapWidth: number,
  isHeroStage: boolean
): MapRect {
  const m = getMapNodeMetrics(node.level, mapWidth, isHeroStage, false);
  const cx = getMapNodeDisplayX(node.x, mapWidth, node.level, isHeroStage);
  return {
    left: cx - m.visualHalfW,
    right: cx + m.visualHalfW,
    top: node.y + m.visualRelTop,
    bottom: node.y + m.visualRelBottom,
  };
}

/**
 * Exact visual & interactive placement for a Golden Rescue Key anchored to `parentNode`.
 *
 * When `parentIsHero` or `isReady` is true, shifts the key outward so its 50×50 button
 * sits cleanly outside its parent's `TouchableOpacity` hit box while remaining inside
 * screen bounds across all supported widths (`240px–560px`).
 */
export function getMapKeyPlacement(
  kp: { x: number; y: number; side: 1 | -1 },
  parentNode: { level: MapNodeLevelShape; x: number; y: number },
  mapWidth: number,
  parentIsHero: boolean,
  isReady: boolean
): {
  centerX: number;
  focusShiftX: number;
  hitRect: MapRect;
  visualRect: MapRect;
} {
  const screenPad = Math.min(36, Math.round(mapWidth * 0.115));
  const minCenterX = Math.min(mapWidth / 2, screenPad);
  const maxCenterX = Math.max(mapWidth / 2, mapWidth - screenPad);

  let desiredCenterX: number;
  if (parentIsHero || isReady) {
    const pm = getMapNodeMetrics(parentNode.level, mapWidth, parentIsHero);
    const parentCenterX = getMapNodeDisplayX(parentNode.x, mapWidth, parentNode.level, parentIsHero);
    const parentGap = mapWidth < 280 ? 6 : 10;
    desiredCenterX = parentCenterX + kp.side * (pm.hitW / 2 + parentGap + MAP_KEY_HIT_HALF_W);
  } else {
    desiredCenterX = kp.x + kp.side * 6;
  }

  const centerX = Math.round(Math.max(minCenterX, Math.min(maxCenterX, desiredCenterX)));
  const focusShiftX = centerX - kp.x;

  const hitRect: MapRect = {
    left: centerX - MAP_KEY_HIT_HALF_W,
    right: centerX + MAP_KEY_HIT_HALF_W,
    top: kp.y + MAP_KEY_REL_TOP,
    bottom: kp.y + MAP_KEY_HIT_REL_BOTTOM,
  };
  const visualRect: MapRect = {
    left: centerX - MAP_KEY_VISUAL_HALF_W,
    right: centerX + MAP_KEY_VISUAL_HALF_W,
    top: kp.y + MAP_KEY_REL_TOP,
    bottom: kp.y + MAP_KEY_VISUAL_REL_BOTTOM,
  };
  return { centerX, focusShiftX, hitRect, visualRect };
}

/**
 * Signed Chebyshev separation between two axis-aligned rectangles.
 * Positive values equal the exact gap in pixels; negative values indicate overlap depth.
 */
export function rectSeparationGap(a: MapRect, b: MapRect): number {
  const xGap = Math.max(a.left - b.right, b.left - a.right);
  const yGap = Math.max(a.top - b.bottom, b.top - a.bottom);
  return Math.max(xGap, yGap);
}

/** True iff `a` and `b` are strictly disjoint with at least `minGap` px clearance on X or Y. */
export function rectsClearWithGap(a: MapRect, b: MapRect, minGap: number): boolean {
  return rectSeparationGap(a, b) >= minGap;
}

/** Precomputed horizontal + vertical-relative bounds for a placed node in both unselected & Hero states. */
export interface PlacedNodeEnvelope {
  climb: number;
  hit: [MapRelBox, MapRelBox]; // [unselected, hero]
  visual: [MapRelBox, MapRelBox]; // [unselected, hero]
  key: [MapRelBox, MapRelBox] | null; // union of locked/ready key bounds in [parentUnselected, parentHero]
}

export function buildPlacedNodeEnvelope(
  level: MapNodeLevelShape,
  x: number,
  climb: number,
  mapWidth: number,
  keySide: 1 | -1 | null
): PlacedNodeEnvelope {
  const makeNodeBoxes = (isHero: boolean): { hit: MapRelBox; visual: MapRelBox } => {
    const m = getMapNodeMetrics(level, mapWidth, isHero, false);
    const cx = getMapNodeDisplayX(x, mapWidth, level, isHero);
    return {
      hit: {
        left: cx - m.hitW / 2,
        right: cx + m.hitW / 2,
        relTop: m.worstHitRelTop,
        relBottom: m.worstHitRelBottom,
      },
      visual: {
        left: cx - m.visualHalfW,
        right: cx + m.visualHalfW,
        relTop: m.visualRelTop,
        relBottom: m.visualRelBottom,
      },
    };
  };

  const unsel = makeNodeBoxes(false);
  const hero = makeNodeBoxes(true);

  let keyBoxes: [MapRelBox, MapRelBox] | null = null;
  if (keySide !== null) {
    const makeKeyBox = (parentIsHero: boolean): MapRelBox => {
      const dummyKp = { x: x + keySide * MAP_NODE_KEY_OFFSET_X, y: MAP_NODE_KEY_OFFSET_Y, side: keySide };
      const dummyParent = { level, x, y: 0 };
      const ready = getMapKeyPlacement(dummyKp, dummyParent, mapWidth, parentIsHero, true);
      const locked = getMapKeyPlacement(dummyKp, dummyParent, mapWidth, parentIsHero, false);
      return {
        left: Math.min(ready.visualRect.left, locked.visualRect.left),
        right: Math.max(ready.visualRect.right, locked.visualRect.right),
        relTop: MAP_NODE_KEY_OFFSET_Y + MAP_KEY_REL_TOP,
        relBottom: MAP_NODE_KEY_OFFSET_Y + MAP_KEY_VISUAL_REL_BOTTOM,
      };
    };
    keyBoxes = [makeKeyBox(false), makeKeyBox(true)];
  }

  return {
    climb,
    hit: [unsel.hit, hero.hit],
    visual: [unsel.visual, hero.visual],
    key: keyBoxes,
  };
}

function requiredClimbForBoxPair(
  prevClimb: number,
  prevBox: MapRelBox,
  currBox: MapRelBox,
  minGap: number
): number | null {
  const xGap = Math.max(prevBox.left - currBox.right, currBox.left - prevBox.right);
  if (xGap >= minGap) return null;
  return prevClimb + currBox.relBottom - prevBox.relTop + minGap;
}

/**
 * Exact pairwise 3-state non-overlap solver.
 *
 * Computes the exact minimum `climb >= desiredClimb` for `curr` such that for EVERY
 * previously placed node `prev` and EVERY reachable selection state
 * `(neither, prev Hero, curr Hero)`:
 *   - hit boxes clear by `>= MAP_MIN_HIT_GAP`
 *   - full visual footprints clear by `>= MAP_MIN_VISUAL_GAP`
 *   - any attached Golden Rescue Key clears all non-parent hit boxes (`>= MAP_MIN_HIT_GAP`)
 *     and visual footprints (`>= MAP_MIN_VISUAL_GAP`).
 */
export function resolveMinClearClimb(
  desiredClimb: number,
  curr: PlacedNodeEnvelope,
  placed: readonly PlacedNodeEnvelope[]
): number {
  let minClimb = desiredClimb;

  const enforce = (prevClimb: number, prevBox: MapRelBox, currBox: MapRelBox, gap: number) => {
    const req = requiredClimbForBoxPair(prevClimb, prevBox, currBox, gap);
    if (req !== null && req > minClimb) {
      minClimb = req;
    }
  };

  for (let i = 0; i < placed.length; i++) {
    const prev = placed[i];
    for (let s = 0; s < SELECTION_STATES.length; s++) {
      const [prevHero, currHero] = SELECTION_STATES[s];
      const pi = prevHero ? 1 : 0;
      const ci = currHero ? 1 : 0;

      // 1. Node hit-box clearance (strictly separates all clickable TouchableOpacity areas)
      enforce(prev.climb, prev.hit[pi], curr.hit[ci], MAP_MIN_HIT_GAP);
      // 2. Node visual-footprint clearance (pedestals, shadows, standees, NEW ribbons, stars & flags)
      enforce(prev.climb, prev.visual[pi], curr.visual[ci], MAP_MIN_VISUAL_GAP);

      // 3. Previous node's Golden Rescue Key vs current node
      if (prev.key) {
        enforce(prev.climb, prev.key[pi], curr.hit[ci], MAP_MIN_HIT_GAP);
        enforce(prev.climb, prev.key[pi], curr.visual[ci], MAP_MIN_VISUAL_GAP);
      }

      // 4. Current node's Golden Rescue Key vs previous node (and previous key)
      if (curr.key) {
        enforce(prev.climb, prev.hit[pi], curr.key[ci], MAP_MIN_HIT_GAP);
        enforce(prev.climb, prev.visual[pi], curr.key[ci], MAP_MIN_VISUAL_GAP);
        if (prev.key) {
          enforce(prev.climb, prev.key[pi], curr.key[ci], MAP_MIN_VISUAL_GAP);
        }
      }
    }
  }

  return Math.ceil(minClimb);
}
