/**
 * Physical Card-Destruction Choreography Component for NShapes "Dopamine Max" mode.
 *
 * Rendered inside `<Ghost>` when Dopamine Max is active so every breaking card
 * undergoes a tactile, comic-inked, papercraft destruction tailored to the firing
 * weapon's `CardDestructionStyle` (16 unmistakable physical choreographies).
 *
 * Strict Guardrails:
 *  - Pure GPU-composited `transform` and `opacity` inside all `useAnimatedStyle` worklets.
 *  - Zero heap allocations (`...`, `new`, `.map`/`.filter`/`.slice`) inside worklets.
 *  - Every `useSharedValue` animation paired with `cancelAnimation(...)` cleanup.
 *  - Timings strictly clamped within `FX_BUDGET.ghostBreakMs` and scaled by `fxMs(...)`.
 *  - Under `reduced`, plays a crisp opacity crossfade only with zero spatial motion.
 *  - `pointerEvents="none"` on every breaking layer so newly dealt cards underneath stay tappable.
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Svg, Circle, G, Line, Path, Polygon, Rect as SvgRect } from 'react-native-svg';
import Card from '@/components/Card';
import type { IconName } from '@/components/Icon';
import type { Card as CardType } from '@/types';
import { RADIUS } from '@/utils/colors';
import { ACCESSIBLE, EASE } from '@/utils/motion';
import { fxMs } from '../clock';
import { FX_BUDGET } from '../script';
import type { Rect } from '../types';
import {
  clampDestructionMs,
  DESTRUCTION_STYLE_SPECS,
  type CardDestructionStyle,
  type DestructionOverlayKind,
  type DestructionStyleSpec,
} from './destructionStyles';
import { WeaponIconStamp } from './WeaponIconStamp';

const DEFAULT_INK = '#161412';
const WHITE_HOT = '#FFFDF5';
const noop = () => {};

/**
 * Normalized share of `DopamineCardDestruction` spent in Act 1 anticipation tremble
 * while `<WeaponIconStamp>` pops in & holds clearly on the card before transforming
 * into the physical break & particle explosion across `0.34..1.0`.
 */
export const ICON_STAMP_BREAK_SHIFT_T = 0.34;
/** Target duration (ms) of the embedded Act 1 `<WeaponIconStamp>` inside card destruction. */
export const CARD_ICON_STAMP_MS = 85;

