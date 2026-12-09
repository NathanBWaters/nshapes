/**
 * Shared custom SVG papercraft artwork for the Angry Birds 2–style Golden Rescue Keys
 * and iron friend cages (used across AdventureMap, StoryIntro, FriendRescueModal, and Camp).
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { CraftIcon } from '@/components/papercraft';
import { PAPER } from '@/utils/colors';

const INK = PAPER.ink;

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_CAGE =
  isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Rect) && isSvgEl(Circle) && isSvgEl(Line) && isSvgEl(G);

/**
 * Plump cel-shaded papercraft Rescue Key sticker (`CraftIcon` key with warm sepia
 * ink outlines and crisp off-white die-cut sticker border).
 * Renders in sunny paper gold when active, or cool cel-shaded silver when `dimmed`.
 */
export const GoldenKeyArt: React.FC<{
  size?: number;
  dimmed?: boolean;
  /** Wrap key in a crisp die-cut pure-white paper sticker border (defaults to `true`). */
  paperSticker?: boolean;
}> = ({ size = 34, dimmed = false, paperSticker = true }) => (
  <CraftIcon
    name="key"
    size={size}
    tone={dimmed ? 'silver' : 'gold'}
    sticker={paperSticker}
    stickerBorderPx={size >= 30 ? 3.2 : 2.4}
  />
);

/**
 * Forged iron cage overlay for trapped friends (warm papercraft ink outlines).
 * `side="full"` renders the complete cage; `"left"` and `"right"` render split
 * halves so the cage can burst cleanly apart on unlock.
 */
export const CageBarsSvg: React.FC<{
  width: number;
  height: number;
  side?: 'full' | 'left' | 'right';
}> = ({ width, height, side = 'full' }) => {
  if (!HAS_SVG_CAGE) return <View style={{ width, height }} pointerEvents="none" />;
  const barFill = '#4E5866';
  const barLight = '#9BA6B4';
  const barStroke = PAPER.ink;

  const allBars = [18, 39, 60, 81, 102];
  const bars =
    side === 'left' ? [18, 39]
      : side === 'right' ? [81, 102]
        : allBars;

  return (
    <Svg width={width} height={height} viewBox="0 0 120 120" pointerEvents="none">
      {/* Top arched crown */}
      {side === 'full' && (
        <>
          <Path
            d="M 10 26 Q 60 2 110 26 L 110 34 Q 60 12 10 34 Z"
            fill={barFill}
            stroke={barStroke}
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <Circle cx={60} cy={10} r={6} fill="none" stroke={barFill} strokeWidth={4} />
          <Circle cx={60} cy={10} r={6} fill="none" stroke={barStroke} strokeWidth={1.6} />
        </>
      )}
      {side === 'left' && (
        <Path
          d="M 10 26 Q 35 12 58 14 L 58 23 Q 35 20 10 34 Z"
          fill={barFill}
          stroke={barStroke}
          strokeWidth={3}
          strokeLinejoin="round"
        />
      )}
      {side === 'right' && (
        <Path
          d="M 62 14 Q 85 12 110 26 L 110 34 Q 85 20 62 23 Z"
          fill={barFill}
          stroke={barStroke}
          strokeWidth={3}
          strokeLinejoin="round"
        />
      )}

      {/* Vertical forged iron bars */}
      {bars.map(bx => (
        <G key={bx}>
          <Rect x={bx - 3.5} y={20} width={7} height={86} rx={2} fill={barFill} stroke={barStroke} strokeWidth={2.4} />
          <Line x1={bx - 1} y1={24} x2={bx - 1} y2={102} stroke={barLight} strokeWidth={1.4} strokeLinecap="round" opacity={0.75} />
        </G>
      ))}

      {/* Center seam bar split when breaking open */}
      {side === 'left' && (
        <Rect x={54} y={18} width={5} height={88} rx={1.5} fill={barFill} stroke={barStroke} strokeWidth={2.2} />
      )}
      {side === 'right' && (
        <Rect x={61} y={18} width={5} height={88} rx={1.5} fill={barFill} stroke={barStroke} strokeWidth={2.2} />
      )}

      {/* Horizontal cross-brace & floor rail */}
      {side === 'full' && (
        <>
          <Rect x={8} y={102} width={104} height={11} rx={4} fill={barFill} stroke={barStroke} strokeWidth={3} />
          <Line x1={14} y1={105.5} x2={106} y2={105.5} stroke={barLight} strokeWidth={1.6} opacity={0.6} />
        </>
      )}
      {side === 'left' && (
        <Rect x={8} y={102} width={50} height={11} rx={3} fill={barFill} stroke={barStroke} strokeWidth={3} />
      )}
      {side === 'right' && (
        <Rect x={62} y={102} width={50} height={11} rx={3} fill={barFill} stroke={barStroke} strokeWidth={3} />
      )}
    </Svg>
  );
};

/** Chunky brass cage padlock with keyhole, rendered separately so it can pop free on unlock. */
export const CagePadlockSvg: React.FC<{ size?: number; open?: boolean }> = ({ size = 34, open = false }) => {
  if (!HAS_SVG_CAGE) return <View style={{ width: size, height: size }} pointerEvents="none" />;
  return (
  <Svg width={size} height={size} viewBox="0 0 48 48" pointerEvents="none">
    {/* Shackle */}
    <Path
      d={open ? 'M 15 22 L 15 11 A 9 9 0 0 1 33 11 L 33 16' : 'M 15 22 L 15 14 A 9 9 0 0 1 33 14 L 33 22'}
      fill="none"
      stroke="#A2ABB8"
      strokeWidth={5}
      strokeLinecap="round"
    />
    <Path
      d={open ? 'M 15 22 L 15 11 A 9 9 0 0 1 33 11 L 33 16' : 'M 15 22 L 15 14 A 9 9 0 0 1 33 14 L 33 22'}
      fill="none"
      stroke={INK}
      strokeWidth={2}
      strokeLinecap="round"
    />
    {/* Brass body */}
    <Rect x={9} y={20} width={30} height={23} rx={5} fill={PAPER.gold} stroke={INK} strokeWidth={3} />
    <Rect x={12} y={23} width={24} height={5} rx={2} fill="#FFF6C8" opacity={0.8} />
    {/* Keyhole */}
    <Circle cx={24} cy={30} r={3.5} fill={INK} />
    <Path d="M 22 31 L 26 31 L 27 38 L 21 38 Z" fill={INK} />
  </Svg>
  );
};
