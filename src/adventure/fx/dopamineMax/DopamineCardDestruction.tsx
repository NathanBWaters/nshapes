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
import type { Card as CardType, WeaponRarity } from '@/types';
import { RADIUS } from '@/utils/colors';
import { useFinisherDamageMult } from '@/utils/fxSettingsStorage';
import { ACCESSIBLE, EASE } from '@/utils/motion';
import { fxMs } from '../clock';
import { FX_BUDGET } from '../script';
import type { Rect } from '../types';
import {
  bounceDelta1D,
  bounceSpinSign,
  cardLaunchScaleForDamage,
  clampDestructionMs,
  DESTRUCTION_STYLE_SPECS,
  type CardDestructionStyle,
  type DestructionOverlayKind,
  type DestructionStyleSpec,
} from './destructionStyles';
import { WeaponIconStamp } from './WeaponIconStamp';

const DEFAULT_INK = '#161412';
const WHITE_HOT = '#FBF8F1';
const PAPER_SHADOW = 'rgba(54, 41, 32, 0.28)';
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
  /** Canonical weapon name rendered via `<WeaponArtwork>` in Act 1 before physical destruction erupts. */
  weaponName?: string | null;
  /** Rarity trim forwarded to `<WeaponArtwork>` (`'legendary'` on active evolutions). */
  weaponRarity?: WeaponRarity;
  /** Optional fallback `ICON_REGISTRY` icon for non-weapon procs (passives, board events). */
  icon?: IconName;
  /** Optional damage dealt by this beat — logarithmically scales piece launch & screen-shoot trajectories. */
  damage?: number;
  /** True when part of a battle-winning finishing blow (simulates 2× damage for extra launch weight). */
  isFinishingBlow?: boolean;
  /** When true, flying card pieces bounce cleanly off the viewport edges (`stageSize`). */
  edgeBounce?: boolean;
  /** Card's real position in stage coordinates (used by `edgeBounce` wall reflections). */
  stageRect?: Rect;
  /** Stage viewport dimensions (used by `edgeBounce` wall reflections). */
  stageSize?: { w: number; h: number };
  /**
   * When `true`, skips rendering the embedded `<WeaponIconStamp>` inside the card
   * (used when `<DopamineMaxLayer>` stacks the icon ON TOP of Canvas2D particles),
   * while preserving Act-1 anticipation tremble before physical destruction erupts.
   */
  suppressEmbeddedIcon?: boolean;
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

/**
 * Pure bottom-up center-out burn front progress (`0` at bottom edge `y = h`,
 * `~0.5` mid-card, `1` at top edge `y = 0` by `t = 0.84`).
 */
