/**
 * Nano Banana 3 Tabletop Cut-Paper Diorama Battle Stage Backdrop.
 *
 * Renders all 5 campaign biome battle arenas (`meadow`, `woods`, `canyon`,
 * `peaks`, `summit`) using crisp 21:9 Nano Banana 3 WebP dioramas (`stage-*.webp`,
 * style-anchored to `07-battle` with zero baked bottom lip) layered with:
 *   1. Gentle GPU-only drifting cut-paper clouds (`stage-clouds-day/night.webp`)
 *   2. Calm biome-specific ambient life (2 counter-phase GPU-only layers = 3 animated
 *      transforms total per active view):
 *      - Sunny Meadow: drifting sunlit dandelion wisps
 *      - Whispering Woods: soft dappled canopy breeze shafts & floating paper leaves
 *      - Ember Canyon: slow warm rising ember motes (zero-pop sin(πt) fade wrap)
 *      - Frozen Peaks: crisp gentle drifting cut-paper snow & ice sparkles
 *      - Starfall Summit: calm alternate-phase golden starlight twinkle
 *
 * Strictly zero frame loops; all Reanimated `withRepeat(..., -1)` drivers animate
 * GPU-composited `transform`/`opacity` only, use tokenized `IDLE_LOOP.primePeriodsMs`,
 * pause immediately when `!isLive || !appActive || reducedMotion`, and call
 * `cancelAnimation` in cleanup.
 */
import React, { memo, useEffect } from 'react';
import { Image, Platform, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Circle, Defs, Line, LinearGradient, Path, Polygon, Rect, Stop, Svg } from 'react-native-svg';
import { CorrugatedStrip, PaperTextureLayer } from '@/components/papercraft';
import { NB3_ENV_ASSETS, NB3_STAGE_BACKDROPS } from '@/components/papercraft/nb3EnvAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import {
  getDecodedWebImage,
  prefetchImageSource,
  resolveImageSourceUri,
} from '@/utils/imagePreload';
import { EASE, IDLE_LOOP } from '@/utils/motion';
import type { BiomeId } from '../types';

export const BIOME_BACKDROP_ASSETS: Readonly<Record<BiomeId, ImageSourcePropType>> =
  NB3_STAGE_BACKDROPS;

/** Pre-fetch and pre-decode a biome's NB3 stage backdrop + drifting clouds so fights open with 0ms pop-in. */
export function prefetchBiomeBackdrop(biomeId: BiomeId): Promise<void> {
  const stageSrc = BIOME_BACKDROP_ASSETS[biomeId] ?? BIOME_BACKDROP_ASSETS.meadow;
  const cloudsSrc =
    biomeId === 'summit' ? NB3_ENV_ASSETS.stageCloudsNight : NB3_ENV_ASSETS.stageCloudsDay;
  return Promise.all([prefetchImageSource(stageSrc), prefetchImageSource(cloudsSrc)]).then(() => {});
}

export interface StageBackdropProps {
  biomeId: BiomeId;
  skyColor: string;
  groundColor: string;
  inkColor?: string;
  compact?: boolean;
  /** Hide the inner bottom corrugated lip when the adjacent `stageApron` renders the shared corrugated seam behind overlapping weapon tiles. */
  hideBottomLip?: boolean;
  /** False when battle screen is covered or inactive so subtle cloud & biome ambient drift pauses immediately. */
  isLive?: boolean;
}

/**
 * Per-biome ultra-light readability touch tuned so our 960×412 NB3 papercraft-diorama
 * plates shine vibrantly while keeping top shadowbox depth and actor readability crisp.
 */
const BIOME_VEIL_TUNE: Readonly<Record<BiomeId, { sunKiss: number; topRim: number; cloudOpacity: number }>> = {
  meadow: { sunKiss: 0.05, topRim: 0.16, cloudOpacity: 0.42 },
  woods: { sunKiss: 0.07, topRim: 0.2, cloudOpacity: 0.34 },
  canyon: { sunKiss: 0.06, topRim: 0.16, cloudOpacity: 0.38 },
  peaks: { sunKiss: 0.05, topRim: 0.14, cloudOpacity: 0.46 },
  summit: { sunKiss: 0.05, topRim: 0.22, cloudOpacity: 0.52 },
};

/** Crisp 4-point cut-paper star SVG path centered at (cx, cy) with outer radius `r`. */
const star4Path = (cx: number, cy: number, r: number): string => {
  const m = r * 0.32;
  return `M ${cx} ${cy - r} Q ${cx + m} ${cy - m} ${cx + r} ${cy} Q ${cx + m} ${cy + m} ${cx} ${cy + r} Q ${cx - m} ${cy + m} ${cx - r} ${cy} Q ${cx - m} ${cy - m} ${cx} ${cy - r} Z`;
};

