import React, { memo, useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, Line, LinearGradient, Path, Pattern, Rect, Stop, Svg } from 'react-native-svg';
import { PAPER } from '@/utils/colors';

export type WashiTapeVariant =
  | 'cream'
  | 'plaid'
  | 'kraft'
  | 'mint'
  | 'lavender'
  | 'gold'
  | 'stripe';

export interface WashiTapeProps {
  /** Translucent tape stock style. Defaults to `'cream'`. */
  variant?: WashiTapeVariant;
  /** Rotation in degrees (e.g., `-24`, `-4`, `16`). Defaults to `-4`. */
  angle?: number;
  /** Tape length in px. Defaults to `58`. */
  width?: number;
  /** Tape thickness in px. Defaults to `18`. */
  height?: number;
  /** Overall translucency (`0..1`). Defaults to `0.86` for crisp pastel visibility with soft paper translucency. */
  opacity?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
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

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const TAPE_PATH_CACHE = new Map<string, string>();

/**
 * Builds an aspect-ratio-true serrated hand-torn tape silhouette in exact `w × h`
 * coordinate space so serrated ends, diagonal candy stripes, and woven pastel plaid
 * never squash or stretch regardless of tape width/height.
 */
function buildSerratedTapePath(w: number, h: number): string {
  const key = `${w}x${h}`;
  const cached = TAPE_PATH_CACHE.get(key);
  if (cached) return cached;
  const padY = 1;
  const topY = padY;
  const botY = Math.max(topY + 4, h - padY - 1.5);
  const innerH = botY - topY;
  const teeth = Math.max(3, Math.min(7, Math.round(innerH / 3.4)));
  const toothDepth = Math.min(3.2, Math.max(1.8, w * 0.055));
  const leftX = toothDepth;
  const rightX = Math.max(leftX + 4, w - toothDepth);

  const pts: string[] = [`M ${leftX.toFixed(1)} ${topY.toFixed(1)}`, `L ${rightX.toFixed(1)} ${topY.toFixed(1)}`];

  // Right serrated edge (top to bottom)
  for (let i = 0; i < teeth; i++) {
    const tMid = (i + 0.5) / teeth;
    const tEnd = (i + 1) / teeth;
    const jitterOut = i % 2 === 0 ? toothDepth * 0.95 : toothDepth * 0.72;
    const jitterIn = i % 2 === 0 ? -toothDepth * 0.12 : toothDepth * 0.14;
    pts.push(
      `L ${(rightX + jitterOut).toFixed(1)} ${(topY + innerH * tMid).toFixed(1)}`,
      `L ${(rightX + jitterIn).toFixed(1)} ${(topY + innerH * tEnd).toFixed(1)}`
    );
  }

  pts.push(`L ${leftX.toFixed(1)} ${botY.toFixed(1)}`);

  // Left serrated edge (bottom to top)
  for (let i = teeth - 1; i >= 0; i--) {
    const tMid = (i + 0.5) / teeth;
    const tEnd = i / teeth;
    const jitterOut = i % 2 === 0 ? toothDepth * 0.92 : toothDepth * 0.68;
    const jitterIn = i % 2 === 0 ? -toothDepth * 0.14 : toothDepth * 0.12;
    pts.push(
      `L ${(leftX - jitterOut).toFixed(1)} ${(topY + innerH * tMid).toFixed(1)}`,
      `L ${(leftX - jitterIn).toFixed(1)} ${(topY + innerH * tEnd).toFixed(1)}`
    );
  }

  pts.push('Z');
  const result = pts.join(' ');
  if (TAPE_PATH_CACHE.size < 64) {
    TAPE_PATH_CACHE.set(key, result);
  }
  return result;
}

/**
 * Translucent pastel Japanese masking / washi tape strip with aspect-ratio-safe
 * 1:1 vector geometry, crisp serrated hand-torn ends, soft pastel woven plaid &
 * diagonal candy-stripe patterns (never neon or stretched), matte rice-paper
 * crepe fibers, and a delicate tabletop contact shadow.
 */
export const WashiTape: React.FC<WashiTapeProps> = memo(function WashiTape({
  variant = 'cream',
  angle = -4,
  width = 58,
  height = 18,
  opacity = 0.86,
  style,
  testID,
}) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `wt-g-${safeId}`;
  const patId = `wt-p-${safeId}`;
  const palette = TAPE_FILLS[variant];

  const vbW = Math.max(16, Math.round(width));
  const vbH = Math.max(8, Math.round(height));
  const tapePath = buildSerratedTapePath(vbW, vbH);

  const hasSvg = isSvgEl(Svg) && isSvgEl(Path);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);
  const hasPattern = isSvgEl(Defs) && isSvgEl(Pattern) && isSvgEl(Rect);
  const hasLine = isSvgEl(Line);
  const usePattern = (variant === 'plaid' || variant === 'stripe') && hasPattern;

