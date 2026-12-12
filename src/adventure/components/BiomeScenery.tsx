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
 * Strictly <= 3 GPU-composited Reanimated transforms per biome band driven by
 * only 2 shared values (zero extra clock drivers across the 60-node map!):
 *   1. Left foreground foliage breeze sway (`IDLE_LOOP.primePeriodsMs[1]`, `EASE.drift`)
 *   2. Right counter-phase foliage breeze sway (`IDLE_LOOP.primePeriodsMs[3]`, sinusoidal)
 *   3. Calm biome-specific atmospheric life (drifting meadow wisps, Whispering Woods
 *      dappled canopy breeze, Ember Canyon slow warm embers, Frozen Peaks gentle snowfall,
 *      Starfall Summit starlight twinkle)
 *
 * Strictly gated on `isLive && useAppActive() && !useReducedMotion()` with
 * `cancelAnimation` cleanup. Every `<Image>` declares explicit `width: '100%', height: '100%'`.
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
import { Circle, Path, Polygon, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, IDLE_LOOP } from '@/utils/motion';
import { NB3_ASSETS, NB3_METRICS } from '@/components/papercraft/nb3Assets';
import { NB3_BIOME_MAP_LAYERS, NB3_ENV_METRICS } from '@/components/papercraft/nb3EnvAssets';
import type { BiomeDef, BiomeId } from '../types';

export interface BiomeSceneryProps {
  biome: BiomeDef;
  width: number;
  height: number;
  /** False when AdventureMap is covered or inactive so gentle foliage & ambient sway pauses immediately. */
  isLive?: boolean;
}

const TOP_FEATHERED_MASK: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({
        maskImage: 'linear-gradient(to bottom, transparent 0%, black 7%, black 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 7%, black 100%)',
      } as unknown as ViewStyle)
    : undefined;

const mapStarPath = (cx: number, cy: number, r: number): string => {
  const m = r * 0.3;
  return `M ${cx} ${cy - r} Q ${cx + m} ${cy - m} ${cx + r} ${cy} Q ${cx + m} ${cy + m} ${cx} ${cy + r} Q ${cx - m} ${cy + m} ${cx - r} ${cy} Q ${cx - m} ${cy - m} ${cx} ${cy - r} Z`;
};

/** Lightweight static SVG pattern placed inside each biome's 3rd GPU-composited ambient layer (thinned ~25% for calm focal clarity). */
const BiomeMapAtmosphereSvg: React.FC<{ biomeId: BiomeId }> = memo(function BiomeMapAtmosphereSvg({ biomeId }) {
  if (biomeId === 'woods') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
        <Polygon points="0,30 120,0 240,170 90,190" fill="#FFF7D6" fillOpacity={0.11} />
        <Polygon points="150,240 270,210 360,360 220,390" fill="#F9F0C4" fillOpacity={0.1} />
        <Path d="M 64 156 Q 71 150 76 158 Q 69 162 64 156 Z" fill="#C9E39D" fillOpacity={0.65} />
        <Path d="M 294 348 Q 301 342 306 350 Q 299 354 294 348 Z" fill="#E5DA8D" fillOpacity={0.64} />
      </Svg>
    );
  }
  if (biomeId === 'canyon') {
    // S.S. Galaxy Noggin (Alien Spaceship): gentle holographic deck pings & starry window motes
    return (
      <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
        <Path d={mapStarPath(52, 128, 4.4)} fill="#A5F3FC" fillOpacity={0.82} />
        <Circle cx={306} cy={238} r={2.6} fill="#FDE68A" fillOpacity={0.78} />
        <Path d={mapStarPath(64, 356, 4.2)} fill="#67E8F9" fillOpacity={0.78} />
        <Circle cx={294} cy={458} r={2.4} fill="#FCD34D" fillOpacity={0.8} />
      </Svg>
    );
  }
  if (biomeId === 'peaks') {
    // Planet Noggin-9 (Alien Motherworld): floating cosmic crystal sparkles & pastel moon dust
    return (
      <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
        <Path d={mapStarPath(58, 118, 4.8)} fill="#99F6E4" fillOpacity={0.86} />
        <Circle cx={300} cy={226} r={2.8} fill="#F5D0FE" fillOpacity={0.84} />
        <Path d={mapStarPath(72, 344, 4.4)} fill="#E9D5FF" fillOpacity={0.86} />
        <Circle cx={288} cy={462} r={2.6} fill="#A7F3D0" fillOpacity={0.84} />
      </Svg>
    );
  }
  if (biomeId === 'summit') {
    // Overlord's Citadel (Alien Boss Castle): radiant royal starfall sparks & golden confetti glints
    return (
      <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
        <Path d={mapStarPath(54, 108, 5.2)} fill="#FDE68A" fillOpacity={0.9} />
        <Path d={mapStarPath(302, 224, 4.8)} fill="#FBCFE8" fillOpacity={0.86} />
        <Path d={mapStarPath(66, 352, 5)} fill="#FEF08A" fillOpacity={0.88} />
        <Circle cx={308} cy={456} r={2.4} fill="#FFFBEB" fillOpacity={0.86} />
      </Svg>
    );
  }
  // Sunny Meadow gentle drifting dandelion wisps & cloud tuft (thinned ~25%)
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
      <Path
        d="M 28 124 Q 28 112 42 112 Q 50 102 64 108 Q 76 108 80 118 Q 90 118 90 124 Z"
        fill="#FFFDF8"
        fillOpacity={0.44}
      />
      <Circle cx={72} cy={312} r={2.3} fill="#FFFBEB" fillOpacity={0.72} />
      <Circle cx={288} cy={436} r={2.1} fill="#FEF3C7" fillOpacity={0.7} />
    </Svg>
  );
});

