import React, { memo } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, Path, Rect, Svg } from 'react-native-svg';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { CorrugatedStrip, PaperTextureLayer, type PaperTextureTone } from '@/utils/paperTextures';
import { LinearGrad, SVG_CAPS, TornEdgeStrip, craftBaseStyles, useSafeSvgId } from './craftHelpers';

export type PaperSurfaceTone =
  | 'cream' | 'creamDeep' | 'creamMuted' | 'kraft' | 'kraftLight'
  | 'gold' | 'teal' | 'walnut' | 'navy' | 'crimson'
  | 'sage' | 'sky' | 'lavender' | 'rose';
export type PaperElevation = 'none' | 'sm' | 'md' | 'lg';

export interface PaperSurfaceProps {
  children?: React.ReactNode; tone?: PaperSurfaceTone; stitched?: boolean; stitchColor?: string;
  stitchInset?: number; corrugatedBottom?: boolean | number; tornBottom?: boolean;
  elevation?: PaperElevation; foldedCorner?: boolean | 'br' | 'tr'; curledCorner?: boolean | 'br' | 'tr';
  centerCrease?: boolean; foldCrease?: boolean; stackedSheets?: boolean;
  radius?: number; borderWidth?: number; borderColor?: string;
  textured?: boolean; textureOverlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle>; testID?: string;
}

interface ToneSpec {
  bg: string; border: string; isDark: boolean; foldBack: string; foldHighlight: string;
  textureTone: PaperTextureTone; opWeb: number; opNat: number; blend?: 'normal' | 'multiply';
}
const ts = (
  bg: string, border: string, isDark: boolean, foldBack: string, foldHighlight: string,
  textureTone: PaperTextureTone, opWeb: number, opNat: number, blend?: 'normal' | 'multiply'
): ToneSpec => ({ bg, border, isDark, foldBack, foldHighlight, textureTone, opWeb, opNat, blend });

const TONE_MAP: Record<PaperSurfaceTone, ToneSpec> = {
  cream: ts(PAPER.cream, '#CAB595', false, '#E5D5B8', '#FFFDF6', 'cream', 0.72, 0.62),
  creamDeep: ts(PAPER.creamDeep, '#C2AC8C', false, '#DCBAA0', '#FAF3E4', 'cream', 0.62, 0.52, 'multiply'),
  creamMuted: ts(PAPER.creamMuted, '#B89F7D', false, '#D4C0A0', '#F4E9D6', 'cream', 0.56, 0.46, 'multiply'),
  kraft: ts(PAPER.kraft, PAPER.kraftDark, false, '#BE9D70', '#EEDBBE', 'kraft', 0.76, 0.66),
  kraftLight: ts(PAPER.kraftLight, PAPER.kraftDark, false, '#D1B68C', '#F4E6CB', 'kraft', 0.62, 0.52),
  gold: ts(PAPER.gold, PAPER.goldDark, false, '#D69E1C', '#FFEC8E', 'cream', 0.4, 0.22, 'multiply'),
  teal: ts(PAPER.teal, PAPER.tealDark, true, '#1B5354', '#418E8F', 'felt', 0.6, 0.48),
  walnut: ts(PAPER.walnut, PAPER.walnutBorder, true, '#35281F', '#675343', 'walnut', 0.72, 0.62),
  navy: ts(PAPER.navy, PAPER.navyBorder, true, '#192430', '#3E5268', 'navy', 0.74, 0.64),
  crimson: ts(PAPER.crimson, PAPER.crimsonDark, true, '#A4322D', '#E7716B', 'cream', 0.36, 0.18, 'multiply'),
  sage: ts(PAPER.sageHeader, '#A8BE99', false, '#C1D6B8', '#EFF7EB', 'cream', 0.46, 0.26, 'multiply'),
  sky: ts(PAPER.skyBanner, '#9EC0DA', false, '#B8D6EC', '#ECF6FD', 'cream', 0.46, 0.26, 'multiply'),
  lavender: ts(PAPER.lavenderBanner, '#BEAADB', false, '#D4C6EA', '#F7F2FD', 'cream', 0.46, 0.26, 'multiply'),
  rose: ts(PAPER.roseBanner, '#D8A8A5', false, '#EABEC0', '#FDF0EF', 'cream', 0.46, 0.26, 'multiply'),
};

const ELEVATION_STYLE: Record<PaperElevation, ViewStyle | undefined> = {
  none: undefined, sm: PAPER_SHADOW.sm, md: PAPER_SHADOW.md, lg: PAPER_SHADOW.lg,
};
const webDrop = (s: string): ViewStyle | undefined =>
  Platform.OS === 'web' ? ({ filter: `drop-shadow(${s})` } as unknown as ViewStyle) : undefined;