export interface DopamineCardDestructionProps {
  rect: Rect;
  card: CardType;
  styleKind: CardDestructionStyle;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor?: string;
  /** Optional weapon icon stamped over the card in Act 1 before physical destruction erupts. */
  icon?: IconName;
  ms: number;
  broken: boolean;
  reduced?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Zero-Allocation Pure Scalar Worklet Math                                   */
/* -------------------------------------------------------------------------- */

const clamp01 = (v: number): number => {
  'worklet';
  return v < 0 ? 0 : v > 1 ? 1 : v;
};

const lerp = (a: number, b: number, u: number): number => {
  'worklet';
  return a + (b - a) * u;
};

const ramp = (t: number, start: number, end: number): number => {
  'worklet';
  if (end <= start) return t >= end ? 1 : 0;
  return clamp01((t - start) / (end - start));
};

const easeOutCubic = (u: number): number => {
  'worklet';
  const inv = 1 - clamp01(u);
  return 1 - inv * inv * inv;
};

const easeInCubic = (u: number): number => {
  'worklet';
  const c = clamp01(u);
  return c * c * c;
};

const easeOutBack = (u: number): number => {
  'worklet';
  const c = clamp01(u) - 1;
  const s = 1.70158;
  return 1 + c * c * ((s + 1) * c + s);
};

/**
 * Maps raw destruction progress `raw ∈ [0..1]` into shifted Act 2 break progress
 * `t ∈ [0..1]` so Act 1 (`0..shiftStartT`) holds intact while `<WeaponIconStamp>`
 * stamps onto the card, then Act 2 violently breaks across `shiftStartT..1.0`.
 */
export const mapBreakProgress = (raw: number, shiftStartT: number): number => {
  'worklet';
  if (shiftStartT <= 0) return clamp01(raw);
  if (raw <= shiftStartT) return 0;
  return clamp01((raw - shiftStartT) / (1 - shiftStartT));
};

export const evalAnticipationTrembleX = (raw: number, shiftStartT: number): number => {
  'worklet';
  if (shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT) return 0;
  const u = raw / shiftStartT;
  return Math.sin(u * Math.PI * 4) * 3.2 * (1 - 0.15 * u);
};

export const evalAnticipationTrembleY = (raw: number, shiftStartT: number): number => {
  'worklet';
  if (shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT) return 0;
  const u = raw / shiftStartT;
  return Math.sin(u * Math.PI * 2) * 1.4;
};

export const evalAnticipationScaleX = (raw: number, shiftStartT: number): number => {
  'worklet';
  if (shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT) return 1;
  const u = raw / shiftStartT;
  return 1 + 0.045 * Math.sin(u * Math.PI);
};

export const evalAnticipationScaleY = (raw: number, shiftStartT: number): number => {
  'worklet';
  if (shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT) return 1;
  const u = raw / shiftStartT;
  return 1 - 0.035 * Math.sin(u * Math.PI);
};

export const evalAnticipationRotateDeg = (raw: number, shiftStartT: number): number => {
  'worklet';
  if (shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT) return 0;
  const u = raw / shiftStartT;
  return Math.sin(u * Math.PI * 4) * 2.4;
};

/* -------------------------------------------------------------------------- */
/* Bespoke Comic-Inked SVG Impact Overlays (All 16 Distinct Signatures)       */
/* -------------------------------------------------------------------------- */

interface OverlaySvgProps {
  overlay: DestructionOverlayKind;
  width: number;
  height: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}

const DestructionOverlaySvg: React.FC<OverlaySvgProps> = ({
  overlay,
  width,
  height,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  switch (overlay) {
    case 'slash-line':
      // Razor diagonal anime katana slash aligned with cutAngleDeg = -38° (bottom-left -> top-right)
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Polygon
            points="4,114 58,64 116,26 62,76"
            fill={inkColor}
            stroke={inkColor}
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <Line x1="6" y1="112" x2="114" y2="28" stroke={primaryColor} strokeWidth="7.5" strokeLinecap="round" />
          <Line x1="8" y1="110" x2="112" y2="30" stroke={WHITE_HOT} strokeWidth="3.5" strokeLinecap="round" />
          {/* Midpoint anime impact glint cross */}
          <Polygon
            points="60,46 64,65 82,70 64,75 60,94 56,75 38,70 56,65"
            fill={WHITE_HOT}
            stroke={inkColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </Svg>
      );

    case 'blast-fracture':
      // Jagged radial fracture web + high-contrast 10-point charcoal-ink blast flash
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          {/* Jagged fracture lines radiating to all 4 edges */}
          <Path d="M60 70 L54 44 L63 24 L59 4" fill="none" stroke={inkColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M60 70 L66 96 L56 116 L61 136" fill="none" stroke={inkColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M60 70 L36 65 L18 75 L4 69" fill="none" stroke={inkColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M60 70 L84 74 L102 64 L116 71" fill="none" stroke={inkColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M60 70 L32 38 L16 20 M60 70 L88 102 L106 122" fill="none" stroke={inkColor} strokeWidth="3" strokeLinecap="round" />
          {/* Hot blast flash star */}
          <Polygon
            points="60,26 68,52 94,44 76,66 100,80 73,82 78,112 60,88 42,112 47,82 20,80 44,66 26,44 52,52"
            fill={primaryColor}
            stroke={inkColor}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <Polygon
            points="60,44 65,61 82,58 70,70 80,84 64,78 60,96 56,78 40,84 50,70 38,58 55,61"
            fill={coreColor}
          />
          <Circle cx="60" cy="70" r="8" fill={WHITE_HOT} />
        </Svg>
      );

    case 'laser-seam':
      // Blazing chromatic RGB horizontal laser seam (cyan / white-hot / magenta)
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Line x1="0" y1="62" x2="120" y2="62" stroke="#22D3EE" strokeWidth="6" opacity={0.9} />
          <Line x1="0" y1="78" x2="120" y2="78" stroke="#F472B6" strokeWidth="6" opacity={0.9} />
          <Line x1="0" y1="70" x2="120" y2="70" stroke={inkColor} strokeWidth="11" />
          <Line x1="0" y1="70" x2="120" y2="70" stroke={primaryColor} strokeWidth="6.5" />
          <Line x1="0" y1="70" x2="120" y2="70" stroke={WHITE_HOT} strokeWidth="3.2" />
          <Polygon
            points="60,42 67,64 98,70 67,76 60,98 53,76 22,70 53,64"
            fill={WHITE_HOT}
            stroke={inkColor}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        </Svg>
      );

    case 'flame-char':
      // Rising 3-layer comic-inked SVG flame silhouette + scorching ember flecks
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Path
            d="M60 12 C80 34 102 58 96 90 C92 114 76 128 60 128 C38 128 20 110 22 82 C24 60 40 48 40 30 C49 38 54 24 60 12 Z"
            fill={primaryColor}
            stroke={inkColor}
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <Path
            d="M62 40 C75 56 84 74 79 96 C75 110 67 118 59 118 C46 118 36 106 38 88 C40 72 52 58 62 40 Z"
            fill={secondaryColor}
            stroke={inkColor}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <Path
            d="M60 72 C68 82 71 94 66 106 C63 111 56 111 52 106 C47 97 50 84 60 72 Z"
            fill={coreColor}
          />
          <Circle cx="26" cy="36" r="4.5" fill={secondaryColor} stroke={inkColor} strokeWidth="2" />
          <Circle cx="96" cy="28" r="3.8" fill={coreColor} stroke={inkColor} strokeWidth="2" />
          <Circle cx="88" cy="18" r="2.6" fill={WHITE_HOT} />
        </Svg>
      );

    case 'bumper-ring':
      // High-voltage arcade neon vector bumper ring + angled ricochet chevrons
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Circle cx="60" cy="70" r="46" fill="none" stroke={inkColor} strokeWidth="9" />
          <Circle cx="60" cy="70" r="46" fill="none" stroke={primaryColor} strokeWidth="4.5" />
          <Circle cx="60" cy="70" r="34" fill="none" stroke={inkColor} strokeWidth="6" />
          <Circle cx="60" cy="70" r="34" fill="none" stroke={secondaryColor} strokeWidth="3" />
          {/* Ricochet directional impulse chevrons */}
          <Path d="M72 34 L98 22 L92 48" fill="none" stroke={inkColor} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M72 34 L98 22 L92 48" fill="none" stroke={WHITE_HOT} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <Polygon points="60,54 66,66 78,70 66,74 60,86 54,74 42,70 54,66" fill={coreColor} stroke={inkColor} strokeWidth="2.5" />
        </Svg>
      );

    case 'frost-hex':
      // Crisp white-cyan hexagonal ice crack web + crystalline sparkles
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          {/* Outer hexagonal ice lattice */}
          <Polygon
            points="60,26 94,48 94,92 60,114 26,92 26,48"
            fill="rgba(224, 242, 254, 0.34)"
            stroke={inkColor}
            strokeWidth="5.5"
            strokeLinejoin="round"
          />
          <Polygon
            points="60,26 94,48 94,92 60,114 26,92 26,48"
            fill="none"
            stroke={WHITE_HOT}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Inner facet hexagon */}
          <Polygon
            points="60,46 78,58 78,82 60,94 42,82 42,58"
            fill="none"
            stroke={secondaryColor}
            strokeWidth="3"
          />
          {/* 6 crystalline fracture spokes */}
          <Line x1="60" y1="6" x2="60" y2="134" stroke={inkColor} strokeWidth="4.2" strokeLinecap="round" />
          <Line x1="60" y1="6" x2="60" y2="134" stroke={WHITE_HOT} strokeWidth="2" strokeLinecap="round" />
          <Line x1="12" y1="40" x2="108" y2="100" stroke={inkColor} strokeWidth="4.2" strokeLinecap="round" />
          <Line x1="12" y1="40" x2="108" y2="100" stroke={WHITE_HOT} strokeWidth="2" strokeLinecap="round" />
          <Line x1="108" y1="40" x2="12" y2="100" stroke={inkColor} strokeWidth="4.2" strokeLinecap="round" />
          <Line x1="108" y1="40" x2="12" y2="100" stroke={WHITE_HOT} strokeWidth="2" strokeLinecap="round" />
          {/* Crystalline 4-point sparkles */}
          <Polygon points="24,22 27,29 34,32 27,35 24,42 21,35 14,32 21,29" fill={WHITE_HOT} stroke={primaryColor} strokeWidth="1.5" />
          <Polygon points="96,98 99,105 106,108 99,111 96,118 93,111 86,108 93,105" fill={WHITE_HOT} stroke={primaryColor} strokeWidth="1.5" />
        </Svg>
      );

    case 'confetti-pop':
      // Candy-colored festive piñata pop flash + streamer confetti bursts
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Polygon
            points="60,18 70,48 102,38 80,64 110,76 78,84 92,116 60,94 28,116 42,84 10,76 40,64 18,38 50,48"
            fill={primaryColor}
            stroke={inkColor}
            strokeWidth="3.8"
            strokeLinejoin="round"
          />
          <Polygon
            points="60,36 67,58 90,56 72,72 82,94 60,82 38,94 48,72 30,56 53,58"
            fill={secondaryColor}
            stroke={inkColor}
            strokeWidth="2.2"
          />
          {/* Candy confetti tiles */}
          <SvgRect x="14" y="20" width="12" height="7" rx="2" fill="#38BDF8" stroke={inkColor} strokeWidth="2" transform="rotate(-24 20 23)" />
          <SvgRect x="94" y="22" width="12" height="7" rx="2" fill="#FACC15" stroke={inkColor} strokeWidth="2" transform="rotate(28 100 25)" />
          <SvgRect x="12" y="106" width="12" height="7" rx="2" fill="#4ADE80" stroke={inkColor} strokeWidth="2" transform="rotate(20 18 110)" />
          <SvgRect x="94" y="104" width="12" height="7" rx="2" fill="#F472B6" stroke={inkColor} strokeWidth="2" transform="rotate(-30 100 108)" />
          <Circle cx="60" cy="70" r="8" fill={WHITE_HOT} />
        </Svg>
      );

    case 'x-chains':
      // Inked metallic diagonal X-chains clamping tightly across the card
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          {/* Diagonal chain A (top-left -> bottom-right) */}
          <G transform="rotate(48 60 70)">
            <SvgRect x="-8" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="-8" y="61" width="28" height="18" rx="9" fill="none" stroke="#CBD5E1" strokeWidth="3.5" />
            <SvgRect x="18" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="18" y="61" width="28" height="18" rx="9" fill="none" stroke={primaryColor} strokeWidth="3.5" />
            <SvgRect x="46" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="46" y="61" width="28" height="18" rx="9" fill="none" stroke="#CBD5E1" strokeWidth="3.5" />
            <SvgRect x="74" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="74" y="61" width="28" height="18" rx="9" fill="none" stroke={primaryColor} strokeWidth="3.5" />
            <SvgRect x="100" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="100" y="61" width="28" height="18" rx="9" fill="none" stroke="#CBD5E1" strokeWidth="3.5" />
          </G>
          {/* Diagonal chain B (top-right -> bottom-left) */}
          <G transform="rotate(-48 60 70)">
            <SvgRect x="-8" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="-8" y="61" width="28" height="18" rx="9" fill="none" stroke={primaryColor} strokeWidth="3.5" />
            <SvgRect x="18" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="18" y="61" width="28" height="18" rx="9" fill="none" stroke="#CBD5E1" strokeWidth="3.5" />
            <SvgRect x="46" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="46" y="61" width="28" height="18" rx="9" fill="none" stroke={primaryColor} strokeWidth="3.5" />
            <SvgRect x="74" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="74" y="61" width="28" height="18" rx="9" fill="none" stroke="#CBD5E1" strokeWidth="3.5" />
            <SvgRect x="100" y="61" width="28" height="18" rx="9" fill="none" stroke={inkColor} strokeWidth="8" />
            <SvgRect x="100" y="61" width="28" height="18" rx="9" fill="none" stroke={primaryColor} strokeWidth="3.5" />
          </G>
          {/* Clamp impact weld spark */}
          <Polygon points="60,52 64,66 78,70 64,74 60,88 56,74 42,70 56,66" fill={WHITE_HOT} stroke={inkColor} strokeWidth="2.5" />
        </Svg>
      );

    case 'dipole-brackets':
      // Red/Blue N-S magnetic brackets pulling inward + electric white singularity snap
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          {/* Left Red North Bracket `[` */}
          <Path d="M40 24 L16 24 L16 116 L40 116" fill="none" stroke={inkColor} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M40 24 L16 24 L16 116 L40 116" fill="none" stroke="#EF4444" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          {/* Right Blue South Bracket `]` */}
          <Path d="M80 24 L104 24 L104 116 L80 116" fill="none" stroke={inkColor} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M80 24 L104 24 L104 116 L80 116" fill="none" stroke="#2563EB" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          {/* Curved dipole flux field lines */}
          <Path d="M26 48 Q60 28 94 48" fill="none" stroke={WHITE_HOT} strokeWidth="2.8" strokeDasharray="6 4" />
          <Path d="M26 92 Q60 112 94 92" fill="none" stroke={WHITE_HOT} strokeWidth="2.8" strokeDasharray="6 4" />
          {/* Central electric white singularity snap */}
          <Polygon
            points="60,42 66,64 88,70 66,76 60,98 54,76 32,70 54,64"
            fill={WHITE_HOT}
            stroke={inkColor}
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </Svg>
      );

    case 'mirror-seam':
      // Vertical silvered mirror seam + holographic diagonal sheen
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          {/* Diagonal holographic sheen ribbons */}
          <Polygon points="14,18 36,18 18,122 4,122" fill="#E0F2FE" opacity={0.45} />
          <Polygon points="92,18 110,18 96,122 78,122" fill="#F3E8FF" opacity={0.45} />
          {/* Vertical silvered seam */}
          <Line x1="60" y1="4" x2="60" y2="136" stroke={inkColor} strokeWidth="10" strokeLinecap="round" />
          <Line x1="60" y1="4" x2="60" y2="136" stroke="#CBD5E1" strokeWidth="5.5" strokeLinecap="round" />
          <Line x1="60" y1="6" x2="60" y2="134" stroke={WHITE_HOT} strokeWidth="2.4" strokeLinecap="round" />
          {/* Subtle glass fracture ticks along seam */}
          <Path d="M60 44 L44 34 M60 72 L78 62 M60 98 L46 108" fill="none" stroke={inkColor} strokeWidth="3.5" strokeLinecap="round" />
          <Path d="M60 44 L44 34 M60 72 L78 62 M60 98 L46 108" fill="none" stroke={WHITE_HOT} strokeWidth="1.6" strokeLinecap="round" />
          <Polygon points="60,54 64,66 76,70 64,74 60,86 56,74 44,70 56,66" fill={WHITE_HOT} stroke={inkColor} strokeWidth="2.2" />
        </Svg>
      );

    case 'occult-seal':
      // Deep crimson-violet swirling occult hex seal + vortex spiral arms
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Circle cx="60" cy="70" r="46" fill="rgba(22, 20, 18, 0.35)" stroke={inkColor} strokeWidth="7" />
          <Circle cx="60" cy="70" r="46" fill="none" stroke={secondaryColor} strokeWidth="3.2" />
          {/* Inscribed occult 6-point hexagram */}
          <Polygon points="60,26 96,90 24,90" fill="none" stroke={inkColor} strokeWidth="5.5" strokeLinejoin="round" />
          <Polygon points="60,26 96,90 24,90" fill="none" stroke={primaryColor} strokeWidth="2.5" strokeLinejoin="round" />
          <Polygon points="60,114 96,50 24,50" fill="none" stroke={inkColor} strokeWidth="5.5" strokeLinejoin="round" />
          <Polygon points="60,114 96,50 24,50" fill="none" stroke={primaryColor} strokeWidth="2.5" strokeLinejoin="round" />
          {/* Swirling vortex center eye */}
          <Circle cx="60" cy="70" r="14" fill={inkColor} stroke={coreColor} strokeWidth="3" />
          <Circle cx="60" cy="70" r="5" fill={WHITE_HOT} />
        </Svg>
      );

    case 'gold-coin':
      // Gleaming comic-inked 3D golden coin medallion
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Circle cx="60" cy="70" r="46" fill="#D97706" stroke={inkColor} strokeWidth="6" />
          <Circle cx="60" cy="70" r="39" fill="#F5B800" stroke="#92400E" strokeWidth="3" />
          <Circle cx="60" cy="70" r="30" fill="#FFE033" stroke="#B45309" strokeWidth="2.5" />
          {/* Embossed star emblem */}
          <Polygon
            points="60,46 66,62 84,64 70,74 75,92 60,82 45,92 50,74 36,64 54,62"
            fill="#F59E0B"
            stroke="#92400E"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Specular metallic glare slashes */}
          <Line x1="34" y1="42" x2="48" y2="28" stroke={WHITE_HOT} strokeWidth="5" strokeLinecap="round" />
          <Line x1="42" y1="50" x2="54" y2="38" stroke={WHITE_HOT} strokeWidth="2.5" strokeLinecap="round" opacity={0.85} />
        </Svg>
      );

    case 'clock-dial':
      // Translucent cyan clock-hand SVG dial with tick marks & counter-clockwise rewind arrow
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Circle cx="60" cy="70" r="44" fill="rgba(56, 189, 248, 0.24)" stroke={inkColor} strokeWidth="7" />
          <Circle cx="60" cy="70" r="44" fill="none" stroke={primaryColor} strokeWidth="3.5" />
          {/* 8 crisp radial clock ticks */}
          <Line x1="60" y1="30" x2="60" y2="38" stroke={inkColor} strokeWidth="4" strokeLinecap="round" />
          <Line x1="60" y1="102" x2="60" y2="110" stroke={inkColor} strokeWidth="4" strokeLinecap="round" />
          <Line x1="20" y1="70" x2="28" y2="70" stroke={inkColor} strokeWidth="4" strokeLinecap="round" />
          <Line x1="92" y1="70" x2="100" y2="70" stroke={inkColor} strokeWidth="4" strokeLinecap="round" />
          <Line x1="33" y1="43" x2="39" y2="49" stroke={secondaryColor} strokeWidth="3" strokeLinecap="round" />
          <Line x1="87" y1="43" x2="81" y2="49" stroke={secondaryColor} strokeWidth="3" strokeLinecap="round" />
          <Line x1="33" y1="97" x2="39" y2="91" stroke={secondaryColor} strokeWidth="3" strokeLinecap="round" />
          <Line x1="87" y1="97" x2="81" y2="91" stroke={secondaryColor} strokeWidth="3" strokeLinecap="round" />
          {/* Sweeping clock hands */}
          <Line x1="60" y1="70" x2="60" y2="40" stroke={inkColor} strokeWidth="6.5" strokeLinecap="round" />
          <Line x1="60" y1="70" x2="60" y2="40" stroke={WHITE_HOT} strokeWidth="2.8" strokeLinecap="round" />
          <Line x1="60" y1="70" x2="38" y2="58" stroke={inkColor} strokeWidth="6" strokeLinecap="round" />
          <Line x1="60" y1="70" x2="38" y2="58" stroke={secondaryColor} strokeWidth="2.6" strokeLinecap="round" />
          <Circle cx="60" cy="70" r="5.5" fill={WHITE_HOT} stroke={inkColor} strokeWidth="2.5" />
        </Svg>
      );

    case 'echo-rings':
      // Concentric neon reverberation pulse rings
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Circle cx="60" cy="70" r="46" fill="none" stroke={inkColor} strokeWidth="6.5" opacity={0.7} />
          <Circle cx="60" cy="70" r="46" fill="none" stroke={secondaryColor} strokeWidth="3.2" />
          <Circle cx="60" cy="70" r="30" fill="none" stroke={inkColor} strokeWidth="6.5" />
          <Circle cx="60" cy="70" r="30" fill="none" stroke={primaryColor} strokeWidth="3.5" />
          <Circle cx="60" cy="70" r="12" fill={WHITE_HOT} stroke={inkColor} strokeWidth="3" />
        </Svg>
      );

    case 'bass-ring':
      // Concentric golden shock ring + comic bass-drop sub-woofer impact ticks
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Circle cx="60" cy="70" r="48" fill="none" stroke={inkColor} strokeWidth="9" />
          <Circle cx="60" cy="70" r="48" fill="none" stroke={primaryColor} strokeWidth="4.8" />
          <Circle cx="60" cy="70" r="32" fill="none" stroke={inkColor} strokeWidth="7" />
          <Circle cx="60" cy="70" r="32" fill="none" stroke={secondaryColor} strokeWidth="3.5" />
          {/* 8 bold comic bass impact ticks */}
          <Line x1="60" y1="6" x2="60" y2="18" stroke={inkColor} strokeWidth="5.5" strokeLinecap="round" />
          <Line x1="60" y1="122" x2="60" y2="134" stroke={inkColor} strokeWidth="5.5" strokeLinecap="round" />
          <Line x1="4" y1="70" x2="14" y2="70" stroke={inkColor} strokeWidth="5.5" strokeLinecap="round" />
          <Line x1="106" y1="70" x2="116" y2="70" stroke={inkColor} strokeWidth="5.5" strokeLinecap="round" />
          <Line x1="60" y1="7" x2="60" y2="17" stroke={coreColor} strokeWidth="2.6" strokeLinecap="round" />
          <Line x1="60" y1="123" x2="60" y2="133" stroke={coreColor} strokeWidth="2.6" strokeLinecap="round" />
          <Line x1="5" y1="70" x2="13" y2="70" stroke={coreColor} strokeWidth="2.6" strokeLinecap="round" />
          <Line x1="107" y1="70" x2="115" y2="70" stroke={coreColor} strokeWidth="2.6" strokeLinecap="round" />
        </Svg>
      );

    case 'petal-halo':
    default:
      // Radiant comic-inked 4-petal botanical halo unfurling around the card
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          {/* Top petal */}
          <Path d="M60 66 C42 46 42 18 60 6 C78 18 78 46 60 66 Z" fill={primaryColor} stroke={inkColor} strokeWidth="4" strokeLinejoin="round" />
          {/* Bottom petal */}
          <Path d="M60 74 C42 94 42 122 60 134 C78 122 78 94 60 74 Z" fill={primaryColor} stroke={inkColor} strokeWidth="4" strokeLinejoin="round" />
          {/* Left petal */}
          <Path d="M56 70 C38 52 16 52 6 70 C16 88 38 88 56 70 Z" fill={secondaryColor} stroke={inkColor} strokeWidth="4" strokeLinejoin="round" />
          {/* Right petal */}
          <Path d="M64 70 C82 52 104 52 114 70 C104 88 82 88 64 70 Z" fill={secondaryColor} stroke={inkColor} strokeWidth="4" strokeLinejoin="round" />
          {/* Luminous center blossom core */}
          <Circle cx="60" cy="70" r="14" fill={coreColor} stroke={inkColor} strokeWidth="3.5" />
          <Circle cx="60" cy="70" r="6" fill={WHITE_HOT} />
        </Svg>
      );
  }
};

