import React from 'react';
import { Circle, Ellipse, G, Line, Path, Polygon, Rect } from 'react-native-svg';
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
import { COLORS } from '@/utils/colors';
import { isEmotionBlinkable } from './emotions';
import { resolveMouthSocket } from './mannequin';
import type {
  CharacterPalette,
  CharacterSockets,
  Point2D,
  RigEmotionId,
} from './types';

export interface RigFaceExpressionsProps {
  emotion: RigEmotionId;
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
 * Renders all 23 gameplay-driven cartoon facial expressions parametrically inside
 * the `head` bone (`face` layer), anchored directly to `sockets.eyes` & `sockets.mouth`.
 *
 * Calibrated for crisp instant readability at both 44px HUD portraits and 160px Store previews,
 * with species-aware mammal/cat/canine/beak mouths and automatic dark-mask contrast (Badger).
 */
export const RigFaceExpressions: React.FC<RigFaceExpressionsProps> = ({
  emotion,
  sockets,
  palette,
  blinkStage = 0,
  gazeOffset,
  silhouette = false,
  compact = false,
}) => {
  if (silhouette) return null;

  const { eyes } = sockets;
  const mouth = resolveMouthSocket(sockets);

  const halfSpan = eyes.eyeSpan / 2;
  const leftX = eyes.x - halfSpan;
  const rightX = eyes.x + halfSpan;
  const eyeY = eyes.y;
  const baseRadius = eyes.eyeRadius ?? 4.1;
  const radius = Math.min(baseRadius * (compact ? 1.08 : 1), eyes.eyeSpan * 0.28);

  const darkMask = Boolean(palette.darkEyeMask);
  const ink = palette.stroke || COLORS.slateCharcoal;
  const eyeStroke = darkMask ? '#FFFFFF' : ink;
  const irisColor = palette.iris || COLORS.slateCharcoal;
  const lidFill = palette.lidFill ?? (darkMask ? ink : palette.base);
  const cheekColor = palette.cheek || COLORS.impactRed;
  const { gx, gy, hx, hy } = eyeGazeShift(gazeOffset, radius);

  const canBlink = isEmotionBlinkable(emotion);
  const resolvedBlink: 0 | 1 | 2 = canBlink ? blinkStage : 0;

  const eyeRollTransform =
    Math.abs(eyes.angle) > 0.01 ? `rotate(${eyes.angle} ${eyes.x} ${eyes.y})` : undefined;

  const renderNormalIris = (cx: number, r: number, extraSpark = false) => (
    <G>
      {darkMask && <Circle cx={cx} cy={eyeY} r={r * 1.24} fill="#FFFFFF" />}
      <Circle cx={cx + gx} cy={eyeY + gy} r={r} fill={irisColor} />
      <Circle
        cx={cx - r * 0.3 + hx}
        cy={eyeY - r * 0.32 + hy}
        r={r * 0.39}
        fill="#FFFFFF"
      />
      {extraSpark && (
        <Circle
          cx={cx + r * 0.32 + hx * 0.7}
          cy={eyeY + r * 0.28 + hy * 0.7}
          r={r * 0.2}
          fill="#FFFFFF"
        />
      )}
    </G>
  );

  const renderSingleEye = (cx: number, isRight: boolean) => {
    const dir = isRight ? 1 : -1;

    // Right eye stays in gritty battle wince during `battered_grit`; left eye still blinks organically
    const allowEyeBlink = !(emotion === 'battered_grit' && isRight) && !(emotion === 'silly_blep' && isRight);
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
          irisColor={irisColor}
          lidFill={lidFill}
          darkMask={darkMask}
          gazeOffset={gazeOffset}
        />
      );
    }

