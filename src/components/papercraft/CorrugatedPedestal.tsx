import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { NB3_ASSETS, NB3_METRICS } from './nb3Assets';
import { Nb3Image } from './Nb3Image';
import { NineSlicePlate } from './NineSlicePlate';
import { NB3_SUMMIT_SLICES, SUMMIT_TILE_ASSETS, type SummitTileTone } from './nb3SummitAssets';

export type CorrugatedPedestalVariant = 'round' | 'tile';

export interface CorrugatedPedestalProps {
  variant?: CorrugatedPedestalVariant; tileTone?: SummitTileTone;
  width?: number; height?: number; depth?: number; topColor?: string; accentColor?: string;
  stitched?: boolean; active?: boolean; locked?: boolean;
  children?: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string;
}

const HEX_TONE_MAP: Record<string, SummitTileTone> = {
  '#D9564E': 'elite', '#DA6258': 'elite', '#6FA8DC': 'event', '#6EA5D4': 'event',
  '#E68542': 'campfire', '#E38F4D': 'campfire', '#52A6A0': 'treasure', '#5CAFA6': 'treasure',
  '#F0C042': 'shop', '#F6CA32': 'shop', '#EBB94E': 'shop', '#FBEBB8': 'shop',
};

function inferSummitTileTone(
  tileTone: SummitTileTone | undefined, locked: boolean, active: boolean, topColor?: string, accentColor?: string
): SummitTileTone {
  if (tileTone) return tileTone;
  if (locked) return 'locked';
  if (accentColor === '#2E241C') return 'active';
  return HEX_TONE_MAP[(topColor ?? '').trim().toUpperCase()] ?? (active ? 'active' : 'battle');
}

export const CorrugatedPedestal: React.FC<CorrugatedPedestalProps> = memo(function CorrugatedPedestal({
  variant = 'round', tileTone, width: widthProp, height: heightProp, depth = 11,
  topColor, accentColor, active = false, locked = false, children, style, testID,
}) {
  const isRound = variant === 'round';
  const width = widthProp ?? (isRound ? 88 : 96);
  const surfaceH = heightProp ?? (isRound ? 36 : 44);
  const effectiveDepth = isRound ? Math.max(14, Math.round(depth * 1.32)) : 4.5;
  const shadowPad = isRound ? 11 : 7;
  const totalH = surfaceH + effectiveDepth + shadowPad;

  if (isRound) {
    const pedestalSource = active ? NB3_ASSETS.mapPedestalGold : locked ? NB3_ASSETS.mapPedestalLocked : NB3_ASSETS.mapPedestalCream;
    const imgW = Math.round(width * 1.15);
    const imgH = Math.round(imgW / (active ? NB3_METRICS.pedestalGoldAspect : NB3_METRICS.pedestalCreamAspect));
    return (
      <View testID={testID} style={[styles.wrap, { width, minHeight: Math.max(totalH, imgH) }, style]}>
        <Nb3Image source={pedestalSource} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: imgW, height: imgH }} />
        {children ? <View style={[styles.contentOverlay, { bottom: Math.round(imgH * 0.43) }]}>{children}</View> : null}
      </View>
    );
  }

  const resolvedTone = inferSummitTileTone(tileTone, locked, active, topColor, accentColor);
  const tileSlice = NB3_SUMMIT_SLICES.roomTile;
  return (
    <View testID={testID} style={[styles.wrap, { width, minHeight: totalH }, style]}>
      <View pointerEvents="none" style={[styles.tilePlateFrame, { width: width + 8, height: totalH + 2, left: -4, top: -1 }]}>
        <NineSlicePlate source={SUMMIT_TILE_ASSETS[resolvedTone]} slice={tileSlice.slice} edgeWidth={tileSlice.edgeWidth} />
      </View>
      {children ? <View style={[styles.contentOverlay, { bottom: effectiveDepth + shadowPad + surfaceH * 0.16 }]}>{children}</View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { position: 'relative', alignItems: 'center', justifyContent: 'flex-end' },
  tilePlateFrame: { position: 'absolute', zIndex: 1 },
  contentOverlay: { position: 'absolute', alignItems: 'center', justifyContent: 'flex-end', zIndex: 4 },
});

export default CorrugatedPedestal;
