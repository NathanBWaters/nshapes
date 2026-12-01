import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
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
import { useAppActive } from '@/hooks/useAppActive';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useReducedMotion } from '@/hooks/useReducedMotion';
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
  SPRING,
  THROW,
  cheerIntensity,
  geometricShakeKeyframes,
  hitstopHoldMs,
  nextDeterministicUnit,
  seedFromKey,
} from '@/utils/motion';
import { TAU } from '@/utils/proceduralMotion';
import {
  EMOTION_META,
  EYE_STYLES_BY_ID,
  RIG_REACTION_HOLD_MS,
  resolveEyeStyle,
  resolveRigEmotion,
} from './emotions';
import { RigFaceExpressions } from './expressions';
import {
  ALL_RIG_BONES,
  MOCHI_GROUND_SHADOW,
  MOCHI_HIGHLIGHT,
  MOCHI_INK,
  evaluateEmoteEasing,
  resolveBonePivots,
  sampleEmotePose,
} from './mannequin';
import type {
  CharacterPalette,
  CosmeticColorSet,
  CosmeticItemDef,
  EmoteDef,
  EmoteEasingName,
  Point2D,
  RigBoneName,
  RigCharacterId,
  RigEmotionId,
  RigFillRef,
  RigPartContent,
  RigPartRenderContext,
  RigRadialGradient,
  RigReactionType,
  RigShapeSpec,
  RigToneGradient,
  SampledBonePose,
  SkeletalRigRendererProps,
} from './types';

/* -------------------------------------------------------------------------- */
/* Declarative SVG Shape Renderer (Pure .ts Specs -> Mochi Storybook SVG)     */
/* -------------------------------------------------------------------------- */

interface CollectedLinearGradient {
  id: string;
  spec: RigToneGradient;
}

interface CollectedRadialGradient {
  id: string;
  spec: RigRadialGradient;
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
    if (hasGradient) return SILHOUETTE_INK;
    if (!ref || ref === 'none' || ref === 'transparent') return 'none';
    return SILHOUETTE_INK;
  }
  if (gradientId) return `url(#${gradientId})`;
  if (!ref) return 'none';
  switch (ref) {
    case 'primary':
      return `url(#${primaryGradId})`;
    case 'secondary':
      return `url(#${secondaryGradId})`;
    case 'accent':
      return palette.accent;
    case 'marking':
      return palette.marking;
    case 'cheek':
      return palette.cheek;
    case 'stroke':
      return palette.stroke || MOCHI_INK;
    case 'none':
      return 'none';
    default:
      return ref;
  }
}

function resolveStroke(
  ref: RigFillRef | undefined,
  palette: CharacterPalette,
  silhouette: boolean
): string {
  if (!ref || ref === 'none' || ref === 'transparent') return 'none';
  if (silhouette) return SILHOUETTE_INK;
  switch (ref) {
    case 'stroke':
      return palette.stroke || MOCHI_INK;
    case 'primary':
      return palette.base;
    case 'secondary':
      return palette.secondary;
    case 'accent':
      return palette.accent;
    case 'marking':
      return palette.marking;
    case 'cheek':
      return palette.cheek;
    default:
      return ref;
  }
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
  keyPrefix: string
): React.ReactNode {
  return shapes.map((s, idx) => {
    const key = `${keyPrefix}-${idx}`;

    if (s.kind === 'rim') {
      if (silhouette) return null;
      return (
        <Path
          key={key}
          d={s.d}
          stroke={s.stroke ?? MOCHI_HIGHLIGHT}
          strokeWidth={s.strokeWidth ?? 2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity={s.opacity ?? 0.62}
        />
      );
    }

    if (s.skipInSilhouette && silhouette) return null;
    if (silhouette && typeof s.opacity === 'number' && s.opacity < 0.45) return null;

    if (s.kind === 'group') {
      return (
        <G key={key} transform={s.transform} opacity={silhouette ? 1 : s.opacity}>
          {renderShapeList(
            s.children,
            palette,
            primaryGradId,
            secondaryGradId,
            customGrads,
            silhouette,
            key
          )}
        </G>
      );
    }

    const gradId = customGrads.get(s);
    const hasGradient = Boolean(gradId || s.gradient || s.radialGradient);
    const fill = resolveFill(
      s.fill,
      gradId,
      hasGradient,
      palette,
      primaryGradId,
      secondaryGradId,
      silhouette
    );
    const stroke = resolveStroke(s.stroke, palette, silhouette);
    const opacity = silhouette ? 1 : s.opacity;

    switch (s.kind) {
      case 'path':
        return (
          <Path
            key={key}
            d={s.d}
            fill={fill}
            stroke={stroke}
            strokeWidth={s.strokeWidth}
            strokeLinecap={s.lineCap ?? 'round'}
            strokeLinejoin={s.lineJoin ?? 'round'}
            strokeDasharray={s.dashArray}
            opacity={opacity}
            transform={s.transform}
          />
        );
      case 'circle':
        return (
          <Circle
            key={key}
            cx={s.cx}
            cy={s.cy}
            r={s.r}
            fill={fill}
            stroke={stroke}
            strokeWidth={s.strokeWidth}
            strokeDasharray={s.dashArray}
            opacity={opacity}
            transform={s.transform}
          />
        );
      case 'ellipse':
        return (
          <Ellipse
            key={key}
            cx={s.cx}
            cy={s.cy}
            rx={s.rx}
            ry={s.ry}
            fill={fill}
            stroke={stroke}
            strokeWidth={s.strokeWidth}
            strokeDasharray={s.dashArray}
            opacity={opacity}
            transform={s.transform}
          />
        );
      case 'rect':
        return (
          <Rect
            key={key}
            x={s.x}
            y={s.y}
            width={s.width}
            height={s.height}
            rx={s.rx}
            ry={s.ry}
            fill={fill}
            stroke={stroke}
            strokeWidth={s.strokeWidth}
            opacity={opacity}
            transform={s.transform}
          />
        );
      case 'polygon':
        return (
          <Polygon
            key={key}
            points={s.points}
            fill={fill}
            stroke={stroke}
            strokeWidth={s.strokeWidth}
            strokeLinejoin={s.lineJoin ?? 'round'}
            opacity={opacity}
            transform={s.transform}
          />
        );
      case 'line':
        return (
          <Line
            key={key}
            x1={s.x1}
            y1={s.y1}
            x2={s.x2}
            y2={s.y2}
            stroke={stroke}
            strokeWidth={s.strokeWidth}
            strokeLinecap={s.lineCap ?? 'round'}
            strokeDasharray={s.dashArray}
            opacity={opacity}
            transform={s.transform}
          />
        );
      case 'star':
        return (
          <Polygon
            key={key}
            points={buildStarPoints(s.cx, s.cy, s.outer, s.inner, s.tips ?? 5)}
            fill={fill}
            stroke={stroke}
            strokeWidth={s.strokeWidth ?? 1.6}
            strokeLinejoin="round"
            opacity={opacity}
            transform={s.transform}
          />
        );
      case 'sparkle':
        return (
          <Path
            key={key}
            d={`M ${s.cx} ${s.cy - s.r} Q ${s.cx} ${s.cy} ${s.cx + s.r} ${s.cy} Q ${s.cx} ${s.cy} ${s.cx} ${s.cy + s.r} Q ${s.cx} ${s.cy} ${s.cx - s.r} ${s.cy} Q ${s.cx} ${s.cy} ${s.cx} ${s.cy - s.r} Z`}
            fill={fill}
            stroke={stroke}
            strokeWidth={s.strokeWidth ?? 1.4}
            strokeLinejoin="round"
            opacity={opacity}
            transform={s.transform}
          />
        );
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
    if (Array.isArray(result)) {
      return { shapes: result as readonly RigShapeSpec[], customNode: null };
    }
    return { shapes: [], customNode: result as React.ReactNode };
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
}

const RigSvgLayer: React.FC<RigSvgLayerProps> = memo(function RigSvgLayer({
  shapes,
  extraNode,
  palette,
  silhouette,
  uid,
  layerTag,
}) {
  if (shapes.length === 0 && !extraNode) return null;

  const prefix = `${uid}-${layerTag}`;
  const primaryGradId = `${prefix}-pri`;
  const secondaryGradId = `${prefix}-sec`;
  const customLinears: CollectedLinearGradient[] = [];
  const customRadials: CollectedRadialGradient[] = [];
  const customGradMap = new Map<RigShapeSpec, string>();
  if (!silhouette) {
    collectCustomGradients(shapes, prefix, customLinears, customRadials, customGradMap);
  }

  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
      {!silhouette && (
        <Defs>
          {/* Soft cel-inspired muted gradient: holds rich flat vintage storybook mid-tone with subtle warm top & shadow edge */}
          <LinearGradient id={primaryGradId} x1="0.16" y1="0.06" x2="0.86" y2="0.94">
            <Stop offset="0" stopColor={palette.lit} stopOpacity={1} />
            <Stop offset="0.32" stopColor={palette.base} stopOpacity={1} />
            <Stop offset="0.78" stopColor={palette.base} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.shadow} stopOpacity={1} />
          </LinearGradient>
          <LinearGradient id={secondaryGradId} x1="0.16" y1="0.06" x2="0.86" y2="0.94">
            <Stop offset="0" stopColor={palette.secondaryLit} stopOpacity={1} />
            <Stop offset="0.35" stopColor={palette.secondary} stopOpacity={1} />
            <Stop offset="0.82" stopColor={palette.secondary} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.secondaryShadow} stopOpacity={1} />
          </LinearGradient>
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
                    <Stop
                      key={sIdx}
                      offset={String(st.offset)}
                      stopColor={st.color}
                      stopOpacity={st.opacity ?? 1}
                    />
                  ))
                : [
                    <Stop key="0" offset="0" stopColor={g.spec.lit} stopOpacity={1} />,
                    <Stop key="1" offset="0.36" stopColor={g.spec.base} stopOpacity={1} />,
                    <Stop key="2" offset="0.82" stopColor={g.spec.base} stopOpacity={1} />,
                    <Stop key="3" offset="1" stopColor={g.spec.shadow} stopOpacity={1} />,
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
                <Stop
                  key={sIdx}
                  offset={String(st.offset)}
                  stopColor={st.color}
                  stopOpacity={st.opacity ?? 1}
                />
              ))}
            </RadialGradient>
          ))}
        </Defs>
      )}
      {renderShapeList(
        shapes,
        palette,
        primaryGradId,
        secondaryGradId,
        customGradMap,
        silhouette,
        layerTag
      )}
      {extraNode}
    </Svg>
  );
});

/* -------------------------------------------------------------------------- */
/* Zero-Allocation Flat Compiled Emote Track (UI-Thread Worklet Safe!)        */
/* -------------------------------------------------------------------------- */

