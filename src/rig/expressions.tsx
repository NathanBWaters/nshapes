import React, { useId } from 'react';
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
} from 'react-native-svg';
import {
  CrescentEye,
  HalfBlinkLidEye,
  KoCrossEye,
  ShutBlinkEye,
  SleepyLidEye,
  WinceChevronEye,
  eyeGazeShift,
} from '@/components/creatures/eyes';
import { Sparkle4, StarBurst } from '@/components/illustration/primitives';
import { EYE_STYLES_BY_ID, isEmotionBlinkable } from './emotions';
import { MOCHI_BLUSH, MOCHI_HIGHLIGHT, MOCHI_INK, resolveMouthSocket } from './mannequin';
import type {
  CharacterPalette,
  CharacterSockets,
  CheekBlushStyle,
  EyeStyleId,
  Point2D,
  RigEmotionId,
} from './types';

export interface RigFaceExpressionsProps {
  emotion: RigEmotionId;
  /** Swappable signature eye style rendered during calm/neutral resting state */
  eyeStyle?: EyeStyleId;
  /** Resting cheek blush style (`'oval'` soft dusty rose ovals vs Panda's 3 `'hashes'`) */
  cheekStyle?: CheekBlushStyle;
  sockets: CharacterSockets;
  palette: CharacterPalette;
  /** 3-step organic upper-eyelid blink stage (`0` open, `1` half-lid, `2` shut) */
  blinkStage?: 0 | 1 | 2;
  /** Eye gaze target in `-1..1` with spherical highlight parallax */
  gazeOffset?: Point2D;
  /** Solid `#121212` Silhouette Audit mode hides inner facial markings cleanly */
  silhouette?: boolean;
  /** Slightly boost bold facial stroke readability on tiny HUD sizes (`<= 52px`) */
  compact?: boolean;
}

/**
 * Generates an exact hand-inked 1.95-turn quadratic-smoothed Archimedean spiral path
 * (Axolotl #08 signature) centered at `(cx, cy)` with generous airy pink space between loops.
 */
function buildSpiralPath(cx: number, cy: number, r: number, dir: 1 | -1): string {
  const turns = 1.95;
  const steps = 34;
  const startAngle = dir === 1 ? -Math.PI * 0.65 : -Math.PI * 0.35;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const rad = r * 0.16 + r * 0.84 * u;
    const angle = startAngle + dir * u * turns * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(angle) * rad,
      y: cy + Math.sin(angle) * rad,
    });
  }
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    d += ` Q ${pts[i].x.toFixed(2)} ${pts[i].y.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  return d;
}

/** Builds a plump 5-point cartoon star polygon (Corgi #09 signature) centered at `(cx, cy)`. */
function buildPlumpStarPoints(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const dist = i % 2 === 0 ? outer : inner;
    pts.push(`${(cx + Math.cos(angle) * dist).toFixed(2)},${(cy + Math.sin(angle) * dist).toFixed(2)}`);
  }
  return pts.join(' ');
}

/**
 * Renders all 10 swappable Mashimaro/mochi `EyeStyleId` options AND all 23 gameplay-driven
 * cartoon emotions parametrically inside the front-facing `head` bone (`face` layer).
 *
 * Calibrated for warm dark-espresso (`#231A16`) hand-inked charm, dusty-rose plush cheeks
 * (`#E68F88`), Panda's 3 blush hash marks, and instant readability from 44px HUD to 220px Store.
 */
