import React, { memo } from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

export const PAPER_STICKER_BORDER_COLOR = '#FFFFFF';
export const PAPER_STICKER_SHADOW_COLOR = 'rgba(44, 30, 18, 0.30)';

const FILTER_CACHE = new Map<string, string>();
const WEB_STYLE_CACHE = new Map<string, ViewStyle>();

function memoGet<V>(cache: Map<string, V>, key: string, build: () => V): V {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const val = build();
  if (cache.size < 256) cache.set(key, val);
  return val;
}

const ds = (x: number, y: number, col: string) =>
  `drop-shadow(${x ? `${x}px` : 0} ${y ? `${y}px` : 0} 0 ${col})`;

function buildOutlineFilter(
  compact: boolean, borderPx: number, borderColor: string, shadowColor: string, showShadow: boolean
): string {
  const safe = Math.max(0.5, Math.min(compact ? 3.6 : 8, borderPx));
  const key = `${compact ? 'c' : 'f'}|${safe}|${borderColor}|${shadowColor}|${showShadow ? 1 : 0}`;
  return memoGet(FILTER_CACHE, key, () => {
    const s = Math.max(compact ? 0.5 : 0.45, Number((compact ? safe * 0.88 : safe / 2.41421356).toFixed(2)));
    const passes = [ds(s, 0, borderColor), ds(-s, 0, borderColor), ds(0, s, borderColor), ds(0, -s, borderColor)];
    if (!compact) {
      const d = Number((s * 0.70710678).toFixed(2));
      passes.push(ds(d, d, borderColor), ds(-d, -d, borderColor), ds(d, -d, borderColor), ds(-d, d, borderColor));
    }
    if (showShadow) {
      passes.push(`drop-shadow(0px ${Math.max(1.4, Number((safe * 0.8).toFixed(2)))}px ${Math.max(1.8, Number((safe * 1.1).toFixed(2)))}px ${shadowColor})`);
    }
    return passes.join(' ');
  });
}

export function buildPaperStickerWebFilter(
  borderPx = 2.6, borderColor = PAPER_STICKER_BORDER_COLOR, shadowColor = PAPER_STICKER_SHADOW_COLOR, showShadow = true
): string {
  return buildOutlineFilter(false, borderPx, borderColor, shadowColor, showShadow);
}

export interface PaperStickerProps {
  children: React.ReactNode; borderPx?: number; borderColor?: string; shadowColor?: string;
  showShadow?: boolean; silhouetteMode?: boolean; enabled?: boolean; animated?: boolean;
  disableWebFilter?: boolean; fill?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}

export const PaperSticker: React.FC<PaperStickerProps> = memo(function PaperSticker({
  children, borderPx = 2.6, borderColor = PAPER_STICKER_BORDER_COLOR,
  shadowColor = PAPER_STICKER_SHADOW_COLOR, showShadow = true, silhouetteMode = false,
  enabled = true, animated = false, disableWebFilter = false, fill = false, style, testID,
}) {
  const baseStyle = fill ? styles.fillCentered : styles.centered;
  const isActive = enabled && !silhouetteMode && borderPx > 0;

  // Skip per-frame CSS `filter: drop-shadow(...)` on animated Web subtrees (forces full offscreen
  // FBO re-raster + Gaussian blur every frame on 3× DPR WebKit; live rigs already have crisp ink
  // outlines & grounded shadow ellipses / standee bases). For static stickers <= 3.6px, use the
  // crisp 4-cardinal + shadow (5-pass) outline instead of 9 passes (~45% less GPU filter work).
  if (isActive && Platform.OS === 'web' && !disableWebFilter && !animated) {
    const webFilter = buildOutlineFilter(borderPx <= 3.6, borderPx, borderColor, shadowColor, showShadow);
    if (webFilter) {
      const pad = Math.ceil(borderPx * 1.35 + (showShadow ? 8 : 4));
      const filterStyle = memoGet(WEB_STYLE_CACHE, `${fill ? 1 : 0}|${pad}|${webFilter}`, () =>
        (fill
          ? { top: -pad, right: -pad, bottom: -pad, left: -pad, padding: pad, filter: webFilter }
          : { padding: pad, margin: -pad, filter: webFilter }) as unknown as ViewStyle
      );
      return (
        <View pointerEvents="box-none" testID={testID} style={[baseStyle, style]}>
          <View pointerEvents="box-none" style={[fill ? styles.webFill : styles.webInline, filterStyle]}>
            {children}
          </View>
        </View>
      );
    }
  }

  return (
    <View
      pointerEvents="box-none" testID={testID}
      style={[baseStyle, isActive && Platform.OS !== 'web' && showShadow ? styles.nativeShadow : undefined, style]}
    >
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  centered: { alignItems: 'center', justifyContent: 'center' },
  fillCentered: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  webFill: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  webInline: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  nativeShadow: { shadowColor: '#2C1E12', shadowOffset: { width: 0, height: 2.2 }, shadowOpacity: 0.3, shadowRadius: 3.6 },
});

export default PaperSticker;