const BONE_INDEX: Readonly<Record<RigBoneName, number>> = {
  hips: 0,
  torso: 1,
  head: 2,
  armBack: 3,
  armFront: 4,
  legBack: 5,
  legFront: 6,
  tail: 7,
  earBack: 8,
  earFront: 9,
  hatBounce: 10,
  capeSway: 11,
  neckSway: 12,
  prop: 13,
};

const BONE_COUNT = 14;

interface CompiledBoneTrack {
  times: number[];
  easings: EmoteEasingName[];
  tx: number[];
  ty: number[];
  rot: number[];
  scaleX: number[];
  scaleY: number[];
}

interface CompiledEmote {
  durationMs: number;
  loop: boolean;
  tracks: CompiledBoneTrack[];
}

function compileEmoteForWorklet(emote: EmoteDef | null | undefined): CompiledEmote | null {
  if (!emote || emote.keyframes.length === 0) return null;
  const tracks: CompiledBoneTrack[] = [];
  for (let b = 0; b < BONE_COUNT; b++) {
    const boneName = ALL_RIG_BONES[b];
    const times: number[] = [];
    const easings: EmoteEasingName[] = [];
    const tx: number[] = [];
    const ty: number[] = [];
    const rot: number[] = [];
    const scaleX: number[] = [];
    const scaleY: number[] = [];

    for (let i = 0; i < emote.keyframes.length; i++) {
      const kf = emote.keyframes[i];
      const pose = kf.bones[boneName];
      if (!pose) continue;
      times.push(kf.t);
      easings.push(kf.easing ?? 'easeInOut');
      tx.push(pose.tx ?? 0);
      ty.push(pose.ty ?? 0);
      rot.push(pose.rot ?? 0);
      scaleX.push(pose.scaleX ?? 1);
      scaleY.push(pose.scaleY ?? 1);
    }
    tracks.push({ times, easings, tx, ty, rot, scaleX, scaleY });
  }
  return {
    durationMs: Math.max(120, emote.durationMs),
    loop: emote.loop,
    tracks,
  };
}

