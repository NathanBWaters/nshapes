/**
 * Layered Nano Banana 3 Cut-Paper Biome Scenery for AdventureMap.
 *
 * Renders genuine Nano Banana 3 (`gemini-nano-banana-3`) multi-layer papercraft
 * dioramas across ALL 5 campaign worlds:
 *   - World 1 Sunny Meadow (`meadow`): shipped continuous rolling hills +
 *     registered left/right foreground props (`NB3_ASSETS`)
 *   - World 2 Whispering Woods (`woods`), World 3 Ember Canyon (`canyon`),
 *     World 4 Frozen Peaks (`peaks`), World 5 Starfall Summit (`summit`):
 *     seamless vertically-feathered 9:16 rolling cut-paper hills + registered
 *     left/right RGBA foreground props (`NB3_ENV_ASSETS`) keeping the center
 *     S-curve valley completely clear for pedestals and roads.
 *
 * Gentle GPU-only foliage breeze sway (`translateX` only) is strictly gated on
 * `isLive && useAppActive() && !useReducedMotion()` with `cancelAnimation` cleanup.
 * Every `<Image>` declares explicit `width: '100%', height: '100%'` inside a
 * proportion-matched container (zero horizontal cover-cropping on RN Web).
 */
import React, { memo, useEffect } from 'react';
import { Image, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE } from '@/utils/motion';
import { NB3_ASSETS, NB3_METRICS } from '@/components/papercraft/nb3Assets';
import { NB3_BIOME_MAP_LAYERS, NB3_ENV_METRICS } from '@/components/papercraft/nb3EnvAssets';
import type { BiomeDef, BiomeId } from '../types';

export interface BiomeSceneryProps {
  biome: BiomeDef;
  width: number;
  height: number;
  /** False when AdventureMap is covered or inactive so gentle foliage sway pauses immediately. */
  isLive?: boolean;
}

const TOP_FEATHERED_MASK: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({
        maskImage: 'linear-gradient(to bottom, transparent 0%, black 7%, black 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 7%, black 100%)',
      } as unknown as ViewStyle)
    : undefined;

/**
 * Shared GPU-only counter-phase foliage breeze sway hook for left/right foreground
 * papercraft overlays. Strictly gated on `isLive && useAppActive() && !useReducedMotion()`.
 */
function useFoliageBreeze(isLive: boolean) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = isLive && appActive && !reducedMotion;

  const breezeLeft = useSharedValue(0);
  const breezeRight = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      cancelAnimation(breezeLeft);
      cancelAnimation(breezeRight);
      breezeLeft.value = 0;
      breezeRight.value = 0;
      return;
    }
    breezeLeft.value = -1;
    breezeRight.value = 1;
    breezeLeft.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 3700, easing: EASE.drift }),
        withTiming(-1, { duration: 3700, easing: EASE.drift })
      ),
      -1
    );
    breezeRight.value = withRepeat(
      withSequence(
        withTiming(-1, { duration: 4300, easing: EASE.drift }),
        withTiming(1, { duration: 4300, easing: EASE.drift })
      ),
      -1
    );
    return () => {
      cancelAnimation(breezeLeft);
      cancelAnimation(breezeRight);
    };
  }, [running, breezeLeft, breezeRight]);

  const leftSwayStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: breezeLeft.value * 1.4 }],
  }));

  const rightSwayStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: breezeRight.value * 1.4 }],
  }));

  return { leftSwayStyle, rightSwayStyle };
}

/**
 * Nano Banana 3 Layered World 1 Sunny Meadow Diorama (`11-adventure-map`).
 *
 * Stacks the full-width seamless rolling paper hills (`map-meadow-full-bg.webp`, zero
 * horizontal cropping so no signpost or wildflower is ever clipped) with registered
 * left/right foreground foliage overlays (`map-meadow-fg-left/right.webp`) anchored
 * cleanly to Stages 1–5.
 */
