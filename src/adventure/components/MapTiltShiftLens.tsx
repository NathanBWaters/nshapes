/**
 * Static miniature-diorama Tilt-Shift optical lens for AdventureMap (`pointerEvents="none"`).
 */
import React, { memo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const isSvgEl = (c: unknown): boolean =>
  typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);

const HAS_SVG_GRADIENT = [Svg, Defs, LinearGradient, Rect, Stop].every(isSvgEl);

const makeWebBokeh = (dir: 'to bottom' | 'to top'): ViewStyle | undefined => {
  if (Platform.OS !== 'web') return undefined;
  const mask = `linear-gradient(${dir}, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 34%, rgba(0,0,0,0.48) 64%, rgba(0,0,0,0) 100%)`;
  return { backdropFilter: 'blur(5px) saturate(1.05)', WebkitBackdropFilter: 'blur(5px) saturate(1.05)', maskImage: mask, WebkitMaskImage: mask } as unknown as ViewStyle;
};

const WEB_TOP_BOKEH = makeWebBokeh('to bottom');
const WEB_BOT_BOKEH = makeWebBokeh('to top');

export interface MapTiltShiftLensProps {
  compact?: boolean;
}

export const MapTiltShiftLens: React.FC<MapTiltShiftLensProps> = memo(function MapTiltShiftLens({ compact = false }) {
  const isWeb = Platform.OS === 'web';
  return (
    <View testID="map-tilt-shift-overlay" pointerEvents="none" style={styles.root}>
      {isWeb && (
        <>
          <View pointerEvents="none" style={[styles.band, { top: 0, height: compact ? '22%' : '31%' }, WEB_TOP_BOKEH]} />
          <View pointerEvents="none" style={[styles.band, { bottom: 0, height: compact ? '20%' : '28%' }, WEB_BOT_BOKEH]} />
        </>
      )}
      {HAS_SVG_GRADIENT && (
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="map-ts-top" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FAF5E6" stopOpacity={isWeb ? 0.14 : 0.36} />
              <Stop offset="0.55" stopColor="#F5EEDB" stopOpacity={isWeb ? 0.05 : 0.14} />
              <Stop offset="1" stopColor="#F5EEDB" stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id="map-ts-bot" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor="#263618" stopOpacity={isWeb ? 0.16 : 0.28} />
              <Stop offset="0.52" stopColor="#263618" stopOpacity={isWeb ? 0.05 : 0.1} />
              <Stop offset="1" stopColor="#263618" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={100} height={compact ? 20 : 25} fill="url(#map-ts-top)" />
          <Rect x={0} y={compact ? 81 : 76} width={100} height={compact ? 19 : 24} fill="url(#map-ts-bot)" />
        </Svg>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 6, overflow: 'hidden' },
  band: { position: 'absolute', left: 0, right: 0 },
});

export default MapTiltShiftLens;
