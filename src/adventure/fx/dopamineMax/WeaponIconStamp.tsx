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
import React, { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { Svg, Circle, Path, Polygon } from 'react-native-svg';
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
const WHITE_HOT = '#FFF8E4';
const PAPER_SHADOW = 'rgba(55, 32, 12, 0.34)';
const PAPER_TIER_SHADOW = 'rgba(55, 32, 12, 0.32)';
const ON_MOUNT = 1e-4;

/** Deterministic SVG polygon points for an N-spike layered cut-paper starburst inside a 64×64 viewBox. */
const starPoints = (
  spikes: number,
  outerR: number,
  innerR: number,
  cx = 32,
  cy = 32,
  phaseRad = 0
): string => {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (Math.PI * i) / spikes - Math.PI / 2 + phaseRad;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
};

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

export const WeaponIconStamp: React.FC<WeaponIconStampProps> = memo(function WeaponIconStamp({
  rect,
  weaponName,
  weaponRarity = 'common',
  icon,
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor: _inkColor = DEFAULT_INK,
  variant = 'morph',
  ms,
  delayMs = 0,
  reduced,
  testID = 'weapon-icon-stamp',
}) {
  const systemReduced = useReducedMotion();
  const isReduced = reduced ?? systemReduced;
  const isOverParticles = variant === 'over-particles';
  const showWeaponArt = hasWeaponArtwork(weaponName);
  const isCrownMedallion =
    !showWeaponArt &&
    (icon === 'lorc/crown-coin' || icon === 'lorc/crown');
  void _inkColor;

  const w = Math.max(1, Number.isFinite(rect.w) ? rect.w : 1);
  const h = Math.max(1, Number.isFinite(rect.h) ? rect.h : 1);
  const x = Number.isFinite(rect.x) ? rect.x : 0;
  const y = Number.isFinite(rect.y) ? rect.y : 0;

  const defaultMs = isOverParticles ? TOP_ICON_STAMP_MS : ACT1_ICON_STAMP_MS;
  const safeMs = ms !== undefined && Number.isFinite(ms) && ms > 0 ? ms : defaultMs;
  const safeDelay = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
  // Hold top-stacked die-cut Bomb & 12-ray Golden Sun-Crown medallions 100% opaque across `0..725ms` (`920ms` total) so EVERY peak explosion frame showcases bold centerpieces above canvas confetti!
  const effectiveMs = isReduced
    ? Math.min(Math.max(60, safeMs), ACCESSIBLE.fadeMs)
    : isOverParticles && safeMs === TOP_ICON_STAMP_MS
      ? 920
      : safeMs;

  const unit = Math.max(28, Math.min(w, h));
  const medallionSize = Math.round(
    showWeaponArt
      ? Math.max(48, Math.min(82, unit * 0.78))
      : Math.max(44, Math.min(78, unit * 0.72))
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
      {/* 4-tier layered offset matte construction-paper anime starburst (`t1_out_04.jpg` — ZERO wireframe circles or black outlines!) */}
      <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
        <Polygon points={starPoints(11, 31, 16.5, 34, 34.8)} fill={PAPER_SHADOW} />
        <Polygon points={starPoints(11, 31, 16.5, 32, 32)} fill={WHITE_HOT} />
        <Polygon points={starPoints(11, 27.5, 14.5, 33.4, 34.1)} fill={PAPER_TIER_SHADOW} />
        <Polygon points={starPoints(11, 27.5, 14.5, 32, 32)} fill="#C93B36" />
        <Polygon points={starPoints(9, 22.5, 11.2, 33, 33.5, 0.22)} fill={PAPER_TIER_SHADOW} />
        <Polygon points={starPoints(9, 22.5, 11.2, 32, 32, 0.22)} fill="#EE832B" />
        <Polygon points={starPoints(7, 15.8, 7.8, 32.6, 33, -0.16)} fill={PAPER_TIER_SHADOW} />
        <Polygon points={starPoints(7, 15.8, 7.8, 32, 32, -0.16)} fill="#FCE172" />
      </Svg>
    </Animated.View>
  );

  return (
    <View
      pointerEvents="none"
      testID={testID}
      style={[st.root, { left: x, top: y, width: w, height: h }]}
    >
      {/* Expanding outer anticipation cut-paper sunburst silhouette (zero hollow wireframe rings!) */}
      <Animated.View
        pointerEvents="none"
        testID={`${testID}-telegraph`}
        style={[st.layer, { width: medallionSize, height: medallionSize }, telegraphStyle]}
      >
        <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
          <Polygon points={starPoints(10, 30, 18.5, 33.8, 34.6, 0.14)} fill={PAPER_SHADOW} />
          <Polygon points={starPoints(10, 30, 18.5, 32, 32, 0.14)} fill={WHITE_HOT} />
          <Polygon
            points={starPoints(10, 26.2, 15.6, 32, 32, 0.14)}
            fill={isCrownMedallion ? '#E2A826' : '#C93B36'}
          />
          <Polygon
            points={starPoints(8, 20.5, 11.5, 32, 32, -0.18)}
            fill={isCrownMedallion ? '#FCE172' : secondaryColor || '#EE832B'}
          />
        </Svg>
      </Animated.View>

      {/* Over-particles layered cut-paper aura starburst sitting directly BEHIND the sticker (zero concentric black circles!) */}
      {isOverParticles && (
        <Animated.View
          pointerEvents="none"
          testID={`${testID}-halo`}
          style={[st.layer, { width: medallionSize, height: medallionSize }, haloStyle]}
        >
          <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
            <Polygon points={starPoints(12, 31, 18, 33.8, 34.6)} fill={PAPER_SHADOW} />
            <Polygon points={starPoints(12, 31, 18, 32, 32)} fill={WHITE_HOT} />
            <Polygon points={starPoints(12, 27.5, 15.5, 33.2, 33.9)} fill={PAPER_TIER_SHADOW} />
            <Polygon
              points={starPoints(12, 27.5, 15.5, 32, 32)}
              fill={isCrownMedallion ? '#D4941A' : '#EE832B'}
            />
            <Polygon points={starPoints(9, 21.5, 11.5, 32, 32, 0.24)} fill="#FCE172" />
          </Svg>
        </Animated.View>
      )}

      {/* In `'over-particles'` mode, 4-tier starburst erupts BEHIND the sticker so the weapon / crown stays crisp on top */}
      {isOverParticles && flashRingNode}

      {/* Sculpted metallic golden sun-crown paper cutout OR clean cream die-cut `<WeaponArtwork>` sticker */}
      <Animated.View
        pointerEvents="none"
        testID={`${testID}-medallion`}
        style={[st.layer, { width: medallionSize, height: medallionSize }, medallionStyle]}
      >
        {isCrownMedallion ? (
          <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
            {/* Deep warm sepia cast paper drop shadow */}
            <Polygon points={starPoints(12, 30.8, 19.2, 34.6, 35.6)} fill="rgba(48, 28, 12, 0.42)" />
            {/* Crisp die-cut cream outer rim + warm-bronze cut edge */}
            <Polygon points={starPoints(12, 30.8, 19.2, 32, 32)} fill={WHITE_HOT} stroke="#8C5A0B" strokeWidth="1.5" strokeLinejoin="round" />
            {/* Rich metallic burnished-gold 12-ray paper sunburst with bevel facets */}
            <Polygon points={starPoints(12, 28.2, 17.2, 33.2, 34)} fill="rgba(78, 46, 8, 0.36)" />
            <Polygon points={starPoints(12, 28.2, 17.2, 32, 32)} fill="#D4951C" stroke="#8C5A0B" strokeWidth="1.35" strokeLinejoin="round" />
            <Polygon points={starPoints(12, 25.4, 15.6, 32, 32, 0.13)} fill="#FFE169" />
            {/* Beveled metallic gold coin medallion core with crisp warm-bronze ring */}
            <Circle cx="33.4" cy="34.2" r="16.4" fill="rgba(78, 46, 8, 0.36)" />
            <Circle cx="32" cy="32" r="16.4" fill="#B6760E" stroke="#8C5A0B" strokeWidth="1.5" />
            <Circle cx="32" cy="32" r="14.2" fill="#F2BE36" />
            <Circle cx="32" cy="32" r="12.6" fill="#FFE169" opacity="0.45" />
            <Path
              d="M21.2 26.2 A12.4 12.4 0 0 1 39.8 21.2"
              fill="none"
              stroke="#FFF8D0"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* High-contrast embossed 3-point metallic golden crown cutout */}
            <Path
              d="M23.2 40.8 L21.2 28.2 L28 33.2 L33.2 24.8 L38.4 33.2 L45.2 28.2 L43.2 40.8 Z"
              fill="rgba(96, 54, 6, 0.5)"
            />
            <Path
              d="M22 39.2 L20 26.5 L26.8 31.6 L32 23 L37.2 31.6 L44 26.5 L42 39.2 Z"
              fill="#FFE169"
              stroke="#8C5A0B"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <Path
              d="M23 38 L21.5 28.4 L27 32.4 L32 25.2 L37 32.4 L42.5 28.4 L41 38 Z"
              fill="#D4951C"
            />
            <Path d="M22.6 36 L41.4 36 L41 39.2 L23 39.2 Z" fill="#A96B0A" />
            <Circle cx="32" cy="33.4" r="2.2" fill="#C93B36" stroke="#8C5A0B" strokeWidth="0.9" />
            <Circle cx="26.2" cy="34.4" r="1.45" fill="#FFF8D0" />
            <Circle cx="37.8" cy="34.4" r="1.45" fill="#FFF8D0" />
          </Svg>
        ) : (
          <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
            {/* Deep warm sepia cast drop shadow */}
            <Circle cx="34.4" cy="35.6" r={showWeaponArt ? '26.5' : '27'} fill="rgba(48, 28, 12, 0.42)" />
            {/* Crisp opaque die-cut warm cream paper sticker silhouette with subtle warm-ink paper edge */}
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
          {showWeaponArt ? (
            <View
              pointerEvents="none"
              testID={`${testID}-weapon-artwork`}
              accessibilityLabel={weaponName!}
              style={{ width: artworkSize, height: artworkSize }}
            >
              <WeaponArtwork name={weaponName!} rarity={weaponRarity} />
            </View>
          ) : !isCrownMedallion && icon ? (
            <Icon name={icon} size={iconSize} color={DEFAULT_INK} noShadow />
          ) : null}
        </View>

        {/* Morph exit glaze ONLY in `'morph'` mode — ZERO milky white veil over the jet-black Bomb or metallic Gold Sun-Crown in `'over-particles'` mode! */}
        {!isOverParticles && (
          <Animated.View pointerEvents="none" style={[st.absFill, morphWashStyle]}>
            <Svg width={medallionSize} height={medallionSize} viewBox="0 0 64 64" pointerEvents="none">
              <Polygon points={starPoints(8, 28, 16, 32, 32)} fill={coreColor || WHITE_HOT} />
            </Svg>
          </Animated.View>
        )}
      </Animated.View>

      {/* In `'morph'` mode, Act 1 -> Act 2 4-tier cut-paper starburst erupts behind/over the morph */}
      {!isOverParticles && flashRingNode}
    </View>
  );
}, (prev, next) =>
  prev.weaponName === next.weaponName &&
  prev.weaponRarity === next.weaponRarity &&
  prev.icon === next.icon &&
  prev.primaryColor === next.primaryColor &&
  prev.secondaryColor === next.secondaryColor &&
  prev.coreColor === next.coreColor &&
  prev.inkColor === next.inkColor &&
  prev.variant === next.variant &&
  prev.ms === next.ms &&
  prev.delayMs === next.delayMs &&
  prev.reduced === next.reduced &&
  prev.testID === next.testID &&
  prev.rect.x === next.rect.x &&
  prev.rect.y === next.rect.y &&
  prev.rect.w === next.rect.w &&
  prev.rect.h === next.rect.h
);

export default WeaponIconStamp;

const st = StyleSheet.create({
  root: {
    position: 'absolute',
    zIndex: 90,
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