export const evalInfernoBurnFraction = (t: number): number => {
  'worklet';
  const r = ramp(t, 0, 0.84);
  return clamp01(0.35 * r + 0.65 * easeOutCubic(r));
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
      // Jagged radial fracture web + layered die-cut cream-rimmed cut-paper anime blast starburst
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          {/* Jagged fracture lines radiating to all 4 edges */}
          <Path d="M60 70 L54 44 L63 24 L59 4" fill="none" stroke={inkColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M60 70 L66 96 L56 116 L61 136" fill="none" stroke={inkColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M60 70 L36 65 L18 75 L4 69" fill="none" stroke={inkColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M60 70 L84 74 L102 64 L116 71" fill="none" stroke={inkColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M60 70 L32 38 L16 20 M60 70 L88 102 L106 122" fill="none" stroke={inkColor} strokeWidth="3" strokeLinecap="round" />
          {/* Cast paper drop shadow + cream die-cut outer paper edge */}
          <Polygon
            points="62,29 70,55 96,47 78,69 102,83 75,85 80,115 62,91 44,115 49,85 22,83 46,69 28,47 54,55"
            fill={PAPER_SHADOW}
          />
          <Polygon
            points="60,26 68,52 94,44 76,66 100,80 73,82 78,112 60,88 42,112 47,82 20,80 44,66 26,44 52,52"
            fill={WHITE_HOT}
            stroke={WHITE_HOT}
            strokeWidth="7"
            strokeLinejoin="round"
          />
          {/* Layered crimson -> flame orange -> sunny yellow cut-paper burst */}
          <Polygon
            points="60,26 68,52 94,44 76,66 100,80 73,82 78,112 60,88 42,112 47,82 20,80 44,66 26,44 52,52"
            fill="#C93B36"
            stroke={inkColor}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <Polygon
            points="60,36 67,57 88,52 73,68 90,82 69,80 72,102 60,84 48,102 51,80 30,82 47,68 32,52 53,57"
            fill={primaryColor}
          />
          <Polygon
            points="60,46 65,61 80,58 69,70 78,83 64,78 60,94 56,78 42,83 51,70 40,58 55,61"
            fill={coreColor}
          />
          <Circle cx="60" cy="70" r="7.5" fill={WHITE_HOT} />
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
      // Festive cut-paper piñata burst + folded origami diamond scraps with colored inner diamonds
      return (
        <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
          <Polygon
            points="62,21 72,51 104,41 82,67 112,79 80,87 94,119 62,97 30,119 44,87 12,79 42,67 20,41 52,51"
            fill={PAPER_SHADOW}
          />
          <Polygon
            points="60,18 70,48 102,38 80,64 110,76 78,84 92,116 60,94 28,116 42,84 10,76 40,64 18,38 50,48"
            fill={WHITE_HOT}
            stroke={WHITE_HOT}
            strokeWidth="6.5"
            strokeLinejoin="round"
          />
          <Polygon
            points="60,18 70,48 102,38 80,64 110,76 78,84 92,116 60,94 28,116 42,84 10,76 40,64 18,38 50,48"
            fill={primaryColor}
            stroke={inkColor}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <Polygon
            points="60,36 67,58 90,56 72,72 82,94 60,82 38,94 48,72 30,56 53,58"
            fill={secondaryColor}
            stroke={inkColor}
            strokeWidth="2"
          />
          {/* Folded origami paper diamond scraps with colored inner diamonds */}
          <Polygon points="20,12 30,22 20,32 10,22" fill={WHITE_HOT} stroke={inkColor} strokeWidth="1.6" />
          <Polygon points="20,16.5 25.5,22 20,27.5 14.5,22" fill="#246960" />
          <Polygon points="100,14 110,24 100,34 90,24" fill={WHITE_HOT} stroke={inkColor} strokeWidth="1.6" />
          <Polygon points="100,18.5 105.5,24 100,29.5 94.5,24" fill="#F2C744" />
          <Polygon points="18,98 28,108 18,118 8,108" fill={WHITE_HOT} stroke={inkColor} strokeWidth="1.6" />
          <Polygon points="18,102.5 23.5,108 18,113.5 12.5,108" fill="#C93B36" />
          <Polygon points="100,96 110,106 100,116 90,106" fill={WHITE_HOT} stroke={inkColor} strokeWidth="1.6" />
          <Polygon points="100,100.5 105.5,106 100,111.5 94.5,106" fill="#E86B24" />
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

interface SubDestructionProps {
  p: SharedValue<number>;
  shiftStartT: number;
  launchScale: number;
  edgeBounce: boolean;
  originX: number;
  originY: number;
  stageW: number;
  stageH: number;
  spec: DestructionStyleSpec;
  ghostCard: CardType;
  w: number;
  h: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}

/* -------------------------------------------------------------------------- */
/* Mode 1a: Split-Halves (`slice-diagonal`, `mirror-fracture`)                */
/* -------------------------------------------------------------------------- */

const SplitHalvesDestruction: React.FC<SubDestructionProps> = ({
  p,
  shiftStartT,
  launchScale,
  edgeBounce,
  originX,
  originY,
  stageW,
  stageH,
  spec,
  ghostCard,
  w,
  h,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  const cx = w / 2;
  const cy = h / 2;
  const halfBounceX = w * 0.34;
  const halfBounceY = h * 0.34;
  const canBounce = edgeBounce && stageW > w && stageH > h;
  const radius = Math.ceil(Math.hypot(w, h) / 2) + 4;
  const box = radius * 2;
  const cutAngle = spec.cutAngleDeg;
  const isMirror = spec.id === 'mirror-fracture';

  // Scalar captures so worklets never read objects or allocate arrays
  const splitStart = spec.timings.splitStartT;
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const spreadX = spec.motion.pieceSpreadX * launchScale;
  const spreadY = spec.motion.pieceSpreadY * launchScale;
  const pieceRot = spec.motion.pieceRotateDeg * (1 + 0.25 * (launchScale - 1));
  const antSx = spec.motion.anticipationScaleX;
  const antSy = spec.motion.anticipationScaleY;
  const endSx = spec.motion.endScaleX;
  const endSy = spec.motion.endScaleY;
  const ovStart = spec.motion.overlayStartScale;
  const ovEnd = spec.motion.overlayEndScale;
  // For angle=90° (clockwise), local top half (y∈[0,R]) maps to screen RIGHT (+X);
  // for angle=-38°, local top half maps to screen UPPER-LEFT (-X, -Y).
  const halfASignX = isMirror ? 1 : -1;
  const halfASignY = -1;

  const halfAStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    if (t < splitStart) {
      const u = easeOutCubic(ramp(t, 0, splitStart));
      return {
        opacity,
        transform: [
          { translateX: 0 },
          { translateY: 0 },
          { scaleX: lerp(1, antSx, u) },
          { scaleY: lerp(1, antSy, u) },
          { rotate: '0deg' },
        ],
      };
    }
    const moveU = easeOutCubic(ramp(t, splitStart, 1));
    const rawTx = halfASignX * spreadX * moveU;
    const rawTy = halfASignY * spreadY * moveU;
    const tx = canBounce ? bounceDelta1D(originX, rawTx, halfBounceX, stageW) : rawTx;
    const ty = canBounce ? bounceDelta1D(originY, rawTy, halfBounceY, stageH) : rawTy;
    const spinFlip = canBounce
      ? bounceSpinSign(originX, rawTx, halfBounceX, stageW) * bounceSpinSign(originY, rawTy, halfBounceY, stageH)
      : 1;
    return {
      opacity,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scaleX: lerp(antSx, endSx, moveU) },
        { scaleY: lerp(antSy, endSy, moveU) },
        { rotate: `${halfASignX * pieceRot * moveU * spinFlip}deg` },
      ],
    };
  });

  const halfBStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    if (t < splitStart) {
      const u = easeOutCubic(ramp(t, 0, splitStart));
      return {
        opacity,
        transform: [
          { translateX: 0 },
          { translateY: 0 },
          { scaleX: lerp(1, antSx, u) },
          { scaleY: lerp(1, antSy, u) },
          { rotate: '0deg' },
        ],
      };
    }
    const moveU = easeOutCubic(ramp(t, splitStart, 1));
    const rawTx = -halfASignX * spreadX * moveU;
    const rawTy = -halfASignY * spreadY * moveU;
    const tx = canBounce ? bounceDelta1D(originX, rawTx, halfBounceX, stageW) : rawTx;
    const ty = canBounce ? bounceDelta1D(originY, rawTy, halfBounceY, stageH) : rawTy;
    const spinFlip = canBounce
      ? bounceSpinSign(originX, rawTx, halfBounceX, stageW) * bounceSpinSign(originY, rawTy, halfBounceY, stageH)
      : 1;
    return {
      opacity,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scaleX: lerp(antSx, endSx, moveU) },
        { scaleY: lerp(antSy, endSy, moveU) },
        { rotate: `${-halfASignX * pieceRot * moveU * spinFlip}deg` },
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
      {/* Half A (Upper-Left for diagonal slice, Right curtain for mirror) */}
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

      {/* Half B (Lower-Right for diagonal slice, Left curtain for mirror) */}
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

      {/* Signature slash / mirror seam */}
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
/* Mode 1b: Vortex / Dipole Tear (`vortex-abyss`, `magnet-collapse`)          */
/* -------------------------------------------------------------------------- */

const VortexTearDestruction: React.FC<SubDestructionProps> = ({
  p,
  shiftStartT,
  launchScale,
  spec,
  ghostCard,
  w,
  h,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.ceil(Math.hypot(w, h) / 2) + 4;
  const box = radius * 2;
  const cutAngle = spec.cutAngleDeg;
  const isMagnet = spec.id === 'magnet-collapse';

  const splitStart = spec.timings.splitStartT; // 0.36 inward spiral window
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const spreadX = spec.motion.pieceSpreadX * launchScale; // ±116..122 px * launchScale
  const spreadY = spec.motion.pieceSpreadY * launchScale;
  const torqueDeg = spec.motion.pieceRotateDeg; // ±110° inward torque!
  const endRot = spec.motion.endRotateDeg * (1 + 0.2 * (launchScale - 1));
  const antSx = spec.motion.anticipationScaleX;
  const antSy = spec.motion.anticipationScaleY;
  const endSx = spec.motion.endScaleX;
  const endSy = spec.motion.endScaleY;
  const ovStart = spec.motion.overlayStartScale;
  const ovEnd = spec.motion.overlayEndScale;
  const ovRot = spec.motion.overlayRotateDeg;

  const halfASignX = isMagnet ? 1 : -1;
  const halfASignY = -1;

  const halfAStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    if (t <= splitStart) {
      // Phase 1: spiral INWARD briefly with intense opposing ±110° torque
      const u = easeInCubic(ramp(t, 0, splitStart));
      return {
        opacity,
        transform: [
          { translateX: -halfASignX * 10 * u },
          { translateY: -halfASignY * 6 * u },
          { scaleX: lerp(1, antSx, u) },
          { scaleY: lerp(1, antSy, u) },
          { rotate: `${halfASignX * torqueDeg * u}deg` },
        ],
      };
    }
    // Phase 2: violent snap-catapult OUTWARD around the vortex/dipole core!
    const u = easeOutCubic(ramp(t, splitStart, 1));
    return {
      opacity,
      transform: [
        { translateX: lerp(-halfASignX * 10, halfASignX * spreadX, u) },
        { translateY: lerp(-halfASignY * 6, halfASignY * spreadY, u) },
        { scaleX: lerp(antSx, endSx, u) },
        { scaleY: lerp(antSy, endSy, u) },
        { rotate: `${lerp(halfASignX * torqueDeg, halfASignX * endRot, u)}deg` },
      ],
    };
  });

  const halfBStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    if (t <= splitStart) {
      const u = easeInCubic(ramp(t, 0, splitStart));
      return {
        opacity,
        transform: [
          { translateX: halfASignX * 10 * u },
          { translateY: halfASignY * 6 * u },
          { scaleX: lerp(1, antSx, u) },
          { scaleY: lerp(1, antSy, u) },
          { rotate: `${-halfASignX * torqueDeg * u}deg` },
        ],
      };
    }
    const u = easeOutCubic(ramp(t, splitStart, 1));
    return {
      opacity,
      transform: [
        { translateX: lerp(halfASignX * 10, -halfASignX * spreadX, u) },
        { translateY: lerp(halfASignY * 6, -halfASignY * spreadY, u) },
        { scaleX: lerp(antSx, endSx, u) },
        { scaleY: lerp(antSy, endSy, u) },
        { rotate: `${lerp(-halfASignX * torqueDeg, -halfASignX * endRot, u)}deg` },
      ],
    };
  });

  const tintActiveStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0 };
    return { opacity: t <= 0.45 ? lerp(0.18, 0.56, ramp(t, 0, 0.45)) : lerp(0.56, 0.15, ramp(t, 0.45, 1)) };
  });

  const coreStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ scale: ovStart }, { rotate: '0deg' }],
      };
    }
    const opacity = t <= overlayFade ? lerp(0.85, 1, ramp(t, 0, 0.2)) : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 1)));
    const scale =
      t <= splitStart
        ? lerp(ovStart, 0.72, easeInCubic(ramp(t, 0, splitStart)))
        : lerp(0.72, ovEnd, easeOutBack(ramp(t, splitStart, 0.86)));
    return {
      opacity,
      transform: [{ scale }, { rotate: `${ovRot * easeOutCubic(t)}deg` }],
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

  const halfATint = isMagnet ? 'rgba(37, 99, 235, 0.28)' : 'rgba(124, 58, 237, 0.34)';
  const halfBTint = isMagnet ? 'rgba(239, 68, 68, 0.28)' : 'rgba(220, 38, 38, 0.30)';

  return (
    <>
      {/* Twisted Half A */}
      <Animated.View pointerEvents="none" testID="vortex-half-a" style={[st.absFill, halfAStyle]}>
        <View pointerEvents="none" style={seamOuterStyle}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: box, height: radius, overflow: 'hidden' }}>
            <View pointerEvents="none" style={[counterRotStyle, { top: 0 }]}>
              <View pointerEvents="none" style={innerCardStyle}>
                <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
                <Animated.View pointerEvents="none" style={[st.absFill, st.cardTint, { backgroundColor: halfATint }, tintActiveStyle]} />
              </View>
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Twisted Half B */}
      <Animated.View pointerEvents="none" testID="vortex-half-b" style={[st.absFill, halfBStyle]}>
        <View pointerEvents="none" style={seamOuterStyle}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: radius, width: box, height: radius, overflow: 'hidden' }}>
            <View pointerEvents="none" style={[counterRotStyle, { top: -radius }]}>
              <View pointerEvents="none" style={innerCardStyle}>
                <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
                <Animated.View pointerEvents="none" style={[st.absFill, st.cardTint, { backgroundColor: halfBTint }, tintActiveStyle]} />
              </View>
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Swirling dark-inked occult vortex / magnetic dipole core */}
      <Animated.View
        pointerEvents="none"
        testID="vortex-tear-core"
        style={[st.overlayBox, { width: w * 1.32, height: h * 1.24, left: -w * 0.16, top: -h * 0.12 }, coreStyle]}
      >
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
/* Mode 2: Quad-Shatter (`shatter-blast`, `frost-shatter`, `pinata`, `bloom`) */
/* -------------------------------------------------------------------------- */

