/**
 * Single-source-of-truth Adventure Map geometry & mathematical non-overlap solver.
 */
import { NB3_METRICS } from '@/components/papercraft';
import type { LevelDef } from '../types';

export interface MapRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface MapRelBox {
  left: number;
  right: number;
  relTop: number;
  relBottom: number;
}

export interface MapNodeMetrics {
  basePedW: number;
  pedW: number;
  pedH: number;
  pedDepth: number;
  pedestalWrapH: number;
  pedImgW: number;
  pedImgH: number;
  enemySize: number;
  fighterSize: number;
  hitTopPad: number;
  roadAnchorOffsetY: number;
  hitW: number;
  hitH: number;
  wrapW: number;
  hitRelTop: number;
  hitRelBottom: number;
  worstHitRelTop: number;
  worstHitRelBottom: number;
  visualHalfW: number;
  visualRelTop: number;
  visualRelBottom: number;
  finaleTitleMaxW: number;
}

export type MapNodeLevelShape = Pick<LevelDef, 'isBoss' | 'branchOf' | 'forkOf' | 'finaleBossSlug' | 'rules'>;

export const MAP_ROW_SPACING = 180;
export const MAP_BRANCH_FIRST_DY = 152;
export const MAP_BRANCH_STEP_DY = 166;
export const MAP_BRANCH_AFTER_DY = 156;
export const MAP_BANNER_HEIGHT = 148;
export const MAP_BIOME_TOP_CLEARANCE = 148;
export const MAP_TRANSIT_BELOW_CLEARANCE = 224;
export const MAP_TRANSIT_TO_BANNER_SEAM = 68;
export const MAP_TRANSIT_WIDTH = 132;
export const MAP_TRANSIT_HEIGHT = 114;
export const MAP_BOTTOM_PAD = 188;
export const MAP_PEAK_PAD = 310;

export const MAP_NODE_KEY_OFFSET_X = 47;
export const MAP_NODE_KEY_OFFSET_Y = -4;

export const MAP_MIN_HIT_GAP = 16;
export const MAP_MIN_VISUAL_GAP = 8;

export const MAP_VISUAL_TOP_EXTRA = 14;
export const MAP_VISUAL_BOTTOM_EXTRA = 24;
export const MAP_FINALE_TITLE_EXTRA = 36;

export const MAP_KEY_HIT_HALF_W = 25;
export const MAP_KEY_VISUAL_HALF_W = 36;
export const MAP_KEY_REL_TOP = -26;
export const MAP_KEY_HIT_REL_BOTTOM = 24;
export const MAP_KEY_VISUAL_REL_BOTTOM = 44;

const SELECTION_STATES: readonly [boolean, boolean][] = [[false, false], [true, false], [false, true]];

export function getMapNodeMetrics(level: MapNodeLevelShape, mapWidth: number, isHeroStage: boolean, hasKey = false): MapNodeMetrics {
  const side = Boolean(level.branchOf);
  const isBoss = Boolean(level.isBoss);
  const basePedW = Math.min(isBoss ? 114 : side ? 90 : 104, Math.round(mapWidth * 0.44));
  const pedW = isHeroStage
    ? Math.max(basePedW, Math.min(isBoss ? 186 : side ? 156 : 176, Math.round(mapWidth * (isBoss ? 0.48 : side ? 0.415 : 0.455))))
    : basePedW;

  const pedH = isHeroStage ? Math.round(pedW * 0.39) : isBoss ? 44 : side ? 35 : 40;
  const pedDepth = isHeroStage ? Math.round(pedW * 0.115) : isBoss ? 16 : side ? 12 : 14;
  const enemySize = isHeroStage ? Math.round(pedW * (isBoss ? 0.65 : 0.6)) : isBoss ? 86 : side ? 66 : 76;
  const fighterSize = Math.round(pedW * 0.56);
  const hitTopPad = isHeroStage ? Math.round(enemySize * 0.64) : isBoss ? 48 : side ? 34 : 42;

  const totalH = pedH + Math.max(14, Math.round(pedDepth * 1.32)) + 11;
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
  const visualRelTop = worstHitRelTop - MAP_VISUAL_TOP_EXTRA;
  const visualRelBottom = worstHitRelBottom + MAP_VISUAL_BOTTOM_EXTRA + (level.finaleBossSlug ? MAP_FINALE_TITLE_EXTRA : 0);
  const finaleTitleMaxW = Math.min(132, Math.max(96, pedImgW));

  return {
    basePedW, pedW, pedH, pedDepth, pedestalWrapH, pedImgW, pedImgH, enemySize, fighterSize,
    hitTopPad, roadAnchorOffsetY, hitW, hitH, wrapW, hitRelTop, hitRelBottom,
    worstHitRelTop, worstHitRelBottom, visualHalfW, visualRelTop, visualRelBottom, finaleTitleMaxW,
  };
}

