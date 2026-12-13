/**
 * Nano Banana 3 Tabletop Cut-Paper Diorama Battle Stage Backdrop.
 * Zero frame loops; <= 3 GPU-composited transforms gated on `isLive && appActive && !reducedMotion`.
 */
import React, { memo, useEffect } from 'react';
import { Image, Platform, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { Circle, Defs, Line, LinearGradient, Path, Polygon, Rect, Stop, Svg } from 'react-native-svg';
import { CorrugatedStrip, PaperTextureLayer } from '@/components/papercraft';
import { NB3_ENV_ASSETS, NB3_STAGE_BACKDROPS } from '@/components/papercraft/nb3EnvAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { getDecodedWebImage, prefetchImageSource, resolveImageSourceUri } from '@/utils/imagePreload';
import { EASE, IDLE_LOOP } from '@/utils/motion';
import type { BiomeId } from '../types';

export const BIOME_BACKDROP_ASSETS: Readonly<Record<BiomeId, ImageSourcePropType>> = NB3_STAGE_BACKDROPS;

export function prefetchBiomeBackdrop(biomeId: BiomeId): Promise<void> {
  const stageSrc = BIOME_BACKDROP_ASSETS[biomeId] ?? BIOME_BACKDROP_ASSETS.meadow;
  const cloudsSrc = biomeId === 'summit' ? NB3_ENV_ASSETS.stageCloudsNight : NB3_ENV_ASSETS.stageCloudsDay;
  return Promise.all([prefetchImageSource(stageSrc), prefetchImageSource(cloudsSrc)]).then(() => {});
}

export interface StageBackdropProps {
  biomeId: BiomeId;
  skyColor: string;
  groundColor: string;
  inkColor?: string;
  compact?: boolean;
  hideBottomLip?: boolean;
  isLive?: boolean;
}

const BIOME_VEIL_TUNE: Readonly<Record<BiomeId, { sunKiss: number; topRim: number; cloudOpacity: number }>> = {
  meadow: { sunKiss: 0.05, topRim: 0.16, cloudOpacity: 0.42 },
  woods: { sunKiss: 0.07, topRim: 0.2, cloudOpacity: 0.34 },
  canyon: { sunKiss: 0.06, topRim: 0.16, cloudOpacity: 0.38 },
  peaks: { sunKiss: 0.05, topRim: 0.14, cloudOpacity: 0.46 },
  summit: { sunKiss: 0.05, topRim: 0.22, cloudOpacity: 0.52 },
};

const star4Path = (cx: number, cy: number, r: number): string => {
  const m = r * 0.32;
  return `M ${cx} ${cy - r} Q ${cx + m} ${cy - m} ${cx + r} ${cy} Q ${cx + m} ${cy + m} ${cx} ${cy + r} Q ${cx - m} ${cy + m} ${cx - r} ${cy} Q ${cx - m} ${cy - m} ${cx} ${cy - r} Z`;
};

type MotifShape =
  | { k: 'c'; cx: number; cy: number; r: number; f: string; o: string }
  | { k: 's'; cx: number; cy: number; r: number; f: string; o: string }
  | { k: 'p'; pts: string; f: string; o: string }
  | { k: 'd'; d: string; f: string; o: string };

const STAGE_MOTIFS: Readonly<Record<BiomeId, { a: readonly MotifShape[]; b: readonly MotifShape[] }>> = {
  woods: {
    a: [
      { k: 'p', pts: '54,0 112,0 186,108 134,108', f: '#FFF7D6', o: '0.17' },
      { k: 'p', pts: '250,0 288,0 338,94 304,94', f: '#FFF5CC', o: '0.13' },
      { k: 'd', d: 'M 118 24 Q 124 20 128 26 Q 122 30 118 24 Z', f: '#C7DF9B', o: '0.72' },
      { k: 'd', d: 'M 278 32 Q 284 28 288 34 Q 282 37 278 32 Z', f: '#E8D88A', o: '0.68' },
    ],
    b: [
      { k: 'p', pts: '122,0 162,0 236,106 196,106', f: '#FBF2C8', o: '0.14' },
      { k: 'd', d: 'M 176 28 Q 182 24 185 30 Q 179 33 176 28 Z', f: '#B5D488', o: '0.68' },
      { k: 'd', d: 'M 326 22 Q 332 19 335 25 Q 329 28 326 22 Z', f: '#DCE8A2', o: '0.66' },
    ],
  },
  canyon: {
    a: [
      { k: 'c', cx: 88, cy: 78, r: 2.3, f: '#FFCC66', o: '0.88' },
      { k: 'c', cx: 196, cy: 88, r: 1.8, f: '#F97316', o: '0.82' },
      { k: 'c', cx: 308, cy: 74, r: 2.4, f: '#FDE08D', o: '0.86' },
      { k: 's', cx: 154, cy: 62, r: 3.4, f: '#FCD34D', o: '0.82' },
    ],
    b: [
      { k: 'c', cx: 126, cy: 84, r: 2.1, f: '#FDBA74', o: '0.84' },
      { k: 'c', cx: 246, cy: 72, r: 2.4, f: '#FDE68A', o: '0.86' },
      { k: 'c', cx: 344, cy: 86, r: 1.9, f: '#FB923C', o: '0.8' },
      { k: 's', cx: 276, cy: 60, r: 3.2, f: '#FFE49E', o: '0.78' },
    ],
  },
  peaks: {
    a: [
      { k: 's', cx: 92, cy: 30, r: 4.2, f: '#FFFFFF', o: '0.92' },
      { k: 'c', cx: 168, cy: 22, r: 2.2, f: '#F0F9FF', o: '0.88' },
      { k: 's', cx: 252, cy: 36, r: 3.6, f: '#E0F2FE', o: '0.9' },
      { k: 'c', cx: 332, cy: 26, r: 2.4, f: '#FFFFFF', o: '0.88' },
    ],
    b: [
      { k: 'c', cx: 62, cy: 28, r: 2.1, f: '#FFFFFF', o: '0.85' },
      { k: 's', cx: 136, cy: 34, r: 3.8, f: '#FFFFFF', o: '0.92' },
      { k: 'c', cx: 216, cy: 20, r: 2.4, f: '#E0F2FE', o: '0.88' },
      { k: 's', cx: 302, cy: 30, r: 4.1, f: '#FFFFFF', o: '0.9' },
    ],
  },
  summit: {
    a: [
      { k: 's', cx: 76, cy: 22, r: 4.8, f: '#FDE68A', o: '0.95' },
      { k: 's', cx: 192, cy: 16, r: 3.6, f: '#FFF7D6', o: '0.92' },
      { k: 's', cx: 316, cy: 24, r: 4.6, f: '#FDE68A', o: '0.94' },
      { k: 'c', cx: 254, cy: 34, r: 1.8, f: '#E9D5FF', o: '0.88' },
    ],
    b: [
      { k: 's', cx: 122, cy: 30, r: 4.2, f: '#FEF08A', o: '0.94' },
      { k: 'c', cx: 164, cy: 22, r: 1.7, f: '#FFFBEB', o: '0.9' },
      { k: 's', cx: 264, cy: 18, r: 4.5, f: '#FDE68A', o: '0.95' },
      { k: 's', cx: 354, cy: 32, r: 3.6, f: '#E9D5FF', o: '0.88' },
    ],
  },
  meadow: {
    a: [
      { k: 'c', cx: 96, cy: 38, r: 2.2, f: '#FFFDF5', o: '0.86' },
      { k: 'c', cx: 208, cy: 28, r: 1.9, f: '#FEF3C7', o: '0.82' },
      { k: 'c', cx: 304, cy: 42, r: 2.2, f: '#FFFDF5', o: '0.84' },
    ],
    b: [
      { k: 'c', cx: 148, cy: 44, r: 2.0, f: '#FFFBEB', o: '0.82' },
      { k: 'c', cx: 258, cy: 32, r: 2.1, f: '#FFFDF5', o: '0.84' },
      { k: 'c', cx: 348, cy: 38, r: 1.8, f: '#FEF3C7', o: '0.8' },
    ],
  },
};

const BiomeAmbientMotif: React.FC<{ biomeId: BiomeId; variant: 'a' | 'b' }> = memo(
  function BiomeAmbientMotif({ biomeId, variant }) {
    const shapes = (STAGE_MOTIFS[biomeId] ?? STAGE_MOTIFS.meadow)[variant];
    return (
      <Svg width="100%" height="100%" viewBox="0 0 400 120" preserveAspectRatio="none">
        {shapes.map((s, idx) =>
          s.k === 'c' ? <Circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill={s.f} fillOpacity={s.o} />
            : s.k === 's' ? <Path key={idx} d={star4Path(s.cx, s.cy, s.r)} fill={s.f} fillOpacity={s.o} />
              : s.k === 'p' ? <Polygon key={idx} points={s.pts} fill={s.f} fillOpacity={s.o} />
                : <Path key={idx} d={s.d} fill={s.f} fillOpacity={s.o} />
        )}
      </Svg>
    );
  }
);

function computeAmbientFrame(biomeId: BiomeId, rawPhase: number, running: boolean, isB: boolean) {
  'worklet';
  if (!running) {
    return { opacity: biomeId === 'summit' ? (isB ? 0.35 : 0.55) : 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
  }
  const p = isB ? (rawPhase + 0.5 >= 1 ? rawPhase - 0.5 : rawPhase + 0.5) : rawPhase;
  const sign = isB ? -1 : 1;
  if (biomeId === 'summit') {
    const wave = 0.5 + 0.5 * Math.sin(p * Math.PI * 2);
    return { opacity: 0.25 + wave * 0.7, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.92 + wave * 0.14 }] };
  }
  if (biomeId === 'woods') {
    const s = Math.sin(p * Math.PI * 2);
    return { opacity: (isB ? 0.4 : 0.45) + (0.5 + 0.5 * s) * 0.45, transform: [{ translateX: s * (isB ? 5 : 6) }, { translateY: Math.cos(p * Math.PI * 2) * 2 }, { scale: 1 }] };
  }
  const env = Math.sin(p * Math.PI);
  if (biomeId === 'canyon') {
    return {
      opacity: env * (isB ? 0.8 : 0.85),
      transform: [{ translateX: sign * Math.sin(p * Math.PI * 2) * (isB ? 5 : 6) }, { translateY: (isB ? 16 : 14) - p * (isB ? 40 : 38) }, { scale: 0.9 + env * (isB ? 0.16 : 0.18) }],
    };
  }
  if (biomeId === 'peaks') {
    return {
      opacity: env * (isB ? 0.82 : 0.88),
      transform: [{ translateX: sign * Math.sin(p * Math.PI * 2) * (isB ? 7 : 8) + (p - 0.5) * (isB ? 8 : 10) }, { translateY: (isB ? -10 : -12) + p * (isB ? 38 : 40) }, { scale: 1 }],
    };
  }
  return {
    opacity: env * (isB ? 0.65 : 0.72),
    transform: [{ translateX: (p - 0.5) * (isB ? 24 : 28) }, { translateY: sign * Math.sin(p * Math.PI * 2) * (isB ? 3.5 : 4) - p * (isB ? 5 : 6) }, { scale: 1 }],
  };
}

