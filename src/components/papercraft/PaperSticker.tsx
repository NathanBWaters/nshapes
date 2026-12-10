import React, { memo } from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

export const PAPER_STICKER_BORDER_COLOR = '#FFFFFF';
export const PAPER_STICKER_SHADOW_COLOR = 'rgba(44, 30, 18, 0.30)';

const FULL_FILTER_CACHE = new Map<string, string>();
const COMPACT_FILTER_CACHE = new Map<string, string>();
const ANIMATED_SHADOW_FILTER_CACHE = new Map<string, string>();
const WEB_INLINE_FILTER_STYLE_CACHE = new Map<string, ViewStyle>();
const WEB_FILL_FILTER_STYLE_CACHE = new Map<string, ViewStyle>();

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
  const key = `${safeBorder}|${borderColor}|${shadowColor}|${showShadow ? 1 : 0}`;
  const cached = FULL_FILTER_CACHE.get(key);
  if (cached) return cached;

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

  let result = outline;
  if (showShadow) {
    const shadowY = Math.max(1.4, Number((safeBorder * 0.8).toFixed(2)));
    const shadowBlur = Math.max(1.8, Number((safeBorder * 1.1).toFixed(2)));
    result = `${outline} drop-shadow(0px ${shadowY}px ${shadowBlur}px ${shadowColor})`;
  }

  if (FULL_FILTER_CACHE.size < 128) {
    FULL_FILTER_CACHE.set(key, result);
  }
  return result;
}

/**
 * Compact 4-pass cardinal Minkowski contour for small die-cut stickers (`<= 2.2px`).
 * Cuts WebKit GPU filter render-target passes nearly in half (4–5 passes vs 8–9) while
 * staying visually indistinguishable on fine `1.3–2.2px` rims (sub-pixel corner bevel).
 */
function buildCompactPaperStickerWebFilter(
  borderPx: number,
  borderColor: string,
  shadowColor: string,
  showShadow: boolean
): string {
  const safeBorder = Math.max(0.5, Math.min(2.2, borderPx));
  const key = `${safeBorder}|${borderColor}|${shadowColor}|${showShadow ? 1 : 0}`;
  const cached = COMPACT_FILTER_CACHE.get(key);
  if (cached) return cached;

  const s = Math.max(0.5, Number((safeBorder * 0.88).toFixed(2)));
  const outline =
    `drop-shadow(${s}px 0 0 ${borderColor}) ` +
    `drop-shadow(-${s}px 0 0 ${borderColor}) ` +
    `drop-shadow(0 ${s}px 0 ${borderColor}) ` +
    `drop-shadow(0 -${s}px 0 ${borderColor})`;

  let result = outline;
  if (showShadow) {
    const shadowY = Math.max(1.4, Number((safeBorder * 0.8).toFixed(2)));
    const shadowBlur = Math.max(1.8, Number((safeBorder * 1.1).toFixed(2)));
    result = `${outline} drop-shadow(0px ${shadowY}px ${shadowBlur}px ${shadowColor})`;
  }

  if (COMPACT_FILTER_CACHE.size < 128) {
    COMPACT_FILTER_CACHE.set(key, result);
  }
  return result;
}

/**
 * Lightweight 1-pass elevation shadow for live 60Hz animated rigs on Web.
 * Avoids re-executing 8–9 offscreen CSS `drop-shadow(...)` filter passes every frame
 * at 3× DPR (which locks mobile browsers & Chromium 4× CPU to ~21 FPS / 50ms frame pacing)
 * while preserving warm tabletop depth alongside `<PaperStandee>`'s folded foot tab.
 */
