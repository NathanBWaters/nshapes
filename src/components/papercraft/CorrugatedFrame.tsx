import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PAPER, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { CorrugatedStrip, PaperTextureLayer } from '@/utils/paperTextures';

export interface CorrugatedFrameProps {
  children: React.ReactNode;
  /** Outer kraft scrapbook board corner radius. Defaults to `RADIUS.sheet` (`18`). */
  radius?: number;
  /** Visible kraft board frame rim around the inner sheet. Defaults to `8`. */
  framePadding?: number;
  /** Show 2 gently fanned/skewed (`±1.2°`) cream & kraft backing pages peeking cleanly along left/right/bottom margins. Defaults to `true`. */
  showStackedPages?: boolean;
  /**
   * Toggle corrugated cardboard flute strips (`true`, default) vs smooth warm
   * textured kraft clipboard backing (`false`, ideal for Adventure Briefing &
   * Weapon Belt modals with fanned skewed sheets and zero bottom zigzags).
   */
  corrugated?: boolean;
  /** Visible warm fluted corrugated cardboard bottom edge thickness in px (`0` disables). Defaults to `6`. */
  corrugatedDepth?: number;
  /** Render visible warm fluted vertical corrugated cardboard strips along left & right binder walls (requires `corrugated !== false`). Defaults to `false`. */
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
 * Tactile warm toasted kraft clipboard & corrugated cardboard modal binder (`#C7A57A`)
 * supporting both:
 * - `corrugated={true}` (default): visible warm brown horizontal & vertical fluted
 *   corrugated cardboard edges (Summit Gear / Briefing binders)
 * - `corrugated={false}`: smooth warm textured kraft cardboard clipboard with fanned
 *   skewed cream & kraft peeking pages and zero bottom zigzags (Adventure modals)
 */
export const CorrugatedFrame: React.FC<CorrugatedFrameProps> = memo(function CorrugatedFrame({
  children,
  radius = RADIUS.sheet,
  framePadding = 8,
  showStackedPages = true,
  corrugated = true,
  corrugatedDepth = 6,
  verticalCorrugatedSides = false,
  innerTone = 'cream',
  stitched = false,
  textured = true,
  textureOverlay,
  style,
  innerStyle,
  testID,
}) {
  const innerRadius = concentricRadius(radius, framePadding, 8);
  const isDarkInner = innerTone === 'walnut' || innerTone === 'navy';
  const showVerticalFlutes = corrugated && verticalCorrugatedSides;
  const showBottomFlutes = corrugated && corrugatedDepth > 0;
  const bottomFluteH = showBottomFlutes ? Math.max(6, Math.min(10, corrugatedDepth)) : 0;
  const sideFluteW = showVerticalFlutes ? Math.max(6, Math.min(7, framePadding)) : 0;

  return (
    <View testID={testID} style={[styles.host, style]}>
      {/* Gently fanned/skewed (±1.2°) warm cream & kraft backing pages peeking cleanly along left/right/bottom margins */}
      {showStackedPages && (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.peekingPage,
              corrugated ? styles.peekingPageBack : styles.peekingPageBackSmooth,
              PAPER_SHADOW.sm,
              { borderRadius: radius },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.peekingPage,
              corrugated ? styles.peekingPageMid : styles.peekingPageMidSmooth,
              PAPER_SHADOW.sm,
              { borderRadius: radius },
            ]}
          />
        </>
      )}

      {/* Main matte warm kraft clipboard board */}
      <View
        style={[
          styles.board,
          !corrugated && styles.boardSmooth,
          PAPER_SHADOW.lg,
          {
            borderRadius: radius,
            paddingTop: framePadding,
            paddingHorizontal: showVerticalFlutes ? Math.max(framePadding, sideFluteW + 2) : framePadding,
            paddingBottom: showBottomFlutes ? Math.max(framePadding, bottomFluteH + 2) : framePadding,
          },
        ]}
      >
        {/* Clipped matte kraft texture, sunlit catchlights, and optional corrugated cardboard flutes */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            styles.boardBgClip,
            { borderRadius: Math.max(2, radius - 1.5) },
          ]}
        >
          {textureOverlay ?? (textured ? <PaperTextureLayer tone="kraft" opacity={0.74} /> : null)}
          <View style={styles.topCatchlight} />
          <View style={styles.leftCatchlight} />

