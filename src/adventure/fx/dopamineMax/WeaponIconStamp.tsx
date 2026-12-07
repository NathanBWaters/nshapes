/**
 * Act 1 → Act 2 Weapon Icon Stamp & Morph Component for NShapes "Dopamine Max".
 *
 * Renders the firing weapon's real colorful `<WeaponArtwork>` SVG (the exact
 * relic artwork shown on the weapon belt, Armory, and WeaponExplainer) inside
 * a crisp comic-sticker circular backing directly over the affected card slot,
 * falling back to `<Icon>` strictly for non-weapon fighter passives / events.
 * Holds clearly above erupting particles (`variant="over-particles"`) or
 * flashes white-hot into Act 2's physical card break (`variant="morph"`).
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
import { Svg, Circle, Line } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { WeaponArtwork, hasWeaponArtwork } from '@/components/weapons/WeaponArtwork';
import type { WeaponRarity } from '@/types';
import { ACCESSIBLE, EASE, STAYS } from '@/utils/motion';
import { fxMs } from '../clock';
import type { Rect } from '../types';

/** Default Act 1 icon-stamp-to-morph duration in ms (synced with Act 2 `explosionDelayMs = 85`). */
export const ACT1_ICON_STAMP_MS = 95;

/** Default top-stacked over-particles duration in ms (holds bold & opaque while Act 2 erupts from behind). */
export const TOP_ICON_STAMP_MS = 235;

export type WeaponIconStampVariant = 'morph' | 'over-particles';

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

/** Normalized `[0..1]` phase milestones for the top-stacked `'over-particles'` curve (`235 ms`). */
export const TOP_ICON_STAMP_PHASES = {
  /** Peak of snappy Act-1 anticipation pop-in (`0.00 -> 0.18`, ~42 ms on 235 ms). */
  popPeakT: 0.18,
  /** Exact Act-2 particle eruption beat (`85 ms / 235 ms ≈ 0.36`). */
  act2BurstT: 0.36,
  /** Peak of punchy burst-recoil pulse as particles erupt behind the icon (`~99 ms`). */
  recoilPeakT: 0.42,
  /** End of 100%-opaque over-particles hold (`185 ms / 235 ms ≈ 0.79`). */
  exitStartT: 0.79,
  /** Peak of snappy exit pop before dissolve (`~204 ms`). */
  exitPeakT: 0.87,
  /** End of exit pop-dissolve (`235 ms`). */
  endT: 1.0,
} as const;

export interface WeaponIconStampProps {
  rect: Rect;
  /** Canonical weapon name matching `<WeaponArtwork>` (used for all 60 weapons & evolutions). */
  weaponName?: string | null;
  /** Weapon rarity tint forwarded to `<WeaponArtwork>` (evolutions use `'legendary'`). */
  weaponRarity?: WeaponRarity;
  /** Fallback monochrome `ICON_REGISTRY` icon for non-weapon procs (passives, board events). */
  icon?: IconName;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor?: string;
  /**
   * Presentation variant:
   * - `'morph'` (default): Act 1 stamp that flashes white-hot and implodes into Act 2 (`95 ms`).
   * - `'over-particles'`: Stays 100% opaque on top while Act 2 particles erupt from behind (`235 ms`).
   */
  variant?: WeaponIconStampVariant;
  /** Total stamp duration in ms (defaults to `95` for `'morph'`, `235` for `'over-particles'`, scaled via fxMs). */
  ms?: number;
  /** Optional stagger delay before stamp appears (ms, scaled via fxMs). */
  delayMs?: number;
  reduced?: boolean;
  testID?: string;
}

const DEFAULT_INK = '#161412';
const WHITE_HOT = '#FFFDF5';
const ON_MOUNT = 1e-4;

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

/* -------------------------------------------------------------------------- */
/* Top-Stacked `'over-particles'` Scalar Worklet Curves (`235 ms`)            */
/* -------------------------------------------------------------------------- */

/**
 * Top-stacked medallion scale curve (`variant="over-particles"`):
 * - `0.00 -> 0.18`: snappy anticipation pop-in `0.28 -> 1.18`
 * - `0.18 -> 0.36`: crisp settle `1.18 -> 1.05` before Act 2 explodes at `85 ms`
 * - `0.36 -> 0.42`: punchy burst-recoil pulse `1.05 -> 1.24` as particles erupt behind
 * - `0.42 -> 0.79`: bold authoritative hold `1.24 -> 1.08` on top of particles
 * - `0.79 -> 0.87`: snappy exit pop `1.08 -> 1.28`
 * - `0.87 -> 1.00`: crisp implode vanish `1.28 -> 0.18`
 */
