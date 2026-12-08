import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { CorrugatedStrip, PaperTextureLayer } from '@/utils/paperTextures';

export interface CorrugatedFrameProps {
  children: React.ReactNode;
  /** Outer cardboard clipboard corner radius. Defaults to `RADIUS.sheet` (`18`). */
  radius?: number;
  /** Visible kraft clipboard frame rim around the inner sheet. Defaults to `8`. */
  framePadding?: number;
  /** Show subtle tilted peeking paper sheets tucked behind the cardboard board. Defaults to `true`. */
  showStackedPages?: boolean;
  /** Corrugated bottom thickness in px. Defaults to `6`. */
  corrugatedDepth?: number;
  /** Inner backing surface tone (`'none'` skips inner sheet when using custom sheets/ManilaTabs). Defaults to `'cream'`. */
  innerTone?: 'cream' | 'creamDeep' | 'walnut' | 'navy' | 'none';
  /** Render dashed saddle-stitching inside the inner sheet (when `innerTone !== 'none'`). Defaults to `false`. */
  stitched?: boolean;
  /** Render tiled kraft cardboard texture on the outer clipboard rim. Defaults to `true`. */
  textured?: boolean;
  /** Optional custom tiled texture overlay inside the cardboard rim. */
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

/**
 * Outer corrugated-cardboard clipboard/modal frame with tilted peeking paper
 * sheets behind it, warm kraft outer rim, and ribbed bottom thickness.
 */
export const CorrugatedFrame: React.FC<CorrugatedFrameProps> = ({
  children,
  radius = RADIUS.sheet,
  framePadding = 8,
  showStackedPages = true,
  corrugatedDepth = 6,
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

  return (
    <View testID={testID} style={[styles.host, style]}>
      {/* Tilted stacked craft paper edges peeking behind the clipboard */}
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

      {/* Main kraft cardboard clipboard board */}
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
        {/* Clipped texture & corrugated rim layer */}
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFillObject, styles.boardBgClip, { borderRadius: radius - 1.5 }]}
        >
          {textureOverlay ?? (textured ? <PaperTextureLayer tone="kraft" opacity={0.78} /> : null)}
          <View style={styles.topCatchlight} />
          {corrugatedDepth > 0 && (
            <View style={[styles.corrugatedFooter, { height: corrugatedDepth }]}>
              <CorrugatedStrip height={corrugatedDepth} />
            </View>
          )}
        </View>

        {/* Inner cardstock sheet or direct passthrough */}
        {innerTone === 'none' ? (
          <View style={[styles.innerPassthrough, innerStyle]}>{children}</View>
        ) : (
          <View
            style={[
              styles.innerSheet,
              {
                borderRadius: innerRadius,
                backgroundColor: INNER_BG[innerTone],
                borderColor: isDarkInner ? PAPER.walnutBorder : '#D7C7AC',
              },
              innerStyle,
            ]}
          >
            {children}
            {stitched && (
              <View
                pointerEvents="none"
                style={[
                  styles.innerStitch,
                  {
                    borderRadius: concentricRadius(innerRadius, 5, 6),
                    borderColor: isDarkInner ? PAPER.stitchLight : PAPER.stitchDark,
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
    top: 3,
    left: 2,
    right: 2,
    bottom: -1,
    borderWidth: 1,
  },
  peekingPageBack: {
    backgroundColor: PAPER.creamMuted,
    borderColor: '#C9B596',
    transform: [{ rotate: '-1.1deg' }, { translateY: 2 }],
  },
  peekingPageMid: {
    backgroundColor: PAPER.kraftLight,
    borderColor: PAPER.kraftDark,
    transform: [{ rotate: '0.85deg' }, { translateY: 1 }],
  },
  board: {
    position: 'relative',
    backgroundColor: PAPER.kraft,
    borderWidth: 2,
    borderColor: PAPER.kraftRim,
    borderBottomWidth: 3,
    borderBottomColor: PAPER.corrugated,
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
    backgroundColor: PAPER_RIM.light,
  },
  corrugatedFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  innerPassthrough: {
    position: 'relative',
    zIndex: 2,
  },
  innerSheet: {
    position: 'relative',
    zIndex: 2,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  innerStitch: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    zIndex: 10,
  },
});

export default CorrugatedFrame;