/* -------------------------------------------------------------------------- */
/* Mode 0: Reduced-Motion Crisp Opacity Crossfade (Zero Spatial Movement)     */
/* -------------------------------------------------------------------------- */

const ReducedDestruction: React.FC<{
  p: SharedValue<number>;
  ghostCard: CardType;
  w: number;
  h: number;
  flashColor: string;
}> = ({ p, ghostCard, w, h, flashColor }) => {
  const cardStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = t <= 0.55 ? lerp(1, 0.84, ramp(t, 0, 0.55)) : lerp(0.84, 0, ramp(t, 0.55, 1));
    return { opacity };
  });

  const tintStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = t <= 0.35 ? lerp(0, 0.45, ramp(t, 0, 0.35)) : lerp(0.45, 0, ramp(t, 0.35, 1));
    return { opacity };
  });

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, { width: w, height: h }, cardStyle]}>
        <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[st.absFill, st.cardTint, { backgroundColor: flashColor }, tintStyle]}
      />
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* Mode 1: Split-Halves (`slice-diagonal`, `pinata-confetti`, `mirror-fracture`) */
/* -------------------------------------------------------------------------- */

const SplitHalvesDestruction: React.FC<{
  p: SharedValue<number>;
  shiftStartT: number;
  spec: DestructionStyleSpec;
  ghostCard: CardType;
  w: number;
  h: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}> = ({ p, shiftStartT, spec, ghostCard, w, h, primaryColor, secondaryColor, coreColor, inkColor }) => {
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.ceil(Math.hypot(w, h) / 2) + 4;
  const box = radius * 2;
  const cutAngle = spec.cutAngleDeg;
  const isPinata = spec.id === 'pinata-confetti';
  const isMirror = spec.id === 'mirror-fracture';

  // Scalar captures so worklets never read objects or allocate arrays
  const splitStart = spec.timings.splitStartT;
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const spreadX = spec.motion.pieceSpreadX;
  const spreadY = spec.motion.pieceSpreadY;
  const pieceRot = spec.motion.pieceRotateDeg;
  const antSx = spec.motion.anticipationScaleX;
  const antSy = spec.motion.anticipationScaleY;
  const endSx = spec.motion.endScaleX;
  const endSy = spec.motion.endScaleY;
  const ovStart = spec.motion.overlayStartScale;
  const ovEnd = spec.motion.overlayEndScale;
  const ovRot = spec.motion.overlayRotateDeg;
  // For angle=90° (clockwise), local top half (y∈[0,R]) maps to screen RIGHT (+X);
  // for angle=-38° and 0°, local top half maps to screen UPPER-LEFT / TOP (-X, -Y).
  const halfASignX = isMirror ? 1 : -1;
  const halfASignY = -1;

  const halfAStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    if (isPinata && t < splitStart) {
      // Disney balloon squash-inflate anticipation before splitting!
      const u = easeOutCubic(ramp(t, 0, splitStart));
      return {
        opacity,
        transform: [
          { translateX: 0 },
          { translateY: 0 },
          { scaleX: lerp(1, antSx, u) },
          { scaleY: lerp(1, antSy, u) },
          { rotate: `${lerp(0, -4, u)}deg` },
        ],
      };
    }
    const moveU = easeOutCubic(ramp(t, splitStart, 1));
    const sx = isPinata ? lerp(antSx, endSx, moveU) : lerp(1, endSx, moveU);
    const sy = isPinata ? lerp(antSy, endSy, moveU) : lerp(1, endSy, moveU);
    const rot = isPinata ? lerp(-4, halfASignX * pieceRot, moveU) : halfASignX * pieceRot * moveU;
    return {
      opacity,
      transform: [
        { translateX: halfASignX * spreadX * moveU },
        { translateY: halfASignY * spreadY * moveU },
        { scaleX: sx },
        { scaleY: sy },
        { rotate: `${rot}deg` },
      ],
    };
  });

  const halfBStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    if (isPinata && t < splitStart) {
      const u = easeOutCubic(ramp(t, 0, splitStart));
      return {
        opacity,
        transform: [
          { translateX: 0 },
          { translateY: 0 },
          { scaleX: lerp(1, antSx, u) },
          { scaleY: lerp(1, antSy, u) },
          { rotate: `${lerp(0, -4, u)}deg` },
        ],
      };
    }
    const moveU = easeOutCubic(ramp(t, splitStart, 1));
    const sx = isPinata ? lerp(antSx, endSx, moveU) : lerp(1, endSx, moveU);
    const sy = isPinata ? lerp(antSy, endSy, moveU) : lerp(1, endSy, moveU);
    const rot = isPinata ? lerp(-4, -halfASignX * pieceRot, moveU) : -halfASignX * pieceRot * moveU;
    return {
      opacity,
      transform: [
        { translateX: -halfASignX * spreadX * moveU },
        { translateY: -halfASignY * spreadY * moveU },
        { scaleX: sx },
        { scaleY: sy },
        { rotate: `${rot}deg` },
      ],
    };
  });

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ scale: ovStart }],
      };
    }
    if (isPinata) {
      // Candy burst pops at the exact end of balloon swell
      const popU = easeOutBack(ramp(t, splitStart - 0.04, 0.72));
      const opacity =
        t < splitStart - 0.04
          ? 0
          : t <= overlayFade
            ? lerp(0.95, 1, ramp(t, splitStart - 0.04, overlayFade))
            : lerp(1, 0, ramp(t, overlayFade, 1));
      return {
        opacity,
        transform: [
          { scale: lerp(ovStart, ovEnd, popU) },
          { rotate: `${ovRot * ramp(t, splitStart, 1)}deg` },
        ],
      };
    }
    // Frame-1 white-hot slash / silver mirror seam burns across impact freeze then fades
    const opacity = t <= overlayFade ? 1 : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 0.92)));
    const scaleU = easeOutCubic(ramp(t, 0, 0.55));
    return {
      opacity,
      transform: [{ scale: lerp(ovStart, ovEnd, scaleU) }],
    };
  });

  const seamOuterStyle = {
    position: 'absolute' as const,
    left: cx - radius,
    top: cy - radius,
    width: box,
    height: box,
    transform: [{ rotate: `${cutAngle}deg` }],
  };
  const counterRotStyle = {
    position: 'absolute' as const,
    left: 0,
    width: box,
    height: box,
    transform: [{ rotate: `${-cutAngle}deg` }],
  };
  const innerCardStyle = {
    position: 'absolute' as const,
    left: radius - cx,
    top: radius - cy,
    width: w,
    height: h,
  };

  return (
    <>
      {/* Half A (Upper-Left for diagonal, Top for piñata, Right curtain for mirror) */}
      <Animated.View pointerEvents="none" style={[st.absFill, halfAStyle]}>
        <View pointerEvents="none" style={seamOuterStyle}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: box, height: radius, overflow: 'hidden' }}>
            <View pointerEvents="none" style={[counterRotStyle, { top: 0 }]}>
              <View pointerEvents="none" style={innerCardStyle}>
                <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
              </View>
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Half B (Lower-Right for diagonal, Bottom for piñata, Left curtain for mirror) */}
      <Animated.View pointerEvents="none" style={[st.absFill, halfBStyle]}>
        <View pointerEvents="none" style={seamOuterStyle}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: radius, width: box, height: radius, overflow: 'hidden' }}>
            <View pointerEvents="none" style={[counterRotStyle, { top: -radius }]}>
              <View pointerEvents="none" style={innerCardStyle}>
                <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
              </View>
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Signature slash / mirror seam / candy confetti pop */}
      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.32, height: h * 1.24, left: -w * 0.16, top: -h * 0.12 }, overlayStyle]}>
        <DestructionOverlaySvg
          overlay={spec.overlay}
          width={w * 1.32}
          height={h * 1.24}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          coreColor={coreColor}
          inkColor={inkColor}
        />
      </Animated.View>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* Mode 2: Quad-Shatter (`shatter-blast`, `frost-shatter`)                    */