export const evalTopStampScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 1;
  if (t <= 0) return 0.28;
  if (t <= 0.18) {
    return lerp(0.28, 1.18, easeOutCubic(ramp(t, 0, 0.18)));
  }
  if (t <= 0.36) {
    return lerp(1.18, 1.05, easeOutCubic(ramp(t, 0.18, 0.36)));
  }
  if (t <= 0.42) {
    return lerp(1.05, 1.24, easeOutCubic(ramp(t, 0.36, 0.42)));
  }
  if (t <= 0.79) {
    return lerp(1.24, 1.08, easeOutCubic(ramp(t, 0.42, 0.79)));
  }
  if (t <= 0.87) {
    return lerp(1.08, 1.28, easeOutCubic(ramp(t, 0.79, 0.87)));
  }
  return lerp(1.28, 0.18, easeInCubic(ramp(t, 0.87, 1)));
};

/**
 * Top-stacked medallion opacity curve: rapid pop-in, **100% opaque (`1.0`)**
 * across the entire `0.36..0.79` Act-2 particle eruption window, then crisp dissolve.
 */
export const evalTopStampOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (t <= 0 || t >= 1) return 0;
  if (reduced) {
    if (t <= 0.12) return lerp(0, 0.96, ramp(t, 0, 0.12));
    if (t <= 0.82) return 0.96;
    return lerp(0.96, 0, easeInCubic(ramp(t, 0.82, 1)));
  }
  if (t <= 0.08) return lerp(0, 1, easeOutCubic(ramp(t, 0, 0.08)));
  if (t <= 0.79) return 1;
  return lerp(1, 0, easeInCubic(ramp(t, 0.79, 1)));
};

/** Top-stacked medallion tilt curve (`-8deg -> 0deg`, subtle recoil kick at `0.36`, crisp exit snap). */
export const evalTopStampTiltDeg = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 0;
  if (t <= 0) return -8;
  if (t <= 0.18) return lerp(-8, 0, easeOutCubic(ramp(t, 0, 0.18)));
  if (t <= 0.36) return 0;
  if (t <= 0.44) return lerp(0, 3.5, easeOutCubic(ramp(t, 0.36, 0.44)));
  if (t <= 0.62) return lerp(3.5, 0, easeOutCubic(ramp(t, 0.44, 0.62)));
  if (t <= 0.79) return 0;
  return lerp(0, 8, easeInCubic(ramp(t, 0.79, 1)));
};

/** Outer anticipation telegraph ring scale (`0.00 -> 0.38`, BEFORE Act 2 explodes). */
export const evalTopStampTelegraphScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced) return 1;
  if (t <= 0) return 0.56;
  return lerp(0.56, 1.48, easeOutCubic(ramp(t, 0, 0.38)));
};

/** Outer anticipation telegraph ring opacity (`0.00 -> 0.40`, clears as Act 2 erupts). */
export const evalTopStampTelegraphOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (t <= 0 || t >= 1) return 0;
  if (reduced) {
    if (t <= 0.12) return lerp(0, 0.72, ramp(t, 0, 0.12));
    if (t <= 0.76) return 0.72;
    return lerp(0.72, 0, ramp(t, 0.76, 1));
  }
  if (t >= 0.4) return 0;
  if (t <= 0.08) return lerp(0, 0.95, ramp(t, 0, 0.08));
  if (t <= 0.24) return 0.95;
  return lerp(0.95, 0, easeInCubic(ramp(t, 0.24, 0.4)));
};

/** Radial contrast halo rim scale BEHIND the ink border (`0.36 -> 1.00`) over dense particles. */
export const evalTopStampHaloScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t <= 0.36) return 1;
  if (t <= 0.48) return lerp(1, 1.38, easeOutCubic(ramp(t, 0.36, 0.48)));
  if (t <= 0.79) return lerp(1.38, 1.24, easeOutCubic(ramp(t, 0.48, 0.79)));
  return lerp(1.24, 1.56, easeOutCubic(ramp(t, 0.79, 1)));
};