const PLANK_LINES: readonly [string, string, string][] = [
  ['76', '48', '0.16'], ['128', '112', '0.15'], ['176', '170', '0.14'],
  ['224', '230', '0.14'], ['272', '288', '0.15'], ['324', '352', '0.16'],
];

const StageBackdrop: React.FC<StageBackdropProps> = memo(function StageBackdrop({
  biomeId, skyColor, inkColor = PAPER.ink, compact = false, hideBottomLip = false, isLive = true,
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = isLive && appActive && !reducedMotion;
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
    const cloudHalfMs = IDLE_LOOP.primePeriodsMs[4];
    const ambientPeriodMs = biomeId === 'summit' ? IDLE_LOOP.primePeriodsMs[1] : biomeId === 'woods' ? IDLE_LOOP.primePeriodsMs[2] : IDLE_LOOP.primePeriodsMs[3];
    cloudDrift.value = -1;
    cloudDrift.value = withRepeat(withSequence(withTiming(1, { duration: cloudHalfMs, easing: EASE.drift }), withTiming(-1, { duration: cloudHalfMs, easing: EASE.drift })), -1);
    ambientPhase.value = 0;
    ambientPhase.value = withRepeat(withTiming(1, { duration: ambientPeriodMs, easing: EASE.linear }), -1, false);
    return () => {
      cancelAnimation(cloudDrift);
      cancelAnimation(ambientPhase);
    };
  }, [running, biomeId, cloudDrift, ambientPhase]);

  const cloudDriftStyle = useAnimatedStyle(() => ({ transform: [{ translateX: cloudDrift.value * 9 }] }));
  const ambientStyleA = useAnimatedStyle(() => computeAmbientFrame(biomeId, ambientPhase.value, running, false));
  const ambientStyleB = useAnimatedStyle(() => computeAmbientFrame(biomeId, ambientPhase.value, running, true));

  const source = BIOME_BACKDROP_ASSETS[biomeId] ?? BIOME_BACKDROP_ASSETS.meadow;
  const cloudsSource = biomeId === 'summit' ? NB3_ENV_ASSETS.stageCloudsNight : NB3_ENV_ASSETS.stageCloudsDay;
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
    <View testID="run-stage-backdrop" pointerEvents="none" style={[st.root, { backgroundColor: skyColor }]}>
      {webBackdropUri ? (
        <img
          src={webBackdropUri}
          alt=""
          data-testid={`stage-backdrop-image-${biomeId}`}
          decoding={webBackdropDecoded ? 'sync' : 'async'}
          draggable={false}
          style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }}
        />
      ) : (
        <Image testID={`stage-backdrop-image-${biomeId}`} source={source} resizeMode="cover" accessibilityIgnoresInvertColors style={st.image} />
      )}

      <Animated.View pointerEvents="none" style={[st.cloudLayer, compact && st.cloudLayerCompact, { opacity: compact ? tune.cloudOpacity * 0.85 : tune.cloudOpacity }, cloudDriftStyle]}>
        <Image testID={`stage-backdrop-clouds-${biomeId}`} source={cloudsSource} resizeMode="contain" accessibilityIgnoresInvertColors style={st.fullSize} />
      </Animated.View>

      <Animated.View testID={`stage-backdrop-ambient-a-${biomeId}`} pointerEvents="none" style={[st.ambientLayer, ambientStyleA]}>
        <BiomeAmbientMotif biomeId={biomeId} variant="a" />
      </Animated.View>
      <Animated.View testID={`stage-backdrop-ambient-b-${biomeId}`} pointerEvents="none" style={[st.ambientLayer, ambientStyleB]}>
        <BiomeAmbientMotif biomeId={biomeId} variant="b" />
      </Animated.View>

      <PaperTextureLayer tone="cream" opacity={0.12} blendMode="soft-light" />

      <Svg width="100%" height="100%" viewBox="0 0 400 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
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
        {!compact && PLANK_LINES.map(([x1, x2, op]) => (
          <Line key={x1} x1={x1} y1="74" x2={x2} y2="100" stroke="#7A542D" strokeOpacity={op} strokeWidth="0.8" />
        ))}
      </Svg>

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
  root: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  image: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  fullSize: { width: '100%', height: '100%' },
  cloudLayer: { position: 'absolute', top: 4, left: -14, right: -14, height: '32%' },
  cloudLayerCompact: { top: 2, height: '30%' },
  ambientLayer: { position: 'absolute', top: 0, left: 0, right: 0, height: '76%' },
  corrugatedEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden', borderTopWidth: 1.25, borderTopColor: 'rgba(84, 56, 28, 0.48)', borderBottomWidth: 1.25, borderBottomColor: 'rgba(56, 36, 16, 0.52)' },
  corrugatedCatchlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(255, 246, 224, 0.42)' },
});

export default StageBackdrop;