/* -------------------------------------------------------------------------- */

const QuadShatterDestruction: React.FC<{
  p: SharedValue<number>;
  shiftStartT: number;
  spec: DestructionStyleSpec;
  ghostCard: CardType;
  w: number;
  h: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}> = ({ p, shiftStartT, spec, ghostCard, w, h, primaryColor, secondaryColor, coreColor, inkColor }) => {
  const hw = w / 2;
  const hh = h / 2;
  const splitStart = spec.timings.splitStartT;
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const antS = spec.motion.anticipationScaleX;
  const endS = spec.motion.endScaleX;
  const [dx0, dx1, dx2, dx3] = spec.motion.quadDx;
  const [dy0, dy1, dy2, dy3] = spec.motion.quadDy;
  const [r0, r1, r2, r3] = spec.motion.quadRot;
  const ovStart = spec.motion.overlayStartScale;
  const ovEnd = spec.motion.overlayEndScale;
  const ovRot = spec.motion.overlayRotateDeg;
  const isFrost = spec.id === 'frost-shatter';

  const q0Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? lerp(1, antS, ramp(t, 0, splitStart)) : lerp(antS, endS, u);
    return {
      opacity,
      transform: [{ translateX: dx0 * u }, { translateY: dy0 * u }, { scale }, { rotate: `${r0 * u}deg` }],
    };
  });

  const q1Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? lerp(1, antS, ramp(t, 0, splitStart)) : lerp(antS, endS, u);
    return {
      opacity,
      transform: [{ translateX: dx1 * u }, { translateY: dy1 * u }, { scale }, { rotate: `${r1 * u}deg` }],
    };
  });

  const q2Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? lerp(1, antS, ramp(t, 0, splitStart)) : lerp(antS, endS, u);
    return {
      opacity,
      transform: [{ translateX: dx2 * u }, { translateY: dy2 * u }, { scale }, { rotate: `${r2 * u}deg` }],
    };
  });

  const q3Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? lerp(1, antS, ramp(t, 0, splitStart)) : lerp(antS, endS, u);
    return {
      opacity,
      transform: [{ translateX: dx3 * u }, { translateY: dy3 * u }, { scale }, { rotate: `${r3 * u}deg` }],
    };
  });

  const tintActiveStyle = useAnimatedStyle(() => ({
    opacity: shiftStartT > 0 && p.value <= shiftStartT ? 0 : 1,
  }));

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ scale: ovStart }, { rotate: '0deg' }],
      };
    }
    const u = easeOutCubic(ramp(t, 0, 0.72));
    const opacity = t <= overlayFade ? 1 : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 0.96)));
    return {
      opacity,
      transform: [{ scale: lerp(ovStart, ovEnd, u) }, { rotate: `${ovRot * u}deg` }],
    };
  });

  const shardTint = isFrost ? 'rgba(224, 242, 254, 0.28)' : 'rgba(255, 224, 51, 0.18)';
  const shardBorder = isFrost ? '#38BDF8' : inkColor;

  return (
    <>
      {/* TL Quadrant */}
      <Animated.View
        pointerEvents="none"
        style={[st.quadClip, { left: 0, top: 0, width: hw, height: hh, borderColor: shardBorder }, q0Style]}
      >
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>
          <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
        </View>
        <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: shardTint }, tintActiveStyle]} />
      </Animated.View>

      {/* TR Quadrant */}
      <Animated.View
        pointerEvents="none"
        style={[st.quadClip, { left: hw, top: 0, width: w - hw, height: hh, borderColor: shardBorder }, q1Style]}
      >
        <View pointerEvents="none" style={{ position: 'absolute', left: -hw, top: 0, width: w, height: h }}>
          <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
        </View>
        <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: shardTint }, tintActiveStyle]} />
      </Animated.View>

      {/* BL Quadrant */}
      <Animated.View
        pointerEvents="none"
        style={[st.quadClip, { left: 0, top: hh, width: hw, height: h - hh, borderColor: shardBorder }, q2Style]}
      >
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -hh, width: w, height: h }}>
          <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
        </View>
        <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: shardTint }, tintActiveStyle]} />
      </Animated.View>

      {/* BR Quadrant */}
      <Animated.View
        pointerEvents="none"
        style={[st.quadClip, { left: hw, top: hh, width: w - hw, height: h - hh, borderColor: shardBorder }, q3Style]}
      >
        <View pointerEvents="none" style={{ position: 'absolute', left: -hw, top: -hh, width: w, height: h }}>
          <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
        </View>
        <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: shardTint }, tintActiveStyle]} />
      </Animated.View>

      {/* Radial fracture star (`shatter-blast`) or hexagonal ice crystal web (`frost-shatter`) */}
      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.28, height: h * 1.24, left: -w * 0.14, top: -h * 0.12 }, overlayStyle]}>
        <DestructionOverlaySvg
          overlay={spec.overlay}
          width={w * 1.28}
          height={h * 1.24}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          coreColor={coreColor}
          inkColor={inkColor}
        />
      </Animated.View>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* Mode 3: Scanline-Bands (`prism-vaporise`)                                  */