const TORN_CONTOUR_SHADOW: Record<PaperElevation, ViewStyle | undefined> = {
  none: undefined,
  sm: webDrop('0px 2px 3.5px rgba(54, 36, 18, 0.22)'),
  md: webDrop('0px 3.5px 7px rgba(54, 36, 18, 0.24)'),
  lg: webDrop('0px 5px 12px rgba(54, 36, 18, 0.26)'),
};

const TORN_BOTTOM_FILL =
  'M 0 0 L 320 0 L 320 5.6 L 311 8.1 L 302 5.0 L 291 8.9 L 281 6.1 L 271 8.2 L 260 4.8 L 248 8.7 L 236 6.4 L 226 4.7 L 214 8.5 L 201 5.5 L 189 9.0 L 177 6.0 L 164 8.2 L 152 4.8 L 139 8.6 L 126 5.7 L 114 8.8 L 101 5.2 L 88 8.3 L 76 4.9 L 63 8.7 L 51 5.6 L 39 8.3 L 27 5.1 L 15 8.1 L 6 5.8 L 0 7.2 Z';
const TORN_BOTTOM_EDGE =
  'M 0 7.2 L 6 5.8 L 15 8.1 L 27 5.1 L 39 8.3 L 51 5.6 L 63 8.7 L 76 4.9 L 88 8.3 L 101 5.2 L 114 8.8 L 126 5.7 L 139 8.6 L 152 4.8 L 164 8.2 L 177 6.0 L 189 9.0 L 201 5.5 L 214 8.5 L 226 4.7 L 236 6.4 L 248 8.7 L 260 4.8 L 271 8.2 L 281 6.1 L 291 8.9 L 302 5.0 L 311 8.1 L 320 5.6';
const TORN_BOTTOM_CLIP =
  'polygon(0% 0%, 100% 0%, 100% 40%, 97.2% 57.9%, 94.4% 35.7%, 90.9% 63.6%, 87.8% 43.6%, 84.7% 58.6%, 81.3% 34.3%, 77.5% 62.1%, 73.8% 45.7%, 70.6% 33.6%, 66.9% 60.7%, 62.8% 39.3%, 59.1% 64.3%, 55.3% 42.9%, 51.3% 58.6%, 47.5% 34.3%, 43.4% 61.4%, 39.4% 40.7%, 35.6% 62.9%, 31.6% 37.1%, 27.5% 59.3%, 23.8% 35%, 19.7% 62.1%, 15.9% 40%, 12.2% 59.3%, 8.4% 36.4%, 4.7% 57.9%, 1.9% 41.4%, 0% 51.4%)';

const CREASE_STOPS = [
  ['0', PAPER.kraftRim, '0'], ['0.34', PAPER.ink, '0.035'], ['0.49', PAPER.ink, '0.075'],
  ['0.56', '#FFFDF6', '0.22'], ['0.72', '#FFFDF6', '0.06'], ['1', PAPER.kraftRim, '0'],
] as const;

const CenterCreaseOverlay = memo(function CenterCreaseOverlay() {
  const safeId = useSafeSvgId();
  return (
    <View pointerEvents="none" style={styles.creaseWrap}>
      {SVG_CAPS.svg && SVG_CAPS.rect && SVG_CAPS.gradient ? (
        <Svg width="100%" height="100%" viewBox="0 0 18 100" preserveAspectRatio="none">
          <Defs><LinearGrad id={`ps-cr-${safeId}`} x1={0} y1={0} x2={1} y2={0} stops={CREASE_STOPS} /></Defs>
          <Rect x="0" y="0" width="18" height="100" fill={`url(#ps-cr-${safeId})`} />
        </Svg>
      ) : (
        <View style={styles.creaseFallback} />
      )}
    </View>
  );
});

