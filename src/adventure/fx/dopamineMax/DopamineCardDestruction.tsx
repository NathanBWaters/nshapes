/**
 * Physical Card-Destruction Choreography Component for TrioEvo "Dopamine Max" mode.
 * Pure GPU `transform`/`opacity` worklets, zero worklet allocations, `cancelAnimation` cleanup.
 */
import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { Svg, Circle, G, Line, Path, Polygon, Rect as SvgRect } from 'react-native-svg';
import { StaticCardFace } from '@/components/Card';
import type { IconName } from '@/components/Icon';
import type { Card as CardType, WeaponRarity } from '@/types';
import { cardColorHex, getColorblindMode } from '@/utils/cardColors';
import { getCardStockBackground } from '@/utils/cardVisuals';
import { RADIUS } from '@/utils/colors';
import { useFinisherDamageMult } from '@/utils/fxSettingsStorage';
import { ACCESSIBLE, EASE, stayTiming } from '@/utils/motion';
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
const WHITE_HOT = '#FFF8E4';
const PAPER_SHADOW = 'rgba(44, 28, 16, 0.26)';

export const ICON_STAMP_BREAK_SHIFT_T = 0.34;
export const CARD_ICON_STAMP_MS = 85;

export interface DopamineCardDestructionProps {
  rect: Rect;
  card: CardType;
  styleKind: CardDestructionStyle;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor?: string;
  weaponName?: string | null;
  weaponRarity?: WeaponRarity;
  icon?: IconName;
  damage?: number;
  isFinishingBlow?: boolean;
  edgeBounce?: boolean;
  stageRect?: Rect;
  stageSize?: { w: number; h: number };
  suppressEmbeddedIcon?: boolean;
  ms: number;
  broken: boolean;
  reduced?: boolean;
}

/* ─── Zero-Allocation Pure Scalar Worklet Math ────────────────────────────── */

const clamp01 = (v: number): number => { 'worklet'; return v < 0 ? 0 : v > 1 ? 1 : v; };
const lerp = (a: number, b: number, u: number): number => { 'worklet'; return a + (b - a) * u; };
const ramp = (t: number, s: number, e: number): number => { 'worklet'; return e <= s ? (t >= e ? 1 : 0) : clamp01((t - s) / (e - s)); };
const easeOutCubic = (u: number): number => { 'worklet'; const inv = 1 - clamp01(u); return 1 - inv * inv * inv; };
const easeInCubic = (u: number): number => { 'worklet'; const c = clamp01(u); return c * c * c; };
const easeOutBack = (u: number): number => { 'worklet'; const c = clamp01(u) - 1; return 1 + c * c * (2.70158 * c + 1.70158); };
const fadeOutTail = (t: number, fadeStart: number, fadeEnd = 1): number => {
  'worklet';
  return t <= fadeStart ? 1 : lerp(1, 0, easeInCubic(ramp(t, fadeStart, fadeEnd)));
};
const cardXf = (opacity: number, tx: number, ty: number, sx: number, sy: number, rotDeg: number) => {
  'worklet';
  return {
    opacity,
    transform: [
      { translateX: tx }, { translateY: ty },
      { scaleX: sx }, { scaleY: sy },
      { rotate: `${rotDeg}deg` },
    ],
  };
};

export const mapBreakProgress = (raw: number, shiftStartT: number): number => {
  'worklet';
  if (shiftStartT <= 0) return clamp01(raw);
  return raw <= shiftStartT ? 0 : clamp01((raw - shiftStartT) / (1 - shiftStartT));
};
export const evalAnticipationTrembleX = (raw: number, shiftStartT: number): number => {
  'worklet';
  if (shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT) return 0;
  const u = raw / shiftStartT;
  return Math.sin(u * Math.PI * 4) * 3.2 * (1 - 0.15 * u);
};
export const evalAnticipationTrembleY = (raw: number, shiftStartT: number): number => {
  'worklet';
  return shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT ? 0 : Math.sin((raw / shiftStartT) * Math.PI * 2) * 1.4;
};
export const evalAnticipationScaleX = (raw: number, shiftStartT: number): number => {
  'worklet';
  return shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT ? 1 : 1 + 0.045 * Math.sin((raw / shiftStartT) * Math.PI);
};
export const evalAnticipationScaleY = (raw: number, shiftStartT: number): number => {
  'worklet';
  return shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT ? 1 : 1 - 0.035 * Math.sin((raw / shiftStartT) * Math.PI);
};
export const evalAnticipationRotateDeg = (raw: number, shiftStartT: number): number => {
  'worklet';
  return shiftStartT <= 0 || raw <= 0 || raw >= shiftStartT ? 0 : Math.sin((raw / shiftStartT) * Math.PI * 4) * 2.4;
};
export const evalInfernoBurnFraction = (t: number): number => {
  'worklet';
  const r = ramp(t, 0, 0.84);
  return clamp01(0.35 * r + 0.65 * easeOutCubic(r));
};

/* ─── Bespoke Comic-Inked SVG Impact Overlays (All 16 Signatures) ─────────── */

type ColorTok = 'p' | 's' | 'c' | 'w' | 'sh' | (string & {});
type SvgNode =
  | readonly ['poly', string, ColorTok, ColorTok?, number?, number?]
  | readonly ['line', number, number, number, number, ColorTok, number, number?]
  | readonly ['circ', number, number, number, ColorTok, ColorTok?, number?]
  | readonly ['path', string, ColorTok, ColorTok?, number?, string?];

const resolveTok = (tok: ColorTok | undefined, p: string, s: string, c: string): string | undefined =>
  tok === 'p' ? p : tok === 's' ? s : tok === 'c' ? c : tok === 'w' ? WHITE_HOT : tok === 'sh' ? PAPER_SHADOW : tok;

