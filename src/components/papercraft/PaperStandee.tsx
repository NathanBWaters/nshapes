import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ellipse, Line, Path, Svg } from 'react-native-svg';
import {
  PAPER_STICKER_BORDER_COLOR,
  PaperSticker,
  type PaperStickerProps,
} from './PaperSticker';

export const PAPER_STANDEE_CREASE_COLOR = '#D9CEBC';
export const PAPER_STANDEE_RIM_COLOR = '#CFC1A8';

export interface PaperStandeeProps extends PaperStickerProps {
  /** Pixel reference size for scaling the folded cardstock standee foot tab (default `64`). */
  size?: number;
  /** Render the folded off-white trapezoid cardstock standee base tab underneath (default `true`). */
  showStandeeBase?: boolean;
  /** Optional vertical pixel offset for the standee foot tab relative to the bottom edge. */
  baseOffsetY?: number;
  /** Optional width ratio of the standee foot tab relative to `size` (default `0.78`). */
  baseWidthRatio?: number;
}

/**
 * Physical die-cut paper standee: composes `<PaperSticker>` with an optional folded
 * trapezoid cardstock foot tab (`#FBF8F1` with subtle `#D9CEBC` fold crease and soft
 * warm tabletop shadow underneath) while preserving exact layout dimensions.
 */
export const PaperStandee: React.FC<PaperStandeeProps> = memo(function PaperStandee({
  children,
  size = 64,
  showStandeeBase = true,
  baseOffsetY = 0,
  baseWidthRatio = 0.78,
  borderPx = 2.5,
  borderColor = PAPER_STICKER_BORDER_COLOR,
  shadowColor,
  showShadow = true,
  silhouetteMode = false,
  enabled = true,
  fill = false,
  style,
  testID,
}) {
  const renderBaseTab = showStandeeBase && enabled && !silhouetteMode;
  const tabW = Math.max(22, Math.round(size * baseWidthRatio));
  const tabH = Math.max(10, Math.round(tabW * 0.34));
  const bottomPos = Math.round(size * 0.025) + baseOffsetY;

  return (
    <View
      pointerEvents="box-none"
      testID={testID}
      style={[fill ? styles.fillBase : styles.base, style]}
    >
      {renderBaseTab && (
        <View
          pointerEvents="none"
          testID="paper-standee-base"
          style={[
            styles.baseTabWrap,
            {
              width: tabW,
              height: tabH,
              bottom: bottomPos,
            },
          ]}
        >
          <Svg width={tabW} height={tabH} viewBox="0 0 100 36" style={styles.svgOverflow}>
            {/* Soft warm tabletop cast shadow beneath folded cardstock foot */}
            <Ellipse cx={51} cy={30.5} rx={45} ry={5.5} fill="rgba(44, 30, 18, 0.22)" />
            {/* Cardstock foot thickness bevel along bottom front edge */}
            <Path
              d="M 9 28.5 L 91 28.5 Q 96 28.5 95 25 L 88 12 L 12 12 L 5 25 Q 4 28.5 9 28.5 Z"
              fill="#E7DEC9"
            />
            {/* Main folded warm-white trapezoid cardstock standee foot */}
            <Path
              d="M 12 11 L 88 11 L 95 23.5 Q 96 26.5 91.5 26.5 L 8.5 26.5 Q 4 26.5 5 23.5 Z"
              fill={borderColor}
              stroke={PAPER_STANDEE_RIM_COLOR}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            {/* Subtle shadow strip hugging the fold line */}
            <Path
              d="M 14 12.2 L 86 12.2 L 88 16.5 L 12 16.5 Z"
              fill="rgba(166, 146, 118, 0.16)"
            />
            {/* Crisp horizontal fold crease where vertical standee bends into the foot tab */}
            <Line
              x1={14}
              y1={12.5}
              x2={86}
              y2={12.5}
              stroke={PAPER_STANDEE_CREASE_COLOR}
              strokeWidth={1.5}
              strokeLinecap="round"
            />
          </Svg>
        </View>
      )}

      <PaperSticker
        borderPx={borderPx}
        borderColor={borderColor}
        shadowColor={shadowColor}
        showShadow={showShadow}
        silhouetteMode={silhouetteMode}
        enabled={enabled}
        fill={fill}
      >
        {children}
      </PaperSticker>
    </View>
  );
});

const styles = StyleSheet.create({
  base: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  fillBase: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  baseTabWrap: {
    position: 'absolute',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  svgOverflow: {
    overflow: 'visible',
  },
});

export default PaperStandee;
