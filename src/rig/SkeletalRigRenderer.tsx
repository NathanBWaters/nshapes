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
import { SILHOUETTE_INK, STROKE } from '@/components/illustration/primitives';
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
import { EMOTION_META, RIG_REACTION_HOLD_MS, resolveRigEmotion } from './emotions';
import { RigFaceExpressions } from './expressions';
import {
  ALL_RIG_BONES,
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
/* Declarative SVG Shape Renderer (Pure .ts Specs -> 2-Tone Storybook SVG)    */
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
      return palette.stroke || STROKE;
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
      return palette.stroke || STROKE;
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
          stroke={s.stroke ?? '#FFFDF5'}
          strokeWidth={s.strokeWidth ?? 2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity={s.opacity ?? 0.55}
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
          <LinearGradient id={primaryGradId} x1="0.15" y1="0.05" x2="0.85" y2="0.95">
            <Stop offset="0" stopColor={palette.lit} stopOpacity={1} />
            <Stop offset="0.52" stopColor={palette.base} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.shadow} stopOpacity={1} />
          </LinearGradient>
          <LinearGradient id={secondaryGradId} x1="0.15" y1="0.05" x2="0.85" y2="0.95">
            <Stop offset="0" stopColor={palette.secondaryLit} stopOpacity={1} />
            <Stop offset="0.52" stopColor={palette.secondary} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.secondaryShadow} stopOpacity={1} />
          </LinearGradient>
          {customGrads.map((g) => (
            <LinearGradient key={g.id} id={g.id} x1="0.15" y1="0.05" x2="0.85" y2="0.95">
              <Stop offset="0" stopColor={g.lit} stopOpacity={1} />
              <Stop offset="0.52" stopColor={g.base} stopOpacity={1} />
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

/**
 * Pure zero-allocation worklet writing bone `b`'s interpolated pose into `out` at slot `b * 5`.
 * Layout per bone: [tx, ty, rot, scaleX, scaleY].
 */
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
/* SkeletalRigRenderer                                                        */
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
 * Pure-code 2D Vector Skeletal Rig Renderer for NShapes' 6 playable fighters.
 *
 * - True nested parent -> child bone transform tree:
 *   `root -> hips -> { backSlot, tail, legBack, legFront, torso -> { armBack, head -> { hatBack, earBack, headBase, earFront, face, eyewear, hatFront }, armFront -> prop } }`
 * - Parametric sockets fit every hat, eyewear, outfit, cape, and prop across all 6 species.
 * - Full 23-emotion gameplay expression engine with 3-step organic blinking & gaze parallax.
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

    // Active reaction latch & hold timer
    const [activeReaction, setActiveReaction] = useState<RigReactionType | null>(
      reaction?.type ?? null
    );
    const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastReactionIdRef = useRef<number | null>(reaction ? reaction.id : null);

    // Emote facial emotion track sync (when emote shifts emotion mid-clip)
    const [emoteEmotion, setEmoteEmotion] = useState<RigEmotionId | null>(
      emote ? emote.defaultEmotion : null
    );

    // Organic 3-step blink scheduler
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

    // Resolve active emotion (explicit > scrub emote > live emote > gameplay signals)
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
    const effectiveBlinkStage: 0 | 1 | 2 =
      blinkStageOverride !== undefined ? blinkStageOverride : blinkStage;

    // Deterministic 3-step organic blink loop (zero setInterval, clean timeout cancellation)
    useEffect(() => {
      for (const t of blinkTimersRef.current) clearTimeout(t);
      blinkTimersRef.current = [];

      if (
        blinkStageOverride !== undefined ||
        !shouldRunLiveLoop ||
        !emotionMeta.blinkable ||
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
    }, [blinkStageOverride, shouldRunLiveLoop, emotionMeta.blinkable, healthState]);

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

      // Play Disney anticipation -> arc -> follow-through -> settle choreography on skeleton bones!
      switch (reaction.type) {
        case 'throw': {
          const wind = { duration: THROW.windMs, easing: EASE.enter };
          const lunge = { duration: THROW.lungeMs, easing: EASE.enter };
          hipsReactTx.value = withSequence(
            withTiming(-5, wind),
            withTiming(10, lunge),
            withDelay(THROW.holdMs, withSpring(0, SPRING.settle))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.86, wind),
            withTiming(1.14, lunge),
            withDelay(THROW.holdMs, withSpring(1, SPRING.lively))
          );
          torsoReactRot.value = withSequence(
            withTiming(-10 * rotBoost, wind),
            withTiming(14 * rotBoost, lunge),
            withDelay(THROW.holdMs, withSpring(0, SPRING.lively))
          );
          armFrontReactRot.value = withSequence(
            withTiming(26, wind),
            withTiming(-46, lunge),
            withDelay(THROW.holdMs, withSpring(0, SPRING.playful))
          );
          hatReactRot.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(
              withTiming(-12, lunge),
              withSpring(0, SPRING.loose)
            )
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(-2.8, lunge), withSpring(0, SPRING.loose))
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
            withTiming(isPerf ? 1.18 : 1.12, flash),
            withSpring(1, SPRING.playful)
          );
          hipsReactTy.value = withSequence(
            withTiming(2.5, wind),
            withTiming(isPerf ? -8 : -5, flash),
            withSpring(0, SPRING.lively)
          );
          torsoReactRot.value = withSequence(
            withTiming(-9, wind),
            withTiming(10 * rotBoost, flash),
            withSpring(0, SPRING.lively)
          );
          armFrontReactRot.value = withSequence(
            withTiming(20, wind),
            withTiming(-62, flash),
            withDelay(MS.quick, withSpring(0, SPRING.playful))
          );
          headReactRot.value = withSequence(
            withTiming(-6, wind),
            withTiming(-8 * rotBoost, flash),
            withSpring(0, SPRING.lively)
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(withTiming(isPerf ? -5.5 : -3.5, flash), withSpring(0, SPRING.loose))
          );
          break;
        }

        case 'block': {
          const snap = { duration: HIT.snapMs * 2, easing: EASE.enter };
          hipsReactTx.value = withSequence(
            withTiming(-4.5, snap),
            withDelay(MS.feedback, withSpring(0, SPRING.settle))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.86, snap),
            withDelay(MS.feedback, withSpring(1, SPRING.settle))
          );
          torsoReactRot.value = withSequence(
            withTiming(-8, snap),
            withDelay(MS.feedback, withSpring(0, SPRING.settle))
          );
          armFrontReactRot.value = withSequence(
            withTiming(-38, snap),
            withDelay(MS.move, withSpring(0, SPRING.snappy))
          );
          hatReactRot.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(withTiming(-9, snap), withSpring(0, SPRING.loose))
          );
          break;
        }

        case 'mistake': {
          // Awkward startled oops rock + drooping ears + hat wobble!
          const step = { duration: MS.feedback, easing: EASE.ui };
          hipsReactScaleY.value = withSequence(
            withTiming(0.88, step),
            withSpring(1, SPRING.lively)
          );
          headReactRot.value = withSequence(
            withTiming(-11 * rotBoost, step),
            withTiming(7 * rotBoost, step),
            withSpring(0, SPRING.lively)
          );
          earBackReactRot.value = withSequence(
            withTiming(16, step),
            withSpring(0, SPRING.loose)
          );
          earFrontReactRot.value = withSequence(
            withTiming(-16, step),
            withSpring(0, SPRING.loose)
          );
          hatReactRot.value = withDelay(
            OVERLAP.primaryMs,
            withSequence(
              withTiming(13, step),
              withTiming(-8, step),
              withSpring(0, SPRING.loose)
            )
          );
          break;
        }

        case 'pain': {
          const tier = reaction.tier ?? reaction.hitTier ?? 0;
          const hitHold = hitstopHoldMs(tier);
          const snap = { duration: HIT.snapMs, easing: EASE.enter };
          hipsReactTx.value = withSequence(
            withTiming(-8 * massSpec.recoilMult, snap),
            withDelay(hitHold, withSpring(0, SPRING.settle))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(HIT.fighterPainSquash, snap),
            withDelay(hitHold, withSpring(1, SPRING.lively))
          );
          torsoReactRot.value = withSequence(
            withTiming(-14 * rotBoost, snap),
            withDelay(hitHold, withSpring(0, SPRING.lively))
          );
          headReactRot.value = withDelay(
            HIT.snapMs,
            withSequence(
              withTiming(-15 * rotBoost, snap),
              withDelay(hitHold, withSpring(0, SPRING.lively))
            )
          );
          hatReactTy.value = withDelay(
            HIT.snapMs,
            withSequence(
              withTiming(-4.5, snap),
              withDelay(hitHold, withSpring(0, SPRING.loose))
            )
          );
          hatReactRot.value = withDelay(
            HIT.snapMs,
            withSequence(
              withTiming(-16, snap),
              withDelay(hitHold, withSpring(0, SPRING.loose))
            )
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
          const big = reaction.type === 'ecstatic' || reaction.type === 'dizzy_joy' || reaction.type === 'powerup';
          const wind = { duration: CHEER.windMs, easing: EASE.enter };
          const rise = { duration: CHEER.riseMs, easing: EASE.enter };
          const lift = big ? 13 : 8 + 4 * intensity;

          hipsReactScaleY.value = withSequence(
            withTiming(0.85, wind),
            withTiming(big ? 1.18 : 1.12, rise),
            withTiming(0.9, { duration: CHEER.fallMs, easing: EASE.impact }),
            withSpring(1, SPRING.playful)
          );
          hipsReactTy.value = withSequence(
            withTiming(3.0, wind),
            withTiming(-lift, rise),
            withTiming(0, { duration: CHEER.fallMs, easing: EASE.impact })
          );
          armFrontReactRot.value = withSequence(
            withTiming(12, wind),
            withTiming(-54, rise),
            withSpring(0, SPRING.playful)
          );
          armBackReactRot.value = withSequence(
            withTiming(-12, wind),
            withTiming(44, rise),
            withSpring(0, SPRING.playful)
          );
          hatReactTy.value = withDelay(
            OVERLAP.secondaryMs,
            withSequence(
              withTiming(-5.2, rise),
              withTiming(1.5, { duration: CHEER.fallMs, easing: EASE.impact }),
              withSpring(0, SPRING.loose)
            )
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
            withTiming(-7, { duration: CREATURE_FX.healRiseMs, easing: EASE.enterSoft }),
            withSpring(0, SPRING.settle)
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.94, { duration: CREATURE_FX.reliefDipMs, easing: EASE.enter }),
            withTiming(1.08, { duration: CREATURE_FX.healRiseMs, easing: EASE.enterSoft }),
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
            withTiming(reaction.type === 'cool' || reaction.type === 'confident' ? -9 : 11, step),
            withDelay(MS.quick, withSpring(0, SPRING.lively))
          );
          tailReactRot.value = withSequence(
            withTiming(18, step),
            withTiming(-15, step),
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

    // Cleanup reaction timers & cancel all impulse shared values on unmount / pause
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

    // Compile emote track into flat numeric arrays for zero-allocation UI-thread playback
    const compiledEmote = useMemo(() => compileEmoteForWorklet(emote), [emote]);
    const compiledEmoteSV = useSharedValue<CompiledEmote | null>(compiledEmote);
    const emoteElapsedMsSV = useSharedValue<number>(0);

    useEffect(() => {
      compiledEmoteSV.value = compiledEmote;
      emoteElapsedMsSV.value = 0;
      setEmoteEmotion(emote ? emote.defaultEmotion : null);
    }, [compiledEmote, emote, emotePlayId, compiledEmoteSV, emoteElapsedMsSV]);

    // Sync mid-emote emotion changes via lightweight JS timeouts matching keyframe timestamps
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

    // Continuous living-rig UI-thread phase clock + emotion bias targets
    const phaseSeed = useMemo(() => (seedFromKey(character.id) % 628) / 100, [character.id]);
    const simPhasesSV = useSharedValue<number[]>([
      phaseSeed,
      phaseSeed * 1.4,
      phaseSeed * 0.7,
      0, // prevHipsTy for hat vertical follow-through velocity
      0, // prevTorsoRot for cape/hat sway lag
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

    // Apply static emotion posture bias cleanly when live frame loop is paused (e.g. reducedMotion / Emotion Sheet)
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

    // Single zero-allocation UI-thread frame loop for full interactive/combat mode!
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

          // Layer gentle living idle breath + asymmetric overlapping waves onto base/emote pose!
          const idleScale = hasEmote ? 0.35 : 1;

          // 0: hips (gentle breath compression + victory bounce)
          const breathSy = 1 + breathSin * breathAmp * idleScale;
          buf[1] += breathSin * 0.55 * idleScale;
          buf[3] *= 1 / breathSy;
          buf[4] *= breathSy * (hasEmote ? 1 : biasSquashY);

          // 1: torso (gentle breathing tilt + emotion posture bias)
          buf[7] += swaySin * tiltAmp * idleScale + (hasEmote ? 0 : biasTorsoRot);

          // 2: head (overlapping follow-through lag behind torso + emotion tilt)
          buf[11] += headLagSin * 0.7 * idleScale;
          buf[12] += headLagSin * (tiltAmp * 1.15) * idleScale + (hasEmote ? 0 : biasHeadRot);

          // 3 & 4: armBack & armFront (subtle counter-swing)
          buf[17] += swaySin * 3.8 * idleScale;
          buf[22] += -swaySin * 4.2 * idleScale;

          // 7: tail (lively wag)
          buf[37] += wagSin * tailAmp * idleScale;

          // 8 & 9: earBack & earFront (asymmetric phases — zero twinning!)
          buf[42] += earLeftLagSin * earAmp * idleScale + (hasEmote ? 0 : biasEarRot);
          buf[47] += -earRightLagSin * (earAmp * 0.9) * idleScale - (hasEmote ? 0 : biasEarRot * 0.85);

          // 10: hatBounce (secondary velocity drag from vertical hips movement + sway lag)
          const velY = buf[1] - phases[3];
          const velRot = buf[7] - phases[4];
          phases[3] = buf[1];
          phases[4] = buf[7];
          buf[51] += -velY * 0.65 + headLagSin * 0.4 * idleScale;
          buf[52] += -velRot * 0.55 + capeLagSin * 1.6 * idleScale;

          // 11: capeSway (flowing cloak drag lagging behind torso sway)
          buf[57] += capeLagSin * 5.2 * idleScale - velRot * 0.8;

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

    // Build GPU-composited bone styles for the full nested skeletal hierarchy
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
    // Dedicated lightweight breathing style layered on hips when frame loop is off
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

    // Resolve character part shapes & cosmetic shapes cleanly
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
        torsoShapes: [...torsoBase.shapes, ...outfitTorsoShapes, ...outfitNeckShapes, ...capeFrontShapes],
        torsoExtra: torsoBase.customNode,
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
        capeBackShapes,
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
      hatItem,
      eyewearItem,
      propItem,
      colorOverrides,
    ]);

    // Framing transform for `closeup === 'face'` & per-species `bodyScale`
    const stageTransform = useMemo<ViewStyle>(() => {
      const hasScale =
        Math.abs(character.bodyScale.x - 1) > 0.005 ||
        Math.abs(character.bodyScale.y - 1) > 0.005;
      if (closeup === 'face') {
        const { cx, cy, scale } = character.faceCrop;
        // Support both normalized (0..1) and 100x100 SVG coordinate anchors seamlessly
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
        {/* Optional grounding elliptical contact shadow */}
        {showShadow && closeup === 'full' && !silhouette && (
          <View style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100">
              <Ellipse cx={50} cy={92.5} rx={24} ry={5.2} fill="#1E293B" opacity={0.18} />
            </Svg>
          </View>
        )}

        <View style={[StyleSheet.absoluteFill, stageTransform]}>
          {/* ROOT -> HIPS (True Parent Bone: cascades to tail, legs, torso, head, arms, cosmetics!) */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              WEB_WILL_CHANGE,
              lightweight ? lightweightHipsStyle : hipsStyle,
            ]}
          >
            {/* 1. Back Slot (Cape / Wings / Jetpack / Backpack) — synced with torso bone, behind tail & legs */}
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

            {/* 2. Tail (child of hips) */}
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

            {/* 3. Back & Front Legs (children of hips; torso & outfit hems overlap top of thighs cleanly) */}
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

            {/* 4. TORSO (child of hips -> owns armBack, torsoVisual, head, armFront -> prop!) */}
            <Animated.View style={[StyleSheet.absoluteFill, WEB_WILL_CHANGE, torsoStyle]}>
              {/* 4a. Back Arm + Outfit Back Sleeve */}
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

              {/* 4b. Torso Body + Outfit Torso + Neck Collar + Cape Front Straps */}
              <View style={StyleSheet.absoluteFill}>
                <RigSvgLayer
                  shapes={resolvedParts.torsoShapes}
                  extraNode={resolvedParts.torsoExtra}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="torso"
                />
              </View>

              {/* 4c. HEAD (child of torso -> owns hatBack, ears, headBase, face, eyewear, hatFront!) */}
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

                {/* Expressive Cartoon Face Layer (23 emotions + 3-step blink + gaze) */}
                {!silhouette && (
                  <View style={StyleSheet.absoluteFill}>
                    <Svg width="100%" height="100%" viewBox="0 0 100 100">
                      <RigFaceExpressions
                        emotion={resolvedEmotion}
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

                {/* Optional layered snout/nose overlay above mouth */}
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

                {/* Parametric Eyewear Layer (9-slice sunglasses/glasses/visor fitted to sockets.eyes) */}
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

              {/* 4d. Front Arm + Outfit Front Sleeve -> Child Held Prop! */}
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
