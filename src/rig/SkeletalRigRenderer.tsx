import React, { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  type SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
  Svg,
} from 'react-native-svg';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { useRigVisual } from '@/components/creatures/RigLayers';
import type { BiomeId } from '@/adventure/types';
import { useAppActive } from '@/hooks/useAppActive';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  BIOME_LIGHTING,
  DIE_CUT_CARDSTOCK,
  DIE_CUT_KRAFT_EDGE,
  STORYBOOK_INK,
  gradeCharacterPaletteForBiome,
  gradeCosmeticColorsForBiome,
  lerpHexColor,
} from '@/theme/storybookArtTokens';
import {
  BLINK,
  CHEER,
  CREATURE_ACTING,
  CREATURE_FX,
  EASE,
  HIT,
  IDLE_LOOP,
  MASS_CLASS,
  MS,
  OVERLAP,
  PHASE,
  SPRING,
  THROW,
  cheerIntensity,
  geometricShakeKeyframes,
  hitstopHoldMs,
  seedFromKey,
  type HitTier,
} from '@/utils/motion';
import { TAU } from '@/utils/proceduralMotion';
import {
  EMOTION_META,
  EYE_STYLES_BY_ID,
  RIG_REACTION_HOLD_MS,
  resolveEyeStyle,
  resolveRigEmotion,
} from './emotions';
import { FACE_BUF, FaceRig, makeNeutralFaceBuffer } from './FaceRig';
import { buildBoilRibbonPair } from './ink';
import {
  ARM_BUF_LEN,
  ARM_STRIDE,
  LiveArmLayer,
  makeRestArmBuffer,
  writeArmKinematicsInto,
} from './LiveArmLayer';
import {
  ALL_RIG_BONES,
  MOCHI_INK,
  evaluateEmoteEasing,
  resolveBonePivots,
  resolveMouthSocket,
  resolvePersonality,
  sampleEmotePose,
} from './mannequin';
import { RigVfxLayer, VFX_CODE, makeEmptyVfxBuffer } from './RigVfxLayer';
import {
  AnimatedRigFacePlasters,
  AnimatedRigHeadGauze,
  AnimatedRigKoHalo,
  AnimatedRigSweatDrop,
  AnimatedRigTorsoScuffs,
  RigFacePlastersSvg,
  RigHeadForeheadGauzeSvg,
  RigKoHaloSvg,
  RigSweatDropSvg,
  RigTorsoScuffsSvg,
  computeRigBattleWearLayout,
  useRigBattleWearState,
  type RigBattleWearAnimState,
  type RigBattleWearLayout,
} from './RigBattleWear';
import type {
  CharacterPalette,
  CharacterSockets,
  CosmeticColorSet,
  CosmeticItemDef,
  EmoteDef,
  EmoteEasingName,
  LiveArmSpec,
  PawGestureId,
  Point2D,
  RigBoneName,
  RigCharacterId,
  RigEmotionId,
  RigFillRef,
  RigFrondSpec,
  RigPartContent,
  RigPartRenderContext,
  RigRadialGradient,
  RigReactionType,
  RigRestingFacing,
  RigShapeSpec,
  RigToneGradient,
  SampledBonePose,
  SkeletalRigRendererProps,
} from './types';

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

function computeBattleInkScale(size: number): number {
  if (size <= 56) return 0.78;
  if (size < 80) return 0.78 + ((size - 56) / 24) * 0.22;
  return 1;
}

function isOuterInkColor(ref: RigFillRef | undefined, palette: CharacterPalette): boolean {
  if (!ref || ref === 'none' || ref === 'transparent') return false;
  return ref === 'stroke' || ref === palette.stroke || ref === STORYBOOK_INK || ref === MOCHI_INK;
}

interface ShapeRenderOpts {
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

const RigSvgLayer: React.FC<RigSvgLayerProps> = memo(function RigSvgLayer({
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
        boilSeedSalt,
      })}
      {renderMode !== 'ink' && renderMode !== 'paperRim' && extraNode}
    </Svg>
  );
});

interface BoilStylePair {
  a: ViewStyle;
  b: ViewStyle;
}

const BoilSvgLayer: React.FC<
  Omit<RigSvgLayerProps, 'boilVariant' | 'taperedInk'> & { boilStyles?: BoilStylePair }
> = memo(function BoilSvgLayer({ boilStyles, layerTag, silhouette, ...rest }) {
  if (silhouette || !boilStyles) {
    return <RigSvgLayer {...rest} layerTag={layerTag} silhouette={silhouette} taperedInk={!silhouette} boilVariant={0} />;
  }
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, boilStyles.a]} pointerEvents="none">
        <RigSvgLayer {...rest} layerTag={layerTag} silhouette={false} taperedInk boilVariant={0} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, boilStyles.b]} pointerEvents="none">
        <RigSvgLayer {...rest} layerTag={`${layerTag}b`} silhouette={false} taperedInk boilVariant={1} />
      </Animated.View>
    </>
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
const RIG_STEP_FPS = 12;
const RIG_STEP_SEC = 1 / RIG_STEP_FPS;

