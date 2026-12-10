import React, { memo, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
  Svg,
} from 'react-native-svg';
import {
  CrescentEye,
  HalfBlinkLidEye,
  KoCrossEye,
  ShutBlinkEye,
  WinceChevronEye,
} from '@/components/creatures/eyes';
import { Sparkle4, StarBurst } from '@/components/illustration/primitives';
import { EYE_STYLES_BY_ID, isEmotionBlinkable } from './emotions';
import { taperedSpiralPath, taperedWaveMouthPath } from './ink';
import { MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, resolveMouthSocket } from './mannequin';
import type {
  CharacterPalette,
  CharacterSockets,
  CheekBlushStyle,
  EyeStyleId,
  RigEmotionId,
} from './types';

/* -------------------------------------------------------------------------- */
/* Zero-Allocation 20-Float UI-Thread Face Animation Buffer                   */
/* -------------------------------------------------------------------------- */

export const FACE_BUF = {
  /** 2.5D horizontal face-plane parallax shift (SVG units) */
  faceTx: 0,
  /** 2.5D vertical face-plane pitch shift (SVG units) */
  faceTy: 1,
  /** 2.5D cosine foreshortening * emotion squash-pop X */
  faceScaleX: 2,
  /** Emotion squash-pop Y (0.80 -> 1.12 -> 1.0 on expression swaps) */
  faceScaleY: 3,
  /** Continuous left-eye blink squeeze (`0` open .. `1` shut) */
  blinkL: 4,
  /** Continuous right-eye blink squeeze (`0` open .. `1` shut; 1f staggered on casual blinks!) */
  blinkR: 5,
  /** Live eye gaze X (`-1..+1`, leads headYaw by 2–3 frames!) */
  gazeX: 6,
  /** Live eye gaze Y (`-1..+1`) */
  gazeY: 7,
  /** Dynamic pupil scale (`0.65` shock pinprick .. `1.28` awe/joy dilation) */
  pupilScale: 8,
  /** Lagged glossy catchlight X offset (SVG units) */
  catchTx: 9,
  /** Lagged glossy catchlight Y offset (SVG units) */
  catchTy: 10,
  /** Independent left eyebrow vertical offset (SVG units; negative = raised) */
  browLTy: 11,
  /** Independent left eyebrow roll angle (degrees) */
  browLRot: 12,
  /** Independent right eyebrow vertical offset (SVG units; negative = raised) */
  browRTy: 13,
  /** Independent right eyebrow roll angle (degrees) */
  browRRot: 14,
  /** Continuous mouth open / laugh chatter / Penguin 2-part beak parting (`0..1`) */
  mouthOpen: 15,
  /** Continuous mouth horizontal width multiplier (`0.7..1.35`) */
  mouthWidth: 16,
  /** Rapid horizontal mouth tremble offset on pain/urgent/mistake (SVG units) */
  mouthJitter: 17,
  /** Cheek lift on happy smiles/squints (`0..2.2` SVG units) */
  cheekLift: 18,
  /** Continuous monotonic phase (`0..TAU`) driving spiral spin, star twinkle, 3D dizzy orbit, sweat drop, Zzz */
  fxPhase: 19,
} as const;

export const FACE_BUF_LEN = 20;

export function makeNeutralFaceBuffer(): number[] {
  return [
    0, 0, 1, 1, // faceTx, faceTy, faceScaleX, faceScaleY
    0, 0, // blinkL, blinkR
    0, 0, 1, // gazeX, gazeY, pupilScale
    0, 0, // catchTx, catchTy
    0, 0, 0, 0, // browLTy, browLRot, browRTy, browRRot
    0, 1, 0, // mouthOpen, mouthWidth, mouthJitter
    0, 0, // cheekLift, fxPhase
  ];
}

export interface FaceRigProps {
  emotion: RigEmotionId;
  eyeStyle: EyeStyleId;
  cheekStyle: CheekBlushStyle;
  sockets: CharacterSockets;
  palette: CharacterPalette;
  /** Shared UI-thread 20-float face buffer mutated in place by SkeletalRigRenderer's single frame callback */
  faceBuf?: SharedValue<number[]>;
  /** Shared 2.5D yaw sin in [-1, 1] for near/far eye foreshortening & back-face fade */
  volBuf?: SharedValue<number[]>;
  /** Reactive scalar frame counter incremented per tick so Reanimated re-evaluates in-place mutated buffers */
  frameTick?: SharedValue<number>;
  /** Zero-hook static portrait fast path (lightweight/static rigs: 0 Reanimated hooks, 1-2 `<Svg>` layers) */
  staticMode?: boolean;
  /** Pixel units per 1 SVG unit (`size / 100`) */
  unit: number;
  /** True when the character defines 2-part articulated `beakUpper`/`beakLower` (Penguin) */
  hasArticulatedBeak?: boolean;
  /** True when dark eyewear / shades are equipped (suppresses eye-corner joy sparkles poking behind frames!) */
  hasEyewear?: boolean;
  /** True when opaque dark sunglasses/visor cover the eye region (hides eyes behind lenses unless shades peek down!) */
  hasOpaqueEyewear?: boolean;
  /** Optional manual blink stage override (`0` open, `1` half, `2` shut) for deterministic snapshots */
  blinkStageOverride?: 0 | 1 | 2;
  /** Boost stroke clarity on tiny HUD avatars (`<= 52px`) */
  compact?: boolean;
  /** Hide cleanly during solid `#121212` Silhouette Audit */
  silhouette?: boolean;
}

const TWO_PI = Math.PI * 2;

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
  emotion,
  eyeStyle,
  cheekStyle,
  sockets,
  palette,
  hasArticulatedBeak,
  blinkStageOverride,
  compact,
}: FaceRigGeometryInput) {
  const { eyes } = sockets;
  const mouth = resolveMouthSocket(sockets);

  const halfSpan = eyes.eyeSpan / 2;
  const leftX = eyes.x - halfSpan;
  const rightX = eyes.x + halfSpan;
  const eyeY = eyes.y;
  const baseRadius = eyes.eyeRadius ?? 4.3;
  const radius = Math.min(baseRadius * (compact ? 1.07 : 1), eyes.eyeSpan * 0.28);

  const darkMask = Boolean(palette.darkEyeMask);
  const ink = palette.stroke || MOCHI_INK;
  const eyeStroke = darkMask ? MOCHI_HIGHLIGHT : ink;
  const pupilColor = darkMask ? ink : (palette.iris || ink);
  const cheekColor = palette.cheek || MOCHI_BLUSH;

  const rightEdge = eyes.rightTempleX ?? eyes.x + (eyes.x - eyes.templeX);
  const isHashes = cheekStyle === 'hashes';
  const cheekY = isHashes
    ? darkMask
      ? eyeY + Math.max(9.8, radius * 2.58)
      : eyeY + radius * 2.04
    : eyeY + radius * 1.46;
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

  const eyeAnimMode =
    emotion !== 'neutral'
      ? 0
      : eyeStyle === 'spiral_swirl'
        ? 1
        : eyeStyle === 'star_eyes'
          ? 2
          : eyeStyle === 'diamond_gleam'
            ? 3
            : eyeStyle === 'googly_wide'
              ? 4
              : eyeStyle === 'happy_arcs'
                ? 5
                : eyeStyle === 'chill_lines'
                  ? 6
                  : 0;

  const isNeutral = emotion === 'neutral';
  const hasExplicitEmotionBrows =
    emotion === 'confident' ||
    emotion === 'cool_shades' ||
    emotion === 'focused' ||
    emotion === 'fired_up' ||
    emotion === 'attack_fierce' ||
    emotion === 'counter_parry' ||
    emotion === 'shield_block' ||
    emotion === 'mistake_oops' ||
    emotion === 'urgent_sweat' ||
    emotion === 'defeat_slump' ||
    emotion === 'battered_grit' ||
    emotion === 'aha_hint' ||
    emotion === 'powerup_hype' ||
    emotion === 'silly_blep';

  const isClosedArcEmotion =
    emotion === 'ecstatic_joy' ||
    emotion === 'victory_proud' ||
    emotion === 'grace_relief' ||
    emotion === 'heal_bliss' ||
    emotion === 'pet_blush' ||
    emotion === 'pain_wince' ||
    emotion === 'sleepy_doze' ||
    emotion === 'dizzy_ko';

  const useCleanBlinkArc =
    !isClosedArcEmotion &&
    (eyeAnimMode === 0 || eyeAnimMode === 1 || eyeAnimMode === 2 || eyeAnimMode === 4);

  const suppressIdleBrows =
    !hasExplicitEmotionBrows &&
    (eyeAnimMode === 1 || emotion === 'ecstatic_joy' || emotion === 'pet_blush' || emotion === 'victory_proud');

  const eyeRollDeg = eyes.angle ?? 0;

  return {
    eyes,
    mouth,
    leftX,
    rightX,
    eyeY,
    radius,
    darkMask,
    ink,
    eyeStroke,
    pupilColor,
    cheekColor,
    rightEdge,
    isHashes,
    cheekY,
    leftCheekX,
    rightCheekX,
    browY,
    er,
    isWideGilled,
    markRightX,
    markTopY,
    markLeftX,
    sweatY,
    joySparkleLCx,
    joySparkleRCx,
    joySparkleCy,
    eyeAnimMode,
    isNeutral,
    hasExplicitEmotionBrows,
    isClosedArcEmotion,
    useCleanBlinkArc,
    suppressIdleBrows,
    eyeRollDeg,
    emotion,
    eyeStyle,
    palette,
    hasArticulatedBeak,
    blinkStageOverride,
    compact,
    clipLeft: Math.max(10, eyes.templeX + 3.4),
    clipRight: Math.min(90, rightEdge - 3.4),
    clipTop: Math.max(10, sockets.hat.y + 0.6),
    clipBottom: Math.min(62, sockets.neck.y - 1.4),
  };
}

type FaceRigGeom = ReturnType<typeof buildFaceRigGeometry>;