/* -------------------------------------------------------------------------- */

const ScanlineBandsDestruction: React.FC<{
  p: SharedValue<number>;
  shiftStartT: number;
  spec: DestructionStyleSpec;
  ghostCard: CardType;
  w: number;
  h: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}> = ({ p, shiftStartT, spec, ghostCard, w, h, primaryColor, secondaryColor, coreColor, inkColor }) => {
  const h0 = Math.floor(h / 3);
  const h1 = Math.floor(h / 3);
  const h2 = Math.max(1, h - h0 - h1);

  const [b0, b1, b2] = spec.motion.bandDx;
  const endSx = spec.motion.endScaleX;
  const endSy = spec.motion.endScaleY;
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;

  const wrapperStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeInCubic(t);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, ramp(t, fadeStart, 1));
    return {
      opacity,
      transform: [
        { scaleX: lerp(1, endSx, easeOutCubic(t)) },
        { scaleY: lerp(1, endSy, u) },
      ],
    };
  });

  const band0Style = useAnimatedStyle(() => {
    const u = easeOutCubic(mapBreakProgress(p.value, shiftStartT));
    return { transform: [{ translateX: b0 * u }] };
  });

  const band1Style = useAnimatedStyle(() => {
    const u = easeOutCubic(mapBreakProgress(p.value, shiftStartT));
    return { transform: [{ translateX: b1 * u }] };
  });

  const band2Style = useAnimatedStyle(() => {
    const u = easeOutCubic(mapBreakProgress(p.value, shiftStartT));
    return { transform: [{ translateX: b2 * u }] };
  });

  const bandTintStyle = useAnimatedStyle(() => ({
    opacity: shiftStartT > 0 && p.value <= shiftStartT ? 0 : 1,
  }));

  const laserStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ scaleX: 0.85 }, { scaleY: 1.15 }],
      };
    }
    const opacity = t <= overlayFade ? 1 : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 1)));
    return {
      opacity,
      transform: [
        { scaleX: lerp(0.85, 1.4, easeOutCubic(t)) },
        { scaleY: lerp(1.15, 0.25, easeInCubic(t)) },
      ],
    };
  });

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, wrapperStyle]}>
        {/* Band 0: Cyan RGB chromatic slice */}
        <Animated.View pointerEvents="none" style={[st.bandClip, { top: 0, width: w, height: h0 }, band0Style]}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: 'rgba(34, 211, 238, 0.36)' }, bandTintStyle]} />
        </Animated.View>

        {/* Band 1: White-hot chromatic center slice */}
        <Animated.View pointerEvents="none" style={[st.bandClip, { top: h0, width: w, height: h1 }, band1Style]}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -h0, width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: 'rgba(255, 253, 245, 0.48)' }, bandTintStyle]} />
        </Animated.View>

        {/* Band 2: Magenta RGB chromatic slice */}
        <Animated.View pointerEvents="none" style={[st.bandClip, { top: h0 + h1, width: w, height: h2 }, band2Style]}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -(h0 + h1), width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: 'rgba(244, 114, 182, 0.36)' }, bandTintStyle]} />
        </Animated.View>
      </Animated.View>

      {/* Blazing chromatic laser seam */}
      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.4, height: h, left: -w * 0.2, top: 0 }, laserStyle]}>
        <DestructionOverlaySvg
          overlay={spec.overlay}
          width={w * 1.4}
          height={h}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          coreColor={coreColor}
          inkColor={inkColor}
        />
      </Animated.View>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* Mode 4a: 3D Coin-Flip Morph (`coin-mint`)                                  */
