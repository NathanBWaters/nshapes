import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { PAPER_RIM, RADIUS } from '@/utils/colors';

export type CardstockTone = 'light' | 'dark';

export interface CardstockRimProps {
  /** Warm catchlight contrast tone for light (ivory/yellow/mist) vs dark (walnut/onyx/teal) surfaces. */
  tone?: CardstockTone;
  /** Parent corner radius so the 1px top catchlight follows the curved edge cleanly. */
  borderRadius?: number;
  testID?: string;
}

/**
 * Crisp 1px top-edge papercraft catchlight (`pointerEvents="none"`).
 * Use standalone inside Pressables or via `CardstockSurface`.
 */
export const CardstockRim: React.FC<CardstockRimProps> = ({
  tone = 'light',
  borderRadius = RADIUS.module,
  testID = 'cardstock-rim',
}) => {
  const insetRadius = Math.max(0, borderRadius - 1);
  return (
    <View
      pointerEvents="none"
      testID={testID}
      style={[
        styles.topRim,
        {
          backgroundColor: tone === 'dark' ? PAPER_RIM.dark : PAPER_RIM.light,
          borderTopLeftRadius: insetRadius,
          borderTopRightRadius: insetRadius,
        },
      ]}
    />
  );
};

export interface CardstockSurfaceProps {
  children: React.ReactNode;
  /** Light cardstock vs dark walnut/onyx surface catchlight tone. */
  tone?: CardstockTone;
  /** Outer surface corner radius (defaults to `RADIUS.module`). */
  borderRadius?: number;
  /** Enable subtle web fine-pointer micro-tilt + sheen band. */
  tilt?: boolean;
  /** Max tilt angle in degrees when `tilt` is true. */
  maxDeg?: number;
  /** Vertical hover lift in pixels when `tilt` is true. */
  liftPx?: number;
  /** Disable tilt interaction while keeping the 1px papercraft rim. */
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Tactile papercraft surface wrapper rendering a `pointerEvents="none"` 1px top-edge
 * warm cardstock catchlight (`PAPER_RIM`) plus optional `usePointerTilt` & sheen band
 * on web fine-pointer devices.
 */
export const CardstockSurface: React.FC<CardstockSurfaceProps> = ({
  children,
  tone = 'light',
  borderRadius = RADIUS.module,
  tilt = false,
  maxDeg = 3.5,
  liftPx = 2,
  disabled = false,
  style,
  testID,
}) => {
  const pointerTilt = usePointerTilt({
    maxDeg,
    liftPx,
    disabled: disabled || !tilt,
  });

  const sheenStyle = useAnimatedStyle(() => {
    if (!pointerTilt.enabled) {
      return { opacity: 0 };
    }
    const hoverRatio = Math.min(1, Math.abs(pointerTilt.lift.value) / Math.max(0.5, liftPx));
    return {
      opacity: hoverRatio * (tone === 'dark' ? 0.14 : 0.24),
      transform: [
        { translateX: pointerTilt.sheenX.value * 28 },
        { rotate: '14deg' },
      ],
    };
  });

  const pointerProps = pointerTilt.pointerHandlers as Record<string, unknown>;

  return (
    <Animated.View
      testID={testID}
      {...pointerProps}
      style={[
        styles.surface,
        { borderRadius },
        style,
        pointerTilt.enabled ? pointerTilt.tiltStyle : undefined,
      ]}
    >
      <CardstockRim
        tone={tone}
        borderRadius={borderRadius}
        testID={testID ? `${testID}-rim` : 'cardstock-rim'}
      />
      {pointerTilt.enabled && (
        <Animated.View
          pointerEvents="none"
          testID={testID ? `${testID}-sheen` : 'cardstock-sheen'}
          style={[
            styles.sheenBand,
            { backgroundColor: tone === 'dark' ? PAPER_RIM.dark : PAPER_RIM.light },
            sheenStyle,
          ]}
        />
      )}
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  surface: {
    position: 'relative',
    overflow: 'hidden',
  },
  topRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    zIndex: 20,
  },
  sheenBand: {
    position: 'absolute',
    top: '-25%',
    bottom: '-25%',
    left: '36%',
    width: '28%',
    zIndex: 19,
  },
});

export default CardstockSurface;