    switch (emotion) {
      case 'neutral':
        return renderNormalIris(cx, radius, false);

      case 'confident':
      case 'cool_shades': {
        // Sleek half-lidded confident gaze with crisp horizontal upper eyelid
        const lidY = eyeY - radius * 0.22;
        return (
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY + 0.3} r={radius * 1.2} fill="#FFFFFF" />}
            <Path
              d={`M ${cx - radius * 1.02 + gx * 0.4} ${lidY} A ${radius} ${radius} 0 1 0 ${cx + radius * 1.02 + gx * 0.4} ${lidY} Z`}
              fill={irisColor}
            />
            <Circle
              cx={cx - radius * 0.26 + hx * 0.6}
              cy={eyeY + radius * 0.14 + hy * 0.4}
              r={radius * 0.3}
              fill="#FFFFFF"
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
        return renderNormalIris(cx, radius * 1.12, true);

      case 'fired_up': {
        // Energetic combat irises with glowing golden inner fire glint!
        const bigR = radius * 1.12;
        return (
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY} r={bigR * 1.22} fill="#FFFFFF" />}
            <Circle cx={cx + gx} cy={eyeY + gy} r={bigR} fill={irisColor} />
            <Circle
              cx={cx - bigR * 0.26 + hx}
              cy={eyeY - bigR * 0.28 + hy}
              r={bigR * 0.44}
              fill={COLORS.actionYellow}
            />
            <Circle
              cx={cx + bigR * 0.3 + hx * 0.6}
              cy={eyeY + bigR * 0.26 + hy * 0.6}
              r={bigR * 0.22}
              fill="#FFFFFF"
            />
          </G>
        );
      }

      case 'urgent_sweat':
        // Wide panic white 'O O' eyes with tiny constricted darting pupils
        return (
          <G>
            <Circle
              cx={cx}
              cy={eyeY}
              r={radius * 1.28}
              fill="#FFFFFF"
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
        // Sharp narrowed battle-glare eye sliced diagonally by fierce upper lid
        const innerY = eyeY - radius * 0.05;
        const outerY = eyeY - radius * 0.58;
        const x1 = cx - dir * radius * 1.2;
        const x2 = cx + dir * radius * 1.25;
        return (
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY + 0.4} r={radius * 1.16} fill="#FFFFFF" />}
            <Path
              d={`M ${cx - radius * 1.0} ${eyeY - radius * 0.15} A ${radius} ${radius} 0 1 0 ${cx + radius * 1.0} ${eyeY - radius * 0.15} Z`}
              fill={irisColor}
            />
            <Circle cx={cx + gx * 0.7} cy={eyeY + radius * 0.25} r={radius * 0.3} fill="#FFFFFF" />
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
        // Iconic Counter-Parry anime gleam: fierce focused left eye + blazing golden cross-star right eye!
        if (isRight) {
          return (
            <G>
              {darkMask && <Circle cx={cx} cy={eyeY} r={radius * 1.2} fill="#FFFFFF" />}
              <Circle cx={cx} cy={eyeY} r={radius * 0.92} fill={irisColor} />
              <Sparkle4
                cx={cx + 0.5}
                cy={eyeY - 0.3}
                r={radius * 1.75}
                fill={COLORS.actionYellow}
                strokeWidth={1.5}
              />
            </G>
          );
        }
        return (
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY} r={radius * 1.22} fill="#FFFFFF" />}
            <Circle cx={cx + gx} cy={eyeY + gy} r={radius * 1.05} fill={irisColor} />
            <Circle
              cx={cx - radius * 0.28 + hx}
              cy={eyeY - radius * 0.28 + hy}
              r={radius * 0.42}
              fill={COLORS.actionYellow}
            />
          </G>
        );

      case 'shield_block':
        // Braced defensive horizontal squint eyes ready to absorb impact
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
        // Embarrassed "oops!" — left eye startled wide ring with tiny dizzy dot, right eye sheepish '>' wince!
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
              fill="#FFFFFF"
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
        // Happy left arc '^', relaxed right 'phew' wavy wink '~'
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
                fill="#7C3AED"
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
            outer={radius * 1.48}
            inner={radius * 0.6}
            fill={COLORS.actionYellow}
          />
        );

      case 'aha_hint':
        return renderNormalIris(cx, radius * 1.18, true);

      case 'ecstatic_joy':
        // Bright joyful crescents with sparkling golden corner glints
        return (
          <G>
            <CrescentEye cx={cx} cy={eyeY} r={radius * 1.12} stroke={eyeStroke} />
            <Sparkle4
              cx={cx + dir * radius * 1.25}
              cy={eyeY - radius * 0.95}
              r={radius * 0.62}
              fill={COLORS.actionYellow}
              strokeWidth={1.1}
            />
          </G>
        );

      case 'victory_proud':
        // Proud triumphant curved eyes with crisp highlight wink
        return (
          <G>
            <Path
              d={`M ${cx - radius * 1.22} ${eyeY + radius * 0.42} Q ${cx} ${eyeY - radius * 1.28} ${cx + radius * 1.22} ${eyeY + radius * 0.42}`}
              stroke={eyeStroke}
              strokeWidth={3.1}
              strokeLinecap="round"
              fill="none"
            />
            {isRight && (
              <Sparkle4
                cx={cx + radius * 1.15}
                cy={eyeY - radius * 1.0}
                r={radius * 0.68}
                fill={COLORS.actionYellow}
                strokeWidth={1.2}
              />
            )}
          </G>
        );

      case 'defeat_slump':
        return (
          <G>
            {darkMask && <Circle cx={cx} cy={eyeY + 0.8} r={radius * 1.2} fill="#FFFFFF" />}
            <Circle cx={cx} cy={eyeY + 0.8} r={radius * 0.98} fill={irisColor} />
            <Circle
              cx={cx - radius * 0.28}
              cy={eyeY - radius * 0.16}
              r={radius * 0.4}
              fill="#FFFFFF"
            />
            {/* Shimmering teardrop */}
            <Circle
              cx={cx + dir * radius * 0.96}
              cy={eyeY + radius * 0.96}
              r={radius * 0.48}
              fill="#38BDF8"
            />
          </G>
        );

      case 'sleepy_doze':
        return <SleepyLidEye cx={cx} cy={eyeY} r={radius} stroke={eyeStroke} irisColor={irisColor} />;

      case 'silly_blep':
        // Left eye wide bright silly circle, right eye playful cheeky wink!
        if (isRight) {
          return (
            <WinceChevronEye cx={cx} cy={eyeY} r={radius * 0.92} stroke={eyeStroke} side="right" />
          );
        }
        return renderNormalIris(cx, radius * 1.14, true);

      default:
        return renderNormalIris(cx, radius, false);
    }
  };

  const renderEyebrows = () => {
    const browY = eyeY - radius * 1.48;
    const bw = radius * 1.15;
    const sw = compact ? 2.8 : 2.5;

    switch (emotion) {
      case 'confident':
        // Left brow smugly low, right brow cocked high!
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
          <G stroke={eyeStroke} strokeWidth={sw + 0.4} strokeLinecap="round">
            <Line x1={leftX - bw * 1.1} y1={browY - 1.4} x2={leftX + bw} y2={browY + 1.6} />
            <Line x1={rightX - bw} y1={browY + 1.6} x2={rightX + bw * 1.1} y2={browY - 1.4} />
          </G>
        );

      case 'counter_parry':
        return (
          <G stroke={eyeStroke} strokeWidth={sw + 0.3} strokeLinecap="round">
            <Line x1={leftX - bw} y1={browY - 1.2} x2={leftX + bw} y2={browY + 1.3} />
            <Line x1={rightX - bw} y1={browY + 0.7} x2={rightX + bw * 1.15} y2={browY - 1.8} />
          </G>
        );

      case 'shield_block':
        return (
          <G stroke={eyeStroke} strokeWidth={sw + 0.5} strokeLinecap="round">
            <Line x1={leftX - bw * 1.1} y1={browY + 0.4} x2={leftX + bw} y2={browY + 1.8} />
            <Line x1={rightX - bw} y1={browY + 1.8} x2={rightX + bw * 1.1} y2={browY + 0.4} />
          </G>
        );

      case 'mistake_oops':
        // Awkward asymmetric worried brows
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round" fill="none">
            <Path d={`M ${leftX - bw} ${browY - 0.4} Q ${leftX} ${browY - 2.6} ${leftX + bw} ${browY + 0.6}`} />
            <Line x1={rightX - bw} y1={browY + 0.8} x2={rightX + bw} y2={browY - 0.9} />
          </G>
        );

      case 'urgent_sweat':
      case 'defeat_slump':
        // Steep inward-upturned worried/sad brows
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round">
            <Line x1={leftX - bw} y1={browY + 1.2} x2={leftX + bw} y2={browY - 1.2} />
            <Line x1={rightX - bw} y1={browY - 1.2} x2={rightX + bw} y2={browY + 1.2} />
          </G>
        );

      case 'battered_grit':
        // Fierce open-side brow only
        return (
          <Line
            x1={leftX - bw}
            y1={browY - 1.2}
            x2={leftX + bw}
            y2={browY + 1.2}
            stroke={eyeStroke}
            strokeWidth={sw + 0.3}
            strokeLinecap="round"
          />
        );

      case 'aha_hint':
      case 'powerup_hype':
        // High surprised / thrilled arched brows
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round" fill="none">
            <Path d={`M ${leftX - bw * 0.9} ${browY - 0.6} Q ${leftX} ${browY - 2.8} ${leftX + bw * 0.9} ${browY - 0.6}`} />
            <Path d={`M ${rightX - bw * 0.9} ${browY - 0.6} Q ${rightX} ${browY - 2.8} ${rightX + bw * 0.9} ${browY - 0.6}`} />
          </G>
        );

      case 'silly_blep':
        return (
          <G stroke={eyeStroke} strokeWidth={sw} strokeLinecap="round" fill="none">
            <Path d={`M ${leftX - bw * 0.85} ${browY - 0.8} Q ${leftX} ${browY - 2.6} ${leftX + bw * 0.85} ${browY - 0.6}`} />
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

    if (isBeak) {
      // Species-tailored expressive overlays over Penguin / Pelican sculpted bills
      switch (emotion) {
        case 'ecstatic_joy':
        case 'victory_proud':
        case 'powerup_hype':
        case 'fired_up':
        case 'attack_fierce':
          return (
            <Path
              d={`M ${mx - 5.5 * s} ${my - 0.5} L ${mx + 7.5 * s} ${my - 1.2} Q ${mx + 2 * s} ${my + 6.4 * s} ${mx - 4.8 * s} ${my + 1.8} Z`}
              fill={cheekColor}
              stroke={ink}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          );
        case 'shield_block':
        case 'battered_grit':
          return (
            <Path
              d={`M ${mx - 5 * s} ${my + 0.4} L ${mx + 5.5 * s} ${my - 0.4}`}
              stroke={ink}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          );
        case 'pain_wince':
        case 'mistake_oops':
        case 'dizzy_ko':
          return (
            <G>
              <Path
                d={`M ${mx - 5 * s} ${my + 0.8} Q ${mx - 2 * s} ${my - 1.8} ${mx + 1 * s} ${my + 0.8} Q ${mx + 4 * s} ${my - 1.8} ${mx + 6.5 * s} ${my + 0.8}`}
                stroke={ink}
                strokeWidth={2.2}
                strokeLinecap="round"
                fill="none"
              />
              {emotion === 'dizzy_ko' && (
                <Path
                  d={`M ${mx + 1 * s} ${my + 0.8} C ${mx + 1 * s} ${my + 6.2 * s}, ${mx + 5.5 * s} ${my + 6.2 * s}, ${mx + 5.5 * s} ${my + 0.8} Z`}
                  fill={cheekColor}
                  stroke={ink}
                  strokeWidth={1.7}
                />
              )}
            </G>
          );
        case 'silly_blep':
          return (
            <Path
              d={`M ${mx - 1.5 * s} ${my + 0.2} C ${mx - 1.5 * s} ${my + 6.4 * s}, ${mx + 4.2 * s} ${my + 6.4 * s}, ${mx + 4.2 * s} ${my + 0.2} Z`}
              fill={cheekColor}
              stroke={ink}
              strokeWidth={1.8}
            />
          );
        case 'urgent_sweat':
        case 'aha_hint':
        case 'sleepy_doze':
          return (
            <Ellipse
              cx={mx + 1 * s}
              cy={my + 1.2}
              rx={2.7 * s}
              ry={2.2 * s}
              fill={cheekColor}
              stroke={ink}
              strokeWidth={1.8}
            />
          );
        case 'confident':
        case 'counter_parry':
        case 'cool_shades':
          return (
            <Path
              d={`M ${mx - 4.5 * s} ${my + 0.5} Q ${mx + 1.5 * s} ${my + 2.2 * s} ${mx + 6.5 * s} ${my - 1.6 * s}`}
              stroke={ink}
              strokeWidth={2.2}
              strokeLinecap="round"
              fill="none"
            />
          );
        default:
          return null;
      }
    }

    // Mammal / Cat / Canine mouth library
    switch (emotion) {
      case 'ecstatic_joy':
      case 'victory_proud':
      case 'powerup_hype':
        return (
          <G>
            <Path
              d={`M ${mx - 6.2 * s} ${my - 0.6} Q ${mx} ${my + 8.2 * s} ${mx + 6.2 * s} ${my - 0.6} Z`}
              fill={cheekColor}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <Path
              d={`M ${mx - 4.4 * s} ${my - 0.4} L ${mx + 4.4 * s} ${my - 0.4} L ${mx + 3.6 * s} ${my + 1.7 * s} L ${mx - 3.6 * s} ${my + 1.7 * s} Z`}
              fill="#FFFFFF"
            />
          </G>
        );

      case 'fired_up':
      case 'attack_fierce':
        return (
          <G>
            <Path
              d={`M ${mx - 6 * s} ${my + 0.5} Q ${mx} ${my - 2.4 * s} ${mx + 6 * s} ${my + 0.5} Q ${mx} ${my + 7.2 * s} ${mx - 6 * s} ${my + 0.5} Z`}
              fill={cheekColor}
              stroke={ink}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <Polygon
              points={`${mx - 4.2 * s},${my + 0.2} ${mx - 2.1 * s},${my + 0.1} ${mx - 3.1 * s},${my + 3.0 * s}`}
              fill="#FFFFFF"
            />
            <Polygon
              points={`${mx + 2.1 * s},${my + 0.1} ${mx + 4.2 * s},${my + 0.2} ${mx + 3.1 * s},${my + 3.0 * s}`}
              fill="#FFFFFF"
            />
          </G>
        );

      case 'confident':
      case 'counter_parry':
      case 'cool_shades':
        return (
          <G>
            <Path
              d={`M ${mx - 4.6 * s} ${my + 1.2} Q ${mx + 1.4 * s} ${my + 3.1 * s} ${mx + 6.4 * s} ${my - 2.0 * s}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              fill="none"
            />
            {emotion === 'counter_parry' && (
              <Polygon
                points={`${mx + 2.6 * s},${my + 0.6} ${mx + 4.8 * s},${my - 0.4} ${mx + 3.9 * s},${my + 3.1 * s}`}
                fill="#FFFFFF"
                stroke={ink}
                strokeWidth={1.3}
                strokeLinejoin="round"
              />
            )}
          </G>
        );

      case 'shield_block':
        // Clenched white gritted teeth block!
        return (
          <G>
            <Rect
              x={mx - 5.8 * s}
              y={my - 1.4 * s}
              width={11.6 * s}
              height={4.8 * s}
              rx={2 * s}
              fill="#FFFFFF"
              stroke={ink}
              strokeWidth={2}
            />
            <Line x1={mx - 2 * s} y1={my - 1.3 * s} x2={mx - 2 * s} y2={my + 3.3 * s} stroke={ink} strokeWidth={1.4} />
            <Line x1={mx + 2 * s} y1={my - 1.3 * s} x2={mx + 2 * s} y2={my + 3.3 * s} stroke={ink} strokeWidth={1.4} />
          </G>
        );

      case 'battered_grit':
        return (
          <G>
            <Path
              d={`M ${mx - 5.5 * s} ${my + 1.2} L ${mx + 5.5 * s} ${my - 0.4}`}
              stroke={ink}
              strokeWidth={sw + 0.2}
              strokeLinecap="round"
            />
            <Polygon
              points={`${mx + 1.6 * s},${my + 0.2} ${mx + 4.5 * s},${my - 0.2} ${mx + 3.1 * s},${my - 3.2 * s}`}
              fill="#FFFFFF"
              stroke={ink}
              strokeWidth={1.4}
              strokeLinejoin="round"
            />
          </G>
        );

      case 'mistake_oops':
        // Sheepish crooked squiggle "uh-oh!" mouth
        return (
          <Path
            d={`M ${mx - 5.5 * s} ${my + 1.4} Q ${mx - 2.6 * s} ${my - 1.6 * s} ${mx} ${my + 1.2} Q ${mx + 2.6 * s} ${my + 3.8 * s} ${mx + 5.5 * s} ${my + 0.4}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'pain_wince':
        // Jagged hurt grimace
        return (
          <Path
            d={`M ${mx - 5.8 * s} ${my + 1.8} L ${mx - 2.9 * s} ${my - 0.8 * s} L ${mx} ${my + 1.8} L ${mx + 2.9 * s} ${my - 0.8 * s} L ${mx + 5.8 * s} ${my + 1.8}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        );

      case 'dizzy_ko':
        // Wavy KO squiggle + floppy side tongue
        return (
          <G>
            <Path
              d={`M ${mx - 5.4 * s} ${my + 1} Q ${mx - 2.4 * s} ${my - 1.4} ${mx} ${my + 1} Q ${mx + 2.4 * s} ${my + 3.2} ${mx + 5.4 * s} ${my + 0.6}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={`M ${mx + 0.6 * s} ${my + 1.6} C ${mx + 0.6 * s} ${my + 7.2 * s}, ${mx + 5.4 * s} ${my + 7.2 * s}, ${mx + 5.4 * s} ${my + 1.2} Z`}
              fill={cheekColor}
              stroke={ink}
              strokeWidth={1.8}
            />
          </G>
        );

      case 'urgent_sweat':
        // Anxious open 'o' gasp
        return (
          <Ellipse
            cx={mx}
            cy={my + 1.4}
            rx={3.0 * s}
            ry={3.4 * s}
            fill={cheekColor}
            stroke={ink}
            strokeWidth={2}
          />
        );

      case 'sleepy_doze':
        return (
          <Circle
            cx={mx}
            cy={my + 1.4}
            r={2.4 * s}
            fill={cheekColor}
            stroke={ink}
            strokeWidth={1.9}
          />
        );

      case 'aha_hint':
        return (
          <Path
            d={`M ${mx - 3.6 * s} ${my + 0.2} Q ${mx} ${my + 5.5 * s} ${mx + 3.6 * s} ${my + 0.2} Z`}
            fill={cheekColor}
            stroke={ink}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        );

      case 'defeat_slump':
        return (
          <Path
            d={`M ${mx - 5 * s} ${my + 2.8} Q ${mx} ${my - 1.4 * s} ${mx + 5 * s} ${my + 2.8}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'silly_blep':
        // Cheeky happy smile + sticking-out pink tongue blep!
        return (
          <G>
            <Path
              d={`M ${mx - 5.6 * s} ${my} Q ${mx} ${my + 3.6 * s} ${mx + 5.6 * s} ${my}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={`M ${mx - 2.4 * s} ${my + 1.4} C ${mx - 2.6 * s} ${my + 8.2 * s}, ${mx + 3.8 * s} ${my + 8.2 * s}, ${mx + 3.6 * s} ${my + 1.2} Z`}
              fill={cheekColor}
              stroke={ink}
              strokeWidth={1.9}
            />
            <Line
              x1={mx + 0.6 * s}
              y1={my + 1.8}
              x2={mx + 0.6 * s}
              y2={my + 5.5 * s}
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
            d={
              mouth.kind === 'cat'
                ? `M ${mx - 5.6 * s} ${my + 0.2} Q ${mx - 2.8 * s} ${my + 3.6 * s} ${mx} ${my + 0.2} Q ${mx + 2.8 * s} ${my + 3.6 * s} ${mx + 5.6 * s} ${my + 0.2}`
                : `M ${mx - 5.2 * s} ${my + 0.2} Q ${mx} ${my + 4.4 * s} ${mx + 5.2 * s} ${my + 0.2}`
            }
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'focused':
        return (
          <Path
            d={`M ${mx - 4.4 * s} ${my + 1} Q ${mx} ${my + 2.2 * s} ${mx + 4.4 * s} ${my + 0.6}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );

      case 'neutral':
      default:
        if (mouth.kind === 'cat') {
          return (
            <Path
              d={`M ${mx - 5.4 * s} ${my + 0.2} Q ${mx - 2.7 * s} ${my + 3.4 * s} ${mx} ${my - 0.2} Q ${mx + 2.7 * s} ${my + 3.4 * s} ${mx + 5.4 * s} ${my + 0.2}`}
              stroke={ink}
              strokeWidth={sw}
              strokeLinecap="round"
              fill="none"
            />
          );
        }
        if (mouth.kind === 'canine') {
          return (
            <G>
              <Path
                d={`M ${mx - 5.2 * s} ${my + 0.2} Q ${mx - 2.4 * s} ${my + 3.2 * s} ${mx} ${my + 0.1} Q ${mx + 2.4 * s} ${my + 3.2 * s} ${mx + 5.2 * s} ${my + 0.2}`}
                stroke={ink}
                strokeWidth={sw}
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d={`M ${mx - 2.1 * s} ${my + 1.5} C ${mx - 2.1 * s} ${my + 5.6 * s}, ${mx + 2.1 * s} ${my + 5.6 * s}, ${mx + 2.1 * s} ${my + 1.5} Z`}
                fill={cheekColor}
                stroke={ink}
                strokeWidth={1.6}
              />
            </G>
          );
        }
        return (
          <Path
            d={`M ${mx - 4.8 * s} ${my + 0.6} Q ${mx} ${my + 3.8 * s} ${mx + 4.8 * s} ${my + 0.2}`}
            stroke={ink}
            strokeWidth={sw}
            strokeLinecap="round"
            fill="none"
          />
        );
    }
  };

  const renderCheeksAndMarks = () => {
    const showBlush =
      emotion === 'pet_blush' ||
      emotion === 'ecstatic_joy' ||
      emotion === 'heal_bliss' ||
      emotion === 'grace_relief' ||
      emotion === 'victory_proud' ||
      emotion === 'powerup_hype' ||
      emotion === 'silly_blep';

    const blushOpacity = emotion === 'pet_blush' ? 0.78 : 0.48;
    const cheekY = eyeY + radius * 1.38;
    const leftCheekX = leftX - radius * 0.95;
    const rightCheekX = rightX + radius * 0.95;

    // Anchor temple micro-marks near upper-left or upper-right side of head
    const markRightX = Math.min(82, rightX + radius * 1.9);
    const markTopY = Math.max(24, eyeY - radius * 2.0);
    const markLeftX = Math.max(22, leftX - radius * 1.8);

    return (
      <G>
        {showBlush && (
          <G opacity={blushOpacity}>
            <Ellipse
              cx={leftCheekX}
              cy={cheekY}
              rx={radius * 0.95}
              ry={radius * 0.54}
              fill={cheekColor}
            />
            <Ellipse
              cx={rightCheekX}
              cy={cheekY}
              rx={radius * 0.95}
              ry={radius * 0.54}
              fill={cheekColor}
            />
            {emotion === 'pet_blush' && (
              <G stroke="#FFFFFF" strokeWidth={1.1} strokeLinecap="round" opacity={0.75}>
                <Line x1={leftCheekX - 1.3} y1={cheekY + 0.9} x2={leftCheekX - 0.3} y2={cheekY - 0.9} />
                <Line x1={leftCheekX + 0.5} y1={cheekY + 0.9} x2={leftCheekX + 1.5} y2={cheekY - 0.9} />
                <Line x1={rightCheekX - 1.3} y1={cheekY + 0.9} x2={rightCheekX - 0.3} y2={cheekY - 0.9} />
                <Line x1={rightCheekX + 0.5} y1={cheekY + 0.9} x2={rightCheekX + 1.5} y2={cheekY - 0.9} />
              </G>
            )}
          </G>
        )}

        {/* Sweat drop for Urgent Panic, Mistake Oops, and Grace Relief */}
        {(emotion === 'urgent_sweat' || emotion === 'mistake_oops' || emotion === 'grace_relief') && (
          <G>
            <Path
              d={`M ${markLeftX} ${markTopY - 3.6} C ${markLeftX} ${markTopY - 3.6}, ${markLeftX + 3.4} ${markTopY + 1.0}, ${markLeftX + 3.4} ${markTopY + 3.0} A 3.4 3.4 0 1 1 ${markLeftX - 3.4} ${markTopY + 3.0} C ${markLeftX - 3.4} ${markTopY + 1.0}, ${markLeftX} ${markTopY - 3.6}, ${markLeftX} ${markTopY - 3.6} Z`}
              fill="#38BDF8"
              stroke={ink}
              strokeWidth={1.6}
            />
            <Circle cx={markLeftX - 1.0} cy={markTopY + 2.6} r={0.95} fill="#FFFFFF" />
          </G>
        )}

        {/* Angry / Ouch comic pop-vein burst for Pain Wince & Fired Up */}
        {emotion === 'pain_wince' && (
          <Path
            d={`M ${markLeftX - 2.6} ${markTopY - 2.6} Q ${markLeftX - 0.6} ${markTopY} ${markLeftX - 2.6} ${markTopY + 2.6} M ${markLeftX + 2.6} ${markTopY - 2.6} Q ${markLeftX + 0.6} ${markTopY} ${markLeftX + 2.6} ${markTopY + 2.6} M ${markLeftX - 2.6} ${markTopY - 2.6} Q ${markLeftX} ${markTopY - 0.6} ${markLeftX + 2.6} ${markTopY - 2.6} M ${markLeftX - 2.6} ${markTopY + 2.6} Q ${markLeftX} ${markTopY + 0.6} ${markLeftX + 2.6} ${markTopY + 2.6}`}
            stroke={COLORS.impactRed}
            strokeWidth={2.0}
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Aha! Hint golden lightbulb gleam */}
        {emotion === 'aha_hint' && (
          <Sparkle4 cx={markRightX} cy={markTopY - 1.5} r={4.6} fill={COLORS.actionYellow} strokeWidth={1.3} />
        )}

        {/* Cool Shades gleam star */}
        {emotion === 'cool_shades' && (
          <Sparkle4 cx={markRightX} cy={markTopY - 1.0} r={4.2} fill="#FFFFFF" strokeWidth={1.3} />
        )}

        {/* Fired Up amber spark */}
        {emotion === 'fired_up' && (
          <Sparkle4 cx={markRightX} cy={markTopY - 1.2} r={4.2} fill={COLORS.impactOrange} strokeWidth={1.2} />
        )}

        {/* Heal Bliss emerald cross sparkle */}
        {emotion === 'heal_bliss' && (
          <G stroke={COLORS.logicTeal} strokeWidth={2.4} strokeLinecap="round">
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
              fill="#FDE68A"
              stroke={ink}
              strokeWidth={1.3}
            />
            <Line x1={leftCheekX - 1.0} y1={cheekY - 1.4} x2={leftCheekX - 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
            <Line x1={leftCheekX + 1.0} y1={cheekY - 1.4} x2={leftCheekX + 1.0} y2={cheekY + 1.4} stroke={ink} strokeWidth={0.9} />
          </G>
        )}

        {/* Dizzy KO orbiting stars */}
        {emotion === 'dizzy_ko' && (
          <G>
            <StarBurst cx={leftX - 2} cy={markTopY - 2} outer={3.4} inner={1.5} fill={COLORS.actionYellow} strokeWidth={1.1} />
            <StarBurst cx={rightX + 3} cy={markTopY - 1} outer={2.8} inner={1.2} fill={COLORS.impactOrange} strokeWidth={1.1} />
          </G>
        )}
      </G>
    );
  };

  return (
    <G transform={eyeRollTransform}>
      {renderSingleEye(leftX, false)}
      {renderSingleEye(rightX, true)}
      {renderEyebrows()}
      {renderMouth()}
      {renderCheeksAndMarks()}
    </G>
  );
};
