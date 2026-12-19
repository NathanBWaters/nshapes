import React, { memo, useId } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { Circle, Defs, Ellipse, G, Line, Path, Polygon, RadialGradient, Rect, Stop, Svg } from 'react-native-svg';
import { CrescentEye, HalfBlinkLidEye, KoCrossEye, ShutBlinkEye, WinceChevronEye } from '@/components/creatures/eyes';
import { Sparkle4, StarBurst } from '@/components/illustration/primitives';
import { EYE_STYLES_BY_ID, isEmotionBlinkable } from './emotions';
import { taperedSpiralPath, taperedWaveMouthPath } from './ink';
import { MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, resolveMouthSocket } from './mannequin';
import type { CharacterPalette, CharacterSockets, CheekBlushStyle, EyeStyleId, RigEmotionId } from './types';

/* -------------------------------------------------------------------------- */
/* Zero-Allocation 20-Float UI-Thread Face Animation Buffer                   */
/* -------------------------------------------------------------------------- */

export const FACE_BUF = {
  faceTx: 0, faceTy: 1, faceScaleX: 2, faceScaleY: 3,
  blinkL: 4, blinkR: 5,
  gazeX: 6, gazeY: 7, pupilScale: 8,
  catchTx: 9, catchTy: 10,
  browLTy: 11, browLRot: 12, browRTy: 13, browRRot: 14,
  mouthOpen: 15, mouthWidth: 16, mouthJitter: 17,
  cheekLift: 18, fxPhase: 19,
} as const;

export const FACE_BUF_LEN = 20;

export function makeNeutralFaceBuffer(): number[] {
  return [0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
}

export interface FaceRigProps {
  emotion: RigEmotionId;
  eyeStyle: EyeStyleId;
  cheekStyle: CheekBlushStyle;
  sockets: CharacterSockets;
  palette: CharacterPalette;
  faceBuf?: SharedValue<number[]>;
  volBuf?: SharedValue<number[]>;
  frameTick?: SharedValue<number>;
  staticMode?: boolean;
  unit: number;
  hasArticulatedBeak?: boolean;
  hasEyewear?: boolean;
  hasOpaqueEyewear?: boolean;
  blinkStageOverride?: 0 | 1 | 2;
  compact?: boolean;
  silhouette?: boolean;
}

const TWO_PI = Math.PI * 2;

const EXPLICIT_BROW_EMOTIONS = new Set<RigEmotionId>([
  'confident', 'cool_shades', 'focused', 'fired_up', 'attack_fierce', 'counter_parry',
  'shield_block', 'mistake_oops', 'urgent_sweat', 'defeat_slump', 'battered_grit',
  'aha_hint', 'powerup_hype', 'silly_blep',
]);

const CLOSED_ARC_EMOTIONS = new Set<RigEmotionId>([
  'ecstatic_joy', 'victory_proud', 'phew_relief', 'heal_bliss', 'pet_blush',
  'pain_wince', 'sleepy_doze', 'dizzy_ko',
]);

const BOOSTED_BLUSH_EMOTIONS = new Set<RigEmotionId>([
  'pet_blush', 'pain_wince', 'ecstatic_joy', 'heal_bliss', 'phew_relief',
  'victory_proud', 'powerup_hype', 'silly_blep',
]);

const EYE_ANIM_MODES: Partial<Record<EyeStyleId, number>> = {
  spiral_swirl: 1, star_eyes: 2, diamond_gleam: 3, googly_wide: 4, happy_arcs: 5, chill_lines: 6,
};

function buildPlumpStarPoints(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const dist = i % 2 === 0 ? outer : inner;
    pts.push(`${(cx + Math.cos(angle) * dist).toFixed(2)},${(cy + Math.sin(angle) * dist).toFixed(2)}`);
  }
  return pts.join(' ');
}

interface FaceRigGeometryInput {
  emotion: RigEmotionId;
  eyeStyle: EyeStyleId;
  cheekStyle: CheekBlushStyle;
  sockets: CharacterSockets;
  palette: CharacterPalette;
  hasArticulatedBeak: boolean;
  blinkStageOverride?: 0 | 1 | 2;
  compact: boolean;
}

function buildFaceRigGeometry({
  emotion, eyeStyle, cheekStyle, sockets, palette, hasArticulatedBeak, blinkStageOverride, compact,
}: FaceRigGeometryInput) {
  const { eyes } = sockets;
  const mouth = resolveMouthSocket(sockets);
  const halfSpan = eyes.eyeSpan / 2;
  const leftX = eyes.x - halfSpan;
  const rightX = eyes.x + halfSpan;
  const eyeY = eyes.y;
  const radius = Math.min((eyes.eyeRadius ?? 4.3) * (compact ? 1.07 : 1), eyes.eyeSpan * 0.28);

  const darkMask = Boolean(palette.darkEyeMask);
  const ink = palette.stroke || MOCHI_INK;
  const eyeStroke = darkMask ? MOCHI_HIGHLIGHT : ink;
  const pupilColor = darkMask ? ink : (palette.iris || ink);
  const cheekColor = palette.cheek || MOCHI_BLUSH;

  const rightEdge = eyes.rightTempleX ?? eyes.x + (eyes.x - eyes.templeX);
  const isHashes = cheekStyle === 'hashes';
  const cheekY = isHashes ? (darkMask ? eyeY + Math.max(9.8, radius * 2.58) : eyeY + radius * 2.04) : eyeY + radius * 1.46;
  const leftCheekX = isHashes
    ? Math.max(eyes.templeX + 5.0, leftX - (darkMask ? radius * 1.65 : radius * 1.05))
    : Math.max(eyes.templeX + 8.0, leftX - radius * 0.45);
  const rightCheekX = isHashes
    ? Math.min(rightEdge - 5.0, rightX + (darkMask ? radius * 1.65 : radius * 1.05))
    : Math.min(rightEdge - 8.0, rightX + radius * 0.45);

  const browY = darkMask ? eyeY - Math.max(9.2, radius * 2.48) : eyeY - radius * 1.5;
  const er = darkMask ? radius * 0.84 : radius;
  const isWideGilled = mouth.kind === 'axolotl_wave';
  const markRightX = Math.min(Math.max(76, rightEdge + 1.5), rightX + radius * 1.85);
  const markTopY = Math.max(25, eyeY - radius * 1.85);
  const markLeftX = isWideGilled ? 70.5 : Math.min(94.8, rightEdge + 11.4);
  const sweatY = isWideGilled ? 7.2 : Math.max(17.5, eyeY - radius * 3.55);
  const joySparkleLCx = isWideGilled ? 24.5 : Math.max(8.5, eyes.templeX - 5.4);
  const joySparkleRCx = isWideGilled ? 75.5 : Math.min(91.5, rightEdge + 5.4);
  const joySparkleCy = isWideGilled ? 11.5 : Math.max(24, eyeY - radius * 1.05);

  const isNeutral = emotion === 'neutral';
  const eyeAnimMode = isNeutral ? (EYE_ANIM_MODES[eyeStyle] ?? 0) : 0;
  const hasExplicitEmotionBrows = EXPLICIT_BROW_EMOTIONS.has(emotion);
  const isClosedArcEmotion = CLOSED_ARC_EMOTIONS.has(emotion);
  const useCleanBlinkArc = !isClosedArcEmotion && (eyeAnimMode === 0 || eyeAnimMode === 1 || eyeAnimMode === 2 || eyeAnimMode === 4);
  const suppressIdleBrows = !hasExplicitEmotionBrows && (eyeAnimMode === 1 || emotion === 'ecstatic_joy' || emotion === 'pet_blush' || emotion === 'victory_proud');

  return {
    eyes, mouth, leftX, rightX, eyeY, radius, darkMask, ink, eyeStroke, pupilColor, cheekColor, rightEdge,
    isHashes, cheekY, leftCheekX, rightCheekX, browY, er, isWideGilled, markRightX, markTopY, markLeftX,
    sweatY, joySparkleLCx, joySparkleRCx, joySparkleCy, eyeAnimMode, isNeutral, hasExplicitEmotionBrows,
    isClosedArcEmotion, useCleanBlinkArc, suppressIdleBrows, eyeRollDeg: eyes.angle ?? 0,
    emotion, eyeStyle, palette, hasArticulatedBeak, blinkStageOverride, compact,
    clipLeft: Math.max(10, eyes.templeX + 3.4),
    clipRight: Math.min(90, rightEdge - 3.4),
    clipTop: Math.max(10, sockets.hat.y + 0.6),
    clipBottom: Math.min(62, sockets.neck.y - 1.4),
  };
}

type FaceRigGeom = ReturnType<typeof buildFaceRigGeometry>;
type EyeLayers = { base: React.ReactNode; pupil: React.ReactNode; catchlight: React.ReactNode };
const baseOnly = (base: React.ReactNode): EyeLayers => ({ base, pupil: null, catchlight: null });

/* -------------------------------------------------------------------------- */
/* Declarative Eye, Eyebrow & Mouth Geometry Builders                         */
/* -------------------------------------------------------------------------- */

