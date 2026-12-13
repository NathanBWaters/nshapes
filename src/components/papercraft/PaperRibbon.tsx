import React, { memo } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Defs, Path, Polygon, Svg } from 'react-native-svg';
import type { IconName } from '@/components/Icon';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { PaperTextureLayer } from '@/utils/paperTextures';
import type { CraftIconName } from './CraftIcons';
import { CraftSlotIcon, LinearGrad, SVG_CAPS, craftBaseStyles, useSafeSvgId } from './craftHelpers';

export type PaperRibbonTone = 'gold' | 'cream' | 'crimson' | 'teal' | 'lavender' | 'purple' | 'sage' | 'navy' | 'terracotta';

export interface PaperRibbonProps {
  label?: string; children?: React.ReactNode; tone?: PaperRibbonTone;
  notches?: 'both' | 'right' | 'left' | 'none'; foldedTails?: boolean; arched?: boolean;
  curved?: boolean | 'up' | 'down'; stitched?: boolean; craftIcon?: CraftIconName;
  craftIconSize?: number; icon?: IconName; size?: 'xs' | 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle>; testID?: string;
}

const RIBBON_TONES: Record<PaperRibbonTone, {
  fill: string; highlight: string; tail: string; fold: string; border: string; text: string; stitch: string; isDark?: boolean;
}> = {
  gold: { fill: PAPER.gold, highlight: '#FFE782', tail: '#D8A21D', fold: PAPER.goldEdge, border: PAPER.goldDark, text: PAPER.ink, stitch: PAPER.stitchDark },
  cream: { fill: PAPER.cream, highlight: '#FFFDF7', tail: '#DFCCA8', fold: '#AD926A', border: '#C4AB84', text: PAPER.ink, stitch: '#B89E7A' },
  crimson: { fill: PAPER.crimson, highlight: '#E66862', tail: '#A6322D', fold: '#7C201C', border: PAPER.crimsonDark, text: '#FFFFFF', stitch: PAPER.stitchLight, isDark: true },
  teal: { fill: PAPER.teal, highlight: '#3A8B8C', tail: '#1D5657', fold: '#133D3E', border: PAPER.tealDark, text: '#FFFFFF', stitch: PAPER.stitchLight, isDark: true },
  lavender: { fill: PAPER.lavenderBanner, highlight: '#F6F1FE', tail: '#CFC0E8', fold: '#9C88BF', border: '#B8A6D6', text: PAPER.ink, stitch: PAPER.stitchDark },
  purple: { fill: '#8E62B8', highlight: '#AC82D4', tail: '#6F4796', fold: '#523273', border: '#66408C', text: '#FFFFFF', stitch: PAPER.stitchLight, isDark: true },
  sage: { fill: '#8FB784', highlight: '#B1D4A7', tail: '#729B67', fold: '#527549', border: '#6A9160', text: PAPER.ink, stitch: PAPER.stitchDark },
  navy: { fill: PAPER.navy, highlight: '#384B5F', tail: '#192430', fold: '#101822', border: PAPER.navyBorder, text: PAPER.cream, stitch: PAPER.stitchLight, isDark: true },
  terracotta: { fill: '#C24E1A', highlight: '#E06E38', tail: '#9C3B11', fold: '#782B0A', border: '#8F360F', text: '#FFFFFF', stitch: PAPER.stitchLight, isDark: true },
};

const SIZE_METRICS = {
  xs: { height: 22, wingW: 11, padH: 10, fontSize: 11, iconSize: 11 },
  sm: { height: 27, wingW: 13, padH: 13, fontSize: 12, iconSize: 13 },
  md: { height: 34, wingW: 16, padH: 16, fontSize: 13, iconSize: 15 },
  lg: { height: 40, wingW: 18, padH: 20, fontSize: 14.5, iconSize: 17 },
} as const;

