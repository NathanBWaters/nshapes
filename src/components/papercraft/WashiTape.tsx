import React, { useId } from 'react';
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
  /** Overall translucency (`0..1`). Defaults to `0.86`. */
  opacity?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const TAPE_FILLS: Record<WashiTapeVariant, { base: string; edge: string; accent?: string }> = {
  cream: { base: '#F5ECDA', edge: '#DFD2B8' },
  kraft: { base: '#DFC79F', edge: '#B9986B' },
  mint: { base: '#CBE6D8', edge: '#9EC5B1' },
  lavender: { base: '#E2D6F4', edge: '#BBA7DD' },
  gold: { base: '#F7DD94', edge: '#D6B15B' },
  plaid: { base: '#F6EFE0', edge: '#D4C3A7', accent: '#E8A5B4' },
  stripe: { base: '#F8F2E4', edge: '#D9CBB2', accent: '#A8D2EB' },
};

/**
 * Translucent pastel masking / washi tape strip with torn serrated SVG ends
 * for pinning speech bubbles, folder headers, banners, and friend codes.
 */
export const WashiTape: React.FC<WashiTapeProps> = ({
  variant = 'cream',
  angle = -4,
  width = 58,
  height = 18,
  opacity = 0.86,
  style,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `wt-g-${safeId}`;
  const patId = `wt-p-${safeId}`;
  const palette = TAPE_FILLS[variant];
  const hasGradient = Boolean(Defs && LinearGradient && Stop);
  const hasPattern = Boolean(Defs && Pattern && Rect);
  const usePattern = (variant === 'plaid' || variant === 'stripe') && hasPattern;

  // Organic torn-tape silhouette in normalized 100×32 space
  const tapePath =
    'M 5 2 L 95 2 L 98 6 L 95 10 L 99 15 L 95 20 L 98 25 L 95 30 L 5 30 L 2 25 L 5 20 L 1 15 L 5 10 L 2 6 Z';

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
      <Svg width={width} height={height} viewBox="0 0 100 32" preserveAspectRatio="none">
        {(hasGradient || usePattern) && (
          <Defs>
            {hasGradient && (
              <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.28" />
                <Stop offset="0.5" stopColor={palette.base} stopOpacity="0.05" />
                <Stop offset="1" stopColor={PAPER.ink} stopOpacity="0.08" />
              </LinearGradient>
            )}

            {variant === 'plaid' && hasPattern && (
              <Pattern id={patId} width="16" height="16" patternUnits="userSpaceOnUse">
                <Rect width="16" height="16" fill={palette.base} />
                <Rect x="0" y="2" width="16" height="4" fill="#F0B5C1" fillOpacity="0.45" />
                <Rect x="0" y="10" width="16" height="3" fill="#B5D8EE" fillOpacity="0.45" />
                <Rect x="3" y="0" width="4" height="16" fill="#C4DFC2" fillOpacity="0.45" />
                <Rect x="11" y="0" width="3" height="16" fill="#F3D68C" fillOpacity="0.48" />
              </Pattern>
            )}

            {variant === 'stripe' && hasPattern && (
              <Pattern
                id={patId}
                width="14"
                height="14"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(28)"
              >
                <Rect width="14" height="14" fill={palette.base} />
                <Rect x="0" y="0" width="4" height="14" fill="#A9D4EC" fillOpacity="0.58" />
                <Rect x="4.5" y="0" width="3.5" height="14" fill="#F4C0C8" fillOpacity="0.55" />
                <Rect x="9" y="0" width="3" height="14" fill="#F4DD95" fillOpacity="0.58" />
              </Pattern>
            )}
          </Defs>
        )}

        {/* Soft tabletop contact shadow */}
        <Path d={tapePath} fill={PAPER.ink} fillOpacity={0.13} transform="translate(0, 1.8)" />

        {/* Base tape body */}
        <Path
          d={tapePath}
          fill={usePattern ? `url(#${patId})` : palette.base}
          stroke={palette.edge}
          strokeWidth={1.1}
        />

        {/* Subtle matte tape sheen */}
        {hasGradient && <Path d={tapePath} fill={`url(#${gradId})`} />}

        {/* Faint horizontal paper fiber lines */}
        <Line x1="8" y1="8" x2="92" y2="8" stroke="#FFFFFF" strokeOpacity={0.32} strokeWidth={0.8} />
        <Line x1="10" y1="24" x2="90" y2="24" stroke={palette.edge} strokeOpacity={0.28} strokeWidth={0.7} />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default WashiTape;
