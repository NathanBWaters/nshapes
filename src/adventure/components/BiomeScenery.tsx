/**
 * Layered Nano Banana 3 Cut-Paper Biome Scenery for AdventureMap (all 5 worlds).
 * Strictly <= 3 GPU-composited transforms gated on `isLive && appActive && !reducedMotion`.
 */
import React, { memo, useEffect } from 'react';
import { Image, Platform, StyleSheet, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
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

type MapShape =
  | { k: 'c'; cx: number; cy: number; r: number; f: string; o: number }
  | { k: 's'; cx: number; cy: number; r: number; f: string; o: number }
  | { k: 'p'; pts: string; f: string; o: number }
  | { k: 'd'; d: string; f: string; o: number };

const MAP_ATMOS: Readonly<Record<BiomeId, readonly MapShape[]>> = {
  woods: [
    { k: 'p', pts: '0,30 120,0 240,170 90,190', f: '#FFF7D6', o: 0.11 },
    { k: 'p', pts: '150,240 270,210 360,360 220,390', f: '#F9F0C4', o: 0.1 },
    { k: 'd', d: 'M 64 156 Q 71 150 76 158 Q 69 162 64 156 Z', f: '#C9E39D', o: 0.65 },
    { k: 'd', d: 'M 294 348 Q 301 342 306 350 Q 299 354 294 348 Z', f: '#E5DA8D', o: 0.64 },
  ],
  canyon: [
    { k: 's', cx: 52, cy: 128, r: 4.4, f: '#A5F3FC', o: 0.82 },
    { k: 'c', cx: 306, cy: 238, r: 2.6, f: '#FDE68A', o: 0.78 },
    { k: 's', cx: 64, cy: 356, r: 4.2, f: '#67E8F9', o: 0.78 },
    { k: 'c', cx: 294, cy: 458, r: 2.4, f: '#FCD34D', o: 0.8 },
  ],
  peaks: [
    { k: 's', cx: 58, cy: 118, r: 4.8, f: '#99F6E4', o: 0.86 },
    { k: 'c', cx: 300, cy: 226, r: 2.8, f: '#F5D0FE', o: 0.84 },
    { k: 's', cx: 72, cy: 344, r: 4.4, f: '#E9D5FF', o: 0.86 },
    { k: 'c', cx: 288, cy: 462, r: 2.6, f: '#A7F3D0', o: 0.84 },
  ],
  summit: [
    { k: 's', cx: 54, cy: 108, r: 5.2, f: '#FDE68A', o: 0.9 },
    { k: 's', cx: 302, cy: 224, r: 4.8, f: '#FBCFE8', o: 0.86 },
    { k: 's', cx: 66, cy: 352, r: 5, f: '#FEF08A', o: 0.88 },
    { k: 'c', cx: 308, cy: 456, r: 2.4, f: '#FFFBEB', o: 0.86 },
  ],
  meadow: [
    { k: 'd', d: 'M 28 124 Q 28 112 42 112 Q 50 102 64 108 Q 76 108 80 118 Q 90 118 90 124 Z', f: '#FFFDF8', o: 0.44 },
    { k: 'c', cx: 72, cy: 312, r: 2.3, f: '#FFFBEB', o: 0.72 },
    { k: 'c', cx: 288, cy: 436, r: 2.1, f: '#FEF3C7', o: 0.7 },
  ],
};

const BiomeMapAtmosphereSvg: React.FC<{ biomeId: BiomeId }> = memo(function BiomeMapAtmosphereSvg({ biomeId }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 540" preserveAspectRatio="none">
      {MAP_ATMOS[biomeId].map((s, idx) =>
        s.k === 'c' ? <Circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill={s.f} fillOpacity={s.o} />
          : s.k === 's' ? <Path key={idx} d={mapStarPath(s.cx, s.cy, s.r)} fill={s.f} fillOpacity={s.o} />
            : s.k === 'p' ? <Polygon key={idx} points={s.pts} fill={s.f} fillOpacity={s.o} />
              : <Path key={idx} d={s.d} fill={s.f} fillOpacity={s.o} />
      )}
    </Svg>
  );
});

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
    const breezeHalfMs = IDLE_LOOP.primePeriodsMs[1];
    const ambientPeriodMs = biomeId === 'summit' ? IDLE_LOOP.primePeriodsMs[2] : IDLE_LOOP.primePeriodsMs[3];
    breeze.value = -1;
    breeze.value = withRepeat(withSequence(withTiming(1, { duration: breezeHalfMs, easing: EASE.drift }), withTiming(-1, { duration: breezeHalfMs, easing: EASE.drift })), -1);
    ambient.value = 0;
    ambient.value = withRepeat(withTiming(1, { duration: ambientPeriodMs, easing: EASE.linear }), -1, false);
    return () => {
      cancelAnimation(breeze);
      cancelAnimation(ambient);
    };
  }, [running, biomeId, breeze, ambient]);

  const leftSwayStyle = useAnimatedStyle(() => ({ transform: [{ translateX: breeze.value * 1.4 }] }));
  const rightSwayStyle = useAnimatedStyle(() => ({ transform: [{ translateX: Math.sin(ambient.value * Math.PI * 2) * 1.4 }] }));
  const ambientStyle = useAnimatedStyle(() => {
    if (!running) return { opacity: biomeId === 'summit' ? 0.55 : 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const p = ambient.value;
    if (biomeId === 'summit') {
      const wave = 0.5 + 0.5 * Math.sin(p * Math.PI * 2);
      return { opacity: 0.28 + wave * 0.68, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.96 + wave * 0.06 }] };
    }
    if (biomeId === 'woods') {
      const s = Math.sin(p * Math.PI * 2);
      return { opacity: 0.5 + (0.5 + 0.5 * s) * 0.42, transform: [{ translateX: s * 8 }, { translateY: breeze.value * 2.5 }, { scale: 1 }] };
    }
    const env = Math.sin(p * Math.PI);
    if (biomeId === 'canyon') return { opacity: env * 0.82, transform: [{ translateX: Math.sin(p * Math.PI * 2) * 7 }, { translateY: 18 - p * 44 }, { scale: 1 }] };
    if (biomeId === 'peaks') return { opacity: env * 0.85, transform: [{ translateX: Math.sin(p * Math.PI * 2) * 9 + (p - 0.5) * 10 }, { translateY: -16 + p * 46 }, { scale: 1 }] };
    return { opacity: env * 0.78, transform: [{ translateX: (p - 0.5) * 26 }, { translateY: breeze.value * 2 }, { scale: 1 }] };
  });

  return { leftSwayStyle, rightSwayStyle, ambientStyle };
}