const QuadShatterDestruction: React.FC<SubDestructionProps> = ({
  p,
  shiftStartT,
  launchScale,
  edgeBounce,
  originX,
  originY,
  stageW,
  stageH,
  spec,
  ghostCard,
  w,
  h,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  const hw = w / 2;
  const hh = h / 2;
  const quadBounceX = hw * 0.52;
  const quadBounceY = hh * 0.52;
  const canBounce = edgeBounce && stageW > w && stageH > h;
  const ox0 = originX - hw * 0.5;
  const oy0 = originY - hh * 0.5;
  const ox1 = originX + hw * 0.5;
  const oy1 = originY - hh * 0.5;
  const ox2 = originX - hw * 0.5;
  const oy2 = originY + hh * 0.5;
  const ox3 = originX + hw * 0.5;
  const oy3 = originY + hh * 0.5;
  const splitStart = spec.timings.splitStartT;
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const antSx = spec.motion.anticipationScaleX;
  const antSy = spec.motion.anticipationScaleY;
  const endS = spec.motion.endScaleX;
  const rotMult = 1 + 0.22 * (launchScale - 1);
  const dx0 = spec.motion.quadDx[0] * launchScale;
  const dx1 = spec.motion.quadDx[1] * launchScale;
  const dx2 = spec.motion.quadDx[2] * launchScale;
  const dx3 = spec.motion.quadDx[3] * launchScale;
  const dy0 = spec.motion.quadDy[0] * launchScale;
  const dy1 = spec.motion.quadDy[1] * launchScale;
  const dy2 = spec.motion.quadDy[2] * launchScale;
  const dy3 = spec.motion.quadDy[3] * launchScale;
  const r0 = spec.motion.quadRot[0] * rotMult;
  const r1 = spec.motion.quadRot[1] * rotMult;
  const r2 = spec.motion.quadRot[2] * rotMult;
  const r3 = spec.motion.quadRot[3] * rotMult;
  const ovStart = spec.motion.overlayStartScale;
  const ovEnd = spec.motion.overlayEndScale;
  const ovRot = spec.motion.overlayRotateDeg;
  const isFrost = spec.id === 'frost-shatter';
  const isPinata = spec.id === 'pinata-confetti';
  const isBloom = spec.id === 'botanical-bloom';
  const hasSwell = isPinata || isBloom;

  // Seamless full-card inflation anticipation before all 4 quadrants burst loose
  const swellWrapperStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (!hasSwell) {
      if (t < splitStart) {
        const u = easeOutCubic(ramp(t, 0, splitStart));
        return {
          transform: [
            { scaleX: lerp(1, antSx, u) },
            { scaleY: lerp(1, antSy, u) },
            { rotate: '0deg' },
          ],
        };
      }
      return {
        transform: [{ scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }],
      };
    }
    if (t < splitStart) {
      const u = easeOutCubic(ramp(t, 0, splitStart));
      return {
        transform: [
          { scaleX: lerp(1, antSx, u) },
          { scaleY: lerp(1, antSy, u) },
          { rotate: `${isPinata ? lerp(0, -4.5, u) : lerp(0, 3, u)}deg` },
        ],
      };
    }
    const releaseU = easeOutCubic(ramp(t, splitStart, Math.min(1, splitStart + 0.16)));
    return {
      transform: [
        { scaleX: lerp(antSx, 1, releaseU) },
        { scaleY: lerp(antSy, 1, releaseU) },
        { rotate: `${isPinata ? lerp(-4.5, 0, releaseU) : lerp(3, 0, releaseU)}deg` },
      ],
    };
  });

  const q0Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? 1 : lerp(1, endS, u);
    const rx = dx0 * u;
    const ry = dy0 * u;
    const tx = canBounce ? bounceDelta1D(ox0, rx, quadBounceX, stageW) : rx;
    const ty = canBounce ? bounceDelta1D(oy0, ry, quadBounceY, stageH) : ry;
    const flip = canBounce
      ? bounceSpinSign(ox0, rx, quadBounceX, stageW) * bounceSpinSign(oy0, ry, quadBounceY, stageH)
      : 1;
    return {
      opacity,
      transform: [{ translateX: tx }, { translateY: ty }, { scale }, { rotate: `${r0 * u * flip}deg` }],
    };
  });

  const q1Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? 1 : lerp(1, endS, u);
    const rx = dx1 * u;
    const ry = dy1 * u;
    const tx = canBounce ? bounceDelta1D(ox1, rx, quadBounceX, stageW) : rx;
    const ty = canBounce ? bounceDelta1D(oy1, ry, quadBounceY, stageH) : ry;
    const flip = canBounce
      ? bounceSpinSign(ox1, rx, quadBounceX, stageW) * bounceSpinSign(oy1, ry, quadBounceY, stageH)
      : 1;
    return {
      opacity,
      transform: [{ translateX: tx }, { translateY: ty }, { scale }, { rotate: `${r1 * u * flip}deg` }],
    };
  });

  const q2Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? 1 : lerp(1, endS, u);
    const rx = dx2 * u;
    const ry = dy2 * u;
    const tx = canBounce ? bounceDelta1D(ox2, rx, quadBounceX, stageW) : rx;
    const ty = canBounce ? bounceDelta1D(oy2, ry, quadBounceY, stageH) : ry;
    const flip = canBounce
      ? bounceSpinSign(ox2, rx, quadBounceX, stageW) * bounceSpinSign(oy2, ry, quadBounceY, stageH)
      : 1;
    return {
      opacity,
      transform: [{ translateX: tx }, { translateY: ty }, { scale }, { rotate: `${r2 * u * flip}deg` }],
    };
  });

  const q3Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? 1 : lerp(1, endS, u);
    const rx = dx3 * u;
    const ry = dy3 * u;
    const tx = canBounce ? bounceDelta1D(ox3, rx, quadBounceX, stageW) : rx;
    const ty = canBounce ? bounceDelta1D(oy3, ry, quadBounceY, stageH) : ry;
    const flip = canBounce
      ? bounceSpinSign(ox3, rx, quadBounceX, stageW) * bounceSpinSign(oy3, ry, quadBounceY, stageH)
      : 1;
    return {
      opacity,
      transform: [{ translateX: tx }, { translateY: ty }, { scale }, { rotate: `${r3 * u * flip}deg` }],
    };
  });

  const tintActiveStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0 };
    if (isPinata && t < splitStart) return { opacity: lerp(0.1, 0.55, ramp(t, 0, splitStart)) };
    return { opacity: 1 };
  });

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ scale: ovStart }, { rotate: '0deg' }],
      };
    }
    if (isPinata) {
      // Candy burst pops right at the end of balloon swell
      const popU = easeOutBack(ramp(t, splitStart - 0.04, 0.74));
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
    const u = easeOutCubic(ramp(t, 0, 0.72));
    const opacity = t <= overlayFade ? 1 : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 0.96)));
    return {
      opacity,
      transform: [{ scale: lerp(ovStart, ovEnd, u) }, { rotate: `${ovRot * u}deg` }],
    };
  });

  const tint0 = isFrost
    ? 'rgba(224, 242, 254, 0.28)'
    : isPinata
      ? 'rgba(244, 114, 182, 0.28)'
      : isBloom
        ? 'rgba(74, 222, 128, 0.26)'
        : 'rgba(255, 224, 51, 0.20)';
  const tint1 = isFrost
    ? 'rgba(224, 242, 254, 0.28)'
    : isPinata
      ? 'rgba(56, 189, 248, 0.28)'
      : isBloom
        ? 'rgba(250, 204, 21, 0.24)'
        : 'rgba(255, 224, 51, 0.20)';
  const tint2 = isFrost
    ? 'rgba(224, 242, 254, 0.28)'
    : isPinata
      ? 'rgba(250, 204, 21, 0.28)'
      : isBloom
        ? 'rgba(250, 204, 21, 0.24)'
        : 'rgba(255, 224, 51, 0.20)';
  const tint3 = isFrost
    ? 'rgba(224, 242, 254, 0.28)'
    : isPinata
      ? 'rgba(74, 222, 128, 0.28)'
      : isBloom
        ? 'rgba(74, 222, 128, 0.26)'
        : 'rgba(255, 224, 51, 0.20)';
  const shardBorder = isFrost ? '#38BDF8' : isBloom ? '#16A34A' : inkColor;

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, swellWrapperStyle]}>
        {/* TL Quadrant */}
        <Animated.View
          pointerEvents="none"
          style={[st.quadClip, { left: 0, top: 0, width: hw, height: hh, borderColor: shardBorder }, q0Style]}
        >
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: tint0 }, tintActiveStyle]} />
        </Animated.View>

        {/* TR Quadrant */}
        <Animated.View
          pointerEvents="none"
          style={[st.quadClip, { left: hw, top: 0, width: w - hw, height: hh, borderColor: shardBorder }, q1Style]}
        >
          <View pointerEvents="none" style={{ position: 'absolute', left: -hw, top: 0, width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: tint1 }, tintActiveStyle]} />
        </Animated.View>

        {/* BL Quadrant */}
        <Animated.View
          pointerEvents="none"
          style={[st.quadClip, { left: 0, top: hh, width: hw, height: h - hh, borderColor: shardBorder }, q2Style]}
        >
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -hh, width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: tint2 }, tintActiveStyle]} />
        </Animated.View>

        {/* BR Quadrant */}
        <Animated.View
          pointerEvents="none"
          style={[st.quadClip, { left: hw, top: hh, width: w - hw, height: h - hh, borderColor: shardBorder }, q3Style]}
        >
          <View pointerEvents="none" style={{ position: 'absolute', left: -hw, top: -hh, width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: tint3 }, tintActiveStyle]} />
        </Animated.View>
      </Animated.View>

      {/* Signature fracture / frost hex / confetti pop / botanical petal halo */}
      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.32, height: h * 1.28, left: -w * 0.16, top: -h * 0.14 }, overlayStyle]}>
        <DestructionOverlaySvg
          overlay={spec.overlay}
          width={w * 1.32}
          height={h * 1.28}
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
/* Mode 3: Scanline-Bands (`prism-vaporise`, `chrono-rewind`)                 */
/* -------------------------------------------------------------------------- */

