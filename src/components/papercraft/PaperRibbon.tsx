import React, { memo, useId } from 'react';
import {
  Platform,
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
import { PaperTextureLayer } from '@/utils/paperTextures';
import { CraftIcon, type CraftIconName } from './CraftIcons';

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
  /**
   * Render a graceful curved paper ribbon with shaded folded swallowtails:
   * - `true` or `'up'`: gentle upward crown arch (Home subtitle `01-home`, Summit map header `13-summit-map`)
   * - `'down'`: gentle smiling cradle arch sweeping beneath a pedestal (Reward Theater caption `08-reward-theater`)
   */
  curved?: boolean | 'up' | 'down';
  /** Render dashed saddle-stitch seams along top and bottom edges. */
  stitched?: boolean;
  /** Optional leading cel-shaded CraftIcon (preferred over `icon`). */
  craftIcon?: CraftIconName;
  /** Optional size override for `craftIcon`. */
  craftIconSize?: number;
  /** Optional leading registered icon (100% backward-compatible). */
  icon?: IconName;
  /** Ribbon size preset. Defaults to `'md'`. */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

const RIBBON_TONES: Record<
  PaperRibbonTone,
  { fill: string; highlight: string; tail: string; fold: string; border: string; text: string; stitch: string; isDark?: boolean }
> = {
  gold: {
    fill: PAPER.gold,
    highlight: '#FFE782',
    tail: '#D8A21D',
    fold: PAPER.goldEdge,
    border: PAPER.goldDark,
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
  },
  cream: {
    fill: PAPER.cream,
    highlight: '#FFFDF7',
    tail: '#DFCCA8',
    fold: '#AD926A',
    border: '#C4AB84',
    text: PAPER.ink,
    stitch: '#B89E7A',
  },
  crimson: {
    fill: PAPER.crimson,
    highlight: '#E66862',
    tail: '#A6322D',
    fold: '#7C201C',
    border: PAPER.crimsonDark,
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    isDark: true,
  },
  teal: {
    fill: PAPER.teal,
    highlight: '#3A8B8C',
    tail: '#1D5657',
    fold: '#133D3E',
    border: PAPER.tealDark,
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    isDark: true,
  },
  lavender: {
    fill: PAPER.lavenderBanner,
    highlight: '#F6F1FE',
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
    isDark: true,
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
    highlight: '#384B5F',
    tail: '#192430',
    fold: '#101822',
    border: PAPER.navyBorder,
    text: PAPER.cream,
    stitch: PAPER.stitchLight,
    isDark: true,
  },
  terracotta: {
    fill: '#C24E1A',
    highlight: '#E06E38',
    tail: '#9C3B11',
    fold: '#782B0A',
    border: '#8F360F',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    isDark: true,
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
 * Textured swallowtail notched construction-paper ribbon banner with shaded
 * folded decorative ribbon tails, authentic graceful `curved` / `arched`
 * upward-crown or smiling-cradle paper curves (`01-home`, `08-reward-theater`,
 * `13-summit-map`), optional `craftIcon`, and top/bottom saddle stitching.
 */
export const PaperRibbon: React.FC<PaperRibbonProps> = memo(function PaperRibbon({
  label,
  children,
  tone = 'gold',
  notches = 'both',
  foldedTails = false,
  arched = false,
  curved = false,
  stitched = false,
  craftIcon,
  craftIconSize,
  icon,
  size = 'md',
  style,
  textStyle,
  testID,
}) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const palette = RIBBON_TONES[tone];
  const m = SIZE_METRICS[size];
  const hasLeftNotch = notches === 'both' || notches === 'left';
  const hasRightNotch = notches === 'both' || notches === 'right';
  const wingH = m.height;
  const wingW = m.wingW;
  const resolvedCraftSize = craftIconSize ?? m.iconSize + 2;

  const hasSvg = isSvgEl(Svg);
  const hasPolygon = isSvgEl(Polygon);
  const hasPath = isSvgEl(Path);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

  const curveMode: 'up' | 'down' | null =
    curved === 'down'
      ? 'down'
      : curved === true || curved === 'up' || arched
        ? 'up'
        : null;

  const renderIcon = () => {
    if (craftIcon) {
      return <CraftIcon name={craftIcon} size={resolvedCraftSize} />;
    }
    if (icon) {
      return <Icon name={icon} size={m.iconSize} color={palette.text} noShadow />;
    }
    return null;
  };

  // Curved / Arched ribbon mode: unmistakable graceful paper arch + shaded folded swallowtails
  if (curveMode !== null) {
    const isDown = curveMode === 'down';
    const archH = wingH + 16;

    // Gentle upward crown arch (01-home subtitle) vs gentle downward smiling cradle arch (08-reward-theater)
    const shadowPath = isDown
      ? 'M 2 9 L 36 16 Q 180 30 324 16 L 358 9 L 348 25 L 358 41 L 322 46 Q 180 60 38 46 L 2 41 L 12 25 Z'
      : 'M 2 24 L 34 18 Q 180 2 326 18 L 358 24 L 348 39 L 358 55 L 324 50 Q 180 36 36 50 L 2 55 L 12 39 Z';

    const leftTailPath = isDown
      ? 'M 2 7 L 36 14 L 36 44 L 2 39 L 13 23 Z'
      : 'M 2 23 L 34 17 L 34 48 L 2 54 L 13 38.5 Z';
    const rightTailPath = isDown
      ? 'M 358 7 L 324 14 L 324 44 L 358 39 L 347 23 Z'
      : 'M 358 23 L 326 17 L 326 48 L 358 54 L 347 38.5 Z';

    const leftFoldPath = isDown
      ? 'M 24 13 L 36 15 L 36 22 Z'
      : 'M 22 45 L 34 42 L 34 49 Z';
    const rightFoldPath = isDown
      ? 'M 336 13 L 324 15 L 324 22 Z'
      : 'M 338 45 L 326 42 L 326 49 Z';

    const bandPath = isDown
      ? 'M 24 11 Q 180 26 336 11 L 336 44 Q 180 59 24 44 Z'
      : 'M 22 15 Q 180 0 338 15 L 338 47 Q 180 32 22 47 Z';

    const catchlightPath = isDown
      ? 'M 28 13 Q 180 27.5 332 13'
      : 'M 26 17 Q 180 2.5 334 17';

    const stitchTopPath = isDown
      ? 'M 29 15.5 Q 180 30 331 15.5'
      : 'M 28 19.5 Q 180 5 332 19.5';
    const stitchBotPath = isDown
      ? 'M 29 40.5 Q 180 55 331 40.5'
      : 'M 28 43 Q 180 28.5 332 43';

    return (
      <View testID={testID} style={[styles.archedHost, { minHeight: archH }, style]}>
        {hasSvg && hasPath && (
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <Svg width="100%" height="100%" viewBox="0 0 360 62" preserveAspectRatio="none">
              {hasGradient && (
                <Defs>
                  <LinearGradient id={`pr-arch-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={palette.tail} />
                    <Stop offset="0.11" stopColor={palette.fill} />
                    <Stop offset="0.5" stopColor={palette.highlight} />
                    <Stop offset="0.89" stopColor={palette.fill} />
                    <Stop offset="1" stopColor={palette.tail} />
                  </LinearGradient>
                </Defs>
              )}

              {/* Soft curved tabletop drop shadow beneath the entire curved ribbon */}
              <Path d={shadowPath} fill={PAPER.ink} fillOpacity={0.12} transform="translate(0, 3.2)" />
              <Path d={shadowPath} fill={PAPER.ink} fillOpacity={0.22} transform="translate(0, 1.5)" />

              {/* Tucked-under left & right swallowtail tails */}
              <Path
                d={leftTailPath}
                fill={palette.tail}
                stroke={palette.border}
                strokeWidth={1.1}
                strokeLinejoin="round"
              />
              <Path
                d={rightTailPath}
                fill={palette.tail}
                stroke={palette.border}
                strokeWidth={1.1}
                strokeLinejoin="round"
              />
              {/* Shaded paper V-fold creases behind band edges */}
              <Path d={leftFoldPath} fill={palette.fold} />
              <Path d={rightFoldPath} fill={palette.fold} />

              {/* Graceful curved main paper ribbon band */}
              <Path
                d={bandPath}
                fill={hasGradient ? `url(#pr-arch-${safeId})` : palette.fill}
                stroke={palette.border}
                strokeWidth={1.25}
                strokeLinejoin="round"
              />

              {/* Subtle curved top sunlit catchlight seam */}
              <Path
                d={catchlightPath}
                fill="none"
                stroke="#FFFDF6"
                strokeOpacity={0.72}
                strokeWidth={1.05}
              />

              {stitched && (
                <>
                  <Path
                    d={stitchTopPath}
                    fill="none"
                    stroke={palette.stitch}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                  />
                  <Path
                    d={stitchBotPath}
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
              paddingHorizontal: m.padH + 18,
              paddingTop: isDown ? 10 : 6,
              paddingBottom: isDown ? 7 : 11,
            },
          ]}
        >
          <View style={styles.contentRow}>
            {renderIcon()}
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
        {/* Left swallowtail V-notch wing (1.5px overlap under center band eliminates subpixel gaps) */}
        {hasLeftNotch && !foldedTails && hasSvg && hasPolygon && (
          <View pointerEvents="none" style={{ width: wingW, height: wingH, marginRight: -1.5, zIndex: 1 }}>
            <Svg width={wingW} height={wingH} viewBox="0 0 18 32" preserveAspectRatio="none">
              <Polygon
                points="0,0 18,0 18,32 0,32 8,16"
                fill={palette.fill}
                stroke={palette.border}
                strokeWidth={1.2}
                strokeLinejoin="round"
              />
              <Polygon points="14,1 18,1 18,31 14,31" fill={palette.fill} />
            </Svg>
          </View>
        )}

        {/* Center textured cardstock ribbon band */}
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
          <PaperTextureLayer
            tone="cream"
            opacity={Platform.OS === 'web' ? (palette.isDark ? 0.22 : 0.3) : 0.14}
            blendMode="multiply"
          />
          <View
            pointerEvents="none"
            style={[
              styles.bandTopHighlight,
              { backgroundColor: palette.isDark ? 'rgba(255,253,245,0.14)' : 'rgba(255,253,245,0.55)' },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.bandBottomShade,
              { backgroundColor: palette.isDark ? 'rgba(0,0,0,0.16)' : 'rgba(92,68,44,0.08)' },
            ]}
          />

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
            {renderIcon()}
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
          <View pointerEvents="none" style={{ width: wingW, height: wingH, marginLeft: -1.5, zIndex: 1 }}>
            <Svg width={wingW} height={wingH} viewBox="0 0 18 32" preserveAspectRatio="none">
              <Polygon
                points="0,0 18,0 10,16 18,32 0,32"
                fill={palette.fill}
                stroke={palette.border}
                strokeWidth={1.2}
                strokeLinejoin="round"
              />
              <Polygon points="0,1 4,1 4,31 0,31" fill={palette.fill} />
            </Svg>
          </View>
        )}
      </View>
    </View>
  );
});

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
    zIndex: 2,
    justifyContent: 'center',
    alignItems: 'center',
    borderTopWidth: 1.2,
    borderBottomWidth: 1.5,
    overflow: 'hidden',
  },
  bandTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    zIndex: 1,
  },
  bandBottomShade: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2,
    zIndex: 1,
  },
  stitchLine: {
    position: 'absolute',
    left: 4,
    right: 4,
    height: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    zIndex: 2,
  },
  stitchTop: {
    top: 3,
  },
  stitchBottom: {
    bottom: 3,
  },
  contentRow: {
    position: 'relative',
    zIndex: 3,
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