function renderFaceVisualParts(g: FaceRigGeom) {
  const {
    emotion, eyeStyle, palette, hasArticulatedBeak, blinkStageOverride, compact,
    leftX, rightX, eyeY, radius, darkMask, ink, eyeStroke, pupilColor, browY, er, mouth, isNeutral,
  } = g;

  const renderEyeLayers = (cx: number, isRight: boolean): EyeLayers => {
    const dir: 1 | -1 = isRight ? 1 : -1;
    const sw = compact ? 3.2 : 2.9;

    const canBlinkOverride = emotion === 'neutral' ? (EYE_STYLES_BY_ID[eyeStyle]?.blinkable ?? true) : isEmotionBlinkable(emotion);
    const allowEyeBlink = !(emotion === 'battered_grit' && isRight) && !(emotion === 'silly_blep' && isRight);
    if (blinkStageOverride !== undefined && canBlinkOverride && allowEyeBlink) {
      const lidFill = palette.lidFill ?? (darkMask ? ink : palette.base);
      if (blinkStageOverride === 2) return baseOnly(<ShutBlinkEye cx={cx} cy={eyeY} r={er} stroke={eyeStroke} />);
      if (blinkStageOverride === 1) {
        return baseOnly(<HalfBlinkLidEye cx={cx} cy={eyeY} r={radius} stroke={eyeStroke} irisColor={pupilColor} lidFill={lidFill} darkMask={darkMask} />);
      }
    }

    const isStandardPupilEmotion =
      emotion === 'focused' || emotion === 'fired_up' || emotion === 'aha_hint' ||
      (emotion === 'battered_grit' && !isRight) || (emotion === 'silly_blep' && !isRight) ||
      (emotion === 'counter_parry' && !isRight) || (emotion === 'neutral' && eyeStyle === 'cozy_dots');

    if (isStandardPupilEmotion) {
      const r =
        emotion === 'aha_hint' ? radius * 1.18
        : emotion === 'fired_up' || emotion === 'silly_blep' ? radius * 1.12
        : emotion === 'focused' ? radius * 1.1
        : emotion === 'counter_parry' ? radius * 1.04 : radius * 0.96;
      const innerR = darkMask ? r * 0.94 : r;
      const goldGlint = emotion === 'counter_parry';
      const extraSpark = emotion === 'focused' || emotion === 'aha_hint' || emotion === 'silly_blep' || emotion === 'fired_up';
      return {
        base: darkMask ? <Circle cx={cx} cy={eyeY} r={r * 1.24} fill={MOCHI_HIGHLIGHT} /> : null,
        pupil: <Circle cx={cx} cy={eyeY} r={innerR} fill={pupilColor} />,
        catchlight: (
          <G>
            <Circle cx={cx - innerR * 0.3} cy={eyeY - innerR * 0.32} r={innerR * (goldGlint ? 0.44 : 0.39)} fill={goldGlint ? '#F1C44D' : MOCHI_HIGHLIGHT} />
            {extraSpark && <Circle cx={cx + innerR * 0.32} cy={eyeY + innerR * 0.28} r={innerR * 0.21} fill={MOCHI_HIGHLIGHT} />}
          </G>
        ),
      };
    }

    if (emotion === 'neutral') {
      switch (eyeStyle) {
        case 'happy_arcs':
          return baseOnly(<Path d={`M ${cx - er * 1.22} ${eyeY + er * 0.38} Q ${cx + dir * 0.2} ${eyeY - er * 1.05} ${cx + er * 1.22} ${eyeY + er * 0.38}`} stroke={eyeStroke} strokeWidth={compact ? 3.2 : 2.95} strokeLinecap="round" fill="none" />);
        case 'chill_lines':
          return baseOnly(<Line x1={cx - er * 1.24} y1={eyeY + 0.1} x2={cx + er * 1.24} y2={eyeY + 0.1} stroke={eyeStroke} strokeWidth={compact ? 3.35 : 3.1} strokeLinecap="round" />);
        case 'diamond_gleam': {
          const dw = radius * 0.9, dh = radius * 1.42;
          return baseOnly(<Polygon points={`${cx},${eyeY - dh} ${cx + dw},${eyeY} ${cx},${eyeY + dh} ${cx - dw},${eyeY}`} fill={MOCHI_HIGHLIGHT} stroke={ink} strokeWidth={darkMask ? 1.85 : 2.4} strokeLinejoin="round" />);
        }
        case 'googly_wide': {
          const bigR = radius * 1.24;
          return {
            base: <Circle cx={cx} cy={eyeY} r={bigR} fill={MOCHI_HIGHLIGHT} stroke={ink} strokeWidth={compact ? 1.9 : 1.65} />,
            pupil: <Circle cx={cx + (isRight ? bigR * 0.27 : -bigR * 0.29)} cy={eyeY + (isRight ? -bigR * 0.25 : bigR * 0.27)} r={bigR * (isRight ? 0.35 : 0.37)} fill={ink} />,
            catchlight: null,
          };
        }
        case 'star_eyes':
          return baseOnly(<Polygon points={buildPlumpStarPoints(cx, eyeY, radius * 1.24, radius * 0.65)} fill={darkMask ? MOCHI_HIGHLIGHT : ink} stroke={ink} strokeWidth={1.65} strokeLinejoin="round" />);
        case 'spiral_swirl':
          return baseOnly(<Path d={taperedSpiralPath(cx, eyeY - 0.8, radius * 1.26, dir, compact ? 1.72 : 1.46, 2.2)} fill={eyeStroke} stroke="none" />);
        case 'plus_cross':
          return baseOnly(
            <G stroke={eyeStroke} strokeWidth={sw + 0.55} strokeLinecap="round">
              <Line x1={cx - radius * 0.96} y1={eyeY} x2={cx + radius * 0.96} y2={eyeY} />
              <Line x1={cx} y1={eyeY - radius * 0.96} x2={cx} y2={eyeY + radius * 0.96} />
            </G>
          );
        case 'sleepy_lids': {
          const r = radius * 1.15, lidY = eyeY - r * 0.08;
          return {
            base: (
              <G>
                <Path d={`M ${cx - r} ${lidY} A ${r} ${r * 0.92} 0 0 1 ${cx + r} ${lidY} Z`} fill={darkMask ? '#4B4342' : palette.shadow} opacity={0.72} />
                <Path d={`M ${cx - r} ${lidY} A ${r} ${r * 0.88} 0 0 0 ${cx + r} ${lidY} Z`} fill="#F7F1DE" stroke={ink} strokeWidth={2.2} strokeLinejoin="round" />
                <Line x1={cx - r * 1.14} y1={lidY} x2={cx + r * 1.14} y2={lidY} stroke={ink} strokeWidth={2.6} strokeLinecap="round" />
              </G>
            ),
            pupil: <Path d={`M ${cx - r * 0.44} ${lidY} A ${r * 0.44} ${r * 0.44} 0 0 0 ${cx + r * 0.44} ${lidY} Z`} fill={ink} />,
            catchlight: null,
          };
        }
        case 'target_rings': {
          const bigR = radius * 1.28;
          return {
            base: <Circle cx={cx} cy={eyeY} r={bigR} fill="#F6F2DF" stroke={ink} strokeWidth={2.3} />,
            pupil: <Circle cx={cx} cy={eyeY} r={bigR * 0.52} fill="#F6F2DF" stroke={ink} strokeWidth={2.4} />,
            catchlight: null,
          };
        }
        default:
          return baseOnly(null);
      }
    }

    switch (emotion) {
      case 'confident':
      case 'cool_shades': {
        const lidY = eyeY - radius * 0.22, lidSpan = darkMask ? radius * 1.04 : radius * 1.28;
        return {
          base: (
            <G>
              {darkMask && <Path d={`M ${cx - radius * 1.12} ${lidY} A ${radius * 1.12} ${radius * 1.1} 0 1 0 ${cx + radius * 1.12} ${lidY} Z`} fill={MOCHI_HIGHLIGHT} />}
              <Line x1={cx - lidSpan} y1={lidY} x2={cx + lidSpan} y2={lidY + (emotion === 'cool_shades' ? 0 : -dir * 0.6)} stroke={eyeStroke} strokeWidth={2.7} strokeLinecap="round" />
            </G>
          ),
          pupil: <Path d={`M ${cx - radius * 0.96} ${lidY} A ${radius * 0.96} ${radius * 0.96} 0 1 0 ${cx + radius * 0.96} ${lidY} Z`} fill={pupilColor} />,
          catchlight: <Circle cx={cx - radius * 0.26} cy={eyeY + radius * 0.14} r={radius * 0.3} fill={MOCHI_HIGHLIGHT} />,
        };
      }
      case 'urgent_sweat':
        return {
          base: <Circle cx={cx} cy={eyeY} r={radius * 1.28} fill={MOCHI_HIGHLIGHT} stroke={ink} strokeWidth={2.3} />,
          pupil: <Circle cx={cx} cy={eyeY} r={radius * 0.4} fill={ink} />,
          catchlight: null,
        };
      case 'attack_fierce': {
        const lidY = eyeY - radius * 0.15;
        return {
          base: (
            <G>
              {darkMask && <Path d={`M ${cx - radius * 1.12} ${lidY} A ${radius * 1.12} ${radius * 1.1} 0 1 0 ${cx + radius * 1.12} ${lidY} Z`} fill={MOCHI_HIGHLIGHT} />}
              <Line x1={cx - dir * er * 1.16} y1={eyeY - radius * 0.05} x2={cx + dir * er * 1.2} y2={eyeY - radius * 0.58} stroke={eyeStroke} strokeWidth={2.9} strokeLinecap="round" />
            </G>
          ),
          pupil: <Path d={`M ${cx - radius * 0.94} ${lidY} A ${radius * 0.94} ${radius * 0.94} 0 1 0 ${cx + radius * 0.94} ${lidY} Z`} fill={pupilColor} />,
          catchlight: <Circle cx={cx} cy={eyeY + radius * 0.25} r={radius * 0.3} fill={MOCHI_HIGHLIGHT} />,
        };
      }
      case 'counter_parry':
        return baseOnly(
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY} r={radius * 1.2} fill={MOCHI_HIGHLIGHT} />}
            <Circle cx={cx} cy={eyeY} r={radius * 0.92} fill={pupilColor} />
            <Sparkle4 cx={cx + 0.5} cy={eyeY - 0.3} r={radius * 1.72} fill="#F1C44D" strokeWidth={1.5} />
          </G>
        );
      case 'shield_block':
        return baseOnly(
          <G>
            <Path d={`M ${cx - er * 1.18} ${eyeY - er * 0.2} L ${cx + er * 1.18} ${eyeY - er * 0.2}`} stroke={eyeStroke} strokeWidth={3.1} strokeLinecap="round" />
            <Path d={`M ${cx - er * 0.88} ${eyeY + er * 0.45} Q ${cx} ${eyeY + er * 0.15} ${cx + er * 0.88} ${eyeY + er * 0.45}`} stroke={eyeStroke} strokeWidth={2.2} strokeLinecap="round" fill="none" />
          </G>
        );
      case 'mistake_oops':
        return isRight
          ? baseOnly(<WinceChevronEye cx={cx} cy={eyeY} r={er * 0.95} stroke={eyeStroke} side="right" />)
          : {
              base: <Circle cx={cx} cy={eyeY} r={radius * 1.18} fill={MOCHI_HIGHLIGHT} stroke={ink} strokeWidth={2.3} />,
              pupil: <Circle cx={cx + radius * 0.12} cy={eyeY - radius * 0.06} r={radius * 0.4} fill={ink} />,
              catchlight: null,
            };
      case 'phew_relief':
        return baseOnly(<Path d={`M ${cx - er * 1.1} ${eyeY - 0.35} Q ${cx} ${eyeY + er * 0.72} ${cx + er * 1.1} ${eyeY - 0.35}`} stroke={eyeStroke} strokeWidth={2.75} strokeLinecap="round" fill="none" />);
      case 'pain_wince':
        return baseOnly(<WinceChevronEye cx={cx} cy={eyeY} r={er} stroke={eyeStroke} side={isRight ? 'right' : 'left'} />);
      case 'battered_grit':
        return baseOnly(
          <G>
            <Ellipse cx={cx + 0.5} cy={eyeY + 0.5} rx={radius * 1.45} ry={radius * 1.18} fill="#7D5C96" opacity={0.34} />
            <WinceChevronEye cx={cx} cy={eyeY} r={er * 0.95} stroke={eyeStroke} side="right" />
          </G>
        );
      case 'dizzy_ko':
        return baseOnly(<KoCrossEye cx={cx} cy={eyeY} r={radius} backingRadius={darkMask ? radius * 1.26 : undefined} />);
      case 'heal_bliss':
      case 'pet_blush':
        return baseOnly(<CrescentEye cx={cx} cy={eyeY} r={er * 1.04} stroke={eyeStroke} />);
      case 'powerup_hype':
        return baseOnly(<StarBurst cx={cx} cy={eyeY} outer={radius * 1.44} inner={radius * 0.58} fill="#F1C44D" />);
      case 'ecstatic_joy':
        return baseOnly(<CrescentEye cx={cx} cy={eyeY} r={er * 1.1} stroke={eyeStroke} />);
      case 'victory_proud':
        return baseOnly(<Path d={`M ${cx - er * 1.16} ${eyeY + er * 0.4} Q ${cx} ${eyeY - er * 1.2} ${cx + er * 1.16} ${eyeY + er * 0.4}`} stroke={eyeStroke} strokeWidth={3.1} strokeLinecap="round" fill="none" />);
      case 'defeat_slump':
        return {
          base: (
            <G>
              {darkMask && <Circle cx={cx} cy={eyeY + 0.8} r={radius * 1.2} fill={MOCHI_HIGHLIGHT} />}
              <Circle cx={cx + dir * radius * 0.96} cy={eyeY + radius * 0.96} r={radius * 0.48} fill="#73B9D7" />
            </G>
          ),
          pupil: <Circle cx={cx} cy={eyeY + 0.8} r={darkMask ? radius * 0.92 : radius * 0.98} fill={pupilColor} />,
          catchlight: <Circle cx={cx - radius * 0.28} cy={eyeY - radius * 0.16} r={radius * 0.4} fill={MOCHI_HIGHLIGHT} />,
        };
      case 'sleepy_doze':
        return baseOnly(<Path d={`M ${cx - er * 1.05} ${eyeY - 0.2} Q ${cx} ${eyeY + er * 0.58} ${cx + er * 1.05} ${eyeY - 0.2}`} stroke={eyeStroke} strokeWidth={compact ? 2.55 : 2.35} strokeLinecap="round" fill="none" />);
      case 'silly_blep':
        return baseOnly(<WinceChevronEye cx={cx} cy={eyeY} r={er * 0.92} stroke={eyeStroke} side="right" />);
      default:
        return baseOnly(null);
    }
  };

  const bw = radius * 0.84;
  const browSw = compact ? 2.6 : 2.3;
  const browLine = (x1: number, y1: number, x2: number, y2: number, w = browSw) => (
    <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={ink} strokeWidth={w} strokeLinecap="round" />
  );
  const browPath = (d: string, w = browSw) => (
    <Path d={d} stroke={ink} strokeWidth={w} strokeLinecap="round" fill="none" />
  );

  const renderSingleBrow = (rawCx: number, isRight: boolean) => {
    const cx = rawCx + (isRight ? -radius * 0.24 : radius * 0.24);
    switch (emotion) {
      case 'confident':
        return isRight
          ? browPath(`M ${cx - bw} ${browY - 0.2} Q ${cx} ${browY - 2.6} ${cx + bw} ${browY - 0.8}`)
          : browLine(cx - bw, browY - 0.3, cx + bw, browY + 1.0);
      case 'cool_shades':
        return isRight
          ? browLine(cx - bw, browY + 0.2, cx + bw, browY - 1.5)
          : browLine(cx - bw, browY + 0.4, cx + bw, browY + 0.4);
      case 'focused':
        return isRight
          ? browLine(cx - bw, browY + 0.9, cx + bw, browY - 0.8)
          : browLine(cx - bw, browY - 0.8, cx + bw, browY + 0.9);
      case 'fired_up':
      case 'attack_fierce':
        return isRight
          ? browPath(`M ${cx - bw * 0.92} ${browY + 1.1} Q ${cx + bw * 0.1} ${browY - 0.1} ${cx + bw} ${browY - 1.0}`)
          : browPath(`M ${cx - bw} ${browY - 1.0} Q ${cx - bw * 0.1} ${browY - 0.1} ${cx + bw * 0.92} ${browY + 1.1}`);
      case 'counter_parry':
        return isRight
          ? browLine(cx - bw, browY + 0.7, cx + bw * 1.12, browY - 1.7, browSw + 0.3)
          : browLine(cx - bw, browY - 1.1, cx + bw, browY + 1.2, browSw + 0.3);
      case 'shield_block':
        return isRight
          ? browLine(cx - bw, browY + 1.7, cx + bw * 1.08, browY + 0.4, browSw + 0.45)
          : browLine(cx - bw * 1.08, browY + 0.4, cx + bw, browY + 1.7, browSw + 0.45);
      case 'mistake_oops':
        return isRight
          ? browLine(cx - bw, browY + 0.8, cx + bw, browY - 0.9)
          : browPath(`M ${cx - bw} ${browY - 0.4} Q ${cx} ${browY - 2.5} ${cx + bw} ${browY + 0.6}`);
      case 'urgent_sweat':
      case 'defeat_slump':
        return isRight
          ? browLine(cx - bw, browY - 1.2, cx + bw, browY + 1.2)
          : browLine(cx - bw, browY + 1.2, cx + bw, browY - 1.2);
      case 'battered_grit':
        return !isRight ? browLine(cx - bw, browY - 1.1, cx + bw, browY + 1.2, browSw + 0.3) : null;
      case 'aha_hint':
      case 'powerup_hype':
        return browPath(`M ${cx - bw * 0.9} ${browY - 0.6} Q ${cx} ${browY - 2.7} ${cx + bw * 0.9} ${browY - 0.6}`);
      case 'silly_blep':
        return browPath(`M ${cx - bw * 0.85} ${browY - 0.5} Q ${cx} ${browY - 2.2} ${cx + bw * 0.85} ${browY - 0.5}`);
      case 'sleepy_doze':
        return null;
      default:
        return browPath(`M ${cx - bw * 0.85} ${browY + 0.2} Q ${cx} ${browY - 1.5} ${cx + bw * 0.85} ${browY + 0.2}`, compact ? 2.2 : 1.95);
    }
  };

  const renderMouthGeometry = () => {
    const mx = mouth.x, my = mouth.y, s = mouth.scale;
    const isBeak = mouth.kind === 'beak_short' || mouth.kind === 'beak_long';
    const sw = compact ? 2.4 : 2.15;
    const tongueColor = '#D97B76';

    if (isBeak) {
      if (hasArticulatedBeak) {
        return emotion === 'silly_blep' || emotion === 'dizzy_ko' ? (
          <Path d={`M ${mx - 1.9 * s} ${my + 0.8} C ${mx - 1.9 * s} ${my + 5.6 * s}, ${mx + 2.3 * s} ${my + 5.6 * s}, ${mx + 2.3 * s} ${my + 0.8} Z`} fill={tongueColor} stroke={ink} strokeWidth={1.7} />
        ) : null;
      }
      switch (emotion) {
        case 'ecstatic_joy': case 'victory_proud': case 'powerup_hype': case 'fired_up': case 'attack_fierce':
          return <Path d={`M ${mx - 4.4 * s} ${my + 0.2} Q ${mx} ${my + 5.6 * s} ${mx + 4.4 * s} ${my + 0.2} Z`} fill={tongueColor} stroke={ink} strokeWidth={1.9} strokeLinejoin="round" />;
        case 'shield_block': case 'battered_grit':
          return <Line x1={mx - 4.2 * s} y1={my + 0.6} x2={mx + 4.2 * s} y2={my + 0.2} stroke={ink} strokeWidth={2.3} strokeLinecap="round" />;
        case 'pain_wince': case 'mistake_oops': case 'dizzy_ko':
          return (
            <G>
              <Path d={`M ${mx - 4.4 * s} ${my + 0.8} Q ${mx - 2 * s} ${my - 1.2} ${mx} ${my + 0.8} Q ${mx + 2 * s} ${my + 2.4} ${mx + 4.4 * s} ${my + 0.4}`} stroke={ink} strokeWidth={2.1} strokeLinecap="round" fill="none" />
              {emotion === 'dizzy_ko' && <Path d={`M ${mx + 0.5 * s} ${my + 0.8} C ${mx + 0.5 * s} ${my + 5.4 * s}, ${mx + 4.4 * s} ${my + 5.4 * s}, ${mx + 4.4 * s} ${my + 0.8} Z`} fill={tongueColor} stroke={ink} strokeWidth={1.7} />}
            </G>
          );
        case 'silly_blep':
          return <Path d={`M ${mx - 2.0 * s} ${my + 0.6} C ${mx - 2.0 * s} ${my + 5.8 * s}, ${mx + 2.4 * s} ${my + 5.8 * s}, ${mx + 2.4 * s} ${my + 0.6} Z`} fill={tongueColor} stroke={ink} strokeWidth={1.8} />;
        case 'urgent_sweat': case 'aha_hint': case 'sleepy_doze':
          return <Ellipse cx={mx} cy={my + 1.0} rx={2.4 * s} ry={2.0 * s} fill={tongueColor} stroke={ink} strokeWidth={1.75} />;
        case 'confident': case 'counter_parry': case 'cool_shades':
          return <Path d={`M ${mx - 3.6 * s} ${my + 0.6} Q ${mx + 0.8 * s} ${my + 1.8 * s} ${mx + 4.4 * s} ${my - 1.0 * s}`} stroke={ink} strokeWidth={2.1} strokeLinecap="round" fill="none" />;
        default:
          return null;
      }
    }

    switch (emotion) {
      case 'ecstatic_joy': case 'victory_proud': case 'powerup_hype':
        return mouth.kind === 'axolotl_wave' ? (
          <G>
            <Path d={`M ${mx - 5.4 * s} ${my - 0.4} Q ${mx} ${my + 0.5 * s} ${mx + 5.4 * s} ${my - 0.4} C ${mx + 5.0 * s} ${my + 6.4 * s}, ${mx - 5.0 * s} ${my + 6.4 * s}, ${mx - 5.4 * s} ${my - 0.4} Z`} fill="#7D323E" stroke={ink} strokeWidth={2.05} strokeLinejoin="round" />
            <Path d={`M ${mx - 3.6 * s} ${my + 3.2 * s} Q ${mx} ${my + 1.4 * s} ${mx + 3.6 * s} ${my + 3.2 * s} C ${mx + 2.4 * s} ${my + 5.6 * s}, ${mx - 2.4 * s} ${my + 5.6 * s}, ${mx - 3.6 * s} ${my + 3.2 * s} Z`} fill="#F08A92" />
          </G>
        ) : (
          <G>
            <Path d={`M ${mx - 5.6 * s} ${my - 0.5} Q ${mx} ${my + 7.4 * s} ${mx + 5.6 * s} ${my - 0.5} Z`} fill={tongueColor} stroke={ink} strokeWidth={2.1} strokeLinejoin="round" />
            <Path d={`M ${mx - 4.0 * s} ${my - 0.3} L ${mx + 4.0 * s} ${my - 0.3} L ${mx + 3.2 * s} ${my + 1.5 * s} L ${mx - 3.2 * s} ${my + 1.5 * s} Z`} fill={MOCHI_HIGHLIGHT} />
          </G>
        );
      case 'fired_up': case 'attack_fierce':
        return (
          <G>
            <Path d={`M ${mx - 5.6 * s} ${my + 0.4} Q ${mx} ${my - 2.2 * s} ${mx + 5.6 * s} ${my + 0.4} Q ${mx} ${my + 6.8 * s} ${mx - 5.6 * s} ${my + 0.4} Z`} fill={tongueColor} stroke={ink} strokeWidth={2.1} strokeLinejoin="round" />
            {mouth.kind !== 'axolotl_wave' && (
              <>
                <Polygon points={`${mx - 3.9 * s},${my + 0.2} ${mx - 1.9 * s},${my + 0.1} ${mx - 2.9 * s},${my + 2.8 * s}`} fill={MOCHI_HIGHLIGHT} />
                <Polygon points={`${mx + 1.9 * s},${my + 0.1} ${mx + 3.9 * s},${my + 0.2} ${mx + 2.9 * s},${my + 2.8 * s}`} fill={MOCHI_HIGHLIGHT} />
              </>
            )}
          </G>
        );
      case 'confident': case 'counter_parry': case 'cool_shades':
        return (
          <G>
            <Path d={`M ${mx - 4.4 * s} ${my + 1.0} Q ${mx + 1.2 * s} ${my + 2.8 * s} ${mx + 5.8 * s} ${my - 1.8 * s}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />
            {emotion === 'counter_parry' && <Polygon points={`${mx + 2.4 * s},${my + 0.5} ${mx + 4.4 * s},${my - 0.4} ${mx + 3.6 * s},${my + 2.8 * s}`} fill={MOCHI_HIGHLIGHT} stroke={ink} strokeWidth={1.3} strokeLinejoin="round" />}
          </G>
        );
      case 'shield_block':
        return (
          <G>
            <Rect x={mx - 5.4 * s} y={my - 1.2 * s} width={10.8 * s} height={4.5 * s} rx={1.9 * s} fill={MOCHI_HIGHLIGHT} stroke={ink} strokeWidth={2} />
            <Line x1={mx - 1.8 * s} y1={my - 1.1 * s} x2={mx - 1.8 * s} y2={my + 3.1 * s} stroke={ink} strokeWidth={1.4} />
            <Line x1={mx + 1.8 * s} y1={my - 1.1 * s} x2={mx + 1.8 * s} y2={my + 3.1 * s} stroke={ink} strokeWidth={1.4} />
          </G>
        );
      case 'battered_grit':
        return (
          <G>
            <Path d={`M ${mx - 5.2 * s} ${my + 1.1} L ${mx + 5.2 * s} ${my - 0.4}`} stroke={ink} strokeWidth={sw + 0.2} strokeLinecap="round" />
            <Polygon points={`${mx + 1.5 * s},${my + 0.2} ${mx + 4.2 * s},${my - 0.2} ${mx + 2.9 * s},${my - 3.0 * s}`} fill={MOCHI_HIGHLIGHT} stroke={ink} strokeWidth={1.4} strokeLinejoin="round" />
          </G>
        );
      case 'mistake_oops':
        return <Ellipse cx={mx} cy={my + 3.0 * s} rx={2.35 * s} ry={2.45 * s} fill={tongueColor} stroke={ink} strokeWidth={sw} />;
      case 'pain_wince':
        return (
          <G>
            <Path d={`M ${mx - 3.4 * s} ${my + 0.9} Q ${mx - 1.7 * s} ${my + 2.3 * s} ${mx} ${my + 0.5} Q ${mx + 1.7 * s} ${my + 2.3 * s} ${mx + 3.4 * s} ${my + 0.9}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Path d={`M ${mx - 6.1 * s} ${my - 1.1 * s} Q ${mx - 4.7 * s} ${my + 1.1 * s} ${mx - 5.9 * s} ${my + 3.0 * s}`} stroke={ink} strokeWidth={Math.max(1.4, sw - 0.55)} strokeLinecap="round" fill="none" />
            <Path d={`M ${mx + 6.1 * s} ${my - 1.1 * s} Q ${mx + 4.7 * s} ${my + 1.1 * s} ${mx + 5.9 * s} ${my + 3.0 * s}`} stroke={ink} strokeWidth={Math.max(1.4, sw - 0.55)} strokeLinecap="round" fill="none" />
          </G>
        );
      case 'dizzy_ko':
        return (
          <G>
            <Path d={`M ${mx - 5.0 * s} ${my + 0.9} Q ${mx - 2.2 * s} ${my - 1.2} ${mx} ${my + 0.9} Q ${mx + 2.2 * s} ${my + 2.9} ${mx + 5.0 * s} ${my + 0.5}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />
            <Path d={`M ${mx + 0.5 * s} ${my + 1.4} C ${mx + 0.5 * s} ${my + 6.6 * s}, ${mx + 5.0 * s} ${my + 6.6 * s}, ${mx + 5.0 * s} ${my + 1.0} Z`} fill={tongueColor} stroke={ink} strokeWidth={1.8} />
          </G>
        );
      case 'urgent_sweat':
        return <Ellipse cx={mx} cy={my + 3.0 * s} rx={2.45 * s} ry={2.5 * s} fill={tongueColor} stroke={ink} strokeWidth={2} />;
      case 'sleepy_doze':
        return <Path d={`M ${mx - 4.2 * s} ${my + 0.8} Q ${mx - 2.1 * s} ${my + 2.3 * s} ${mx} ${my + 0.6} Q ${mx + 2.1 * s} ${my + 2.3 * s} ${mx + 4.2 * s} ${my + 0.8}`} stroke={ink} strokeWidth={Math.max(1.65, sw - 0.25)} strokeLinecap="round" fill="none" />;
      case 'aha_hint':
        return <Path d={`M ${mx - 3.4 * s} ${my + 0.2} Q ${mx} ${my + 5.0 * s} ${mx + 3.4 * s} ${my + 0.2} Z`} fill={tongueColor} stroke={ink} strokeWidth={2} strokeLinejoin="round" />;
      case 'defeat_slump':
        return <Path d={`M ${mx - 4.8 * s} ${my + 2.5} Q ${mx} ${my - 1.2 * s} ${mx + 4.8 * s} ${my + 2.5}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />;
      case 'silly_blep':
        return (
          <G>
            <Path d={`M ${mx - 5.2 * s} ${my} Q ${mx} ${my + 3.2 * s} ${mx + 5.2 * s} ${my}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />
            <Path d={`M ${mx - 2.3 * s} ${my + 1.2} C ${mx - 2.5 * s} ${my + 7.6 * s}, ${mx + 3.5 * s} ${my + 7.6 * s}, ${mx + 3.3 * s} ${my + 1.1} Z`} fill={tongueColor} stroke={ink} strokeWidth={1.9} />
            <Line x1={mx + 0.5 * s} y1={my + 1.7} x2={mx + 0.5 * s} y2={my + 5.0 * s} stroke={ink} strokeWidth={1.2} strokeLinecap="round" />
          </G>
        );
      case 'phew_relief': case 'heal_bliss': case 'pet_blush':
        return <Path d={`M ${mx - 5.2 * s} ${my + 0.1} Q ${mx - 2.6 * s} ${my + 3.2 * s} ${mx} ${my} Q ${mx + 2.6 * s} ${my + 3.2 * s} ${mx + 5.2 * s} ${my + 0.1}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />;
      case 'focused':
        return <Path d={`M ${mx - 4.2 * s} ${my + 0.9} Q ${mx} ${my + 2.0 * s} ${mx + 4.2 * s} ${my + 0.5}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />;
      case 'neutral':
      default:
        if (mouth.kind === 'cat') {
          return <Path d={`M ${mx} ${my - 1.5 * s} L ${mx} ${my + 0.5 * s} M ${mx} ${my + 0.5 * s} L ${mx - 3.1 * s} ${my + 2.6 * s} M ${mx} ${my + 0.5 * s} L ${mx + 3.1 * s} ${my + 2.6 * s}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
        }
        if (mouth.kind === 'panda_smile') {
          return (
            <G>
              <Path d={`M ${mx - 3.1 * s} ${my + 0.75 * s} C ${mx - 3.2 * s} ${my + 5.4 * s}, ${mx + 3.2 * s} ${my + 5.4 * s}, ${mx + 3.1 * s} ${my + 0.75 * s} Q ${mx} ${my + 0.15 * s} ${mx - 3.1 * s} ${my + 0.75 * s} Z`} fill="#DE8384" stroke={ink} strokeWidth={1.65} strokeLinejoin="round" />
              <Ellipse cx={mx} cy={my + 3.35 * s} rx={1.55 * s} ry={0.85 * s} fill="#F2A9AA" />
              <Path d={`M ${mx - 5.4 * s} ${my - 0.05} Q ${mx - 2.7 * s} ${my + 2.4 * s} ${mx} ${my - 0.15} Q ${mx + 2.7 * s} ${my + 2.4 * s} ${mx + 5.4 * s} ${my - 0.05}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />
            </G>
          );
        }
        if (mouth.kind === 'canine') {
          return <Path d={`M ${mx - 4.9 * s} ${my + 0.2} Q ${mx - 2.35 * s} ${my + 3.5 * s} ${mx} ${my - 0.1} Q ${mx + 2.35 * s} ${my + 3.5 * s} ${mx + 4.9 * s} ${my + 0.2}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />;
        }
        return <Path d={taperedWaveMouthPath(mx, my, s, compact ? 1.8 : 1.58)} fill={ink} stroke="none" />;
    }
  };

  const hideBlush = emotion === 'dizzy_ko' || emotion === 'battered_grit' || emotion === 'defeat_slump';
  const boostedBlush = BOOSTED_BLUSH_EMOTIONS.has(emotion);
  const blushOpacity = emotion === 'pet_blush' || emotion === 'pain_wince' ? 1 : boostedBlush ? 0.96 : 0.9;
  const hashOpacity = emotion === 'pet_blush' || emotion === 'pain_wince' ? 1 : boostedBlush ? 0.95 : 0.9;
  const blushScale = emotion === 'pain_wince' ? 1.18 : emotion === 'pet_blush' ? 1.14 : boostedBlush ? 1.06 : 1;
  const isBeakMouth = mouth.kind === 'beak_short' || mouth.kind === 'beak_long';

  return {
    leftEye: renderEyeLayers(leftX, false),
    rightEye: renderEyeLayers(rightX, true),
    leftBrow: renderSingleBrow(leftX, false),
    rightBrow: renderSingleBrow(rightX, true),
    mouthNode: renderMouthGeometry(),
    hideBlush,
    blushOpacity,
    hashOpacity,
    blushRx: radius * 1.16 * blushScale,
    blushRy: radius * 0.64 * blushScale,
    showChatterInterior: !isBeakMouth && !(mouth.kind === 'axolotl_wave' && isNeutral) && (isNeutral || emotion === 'confident'),
    showSweat: emotion === 'urgent_sweat' || emotion === 'mistake_oops',
    showSparkle: emotion === 'aha_hint' || emotion === 'cool_shades' || emotion === 'fired_up',
    sparkleColor: emotion === 'cool_shades' ? MOCHI_HIGHLIGHT : emotion === 'fired_up' ? '#E07B39' : '#F1C44D',
  };
}

type FaceVisualParts = ReturnType<typeof renderFaceVisualParts>;

/* -------------------------------------------------------------------------- */
/* Shared Face SVG Primitives (Reused by StaticFaceRig & AnimatedFaceRig)     */
/* -------------------------------------------------------------------------- */

const FaceSvg: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>{children}</Svg>
);

const AnimFaceSvg: React.FC<{ animStyle: ViewStyle; children: React.ReactNode }> = ({ animStyle, children }) => (
  <Animated.View style={[StyleSheet.absoluteFill, animStyle]}><FaceSvg>{children}</FaceSvg></Animated.View>
);

const HeadClipFrame: React.FC<{ g: FaceRigGeom; unit: number; children: React.ReactNode }> = ({ g, unit, children }) => {
  const clipW = Math.max(20, g.clipRight - g.clipLeft);
  const clipH = Math.max(20, g.clipBottom - g.clipTop);
  return (
    <View
      style={{ position: 'absolute', left: g.clipLeft * unit, top: g.clipTop * unit, width: clipW * unit, height: clipH * unit, borderRadius: Math.max(clipW, clipH) * unit * 0.48, overflow: 'hidden' }}
      pointerEvents="none"
    >
      <View style={{ position: 'absolute', left: -g.clipLeft * unit, top: -g.clipTop * unit, width: 100 * unit, height: 100 * unit }} pointerEvents="none">
        {children}
      </View>
    </View>
  );
};

function renderBlushGradientDef(id: string, cheekColor: string) {
  return (
    <Defs>
      <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
        <Stop offset="0" stopColor={cheekColor} stopOpacity={0.82} />
        <Stop offset="0.74" stopColor={cheekColor} stopOpacity={0.72} />
        <Stop offset="0.94" stopColor={cheekColor} stopOpacity={0.22} />
        <Stop offset="1" stopColor={cheekColor} stopOpacity={0} />
      </RadialGradient>
    </Defs>
  );
}

function renderCheekMark(cx: number, g: FaceRigGeom, parts: FaceVisualParts, gradId: string) {
  const { cheekY, cheekColor, isHashes, emotion } = g;
  if (isHashes) {
    return (
      <G>
        {emotion === 'pet_blush' && <Ellipse cx={cx} cy={cheekY} rx={parts.blushRx * 0.9} ry={parts.blushRy * 0.9} fill={`url(#${gradId})`} opacity={0.52} />}
        <G stroke={cheekColor} strokeWidth={1.65} strokeLinecap="round" opacity={parts.hashOpacity}>
          <Line x1={cx - 2.6} y1={cheekY + 1.2} x2={cx - 1.5} y2={cheekY - 1.1} />
          <Line x1={cx - 0.5} y1={cheekY + 1.2} x2={cx + 0.6} y2={cheekY - 1.1} />
          <Line x1={cx + 1.6} y1={cheekY + 1.2} x2={cx + 2.7} y2={cheekY - 1.1} />
        </G>
      </G>
    );
  }
  return (
    <G opacity={parts.blushOpacity}>
      <Ellipse cx={cx} cy={cheekY} rx={parts.blushRx} ry={parts.blushRy} fill={`url(#${gradId})`} />
      {emotion === 'pet_blush' && (
        <G stroke={MOCHI_HIGHLIGHT} strokeWidth={1.1} strokeLinecap="round" opacity={0.78}>
          <Line x1={cx - 1.3} y1={cheekY + 0.9} x2={cx - 0.3} y2={cheekY - 0.9} />
          <Line x1={cx + 0.5} y1={cheekY + 0.9} x2={cx + 1.5} y2={cheekY - 0.9} />
        </G>
      )}
    </G>
  );
}

function renderCheekPlaster(g: FaceRigGeom) {
  const { leftCheekX, cheekY, ink } = g;
  return (
    <G transform={`rotate(-14 ${leftCheekX} ${cheekY})`}>
      <Rect x={leftCheekX - 3.8} y={cheekY - 1.6} width={7.6} height={3.2} rx={1.2} fill="#EAD39E" stroke={ink} strokeWidth={1.35} />
      <Line x1={leftCheekX - 1.0} y1={cheekY - 1.4} x2={leftCheekX - 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
      <Line x1={leftCheekX + 1.0} y1={cheekY - 1.4} x2={leftCheekX + 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
    </G>
  );
}

function renderBlinkArc(cx: number, g: FaceRigGeom) {
  const { eyeY, er, eyeStroke, compact, eyeAnimMode, palette } = g;
  return eyeAnimMode === 1 ? (
    <Path d={`M ${cx - er * 0.94} ${eyeY + 0.8} Q ${cx} ${eyeY - er * 0.58} ${cx + er * 0.94} ${eyeY + 0.8}`} stroke={eyeStroke} strokeWidth={compact ? 2.4 : 2.15} strokeLinecap="round" fill="none" />
  ) : (
    <>
      <Path d={`M ${cx - er * 1.16} ${eyeY - 0.5} A ${er * 1.16} ${er * 0.92} 0 0 1 ${cx + er * 1.16} ${eyeY - 0.5} Q ${cx} ${eyeY - 0.5 + er * 0.68} ${cx - er * 1.16} ${eyeY - 0.5} Z`} fill={palette.lidFill ?? palette.base} />
      <Path d={`M ${cx - er * 1.12} ${eyeY - 0.45} Q ${cx} ${eyeY - 0.45 + er * 0.7} ${cx + er * 1.12} ${eyeY - 0.45}`} stroke={eyeStroke} strokeWidth={compact ? 2.35 : 2.05} strokeLinecap="round" fill="none" />
    </>
  );
}

function renderSweatDrop(g: FaceRigGeom) {
  const { markLeftX: x, sweatY: y, ink } = g;
  return (
    <G>
      <Path d={`M ${x} ${y - 2.15} C ${x} ${y - 2.15}, ${x + 1.9} ${y + 0.45}, ${x + 1.9} ${y + 1.65} A 1.9 1.9 0 1 1 ${x - 1.9} ${y + 1.65} C ${x - 1.9} ${y + 0.45}, ${x} ${y - 2.15}, ${x} ${y - 2.15} Z`} fill="#73B9D7" stroke={ink} strokeWidth={1.35} />
      <Circle cx={x - 0.56} cy={y + 1.4} r={0.56} fill={MOCHI_HIGHLIGHT} />
    </G>
  );
}

/* -------------------------------------------------------------------------- */
/* Zero-Hook Static FaceRig Fast Path                                         */
/* -------------------------------------------------------------------------- */

const StaticFaceRig: React.FC<{ g: FaceRigGeom; unit: number; hasEyewear: boolean; hasOpaqueEyewear: boolean }> = memo(
  function StaticFaceRig({ g, unit, hasEyewear, hasOpaqueEyewear }) {
    const rawUid = useId();
    const blushGradId = `facerig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}-blush`;
    const parts = renderFaceVisualParts(g);
    const {
      emotion, eyes, radius, rightEdge, leftCheekX, rightCheekX, eyeY, isWideGilled,
      markRightX, markTopY, joySparkleLCx, joySparkleRCx, joySparkleCy, hasExplicitEmotionBrows, eyeRollDeg,
    } = g;
    const rollTransform = eyeRollDeg !== 0 ? `rotate(${eyeRollDeg} ${eyes.x} ${eyes.y + 3})` : undefined;
    const hasExternalVfx =
      parts.showSweat || ((emotion === 'ecstatic_joy' || emotion === 'victory_proud') && !hasEyewear) ||
      emotion === 'pain_wince' || parts.showSparkle || emotion === 'heal_bliss' || emotion === 'dizzy_ko' || emotion === 'sleepy_doze';

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <HeadClipFrame g={g} unit={unit}>
          <FaceSvg>
            {!parts.hideBlush && renderBlushGradientDef(blushGradId, g.cheekColor)}
            <G transform={rollTransform}>
              {!parts.hideBlush && (
                <>
                  {renderCheekMark(leftCheekX, g, parts, blushGradId)}
                  {renderCheekMark(rightCheekX, g, parts, blushGradId)}
                </>
              )}
              {emotion === 'battered_grit' && renderCheekPlaster(g)}
              {!hasOpaqueEyewear && (
                <>
                  {parts.leftEye.base}{parts.leftEye.pupil}{parts.leftEye.catchlight}
                  {parts.rightEye.base}{parts.rightEye.pupil}{parts.rightEye.catchlight}
                </>
              )}
              {hasExplicitEmotionBrows && <>{parts.leftBrow}{parts.rightBrow}</>}
              {parts.mouthNode}
            </G>
          </FaceSvg>
        </HeadClipFrame>

        {hasExternalVfx && (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <FaceSvg>
              <G transform={rollTransform}>
                {parts.showSweat && renderSweatDrop(g)}
                {emotion === 'ecstatic_joy' && !hasEyewear && (
                  <>
                    <Sparkle4 cx={joySparkleLCx} cy={joySparkleCy} r={radius * 0.44} fill="#F7C948" strokeWidth={0.75} />
                    <Sparkle4 cx={joySparkleRCx} cy={joySparkleCy} r={radius * 0.44} fill="#F7C948" strokeWidth={0.75} />
                  </>
                )}
                {emotion === 'victory_proud' && !hasEyewear && (
                  <Sparkle4 cx={isWideGilled ? 75.5 : Math.min(89.5, rightEdge + 3.2)} cy={isWideGilled ? 11.5 : Math.max(19, eyeY - radius * 1.6)} r={radius * 0.56} fill="#F1C44D" strokeWidth={1.05} />
                )}
                {emotion === 'pain_wince' && (
                  <G>
                    <StarBurst cx={47.2} cy={5.2} outer={3.7} inner={1.6} fill="#F5B700" strokeWidth={1.25} />
                    <Sparkle4 cx={61.4} cy={6.4} r={2.6} fill="#E86552" strokeWidth={1.15} />
                  </G>
                )}
                {parts.showSparkle && <Sparkle4 cx={markRightX} cy={markTopY - 1.2} r={4.3} fill={parts.sparkleColor} strokeWidth={1.3} />}
                {emotion === 'heal_bliss' && (
                  <G stroke="#4A8E86" strokeWidth={2.4} strokeLinecap="round">
                    <Line x1={markRightX} y1={markTopY - 3.2} x2={markRightX} y2={markTopY + 2.8} />
                    <Line x1={markRightX - 3.0} y1={markTopY - 0.2} x2={markRightX + 3.0} y2={markTopY - 0.2} />
                  </G>
                )}
                {emotion === 'dizzy_ko' && (
                  <>
                    <StarBurst cx={eyes.x + 14.5} cy={markTopY - 1} outer={3.8} inner={1.6} fill="#F1C44D" strokeWidth={1.2} />
                    <StarBurst cx={eyes.x - 14.5} cy={markTopY - 1} outer={3.1} inner={1.3} fill="#E07B39" strokeWidth={1.15} />
                  </>
                )}
                {emotion === 'sleepy_doze' && <Path d="M 94 2.0 L 99.5 2.0 L 94 7.5 L 99.5 7.5" stroke="#4A5463" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
              </G>
            </FaceSvg>
          </View>
        )}
      </View>
    );
  }
);

/* -------------------------------------------------------------------------- */
/* Symmetric UI-Thread Face Animation Hooks (Zero Duplicated L/R Styles)      */
/* -------------------------------------------------------------------------- */

function useEyeBoxStyle(
  side: -1 | 1, faceBuf: SharedValue<number[]>, volBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  ox: number, oy: number, unit: number, eyeAnimMode: number, isClosedArcEmotion: boolean,
  useCleanBlinkArc: boolean, hasOpaqueEyewear: boolean
) {
  const blinkIdx = side < 0 ? 4 : 5;
  const phase2 = side < 0 ? 0 : 0.9;
  const phase3 = side < 0 ? 0 : 0.8;
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value, v = volBuf.value;
    const rawBlink = f[blinkIdx];
    const blink = rawBlink < 0 ? 0 : rawBlink > 1 ? 1 : rawBlink;
    const open = 1 - blink, fx = f[19], cheek = f[18];
    let sx = (1 + blink * 0.14) * (1 - side * v[0] * 0.08);
    let sy = isClosedArcEmotion ? 0.72 + 0.28 * open : 0.42 + 0.58 * open;
    let ty = isClosedArcEmotion ? blink * 0.25 - cheek * 0.25 : blink * 0.45 - cheek * 0.2;
    let op = hasOpaqueEyewear && v[5] < 0.15 ? 0 : 1;
    if (useCleanBlinkArc) op = blink >= 0.48 ? 0 : op;
    if (eyeAnimMode === 2) { const tw = 1 + Math.sin(fx * 2 + phase2) * 0.08; sx *= tw; sy *= tw; }
    else if (eyeAnimMode === 3) { const p = 1 + Math.sin(fx * 2 + phase3) * 0.07; sx *= p; sy *= p; }
    else if (eyeAnimMode === 5) { sy = (0.48 + 0.52 * open) * (1 + cheek * 0.09); ty = blink * 0.42 - cheek * 0.35; }
    else if (eyeAnimMode === 6) { sx *= 1 + blink * 0.08 + cheek * 0.05; sy = 0.45 + 0.55 * open; ty = blink * 0.55 - cheek * 0.25; }
    return {
      opacity: op,
      transform: [{ translateX: ox }, { translateY: ty * unit + oy }, { scaleX: sx }, { scaleY: sy }, { translateX: -ox }, { translateY: -oy }],
    };
  });
}

function useEyeSpinStyle(
  side: -1 | 1, faceBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  ox: number, oy: number, unit: number, eyeAnimMode: number
) {
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value, fx = f[19];
    let rot = 0, tx = 0, ty = 0;
    if (eyeAnimMode === 1) { rot = side * Math.sin(fx) * 18; tx = f[6] * 0.72; ty = f[7] * 0.55; }
    else if (eyeAnimMode === 2) rot = side < 0 ? Math.sin(fx * 2) * 6.5 : -Math.sin(fx * 2 + 0.7) * 6.5;
    return { transform: [{ translateX: tx * unit + ox }, { translateY: ty * unit + oy }, { rotate: `${rot}deg` }, { translateX: -ox }, { translateY: -oy }] };
  });
}

function useBlinkArcStyle(
  side: -1 | 1, faceBuf: SharedValue<number[]>, volBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  ox: number, oy: number, unit: number, useCleanBlinkArc: boolean, hasOpaqueEyewear: boolean
) {
  const blinkIdx = side < 0 ? 4 : 5;
  return useAnimatedStyle(() => {
    if (frameTick.value < 0 || !useCleanBlinkArc) return { opacity: 0 };
    if (hasOpaqueEyewear && volBuf.value[5] < 0.15) return { opacity: 0 };
    const raw = faceBuf.value[blinkIdx];
    const blink = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    return {
      opacity: blink >= 0.48 ? 1 : 0,
      transform: [{ translateX: ox }, { translateY: (-0.4 + blink * 0.9) * unit + oy }, { scaleX: 1.02 }, { scaleY: 1 }, { translateX: -ox }, { translateY: -oy }],
    };
  });
}

function usePupilStyle(
  side: -1 | 1, faceBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  ox: number, oy: number, gazeTravelX: number, gazeTravelY: number, unit: number, eyeAnimMode: number
) {
  const jxScale = side < 0 ? 1.4 : -1.15;
  const jyScale = side < 0 ? 1.4 : 1.3;
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const tx = (f[6] * gazeTravelX + (eyeAnimMode === 4 ? f[9] * jxScale : 0)) * unit;
    const ty = (f[7] * gazeTravelY + (eyeAnimMode === 4 ? f[10] * jyScale : 0)) * unit;
    return { transform: [{ translateX: tx + ox }, { translateY: ty + oy }, { scale: f[8] }, { translateX: -ox }, { translateY: -oy }] };
  });
}

function useBrowStyle(
  side: -1 | 1, faceBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  ox: number, oy: number, unit: number, hasExplicitEmotionBrows: boolean, suppressIdleBrows: boolean
) {
  const tyIdx = side < 0 ? 11 : 13;
  const rotIdx = side < 0 ? 12 : 14;
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value, ty = f[tyIdx], rot = f[rotIdx];
    const active = !suppressIdleBrows && (Math.abs(ty) > 0.14 || Math.abs(rot) > 1.2);
    return {
      opacity: hasExplicitEmotionBrows ? 1 : active ? Math.min(1, Math.abs(ty) * 1.4 + Math.abs(rot) * 0.18) : 0,
      transform: [{ translateX: ox }, { translateY: ty * unit + oy }, { rotate: `${rot}deg` }, { translateX: -ox }, { translateY: -oy }],
    };
  });
}