export const BiomeScenery: React.FC<BiomeSceneryProps> = memo(function BiomeScenery({ biome, width, height, isLive = true }) {
  const safeW = Math.max(120, Math.round(width));
  const safeH = Math.max(120, Math.round(height));
  const biomeId = biome.id;
  const { leftSwayStyle, rightSwayStyle, ambientStyle } = useBiomeAmbientMotion(biomeId, isLive);

  const isMeadow = biomeId === 'meadow';
  const worldBundle = isMeadow ? null : NB3_BIOME_MAP_LAYERS[biomeId];
  const baseColor = isMeadow ? '#9CBC68' : worldBundle!.baseColor;
  const bgSource: ImageSourcePropType = isMeadow ? NB3_ASSETS.mapMeadowFullBg : worldBundle!.bg;
  const fgLeft: ImageSourcePropType | undefined = isMeadow ? NB3_ASSETS.mapMeadowFgLeft : worldBundle!.fgLeft;
  const fgRight: ImageSourcePropType | undefined = isMeadow ? NB3_ASSETS.mapMeadowFgRight : worldBundle!.fgRight;

  const bgW = Math.round(safeW * 1.12);
  const bgLeft = -Math.round((bgW - safeW) / 2);
  const tileH = Math.round(bgW / (isMeadow ? NB3_METRICS.meadowFullBgAspect : NB3_ENV_METRICS.mapTileAspect));
  const overlapPx = isMeadow ? 64 : 60;
  const stride = Math.max(isMeadow ? 160 : 140, tileH - overlapPx);
  const tileCount = isMeadow
    ? 1 + Math.min(10, Math.max(0, Math.ceil(Math.max(0, safeH - tileH) / stride)))
    : Math.min(14, Math.max(1, Math.ceil(Math.max(1, safeH - overlapPx) / stride)));
  const bgIndices = Array.from({ length: tileCount }, (_, i) => tileCount - 1 - i);

  const fgTileH = Math.round(safeW / (isMeadow ? NB3_METRICS.meadowFgAspect : NB3_ENV_METRICS.mapTileAspect));
  const fgBaseBottom = isMeadow ? (safeH >= fgTileH + 200 ? 180 : 0) : (safeH >= fgTileH + 120 ? 120 : 0);
  const showUpperFg = !isMeadow && safeH > fgBaseBottom + fgTileH + 220;
  const upperFgBottom = fgBaseBottom + fgTileH + 90;

  const fgSides = [
    { key: 'left', primary: fgLeft, upper: fgRight, sway: leftSwayStyle },
    { key: 'right', primary: fgRight, upper: fgLeft, sway: rightSwayStyle },
  ] as const;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, st.root, { backgroundColor: baseColor }]} testID={`biome-scenery-${biomeId}`}>
      {bgIndices.map(idx => (
        <View
          key={`bg-${idx}`}
          pointerEvents="none"
          style={[st.layerBase, { left: bgLeft, width: bgW, height: tileH, bottom: idx * stride }, idx < tileCount - 1 && TOP_FEATHERED_MASK]}
        >
          <Image source={bgSource} resizeMode="stretch" accessibilityIgnoresInvertColors style={[st.imgFill, idx % 2 === 1 && st.mirrored]} />
        </View>
      ))}

      {fgSides.map(side =>
        side.primary ? (
          <Animated.View key={side.key} pointerEvents="none" style={[StyleSheet.absoluteFill, st.fgGroup, side.sway]}>
            <View pointerEvents="none" style={[st.fgLayer, { width: safeW, height: fgTileH, bottom: fgBaseBottom }]}>
              <Image source={side.primary} resizeMode="stretch" accessibilityIgnoresInvertColors style={st.imgFill} />
            </View>
            {showUpperFg && side.upper && (
              <View pointerEvents="none" style={[st.fgLayer, { width: safeW, height: fgTileH, bottom: upperFgBottom }]}>
                <Image source={side.upper} resizeMode="stretch" accessibilityIgnoresInvertColors style={[st.imgFill, st.mirrored]} />
              </View>
            )}
          </Animated.View>
        ) : null
      )}

      <Animated.View testID={`biome-ambient-${biomeId}`} pointerEvents="none" style={[st.ambientLayer, ambientStyle]}>
        <BiomeMapAtmosphereSvg biomeId={biomeId} />
      </Animated.View>
    </View>
  );
});

const st = StyleSheet.create({
  root: { overflow: 'hidden' },
  layerBase: { position: 'absolute', left: 0 },
  fgGroup: { zIndex: 2 },
  fgLayer: { position: 'absolute', left: 0 },
  ambientLayer: { ...StyleSheet.absoluteFillObject, zIndex: 3 },
  imgFill: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  mirrored: { transform: [{ scaleX: -1 }] },
});

export default BiomeScenery;
