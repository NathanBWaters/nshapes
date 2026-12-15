/**
 * Act 1 -> Act 2 Weapon Icon Stamp & Morph Component for TrioEvo "Dopamine Max".
 *
 * Pure GPU `transform`/`opacity` worklets, zero worklet allocations, `cancelAnimation`
 * cleanup, `fxMs` timing sync, reduced-motion static opacity fade, `pointerEvents="none"`.
 */
import React, { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { Svg, Circle, Path, Polygon } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { resolveWeaponArtId } from '@/components/weapons/weaponMeta';
import type { WeaponRarity } from '@/types';
import { ACCESSIBLE, EASE, STAYS } from '@/utils/motion';
import { fxMs } from '../clock';
import type { Rect } from '../types';

export const ACT1_ICON_STAMP_MS = 95;
export const TOP_ICON_STAMP_MS = 235;
export type WeaponIconStampVariant = 'morph' | 'over-particles';

export const WEAPON_ICON_STAMP_PHASES = {
  popEndT: 0.42,
  holdEndT: 0.74,
  morphPeakT: 0.85,
  endT: 1.0,
} as const;

export const TOP_ICON_STAMP_PHASES = {
  popPeakT: 0.18,
  act2BurstT: 0.36,
  recoilPeakT: 0.42,
  exitStartT: 0.79,
  exitPeakT: 0.87,
  endT: 1.0,
} as const;

export interface WeaponIconStampProps {
  rect: Rect;
  weaponName?: string | null;
  weaponRarity?: WeaponRarity;
  icon?: IconName;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor?: string;
  variant?: WeaponIconStampVariant;
  ms?: number;
  delayMs?: number;
  reduced?: boolean;
  testID?: string;
}

const DEFAULT_INK = '#161412';
const WHITE_HOT = '#FFF8E4';
const PAPER_SHADOW = 'rgba(55, 32, 12, 0.34)';
const PAPER_TIER_SHADOW = 'rgba(55, 32, 12, 0.32)';
const ON_MOUNT = 1e-4;

const starPoints = (spikes: number, outerR: number, innerR: number, cx = 32, cy = 32, phaseRad = 0): string => {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (Math.PI * i) / spikes - Math.PI / 2 + phaseRad;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
};

type StarLayer = readonly [spikes: number, outerR: number, innerR: number, cx: number, cy: number, phase: number, fill: string];

const StarburstSvg: React.FC<{ size: number; layers: readonly StarLayer[] }> = ({ size, layers }) => (
  <Svg width={size} height={size} viewBox="0 0 64 64" pointerEvents="none">
    {layers.map(([sp, oR, iR, cx, cy, ph, fill], i) => (
      <Polygon key={i} points={starPoints(sp, oR, iR, cx, cy, ph)} fill={fill} />
    ))}
  </Svg>
);

const FLASH_STAR_LAYERS: readonly StarLayer[] = [
  [11, 31, 16.5, 34, 34.8, 0, PAPER_SHADOW], [11, 31, 16.5, 32, 32, 0, WHITE_HOT],
  [11, 27.5, 14.5, 33.4, 34.1, 0, PAPER_TIER_SHADOW], [11, 27.5, 14.5, 32, 32, 0, '#C93B36'],
  [9, 22.5, 11.2, 33, 33.5, 0.22, PAPER_TIER_SHADOW], [9, 22.5, 11.2, 32, 32, 0.22, '#EE832B'],
  [7, 15.8, 7.8, 32.6, 33, -0.16, PAPER_TIER_SHADOW], [7, 15.8, 7.8, 32, 32, -0.16, '#FCE172'],
];

/* ─── Zero-Allocation Scalar Worklet Curves ───────────────────────────────── */

const clamp01 = (v: number): number => { 'worklet'; return v < 0 ? 0 : v > 1 ? 1 : v; };
const lerp = (a: number, b: number, u: number): number => { 'worklet'; return a + (b - a) * u; };
const ramp = (t: number, s: number, e: number): number => { 'worklet'; return e <= s ? (t >= e ? 1 : 0) : clamp01((t - s) / (e - s)); };
const easeOutCubic = (u: number): number => { 'worklet'; const inv = 1 - clamp01(u); return 1 - inv * inv * inv; };
const easeInCubic = (u: number): number => { 'worklet'; const c = clamp01(u); return c * c * c; };
const trapFade = (t: number, tIn: number, tHold: number, tEnd: number, peak: number, easeIn = false, easeOut = true): number => {
  'worklet';
  if (t <= 0 || t >= tEnd) return 0;
  if (t <= tIn) return lerp(0, peak, easeIn ? easeOutCubic(ramp(t, 0, tIn)) : ramp(t, 0, tIn));
  if (t <= tHold) return peak;
  return lerp(peak, 0, easeOut ? easeInCubic(ramp(t, tHold, tEnd)) : ramp(t, tHold, tEnd));
};

export const evalStampMedallionScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 1;
  if (t <= 0) return 0.28;
  if (t <= 0.42) return lerp(0.28, 1.18, easeOutCubic(ramp(t, 0, 0.42)));
  if (t <= 0.74) return lerp(1.18, 1.04, easeOutCubic(ramp(t, 0.42, 0.74)));
  if (t <= 0.85) return lerp(1.04, 1.32, easeOutCubic(ramp(t, 0.74, 0.85)));
  return lerp(1.32, 0.12, easeInCubic(ramp(t, 0.85, 1)));
};

