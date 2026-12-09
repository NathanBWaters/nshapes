import React, { useId } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Defs, LinearGradient, Path, Polygon, Stop, Svg } from 'react-native-svg';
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
  /** Render a gentle upward bow with tucked-under swallowtail tails & curved drop shadow (like Home subtitle). */
  arched?: boolean;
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
  { fill: string; highlight: string; tail: string; fold: string; border: string; text: string; stitch: string }
> = {
  gold: {
    fill: PAPER.gold,
    highlight: '#F6D578',
    tail: '#D09928',
    fold: PAPER.goldEdge,
    border: PAPER.goldDark,
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
  },
  cream: {
    fill: PAPER.cream,
    highlight: '#FBF5E8',
    tail: '#DFCEB2',
    fold: '#B59B74',
    border: '#C7B290',
    text: PAPER.ink,
    stitch: '#BEA889',
  },
  crimson: {
    fill: PAPER.crimson,
    highlight: '#E55C57',
    tail: '#A62D29',
    fold: '#7C1F1C',
    border: PAPER.crimsonDark,
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
  },
  teal: {
    fill: PAPER.teal,
    highlight: '#35887D',
    tail: '#1B534C',
    fold: '#133C37',
    border: PAPER.tealDark,
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
  },
  lavender: {
    fill: PAPER.lavenderBanner,
    highlight: '#F5EFFC',
    tail: '#CFC0E8',
    fold: '#9C88BF',
    border: '#B8A6D6',
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
  },
  purple: {
    fill: '#8E62B8',
    highlight: '#AC82D4',
    tail: '#6F4796',
    fold: '#523273',
    border: '#66408C',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
  },
  sage: {
    fill: '#8FB784',
    highlight: '#B1D4A7',
    tail: '#729B67',
    fold: '#527549',
    border: '#6A9160',
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
  },
  navy: {
    fill: PAPER.navy,
    highlight: '#33495E',
    tail: '#16222E',
    fold: '#0D151D',
    border: PAPER.navyBorder,
    text: PAPER.cream,
    stitch: PAPER.stitchLight,
  },
  terracotta: {
    fill: '#C24E1A',
    highlight: '#E06E38',
    tail: '#9C3B11',
    fold: '#782B0A',
    border: '#8F360F',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
  },
};

const SIZE_METRICS = {
  xs: { height: 22, wingW: 11, padH: 10, fontSize: 11, iconSize: 11 },
  sm: { height: 27, wingW: 13, padH: 13, fontSize: 12, iconSize: 13 },
  md: { height: 34, wingW: 16, padH: 16, fontSize: 13, iconSize: 15 },
  lg: { height: 40, wingW: 18, padH: 20, fontSize: 14.5, iconSize: 17 },
} as const;

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

/**
 * Swallowtail notched construction-paper ribbon banner with optional folded
 * decorative ribbon tails, wide-span arched upward bow (`arched`) that keeps
 * single-line taglines cleanly inside the band, and top/bottom saddle stitching.
 */
