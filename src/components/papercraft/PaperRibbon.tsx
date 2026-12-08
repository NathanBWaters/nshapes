import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Polygon, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';

export type PaperRibbonTone =
  | 'gold'
  | 'cream'
  | 'crimson'
  | 'teal'
  | 'lavender'
  | 'purple'
  | 'sage'
  | 'navy'
  | 'terracotta';

export interface PaperRibbonProps {
  /** Text label displayed inside the ribbon. */
  label?: string;
  /** Optional custom content inside the ribbon (replaces `label`). */
  children?: React.ReactNode;
  /** Paper ribbon fill color. Defaults to `'gold'`. */
  tone?: PaperRibbonTone;
  /** Which ends have swallowtail V-notches. Defaults to `'both'`. */
  notches?: 'both' | 'right' | 'left' | 'none';
  /** Render tucked darker folded ribbon tails behind the left & right ends (like Home subtitle & Reward ribbon). */
  foldedTails?: boolean;
  /** Render dashed saddle-stitch seams along top and bottom edges. */
  stitched?: boolean;
  /** Optional leading icon. */
  icon?: IconName;
  /** Ribbon size preset. Defaults to `'md'`. */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

const RIBBON_TONES: Record<
  PaperRibbonTone,
  { fill: string; tail: string; fold: string; border: string; text: string; stitch: string }
> = {
  gold: {
    fill: PAPER.gold,
    tail: '#DDA92A',
    fold: PAPER.goldEdge,
    border: PAPER.goldDark,
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
  },
  cream: {
    fill: PAPER.cream,
    tail: '#E5D8C0',
    fold: PAPER.kraftDark,
    border: '#CEBE9F',
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
  },
  crimson: {
    fill: PAPER.crimson,
    tail: '#A62D29',
    fold: '#7C1F1C',
    border: PAPER.crimsonDark,
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
  },
  teal: {
    fill: PAPER.teal,
    tail: '#1B534C',
    fold: '#133C37',
    border: PAPER.tealDark,
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
  },
  lavender: {
    fill: PAPER.lavenderBanner,
    tail: '#CFC0E8',
    fold: '#9C88BF',
    border: '#B8A6D6',
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
  },
  purple: {
    fill: '#8E62B8',
    tail: '#6F4796',
    fold: '#523273',
    border: '#66408C',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
  },
  sage: {
    fill: '#8FB784',
    tail: '#729B67',
    fold: '#527549',
    border: '#6A9160',
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
  },
  navy: {
    fill: PAPER.navy,
    tail: '#16222E',
    fold: '#0D151D',
    border: PAPER.navyBorder,
    text: PAPER.cream,
    stitch: PAPER.stitchLight,
  },
  terracotta: {
    fill: '#C24E1A',
    tail: '#9C3B11',
    fold: '#782B0A',
    border: '#8F360F',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
  },
};

const SIZE_METRICS = {
  xs: { height: 22, wingW: 11, padH: 8, fontSize: 11, iconSize: 11 },
  sm: { height: 26, wingW: 13, padH: 10, fontSize: 12, iconSize: 13 },
  md: { height: 32, wingW: 16, padH: 14, fontSize: 13.5, iconSize: 15 },
  lg: { height: 38, wingW: 18, padH: 18, fontSize: 15, iconSize: 17 },
} as const;

/**
 * Swallowtail notched construction-paper ribbon banner with optional folded
 * decorative ribbon tails and top/bottom dashed saddle-stitch seams.
 */
export const PaperRibbon: React.FC<PaperRibbonProps> = ({
  label,
  children,
  tone = 'gold',
  notches = 'both',
  foldedTails = false,
  stitched = false,
  icon,
  size = 'md',
  style,
  textStyle,
  testID,
}) => {
  const palette = RIBBON_TONES[tone];
  const m = SIZE_METRICS[size];
  const hasLeftNotch = notches === 'both' || notches === 'left';
  const hasRightNotch = notches === 'both' || notches === 'right';
  const wingH = m.height;
  const wingW = m.wingW;

  return (
    <View testID={testID} style={[styles.host, PAPER_SHADOW.sm, style]}>
      {/* Optional tucked left folded ribbon tail */}
      {foldedTails && (
        <View pointerEvents="none" style={[styles.tailWrap, styles.tailLeft, { height: wingH }]}>
          <Svg width={wingW + 6} height={wingH} viewBox="0 0 24 32" preserveAspectRatio="none">
            <Polygon points="0,4 24,4 24,32 0,32 8,18" fill={palette.tail} />
            <Polygon points="15,4 24,4 24,11" fill={palette.fold} />
          </Svg>
        </View>
      )}

      {/* Optional tucked right folded ribbon tail */}
      {foldedTails && (
        <View pointerEvents="none" style={[styles.tailWrap, styles.tailRight, { height: wingH }]}>
          <Svg width={wingW + 6} height={wingH} viewBox="0 0 24 32" preserveAspectRatio="none">
            <Polygon points="0,4 24,4 16,18 24,32 0,32" fill={palette.tail} />
            <Polygon points="0,4 9,4 0,11" fill={palette.fold} />
          </Svg>
        </View>
      )}

      <View style={styles.bandRow}>
        {/* Left swallowtail V-notch wing */}
        {hasLeftNotch && !foldedTails && (
          <View pointerEvents="none" style={{ width: wingW, height: wingH, marginRight: -1 }}>
            <Svg width={wingW} height={wingH} viewBox="0 0 18 32" preserveAspectRatio="none">
              <Polygon
                points="0,0 18,0 18,32 0,32 8,16"
                fill={palette.fill}
                stroke={palette.border}
                strokeWidth={1.2}
                strokeLinejoin="round"
              />
              {/* Mask right seam stroke so wing fuses seamlessly with center */}
              <Polygon points="15,1 18,1 18,31 15,31" fill={palette.fill} />
            </Svg>
          </View>
        )}

        {/* Center ribbon band */}
        <View
          style={[
            styles.centerBand,
            {
              minHeight: wingH,
              paddingHorizontal: m.padH,
              backgroundColor: palette.fill,
              borderTopColor: palette.border,
              borderBottomColor: palette.border,
              borderLeftWidth: !hasLeftNotch || foldedTails ? 1.2 : 0,
              borderRightWidth: !hasRightNotch || foldedTails ? 1.2 : 0,
              borderLeftColor: palette.border,
              borderRightColor: palette.border,
              borderRadius: !hasLeftNotch && !hasRightNotch ? 4 : foldedTails ? 3 : 0,
            },
          ]}
        >
          {stitched && (
            <>
              <View
                pointerEvents="none"
                style={[styles.stitchLine, styles.stitchTop, { borderColor: palette.stitch }]}
              />
              <View
                pointerEvents="none"
                style={[styles.stitchLine, styles.stitchBottom, { borderColor: palette.stitch }]}
              />
            </>
          )}

          <View style={styles.contentRow}>
            {icon ? <Icon name={icon} size={m.iconSize} color={palette.text} /> : null}
            {children ?? (
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  {
                    color: palette.text,
                    fontSize: m.fontSize,
                  },
                  textStyle,
                ]}
              >
                {label}
              </Text>
            )}
          </View>
        </View>

