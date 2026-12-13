/**
 * Shared custom SVG papercraft artwork for Golden Rescue Keys and iron friend cages.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { CraftIcon } from '@/components/papercraft';
import { PAPER } from '@/utils/colors';

const INK = PAPER.ink;
const BAR_FILL = '#4E5866';
const BAR_LIGHT = '#9BA6B4';

const isSvgEl = (c: unknown): boolean =>
  typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);

const HAS_SVG_CAGE = [Svg, Path, Rect, Circle, Line, G].every(isSvgEl);

const CAGE_SPEC = {
  full: {
    bars: [18, 39, 60, 81, 102],
    crown: 'M 10 26 Q 60 2 110 26 L 110 34 Q 60 12 10 34 Z',
    seamX: null as number | null,
    floor: { x: 8, w: 104, rx: 4 },
  },
  left: {
    bars: [18, 39],
    crown: 'M 10 26 Q 35 12 58 14 L 58 23 Q 35 20 10 34 Z',
    seamX: 54,
    floor: { x: 8, w: 50, rx: 3 },
  },
  right: {
    bars: [81, 102],
    crown: 'M 62 14 Q 85 12 110 26 L 110 34 Q 85 20 62 23 Z',
    seamX: 61,
    floor: { x: 62, w: 50, rx: 3 },
  },
} as const;

export const GoldenKeyArt: React.FC<{ size?: number; dimmed?: boolean; paperSticker?: boolean }> = ({
  size = 34,
  dimmed = false,
  paperSticker = true,
}) => (
  <CraftIcon name="key" size={size} tone={dimmed ? 'silver' : 'gold'} sticker={paperSticker} stickerBorderPx={size >= 30 ? 3.2 : 2.4} />
);

export const CageBarsSvg: React.FC<{ width: number; height: number; side?: 'full' | 'left' | 'right' }> = ({
  width,
  height,
  side = 'full',
}) => {
  if (!HAS_SVG_CAGE) return <View style={{ width, height }} pointerEvents="none" />;
  const spec = CAGE_SPEC[side];
  return (
    <Svg width={width} height={height} viewBox="0 0 120 120" pointerEvents="none">
      <Path d={spec.crown} fill={BAR_FILL} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      {side === 'full' && (
        <>
          <Circle cx={60} cy={10} r={6} fill="none" stroke={BAR_FILL} strokeWidth={4} />
          <Circle cx={60} cy={10} r={6} fill="none" stroke={INK} strokeWidth={1.6} />
        </>
      )}
      {spec.bars.map(bx => (
        <G key={bx}>
          <Rect x={bx - 3.5} y={20} width={7} height={86} rx={2} fill={BAR_FILL} stroke={INK} strokeWidth={2.4} />
          <Line x1={bx - 1} y1={24} x2={bx - 1} y2={102} stroke={BAR_LIGHT} strokeWidth={1.4} strokeLinecap="round" opacity={0.75} />
        </G>
      ))}
      {spec.seamX !== null && <Rect x={spec.seamX} y={18} width={5} height={88} rx={1.5} fill={BAR_FILL} stroke={INK} strokeWidth={2.2} />}
      <Rect x={spec.floor.x} y={102} width={spec.floor.w} height={11} rx={spec.floor.rx} fill={BAR_FILL} stroke={INK} strokeWidth={3} />
      {side === 'full' && <Line x1={14} y1={105.5} x2={106} y2={105.5} stroke={BAR_LIGHT} strokeWidth={1.6} opacity={0.6} />}
    </Svg>
  );
};

export const CagePadlockSvg: React.FC<{ size?: number; open?: boolean }> = ({ size = 34, open = false }) => {
  if (!HAS_SVG_CAGE) return <View style={{ width: size, height: size }} pointerEvents="none" />;
  const shackleD = open ? 'M 15 22 L 15 11 A 9 9 0 0 1 33 11 L 33 16' : 'M 15 22 L 15 14 A 9 9 0 0 1 33 14 L 33 22';
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" pointerEvents="none">
      <Path d={shackleD} fill="none" stroke="#A2ABB8" strokeWidth={5} strokeLinecap="round" />
      <Path d={shackleD} fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <Rect x={9} y={20} width={30} height={23} rx={5} fill={PAPER.gold} stroke={INK} strokeWidth={3} />
      <Rect x={12} y={23} width={24} height={5} rx={2} fill="#FFF6C8" opacity={0.8} />
      <Circle cx={24} cy={30} r={3.5} fill={INK} />
      <Path d="M 22 31 L 26 31 L 27 38 L 21 38 Z" fill={INK} />
    </Svg>
  );
};