/** Radial contrast halo rim opacity BEHIND the ink border (`0.36 -> 1.00`). */
export const evalTopStampHaloOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.36 || t >= 1) return 0;
  if (t <= 0.42) return lerp(0, 0.96, easeOutCubic(ramp(t, 0.36, 0.42)));
  if (t <= 0.79) return lerp(0.96, 0.72, ramp(t, 0.42, 0.79));
  return lerp(0.72, 0, easeInCubic(ramp(t, 0.79, 1)));
};

/** Act-2 eruption shock ring bursting out from behind the medallion (`0.36 -> 0.60`). */
export const evalTopStampFlashRingScale = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t <= 0.36) return 1;
  return lerp(1, 1.95, easeOutCubic(ramp(t, 0.36, 0.6)));
};

/** Act-2 eruption shock ring opacity (`0.36 -> 0.60`). */
export const evalTopStampFlashRingOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.36 || t >= 0.6) return 0;
  if (t <= 0.41) return lerp(0, 1, ramp(t, 0.36, 0.41));
  if (t <= 0.46) return 1;
  return lerp(1, 0, easeInCubic(ramp(t, 0.46, 0.6)));
};

/** Keeps icon face 100% uncovered throughout `0..0.79`; subtle sheen only on exit pop (`0.79..1.00`). */
export const evalTopStampMorphWashOpacity = (t: number, reduced: boolean): number => {
  'worklet';
  if (reduced || t < 0.79 || t >= 1) return 0;
  if (t <= 0.87) return lerp(0, 0.55, easeOutCubic(ramp(t, 0.79, 0.87)));
  return lerp(0.55, 0, easeInCubic(ramp(t, 0.87, 1)));
};