function sampleCompiledBoneInto(
  track: CompiledBoneTrack,
  t: number,
  out: number[],
  offset: number
): void {
  'worklet';
  const len = track.times.length;
  if (len === 0) {
    out[offset] = 0;
    out[offset + 1] = 0;
    out[offset + 2] = 0;
    out[offset + 3] = 1;
    out[offset + 4] = 1;
    return;
  }

  let prevIdx = -1;
  let nextIdx = -1;
  for (let i = 0; i < len; i++) {
    const kt = track.times[i];
    if (kt <= t + 0.0001) {
      prevIdx = i;
    }
    if (nextIdx === -1 && kt >= t - 0.0001) {
      nextIdx = i;
    }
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
    out[offset] = track.tx[prevIdx];
    out[offset + 1] = track.ty[prevIdx];
    out[offset + 2] = track.rot[prevIdx];
    out[offset + 3] = track.scaleX[prevIdx];
    out[offset + 4] = track.scaleY[prevIdx];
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

/* -------------------------------------------------------------------------- */
/* Bone Animated Style Hook (GPU-Composited Transform Only!)                  */
/* -------------------------------------------------------------------------- */

function makeEmptyBoneBuffer(): number[] {
  const arr: number[] = [];
  for (let i = 0; i < BONE_COUNT; i++) {
    arr.push(0, 0, 0, 1, 1);
  }
  return arr;
}

function useBoneStyle(
  boneBuf: SharedValue<number[]>,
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
  const stx = staticPose?.tx ?? 0;
  const sty = staticPose?.ty ?? 0;
  const srot = staticPose?.rot ?? 0;
  const ssx = staticPose?.scaleX ?? 1;
  const ssy = staticPose?.scaleY ?? 1;

  return useAnimatedStyle(() => {
    const buf = boneBuf.value;
    const tx = (hasStatic ? stx : buf[idx]) + (extraTx ? extraTx.value : 0);
    const ty = (hasStatic ? sty : buf[idx + 1]) + (extraTy ? extraTy.value : 0);
    const rot = (hasStatic ? srot : buf[idx + 2]) + (extraRot ? extraRot.value : 0);
    const syBase = hasStatic ? ssy : buf[idx + 4];
    const sxBase = hasStatic ? ssx : buf[idx + 3];
    const reactSy = extraScaleY ? extraScaleY.value : 1;
    const sy = syBase * reactSy;
    const sx = sxBase * (reactSy !== 1 ? 1 / Math.max(0.68, Math.min(1.35, reactSy)) : 1);

    return {
      transform: [
        { translateX: tx * unit + ox },
        { translateY: ty * unit + oy },
        { rotate: `${rot}deg` },
        { scaleX: sx },
        { scaleY: sy },
        { translateX: -ox },
        { translateY: -oy },
      ],
    };
  });
}

/* -------------------------------------------------------------------------- */
/* SkeletalRigRenderer (Unified Front-Facing Mashimaro / Mochi Plush Rig)     */
/* -------------------------------------------------------------------------- */

const WEB_WILL_CHANGE: ViewStyle | undefined =
  Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : undefined;

const SPECIES_CODE: Readonly<Record<RigCharacterId, number>> = {
  orange_tabby: 0,
  sly_fox: 1,
  panda: 2,
  emperor_penguin: 3,
  corgi: 4,
  axolotl: 5,
};

function resolveSpringParams(
  physics: CosmeticItemDef['physics'] | undefined,
  fallback: NonNullable<CosmeticItemDef['physics']>
): { k: number; c: number } {
  switch (physics ?? fallback) {
    case 'bouncy':
      return { k: 190, c: 11 };
    case 'flowing':
      return { k: 120, c: 8 };
    case 'floating':
      return { k: 95, c: 7 };
    case 'rigid':
    default:
      return { k: 280, c: 19 };
  }
}

/**
 * Unconditionally stable 2nd-order damped spring integrator (substepped when `dt > 22ms`,
 * mutated strictly in-place with zero worklet allocations!).
 */
function stepSpring(
  state: number[],
  posIdx: number,
  velIdx: number,
  target: number,
  k: number,
  c: number,
  dt: number,
  minVal: number,
  maxVal: number
): number {
  'worklet';
  let pos = state[posIdx];
  let vel = state[velIdx];
  if (dt > 0.022) {
    const h = dt * 0.5;
    vel += (k * (target - pos) - c * vel) * h;
    pos += vel * h;
    vel += (k * (target - pos) - c * vel) * h;
    pos += vel * h;
  } else {
    vel += (k * (target - pos) - c * vel) * dt;
    pos += vel * dt;
  }
  if (pos < minVal) {
    pos = minVal;
    if (vel < 0) vel = 0;
  } else if (pos > maxVal) {
    pos = maxVal;
    if (vel > 0) vel = 0;
  }
  state[posIdx] = pos;
  state[velIdx] = vel;
  return pos;
}

function getCosmeticColors(
  itemColors: CosmeticColorSet,
  override?: CosmeticColorSet
): CosmeticColorSet {
  return override ?? itemColors;
}

/**
 * Pure-code 2D Vector Skeletal Rig Renderer for NShapes' 6 front-facing mochi fighters.
 *
 * - True nested parent -> child bone transform tree:
 *   `hips -> { backSlot (cape), tail, torsoBase + outfit.torso, legBack, legFront, torso -> { armBack, armFront -> prop, neckSlot (bandanas/scarves/collars OVER outfit & UNDER chin!), head -> { hatBack, ears, headBase, face (10 Eye Styles + 23 emotions), eyewear, hatFront } } }`
 * - Parametric sockets fit every hat, eyewear, neckwear, outfit, cape, and prop identically across all 6 mochi species.
 * - Battery-safe: `lightweight` mode uses zero frame loops (pure GPU `withRepeat` gated on
 *   `useAppActive() && !useReducedMotion()` with `cancelAnimation`); full mode uses a single
 *   zero-allocation `useGuardedFrameCallback` loop driving breathing, sway, emotes, and secondary
 *   spring follow-through on hat, ears, and cape.
 */
export const SkeletalRigRenderer: React.FC<SkeletalRigRendererProps> = memo(
  function SkeletalRigRenderer({
    character,
    equipped,
    colorOverrides,
    eyeStyle = 'default',
    size = 96,
    emotion: explicitEmotion = null,
    mood = 'idle',
    healthState = 'pristine',
    reaction = null,
    streak = 0,
    emote = null,
    emotePlayId = 0,
    scrubEmoteProgress,
    animate = true,
    lightweight = false,
    quiet = false,
    closeup = 'full',
    silhouette = false,
    showShadow = false,
    gazeOffset,
    blinkStageOverride,
    testID,
  }) {
    const appActive = useAppActive();
    const reducedMotion = useReducedMotion();
    const rawUid = useId();
    const uid = useMemo(() => `rig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawUid]);

    const unit = size / 100;
    const isCompact = size <= CREATURE_ACTING.compactSizePx;
    const pivots = useMemo(() => resolveBonePivots(character), [character]);
    const sockets = character.sockets;
    const speciesCode = SPECIES_CODE[character.id] ?? 0;

    const hatItem = equipped?.hat ?? null;
    const eyewearItem = equipped?.eyewear ?? null;
    const neckItem = equipped?.neck ?? null;
    const outfitItem = equipped?.outfit ?? null;
    const capeItem = equipped?.cape ?? null;
    const propItem = equipped?.prop ?? null;

    const hatSpring = resolveSpringParams(hatItem?.physics, 'bouncy');
    const capeSpring = resolveSpringParams(capeItem?.physics, 'flowing');
    const neckSpring = resolveSpringParams(neckItem?.physics, 'flowing');
    const hatSpringK = hatSpring.k;
    const hatSpringC = hatSpring.c;
    const capeSpringK = capeSpring.k;
    const capeSpringC = capeSpring.c;
    const neckSpringK = neckSpring.k;
    const neckSpringC = neckSpring.c;

    const resolvedEyeStyle = useMemo(
      () => resolveEyeStyle(character, eyeStyle),
      [character, eyeStyle]
    );

    const [activeReaction, setActiveReaction] = useState<RigReactionType | null>(
      reaction?.type ?? null
    );
    const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastReactionIdRef = useRef<number | null>(reaction ? reaction.id : null);

    const [emoteEmotion, setEmoteEmotion] = useState<RigEmotionId | null>(
      emote ? emote.defaultEmotion : null
    );

    const [blinkStage, setBlinkStage] = useState<0 | 1 | 2>(blinkStageOverride ?? 0);
    const blinkTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
    const blinkSeedRef = useRef<number>(seedFromKey(`${character.id}-blink`));

    const shouldRunLiveLoop =
      animate &&
      !lightweight &&
      !reducedMotion &&
      appActive &&
      !silhouette &&
      scrubEmoteProgress === undefined;

    const shouldLightweightBreathe =
      animate &&
      lightweight &&
      !reducedMotion &&
      appActive &&
      !quiet &&
      !silhouette &&
      scrubEmoteProgress === undefined;

    const scrubSample = useMemo(() => {
      if (!emote || scrubEmoteProgress === undefined) return null;
      return sampleEmotePose(emote, scrubEmoteProgress);
    }, [emote, scrubEmoteProgress]);

    const resolvedEmotion: RigEmotionId = useMemo(() => {
      if (explicitEmotion) return explicitEmotion;
      if (scrubSample) return scrubSample.emotion;
      if (emote && emoteEmotion) return emoteEmotion;
      return resolveRigEmotion({
        healthState,
        mood,
        activeReaction,
        streak,
      });
    }, [explicitEmotion, scrubSample, emote, emoteEmotion, healthState, mood, activeReaction, streak]);

    const emotionMeta = EMOTION_META[resolvedEmotion];
    const canCurrentStateBlink =
      resolvedEmotion === 'neutral'
        ? (EYE_STYLES_BY_ID[resolvedEyeStyle]?.blinkable ?? true)
        : emotionMeta.blinkable;
    const effectiveBlinkStage: 0 | 1 | 2 =
      blinkStageOverride !== undefined ? blinkStageOverride : blinkStage;

    // Deterministic 3-step organic blink loop (zero setInterval, clean timeout cancellation)
    useEffect(() => {
      for (const t of blinkTimersRef.current) clearTimeout(t);
      blinkTimersRef.current = [];

      if (
        blinkStageOverride !== undefined ||
        !shouldRunLiveLoop ||
        !canCurrentStateBlink ||
        healthState === 'knocked_out'
      ) {
        setBlinkStage(blinkStageOverride ?? 0);
        return;
      }

      let cancelled = false;
      const scheduleNext = () => {
        if (cancelled) return;
        const step = nextDeterministicUnit(blinkSeedRef.current);
        blinkSeedRef.current = step.nextSeed;
        const waitMs = Math.round(2300 + step.value * 2600);
        const t0 = setTimeout(() => {
          if (cancelled) return;
          setBlinkStage(1);
          const t1 = setTimeout(() => {
            if (cancelled) return;
            setBlinkStage(2);
            const t2 = setTimeout(() => {
              if (cancelled) return;
              setBlinkStage(1);
              const t3 = setTimeout(() => {
                if (cancelled) return;
                setBlinkStage(0);
                scheduleNext();
              }, BLINK.openMs);
              blinkTimersRef.current.push(t3);
            }, BLINK.holdMs);
            blinkTimersRef.current.push(t2);
          }, BLINK.closeMs);
          blinkTimersRef.current.push(t1);
        }, waitMs);
        blinkTimersRef.current.push(t0);
      };

      scheduleNext();

      return () => {
        cancelled = true;
        for (const t of blinkTimersRef.current) clearTimeout(t);
        blinkTimersRef.current = [];
      };
    }, [blinkStageOverride, shouldRunLiveLoop, canCurrentStateBlink, healthState]);

    // Shared values for live bone buffer + additive reaction channels
    const boneBuf = useSharedValue<number[]>(makeEmptyBoneBuffer());
    const hipsReactTx = useSharedValue(0);
    const hipsReactTy = useSharedValue(0);
    const hipsReactRot = useSharedValue(0);
    const hipsReactScaleY = useSharedValue(1);
    const torsoReactRot = useSharedValue(0);
    const headReactRot = useSharedValue(0);
    const headReactTy = useSharedValue(0);
    const armFrontReactRot = useSharedValue(0);
    const armBackReactRot = useSharedValue(0);
    const hatReactTy = useSharedValue(0);
    const hatReactRot = useSharedValue(0);
    const earBackReactRot = useSharedValue(0);
    const earFrontReactRot = useSharedValue(0);
    const tailReactRot = useSharedValue(0);
    const neckReactRot = useSharedValue(0);
    const capeReactRot = useSharedValue(0);

    // Lightweight GPU-only breathing shared value (0 frame loops!)
    const lightweightBreath = useSharedValue(0);

    useEffect(() => {
      if (!shouldLightweightBreathe) {
        cancelAnimation(lightweightBreath);
        lightweightBreath.value = 0;
        return;
      }
      const halfMs = Math.max(360, Math.round(character.motion.breathCycleMs / 2));
      const phaseOffset = (seedFromKey(character.id) % 100) * 14;
      lightweightBreath.value = 0;
      lightweightBreath.value = withDelay(
        phaseOffset,
        withRepeat(withTiming(1, { duration: halfMs, easing: EASE.drift }), -1, true)
      );
      return () => {
        cancelAnimation(lightweightBreath);
      };
    }, [shouldLightweightBreathe, character.id, character.motion.breathCycleMs, lightweightBreath]);

    // Sync discrete gameplay reactions -> bone impulses + secondary hat/ear/neck/cape follow-through
    useEffect(() => {
      if (!reaction) {
        const hadReaction = lastReactionIdRef.current !== null;
        lastReactionIdRef.current = null;
        if (reactionTimerRef.current) {
          clearTimeout(reactionTimerRef.current);
          reactionTimerRef.current = null;
        }
        if (hadReaction) {
          setActiveReaction(null);
          if (!animate || quiet || reducedMotion || silhouette) {
            hipsReactTx.value = 0;
            hipsReactTy.value = 0;
            hipsReactRot.value = 0;
            hipsReactScaleY.value = 1;
            torsoReactRot.value = 0;
            headReactRot.value = 0;
            headReactTy.value = 0;
            armFrontReactRot.value = 0;
            armBackReactRot.value = 0;
            hatReactTy.value = 0;
            hatReactRot.value = 0;
            earBackReactRot.value = 0;
            earFrontReactRot.value = 0;
            tailReactRot.value = 0;
            neckReactRot.value = 0;
            capeReactRot.value = 0;
          } else {
            hipsReactTx.value = withSpring(0, SPRING.snappy);
            hipsReactTy.value = withSpring(0, SPRING.snappy);
            hipsReactRot.value = withSpring(0, SPRING.snappy);
            hipsReactScaleY.value = withSpring(1, SPRING.snappy);
            torsoReactRot.value = withSpring(0, SPRING.snappy);
            headReactRot.value = withSpring(0, SPRING.snappy);
            headReactTy.value = withSpring(0, SPRING.snappy);
            armFrontReactRot.value = withSpring(0, SPRING.snappy);
            armBackReactRot.value = withSpring(0, SPRING.snappy);
            hatReactTy.value = withSpring(0, SPRING.snappy);
            hatReactRot.value = withSpring(0, SPRING.snappy);
            earBackReactRot.value = withSpring(0, SPRING.snappy);
            earFrontReactRot.value = withSpring(0, SPRING.snappy);
            tailReactRot.value = withSpring(0, SPRING.snappy);
            neckReactRot.value = withSpring(0, SPRING.snappy);
            capeReactRot.value = withSpring(0, SPRING.snappy);
          }
        }
        return;
      }
      // Strictly trigger ONCE per monotonically increasing reaction.id (never re-trigger when holdMs expires!)
      if (lastReactionIdRef.current === reaction.id) {
        return;
      }
      lastReactionIdRef.current = reaction.id;
      setActiveReaction(reaction.type);

      if (reactionTimerRef.current) {
        clearTimeout(reactionTimerRef.current);
        reactionTimerRef.current = null;
      }

      const holdMs = RIG_REACTION_HOLD_MS[reaction.type] ?? 850;
      reactionTimerRef.current = setTimeout(() => {
        reactionTimerRef.current = null;
        setActiveReaction(null);
      }, holdMs);

      if (!animate || quiet || reducedMotion || silhouette) {
        return;
      }

      // Clear any lingering offsets from a prior reaction so every beat starts crisp & uncontaminated
      hipsReactTx.value = 0;
      hipsReactTy.value = 0;
      hipsReactRot.value = 0;
      hipsReactScaleY.value = 1;
      torsoReactRot.value = 0;
      headReactRot.value = 0;
      headReactTy.value = 0;
      armFrontReactRot.value = 0;
      armBackReactRot.value = 0;
      hatReactTy.value = 0;
      hatReactRot.value = 0;
      earBackReactRot.value = 0;
      earFrontReactRot.value = 0;
      tailReactRot.value = 0;
      neckReactRot.value = 0;
      capeReactRot.value = 0;

      const massSpec = MASS_CLASS[character.massClass];
      const rotBoost = isCompact ? CREATURE_ACTING.compactRotateBoost : 1;
      const intensity = cheerIntensity(streak);

      switch (reaction.type) {
        case 'throw': {
          // Multi-beat Sakurai throw: 32ms coil -> 32ms lunge -> 64ms moving hold -> crisp upright settle by ~420ms!
          const wind = { duration: THROW.windMs, easing: EASE.enter };
          const lunge = { duration: THROW.lungeMs, easing: EASE.enter };
          const hold = 64;
          hipsReactTx.value = withSequence(
            withTiming(-4.2, wind),
            withTiming(6.8, lunge),
            withDelay(hold, withSpring(0, SPRING.snappy))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.85, wind),
            withTiming(1.13, lunge),
            withDelay(hold, withSpring(1, SPRING.snappy))
          );
          torsoReactRot.value = withSequence(
            withTiming(-9 * rotBoost, wind),
            withTiming(12 * rotBoost, lunge),
            withDelay(hold, withSpring(0, SPRING.snappy))
          );
          headReactRot.value = withSequence(
            withTiming(5 * rotBoost, wind),
            withTiming(-5 * rotBoost, lunge),
            withDelay(hold, withSpring(0, SPRING.snappy))
          );
          armFrontReactRot.value = withSequence(
            withTiming(24, wind),
            withTiming(-48, lunge),
            withDelay(hold, withSpring(0, SPRING.lively))
          );
          armBackReactRot.value = withSequence(
            withTiming(20, wind),
            withTiming(36, lunge),
            withDelay(hold, withSpring(0, SPRING.lively))
          );
          earBackReactRot.value = withSequence(
            withTiming(10, wind),
            withTiming(-12, lunge),
            withDelay(hold, withSpring(0, SPRING.lively))
          );
          earFrontReactRot.value = withSequence(
            withTiming(-8, wind),
            withTiming(12, lunge),
            withDelay(hold, withSpring(0, SPRING.lively))
          );
          hatReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(-12, lunge), withDelay(hold * 0.4, withSpring(0, SPRING.lively)))
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(-2.2, lunge), withSpring(0, SPRING.lively))
          );
          neckReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(-11, lunge), withSpring(0, SPRING.lively))
          );
          capeReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(-15, lunge), withSpring(0, SPRING.lively))
          );
          break;
        }

        case 'parry':
        case 'perfect_parry': {
          // Sakurai counter: 32ms brace -> 96ms heroic stretch (clamped safe headroom) -> 64ms apex hold -> spring land!
          const isPerf = reaction.type === 'perfect_parry';
          const wind = { duration: HIT.snapMs * 2, easing: EASE.enter };
          const flash = { duration: 96, easing: EASE.pop };
          const apexHoldMs = 64;
          hipsReactScaleY.value = withSequence(
            withTiming(0.83, wind),
            withTiming(isPerf ? 1.15 : 1.11, flash),
            withDelay(apexHoldMs, withSpring(1, SPRING.lively))
          );
          hipsReactTy.value = withSequence(
            withTiming(2.4, wind),
            withTiming(isPerf ? -6.8 : -5.2, flash),
            withDelay(apexHoldMs, withSpring(0, SPRING.lively))
          );
          torsoReactRot.value = withSequence(
            withTiming(-8, wind),
            withTiming(8 * rotBoost, flash),
            withDelay(apexHoldMs, withSpring(0, SPRING.lively))
          );
          armFrontReactRot.value = withSequence(
            withTiming(18, wind),
            withTiming(-50, flash),
            withDelay(apexHoldMs + 48, withSpring(0, SPRING.playful))
          );
          armBackReactRot.value = withSequence(
            withTiming(-14, wind),
            withTiming(42, flash),
            withDelay(apexHoldMs + 48, withSpring(0, SPRING.playful))
          );
          headReactRot.value = withSequence(
            withTiming(-5, wind),
            withTiming(-8 * rotBoost, flash),
            withDelay(apexHoldMs, withSpring(0, SPRING.lively))
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(
              withTiming(isPerf ? -3.2 : -2.4, flash),
              withDelay(apexHoldMs * 0.4, withSpring(0, SPRING.lively))
            )
          );
          capeReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(isPerf ? 18 : 13, flash), withSpring(0, SPRING.lively))
          );
          neckReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(-11, flash), withSpring(0, SPRING.lively))
          );
          break;
        }

        case 'block': {
          const snap = { duration: HIT.snapMs * 2, easing: EASE.enter };
          hipsReactTx.value = withSequence(
            withTiming(-4.2, snap),
            withDelay(MS.feedback, withSpring(0, SPRING.snappy))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.84, snap),
            withDelay(MS.feedback, withSpring(1, SPRING.snappy))
          );
          torsoReactRot.value = withSequence(
            withTiming(-8, snap),
            withDelay(MS.feedback, withSpring(0, SPRING.snappy))
          );
          armFrontReactRot.value = withSequence(
            withTiming(-38, snap),
            withDelay(MS.move, withSpring(0, SPRING.snappy))
          );
          armBackReactRot.value = withSequence(
            withTiming(38, snap),
            withDelay(MS.move, withSpring(0, SPRING.snappy))
          );
          hatReactRot.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(withTiming(-10, snap), withSpring(0, SPRING.lively))
          );
          neckReactRot.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(withTiming(-9, snap), withSpring(0, SPRING.lively))
          );
          break;
        }

        case 'mistake': {
          // Hilarious cartoon double-take: startled mini-hop -> squash + bold 4-beat head shake + flattened ears + askew hat!
          const hop = { duration: 48, easing: EASE.enter };
          const drop = { duration: 76, easing: EASE.impact };
          const shakeStep = { duration: 68, easing: EASE.ui };
          hipsReactTy.value = withSequence(
            withTiming(-3.4, hop),
            withTiming(1.4, drop),
            withSpring(0, SPRING.lively)
          );
          hipsReactScaleY.value = withSequence(
            withTiming(1.11, hop),
            withTiming(0.84, drop),
            withSpring(1, SPRING.lively)
          );
          headReactRot.value = withSequence(
            withTiming(-22 * rotBoost, { duration: 64, easing: EASE.enter }),
            withTiming(20 * rotBoost, shakeStep),
            withTiming(-14 * rotBoost, shakeStep),
            withTiming(9 * rotBoost, shakeStep),
            withSpring(0, SPRING.lively)
          );
          torsoReactRot.value = withSequence(
            withTiming(-6 * rotBoost, hop),
            withTiming(5 * rotBoost, shakeStep),
            withTiming(-3 * rotBoost, shakeStep),
            withSpring(0, SPRING.lively)
          );
          armFrontReactRot.value = withSequence(
            withTiming(-38, hop),
            withDelay(180, withSpring(0, SPRING.playful))
          );
          armBackReactRot.value = withSequence(
            withTiming(38, hop),
            withDelay(180, withSpring(0, SPRING.playful))
          );
          earBackReactRot.value = withSequence(
            withTiming(26, drop),
            withDelay(190, withSpring(0, SPRING.loose))
          );
          earFrontReactRot.value = withSequence(
            withTiming(-26, drop),
            withDelay(190, withSpring(0, SPRING.loose))
          );
          hatReactTy.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(withTiming(-2.6, hop), withSpring(0, SPRING.loose))
          );
          hatReactRot.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(
              withTiming(22, shakeStep),
              withTiming(-13, shakeStep),
              withTiming(7, shakeStep),
              withSpring(0, SPRING.loose)
            )
          );
          neckReactRot.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(withTiming(15, shakeStep), withTiming(-9, shakeStep), withSpring(0, SPRING.loose))
          );
          break;
        }

        case 'pain': {
          // Sakurai Frame-1 16ms recoil clamped safely inside frame + crisp f1..f6 geometric hitstop vibration!
          const tier = reaction.tier ?? reaction.hitTier ?? 0;
          const hitHold = Math.max(80, hitstopHoldMs(tier));
          const snap = { duration: HIT.snapMs, easing: EASE.enter };
          const vibLeg = { duration: HIT.vibStepMs, easing: EASE.linear };
          const recoilBase = Math.max(-6.2, -5.2 * massSpec.recoilMult);
          const vib = geometricShakeKeyframes(2.1, 5, HIT.vibDecay, 1);

          hipsReactTx.value = withSequence(
            withTiming(recoilBase, snap),
            withTiming(recoilBase + (vib[0] ?? 0), vibLeg),
            withTiming(recoilBase + (vib[1] ?? 0), vibLeg),
            withTiming(recoilBase + (vib[2] ?? 0), vibLeg),
            withTiming(recoilBase + (vib[3] ?? 0), vibLeg),
            withTiming(recoilBase + (vib[4] ?? 0), vibLeg),
            withDelay(Math.max(0, hitHold - HIT.vibStepMs * 5), withSpring(0, SPRING.lively))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.82, snap),
            withDelay(hitHold, withSpring(1, SPRING.lively))
          );
          torsoReactRot.value = withSequence(
            withTiming(-11 * rotBoost, snap),
            withDelay(hitHold, withSpring(0, SPRING.lively))
          );
          headReactRot.value = withDelay(
            HIT.snapMs,
            withSequence(
              withTiming(-7 * rotBoost, snap),
              withDelay(hitHold, withSpring(0, SPRING.lively))
            )
          );
          armBackReactRot.value = withSequence(
            withTiming(38, snap),
            withDelay(hitHold, withSpring(0, SPRING.playful))
          );
          armFrontReactRot.value = withSequence(
            withTiming(-28, snap),
            withDelay(hitHold, withSpring(0, SPRING.playful))
          );
          hatReactTy.value = withDelay(
            HIT.snapMs,
            withSequence(withTiming(-3.2, snap), withDelay(hitHold, withSpring(0, SPRING.loose)))
          );
          hatReactRot.value = withDelay(
            HIT.snapMs,
            withSequence(withTiming(-15, snap), withDelay(hitHold, withSpring(0, SPRING.loose)))
          );
          neckReactRot.value = withDelay(
            HIT.snapMs,
            withSequence(withTiming(-13, snap), withDelay(hitHold, withSpring(0, SPRING.loose)))
          );
          capeReactRot.value = withDelay(
            HIT.snapMs,
            withSequence(withTiming(-15, snap), withDelay(hitHold, withSpring(0, SPRING.loose)))
          );
          earBackReactRot.value = withSequence(
            withTiming(18, snap),
            withDelay(hitHold, withSpring(0, SPRING.loose))
          );
          earFrontReactRot.value = withSequence(
            withTiming(-18, snap),
            withDelay(hitHold, withSpring(0, SPRING.loose))
          );
          break;
        }

        case 'joy':
        case 'ecstatic':
        case 'dizzy_joy':
        case 'powerup':
        case 'entrance': {
          const big =
            reaction.type === 'ecstatic' ||
            reaction.type === 'dizzy_joy' ||
            reaction.type === 'powerup';
          const wind = { duration: CHEER.windMs, easing: EASE.enter };
          const rise = { duration: CHEER.riseMs, easing: EASE.enter };
          // Clamped <= 6.8u lift so hats & ears stay 100% inside stage frame with zero top slicing!
          const lift = big ? 6.8 : Math.min(6.4, 4.8 + 1.6 * intensity);

          hipsReactScaleY.value = withSequence(
            withTiming(0.85, wind),
            withTiming(big ? 1.14 : 1.1, rise),
            withTiming(0.89, { duration: CHEER.fallMs, easing: EASE.impact }),
            withSpring(1, SPRING.lively)
          );
          hipsReactTy.value = withSequence(
            withTiming(2.4, wind),
            withTiming(-lift, rise),
            withTiming(0, { duration: CHEER.fallMs, easing: EASE.impact })
          );
          armFrontReactRot.value = withSequence(
            withTiming(12, wind),
            withTiming(-46, rise),
            withSpring(0, SPRING.playful)
          );
          armBackReactRot.value = withSequence(
            withTiming(-12, wind),
            withTiming(46, rise),
            withSpring(0, SPRING.playful)
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(
              withTiming(-2.8, rise),
              withTiming(1.2, { duration: CHEER.fallMs, easing: EASE.impact }),
              withSpring(0, SPRING.loose)
            )
          );
          capeReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(15, rise), withSpring(0, SPRING.loose))
          );
          neckReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(10, rise), withSpring(0, SPRING.loose))
          );
          tailReactRot.value = withSequence(
            withTiming(22, rise),
            withTiming(-16, { duration: MS.feedback, easing: EASE.ui }),
            withSpring(0, SPRING.loose)
          );
          break;
        }

        case 'heal': {
          hipsReactTy.value = withSequence(
            withTiming(2, { duration: CREATURE_FX.reliefDipMs, easing: EASE.enter }),
            withTiming(-5.6, { duration: CREATURE_FX.healRiseMs, easing: EASE.enterSoft }),
            withSpring(0, SPRING.settle)
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.94, { duration: CREATURE_FX.reliefDipMs, easing: EASE.enter }),
            withTiming(1.07, { duration: CREATURE_FX.healRiseMs, easing: EASE.enterSoft }),
            withSpring(1, SPRING.settle)
          );
          break;
        }

        case 'relief':
        case 'hint':
        case 'pet':
        case 'confident':
        case 'cool':
        case 'silly': {
          const step = { duration: MS.feedback, easing: EASE.pop };
          hipsReactScaleY.value = withSequence(
            withTiming(reaction.type === 'pet' ? 0.86 : 0.93, step),
            withTiming(1.06, step),
            withSpring(1, SPRING.playful)
          );
          headReactRot.value = withSequence(
            withTiming(reaction.type === 'cool' || reaction.type === 'confident' ? -8 : 10, step),
            withDelay(MS.quick, withSpring(0, SPRING.lively))
          );
          tailReactRot.value = withSequence(
            withTiming(16, step),
            withTiming(-14, step),
            withSpring(0, SPRING.loose)
          );
          break;
        }
      }
    }, [
      reaction,
      animate,
      quiet,
      reducedMotion,
      silhouette,
      character.massClass,
      isCompact,
      streak,
      hipsReactTx,
      hipsReactTy,
      hipsReactRot,
      hipsReactScaleY,
      torsoReactRot,
      headReactRot,
      headReactTy,
      armFrontReactRot,
      armBackReactRot,
      hatReactTy,
      hatReactRot,
      earBackReactRot,
      earFrontReactRot,
      tailReactRot,
      neckReactRot,
      capeReactRot,
    ]);

    useEffect(() => {
      if (!appActive || reducedMotion) {
        cancelAnimation(hipsReactTx);
        cancelAnimation(hipsReactTy);
        cancelAnimation(hipsReactRot);
        cancelAnimation(hipsReactScaleY);
        cancelAnimation(torsoReactRot);
        cancelAnimation(headReactRot);
        cancelAnimation(headReactTy);
        cancelAnimation(armFrontReactRot);
        cancelAnimation(armBackReactRot);
        cancelAnimation(hatReactTy);
        cancelAnimation(hatReactRot);
        cancelAnimation(earBackReactRot);
        cancelAnimation(earFrontReactRot);
        cancelAnimation(tailReactRot);
        cancelAnimation(neckReactRot);
        cancelAnimation(capeReactRot);
        hipsReactTx.value = 0;
        hipsReactTy.value = 0;
        hipsReactRot.value = 0;
        hipsReactScaleY.value = 1;
        torsoReactRot.value = 0;
        headReactRot.value = 0;
        headReactTy.value = 0;
        armFrontReactRot.value = 0;
        armBackReactRot.value = 0;
        hatReactTy.value = 0;
        hatReactRot.value = 0;
        earBackReactRot.value = 0;
        earFrontReactRot.value = 0;
        tailReactRot.value = 0;
        neckReactRot.value = 0;
        capeReactRot.value = 0;
      }
      return () => {
        if (reactionTimerRef.current) {
          clearTimeout(reactionTimerRef.current);
          reactionTimerRef.current = null;
        }
      };
    }, [
      appActive,
      reducedMotion,
      hipsReactTx,
      hipsReactTy,
      hipsReactRot,
      hipsReactScaleY,
      torsoReactRot,
      headReactRot,
      headReactTy,
      armFrontReactRot,
      armBackReactRot,
      hatReactTy,
      hatReactRot,
      earBackReactRot,
      earFrontReactRot,
      tailReactRot,
      neckReactRot,
      capeReactRot,
    ]);

    const compiledEmote = useMemo(() => compileEmoteForWorklet(emote), [emote]);
    const compiledEmoteSV = useSharedValue<CompiledEmote | null>(compiledEmote);
    const emoteElapsedMsSV = useSharedValue<number>(0);

    useEffect(() => {
      compiledEmoteSV.value = compiledEmote;
      emoteElapsedMsSV.value = 0;
      setEmoteEmotion(emote ? emote.defaultEmotion : null);
    }, [compiledEmote, emote, emotePlayId, compiledEmoteSV, emoteElapsedMsSV]);

    useEffect(() => {
      if (!emote || !shouldRunLiveLoop) return;
      const timers: ReturnType<typeof setTimeout>[] = [];
      let cancelled = false;

      const schedulePass = () => {
        if (cancelled) return;
        setEmoteEmotion(emote.defaultEmotion);
        for (let i = 0; i < emote.keyframes.length; i++) {
          const kf = emote.keyframes[i];
          if (!kf.emotion) continue;
          const delayMs = Math.round(kf.t * emote.durationMs);
          if (delayMs <= 0) {
            setEmoteEmotion(kf.emotion);
          } else {
            timers.push(
              setTimeout(() => {
                if (!cancelled) setEmoteEmotion(kf.emotion!);
              }, delayMs)
            );
          }
        }
        if (emote.loop) {
          timers.push(setTimeout(schedulePass, emote.durationMs));
        }
      };

      schedulePass();
      return () => {
        cancelled = true;
        for (const t of timers) clearTimeout(t);
      };
    }, [emote, emotePlayId, shouldRunLiveLoop]);

    const phaseSeed = useMemo(() => (seedFromKey(character.id) % 628) / 100, [character.id]);
    // Fixed-size 20-float simulation & 2nd-order damped spring buffer (zero worklet allocations!):
    // [0..3]: bPhase, wPhase, sPhase, elapsedSec
    // [4..7]: prevInit, prevHipsX, prevHipsY, prevTorsoRot
    // [8..9]: hatY (pos, vel) | [10..11]: hatRot | [12..13]: capeRot
    // [14..15]: earL | [16..17]: earR | [18..19]: neckRot
    const simPhasesSV = useSharedValue<number[]>([
      phaseSeed,
      phaseSeed * 1.4,
      phaseSeed * 0.7,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    ]);

    const breathHz = 1000 / Math.max(800, character.motion.breathCycleMs);
    const tailHz = 1000 / Math.max(500, character.motion.tailCycleMs);
    const breathAmp = Math.min(IDLE_LOOP.creatureBreathMax, character.motion.breathIntensity);
    const earAmp = character.motion.earSwayDeg;
    const tailAmp = character.motion.tailWagDeg;
    const tiltAmp = character.motion.idleTiltDeg;

    const biasHeadRot = emotionMeta.poseBias?.headTiltDeg ?? 0;
    const biasTorsoRot = emotionMeta.poseBias?.torsoTiltDeg ?? 0;
    const biasEarRot = emotionMeta.poseBias?.earTiltDeg ?? 0;
    const biasSquashY = emotionMeta.poseBias?.squashY ?? 1;

    const moodRateMult =
      mood === 'victory' || mood === 'urgent'
        ? 1.7
        : mood === 'anticipation'
          ? 1.5
          : mood === 'streak'
            ? 1.3
            : mood === 'sleepy' || mood === 'defeat'
              ? 0.55
              : 1.0;

    // Apply static emotion posture bias cleanly when live frame loop is paused (reducedMotion / Emotion Sheet)
    useEffect(() => {
      if (shouldRunLiveLoop || scrubEmoteProgress !== undefined) return;
      const nextBuf = makeEmptyBoneBuffer();
      if (!silhouette && !quiet) {
        nextBuf[4] = biasSquashY;
        nextBuf[3] = 1 / Math.max(0.75, Math.min(1.25, biasSquashY));
        nextBuf[7] = biasTorsoRot;
        nextBuf[12] = biasHeadRot;
        nextBuf[42] = biasEarRot;
        nextBuf[47] = -biasEarRot * 0.85;
      }
      boneBuf.value = nextBuf;
    }, [
      shouldRunLiveLoop,
      scrubEmoteProgress,
      silhouette,
      quiet,
      biasSquashY,
      biasTorsoRot,
      biasHeadRot,
      biasEarRot,
      boneBuf,
    ]);

    useGuardedFrameCallback(
      (frameInfo) => {
        'worklet';
        const dtMs = frameInfo.timeSincePreviousFrame;
        if (dtMs === null || dtMs <= 0) return;
        const clampedMs = dtMs > 50 ? 50 : dtMs;
        const dt = clampedMs / 1000;

        const phases = simPhasesSV.value;
        const bPhase = (phases[0] + TAU * breathHz * moodRateMult * dt) % TAU;
        const wPhase = (phases[1] + TAU * tailHz * moodRateMult * dt) % TAU;
        const sPhase = (phases[2] + TAU * breathHz * IDLE_LOOP.goldenSwayRatio * moodRateMult * dt) % TAU;
        const elapsedSec = (phases[3] + dt) % 10000;
        phases[0] = bPhase;
        phases[1] = wPhase;
        phases[2] = sPhase;
        phases[3] = elapsedSec;

        const em = compiledEmoteSV.value;
        let emT = 0;
        let hasEmote = false;
        if (em !== null) {
          hasEmote = true;
          let nextMs = emoteElapsedMsSV.value + clampedMs;
          if (em.loop) {
            nextMs = nextMs % em.durationMs;
          } else if (nextMs > em.durationMs) {
            nextMs = em.durationMs;
          }
          emoteElapsedMsSV.value = nextMs;
          emT = nextMs / em.durationMs;
        }

        // Non-sine weighted organic breath (slow-in / slow-out asymmetry)
        const breathWave = (Math.sin(bPhase) + 0.24 * Math.sin(2 * bPhase - 0.55)) * 0.85;
        const swaySin = Math.sin(sPhase);
        const wagSin = Math.sin(wPhase);
        const headLagSin = Math.sin(bPhase - OVERLAP.headRad);
        const earLeftLagSin = Math.sin(bPhase - OVERLAP.leftAppendageRad);
        const earRightLagSin = Math.sin(bPhase - OVERLAP.rightAppendageRad);
        const capeLagSin = Math.sin(sPhase - OVERLAP.cloakTipRad);

        const updateBuf = <T extends number[]>(buf: T): T => {
          'worklet';
          if (hasEmote && em !== null) {
            for (let b = 0; b < BONE_COUNT; b++) {
              sampleCompiledBoneInto(em.tracks[b], emT, buf, b * 5);
            }
          } else {
            for (let i = 0; i < BONE_COUNT; i++) {
              const o = i * 5;
              buf[o] = 0;
              buf[o + 1] = 0;
              buf[o + 2] = 0;
              buf[o + 3] = 1;
              buf[o + 4] = 1;
            }
          }

          const idleScale = hasEmote ? 0.25 : 1;

          // 0: hips (grounded plush mochi squish breath + curved U-arc weight shift!)
          const breathSy = 1 + breathWave * breathAmp * idleScale;
          buf[0] += swaySin * 1.45 * idleScale;
          buf[1] += (Math.abs(swaySin) * 0.85 + breathWave * 0.45) * idleScale;
          buf[3] *= 1 / breathSy;
          buf[4] *= breathSy * (hasEmote ? 1 : biasSquashY);

          // 1: torso (gentle rock + emotion posture bias)
          buf[7] += swaySin * tiltAmp * idleScale + (hasEmote ? 0 : biasTorsoRot);

          // 2: head (overlapping follow-through lag + lagged secondary head micro-squash!)
          const headSquashY = 1 + Math.sin(bPhase - 0.68) * 0.022 * idleScale;
          buf[11] += headLagSin * 0.65 * idleScale;
          buf[12] += headLagSin * (tiltAmp * 1.18) * idleScale + (hasEmote ? 0 : biasHeadRot);
          buf[13] *= 1 / headSquashY;
          buf[14] *= headSquashY;

          // 3 & 4: viewer's left & right tucked plush paws (gentle breathing sway)
          buf[17] += swaySin * 3.2 * idleScale;
          buf[22] += -swaySin * 3.4 * idleScale;

          // 7: tail (base rhythmic wag)
          buf[37] += wagSin * tailAmp * idleScale;

          // 8 & 9: viewer's left & right ears / Axolotl gills (asymmetric base phases — zero twinning!)
          buf[42] += earLeftLagSin * earAmp * idleScale + (hasEmote ? 0 : biasEarRot);
          buf[47] += -earRightLagSin * (earAmp * 0.9) * idleScale - (hasEmote ? 0 : biasEarRot * 0.85);

          // 6 Distinct Species Living Idle Signatures (deterministic, zero allocations!)
          if (speciesCode === 0) {
            // orange_tabby: deep cozy purr-squash + sweeping cat-tail S-curl (+12° arc) + cozy head sway + 2.0s ear twitch!
            const purrSy = 1 + (breathWave < 0 ? breathWave * 0.028 : breathWave * 0.018) * idleScale;
            buf[4] *= purrSy;
            buf[3] *= 1 / purrSy;
            buf[0] += swaySin * 1.1 * idleScale;
            buf[11] += headLagSin * 1.05 * idleScale;
            buf[12] += Math.sin(sPhase - 0.5) * 3.8 * idleScale;
            buf[37] += (Math.sin(wPhase) * 14.5 + Math.sin(2 * wPhase - 0.7) * 9.5) * idleScale;
            const catBeat = (elapsedSec + 1.55) % 2.0;
            if (catBeat < 0.3) {
              const u = catBeat / 0.3;
              const twitch =
                u < 0.35
                  ? (u / 0.35) * 18
                  : u < 0.7
                    ? 18 - ((u - 0.35) / 0.35) * 28
                    : -10 * (1 - (u - 0.7) / 0.3);
              buf[42] += twitch * idleScale;
            }
          } else if (speciesCode === 1) {
            // sly_fox: unmistakable 2.0s single-ear alert flick (0.32s, +22° -> -9° -> 0°) + sly head tilt + lush tail sweep!
            const foxBeat = (elapsedSec + 1.52) % 2.0;
            if (foxBeat < 0.32) {
              const u = foxBeat / 0.32;
              const flick =
                u < 0.34
                  ? (u / 0.34) * 22
                  : u < 0.68
                    ? 22 - ((u - 0.34) / 0.34) * 31
                    : -9 * (1 - (u - 0.68) / 0.32);
              buf[47] += flick * idleScale;
            }
            buf[12] += (Math.sin(sPhase - 0.4) * 4.6 + 2.0) * idleScale;
            buf[37] += (Math.sin(wPhase) * 9.5 + Math.sin(2 * wPhase - 0.5) * 10.5) * idleScale;
          } else if (speciesCode === 2) {
            // panda: warm plush dumpling belly-rock (±4.8° / lagged head ∓3.6°) + alternating ear wiggle (±9.5°) + cozy arm-tuck bounce (±11°)!
            const bellySy = 1 + breathWave * 0.036 * idleScale;
            buf[4] *= bellySy;
            buf[3] *= 1 / bellySy;
            buf[0] += swaySin * 1.65 * idleScale;
            buf[7] += swaySin * 4.8 * idleScale;
            buf[12] += -Math.sin(sPhase - 0.45) * 3.6 * idleScale;
            buf[16] += Math.sin(bPhase - 0.35) * 1.2 * idleScale;
            buf[21] += Math.sin(bPhase + 0.45) * 1.2 * idleScale;
            buf[17] += Math.sin(bPhase - 0.3) * 11.2 * idleScale;
            buf[22] += -Math.sin(bPhase + 0.4) * 11.2 * idleScale;
            buf[42] += Math.sin(bPhase * 1.25) * 9.5 * idleScale;
            buf[47] += -Math.sin(bPhase * 1.25 + 1.1) * 9.5 * idleScale;
          } else if (speciesCode === 3) {
            // emperor_penguin: unmistakable waddle roll (±6.8°) + outward flipper flap (±16.5°) + alternating foot-lift (-2.6u)!
            const waddle = Math.sin(bPhase * 1.25);
            const flipper = Math.sin(bPhase * 1.25 - 0.32);
            buf[0] += waddle * 1.45 * idleScale;
            buf[7] += waddle * 6.8 * idleScale;
            buf[12] += Math.sin(bPhase * 1.25 - 0.55) * 4.4 * idleScale;
            if (waddle > 0) {
              buf[26] += -waddle * 2.6 * idleScale;
              buf[27] += -waddle * 10.5 * idleScale;
            } else {
              buf[31] += waddle * 2.6 * idleScale;
              buf[32] += -waddle * 10.5 * idleScale;
            }
            buf[17] += (flipper * 16.5 - 3.5) * idleScale;
            buf[22] += (-flipper * 16.5 + 3.5) * idleScale;
          } else if (speciesCode === 4) {
            // corgi: joyful double-beat bounce + alternating eager radar-ear perk + rapid nub wag
            const hop = Math.abs(Math.sin(bPhase));
            buf[1] += -hop * 1.65 * idleScale;
            const hopSy = 1 + (hop - 0.5) * 0.055 * idleScale;
            buf[4] *= hopSy;
            buf[3] *= 1 / hopSy;
            buf[42] += Math.sin(bPhase * 1.2) * 5.8 * idleScale;
            buf[47] += Math.sin(bPhase * 1.2 + 1.4) * 5.8 * idleScale;
            buf[37] += Math.sin(wPhase * 1.6) * 20 * idleScale;
          } else if (speciesCode === 5) {
            // axolotl: dreamy buoyant water hover-bob + lush 2-phase staggered gill frond wave (±11.5°) + soft fin drift!
            const gillL = Math.sin(bPhase * 1.4);
            const gillR = Math.sin(bPhase * 1.4 - 1.1);
            buf[1] += (-1.2 + Math.sin(bPhase) * 2.1) * idleScale;
            buf[42] += gillL * 11.5 * idleScale;
            buf[44] *= 1 + gillL * 0.052 * idleScale;
            buf[47] += -gillR * 11.5 * idleScale;
            buf[49] *= 1 + gillR * 0.052 * idleScale;
            buf[37] += (Math.sin(wPhase * 0.85) * 9.5 + Math.sin(wPhase * 1.7 - 0.8) * 3.2) * idleScale;
          }

          // True 2nd-Order Damped Spring Follow-Through (hatY, hatRot, capeRot, earL, earR, neckRot)
          const currHipsX = buf[0] + hipsReactTx.value;
          const currHipsY = buf[1] + hipsReactTy.value;
          const currTorsoRot = buf[7] + torsoReactRot.value;

          let vx = 0;
          let vy = 0;
          let vrot = 0;
          if (phases[4] === 1) {
            vx = (currHipsX - phases[5]) / dt;
            vy = (currHipsY - phases[6]) / dt;
            vrot = (currTorsoRot - phases[7]) / dt;
            if (vx < -220) vx = -220;
            else if (vx > 220) vx = 220;
            if (vy < -220) vy = -220;
            else if (vy > 220) vy = 220;
            if (vrot < -420) vrot = -420;
            else if (vrot > 420) vrot = 420;
          } else {
            phases[4] = 1;
          }
          phases[5] = currHipsX;
          phases[6] = currHipsY;
          phases[7] = currTorsoRot;

          // Target inertia offsets (falling -> hat floats up; rolling -> hat/cape/neck/ears trail behind!)
          let targetHatY = -vy * 0.048;
          if (targetHatY < -4.8) targetHatY = -4.8;
          else if (targetHatY > 3.2) targetHatY = 3.2;

          let targetHatRot = -vrot * 0.095;
          if (targetHatRot < -16) targetHatRot = -16;
          else if (targetHatRot > 16) targetHatRot = 16;

          let targetCapeRot = -vrot * 0.145 - vx * 0.12;
          if (targetCapeRot < -22) targetCapeRot = -22;
          else if (targetCapeRot > 22) targetCapeRot = 22;

          let targetEarL = -vy * 0.11 - vrot * 0.075;
          if (targetEarL < -16) targetEarL = -16;
          else if (targetEarL > 16) targetEarL = 16;

          let targetEarR = vy * 0.11 - vrot * 0.075;
          if (targetEarR < -16) targetEarR = -16;
          else if (targetEarR > 16) targetEarR = 16;

          let targetNeckRot = -vrot * 0.115 + vy * 0.055;
          if (targetNeckRot < -14) targetNeckRot = -14;
          else if (targetNeckRot > 14) targetNeckRot = 14;

          const spHatY = stepSpring(phases, 8, 9, targetHatY, hatSpringK, hatSpringC, dt, -7, 5);
          const spHatRot = stepSpring(phases, 10, 11, targetHatRot, hatSpringK, hatSpringC, dt, -22, 22);
          const spCapeRot = stepSpring(phases, 12, 13, targetCapeRot, capeSpringK, capeSpringC, dt, -26, 26);
          const spEarL = stepSpring(phases, 14, 15, targetEarL, 210, 11.5, dt, -20, 20);
          const spEarR = stepSpring(phases, 16, 17, targetEarR, 195, 10.8, dt, -20, 20);
          const spNeckRot = stepSpring(phases, 18, 19, targetNeckRot, neckSpringK, neckSpringC, dt, -16, 16);

          // Apply lagged spring follow-through to ears, hat, cape, and neckwear!
          buf[42] += spEarL;
          buf[47] += spEarR;

          // 10: hatBounce
          buf[51] += spHatY + headLagSin * 0.32 * idleScale;
          buf[52] += spHatRot + capeLagSin * 1.3 * idleScale;

          // 11: capeSway
          buf[57] += capeLagSin * 4.5 * idleScale + spCapeRot;

          // 12: neckSway (bandanas, scarves, bell-collars & neckerchiefs lag 2-3 frames behind torso!)
          buf[61] += headLagSin * 0.35 * idleScale + spHatY * 0.25;
          buf[62] += spNeckRot + capeLagSin * 1.9 * idleScale;

          return buf;
        };

        if (typeof boneBuf.modify === 'function') {
          boneBuf.modify(updateBuf);
        } else if (boneBuf.value) {
          updateBuf(boneBuf.value);
        }
      },
      shouldRunLiveLoop,
      'SkeletalRigRenderer'
    );

    const staticBones = scrubSample?.bones ?? null;
    const hipsStyle = useBoneStyle(
      boneBuf,
      'hips',
      pivots.hips,
      unit,
      hipsReactTx,
      hipsReactTy,
      hipsReactRot,
      hipsReactScaleY,
      staticBones?.hips
    );

    const lightweightBreathAmp = Math.min(IDLE_LOOP.creatureBreathMax, character.motion.breathIntensity);
    const lightweightFootAnchorY = (pivots.hips.y - 50) * unit;
    const lightweightHipsStyle = useAnimatedStyle(() => {
      if (!shouldLightweightBreathe) {
        return { transform: [{ scaleX: 1 }, { scaleY: 1 }] };
      }
      const sy = 1 + lightweightBreath.value * lightweightBreathAmp;
      const sx = 1 / sy;
      return {
        transform: [
          { translateY: lightweightFootAnchorY },
          { scaleX: sx },
          { scaleY: sy },
          { translateY: -lightweightFootAnchorY },
        ],
      };
    });

    // Dynamic grounding shadow coupled inversely to live hips height, lateral shift & squash!
    const shadowAnchorY = (91.5 - 50) * unit;
    const hasStaticHips = staticBones?.hips !== undefined;
    const staticHipsTx = staticBones?.hips.tx ?? 0;
    const staticHipsTy = staticBones?.hips.ty ?? 0;
    const staticHipsSx = staticBones?.hips.scaleX ?? 1;
    const shadowStyle = useAnimatedStyle(() => {
      if (lightweight) {
        const sy = shouldLightweightBreathe ? 1 + lightweightBreath.value * lightweightBreathAmp : 1;
        const sx = 1 / sy;
        return {
          opacity: 0.62,
          transform: [
            { translateY: shadowAnchorY },
            { scaleX: sx },
            { scaleY: 1 },
            { translateY: -shadowAnchorY },
          ],
        };
      }
      const buf = boneBuf.value;
      const tx = (hasStaticHips ? staticHipsTx : buf[0]) + hipsReactTx.value;
      const ty = (hasStaticHips ? staticHipsTy : buf[1]) + hipsReactTy.value;
      const reactSy = hipsReactScaleY.value;
      const reactSx = reactSy !== 1 ? 1 / Math.max(0.68, Math.min(1.35, reactSy)) : 1;
      const hipsSx = (hasStaticHips ? staticHipsSx : buf[3]) * reactSx;
      const liftScale = Math.max(0.64, Math.min(1.18, 1 + ty * 0.024));
      const finalSx = hipsSx * liftScale;
      const finalSy = Math.max(0.68, Math.min(1.14, 1 + ty * 0.018));
      const shadowOpacity = Math.max(0.24, Math.min(0.72, 0.62 + ty * 0.018));
      return {
        opacity: shadowOpacity,
        transform: [
          { translateX: tx * unit },
          { translateY: shadowAnchorY },
          { scaleX: finalSx },
          { scaleY: finalSy },
          { translateY: -shadowAnchorY },
        ],
      };
    });

    const torsoStyle = useBoneStyle(
      boneBuf,
      'torso',
      pivots.torso,
      unit,
      undefined,
      undefined,
      torsoReactRot,
      undefined,
      staticBones?.torso
    );
    const torsoBackMirrorStyle = useBoneStyle(
      boneBuf,
      'torso',
      pivots.torso,
      unit,
      undefined,
      undefined,
      torsoReactRot,
      undefined,
      staticBones?.torso
    );
    const torsoBodyMirrorStyle = useBoneStyle(
      boneBuf,
      'torso',
      pivots.torso,
      unit,
      undefined,
      undefined,
      torsoReactRot,
      undefined,
      staticBones?.torso
    );
    const capeStyle = useBoneStyle(
      boneBuf,
      'capeSway',
      sockets.back,
      unit,
      undefined,
      undefined,
      capeReactRot,
      undefined,
      staticBones?.capeSway
    );
    const neckStyle = useBoneStyle(
      boneBuf,
      'neckSway',
      sockets.neck,
      unit,
      undefined,
      undefined,
      neckReactRot,
      undefined,
      staticBones?.neckSway
    );
    const tailStyle = useBoneStyle(
      boneBuf,
      'tail',
      pivots.tail,
      unit,
      undefined,
      undefined,
      tailReactRot,
      undefined,
      staticBones?.tail
    );
    const legBackStyle = useBoneStyle(
      boneBuf,
      'legBack',
      pivots.legBack,
      unit,
      undefined,
      undefined,
      undefined,
      undefined,
      staticBones?.legBack
    );
    const legFrontStyle = useBoneStyle(
      boneBuf,
      'legFront',
      pivots.legFront,
      unit,
      undefined,
      undefined,
      undefined,
      undefined,
      staticBones?.legFront
    );
    const armBackStyle = useBoneStyle(
      boneBuf,
      'armBack',
      pivots.armBack,
      unit,
      undefined,
      undefined,
      armBackReactRot,
      undefined,
      staticBones?.armBack
    );
    const armFrontStyle = useBoneStyle(
      boneBuf,
      'armFront',
      pivots.armFront,
      unit,
      undefined,
      undefined,
      armFrontReactRot,
      undefined,
      staticBones?.armFront
    );
    const propStyle = useBoneStyle(
      boneBuf,
      'prop',
      sockets.handR,
      unit,
      undefined,
      undefined,
      undefined,
      undefined,
      staticBones?.prop
    );
    const headStyle = useBoneStyle(
      boneBuf,
      'head',
      pivots.head,
      unit,
      undefined,
      headReactTy,
      headReactRot,
      undefined,
      staticBones?.head
    );
    const earBackStyle = useBoneStyle(
      boneBuf,
      'earBack',
      pivots.earBack,
      unit,
      undefined,
      undefined,
      earBackReactRot,
      undefined,
      staticBones?.earBack
    );
    const earFrontStyle = useBoneStyle(
      boneBuf,
      'earFront',
      pivots.earFront,
      unit,
      undefined,
      undefined,
      earFrontReactRot,
      undefined,
      staticBones?.earFront
    );
    const hatBackStyle = useBoneStyle(
      boneBuf,
      'hatBounce',
      sockets.hat,
      unit,
      undefined,
      hatReactTy,
      hatReactRot,
      undefined,
      staticBones?.hatBounce
    );
    const hatFrontStyle = useBoneStyle(
      boneBuf,
      'hatBounce',
      sockets.hat,
      unit,
      undefined,
      hatReactTy,
      hatReactRot,
      undefined,
      staticBones?.hatBounce
    );

    const partCtx = useMemo<RigPartRenderContext>(
      () => ({
        palette: character.palette,
        sockets,
        emotion: resolvedEmotion,
        healthState,
        silhouette,
      }),
      [character.palette, sockets, resolvedEmotion, healthState, silhouette]
    );

    const resolvedParts = useMemo(() => {
      const charId = character.id;
      const tail = resolvePartContent(character.parts.tail, partCtx);
      const legBack = resolvePartContent(character.parts.legBack, partCtx);
      const legFront = resolvePartContent(character.parts.legFront, partCtx);
      const torsoBase = resolvePartContent(character.parts.torsoBase, partCtx);
      const armBack = resolvePartContent(character.parts.armBack, partCtx);
      const armFront = resolvePartContent(character.parts.armFront, partCtx);
      const head = resolvePartContent(character.parts.head, partCtx);
      const markings = resolvePartContent(character.parts.markings, partCtx);
      const snout = resolvePartContent(character.parts.snoutOrBeak, partCtx);
      const snoutOverlay = resolvePartContent(character.parts.snoutOverlay, partCtx);
      const earBack = resolvePartContent(character.parts.earBack, partCtx);
      const earFront = resolvePartContent(character.parts.earFront, partCtx);

      const capeColors = capeItem
        ? getCosmeticColors(capeItem.defaultColors, colorOverrides?.cape)
        : null;
      const outfitColors = outfitItem
        ? getCosmeticColors(outfitItem.defaultColors, colorOverrides?.outfit)
        : null;
      const neckColors = neckItem
        ? getCosmeticColors(neckItem.defaultColors, colorOverrides?.neck)
        : null;
      const hatColors = hatItem
        ? getCosmeticColors(hatItem.defaultColors, colorOverrides?.hat)
        : null;
      const eyewearColors = eyewearItem
        ? getCosmeticColors(eyewearItem.defaultColors, colorOverrides?.eyewear)
        : null;
      const propColors = propItem
        ? getCosmeticColors(propItem.defaultColors, colorOverrides?.prop)
        : null;

      const capeBackShapes =
        capeItem?.renderBack && capeColors ? capeItem.renderBack(sockets, capeColors, charId) : [];
      const capeFrontShapes =
        capeItem?.renderFront && capeColors ? capeItem.renderFront(sockets, capeColors, charId) : [];

      const neckBackShapes =
        neckItem?.renderBack && neckColors ? neckItem.renderBack(sockets, neckColors, charId) : [];
      const neckFrontShapes =
        neckItem?.renderFront && neckColors ? neckItem.renderFront(sockets, neckColors, charId) : [];

      const outfitTorsoShapes =
        outfitItem?.outfitLayers?.torso && outfitColors
          ? outfitItem.outfitLayers.torso(sockets, outfitColors, charId)
          : outfitItem?.renderFront && outfitColors
            ? outfitItem.renderFront(sockets, outfitColors, charId)
            : [];
      const outfitNeckShapes =
        outfitItem?.outfitLayers?.neck && outfitColors
          ? outfitItem.outfitLayers.neck(sockets, outfitColors, charId)
          : [];
      const outfitArmBackShapes =
        outfitItem?.outfitLayers?.armBack && outfitColors
          ? outfitItem.outfitLayers.armBack(sockets, outfitColors, charId)
          : [];
      const outfitArmFrontShapes =
        outfitItem?.outfitLayers?.armFront && outfitColors
          ? outfitItem.outfitLayers.armFront(sockets, outfitColors, charId)
          : [];

      const hatBackShapes =
        hatItem?.renderBack && hatColors ? hatItem.renderBack(sockets, hatColors, charId) : [];
      const hatFrontShapes =
        hatItem?.renderFront && hatColors ? hatItem.renderFront(sockets, hatColors, charId) : [];

      const eyewearShapes =
        eyewearItem?.renderFront && eyewearColors
          ? eyewearItem.renderFront(sockets, eyewearColors, charId)
          : [];

      const propBackShapes =
        propItem?.renderBack && propColors ? propItem.renderBack(sockets, propColors, charId) : [];
      const propFrontShapes =
        propItem?.renderFront && propColors ? propItem.renderFront(sockets, propColors, charId) : [];

      return {
        tail,
        legBack,
        legFront,
        // Plump mochi pear torso + outfit torso body (rendered beneath sitting paws/feet & tucked front arms!)
        torsoBodyShapes: [...torsoBase.shapes, ...outfitTorsoShapes],
        torsoExtra: torsoBase.customNode,
        // Dedicated neckwear layer (Star Bandana, Striped Fringe Scarf, Explorer Neckerchief, Red Bell Collar!)
        // cleanly OVER outfit torso & arm shoulders and UNDER the mochi head chin!
        neckOverlayShapes: [...outfitNeckShapes, ...capeFrontShapes, ...neckFrontShapes],
        armBackShapes: [...armBack.shapes, ...outfitArmBackShapes],
        armBackExtra: armBack.customNode,
        armFrontShapes: [...armFront.shapes, ...outfitArmFrontShapes],
        armFrontExtra: armFront.customNode,
        headShapes: [...head.shapes, ...markings.shapes, ...snout.shapes],
        headExtra: (
          <>
            {head.customNode}
            {markings.customNode}
            {snout.customNode}
          </>
        ),
        snoutOverlay,
        earBack,
        earFront,
        capeBackShapes: [...capeBackShapes, ...neckBackShapes],
        hatBackShapes,
        hatFrontShapes,
        eyewearShapes,
        propShapes: [...propBackShapes, ...propFrontShapes],
      };
    }, [
      character.id,
      character.parts,
      partCtx,
      sockets,
      capeItem,
      outfitItem,
      neckItem,
      hatItem,
      eyewearItem,
      propItem,
      colorOverrides,
    ]);

    const stageTransform = useMemo<ViewStyle>(() => {
      const hasScale =
        Math.abs(character.bodyScale.x - 1) > 0.005 ||
        Math.abs(character.bodyScale.y - 1) > 0.005;
      if (closeup === 'face') {
        const { cx, cy, scale } = character.faceCrop;
        const normCx = cx > 1 ? cx / 100 : cx;
        const normCy = cy > 1 ? cy / 100 : cy;
        const tx = (0.5 - normCx) * size * scale;
        const ty = (0.5 - normCy) * size * scale;
        return {
          transform: hasScale
            ? [
                { translateX: tx },
                { translateY: ty },
                { scale },
                { scaleX: character.bodyScale.x },
                { scaleY: character.bodyScale.y },
              ]
            : [{ translateX: tx }, { translateY: ty }, { scale }],
        };
      }
      if (hasScale) {
        return {
          transform: [
            { scaleX: character.bodyScale.x },
            { scaleY: character.bodyScale.y },
          ],
        };
      }
      return {};
    }, [closeup, character.faceCrop, character.bodyScale, size]);

    const earMode = sockets.hat.earMode;

    const earBackLayer = (
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, earBackStyle]}>
        <RigSvgLayer
          shapes={resolvedParts.earBack.shapes}
          extraNode={resolvedParts.earBack.customNode}
          palette={character.palette}
          silhouette={silhouette}
          uid={uid}
          layerTag="earb"
        />
      </Animated.View>
    );

    const earFrontLayer = (
      <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, earFrontStyle]}>
        <RigSvgLayer
          shapes={resolvedParts.earFront.shapes}
          extraNode={resolvedParts.earFront.customNode}
          palette={character.palette}
          silhouette={silhouette}
          uid={uid}
          layerTag="earf"
        />
      </Animated.View>
    );

    const hatBackLayer =
      resolvedParts.hatBackShapes.length > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, hatBackStyle]}>
          <RigSvgLayer
            shapes={resolvedParts.hatBackShapes}
            palette={character.palette}
            silhouette={silhouette}
            uid={uid}
            layerTag="hatb"
          />
        </Animated.View>
      ) : null;

    const hatFrontLayer =
      resolvedParts.hatFrontShapes.length > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, hatFrontStyle]}>
          <RigSvgLayer
            shapes={resolvedParts.hatFrontShapes}
            palette={character.palette}
            silhouette={silhouette}
            uid={uid}
            layerTag="hatf"
          />
        </Animated.View>
      ) : null;

    return (
      <View
        testID={testID}
        style={[
          styles.root,
          { width: size, height: size },
          closeup === 'face' && styles.clipFace,
        ]}
        pointerEvents="none"
      >
        {/* Dynamic warm muted storybook oval grounding shadow coupled inversely to live hips height & squash */}
        {showShadow && closeup === 'full' && !silhouette && (
          <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, shadowStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Ellipse cx={50} cy={91.5} rx={32} ry={5.8} fill={MOCHI_GROUND_SHADOW} opacity={1} />
            </Svg>
          </Animated.View>
        )}

        <View style={[StyleSheet.absoluteFill, stageTransform]}>
          {/* ROOT -> HIPS (True Parent Bone cascading to full front-facing mochi skeleton) */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              WEB_WILL_CHANGE,
              lightweight ? lightweightHipsStyle : hipsStyle,
            ]}
          >
            {/* 1. Back Slot (Symmetric Capes, Fairy/Angel Wings, Jetpacks, Backpacks) */}
            {resolvedParts.capeBackShapes.length > 0 && (
              <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, torsoBackMirrorStyle]}>
                <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, capeStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.capeBackShapes}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="cape"
                  />
                </Animated.View>
              </Animated.View>
            )}

            {/* 2. Tail (Fox flame tail, Tabby striped tail, Corgi fluffy nub, Axolotl fin) */}
            <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, tailStyle]}>
              <RigSvgLayer
                shapes={resolvedParts.tail.shapes}
                extraNode={resolvedParts.tail.customNode}
                palette={character.palette}
                silhouette={silhouette}
                uid={uid}
                layerTag="tail"
              />
            </Animated.View>

            {/* 3. Plump Mochi Pear Torso + Outfit Torso (Explorer Vest, Hoodie, Tuxedo, Robe) */}
            <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, torsoBodyMirrorStyle]}>
              <RigSvgLayer
                shapes={resolvedParts.torsoBodyShapes}
                extraNode={resolvedParts.torsoExtra}
                palette={character.palette}
                silhouette={silhouette}
                uid={uid}
                layerTag="torso"
              />
            </Animated.View>

            {/* 4. Bottom Sitting Paws / Webbed Feet / Axolotl Standing Legs */}
            <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, legBackStyle]}>
              <RigSvgLayer
                shapes={resolvedParts.legBack.shapes}
                extraNode={resolvedParts.legBack.customNode}
                palette={character.palette}
                silhouette={silhouette}
                uid={uid}
                layerTag="legb"
              />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, legFrontStyle]}>
              <RigSvgLayer
                shapes={resolvedParts.legFront.shapes}
                extraNode={resolvedParts.legFront.customNode}
                palette={character.palette}
                silhouette={silhouette}
                uid={uid}
                layerTag="legf"
              />
            </Animated.View>

            {/* 5. TORSO UPPER (tucked front arms + prop, dedicated neck slot, and nested head!) */}
            <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, torsoStyle]}>
              {/* 5a. Viewer's LEFT Arm + Outfit Left Sleeve (tucked softly in front of pear belly & vest!) */}
              <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, armBackStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.armBackShapes}
                  extraNode={resolvedParts.armBackExtra}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="armb"
                />
              </Animated.View>

              {/* 5b. Viewer's RIGHT Arm + Outfit Right Sleeve -> Child Held Prop! */}
              <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, armFrontStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.armFrontShapes}
                  extraNode={resolvedParts.armFrontExtra}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="armf"
                />
                {resolvedParts.propShapes.length > 0 && (
                  <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, propStyle]}>
                    <RigSvgLayer
                      shapes={resolvedParts.propShapes}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="prop"
                    />
                  </Animated.View>
                )}
              </Animated.View>

              {/* 5c. Dedicated Neck Slot (Star Bandana, Striped Fringe Scarf, Explorer Neckerchief, Red Bell Collar — animated 2nd-order spring lag!) */}
              {resolvedParts.neckOverlayShapes.length > 0 && (
                <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, neckStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.neckOverlayShapes}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="neck"
                  />
                </Animated.View>
              )}

              {/* 5d. HEAD (chin overlaps neckwear cleanly; owns hatBack, ears, headBase, face, eyewear, hatFront!) */}
              <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, headStyle]}>
                {earMode === 'behind' && earBackLayer}
                {earMode === 'behind' && earFrontLayer}
                {hatBackLayer}
                {earMode !== 'behind' && earBackLayer}
                {earMode === 'between' && earFrontLayer}

                {/* Head Base + Markings + Snout/Beak */}
                <View style={StyleSheet.absoluteFill}>
                  <RigSvgLayer
                    shapes={resolvedParts.headShapes}
                    extraNode={resolvedParts.headExtra}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="head"
                  />
                </View>

                {/* Expressive Mashimaro Face (10 Swappable Eye Styles + 23 Gameplay Emotions + Dusty Rose Cheeks!) */}
                {!silhouette && (
                  <View style={StyleSheet.absoluteFill}>
                    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
                      <RigFaceExpressions
                        emotion={resolvedEmotion}
                        eyeStyle={resolvedEyeStyle}
                        cheekStyle={character.cheekStyle ?? 'oval'}
                        sockets={sockets}
                        palette={character.palette}
                        blinkStage={effectiveBlinkStage}
                        gazeOffset={gazeOffset}
                        silhouette={silhouette}
                        compact={isCompact}
                      />
                    </Svg>
                  </View>
                )}

                {/* Optional layered nose/beak detail cleanly above mouth */}
                {(resolvedParts.snoutOverlay.shapes.length > 0 ||
                  resolvedParts.snoutOverlay.customNode) && (
                  <View style={StyleSheet.absoluteFill}>
                    <RigSvgLayer
                      shapes={resolvedParts.snoutOverlay.shapes}
                      extraNode={resolvedParts.snoutOverlay.customNode}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="snout"
                    />
                  </View>
                )}

                {/* Parametric Front-Facing Eyewear (9-slice shades, glasses, visor, monocle) */}
                {resolvedParts.eyewearShapes.length > 0 && (
                  <View style={StyleSheet.absoluteFill}>
                    <RigSvgLayer
                      shapes={resolvedParts.eyewearShapes}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="eye"
                    />
                  </View>
                )}

                {/* Hat Front Layer (with secondary spring follow-through!) */}
                {hatFrontLayer}

                {/* Front ear over hat edge when earMode === 'front' */}
                {earMode === 'front' && earFrontLayer}
              </Animated.View>
            </Animated.View>
          </Animated.View>
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  root: {
    position: 'relative',
    overflow: 'visible',
  },
  clipFace: {
    overflow: 'hidden',
  },
  svgOverflow: {
    overflow: 'visible',
  },
});
