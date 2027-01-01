import React, { memo, useCallback, useState } from 'react';
import { Image, Platform, StyleSheet, View, type ImageSourcePropType, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { resolvePaperTextureUri } from '@/utils/paperTextures';

export interface NineSliceInsets { top: number; right: number; bottom: number; left: number }
export interface NineSlicePreset { slice: NineSliceInsets; edgeWidth: NineSliceInsets }

export const ns = (
  top: number, right: number, bottom: number, left: number,
  et: number, er: number, eb: number, el: number
): NineSlicePreset => ({ slice: { top, right, bottom, left }, edgeWidth: { top: et, right: er, bottom: eb, left: el } });

export interface NineSlicePlateProps {
  source: ImageSourcePropType;
  slice: NineSliceInsets;
  edgeWidth?: Partial<NineSliceInsets>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const WEB_SLICE_STYLE_CACHE = new Map<string, ViewStyle>();

function getCachedNineSliceWebStyle(uri: string, s: NineSliceInsets, bt: number, br: number, bb: number, bl: number): ViewStyle {
  const key = `${uri}|${s.top},${s.right},${s.bottom},${s.left}|${bt},${br},${bb},${bl}`;
  let cached = WEB_SLICE_STYLE_CACHE.get(key);
  if (!cached) {
    cached = {
      borderStyle: 'solid', borderColor: 'transparent',
      borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1,
      borderImageSource: `url("${uri.replace(/"/g, '%22').replace(/\n|\r/g, '')}")`,
      borderImageSlice: `${s.top} ${s.right} ${s.bottom} ${s.left} fill`,
      borderImageWidth: `${bt}px ${br}px ${bb}px ${bl}px`,
      borderImageRepeat: 'stretch', contain: 'layout style paint',
    } as unknown as ViewStyle;
    if (WEB_SLICE_STYLE_CACHE.size < 256) WEB_SLICE_STYLE_CACHE.set(key, cached);
  }
  return cached;
}

/**
 * Compute pixel-to-point density factor `k` for bundled `@1x` NB3 plates on native iOS.
 * UIKit `capInsets` operate in logical points on `@1x` images, so unscaled pixel `slice`
 * values (typically ~2.5× larger than `edgeWidth`) would exceed small buttons/HP bars.
 * Rendering the image at `(w * k, h * k)` scaled down by `1 / k` preserves crisp corners
 * at exact `edgeWidth` point dimensions without duplicating assets.
 */
function resolveIosSliceScale(slice: NineSliceInsets, edgeWidth?: Partial<NineSliceInsets>): number {
  const ratios: number[] = [];
  if (edgeWidth?.top && edgeWidth.top > 0 && slice.top > 0) ratios.push(slice.top / edgeWidth.top);
  if (edgeWidth?.right && edgeWidth.right > 0 && slice.right > 0) ratios.push(slice.right / edgeWidth.right);
  if (edgeWidth?.bottom && edgeWidth.bottom > 0 && slice.bottom > 0) ratios.push(slice.bottom / edgeWidth.bottom);
  if (edgeWidth?.left && edgeWidth.left > 0 && slice.left > 0) ratios.push(slice.left / edgeWidth.left);
  if (ratios.length === 0) return 2;
  const avg = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  return Math.max(1, Math.min(4, avg));
}

export const NineSlicePlate: React.FC<NineSlicePlateProps> = memo(function NineSlicePlate({
  source, slice, edgeWidth, style, testID,
}) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setBox((prev) => (prev && Math.abs(prev.w - width) < 0.5 && Math.abs(prev.h - height) < 0.5 ? prev : { w: width, h: height }));
    }
  }, []);

  if (Platform.OS === 'web') {
    const uri = resolvePaperTextureUri(source);
    if (!uri) return <View testID={testID} pointerEvents="none" style={[StyleSheet.absoluteFillObject, style]} />;
    const half = (n: number) => Math.max(8, Math.round(n / 2));
    const webStyle = getCachedNineSliceWebStyle(
      uri, slice,
      edgeWidth?.top ?? half(slice.top), edgeWidth?.right ?? half(slice.right),
      edgeWidth?.bottom ?? half(slice.bottom), edgeWidth?.left ?? half(slice.left)
    );
    return <View testID={testID} pointerEvents="none" style={[StyleSheet.absoluteFillObject, webStyle, style]} />;
  }

  if (Platform.OS === 'ios') {
    const k = resolveIosSliceScale(slice, edgeWidth);
    const scaled = box && k > 1.05;
    const minH = slice.top + slice.bottom + 2;
    const minW = slice.left + slice.right + 2;
    const effK = scaled ? Math.max(k, minW / box.w, minH / box.h) : k;
    return (
      <View
        testID={testID}
        pointerEvents="none"
        onLayout={handleLayout}
        style={[StyleSheet.absoluteFillObject, styles.nativeHost, style]}
      >
        {scaled ? (
          <Image
            source={source}
            capInsets={slice}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={{
              width: box.w * effK,
              height: box.h * effK,
              transform: [{ scale: 1 / effK }],
            }}
          />
        ) : (
          <Image
            source={source}
            capInsets={slice}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.nativeImg}
          />
        )}
      </View>
    );
  }

  return (
    <View testID={testID} pointerEvents="none" style={[StyleSheet.absoluteFillObject, styles.nativeHost, style]}>
      <Image
        source={source}
        resizeMode="stretch"
        accessibilityIgnoresInvertColors
        style={styles.nativeImg}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  nativeHost: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  nativeImg: { width: '100%', height: '100%' },
});
export default NineSlicePlate;