export const RigFaceExpressions: React.FC<RigFaceExpressionsProps> = ({
  emotion,
  eyeStyle = 'cozy_dots',
  cheekStyle = 'oval',
  sockets,
  palette,
  blinkStage = 0,
  gazeOffset,
  silhouette = false,
  compact = false,
}) => {
  const rawUid = useId();
  if (silhouette) return null;

  const blushGradId = `rigface${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}-blush`;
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
  /** Light stroke strictly for bare-stroke/cutout eyes drawn directly onto dark patches (e.g. Panda). */
  const eyeStroke = darkMask ? MOCHI_HIGHLIGHT : ink;
  /**
   * Pupils rendered inside cream-white sclera MUST always stay dark espresso (`ink`) on dark masks
   * so white-on-white invisible pupils can never occur (even if `palette.iris` is light).
   */
  const pupilColor = darkMask ? ink : (palette.iris || ink);
  const lidFill = palette.lidFill ?? (darkMask ? ink : palette.base);
  const cheekColor = palette.cheek || MOCHI_BLUSH;
  const { gx, gy, hx, hy } = eyeGazeShift(gazeOffset, radius);

  const eyeStyleBlinkable = EYE_STYLES_BY_ID[eyeStyle]?.blinkable ?? true;
  const canBlink =
    emotion === 'neutral' ? eyeStyleBlinkable : isEmotionBlinkable(emotion);
  const resolvedBlink: 0 | 1 | 2 = canBlink ? blinkStage : 0;

  const eyeRollTransform =
    Math.abs(eyes.angle) > 0.01 ? `rotate(${eyes.angle} ${eyes.x} ${eyes.y})` : undefined;

  const renderNormalIris = (cx: number, r: number, extraSpark = false) => {
    const innerR = darkMask ? r * 0.94 : r;
    return (
      <G>
        {darkMask && <Circle cx={cx} cy={eyeY} r={r * 1.24} fill={MOCHI_HIGHLIGHT} />}
        <Circle cx={cx + gx} cy={eyeY + gy} r={innerR} fill={pupilColor} />
        <Circle
          cx={cx - innerR * 0.3 + hx}
          cy={eyeY - innerR * 0.32 + hy}
          r={innerR * 0.39}
          fill={MOCHI_HIGHLIGHT}
        />
        {extraSpark && (
          <Circle
            cx={cx + innerR * 0.32 + hx * 0.7}
            cy={eyeY + innerR * 0.28 + hy * 0.7}
            r={innerR * 0.2}
            fill={MOCHI_HIGHLIGHT}
          />
        )}
      </G>
    );
  };

  /** Renders the player's equipped swappable Eye Style during calm `'neutral'` resting state. */
  const renderRestingEyeStyle = (cx: number, isRight: boolean) => {
    const dir: 1 | -1 = isRight ? 1 : -1;
    const sw = compact ? 3.2 : 2.9;

    switch (eyeStyle) {
      case 'happy_arcs':
        // Fox #01: wider sweet smiling ^ ^ crescents with graceful high crown arch
        return (
          <Path
            d={`M ${cx - radius * 1.22} ${eyeY + radius * 0.38} Q ${cx + dir * 0.2} ${eyeY - radius * 1.05} ${cx + radius * 1.22} ${eyeY + radius * 0.38}`}
            stroke={eyeStroke}
            strokeWidth={compact ? 3.2 : 2.95}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'chill_lines':
        // Tabby #05 & Capybara #13: crisp wide horizontal - - lines
        return (
          <Line
            x1={cx - radius * 1.24}
            y1={eyeY + 0.1}
            x2={cx + radius * 1.24}
            y2={eyeY + 0.1}
            stroke={eyeStroke}
            strokeWidth={compact ? 3.35 : 3.1}
            strokeLinecap="round"
          />
        );

      case 'diamond_gleam': {
        // Panda #07 & Tiger #02: tall sleek vertical white diamond sparkle eyes!
        const dw = radius * 0.9;
        const dh = radius * 1.42;
        const pts = `${cx},${eyeY - dh} ${cx + dw},${eyeY} ${cx},${eyeY + dh} ${cx - dw},${eyeY}`;
        return (
          <Polygon
            points={pts}
            fill={MOCHI_HIGHLIGHT}
            stroke={ink}
            strokeWidth={darkMask ? 1.85 : 2.4}
            strokeLinejoin="round"
          />
        );
      }

      case 'googly_wide': {
        // Penguin #14 & Platypus #12: charming round cream-white eyes with generous twin-arch margin & mismatched googly pupils!
        const bigR = radius * 1.24;
        const pupilOffsetX = isRight ? bigR * 0.27 : -bigR * 0.29;
        const pupilOffsetY = isRight ? -bigR * 0.25 : bigR * 0.27;
        const pupilR = isRight ? bigR * 0.35 : bigR * 0.37;
        return (
          <G>
            <Circle
              cx={cx}
              cy={eyeY}
              r={bigR}
              fill={MOCHI_HIGHLIGHT}
              stroke={ink}
              strokeWidth={compact ? 1.9 : 1.65}
            />
            <Circle
              cx={cx + pupilOffsetX + gx * 0.65}
              cy={eyeY + pupilOffsetY + gy * 0.65}
              r={pupilR}
              fill={ink}
            />
          </G>
        );
      }

      case 'star_eyes':
        // Corgi #09: sweet rounded 5-point star eyes leaving clean white forehead blaze breathing room!
        return (
          <Polygon
            points={buildPlumpStarPoints(cx, eyeY, radius * 1.24, radius * 0.65)}
            fill={darkMask ? MOCHI_HIGHLIGHT : ink}
            stroke={ink}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
        );

      case 'spiral_swirl':
        // Axolotl #08: airy delicate 1.95-turn spirals slightly raised with dreamy open pink breathing room!
        return (
          <Path
            d={buildSpiralPath(cx, eyeY - 1.0, radius * 1.24, dir)}
            stroke={eyeStroke}
            strokeWidth={compact ? 1.7 : 1.45}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        );

      case 'plus_cross':
        // Bunny #04: chunky stitched + + plush cross eyes!
        return (
          <G stroke={eyeStroke} strokeWidth={sw + 0.55} strokeLinecap="round">
            <Line x1={cx - radius * 0.96} y1={eyeY} x2={cx + radius * 0.96} y2={eyeY} />
            <Line x1={cx} y1={eyeY - radius * 0.96} x2={cx} y2={eyeY + radius * 0.96} />
          </G>
        );

      case 'sleepy_lids': {
        // Bear #03 & Sloth #11: cozy heavy half-lidded cream/espresso chill eyes!
        const r = radius * 1.15;
        const lidY = eyeY - r * 0.08;
        return (
          <G>
            {/* Shaded upper sleepy lid dome */}
            <Path
              d={`M ${cx - r} ${lidY} A ${r} ${r * 0.92} 0 0 1 ${cx + r} ${lidY} Z`}
              fill={darkMask ? '#4B4342' : palette.shadow}
              opacity={0.72}
            />
            {/* Lower cream sclera crescent */}
            <Path
              d={`M ${cx - r} ${lidY} A ${r} ${r * 0.88} 0 0 0 ${cx + r} ${lidY} Z`}
              fill="#F7F1DE"
              stroke={ink}
              strokeWidth={2.2}
              strokeLinejoin="round"
            />
            {/* Heavy peeking pupil tucked directly under upper lid */}
            <Path
              d={`M ${cx - r * 0.44 + gx * 0.5} ${lidY} A ${r * 0.44} ${r * 0.44} 0 0 0 ${cx + r * 0.44 + gx * 0.5} ${lidY} Z`}
              fill={ink}
            />
            {/* Bold straight espresso upper eyelid line */}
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
        );
      }

      case 'target_rings': {
        // Frog #10: big quirky concentric cream + espresso bullseye frog eyes!
        const bigR = radius * 1.28;
        return (
          <G>
            <Circle
              cx={cx}
              cy={eyeY}
              r={bigR}
              fill="#F6F2DF"
              stroke={ink}
              strokeWidth={2.3}
            />
            <Circle
              cx={cx + gx * 0.45}
              cy={eyeY + gy * 0.45}
              r={bigR * 0.52}
              fill="#F6F2DF"
              stroke={ink}
              strokeWidth={2.4}
            />
          </G>
        );
      }

      case 'cozy_dots':
      default:
        return renderNormalIris(cx, radius * 0.96, false);
    }
  };

  const renderSingleEye = (cx: number, isRight: boolean) => {
    const dir = isRight ? 1 : -1;

    // Right eye stays in gritty battle wince during `battered_grit` & wink during `silly_blep`
    const allowEyeBlink =
      !(emotion === 'battered_grit' && isRight) && !(emotion === 'silly_blep' && isRight);
    if (allowEyeBlink && resolvedBlink === 2) {
      return <ShutBlinkEye cx={cx} cy={eyeY} r={radius} stroke={eyeStroke} />;
    }
    if (allowEyeBlink && resolvedBlink === 1) {
      return (
        <HalfBlinkLidEye
          cx={cx}
          cy={eyeY}
          r={radius}
          stroke={eyeStroke}
          irisColor={pupilColor}
          lidFill={lidFill}
          darkMask={darkMask}
          gazeOffset={gazeOffset}
        />
      );
    }

    switch (emotion) {
      case 'neutral':
        return renderRestingEyeStyle(cx, isRight);

      case 'confident':
      case 'cool_shades': {
        const lidY = eyeY - radius * 0.22;
        return (
          <G>
            {darkMask && (
              <Path
                d={`M ${cx - radius * 1.18} ${lidY} A ${radius * 1.18} ${radius * 1.16} 0 1 0 ${cx + radius * 1.18} ${lidY} Z`}
                fill={MOCHI_HIGHLIGHT}
              />
            )}
            <Path
              d={`M ${cx - radius * 0.96 + gx * 0.4} ${lidY} A ${radius * 0.96} ${radius * 0.96} 0 1 0 ${cx + radius * 0.96 + gx * 0.4} ${lidY} Z`}
              fill={pupilColor}
            />
            <Circle
              cx={cx - radius * 0.26 + hx * 0.6}
              cy={eyeY + radius * 0.14 + hy * 0.4}
              r={radius * 0.3}
              fill={MOCHI_HIGHLIGHT}
            />
            <Line
              x1={cx - radius * 1.28}
              y1={lidY}
              x2={cx + radius * 1.28}
              y2={lidY + (emotion === 'cool_shades' ? 0 : -dir * 0.6)}
              stroke={eyeStroke}
              strokeWidth={2.7}
              strokeLinecap="round"
            />
          </G>
        );
      }

      case 'focused':
        return renderNormalIris(cx, radius * 1.1, true);

      case 'fired_up': {
        const bigR = radius * 1.12;
        const innerR = darkMask ? bigR * 0.92 : bigR;
        return (
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY} r={bigR * 1.22} fill={MOCHI_HIGHLIGHT} />}
            <Circle cx={cx + gx} cy={eyeY + gy} r={innerR} fill={pupilColor} />
            <Circle
              cx={cx - innerR * 0.26 + hx}
              cy={eyeY - innerR * 0.28 + hy}
              r={innerR * 0.44}
              fill="#F1C44D"
            />
            <Circle
              cx={cx + innerR * 0.3 + hx * 0.6}
              cy={eyeY + innerR * 0.26 + hy * 0.6}
              r={innerR * 0.22}
              fill={MOCHI_HIGHLIGHT}
            />
          </G>
        );
      }

      case 'urgent_sweat':
        return (
          <G>
            <Circle
              cx={cx}
              cy={eyeY}
              r={radius * 1.28}
              fill={MOCHI_HIGHLIGHT}
              stroke={ink}
              strokeWidth={2.3}
            />
            <Circle
              cx={cx + gx * 1.15}
              cy={eyeY + gy * 1.15}
              r={radius * 0.4}
              fill={ink}
            />
          </G>
        );

      case 'attack_fierce': {
        const innerY = eyeY - radius * 0.05;
        const outerY = eyeY - radius * 0.58;
        const x1 = cx - dir * radius * 1.2;
        const x2 = cx + dir * radius * 1.25;
        const lidY = eyeY - radius * 0.15;
        return (
          <G>
            {darkMask && (
              <Path
                d={`M ${cx - radius * 1.16} ${lidY} A ${radius * 1.16} ${radius * 1.14} 0 1 0 ${cx + radius * 1.16} ${lidY} Z`}
                fill={MOCHI_HIGHLIGHT}
              />
            )}
            <Path
              d={`M ${cx - radius * 0.94} ${lidY} A ${radius * 0.94} ${radius * 0.94} 0 1 0 ${cx + radius * 0.94} ${lidY} Z`}
              fill={pupilColor}
            />
            <Circle cx={cx + gx * 0.7} cy={eyeY + radius * 0.25} r={radius * 0.3} fill={MOCHI_HIGHLIGHT} />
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
        );
      }

      case 'counter_parry':
        if (isRight) {
          return (
            <G>
              {darkMask && <Circle cx={cx} cy={eyeY} r={radius * 1.2} fill={MOCHI_HIGHLIGHT} />}
              <Circle cx={cx} cy={eyeY} r={radius * 0.92} fill={pupilColor} />
              <Sparkle4
                cx={cx + 0.5}
                cy={eyeY - 0.3}
                r={radius * 1.72}
                fill="#F1C44D"
                strokeWidth={1.5}
              />
            </G>
          );
        }
        return (
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY} r={radius * 1.22} fill={MOCHI_HIGHLIGHT} />}
            <Circle cx={cx + gx} cy={eyeY + gy} r={darkMask ? radius * 0.94 : radius * 1.04} fill={pupilColor} />
            <Circle
              cx={cx - radius * 0.28 + hx}
              cy={eyeY - radius * 0.28 + hy}
              r={radius * 0.42}
              fill="#F1C44D"
            />
          </G>
        );

      case 'shield_block':
        return (
          <G>
            <Path
              d={`M ${cx - radius * 1.2} ${eyeY - radius * 0.2} L ${cx + radius * 1.2} ${eyeY - radius * 0.2}`}
              stroke={eyeStroke}
              strokeWidth={3.1}
              strokeLinecap="round"
            />
            <Path
              d={`M ${cx - radius * 0.9} ${eyeY + radius * 0.45} Q ${cx} ${eyeY + radius * 0.15} ${cx + radius * 0.9} ${eyeY + radius * 0.45}`}
              stroke={eyeStroke}
              strokeWidth={2.2}
              strokeLinecap="round"
              fill="none"
            />
          </G>
        );

      case 'mistake_oops':
        if (isRight) {
          return (
            <WinceChevronEye cx={cx} cy={eyeY} r={radius * 0.95} stroke={eyeStroke} side="right" />
          );
        }
        return (
          <G>
            <Circle
              cx={cx}
              cy={eyeY}
              r={radius * 1.18}
              fill={MOCHI_HIGHLIGHT}
              stroke={ink}
              strokeWidth={2.3}
            />
            <Circle
              cx={cx + radius * 0.15}
              cy={eyeY - radius * 0.08}
              r={radius * 0.42}
              fill={ink}
            />
          </G>
        );

      case 'grace_relief':
        if (!isRight) {
          return <CrescentEye cx={cx} cy={eyeY} r={radius} stroke={eyeStroke} />;
        }
        return (
          <Path
            d={`M ${cx - radius * 1.2} ${eyeY + 0.5} Q ${cx - radius * 0.4} ${eyeY - radius * 0.72} ${cx + radius * 0.2} ${eyeY + 0.35} Q ${cx + radius * 0.75} ${eyeY + radius * 0.85} ${cx + radius * 1.2} ${eyeY - 0.25}`}
            stroke={eyeStroke}
            strokeWidth={2.7}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'pain_wince':
        return (
          <WinceChevronEye
            cx={cx}
            cy={eyeY}
            r={radius}
            stroke={eyeStroke}
            side={isRight ? 'right' : 'left'}
          />
        );

      case 'battered_grit':
        if (isRight) {
          return (
            <G>
              <Ellipse
                cx={cx + 0.5}
                cy={eyeY + 0.5}
                rx={radius * 1.45}
                ry={radius * 1.18}
                fill="#7D5C96"
                opacity={0.34}
              />
              <WinceChevronEye cx={cx} cy={eyeY} r={radius * 0.95} stroke={eyeStroke} side="right" />
            </G>
          );
        }
        return renderNormalIris(cx, radius, false);

      case 'dizzy_ko':
        return (
          <KoCrossEye
            cx={cx}
            cy={eyeY}
            r={radius}
            backingRadius={darkMask ? radius * 1.26 : undefined}
          />
        );

      case 'heal_bliss':
      case 'pet_blush':
        return <CrescentEye cx={cx} cy={eyeY} r={radius * 1.04} stroke={eyeStroke} />;

      case 'powerup_hype':
        return (
          <StarBurst
            cx={cx}
            cy={eyeY}
            outer={radius * 1.44}
            inner={radius * 0.58}
            fill="#F1C44D"
          />
        );

      case 'aha_hint':
        return renderNormalIris(cx, radius * 1.18, true);

      case 'ecstatic_joy':
        return (
          <G>
            <CrescentEye cx={cx} cy={eyeY} r={radius * 1.12} stroke={eyeStroke} />
            <Sparkle4
              cx={cx + dir * radius * 1.22}
              cy={eyeY - radius * 0.92}
              r={radius * 0.6}
              fill="#F1C44D"
              strokeWidth={1.1}
            />
          </G>
        );

      case 'victory_proud':
        return (
          <G>
            <Path
              d={`M ${cx - radius * 1.2} ${eyeY + radius * 0.4} Q ${cx} ${eyeY - radius * 1.24} ${cx + radius * 1.2} ${eyeY + radius * 0.4}`}
              stroke={eyeStroke}
              strokeWidth={3.1}
              strokeLinecap="round"
              fill="none"
            />
            {isRight && (
              <Sparkle4
                cx={cx + radius * 1.12}
                cy={eyeY - radius * 0.98}
                r={radius * 0.66}
                fill="#F1C44D"
                strokeWidth={1.2}
              />
            )}
          </G>
        );

      case 'defeat_slump':
        return (
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY + 0.8} r={radius * 1.2} fill={MOCHI_HIGHLIGHT} />}
            <Circle cx={cx} cy={eyeY + 0.8} r={darkMask ? radius * 0.92 : radius * 0.98} fill={pupilColor} />
            <Circle
              cx={cx - radius * 0.28}
              cy={eyeY - radius * 0.16}
              r={radius * 0.4}
              fill={MOCHI_HIGHLIGHT}
            />
            <Circle
              cx={cx + dir * radius * 0.96}
              cy={eyeY + radius * 0.96}
              r={radius * 0.48}
              fill="#73B9D7"
            />
          </G>
        );

      case 'sleepy_doze':
        if (darkMask) {
          return (
            <G>
              <Path
                d={`M ${cx - radius * 1.15} ${eyeY} A ${radius * 1.12} ${radius * 1.02} 0 0 0 ${cx + radius * 1.15} ${eyeY} Z`}
                fill={MOCHI_HIGHLIGHT}
              />
              <Path
                d={`M ${cx - radius * 0.78} ${eyeY} A ${radius * 0.78} ${radius * 0.72} 0 0 0 ${cx + radius * 0.78} ${eyeY} Z`}
                fill={pupilColor}
              />
              <Line
                x1={cx - radius * 1.25}
                y1={eyeY - 0.3}
                x2={cx + radius * 1.25}
                y2={eyeY - 0.3}
                stroke={eyeStroke}
                strokeWidth={2.8}
                strokeLinecap="round"
              />
            </G>
          );
        }
        return <SleepyLidEye cx={cx} cy={eyeY} r={radius} stroke={eyeStroke} irisColor={pupilColor} />;

      case 'silly_blep':
        if (isRight) {
          return (
            <WinceChevronEye cx={cx} cy={eyeY} r={radius * 0.92} stroke={eyeStroke} side="right" />
          );
        }
        return renderNormalIris(cx, radius * 1.12, true);

      default:
        return renderNormalIris(cx, radius, false);
    }
  };

  const renderEyebrows = () => {
    const browY = eyeY - radius * 1.48;
    const bw = radius * 1.12;
    const sw = compact ? 2.7 : 2.4;

    switch (emotion) {
      case 'confident':
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round" fill="none">
            <Line x1={leftX - bw} y1={browY - 0.3} x2={leftX + bw} y2={browY + 1.0} />
            <Path d={`M ${rightX - bw} ${browY - 0.2} Q ${rightX} ${browY - 2.6} ${rightX + bw} ${browY - 0.8}`} />
          </G>
        );

      case 'cool_shades':
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round" fill="none">
            <Line x1={leftX - bw} y1={browY + 0.4} x2={leftX + bw} y2={browY + 0.4} />
            <Line x1={rightX - bw} y1={browY + 0.2} x2={rightX + bw} y2={browY - 1.5} />
          </G>
        );

      case 'focused':
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round">
            <Line x1={leftX - bw} y1={browY - 0.8} x2={leftX + bw} y2={browY + 0.9} />
            <Line x1={rightX - bw} y1={browY + 0.9} x2={rightX + bw} y2={browY - 0.8} />
          </G>
        );

      case 'fired_up':
      case 'attack_fierce':
        return (
          <G stroke={eyeStroke} strokeWidth={sw + 0.35} strokeLinecap="round">
            <Line x1={leftX - bw * 1.08} y1={browY - 1.3} x2={leftX + bw} y2={browY + 1.5} />
            <Line x1={rightX - bw} y1={browY + 1.5} x2={rightX + bw * 1.08} y2={browY - 1.3} />
          </G>
        );

      case 'counter_parry':
        return (
          <G stroke={eyeStroke} strokeWidth={sw + 0.3} strokeLinecap="round">
            <Line x1={leftX - bw} y1={browY - 1.1} x2={leftX + bw} y2={browY + 1.2} />
            <Line x1={rightX - bw} y1={browY + 0.7} x2={rightX + bw * 1.12} y2={browY - 1.7} />
          </G>
        );

      case 'shield_block':
        return (
          <G stroke={eyeStroke} strokeWidth={sw + 0.45} strokeLinecap="round">
            <Line x1={leftX - bw * 1.08} y1={browY + 0.4} x2={leftX + bw} y2={browY + 1.7} />
            <Line x1={rightX - bw} y1={browY + 1.7} x2={rightX + bw * 1.08} y2={browY + 0.4} />
          </G>
        );

      case 'mistake_oops':
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round" fill="none">
            <Path d={`M ${leftX - bw} ${browY - 0.4} Q ${leftX} ${browY - 2.5} ${leftX + bw} ${browY + 0.6}`} />
            <Line x1={rightX - bw} y1={browY + 0.8} x2={rightX + bw} y2={browY - 0.9} />
          </G>
        );

      case 'urgent_sweat':
      case 'defeat_slump':
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round">
            <Line x1={leftX - bw} y1={browY + 1.2} x2={leftX + bw} y2={browY - 1.2} />
            <Line x1={rightX - bw} y1={browY - 1.2} x2={rightX + bw} y2={browY + 1.2} />
          </G>
        );

      case 'battered_grit':
        return (
          <Line
            x1={leftX - bw}
            y1={browY - 1.1}
            x2={leftX + bw}
            y2={browY + 1.2}
            stroke={eyeStroke}
            strokeWidth={sw + 0.3}
            strokeLinecap="round"
          />
        );

      case 'aha_hint':
      case 'powerup_hype':
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round" fill="none">
            <Path d={`M ${leftX - bw * 0.9} ${browY - 0.6} Q ${leftX} ${browY - 2.7} ${leftX + bw * 0.9} ${browY - 0.6}`} />
            <Path d={`M ${rightX - bw * 0.9} ${browY - 0.6} Q ${rightX} ${browY - 2.7} ${rightX + bw * 0.9} ${browY - 0.6}`} />
          </G>
        );

      case 'silly_blep':
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round" fill="none">
            <Path d={`M ${leftX - bw * 0.85} ${browY - 0.8} Q ${leftX} ${browY - 2.5} ${leftX + bw * 0.85} ${browY - 0.6}`} />
            <Line x1={rightX - bw * 0.8} y1={browY + 0.4} x2={rightX + bw * 0.8} y2={browY + 0.4} />
          </G>
        );

      default:
        return null;
    }
  };

  const renderMouth = () => {
    const mx = mouth.x;
    const my = mouth.y;
    const s = mouth.scale;
    const isBeak = mouth.kind === 'beak_short' || mouth.kind === 'beak_long';
    const sw = compact ? 2.4 : 2.15;
    const tongueColor = '#D97B76';

    if (isBeak) {
      // Expressive hand-inked overlays cleanly framed on Penguin's compact rounded orange beak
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
          return (
            <Line
              x1={mx - 4.2 * s}
              y1={my + 0.6}
              x2={mx + 4.2 * s}
              y2={my + 0.2}
              stroke={ink}
              strokeWidth={2.3}
              strokeLinecap="round"
            />
          );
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
          return (
            <Ellipse
              cx={mx}
              cy={my + 1.0}
              rx={2.4 * s}
              ry={2.0 * s}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={1.75}
            />
          );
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
            <Polygon
              points={`${mx - 3.9 * s},${my + 0.2} ${mx - 1.9 * s},${my + 0.1} ${mx - 2.9 * s},${my + 2.8 * s}`}
              fill={MOCHI_HIGHLIGHT}
            />
            <Polygon
              points={`${mx + 1.9 * s},${my + 0.1} ${mx + 3.9 * s},${my + 0.2} ${mx + 2.9 * s},${my + 2.8 * s}`}
              fill={MOCHI_HIGHLIGHT}
            />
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
            <Rect
              x={mx - 5.4 * s}
              y={my - 1.2 * s}
              width={10.8 * s}
              height={4.5 * s}
              rx={1.9 * s}
              fill={MOCHI_HIGHLIGHT}
              stroke={ink}
              strokeWidth={2}
            />
            <Line x1={mx - 1.8 * s} y1={my - 1.1 * s} x2={mx - 1.8 * s} y2={my + 3.1 * s} stroke={ink} strokeWidth={1.4} />
            <Line x1={mx + 1.8 * s} y1={my - 1.1 * s} x2={mx + 1.8 * s} y2={my + 3.1 * s} stroke={ink} strokeWidth={1.4} />
          </G>
        );

      case 'battered_grit':
        return (
          <G>
            <Path
              d={`M ${mx - 5.2 * s} ${my + 1.1} L ${mx + 5.2 * s} ${my - 0.4}`}
              stroke={ink}
              strokeWidth={sw + 0.2}
              strokeLinecap="round"
            />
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
        return (
          <Path
            d={`M ${mx - 5.2 * s} ${my + 1.2} Q ${mx - 2.4 * s} ${my - 1.5 * s} ${mx} ${my + 1.0} Q ${mx + 2.4 * s} ${my + 3.5 * s} ${mx + 5.2 * s} ${my + 0.3}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'pain_wince':
        return (
          <Path
            d={`M ${mx - 5.4 * s} ${my + 1.6} L ${mx - 2.7 * s} ${my - 0.8 * s} L ${mx} ${my + 1.6} L ${mx + 2.7 * s} ${my - 0.8 * s} L ${mx + 5.4 * s} ${my + 1.6}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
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
        return (
          <Ellipse
            cx={mx}
            cy={my + 1.2}
            rx={2.8 * s}
            ry={3.2 * s}
            fill={tongueColor}
            stroke={ink}
            strokeWidth={2}
          />
        );

      case 'sleepy_doze':
        return (
          <Circle
            cx={mx}
            cy={my + 1.2}
            r={2.2 * s}
            fill={tongueColor}
            stroke={ink}
            strokeWidth={1.9}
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
        return (
          <Path
            d={`M ${mx - 4.8 * s} ${my + 2.5} Q ${mx} ${my - 1.2 * s} ${mx + 4.8 * s} ${my + 2.5}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'silly_blep':
        return (
          <G>
            <Path
              d={`M ${mx - 5.2 * s} ${my} Q ${mx} ${my + 3.2 * s} ${mx + 5.2 * s} ${my}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={`M ${mx - 2.3 * s} ${my + 1.2} C ${mx - 2.5 * s} ${my + 7.6 * s}, ${mx + 3.5 * s} ${my + 7.6 * s}, ${mx + 3.3 * s} ${my + 1.1} Z`}
              fill={tongueColor}
              stroke={ink}
              strokeWidth={1.9}
            />
            <Line
              x1={mx + 0.5 * s}
              y1={my + 1.7}
              x2={mx + 0.5 * s}
              y2={my + 5.0 * s}
              stroke={ink}
              strokeWidth={1.2}
              strokeLinecap="round"
            />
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
        return (
          <Path
            d={`M ${mx - 4.2 * s} ${my + 0.9} Q ${mx} ${my + 2.0 * s} ${mx + 4.2 * s} ${my + 0.5}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'neutral':
      default:
        // Exact doc-matched resting plush mouths!
        if (mouth.kind === 'cat') {
          // Tabby #05 classic cozy inverted-Y kitty mouth right under tiny nose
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
          // Panda #07 wider joyful open dusty-rose smile tongue tucked under sweet 'w' lip!
          return (
            <G>
              <Path
                d={`M ${mx - 3.1 * s} ${my + 0.75 * s} C ${mx - 3.2 * s} ${my + 5.4 * s}, ${mx + 3.2 * s} ${my + 5.4 * s}, ${mx + 3.1 * s} ${my + 0.75 * s} Q ${mx} ${my + 0.15 * s} ${mx - 3.1 * s} ${my + 0.75 * s} Z`}
                fill="#DE8384"
                stroke={ink}
                strokeWidth={1.65}
                strokeLinejoin="round"
              />
              <Ellipse
                cx={mx}
                cy={my + 3.35 * s}
                rx={1.55 * s}
                ry={0.85 * s}
                fill="#F2A9AA"
              />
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
          // Fox #01 & Corgi #09 sweet plush 'w' smile under dark button nose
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
        if (mouth.kind === 'axolotl_wave' || mouth.kind === 'mammal') {
          // Axolotl #08 silky C1-smooth gentle salamander smile wave (ZERO pinched cat 'w' cusp!)
          return (
            <Path
              d={`M ${mx - 7.8 * s} ${my - 0.3 * s} C ${mx - 5.2 * s} ${my + 2.3 * s}, ${mx - 2.2 * s} ${my + 0.55 * s}, ${mx} ${my + 0.55 * s} C ${mx + 2.2 * s} ${my + 0.55 * s}, ${mx + 5.2 * s} ${my + 2.3 * s}, ${mx + 7.8 * s} ${my - 0.3 * s}`}
              stroke={ink}
              strokeWidth={compact ? 2.1 : 1.85}
              strokeLinecap="round"
              fill="none"
            />
          );
        }
        return (
          <Path
            d={`M ${mx - 6.0 * s} ${my + 0.2} Q ${mx} ${my + 2.8 * s} ${mx + 6.0 * s} ${my + 0.2}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );
    }
  };

  const renderCheeksAndMarks = () => {
    // Mochi / Mashimaro characters wear warm dusty-rose cheek blushes EVEN at rest (matching all 14 refs!),
    // softening only during severe hurt/defeat/KO states so distressed emotions read with full contrast.
    const hideBlush =
      emotion === 'pain_wince' ||
      emotion === 'dizzy_ko' ||
      emotion === 'battered_grit' ||
      emotion === 'defeat_slump';

    const boostedBlush =
      emotion === 'pet_blush' ||
      emotion === 'ecstatic_joy' ||
      emotion === 'heal_bliss' ||
      emotion === 'grace_relief' ||
      emotion === 'victory_proud' ||
      emotion === 'powerup_hype' ||
      emotion === 'silly_blep';

    const blushOpacity = emotion === 'pet_blush' ? 1 : boostedBlush ? 0.96 : 0.9;
    const hashOpacity = emotion === 'pet_blush' ? 1 : boostedBlush ? 0.95 : 0.9;
    const rightEdge = eyes.rightTempleX ?? eyes.x + (eyes.x - eyes.templeX);
    const isHashes = cheekStyle === 'hashes';
    const cheekY = isHashes ? eyeY + radius * 2.38 : eyeY + radius * 1.48;
    const leftCheekX = isHashes
      ? Math.max(eyes.templeX + 5.0, leftX - radius * 1.05)
      : Math.max(eyes.templeX + 3.8, leftX - radius * 1.12);
    const rightCheekX = isHashes
      ? Math.min(rightEdge - 5.0, rightX + radius * 1.05)
      : Math.min(rightEdge - 3.8, rightX + radius * 1.12);
    const blushScale = emotion === 'pet_blush' ? 1.16 : boostedBlush ? 1.08 : 1;
    const blushRx = radius * 1.48 * blushScale;
    const blushRy = radius * 0.82 * blushScale;

    const markRightX = Math.min(Math.max(76, rightEdge + 1.5), rightX + radius * 1.85);
    const markTopY = Math.max(25, eyeY - radius * 1.85);
    const markLeftX = Math.max(Math.min(24, eyes.templeX - 1.5), leftX - radius * 1.8);

    const renderHashCheek = (cx: number) => (
      <G stroke={cheekColor} strokeWidth={1.65} strokeLinecap="round" opacity={hashOpacity}>
        <Line x1={cx - 2.6} y1={cheekY + 1.2} x2={cx - 1.5} y2={cheekY - 1.1} />
        <Line x1={cx - 0.5} y1={cheekY + 1.2} x2={cx + 0.6} y2={cheekY - 1.1} />
        <Line x1={cx + 1.6} y1={cheekY + 1.2} x2={cx + 2.7} y2={cheekY - 1.1} />
      </G>
    );

    return (
      <G>
        {!hideBlush && (
          <G>
            {isHashes ? (
              <G>
                {emotion === 'pet_blush' && (
                  <G opacity={0.52}>
                    <Ellipse
                      cx={leftCheekX}
                      cy={cheekY}
                      rx={blushRx * 0.9}
                      ry={blushRy * 0.9}
                      fill={`url(#${blushGradId})`}
                    />
                    <Ellipse
                      cx={rightCheekX}
                      cy={cheekY}
                      rx={blushRx * 0.9}
                      ry={blushRy * 0.9}
                      fill={`url(#${blushGradId})`}
                    />
                  </G>
                )}
                {renderHashCheek(leftCheekX)}
                {renderHashCheek(rightCheekX)}
              </G>
            ) : (
              <G opacity={blushOpacity}>
                {/* Soft hand-painted feathered radial cheek glow (zero harsh sticker ovals!) */}
                <Ellipse
                  cx={leftCheekX}
                  cy={cheekY}
                  rx={blushRx}
                  ry={blushRy}
                  fill={`url(#${blushGradId})`}
                />
                <Ellipse
                  cx={rightCheekX}
                  cy={cheekY}
                  rx={blushRx}
                  ry={blushRy}
                  fill={`url(#${blushGradId})`}
                />
                {emotion === 'pet_blush' && (
                  <G stroke={MOCHI_HIGHLIGHT} strokeWidth={1.1} strokeLinecap="round" opacity={0.78}>
                    <Line x1={leftCheekX - 1.3} y1={cheekY + 0.9} x2={leftCheekX - 0.3} y2={cheekY - 0.9} />
                    <Line x1={leftCheekX + 0.5} y1={cheekY + 0.9} x2={leftCheekX + 1.5} y2={cheekY - 0.9} />
                    <Line x1={rightCheekX - 1.3} y1={cheekY + 0.9} x2={rightCheekX - 0.3} y2={cheekY - 0.9} />
                    <Line x1={rightCheekX + 0.5} y1={cheekY + 0.9} x2={rightCheekX + 1.5} y2={cheekY - 0.9} />
                  </G>
                )}
              </G>
            )}
          </G>
        )}

        {/* Sweat drop for Urgent Panic, Mistake Oops, and Grace Relief */}
        {(emotion === 'urgent_sweat' || emotion === 'mistake_oops' || emotion === 'grace_relief') && (
          <G>
            <Path
              d={`M ${markLeftX} ${markTopY - 3.6} C ${markLeftX} ${markTopY - 3.6}, ${markLeftX + 3.4} ${markTopY + 1.0}, ${markLeftX + 3.4} ${markTopY + 3.0} A 3.4 3.4 0 1 1 ${markLeftX - 3.4} ${markTopY + 3.0} C ${markLeftX - 3.4} ${markTopY + 1.0}, ${markLeftX} ${markTopY - 3.6}, ${markLeftX} ${markTopY - 3.6} Z`}
              fill="#73B9D7"
              stroke={ink}
              strokeWidth={1.65}
            />
            <Circle cx={markLeftX - 1.0} cy={markTopY + 2.6} r={0.95} fill={MOCHI_HIGHLIGHT} />
          </G>
        )}

        {/* Ouch comic pop-vein burst for Pain Wince */}
        {emotion === 'pain_wince' && (
          <Path
            d={`M ${markLeftX - 2.6} ${markTopY - 2.6} Q ${markLeftX - 0.6} ${markTopY} ${markLeftX - 2.6} ${markTopY + 2.6} M ${markLeftX + 2.6} ${markTopY - 2.6} Q ${markLeftX + 0.6} ${markTopY} ${markLeftX + 2.6} ${markTopY + 2.6} M ${markLeftX - 2.6} ${markTopY - 2.6} Q ${markLeftX} ${markTopY - 0.6} ${markLeftX + 2.6} ${markTopY - 2.6} M ${markLeftX - 2.6} ${markTopY + 2.6} Q ${markLeftX} ${markTopY + 0.6} ${markLeftX + 2.6} ${markTopY + 2.6}`}
            stroke="#D65A52"
            strokeWidth={2.0}
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Aha! Hint golden lightbulb gleam */}
        {emotion === 'aha_hint' && (
          <Sparkle4 cx={markRightX} cy={markTopY - 1.5} r={4.5} fill="#F1C44D" strokeWidth={1.35} />
        )}

        {/* Cool Shades gleam star */}
        {emotion === 'cool_shades' && (
          <Sparkle4 cx={markRightX} cy={markTopY - 1.0} r={4.1} fill={MOCHI_HIGHLIGHT} strokeWidth={1.35} />
        )}

        {/* Fired Up warm amber spark */}
        {emotion === 'fired_up' && (
          <Sparkle4 cx={markRightX} cy={markTopY - 1.2} r={4.1} fill="#E07B39" strokeWidth={1.25} />
        )}

        {/* Heal Bliss sage-teal cross sparkle */}
        {emotion === 'heal_bliss' && (
          <G stroke="#4A8E86" strokeWidth={2.4} strokeLinecap="round">
            <Line x1={markRightX} y1={markTopY - 3.2} x2={markRightX} y2={markTopY + 2.8} />
            <Line x1={markRightX - 3.0} y1={markTopY - 0.2} x2={markRightX + 3.0} y2={markTopY - 0.2} />
          </G>
        )}

        {/* Battered Grit cheek plaster strip */}
        {emotion === 'battered_grit' && (
          <G transform={`rotate(-14 ${leftCheekX} ${cheekY})`}>
            <Rect
              x={leftCheekX - 3.8}
              y={cheekY - 1.6}
              width={7.6}
              height={3.2}
              rx={1.2}
              fill="#EAD39E"
              stroke={ink}
              strokeWidth={1.35}
            />
            <Line x1={leftCheekX - 1.0} y1={cheekY - 1.4} x2={leftCheekX - 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
            <Line x1={leftCheekX + 1.0} y1={cheekY - 1.4} x2={leftCheekX + 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
          </G>
        )}

        {/* Dizzy KO orbiting stars */}
        {emotion === 'dizzy_ko' && (
          <G>
            <StarBurst cx={leftX - 2} cy={markTopY - 2} outer={3.4} inner={1.5} fill="#F1C44D" strokeWidth={1.15} />
            <StarBurst cx={rightX + 3} cy={markTopY - 1} outer={2.8} inner={1.2} fill="#E07B39" strokeWidth={1.15} />
          </G>
        )}
      </G>
    );
  };

  return (
    <>
      <Defs>
        <RadialGradient id={blushGradId} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={cheekColor} stopOpacity={0.78} />
          <Stop offset="0.55" stopColor={cheekColor} stopOpacity={0.48} />
          <Stop offset="1" stopColor={cheekColor} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <G transform={eyeRollTransform}>
        {renderSingleEye(leftX, false)}
        {renderSingleEye(rightX, true)}
        {renderEyebrows()}
        {renderMouth()}
        {renderCheeksAndMarks()}
      </G>
    </>
  );
};