function useCheekStyle(
  side: -1 | 1, faceBuf: SharedValue<number[]>, volBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  ox: number, oy: number, unit: number
) {
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const yawSin = volBuf.value[0], lift = faceBuf.value[18];
    const edgeTuckX = side < 0 ? (yawSin < -0.2 ? -yawSin * 2.4 : 0) : (yawSin > 0.2 ? -yawSin * 2.4 : 0);
    return {
      opacity: 1,
      transform: [{ translateX: edgeTuckX * unit + ox }, { translateY: -lift * unit + oy }, { scaleX: 1 + lift * 0.05 }, { scaleY: 1 + lift * 0.04 }, { translateX: -ox }, { translateY: -oy }],
    };
  });
}

function useDizzyStarStyle(
  faceBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  ox: number, oy: number, unit: number, phaseOffset: number, rotSign: 1 | -1
) {
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const a = faceBuf.value[19] * 2 + phaseOffset;
    const depth = 0.5 + 0.5 * Math.sin(a);
    return {
      opacity: 0.52 + 0.48 * depth,
      transform: [
        { translateX: Math.cos(a) * 14.5 * unit + ox }, { translateY: Math.sin(a) * 3.8 * unit + oy },
        { rotate: `${rotSign * a * 57.3}deg` }, { scale: 0.72 + 0.38 * depth }, { translateX: -ox }, { translateY: -oy },
      ],
    };
  });
}

