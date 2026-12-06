/**
 * Act 1 → Act 2 Weapon Icon Stamp & Morph Component for NShapes "Dopamine Max".
 *
 * Renders the firing weapon's real `<Icon>` inside a bold papercraft comic
 * medallion directly over the affected card slot, holds briefly so the player
 * unmistakably reads which weapon is hitting the card, and flashes white-hot
 * while imploding into Act 2's physical card break & particle explosion.
 *
 * Strict Guardrails:
 *  - Pure GPU-composited `transform` and `opacity` inside every `useAnimatedStyle`.
 *  - Zero heap allocations (`...`, `new`, `.map`/`.filter`/`.slice`) inside worklets.
 *  - Every `useSharedValue` animation paired with `cancelAnimation(...)` cleanup.
 *  - All durations & delays scaled through `fxMs(...)` for slow-mo & virtual clock sync.
 *  - Under `reduced`, plays a crisp static opacity flash only (zero translation/rotation/bounce).
 *  - `pointerEvents="none"` on every layer so cards underneath stay tappable.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Svg, Circle, Line, Polygon } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { ACCESSIBLE, EASE, STAYS } from '@/utils/motion';
import { fxMs } from '../clock';
import type { Rect } from '../types';

/** Default Act 1 icon-stamp-to-morph duration in ms (synced with Act 2 `explosionDelayMs = 85`). */
export const ACT1_ICON_STAMP_MS = 95;

/** Normalized `[0..1]` phase milestones for the Act 1 anticipation → hold → morph choreography. */
export const WEAPON_ICON_STAMP_PHASES = {
  /** End of snappy anticipation pop-in (`0.00 -> 0.42`, ~40 ms on 95 ms). */
  popEndT: 0.42,
  /** End of crisp readable moving-hold (`0.42 -> 0.74`, ~30 ms on 95 ms). */
  holdEndT: 0.74,
  /** Peak of explosive white-hot morph burst before implosion (`0.74 -> 0.85`, ~10 ms). */
  morphPeakT: 0.85,
  /** End of white-hot morph flash & medallion implosion (`0.85 -> 1.00`, ~15 ms). */
  endT: 1.0,
} as const;

export interface WeaponIconStampProps {
  rect: Rect;
  icon: IconName;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor?: string;
  /** Total Act-1 stamp-to-morph duration in ms (default 95 ms, scaled via fxMs). */
  ms?: number;
  /** Optional stagger delay before stamp appears (ms, scaled via fxMs). */
  delayMs?: number;
  reduced?: boolean;
  testID?: string;
}

const DEFAULT_INK = '#161412';
const WHITE_HOT = '#FFFDF5';
const ON_MOUNT = 1e-4;

// Chamfered 8-sided papercraft medallion geometry inside viewBox `0 0 64 64`
const OUTER_OCTAGON_POINTS = '20.4,4 43.6,4 60,20.4 60,43.6 43.6,60 20.4,60 4,43.6 4,20.4';
const SHADOW_OCTAGON_POINTS = '21.9,6 45.1,6 61.5,22.4 61.5,45.6 45.1,62 21.9,62 5.5,45.6 5.5,22.4';
const INNER_OCTAGON_POINTS = '23.1,10.5 40.9,10.5 53.5,23.1 53.5,40.9 40.9,53.5 23.1,53.5 10.5,40.9 10.5,23.1';

/* -------------------------------------------------------------------------- */
/* Zero-Allocation Pure Scalar Worklet Math (shared by UI thread & unit tests) */
/* -------------------------------------------------------------------------- */

const clamp01 = (v: number): number => {
  'worklet';
  return v < 0 ? 0 : v > 1 ? 1 : v;
};

const lerp = (a: number, b: number, u: number): number => {
  'worklet';
  return a + (b - a) * u;
};

const ramp = (t: number, start: number, end: number): number => {
  'worklet';
  if (end <= start) return t >= end ? 1 : 0;
  return clamp01((t - start) / (end - start));
};