const ScanlineBandsDestruction: React.FC<SubDestructionProps> = ({
  p,
  shiftStartT,
  launchScale,
  edgeBounce,
  originX,
  originY,
  stageW,
  stageH,
  spec,
  ghostCard,
  w,
  h,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  const h0 = Math.floor(h / 3);
  const h1 = Math.floor(h / 3);
  const h2 = Math.max(1, h - h0 - h1);
  const bandHalfX = w * 0.44;
  const bandHalfY = h * 0.18;
  const canBounce = edgeBounce && stageW > w && stageH > h;

  const isChrono = spec.id === 'chrono-rewind';
  const b0 = spec.motion.bandDx[0] * launchScale;
  const b1 = spec.motion.bandDx[1] * launchScale;
  const b2 = spec.motion.bandDx[2] * launchScale;
  const fanY = spec.motion.pieceSpreadY * launchScale;
  const endSx = spec.motion.endScaleX;
  const endSy = spec.motion.endScaleY;
  const endRot = spec.motion.endRotateDeg;
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const ovStart = spec.motion.overlayStartScale;
  const ovEnd = spec.motion.overlayEndScale;
  const ovRot = spec.motion.overlayRotateDeg;

  const wrapperStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    if (isChrono) {
      // Snappy counter-clockwise gear-ratchet rewind (`-46°` stutter -> `-135°`)
      const stepSnap =
        t < 0.36
          ? lerp(0, -46, easeOutCubic(ramp(t, 0, 0.32)))
          : lerp(-46, endRot, easeOutCubic(ramp(t, 0.36, 1)));
      const s = lerp(1, endSx, easeInCubic(t));
      return {
        opacity,
        transform: [{ scaleX: s }, { scaleY: s }, { rotate: `${stepSnap}deg` }],
      };
    }
    const u = easeInCubic(t);
    return {
      opacity,
      transform: [
        { scaleX: lerp(1, endSx, easeOutCubic(t)) },
        { scaleY: lerp(1, endSy, u) },
        { rotate: '0deg' },
      ],
    };
  });

  const band0Style = useAnimatedStyle(() => {
    const u = easeOutCubic(mapBreakProgress(p.value, shiftStartT));
    const rx = b0 * u;
    const ry = -fanY * u;
    return {
      transform: [
        { translateX: canBounce ? bounceDelta1D(originX, rx, bandHalfX, stageW) : rx },
        { translateY: canBounce ? bounceDelta1D(originY - h / 3, ry, bandHalfY, stageH) : ry },
      ],
    };
  });

  const band1Style = useAnimatedStyle(() => {
    const u = easeOutCubic(mapBreakProgress(p.value, shiftStartT));
    const rx = b1 * u;
    return {
      transform: [
        { translateX: canBounce ? bounceDelta1D(originX, rx, bandHalfX, stageW) : rx },
        { translateY: 0 },
      ],
    };
  });

  const band2Style = useAnimatedStyle(() => {
    const u = easeOutCubic(mapBreakProgress(p.value, shiftStartT));
    const rx = b2 * u;
    const ry = fanY * u;
    return {
      transform: [
        { translateX: canBounce ? bounceDelta1D(originX, rx, bandHalfX, stageW) : rx },
        { translateY: canBounce ? bounceDelta1D(originY + h / 3, ry, bandHalfY, stageH) : ry },
      ],
    };
  });

  const bandTintStyle = useAnimatedStyle(() => ({
    opacity: shiftStartT > 0 && p.value <= shiftStartT ? 0 : 1,
  }));

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ scaleX: ovStart }, { scaleY: ovStart }, { rotate: '0deg' }],
      };
    }
    const opacity = t <= overlayFade ? 1 : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 1)));
    if (isChrono) {
      const u = easeOutCubic(t);
      const s = lerp(ovStart, ovEnd, u);
      return {
        opacity,
        transform: [{ scaleX: s }, { scaleY: s }, { rotate: `${ovRot * u}deg` }],
      };
    }
    return {
      opacity,
      transform: [
        { scaleX: lerp(0.85, 1.48, easeOutCubic(t)) },
        { scaleY: lerp(1.15, 0.25, easeInCubic(t)) },
        { rotate: '0deg' },
      ],
    };
  });

  const bandTint0 = isChrono ? 'rgba(56, 189, 248, 0.30)' : 'rgba(34, 211, 238, 0.36)';
  const bandTint1 = isChrono ? 'rgba(250, 204, 21, 0.30)' : 'rgba(255, 253, 245, 0.48)';
  const bandTint2 = isChrono ? 'rgba(14, 165, 233, 0.30)' : 'rgba(244, 114, 182, 0.36)';

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, wrapperStyle]}>
        {/* Band 0 */}
        <Animated.View pointerEvents="none" style={[st.bandClip, { top: 0, width: w, height: h0 }, band0Style]}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: bandTint0 }, bandTintStyle]} />
        </Animated.View>

        {/* Band 1 */}
        <Animated.View pointerEvents="none" style={[st.bandClip, { top: h0, width: w, height: h1 }, band1Style]}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -h0, width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: bandTint1 }, bandTintStyle]} />
        </Animated.View>

        {/* Band 2 */}
        <Animated.View pointerEvents="none" style={[st.bandClip, { top: h0 + h1, width: w, height: h2 }, band2Style]}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -(h0 + h1), width: w, height: h }}>
            <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
          </View>
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: bandTint2 }, bandTintStyle]} />
        </Animated.View>
      </Animated.View>

      {/* Blazing chromatic laser seam or counter-clockwise chrono clock dial */}
      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.4, height: h, left: -w * 0.2, top: 0 }, overlayStyle]}>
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
/* Mode 4a: Bottom-Up Center-Out Inferno Burn (`inferno-char`)                */
/* -------------------------------------------------------------------------- */