        {/* Right swallowtail V-notch wing */}
        {hasRightNotch && !foldedTails && (
          <View pointerEvents="none" style={{ width: wingW, height: wingH, marginLeft: -1 }}>
            <Svg width={wingW} height={wingH} viewBox="0 0 18 32" preserveAspectRatio="none">
              <Polygon
                points="0,0 18,0 10,16 18,32 0,32"
                fill={palette.fill}
                stroke={palette.border}
                strokeWidth={1.2}
                strokeLinejoin="round"
              />
              <Polygon points="0,1 3,1 3,31 0,31" fill={palette.fill} />
            </Svg>
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  host: {
    position: 'relative',
    alignSelf: 'flex-start',
  },
  bandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 2,
  },
  tailWrap: {
    position: 'absolute',
    top: 4,
    zIndex: 1,
  },
  tailLeft: {
    left: -14,
  },
  tailRight: {
    right: -14,
  },
  centerBand: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    borderTopWidth: 1.2,
    borderBottomWidth: 1.5,
  },
  stitchLine: {
    position: 'absolute',
    left: 4,
    right: 4,
    height: 0,
    borderTopWidth: 1.2,
    borderStyle: 'dashed',
  },
  stitchTop: {
    top: 3,
  },
  stitchBottom: {
    bottom: 3,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  label: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});

export default PaperRibbon;