const CURVE_PATHS = {
  up: {
    shadow: 'M 2 24 L 34 18 Q 180 2 326 18 L 358 24 L 348 39 L 358 55 L 324 50 Q 180 36 36 50 L 2 55 L 12 39 Z',
    tailL: 'M 2 23 L 34 17 L 34 48 L 2 54 L 13 38.5 Z', tailR: 'M 358 23 L 326 17 L 326 48 L 358 54 L 347 38.5 Z',
    foldL: 'M 22 45 L 34 42 L 34 49 Z', foldR: 'M 338 45 L 326 42 L 326 49 Z',
    band: 'M 22 15 Q 180 0 338 15 L 338 47 Q 180 32 22 47 Z', rim: 'M 26 17 Q 180 2.5 334 17',
    stTop: 'M 28 19.5 Q 180 5 332 19.5', stBot: 'M 28 43 Q 180 28.5 332 43',
  },
  down: {
    shadow: 'M 2 9 L 36 16 Q 180 30 324 16 L 358 9 L 348 25 L 358 41 L 322 46 Q 180 60 38 46 L 2 41 L 12 25 Z',
    tailL: 'M 2 7 L 36 14 L 36 44 L 2 39 L 13 23 Z', tailR: 'M 358 7 L 324 14 L 324 44 L 358 39 L 347 23 Z',
    foldL: 'M 24 13 L 36 15 L 36 22 Z', foldR: 'M 336 13 L 324 15 L 324 22 Z',
    band: 'M 24 11 Q 180 26 336 11 L 336 44 Q 180 59 24 44 Z', rim: 'M 28 13 Q 180 27.5 332 13',
    stTop: 'M 29 15.5 Q 180 30 331 15.5', stBot: 'M 29 40.5 Q 180 55 331 40.5',
  },
} as const;