/** Static cut-paper atmospheric motif rendered inside one of the 2 biome ambient layers. */
const BiomeAmbientMotif: React.FC<{ biomeId: BiomeId; variant: 'a' | 'b' }> = memo(
  function BiomeAmbientMotif({ biomeId, variant }) {
  if (biomeId === 'woods') {
    return variant === 'a' ? (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        {/* Soft diagonal dappled canopy sunbeams matching the top-left forest rays */}
        <Polygon points="54,0 112,0 186,108 134,108" fill="#FFF7D6" fillOpacity="0.17" />
        <Polygon points="250,0 288,0 338,94 304,94" fill="#FFF5CC" fillOpacity="0.13" />
        <Path d="M 118 24 Q 124 20 128 26 Q 122 30 118 24 Z" fill="#C7DF9B" fillOpacity="0.72" />
        <Path d="M 278 32 Q 284 28 288 34 Q 282 37 278 32 Z" fill="#E8D88A" fillOpacity="0.68" />
      </Svg>
    ) : (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        <Polygon points="122,0 162,0 236,106 196,106" fill="#FBF2C8" fillOpacity="0.14" />
        <Path d="M 176 28 Q 182 24 185 30 Q 179 33 176 28 Z" fill="#B5D488" fillOpacity="0.68" />
        <Path d="M 326 22 Q 332 19 335 25 Q 329 28 326 22 Z" fill="#DCE8A2" fillOpacity="0.66" />
      </Svg>
    );
  }

  if (biomeId === 'canyon') {
    return variant === 'a' ? (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        {/* Warm cut-paper amber/terracotta floating embers */}
        <Circle cx={88} cy={78} r={2.3} fill="#FFCC66" fillOpacity="0.88" />
        <Circle cx={196} cy={88} r={1.8} fill="#F97316" fillOpacity="0.82" />
        <Circle cx={308} cy={74} r={2.4} fill="#FDE08D" fillOpacity="0.86" />
        <Path d={star4Path(154, 62, 3.4)} fill="#FCD34D" fillOpacity="0.82" />
      </Svg>
    ) : (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        <Circle cx={126} cy={84} r={2.1} fill="#FDBA74" fillOpacity="0.84" />
        <Circle cx={246} cy={72} r={2.4} fill="#FDE68A" fillOpacity="0.86" />
        <Circle cx={344} cy={86} r={1.9} fill="#FB923C" fillOpacity="0.8" />
        <Path d={star4Path(276, 60, 3.2)} fill="#FFE49E" fillOpacity="0.78" />
      </Svg>
    );
  }

  if (biomeId === 'peaks') {
    return variant === 'a' ? (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        {/* Crisp cut-paper snowflakes & ice crystal sparkles */}
        <Path d={star4Path(92, 30, 4.2)} fill="#FFFFFF" fillOpacity="0.92" />
        <Circle cx={168} cy={22} r={2.2} fill="#F0F9FF" fillOpacity="0.88" />
        <Path d={star4Path(252, 36, 3.6)} fill="#E0F2FE" fillOpacity="0.9" />
        <Circle cx={332} cy={26} r={2.4} fill="#FFFFFF" fillOpacity="0.88" />
      </Svg>
    ) : (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        <Circle cx={62} cy={28} r={2.1} fill="#FFFFFF" fillOpacity="0.85" />
        <Path d={star4Path(136, 34, 3.8)} fill="#FFFFFF" fillOpacity="0.92" />
        <Circle cx={216} cy={20} r={2.4} fill="#E0F2FE" fillOpacity="0.88" />
        <Path d={star4Path(302, 30, 4.1)} fill="#FFFFFF" fillOpacity="0.9" />
      </Svg>
    );
  }

  if (biomeId === 'summit') {
    return variant === 'a' ? (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        {/* Handcrafted golden cut-paper twilight stars */}
        <Path d={star4Path(76, 22, 4.8)} fill="#FDE68A" fillOpacity="0.95" />
        <Path d={star4Path(192, 16, 3.6)} fill="#FFF7D6" fillOpacity="0.92" />
        <Path d={star4Path(316, 24, 4.6)} fill="#FDE68A" fillOpacity="0.94" />
        <Circle cx={254} cy={34} r={1.8} fill="#E9D5FF" fillOpacity="0.88" />
      </Svg>
    ) : (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        <Path d={star4Path(122, 30, 4.2)} fill="#FEF08A" fillOpacity="0.94" />
        <Circle cx={164} cy={22} r={1.7} fill="#FFFBEB" fillOpacity="0.9" />
        <Path d={star4Path(264, 18, 4.5)} fill="#FDE68A" fillOpacity="0.95" />
        <Path d={star4Path(354, 32, 3.6)} fill="#E9D5FF" fillOpacity="0.88" />
      </Svg>
    );
  }

  // Sunny Meadow: gentle drifting cream-gold dandelion wisps & sunlit pollen motes
  return variant === 'a' ? (
    <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
      <Circle cx={96} cy={38} r={2.2} fill="#FFFDF5" fillOpacity="0.86" />
      <Circle cx={208} cy={28} r={1.9} fill="#FEF3C7" fillOpacity="0.82" />
      <Circle cx={304} cy={42} r={2.2} fill="#FFFDF5" fillOpacity="0.84" />
    </Svg>
  ) : (
    <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
      <Circle cx={148} cy={44} r={2.0} fill="#FFFBEB" fillOpacity="0.82" />
      <Circle cx={258} cy={32} r={2.1} fill="#FFFDF5" fillOpacity="0.84" />
      <Circle cx={348} cy={38} r={1.8} fill="#FEF3C7" fillOpacity="0.8" />
    </Svg>
  );
  }
);