function buildAnimatedStandeeWebFilter(
  borderPx: number,
  shadowColor: string,
  showShadow: boolean
): string {
  if (!showShadow) return '';
  const safeBorder = Math.max(0.5, Math.min(8, borderPx));
  const key = `${safeBorder}|${shadowColor}`;
  const cached = ANIMATED_SHADOW_FILTER_CACHE.get(key);
  if (cached) return cached;
  const shadowY = Math.max(1.5, Number((safeBorder * 0.85).toFixed(2)));
  const shadowBlur = Math.max(2.0, Number((safeBorder * 1.1).toFixed(2)));
  const result = `drop-shadow(0px ${shadowY}px ${shadowBlur}px ${shadowColor})`;
  if (ANIMATED_SHADOW_FILTER_CACHE.size < 64) {
    ANIMATED_SHADOW_FILTER_CACHE.set(key, result);
  }
  return result;
}

function getCachedFilterLayerStyle(fill: boolean, pad: number, webFilter: string): ViewStyle {
  const cache = fill ? WEB_FILL_FILTER_STYLE_CACHE : WEB_INLINE_FILTER_STYLE_CACHE;
  const key = `${pad}|${webFilter}`;
  let cached = cache.get(key);
  if (!cached) {
    cached = (
      fill
        ? {
            top: -pad,
            right: -pad,
            bottom: -pad,
            left: -pad,
            padding: pad,
            filter: webFilter,
          }
        : {
            padding: pad,
            margin: -pad,
            filter: webFilter,
          }
    ) as unknown as ViewStyle;
    if (cache.size < 128) {
      cache.set(key, cached);
    }
  }
  return cached;
}

export interface PaperStickerProps {
  children: React.ReactNode;
  /** Uniform pure-white die-cut border thickness in px (default `2.6`). */
  borderPx?: number;
  /** Die-cut cardstock rim color (default `'#FFFFFF'`). */
  borderColor?: string;
  /** Warm paper elevation drop-shadow color (default `'rgba(44, 30, 18, 0.30)'`). */
  shadowColor?: string;
  /** Include warm elevation shadow behind the die-cut border (default `true`). */
  showShadow?: boolean;
  /** Bypass die-cut border & shadow cleanly (e.g. `#121212` silhouette audit mode). */
  silhouetteMode?: boolean;
  /** Master enable toggle (default `true`). */
  enabled?: boolean;
  /**
   * True when wrapping a live animated rig (e.g. 60Hz skeletal bones): uses a crisp
   * single-pass elevation shadow on Web instead of 8–9 per-frame `drop-shadow` passes.
   */
  animated?: boolean;
  /**
   * Skip the Web CSS `filter` wrapper when the child already bakes its die-cut white rim
   * directly into a `<canvas>` draw (zero per-frame CSS filter cost).
   */
  disableWebFilter?: boolean;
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
  animated = false,
  disableWebFilter = false,
  fill = false,
  style,
  testID,
}) {
  const isActive = enabled && !silhouetteMode && borderPx > 0;

  if (!isActive || (Platform.OS === 'web' && disableWebFilter)) {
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
    const webFilter = animated
      ? buildAnimatedStandeeWebFilter(borderPx, shadowColor, showShadow)
      : borderPx <= 2.2
        ? buildCompactPaperStickerWebFilter(borderPx, borderColor, shadowColor, showShadow)
        : buildPaperStickerWebFilter(borderPx, borderColor, shadowColor, showShadow);
    if (!webFilter) {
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
    // Transparent bleed around all 4 sides prevents Safari/Chromium filter clipping
    // while keeping the outer layout box pixel-for-pixel identical to the wrapped child.
    const pad = Math.ceil(borderPx * 1.35 + (showShadow ? 8 : 4));
    const filterLayerStyle = getCachedFilterLayerStyle(fill, pad, webFilter);

    return (
      <View
        pointerEvents="box-none"
        testID={testID}
        style={[fill ? styles.fillBase : styles.base, style]}
      >
        <View
          pointerEvents="box-none"
          style={[
            fill ? styles.webFillFilterLayer : styles.webInlineFilterLayer,
            filterLayerStyle,
          ]}
        >
          {children}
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
  webInlineFilterLayer: {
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