const InfernoCharDestruction: React.FC<SubDestructionProps> = ({
  p,
  shiftStartT,
  launchScale,
  spec,
  ghostCard,
  w,
  h,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const endTx = spec.motion.endTranslateX * launchScale;
  const endTy = spec.motion.endTranslateY * launchScale;
  const endRot = spec.motion.endRotateDeg;
  const peakSx = spec.motion.peakScaleX;
  const peakSy = spec.motion.peakScaleY;
  const endSx = spec.motion.endScaleX;
  const endSy = spec.motion.endScaleY;
  const frontW = w * 1.24;
  const frontH = Math.max(26, Math.round(h * 0.34));

  // Card body scorches in place as burn advances bottom -> center -> top, then curls & lifts into cinders
  const bodyStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    const liftU = easeInCubic(ramp(t, 0.44, 1));
    const curlSx = t <= 0.56 ? lerp(1, peakSx, ramp(t, 0.12, 0.56)) : lerp(peakSx, endSx, ramp(t, 0.56, 1));
    const curlSy = t <= 0.56 ? lerp(1, peakSy, ramp(t, 0.12, 0.56)) : lerp(peakSy, endSy, ramp(t, 0.56, 1));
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

  // Amber-to-orange pre-scorch wave marching slightly ahead of the charcoal soot line
  const amberScorchStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return { opacity: 0, transform: [{ translateY: h * 0.49 }, { scaleX: 0.38 }, { scaleY: 0.02 }] };
    }
    const burnFrac = evalInfernoBurnFraction(t);
    const leadS = Math.min(1.16, 0.12 + burnFrac * 1.08);
    const sx = lerp(0.42, 1.14, easeOutCubic(ramp(t, 0, 0.34)));
    const opacity = t <= 0.72 ? lerp(0.32, 0.76, ramp(t, 0, 0.3)) : lerp(0.76, 0, ramp(t, 0.72, 1));
    return {
      opacity,
      transform: [
        { translateY: (h * (1 - leadS)) / 2 },
        { scaleX: sx },
        { scaleY: leadS },
      ],
    };
  });

  // Bottom-pinned rising charred soot mask growing upward & center-out (`y = h -> h*0.5 -> 0`)
  const sootMaskStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return { opacity: 0, transform: [{ translateY: h * 0.49 }, { scaleX: 0.34 }, { scaleY: 0.02 }] };
    }
    const burnFrac = evalInfernoBurnFraction(t);
    const sootS = Math.max(0.02, Math.min(1.12, burnFrac * 1.12));
    const sx = lerp(0.34, 1.12, easeOutCubic(ramp(t, 0, 0.38)));
    const opacity = t <= 0.1 ? lerp(0.45, 0.94, ramp(t, 0, 0.1)) : 0.94;
    return {
      opacity,
      transform: [
        { translateY: (h * (1 - sootS)) / 2 },
        { scaleX: sx },
        { scaleY: sootS },
      ],
    };
  });

  // Jagged glowing orange/gold/white-hot ember burn-front sweeping bottom (`y=h`) -> center -> top (`y=0`)
  const burnFrontStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ translateY: h * 0.5 }, { scaleX: 0.4 }, { scaleY: 0.7 }],
      };
    }
    const burnFrac = evalInfernoBurnFraction(t);
    const burnY = lerp(h * 0.5, -h * 0.54, burnFrac);
    const sx = lerp(0.42, 1.24, easeOutCubic(ramp(t, 0, 0.34)));
    const sy = t <= 0.5 ? lerp(0.76, 1.22, ramp(t, 0, 0.5)) : lerp(1.22, 0.84, ramp(t, 0.5, 1));
    const opacity =
      t <= 0.08
        ? lerp(0.5, 1, ramp(t, 0, 0.08))
        : t <= 0.78
          ? 1
          : lerp(1, 0, easeInCubic(ramp(t, 0.78, 1)));
    return {
      opacity,
      transform: [
        { translateY: burnY },
        { scaleX: sx },
        { scaleY: sy },
      ],
    };
  });

  // Peeling glowing embers & ash wisps rising off the burning edge, scaled by launchScale
  const embersStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ translateX: 0 }, { translateY: h * 0.25 }, { scale: 0.6 }],
      };
    }
    const u = easeOutCubic(t);
    const opacity = t <= 0.2 ? lerp(0, 1, ramp(t, 0, 0.2)) : t <= 0.74 ? 1 : lerp(1, 0, easeInCubic(ramp(t, 0.74, 1)));
    return {
      opacity,
      transform: [
        { translateX: lerp(0, 22 * launchScale, u) },
        { translateY: lerp(h * 0.28, -96 * launchScale, u) },
        { scale: lerp(0.75, 1.28, u) },
      ],
    };
  });

  const flameCrestStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return { opacity: 0, transform: [{ translateY: 16 }, { scale: 0.65 }] };
    }
    const u = easeOutCubic(t);
    const opacity = t <= overlayFade ? lerp(0.7, 0.95, ramp(t, 0, 0.25)) : lerp(0.95, 0, easeInCubic(ramp(t, overlayFade, 1)));
    return {
      opacity,
      transform: [
        { translateY: lerp(16, -34 * launchScale, u) },
        { scale: lerp(0.68, 1.32, u) },
      ],
    };
  });

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, bodyStyle]}>
        <View pointerEvents="none" style={[st.absFill, st.infernoCardClip]}>
          <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />

          {/* Pre-heat amber/orange scorch glow rising just ahead of the burn line */}
          <Animated.View
            pointerEvents="none"
            style={[st.absFill, { backgroundColor: 'rgba(249, 115, 22, 0.52)' }, amberScorchStyle]}
          />

          {/* Rising bottom-to-top center-out charred soot mask */}
          <Animated.View pointerEvents="none" testID="inferno-char-mask" style={[st.absFill, sootMaskStyle]}>
            <Svg width={w} height={h} viewBox="0 0 120 140" preserveAspectRatio="none" pointerEvents="none">
              <Path
                d="M0 140 L0 30 Q30 14 60 2 Q90 14 120 30 L120 140 Z"
                fill="#1C1412"
              />
              <Path
                d="M16 140 L24 72 L44 50 M104 140 L94 78 L74 56 M60 140 L58 34"
                fill="none"
                stroke="#EA580C"
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity={0.72}
              />
              <Path
                d="M36 112 L52 84 M82 118 L68 88"
                fill="none"
                stroke="#FACC15"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity={0.65}
              />
            </Svg>
          </Animated.View>
        </View>
      </Animated.View>

      {/* Jagged glowing orange/gold/white-hot ember burn-front sweeping upward from y=h -> y=0 */}
      <Animated.View
        pointerEvents="none"
        testID="inferno-burn-front"
        style={[
          st.overlayBox,
          { width: frontW, height: frontH, left: (w - frontW) / 2, top: (h - frontH) / 2 },
          burnFrontStyle,
        ]}
      >
        <Svg width={frontW} height={frontH} viewBox="0 0 140 44" preserveAspectRatio="none" pointerEvents="none">
          {/* Bold charcoal ink flame shadow */}
          <Path
            d="M4 38 L14 22 L28 30 L42 12 L56 22 L70 3 L84 22 L98 12 L112 30 L126 22 L136 38 Q70 28 4 38 Z"
            fill={primaryColor}
            stroke={inkColor}
            strokeWidth="4.2"
            strokeLinejoin="round"
          />
          {/* Inner golden flame ridge */}
          <Path
            d="M12 36 L24 24 L38 30 L52 16 L70 9 L88 16 L102 30 L116 24 L128 36 Q70 29 12 36 Z"
            fill={secondaryColor}
          />
          {/* White-hot glowing paper edge ember line */}
          <Path
            d="M16 34 Q42 22 70 18 Q98 22 124 34"
            fill="none"
            stroke={WHITE_HOT}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>

      {/* Peeling glowing embers & ash wisps rising off the burning edge */}
      <Animated.View
        pointerEvents="none"
        testID="inferno-embers"
        style={[st.overlayBox, { width: w * 1.4, height: h * 1.2, left: -w * 0.2, top: -h * 0.1 }, embersStyle]}
      >
        <Svg width={w * 1.4} height={h * 1.2} viewBox="0 0 140 140" pointerEvents="none">
          <Polygon points="28,74 35,66 40,76 32,82" fill="#29150E" stroke={inkColor} strokeWidth="2" />
          <Polygon points="104,64 114,56 118,68 108,72" fill="#29150E" stroke={inkColor} strokeWidth="2" />
          <Polygon points="66,34 74,24 80,36 70,42" fill={primaryColor} stroke={inkColor} strokeWidth="2" />
          <Circle cx="46" cy="48" r="4.2" fill={secondaryColor} stroke={inkColor} strokeWidth="1.8" />
          <Circle cx="92" cy="42" r="3.6" fill={coreColor} stroke={inkColor} strokeWidth="1.8" />
          <Circle cx="58" cy="18" r="3" fill={WHITE_HOT} stroke={primaryColor} strokeWidth="1.4" />
          <Circle cx="84" cy="24" r="2.6" fill={secondaryColor} />
        </Svg>
      </Animated.View>

      {/* Rising comic flame crest */}
      <Animated.View pointerEvents="none" style={[st.overlayBox, { width: w * 1.24, height: h * 1.18, left: -w * 0.12, top: -h * 0.1 }, flameCrestStyle]}>
        <DestructionOverlaySvg
          overlay={spec.overlay}
          width={w * 1.24}
          height={h * 1.18}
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
/* Mode 4b: High-Velocity Screen-Shoot (`pinball-ricochet`, `chain`, `sonic`) */
/* -------------------------------------------------------------------------- */