function renderFaceVisualParts(g: FaceRigGeom) {
  const {
    emotion,
    eyeStyle,
    palette,
    hasArticulatedBeak,
    blinkStageOverride,
    compact,
    leftX,
    rightX,
    eyeY,
    radius,
    darkMask,
    ink,
    eyeStroke,
    pupilColor,
    browY,
    er,
    mouth,
    isNeutral,
  } = g;

  const renderEyeLayers = (cx: number, isRight: boolean) => {
    const dir: 1 | -1 = isRight ? 1 : -1;
    const sw = compact ? 3.2 : 2.9;

    // Deterministic static 3-step blink geometry strictly when `blinkStageOverride` is explicitly passed
    const eyeStyleBlinkable = EYE_STYLES_BY_ID[eyeStyle]?.blinkable ?? true;
    const canBlinkOverride =
      emotion === 'neutral' ? eyeStyleBlinkable : isEmotionBlinkable(emotion);
    const allowEyeBlink =
      !(emotion === 'battered_grit' && isRight) && !(emotion === 'silly_blep' && isRight);
    if (blinkStageOverride !== undefined && canBlinkOverride && allowEyeBlink) {
      const lidFill = palette.lidFill ?? (darkMask ? ink : palette.base);
      if (blinkStageOverride === 2) {
        return {
          base: <ShutBlinkEye cx={cx} cy={eyeY} r={er} stroke={eyeStroke} />,
          pupil: null,
          catchlight: null,
        };
      }
      if (blinkStageOverride === 1) {
        return {
          base: (
            <HalfBlinkLidEye
              cx={cx}
              cy={eyeY}
              r={radius}
              stroke={eyeStroke}
              irisColor={pupilColor}
              lidFill={lidFill}
              darkMask={darkMask}
            />
          ),
          pupil: null,
          catchlight: null,
        };
      }
    }

    // Determine whether this eye uses separate animated pupil + catchlight layers
    const isStandardPupilEmotion =
      emotion === 'focused' ||
      emotion === 'fired_up' ||
      emotion === 'aha_hint' ||
      (emotion === 'battered_grit' && !isRight) ||
      (emotion === 'silly_blep' && !isRight) ||
      (emotion === 'counter_parry' && !isRight) ||
      (emotion === 'neutral' && eyeStyle === 'cozy_dots');

    if (isStandardPupilEmotion) {
      const r =
        emotion === 'aha_hint'
          ? radius * 1.18
          : emotion === 'fired_up' || emotion === 'silly_blep'
            ? radius * 1.12
            : emotion === 'focused'
              ? radius * 1.1
              : emotion === 'counter_parry'
                ? radius * 1.04
                : radius * 0.96;
      const innerR = darkMask ? r * 0.94 : r;
      const goldGlint = emotion === 'counter_parry';
      const extraSpark = emotion === 'focused' || emotion === 'aha_hint' || emotion === 'silly_blep' || emotion === 'fired_up';

      return {
        base: darkMask ? <Circle cx={cx} cy={eyeY} r={r * 1.24} fill={MOCHI_HIGHLIGHT} /> : null,
        pupil: <Circle cx={cx} cy={eyeY} r={innerR} fill={pupilColor} />,
        catchlight: (
          <G>
            <Circle
              cx={cx - innerR * 0.3}
              cy={eyeY - innerR * 0.32}
              r={innerR * (goldGlint ? 0.44 : 0.39)}
              fill={goldGlint ? '#F1C44D' : MOCHI_HIGHLIGHT}
            />
            {extraSpark && (
              <Circle
                cx={cx + innerR * 0.32}
                cy={eyeY + innerR * 0.28}
                r={innerR * 0.21}
                fill={MOCHI_HIGHLIGHT}
              />
            )}
          </G>
        ),
      };
    }

    if (emotion === 'neutral') {
      switch (eyeStyle) {
        case 'happy_arcs':
          return {
            base: (
              <Path
                d={`M ${cx - er * 1.22} ${eyeY + er * 0.38} Q ${cx + dir * 0.2} ${eyeY - er * 1.05} ${cx + er * 1.22} ${eyeY + er * 0.38}`}
                stroke={eyeStroke}
                strokeWidth={compact ? 3.2 : 2.95}
                strokeLinecap="round"
                fill="none"
              />
            ),
            pupil: null,
            catchlight: null,
          };
        case 'chill_lines':
          return {
            base: (
              <Line
                x1={cx - er * 1.24}
                y1={eyeY + 0.1}
                x2={cx + er * 1.24}
                y2={eyeY + 0.1}
                stroke={eyeStroke}
                strokeWidth={compact ? 3.35 : 3.1}
                strokeLinecap="round"
              />
            ),
            pupil: null,
            catchlight: null,
          };
        case 'diamond_gleam': {
          const dw = radius * 0.9;
          const dh = radius * 1.42;
          const pts = `${cx},${eyeY - dh} ${cx + dw},${eyeY} ${cx},${eyeY + dh} ${cx - dw},${eyeY}`;
          return {
            base: (
              <Polygon
                points={pts}
                fill={MOCHI_HIGHLIGHT}
                stroke={ink}
                strokeWidth={darkMask ? 1.85 : 2.4}
                strokeLinejoin="round"
              />
            ),
            pupil: null,
            catchlight: null,
          };
        }
        case 'googly_wide': {
          const bigR = radius * 1.24;
          const pupilOffsetX = isRight ? bigR * 0.27 : -bigR * 0.29;
          const pupilOffsetY = isRight ? -bigR * 0.25 : bigR * 0.27;
          const pupilR = isRight ? bigR * 0.35 : bigR * 0.37;
          return {
            base: (
              <Circle
                cx={cx}
                cy={eyeY}
                r={bigR}
                fill={MOCHI_HIGHLIGHT}
                stroke={ink}
                strokeWidth={compact ? 1.9 : 1.65}
              />
            ),
            pupil: <Circle cx={cx + pupilOffsetX} cy={eyeY + pupilOffsetY} r={pupilR} fill={ink} />,
            catchlight: null,
          };
        }
        case 'star_eyes':
          return {
            base: (
              <Polygon
                points={buildPlumpStarPoints(cx, eyeY, radius * 1.24, radius * 0.65)}
                fill={darkMask ? MOCHI_HIGHLIGHT : ink}
                stroke={ink}
                strokeWidth={1.65}
                strokeLinejoin="round"
              />
            ),
            pupil: null,
            catchlight: null,
          };
        case 'spiral_swirl':
          return {
            base: (
              <Path
                d={taperedSpiralPath(cx, eyeY - 0.8, radius * 1.26, dir, compact ? 1.72 : 1.46, 2.2)}
                fill={eyeStroke}
                stroke="none"
              />
            ),
            pupil: null,
            catchlight: null,
          };
        case 'plus_cross':
          return {
            base: (
              <G stroke={eyeStroke} strokeWidth={sw + 0.55} strokeLinecap="round">
                <Line x1={cx - radius * 0.96} y1={eyeY} x2={cx + radius * 0.96} y2={eyeY} />
                <Line x1={cx} y1={eyeY - radius * 0.96} x2={cx} y2={eyeY + radius * 0.96} />
              </G>
            ),
            pupil: null,
            catchlight: null,
          };
        case 'sleepy_lids': {
          const r = radius * 1.15;
          const lidY = eyeY - r * 0.08;
          return {
            base: (
              <G>
                <Path
                  d={`M ${cx - r} ${lidY} A ${r} ${r * 0.92} 0 0 1 ${cx + r} ${lidY} Z`}
                  fill={darkMask ? '#4B4342' : palette.shadow}
                  opacity={0.72}
                />
                <Path
                  d={`M ${cx - r} ${lidY} A ${r} ${r * 0.88} 0 0 0 ${cx + r} ${lidY} Z`}
                  fill="#F7F1DE"
                  stroke={ink}
                  strokeWidth={2.2}
                  strokeLinejoin="round"
                />
                <Line
                  x1={cx - r * 1.14}
                  y1={lidY}
                  x2={cx + r * 1.14}
                  y2={lidY}
                  stroke={ink}
                  strokeWidth={2.6}
                  strokeLinecap="round"
                />
              </G>
            ),
            pupil: (
              <Path
                d={`M ${cx - r * 0.44} ${lidY} A ${r * 0.44} ${r * 0.44} 0 0 0 ${cx + r * 0.44} ${lidY} Z`}
                fill={ink}
              />
            ),
            catchlight: null,
          };
        }
        case 'target_rings': {
          const bigR = radius * 1.28;
          return {
            base: (
              <Circle
                cx={cx}
                cy={eyeY}
                r={bigR}
                fill="#F6F2DF"
                stroke={ink}
                strokeWidth={2.3}
              />
            ),
            pupil: (
              <Circle
                cx={cx}
                cy={eyeY}
                r={bigR * 0.52}
                fill="#F6F2DF"
                stroke={ink}
                strokeWidth={2.4}
              />
            ),
            catchlight: null,
          };
        }
        default:
          return { base: null, pupil: null, catchlight: null };
      }
    }

    // Dynamic Gameplay Emotions
    switch (emotion) {
      case 'confident':
      case 'cool_shades': {
        const lidY = eyeY - radius * 0.22;
        const lidSpan = darkMask ? radius * 1.04 : radius * 1.28;
        return {
          base: (
            <G>
              {darkMask && (
                <Path
                  d={`M ${cx - radius * 1.12} ${lidY} A ${radius * 1.12} ${radius * 1.1} 0 1 0 ${cx + radius * 1.12} ${lidY} Z`}
                  fill={MOCHI_HIGHLIGHT}
                />
              )}
              <Line
                x1={cx - lidSpan}
                y1={lidY}
                x2={cx + lidSpan}
                y2={lidY + (emotion === 'cool_shades' ? 0 : -dir * 0.6)}
                stroke={eyeStroke}
                strokeWidth={2.7}
                strokeLinecap="round"
              />
            </G>
          ),
          pupil: (
            <Path
              d={`M ${cx - radius * 0.96} ${lidY} A ${radius * 0.96} ${radius * 0.96} 0 1 0 ${cx + radius * 0.96} ${lidY} Z`}
              fill={pupilColor}
            />
          ),
          catchlight: (
            <Circle
              cx={cx - radius * 0.26}
              cy={eyeY + radius * 0.14}
              r={radius * 0.3}
              fill={MOCHI_HIGHLIGHT}
            />
          ),
        };
      }
      case 'urgent_sweat':
        return {
          base: (
            <Circle
              cx={cx}
              cy={eyeY}
              r={radius * 1.28}
              fill={MOCHI_HIGHLIGHT}
              stroke={ink}
              strokeWidth={2.3}
            />
          ),
          pupil: <Circle cx={cx} cy={eyeY} r={radius * 0.4} fill={ink} />,
          catchlight: null,
        };
      case 'attack_fierce': {
        const innerY = eyeY - radius * 0.05;
        const outerY = eyeY - radius * 0.58;
        const x1 = cx - dir * er * 1.16;
        const x2 = cx + dir * er * 1.2;
        const lidY = eyeY - radius * 0.15;
        return {
          base: (
            <G>
              {darkMask && (
                <Path
                  d={`M ${cx - radius * 1.12} ${lidY} A ${radius * 1.12} ${radius * 1.1} 0 1 0 ${cx + radius * 1.12} ${lidY} Z`}
                  fill={MOCHI_HIGHLIGHT}
                />
              )}
              <Line
                x1={x1}
                y1={innerY}
                x2={x2}
                y2={outerY}
                stroke={eyeStroke}
                strokeWidth={2.9}
                strokeLinecap="round"
              />
            </G>
          ),
          pupil: (
            <Path
              d={`M ${cx - radius * 0.94} ${lidY} A ${radius * 0.94} ${radius * 0.94} 0 1 0 ${cx + radius * 0.94} ${lidY} Z`}
              fill={pupilColor}
            />
          ),
          catchlight: <Circle cx={cx} cy={eyeY + radius * 0.25} r={radius * 0.3} fill={MOCHI_HIGHLIGHT} />,
        };
      }
      case 'counter_parry':
        return {
          base: (
            <G>
              {darkMask && <Circle cx={cx} cy={eyeY} r={radius * 1.2} fill={MOCHI_HIGHLIGHT} />}
              <Circle cx={cx} cy={eyeY} r={radius * 0.92} fill={pupilColor} />
              <Sparkle4 cx={cx + 0.5} cy={eyeY - 0.3} r={radius * 1.72} fill="#F1C44D" strokeWidth={1.5} />
            </G>
          ),
          pupil: null,
          catchlight: null,
        };
      case 'shield_block':
        return {
          base: (
            <G>
              <Path
                d={`M ${cx - er * 1.18} ${eyeY - er * 0.2} L ${cx + er * 1.18} ${eyeY - er * 0.2}`}
                stroke={eyeStroke}
                strokeWidth={3.1}
                strokeLinecap="round"
              />
              <Path
                d={`M ${cx - er * 0.88} ${eyeY + er * 0.45} Q ${cx} ${eyeY + er * 0.15} ${cx + er * 0.88} ${eyeY + er * 0.45}`}
                stroke={eyeStroke}
                strokeWidth={2.2}
                strokeLinecap="round"
                fill="none"
              />
            </G>
          ),
          pupil: null,
          catchlight: null,
        };
      case 'mistake_oops':
        if (isRight) {
          return {
            base: <WinceChevronEye cx={cx} cy={eyeY} r={er * 0.95} stroke={eyeStroke} side="right" />,
            pupil: null,
            catchlight: null,
          };
        }
        return {
          base: (
            <Circle
              cx={cx}
              cy={eyeY}
              r={radius * 1.18}
              fill={MOCHI_HIGHLIGHT}
              stroke={ink}
              strokeWidth={2.3}
            />
          ),
          pupil: <Circle cx={cx + radius * 0.12} cy={eyeY - radius * 0.06} r={radius * 0.4} fill={ink} />,
          catchlight: null,
        };
      case 'grace_relief':
        // Symmetrical peaceful downward-curved closed sigh eyelids (`◡ ◡`) — clean relief expression & natural blink-bridge into `pet_blush`!
        return {
          base: (
            <Path
              d={`M ${cx - er * 1.1} ${eyeY - 0.35} Q ${cx} ${eyeY + er * 0.72} ${cx + er * 1.1} ${eyeY - 0.35}`}
              stroke={eyeStroke}
              strokeWidth={2.75}
              strokeLinecap="round"
              fill="none"
            />
          ),
          pupil: null,
          catchlight: null,
        };
      case 'pain_wince':
        return {
          base: <WinceChevronEye cx={cx} cy={eyeY} r={er} stroke={eyeStroke} side={isRight ? 'right' : 'left'} />,
          pupil: null,
          catchlight: null,
        };
      case 'battered_grit':
        return {
          base: (
            <G>
              <Ellipse cx={cx + 0.5} cy={eyeY + 0.5} rx={radius * 1.45} ry={radius * 1.18} fill="#7D5C96" opacity={0.34} />
              <WinceChevronEye cx={cx} cy={eyeY} r={er * 0.95} stroke={eyeStroke} side="right" />
            </G>
          ),
          pupil: null,
          catchlight: null,
        };
      case 'dizzy_ko':
        return {
          base: <KoCrossEye cx={cx} cy={eyeY} r={radius} backingRadius={darkMask ? radius * 1.26 : undefined} />,
          pupil: null,
          catchlight: null,
        };
      case 'heal_bliss':
      case 'pet_blush':
        return {
          base: <CrescentEye cx={cx} cy={eyeY} r={er * 1.04} stroke={eyeStroke} />,
          pupil: null,
          catchlight: null,
        };
      case 'powerup_hype':
        return {
          base: <StarBurst cx={cx} cy={eyeY} outer={radius * 1.44} inner={radius * 0.58} fill="#F1C44D" />,
          pupil: null,
          catchlight: null,
        };
      case 'ecstatic_joy':
        return {
          base: <CrescentEye cx={cx} cy={eyeY} r={er * 1.1} stroke={eyeStroke} />,
          pupil: null,
          catchlight: null,
        };
      case 'victory_proud':
        return {
          base: (
            <Path
              d={`M ${cx - er * 1.16} ${eyeY + er * 0.4} Q ${cx} ${eyeY - er * 1.2} ${cx + er * 1.16} ${eyeY + er * 0.4}`}
              stroke={eyeStroke}
              strokeWidth={3.1}
              strokeLinecap="round"
              fill="none"
            />
          ),
          pupil: null,
          catchlight: null,
        };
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
        // Omni-studied cozy peaceful closed `- -` resting lash arcs (sweet snooze, zero groggy daze!)
        return {
          base: (
            <Path
              d={`M ${cx - er * 1.05} ${eyeY - 0.2} Q ${cx} ${eyeY + er * 0.58} ${cx + er * 1.05} ${eyeY - 0.2}`}
              stroke={eyeStroke}
              strokeWidth={compact ? 2.55 : 2.35}
              strokeLinecap="round"
              fill="none"
            />
          ),
          pupil: null,
          catchlight: null,
        };
      case 'silly_blep':
        return {
          base: <WinceChevronEye cx={cx} cy={eyeY} r={er * 0.92} stroke={eyeStroke} side="right" />,
          pupil: null,
          catchlight: null,
        };
      default:
        return { base: null, pupil: null, catchlight: null };
    }
  };

  /* ---- Independent Left & Right Eyebrow Geometry ---- */
  // Compact inward-seated brows (`0.84 * radius`, nudged `0.24 * radius` inward) -> guaranteed orange/fur margin inside tapered craniums even at full head tilt/yaw!
  const bw = radius * 0.84;
  const browSw = compact ? 2.6 : 2.3;

  // Eyebrows ALWAYS draw in crisp dark ink (`ink`, never white `eyeStroke`) because forehead fur above eye patches is light (`panda`, `bandit_raccoon`)!
  const renderSingleBrow = (rawCx: number, isRight: boolean) => {
    const cx = rawCx + (isRight ? -radius * 0.24 : radius * 0.24);
    switch (emotion) {
      case 'confident':
        return isRight ? (
          <Path d={`M ${cx - bw} ${browY - 0.2} Q ${cx} ${browY - 2.6} ${cx + bw} ${browY - 0.8}`} stroke={ink} strokeWidth={browSw} strokeLinecap="round" fill="none" />
        ) : (
          <Line x1={cx - bw} y1={browY - 0.3} x2={cx + bw} y2={browY + 1.0} stroke={ink} strokeWidth={browSw} strokeLinecap="round" />
        );
      case 'cool_shades':
        return isRight ? (
          <Line x1={cx - bw} y1={browY + 0.2} x2={cx + bw} y2={browY - 1.5} stroke={ink} strokeWidth={browSw} strokeLinecap="round" />
        ) : (
          <Line x1={cx - bw} y1={browY + 0.4} x2={cx + bw} y2={browY + 0.4} stroke={ink} strokeWidth={browSw} strokeLinecap="round" />
        );
      case 'focused':
        return isRight ? (
          <Line x1={cx - bw} y1={browY + 0.9} x2={cx + bw} y2={browY - 0.8} stroke={ink} strokeWidth={browSw} strokeLinecap="round" />
        ) : (
          <Line x1={cx - bw} y1={browY - 0.8} x2={cx + bw} y2={browY + 0.9} stroke={ink} strokeWidth={browSw} strokeLinecap="round" />
        );
      case 'fired_up':
      case 'attack_fierce':
        return isRight ? (
          <Path d={`M ${cx - bw * 0.92} ${browY + 1.1} Q ${cx + bw * 0.1} ${browY - 0.1} ${cx + bw} ${browY - 1.0}`} stroke={ink} strokeWidth={browSw} strokeLinecap="round" fill="none" />
        ) : (
          <Path d={`M ${cx - bw} ${browY - 1.0} Q ${cx - bw * 0.1} ${browY - 0.1} ${cx + bw * 0.92} ${browY + 1.1}`} stroke={ink} strokeWidth={browSw} strokeLinecap="round" fill="none" />
        );
      case 'counter_parry':
        return isRight ? (
          <Line x1={cx - bw} y1={browY + 0.7} x2={cx + bw * 1.12} y2={browY - 1.7} stroke={ink} strokeWidth={browSw + 0.3} strokeLinecap="round" />
        ) : (
          <Line x1={cx - bw} y1={browY - 1.1} x2={cx + bw} y2={browY + 1.2} stroke={ink} strokeWidth={browSw + 0.3} strokeLinecap="round" />
        );
      case 'shield_block':
        return isRight ? (
          <Line x1={cx - bw} y1={browY + 1.7} x2={cx + bw * 1.08} y2={browY + 0.4} stroke={ink} strokeWidth={browSw + 0.45} strokeLinecap="round" />
        ) : (
          <Line x1={cx - bw * 1.08} y1={browY + 0.4} x2={cx + bw} y2={browY + 1.7} stroke={ink} strokeWidth={browSw + 0.45} strokeLinecap="round" />
        );
      case 'mistake_oops':
        return isRight ? (
          <Line x1={cx - bw} y1={browY + 0.8} x2={cx + bw} y2={browY - 0.9} stroke={ink} strokeWidth={browSw} strokeLinecap="round" />
        ) : (
          <Path d={`M ${cx - bw} ${browY - 0.4} Q ${cx} ${browY - 2.5} ${cx + bw} ${browY + 0.6}`} stroke={ink} strokeWidth={browSw} strokeLinecap="round" fill="none" />
        );
      case 'urgent_sweat':
      case 'defeat_slump':
        return isRight ? (
          <Line x1={cx - bw} y1={browY - 1.2} x2={cx + bw} y2={browY + 1.2} stroke={ink} strokeWidth={browSw} strokeLinecap="round" />
        ) : (
          <Line x1={cx - bw} y1={browY + 1.2} x2={cx + bw} y2={browY - 1.2} stroke={ink} strokeWidth={browSw} strokeLinecap="round" />
        );
      case 'battered_grit':
        return !isRight ? (
          <Line x1={cx - bw} y1={browY - 1.1} x2={cx + bw} y2={browY + 1.2} stroke={ink} strokeWidth={browSw + 0.3} strokeLinecap="round" />
        ) : null;
      case 'aha_hint':
      case 'powerup_hype':
        return (
          <Path d={`M ${cx - bw * 0.9} ${browY - 0.6} Q ${cx} ${browY - 2.7} ${cx + bw * 0.9} ${browY - 0.6}`} stroke={ink} strokeWidth={browSw} strokeLinecap="round" fill="none" />
        );
      case 'silly_blep':
        // Playfully arched matching brows on BOTH sides (eliminates jarring 1-frame brow mirror-flip when swapping from `confident` in `bouncy_vibe`!)
        return (
          <Path
            d={`M ${cx - bw * 0.85} ${browY - 0.5} Q ${cx} ${browY - 2.2} ${cx + bw * 0.85} ${browY - 0.5}`}
            stroke={ink}
            strokeWidth={browSw}
            strokeLinecap="round"
            fill="none"
          />
        );
      case 'sleepy_doze':
        return null;
      default:
        // Soft curved expressive acting brow (opacity stays 0 at flat rest, fades in on dynamic brow beats!)
        return (
          <Path
            d={`M ${cx - bw * 0.85} ${browY + 0.2} Q ${cx} ${browY - 1.5} ${cx + bw * 0.85} ${browY + 0.2}`}
            stroke={ink}
            strokeWidth={compact ? 2.2 : 1.95}
            strokeLinecap="round"
            fill="none"
          />
        );
    }
  };

  /* ---- Mouth Geometry ---- */
  const renderMouthGeometry = () => {
    const mx = mouth.x;
    const my = mouth.y;
    const s = mouth.scale;
    const isBeak = mouth.kind === 'beak_short' || mouth.kind === 'beak_long';
    const sw = compact ? 2.4 : 2.15;
    const tongueColor = '#D97B76';

    // When Penguin uses its real 2-part articulated beak, avoid stamping flat stickers over the beak on open emotions!
    if (isBeak) {
      if (hasArticulatedBeak) {
        if (emotion === 'silly_blep' || emotion === 'dizzy_ko') {
          return (
            <Path
              d={`M ${mx - 1.9 * s} ${my + 0.8} C ${mx - 1.9 * s} ${my + 5.6 * s}, ${mx + 2.3 * s} ${my + 5.6 * s}, ${mx + 2.3 * s} ${my + 0.8} Z`}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={1.7}
            />
          );
        }
        return null;
      }
      switch (emotion) {
        case 'ecstatic_joy':
        case 'victory_proud':
        case 'powerup_hype':
        case 'fired_up':
        case 'attack_fierce':
          return (
            <Path
              d={`M ${mx - 4.4 * s} ${my + 0.2} Q ${mx} ${my + 5.6 * s} ${mx + 4.4 * s} ${my + 0.2} Z`}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={1.9}
              strokeLinejoin="round"
            />
          );
        case 'shield_block':
        case 'battered_grit':
          return <Line x1={mx - 4.2 * s} y1={my + 0.6} x2={mx + 4.2 * s} y2={my + 0.2} stroke={ink} strokeWidth={2.3} strokeLinecap="round" />;
        case 'pain_wince':
        case 'mistake_oops':
        case 'dizzy_ko':
          return (
            <G>
              <Path
                d={`M ${mx - 4.4 * s} ${my + 0.8} Q ${mx - 2 * s} ${my - 1.2} ${mx} ${my + 0.8} Q ${mx + 2 * s} ${my + 2.4} ${mx + 4.4 * s} ${my + 0.4}`}
                stroke={ink}
                strokeWidth={2.1}
                strokeLinecap="round"
                fill="none"
              />
              {emotion === 'dizzy_ko' && (
                <Path
                  d={`M ${mx + 0.5 * s} ${my + 0.8} C ${mx + 0.5 * s} ${my + 5.4 * s}, ${mx + 4.4 * s} ${my + 5.4 * s}, ${mx + 4.4 * s} ${my + 0.8} Z`}
                  fill={tongueColor}
                  stroke={ink}
                  strokeWidth={1.7}
                />
              )}
            </G>
          );
        case 'silly_blep':
          return (
            <Path
              d={`M ${mx - 2.0 * s} ${my + 0.6} C ${mx - 2.0 * s} ${my + 5.8 * s}, ${mx + 2.4 * s} ${my + 5.8 * s}, ${mx + 2.4 * s} ${my + 0.6} Z`}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={1.8}
            />
          );
        case 'urgent_sweat':
        case 'aha_hint':
        case 'sleepy_doze':
          return <Ellipse cx={mx} cy={my + 1.0} rx={2.4 * s} ry={2.0 * s} fill={tongueColor} stroke={ink} strokeWidth={1.75} />;
        case 'confident':
        case 'counter_parry':
        case 'cool_shades':
          return (
            <Path
              d={`M ${mx - 3.6 * s} ${my + 0.6} Q ${mx + 0.8 * s} ${my + 1.8 * s} ${mx + 4.4 * s} ${my - 1.0 * s}`}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinecap="round"
              fill="none"
            />
          );
        default:
          return null;
      }
    }

    switch (emotion) {
      case 'ecstatic_joy':
      case 'victory_proud':
      case 'powerup_hype':
        if (mouth.kind === 'axolotl_wave') {
          // Omni-studied Sanrio/Mashimaro rounded open giggle bowl + soft coral tongue (zero clunky white tooth bar!)
          return (
            <G>
              <Path
                d={`M ${mx - 5.4 * s} ${my - 0.4} Q ${mx} ${my + 0.5 * s} ${mx + 5.4 * s} ${my - 0.4} C ${mx + 5.0 * s} ${my + 6.4 * s}, ${mx - 5.0 * s} ${my + 6.4 * s}, ${mx - 5.4 * s} ${my - 0.4} Z`}
                fill="#7D323E"
                stroke={ink}
                strokeWidth={2.05}
                strokeLinejoin="round"
              />
              <Path
                d={`M ${mx - 3.6 * s} ${my + 3.2 * s} Q ${mx} ${my + 1.4 * s} ${mx + 3.6 * s} ${my + 3.2 * s} C ${mx + 2.4 * s} ${my + 5.6 * s}, ${mx - 2.4 * s} ${my + 5.6 * s}, ${mx - 3.6 * s} ${my + 3.2 * s} Z`}
                fill="#F08A92"
              />
            </G>
          );
        }
        return (
          <G>
            <Path
              d={`M ${mx - 5.6 * s} ${my - 0.5} Q ${mx} ${my + 7.4 * s} ${mx + 5.6 * s} ${my - 0.5} Z`}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <Path
              d={`M ${mx - 4.0 * s} ${my - 0.3} L ${mx + 4.0 * s} ${my - 0.3} L ${mx + 3.2 * s} ${my + 1.5 * s} L ${mx - 3.2 * s} ${my + 1.5 * s} Z`}
              fill={MOCHI_HIGHLIGHT}
            />
          </G>
        );
      case 'fired_up':
      case 'attack_fierce':
        return (
          <G>
            <Path
              d={`M ${mx - 5.6 * s} ${my + 0.4} Q ${mx} ${my - 2.2 * s} ${mx + 5.6 * s} ${my + 0.4} Q ${mx} ${my + 6.8 * s} ${mx - 5.6 * s} ${my + 0.4} Z`}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            {mouth.kind !== 'axolotl_wave' && (
              <>
                <Polygon points={`${mx - 3.9 * s},${my + 0.2} ${mx - 1.9 * s},${my + 0.1} ${mx - 2.9 * s},${my + 2.8 * s}`} fill={MOCHI_HIGHLIGHT} />
                <Polygon points={`${mx + 1.9 * s},${my + 0.1} ${mx + 3.9 * s},${my + 0.2} ${mx + 2.9 * s},${my + 2.8 * s}`} fill={MOCHI_HIGHLIGHT} />
              </>
            )}
          </G>
        );
      case 'confident':
      case 'counter_parry':
      case 'cool_shades':
        return (
          <G>
            <Path
              d={`M ${mx - 4.4 * s} ${my + 1.0} Q ${mx + 1.2 * s} ${my + 2.8 * s} ${mx + 5.8 * s} ${my - 1.8 * s}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              fill="none"
            />
            {emotion === 'counter_parry' && (
              <Polygon
                points={`${mx + 2.4 * s},${my + 0.5} ${mx + 4.4 * s},${my - 0.4} ${mx + 3.6 * s},${my + 2.8 * s}`}
                fill={MOCHI_HIGHLIGHT}
                stroke={ink}
                strokeWidth={1.3}
                strokeLinejoin="round"
              />
            )}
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
            <Polygon
              points={`${mx + 1.5 * s},${my + 0.2} ${mx + 4.2 * s},${my - 0.2} ${mx + 2.9 * s},${my - 3.0 * s}`}
              fill={MOCHI_HIGHLIGHT}
              stroke={ink}
              strokeWidth={1.4}
              strokeLinejoin="round"
            />
          </G>
        );
      case 'mistake_oops':
        // Inset cleanly below nose (`+3.0 * s`, compact vertical radius `2.45 * s`) -> crisp white muzzle separation!
        return (
          <Ellipse
            cx={mx}
            cy={my + 3.0 * s}
            rx={2.35 * s}
            ry={2.45 * s}
            fill={tongueColor}
            stroke={ink}
            strokeWidth={sw}
          />
        );
      case 'pain_wince':
        // Omni-studied adorable puffed-cheek `( w )` comic ouch mouth (`hurt/f012` style, crisp 1x spacing!)
        return (
          <G>
            <Path
              d={`M ${mx - 3.4 * s} ${my + 0.9} Q ${mx - 1.7 * s} ${my + 2.3 * s} ${mx} ${my + 0.5} Q ${mx + 1.7 * s} ${my + 2.3 * s} ${mx + 3.4 * s} ${my + 0.9}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <Path
              d={`M ${mx - 6.1 * s} ${my - 1.1 * s} Q ${mx - 4.7 * s} ${my + 1.1 * s} ${mx - 5.9 * s} ${my + 3.0 * s}`}
              stroke={ink}
              strokeWidth={Math.max(1.4, sw - 0.55)}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={`M ${mx + 6.1 * s} ${my - 1.1 * s} Q ${mx + 4.7 * s} ${my + 1.1 * s} ${mx + 5.9 * s} ${my + 3.0 * s}`}
              stroke={ink}
              strokeWidth={Math.max(1.4, sw - 0.55)}
              strokeLinecap="round"
              fill="none"
            />
          </G>
        );
      case 'dizzy_ko':
        return (
          <G>
            <Path
              d={`M ${mx - 5.0 * s} ${my + 0.9} Q ${mx - 2.2 * s} ${my - 1.2} ${mx} ${my + 0.9} Q ${mx + 2.2 * s} ${my + 2.9} ${mx + 5.0 * s} ${my + 0.5}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={`M ${mx + 0.5 * s} ${my + 1.4} C ${mx + 0.5 * s} ${my + 6.6 * s}, ${mx + 5.0 * s} ${my + 6.6 * s}, ${mx + 5.0 * s} ${my + 1.0} Z`}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={1.8}
            />
          </G>
        );
      case 'urgent_sweat':
        return <Ellipse cx={mx} cy={my + 3.0 * s} rx={2.45 * s} ry={2.5 * s} fill={tongueColor} stroke={ink} strokeWidth={2} />;
      case 'sleepy_doze':
        // Omni-studied cozy peaceful wave smile while snoozing (`sleepy/f037`!)
        return (
          <Path
            d={`M ${mx - 4.2 * s} ${my + 0.8} Q ${mx - 2.1 * s} ${my + 2.3 * s} ${mx} ${my + 0.6} Q ${mx + 2.1 * s} ${my + 2.3 * s} ${mx + 4.2 * s} ${my + 0.8}`}
            stroke={ink}
            strokeWidth={Math.max(1.65, sw - 0.25)}
            strokeLinecap="round"
            fill="none"
          />
        );
      case 'aha_hint':
        return (
          <Path
            d={`M ${mx - 3.4 * s} ${my + 0.2} Q ${mx} ${my + 5.0 * s} ${mx + 3.4 * s} ${my + 0.2} Z`}
            fill={tongueColor}
            stroke={ink}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        );
      case 'defeat_slump':
        return <Path d={`M ${mx - 4.8 * s} ${my + 2.5} Q ${mx} ${my - 1.2 * s} ${mx + 4.8 * s} ${my + 2.5}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />;
      case 'silly_blep':
        return (
          <G>
            <Path d={`M ${mx - 5.2 * s} ${my} Q ${mx} ${my + 3.2 * s} ${mx + 5.2 * s} ${my}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />
            <Path
              d={`M ${mx - 2.3 * s} ${my + 1.2} C ${mx - 2.5 * s} ${my + 7.6 * s}, ${mx + 3.5 * s} ${my + 7.6 * s}, ${mx + 3.3 * s} ${my + 1.1} Z`}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={1.9}
            />
            <Line x1={mx + 0.5 * s} y1={my + 1.7} x2={mx + 0.5 * s} y2={my + 5.0 * s} stroke={ink} strokeWidth={1.2} strokeLinecap="round" />
          </G>
        );
      case 'grace_relief':
      case 'heal_bliss':
      case 'pet_blush':
        return (
          <Path
            d={`M ${mx - 5.2 * s} ${my + 0.1} Q ${mx - 2.6 * s} ${my + 3.2 * s} ${mx} ${my} Q ${mx + 2.6 * s} ${my + 3.2 * s} ${mx + 5.2 * s} ${my + 0.1}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );
      case 'focused':
        return <Path d={`M ${mx - 4.2 * s} ${my + 0.9} Q ${mx} ${my + 2.0 * s} ${mx + 4.2 * s} ${my + 0.5}`} stroke={ink} strokeWidth={sw} strokeLinecap="round" fill="none" />;
      case 'neutral':
      default:
        if (mouth.kind === 'cat') {
          return (
            <Path
              d={`M ${mx} ${my - 1.5 * s} L ${mx} ${my + 0.5 * s} M ${mx} ${my + 0.5 * s} L ${mx - 3.1 * s} ${my + 2.6 * s} M ${mx} ${my + 0.5 * s} L ${mx + 3.1 * s} ${my + 2.6 * s}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          );
        }
        if (mouth.kind === 'panda_smile') {
          return (
            <G>
              <Path
                d={`M ${mx - 3.1 * s} ${my + 0.75 * s} C ${mx - 3.2 * s} ${my + 5.4 * s}, ${mx + 3.2 * s} ${my + 5.4 * s}, ${mx + 3.1 * s} ${my + 0.75 * s} Q ${mx} ${my + 0.15 * s} ${mx - 3.1 * s} ${my + 0.75 * s} Z`}
                fill="#DE8384"
                stroke={ink}
                strokeWidth={1.65}
                strokeLinejoin="round"
              />
              <Ellipse cx={mx} cy={my + 3.35 * s} rx={1.55 * s} ry={0.85 * s} fill="#F2A9AA" />
              <Path
                d={`M ${mx - 5.4 * s} ${my - 0.05} Q ${mx - 2.7 * s} ${my + 2.4 * s} ${mx} ${my - 0.15} Q ${mx + 2.7 * s} ${my + 2.4 * s} ${mx + 5.4 * s} ${my - 0.05}`}
                stroke={ink}
                strokeWidth={sw}
                strokeLinecap="round"
                fill="none"
              />
            </G>
          );
        }
        if (mouth.kind === 'canine') {
          return (
            <Path
              d={`M ${mx - 4.9 * s} ${my + 0.2} Q ${mx - 2.35 * s} ${my + 3.5 * s} ${mx} ${my - 0.1} Q ${mx + 2.35 * s} ${my + 3.5 * s} ${mx + 4.9 * s} ${my + 0.2}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              fill="none"
            />
          );
        }
        return (
          <Path
            d={taperedWaveMouthPath(mx, my, s, compact ? 1.8 : 1.58)}
            fill={ink}
            stroke="none"
          />
        );
    }
  };

  const leftEye = renderEyeLayers(leftX, false);
  const rightEye = renderEyeLayers(rightX, true);
  const leftBrow = renderSingleBrow(leftX, false);
  const rightBrow = renderSingleBrow(rightX, true);
  const mouthNode = renderMouthGeometry();

  const hideBlush =
    emotion === 'dizzy_ko' ||
    emotion === 'battered_grit' ||
    emotion === 'defeat_slump';
  const boostedBlush =
    emotion === 'pet_blush' ||
    emotion === 'pain_wince' ||
    emotion === 'ecstatic_joy' ||
    emotion === 'heal_bliss' ||
    emotion === 'grace_relief' ||
    emotion === 'victory_proud' ||
    emotion === 'powerup_hype' ||
    emotion === 'silly_blep';
  const blushOpacity = emotion === 'pet_blush' || emotion === 'pain_wince' ? 1 : boostedBlush ? 0.96 : 0.9;
  const hashOpacity = emotion === 'pet_blush' || emotion === 'pain_wince' ? 1 : boostedBlush ? 0.95 : 0.9;
  const blushScale = emotion === 'pain_wince' ? 1.18 : emotion === 'pet_blush' ? 1.14 : boostedBlush ? 1.06 : 1;
  const blushRx = radius * 1.16 * blushScale;
  const blushRy = radius * 0.64 * blushScale;

  const isBeakMouth = mouth.kind === 'beak_short' || mouth.kind === 'beak_long';
  const showChatterInterior =
    !isBeakMouth &&
    !(mouth.kind === 'axolotl_wave' && isNeutral) &&
    (isNeutral || emotion === 'confident');

  const showSweat = emotion === 'urgent_sweat' || emotion === 'mistake_oops';
  const showSparkle = emotion === 'aha_hint' || emotion === 'cool_shades' || emotion === 'fired_up';
  const sparkleColor =
    emotion === 'cool_shades' ? MOCHI_HIGHLIGHT : emotion === 'fired_up' ? '#E07B39' : '#F1C44D';

  return {
    leftEye,
    rightEye,
    leftBrow,
    rightBrow,
    mouthNode,
    hideBlush,
    blushOpacity,
    hashOpacity,
    blushRx,
    blushRy,
    showChatterInterior,
    showSweat,
    showSparkle,
    sparkleColor,
  };
}

/**
 * Zero-hook static portrait FaceRig:
 * - 0 Reanimated hooks (`0 useAnimatedStyle`, `0 Animated.View`, `0 willChange`)
 * - Collapses ~10–14 per-feature `<Svg>` nodes into 1 single head-clipped `<Svg>`
 *   (plus 1 external VFX `<Svg>` ONLY when an active emotion has crown/temple VFX).
 */
const StaticFaceRig: React.FC<{
  g: FaceRigGeom;
  unit: number;
  hasEyewear: boolean;
  hasOpaqueEyewear: boolean;
}> = memo(function StaticFaceRig({ g, unit, hasEyewear, hasOpaqueEyewear }) {
  const rawUid = useId();
  const blushGradId = `facerig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}-blush`;
  const parts = renderFaceVisualParts(g);
  const {
    emotion,
    eyes,
    radius,
    ink,
    cheekColor,
    rightEdge,
    isHashes,
    cheekY,
    leftCheekX,
    rightCheekX,
    eyeY,
    isWideGilled,
    markRightX,
    markTopY,
    markLeftX,
    sweatY,
    joySparkleLCx,
    joySparkleRCx,
    joySparkleCy,
    hasExplicitEmotionBrows,
    eyeRollDeg,
    clipLeft,
    clipRight,
    clipTop,
    clipBottom,
  } = g;
  const clipW = Math.max(20, clipRight - clipLeft);
  const clipH = Math.max(20, clipBottom - clipTop);
  const rollTransform = eyeRollDeg !== 0 ? `rotate(${eyeRollDeg} ${eyes.x} ${eyes.y + 3})` : undefined;

  const hasExternalVfx =
    parts.showSweat ||
    ((emotion === 'ecstatic_joy' || emotion === 'victory_proud') && !hasEyewear) ||
    emotion === 'pain_wince' ||
    parts.showSparkle ||
    emotion === 'heal_bliss' ||
    emotion === 'dizzy_ko' ||
    emotion === 'sleepy_doze';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View
        style={{
          position: 'absolute',
          left: clipLeft * unit,
          top: clipTop * unit,
          width: clipW * unit,
          height: clipH * unit,
          borderRadius: Math.max(clipW, clipH) * unit * 0.48,
          overflow: 'hidden',
        }}
        pointerEvents="none"
      >
        <View
          style={{
            position: 'absolute',
            left: -clipLeft * unit,
            top: -clipTop * unit,
            width: 100 * unit,
            height: 100 * unit,
          }}
          pointerEvents="none"
        >
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            {!parts.hideBlush && (
              <Defs>
                <RadialGradient id={blushGradId} cx="0.5" cy="0.5" r="0.5">
                  <Stop offset="0" stopColor={cheekColor} stopOpacity={0.82} />
                  <Stop offset="0.74" stopColor={cheekColor} stopOpacity={0.72} />
                  <Stop offset="0.94" stopColor={cheekColor} stopOpacity={0.22} />
                  <Stop offset="1" stopColor={cheekColor} stopOpacity={0} />
                </RadialGradient>
              </Defs>
            )}
            <G transform={rollTransform}>
              {!parts.hideBlush && (
                isHashes ? (
                  <G>
                    {emotion === 'pet_blush' && (
                      <>
                        <Ellipse cx={leftCheekX} cy={cheekY} rx={parts.blushRx * 0.9} ry={parts.blushRy * 0.9} fill={`url(#${blushGradId})`} opacity={0.52} />
                        <Ellipse cx={rightCheekX} cy={cheekY} rx={parts.blushRx * 0.9} ry={parts.blushRy * 0.9} fill={`url(#${blushGradId})`} opacity={0.52} />
                      </>
                    )}
                    <G stroke={cheekColor} strokeWidth={1.65} strokeLinecap="round" opacity={parts.hashOpacity}>
                      <Line x1={leftCheekX - 2.6} y1={cheekY + 1.2} x2={leftCheekX - 1.5} y2={cheekY - 1.1} />
                      <Line x1={leftCheekX - 0.5} y1={cheekY + 1.2} x2={leftCheekX + 0.6} y2={cheekY - 1.1} />
                      <Line x1={leftCheekX + 1.6} y1={cheekY + 1.2} x2={leftCheekX + 2.7} y2={cheekY - 1.1} />
                      <Line x1={rightCheekX - 2.6} y1={cheekY + 1.2} x2={rightCheekX - 1.5} y2={cheekY - 1.1} />
                      <Line x1={rightCheekX - 0.5} y1={cheekY + 1.2} x2={rightCheekX + 0.6} y2={cheekY - 1.1} />
                      <Line x1={rightCheekX + 1.6} y1={cheekY + 1.2} x2={rightCheekX + 2.7} y2={cheekY - 1.1} />
                    </G>
                  </G>
                ) : (
                  <G opacity={parts.blushOpacity}>
                    <Ellipse cx={leftCheekX} cy={cheekY} rx={parts.blushRx} ry={parts.blushRy} fill={`url(#${blushGradId})`} />
                    <Ellipse cx={rightCheekX} cy={cheekY} rx={parts.blushRx} ry={parts.blushRy} fill={`url(#${blushGradId})`} />
                    {emotion === 'pet_blush' && (
                      <G stroke={MOCHI_HIGHLIGHT} strokeWidth={1.1} strokeLinecap="round" opacity={0.78}>
                        <Line x1={leftCheekX - 1.3} y1={cheekY + 0.9} x2={leftCheekX - 0.3} y2={cheekY - 0.9} />
                        <Line x1={leftCheekX + 0.5} y1={cheekY + 0.9} x2={leftCheekX + 1.5} y2={cheekY - 0.9} />
                        <Line x1={rightCheekX - 1.3} y1={cheekY + 0.9} x2={rightCheekX - 0.3} y2={cheekY - 0.9} />
                        <Line x1={rightCheekX + 0.5} y1={cheekY + 0.9} x2={rightCheekX + 1.5} y2={cheekY - 0.9} />
                      </G>
                    )}
                  </G>
                )
              )}

              {emotion === 'battered_grit' && (
                <G transform={`rotate(-14 ${leftCheekX} ${cheekY})`}>
                  <Rect x={leftCheekX - 3.8} y={cheekY - 1.6} width={7.6} height={3.2} rx={1.2} fill="#EAD39E" stroke={ink} strokeWidth={1.35} />
                  <Line x1={leftCheekX - 1.0} y1={cheekY - 1.4} x2={leftCheekX - 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
                  <Line x1={leftCheekX + 1.0} y1={cheekY - 1.4} x2={leftCheekX + 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
                </G>
              )}

              {!hasOpaqueEyewear && (
                <>
                  {parts.leftEye.base}
                  {parts.leftEye.pupil}
                  {parts.leftEye.catchlight}
                  {parts.rightEye.base}
                  {parts.rightEye.pupil}
                  {parts.rightEye.catchlight}
                </>
              )}

              {hasExplicitEmotionBrows && (
                <>
                  {parts.leftBrow}
                  {parts.rightBrow}
                </>
              )}

              {parts.mouthNode}
            </G>
          </Svg>
        </View>
      </View>

      {hasExternalVfx && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <G transform={rollTransform}>
              {parts.showSweat && (
                <G>
                  <Path
                    d={`M ${markLeftX} ${sweatY - 2.15} C ${markLeftX} ${sweatY - 2.15}, ${markLeftX + 1.9} ${sweatY + 0.45}, ${markLeftX + 1.9} ${sweatY + 1.65} A 1.9 1.9 0 1 1 ${markLeftX - 1.9} ${sweatY + 1.65} C ${markLeftX - 1.9} ${sweatY + 0.45}, ${markLeftX} ${sweatY - 2.15}, ${markLeftX} ${sweatY - 2.15} Z`}
                    fill="#73B9D7"
                    stroke={ink}
                    strokeWidth={1.35}
                  />
                  <Circle cx={markLeftX - 0.56} cy={sweatY + 1.4} r={0.56} fill={MOCHI_HIGHLIGHT} />
                </G>
              )}
              {emotion === 'ecstatic_joy' && !hasEyewear && (
                <>
                  <Sparkle4 cx={joySparkleLCx} cy={joySparkleCy} r={radius * 0.44} fill="#F7C948" strokeWidth={0.75} />
                  <Sparkle4 cx={joySparkleRCx} cy={joySparkleCy} r={radius * 0.44} fill="#F7C948" strokeWidth={0.75} />
                </>
              )}
              {emotion === 'victory_proud' && !hasEyewear && (
                <Sparkle4
                  cx={isWideGilled ? 75.5 : Math.min(89.5, rightEdge + 3.2)}
                  cy={isWideGilled ? 11.5 : Math.max(19, eyeY - radius * 1.6)}
                  r={radius * 0.56}
                  fill="#F1C44D"
                  strokeWidth={1.05}
                />
              )}
              {emotion === 'pain_wince' && (
                <G>
                  <StarBurst cx={47.2} cy={5.2} outer={3.7} inner={1.6} fill="#F5B700" strokeWidth={1.25} />
                  <Sparkle4 cx={61.4} cy={6.4} r={2.6} fill="#E86552" strokeWidth={1.15} />
                </G>
              )}
              {parts.showSparkle && (
                <Sparkle4 cx={markRightX} cy={markTopY - 1.2} r={4.3} fill={parts.sparkleColor} strokeWidth={1.3} />
              )}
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
              {emotion === 'sleepy_doze' && (
                <Path
                  d="M 94 2.0 L 99.5 2.0 L 94 7.5 L 99.5 7.5"
                  stroke="#4A5463"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              )}
            </G>
          </Svg>
        </View>
      )}
    </View>
  );
});

const AnimatedFaceRig: React.FC<{
  g: FaceRigGeom;
  faceBuf: SharedValue<number[]>;
  volBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  unit: number;
  hasEyewear: boolean;
  hasOpaqueEyewear: boolean;
}> = memo(function AnimatedFaceRig({
  g,
  faceBuf,
  volBuf,
  frameTick,
  unit,
  hasEyewear,
  hasOpaqueEyewear,
}) {
  const rawUid = useId();
  const blushGradId = `facerig${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}-blush`;

  const {
    emotion,
    eyes,
    mouth,
    leftX,
    rightX,
    eyeY,
    radius,
    ink,
    eyeStroke,
    cheekColor,
    rightEdge,
    isHashes,
    cheekY,
    leftCheekX,
    rightCheekX,
    browY,
    er,
    isWideGilled,
    markRightX,
    markTopY,
    markLeftX,
    sweatY,
    joySparkleLCx,
    joySparkleRCx,
    joySparkleCy,
    eyeAnimMode,
    hasExplicitEmotionBrows,
    isClosedArcEmotion,
    useCleanBlinkArc,
    suppressIdleBrows,
    eyeRollDeg,
    palette,
    compact,
    clipLeft,
    clipRight,
    clipTop,
    clipBottom,
  } = g;

  const faceOx = (eyes.x - 50) * unit;
  const faceOy = (eyes.y + 3 - 50) * unit;
  const leftEyeOx = (leftX - 50) * unit;
  const rightEyeOx = (rightX - 50) * unit;
  const eyeOy = ((eyeAnimMode === 1 ? eyeY - 0.8 : eyeY) - 50) * unit;
  const browOy = (browY - 50) * unit;
  const mouthOx = (mouth.x - 50) * unit;
  const mouthOy = (mouth.y - 50) * unit;
  const cheekOx = (eyes.x - 50) * unit;
  const cheekOy = (cheekY - 50) * unit;
  const markLeftOx = (markLeftX - 50) * unit;
  const markRightOx = (markRightX - 50) * unit;
  const markTopOy = (markTopY - 50) * unit;
  const dizzyCenterOx = (eyes.x - 50) * unit;
  const dizzyCenterOy = (markTopY - 1 - 50) * unit;

  const facePlaneStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const v = volBuf.value;
    return {
      opacity: v[4] > 0.5 ? 0 : 1,
      transform: [
        { translateX: f[0] * unit + faceOx },
        { translateY: f[1] * unit + faceOy },
        { rotate: `${eyeRollDeg}deg` },
        { scaleX: f[2] },
        { scaleY: f[3] },
        { translateX: -faceOx },
        { translateY: -faceOy },
      ],
    };
  });

  const leftEyeStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const v = volBuf.value;
    const blink = f[4] < 0 ? 0 : f[4] > 1 ? 1 : f[4];
    const open = 1 - blink;
    const yawSin = v[0];
    const fx = f[19];
    const cheek = f[18];

    let sx = (1 + blink * 0.14) * (1 + yawSin * 0.08);
    let sy = isClosedArcEmotion ? 0.72 + 0.28 * open : 0.42 + 0.58 * open;
    let ty = isClosedArcEmotion ? blink * 0.25 - cheek * 0.25 : blink * 0.45 - cheek * 0.2;
    let op = hasOpaqueEyewear && v[5] < 0.15 ? 0 : 1;

    if (useCleanBlinkArc) {
      op = blink >= 0.48 ? 0 : op;
    } else if (eyeAnimMode === 2) {
      const tw = 1 + Math.sin(fx * 2.0) * 0.08;
      sx *= tw;
      sy *= tw;
    } else if (eyeAnimMode === 3) {
      const pulse = 1 + Math.sin(fx * 2.2) * 0.07;
      sx *= pulse;
      sy *= pulse;
    } else if (eyeAnimMode === 5) {
      sy = (0.48 + 0.52 * open) * (1 + cheek * 0.09);
      ty = blink * 0.42 - cheek * 0.35;
    } else if (eyeAnimMode === 6) {
      sx *= 1 + blink * 0.08 + cheek * 0.05;
      sy = 0.45 + 0.55 * open;
      ty = blink * 0.55 - cheek * 0.25;
    }

    return {
      opacity: op,
      transform: [
        { translateX: leftEyeOx },
        { translateY: ty * unit + eyeOy },
        { scaleX: sx },
        { scaleY: sy },
        { translateX: -leftEyeOx },
        { translateY: -eyeOy },
      ],
    };
  });

  const leftEyeSpinStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const fx = f[19];
    let rot = 0;
    let tx = 0;
    let ty = 0;
    if (eyeAnimMode === 1) {
      rot = -Math.sin(fx * 0.85) * 18;
      tx = f[6] * 0.72;
      ty = f[7] * 0.55;
    } else if (eyeAnimMode === 2) {
      rot = Math.sin(fx * 1.5) * 6.5;
    }
    return {
      transform: [
        { translateX: tx * unit + leftEyeOx },
        { translateY: ty * unit + eyeOy },
        { rotate: `${rot}deg` },
        { translateX: -leftEyeOx },
        { translateY: -eyeOy },
      ],
    };
  });

  const leftBlinkArcStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    if (!useCleanBlinkArc) return { opacity: 0 };
    const f = faceBuf.value;
    const v = volBuf.value;
    if (hasOpaqueEyewear && v[5] < 0.15) return { opacity: 0 };
    const blink = f[4] < 0 ? 0 : f[4] > 1 ? 1 : f[4];
    const show = blink >= 0.48 ? 1 : 0;
    return {
      opacity: show,
      transform: [
        { translateX: leftEyeOx },
        { translateY: (-0.4 + blink * 0.9) * unit + eyeOy },
        { scaleX: 1.02 },
        { scaleY: 1 },
        { translateX: -leftEyeOx },
        { translateY: -eyeOy },
      ],
    };
  });

  const rightEyeStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const v = volBuf.value;
    const blink = f[5] < 0 ? 0 : f[5] > 1 ? 1 : f[5];
    const open = 1 - blink;
    const yawSin = v[0];
    const fx = f[19];
    const cheek = f[18];

    let sx = (1 + blink * 0.14) * (1 - yawSin * 0.08);
    let sy = isClosedArcEmotion ? 0.72 + 0.28 * open : 0.42 + 0.58 * open;
    let ty = isClosedArcEmotion ? blink * 0.25 - cheek * 0.25 : blink * 0.45 - cheek * 0.2;
    let op = hasOpaqueEyewear && v[5] < 0.15 ? 0 : 1;

    if (useCleanBlinkArc) {
      op = blink >= 0.48 ? 0 : op;
    } else if (eyeAnimMode === 2) {
      const tw = 1 + Math.sin(fx * 2.0 + 0.9) * 0.08;
      sx *= tw;
      sy *= tw;
    } else if (eyeAnimMode === 3) {
      const pulse = 1 + Math.sin(fx * 2.2 + 0.8) * 0.07;
      sx *= pulse;
      sy *= pulse;
    } else if (eyeAnimMode === 5) {
      sy = (0.48 + 0.52 * open) * (1 + cheek * 0.09);
      ty = blink * 0.42 - cheek * 0.35;
    } else if (eyeAnimMode === 6) {
      sx *= 1 + blink * 0.08 + cheek * 0.05;
      sy = 0.45 + 0.55 * open;
      ty = blink * 0.55 - cheek * 0.25;
    }

    return {
      opacity: op,
      transform: [
        { translateX: rightEyeOx },
        { translateY: ty * unit + eyeOy },
        { scaleX: sx },
        { scaleY: sy },
        { translateX: -rightEyeOx },
        { translateY: -eyeOy },
      ],
    };
  });

  const rightEyeSpinStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const fx = f[19];
    let rot = 0;
    let tx = 0;
    let ty = 0;
    if (eyeAnimMode === 1) {
      rot = Math.sin(fx * 0.85) * 18;
      tx = f[6] * 0.72;
      ty = f[7] * 0.55;
    } else if (eyeAnimMode === 2) {
      rot = -Math.sin(fx * 1.5 + 0.7) * 6.5;
    }
    return {
      transform: [
        { translateX: tx * unit + rightEyeOx },
        { translateY: ty * unit + eyeOy },
        { rotate: `${rot}deg` },
        { translateX: -rightEyeOx },
        { translateY: -eyeOy },
      ],
    };
  });

  const rightBlinkArcStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    if (!useCleanBlinkArc) return { opacity: 0 };
    const f = faceBuf.value;
    const v = volBuf.value;
    if (hasOpaqueEyewear && v[5] < 0.15) return { opacity: 0 };
    const blink = f[5] < 0 ? 0 : f[5] > 1 ? 1 : f[5];
    const show = blink >= 0.48 ? 1 : 0;
    return {
      opacity: show,
      transform: [
        { translateX: rightEyeOx },
        { translateY: (-0.4 + blink * 0.9) * unit + eyeOy },
        { scaleX: 1.02 },
        { scaleY: 1 },
        { translateX: -rightEyeOx },
        { translateY: -eyeOy },
      ],
    };
  });

  const gazeTravelX = radius * 0.36;
  const gazeTravelY = radius * 0.28;

  const leftPupilStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const jiggleX = eyeAnimMode === 4 ? f[9] * 1.4 : 0;
    const jiggleY = eyeAnimMode === 4 ? f[10] * 1.4 : 0;
    const tx = (f[6] * gazeTravelX + jiggleX) * unit;
    const ty = (f[7] * gazeTravelY + jiggleY) * unit;
    const ps = f[8];
    return {
      transform: [
        { translateX: tx + leftEyeOx },
        { translateY: ty + eyeOy },
        { scale: ps },
        { translateX: -leftEyeOx },
        { translateY: -eyeOy },
      ],
    };
  });

  const rightPupilStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const jiggleX = eyeAnimMode === 4 ? -f[9] * 1.15 : 0;
    const jiggleY = eyeAnimMode === 4 ? f[10] * 1.3 : 0;
    const tx = (f[6] * gazeTravelX + jiggleX) * unit;
    const ty = (f[7] * gazeTravelY + jiggleY) * unit;
    const ps = f[8];
    return {
      transform: [
        { translateX: tx + rightEyeOx },
        { translateY: ty + eyeOy },
        { scale: ps },
        { translateX: -rightEyeOx },
        { translateY: -eyeOy },
      ],
    };
  });

  const catchlightStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    return {
      transform: [
        { translateX: (f[6] * gazeTravelX * 0.6 + f[9]) * unit },
        { translateY: (f[7] * gazeTravelY * 0.6 + f[10]) * unit },
      ],
    };
  });

  const browLStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const ty = f[11];
    const rot = f[12];
    const active = !suppressIdleBrows && (Math.abs(ty) > 0.14 || Math.abs(rot) > 1.2);
    const baseOp = hasExplicitEmotionBrows ? 1 : active ? Math.min(1, Math.abs(ty) * 1.4 + Math.abs(rot) * 0.18) : 0;
    return {
      opacity: baseOp,
      transform: [
        { translateX: leftEyeOx },
        { translateY: ty * unit + browOy },
        { rotate: `${rot}deg` },
        { translateX: -leftEyeOx },
        { translateY: -browOy },
      ],
    };
  });

  const browRStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const ty = f[13];
    const rot = f[14];
    const active = !suppressIdleBrows && (Math.abs(ty) > 0.14 || Math.abs(rot) > 1.2);
    const baseOp = hasExplicitEmotionBrows ? 1 : active ? Math.min(1, Math.abs(ty) * 1.4 + Math.abs(rot) * 0.18) : 0;
    return {
      opacity: baseOp,
      transform: [
        { translateX: rightEyeOx },
        { translateY: ty * unit + browOy },
        { rotate: `${rot}deg` },
        { translateX: -rightEyeOx },
        { translateY: -browOy },
      ],
    };
  });

  const mouthStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const open = f[15];
    const mw = f[16];
    const jitter = f[17];
    const sy = 1 + open * 0.42;
    return {
      transform: [
        { translateX: jitter * unit + mouthOx },
        { translateY: open * 0.65 * unit + mouthOy },
        { scaleX: mw },
        { scaleY: sy },
        { translateX: -mouthOx },
        { translateY: -mouthOy },
      ],
    };
  });

  const mouthChatterStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const open = f[15];
    const mw = f[16];
    const show = open > 0.28 ? Math.min(1, (open - 0.28) * 4.5) : 0;
    return {
      opacity: show,
      transform: [
        { translateX: mouthOx },
        { translateY: mouthOy },
        { scaleX: mw * (0.75 + open * 0.35) },
        { scaleY: 0.15 + open * 0.95 },
        { translateX: -mouthOx },
        { translateY: -mouthOy },
      ],
    };
  });

  const leftCheekStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const v = volBuf.value;
    const yawSin = v[0];
    const lift = f[18];
    const edgeTuckX = yawSin < -0.2 ? -yawSin * 2.4 : 0;
    return {
      opacity: 1,
      transform: [
        { translateX: edgeTuckX * unit + cheekOx },
        { translateY: -lift * unit + cheekOy },
        { scaleX: 1 + lift * 0.05 },
        { scaleY: 1 + lift * 0.04 },
        { translateX: -cheekOx },
        { translateY: -cheekOy },
      ],
    };
  });

  const rightCheekStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const v = volBuf.value;
    const yawSin = v[0];
    const lift = f[18];
    const edgeTuckX = yawSin > 0.2 ? -yawSin * 2.4 : 0;
    return {
      opacity: 1,
      transform: [
        { translateX: edgeTuckX * unit + cheekOx },
        { translateY: -lift * unit + cheekOy },
        { scaleX: 1 + lift * 0.05 },
        { scaleY: 1 + lift * 0.04 },
        { translateX: -cheekOx },
        { translateY: -cheekOy },
      ],
    };
  });

  const sweatVfxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const f = faceBuf.value;
    const blinkFade = f[4] < 0.08 ? 1 : f[4] > 0.55 ? 0 : 1 - (f[4] - 0.08) / 0.47;
    const u = (f[19] / TWO_PI) % 1;
    const dropTy = u * u * 1.2 + f[4] * 1.6;
    const sy = 0.9 + u * 0.16;
    const op = (u < 0.12 ? u / 0.12 : u > 0.78 ? (1 - u) / 0.22 : 1) * blinkFade;
    return {
      opacity: op,
      transform: [
        { translateX: markLeftOx },
        { translateY: dropTy * unit + markTopOy },
        { scaleX: 1 / Math.sqrt(sy) },
        { scaleY: sy },
        { translateX: -markLeftOx },
        { translateY: -markTopOy },
      ],
    };
  });

  const popVeinVfxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const fx = faceBuf.value[19];
    let scale = 1.0;
    let op = 1.0;
    if (fx < 0.25) {
      const u = fx / 0.25;
      scale = 0.45 + 0.78 * (1 - (1 - u) * (1 - u));
      op = Math.min(1, u * 3);
    } else if (fx < 1.05) {
      scale = 1.02 + Math.sin((fx - 0.25) * 9.0) * 0.16;
      op = 1;
    } else if (fx < 1.65) {
      const u = (fx - 1.05) / 0.6;
      scale = 1.02 - u * 0.68;
      op = 1 - u;
    } else {
      scale = 0.34;
      op = 0;
    }
    return {
      opacity: op,
      transform: [
        { translateX: (17.5 - 50) * unit },
        { translateY: (11.5 - 50) * unit },
        { scale },
        { translateX: -(17.5 - 50) * unit },
        { translateY: -(11.5 - 50) * unit },
      ],
    };
  });

  const sparkleVfxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const fx = faceBuf.value[19];
    const pulse = 0.82 + Math.sin(fx * 2.0) * 0.24;
    const rot = Math.sin(fx) * 26;
    return {
      transform: [
        { translateX: markRightOx },
        { translateY: markTopOy },
        { rotate: `${rot}deg` },
        { scale: pulse },
        { translateX: -markRightOx },
        { translateY: -markTopOy },
      ],
    };
  });

  const healVfxStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const u = (faceBuf.value[19] / TWO_PI) % 1;
    const rise = -u * 6.5;
    const op = u < 0.18 ? u / 0.18 : u > 0.72 ? (1 - u) / 0.28 : 1;
    return {
      opacity: op,
      transform: [
        { translateX: markRightOx },
        { translateY: rise * unit + markTopOy },
        { scale: 0.85 + u * 0.28 },
        { translateX: -markRightOx },
        { translateY: -markTopOy },
      ],
    };
  });

  const dizzyStar1Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const a = faceBuf.value[19] * 1.4;
    const ox = Math.cos(a) * 14.5;
    const oy = Math.sin(a) * 3.8;
    const depth = 0.5 + 0.5 * Math.sin(a);
    return {
      opacity: 0.52 + 0.48 * depth,
      transform: [
        { translateX: ox * unit + dizzyCenterOx },
        { translateY: oy * unit + dizzyCenterOy },
        { rotate: `${a * 57.3}deg` },
        { scale: 0.72 + 0.38 * depth },
        { translateX: -dizzyCenterOx },
        { translateY: -dizzyCenterOy },
      ],
    };
  });

  const dizzyStar2Style = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const a = faceBuf.value[19] * 1.4 + Math.PI;
    const ox = Math.cos(a) * 14.5;
    const oy = Math.sin(a) * 3.8;
    const depth = 0.5 + 0.5 * Math.sin(a);
    return {
      opacity: 0.52 + 0.48 * depth,
      transform: [
        { translateX: ox * unit + dizzyCenterOx },
        { translateY: oy * unit + dizzyCenterOy },
        { rotate: `${-a * 57.3}deg` },
        { scale: 0.72 + 0.38 * depth },
        { translateX: -dizzyCenterOx },
        { translateY: -dizzyCenterOy },
      ],
    };
  });

  const eyeSparkleLeftOx = (joySparkleLCx - 50) * unit;
  const eyeSparkleRightOx = (joySparkleRCx - 50) * unit;
  const eyeSparkleOy = (joySparkleCy - 50) * unit;

  const eyeSparkleLStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const yc = volBuf.value[1];
    const yawVis = yc < 0.86 ? 0 : (yc - 0.86) / 0.14;
    const fx = faceBuf.value[19];
    const pulse = 0.88 + Math.sin(fx * 2.4) * 0.16;
    const rot = Math.sin(fx * 1.3) * 16;
    return {
      opacity: (0.9 + Math.sin(fx * 2.4) * 0.1) * yawVis,
      transform: [
        { translateX: eyeSparkleLeftOx },
        { translateY: eyeSparkleOy },
        { rotate: `${rot}deg` },
        { scale: pulse },
        { translateX: -eyeSparkleLeftOx },
        { translateY: -eyeSparkleOy },
      ],
    };
  });

  const eyeSparkleRStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const yc = volBuf.value[1];
    const yawVis = yc < 0.86 ? 0 : (yc - 0.86) / 0.14;
    const fx = faceBuf.value[19];
    const pulse = 0.88 + Math.sin(fx * 2.4 + 1.9) * 0.16;
    const rot = -Math.sin(fx * 1.3 + 1.1) * 16;
    return {
      opacity: (0.9 + Math.sin(fx * 2.4 + 1.9) * 0.1) * yawVis,
      transform: [
        { translateX: eyeSparkleRightOx },
        { translateY: eyeSparkleOy },
        { rotate: `${rot}deg` },
        { scale: pulse },
        { translateX: -eyeSparkleRightOx },
        { translateY: -eyeSparkleOy },
      ],
    };
  });

  const sleepyZzzStyle = useAnimatedStyle(() => {
    if (frameTick.value < 0) return { opacity: 0 };
    const u = (faceBuf.value[19] / TWO_PI) % 1;
    const rise = -u * 9.5;
    const drift = Math.sin(u * TWO_PI) * 2.2;
    const op = u < 0.2 ? u / 0.2 : u > 0.75 ? (1 - u) / 0.25 : 0.92;
    return {
      opacity: op,
      transform: [
        { translateX: drift * unit + markRightOx },
        { translateY: rise * unit + markTopOy },
        { scale: 0.65 + u * 0.48 },
        { translateX: -markRightOx },
        { translateY: -markTopOy },
      ],
    };
  });

  const parts = renderFaceVisualParts(g);
  const {
    leftEye,
    rightEye,
    leftBrow,
    rightBrow,
    mouthNode,
    hideBlush,
    blushOpacity,
    hashOpacity,
    blushRx,
    blushRy,
    showChatterInterior,
    showSweat,
    showSparkle,
    sparkleColor,
  } = parts;

  const clipW = Math.max(20, clipRight - clipLeft);
  const clipH = Math.max(20, clipBottom - clipTop);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* A. Head-Clipped Facial Plane (cheeks, eyes, pupils, brows, mouth, forehead sweat & eye sparkles roll smoothly around curved head rim!) */}
      <View
        style={{
          position: 'absolute',
          left: clipLeft * unit,
          top: clipTop * unit,
          width: clipW * unit,
          height: clipH * unit,
          borderRadius: Math.max(clipW, clipH) * unit * 0.48,
          overflow: 'hidden',
        }}
        pointerEvents="none"
      >
        <View
          style={{
            position: 'absolute',
            left: -clipLeft * unit,
            top: -clipTop * unit,
            width: 100 * unit,
            height: 100 * unit,
          }}
          pointerEvents="none"
        >
          <Animated.View style={[StyleSheet.absoluteFill, facePlaneStyle]} pointerEvents="none">
      {/* 1. Independent Left & Right Cheeks (synchronized far-cheek fade -> ZERO blush outline bleed or orphaned cheek!) */}
      {!hideBlush && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, leftCheekStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Defs>
                <RadialGradient id={`${blushGradId}-l`} cx="0.5" cy="0.5" r="0.5">
                  <Stop offset="0" stopColor={cheekColor} stopOpacity={0.82} />
                  <Stop offset="0.74" stopColor={cheekColor} stopOpacity={0.72} />
                  <Stop offset="0.94" stopColor={cheekColor} stopOpacity={0.22} />
                  <Stop offset="1" stopColor={cheekColor} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              {isHashes ? (
                <G>
                  {emotion === 'pet_blush' && (
                    <Ellipse cx={leftCheekX} cy={cheekY} rx={blushRx * 0.9} ry={blushRy * 0.9} fill={`url(#${blushGradId}-l)`} opacity={0.52} />
                  )}
                  <G stroke={cheekColor} strokeWidth={1.65} strokeLinecap="round" opacity={hashOpacity}>
                    <Line x1={leftCheekX - 2.6} y1={cheekY + 1.2} x2={leftCheekX - 1.5} y2={cheekY - 1.1} />
                    <Line x1={leftCheekX - 0.5} y1={cheekY + 1.2} x2={leftCheekX + 0.6} y2={cheekY - 1.1} />
                    <Line x1={leftCheekX + 1.6} y1={cheekY + 1.2} x2={leftCheekX + 2.7} y2={cheekY - 1.1} />
                  </G>
                </G>
              ) : (
                <G opacity={blushOpacity}>
                  <Ellipse cx={leftCheekX} cy={cheekY} rx={blushRx} ry={blushRy} fill={`url(#${blushGradId}-l)`} />
                  {emotion === 'pet_blush' && (
                    <G stroke={MOCHI_HIGHLIGHT} strokeWidth={1.1} strokeLinecap="round" opacity={0.78}>
                      <Line x1={leftCheekX - 1.3} y1={cheekY + 0.9} x2={leftCheekX - 0.3} y2={cheekY - 0.9} />
                      <Line x1={leftCheekX + 0.5} y1={cheekY + 0.9} x2={leftCheekX + 1.5} y2={cheekY - 0.9} />
                    </G>
                  )}
                </G>
              )}
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, rightCheekStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Defs>
                <RadialGradient id={`${blushGradId}-r`} cx="0.5" cy="0.5" r="0.5">
                  <Stop offset="0" stopColor={cheekColor} stopOpacity={0.82} />
                  <Stop offset="0.74" stopColor={cheekColor} stopOpacity={0.72} />
                  <Stop offset="0.94" stopColor={cheekColor} stopOpacity={0.22} />
                  <Stop offset="1" stopColor={cheekColor} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              {isHashes ? (
                <G>
                  {emotion === 'pet_blush' && (
                    <Ellipse cx={rightCheekX} cy={cheekY} rx={blushRx * 0.9} ry={blushRy * 0.9} fill={`url(#${blushGradId}-r)`} opacity={0.52} />
                  )}
                  <G stroke={cheekColor} strokeWidth={1.65} strokeLinecap="round" opacity={hashOpacity}>
                    <Line x1={rightCheekX - 2.6} y1={cheekY + 1.2} x2={rightCheekX - 1.5} y2={cheekY - 1.1} />
                    <Line x1={rightCheekX - 0.5} y1={cheekY + 1.2} x2={rightCheekX + 0.6} y2={cheekY - 1.1} />
                    <Line x1={rightCheekX + 1.6} y1={cheekY + 1.2} x2={rightCheekX + 2.7} y2={cheekY - 1.1} />
                  </G>
                </G>
              ) : (
                <G opacity={blushOpacity}>
                  <Ellipse cx={rightCheekX} cy={cheekY} rx={blushRx} ry={blushRy} fill={`url(#${blushGradId}-r)`} />
                  {emotion === 'pet_blush' && (
                    <G stroke={MOCHI_HIGHLIGHT} strokeWidth={1.1} strokeLinecap="round" opacity={0.78}>
                      <Line x1={rightCheekX - 1.3} y1={cheekY + 0.9} x2={rightCheekX - 0.3} y2={cheekY - 0.9} />
                      <Line x1={rightCheekX + 0.5} y1={cheekY + 0.9} x2={rightCheekX + 1.5} y2={cheekY - 0.9} />
                    </G>
                  )}
                </G>
              )}
            </Svg>
          </Animated.View>
        </>
      )}

      {/* Battered Grit cheek plaster strip */}
      {emotion === 'battered_grit' && (
        <View style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <G transform={`rotate(-14 ${leftCheekX} ${cheekY})`}>
              <Rect x={leftCheekX - 3.8} y={cheekY - 1.6} width={7.6} height={3.2} rx={1.2} fill="#EAD39E" stroke={ink} strokeWidth={1.35} />
              <Line x1={leftCheekX - 1.0} y1={cheekY - 1.4} x2={leftCheekX - 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
              <Line x1={leftCheekX + 1.0} y1={cheekY - 1.4} x2={leftCheekX + 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
            </G>
          </Svg>
        </View>
      )}

      {/* 2a. Left Eye (outer blink/foreshorten -> inner isotropic spin/gaze -> nested pupil & catchlight!) */}
      <Animated.View style={[StyleSheet.absoluteFill, leftEyeStyle]}>
        {leftEye.base && (
          <Animated.View style={[StyleSheet.absoluteFill, leftEyeSpinStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              {leftEye.base}
            </Svg>
          </Animated.View>
        )}
        {leftEye.pupil && (
          <Animated.View style={[StyleSheet.absoluteFill, leftPupilStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              {leftEye.pupil}
            </Svg>
          </Animated.View>
        )}
        {leftEye.catchlight && (
          <Animated.View style={[StyleSheet.absoluteFill, catchlightStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              {leftEye.catchlight}
            </Svg>
          </Animated.View>
        )}
      </Animated.View>
      {useCleanBlinkArc && (
        <Animated.View style={[StyleSheet.absoluteFill, leftBlinkArcStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            {eyeAnimMode === 1 ? (
              <Path
                d={`M ${leftX - er * 0.94} ${eyeY + 0.8} Q ${leftX} ${eyeY - er * 0.58} ${leftX + er * 0.94} ${eyeY + 0.8}`}
                stroke={eyeStroke}
                strokeWidth={compact ? 2.4 : 2.15}
                strokeLinecap="round"
                fill="none"
              />
            ) : (
              <>
                <Path
                  d={`M ${leftX - er * 1.16} ${eyeY - 0.5} A ${er * 1.16} ${er * 0.92} 0 0 1 ${leftX + er * 1.16} ${eyeY - 0.5} Q ${leftX} ${eyeY - 0.5 + er * 0.68} ${leftX - er * 1.16} ${eyeY - 0.5} Z`}
                  fill={palette.lidFill ?? palette.base}
                />
                <Path
                  d={`M ${leftX - er * 1.12} ${eyeY - 0.45} Q ${leftX} ${eyeY - 0.45 + er * 0.7} ${leftX + er * 1.12} ${eyeY - 0.45}`}
                  stroke={eyeStroke}
                  strokeWidth={compact ? 2.35 : 2.05}
                  strokeLinecap="round"
                  fill="none"
                />
              </>
            )}
          </Svg>
        </Animated.View>
      )}

      {/* 2b. Right Eye (1f staggered blink + decoupled isotropic spin/gaze!) */}
      <Animated.View style={[StyleSheet.absoluteFill, rightEyeStyle]}>
        {rightEye.base && (
          <Animated.View style={[StyleSheet.absoluteFill, rightEyeSpinStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              {rightEye.base}
            </Svg>
          </Animated.View>
        )}
        {rightEye.pupil && (
          <Animated.View style={[StyleSheet.absoluteFill, rightPupilStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              {rightEye.pupil}
            </Svg>
          </Animated.View>
        )}
        {rightEye.catchlight && (
          <Animated.View style={[StyleSheet.absoluteFill, catchlightStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              {rightEye.catchlight}
            </Svg>
          </Animated.View>
        )}
      </Animated.View>
      {useCleanBlinkArc && (
        <Animated.View style={[StyleSheet.absoluteFill, rightBlinkArcStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            {eyeAnimMode === 1 ? (
              <Path
                d={`M ${rightX - er * 0.94} ${eyeY + 0.8} Q ${rightX} ${eyeY - er * 0.58} ${rightX + er * 0.94} ${eyeY + 0.8}`}
                stroke={eyeStroke}
                strokeWidth={compact ? 2.4 : 2.15}
                strokeLinecap="round"
                fill="none"
              />
            ) : (
              <>
                <Path
                  d={`M ${rightX - er * 1.16} ${eyeY - 0.5} A ${er * 1.16} ${er * 0.92} 0 0 1 ${rightX + er * 1.16} ${eyeY - 0.5} Q ${rightX} ${eyeY - 0.5 + er * 0.68} ${rightX - er * 1.16} ${eyeY - 0.5} Z`}
                  fill={palette.lidFill ?? palette.base}
                />
                <Path
                  d={`M ${rightX - er * 1.12} ${eyeY - 0.45} Q ${rightX} ${eyeY - 0.45 + er * 0.7} ${rightX + er * 1.12} ${eyeY - 0.45}`}
                  stroke={eyeStroke}
                  strokeWidth={compact ? 2.35 : 2.05}
                  strokeLinecap="round"
                  fill="none"
                />
              </>
            )}
          </Svg>
        </Animated.View>
      )}

      {/* 3. Independent Left & Right Animated Eyebrows */}
      {!suppressIdleBrows && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, browLStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              {leftBrow}
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, browRStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              {rightBrow}
            </Svg>
          </Animated.View>
        </>
      )}

      {/* 4. Living Mouth + Animated Laugh/Hum Open Chatter Interior */}
      {showChatterInterior && (
        <Animated.View style={[StyleSheet.absoluteFill, mouthChatterStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <Path
              d={`M ${mouth.x - 3.2 * mouth.scale} ${mouth.y + 0.6} C ${mouth.x - 3.3 * mouth.scale} ${mouth.y + 5.2 * mouth.scale}, ${mouth.x + 3.3 * mouth.scale} ${mouth.y + 5.2 * mouth.scale}, ${mouth.x + 3.2 * mouth.scale} ${mouth.y + 0.6} Q ${mouth.x} ${mouth.y} ${mouth.x - 3.2 * mouth.scale} ${mouth.y + 0.6} Z`}
              fill="#DE8384"
              stroke={ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <Ellipse
              cx={mouth.x}
              cy={mouth.y + 3.2 * mouth.scale}
              rx={1.5 * mouth.scale}
              ry={0.8 * mouth.scale}
              fill="#F2A9AA"
            />
          </Svg>
        </Animated.View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, mouthStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
          {mouthNode}
        </Svg>
      </Animated.View>

          </Animated.View>
        </View>
      </View>

      {/* B. Unclipped External Crown & Temple Emotion VFX */}
      <Animated.View style={[StyleSheet.absoluteFill, facePlaneStyle]} pointerEvents="none">
      {showSweat && (
        <Animated.View style={[StyleSheet.absoluteFill, sweatVfxStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <Path
              d={`M ${markLeftX} ${sweatY - 2.15} C ${markLeftX} ${sweatY - 2.15}, ${markLeftX + 1.9} ${sweatY + 0.45}, ${markLeftX + 1.9} ${sweatY + 1.65} A 1.9 1.9 0 1 1 ${markLeftX - 1.9} ${sweatY + 1.65} C ${markLeftX - 1.9} ${sweatY + 0.45}, ${markLeftX} ${sweatY - 2.15}, ${markLeftX} ${sweatY - 2.15} Z`}
              fill="#73B9D7"
              stroke={ink}
              strokeWidth={1.35}
            />
            <Circle cx={markLeftX - 0.56} cy={sweatY + 1.4} r={0.56} fill={MOCHI_HIGHLIGHT} />
          </Svg>
        </Animated.View>
      )}

      {emotion === 'ecstatic_joy' && !hasEyewear && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, eyeSparkleLStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Sparkle4 cx={joySparkleLCx} cy={joySparkleCy} r={radius * 0.44} fill="#F7C948" strokeWidth={0.75} />
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, eyeSparkleRStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <Sparkle4 cx={joySparkleRCx} cy={joySparkleCy} r={radius * 0.44} fill="#F7C948" strokeWidth={0.75} />
            </Svg>
          </Animated.View>
        </>
      )}
      {emotion === 'victory_proud' && !hasEyewear && (
        <Animated.View style={[StyleSheet.absoluteFill, eyeSparkleRStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <Sparkle4 cx={isWideGilled ? 75.5 : Math.min(89.5, rightEdge + 3.2)} cy={isWideGilled ? 11.5 : Math.max(19, eyeY - radius * 1.6)} r={radius * 0.56} fill="#F1C44D" strokeWidth={1.05} />
          </Svg>
        </Animated.View>
      )}

      {emotion === 'pain_wince' && (
        <Animated.View style={[StyleSheet.absoluteFill, popVeinVfxStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <G>
              <StarBurst cx={47.2} cy={5.2} outer={3.7} inner={1.6} fill="#F5B700" strokeWidth={1.25} />
              <Sparkle4 cx={61.4} cy={6.4} r={2.6} fill="#E86552" strokeWidth={1.15} />
            </G>
          </Svg>
        </Animated.View>
      )}

      {showSparkle && (
        <Animated.View style={[StyleSheet.absoluteFill, sparkleVfxStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <Sparkle4 cx={markRightX} cy={markTopY - 1.2} r={4.3} fill={sparkleColor} strokeWidth={1.3} />
          </Svg>
        </Animated.View>
      )}

      {emotion === 'heal_bliss' && (
        <Animated.View style={[StyleSheet.absoluteFill, healVfxStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <G stroke="#4A8E86" strokeWidth={2.4} strokeLinecap="round">
              <Line x1={markRightX} y1={markTopY - 3.2} x2={markRightX} y2={markTopY + 2.8} />
              <Line x1={markRightX - 3.0} y1={markTopY - 0.2} x2={markRightX + 3.0} y2={markTopY - 0.2} />
            </G>
          </Svg>
        </Animated.View>
      )}

      {emotion === 'dizzy_ko' && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, dizzyStar1Style]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <StarBurst cx={eyes.x} cy={markTopY - 1} outer={3.8} inner={1.6} fill="#F1C44D" strokeWidth={1.2} />
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, dizzyStar2Style]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
              <StarBurst cx={eyes.x} cy={markTopY - 1} outer={3.1} inner={1.3} fill="#E07B39" strokeWidth={1.15} />
            </Svg>
          </Animated.View>
        </>
      )}

      {emotion === 'sleepy_doze' && (
        <Animated.View style={[StyleSheet.absoluteFill, sleepyZzzStyle]}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svgOverflow}>
            <Path
              d="M 94 2.0 L 99.5 2.0 L 94 7.5 L 99.5 7.5"
              stroke="#4A5463"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
      )}
      </Animated.View>
    </View>
  );
});

/**
 * Decomposed 60fps UI-Thread Living Face Rig (`FaceRig.tsx`):
 * - Static/lightweight portraits route directly into `StaticFaceRig` (0 Reanimated hooks, 1 `<Svg>`).
 * - Live rigs run `AnimatedFaceRig` with 0 child `willChange` compositor fanout.
 */
export const FaceRig: React.FC<FaceRigProps> = memo(function FaceRig({
  emotion,
  eyeStyle,
  cheekStyle,
  sockets,
  palette,
  faceBuf,
  volBuf,
  frameTick,
  staticMode = false,
  unit,
  hasArticulatedBeak = false,
  hasEyewear = false,
  hasOpaqueEyewear = false,
  blinkStageOverride,
  compact = false,
  silhouette = false,
}) {
  if (silhouette) return null;

  const g = buildFaceRigGeometry({
    emotion,
    eyeStyle,
    cheekStyle,
    sockets,
    palette,
    hasArticulatedBeak,
    blinkStageOverride,
    compact,
  });

  if (staticMode || !faceBuf || !volBuf || !frameTick) {
    return (
      <StaticFaceRig
        g={g}
        unit={unit}
        hasEyewear={hasEyewear}
        hasOpaqueEyewear={hasOpaqueEyewear}
      />
    );
  }

  return (
    <AnimatedFaceRig
      g={g}
      faceBuf={faceBuf}
      volBuf={volBuf}
      frameTick={frameTick}
      unit={unit}
      hasEyewear={hasEyewear}
      hasOpaqueEyewear={hasOpaqueEyewear}
    />
  );
});

const styles = StyleSheet.create({
  svgOverflow: {
    overflow: 'visible',
  },
});