interface CompiledBoneTrack {
  times: number[]; easings: EmoteEasingName[];
  tx: number[]; ty: number[]; rot: number[]; scaleX: number[]; scaleY: number[];
}
interface CompiledScalarTrack { times: number[]; easings: EmoteEasingName[]; values: number[]; }
interface CompiledEmote {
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

function compileEmoteForWorklet(emote: EmoteDef | null | undefined): CompiledEmote | null {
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

function clampWorklet(v: number, lo: number, hi: number): number {
  'worklet';
  return v < lo ? lo : v > hi ? hi : v;
}

const BLINK_CLOSE_S = BLINK.closeMs / 1000;
const BLINK_HOLD_END_S = (BLINK.closeMs + BLINK.holdMs) / 1000;
const BLINK_OPEN_S = BLINK.openMs / 1000;
const BLINK_TOTAL_S = BLINK_HOLD_END_S + BLINK_OPEN_S;

function evalBlinkCurve(tSec: number): number {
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

function frondHarmonic(fw: number, lag: number, p1: number, p2: number, p3: number, scale: number): number {
  'worklet';
  return (Math.sin(fw - lag + p1) + 0.48 * Math.sin(fw * 1.73 - lag + p2) + 0.2 * Math.sin(fw * 2.91 - lag + p3)) * scale;
}

function stepSlew(sim: number[], idx: number, target: number, alpha: number, maxStep: number): number {
  'worklet';
  const delta = clampWorklet((target - sim[idx]) * alpha, -maxStep, maxStep);
  sim[idx] += delta;
  return sim[idx];
}

function stepVfxChannel(vfx: number[], off: number, dt: number, fallbackDur: number): boolean {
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

function sampleCompiledBoneInto(track: CompiledBoneTrack, t: number, out: number[], offset: number): void {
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

function sampleCompiledScalar(track: CompiledScalarTrack, t: number, defaultVal: number): number {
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

function makeEmptyBoneBuffer(): number[] {
  const arr: number[] = [];
  for (let i = 0; i < BONE_COUNT; i++) arr.push(0, 0, 0, 1, 1);
  return arr;
}

function nextWorkletUnit(sim: number[]): number {
  'worklet';
  const next = (sim[32] * 1664525 + 1013904223) % 4294967296;
  sim[32] = next < 0 ? next + 4294967296 : next;
  return sim[32] / 4294967296;
}

function stepSpring(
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

function triggerWorkletVfx(vfx: number[], kindCode: number, side: number, durSec: number): void {
  'worklet';
  if (kindCode <= 0) return;
  const off = kindCode === 1 ? 0 : 6;
  vfx[off] = kindCode; vfx[off + 1] = 0; vfx[off + 2] = side;
  vfx[off + 3] = durSec; vfx[off + 4] = 0; vfx[off + 5] = 1;
}

function buildPropTransform(
  ab: readonly number[],
  handX: number,
  handY: number,
  handRAngle: number,
  isGloveProp: boolean,
  unit: number
): ViewStyle {
  'worklet';
  const handROx = (handX - 50) * unit;
  const handROy = (handY - 50) * unit;
  const hx = ab[ARM_STRIDE + 6] + 0.2;
  const hy = ab[ARM_STRIDE + 7] + 0.4;
  const wristDeg = ab[ARM_STRIDE + 10];
  let finalTilt: number, propScale: number, shiftX = 0, shiftY = 0;
  if (isGloveProp) {
    finalTilt = clampWorklet(180 + wristDeg - handRAngle, 20, 58);
    propScale = 0.88;
    const rad = ((180 + wristDeg) * Math.PI) / 180;
    shiftX = -Math.sin(rad) * 1.4;
    shiftY = Math.cos(rad) * 1.4;
  } else {
    finalTilt = clampWorklet(110 + wristDeg, 6, 26);
    propScale = 0.78;
  }
  return {
    transform: [
      { translateX: (hx + shiftX - handX) * unit + handROx },
      { translateY: (hy + shiftY - handY) * unit + handROy },
      { rotate: `${finalTilt}deg` },
      { scale: propScale },
      { translateX: -handROx },
      { translateY: -handROy },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Reusable GPU Bone, Leg, Frond & Lightweight Breathing Hooks                */
/* -------------------------------------------------------------------------- */

function useBoneStyle(
  boneBuf: SharedValue<number[]>,
  frameTick: SharedValue<number>,
  bone: RigBoneName,
  pivot: Point2D,
  unit: number,
  extraTx?: SharedValue<number>,
  extraTy?: SharedValue<number>,
  extraRot?: SharedValue<number>,
  extraScaleY?: SharedValue<number>,
  staticPose?: SampledBonePose | null
) {
  const idx = BONE_INDEX[bone] * 5;
  const ox = (pivot.x - 50) * unit;
  const oy = (pivot.y - 50) * unit;
  const hasStatic = staticPose !== null && staticPose !== undefined;
  const stx = staticPose?.tx ?? 0, sty = staticPose?.ty ?? 0, srot = staticPose?.rot ?? 0;
  const ssx = staticPose?.scaleX ?? 1, ssy = staticPose?.scaleY ?? 1;

  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const buf = boneBuf.value;
    const tx = (hasStatic ? stx : buf[idx]) + (extraTx ? extraTx.value : 0);
    const ty = (hasStatic ? sty : buf[idx + 1]) + (extraTy ? extraTy.value : 0);
    const rot = (hasStatic ? srot : buf[idx + 2]) + (extraRot ? extraRot.value : 0);
    const reactSy = extraScaleY ? extraScaleY.value : 1;
    const sy = (hasStatic ? ssy : buf[idx + 4]) * reactSy;
    const sx = (hasStatic ? ssx : buf[idx + 3]) * (reactSy !== 1 ? 1 / clampWorklet(reactSy, 0.68, 1.35) : 1);
    return {
      transform: [
        { translateX: tx * unit + ox }, { translateY: ty * unit + oy },
        { rotate: `${rot}deg` }, { scaleX: sx }, { scaleY: sy },
        { translateX: -ox }, { translateY: -oy },
      ],
    };
  });
}

function useWorldLegStyle(
  side: -1 | 1,
  boneBuf: SharedValue<number[]>,
  pinBuf: SharedValue<number[]>,
  frameTick: SharedValue<number>,
  lightweight: boolean,
  pivot: Point2D,
  unit: number,
  hipsReactTx: SharedValue<number>,
  hipsReactTy: SharedValue<number>,
  hipsReactRot: SharedValue<number>,
  hipsReactScaleY: SharedValue<number>,
  legReactTy: SharedValue<number>,
  legReactRot: SharedValue<number>,
  staticHips: SampledBonePose | undefined,
  staticLeg: SampledBonePose | undefined
) {
  const ox = (pivot.x - 50) * unit;
  const oy = (pivot.y - 50) * unit;
  const pivotDx = pivot.x - 50;
  const legIdx = (side < 0 ? BONE_INDEX.legBack : BONE_INDEX.legFront) * 5;
  const pinIdx = side < 0 ? 0 : 1;
  const hasStaticHips = staticHips !== undefined;
  const stHipsTx = staticHips?.tx ?? 0, stHipsTy = staticHips?.ty ?? 0, stHipsRot = staticHips?.rot ?? 0, stHipsSx = staticHips?.scaleX ?? 1;
  const hasStaticLeg = staticLeg !== undefined;
  const stLegTx = staticLeg?.tx ?? 0, stLegTy = staticLeg?.ty ?? 0, stLegRot = staticLeg?.rot ?? 0;

  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    if (lightweight) return { transform: [{ translateX: 0 }] };
    const buf = boneBuf.value;
    const pinned = pinBuf.value[pinIdx] > 0.5;
    const emoteHipsTx = hasStaticHips ? stHipsTx : buf[0];
    const reactTx = hipsReactTx.value;
    const hipsTy = (hasStaticHips ? stHipsTy : buf[1]) + hipsReactTy.value;
    const hipsRot = (hasStaticHips ? stHipsRot : buf[2]) + hipsReactRot.value;
    const reactSy = hipsReactScaleY.value;
    const hipsSx = (hasStaticHips ? stHipsSx : buf[3]) * (reactSy !== 1 ? 1 / clampWorklet(reactSy, 0.68, 1.35) : 1);
    const ltx = hasStaticLeg ? stLegTx : buf[legIdx];
    const lty = (hasStaticLeg ? stLegTy : buf[legIdx + 1]) + legReactTy.value;
    const lrot = (hasStaticLeg ? stLegRot : buf[legIdx + 2]) + legReactRot.value;
    const worldTx = pinned ? emoteHipsTx * 0.38 + reactTx + ltx : emoteHipsTx + reactTx + ltx + pivotDx * (hipsSx - 1) * 0.88;
    const signedRot = side < 0 ? hipsRot : -hipsRot;
    const hipRise = -hipsTy + (signedRot > 0 ? signedRot * 0.16 : 0);
    const pinFollow = hipRise > 1.45 ? -(hipRise - 1.45) : 0;
    const hipDrop = Math.max(0, hipsTy) + (signedRot < 0 ? -signedRot * 0.14 : 0);
    const dropRelief = hipDrop > 1.1 ? Math.min(1.05, (hipDrop - 1.1) * 0.55) : 0;
    const effectiveTy = pinned ? pinFollow + dropRelief + (lty < 0 ? lty : 0) : (hipsTy > 0.7 ? 0.7 : hipsTy) + lty;
    const effectiveRot = pinned ? lrot : hipsRot * 0.65 + lrot;
    return {
      transform: [
        { translateX: worldTx * unit + ox }, { translateY: effectiveTy * unit + oy },
        { rotate: `${effectiveRot}deg` }, { translateX: -ox }, { translateY: -oy },
      ],
    };
  });
}

function useFrondStyle(
  frondBuf: SharedValue<number[]>,
  volBuf: SharedValue<number[]>,
  frameTick: SharedValue<number>,
  slotIdx: number,
  side: -1 | 1,
  isTop: boolean,
  pivot: Point2D,
  unit: number
) {
  const ox = (pivot.x - 50) * unit;
  const oy = (pivot.y - 50) * unit;
  const nearGain = isTop ? 0.06 : 0.08;
  const farGain = isTop ? 0.03 : 0.04;
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const r = frondBuf.value[slotIdx];
    const yaw = volBuf.value[0];
    const sx = side < 0
      ? 1 - (yaw > 0 ? yaw * nearGain : -yaw * farGain)
      : 1 - (yaw < 0 ? -yaw * nearGain : yaw * farGain);
    return {
      transform: [
        { translateX: ox }, { translateY: oy }, { scaleX: sx }, { rotate: `${r}deg` },
        { translateX: -ox }, { translateY: -oy },
      ],
    };
  });
}

function useLightweightBreathing(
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

/* -------------------------------------------------------------------------- */
/* Reaction SharedValue Channel Bundle & Compact Sequencer                    */
/* -------------------------------------------------------------------------- */

function useReactionChannels() {
  const hipsTx = useSharedValue(0), hipsTy = useSharedValue(0), hipsRot = useSharedValue(0), hipsScaleY = useSharedValue(1);
  const torsoRot = useSharedValue(0), headRot = useSharedValue(0), headTy = useSharedValue(0);
  const armFrontRot = useSharedValue(0), armFrontTy = useSharedValue(0), armFrontReach = useSharedValue(1);
  const armBackRot = useSharedValue(0), armBackTy = useSharedValue(0);
  const foreFrontRot = useSharedValue(0), foreBackRot = useSharedValue(0);
  const legBackTy = useSharedValue(0), legBackRot = useSharedValue(0), legFrontTy = useSharedValue(0), legFrontRot = useSharedValue(0);
  const hatTy = useSharedValue(0), hatRot = useSharedValue(0);
  const earBackRot = useSharedValue(0), earFrontRot = useSharedValue(0);
  const tailRot = useSharedValue(0), neckRot = useSharedValue(0), capeRot = useSharedValue(0);
  const headYaw = useSharedValue(0), headPitch = useSharedValue(0), bodyYaw = useSharedValue(0), eyewearPeek = useSharedValue(0);

  return useMemo(() => ({
    hipsTx, hipsTy, hipsRot, hipsScaleY, torsoRot, headRot, headTy,
    armFrontRot, armFrontTy, armFrontReach, armBackRot, armBackTy, foreFrontRot, foreBackRot,
    legBackTy, legBackRot, legFrontTy, legFrontRot, hatTy, hatRot, earBackRot, earFrontRot,
    tailRot, neckRot, capeRot, headYaw, headPitch, bodyYaw, eyewearPeek,
    all: [
      hipsTx, hipsTy, hipsRot, hipsScaleY, torsoRot, headRot, headTy,
      armFrontRot, armFrontTy, armFrontReach, armBackRot, armBackTy, foreFrontRot, foreBackRot,
      legBackTy, legBackRot, legFrontTy, legFrontRot, hatTy, hatRot, earBackRot, earFrontRot,
      tailRot, neckRot, capeRot, headYaw, headPitch, bodyYaw, eyewearPeek,
    ] as const,
  }), [
    hipsTx, hipsTy, hipsRot, hipsScaleY, torsoRot, headRot, headTy,
    armFrontRot, armFrontTy, armFrontReach, armBackRot, armBackTy, foreFrontRot, foreBackRot,
    legBackTy, legBackRot, legFrontTy, legFrontRot, hatTy, hatRot, earBackRot, earFrontRot,
    tailRot, neckRot, capeRot, headYaw, headPitch, bodyYaw, eyewearPeek,
  ]);
}

type ReactionChannels = ReturnType<typeof useReactionChannels>;

function resetReactionChannels(
  rc: ReactionChannels,
  instant: boolean,
  spring?: { stiffness: number; damping: number; mass: number }
): void {
  for (let i = 0; i < rc.all.length; i++) {
    const sv = rc.all[i];
    const rest = sv === rc.hipsScaleY || sv === rc.armFrontReach ? 1 : 0;
    sv.value = instant || !spring ? rest : withSpring(rest, spring);
  }
}

function cancelReactionChannels(rc: ReactionChannels): void {
  for (let i = 0; i < rc.all.length; i++) cancelAnimation(rc.all[i]);
  resetReactionChannels(rc, true);
}

/* -------------------------------------------------------------------------- */
/* Static Helpers, Metadata & Part Resolver                                   */
/* -------------------------------------------------------------------------- */

const SPECIES_CODE: Readonly<Record<RigCharacterId, number>> = {
  orange_tabby: 0, sly_fox: 1, panda: 2, emperor_penguin: 3, corgi: 4, axolotl: 5,
  cairn_turtle: 6, ember_tiger: 7, plump_pig: 8, bandit_raccoon: 9, crafty_platypus: 10,
  chill_capybara: 11, sleepy_sloth: 12, march_hare: 13, monkey: 14,
};

const SPRING_PRESETS: Record<NonNullable<CosmeticItemDef['physics']>, readonly [number, number]> = {
  bouncy: [190, 11], flowing: [120, 8], floating: [95, 7], rigid: [280, 19],
};

function resolveSpringParams(
  physics: CosmeticItemDef['physics'] | undefined,
  fallback: NonNullable<CosmeticItemDef['physics']>,
  stiffMult: number,
  dampMult: number
): { k: number; c: number } {
  const [k, c] = SPRING_PRESETS[physics ?? fallback] ?? SPRING_PRESETS.rigid;
  return { k: k * stiffMult, c: c * dampMult };
}

function getInitialEmoteEmotion(emote?: EmoteDef | null): RigEmotionId | null {
  if (!emote) return null;
  let em: RigEmotionId = emote.defaultEmotion;
  for (const kf of emote.keyframes) if (kf.t <= 0.0001 && kf.emotion) em = kf.emotion;
  return em;
}

function getInitialEmotePaw(emote: EmoteDef | null | undefined, side: 'pawL' | 'pawR'): PawGestureId {
  if (!emote) return 'rest';
  let paw: PawGestureId = 'rest';
  for (const kf of emote.keyframes) {
    const p = kf[side];
    if (kf.t <= 0.0001 && p) paw = p;
  }
  return paw;
}

function getInitialReactionPaw(type: RigReactionType | null | undefined, side: 'pawL' | 'pawR'): PawGestureId {
  switch (type) {
    case 'throw': case 'pain': case 'joy': case 'ecstatic': case 'dizzy_joy':
      return 'wave';
    case 'powerup':
      return side === 'pawL' ? 'fist' : 'wave';
    case 'entrance':
      return side === 'pawL' ? 'rest' : 'wave';
    case 'parry': case 'perfect_parry':
      return side === 'pawL' ? 'guard' : 'fist';
    case 'block': return 'guard';
    case 'mistake': return 'cheek';
    case 'heal':
      return side === 'pawL' ? 'clap' : 'wave';
    case 'pet':
      return side === 'pawL' ? 'clap' : 'cheek';
    case 'cool': case 'confident':
      return side === 'pawL' ? 'rest' : 'point';
    case 'relief':
      return side === 'pawL' ? 'rest' : 'cheek';
    case 'hint':
      return side === 'pawL' ? 'rest' : 'point';
    case 'silly':
      return side === 'pawL' ? 'wave' : 'cheek';
    default: return 'rest';
  }
}

const OPAQUE_EYEWEAR_IDS = new Set(['cool_shades', 'sunbeam_shades', 'starburst_shades', 'pixel_shades', 'cyber_visor']);

function resolveRigParts(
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

type ResolvedRigParts = ReturnType<typeof resolveRigParts>;

function computeStageTransform(
  character: SkeletalRigRendererProps['character'],
  closeup: 'full' | 'face',
  size: number,
  restingFacing: RigRestingFacing = 'front'
): ViewStyle {
  const hasScale = Math.abs(character.bodyScale.x - 1) > 0.005 || Math.abs(character.bodyScale.y - 1) > 0.005;
  if (closeup === 'face') {
    const { cx, cy, scale } = character.faceCrop;
    const tx = (0.5 - (cx > 1 ? cx / 100 : cx)) * size * scale;
    const ty = (0.5 - (cy > 1 ? cy / 100 : cy)) * size * scale;
    return {
      transform: hasScale
        ? [{ translateX: tx }, { translateY: ty }, { scale }, { scaleX: character.bodyScale.x }, { scaleY: character.bodyScale.y }]
        : [{ translateX: tx }, { translateY: ty }, { scale }],
    };
  }
  if (restingFacing === 'right') {
    // Foot-anchored 1.10x framing scale lifted slightly onto wooden floor planks so die-cut lip & shadow clear bottom rail
    const unitPx = size / 100;
    const footOy = (90.0 - 50) * unitPx;
    const floorLiftY = -3.0 * unitPx;
    return {
      transform: [
        { translateY: footOy + floorLiftY },
        { scaleX: character.bodyScale.x * 1.1 },
        { scaleY: character.bodyScale.y * 1.1 },
        { translateY: -footOy },
      ],
    };
  }
  return hasScale ? { transform: [{ scaleX: character.bodyScale.x }, { scaleY: character.bodyScale.y }] } : {};
}

interface StaticRestingStyles {
  bodyYaw: ViewStyle;
  torsoFrontBelt: ViewStyle;
  torsoFrontOverlay: ViewStyle;
  cape: ViewStyle;
  head: ViewStyle;
  earBack: ViewStyle;
  earFront: ViewStyle;
  hat: ViewStyle;
  facePlane: ViewStyle;
  snoutParallax: ViewStyle;
  foreheadGauze: ViewStyle;
  eyewear: ViewStyle;
}

const RESTING_RIGHT_BODY_YAW = 0.20;
const RESTING_RIGHT_HEAD_YAW = 0.28;
const RESTING_RIGHT_BODY_YAW_SIN = Math.sin(RESTING_RIGHT_BODY_YAW * (Math.PI / 2));

function computeStaticRestingStyles(
  restingFacing: RigRestingFacing,
  sockets: CharacterSockets,
  pivots: ReturnType<typeof resolveBonePivots>,
  unit: number
): StaticRestingStyles | undefined {
  if (restingFacing !== 'right') return undefined;
  const theta = RESTING_RIGHT_HEAD_YAW * (Math.PI / 2);
  const yawSin = Math.sin(theta);
  const yawCos = Math.cos(theta);
  const byTheta = RESTING_RIGHT_BODY_YAW * (Math.PI / 2);
  const bySin = Math.sin(byTheta);
  const byCos = Math.cos(byTheta);

  const absYawCos = Math.abs(yawCos);
  const profileTighten = 1 - absYawCos;
  const s2 = yawSin * yawSin;
  const faceTx = yawSin * (8.5 + 4.5 * s2);
  const faceScaleX = Math.max(0.34, Math.pow(yawCos, 0.58));

  const headOx = (pivots.head.x - 50) * unit, headOy = (pivots.head.y - 50) * unit;
  const earBOx = (pivots.earBack.x - 50) * unit, earBOy = (pivots.earBack.y - 50) * unit;
  const earFOx = (pivots.earFront.x - 50) * unit, earFOy = (pivots.earFront.y - 50) * unit;
  const hatOx = (sockets.hat.x - 50) * unit, hatOy = (sockets.hat.y - 50) * unit;
  const faceOx = (sockets.eyes.x - 50) * unit, faceOy = (sockets.eyes.y + 3 - 50) * unit;
  const eyesOx = (sockets.eyes.x - 50) * unit, eyesOy = (sockets.eyes.y - 50) * unit;

  return {
    bodyYaw: { transform: [{ translateX: bySin * 1.35 * unit }] },
    torsoFrontBelt: {
      transform: [{ translateX: bySin * 10.2 * unit }, { scaleX: Math.max(0.32, Math.pow(byCos, 0.58)) }],
    },
    torsoFrontOverlay: {
      transform: [{ translateX: bySin * 3.8 * unit }, { scaleX: 0.88 + 0.12 * byCos }],
    },
    cape: { transform: [{ translateX: -bySin * 3.5 * unit }] },
    head: {
      transform: [
        { translateX: yawSin * 1.45 * unit + headOx }, { translateY: headOy },
        { scaleX: 0.94 + 0.06 * absYawCos },
        { translateX: -headOx }, { translateY: -headOy },
      ],
    },
    earBack: {
      transform: [
        { translateX: profileTighten * 2.6 * unit + earBOx }, { translateY: earBOy },
        { scaleX: Math.max(0.76, 0.78 + 0.22 * absYawCos + yawSin * 0.08) },
        { translateX: -earBOx }, { translateY: -earBOy },
      ],
    },
    earFront: {
      transform: [
        { translateX: (-profileTighten * 2.6 - yawSin * 2.4) * unit + earFOx }, { translateY: earFOy },
        { scaleX: Math.max(0.76, 0.78 + 0.22 * absYawCos - yawSin * 0.05) },
        { translateX: -earFOx }, { translateY: -earFOy },
      ],
    },
    hat: {
      transform: [
        { translateX: yawSin * 3.8 * unit + hatOx }, { translateY: hatOy },
        { rotate: `${yawSin * 4.5}deg` },
        { translateX: -hatOx }, { translateY: -hatOy },
      ],
    },
    facePlane: {
      transform: [
        { translateX: faceTx * unit + faceOx }, { translateY: faceOy },
        { scaleX: faceScaleX },
        { translateX: -faceOx }, { translateY: -faceOy },
      ],
    },
    snoutParallax: {
      transform: [{ translateX: (faceTx + yawSin * 1.1) * unit }, { scaleX: faceScaleX }],
    },
    foreheadGauze: {
      transform: [{ translateX: yawSin * 2.8 * unit }, { scaleX: 0.8 + 0.2 * Math.pow(Math.max(0, yawCos), 1.4) }],
    },
    eyewear: {
      transform: [
        { translateX: faceTx * unit + eyesOx }, { translateY: eyesOy },
        { scaleX: faceScaleX },
        { translateX: -eyesOx }, { translateY: -eyesOy },
      ],
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Unified Anatomical Layer Tree (Zero Extra Animated.Views in Static Mode)   */
/* -------------------------------------------------------------------------- */

const BoneWrap: React.FC<{ anim?: ViewStyle; children: React.ReactNode }> = ({ anim, children }) =>
  anim ? <Animated.View style={[StyleSheet.absoluteFill, anim]}>{children}</Animated.View> : <>{children}</>;

interface LiveArmPairProps {
  spec: LiveArmSpec;
  armBuf?: SharedValue<number[]>;
  frameTick?: SharedValue<number>;
  staticArmBuf: readonly number[] | null;
  palette: CharacterPalette;
  silhouette: boolean;
  uid: string;
  pass: 'under' | 'fill' | 'detail' | 'paperRim';
  suppressRightFingers: boolean;
  inkScale: number;
  rimColor?: string;
  rimExpand?: number;
}

const LiveArmPair: React.FC<LiveArmPairProps> = memo(function LiveArmPair({
  spec, armBuf, frameTick, staticArmBuf, palette, silhouette, uid, pass, suppressRightFingers,
  inkScale, rimColor, rimExpand,
}) {
  return (
    <>
      <LiveArmLayer
        side={-1} spec={spec} armBuf={armBuf} frameTick={frameTick} palette={palette} silhouette={silhouette}
        uid={uid} staticArmBuf={staticArmBuf} pass={pass} inkScale={inkScale} rimColor={rimColor} rimExpand={rimExpand}
      />
      <LiveArmLayer
        side={1} spec={spec} armBuf={armBuf} frameTick={frameTick} palette={palette} silhouette={silhouette}
        uid={uid} staticArmBuf={staticArmBuf} pass={pass} suppressFingers={suppressRightFingers}
        inkScale={inkScale} rimColor={rimColor} rimExpand={rimExpand}
      />
    </>
  );
});

/* -------------------------------------------------------------------------- */
/* Optional Animated Sub-Layer Wrappers (Zero Unused Worklets When Unmounted) */
/* -------------------------------------------------------------------------- */

interface LiveRigAnimCtx {
  boneBuf: SharedValue<number[]>;
  frondBuf: SharedValue<number[]>;
  armBuf: SharedValue<number[]>;
  faceBuf: SharedValue<number[]>;
  volBuf: SharedValue<number[]>;
  vfxBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  vfxTick: SharedValue<number>;
  armTick: SharedValue<number>;
  lightweight: boolean;
  shouldRunLiveLoop: boolean;
  shouldLightweightBreathe: boolean;
  lightweightBreath: SharedValue<number>;
  lightweightBreathAmp: number;
  mouthSocket: { x: number; y: number };
  battleWearLayout: RigBattleWearLayout;
  battleWear: RigBattleWearAnimState;
  hasCustomTailBackCenter: boolean;
  pivots: ReturnType<typeof resolveBonePivots>;
  staticBones: Partial<Record<RigBoneName, { tx: number; ty: number; rot: number; scaleX: number; scaleY: number }>> | null;
  rc: ReactionChannels;
  hatItem: CosmeticItemDef | null;
  propItem: CosmeticItemDef | null;
}

const AnimatedBoneWrap: React.FC<{
  liveCtx?: LiveRigAnimCtx;
  bone: RigBoneName;
  pivot: Point2D;
  unit: number;
  reactTx?: SharedValue<number>;
  reactTy?: SharedValue<number>;
  reactRot?: SharedValue<number>;
  reactScaleY?: SharedValue<number>;
  children: React.ReactNode;
}> = ({ liveCtx, bone, pivot, unit, reactTx, reactTy, reactRot, reactScaleY, children }) => {
  if (!liveCtx) return <>{children}</>;
  return (
    <AnimatedBoneWrapInner
      boneBuf={liveCtx.boneBuf}
      frameTick={liveCtx.frameTick}
      bone={bone}
      pivot={pivot}
      unit={unit}
      reactTx={reactTx}
      reactTy={reactTy}
      reactRot={reactRot}
      reactScaleY={reactScaleY}
      staticBone={liveCtx.staticBones?.[bone]}
    >
      {children}
    </AnimatedBoneWrapInner>
  );
};

const AnimatedBoneWrapInner: React.FC<{
  boneBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  bone: RigBoneName;
  pivot: Point2D;
  unit: number;
  reactTx?: SharedValue<number>;
  reactTy?: SharedValue<number>;
  reactRot?: SharedValue<number>;
  reactScaleY?: SharedValue<number>;
  staticBone?: { tx: number; ty: number; rot: number; scaleX: number; scaleY: number };
  children: React.ReactNode;
}> = ({ boneBuf, frameTick, bone, pivot, unit, reactTx, reactTy, reactRot, reactScaleY, staticBone, children }) => {
  const style = useBoneStyle(boneBuf, frameTick, bone, pivot, unit, reactTx, reactTy, reactRot, reactScaleY, staticBone);
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
};

const GroundShadowSvg: React.FC<{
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

const AnimatedGroundShadow: React.FC<{
  liveCtx: LiveRigAnimCtx;
  unit: number;
  shadowCore: string;
  shadowHalo: string;
  widthScale: number;
  testID?: string;
}> = memo(function AnimatedGroundShadow({ liveCtx, unit, shadowCore, shadowHalo, widthScale, testID }) {
  const shadowAnchorY = (92.6 - 50) * unit;
  const staticHips = liveCtx.staticBones?.hips;
  const hasStaticHips = staticHips !== undefined;
  const staticHipsTx = staticHips?.tx ?? 0;
  const staticHipsTy = staticHips?.ty ?? 0;
  const staticHipsSx = staticHips?.scaleX ?? 1;
  const { boneBuf, frameTick, lightweight, shouldLightweightBreathe, lightweightBreath, lightweightBreathAmp, rc } = liveCtx;
  const shadowStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    if (lightweight) {
      const sy = shouldLightweightBreathe ? 1 + lightweightBreath.value * lightweightBreathAmp : 1;
      return { opacity: 0.96, transform: [{ translateY: shadowAnchorY }, { scaleX: 1 / sy }, { scaleY: 1 }, { translateY: -shadowAnchorY }] };
    }
    const buf = boneBuf.value;
    const tx = (hasStaticHips ? staticHipsTx : buf[0]) + rc.hipsTx.value;
    const ty = (hasStaticHips ? staticHipsTy : buf[1]) + rc.hipsTy.value;
    const reactSy = rc.hipsScaleY.value;
    const hipsSx = (hasStaticHips ? staticHipsSx : buf[3]) * (reactSy !== 1 ? 1 / clampWorklet(reactSy, 0.68, 1.35) : 1);
    return {
      opacity: clampWorklet(0.96 + ty * 0.025, 0.36, 1.0),
      transform: [
        { translateX: tx * unit }, { translateY: shadowAnchorY },
        { scaleX: hipsSx * clampWorklet(1 + ty * 0.024, 0.64, 1.18) },
        { scaleY: clampWorklet(1 + ty * 0.018, 0.68, 1.14) },
        { translateY: -shadowAnchorY },
      ],
    };
  });
  return (
    <Animated.View testID={testID} style={[StyleSheet.absoluteFill, shadowStyle]}>
      <GroundShadowSvg shadowCore={shadowCore} shadowHalo={shadowHalo} widthScale={widthScale} />
    </Animated.View>
  );
});

const AnimatedWhiskerWrap: React.FC<{
  liveCtx?: LiveRigAnimCtx;
  side: 'left' | 'right';
  children: React.ReactNode;
}> = ({ liveCtx, side, children }) => {
  if (!liveCtx) return <>{children}</>;
  return <AnimatedWhiskerWrapInner frameTick={liveCtx.frameTick} volBuf={liveCtx.volBuf} side={side}>{children}</AnimatedWhiskerWrapInner>;
};

const AnimatedWhiskerWrapInner: React.FC<{
  frameTick: SharedValue<number>;
  volBuf: SharedValue<number[]>;
  side: 'left' | 'right';
  children: React.ReactNode;
}> = ({ frameTick, volBuf, side, children }) => {
  const isRight = side === 'right';
  const style = useAnimatedStyle(() => {
    if (frameTick.value < 0 || volBuf.value[4] > 0.5) return { opacity: 0 };
    const c = clampWorklet((0.88 + (isRight ? -volBuf.value[0] : volBuf.value[0])) / 0.26, 0, 1);
    return { opacity: c * c * (3 - 2 * c) };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
};

const AnimatedForeheadGauzeWrap: React.FC<{
  frameTick: SharedValue<number>;
  volBuf: SharedValue<number[]>;
  faceBuf: SharedValue<number[]>;
  unit: number;
  children: React.ReactNode;
}> = ({ frameTick, volBuf, faceBuf, unit, children }) => {
  const style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = volBuf.value;
    const f = faceBuf.value;
    const yawCos = v[1] > 0 ? v[1] : 0;
    return {
      opacity: v[4] > 0.5 ? 0 : 1,
      transform: [
        { translateX: v[0] * 2.8 * unit },
        { translateY: f[FACE_BUF.faceTy] * 0.55 * unit },
        { scaleX: 0.8 + 0.2 * Math.pow(yawCos, 1.4) },
      ],
    };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
};

const AnimatedBeakLayer: React.FC<{
  liveCtx?: LiveRigAnimCtx;
  unit: number;
  silhouette: boolean;
  beakLower: { shapes: readonly RigShapeSpec[]; customNode: React.ReactNode | null };
  beakUpper: { shapes: readonly RigShapeSpec[]; customNode: React.ReactNode | null };
  svgBase: { palette: CharacterPalette; silhouette: boolean; uid: string; inkScale: number };
}> = ({ liveCtx, unit, silhouette, beakLower, beakUpper, svgBase }) => {
  if (!liveCtx) {
    return (
      <>
        {beakLower.shapes.length > 0 && <RigSvgLayer shapes={beakLower.shapes} extraNode={beakLower.customNode} {...svgBase} layerTag="beakl" />}
        {beakUpper.shapes.length > 0 && <RigSvgLayer shapes={beakUpper.shapes} extraNode={beakUpper.customNode} {...svgBase} layerTag="beaku" />}
      </>
    );
  }
  return <AnimatedBeakLayerInner liveCtx={liveCtx} unit={unit} silhouette={silhouette} beakLower={beakLower} beakUpper={beakUpper} svgBase={svgBase} />;
};

const AnimatedBeakLayerInner: React.FC<{
  liveCtx: LiveRigAnimCtx;
  unit: number;
  silhouette: boolean;
  beakLower: { shapes: readonly RigShapeSpec[]; customNode: React.ReactNode | null };
  beakUpper: { shapes: readonly RigShapeSpec[]; customNode: React.ReactNode | null };
  svgBase: { palette: CharacterPalette; silhouette: boolean; uid: string; inkScale: number };
}> = ({ liveCtx, unit, silhouette, beakLower, beakUpper, svgBase }) => {
  const { frameTick, faceBuf, mouthSocket } = liveCtx;
  const beakOx = (mouthSocket.x - 50) * unit, beakOy = (mouthSocket.y - 50) * unit;
  const beakUpperStyle = useAnimatedStyle(() =>
    frameTick.value < 0 ? { opacity: 0 } : { transform: [{ translateX: beakOx }, { translateY: -faceBuf.value[FACE_BUF.mouthOpen] * 1.15 * unit + beakOy }, { translateX: -beakOx }, { translateY: -beakOy }] }
  );
  const beakLowerStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const open = faceBuf.value[FACE_BUF.mouthOpen];
    return { transform: [{ translateX: beakOx }, { translateY: open * 2.1 * unit + beakOy }, { scaleY: 1 + open * 0.14 }, { translateX: -beakOx }, { translateY: -beakOy }] };
  });
  const beakCavityStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const open = faceBuf.value[FACE_BUF.mouthOpen];
    return {
      opacity: open > 0.08 ? Math.min(1, (open - 0.08) * 5) : 0,
      transform: [{ translateX: beakOx }, { translateY: open * 0.55 * unit + beakOy }, { scaleX: 0.84 + open * 0.2 }, { scaleY: 0.2 + open * 0.96 }, { translateX: -beakOx }, { translateY: -beakOy }],
    };
  });
  return (
    <>
      {!silhouette && (
        <Animated.View style={[StyleSheet.absoluteFill, beakCavityStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <Ellipse cx={mouthSocket.x} cy={mouthSocket.y + 0.65} rx={6.35} ry={3.2} fill="#A54346" stroke={MOCHI_INK} strokeWidth={2.05} />
            <Ellipse cx={mouthSocket.x} cy={mouthSocket.y + 1.9} rx={3.1} ry={1.45} fill="#E4888A" />
          </Svg>
        </Animated.View>
      )}
      {beakLower.shapes.length > 0 && (
        <Animated.View style={[StyleSheet.absoluteFill, beakLowerStyle]}>
          <RigSvgLayer shapes={beakLower.shapes} extraNode={beakLower.customNode} {...svgBase} layerTag="beakl" />
        </Animated.View>
      )}
      {beakUpper.shapes.length > 0 && (
        <Animated.View style={[StyleSheet.absoluteFill, beakUpperStyle]}>
          <RigSvgLayer shapes={beakUpper.shapes} extraNode={beakUpper.customNode} {...svgBase} layerTag="beaku" />
        </Animated.View>
      )}
    </>
  );
};

const AnimatedEyewearLayer: React.FC<{
  liveCtx?: LiveRigAnimCtx;
  sockets: CharacterSockets;
  unit: number;
  silhouette: boolean;
  eyewearShapes: readonly RigShapeSpec[];
  eyewearAnimatedShapes: readonly RigShapeSpec[];
  svgBase: { palette: CharacterPalette; silhouette: boolean; uid: string; inkScale: number };
  staticStyle?: ViewStyle;
}> = ({ liveCtx, sockets, unit, silhouette, eyewearShapes, eyewearAnimatedShapes, svgBase, staticStyle }) => {
  if (!liveCtx) {
    return (
      <BoneWrap anim={staticStyle}>
        <RigSvgLayer shapes={eyewearShapes} {...svgBase} layerTag="eye" />
      </BoneWrap>
    );
  }
  return (
    <AnimatedEyewearLayerInner
      liveCtx={liveCtx}
      sockets={sockets}
      unit={unit}
      silhouette={silhouette}
      eyewearShapes={eyewearShapes}
      eyewearAnimatedShapes={eyewearAnimatedShapes}
      svgBase={svgBase}
    />
  );
};

const AnimatedEyewearLayerInner: React.FC<{
  liveCtx: LiveRigAnimCtx;
  sockets: CharacterSockets;
  unit: number;
  silhouette: boolean;
  eyewearShapes: readonly RigShapeSpec[];
  eyewearAnimatedShapes: readonly RigShapeSpec[];
  svgBase: { palette: CharacterPalette; silhouette: boolean; uid: string; inkScale: number };
}> = ({ liveCtx, sockets, unit, silhouette, eyewearShapes, eyewearAnimatedShapes, svgBase }) => {
  const { frameTick, faceBuf, volBuf } = liveCtx;
  const eyesOx = (sockets.eyes.x - 50) * unit, eyesOy = (sockets.eyes.y - 50) * unit;
  // Lock eyewear parallax directly to FaceRig's faceTx/faceTy/faceScaleX so frames track eyes tightly at 3/4 yaw
  const eyewearParallaxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const v = volBuf.value;
    const f = faceBuf.value;
    const peek = v[5] <= 1.5 ? v[5] * 3.8 : v[5];
    return {
      opacity: v[4] > 0.5 ? 0 : 1,
      transform: [
        { translateX: f[FACE_BUF.faceTx] * unit + eyesOx },
        { translateY: (f[FACE_BUF.faceTy] + peek) * unit + eyesOy },
        { rotate: `${peek * 1.3}deg` },
        { scaleX: f[FACE_BUF.faceScaleX] },
        { translateX: -eyesOx },
        { translateY: -eyesOy },
      ],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, eyewearParallaxStyle]}>
      <RigSvgLayer shapes={eyewearShapes} {...svgBase} layerTag="eye" />
      {!silhouette && eyewearAnimatedShapes.length > 0 && (
        <AnimatedLensGlint frameTick={frameTick} volBuf={volBuf} unit={unit}>
          <RigSvgLayer shapes={eyewearAnimatedShapes} palette={svgBase.palette} silhouette={false} uid={svgBase.uid} inkScale={svgBase.inkScale} layerTag="eyeg" />
        </AnimatedLensGlint>
      )}
    </Animated.View>
  );
};

const AnimatedLensGlint: React.FC<{
  frameTick: SharedValue<number>;
  volBuf: SharedValue<number[]>;
  unit: number;
  children: React.ReactNode;
}> = ({ frameTick, volBuf, unit, children }) => {
  const lensGlintStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const g = volBuf.value[7];
    if (g >= 0.99) return { opacity: 0, transform: [{ translateX: -12 * unit }] };
    const ge = 1 - (1 - g) * (1 - g);
    return { opacity: Math.sin(Math.PI * g) * 0.75, transform: [{ translateX: (-10 + ge * 20) * unit }] };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, lensGlintStyle]}>{children}</Animated.View>;
};

const AnimatedHatExtraWrap: React.FC<{
  liveCtx?: LiveRigAnimCtx;
  sockets: CharacterSockets;
  unit: number;
  children: React.ReactNode;
}> = ({ liveCtx, sockets, unit, children }) => {
  if (!liveCtx) return <>{children}</>;
  return <AnimatedHatExtraWrapInner liveCtx={liveCtx} sockets={sockets} unit={unit}>{children}</AnimatedHatExtraWrapInner>;
};

const AnimatedHatExtraWrapInner: React.FC<{
  liveCtx: LiveRigAnimCtx;
  sockets: CharacterSockets;
  unit: number;
  children: React.ReactNode;
}> = ({ liveCtx, sockets, unit, children }) => {
  const { frameTick, volBuf, hatItem } = liveCtx;
  const hatAnimAnchor = useMemo(
    () => (hatItem?.animatedAnchor ? hatItem.animatedAnchor(sockets) : { x: sockets.hat.x, y: sockets.hat.y - 11.4 }),
    [hatItem, sockets]
  );
  const propHubOx = (hatAnimAnchor.x - 50) * unit, propHubOy = (hatAnimAnchor.y - 50) * unit;
  const hatAnimatedMode = hatItem?.animatedMode ?? 'spin_propeller';
  const hatAnimatedStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    if (hatAnimatedMode === 'bob_float') return { transform: [{ translateY: Math.sin(volBuf.value[8] ?? 0) * 1.8 * unit }] };
    const rad = volBuf.value[6];
    const sx = Math.cos(rad), absSx = Math.abs(sx);
    return {
      transform: [
        { translateX: propHubOx }, { translateY: propHubOy }, { rotate: `${Math.sin(rad) * 4.5}deg` },
        { scaleX: sx < 0 ? -(0.16 + 0.84 * absSx) : 0.16 + 0.84 * absSx }, { scaleY: 0.68 + 0.32 * absSx },
        { translateX: -propHubOx }, { translateY: -propHubOy },
      ],
    };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, hatAnimatedStyle]}>{children}</Animated.View>;
};

interface OptionalBoneStyles {
  hat?: ViewStyle;
  cape?: ViewStyle;
  neck?: ViewStyle;
  prop?: ViewStyle;
  fronds?: readonly (ViewStyle | undefined)[];
}

const HatStyleScope: React.FC<{
  liveCtx: LiveRigAnimCtx;
  pivot: Point2D;
  unit: number;
  render: (hatStyle: ViewStyle) => React.ReactNode;
}> = ({ liveCtx, pivot, unit, render }) => {
  const hatStyle = useBoneStyle(
    liveCtx.boneBuf, liveCtx.frameTick, 'hatBounce', pivot, unit,
    undefined, liveCtx.rc.hatTy, liveCtx.rc.hatRot, undefined, liveCtx.staticBones?.hatBounce
  );
  return <>{render(hatStyle)}</>;
};

const CapeStyleScope: React.FC<{
  liveCtx: LiveRigAnimCtx;
  pivot: Point2D;
  unit: number;
  render: (capeStyle: ViewStyle) => React.ReactNode;
}> = ({ liveCtx, pivot, unit, render }) => {
  const capeStyle = useBoneStyle(
    liveCtx.boneBuf, liveCtx.frameTick, 'capeSway', pivot, unit,
    undefined, undefined, liveCtx.rc.capeRot, undefined, liveCtx.staticBones?.capeSway
  );
  return <>{render(capeStyle)}</>;
};

const NeckStyleScope: React.FC<{
  liveCtx: LiveRigAnimCtx;
  pivot: Point2D;
  unit: number;
  render: (neckStyle: ViewStyle) => React.ReactNode;
}> = ({ liveCtx, pivot, unit, render }) => {
  const neckStyle = useBoneStyle(
    liveCtx.boneBuf, liveCtx.frameTick, 'neckSway', pivot, unit,
    undefined, undefined, liveCtx.rc.neckRot, undefined, liveCtx.staticBones?.neckSway
  );
  return <>{render(neckStyle)}</>;
};

const LivePropStyleScope: React.FC<{
  liveCtx: LiveRigAnimCtx;
  staticArmBuf: readonly number[] | null;
  sockets: CharacterSockets;
  unit: number;
  render: (propStyle: ViewStyle) => React.ReactNode;
}> = ({ liveCtx, staticArmBuf, sockets, unit, render }) => {
  const { armTick, armBuf, propItem } = liveCtx;
  const handRAngle = sockets.handR.angle ?? 12;
  const isGloveProp = propItem?.id === 'foam_finger';
  const livePropStyle = useAnimatedStyle(() =>
    armTick.value < 0
      ? { opacity: 0 }
      : buildPropTransform(staticArmBuf ?? armBuf.value, sockets.handR.x, sockets.handR.y, handRAngle, isGloveProp, unit)
  );
  return <>{render(livePropStyle)}</>;
};

const FrondsStyleScope: React.FC<{
  liveCtx: LiveRigAnimCtx;
  frondsBack: readonly RigFrondSpec[];
  frondsFront: readonly RigFrondSpec[];
  fallbackBack: Point2D;
  fallbackFront: Point2D;
  unit: number;
  render: (frondStyles: readonly ViewStyle[]) => React.ReactNode;
}> = ({ liveCtx, frondsBack, frondsFront, fallbackBack, fallbackFront, unit, render }) => {
  const f0 = useFrondStyle(liveCtx.frondBuf, liveCtx.volBuf, liveCtx.frameTick, 0, -1, true, frondsBack[0]?.pivot ?? fallbackBack, unit);
  const f1 = useFrondStyle(liveCtx.frondBuf, liveCtx.volBuf, liveCtx.frameTick, 1, -1, false, frondsBack[1]?.pivot ?? fallbackBack, unit);
  const f2 = useFrondStyle(liveCtx.frondBuf, liveCtx.volBuf, liveCtx.frameTick, 2, -1, false, frondsBack[2]?.pivot ?? fallbackBack, unit);
  const f3 = useFrondStyle(liveCtx.frondBuf, liveCtx.volBuf, liveCtx.frameTick, 3, 1, true, frondsFront[0]?.pivot ?? fallbackFront, unit);
  const f4 = useFrondStyle(liveCtx.frondBuf, liveCtx.volBuf, liveCtx.frameTick, 4, 1, false, frondsFront[1]?.pivot ?? fallbackFront, unit);
  const f5 = useFrondStyle(liveCtx.frondBuf, liveCtx.volBuf, liveCtx.frameTick, 5, 1, false, frondsFront[2]?.pivot ?? fallbackFront, unit);
  return <>{render([f0, f1, f2, f3, f4, f5])}</>;
};

const AnimatedTailBackCenterWrap: React.FC<{
  liveCtx: LiveRigAnimCtx;
  unit: number;
  children: React.ReactNode;
}> = ({ liveCtx, unit, children }) => {
  const { frameTick, volBuf } = liveCtx;
  const tailBackOy = (82 - 50) * unit;
  const style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const byTheta = volBuf.value[3] * (Math.PI / 2);
    if (Math.cos(byTheta) > 0.14) return { opacity: 0 };
    const u = Math.sin(byTheta), absU = Math.abs(u);
    if (absU >= 0.22) return { opacity: 0 };
    return {
      opacity: 1,
      transform: [
        { translateX: -u * 14.0 * unit }, { translateY: tailBackOy }, { rotate: `${-u * 26}deg` },
        { scaleX: 0.94 + 0.08 * (1 - absU) }, { scaleY: 0.96 + 0.06 * (1 - absU) }, { translateY: -tailBackOy },
      ],
    };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
};

interface AnimatedLayerStyles {
  hips: ViewStyle;
  legBack: ViewStyle;
  legFront: ViewStyle;
  torso: ViewStyle;
  tail: ViewStyle;
  tailBackView: ViewStyle;
  head: ViewStyle;
  earBack: ViewStyle;
  earFront: ViewStyle;
  bodyYaw: ViewStyle;
  torsoFrontOverlay: ViewStyle;
  headFrontVis: ViewStyle;
  headBackVis: ViewStyle;
  torsoFrontVis: ViewStyle;
  torsoFrontBelt: ViewStyle;
  torsoBackVis: ViewStyle;
  earInnerVis: ViewStyle;
  snoutParallax: ViewStyle;
}

interface RigLayerTreeProps {
  character: SkeletalRigRendererProps['character'];
  palette: CharacterPalette;
  resolvedParts: ResolvedRigParts;
  resolvedEmotion: RigEmotionId;
  resolvedEyeStyle: ReturnType<typeof resolveEyeStyle>;
  healthState: NonNullable<SkeletalRigRendererProps['healthState']>;
  size: number;
  unit: number;
  isCompact: boolean;
  closeup: 'full' | 'face';
  silhouette: boolean;
  showShadow: boolean;
  shadowTestID?: string;
  shadowCore: string;
  shadowHalo: string;
  shadowWidthScale: number;
  paperRim: boolean;
  paperRimWidth: number;
  inkScale: number;
  boilStyles?: BoilStylePair;
  staticResting?: StaticRestingStyles;
  blinkStageOverride?: 0 | 1 | 2;
  testID?: string;
  uid: string;
  stageTransform: ViewStyle;
  hasPropEquipped: boolean;
  liveArmSpec: LiveArmSpec | null;
  staticArmBuf: readonly number[] | null;
  staticPropStyle?: ViewStyle;
  /** Optional animated styles bundle (omitted in static/lightweight modes -> zero Animated.View overhead!) */
  anim?: AnimatedLayerStyles;
  /** Lightweight-only GPU breathing style overrides */
  lightweightHipsStyle?: ViewStyle;
  lightweightShadowStyle?: ViewStyle;
  /** Live buffers & animated battle-wear (only present in Animated mode) */
  liveCtx?: LiveRigAnimCtx;
}

const RigLayerTreeBody: React.FC<RigLayerTreeProps & { optStyles: OptionalBoneStyles }> = memo(function RigLayerTreeBody({
  character, palette, resolvedParts, resolvedEmotion, resolvedEyeStyle, healthState, size, unit, isCompact,
  closeup, silhouette, showShadow, shadowTestID, shadowCore, shadowHalo, shadowWidthScale, paperRim,
  paperRimWidth, inkScale, boilStyles, staticResting, blinkStageOverride, testID, uid, stageTransform,
  hasPropEquipped, liveArmSpec, staticArmBuf, staticPropStyle, anim, lightweightHipsStyle,
  lightweightShadowStyle, liveCtx, optStyles,
}) {
  const { sockets } = character;
  const frondsBack = character.parts.earFrondsBack;
  const frondsFront = character.parts.earFrondsFront;
  const hasFronds = Boolean(frondsBack && frondsBack.length > 0 && frondsFront && frondsFront.length > 0);
  const hasArticulatedBeak = Boolean(character.parts.beakUpper || character.parts.beakLower);
  const earMode = sockets.hat.earMode;
  const hipsStyle = anim?.hips ?? lightweightHipsStyle;
  const bodyYawWrapStyle = anim?.bodyYaw ?? staticResting?.bodyYaw;
  const torsoFrontBeltWrapStyle = anim?.torsoFrontBelt ?? staticResting?.torsoFrontBelt;
  const torsoFrontOverlayWrapStyle = anim?.torsoFrontOverlay ?? staticResting?.torsoFrontOverlay;
  const headWrapStyle = anim?.head ?? staticResting?.head;
  const earBackWrapStyle = anim?.earBack ?? staticResting?.earBack;
  const earFrontWrapStyle = anim?.earFront ?? staticResting?.earFront;
  const snoutWrapStyle = anim?.snoutParallax ?? staticResting?.snoutParallax;
  const hatWrapStyle = optStyles.hat ?? staticResting?.hat;
  const capeWrapStyle = optStyles.cape ?? staticResting?.cape;
  const neckWrapStyle = optStyles.neck;
  const propWrapStyle = optStyles.prop ?? staticPropStyle;

  const svgBase = { palette, silhouette, uid, inkScale };
  const torsoInkExpand = 2.28 * inkScale;
  const legInkExpand = 2.02 * inkScale;
  const effectivePaperRimWidth = paperRimWidth * (size <= 56 ? 0.84 : 1);
  const showPaperRim = paperRim && !silhouette && closeup !== 'face' && size > 32;

  const staticBattleWear = useMemo(
    () => (!liveCtx && !silhouette && healthState !== 'pristine' ? computeRigBattleWearLayout(sockets) : null),
    [liveCtx, silhouette, healthState, sockets]
  );
  const stScuffed = Boolean(staticBattleWear);
  const stBattered = stScuffed && (healthState === 'battered' || healthState === 'critical' || healthState === 'knocked_out');
  const stCritical = stScuffed && (healthState === 'critical' || healthState === 'knocked_out');
  const stSweat = stScuffed && (healthState === 'battered' || healthState === 'critical');
  const stKO = stScuffed && healthState === 'knocked_out';

  const renderEarSide = (
    fronds: readonly RigFrondSpec[] | undefined,
    frondOffset: number,
    baseShapes: readonly RigShapeSpec[],
    frontShapes: readonly RigShapeSpec[],
    customNode: React.ReactNode,
    wrapStyle: ViewStyle | undefined,
    tagPrefix: 'earb' | 'earf'
  ) => (
    <BoneWrap anim={wrapStyle}>
      {hasFronds && fronds ? (
        <>
          {fronds[0] && (
            <BoneWrap anim={optStyles.fronds?.[frondOffset]}>
              <BoilSvgLayer shapes={fronds[0].shapes} {...svgBase} layerTag={`${tagPrefix}0`} boilStyles={boilStyles} />
            </BoneWrap>
          )}
          {fronds[1] && (
            <BoneWrap anim={optStyles.fronds?.[frondOffset + 1]}>
              <BoilSvgLayer shapes={fronds[1].shapes} {...svgBase} layerTag={`${tagPrefix}1`} boilStyles={boilStyles} />
            </BoneWrap>
          )}
          {fronds[2] && (
            <BoneWrap anim={optStyles.fronds?.[frondOffset + 2]}>
              <BoilSvgLayer shapes={fronds[2].shapes} {...svgBase} layerTag={`${tagPrefix}2`} boilStyles={boilStyles} />
            </BoneWrap>
          )}
        </>
      ) : silhouette ? (
        <RigSvgLayer shapes={baseShapes} extraNode={customNode} {...svgBase} layerTag={tagPrefix} />
      ) : (
        <>
          <RigSvgLayer shapes={baseShapes} extraNode={customNode} {...svgBase} layerTag={tagPrefix} renderMode="fill" />
          {frontShapes.length > 0 && (
            <BoneWrap anim={anim?.earInnerVis}>
              <RigSvgLayer shapes={frontShapes} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag={`${tagPrefix}i`} />
            </BoneWrap>
          )}
          <BoilSvgLayer shapes={baseShapes} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag={`${tagPrefix}k`} renderMode="strokeOnly" boilStyles={boilStyles} />
        </>
      )}
    </BoneWrap>
  );

  const earBackLayer = renderEarSide(frondsBack, 0, resolvedParts.earBackBaseShapes, resolvedParts.earBackFrontShapes, resolvedParts.earBack.customNode, earBackWrapStyle, 'earb');
  const earFrontLayer = renderEarSide(frondsFront, 3, resolvedParts.earFrontBaseShapes, resolvedParts.earFrontFrontShapes, resolvedParts.earFront.customNode, earFrontWrapStyle, 'earf');
  const hatBackLayer = resolvedParts.hatBackShapes.length > 0 ? (
    <BoneWrap anim={hatWrapStyle}>
      <RigSvgLayer shapes={resolvedParts.hatBackShapes} {...svgBase} layerTag="hatb" taperedInk={!silhouette} />
    </BoneWrap>
  ) : null;
  const hatFrontLayer = resolvedParts.hatFrontShapes.length > 0 || resolvedParts.hatAnimatedShapes.length > 0 ? (
    <BoneWrap anim={hatWrapStyle}>
      {resolvedParts.hatFrontShapes.length > 0 && (
        <BoilSvgLayer shapes={resolvedParts.hatFrontShapes} {...svgBase} layerTag="hatf" boilStyles={boilStyles} />
      )}
      {resolvedParts.hatAnimatedShapes.length > 0 && (
        <AnimatedHatExtraWrap liveCtx={liveCtx} sockets={sockets} unit={unit}>
          <RigSvgLayer shapes={resolvedParts.hatAnimatedShapes} {...svgBase} layerTag="hata" />
        </AnimatedHatExtraWrap>
      )}
    </BoneWrap>
  ) : null;

  const armPairCommon = liveArmSpec
    ? { spec: liveArmSpec, armBuf: liveCtx?.armBuf, frameTick: liveCtx?.armTick, staticArmBuf, palette, silhouette, uid, suppressRightFingers: hasPropEquipped, inkScale }
    : null;
  const outwardFlippers = liveArmSpec ? (liveArmSpec.restBaseDeg ?? -14) >= 20 : false;
  const hasTorsoFrontFill = hasShapesForMode(resolvedParts.torsoBaseShapes, 'frontFill', silhouette);
  const hasTorsoBackFill = hasShapesForMode(resolvedParts.torsoBaseShapes, 'backFill', silhouette);
  const hasLegBackFrontFill = hasShapesForMode(resolvedParts.legBack.shapes, 'frontFill', silhouette);
  const hasLegBackBackFill = hasShapesForMode(resolvedParts.legBack.shapes, 'backFill', silhouette);
  const hasLegFrontFrontFill = hasShapesForMode(resolvedParts.legFront.shapes, 'frontFill', silhouette);
  const hasLegFrontBackFill = hasShapesForMode(resolvedParts.legFront.shapes, 'backFill', silhouette);

  // Global Pass-0 die-cut cardstock / kraft silhouette sub-pass (reuses exact existing animated styles -> 0 extra worklets!)
  const renderPaperRimSubpass = (rimColor: string, pfx: 'rk' | 'rw') => {
    const rimBase = {
      palette,
      silhouette: false,
      uid,
      inkScale,
      renderMode: 'paperRim' as const,
      rimColor,
      rimExpand: effectivePaperRimWidth,
    };
    const renderRimEar = (
      fronds: readonly RigFrondSpec[] | undefined,
      frondOffset: number,
      baseShapes: readonly RigShapeSpec[],
      wrapStyle: ViewStyle | undefined,
      tag: string
    ) => (
      <BoneWrap anim={wrapStyle}>
        {hasFronds && fronds ? (
          <>
            {fronds[0] && <BoneWrap anim={optStyles.fronds?.[frondOffset]}><RigSvgLayer shapes={fronds[0].shapes} {...rimBase} layerTag={`${tag}0`} /></BoneWrap>}
            {fronds[1] && <BoneWrap anim={optStyles.fronds?.[frondOffset + 1]}><RigSvgLayer shapes={fronds[1].shapes} {...rimBase} layerTag={`${tag}1`} /></BoneWrap>}
            {fronds[2] && <BoneWrap anim={optStyles.fronds?.[frondOffset + 2]}><RigSvgLayer shapes={fronds[2].shapes} {...rimBase} layerTag={`${tag}2`} /></BoneWrap>}
          </>
        ) : (
          <RigSvgLayer shapes={baseShapes} {...rimBase} layerTag={tag} />
        )}
      </BoneWrap>
    );

    return (
      <>
        {/* Legs */}
        <BoneWrap anim={anim?.legBack}>
          <RigSvgLayer shapes={resolvedParts.legBack.shapes} {...rimBase} inkExpandWidth={legInkExpand} layerTag={`${pfx}legb`} />
        </BoneWrap>
        <BoneWrap anim={anim?.legFront}>
          <RigSvgLayer shapes={resolvedParts.legFront.shapes} {...rimBase} inkExpandWidth={legInkExpand} layerTag={`${pfx}legf`} />
        </BoneWrap>

        {/* Hips -> Torso -> Cape / Tail / Arms / Torso / Outfit / Head / Ears / Hat / Prop */}
        <BoneWrap anim={hipsStyle}>
          <BoneWrap anim={anim?.torso}>
            {resolvedParts.capeBackShapes.length > 0 && (
              <BoneWrap anim={capeWrapStyle}>
                <RigSvgLayer shapes={resolvedParts.capeBackShapes} {...rimBase} layerTag={`${pfx}cape`} />
              </BoneWrap>
            )}
            <BoneWrap anim={anim?.tail}>
              <RigSvgLayer shapes={resolvedParts.tail.shapes} {...rimBase} layerTag={`${pfx}tail`} />
            </BoneWrap>
            {anim && resolvedParts.tailBack.shapes.length > 0 && (
              <BoneWrap anim={anim.tailBackView}>
                <RigSvgLayer shapes={resolvedParts.tailBack.shapes} {...rimBase} layerTag={`${pfx}tailbk`} />
              </BoneWrap>
            )}
            {armPairCommon && (
              <BoneWrap anim={bodyYawWrapStyle}>
                <LiveArmPair {...armPairCommon} pass="paperRim" rimColor={rimColor} rimExpand={effectivePaperRimWidth} />
              </BoneWrap>
            )}
            <BoneWrap anim={bodyYawWrapStyle}>
              <RigSvgLayer shapes={resolvedParts.torsoBaseShapes} {...rimBase} inkExpandWidth={torsoInkExpand} layerTag={`${pfx}torso`} />
            </BoneWrap>
            {resolvedParts.outfitTorsoShapes.length > 0 && (
              <BoneWrap anim={torsoFrontOverlayWrapStyle}>
                <RigSvgLayer shapes={resolvedParts.outfitTorsoShapes} {...rimBase} layerTag={`${pfx}outfit`} />
              </BoneWrap>
            )}
            {resolvedParts.neckOverlayShapes.length > 0 && (
              <BoneWrap anim={neckWrapStyle}>
                <BoneWrap anim={torsoFrontOverlayWrapStyle}>
                  <RigSvgLayer shapes={resolvedParts.neckOverlayShapes} {...rimBase} layerTag={`${pfx}neck`} />
                </BoneWrap>
              </BoneWrap>
            )}
            <BoneWrap anim={headWrapStyle}>
              {renderRimEar(frondsBack, 0, resolvedParts.earBackBaseShapes, earBackWrapStyle, `${pfx}earb`)}
              {renderRimEar(frondsFront, 3, resolvedParts.earFrontBaseShapes, earFrontWrapStyle, `${pfx}earf`)}
              {resolvedParts.hatBackShapes.length > 0 && (
                <BoneWrap anim={hatWrapStyle}>
                  <RigSvgLayer shapes={resolvedParts.hatBackShapes} {...rimBase} layerTag={`${pfx}hatb`} />
                </BoneWrap>
              )}
              {resolvedParts.hatFrontShapes.length > 0 && (
                <BoneWrap anim={hatWrapStyle}>
                  <RigSvgLayer shapes={resolvedParts.hatFrontShapes} {...rimBase} layerTag={`${pfx}hatf`} />
                </BoneWrap>
              )}
              {anim && liveCtx && (
                <BoneWrap anim={anim.headBackVis}>
                  <RigSvgLayer shapes={resolvedParts.headBack.shapes} {...rimBase} layerTag={`${pfx}headbk`} />
                </BoneWrap>
              )}
              <BoneWrap anim={anim?.headFrontVis}>
                <RigSvgLayer shapes={resolvedParts.headShapes} {...rimBase} layerTag={`${pfx}head`} />
              </BoneWrap>
              {resolvedParts.snoutOverlay.shapes.length > 0 && (
                <BoneWrap anim={snoutWrapStyle}>
                  <RigSvgLayer shapes={resolvedParts.snoutOverlay.shapes} {...rimBase} layerTag={`${pfx}snout`} />
                </BoneWrap>
              )}
              {hasArticulatedBeak && (
                <BoneWrap anim={snoutWrapStyle}>
                  {resolvedParts.beakLower.shapes.length > 0 && <RigSvgLayer shapes={resolvedParts.beakLower.shapes} {...rimBase} layerTag={`${pfx}beakl`} />}
                  {resolvedParts.beakUpper.shapes.length > 0 && <RigSvgLayer shapes={resolvedParts.beakUpper.shapes} {...rimBase} layerTag={`${pfx}beaku`} />}
                </BoneWrap>
              )}
            </BoneWrap>
            {!liveArmSpec && (
              <>
                <RigSvgLayer shapes={resolvedParts.armBackShapes} {...rimBase} layerTag={`${pfx}armb`} />
                {resolvedParts.forearmBack.shapes.length > 0 && <RigSvgLayer shapes={resolvedParts.forearmBack.shapes} {...rimBase} layerTag={`${pfx}foreb`} />}
                <RigSvgLayer shapes={resolvedParts.armFrontShapes} {...rimBase} layerTag={`${pfx}armf`} />
                {resolvedParts.forearmFront.shapes.length > 0 && <RigSvgLayer shapes={resolvedParts.forearmFront.shapes} {...rimBase} layerTag={`${pfx}foref`} />}
              </>
            )}
            {resolvedParts.propShapes.length > 0 && (
              <BoneWrap anim={liveArmSpec && liveCtx && anim ? bodyYawWrapStyle : undefined}>
                <BoneWrap anim={propWrapStyle}>
                  <RigSvgLayer shapes={resolvedParts.propShapes} {...rimBase} layerTag={`${pfx}prop`} />
                </BoneWrap>
              </BoneWrap>
            )}
          </BoneWrap>
        </BoneWrap>
      </>
    );
  };

  return (
    <View testID={testID} style={[styles.root, { width: size, height: size }, closeup === 'face' && styles.clipFace]} pointerEvents="none">
      {showShadow && closeup === 'full' && !silhouette && (
        liveCtx ? (
          <AnimatedGroundShadow liveCtx={liveCtx} unit={unit} shadowCore={shadowCore} shadowHalo={shadowHalo} widthScale={shadowWidthScale} testID={shadowTestID} />
        ) : lightweightShadowStyle ? (
          <Animated.View testID={shadowTestID} style={[StyleSheet.absoluteFill, lightweightShadowStyle]}>
            <GroundShadowSvg shadowCore={shadowCore} shadowHalo={shadowHalo} widthScale={shadowWidthScale} />
          </Animated.View>
        ) : (
          <View testID={shadowTestID} style={[StyleSheet.absoluteFill, { opacity: 0.96 }]}>
            <GroundShadowSvg shadowCore={shadowCore} shadowHalo={shadowHalo} widthScale={shadowWidthScale} />
          </View>
        )
      )}

      <View style={[StyleSheet.absoluteFill, stageTransform]}>
        {liveCtx && (
          <RigVfxLayer vfxBuf={liveCtx.vfxBuf} frameTick={liveCtx.vfxTick} unit={unit} silhouette={silhouette} lightweight={liveCtx.lightweight} active={liveCtx.shouldRunLiveLoop} layer="ground" />
        )}

        {/* PASS 0: Global Die-Cut Cardstock Silhouette (0a Kraft Thickness Edge -> 0b Crisp Cardstock) */}
        {showPaperRim && (
          <>
            <View
              style={[
                StyleSheet.absoluteFill,
                { transform: [{ translateX: 0.65 * unit }, { translateY: 1.05 * unit }] },
              ]}
              pointerEvents="none"
            >
              {renderPaperRimSubpass(DIE_CUT_KRAFT_EDGE, 'rk')}
            </View>
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              {renderPaperRimSubpass(DIE_CUT_CARDSTOCK, 'rw')}
            </View>
          </>
        )}

        {/* A. BACK HIPS: Back-Mounted Cape + Tail */}
        <BoneWrap anim={hipsStyle}>
          {resolvedParts.capeBackShapes.length > 0 && (
            <BoneWrap anim={anim?.torso}>
              <BoneWrap anim={capeWrapStyle}>
                <RigSvgLayer shapes={resolvedParts.capeBackShapes} {...svgBase} layerTag="cape" />
              </BoneWrap>
            </BoneWrap>
          )}
          <BoneWrap anim={anim?.torso}>
            <BoneWrap anim={anim?.tail}>
              <RigSvgLayer shapes={resolvedParts.tail.shapes} extraNode={resolvedParts.tail.customNode} {...svgBase} layerTag="tail" taperedInk={!silhouette} />
            </BoneWrap>
          </BoneWrap>
        </BoneWrap>

        {/* B1. PASS 1: World-Space Leg Outlines (Tapered Storybook Ink + 6fps Boil) */}
        <BoneWrap anim={anim?.legBack}>
          <BoilSvgLayer shapes={resolvedParts.legBack.shapes} extraNode={liveArmSpec ? undefined : resolvedParts.legBack.customNode} {...svgBase} layerTag={liveArmSpec ? 'legbi' : 'legb'} renderMode={liveArmSpec ? 'ink' : 'all'} inkExpandWidth={legInkExpand} boilStyles={boilStyles} />
        </BoneWrap>
        <BoneWrap anim={anim?.legFront}>
          <BoilSvgLayer shapes={resolvedParts.legFront.shapes} extraNode={liveArmSpec ? undefined : resolvedParts.legFront.customNode} {...svgBase} layerTag={liveArmSpec ? 'legfi' : 'legf'} renderMode={liveArmSpec ? 'ink' : 'all'} inkExpandWidth={legInkExpand} boilStyles={boilStyles} />
        </BoneWrap>

        {/* C1. PASS 1 + PASS 2 BASE: Arm Under-Ink + Torso Ink + Torso Fill */}
        <BoneWrap anim={hipsStyle}>
          <BoneWrap anim={anim?.torso}>
            {armPairCommon && <BoneWrap anim={bodyYawWrapStyle}><LiveArmPair {...armPairCommon} pass="under" /></BoneWrap>}
            <BoneWrap anim={bodyYawWrapStyle}>
              <BoilSvgLayer shapes={resolvedParts.torsoBaseShapes} extraNode={liveArmSpec ? undefined : resolvedParts.torsoExtra} {...svgBase} layerTag={liveArmSpec ? 'torsoi' : 'torso'} renderMode={liveArmSpec ? 'ink' : 'all'} inkExpandWidth={torsoInkExpand} boilStyles={boilStyles} />
            </BoneWrap>
            {liveArmSpec && (
              <BoneWrap anim={bodyYawWrapStyle}>
                <RigSvgLayer shapes={resolvedParts.torsoBaseShapes} extraNode={resolvedParts.torsoExtra} {...svgBase} layerTag="torsof" renderMode="bodyFill" />
                {armPairCommon && outwardFlippers && <LiveArmPair {...armPairCommon} pass="fill" />}
                {hasTorsoFrontFill && (
                  <BoneWrap anim={torsoFrontBeltWrapStyle}>
                    <RigSvgLayer shapes={resolvedParts.torsoBaseShapes} {...svgBase} layerTag="torsoff" renderMode="frontFill" />
                  </BoneWrap>
                )}
                {anim && hasTorsoBackFill && (
                  <BoneWrap anim={anim.torsoBackVis}>
                    <RigSvgLayer shapes={resolvedParts.torsoBaseShapes} {...svgBase} layerTag="torsob" renderMode="backFill" />
                  </BoneWrap>
                )}
              </BoneWrap>
            )}
          </BoneWrap>
        </BoneWrap>

        {/* B2. PASS 2: World-Space Leg Fills */}
        {liveArmSpec && !silhouette && (
          <>
            <BoneWrap anim={anim?.legBack}>
              <RigSvgLayer shapes={resolvedParts.legBack.shapes} extraNode={resolvedParts.legBack.customNode} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag="legbf" renderMode="bodyFill" />
              {hasLegBackFrontFill && <BoneWrap anim={anim?.torsoFrontVis}><RigSvgLayer shapes={resolvedParts.legBack.shapes} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag="legbff" renderMode="frontFill" /></BoneWrap>}
              {anim && hasLegBackBackFill && <BoneWrap anim={anim.torsoBackVis}><RigSvgLayer shapes={resolvedParts.legBack.shapes} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag="legbfb" renderMode="backFill" /></BoneWrap>}
            </BoneWrap>
            <BoneWrap anim={anim?.legFront}>
              <RigSvgLayer shapes={resolvedParts.legFront.shapes} extraNode={resolvedParts.legFront.customNode} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag="legff" renderMode="bodyFill" />
              {hasLegFrontFrontFill && <BoneWrap anim={anim?.torsoFrontVis}><RigSvgLayer shapes={resolvedParts.legFront.shapes} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag="legfff" renderMode="frontFill" /></BoneWrap>}
              {anim && hasLegFrontBackFill && <BoneWrap anim={anim.torsoBackVis}><RigSvgLayer shapes={resolvedParts.legFront.shapes} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag="legffb" renderMode="backFill" /></BoneWrap>}
            </BoneWrap>
          </>
        )}

        {/* C2. OUTFIT -> ARMS -> BACK TAIL -> CHIN MICRO-SHADOW -> NECK -> HEAD -> PROPS */}
        <BoneWrap anim={hipsStyle}>
          <BoneWrap anim={anim?.torso}>
            {resolvedParts.outfitTorsoShapes.length > 0 && (
              <BoneWrap anim={torsoFrontOverlayWrapStyle}><RigSvgLayer shapes={resolvedParts.outfitTorsoShapes} {...svgBase} layerTag="outfit" /></BoneWrap>
            )}
            {liveCtx && !silhouette && liveCtx.battleWear.mountDamage && (
              <BoneWrap anim={bodyYawWrapStyle}>
                <BoneWrap anim={anim?.torsoFrontVis}>
                  <AnimatedRigTorsoScuffs layout={liveCtx.battleWearLayout} showScuffed={liveCtx.battleWear.showScuffed} showBattered={liveCtx.battleWear.showBattered} damagePresence={liveCtx.battleWear.damagePresence} />
                </BoneWrap>
              </BoneWrap>
            )}
            {staticBattleWear && (
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <RigTorsoScuffsSvg layout={staticBattleWear} showScuffed={stScuffed} showBattered={stBattered} />
              </View>
            )}

            {armPairCommon && !outwardFlippers && (
              <BoneWrap anim={bodyYawWrapStyle}>
                <LiveArmPair {...armPairCommon} pass="fill" />
                <LiveArmPair {...armPairCommon} pass="detail" />
              </BoneWrap>
            )}

            {anim && (
              <>
                {(resolvedParts.tailBack.shapes.length > 0 || resolvedParts.tailBack.customNode) && (
                  <BoneWrap anim={anim.tailBackView}>
                    <RigSvgLayer shapes={resolvedParts.tailBack.shapes} extraNode={resolvedParts.tailBack.customNode} {...svgBase} layerTag="tailbk" />
                  </BoneWrap>
                )}
                {liveCtx?.hasCustomTailBackCenter && (
                  <AnimatedTailBackCenterWrap liveCtx={liveCtx} unit={unit}>
                    <RigSvgLayer shapes={resolvedParts.tailBackCenter.shapes} extraNode={resolvedParts.tailBackCenter.customNode} {...svgBase} layerTag="tailbkc" />
                  </AnimatedTailBackCenterWrap>
                )}
              </>
            )}

            {/* Inter-layer warm paper micro-shadow cast under chin onto torso */}
            {!silhouette && (
              <BoneWrap anim={bodyYawWrapStyle}>
                <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
                  <Ellipse
                    cx={sockets.neck.x}
                    cy={sockets.neck.y + 1.8}
                    rx={Math.min(sockets.neck.width * 0.4, sockets.torso.width * 0.34)}
                    ry={2.7}
                    fill="#5C3B28"
                    opacity={0.1}
                  />
                </Svg>
              </BoneWrap>
            )}

            {resolvedParts.outfitNeckShapes.length > 0 && (
              <BoneWrap anim={torsoFrontOverlayWrapStyle}><RigSvgLayer shapes={resolvedParts.outfitNeckShapes} {...svgBase} layerTag="outfitn" /></BoneWrap>
            )}
            {resolvedParts.neckOverlayShapes.length > 0 && (
              <BoneWrap anim={neckWrapStyle}>
                <BoneWrap anim={torsoFrontOverlayWrapStyle}><RigSvgLayer shapes={resolvedParts.neckOverlayShapes} {...svgBase} layerTag="neck" /></BoneWrap>
              </BoneWrap>
            )}

            <BoneWrap anim={headWrapStyle}>
              {earMode === 'behind' && earBackLayer}
              {earMode === 'behind' && earFrontLayer}
              {hatBackLayer}
              {earMode !== 'behind' && earBackLayer}
              {earMode === 'between' && earFrontLayer}

              {anim && liveCtx && (
                <BoneWrap anim={anim.headBackVis}>
                  <RigSvgLayer shapes={resolvedParts.headBack.shapes} extraNode={resolvedParts.headBack.customNode} {...svgBase} layerTag="headbk" />
                  {!silhouette && liveCtx.battleWear.showCritical && (
                    <AnimatedRigHeadGauze layout={liveCtx.battleWearLayout} damagePresence={liveCtx.battleWear.damagePresence} badgePop={liveCtx.battleWear.badgePop} backView />
                  )}
                </BoneWrap>
              )}

              <BoneWrap anim={anim?.headFrontVis}>
                <RigSvgLayer shapes={resolvedParts.headShapes} extraNode={resolvedParts.headExtra} {...svgBase} layerTag="head" renderMode={silhouette ? 'all' : 'fill'} />
                {!silhouette && resolvedParts.headFacePlaneShapes.length > 0 && (
                  <BoneWrap anim={snoutWrapStyle}><RigSvgLayer shapes={resolvedParts.headFacePlaneShapes} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag="headfp" /></BoneWrap>
                )}
                {!silhouette && (
                  <BoneWrap anim={!liveCtx ? staticResting?.facePlane : undefined}>
                    <FaceRig
                      emotion={resolvedEmotion}
                      eyeStyle={resolvedEyeStyle}
                      cheekStyle={character.cheekStyle ?? 'oval'}
                      sockets={sockets}
                      palette={palette}
                      staticMode={!liveCtx}
                      faceBuf={liveCtx?.faceBuf}
                      volBuf={liveCtx?.volBuf}
                      frameTick={liveCtx?.frameTick}
                      unit={unit}
                      hasArticulatedBeak={hasArticulatedBeak}
                      hasEyewear={resolvedParts.eyewearShapes.length > 0}
                      hasOpaqueEyewear={resolvedParts.hasOpaqueEyewear}
                      blinkStageOverride={blinkStageOverride}
                      compact={isCompact}
                      silhouette={silhouette}
                    />
                  </BoneWrap>
                )}
                {!silhouette && (
                  <BoilSvgLayer shapes={resolvedParts.headShapes} palette={palette} silhouette={false} uid={uid} inkScale={inkScale} layerTag="headk" renderMode="strokeOnly" boilStyles={boilStyles} />
                )}
                {resolvedParts.headHideRightShapes.length > 0 && (
                  <AnimatedWhiskerWrap liveCtx={liveCtx} side="right">
                    <RigSvgLayer shapes={resolvedParts.headHideRightShapes} {...svgBase} layerTag="whkl" />
                  </AnimatedWhiskerWrap>
                )}
                {resolvedParts.headHideLeftShapes.length > 0 && (
                  <AnimatedWhiskerWrap liveCtx={liveCtx} side="left">
                    <RigSvgLayer shapes={resolvedParts.headHideLeftShapes} {...svgBase} layerTag="whkr" />
                  </AnimatedWhiskerWrap>
                )}
                {liveCtx && !silhouette && (liveCtx.battleWear.mountDamage || liveCtx.battleWear.mountKO) && (
                  <View style={StyleSheet.absoluteFill} pointerEvents="none" testID={`fighter-damage-${healthState}`}>
                    {liveCtx.battleWear.showCritical && (
                      <AnimatedForeheadGauzeWrap frameTick={liveCtx.frameTick} volBuf={liveCtx.volBuf} faceBuf={liveCtx.faceBuf} unit={unit}>
                        <AnimatedRigHeadGauze layout={liveCtx.battleWearLayout} damagePresence={liveCtx.battleWear.damagePresence} badgePop={liveCtx.battleWear.badgePop} />
                      </AnimatedForeheadGauzeWrap>
                    )}
                    {liveCtx.battleWear.mountDamage && (
                      <BoneWrap anim={snoutWrapStyle}>
                        <AnimatedRigFacePlasters layout={liveCtx.battleWearLayout} showScuffed={liveCtx.battleWear.showScuffed} showBrowPlaster={liveCtx.battleWear.showBattered && !liveCtx.battleWear.showCritical} damagePresence={liveCtx.battleWear.damagePresence} badgePop={liveCtx.battleWear.badgePop} />
                      </BoneWrap>
                    )}
                    {liveCtx.battleWear.showSweat && (
                      <AnimatedRigSweatDrop layout={liveCtx.battleWearLayout} faceBuf={liveCtx.faceBuf} frameTick={liveCtx.frameTick} unit={unit} motionEnabled={liveCtx.shouldRunLiveLoop} damagePresence={liveCtx.battleWear.damagePresence} />
                    )}
                  </View>
                )}
                {staticBattleWear && (
                  <View style={StyleSheet.absoluteFill} pointerEvents="none" testID={`fighter-damage-${healthState}`}>
                    {stCritical && (
                      <BoneWrap anim={staticResting?.foreheadGauze}>
                        <View style={StyleSheet.absoluteFill} pointerEvents="none"><RigHeadForeheadGauzeSvg layout={staticBattleWear} /></View>
                      </BoneWrap>
                    )}
                    <BoneWrap anim={snoutWrapStyle}>
                      <View style={StyleSheet.absoluteFill} pointerEvents="none"><RigFacePlastersSvg layout={staticBattleWear} showScuffed={stScuffed} showBrowPlaster={stBattered && !stCritical} /></View>
                    </BoneWrap>
                    {stSweat && <View style={StyleSheet.absoluteFill} pointerEvents="none"><RigSweatDropSvg layout={staticBattleWear} /></View>}
                  </View>
                )}
              </BoneWrap>

              {(resolvedParts.snoutOverlay.shapes.length > 0 || resolvedParts.snoutOverlay.customNode) && (
                <BoneWrap anim={snoutWrapStyle}>
                  <RigSvgLayer shapes={resolvedParts.snoutOverlay.shapes} extraNode={resolvedParts.snoutOverlay.customNode} {...svgBase} layerTag="snout" />
                </BoneWrap>
              )}

              {hasArticulatedBeak && (
                <BoneWrap anim={snoutWrapStyle}>
                  <AnimatedBeakLayer
                    liveCtx={liveCtx}
                    unit={unit}
                    silhouette={silhouette}
                    beakLower={resolvedParts.beakLower}
                    beakUpper={resolvedParts.beakUpper}
                    svgBase={svgBase}
                  />
                </BoneWrap>
              )}

              {resolvedParts.eyewearShapes.length > 0 && (
                <AnimatedEyewearLayer
                  liveCtx={liveCtx}
                  sockets={sockets}
                  unit={unit}
                  silhouette={silhouette}
                  eyewearShapes={resolvedParts.eyewearShapes}
                  eyewearAnimatedShapes={resolvedParts.eyewearAnimatedShapes}
                  svgBase={svgBase}
                  staticStyle={staticResting?.eyewear}
                />
              )}

              {hatFrontLayer}
              {earMode === 'front' && earFrontLayer}
              {liveCtx && !silhouette && liveCtx.battleWear.mountKO && (
                <AnimatedRigKoHalo layout={liveCtx.battleWearLayout} faceBuf={liveCtx.faceBuf} frameTick={liveCtx.frameTick} unit={unit} motionEnabled={liveCtx.shouldRunLiveLoop} koPresence={liveCtx.battleWear.koPresence} />
              )}
              {staticBattleWear && stKO && (
                <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="creature-ko-stars">
                  <RigKoHaloSvg layout={staticBattleWear} />
                </View>
              )}
            </BoneWrap>

            {liveArmSpec ? (
              <>
                {resolvedParts.outfitArmBackShapes.length > 0 && (
                  <AnimatedBoneWrap liveCtx={liveCtx} bone="armBack" pivot={liveCtx?.pivots.armBack ?? sockets.handR} unit={unit} reactTy={liveCtx?.rc.armBackTy} reactRot={liveCtx?.rc.armBackRot}>
                    <RigSvgLayer shapes={resolvedParts.outfitArmBackShapes} {...svgBase} layerTag="oarmb" />
                  </AnimatedBoneWrap>
                )}
                {resolvedParts.outfitArmFrontShapes.length > 0 && (
                  <AnimatedBoneWrap liveCtx={liveCtx} bone="armFront" pivot={liveCtx?.pivots.armFront ?? sockets.handR} unit={unit} reactTy={liveCtx?.rc.armFrontTy} reactRot={liveCtx?.rc.armFrontRot}>
                    <RigSvgLayer shapes={resolvedParts.outfitArmFrontShapes} {...svgBase} layerTag="oarmf" />
                  </AnimatedBoneWrap>
                )}
                {resolvedParts.propShapes.length > 0 && (
                  liveCtx && anim ? (
                    <BoneWrap anim={bodyYawWrapStyle}>
                      <BoneWrap anim={propWrapStyle}>
                        <RigSvgLayer shapes={resolvedParts.propShapes} {...svgBase} layerTag="prop" />
                      </BoneWrap>
                    </BoneWrap>
                  ) : (
                    <View style={[StyleSheet.absoluteFill, propWrapStyle]} pointerEvents="none">
                      <RigSvgLayer shapes={resolvedParts.propShapes} {...svgBase} layerTag="prop" />
                    </View>
                  )
                )}
              </>
            ) : (
              <>
                <AnimatedBoneWrap liveCtx={liveCtx} bone="armBack" pivot={liveCtx?.pivots.armBack ?? sockets.handR} unit={unit} reactTy={liveCtx?.rc.armBackTy} reactRot={liveCtx?.rc.armBackRot}>
                  <RigSvgLayer shapes={resolvedParts.armBackShapes} extraNode={resolvedParts.armBackExtra} {...svgBase} layerTag="armb" />
                  {(resolvedParts.forearmBack.shapes.length > 0 || resolvedParts.forearmBack.customNode) && (
                    <AnimatedBoneWrap liveCtx={liveCtx} bone="forearmBack" pivot={liveCtx?.pivots.forearmBack ?? sockets.handR} unit={unit} reactRot={liveCtx?.rc.foreBackRot}>
                      <RigSvgLayer shapes={resolvedParts.forearmBack.shapes} extraNode={resolvedParts.forearmBack.customNode} {...svgBase} layerTag="foreb" />
                    </AnimatedBoneWrap>
                  )}
                </AnimatedBoneWrap>
                <AnimatedBoneWrap liveCtx={liveCtx} bone="armFront" pivot={liveCtx?.pivots.armFront ?? sockets.handR} unit={unit} reactTy={liveCtx?.rc.armFrontTy} reactRot={liveCtx?.rc.armFrontRot}>
                  <RigSvgLayer shapes={resolvedParts.armFrontShapes} extraNode={resolvedParts.armFrontExtra} {...svgBase} layerTag="armf" />
                  <AnimatedBoneWrap liveCtx={liveCtx} bone="forearmFront" pivot={liveCtx?.pivots.forearmFront ?? sockets.handR} unit={unit} reactRot={liveCtx?.rc.foreFrontRot}>
                    {(resolvedParts.forearmFront.shapes.length > 0 || resolvedParts.forearmFront.customNode) && (
                      <RigSvgLayer shapes={resolvedParts.forearmFront.shapes} extraNode={resolvedParts.forearmFront.customNode} {...svgBase} layerTag="foref" />
                    )}
                    {resolvedParts.propShapes.length > 0 && (
                      <AnimatedBoneWrap liveCtx={liveCtx} bone="prop" pivot={sockets.handR} unit={unit}>
                        <RigSvgLayer shapes={resolvedParts.propShapes} {...svgBase} layerTag="prop" />
                      </AnimatedBoneWrap>
                    )}
                  </AnimatedBoneWrap>
                </AnimatedBoneWrap>
              </>
            )}
          </BoneWrap>
        </BoneWrap>

        {liveCtx && (
          <RigVfxLayer vfxBuf={liveCtx.vfxBuf} frameTick={liveCtx.vfxTick} unit={unit} silhouette={silhouette} lightweight={liveCtx.lightweight} active={liveCtx.shouldRunLiveLoop} layer="air" />
        )}
      </View>
    </View>
  );
});

const EMPTY_OPT_STYLES: OptionalBoneStyles = {};

/**
 * Mounts conditional bone-style scopes ONLY for equipped cosmetics / Axolotl fronds so Pass-0
 * die-cut rim and Pass-1/2 fills share the exact same `useAnimatedStyle` with ZERO extra worklets.
 */
const RigLayerTree: React.FC<RigLayerTreeProps> = memo(function RigLayerTree(props) {
  const { liveCtx, anim, character, resolvedParts, liveArmSpec, staticArmBuf, unit } = props;
  if (!liveCtx) {
    return <RigLayerTreeBody {...props} optStyles={EMPTY_OPT_STYLES} />;
  }

  const { sockets } = character;
  const frondsBack = character.parts.earFrondsBack;
  const frondsFront = character.parts.earFrondsFront;
  const hasFronds = Boolean(frondsBack && frondsBack.length > 0 && frondsFront && frondsFront.length > 0);
  const needHat = resolvedParts.hatBackShapes.length > 0 || resolvedParts.hatFrontShapes.length > 0 || resolvedParts.hatAnimatedShapes.length > 0;
  const needCape = resolvedParts.capeBackShapes.length > 0;
  const needNeck = resolvedParts.neckOverlayShapes.length > 0;
  const needProp = Boolean(liveArmSpec && anim && resolvedParts.propShapes.length > 0);

  const renderWithFronds = (hat?: ViewStyle, cape?: ViewStyle, neck?: ViewStyle, prop?: ViewStyle) => {
    if (!hasFronds || !frondsBack || !frondsFront) {
      return <RigLayerTreeBody {...props} optStyles={{ hat, cape, neck, prop }} />;
    }
    return (
      <FrondsStyleScope
        liveCtx={liveCtx}
        frondsBack={frondsBack}
        frondsFront={frondsFront}
        fallbackBack={liveCtx.pivots.earBack ?? sockets.hat}
        fallbackFront={liveCtx.pivots.earFront ?? sockets.hat}
        unit={unit}
        render={(fronds) => <RigLayerTreeBody {...props} optStyles={{ hat, cape, neck, prop, fronds }} />}
      />
    );
  };

  const renderWithProp = (hat?: ViewStyle, cape?: ViewStyle, neck?: ViewStyle) =>
    needProp ? (
      <LivePropStyleScope liveCtx={liveCtx} staticArmBuf={staticArmBuf} sockets={sockets} unit={unit} render={(prop) => renderWithFronds(hat, cape, neck, prop)} />
    ) : renderWithFronds(hat, cape, neck, undefined);

  const renderWithNeck = (hat?: ViewStyle, cape?: ViewStyle) =>
    needNeck ? (
      <NeckStyleScope liveCtx={liveCtx} pivot={sockets.neck} unit={unit} render={(neck) => renderWithProp(hat, cape, neck)} />
    ) : renderWithProp(hat, cape, undefined);

  const renderWithCape = (hat?: ViewStyle) =>
    needCape ? (
      <CapeStyleScope liveCtx={liveCtx} pivot={sockets.back} unit={unit} render={(cape) => renderWithNeck(hat, cape)} />
    ) : renderWithNeck(hat, undefined);

  return needHat ? (
    <HatStyleScope liveCtx={liveCtx} pivot={sockets.hat} unit={unit} render={(hat) => renderWithCape(hat)} />
  ) : renderWithCape(undefined);
});

/* -------------------------------------------------------------------------- */
/* Zero-Hook Static & 1-Shared-Value Lightweight Fast Paths                   */
/* -------------------------------------------------------------------------- */

const StaticRigShell: React.FC<
  SkeletalRigRendererProps & {
    lightweightHipsStyle?: ViewStyle;
    lightweightShadowStyle?: ViewStyle;
  }
> = memo(function StaticRigShell({
  character, equipped, colorOverrides, eyeStyle = 'default', size = 96,
  biomeId, restingFacing = 'front', paperRim = false, paperRimWidth = DEFAULT_PAPER_RIM_WIDTH,
  emotion: explicitEmotion = null, mood = 'idle', healthState = 'pristine', streak = 0,
  closeup = 'full', silhouette = false, showShadow = false, shadowTestID, blinkStageOverride,
  testID, lightweightHipsStyle, lightweightShadowStyle,
}) {
  const rigVisual = useRigVisual();
  const activeBiomeId = biomeId ?? rigVisual.biomeId;
  const rawUid = useId();
  const uid = useMemo(() => `rig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawUid]);
  const unit = size / 100;
  const inkScale = computeBattleInkScale(size);
  const isCompact = size <= CREATURE_ACTING.compactSizePx;
  const { sockets, liveArm: liveArmSpec = null } = character;
  const pivots = useMemo(() => resolveBonePivots(character), [character]);
  const propItem = equipped?.prop ?? null;
  const hasPropEquipped = propItem !== null;
  const hasTorsoOutfit = (equipped?.outfit ?? null) !== null;
  const restingBodyYawSin = restingFacing === 'right' ? RESTING_RIGHT_BODY_YAW_SIN : 0;

  const gradedPalette = useMemo(
    () => (silhouette || !activeBiomeId ? character.palette : gradeCharacterPaletteForBiome(character.palette, activeBiomeId)),
    [character.palette, activeBiomeId, silhouette]
  );
  const lighting = BIOME_LIGHTING[activeBiomeId ?? 'meadow'] ?? BIOME_LIGHTING.meadow;
  const shadowWidthScale = restingFacing === 'right' && closeup === 'full' ? 1.1 : 1;

  const resolvedEyeStyle = useMemo(() => resolveEyeStyle(character, eyeStyle), [character, eyeStyle]);
  const resolvedEmotion = useMemo(
    () => explicitEmotion ?? resolveRigEmotion({ healthState, mood, activeReaction: null, streak }),
    [explicitEmotion, healthState, mood, streak]
  );
  const emotionMeta = EMOTION_META[resolvedEmotion];
  const biasArmLRot = emotionMeta.poseBias?.armLRotDeg ?? 0;
  const biasForeLRot = emotionMeta.poseBias?.foreLRotDeg ?? 0;
  const biasArmRRot = emotionMeta.poseBias?.armRRotDeg ?? 0;
  const biasForeRRot = emotionMeta.poseBias?.foreRRotDeg ?? 0;

  const staticArmBuf = useMemo<readonly number[] | null>(() => {
    if (!liveArmSpec) return null;
    const out = makeRestArmBuffer(liveArmSpec);
    const pawOpen = liveArmSpec.restPawOpen ?? 0.36;
    const rRot = hasPropEquipped ? -68 : biasArmRRot;
    const rFore = hasPropEquipped ? -114 : biasForeRRot;
    const rReach = hasPropEquipped ? 1.16 : 1;
    writeArmKinematicsInto(out, 0, -1, liveArmSpec, 0, 0, biasArmLRot, biasForeLRot, 1, pawOpen, 0, hasTorsoOutfit, restingBodyYawSin);
    writeArmKinematicsInto(out, ARM_STRIDE, 1, liveArmSpec, 0, 0, rRot, rFore, rReach, pawOpen, 0, hasTorsoOutfit, restingBodyYawSin);
    return out;
  }, [liveArmSpec, hasPropEquipped, hasTorsoOutfit, biasArmLRot, biasForeLRot, biasArmRRot, biasForeRRot, restingBodyYawSin]);

  const partCtx = useMemo<RigPartRenderContext>(
    () => ({ palette: gradedPalette, sockets, emotion: resolvedEmotion, healthState, silhouette }),
    [gradedPalette, sockets, resolvedEmotion, healthState, silhouette]
  );
  const resolvedParts = useMemo(
    () => resolveRigParts(character, equipped, colorOverrides, partCtx, 'rest', 'rest', silhouette ? undefined : activeBiomeId),
    [character, equipped, colorOverrides, partCtx, silhouette, activeBiomeId]
  );
  const stageTransform = useMemo(() => computeStageTransform(character, closeup, size, restingFacing), [character, closeup, size, restingFacing]);
  const staticResting = useMemo(
    () => computeStaticRestingStyles(restingFacing, sockets, pivots, unit),
    [restingFacing, sockets, pivots, unit]
  );
  const staticPropStyle = useMemo(
    () =>
      liveArmSpec && propItem && staticArmBuf
        ? buildPropTransform(staticArmBuf, sockets.handR.x, sockets.handR.y, sockets.handR.angle ?? 12, propItem.id === 'foam_finger', unit)
        : undefined,
    [liveArmSpec, propItem, sockets.handR.x, sockets.handR.y, sockets.handR.angle, staticArmBuf, unit]
  );

  return (
    <RigLayerTree
      character={character}
      palette={gradedPalette}
      resolvedParts={resolvedParts}
      resolvedEmotion={resolvedEmotion}
      resolvedEyeStyle={resolvedEyeStyle}
      healthState={healthState}
      size={size}
      unit={unit}
      isCompact={isCompact}
      closeup={closeup}
      silhouette={silhouette}
      showShadow={showShadow}
      shadowTestID={shadowTestID}
      shadowCore={lighting.shadowCore}
      shadowHalo={lighting.shadowHalo}
      shadowWidthScale={shadowWidthScale}
      paperRim={paperRim}
      paperRimWidth={paperRimWidth}
      inkScale={inkScale}
      staticResting={staticResting}
      blinkStageOverride={blinkStageOverride}
      testID={testID}
      uid={uid}
      stageTransform={stageTransform}
      hasPropEquipped={hasPropEquipped}
      liveArmSpec={liveArmSpec}
      staticArmBuf={staticArmBuf}
      staticPropStyle={staticPropStyle}
      lightweightHipsStyle={lightweightHipsStyle}
      lightweightShadowStyle={lightweightShadowStyle}
    />
  );
});

const LightweightSkeletalRigRenderer: React.FC<SkeletalRigRendererProps> = memo(
  function LightweightSkeletalRigRenderer(props) {
    const { character, size = 96, animate = true, paused = false, quiet = false, showShadow = false, timeScale = 1 } = props;
    const appActive = useAppActive();
    const reducedMotion = useReducedMotion();
    const unit = size / 100;
    const safeTimeScale = clampWorklet(Number.isFinite(timeScale) ? timeScale : 1, 0.1, 2.0);
    const pivots = useMemo(() => resolveBonePivots(character), [character]);
    const isActive = animate && !paused && !reducedMotion && appActive && !quiet;

    const { breath, amp, hipsStyle } = useLightweightBreathing(
      isActive, character.id, character.motion.breathCycleMs, character.motion.breathIntensity, safeTimeScale, unit, pivots.hips.y
    );
    const shadowAnchorY = (92.6 - 50) * unit;
    const shadowStyle = useAnimatedStyle(() => {
      const sy = isActive ? 1 + breath.value * amp : 1;
      return {
        opacity: 0.96,
        transform: [{ translateY: shadowAnchorY }, { scaleX: 1 / sy }, { scaleY: 1 }, { translateY: -shadowAnchorY }],
      };
    });

    return (
      <StaticRigShell
        {...props}
        lightweightHipsStyle={hipsStyle}
        lightweightShadowStyle={showShadow ? shadowStyle : undefined}
      />
    );
  }
);

/* -------------------------------------------------------------------------- */
/* Full 16-Bone 2.5D Animated Skeletal Rig Renderer                           */
/* -------------------------------------------------------------------------- */

const AnimatedSkeletalRigRenderer: React.FC<SkeletalRigRendererProps> = memo(
  function AnimatedSkeletalRigRenderer({
    character, equipped, colorOverrides, eyeStyle = 'default', size = 96,
    biomeId, cadence = 'smooth', restingFacing = 'front', paperRim = false,
    paperRimWidth = DEFAULT_PAPER_RIM_WIDTH, lineBoil = true,
    emotion: explicitEmotion = null, mood = 'idle', healthState = 'pristine', reaction = null,
    streak = 0, emote = null, emotePlayId = 0, scrubEmoteProgress, animate = true, paused = false,
    lightweight = false, quiet = false, closeup = 'full', silhouette = false, showShadow = false,
    shadowTestID, gazeOffset, blinkStageOverride, timeScale = 1, testID,
  }) {
    const appActive = useAppActive();
    const reducedMotion = useReducedMotion();
    const rigVisual = useRigVisual();
    const activeBiomeId = biomeId ?? rigVisual.biomeId;
    const rawUid = useId();
    const uid = useMemo(() => `rig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawUid]);

    const unit = size / 100;
    const inkScale = computeBattleInkScale(size);
    const safeTimeScale = Math.max(0.1, Math.min(2.0, Number.isFinite(timeScale) ? timeScale : 1));
    const isCompact = size <= CREATURE_ACTING.compactSizePx;
    const pivots = useMemo(() => resolveBonePivots(character), [character]);
    const personality = useMemo(() => resolvePersonality(character), [character]);
    const sockets = character.sockets;
    const mouthSocket = useMemo(() => resolveMouthSocket(sockets), [sockets]);
    const battleWearLayout = useMemo(() => computeRigBattleWearLayout(sockets), [sockets]);
    const speciesCode = SPECIES_CODE[character.id] ?? 0;

    const gradedPalette = useMemo(
      () => (silhouette || !activeBiomeId ? character.palette : gradeCharacterPaletteForBiome(character.palette, activeBiomeId)),
      [character.palette, activeBiomeId, silhouette]
    );
    const lighting = BIOME_LIGHTING[activeBiomeId ?? 'meadow'] ?? BIOME_LIGHTING.meadow;
    const isRightStance = restingFacing === 'right';
    const restingBodyYaw = isRightStance ? RESTING_RIGHT_BODY_YAW : 0;
    const restingHeadYaw = isRightStance ? RESTING_RIGHT_HEAD_YAW : 0;
    const restingBodyYawSin = isRightStance ? RESTING_RIGHT_BODY_YAW_SIN : 0;
    const restingGazeBiasX = isRightStance ? 0.34 : 0;
    const shadowWidthScale = isRightStance && closeup === 'full' ? 1.1 : 1;

    const hatItem = equipped?.hat ?? null;
    const neckItem = equipped?.neck ?? null;
    const outfitItem = equipped?.outfit ?? null;
    const capeItem = equipped?.cape ?? null;
    const propItem = equipped?.prop ?? null;
    const hasPropEquipped = propItem !== null;
    const hasTorsoOutfit = outfitItem !== null;

    const frondsBack = character.parts.earFrondsBack;
    const frondsFront = character.parts.earFrondsFront;
    const hasFronds = Boolean(frondsBack && frondsBack.length > 0 && frondsFront && frondsFront.length > 0);
    const frondLag0 = frondsBack?.[0]?.phaseLag ?? 0, frondLag1 = frondsBack?.[1]?.phaseLag ?? 0.72, frondLag2 = frondsBack?.[2]?.phaseLag ?? 1.48;
    const frondAmp0 = frondsBack?.[0]?.amplitude ?? 1.0, frondAmp1 = frondsBack?.[1]?.amplitude ?? 1.18, frondAmp2 = frondsBack?.[2]?.amplitude ?? 1.05;

    const hatSpring = resolveSpringParams(hatItem?.physics, 'bouncy', personality.secondaryStiffness, personality.secondaryDamping);
    const capeSpring = resolveSpringParams(capeItem?.physics, 'flowing', personality.secondaryStiffness, personality.secondaryDamping);
    const neckSpring = resolveSpringParams(neckItem?.physics, 'flowing', personality.secondaryStiffness, personality.secondaryDamping);
    const hatSpringK = hatSpring.k, hatSpringC = hatSpring.c;
    const capeSpringK = capeSpring.k, capeSpringC = capeSpring.c;
    const neckSpringK = neckSpring.k, neckSpringC = neckSpring.c;

    const resolvedEyeStyle = useMemo(() => resolveEyeStyle(character, eyeStyle), [character, eyeStyle]);

    const [activeReaction, setActiveReactionState] = useState<RigReactionType | null>(reaction?.type ?? null);
    const activeReactionRef = useRef<RigReactionType | null>(activeReaction);
    const setActiveReaction = useCallback((next: RigReactionType | null) => {
      if (activeReactionRef.current === next) return;
      activeReactionRef.current = next;
      setActiveReactionState(next);
    }, []);
    const [liveArmsLatched, setLiveArmsLatched] = useState<boolean>(() => Boolean(emote || reaction));
    const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const armSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastReactionIdRef = useRef<number | null>(null);

    const scheduleArmSettleRelease = useCallback((delayMs: number) => {
      if (armSettleTimerRef.current) { clearTimeout(armSettleTimerRef.current); armSettleTimerRef.current = null; }
      armSettleTimerRef.current = setTimeout(() => {
        armSettleTimerRef.current = null;
        setLiveArmsLatched(false);
      }, delayMs);
    }, []);

    const [emoteEmotion, setEmoteEmotion] = useState<RigEmotionId | null>(() => getInitialEmoteEmotion(emote));
    const [activePawL, setActivePawLState] = useState<PawGestureId>(() =>
      emote ? getInitialEmotePaw(emote, 'pawL') : reaction && animate && !quiet && !reducedMotion ? getInitialReactionPaw(reaction.type, 'pawL') : 'rest'
    );
    const activePawLRef = useRef<PawGestureId>(activePawL);
    const setActivePawL = useCallback((next: PawGestureId) => {
      if (activePawLRef.current === next) return;
      activePawLRef.current = next;
      setActivePawLState(next);
    }, []);
    const [activePawR, setActivePawRState] = useState<PawGestureId>(() =>
      emote ? getInitialEmotePaw(emote, 'pawR') : reaction && animate && !quiet && !reducedMotion ? getInitialReactionPaw(reaction.type, 'pawR') : 'rest'
    );
    const activePawRRef = useRef<PawGestureId>(activePawR);
    const setActivePawR = useCallback((next: PawGestureId) => {
      if (activePawRRef.current === next) return;
      activePawRRef.current = next;
      setActivePawRState(next);
    }, []);

    const shouldRunLiveLoop = animate && !paused && !lightweight && !reducedMotion && appActive && scrubEmoteProgress === undefined;
    const shouldLightweightBreathe = animate && !paused && lightweight && !reducedMotion && appActive && !quiet && scrubEmoteProgress === undefined;

    const battleWear = useRigBattleWearState(silhouette ? 'pristine' : healthState, shouldRunLiveLoop, animate || reducedMotion);
    const scrubSample = useMemo(() => (emote && scrubEmoteProgress !== undefined ? sampleEmotePose(emote, scrubEmoteProgress) : null), [emote, scrubEmoteProgress]);

    const resolvedEmotion: RigEmotionId = useMemo(() => {
      if (explicitEmotion) return explicitEmotion;
      if (scrubSample) return scrubSample.emotion;
      if (emote && emoteEmotion) return emoteEmotion;
      return resolveRigEmotion({ healthState, mood, activeReaction, streak });
    }, [explicitEmotion, scrubSample, emote, emoteEmotion, healthState, mood, activeReaction, streak]);

    const emotionMeta = EMOTION_META[resolvedEmotion];
    const canCurrentStateBlink = resolvedEmotion === 'neutral' ? (EYE_STYLES_BY_ID[resolvedEyeStyle]?.blinkable ?? true) : emotionMeta.blinkable;
    const effectivePawL: PawGestureId = scrubSample ? scrubSample.pawL : activePawL;
    const effectivePawR: PawGestureId = scrubSample ? scrubSample.pawR : activePawR;

    const frameTick = useSharedValue(0);
    // Dedicated ticks so RigVfxLayer (12 worklets) and LiveArmLayer stay 100% dormant during calm idle!
    const vfxTick = useSharedValue(0);
    const armTick = useSharedValue(0);
    // Single 6fps GPU-opacity parity shared across all boil-enabled contour layers (0 extra frame loops!)
    const boilParity = useSharedValue(0);
    const shouldLineBoil = lineBoil && !lightweight && !reducedMotion && animate && !silhouette && scrubEmoteProgress === undefined;

    const initHeadTheta = restingHeadYaw * (Math.PI / 2);
    const initHeadSin = Math.sin(initHeadTheta);
    const initHeadCos = Math.cos(initHeadTheta);
    const initFaceBuf = makeNeutralFaceBuffer();
    if (isRightStance) {
      const s2 = initHeadSin * initHeadSin;
      initFaceBuf[FACE_BUF.faceTx] = initHeadSin * (8.5 + 4.5 * s2);
      initFaceBuf[FACE_BUF.faceScaleX] = Math.max(0.34, Math.pow(initHeadCos, 0.58));
    }
    const boneBuf = useSharedValue<number[]>(makeEmptyBoneBuffer());
    const faceBuf = useSharedValue<number[]>(initFaceBuf);
    const volBuf = useSharedValue<number[]>([initHeadSin, initHeadCos, 0, restingBodyYaw, 0, 0, 0, 1, 0]);
    const pinBuf = useSharedValue<number[]>([1, 1]);
    const vfxBuf = useSharedValue<number[]>(makeEmptyVfxBuffer());
    const frondBuf = useSharedValue<number[]>([0, 0, 0, 0, 0, 0]);
    const liveArmSpec = character.liveArm ?? null;
    const armBuf = useSharedValue<number[]>(liveArmSpec ? makeRestArmBuffer(liveArmSpec) : new Array<number>(ARM_BUF_LEN).fill(0));
    const pawToOpen = (p: PawGestureId) =>
      p === 'wave' || p === 'point' || p === 'guard' ? 0.92 : p === 'fist' || p === 'clap' || p === 'cheek' ? 0.1 : liveArmSpec?.restPawOpen ?? 0.36;
    const pawTargetL = pawToOpen(effectivePawL);
    const pawTargetR = pawToOpen(effectivePawR);

    const rc = useReactionChannels();
    const { breath: lightweightBreath, amp: lightweightBreathAmp, hipsStyle: lightweightHipsStyle } = useLightweightBreathing(
      shouldLightweightBreathe, character.id, character.motion.breathCycleMs, character.motion.breathIntensity, safeTimeScale, unit, pivots.hips.y
    );

    const phaseSeed = useMemo(() => (seedFromKey(character.id) % 628) / 100, [character.id]);
    const initialLcgSeed = useMemo(() => (seedFromKey(`${character.id}-idle`) % 999983) + 17, [character.id]);
    // Slots 64=stepAccumSec, 65=prevStepIdx, 66=forceCommitFlag, 67=apexCommitCountdownSec,
    // 68=smBiasSquashY, 69=smBiasTorsoRot, 70=smBiasHeadRot, 71=smBiasEarRot
    const simBuf = useSharedValue<number[]>([
      phaseSeed, phaseSeed * 1.4, phaseSeed * 0.7, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 1.4, 0.85, 1, 0, 1.6, 0.9,
      initialLcgSeed, -0.82, 0.95, 0, 0, 0, 0, 0, 0.8, -1, 0, 0,
      liveArmSpec?.restPawOpen ?? 0.42, liveArmSpec?.restPawOpen ?? 0.42,
      0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, RIG_STEP_SEC, -1, 1, 0,
      1, 0, 0, 0,
    ]);

    const prevEmotionRef = useRef<RigEmotionId>(resolvedEmotion);
    useEffect(() => {
      if (prevEmotionRef.current !== resolvedEmotion) {
        prevEmotionRef.current = resolvedEmotion;
        if (shouldRunLiveLoop) {
          const s = simBuf.value;
          faceBuf.value[FACE_BUF.fxPhase] = 0;
          if (resolvedEmotion !== 'neutral') {
            s[39] = 0.14;
            if (!emote && canCurrentStateBlink) s[33] = 0;
          }
          if (resolvedEmotion === 'cool_shades' || resolvedEmotion === 'confident') s[40] = 0;
        }
      }
    }, [resolvedEmotion, emote, shouldRunLiveLoop, canCurrentStateBlink, simBuf, faceBuf]);

    // Smooth additive combat reactions (zero 1-frame hard-zero pops!)
    useEffect(() => {
      const scaleDur = (ms: number) => Math.max(16, Math.round(ms / safeTimeScale));
      const springCfg = (sp: { stiffness: number; damping: number; mass: number }) =>
        safeTimeScale < 0.99
          ? { stiffness: sp.stiffness * safeTimeScale * safeTimeScale, damping: sp.damping * safeTimeScale, mass: sp.mass }
          : sp;

      if (!reaction) {
        const hadReaction = lastReactionIdRef.current !== null;
        lastReactionIdRef.current = null;
        if (reactionTimerRef.current) { clearTimeout(reactionTimerRef.current); reactionTimerRef.current = null; }
        if (hadReaction) {
          setActiveReaction(null);
          setActivePawL('rest');
          setActivePawR('rest');
          resetReactionChannels(rc, !animate || quiet || reducedMotion, springCfg(SPRING.snappy));
          if (animate && !quiet && !reducedMotion && appActive) {
            scheduleArmSettleRelease(scaleDur(360));
          } else {
            if (armSettleTimerRef.current) { clearTimeout(armSettleTimerRef.current); armSettleTimerRef.current = null; }
            setLiveArmsLatched(false);
          }
        }
        return;
      }

      if (lastReactionIdRef.current === reaction.id) return;
      lastReactionIdRef.current = reaction.id;
      if (armSettleTimerRef.current) { clearTimeout(armSettleTimerRef.current); armSettleTimerRef.current = null; }
      setLiveArmsLatched(true);
      setActiveReaction(reaction.type);
      if (reactionTimerRef.current) { clearTimeout(reactionTimerRef.current); reactionTimerRef.current = null; }
      reactionTimerRef.current = setTimeout(() => {
        reactionTimerRef.current = null;
        setActiveReaction(null);
        setActivePawL('rest');
        setActivePawR('rest');
        if (animate && !quiet && !reducedMotion && appActive) {
          scheduleArmSettleRelease(scaleDur(360));
        } else {
          setLiveArmsLatched(false);
        }
      }, scaleDur(RIG_REACTION_HOLD_MS[reaction.type] ?? 850));

      if (!animate || quiet || reducedMotion || !appActive) return;

      // Force immediate pose commit + schedule crisp apex snap for Sakurai hitstop / lunge holds
      simBuf.value[66] = 1;
      simBuf.value[67] =
        reaction.type === 'pain'
          ? Math.max(0.016, scaleDur(HIT.snapMs) / 1000)
          : reaction.type === 'throw'
            ? Math.max(0.016, scaleDur(THROW.windMs + MS.feedback) / 1000)
            : reaction.type === 'parry' || reaction.type === 'perfect_parry'
              ? Math.max(0.016, scaleDur(PHASE.uiGatherMs + CREATURE_FX.fidgetStepMs) / 1000)
              : 0;

      const relax = { duration: scaleDur(OVERLAP.secondaryMs), easing: EASE.ui };
      rc.hipsRot.value = withTiming(0, relax);
      rc.headTy.value = withTiming(0, relax);
      rc.armBackTy.value = withTiming(0, relax);
      rc.armFrontTy.value = withTiming(0, relax);
      rc.armFrontReach.value = withTiming(1, relax);
      rc.eyewearPeek.value = withTiming(0, relax);

      const massSpec = MASS_CLASS[character.massClass];
      const rotBoost = isCompact ? CREATURE_ACTING.compactRotateBoost : 1;
      const intensity = cheerIntensity(streak);
      const spSnappy = springCfg(SPRING.snappy);
      const spLively = springCfg(SPRING.lively);
      const spPlayful = springCfg(SPRING.playful);
      const spLoose = springCfg(SPRING.loose);

      const fireVfx = (kind: number, side: number, durSec: number) => {
        const vb = vfxBuf.value;
        const off = kind === VFX_CODE.dust_puff ? 0 : 6;
        vb[off] = kind; vb[off + 1] = 0; vb[off + 2] = side; vb[off + 3] = durSec; vb[off + 4] = 0; vb[off + 5] = 1;
        vfxTick.value = (vfxTick.value + 1) % 1000000;
      };
      const T = withTiming, D = withDelay, S = withSpring;
      const seq = (sv: SharedValue<number>, ...steps: [number, ...number[]]) => { sv.value = withSequence(...steps); };
      const dSeq = (sv: SharedValue<number>, delayMs: number, ...steps: [number, ...number[]]) => {
        sv.value = withDelay(delayMs, withSequence(...steps));
      };
      const pri = scaleDur(OVERLAP.primaryMs);
      const sec = scaleDur(OVERLAP.secondaryMs);

      switch (reaction.type) {
        case 'throw': {
          setActivePawL('wave'); setActivePawR('wave');
          fireVfx(VFX_CODE.smear_slash, 1, 0.44);
          const wind = { duration: scaleDur(THROW.windMs), easing: EASE.state };
          const lunge = { duration: scaleDur(MS.feedback), easing: EASE.enter };
          const follow = { duration: scaleDur(MS.feedback), easing: EASE.ui };
          const settle = { duration: scaleDur(MS.quick), easing: EASE.move };
          const hold = scaleDur(THROW.holdMs);
          seq(rc.hipsTx, T(-2.6, wind), T(2.4, lunge), T(1.0, follow), S(0, spLively));
          seq(rc.hipsTy, T(1.1, wind), T(-1.2, lunge), T(0.3, follow), S(0, spLively));
          seq(rc.hipsScaleY, T(0.90, wind), T(1.08, lunge), T(0.98, follow), S(1, spLively));
          seq(rc.torsoRot, T(-11.5 * rotBoost, wind), T(8.5 * rotBoost, lunge), T(4.2 * rotBoost, follow), S(0, spLively));
          seq(rc.headRot, T(7.5 * rotBoost, wind), T(-6.4 * rotBoost, lunge), T(-3.0 * rotBoost, follow), S(0, spLively));
          seq(rc.bodyYaw, T(-0.34, wind), T(0.34, lunge), T(0.18, follow), S(0, spLively));
          seq(rc.headYaw, T(-0.26, wind), T(0.28, lunge), T(0.14, follow), S(0, spLively));
          seq(rc.headPitch, T(0.09, wind), T(-0.09, lunge), T(0.02, follow), S(0, spLively));
          seq(rc.armFrontRot, T(-42, wind), T(-120, lunge), T(-72, follow), T(-28, settle), S(0, spPlayful));
          seq(rc.armFrontTy, T(0.4, wind), T(-2.6, lunge), T(-0.6, follow), S(0, spPlayful));
          seq(rc.armFrontReach, T(0.96, wind), T(1.44, lunge), T(1.16, follow), S(1, spPlayful));
          seq(rc.foreFrontRot, T(-20, wind), T(-136, lunge), T(-78, follow), T(-18, settle), S(0, spPlayful));
          seq(rc.tailRot, T(-6, wind), T(20, lunge), T(16, follow), T(8, settle), S(0, spPlayful));
          seq(rc.armBackRot, T(14, wind), T(32, lunge), D(hold, T(14, settle)), S(0, spPlayful));
          seq(rc.armBackTy, T(0.2, wind), T(-0.2, lunge), D(hold, S(0, spPlayful)));
          seq(rc.foreBackRot, T(-16, wind), T(14, lunge), D(hold, T(4, settle)), S(0, spPlayful));
          seq(rc.legFrontTy, T(0.8, wind), T(2.4, lunge), D(hold, S(0, spSnappy)));
          seq(rc.legFrontRot, T(-6, wind), T(-5, lunge), D(hold, S(0, spSnappy)));
          seq(rc.legBackTy, T(0, wind), T(0.2, lunge), D(hold, S(0, spSnappy)));
          seq(rc.legBackRot, T(0, wind), T(20, lunge), D(hold, S(0, spSnappy)));
          dSeq(rc.hatRot, sec, T(-9, lunge), D(hold, S(0, spLively)));
          dSeq(rc.hatTy, sec, T(-1.4, lunge), D(hold, S(0, spLively)));
          dSeq(rc.neckRot, sec, T(-8, lunge), D(hold, S(0, spLively)));
          dSeq(rc.capeRot, sec, T(-12, lunge), D(hold, S(0, spLively)));
          break;
        }
        case 'parry':
        case 'perfect_parry': {
          setActivePawL('guard'); setActivePawR('fist');
          fireVfx(VFX_CODE.parry_flash, 1, 0.36);
          const isPerf = reaction.type === 'perfect_parry';
          const wind = { duration: scaleDur(PHASE.uiGatherMs), easing: EASE.enter };
          const slash = { duration: scaleDur(CREATURE_FX.fidgetStepMs), easing: EASE.pop };
          const apexHold = scaleDur(CREATURE_FX.fidgetFastMs);
          const armHold = apexHold + pri;
          seq(rc.hipsTx, T(-3.2, wind), T(4.8, slash), D(apexHold, S(0, spLively)));
          seq(rc.hipsScaleY, T(0.84, wind), T(isPerf ? 1.14 : 1.1, slash), D(apexHold, S(1, spLively)));
          seq(rc.hipsTy, T(2.8, wind), T(isPerf ? -5.6 : -4.2, slash), D(apexHold, S(0, spLively)));
          seq(rc.torsoRot, T(-7, wind), T(8 * rotBoost, slash), D(apexHold, S(0, spLively)));
          seq(rc.headRot, T(-4, wind), T(-6 * rotBoost, slash), D(apexHold, S(0, spLively)));
          seq(rc.bodyYaw, T(-0.48, wind), T(0.58, slash), D(apexHold, S(0, spLively)));
          seq(rc.headYaw, T(-0.32, wind), T(0.44, slash), D(apexHold, S(0, spLively)));
          seq(rc.headPitch, T(0.24, wind), T(-0.18, slash), D(apexHold, S(0, spLively)));
          seq(rc.armBackRot, T(46, wind), T(16, slash), D(armHold, S(0, spPlayful)));
          seq(rc.armBackTy, T(-0.4, wind), T(0.2, slash), D(armHold, S(0, spPlayful)));
          seq(rc.foreBackRot, T(56, wind), T(-12, slash), D(armHold, S(0, spPlayful)));
          seq(rc.armFrontRot, T(-24, wind), T(-84, slash), D(armHold, S(0, spPlayful)));
          seq(rc.armFrontTy, T(0.2, wind), T(-1.2, slash), D(armHold, S(0, spPlayful)));
          seq(rc.foreFrontRot, T(14, wind), T(-102, slash), D(armHold, S(0, spPlayful)));
          rc.legBackTy.value = T(0, relax); rc.legBackRot.value = T(0, relax);
          seq(rc.legFrontTy, T(0, wind), T(-2.2, slash), D(apexHold, S(0, spLively)));
          seq(rc.legFrontRot, T(0, wind), T(-14, slash), D(apexHold, S(0, spLively)));
          dSeq(rc.hatTy, sec, T(isPerf ? -3.0 : -2.2, slash), S(0, spLively));
          dSeq(rc.capeRot, sec, T(isPerf ? 18 : 13, slash), S(0, spLively));
          dSeq(rc.neckRot, sec, T(-11, slash), S(0, spLively));
          break;
        }
        case 'block': {
          setActivePawL('guard'); setActivePawR('guard');
          fireVfx(VFX_CODE.dust_puff, 0, 0.38);
          const snap = { duration: scaleDur(HIT.snapMs * 2), easing: EASE.enter };
          const hold = scaleDur(MS.feedback), moveHold = scaleDur(MS.move);
          seq(rc.hipsTx, T(-4.0, snap), D(hold, S(0, spSnappy)));
          seq(rc.hipsTy, T(2.2, snap), D(hold, S(0, spSnappy)));
          seq(rc.hipsScaleY, T(0.84, snap), D(hold, S(1, spSnappy)));
          seq(rc.torsoRot, T(-7, snap), D(hold, S(0, spSnappy)));
          seq(rc.headPitch, T(0.28, snap), D(hold, S(0, spSnappy)));
          seq(rc.armBackRot, T(76, snap), D(moveHold, S(0, spSnappy)));
          seq(rc.armBackTy, T(-4.4, snap), D(moveHold, S(0, spSnappy)));
          seq(rc.foreBackRot, T(110, snap), D(moveHold, S(0, spSnappy)));
          dSeq(rc.armFrontRot, pri, T(-62, snap), D(moveHold, S(0, spSnappy)));
          dSeq(rc.armFrontTy, pri, T(-3.2, snap), D(moveHold, S(0, spSnappy)));
          dSeq(rc.foreFrontRot, pri, T(-92, snap), D(moveHold, S(0, spSnappy)));
          break;
        }
        case 'mistake': {
          setActivePawL('cheek'); setActivePawR('cheek');
          fireVfx(VFX_CODE.sweat_launch, 0, 0.55);
          const hop = { duration: scaleDur(PHASE.uiGatherMs), easing: EASE.enter };
          const drop = { duration: scaleDur(CREATURE_FX.fidgetFastMs), easing: EASE.impact };
          const sh = { duration: scaleDur(CREATURE_FX.fidgetFastMs), easing: EASE.ui };
          const holdMove = scaleDur(MS.move), holdQ = scaleDur(MS.quick);
          seq(rc.hipsTy, T(-3.2, hop), T(2.0, drop), S(0, spLively));
          seq(rc.hipsScaleY, T(1.1, hop), T(0.84, drop), S(1, spLively));
          seq(rc.headYaw, T(-0.62, sh), T(0.62, sh), T(-0.42, sh), T(0.26, sh), S(0, spLively));
          seq(rc.headRot, T(-11 * rotBoost, sh), T(10 * rotBoost, sh), T(-6 * rotBoost, sh), S(0, spLively));
          seq(rc.headPitch, T(-0.18, hop), T(0.26, drop), D(holdQ, S(0, spLively)));
          seq(rc.torsoRot, T(-5 * rotBoost, hop), T(4 * rotBoost, sh), S(0, spLively));
          seq(rc.armBackRot, T(96, hop), D(holdMove, S(0, spPlayful)));
          seq(rc.armBackTy, T(-6.4, hop), D(holdMove, S(0, spPlayful)));
          seq(rc.foreBackRot, T(126, hop), D(holdMove, S(0, spPlayful)));
          dSeq(rc.armFrontRot, pri, T(-82, hop), D(holdMove, S(0, spPlayful)));
          dSeq(rc.armFrontTy, pri, T(-5.2, hop), D(holdMove, S(0, spPlayful)));
          dSeq(rc.foreFrontRot, pri, T(-108, hop), D(holdMove, S(0, spPlayful)));
          seq(rc.earBackRot, T(26, drop), D(holdQ, S(0, spLoose)));
          dSeq(rc.earFrontRot, pri, T(-18, drop), D(holdQ, S(0, spLoose)));
          dSeq(rc.hatTy, pri, T(-2.8, hop), S(0, spLoose));
          dSeq(rc.hatRot, pri, T(18, sh), T(-10, sh), S(0, spLoose));
          dSeq(rc.neckRot, pri, T(12, sh), S(0, spLoose));
          break;
        }
        case 'pain': {
          setActivePawL('wave'); setActivePawR('wave');
          fireVfx(VFX_CODE.dust_puff, -1, 0.44);
          const tier: HitTier = reaction.tier ?? reaction.hitTier ?? 1;
          const snap = { duration: scaleDur(HIT.snapMs), easing: EASE.enter };
          const hitHold = scaleDur(hitstopHoldMs(tier));
          const recoil = { duration: scaleDur(MS.feedback), easing: EASE.ui };
          const rebound = { duration: scaleDur(MS.feedback), easing: EASE.ui };
          const tailSettle = { duration: scaleDur(MS.move), easing: EASE.move };
          const tierRecoil = HIT.tierRecoilMult[tier];
          const tierSquash = Math.max(0.76, HIT.tierSquash[tier]);
          const tierRotScale = HIT.tierRotateDeg[tier] / HIT.tierRotateDeg[1];
          const rp = Math.max(-2.6, -1.4 * tierRecoil * massSpec.recoilMult);
          const vibStepDur = scaleDur(HIT.vibStepMs);
          const vibStep = { duration: vibStepDur, easing: EASE.ui };
          const vibLegs = Math.max(2, Math.min(6, Math.floor(hitHold / Math.max(16, vibStepDur))));
          const vibAmp = Math.min(1.6, 0.75 * HIT.defenderVibTierScale[tier] * massSpec.recoilMult);
          const vibDeltas = geometricShakeKeyframes(vibAmp, vibLegs, HIT.vibDecay, 1);
          const vibSteps: number[] = [];
          for (let i = 0; i < vibDeltas.length - 1; i++) vibSteps.push(T(rp + vibDeltas[i], vibStep));
          seq(rc.hipsTx, T(rp, snap), ...vibSteps, T(rp * 0.35, rebound), S(0, spLively));
          seq(rc.hipsTy, T(0.6 * tierRecoil, snap), D(hitHold, T(-0.3, rebound)), S(0, spLively));
          seq(rc.hipsScaleY, T(tierSquash, snap), D(hitHold, T(1.05, rebound)), S(1, spLively));
          seq(rc.torsoRot, T(-10.5 * tierRotScale * rotBoost, snap), D(hitHold, T(-3.6 * rotBoost, rebound)), S(0, spLively));
          dSeq(rc.headRot, pri, T(-9.5 * tierRotScale * rotBoost, snap), D(hitHold, T(3.4 * rotBoost, rebound)), T(1.6 * rotBoost, { duration: scaleDur(MS.quick), easing: EASE.move }), S(0, spLively));
          seq(rc.headTy, T(1.1, snap), D(hitHold, T(-0.3, rebound)), S(0, spLively));
          seq(rc.headYaw, T(-0.28 * tierRotScale, snap), D(hitHold, T(-0.1, rebound)), S(0, spLively));
          seq(rc.headPitch, T(0.16, snap), D(hitHold, S(0, spLively)));
          seq(rc.bodyYaw, T(-0.20 * tierRotScale, snap), D(hitHold, T(-0.08, rebound)), S(0, spLively));
          seq(rc.armBackRot, T(24, snap), D(hitHold, T(9, rebound)), T(2, tailSettle), S(0, spLively));
          seq(rc.armBackTy, T(-0.6, snap), D(hitHold, T(0.1, rebound)), S(0, spLively));
          seq(rc.foreBackRot, T(-28, snap), D(hitHold, T(-10, rebound)), T(-2, tailSettle), S(0, spLively));
          dSeq(rc.armFrontRot, pri, T(-18, recoil), T(-8, rebound), T(-2, tailSettle), S(0, spLively));
          dSeq(rc.armFrontTy, pri, T(-0.4, recoil), S(0, spLively));
          dSeq(rc.foreFrontRot, pri, T(24, recoil), T(8, rebound), S(0, spLively));
          seq(rc.legBackTy, T(1.6, snap), D(hitHold, S(0, spLively)));
          rc.legBackRot.value = T(0, relax);
          seq(rc.legFrontTy, T(0.8, snap), D(hitHold, S(0, spLively)));
          seq(rc.legFrontRot, T(-14, snap), D(hitHold, S(0, spLively)));
          dSeq(rc.hatTy, pri, T(-2.4, snap), D(hitHold, S(0, spLoose)));
          dSeq(rc.hatRot, pri, T(-11 * tierRotScale, snap), D(hitHold, S(0, spLoose)));
          seq(rc.earBackRot, T(-16, snap), D(hitHold, S(0, spLoose)));
          dSeq(rc.earFrontRot, pri, T(12, snap), D(hitHold, S(0, spLoose)));
          break;
        }
        case 'joy': case 'ecstatic': {
          setActivePawL('wave'); setActivePawR('wave');
          fireVfx(VFX_CODE.sparkle_burst, 0, 0.72);
          const isEcstatic = reaction.type === 'ecstatic';
          const wind = { duration: scaleDur(isEcstatic ? CHEER.ecstaticWindMs : CHEER.windMs), easing: EASE.state };
          const rise = { duration: scaleDur(CHEER.riseMs), easing: EASE.enter };
          const fall = { duration: scaleDur(CHEER.fallMs), easing: EASE.impact };
          const settle = { duration: scaleDur(MS.quick), easing: EASE.ui };
          const apex = scaleDur(reaction.releaseMs ?? (isEcstatic ? CHEER.apexExtraMs + CHEER.landHoldMs : CHEER.apexExtraMs));
          const armLag = scaleDur(OVERLAP.secondaryMs + OVERLAP.primaryMs);
          const lift = isEcstatic ? 4.4 : Math.min(3.8, 3.2 + 0.5 * intensity);
          seq(rc.hipsScaleY, T(0.90, wind), T(isEcstatic ? 1.09 : 1.06, rise), D(apex, T(0.92, fall)), S(1, spLively));
          seq(rc.hipsTy, T(1.4, wind), T(-lift, rise), D(apex, T(0.5, fall)), S(0, spLively));
          seq(rc.torsoRot, T(-5 * rotBoost, wind), T(6.5 * rotBoost, rise), D(apex, T(-2.5 * rotBoost, fall)), S(0, spLively));
          seq(rc.headRot, T(-2.4 * rotBoost, wind), T(3.4 * rotBoost, rise), D(apex, T(1.8 * rotBoost, fall)), T(0.6 * rotBoost, settle), S(0, spLively));
          seq(rc.headPitch, T(0.14, wind), T(-0.16, rise), D(apex, T(0.06, fall)), S(0, spLively));
          seq(rc.armBackRot, T(30, wind), T(74, rise), D(apex, T(18, fall)), S(0, spPlayful));
          seq(rc.armBackTy, T(0.2, wind), T(-0.9, rise), D(apex, T(0.2, fall)), S(0, spPlayful));
          seq(rc.foreBackRot, T(22, wind), T(84, rise), D(apex, T(-4, fall)), S(0, spPlayful));
          dSeq(rc.armFrontRot, armLag, T(-14, wind), T(-104, rise), D(apex + pri, T(-24, fall)), T(-10, settle), S(0, spPlayful));
          dSeq(rc.armFrontTy, armLag, T(0.2, wind), T(-1.4, rise), D(apex + pri, T(0.0, fall)), S(0, spPlayful));
          dSeq(rc.foreFrontRot, armLag, T(8, wind), T(-128, rise), D(apex + pri, T(-14, fall)), T(-6, settle), S(0, spPlayful));
          seq(rc.legBackTy, T(0, wind), T(1.8, rise), D(apex, T(0, fall)));
          seq(rc.legFrontTy, T(0, wind), T(1.2, rise), D(apex, T(0, fall)));
          seq(rc.legBackRot, T(0, wind), T(22, rise), D(apex, T(0, fall)));
          seq(rc.legFrontRot, T(0, wind), T(-14, rise), D(apex, T(0, fall)));
          dSeq(rc.hatTy, sec, T(-2.2, rise), T(0.8, fall), S(0, spLoose));
          dSeq(rc.capeRot, sec, T(13, rise), S(0, spLoose));
          seq(rc.tailRot, T(22, rise), T(-14, { duration: scaleDur(MS.feedback), easing: EASE.ui }), S(0, spLoose));
          break;
        }
        case 'dizzy_joy': {
          setActivePawL('wave'); setActivePawR('wave');
          fireVfx(VFX_CODE.sparkle_burst, 0, 0.85);
          const coil = { duration: scaleDur(CHEER.windMs), easing: EASE.state };
          const launch = { duration: scaleDur(MS.quick), easing: EASE.enter };
          const spin = { duration: scaleDur(CREATURE_FX.spinMs), easing: EASE.move };
          const land = { duration: scaleDur(CHEER.fallMs), easing: EASE.impact };
          const spinHold = scaleDur(Math.max(MS.feedback, CREATURE_FX.spinMs - MS.quick));
          seq(rc.hipsScaleY, T(0.88, coil), T(1.10, launch), D(spinHold, T(0.89, land)), S(1, spPlayful));
          seq(rc.hipsTy, T(1.6, coil), T(-5.2, launch), D(spinHold, T(0.8, land)), S(0, spPlayful));
          seq(rc.bodyYaw, T(-0.26, coil), T(4.0, spin), T(0, { duration: 0 }));
          seq(rc.headYaw, T(-0.22, coil), T(4.0, spin), T(0, { duration: 0 }));
          seq(rc.torsoRot, T(-6 * rotBoost, coil), T(7 * rotBoost, launch), D(spinHold, T(-3 * rotBoost, land)), S(0, spPlayful));
          seq(rc.headPitch, T(0.14, coil), T(-0.18, launch), D(spinHold, T(0.08, land)), S(0, spLively));
          seq(rc.armBackRot, T(26, coil), T(88, launch), D(spinHold, T(14, land)), S(0, spPlayful));
          seq(rc.foreBackRot, T(18, coil), T(102, launch), D(spinHold, S(0, spPlayful)));
          dSeq(rc.armFrontRot, pri, T(-20, coil), T(-106, launch), D(spinHold, T(-18, land)), S(0, spPlayful));
          dSeq(rc.foreFrontRot, pri, T(-12, coil), T(-122, launch), D(spinHold, S(0, spPlayful)));
          seq(rc.legBackRot, T(0, coil), T(18, launch), D(spinHold, T(0, land)));
          seq(rc.legFrontRot, T(0, coil), T(-16, launch), D(spinHold, T(0, land)));
          dSeq(rc.hatTy, sec, T(-2.6, launch), D(spinHold, T(0.9, land)), S(0, spLoose));
          dSeq(rc.capeRot, sec, T(16, launch), D(spinHold, S(0, spLoose)));
          break;
        }
        case 'powerup': {
          setActivePawL('fist'); setActivePawR('wave');
          fireVfx(VFX_CODE.sparkle_burst, 0, 0.85);
          const charge = { duration: scaleDur(CREATURE_FX.powerupWindMs), easing: EASE.state };
          const burst = { duration: scaleDur(CREATURE_FX.powerupRiseMs), easing: EASE.pop };
          const land = { duration: scaleDur(CHEER.fallMs), easing: EASE.impact };
          const hold = scaleDur(reaction.releaseMs ?? CHEER.releaseMs);
          seq(rc.hipsScaleY, T(0.86, charge), T(1.13, burst), D(hold, T(0.92, land)), S(1, spPlayful));
          seq(rc.hipsTy, T(2.2, charge), T(-4.8, burst), D(hold, T(0.6, land)), S(0, spPlayful));
          seq(rc.torsoRot, T(-4 * rotBoost, charge), T(5.5 * rotBoost, burst), D(hold, S(0, spLively)));
          seq(rc.headPitch, T(0.18, charge), T(-0.22, burst), D(hold, S(0, spLively)));
          seq(rc.headRot, T(-4 * rotBoost, charge), T(5 * rotBoost, burst), D(hold, S(0, spLively)));
          seq(rc.armBackRot, T(36, charge), T(92, burst), D(hold, S(0, spPlayful)));
          seq(rc.foreBackRot, T(-18, charge), T(112, burst), D(hold, S(0, spPlayful)));
          dSeq(rc.armFrontRot, pri, T(-28, charge), T(-116, burst), D(hold, S(0, spPlayful)));
          dSeq(rc.foreFrontRot, pri, T(16, charge), T(-134, burst), D(hold, S(0, spPlayful)));
          dSeq(rc.earBackRot, pri, T(12, charge), T(-16, burst), D(hold, S(0, spLoose)));
          dSeq(rc.earFrontRot, sec, T(-10, charge), T(14, burst), D(hold, S(0, spLoose)));
          dSeq(rc.hatTy, sec, T(-3.0, burst), D(hold, T(0.8, land)), S(0, spLoose));
          dSeq(rc.capeRot, sec, T(18, burst), D(hold, S(0, spLoose)));
          break;
        }
        case 'entrance': {
          setActivePawL('rest'); setActivePawR('wave');
          fireVfx(VFX_CODE.dust_puff, 0, 0.42);
          const drop = { duration: scaleDur(CREATURE_FX.entranceDropMs), easing: EASE.impact };
          const bounce = { duration: scaleDur(MS.feedback), easing: EASE.enter };
          const hold = scaleDur(CREATURE_FX.entranceHoldMs);
          seq(rc.hipsTy, T(-5.2, { duration: scaleDur(HIT.snapMs), easing: EASE.enter }), T(1.8, drop), T(-1.0, bounce), S(0, spLively));
          seq(rc.hipsScaleY, T(1.08, { duration: scaleDur(HIT.snapMs), easing: EASE.enter }), T(0.86, drop), T(1.04, bounce), S(1, spLively));
          seq(rc.torsoRot, T(-5 * rotBoost, drop), T(3.5 * rotBoost, bounce), S(0, spLively));
          seq(rc.headYaw, T(0.24, bounce), D(hold, S(0, spLively)));
          seq(rc.armFrontRot, T(-88, bounce), D(hold, S(0, spPlayful)));
          seq(rc.foreFrontRot, T(-96, bounce), D(hold, S(0, spPlayful)));
          seq(rc.armBackRot, T(24, drop), D(hold, S(0, spPlayful)));
          dSeq(rc.hatTy, pri, T(-2.2, bounce), S(0, spLoose));
          break;
        }
        case 'heal': {
          setActivePawL('clap'); setActivePawR('wave');
          fireVfx(VFX_CODE.heart_pop, 0, 0.72);
          const dip = { duration: scaleDur(CREATURE_FX.reliefDipMs), easing: EASE.state };
          const floatUp = { duration: scaleDur(CREATURE_FX.healRiseMs), easing: EASE.enterSoft };
          const hold = scaleDur(MS.quick);
          const settle = { duration: scaleDur(MS.quick), easing: EASE.ui };
          seq(rc.hipsTy, T(1.6, dip), T(-4.6, floatUp), D(hold, T(0.3, settle)), S(0, spLively));
          seq(rc.hipsScaleY, T(0.91, dip), T(1.07, floatUp), D(hold, S(1, spPlayful)));
          seq(rc.headPitch, T(0.10, dip), T(-0.16, floatUp), D(hold, S(0, spLively)));
          seq(rc.headRot, T(-3 * rotBoost, dip), T(4.5 * rotBoost, floatUp), D(hold, S(0, spLively)));
          seq(rc.armBackRot, T(36, floatUp), D(hold, S(0, spPlayful)));
          seq(rc.foreBackRot, T(48, floatUp), D(hold, S(0, spPlayful)));
          dSeq(rc.armFrontRot, pri, T(-52, floatUp), D(hold, S(0, spPlayful)));
          dSeq(rc.foreFrontRot, pri, T(-68, floatUp), D(hold, S(0, spPlayful)));
          dSeq(rc.hatTy, sec, T(-1.8, floatUp), D(hold, S(0, spLoose)));
          break;
        }
        case 'pet': {
          setActivePawL('clap'); setActivePawR('cheek');
          fireVfx(VFX_CODE.heart_pop, 0, 0.65);
          const roll = { duration: scaleDur(CREATURE_FX.petRollMs), easing: EASE.ui };
          const hold = scaleDur(MS.feedback);
          seq(rc.hipsScaleY, T(0.89, roll), T(1.05, roll), S(1, spPlayful));
          seq(rc.hipsTy, T(1.6, roll), T(-1.2, roll), S(0, spLively));
          seq(rc.headRot, T(8 * rotBoost, roll), T(-7 * rotBoost, roll), T(4 * rotBoost, roll), S(0, spLively));
          seq(rc.headPitch, T(0.14, roll), T(-0.08, roll), S(0, spLively));
          seq(rc.armBackRot, T(34, roll), D(hold, S(0, spPlayful)));
          seq(rc.foreBackRot, T(48, roll), D(hold, S(0, spPlayful)));
          dSeq(rc.armFrontRot, pri, T(-48, roll), D(hold, S(0, spPlayful)));
          dSeq(rc.foreFrontRot, pri, T(-62, roll), D(hold, S(0, spPlayful)));
          seq(rc.tailRot, T(20, roll), T(-18, roll), T(12, roll), S(0, spLoose));
          break;
        }
        case 'cool': case 'confident': {
          setActivePawL('rest'); setActivePawR('point');
          fireVfx(VFX_CODE.sparkle_burst, 1, 0.52);
          const step = { duration: scaleDur(MS.feedback), easing: EASE.pop };
          const holdMove = scaleDur(MS.move), holdQ = scaleDur(MS.quick + OVERLAP.secondaryMs);
          seq(rc.headYaw, T(-0.46, step), D(holdMove, S(0, spLively)));
          seq(rc.bodyYaw, T(-0.34, step), D(holdMove, S(0, spLively)));
          seq(rc.eyewearPeek, T(1.0, step), D(holdQ, S(0, spLively)));
          seq(rc.armFrontRot, T(-118, step), D(holdQ, S(0, spPlayful)));
          seq(rc.armFrontTy, T(-8, step), D(holdQ, S(0, spPlayful)));
          seq(rc.foreFrontRot, T(-96, step), D(holdQ, S(0, spPlayful)));
          seq(rc.hipsScaleY, T(0.93, step), T(1.05, step), S(1, spPlayful));
          break;
        }
        case 'relief': {
          setActivePawL('rest'); setActivePawR('cheek');
          const inhale = { duration: scaleDur(CREATURE_FX.reliefInhaleMs), easing: EASE.enterSoft };
          const exhale = { duration: scaleDur(MS.move), easing: EASE.ui };
          const hold = scaleDur(CREATURE_FX.reliefHoldMs);
          seq(rc.hipsScaleY, T(1.06, inhale), T(0.91, exhale), D(hold, S(1, spLoose)));
          seq(rc.hipsTy, T(-1.4, inhale), T(2.4, exhale), D(hold, S(0, spLoose)));
          seq(rc.torsoRot, T(2.5 * rotBoost, inhale), T(-4.5 * rotBoost, exhale), D(hold, S(0, spLoose)));
          seq(rc.headPitch, T(-0.10, inhale), T(0.22, exhale), D(hold, S(0, spLoose)));
          seq(rc.headRot, T(-2 * rotBoost, inhale), T(6 * rotBoost, exhale), D(hold, S(0, spLoose)));
          seq(rc.armFrontRot, T(-24, inhale), T(-72, exhale), D(hold, S(0, spPlayful)));
          seq(rc.foreFrontRot, T(-16, inhale), T(-84, exhale), D(hold, S(0, spPlayful)));
          dSeq(rc.armBackRot, pri, T(10, inhale), T(-12, exhale), D(hold, S(0, spLoose)));
          dSeq(rc.earBackRot, pri, T(-6, inhale), T(14, exhale), D(hold, S(0, spLoose)));
          dSeq(rc.earFrontRot, sec, T(4, inhale), T(-10, exhale), D(hold, S(0, spLoose)));
          break;
        }
        case 'hint': {
          setActivePawL('rest'); setActivePawR('point');
          fireVfx(VFX_CODE.sparkle_burst, 1, 0.52);
          const dip = { duration: scaleDur(PHASE.uiGatherMs), easing: EASE.state };
          const snap = { duration: scaleDur(MS.feedback), easing: EASE.pop };
          const hold = scaleDur(CREATURE_FX.hintHoldMs);
          seq(rc.hipsScaleY, T(0.94, dip), T(1.07, snap), D(hold, S(1, spLively)));
          seq(rc.hipsTy, T(0.9, dip), T(-1.8, snap), D(hold, S(0, spLively)));
          seq(rc.headRot, T(-3 * rotBoost, dip), T(11.5 * rotBoost, snap), D(hold, S(0, spLively)));
          seq(rc.headYaw, T(0.36, snap), D(hold, S(0, spLively)));
          seq(rc.headPitch, T(-0.14, snap), D(hold, S(0, spLively)));
          seq(rc.armFrontRot, T(-114, snap), D(hold, S(0, spPlayful)));
          seq(rc.armFrontTy, T(-6.5, snap), D(hold, S(0, spPlayful)));
          seq(rc.foreFrontRot, T(-128, snap), D(hold, S(0, spPlayful)));
          seq(rc.earBackRot, T(-14, snap), D(hold, S(0, spLoose)));
          dSeq(rc.earFrontRot, pri, T(18, snap), D(hold, S(0, spLoose)));
          dSeq(rc.hatTy, pri, T(-1.6, snap), D(hold, S(0, spLoose)));
          break;
        }
        case 'silly': {
          setActivePawL('wave'); setActivePawR('cheek');
          const beat = { duration: scaleDur(MS.feedback), easing: EASE.pop };
          const hold = scaleDur(MS.quick);
          seq(rc.hipsTx, T(-2.2, beat), T(2.4, beat), T(-1.2, beat), S(0, spPlayful));
          seq(rc.hipsScaleY, T(0.92, beat), T(1.07, beat), T(0.95, beat), S(1, spPlayful));
          seq(rc.headRot, T(11 * rotBoost, beat), T(-9 * rotBoost, beat), T(6 * rotBoost, beat), S(0, spPlayful));
          seq(rc.headYaw, T(0.28, beat), T(-0.24, beat), S(0, spLively));
          seq(rc.armBackRot, T(76, beat), D(hold, S(0, spPlayful)));
          seq(rc.foreBackRot, T(88, beat), D(hold, S(0, spPlayful)));
          dSeq(rc.armFrontRot, pri, T(-94, beat), D(hold, S(0, spPlayful)));
          dSeq(rc.armFrontTy, pri, T(-5.5, beat), D(hold, S(0, spPlayful)));
          dSeq(rc.foreFrontRot, pri, T(26, beat), D(hold, S(0, spPlayful)));
          seq(rc.tailRot, T(20, beat), T(-18, beat), S(0, spLoose));
          break;
        }
      }
    }, [reaction, animate, quiet, reducedMotion, appActive, safeTimeScale, character.massClass, isCompact, streak, simBuf, vfxBuf, vfxTick, rc, setActiveReaction, setActivePawL, setActivePawR, scheduleArmSettleRelease]);

    useEffect(() => {
      if (!appActive || reducedMotion) {
        cancelReactionChannels(rc);
        if (armSettleTimerRef.current) { clearTimeout(armSettleTimerRef.current); armSettleTimerRef.current = null; }
        setLiveArmsLatched(false);
      }
    }, [appActive, reducedMotion, rc]);

    useEffect(() => () => {
      if (reactionTimerRef.current) { clearTimeout(reactionTimerRef.current); reactionTimerRef.current = null; }
      if (armSettleTimerRef.current) { clearTimeout(armSettleTimerRef.current); armSettleTimerRef.current = null; }
      cancelReactionChannels(rc);
    }, [rc]);

    const compiledEmote = useMemo(() => compileEmoteForWorklet(emote), [emote]);
    const compiledEmoteSV = useSharedValue<CompiledEmote | null>(compiledEmote);
    const emoteElapsedMsSV = useSharedValue<number>(0);

    const prevEmoteRef = useRef<EmoteDef | null | undefined>(emote);
    const prevEmotePlayIdRef = useRef<number>(emotePlayId);
    useEffect(() => {
      compiledEmoteSV.value = compiledEmote;
      emoteElapsedMsSV.value = 0;
      simBuf.value[41] = -1;
      const hadEmote = prevEmoteRef.current != null;
      const emoteChanged = prevEmoteRef.current !== emote || prevEmotePlayIdRef.current !== emotePlayId;
      prevEmoteRef.current = emote;
      prevEmotePlayIdRef.current = emotePlayId;
      if (emote) {
        if (armSettleTimerRef.current) { clearTimeout(armSettleTimerRef.current); armSettleTimerRef.current = null; }
        setLiveArmsLatched(true);
      } else if (hadEmote && !activeReactionRef.current) {
        if (shouldRunLiveLoop) scheduleArmSettleRelease(Math.max(16, Math.round(360 / safeTimeScale)));
        else setLiveArmsLatched(false);
      }
      if (emote || emoteChanged) {
        setEmoteEmotion(getInitialEmoteEmotion(emote));
        setActivePawL(getInitialEmotePaw(emote, 'pawL'));
        setActivePawR(getInitialEmotePaw(emote, 'pawR'));
      }
    }, [compiledEmote, emote, emotePlayId, compiledEmoteSV, emoteElapsedMsSV, simBuf, setActivePawL, setActivePawR, shouldRunLiveLoop, safeTimeScale, scheduleArmSettleRelease]);

    useEffect(() => {
      if (!emote || !shouldRunLiveLoop) return;
      const timers: ReturnType<typeof setTimeout>[] = [];
      let cancelled = false;
      const scaledDurationMs = Math.max(80, Math.round(emote.durationMs / safeTimeScale));
      const schedulePass = (isFirstPass: boolean) => {
        if (cancelled) return;
        if (!isFirstPass) {
          setEmoteEmotion(getInitialEmoteEmotion(emote));
          setActivePawL(getInitialEmotePaw(emote, 'pawL'));
          setActivePawR(getInitialEmotePaw(emote, 'pawR'));
        }
        for (const kf of emote.keyframes) {
          if (!kf.emotion && !kf.pawL && !kf.pawR) continue;
          const delayMs = Math.round((kf.t * emote.durationMs) / safeTimeScale);
          if (delayMs > 0) {
            timers.push(setTimeout(() => {
              if (cancelled) return;
              if (kf.emotion) setEmoteEmotion(kf.emotion);
              if (kf.pawL) setActivePawL(kf.pawL);
              if (kf.pawR) setActivePawR(kf.pawR);
            }, delayMs));
          }
        }
        if (emote.loop) timers.push(setTimeout(() => schedulePass(false), scaledDurationMs));
      };
      schedulePass(true);
      return () => { cancelled = true; for (const t of timers) clearTimeout(t); };
    }, [emote, emotePlayId, shouldRunLiveLoop, safeTimeScale, setActivePawL, setActivePawR]);

    const breathHz = (1000 / Math.max(800, character.motion.breathCycleMs)) * personality.tempoScale;
    const tailHz = (1000 / Math.max(500, character.motion.tailCycleMs)) * personality.tempoScale;
    const breathAmp = Math.min(IDLE_LOOP.creatureBreathMax, character.motion.breathIntensity) * personality.squashElasticity;
    const { earSwayDeg: earAmp, tailWagDeg: tailAmp, idleTiltDeg: tiltAmp } = character.motion;
    const additiveTilt = personality.defaultAdditiveTilt;
    const pb = emotionMeta.poseBias;
    const biasHeadRot = pb?.headTiltDeg ?? 0, biasTorsoRot = pb?.torsoTiltDeg ?? 0, biasEarRot = pb?.earTiltDeg ?? 0;
    const biasSquashY = pb?.squashY ?? 1;
    const biasArmLRot = pb?.armLRotDeg ?? 0, biasForeLRot = pb?.foreLRotDeg ?? 0;
    const biasArmRRot = pb?.armRRotDeg ?? 0, biasForeRRot = pb?.foreRRotDeg ?? 0;

    const hasExternalGaze = gazeOffset !== undefined;
    const extGazeX = gazeOffset?.x ?? 0, extGazeY = gazeOffset?.y ?? 0;
    const hasBlinkOverride = blinkStageOverride !== undefined;
    const blinkOverrideVal = blinkStageOverride === 2 ? 1 : blinkStageOverride === 1 ? 0.52 : 0;

    const emotionFaceMode =
      resolvedEmotion === 'ecstatic_joy' || resolvedEmotion === 'victory_proud' || resolvedEmotion === 'powerup_hype' || resolvedEmotion === 'fired_up' ? 1
      : resolvedEmotion === 'pain_wince' || resolvedEmotion === 'urgent_sweat' || resolvedEmotion === 'mistake_oops' ? 2
      : resolvedEmotion === 'cool_shades' || resolvedEmotion === 'confident' || resolvedEmotion === 'counter_parry' ? 3
      : resolvedEmotion === 'sleepy_doze' || resolvedEmotion === 'defeat_slump' ? 4 : 0;

    const moodRateMult =
      mood === 'victory' || mood === 'urgent' ? 1.55 : mood === 'anticipation' ? 1.35 : mood === 'streak' ? 1.25 : mood === 'sleepy' || mood === 'defeat' ? 0.58 : 1.0;

    useEffect(() => {
      if (shouldRunLiveLoop) return;
      if (scrubSample) {
        const nextFace = makeNeutralFaceBuffer();
        const theta = scrubSample.volumetric.headYaw * (Math.PI / 2);
        const ySin = Math.sin(theta), yCos = Math.cos(theta);
        nextFace[FACE_BUF.faceTx] = ySin * 8.4;
        nextFace[FACE_BUF.faceTy] = scrubSample.volumetric.headPitch * 4.2;
        nextFace[FACE_BUF.faceScaleX] = 0.58 + 0.42 * Math.max(0, yCos);
        nextFace[FACE_BUF.faceScaleY] = 1;
        nextFace[FACE_BUF.blinkL] = hasBlinkOverride ? blinkOverrideVal : scrubSample.face.blink;
        nextFace[FACE_BUF.blinkR] = hasBlinkOverride ? blinkOverrideVal : scrubSample.face.blink;
        nextFace[FACE_BUF.gazeX] = hasExternalGaze ? extGazeX : scrubSample.face.gazeX;
        nextFace[FACE_BUF.gazeY] = hasExternalGaze ? extGazeY : scrubSample.face.gazeY;
        nextFace[FACE_BUF.pupilScale] = scrubSample.face.pupilScale;
        nextFace[FACE_BUF.browLTy] = scrubSample.face.browLTy;
        nextFace[FACE_BUF.browLRot] = scrubSample.face.browLRot;
        nextFace[FACE_BUF.browRTy] = scrubSample.face.browRTy;
        nextFace[FACE_BUF.browRRot] = scrubSample.face.browRRot;
        nextFace[FACE_BUF.mouthOpen] = scrubSample.face.mouthOpen;
        nextFace[FACE_BUF.mouthWidth] = scrubSample.face.mouthWidth;
        nextFace[FACE_BUF.cheekLift] = scrubSample.face.cheekLift;
        faceBuf.value = nextFace;
        volBuf.value = [ySin, yCos, scrubSample.volumetric.headPitch, scrubSample.volumetric.bodyYaw, yCos < -0.18 ? 1 : 0, scrubSample.face.eyewearPeek, 0, 1, 0];
        pinBuf.value = [scrubSample.pinFootL ? 1 : 0, scrubSample.pinFootR ? 1 : 0];
        frameTick.value = (frameTick.value + 1) % 1000000;
        return;
      }
      const nextBuf = makeEmptyBoneBuffer();
      if (!silhouette && !quiet) {
        nextBuf[4] = biasSquashY;
        nextBuf[3] = 1 / Math.max(0.75, Math.min(1.25, biasSquashY));
        nextBuf[7] = biasTorsoRot;
        nextBuf[12] = biasHeadRot;
        nextBuf[BONE_INDEX.earBack * 5 + 2] = biasEarRot;
        nextBuf[BONE_INDEX.earFront * 5 + 2] = -biasEarRot * 0.85;
      }
      const restTheta = restingHeadYaw * (Math.PI / 2);
      const restYSin = Math.sin(restTheta), restYCos = Math.cos(restTheta);
      const restAbsCos = Math.abs(restYCos), restTighten = 1 - restAbsCos;
      const restPosY = restYSin > 0 ? restYSin : 0;
      const restNegY = restYSin < 0 ? -restYSin : 0;
      const restBySin = Math.sin(restingBodyYaw * (Math.PI / 2));
      if (isRightStance) {
        nextBuf[10] += restYSin * 1.45;
        nextBuf[13] *= 0.94 + 0.06 * restAbsCos;
        nextBuf[50] += restTighten * 2.6 + restNegY * 2.4;
        nextBuf[53] *= Math.max(0.76, 0.78 + 0.22 * restAbsCos + restPosY * 0.08 - restNegY * 0.05);
        nextBuf[55] += -restTighten * 2.6 - restPosY * 2.4;
        nextBuf[58] *= Math.max(0.76, 0.78 + 0.22 * restAbsCos + restNegY * 0.08 - restPosY * 0.05);
        nextBuf[60] += restYSin * 3.8;
        nextBuf[62] += restYSin * 4.5;
        nextBuf[65] -= restBySin * 3.5;
      }
      boneBuf.value = nextBuf;
      const nextFace = makeNeutralFaceBuffer();
      if (isRightStance) {
        const s2 = restYSin * restYSin;
        nextFace[FACE_BUF.faceTx] = restYSin * (8.5 + 4.5 * s2);
        nextFace[FACE_BUF.faceScaleX] = Math.max(0.34, Math.pow(restYCos, 0.58));
      }
      nextFace[FACE_BUF.blinkL] = hasBlinkOverride ? blinkOverrideVal : 0;
      nextFace[FACE_BUF.blinkR] = hasBlinkOverride ? blinkOverrideVal : 0;
      nextFace[FACE_BUF.gazeX] = hasExternalGaze ? extGazeX : restingGazeBiasX;
      nextFace[FACE_BUF.gazeY] = hasExternalGaze ? extGazeY : 0;
      faceBuf.value = nextFace;
      volBuf.value = [restYSin, restYCos, 0, restingBodyYaw, 0, 0, 0, 1, 0];
      pinBuf.value = [1, 1];
      frameTick.value = (frameTick.value + 1) % 1000000;
    }, [shouldRunLiveLoop, scrubSample, silhouette, quiet, biasSquashY, biasTorsoRot, biasHeadRot, biasEarRot, hasBlinkOverride, blinkOverrideVal, hasExternalGaze, extGazeX, extGazeY, isRightStance, restingHeadYaw, restingBodyYaw, restingGazeBiasX, boneBuf, faceBuf, volBuf, pinBuf, frameTick]);

    // Extract reaction shared values as flat local bindings for zero-overhead worklet capture
    const {
      hipsTx: hipsReactTx, hipsTy: hipsReactTy, hipsRot: hipsReactRot, hipsScaleY: hipsReactScaleY,
      torsoRot: torsoReactRot, headRot: headReactRot, headTy: headReactTy,
      armFrontRot: armFrontReactRot, armFrontTy: armFrontReactTy, armFrontReach: armFrontReactReach,
      armBackRot: armBackReactRot, armBackTy: armBackReactTy, foreFrontRot: forearmFrontReactRot, foreBackRot: forearmBackReactRot,
      legBackTy: legBackReactTy, legBackRot: legBackReactRot, legFrontTy: legFrontReactTy, legFrontRot: legFrontReactRot,
      earBackRot: earBackReactRot, earFrontRot: earFrontReactRot,
      tailRot: tailReactRot,
      headYaw: headYawReact, headPitch: headPitchReact, bodyYaw: bodyYawReact, eyewearPeek: eyewearPeekReact,
    } = rc;

    // Decoupled storybook cadence (16fps idle/hurt, 20fps attack/parry, 8fps sleepy/KO) while keeping root
    // reaction kinematics & VFX at 60fps; smooth mode preserves battery-frugal 12fps idle and 60fps emotes.
    const isStorybookCadence = cadence === 'storybook';
    const isSleepyOrKo =
      healthState === 'knocked_out' ||
      mood === 'sleepy' ||
      resolvedEmotion === 'sleepy_doze' ||
      resolvedEmotion === 'dizzy_ko';
    const isAttackAction =
      activeReaction === 'throw' ||
      activeReaction === 'parry' ||
      activeReaction === 'perfect_parry';
    const storybookFps = isSleepyOrKo ? 8 : isAttackAction ? 20 : 16;
    const storybookStepSec = 1 / storybookFps;

    const isActionActive = Boolean(emote || activeReaction);
    const useStaticIdleArms = !isActionActive && !liveArmsLatched;
    const hasActiveAction = Boolean(isActionActive || liveArmsLatched || safeTimeScale !== 1);
    const rigTargetFps = hasActiveAction
      ? 60
      : isStorybookCadence
        ? storybookFps
        : RIG_STEP_FPS;

    /* -------------------------------------------------------------------- */
    /* SINGLE UI-THREAD STEPPED POSE / 60 FPS KINEMATICS & VFX (0 Allocs!)  */
    /* -------------------------------------------------------------------- */
    useGuardedFrameCallback(
      (frameInfo) => {
        'worklet';
        const dtMs = frameInfo.timeSincePreviousFrame;
        if (dtMs === null || dtMs <= 0) return;
        const clampedMs = (dtMs > 110 ? 110 : dtMs) * safeTimeScale;
        const rawDt = clampedMs / 1000;

        const sim = simBuf.value;
        const vfx = vfxBuf.value;
        const vfxGroundActive = stepVfxChannel(vfx, 0, rawDt, 0.48);
        const vfxAirActive = stepVfxChannel(vfx, 6, rawDt, 0.68);
        const vfxActive = vfxGroundActive || vfxAirActive;

        const rawElapsedSec = (sim[3] + rawDt) % 10000;
        sim[3] = rawElapsedSec;

        if (shouldLineBoil) {
          const nextBoil = Math.floor(rawElapsedSec * 6) & 1;
          if (boilParity.value !== nextBoil) boilParity.value = nextBoil;
        }

        if (sim[67] > 0) {
          sim[67] -= rawDt;
          if (sim[67] <= 0) {
            sim[67] = 0;
            sim[66] = 1;
          }
        }

        const em = compiledEmoteSV.value;
        let emNextMs = 0;
        const hasEmote = em !== null;
        if (em !== null) {
          emNextMs = emoteElapsedMsSV.value + clampedMs;
          if (em.loop) emNextMs = emNextMs % em.durationMs;
          else if (emNextMs > em.durationMs) emNextMs = em.durationMs;
          emoteElapsedMsSV.value = emNextMs;
        }

        sim[64] += rawDt;
        const forceCommit = sim[66] >= 0.5;
        if (isStorybookCadence && sim[4] >= 0.5 && !forceCommit) {
          if (sim[64] < storybookStepSec - 0.002) {
            if (vfxActive) vfxTick.value = (vfxTick.value + 1) % 1000000;
            return;
          }
        }
        if (forceCommit) sim[66] = 0;

        const dt = sim[4] < 0.5 ? rawDt : sim[64] > 0.16 ? 0.16 : sim[64];
        sim[64] = 0;
        const elapsedSec = isStorybookCadence
          ? Math.floor(rawElapsedSec * storybookFps) * storybookStepSec
          : rawElapsedSec;

        const bPhase = (sim[0] + TAU * breathHz * moodRateMult * dt) % TAU;
        const wPhase = (sim[1] + TAU * tailHz * moodRateMult * dt) % TAU;
        const sPhase = (sim[2] + TAU * breathHz * IDLE_LOOP.goldenSwayRatio * moodRateMult * dt) % TAU;
        sim[0] = bPhase; sim[1] = wPhase; sim[2] = sPhase;

        let emT = 0;
        if (em !== null) {
          const effectiveEmMs = isStorybookCadence
            ? Math.floor((emNextMs / 1000) * storybookFps) * storybookStepSec * 1000
            : emNextMs;
          emT = em.loop
            ? (((effectiveEmMs % em.durationMs) + em.durationMs) % em.durationMs) / em.durationMs
            : Math.min(1, effectiveEmMs / em.durationMs);
          const prevT = sim[41];
          const wrapped = prevT > emT + 0.2;
          for (let i = 0; i < em.vfxTimes.length; i++) {
            const vt = em.vfxTimes[i];
            const crossed = prevT < 0 ? vt <= emT + 0.002 : wrapped ? vt <= emT + 0.002 || vt > prevT : vt > prevT && vt <= emT + 0.002;
            if (crossed) {
              const kind = em.vfxKinds[i];
              const durSec = kind === 4 || kind === 5 || kind === 8 ? 0.68 : kind === 2 || kind === 7 ? 0.36 : 0.48;
              triggerWorkletVfx(vfx, kind, em.vfxSides[i], durSec);
            }
          }
          sim[41] = emT;
        }

        const bNorm = bPhase / TAU;
        let breathWave = -1;
        if (bNorm < 0.35) { const u = bNorm / 0.35; breathWave = -1 + 2 * (1 - (1 - u) * (1 - u)); }
        else if (bNorm < 0.45) breathWave = 1;
        else if (bNorm < 0.9) { const u = (bNorm - 0.45) / 0.45; breathWave = 1 - 2 * (u * u * (3 - 2 * u)); }

        const swaySin = Math.sin(sPhase);
        const wagSin = Math.sin(wPhase);
        const headLagSin = Math.sin(bPhase - OVERLAP.headRad);
        const earLeftLagSin = Math.sin(bPhase - OVERLAP.leftAppendageRad);
        const earRightLagSin = Math.sin(bPhase - OVERLAP.rightAppendageRad);
        const capeLagSin = Math.sin(sPhase - OVERLAP.cloakTipRad);

        // ---- Duolingo 6x6 Combinatorial Idle Scheduler ----
        let idleHeadYaw = 0, idleHeadPitch = 0, idleBodyYaw = 0, idleHeadRot = 0;
        let idleGazeX = 0, idleGazeY = 0, idlePupil = 1;
        let idleBrowLTy = 0, idleBrowLRot = 0, idleMouthOpen = 0, idleMouthWidth = 1, idleCheekLift = 0;
        let idleBodyTx = 0, idleBodyTy = 0, idleBodyRot = 0, idleBodySy = 1;
        let idleArmLRot = 0, idleForeLRot = 0, idleArmRRot = 0, idleForeRRot = 0;
        let idleLegLTy = 0, idleLegLRot = 0, idleLegRTy = 0, idleLegRRot = 0;
        let idleEarLBonus = 0, idleEarRBonus = 0;

        if (!hasEmote && !quiet) {
          sim[34] -= dt;
          if (sim[34] <= 0) {
            sim[34] = 1.3 + nextWorkletUnit(sim) * 1.4;
            sim[35] = (nextWorkletUnit(sim) - 0.5) * 1.1;
            sim[36] = (nextWorkletUnit(sim) - 0.5) * 0.55;
          }
          if (sim[27] > 0) {
            sim[27] -= dt;
            if (sim[27] <= 0) {
              sim[24] = Math.floor(nextWorkletUnit(sim) * 6) % 6;
              sim[25] = 0;
              sim[26] = 1.25 + nextWorkletUnit(sim) * 0.5;
              if (canCurrentStateBlink && (sim[24] === 0 || sim[24] === 3) && nextWorkletUnit(sim) < 0.45) sim[33] = 0;
            }
          } else {
            sim[25] += dt;
            const u = sim[25] / (sim[26] > 0.2 ? sim[26] : 1.3);
            if (u >= 1) {
              sim[27] = 1.45 + nextWorkletUnit(sim) * 1.5;
            } else {
              const env = Math.sin(u * Math.PI);
              const eyeLead = Math.sin(Math.min(1, u * 1.1) * Math.PI);
              const hKind = sim[24];
              if (hKind === 0) {
                idleGazeX = 0.72 * eyeLead; idleHeadYaw = 0.32 * env; idleBodyYaw = 0.16 * env; idleHeadRot = 3.8 * env; idleEarRBonus = 8 * env;
              } else if (hKind === 1) {
                idleGazeX = -0.72 * eyeLead; idleHeadYaw = -0.32 * env; idleBodyYaw = -0.16 * env; idleHeadRot = -4.2 * env;
                idleBrowLTy = -1.2 * env; idleBrowLRot = -5 * env; idleEarLBonus = 10 * env;
              } else if (hKind === 2) {
                idleCheekLift = 1.4 * env; idleMouthWidth = 1 + 0.12 * env; idleHeadPitch = -0.1 * env; idleHeadRot = Math.sin(u * TAU) * 3.5 * env;
              } else if (hKind === 3) {
                idlePupil = 1 + 0.12 * env; idleHeadRot = 4.6 * env; idleCheekLift = 0.8 * env;
              } else if (hKind === 4) {
                idleGazeY = -0.65 * eyeLead; idleHeadPitch = -0.22 * env; idleEarLBonus = -8 * env; idleEarRBonus = 8 * env; idleHeadRot = Math.sin(u * TAU * 1.5) * 2.2 * env;
              } else {
                idleGazeX = 0.65 * eyeLead; idleHeadYaw = -0.24 * env; idleHeadRot = -3.4 * env; idleMouthWidth = 1 + 0.12 * env;
              }
            }
          }

          if (sim[31] > 0) {
            sim[31] -= dt;
            if (sim[31] <= 0) {
              sim[28] = Math.floor(nextWorkletUnit(sim) * 6) % 6;
              sim[29] = 0;
              sim[30] = speciesCode === 5 ? 1.45 + nextWorkletUnit(sim) * 0.55 : 1.15 + nextWorkletUnit(sim) * 0.5;
            }
          } else {
            sim[29] += dt;
            const u = sim[29] / (sim[30] > 0.2 ? sim[30] : 1.3);
            if (u >= 1) {
              sim[31] = speciesCode === 5 ? 0.95 + nextWorkletUnit(sim) * 1.15 : 1.2 + nextWorkletUnit(sim) * 1.5;
            } else {
              const env = Math.sin(u * Math.PI);
              const bKind = sim[28];
              if (speciesCode === 5) {
                const bell = env * env;
                if (bKind === 0 || bKind === 3) {
                  idleBodyTy = -3.0 * bell; idleBodyTx = Math.sin(u * TAU) * 1.6 * env; idleBodyRot = Math.sin(u * TAU) * 3.2 * env;
                  idleBodySy = 1 + 0.045 * bell; idleHeadRot = -Math.sin(u * TAU - 0.5) * 4.5 * env;
                  idleLegLTy = -1.2 * bell; idleLegRTy = -1.2 * bell; idleLegLRot = 9 * Math.sin(u * TAU) * bell; idleLegRRot = -idleLegLRot;
                  idleArmLRot = 18 * bell; idleArmRRot = -14 * bell; idleEarLBonus += 9 * bell; idleEarRBonus -= 9 * bell;
                } else if (bKind === 1) {
                  const sway = Math.sin(u * TAU);
                  idleBodyRot = sway * 3.0 * env; idleHeadRot = -sway * 4.2 * env; idleBodySy = 1 + Math.sin(u * TAU * 2) * 0.025 * env;
                  idleArmLRot = 11 * env; idleArmRRot = -6 * env; idleCheekLift = Math.max(idleCheekLift, 1.3 * env);
                  idleMouthWidth = Math.max(idleMouthWidth, 1 + 0.1 * env); idleEarLBonus += sway * 7 * env; idleEarRBonus += sway * 7 * env;
                } else if (bKind === 2) {
                  idleBodySy = 1 + 0.05 * bell; idleBodyTy = -1.4 * bell; idleHeadPitch = Math.min(idleHeadPitch, -0.14 * bell);
                  idleCheekLift = Math.max(idleCheekLift, 1.2 * bell); idleEarLBonus += 11 * bell; idleEarRBonus -= 11 * bell;
                  idleArmLRot = 16 * bell; idleArmRRot = -10 * bell;
                  if (u >= 0.28 && u < 0.36 && vfx[6] === 0) triggerWorkletVfx(vfx, VFX_CODE.bubble_float, sim[32] % 2 === 0 ? 1 : -1, 1.38);
                } else if (bKind === 4) {
                  idleBodyTy = -2.4 * bell; idleBodySy = 1 + Math.sin(u * TAU) * 0.045 * env;
                  idleArmLRot = 21 * bell; idleArmRRot = -13 * bell; idleLegLTy = -1.4 * bell; idleLegRTy = -1.4 * bell;
                }
              } else if (bKind === 0) {
                idleBodyTx = 2.4 * env; idleBodyRot = 3.2 * env;
                idleLegLTy = -2.8 * Math.sin(u * Math.PI * 2 > Math.PI ? 0 : u * Math.PI * 2);
                idleLegLRot = 12 * env; idleArmLRot = 24 * env;
              } else if (bKind === 1) {
                const tapL = Math.max(0, Math.sin(u * TAU * 2)), tapR = Math.max(0, -Math.sin(u * TAU * 2));
                idleArmLRot = 26 * tapL; idleForeLRot = -28 * tapL; idleArmRRot = -26 * tapR; idleForeRRot = 28 * tapR;
              } else if (bKind === 2) {
                idleBodySy = 1 + 0.038 * env; idleArmLRot = 38 * env; idleArmRRot = -28 * env; idleForeLRot = -18 * env; idleForeRRot = 12 * env;
              } else if (bKind === 3) {
                const sHop = Math.sin(u * Math.PI), hop = sHop * sHop;
                if (speciesCode === 1) {
                  if (u < 0.35) { const q = u / 0.35; idleEarRBonus += q * q * (3 - 2 * q) * 24; }
                  else if (u < 0.68) { const q = (u - 0.35) / 0.33; idleEarRBonus += 24 - q * q * (3 - 2 * q) * 34; }
                  else { const q = (u - 0.68) / 0.32; idleEarRBonus += -10 * (1 - q * q * (3 - 2 * q)); }
                } else if (speciesCode === 2) {
                  idleBodyRot = Math.sin(u * TAU) * 5.2; idleEarLBonus += Math.sin(u * TAU * 2) * 11; idleEarRBonus -= Math.sin(u * TAU * 2 + 0.9) * 11;
                } else if (speciesCode === 3) {
                  idleArmLRot = 25 * env; idleArmRRot = -16 * env; idleBodyRot = Math.sin(u * TAU) * 3.8 * env;
                } else if (speciesCode === 4) {
                  idleBodyTy = -2.4 * hop; idleBodySy = 1 + (hop - 0.35) * 0.065;
                } else if (speciesCode === 6) {
                  idleBodySy = 1 - 0.09 * env; idleBodyTy = 1.6 * env; idleHeadPitch = 0.22 * env; idleArmLRot = -16 * env; idleArmRRot = 10 * env;
                } else if (speciesCode === 7) {
                  idleBodySy = 1 + 0.06 * env; idleHeadPitch = -0.18 * env; idleMouthOpen = Math.max(0, sHop * 0.42);
                  idleArmLRot = 28 * env; idleArmRRot = -18 * env; idleEarLBonus -= 8 * env; idleEarRBonus += 6 * env;
                } else if (speciesCode === 8) {
                  idleBodyTy = -2.2 * hop; idleBodySy = 1 + (hop - 0.35) * 0.1; idleCheekLift = 1.4 * env;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 14 * env; idleEarRBonus -= Math.sin(u * TAU * 2 + 0.6) * 14 * env;
                } else if (speciesCode === 9) {
                  idleHeadYaw = Math.sin(u * TAU) * 0.34; idleArmLRot = -24 * env; idleForeLRot = 24 * Math.sin(u * TAU * 2) * env;
                  idleArmRRot = 16 * env; idleForeRRot = -20 * Math.sin(u * TAU * 2 - 0.6) * env; idleEarLBonus += Math.sin(u * TAU * 2) * 14;
                } else if (speciesCode === 10) {
                  const wL = Math.sin(u * TAU * 2), wR = Math.sin(u * TAU * 2 - 1.1);
                  idleArmLRot = 28 * wL * env; idleForeLRot = -20 * wR * env; idleArmRRot = -28 * wR * env; idleForeRRot = 20 * wL * env;
                  idleHeadRot = Math.sin(u * TAU) * 5.2 * env;
                } else if (speciesCode === 11) {
                  idleBodySy = 1 + 0.045 * env; idleBodyRot = Math.sin(u * TAU) * 2.2 * env;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 8 * env; idleEarRBonus -= Math.sin(u * TAU * 2 + 0.5) * 8 * env;
                } else if (speciesCode === 12) {
                  idleBodySy = 1 - 0.04 * env; idleHeadPitch = 0.24 * env; idleHeadRot = Math.sin(u * TAU) * 4.2 * env; idleBodyRot = Math.sin(u * TAU) * 2.0 * env;
                } else if (speciesCode === 13) {
                  const sBeat = Math.sin(u * TAU * 1.5);
                  const beat = sBeat * sBeat;
                  idleBodyTy = -3.2 * beat; idleBodySy = 1 + (beat - 0.35) * 0.09;
                  idleEarLBonus += Math.sin(u * TAU * 3) * 16 * env; idleEarRBonus -= Math.sin(u * TAU * 3 + 0.7) * 16 * env;
                  idleLegLTy = -2.2 * Math.max(0, sBeat); idleLegRTy = -2.2 * Math.max(0, -sBeat);
                } else if (speciesCode === 14) {
                  idleBodyTy = -2.6 * hop; idleBodySy = 1 + (hop - 0.35) * 0.08; idleHeadRot = Math.sin(u * TAU) * 5.8 * env;
                  idleArmLRot = 26 * Math.sin(u * TAU * 1.5) * env; idleArmRRot = -26 * Math.sin(u * TAU * 1.5 - 0.8) * env;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 12 * env; idleEarRBonus -= Math.sin(u * TAU * 2 + 0.6) * 12 * env;
                } else {
                  idleEarLBonus += Math.sin(u * TAU * 2) * 18 * (u < 0.5 ? 1 : 0); idleBodySy = 1 + 0.06 * env;
                }
              } else if (bKind === 4) {
                const hopLift = env * env * env;
                idleBodyTy = -2.8 * hopLift; idleBodySy = 1 - 0.05 * Math.sin(u * TAU) * env;
                idleArmLRot = 46 * hopLift; idleForeLRot = 56 * hopLift; idleArmRRot = -34 * hopLift; idleForeRRot = -42 * hopLift;
              }
            }
          }
        }

        // ---- Cartoon Blink Curve ----
        let autoBlink = 0;
        if (sim[33] >= 0) {
          sim[33] += dt;
          autoBlink = evalBlinkCurve(sim[33]);
          if (sim[33] >= BLINK_TOTAL_S + 0.02) {
            if (sim[43] === 1) { sim[43] = 0; sim[33] = -(BLINK.doubleGapMs / 1000); }
            else sim[33] = -2.8 - nextWorkletUnit(sim) * 1.4;
          }
        } else if (sim[33] > -8 && !hasEmote && canCurrentStateBlink && !quiet) {
          sim[33] += dt;
          if (sim[33] >= 0) sim[33] = 0;
        }

        const buf = boneBuf.value;
        if (buf) {
          if (em !== null) {
            for (let b = 0; b < BONE_COUNT; b++) sampleCompiledBoneInto(em.tracks[b], emT, buf, b * 5);
          } else {
            for (let i = 0; i < BONE_COUNT; i++) {
              const o = i * 5;
              buf[o] = 0; buf[o + 1] = 0; buf[o + 2] = 0; buf[o + 3] = 1; buf[o + 4] = 1;
            }
          }

          const idleScale = hasEmote ? 0.18 : 1;
          const targetBiasSy = hasEmote ? 1 : biasSquashY;
          const targetBiasTorso = hasEmote ? 0 : biasTorsoRot;
          const targetBiasHead = hasEmote ? 0 : biasHeadRot;
          const targetBiasEar = hasEmote ? 0 : biasEarRot;
          if (sim[4] < 0.5) {
            sim[68] = targetBiasSy;
            sim[69] = targetBiasTorso;
            sim[70] = targetBiasHead;
            sim[71] = targetBiasEar;
          } else {
            const biasRate = isActionActive ? 18 : 8.5;
            const biasAlpha = clampWorklet(1 - Math.exp(-dt * biasRate), 0, 1);
            sim[68] += (targetBiasSy - sim[68]) * biasAlpha;
            sim[69] += (targetBiasTorso - sim[69]) * biasAlpha;
            sim[70] += (targetBiasHead - sim[70]) * biasAlpha;
            sim[71] += (targetBiasEar - sim[71]) * biasAlpha;
          }
          const smBiasSquashY = sim[68];
          const smBiasTorsoRot = sim[69];
          const smBiasHeadRot = sim[70];
          const smBiasEarRot = sim[71];

          const breathSy = (1 + breathWave * breathAmp * idleScale) * idleBodySy;
          const totalSy = breathSy * smBiasSquashY;
          buf[0] += (swaySin * 0.85 + idleBodyTx) * idleScale;
          buf[1] += (Math.abs(swaySin) * 0.45 + breathWave * 0.35 + idleBodyTy) * idleScale;
          buf[2] += idleBodyRot * idleScale;
          buf[3] *= 1 / clampWorklet(totalSy, 0.72, 1.35);
          buf[4] *= totalSy;
          buf[7] += (swaySin * (tiltAmp * 0.75) + idleBodyRot * 0.5) * idleScale + smBiasTorsoRot;

          const headSquashY = 1 + Math.sin(bPhase - 0.68) * 0.014 * idleScale;
          const skullPreserve = hasEmote ? Math.pow(clampWorklet(buf[4], 0.88, 1.14), -0.45) : Math.pow(breathSy, -0.68);
          buf[11] += headLagSin * 0.55 * idleScale;
          buf[12] += (headLagSin * (tiltAmp * 0.9) + idleHeadRot + additiveTilt) * idleScale + smBiasHeadRot;
          buf[13] *= (1 / headSquashY) / skullPreserve;
          buf[14] *= headSquashY * skullPreserve;

          buf[16] += Math.sin(sPhase - 0.3) * 0.42 * idleScale;
          buf[17] += (3.5 + Math.sin(sPhase) * 5.2 + idleArmLRot) * idleScale + (hasEmote ? 0 : biasArmLRot);
          buf[22] += (Math.sin(sPhase - 0.45) * 3.6 + idleForeLRot) * idleScale + (hasEmote ? 0 : biasForeLRot);
          buf[26] += Math.sin(sPhase - 1.55) * 0.42 * idleScale;
          buf[27] += (-1.5 - Math.sin(sPhase - 1.25) * 4.4 + idleArmRRot) * idleScale + (hasEmote ? 0 : biasArmRRot);
          buf[32] += (-Math.sin(sPhase - 1.7) * 3.2 + idleForeRRot) * idleScale + (hasEmote ? 0 : biasForeRRot);
          buf[36] += idleLegLTy * idleScale; buf[37] += idleLegLRot * idleScale;
          buf[41] += idleLegRTy * idleScale; buf[42] += idleLegRRot * idleScale;
          buf[47] += wagSin * tailAmp * idleScale;
          buf[52] += (earLeftLagSin * earAmp + idleEarLBonus) * idleScale + smBiasEarRot;
          buf[57] += (-earRightLagSin * (earAmp * 0.9) + idleEarRBonus) * idleScale - smBiasEarRot * 0.85;

          // Species ambient idle flavor (integer harmonics on wrapped phases or continuous elapsedSec -> 0 wrap seams)
          if (speciesCode === 0) buf[47] += (Math.sin(wPhase) * 9.5 + Math.sin(2 * wPhase - 0.7) * 6.5) * idleScale;
          else if (speciesCode === 1) buf[47] += (Math.sin(wPhase) * 7.5 + Math.sin(2 * wPhase - 0.5) * 7.5) * idleScale;
          else if (speciesCode === 2) {
            buf[7] += swaySin * 2.2 * idleScale;
            buf[52] += Math.sin(sPhase) * 5.2 * idleScale; buf[57] += -Math.sin(sPhase + 1.0) * 5.2 * idleScale;
          } else if (speciesCode === 3) {
            const waddle = Math.sin(bPhase), flipperL = Math.sin(bPhase - 0.35), flipperR = Math.sin(bPhase - 0.65);
            buf[7] += waddle * 2.8 * idleScale;
            if (waddle > 0) { buf[36] += -waddle * 1.15 * idleScale; buf[37] += -waddle * 5.2 * idleScale; }
            else { buf[41] += waddle * 1.15 * idleScale; buf[42] += -waddle * 5.2 * idleScale; }
            buf[17] += (flipperL * 8.6 - 1.5) * idleScale; buf[27] += (-flipperR * 7.2 + 1.5) * idleScale;
          } else if (speciesCode === 4) {
            const sHop = Math.sin(bPhase);
            buf[1] += -sHop * sHop * 1.05 * idleScale; buf[47] += Math.sin(2 * wPhase) * 14 * idleScale;
          } else if (speciesCode === 5) {
            const tDrift = elapsedSec * 1.55;
            const organicFloat = (Math.sin(tDrift) + 0.48 * Math.sin(tDrift * 1.73 + 1.1) + 0.24 * Math.sin(tDrift * 2.71 + 2.4)) * 0.76;
            const gillL = Math.sin(tDrift * 1.45) + 0.44 * Math.sin(tDrift * 2.35 + 0.8);
            const gillR = Math.sin(tDrift * 1.45 - 1.2) + 0.44 * Math.sin(tDrift * 2.35 - 0.4);
            buf[0] += Math.sin(tDrift * 0.92) * 1.5 * idleScale;
            buf[1] += (-0.7 + organicFloat * 1.75) * idleScale;
            buf[7] += Math.sin(tDrift * 0.92 - 0.25) * 3.0 * idleScale;
            buf[12] += Math.sin(tDrift * 0.92 + 0.4) * 5.4 * idleScale;
            buf[17] += Math.sin(tDrift * 1.35 - 0.25) * 18.0 * idleScale; buf[22] += Math.sin(tDrift * 1.35 - 0.85) * 9.0 * idleScale;
            buf[27] += -Math.sin(tDrift * 1.35 - 1.95) * 18.0 * idleScale; buf[32] += -Math.sin(tDrift * 1.35 - 2.55) * 9.0 * idleScale;
            buf[47] += (Math.sin(tDrift * 1.35) * 24.0 + Math.sin(tDrift * 2.5 - 0.8) * 8.5) * idleScale;
            const gScale = hasFronds ? 6.4 : 11.5;
            buf[52] += gillL * gScale * idleScale; buf[54] *= 1 + gillL * 0.038 * idleScale;
            buf[57] += -gillR * gScale * idleScale; buf[59] *= 1 + gillR * 0.038 * idleScale;
          } else if (speciesCode === 6) {
            const sy = 1 + Math.sin(sPhase) * 0.012 * idleScale;
            buf[7] += swaySin * 1.4 * idleScale; buf[4] *= sy; buf[3] /= sy; buf[47] += Math.sin(wPhase) * 5.5 * idleScale;
          } else if (speciesCode === 7) {
            buf[47] += (Math.sin(wPhase) * 11.5 + Math.sin(2 * wPhase) * 4.0) * idleScale;
            buf[52] += Math.sin(sPhase) * 3.5 * idleScale; buf[57] -= Math.sin(sPhase + 0.7) * 3.5 * idleScale;
          } else if (speciesCode === 8) {
            const sy = 1 + Math.sin(sPhase) * 0.022 * idleScale;
            buf[4] *= sy; buf[3] /= sy; buf[52] += Math.sin(2 * sPhase) * 5.5 * idleScale;
            buf[57] -= Math.sin(2 * sPhase + 0.4) * 5.5 * idleScale; buf[47] += Math.sin(2 * wPhase) * 12.0 * idleScale;
          } else if (speciesCode === 9) {
            buf[47] += (Math.sin(wPhase) * 11.0 + Math.sin(2 * wPhase - 0.6) * 5.5) * idleScale;
            buf[52] += Math.sin(2 * sPhase) * 4.5 * idleScale; buf[57] -= Math.sin(2 * sPhase + 0.8) * 4.5 * idleScale;
          } else if (speciesCode === 10) {
            buf[17] += Math.sin(sPhase) * 5.0 * idleScale; buf[27] -= Math.sin(sPhase - 1.0) * 5.0 * idleScale;
            buf[47] += Math.sin(wPhase) * 10.5 * idleScale;
          } else if (speciesCode === 11) {
            const sy = 1 + Math.sin(sPhase) * 0.014 * idleScale;
            buf[7] += swaySin * 1.1 * idleScale; buf[4] *= sy; buf[3] /= sy;
          } else if (speciesCode === 12) {
            const sy = 1 + Math.sin(sPhase) * 0.015 * idleScale;
            buf[7] += Math.sin(sPhase) * 1.6 * idleScale; buf[12] += Math.sin(sPhase - 0.5) * 2.2 * idleScale;
            buf[4] *= sy; buf[3] /= sy;
          } else if (speciesCode === 13) {
            const hareSin = Math.sin(bPhase);
            buf[1] += -(hareSin * hareSin) * 1.15 * idleScale;
            buf[52] += Math.sin(2 * bPhase) * 7.5 * idleScale; buf[57] -= Math.sin(2 * bPhase + 0.65) * 7.5 * idleScale;
            buf[47] += Math.sin(2 * wPhase) * 16.0 * idleScale;
          } else if (speciesCode === 14) {
            buf[47] += (Math.sin(elapsedSec * 2.8) * 9.0 + Math.sin(wPhase - 0.5) * 6.5) * idleScale;
            buf[12] += Math.sin(sPhase) * 2.8 * idleScale;
            buf[52] += Math.sin(2 * bPhase) * 5.8 * idleScale; buf[57] -= Math.sin(2 * bPhase + 0.7) * 5.8 * idleScale;
          }

          // ---- Secondary 2nd-Order Damped Springs ----
          const currHipsX = buf[0] + hipsReactTx.value, currHipsY = buf[1] + hipsReactTy.value, currTorsoRot = buf[7] + torsoReactRot.value;
          let vx = 0, vy = 0, vrot = 0;
          if (sim[4] === 1) {
            vx = clampWorklet((currHipsX - sim[5]) / dt, -220, 220);
            vy = clampWorklet((currHipsY - sim[6]) / dt, -220, 220);
            vrot = clampWorklet((currTorsoRot - sim[7]) / dt, -420, 420);
          } else sim[4] = 1;
          if (sim[42] > 38 && vy <= 5 && currHipsY >= -0.8 && vfx[0] === 0) triggerWorkletVfx(vfx, VFX_CODE.dust_puff, 0, 0.24);
          sim[42] = vy; sim[5] = currHipsX; sim[6] = currHipsY; sim[7] = currTorsoRot;

          const hatGain = em !== null && em.drivesHat ? 0.25 : 1.0;
          const capeGain = em !== null && em.drivesCape ? 0.25 : 1.0;
          const neckGain = em !== null && em.drivesNeck ? 0.25 : 1.0;
          const spHatY = stepSpring(sim, 8, 9, clampWorklet(-vy * 0.045, -4.5, 3.0), hatSpringK, hatSpringC, dt, -6.5, 4.5);
          const spHatRot = stepSpring(sim, 10, 11, clampWorklet(-vrot * 0.09, -15, 15), hatSpringK, hatSpringC, dt, -20, 20);
          const spCapeRot = stepSpring(sim, 12, 13, clampWorklet(-vrot * 0.14 - vx * 0.16, -10, 10), capeSpringK, capeSpringC, dt, -11, 11);
          const spEarL = stepSpring(sim, 14, 15, clampWorklet(-vy * 0.1 - vrot * 0.07, -15, 15), 210, 11.5, dt, -18, 18);
          const spEarR = stepSpring(sim, 16, 17, clampWorklet(vy * 0.1 - vrot * 0.07, -15, 15), 195, 10.8, dt, -18, 18);
          const spNeckRot = stepSpring(sim, 18, 19, clampWorklet(-vrot * 0.11 + vy * 0.05, -13, 13), neckSpringK, neckSpringC, dt, -15, 15);
          const spCatchX = stepSpring(sim, 20, 21, -vx * 0.014 - vrot * 0.008, 180, 9.5, dt, -1.6, 1.6);
          const spCatchY = stepSpring(sim, 22, 23, -vy * 0.014, 180, 9.5, dt, -1.6, 1.6);

          buf[52] += spEarL;
          buf[57] += spEarR;

          if (hasFronds) {
            const fb = frondBuf.value;
            const fw = elapsedSec * 2.35;
            const lLift = clampWorklet((buf[17] + armBackReactRot.value - 38) / 52, 0, 1);
            const rLift = clampWorklet((-(buf[27] + armFrontReactRot.value) - 38) / 52, 0, 1);
            fb[0] = frondHarmonic(fw, frondLag0, 0, 0.8, 0, 7.6 * frondAmp0) * idleScale + spEarL * 0.55 * frondAmp0 + lLift * 4.5;
            fb[1] = frondHarmonic(fw, frondLag1, -0.35, 0.45, 0, 9.2 * frondAmp1) * idleScale + spEarL * 0.85 * frondAmp1 + lLift * 9.5;
            fb[2] = frondHarmonic(fw, frondLag2, -0.7, 0.1, 0, 9.8 * frondAmp2) * idleScale + spEarL * 1.15 * frondAmp2 + lLift * 18.5;
            fb[3] = -frondHarmonic(fw, frondLag0, -0.95, 0.1, -0.5, 7.6 * frondAmp0) * idleScale + spEarR * 0.55 * frondAmp0 - rLift * 4.5;
            fb[4] = -frondHarmonic(fw, frondLag1, -1.3, -0.25, -0.5, 9.2 * frondAmp1) * idleScale + spEarR * 0.85 * frondAmp1 - rLift * 9.5;
            fb[5] = -frondHarmonic(fw, frondLag2, -1.65, -0.6, -0.5, 9.8 * frondAmp2) * idleScale + spEarR * 1.15 * frondAmp2 - rLift * 18.5;
            buf[47] += clampWorklet(-(buf[27] + armFrontReactRot.value - 6) / 48, 0, 1) * 15;
          }

          buf[61] += spHatY * hatGain + headLagSin * 0.28 * idleScale;
          buf[62] += spHatRot * hatGain + capeLagSin * 1.1 * idleScale;
          const spCapeTx = stepSpring(sim, 56, 57, clampWorklet(-vx * 0.14 - vrot * 0.06 + Math.sin(elapsedSec * 4.2) * 1.1, -3.4, 3.4), capeSpringK * 0.58, capeSpringC * 0.72, dt, -3.6, 3.6);
          const spCapeSx = stepSpring(sim, 52, 53, clampWorklet(1.0 + Math.max(0, vy) * 0.0024 + Math.abs(vx) * 0.002 + Math.sin(elapsedSec * 4.8) * 0.055, 0.91, 1.16), capeSpringK * 0.65, capeSpringC * 0.74, dt, 0.9, 1.18);
          const spCapeSy = stepSpring(sim, 54, 55, clampWorklet(1 - vy * 0.0022 + Math.cos(elapsedSec * 4.8) * 0.04, 0.92, 1.12), capeSpringK * 0.65, capeSpringC * 0.74, dt, 0.9, 1.14);
          buf[65] += spCapeTx * capeGain;
          buf[67] += capeLagSin * 5.4 * idleScale + Math.sin(elapsedSec * 5.2 - 0.8) * 3.4 + spCapeRot * 1.35 * capeGain;
          buf[68] *= spCapeSx; buf[69] *= spCapeSy;
          buf[71] += headLagSin * 0.3 * idleScale + spHatY * 0.2 * neckGain;
          buf[72] += spNeckRot * neckGain + capeLagSin * 1.6 * idleScale;

          // ---- 2.5D Volumetric Buffer & Foot Pins ----
          let headYaw = headYawReact.value, headPitch = headPitchReact.value, bodyYaw = bodyYawReact.value, eyewearPeek = eyewearPeekReact.value;
          let pinL = 1, pinR = 1;
          let emHeadYaw = 0, emBodyYaw = 0;
          if (em !== null) {
            emHeadYaw = sampleCompiledScalar(em.headYaw, emT, 0);
            emBodyYaw = sampleCompiledScalar(em.bodyYaw, emT, 0);
            headYaw += emHeadYaw;
            headPitch += sampleCompiledScalar(em.headPitch, emT, 0);
            bodyYaw += emBodyYaw;
            eyewearPeek += sampleCompiledScalar(em.eyewearPeek, emT, 0);
            for (let i = 0; i < em.pinTimes.length; i++) {
              if (em.pinTimes[i] <= emT + 0.0001) { pinL = em.pinL[i]; pinR = em.pinR[i]; }
            }
          } else {
            const yawIdleScale = isRightStance ? 0.55 : 1;
            headYaw += (idleHeadYaw * yawIdleScale) + swaySin * 0.08 * idleScale;
            headPitch += idleHeadPitch + breathWave * 0.04 * idleScale;
            bodyYaw += (idleBodyYaw * yawIdleScale) + swaySin * 0.06 * idleScale;
          }

          // Naturalistic 3/4 RIGHT combat turn (smoothly lerps to 0 during 360° spin emotes / dizzy_joy spin)
          if (isRightStance) {
            const absEmH = emHeadYaw < 0 ? -emHeadYaw : emHeadYaw;
            const absEmB = emBodyYaw < 0 ? -emBodyYaw : emBodyYaw;
            const absReactB = bodyYawReact.value < 0 ? -bodyYawReact.value : bodyYawReact.value;
            const spinMag = Math.max(absEmH, absEmB, absReactB > 0.9 ? absReactB : 0);
            const restMix = 1 - clampWorklet((spinMag - 0.12) / 0.38, 0, 1);
            const smoothRestMix = restMix * restMix * (3 - 2 * restMix);
            headYaw += restingHeadYaw * smoothRestMix;
            bodyYaw += restingBodyYaw * smoothRestMix;
          }

          const byTheta = bodyYaw * (Math.PI / 2);
          const bodyYawSin = Math.sin(byTheta);
          // Trail cape slightly LEFT behind the 3/4 turned torso so capes sit flush on turned shoulders
          buf[65] -= bodyYawSin * 3.5;

          const theta = headYaw * (Math.PI / 2);
          const yawSin = Math.sin(theta), yawCos = Math.cos(theta);
          const yawVel = clampWorklet((headYaw - sim[58]) / dt, -14, 14);
          sim[58] = headYaw;
          const spinDragDeg = Math.abs(yawVel) > 0.35 ? clampWorklet(yawVel * 1.25, -8, 8) : 0;
          const isBack = yawCos <= 0.14 ? 1 : 0;
          const propSpeed = 5.4 + Math.abs(vy) * 0.25 + (hasEmote ? 3.2 : 0);
          const nextPropRad = (volBuf.value[6] + propSpeed * dt) % TAU;
          const nextBobRad = ((volBuf.value[8] ?? 0) + propSpeed * 0.35 * dt) % TAU;

          sim[40] += dt;
          let glintProg = 1;
          if (sim[40] < 0.42) glintProg = sim[40] / 0.42;
          else if (sim[40] > 3.2) sim[40] = 0;

          const absYawCos = Math.abs(yawCos), profileTighten = 1 - absYawCos;
          const posYaw = yawSin > 0 ? yawSin : 0, negYaw = yawSin < 0 ? -yawSin : 0;
          buf[10] += yawSin * 1.45;
          buf[13] *= 0.94 + 0.06 * absYawCos;
          buf[50] += profileTighten * 2.6 + negYaw * 2.4;
          buf[53] *= Math.max(0.76, 0.78 + 0.22 * absYawCos + posYaw * 0.08 - negYaw * 0.05);
          buf[55] += -profileTighten * 2.6 - posYaw * 2.4;
          buf[58] *= Math.max(0.76, 0.78 + 0.22 * absYawCos + negYaw * 0.08 - posYaw * 0.05);
          if (isBack > 0.5) {
            buf[52] += -4 - spinDragDeg * 0.35; buf[57] += 4 - spinDragDeg * 0.35;
            if (hasFronds) {
              const fb = frondBuf.value;
              fb[0] -= spinDragDeg * 0.25; fb[1] -= spinDragDeg * 0.35; fb[2] -= spinDragDeg * 0.35;
              fb[3] -= spinDragDeg * 0.25; fb[4] -= spinDragDeg * 0.35; fb[5] -= spinDragDeg * 0.35;
            }
          } else {
            buf[52] -= spinDragDeg * 0.55; buf[57] -= spinDragDeg * 0.55; buf[47] += -yawSin * 14;
          }
          buf[60] += yawSin * 3.8; buf[62] += yawSin * 4.5;

          const vb = volBuf.value;
          vb[0] = yawSin; vb[1] = yawCos; vb[2] = headPitch; vb[3] = bodyYaw;
          vb[4] = isBack; vb[5] = eyewearPeek; vb[6] = nextPropRad; vb[7] = glintProg; vb[8] = nextBobRad;
          const pbBuf = pinBuf.value;
          pbBuf[0] = pinL; pbBuf[1] = pinR;

          // ---- 20-Float Living Face Buffer ----
          let fBlinkL = autoBlink, fBlinkR = autoBlink;
          let fGazeTargetX = hasExternalGaze
            ? clampWorklet(extGazeX, -1, 1)
            : clampWorklet(idleGazeX * (isRightStance ? 0.6 : 1) + sim[35] * 0.45 + restingGazeBiasX, -1, 1);
          let fGazeTargetY = hasExternalGaze ? extGazeY : idleGazeY + sim[36] * 0.45;
          let fPupil = idlePupil, fBrowLTy = idleBrowLTy, fBrowLRot = idleBrowLRot, fBrowRTy = 0, fBrowRRot = 0;
          let fMouthOpen = idleMouthOpen, fMouthWidth = idleMouthWidth, fMouthJitter = 0, fCheekLift = idleCheekLift;

          if (em !== null) {
            const emBlink = sampleCompiledScalar(em.blink, emT, 0);
            if (emBlink > fBlinkL) fBlinkL = emBlink;
            if (emBlink > fBlinkR) fBlinkR = emBlink;
            if (em.gazeX.times.length > 0) fGazeTargetX = sampleCompiledScalar(em.gazeX, emT, 0);
            if (em.gazeY.times.length > 0) fGazeTargetY = sampleCompiledScalar(em.gazeY, emT, 0);
            if (em.pupilScale.times.length > 0) fPupil = sampleCompiledScalar(em.pupilScale, emT, 1);
            fBrowLTy = sampleCompiledScalar(em.browLTy, emT, 0);
            fBrowLRot = sampleCompiledScalar(em.browLRot, emT, 0);
            fBrowRTy = sampleCompiledScalar(em.browRTy, emT, 0);
            fBrowRRot = sampleCompiledScalar(em.browRRot, emT, 0);
            fMouthOpen = sampleCompiledScalar(em.mouthOpen, emT, 0);
            fMouthWidth = sampleCompiledScalar(em.mouthWidth, emT, 1);
            fCheekLift = sampleCompiledScalar(em.cheekLift, emT, 0);
          }

          if (emotionFaceMode === 1) {
            const laughPulse = Math.max(0, Math.sin(elapsedSec * 14.5)) * 0.55 + 0.35;
            if (laughPulse > fMouthOpen) fMouthOpen = laughPulse;
            if (fMouthWidth < 1.16) fMouthWidth = 1.16 + Math.sin(elapsedSec * 14.5) * 0.08;
            if (fPupil < 1.18) fPupil = 1.18;
            if (fCheekLift < 1.5) fCheekLift = 1.5;
          } else if (emotionFaceMode === 2) {
            if (fPupil > 0.68) fPupil = 0.68;
            fMouthJitter = Math.sin(elapsedSec * 46) * 1.1;
            const sChatter = Math.sin(elapsedSec * 22);
            if (fMouthOpen < 0.35) fMouthOpen = 0.35 + sChatter * sChatter * 0.25;
          } else if (emotionFaceMode === 3) {
            if (Math.abs(fBrowRTy) < 0.2) fBrowRTy = -1.2;
            if (Math.abs(fBrowRRot) < 0.5) fBrowRRot = -7;
          } else if (emotionFaceMode === 4) {
            fMouthOpen = 0.18 + Math.max(0, breathWave) * 0.28;
            fBrowLTy += 0.8; fBrowRTy += 0.8;
          }

          const gazeAlpha = dt * 20 > 1 ? 1 : dt * 20;
          sim[37] += (fGazeTargetX - sim[37]) * gazeAlpha;
          sim[38] += (fGazeTargetY - sim[38]) * gazeAlpha;

          let popSy = 1, popSx = 1;
          if (sim[39] > 0) {
            sim[39] -= dt;
            const u = 1 - Math.max(0, sim[39]) / 0.14;
            if (u < 0.35) { const q = u / 0.35; popSy = 1 - 0.2 * (q * q * (3 - 2 * q)); }
            else if (u < 0.72) { const q = (u - 0.35) / 0.37; popSy = 0.8 + 0.32 * (q * q * (3 - 2 * q)); }
            else { const q = (u - 0.72) / 0.28; popSy = 1.12 - 0.12 * (q * q * (3 - 2 * q)); }
            popSx = 1 / Math.sqrt(popSy);
          }

          const fb = faceBuf.value;
          const s2 = yawSin * yawSin;
          fb[FACE_BUF.faceTx] = yawSin * (8.5 + 4.5 * s2);
          fb[FACE_BUF.faceTy] = headPitch * 3.8;
          const rawFaceSx = yawCos > 0 ? Math.pow(yawCos, 0.58) : 0.34;
          fb[FACE_BUF.faceScaleX] = (rawFaceSx < 0.34 ? 0.34 : rawFaceSx) * popSx;
          fb[FACE_BUF.faceScaleY] = popSy;
          fb[FACE_BUF.blinkL] = hasBlinkOverride ? blinkOverrideVal : fBlinkL;
          fb[FACE_BUF.blinkR] = hasBlinkOverride ? blinkOverrideVal : fBlinkR;
          fb[FACE_BUF.gazeX] = sim[37]; fb[FACE_BUF.gazeY] = sim[38]; fb[FACE_BUF.pupilScale] = fPupil;
          fb[FACE_BUF.catchTx] = spCatchX; fb[FACE_BUF.catchTy] = spCatchY;
          fb[FACE_BUF.browLTy] = fBrowLTy; fb[FACE_BUF.browLRot] = fBrowLRot;
          fb[FACE_BUF.browRTy] = fBrowRTy; fb[FACE_BUF.browRRot] = fBrowRRot;
          fb[FACE_BUF.mouthOpen] = fMouthOpen; fb[FACE_BUF.mouthWidth] = fMouthWidth;
          fb[FACE_BUF.mouthJitter] = fMouthJitter; fb[FACE_BUF.cheekLift] = fCheekLift;
          fb[FACE_BUF.fxPhase] = (fb[FACE_BUF.fxPhase] + dt * 3.4) % TAU;

          // ---- Live Curved Cubic-Bezier Arms + Overlapping Wrist Drag ----
          if (liveArmSpec !== null && !useStaticIdleArms) {
            const ab = armBuf.value;
            const armLTx = buf[15], armLTy = buf[16] + armBackReactTy.value;
            const armLRot = buf[17] + armBackReactRot.value, foreLRot = buf[22] + forearmBackReactRot.value, reachL = buf[19];
            const armRTx = buf[25];
            let armRTy = buf[26] + armFrontReactTy.value, armRRot = buf[27] + armFrontReactRot.value;
            let foreRRot = buf[32] + forearmFrontReactRot.value, reachR = buf[29] * armFrontReactReach.value;

            if (hasPropEquipped) {
              if (hasEmote) {
                const cheer = clampWorklet(0.5 + 0.5 * Math.sin(emT * TAU * 4 - 0.35), 0, 1);
                armRRot = -80 - cheer * 34; foreRRot = -108 - cheer * 22; armRTy = -0.6 - cheer * 2.8; reachR = 1.02 + cheer * 0.12;
              } else {
                const pump = 0.5 + 0.5 * Math.sin(2 * sPhase);
                armRRot = -82 - pump * 26; foreRRot = -108 - pump * 18; armRTy = -0.8 - pump * 1.8; reachR = 1.02 + pump * 0.1;
              }
            }

            let smArmLRot: number, smForeLRot: number, smArmRRot: number, smForeRRot: number;
            if (sim[59] < 0.5) {
              sim[59] = 1;
              smArmLRot = sim[60] = armLRot; smForeLRot = sim[61] = foreLRot;
              smArmRRot = sim[62] = armRRot; smForeRRot = sim[63] = foreRRot;
            } else {
              const armAlpha = dt * 15 > 1 ? 1 : dt * 15;
              const maxU = 390 * dt, maxF = 360 * dt;
              const isWhipR = (armFrontReactReach.value > 1.02 || forearmFrontReactRot.value < -24) && foreRRot < sim[63];
              smArmLRot = stepSlew(sim, 60, armLRot, armAlpha, maxU);
              smForeLRot = stepSlew(sim, 61, foreLRot, armAlpha, maxF);
              smArmRRot = stepSlew(sim, 62, armRRot, armAlpha, isWhipR ? 1600 * dt : maxU);
              smForeRRot = stepSlew(sim, 63, foreRRot, armAlpha, isWhipR ? 1600 * dt : maxF);
            }

            if (pivots.tail.x > 50 && isBack < 0.5) {
              const cSm = clampWorklet((-smForeRRot + 2) / 26, 0, 1);
              const cTgt = clampWorklet((-foreRRot + 2) / 26, 0, 1);
              const cOpen = cSm > cTgt ? cSm : cTgt;
              const waveClear = cOpen * cOpen * (3 - 2 * cOpen) * 30;
              const dropDeg = hasPropEquipped && 28 > waveClear ? 28 : waveClear;
              const maxSafeRot = Math.max(8, 30 - Math.max(0, tailReactRot.value) - Math.max(0, buf[7] + torsoReactRot.value) * 0.78);
              buf[47] = clampWorklet(buf[47] + dropDeg, Math.min(maxSafeRot, dropDeg * 0.94), maxSafeRot);
              buf[46] -= dropDeg * 0.2; buf[45] += dropDeg * 0.09;
            }

            const armLVel = clampWorklet((smArmLRot - sim[46]) / dt, -320, 320);
            const armRVel = clampWorklet((smArmRRot - sim[47]) / dt, -320, 320);
            sim[46] = smArmLRot; sim[47] = smArmRRot;
            const dragL = stepSpring(sim, 48, 49, -armLVel * 0.085, 165, 11.5, dt, -26, 26);
            const dragR = stepSpring(sim, 50, 51, armRVel * 0.085, 165, 11.5, dt, -26, 26);
            const dynOpenL = Math.abs(smArmLRot) > 36 && pawTargetL > 0.2 ? Math.max(pawTargetL, 0.88) : pawTargetL;
            const dynOpenR = Math.abs(smArmRRot) > 36 && pawTargetR > 0.2 ? Math.max(pawTargetR, 0.88) : pawTargetR;
            const openAlpha = dt * 14 > 1 ? 1 : dt * 14;
            sim[44] += (dynOpenL - sim[44]) * openAlpha;
            sim[45] += (dynOpenR - sim[45]) * openAlpha;

            writeArmKinematicsInto(ab, 0, -1, liveArmSpec, armLTx, armLTy, smArmLRot, smForeLRot, reachL, sim[44], dragL, hasTorsoOutfit, bodyYawSin);
            writeArmKinematicsInto(ab, ARM_STRIDE, 1, liveArmSpec, armRTx, armRTy, smArmRRot, smForeRRot, reachR, sim[45], dragR, hasTorsoOutfit, bodyYawSin);
          } else if (liveArmSpec !== null) {
            // Static idle arms: reset smoother init flag so next emote/reaction initializes cleanly,
            // and keep right-tail clearance when holding a raised prop.
            sim[59] = 0;
            if (pivots.tail.x > 50 && isBack < 0.5 && hasPropEquipped) {
              const dropDeg = 28;
              const maxSafeRot = Math.max(8, 30 - Math.max(0, tailReactRot.value) - Math.max(0, buf[7] + torsoReactRot.value) * 0.78);
              buf[47] = clampWorklet(buf[47] + dropDeg, Math.min(maxSafeRot, dropDeg * 0.94), maxSafeRot);
              buf[46] -= dropDeg * 0.2; buf[45] += dropDeg * 0.09;
            }
          }
        }
        frameTick.value = (frameTick.value + 1) % 1000000;
        if (vfxActive || vfx[0] > 0 || vfx[6] > 0) {
          vfxTick.value = (vfxTick.value + 1) % 1000000;
        }
        if (liveArmSpec !== null && !useStaticIdleArms) {
          armTick.value = (armTick.value + 1) % 1000000;
        }
      },
      shouldRunLiveLoop,
      'SkeletalRigRenderer',
      rigTargetFps
    );

    /* -------------------------------------------------------------------- */
    /* GPU-Composited Animated Bone, Ground-Foot, 2.5D & Cosmetic Styles    */
    /* -------------------------------------------------------------------- */

    const staticBones = scrubSample?.bones ?? null;
    const hipsUpperStyle = useBoneStyle(boneBuf, frameTick, 'hips', pivots.hips, unit, hipsReactTx, hipsReactTy, hipsReactRot, hipsReactScaleY, staticBones?.hips);

    const legBackWorldStyle = useWorldLegStyle(-1, boneBuf, pinBuf, frameTick, lightweight, pivots.legBack, unit, hipsReactTx, hipsReactTy, hipsReactRot, hipsReactScaleY, legBackReactTy, legBackReactRot, staticBones?.hips, staticBones?.legBack);
    const legFrontWorldStyle = useWorldLegStyle(1, boneBuf, pinBuf, frameTick, lightweight, pivots.legFront, unit, hipsReactTx, hipsReactTy, hipsReactRot, hipsReactScaleY, legFrontReactTy, legFrontReactRot, staticBones?.hips, staticBones?.legFront);

    const torsoStyle = useBoneStyle(boneBuf, frameTick, 'torso', pivots.torso, unit, undefined, undefined, torsoReactRot, undefined, staticBones?.torso);

    const tailOx = (pivots.tail.x - 50) * unit, tailOy = (pivots.tail.y - 50) * unit;
    const tailIdx = BONE_INDEX.tail * 5;
    const hasStaticTail = staticBones?.tail !== undefined;
    const stTailTx = staticBones?.tail.tx ?? 0, stTailTy = staticBones?.tail.ty ?? 0, stTailRot = staticBones?.tail.rot ?? 0;
    const stTailSx = staticBones?.tail.scaleX ?? 1, stTailSy = staticBones?.tail.scaleY ?? 1;
    const tailPivotDx = pivots.tail.x - 50, absTailPivotDx = Math.abs(tailPivotDx), tailNativeSign = tailPivotDx >= 0 ? 1 : -1;
    const tailHipEdgeExtra = Math.max(2.0, sockets.torso.width * 0.485 - absTailPivotDx);
    const hasCustomTailBack = Boolean(character.parts.tailBack);
    const hasCustomTailBackCenter = Boolean(character.parts.tailBackCenter);
    const tailBackOy = (82 - 50) * unit;

    const tailStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byTheta = volBuf.value[3] * (Math.PI / 2);
      const byCos = Math.cos(byTheta);
      if (byCos <= 0.14) return { opacity: 0 };
      const bySin = Math.sin(byTheta);
      const buf = boneBuf.value;
      const cSpin = clampWorklet((0.86 - byCos) / 0.3, 0, 1);
      const spinEng = cSpin * cSpin * (3 - 2 * cSpin);
      const targetU = tailNativeSign * (1 - spinEng) + clampWorklet(tailNativeSign * byCos - bySin * 1.15, -1, 1) * spinEng;
      const absTarget = Math.abs(targetU);
      const crossedSide = targetU * tailNativeSign < 0;
      if (spinEng > 0.35 && (absTarget < 0.36 || (crossedSide && absTarget < 0.64))) return { opacity: 0 };
      const isFlipped = hasCustomTailBack && crossedSide;
      const offSide = (1 - tailNativeSign * targetU) * 0.5;
      const orbitRot = hasCustomTailBack ? (isFlipped ? -tailNativeSign * 26 : 0) : -tailNativeSign * 42 * offSide;
      const orbitSx = (isFlipped ? -1 : 1) * (0.48 + 0.52 * absTarget);
      const orbitSy = 1 - (1 - absTarget) * 0.14 * spinEng;
      const orbitTy = (hasCustomTailBack ? 2.0 * (1 - absTarget) + 1.8 * offSide : -0.8 * absTarget + 5.2 * (1 - absTarget)) * spinEng;
      const orbitTx = targetU * (absTailPivotDx - 1.5 * spinEng) - tailPivotDx;
      const tx = (hasStaticTail ? stTailTx : buf[tailIdx]) + orbitTx;
      const ty = (hasStaticTail ? stTailTy : buf[tailIdx + 1]) + orbitTy;
      const rot = (hasStaticTail ? stTailRot : buf[tailIdx + 2]) * (1 - spinEng * 0.7) + tailReactRot.value + orbitRot;
      return {
        opacity: 1,
        transform: [
          { translateX: tx * unit + tailOx }, { translateY: ty * unit + tailOy },
          { rotate: `${rot}deg` }, { scaleX: (hasStaticTail ? stTailSx : buf[tailIdx + 3]) * orbitSx },
          { scaleY: (hasStaticTail ? stTailSy : buf[tailIdx + 4]) * orbitSy },
          { translateX: -tailOx }, { translateY: -tailOy },
        ],
      };
    });