const CurledCornerOverlay = memo(function CurledCornerOverlay({
  foldPosition, foldHighlight, foldBack, resolvedBorder,
}: { foldPosition: 'br' | 'tr'; foldHighlight: string; foldBack: string; resolvedBorder: string }) {
  const safeId = useSafeSvgId();
  const isTr = foldPosition === 'tr';
  return (
    <View pointerEvents="none" style={isTr ? styles.foldTopRight : styles.foldBottomRight}>
      <Svg width={22} height={22} viewBox="0 0 22 22">
        {SVG_CAPS.gradient && (
          <Defs>
            <LinearGrad id={`ps-sh-${safeId}`} x1={isTr ? 0 : 1} y1={1} x2={isTr ? 1 : 0} y2={0} stops={[['0', PAPER.ink, '0.22'], ['0.6', PAPER.ink, '0.06'], ['1', PAPER.ink, '0']]} />
            <LinearGrad id={`ps-fl-${safeId}`} x1={0} y1={isTr ? 1 : 0} x2={1} y2={isTr ? 0 : 1} stops={[['0', foldHighlight], ['0.58', foldBack], ['1', resolvedBorder]]} />
          </Defs>
        )}
        <Path d={isTr ? 'M 5 0 L 22 17 L 22 0 Z' : 'M 22 5 L 22 22 L 5 22 Z'} fill={PAPER.kraftTray} />
        <Path d={isTr ? 'M 5 0 Q 13 6 22 17 L 22 0 Z' : 'M 6 22 Q 14.5 19.5 20 12.5 Q 21.5 9 22 5 L 22 22 Z'} fill={PAPER.ink} fillOpacity={isTr ? 0.1 : 0.15} />
        <Path
          d={isTr ? 'M 2 0 Q 5.5 11.5 12 17 Q 17 19.5 22 20 L 22 16.5 L 5 0 Z' : 'M 1 22 Q 6 12.5 12.5 7.5 Q 17.5 4 22 2 L 22 6 L 6 22 Z'}
          fill={SVG_CAPS.gradient ? `url(#ps-sh-${safeId})` : PAPER.ink} fillOpacity={SVG_CAPS.gradient ? 1 : 0.12}
        />
        <Path
          d={isTr ? 'M 5 0 Q 6.8 10.5 6.5 15.8 Q 12.2 16.2 22 17 Z' : 'M 5 22 Q 6.4 11.8 6.8 6.8 Q 13 6.6 22 5 Q 15.6 14.8 5 22 Z'}
          fill={SVG_CAPS.gradient ? `url(#ps-fl-${safeId})` : foldBack} stroke={resolvedBorder} strokeOpacity={0.75} strokeWidth={0.85} strokeLinejoin="round"
        />
        {!isTr && <Path d="M 7.5 19.4 Q 12 12.2 19.4 7.2" fill="none" stroke="#FFFDF6" strokeOpacity={0.55} strokeWidth={0.9} strokeLinecap="round" />}
      </Svg>
    </View>
  );
});