export const WeaponIconStamp: React.FC<WeaponIconStampProps> = ({
  rect,
  weaponName,
  weaponRarity = 'common',
  icon,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor = DEFAULT_INK,
  variant = 'morph',
  ms,
  delayMs = 0,
  reduced,
  testID = 'weapon-icon-stamp',
}) => {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;
  const isOverParticles = variant === 'over-particles';
  const showWeaponArt = hasWeaponArtwork(weaponName);

  const w = Math.max(1, Number.isFinite(rect.w) ? rect.w : 1);
  const h = Math.max(1, Number.isFinite(rect.h) ? rect.h : 1);
  const x = Number.isFinite(rect.x) ? rect.x : 0;
  const y = Number.isFinite(rect.y) ? rect.y : 0;

  const defaultMs = isOverParticles ? TOP_ICON_STAMP_MS : ACT1_ICON_STAMP_MS;
  const safeMs = ms !== undefined && Number.isFinite(ms) && ms > 0 ? ms : defaultMs;
  const safeDelay = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
  const effectiveMs = isReduced ? Math.min(Math.max(60, safeMs), ACCESSIBLE.fadeMs) : safeMs;

  const unit = Math.max(28, Math.min(w, h));
  const medallionSize = Math.round(
    showWeaponArt
      ? Math.max(44, Math.min(76, unit * 0.72))
      : Math.max(36, Math.min(72, unit * 0.64))
  );
  const artworkSize = Math.round(medallionSize * 0.88);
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
    const opacity = isOverParticles
      ? evalTopStampTelegraphOpacity(t, isReduced)
      : evalStampTelegraphOpacity(t, isReduced);
    if (isReduced) {
      return { opacity };
    }
    return {
      opacity,
      transform: [
        {
          scale: isOverParticles
            ? evalTopStampTelegraphScale(t, false)
            : evalStampTelegraphScale(t, false),
        },
      ],
    };
  });

  const haloStyle = useAnimatedStyle(() => {
    const t = p.value;
    if (!isOverParticles || isReduced) {
      return { opacity: 0, transform: [{ scale: 1 }] };
    }
    return {
      opacity: evalTopStampHaloOpacity(t, false),
      transform: [{ scale: evalTopStampHaloScale(t, false) }],
    };
  });

  const medallionStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = isOverParticles
      ? evalTopStampOpacity(t, isReduced)
      : evalStampMedallionOpacity(t, isReduced);
    if (isReduced) {
      return { opacity };
    }
    return {
      opacity,
      transform: [
        {
          scale: isOverParticles
            ? evalTopStampScale(t, false)
            : evalStampMedallionScale(t, false),
        },
        {
          rotate: `${
            isOverParticles
              ? evalTopStampTiltDeg(t, false)
              : evalStampMedallionTiltDeg(t, false)
          }deg`,
        },
      ],
    };
  });

  const morphWashStyle = useAnimatedStyle(() => ({
    opacity: isOverParticles
      ? evalTopStampMorphWashOpacity(p.value, isReduced)
      : evalStampMorphWashOpacity(p.value, isReduced),
  }));

  const flashRingStyle = useAnimatedStyle(() => {
    const t = p.value;
    const opacity = isOverParticles
      ? evalTopStampFlashRingOpacity(t, isReduced)
      : evalStampFlashRingOpacity(t, isReduced);
    if (isReduced) {
      return { opacity: 0 };
    }
    return {
      opacity,
      transform: [
        {
          scale: isOverParticles
            ? evalTopStampFlashRingScale(t, false)
            : evalStampFlashRingScale(t, false),
        },
      ],
    };
  });

  const flashRingNode = (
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
  );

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

      {/* Over-particles contrast halo rim sitting directly BEHIND the medallion's ink border */}
      {isOverParticles && (
        <Animated.View
          pointerEvents="none"
          testID={`${testID}-halo`}
          style={[st.layer, { width: medallionSize, height: medallionSize }, haloStyle]}
        >
          <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
            <Circle cx="32" cy="32" r="29" fill="none" stroke={inkColor} strokeWidth="7.2" opacity={0.85} />
            <Circle cx="32" cy="32" r="28.5" fill="none" stroke={coreColor} strokeWidth="4.4" />
            <Circle cx="32" cy="32" r="25" fill="none" stroke={WHITE_HOT} strokeWidth="2" opacity={0.9} />
          </Svg>
        </Animated.View>
      )}

      {/* In `'over-particles'` mode, shock ring erupts BEHIND the medallion so the icon stays uncovered */}
      {isOverParticles && flashRingNode}

      {/* Clean comic-sticker circular backing carrying the real `<WeaponArtwork>` SVG (or fallback `<Icon>`) */}
      <Animated.View
        pointerEvents="none"
        testID={`${testID}-medallion`}
        style={[st.layer, { width: medallionSize, height: medallionSize }, medallionStyle]}
      >
        <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
          {/* Soft comic ink drop shadow */}
          <Circle cx="33.5" cy="34" r="28" fill={inkColor} opacity={isOverParticles ? 0.52 : 0.36} />
          {/* Weapon-colored outer ring + crisp comic ink border */}
          <Circle
            cx="32"
            cy="32"
            r="28"
            fill={showWeaponArt ? WHITE_HOT : primaryColor}
            stroke={inkColor}
            strokeWidth={isOverParticles ? '3.4' : '2.8'}
          />
          {showWeaponArt ? (
            <Circle
              cx="32"
              cy="32"
              r="24.5"
              fill={WHITE_HOT}
              stroke={primaryColor}
              strokeWidth="3"
            />
          ) : (
            <Circle
              cx="32"
              cy="32"
              r="21.5"
              fill={coreColor}
              stroke={inkColor}
              strokeWidth={isOverParticles ? '2' : '1.6'}
            />
          )}
        </Svg>

        <View pointerEvents="none" style={st.iconCenter}>
          {showWeaponArt ? (
            <View
              pointerEvents="none"
              testID={`${testID}-weapon-artwork`}
              accessibilityLabel={weaponName!}
              style={{ width: artworkSize, height: artworkSize }}
            >
              <WeaponArtwork name={weaponName!} rarity={weaponRarity} />
            </View>
          ) : icon ? (
            <Icon name={icon} size={iconSize} color={DEFAULT_INK} noShadow />
          ) : null}
        </View>

        {/* White-hot morph glaze flashing across the badge right before detonation / exit */}
        <Animated.View pointerEvents="none" style={[st.absFill, morphWashStyle]}>
          <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
            <Circle cx="32" cy="32" r="28" fill={coreColor} stroke={WHITE_HOT} strokeWidth="2" />
          </Svg>
        </Animated.View>
      </Animated.View>

      {/* In `'morph'` mode, Act 1 -> Act 2 white-hot expanding morph flash ring (`scale 1.0 -> 1.9`) */}
      {!isOverParticles && flashRingNode}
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