/**
 * Shared GPU-only counter-phase foliage breeze + biome atmosphere hook.
 * Strictly capped to 2 shared values driving <= 3 GPU-composited Animated.Views per biome,
 * strictly gated on `isLive && useAppActive() && !useReducedMotion()` with `cancelAnimation` cleanup.
 */
function useBiomeAmbientMotion(biomeId: BiomeId, isLive: boolean) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = isLive && appActive && !reducedMotion;

  const breeze = useSharedValue(0);
  const ambient = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      cancelAnimation(breeze);
      cancelAnimation(ambient);
      breeze.value = 0;
      ambient.value = 0.5;
      return;
    }

    const breezeHalfMs = IDLE_LOOP.primePeriodsMs[1]; // 3700ms per leg
    const ambientPeriodMs =
      biomeId === 'summit'
        ? IDLE_LOOP.primePeriodsMs[2] // 5300ms starlight twinkle
        : IDLE_LOOP.primePeriodsMs[3]; // 7100ms incommensurate counter-sway & drift

    breeze.value = -1;
    breeze.value = withRepeat(
      withSequence(
        withTiming(1, { duration: breezeHalfMs, easing: EASE.drift }),
        withTiming(-1, { duration: breezeHalfMs, easing: EASE.drift })
      ),
      -1
    );

    ambient.value = 0;
    ambient.value = withRepeat(
      withTiming(1, { duration: ambientPeriodMs, easing: EASE.linear }),
      -1,
      false
    );

    return () => {
      cancelAnimation(breeze);
      cancelAnimation(ambient);
    };
  }, [running, biomeId, breeze, ambient]);

  const leftSwayStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: breeze.value * 1.4 }],
  }));

  const rightSwayStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.sin(ambient.value * Math.PI * 2) * 1.4 }],
  }));

  const ambientStyle = useAnimatedStyle(() => {
    if (!running) {
      return {
        opacity: biomeId === 'summit' ? 0.55 : 0,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
      };
    }
    const p = ambient.value;
    if (biomeId === 'summit') {
      const wave = 0.5 + 0.5 * Math.sin(p * Math.PI * 2);
      return {
        opacity: 0.28 + wave * 0.68,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.96 + wave * 0.06 }],
      };
    }
    if (biomeId === 'woods') {
      const s = Math.sin(p * Math.PI * 2);
      return {
        opacity: 0.5 + (0.5 + 0.5 * s) * 0.42,
        transform: [{ translateX: s * 8 }, { translateY: breeze.value * 2.5 }, { scale: 1 }],
      };
    }
    if (biomeId === 'canyon') {
      const env = Math.sin(p * Math.PI);
      return {
        opacity: env * 0.82,
        transform: [
          { translateX: Math.sin(p * Math.PI * 2) * 7 },
          { translateY: 18 - p * 44 },
          { scale: 1 },
        ],
      };
    }
    if (biomeId === 'peaks') {
      const env = Math.sin(p * Math.PI);
      return {
        opacity: env * 0.85,
        transform: [
          { translateX: Math.sin(p * Math.PI * 2) * 9 + (p - 0.5) * 10 },
          { translateY: -16 + p * 46 },
          { scale: 1 },
        ],
      };
    }
    // Sunny Meadow gentle cloud & pollen wisp drift
    const env = Math.sin(p * Math.PI);
    return {
      opacity: env * 0.78,
      transform: [
        { translateX: (p - 0.5) * 26 },
        { translateY: breeze.value * 2 },
        { scale: 1 },
      ],
    };
  });

  return { leftSwayStyle, rightSwayStyle, ambientStyle };
}

