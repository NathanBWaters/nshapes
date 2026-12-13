import React, { memo } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  type ImageResizeMode,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
} from 'react-native';
import { resolvePaperTextureUri } from '@/utils/paperTextures';

export interface Nb3ImageProps {
  source: ImageSourcePropType;
  resizeMode?: ImageResizeMode;
  style?: StyleProp<ImageStyle>;
  testID?: string;
  accessibilityLabel?: string;
  accessible?: boolean;
  accessibilityIgnoresInvertColors?: boolean;
  /** Optional Web fetch priority hint (`'high'` for hero reveals; omit for normal priority). */
  fetchPriority?: 'high' | 'low';
  /** Optional resolution tier label exposed as `data-art-tier` on Web `<img>` elements. */
  dataArtTier?: string;
}

const OBJECT_FIT_MAP: Record<ImageResizeMode, 'contain' | 'cover' | 'fill' | 'none'> = {
  contain: 'contain',
  cover: 'cover',
  stretch: 'fill',
  center: 'none',
  repeat: 'fill',
  none: 'none',
};

function toCssDimension(v: unknown): string | number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return v;
  return undefined;
}

function toWebImgCss(
  style: StyleProp<ImageStyle> | undefined,
  resizeMode: ImageResizeMode
): Record<string, string | number | undefined> {
  const flat = (style ? StyleSheet.flatten(style) : undefined) as
    | (Record<string, unknown> | undefined);

  const css: Record<string, string | number | undefined> = {
    display: 'block',
    // Defeat Tailwind preflight (`img, video { max-width: 100%; height: auto; }`) so
    // explicit-size or oversized NB3 layers match React Native's `<Image>` layout model
    // instead of silently clamping to 100% of their parent container.
    maxWidth: 'none',
    objectFit: OBJECT_FIT_MAP[resizeMode] ?? 'contain',
    userSelect: 'none',
    WebkitUserDrag: 'none',
    pointerEvents: 'none',
    border: 0,
  };

  if (!flat) return css;

  if (flat.position !== undefined) css.position = String(flat.position);
  if (flat.top !== undefined) css.top = toCssDimension(flat.top);
  if (flat.right !== undefined) css.right = toCssDimension(flat.right);
  if (flat.bottom !== undefined) css.bottom = toCssDimension(flat.bottom);
  if (flat.left !== undefined) css.left = toCssDimension(flat.left);
  if (flat.width !== undefined) css.width = toCssDimension(flat.width);
  else if (flat.left === 0 && flat.right === 0) css.width = '100%';
  if (flat.height !== undefined) css.height = toCssDimension(flat.height);
  else if (flat.top === 0 && flat.bottom === 0) css.height = '100%';
  if (flat.minWidth !== undefined) css.minWidth = toCssDimension(flat.minWidth);
  if (flat.minHeight !== undefined) css.minHeight = toCssDimension(flat.minHeight);
  if (flat.maxWidth !== undefined) css.maxWidth = toCssDimension(flat.maxWidth);
  if (flat.maxHeight !== undefined) css.maxHeight = toCssDimension(flat.maxHeight);
  if (flat.opacity !== undefined) css.opacity = Number(flat.opacity);
  if (flat.flexShrink !== undefined) css.flexShrink = Number(flat.flexShrink);
  if (flat.flexGrow !== undefined) css.flexGrow = Number(flat.flexGrow);
  if (flat.alignSelf !== undefined) css.alignSelf = String(flat.alignSelf);
  if (flat.zIndex !== undefined) css.zIndex = Number(flat.zIndex);
  if (flat.borderRadius !== undefined) css.borderRadius = toCssDimension(flat.borderRadius);
  if (flat.margin !== undefined) css.margin = toCssDimension(flat.margin);
  if (flat.marginTop !== undefined) css.marginTop = toCssDimension(flat.marginTop);
  if (flat.marginRight !== undefined) css.marginRight = toCssDimension(flat.marginRight);
  if (flat.marginBottom !== undefined) css.marginBottom = toCssDimension(flat.marginBottom);
  if (flat.marginLeft !== undefined) css.marginLeft = toCssDimension(flat.marginLeft);
  if (flat.marginHorizontal !== undefined) {
    const mh = toCssDimension(flat.marginHorizontal);
    css.marginLeft = mh;
    css.marginRight = mh;
  }
  if (flat.marginVertical !== undefined) {
    const mv = toCssDimension(flat.marginVertical);
    css.marginTop = mv;
    css.marginBottom = mv;
  }

  return css;
}

/**
 * Zero-blank-frame-1 raster image renderer for Nano Banana 3 papercraft assets.
 *
 * - Web: renders a single direct HTML `<img>` (`decoding="async"`, `loading="eager"`,
 *   `draggable={false}`), completely bypassing React Native Web `<Image>`'s async
 *   `IDLE` blank-on-frame-1 state machine and halving DOM nodes (1 `<img>` vs 2).
 * - Native (iOS / Android) & Jest: renders standard `<Image />`.
 */
export const Nb3Image: React.FC<Nb3ImageProps> = memo(function Nb3Image({
  source,
  resizeMode = 'contain',
  style,
  testID,
  accessibilityLabel,
  accessible,
  accessibilityIgnoresInvertColors = true,
  fetchPriority,
  dataArtTier,
}) {
  if (Platform.OS === 'web') {
    const uri = resolvePaperTextureUri(source);
    const flat = (style ? StyleSheet.flatten(style) : undefined) as
      | (Record<string, unknown> | undefined);
    if (uri && !flat?.transform) {
      const hasLabel = Boolean(accessibilityLabel);
      return React.createElement('img', {
        src: uri,
        alt: accessibilityLabel ?? '',
        'aria-hidden': hasLabel ? undefined : true,
        'data-testid': testID,
        ...(dataArtTier ? { 'data-art-tier': dataArtTier } : {}),
        ...(fetchPriority ? { fetchPriority } : {}),
        draggable: false,
        decoding: 'async',
        loading: 'eager',
        style: toWebImgCss(style, resizeMode),
      });
    }
  }

  return React.createElement(Image, {
    source,
    resizeMode,
    testID,
    accessibilityLabel,
    accessible: accessible ?? Boolean(accessibilityLabel),
    accessibilityIgnoresInvertColors,
    style,
  });
});

export default Nb3Image;
