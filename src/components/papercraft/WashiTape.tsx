import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, Line, Path, Pattern, Rect, Svg } from 'react-native-svg';
import { PAPER } from '@/utils/colors';
import { LinearGrad, SVG_CAPS, useSafeSvgId } from './craftHelpers';

export type WashiTapeVariant = 'cream' | 'plaid' | 'kraft' | 'mint' | 'lavender' | 'gold' | 'stripe';

export interface WashiTapeProps {
  variant?: WashiTapeVariant; angle?: number; width?: number; height?: number;
  opacity?: number; style?: StyleProp<ViewStyle>; testID?: string;
}

const TAPE_FILLS: Record<WashiTapeVariant, { base: string; edge: string; sheen: string }> = {
  cream: { base: '#F2E7CE', edge: '#C4AE84', sheen: '#FFFDF6' },
  kraft: { base: '#D8BA8B', edge: '#A68254', sheen: '#F5E7CA' },
  mint: { base: '#C4DFD0', edge: '#8FB49E', sheen: '#EEF8F2' },
  lavender: { base: '#DED2EE', edge: '#AC96CE', sheen: '#F7F2FD' },
  gold: { base: '#F4D582', edge: '#C4973C', sheen: '#FFF3C9' },
  plaid: { base: '#F8F2E4', edge: '#C4AF8C', sheen: '#FFFDF6' },
  stripe: { base: '#F8F2E4', edge: '#C4AF8C', sheen: '#FFFDF6' },
};

const PLAID_RECTS: readonly [number, number, number, number, string, number][] = [
  [0, 1.4, 16, 3.8, '#EB9FB1', 0.6], [0, 6.6, 16, 2.8, '#F5D46E', 0.6],
  [0, 10.8, 16, 3.8, '#92C8E6', 0.6], [1.4, 0, 3.8, 16, '#9ED4B4', 0.58],
  [6.8, 0, 3.0, 16, '#CCB4E8', 0.5], [11.2, 0, 3.6, 16, '#EDABB9', 0.54],
  [0, 5.5, 16, 0.65, '#FFFFFF', 0.58], [5.8, 0, 0.65, 16, '#FFFFFF', 0.58],
];
const STRIPE_RECTS: readonly [number, string, number][] = [
  [0, '#8BC4E4', 0.66], [5, '#EB9FB1', 0.64], [10, '#9AD4B0', 0.66], [15, '#F5D46E', 0.68],
];
const TAPE_PATH_CACHE = new Map<string, string>();

function buildSerratedTapePath(w: number, h: number): string {
  const key = `${w}x${h}`;
  const cached = TAPE_PATH_CACHE.get(key);
  if (cached) return cached;
  const topY = 1;
  const botY = Math.max(5, h - 2.5);
  const innerH = botY - topY;
  const teeth = Math.max(3, Math.min(7, Math.round(innerH / 3.4)));
  const td = Math.min(3.2, Math.max(1.8, w * 0.055));
  const leftX = td;
  const rightX = Math.max(leftX + 4, w - td);

  const pts: string[] = [`M ${leftX.toFixed(1)} ${topY.toFixed(1)}`, `L ${rightX.toFixed(1)} ${topY.toFixed(1)}`];
  for (let i = 0; i < teeth; i++) {
    pts.push(
      `L ${(rightX + td * (i % 2 === 0 ? 0.95 : 0.72)).toFixed(1)} ${(topY + (innerH * (i + 0.5)) / teeth).toFixed(1)}`,
      `L ${(rightX + td * (i % 2 === 0 ? -0.12 : 0.14)).toFixed(1)} ${(topY + (innerH * (i + 1)) / teeth).toFixed(1)}`
    );
  }
  pts.push(`L ${leftX.toFixed(1)} ${botY.toFixed(1)}`);
  for (let i = teeth - 1; i >= 0; i--) {
    pts.push(
      `L ${(leftX - td * (i % 2 === 0 ? 0.92 : 0.68)).toFixed(1)} ${(topY + (innerH * (i + 0.5)) / teeth).toFixed(1)}`,
      `L ${(leftX - td * (i % 2 === 0 ? -0.14 : 0.12)).toFixed(1)} ${(topY + (innerH * i) / teeth).toFixed(1)}`
    );
  }
  const result = `${pts.join(' ')} Z`;
  if (TAPE_PATH_CACHE.size < 64) TAPE_PATH_CACHE.set(key, result);
  return result;
}

