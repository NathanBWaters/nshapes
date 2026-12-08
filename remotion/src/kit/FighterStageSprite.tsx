import React, { useId, useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { getCharacterAppearance } from '@/rig/characters';
import { getCosmeticById, resolveCosmeticColors } from '@/rig/cosmetics';
import { taperedSpiralPath, taperedWaveMouthPath } from '@/rig/ink';
import {
  MOCHI_BLUSH,
  MOCHI_GROUND_SHADOW,
  MOCHI_HIGHLIGHT,
  MOCHI_INK,
  resolveMouthSocket,
} from '@/rig/mannequin';
import type {
  CharacterPalette,
  EyeStyleId,
  RigEmotionId,
  RigFillRef,
  RigPartContent,
  RigPartRenderContext,
  RigRadialGradient,
  RigShapeSpec,
  RigToneGradient,
  WardrobeLoadout,
} from '@/rig/types';

/* -------------------------------------------------------------------------- */
/* Pure DOM <svg> Shape Compiler (1:1 faithful to SkeletalRigRenderer.tsx)    */
/* -------------------------------------------------------------------------- */

interface CollectedLinear {
  id: string;
  spec: RigToneGradient;
}

interface CollectedRadial {
  id: string;
  spec: RigRadialGradient;
}

function collectGradients(
  shapes: readonly RigShapeSpec[],
  prefix: string,
  linears: CollectedLinear[],
  radials: CollectedRadial[],
  map: Map<RigShapeSpec, string>,
): void {
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.kind === 'group') {
      collectGradients(s.children, prefix, linears, radials, map);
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
  gradId: string | undefined,
  palette: CharacterPalette,
  primaryGradId: string,
  secondaryGradId: string,
): string {
  if (gradId) return `url(#${gradId})`;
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

function resolveStroke(ref: RigFillRef | undefined, palette: CharacterPalette): string {
  if (!ref || ref === 'none' || ref === 'transparent') return 'none';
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

type LayerMode = 'all' | 'fill' | 'strokeOnly';

function renderDomShapes(
  shapes: readonly RigShapeSpec[],
  palette: CharacterPalette,
  primaryGradId: string,
  secondaryGradId: string,
  customGrads: Map<RigShapeSpec, string>,
  keyPrefix: string,
  mode: LayerMode = 'all',
): React.ReactNode {
  return shapes.map((s, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if ('backOnly' in s && s.backOnly) return null;

    if (s.kind === 'rim') {
      if (mode === 'strokeOnly') return null;
      return (
        <path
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

    if (s.kind === 'group') {
      return (
        <g key={key} transform={s.transform} opacity={s.opacity}>
          {renderDomShapes(
            s.children,
            palette,
            primaryGradId,
            secondaryGradId,
            customGrads,
            key,
            mode,
          )}
        </g>
      );
    }

    const isStrokeRibbon = s.fill === 'stroke' || s.kind === 'line';
    const isDecorativeStroke = s.fill === 'none' || s.kind === 'line';
    const hasOutline = !isStrokeRibbon && Boolean(s.stroke && s.stroke !== 'none' && (s.strokeWidth ?? 0) > 0);

    if (mode === 'strokeOnly' && !isStrokeRibbon && !hasOutline) return null;
    if (mode === 'fill' && s.fill === 'stroke') return null;

    const gradId = customGrads.get(s);
    const fill =
      mode === 'strokeOnly' && !isStrokeRibbon
        ? 'none'
        : resolveFill(s.fill, gradId, palette, primaryGradId, secondaryGradId);
    const stroke =
      mode === 'fill' && !isDecorativeStroke ? 'none' : resolveStroke(s.stroke, palette);
    const sw = mode === 'fill' && !isDecorativeStroke ? 0 : s.strokeWidth;

    switch (s.kind) {
      case 'path':
        return (
          <path
            key={key}
            d={s.d}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap={s.lineCap ?? 'round'}
            strokeLinejoin={s.lineJoin ?? 'round'}
            strokeDasharray={s.dashArray}
            opacity={s.opacity}
            transform={s.transform}
          />
        );
      case 'circle':
        return (
          <circle
            key={key}
            cx={s.cx}
            cy={s.cy}
            r={s.r}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={s.dashArray}
            opacity={s.opacity}
            transform={s.transform}
          />
        );
      case 'ellipse':
        return (
          <ellipse
            key={key}
            cx={s.cx}
            cy={s.cy}
            rx={s.rx}
            ry={s.ry}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={s.dashArray}
            opacity={s.opacity}
            transform={s.transform}
          />
        );
      case 'rect':
        return (
          <rect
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
            opacity={s.opacity}
            transform={s.transform}
          />
        );
      case 'polygon':
        return (
          <polygon
            key={key}
            points={s.points}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin={s.lineJoin ?? 'round'}
            opacity={s.opacity}
            transform={s.transform}
          />
        );
      case 'line':
        return (
          <line
            key={key}
            x1={s.x1}
            y1={s.y1}
            x2={s.x2}
            y2={s.y2}
            stroke={stroke}
            strokeWidth={s.strokeWidth}
            strokeLinecap={s.lineCap ?? 'round'}
            strokeDasharray={s.dashArray}
            opacity={s.opacity}
            transform={s.transform}
          />
        );
      case 'star':
        return (
          <polygon
            key={key}
            points={buildStarPoints(s.cx, s.cy, s.outer, s.inner, s.tips ?? 5)}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw ?? 1.6}
            strokeLinejoin="round"
            opacity={s.opacity}
            transform={s.transform}
          />
        );
      case 'sparkle':
        return (
          <path
            key={key}
            d={`M ${s.cx} ${s.cy - s.r} Q ${s.cx} ${s.cy} ${s.cx + s.r} ${s.cy} Q ${s.cx} ${s.cy} ${s.cx} ${s.cy + s.r} Q ${s.cx} ${s.cy} ${s.cx - s.r} ${s.cy} Q ${s.cx} ${s.cy} ${s.cx} ${s.cy - s.r} Z`}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw ?? 1.4}
            strokeLinejoin="round"
            opacity={s.opacity}
            transform={s.transform}
          />
        );
      default:
        return null;
    }
  });
}

function resolvePartShapes(
  content: RigPartContent | undefined,
  ctx: RigPartRenderContext,
): readonly RigShapeSpec[] {
  if (!content) return [];
  if (typeof content === 'function') {
    const out = content(ctx);
    return Array.isArray(out) ? (out as readonly RigShapeSpec[]) : [];
  }
  return content;
}

export interface FighterStageSpriteProps {
  /** Playable fighter name or rig ID (e.g. `'Axolotl'`, `'Orange Tabby'`, `'Panda'`). */
  fighter: string;
  /** Optional Wardrobe loadout (hat, eyewear, neck, outfit, cape, prop, swatches, eyeStyle). */
  wardrobe?: WardrobeLoadout | null;
  /** Render pixel size (square `100×100` mannequin box). */
  size?: number;
  /** Emotional acting pose. */
  emotion?: RigEmotionId;
  /** Facing direction (`1` = right/default, `-1` = mirrored left). */
  facing?: 1 | -1;
  /** Dynamic combat lunge amount (`0..1` forward punch + squash/stretch). */
  lunge?: number;
  /** Dynamic celebratory jump amount (`0..1` vertical cheer hop). */
  cheer?: number;
  /** Optional subtle anime energy aura ring color behind fighter. */
  auraColor?: string;
  /** Show warm taupe grounding oval shadow below feet (default: true). */
  showShadow?: boolean;
  style?: React.CSSProperties;
}

/**
 * Pure frame-driven DOM `<svg>` Mashimaro 16-bone skeletal fighter renderer.
 * Reads TrioEvo's REAL `CHARACTERS_BY_ID` and `COSMETICS_BY_ID` directly — rendering ALL 15 playable
 * fighters and ALL 50 equipped cosmetics + colorway swatches with deterministic Remotion animation!
 */
export const FighterStageSprite: React.FC<FighterStageSpriteProps> = ({
  fighter,
  wardrobe,
  size = 240,
  emotion = 'confident',
  facing = 1,
  lunge = 0,
  cheer = 0,
  auraColor,
  showShadow = true,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rawUid = useId();
  const uid = `rig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const character = useMemo(() => getCharacterAppearance(fighter), [fighter]);
  const tSec = frame / fps;

  // Deterministic idle breathing, gill/ear wave, tail wag, and natural blink
  const breathCycle = Math.max(1.6, character.motion.breathCycleMs / 1000);
  const breathPhase = (tSec * Math.PI * 2) / breathCycle;
  const breathWave = Math.sin(breathPhase);
  const breathScaleY = 1 + breathWave * character.motion.breathIntensity * 1.15;
  const breathScaleX = 1 - breathWave * character.motion.breathIntensity * 0.7;
  const headBobY = breathWave * -0.9 - cheer * 3.8;
  const headTiltDeg =
    Math.sin(tSec * 1.7) * character.motion.idleTiltDeg +
    lunge * 7.5 -
    cheer * 4.5;
  const tailWagDeg =
    Math.sin((tSec * Math.PI * 2) / Math.max(1.2, character.motion.tailCycleMs / 1000)) *
    character.motion.tailWagDeg;
  const earBaseDeg = Math.sin(tSec * 2.4) * character.motion.earSwayDeg;
  const hatBounceY = Math.sin(breathPhase - 0.55) * -0.95 - cheer * 2.6;
  const hatBounceRot = Math.sin(tSec * 1.7 - 0.45) * 2.8 + lunge * 5;

  // Periodic crisp 4-frame blink every ~3.4s
  const blinkMod = tSec % 3.4;
  const isBlinking =
    emotion !== 'victory_proud' &&
    emotion !== 'ecstatic_joy' &&
    emotion !== 'attack_fierce' &&
    blinkMod > 3.24 &&
    blinkMod < 3.36;

  // Resolve equipped cosmetics + colorway swatches
  const resolved = useMemo(() => {
    const sockets = character.sockets;
    const charId = character.id;
    const ctx: RigPartRenderContext = {
      palette: character.palette,
      sockets,
      emotion,
      healthState: 'pristine',
      silhouette: false,
    };

    const hatItem = getCosmeticById(wardrobe?.hat);
    const eyewearItem = getCosmeticById(wardrobe?.eyewear);
    const neckItem = getCosmeticById(wardrobe?.neck);
    const outfitItem = getCosmeticById(wardrobe?.outfit);
    const capeItem = getCosmeticById(wardrobe?.cape);
    const propItem = getCosmeticById(wardrobe?.prop);

    const sw = wardrobe?.swatches ?? {};
    const hatCol = hatItem ? resolveCosmeticColors(hatItem, sw.hat) : null;
    const eyeCol = eyewearItem ? resolveCosmeticColors(eyewearItem, sw.eyewear) : null;
    const neckCol = neckItem ? resolveCosmeticColors(neckItem, sw.neck) : null;
    const outCol = outfitItem ? resolveCosmeticColors(outfitItem, sw.outfit) : null;
    const capeCol = capeItem ? resolveCosmeticColors(capeItem, sw.cape) : null;
    const propCol = propItem ? resolveCosmeticColors(propItem, sw.prop) : null;

    const headAll = [
      ...resolvePartShapes(character.parts.head, ctx),
      ...resolvePartShapes(character.parts.markings, ctx),
      ...resolvePartShapes(character.parts.snoutOrBeak, ctx),
    ];

    const parts = {
      tail: resolvePartShapes(character.parts.tail, ctx),
      legBack: resolvePartShapes(character.parts.legBack, ctx),
      legFront: resolvePartShapes(character.parts.legFront, ctx),
      torso: resolvePartShapes(character.parts.torsoBase, ctx),
      armBack: resolvePartShapes(character.parts.armBack, ctx),
      forearmBack: resolvePartShapes(character.parts.forearmBack, ctx),
      armFront: resolvePartShapes(character.parts.armFront, ctx),
      forearmFront: resolvePartShapes(character.parts.forearmFront, ctx),
      head: headAll,
      snoutOverlay: resolvePartShapes(character.parts.snoutOverlay, ctx),
      beakLower: resolvePartShapes(character.parts.beakLower, ctx),
      beakUpper: resolvePartShapes(character.parts.beakUpper, ctx),
      earBack: resolvePartShapes(character.parts.earBack, ctx),
      earFront: resolvePartShapes(character.parts.earFront, ctx),
      capeBack: capeItem?.renderBack && capeCol ? capeItem.renderBack(sockets, capeCol, charId) : [],
      capeFront: capeItem?.renderFront && capeCol ? capeItem.renderFront(sockets, capeCol, charId) : [],
      neckFront: neckItem?.renderFront && neckCol ? neckItem.renderFront(sockets, neckCol, charId) : [],
      outfitTorso:
        outfitItem?.outfitLayers?.torso && outCol
          ? outfitItem.outfitLayers.torso(sockets, outCol, charId)
          : outfitItem?.renderFront && outCol
            ? outfitItem.renderFront(sockets, outCol, charId)
            : [],
      outfitNeck:
        outfitItem?.outfitLayers?.neck && outCol
          ? outfitItem.outfitLayers.neck(sockets, outCol, charId)
          : [],
      outfitArmBack:
        outfitItem?.outfitLayers?.armBack && outCol
          ? outfitItem.outfitLayers.armBack(sockets, outCol, charId)
          : [],
      outfitArmFront:
        outfitItem?.outfitLayers?.armFront && outCol
          ? outfitItem.outfitLayers.armFront(sockets, outCol, charId)
          : [],
      hatBack: hatItem?.renderBack && hatCol ? hatItem.renderBack(sockets, hatCol, charId) : [],
      hatFront: hatItem?.renderFront && hatCol ? hatItem.renderFront(sockets, hatCol, charId) : [],
      hatAnim: hatItem?.renderAnimated && hatCol ? hatItem.renderAnimated(sockets, hatCol, charId) : [],
      eyewear: eyewearItem?.renderFront && eyeCol ? eyewearItem.renderFront(sockets, eyeCol, charId) : [],
      eyewearAnim:
        eyewearItem?.renderAnimated && eyeCol ? eyewearItem.renderAnimated(sockets, eyeCol, charId) : [],
      propFront: propItem?.renderFront && propCol ? propItem.renderFront(sockets, propCol, charId) : [],
      hasOpaqueEyewear:
        eyewearItem?.id === 'cool_shades' ||
        eyewearItem?.id === 'sunbeam_shades' ||
        eyewearItem?.id === 'starburst_shades' ||
        eyewearItem?.id === 'pixel_shades' ||
        eyewearItem?.id === 'cyber_visor',
    };

    const linears: CollectedLinear[] = [];
    const radials: CollectedRadial[] = [];
    const gradMap = new Map<RigShapeSpec, string>();

    const allBuckets: (readonly RigShapeSpec[])[] = [
      parts.tail,
      parts.legBack,
      parts.legFront,
      parts.torso,
      parts.armBack,
      parts.forearmBack,
      parts.armFront,
      parts.forearmFront,
      parts.head,
      parts.snoutOverlay,
      parts.beakLower,
      parts.beakUpper,
      parts.earBack,
      parts.earFront,
      parts.capeBack,
      parts.capeFront,
      parts.neckFront,
      parts.outfitTorso,
      parts.outfitNeck,
      parts.outfitArmBack,
      parts.outfitArmFront,
      parts.hatBack,
      parts.hatFront,
      parts.hatAnim,
      parts.eyewear,
      parts.eyewearAnim,
      parts.propFront,
      ...(character.parts.earFrondsBack?.map((f) => f.shapes) ?? []),
      ...(character.parts.earFrondsFront?.map((f) => f.shapes) ?? []),
    ];

    for (let i = 0; i < allBuckets.length; i++) {
      collectGradients(allBuckets[i], `${uid}-b${i}`, linears, radials, gradMap);
    }

    return { parts, linears, radials, gradMap };
  }, [character, wardrobe, emotion, uid]);

  const primaryGradId = `${uid}-pri`;
  const secondaryGradId = `${uid}-sec`;
  const blushGradId = `${uid}-blush`;
  const p = character.palette;
  const sockets = character.sockets;
  const mouth = resolveMouthSocket(sockets);
  const eyeStyle: EyeStyleId =
    wardrobe?.eyeStyle && wardrobe.eyeStyle !== 'default'
      ? wardrobe.eyeStyle
      : character.defaultEyeStyle;

  const halfSpan = sockets.eyes.eyeSpan / 2;
  const lx = sockets.eyes.x - halfSpan;
  const rx = sockets.eyes.x + halfSpan;
  const ey = sockets.eyes.y;
  const er = Math.min(sockets.eyes.eyeRadius ?? 4.3, sockets.eyes.eyeSpan * 0.28);
  const darkMask = Boolean(p.darkEyeMask);
  const eyeInk = darkMask ? MOCHI_HIGHLIGHT : p.stroke || MOCHI_INK;

  // Render crisp expressive Mashimaro eyes + blush + mouth
  const renderFace = () => {
    const happyArcs =
      emotion === 'victory_proud' || emotion === 'ecstatic_joy' || eyeStyle === 'happy_arcs';
    const fierceEyes = emotion === 'attack_fierce' || emotion === 'fired_up';
    const starEyes = emotion === 'powerup_hype' || eyeStyle === 'star_eyes';

    const renderSingleEye = (cx: number, dir: 1 | -1) => {
      if (isBlinking) {
        return (
          <path
            d={`M ${cx - er * 0.9} ${ey} Q ${cx} ${ey + er * 0.45} ${cx + er * 0.9} ${ey}`}
            fill="none"
            stroke={eyeInk}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        );
      }
      if (happyArcs) {
        return (
          <path
            d={`M ${cx - er * 0.85} ${ey + er * 0.25} Q ${cx} ${ey - er * 0.85} ${cx + er * 0.85} ${ey + er * 0.25}`}
            fill="none"
            stroke={eyeInk}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        );
      }
      if (starEyes) {
        return (
          <polygon
            points={buildStarPoints(cx, ey, er * 1.05, er * 0.46, 5)}
            fill="#FFDE00"
            stroke={p.stroke}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        );
      }
      if (eyeStyle === 'spiral_swirl' && !fierceEyes) {
        return (
          <path
            d={taperedSpiralPath(cx, ey, er * 0.98, dir, 1.68, 2.15)}
            fill={eyeInk}
            stroke="none"
          />
        );
      }
      if (eyeStyle === 'chill_lines' && !fierceEyes) {
        return (
          <line
            x1={cx - er * 0.85}
            y1={ey}
            x2={cx + er * 0.85}
            y2={ey}
            stroke={eyeInk}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        );
      }
      return (
        <g>
          <circle cx={cx} cy={ey} r={er * 0.78} fill={eyeInk} />
          <circle
            cx={cx - er * 0.22}
            cy={ey - er * 0.24}
            r={er * 0.27}
            fill={MOCHI_HIGHLIGHT}
          />
          {fierceEyes && (
            <line
              x1={dir === 1 ? cx - er : cx - er * 0.8}
              y1={dir === 1 ? ey - er * 1.15 : ey - er * 0.65}
              x2={dir === 1 ? cx + er * 0.8 : cx + er}
              y2={dir === 1 ? ey - er * 0.65 : ey - er * 1.15}
              stroke={p.stroke}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          )}
        </g>
      );
    };

    const cheekY = ey + er * 1.48;
    const leftCheekX = Math.max(sockets.eyes.templeX + 7.5, lx - er * 0.42);
    const rightCheekX = Math.min(
      (sockets.eyes.rightTempleX ?? 76) - 7.5,
      rx + er * 0.42,
    );

    const hasBeak = resolved.parts.beakUpper.length > 0;

    return (
      <g>
        {/* Cheeks */}
        <ellipse cx={leftCheekX} cy={cheekY} rx={4.6} ry={2.8} fill={`url(#${blushGradId})`} />
        <ellipse cx={rightCheekX} cy={cheekY} rx={4.6} ry={2.8} fill={`url(#${blushGradId})`} />

        {/* Eyes (hidden only if opaque shades fully cover them) */}
        {!resolved.parts.hasOpaqueEyewear && (
          <g>
            {renderSingleEye(lx, 1)}
            {renderSingleEye(rx, -1)}
          </g>
        )}

        {/* Mouth */}
        {!hasBeak &&
          (mouth.kind === 'axolotl_wave' ? (
            <path
              d={taperedWaveMouthPath(mouth.x, mouth.y, mouth.scale ?? 1, 1.56)}
              fill={p.stroke}
              stroke="none"
            />
          ) : emotion === 'ecstatic_joy' || emotion === 'attack_fierce' ? (
            <path
              d={`M ${mouth.x - 4.4} ${mouth.y - 0.5} Q ${mouth.x} ${mouth.y + 5.2} ${mouth.x + 4.4} ${mouth.y - 0.5} Z`}
              fill="#C85358"
              stroke={p.stroke}
              strokeWidth={1.85}
              strokeLinejoin="round"
            />
          ) : (
            <path
              d={`M ${mouth.x - 4.2} ${mouth.y} Q ${mouth.x - 2.1} ${mouth.y + 2.6} ${mouth.x} ${mouth.y + 0.6} Q ${mouth.x + 2.1} ${mouth.y + 2.6} ${mouth.x + 4.2} ${mouth.y}`}
              fill="none"
              stroke={p.stroke}
              strokeWidth={2.0}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
      </g>
    );
  };

  const renderEars = () => {
    const hasFronds =
      (character.parts.earFrondsBack?.length ?? 0) > 0 ||
      (character.parts.earFrondsFront?.length ?? 0) > 0;

    if (hasFronds) {
      return (
        <g>
          {character.parts.earFrondsBack?.map((f, i) => {
            const deg =
              Math.sin(tSec * 2.8 - f.phaseLag) *
              character.motion.earSwayDeg *
              (f.amplitude ?? 1);
            return (
              <g
                key={`fb-${i}`}
                transform={`rotate(${deg.toFixed(2)} ${f.pivot.x} ${f.pivot.y})`}
              >
                {renderDomShapes(
                  f.shapes,
                  p,
                  primaryGradId,
                  secondaryGradId,
                  resolved.gradMap,
                  `efb-${i}`,
                )}
              </g>
            );
          })}
          {character.parts.earFrondsFront?.map((f, i) => {
            const deg =
              -Math.sin(tSec * 2.8 - f.phaseLag) *
              character.motion.earSwayDeg *
              (f.amplitude ?? 1);
            return (
              <g
                key={`ff-${i}`}
                transform={`rotate(${deg.toFixed(2)} ${f.pivot.x} ${f.pivot.y})`}
              >
                {renderDomShapes(
                  f.shapes,
                  p,
                  primaryGradId,
                  secondaryGradId,
                  resolved.gradMap,
                  `eff-${i}`,
                )}
              </g>
            );
          })}
        </g>
      );
    }

    const pBack = character.pivots?.earBack ?? { x: 30, y: 26 };
    const pFront = character.pivots?.earFront ?? { x: 70, y: 26 };
    return (
      <g>
        <g transform={`rotate(${earBaseDeg.toFixed(2)} ${pBack.x} ${pBack.y})`}>
          {renderDomShapes(
            resolved.parts.earBack,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'eb',
          )}
        </g>
        <g transform={`rotate(${(-earBaseDeg).toFixed(2)} ${pFront.x} ${pFront.y})`}>
          {renderDomShapes(
            resolved.parts.earFront,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'ef',
          )}
        </g>
      </g>
    );
  };

  const tailPivot = character.pivots?.tail ?? { x: 64, y: 80 };
  const earMode = sockets.hat.earMode;
  const bodyJumpY = -cheer * 8.5;
  const bodyLungeX = lunge * 11 * facing;
  const bodyStretchX = breathScaleX * (1 + lunge * 0.08 - cheer * 0.04);
  const bodyStretchY = breathScaleY * (1 - lunge * 0.05 + cheer * 0.07);

  // Subtle lens glint translation for eyewear like Cyber Visor
  const glintShiftX = Math.sin(tSec * 2.2) * 3.5;

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        ...style,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="-8 -14 116 120"
        style={{ overflow: 'visible', display: 'block' }}
      >
        <defs>
          <linearGradient
            id={primaryGradId}
            gradientUnits="userSpaceOnUse"
            x1="22"
            y1="18"
            x2="78"
            y2="92"
          >
            <stop offset="0%" stopColor={p.lit} />
            <stop offset="52%" stopColor={p.base} />
            <stop offset="100%" stopColor={p.shadow} />
          </linearGradient>
          <linearGradient
            id={secondaryGradId}
            gradientUnits="userSpaceOnUse"
            x1="28"
            y1="26"
            x2="74"
            y2="90"
          >
            <stop offset="0%" stopColor={p.secondaryLit} />
            <stop offset="55%" stopColor={p.secondary} />
            <stop offset="100%" stopColor={p.secondaryShadow} />
          </linearGradient>
          <radialGradient id={blushGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={p.cheek || MOCHI_BLUSH} stopOpacity={0.72} />
            <stop offset="100%" stopColor={p.cheek || MOCHI_BLUSH} stopOpacity={0} />
          </radialGradient>
          {resolved.linears.map((g) => (
            <linearGradient
              key={g.id}
              id={g.id}
              x1={g.spec.x1 ?? '0.15'}
              y1={g.spec.y1 ?? '0.05'}
              x2={g.spec.x2 ?? '0.85'}
              y2={g.spec.y2 ?? '0.95'}
            >
              {g.spec.stops ? (
                g.spec.stops.map((st, idx) => (
                  <stop
                    key={idx}
                    offset={typeof st.offset === 'number' ? `${Math.round(st.offset * 100)}%` : st.offset}
                    stopColor={st.color}
                    stopOpacity={st.opacity}
                  />
                ))
              ) : (
                <>
                  <stop offset="0%" stopColor={g.spec.lit} />
                  <stop offset="52%" stopColor={g.spec.base} />
                  <stop offset="100%" stopColor={g.spec.shadow} />
                </>
              )}
            </linearGradient>
          ))}
          {resolved.radials.map((g) => (
            <radialGradient
              key={g.id}
              id={g.id}
              cx={g.spec.cx ?? 0.5}
              cy={g.spec.cy ?? 0.5}
              r={g.spec.r ?? 0.5}
              fx={g.spec.fx ?? g.spec.cx ?? 0.5}
              fy={g.spec.fy ?? g.spec.cy ?? 0.5}
            >
              {g.spec.stops.map((st, idx) => (
                <stop
                  key={idx}
                  offset={typeof st.offset === 'number' ? `${Math.round(st.offset * 100)}%` : st.offset}
                  stopColor={st.color}
                  stopOpacity={st.opacity}
                />
              ))}
            </radialGradient>
          ))}
        </defs>

        {/* Optional Anime Surge Aura Ring */}
        {auraColor && (
          <g opacity={0.42 + Math.sin(tSec * 6) * 0.14}>
            <ellipse
              cx={50}
              cy={58}
              rx={44 + Math.sin(tSec * 5) * 2.5}
              ry={44 + Math.sin(tSec * 5) * 2.5}
              fill={auraColor}
              opacity={0.22}
            />
            <ellipse
              cx={50}
              cy={58}
              rx={38}
              ry={38}
              fill="none"
              stroke={auraColor}
              strokeWidth={2.5}
              strokeDasharray="9 7"
            />
          </g>
        )}

        {/* Grounding Shadow */}
        {showShadow && (
          <ellipse
            cx={50 + bodyLungeX * 0.5}
            cy={93.5}
            rx={28 * (1 - cheer * 0.18)}
            ry={5.6 * (1 - cheer * 0.18)}
            fill={MOCHI_GROUND_SHADOW}
            opacity={0.48}
          />
        )}

        {/* Root Rig Transform (facing + lunge + cheer + squash/stretch around ground center 50,91) */}
        <g
          transform={`translate(${(50 + bodyLungeX).toFixed(2)} ${(91 + bodyJumpY).toFixed(2)}) scale(${(facing * bodyStretchX).toFixed(3)} ${bodyStretchY.toFixed(3)}) translate(-50 -91)`}
        >
          {/* Back Cape / Backpack */}
          <g transform={`rotate(${(Math.sin(tSec * 2.5) * 2.2).toFixed(2)} 50 58)`}>
            {renderDomShapes(
              resolved.parts.capeBack,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'capeb',
            )}
          </g>

          {/* Tail */}
          <g transform={`rotate(${tailWagDeg.toFixed(2)} ${tailPivot.x} ${tailPivot.y})`}>
            {renderDomShapes(
              resolved.parts.tail,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'tail',
            )}
          </g>

          {/* Legs */}
          {renderDomShapes(
            resolved.parts.legBack,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'legb',
          )}
          {renderDomShapes(
            resolved.parts.legFront,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'legf',
          )}

          {/* Torso + Outfit Torso */}
          {renderDomShapes(
            resolved.parts.torso,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'torso',
          )}
          {renderDomShapes(
            resolved.parts.outfitTorso,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'outt',
          )}

          {/* Arms + Sleeves */}
          <g transform={`rotate(${(cheer * 28 + lunge * -14).toFixed(2)} 35 63)`}>
            {renderDomShapes(
              resolved.parts.armBack,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'armb',
            )}
            {renderDomShapes(
              resolved.parts.forearmBack,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'foreb',
            )}
            {renderDomShapes(
              resolved.parts.outfitArmBack,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'oarmb',
            )}
          </g>

          <g transform={`rotate(${(-cheer * 34 + lunge * -22).toFixed(2)} 65 63)`}>
            {renderDomShapes(
              resolved.parts.armFront,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'armf',
            )}
            {renderDomShapes(
              resolved.parts.forearmFront,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'foref',
            )}
            {renderDomShapes(
              resolved.parts.outfitArmFront,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'oarmf',
            )}
            {/* Held Prop (e.g. Champion Trophy!) */}
            {resolved.parts.propFront.length > 0 && (
              <g transform={`translate(0 ${(-cheer * 2).toFixed(2)})`}>
                {renderDomShapes(
                  resolved.parts.propFront,
                  p,
                  primaryGradId,
                  secondaryGradId,
                  resolved.gradMap,
                  'prop',
                )}
              </g>
            )}
          </g>

          {/* Outfit Collar + Dedicated Neck / Cape Clasp */}
          {renderDomShapes(
            resolved.parts.outfitNeck,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'outn',
          )}
          {renderDomShapes(
            resolved.parts.capeFront,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'capef',
          )}
          {renderDomShapes(
            resolved.parts.neckFront,
            p,
            primaryGradId,
            secondaryGradId,
            resolved.gradMap,
            'neckf',
          )}

          {/* Volumetric Head Group */}
          <g
            transform={`translate(0 ${headBobY.toFixed(2)}) rotate(${headTiltDeg.toFixed(2)} 50 56)`}
          >
            {earMode === 'behind' && renderEars()}

            {/* Hat Back */}
            {resolved.parts.hatBack.length > 0 && (
              <g
                transform={`translate(0 ${hatBounceY.toFixed(2)}) rotate(${hatBounceRot.toFixed(2)} 50 ${sockets.hat.y})`}
              >
                {renderDomShapes(
                  resolved.parts.hatBack,
                  p,
                  primaryGradId,
                  secondaryGradId,
                  resolved.gradMap,
                  'hatb',
                )}
              </g>
            )}

            {earMode !== 'behind' && renderEars()}

            {/* Head Fill -> Face -> Head Stroke ON TOP */}
            {renderDomShapes(
              resolved.parts.head,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'headf',
              'fill',
            )}
            {renderFace()}
            {renderDomShapes(
              resolved.parts.head,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'headk',
              'strokeOnly',
            )}

            {/* Snout overlay & Articulated Beak */}
            {renderDomShapes(
              resolved.parts.snoutOverlay,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'snout',
            )}
            {renderDomShapes(
              resolved.parts.beakLower,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'beakl',
            )}
            {renderDomShapes(
              resolved.parts.beakUpper,
              p,
              primaryGradId,
              secondaryGradId,
              resolved.gradMap,
              'beaku',
            )}

            {/* Eyewear + Glint (e.g. Cyber Visor!) */}
            {resolved.parts.eyewear.length > 0 && (
              <g>
                {renderDomShapes(
                  resolved.parts.eyewear,
                  p,
                  primaryGradId,
                  secondaryGradId,
                  resolved.gradMap,
                  'eyew',
                )}
                {resolved.parts.eyewearAnim.length > 0 && (
                  <g transform={`translate(${glintShiftX.toFixed(2)} 0)`}>
                    {renderDomShapes(
                      resolved.parts.eyewearAnim,
                      p,
                      primaryGradId,
                      secondaryGradId,
                      resolved.gradMap,
                      'eyewa',
                    )}
                  </g>
                )}
              </g>
            )}

            {/* Hat Front + Animated Hat Parts (e.g. Tiny Top Hat!) */}
            {(resolved.parts.hatFront.length > 0 || resolved.parts.hatAnim.length > 0) && (
              <g
                transform={`translate(0 ${hatBounceY.toFixed(2)}) rotate(${hatBounceRot.toFixed(2)} 50 ${sockets.hat.y})`}
              >
                {renderDomShapes(
                  resolved.parts.hatFront,
                  p,
                  primaryGradId,
                  secondaryGradId,
                  resolved.gradMap,
                  'hatf',
                )}
                {renderDomShapes(
                  resolved.parts.hatAnim,
                  p,
                  primaryGradId,
                  secondaryGradId,
                  resolved.gradMap,
                  'hata',
                )}
              </g>
            )}
          </g>
        </g>
      </svg>
    </div>
  );
};
