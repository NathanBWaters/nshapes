import React, { memo } from 'react';
import { Image, Platform, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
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

export const NineSlicePlate: React.FC<NineSlicePlateProps> = memo(function NineSlicePlate({
  source, slice, edgeWidth, style, testID,
}) {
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
  return (
    <Image
      testID={testID} source={source} capInsets={Platform.OS === 'ios' ? slice : undefined}
      resizeMode="stretch" accessibilityIgnoresInvertColors
      style={[StyleSheet.absoluteFillObject, styles.nativeImg, style as never]}
    />
  );
});

const styles = StyleSheet.create({ nativeImg: { width: '100%', height: '100%' } });
export default NineSlicePlate;