export const WashiTape: React.FC<WashiTapeProps> = memo(function WashiTape({
  variant = 'cream', angle = -4, width = 58, height = 18, opacity = 0.86, style, testID,
}) {
  const safeId = useSafeSvgId();
  const gradId = `wt-g-${safeId}`;
  const patId = `wt-p-${safeId}`;
  const palette = TAPE_FILLS[variant];
  const vbW = Math.max(16, Math.round(width));
  const vbH = Math.max(8, Math.round(height));
  const tapePath = buildSerratedTapePath(vbW, vbH);
  const usePattern = (variant === 'plaid' || variant === 'stripe') && SVG_CAPS.pattern;

  const fiberRibs: readonly [number, number, number, string, number, number][] = [
    [0.08, 0.92, 0.24, '#FFFFFF', 0.4, 0.7],
    [0.1, 0.9, 0.52, '#FFFFFF', 0.22, 0.55],
    [0.09, 0.91, 0.78, palette.edge, 0.32, 0.65],
  ];

  return (
    <View pointerEvents="none" testID={testID} style={[styles.wrap, { width, height, opacity, transform: [{ rotate: `${angle}deg` }] }, style]}>
      {SVG_CAPS.svg && SVG_CAPS.path ? (
        <Svg width={width} height={height} viewBox={`0 0 ${vbW} ${vbH}`}>
          {(SVG_CAPS.gradient || usePattern) && (
            <Defs>
              {SVG_CAPS.gradient && (
                <LinearGrad id={gradId} stops={[['0', palette.sheen, '0.46'], ['0.34', palette.base, '0.04'], ['0.8', PAPER.ink, '0.05'], ['1', PAPER.ink, '0.16']]} />
              )}
              {variant === 'plaid' && SVG_CAPS.pattern && (
                <Pattern id={patId} width="16" height="16" patternUnits="userSpaceOnUse">
                  <Rect width="16" height="16" fill={palette.base} fillOpacity="0.92" />
                  {PLAID_RECTS.map(([x, y, w, h, fill, op], i) => <Rect key={i} x={x} y={y} width={w} height={h} fill={fill} fillOpacity={op} />)}
                </Pattern>
              )}
              {variant === 'stripe' && SVG_CAPS.pattern && (
                <Pattern id={patId} width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
                  <Rect width="20" height="20" fill={palette.base} fillOpacity="0.92" />
                  {STRIPE_RECTS.map(([x, fill, op], i) => <Rect key={i} x={x} y={0} width={4.4} height={20} fill={fill} fillOpacity={op} />)}
                </Pattern>
              )}
            </Defs>
          )}
          <Path d={tapePath} fill={PAPER.ink} fillOpacity={0.08} transform="translate(0, 1.8)" />
          <Path d={tapePath} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 1.0)" />
          <Path d={tapePath} fill={usePattern ? `url(#${patId})` : palette.base} stroke={palette.edge} strokeOpacity={0.78} strokeWidth={0.85} strokeLinejoin="round" />
          {SVG_CAPS.gradient && <Path d={tapePath} fill={`url(#${gradId})`} />}
          {SVG_CAPS.line && fiberRibs.map(([x1f, x2f, yf, stroke, op, sw], i) => (
            <Line key={i} x1={Math.max(4, vbW * x1f)} y1={vbH * yf} x2={Math.max(6, vbW * x2f)} y2={vbH * yf} stroke={stroke} strokeOpacity={op} strokeWidth={sw} />
          ))}
        </Svg>
      ) : (
        <View style={[styles.fallbackTape, { backgroundColor: palette.base, borderColor: palette.edge }]} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  fallbackTape: { width: '100%', height: '100%', borderWidth: 1, borderRadius: 2 },
});

export default WashiTape;
