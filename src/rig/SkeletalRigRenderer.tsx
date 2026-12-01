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
  EmoteDef,
  EmoteEasingName,
  Point2D,
  RigBoneName,
  RigEmotionId,
  RigFillRef,
  RigPartContent,
  RigPartRenderContext,
  RigReactionType,
  RigShapeSpec,
  SampledBonePose,
  SkeletalRigRendererProps,
} from './types';

/* -------------------------------------------------------------------------- */
/* Declarative SVG Shape Renderer (Pure .ts Specs -> Mochi Storybook SVG)     */
/* -------------------------------------------------------------------------- */

interface CollectedGradient {
  id: string;
  lit: string;
  base: string;
  shadow: string;
}

function collectCustomGradients(
  shapes: readonly RigShapeSpec[],
  prefix: string,
  out: CollectedGradient[],
  map: Map<RigShapeSpec, string>
): void {
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.kind === 'group') {
      collectCustomGradients(s.children, prefix, out, map);
      continue;
    }
    if (s.kind !== 'rim' && s.gradient) {
      const id = `${prefix}-g${out.length}`;
      out.push({ id, lit: s.gradient.lit, base: s.gradient.base, shadow: s.gradient.shadow });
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
    const hasGradient = Boolean(gradId || s.gradient);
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
  const customGrads: CollectedGradient[] = [];
  const customGradMap = new Map<RigShapeSpec, string>();
  if (!silhouette) {
    collectCustomGradients(shapes, prefix, customGrads, customGradMap);
  }

  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100">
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
          {customGrads.map((g) => (
            <LinearGradient key={g.id} id={g.id} x1="0.16" y1="0.06" x2="0.86" y2="0.94">
              <Stop offset="0" stopColor={g.lit} stopOpacity={1} />
              <Stop offset="0.36" stopColor={g.base} stopOpacity={1} />
              <Stop offset="0.82" stopColor={g.base} stopOpacity={1} />
              <Stop offset="1" stopColor={g.shadow} stopOpacity={1} />
            </LinearGradient>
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
  prop: 12,
};

const BONE_COUNT = 13;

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

    // Sync discrete gameplay reactions -> bone impulses + secondary hat/ear follow-through
    useEffect(() => {
      if (!reaction) return;
      if (lastReactionIdRef.current === reaction.id && activeReaction === reaction.type) {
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

      const massSpec = MASS_CLASS[character.massClass];
      const rotBoost = isCompact ? CREATURE_ACTING.compactRotateBoost : 1;
      const intensity = cheerIntensity(streak);

      switch (reaction.type) {
        case 'throw': {
          const wind = { duration: THROW.windMs, easing: EASE.enter };
          const lunge = { duration: THROW.lungeMs, easing: EASE.enter };
          hipsReactTx.value = withSequence(
            withTiming(-4.5, wind),
            withTiming(9, lunge),
            withDelay(THROW.holdMs, withSpring(0, SPRING.settle))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.86, wind),
            withTiming(1.13, lunge),
            withDelay(THROW.holdMs, withSpring(1, SPRING.lively))
          );
          torsoReactRot.value = withSequence(
            withTiming(-9 * rotBoost, wind),
            withTiming(13 * rotBoost, lunge),
            withDelay(THROW.holdMs, withSpring(0, SPRING.lively))
          );
          armFrontReactRot.value = withSequence(
            withTiming(22, wind),
            withTiming(-40, lunge),
            withDelay(THROW.holdMs, withSpring(0, SPRING.playful))
          );
          hatReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(-11, lunge), withSpring(0, SPRING.loose))
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(-2.6, lunge), withSpring(0, SPRING.loose))
          );
          break;
        }

        case 'parry':
        case 'perfect_parry': {
          const isPerf = reaction.type === 'perfect_parry';
          const wind = { duration: HIT.snapMs * 2, easing: EASE.enter };
          const flash = { duration: MS.feedback, easing: EASE.pop };
          hipsReactScaleY.value = withSequence(
            withTiming(0.84, wind),
            withTiming(isPerf ? 1.17 : 1.11, flash),
            withSpring(1, SPRING.playful)
          );
          hipsReactTy.value = withSequence(
            withTiming(2.5, wind),
            withTiming(isPerf ? -7.5 : -4.8, flash),
            withSpring(0, SPRING.lively)
          );
          torsoReactRot.value = withSequence(
            withTiming(-8, wind),
            withTiming(9 * rotBoost, flash),
            withSpring(0, SPRING.lively)
          );
          armFrontReactRot.value = withSequence(
            withTiming(18, wind),
            withTiming(-50, flash),
            withDelay(MS.quick, withSpring(0, SPRING.playful))
          );
          armBackReactRot.value = withSequence(
            withTiming(-12, wind),
            withTiming(38, flash),
            withDelay(MS.quick, withSpring(0, SPRING.playful))
          );
          headReactRot.value = withSequence(
            withTiming(-5, wind),
            withTiming(-7 * rotBoost, flash),
            withSpring(0, SPRING.lively)
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(isPerf ? -5.0 : -3.2, flash), withSpring(0, SPRING.loose))
          );
          break;
        }

        case 'block': {
          const snap = { duration: HIT.snapMs * 2, easing: EASE.enter };
          hipsReactTx.value = withSequence(
            withTiming(-4.2, snap),
            withDelay(MS.feedback, withSpring(0, SPRING.settle))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.86, snap),
            withDelay(MS.feedback, withSpring(1, SPRING.settle))
          );
          torsoReactRot.value = withSequence(
            withTiming(-7, snap),
            withDelay(MS.feedback, withSpring(0, SPRING.settle))
          );
          armFrontReactRot.value = withSequence(
            withTiming(-34, snap),
            withDelay(MS.move, withSpring(0, SPRING.snappy))
          );
          armBackReactRot.value = withSequence(
            withTiming(34, snap),
            withDelay(MS.move, withSpring(0, SPRING.snappy))
          );
          hatReactRot.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(withTiming(-9, snap), withSpring(0, SPRING.loose))
          );
          break;
        }

        case 'mistake': {
          const step = { duration: MS.feedback, easing: EASE.ui };
          hipsReactScaleY.value = withSequence(
            withTiming(0.88, step),
            withSpring(1, SPRING.lively)
          );
          headReactRot.value = withSequence(
            withTiming(-10 * rotBoost, step),
            withTiming(7 * rotBoost, step),
            withSpring(0, SPRING.lively)
          );
          earBackReactRot.value = withSequence(
            withTiming(15, step),
            withSpring(0, SPRING.loose)
          );
          earFrontReactRot.value = withSequence(
            withTiming(-15, step),
            withSpring(0, SPRING.loose)
          );
          hatReactRot.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(withTiming(12, step), withTiming(-7, step), withSpring(0, SPRING.loose))
          );
          break;
        }

        case 'pain': {
          const tier = reaction.tier ?? reaction.hitTier ?? 0;
          const hitHold = hitstopHoldMs(tier);
          const snap = { duration: HIT.snapMs, easing: EASE.enter };
          hipsReactTx.value = withSequence(
            withTiming(-7.5 * massSpec.recoilMult, snap),
            withDelay(hitHold, withSpring(0, SPRING.settle))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(HIT.fighterPainSquash, snap),
            withDelay(hitHold, withSpring(1, SPRING.lively))
          );
          torsoReactRot.value = withSequence(
            withTiming(-13 * rotBoost, snap),
            withDelay(hitHold, withSpring(0, SPRING.lively))
          );
          headReactRot.value = withDelay(
            HIT.snapMs,
            withSequence(
              withTiming(-14 * rotBoost, snap),
              withDelay(hitHold, withSpring(0, SPRING.lively))
            )
          );
          hatReactTy.value = withDelay(
            HIT.snapMs,
            withSequence(withTiming(-4.2, snap), withDelay(hitHold, withSpring(0, SPRING.loose)))
          );
          hatReactRot.value = withDelay(
            HIT.snapMs,
            withSequence(withTiming(-15, snap), withDelay(hitHold, withSpring(0, SPRING.loose)))
          );
          earBackReactRot.value = withSequence(
            withTiming(17, snap),
            withDelay(hitHold, withSpring(0, SPRING.loose))
          );
          earFrontReactRot.value = withSequence(
            withTiming(-17, snap),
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
          const lift = big ? 12 : 7.5 + 3.5 * intensity;

          hipsReactScaleY.value = withSequence(
            withTiming(0.85, wind),
            withTiming(big ? 1.16 : 1.11, rise),
            withTiming(0.9, { duration: CHEER.fallMs, easing: EASE.impact }),
            withSpring(1, SPRING.playful)
          );
          hipsReactTy.value = withSequence(
            withTiming(2.8, wind),
            withTiming(-lift, rise),
            withTiming(0, { duration: CHEER.fallMs, easing: EASE.impact })
          );
          armFrontReactRot.value = withSequence(
            withTiming(10, wind),
            withTiming(-44, rise),
            withSpring(0, SPRING.playful)
          );
          armBackReactRot.value = withSequence(
            withTiming(-10, wind),
            withTiming(44, rise),
            withSpring(0, SPRING.playful)
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(
              withTiming(-4.8, rise),
              withTiming(1.4, { duration: CHEER.fallMs, easing: EASE.impact }),
              withSpring(0, SPRING.loose)
            )
          );
          tailReactRot.value = withSequence(
            withTiming(20, rise),
            withTiming(-15, { duration: MS.feedback, easing: EASE.ui }),
            withSpring(0, SPRING.loose)
          );
          break;
        }

        case 'heal': {
          hipsReactTy.value = withSequence(
            withTiming(2, { duration: CREATURE_FX.reliefDipMs, easing: EASE.enter }),
            withTiming(-6.5, { duration: CREATURE_FX.healRiseMs, easing: EASE.enterSoft }),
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
      activeReaction,
      animate,
      quiet,
      reducedMotion,
      silhouette,
      character.massClass,
      isCompact,
      streak,
      hipsReactTx,
      hipsReactTy,
      hipsReactScaleY,
      torsoReactRot,
      headReactRot,
      armFrontReactRot,
      armBackReactRot,
      hatReactTy,
      hatReactRot,
      earBackReactRot,
      earFrontReactRot,
      tailReactRot,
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
    const simPhasesSV = useSharedValue<number[]>([
      phaseSeed,
      phaseSeed * 1.4,
      phaseSeed * 0.7,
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
        phases[0] = bPhase;
        phases[1] = wPhase;
        phases[2] = sPhase;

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

        const breathSin = Math.sin(bPhase);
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

          const idleScale = hasEmote ? 0.35 : 1;

          // 0: hips (plush mochi squish breath)
          const breathSy = 1 + breathSin * breathAmp * idleScale;
          buf[1] += breathSin * 0.5 * idleScale;
          buf[3] *= 1 / breathSy;
          buf[4] *= breathSy * (hasEmote ? 1 : biasSquashY);

          // 1: torso (gentle rock + emotion posture bias)
          buf[7] += swaySin * tiltAmp * idleScale + (hasEmote ? 0 : biasTorsoRot);

          // 2: head (overlapping follow-through lag behind torso)
          buf[11] += headLagSin * 0.65 * idleScale;
          buf[12] += headLagSin * (tiltAmp * 1.15) * idleScale + (hasEmote ? 0 : biasHeadRot);

          // 3 & 4: viewer's left & right tucked plush paws (gentle breathing sway)
          buf[17] += swaySin * 3.4 * idleScale;
          buf[22] += -swaySin * 3.6 * idleScale;

          // 7: tail (lively wag)
          buf[37] += wagSin * tailAmp * idleScale;

          // 8 & 9: viewer's left & right ears / Axolotl gills (asymmetric phases — zero twinning!)
          buf[42] += earLeftLagSin * earAmp * idleScale + (hasEmote ? 0 : biasEarRot);
          buf[47] += -earRightLagSin * (earAmp * 0.9) * idleScale - (hasEmote ? 0 : biasEarRot * 0.85);

          // 10: hatBounce (secondary velocity drag from vertical hips movement + sway lag)
          const velY = buf[1] - phases[3];
          const velRot = buf[7] - phases[4];
          phases[3] = buf[1];
          phases[4] = buf[7];
          buf[51] += -velY * 0.65 + headLagSin * 0.35 * idleScale;
          buf[52] += -velRot * 0.55 + capeLagSin * 1.4 * idleScale;

          // 11: capeSway (flowing cloak drag lagging behind torso sway)
          buf[57] += capeLagSin * 4.8 * idleScale - velRot * 0.75;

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
      undefined,
      undefined,
      staticBones?.capeSway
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

    const hatItem = equipped?.hat ?? null;
    const eyewearItem = equipped?.eyewear ?? null;
    const neckItem = equipped?.neck ?? null;
    const outfitItem = equipped?.outfit ?? null;
    const capeItem = equipped?.cape ?? null;
    const propItem = equipped?.prop ?? null;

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
        {/* Warm muted storybook oval grounding shadow matching reference art */}
        {showShadow && closeup === 'full' && !silhouette && (
          <View style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100">
              <Ellipse cx={50} cy={91.5} rx={30} ry={5.8} fill={MOCHI_GROUND_SHADOW} opacity={0.62} />
            </Svg>
          </View>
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

              {/* 5c. Dedicated Neck Slot (Star Bandana, Striped Fringe Scarf, Explorer Neckerchief, Red Bell Collar!) */}
              {resolvedParts.neckOverlayShapes.length > 0 && (
                <View style={StyleSheet.absoluteFill}>
                  <RigSvgLayer
                    shapes={resolvedParts.neckOverlayShapes}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="neck"
                  />
                </View>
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
                    <Svg width="100%" height="100%" viewBox="0 0 100 100">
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
});