const easeOutCubic = (u: number): number => {
  'worklet';
  const inv = 1 - clamp01(u);
  return 1 - inv * inv * inv;
};

const easeInCubic = (u: number): number => {
  'worklet';
  const c = clamp01(u);
  return c * c * c;
};

/**
 * Medallion scale curve:
 * - `0.00 -> 0.42`: snappy anticipation pop-in `0.28 -> 1.18`
 * - `0.42 -> 0.74`: crisp readable moving-hold `1.18 -> 1.04`
 * - `0.74 -> 0.85`: white-hot morph burst peak `1.04 -> 1.32`
 * - `0.85 -> 1.00`: violent implosion into particles `1.32 -> 0.12`
 */
export const evalStampMedallionScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 1;
  if (t <= 0) return 0.28;
  if (t <= 0.42) {
    return lerp(0.28, 1.18, easeOutCubic(ramp(t, 0, 0.42)));
  }
  if (t <= 0.74) {
    return lerp(1.18, 1.04, easeOutCubic(ramp(t, 0.42, 0.74)));
  }
  if (t <= 0.85) {
    return lerp(1.04, 1.32, easeOutCubic(ramp(t, 0.74, 0.85)));
  }
  return lerp(1.32, 0.12, easeInCubic(ramp(t, 0.85, 1)));
};

/** Medallion opacity curve: rapid pop-in, solid readable hold, snappy morph dissolve. */
export const evalStampMedallionOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (t <= 0 || t >= 1) return 0;
  if (reduced) {
    if (t <= 0.18) return lerp(0, 0.96, ramp(t, 0, 0.18));
    if (t <= 0.76) return 0.96;
    return lerp(0.96, 0, easeInCubic(ramp(t, 0.76, 1)));
  }
  if (t <= 0.14) return lerp(0, 1, easeOutCubic(ramp(t, 0, 0.14)));
  if (t <= 0.82) return 1;
  return lerp(1, 0, easeInCubic(ramp(t, 0.82, 1)));
};

/** Medallion tilt curve: punchy `-8deg -> 0deg` arrival, dead-level hold, crisp morph snap. */
export const evalStampMedallionTiltDeg = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 0;
  if (t <= 0) return -8;
  if (t <= 0.42) return lerp(-8, 0, easeOutCubic(ramp(t, 0, 0.42)));
  if (t <= 0.74) return 0;
  return lerp(0, 8, easeInCubic(ramp(t, 0.74, 1)));
};

/** Expanding outer telegraph ring scale (`secondaryColor`). */
export const evalStampTelegraphScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 1;
  if (t <= 0) return 0.56;
  return lerp(0.56, 1.44, easeOutCubic(ramp(t, 0, 0.8)));
};

/** Expanding outer telegraph ring opacity (`secondaryColor`). */
export const evalStampTelegraphOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (t <= 0 || t >= 1) return 0;
  if (reduced) {
    if (t <= 0.2) return lerp(0, 0.72, ramp(t, 0, 0.2));
    if (t <= 0.7) return 0.72;
    return lerp(0.72, 0, ramp(t, 0.7, 1));
  }
  if (t >= 0.82) return 0;
  if (t <= 0.14) return lerp(0, 0.95, ramp(t, 0, 0.14));
  if (t <= 0.48) return 0.95;
  return lerp(0.95, 0, easeInCubic(ramp(t, 0.48, 0.82)));
};

/** White-hot Act 1 → Act 2 morph flash ring scale (`1.0 -> 1.9` over `0.74 -> 1.00`). */
export const evalStampFlashRingScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t <= 0.74) return 1;
  return lerp(1, 1.9, easeOutCubic(ramp(t, 0.74, 1)));
};