const PinballShootDestruction: React.FC<SubDestructionProps> = ({
  p,
  shiftStartT,
  launchScale,
  edgeBounce,
  originX,
  originY,
  stageW,
  stageH,
  spec,
  ghostCard,
  w,
  h,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  const id = spec.id;
  const canBounce = edgeBounce && stageW > w && stageH > h;
  const cardHalfX = w * 0.46;
  const cardHalfY = h * 0.46;
  const isSonic = id === 'sonic-bass';
  const isChain = id === 'chain-yank';
  const impactEnd = spec.timings.impactEndT; // 0.22 punchy squash/compression window
  const peakT = spec.timings.peakT;
  const fadeStart = spec.timings.fadeStartT;
  const overlayFade = spec.timings.overlayFadeT;
  const antSx = spec.motion.anticipationScaleX;
  const antSy = spec.motion.anticipationScaleY;
  const peakSx = spec.motion.peakScaleX;
  const peakSy = spec.motion.peakScaleY;
  const endSx = spec.motion.endScaleX;
  const endSy = spec.motion.endScaleY;
  const endTx = spec.motion.endTranslateX * launchScale;
  const endTy = spec.motion.endTranslateY * launchScale;
  const endRot = spec.motion.endRotateDeg * (1 + 0.25 * (launchScale - 1));
  const ovStart = spec.motion.overlayStartScale;
  const ovEnd = spec.motion.overlayEndScale;
  const ovRot = spec.motion.overlayRotateDeg;

  const launchAngleDeg = (Math.atan2(spec.motion.endTranslateY, spec.motion.endTranslateX) * 180) / Math.PI;
  const streakLen = Math.round(Math.max(w, h) * 1.45);
  const streakH = Math.round(Math.min(w, h) * 0.9);
  const streakScaleMax = 1.35 * Math.min(1.85, launchScale);

  const bodyStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));

    if (t <= impactEnd) {
      const u = easeOutCubic(ramp(t, 0, impactEnd));
      const recoilX = isSonic ? 0 : isChain ? 0 : lerp(0, -10, u);
      const recoilY = isSonic ? lerp(0, 12, u) : isChain ? 0 : lerp(0, 6, u);
      const recoilRot = isSonic ? 0 : isChain ? lerp(0, 6, u) : lerp(0, -10, u);
      return {
        opacity,
        transform: [
          { translateX: recoilX },
          { translateY: recoilY },
          { scaleX: lerp(1, antSx, u) },
          { scaleY: lerp(1, antSy, u) },
          { rotate: `${recoilRot}deg` },
        ],
      };
    }

    const shootU = easeOutCubic(ramp(t, impactEnd, 1));
    const startX = isSonic ? 0 : isChain ? 0 : -10;
    const startY = isSonic ? 12 : isChain ? 0 : 6;
    const startRot = isSonic ? 0 : isChain ? 6 : -10;

    let sx: number;
    let sy: number;
    if (t <= peakT) {
      const reboundU = easeOutCubic(ramp(t, impactEnd, peakT));
      sx = lerp(antSx, peakSx, reboundU);
      sy = lerp(antSy, peakSy, reboundU);
    } else {
      const tailU = ramp(t, peakT, 1);
      sx = lerp(peakSx, endSx, tailU);
      sy = lerp(peakSy, endSy, tailU);
    }

    const rawTx = lerp(startX, endTx, shootU);
    const rawTy = lerp(startY, endTy, shootU);
    const tx = canBounce ? bounceDelta1D(originX, rawTx, cardHalfX, stageW) : rawTx;
    const ty = canBounce ? bounceDelta1D(originY, rawTy, cardHalfY, stageH) : rawTy;
    const spinFlip = canBounce
      ? bounceSpinSign(originX, rawTx, cardHalfX, stageW) * bounceSpinSign(originY, rawTy, cardHalfY, stageH)
      : 1;

    return {
      opacity,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scaleX: sx },
        { scaleY: sy },
        { rotate: `${lerp(startRot, endRot, shootU) * spinFlip}deg` },
      ],
    };
  });

  // Crisp comic speed-streak lines trailing behind the launched card along its flight vector
  const streakStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (t < impactEnd) {
      return {
        opacity: 0,
        transform: [
          { translateX: 0 },
          { translateY: 0 },
          { rotate: `${launchAngleDeg}deg` },
          { scaleX: 0.25 },
        ],
      };
    }
    const u = easeOutCubic(ramp(t, impactEnd, 1));
    const opacity = t <= 0.62 ? lerp(0.95, 1, ramp(t, impactEnd, 0.36)) : lerp(1, 0, easeInCubic(ramp(t, 0.62, 0.98)));
    return {
      opacity,
      transform: [
        { translateX: endTx * 0.42 * u },
        { translateY: endTy * 0.42 * u },
        { rotate: `${launchAngleDeg}deg` },
        { scaleX: lerp(0.35, streakScaleMax, u) },
      ],
    };
  });

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return {
        opacity: 0,
        transform: [{ scale: ovStart }, { rotate: '0deg' }],
      };
    }
    const u = easeOutCubic(t);
    const opacity = t <= overlayFade ? lerp(0.88, 1, ramp(t, 0, 0.2)) : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 1)));
    return {
      opacity,
      transform: [{ scale: lerp(ovStart, ovEnd, u) }, { rotate: `${ovRot * u}deg` }],
    };
  });

  return (
    <>
      {/* Trailing comic speed-streak lines behind the violently launched card */}
      <Animated.View
        pointerEvents="none"
        testID="pinball-speed-streaks"
        style={[
          st.overlayBox,
          { width: streakLen, height: streakH, left: (w - streakLen) / 2, top: (h - streakH) / 2 },
          streakStyle,
        ]}
      >
        <Svg width={streakLen} height={streakH} viewBox="0 0 160 80" preserveAspectRatio="none" pointerEvents="none">
          <Line x1="8" y1="18" x2="146" y2="18" stroke={inkColor} strokeWidth="7" strokeLinecap="round" />
          <Line x1="10" y1="18" x2="144" y2="18" stroke={secondaryColor} strokeWidth="3.4" strokeLinecap="round" />
          <Line x1="2" y1="40" x2="156" y2="40" stroke={inkColor} strokeWidth="10" strokeLinecap="round" />
          <Line x1="4" y1="40" x2="154" y2="40" stroke={primaryColor} strokeWidth="5.6" strokeLinecap="round" />
          <Line x1="18" y1="40" x2="152" y2="40" stroke={WHITE_HOT} strokeWidth="2.4" strokeLinecap="round" />
          <Line x1="14" y1="62" x2="142" y2="62" stroke={inkColor} strokeWidth="7" strokeLinecap="round" />
          <Line x1="16" y1="62" x2="140" y2="62" stroke={coreColor} strokeWidth="3.4" strokeLinecap="round" />
        </Svg>
      </Animated.View>

      {/* Violently launched whole card */}
      <Animated.View pointerEvents="none" testID="pinball-shot-card" style={[st.absFill, bodyStyle]}>
        <Card card={ghostCard} onClick={noop} disabled={false} effects={false} isPaused />
      </Animated.View>

      {/* Origin impact ring / X-chain clamp / bass shockwave */}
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
/* Mode 4c: 3D Coin-Flip Launch (`coin-mint`)                                 */
/* -------------------------------------------------------------------------- */

const CoinMintDestruction: React.FC<SubDestructionProps> = ({
  p,
  shiftStartT,
  launchScale,
  spec,
  ghostCard,
  w,
  h,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  const flipCross = spec.timings.impactEndT; // 0.26
  const peakT = spec.timings.peakT; // 0.62
  const fadeStart = spec.timings.fadeStartT; // 0.78
  const launchX = spec.motion.endTranslateX * launchScale;
  const launchY = spec.motion.endTranslateY * launchScale;
  const endRot = spec.motion.endRotateDeg * (1 + 0.2 * (launchScale - 1));

  const cardFlipStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    // Card flips edge-on from scaleX=1 -> 0.08 across [0..flipCross] while starting upward toss
    const u = ramp(t, 0, flipCross);
    const sx = lerp(1, 0.08, u);
    const sy = lerp(1, 1.08, u);
    const tx = lerp(0, launchX * 0.24, u);
    const ty = lerp(0, launchY * 0.3, u);
    return {
      opacity: t < flipCross ? 1 : 0,
      transform: [{ translateX: tx }, { translateY: ty }, { scaleX: sx }, { scaleY: sy }],
    };
  });

  const coinFaceStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (t < flipCross) {
      return {
        opacity: 0,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scaleX: 0.08 }, { scaleY: 1 }, { rotate: '0deg' }],
      };
    }
    const opacity = t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, 1)));
    let sx: number;
    let sy: number;
    if (t <= peakT) {
      // Unfolds past edge-on into full gleaming gold coin (`0.08 -> -1.0`)
      const u = easeOutCubic(ramp(t, flipCross, peakT));
      sx = lerp(0.08, -1.0, u);
      sy = lerp(1.08, 1.16, u);
    } else {
      // Second golden flash-flip (`-1.0 -> 0.16`) as it arcs upward/diagonally
      const u = easeInCubic(ramp(t, peakT, 1));
      sx = lerp(-1.0, 0.16, u);
      sy = lerp(1.16, 1.04, u);
    }
    const flyU = easeOutCubic(ramp(t, flipCross, 1));
    const arcLift = Math.sin(flyU * Math.PI) * -22 * launchScale;
    const tx = lerp(launchX * 0.24, launchX, flyU);
    const ty = lerp(launchY * 0.3, launchY, flyU) + arcLift;
    return {
      opacity,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scaleX: sx },
        { scaleY: sy },
        { rotate: `${endRot * flyU}deg` },
      ],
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

      {/* Transformed gleaming golden coin medallion flipping upward/diagonally */}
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
/* Mode 4d: Tri-Ghost Neon Echo Fan (`echo-ripple`)                           */
/* -------------------------------------------------------------------------- */

