import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ellipse, Line, Path, Svg } from 'react-native-svg';
import {
  PAPER_STICKER_BORDER_COLOR,
  PaperSticker,
  type PaperStickerProps,
} from './PaperSticker';

export const PAPER_STANDEE_CREASE_COLOR = '#D4C2A4';
export const PAPER_STANDEE_RIM_COLOR = '#BFA988';

export interface PaperStandeeProps extends PaperStickerProps {
  /** Pixel reference size for scaling the folded cardstock standee foot tab (default `64`). */
  size?: number;
  /** Render the folded white trapezoid cardstock standee base tab underneath (default `true`). */
  showStandeeBase?: boolean;
  /** Optional vertical pixel offset for the standee foot tab relative to the bottom edge. */
  baseOffsetY?: number;
  /** Optional width ratio of the standee foot tab relative to `size` (default `0.78`). */
  baseWidthRatio?: number;
}

/**
 * Physical die-cut paper standee: composes `<PaperSticker>` with an optional folded
 * trapezoid cardstock foot tab (`#FFFFFF` with warm `#D4C2A4` fold crease, cardboard
 * front thickness bevel, and soft warm tabletop shadow underneath) while preserving
 * exact layout dimensions.
 */
export const PaperStandee: React.FC<PaperStandeeProps> = memo(function PaperStandee({
  children,
  size = 64,
  showStandeeBase = true,
  baseOffsetY = 0,
  baseWidthRatio = 0.78,
  borderPx = 2.8,
  borderColor = PAPER_STICKER_BORDER_COLOR,
  shadowColor,
  showShadow = true,
  silhouetteMode = false,
  enabled = true,
  animated = false,
  disableWebFilter = false,
  fill = false,
  style,
  testID,
}) {
  const renderBaseTab = showStandeeBase && enabled && !silhouetteMode;
  const tabW = Math.max(24, Math.round(size * baseWidthRatio));
  const tabH = Math.max(11, Math.round(tabW * 0.35));
  const bottomPos = Math.round(size * 0.02) + baseOffsetY;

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
            <Ellipse cx={51} cy={31.2} rx={46} ry={5.2} fill="rgba(44, 30, 18, 0.28)" />
            {/* Warm kraft cardboard foot thickness bevel along bottom front edge */}
            <Path
              d="M 8.5 29.2 L 91.5 29.2 Q 96.5 29.2 95.4 25.4 L 88.2 12 L 11.8 12 L 4.6 25.4 Q 3.5 29.2 8.5 29.2 Z"
              fill="#D4BE9B"
            />
            {/* Main folded crisp-white trapezoid cardstock standee foot */}
            <Path
              d="M 11.8 10.6 L 88.2 10.6 L 95.2 23.4 Q 96.2 26.6 91.5 26.6 L 8.5 26.6 Q 3.8 26.6 4.8 23.4 Z"
              fill={borderColor}
              stroke={PAPER_STANDEE_RIM_COLOR}
              strokeWidth={1.7}
              strokeLinejoin="round"
            />
            {/* Subtle warm shadow strip hugging the fold line */}
            <Path
              d="M 13.8 11.8 L 86.2 11.8 L 88.4 16.4 L 11.6 16.4 Z"
              fill="rgba(148, 122, 88, 0.18)"
            />
            {/* Crisp horizontal fold crease where vertical standee bends into the foot tab */}
            <Line
              x1={13.8}
              y1={12.2}
              x2={86.2}
              y2={12.2}
              stroke={PAPER_STANDEE_CREASE_COLOR}
              strokeWidth={1.6}
              strokeLinecap="round"
            />
            {/* Sunlit paper catchlight along front lip */}
            <Line
              x1={11}
              y1={24.8}
              x2={89}
              y2={24.8}
              stroke="rgba(255, 255, 255, 0.9)"
              strokeWidth={1.1}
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
        animated={animated}
        disableWebFilter={disableWebFilter}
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
