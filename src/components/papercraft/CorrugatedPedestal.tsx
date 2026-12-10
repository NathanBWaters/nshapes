import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { NB3_ASSETS, NB3_METRICS } from './nb3Assets';
import { Nb3Image } from './Nb3Image';
import { NineSlicePlate } from './NineSlicePlate';
import {
  NB3_SUMMIT_SLICES,
  SUMMIT_TILE_ASSETS,
  type SummitTileTone,
} from './nb3SummitAssets';

export type CorrugatedPedestalVariant = 'round' | 'tile';

export interface CorrugatedPedestalProps {
  /** `'round'` for Adventure Map discs, `'tile'` for Summit Map corner-notched cardstock plaques. Defaults to `'round'`. */
  variant?: CorrugatedPedestalVariant;
  /** Explicit Nano Banana 3 corner-notched plaque tone for `'tile'` pedestals. */
  tileTone?: SummitTileTone;
  /** Platform width in px. Defaults to `88` (`round`) or `96` (`tile`). */
  width?: number;
  /** Platform surface height in px. Defaults to `36` (`round`) or `44` (`tile`). */
  height?: number;
  /** Cylindrical corrugated side height in px for `'round'` pedestals. Defaults to `11`. */
  depth?: number;
  /** Top cardstock fill color. Defaults to sunlit warm cream `#FAF5E8` (or muted kraft when `locked`). */
  topColor?: string;
  /** Accent ring / border color (highlights the active stage in Sunny Yellow when `active` is true). */
  accentColor?: string;
  /** Render a fine 1px dashed stitched rim on the top pad. Defaults to `true`. */
  stitched?: boolean;
  /** Highlight the pedestal as the active playable stage (warm sunlit golden rim). */
  active?: boolean;
  /** Muted desaturated kraft appearance for locked nodes. */
  locked?: boolean;
  /** Standee, icon, or badge perched centered on top of the pedestal. */
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function inferSummitTileTone(
  tileTone: SummitTileTone | undefined,
  locked: boolean,
  active: boolean,
  topColor?: string,
  accentColor?: string,
): SummitTileTone {
  if (tileTone) return tileTone;
  if (locked) return 'locked';
  if (accentColor === '#2E241C') return 'active';
  const hex = (topColor ?? '').trim().toUpperCase();
  if (hex === '#D9564E' || hex === '#DA6258') return 'elite';
  if (hex === '#6FA8DC' || hex === '#6EA5D4') return 'event';
  if (hex === '#E68542' || hex === '#E38F4D') return 'campfire';
  if (hex === '#52A6A0' || hex === '#5CAFA6') return 'treasure';
  if (hex === '#F0C042' || hex === '#F6CA32' || hex === '#EBB94E' || hex === '#FBEBB8') return 'shop';
  if (active) return 'active';
  return 'battle';
}

/**
 * 3D papercraft stage pedestal:
 * - `'round'`: chunky 3D cylindrical corrugated cardboard disc with clearly legible
 *   warm brown vertical flutes (sunlit tan ridges + toasted chestnut grooves, never stark
 *   black stripes), sunlit cream cardstock top deck with subtle grain & dashed stitch,
 *   and grounded 2-layer warm elliptical cast shadow.
 * - `'tile'`: thick corner-notched kraft cardboard room plaque with 4.5px warm cardboard
 *   ledge, matte fibrous construction-paper cap (`PaperTextureLayer`), fine 1px dashed
 *   inner stitch, and soft cast drop shadow.
 */
export const CorrugatedPedestal: React.FC<CorrugatedPedestalProps> = memo(function CorrugatedPedestal({
  variant = 'round',
  tileTone,
  width: widthProp,
  height: heightProp,
  depth = 11,
  topColor,
  accentColor,
  active = false,
  locked = false,
  children,
  style,
  testID,
}) {
  const width = widthProp ?? (variant === 'round' ? 88 : 96);
  const surfaceH = heightProp ?? (variant === 'round' ? 36 : 44);

  const isRound = variant === 'round';
  const effectiveDepth = isRound ? Math.max(14, Math.round(depth * 1.32)) : 4.5;
  const shadowPad = isRound ? 11 : 7;
  const totalH = surfaceH + effectiveDepth + shadowPad;

  // For round Adventure Map pedestals, render the genuine Nano Banana 3 corrugated cardboard
  // disc assets (`map-pedestal-gold`, `map-pedestal-locked`, `map-pedestal-cream`) directly!
  if (isRound) {
    const pedestalSource = active
      ? NB3_ASSETS.mapPedestalGold
      : locked
        ? NB3_ASSETS.mapPedestalLocked
        : NB3_ASSETS.mapPedestalCream;
    const pedestalAspect = active
      ? NB3_METRICS.pedestalGoldAspect
      : NB3_METRICS.pedestalCreamAspect;
    // Slight width overhang accommodates the baked elliptical ground shadow around the cylinder
    const imgW = Math.round(width * 1.15);
    const imgH = Math.round(imgW / pedestalAspect);
    const standeeBottom = Math.round(imgH * 0.43);

    return (
      <View
        testID={testID}
        style={[
          styles.wrap,
          {
            width,
            minHeight: Math.max(totalH, imgH),
          },
          style,
        ]}
      >
        <Nb3Image
          source={pedestalSource}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={{ width: imgW, height: imgH }}
        />
        {children ? (
          <View style={[styles.contentOverlay, { bottom: standeeBottom }]}>
            {children}
          </View>
        ) : null}
      </View>
    );
  }

  // For Summit Map corner-notched cardboard plaques (`variant === 'tile'`), render the
  // genuine Nano Banana 3 3D corrugated kraft cardboard room tiles via 9-slice scaling so
  // chamfered corners, cardboard flutes, and cast ground shadows stay razor-crisp at any size.
  const resolvedTone = inferSummitTileTone(tileTone, locked, active, topColor, accentColor);
  const tileSource = SUMMIT_TILE_ASSETS[resolvedTone];
  const tileSlice = NB3_SUMMIT_SLICES.roomTile;
  const plateW = width + 8;
  const plateH = totalH + 2;

  return (
    <View
      testID={testID}
      style={[
        styles.wrap,
        {
          width,
          minHeight: totalH,
        },
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.tilePlateFrame,
          {
            width: plateW,
            height: plateH,
            left: -4,
            top: -1,
          },
        ]}
      >
        <NineSlicePlate
          source={tileSource}
          slice={tileSlice.slice}
          edgeWidth={tileSlice.edgeWidth}
        />
      </View>

      {/* Content perched centered above the pedestal top */}
      {children ? (
        <View
          style={[
            styles.contentOverlay,
            { bottom: effectiveDepth + shadowPad + surfaceH * 0.16 },
          ]}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  tilePlateFrame: {
    position: 'absolute',
    zIndex: 1,
  },
  contentOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 4,
  },
});

export default CorrugatedPedestal;