    const tailBackViewStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byTheta = volBuf.value[3] * (Math.PI / 2);
      if (Math.cos(byTheta) > 0.14) return { opacity: 0 };
      const u = Math.sin(byTheta), absU = Math.abs(u);
      if (hasCustomTailBack) {
        if (hasCustomTailBackCenter) {
          if (absU < 0.22) return { opacity: 0 };
          const signDir = u >= 0 ? -1 : 1;
          return {
            opacity: 1,
            transform: [
              { translateX: -u * 6.5 * unit }, { translateY: (1.0 * (1 - absU)) * unit + tailBackOy },
              { rotate: `${signDir * (4 + absU * 5)}deg` }, { scaleX: signDir * (0.62 + 0.38 * absU) }, { translateY: -tailBackOy },
            ],
          };
        }
        return {
          opacity: 1,
          transform: [
            { translateX: -u * 10.5 * unit }, { translateY: (-3.4 * absU + 1.0 * (1 - absU)) * unit + tailBackOy },
            { rotate: `${-u * 58}deg` }, { scaleX: 1.06 - 0.08 * absU }, { scaleY: 0.72 + 0.3 * absU }, { translateY: -tailBackOy },
          ],
        };
      }
      const buf = boneBuf.value;
      const targetU = -u;
      const orbitTx = targetU * (absTailPivotDx + tailHipEdgeExtra * absU * absU + 3.2 * absU) - tailPivotDx;
      const orbitTy = -0.8 * absU + 5.2 * (1 - absU);
      const orbitRot = -tailNativeSign * 42 * ((1 - tailNativeSign * targetU) * 0.5) + Math.sin(volBuf.value[3] * Math.PI * 3) * (1 - absU) * 12;
      return {
        opacity: 1,
        transform: [
          { translateX: ((hasStaticTail ? stTailTx : buf[tailIdx]) + orbitTx) * unit + tailOx },
          { translateY: ((hasStaticTail ? stTailTy : buf[tailIdx + 1]) + orbitTy) * unit + tailOy },
          { rotate: `${(hasStaticTail ? stTailRot : buf[tailIdx + 2]) * 0.4 + tailReactRot.value + orbitRot}deg` },
          { scaleX: (hasStaticTail ? stTailSx : buf[tailIdx + 3]) * (0.9 + 0.1 * absU) },
          { scaleY: (hasStaticTail ? stTailSy : buf[tailIdx + 4]) * (0.7 + 0.3 * absU) },
          { translateX: -tailOx }, { translateY: -tailOy },
        ],
      };
    });

    const staticArmBuf = useMemo<readonly number[] | null>(() => {
      if (!liveArmSpec || (shouldRunLiveLoop && !staticBones && !useStaticIdleArms)) return null;
      const out = makeRestArmBuffer(liveArmSpec);
      const ab = staticBones?.armBack, fb = staticBones?.forearmBack, af = staticBones?.armFront, ff = staticBones?.forearmFront;
      let rRot = af?.rot ?? biasArmRRot, rFore = ff?.rot ?? biasForeRRot, rReach = af?.scaleY ?? 1;
      if (hasPropEquipped && !staticBones) { rRot = -68; rFore = -114; rReach = 1.16; }
      else if (hasPropEquipped) {
        rRot = clampWorklet(-68 + (rRot + 68) * 0.14, -78, -58);
        rFore = clampWorklet(-114 + (rFore + 114) * 0.14, -120, -106);
        if (rReach < 1.14) rReach = 1.14;
      }
      writeArmKinematicsInto(out, 0, -1, liveArmSpec, ab?.tx ?? 0, ab?.ty ?? 0, ab?.rot ?? biasArmLRot, fb?.rot ?? biasForeLRot, ab?.scaleY ?? 1, pawTargetL, 0, hasTorsoOutfit, restingBodyYawSin);
      writeArmKinematicsInto(out, ARM_STRIDE, 1, liveArmSpec, af?.tx ?? 0, af?.ty ?? 0, rRot, rFore, rReach, pawTargetR, 0, hasTorsoOutfit, restingBodyYawSin);
      return out;
    }, [liveArmSpec, shouldRunLiveLoop, staticBones, useStaticIdleArms, hasPropEquipped, hasTorsoOutfit, pawTargetL, pawTargetR, biasArmLRot, biasForeLRot, biasArmRRot, biasForeRRot, restingBodyYawSin]);

    // Mirror static rest pose into `armBuf` so entering a live reaction/emote starts with zero 1-frame snap!
    useEffect(() => {
      if (!staticArmBuf) return;
      armBuf.value = [...staticArmBuf];
      armTick.value = (armTick.value + 1) % 1000000;
    }, [staticArmBuf, armBuf, armTick]);

    const headStyle = useBoneStyle(boneBuf, frameTick, 'head', pivots.head, unit, undefined, headReactTy, headReactRot, undefined, staticBones?.head);
    const earBackStyle = useBoneStyle(boneBuf, frameTick, 'earBack', pivots.earBack, unit, undefined, undefined, earBackReactRot, undefined, staticBones?.earBack);
    const earFrontStyle = useBoneStyle(boneBuf, frameTick, 'earFront', pivots.earFront, unit, undefined, undefined, earFrontReactRot, undefined, staticBones?.earFront);

    const bodyYawStyle = useAnimatedStyle(() =>
      frameTick.value < 0 ? { opacity: 0 } : { transform: [{ translateX: Math.sin(volBuf.value[3] * (Math.PI / 2)) * 1.35 * unit }] }
    );
    const torsoFrontOverlayStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byTheta = volBuf.value[3] * (Math.PI / 2);
      const bySin = Math.sin(byTheta), byCos = Math.cos(byTheta);
      return {
        transform: [
          { translateX: bySin * 3.8 * unit },
          { scaleX: byCos > 0.14 ? 0.88 + 0.12 * byCos : 0.88 },
        ],
      };
    });
    const boilAStyle = useAnimatedStyle(() => ({ opacity: boilParity.value === 0 ? 1 : 0 }));
    const boilBStyle = useAnimatedStyle(() => ({ opacity: boilParity.value === 1 ? 1 : 0 }));

    const headFrontVisStyle = useAnimatedStyle(() => ({ opacity: frameTick.value < 0 || volBuf.value[4] > 0.5 ? 0 : 1 }));
    const headBackVisStyle = useAnimatedStyle(() => ({ opacity: frameTick.value >= 0 && volBuf.value[4] > 0.5 ? 1 : 0 }));
    const torsoFrontVisStyle = useAnimatedStyle(() => ({ opacity: frameTick.value >= 0 && Math.cos(volBuf.value[3] * (Math.PI / 2)) > 0.14 ? 1 : 0 }));
    const torsoBackVisStyle = useAnimatedStyle(() => ({ opacity: frameTick.value >= 0 && Math.cos(volBuf.value[3] * (Math.PI / 2)) <= 0.14 ? 1 : 0 }));
    const torsoFrontBeltStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byTheta = volBuf.value[3] * (Math.PI / 2), byCos = Math.cos(byTheta);
      if (byCos <= 0.14) return { opacity: 0 };
      return { opacity: 1, transform: [{ translateX: Math.sin(byTheta) * 10.2 * unit }, { scaleX: Math.max(0.32, Math.pow(byCos, 0.58)) }] };
    });

    const snoutParallaxStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const v = volBuf.value, f = faceBuf.value;
      return {
        opacity: v[4] > 0.5 ? 0 : 1,
        transform: [{ translateX: (f[FACE_BUF.faceTx] + v[0] * 1.1) * unit }, { translateY: f[FACE_BUF.faceTy] * unit }, { scaleX: f[FACE_BUF.faceScaleX] }],
      };
    });

    const partCtx = useMemo<RigPartRenderContext>(
      () => ({ palette: gradedPalette, sockets, emotion: resolvedEmotion, healthState, silhouette }),
      [gradedPalette, sockets, resolvedEmotion, healthState, silhouette]
    );
    const resolvedParts = useMemo(
      () => resolveRigParts(character, equipped, colorOverrides, partCtx, effectivePawL, effectivePawR, silhouette ? undefined : activeBiomeId),
      [character, equipped, colorOverrides, partCtx, effectivePawL, effectivePawR, silhouette, activeBiomeId]
    );
    const stageTransform = useMemo(() => computeStageTransform(character, closeup, size, restingFacing), [character, closeup, size, restingFacing]);

    const animStyles: AnimatedLayerStyles = {
      hips: lightweight ? lightweightHipsStyle : hipsUpperStyle,
      legBack: legBackWorldStyle, legFront: legFrontWorldStyle,
      torso: torsoStyle, tail: tailStyle, tailBackView: tailBackViewStyle,
      head: headStyle, earBack: earBackStyle, earFront: earFrontStyle,
      bodyYaw: bodyYawStyle, torsoFrontOverlay: torsoFrontOverlayStyle,
      headFrontVis: headFrontVisStyle, headBackVis: headBackVisStyle,
      torsoFrontVis: torsoFrontVisStyle, torsoFrontBelt: torsoFrontBeltStyle, torsoBackVis: torsoBackVisStyle,
      earInnerVis: headFrontVisStyle, snoutParallax: snoutParallaxStyle,
    };
    const boilStyles = useMemo<BoilStylePair | undefined>(
      () => (shouldLineBoil ? { a: boilAStyle, b: boilBStyle } : undefined),
      [shouldLineBoil, boilAStyle, boilBStyle]
    );

    return (
      <RigLayerTree
        character={character}
        palette={gradedPalette}
        resolvedParts={resolvedParts}
        resolvedEmotion={resolvedEmotion}
        resolvedEyeStyle={resolvedEyeStyle}
        healthState={healthState}
        size={size}
        unit={unit}
        isCompact={isCompact}
        closeup={closeup}
        silhouette={silhouette}
        showShadow={showShadow}
        shadowTestID={shadowTestID}
        shadowCore={lighting.shadowCore}
        shadowHalo={lighting.shadowHalo}
        shadowWidthScale={shadowWidthScale}
        paperRim={paperRim}
        paperRimWidth={paperRimWidth}
        inkScale={inkScale}
        boilStyles={boilStyles}
        blinkStageOverride={blinkStageOverride}
        testID={testID}
        uid={uid}
        stageTransform={stageTransform}
        hasPropEquipped={hasPropEquipped}
        liveArmSpec={liveArmSpec}
        staticArmBuf={staticArmBuf}
        anim={animStyles}
        liveCtx={{
          boneBuf, frondBuf, armBuf, faceBuf, volBuf, vfxBuf, frameTick, vfxTick, armTick,
          lightweight, shouldRunLiveLoop, shouldLightweightBreathe, lightweightBreath, lightweightBreathAmp,
          mouthSocket, battleWearLayout, battleWear, hasCustomTailBackCenter,
          pivots, staticBones, rc, hatItem, propItem,
        }}
      />
    );
  }
);

export const SkeletalRigRenderer: React.FC<SkeletalRigRendererProps> = memo(function SkeletalRigRenderer(props) {
  const animate = props.animate ?? true;
  const lightweight = props.lightweight ?? false;
  const hasDynamicCue = props.reaction != null || props.emote != null || props.scrubEmoteProgress !== undefined;
  const activeTier: 'static' | 'lightweight' | 'animated' =
    (animate && !lightweight) || hasDynamicCue ? 'animated' : animate && lightweight ? 'lightweight' : 'static';

  if (activeTier === 'static') return <StaticRigShell {...props} />;
  if (activeTier === 'lightweight') return <LightweightSkeletalRigRenderer {...props} />;
  return <AnimatedSkeletalRigRenderer {...props} />;
});

const styles = StyleSheet.create({
  root: { position: 'relative', overflow: 'visible' },
  clipFace: { overflow: 'hidden' },
  svgOverflow: { ...StyleSheet.absoluteFillObject, overflow: 'visible' },
});