export function getHeroStageDisplayX(rawX: number, mapWidth: number, pedImgW: number): number {
  const half = Math.ceil(pedImgW / 2) + 6;
  return Math.round(Math.max(Math.min(mapWidth / 2, half), Math.min(Math.max(mapWidth / 2, mapWidth - half), rawX)));
}

export function getMapNodeDisplayX(rawX: number, mapWidth: number, level: MapNodeLevelShape, isHeroStage: boolean): number {
  return isHeroStage ? getHeroStageDisplayX(rawX, mapWidth, getMapNodeMetrics(level, mapWidth, true).pedImgW) : rawX;
}

export function getMapNodeHitRect(node: { level: MapNodeLevelShape; x: number; y: number }, mapWidth: number, isHeroStage: boolean, hasKey = false): MapRect {
  const m = getMapNodeMetrics(node.level, mapWidth, isHeroStage, hasKey);
  const cx = getMapNodeDisplayX(node.x, mapWidth, node.level, isHeroStage);
  return { left: cx - m.hitW / 2, right: cx + m.hitW / 2, top: node.y + m.hitRelTop, bottom: node.y + m.hitRelBottom };
}

export function getMapNodeVisualRect(node: { level: MapNodeLevelShape; x: number; y: number }, mapWidth: number, isHeroStage: boolean): MapRect {
  const m = getMapNodeMetrics(node.level, mapWidth, isHeroStage, false);
  const cx = getMapNodeDisplayX(node.x, mapWidth, node.level, isHeroStage);
  return { left: cx - m.visualHalfW, right: cx + m.visualHalfW, top: node.y + m.visualRelTop, bottom: node.y + m.visualRelBottom };
}

export function getMapKeyPlacement(
  kp: { x: number; y: number; side: 1 | -1 },
  parentNode: { level: MapNodeLevelShape; x: number; y: number },
  mapWidth: number,
  parentIsHero: boolean,
  isReady: boolean
): { centerX: number; focusShiftX: number; hitRect: MapRect; visualRect: MapRect } {
  const screenPad = Math.min(36, Math.round(mapWidth * 0.115));
  const desired = parentIsHero || isReady
    ? getMapNodeDisplayX(parentNode.x, mapWidth, parentNode.level, parentIsHero) +
      kp.side * (getMapNodeMetrics(parentNode.level, mapWidth, parentIsHero).hitW / 2 + (mapWidth < 280 ? 6 : 10) + MAP_KEY_HIT_HALF_W)
    : kp.x + kp.side * 6;

  const centerX = Math.round(Math.max(Math.min(mapWidth / 2, screenPad), Math.min(Math.max(mapWidth / 2, mapWidth - screenPad), desired)));
  return {
    centerX,
    focusShiftX: centerX - kp.x,
    hitRect: { left: centerX - MAP_KEY_HIT_HALF_W, right: centerX + MAP_KEY_HIT_HALF_W, top: kp.y + MAP_KEY_REL_TOP, bottom: kp.y + MAP_KEY_HIT_REL_BOTTOM },
    visualRect: { left: centerX - MAP_KEY_VISUAL_HALF_W, right: centerX + MAP_KEY_VISUAL_HALF_W, top: kp.y + MAP_KEY_REL_TOP, bottom: kp.y + MAP_KEY_VISUAL_REL_BOTTOM },
  };
}