export const PaperRibbon: React.FC<PaperRibbonProps> = ({
  label,
  children,
  tone = 'gold',
  notches = 'both',
  foldedTails = false,
  arched = false,
  stitched = false,
  icon,
  size = 'md',
  style,
  textStyle,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const palette = RIBBON_TONES[tone];
  const m = SIZE_METRICS[size];
  const hasLeftNotch = notches === 'both' || notches === 'left';
  const hasRightNotch = notches === 'both' || notches === 'right';
  const wingH = m.height;
  const wingW = m.wingW;

  const hasSvg = isSvgEl(Svg);
  const hasPolygon = isSvgEl(Polygon);
  const hasPath = isSvgEl(Path);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

  // Arched ribbon mode: wide usable text span (91% width), gentle upward bow, zero wrap/spill
  if (arched) {
    const archH = wingH + 10;
    return (
      <View testID={testID} style={[styles.archedHost, { minHeight: archH }, style]}>
        {hasSvg && hasPath && (
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <Svg width="100%" height="100%" viewBox="0 0 360 48" preserveAspectRatio="none">
              {hasGradient && (
                <Defs>
                  <LinearGradient id={`pr-arch-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={palette.tail} />
                    <Stop offset="0.1" stopColor={palette.fill} />
                    <Stop offset="0.5" stopColor={palette.highlight} />
                    <Stop offset="0.9" stopColor={palette.fill} />
                    <Stop offset="1" stopColor={palette.tail} />
                  </LinearGradient>
                </Defs>
              )}

              {/* Soft curved tabletop drop shadow beneath the entire arched ribbon */}
              <Path
                d="M 1 16 L 26 12 Q 180 2 334 12 L 359 16 L 351 29 L 359 43 L 332 39 Q 180 31 28 39 L 1 43 L 9 29 Z"
                fill={PAPER.ink}
                fillOpacity={0.16}
                transform="translate(0, 2)"
              />

              {/* Compact tucked-under left swallowtail tail */}
              <Path
                d="M 1 15 L 25 11 L 25 39 L 1 43 L 10 29 Z"
                fill={palette.tail}
                stroke={palette.border}
                strokeWidth={1.05}
                strokeLinejoin="round"
              />
              {/* Compact tucked-under right swallowtail tail */}
              <Path
                d="M 359 15 L 335 11 L 335 39 L 359 43 L 350 29 Z"
                fill={palette.tail}
                stroke={palette.border}
                strokeWidth={1.05}
                strokeLinejoin="round"
              />
              {/* Dark tucked paper fold creases */}
              <Path d="M 15 36 L 25 34 L 25 40 Z" fill={palette.fold} />
              <Path d="M 345 36 L 335 34 L 335 40 Z" fill={palette.fold} />

              {/* Wide-span gently upward-bowed main ribbon band (x=15..345) */}
              <Path
                d="M 15 9 Q 180 1 345 9 L 345 38 Q 180 30 15 38 Z"
                fill={hasGradient ? `url(#pr-arch-${safeId})` : palette.fill}
                stroke={palette.border}
                strokeWidth={1.2}
                strokeLinejoin="round"
              />

              {/* Subtle curved top catchlight seam */}
              <Path
                d="M 19 11 Q 180 3.5 341 11"
                fill="none"
                stroke="#FFFDF6"
                strokeOpacity={0.55}
                strokeWidth={1}
              />

              {stitched && (
                <>
                  <Path
                    d="M 21 13 Q 180 5.5 339 13"
                    fill="none"
                    stroke={palette.stitch}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                  />
                  <Path
                    d="M 21 34 Q 180 26.5 339 34"
                    fill="none"
                    stroke={palette.stitch}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                  />
                </>
              )}
            </Svg>
          </View>
        )}

        <View
          style={[
            styles.archedContent,
            {
              paddingHorizontal: m.padH + 10,
              paddingTop: 5,
              paddingBottom: 9,
            },
          ]}
        >
          <View style={styles.contentRow}>
            {icon ? <Icon name={icon} size={m.iconSize} color={palette.text} /> : null}
            {children ?? (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[
                  styles.label,
                  styles.archedLabel,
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
      </View>
    );
  }

  return (
    <View testID={testID} style={[styles.host, PAPER_SHADOW.sm, style]}>
      {/* Optional tucked left folded ribbon tail */}
      {foldedTails && hasSvg && hasPolygon && (
        <View pointerEvents="none" style={[styles.tailWrap, styles.tailLeft, { height: wingH }]}>
          <Svg width={wingW + 6} height={wingH} viewBox="0 0 24 32" preserveAspectRatio="none">
            <Polygon
              points="0,4 24,4 24,32 0,32 8,18"
              fill={palette.tail}
              stroke={palette.border}
              strokeWidth={1}
              strokeLinejoin="round"
            />
            <Polygon points="15,4 24,4 24,11" fill={palette.fold} />
          </Svg>
        </View>
      )}

      {/* Optional tucked right folded ribbon tail */}
      {foldedTails && hasSvg && hasPolygon && (
        <View pointerEvents="none" style={[styles.tailWrap, styles.tailRight, { height: wingH }]}>
          <Svg width={wingW + 6} height={wingH} viewBox="0 0 24 32" preserveAspectRatio="none">
            <Polygon
              points="0,4 24,4 16,18 24,32 0,32"
              fill={palette.tail}
              stroke={palette.border}
              strokeWidth={1}
              strokeLinejoin="round"
            />
            <Polygon points="0,4 9,4 0,11" fill={palette.fold} />
          </Svg>
        </View>
      )}

      <View style={styles.bandRow}>
        {/* Left swallowtail V-notch wing */}
        {hasLeftNotch && !foldedTails && hasSvg && hasPolygon && (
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
        {hasRightNotch && !foldedTails && hasSvg && hasPolygon && (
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
  archedHost: {
    position: 'relative',
    alignSelf: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
  },
  archedContent: {
    position: 'relative',
    zIndex: 3,
    alignItems: 'center',
    justifyContent: 'center',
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
    borderTopWidth: 1,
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
    maxWidth: '100%',
  },
  label: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  archedLabel: {
    letterSpacing: 0.15,
    textAlign: 'center',
  },
});

export default PaperRibbon;