/**
 * Nano Banana 3 Layered World 1 Sunny Meadow Diorama (`11-adventure-map`).
 *
 * Stacks seamlessly feathered zoomed-in rolling paper hills (`map-meadow-full-bg.webp`)
 * across the entire biome height with thinned, evenly-spaced left/right foreground
 * foliage overlays (`map-meadow-fg-left/right.webp`) anchored along the outer hillsides.
 */
const SunnyMeadowNb3Scenery: React.FC<{
  width: number;
  height: number;
  isLive: boolean;
}> = memo(function SunnyMeadowNb3Scenery({ width, height, isLive }) {
  const { leftSwayStyle, rightSwayStyle, ambientStyle } = useBiomeAmbientMotion('meadow', isLive);

  // Subtle 1.12× optical zoom on the rolling cut-paper hills so hills read broader & calmer.
  // Anchor the base hill sheet cleanly at `bottom = 0` so there is never a bottom seam beneath Stage 1-1.
  const bgW = Math.round(width * 1.12);
  const bgLeft = -Math.round((bgW - width) / 2);
  const fullBgH = Math.round(bgW / NB3_METRICS.meadowFullBgAspect);
  const overlapPx = 64;
  const stride = Math.max(160, fullBgH - overlapPx);
  const upperTiles = Math.min(
    10,
    Math.max(0, Math.ceil(Math.max(0, height - fullBgH) / stride))
  );
  const upperIndices = Array.from({ length: upperTiles }, (_, i) => upperTiles - 1 - i);

  // Spaced foreground prop overlays anchored cleanly to the open lower meadow valley
  // (upper meadow already contains baked ridge trees/bushes, so we never double-stack props over them!)
  const fgH = Math.round(width / NB3_METRICS.meadowFgAspect);
  const fgBottom = height >= fgH + 200 ? 180 : 0;

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, dioramaStyles.root, { backgroundColor: '#9CBC68' }]}
      testID="biome-scenery-meadow"
    >
      {/* Seamless vertically-tiled upper meadow continuations (covers full zoomed height) */}
      {upperIndices.map(idx => {
        const bottom = fullBgH - overlapPx + idx * stride;
        const mirrored = idx % 2 === 0;
        return (
          <View
            key={`meadow-up-${idx}`}
            pointerEvents="none"
            style={[
              dioramaStyles.layerBase,
              {
                left: bgLeft,
                width: bgW,
                height: fullBgH,
                bottom,
              },
              idx < upperTiles - 1 ? TOP_FEATHERED_MASK : undefined,
            ]}
          >
            <Image
              source={NB3_ASSETS.mapMeadowFullBg}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
              style={[dioramaStyles.imgFill, mirrored ? dioramaStyles.mirrored : undefined]}
            />
          </View>
        );
      })}

      {/* Primary continuous World 1 Sunny Meadow rolling cut-paper hills anchored cleanly to bottom = 0 */}
      <View
        pointerEvents="none"
        style={[
          dioramaStyles.layerBase,
          {
            left: bgLeft,
            width: bgW,
            height: fullBgH,
            bottom: 0,
          },
          upperTiles > 0 ? TOP_FEATHERED_MASK : undefined,
        ]}
      >
        <Image
          source={NB3_ASSETS.mapMeadowFullBg}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={dioramaStyles.imgFill}
        />
      </View>

      {/* Transform #1 of 3: Evenly spaced Left Foreground Props */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, dioramaStyles.fgGroup, leftSwayStyle]}
      >
        <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: fgH, bottom: fgBottom }]}>
          <Image
            source={NB3_ASSETS.mapMeadowFgLeft}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={dioramaStyles.imgFill}
          />
        </View>
      </Animated.View>

      {/* Transform #2 of 3: Evenly spaced staggered Right Foreground Props */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, dioramaStyles.fgGroup, rightSwayStyle]}
      >
        <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: fgH, bottom: fgBottom }]}>
          <Image
            source={NB3_ASSETS.mapMeadowFgRight}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={dioramaStyles.imgFill}
          />
        </View>
      </Animated.View>

      {/* Transform #3 of 3: Calm Sunny Meadow drifting clouds & sunlit wisps */}
      <Animated.View
        testID="biome-ambient-meadow"
        pointerEvents="none"
        style={[dioramaStyles.ambientLayer, ambientStyle]}
      >
        <BiomeMapAtmosphereSvg biomeId="meadow" />
      </Animated.View>
    </View>
  );
});