export const evalStampMedallionOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  return reduced ? trapFade(t, 0.18, 0.76, 1, 0.96) : trapFade(t, 0.14, 0.82, 1, 1, true);
};

export const evalStampMedallionTiltDeg = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 0;
  if (t <= 0) return -8;
  if (t <= 0.42) return lerp(-8, 0, easeOutCubic(ramp(t, 0, 0.42)));
  return t <= 0.74 ? 0 : lerp(0, 8, easeInCubic(ramp(t, 0.74, 1)));
};

export const evalStampTelegraphScale = (t: number, reduced: boolean): number => {
  'worklet';
  return reduced ? 1 : t <= 0 ? 0.56 : lerp(0.56, 1.44, easeOutCubic(ramp(t, 0, 0.8)));
};

export const evalStampTelegraphOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  return reduced ? trapFade(t, 0.2, 0.7, 1, 0.72, false, false) : trapFade(t, 0.14, 0.48, 0.82, 0.95);
};

export const evalStampFlashRingScale = (t: number, reduced: boolean): number => {
  'worklet';
  return reduced || t <= 0.74 ? 1 : lerp(1, 1.9, easeOutCubic(ramp(t, 0.74, 1)));
};

export const evalStampFlashRingOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.74 || t >= 1) return 0;
  if (t <= 0.8) return lerp(0, 1, ramp(t, 0.74, 0.8));
  return t <= 0.87 ? 1 : lerp(1, 0, easeInCubic(ramp(t, 0.87, 1)));
};

export const evalStampMorphWashOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.74 || t >= 1) return 0;
  return t <= 0.85 ? lerp(0, 0.92, easeOutCubic(ramp(t, 0.74, 0.85))) : lerp(0.92, 0, easeInCubic(ramp(t, 0.85, 1)));
};

export const evalTopStampScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 1;
  if (t <= 0) return 0.28;
  if (t <= 0.18) return lerp(0.28, 1.18, easeOutCubic(ramp(t, 0, 0.18)));
  if (t <= 0.36) return lerp(1.18, 1.05, easeOutCubic(ramp(t, 0.18, 0.36)));
  if (t <= 0.42) return lerp(1.05, 1.24, easeOutCubic(ramp(t, 0.36, 0.42)));
  if (t <= 0.79) return lerp(1.24, 1.08, easeOutCubic(ramp(t, 0.42, 0.79)));
  if (t <= 0.87) return lerp(1.08, 1.28, easeOutCubic(ramp(t, 0.79, 0.87)));
  return lerp(1.28, 0.18, easeInCubic(ramp(t, 0.87, 1)));
};

export const evalTopStampOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  return reduced ? trapFade(t, 0.12, 0.82, 1, 0.96) : trapFade(t, 0.08, 0.79, 1, 1, true);
};

export const evalTopStampTiltDeg = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 0;
  if (t <= 0) return -8;
  if (t <= 0.18) return lerp(-8, 0, easeOutCubic(ramp(t, 0, 0.18)));
  if (t <= 0.36) return 0;
  if (t <= 0.44) return lerp(0, 3.5, easeOutCubic(ramp(t, 0.36, 0.44)));
  if (t <= 0.62) return lerp(3.5, 0, easeOutCubic(ramp(t, 0.44, 0.62)));
  return t <= 0.79 ? 0 : lerp(0, 8, easeInCubic(ramp(t, 0.79, 1)));
};

export const evalTopStampTelegraphScale = (t: number, reduced: boolean): number => {
  'worklet';
  return reduced ? 1 : t <= 0 ? 0.56 : lerp(0.56, 1.48, easeOutCubic(ramp(t, 0, 0.38)));
};

