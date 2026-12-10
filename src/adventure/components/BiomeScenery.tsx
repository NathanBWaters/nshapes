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

/** Lightweight static SVG pattern placed inside each biome's 3rd GPU-composited ambient layer. */
const BiomeMapAtmosphereSvg: React.FC<{ biomeId: BiomeId }> = memo(function BiomeMapAtmosphereSvg({ biomeId }) {
  if (biomeId === 'woods') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
        <Polygon points="0,30 120,0 240,170 90,190" fill="#FFF7D6" fillOpacity="0.12" />
        <Polygon points="150,240 270,210 360,360 220,390" fill="#F9F0C4" fillOpacity="0.11" />
        <Path d="M 64 136 Q 71 130 76 138 Q 69 142 64 136 Z" fill="#C9E39D" fillOpacity="0.7" />
        <Path d="M 294 268 Q 301 262 306 270 Q 299 274 294 268 Z" fill="#E5DA8D" fillOpacity="0.68" />
        <Path d="M 88 418 Q 95 412 100 420 Q 93 424 88 418 Z" fill="#B7D78C" fillOpacity="0.68" />
      </Svg>
    );
  }
  if (biomeId === 'canyon') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
        <Circle cx={58} cy={140} r={2.6} fill="#FDE08D" fillOpacity="0.82" />
        <Circle cx={304} cy={196} r={2.2} fill="#FB923C" fillOpacity="0.78" />
        <Path d={mapStarPath(72, 318, 4)} fill="#FCD34D" fillOpacity="0.78" />
        <Circle cx={288} cy={386} r={2.5} fill="#FDBA74" fillOpacity="0.82" />
        <Circle cx={64} cy={468} r={2.1} fill="#FDE68A" fillOpacity="0.78" />
      </Svg>
    );
  }
  if (biomeId === 'peaks') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
        <Path d={mapStarPath(62, 112, 4.6)} fill="#FFFFFF" fillOpacity="0.88" />
        <Circle cx={296} cy={156} r={2.6} fill="#F0F9FF" fillOpacity="0.86" />
        <Path d={mapStarPath(308, 294, 4.4)} fill="#E0F2FE" fillOpacity="0.88" />
        <Circle cx={54} cy={342} r={2.5} fill="#FFFFFF" fillOpacity="0.85" />
        <Path d={mapStarPath(78, 454, 4.2)} fill="#FFFFFF" fillOpacity="0.86" />
        <Circle cx={286} cy={476} r={2.3} fill="#E0F2FE" fillOpacity="0.84" />
      </Svg>
    );
  }
  if (biomeId === 'summit') {
    return (
      <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
        <Path d={mapStarPath(54, 88, 5.2)} fill="#FDE68A" fillOpacity="0.92" />
        <Path d={mapStarPath(306, 126, 4.8)} fill="#FFF7D6" fillOpacity="0.9" />
        <Circle cx={74} cy={224} r={2.1} fill="#E9D5FF" fillOpacity="0.86" />
        <Path d={mapStarPath(292, 276, 5)} fill="#FEF08A" fillOpacity="0.92" />
        <Path d={mapStarPath(64, 384, 4.6)} fill="#FDE68A" fillOpacity="0.9" />
        <Circle cx={312} cy={442} r={2.2} fill="#FFFBEB" fillOpacity="0.86" />
      </Svg>
    );
  }
  // Sunny Meadow gentle drifting dandelion wisps & cloud tufts
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
      <Path
        d="M 28 118 Q 28 106 42 106 Q 50 96 64 102 Q 76 102 80 112 Q 90 112 90 118 Z"
        fill="#FFFDF8"
        fillOpacity="0.48"
      />
      <Path
        d="M 254 256 Q 254 246 266 246 Q 274 238 286 242 Q 296 242 300 250 Q 308 250 308 256 Z"
        fill="#FFFDF8"
        fillOpacity="0.42"
      />
      <Circle cx={72} cy={340} r={2.3} fill="#FFFBEB" fillOpacity="0.78" />
      <Circle cx={288} cy={428} r={2.1} fill="#FEF3C7" fillOpacity="0.74" />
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
  const { leftSwayStyle, rightSwayStyle, ambientStyle } = useBiomeAmbientMotion('meadow', isLive);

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

      {/* Transform #1 of 3: Registered Left Foreground Props */}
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

      {/* Transform #2 of 3: Registered Right Foreground Props */}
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
  const { leftSwayStyle, rightSwayStyle, ambientStyle } = useBiomeAmbientMotion(biomeId, isLive);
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

      {/* Transform #1 of 3: Registered Left Foreground Props (plus optional mirrored upper continuation) */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, dioramaStyles.fgGroup, leftSwayStyle]}>
        <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: tileH, bottom: fgBaseBottom }]}>
          <Image
            source={bundle.fgLeft}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={dioramaStyles.imgFill}
          />
        </View>
        {showUpperFg && (
          <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: tileH, bottom: upperFgBottom }]}>
            <Image
              source={bundle.fgRight}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
              style={[dioramaStyles.imgFill, dioramaStyles.mirrored]}
            />
          </View>
        )}
      </Animated.View>

      {/* Transform #2 of 3: Registered Right Foreground Props (plus optional mirrored upper continuation) */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, dioramaStyles.fgGroup, rightSwayStyle]}>
        <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: tileH, bottom: fgBaseBottom }]}>
          <Image
            source={bundle.fgRight}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={dioramaStyles.imgFill}
          />
        </View>
        {showUpperFg && (
          <View pointerEvents="none" style={[dioramaStyles.fgLayer, { width, height: tileH, bottom: upperFgBottom }]}>
            <Image
              source={bundle.fgLeft}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
              style={[dioramaStyles.imgFill, dioramaStyles.mirrored]}
            />
          </View>
        )}
      </Animated.View>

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