/* -------------------------------------------------------------------------- */

const CoinMintDestruction: React.FC<{
  p: SharedValue<number>;
  shiftStartT: number;
  spec: DestructionStyleSpec;
  ghostCard: CardType;
  w: number;
  h: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}> = ({ p, shiftStartT, spec, ghostCard, w, h, primaryColor, secondaryColor, coreColor, inkColor }) => {
  const flipCross = spec.timings.impactEndT; // 0.28
  const peakT = spec.timings.peakT; // 0.62
  const fadeStart = spec.timings.fadeStartT; // 0.76
  const liftY = spec.motion.endTranslateY; // -20

  const cardFlipStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    // Card flips edge-on from scaleX=1 -> 0.08 across [0..flipCross], then swaps to coin face
    const u = ramp(t, 0, flipCross);
    const sx = lerp(1, 0.08, u);
    const sy = lerp(1, 1.08, u);
    const ty = lerp(0, liftY * 0.35, u);
    return {
      opacity: t < flipCross ? 1 : 0,
      transform: [{ translateY: ty }, { scaleX: sx }, { scaleY: sy }],
    };
  });

  const coinFaceStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (t < flipCross) {
      return { opacity: 0, transform: [{ translateY: 0 }, { scaleX: 0.08 }, { scaleY: 1 }] };
    }
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    let sx: number;
    let sy: number;
    if (t <= peakT) {
      // Unfolds past edge-on into full gleaming gold coin (`0.08 -> -1.0`)
      const u = easeOutCubic(ramp(t, flipCross, peakT));
      sx = lerp(0.08, -1.0, u);
      sy = lerp(1.08, 1.14, u);
    } else {
      // Final golden flash-flip (`-1.0 -> 0.15`) as it pops upward
      const u = easeInCubic(ramp(t, peakT, 1));
      sx = lerp(-1.0, 0.15, u);
      sy = lerp(1.14, 1.06, u);
    }
    const ty = lerp(liftY * 0.35, liftY, easeOutCubic(ramp(t, flipCross, 1)));
    return {
      opacity,
      transform: [{ translateY: ty }, { scaleX: sx }, { scaleY: sy }],
    };
  });

  const goldSheenStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0 };
    const opacity = t < flipCross ? lerp(0.1, 0.85, ramp(t, 0, flipCross)) : 0;
    return { opacity };
  });

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, cardFlipStyle]}>
        <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
        <Animated.View
          pointerEvents="none"
          style={[st.absFill, st.cardTint, { backgroundColor: '#FFE033' }, goldSheenStyle]}
        />
      </Animated.View>

      {/* Transformed gleaming golden coin medallion */}
      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.12, height: h * 1.08, left: -w * 0.06, top: -h * 0.04 }, coinFaceStyle]}>
        <DestructionOverlaySvg
          overlay={spec.overlay}
          width={w * 1.12}
          height={h * 1.08}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          coreColor={coreColor}
          inkColor={inkColor}
        />
      </Animated.View>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* Mode 4b: Dual Neon Echo Ghost Copies (`echo-ripple`)                       */
/* -------------------------------------------------------------------------- */

const EchoRippleDestruction: React.FC<{
  p: SharedValue<number>;
  shiftStartT: number;
  spec: DestructionStyleSpec;
  ghostCard: CardType;
  w: number;
  h: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}> = ({ p, shiftStartT, spec, ghostCard, w, h, primaryColor, secondaryColor, coreColor, inkColor }) => {
  const ghost1Max = spec.motion.peakScaleX; // 1.42
  const ghost2Max = spec.motion.peakScaleY; // 1.65

  const coreStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= 0.45 ? 1 : lerp(1, 0, easeInCubic(ramp(t, 0.45, 0.86)));
    const scale =
      t <= 0.22
        ? lerp(1, 1.12, easeOutCubic(ramp(t, 0, 0.22)))
        : lerp(1.12, 0.72, easeInCubic(ramp(t, 0.22, 0.86)));
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const echo1Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeOutCubic(ramp(t, 0.04, 0.88));
    const opacity =
      t < 0.04
        ? 0
        : t <= 0.26
          ? lerp(0, 0.72, ramp(t, 0.04, 0.26))
          : lerp(0.72, 0, easeInCubic(ramp(t, 0.26, 0.9)));
    return {
      opacity,
      transform: [{ scale: lerp(1, ghost1Max, u) }],
    };
  });

  const echo2Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeOutCubic(ramp(t, 0.18, 1));
    const opacity =
      t < 0.18
        ? 0
        : t <= 0.42
          ? lerp(0, 0.58, ramp(t, 0.18, 0.42))
          : lerp(0.58, 0, easeInCubic(ramp(t, 0.42, 1)));
    return {
      opacity,
      transform: [{ scale: lerp(1, ghost2Max, u) }],
    };
  });

  const ringStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return { opacity: 0, transform: [{ scale: 0.76 }] };
    }
    const u = easeOutCubic(t);
    const opacity = t <= 0.5 ? lerp(0.85, 1, ramp(t, 0, 0.3)) : lerp(1, 0, ramp(t, 0.5, 1));
    return {
      opacity,
      transform: [{ scale: lerp(0.76, 1.56, u) }],
    };
  });

  return (
    <>
      {/* Staggered translucent neon echo copy #2 (outermost wave) */}
      <Animated.View
        pointerEvents="none"
        style={[
          st.absFill,
          st.echoGhostFrame,
          { borderColor: secondaryColor, backgroundColor: `${secondaryColor}30` },
          echo2Style,
        ]}
      />
      {/* Staggered translucent neon echo copy #1 */}
      <Animated.View
        pointerEvents="none"
        style={[
          st.absFill,
          st.echoGhostFrame,
          { borderColor: primaryColor, backgroundColor: `${primaryColor}38` },
          echo1Style,
        ]}
      />
      {/* Core pulsing card */}
      <Animated.View pointerEvents="none" style={[st.absFill, coreStyle]}>
        <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
      </Animated.View>
      {/* Concentric neon echo pulse overlay */}
      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.24, height: h * 1.2, left: -w * 0.12, top: -h * 0.1 }, ringStyle]}>
        <DestructionOverlaySvg
          overlay={spec.overlay}
          width={w * 1.24}
          height={h * 1.2}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          coreColor={coreColor}
          inkColor={inkColor}
        />
      </Animated.View>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* Mode 4c: Bespoke Single-Body Choreographies (8 Distinct Styles)            */
