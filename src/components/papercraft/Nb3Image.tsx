import React, { memo } from 'react';
import { Image, Platform, StyleSheet, type ImageResizeMode, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native';
import { resolvePaperTextureUri } from '@/utils/paperTextures';

export interface Nb3ImageProps {
  source: ImageSourcePropType;
  resizeMode?: ImageResizeMode;
  style?: StyleProp<ImageStyle>;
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
const DIM_KEYS = [
  'top', 'right', 'bottom', 'left', 'width', 'height', 'minWidth', 'minHeight',
  'maxWidth', 'maxHeight', 'borderRadius', 'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
] as const;
const toDim = (v: unknown): string | number | undefined =>
  typeof v === 'number' || typeof v === 'string' ? v : undefined;

function toWebImgCss(flat: Record<string, unknown> | undefined, resizeMode: ImageResizeMode) {
  const css: Record<string, string | number | undefined> = {
    position: 'relative', display: 'block', maxWidth: 'none', objectFit: OBJECT_FIT[resizeMode] ?? 'contain',
    userSelect: 'none', WebkitUserDrag: 'none', pointerEvents: 'none', border: 0,
  };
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
  source, resizeMode = 'contain', style, testID, accessibilityLabel,
  accessible, accessibilityIgnoresInvertColors = true, fetchPriority, dataArtTier,
}) {
  if (Platform.OS === 'web') {
    const uri = resolvePaperTextureUri(source);
    const flat = (style ? StyleSheet.flatten(style) : undefined) as Record<string, unknown> | undefined;
    if (uri && !flat?.transform) {
      return React.createElement('img', {
        src: uri, alt: accessibilityLabel ?? '', 'aria-hidden': accessibilityLabel ? undefined : true,
        'data-testid': testID, ...(dataArtTier ? { 'data-art-tier': dataArtTier } : {}),
        ...(fetchPriority ? { fetchPriority } : {}),
        draggable: false, decoding: 'async', loading: 'eager', style: toWebImgCss(flat, resizeMode),
      });
    }
  }
  return React.createElement(Image, {
    source, resizeMode, testID, accessibilityLabel,
    accessible: accessible ?? Boolean(accessibilityLabel), accessibilityIgnoresInvertColors, style,
  });
});

export default Nb3Image;