export const evalTopStampTelegraphOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  return reduced ? trapFade(t, 0.12, 0.76, 1, 0.72, false, false) : trapFade(t, 0.08, 0.24, 0.4, 0.95);
};

export const evalTopStampHaloScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t <= 0.36) return 1;
  if (t <= 0.48) return lerp(1, 1.38, easeOutCubic(ramp(t, 0.36, 0.48)));
  if (t <= 0.79) return lerp(1.38, 1.24, easeOutCubic(ramp(t, 0.48, 0.79)));
  return lerp(1.24, 1.56, easeOutCubic(ramp(t, 0.79, 1)));
};

export const evalTopStampHaloOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.36 || t >= 1) return 0;
  if (t <= 0.42) return lerp(0, 0.96, easeOutCubic(ramp(t, 0.36, 0.42)));
  if (t <= 0.79) return lerp(0.96, 0.72, ramp(t, 0.42, 0.79));
  return lerp(0.72, 0, easeInCubic(ramp(t, 0.79, 1)));
};

export const evalTopStampFlashRingScale = (t: number, reduced: boolean): number => {
  'worklet';
  return reduced || t <= 0.36 ? 1 : lerp(1, 1.95, easeOutCubic(ramp(t, 0.36, 0.6)));
};

export const evalTopStampFlashRingOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.36 || t >= 0.6) return 0;
  if (t <= 0.41) return lerp(0, 1, ramp(t, 0.36, 0.41));
  return t <= 0.46 ? 1 : lerp(1, 0, easeInCubic(ramp(t, 0.46, 0.6)));
};

export const evalTopStampMorphWashOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.79 || t >= 1) return 0;
  return t <= 0.87 ? lerp(0, 0.55, easeOutCubic(ramp(t, 0.79, 0.87))) : lerp(0.55, 0, easeInCubic(ramp(t, 0.87, 1)));
};

const CrownMedallionSvg: React.FC<{ size: number }> = ({ size }) => (
  <Svg width={size} height={size} viewBox="0 0 64 64" pointerEvents="none">
    <Polygon points={starPoints(12, 30.8, 19.2, 34.6, 35.6)} fill="rgba(48, 28, 12, 0.42)" />
    <Polygon points={starPoints(12, 30.8, 19.2, 32, 32)} fill={WHITE_HOT} stroke="#8C5A0B" strokeWidth="1.5" strokeLinejoin="round" />
    <Polygon points={starPoints(12, 28.2, 17.2, 33.2, 34)} fill="rgba(78, 46, 8, 0.36)" />
    <Polygon points={starPoints(12, 28.2, 17.2, 32, 32)} fill="#D4951C" stroke="#8C5A0B" strokeWidth="1.35" strokeLinejoin="round" />
    <Polygon points={starPoints(12, 25.4, 15.6, 32, 32, 0.13)} fill="#FFE169" />
    <Circle cx="33.4" cy="34.2" r="16.4" fill="rgba(78, 46, 8, 0.36)" />
    <Circle cx="32" cy="32" r="16.4" fill="#B6760E" stroke="#8C5A0B" strokeWidth="1.5" />
    <Circle cx="32" cy="32" r="14.2" fill="#F2BE36" />
    <Circle cx="32" cy="32" r="12.6" fill="#FFE169" opacity="0.45" />
    <Path d="M21.2 26.2 A12.4 12.4 0 0 1 39.8 21.2" fill="none" stroke="#FFF8D0" strokeWidth="2.4" strokeLinecap="round" />
    <Path d="M23.2 40.8 L21.2 28.2 L28 33.2 L33.2 24.8 L38.4 33.2 L45.2 28.2 L43.2 40.8 Z" fill="rgba(96, 54, 6, 0.5)" />
    <Path d="M22 39.2 L20 26.5 L26.8 31.6 L32 23 L37.2 31.6 L44 26.5 L42 39.2 Z" fill="#FFE169" stroke="#8C5A0B" strokeWidth="1.4" strokeLinejoin="round" />
    <Path d="M23 38 L21.5 28.4 L27 32.4 L32 25.2 L37 32.4 L42.5 28.4 L41 38 Z" fill="#D4951C" />
    <Path d="M22.6 36 L41.4 36 L41 39.2 L23 39.2 Z" fill="#A96B0A" />
    <Circle cx="32" cy="33.4" r="2.2" fill="#C93B36" stroke="#8C5A0B" strokeWidth="0.9" />
    <Circle cx="26.2" cy="34.4" r="1.45" fill="#FFF8D0" />
    <Circle cx="37.8" cy="34.4" r="1.45" fill="#FFF8D0" />
  </Svg>
);