export const PaperSurface: React.FC<PaperSurfaceProps> = memo(function PaperSurface({
  children, tone = 'cream', stitched = false, stitchColor, stitchInset = 4,
  corrugatedBottom = false, tornBottom = false, elevation = 'sm',
  foldedCorner = false, curledCorner = false, centerCrease = false, foldCrease = false,
  stackedSheets = false, radius = RADIUS.module, borderWidth = 1.25, borderColor,
  textured = true, textureOverlay, style, contentStyle, testID,
}) {
  const spec = TONE_MAP[tone];
  const resolvedStitch = stitchColor ?? (spec.isDark ? PAPER.stitchLight : '#B89E7A');
  const corrugatedHeight = !tornBottom && typeof corrugatedBottom === 'number'
    ? Math.max(4, corrugatedBottom) : !tornBottom && corrugatedBottom ? 8 : 0;
  const resolvedCurl = curledCorner || foldedCorner;
  const foldPosition = resolvedCurl === true ? 'br' : resolvedCurl;
  const resolvedBorder = borderColor ?? spec.border;
  const innerTopRadius = Math.max(0, radius - borderWidth);
  const bRad = tornBottom ? 0 : radius;
  const ibRad = tornBottom ? 0 : innerTopRadius;
  const itRad = tornBottom ? radius : innerTopRadius;

  return (
    <View
      testID={testID}
      style={[
        styles.outer, tornBottom ? TORN_CONTOUR_SHADOW[elevation] : ELEVATION_STYLE[elevation],
        {
          borderTopLeftRadius: radius, borderTopRightRadius: radius, borderBottomLeftRadius: bRad, borderBottomRightRadius: bRad,
          backgroundColor: tornBottom ? 'transparent' : spec.bg, borderWidth: tornBottom ? 0 : borderWidth, borderColor: resolvedBorder,
        },
        style,
      ]}
    >
      {stackedSheets && [styles.stackedSheetBack, styles.stackedSheetMid].map((s, i) => (
        <View key={i} pointerEvents="none" style={[styles.stackedSheet, s, { borderRadius: radius }]} />
      ))}

      <View
        style={[
          styles.clip,
          {
            backgroundColor: spec.bg, borderTopLeftRadius: itRad, borderTopRightRadius: itRad,
            borderBottomLeftRadius: ibRad, borderBottomRightRadius: ibRad, borderColor: resolvedBorder,
            borderTopWidth: tornBottom ? borderWidth : 0, borderLeftWidth: tornBottom ? borderWidth : 0, borderRightWidth: tornBottom ? borderWidth : 0,
          },
        ]}
      >
        {textureOverlay ?? (textured ? (
          <PaperTextureLayer tone={spec.textureTone} opacity={Platform.OS === 'web' ? spec.opWeb : spec.opNat} blendMode={spec.blend ?? 'normal'} />
        ) : null)}
        <View pointerEvents="none" style={[craftBaseStyles.topEdge, styles.topCatchlight, { backgroundColor: spec.isDark ? PAPER_RIM.dark : 'rgba(255,253,245,0.85)' }]} />
        <View pointerEvents="none" style={[styles.leftCatchlight, { backgroundColor: spec.isDark ? 'rgba(255,253,245,0.08)' : 'rgba(255,253,245,0.54)' }]} />
        {!tornBottom && corrugatedHeight === 0 && (elevation === 'md' || elevation === 'lg') && (
          <View pointerEvents="none" style={[styles.bottomBevelRim, { backgroundColor: spec.isDark ? 'rgba(0,0,0,0.24)' : 'rgba(92,68,44,0.11)' }]} />
        )}
        {(centerCrease || foldCrease) && <CenterCreaseOverlay />}
        <View style={[styles.content, contentStyle]}>{children}</View>

        {stitched && (
          <View
            pointerEvents="none"
            style={[styles.stitchOverlay, {
              top: stitchInset, right: stitchInset, bottom: stitchInset + corrugatedHeight, left: stitchInset,
              borderRadius: concentricRadius(radius - borderWidth, stitchInset, 4), borderColor: resolvedStitch,
            }]}
          />
        )}
        {foldPosition && SVG_CAPS.svg && SVG_CAPS.path && (
          <CurledCornerOverlay foldPosition={foldPosition} foldHighlight={spec.foldHighlight} foldBack={spec.foldBack} resolvedBorder={resolvedBorder} />
        )}
        {corrugatedHeight > 0 && (
          <View pointerEvents="none" style={[styles.corrugatedLip, { height: corrugatedHeight }]}>
            <CorrugatedStrip height={corrugatedHeight} />
          </View>
        )}
      </View>

      {tornBottom && SVG_CAPS.svg && SVG_CAPS.path && (
        <View pointerEvents="none" style={styles.tornBottomWrap}>
          <TornEdgeStrip
            height={13} viewBox="0 0 320 14" clipPolygon={TORN_BOTTOM_CLIP} fillPath={TORN_BOTTOM_FILL} edgePath={TORN_BOTTOM_EDGE}
            fillColor={spec.bg} highlightColor={spec.isDark ? PAPER_RIM.dark : '#FFFBF0'} highlightOpacity={0.78} highlightWidth={1.15}
            highlightOffsetY={-0.7} borderColor={resolvedBorder} borderOpacity={0.76} borderWidth={0.95} nativeShadowDy={1.8}
            textureTone={spec.textureTone} textureOpacity={spec.opWeb} textureBlend={spec.blend ?? 'normal'} showTexture={textured && !textureOverlay}
          />
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  outer: { position: 'relative' },
  stackedSheet: { position: 'absolute', borderWidth: 1, zIndex: 0 },
  stackedSheetBack: { top: 4, left: -3.5, right: -3.5, bottom: -3.5, backgroundColor: PAPER.kraftLight, borderColor: '#BC9F76', transform: [{ rotate: '-1.05deg' }] },
  stackedSheetMid: { top: 3, left: -2, right: -2, bottom: -2, backgroundColor: PAPER.creamDeep, borderColor: '#C9B390', transform: [{ rotate: '0.85deg' }] },
  clip: { position: 'relative', overflow: 'hidden', zIndex: 1 },
  topCatchlight: { height: 1, zIndex: 10 },
  leftCatchlight: { position: 'absolute', top: 1, bottom: 1, left: 0, width: 1, zIndex: 10 },
  bottomBevelRim: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, zIndex: 10 },
  creaseWrap: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 18, marginLeft: -9, zIndex: 1 },
  creaseFallback: { alignSelf: 'center', width: 4, height: '100%', backgroundColor: 'rgba(92, 68, 44, 0.025)' },
  content: { position: 'relative', zIndex: 2 },
  stitchOverlay: { position: 'absolute', borderWidth: 1, borderStyle: 'dashed', zIndex: 12 },
  foldBottomRight: { position: 'absolute', right: 0, bottom: 0, width: 22, height: 22, zIndex: 14 },
  foldTopRight: { position: 'absolute', right: 0, top: 0, width: 22, height: 22, zIndex: 14 },
  corrugatedLip: { width: '100%', overflow: 'hidden' },
  tornBottomWrap: { position: 'relative', width: '100%', height: 13, marginTop: -1.5, zIndex: 2, overflow: 'visible' },
});

export default PaperSurface;