export const rectSeparationGap = (a: MapRect, b: MapRect): number =>
  Math.max(Math.max(a.left - b.right, b.left - a.right), Math.max(a.top - b.bottom, b.top - a.bottom));

export const rectsClearWithGap = (a: MapRect, b: MapRect, minGap: number): boolean =>
  rectSeparationGap(a, b) >= minGap;

export interface PlacedNodeEnvelope {
  climb: number;
  hit: [MapRelBox, MapRelBox];
  visual: [MapRelBox, MapRelBox];
  key: [MapRelBox, MapRelBox] | null;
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
      hit: { left: cx - m.hitW / 2, right: cx + m.hitW / 2, relTop: m.worstHitRelTop, relBottom: m.worstHitRelBottom },
      visual: { left: cx - m.visualHalfW, right: cx + m.visualHalfW, relTop: m.visualRelTop, relBottom: m.visualRelBottom },
    };
  };
  const unsel = makeNodeBoxes(false);
  const hero = makeNodeBoxes(true);
  const makeKeyBox = (parentIsHero: boolean): MapRelBox => {
    const kp = { x: x + keySide! * MAP_NODE_KEY_OFFSET_X, y: MAP_NODE_KEY_OFFSET_Y, side: keySide! };
    const parent = { level, x, y: 0 };
    const ready = getMapKeyPlacement(kp, parent, mapWidth, parentIsHero, true);
    const locked = getMapKeyPlacement(kp, parent, mapWidth, parentIsHero, false);
    return {
      left: Math.min(ready.visualRect.left, locked.visualRect.left),
      right: Math.max(ready.visualRect.right, locked.visualRect.right),
      relTop: MAP_NODE_KEY_OFFSET_Y + MAP_KEY_REL_TOP,
      relBottom: MAP_NODE_KEY_OFFSET_Y + MAP_KEY_VISUAL_REL_BOTTOM,
    };
  };

  return {
    climb,
    hit: [unsel.hit, hero.hit],
    visual: [unsel.visual, hero.visual],
    key: keySide !== null ? [makeKeyBox(false), makeKeyBox(true)] : null,
  };
}

export function resolveMinClearClimb(desiredClimb: number, curr: PlacedNodeEnvelope, placed: readonly PlacedNodeEnvelope[]): number {
  let minClimb = desiredClimb;
  const enforce = (prevClimb: number, prevBox: MapRelBox, currBox: MapRelBox, gap: number) => {
    if (Math.max(prevBox.left - currBox.right, currBox.left - prevBox.right) >= gap) return;
    const req = prevClimb + currBox.relBottom - prevBox.relTop + gap;
    if (req > minClimb) minClimb = req;
  };

  for (const prev of placed) {
    for (const [prevHero, currHero] of SELECTION_STATES) {
      const pi = prevHero ? 1 : 0;
      const ci = currHero ? 1 : 0;
      enforce(prev.climb, prev.hit[pi], curr.hit[ci], MAP_MIN_HIT_GAP);
      enforce(prev.climb, prev.visual[pi], curr.visual[ci], MAP_MIN_VISUAL_GAP);
      if (prev.key) {
        enforce(prev.climb, prev.key[pi], curr.hit[ci], MAP_MIN_HIT_GAP);
        enforce(prev.climb, prev.key[pi], curr.visual[ci], MAP_MIN_VISUAL_GAP);
      }
      if (curr.key) {
        enforce(prev.climb, prev.hit[pi], curr.key[ci], MAP_MIN_HIT_GAP);
        enforce(prev.climb, prev.visual[pi], curr.key[ci], MAP_MIN_VISUAL_GAP);
        if (prev.key) enforce(prev.climb, prev.key[pi], curr.key[ci], MAP_MIN_VISUAL_GAP);
      }
    }
  }
  return Math.ceil(minClimb);
}
