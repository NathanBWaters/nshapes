import React, { memo, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop, Svg } from 'react-native-svg';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import type { BiomeId } from '@/adventure/types';
import { DIE_CUT_CARDSTOCK, STORYBOOK_INK, gradeCosmeticColorsForBiome, lerpHexColor } from '@/theme/storybookArtTokens';
import { BLINK, EASE, IDLE_LOOP, seedFromKey } from '@/utils/motion';
import { buildBoilRibbonPair } from './ink';
import { ALL_RIG_BONES, MOCHI_INK, evaluateEmoteEasing } from './mannequin';
import { VFX_CODE } from './RigVfxLayer';
import type { CharacterPalette, CosmeticColorSet, CosmeticItemDef, EmoteDef, EmoteEasingName, PawGestureId, RigBoneName, RigCharacterId, RigFillRef, RigPartContent, RigPartRenderContext, RigRadialGradient, RigShapeSpec, RigToneGradient, SkeletalRigRendererProps } from './types';

/* -------------------------------------------------------------------------- */
/* Declarative SVG Shape Renderer & Memoized Tapered Storybook Ink Ribbons    */
/* -------------------------------------------------------------------------- */

interface CollectedLinearGradient { id: string; spec: RigToneGradient; }
interface CollectedRadialGradient { id: string; spec: RigRadialGradient; }
type RigLayerRenderMode = 'all' | 'ink' | 'paperRim' | 'fill' | 'bodyFill' | 'frontFill' | 'backFill' | 'strokeOnly';

const MATTE_DRYBRUSH_RIM = '#F9F2E2';
const DEFAULT_PAPER_RIM_WIDTH = 2.1;
const BOIL_PAIR_CACHE = new Map<string, readonly [string, string] | null>();

function hashPathSeed(d: string, salt: number): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < d.length; i++) {
    h ^= d.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 999983) + 1;
}

function getCachedBoilRibbonPair(
  d: string,
  baseWidth: number,
  seed: number,
  wobble: number
): readonly [string, string] | null {
  const wKey = Math.round(baseWidth * 50);
  const wbKey = Math.round(wobble * 100);
  const key = `${wKey}|${wbKey}|${seed}|${d}`;
  const hit = BOIL_PAIR_CACHE.get(key);
  if (hit !== undefined) return hit;
  const pair = buildBoilRibbonPair(d, {
    baseWidth,
    sunlitMinFactor: 0.66,
    shadowMaxFactor: 1.18,
    wobble,
    seed,
    samplesPerSeg: 8,
  });
  if (BOIL_PAIR_CACHE.size < 2048) BOIL_PAIR_CACHE.set(key, pair);
  return pair;
}

function isOuterInkColor(ref: RigFillRef | undefined, palette: CharacterPalette): boolean {
  if (!ref || ref === 'none' || ref === 'transparent') return false;
  return ref === 'stroke' || ref === palette.stroke || ref === STORYBOOK_INK || ref === MOCHI_INK;
}

interface ShapeRenderOpts {
  softInk?: boolean;
  renderMode: RigLayerRenderMode;
  inkExpandWidth: number;
  inkScale: number;
  taperedInk: boolean;
  boilVariant: 0 | 1;
  rimColor: string;
  rimExpand: number;
  boilSeedSalt: number;
}

function collectCustomGradients(
  shapes: readonly RigShapeSpec[],
  prefix: string,
  linears: CollectedLinearGradient[],
  radials: CollectedRadialGradient[],
  map: Map<RigShapeSpec, string>
): void {
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.kind === 'group') {
      collectCustomGradients(s.children, prefix, linears, radials, map);
      continue;
    }
    if (s.kind === 'rim') continue;
    if (s.radialGradient) {
      const id = `${prefix}-rg${radials.length}`;
      radials.push({ id, spec: s.radialGradient });
      map.set(s, id);
    } else if (s.gradient) {
      const id = `${prefix}-lg${linears.length}`;
      linears.push({ id, spec: s.gradient });
      map.set(s, id);
    }
  }
}

function resolveFill(
  ref: RigFillRef | undefined,
  gradientId: string | undefined,
  hasGradient: boolean,
  palette: CharacterPalette,
  primaryGradId: string,
  secondaryGradId: string,
  silhouette: boolean
): string {
  if (silhouette) {
    return hasGradient || (ref && ref !== 'none' && ref !== 'transparent') ? SILHOUETTE_INK : 'none';
  }
  if (gradientId) return `url(#${gradientId})`;
  if (!ref || ref === 'none') return 'none';
  if (ref === 'primary') return `url(#${primaryGradId})`;
  if (ref === 'secondary') return `url(#${secondaryGradId})`;
  if (ref === 'accent') return palette.accent;
  if (ref === 'marking') return palette.marking;
  if (ref === 'cheek') return palette.cheek;
  if (ref === 'stroke') return palette.stroke || MOCHI_INK;
  return ref;
}

function resolveStroke(ref: RigFillRef | undefined, palette: CharacterPalette, silhouette: boolean): string {
  if (!ref || ref === 'none' || ref === 'transparent') return 'none';
  if (silhouette) return SILHOUETTE_INK;
  if (ref === 'stroke') return palette.stroke || MOCHI_INK;
  if (ref === 'primary') return palette.base;
  if (ref === 'secondary') return palette.secondary;
  if (ref === 'accent') return palette.accent;
  if (ref === 'marking') return palette.marking;
  if (ref === 'cheek') return palette.cheek;
  return ref;
}