/** White-hot Act 1 → Act 2 morph flash ring opacity (`0.74 -> 1.00`). */
export const evalStampFlashRingOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.74 || t >= 1) return 0;
  if (t <= 0.8) return lerp(0, 1, ramp(t, 0.74, 0.8));
  if (t <= 0.87) return 1;
  return lerp(1, 0, easeInCubic(ramp(t, 0.87, 1)));
};

/** White-hot medallion surface glaze peaking as the weapon icon transforms into particles. */
export const evalStampMorphWashOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.74 || t >= 1) return 0;
  if (t <= 0.85) return lerp(0, 0.92, easeOutCubic(ramp(t, 0.74, 0.85)));
  return lerp(0.92, 0, easeInCubic(ramp(t, 0.85, 1)));
};

export const WeaponIconStamp: React.FC<WeaponIconStampProps> = ({
  rect,
  icon,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor = DEFAULT_INK,
  ms = ACT1_ICON_STAMP_MS,
  delayMs = 0,
  reduced,
  testID = 'weapon-icon-stamp',
}) => {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;

  const w = Math.max(1, Number.isFinite(rect.w) ? rect.w : 1);
  const h = Math.max(1, Number.isFinite(rect.h) ? rect.h : 1);
  const x = Number.isFinite(rect.x) ? rect.x : 0;
  const y = Number.isFinite(rect.y) ? rect.y : 0;

  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : ACT1_ICON_STAMP_MS;
  const safeDelay = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
  const effectiveMs = isReduced ? Math.min(Math.max(60, safeMs), ACCESSIBLE.fadeMs) : safeMs;

  const unit = Math.max(28, Math.min(w, h));
  const medallionSize = Math.round(Math.max(36, Math.min(72, unit * 0.64)));
  const iconSize = Math.round(medallionSize * 0.48);

  const p = useSharedValue(safeDelay > 0 ? 0 : ON_MOUNT);

  useEffect(() => {
    const duration = fxMs(effectiveMs);
    const delay = fxMs(safeDelay);
    const timing = isReduced
      ? withTiming(1, { duration, easing: EASE.linear, ...STAYS })
      : withTiming(1, { duration, easing: EASE.linear });

    if (safeDelay > 0) {
      p.value = 0;
      p.value = withDelay(delay, timing, isReduced ? STAYS.reduceMotion : undefined);
    } else {
      p.value = ON_MOUNT;
      p.value = timing;
    }

    return () => cancelAnimation(p);
  }, [effectiveMs, isReduced, p, safeDelay]);

  const telegraphStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = evalStampTelegraphOpacity(t, isReduced);
    if (isReduced) {
      return { opacity };
    }
    return {
      opacity,
      transform: [{ scale: evalStampTelegraphScale(t, false) }],
    };
  });

  const medallionStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = evalStampMedallionOpacity(t, isReduced);
    if (isReduced) {
      return { opacity };
    }
    return {
      opacity,
      transform: [
        { scale: evalStampMedallionScale(t, false) },
        { rotate: `${evalStampMedallionTiltDeg(t, false)}deg` },
      ],
    };
  });

  const morphWashStyle = useAnimatedStyle(() => ({
    opacity: evalStampMorphWashOpacity(p.value, isReduced),
  }));

  const flashRingStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = evalStampFlashRingOpacity(t, isReduced);
    if (isReduced) {
      return { opacity: 0 };
    }
    return {
      opacity,
      transform: [{ scale: evalStampFlashRingScale(t, false) }],
    };
  });

  return (
    <View
      pointerEvents="none"
      testID={testID}
      style={[st.root, { left: x, top: y, width: w, height: h }]}
    >
      {/* Expanding outer telegraph ring (`secondaryColor` + bold ink edge) */}
      <Animated.View
        pointerEvents="none"
        testID={`${testID}-telegraph`}
        style={[st.layer, { width: medallionSize, height: medallionSize }, telegraphStyle]}
      >
        <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
          <Circle cx="32" cy="32" r="28" fill="none" stroke={inkColor} strokeWidth="5" />
          <Circle cx="32" cy="32" r="28" fill="none" stroke={secondaryColor} strokeWidth="2.6" />
        </Svg>
      </Animated.View>

      {/* Papercraft octagonal comic medallion carrying the real weapon `<Icon>` */}
      <Animated.View
        pointerEvents="none"
        testID={`${testID}-medallion`}
        style={[st.layer, { width: medallionSize, height: medallionSize }, medallionStyle]}
      >
        <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
          {/* Hard papercraft ink shadow plate */}
          <Polygon points={SHADOW_OCTAGON_POINTS} fill={inkColor} opacity={0.42} />
          {/* Saturated weapon-colored octagonal comic bezel with 2.5px ink border */}
          <Polygon
            points={OUTER_OCTAGON_POINTS}
            fill={primaryColor}
            stroke={inkColor}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Luminous `coreColor` inner rim & face well so dark `#161412` icon always pops */}
          <Polygon
            points={INNER_OCTAGON_POINTS}
            fill={coreColor}
            stroke={inkColor}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Crisp comic specular bevel glint */}
          <Line
            x1="13.5"
            y1="16"
            x2="21.5"
            y2="8.5"
            stroke={WHITE_HOT}
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity={0.85}
          />
        </Svg>

        <View pointerEvents="none" style={st.iconCenter}>
          <Icon name={icon} size={iconSize} color={DEFAULT_INK} noShadow />
        </View>

        {/* White-hot morph glaze flashing across the icon right before detonation */}
        <Animated.View pointerEvents="none" style={[st.absFill, morphWashStyle]}>
          <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
            <Polygon points={OUTER_OCTAGON_POINTS} fill={coreColor} stroke={WHITE_HOT} strokeWidth="2" />
          </Svg>
        </Animated.View>
      </Animated.View>

      {/* Act 1 → Act 2 white-hot expanding morph flash ring (`scale 1.0 -> 1.9`) */}
      <Animated.View
        pointerEvents="none"
        testID={`${testID}-flash`}
        style={[st.layer, { width: medallionSize, height: medallionSize }, flashRingStyle]}
      >
        <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
          <Circle cx="32" cy="32" r="26" fill="none" stroke={inkColor} strokeWidth="6" />
          <Circle cx="32" cy="32" r="26" fill="none" stroke={primaryColor} strokeWidth="3.8" />
          <Circle cx="32" cy="32" r="22.5" fill="none" stroke={coreColor} strokeWidth="3" />
          {/* 4 cardinal comic energy sparks heralding the particle explosion */}
          <Line x1="32" y1="2" x2="32" y2="9" stroke={inkColor} strokeWidth="4.4" strokeLinecap="round" />
          <Line x1="32" y1="55" x2="32" y2="62" stroke={inkColor} strokeWidth="4.4" strokeLinecap="round" />
          <Line x1="2" y1="32" x2="9" y2="32" stroke={inkColor} strokeWidth="4.4" strokeLinecap="round" />
          <Line x1="55" y1="32" x2="62" y2="32" stroke={inkColor} strokeWidth="4.4" strokeLinecap="round" />
          <Line x1="32" y1="2.5" x2="32" y2="8.5" stroke={WHITE_HOT} strokeWidth="2.2" strokeLinecap="round" />
          <Line x1="32" y1="55.5" x2="32" y2="61.5" stroke={WHITE_HOT} strokeWidth="2.2" strokeLinecap="round" />
          <Line x1="2.5" y1="32" x2="8.5" y2="32" stroke={WHITE_HOT} strokeWidth="2.2" strokeLinecap="round" />
          <Line x1="55.5" y1="32" x2="61.5" y2="32" stroke={WHITE_HOT} strokeWidth="2.2" strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
};

export default WeaponIconStamp;

const st = StyleSheet.create({
  root: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  layer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  absFill: {
    ...StyleSheet.absoluteFillObject,
  },
  iconCenter: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
