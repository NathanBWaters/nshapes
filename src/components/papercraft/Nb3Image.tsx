import React, { memo } from 'react';
import { Image, Platform, StyleSheet, type ImageResizeMode, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native';
import { resolvePaperTextureUri } from '@/utils/paperTextures';

export const NB3_SILHOUETTE_TINT = '#121820';

export interface Nb3ImageProps {
  source: ImageSourcePropType;
  resizeMode?: ImageResizeMode;
  style?: StyleProp<ImageStyle>;
  tintColor?: string;
  silhouette?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  accessible?: boolean;
  accessibilityIgnoresInvertColors?: boolean;
  fetchPriority?: 'high' | 'low';
  dataArtTier?: string;
}

const OBJECT_FIT: Record<ImageResizeMode, 'contain' | 'cover' | 'fill' | 'none'> = {
  contain: 'contain', cover: 'cover', stretch: 'fill', center: 'none', repeat: 'fill', none: 'none',
};
const MASK_SIZE: Record<ImageResizeMode, string> = {
  contain: 'contain', cover: 'cover', stretch: '100% 100%', center: 'auto', repeat: 'auto', none: 'auto',
};
const DIM_KEYS = [
  'top', 'right', 'bottom', 'left', 'width', 'height', 'minWidth', 'minHeight',
  'maxWidth', 'maxHeight', 'borderRadius', 'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
] as const;
const toDim = (v: unknown): string | number | undefined =>
  typeof v === 'number' || typeof v === 'string' ? v : undefined;

const DARK_SILHOUETTE_COLORS = new Set(['#000', '#000000', '#121820', '#111827', '#1b1410', '#121212', 'black']);

function toWebImgCss(
  flat: Record<string, unknown> | undefined,
  resizeMode: ImageResizeMode,
  silhouette?: boolean
) {
  const css: Record<string, string | number | undefined> = {
    position: 'relative', display: 'block', maxWidth: 'none', objectFit: OBJECT_FIT[resizeMode] ?? 'contain',
    userSelect: 'none', WebkitUserDrag: 'none', pointerEvents: 'none', border: 0,
  };
  if (silhouette) css.filter = 'brightness(0)';
  if (!flat) return css;
  for (const k of ['position', 'alignSelf'] as const) if (flat[k] !== undefined) css[k] = String(flat[k]);
  for (const k of DIM_KEYS) if (flat[k] !== undefined) css[k] = toDim(flat[k]);
  for (const k of ['opacity', 'flexShrink', 'flexGrow', 'zIndex'] as const) if (flat[k] !== undefined) css[k] = Number(flat[k]);
  if (flat.width === undefined && flat.left === 0 && flat.right === 0) css.width = '100%';
  if (flat.height === undefined && flat.top === 0 && flat.bottom === 0) css.height = '100%';
  if (flat.marginHorizontal !== undefined) css.marginLeft = css.marginRight = toDim(flat.marginHorizontal);
  if (flat.marginVertical !== undefined) css.marginTop = css.marginBottom = toDim(flat.marginVertical);
  return css;
}

export const Nb3Image: React.FC<Nb3ImageProps> = memo(function Nb3Image({
  source, resizeMode = 'contain', style, tintColor, silhouette = false, testID, accessibilityLabel,
  accessible, accessibilityIgnoresInvertColors = true, fetchPriority, dataArtTier,
}) {
  const flat = (style ? StyleSheet.flatten(style) : undefined) as Record<string, unknown> | undefined;
  const styleTint = typeof flat?.tintColor === 'string' ? flat.tintColor : undefined;
  const resolvedTint = tintColor ?? styleTint ?? (silhouette ? NB3_SILHOUETTE_TINT : undefined);
  const isDarkSilhouette = silhouette || (resolvedTint !== undefined && DARK_SILHOUETTE_COLORS.has(resolvedTint.trim().toLowerCase()));

  if (Platform.OS === 'web') {
    const uri = resolvePaperTextureUri(source);
    if (uri && !flat?.transform) {
      if (resolvedTint && !isDarkSilhouette) {
        const maskUrl = `url("${uri.replace(/"/g, '\\"')}")`;
        const css = toWebImgCss(flat, resizeMode, false);
        delete css.objectFit;
        css.backgroundColor = resolvedTint;
        css.WebkitMaskImage = maskUrl;
        css.maskImage = maskUrl;
        css.WebkitMaskRepeat = 'no-repeat';
        css.maskRepeat = 'no-repeat';
        css.WebkitMaskPosition = 'center';
        css.maskPosition = 'center';
        css.WebkitMaskSize = MASK_SIZE[resizeMode] ?? 'contain';
        css.maskSize = MASK_SIZE[resizeMode] ?? 'contain';
        return React.createElement('div', {
          role: accessibilityLabel ? 'img' : undefined,
          'aria-label': accessibilityLabel,
          'aria-hidden': accessibilityLabel ? undefined : true,
          'data-testid': testID,
          'data-tint-color': resolvedTint,
          ...(dataArtTier ? { 'data-art-tier': dataArtTier } : {}),
          style: css,
        });
      }
      return React.createElement('img', {
        src: uri, alt: accessibilityLabel ?? '', 'aria-hidden': accessibilityLabel ? undefined : true,
        'data-testid': testID, ...(dataArtTier ? { 'data-art-tier': dataArtTier } : {}),
        ...(isDarkSilhouette ? { 'data-silhouette': 'true' } : {}),
        ...(fetchPriority ? { fetchPriority } : {}),
        draggable: false, decoding: 'async', loading: 'eager', style: toWebImgCss(flat, resizeMode, isDarkSilhouette),
      });
    }
    const webFallbackStyle = isDarkSilhouette
      ? ([style, { filter: 'brightness(0)' } as unknown as ImageStyle] as StyleProp<ImageStyle>)
      : style;
    return React.createElement(Image, {
      source, resizeMode, testID, accessibilityLabel,
      accessible: accessible ?? Boolean(accessibilityLabel), accessibilityIgnoresInvertColors,
      style: webFallbackStyle,
    });
  }

  const nativeStyle = resolvedTint ? ([style, { tintColor: resolvedTint }] as StyleProp<ImageStyle>) : style;
  return React.createElement(Image, {
    source, resizeMode, testID, accessibilityLabel,
    ...(resolvedTint ? { tintColor: resolvedTint } : {}),
    accessible: accessible ?? Boolean(accessibilityLabel), accessibilityIgnoresInvertColors,
    style: nativeStyle,
  });
});

export default Nb3Image;