const CHAIN_X = [-8, 18, 46, 74, 100] as const;
const diamondPts = (cx: number, cy: number, r: number) => `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;

const OVERLAY_SHAPES: Exclude<Record<DestructionOverlayKind, readonly SvgNode[]>, never> = {
  'slash-line': [
    ['poly', '6,117 60,67 118,29 64,79', 'sh'], ['poly', '4,114 58,64 116,26 62,76', 'w'],
    ['line', 6, 112, 114, 28, 'p', 7.5], ['line', 8, 110, 112, 30, 'w', 3.5],
    ['poly', '62,48 66,67 84,72 66,77 62,96 58,77 40,72 58,67', 'sh'],
    ['poly', '60,46 64,65 82,70 64,75 60,94 56,75 38,70 56,65', 'w'],
  ],
  'blast-fracture': [
    ['poly', '63.5,16 73.5,48 105.5,38 83.5,67 112.5,84 80.5,88 86.5,124 63.5,95 40.5,124 46.5,88 14.5,84 43.5,67 21.5,38 53.5,48', 'rgba(55, 32, 12, 0.34)'],
    ['poly', '60,12 70,44 102,34 80,63 109,80 77,84 83,120 60,91 37,120 43,84 11,80 40,63 18,34 50,44', 'w'],
    ['poly', '62.5,24 71,51 98,43 79,67 103,82 75,85 80,115 62.5,91 45,115 50,85 22,82 46,67 27,43 54,51', 'rgba(55, 32, 12, 0.34)'],
    ['poly', '60,21 68.5,48 95.5,40 76.5,64 100.5,79 72.5,82 77.5,112 60,88 42.5,112 47.5,82 19.5,79 43.5,64 24.5,40 51.5,48', '#C93B36'],
    ['poly', '62,36 69,58 91,53 75,70 93,85 71,83 74,106 62,87 50,106 53,83 31,85 49,70 33,53 55,58', 'rgba(55, 32, 12, 0.32)'],
    ['poly', '60,34 67,56 89,51 73,68 91,83 69,81 72,104 60,85 48,104 51,81 29,83 47,68 31,51 53,56', '#EE832B'],
    ['poly', '61.4,48 66.4,63 81.4,60 70.4,72 79.4,85 65.4,80 61.4,96 57.4,80 43.4,85 52.4,72 41.4,60 56.4,63', 'rgba(55, 32, 12, 0.28)'],
    ['poly', '60,46 65,61 80,58 69,70 78,83 64,78 60,94 56,78 42,83 51,70 40,58 55,61', '#FCE172'],
    ['circ', 60, 70, 8, 'w'],
  ],
  'laser-seam': [
    ['line', 0, 62, 120, 62, '#2BA8D9', 5.5, 0.9], ['line', 0, 78, 120, 78, '#D94826', 5.5, 0.9],
    ['line', 0, 72.5, 120, 72.5, 'sh', 10], ['line', 0, 70, 120, 70, 'w', 9],
    ['line', 0, 70, 120, 70, 'p', 6], ['line', 0, 70, 120, 70, 'w', 2.8],
    ['poly', '62,44 69,66 100,72 69,78 62,100 55,78 24,72 55,66', 'sh'],
    ['poly', '60,42 67,64 98,70 67,76 60,98 53,76 22,70 53,64', 'w'],
  ],
  'flame-char': [
    ['path', 'M62 10 C82 32 106 58 100 92 C96 116 79 130 62 130 C40 130 20 112 22 82 C24 58 38 46 38 26 C48 36 55 22 62 10 Z', 'sh'],
    ['path', 'M60 8 C80 30 104 56 98 90 C94 114 77 128 60 128 C38 128 18 110 20 80 C22 56 36 44 36 24 C46 34 53 20 60 8 Z', 'w'],
    ['path', 'M60 13 C77 34 98 58 93 88 C89 110 74 123 60 123 C41 123 24 107 26 80 C28 59 40 48 40 31 C49 40 54 27 60 13 Z', 's'],
    ['path', 'M61 36 C75 54 85 73 80 96 C76 112 68 120 59 120 C45 120 34 107 37 88 C39 71 51 56 61 36 Z', 'p'],
    ['path', 'M60 66 C69 78 73 92 67 108 C64 114 56 114 51 108 C45 97 49 80 60 66 Z', '#FFE066'],
    ['path', 'M60 86 C65 93 66 101 63 108 C61 111 58 111 56 108 C53 102 55 93 60 86 Z', 'c'],
    ['poly', diamondPts(22, 34, 7), '#FFE066'], ['poly', diamondPts(98, 28, 6), 'p'], ['poly', diamondPts(82, 16, 4.5), 'w'],
  ],
  'bumper-ring': [
    ['poly', '62,25 71,52 99,43 79,67 104,81 76,84 81,115 62,90 43,115 48,84 20,81 45,67 25,43 53,52', 'sh'],
    ['poly', '60,23 69,50 97,41 77,65 102,79 74,82 79,113 60,88 41,113 46,82 18,79 43,65 23,41 51,50', 'w'],
    ['poly', '60,31 67,54 90,47 74,66 94,78 70,80 74,105 60,85 46,105 50,80 26,78 46,66 30,47 53,54', 'p'],
    ['poly', '60,44 65,60 80,57 69,69 78,82 64,77 60,92 56,77 42,82 51,69 40,57 55,60', 's'],
    ['path', 'M74 36 L100 24 L94 50', 'none', 'sh', 6], ['path', 'M72 34 L98 22 L92 48', 'none', 'w', 4],
    ['circ', 60, 70, 8, 'c'],
  ],
  'frost-hex': [
    ['poly', '62,26 70,54 98,46 78,70 98,94 70,86 62,114 54,86 26,94 46,70 26,46 54,54', 'sh'],
    ['poly', '60,24 68,52 96,44 76,68 96,92 68,84 60,112 52,84 24,92 44,68 24,44 52,52', 'w'],
    ['poly', '60,34 66,56 88,50 72,68 88,86 66,80 60,102 54,80 32,86 48,68 32,50 54,56', 's'],
    ['line', 60, 10, 60, 130, 'w', 3.2], ['line', 14, 42, 106, 98, 'w', 3.2], ['line', 106, 42, 14, 98, 'w', 3.2],
    ['poly', '24,22 27,29 34,32 27,35 24,42 21,35 14,32 21,29', 'w'],
    ['poly', '96,98 99,105 106,108 99,111 96,118 93,111 86,108 93,105', 'w'],
  ],
  'confetti-pop': [
    ['poly', '62.5,20.5 72.5,50.5 104.5,40.5 82.5,66.5 112.5,78.5 80.5,86.5 94.5,118.5 62.5,96.5 30.5,118.5 44.5,86.5 12.5,78.5 42.5,66.5 20.5,40.5 52.5,50.5', 'sh'],
    ['poly', '60,18 70,48 102,38 80,64 110,76 78,84 92,116 60,94 28,116 42,84 10,76 40,64 18,38 50,48', 'w'],
    ['poly', '61.5,26.5 70,51.5 96,43.5 77.5,65.5 101.5,76.5 75.5,83.5 86.5,108.5 61.5,90.5 36.5,108.5 47.5,83.5 21.5,76.5 45.5,65.5 27,43.5 53,51.5', 'rgba(44, 28, 16, 0.2)'],
    ['poly', '60,24 68.5,49 94.5,41 76,63 100,74 74,81 85,106 60,88 35,106 46,81 20,74 44,63 25.5,41 51.5,49', 'p'],
    ['poly', '61,37.5 68,59.5 91,57.5 73,73.5 83,95.5 61,83.5 39,95.5 49,73.5 31,57.5 54,59.5', 'rgba(44, 28, 16, 0.18)'],
    ['poly', '60,36 67,58 90,56 72,72 82,94 60,82 38,94 48,72 30,56 53,58', 's'],
    ...([[20, 22, '#246960'], [100, 24, '#FAD54A'], [18, 108, '#D94826'], [100, 106, '#F29D2E']] as const).flatMap<SvgNode>(([cx, cy, f]) => [
      ['poly', diamondPts(cx + 1.5, cy + 2, 10), 'sh'],
      ['poly', diamondPts(cx, cy, 10), 'w'],
      ['poly', diamondPts(cx, cy, 5.5), f],
    ]),
    ['circ', 60, 70, 8, 'w'],
  ],
  'x-chains': [
    ['poly', '62,54 66,68 80,72 66,76 62,90 58,76 44,72 58,68', 'sh'],
    ['poly', '60,52 64,66 78,70 64,74 60,88 56,74 42,70 56,66', 'w'],
  ],
  'dipole-brackets': [
    ['path', 'M42 26 L18 26 L18 118 L42 118', 'none', 'sh', 10], ['path', 'M40 24 L16 24 L16 116 L40 116', 'none', '#D94826', 6.5],
    ['path', 'M82 26 L106 26 L106 118 L82 118', 'none', 'sh', 10], ['path', 'M80 24 L104 24 L104 116 L80 116', 'none', '#2B79B8', 6.5],
    ['path', 'M26 48 Q60 28 94 48', 'none', 'w', 2.8, '6 4'], ['path', 'M26 92 Q60 112 94 92', 'none', 'w', 2.8, '6 4'],
    ['poly', '62,44 68,66 90,72 68,78 62,100 56,78 34,72 56,66', 'sh'],
    ['poly', '60,42 66,64 88,70 66,76 60,98 54,76 32,70 54,64', 'w'],
  ],
  'mirror-seam': [
    ['poly', '14,18 36,18 18,122 4,122', '#E0F2FE', undefined, undefined, 0.45],
    ['poly', '92,18 110,18 96,122 78,122', '#F3E8FF', undefined, undefined, 0.45],
    ['line', 62, 6, 62, 138, 'sh', 8.5], ['line', 60, 4, 60, 136, '#CBD5E1', 6], ['line', 60, 6, 60, 134, 'w', 2.6],
    ['path', 'M60 44 L44 34 M60 72 L78 62 M60 98 L46 108', 'none', 'w', 2.2],
    ['poly', '62,56 66,68 78,72 66,76 62,88 58,76 46,72 58,68', 'sh'],
    ['poly', '60,54 64,66 76,70 64,74 60,86 56,74 44,70 56,66', 'w'],
  ],
  'occult-seal': [
    ['circ', 62, 72, 44, 'sh'], ['circ', 60, 70, 44, 'rgba(54, 41, 32, 0.24)', 's', 4],
    ['poly', '60,26 96,90 24,90', 'none', 'p', 3.5], ['poly', '60,114 96,50 24,50', 'none', 'p', 3.5],
    ['circ', 60, 70, 14, 'p'], ['circ', 60, 70, 6, 'w'],
  ],
  'gold-coin': [
    ['circ', 62.5, 73.5, 46, 'sh'], ['circ', 60, 70, 46, '#C98A1A'], ['circ', 60, 70, 39, '#F2B93B'], ['circ', 60, 70, 30, '#FAD54A'],
    ['poly', '60,46 66,62 84,64 70,74 75,92 60,82 45,92 50,74 36,64 54,62', '#D4941A'],
    ['line', 34, 42, 48, 28, 'w', 4.5], ['line', 42, 50, 54, 38, 'w', 2.5, 0.85],
  ],
  'clock-dial': [
    ['circ', 62, 72, 44, 'none', 'sh', 6], ['circ', 60, 70, 44, 'rgba(207, 230, 247, 0.34)', 'p', 4.2],
    ['line', 60, 30, 60, 38, 'w', 3.2], ['line', 60, 102, 60, 110, 'w', 3.2],
    ['line', 20, 70, 28, 70, 'w', 3.2], ['line', 92, 70, 100, 70, 'w', 3.2],
    ['line', 60, 70, 60, 40, 'w', 4], ['line', 60, 70, 38, 58, 's', 3.6], ['circ', 60, 70, 5.5, 'w'],
  ],
  'echo-rings': [
    ['poly', '62.5,24 71,52 99,44 79,68 104,82 76,86 81,116 62.5,91 44,116 49,86 21,82 46,68 26,44 54,52', 'rgba(55, 32, 12, 0.32)'],
    ['poly', '60,21 68.5,49 96.5,41 76.5,65 101.5,79 73.5,83 78.5,113 60,88 41.5,113 46.5,83 18.5,79 43.5,65 23.5,41 51.5,49', 'w'],
    ['poly', '60,30 67,54 90,48 74,67 94,79 70,81 74,105 60,86 46,105 50,81 26,79 46,67 30,48 53,54', 's'],
    ['poly', '60,44 65,61 80,58 69,70 78,82 64,78 60,92 56,78 42,82 51,70 40,58 55,61', 'p'],
    ['circ', 60, 70, 9, 'w'],
  ],
  'bass-ring': [
    ['poly', '62.5,18 72,49 102,40 80,66 108,82 78,86 84,118 62.5,92 41,118 47,86 17,82 45,66 23,40 53,49', 'rgba(55, 32, 12, 0.34)'],
    ['poly', '60,15 69.5,46 99.5,37 77.5,63 105.5,79 75.5,83 81.5,115 60,89 38.5,115 44.5,83 14.5,79 42.5,63 20.5,37 50.5,46', 'w'],
    ['poly', '60,26 68,52 93,45 75,66 98,79 72,82 76,108 60,87 44,108 48,82 22,79 45,66 27,45 52,52', 'p'],
    ['poly', '60,40 66,59 84,55 71,69 81,84 65,79 60,96 55,79 39,84 49,69 36,55 54,59', 's'],
    ['circ', 60, 70, 9, 'c'],
  ],
  'petal-halo': [
    ['path', 'M62 68 C44 48 44 20 62 8 C80 20 80 48 62 68 Z', 'sh'], ['path', 'M62 76 C44 96 44 124 62 136 C80 124 80 96 62 76 Z', 'sh'],
    ['path', 'M58 72 C40 54 18 54 8 72 C18 90 40 90 58 72 Z', 'sh'], ['path', 'M66 72 C84 54 106 54 116 72 C106 90 84 90 66 72 Z', 'sh'],
    ['path', 'M60 66 C42 46 42 18 60 6 C78 18 78 46 60 66 Z', 'p'], ['path', 'M60 74 C42 94 42 122 60 134 C78 122 78 94 60 74 Z', 'p'],
    ['path', 'M56 70 C38 52 16 52 6 70 C16 88 38 88 56 70 Z', 's'], ['path', 'M64 70 C82 52 104 52 114 70 C104 88 82 88 64 70 Z', 's'],
    ['circ', 60, 70, 14, 'c'], ['circ', 60, 70, 6, 'w'],
  ],
};

const DestructionOverlaySvg: React.FC<{
  overlay: DestructionOverlayKind; width: number; height: number;
  primaryColor: string; secondaryColor: string; coreColor: string;
}> = ({ overlay, width, height, primaryColor: p, secondaryColor: s, coreColor: c }) => {
  const nodes = OVERLAY_SHAPES[overlay] ?? OVERLAY_SHAPES['petal-halo'];
  return (
    <Svg width={width} height={height} viewBox="0 0 120 140" pointerEvents="none">
      {overlay === 'x-chains' && ([48, -48] as const).map((deg, gi) => (
        <G key={deg} transform={`rotate(${deg} 60 70)`}>
          {CHAIN_X.map((x, li) => (
            <React.Fragment key={x}>
              <SvgRect x={x + 2} y="63" width="28" height="18" rx="9" fill="none" stroke={PAPER_SHADOW} strokeWidth="6" />
              <SvgRect x={x} y="61" width="28" height="18" rx="9" fill="none" stroke={(li + gi) % 2 === 0 ? '#D8D2C5' : p} strokeWidth="4" />
            </React.Fragment>
          ))}
        </G>
      ))}
      {nodes.map((n, i) => {
        if (n[0] === 'poly') return <Polygon key={i} points={n[1]} fill={resolveTok(n[2], p, s, c)} stroke={resolveTok(n[3], p, s, c)} strokeWidth={n[4]} strokeLinejoin="round" opacity={n[5]} />;
        if (n[0] === 'line') return <Line key={i} x1={n[1]} y1={n[2]} x2={n[3]} y2={n[4]} stroke={resolveTok(n[5], p, s, c)} strokeWidth={n[6]} strokeLinecap="round" opacity={n[7]} />;
        if (n[0] === 'circ') return <Circle key={i} cx={n[1]} cy={n[2]} r={n[3]} fill={resolveTok(n[4], p, s, c)} stroke={resolveTok(n[5], p, s, c)} strokeWidth={n[6]} />;
        return <Path key={i} d={n[1]} fill={resolveTok(n[2], p, s, c)} stroke={resolveTok(n[3], p, s, c)} strokeWidth={n[4]} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={n[5]} />;
      })}
    </Svg>
  );
};

/* ─── Zero-SVG Lightweight Card Fragment (avoids 2–4× StaticCardFace SVG clones) ── */

const LightweightCardFragment: React.FC<{ card: CardType; w: number; h: number }> = memo(({ card, w, h }) => {
  const color = cardColorHex(card.color, card.background, getColorblindMode());
  const bg = getCardStockBackground(card.background);
  const count = Math.max(1, Math.min(3, card.number ?? 1));
  const pipSize = Math.max(10, Math.min(20, Math.floor(Math.min(w, h) * (count === 3 ? 0.19 : 0.23))));
  const isOpen = card.shading === 'open';
  const isStriped = card.shading === 'striped';
  const isDiamond = card.shape === 'diamond';
  const isOval = card.shape === 'oval';

  return (
    <View
      pointerEvents="none"
      testID={`card-${card.shape}-${card.color}-${card.number}-${card.shading}`}
      style={[st.lightCardFace, { backgroundColor: bg }]}
    >
      <View pointerEvents="none" style={st.lightPipRow}>
        {Array.from({ length: count }, (_, idx) => (
          <View
            key={idx}
            pointerEvents="none"
            style={{
              width: isOval ? pipSize * 0.84 : isDiamond ? pipSize * 0.78 : pipSize * 0.92,
              height: isOval ? pipSize * 1.15 : isDiamond ? pipSize * 0.78 : pipSize * 1.04,
              borderRadius: isOval ? pipSize : isDiamond ? 2 : Math.round(pipSize * 0.36),
              borderWidth: isOpen || isStriped ? 2.2 : 1.2,
              borderColor: color,
              backgroundColor: isOpen ? 'transparent' : isStriped ? `${color}48` : color,
              transform: isDiamond ? [{ rotate: '45deg' }] : card.shape === 'squiggle' ? [{ skewX: '-16deg' }] : undefined,
            }}
          />
        ))}
      </View>
    </View>
  );
});
LightweightCardFragment.displayName = 'LightweightCardFragment';

/* ─── Shared Mode Helpers & Reduced Motion ────────────────────────────────── */

const ReducedDestruction: React.FC<{ p: SharedValue<number>; ghostCard: CardType; w: number; h: number; flashColor: string }> = ({
  p, ghostCard, w, h, flashColor,
}) => {
  const cardStyle = useAnimatedStyle(() => ({
    opacity: p.value <= 0.55 ? lerp(1, 0.84, easeOutCubic(ramp(p.value, 0, 0.55))) : lerp(0.84, 0, easeInCubic(ramp(p.value, 0.55, 1))),
  }));
  const tintStyle = useAnimatedStyle(() => ({
    opacity: p.value <= 0.35 ? lerp(0, 0.45, easeOutCubic(ramp(p.value, 0, 0.35))) : lerp(0.45, 0, easeInCubic(ramp(p.value, 0.35, 1))),
  }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, { width: w, height: h }, cardStyle]}><StaticCardFace cellW={w} cellH={h} card={ghostCard} /></Animated.View>
      <Animated.View pointerEvents="none" style={[st.absFill, st.cardTint, { backgroundColor: flashColor }, tintStyle]} />
    </>
  );
};

interface SubProps {
  p: SharedValue<number>; shiftStartT: number; launchScale: number; edgeBounce: boolean;
  originX: number; originY: number; stageW: number; stageH: number;
  spec: DestructionStyleSpec; ghostCard: CardType; w: number; h: number;
  primaryColor: string; secondaryColor: string; coreColor: string; inkColor: string;
}

const OverlayLayer: React.FC<{ sub: SubProps; wMul: number; hMul: number; animStyle: ViewStyle; testID?: string }> = ({
  sub, wMul, hMul, animStyle, testID,
}) => {
  const ovW = sub.w * wMul;
  const ovH = sub.h * hMul;
  return (
    <Animated.View pointerEvents="none" testID={testID} style={[st.overlayBox, { width: ovW, height: ovH, left: (sub.w - ovW) * 0.5, top: (sub.h - ovH) * 0.5 }, animStyle]}>
      <DestructionOverlaySvg overlay={sub.spec.overlay} width={ovW} height={ovH} primaryColor={sub.primaryColor} secondaryColor={sub.secondaryColor} coreColor={sub.coreColor} />
    </Animated.View>
  );
};

/* ─── Mode 1: Split-Halves & Vortex/Dipole Tear ───────────────────────────── */

const SplitHalfPiece: React.FC<{
  sub: SubProps; isSecond: boolean; isVortex: boolean; signX: number; signY: number;
  spreadX: number; spreadY: number; pieceRot: number; endRot: number; canBounce: boolean;
  seamOuter: ViewStyle; counterRot: ViewStyle; innerCard: ViewStyle; radius: number; box: number;
  tintColor?: string; tintStyle?: ViewStyle; testID?: string;
}> = ({ sub, isSecond, isVortex, signX, signY, spreadX, spreadY, pieceRot, endRot, canBounce, seamOuter, counterRot, innerCard, radius, box, tintColor, tintStyle, testID }) => {
  const { p, shiftStartT, originX, originY, stageW, stageH, spec, ghostCard, w, h } = sub;
  const { splitStartT: splitStart, fadeStartT: fadeStart } = spec.timings;
  const { anticipationScaleX: antSx, anticipationScaleY: antSy, endScaleX: endSx, endScaleY: endSy } = spec.motion;
  const bx = w * 0.34; const by = h * 0.34;

  const pieceStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = fadeOutTail(t, fadeStart);
    if (isVortex) {
      if (t <= splitStart) {
        const u = easeInCubic(ramp(t, 0, splitStart));
        return cardXf(opacity, -signX * 10 * u, -signY * 6 * u, lerp(1, antSx, u), lerp(1, antSy, u), signX * pieceRot * u);
      }
      const u = easeOutCubic(ramp(t, splitStart, 1));
      return cardXf(opacity, lerp(-signX * 10, signX * spreadX, u), lerp(-signY * 6, signY * spreadY, u), lerp(antSx, endSx, u), lerp(antSy, endSy, u), lerp(signX * pieceRot, signX * endRot, u));
    }
    if (t < splitStart) {
      const u = easeOutCubic(ramp(t, 0, splitStart));
      return cardXf(opacity, 0, 0, lerp(1, antSx, u), lerp(1, antSy, u), 0);
    }
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const rx = signX * spreadX * u; const ry = signY * spreadY * u + 22 * u * u;
    const tx = canBounce ? bounceDelta1D(originX, rx, bx, stageW) : rx;
    const ty = canBounce ? bounceDelta1D(originY, ry, by, stageH) : ry;
    const flip = canBounce ? bounceSpinSign(originX, rx, bx, stageW) * bounceSpinSign(originY, ry, by, stageH) : 1;
    return cardXf(opacity, tx, ty, lerp(antSx, endSx, u), lerp(antSy, endSy, u), signX * pieceRot * u * flip);
  });

  return (
    <Animated.View pointerEvents="none" testID={testID} style={[st.absFill, pieceStyle]}>
      <View pointerEvents="none" style={seamOuter}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: isSecond ? radius : 0, width: box, height: radius, overflow: 'hidden' }}>
          <View pointerEvents="none" style={[counterRot, { top: isSecond ? -radius : 0 }]}>
            <View pointerEvents="none" style={innerCard}>
              <LightweightCardFragment card={ghostCard} w={w} h={h} />
              {tintColor && tintStyle && <Animated.View pointerEvents="none" style={[st.absFill, st.cardTint, { backgroundColor: tintColor }, tintStyle]} />}
            </View>
          </View>
        </View>
      </View>
    </Animated.View>
  );
};

const SplitOrVortexDestruction: React.FC<{ sub: SubProps; isVortex: boolean }> = ({ sub, isVortex }) => {
  const { p, shiftStartT, launchScale, edgeBounce, stageW, stageH, spec, w, h } = sub;
  const cx = w / 2; const cy = h / 2;
  const radius = Math.ceil(Math.hypot(w, h) / 2) + 4;
  const box = radius * 2;
  const signX = spec.id === 'mirror-fracture' || spec.id === 'magnet-collapse' ? 1 : -1;
  const spreadX = spec.motion.pieceSpreadX * launchScale;
  const spreadY = spec.motion.pieceSpreadY * launchScale;
  const pieceRot = isVortex ? spec.motion.pieceRotateDeg : spec.motion.pieceRotateDeg * (1 + 0.25 * (launchScale - 1));
  const endRot = spec.motion.endRotateDeg * (1 + 0.2 * (launchScale - 1));
  const { splitStartT: splitStart, overlayFadeT: overlayFade } = spec.timings;
  const { overlayStartScale: ovStart, overlayEndScale: ovEnd, overlayRotateDeg: ovRot } = spec.motion;
  const canBounce = !isVortex && edgeBounce && stageW > w && stageH > h;

  const tintStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0 };
    return { opacity: t <= 0.45 ? lerp(0.18, 0.56, ramp(t, 0, 0.45)) : lerp(0.56, 0.15, ramp(t, 0.45, 1)) };
  });

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ scale: ovStart }, { rotate: '0deg' }] };
    if (isVortex) {
      const opacity = t <= overlayFade ? lerp(0.85, 1, ramp(t, 0, 0.2)) : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 1)));
      const scale = t <= splitStart ? lerp(ovStart, 0.72, easeInCubic(ramp(t, 0, splitStart))) : lerp(0.72, ovEnd, easeOutBack(ramp(t, splitStart, 0.86)));
      return { opacity, transform: [{ scale }, { rotate: `${ovRot * easeOutCubic(t)}deg` }] };
    }
    return { opacity: fadeOutTail(t, overlayFade, 0.92), transform: [{ scale: lerp(ovStart, ovEnd, easeOutCubic(ramp(t, 0, 0.55))) }, { rotate: '0deg' }] };
  });

  const seamOuter: ViewStyle = { position: 'absolute', left: cx - radius, top: cy - radius, width: box, height: box, transform: [{ rotate: `${spec.cutAngleDeg}deg` }] };
  const counterRot: ViewStyle = { position: 'absolute', left: 0, width: box, height: box, transform: [{ rotate: `${-spec.cutAngleDeg}deg` }] };
  const innerCard: ViewStyle = { position: 'absolute', left: radius - cx, top: radius - cy, width: w, height: h };
  const tints = isVortex
    ? (spec.id === 'magnet-collapse' ? ['rgba(37, 99, 235, 0.28)', 'rgba(239, 68, 68, 0.28)'] : ['rgba(124, 58, 237, 0.34)', 'rgba(220, 38, 38, 0.30)'])
    : [undefined, undefined];

  return (
    <>
      {[0, 1].map(idx => (
        <SplitHalfPiece
          key={idx} sub={sub} isSecond={idx === 1} isVortex={isVortex}
          signX={idx === 0 ? signX : -signX} signY={idx === 0 ? -1 : 1}
          spreadX={spreadX} spreadY={spreadY} pieceRot={pieceRot} endRot={endRot} canBounce={canBounce}
          seamOuter={seamOuter} counterRot={counterRot} innerCard={innerCard} radius={radius} box={box}
          tintColor={tints[idx]} tintStyle={isVortex ? tintStyle : undefined}
          testID={isVortex ? (idx === 0 ? 'vortex-half-a' : 'vortex-half-b') : undefined}
        />
      ))}
      <OverlayLayer sub={sub} wMul={1.32} hMul={1.24} animStyle={overlayStyle} testID={isVortex ? 'vortex-tear-core' : undefined} />
    </>
  );
};

/* ─── Mode 2: Quad-Shatter ────────────────────────────────────────────────── */

const QUAD_TINTS: Record<string, readonly [string, string, string, string]> = {
  'frost-shatter': ['rgba(224, 242, 254, 0.28)', 'rgba(224, 242, 254, 0.28)', 'rgba(224, 242, 254, 0.28)', 'rgba(224, 242, 254, 0.28)'],
  'pinata-confetti': ['rgba(244, 114, 182, 0.28)', 'rgba(56, 189, 248, 0.28)', 'rgba(250, 204, 21, 0.28)', 'rgba(74, 222, 128, 0.28)'],
  'botanical-bloom': ['rgba(74, 222, 128, 0.26)', 'rgba(250, 204, 21, 0.24)', 'rgba(250, 204, 21, 0.24)', 'rgba(74, 222, 128, 0.26)'],
  default: ['rgba(255, 224, 51, 0.20)', 'rgba(255, 224, 51, 0.20)', 'rgba(255, 224, 51, 0.20)', 'rgba(255, 224, 51, 0.20)'],
};

const QuadPiece: React.FC<{
  sub: SubProps; dx: number; dy: number; rot: number; ox: number; oy: number;
  cl: number; ct: number; cw: number; ch: number; canBounce: boolean; tint: string; tintStyle: ViewStyle;
}> = ({ sub, dx, dy, rot, ox, oy, cl, ct, cw, ch, canBounce, tint, tintStyle }) => {
  const { p, shiftStartT, stageW, stageH, spec, ghostCard, w, h } = sub;
  const { splitStartT: splitStart, fadeStartT: fadeStart } = spec.timings;
  const endS = spec.motion.endScaleX;
  const bx = (w / 2) * 0.52; const by = (h / 2) * 0.52;

  const qStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeOutCubic(ramp(t, splitStart, 1));
    const scale = t < splitStart ? 1 : lerp(1, endS, u);
    const rx = dx * u; const ry = dy * u + 24 * u * u;
    const tx = canBounce ? bounceDelta1D(ox, rx, bx, stageW) : rx;
    const ty = canBounce ? bounceDelta1D(oy, ry, by, stageH) : ry;
    const flip = canBounce ? bounceSpinSign(ox, rx, bx, stageW) * bounceSpinSign(oy, ry, by, stageH) : 1;
    return cardXf(fadeOutTail(t, fadeStart), tx, ty, scale, scale, rot * u * flip);
  });

  return (
    <Animated.View pointerEvents="none" style={[st.quadClip, { left: cl, top: ct, width: cw, height: ch }, qStyle]}>
      <View pointerEvents="none" style={{ position: 'absolute', left: -cl, top: -ct, width: w, height: h }}><LightweightCardFragment card={ghostCard} w={w} h={h} /></View>
      <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: tint }, tintStyle]} />
    </Animated.View>
  );
};

const QuadShatterDestruction: React.FC<SubProps> = sub => {
  const { p, shiftStartT, launchScale, edgeBounce, originX, originY, stageW, stageH, spec, w, h } = sub;
  const hw = w / 2; const hh = h / 2;
  const canBounce = edgeBounce && stageW > w && stageH > h;
  const { splitStartT: splitStart, overlayFadeT: overlayFade } = spec.timings;
  const { anticipationScaleX: antSx, anticipationScaleY: antSy, overlayStartScale: ovStart, overlayEndScale: ovEnd, overlayRotateDeg: ovRot } = spec.motion;
  const isPinata = spec.id === 'pinata-confetti';
  const hasSwell = isPinata || spec.id === 'botanical-bloom';
  const rotMult = 1 + 0.22 * (launchScale - 1);

  const swellStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const targetRot = hasSwell ? (isPinata ? -4.5 : 3) : 0;
    if (t < splitStart) {
      const u = easeOutCubic(ramp(t, 0, splitStart));
      return { transform: [{ scaleX: lerp(1, antSx, u) }, { scaleY: lerp(1, antSy, u) }, { rotate: `${lerp(0, targetRot, u)}deg` }] };
    }
    if (!hasSwell) return { transform: [{ scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }] };
    const ru = easeOutCubic(ramp(t, splitStart, Math.min(1, splitStart + 0.16)));
    return { transform: [{ scaleX: lerp(antSx, 1, ru) }, { scaleY: lerp(antSy, 1, ru) }, { rotate: `${lerp(targetRot, 0, ru)}deg` }] };
  });

  const tintStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0 };
    return { opacity: isPinata && t < splitStart ? lerp(0.1, 0.55, ramp(t, 0, splitStart)) : 1 };
  });

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ scale: ovStart }, { rotate: '0deg' }] };
    if (isPinata) {
      const popU = easeOutBack(ramp(t, splitStart - 0.04, 0.74));
      const opacity = t < splitStart - 0.04 ? 0 : t <= overlayFade ? lerp(0.95, 1, easeOutCubic(ramp(t, splitStart - 0.04, overlayFade))) : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 1)));
      return { opacity, transform: [{ scale: lerp(ovStart, ovEnd, popU) }, { rotate: `${ovRot * easeOutCubic(ramp(t, splitStart, 1))}deg` }] };
    }
    const u = easeOutCubic(ramp(t, 0, 0.72));
    return { opacity: fadeOutTail(t, overlayFade, 0.96), transform: [{ scale: lerp(ovStart, ovEnd, u) }, { rotate: `${ovRot * u}deg` }] };
  });

  const tints = QUAD_TINTS[spec.id] ?? QUAD_TINTS.default;
  const isBigBurst = spec.overlay === 'blast-fracture' || spec.overlay === 'confetti-pop';
  const quads = [
    [0, 0, hw, hh, originX - hw * 0.5, originY - hh * 0.5],
    [hw, 0, w - hw, hh, originX + hw * 0.5, originY - hh * 0.5],
    [0, hh, hw, h - hh, originX - hw * 0.5, originY + hh * 0.5],
    [hw, hh, w - hw, h - hh, originX + hw * 0.5, originY + hh * 0.5],
  ] as const;

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, swellStyle]}>
        {quads.map(([cl, ct, cw, ch, ox, oy], i) => (
          <QuadPiece key={i} sub={sub} dx={spec.motion.quadDx[i] * launchScale} dy={spec.motion.quadDy[i] * launchScale} rot={spec.motion.quadRot[i] * rotMult} ox={ox} oy={oy} cl={cl} ct={ct} cw={cw} ch={ch} canBounce={canBounce} tint={tints[i]} tintStyle={tintStyle} />
        ))}
      </Animated.View>
      <OverlayLayer sub={sub} wMul={isBigBurst ? 1.46 : 1.32} hMul={isBigBurst ? 1.42 : 1.28} animStyle={overlayStyle} />
    </>
  );
};

/* ─── Mode 3: Scanline-Bands (`prism-vaporise`, `chrono-rewind`) ──────────── */

const BandPiece: React.FC<{
  sub: SubProps; bx: number; by: number; top: number; bh: number; oy: number;
  canBounce: boolean; tint: string; tintStyle: ViewStyle;
}> = ({ sub, bx, by, top, bh, oy, canBounce, tint, tintStyle }) => {
  const { p, shiftStartT, originX, stageW, stageH, ghostCard, w, h } = sub;
  const halfX = w * 0.44; const halfY = h * 0.18;
  const bandStyle = useAnimatedStyle(() => {
    const u = easeOutCubic(mapBreakProgress(p.value, shiftStartT));
    return {
      transform: [
        { translateX: canBounce ? bounceDelta1D(originX, bx * u, halfX, stageW) : bx * u },
        { translateY: by === 0 ? 0 : (canBounce ? bounceDelta1D(oy, by * u, halfY, stageH) : by * u) },
      ],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[st.bandClip, { top, width: w, height: bh }, bandStyle]}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -top, width: w, height: h }}><LightweightCardFragment card={ghostCard} w={w} h={h} /></View>
      <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: tint }, tintStyle]} />
    </Animated.View>
  );
};

const ScanlineBandsDestruction: React.FC<SubProps> = sub => {
  const { p, shiftStartT, launchScale, edgeBounce, originY, stageW, stageH, spec, w, h } = sub;
  const h0 = Math.floor(h / 3);
  const canBounce = edgeBounce && stageW > w && stageH > h;
  const isChrono = spec.id === 'chrono-rewind';
  const fanY = spec.motion.pieceSpreadY * launchScale;
  const { endScaleX: endSx, endScaleY: endSy, endRotateDeg: endRot, overlayStartScale: ovStart, overlayEndScale: ovEnd, overlayRotateDeg: ovRot } = spec.motion;
  const { fadeStartT: fadeStart, overlayFadeT: overlayFade } = spec.timings;

  const wrapperStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = fadeOutTail(t, fadeStart);
    if (isChrono) {
      const snap = t < 0.36 ? lerp(0, -46, easeOutCubic(ramp(t, 0, 0.32))) : lerp(-46, endRot, easeOutCubic(ramp(t, 0.36, 1)));
      const s = lerp(1, endSx, easeInCubic(t));
      return { opacity, transform: [{ scaleX: s }, { scaleY: s }, { rotate: `${snap}deg` }] };
    }
    return { opacity, transform: [{ scaleX: lerp(1, endSx, easeOutCubic(t)) }, { scaleY: lerp(1, endSy, easeInCubic(t)) }, { rotate: '0deg' }] };
  });

  const bandTintStyle = useAnimatedStyle(() => ({ opacity: shiftStartT > 0 && p.value <= shiftStartT ? 0 : 1 }));

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ scaleX: ovStart }, { scaleY: ovStart }, { rotate: '0deg' }] };
    const opacity = fadeOutTail(t, overlayFade);
    if (isChrono) {
      const u = easeOutCubic(t);
      const s = lerp(ovStart, ovEnd, u);
      return { opacity, transform: [{ scaleX: s }, { scaleY: s }, { rotate: `${ovRot * u}deg` }] };
    }
    return { opacity, transform: [{ scaleX: lerp(0.85, 1.48, easeOutCubic(t)) }, { scaleY: lerp(1.15, 0.25, easeInCubic(t)) }, { rotate: '0deg' }] };
  });

  const tints = isChrono
    ? ['rgba(56, 189, 248, 0.30)', 'rgba(250, 204, 21, 0.30)', 'rgba(14, 165, 233, 0.30)']
    : ['rgba(34, 211, 238, 0.36)', 'rgba(255, 253, 245, 0.48)', 'rgba(244, 114, 182, 0.36)'];
  const bands = [[0, h0, -fanY, originY - h / 3], [h0, h0, 0, originY], [h0 * 2, Math.max(1, h - h0 * 2), fanY, originY + h / 3]] as const;

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, wrapperStyle]}>
        {bands.map(([top, bh, by, oy], i) => (
          <BandPiece key={i} sub={sub} bx={spec.motion.bandDx[i] * launchScale} by={by} top={top} bh={bh} oy={oy} canBounce={canBounce} tint={tints[i]} tintStyle={bandTintStyle} />
        ))}
      </Animated.View>
      <OverlayLayer sub={sub} wMul={1.4} hMul={1} animStyle={overlayStyle} />
    </>
  );
};

/* ─── Mode 4a: Inferno Char ───────────────────────────────────────────────── */

const InfernoCharDestruction: React.FC<SubProps> = sub => {
  const { p, shiftStartT, launchScale, spec, ghostCard, w, h, primaryColor, secondaryColor, coreColor, inkColor } = sub;
  const { fadeStartT: fadeStart, overlayFadeT: overlayFade } = spec.timings;
  const { peakScaleX: peakSx, peakScaleY: peakSy, endScaleX: endSx, endScaleY: endSy, endRotateDeg: endRot } = spec.motion;
  const endTx = spec.motion.endTranslateX * launchScale;
  const endTy = spec.motion.endTranslateY * launchScale;
  const frontW = w * 1.24;
  const frontH = Math.max(26, Math.round(h * 0.34));

  const bodyStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeInCubic(ramp(t, 0.44, 1));
    const riseU = easeOutCubic(ramp(t, 0.12, 0.56));
    const tailU = easeInCubic(ramp(t, 0.56, 1));
    const sx = t <= 0.56 ? lerp(1, peakSx, riseU) : lerp(peakSx, endSx, tailU);
    const sy = t <= 0.56 ? lerp(1, peakSy, riseU) : lerp(peakSy, endSy, tailU);
    return cardXf(fadeOutTail(t, fadeStart), endTx * u, endTy * u, sx, sy, endRot * u);
  });

  const amberStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ translateY: h * 0.49 }, { scaleX: 0.38 }, { scaleY: 0.02 }] };
    const leadS = Math.min(1.16, 0.12 + evalInfernoBurnFraction(t) * 1.08);
    return {
      opacity: t <= 0.72 ? lerp(0.32, 0.76, easeOutCubic(ramp(t, 0, 0.3))) : lerp(0.76, 0, easeInCubic(ramp(t, 0.72, 1))),
      transform: [{ translateY: (h * (1 - leadS)) / 2 }, { scaleX: lerp(0.42, 1.14, easeOutCubic(ramp(t, 0, 0.34))) }, { scaleY: leadS }],
    };
  });

  const sootStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ translateY: h * 0.49 }, { scaleX: 0.34 }, { scaleY: 0.02 }] };
    const sootS = Math.max(0.02, Math.min(1.12, evalInfernoBurnFraction(t) * 1.12));
    return {
      opacity: t <= 0.1 ? lerp(0.45, 0.94, ramp(t, 0, 0.1)) : 0.94,
      transform: [{ translateY: (h * (1 - sootS)) / 2 }, { scaleX: lerp(0.34, 1.12, easeOutCubic(ramp(t, 0, 0.38))) }, { scaleY: sootS }],
    };
  });

  const burnFrontStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ translateY: h * 0.5 }, { scaleX: 0.4 }, { scaleY: 0.7 }] };
    const sy = t <= 0.5 ? lerp(0.76, 1.22, ramp(t, 0, 0.5)) : lerp(1.22, 0.84, ramp(t, 0.5, 1));
    return {
      opacity: t <= 0.08 ? lerp(0.5, 1, ramp(t, 0, 0.08)) : fadeOutTail(t, 0.78),
      transform: [{ translateY: lerp(h * 0.5, -h * 0.54, evalInfernoBurnFraction(t)) }, { scaleX: lerp(0.42, 1.24, easeOutCubic(ramp(t, 0, 0.34))) }, { scaleY: sy }],
    };
  });

  const embersStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: h * 0.25 }, { scale: 0.6 }] };
    const u = easeOutCubic(t);
    return {
      opacity: t <= 0.2 ? lerp(0, 1, ramp(t, 0, 0.2)) : fadeOutTail(t, 0.74),
      transform: [{ translateX: lerp(0, 22 * launchScale, u) }, { translateY: lerp(h * 0.28, -96 * launchScale, u) }, { scale: lerp(0.75, 1.28, u) }],
    };
  });

  const crestStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ translateY: 16 }, { scale: 0.65 }] };
    const u = easeOutCubic(t);
    return {
      opacity: t <= overlayFade ? lerp(0.7, 0.95, ramp(t, 0, 0.25)) : lerp(0.95, 0, easeInCubic(ramp(t, overlayFade, 1))),
      transform: [{ translateY: lerp(16, -34 * launchScale, u) }, { scale: lerp(0.68, 1.32, u) }],
    };
  });

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, bodyStyle]}>
        <View pointerEvents="none" style={[st.absFill, st.infernoCardClip]}>
          <StaticCardFace cellW={w} cellH={h} card={ghostCard} />
          <Animated.View pointerEvents="none" style={[st.absFill, { backgroundColor: 'rgba(249, 115, 22, 0.52)' }, amberStyle]} />
          <Animated.View pointerEvents="none" testID="inferno-char-mask" style={[st.absFill, sootStyle]}>
            <Svg width={w} height={h} viewBox="0 0 120 140" preserveAspectRatio="none" pointerEvents="none">
              <Path d="M0 140 L0 38 Q30 18 60 6 Q90 18 120 38 L120 140 Z" fill="#5A1E0C" opacity={0.78} />
              <Path d="M16 140 L24 72 L44 50 M104 140 L94 78 L74 56 M60 140 L58 34" fill="none" stroke="#FF6B1A" strokeWidth="3.2" strokeLinecap="round" opacity={0.92} />
              <Path d="M36 112 L52 84 M82 118 L68 88" fill="none" stroke="#FFE066" strokeWidth="2.2" strokeLinecap="round" opacity={0.88} />
            </Svg>
          </Animated.View>
        </View>
      </Animated.View>

      <Animated.View pointerEvents="none" testID="inferno-burn-front" style={[st.overlayBox, { width: frontW, height: frontH, left: (w - frontW) / 2, top: (h - frontH) / 2 }, burnFrontStyle]}>
        <Svg width={frontW} height={frontH} viewBox="0 0 140 44" preserveAspectRatio="none" pointerEvents="none">
          <Path d="M4 38 L14 22 L28 30 L42 12 L56 22 L70 3 L84 22 L98 12 L112 30 L126 22 L136 38 Q70 28 4 38 Z" fill={primaryColor} stroke={inkColor} strokeWidth="4.2" strokeLinejoin="round" />
          <Path d="M12 36 L24 24 L38 30 L52 16 L70 9 L88 16 L102 30 L116 24 L128 36 Q70 29 12 36 Z" fill={secondaryColor} />
          <Path d="M16 34 Q42 22 70 18 Q98 22 124 34" fill="none" stroke={WHITE_HOT} strokeWidth="3.2" strokeLinecap="round" />
        </Svg>
      </Animated.View>

      <Animated.View pointerEvents="none" testID="inferno-embers" style={[st.overlayBox, { width: w * 1.4, height: h * 1.2, left: -w * 0.2, top: -h * 0.1 }, embersStyle]}>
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

      <OverlayLayer sub={sub} wMul={1.24} hMul={1.18} animStyle={crestStyle} />
    </>
  );
};

/* ─── Mode 4b: High-Velocity Screen-Shoot (`pinball`, `chain`, `sonic`) ───── */

const PinballShootDestruction: React.FC<SubProps> = sub => {
  const { p, shiftStartT, launchScale, edgeBounce, originX, originY, stageW, stageH, spec, ghostCard, w, h, primaryColor, secondaryColor, coreColor, inkColor } = sub;
  const canBounce = edgeBounce && stageW > w && stageH > h;
  const halfX = w * 0.46; const halfY = h * 0.46;
  const isSonic = spec.id === 'sonic-bass'; const isChain = spec.id === 'chain-yank';
  const { impactEndT: impactEnd, peakT, fadeStartT: fadeStart, overlayFadeT: overlayFade } = spec.timings;
  const { anticipationScaleX: antSx, anticipationScaleY: antSy, peakScaleX: peakSx, peakScaleY: peakSy, endScaleX: endSx, endScaleY: endSy, overlayStartScale: ovStart, overlayEndScale: ovEnd, overlayRotateDeg: ovRot } = spec.motion;
  const endTx = spec.motion.endTranslateX * launchScale;
  const endTy = spec.motion.endTranslateY * launchScale;
  const endRot = spec.motion.endRotateDeg * (1 + 0.25 * (launchScale - 1));
  const startX = isSonic || isChain ? 0 : -10;
  const startY = isSonic ? 12 : isChain ? 0 : 6;
  const startRot = isSonic ? 0 : isChain ? 6 : -10;
  const launchAngleDeg = (Math.atan2(spec.motion.endTranslateY, spec.motion.endTranslateX) * 180) / Math.PI;
  const streakLen = Math.round(Math.max(w, h) * 1.45);
  const streakH = Math.round(Math.min(w, h) * 0.9);
  const streakScaleMax = 1.35 * Math.min(1.85, launchScale);

  const bodyStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const opacity = fadeOutTail(t, fadeStart);
    if (t <= impactEnd) {
      const u = easeOutCubic(ramp(t, 0, impactEnd));
      return cardXf(opacity, lerp(0, startX, u), lerp(0, startY, u), lerp(1, antSx, u), lerp(1, antSy, u), lerp(0, startRot, u));
    }
    const shootU = easeOutCubic(ramp(t, impactEnd, 1));
    const tailU = easeInCubic(ramp(t, peakT, 1));
    const sx = t <= peakT ? lerp(antSx, peakSx, easeOutCubic(ramp(t, impactEnd, peakT))) : lerp(peakSx, endSx, tailU);
    const sy = t <= peakT ? lerp(antSy, peakSy, easeOutCubic(ramp(t, impactEnd, peakT))) : lerp(peakSy, endSy, tailU);
    const rx = lerp(startX, endTx, shootU); const ry = lerp(startY, endTy, shootU) + 28 * shootU * shootU;
    const tx = canBounce ? bounceDelta1D(originX, rx, halfX, stageW) : rx;
    const ty = canBounce ? bounceDelta1D(originY, ry, halfY, stageH) : ry;
    const flip = canBounce ? bounceSpinSign(originX, rx, halfX, stageW) * bounceSpinSign(originY, ry, halfY, stageH) : 1;
    return cardXf(opacity, tx, ty, sx, sy, lerp(startRot, endRot, shootU) * flip);
  });

  const streakStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (t < impactEnd) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: `${launchAngleDeg}deg` }, { scaleX: 0.25 }] };
    const u = easeOutCubic(ramp(t, impactEnd, 1));
    return {
      opacity: t <= 0.62 ? lerp(0.95, 1, ramp(t, impactEnd, 0.36)) : lerp(1, 0, easeInCubic(ramp(t, 0.62, 0.98))),
      transform: [{ translateX: endTx * 0.42 * u }, { translateY: endTy * 0.42 * u }, { rotate: `${launchAngleDeg}deg` }, { scaleX: lerp(0.35, streakScaleMax, u) }],
    };
  });

  const overlayStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ scale: ovStart }, { rotate: '0deg' }] };
    const u = easeOutCubic(t);
    return {
      opacity: t <= overlayFade ? lerp(0.88, 1, ramp(t, 0, 0.2)) : lerp(1, 0, easeInCubic(ramp(t, overlayFade, 1))),
      transform: [{ scale: lerp(ovStart, ovEnd, u) }, { rotate: `${ovRot * u}deg` }],
    };
  });

  return (
    <>
      <Animated.View pointerEvents="none" testID="pinball-speed-streaks" style={[st.overlayBox, { width: streakLen, height: streakH, left: (w - streakLen) / 2, top: (h - streakH) / 2 }, streakStyle]}>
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
      <Animated.View pointerEvents="none" testID="pinball-shot-card" style={[st.absFill, bodyStyle]}><StaticCardFace cellW={w} cellH={h} card={ghostCard} /></Animated.View>
      <OverlayLayer sub={sub} wMul={1.32} hMul={1.24} animStyle={overlayStyle} />
    </>
  );
};

/* ─── Mode 4c & 4d: Coin-Flip Launch & Echo Ripple ────────────────────────── */

const CoinMintDestruction: React.FC<SubProps> = sub => {
  const { p, shiftStartT, launchScale, spec, ghostCard } = sub;
  const { impactEndT: flipCross, peakT, fadeStartT: fadeStart } = spec.timings;
  const lx = spec.motion.endTranslateX * launchScale;
  const ly = spec.motion.endTranslateY * launchScale;
  const endRot = spec.motion.endRotateDeg * (1 + 0.2 * (launchScale - 1));

  const cardFlipStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeInCubic(ramp(t, 0, flipCross));
    return cardXf(t < flipCross ? 1 : 0, lerp(0, lx * 0.24, u), lerp(0, ly * 0.3, u), lerp(1, 0.08, u), lerp(1, 1.08, u), 0);
  });

  const coinFaceStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (t < flipCross) return cardXf(0, 0, 0, 0.08, 1, 0);
    const sx = t <= peakT ? lerp(0.08, -1.0, easeOutCubic(ramp(t, flipCross, peakT))) : lerp(-1.0, 0.16, easeInCubic(ramp(t, peakT, 1)));
    const sy = t <= peakT ? lerp(1.08, 1.16, easeOutCubic(ramp(t, flipCross, peakT))) : lerp(1.16, 1.04, easeInCubic(ramp(t, peakT, 1)));
    const u = easeOutCubic(ramp(t, flipCross, 1));
    return cardXf(fadeOutTail(t, fadeStart), lerp(lx * 0.24, lx, u), lerp(ly * 0.3, ly, u) + Math.sin(u * Math.PI) * -22 * launchScale, sx, sy, endRot * u);
  });

  const sheenStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    return { opacity: shiftStartT > 0 && t <= 0 ? 0 : t < flipCross ? lerp(0.1, 0.85, ramp(t, 0, flipCross)) : 0 };
  });

  return (
    <>
      <Animated.View pointerEvents="none" style={[st.absFill, cardFlipStyle]}>
        <StaticCardFace cellW={sub.w} cellH={sub.h} card={ghostCard} />
        <Animated.View pointerEvents="none" style={[st.absFill, st.cardTint, { backgroundColor: '#FFE033' }, sheenStyle]} />
      </Animated.View>
      <OverlayLayer sub={sub} wMul={1.12} hMul={1.08} animStyle={coinFaceStyle} />
    </>
  );
};

const EchoGhostPiece: React.FC<{
  p: SharedValue<number>; shiftStartT: number; startT: number; peakT: number; endT: number;
  maxAlpha: number; tx: number; ty: number; endScale: number; rot: number;
  borderColor: string; bgColor: string; testID: string;
}> = ({ p, shiftStartT, startT, peakT, endT, maxAlpha, tx, ty, endScale, rot, borderColor, bgColor, testID }) => {
  const style = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeOutCubic(ramp(t, startT, endT));
    const opacity = t < startT ? 0 : t <= peakT ? lerp(0, maxAlpha, ramp(t, startT, peakT)) : lerp(maxAlpha, 0, easeInCubic(ramp(t, peakT, endT)));
    const s = lerp(1, endScale, u);
    return cardXf(opacity, tx * u, ty * u, s, s, rot * u);
  });
  return <Animated.View pointerEvents="none" testID={testID} style={[st.absFill, st.echoGhostFrame, { borderColor, backgroundColor: bgColor }, style]} />;
};

const EchoRippleDestruction: React.FC<SubProps> = sub => {
  const { p, shiftStartT, launchScale, spec, ghostCard, primaryColor, secondaryColor, coreColor } = sub;
  const sx = spec.motion.pieceSpreadX * launchScale; const sy = spec.motion.pieceSpreadY * launchScale;
  const coreTx = spec.motion.endTranslateX * launchScale; const coreTy = spec.motion.endTranslateY * launchScale;
  const g1 = spec.motion.peakScaleX; const g2 = spec.motion.peakScaleY;

  const coreStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    const u = easeOutCubic(t);
    const s = t <= 0.2 ? lerp(1, 1.12, easeOutCubic(ramp(t, 0, 0.2))) : lerp(1.12, 0.7, easeInCubic(ramp(t, 0.2, 0.9)));
    return cardXf(fadeOutTail(t, 0.48, 0.9), coreTx * u, coreTy * u, s, s, -14 * u);
  });

  const ringStyle = useAnimatedStyle(() => {
    const t = mapBreakProgress(p.value, shiftStartT);
    if (shiftStartT > 0 && t <= 0) return { opacity: 0, transform: [{ scale: 0.76 }] };
    return { opacity: t <= 0.52 ? lerp(0.85, 1, easeOutCubic(ramp(t, 0, 0.28))) : lerp(1, 0, easeInCubic(ramp(t, 0.52, 1))), transform: [{ scale: lerp(0.76, 1.62, easeOutCubic(t)) }] };
  });

  const ghosts = [
    ['echo-ghost-3', 0.24, 0.46, 1.0, 0.56, sx * 0.48, -sy * 1.42, g2 + 0.12, 12, coreColor, `${primaryColor}24`],
    ['echo-ghost-2', 0.14, 0.36, 0.96, 0.68, -sx * 1.15, sy * 0.76, g2, -22, secondaryColor, `${secondaryColor}30`],
    ['echo-ghost-1', 0.04, 0.26, 0.9, 0.78, sx * 1.05, -sy * 0.92, g1, 18, primaryColor, `${primaryColor}38`],
  ] as const;

  return (
    <>
      {ghosts.map(([tid, stT, pkT, enT, ma, tx, ty, es, rot, bc, bg]) => (
        <EchoGhostPiece key={tid} p={p} shiftStartT={shiftStartT} startT={stT} peakT={pkT} endT={enT} maxAlpha={ma} tx={tx} ty={ty} endScale={es} rot={rot} borderColor={bc} bgColor={bg} testID={tid} />
      ))}
      <Animated.View pointerEvents="none" style={[st.absFill, coreStyle]}><StaticCardFace cellW={sub.w} cellH={sub.h} card={ghostCard} /></Animated.View>
      <OverlayLayer sub={sub} wMul={1.24} hMul={1.2} animStyle={ringStyle} />
    </>
  );
};

/* ─── Top-Level DopamineCardDestruction Component ─────────────────────────── */

export const DopamineCardDestruction: React.FC<DopamineCardDestructionProps> = memo(function DopamineCardDestruction({
  rect, card, styleKind, primaryColor, secondaryColor, coreColor, inkColor = DEFAULT_INK,
  weaponName, weaponRarity, icon, damage, isFinishingBlow = false, edgeBounce = false,
  stageRect, stageSize, suppressEmbeddedIcon = false, ms, broken, reduced,
}) {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;
  const finisherMult = useFinisherDamageMult();
  const spec = DESTRUCTION_STYLE_SPECS[styleKind] ?? DESTRUCTION_STYLE_SPECS['shatter-blast'];
  const w = Math.max(1, rect.w); const h = Math.max(1, rect.h);
  const launchScale = cardLaunchScaleForDamage(damage, isFinishingBlow, finisherMult);
  const originX = (stageRect ? stageRect.x : rect.x) + w * 0.5;
  const originY = (stageRect ? stageRect.y : rect.y) + h * 0.5;
  const allowThrow = ms > FX_BUDGET.ghostBreakMs.shatter;
  const durationMs = isReduced ? Math.min(clampDestructionMs(ms, allowThrow), ACCESSIBLE.fadeMs) : clampDestructionMs(ms, allowThrow);
  const shiftStartT = Boolean(weaponName || icon) && !isReduced ? ICON_STAMP_BREAK_SHIFT_T : 0;
  const stampMs = Math.min(CARD_ICON_STAMP_MS, Math.max(40, Math.round(durationMs * 0.56)));

  const p = useSharedValue(0);
  useEffect(() => {
    if (broken) {
      p.value = isReduced
        ? stayTiming(1, { duration: fxMs(durationMs), easing: EASE.ui })
        : withTiming(1, { duration: fxMs(durationMs), easing: EASE.linear });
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

  const ghostCard = useMemo<CardType>(() => ({ ...card, selected: false, isHint: false, onFire: false }), [card]);
  const sub: SubProps = {
    p, shiftStartT, launchScale, edgeBounce: Boolean(edgeBounce), originX, originY,
    stageW: stageSize?.w ?? 0, stageH: stageSize?.h ?? 0, spec, ghostCard, w, h,
    primaryColor, secondaryColor, coreColor, inkColor,
  };

  const renderMode = () => {
    if (spec.id === 'inferno-char') return <InfernoCharDestruction {...sub} />;
    if (spec.id === 'pinball-ricochet' || spec.id === 'chain-yank' || spec.id === 'sonic-bass') return <PinballShootDestruction {...sub} />;
    if (spec.id === 'vortex-abyss' || spec.id === 'magnet-collapse') return <SplitOrVortexDestruction sub={sub} isVortex />;
    if (spec.id === 'coin-mint') return <CoinMintDestruction {...sub} />;
    if (spec.id === 'echo-ripple') return <EchoRippleDestruction {...sub} />;
    if (spec.mode === 'quad-shatter') return <QuadShatterDestruction {...sub} />;
    if (spec.mode === 'scanline-bands') return <ScanlineBandsDestruction {...sub} />;
    return <SplitOrVortexDestruction sub={sub} isVortex={false} />;
  };

  return (
    <View pointerEvents="none" testID={`dopamine-destruct-${styleKind}`} style={[st.root, { width: w, height: h }]}>
      {!broken ? (
        <View pointerEvents="none" style={st.absFill}><StaticCardFace cellW={w} cellH={h} card={ghostCard} /></View>
      ) : isReduced ? (
        <ReducedDestruction p={p} ghostCard={ghostCard} w={w} h={h} flashColor={spec.flashColor} />
      ) : (
        <Animated.View pointerEvents="none" style={[st.absFill, anticipationStyle]}>{renderMode()}</Animated.View>
      )}
      {broken && (weaponName || icon) && !suppressEmbeddedIcon && (
        <WeaponIconStamp
          rect={{ x: 0, y: 0, w, h }} weaponName={weaponName} weaponRarity={weaponRarity} icon={icon}
          primaryColor={primaryColor} secondaryColor={secondaryColor} coreColor={coreColor} inkColor={inkColor}
          ms={stampMs} delayMs={0} reduced={isReduced} testID="weapon-icon-stamp"
        />
      )}
    </View>
  );
});

export default DopamineCardDestruction;

const st = StyleSheet.create({
  root: { position: 'relative', overflow: 'visible' },
  absFill: { ...StyleSheet.absoluteFillObject },
  infernoCardClip: { borderRadius: RADIUS.module, overflow: 'hidden' },
  cardTint: { borderRadius: RADIUS.module },
  overlayBox: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  quadClip: { position: 'absolute', overflow: 'hidden', borderRadius: 0, borderWidth: 0 },
  bandClip: { position: 'absolute', left: 0, overflow: 'hidden' },
  echoGhostFrame: { borderRadius: RADIUS.module, borderWidth: 3 },
  lightCardFace: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderColor: '#C9B79B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightPipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
});
