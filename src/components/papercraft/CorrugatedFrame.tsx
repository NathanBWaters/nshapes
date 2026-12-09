import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PAPER, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { PaperTextureLayer } from '@/utils/paperTextures';

export interface CorrugatedFrameProps {
  children: React.ReactNode;
  /** Outer kraft scrapbook board corner radius. Defaults to `RADIUS.sheet` (`18`). */
  radius?: number;
  /** Visible kraft board frame rim around the inner sheet. Defaults to `8`. */
  framePadding?: number;
  /** Show 2 subtly tilted (`±0.8°`) cream/kraft backing pages tucked neatly along the left/right/bottom margins. Defaults to `true`. */
  showStackedPages?: boolean;
  /** Subtle warm kraft bottom bevel lip thickness in px. Defaults to `6`. */
  corrugatedDepth?: number;
  /** Accepted for backwards-compatibility; renders subtle textured warm-kraft side rim bevels instead of high-contrast zigzag rails. */
  verticalCorrugatedSides?: boolean;
  /** Inner backing surface tone (`'none'` skips inner sheet when using custom sheets/ManilaTabs). Defaults to `'cream'`. */
  innerTone?: 'cream' | 'creamDeep' | 'walnut' | 'navy' | 'none';
  /** Render fine 1px dashed saddle-stitching inside the inner sheet (when `innerTone !== 'none'`). Defaults to `false`. */
  stitched?: boolean;
  /** Render tiled kraft cardboard texture on the outer scrapbook board rim. Defaults to `true`. */
  textured?: boolean;
  /** Optional custom tiled texture overlay inside the kraft board rim. */
  textureOverlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

const INNER_BG = {
  cream: PAPER.cream,
  creamDeep: PAPER.creamDeep,
  walnut: PAPER.walnut,
  navy: PAPER.navy,
} as const;

const INNER_TEX_TONE = {
  cream: 'cream',
  creamDeep: 'cream',
  walnut: 'walnut',
  navy: 'navy',
} as const;

/**
 * Clean warm matte kraft scrapbook board modal frame (`#C9AE8B` / `#D6BC96`)
 * with tactile kraft paper grain, 1.5px warm top-left catchlight, 2.5px warm
 * `#9E7F56` bottom bevel lip, subtly tucked stacked pages, and fine 1px dashed
 * inner stitching.
 */
export const CorrugatedFrame: React.FC<CorrugatedFrameProps> = ({
  children,
  radius = RADIUS.sheet,
  framePadding = 8,
  showStackedPages = true,
  corrugatedDepth = 6,
  verticalCorrugatedSides = false,
  innerTone = 'cream',
  stitched = false,
  textured = true,
  textureOverlay,
  style,
  innerStyle,
  testID,
}) => {
  const innerRadius = concentricRadius(radius, framePadding, 8);
  const isDarkInner = innerTone === 'walnut' || innerTone === 'navy';
  const bevelLipH = corrugatedDepth > 0 ? Math.min(4, Math.max(2, Math.round(corrugatedDepth * 0.45))) : 0;

  return (
    <View testID={testID} style={[styles.host, style]}>
      {/* Subtly rotated (±0.8°) cream & kraft backing pages tucked cleanly along left/right/bottom without top-corner protrusion */}
      {showStackedPages && (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.peekingPage,
              styles.peekingPageBack,
              { borderRadius: radius },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.peekingPage,
              styles.peekingPageMid,
              { borderRadius: radius },
            ]}
          />
        </>
      )}

      {/* Main matte warm kraft scrapbook board */}
      <View
        style={[
          styles.board,
          PAPER_SHADOW.lg,
          {
            borderRadius: radius,
            paddingTop: framePadding,
            paddingHorizontal: framePadding,
            paddingBottom: framePadding,
          },
        ]}
      >
        {/* Clipped matte kraft texture, top-left catchlight, and refined warm kraft bevel edges */}
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFillObject, styles.boardBgClip, { borderRadius: Math.max(2, radius - 1.5) }]}
        >
          {textureOverlay ?? (textured ? <PaperTextureLayer tone="kraft" opacity={0.68} /> : null)}
          <View style={styles.topCatchlight} />
          <View style={styles.leftCatchlight} />

          {verticalCorrugatedSides && (
            <>
              <View style={styles.sideKraftBevelLeft} />
              <View style={styles.sideKraftBevelRight} />
            </>
          )}

          {bevelLipH > 0 && (
            <View style={[styles.kraftBottomBevel, { height: bevelLipH }]} />
          )}
        </View>

        {/* Inner cardstock sheet or direct passthrough */}
        {innerTone === 'none' ? (
          <View style={[styles.innerPassthrough, innerStyle]}>{children}</View>
        ) : (
          <View
            style={[
              styles.innerSheet,
              PAPER_SHADOW.sm,
              {
                borderRadius: innerRadius,
                backgroundColor: INNER_BG[innerTone],
                borderColor: isDarkInner ? PAPER.walnutBorder : '#CBB696',
              },
              innerStyle,
            ]}
          >
            {textured && (
              <PaperTextureLayer
                tone={INNER_TEX_TONE[innerTone]}
                opacity={isDarkInner ? 0.62 : 0.56}
                borderRadius={innerRadius}
              />
            )}
            {children}
            {stitched && (
              <View
                pointerEvents="none"
                style={[
                  styles.innerStitch,
                  {
                    borderRadius: concentricRadius(innerRadius, 5, 6),
                    borderColor: isDarkInner ? PAPER.stitchLight : '#BEA889',
                  },
                ]}
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  host: {
    position: 'relative',
  },
  peekingPage: {
    position: 'absolute',
    borderWidth: 1,
  },
  peekingPageBack: {
    top: 12,
    left: -3,
    right: -3,
    bottom: -3,
    backgroundColor: PAPER.creamDeep,
    borderColor: '#C4AE8B',
    transform: [{ rotate: '-0.8deg' }],
  },
  peekingPageMid: {
    top: 10,
    left: -2,
    right: -2,
    bottom: -2,
    backgroundColor: PAPER.kraftTray,
    borderColor: '#BC9F76',
    transform: [{ rotate: '0.75deg' }],
  },
  board: {
    position: 'relative',
    backgroundColor: '#C9AE8B',
    borderWidth: 1.5,
    borderColor: '#A98A61',
    borderBottomWidth: 3,
    borderBottomColor: '#9E7F56',
  },
  boardBgClip: {
    overflow: 'hidden',
  },
  topCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: 'rgba(255, 249, 234, 0.56)',
    zIndex: 4,
  },
  leftCatchlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 1.5,
    backgroundColor: 'rgba(255, 249, 234, 0.32)',
    zIndex: 4,
  },
  sideKraftBevelLeft: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 0,
    width: 3,
    backgroundColor: 'rgba(136, 102, 62, 0.2)',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255, 248, 232, 0.22)',
    zIndex: 2,
  },
  sideKraftBevelRight: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    right: 0,
    width: 3,
    backgroundColor: 'rgba(136, 102, 62, 0.24)',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 248, 232, 0.18)',
    zIndex: 2,
  },
  kraftBottomBevel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(128, 96, 58, 0.24)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 248, 232, 0.2)',
    zIndex: 3,
  },
  innerPassthrough: {
    position: 'relative',
    zIndex: 2,
  },
  innerSheet: {
    position: 'relative',
    zIndex: 2,
    borderWidth: 1,
    overflow: 'hidden',
  },
  innerStitch: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
    borderWidth: 1,
    borderStyle: 'dashed',
    zIndex: 10,
  },
});

export default CorrugatedFrame;