export const PaperRibbon: React.FC<PaperRibbonProps> = memo(function PaperRibbon({
  label, children, tone = 'gold', notches = 'both', foldedTails = false, arched = false,
  curved = false, stitched = false, craftIcon, craftIconSize, icon, size = 'md', style, textStyle, testID,
}) {
  const safeId = useSafeSvgId();
  const palette = RIBBON_TONES[tone];
  const m = SIZE_METRICS[size];
  const hasLeft = notches === 'both' || notches === 'left';
  const hasRight = notches === 'both' || notches === 'right';
  const curveMode: 'up' | 'down' | null = curved === 'down' ? 'down' : curved === true || curved === 'up' || arched ? 'up' : null;
  const iconEl = <CraftSlotIcon craftIcon={craftIcon} craftSize={craftIconSize ?? m.iconSize + 2} icon={icon} iconSize={m.iconSize} iconColor={palette.text} />;

  if (curveMode !== null) {
    const isDown = curveMode === 'down';
    const p = CURVE_PATHS[curveMode];
    const gradStops = [['0', palette.tail], ['0.11', palette.fill], ['0.5', palette.highlight], ['0.89', palette.fill], ['1', palette.tail]] as const;
    return (
      <View testID={testID} style={[styles.archedHost, { minHeight: m.height + 16 }, style]}>
        {SVG_CAPS.svg && SVG_CAPS.path && (
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <Svg width="100%" height="100%" viewBox="0 0 360 62" preserveAspectRatio="none">
              {SVG_CAPS.gradient && <Defs><LinearGrad id={`pr-arch-${safeId}`} x1={0} y1={0} x2={1} y2={0} stops={gradStops} /></Defs>}
              <Path d={p.shadow} fill={PAPER.ink} fillOpacity={0.12} transform="translate(0, 3.2)" />
              <Path d={p.shadow} fill={PAPER.ink} fillOpacity={0.22} transform="translate(0, 1.5)" />
              <Path d={p.tailL} fill={palette.tail} stroke={palette.border} strokeWidth={1.1} strokeLinejoin="round" />
              <Path d={p.tailR} fill={palette.tail} stroke={palette.border} strokeWidth={1.1} strokeLinejoin="round" />
              <Path d={p.foldL} fill={palette.fold} />
              <Path d={p.foldR} fill={palette.fold} />
              <Path d={p.band} fill={SVG_CAPS.gradient ? `url(#pr-arch-${safeId})` : palette.fill} stroke={palette.border} strokeWidth={1.25} strokeLinejoin="round" />
              <Path d={p.rim} fill="none" stroke="#FFFDF6" strokeOpacity={0.72} strokeWidth={1.05} />
              {stitched && [p.stTop, p.stBot].map((d, i) => <Path key={i} d={d} fill="none" stroke={palette.stitch} strokeWidth={1} strokeDasharray="4 3" />)}
            </Svg>
          </View>
        )}
        <View style={[styles.archedContent, { paddingHorizontal: m.padH + 18, paddingTop: isDown ? 10 : 6, paddingBottom: isDown ? 7 : 11 }]}>
          <View style={styles.contentRow}>
            {iconEl}
            {children ?? (
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82} style={[styles.label, styles.archedLabel, { color: palette.text, fontSize: m.fontSize }, textStyle]}>
                {label}
              </Text>
            )}
          </View>
        </View>
      </View>
    );
  }

  const canPoly = SVG_CAPS.svg && SVG_CAPS.polygon;
  const renderWing = (side: 'left' | 'right', kind: 'tail' | 'notch') => {
    const isL = side === 'left';
    const w = kind === 'tail' ? m.wingW + 6 : m.wingW;
    return (
      <View
        key={side} pointerEvents="none"
        style={kind === 'tail' ? [styles.tailWrap, isL ? styles.tailLeft : styles.tailRight, { height: m.height }] : { width: w, height: m.height, [isL ? 'marginRight' : 'marginLeft']: -1.5, zIndex: 1 }}
      >
        <Svg width={w} height={m.height} viewBox={kind === 'tail' ? '0 0 24 32' : '0 0 18 32'} preserveAspectRatio="none">
          {kind === 'tail' ? (
            <>
              <Polygon points={isL ? '0,4 24,4 24,32 0,32 8,18' : '0,4 24,4 16,18 24,32 0,32'} fill={palette.tail} stroke={palette.border} strokeWidth={1} strokeLinejoin="round" />
              <Polygon points={isL ? '15,4 24,4 24,11' : '0,4 9,4 0,11'} fill={palette.fold} />
            </>
          ) : (
            <>
              <Polygon points={isL ? '0,0 18,0 18,32 0,32 8,16' : '0,0 18,0 10,16 18,32 0,32'} fill={palette.fill} stroke={palette.border} strokeWidth={1.2} strokeLinejoin="round" />
              <Polygon points={isL ? '14,1 18,1 18,31 14,31' : '0,1 4,1 4,31 0,31'} fill={palette.fill} />
            </>
          )}
        </Svg>
      </View>
    );
  };

  return (
    <View testID={testID} style={[styles.host, PAPER_SHADOW.sm, style]}>
      {foldedTails && canPoly && <>{renderWing('left', 'tail')}{renderWing('right', 'tail')}</>}
      <View style={styles.bandRow}>
        {hasLeft && !foldedTails && canPoly && renderWing('left', 'notch')}
        <View
          style={[styles.centerBand, {
            minHeight: m.height, paddingHorizontal: m.padH, backgroundColor: palette.fill,
            borderTopColor: palette.border, borderBottomColor: palette.border, borderLeftColor: palette.border, borderRightColor: palette.border,
            borderLeftWidth: !hasLeft || foldedTails ? 1.2 : 0, borderRightWidth: !hasRight || foldedTails ? 1.2 : 0,
            borderRadius: !hasLeft && !hasRight ? 4 : foldedTails ? 3 : 0,
          }]}
        >
          <PaperTextureLayer tone="cream" opacity={Platform.OS === 'web' ? (palette.isDark ? 0.22 : 0.3) : 0.14} blendMode="multiply" />
          <View pointerEvents="none" style={[craftBaseStyles.topEdge, styles.bandTopHighlight, { backgroundColor: palette.isDark ? 'rgba(255,253,245,0.14)' : 'rgba(255,253,245,0.55)' }]} />
          <View pointerEvents="none" style={[styles.bandBottomShade, { backgroundColor: palette.isDark ? 'rgba(0,0,0,0.16)' : 'rgba(92,68,44,0.08)' }]} />
          {stitched && [styles.stitchTop, styles.stitchBottom].map((s, i) => (
            <View key={i} pointerEvents="none" style={[styles.stitchLine, s, { borderColor: palette.stitch }]} />
          ))}
          <View style={styles.contentRow}>
            {iconEl}
            {children ?? <Text numberOfLines={1} style={[styles.label, { color: palette.text, fontSize: m.fontSize }, textStyle]}>{label}</Text>}
          </View>
        </View>
        {hasRight && !foldedTails && canPoly && renderWing('right', 'notch')}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  host: { position: 'relative', alignSelf: 'flex-start' },
  archedHost: { position: 'relative', alignSelf: 'center', justifyContent: 'center', maxWidth: '100%' },
  archedContent: { position: 'relative', zIndex: 3, alignItems: 'center', justifyContent: 'center' },
  bandRow: { flexDirection: 'row', alignItems: 'center', zIndex: 2 },
  tailWrap: { position: 'absolute', top: 4, zIndex: 1 },
  tailLeft: { left: -14 },
  tailRight: { right: -14 },
  centerBand: { position: 'relative', zIndex: 2, justifyContent: 'center', alignItems: 'center', borderTopWidth: 1.2, borderBottomWidth: 1.5, overflow: 'hidden' },
  bandTopHighlight: { height: 1.5, zIndex: 1 },
  bandBottomShade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, zIndex: 1 },
  stitchLine: { position: 'absolute', left: 4, right: 4, height: 0, borderTopWidth: 1, borderStyle: 'dashed', zIndex: 2 },
  stitchTop: { top: 3 },
  stitchBottom: { bottom: 3 },
  contentRow: { position: 'relative', zIndex: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
  label: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '800', letterSpacing: 0.4 },
  archedLabel: { letterSpacing: 0.15, textAlign: 'center' },
});

export default PaperRibbon;
