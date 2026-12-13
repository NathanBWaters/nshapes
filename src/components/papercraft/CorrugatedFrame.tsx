import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PAPER, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { CorrugatedStrip, PaperTextureLayer } from '@/utils/paperTextures';
import { craftBaseStyles } from './craftHelpers';

export interface CorrugatedFrameProps {
  children: React.ReactNode; radius?: number; framePadding?: number;
  showStackedPages?: boolean; corrugated?: boolean; corrugatedDepth?: number;
  verticalCorrugatedSides?: boolean; innerTone?: 'cream' | 'creamDeep' | 'walnut' | 'navy' | 'none';
  stitched?: boolean; textured?: boolean; textureOverlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>; innerStyle?: StyleProp<ViewStyle>; testID?: string;
}

const INNER_TONES = {
  cream: { bg: PAPER.cream, tex: 'cream' as const },
  creamDeep: { bg: PAPER.creamDeep, tex: 'cream' as const },
  walnut: { bg: PAPER.walnut, tex: 'walnut' as const },
  navy: { bg: PAPER.navy, tex: 'navy' as const },
};

export const CorrugatedFrame: React.FC<CorrugatedFrameProps> = memo(function CorrugatedFrame({
  children, radius = RADIUS.sheet, framePadding = 8, showStackedPages = true,
  corrugated = true, corrugatedDepth = 6, verticalCorrugatedSides = false,
  innerTone = 'cream', stitched = false, textured = true, textureOverlay, style, innerStyle, testID,
}) {
  const innerRadius = concentricRadius(radius, framePadding, 8);
  const isDarkInner = innerTone === 'walnut' || innerTone === 'navy';
  const showVerticalFlutes = corrugated && verticalCorrugatedSides;
  const showBottomFlutes = corrugated && corrugatedDepth > 0;
  const bottomFluteH = showBottomFlutes ? Math.max(6, Math.min(10, corrugatedDepth)) : 0;
  const sideFluteW = showVerticalFlutes ? Math.max(6, Math.min(7, framePadding)) : 0;

  return (
    <View testID={testID} style={[styles.host, style]}>
      {showStackedPages &&
        (corrugated ? [styles.peekingPageBack, styles.peekingPageMid] : [styles.peekingPageBackSmooth, styles.peekingPageMidSmooth]).map((pageStyle, i) => (
          <View key={i} pointerEvents="none" style={[styles.peekingPage, pageStyle, PAPER_SHADOW.sm, { borderRadius: radius }]} />
        ))}

      <View
        style={[styles.board, !corrugated && styles.boardSmooth, PAPER_SHADOW.lg, {
          borderRadius: radius, paddingTop: framePadding,
          paddingHorizontal: showVerticalFlutes ? Math.max(framePadding, sideFluteW + 2) : framePadding,
          paddingBottom: showBottomFlutes ? Math.max(framePadding, bottomFluteH + 2) : framePadding,
        }]}
      >
        <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, styles.boardBgClip, { borderRadius: Math.max(2, radius - 1.5) }]}>
          {textureOverlay ?? (textured ? <PaperTextureLayer tone="kraft" opacity={0.74} /> : null)}
          <View style={[craftBaseStyles.topEdge, styles.topCatchlight]} />
          <View style={styles.leftCatchlight} />

          {showVerticalFlutes && [styles.sideFluteLeft, styles.sideFluteRight].map((sideStyle, i) => (
            <View key={i} style={[styles.sideFlute, sideStyle, { width: sideFluteW }]}>
              <CorrugatedStrip orientation="vertical" width={sideFluteW} length="100%" opacity={0.94} />
            </View>
          ))}
          {showBottomFlutes && (
            <View style={[styles.bottomFluteStrip, { height: bottomFluteH }]}>
              <CorrugatedStrip orientation="horizontal" height={bottomFluteH} opacity={0.9} />
            </View>
          )}
          {!corrugated && <View style={styles.smoothBottomBevel} />}
        </View>

        {innerTone === 'none' ? (
          <View style={[styles.innerPassthrough, innerStyle]}>{children}</View>
        ) : (
          <View
            style={[styles.innerSheet, PAPER_SHADOW.sm, {
              borderRadius: innerRadius, backgroundColor: INNER_TONES[innerTone].bg,
              borderColor: isDarkInner ? PAPER.walnutBorder : '#C6AF8D',
            }, innerStyle]}
          >
            {textured && <PaperTextureLayer tone={INNER_TONES[innerTone].tex} opacity={isDarkInner ? 0.68 : 0.62} borderRadius={innerRadius} />}
            {children}
            {stitched && (
              <View
                pointerEvents="none"
                style={[styles.innerStitch, { borderRadius: concentricRadius(innerRadius, 5, 6), borderColor: isDarkInner ? PAPER.stitchLight : '#B89E7A' }]}
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  host: { position: 'relative' },
  peekingPage: { position: 'absolute', borderWidth: 1 },
  peekingPageBack: { top: 10, left: -5, right: -5, bottom: -4.5, backgroundColor: PAPER.cream, borderColor: '#C5AF8C', transform: [{ rotate: '-1.05deg' }] },
  peekingPageMid: { top: 8, left: -3.5, right: -3.5, bottom: -3, backgroundColor: PAPER.kraftLight, borderColor: '#BA9B70', transform: [{ rotate: '0.9deg' }] },
  peekingPageBackSmooth: { top: 12, left: -6.5, right: -6.5, bottom: -5.5, backgroundColor: PAPER.cream, borderColor: '#C6AF8B', transform: [{ rotate: '-1.35deg' }] },
  peekingPageMidSmooth: { top: 9, left: -4.5, right: -4.5, bottom: -3.5, backgroundColor: PAPER.kraftLight, borderColor: '#B8976B', transform: [{ rotate: '1.15deg' }] },
  board: { position: 'relative', backgroundColor: '#C7A377', borderWidth: 1.5, borderColor: '#A38056', borderBottomWidth: 3, borderBottomColor: '#8B6941' },
  boardSmooth: { backgroundColor: '#C8A880', borderColor: '#A6865C', borderBottomWidth: 3.5, borderBottomColor: '#8D6C44' },
  boardBgClip: { overflow: 'hidden' },
  topCatchlight: { height: 1.5, backgroundColor: 'rgba(255, 250, 236, 0.64)', zIndex: 5 },
  leftCatchlight: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 1.5, backgroundColor: 'rgba(255, 250, 236, 0.36)', zIndex: 5 },
  sideFlute: { position: 'absolute', top: 0, bottom: 0, zIndex: 3 },
  sideFluteLeft: { left: 0, borderRightWidth: 1, borderRightColor: 'rgba(102, 71, 40, 0.48)' },
  sideFluteRight: { right: 0, borderLeftWidth: 1, borderLeftColor: 'rgba(102, 71, 40, 0.48)' },
  bottomFluteStrip: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, borderTopColor: 'rgba(102, 71, 40, 0.44)', zIndex: 4 },
  smoothBottomBevel: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: 'rgba(116, 82, 46, 0.16)', borderTopWidth: 1, borderTopColor: 'rgba(255, 248, 232, 0.24)', zIndex: 3 },
  innerPassthrough: { position: 'relative', zIndex: 2 },
  innerSheet: { position: 'relative', zIndex: 2, borderWidth: 1, overflow: 'hidden' },
  innerStitch: { position: 'absolute', top: 5, right: 5, bottom: 5, left: 5, borderWidth: 1, borderStyle: 'dashed', zIndex: 10 },
});

export default CorrugatedFrame;