const StageBackdrop: React.FC<StageBackdropProps> = memo(function StageBackdrop({
  biomeId,
  skyColor,
  inkColor = PAPER.ink,
  compact = false,
  hideBottomLip = false,
  isLive = true,
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = isLive && appActive && !reducedMotion;

  // Strictly 2 shared values driving <= 3 GPU-composited Animated.Views (clouds + 2 biome ambient layers)
  const cloudDrift = useSharedValue(0);
  const ambientPhase = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      cancelAnimation(cloudDrift);
      cancelAnimation(ambientPhase);
      cloudDrift.value = 0;
      ambientPhase.value = 0.5;
      return;
    }
    const cloudHalfMs = IDLE_LOOP.primePeriodsMs[4]; // 11300ms per leg
    const ambientPeriodMs =
      biomeId === 'summit'
        ? IDLE_LOOP.primePeriodsMs[1] // 3700ms calm twinkle
        : biomeId === 'woods'
          ? IDLE_LOOP.primePeriodsMs[2] // 5300ms canopy breeze
          : IDLE_LOOP.primePeriodsMs[3]; // 7100ms ember/snow/meadow drift

    cloudDrift.value = -1;
    cloudDrift.value = withRepeat(
      withSequence(
        withTiming(1, { duration: cloudHalfMs, easing: EASE.drift }),
        withTiming(-1, { duration: cloudHalfMs, easing: EASE.drift })
      ),
      -1
    );

    ambientPhase.value = 0;
    ambientPhase.value = withRepeat(
      withTiming(1, { duration: ambientPeriodMs, easing: EASE.linear }),
      -1,
      false
    );

    return () => {
      cancelAnimation(cloudDrift);
      cancelAnimation(ambientPhase);
    };
  }, [running, biomeId, cloudDrift, ambientPhase]);

  const cloudDriftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: cloudDrift.value * 9 }],
  }));

  const ambientStyleA = useAnimatedStyle(() => {
    if (!running) {
      return {
        opacity: biomeId === 'summit' ? 0.55 : 0,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
      };
    }
    const p = ambientPhase.value;
    if (biomeId === 'summit') {
      const wave = 0.5 + 0.5 * Math.sin(p * Math.PI * 2);
      return {
        opacity: 0.25 + wave * 0.7,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.92 + wave * 0.14 }],
      };
    }
    if (biomeId === 'woods') {
      const s = Math.sin(p * Math.PI * 2);
      const c = Math.cos(p * Math.PI * 2);
      return {
        opacity: 0.45 + (0.5 + 0.5 * s) * 0.45,
        transform: [{ translateX: s * 6 }, { translateY: c * 2 }, { scale: 1 }],
      };
    }
    if (biomeId === 'canyon') {
      const env = Math.sin(p * Math.PI);
      return {
        opacity: env * 0.85,
        transform: [
          { translateX: Math.sin(p * Math.PI * 2) * 6 },
          { translateY: 14 - p * 38 },
          { scale: 0.9 + env * 0.18 },
        ],
      };
    }
    if (biomeId === 'peaks') {
      const env = Math.sin(p * Math.PI);
      return {
        opacity: env * 0.88,
        transform: [
          { translateX: Math.sin(p * Math.PI * 2) * 8 + (p - 0.5) * 10 },
          { translateY: -12 + p * 40 },
          { scale: 1 },
        ],
      };
    }
    // Sunny Meadow gentle dandelion float
    const env = Math.sin(p * Math.PI);
    return {
      opacity: env * 0.72,
      transform: [
        { translateX: (p - 0.5) * 28 },
        { translateY: Math.sin(p * Math.PI * 2) * 4 - p * 6 },
        { scale: 1 },
      ],
    };
  });

  const ambientStyleB = useAnimatedStyle(() => {
    if (!running) {
      return {
        opacity: biomeId === 'summit' ? 0.35 : 0,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
      };
    }
    const raw = ambientPhase.value + 0.5;
    const p = raw >= 1 ? raw - 1 : raw;
    if (biomeId === 'summit') {
      const wave = 0.5 + 0.5 * Math.sin(p * Math.PI * 2);
      return {
        opacity: 0.25 + wave * 0.7,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.92 + wave * 0.14 }],
      };
    }
    if (biomeId === 'woods') {
      const s = Math.sin(p * Math.PI * 2);
      const c = Math.cos(p * Math.PI * 2);
      return {
        opacity: 0.4 + (0.5 + 0.5 * s) * 0.45,
        transform: [{ translateX: s * 5 }, { translateY: c * 2 }, { scale: 1 }],
      };
    }
    if (biomeId === 'canyon') {
      const env = Math.sin(p * Math.PI);
      return {
        opacity: env * 0.8,
        transform: [
          { translateX: -Math.sin(p * Math.PI * 2) * 5 },
          { translateY: 16 - p * 40 },
          { scale: 0.9 + env * 0.16 },
        ],
      };
    }
    if (biomeId === 'peaks') {
      const env = Math.sin(p * Math.PI);
      return {
        opacity: env * 0.82,
        transform: [
          { translateX: -Math.sin(p * Math.PI * 2) * 7 + (p - 0.5) * 8 },
          { translateY: -10 + p * 38 },
          { scale: 1 },
        ],
      };
    }
    const env = Math.sin(p * Math.PI);
    return {
      opacity: env * 0.65,
      transform: [
        { translateX: (p - 0.5) * 24 },
        { translateY: -Math.sin(p * Math.PI * 2) * 3.5 - p * 5 },
        { scale: 1 },
      ],
    };
  });

  const source = BIOME_BACKDROP_ASSETS[biomeId] ?? BIOME_BACKDROP_ASSETS.meadow;
  const cloudsSource =
    biomeId === 'summit' ? NB3_ENV_ASSETS.stageCloudsNight : NB3_ENV_ASSETS.stageCloudsDay;
  const webBackdropUri = Platform.OS === 'web' ? resolveImageSourceUri(source) : null;
  const webBackdropDecoded = Platform.OS === 'web' && Boolean(getDecodedWebImage(source));

  useEffect(() => {
    void prefetchImageSource(source);
    void prefetchImageSource(cloudsSource);
  }, [source, cloudsSource]);

  const tune = BIOME_VEIL_TUNE[biomeId] ?? BIOME_VEIL_TUNE.meadow;
  const gradRimId = `stageDioramaRim-${biomeId}`;
  const gradSunId = `stageDioramaSun-${biomeId}`;
  const gradSideId = `stageDioramaSide-${biomeId}`;
  const sunKiss = compact ? tune.sunKiss + 0.02 : tune.sunKiss;
  const lipHeight = compact ? 8 : 10;

  return (
    <View
      testID="run-stage-backdrop"
      pointerEvents="none"
      style={[st.root, { backgroundColor: skyColor }]}
    >
      {/* Primary NB3 21:9 tabletop battle diorama plate (first <img> preserved for videoCapture GPU underlay) */}
      {webBackdropUri ? (
        <img
          src={webBackdropUri}
          alt=""
          data-testid={`stage-backdrop-image-${biomeId}`}
          decoding={webBackdropDecoded ? 'sync' : 'async'}
          draggable={false}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            pointerEvents: 'none',
          }}
        />
      ) : (
        <Image
          testID={`stage-backdrop-image-${biomeId}`}
          source={source}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          style={st.image}
        />
      )}

      {/* Transform #1 of 3: Gentle GPU-only drifting cut-paper sky clouds overlay */}
      <Animated.View
        pointerEvents="none"
        style={[
          st.cloudLayer,
          compact ? st.cloudLayerCompact : undefined,
          { opacity: compact ? tune.cloudOpacity * 0.85 : tune.cloudOpacity },
          cloudDriftStyle,
        ]}
      >
        <Image
          testID={`stage-backdrop-clouds-${biomeId}`}
          source={cloudsSource}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={st.cloudImage}
        />
      </Animated.View>

      {/* Transforms #2 & #3 of 3: Calm counter-phase biome-specific ambient atmosphere */}
      <Animated.View
        testID={`stage-backdrop-ambient-a-${biomeId}`}
        pointerEvents="none"
        style={[st.ambientLayer, ambientStyleA]}
      >
        <BiomeAmbientMotif biomeId={biomeId} variant="a" />
      </Animated.View>
      <Animated.View
        testID={`stage-backdrop-ambient-b-${biomeId}`}
        pointerEvents="none"
        style={[st.ambientLayer, ambientStyleB]}
      >
        <BiomeAmbientMotif biomeId={biomeId} variant="b" />
      </Animated.View>

      <PaperTextureLayer tone="cream" opacity={0.12} blendMode="soft-light" />

      {/* Warm sunlit diorama sheen + subtle recessed shadowbox top/side rim shadow + crisp wood plank accents */}
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={gradSunId} x1="0" y1="0" x2="0.78" y2="0.82">
            <Stop offset="0" stopColor="#FFFBF0" stopOpacity={String(sunKiss + 0.03)} />
            <Stop offset="0.48" stopColor="#FFFDF7" stopOpacity="0.02" />
            <Stop offset="1" stopColor={inkColor} stopOpacity="0.04" />
          </LinearGradient>
          <LinearGradient id={gradRimId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={PAPER.corrugatedDark} stopOpacity={String(tune.topRim)} />
            <Stop offset="0.14" stopColor={PAPER.corrugatedDark} stopOpacity="0.03" />
            <Stop offset="0.73" stopColor={PAPER.corrugatedDark} stopOpacity="0" />
            <Stop offset="0.75" stopColor="#6D4C29" stopOpacity="0.12" />
            <Stop offset="0.86" stopColor="#D89E56" stopOpacity="0.06" />
            <Stop offset="1" stopColor={PAPER.corrugatedDark} stopOpacity="0.12" />
          </LinearGradient>
          <LinearGradient id={gradSideId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={PAPER.corrugatedDark} stopOpacity="0.12" />
            <Stop offset="0.05" stopColor={PAPER.corrugatedDark} stopOpacity="0" />
            <Stop offset="0.95" stopColor={PAPER.corrugatedDark} stopOpacity="0" />
            <Stop offset="1" stopColor={PAPER.corrugatedDark} stopOpacity="0.12" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="400" height="100" fill={`url(#${gradSunId})`} />
        <Rect x="0" y="0" width="400" height="100" fill={`url(#${gradRimId})`} />
        <Rect x="0" y="0" width="400" height="100" fill={`url(#${gradSideId})`} />
        {!compact && (
          <>
            <Line x1="76" y1="74" x2="48" y2="100" stroke="#7A542D" strokeOpacity="0.16" strokeWidth="0.8" />
            <Line x1="128" y1="74" x2="112" y2="100" stroke="#7A542D" strokeOpacity="0.15" strokeWidth="0.8" />
            <Line x1="176" y1="74" x2="170" y2="100" stroke="#7A542D" strokeOpacity="0.14" strokeWidth="0.8" />
            <Line x1="224" y1="74" x2="230" y2="100" stroke="#7A542D" strokeOpacity="0.14" strokeWidth="0.8" />
            <Line x1="272" y1="74" x2="288" y2="100" stroke="#7A542D" strokeOpacity="0.15" strokeWidth="0.8" />
            <Line x1="324" y1="74" x2="352" y2="100" stroke="#7A542D" strokeOpacity="0.16" strokeWidth="0.8" />
          </>
        )}
      </Svg>

      {/* Warm toasted-kraft corrugated cardboard stage lip separating wooden planks from theater apron */}
      {!hideBottomLip && (
        <View style={[st.corrugatedEdge, { height: lipHeight }]}>
          <CorrugatedStrip height={lipHeight} />
          <View pointerEvents="none" style={st.corrugatedCatchlight} />
        </View>
      )}
    </View>
  );
});

const st = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  image: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  cloudLayer: {
    position: 'absolute',
    top: 4,
    left: -14,
    right: -14,
    height: '32%',
  },
  cloudLayerCompact: {
    top: 2,
    height: '30%',
  },
  cloudImage: {
    width: '100%',
    height: '100%',
  },
  ambientLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '76%',
  },
  corrugatedEdge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderTopWidth: 1.25,
    borderTopColor: 'rgba(84, 56, 28, 0.48)',
    borderBottomWidth: 1.25,
    borderBottomColor: 'rgba(56, 36, 16, 0.52)',
  },
  corrugatedCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 246, 224, 0.42)',
  },
});

export default StageBackdrop;