export const WeaponIconStamp: React.FC<WeaponIconStampProps> = memo(function WeaponIconStamp({
  rect, weaponName, icon, primaryColor, secondaryColor, coreColor,
  variant = 'morph', ms, delayMs = 0, reduced, testID = 'weapon-icon-stamp',
}) {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;
  const isOver = variant === 'over-particles';
  const artWeaponId = resolveWeaponArtId(weaponName);
  const showWeaponArt = Boolean(artWeaponId);
  const isCrown = !showWeaponArt && (icon === 'lorc/crown-coin' || icon === 'lorc/crown');

  const w = Math.max(1, Number.isFinite(rect.w) ? rect.w : 1);
  const h = Math.max(1, Number.isFinite(rect.h) ? rect.h : 1);
  const x = Number.isFinite(rect.x) ? rect.x : 0;
  const y = Number.isFinite(rect.y) ? rect.y : 0;

  const defaultMs = isOver ? TOP_ICON_STAMP_MS : ACT1_ICON_STAMP_MS;
  const safeMs = ms !== undefined && Number.isFinite(ms) && ms > 0 ? ms : defaultMs;
  const safeDelay = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
  const effectiveMs = isReduced
    ? Math.min(Math.max(60, safeMs), ACCESSIBLE.fadeMs)
    : isOver && safeMs === TOP_ICON_STAMP_MS ? 920 : safeMs;

  const unit = Math.max(28, Math.min(w, h));
  const medallionSize = Math.round(showWeaponArt ? Math.max(48, Math.min(82, unit * 0.78)) : Math.max(44, Math.min(78, unit * 0.72)));
  const artworkSize = Math.round(medallionSize * 0.88);
  const iconSize = Math.round(medallionSize * 0.48);

  const p = useSharedValue(safeDelay > 0 ? 0 : ON_MOUNT);
  useEffect(() => {
    const duration = fxMs(effectiveMs);
    const timing = isReduced
      ? withTiming(1, { duration, easing: EASE.linear, ...STAYS })
      : withTiming(1, { duration, easing: EASE.linear });
    if (safeDelay > 0) {
      p.value = 0;
      p.value = withDelay(fxMs(safeDelay), timing, isReduced ? STAYS.reduceMotion : undefined);
    } else {
      p.value = ON_MOUNT;
      p.value = timing;
    }
    return () => cancelAnimation(p);
  }, [effectiveMs, isReduced, p, safeDelay]);

  const telegraphStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = isOver ? evalTopStampTelegraphOpacity(t, isReduced) : evalStampTelegraphOpacity(t, isReduced);
    return isReduced ? { opacity } : { opacity, transform: [{ scale: isOver ? evalTopStampTelegraphScale(t, false) : evalStampTelegraphScale(t, false) }] };
  });

  const haloStyle = useAnimatedStyle(() => {
    if (!isOver || isReduced) return { opacity: 0, transform: [{ scale: 1 }] };
    return { opacity: evalTopStampHaloOpacity(p.value, false), transform: [{ scale: evalTopStampHaloScale(p.value, false) }] };
  });

  const medallionStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = isOver ? evalTopStampOpacity(t, isReduced) : evalStampMedallionOpacity(t, isReduced);
    if (isReduced) return { opacity };
    return {
      opacity,
      transform: [
        { scale: isOver ? evalTopStampScale(t, false) : evalStampMedallionScale(t, false) },
        { rotate: `${isOver ? evalTopStampTiltDeg(t, false) : evalStampMedallionTiltDeg(t, false)}deg` },
      ],
    };
  });

  const morphWashStyle = useAnimatedStyle(() => ({
    opacity: isOver ? evalTopStampMorphWashOpacity(p.value, isReduced) : evalStampMorphWashOpacity(p.value, isReduced),
  }));

  const flashRingStyle = useAnimatedStyle(() => {
    if (isReduced) return { opacity: 0 };
    const t = p.value;
    return {
      opacity: isOver ? evalTopStampFlashRingOpacity(t, false) : evalStampFlashRingOpacity(t, false),
      transform: [{ scale: isOver ? evalTopStampFlashRingScale(t, false) : evalStampFlashRingScale(t, false) }],
    };
  });

  const layerBox = { width: medallionSize, height: medallionSize };
  const flashRingNode = (
    <Animated.View pointerEvents="none" testID={`${testID}-flash`} style={[st.layer, layerBox, flashRingStyle]}>
      <StarburstSvg size={medallionSize} layers={FLASH_STAR_LAYERS} />
    </Animated.View>
  );

  const telegraphLayers: StarLayer[] = [
    [10, 30, 18.5, 33.8, 34.6, 0.14, PAPER_SHADOW],
    [10, 30, 18.5, 32, 32, 0.14, WHITE_HOT],
    [10, 26.2, 15.6, 32, 32, 0.14, isCrown ? '#E2A826' : '#C93B36'],
    [8, 20.5, 11.5, 32, 32, -0.18, isCrown ? '#FCE172' : secondaryColor || '#EE832B'],
  ];
  const haloLayers: StarLayer[] = [
    [12, 31, 18, 33.8, 34.6, 0, PAPER_SHADOW],
    [12, 31, 18, 32, 32, 0, WHITE_HOT],
    [12, 27.5, 15.5, 33.2, 33.9, 0, PAPER_TIER_SHADOW],
    [12, 27.5, 15.5, 32, 32, 0, isCrown ? '#D4941A' : '#EE832B'],
    [9, 21.5, 11.5, 32, 32, 0.24, '#FCE172'],
  ];

  return (
    <View pointerEvents="none" testID={testID} style={[st.root, { left: x, top: y, width: w, height: h }]}>
      <Animated.View pointerEvents="none" testID={`${testID}-telegraph`} style={[st.layer, layerBox, telegraphStyle]}>
        <StarburstSvg size={medallionSize} layers={telegraphLayers} />
      </Animated.View>

      {isOver && (
        <Animated.View pointerEvents="none" testID={`${testID}-halo`} style={[st.layer, layerBox, haloStyle]}>
          <StarburstSvg size={medallionSize} layers={haloLayers} />
        </Animated.View>
      )}
      {isOver && flashRingNode}

      <Animated.View pointerEvents="none" testID={`${testID}-medallion`} style={[st.layer, layerBox, medallionStyle]}>
        {isCrown ? <CrownMedallionSvg size={medallionSize} /> : (
          <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
            <Circle cx="34.4" cy="35.6" r={showWeaponArt ? '26.5' : '27'} fill="rgba(48, 28, 12, 0.42)" />
            <Circle cx="32" cy="32" r={showWeaponArt ? '26.5' : '27'} fill={WHITE_HOT} stroke="#6E4A24" strokeWidth="1.4" />
            {showWeaponArt ? (
              <Circle cx="32" cy="32" r="23.2" fill="#FAF1DE" />
            ) : (
              <>
                <Circle cx="32" cy="32" r="24" fill={primaryColor} />
                <Circle cx="32" cy="32" r="19.5" fill={coreColor || WHITE_HOT} />
              </>
            )}
          </Svg>
        )}

        <View pointerEvents="none" style={st.iconCenter}>
          {showWeaponArt && artWeaponId ? (
            <View pointerEvents="none" testID={`${testID}-weapon-artwork`} accessibilityLabel={weaponName!} style={{ width: artworkSize, height: artworkSize }}>
              <WeaponArtIcon weaponId={artWeaponId} fallbackIcon={icon} size={artworkSize} />
            </View>
          ) : !isCrown && icon ? (
            <Icon name={icon} size={iconSize} color={DEFAULT_INK} noShadow />
          ) : null}
        </View>

        {!isOver && (
          <Animated.View pointerEvents="none" style={[st.absFill, morphWashStyle]}>
            <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
              <Polygon points={starPoints(8, 28, 16, 32, 32)} fill={coreColor || WHITE_HOT} />
            </Svg>
          </Animated.View>
        )}
      </Animated.View>

      {!isOver && flashRingNode}
    </View>
  );
}, (a, b) =>
  a.weaponName === b.weaponName && a.weaponRarity === b.weaponRarity && a.icon === b.icon &&
  a.primaryColor === b.primaryColor && a.secondaryColor === b.secondaryColor &&
  a.coreColor === b.coreColor && a.inkColor === b.inkColor && a.variant === b.variant &&
  a.ms === b.ms && a.delayMs === b.delayMs && a.reduced === b.reduced && a.testID === b.testID &&
  a.rect.x === b.rect.x && a.rect.y === b.rect.y && a.rect.w === b.rect.w && a.rect.h === b.rect.h,
);

export default WeaponIconStamp;

const st = StyleSheet.create({
  root: { position: 'absolute', zIndex: 90, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  layer: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  absFill: { ...StyleSheet.absoluteFillObject },
  iconCenter: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