function useEyeSparkleStyle(
  faceBuf: SharedValue<number[]>, volBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  ox: number, oy: number, phasePulse: number, phaseRot: number, rotSign: 1 | -1
) {
  return useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const yc = volBuf.value[1], fx = faceBuf.value[19];
    const yawVis = yc < 0.86 ? 0 : (yc - 0.86) / 0.14;
    return {
      opacity: (0.9 + Math.sin(fx * 2 + phasePulse) * 0.1) * yawVis,
      transform: [
        { translateX: ox }, { translateY: oy }, { rotate: `${rotSign * Math.sin(fx + phaseRot) * 16}deg` },
        { scale: 0.88 + Math.sin(fx * 2 + phasePulse) * 0.16 }, { translateX: -ox }, { translateY: -oy },
      ],
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Live 60fps UI-Thread AnimatedFaceRig                                       */
/* -------------------------------------------------------------------------- */

const AnimatedFaceRig: React.FC<{
  g: FaceRigGeom;
  faceBuf: SharedValue<number[]>;
  volBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  unit: number;
  hasEyewear: boolean;
  hasOpaqueEyewear: boolean;
}> = memo(function AnimatedFaceRig({ g, faceBuf, volBuf, frameTick, unit, hasEyewear, hasOpaqueEyewear }) {
  const rawUid = useId();
  const blushGradId = `facerig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}-blush`;
  const {
    emotion, eyes, mouth, leftX, rightX, eyeY, radius, ink, cheekColor, rightEdge,
    cheekY, leftCheekX, rightCheekX, browY, isWideGilled, markRightX, markTopY, markLeftX,
    joySparkleLCx, joySparkleRCx, joySparkleCy, eyeAnimMode, hasExplicitEmotionBrows,
    isClosedArcEmotion, useCleanBlinkArc, suppressIdleBrows, eyeRollDeg,
  } = g;

  const faceOx = (eyes.x - 50) * unit, faceOy = (eyes.y + 3 - 50) * unit;
  const leftEyeOx = (leftX - 50) * unit, rightEyeOx = (rightX - 50) * unit;
  const eyeOy = ((eyeAnimMode === 1 ? eyeY - 0.8 : eyeY) - 50) * unit;
  const browOy = (browY - 50) * unit, mouthOx = (mouth.x - 50) * unit, mouthOy = (mouth.y - 50) * unit;
  const cheekOx = (eyes.x - 50) * unit, cheekOy = (cheekY - 50) * unit;
  const markLeftOx = (markLeftX - 50) * unit, markRightOx = (markRightX - 50) * unit, markTopOy = (markTopY - 50) * unit;
  const dizzyCenterOx = (eyes.x - 50) * unit, dizzyCenterOy = (markTopY - 1 - 50) * unit;
  const gazeTravelX = radius * 0.36, gazeTravelY = radius * 0.28;

  const facePlaneStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    return {
      opacity: volBuf.value[4] > 0.5 ? 0 : 1,
      transform: [
        { translateX: f[0] * unit + faceOx }, { translateY: f[1] * unit + faceOy },
        { rotate: `${eyeRollDeg}deg` }, { scaleX: f[2] }, { scaleY: f[3] },
        { translateX: -faceOx }, { translateY: -faceOy },
      ],
    };
  });

  const leftEyeStyle = useEyeBoxStyle(-1, faceBuf, volBuf, frameTick, leftEyeOx, eyeOy, unit, eyeAnimMode, isClosedArcEmotion, useCleanBlinkArc, hasOpaqueEyewear);
  const rightEyeStyle = useEyeBoxStyle(1, faceBuf, volBuf, frameTick, rightEyeOx, eyeOy, unit, eyeAnimMode, isClosedArcEmotion, useCleanBlinkArc, hasOpaqueEyewear);
  const leftEyeSpinStyle = useEyeSpinStyle(-1, faceBuf, frameTick, leftEyeOx, eyeOy, unit, eyeAnimMode);
  const rightEyeSpinStyle = useEyeSpinStyle(1, faceBuf, frameTick, rightEyeOx, eyeOy, unit, eyeAnimMode);
  const leftBlinkArcStyle = useBlinkArcStyle(-1, faceBuf, volBuf, frameTick, leftEyeOx, eyeOy, unit, useCleanBlinkArc, hasOpaqueEyewear);
  const rightBlinkArcStyle = useBlinkArcStyle(1, faceBuf, volBuf, frameTick, rightEyeOx, eyeOy, unit, useCleanBlinkArc, hasOpaqueEyewear);
  const leftPupilStyle = usePupilStyle(-1, faceBuf, frameTick, leftEyeOx, eyeOy, gazeTravelX, gazeTravelY, unit, eyeAnimMode);
  const rightPupilStyle = usePupilStyle(1, faceBuf, frameTick, rightEyeOx, eyeOy, gazeTravelX, gazeTravelY, unit, eyeAnimMode);
  const browLStyle = useBrowStyle(-1, faceBuf, frameTick, leftEyeOx, browOy, unit, hasExplicitEmotionBrows, suppressIdleBrows);
  const browRStyle = useBrowStyle(1, faceBuf, frameTick, rightEyeOx, browOy, unit, hasExplicitEmotionBrows, suppressIdleBrows);
  const leftCheekStyle = useCheekStyle(-1, faceBuf, volBuf, frameTick, cheekOx, cheekOy, unit);
  const rightCheekStyle = useCheekStyle(1, faceBuf, volBuf, frameTick, cheekOx, cheekOy, unit);

  const catchlightStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    return { transform: [{ translateX: (f[6] * gazeTravelX * 0.6 + f[9]) * unit }, { translateY: (f[7] * gazeTravelY * 0.6 + f[10]) * unit }] };
  });

  const mouthStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    return {
      transform: [
        { translateX: f[17] * unit + mouthOx }, { translateY: f[15] * 0.65 * unit + mouthOy },
        { scaleX: f[16] }, { scaleY: 1 + f[15] * 0.42 }, { translateX: -mouthOx }, { translateY: -mouthOy },
      ],
    };
  });

  const mouthChatterStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value, open = f[15];
    return {
      opacity: open > 0.28 ? Math.min(1, (open - 0.28) * 4.5) : 0,
      transform: [
        { translateX: mouthOx }, { translateY: mouthOy },
        { scaleX: f[16] * (0.75 + open * 0.35) }, { scaleY: 0.15 + open * 0.95 }, { translateX: -mouthOx }, { translateY: -mouthOy },
      ],
    };
  });

  const sweatVfxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const blinkFade = f[4] < 0.08 ? 1 : f[4] > 0.55 ? 0 : 1 - (f[4] - 0.08) / 0.47;
    const u = (f[19] / TWO_PI) % 1, sy = 0.9 + u * 0.16;
    return {
      opacity: (u < 0.12 ? u / 0.12 : u > 0.78 ? (1 - u) / 0.22 : 1) * blinkFade,
      transform: [
        { translateX: markLeftOx }, { translateY: (u * u * 1.2 + f[4] * 1.6) * unit + markTopOy },
        { scaleX: 1 / Math.sqrt(sy) }, { scaleY: sy }, { translateX: -markLeftOx }, { translateY: -markTopOy },
      ],
    };
  });

  const popVeinVfxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const fx = faceBuf.value[19];
    let scale = 0.34, op = 0;
    if (fx < 0.25) {
      const u = fx / 0.25;
      scale = 0.45 + 0.69 * (1 - (1 - u) * (1 - u));
      op = Math.min(1, u * 3);
    } else if (fx < 1.05) {
      scale = 1.04 + Math.cos(((fx - 0.25) / 0.8) * TWO_PI * 2) * 0.1;
      op = 1;
    } else if (fx < 1.65) {
      const u = (fx - 1.05) / 0.6;
      const e = u * u * (3 - 2 * u);
      scale = 1.14 - e * 0.8;
      op = 1 - e;
    }
    const ox = (17.5 - 50) * unit, oy = (11.5 - 50) * unit;
    return { opacity: op, transform: [{ translateX: ox }, { translateY: oy }, { scale }, { translateX: -ox }, { translateY: -oy }] };
  });

  const sparkleVfxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const fx = faceBuf.value[19];
    return {
      transform: [
        { translateX: markRightOx }, { translateY: markTopOy }, { rotate: `${Math.sin(fx) * 26}deg` },
        { scale: 0.82 + Math.sin(fx * 2) * 0.24 }, { translateX: -markRightOx }, { translateY: -markTopOy },
      ],
    };
  });

  const healVfxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const u = (faceBuf.value[19] / TWO_PI) % 1;
    const e = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.18 ? u / 0.18 : u > 0.72 ? (1 - u) / 0.28 : 1,
      transform: [{ translateX: markRightOx }, { translateY: -e * 6.5 * unit + markTopOy }, { scale: 0.85 + e * 0.28 }, { translateX: -markRightOx }, { translateY: -markTopOy }],
    };
  });

  const dizzyStar1Style = useDizzyStarStyle(faceBuf, frameTick, dizzyCenterOx, dizzyCenterOy, unit, 0, 1);
  const dizzyStar2Style = useDizzyStarStyle(faceBuf, frameTick, dizzyCenterOx, dizzyCenterOy, unit, Math.PI, -1);
  const eyeSparkleOy = (joySparkleCy - 50) * unit;
  const eyeSparkleLStyle = useEyeSparkleStyle(faceBuf, volBuf, frameTick, (joySparkleLCx - 50) * unit, eyeSparkleOy, 0, 0, 1);
  const eyeSparkleRStyle = useEyeSparkleStyle(faceBuf, volBuf, frameTick, (joySparkleRCx - 50) * unit, eyeSparkleOy, 1.9, 1.1, -1);

  const sleepyZzzStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const u = (faceBuf.value[19] / TWO_PI) % 1;
    const e = 1 - (1 - u) * (1 - u);
    return {
      opacity: u < 0.2 ? u / 0.2 : u > 0.75 ? (1 - u) / 0.25 : 0.92,
      transform: [
        { translateX: Math.sin(u * TWO_PI) * 2.2 * unit + markRightOx }, { translateY: -e * 9.5 * unit + markTopOy },
        { scale: 0.65 + e * 0.48 }, { translateX: -markRightOx }, { translateY: -markTopOy },
      ],
    };
  });

  const parts = renderFaceVisualParts(g);
  const renderAnimEye = (eye: EyeLayers, cx: number, boxStyle: ViewStyle, spinStyle: ViewStyle, pupilStyle: ViewStyle, blinkStyle: ViewStyle) => (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, boxStyle]}>
        {eye.base && <AnimFaceSvg animStyle={spinStyle}>{eye.base}</AnimFaceSvg>}
        {eye.pupil && <AnimFaceSvg animStyle={pupilStyle}>{eye.pupil}</AnimFaceSvg>}
        {eye.catchlight && <AnimFaceSvg animStyle={catchlightStyle}>{eye.catchlight}</AnimFaceSvg>}
      </Animated.View>
      {useCleanBlinkArc && <AnimFaceSvg animStyle={blinkStyle}>{renderBlinkArc(cx, g)}</AnimFaceSvg>}
    </>
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <HeadClipFrame g={g} unit={unit}>
        <Animated.View style={[StyleSheet.absoluteFill, facePlaneStyle]} pointerEvents="none">
          {!parts.hideBlush && (
            <>
              <AnimFaceSvg animStyle={leftCheekStyle}>
                {renderBlushGradientDef(`${blushGradId}-l`, cheekColor)}
                {renderCheekMark(leftCheekX, g, parts, `${blushGradId}-l`)}
              </AnimFaceSvg>
              <AnimFaceSvg animStyle={rightCheekStyle}>
                {renderBlushGradientDef(`${blushGradId}-r`, cheekColor)}
                {renderCheekMark(rightCheekX, g, parts, `${blushGradId}-r`)}
              </AnimFaceSvg>
            </>
          )}
          {emotion === 'battered_grit' && <View style={StyleSheet.absoluteFill}><FaceSvg>{renderCheekPlaster(g)}</FaceSvg></View>}

          {renderAnimEye(parts.leftEye, leftX, leftEyeStyle, leftEyeSpinStyle, leftPupilStyle, leftBlinkArcStyle)}
          {renderAnimEye(parts.rightEye, rightX, rightEyeStyle, rightEyeSpinStyle, rightPupilStyle, rightBlinkArcStyle)}

          {!suppressIdleBrows && (
            <>
              <AnimFaceSvg animStyle={browLStyle}>{parts.leftBrow}</AnimFaceSvg>
              <AnimFaceSvg animStyle={browRStyle}>{parts.rightBrow}</AnimFaceSvg>
            </>
          )}

          {parts.showChatterInterior && (
            <AnimFaceSvg animStyle={mouthChatterStyle}>
              <Path d={`M ${mouth.x - 3.2 * mouth.scale} ${mouth.y + 0.6} C ${mouth.x - 3.3 * mouth.scale} ${mouth.y + 5.2 * mouth.scale}, ${mouth.x + 3.3 * mouth.scale} ${mouth.y + 5.2 * mouth.scale}, ${mouth.x + 3.2 * mouth.scale} ${mouth.y + 0.6} Q ${mouth.x} ${mouth.y} ${mouth.x - 3.2 * mouth.scale} ${mouth.y + 0.6} Z`} fill="#DE8384" stroke={ink} strokeWidth={1.6} strokeLinejoin="round" />
              <Ellipse cx={mouth.x} cy={mouth.y + 3.2 * mouth.scale} rx={1.5 * mouth.scale} ry={0.8 * mouth.scale} fill="#F2A9AA" />
            </AnimFaceSvg>
          )}
          <AnimFaceSvg animStyle={mouthStyle}>{parts.mouthNode}</AnimFaceSvg>
        </Animated.View>
      </HeadClipFrame>

      {/* External Unclipped Crown & Temple Emotion VFX */}
      <Animated.View style={[StyleSheet.absoluteFill, facePlaneStyle]} pointerEvents="none">
        {parts.showSweat && <AnimFaceSvg animStyle={sweatVfxStyle}>{renderSweatDrop(g)}</AnimFaceSvg>}
        {emotion === 'ecstatic_joy' && !hasEyewear && (
          <>
            <AnimFaceSvg animStyle={eyeSparkleLStyle}><Sparkle4 cx={joySparkleLCx} cy={joySparkleCy} r={radius * 0.44} fill="#F7C948" strokeWidth={0.75} /></AnimFaceSvg>
            <AnimFaceSvg animStyle={eyeSparkleRStyle}><Sparkle4 cx={joySparkleRCx} cy={joySparkleCy} r={radius * 0.44} fill="#F7C948" strokeWidth={0.75} /></AnimFaceSvg>
          </>
        )}
        {emotion === 'victory_proud' && !hasEyewear && (
          <AnimFaceSvg animStyle={eyeSparkleRStyle}>
            <Sparkle4 cx={isWideGilled ? 75.5 : Math.min(89.5, rightEdge + 3.2)} cy={isWideGilled ? 11.5 : Math.max(19, eyeY - radius * 1.6)} r={radius * 0.56} fill="#F1C44D" strokeWidth={1.05} />
          </AnimFaceSvg>
        )}
        {emotion === 'pain_wince' && (
          <AnimFaceSvg animStyle={popVeinVfxStyle}>
            <G>
              <StarBurst cx={47.2} cy={5.2} outer={3.7} inner={1.6} fill="#F5B700" strokeWidth={1.25} />
              <Sparkle4 cx={61.4} cy={6.4} r={2.6} fill="#E86552" strokeWidth={1.15} />
            </G>
          </AnimFaceSvg>
        )}
        {parts.showSparkle && (
          <AnimFaceSvg animStyle={sparkleVfxStyle}><Sparkle4 cx={markRightX} cy={markTopY - 1.2} r={4.3} fill={parts.sparkleColor} strokeWidth={1.3} /></AnimFaceSvg>
        )}
        {emotion === 'heal_bliss' && (
          <AnimFaceSvg animStyle={healVfxStyle}>
            <G stroke="#4A8E86" strokeWidth={2.4} strokeLinecap="round">
              <Line x1={markRightX} y1={markTopY - 3.2} x2={markRightX} y2={markTopY + 2.8} />
              <Line x1={markRightX - 3.0} y1={markTopY - 0.2} x2={markRightX + 3.0} y2={markTopY - 0.2} />
            </G>
          </AnimFaceSvg>
        )}
        {emotion === 'dizzy_ko' && (
          <>
            <AnimFaceSvg animStyle={dizzyStar1Style}><StarBurst cx={eyes.x} cy={markTopY - 1} outer={3.8} inner={1.6} fill="#F1C44D" strokeWidth={1.2} /></AnimFaceSvg>
            <AnimFaceSvg animStyle={dizzyStar2Style}><StarBurst cx={eyes.x} cy={markTopY - 1} outer={3.1} inner={1.3} fill="#E07B39" strokeWidth={1.15} /></AnimFaceSvg>
          </>
        )}
        {emotion === 'sleepy_doze' && (
          <AnimFaceSvg animStyle={sleepyZzzStyle}><Path d="M 94 2.0 L 99.5 2.0 L 94 7.5 L 99.5 7.5" stroke="#4A5463" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></AnimFaceSvg>
        )}
      </Animated.View>
    </View>
  );
});

export const FaceRig: React.FC<FaceRigProps> = memo(function FaceRig({
  emotion, eyeStyle, cheekStyle, sockets, palette, faceBuf, volBuf, frameTick,
  staticMode = false, unit, hasArticulatedBeak = false, hasEyewear = false,
  hasOpaqueEyewear = false, blinkStageOverride, compact = false, silhouette = false,
}) {
  if (silhouette) return null;
  const g = buildFaceRigGeometry({ emotion, eyeStyle, cheekStyle, sockets, palette, hasArticulatedBeak, blinkStageOverride, compact });
  if (staticMode || !faceBuf || !volBuf || !frameTick) {
    return <StaticFaceRig g={g} unit={unit} hasEyewear={hasEyewear} hasOpaqueEyewear={hasOpaqueEyewear} />;
  }
  return <AnimatedFaceRig g={g} faceBuf={faceBuf} volBuf={volBuf} frameTick={frameTick} unit={unit} hasEyewear={hasEyewear} hasOpaqueEyewear={hasOpaqueEyewear} />;
});

const styles = StyleSheet.create({
  svgOverflow: { overflow: 'visible' },
});