const SunnyMeadowNb3Scenery: React.FC<{
  width: number;
  height: number;
  isLive: boolean;
}> = memo(function SunnyMeadowNb3Scenery({ width, height, isLive }) {
  const { leftSwayStyle, rightSwayStyle } = useFoliageBreeze(isLive);

  const fullBgH = Math.round(width / NB3_METRICS.meadowFullBgAspect);
  const fgH = Math.round(width / NB3_METRICS.meadowFgAspect);
  // Stages 1-1..1-5 start above the Sunny Meadow entrance banner (`BOTTOM_PAD 60 + BANNER 136 = 196px`),
  // so anchoring the 11-adventure-map frame at `bottom = 200px` aligns Stage 1-1..1-5 1:1 with the
  // crooked signpost (Stage 3–4), hero daisy bush (Stage 2–3), lower-left bush (Stage 1), and right wildflowers!
  const heroFrameBottom = height >= fullBgH + 140 ? 200 : 0;
  const topRemaining = Math.max(0, height - (heroFrameBottom + fullBgH));

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, dioramaStyles.root, { backgroundColor: '#9CBC68' }]}
      testID="biome-scenery-meadow"
    >
      {/* Seamless horizontally-mirrored upper meadow continuation for Stages 1-8..1-10 */}
      {topRemaining > 0 && (
        <View
          pointerEvents="none"
          style={[
            dioramaStyles.layerBase,
            {
              width,
              height: fullBgH,
              bottom: heroFrameBottom + fullBgH - 56,
              transform: [{ scaleX: -1 }],
            },
          ]}
        >
          <Image
            source={NB3_ASSETS.mapMeadowFullBg}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={dioramaStyles.imgFill}
          />
        </View>
      )}

      {/* Seamless mirrored meadow grass cushion beneath the Sunny Meadow entrance banner */}
      {heroFrameBottom > 0 && (
        <View
          pointerEvents="none"
          style={[
            dioramaStyles.layerBase,
            {
              width,
              height: fullBgH,
              bottom: heroFrameBottom - fullBgH + 36,
              transform: [{ scaleY: -1 }, { scaleX: -1 }],
            },
          ]}
        >
          <Image
            source={NB3_ASSETS.mapMeadowFullBg}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={dioramaStyles.imgFill}
          />
        </View>
      )}

      {/* Primary continuous World 1 Sunny Meadow rolling cut-paper hills (100% full width, zero crop!) */}
      <View
        pointerEvents="none"
        style={[
          dioramaStyles.layerBase,
          {
            width,
            height: fullBgH,
            bottom: heroFrameBottom,
          },
          topRemaining > 0 ? TOP_FEATHERED_MASK : undefined,
        ]}
      >
        <Image
          source={NB3_ASSETS.mapMeadowFullBg}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={dioramaStyles.imgFill}
        />
      </View>

      {/* Registered Left Foreground Props: crooked wooden signpost, hero daisy bush, scalloped bushes */}
      <Animated.View
        pointerEvents="none"
        style={[
          dioramaStyles.fgLayer,
          { width, height: fgH, bottom: heroFrameBottom },
          leftSwayStyle,
        ]}
      >
        <Image
          source={NB3_ASSETS.mapMeadowFgLeft}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={dioramaStyles.imgFill}
        />
      </Animated.View>

      {/* Registered Right Foreground Props: scalloped bushes, white daisies & coral wildflowers */}
      <Animated.View
        pointerEvents="none"
        style={[
          dioramaStyles.fgLayer,
          { width, height: fgH, bottom: heroFrameBottom },
          rightSwayStyle,
        ]}
      >
        <Image
          source={NB3_ASSETS.mapMeadowFgRight}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={dioramaStyles.imgFill}
        />
      </Animated.View>
    </View>
  );
});

/**
 * Nano Banana 3 Layered World 2–5 Biome Diorama (`woods`, `canyon`, `peaks`, `summit`).
 *
 * Vertically tiles the full-width 9:16 rolling cut-paper terrain with alternating horizontal
 * mirroring and soft top-edge feathering so any biome band height renders as one seamless
 * hand-crafted valley with zero horizontal cropping. Stacks registered left/right RGBA
 * foreground prop layers along the outer hillside margins so pedestals sit completely clear.
 */