/* -------------------------------------------------------------------------- */

const SingleBodyDestruction: React.FC<{
  p: SharedValue<number>;
  shiftStartT: number;
  spec: DestructionStyleSpec;
  ghostCard: CardType;
  w: number;
  h: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}> = ({ p, shiftStartT, spec, ghostCard, w, h, primaryColor, secondaryColor, coreColor, inkColor }) => {
  const id = spec.id;
  const impactEnd = spec.timings.impactEndT;
  const peakT = spec.timings.peakT;
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const antSx = spec.motion.anticipationScaleX;
  const antSy = spec.motion.anticipationScaleY;
  const peakSx = spec.motion.peakScaleX;
  const peakSy = spec.motion.peakScaleY;
  const endSx = spec.motion.endScaleX;
  const endSy = spec.motion.endScaleY;
  const endTx = spec.motion.endTranslateX;
  const endTy = spec.motion.endTranslateY;
  const endRot = spec.motion.endRotateDeg;
  const ovStart = spec.motion.overlayStartScale;
  const ovEnd = spec.motion.overlayEndScale;
  const ovRot = spec.motion.overlayRotateDeg;

  const bodyStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));

    if (id === 'sonic-bass') {
      // Heavy bass-drop vertical pancake squash (1.38 × 0.32) -> explosive rebound stretch (0.72 × 1.28)
      if (t <= impactEnd) {
        const u = easeOutCubic(ramp(t, 0, impactEnd));
        return {
          opacity,
          transform: [
            { translateX: 0 },
            { translateY: lerp(0, 10, u) },
            { scaleX: lerp(1, antSx, u) },
            { scaleY: lerp(1, antSy, u) },
            { rotate: '0deg' },
          ],
        };
      }
      if (t <= peakT) {
        const u = easeOutBack(ramp(t, impactEnd, peakT));
        return {
          opacity,
          transform: [
            { translateX: 0 },
            { translateY: lerp(10, endTy, clamp01(u)) },
            { scaleX: lerp(antSx, peakSx, u) },
            { scaleY: lerp(antSy, peakSy, u) },
            { rotate: '0deg' },
          ],
        };
      }
      const u = easeInCubic(ramp(t, peakT, 1));
      return {
        opacity,
        transform: [
          { translateX: 0 },
          { translateY: lerp(endTy, endTy - 6, u) },
          { scaleX: lerp(peakSx, endSx, u) },
          { scaleY: lerp(peakSy, endSy, u) },
          { rotate: '0deg' },
        ],
      };
    }

    if (id === 'chain-yank') {
      // Phase 1: X-chains clamp & crush scaleX -> 0.45; Phase 2: sudden rip-yank downward/sideways
      if (t <= impactEnd) {
        const u = easeOutCubic(ramp(t, 0, impactEnd));
        return {
          opacity,
          transform: [
            { translateX: 0 },
            { translateY: 0 },
            { scaleX: lerp(1, antSx, u) },
            { scaleY: lerp(1, antSy, u) },
            { rotate: `${lerp(0, 3, u)}deg` },
          ],
        };
      }
      const u = easeInCubic(ramp(t, impactEnd, 1));
      return {
        opacity,
        transform: [
          { translateX: lerp(0, endTx, u) },
          { translateY: lerp(0, endTy, u) },
          { scaleX: lerp(antSx, endSx, u) },
          { scaleY: lerp(antSy, endSy, u) },
          { rotate: `${lerp(3, endRot, u)}deg` },
        ],
      };
    }

    if (id === 'pinball-ricochet') {
      // Frame 1 bumper squash -> hard angled spring knockback (+26, -18) + 34° whip spin
      if (t <= impactEnd) {
        const u = easeOutCubic(ramp(t, 0, impactEnd));
        return {
          opacity,
          transform: [
            { translateX: lerp(0, -6, u) },
            { translateY: lerp(0, 4, u) },
            { scaleX: lerp(1, antSx, u) },
            { scaleY: lerp(1, antSy, u) },
            { rotate: `${lerp(0, -8, u)}deg` },
          ],
        };
      }
      const u = easeOutBack(ramp(t, impactEnd, 0.9));
      const tailU = ramp(t, impactEnd, 1);
      return {
        opacity,
        transform: [
          { translateX: lerp(-6, endTx, u) },
          { translateY: lerp(4, endTy, u) },
          { scaleX: lerp(antSx, endSx, tailU) },
          { scaleY: lerp(antSy, endSy, tailU) },
          { rotate: `${lerp(-8, endRot, tailU)}deg` },
        ],
      };
    }

    if (id === 'magnet-collapse' || id === 'vortex-abyss') {
      // Brief grab/swell anticipation -> relentless spinning implosion into singularity
      if (t <= impactEnd) {
        const u = easeOutCubic(ramp(t, 0, impactEnd));
        return {
          opacity,
          transform: [
            { translateX: 0 },
            { translateY: 0 },
            { scaleX: lerp(1, antSx, u) },
            { scaleY: lerp(1, antSy, u) },
            { rotate: `${lerp(0, 14, u)}deg` },
          ],
        };
      }
      const u = easeInCubic(ramp(t, impactEnd, 1));
      return {
        opacity,
        transform: [
          { translateX: endTx * u },
          { translateY: endTy * u },
          { scaleX: lerp(antSx, endSx, u) },
          { scaleY: lerp(antSy, endSy, u) },
          { rotate: `${lerp(14, endRot, u)}deg` },
        ],
      };
    }

    if (id === 'chrono-rewind') {
      // Snappy counter-clockwise gear-ratchet rewind (`-135°`)
      const stepSnap =
        t < 0.38
          ? lerp(0, -48, easeOutCubic(ramp(t, 0, 0.34)))
          : lerp(-48, endRot, easeOutCubic(ramp(t, 0.38, 1)));
      const scale = lerp(1, endSx, easeInCubic(t));
      return {
        opacity,
        transform: [
          { translateX: 0 },
          { translateY: 0 },
          { scaleX: scale },
          { scaleY: scale },
          { rotate: `${stepSnap}deg` },
        ],
      };
    }

    if (id === 'botanical-bloom') {
      // Soft upward bloom lift (`translateY: -14`, `scale: 1.18`) with gentle breeze sway
      const u = easeOutCubic(t);
      const scale =
        t <= peakT
          ? lerp(1, peakSx, easeOutCubic(ramp(t, 0, peakT)))
          : lerp(peakSx, endSx, ramp(t, peakT, 1));
      const sway = t <= 0.45 ? lerp(0, -4, ramp(t, 0, 0.45)) : lerp(-4, endRot, ramp(t, 0.45, 1));
      return {
        opacity,
        transform: [
          { translateX: 0 },
          { translateY: lerp(0, endTy, u) },
          { scaleX: scale },
          { scaleY: scale },
          { rotate: `${sway}deg` },
        ],
      };
    }

    // `inferno-char`: curls & lifts upward (`translateY: -22`, `-12°`) with heat scorch
    const liftU = easeOutCubic(t);
    const curlSx = t <= peakT ? lerp(1, peakSx, ramp(t, 0, peakT)) : lerp(peakSx, endSx, ramp(t, peakT, 1));
    const curlSy = t <= peakT ? lerp(1, peakSy, ramp(t, 0, peakT)) : lerp(peakSy, endSy, ramp(t, peakT, 1));
    return {
      opacity,
      transform: [
        { translateX: endTx * liftU },
        { translateY: endTy * liftU },
        { scaleX: curlSx },
        { scaleY: curlSy },
        { rotate: `${endRot * liftU}deg` },
      ],
    };
  });

  // Scorch / abyss / bloom / energy wash over the card surface
  const washStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0 };
    if (id === 'inferno-char') {
      // Scorching orange-gold-black char wash intensifies as the card curls upward
      const op = t <= 0.55 ? lerp(0.18, 0.78, ramp(t, 0, 0.55)) : lerp(0.78, 0, ramp(t, 0.55, 1));
      return { opacity: op };
    }
    if (id === 'vortex-abyss' || id === 'magnet-collapse') {
      const op = t <= 0.45 ? lerp(0.15, 0.7, ramp(t, 0, 0.45)) : lerp(0.7, 0, ramp(t, 0.45, 1));
      return { opacity: op };
    }
    const op = t <= 0.35 ? lerp(0.12, 0.44, ramp(t, 0, 0.35)) : lerp(0.44, 0, ramp(t, 0.35, 0.85));
    return { opacity: op };
  });

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ translateY: 0 }, { scale: ovStart }, { rotate: '0deg' }],
      };
    }
    const u = easeOutCubic(t);
    const opacity = t <= overlayFade ? lerp(0.88, 1, ramp(t, 0, 0.2)) : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 1)));
    const translateY = id === 'inferno-char' ? lerp(8, -18, u) : id === 'botanical-bloom' ? lerp(0, -10, u) : 0;
    return {
      opacity,
      transform: [
        { translateY },
        { scale: lerp(ovStart, ovEnd, u) },
        { rotate: `${ovRot * u}deg` },
      ],
    };
  });

  const washColor =
    id === 'inferno-char'
      ? '#431407'
      : id === 'vortex-abyss'
        ? '#3B0764'
        : id === 'botanical-bloom'
          ? '#BBF7D0'
          : spec.flashColor;

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, bodyStyle]}>
        <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
        <Animated.View
          pointerEvents="none"
          style={[st.absFill, st.cardTint, { backgroundColor: washColor }, washStyle]}
        />
      </Animated.View>

      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.32, height: h * 1.24, left: -w * 0.16, top: -h * 0.12 }, overlayStyle]}>
        <DestructionOverlaySvg
          overlay={spec.overlay}
          width={w * 1.32}
          height={h * 1.24}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          coreColor={coreColor}
          inkColor={inkColor}
        />
      </Animated.View>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* Top-Level DopamineCardDestruction Component                                */
