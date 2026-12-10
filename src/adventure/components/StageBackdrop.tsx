/**
 * Nano Banana 3 Tabletop Cut-Paper Diorama Battle Stage Backdrop.
 *
 * Renders all 5 campaign biome battle arenas (`meadow`, `woods`, `canyon`,
 * `peaks`, `summit`) using crisp 21:9 Nano Banana 3 WebP dioramas (`stage-*.webp`,
 * style-anchored to `07-battle` with zero baked bottom lip) layered with gentle
 * GPU-only drifting cut-paper clouds (`stage-clouds-day/night.webp`), a subtle
 * warm shadowbox sunlight/rim veil, and optional corrugated stage edge lip so
 * live `FighterAvatar` and `EnemyAvatar` standees pop cleanly at every viewport.
 *
 * Gentle cloud drift (`translateX` only) is strictly gated on
 * `isLive && useAppActive() && !useReducedMotion()` with `cancelAnimation` cleanup.
 */
import React, { useEffect } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Defs, Line, LinearGradient, Rect, Stop, Svg } from 'react-native-svg';
import { CorrugatedStrip, PaperTextureLayer } from '@/components/papercraft';
import { NB3_ENV_ASSETS, NB3_STAGE_BACKDROPS } from '@/components/papercraft/nb3EnvAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { EASE } from '@/utils/motion';
import type { BiomeId } from '../types';

export const BIOME_BACKDROP_ASSETS: Readonly<Record<BiomeId, ImageSourcePropType>> =
  NB3_STAGE_BACKDROPS;

export interface StageBackdropProps {
  biomeId: BiomeId;
  skyColor: string;
  groundColor: string;
  inkColor?: string;
  compact?: boolean;
  /** Hide the inner bottom corrugated lip when the adjacent `stageApron` renders the shared corrugated seam behind overlapping weapon tiles. */
  hideBottomLip?: boolean;
  /** False when battle screen is covered or inactive so subtle cloud drift pauses immediately. */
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

const StageBackdrop: React.FC<StageBackdropProps> = ({
  biomeId,
  skyColor,
  inkColor = PAPER.ink,
  compact = false,
  hideBottomLip = false,
  isLive = true,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = isLive && appActive && !reducedMotion;

  const cloudDrift = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      cancelAnimation(cloudDrift);
      cloudDrift.value = 0;
      return;
    }
    cloudDrift.value = -1;
    cloudDrift.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 10500, easing: EASE.drift }),
        withTiming(-1, { duration: 10500, easing: EASE.drift })
      ),
      -1
    );
    return () => {
      cancelAnimation(cloudDrift);
    };
  }, [running, cloudDrift]);

  const cloudDriftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: cloudDrift.value * 9 }],
  }));

  const source = BIOME_BACKDROP_ASSETS[biomeId] ?? BIOME_BACKDROP_ASSETS.meadow;
  const cloudsSource =
    biomeId === 'summit' ? NB3_ENV_ASSETS.stageCloudsNight : NB3_ENV_ASSETS.stageCloudsDay;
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
      <Image
        testID={`stage-backdrop-image-${biomeId}`}
        source={source}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        style={st.image}
      />

      {/* Gentle GPU-only drifting cut-paper sky clouds overlay */}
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
};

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
