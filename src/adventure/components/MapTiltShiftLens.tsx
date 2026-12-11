/**
 * Static miniature-diorama Tilt-Shift optical lens for AdventureMap (`pointerEvents="none"`).
 *
 * Keeps the central horizontal band around the focused battle stage razor-sharp while softly
 * blurring only the top distant hills and bottom foreground edge into shallow depth-of-field
 * bokeh. Uses just two compact static edge strips (top & bottom, zero animations, zero JS
 * frame loops) paired with a cross-platform subtle optical depth wash for native iOS/Android.
 */
import React, { memo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_GRADIENT =
  isSvgEl(Svg) && isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Rect) && isSvgEl(Stop);

const WEB_TOP_BOKEH: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(5px) saturate(1.05)',
        WebkitBackdropFilter: 'blur(5px) saturate(1.05)',
        maskImage:
          'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 34%, rgba(0,0,0,0.48) 64%, rgba(0,0,0,0) 100%)',
        WebkitMaskImage:
          'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 34%, rgba(0,0,0,0.48) 64%, rgba(0,0,0,0) 100%)',
      } as unknown as ViewStyle)
    : undefined;

const WEB_BOT_BOKEH: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(5px) saturate(1.05)',
        WebkitBackdropFilter: 'blur(5px) saturate(1.05)',
        maskImage:
          'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 34%, rgba(0,0,0,0.48) 64%, rgba(0,0,0,0) 100%)',
        WebkitMaskImage:
          'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 34%, rgba(0,0,0,0.48) 64%, rgba(0,0,0,0) 100%)',
      } as unknown as ViewStyle)
    : undefined;

export interface MapTiltShiftLensProps {
  /** Tighter vertical bokeh bands on short landscape viewports so the focused stage stays unblurred. */
  compact?: boolean;
}

export const MapTiltShiftLens: React.FC<MapTiltShiftLensProps> = memo(function MapTiltShiftLens({
  compact = false,
}) {
  const topPct = compact ? '22%' : '31%';
  const botPct = compact ? '20%' : '28%';

  return (
    <View testID="map-tilt-shift-overlay" pointerEvents="none" style={styles.root}>
      {Platform.OS === 'web' && (
        <>
          <View pointerEvents="none" style={[styles.bandTop, { height: topPct }, WEB_TOP_BOKEH]} />
          <View pointerEvents="none" style={[styles.bandBottom, { height: botPct }, WEB_BOT_BOKEH]} />
        </>
      )}
      {HAS_SVG_GRADIENT && (
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <LinearGradient id="map-ts-top" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FAF5E6" stopOpacity={Platform.OS === 'web' ? 0.14 : 0.36} />
              <Stop offset="0.55" stopColor="#F5EEDB" stopOpacity={Platform.OS === 'web' ? 0.05 : 0.14} />
              <Stop offset="1" stopColor="#F5EEDB" stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id="map-ts-bot" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor="#263618" stopOpacity={Platform.OS === 'web' ? 0.16 : 0.28} />
              <Stop offset="0.52" stopColor="#263618" stopOpacity={Platform.OS === 'web' ? 0.05 : 0.1} />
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
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 6,
    overflow: 'hidden',
  },
  bandTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  bandBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
});

export default MapTiltShiftLens;