/* -------------------------------------------------------------------------- */

export const DopamineCardDestruction: React.FC<DopamineCardDestructionProps> = ({
  rect,
  card,
  styleKind,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor = DEFAULT_INK,
  icon,
  ms,
  broken,
  reduced,
}) => {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;
  const spec = DESTRUCTION_STYLE_SPECS[styleKind] ?? DESTRUCTION_STYLE_SPECS['shatter-blast'];
  const w = Math.max(1, rect.w);
  const h = Math.max(1, rect.h);

  // Strictly obey FX_BUDGET.ghostBreakMs (<= 160 ms collateral, <= 240 ms throw) — 0 ms added!
  const allowThrowCeiling = ms > FX_BUDGET.ghostBreakMs.shatter;
  const durationMs = isReduced
    ? Math.min(clampDestructionMs(ms, allowThrowCeiling), ACCESSIBLE.fadeMs)
    : clampDestructionMs(ms, allowThrowCeiling);

  // When a weapon `icon` is provided, hold physical break across `0..0.34` (~54 ms on 160 ms)
  // while the card trembles in anticipation under `<WeaponIconStamp>` (`0..85 ms`), then erupt!
  const hasIconMorph = Boolean(icon) && !isReduced;
  const shiftStartT = hasIconMorph ? ICON_STAMP_BREAK_SHIFT_T : 0;
  const stampMs = Math.min(CARD_ICON_STAMP_MS, Math.max(40, Math.round(durationMs * 0.56)));

  const p = useSharedValue(0);

  useEffect(() => {
    if (broken) {
      p.value = withTiming(
        1,
        isReduced
          ? { duration: fxMs(durationMs), easing: EASE.linear, reduceMotion: ReduceMotion.Never }
          : { duration: fxMs(durationMs), easing: EASE.linear },
      );
    } else {
      cancelAnimation(p);
      p.value = 0;
    }
    return () => cancelAnimation(p);
  }, [broken, durationMs, isReduced, p]);

  const anticipationStyle = useAnimatedStyle(() => {
    const raw = p.value;
    return {
      transform: [
        { translateX: evalAnticipationTrembleX(raw, shiftStartT) },
        { translateY: evalAnticipationTrembleY(raw, shiftStartT) },
        { scaleX: evalAnticipationScaleX(raw, shiftStartT) },
        { scaleY: evalAnticipationScaleY(raw, shiftStartT) },
        { rotate: `${evalAnticipationRotateDeg(raw, shiftStartT)}deg` },
      ],
    };
  });

  const ghostCard = useMemo<CardType>(
    () => ({ ...card, selected: false, isHint: false, onFire: false }),
    [card],
  );

  return (
    <View
      pointerEvents="none"
      testID={`dopamine-destruct-${styleKind}`}
      style={[st.root, { width: w, height: h }]}
    >
      {!broken ? (
        <View pointerEvents="none" style={st.absFill}>
          <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
        </View>
      ) : isReduced ? (
        <ReducedDestruction p={p} ghostCard={ghostCard} w={w} h={h} flashColor={spec.flashColor} />
      ) : (
        <Animated.View pointerEvents="none" style={[st.absFill, anticipationStyle]}>
          {spec.mode === 'split-halves' ? (
            <SplitHalvesDestruction
              p={p}
              shiftStartT={shiftStartT}
              spec={spec}
              ghostCard={ghostCard}
              w={w}
              h={h}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              coreColor={coreColor}
              inkColor={inkColor}
            />
          ) : spec.mode === 'quad-shatter' ? (
            <QuadShatterDestruction
              p={p}
              shiftStartT={shiftStartT}
              spec={spec}
              ghostCard={ghostCard}
              w={w}
              h={h}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              coreColor={coreColor}
              inkColor={inkColor}
            />
          ) : spec.mode === 'scanline-bands' ? (
            <ScanlineBandsDestruction
              p={p}
              shiftStartT={shiftStartT}
              spec={spec}
              ghostCard={ghostCard}
              w={w}
              h={h}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              coreColor={coreColor}
              inkColor={inkColor}
            />
          ) : spec.id === 'coin-mint' ? (
            <CoinMintDestruction
              p={p}
              shiftStartT={shiftStartT}
              spec={spec}
              ghostCard={ghostCard}
              w={w}
              h={h}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              coreColor={coreColor}
              inkColor={inkColor}
            />
          ) : spec.id === 'echo-ripple' ? (
            <EchoRippleDestruction
              p={p}
              shiftStartT={shiftStartT}
              spec={spec}
              ghostCard={ghostCard}
              w={w}
              h={h}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              coreColor={coreColor}
              inkColor={inkColor}
            />
          ) : (
            <SingleBodyDestruction
              p={p}
              shiftStartT={shiftStartT}
              spec={spec}
              ghostCard={ghostCard}
              w={w}
              h={h}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              coreColor={coreColor}
              inkColor={inkColor}
            />
          )}
        </Animated.View>
      )}

      {broken && icon && (
        <WeaponIconStamp
          rect={{ x: 0, y: 0, w, h }}
          icon={icon}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          coreColor={coreColor}
          inkColor={inkColor}
          ms={stampMs}
          delayMs={0}
          reduced={isReduced}
          testID="weapon-icon-stamp"
        />
      )}
    </View>
  );
};

export default DopamineCardDestruction;

const st = StyleSheet.create({
  root: {
    position: 'relative',
    overflow: 'visible',
  },
  absFill: {
    ...StyleSheet.absoluteFillObject,
  },
  cardTint: {
    borderRadius: RADIUS.module,
  },
  overlayBox: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quadClip: {
    position: 'absolute',
    overflow: 'hidden',
    borderRadius: 4,
    borderWidth: 1,
  },
  bandClip: {
    position: 'absolute',
    left: 0,
    overflow: 'hidden',
  },
  echoGhostFrame: {
    borderRadius: RADIUS.module,
    borderWidth: 3,
  },
});
