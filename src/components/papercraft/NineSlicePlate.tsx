import React, { memo } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { resolvePaperTextureUri } from '@/utils/paperTextures';

export interface NineSliceInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface NineSlicePlateProps {
  /** Static `require('...webp')` or `require('...png')` raster plate asset. */
  source: ImageSourcePropType;
  /** Source-pixel slice insets (`border-image-slice` on Web / `capInsets` on iOS). */
  slice: NineSliceInsets;
  /** Rendered corner/edge thickness in logical px (defaults to half of `slice` for 2x retina assets). */
  edgeWidth?: Partial<NineSliceInsets>;
  /** Optional style overrides on the absolute fill layer. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Cross-platform 9-slice raster UI plate for Nano Banana 3 papercraft panels & buttons.
 *
 * Keeps hand-crafted corners, stitches, and beveled paper rims unstretched while scaling
 * edges and center smoothly across any viewport width (320px iPhone SE -> Desktop):
 * - Web: native CSS `border-image` with `fill` (1 DOM node, GPU composited, crisp corners)
 * - iOS: native `<Image capInsets={...} resizeMode="stretch" />`
 * - Android / fallback: `<Image resizeMode="stretch" />`
 */
export const NineSlicePlate: React.FC<NineSlicePlateProps> = memo(function NineSlicePlate({
  source,
  slice,
  edgeWidth,
  style,
  testID,
}) {
  if (Platform.OS === 'web') {
    const uri = resolvePaperTextureUri(source);
    if (!uri) {
      return <View testID={testID} pointerEvents="none" style={[StyleSheet.absoluteFillObject, style]} />;
    }
    const bt = edgeWidth?.top ?? Math.max(8, Math.round(slice.top / 2));
    const br = edgeWidth?.right ?? Math.max(8, Math.round(slice.right / 2));
    const bb = edgeWidth?.bottom ?? Math.max(8, Math.round(slice.bottom / 2));
    const bl = edgeWidth?.left ?? Math.max(8, Math.round(slice.left / 2));
    const safeUri = uri.replace(/"/g, '%22').replace(/\n|\r/g, '');
    const webStyle = {
      borderStyle: 'solid',
      borderColor: 'transparent',
      borderTopWidth: 1,
      borderRightWidth: 1,
      borderBottomWidth: 1,
      borderLeftWidth: 1,
      borderImageSource: `url("${safeUri}")`,
      borderImageSlice: `${slice.top} ${slice.right} ${slice.bottom} ${slice.left} fill`,
      borderImageWidth: `${bt}px ${br}px ${bb}px ${bl}px`,
      borderImageRepeat: 'stretch',
    } as unknown as ViewStyle;

    return (
      <View
        testID={testID}
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, webStyle, style]}
      />
    );
  }

  return (
    <Image
      testID={testID}
      source={source}
      capInsets={Platform.OS === 'ios' ? slice : undefined}
      resizeMode="stretch"
      accessibilityIgnoresInvertColors
      style={[StyleSheet.absoluteFillObject, styles.nativeImg, style as never]}
    />
  );
});

const styles = StyleSheet.create({
  nativeImg: {
    width: '100%',
    height: '100%',
  },
});

export default NineSlicePlate;
