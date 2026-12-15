/**
 * Static miniature-diorama atmospheric depth framing for AdventureMap (`pointerEvents="none"`).
 *
 * Uses a single zero-readback SVG atmospheric gradient veil across Web and Native
 * (warm sunlit horizon top haze + deep mossy foreground bottom vignette) instead of
 * live CSS `backdropFilter` blur passes that trigger full-viewport WebKit GPU readbacks.
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const isSvgEl = (c: unknown): boolean =>
  typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);

const HAS_SVG_GRADIENT = [Svg, Defs, LinearGradient, Rect, Stop].every(isSvgEl);

export interface MapTiltShiftLensProps {
  compact?: boolean;
}

export const MapTiltShiftLens: React.FC<MapTiltShiftLensProps> = memo(function MapTiltShiftLens({ compact = false }) {
  return (
    <View testID="map-tilt-shift-overlay" pointerEvents="none" style={styles.root}>
      {HAS_SVG_GRADIENT && (
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="map-ts-top" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FAF5E6" stopOpacity={0.38} />
              <Stop offset="0.38" stopColor="#F5EEDB" stopOpacity={0.18} />
              <Stop offset="0.72" stopColor="#F5EEDB" stopOpacity={0.05} />
              <Stop offset="1" stopColor="#F5EEDB" stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id="map-ts-bot" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor="#263618" stopOpacity={0.30} />
              <Stop offset="0.38" stopColor="#263618" stopOpacity={0.14} />
              <Stop offset="0.72" stopColor="#263618" stopOpacity={0.04} />
              <Stop offset="1" stopColor="#263618" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={100} height={compact ? 22 : 28} fill="url(#map-ts-top)" />
          <Rect x={0} y={compact ? 79 : 74} width={100} height={compact ? 21 : 26} fill="url(#map-ts-bot)" />
        </Svg>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 6, overflow: 'hidden' },
});

export default MapTiltShiftLens;