const WorldNb3Scenery: React.FC<{
  biomeId: Exclude<BiomeId, 'meadow'>;
  width: number;
  height: number;
  isLive: boolean;
}> = memo(function WorldNb3Scenery({ biomeId, width, height, isLive }) {
  const { leftSwayStyle, rightSwayStyle } = useFoliageBreeze(isLive);
  const bundle = NB3_BIOME_MAP_LAYERS[biomeId];

  const tileH = Math.round(width / NB3_ENV_METRICS.mapTileAspect);
  const overlapPx = 56;
  const stride = Math.max(120, tileH - overlapPx);
  const tileCount = Math.min(6, Math.max(1, Math.ceil(Math.max(1, height - overlapPx) / stride)));
  // Render top-down so each lower tile's top edge feathers softly into the tile directly above it
  const bgIndices = Array.from({ length: tileCount }, (_, i) => tileCount - 1 - i);

  // Anchor primary foreground props neatly above the centered biome entrance plaque on full maps
  const fgBaseBottom = height >= tileH + 100 ? 104 : 0;
  const showUpperFg = height > fgBaseBottom + tileH + 120;
  const upperFgBottom = fgBaseBottom + tileH - 36;

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, dioramaStyles.root, { backgroundColor: bundle.baseColor }]}
      testID={`biome-scenery-${biomeId}`}
    >
      {/* Seamless vertically-feathered rolling cut-paper terrain tiles (100% full width, zero crop!) */}
      {bgIndices.map(idx => {
        const bottom = idx * stride;
        const mirrored = idx % 2 === 1;
        const featherTop = idx < tileCount - 1;
        return (
          <View
            key={`bg-${idx}`}
            pointerEvents="none"
            style={[
              dioramaStyles.layerBase,
              {
                width,
                height: tileH,
                bottom,
              },
              featherTop ? TOP_FEATHERED_MASK : undefined,
            ]}
          >
            <Image
              source={bundle.bg}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
              style={[dioramaStyles.imgFill, mirrored ? dioramaStyles.mirrored : undefined]}
            />
          </View>
        );
      })}

      {/* Primary Registered Left Foreground Props */}
      <Animated.View
        pointerEvents="none"
        style={[
          dioramaStyles.fgLayer,
          { width, height: tileH, bottom: fgBaseBottom },
          leftSwayStyle,
        ]}
      >
        <Image
          source={bundle.fgLeft}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={dioramaStyles.imgFill}
        />
      </Animated.View>

      {/* Primary Registered Right Foreground Props */}
      <Animated.View
        pointerEvents="none"
        style={[
          dioramaStyles.fgLayer,
          { width, height: tileH, bottom: fgBaseBottom },
          rightSwayStyle,
        ]}
      >
        <Image
          source={bundle.fgRight}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={dioramaStyles.imgFill}
        />
      </Animated.View>

      {/* Mirrored Upper Foreground Props for tall 10–11 stage worlds (Woods, Canyon, Peaks) */}
      {showUpperFg && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              dioramaStyles.fgLayer,
              { width, height: tileH, bottom: upperFgBottom },
              rightSwayStyle,
            ]}
          >
            <Image
              source={bundle.fgLeft}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
              style={[dioramaStyles.imgFill, dioramaStyles.mirrored]}
            />
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[
              dioramaStyles.fgLayer,
              { width, height: tileH, bottom: upperFgBottom },
              leftSwayStyle,
            ]}
          >
            <Image
              source={bundle.fgRight}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
              style={[dioramaStyles.imgFill, dioramaStyles.mirrored]}
            />
          </Animated.View>
        </>
      )}
    </View>
  );
});

const dioramaStyles = StyleSheet.create({
  root: {
    overflow: 'hidden',
  },
  layerBase: {
    position: 'absolute',
    left: 0,
  },
  fgLayer: {
    position: 'absolute',
    left: 0,
    zIndex: 2,
  },
  imgFill: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  mirrored: {
    transform: [{ scaleX: -1 }],
  },
});

/**
 * Layered Nano Banana 3 cut-paper stitched-hill biome diorama backdrop for one region
 * of the Adventure Map across all 5 campaign worlds.
 */
export const BiomeScenery: React.FC<BiomeSceneryProps> = memo(function BiomeScenery({
  biome,
  width,
  height,
  isLive = true,
}) {
  const safeW = Math.max(120, Math.round(width));
  const safeH = Math.max(120, Math.round(height));

  if (biome.id === 'meadow') {
    return <SunnyMeadowNb3Scenery width={safeW} height={safeH} isLive={isLive} />;
  }
  return <WorldNb3Scenery biomeId={biome.id} width={safeW} height={safeH} isLive={isLive} />;
});

export default BiomeScenery;