          {/* Authentic warm brown vertical corrugated cardboard spines along left & right binder walls */}
          {showVerticalFlutes && (
            <>
              <View style={[styles.sideFluteLeft, { width: sideFluteW }]}>
                <CorrugatedStrip
                  orientation="vertical"
                  width={sideFluteW}
                  length="100%"
                  opacity={0.94}
                />
              </View>
              <View style={[styles.sideFluteRight, { width: sideFluteW }]}>
                <CorrugatedStrip
                  orientation="vertical"
                  width={sideFluteW}
                  length="100%"
                  opacity={0.94}
                />
              </View>
            </>
          )}

          {/* Warm brown fluted corrugated cardboard bottom edge (omitted in smooth kraft clipboard mode) */}
          {showBottomFlutes && (
            <View style={[styles.bottomFluteStrip, { height: bottomFluteH }]}>
              <CorrugatedStrip
                orientation="horizontal"
                height={bottomFluteH}
                opacity={0.9}
              />
            </View>
          )}

          {/* Smooth kraft clipboard subtle warm bottom bevel shadow when corrugated={false} */}
          {!corrugated && <View style={styles.smoothBottomBevel} />}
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
                borderColor: isDarkInner ? PAPER.walnutBorder : '#C6AF8D',
              },
              innerStyle,
            ]}
          >
            {textured && (
              <PaperTextureLayer
                tone={INNER_TEX_TONE[innerTone]}
                opacity={isDarkInner ? 0.68 : 0.62}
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
                    borderColor: isDarkInner ? PAPER.stitchLight : '#B89E7A',
                  },
                ]}
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  host: {
    position: 'relative',
  },
  peekingPage: {
    position: 'absolute',
    borderWidth: 1,
  },
  peekingPageBack: {
    top: 10,
    left: -5,
    right: -5,
    bottom: -4.5,
    backgroundColor: PAPER.cream,
    borderColor: '#C5AF8C',
    transform: [{ rotate: '-1.05deg' }],
  },
  peekingPageMid: {
    top: 8,
    left: -3.5,
    right: -3.5,
    bottom: -3,
    backgroundColor: PAPER.kraftLight,
    borderColor: '#BA9B70',
    transform: [{ rotate: '0.9deg' }],
  },
  peekingPageBackSmooth: {
    top: 12,
    left: -6.5,
    right: -6.5,
    bottom: -5.5,
    backgroundColor: PAPER.cream,
    borderColor: '#C6AF8B',
    transform: [{ rotate: '-1.35deg' }],
  },
  peekingPageMidSmooth: {
    top: 9,
    left: -4.5,
    right: -4.5,
    bottom: -3.5,
    backgroundColor: PAPER.kraftLight,
    borderColor: '#B8976B',
    transform: [{ rotate: '1.15deg' }],
  },
  board: {
    position: 'relative',
    backgroundColor: '#C7A377',
    borderWidth: 1.5,
    borderColor: '#A38056',
    borderBottomWidth: 3,
    borderBottomColor: '#8B6941',
  },
  boardSmooth: {
    backgroundColor: '#C8A880',
    borderColor: '#A6865C',
    borderBottomWidth: 3.5,
    borderBottomColor: '#8D6C44',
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
    backgroundColor: 'rgba(255, 250, 236, 0.64)',
    zIndex: 5,
  },
  leftCatchlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 1.5,
    backgroundColor: 'rgba(255, 250, 236, 0.36)',
    zIndex: 5,
  },
  sideFluteLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRightWidth: 1,
    borderRightColor: 'rgba(102, 71, 40, 0.48)',
    zIndex: 3,
  },
  sideFluteRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(102, 71, 40, 0.48)',
    zIndex: 3,
  },
  bottomFluteStrip: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    borderTopColor: 'rgba(102, 71, 40, 0.44)',
    zIndex: 4,
  },
  smoothBottomBevel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(116, 82, 46, 0.16)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 248, 232, 0.24)',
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
