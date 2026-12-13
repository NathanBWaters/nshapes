import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ellipse, Line, Path, Svg } from 'react-native-svg';
import { craftBaseStyles } from './craftHelpers';
import { PAPER_STICKER_BORDER_COLOR, PaperSticker, type PaperStickerProps } from './PaperSticker';

export const PAPER_STANDEE_CREASE_COLOR = '#D4C2A4';
export const PAPER_STANDEE_RIM_COLOR = '#BFA988';

export interface PaperStandeeProps extends PaperStickerProps {
  size?: number; showStandeeBase?: boolean; baseOffsetY?: number; baseWidthRatio?: number;
}

export const PaperStandee: React.FC<PaperStandeeProps> = memo(function PaperStandee({
  children, size = 64, showStandeeBase = true, baseOffsetY = 0, baseWidthRatio = 0.78,
  borderPx = 2.8, borderColor = PAPER_STICKER_BORDER_COLOR, shadowColor, showShadow = true,
  silhouetteMode = false, enabled = true, animated = false, disableWebFilter = false,
  fill = false, style, testID,
}) {
  const tabW = Math.max(24, Math.round(size * baseWidthRatio));
  const tabH = Math.max(11, Math.round(tabW * 0.35));

  return (
    <View pointerEvents="box-none" testID={testID} style={[fill ? craftBaseStyles.fillCentered : craftBaseStyles.centered, style]}>
      {showStandeeBase && enabled && !silhouetteMode && (
        <View
          pointerEvents="none" testID="paper-standee-base"
          style={[styles.baseTabWrap, { width: tabW, height: tabH, bottom: Math.round(size * 0.02) + baseOffsetY }]}
        >
          <Svg width={tabW} height={tabH} viewBox="0 0 100 36" style={styles.svgOverflow}>
            <Ellipse cx={51} cy={31.2} rx={46} ry={5.2} fill="rgba(44, 30, 18, 0.28)" />
            <Path d="M 8.5 29.2 L 91.5 29.2 Q 96.5 29.2 95.4 25.4 L 88.2 12 L 11.8 12 L 4.6 25.4 Q 3.5 29.2 8.5 29.2 Z" fill="#D4BE9B" />
            <Path
              d="M 11.8 10.6 L 88.2 10.6 L 95.2 23.4 Q 96.2 26.6 91.5 26.6 L 8.5 26.6 Q 3.8 26.6 4.8 23.4 Z"
              fill={borderColor} stroke={PAPER_STANDEE_RIM_COLOR} strokeWidth={1.7} strokeLinejoin="round"
            />
            <Path d="M 13.8 11.8 L 86.2 11.8 L 88.4 16.4 L 11.6 16.4 Z" fill="rgba(148, 122, 88, 0.18)" />
            <Line x1={13.8} y1={12.2} x2={86.2} y2={12.2} stroke={PAPER_STANDEE_CREASE_COLOR} strokeWidth={1.6} strokeLinecap="round" />
            <Line x1={11} y1={24.8} x2={89} y2={24.8} stroke="rgba(255, 255, 255, 0.9)" strokeWidth={1.1} strokeLinecap="round" />
          </Svg>
        </View>
      )}
      <PaperSticker
        borderPx={borderPx} borderColor={borderColor} shadowColor={shadowColor} showShadow={showShadow}
        silhouetteMode={silhouetteMode} enabled={enabled} animated={animated} disableWebFilter={disableWebFilter} fill={fill}
      >
        {children}
      </PaperSticker>
    </View>
  );
});

const styles = StyleSheet.create({
  baseTabWrap: { position: 'absolute', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  svgOverflow: { overflow: 'visible' },
});

export default PaperStandee;
