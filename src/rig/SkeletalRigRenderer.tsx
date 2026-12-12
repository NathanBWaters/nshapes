import React, { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  type SharedValue,
  Easing,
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
  CREATURE_ACTING,
  CREATURE_FX,
  EASE,
  HIT,
  IDLE_LOOP,
  MASS_CLASS,
  MS,
  OVERLAP,
  SPRING,
  cheerIntensity,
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
import { FACE_BUF, FaceRig, makeNeutralFaceBuffer } from './FaceRig';
import {
  ARM_BUF_LEN,
  ARM_STRIDE,
  LiveArmLayer,
  makeRestArmBuffer,
  writeArmKinematicsInto,
} from './LiveArmLayer';
import {
  ALL_RIG_BONES,
  MOCHI_GROUND_SHADOW,
  MOCHI_HIGHLIGHT,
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
} from './RigBattleWear';
import type {
  CharacterPalette,
  CosmeticColorSet,
  CosmeticItemDef,
  EmoteDef,
  EmoteEasingName,
  PawGestureId,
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

type RigLayerRenderMode = 'all' | 'ink' | 'fill' | 'bodyFill' | 'frontFill' | 'backFill' | 'strokeOnly';

function renderShapeList(
  shapes: readonly RigShapeSpec[],
  palette: CharacterPalette,
  primaryGradId: string,
  secondaryGradId: string,
  customGrads: Map<RigShapeSpec, string>,
  silhouette: boolean,
  keyPrefix: string,
  renderMode: RigLayerRenderMode = 'all',
  inkExpandWidth = 3.8
): React.ReactNode {
  return shapes.map((s, idx) => {
    const key = `${keyPrefix}-${idx}`;

    if (s.kind === 'rim') {
      if (silhouette || renderMode === 'ink' || renderMode === 'strokeOnly' || renderMode === 'frontFill' || renderMode === 'backFill') return null;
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

    if (s.skipInSilhouette && (silhouette || renderMode === 'ink')) return null;
    if ((silhouette || renderMode === 'ink') && typeof s.opacity === 'number' && s.opacity < 0.45) return null;

    if (s.kind === 'group') {
      return (
        <G key={key} transform={s.transform} opacity={silhouette || renderMode === 'ink' ? 1 : s.opacity}>
          {renderShapeList(
            s.children,
            palette,
            primaryGradId,
            secondaryGradId,
            customGrads,
            silhouette,
            key,
            renderMode,
            inkExpandWidth
          )}
        </G>
      );
    }

    // In Pass-1 `'ink'`, skip standalone ribbons, decorative strokes, and `skipInSilhouette` markings so closed base fills get ONE clean uniform border!
    if (renderMode === 'ink' && (s.fill === 'stroke' || s.fill === 'none' || s.kind === 'line' || s.skipInSilhouette)) return null;
    const isStrokeRibbon = s.fill === 'stroke' || s.kind === 'line';
    const isDecorativeStroke = s.fill === 'none' || s.kind === 'line';
    const hasOutlineStroke =
      !isStrokeRibbon && Boolean(s.stroke && s.stroke !== 'none' && (s.strokeWidth ?? 0) > 0);
    if (renderMode === 'strokeOnly' && !isStrokeRibbon && !hasOutlineStroke) return null;
    if ((renderMode === 'fill' || renderMode === 'bodyFill') && s.fill === 'stroke') return null;
    if (renderMode === 'bodyFill' && (s.frontOnly || s.backOnly)) return null;
    if (renderMode === 'frontFill' && !s.frontOnly) return null;
    if (renderMode === 'backFill' && !s.backOnly) return null;

    const gradId = customGrads.get(s);
    const hasGradient = Boolean(gradId || s.gradient || s.radialGradient);
    const inkColor = silhouette ? SILHOUETTE_INK : palette.stroke;
    const fill =
      renderMode === 'ink'
        ? inkColor
        : renderMode === 'strokeOnly' && !isStrokeRibbon
          ? 'none'
          : resolveFill(
              s.fill,
              gradId,
              hasGradient,
              palette,
              primaryGradId,
              secondaryGradId,
              silhouette
            );
    const isPass2Fill =
      renderMode === 'fill' || renderMode === 'bodyFill' || renderMode === 'frontFill' || renderMode === 'backFill';
    const stroke =
      renderMode === 'ink'
        ? inkColor
        : isPass2Fill && !isDecorativeStroke
          ? 'none'
          : resolveStroke(s.stroke, palette, silhouette);
    const sw =
      renderMode === 'ink'
        ? Math.max(s.strokeWidth ?? 0, inkExpandWidth)
        : isPass2Fill && !isDecorativeStroke
          ? 0
          : s.strokeWidth;
    const opacity = silhouette || renderMode === 'ink' ? 1 : s.opacity;

    switch (s.kind) {
      case 'path':
        return (
          <Path
            key={key}
            d={s.d}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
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
            strokeWidth={sw}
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
            strokeWidth={sw}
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
            strokeWidth={sw}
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
            strokeWidth={sw}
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
            strokeWidth={sw ?? 1.6}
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
            strokeWidth={sw ?? 1.4}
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
  renderMode?: RigLayerRenderMode;
  inkExpandWidth?: number;
}

const RigSvgLayer: React.FC<RigSvgLayerProps> = memo(function RigSvgLayer({
  shapes,
  extraNode,
  palette,
  silhouette,
  uid,
  layerTag,
  renderMode = 'all',
  inkExpandWidth = 3.8,
}) {
  if (shapes.length === 0 && !extraNode) return null;
  if ((renderMode === 'fill' || renderMode === 'bodyFill' || renderMode === 'frontFill' || renderMode === 'backFill') && silhouette) return null;

  const prefix = `${uid}-${layerTag}`;
  const primaryGradId = `${prefix}-pri`;
  const secondaryGradId = `${prefix}-sec`;
  const customLinears: CollectedLinearGradient[] = [];
  const customRadials: CollectedRadialGradient[] = [];
  const customGradMap = new Map<RigShapeSpec, string>();
  if (!silhouette && renderMode !== 'ink') {
    collectCustomGradients(shapes, prefix, customLinears, customRadials, customGradMap);
  }

  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
      {!silhouette && renderMode !== 'ink' && (
        <Defs>
          <LinearGradient
            id={primaryGradId}
            gradientUnits="userSpaceOnUse"
            x1="22"
            y1="20"
            x2="78"
            y2="90"
          >
            <Stop offset="0" stopColor={palette.lit} stopOpacity={1} />
            <Stop offset="0.34" stopColor={palette.base} stopOpacity={1} />
            <Stop offset="0.93" stopColor={palette.base} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.shadow} stopOpacity={1} />
          </LinearGradient>
          <LinearGradient
            id={secondaryGradId}
            gradientUnits="userSpaceOnUse"
            x1="22"
            y1="20"
            x2="78"
            y2="90"
          >
            <Stop offset="0" stopColor={palette.secondaryLit} stopOpacity={1} />
            <Stop offset="0.36" stopColor={palette.secondary} stopOpacity={1} />
            <Stop offset="0.93" stopColor={palette.secondary} stopOpacity={1} />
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
        layerTag,
        renderMode,
        inkExpandWidth
      )}
      {renderMode !== 'ink' && extraNode}
    </Svg>
  );
});

/* -------------------------------------------------------------------------- */
/* Zero-Allocation Flat Compiled Emote Track (16 Bones + 2.5D + Face + VFX)   */
/* -------------------------------------------------------------------------- */

const BONE_INDEX: Readonly<Record<RigBoneName, number>> = {
  hips: 0,
  torso: 1,
  head: 2,
  armBack: 3,
  forearmBack: 4,
  armFront: 5,
  forearmFront: 6,
  legBack: 7,
  legFront: 8,
  tail: 9,
  earBack: 10,
  earFront: 11,
  hatBounce: 12,
  capeSway: 13,
  neckSway: 14,
  prop: 15,
};

const BONE_COUNT = 16;

interface CompiledBoneTrack {
  times: number[];
  easings: EmoteEasingName[];
  tx: number[];
  ty: number[];
  rot: number[];
  scaleX: number[];
  scaleY: number[];
}

interface CompiledScalarTrack {
  times: number[];
  easings: EmoteEasingName[];
  values: number[];
}

interface CompiledEmote {
  durationMs: number;
  loop: boolean;
  tracks: CompiledBoneTrack[];
  drivesHat: boolean;
  drivesCape: boolean;
  drivesNeck: boolean;
  headYaw: CompiledScalarTrack;
  headPitch: CompiledScalarTrack;
  bodyYaw: CompiledScalarTrack;
  blink: CompiledScalarTrack;
  gazeX: CompiledScalarTrack;
  gazeY: CompiledScalarTrack;
  pupilScale: CompiledScalarTrack;
  browLTy: CompiledScalarTrack;
  browLRot: CompiledScalarTrack;
  browRTy: CompiledScalarTrack;
  browRRot: CompiledScalarTrack;
  mouthOpen: CompiledScalarTrack;
  mouthWidth: CompiledScalarTrack;
  cheekLift: CompiledScalarTrack;
  eyewearPeek: CompiledScalarTrack;
  pinTimes: number[];
  pinL: number[];
  pinR: number[];
  vfxTimes: number[];
  vfxKinds: number[];
  vfxSides: number[];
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
    const times: number[] = [];
    const easings: EmoteEasingName[] = [];
    const tx: number[] = [];
    const ty: number[] = [];
    const rot: number[] = [];
    const scaleX: number[] = [];
    const scaleY: number[] = [];

    for (let i = 0; i < kfs.length; i++) {
      const kf = kfs[i];
      const pose = kf.bones?.[boneName];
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

  const pinTimes: number[] = [];
  const pinL: number[] = [];
  const pinR: number[] = [];
  const vfxTimes: number[] = [];
  const vfxKinds: number[] = [];
  const vfxSides: number[] = [];
  let curPinL = 1;
  let curPinR = 1;

  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    if (kf.pinFootL !== undefined || kf.pinFootR !== undefined) {
      if (kf.pinFootL !== undefined) curPinL = kf.pinFootL ? 1 : 0;
      if (kf.pinFootR !== undefined) curPinR = kf.pinFootR ? 1 : 0;
      pinTimes.push(kf.t);
      pinL.push(curPinL);
      pinR.push(curPinR);
    }
    if (kf.vfx) {
      vfxTimes.push(kf.t);
      vfxKinds.push(VFX_CODE[kf.vfx.kind] ?? 0);
      vfxSides.push(kf.vfx.side ?? 0);
    }
  }

  return {
    durationMs: Math.max(120, emote.durationMs),
    loop: emote.loop,
    tracks,
    drivesHat: tracks[BONE_INDEX.hatBounce].times.length > 0,
    drivesCape: tracks[BONE_INDEX.capeSway].times.length > 0,
    drivesNeck: tracks[BONE_INDEX.neckSway].times.length > 0,
    headYaw: compileScalar(kfs, (kf) => kf.volumetric?.headYaw),
    headPitch: compileScalar(kfs, (kf) => kf.volumetric?.headPitch),
    bodyYaw: compileScalar(kfs, (kf) => kf.volumetric?.bodyYaw),
    blink: compileScalar(kfs, (kf) => kf.face?.blink),
    gazeX: compileScalar(kfs, (kf) => kf.face?.gazeX),
    gazeY: compileScalar(kfs, (kf) => kf.face?.gazeY),
    pupilScale: compileScalar(kfs, (kf) => kf.face?.pupilScale),
    browLTy: compileScalar(kfs, (kf) => kf.face?.browLTy),
    browLRot: compileScalar(kfs, (kf) => kf.face?.browLRot),
    browRTy: compileScalar(kfs, (kf) => kf.face?.browRTy),
    browRRot: compileScalar(kfs, (kf) => kf.face?.browRRot),
    mouthOpen: compileScalar(kfs, (kf) => kf.face?.mouthOpen),
    mouthWidth: compileScalar(kfs, (kf) => kf.face?.mouthWidth),
    cheekLift: compileScalar(kfs, (kf) => kf.face?.cheekLift),
    eyewearPeek: compileScalar(kfs, (kf) => kf.face?.eyewearPeek),
    pinTimes,
    pinL,
    pinR,
    vfxTimes,
    vfxKinds,
    vfxSides,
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

function sampleCompiledScalar(track: CompiledScalarTrack, t: number, defaultVal: number): number {
  'worklet';
  const len = track.times.length;
  if (len === 0) return defaultVal;

  let prevIdx = -1;
  let nextIdx = -1;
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

/* -------------------------------------------------------------------------- */
/* Zero-Allocation Worklet Physics, LCG PRNG & Bone Transform Hooks           */
/* -------------------------------------------------------------------------- */

function makeEmptyBoneBuffer(): number[] {
  const arr: number[] = [];
  for (let i = 0; i < BONE_COUNT; i++) {
    arr.push(0, 0, 0, 1, 1);
  }
  return arr;
}

function nextWorkletUnit(sim: number[]): number {
  'worklet';
  const next = (sim[32] * 1664525 + 1013904223) % 4294967296;
  sim[32] = next < 0 ? next + 4294967296 : next;
  return sim[32] / 4294967296;
}

/** Authentic hand-animated anime "on-twos" stop-motion cadence (12 FPS = 83.33ms per procedural rig pose). */
const RIG_STEP_FPS = 12;
const RIG_STEP_SEC = 1 / RIG_STEP_FPS;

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
  const substeps = dt > 0.022 ? Math.ceil(dt / 0.02) : 1;
  const h = dt / substeps;
  for (let i = 0; i < substeps; i++) {
    vel += (k * (target - pos) - c * vel) * h;
    pos += vel * h;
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

function triggerWorkletVfx(
  vfx: number[],
  kindCode: number,
  side: number,
  durSec: number
): void {
  'worklet';
  if (kindCode <= 0) return;
  // Channel A ([0..5]): ground dust_puff; Channel B ([6..11]): air VFX (notes, sparkles, smears, sweat, parry, hearts)
  const off = kindCode === 1 ? 0 : 6;
  vfx[off] = kindCode;
  vfx[off + 1] = 0;
  vfx[off + 2] = side;
  vfx[off + 3] = durSec;
  vfx[off + 4] = 0;
  vfx[off + 5] = 1;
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

const WEB_WILL_CHANGE: ViewStyle | undefined =
  Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : undefined;

const SPECIES_CODE: Readonly<Record<RigCharacterId, number>> = {
  orange_tabby: 0,
  sly_fox: 1,
  panda: 2,
  emperor_penguin: 3,
  corgi: 4,
  axolotl: 5,
  cairn_turtle: 6,
  ember_tiger: 7,
  plump_pig: 8,
  bandit_raccoon: 9,
  crafty_platypus: 10,
  chill_capybara: 11,
  sleepy_sloth: 12,
  march_hare: 13,
  monkey: 14,
};

function resolveSpringParams(
  physics: CosmeticItemDef['physics'] | undefined,
  fallback: NonNullable<CosmeticItemDef['physics']>,
  stiffMult: number,
  dampMult: number
): { k: number; c: number } {
  let k = 190;
  let c = 11;
  switch (physics ?? fallback) {
    case 'bouncy':
      k = 190;
      c = 11;
      break;
    case 'flowing':
      k = 120;
      c = 8;
      break;
    case 'floating':
      k = 95;
      c = 7;
      break;
    case 'rigid':
    default:
      k = 280;
      c = 19;
      break;
  }
  return { k: k * stiffMult, c: c * dampMult };
}

function getCosmeticColors(
  itemColors: CosmeticColorSet,
  override?: CosmeticColorSet
): CosmeticColorSet {
  return override ?? itemColors;
}

function getInitialEmoteEmotion(emote?: EmoteDef | null): RigEmotionId | null {
  if (!emote) return null;
  let em: RigEmotionId = emote.defaultEmotion;
  for (let i = 0; i < emote.keyframes.length; i++) {
    const kf = emote.keyframes[i];
    if (kf.t <= 0.0001 && kf.emotion) em = kf.emotion;
  }
  return em;
}

function getInitialEmotePaw(emote: EmoteDef | null | undefined, side: 'pawL' | 'pawR'): PawGestureId {
  if (!emote) return 'rest';
  let paw: PawGestureId = 'rest';
  for (let i = 0; i < emote.keyframes.length; i++) {
    const kf = emote.keyframes[i];
    const p = kf[side];
    if (kf.t <= 0.0001 && p) paw = p;
  }
  return paw;
}

/* -------------------------------------------------------------------------- */
/* SkeletalRigRenderer (Phase 4 Studio-Grade 2.5D Mochi Skeletal Rig)         */
/* -------------------------------------------------------------------------- */

/**
 * Pure-code 2D/2.5D Vector Skeletal Rig Renderer for NShapes' 6 playable mochi fighters.
 *
 * - **2-Segment Articulated Arms (`arm -> forearm/paw -> prop`)** + Klei discrete `PawGestureId` swaps!
 * - **World-Space Grounded Feet** decoupled from `hips.rot` so planted stance feet stay 100% flat on `groundY=91.5`!
 * - **2.5D Spherical Parallax (`headYaw`, `headPitch`, `bodyYaw`)** across ears, head, facePlane, snout/2-part Penguin beak, eyewear (with nose-peek & sweeping lens glint), hat (with spinning Propeller Beanie blades), and `headBack` swap for real 360° spins!
 * - **Decomposed 60fps UI-Thread `FaceRig`** (smooth Pixar blinks on ALL 10 eye styles, eye-lead saccades, pupil dilation, independent animated brows, mouth chatter/quiver, live emotion VFX) + **`RigVfxLayer`** (dust puffs, smears, music notes, sparkles, sweat launches, parry flashes, hearts)!
 * - **Duolingo 6×6 Combinatorial Idle Scheduler** + smooth additive combat reactions + single-authority 2nd-order damped springs!
 * - **Battery-Safe Guardrails:** Single `useGuardedFrameCallback` per full rig (zero allocations), zero frame loops in `lightweight` mode, gated on `useAppActive() && !useReducedMotion()`, full `cancelAnimation` cleanup.
 */
function getInitialReactionPaw(
  type: RigReactionType | null | undefined,
  side: 'pawL' | 'pawR'
): PawGestureId {
  switch (type) {
    case 'throw':
    case 'pain':
    case 'joy':
    case 'ecstatic':
    case 'dizzy_joy':
    case 'powerup':
    case 'entrance':
      return 'wave';
    case 'parry':
    case 'perfect_parry':
      return side === 'pawL' ? 'guard' : 'fist';
    case 'block':
      return 'guard';
    case 'mistake':
      return 'cheek';
    case 'heal':
    case 'pet':
      return 'clap';
    case 'cool':
    case 'confident':
      return side === 'pawL' ? 'rest' : 'point';
    case 'relief':
    case 'hint':
    case 'silly':
      return side === 'pawL' ? 'rest' : type === 'hint' ? 'point' : 'wave';
    default:
      return 'rest';
  }
}

function resolveRigParts(
  character: SkeletalRigRendererProps['character'],
  equipped: SkeletalRigRendererProps['equipped'],
  colorOverrides: SkeletalRigRendererProps['colorOverrides'],
  partCtx: RigPartRenderContext,
  effectivePawL: PawGestureId,
  effectivePawR: PawGestureId
) {
  const sockets = character.sockets;
  const charId = character.id;
  const hatItem = equipped?.hat ?? null;
  const eyewearItem = equipped?.eyewear ?? null;
  const neckItem = equipped?.neck ?? null;
  const outfitItem = equipped?.outfit ?? null;
  const capeItem = equipped?.cape ?? null;
  const propItem = equipped?.prop ?? null;

  const tail = resolvePartContent(character.parts.tail, partCtx);
  const tailBack = resolvePartContent(character.parts.tailBack ?? character.parts.tail, partCtx);
  const tailBackCenter = resolvePartContent(character.parts.tailBackCenter, partCtx);
  const legBack = resolvePartContent(character.parts.legBack, partCtx);
  const legFront = resolvePartContent(character.parts.legFront, partCtx);
  const torsoBase = resolvePartContent(character.parts.torsoBase, partCtx);
  const armBack = resolvePartContent(character.parts.armBack, partCtx);
  const armFront = resolvePartContent(character.parts.armFront, partCtx);

  const chosenForearmBack =
    effectivePawL !== 'rest' && character.parts.pawGesturesBack?.[effectivePawL]
      ? character.parts.pawGesturesBack[effectivePawL]
      : character.parts.forearmBack;
  const chosenForearmFront =
    effectivePawR !== 'rest' && character.parts.pawGesturesFront?.[effectivePawR]
      ? character.parts.pawGesturesFront[effectivePawR]
      : character.parts.forearmFront;
  const forearmBack = resolvePartContent(chosenForearmBack, partCtx);
  const forearmFront = resolvePartContent(chosenForearmFront, partCtx);

  const head = resolvePartContent(character.parts.head, partCtx);
  const headBack = resolvePartContent(character.parts.headBack ?? character.parts.head, partCtx);
  const markings = resolvePartContent(character.parts.markings, partCtx);
  const snout = resolvePartContent(character.parts.snoutOrBeak, partCtx);
  const snoutOverlay = resolvePartContent(character.parts.snoutOverlay, partCtx);
  const beakUpper = resolvePartContent(character.parts.beakUpper, partCtx);
  const beakLower = resolvePartContent(character.parts.beakLower, partCtx);
  const earBack = resolvePartContent(character.parts.earBack, partCtx);
  const earFront = resolvePartContent(character.parts.earFront, partCtx);

  const capeColors = capeItem ? getCosmeticColors(capeItem.defaultColors, colorOverrides?.cape) : null;
  const outfitColors = outfitItem ? getCosmeticColors(outfitItem.defaultColors, colorOverrides?.outfit) : null;
  const neckColors = neckItem ? getCosmeticColors(neckItem.defaultColors, colorOverrides?.neck) : null;
  const hatColors = hatItem ? getCosmeticColors(hatItem.defaultColors, colorOverrides?.hat) : null;
  const eyewearColors = eyewearItem ? getCosmeticColors(eyewearItem.defaultColors, colorOverrides?.eyewear) : null;
  const propColors = propItem ? getCosmeticColors(propItem.defaultColors, colorOverrides?.prop) : null;

  const capeBackShapes = capeItem?.renderBack && capeColors ? capeItem.renderBack(sockets, capeColors, charId) : [];
  const capeFrontShapes = capeItem?.renderFront && capeColors ? capeItem.renderFront(sockets, capeColors, charId) : [];
  const neckBackShapes = neckItem?.renderBack && neckColors ? neckItem.renderBack(sockets, neckColors, charId) : [];
  const neckFrontShapes = neckItem?.renderFront && neckColors ? neckItem.renderFront(sockets, neckColors, charId) : [];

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

  const hatBackShapes = hatItem?.renderBack && hatColors ? hatItem.renderBack(sockets, hatColors, charId) : [];
  const hatFrontShapes = hatItem?.renderFront && hatColors ? hatItem.renderFront(sockets, hatColors, charId) : [];
  const hatAnimatedShapes =
    hatItem?.renderAnimated && hatColors ? hatItem.renderAnimated(sockets, hatColors, charId) : [];

  const eyewearShapes =
    eyewearItem?.renderFront && eyewearColors ? eyewearItem.renderFront(sockets, eyewearColors, charId) : [];
  const eyewearAnimatedShapes =
    eyewearItem?.renderAnimated && eyewearColors
      ? eyewearItem.renderAnimated(sockets, eyewearColors, charId)
      : [];

  const propBackShapes = propItem?.renderBack && propColors ? propItem.renderBack(sockets, propColors, charId) : [];
  const propFrontShapes = propItem?.renderFront && propColors ? propItem.renderFront(sockets, propColors, charId) : [];

  const hasOpaqueEyewear =
    eyewearItem?.id === 'cool_shades' ||
    eyewearItem?.id === 'sunbeam_shades' ||
    eyewearItem?.id === 'starburst_shades' ||
    eyewearItem?.id === 'pixel_shades' ||
    eyewearItem?.id === 'cyber_visor';

  const allHeadShapes = [...head.shapes, ...markings.shapes, ...snout.shapes];
  const headShapes = allHeadShapes.filter(
    (s) => !('hideOnYawSide' in s && s.hideOnYawSide) && !('facePlane' in s && s.facePlane)
  );
  const headFacePlaneShapes = allHeadShapes.filter((s) => 'facePlane' in s && s.facePlane);
  const headHideRightShapes = allHeadShapes.filter(
    (s) => 'hideOnYawSide' in s && s.hideOnYawSide === 'right'
  );
  const headHideLeftShapes = allHeadShapes.filter(
    (s) => 'hideOnYawSide' in s && s.hideOnYawSide === 'left'
  );
  const earBackBaseShapes = earBack.shapes.filter((s) => !('frontOnly' in s && s.frontOnly));
  const earBackFrontShapes = earBack.shapes.filter((s) => 'frontOnly' in s && s.frontOnly);
  const earFrontBaseShapes = earFront.shapes.filter((s) => !('frontOnly' in s && s.frontOnly));
  const earFrontFrontShapes = earFront.shapes.filter((s) => 'frontOnly' in s && s.frontOnly);

  return {
    tail,
    tailBack,
    tailBackCenter,
    legBack,
    legFront,
    torsoBaseShapes: torsoBase.shapes,
    outfitTorsoShapes,
    outfitNeckShapes,
    torsoExtra: torsoBase.customNode,
    neckOverlayShapes: [...capeFrontShapes, ...neckFrontShapes],
    armBackShapes: [...armBack.shapes, ...outfitArmBackShapes],
    outfitArmBackShapes,
    armBackExtra: armBack.customNode,
    forearmBack,
    armFrontShapes: [...armFront.shapes, ...outfitArmFrontShapes],
    outfitArmFrontShapes,
    armFrontExtra: armFront.customNode,
    forearmFront,
    headShapes,
    headFacePlaneShapes,
    headHideRightShapes,
    headHideLeftShapes,
    headExtra:
      head.customNode || markings.customNode || snout.customNode ? (
        <>
          {head.customNode}
          {markings.customNode}
          {snout.customNode}
        </>
      ) : undefined,
    headBack,
    snoutOverlay,
    beakUpper,
    beakLower,
    earBack,
    earBackBaseShapes,
    earBackFrontShapes,
    earFront,
    earFrontBaseShapes,
    earFrontFrontShapes,
    capeBackShapes: [...capeBackShapes, ...neckBackShapes],
    hatBackShapes,
    hatFrontShapes,
    hatAnimatedShapes,
    eyewearShapes,
    eyewearAnimatedShapes,
    hasOpaqueEyewear,
    propShapes: [...propBackShapes, ...propFrontShapes],
  };
}

function computeStageTransform(
  character: SkeletalRigRendererProps['character'],
  closeup: 'full' | 'face',
  size: number
): ViewStyle {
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
}

function computeStaticPropStyle(
  propItem: CosmeticItemDef | null,
  sockets: SkeletalRigRendererProps['character']['sockets'],
  staticArmBuf: readonly number[] | null,
  unit: number
): ViewStyle | undefined {
  if (!propItem || !staticArmBuf) return undefined;
  const handROx = (sockets.handR.x - 50) * unit;
  const handROy = (sockets.handR.y - 50) * unit;
  const handRAngle = sockets.handR.angle ?? 12;
  const isGloveProp = propItem.id === 'foam_finger';
  const hx = staticArmBuf[ARM_STRIDE + 6] + 0.2;
  const hy = staticArmBuf[ARM_STRIDE + 7] + 0.4;
  const wristDeg = staticArmBuf[ARM_STRIDE + 10];
  let finalTilt: number;
  let propScale: number;
  let shiftX = 0;
  let shiftY = 0;
  if (isGloveProp) {
    const forearmAlign = 180 + wristDeg - handRAngle;
    finalTilt = forearmAlign < 20 ? 20 : forearmAlign > 58 ? 58 : forearmAlign;
    propScale = 0.88;
    const rad = ((180 + wristDeg) * Math.PI) / 180;
    shiftX = -Math.sin(rad) * 1.4;
    shiftY = Math.cos(rad) * 1.4;
  } else {
    const alignedTilt = 110 + wristDeg;
    finalTilt = alignedTilt < 6 ? 6 : alignedTilt > 26 ? 26 : alignedTilt;
    propScale = 0.78;
  }
  return {
    transform: [
      { translateX: (hx + shiftX - sockets.handR.x) * unit + handROx },
      { translateY: (hy + shiftY - sockets.handR.y) * unit + handROy },
      { rotate: `${finalTilt}deg` },
      { scale: propScale },
      { translateX: -handROx },
      { translateY: -handROy },
    ],
  };
}

interface StaticRigLayersProps {
  character: SkeletalRigRendererProps['character'];
  equipped?: SkeletalRigRendererProps['equipped'];
  colorOverrides?: SkeletalRigRendererProps['colorOverrides'];
  eyeStyle?: SkeletalRigRendererProps['eyeStyle'];
  size: number;
  explicitEmotion: SkeletalRigRendererProps['emotion'];
  mood: NonNullable<SkeletalRigRendererProps['mood']>;
  healthState: NonNullable<SkeletalRigRendererProps['healthState']>;
  streak: number;
  closeup: 'full' | 'face';
  silhouette: boolean;
  showShadow: boolean;
  blinkStageOverride?: 0 | 1 | 2;
  testID?: string;
  /** Optional GPU-only breathing style for `LightweightSkeletalRigRenderer` (omitted in pure static path). */
  hipsAnimatedStyle?: ViewStyle;
  /** Optional GPU-only shadow scale style for `LightweightSkeletalRigRenderer`. */
  shadowAnimatedStyle?: ViewStyle;
  /** Promote only the single outer stage when lightweight breathing is active. */
  promoteOuterLayer?: boolean;
}

/**
 * Shared lean front-rest rig renderer used by both `StaticSkeletalRigRenderer` (0 Reanimated hooks!)
 * and `LightweightSkeletalRigRenderer` (1 breathing shared value!). Skips hidden 360° back-view layers
 * (`headBack`, `tailBack`, `backFill`, `beakCavity`, `lensGlint`, `RigVfxLayer`) and uses zero-hook
 * `StaticLiveArmLayer` + single-SVG `StaticFaceRig`.
 */
const StaticRigLayers: React.FC<StaticRigLayersProps> = memo(function StaticRigLayers({
  character,
  equipped,
  colorOverrides,
  eyeStyle,
  size,
  explicitEmotion,
  mood,
  healthState,
  streak,
  closeup,
  silhouette,
  showShadow,
  blinkStageOverride,
  testID,
  hipsAnimatedStyle,
  shadowAnimatedStyle,
  promoteOuterLayer = false,
}) {
  const rawUid = useId();
  const uid = useMemo(() => `rig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawUid]);
  const unit = size / 100;
  const isCompact = size <= CREATURE_ACTING.compactSizePx;
  const sockets = character.sockets;
  const liveArmSpec = character.liveArm ?? null;
  const outfitItem = equipped?.outfit ?? null;
  const propItem = equipped?.prop ?? null;
  const hasPropEquipped = propItem !== null;
  const hasTorsoOutfit = outfitItem !== null;
  const hasArticulatedBeak = Boolean(character.parts.beakUpper || character.parts.beakLower);
  const frondsBack = character.parts.earFrondsBack;
  const frondsFront = character.parts.earFrondsFront;
  const hasFronds = Boolean(frondsBack && frondsBack.length > 0 && frondsFront && frondsFront.length > 0);

  const resolvedEyeStyle = useMemo(
    () => resolveEyeStyle(character, eyeStyle),
    [character, eyeStyle]
  );

  const resolvedEmotion: RigEmotionId = useMemo(
    () =>
      explicitEmotion ??
      resolveRigEmotion({
        healthState,
        mood,
        activeReaction: null,
        streak,
      }),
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
    const pawRest = liveArmSpec.restPawOpen ?? 0.36;
    const rRot = hasPropEquipped ? -68 : biasArmRRot;
    const rFore = hasPropEquipped ? -114 : biasForeRRot;
    const rReach = hasPropEquipped ? 1.16 : 1;
    writeArmKinematicsInto(out, 0, -1, liveArmSpec, 0, 0, biasArmLRot, biasForeLRot, 1, pawRest, 0, hasTorsoOutfit);
    writeArmKinematicsInto(out, ARM_STRIDE, 1, liveArmSpec, 0, 0, rRot, rFore, rReach, pawRest, 0, hasTorsoOutfit);
    return out;
  }, [liveArmSpec, hasPropEquipped, hasTorsoOutfit, biasArmLRot, biasForeLRot, biasArmRRot, biasForeRRot]);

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

  const resolvedParts = useMemo(
    () => resolveRigParts(character, equipped, colorOverrides, partCtx, 'rest', 'rest'),
    [character, equipped, colorOverrides, partCtx]
  );

  const stageTransform = useMemo(
    () => computeStageTransform(character, closeup, size),
    [character, closeup, size]
  );

  const staticPropStyle = useMemo(
    () => (liveArmSpec ? computeStaticPropStyle(propItem, sockets, staticArmBuf, unit) : undefined),
    [liveArmSpec, propItem, sockets, staticArmBuf, unit]
  );

  const staticBattleWear = useMemo(
    () => (!silhouette && healthState !== 'pristine' ? computeRigBattleWearLayout(sockets) : null),
    [silhouette, healthState, sockets]
  );
  const staticShowScuffed = Boolean(staticBattleWear);
  const staticShowBattered =
    Boolean(staticBattleWear) &&
    (healthState === 'battered' || healthState === 'critical' || healthState === 'knocked_out');
  const staticShowCritical =
    Boolean(staticBattleWear) && (healthState === 'critical' || healthState === 'knocked_out');
  const staticShowSweat =
    Boolean(staticBattleWear) && (healthState === 'battered' || healthState === 'critical');
  const staticShowKO = Boolean(staticBattleWear) && healthState === 'knocked_out';

  const earMode = sockets.hat.earMode;
  const earBackLayer = hasFronds && frondsBack ? (
    <>
      {frondsBack[0] && <RigSvgLayer shapes={frondsBack[0].shapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="earb0" />}
      {frondsBack[1] && <RigSvgLayer shapes={frondsBack[1].shapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="earb1" />}
      {frondsBack[2] && <RigSvgLayer shapes={frondsBack[2].shapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="earb2" />}
    </>
  ) : (
    <>
      <RigSvgLayer
        shapes={resolvedParts.earBackBaseShapes}
        extraNode={resolvedParts.earBack.customNode}
        palette={character.palette}
        silhouette={silhouette}
        uid={uid}
        layerTag="earb"
      />
      {!silhouette && resolvedParts.earBackFrontShapes.length > 0 && (
        <RigSvgLayer shapes={resolvedParts.earBackFrontShapes} palette={character.palette} silhouette={false} uid={uid} layerTag="earbi" />
      )}
    </>
  );

  const earFrontLayer = hasFronds && frondsFront ? (
    <>
      {frondsFront[0] && <RigSvgLayer shapes={frondsFront[0].shapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="earf0" />}
      {frondsFront[1] && <RigSvgLayer shapes={frondsFront[1].shapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="earf1" />}
      {frondsFront[2] && <RigSvgLayer shapes={frondsFront[2].shapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="earf2" />}
    </>
  ) : (
    <>
      <RigSvgLayer
        shapes={resolvedParts.earFrontBaseShapes}
        extraNode={resolvedParts.earFront.customNode}
        palette={character.palette}
        silhouette={silhouette}
        uid={uid}
        layerTag="earf"
      />
      {!silhouette && resolvedParts.earFrontFrontShapes.length > 0 && (
        <RigSvgLayer shapes={resolvedParts.earFrontFrontShapes} palette={character.palette} silhouette={false} uid={uid} layerTag="earfi" />
      )}
    </>
  );

  const hatBackLayer =
    resolvedParts.hatBackShapes.length > 0 ? (
      <RigSvgLayer shapes={resolvedParts.hatBackShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="hatb" />
    ) : null;

  const hatFrontLayer =
    resolvedParts.hatFrontShapes.length > 0 || resolvedParts.hatAnimatedShapes.length > 0 ? (
      <>
        {resolvedParts.hatFrontShapes.length > 0 && (
          <RigSvgLayer shapes={resolvedParts.hatFrontShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="hatf" />
        )}
        {resolvedParts.hatAnimatedShapes.length > 0 && (
          <RigSvgLayer shapes={resolvedParts.hatAnimatedShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="hata" />
        )}
      </>
    ) : null;

  const UpperBodyWrapper = hipsAnimatedStyle ? Animated.View : View;
  const upperBodyStyle = hipsAnimatedStyle
    ? [StyleSheet.absoluteFill, hipsAnimatedStyle]
    : StyleSheet.absoluteFill;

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
      {showShadow && closeup === 'full' && !silhouette && (
        shadowAnimatedStyle ? (
          <Animated.View style={[StyleSheet.absoluteFill, shadowAnimatedStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Ellipse cx={50} cy={91.5} rx={32} ry={5.8} fill={MOCHI_GROUND_SHADOW} opacity={1} />
            </Svg>
          </Animated.View>
        ) : (
          <View style={[StyleSheet.absoluteFill, { opacity: 0.62 }]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Ellipse cx={50} cy={91.5} rx={32} ry={5.8} fill={MOCHI_GROUND_SHADOW} opacity={1} />
            </Svg>
          </View>
        )
      )}

      <View style={[StyleSheet.absoluteFill, stageTransform, promoteOuterLayer && WEB_WILL_CHANGE]}>
        {/* A. Back Cape + Tail */}
        <UpperBodyWrapper style={upperBodyStyle}>
          {resolvedParts.capeBackShapes.length > 0 && (
            <RigSvgLayer shapes={resolvedParts.capeBackShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="cape" />
          )}
          <RigSvgLayer
            shapes={resolvedParts.tail.shapes}
            extraNode={resolvedParts.tail.customNode}
            palette={character.palette}
            silhouette={silhouette}
            uid={uid}
            layerTag="tail"
          />
        </UpperBodyWrapper>

        {/* B1. Pass 1 Leg Outlines */}
        <RigSvgLayer
          shapes={resolvedParts.legBack.shapes}
          extraNode={liveArmSpec ? undefined : resolvedParts.legBack.customNode}
          palette={character.palette}
          silhouette={silhouette}
          uid={uid}
          layerTag={liveArmSpec ? 'legbi' : 'legb'}
          renderMode={liveArmSpec ? 'ink' : 'all'}
          inkExpandWidth={3.6}
        />
        <RigSvgLayer
          shapes={resolvedParts.legFront.shapes}
          extraNode={liveArmSpec ? undefined : resolvedParts.legFront.customNode}
          palette={character.palette}
          silhouette={silhouette}
          uid={uid}
          layerTag={liveArmSpec ? 'legfi' : 'legf'}
          renderMode={liveArmSpec ? 'ink' : 'all'}
          inkExpandWidth={3.6}
        />

        {/* C1. Pass 1 + Pass 2 Torso Base */}
        <UpperBodyWrapper style={upperBodyStyle}>
          {liveArmSpec && (
            <>
              <LiveArmLayer side={-1} spec={liveArmSpec} palette={character.palette} silhouette={silhouette} uid={uid} staticArmBuf={staticArmBuf} pass="under" />
              <LiveArmLayer side={1} spec={liveArmSpec} palette={character.palette} silhouette={silhouette} uid={uid} staticArmBuf={staticArmBuf} pass="under" suppressFingers={hasPropEquipped} />
            </>
          )}
          <RigSvgLayer
            shapes={resolvedParts.torsoBaseShapes}
            extraNode={liveArmSpec ? undefined : resolvedParts.torsoExtra}
            palette={character.palette}
            silhouette={silhouette}
            uid={uid}
            layerTag={liveArmSpec ? 'torsoi' : 'torso'}
            renderMode={liveArmSpec ? 'ink' : 'all'}
            inkExpandWidth={4.1}
          />
          {liveArmSpec && (
            <>
              <RigSvgLayer
                shapes={resolvedParts.torsoBaseShapes}
                extraNode={resolvedParts.torsoExtra}
                palette={character.palette}
                silhouette={silhouette}
                uid={uid}
                layerTag="torsof"
                renderMode="bodyFill"
              />
              {(liveArmSpec.restBaseDeg ?? -14) >= 20 && (
                <>
                  <LiveArmLayer side={-1} spec={liveArmSpec} palette={character.palette} silhouette={silhouette} uid={uid} staticArmBuf={staticArmBuf} pass="fill" />
                  <LiveArmLayer side={1} spec={liveArmSpec} palette={character.palette} silhouette={silhouette} uid={uid} staticArmBuf={staticArmBuf} pass="fill" suppressFingers={hasPropEquipped} />
                </>
              )}
              <RigSvgLayer
                shapes={resolvedParts.torsoBaseShapes}
                palette={character.palette}
                silhouette={silhouette}
                uid={uid}
                layerTag="torsoff"
                renderMode="frontFill"
              />
            </>
          )}
        </UpperBodyWrapper>

        {/* B2. Pass 2 Leg Fills */}
        {liveArmSpec && !silhouette && (
          <>
            <RigSvgLayer shapes={resolvedParts.legBack.shapes} extraNode={resolvedParts.legBack.customNode} palette={character.palette} silhouette={false} uid={uid} layerTag="legbf" renderMode="bodyFill" />
            <RigSvgLayer shapes={resolvedParts.legBack.shapes} palette={character.palette} silhouette={false} uid={uid} layerTag="legbff" renderMode="frontFill" />
            <RigSvgLayer shapes={resolvedParts.legFront.shapes} extraNode={resolvedParts.legFront.customNode} palette={character.palette} silhouette={false} uid={uid} layerTag="legff" renderMode="bodyFill" />
            <RigSvgLayer shapes={resolvedParts.legFront.shapes} palette={character.palette} silhouette={false} uid={uid} layerTag="legfff" renderMode="frontFill" />
          </>
        )}

        {/* C2. Outfit -> Arms -> Neck -> Head -> Props */}
        <UpperBodyWrapper style={upperBodyStyle}>
          {resolvedParts.outfitTorsoShapes.length > 0 && (
            <RigSvgLayer shapes={resolvedParts.outfitTorsoShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="outfit" />
          )}
          {staticBattleWear && (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <RigTorsoScuffsSvg
                layout={staticBattleWear}
                showScuffed={staticShowScuffed}
                showBattered={staticShowBattered}
              />
            </View>
          )}
          {liveArmSpec && (liveArmSpec.restBaseDeg ?? -14) < 20 && (
            <>
              <LiveArmLayer side={-1} spec={liveArmSpec} palette={character.palette} silhouette={silhouette} uid={uid} staticArmBuf={staticArmBuf} pass="fill" />
              <LiveArmLayer side={1} spec={liveArmSpec} palette={character.palette} silhouette={silhouette} uid={uid} staticArmBuf={staticArmBuf} pass="fill" suppressFingers={hasPropEquipped} />
              <LiveArmLayer side={-1} spec={liveArmSpec} palette={character.palette} silhouette={silhouette} uid={uid} staticArmBuf={staticArmBuf} pass="detail" />
              <LiveArmLayer side={1} spec={liveArmSpec} palette={character.palette} silhouette={silhouette} uid={uid} staticArmBuf={staticArmBuf} pass="detail" suppressFingers={hasPropEquipped} />
            </>
          )}
          {resolvedParts.outfitNeckShapes.length > 0 && (
            <RigSvgLayer shapes={resolvedParts.outfitNeckShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="outfitn" />
          )}
          {resolvedParts.neckOverlayShapes.length > 0 && (
            <RigSvgLayer shapes={resolvedParts.neckOverlayShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="neck" />
          )}

          {/* Front-Facing Head */}
          {earMode === 'behind' && earBackLayer}
          {earMode === 'behind' && earFrontLayer}
          {hatBackLayer}
          {earMode !== 'behind' && earBackLayer}
          {earMode === 'between' && earFrontLayer}

          <RigSvgLayer
            shapes={resolvedParts.headShapes}
            extraNode={resolvedParts.headExtra}
            palette={character.palette}
            silhouette={silhouette}
            uid={uid}
            layerTag="head"
            renderMode={silhouette ? 'all' : 'fill'}
          />
          {!silhouette && resolvedParts.headFacePlaneShapes.length > 0 && (
            <RigSvgLayer shapes={resolvedParts.headFacePlaneShapes} palette={character.palette} silhouette={false} uid={uid} layerTag="headfp" />
          )}
          {!silhouette && (
            <FaceRig
              emotion={resolvedEmotion}
              eyeStyle={resolvedEyeStyle}
              cheekStyle={character.cheekStyle ?? 'oval'}
              sockets={sockets}
              palette={character.palette}
              staticMode
              unit={unit}
              hasArticulatedBeak={hasArticulatedBeak}
              hasEyewear={resolvedParts.eyewearShapes.length > 0}
              hasOpaqueEyewear={resolvedParts.hasOpaqueEyewear}
              blinkStageOverride={blinkStageOverride}
              compact={isCompact}
              silhouette={silhouette}
            />
          )}
          {!silhouette && (
            <RigSvgLayer shapes={resolvedParts.headShapes} palette={character.palette} silhouette={false} uid={uid} layerTag="headk" renderMode="strokeOnly" />
          )}
          {resolvedParts.headHideRightShapes.length > 0 && (
            <RigSvgLayer shapes={resolvedParts.headHideRightShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="whkl" />
          )}
          {resolvedParts.headHideLeftShapes.length > 0 && (
            <RigSvgLayer shapes={resolvedParts.headHideLeftShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="whkr" />
          )}
          {staticBattleWear && (
            <View
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
              testID={`fighter-damage-${healthState}`}
            >
              {staticShowCritical && (
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                  <RigHeadForeheadGauzeSvg layout={staticBattleWear} />
                </View>
              )}
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <RigFacePlastersSvg
                  layout={staticBattleWear}
                  showScuffed={staticShowScuffed}
                  showBrowPlaster={staticShowBattered && !staticShowCritical}
                />
              </View>
              {staticShowSweat && (
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                  <RigSweatDropSvg layout={staticBattleWear} />
                </View>
              )}
            </View>
          )}
          {(resolvedParts.snoutOverlay.shapes.length > 0 || resolvedParts.snoutOverlay.customNode) && (
            <RigSvgLayer shapes={resolvedParts.snoutOverlay.shapes} extraNode={resolvedParts.snoutOverlay.customNode} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="snout" />
          )}
          {hasArticulatedBeak && (
            <>
              {resolvedParts.beakLower.shapes.length > 0 && (
                <RigSvgLayer shapes={resolvedParts.beakLower.shapes} extraNode={resolvedParts.beakLower.customNode} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="beakl" />
              )}
              {resolvedParts.beakUpper.shapes.length > 0 && (
                <RigSvgLayer shapes={resolvedParts.beakUpper.shapes} extraNode={resolvedParts.beakUpper.customNode} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="beaku" />
              )}
            </>
          )}
          {resolvedParts.eyewearShapes.length > 0 && (
            <RigSvgLayer shapes={resolvedParts.eyewearShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="eye" />
          )}
          {hatFrontLayer}
          {earMode === 'front' && earFrontLayer}
          {staticBattleWear && staticShowKO && (
            <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="creature-ko-stars">
              <RigKoHaloSvg layout={staticBattleWear} />
            </View>
          )}

          {/* Outfit Sleeves / Props / Legacy 2-Segment Arms */}
          {liveArmSpec ? (
            <>
              {resolvedParts.outfitArmBackShapes.length > 0 && (
                <RigSvgLayer shapes={resolvedParts.outfitArmBackShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="oarmb" />
              )}
              {resolvedParts.outfitArmFrontShapes.length > 0 && (
                <RigSvgLayer shapes={resolvedParts.outfitArmFrontShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="oarmf" />
              )}
              {resolvedParts.propShapes.length > 0 && (
                <View style={[StyleSheet.absoluteFill, staticPropStyle]} pointerEvents="none">
                  <RigSvgLayer shapes={resolvedParts.propShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="prop" />
                </View>
              )}
            </>
          ) : (
            <>
              <RigSvgLayer shapes={resolvedParts.armBackShapes} extraNode={resolvedParts.armBackExtra} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="armb" />
              {(resolvedParts.forearmBack.shapes.length > 0 || resolvedParts.forearmBack.customNode) && (
                <RigSvgLayer shapes={resolvedParts.forearmBack.shapes} extraNode={resolvedParts.forearmBack.customNode} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="foreb" />
              )}
              <RigSvgLayer shapes={resolvedParts.armFrontShapes} extraNode={resolvedParts.armFrontExtra} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="armf" />
              {(resolvedParts.forearmFront.shapes.length > 0 || resolvedParts.forearmFront.customNode) && (
                <RigSvgLayer shapes={resolvedParts.forearmFront.shapes} extraNode={resolvedParts.forearmFront.customNode} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="foref" />
              )}
              {resolvedParts.propShapes.length > 0 && (
                <RigSvgLayer shapes={resolvedParts.propShapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag="prop" />
              )}
            </>
          )}
        </UpperBodyWrapper>
      </View>
    </View>
  );
});

/** Zero-hook static portrait fast path: 0 Reanimated shared values, 0 animated styles, 0 frame callbacks, 0 `willChange`. */
const StaticSkeletalRigRenderer: React.FC<SkeletalRigRendererProps> = memo(
  function StaticSkeletalRigRenderer({
    character,
    equipped,
    colorOverrides,
    eyeStyle = 'default',
    size = 96,
    emotion: explicitEmotion = null,
    mood = 'idle',
    healthState = 'pristine',
    streak = 0,
    closeup = 'full',
    silhouette = false,
    showShadow = false,
    blinkStageOverride,
    testID,
  }) {
    return (
      <StaticRigLayers
        character={character}
        equipped={equipped}
        colorOverrides={colorOverrides}
        eyeStyle={eyeStyle}
        size={size}
        explicitEmotion={explicitEmotion}
        mood={mood}
        healthState={healthState}
        streak={streak}
        closeup={closeup}
        silhouette={silhouette}
        showShadow={showShadow}
        blinkStageOverride={blinkStageOverride}
        testID={testID}
      />
    );
  }
);

/**
 * 1-shared-value GPU-only breathing fast path for `lightweight && animate`:
 * allocates ONLY 1 `useSharedValue` (`lightweightBreath`) + 0 frame callbacks,
 * gated strictly on `useAppActive() && !useReducedMotion() && !quiet` with `cancelAnimation` cleanup.
 */
const LightweightSkeletalRigRenderer: React.FC<SkeletalRigRendererProps> = memo(
  function LightweightSkeletalRigRenderer({
    character,
    equipped,
    colorOverrides,
    eyeStyle = 'default',
    size = 96,
    emotion: explicitEmotion = null,
    mood = 'idle',
    healthState = 'pristine',
    streak = 0,
    animate = true,
    paused = false,
    quiet = false,
    closeup = 'full',
    silhouette = false,
    showShadow = false,
    blinkStageOverride,
    timeScale = 1,
    testID,
  }) {
    const appActive = useAppActive();
    const reducedMotion = useReducedMotion();
    const unit = size / 100;
    const safeTimeScale = Math.max(0.1, Math.min(2.0, Number.isFinite(timeScale) ? timeScale : 1));
    const pivots = useMemo(() => resolveBonePivots(character), [character]);
    const shouldLightweightBreathe = animate && !paused && !reducedMotion && appActive && !quiet;

    const lightweightBreath = useSharedValue(0);
    useEffect(() => {
      if (!shouldLightweightBreathe) {
        cancelAnimation(lightweightBreath);
        lightweightBreath.value = 0;
        return;
      }
      const halfMs = Math.max(360, Math.round(character.motion.breathCycleMs / (2 * safeTimeScale)));
      const phaseOffset = (seedFromKey(character.id) % 100) * 14;
      lightweightBreath.value = 0;
      lightweightBreath.value = withDelay(
        phaseOffset,
        withRepeat(withTiming(1, { duration: halfMs, easing: EASE.drift }), -1, true)
      );
      return () => {
        cancelAnimation(lightweightBreath);
      };
    }, [shouldLightweightBreathe, character.id, character.motion.breathCycleMs, safeTimeScale, lightweightBreath]);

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

    const shadowAnchorY = (91.5 - 50) * unit;
    const shadowStyle = useAnimatedStyle(() => {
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
    });

    return (
      <StaticRigLayers
        character={character}
        equipped={equipped}
        colorOverrides={colorOverrides}
        eyeStyle={eyeStyle}
        size={size}
        explicitEmotion={explicitEmotion}
        mood={mood}
        healthState={healthState}
        streak={streak}
        closeup={closeup}
        silhouette={silhouette}
        showShadow={showShadow}
        blinkStageOverride={blinkStageOverride}
        testID={testID}
        hipsAnimatedStyle={lightweightHipsStyle}
        shadowAnimatedStyle={showShadow ? shadowStyle : undefined}
        promoteOuterLayer={shouldLightweightBreathe}
      />
    );
  }
);

const AnimatedSkeletalRigRenderer: React.FC<SkeletalRigRendererProps> = memo(
  function AnimatedSkeletalRigRenderer({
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
    paused = false,
    lightweight = false,
    quiet = false,
    closeup = 'full',
    silhouette = false,
    showShadow = false,
    gazeOffset,
    blinkStageOverride,
    timeScale = 1,
    testID,
  }) {
    const appActive = useAppActive();
    const reducedMotion = useReducedMotion();
    const rawUid = useId();
    const uid = useMemo(() => `rig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawUid]);

    const unit = size / 100;
    const safeTimeScale = Math.max(0.1, Math.min(2.0, Number.isFinite(timeScale) ? timeScale : 1));
    const isCompact = size <= CREATURE_ACTING.compactSizePx;
    const pivots = useMemo(() => resolveBonePivots(character), [character]);
    const personality = useMemo(() => resolvePersonality(character), [character]);
    const sockets = character.sockets;
    const mouthSocket = useMemo(() => resolveMouthSocket(sockets), [sockets]);
    const battleWearLayout = useMemo(() => computeRigBattleWearLayout(sockets), [sockets]);
    const speciesCode = SPECIES_CODE[character.id] ?? 0;

    const hatItem = equipped?.hat ?? null;
    const neckItem = equipped?.neck ?? null;
    const outfitItem = equipped?.outfit ?? null;
    const capeItem = equipped?.cape ?? null;
    const propItem = equipped?.prop ?? null;
    const hasPropEquipped = propItem !== null;
    const hasTorsoOutfit = outfitItem !== null;

    // Pre-extracted frond phase lags & amplitudes (zero allocations in frame loop!)
    const frondsBack = character.parts.earFrondsBack;
    const frondsFront = character.parts.earFrondsFront;
    const hasFronds = Boolean(frondsBack && frondsBack.length > 0 && frondsFront && frondsFront.length > 0);
    const frondLag0 = frondsBack?.[0]?.phaseLag ?? 0;
    const frondLag1 = frondsBack?.[1]?.phaseLag ?? 0.72;
    const frondLag2 = frondsBack?.[2]?.phaseLag ?? 1.48;
    const frondAmp0 = frondsBack?.[0]?.amplitude ?? 1.0;
    const frondAmp1 = frondsBack?.[1]?.amplitude ?? 1.18;
    const frondAmp2 = frondsBack?.[2]?.amplitude ?? 1.05;

    const hatSpring = resolveSpringParams(
      hatItem?.physics,
      'bouncy',
      personality.secondaryStiffness,
      personality.secondaryDamping
    );
    const capeSpring = resolveSpringParams(
      capeItem?.physics,
      'flowing',
      personality.secondaryStiffness,
      personality.secondaryDamping
    );
    const neckSpring = resolveSpringParams(
      neckItem?.physics,
      'flowing',
      personality.secondaryStiffness,
      personality.secondaryDamping
    );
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

    const [activeReaction, setActiveReactionState] = useState<RigReactionType | null>(
      reaction?.type ?? null
    );
    const activeReactionRef = useRef<RigReactionType | null>(activeReaction);
    const setActiveReaction = useCallback((next: RigReactionType | null) => {
      if (activeReactionRef.current === next) return;
      activeReactionRef.current = next;
      setActiveReactionState(next);
    }, []);
    const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Start at `null` so mount-time `reaction` props still run the reaction effect and schedule
    // their hold-release timer instead of staying permanently stuck on `activeReaction`.
    const lastReactionIdRef = useRef<number | null>(null);

    const [emoteEmotion, setEmoteEmotion] = useState<RigEmotionId | null>(() =>
      getInitialEmoteEmotion(emote)
    );
    const [activePawL, setActivePawLState] = useState<PawGestureId>(() =>
      emote
        ? getInitialEmotePaw(emote, 'pawL')
        : reaction && animate && !quiet && !reducedMotion
          ? getInitialReactionPaw(reaction.type, 'pawL')
          : 'rest'
    );
    const activePawLRef = useRef<PawGestureId>(activePawL);
    const setActivePawL = useCallback((next: PawGestureId) => {
      if (activePawLRef.current === next) return;
      activePawLRef.current = next;
      setActivePawLState(next);
    }, []);
    const [activePawR, setActivePawRState] = useState<PawGestureId>(() =>
      emote
        ? getInitialEmotePaw(emote, 'pawR')
        : reaction && animate && !quiet && !reducedMotion
          ? getInitialReactionPaw(reaction.type, 'pawR')
          : 'rest'
    );
    const activePawRRef = useRef<PawGestureId>(activePawR);
    const setActivePawR = useCallback((next: PawGestureId) => {
      if (activePawRRef.current === next) return;
      activePawRRef.current = next;
      setActivePawRState(next);
    }, []);

    const shouldRunLiveLoop =
      animate &&
      !paused &&
      !lightweight &&
      !reducedMotion &&
      appActive &&
      scrubEmoteProgress === undefined;

    const shouldLightweightBreathe =
      animate &&
      !paused &&
      lightweight &&
      !reducedMotion &&
      appActive &&
      !quiet &&
      scrubEmoteProgress === undefined;

    const battleWear = useRigBattleWearState(
      silhouette ? 'pristine' : healthState,
      shouldRunLiveLoop,
      animate || reducedMotion
    );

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

    const effectivePawL: PawGestureId = scrubSample ? scrubSample.pawL : activePawL;
    const effectivePawR: PawGestureId = scrubSample ? scrubSample.pawR : activePawR;

    // UI-Thread Shared Buffers (Zero allocations!) + reactive frameTick counter so every buffer-reading
    // useAnimatedStyle (FaceRig, RigVfxLayer, 2.5D parallax, headBack, beak, eyewear peek/glint, propeller,
    // grounded feet) re-evaluates at true 60fps when buffers mutate in place!
    const frameTick = useSharedValue(0);
    const boneBuf = useSharedValue<number[]>(makeEmptyBoneBuffer());
    const faceBuf = useSharedValue<number[]>(makeNeutralFaceBuffer());
    // [0:yawSin, 1:yawCos, 2:headPitch, 3:bodyYaw, 4:isBackFacing, 5:eyewearPeek, 6:propSpinRad, 7:glintProgress]
    const volBuf = useSharedValue<number[]>([0, 1, 0, 0, 0, 0, 0, 1]);
    // [0:pinFootL, 1:pinFootR]
    const pinBuf = useSharedValue<number[]>([1, 1]);
    const vfxBuf = useSharedValue<number[]>(makeEmptyVfxBuffer());
    // [0..2]: left fronds 0..2 local rot deg; [3..5]: right fronds 0..2 local rot deg
    const frondBuf = useSharedValue<number[]>([0, 0, 0, 0, 0, 0]);
    // [0..7]: left live curved arm (S,C,H,pawOpen,wristDeg); [8..15]: right live curved arm
    const liveArmSpec = character.liveArm ?? null;
    const armBuf = useSharedValue<number[]>(
      liveArmSpec ? makeRestArmBuffer(liveArmSpec) : new Array<number>(ARM_BUF_LEN).fill(0)
    );
    const pawTargetL =
      effectivePawL === 'wave' || effectivePawL === 'point' || effectivePawL === 'guard'
        ? 0.92
        : effectivePawL === 'fist' || effectivePawL === 'clap' || effectivePawL === 'cheek'
          ? 0.1
          : liveArmSpec?.restPawOpen ?? 0.36;
    const pawTargetR =
      effectivePawR === 'wave' || effectivePawR === 'point' || effectivePawR === 'guard'
        ? 0.92
        : effectivePawR === 'fist' || effectivePawR === 'clap' || effectivePawR === 'cheek'
          ? 0.1
          : liveArmSpec?.restPawOpen ?? 0.36;

    // Additive Reaction SharedValues (NEVER hard-reset to 0 on chained hits!)
    const hipsReactTx = useSharedValue(0);
    const hipsReactTy = useSharedValue(0);
    const hipsReactRot = useSharedValue(0);
    const hipsReactScaleY = useSharedValue(1);
    const torsoReactRot = useSharedValue(0);
    const headReactRot = useSharedValue(0);
    const headReactTy = useSharedValue(0);
    const armFrontReactRot = useSharedValue(0);
    const armFrontReactTy = useSharedValue(0);
    const armFrontReactReach = useSharedValue(1);
    const armBackReactRot = useSharedValue(0);
    const armBackReactTy = useSharedValue(0);
    const forearmFrontReactRot = useSharedValue(0);
    const forearmBackReactRot = useSharedValue(0);
    const legBackReactTy = useSharedValue(0);
    const legBackReactRot = useSharedValue(0);
    const legFrontReactTy = useSharedValue(0);
    const legFrontReactRot = useSharedValue(0);
    const hatReactTy = useSharedValue(0);
    const hatReactRot = useSharedValue(0);
    const earBackReactRot = useSharedValue(0);
    const earFrontReactRot = useSharedValue(0);
    const tailReactRot = useSharedValue(0);
    const neckReactRot = useSharedValue(0);
    const capeReactRot = useSharedValue(0);
    const headYawReact = useSharedValue(0);
    const headPitchReact = useSharedValue(0);
    const bodyYawReact = useSharedValue(0);
    const eyewearPeekReact = useSharedValue(0);

    // Lightweight GPU-only breathing shared value (0 frame loops!)
    const lightweightBreath = useSharedValue(0);

    useEffect(() => {
      if (!shouldLightweightBreathe) {
        cancelAnimation(lightweightBreath);
        lightweightBreath.value = 0;
        return;
      }
      const halfMs = Math.max(360, Math.round(character.motion.breathCycleMs / (2 * safeTimeScale)));
      const phaseOffset = (seedFromKey(character.id) % 100) * 14;
      lightweightBreath.value = 0;
      lightweightBreath.value = withDelay(
        phaseOffset,
        withRepeat(withTiming(1, { duration: halfMs, easing: EASE.drift }), -1, true)
      );
      return () => {
        cancelAnimation(lightweightBreath);
      };
    }, [
      shouldLightweightBreathe,
      character.id,
      character.motion.breathCycleMs,
      safeTimeScale,
      lightweightBreath,
    ]);

    // Fixed-size 58-float simulation, 6x6 combinatorial idle, saccade, Pixar blink, wrist-drag & cloth-billow buffer
    const phaseSeed = useMemo(() => (seedFromKey(character.id) % 628) / 100, [character.id]);
    const initialLcgSeed = useMemo(() => (seedFromKey(`${character.id}-idle`) % 999983) + 17, [character.id]);
    const simBuf = useSharedValue<number[]>([
      phaseSeed, phaseSeed * 1.4, phaseSeed * 0.7, 0, // 0..3: bPhase, wPhase, sPhase, elapsedSec
      0, 0, 0, 0, // 4..7: prevInit, prevHipsX, prevHipsY, prevTorsoRot
      0, 0, 0, 0, 0, 0, // 8..13: hatY, hatRot, capeRot (pos, vel)
      0, 0, 0, 0, 0, 0, // 14..19: earL, earR, neckRot (pos, vel)
      0, 0, 0, 0, // 20..23: catchX, catchY (pos, vel)
      0, 0, 1.4, 0.85, // 24..27: headActKind, headActTimer, headActDur, headActNextWait
      1, 0, 1.6, 0.9, // 28..31: bodyActKind, bodyActTimer, bodyActDur, bodyActNextWait
      initialLcgSeed, -0.82, 0.95, 0, // 32..35: lcgSeed, blinkTimer (-0.82 fires 1 crisp soft blink cleanly during idle!), saccadeTimer, saccadeTargetX
      0, 0, 0, 0, // 36..39: saccadeTargetY, currGazeX, currGazeY, emotionPopTimer
      0.8, -1, 0, 0, // 40..43: glintTimer, lastEmoteT, prevHipsVy, secondBlinkQueued
      liveArmSpec?.restPawOpen ?? 0.42, liveArmSpec?.restPawOpen ?? 0.42, // 44..45: smoothed pawOpenL, pawOpenR
      0, 0, // 46..47: prevArmLRot, prevArmRRot
      0, 0, 0, 0, // 48..51: wristDragL (pos, vel), wristDragR (pos, vel)
      1, 0, 1, 0, // 52..55: capeScaleX (pos, vel), capeScaleY (pos, vel)
      0, 0, // 56..57: capeLagTx (pos, vel) for asymmetric cloth trailing!
      0, // 58: prevHeadYaw for rotational spin ear/gill aerodynamic lag!
      0, 0, 0, 0, 0, // 59..63: armInit, smArmLRot, smForeLRot, smArmRRot, smForeRRot (slew-limited continuous arm arcs!)
      RIG_STEP_SEC, -1, // 64..65: 12 FPS stop-motion accumulator & last quantized step index
    ]);

    // Fire 120ms elastic face-plane squash-pop & contextual blink whenever emotion transitions (never hijack emote blinks!)
    const prevEmotionRef = useRef<RigEmotionId>(resolvedEmotion);
    useEffect(() => {
      if (prevEmotionRef.current !== resolvedEmotion) {
        prevEmotionRef.current = resolvedEmotion;
        if (shouldRunLiveLoop) {
          const s = simBuf.value;
          s[39] = 0.14; // 140ms elastic face-plane squash-pop!
          faceBuf.value[FACE_BUF.fxPhase] = 0; // start emotion VFX (e.g. pain impact star) cleanly from t=0!
          if (!emote && canCurrentStateBlink) {
            s[33] = 0; // contextual blink-shift across idle/combat emotion transitions!
          }
          if (resolvedEmotion === 'cool_shades' || resolvedEmotion === 'confident') {
            s[40] = 0; // trigger immediate eyewear lens glint!
          }
        }
      }
    }, [resolvedEmotion, emote, shouldRunLiveLoop, canCurrentStateBlink, simBuf, faceBuf]);

    // Smooth additive combat reactions (zero 1-frame hard-zero pops; 2-segment arms + grounded footwork + 2.5D yaw + VFX!)
    useEffect(() => {
      const scaleDur = (ms: number) => Math.max(16, Math.round(ms / safeTimeScale));
      const springCfg = (sp: { stiffness: number; damping: number; mass: number }) =>
        safeTimeScale < 0.99
          ? {
              stiffness: sp.stiffness * safeTimeScale * safeTimeScale,
              damping: sp.damping * safeTimeScale,
              mass: sp.mass,
            }
          : sp;

      if (!reaction) {
        const hadReaction = lastReactionIdRef.current !== null;
        lastReactionIdRef.current = null;
        if (reactionTimerRef.current) {
          clearTimeout(reactionTimerRef.current);
          reactionTimerRef.current = null;
        }
        if (hadReaction) {
          setActiveReaction(null);
          setActivePawL('rest');
          setActivePawR('rest');
          const sn = springCfg(SPRING.snappy);
          if (!animate || quiet || reducedMotion) {
            hipsReactTx.value = 0;
            hipsReactTy.value = 0;
            hipsReactRot.value = 0;
            hipsReactScaleY.value = 1;
            torsoReactRot.value = 0;
            headReactRot.value = 0;
            headReactTy.value = 0;
            armFrontReactRot.value = 0;
            armFrontReactTy.value = 0;
            armFrontReactReach.value = 1;
            armBackReactRot.value = 0;
            armBackReactTy.value = 0;
            forearmFrontReactRot.value = 0;
            forearmBackReactRot.value = 0;
            legBackReactTy.value = 0;
            legBackReactRot.value = 0;
            legFrontReactTy.value = 0;
            legFrontReactRot.value = 0;
            hatReactTy.value = 0;
            hatReactRot.value = 0;
            earBackReactRot.value = 0;
            earFrontReactRot.value = 0;
            tailReactRot.value = 0;
            neckReactRot.value = 0;
            capeReactRot.value = 0;
            headYawReact.value = 0;
            headPitchReact.value = 0;
            bodyYawReact.value = 0;
            eyewearPeekReact.value = 0;
          } else {
            hipsReactTx.value = withSpring(0, sn);
            hipsReactTy.value = withSpring(0, sn);
            hipsReactRot.value = withSpring(0, sn);
            hipsReactScaleY.value = withSpring(1, sn);
            torsoReactRot.value = withSpring(0, sn);
            headReactRot.value = withSpring(0, sn);
            headReactTy.value = withSpring(0, sn);
            armFrontReactRot.value = withSpring(0, sn);
            armFrontReactTy.value = withSpring(0, sn);
            armFrontReactReach.value = withSpring(1, sn);
            armBackReactRot.value = withSpring(0, sn);
            armBackReactTy.value = withSpring(0, sn);
            forearmFrontReactRot.value = withSpring(0, sn);
            forearmBackReactRot.value = withSpring(0, sn);
            legBackReactTy.value = withSpring(0, sn);
            legBackReactRot.value = withSpring(0, sn);
            legFrontReactTy.value = withSpring(0, sn);
            legFrontReactRot.value = withSpring(0, sn);
            hatReactTy.value = withSpring(0, sn);
            hatReactRot.value = withSpring(0, sn);
            earBackReactRot.value = withSpring(0, sn);
            earFrontReactRot.value = withSpring(0, sn);
            tailReactRot.value = withSpring(0, sn);
            neckReactRot.value = withSpring(0, sn);
            capeReactRot.value = withSpring(0, sn);
            headYawReact.value = withSpring(0, sn);
            headPitchReact.value = withSpring(0, sn);
            bodyYawReact.value = withSpring(0, sn);
            eyewearPeekReact.value = withSpring(0, sn);
          }
        }
        return;
      }

      if (lastReactionIdRef.current === reaction.id) {
        return;
      }
      lastReactionIdRef.current = reaction.id;
      setActiveReaction(reaction.type);

      if (reactionTimerRef.current) {
        clearTimeout(reactionTimerRef.current);
        reactionTimerRef.current = null;
      }

      const holdMs = scaleDur(RIG_REACTION_HOLD_MS[reaction.type] ?? 850);
      reactionTimerRef.current = setTimeout(() => {
        reactionTimerRef.current = null;
        setActiveReaction(null);
        setActivePawL('rest');
        setActivePawR('rest');
      }, holdMs);

      if (!animate || quiet || reducedMotion) {
        return;
      }

      // Smoothly relax unkeyed channels over 64ms (ZERO 1-frame hard-zero snap pops!)
      const relax = { duration: scaleDur(64), easing: EASE.ui };
      hipsReactRot.value = withTiming(0, relax);
      headReactTy.value = withTiming(0, relax);
      armBackReactTy.value = withTiming(0, relax);
      armFrontReactTy.value = withTiming(0, relax);
      armFrontReactReach.value = withTiming(1, relax);
      eyewearPeekReact.value = withTiming(0, relax);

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
        vb[off] = kind;
        vb[off + 1] = 0;
        vb[off + 2] = side;
        vb[off + 3] = durSec;
        vb[off + 4] = 0;
        vb[off + 5] = 1;
        frameTick.value = (frameTick.value + 1) % 1000000;
      };

      switch (reaction.type) {
        case 'throw': {
          // Explosive 4-beat Disney throw (ZERO frozen mid-smear hold!):
          // Coil low-back (`f00–f05`) -> explosive 3-frame overhead whip (`f06–f08`) synced to 2f sky smear -> continuous follow-through (`f09–f11`) -> clean settle (`f12–f15`)!
          setActivePawL('wave');
          setActivePawR('wave');
          fireVfx(VFX_CODE.smear_slash, 1, 0.72);
          const wind = { duration: scaleDur(195), easing: Easing.inOut(Easing.cubic) };
          const lunge = { duration: scaleDur(205), easing: Easing.inOut(Easing.quad) };
          const follow = { duration: scaleDur(175), easing: Easing.inOut(Easing.cubic) };
          const hold = scaleDur(140);
          hipsReactTx.value = withSequence(
            withTiming(-2.4, wind),
            withTiming(2.1, lunge),
            withTiming(1.1, follow),
            withSpring(0, spLively)
          );
          hipsReactTy.value = withSequence(
            withTiming(0.9, wind),
            withTiming(-1.0, lunge),
            withTiming(0.3, follow),
            withSpring(0, spLively)
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.92, wind),
            withTiming(1.07, lunge),
            withTiming(0.98, follow),
            withSpring(1, spLively)
          );
          torsoReactRot.value = withSequence(
            withTiming(-11.5 * rotBoost, wind),
            withTiming(8.2 * rotBoost, lunge),
            withTiming(4.2 * rotBoost, follow),
            withSpring(0, spLively)
          );
          headReactRot.value = withSequence(
            withTiming(7.5 * rotBoost, wind),
            withTiming(-6.4 * rotBoost, lunge),
            withTiming(-3.0 * rotBoost, follow),
            withSpring(0, spLively)
          );
          bodyYawReact.value = withSequence(
            withTiming(-0.34, wind),
            withTiming(0.34, lunge),
            withTiming(0.18, follow),
            withSpring(0, spLively)
          );
          headYawReact.value = withSequence(
            withTiming(-0.26, wind),
            withTiming(0.28, lunge),
            withTiming(0.14, follow),
            withSpring(0, spLively)
          );
          headPitchReact.value = withSequence(
            withTiming(0.09, wind),
            withTiming(-0.09, lunge),
            withTiming(0.02, follow),
            withSpring(0, spLively)
          );
          // Throwing right arm: coils low-back (`-42/-20`) -> whips explosively HIGH-OUT (`-120/-136, reach 1.44`) -> carries smoothly into follow-through (`-72/-78`)!
          const settle = { duration: scaleDur(195), easing: Easing.inOut(Easing.cubic) };
          armFrontReactRot.value = withSequence(
            withTiming(-42, wind),
            withTiming(-120, lunge),
            withTiming(-72, follow),
            withTiming(-28, settle),
            withSpring(0, spPlayful)
          );
          armFrontReactTy.value = withSequence(
            withTiming(0.4, wind),
            withTiming(-2.6, lunge),
            withTiming(-0.6, follow),
            withSpring(0, spPlayful)
          );
          armFrontReactReach.value = withSequence(
            withTiming(0.96, wind),
            withTiming(1.44, lunge),
            withTiming(1.16, follow),
            withSpring(1, spPlayful)
          );
          forearmFrontReactRot.value = withSequence(
            withTiming(-20, wind),
            withTiming(-136, lunge),
            withTiming(-78, follow),
            withTiming(-18, settle),
            withSpring(0, spPlayful)
          );
          // Keep tail dipped through lunge, follow-through AND settle so returning right paw clears tail cleanly (`reactions f014`)!
          tailReactRot.value = withSequence(
            withTiming(-4, wind),
            withTiming(18, lunge),
            withTiming(16, follow),
            withTiming(8, settle),
            withSpring(0, spPlayful)
          );
          // Left balance arm stays gracefully tucked/curved downward-back (ZERO stiff horizontal stub on f07-f12!)
          armBackReactRot.value = withSequence(
            withTiming(14, wind),
            withTiming(32, lunge),
            withDelay(hold, withTiming(14, settle)),
            withSpring(0, spPlayful)
          );
          armBackReactTy.value = withSequence(
            withTiming(0.2, wind),
            withTiming(-0.2, lunge),
            withDelay(hold, withSpring(0, spPlayful))
          );
          forearmBackReactRot.value = withSequence(
            withTiming(-16, wind),
            withTiming(14, lunge),
            withDelay(hold, withTiming(4, settle)),
            withSpring(0, spPlayful)
          );
          // Keep BOTH stub feet projecting at full plump height across coil AND lunge (ZERO swallowed right foot!)
          legFrontReactTy.value = withSequence(
            withTiming(0.8, wind),
            withTiming(2.4, lunge),
            withDelay(hold, withSpring(0, spSnappy))
          );
          legFrontReactRot.value = withSequence(
            withTiming(-6, wind),
            withTiming(-5, lunge),
            withDelay(hold, withSpring(0, spSnappy))
          );
          legBackReactTy.value = withSequence(
            withTiming(0, wind),
            withTiming(0.2, lunge),
            withDelay(hold, withSpring(0, spSnappy))
          );
          legBackReactRot.value = withSequence(
            withTiming(0, wind),
            withTiming(20, lunge),
            withDelay(hold, withSpring(0, spSnappy))
          );
          hatReactRot.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(-9, lunge), withDelay(hold, withSpring(0, spLively)))
          );
          hatReactTy.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(-1.4, lunge), withDelay(hold, withSpring(0, spLively)))
          );
          neckReactRot.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(-8, lunge), withDelay(hold, withSpring(0, spLively)))
          );
          capeReactRot.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(-12, lunge), withDelay(hold, withSpring(0, spLively)))
          );
          break;
        }

        case 'parry':
        case 'perfect_parry': {
          // Frame-1 wide martial guard -> golden parry flash + diagonal counter slash + heroic recovery!
          setActivePawL('guard');
          setActivePawR('fist');
          fireVfx(VFX_CODE.parry_flash, 1, 0.36);
          const isPerf = reaction.type === 'perfect_parry';
          const wind = { duration: scaleDur(48), easing: EASE.enter };
          const slash = { duration: scaleDur(88), easing: EASE.pop };
          const apexHold = scaleDur(72);
          hipsReactTx.value = withSequence(
            withTiming(-3.2, wind),
            withTiming(4.8, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.84, wind),
            withTiming(isPerf ? 1.14 : 1.1, slash),
            withDelay(apexHold, withSpring(1, spLively))
          );
          hipsReactTy.value = withSequence(
            withTiming(2.8, wind),
            withTiming(isPerf ? -5.6 : -4.2, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          torsoReactRot.value = withSequence(
            withTiming(-7, wind),
            withTiming(8 * rotBoost, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          headReactRot.value = withSequence(
            withTiming(-4, wind),
            withTiming(-6 * rotBoost, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          bodyYawReact.value = withSequence(
            withTiming(-0.48, wind),
            withTiming(0.58, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          headYawReact.value = withSequence(
            withTiming(-0.32, wind),
            withTiming(0.44, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          headPitchReact.value = withSequence(
            withTiming(0.24, wind),
            withTiming(-0.18, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          armBackReactRot.value = withSequence(
            withTiming(46, wind),
            withTiming(16, slash),
            withDelay(apexHold + scaleDur(40), withSpring(0, spPlayful))
          );
          armBackReactTy.value = withSequence(
            withTiming(-0.4, wind),
            withTiming(0.2, slash),
            withDelay(apexHold + scaleDur(40), withSpring(0, spPlayful))
          );
          forearmBackReactRot.value = withSequence(
            withTiming(56, wind),
            withTiming(-12, slash),
            withDelay(apexHold + scaleDur(40), withSpring(0, spPlayful))
          );
          armFrontReactRot.value = withSequence(
            withTiming(-24, wind),
            withTiming(-84, slash),
            withDelay(apexHold + scaleDur(40), withSpring(0, spPlayful))
          );
          armFrontReactTy.value = withSequence(
            withTiming(0.2, wind),
            withTiming(-1.2, slash),
            withDelay(apexHold + scaleDur(40), withSpring(0, spPlayful))
          );
          forearmFrontReactRot.value = withSequence(
            withTiming(14, wind),
            withTiming(-102, slash),
            withDelay(apexHold + scaleDur(40), withSpring(0, spPlayful))
          );
          legBackReactTy.value = withTiming(0, relax);
          legFrontReactTy.value = withSequence(
            withTiming(0, wind),
            withTiming(-2.2, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          legFrontReactRot.value = withSequence(
            withTiming(0, wind),
            withTiming(-14, slash),
            withDelay(apexHold, withSpring(0, spLively))
          );
          legBackReactRot.value = withTiming(0, relax);
          hatReactTy.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(isPerf ? -3.0 : -2.2, slash), withSpring(0, spLively))
          );
          capeReactRot.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(isPerf ? 18 : 13, slash), withSpring(0, spLively))
          );
          neckReactRot.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(-11, slash), withSpring(0, spLively))
          );
          break;
        }

        case 'block': {
          setActivePawL('guard');
          setActivePawR('guard');
          fireVfx(VFX_CODE.dust_puff, 0, 0.38);
          const snap = { duration: scaleDur(HIT.snapMs * 2), easing: EASE.enter };
          const hold = scaleDur(MS.feedback);
          hipsReactTx.value = withSequence(withTiming(-4.0, snap), withDelay(hold, withSpring(0, spSnappy)));
          hipsReactTy.value = withSequence(withTiming(2.2, snap), withDelay(hold, withSpring(0, spSnappy)));
          hipsReactScaleY.value = withSequence(withTiming(0.84, snap), withDelay(hold, withSpring(1, spSnappy)));
          torsoReactRot.value = withSequence(withTiming(-7, snap), withDelay(hold, withSpring(0, spSnappy)));
          headPitchReact.value = withSequence(withTiming(0.28, snap), withDelay(hold, withSpring(0, spSnappy)));
          armBackReactRot.value = withSequence(withTiming(72, snap), withDelay(scaleDur(MS.move), withSpring(0, spSnappy)));
          armBackReactTy.value = withSequence(withTiming(-4, snap), withDelay(scaleDur(MS.move), withSpring(0, spSnappy)));
          forearmBackReactRot.value = withSequence(withTiming(105, snap), withDelay(scaleDur(MS.move), withSpring(0, spSnappy)));
          armFrontReactRot.value = withSequence(withTiming(-72, snap), withDelay(scaleDur(MS.move), withSpring(0, spSnappy)));
          armFrontReactTy.value = withSequence(withTiming(-4, snap), withDelay(scaleDur(MS.move), withSpring(0, spSnappy)));
          forearmFrontReactRot.value = withSequence(withTiming(-105, snap), withDelay(scaleDur(MS.move), withSpring(0, spSnappy)));
          break;
        }

        case 'mistake': {
          // Comedic Home-Alone double-take: paws fly to cheeks + sweat launch + rapid 2.5D headYaw L/R + askew hat!
          setActivePawL('cheek');
          setActivePawR('cheek');
          fireVfx(VFX_CODE.sweat_launch, 0, 0.55);
          const hop = { duration: scaleDur(48), easing: EASE.enter };
          const drop = { duration: scaleDur(76), easing: EASE.impact };
          const shakeStep = { duration: scaleDur(82), easing: EASE.ui };
          hipsReactTy.value = withSequence(
            withTiming(-3.2, hop),
            withTiming(2.0, drop),
            withSpring(0, spLively)
          );
          hipsReactScaleY.value = withSequence(
            withTiming(1.1, hop),
            withTiming(0.84, drop),
            withSpring(1, spLively)
          );
          // True 2.5D head-shake yaw + modest roll (zero flat clock-dial shear!)
          headYawReact.value = withSequence(
            withTiming(-0.62, shakeStep),
            withTiming(0.62, shakeStep),
            withTiming(-0.42, shakeStep),
            withTiming(0.26, shakeStep),
            withSpring(0, spLively)
          );
          headReactRot.value = withSequence(
            withTiming(-11 * rotBoost, shakeStep),
            withTiming(10 * rotBoost, shakeStep),
            withTiming(-6 * rotBoost, shakeStep),
            withSpring(0, spLively)
          );
          headPitchReact.value = withSequence(
            withTiming(-0.18, hop),
            withTiming(0.26, drop),
            withDelay(scaleDur(220), withSpring(0, spLively))
          );
          torsoReactRot.value = withSequence(
            withTiming(-5 * rotBoost, hop),
            withTiming(4 * rotBoost, shakeStep),
            withSpring(0, spLively)
          );
          // Both paws fly up IN FRONT of cheeks in classic shock gasp (exact FK +/+ on L, -/- on R + shoulder lift!)
          armBackReactRot.value = withSequence(
            withTiming(92, hop),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          armBackReactTy.value = withSequence(
            withTiming(-6, hop),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          forearmBackReactRot.value = withSequence(
            withTiming(122, hop),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          armFrontReactRot.value = withSequence(
            withTiming(-92, hop),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          armFrontReactTy.value = withSequence(
            withTiming(-6, hop),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          forearmFrontReactRot.value = withSequence(
            withTiming(-122, hop),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          earBackReactRot.value = withSequence(
            withTiming(24, drop),
            withDelay(scaleDur(200), withSpring(0, spLoose))
          );
          earFrontReactRot.value = withSequence(
            withTiming(-24, drop),
            withDelay(scaleDur(200), withSpring(0, spLoose))
          );
          hatReactTy.value = withDelay(
            scaleDur(OVERLAP.primaryMs),
            withSequence(withTiming(-2.8, hop), withSpring(0, spLoose))
          );
          hatReactRot.value = withDelay(
            scaleDur(OVERLAP.primaryMs),
            withSequence(withTiming(18, shakeStep), withTiming(-10, shakeStep), withSpring(0, spLoose))
          );
          neckReactRot.value = withDelay(
            scaleDur(OVERLAP.primaryMs),
            withSequence(withTiming(12, shakeStep), withSpring(0, spLoose))
          );
          break;
        }

        case 'pain': {
          // Punchy 2-frame impact squash + lagged head-snap recoil (stays <6px/frame -> ZERO centroid jump!)
          setActivePawL('wave');
          setActivePawR('wave');
          fireVfx(VFX_CODE.dust_puff, -1, 0.44);
          const hitHold = scaleDur(85);
          const impact = { duration: scaleDur(145), easing: Easing.inOut(Easing.cubic) };
          const recoil = { duration: scaleDur(145), easing: EASE.ui };
          const rebound = { duration: scaleDur(120), easing: EASE.ui };
          const recoilPeak = Math.max(-1.35, -1.2 * massSpec.recoilMult);

          const shiver = { duration: scaleDur(90), easing: EASE.ui };
          hipsReactTx.value = withSequence(
            withTiming(recoilPeak * 0.45, impact),
            withTiming(recoilPeak, recoil),
            withTiming(recoilPeak * 0.35, rebound),
            withTiming(-recoilPeak * 0.16, shiver),
            withTiming(recoilPeak * 0.1, shiver),
            withSpring(0, spLively)
          );
          hipsReactTy.value = withSequence(
            withTiming(0.25, impact),
            withTiming(0.15, recoil),
            withTiming(-0.3, rebound),
            withSpring(0, spLively)
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.89, impact),
            withTiming(0.91, recoil),
            withTiming(1.04, rebound),
            withSpring(1, spLively)
          );
          // Crisp impact lean-back + lagged whip-snap head reaction (keeps BOTH feet cleanly visible & <8px centroid delta!)
          torsoReactRot.value = withSequence(
            withTiming(-7.0 * rotBoost, impact),
            withTiming(-11.2 * rotBoost, recoil),
            withTiming(-3.8 * rotBoost, rebound),
            withSpring(0, spLively)
          );
          headReactRot.value = withDelay(
            scaleDur(36),
            withSequence(
              withTiming(-5.5 * rotBoost, impact),
              withTiming(-9.8 * rotBoost, recoil),
              withTiming(3.6 * rotBoost, rebound),
              withTiming(2.8 * rotBoost, { duration: scaleDur(260), easing: Easing.inOut(Easing.cubic) }),
              withSpring(0, spLively)
            )
          );
          headReactTy.value = withSequence(
            withTiming(0.9, impact),
            withTiming(0.8, recoil),
            withTiming(-0.3, rebound),
            withSpring(0, spLively)
          );
          headYawReact.value = withSequence(
            withTiming(-0.18, impact),
            withTiming(-0.3, recoil),
            withTiming(-0.1, rebound),
            withSpring(0, spLively)
          );
          headPitchReact.value = withSequence(
            withTiming(0.12, impact),
            withDelay(hitHold, withSpring(0, spLively))
          );
          bodyYawReact.value = withSequence(
            withTiming(-0.12, impact),
            withTiming(-0.22, recoil),
            withTiming(-0.08, rebound),
            withSpring(0, spLively)
          );
          // Defensive dual-arm belly/chest recoil clutch (ZERO frozen horizontal rod! Curls tight on impact, eases out asymmetrically on recovery!)
          const painTailSettle = { duration: scaleDur(300), easing: Easing.inOut(Easing.cubic) };
          armBackReactRot.value = withSequence(
            withTiming(16, impact),
            withTiming(22, recoil),
            withTiming(8, rebound),
            withTiming(2, painTailSettle),
            withSpring(0, spLively)
          );
          armBackReactTy.value = withSequence(
            withTiming(-0.4, impact),
            withTiming(-0.6, recoil),
            withTiming(0.1, rebound),
            withTiming(0.0, painTailSettle),
            withSpring(0, spLively)
          );
          forearmBackReactRot.value = withSequence(
            withTiming(-20, impact),
            withTiming(-26, recoil),
            withTiming(-10, rebound),
            withTiming(-2, painTailSettle),
            withSpring(0, spLively)
          );
          armFrontReactRot.value = withSequence(
            withTiming(-18, impact),
            withTiming(-26, recoil),
            withTiming(-10, rebound),
            withTiming(-2, painTailSettle),
            withSpring(0, spLively)
          );
          armFrontReactTy.value = withSequence(
            withTiming(-0.3, impact),
            withTiming(-0.5, recoil),
            withSpring(0, spLively)
          );
          forearmFrontReactRot.value = withSequence(
            withTiming(22, impact),
            withTiming(28, recoil),
            withTiming(8, rebound),
            withSpring(0, spLively)
          );
          // Grounded rear left foot stays firmly extruded below leaning flank (ZERO melted left foot on f35/f39!)
          legBackReactTy.value = withSequence(
            withTiming(1.5, impact),
            withTiming(1.8, recoil),
            withDelay(hitHold, withSpring(0, spLively))
          );
          legBackReactRot.value = withTiming(0, relax);
          legFrontReactTy.value = withSequence(
            withTiming(0.6, impact),
            withTiming(0.8, recoil),
            withDelay(hitHold, withSpring(0, spLively))
          );
          legFrontReactRot.value = withSequence(
            withTiming(-8, impact),
            withTiming(-14, recoil),
            withDelay(hitHold, withSpring(0, spLively))
          );
          hatReactTy.value = withDelay(
            scaleDur(36),
            withSequence(withTiming(-1.8, impact), withTiming(-2.2, recoil), withSpring(0, spLoose))
          );
          hatReactRot.value = withDelay(
            scaleDur(36),
            withSequence(withTiming(-6, impact), withTiming(-10, recoil), withSpring(0, spLoose))
          );
          // Omni-studied floppy downward gill/ear droop on comic ouch (`hurt/f012`!)
          earBackReactRot.value = withSequence(withTiming(-12, impact), withTiming(-16, recoil), withSpring(0, spLoose));
          earFrontReactRot.value = withSequence(withTiming(12, impact), withTiming(16, recoil), withSpring(0, spLoose));
          break;
        }

        case 'joy':
        case 'ecstatic':
        case 'dizzy_joy':
        case 'powerup':
        case 'entrance': {
          // Smooth 3-frame cushioned anticipation -> jubilant overhead arc cheer -> soft curved follow-through landing (ZERO T-pose sticks!)
          setActivePawL('wave');
          setActivePawR('wave');
          // Luminous golden celebratory sparkles read crisply on cream studio backdrop (ZERO faint low-contrast cream arcs!)
          fireVfx(VFX_CODE.sparkle_burst, 0, 0.78);
          const big =
            reaction.type === 'ecstatic' ||
            reaction.type === 'dizzy_joy' ||
            reaction.type === 'powerup';
          const wind = { duration: scaleDur(185), easing: Easing.inOut(Easing.cubic) };
          const rise = { duration: scaleDur(345), easing: Easing.inOut(Easing.cubic) };
          const apexHold = scaleDur(135);
          const fall = { duration: scaleDur(215), easing: Easing.inOut(Easing.cubic) };
          const lift = big ? 3.8 : Math.min(3.5, 3.2 + 0.3 * intensity);

          hipsReactScaleY.value = withSequence(
            withTiming(0.93, wind),
            withTiming(big ? 1.05 : 1.04, rise),
            withDelay(apexHold, withTiming(0.94, fall)),
            withSpring(1, spLively)
          );
          hipsReactTy.value = withSequence(
            withTiming(1.2, wind),
            withTiming(-lift, rise),
            withDelay(apexHold, withTiming(0.4, fall)),
            withSpring(0, spLively)
          );
          torsoReactRot.value = withSequence(
            withTiming(-5 * rotBoost, wind),
            withTiming(6.5 * rotBoost, rise),
            withDelay(apexHold, withTiming(-2.5 * rotBoost, fall)),
            withSpring(0, spLively)
          );
          const joySettle = { duration: scaleDur(300), easing: Easing.inOut(Easing.cubic) };
          headReactRot.value = withSequence(
            withTiming(-2.4 * rotBoost, wind),
            withTiming(3.2 * rotBoost, rise),
            withDelay(apexHold, withTiming(1.8 * rotBoost, fall)),
            withTiming(0.8 * rotBoost, joySettle),
            withSpring(0, spLively)
          );
          headPitchReact.value = withSequence(
            withTiming(0.14, wind),
            withTiming(-0.14, rise),
            withDelay(apexHold, withTiming(0.06, fall)),
            withSpring(0, spLively)
          );
          // Exuberant ASYMMETRIC Omni-studied joyful cheer hop: L pops up 115ms ahead (gill-cleared!) while R trails playfully (breaks L/R twinning!)
          armBackReactRot.value = withSequence(
            withTiming(30, wind),
            withTiming(68, rise),
            withDelay(apexHold, withTiming(18, fall)),
            withSpring(0, spPlayful)
          );
          armBackReactTy.value = withSequence(
            withTiming(0.2, wind),
            withTiming(-0.7, rise),
            withDelay(apexHold, withTiming(0.2, fall)),
            withSpring(0, spPlayful)
          );
          forearmBackReactRot.value = withSequence(
            withTiming(22, wind),
            withTiming(78, rise),
            withDelay(apexHold, withTiming(-4, fall)),
            withSpring(0, spPlayful)
          );
          armFrontReactRot.value = withDelay(
            scaleDur(115),
            withSequence(
              withTiming(-14, wind),
              withTiming(-96, rise),
              withDelay(apexHold + scaleDur(55), withTiming(-26, fall)),
              withTiming(-14, joySettle),
              withSpring(0, spPlayful)
            )
          );
          armFrontReactTy.value = withDelay(
            scaleDur(115),
            withSequence(
              withTiming(0.2, wind),
              withTiming(-1.2, rise),
              withDelay(apexHold + scaleDur(55), withTiming(0.0, fall)),
              withSpring(0, spPlayful)
            )
          );
          forearmFrontReactRot.value = withDelay(
            scaleDur(115),
            withSequence(
              withTiming(8, wind),
              withTiming(-124, rise),
              withDelay(apexHold + scaleDur(45), withTiming(-16, fall)),
              withTiming(-8, joySettle),
              withSpring(0, spPlayful)
            )
          );
          // Playful kicking airborne feet echoing Omni `cheer_v2/f024` (asymmetric kick breaks mirror symmetry!)
          legBackReactTy.value = withSequence(withTiming(0, wind), withTiming(1.8, rise), withDelay(apexHold, withTiming(0, fall)));
          legFrontReactTy.value = withSequence(withTiming(0, wind), withTiming(1.2, rise), withDelay(apexHold, withTiming(0, fall)));
          legBackReactRot.value = withSequence(withTiming(0, wind), withTiming(22, rise), withDelay(apexHold, withTiming(0, fall)));
          legFrontReactRot.value = withSequence(withTiming(0, wind), withTiming(-14, rise), withDelay(apexHold, withTiming(0, fall)));
          hatReactTy.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(-2.0, rise), withTiming(0.8, fall), withSpring(0, spLoose))
          );
          capeReactRot.value = withDelay(
            scaleDur(OVERLAP.secondaryMs),
            withSequence(withTiming(12, rise), withSpring(0, spLoose))
          );
          tailReactRot.value = withSequence(
            withTiming(22, rise),
            withTiming(-14, { duration: scaleDur(MS.feedback), easing: EASE.ui }),
            withSpring(0, spLoose)
          );
          break;
        }

        case 'heal':
        case 'pet': {
          setActivePawL('clap');
          setActivePawR('clap');
          fireVfx(VFX_CODE.heart_pop, 0, 0.65);
          const step = { duration: scaleDur(MS.feedback), easing: EASE.pop };
          hipsReactTy.value = withSequence(
            withTiming(2.0, { duration: scaleDur(CREATURE_FX.reliefDipMs), easing: EASE.enter }),
            withTiming(-4.5, { duration: scaleDur(CREATURE_FX.healRiseMs), easing: EASE.enterSoft }),
            withSpring(0, spLively)
          );
          hipsReactScaleY.value = withSequence(
            withTiming(0.88, step),
            withTiming(1.07, step),
            withSpring(1, spPlayful)
          );
          armBackReactRot.value = withSequence(withTiming(-42, step), withDelay(scaleDur(140), withSpring(0, spPlayful)));
          forearmBackReactRot.value = withSequence(withTiming(-56, step), withDelay(scaleDur(140), withSpring(0, spPlayful)));
          armFrontReactRot.value = withSequence(withTiming(42, step), withDelay(scaleDur(140), withSpring(0, spPlayful)));
          forearmFrontReactRot.value = withSequence(withTiming(56, step), withDelay(scaleDur(140), withSpring(0, spPlayful)));
          break;
        }

        case 'cool':
        case 'confident': {
          // 3/4 swagger turn + right paw reaches UP to tip shades down for a cheeky brow peek!
          setActivePawL('rest');
          setActivePawR('point');
          fireVfx(VFX_CODE.sparkle_burst, 1, 0.52);
          const step = { duration: scaleDur(140), easing: EASE.pop };
          headYawReact.value = withSequence(
            withTiming(-0.46, step),
            withDelay(scaleDur(280), withSpring(0, spLively))
          );
          bodyYawReact.value = withSequence(
            withTiming(-0.34, step),
            withDelay(scaleDur(280), withSpring(0, spLively))
          );
          eyewearPeekReact.value = withSequence(
            withTiming(1.0, step),
            withDelay(scaleDur(260), withSpring(0, spLively))
          );
          armFrontReactRot.value = withSequence(
            withTiming(-118, step),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          armFrontReactTy.value = withSequence(
            withTiming(-8, step),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          forearmFrontReactRot.value = withSequence(
            withTiming(-96, step),
            withDelay(scaleDur(260), withSpring(0, spPlayful))
          );
          hipsReactScaleY.value = withSequence(withTiming(0.93, step), withTiming(1.05, step), withSpring(1, spPlayful));
          break;
        }

        case 'relief':
        case 'hint':
        case 'silly': {
          setActivePawL('rest');
          setActivePawR(reaction.type === 'hint' ? 'point' : 'wave');
          if (reaction.type === 'hint') fireVfx(VFX_CODE.sparkle_burst, 1, 0.48);
          const step = { duration: scaleDur(MS.feedback), easing: EASE.pop };
          hipsReactScaleY.value = withSequence(withTiming(0.93, step), withTiming(1.06, step), withSpring(1, spPlayful));
          headReactRot.value = withSequence(withTiming(9, step), withDelay(scaleDur(MS.quick), withSpring(0, spLively)));
          headYawReact.value = withSequence(withTiming(0.32, step), withDelay(scaleDur(MS.quick), withSpring(0, spLively)));
          armFrontReactRot.value = withSequence(withTiming(-110, step), withDelay(scaleDur(220), withSpring(0, spPlayful)));
          armFrontReactTy.value = withSequence(withTiming(-6, step), withDelay(scaleDur(220), withSpring(0, spPlayful)));
          forearmFrontReactRot.value = withSequence(withTiming(28, step), withDelay(scaleDur(220), withSpring(0, spPlayful)));
          tailReactRot.value = withSequence(withTiming(16, step), withTiming(-14, step), withSpring(0, spLoose));
          break;
        }
      }
    }, [
      reaction,
      animate,
      quiet,
      reducedMotion,
      safeTimeScale,
      character.massClass,
      isCompact,
      streak,
      vfxBuf,
      frameTick,
      hipsReactTx,
      hipsReactTy,
      hipsReactRot,
      hipsReactScaleY,
      torsoReactRot,
      headReactRot,
      headReactTy,
      armFrontReactRot,
      armFrontReactTy,
      armFrontReactReach,
      armBackReactRot,
      armBackReactTy,
      forearmFrontReactRot,
      forearmBackReactRot,
      legBackReactTy,
      legBackReactRot,
      legFrontReactTy,
      legFrontReactRot,
      hatReactTy,
      hatReactRot,
      earBackReactRot,
      earFrontReactRot,
      tailReactRot,
      neckReactRot,
      capeReactRot,
      headYawReact,
      headPitchReact,
      bodyYawReact,
      eyewearPeekReact,
      setActiveReaction,
      setActivePawL,
      setActivePawR,
    ]);

    // Strict background / reducedMotion animation cleanup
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
        cancelAnimation(armFrontReactTy);
        cancelAnimation(armFrontReactReach);
        cancelAnimation(armBackReactRot);
        cancelAnimation(armBackReactTy);
        cancelAnimation(forearmFrontReactRot);
        cancelAnimation(forearmBackReactRot);
        cancelAnimation(legBackReactTy);
        cancelAnimation(legBackReactRot);
        cancelAnimation(legFrontReactTy);
        cancelAnimation(legFrontReactRot);
        cancelAnimation(hatReactTy);
        cancelAnimation(hatReactRot);
        cancelAnimation(earBackReactRot);
        cancelAnimation(earFrontReactRot);
        cancelAnimation(tailReactRot);
        cancelAnimation(neckReactRot);
        cancelAnimation(capeReactRot);
        cancelAnimation(headYawReact);
        cancelAnimation(headPitchReact);
        cancelAnimation(bodyYawReact);
        cancelAnimation(eyewearPeekReact);
        hipsReactTx.value = 0;
        hipsReactTy.value = 0;
        hipsReactRot.value = 0;
        hipsReactScaleY.value = 1;
        torsoReactRot.value = 0;
        headReactRot.value = 0;
        headReactTy.value = 0;
        armFrontReactRot.value = 0;
        armFrontReactTy.value = 0;
        armFrontReactReach.value = 1;
        armBackReactRot.value = 0;
        armBackReactTy.value = 0;
        forearmFrontReactRot.value = 0;
        forearmBackReactRot.value = 0;
        legBackReactTy.value = 0;
        legBackReactRot.value = 0;
        legFrontReactTy.value = 0;
        legFrontReactRot.value = 0;
        hatReactTy.value = 0;
        hatReactRot.value = 0;
        earBackReactRot.value = 0;
        earFrontReactRot.value = 0;
        tailReactRot.value = 0;
        neckReactRot.value = 0;
        capeReactRot.value = 0;
        headYawReact.value = 0;
        headPitchReact.value = 0;
        bodyYawReact.value = 0;
        eyewearPeekReact.value = 0;
      }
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
      armFrontReactTy,
      armFrontReactReach,
      armBackReactRot,
      armBackReactTy,
      forearmFrontReactRot,
      forearmBackReactRot,
      legBackReactTy,
      legBackReactRot,
      legFrontReactTy,
      legFrontReactRot,
      hatReactTy,
      hatReactRot,
      earBackReactRot,
      earFrontReactRot,
      tailReactRot,
      neckReactRot,
      capeReactRot,
      headYawReact,
      headPitchReact,
      bodyYawReact,
      eyewearPeekReact,
      setActiveReaction,
      setActivePawL,
      setActivePawR,
    ]);

    // Clear reaction timer ONLY on unmount (not when `appActive`/`reducedMotion` toggles)
    // so an in-flight reaction expression never becomes permanently stranded.
    useEffect(() => {
      return () => {
        if (reactionTimerRef.current) {
          clearTimeout(reactionTimerRef.current);
          reactionTimerRef.current = null;
        }
      };
    }, []);

    const compiledEmote = useMemo(() => compileEmoteForWorklet(emote), [emote]);
    const compiledEmoteSV = useSharedValue<CompiledEmote | null>(compiledEmote);
    const emoteElapsedMsSV = useSharedValue<number>(0);

    const prevEmoteRef = useRef<EmoteDef | null | undefined>(emote);
    const prevEmotePlayIdRef = useRef<number>(emotePlayId);
    useEffect(() => {
      compiledEmoteSV.value = compiledEmote;
      emoteElapsedMsSV.value = 0;
      simBuf.value[41] = -1;
      const emoteChanged =
        prevEmoteRef.current !== emote || prevEmotePlayIdRef.current !== emotePlayId;
      prevEmoteRef.current = emote;
      prevEmotePlayIdRef.current = emotePlayId;
      // Only reset emote emotion/paws when an emote is active or transitioning off an emote —
      // never overwrite a mount-time reaction's paw gesture when `emote` is absent.
      if (emote || emoteChanged) {
        setEmoteEmotion(getInitialEmoteEmotion(emote));
        setActivePawL(getInitialEmotePaw(emote, 'pawL'));
        setActivePawR(getInitialEmotePaw(emote, 'pawR'));
      }
    }, [
      compiledEmote,
      emote,
      emotePlayId,
      compiledEmoteSV,
      emoteElapsedMsSV,
      simBuf,
      setActivePawL,
      setActivePawR,
    ]);

    // Sync discrete emote emotion & Klei paw-gesture swaps (scaled cleanly by safeTimeScale!)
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
        for (let i = 0; i < emote.keyframes.length; i++) {
          const kf = emote.keyframes[i];
          if (!kf.emotion && !kf.pawL && !kf.pawR) continue;
          const delayMs = Math.round((kf.t * emote.durationMs) / safeTimeScale);
          if (delayMs > 0) {
            timers.push(
              setTimeout(() => {
                if (cancelled) return;
                if (kf.emotion) setEmoteEmotion(kf.emotion);
                if (kf.pawL) setActivePawL(kf.pawL);
                if (kf.pawR) setActivePawR(kf.pawR);
              }, delayMs)
            );
          }
        }
        if (emote.loop) {
          timers.push(setTimeout(() => schedulePass(false), scaledDurationMs));
        }
      };

      schedulePass(true);
      return () => {
        cancelled = true;
        for (const t of timers) clearTimeout(t);
      };
    }, [emote, emotePlayId, shouldRunLiveLoop, safeTimeScale, setActivePawL, setActivePawR]);

    const breathHz = (1000 / Math.max(800, character.motion.breathCycleMs)) * personality.tempoScale;
    const tailHz = (1000 / Math.max(500, character.motion.tailCycleMs)) * personality.tempoScale;
    const breathAmp =
      Math.min(IDLE_LOOP.creatureBreathMax, character.motion.breathIntensity) *
      personality.squashElasticity;
    const earAmp = character.motion.earSwayDeg;
    const tailAmp = character.motion.tailWagDeg;
    const tiltAmp = character.motion.idleTiltDeg;
    const additiveTilt = personality.defaultAdditiveTilt;

    const biasHeadRot = emotionMeta.poseBias?.headTiltDeg ?? 0;
    const biasTorsoRot = emotionMeta.poseBias?.torsoTiltDeg ?? 0;
    const biasEarRot = emotionMeta.poseBias?.earTiltDeg ?? 0;
    const biasSquashY = emotionMeta.poseBias?.squashY ?? 1;
    const biasArmLRot = emotionMeta.poseBias?.armLRotDeg ?? 0;
    const biasForeLRot = emotionMeta.poseBias?.foreLRotDeg ?? 0;
    const biasArmRRot = emotionMeta.poseBias?.armRRotDeg ?? 0;
    const biasForeRRot = emotionMeta.poseBias?.foreRRotDeg ?? 0;

    // External gaze prop captured cleanly for the worklet
    const hasExternalGaze = gazeOffset !== undefined;
    const extGazeX = gazeOffset?.x ?? 0;
    const extGazeY = gazeOffset?.y ?? 0;
    const hasBlinkOverride = blinkStageOverride !== undefined;
    const blinkOverrideVal = blinkStageOverride === 2 ? 1 : blinkStageOverride === 1 ? 0.52 : 0;

    // Emotion-driven automatic facial energy code (0 calm, 1 joy/laugh, 2 shock/pain/urgent, 3 cool/smug, 4 sleepy)
    const emotionFaceMode =
      resolvedEmotion === 'ecstatic_joy' ||
      resolvedEmotion === 'victory_proud' ||
      resolvedEmotion === 'powerup_hype' ||
      resolvedEmotion === 'fired_up'
        ? 1
        : resolvedEmotion === 'pain_wince' ||
            resolvedEmotion === 'urgent_sweat' ||
            resolvedEmotion === 'mistake_oops'
          ? 2
          : resolvedEmotion === 'cool_shades' ||
              resolvedEmotion === 'confident' ||
              resolvedEmotion === 'counter_parry'
            ? 3
            : resolvedEmotion === 'sleepy_doze' || resolvedEmotion === 'defeat_slump'
              ? 4
              : 0;

    const moodRateMult =
      mood === 'victory' || mood === 'urgent'
        ? 1.55
        : mood === 'anticipation'
          ? 1.35
          : mood === 'streak'
            ? 1.25
            : mood === 'sleepy' || mood === 'defeat'
              ? 0.58
              : 1.0;

    // Sync static scrub / paused posture cleanly when live loop is paused
    useEffect(() => {
      if (shouldRunLiveLoop) return;
      if (scrubSample) {
        const nextFace = makeNeutralFaceBuffer();
        const theta = scrubSample.volumetric.headYaw * (Math.PI / 2);
        const ySin = Math.sin(theta);
        const yCos = Math.cos(theta);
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
        volBuf.value = [
          ySin,
          yCos,
          scrubSample.volumetric.headPitch,
          scrubSample.volumetric.bodyYaw,
          yCos < -0.18 ? 1 : 0,
          scrubSample.face.eyewearPeek,
          0,
          1,
        ];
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
      boneBuf.value = nextBuf;
      const nextFace = makeNeutralFaceBuffer();
      nextFace[FACE_BUF.blinkL] = hasBlinkOverride ? blinkOverrideVal : 0;
      nextFace[FACE_BUF.blinkR] = hasBlinkOverride ? blinkOverrideVal : 0;
      nextFace[FACE_BUF.gazeX] = hasExternalGaze ? extGazeX : 0;
      nextFace[FACE_BUF.gazeY] = hasExternalGaze ? extGazeY : 0;
      faceBuf.value = nextFace;
      volBuf.value = [0, 1, 0, 0, 0, 0, 0, 1];
      pinBuf.value = [1, 1];
      frameTick.value = (frameTick.value + 1) % 1000000;
    }, [
      shouldRunLiveLoop,
      scrubSample,
      silhouette,
      quiet,
      biasSquashY,
      biasTorsoRot,
      biasHeadRot,
      biasEarRot,
      hasBlinkOverride,
      blinkOverrideVal,
      hasExternalGaze,
      extGazeX,
      extGazeY,
      boneBuf,
      faceBuf,
      volBuf,
      pinBuf,
      frameTick,
    ]);

    /* -------------------------------------------------------------------- */
    /* SINGLE UI-THREAD 12 FPS STEPPED POSE / 60 FPS VFX LOOP (0 Allocs!)   */
    /* -------------------------------------------------------------------- */
    useGuardedFrameCallback(
      (frameInfo) => {
        'worklet';
        const dtMs = frameInfo.timeSincePreviousFrame;
        if (dtMs === null || dtMs <= 0) return;
        const clampedMs = (dtMs > 50 ? 50 : dtMs) * safeTimeScale;
        const rawDt = clampedMs / 1000;

        const sim = simBuf.value;

        // Step BOTH concurrent VFX channels at snappy 60 FPS (Slot A [0..5]: ground dust_puff, Slot B [6..11]: air VFX)
        const vfx = vfxBuf.value;
        let vfxActive = false;
        if (vfx[0] > 0 && vfx[1] < 1) {
          vfxActive = true;
          const nextE = vfx[4] + rawDt;
          vfx[4] = nextE;
          const dur = vfx[3] > 0.05 ? vfx[3] : 0.48;
          const p = nextE / dur;
          vfx[1] = p >= 1 ? 1 : p;
          if (p >= 1) vfx[0] = 0;
        }
        if (vfx[6] > 0 && vfx[7] < 1) {
          vfxActive = true;
          const nextE = vfx[10] + rawDt;
          vfx[10] = nextE;
          const dur = vfx[9] > 0.05 ? vfx[9] : 0.68;
          const p = nextE / dur;
          vfx[7] = p >= 1 ? 1 : p;
          if (p >= 1) vfx[6] = 0;
        }

        // Advance continuous master clock & emote clock, then quantize character pose updates to 12 FPS
        const rawElapsedSec = (sim[3] + rawDt) % 10000;
        sim[3] = rawElapsedSec;

        const em = compiledEmoteSV.value;
        let emNextMs = 0;
        let hasEmote = false;
        if (em !== null) {
          hasEmote = true;
          emNextMs = emoteElapsedMsSV.value + clampedMs;
          if (em.loop) {
            emNextMs = emNextMs % em.durationMs;
          } else if (emNextMs > em.durationMs) {
            emNextMs = em.durationMs;
          }
          emoteElapsedMsSV.value = emNextMs;
        }

        sim[64] += rawDt;
        const currStepIdx = Math.floor(rawElapsedSec * RIG_STEP_FPS);
        const shouldStepPose =
          sim[4] < 0.5 || currStepIdx !== sim[65] || sim[64] >= RIG_STEP_SEC;
        if (!shouldStepPose) {
          if (vfxActive) {
            frameTick.value = (frameTick.value + 1) % 1000000;
          }
          return;
        }

        const dt = sim[4] < 0.5 ? rawDt : sim[64] > 0.1 ? 0.1 : sim[64];
        sim[64] = 0;
        sim[65] = currStepIdx;
        const elapsedSec = Math.floor(rawElapsedSec * RIG_STEP_FPS) * RIG_STEP_SEC;

        const bPhase = (sim[0] + TAU * breathHz * moodRateMult * dt) % TAU;
        const wPhase = (sim[1] + TAU * tailHz * moodRateMult * dt) % TAU;
        const sPhase = (sim[2] + TAU * breathHz * IDLE_LOOP.goldenSwayRatio * moodRateMult * dt) % TAU;
        sim[0] = bPhase;
        sim[1] = wPhase;
        sim[2] = sPhase;

        // Quantize compiled emote playback time to 12 FPS & detect keyframe VFX crossings
        let emT = 0;
        if (hasEmote && em !== null) {
          const steppedEmSec = Math.floor((emNextMs / 1000) * RIG_STEP_FPS) * RIG_STEP_SEC;
          const steppedEmMs = steppedEmSec * 1000;
          emT = em.loop
            ? (((steppedEmMs % em.durationMs) + em.durationMs) % em.durationMs) / em.durationMs
            : Math.min(1, steppedEmMs / em.durationMs);

          const prevT = sim[41];
          const wrapped = prevT > emT + 0.2;
          for (let i = 0; i < em.vfxTimes.length; i++) {
            const vt = em.vfxTimes[i];
            const crossed =
              prevT < 0
                ? vt <= emT + 0.002
                : wrapped
                  ? vt <= emT + 0.002 || vt > prevT
                  : vt > prevT && vt <= emT + 0.002;
            if (crossed) {
              const kind = em.vfxKinds[i];
              const durSec =
                kind === 4 || kind === 5 || kind === 8
                  ? 0.68
                  : kind === 6
                    ? 0.48
                    : kind === 2 || kind === 7
                      ? 0.36
                      : 0.48;
              triggerWorkletVfx(vfx, kind, em.vfxSides[i], durSec);
            }
          }
          sim[41] = emT;
        }

        // Asymmetric organic breathing (35% inhale -> 10% hold -> 45% exhale -> 10% rest!)
        const bNorm = bPhase / TAU;
        let breathWave = 0;
        if (bNorm < 0.35) {
          const u = bNorm / 0.35;
          breathWave = -1 + 2 * (1 - (1 - u) * (1 - u));
        } else if (bNorm < 0.45) {
          breathWave = 1;
        } else if (bNorm < 0.9) {
          const u = (bNorm - 0.45) / 0.45;
          breathWave = 1 - 2 * (u * u * (3 - 2 * u));
        } else {
          breathWave = -1;
        }

        const swaySin = Math.sin(sPhase);
        const wagSin = Math.sin(wPhase);
        const headLagSin = Math.sin(bPhase - OVERLAP.headRad);
        const earLeftLagSin = Math.sin(bPhase - OVERLAP.leftAppendageRad);
        const earRightLagSin = Math.sin(bPhase - OVERLAP.rightAppendageRad);
        const capeLagSin = Math.sin(sPhase - OVERLAP.cloakTipRad);

        // ---- Duolingo 6x6 Combinatorial Idle Scheduler (runs when !hasEmote && !quiet) ----
        let idleHeadYaw = 0;
        let idleHeadPitch = 0;
        let idleBodyYaw = 0;
        let idleHeadRot = 0;
        let idleGazeX = 0;
        let idleGazeY = 0;
        let idlePupil = 1;
        let idleBrowLTy = 0;
        let idleBrowLRot = 0;
        let idleBrowRTy = 0;
        let idleBrowRRot = 0;
        let idleMouthOpen = 0;
        let idleMouthWidth = 1;
        let idleCheekLift = 0;
        let idleBlinkForce = 0;

        let idleBodyTx = 0;
        let idleBodyTy = 0;
        let idleBodyRot = 0;
        let idleBodySy = 1;
        let idleArmLRot = 0;
        let idleForeLRot = 0;
        let idleArmRRot = 0;
        let idleForeRRot = 0;
        let idleLegLTy = 0;
        let idleLegLRot = 0;
        let idleLegRTy = 0;
        let idleLegRRot = 0;
        let idleEarLBonus = 0;
        let idleEarRBonus = 0;

        if (!hasEmote && !quiet) {
          // 1. Autonomous 1-2f micro-saccades every 1.3-2.6s (eye-lead before head!)
          sim[34] -= dt;
          if (sim[34] <= 0) {
            sim[34] = 1.3 + nextWorkletUnit(sim) * 1.4;
            sim[35] = (nextWorkletUnit(sim) - 0.5) * 1.1;
            sim[36] = (nextWorkletUnit(sim) - 0.5) * 0.55;
          }

          // 2. Head Micro-Act (6 distinct modular behaviors)
          if (sim[27] > 0) {
            sim[27] -= dt;
            if (sim[27] <= 0) {
              sim[24] = Math.floor(nextWorkletUnit(sim) * 6) % 6;
              sim[25] = 0;
              sim[26] = 1.25 + nextWorkletUnit(sim) * 0.5;
              // Calm natural blink only occasionally on head turns (never nervous rapid blinking!)
              if (canCurrentStateBlink && (sim[24] === 0 || sim[24] === 3) && nextWorkletUnit(sim) < 0.45) {
                sim[33] = 0;
              }
            }
          } else {
            sim[25] += dt;
            const dur = sim[26] > 0.2 ? sim[26] : 1.3;
            const u = sim[25] / dur;
            if (u >= 1) {
              sim[27] = 1.45 + nextWorkletUnit(sim) * 1.5;
            } else {
              // Silky C1 sine envelope (ZERO abrupt ramp jumps or twitch snaps in idle!)
              const env = Math.sin(u * Math.PI);
              // Eye-lead envelope gently leads headYaw by ~2 frames
              const eyeLead = Math.sin(Math.min(1, u * 1.1) * Math.PI);
              const hKind = sim[24];
              if (hKind === 0) {
                // Curious Look-Right + Eye-Lead
                idleGazeX = 0.72 * eyeLead;
                idleHeadYaw = 0.32 * env;
                idleBodyYaw = 0.16 * env;
                idleHeadRot = 3.8 * env;
                idleEarRBonus = 8 * env;
              } else if (hKind === 1) {
                // Curious Look-Left + Ear Perk
                idleGazeX = -0.72 * eyeLead;
                idleHeadYaw = -0.32 * env;
                idleBodyYaw = -0.16 * env;
                idleHeadRot = -4.2 * env;
                idleBrowLTy = -1.2 * env;
                idleBrowLRot = -5 * env;
                idleEarLBonus = 10 * env;
              } else if (hKind === 2) {
                // Gentle Cozy Contented Hum + Soft Cheek Lift (NEVER crushes spiral eyes!)
                idleCheekLift = 1.4 * env;
                idleMouthWidth = 1 + 0.12 * env;
                idleHeadPitch = -0.1 * env;
                idleHeadRot = Math.sin(u * TAU) * 3.5 * env;
              } else if (hKind === 3) {
                // Warm Curious Tilt + Pupil Dilation
                idlePupil = 1 + 0.12 * env;
                idleHeadRot = 4.6 * env;
                idleCheekLift = 0.8 * env;
              } else if (hKind === 4) {
                // Alert Upward Glance
                idleGazeY = -0.65 * eyeLead;
                idleHeadPitch = -0.22 * env;
                idleEarLBonus = -8 * env;
                idleEarRBonus = 8 * env;
                idleHeadRot = Math.sin(u * TAU * 1.5) * 2.2 * env;
              } else {
                // Playful Contrapposto Side-Glance
                idleGazeX = 0.65 * eyeLead;
                idleHeadYaw = -0.24 * env;
                idleHeadRot = -3.4 * env;
                idleMouthWidth = 1 + 0.12 * env;
              }
            }
          }

          // 3. Body Micro-Act (6 distinct modular behaviors — 6x6 = 36 living combinations!)
          if (sim[31] > 0) {
            sim[31] -= dt;
            if (sim[31] <= 0) {
              sim[28] = Math.floor(nextWorkletUnit(sim) * 6) % 6;
              sim[29] = 0;
              sim[30] = speciesCode === 5 ? 1.45 + nextWorkletUnit(sim) * 0.55 : 1.15 + nextWorkletUnit(sim) * 0.5;
            }
          } else {
            sim[29] += dt;
            const dur = sim[30] > 0.2 ? sim[30] : 1.3;
            const u = sim[29] / dur;
            if (u >= 1) {
              sim[31] = speciesCode === 5 ? 0.95 + nextWorkletUnit(sim) * 1.15 : 1.2 + nextWorkletUnit(sim) * 1.5;
            } else {
              const env = Math.sin(u * Math.PI);
              const bKind = sim[28];
              if (speciesCode === 5) {
                // 100% C1-SMOOTH AXOLOTL AQUATIC-SPRITE LIVING IDLE (ZERO piecewise jumps, ZERO pancake crushes!)
                const smoothBell = env * env; // C1 smooth bell 0 -> 1 -> 0 with zero boundary slope!
                if (bKind === 0 || bKind === 3) {
                  // Beat A: Dreamy Buoyant Underwater Hover + Soft Curious Tilt + Gentle Gill Bloom!
                  idleBodyTy = -3.0 * smoothBell;
                  idleBodyTx = Math.sin(u * TAU) * 1.6 * env;
                  idleBodyRot = Math.sin(u * TAU) * 3.2 * env;
                  idleBodySy = 1 + 0.045 * smoothBell;
                  idleHeadRot = -Math.sin(u * TAU - 0.5) * 4.5 * env;
                  idleLegLTy = -1.2 * smoothBell;
                  idleLegRTy = -1.2 * smoothBell;
                  idleLegLRot = 9 * Math.sin(u * TAU) * smoothBell;
                  idleLegRRot = -9 * Math.sin(u * TAU) * smoothBell;
                  idleArmLRot = 18 * smoothBell;
                  idleArmRRot = -14 * smoothBell;
                  idleEarLBonus += 9 * smoothBell;
                  idleEarRBonus -= 9 * smoothBell;
                } else if (bKind === 1) {
                  // Beat B: Cozy Ref #08 Contented Wiggle & Gentle Tummy Sway!
                  const sway = Math.sin(u * TAU);
                  idleBodyRot = sway * 3.0 * env;
                  idleHeadRot = -sway * 4.2 * env;
                  idleBodySy = 1 + Math.sin(u * TAU * 2) * 0.025 * env;
                  idleArmLRot = 9 * env;
                  idleArmRRot = -9 * env;
                  idleCheekLift = Math.max(idleCheekLift, 1.3 * env);
                  idleMouthWidth = Math.max(idleMouthWidth, 1 + 0.1 * env);
                  idleEarLBonus += sway * 7 * env;
                  idleEarRBonus += sway * 7 * env;
                } else if (bKind === 2) {
                  // Beat C: Blooming Sakura Gill Stretch + Pearlescent Water Bubble Release!
                  idleBodySy = 1 + 0.05 * smoothBell;
                  idleBodyTy = -1.4 * smoothBell;
                  idleHeadPitch = Math.min(idleHeadPitch, -0.14 * smoothBell);
                  idleCheekLift = Math.max(idleCheekLift, 1.2 * smoothBell);
                  idleEarLBonus += 11 * smoothBell;
                  idleEarRBonus -= 11 * smoothBell;
                  idleArmLRot = 14 * smoothBell;
                  idleArmRRot = -14 * smoothBell;
                  if (u >= 0.28 && u < 0.36 && vfx[6] === 0) {
                    triggerWorkletVfx(vfx, VFX_CODE.bubble_float, sim[32] % 2 === 0 ? 1 : -1, 1.38);
                  }
                } else if (bKind === 4) {
                  // Beat D: Soft C1 Buoyant Mini-Bob (gentle plush stretch -> cushioned settle, ZERO discontinuous snap!)
                  const bobWave = Math.sin(u * TAU);
                  idleBodyTy = -2.4 * smoothBell;
                  idleBodySy = 1 + bobWave * 0.045 * env;
                  idleArmLRot = 18 * smoothBell;
                  idleArmRRot = -18 * smoothBell;
                  idleLegLTy = -1.4 * smoothBell;
                  idleLegRTy = -1.4 * smoothBell;
                }
                // bKind === 5: calm living underwater hold for Pixar pacing contrast!
              } else if (bKind === 0) {
                // Weight-Shift Step onto right foot + left foot tippy-tap!
                idleBodyTx = 2.4 * env;
                idleBodyRot = 3.2 * env;
                idleLegLTy = -2.8 * Math.sin(u * Math.PI * 2 > Math.PI ? 0 : u * Math.PI * 2);
                idleLegLRot = 12 * env;
                idleArmLRot = 24 * env;
              } else if (bKind === 1) {
                // Cozy Alternating Double Paw-Tap
                const tapL = Math.max(0, Math.sin(u * TAU * 2));
                const tapR = Math.max(0, -Math.sin(u * TAU * 2));
                idleArmLRot = 26 * tapL;
                idleForeLRot = -28 * tapL;
                idleArmRRot = -26 * tapR;
                idleForeRRot = 28 * tapR;
              } else if (bKind === 2) {
                // Deep Plush Belly Puff & Stretch (capped gently so torso breathes richly without rubber-tube distortion!)
                idleBodySy = 1 + 0.038 * env;
                idleArmLRot = 36 * env;
                idleArmRRot = -36 * env;
                idleForeLRot = -16 * env;
                idleForeRRot = 16 * env;
              } else if (bKind === 3) {
                // Amplified Species Signature Quirk Beat
                if (speciesCode === 1) {
                  // Fox rapid alert ear flick!
                  const flick = u < 0.35 ? (u / 0.35) * 24 : u < 0.68 ? 24 - ((u - 0.35) / 0.33) * 34 : -10 * (1 - (u - 0.68) / 0.32);
                  idleEarRBonus += flick;
                } else if (speciesCode === 3) {
                  // Penguin cozy graceful flap-waddle (smooth single-cycle sway -> ZERO idle L1 jitter pops!)
                  idleArmLRot = 22 * env;
                  idleArmRRot = -22 * env;
                  idleBodyRot = Math.sin(u * TAU) * 3.8 * env;
                } else if (speciesCode === 4) {
                  // Corgi eager C∞-smooth happy bounce (sin² eliminates sharp Math.abs zero-crossing cusp pops!)
                  const sHop = Math.sin(u * Math.PI);
                  const hop = sHop * sHop;
                  idleBodyTy = -2.4 * hop;
                  idleBodySy = 1 + (hop - 0.35) * 0.065;
                } else if (speciesCode === 2) {
                  // Panda cozy belly-rock + ear bounce!
                  idleBodyRot = Math.sin(u * TAU) * 5.2;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 11;
                  idleEarRBonus -= Math.sin(u * TAU * 2 + 0.9) * 11;
                } else if (speciesCode === 5) {
                  // Axolotl buoyant float-spin wiggle!
                  idleBodyTy = -3.2 * env;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 14;
                  idleEarRBonus -= Math.sin(u * TAU * 2 - 1.1) * 14;
                } else if (speciesCode === 6) {
                  // Cairn Turtle zen stone-cairn hunker & calm settle!
                  idleBodySy = 1 - 0.09 * env;
                  idleBodyTy = 1.6 * env;
                  idleHeadPitch = 0.22 * env;
                  idleArmLRot = -14 * env;
                  idleArmRRot = 14 * env;
                } else if (speciesCode === 7) {
                  // Ember Tiger proud chest puff, ear perk & prowling stretch!
                  idleBodySy = 1 + 0.06 * env;
                  idleHeadPitch = -0.18 * env;
                  idleMouthOpen = Math.max(0, Math.sin(u * Math.PI) * 0.42);
                  idleArmLRot = 24 * env;
                  idleArmRRot = -24 * env;
                  idleEarLBonus -= 8 * env;
                  idleEarRBonus += 8 * env;
                } else if (speciesCode === 8) {
                  // Plump Pig joyful piggy bounce & floppy-ear wiggle!
                  const sHop = Math.sin(u * Math.PI);
                  const hop = sHop * sHop;
                  idleBodyTy = -2.2 * hop;
                  idleBodySy = 1 + (hop - 0.35) * 0.1;
                  idleCheekLift = 1.4 * env;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 14 * env;
                  idleEarRBonus -= Math.sin(u * TAU * 2 + 0.6) * 14 * env;
                } else if (speciesCode === 9) {
                  // Bandit Raccoon sneaky heist glance & mischievous paw-rub!
                  idleHeadYaw = Math.sin(u * TAU) * 0.34;
                  idleArmLRot = -22 * env;
                  idleForeLRot = 24 * Math.sin(u * TAU * 2) * env;
                  idleArmRRot = 22 * env;
                  idleForeRRot = -24 * Math.sin(u * TAU * 2) * env;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 14;
                } else if (speciesCode === 10) {
                  // Crafty Platypus playful flipper paddle & curious head-tilt!
                  const wL = Math.sin(u * TAU * 2);
                  const wR = Math.sin(u * TAU * 2 - 1.1);
                  idleArmLRot = 28 * wL * env;
                  idleForeLRot = -20 * wR * env;
                  idleArmRRot = -28 * wR * env;
                  idleForeRRot = 20 * wL * env;
                  idleHeadRot = Math.sin(u * TAU) * 5.2 * env;
                } else if (speciesCode === 11) {
                  // Chill Capybara grounded serene deep breath & peaceful tiny-ear wiggle!
                  idleBodySy = 1 + 0.045 * env;
                  idleBodyRot = Math.sin(u * TAU) * 2.2 * env;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 8 * env;
                  idleEarRBonus -= Math.sin(u * TAU * 2 + 0.5) * 8 * env;
                } else if (speciesCode === 12) {
                  // Sleepy Sloth cozy drowsy nod & slow comfy sway!
                  idleBodySy = 1 - 0.04 * env;
                  idleHeadPitch = 0.24 * env;
                  idleHeadRot = Math.sin(u * TAU) * 4.2 * env;
                  idleBodyRot = Math.sin(u * TAU) * 2.0 * env;
                } else if (speciesCode === 13) {
                  // March Hare 4/4 beat-pocket bounce & tall-ear conductor bob!
                  const beat = Math.abs(Math.sin(u * TAU * 1.5));
                  idleBodyTy = -3.2 * beat;
                  idleBodySy = 1 + (beat - 0.35) * 0.09;
                  idleEarLBonus += Math.sin(u * TAU * 3) * 16 * env;
                  idleEarRBonus -= Math.sin(u * TAU * 3 + 0.7) * 16 * env;
                  idleLegLTy = -2.2 * Math.max(0, Math.sin(u * TAU * 1.5));
                  idleLegRTy = -2.2 * Math.max(0, -Math.sin(u * TAU * 1.5));
                } else if (speciesCode === 14) {
                  // Monkey cheeky canopy mini-hop, bouncy head-bob, playful cupped-ear wiggle & arm swing!
                  const sHop = Math.sin(u * Math.PI);
                  const hop = sHop * sHop;
                  idleBodyTy = -2.6 * hop;
                  idleBodySy = 1 + (hop - 0.35) * 0.08;
                  idleHeadRot = Math.sin(u * TAU) * 5.8 * env;
                  idleArmLRot = 26 * Math.sin(u * TAU * 1.5) * env;
                  idleArmRRot = -26 * Math.sin(u * TAU * 1.5 - 0.8) * env;
                  idleEarLBonus += Math.sin(u * TAU * 2) * 12 * env;
                  idleEarRBonus -= Math.sin(u * TAU * 2 + 0.6) * 12 * env;
                } else {
                  // Tabby crisp ear twitch + happy stretch!
                  idleEarLBonus += Math.sin(u * TAU * 2) * 18 * (u < 0.5 ? 1 : 0);
                  idleBodySy = 1 + 0.06 * env;
                }
              } else if (bKind === 4) {
                // C1-Smooth Mini Happy Hop with Cushioned Squash & Lift (zero piecewise discontinuities!)
                const bell = env * env;
                const hopLift = Math.sin(u * Math.PI) * bell;
                idleBodyTy = -2.8 * hopLift;
                idleBodySy = 1 - 0.05 * Math.sin(u * TAU * 1.0) * env;
                idleArmLRot = 42 * hopLift;
                idleForeLRot = 52 * hopLift;
                idleArmRRot = -42 * hopLift;
                idleForeRRot = -52 * hopLift;
              }
              // bKind === 5: pure calm settled breathing hold for crisp timing contrast!
            }
          }
        }

        // ---- Crisp 2-3 Frame Cartoon Blink Curve (40ms close -> 65ms hold -> 65ms open!) ----
        let autoBlinkL = 0;
        let autoBlinkR = 0;
        if (sim[33] >= 0) {
          sim[33] += dt;
          const bt = sim[33];
          const evalBlink = (tSec: number): number => {
            if (tSec <= 0) return 0;
            if (tSec < 0.04) return tSec / 0.04;
            if (tSec < 0.105) return 1;
            if (tSec < 0.17) {
              const u = (tSec - 0.105) / 0.065;
              return (1 - u) * (1 - u);
            }
            return 0;
          };
          autoBlinkL = evalBlink(bt);
          autoBlinkR = autoBlinkL; // clean synchronous blink across both eyes (zero single-eye squash glitch!)
          if (bt >= 0.19) {
            if (sim[43] === 1) {
              sim[43] = 0;
              sim[33] = -0.08; // brief 80ms gap before second blink!
            } else {
              sim[33] = -2.8 - nextWorkletUnit(sim) * 1.4; // calm natural 2.8-4.2s inter-blink interval!
            }
          }
        } else if (sim[33] > -8 && sim[33] < 0) {
          if (!hasEmote && canCurrentStateBlink && !quiet) {
            sim[33] += dt;
            if (sim[33] >= 0) sim[33] = 0;
          }
        }

        // ---- Update 16-Bone Buffer in place ----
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

          const idleScale = hasEmote ? 0.18 : 1;

          // 0: hips (grounded plush mochi breath + combinatorial body micro-act)
          const breathSy = (1 + breathWave * breathAmp * idleScale) * idleBodySy;
          buf[0] += (swaySin * 0.85 + idleBodyTx) * idleScale;
          buf[1] += (Math.abs(swaySin) * 0.45 + breathWave * 0.35 + idleBodyTy) * idleScale;
          buf[2] += idleBodyRot * idleScale;
          buf[3] *= 1 / breathSy;
          buf[4] *= breathSy * (hasEmote ? 1 : biasSquashY);

          // 1: torso (gentle rock + emotion posture bias)
          buf[7] += (swaySin * (tiltAmp * 0.75) + idleBodyRot * 0.5) * idleScale + (hasEmote ? 0 : biasTorsoRot);

          // 2: head (overlapping follow-through lag + Disney Solid Drawing skull-volume preservation against torso/emote stretch!)
          const headSquashY = 1 + Math.sin(bPhase - 0.68) * 0.014 * idleScale;
          const skullPreserve = hasEmote
            ? Math.pow(Math.max(0.88, Math.min(1.14, buf[4])), -0.45)
            : Math.pow(breathSy, -0.68);
          buf[11] += headLagSin * 0.55 * idleScale;
          buf[12] +=
            (headLagSin * (tiltAmp * 0.9) + idleHeadRot + additiveTilt) * idleScale +
            (hasEmote ? 0 : biasHeadRot);
          buf[13] *= (1 / headSquashY) / skullPreserve;
          buf[14] *= headSquashY * skullPreserve;

          // 3 & 4: armBack -> forearmBack (viewer LEFT) — organic asymmetric 1.25 rad phase offset & subtle natural rest offset (ZERO robotic L/R twinning!)
          const armSwayL = Math.sin(sPhase);
          const armSwayR = Math.sin(sPhase - 1.25);
          buf[16] += Math.sin(sPhase - 0.3) * 0.42 * idleScale;
          buf[17] += (3.5 + armSwayL * 5.2 + idleArmLRot) * idleScale + (hasEmote ? 0 : biasArmLRot);
          buf[22] += (Math.sin(sPhase - 0.45) * 3.6 + idleForeLRot) * idleScale + (hasEmote ? 0 : biasForeLRot);

          // 5 & 6: armFront -> forearmFront (viewer RIGHT)
          buf[26] += Math.sin(sPhase - 1.55) * 0.42 * idleScale;
          buf[27] += (-1.5 - armSwayR * 4.4 + idleArmRRot) * idleScale + (hasEmote ? 0 : biasArmRRot);
          buf[32] += (-Math.sin(sPhase - 1.7) * 3.2 + idleForeRRot) * idleScale + (hasEmote ? 0 : biasForeRRot);

          // 7 & 8: legBack & legFront (viewer LEFT & RIGHT feet)
          buf[36] += idleLegLTy * idleScale;
          buf[37] += idleLegLRot * idleScale;
          buf[41] += idleLegRTy * idleScale;
          buf[42] += idleLegRRot * idleScale;

          // 9: tail (rhythmic species wag)
          buf[47] += wagSin * tailAmp * idleScale;

          // 10 & 11: earBack & earFront (asymmetric lag + micro-act ear perks!)
          buf[52] += (earLeftLagSin * earAmp + idleEarLBonus) * idleScale + (hasEmote ? 0 : biasEarRot);
          buf[57] += (-earRightLagSin * (earAmp * 0.9) + idleEarRBonus) * idleScale - (hasEmote ? 0 : biasEarRot * 0.85);

          // Subtle species living idle character flavor (layered cleanly beneath combinatorial micro-acts!)
          if (speciesCode === 0) {
            buf[47] += (Math.sin(wPhase) * 9.5 + Math.sin(2 * wPhase - 0.7) * 6.5) * idleScale;
          } else if (speciesCode === 1) {
            buf[47] += (Math.sin(wPhase) * 7.5 + Math.sin(2 * wPhase - 0.5) * 7.5) * idleScale;
          } else if (speciesCode === 2) {
            buf[7] += swaySin * 2.2 * idleScale;
            buf[52] += Math.sin(bPhase * 1.2) * 5.2 * idleScale;
            buf[57] += -Math.sin(bPhase * 1.2 + 1.0) * 5.2 * idleScale;
          } else if (speciesCode === 3) {
            const waddle = Math.sin(bPhase * 1.05);
            const flipper = Math.sin(bPhase * 1.05 - 0.35);
            buf[7] += waddle * 2.8 * idleScale;
            if (waddle > 0) {
              buf[36] += -waddle * 1.15 * idleScale;
              buf[37] += -waddle * 5.2 * idleScale;
            } else {
              buf[41] += waddle * 1.15 * idleScale;
              buf[42] += -waddle * 5.2 * idleScale;
            }
            buf[17] += (flipper * 8.2 - 1.5) * idleScale;
            buf[27] += (-flipper * 8.2 + 1.5) * idleScale;
          } else if (speciesCode === 4) {
            const sHop = Math.sin(bPhase);
            const hop = sHop * sHop;
            buf[1] += -hop * 1.05 * idleScale;
            buf[47] += Math.sin(wPhase * 1.45) * 14 * idleScale;
          } else if (speciesCode === 5) {
            // Axolotl: dreamy incommensurate 3-harmonic underwater hover + full-loop curious tilt, staggered gill flutter & buoyant paws!
            const tDrift = elapsedSec * 1.55;
            const organicFloat =
              (Math.sin(tDrift) +
                0.48 * Math.sin(tDrift * 1.73 + 1.1) +
                0.24 * Math.sin(tDrift * 2.71 + 2.4)) *
              0.76;
            const gillL = Math.sin(bPhase * 1.45) + 0.44 * Math.sin(bPhase * 2.35 + 0.8);
            const gillR = Math.sin(bPhase * 1.45 - 1.2) + 0.44 * Math.sin(bPhase * 2.35 - 0.4);
            const curiousTilt = Math.sin(tDrift * 0.92 + 0.4) * 5.4;
            const weightShift = Math.sin(tDrift * 0.92) * 1.5;
            buf[0] += weightShift * idleScale;
            buf[1] += (-0.7 + organicFloat * 1.75) * idleScale;
            buf[7] += Math.sin(tDrift * 0.92 - 0.25) * 3.0 * idleScale;
            buf[12] += curiousTilt * idleScale;
            // Living asymmetric secondary paw float + lively double-harmonic aquatic tail wag across the entire idle cycle!
            buf[17] += Math.sin(tDrift * 1.35 - 0.25) * 18.0 * idleScale;
            buf[22] += Math.sin(tDrift * 1.35 - 0.85) * 9.0 * idleScale;
            buf[27] += -Math.sin(tDrift * 1.35 - 1.95) * 18.0 * idleScale;
            buf[32] += -Math.sin(tDrift * 1.35 - 2.55) * 9.0 * idleScale;
            buf[47] += (Math.sin(wPhase * 1.35) * 24.0 + Math.sin(wPhase * 2.5 - 0.8) * 8.5) * idleScale;
            buf[52] += gillL * (hasFronds ? 6.4 : 11.5) * idleScale;
            buf[54] *= 1 + gillL * 0.038 * idleScale;
            buf[57] += -gillR * (hasFronds ? 6.4 : 11.5) * idleScale;
            buf[59] *= 1 + gillR * 0.038 * idleScale;
          } else if (speciesCode === 6) {
            // Cairn Turtle: grounded steady sway & zen stone-shell breathing settle
            const shellBreath = 1 + Math.sin(bPhase * 0.75) * 0.012 * idleScale;
            buf[7] += swaySin * 1.4 * idleScale;
            buf[4] *= shellBreath;
            buf[3] /= shellBreath;
            buf[47] += Math.sin(wPhase * 0.8) * 5.5 * idleScale;
          } else if (speciesCode === 7) {
            // Ember Tiger: proud prowling striped-tail swish & subtle ear perk
            buf[47] += (Math.sin(wPhase * 1.25) * 11.5 + Math.sin(2.4 * wPhase) * 4.0) * idleScale;
            buf[52] += Math.sin(bPhase * 1.3) * 3.5 * idleScale;
            buf[57] -= Math.sin(bPhase * 1.3 + 0.7) * 3.5 * idleScale;
          } else if (speciesCode === 8) {
            // Plump Pig: cozy bouncy belly jiggle, floppy ear bob & curly tail boing
            const pigSy = 1 + Math.sin(bPhase * 1.3) * 0.022 * idleScale;
            buf[4] *= pigSy;
            buf[3] /= pigSy;
            buf[52] += Math.sin(bPhase * 1.5) * 5.5 * idleScale;
            buf[57] -= Math.sin(bPhase * 1.5 + 0.4) * 5.5 * idleScale;
            buf[47] += Math.sin(wPhase * 1.6) * 12.0 * idleScale;
          } else if (speciesCode === 9) {
            // Bandit Raccoon: bouncy ringed-tail swish & curious ear micro-twitches
            buf[47] += (Math.sin(wPhase * 1.25) * 11.0 + Math.sin(2 * wPhase - 0.6) * 5.5) * idleScale;
            buf[52] += Math.sin(bPhase * 1.6) * 4.5 * idleScale;
            buf[57] -= Math.sin(bPhase * 1.6 + 0.8) * 4.5 * idleScale;
          } else if (speciesCode === 10) {
            // Crafty Platypus: playful flipper sway & flat beaver-tail paddle
            const waveL = Math.sin(bPhase * 1.25);
            const waveR = Math.sin(bPhase * 1.25 - 1.0);
            buf[17] += waveL * 5.0 * idleScale;
            buf[27] -= waveR * 5.0 * idleScale;
            buf[47] += Math.sin(wPhase * 1.15) * 10.5 * idleScale;
          } else if (speciesCode === 11) {
            // Chill Capybara: grounded ultra-serene zen breathing & tiny ear stillness
            const zenSy = 1 + Math.sin(bPhase * 0.7) * 0.014 * idleScale;
            buf[7] += swaySin * 1.1 * idleScale;
            buf[4] *= zenSy;
            buf[3] /= zenSy;
          } else if (speciesCode === 12) {
            // Sleepy Sloth: gentle slow drowsy sway & cozy breath settle
            const slothSy = 1 + Math.sin(bPhase * 0.65) * 0.015 * idleScale;
            buf[7] += Math.sin(bPhase * 0.7) * 1.6 * idleScale;
            buf[12] += Math.sin(bPhase * 0.7 - 0.5) * 2.2 * idleScale;
            buf[4] *= slothSy;
            buf[3] /= slothSy;
          } else if (speciesCode === 13) {
            // March Hare: crisp 4/4 tempo ear bob & lively cotton-tail twitch
            const hBeat = Math.abs(Math.sin(bPhase * 1.25));
            buf[1] += -hBeat * 1.15 * idleScale;
            buf[52] += Math.sin(bPhase * 2.5) * 7.5 * idleScale;
            buf[57] -= Math.sin(bPhase * 2.5 + 0.65) * 7.5 * idleScale;
            buf[47] += Math.sin(wPhase * 1.8) * 16.0 * idleScale;
          } else if (speciesCode === 14) {
            // Monkey: jaunty curly-tail spiral sway, playful cupped-ear wiggle & bouncy canopy head-bob
            buf[47] += (Math.sin(elapsedSec * 2.8) * 9.0 + Math.sin(wPhase * 1.4 - 0.5) * 6.5) * idleScale;
            buf[12] += Math.sin(bPhase * 1.35) * 2.8 * idleScale;
            buf[52] += Math.sin(bPhase * 1.9) * 5.8 * idleScale;
            buf[57] -= Math.sin(bPhase * 1.9 + 0.7) * 5.8 * idleScale;
          }

          // ---- Single-Authority 2nd-Order Damped Secondary Springs ----
          const currHipsX = buf[0] + hipsReactTx.value;
          const currHipsY = buf[1] + hipsReactTy.value;
          const currTorsoRot = buf[7] + torsoReactRot.value;

          let vx = 0;
          let vy = 0;
          let vrot = 0;
          if (sim[4] === 1) {
            vx = (currHipsX - sim[5]) / dt;
            vy = (currHipsY - sim[6]) / dt;
            vrot = (currTorsoRot - sim[7]) / dt;
            if (vx < -220) vx = -220;
            else if (vx > 220) vx = 220;
            if (vy < -220) vy = -220;
            else if (vy > 220) vy = 220;
            if (vrot < -420) vrot = -420;
            else if (vrot > 420) vrot = 420;
          } else {
            sim[4] = 1;
          }
          // Auto-fire crisp brief landing dust puff (4-6 frames right on touchdown!)
          if (sim[42] > 38 && vy <= 5 && currHipsY >= -0.8 && vfx[0] === 0) {
            triggerWorkletVfx(vfx, VFX_CODE.dust_puff, 0, 0.24);
          }
          sim[42] = vy;
          sim[5] = currHipsX;
          sim[6] = currHipsY;
          sim[7] = currTorsoRot;

          // Single-authority blend: when an emote explicitly authors a secondary track, scale spring to 0.25x so they never fight!
          const hatSpringGain = hasEmote && em !== null && em.drivesHat ? 0.25 : 1.0;
          const capeSpringGain = hasEmote && em !== null && em.drivesCape ? 0.25 : 1.0;
          const neckSpringGain = hasEmote && em !== null && em.drivesNeck ? 0.25 : 1.0;

          let targetHatY = -vy * 0.045;
          if (targetHatY < -4.5) targetHatY = -4.5;
          else if (targetHatY > 3.0) targetHatY = 3.0;
          let targetHatRot = -vrot * 0.09;
          if (targetHatRot < -15) targetHatRot = -15;
          else if (targetHatRot > 15) targetHatRot = 15;
          let targetCapeRot = -vrot * 0.14 - vx * 0.16;
          if (targetCapeRot < -10) targetCapeRot = -10;
          else if (targetCapeRot > 10) targetCapeRot = 10;
          let targetEarL = -vy * 0.1 - vrot * 0.07;
          if (targetEarL < -15) targetEarL = -15;
          else if (targetEarL > 15) targetEarL = 15;
          let targetEarR = vy * 0.1 - vrot * 0.07;
          if (targetEarR < -15) targetEarR = -15;
          else if (targetEarR > 15) targetEarR = 15;
          let targetNeckRot = -vrot * 0.11 + vy * 0.05;
          if (targetNeckRot < -13) targetNeckRot = -13;
          else if (targetNeckRot > 13) targetNeckRot = 13;

          const spHatY = stepSpring(sim, 8, 9, targetHatY, hatSpringK, hatSpringC, dt, -6.5, 4.5);
          const spHatRot = stepSpring(sim, 10, 11, targetHatRot, hatSpringK, hatSpringC, dt, -20, 20);
          const spCapeRot = stepSpring(sim, 12, 13, targetCapeRot, capeSpringK, capeSpringC, dt, -11, 11);
          const spEarL = stepSpring(sim, 14, 15, targetEarL, 210, 11.5, dt, -18, 18);
          const spEarR = stepSpring(sim, 16, 17, targetEarR, 195, 10.8, dt, -18, 18);
          const spNeckRot = stepSpring(sim, 18, 19, targetNeckRot, neckSpringK, neckSpringC, dt, -15, 15);

          // Glossy Live2D catchlight & Penguin googly micro-spring!
          const spCatchX = stepSpring(sim, 20, 21, -vx * 0.014 - vrot * 0.008, 180, 9.5, dt, -1.6, 1.6);
          const spCatchY = stepSpring(sim, 22, 23, -vy * 0.014, 180, 9.5, dt, -1.6, 1.6);

          buf[52] += spEarL;
          buf[57] += spEarR;

          // Independent 6-frond cascading aquatic wave + reactive upward lower-gill clearance when same-side arm raises!
          if (hasFronds) {
            const fb = frondBuf.value;
            const fw = elapsedSec * 2.35;
            const lWave0 = (Math.sin(fw - frondLag0) + 0.48 * Math.sin(fw * 1.73 - frondLag0 + 0.8) + 0.2 * Math.sin(fw * 2.91 - frondLag0)) * 7.6 * frondAmp0;
            const lWave1 = (Math.sin(fw - frondLag1 - 0.35) + 0.48 * Math.sin(fw * 1.73 - frondLag1 + 0.45) + 0.2 * Math.sin(fw * 2.91 - frondLag1)) * 9.2 * frondAmp1;
            const lWave2 = (Math.sin(fw - frondLag2 - 0.7) + 0.48 * Math.sin(fw * 1.73 - frondLag2 + 0.1) + 0.2 * Math.sin(fw * 2.91 - frondLag2)) * 9.8 * frondAmp2;
            const rWave0 = -(Math.sin(fw - frondLag0 - 0.95) + 0.48 * Math.sin(fw * 1.73 - frondLag0 + 0.1) + 0.2 * Math.sin(fw * 2.91 - frondLag0 - 0.5)) * 7.6 * frondAmp0;
            const rWave1 = -(Math.sin(fw - frondLag1 - 1.3) + 0.48 * Math.sin(fw * 1.73 - frondLag1 - 0.25) + 0.2 * Math.sin(fw * 2.91 - frondLag1 - 0.5)) * 9.2 * frondAmp1;
            const rWave2 = -(Math.sin(fw - frondLag2 - 1.65) + 0.48 * Math.sin(fw * 1.73 - frondLag2 - 0.6) + 0.2 * Math.sin(fw * 2.91 - frondLag2 - 0.5)) * 9.8 * frondAmp2;
            const lArmLift = Math.max(0, Math.min(1, (buf[17] + armBackReactRot.value - 38) / 52));
            const rArmLift = Math.max(0, Math.min(1, (-(buf[27] + armFrontReactRot.value) - 38) / 52));
            fb[0] = lWave0 * idleScale + spEarL * 0.55 * frondAmp0 + lArmLift * 4.5;
            fb[1] = lWave1 * idleScale + spEarL * 0.85 * frondAmp1 + lArmLift * 9.5;
            fb[2] = lWave2 * idleScale + spEarL * 1.15 * frondAmp2 + lArmLift * 18.5;
            fb[3] = rWave0 * idleScale + spEarR * 0.55 * frondAmp0 - rArmLift * 4.5;
            fb[4] = rWave1 * idleScale + spEarR * 0.85 * frondAmp1 - rArmLift * 9.5;
            fb[5] = rWave2 * idleScale + spEarR * 1.15 * frondAmp2 - rArmLift * 18.5;
            // Counter-dip Axolotl's scalloped tail gently downward whenever viewer-right arm extends -> crisp negative space in #121212 silhouette!
            const rArmOut = Math.max(0, Math.min(1, -(buf[27] + armFrontReactRot.value - 6) / 48));
            buf[47] += rArmOut * 15;
          }

          // 12: hatBounce (offset 60)
          buf[61] += spHatY * hatSpringGain + headLagSin * 0.28 * idleScale;
          buf[62] += spHatRot * hatSpringGain + capeLagSin * 1.1 * idleScale;

          // 13: capeSway (offset 65) — expressive secondary cloth-wave billow trailing behind torso hops & sways!
          const capeFlutter = Math.sin(elapsedSec * 5.2 - 0.8) * 3.4;
          const targetCapeTx = Math.max(-3.4, Math.min(3.4, -vx * 0.14 - vrot * 0.06 + Math.sin(elapsedSec * 4.2) * 1.1));
          const targetCapeSx = Math.max(
            0.91,
            Math.min(1.16, 1.0 + Math.max(0, vy) * 0.0024 + Math.abs(vx) * 0.002 + Math.sin(elapsedSec * 4.8) * 0.055)
          );
          const targetCapeSy = Math.max(0.92, Math.min(1.12, 1 - vy * 0.0022 + Math.cos(elapsedSec * 4.8) * 0.04));
          const spCapeTx = stepSpring(sim, 56, 57, targetCapeTx, capeSpringK * 0.58, capeSpringC * 0.72, dt, -3.6, 3.6);
          const spCapeSx = stepSpring(sim, 52, 53, targetCapeSx, capeSpringK * 0.65, capeSpringC * 0.74, dt, 0.9, 1.18);
          const spCapeSy = stepSpring(sim, 54, 55, targetCapeSy, capeSpringK * 0.65, capeSpringC * 0.74, dt, 0.9, 1.14);
          buf[65] += spCapeTx * capeSpringGain;
          buf[67] += capeLagSin * 5.4 * idleScale + capeFlutter + spCapeRot * 1.35 * capeSpringGain;
          buf[68] *= spCapeSx;
          buf[69] *= spCapeSy;

          // 14: neckSway (offset 70)
          buf[71] += headLagSin * 0.3 * idleScale + spHatY * 0.2 * neckSpringGain;
          buf[72] += spNeckRot * neckSpringGain + capeLagSin * 1.6 * idleScale;

          // ---- Update 2.5D Volumetric Buffer (`volBuf`) & Foot Pins (`pinBuf`) ----
          let headYaw = headYawReact.value;
          let headPitch = headPitchReact.value;
          let bodyYaw = bodyYawReact.value;
          let eyewearPeek = eyewearPeekReact.value;
          let pinL = 1;
          let pinR = 1;

          if (hasEmote && em !== null) {
            headYaw += sampleCompiledScalar(em.headYaw, emT, 0);
            headPitch += sampleCompiledScalar(em.headPitch, emT, 0);
            bodyYaw += sampleCompiledScalar(em.bodyYaw, emT, 0);
            eyewearPeek += sampleCompiledScalar(em.eyewearPeek, emT, 0);
            for (let i = 0; i < em.pinTimes.length; i++) {
              if (em.pinTimes[i] <= emT + 0.0001) {
                pinL = em.pinL[i];
                pinR = em.pinR[i];
              }
            }
          } else {
            headYaw += idleHeadYaw + swaySin * 0.08 * idleScale;
            headPitch += idleHeadPitch + breathWave * 0.04 * idleScale;
            bodyYaw += idleBodyYaw + swaySin * 0.06 * idleScale;
          }

          const theta = headYaw * (Math.PI / 2);
          const yawSin = Math.sin(theta);
          const yawCos = Math.cos(theta);
          // Rotational spin velocity clamped gently (`[-8..+8]`) so back-view lower gills NEVER fold vertically behind neck!
          let yawVel = (headYaw - sim[58]) / dt;
          if (yawVel < -14) yawVel = -14;
          else if (yawVel > 14) yawVel = 14;
          sim[58] = headYaw;
          const spinDragDeg = Math.abs(yawVel) > 0.35 ? Math.max(-8, Math.min(8, yawVel * 1.25)) : 0;

          // Back-view swap at ~82° (`yawCos <= 0.14`) so profile faces ALWAYS remain readable inside the cheek margin (ZERO collapsed single-speck frame on f025!)
          const isBack = yawCos <= 0.14 ? 1 : 0;

          // Living Propeller Beanie helicopter spin (clean non-aliased speed so blades visibly foreshorten across every beat!)
          const propSpeed = 5.4 + Math.abs(vy) * 0.25 + (hasEmote ? 3.2 : 0);
          const nextPropRad = (volBuf.value[6] + propSpeed * dt) % TAU;

          // Periodic eyewear translucent lens glint sweep!
          sim[40] += dt;
          let glintProg = 1;
          if (sim[40] < 0.42) {
            glintProg = sim[40] / 0.42;
          } else if (sim[40] > 3.2) {
            sim[40] = 0;
          }

          // True 3D spherical head narrowing + orbital 3D ear/gill depth shift (gills orbit smoothly around head during 360° spin!)
          const absYawCos = Math.abs(yawCos);
          const profileTighten = 1 - absYawCos;
          const posYaw = yawSin > 0 ? yawSin : 0;
          const negYaw = yawSin < 0 ? -yawSin : 0;
          buf[10] += yawSin * 1.45;
          buf[13] *= 0.94 + 0.06 * absYawCos;
          buf[50] += profileTighten * 2.6 + negYaw * 2.4;
          buf[53] *= Math.max(0.76, 0.78 + 0.22 * absYawCos + posYaw * 0.08 - negYaw * 0.05);
          buf[55] += -profileTighten * 2.6 - posYaw * 2.4;
          buf[58] *= Math.max(0.76, 0.78 + 0.22 * absYawCos + negYaw * 0.08 - posYaw * 0.05);
          if (isBack > 0.5) {
            // Gentle aerodynamic gill/ear sweep during 360° back-view (ZERO downward collapse behind neck on f023!)
            buf[52] += -4 - spinDragDeg * 0.35;
            buf[57] += 4 - spinDragDeg * 0.35;
            if (hasFronds) {
              const fb = frondBuf.value;
              fb[0] -= spinDragDeg * 0.25;
              fb[1] -= spinDragDeg * 0.35;
              fb[2] -= spinDragDeg * 0.35;
              fb[3] -= spinDragDeg * 0.25;
              fb[4] -= spinDragDeg * 0.35;
              fb[5] -= spinDragDeg * 0.35;
            }
          } else {
            buf[52] -= spinDragDeg * 0.55;
            buf[57] -= spinDragDeg * 0.55;
            // Smooth C∞ continuous yaw-coupled tail wag (ZERO discrete >0.15 step pop!)
            buf[47] += -yawSin * 14;
          }
          buf[60] += yawSin * 3.8;
          buf[62] += yawSin * 4.5;

          const vb = volBuf.value;
          vb[0] = yawSin;
          vb[1] = yawCos;
          vb[2] = headPitch;
          vb[3] = bodyYaw;
          vb[4] = isBack;
          vb[5] = eyewearPeek;
          vb[6] = nextPropRad;
          vb[7] = glintProg;

          const pb = pinBuf.value;
          pb[0] = pinL;
          pb[1] = pinR;

          // ---- Update 20-Float Living Face Buffer (`faceBuf`) ----
          let fBlinkL = autoBlinkL;
          let fBlinkR = autoBlinkR;
          let fGazeTargetX = hasExternalGaze ? extGazeX : idleGazeX + sim[35] * 0.45;
          let fGazeTargetY = hasExternalGaze ? extGazeY : idleGazeY + sim[36] * 0.45;
          let fPupil = idlePupil;
          let fBrowLTy = idleBrowLTy;
          let fBrowLRot = idleBrowLRot;
          let fBrowRTy = idleBrowRTy;
          let fBrowRRot = idleBrowRRot;
          let fMouthOpen = idleMouthOpen;
          let fMouthWidth = idleMouthWidth;
          let fMouthJitter = 0;
          let fCheekLift = idleCheekLift;

          if (hasEmote && em !== null) {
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
          } else {
            if (idleBlinkForce > fBlinkL) fBlinkL = idleBlinkForce;
            if (idleBlinkForce > fBlinkR) fBlinkR = idleBlinkForce;
          }

          // Emotion-coupled live facial micro-acting (laugh chatter, shock pinprick/tremble, smug brow!)
          if (emotionFaceMode === 1) {
            // Joy / Victory / Powerup: bouncy laugh chatter + dilated pupils + lifted cheeks!
            const laughPulse = Math.max(0, Math.sin(elapsedSec * 14.5)) * 0.55 + 0.35;
            if (laughPulse > fMouthOpen) fMouthOpen = laughPulse;
            if (fMouthWidth < 1.16) fMouthWidth = 1.16 + Math.sin(elapsedSec * 14.5) * 0.08;
            if (fPupil < 1.18) fPupil = 1.18;
            if (fCheekLift < 1.5) fCheekLift = 1.5;
          } else if (emotionFaceMode === 2) {
            // Pain / Urgent / Mistake: constricted shock pupils + quivering mouth jitter!
            if (fPupil > 0.68) fPupil = 0.68;
            fMouthJitter = Math.sin(elapsedSec * 46) * 1.1;
            if (fMouthOpen < 0.35) fMouthOpen = 0.35 + Math.abs(Math.sin(elapsedSec * 22)) * 0.25;
          } else if (emotionFaceMode === 3) {
            // Cool / Confident / Parry: smug cocked right brow + subtle glint
            if (Math.abs(fBrowRTy) < 0.2) fBrowRTy = -1.2;
            if (Math.abs(fBrowRRot) < 0.5) fBrowRRot = -7;
          } else if (emotionFaceMode === 4) {
            // Sleepy / Defeat: slow rhythmic breathing mouth + drooping brows
            fMouthOpen = 0.18 + Math.max(0, breathWave) * 0.28;
            fBrowLTy += 0.8;
            fBrowRTy += 0.8;
          }

          // Fast 50ms saccade chase (snaps crisply like real eyes, never floats!)
          const gazeAlpha = dt * 20 > 1 ? 1 : dt * 20;
          sim[37] += (fGazeTargetX - sim[37]) * gazeAlpha;
          sim[38] += (fGazeTargetY - sim[38]) * gazeAlpha;

          // 120ms elastic emotion-swap face-plane squash-pop
          let popSy = 1;
          let popSx = 1;
          if (sim[39] > 0) {
            sim[39] -= dt;
            const u = 1 - Math.max(0, sim[39]) / 0.14;
            popSy = u < 0.35 ? 1 - 0.2 * (u / 0.35) : u < 0.72 ? 0.8 + 0.32 * ((u - 0.35) / 0.37) : 1.12 - 0.12 * ((u - 0.72) / 0.28);
            popSx = 1 / Math.sqrt(popSy);
          }

          const fb = faceBuf.value;
          // Elliptical head-clipped spherical rim-wrap projection: keeps BOTH eyes & nose strictly inside the head silhouette on 3/4 turns (`f12` & `f25`, max ±13.0u)!
          const s2 = yawSin * yawSin;
          fb[FACE_BUF.faceTx] = yawSin * (8.5 + 4.5 * s2);
          fb[FACE_BUF.faceTy] = headPitch * 3.8;
          const rawFaceSx = yawCos > 0 ? Math.pow(yawCos, 0.58) : 0.34;
          fb[FACE_BUF.faceScaleX] = (rawFaceSx < 0.34 ? 0.34 : rawFaceSx) * popSx;
          fb[FACE_BUF.faceScaleY] = popSy;
          fb[FACE_BUF.blinkL] = hasBlinkOverride ? blinkOverrideVal : fBlinkL;
          fb[FACE_BUF.blinkR] = hasBlinkOverride ? blinkOverrideVal : fBlinkR;
          fb[FACE_BUF.gazeX] = sim[37];
          fb[FACE_BUF.gazeY] = sim[38];
          fb[FACE_BUF.pupilScale] = fPupil;
          fb[FACE_BUF.catchTx] = spCatchX;
          fb[FACE_BUF.catchTy] = spCatchY;
          fb[FACE_BUF.browLTy] = fBrowLTy;
          fb[FACE_BUF.browLRot] = fBrowLRot;
          fb[FACE_BUF.browRTy] = fBrowRTy;
          fb[FACE_BUF.browRRot] = fBrowRRot;
          fb[FACE_BUF.mouthOpen] = fMouthOpen;
          fb[FACE_BUF.mouthWidth] = fMouthWidth;
          fb[FACE_BUF.mouthJitter] = fMouthJitter;
          fb[FACE_BUF.cheekLift] = fCheekLift;
          fb[FACE_BUF.fxPhase] = (fb[FACE_BUF.fxPhase] + dt * 3.4) % TAU;

          // ---- Update Live Curved Cubic-Bezier Arms (`armBuf`) with 2nd-order overlapping wrist drag ----
          if (liveArmSpec !== null) {
            const ab = armBuf.value;
            const armLTx = buf[15];
            const armLTy = buf[16] + armBackReactTy.value;
            const armLRot = buf[17] + armBackReactRot.value;
            const foreLRot = buf[22] + forearmBackReactRot.value;
            const reachL = buf[19];

            const armRTx = buf[25];
            let armRTy = buf[26] + armFrontReactTy.value;
            let armRRot = buf[27] + armFrontReactRot.value;
            let foreRRot = buf[32] + forearmFrontReactRot.value;
            let reachR = buf[29] * armFrontReactReach.value;

            // Celebratory dynamic beat-synced #1 Foam Finger cheer-pump: matching plump arm proportion (`reachR: 1.02..1.14`, ZERO stretched thin elbow on `f000-f018`)!
            if (hasPropEquipped) {
              if (hasEmote) {
                const beatWave = 0.5 + 0.5 * Math.sin(emT * TAU * 4 - 0.35);
                const cheer = Math.max(0, Math.min(1, beatWave));
                armRRot = -80 - cheer * 34;
                foreRRot = -108 - cheer * 22;
                armRTy = -0.6 - cheer * 2.8;
                reachR = 1.02 + cheer * 0.12;
              } else {
                const idlePump = 0.5 + 0.5 * Math.sin(sPhase * 1.8);
                armRRot = -82 - idlePump * 26;
                foreRRot = -108 - idlePump * 18;
                armRTy = -0.8 - idlePump * 1.8;
                reachR = 1.02 + idlePump * 0.1;
              }
            }

            // Slew-limited continuous arm smoothing (eliminates 80°–135° single-frame tucked<->extruded arm teleports across all clips & all 14 species!):
            // - Frame 0 initializes immediately so static emotion snapshots never lag.
            // - Intentional explosive `reaction:throw` whip-strike (`armFrontReactReach > 1.08` while opening outward) keeps fast 1600°/s whip speed;
            //   all dance waves, raises, lowers & throw settles glide through real continuous shoulder arcs (`<= 28°` visual swing per frame)!
            if (sim[59] < 0.5) {
              sim[59] = 1;
              sim[60] = armLRot;
              sim[61] = foreLRot;
              sim[62] = armRRot;
              sim[63] = foreRRot;
            } else {
              const armAlpha = dt * 15 > 1 ? 1 : dt * 15;
              const maxU = 390 * dt;
              const maxF = 360 * dt;
              const isThrowWhipR = (armFrontReactReach.value > 1.02 || forearmFrontReactRot.value < -24) && foreRRot < sim[63];
              const maxUR = isThrowWhipR ? 1600 * dt : maxU;
              const maxFR = isThrowWhipR ? 1600 * dt : maxF;

              let dAL = (armLRot - sim[60]) * armAlpha;
              if (dAL > maxU) dAL = maxU;
              else if (dAL < -maxU) dAL = -maxU;
              sim[60] += dAL;

              let dFL = (foreLRot - sim[61]) * armAlpha;
              if (dFL > maxF) dFL = maxF;
              else if (dFL < -maxF) dFL = -maxF;
              sim[61] += dFL;

              let dAR = (armRRot - sim[62]) * armAlpha;
              if (dAR > maxUR) dAR = maxUR;
              else if (dAR < -maxUR) dAR = -maxUR;
              sim[62] += dAR;

              let dFR = (foreRRot - sim[63]) * armAlpha;
              if (dFR > maxFR) dFR = maxFR;
              else if (dFR < -maxFR) dFR = -maxFR;
              sim[63] += dFR;
            }
            const smArmLRot = sim[60];
            const smForeLRot = sim[61];
            const smArmRRot = sim[62];
            const smForeRRot = sim[63];

            // Universal anticipatory counter-arc tail clearance on right-tailed species (`pivots.tail.x > 50`):
            // Anticipates right-arm raise AND stays ducked through lower (`max(smoothed, target)`), accounting for torso lean & `tailReactRot`
            // so the tail carves a wide daylight canyon in color + `#121212` silhouette while NEVER sinking below the floor baseline (`floor_sinks=0`)!
            if (pivots.tail.x > 50 && isBack < 0.5) {
              const rawSmOpen = (-smForeRRot + 2) / 26;
              const cSm = rawSmOpen <= 0 ? 0 : rawSmOpen >= 1 ? 1 : rawSmOpen;
              const rawTgtOpen = (-foreRRot + 2) / 26;
              const cTgt = rawTgtOpen <= 0 ? 0 : rawTgtOpen >= 1 ? 1 : rawTgtOpen;
              const cOpen = cSm > cTgt ? cSm : cTgt;
              const rArmOpen = cOpen * cOpen * (3 - 2 * cOpen);
              const propClear = hasPropEquipped ? 28 : 0;
              const waveClear = rArmOpen * 30;
              const dropDeg = propClear > waveClear ? propClear : waveClear;
              const leanRight = Math.max(0, buf[7] + torsoReactRot.value);
              const reactDip = Math.max(0, tailReactRot.value);
              const maxSafeRot = Math.max(8, 30 - reactDip - leanRight * 0.78);
              const minFloorRot = Math.min(maxSafeRot, dropDeg * 0.94);
              buf[47] += dropDeg;
              if (buf[47] < minFloorRot) buf[47] = minFloorRot;
              if (buf[47] > maxSafeRot) buf[47] = maxSafeRot;
              buf[46] -= dropDeg * 0.2;
              buf[45] += dropDeg * 0.09;
            }

            // 2nd-order overlapping wrist drag springs driven by smoothed angular arm velocity (automatic Disney S/C curves!)
            let armLVel = (smArmLRot - sim[46]) / dt;
            let armRVel = (smArmRRot - sim[47]) / dt;
            if (armLVel < -320) armLVel = -320;
            else if (armLVel > 320) armLVel = 320;
            if (armRVel < -320) armRVel = -320;
            else if (armRVel > 320) armRVel = 320;
            sim[46] = smArmLRot;
            sim[47] = smArmRRot;
            const dragL = stepSpring(sim, 48, 49, -armLVel * 0.085, 165, 11.5, dt, -26, 26);
            const dragR = stepSpring(sim, 50, 51, armRVel * 0.085, 165, 11.5, dt, -26, 26);

            // Smooth finger-spread target (opens organically when waving/floating, curls softly on clap/fist)
            const dynOpenL = Math.abs(smArmLRot) > 36 && pawTargetL > 0.2 ? Math.max(pawTargetL, 0.88) : pawTargetL;
            const dynOpenR = Math.abs(smArmRRot) > 36 && pawTargetR > 0.2 ? Math.max(pawTargetR, 0.88) : pawTargetR;
            const openAlpha = dt * 14 > 1 ? 1 : dt * 14;
            sim[44] += (dynOpenL - sim[44]) * openAlpha;
            sim[45] += (dynOpenR - sim[45]) * openAlpha;

            writeArmKinematicsInto(ab, 0, -1, liveArmSpec, armLTx, armLTy, smArmLRot, smForeLRot, reachL, sim[44], dragL, hasTorsoOutfit);
            writeArmKinematicsInto(ab, ARM_STRIDE, 1, liveArmSpec, armRTx, armRTy, smArmRRot, smForeRRot, reachR, sim[45], dragR, hasTorsoOutfit);
          }

          return buf;
        };

        if (typeof boneBuf.modify === 'function') {
          boneBuf.modify(updateBuf);
        } else if (boneBuf.value) {
          updateBuf(boneBuf.value);
        }
        // Reactive tick guarantees every in-place buffer reader (faceBuf, volBuf, pinBuf, vfxBuf) updates at 60fps!
        frameTick.value = (frameTick.value + 1) % 1000000;
      },
      shouldRunLiveLoop,
      'SkeletalRigRenderer'
    );

    /* -------------------------------------------------------------------- */
    /* GPU-Composited Animated Bone, Ground-Foot, 2.5D & Cosmetic Styles    */
    /* -------------------------------------------------------------------- */

    const staticBones = scrubSample?.bones ?? null;
    const hipsUpperStyle = useBoneStyle(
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

    // Dynamic grounding shadow coupled inversely to live hips height, lateral shift & squash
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

    // World-Space Grounded Feet Styles (decoupled from hips.rot when pinned -> NEVER sink through floor!)
    const legBackOx = (pivots.legBack.x - 50) * unit;
    const legBackOy = (pivots.legBack.y - 50) * unit;
    const legFrontOx = (pivots.legFront.x - 50) * unit;
    const legFrontOy = (pivots.legFront.y - 50) * unit;
    const legBackIdx = BONE_INDEX.legBack * 5;
    const legFrontIdx = BONE_INDEX.legFront * 5;
    const hasStaticLegL = staticBones?.legBack !== undefined;
    const hasStaticLegR = staticBones?.legFront !== undefined;
    const stLegLTx = staticBones?.legBack.tx ?? 0;
    const stLegLTy = staticBones?.legBack.ty ?? 0;
    const stLegLRot = staticBones?.legBack.rot ?? 0;
    const stLegRTx = staticBones?.legFront.tx ?? 0;
    const stLegRTy = staticBones?.legFront.ty ?? 0;
    const stLegRRot = staticBones?.legFront.rot ?? 0;

    const legBackPivotDx = pivots.legBack.x - 50;
    const legFrontPivotDx = pivots.legFront.x - 50;

    const legBackWorldStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      if (lightweight) {
        return { transform: [{ translateX: 0 }] };
      }
      const buf = boneBuf.value;
      const pinned = pinBuf.value[0] > 0.5;
      const emoteHipsTx = hasStaticHips ? staticHipsTx : buf[0];
      const reactTx = hipsReactTx.value;
      const hipsTy = (hasStaticHips ? staticHipsTy : buf[1]) + hipsReactTy.value;
      const hipsRot = (hasStaticHips ? (staticBones?.hips.rot ?? 0) : buf[2]) + hipsReactRot.value;
      const reactSy = hipsReactScaleY.value;
      const reactSx = reactSy !== 1 ? 1 / Math.max(0.68, Math.min(1.35, reactSy)) : 1;
      const hipsSx = (hasStaticHips ? staticHipsSx : buf[3]) * reactSx;
      const spreadX = legBackPivotDx * (hipsSx - 1) * 0.88;
      const ltx = hasStaticLegL ? stLegLTx : buf[legBackIdx];
      const lty = (hasStaticLegL ? stLegLTy : buf[legBackIdx + 1]) + legBackReactTy.value;
      const lrot = (hasStaticLegL ? stLegLRot : buf[legBackIdx + 2]) + legBackReactRot.value;
      // Planted stance foot stays grounded while yielding gently on deep downhill leans (prevents downhill foot collapse into belly!)
      const worldTx = pinned ? emoteHipsTx * 0.38 + reactTx + ltx : emoteHipsTx + reactTx + ltx + spreadX;
      const hipRiseL = -hipsTy + (hipsRot > 0 ? hipsRot * 0.16 : 0);
      const pinFollowL = hipRiseL > 1.45 ? -(hipRiseL - 1.45) : 0;
      const hipDropL = Math.max(0, hipsTy) + (hipsRot < 0 ? -hipsRot * 0.14 : 0);
      const dropReliefL = hipDropL > 1.1 ? Math.min(1.05, (hipDropL - 1.1) * 0.55) : 0;
      const unpinnedHipsTyL = hipsTy > 0.7 ? 0.7 : hipsTy;
      const effectiveTy = pinned ? pinFollowL + dropReliefL + (lty < 0 ? lty : 0) : unpinnedHipsTyL + lty;
      const effectiveRot = pinned ? lrot : hipsRot * 0.65 + lrot;
      return {
        transform: [
          { translateX: worldTx * unit + legBackOx },
          { translateY: effectiveTy * unit + legBackOy },
          { rotate: `${effectiveRot}deg` },
          { translateX: -legBackOx },
          { translateY: -legBackOy },
        ],
      };
    });

    const legFrontWorldStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      if (lightweight) {
        return { transform: [{ translateX: 0 }] };
      }
      const buf = boneBuf.value;
      const pinned = pinBuf.value[1] > 0.5;
      const emoteHipsTx = hasStaticHips ? staticHipsTx : buf[0];
      const reactTx = hipsReactTx.value;
      const hipsTy = (hasStaticHips ? staticHipsTy : buf[1]) + hipsReactTy.value;
      const hipsRot = (hasStaticHips ? (staticBones?.hips.rot ?? 0) : buf[2]) + hipsReactRot.value;
      const reactSy = hipsReactScaleY.value;
      const reactSx = reactSy !== 1 ? 1 / Math.max(0.68, Math.min(1.35, reactSy)) : 1;
      const hipsSx = (hasStaticHips ? staticHipsSx : buf[3]) * reactSx;
      const spreadX = legFrontPivotDx * (hipsSx - 1) * 0.88;
      const rtx = hasStaticLegR ? stLegRTx : buf[legFrontIdx];
      const rty = (hasStaticLegR ? stLegRTy : buf[legFrontIdx + 1]) + legFrontReactTy.value;
      const rrot = (hasStaticLegR ? stLegRRot : buf[legFrontIdx + 2]) + legFrontReactRot.value;
      const worldTx = pinned ? emoteHipsTx * 0.38 + reactTx + rtx : emoteHipsTx + reactTx + rtx + spreadX;
      const hipRiseR = -hipsTy + (hipsRot < 0 ? -hipsRot * 0.16 : 0);
      const pinFollowR = hipRiseR > 1.45 ? -(hipRiseR - 1.45) : 0;
      const hipDropR = Math.max(0, hipsTy) + (hipsRot > 0 ? hipsRot * 0.14 : 0);
      const dropReliefR = hipDropR > 1.1 ? Math.min(1.05, (hipDropR - 1.1) * 0.55) : 0;
      const unpinnedHipsTyR = hipsTy > 0.7 ? 0.7 : hipsTy;
      const effectiveTy = pinned ? pinFollowR + dropReliefR + (rty < 0 ? rty : 0) : unpinnedHipsTyR + rty;
      const effectiveRot = pinned ? rrot : hipsRot * 0.65 + rrot;
      return {
        transform: [
          { translateX: worldTx * unit + legFrontOx },
          { translateY: effectiveTy * unit + legFrontOy },
          { rotate: `${effectiveRot}deg` },
          { translateX: -legFrontOx },
          { translateY: -legFrontOy },
        ],
      };
    });

    const torsoStyle = useBoneStyle(boneBuf, 'torso', pivots.torso, unit, undefined, undefined, torsoReactRot, undefined, staticBones?.torso);
    const torsoBackMirrorStyle = useBoneStyle(boneBuf, 'torso', pivots.torso, unit, undefined, undefined, torsoReactRot, undefined, staticBones?.torso);
    const capeStyle = useBoneStyle(boneBuf, 'capeSway', sockets.back, unit, undefined, undefined, capeReactRot, undefined, staticBones?.capeSway);
    const neckStyle = useBoneStyle(boneBuf, 'neckSway', sockets.neck, unit, undefined, undefined, neckReactRot, undefined, staticBones?.neckSway);
    const tailOx = (pivots.tail.x - 50) * unit;
    const tailOy = (pivots.tail.y - 50) * unit;
    const tailIdx = BONE_INDEX.tail * 5;
    const hasStaticTail = staticBones?.tail !== undefined;
    const stTailTx = staticBones?.tail.tx ?? 0;
    const stTailTy = staticBones?.tail.ty ?? 0;
    const stTailRot = staticBones?.tail.rot ?? 0;
    const stTailSx = staticBones?.tail.scaleX ?? 1;
    const stTailSy = staticBones?.tail.scaleY ?? 1;

    // Zero-Ghost Single-Swap 360° Orbital Rear Tail (EXACT same `hipsUpperStyle` + `torsoStyle` parent transform for BOTH layers -> ZERO offset clamshell double-tail!):
    // - Swaps cleanly at exact `byCos = 0` (`±90°`) while `orbitRadius = absTailPivotDx + 9.2` pins the tail root strictly tangent OUTSIDE the outer hip outline!
    const tailPivotDx = pivots.tail.x - 50;
    const absTailPivotDx = Math.abs(tailPivotDx);
    const tailNativeSign = tailPivotDx >= 0 ? 1 : -1;
    // Species-adaptive outer hip silhouette tangent radius (`~23.3u` on Axolotl, exact hip edge on wider/narrower species -> ZERO detached tail islands!)
    const tailHipEdgeExtra = Math.max(2.0, sockets.torso.width * 0.485 - absTailPivotDx);
    const hasCustomTailBack = Boolean(character.parts.tailBack);
    const hasCustomTailBackCenter = Boolean(character.parts.tailBackCenter);
    const tailBackOy = (82 - 50) * unit;

    const tailStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byTheta = volBuf.value[3] * (Math.PI / 2);
      const byCos = Math.cos(byTheta);
      // Synchronized EXACTLY with `isBack = yawCos <= 0.14` -> ZERO premature tail z-pop while head is still back-facing!
      if (byCos <= 0.14) return { opacity: 0 };
      const bySin = Math.sin(byTheta);
      const buf = boneBuf.value;
      // Continuous 3D circular tail orbit around spine (`(0.86 - byCos) / 0.30`):
      // Keeps tail visibly trailing on RIGHT across `f09` & `f10` (ZERO `f10` vanish!), glides past LEFT hip on `f11 -> f12`, and hands off seamlessly into `f13`!
      const rawSpin = (0.86 - byCos) / 0.3;
      const cSpin = rawSpin <= 0 ? 0 : rawSpin >= 1 ? 1 : rawSpin;
      const spinEng = cSpin * cSpin * (3 - 2 * cSpin);
      const orbU = tailNativeSign * byCos - bySin * 1.15;
      const clampedOrbU = orbU < -1 ? -1 : orbU > 1 ? 1 : orbU;
      const targetU = tailNativeSign * (1 - spinEng) + clampedOrbU * spinEng;
      const absTarget = Math.abs(targetU);
      const crossedSide = targetU * tailNativeSign < 0;
      // When crossing behind the center spine (`|targetU| < 0.36`) or barely poking past the opposite hip (`crossedSide && |targetU| < 0.64`)
      // during a 360° spin, keep the tail cleanly occluded behind the torso so ZERO thin wireframe tip crescent peeks out (`f011`),
      // emerging only once it swings clear with full plush volume (`f012`)!
      if (spinEng > 0.35 && (absTarget < 0.36 || (crossedSide && absTarget < 0.64))) {
        return { opacity: 0 };
      }
      const isFlipped = hasCustomTailBack && crossedSide;
      const signMult = isFlipped ? -1 : 1;
      const offSide = (1 - tailNativeSign * targetU) * 0.5;
      // Mirror horizontally & pitch cleanly to hip sweep when emerging behind opposite hip (`f11 -> f12`) to hand off seamlessly into continuous back-view plume!
      const orbitRot = hasCustomTailBack
        ? isFlipped
          ? -tailNativeSign * 26
          : 0
        : -tailNativeSign * 42 * offSide;
      const orbitSx = signMult * (0.48 + 0.52 * absTarget);
      const orbitSy = 1 - (1 - absTarget) * 0.14 * spinEng;
      const orbitTy = hasCustomTailBack
        ? (2.0 * (1 - absTarget) + 1.8 * offSide) * spinEng
        : (-0.8 * absTarget + 5.2 * (1 - absTarget)) * spinEng;
      // Keep orbitRadius strictly <= absTailPivotDx so the tail root NEVER separates outside the right torso contour on `f025`/`f026`!
      const orbitRadius = absTailPivotDx - 1.5 * spinEng;
      const orbitTx = targetU * orbitRadius - tailPivotDx;
      const tx = (hasStaticTail ? stTailTx : buf[tailIdx]) + orbitTx;
      const ty = (hasStaticTail ? stTailTy : buf[tailIdx + 1]) + orbitTy;
      const rot = (hasStaticTail ? stTailRot : buf[tailIdx + 2]) * (1 - spinEng * 0.7) + tailReactRot.value + orbitRot;
      const sx = (hasStaticTail ? stTailSx : buf[tailIdx + 3]) * orbitSx;
      const sy = (hasStaticTail ? stTailSy : buf[tailIdx + 4]) * orbitSy;
      return {
        opacity: 1,
        transform: [
          { translateX: tx * unit + tailOx },
          { translateY: ty * unit + tailOy },
          { rotate: `${rot}deg` },
          { scaleX: sx },
          { scaleY: sy },
          { translateX: -tailOx },
          { translateY: -tailOy },
        ],
      };
    });

    // Foreground Back-View Tail (exact `byCos <= 0.14` complement of `tailStyle` — pairs with `tailBackCenter` for zero-snap full-volume 180° sweep!)
    const tailBackViewStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byTheta = volBuf.value[3] * (Math.PI / 2);
      const byCos = Math.cos(byTheta);
      if (byCos > 0.14) return { opacity: 0 };
      const u = Math.sin(byTheta);
      const absU = Math.abs(u);
      const buf = boneBuf.value;

      if (hasCustomTailBack) {
        if (hasCustomTailBackCenter) {
          // 100% OPAQUE hard 0/1 handoff at exact |u| = 0.22: smooth LEFT (`f13-f18`) -> DEAD-CENTER (`f19`) -> RIGHT (`f20-f23`) sweep with ZERO 180° flip!
          if (absU < 0.22) return { opacity: 0 };
          const signDir = u >= 0 ? -1 : 1;
          const magSx = 0.62 + 0.38 * absU;
          const orbitSx = signDir * magSx;
          const orbitTx = -u * 6.5;
          const orbitTy = 1.0 * (1 - absU);
          // Sweep centrifugally at clean lower-hip altitude strictly BELOW soaring spin arms (`y>=69`) & strictly ABOVE dangling feet!
          const orbitRot = signDir * (4 + absU * 5);
          return {
            opacity: 1,
            transform: [
              { translateX: orbitTx * unit },
              { translateY: orbitTy * unit + tailBackOy },
              { rotate: `${orbitRot}deg` },
              { scaleX: orbitSx },
              { translateY: -tailBackOy },
            ],
          };
        }
        // Continuous single-asset 3D pendulum sweep (`-58°` UP-LEFT -> `0°` foreshortened center -> `+58°` UP-RIGHT):
        // Seamless elevation match with front-view plume on `f012->f013` & `f023->f024`, ZERO 1-frame flip & ZERO volume collapse!
        const orbitRot = -u * 58;
        const orbitTx = -u * 10.5;
        const orbitTy = -3.4 * absU + 1.0 * (1 - absU);
        const orbitSx = 1.06 - 0.08 * absU;
        const orbitSy = 0.72 + 0.3 * absU;
        return {
          opacity: 1,
          transform: [
            { translateX: orbitTx * unit },
            { translateY: orbitTy * unit + tailBackOy },
            { rotate: `${orbitRot}deg` },
            { scaleX: orbitSx },
            { scaleY: orbitSy },
            { translateY: -tailBackOy },
          ],
        };
      }

      const targetU = -u;
      const orbitRadius = absTailPivotDx + tailHipEdgeExtra * absU * absU + 3.2 * absU;
      const orbitTx = targetU * orbitRadius - tailPivotDx;
      const orbitTy = -0.8 * absU + 5.2 * (1 - absU);
      const offSide = (1 - tailNativeSign * targetU) * 0.5;
      const spinTrail = Math.sin(volBuf.value[3] * Math.PI * 3) * (1 - absU) * 12;
      const orbitRot = -tailNativeSign * 42 * offSide + spinTrail;
      const orbitSx = 0.9 + 0.1 * absU;
      const orbitSy = 0.7 + 0.3 * absU;
      const tx = (hasStaticTail ? stTailTx : buf[tailIdx]) + orbitTx;
      const ty = (hasStaticTail ? stTailTy : buf[tailIdx + 1]) + orbitTy;
      const rot = (hasStaticTail ? stTailRot : buf[tailIdx + 2]) * 0.4 + tailReactRot.value + orbitRot;
      const sx = (hasStaticTail ? stTailSx : buf[tailIdx + 3]) * orbitSx;
      const sy = (hasStaticTail ? stTailSy : buf[tailIdx + 4]) * orbitSy;
      return {
        opacity: 1,
        transform: [
          { translateX: tx * unit + tailOx },
          { translateY: ty * unit + tailOy },
          { rotate: `${rot}deg` },
          { scaleX: sx },
          { scaleY: sy },
          { translateX: -tailOx },
          { translateY: -tailOy },
        ],
      };
    });

    // Centered 3D Foreshortened Back-View Tail Plume (100% OPAQUE complement of `tailBackViewStyle` at exact |u| < 0.22 -> smooth dead-center sweep!)
    const tailBackCenterStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0 || !hasCustomTailBackCenter) return { opacity: 0 };
      const byTheta = volBuf.value[3] * (Math.PI / 2);
      const byCos = Math.cos(byTheta);
      if (byCos > 0.14) return { opacity: 0 };
      const u = Math.sin(byTheta);
      const absU = Math.abs(u);
      if (absU >= 0.22) return { opacity: 0 };
      const tx = -u * 14.0;
      const rot = -u * 26;
      const sx = 0.94 + 0.08 * (1 - absU);
      const sy = 0.96 + 0.06 * (1 - absU);
      return {
        opacity: 1,
        transform: [
          { translateX: tx * unit },
          { translateY: tailBackOy },
          { rotate: `${rot}deg` },
          { scaleX: sx },
          { scaleY: sy },
          { translateY: -tailBackOy },
        ],
      };
    });
    const armBackStyle = useBoneStyle(boneBuf, 'armBack', pivots.armBack, unit, undefined, armBackReactTy, armBackReactRot, undefined, staticBones?.armBack);
    const forearmBackStyle = useBoneStyle(boneBuf, 'forearmBack', pivots.forearmBack, unit, undefined, undefined, forearmBackReactRot, undefined, staticBones?.forearmBack);
    const armFrontStyle = useBoneStyle(boneBuf, 'armFront', pivots.armFront, unit, undefined, armFrontReactTy, armFrontReactRot, undefined, staticBones?.armFront);
    const forearmFrontStyle = useBoneStyle(boneBuf, 'forearmFront', pivots.forearmFront, unit, undefined, undefined, forearmFrontReactRot, undefined, staticBones?.forearmFront);
    const propStyle = useBoneStyle(boneBuf, 'prop', sockets.handR, unit, undefined, undefined, undefined, undefined, staticBones?.prop);

    // Compact HUD/map badges (`size <= 48`, no active emote/reaction) keep GPU-only torso/head/face/ear/tail
    // motion at 60fps while holding resting Bezier arms static so SVG `<Path d>` mutations never trigger 60Hz browser layouts!
    const useCompactStaticArms = size <= 48 && !emote && !activeReaction;

    // Static curved-arm buffer for lightweight / static / scrubbed / compact idle badge renders
    const staticArmBuf = useMemo<readonly number[] | null>(() => {
      if (!liveArmSpec) return null;
      if (shouldRunLiveLoop && !staticBones && !useCompactStaticArms) return null;
      const out = makeRestArmBuffer(liveArmSpec);
      const ab = staticBones?.armBack;
      const fb = staticBones?.forearmBack;
      const af = staticBones?.armFront;
      const ff = staticBones?.forearmFront;
      const lRot = ab?.rot ?? biasArmLRot;
      const lFore = fb?.rot ?? biasForeLRot;
      let rRot = af?.rot ?? biasArmRRot;
      let rFore = ff?.rot ?? biasForeRRot;
      let rReach = af?.scaleY ?? 1;
      if (hasPropEquipped && !staticBones) {
        rRot = -68;
        rFore = -114;
        rReach = 1.16;
      } else if (hasPropEquipped) {
        rRot = -68 + (rRot + 68) * 0.14;
        if (rRot < -78) rRot = -78;
        else if (rRot > -58) rRot = -58;
        rFore = -114 + (rFore + 114) * 0.14;
        if (rFore < -120) rFore = -120;
        else if (rFore > -106) rFore = -106;
        if (rReach < 1.14) rReach = 1.14;
      }
      writeArmKinematicsInto(
        out, 0, -1, liveArmSpec,
        ab?.tx ?? 0, ab?.ty ?? 0, lRot, lFore, ab?.scaleY ?? 1, pawTargetL, 0, hasTorsoOutfit
      );
      writeArmKinematicsInto(
        out, ARM_STRIDE, 1, liveArmSpec,
        af?.tx ?? 0, af?.ty ?? 0, rRot, rFore, rReach, pawTargetR, 0, hasTorsoOutfit
      );
      return out;
    }, [liveArmSpec, shouldRunLiveLoop, staticBones, useCompactStaticArms, hasPropEquipped, hasTorsoOutfit, pawTargetL, pawTargetR, biasArmLRot, biasForeLRot, biasArmRRot, biasForeRRot]);

    const handROx = (sockets.handR.x - 50) * unit;
    const handROy = (sockets.handR.y - 50) * unit;
    const handRAngle = sockets.handR.angle ?? 12;
    const isGloveProp = propItem?.id === 'foam_finger';
    const livePropStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const ab = staticArmBuf ?? armBuf.value;
      const hx = ab[ARM_STRIDE + 6] + 0.2;
      const hy = ab[ARM_STRIDE + 7] + 0.4;
      const wristDeg = ab[ARM_STRIDE + 10];
      // Slip-on glove props (Foam Finger) align directly along the cheering forearm tangent
      // (`180 + wristDeg - handRAngle`) so the wrist slides seamlessly into the cuff with ZERO
      // broken-wrist upward kink; handheld props (trophy/wand/lollipop) keep an upright cheer tilt!
      let finalTilt: number;
      let propScale: number;
      let shiftX = 0;
      let shiftY = 0;
      if (isGloveProp) {
        const forearmAlign = 180 + wristDeg - handRAngle;
        finalTilt = forearmAlign < 20 ? 20 : forearmAlign > 58 ? 58 : forearmAlign;
        propScale = 0.88;
        // Tuck mitt cuff slightly back along the wrist so the paw sits cleanly inside the cuff
        const rad = ((180 + wristDeg) * Math.PI) / 180;
        shiftX = -Math.sin(rad) * 1.4;
        shiftY = Math.cos(rad) * 1.4;
      } else {
        const alignedTilt = 110 + wristDeg;
        finalTilt = alignedTilt < 6 ? 6 : alignedTilt > 26 ? 26 : alignedTilt;
        propScale = 0.78;
      }
      return {
        transform: [
          { translateX: (hx + shiftX - sockets.handR.x) * unit + handROx },
          { translateY: (hy + shiftY - sockets.handR.y) * unit + handROy },
          { rotate: `${finalTilt}deg` },
          { scale: propScale },
          { translateX: -handROx },
          { translateY: -handROy },
        ],
      };
    });
    const headStyle = useBoneStyle(boneBuf, 'head', pivots.head, unit, undefined, headReactTy, headReactRot, undefined, staticBones?.head);
    const earBackStyle = useBoneStyle(boneBuf, 'earBack', pivots.earBack, unit, undefined, undefined, earBackReactRot, undefined, staticBones?.earBack);
    const earFrontStyle = useBoneStyle(boneBuf, 'earFront', pivots.earFront, unit, undefined, undefined, earFrontReactRot, undefined, staticBones?.earFront);
    const hatBackStyle = useBoneStyle(boneBuf, 'hatBounce', sockets.hat, unit, undefined, hatReactTy, hatReactRot, undefined, staticBones?.hatBounce);
    const hatFrontStyle = useBoneStyle(boneBuf, 'hatBounce', sockets.hat, unit, undefined, hatReactTy, hatReactRot, undefined, staticBones?.hatBounce);

    // 2.5D Volumetric Depth Layer Styles (belly twist, front/back head swap, snout/2-part beak, eyewear peek & glint, propeller spin!)
    // CRITICAL: take sin(by * PI/2) so continuous 0 -> 4 360° spins stay bounded inside [-1.35u, +1.35u] and NEVER detach torso!
    const bodyYawStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const bySin = Math.sin(volBuf.value[3] * (Math.PI / 2));
      return {
        transform: [{ translateX: bySin * 1.35 * unit }],
      };
    });

    // Individual 6-frond cascading spring styles (used by Axolotl's 6 independent feathered coral gills!)
    const fb0Ox = ((frondsBack?.[0]?.pivot.x ?? pivots.earBack.x) - 50) * unit;
    const fb0Oy = ((frondsBack?.[0]?.pivot.y ?? pivots.earBack.y) - 50) * unit;
    const fb1Ox = ((frondsBack?.[1]?.pivot.x ?? pivots.earBack.x) - 50) * unit;
    const fb1Oy = ((frondsBack?.[1]?.pivot.y ?? pivots.earBack.y) - 50) * unit;
    const fb2Ox = ((frondsBack?.[2]?.pivot.x ?? pivots.earBack.x) - 50) * unit;
    const fb2Oy = ((frondsBack?.[2]?.pivot.y ?? pivots.earBack.y) - 50) * unit;
    const ff0Ox = ((frondsFront?.[0]?.pivot.x ?? pivots.earFront.x) - 50) * unit;
    const ff0Oy = ((frondsFront?.[0]?.pivot.y ?? pivots.earFront.y) - 50) * unit;
    const ff1Ox = ((frondsFront?.[1]?.pivot.x ?? pivots.earFront.x) - 50) * unit;
    const ff1Oy = ((frondsFront?.[1]?.pivot.y ?? pivots.earFront.y) - 50) * unit;
    const ff2Ox = ((frondsFront?.[2]?.pivot.x ?? pivots.earFront.x) - 50) * unit;
    const ff2Oy = ((frondsFront?.[2]?.pivot.y ?? pivots.earFront.y) - 50) * unit;

    const frondBack0Style = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const r = frondBuf.value[0];
      const yaw = volBuf.value[0];
      const sx = 1 - (yaw > 0 ? yaw * 0.06 : -yaw * 0.03);
      return {
        transform: [
          { translateX: fb0Ox },
          { translateY: fb0Oy },
          { scaleX: sx },
          { rotate: `${r}deg` },
          { translateX: -fb0Ox },
          { translateY: -fb0Oy },
        ],
      };
    });
    const frondBack1Style = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const r = frondBuf.value[1];
      const yaw = volBuf.value[0];
      const sx = 1 - (yaw > 0 ? yaw * 0.08 : -yaw * 0.04);
      return {
        transform: [
          { translateX: fb1Ox },
          { translateY: fb1Oy },
          { scaleX: sx },
          { rotate: `${r}deg` },
          { translateX: -fb1Ox },
          { translateY: -fb1Oy },
        ],
      };
    });
    const frondBack2Style = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const r = frondBuf.value[2];
      const yaw = volBuf.value[0];
      const sx = 1 - (yaw > 0 ? yaw * 0.08 : -yaw * 0.04);
      return {
        transform: [
          { translateX: fb2Ox },
          { translateY: fb2Oy },
          { scaleX: sx },
          { rotate: `${r}deg` },
          { translateX: -fb2Ox },
          { translateY: -fb2Oy },
        ],
      };
    });
    const frondFront0Style = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const r = frondBuf.value[3];
      const yaw = volBuf.value[0];
      const sx = 1 - (yaw < 0 ? -yaw * 0.06 : yaw * 0.03);
      return {
        transform: [
          { translateX: ff0Ox },
          { translateY: ff0Oy },
          { scaleX: sx },
          { rotate: `${r}deg` },
          { translateX: -ff0Ox },
          { translateY: -ff0Oy },
        ],
      };
    });
    const frondFront1Style = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const r = frondBuf.value[4];
      const yaw = volBuf.value[0];
      const sx = 1 - (yaw < 0 ? -yaw * 0.08 : yaw * 0.04);
      return {
        transform: [
          { translateX: ff1Ox },
          { translateY: ff1Oy },
          { scaleX: sx },
          { rotate: `${r}deg` },
          { translateX: -ff1Ox },
          { translateY: -ff1Oy },
        ],
      };
    });
    const frondFront2Style = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const r = frondBuf.value[5];
      const yaw = volBuf.value[0];
      const sx = 1 - (yaw < 0 ? -yaw * 0.08 : yaw * 0.04);
      return {
        transform: [
          { translateX: ff2Ox },
          { translateY: ff2Oy },
          { scaleX: sx },
          { rotate: `${r}deg` },
          { translateX: -ff2Ox },
          { translateY: -ff2Oy },
        ],
      };
    });

    const headFrontVisStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      return { opacity: volBuf.value[4] > 0.5 ? 0 : 1 };
    });

    const headBackVisStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      return { opacity: volBuf.value[4] > 0.5 ? 1 : 0 };
    });

    // Front-torso belly/chin shading fades smoothly right up to ~88° profile (`byCos ∈ [0.02..0.52]`) -> ZERO blank side-profile potato gap on f012/f025!
    // Crisp 100% opaque front-torso / front-foot visibility (eliminates muddy peach alpha crossfading on 3/4 turnaround frames `f12/f24/f25`!)
    const torsoFrontVisStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byCos = Math.cos(volBuf.value[3] * (Math.PI / 2));
      return { opacity: byCos > 0.14 ? 1 : 0 };
    });

    // 3D spherical foreshortening for chest ruff / belly patches on 3/4 turnaround (`f12/f24/f25`) — wraps smoothly around torso cylinder flush with 3/4 facePlane!
    const torsoFrontBeltStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byTheta = volBuf.value[3] * (Math.PI / 2);
      const byCos = Math.cos(byTheta);
      if (byCos <= 0.14) return { opacity: 0 };
      const bySin = Math.sin(byTheta);
      const sx = Math.max(0.32, Math.pow(byCos, 0.58));
      return {
        opacity: 1,
        transform: [{ translateX: bySin * 10.2 * unit }, { scaleX: sx }],
      };
    });

    // Back-torso volume & dorsal markings lock cleanly to exact `byCos <= 0.14` back-view handoff (ZERO `f13->f14` highlight pop!)
    const torsoBackVisStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const byCos = Math.cos(volBuf.value[3] * (Math.PI / 2));
      return { opacity: byCos <= 0.14 ? 1 : 0 };
    });

    // Inner-ear front-only culling locked 100% to `FaceRig` front/back flip (`volBuf[4] > 0.5`) so `f024` NEVER renders back-of-ears on a front-facing head!
    const earInnerVisStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      return { opacity: volBuf.value[4] > 0.5 ? 0 : 1 };
    });

    // Far-cheek whisker culling: left whiskers (`hideOnYawSide='right'`) fade when turning right; right whiskers (`hideOnYawSide='left'`) fade when turning left (`f025`)!
    const whiskerHideRightVisStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      if (volBuf.value[4] > 0.5) return { opacity: 0 };
      const t = (0.56 - volBuf.value[0]) / 0.34;
      const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
      return { opacity: c * c * (3 - 2 * c) };
    });

    const whiskerHideLeftVisStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      if (volBuf.value[4] > 0.5) return { opacity: 0 };
      const t = (0.56 + volBuf.value[0]) / 0.34;
      const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
      return { opacity: c * c * (3 - 2 * c) };
    });

    const snoutParallaxStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const v = volBuf.value;
      const f = faceBuf.value;
      // Lock nose/snout & yaw-projected forehead brow pips 100% to FaceRig's spherical `faceTx` + `faceScaleX`!
      const snoutTx = f[FACE_BUF.faceTx] + v[0] * 1.1;
      const snoutSx = f[FACE_BUF.faceScaleX];
      return {
        opacity: v[4] > 0.5 ? 0 : 1,
        transform: [
          { translateX: snoutTx * unit },
          { translateY: f[FACE_BUF.faceTy] * unit },
          { scaleX: snoutSx },
        ],
      };
    });

    // Penguin 2-Part Articulated Opening Beak Styles — strictly symmetric vertical parting (ZERO right-corner rotation gap!)
    const beakOx = (mouthSocket.x - 50) * unit;
    const beakOy = (mouthSocket.y - 50) * unit;
    const beakUpperStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const open = faceBuf.value[FACE_BUF.mouthOpen];
      return {
        transform: [
          { translateX: beakOx },
          { translateY: -open * 1.15 * unit + beakOy },
          { translateX: -beakOx },
          { translateY: -beakOy },
        ],
      };
    });

    const beakLowerStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const open = faceBuf.value[FACE_BUF.mouthOpen];
      return {
        transform: [
          { translateX: beakOx },
          { translateY: open * 2.1 * unit + beakOy },
          { scaleY: 1 + open * 0.14 },
          { translateX: -beakOx },
          { translateY: -beakOy },
        ],
      };
    });

    const beakCavityStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const open = faceBuf.value[FACE_BUF.mouthOpen];
      const show = open > 0.08 ? Math.min(1, (open - 0.08) * 5) : 0;
      return {
        opacity: show,
        transform: [
          { translateX: beakOx },
          { translateY: open * 0.55 * unit + beakOy },
          { scaleX: 0.84 + open * 0.2 },
          { scaleY: 0.2 + open * 0.96 },
          { translateX: -beakOx },
          { translateY: -beakOy },
        ],
      };
    });

    const eyesOx = (sockets.eyes.x - 50) * unit;
    const eyesOy = (sockets.eyes.y - 50) * unit;
    const eyewearParallaxStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const v = volBuf.value;
      // Scale normalized 0..1 eyewearPeek (emoteClips & reactions) cleanly to bold 3.8u nose-peek drop!
      const rawPeek = v[5];
      const peek = rawPeek <= 1.5 ? rawPeek * 3.8 : rawPeek;
      const sx = 0.8 + 0.2 * Math.max(0, v[1]);
      return {
        opacity: v[4] > 0.5 ? 0 : 1,
        transform: [
          { translateX: v[0] * 8.4 * unit + eyesOx },
          { translateY: (v[2] * 5.2 + peek) * unit + eyesOy },
          { rotate: `${peek * 1.3}deg` },
          { scaleX: sx },
          { translateX: -eyesOx },
          { translateY: -eyesOy },
        ],
      };
    });

    const lensGlintStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const g = volBuf.value[7];
      if (g >= 0.99) {
        return { opacity: 0, transform: [{ translateX: -12 * unit }] };
      }
      const op = g < 0.2 ? (g / 0.2) * 0.75 : (1 - (g - 0.2) / 0.8) * 0.75;
      return {
        opacity: op,
        transform: [{ translateX: (-10 + g * 20) * unit }],
      };
    });

    // Propeller Beanie live 60fps spinning blades anchored at the propeller hub!
    const hatAnimAnchor = useMemo(() => {
      if (hatItem?.animatedAnchor) return hatItem.animatedAnchor(sockets);
      return { x: sockets.hat.x, y: sockets.hat.y - 11.4 };
    }, [hatItem, sockets]);
    const propHubOx = (hatAnimAnchor.x - 50) * unit;
    const propHubOy = (hatAnimAnchor.y - 50) * unit;
    const hatAnimatedMode = hatItem?.animatedMode ?? 'spin_propeller';

    const hatAnimatedStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0) return { opacity: 0 };
      const rad = volBuf.value[6];
      if (hatAnimatedMode === 'bob_float') {
        return {
          transform: [{ translateY: Math.sin(rad * 0.35) * 1.8 * unit }],
        };
      }
      // True horizontal perspective propeller foreshortening (`|scaleX| >= 0.16` so blades visibly spin on every beat!)
      const sx = Math.cos(rad);
      const absSx = Math.abs(sx);
      const magSx = 0.16 + 0.84 * absSx;
      const clampedSx = sx < 0 ? -magSx : magSx;
      const edgeFlatY = 0.68 + 0.32 * absSx;
      const tiltDeg = Math.sin(rad) * 4.5;
      return {
        transform: [
          { translateX: propHubOx },
          { translateY: propHubOy },
          { rotate: `${tiltDeg}deg` },
          { scaleX: clampedSx },
          { scaleY: edgeFlatY },
          { translateX: -propHubOx },
          { translateY: -propHubOy },
        ],
      };
    });

    /* -------------------------------------------------------------------- */
    /* Resolve Declarative Parts & Cosmetics (Memoized)                     */
    /* -------------------------------------------------------------------- */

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

    const hasArticulatedBeak = Boolean(character.parts.beakUpper || character.parts.beakLower);

    const resolvedParts = useMemo(
      () => resolveRigParts(character, equipped, colorOverrides, partCtx, effectivePawL, effectivePawR),
      [character, equipped, colorOverrides, partCtx, effectivePawL, effectivePawR]
    );

    const stageTransform = useMemo<ViewStyle>(
      () => computeStageTransform(character, closeup, size),
      [character, closeup, size]
    );

    const earMode = sockets.hat.earMode;

    const earBackLayer = (
      <Animated.View style={[StyleSheet.absoluteFill, earBackStyle]}>
        {hasFronds && frondsBack ? (
          <>
            {frondsBack[0] && (
              <Animated.View style={[StyleSheet.absoluteFill, frondBack0Style]}>
                <RigSvgLayer
                  shapes={frondsBack[0].shapes}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="earb0"
                />
              </Animated.View>
            )}
            {frondsBack[1] && (
              <Animated.View style={[StyleSheet.absoluteFill, frondBack1Style]}>
                <RigSvgLayer
                  shapes={frondsBack[1].shapes}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="earb1"
                />
              </Animated.View>
            )}
            {frondsBack[2] && (
              <Animated.View style={[StyleSheet.absoluteFill, frondBack2Style]}>
                <RigSvgLayer
                  shapes={frondsBack[2].shapes}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="earb2"
                />
              </Animated.View>
            )}
          </>
        ) : (
          <>
            <RigSvgLayer
              shapes={resolvedParts.earBackBaseShapes}
              extraNode={resolvedParts.earBack.customNode}
              palette={character.palette}
              silhouette={silhouette}
              uid={uid}
              layerTag="earb"
            />
            {!silhouette && resolvedParts.earBackFrontShapes.length > 0 && (
              <Animated.View style={[StyleSheet.absoluteFill, earInnerVisStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.earBackFrontShapes}
                  palette={character.palette}
                  silhouette={false}
                  uid={uid}
                  layerTag="earbi"
                />
              </Animated.View>
            )}
          </>
        )}
      </Animated.View>
    );

    const earFrontLayer = (
      <Animated.View style={[StyleSheet.absoluteFill, earFrontStyle]}>
        {hasFronds && frondsFront ? (
          <>
            {frondsFront[0] && (
              <Animated.View style={[StyleSheet.absoluteFill, frondFront0Style]}>
                <RigSvgLayer
                  shapes={frondsFront[0].shapes}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="earf0"
                />
              </Animated.View>
            )}
            {frondsFront[1] && (
              <Animated.View style={[StyleSheet.absoluteFill, frondFront1Style]}>
                <RigSvgLayer
                  shapes={frondsFront[1].shapes}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="earf1"
                />
              </Animated.View>
            )}
            {frondsFront[2] && (
              <Animated.View style={[StyleSheet.absoluteFill, frondFront2Style]}>
                <RigSvgLayer
                  shapes={frondsFront[2].shapes}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="earf2"
                />
              </Animated.View>
            )}
          </>
        ) : (
          <>
            <RigSvgLayer
              shapes={resolvedParts.earFrontBaseShapes}
              extraNode={resolvedParts.earFront.customNode}
              palette={character.palette}
              silhouette={silhouette}
              uid={uid}
              layerTag="earf"
            />
            {!silhouette && resolvedParts.earFrontFrontShapes.length > 0 && (
              <Animated.View style={[StyleSheet.absoluteFill, earInnerVisStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.earFrontFrontShapes}
                  palette={character.palette}
                  silhouette={false}
                  uid={uid}
                  layerTag="earfi"
                />
              </Animated.View>
            )}
          </>
        )}
      </Animated.View>
    );

    const hatBackLayer =
      resolvedParts.hatBackShapes.length > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, hatBackStyle]}>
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
      resolvedParts.hatFrontShapes.length > 0 || resolvedParts.hatAnimatedShapes.length > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, hatFrontStyle]}>
          {resolvedParts.hatFrontShapes.length > 0 && (
            <RigSvgLayer
              shapes={resolvedParts.hatFrontShapes}
              palette={character.palette}
              silhouette={silhouette}
              uid={uid}
              layerTag="hatf"
            />
          )}
          {resolvedParts.hatAnimatedShapes.length > 0 && (
            <Animated.View style={[StyleSheet.absoluteFill, hatAnimatedStyle]}>
              <RigSvgLayer
                shapes={resolvedParts.hatAnimatedShapes}
                palette={character.palette}
                silhouette={silhouette}
                uid={uid}
                layerTag="hata"
              />
            </Animated.View>
          )}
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
          <Animated.View style={[StyleSheet.absoluteFill, shadowStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Ellipse cx={50} cy={91.5} rx={32} ry={5.8} fill={MOCHI_GROUND_SHADOW} opacity={1} />
            </Svg>
          </Animated.View>
        )}

        <View
          style={[
            StyleSheet.absoluteFill,
            stageTransform,
            (shouldRunLiveLoop || shouldLightweightBreathe) && WEB_WILL_CHANGE,
          ]}
        >
          {/* 0. GROUND DUST PUFFS (strictly BEHIND feet & tail -> ZERO ink bleaching!) */}
          <RigVfxLayer
            vfxBuf={vfxBuf}
            frameTick={frameTick}
            unit={unit}
            silhouette={silhouette}
            lightweight={lightweight}
            layer="ground"
          />

          {/* A. BACK HIPS: Back-Mounted Hero Cape FIRST (deepest backdrop), then Tail under EXACT same `hipsUpper + torso` parent as `tailBackViewStyle`! */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              lightweight ? lightweightHipsStyle : hipsUpperStyle,
            ]}
          >
            {resolvedParts.capeBackShapes.length > 0 && (
              <Animated.View style={[StyleSheet.absoluteFill, torsoBackMirrorStyle]}>
                <Animated.View style={[StyleSheet.absoluteFill, capeStyle]}>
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

            <Animated.View style={[StyleSheet.absoluteFill, torsoBackMirrorStyle]}>
              <Animated.View style={[StyleSheet.absoluteFill, tailStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.tail.shapes}
                  extraNode={resolvedParts.tail.customNode}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="tail"
                />
              </Animated.View>
            </Animated.View>
          </Animated.View>

          {/* B1. PASS 1 (UNIFIED BODY SILHOUETTE INK): World-Space Leg Outlines */}
          <Animated.View style={[StyleSheet.absoluteFill, legBackWorldStyle]}>
            <RigSvgLayer
              shapes={resolvedParts.legBack.shapes}
              extraNode={liveArmSpec ? undefined : resolvedParts.legBack.customNode}
              palette={character.palette}
              silhouette={silhouette}
              uid={uid}
              layerTag={liveArmSpec ? 'legbi' : 'legb'}
              renderMode={liveArmSpec ? 'ink' : 'all'}
              inkExpandWidth={3.6}
            />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, legFrontWorldStyle]}>
            <RigSvgLayer
              shapes={resolvedParts.legFront.shapes}
              extraNode={liveArmSpec ? undefined : resolvedParts.legFront.customNode}
              palette={character.palette}
              silhouette={silhouette}
              uid={uid}
              layerTag={liveArmSpec ? 'legfi' : 'legf'}
              renderMode={liveArmSpec ? 'ink' : 'all'}
              inkExpandWidth={3.6}
            />
          </Animated.View>

          {/* C1. PASS 1 + PASS 2 BASE: Arm Under-Ink + Closed Torso Ink + Torso Fill */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              lightweight ? lightweightHipsStyle : hipsUpperStyle,
            ]}
          >
            <Animated.View style={[StyleSheet.absoluteFill, torsoStyle]}>
              {liveArmSpec && (
                <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                  <LiveArmLayer
                    side={-1}
                    spec={liveArmSpec}
                    armBuf={armBuf}
                    frameTick={frameTick}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    staticArmBuf={staticArmBuf}
                    pass="under"
                  />
                  <LiveArmLayer
                    side={1}
                    spec={liveArmSpec}
                    armBuf={armBuf}
                    frameTick={frameTick}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    staticArmBuf={staticArmBuf}
                    pass="under"
                    suppressFingers={hasPropEquipped}
                  />
                </Animated.View>
              )}

              <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.torsoBaseShapes}
                  extraNode={liveArmSpec ? undefined : resolvedParts.torsoExtra}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag={liveArmSpec ? 'torsoi' : 'torso'}
                  renderMode={liveArmSpec ? 'ink' : 'all'}
                  inkExpandWidth={4.1}
                />
              </Animated.View>

              {liveArmSpec && (
                <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.torsoBaseShapes}
                    extraNode={resolvedParts.torsoExtra}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="torsof"
                    renderMode="bodyFill"
                  />
                  {(liveArmSpec.restBaseDeg ?? -14) >= 20 && (
                    <>
                      <LiveArmLayer
                        side={-1}
                        spec={liveArmSpec}
                        armBuf={armBuf}
                        frameTick={frameTick}
                        palette={character.palette}
                        silhouette={silhouette}
                        uid={uid}
                        staticArmBuf={staticArmBuf}
                        pass="fill"
                      />
                      <LiveArmLayer
                        side={1}
                        spec={liveArmSpec}
                        armBuf={armBuf}
                        frameTick={frameTick}
                        palette={character.palette}
                        silhouette={silhouette}
                        uid={uid}
                        staticArmBuf={staticArmBuf}
                        pass="fill"
                        suppressFingers={hasPropEquipped}
                      />
                    </>
                  )}
                  <Animated.View style={[StyleSheet.absoluteFill, torsoFrontBeltStyle]}>
                    <RigSvgLayer
                      shapes={resolvedParts.torsoBaseShapes}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="torsoff"
                      renderMode="frontFill"
                    />
                  </Animated.View>
                  <Animated.View style={[StyleSheet.absoluteFill, torsoBackVisStyle]}>
                    <RigSvgLayer
                      shapes={resolvedParts.torsoBaseShapes}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="torsob"
                      renderMode="backFill"
                    />
                  </Animated.View>
                </Animated.View>
              )}
            </Animated.View>
          </Animated.View>

          {/* B2. PASS 2 CONTINUED (UNIFIED BODY FILLS): World-Space Leg Fills */}
          {liveArmSpec && !silhouette && (
            <>
              <Animated.View style={[StyleSheet.absoluteFill, legBackWorldStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.legBack.shapes}
                  extraNode={resolvedParts.legBack.customNode}
                  palette={character.palette}
                  silhouette={false}
                  uid={uid}
                  layerTag="legbf"
                  renderMode="bodyFill"
                />
                <Animated.View style={[StyleSheet.absoluteFill, torsoFrontVisStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.legBack.shapes}
                    palette={character.palette}
                    silhouette={false}
                    uid={uid}
                    layerTag="legbff"
                    renderMode="frontFill"
                  />
                </Animated.View>
                <Animated.View style={[StyleSheet.absoluteFill, torsoBackVisStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.legBack.shapes}
                    palette={character.palette}
                    silhouette={false}
                    uid={uid}
                    layerTag="legbfb"
                    renderMode="backFill"
                  />
                </Animated.View>
              </Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, legFrontWorldStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.legFront.shapes}
                  extraNode={resolvedParts.legFront.customNode}
                  palette={character.palette}
                  silhouette={false}
                  uid={uid}
                  layerTag="legff"
                  renderMode="bodyFill"
                />
                <Animated.View style={[StyleSheet.absoluteFill, torsoFrontVisStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.legFront.shapes}
                    palette={character.palette}
                    silhouette={false}
                    uid={uid}
                    layerTag="legfff"
                    renderMode="frontFill"
                  />
                </Animated.View>
                <Animated.View style={[StyleSheet.absoluteFill, torsoBackVisStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.legFront.shapes}
                    palette={character.palette}
                    silhouette={false}
                    uid={uid}
                    layerTag="legffb"
                    renderMode="backFill"
                  />
                </Animated.View>
              </Animated.View>
            </>
          )}

          {/* C2. OUTFIT -> PASS 2/3 ARMS -> BACK-VIEW TAIL -> NECK -> 2.5D HEAD -> PROPS */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              lightweight ? lightweightHipsStyle : hipsUpperStyle,
            ]}
          >
            <Animated.View style={[StyleSheet.absoluteFill, torsoStyle]}>
              {resolvedParts.outfitTorsoShapes.length > 0 && (
                <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.outfitTorsoShapes}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="outfit"
                  />
                </Animated.View>
              )}
              {!silhouette && battleWear.mountDamage && (
                <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                  <Animated.View style={[StyleSheet.absoluteFill, torsoFrontVisStyle]}>
                    <AnimatedRigTorsoScuffs
                      layout={battleWearLayout}
                      showScuffed={battleWear.showScuffed}
                      showBattered={battleWear.showBattered}
                      damagePresence={battleWear.damagePresence}
                    />
                  </Animated.View>
                </Animated.View>
              )}

              {liveArmSpec && (liveArmSpec.restBaseDeg ?? -14) < 20 && (
                <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                  <LiveArmLayer
                    side={-1}
                    spec={liveArmSpec}
                    armBuf={armBuf}
                    frameTick={frameTick}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    staticArmBuf={staticArmBuf}
                    pass="fill"
                  />
                  <LiveArmLayer
                    side={1}
                    spec={liveArmSpec}
                    armBuf={armBuf}
                    frameTick={frameTick}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    staticArmBuf={staticArmBuf}
                    pass="fill"
                    suppressFingers={hasPropEquipped}
                  />
                  <LiveArmLayer
                    side={-1}
                    spec={liveArmSpec}
                    armBuf={armBuf}
                    frameTick={frameTick}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    staticArmBuf={staticArmBuf}
                    pass="detail"
                  />
                  <LiveArmLayer
                    side={1}
                    spec={liveArmSpec}
                    armBuf={armBuf}
                    frameTick={frameTick}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    staticArmBuf={staticArmBuf}
                    pass="detail"
                    suppressFingers={hasPropEquipped}
                  />
                </Animated.View>
              )}

              <Animated.View style={[StyleSheet.absoluteFill, tailBackViewStyle]}>
                <RigSvgLayer
                  shapes={resolvedParts.tailBack.shapes}
                  extraNode={resolvedParts.tailBack.customNode}
                  palette={character.palette}
                  silhouette={silhouette}
                  uid={uid}
                  layerTag="tailbk"
                />
              </Animated.View>
              {hasCustomTailBackCenter && (
                <Animated.View style={[StyleSheet.absoluteFill, tailBackCenterStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.tailBackCenter.shapes}
                    extraNode={resolvedParts.tailBackCenter.customNode}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="tailbkc"
                  />
                </Animated.View>
              )}

              {resolvedParts.outfitNeckShapes.length > 0 && (
                <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.outfitNeckShapes}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="outfitn"
                  />
                </Animated.View>
              )}

              {resolvedParts.neckOverlayShapes.length > 0 && (
                <Animated.View style={[StyleSheet.absoluteFill, neckStyle]}>
                  <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                    <RigSvgLayer
                      shapes={resolvedParts.neckOverlayShapes}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="neck"
                    />
                  </Animated.View>
                </Animated.View>
              )}

              <Animated.View style={[StyleSheet.absoluteFill, headStyle]}>
                {earMode === 'behind' && earBackLayer}
                {earMode === 'behind' && earFrontLayer}
                {hatBackLayer}
                {earMode !== 'behind' && earBackLayer}
                {earMode === 'between' && earFrontLayer}

                <Animated.View style={[StyleSheet.absoluteFill, headBackVisStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.headBack.shapes}
                    extraNode={resolvedParts.headBack.customNode}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="headbk"
                  />
                  {!silhouette && battleWear.showCritical && (
                    <AnimatedRigHeadGauze
                      layout={battleWearLayout}
                      damagePresence={battleWear.damagePresence}
                      badgePop={battleWear.badgePop}
                      backView
                    />
                  )}
                </Animated.View>

                <Animated.View style={[StyleSheet.absoluteFill, headFrontVisStyle]}>
                  <RigSvgLayer
                    shapes={resolvedParts.headShapes}
                    extraNode={resolvedParts.headExtra}
                    palette={character.palette}
                    silhouette={silhouette}
                    uid={uid}
                    layerTag="head"
                    renderMode={silhouette ? 'all' : 'fill'}
                  />
                  {!silhouette && resolvedParts.headFacePlaneShapes.length > 0 && (
                    <Animated.View style={[StyleSheet.absoluteFill, snoutParallaxStyle]}>
                      <RigSvgLayer
                        shapes={resolvedParts.headFacePlaneShapes}
                        palette={character.palette}
                        silhouette={false}
                        uid={uid}
                        layerTag="headfp"
                      />
                    </Animated.View>
                  )}
                  {!silhouette && (
                    <FaceRig
                      emotion={resolvedEmotion}
                      eyeStyle={resolvedEyeStyle}
                      cheekStyle={character.cheekStyle ?? 'oval'}
                      sockets={sockets}
                      palette={character.palette}
                      faceBuf={faceBuf}
                      volBuf={volBuf}
                      frameTick={frameTick}
                      unit={unit}
                      hasArticulatedBeak={hasArticulatedBeak}
                      hasEyewear={resolvedParts.eyewearShapes.length > 0}
                      hasOpaqueEyewear={resolvedParts.hasOpaqueEyewear}
                      blinkStageOverride={blinkStageOverride}
                      compact={isCompact}
                      silhouette={silhouette}
                    />
                  )}
                  {!silhouette && (
                    <RigSvgLayer
                      shapes={resolvedParts.headShapes}
                      palette={character.palette}
                      silhouette={false}
                      uid={uid}
                      layerTag="headk"
                      renderMode="strokeOnly"
                    />
                  )}
                  {resolvedParts.headHideRightShapes.length > 0 && (
                    <Animated.View style={[StyleSheet.absoluteFill, whiskerHideRightVisStyle]}>
                      <RigSvgLayer
                        shapes={resolvedParts.headHideRightShapes}
                        palette={character.palette}
                        silhouette={silhouette}
                        uid={uid}
                        layerTag="whkl"
                      />
                    </Animated.View>
                  )}
                  {resolvedParts.headHideLeftShapes.length > 0 && (
                    <Animated.View style={[StyleSheet.absoluteFill, whiskerHideLeftVisStyle]}>
                      <RigSvgLayer
                        shapes={resolvedParts.headHideLeftShapes}
                        palette={character.palette}
                        silhouette={silhouette}
                        uid={uid}
                        layerTag="whkr"
                      />
                    </Animated.View>
                  )}
                  {!silhouette && (battleWear.mountDamage || battleWear.mountKO) && (
                    <View
                      style={StyleSheet.absoluteFill}
                      pointerEvents="none"
                      testID={`fighter-damage-${healthState}`}
                    >
                      {battleWear.showCritical && (
                        <AnimatedRigHeadGauze
                          layout={battleWearLayout}
                          damagePresence={battleWear.damagePresence}
                          badgePop={battleWear.badgePop}
                        />
                      )}
                      {battleWear.mountDamage && (
                        <Animated.View style={[StyleSheet.absoluteFill, snoutParallaxStyle]}>
                          <AnimatedRigFacePlasters
                            layout={battleWearLayout}
                            showScuffed={battleWear.showScuffed}
                            showBrowPlaster={battleWear.showBattered && !battleWear.showCritical}
                            damagePresence={battleWear.damagePresence}
                            badgePop={battleWear.badgePop}
                          />
                        </Animated.View>
                      )}
                      {battleWear.showSweat && (
                        <AnimatedRigSweatDrop
                          layout={battleWearLayout}
                          faceBuf={faceBuf}
                          frameTick={frameTick}
                          unit={unit}
                          motionEnabled={shouldRunLiveLoop}
                          damagePresence={battleWear.damagePresence}
                        />
                      )}
                    </View>
                  )}
                </Animated.View>

                {(resolvedParts.snoutOverlay.shapes.length > 0 ||
                  resolvedParts.snoutOverlay.customNode) && (
                  <Animated.View style={[StyleSheet.absoluteFill, snoutParallaxStyle]}>
                    <RigSvgLayer
                      shapes={resolvedParts.snoutOverlay.shapes}
                      extraNode={resolvedParts.snoutOverlay.customNode}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="snout"
                    />
                  </Animated.View>
                )}

                {hasArticulatedBeak && (
                  <Animated.View style={[StyleSheet.absoluteFill, snoutParallaxStyle]}>
                    {!silhouette && (
                      <Animated.View style={[StyleSheet.absoluteFill, beakCavityStyle]}>
                        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
                          <Ellipse
                            cx={mouthSocket.x}
                            cy={mouthSocket.y + 0.65}
                            rx={6.35}
                            ry={3.2}
                            fill="#A54346"
                            stroke={MOCHI_INK}
                            strokeWidth={2.05}
                          />
                          <Ellipse cx={mouthSocket.x} cy={mouthSocket.y + 1.9} rx={3.1} ry={1.45} fill="#E4888A" />
                        </Svg>
                      </Animated.View>
                    )}
                    {resolvedParts.beakLower.shapes.length > 0 && (
                      <Animated.View style={[StyleSheet.absoluteFill, beakLowerStyle]}>
                        <RigSvgLayer
                          shapes={resolvedParts.beakLower.shapes}
                          extraNode={resolvedParts.beakLower.customNode}
                          palette={character.palette}
                          silhouette={silhouette}
                          uid={uid}
                          layerTag="beakl"
                        />
                      </Animated.View>
                    )}
                    {resolvedParts.beakUpper.shapes.length > 0 && (
                      <Animated.View style={[StyleSheet.absoluteFill, beakUpperStyle]}>
                        <RigSvgLayer
                          shapes={resolvedParts.beakUpper.shapes}
                          extraNode={resolvedParts.beakUpper.customNode}
                          palette={character.palette}
                          silhouette={silhouette}
                          uid={uid}
                          layerTag="beaku"
                        />
                      </Animated.View>
                    )}
                  </Animated.View>
                )}

                {resolvedParts.eyewearShapes.length > 0 && (
                  <Animated.View style={[StyleSheet.absoluteFill, eyewearParallaxStyle]}>
                    <RigSvgLayer
                      shapes={resolvedParts.eyewearShapes}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="eye"
                    />
                    {!silhouette && resolvedParts.eyewearAnimatedShapes.length > 0 && (
                      <Animated.View style={[StyleSheet.absoluteFill, lensGlintStyle]}>
                        <RigSvgLayer
                          shapes={resolvedParts.eyewearAnimatedShapes}
                          palette={character.palette}
                          silhouette={silhouette}
                          uid={uid}
                          layerTag="eyeg"
                        />
                      </Animated.View>
                    )}
                  </Animated.View>
                )}

                {hatFrontLayer}
                {earMode === 'front' && earFrontLayer}
                {!silhouette && battleWear.mountKO && (
                  <AnimatedRigKoHalo
                    layout={battleWearLayout}
                    faceBuf={faceBuf}
                    frameTick={frameTick}
                    unit={unit}
                    motionEnabled={shouldRunLiveLoop}
                    koPresence={battleWear.koPresence}
                  />
                )}
              </Animated.View>

              {liveArmSpec ? (
                <>
                  {resolvedParts.outfitArmBackShapes.length > 0 && (
                    <Animated.View style={[StyleSheet.absoluteFill, armBackStyle]}>
                      <RigSvgLayer
                        shapes={resolvedParts.outfitArmBackShapes}
                        palette={character.palette}
                        silhouette={silhouette}
                        uid={uid}
                        layerTag="oarmb"
                      />
                    </Animated.View>
                  )}
                  {resolvedParts.outfitArmFrontShapes.length > 0 && (
                    <Animated.View style={[StyleSheet.absoluteFill, armFrontStyle]}>
                      <RigSvgLayer
                        shapes={resolvedParts.outfitArmFrontShapes}
                        palette={character.palette}
                        silhouette={silhouette}
                        uid={uid}
                        layerTag="oarmf"
                      />
                    </Animated.View>
                  )}
                  {resolvedParts.propShapes.length > 0 && (
                    <Animated.View style={[StyleSheet.absoluteFill, bodyYawStyle]}>
                      <Animated.View style={[StyleSheet.absoluteFill, livePropStyle]}>
                        <RigSvgLayer
                          shapes={resolvedParts.propShapes}
                          palette={character.palette}
                          silhouette={silhouette}
                          uid={uid}
                          layerTag="prop"
                        />
                      </Animated.View>
                    </Animated.View>
                  )}
                </>
              ) : (
                <>
                  <Animated.View style={[StyleSheet.absoluteFill, armBackStyle]}>
                    <RigSvgLayer
                      shapes={resolvedParts.armBackShapes}
                      extraNode={resolvedParts.armBackExtra}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="armb"
                    />
                    {(resolvedParts.forearmBack.shapes.length > 0 || resolvedParts.forearmBack.customNode) && (
                      <Animated.View style={[StyleSheet.absoluteFill, forearmBackStyle]}>
                        <RigSvgLayer
                          shapes={resolvedParts.forearmBack.shapes}
                          extraNode={resolvedParts.forearmBack.customNode}
                          palette={character.palette}
                          silhouette={silhouette}
                          uid={uid}
                          layerTag="foreb"
                        />
                      </Animated.View>
                    )}
                  </Animated.View>

                  <Animated.View style={[StyleSheet.absoluteFill, armFrontStyle]}>
                    <RigSvgLayer
                      shapes={resolvedParts.armFrontShapes}
                      extraNode={resolvedParts.armFrontExtra}
                      palette={character.palette}
                      silhouette={silhouette}
                      uid={uid}
                      layerTag="armf"
                    />
                    <Animated.View style={[StyleSheet.absoluteFill, forearmFrontStyle]}>
                      {(resolvedParts.forearmFront.shapes.length > 0 || resolvedParts.forearmFront.customNode) && (
                        <RigSvgLayer
                          shapes={resolvedParts.forearmFront.shapes}
                          extraNode={resolvedParts.forearmFront.customNode}
                          palette={character.palette}
                          silhouette={silhouette}
                          uid={uid}
                          layerTag="foref"
                        />
                      )}
                      {resolvedParts.propShapes.length > 0 && (
                        <Animated.View style={[StyleSheet.absoluteFill, propStyle]}>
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
                </>
              )}
            </Animated.View>
          </Animated.View>

          {/* D. AIR MOTION VFX LAYER */}
          <RigVfxLayer
            vfxBuf={vfxBuf}
            frameTick={frameTick}
            unit={unit}
            silhouette={silhouette}
            lightweight={lightweight}
            layer="air"
          />
        </View>
      </View>
    );
  }
);

export const SkeletalRigRenderer: React.FC<SkeletalRigRendererProps> = memo(
  function SkeletalRigRenderer(props) {
    const animate = props.animate ?? true;
    const lightweight = props.lightweight ?? false;
    const hasDynamicCue =
      props.reaction != null ||
      props.emote != null ||
      props.scrubEmoteProgress !== undefined;

    const wantAnimated = (animate && !lightweight) || hasDynamicCue;
    const wantLightweight = animate && lightweight && !hasDynamicCue;

    // Preserve the richest already-mounted renderer tier so transient pauses (e.g. opening
    // Settings / Style Store / Pause over Home or Battle with `animate={!paused}`) pause the
    // existing loop in-place instead of unmounting & remounting the full 16-bone skeletal rig.
    // Static-from-mount rigs still render `StaticSkeletalRigRenderer` with zero Reanimated hooks.
    const [mountedTier, setMountedTier] = useState<'static' | 'lightweight' | 'animated'>(() =>
      wantAnimated ? 'animated' : wantLightweight ? 'lightweight' : 'static'
    );
    const activeTier: 'static' | 'lightweight' | 'animated' =
      wantAnimated || mountedTier === 'animated'
        ? 'animated'
        : wantLightweight || mountedTier === 'lightweight'
          ? 'lightweight'
          : 'static';

    useEffect(() => {
      if (activeTier !== mountedTier) {
        setMountedTier(activeTier);
      }
    }, [activeTier, mountedTier]);

    if (activeTier === 'static') {
      return <StaticSkeletalRigRenderer {...props} />;
    }
    if (activeTier === 'lightweight') {
      return <LightweightSkeletalRigRenderer {...props} />;
    }
    return <AnimatedSkeletalRigRenderer {...props} />;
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
    ...StyleSheet.absoluteFillObject,
    overflow: 'visible',
  },
});
