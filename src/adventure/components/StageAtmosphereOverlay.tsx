/**
 * Unified Battle-Stage Atmospheric Light Veil & 6fps Boiling Cold-Press Paper Grain (Way 4).
 *
 * Mount strictly ABOVE both hero and alien standee (and BELOW speech bubbles, damage popups,
 * and floating HUD) so hero, alien standee, and cut-paper diorama share ONE physical air volume
 * and synchronized paper-tooth grain.
 *
 * Battery & motion compliance:
 * - Zero `useGuardedFrameCallback` / zero `setInterval` / zero `willChange` / zero CSS `mixBlendMode: 'multiply'`.
 * - Single GPU-composited `withRepeat(withTiming(4, ...), -1)` gated on `isLive && appActive && !reducedMotion`
 *   with `cancelAnimation(...)` cleanup, stepping `translateX`/`translateY` across 4 non-repeating offsets at 6fps.
 * - Uses `<PaperTextureLayer tone="cream" blendMode="multiply" />` which swaps in the pre-baked translucent
 *   `paper-cream-grain.webp` on Web (`mix-blend-mode: normal`) and tiled paper texture with safe alpha on Native.
 */
import React, { memo, useEffect, useId } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg';
import type { BiomeId } from '@/adventure/types';
import { PaperTextureLayer } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { BIOME_LIGHTING } from '@/theme/storybookArtTokens';

export interface StageAtmosphereOverlayProps {
  biomeId: BiomeId;
  compact?: boolean;
  isLive?: boolean;
  testID?: string;
}

const isRenderable = (c: unknown): boolean =>
  typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);

const A11Y_HIDDEN = {
  pointerEvents: 'none' as const,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants' as const,
};

/** 4 non-repeating prime-like tile offsets stepped at 6fps (4 steps / 667ms) for organic paper boil. */
const BOIL_OFFSETS_X = [0, -19, -37, -11] as const;
const BOIL_OFFSETS_Y = [0, -13, -7, -29] as const;
const BOIL_CYCLE_MS = 667;

export const StageAtmosphereOverlay: React.FC<StageAtmosphereOverlayProps> = memo(function StageAtmosphereOverlay({
  biomeId,
  compact = false,
  isLive = true,
  testID = 'stage-atmosphere-overlay',
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = isLive && appActive && !reducedMotion;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const boilStep = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(boilStep);
    if (!running) {
      boilStep.value = 0;
      return;
    }
    boilStep.value = 0;
    boilStep.value = withRepeat(withTiming(4, { duration: BOIL_CYCLE_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(boilStep);
  }, [running, boilStep]);

  const grainMotionStyle = useAnimatedStyle(() => {
    const idx = Math.floor(boilStep.value) & 3;
    return {
      transform: [
        { translateX: BOIL_OFFSETS_X[idx] },
        { translateY: BOIL_OFFSETS_Y[idx] },
      ],
    };
  });

  const lighting = BIOME_LIGHTING[biomeId] ?? BIOME_LIGHTING.meadow;
  const gradId = `stageAtmosVeil-${biomeId}-${uid}`;
  const sunOpacity = compact ? +(lighting.sunOpacity * 0.92).toFixed(4) : lighting.sunOpacity;
  const bounceOpacity = compact ? +(lighting.bounceOpacity * 0.92).toFixed(4) : lighting.bounceOpacity;
  // On Web, `PaperTextureLayer` with `blendMode="multiply"` renders pre-baked translucent sepia fiber alpha
  // (`paper-cream-grain.webp` ~0.08 fiber alpha), so scale gently to match native visual tooth without muddying contrast.
  const grainOpacity = Platform.OS === 'web'
    ? Math.min(0.42, +(lighting.paperGrainOpacity * 4.5).toFixed(4))
    : lighting.paperGrainOpacity;
  const canSvg = isRenderable(Svg) && isRenderable(Defs) && isRenderable(LinearGradient) && isRenderable(Stop) && isRenderable(Rect);

  return (
    <View testID={testID} {...A11Y_HIDDEN} style={st.root}>
      {canSvg && (
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 400 100"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <LinearGradient id={gradId} x1="0.06" y1="0" x2="0.88" y2="1">
              <Stop offset="0" stopColor={lighting.sunHex} stopOpacity={String(sunOpacity)} />
              <Stop offset="0.46" stopColor={lighting.ambientHex} stopOpacity="0.015" />
              <Stop offset="0.68" stopColor={lighting.bounceHex} stopOpacity="0" />
              <Stop offset="1" stopColor={lighting.bounceHex} stopOpacity={String(bounceOpacity)} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="100" fill={`url(#${gradId})`} />
        </Svg>
      )}
      <View {...A11Y_HIDDEN} style={st.grainClip}>
        <Animated.View style={[st.grainSheet, grainMotionStyle]}>
          <PaperTextureLayer
            tone="cream"
            opacity={grainOpacity}
            tileSize={compact ? 148 : 196}
            blendMode="multiply"
          />
        </Animated.View>
      </View>
    </View>
  );
});

const st = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    zIndex: 10,
  },
  grainClip: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  grainSheet: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '200%',
    height: '200%',
    minWidth: 160,
    minHeight: 160,
  },
});

export default StageAtmosphereOverlay;
