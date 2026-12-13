import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { PaperTextureLayer } from '@/utils/paperTextures';

export type CardstockTone = 'light' | 'dark';

export interface CardstockRimProps { tone?: CardstockTone; borderRadius?: number; testID?: string; }

export const CardstockRim: React.FC<CardstockRimProps> = ({ tone = 'light', borderRadius = RADIUS.module, testID = 'cardstock-rim' }) => {
  const insetRadius = Math.max(0, borderRadius - 1);
  return (
    <View pointerEvents="none" testID={testID} style={[styles.topRim, {
      backgroundColor: tone === 'dark' ? PAPER_RIM.dark : PAPER_RIM.light,
      borderTopLeftRadius: insetRadius, borderTopRightRadius: insetRadius,
    }]} />
  );
};

export interface CardstockSurfaceProps {
  children: React.ReactNode; tone?: CardstockTone; borderRadius?: number; tilt?: boolean;
  maxDeg?: number; liftPx?: number; disabled?: boolean; textured?: boolean; stitched?: boolean;
  stitchColor?: string; elevation?: 'none' | 'sm' | 'md' | 'lg'; style?: StyleProp<ViewStyle>; testID?: string;
}

const ELEVATION_STYLES = { none: undefined, sm: PAPER_SHADOW.sm, md: PAPER_SHADOW.md, lg: PAPER_SHADOW.lg } as const;

export const CardstockSurface: React.FC<CardstockSurfaceProps> = ({
  children, tone = 'light', borderRadius = RADIUS.module, tilt = false, maxDeg = 3.5, liftPx = 2,
  disabled = false, textured = true, stitched = false, stitchColor, elevation = 'none', style, testID,
}) => {
  const pointerTilt = usePointerTilt({ maxDeg, liftPx, disabled: disabled || !tilt });
  const sheenStyle = useAnimatedStyle(() => {
    if (!pointerTilt.enabled) return { opacity: 0 };
    const hoverRatio = Math.min(1, Math.abs(pointerTilt.lift.value) / Math.max(0.5, liftPx));
    return {
      opacity: hoverRatio * (tone === 'dark' ? 0.14 : 0.24),
      transform: [{ translateX: pointerTilt.sheenX.value * 28 }, { rotate: '14deg' }],
    };
  });

  const dark = tone === 'dark';
  const rimColor = dark ? PAPER_RIM.dark : PAPER_RIM.light;
  const insetRadius = Math.max(0, borderRadius - 1);

  return (
    <Animated.View testID={testID} {...(pointerTilt.pointerHandlers as Record<string, unknown>)}
      style={[styles.surface, ELEVATION_STYLES[elevation], { borderRadius }, style, pointerTilt.enabled ? pointerTilt.tiltStyle : undefined]}>
      {textured && (
        <PaperTextureLayer tone={dark ? 'walnut' : 'cream'} opacity={dark ? 0.3 : 0.42}
          blendMode={dark ? 'soft-light' : 'multiply'} borderRadius={borderRadius} />
      )}
      <CardstockRim tone={tone} borderRadius={borderRadius} testID={testID ? `${testID}-rim` : 'cardstock-rim'} />
      <View pointerEvents="none" style={[styles.leftCatchlight, {
        backgroundColor: dark ? 'rgba(255, 253, 245, 0.09)' : 'rgba(255, 253, 245, 0.56)',
        borderTopLeftRadius: insetRadius, borderBottomLeftRadius: insetRadius,
      }]} />
      {stitched && (
        <View pointerEvents="none" style={[styles.stitchOverlay, {
          borderRadius: concentricRadius(borderRadius, 4, 4),
          borderColor: stitchColor ?? (dark ? PAPER.stitchLight : PAPER.stitchDark),
        }]} />
      )}
      {pointerTilt.enabled && (
        <Animated.View pointerEvents="none" testID={testID ? `${testID}-sheen` : 'cardstock-sheen'}
          style={[styles.sheenBand, { backgroundColor: rimColor }, sheenStyle]} />
      )}
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  surface: { position: 'relative', overflow: 'hidden' },
  topRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, zIndex: 20 },
  leftCatchlight: { position: 'absolute', top: 1, bottom: 1, left: 0, width: 1, zIndex: 19 },
  stitchOverlay: { position: 'absolute', top: 4, right: 4, bottom: 4, left: 4, borderWidth: 1.25, borderStyle: 'dashed', zIndex: 18 },
  sheenBand: { position: 'absolute', top: '-25%', bottom: '-25%', left: '36%', width: '28%', zIndex: 19 },
});

export default CardstockSurface;
