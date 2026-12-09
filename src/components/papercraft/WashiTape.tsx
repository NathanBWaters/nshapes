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

const TAPE_FILLS: Record<WashiTapeVariant, { base: string; edge: string; sheen: string }> = {
  cream: { base: '#F3E9D4', edge: '#D1C0A0', sheen: '#FCF7EB' },
  kraft: { base: '#DEC69D', edge: '#B49162', sheen: '#F4E6C8' },
  mint: { base: '#C8E2D4', edge: '#93BAA4', sheen: '#EBF6F0' },
  lavender: { base: '#E0D4F0', edge: '#B09AD4', sheen: '#F5EFFC' },
  gold: { base: '#F2D68A', edge: '#C89E44', sheen: '#FCEFC4' },
  plaid: { base: '#F5ECD8', edge: '#CCB99A', sheen: '#FCF7EB' },
  stripe: { base: '#F5ECD8', edge: '#CEBE9F', sheen: '#FCF7EB' },
};

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

/**
 * Translucent pastel Japanese masking / washi tape strip with crisp serrated
 * hand-torn ends, woven pastel rainbow plaid / stripe patterns, paper crepe
 * fibers, and a delicate bottom contact shadow.
 */
export const WashiTape: React.FC<WashiTapeProps> = ({
  variant = 'cream',
  angle = -4,
  width = 58,
  height = 18,
  opacity = 0.88,
  style,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `wt-g-${safeId}`;
  const patId = `wt-p-${safeId}`;
  const palette = TAPE_FILLS[variant];

  const hasSvg = isSvgEl(Svg) && isSvgEl(Path);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);
  const hasPattern = isSvgEl(Defs) && isSvgEl(Pattern) && isSvgEl(Rect);
  const hasLine = isSvgEl(Line);
  const usePattern = (variant === 'plaid' || variant === 'stripe') && hasPattern;

  // Crisp irregular hand-torn serrated tape ends in normalized 100×32 space
  const tapePath =
    'M 4.5 2 L 95.5 2 L 98.5 5.2 L 95.8 8.8 L 99.2 12.6 L 96.1 16.4 L 99.0 20.6 L 95.6 24.4 L 98.2 28.4 L 95.0 30 L 5.0 30 L 1.8 27.6 L 4.6 23.8 L 1.2 19.6 L 4.4 15.8 L 1.0 11.8 L 4.2 8.2 L 1.6 4.8 Z';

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
        <Svg width={width} height={height} viewBox="0 0 100 32" preserveAspectRatio="none">
          {(hasGradient || usePattern) && (
            <Defs>
              {hasGradient && (
                <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={palette.sheen} stopOpacity="0.42" />
                  <Stop offset="0.35" stopColor={palette.base} stopOpacity="0.04" />
                  <Stop offset="0.82" stopColor={PAPER.ink} stopOpacity="0.05" />
                  <Stop offset="1" stopColor={PAPER.ink} stopOpacity="0.16" />
                </LinearGradient>
              )}

              {/* Woven translucent pastel rainbow plaid (soft pink / mint / butter / sky) */}
              {variant === 'plaid' && hasPattern && (
                <Pattern id={patId} width="18" height="18" patternUnits="userSpaceOnUse">
                  <Rect width="18" height="18" fill={palette.base} />
                  {/* Horizontal pastel weft threads */}
                  <Rect x="0" y="1.5" width="18" height="4.2" fill="#F2A4B6" fillOpacity="0.52" />
                  <Rect x="0" y="7.4" width="18" height="3.2" fill="#F8DC88" fillOpacity="0.52" />
                  <Rect x="0" y="12.2" width="18" height="4.2" fill="#A0D1EE" fillOpacity="0.52" />
                  {/* Vertical pastel warp threads (overlap creates authentic woven intersections) */}
                  <Rect x="1.5" y="0" width="4.4" height="18" fill="#B2DFC2" fillOpacity="0.52" />
                  <Rect x="7.8" y="0" width="3.4" height="18" fill="#D6C0EE" fillOpacity="0.44" />
                  <Rect x="12.6" y="0" width="4.2" height="18" fill="#F5C0CB" fillOpacity="0.48" />
                  {/* Delicate white cotton weave threads */}
                  <Rect x="0" y="6.2" width="18" height="0.7" fill="#FFFFFF" fillOpacity="0.55" />
                  <Rect x="6.5" y="0" width="0.7" height="18" fill="#FFFFFF" fillOpacity="0.55" />
                </Pattern>
              )}

              {/* Diagonal pastel candy-striped washi tape (pink / mint / butter / sky) */}
              {variant === 'stripe' && hasPattern && (
                <Pattern
                  id={patId}
                  width="18"
                  height="18"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(30)"
                >
                  <Rect width="18" height="18" fill={palette.base} />
                  <Rect x="0" y="0" width="4.2" height="18" fill="#9ED1EE" fillOpacity="0.62" />
                  <Rect x="4.6" y="0" width="4.0" height="18" fill="#F3B0C0" fillOpacity="0.6" />
                  <Rect x="9.0" y="0" width="4.0" height="18" fill="#B4DFC2" fillOpacity="0.62" />
                  <Rect x="13.4" y="0" width="3.8" height="18" fill="#F7DC88" fillOpacity="0.64" />
                </Pattern>
              )}
            </Defs>
          )}

          {/* Delicate double-layer tabletop contact shadow along bottom edge */}
          <Path d={tapePath} fill={PAPER.ink} fillOpacity={0.09} transform="translate(0, 2.4)" />
          <Path d={tapePath} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 1.3)" />

          {/* Base translucent tape silhouette */}
          <Path
            d={tapePath}
            fill={usePattern ? `url(#${patId})` : palette.base}
            stroke={palette.edge}
            strokeWidth={1.05}
            strokeLinejoin="round"
          />

          {/* Matte crepe tape sheen + soft bottom bevel */}
          {hasGradient && <Path d={tapePath} fill={`url(#${gradId})`} />}

          {/* Delicate horizontal crepe-paper fiber ribs */}
          {hasLine && (
            <>
              <Line x1="7" y1="6.5" x2="93" y2="6.5" stroke="#FFFFFF" strokeOpacity={0.42} strokeWidth={0.85} />
              <Line x1="9" y1="15.5" x2="91" y2="15.5" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={0.65} />
              <Line x1="8" y1="25" x2="92" y2="25" stroke={palette.edge} strokeOpacity={0.34} strokeWidth={0.75} />
            </>
          )}
        </Svg>
      ) : (
        <View style={[styles.fallbackTape, { backgroundColor: palette.base, borderColor: palette.edge }]} />
      )}
    </View>
  );
};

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