  return (
    <View
      pointerEvents="none"
      testID={testID}
      style={[
        styles.wrap,
        {
          width,
          height,
          opacity,
          transform: [{ rotate: `${angle}deg` }],
        },
        style,
      ]}
    >
      {hasSvg ? (
        <Svg width={width} height={height} viewBox={`0 0 ${vbW} ${vbH}`}>
          {(hasGradient || usePattern) && (
            <Defs>
              {hasGradient && (
                <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={palette.sheen} stopOpacity="0.46" />
                  <Stop offset="0.34" stopColor={palette.base} stopOpacity="0.04" />
                  <Stop offset="0.8" stopColor={PAPER.ink} stopOpacity="0.05" />
                  <Stop offset="1" stopColor={PAPER.ink} stopOpacity="0.16" />
                </LinearGradient>
              )}

              {/* Woven translucent pastel plaid (blush / butter / sky / sage-mint — crisp on cream & sage) */}
              {variant === 'plaid' && hasPattern && (
                <Pattern id={patId} width="16" height="16" patternUnits="userSpaceOnUse">
                  <Rect width="16" height="16" fill={palette.base} fillOpacity="0.92" />
                  <Rect x="0" y="1.4" width="16" height="3.8" fill="#EB9FB1" fillOpacity="0.6" />
                  <Rect x="0" y="6.6" width="16" height="2.8" fill="#F5D46E" fillOpacity="0.6" />
                  <Rect x="0" y="10.8" width="16" height="3.8" fill="#92C8E6" fillOpacity="0.6" />
                  <Rect x="1.4" y="0" width="3.8" height="16" fill="#9ED4B4" fillOpacity="0.58" />
                  <Rect x="6.8" y="0" width="3.0" height="16" fill="#CCB4E8" fillOpacity="0.5" />
                  <Rect x="11.2" y="0" width="3.6" height="16" fill="#EDABB9" fillOpacity="0.54" />
                  <Rect x="0" y="5.5" width="16" height="0.65" fill="#FFFFFF" fillOpacity="0.58" />
                  <Rect x="5.8" y="0" width="0.65" height="16" fill="#FFFFFF" fillOpacity="0.58" />
                </Pattern>
              )}

              {/* Aspect-ratio-true 35° diagonal pastel candy-striped washi tape */}
              {variant === 'stripe' && hasPattern && (
                <Pattern
                  id={patId}
                  width="20"
                  height="20"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(35)"
                >
                  <Rect width="20" height="20" fill={palette.base} fillOpacity="0.92" />
                  <Rect x="0" y="0" width="4.4" height="20" fill="#8BC4E4" fillOpacity="0.66" />
                  <Rect x="5.0" y="0" width="4.4" height="20" fill="#EB9FB1" fillOpacity="0.64" />
                  <Rect x="10.0" y="0" width="4.4" height="20" fill="#9AD4B0" fillOpacity="0.66" />
                  <Rect x="15.0" y="0" width="4.4" height="20" fill="#F5D46E" fillOpacity="0.68" />
                </Pattern>
              )}
            </Defs>
          )}

          {/* Delicate double-layer tabletop contact shadow along bottom edge */}
          <Path d={tapePath} fill={PAPER.ink} fillOpacity={0.08} transform="translate(0, 1.8)" />
          <Path d={tapePath} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 1.0)" />

          {/* Base translucent rice-paper tape silhouette */}
          <Path
            d={tapePath}
            fill={usePattern ? `url(#${patId})` : palette.base}
            stroke={palette.edge}
            strokeOpacity={0.78}
            strokeWidth={0.85}
            strokeLinejoin="round"
          />

          {/* Matte crepe tape sheen + soft bottom bevel */}
          {hasGradient && <Path d={tapePath} fill={`url(#${gradId})`} />}

          {/* Delicate horizontal crepe-paper fiber ribs */}
          {hasLine && (
            <>
              <Line
                x1={Math.max(4, vbW * 0.08)}
                y1={vbH * 0.24}
                x2={Math.max(6, vbW * 0.92)}
                y2={vbH * 0.24}
                stroke="#FFFFFF"
                strokeOpacity={0.4}
                strokeWidth={0.7}
              />
              <Line
                x1={Math.max(4, vbW * 0.1)}
                y1={vbH * 0.52}
                x2={Math.max(6, vbW * 0.9)}
                y2={vbH * 0.52}
                stroke="#FFFFFF"
                strokeOpacity={0.22}
                strokeWidth={0.55}
              />
              <Line
                x1={Math.max(4, vbW * 0.09)}
                y1={vbH * 0.78}
                x2={Math.max(6, vbW * 0.91)}
                y2={vbH * 0.78}
                stroke={palette.edge}
                strokeOpacity={0.32}
                strokeWidth={0.65}
              />
            </>
          )}
        </Svg>
      ) : (
        <View style={[styles.fallbackTape, { backgroundColor: palette.base, borderColor: palette.edge }]} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackTape: {
    width: '100%',
    height: '100%',
    borderWidth: 1,
    borderRadius: 2,
  },
});

export default WashiTape;