/**
 * Nano Banana 3 Layered World 2–5 Biome Diorama (`woods`, `canyon`, `peaks`, `summit`).
 *
 * Vertically tiles the zoomed-in 9:16 rolling cut-paper terrain with alternating horizontal
 * mirroring and soft top-edge feathering so any biome band height renders as one seamless
 * hand-crafted valley. Stacks thinned, evenly-spaced left/right RGBA foreground prop layers
 * along the outer hillside margins so enlarged pedestals sit completely clear.
 */
const WorldNb3Scenery: React.FC<{
  biomeId: Exclude<BiomeId, 'meadow'>;
  width: number;
  height: number;
  isLive: boolean;
}> = memo(function WorldNb3Scenery({ biomeId, width, height, isLive }) {
  const { leftSwayStyle, rightSwayStyle, ambientStyle } = useBiomeAmbientMotion(biomeId, isLive);
  const bundle = NB3_BIOME_MAP_LAYERS[biomeId];

  const bgW = Math.round(width * 1.12);
  const bgLeft = -Math.round((bgW - width) / 2);
  const tileH = Math.round(bgW / NB3_ENV_METRICS.mapTileAspect);
  const overlapPx = 60;
  const stride = Math.max(140, tileH - overlapPx);
  const tileCount = Math.min(14, Math.max(1, Math.ceil(Math.max(1, height - overlapPx) / stride)));
  // Render top-down so each lower tile's top edge feathers softly into the tile directly above it
  const bgIndices = Array.from({ length: tileCount }, (_, i) => tileCount - 1 - i);

  // Anchor thinned foreground props evenly across the zoomed biome band
  const fgTileH = Math.round(width / NB3_ENV_METRICS.mapTileAspect);
  const fgBaseBottom = height >= fgTileH + 120 ? 120 : 0;
  const showUpperFg = height > fgBaseBottom + fgTileH + 220;
  const upperFgBottom = fgBaseBottom + fgTileH + 90;

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, dioramaStyles.root, { backgroundColor: bundle.baseColor }]}
      testID={`biome-scenery-${biomeId}`}
    >
      {/* Seamless vertically-feathered rolling cut-paper terrain tiles */}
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
                left: bgLeft,
                width: bgW,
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

      {/* Transform #1 of 3: Evenly spaced Left Foreground Props (Earth Woods only; Worlds 3–5 use architectural walls + healing pop-ups) */}
      {bundle.fgLeft && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, dioramaStyles.fgGroup, leftSwayStyle]}>
          <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: fgTileH, bottom: fgBaseBottom }]}>
            <Image
              source={bundle.fgLeft}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
              style={dioramaStyles.imgFill}
            />
          </View>
          {showUpperFg && bundle.fgRight && (
            <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: fgTileH, bottom: upperFgBottom }]}>
              <Image
                source={bundle.fgRight}
                resizeMode="stretch"
                accessibilityIgnoresInvertColors
                style={[dioramaStyles.imgFill, dioramaStyles.mirrored]}
              />
            </View>
          )}
        </Animated.View>
      )}

      {/* Transform #2 of 3: Evenly spaced staggered Right Foreground Props */}
      {bundle.fgRight && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, dioramaStyles.fgGroup, rightSwayStyle]}>
          <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: fgTileH, bottom: fgBaseBottom }]}>
            <Image
              source={bundle.fgRight}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
              style={dioramaStyles.imgFill}
            />
          </View>
          {showUpperFg && bundle.fgLeft && (
            <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: fgTileH, bottom: upperFgBottom }]}>
              <Image
                source={bundle.fgLeft}
                resizeMode="stretch"
                accessibilityIgnoresInvertColors
                style={[dioramaStyles.imgFill, dioramaStyles.mirrored]}
              />
            </View>
          )}
        </Animated.View>
      )}

      {/* Transform #3 of 3: Calm biome-specific atmospheric life overlay */}
      <Animated.View
        testID={`biome-ambient-${biomeId}`}
        pointerEvents="none"
        style={[dioramaStyles.ambientLayer, ambientStyle]}
      >
        <BiomeMapAtmosphereSvg biomeId={biomeId} />
      </Animated.View>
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
  fgGroup: {
    zIndex: 2,
  },
  fgLayer: {
    position: 'absolute',
    left: 0,
  },
  ambientLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 3,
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
