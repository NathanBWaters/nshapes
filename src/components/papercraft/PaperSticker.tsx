import React, { memo, useMemo } from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

export const PAPER_STICKER_BORDER_COLOR = '#FFFFFF';
export const PAPER_STICKER_SHADOW_COLOR = 'rgba(44, 30, 18, 0.30)';

/**
 * Builds a mathematically balanced 8-direction alpha-contour CSS `filter: drop-shadow(...)`
 * string whose Minkowski sum forms a crisp, uniform octagonal pure-white die-cut border
 * of exact radius `borderPx` (so small badges & climber portraits stay razor-clean with
 * zero puffy halo bloat), followed by a warm umber tabletop elevation drop shadow.
 */
export function buildPaperStickerWebFilter(
  borderPx = 2.6,
  borderColor = PAPER_STICKER_BORDER_COLOR,
  shadowColor = PAPER_STICKER_SHADOW_COLOR,
  showShadow = true
): string {
  const safeBorder = Math.max(0.5, Math.min(8, borderPx));
  // Regular octagon via Minkowski sum of 4 centered segments (cardinal + 45° diagonals):
  // exact reach along all 8 directions = s * (1 + sqrt(2)) = 2.41421356 * s.
  // Keeping small-sticker steps proportional prevents puffy halos on <=54px portraits & tab icons!
  const s = Math.max(0.45, Number((safeBorder / 2.41421356).toFixed(2)));
  const d = Number((s * 0.70710678).toFixed(2));

  const outline =
    `drop-shadow(${s}px 0 0 ${borderColor}) ` +
    `drop-shadow(-${s}px 0 0 ${borderColor}) ` +
    `drop-shadow(0 ${s}px 0 ${borderColor}) ` +
    `drop-shadow(0 -${s}px 0 ${borderColor}) ` +
    `drop-shadow(${d}px ${d}px 0 ${borderColor}) ` +
    `drop-shadow(-${d}px -${d}px 0 ${borderColor}) ` +
    `drop-shadow(${d}px -${d}px 0 ${borderColor}) ` +
    `drop-shadow(-${d}px ${d}px 0 ${borderColor})`;

  if (!showShadow) {
    return outline;
  }

  const shadowY = Math.max(1.4, Number((safeBorder * 0.8).toFixed(2)));
  const shadowBlur = Math.max(1.8, Number((safeBorder * 1.1).toFixed(2)));
  return `${outline} drop-shadow(0px ${shadowY}px ${shadowBlur}px ${shadowColor})`;
}

export interface PaperStickerProps {
  children: React.ReactNode;
  /** Uniform pure-white die-cut border thickness in px (default `3.0`). */
  borderPx?: number;
  /** Die-cut cardstock rim color (default `'#FFFFFF'`). */
  borderColor?: string;
  /** Warm paper elevation drop-shadow color (default `'rgba(44, 30, 18, 0.34)'`). */
  shadowColor?: string;
  /** Include warm elevation shadow behind the die-cut border (default `true`). */
  showShadow?: boolean;
  /** Bypass die-cut border & shadow cleanly (e.g. `#121212` silhouette audit mode). */
  silhouetteMode?: boolean;
  /** Master enable toggle (default `true`). */
  enabled?: boolean;
  /**
   * When `true`, anchors as `StyleSheet.absoluteFill` with expanded transparent filter
   * padding so absolute-positioned rigs/artworks get zero clipping and zero layout shift.
   */
  fill?: boolean;
  /** Optional container style */
  style?: StyleProp<ViewStyle>;
  /** Optional testID */
  testID?: string;
}

/**
 * Wraps any 2D artwork (SVG fighters, SVG/WebP enemies, weapons, cosmetics, badges)
 * in a crisp uniform pure-white die-cut sticker border (`#FFFFFF`) with warm tabletop
 * elevation shadow and zero internal seams across overlapping cosmetic layers.
 */
export const PaperSticker: React.FC<PaperStickerProps> = memo(function PaperSticker({
  children,
  borderPx = 2.6,
  borderColor = PAPER_STICKER_BORDER_COLOR,
  shadowColor = PAPER_STICKER_SHADOW_COLOR,
  showShadow = true,
  silhouetteMode = false,
  enabled = true,
  fill = false,
  style,
  testID,
}) {
  const isActive = enabled && !silhouetteMode && borderPx > 0;

  const webFilter = useMemo(() => {
    if (Platform.OS !== 'web' || !isActive) return undefined;
    return buildPaperStickerWebFilter(borderPx, borderColor, shadowColor, showShadow);
  }, [isActive, borderPx, borderColor, shadowColor, showShadow]);

  if (!isActive) {
    return (
      <View
        pointerEvents="box-none"
        testID={testID}
        style={[fill ? styles.fillBase : styles.base, style]}
      >
        {children}
      </View>
    );
  }

  if (Platform.OS === 'web') {
    // Transparent bleed around all 4 sides prevents Safari/Chromium filter clipping
    // while keeping the outer layout box pixel-for-pixel identical to the wrapped child.
    const pad = Math.ceil(borderPx * 1.35 + (showShadow ? 8 : 4));

    if (fill) {
      return (
        <View pointerEvents="box-none" testID={testID} style={[styles.fillBase, style]}>
          <View
            pointerEvents="box-none"
            style={[
              styles.webFillFilterLayer,
              {
                top: -pad,
                right: -pad,
                bottom: -pad,
                left: -pad,
                padding: pad,
                filter: webFilter,
              } as ViewStyle,
            ]}
          >
            <View pointerEvents="box-none" style={styles.webInnerSlot}>
              {children}
            </View>
          </View>
        </View>
      );
    }

    return (
      <View pointerEvents="box-none" testID={testID} style={[styles.base, style]}>
        <View
          pointerEvents="box-none"
          style={[
            styles.webInlineFilterLayer,
            {
              padding: pad,
              margin: -pad,
              filter: webFilter,
            } as ViewStyle,
          ]}
        >
          <View pointerEvents="box-none" style={styles.webInlineSlot}>
            {children}
          </View>
        </View>
      </View>
    );
  }

  // Native (iOS / Android): clean alpha-respecting warm paper elevation shadow with zero web-only warnings.
  return (
    <View
      pointerEvents="box-none"
      testID={testID}
      style={[
        fill ? styles.fillBase : styles.base,
        showShadow ? styles.nativePaperShadow : undefined,
        style,
      ]}
    >
      {children}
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
  webFillFilterLayer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  webInnerSlot: {
    position: 'relative',
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  webInlineFilterLayer: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  webInlineSlot: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  nativePaperShadow: {
    shadowColor: '#2C1E12',
    shadowOffset: { width: 0, height: 2.2 },
    shadowOpacity: 0.3,
    shadowRadius: 3.6,
  },
});

export default PaperSticker;