const EchoRippleDestruction: React.FC<SubDestructionProps> = ({
  p,
  shiftStartT,
  launchScale,
  spec,
  ghostCard,
  w,
  h,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
}) => {
  const spreadX = spec.motion.pieceSpreadX * launchScale;
  const spreadY = spec.motion.pieceSpreadY * launchScale;
  const coreTx = spec.motion.endTranslateX * launchScale;
  const coreTy = spec.motion.endTranslateY * launchScale;
  const ghost1Max = spec.motion.peakScaleX;
  const ghost2Max = spec.motion.peakScaleY;

  const coreStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = t <= 0.48 ? 1 : lerp(1, 0, easeInCubic(ramp(t, 0.48, 0.9)));
    const u = easeOutCubic(t);
    const scale =
      t <= 0.2
        ? lerp(1, 1.12, easeOutCubic(ramp(t, 0, 0.2)))
        : lerp(1.12, 0.7, easeInCubic(ramp(t, 0.2, 0.9)));
    return {
      opacity,
      transform: [
        { translateX: coreTx * u },
        { translateY: coreTy * u },
        { scale },
        { rotate: `${-14 * u}deg` },
      ],
    };
  });

  // Staggered translucent neon echo ghost #1 (upper-right fan)
  const echo1Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeOutCubic(ramp(t, 0.04, 0.88));
    const opacity =
      t < 0.04
        ? 0
        : t <= 0.26
          ? lerp(0, 0.78, ramp(t, 0.04, 0.26))
          : lerp(0.78, 0, easeInCubic(ramp(t, 0.26, 0.9)));
    return {
      opacity,
      transform: [
        { translateX: spreadX * 1.05 * u },
        { translateY: -spreadY * 0.92 * u },
        { scale: lerp(1, ghost1Max, u) },
        { rotate: `${18 * u}deg` },
      ],
    };
  });

  // Staggered translucent neon echo ghost #2 (lower-left fan)
  const echo2Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeOutCubic(ramp(t, 0.14, 0.96));
    const opacity =
      t < 0.14
        ? 0
        : t <= 0.36
          ? lerp(0, 0.68, ramp(t, 0.14, 0.36))
          : lerp(0.68, 0, easeInCubic(ramp(t, 0.36, 0.96)));
    return {
      opacity,
      transform: [
        { translateX: -spreadX * 1.15 * u },
        { translateY: spreadY * 0.76 * u },
        { scale: lerp(1, ghost2Max, u) },
        { rotate: `${-22 * u}deg` },
      ],
    };
  });

  // Staggered translucent neon echo ghost #3 (high sweeping outer fan)
  const echo3Style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeOutCubic(ramp(t, 0.24, 1));
    const opacity =
      t < 0.24
        ? 0
        : t <= 0.46
          ? lerp(0, 0.56, ramp(t, 0.24, 0.46))
          : lerp(0.56, 0, easeInCubic(ramp(t, 0.46, 1)));
    return {
      opacity,
      transform: [
        { translateX: spreadX * 0.48 * u },
        { translateY: -spreadY * 1.42 * u },
        { scale: lerp(1, ghost2Max + 0.12, u) },
        { rotate: `${12 * u}deg` },
      ],
    };
  });

  const ringStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) {
      return { opacity: 0, transform: [{ scale: 0.76 }] };
    }
    const u = easeOutCubic(t);
    const opacity = t <= 0.52 ? lerp(0.85, 1, ramp(t, 0, 0.28)) : lerp(1, 0, ramp(t, 0.52, 1));
    return {
      opacity,
      transform: [{ scale: lerp(0.76, 1.62, u) }],
    };
  });

  return (
    <>
      {/* Staggered translucent neon echo copy #3 (outermost fan) */}
      <Animated.View
        pointerEvents="none"
        testID="echo-ghost-3"
        style={[
          st.absFill,
          st.echoGhostFrame,
          { borderColor: coreColor, backgroundColor: `${primaryColor}24` },
          echo3Style,
        ]}
      />
      {/* Staggered translucent neon echo copy #2 */}
      <Animated.View
        pointerEvents="none"
        testID="echo-ghost-2"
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
        testID="echo-ghost-1"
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
  weaponName,
  weaponRarity,
  icon,
  damage,
  isFinishingBlow = false,
  edgeBounce = false,
  stageRect,
  stageSize,
  suppressEmbeddedIcon = false,
  ms,
  broken,
  reduced,
}) => {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;
  const finisherMult = useFinisherDamageMult();
  const spec = DESTRUCTION_STYLE_SPECS[styleKind] ?? DESTRUCTION_STYLE_SPECS['shatter-blast'];
  const w = Math.max(1, rect.w);
  const h = Math.max(1, rect.h);
  const launchScale = cardLaunchScaleForDamage(damage, isFinishingBlow, finisherMult);
  const originX = (stageRect ? stageRect.x : rect.x) + w * 0.5;
  const originY = (stageRect ? stageRect.y : rect.y) + h * 0.5;
  const stageW = stageSize?.w ?? 0;
  const stageH = stageSize?.h ?? 0;

  // Strictly obey FX_BUDGET.ghostBreakMs (<= 160 ms collateral, <= 240 ms throw) — 0 ms added!
  const allowThrowCeiling = ms > FX_BUDGET.ghostBreakMs.shatter;
  const durationMs = isReduced
    ? Math.min(clampDestructionMs(ms, allowThrowCeiling), ACCESSIBLE.fadeMs)
    : clampDestructionMs(ms, allowThrowCeiling);

  // When a weapon artwork or fallback `icon` is provided, hold physical break across `0..0.34` (~54 ms on 160 ms)
  // while the card trembles in anticipation under the top-stacked or embedded `<WeaponIconStamp>`.
  const hasIconMorph = Boolean(weaponName || icon) && !isReduced;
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

  const subProps: SubDestructionProps = {
    p,
    shiftStartT,
    launchScale,
    edgeBounce: Boolean(edgeBounce),
    originX,
    originY,
    stageW,
    stageH,
    spec,
    ghostCard,
    w,
    h,
    primaryColor,
    secondaryColor,
    coreColor,
    inkColor,
  };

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
          {spec.id === 'inferno-char' ? (
            <InfernoCharDestruction {...subProps} />
          ) : spec.id === 'pinball-ricochet' || spec.id === 'chain-yank' || spec.id === 'sonic-bass' ? (
            <PinballShootDestruction {...subProps} />
          ) : spec.id === 'vortex-abyss' || spec.id === 'magnet-collapse' ? (
            <VortexTearDestruction {...subProps} />
          ) : spec.id === 'coin-mint' ? (
            <CoinMintDestruction {...subProps} />
          ) : spec.id === 'echo-ripple' ? (
            <EchoRippleDestruction {...subProps} />
          ) : spec.mode === 'quad-shatter' ? (
            <QuadShatterDestruction {...subProps} />
          ) : spec.mode === 'scanline-bands' ? (
            <ScanlineBandsDestruction {...subProps} />
          ) : (
            <SplitHalvesDestruction {...subProps} />
          )}
        </Animated.View>
      )}

      {broken && (weaponName || icon) && !suppressEmbeddedIcon && (
        <WeaponIconStamp
          rect={{ x: 0, y: 0, w, h }}
          weaponName={weaponName}
          weaponRarity={weaponRarity}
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
  infernoCardClip: {
    borderRadius: RADIUS.module,
    overflow: 'hidden',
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