function buildStarPoints(cx: number, cy: number, outer: number, inner: number, tips = 5): string {
  const pts: string[] = [];
  for (let i = 0; i < tips * 2; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / tips;
    const dist = i % 2 === 0 ? outer : inner;
    pts.push(`${(cx + Math.cos(angle) * dist).toFixed(2)},${(cy + Math.sin(angle) * dist).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** Clothes on a painted hero are inked as finely as the hero is. A wide line that backs a coloured one keeps its overhang. */
function softInkWidth(s: RigShapeSpec, width: number, ink: boolean): number {
  if (!ink) return width > 2 ? width : Math.max(0.5, width * 0.8);
  if (width > 3) return width - 1.5;
  return Math.max(0.55, Math.min(1.1, width * 0.5));
}

function renderShapeList(
  shapes: readonly RigShapeSpec[],
  palette: CharacterPalette,
  primaryGradId: string,
  secondaryGradId: string,
  customGrads: Map<RigShapeSpec, string>,
  silhouette: boolean,
  keyPrefix: string,
  opts: ShapeRenderOpts
): React.ReactNode {
  const { renderMode, inkExpandWidth, inkScale, taperedInk, boilVariant, rimColor, rimExpand, boilSeedSalt } = opts;
  const isMaskPass = silhouette || renderMode === 'ink' || renderMode === 'paperRim';
  const fineStrokeScale = inkScale < 1 ? 0.85 + ((inkScale - 0.78) / 0.22) * 0.15 : 1;

  return shapes.map((s, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (s.kind === 'rim') {
      if (isMaskPass || renderMode === 'strokeOnly' || renderMode === 'frontFill' || renderMode === 'backFill') {
        return null;
      }
      return (
        <Path
          key={key}
          d={s.d}
          stroke={MATTE_DRYBRUSH_RIM}
          strokeWidth={Math.min(1.5, (s.strokeWidth ?? 1.8) * 0.78)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity={Math.min(0.28, (s.opacity ?? 0.62) * 0.30)}
        />
      );
    }
    if (s.skipInSilhouette && isMaskPass) return null;
    if (isMaskPass && typeof s.opacity === 'number' && s.opacity < 0.45) return null;

    if (s.kind === 'group') {
      return (
        <G key={key} transform={s.transform} opacity={isMaskPass ? 1 : s.opacity}>
          {renderShapeList(s.children, palette, primaryGradId, secondaryGradId, customGrads, silhouette, key, opts)}
        </G>
      );
    }

    if ((renderMode === 'ink' || renderMode === 'paperRim') && (s.fill === 'stroke' || s.fill === 'none' || s.kind === 'line' || s.skipInSilhouette)) {
      return null;
    }
    const isStrokeRibbon = s.fill === 'stroke' || s.kind === 'line';
    const isDecorativeStroke = s.fill === 'none' || s.kind === 'line';
    const hasOutlineStroke = !isStrokeRibbon && Boolean(s.stroke && s.stroke !== 'none' && (s.strokeWidth ?? 0) > 0);
    if (renderMode === 'strokeOnly' && !isStrokeRibbon && !hasOutlineStroke) return null;
    if ((renderMode === 'fill' || renderMode === 'bodyFill') && s.fill === 'stroke') return null;
    if (renderMode === 'bodyFill' && (s.frontOnly || s.backOnly)) return null;
    if (renderMode === 'frontFill' && !s.frontOnly) return null;
    if (renderMode === 'backFill' && !s.backOnly) return null;

    const gradId = customGrads.get(s);
    const hasGradient = Boolean(gradId || s.gradient || s.radialGradient);
    const inkColor = silhouette ? SILHOUETTE_INK : (palette.stroke || STORYBOOK_INK);

    // Pass-0 Global Die-Cut Cardstock / Kraft Edge Silhouette
    if (renderMode === 'paperRim') {
      const baseExpand = Math.max(s.strokeWidth ?? 0, inkExpandWidth);
      const rimSw = baseExpand + rimExpand * 2;
      switch (s.kind) {
        case 'path':
          return <Path key={key} d={s.d} fill={rimColor} stroke={rimColor} strokeWidth={rimSw} strokeLinecap="round" strokeLinejoin="round" transform={s.transform} />;
        case 'circle':
          return <Circle key={key} cx={s.cx} cy={s.cy} r={s.r} fill={rimColor} stroke={rimColor} strokeWidth={rimSw} transform={s.transform} />;
        case 'ellipse':
          return <Ellipse key={key} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} fill={rimColor} stroke={rimColor} strokeWidth={rimSw} transform={s.transform} />;
        case 'rect':
          return <Rect key={key} x={s.x} y={s.y} width={s.width} height={s.height} rx={s.rx} ry={s.ry} fill={rimColor} stroke={rimColor} strokeWidth={rimSw} strokeLinejoin="round" transform={s.transform} />;
        case 'polygon':
          return <Polygon key={key} points={s.points} fill={rimColor} stroke={rimColor} strokeWidth={rimSw} strokeLinejoin="round" transform={s.transform} />;
        case 'star':
          return <Polygon key={key} points={buildStarPoints(s.cx, s.cy, s.outer, s.inner, s.tips ?? 5)} fill={rimColor} stroke={rimColor} strokeWidth={rimSw} strokeLinejoin="round" transform={s.transform} />;
        case 'sparkle':
          return <Path key={key} d={`M ${s.cx} ${s.cy - s.r} Q ${s.cx} ${s.cy} ${s.cx + s.r} ${s.cy} Q ${s.cx} ${s.cy} ${s.cx} ${s.cy + s.r} Q ${s.cx} ${s.cy} ${s.cx - s.r} ${s.cy} Q ${s.cx} ${s.cy} ${s.cx} ${s.cy - s.r} Z`} fill={rimColor} stroke={rimColor} strokeWidth={rimSw} strokeLinejoin="round" transform={s.transform} />;
        default:
          return null;
      }
    }

    // Pass-1 Under-Ink Tapered Calligraphic Boil Ribbon (torso & legs)
    if (renderMode === 'ink' && !silhouette && taperedInk && s.kind === 'path') {
      const ribbonW = inkExpandWidth * 1.22;
      const pair = getCachedBoilRibbonPair(s.d, ribbonW, hashPathSeed(s.d, boilSeedSalt + idx * 17), 0.24 * inkScale);
      if (pair !== null) {
        return (
          <G key={key} transform={s.transform}>
            <Path d={s.d} fill={inkColor} stroke="none" />
            <Path d={pair[boilVariant]} fill={inkColor} stroke="none" fillRule="evenodd" />
          </G>
        );
      }
    }

    const outerInk = !silhouette && !s.skipInSilhouette && isOuterInkColor(s.stroke, palette) && (s.strokeWidth ?? 0) >= 1.65;
    const rawSw = s.strokeWidth;
    const calibratedSw =
      rawSw === undefined
        ? undefined
        : opts.softInk
          ? softInkWidth(s, rawSw, isOuterInkColor(s.stroke, palette))
          : outerInk
            ? (rawSw > 1.9 ? 1.82 + (rawSw - 1.9) * 0.2 : rawSw * 0.92) * inkScale
            : rawSw * fineStrokeScale;

    // Tapered Calligraphic Boil Ribbon for over-fill contours (headk, ears, hat)
    if (
      !silhouette &&
      taperedInk &&
      s.kind === 'path' &&
      outerInk &&
      (renderMode === 'strokeOnly' || renderMode === 'all')
    ) {
      const ribbonW = calibratedSw ?? 2.0 * inkScale;
      const pair = getCachedBoilRibbonPair(s.d, ribbonW, hashPathSeed(s.d, boilSeedSalt + idx * 17), 0.22 * inkScale);
      if (pair !== null) {
        const ribbonColor = resolveStroke(s.stroke, palette, false);
        if (renderMode === 'strokeOnly' || isDecorativeStroke) {
          return (
            <Path
              key={key}
              d={pair[boilVariant]}
              fill={ribbonColor}
              stroke="none"
              fillRule="evenodd"
              opacity={s.opacity}
              transform={s.transform}
            />
          );
        }
        const shapeFill = resolveFill(s.fill, gradId, hasGradient, palette, primaryGradId, secondaryGradId, false);
        const poolBody = s.fill === 'primary' || s.fill === 'secondary';
        const poolColor = s.fill === 'secondary' ? palette.secondaryShadow : palette.shadow;
        return (
          <G key={key} transform={s.transform} opacity={s.opacity}>
            <Path
              d={s.d}
              fill={shapeFill}
              stroke={poolBody ? poolColor : 'none'}
              strokeWidth={poolBody ? 1.85 * Math.max(0.82, inkScale) : 0}
              strokeOpacity={poolBody ? 0.26 : undefined}
              strokeLinejoin="round"
            />
            <Path d={pair[boilVariant]} fill={ribbonColor} stroke="none" fillRule="evenodd" />
          </G>
        );
      }
    }

    const fill =
      renderMode === 'ink'
        ? inkColor
        : renderMode === 'strokeOnly' && !isStrokeRibbon
          ? 'none'
          : resolveFill(s.fill, gradId, hasGradient, palette, primaryGradId, secondaryGradId, silhouette);
    const isPass2Fill = renderMode === 'fill' || renderMode === 'bodyFill' || renderMode === 'frontFill' || renderMode === 'backFill';
    // Zero-<ClipPath> watercolor pigment-edge pooling on primary/secondary body fills (strictly !silhouette)
    const shouldPigmentPool =
      !silhouette &&
      (renderMode === 'fill' || renderMode === 'bodyFill') &&
      !isDecorativeStroke &&
      !s.skipInSilhouette &&
      (s.fill === 'primary' || s.fill === 'secondary');
    const stroke =
      renderMode === 'ink'
        ? inkColor
        : shouldPigmentPool
          ? (s.fill === 'secondary' ? palette.secondaryShadow : palette.shadow)
          : isPass2Fill && !isDecorativeStroke
            ? 'none'
            : resolveStroke(s.stroke, palette, silhouette);
    const sw =
      renderMode === 'ink'
        ? Math.max(calibratedSw ?? 0, inkExpandWidth)
        : shouldPigmentPool
          ? 1.85 * Math.max(0.82, inkScale)
          : isPass2Fill && !isDecorativeStroke
            ? 0
            : calibratedSw;
    const strokeOpacity = shouldPigmentPool ? 0.26 : undefined;
    const opacity = silhouette || renderMode === 'ink' ? 1 : s.opacity;

    switch (s.kind) {
      case 'path':
        return <Path key={key} d={s.d} fill={fill} stroke={stroke} strokeWidth={sw} strokeOpacity={strokeOpacity} strokeLinecap={s.lineCap ?? 'round'} strokeLinejoin={s.lineJoin ?? 'round'} strokeDasharray={s.dashArray} opacity={opacity} transform={s.transform} />;
      case 'circle':
        return <Circle key={key} cx={s.cx} cy={s.cy} r={s.r} fill={fill} stroke={stroke} strokeWidth={sw} strokeOpacity={strokeOpacity} strokeDasharray={s.dashArray} opacity={opacity} transform={s.transform} />;
      case 'ellipse':
        return <Ellipse key={key} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} fill={fill} stroke={stroke} strokeWidth={sw} strokeOpacity={strokeOpacity} strokeDasharray={s.dashArray} opacity={opacity} transform={s.transform} />;
      case 'rect':
        return <Rect key={key} x={s.x} y={s.y} width={s.width} height={s.height} rx={s.rx} ry={s.ry} fill={fill} stroke={stroke} strokeWidth={sw} strokeOpacity={strokeOpacity} opacity={opacity} transform={s.transform} />;
      case 'polygon':
        return <Polygon key={key} points={s.points} fill={fill} stroke={stroke} strokeWidth={sw} strokeOpacity={strokeOpacity} strokeLinejoin={s.lineJoin ?? 'round'} opacity={opacity} transform={s.transform} />;
      case 'line':
        return <Line key={key} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={stroke} strokeWidth={calibratedSw} strokeLinecap={s.lineCap ?? 'round'} strokeDasharray={s.dashArray} opacity={opacity} transform={s.transform} />;
      case 'star':
        return <Polygon key={key} points={buildStarPoints(s.cx, s.cy, s.outer, s.inner, s.tips ?? 5)} fill={fill} stroke={stroke} strokeWidth={sw ?? 1.6 * fineStrokeScale} strokeOpacity={strokeOpacity} strokeLinejoin="round" opacity={opacity} transform={s.transform} />;
      case 'sparkle':
        return <Path key={key} d={`M ${s.cx} ${s.cy - s.r} Q ${s.cx} ${s.cy} ${s.cx + s.r} ${s.cy} Q ${s.cx} ${s.cy} ${s.cx} ${s.cy + s.r} Q ${s.cx} ${s.cy} ${s.cx - s.r} ${s.cy} Q ${s.cx} ${s.cy} ${s.cx} ${s.cy - s.r} Z`} fill={fill} stroke={stroke} strokeWidth={sw ?? 1.4 * fineStrokeScale} strokeOpacity={strokeOpacity} strokeLinejoin="round" opacity={opacity} transform={s.transform} />;
    }
  });
}

function resolvePartContent(
  content: RigPartContent | undefined,
  ctx: RigPartRenderContext
): { shapes: readonly RigShapeSpec[]; customNode: React.ReactNode | null } {
  if (!content) return { shapes: [], customNode: null };
  if (typeof content === 'function') {
    const result = content(ctx);
    return Array.isArray(result)
      ? { shapes: result as readonly RigShapeSpec[], customNode: null }
      : { shapes: [], customNode: result as React.ReactNode };
  }
  return { shapes: content, customNode: null };
}

interface RigSvgLayerProps {
  shapes: readonly RigShapeSpec[];
  extraNode?: React.ReactNode;
  palette: CharacterPalette;
  silhouette: boolean;
  uid: string;
  layerTag: string;
  renderMode?: RigLayerRenderMode;
  inkExpandWidth?: number;
  inkScale?: number;
  taperedInk?: boolean;
  boilVariant?: 0 | 1;
  rimColor?: string;
  rimExpand?: number;
  /** Ink as fine as the painted heroes'. */
  softInk?: boolean;
}

/** Check whether any shape in `shapes` will actually render under `renderMode` (avoids mounting empty `<Svg>`/`<Animated.View>`). */
function hasShapesForMode(
  shapes: readonly RigShapeSpec[],
  renderMode: RigLayerRenderMode,
  silhouette: boolean,
): boolean {
  if (shapes.length === 0) return false;
  if (renderMode === 'paperRim' && silhouette) return false;
  if ((renderMode === 'fill' || renderMode === 'bodyFill' || renderMode === 'frontFill' || renderMode === 'backFill') && silhouette) {
    return false;
  }
  const isMaskPass = silhouette || renderMode === 'ink' || renderMode === 'paperRim';
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.kind === 'rim') {
      if (!isMaskPass && renderMode !== 'strokeOnly' && renderMode !== 'frontFill' && renderMode !== 'backFill') {
        return true;
      }
      continue;
    }
    if (s.skipInSilhouette && isMaskPass) continue;
    if (isMaskPass && typeof s.opacity === 'number' && s.opacity < 0.45) continue;
    if (s.kind === 'group') {
      if (hasShapesForMode(s.children, renderMode, silhouette)) return true;
      continue;
    }
    if ((renderMode === 'ink' || renderMode === 'paperRim') && (s.fill === 'stroke' || s.fill === 'none' || s.kind === 'line' || s.skipInSilhouette)) continue;
    const isStrokeRibbon = s.fill === 'stroke' || s.kind === 'line';
    const hasOutlineStroke = !isStrokeRibbon && Boolean(s.stroke && s.stroke !== 'none' && (s.strokeWidth ?? 0) > 0);
    if (renderMode === 'strokeOnly' && !isStrokeRibbon && !hasOutlineStroke) continue;
    if ((renderMode === 'fill' || renderMode === 'bodyFill') && s.fill === 'stroke') continue;
    if (renderMode === 'bodyFill' && (s.frontOnly || s.backOnly)) continue;
    if (renderMode === 'frontFill' && !s.frontOnly) continue;
    if (renderMode === 'backFill' && !s.backOnly) continue;
    return true;
  }
  return false;
}

export const RigSvgLayer: React.FC<RigSvgLayerProps> = memo(function RigSvgLayer({
  shapes,
  extraNode,
  palette,
  silhouette,
  uid,
  layerTag,
  renderMode = 'all',
  inkExpandWidth = 2.6,
  inkScale = 1,
  taperedInk = false,
  boilVariant = 0,
  rimColor = DIE_CUT_CARDSTOCK,
  rimExpand = DEFAULT_PAPER_RIM_WIDTH,
  softInk = false,
}) {
  if (renderMode === 'paperRim' && silhouette) return null;
  if (!extraNode && !hasShapesForMode(shapes, renderMode, silhouette)) return null;
  if ((renderMode === 'fill' || renderMode === 'bodyFill' || renderMode === 'frontFill' || renderMode === 'backFill') && silhouette) {
    return null;
  }
  const prefix = `${uid}-${layerTag}`;
  const primaryGradId = `${prefix}-pri`;
  const secondaryGradId = `${prefix}-sec`;
  const needsDefs = !silhouette && renderMode !== 'ink' && renderMode !== 'paperRim' && renderMode !== 'strokeOnly';
  const customLinears: CollectedLinearGradient[] = [];
  const customRadials: CollectedRadialGradient[] = [];
  const customGradMap = new Map<RigShapeSpec, string>();
  if (needsDefs) {
    collectCustomGradients(shapes, prefix, customLinears, customRadials, customGradMap);
  }
  const boilSeedSalt = seedFromKey(layerTag);

  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
      {needsDefs && (
        <Defs>
          <RadialGradient id={primaryGradId} cx="0.34" cy="0.26" r="0.78" fx="0.26" fy="0.20">
            <Stop offset="0" stopColor={palette.lit} stopOpacity={1} />
            <Stop offset="0.30" stopColor={lerpHexColor(palette.lit, palette.base, 0.55)} stopOpacity={1} />
            <Stop offset="0.58" stopColor={palette.base} stopOpacity={1} />
            <Stop offset="0.82" stopColor={lerpHexColor(palette.base, palette.shadow, 0.48)} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.shadow} stopOpacity={1} />
          </RadialGradient>
          <RadialGradient id={secondaryGradId} cx="0.34" cy="0.26" r="0.78" fx="0.26" fy="0.20">
            <Stop offset="0" stopColor={palette.secondaryLit} stopOpacity={1} />
            <Stop offset="0.30" stopColor={lerpHexColor(palette.secondaryLit, palette.secondary, 0.55)} stopOpacity={1} />
            <Stop offset="0.58" stopColor={palette.secondary} stopOpacity={1} />
            <Stop offset="0.82" stopColor={lerpHexColor(palette.secondary, palette.secondaryShadow, 0.48)} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.secondaryShadow} stopOpacity={1} />
          </RadialGradient>
          {customLinears.map((g) => (
            <LinearGradient
              key={g.id}
              id={g.id}
              x1={g.spec.x1 !== undefined ? String(g.spec.x1) : '0.16'}
              y1={g.spec.y1 !== undefined ? String(g.spec.y1) : '0.06'}
              x2={g.spec.x2 !== undefined ? String(g.spec.x2) : '0.86'}
              y2={g.spec.y2 !== undefined ? String(g.spec.y2) : '0.94'}
            >
              {g.spec.stops && g.spec.stops.length > 0
                ? g.spec.stops.map((st, sIdx) => (
                    <Stop key={sIdx} offset={String(st.offset)} stopColor={st.color} stopOpacity={st.opacity ?? 1} />
                  ))
                : [
                    <Stop key="0" offset="0" stopColor={g.spec.lit} stopOpacity={1} />,
                    <Stop key="1" offset="0.32" stopColor={lerpHexColor(g.spec.lit, g.spec.base, 0.55)} stopOpacity={1} />,
                    <Stop key="2" offset="0.62" stopColor={g.spec.base} stopOpacity={1} />,
                    <Stop key="3" offset="0.84" stopColor={lerpHexColor(g.spec.base, g.spec.shadow, 0.45)} stopOpacity={1} />,
                    <Stop key="4" offset="1" stopColor={g.spec.shadow} stopOpacity={1} />,
                  ]}
            </LinearGradient>
          ))}
          {customRadials.map((g) => (
            <RadialGradient
              key={g.id}
              id={g.id}
              cx={String(g.spec.cx)}
              cy={String(g.spec.cy)}
              r={String(g.spec.r)}
              fx={g.spec.fx !== undefined ? String(g.spec.fx) : undefined}
              fy={g.spec.fy !== undefined ? String(g.spec.fy) : undefined}
            >
              {g.spec.stops.map((st, sIdx) => (
                <Stop key={sIdx} offset={String(st.offset)} stopColor={st.color} stopOpacity={st.opacity ?? 1} />
              ))}
            </RadialGradient>
          ))}
        </Defs>
      )}
      {renderShapeList(shapes, palette, primaryGradId, secondaryGradId, customGradMap, silhouette, layerTag, {
        renderMode,
        inkExpandWidth,
        inkScale,
        taperedInk,
        boilVariant,
        rimColor,
        rimExpand,
        softInk,
        boilSeedSalt,
      })}
      {renderMode !== 'ink' && renderMode !== 'paperRim' && extraNode}
    </Svg>
  );
});

/* -------------------------------------------------------------------------- */
/* Flat Compiled Emote Track & Zero-Allocation Worklet Physics Helpers        */
/* -------------------------------------------------------------------------- */

const BONE_INDEX: Readonly<Record<RigBoneName, number>> = {
  hips: 0, torso: 1, head: 2, armBack: 3, forearmBack: 4, armFront: 5, forearmFront: 6,
  legBack: 7, legFront: 8, tail: 9, earBack: 10, earFront: 11, hatBounce: 12, capeSway: 13, neckSway: 14, prop: 15,
};
const BONE_COUNT = 16;

interface CompiledBoneTrack {
  times: number[]; easings: EmoteEasingName[];
  tx: number[]; ty: number[]; rot: number[]; scaleX: number[]; scaleY: number[];
}
interface CompiledScalarTrack { times: number[]; easings: EmoteEasingName[]; values: number[]; }
export interface CompiledEmote {
  durationMs: number; loop: boolean; tracks: CompiledBoneTrack[];
  drivesHat: boolean; drivesCape: boolean; drivesNeck: boolean;
  headYaw: CompiledScalarTrack; headPitch: CompiledScalarTrack; bodyYaw: CompiledScalarTrack;
  blink: CompiledScalarTrack; gazeX: CompiledScalarTrack; gazeY: CompiledScalarTrack; pupilScale: CompiledScalarTrack;
  browLTy: CompiledScalarTrack; browLRot: CompiledScalarTrack; browRTy: CompiledScalarTrack; browRRot: CompiledScalarTrack;
  mouthOpen: CompiledScalarTrack; mouthWidth: CompiledScalarTrack; cheekLift: CompiledScalarTrack; eyewearPeek: CompiledScalarTrack;
  pinTimes: number[]; pinL: number[]; pinR: number[];
  vfxTimes: number[]; vfxKinds: number[]; vfxSides: number[];
}

function compileScalar(
  kfs: EmoteDef['keyframes'],
  getter: (kf: EmoteDef['keyframes'][number]) => number | undefined
): CompiledScalarTrack {
  const times: number[] = [];
  const easings: EmoteEasingName[] = [];
  const values: number[] = [];
  for (let i = 0; i < kfs.length; i++) {
    const v = getter(kfs[i]);
    if (v === undefined) continue;
    times.push(kfs[i].t);
    easings.push(kfs[i].easing ?? 'easeInOut');
    values.push(v);
  }
  return { times, easings, values };
}

export function compileEmoteForWorklet(emote: EmoteDef | null | undefined): CompiledEmote | null {
  if (!emote || emote.keyframes.length === 0) return null;
  const kfs = emote.keyframes;
  const tracks: CompiledBoneTrack[] = [];
  for (let b = 0; b < BONE_COUNT; b++) {
    const boneName = ALL_RIG_BONES[b];
    const times: number[] = [], easings: EmoteEasingName[] = [], tx: number[] = [], ty: number[] = [], rot: number[] = [], scaleX: number[] = [], scaleY: number[] = [];
    for (let i = 0; i < kfs.length; i++) {
      const kf = kfs[i];
      const pose = kf.bones?.[boneName];
      if (!pose) continue;
      times.push(kf.t); easings.push(kf.easing ?? 'easeInOut');
      tx.push(pose.tx ?? 0); ty.push(pose.ty ?? 0); rot.push(pose.rot ?? 0);
      scaleX.push(pose.scaleX ?? 1); scaleY.push(pose.scaleY ?? 1);
    }
    tracks.push({ times, easings, tx, ty, rot, scaleX, scaleY });
  }
  const pinTimes: number[] = [], pinL: number[] = [], pinR: number[] = [];
  const vfxTimes: number[] = [], vfxKinds: number[] = [], vfxSides: number[] = [];
  let curPinL = 1, curPinR = 1;
  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    if (kf.pinFootL !== undefined || kf.pinFootR !== undefined) {
      if (kf.pinFootL !== undefined) curPinL = kf.pinFootL ? 1 : 0;
      if (kf.pinFootR !== undefined) curPinR = kf.pinFootR ? 1 : 0;
      pinTimes.push(kf.t); pinL.push(curPinL); pinR.push(curPinR);
    }
    if (kf.vfx) {
      vfxTimes.push(kf.t); vfxKinds.push(VFX_CODE[kf.vfx.kind] ?? 0); vfxSides.push(kf.vfx.side ?? 0);
    }
  }
  return {
    durationMs: Math.max(120, emote.durationMs),
    loop: emote.loop,
    tracks,
    drivesHat: tracks[BONE_INDEX.hatBounce].times.length > 0,
    drivesCape: tracks[BONE_INDEX.capeSway].times.length > 0,
    drivesNeck: tracks[BONE_INDEX.neckSway].times.length > 0,
    headYaw: compileScalar(kfs, (k) => k.volumetric?.headYaw),
    headPitch: compileScalar(kfs, (k) => k.volumetric?.headPitch),
    bodyYaw: compileScalar(kfs, (k) => k.volumetric?.bodyYaw),
    blink: compileScalar(kfs, (k) => k.face?.blink),
    gazeX: compileScalar(kfs, (k) => k.face?.gazeX),
    gazeY: compileScalar(kfs, (k) => k.face?.gazeY),
    pupilScale: compileScalar(kfs, (k) => k.face?.pupilScale),
    browLTy: compileScalar(kfs, (k) => k.face?.browLTy),
    browLRot: compileScalar(kfs, (k) => k.face?.browLRot),
    browRTy: compileScalar(kfs, (k) => k.face?.browRTy),
    browRRot: compileScalar(kfs, (k) => k.face?.browRRot),
    mouthOpen: compileScalar(kfs, (k) => k.face?.mouthOpen),
    mouthWidth: compileScalar(kfs, (k) => k.face?.mouthWidth),
    cheekLift: compileScalar(kfs, (k) => k.face?.cheekLift),
    eyewearPeek: compileScalar(kfs, (k) => k.face?.eyewearPeek),
    pinTimes, pinL, pinR, vfxTimes, vfxKinds, vfxSides,
  };
}

const BLINK_CLOSE_S = BLINK.closeMs / 1000;
const BLINK_HOLD_END_S = (BLINK.closeMs + BLINK.holdMs) / 1000;
const BLINK_OPEN_S = BLINK.openMs / 1000;
const BLINK_TOTAL_S = BLINK_HOLD_END_S + BLINK_OPEN_S;

export function evalBlinkCurve(tSec: number): number {
  'worklet';
  if (tSec <= 0) return 0;
  if (tSec < BLINK_CLOSE_S) {
    const u = tSec / BLINK_CLOSE_S;
    return u * u * (3 - 2 * u);
  }
  if (tSec < BLINK_HOLD_END_S) return 1;
  if (tSec < BLINK_TOTAL_S) {
    const u = (tSec - BLINK_HOLD_END_S) / BLINK_OPEN_S;
    return (1 - u) * (1 - u);
  }
  return 0;
}

export function stepVfxChannel(vfx: number[], off: number, dt: number, fallbackDur: number): boolean {
  'worklet';
  if (vfx[off] <= 0 || vfx[off + 1] >= 1) return false;
  const nextE = vfx[off + 4] + dt;
  vfx[off + 4] = nextE;
  const dur = vfx[off + 3] > 0.05 ? vfx[off + 3] : fallbackDur;
  const p = nextE / dur;
  vfx[off + 1] = p >= 1 ? 1 : p;
  if (p >= 1) vfx[off] = 0;
  return true;
}

export function sampleCompiledBoneInto(track: CompiledBoneTrack, t: number, out: number[], offset: number): void {
  'worklet';
  const len = track.times.length;
  if (len === 0) {
    out[offset] = 0; out[offset + 1] = 0; out[offset + 2] = 0; out[offset + 3] = 1; out[offset + 4] = 1;
    return;
  }
  let prevIdx = -1, nextIdx = -1;
  for (let i = 0; i < len; i++) {
    const kt = track.times[i];
    if (kt <= t + 0.0001) prevIdx = i;
    if (nextIdx === -1 && kt >= t - 0.0001) nextIdx = i;
  }
  if (prevIdx === -1) {
    const n = nextIdx === -1 ? 0 : nextIdx;
    const span = track.times[n] > 0.0001 ? track.times[n] : 1;
    const u = evaluateEmoteEasing(t / span, track.easings[n]);
    out[offset] = track.tx[n] * u;
    out[offset + 1] = track.ty[n] * u;
    out[offset + 2] = track.rot[n] * u;
    out[offset + 3] = 1 + (track.scaleX[n] - 1) * u;
    out[offset + 4] = 1 + (track.scaleY[n] - 1) * u;
    return;
  }
  if (nextIdx === -1 || nextIdx === prevIdx || Math.abs(track.times[nextIdx] - track.times[prevIdx]) < 0.0001) {
    out[offset] = track.tx[prevIdx]; out[offset + 1] = track.ty[prevIdx]; out[offset + 2] = track.rot[prevIdx];
    out[offset + 3] = track.scaleX[prevIdx]; out[offset + 4] = track.scaleY[prevIdx];
    return;
  }
  const span = track.times[nextIdx] - track.times[prevIdx];
  const u = evaluateEmoteEasing((t - track.times[prevIdx]) / span, track.easings[nextIdx]);
  out[offset] = track.tx[prevIdx] + (track.tx[nextIdx] - track.tx[prevIdx]) * u;
  out[offset + 1] = track.ty[prevIdx] + (track.ty[nextIdx] - track.ty[prevIdx]) * u;
  out[offset + 2] = track.rot[prevIdx] + (track.rot[nextIdx] - track.rot[prevIdx]) * u;
  out[offset + 3] = track.scaleX[prevIdx] + (track.scaleX[nextIdx] - track.scaleX[prevIdx]) * u;
  out[offset + 4] = track.scaleY[prevIdx] + (track.scaleY[nextIdx] - track.scaleY[prevIdx]) * u;
}

export function sampleCompiledScalar(track: CompiledScalarTrack, t: number, defaultVal: number): number {
  'worklet';
  const len = track.times.length;
  if (len === 0) return defaultVal;
  let prevIdx = -1, nextIdx = -1;
  for (let i = 0; i < len; i++) {
    const kt = track.times[i];
    if (kt <= t + 0.0001) prevIdx = i;
    if (nextIdx === -1 && kt >= t - 0.0001) nextIdx = i;
  }
  if (prevIdx === -1) {
    const n = nextIdx === -1 ? 0 : nextIdx;
    const span = track.times[n] > 0.0001 ? track.times[n] : 1;
    const u = evaluateEmoteEasing(t / span, track.easings[n]);
    return defaultVal + (track.values[n] - defaultVal) * u;
  }
  if (nextIdx === -1 || nextIdx === prevIdx || Math.abs(track.times[nextIdx] - track.times[prevIdx]) < 0.0001) {
    return track.values[prevIdx];
  }
  const span = track.times[nextIdx] - track.times[prevIdx];
  const u = evaluateEmoteEasing((t - track.times[prevIdx]) / span, track.easings[nextIdx]);
  return track.values[prevIdx] + (track.values[nextIdx] - track.values[prevIdx]) * u;
}

export function stepSpring(
  state: number[], posIdx: number, velIdx: number, target: number,
  k: number, c: number, dt: number, minVal: number, maxVal: number
): number {
  'worklet';
  let pos = state[posIdx];
  let vel = state[velIdx];
  // Always integrate springs at <= 16.6ms fixed substeps even when pose commit runs at 16fps/8fps
  const substeps = dt > 0.0166 ? Math.ceil(dt / 0.0166) : 1;
  const h = dt / substeps;
  for (let i = 0; i < substeps; i++) {
    vel += (k * (target - pos) - c * vel) * h;
    pos += vel * h;
  }
  if (pos < minVal) { pos = minVal; if (vel < 0) vel = 0; }
  else if (pos > maxVal) { pos = maxVal; if (vel > 0) vel = 0; }
  state[posIdx] = pos;
  state[velIdx] = vel;
  return pos;
}

export function triggerWorkletVfx(vfx: number[], kindCode: number, side: number, durSec: number): void {
  'worklet';
  if (kindCode <= 0) return;
  const off = kindCode === 1 ? 0 : 6;
  vfx[off] = kindCode; vfx[off + 1] = 0; vfx[off + 2] = side;
  vfx[off + 3] = durSec; vfx[off + 4] = 0; vfx[off + 5] = 1;
}

export function useLightweightBreathing(
  isActive: boolean,
  characterId: string,
  breathCycleMs: number,
  breathIntensity: number,
  safeTimeScale: number,
  unit: number,
  hipsY: number
) {
  const breath = useSharedValue(0);
  useEffect(() => {
    if (!isActive) {
      cancelAnimation(breath);
      breath.value = 0;
      return;
    }
    const halfMs = Math.max(360, Math.round(breathCycleMs / (2 * safeTimeScale)));
    const phaseOffset = (seedFromKey(characterId) % 100) * 14;
    breath.value = 0;
    breath.value = withDelay(
      phaseOffset,
      withRepeat(withTiming(1, { duration: halfMs, easing: EASE.drift }), -1, true)
    );
    return () => { cancelAnimation(breath); };
  }, [isActive, characterId, breathCycleMs, safeTimeScale, breath]);

  const amp = Math.min(IDLE_LOOP.creatureBreathMax, breathIntensity);
  const footAnchorY = (hipsY - 50) * unit;
  const hipsStyle = useAnimatedStyle(() => {
    if (!isActive) return { transform: [{ scaleX: 1 }, { scaleY: 1 }] };
    const sy = 1 + breath.value * amp;
    return {
      transform: [
        { translateY: footAnchorY }, { scaleX: 1 / sy }, { scaleY: sy }, { translateY: -footAnchorY },
      ],
    };
  });
  return { breath, amp, hipsStyle };
}

const OPAQUE_EYEWEAR_IDS = new Set(['cool_shades', 'sunbeam_shades', 'starburst_shades', 'pixel_shades', 'cyber_visor']);

export function resolveRigParts(
  character: SkeletalRigRendererProps['character'],
  equipped: SkeletalRigRendererProps['equipped'],
  colorOverrides: SkeletalRigRendererProps['colorOverrides'],
  partCtx: RigPartRenderContext,
  effectivePawL: PawGestureId,
  effectivePawR: PawGestureId,
  biomeId?: BiomeId
) {
  const { sockets, id: charId, parts } = character;
  const gradeBiome = partCtx.silhouette ? undefined : biomeId;
  const run = (
    item: CosmeticItemDef | null | undefined,
    override: CosmeticColorSet | undefined,
    fn: ((s: typeof sockets, c: CosmeticColorSet, id: RigCharacterId) => readonly RigShapeSpec[]) | undefined
  ): readonly RigShapeSpec[] => {
    if (!item || !fn) return [];
    const baseColors = override ?? item.defaultColors;
    const colors = gradeBiome ? gradeCosmeticColorsForBiome(baseColors, gradeBiome) : baseColors;
    return fn(sockets, colors, charId);
  };

  const hatItem = equipped?.hat, eyewearItem = equipped?.eyewear, neckItem = equipped?.neck;
  const outfitItem = equipped?.outfit, capeItem = equipped?.cape, propItem = equipped?.prop;

  const tail = resolvePartContent(parts.tail, partCtx);
  const tailBack = resolvePartContent(parts.tailBack ?? parts.tail, partCtx);
  const tailBackCenter = resolvePartContent(parts.tailBackCenter, partCtx);
  const legBack = resolvePartContent(parts.legBack, partCtx);
  const legFront = resolvePartContent(parts.legFront, partCtx);
  const torsoBase = resolvePartContent(parts.torsoBase, partCtx);
  const armBack = resolvePartContent(parts.armBack, partCtx);
  const armFront = resolvePartContent(parts.armFront, partCtx);
  const forearmBack = resolvePartContent(
    effectivePawL !== 'rest' && parts.pawGesturesBack?.[effectivePawL] ? parts.pawGesturesBack[effectivePawL] : parts.forearmBack,
    partCtx
  );
  const forearmFront = resolvePartContent(
    effectivePawR !== 'rest' && parts.pawGesturesFront?.[effectivePawR] ? parts.pawGesturesFront[effectivePawR] : parts.forearmFront,
    partCtx
  );
  const head = resolvePartContent(parts.head, partCtx);
  const headBack = resolvePartContent(parts.headBack ?? parts.head, partCtx);
  const markings = resolvePartContent(parts.markings, partCtx);
  const snout = resolvePartContent(parts.snoutOrBeak, partCtx);
  const snoutOverlay = resolvePartContent(parts.snoutOverlay, partCtx);
  const beakUpper = resolvePartContent(parts.beakUpper, partCtx);
  const beakLower = resolvePartContent(parts.beakLower, partCtx);
  const earBack = resolvePartContent(parts.earBack, partCtx);
  const earFront = resolvePartContent(parts.earFront, partCtx);

  const capeBackShapes = run(capeItem, colorOverrides?.cape, capeItem?.renderBack);
  const capeFrontShapes = run(capeItem, colorOverrides?.cape, capeItem?.renderFront);
  const neckBackShapes = run(neckItem, colorOverrides?.neck, neckItem?.renderBack);
  const neckFrontShapes = run(neckItem, colorOverrides?.neck, neckItem?.renderFront);
  const outfitTorsoShapes = run(outfitItem, colorOverrides?.outfit, outfitItem?.outfitLayers?.torso ?? outfitItem?.renderFront);
  const outfitNeckShapes = run(outfitItem, colorOverrides?.outfit, outfitItem?.outfitLayers?.neck);
  const outfitArmBackShapes = run(outfitItem, colorOverrides?.outfit, outfitItem?.outfitLayers?.armBack);
  const outfitArmFrontShapes = run(outfitItem, colorOverrides?.outfit, outfitItem?.outfitLayers?.armFront);
  const hatBackShapes = run(hatItem, colorOverrides?.hat, hatItem?.renderBack);
  const hatFrontShapes = run(hatItem, colorOverrides?.hat, hatItem?.renderFront);
  const hatAnimatedShapes = run(hatItem, colorOverrides?.hat, hatItem?.renderAnimated);
  const eyewearShapes = run(eyewearItem, colorOverrides?.eyewear, eyewearItem?.renderFront);
  const eyewearAnimatedShapes = run(eyewearItem, colorOverrides?.eyewear, eyewearItem?.renderAnimated);
  const propBackShapes = run(propItem, colorOverrides?.prop, propItem?.renderBack);
  const propFrontShapes = run(propItem, colorOverrides?.prop, propItem?.renderFront);

  const allHeadShapes = [...head.shapes, ...markings.shapes, ...snout.shapes];
  return {
    tail, tailBack, tailBackCenter, legBack, legFront,
    torsoBaseShapes: torsoBase.shapes, torsoExtra: torsoBase.customNode,
    outfitTorsoShapes, outfitNeckShapes,
    neckOverlayShapes: [...capeFrontShapes, ...neckFrontShapes],
    armBackShapes: [...armBack.shapes, ...outfitArmBackShapes], outfitArmBackShapes, armBackExtra: armBack.customNode, forearmBack,
    armFrontShapes: [...armFront.shapes, ...outfitArmFrontShapes], outfitArmFrontShapes, armFrontExtra: armFront.customNode, forearmFront,
    headShapes: allHeadShapes.filter((s) => !('hideOnYawSide' in s && s.hideOnYawSide) && !('facePlane' in s && s.facePlane)),
    headFacePlaneShapes: allHeadShapes.filter((s) => 'facePlane' in s && s.facePlane),
    headHideRightShapes: allHeadShapes.filter((s) => 'hideOnYawSide' in s && s.hideOnYawSide === 'right'),
    headHideLeftShapes: allHeadShapes.filter((s) => 'hideOnYawSide' in s && s.hideOnYawSide === 'left'),
    headExtra: head.customNode || markings.customNode || snout.customNode ? (
      <>{head.customNode}{markings.customNode}{snout.customNode}</>
    ) : undefined,
    headBack, snoutOverlay, beakUpper, beakLower,
    earBack,
    earBackBaseShapes: earBack.shapes.filter((s) => !('frontOnly' in s && s.frontOnly)),
    earBackFrontShapes: earBack.shapes.filter((s) => 'frontOnly' in s && s.frontOnly),
    earFront,
    earFrontBaseShapes: earFront.shapes.filter((s) => !('frontOnly' in s && s.frontOnly)),
    earFrontFrontShapes: earFront.shapes.filter((s) => 'frontOnly' in s && s.frontOnly),
    capeBackShapes: [...capeBackShapes, ...neckBackShapes],
    hatBackShapes, hatFrontShapes, hatAnimatedShapes, eyewearShapes, eyewearAnimatedShapes,
    hasOpaqueEyewear: Boolean(eyewearItem && OPAQUE_EYEWEAR_IDS.has(eyewearItem.id)),
    propShapes: [...propBackShapes, ...propFrontShapes],
  };
}

export const GroundShadowSvg: React.FC<{
  shadowCore: string;
  shadowHalo: string;
  widthScale: number;
}> = memo(function GroundShadowSvg({ shadowCore, shadowHalo, widthScale }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
      {/* Soft directional cast penumbra (lower-right opposite upper-left sun) */}
      <Ellipse cx={53.4} cy={93.4} rx={40.0 * widthScale} ry={6.4} fill={shadowHalo} opacity={1} />
      {/* Warm biome-tinted contact shadow under die-cut feet */}
      <Ellipse cx={50.6} cy={92.6} rx={32.0 * widthScale} ry={5.0} fill={shadowCore} opacity={1} />
    </Svg>
  );
});

const styles = StyleSheet.create({
  root: { position: 'relative', overflow: 'visible' },
  clipFace: { overflow: 'hidden' },
  svgOverflow: { ...StyleSheet.absoluteFillObject, overflow: 'visible' },
});
