/**
 * The drawing vocabulary of the fight effects. Small pieces, each of which
 * animates itself once when it mounts, in stage coordinates.
 *
 * Style: flat colour, a white core and an ink outline, like the cards. Only
 * transforms and opacity move, so the pieces stay cheap on a phone.
 */
import React, { memo, useEffect } from 'react';
import { Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type EasingFunction,
  type EasingFunctionFactory,
  type SharedValue,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { Svg, Circle, Path, Polygon } from 'react-native-svg';
import { StaticCardFace } from '@/components/Card';
import { CARD_MOTION } from '@/components/CardMotion';
import type { Card as CardType, WeaponRarity } from '@/types';
import { WeaponArtwork, hasWeaponArtwork } from '@/components/weapons/WeaponArtwork';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { ACCESSIBLE, EASE, MS, STAGGER, STAYS, exitMs, sampleArcPoint } from '@/utils/motion';
import type { SynergyAttrId } from '../types';
import { CardMorphGlyph, SYNERGY_CARD_MORPHS } from './cardMorphs';
import { fxMs } from './clock';
import { DopamineCardDestruction, type WeaponVfxProfile } from './dopamineMax';
import { CARD_FLIP_MIDPOINT_MS, FX_BUDGET } from './script';
import type { BigHitTier, HitTier, Point, Rect, SweepKind } from './types';

const INK = COLORS.slateCharcoal;
/** Legacy dark ring test token (`#161412`) kept on Ring's outer circle; cut-paper shards/bursts use warm sepia `SEPIA_INK`. */
const CHARCOAL_INK = '#161412';
const SEPIA_INK = PAPER.ink;
const WHITE = PAPER.stickerWhite;
const PAPER_CAST = 'rgba(55, 32, 12, 0.34)';

/** Web-safe thick die-cut cream sticker outline + warm sepia-red comic paper shadow for bold impact numbers. */
const WEB_PAPER_STAMP_SHADOW: TextStyle | undefined =
  Platform.OS === 'web'
    ? ({
        textShadow:
          '2px 0 0 #FBF8F1, -2px 0 0 #FBF8F1, 0 2px 0 #FBF8F1, 0 -2px 0 #FBF8F1, 1.5px 1.5px 0 #FBF8F1, -1.5px -1.5px 0 #FBF8F1, 1.5px -1.5px 0 #FBF8F1, -1.5px 1.5px 0 #FBF8F1, 2.5px 4px 0 rgba(54, 28, 18, 0.58)',
      } as unknown as TextStyle)
    : undefined;

const WEB_PAPER_LEAD_SHADOW: TextStyle | undefined =
  Platform.OS === 'web'
    ? ({
        textShadow:
          '2.5px 0 0 #FBF8F1, -2.5px 0 0 #FBF8F1, 0 2.5px 0 #FBF8F1, 0 -2.5px 0 #FBF8F1, 2px 2px 0 #FBF8F1, -2px -2px 0 #FBF8F1, 2px -2px 0 #FBF8F1, -2px 2px 0 #FBF8F1, 3px 5px 0 rgba(22, 54, 34, 0.68)',
      } as unknown as TextStyle)
    : undefined;

export const centerOf = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** The size to draw things on a card from: its smaller side, so a short wide card (a desktop board) gets small effects */
export const unitOf = (r: Rect): number => Math.min(r.w, r.h);

/**
 * Where a piece with no delay starts: just past 0, so it is on screen on the frame it mounts (the frame of the
 * hit that mounts it), not one frame later.
 */
const ON_MOUNT = 1e-4;

/** 0 → 1 over `ms`, starting `delay` ms after mount. Runs once with `cancelAnimation` cleanup. */
const useProgress = (
  ms: number,
  delay = 0,
  easing: EasingFunction | EasingFunctionFactory = EASE.linear,
  stays = false
): SharedValue<number> => {
  const p = useSharedValue(delay > 0 ? 0 : ON_MOUNT);
  useEffect(() => {
    const timing = stays
      ? withTiming(1, { duration: fxMs(ms), easing, ...STAYS })
      : withTiming(1, { duration: fxMs(ms), easing });
    p.value = delay > 0 ? withDelay(fxMs(delay), timing, stays ? STAYS.reduceMotion : undefined) : timing;
    return () => cancelAnimation(p);
    // once, on mount: a piece never restarts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return p;
};

/** Piecewise-linear lookup for worklets: seg(t, [0, .3, 1], [0, 1.2, 1]) */
const seg = (t: number, xs: number[], ys: number[]): number => {
  'worklet';
  if (t <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (t <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (t - xs[i - 1])) / (xs[i] - xs[i - 1]);
  }
  return ys[ys.length - 1];
};

// ─── Things that fly ────────────────────────────────────────────────────────

const Dot: React.FC<{ from: Point; to: Point; delay: number; ms: number; size: number; color: string; bend: number; head: boolean }> = ({ from, to, delay, ms, size, color, bend, head }) => {
  const p = useProgress(ms, delay, EASE.impact);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    const pt = sampleArcPoint(from.x, from.y, to.x, to.y, t, bend);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : 1,
      transform: [
        { translateX: pt.x - size / 2 },
        { translateY: pt.y - size / 2 },
        { scale: seg(t, [0, 0.18, 1], [0.3, 1.15, 0.7]) },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        st.abs,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        head ? st.paperOrbHead : st.paperOrbTail,
        style,
      ]}
    >
      {head && <View style={[st.core, { width: size * 0.34, height: size * 0.34, borderRadius: size * 0.17 }]} />}
    </Animated.View>
  );
};

/** An orb with a short tail, flying from one point to another along a slight bow. */
export const Comet: React.FC<{ from: Point; to: Point; delay?: number; ms: number; size: number; color: string; bend?: number }> = ({ from, to, delay = 0, ms, size, color, bend = 0 }) => (
  <>
    <Dot from={from} to={to} delay={delay + 52} ms={ms} size={size * 0.5} color={color} bend={bend} head={false} />
    <Dot from={from} to={to} delay={delay + 26} ms={ms} size={size * 0.72} color={color} bend={bend} head={false} />
    <Dot from={from} to={to} delay={delay} ms={ms} size={size} color={color} bend={bend} head />
  </>
);

// ─── Things that land ───────────────────────────────────────────────────────

export const RING_TIMING = {
  durationMs: MS.move,
  reducedDurationMs: ACCESSIBLE.fadeMs * 2,
} as const;

/**
 * Hollow dark-outlined shockwave ring: keeps the center 100% open
 * so the foe's hitstop expression stays unobstructed while popping against
 * both bright skies and dark panels.
 */
export const Ring: React.FC<{ at: Point; delay?: number; size: number; color: string; ms?: number; width?: number; testID?: string }> = ({
  at,
  delay = 0,
  size,
  color,
  ms = RING_TIMING.durationMs,
  width = 3,
  testID,
}) => {
  const reduced = useReducedMotion();
  const p = useProgress(reduced ? RING_TIMING.reducedDurationMs : ms, delay, EASE.ui, reduced);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (reduced) {
      return {
        opacity: t <= 0 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.78, 0.78, 0]),
        transform: [{ scale: 0.92 }],
      };
    }
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.45, 1], [1, 0.9, 0]),
      transform: [{ scale: 0.25 + 0.75 * t }],
    };
  });
  const c = size / 2;
  const outerStroke = width + 1.8;
  const r = Math.max(2, c - outerStroke / 2 - 1);
  return (
    <Animated.View
      pointerEvents="none"
      testID={testID ?? 'fx-ring'}
      style={[st.abs, { left: at.x - c, top: at.y - c, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={r} fill="none" stroke={CHARCOAL_INK} strokeWidth={outerStroke} opacity={0.78} />
        <Circle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={width} />
      </Svg>
    </Animated.View>
  );
};

export interface TickRaySpec {
  deg: number;
  /** Ray length as a fraction of overall `size` (0.18..0.34). */
  len: number;
  thick: number;
}

/**
 * Deterministic asymmetric ink-outlined ray tables keyed by damage tier:
 * 5 rays at tier 0 · 6 rays at tier 1–2 · 7 long+short jagged rays at tier 3.
 */
export const TICK_RAYS: Record<HitTier, readonly TickRaySpec[]> = {
  0: [
    { deg: -156, len: 0.26, thick: 3.0 },
    { deg: -104, len: 0.20, thick: 2.6 },
    { deg: -34, len: 0.28, thick: 3.2 },
    { deg: 42, len: 0.19, thick: 2.6 },
    { deg: 134, len: 0.24, thick: 2.8 },
  ],
  1: [
    { deg: -162, len: 0.29, thick: 3.4 },
    { deg: -118, len: 0.21, thick: 2.8 },
    { deg: -54, len: 0.30, thick: 3.5 },
    { deg: 16, len: 0.20, thick: 2.8 },
    { deg: 74, len: 0.27, thick: 3.2 },
    { deg: 138, len: 0.22, thick: 2.9 },
  ],
  2: [
    { deg: -160, len: 0.32, thick: 3.8 },
    { deg: -116, len: 0.23, thick: 3.0 },
    { deg: -48, len: 0.34, thick: 4.0 },
    { deg: 18, len: 0.22, thick: 3.0 },
    { deg: 76, len: 0.31, thick: 3.6 },
    { deg: 134, len: 0.24, thick: 3.2 },
  ],
  3: [
    { deg: -158, len: 0.34, thick: 4.2 },
    { deg: -118, len: 0.21, thick: 3.0 },
    { deg: -52, len: 0.33, thick: 4.2 },
    { deg: 14, len: 0.20, thick: 3.0 },
    { deg: 68, len: 0.34, thick: 4.0 },
    { deg: 126, len: 0.22, thick: 3.1 },
    { deg: 172, len: 0.30, thick: 3.8 },
  ],
};

/**
 * Deterministic asymmetric cut-paper anime speed wedges outlined in cream die-cut rim + ink.
 * Expands continuously across hitstop with an open center.
 */
export const Ticks: React.FC<{ at: Point; delay?: number; size: number; color: string; ms?: number; tier?: HitTier; testID?: string }> = ({
  at,
  delay = 0,
  size,
  color,
  ms = 220,
  tier = 0,
  testID,
}) => {
  const p = useProgress(ms, delay, EASE.ui);
  const style = useAnimatedStyle(() => ({
    opacity: p.value <= 0 ? 0 : seg(p.value, [0, 0.55, 1], [1, 1, 0]),
    transform: [{ scale: 0.45 + 0.75 * p.value }],
  }));
  const c = size / 2;
  const rays = TICK_RAYS[tier];
  const innerR = c * 0.32;
  return (
    <Animated.View
      pointerEvents="none"
      testID={testID ?? 'fx-ticks'}
      style={[st.abs, { left: at.x - c, top: at.y - c, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        {rays.map((ray, idx) => {
          const rad = (ray.deg * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const nx = -sin;
          const ny = cos;
          const outerR = Math.min(c - 3, innerR + size * ray.len);
          // Tapered cut-paper speed wedge: sharp needle at inner impact, flared cut-paper base at outer tip
          const halfBase = ray.thick * 0.92;
          const halfTip = Math.max(0.8, ray.thick * 0.22);
          const tipX = c + cos * innerR;
          const tipY = c + sin * innerR;
          const outX = c + cos * outerR;
          const outY = c + sin * outerR;
          const pts = [
            `${(tipX + nx * halfTip).toFixed(1)},${(tipY + ny * halfTip).toFixed(1)}`,
            `${(outX + nx * halfBase).toFixed(1)},${(outY + ny * halfBase).toFixed(1)}`,
            `${(outX - nx * halfBase).toFixed(1)},${(outY - ny * halfBase).toFixed(1)}`,
            `${(tipX - nx * halfTip).toFixed(1)},${(tipY - ny * halfTip).toFixed(1)}`,
          ].join(' ');
          const shadowPts = [
            `${(tipX + nx * halfTip + 1.5).toFixed(1)},${(tipY + ny * halfTip + 2).toFixed(1)}`,
            `${(outX + nx * halfBase + 1.5).toFixed(1)},${(outY + ny * halfBase + 2).toFixed(1)}`,
            `${(outX - nx * halfBase + 1.5).toFixed(1)},${(outY - ny * halfBase + 2).toFixed(1)}`,
            `${(tipX - nx * halfTip + 1.5).toFixed(1)},${(tipY - ny * halfTip + 2).toFixed(1)}`,
          ].join(' ');
          const wedgeFill = idx % 3 === 0 ? '#EE6C29' : idx % 3 === 1 ? '#F7C942' : color;
          return (
            <React.Fragment key={idx}>
              <Polygon points={shadowPts} fill={PAPER_CAST} />
              <Polygon points={pts} fill={wedgeFill} />
            </React.Fragment>
          );
        })}
      </Svg>
    </Animated.View>
  );
};

const starPoints = (
  spikes: number,
  outer: number,
  inner: number,
  cx: number,
  cy = cx,
  phaseRad = 0
): string => {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / spikes - Math.PI / 2 + phaseRad;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
};

/** Default dissipation time for comic impact Starburst (fast 220 ms contraction). */
export const STARBURST_DEFAULT_MS = 220;

/**
 * Layered jagged cut-paper anime starburst: cast paper drop shadow → cream die-cut rim →
 * sunlit amber-gold spikes → bright marigold spikes → sunny yellow core → cream highlight.
 * Contracts cleanly over 220 ms so the foe's hitstop expression reads right after impact.
 */
export const Starburst: React.FC<{ at: Point; delay?: number; size: number; color: string; ms?: number; bigTier?: BigHitTier; testID?: string }> = ({
  at,
  delay = 0,
  size,
  color,
  ms = STARBURST_DEFAULT_MS,
  bigTier = 0,
  testID,
}) => {
  const p = useProgress(ms, delay, EASE.ui);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.76, 1], [1, 1, 0]),
      transform: [
        { scale: seg(t, [0, 0.14, 0.76, 1], [0.82, bigTier >= 5 ? 1.24 : 1.16, 1.06, 0.74]) },
        { rotate: `${seg(t, [0, 1], [-10, 6])}deg` },
      ],
    };
  });
  const c = size / 2;
  const spikes = bigTier >= 4 ? 13 : 11;
  // Sunlit positive gold-amber bursts on tiers 0-3 (never error red!), upgrading to royal violet & radiant gold on ULTRA/STARFALL.
  const tier1Outer = bigTier >= 5 ? '#C98A1A' : bigTier === 4 ? '#7C3AED' : '#D97706';
  const tier2Mid = bigTier >= 5 ? '#E8AE28' : bigTier === 4 ? '#A855F7' : '#F59E0B';
  const tier3Yellow = '#FEF08A';
  const tierShadow = 'rgba(55, 32, 12, 0.32)';
  return (
    <Animated.View
      pointerEvents="none"
      testID={testID ?? 'fx-starburst'}
      style={[st.abs, { left: at.x - c, top: at.y - c, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        {/* Tier 1: Outer cream die-cut paper spike rim + bold offset sepia drop shadow + crisp warm-ink edge */}
        <Polygon points={starPoints(spikes, c - 2.5, c * 0.56, c + 3.0, c + 4.0)} fill="rgba(48, 28, 12, 0.36)" />
        <Polygon points={starPoints(spikes, c - 2.5, c * 0.56, c, c)} fill={WHITE} stroke="#4A2C16" strokeWidth={1.6} strokeLinejoin="round" />
        {/* Tier 2: Sunlit amber-gold layered construction paper burst + cast shadow + crisp cut edge */}
        <Polygon points={starPoints(spikes, c * 0.88, c * 0.49, c + 2.0, c + 2.8)} fill={tierShadow} />
        <Polygon points={starPoints(spikes, c * 0.88, c * 0.49, c, c)} fill={tier1Outer} stroke="#4A2C16" strokeWidth={1.5} strokeLinejoin="round" />
        {/* Tier 3: Bright marigold offset construction paper burst + cast shadow + crisp cut edge */}
        <Polygon points={starPoints(9, c * 0.7, c * 0.35, c + 1.5, c + 2.1, 0.2)} fill={tierShadow} />
        <Polygon points={starPoints(9, c * 0.7, c * 0.35, c, c, 0.2)} fill={tier2Mid} stroke="#4A2C16" strokeWidth={1.3} strokeLinejoin="round" />
        {/* Tier 4: Sunny-yellow inner paper burst + cast shadow + cream core */}
        <Polygon points={starPoints(8, c * 0.48, c * 0.23, c + 1.0, c + 1.5, -0.14)} fill={tierShadow} />
        <Polygon points={starPoints(8, c * 0.48, c * 0.23, c, c, -0.14)} fill={tier3Yellow} stroke="#4A2C16" strokeWidth={1.1} strokeLinejoin="round" />
        <Polygon points={starPoints(6, c * 0.24, c * 0.12, c, c)} fill={WHITE} />
      </Svg>
    </Animated.View>
  );
};

// ─── 4-Stage Explosion ────────────────────────────────────────────

/** Global simultaneous smoke + ember particle ceiling across multi-card blasts (Ep. #242). */
export const MAX_EXPLOSION_EMBERS = 24;

/** Sakurai Ep. #056 timing choreography: Flash → Fireball → Black Smoke → Embers. */
export const EXPLOSION_TIMING = {
  flashMs: 32,
  fireballDelayMs: 16,
  fireballMs: 114,
  smokeDelayMs: 85,
  smokeMs: 235,
  emberDelayMs: 100,
  emberMs: 280,
  totalMs: 380,
} as const;

/**
 * Compute deterministic per-slot smoke + ember budgets so total rendered
 * particles across any `slotCount` simultaneously blasted slots never exceeds
 * `MAX_EXPLOSION_EMBERS` (24).
 */
export const explosionSlotBudgets = (
  slotCount: number,
  slotIndex: number
): { cloudBudget: number; emberBudget: number } => {
  if (slotCount <= 0) return { cloudBudget: 4, emberBudget: 6 };
  if (slotCount <= 2) return { cloudBudget: 4, emberBudget: 6 };
  if (slotCount === 3) return { cloudBudget: 3, emberBudget: 5 };
  if (slotCount === 4) return { cloudBudget: 3, emberBudget: 3 };
  const base = Math.floor(MAX_EXPLOSION_EMBERS / slotCount);
  const extra = MAX_EXPLOSION_EMBERS % slotCount;
  const slotTotal = base + (slotIndex < extra ? 1 : 0);
  if (slotTotal <= 0) return { cloudBudget: 0, emberBudget: 0 };
  if (slotTotal === 1) return { cloudBudget: 1, emberBudget: 0 };
  const cloudBudget = Math.min(4, Math.max(1, Math.floor(slotTotal / 2)));
  const emberBudget = Math.min(6, slotTotal - cloudBudget);
  return { cloudBudget, emberBudget };
};

const SMOKE_CLOUDS = [
  { dx: -0.22, dy: -0.14, sizeShare: 0.58, fill: '#F1E9D8', shade: '#D6C7AC', delay: 0 },
  { dx: 0.24, dy: -0.06, sizeShare: 0.52, fill: '#E8DEC9', shade: '#C9B799', delay: 18 },
  { dx: -0.04, dy: -0.26, sizeShare: 0.62, fill: '#F6F0E4', shade: '#D9CBB2', delay: 32 },
  { dx: 0.10, dy: 0.16, sizeShare: 0.48, fill: '#E2D6BE', shade: '#BFA98A', delay: 44 },
] as const;

const EXPLOSION_EMBERS = [
  { deg: -148, dist: 0.68, sizeShare: 0.21, fill: '#D97706', delay: 0, spin: -90 },
  { deg: -96, dist: 0.74, sizeShare: 0.18, fill: '#EA580C', delay: 16, spin: 75 },
  { deg: -36, dist: 0.70, sizeShare: 0.20, fill: '#F2C744', delay: 8, spin: 105 },
  { deg: 28, dist: 0.62, sizeShare: 0.17, fill: PAPER.teal, delay: 24, spin: -80 },
  { deg: 112, dist: 0.60, sizeShare: 0.19, fill: '#F59E0B', delay: 12, spin: 95 },
  { deg: 168, dist: 0.66, sizeShare: 0.17, fill: '#148A52', delay: 28, spin: -110 },
] as const;

const ExplosionFlashStage: React.FC<{ at: Point; size: number; delay: number }> = ({ at, size, delay }) => {
  const p = useProgress(EXPLOSION_TIMING.flashMs, delay, EASE.linear);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    return {
      // High-contrast 2-frame cut-paper flash with an instant cut at 32 ms
      opacity: t <= 0 || t >= 0.99 ? 0 : 1,
      transform: [{ scale: 0.6 + 0.45 * t }],
    };
  });
  const c = size / 2;
  return (
    <Animated.View
      pointerEvents="none"
      testID="fx-explosion-flash"
      style={[st.abs, { left: at.x - c, top: at.y - c, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Polygon points={starPoints(10, c - 2, c * 0.66, c + 1.8, c + 2.6)} fill={PAPER_CAST} />
        <Polygon points={starPoints(10, c - 2, c * 0.66, c, c)} fill="#FFF8D6" />
        <Polygon points={starPoints(8, c * 0.64, c * 0.38, c, c, 0.2)} fill={WHITE} />
      </Svg>
    </Animated.View>
  );
};

const ExplosionFireballStage: React.FC<{ at: Point; size: number; color: string; delay: number }> = ({ at, size, color, delay }) => {
  const p = useProgress(EXPLOSION_TIMING.fireballMs, delay + EXPLOSION_TIMING.fireballDelayMs, EASE.enter);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.68, 1], [1, 0.95, 0]),
      transform: [
        { scale: seg(t, [0, 0.55, 1], [0.35, 1.18, 1.04]) },
        { rotate: `${seg(t, [0, 1], [-10, 12])}deg` },
      ],
    };
  });
  const c = size / 2;
  const tierShadow = 'rgba(44, 28, 16, 0.22)';
  return (
    <Animated.View
      pointerEvents="none"
      testID="fx-explosion-fireball"
      style={[st.abs, { left: at.x - c, top: at.y - c, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        {/* 4-tier layered matte construction paper starburst — zero wireframe outlines (t1_out_04.jpg) */}
        <Polygon points={starPoints(11, c - 2.5, c * 0.56, c + 2.2, c + 3.2)} fill={PAPER_CAST} />
        <Polygon points={starPoints(11, c - 2.5, c * 0.56, c, c)} fill={WHITE} />
        <Polygon points={starPoints(11, c * 0.88, c * 0.49, c + 1.6, c + 2.4)} fill={tierShadow} />
        <Polygon points={starPoints(11, c * 0.88, c * 0.49, c, c)} fill="#D13B32" />
        <Polygon points={starPoints(9, c * 0.72, c * 0.37, c + 1.4, c + 2.0, 0.2)} fill={tierShadow} />
        <Polygon points={starPoints(9, c * 0.72, c * 0.37, c, c, 0.2)} fill={color || '#EE6C29'} />
        <Polygon points={starPoints(8, c * 0.5, c * 0.24, c + 1.0, c + 1.5, -0.15)} fill={tierShadow} />
        <Polygon points={starPoints(8, c * 0.5, c * 0.24, c, c, -0.15)} fill="#FBD444" />
        <Polygon points={starPoints(6, c * 0.25, c * 0.12, c, c)} fill={WHITE} />
      </Svg>
    </Animated.View>
  );
};

const ExplosionSmokeCloud: React.FC<{ at: Point; u: number; dx: number; dy: number; size: number; fill: string; shade: string; delay: number }> = ({
  at,
  u,
  dx,
  dy,
  size,
  fill,
  shade,
  delay,
}) => {
  const p = useProgress(EXPLOSION_TIMING.smokeMs, delay, EASE.ui);
  const rise = -u * 0.25;
  const style = useAnimatedStyle(() => {
    const t = p.value;
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.22, 0.58, 1], [0.94, 0.96, 0.86, 0]),
      transform: [
        { translateX: dx * t },
        { translateY: dy * t + rise * t },
        { scale: 0.45 + 0.7 * t },
      ],
    };
  });
  const half = size / 2;
  return (
    <Animated.View
      pointerEvents="none"
      testID="fx-explosion-smoke"
      style={[st.abs, { left: at.x - half, top: at.y - half, width: size, height: size }, style]}
    >
      {/* 3-tier layered matte cream/ivory scalloped paper puff cloud with soft cast shadows (zero outlines) */}
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Path
          d="M11 31 C6 31 4 25 8 21 C6 15 12 10 18 12 C22 7 31 9 32 16 C37 18 37 27 31 29 C29 33 17 33 11 31 Z"
          fill="rgba(44, 28, 16, 0.2)"
          transform="translate(1.8, 2.5)"
        />
        <Path
          d="M11 31 C6 31 4 25 8 21 C6 15 12 10 18 12 C22 7 31 9 32 16 C37 18 37 27 31 29 C29 33 17 33 11 31 Z"
          fill={shade}
        />
        <Path
          d="M12 29 C8 29 7 24 10 20.5 C9 16 14 12 19 13.5 C22.5 9.5 30 11 30.5 17 C34.5 19 34 26 29.5 27.5 C27.5 30.5 17 30.5 12 29 Z"
          fill="rgba(44, 28, 16, 0.14)"
          transform="translate(1.2, 1.6)"
        />
        <Path
          d="M12 29 C8 29 7 24 10 20.5 C9 16 14 12 19 13.5 C22.5 9.5 30 11 30.5 17 C34.5 19 34 26 29.5 27.5 C27.5 30.5 17 30.5 12 29 Z"
          fill={fill}
        />
        <Path
          d="M14 25.5 C11.5 25.5 11 22 13.5 19.5 C13 16.5 16.5 14 20 15 C22.5 12.5 27.5 13.5 28 17.5 C30.5 19 30 23.5 27 24.5 C25.5 26.5 17.5 26.5 14 25.5 Z"
          fill="rgba(44, 28, 16, 0.1)"
          transform="translate(0.9, 1.2)"
        />
        <Path
          d="M14 25.5 C11.5 25.5 11 22 13.5 19.5 C13 16.5 16.5 14 20 15 C22.5 12.5 27.5 13.5 28 17.5 C30.5 19 30 23.5 27 24.5 C25.5 26.5 17.5 26.5 14 25.5 Z"
          fill="#FFFDF7"
        />
      </Svg>
    </Animated.View>
  );
};

const ExplosionEmberShard: React.FC<{ at: Point; deg: number; dist: number; size: number; fill: string; delay: number; spin: number }> = ({
  at,
  deg,
  dist,
  size,
  fill,
  delay,
  spin,
}) => {
  const p = useProgress(EXPLOSION_TIMING.emberMs, delay, EASE.enterSoft);
  const rad = (deg * Math.PI) / 180;
  const dx = Math.cos(rad) * dist;
  const dy = Math.sin(rad) * dist;
  const half = size / 2;
  const style = useAnimatedStyle(() => {
    const t = p.value;
    const inv = 1 - t;
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.45, 1], [1, 0.9, 0]),
      transform: [
        { translateX: dx * t },
        // subtle upward arc that settles to zero vertical velocity at t = 1 (no hard stop)
        { translateY: dy * t - 8 * t * inv * inv },
        { scale: seg(t, [0, 0.18, 1], [0.95, 1.05, 0.14]) },
        { rotate: `${deg + spin * t}deg` },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      testID="fx-explosion-ember"
      style={[st.abs, { left: at.x - half, top: at.y - half, width: size, height: size }, style]}
    >
      {/* Folded origami paper diamond scrap with bright colored inner diamond & soft cast shadow (zero black outline) */}
      <Svg width={size} height={size} viewBox="0 0 18 18">
        <Polygon points="10.2,2.4 16.4,10.0 10.2,17.4 4.0,10.0" fill={PAPER_CAST} />
        <Polygon points="9,1 15.5,9 9,17 2.5,9" fill={WHITE} />
        <Polygon points="9,9 15.5,9 9,17 2.5,9" fill="rgba(182, 160, 128, 0.22)" />
        <Polygon points="9,4.2 12.6,9 9,13.8 5.4,9" fill={fill} />
      </Svg>
    </Animated.View>
  );
};

const ExplosionReduced: React.FC<{ at: Point; size: number; color: string; delay: number }> = ({ at, size, color, delay }) => {
  const p = useSharedValue(delay > 0 ? 0 : ON_MOUNT);
  useEffect(() => {
    p.value = withDelay(
      fxMs(delay),
      withTiming(1, { duration: fxMs(180), easing: EASE.ui, ...STAYS }),
      STAYS.reduceMotion
    );
    return () => cancelAnimation(p);
    // once, on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({
    opacity: p.value <= 0 ? 0 : seg(p.value, [0, 0.4, 1], [0.9, 0.85, 0]),
  }));
  const c = size / 2;
  return (
    <Animated.View
      pointerEvents="none"
      testID="fx-explosion-flash"
      style={[st.abs, { left: at.x - c, top: at.y - c, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Polygon points={starPoints(10, c - 2, c * 0.62, c + 1.8, c + 2.4)} fill={PAPER_CAST} />
        <Polygon points={starPoints(10, c - 2, c * 0.62, c)} fill={WHITE} />
        <Polygon points={starPoints(10, c * 0.84, c * 0.5, c)} fill={color} />
      </Svg>
    </Animated.View>
  );
};

/**
 * Deterministic 4-stage Sakurai explosion (Ep. #056 & #242):
 *   1. Flash (`0–32 ms`): ink-rimmed cream flash (`#FFF6C2` + `#161412`)
 *   2. Fireball (`16–130 ms`): expanding orange/yellow polygon burst
 *   3. Black Smoke (`85–320 ms`): billowing dark charcoal/ink clouds rolling upward
 *   4. Embers (`100–380 ms`): budget-capped sharp diamond shards arcing outward
 */
export const Explosion: React.FC<{
  rect: Rect;
  color?: string;
  delay?: number;
  cloudBudget?: number;
  emberBudget?: number;
  testID?: string;
}> = ({ rect, color = '#FF7A1A', delay = 0, cloudBudget = 4, emberBudget = 6, testID }) => {
  const reduced = useReducedMotion();
  const at = centerOf(rect);
  const u = Math.max(36, unitOf(rect));
  const flashSize = Math.round(u * 0.96);
  const fireballSize = Math.round(Math.min(rect.w * 1.28, Math.max(u * 1.32, 46)));
  const clouds = SMOKE_CLOUDS.slice(0, Math.max(0, Math.min(SMOKE_CLOUDS.length, cloudBudget)));
  const embers = EXPLOSION_EMBERS.slice(0, Math.max(0, Math.min(EXPLOSION_EMBERS.length, emberBudget)));

  if (reduced) {
    return (
      <View pointerEvents="none" testID={testID ?? 'fx-explosion'} style={StyleSheet.absoluteFill}>
        <ExplosionReduced at={at} size={fireballSize} color={color} delay={delay} />
      </View>
    );
  }

  return (
    <View pointerEvents="none" testID={testID ?? 'fx-explosion'} style={StyleSheet.absoluteFill}>
      {/* Stage 3 smoke behind fireball flash handoff, rising cleanly as flames fade */}
      {clouds.map((cl, idx) => (
        <ExplosionSmokeCloud
          key={`smoke-${idx}`}
          at={at}
          u={u}
          dx={cl.dx * u}
          dy={cl.dy * u}
          size={Math.max(18, Math.round(u * cl.sizeShare))}
          fill={cl.fill}
          shade={cl.shade}
          delay={delay + EXPLOSION_TIMING.smokeDelayMs + cl.delay}
        />
      ))}
      {/* Stage 2 expanding layered fireball */}
      <ExplosionFireballStage at={at} size={fireballSize} color={color} delay={delay} />
      {/* Stage 1 2-frame high-contrast flash */}
      <ExplosionFlashStage at={at} size={flashSize} delay={delay} />
      {/* Stage 4 budget-capped diamond embers */}
      {embers.map((em, idx) => (
        <ExplosionEmberShard
          key={`ember-${idx}`}
          at={at}
          deg={em.deg}
          dist={u * em.dist}
          size={Math.max(10, Math.round(u * em.sizeShare))}
          fill={em.fill}
          delay={delay + EXPLOSION_TIMING.emberDelayMs + em.delay}
          spin={em.spin}
        />
      ))}
    </View>
  );
};

// ─── Lines ────────────────────────────────────────────────────────

/** 2-frame snap laser timings, smooth 4-frame zap chain shoot-out, & 30 Hz core flicker. */
export const BEAM_TIMING = {
  growMs: 28,
  zapGrowMs: 64,
  defaultHoldMs: 140,
  zapHoldMs: 70,
  fadeMs: 110,
  flickerHz: 30,
  endpointSparkDelayMs: 24,
  endpointSparkMs: 180,
} as const;

/**
 * A beam drawn from one point to another: lasers (`core: true`) snap
 * across the span in 2 frames (`28 ms`) and crackle at 30 Hz; ricochet zap bolts
 * (`core: false`) shoot out over 4 eased frames (`64 ms`) so chains visibly arc
 * card-to-card without teleporting.
 */
export const Beam: React.FC<{
  from: Point;
  to: Point;
  delay?: number;
  thickness: number;
  color: string;
  hold?: number;
  core?: boolean;
  testID?: string;
}> = ({ from, to, delay = 0, thickness, color, hold = BEAM_TIMING.defaultHoldMs, core = true, testID }) => {
  const still = useReducedMotion();
  const grow = core ? BEAM_TIMING.growMs : BEAM_TIMING.zapGrowMs;
  const fade = BEAM_TIMING.fadeMs;
  const total = grow + hold + fade;
  const p = useProgress(total, delay);
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const a = grow / total;
  const b = (grow + hold) / total;
  const style = useAnimatedStyle(() => {
    const t = p.value;
    const u = a > 0 ? Math.min(1, t / a) : 1;
    const inv = 1 - u;
    const snapX = still ? 1 : t < a ? 0.04 + 0.96 * (1 - inv * inv * inv) : 1;
    const holdSec = ((t - a) * total) / 1000;
    const crackleY = still ? 1 : 1 + 0.34 * Math.sin(holdSec * Math.PI * BEAM_TIMING.flickerHz);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : 1,
      transform: [
        { rotate: `${angle}rad` },
        { scaleX: snapX },
        { scaleY: t < a ? 1 : t < b ? crackleY : seg(t, [b, 1], [1, 0.05]) },
      ],
    };
  });
  const coreStyle = useAnimatedStyle(() => {
    const t = p.value;
    if (still || t < a || t >= b) return { opacity: 0.95 };
    const holdSec = ((t - a) * total) / 1000;
    return {
      opacity: 0.72 + 0.28 * Math.cos(holdSec * Math.PI * BEAM_TIMING.flickerHz),
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      testID={testID ?? 'fx-beam'}
      style={[
        st.abs,
        st.inked,
        {
          left: from.x,
          top: from.y - thickness / 2,
          width: len,
          height: thickness,
          borderRadius: thickness / 2,
          backgroundColor: color,
          transformOrigin: 'left center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      {core && (
        <Animated.View
          style={[
            {
              height: Math.max(2, thickness * 0.36),
              marginHorizontal: thickness * 0.28,
              borderRadius: thickness,
              backgroundColor: WHITE,
            },
            coreStyle,
          ]}
        />
      )}
    </Animated.View>
  );
};

// ─── On a card ──────────────────────────────────────────────────────────────

/** A quick flash over a card: the moment something hits it. */
export const Flash: React.FC<{ rect: Rect; delay?: number; color?: string; ms?: number }> = ({ rect, delay = 0, color = WHITE, ms = 220 }) => {
  const p = useProgress(ms, delay);
  const style = useAnimatedStyle(() => ({ opacity: p.value <= 0 ? 0 : seg(p.value, [0, 0.2, 1], [0.95, 0.8, 0]) }));
  return <Animated.View pointerEvents="none" style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: 12, backgroundColor: color }, style]} />;
};

const Drop: React.FC<{ at: Point; delay: number; size: number; color: string; rise: number; sway: number }> = ({ at, delay, size, color, rise, sway }) => {
  const p = useProgress(260, delay, EASE.ui);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.7, 1], [1, 0.9, 0]),
      transform: [
        { translateX: sway * Math.sin(t * Math.PI * 2) },
        { translateY: -rise * t },
        { scale: seg(t, [0, 0.25, 1], [0.3, 1.1, 0.5]) },
        { rotate: '-45deg' },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[st.abs, st.inked, { left: at.x - size / 2, top: at.y - size / 2, width: size, height: size, borderRadius: size / 2, borderTopRightRadius: 2, backgroundColor: color }, style]}
    />
  );
};

/** Flames licking up from the bottom of a card. */
export const Flames: React.FC<{ rect: Rect; delay?: number; color: string }> = ({ rect, delay = 0, color }) => {
  const s = unitOf(rect) * 0.34;
  const y = rect.y + rect.h * 0.78;
  return (
    <>
      <Drop at={{ x: rect.x + rect.w * 0.28, y }} delay={delay} size={s} color={color} rise={rect.h * 0.55} sway={4} />
      <Drop at={{ x: rect.x + rect.w * 0.72, y }} delay={delay + 40} size={s * 0.9} color="#FF9538" rise={rect.h * 0.5} sway={-4} />
      <Drop at={{ x: rect.x + rect.w * 0.5, y }} delay={delay + 20} size={s * 1.15} color="#FFD23F" rise={rect.h * 0.7} sway={3} />
    </>
  );
};

export const SPARKLE_TIMING = {
  durationMs: MS.panel,
  staggerMs: STAGGER.item,
  reducedDurationMs: ACCESSIBLE.fadeMs * 2,
} as const;

const Twinkle: React.FC<{ at: Point; delay: number; size: number; color: string; testID?: string }> = ({
  at,
  delay,
  size,
  color,
  testID,
}) => {
  const reduced = useReducedMotion();
  const p = useProgress(
    reduced ? SPARKLE_TIMING.reducedDurationMs : SPARKLE_TIMING.durationMs,
    delay,
    EASE.ui,
    reduced
  );
  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (reduced) {
      return {
        opacity: t <= 0 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.85, 0.85, 0]),
        transform: [{ scale: 0.9 }],
      };
    }
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.14, 0.7, 1], [0, 1, 1, 0]),
      transform: [{ scale: seg(t, [0, 0.28, 0.6, 1], [0.45, 1.25, 0.95, 0.4]) }, { rotate: `${t * 90}deg` }],
    };
  });
  const c = size / 2;
  return (
    <Animated.View
      pointerEvents="none"
      testID={testID}
      style={[st.abs, { left: at.x - c, top: at.y - c, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Polygon points={starPoints(4, c - 1.5, c * 0.28, c + 1.4, c + 2.0)} fill={PAPER_CAST} />
        <Polygon points={starPoints(4, c - 1.5, c * 0.28, c, c)} fill={WHITE} />
        <Polygon points={starPoints(4, c * 0.78, c * 0.2, c, c)} fill={color} />
      </Svg>
    </Animated.View>
  );
};

/** Twinkles around a card: it just got better. */
export const Sparkles: React.FC<{ rect: Rect; delay?: number; color: string; testID?: string }> = ({
  rect,
  delay = 0,
  color,
  testID = 'fx-sparkle',
}) => {
  const s = Math.max(14, unitOf(rect) * 0.36);
  return (
    <>
      <Twinkle at={{ x: rect.x + rect.w * 0.22, y: rect.y + rect.h * 0.26 }} delay={delay} size={s} color={color} testID={testID} />
      <Twinkle at={{ x: rect.x + rect.w * 0.8, y: rect.y + rect.h * 0.4 }} delay={delay + SPARKLE_TIMING.staggerMs} size={s * 1.25} color={color} testID={testID} />
      <Twinkle at={{ x: rect.x + rect.w * 0.42, y: rect.y + rect.h * 0.8 }} delay={delay + SPARKLE_TIMING.staggerMs * 2} size={s * 0.85} color={color} testID={testID} />
    </>
  );
};

/** Four perimeter golden stars around a freshly flipped card so its newly revealed center shapes stay 100% clear. */
export const FlipSparkles: React.FC<{ rect: Rect; delay?: number; color: string; testID?: string }> = ({
  rect,
  delay = 0,
  color,
  testID = 'fx-flip-sparkle',
}) => {
  const s = Math.max(16, unitOf(rect) * 0.34);
  return (
    <>
      <Twinkle at={{ x: rect.x + rect.w * 0.08, y: rect.y + rect.h * 0.16 }} delay={delay} size={s * 1.1} color={color} testID={testID} />
      <Twinkle at={{ x: rect.x + rect.w * 0.94, y: rect.y + rect.h * 0.24 }} delay={delay + 28} size={s * 1.25} color={color} testID={testID} />
      <Twinkle at={{ x: rect.x + rect.w * 0.14, y: rect.y + rect.h * 0.88 }} delay={delay + 56} size={s * 0.95} color={color} testID={testID} />
      <Twinkle at={{ x: rect.x + rect.w * 0.88, y: rect.y + rect.h * 0.84 }} delay={delay + 84} size={s * 1.05} color={color} testID={testID} />
    </>
  );
};

const Cloud: React.FC<{ at: Point; delay: number; size: number; color: string; dx: number; dy: number }> = ({ at, delay, size, color, dx, dy }) => {
  const p = useProgress(380, delay, EASE.ui);
  const style = useAnimatedStyle(() => ({
    opacity: p.value <= 0 ? 0 : seg(p.value, [0, 0.4, 1], [0.88, 0.74, 0]),
    transform: [{ translateX: dx * p.value }, { translateY: dy * p.value }, { scale: 0.4 + 0.8 * p.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[st.abs, { left: at.x - size / 2, top: at.y - size / 2, width: size, height: size }, style]}
    >
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Path
          d="M11 31 C6 31 4 25 8 21 C6 15 12 10 18 12 C22 7 31 9 32 16 C37 18 37 27 31 29 C29 33 17 33 11 31 Z"
          fill="rgba(44, 28, 16, 0.2)"
          transform="translate(1.8, 2.4)"
        />
        <Path
          d="M11 31 C6 31 4 25 8 21 C6 15 12 10 18 12 C22 7 31 9 32 16 C37 18 37 27 31 29 C29 33 17 33 11 31 Z"
          fill={color}
        />
        <Path
          d="M13 28 C9.5 28 9 23.5 11.5 20.5 C11 16.5 15 13 19.5 14.5 C22.5 11 29 12.5 29.5 17.5 C33 19.5 32.5 25.5 28.5 27 C26.5 29.5 17.5 29.5 13 28 Z"
          fill="rgba(255, 253, 247, 0.42)"
        />
      </Svg>
    </Animated.View>
  );
};

/** A dark puff: the foe did something to this card. */
export const Puff: React.FC<{ rect: Rect; delay?: number; color: string }> = ({ rect, delay = 0, color }) => {
  const c = centerOf(rect);
  const u = unitOf(rect);
  const s = u * 0.6;
  return (
    <>
      <Cloud at={c} delay={delay} size={s} color={color} dx={-u * 0.2} dy={-u * 0.12} />
      <Cloud at={c} delay={delay + 40} size={s * 0.8} color={INK} dx={u * 0.22} dy={-u * 0.05} />
      <Cloud at={c} delay={delay + 80} size={s * 0.9} color={color} dx={0} dy={u * 0.16} />
    </>
  );
};

// ─── Across the board ───────────────────────────────────────────────────────

const SWEEPS: Record<SweepKind, { fill: string; edge: string }> = {
  frost: { fill: 'rgba(147,197,253,0.5)', edge: '#FFFFFF' },
  gold: { fill: 'rgba(255,222,0,0.4)', edge: '#FFF6C2' },
  teal: { fill: 'rgba(45,212,191,0.4)', edge: '#CCFBF1' },
  whirl: { fill: 'rgba(255,149,56,0.42)', edge: '#FFE8CC' },
  dark: { fill: 'rgba(60,20,40,0.45)', edge: 'rgba(159,18,57,0.8)' },
  rainbow: { fill: 'rgba(196,181,253,0.45)', edge: '#FDE68A' },
  surge: { fill: 'rgba(219,39,119,0.38)', edge: '#FBCFE8' },
};

export const SWEEP_TIMING = {
  durationMs: MS.move,
  reducedDurationMs: ACCESSIBLE.fadeMs * 2,
  labelCrestMs: 70,
} as const;

/**
 * A slanted band of colour that crosses the whole board once.
 * Uses `MS.move` (`280 ms`) + `EASE.ui` so the sweep band crest crosses the
 * board center right at `70 ms` in lockstep with the board-sweep Stamp label.
 */
export const Sweep: React.FC<{ rect: Rect; kind: SweepKind; delay?: number; ms?: number; testID?: string }> = ({
  rect,
  kind,
  delay = 0,
  ms = SWEEP_TIMING.durationMs,
  testID = 'fx-sweep',
}) => {
  const reduced = useReducedMotion();
  const p = useProgress(reduced ? SWEEP_TIMING.reducedDurationMs : ms, delay, EASE.ui, reduced);
  const band = rect.w * 0.5;
  const back = kind === 'dark' || kind === 'whirl';
  const startX = back ? rect.w + band * 0.85 : -band * 1.85;
  const endX = back ? -band * 1.15 : rect.w + band * 0.15;
  const { fill, edge } = SWEEPS[kind];

  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (reduced) {
      return {
        opacity: t <= 0 || t >= 1 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.65, 0.65, 0]),
      };
    }
    return {
      opacity: t <= 0 || t >= 1 ? 0 : seg(t, [0, 0.12, 0.85, 1], [0, 1, 1, 0]),
      transform: [{ translateX: startX + (endX - startX) * t }, { rotate: '16deg' }],
    };
  });

  if (reduced) {
    return (
      <Animated.View
        pointerEvents="none"
        testID={testID}
        style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: 12, backgroundColor: fill }, style]}
      />
    );
  }

  return (
    <View pointerEvents="none" testID={testID} style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, overflow: 'hidden', borderRadius: 12 }]}>
      <Animated.View pointerEvents="none" style={[st.abs, { top: -rect.h * 0.25, width: band, height: rect.h * 1.5, backgroundColor: fill }, style]}>
        <View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, width: 6, backgroundColor: edge, opacity: 0.92 }, back ? { left: 0 } : { right: 0 }]} />
        <View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, width: 3, backgroundColor: edge, opacity: 0.45 }, back ? { right: 0 } : { left: 0 }]} />
      </Animated.View>
    </View>
  );
};

// ─── Words ──────────────────────────────────────────────────────────────────

const STAMP_SIZE: Record<HitTier, number> = { 0: 19, 1: 27, 2: 35, 3: 44 };
/** The Set's own number, on the foe: the one the player is waiting for */
const LEAD_STAMP_SIZE: Record<HitTier, number> = { 0: 34, 1: 38, 2: 44, 3: 52 };
/** A tag on a card is smaller: it should not hide the card */
const STICKER_SIZE = 13;

/** How much bigger than its size a word lands before it settles (the Set's own number lands biggest) */
const STAMP_LAND = { lead: 1.6, other: 1.3 } as const;

/**
 * A number or a word that slams in where something landed (big, settling in
 * `MS.feedback`), holds still while it is read, then lifts away and fades on
 * the way out. `sticker` gives it a white tag so it reads over the cards.
 * A sour one shakes its head instead of slamming.
 */
export const Stamp: React.FC<{
  at: Point;
  text: string;
  /** Compact positive unit tucked cleanly beneath a lead damage number (e.g. `"DMG"`). */
  unit?: string;
  /** Optional short callout pill riding cleanly above a lead damage number (e.g. `"MEGA"`, `"RAINBOW"`). */
  topWord?: string;
  topWordColor?: string;
  color: string;
  tier?: HitTier;
  bigTier?: BigHitTier;
  delay?: number;
  sticker?: boolean;
  sour?: boolean;
  fromLeft?: boolean;
  lead?: boolean;
  maxX: number;
  testID?: string;
}> = ({ at, text, unit, topWord, topWordColor, color, tier = 0, bigTier, delay = 0, sticker, sour, fromLeft, lead, maxX, testID }) => {
  const effBigTier: BigHitTier = bigTier ?? tier;
  const hold = lead ? Math.max(1020, 860 + tier * 200) : 520 + tier * 200;
  // (leaving is not the news: out in two thirds of a small part's change, about as quick as it slammed in)
  const out = exitMs(MS.quick);
  const total = hold + out;
  // With reduced motion the words do not slam, lift or shake, but they still hold and fade on time
  // (Reanimated would otherwise jump every timing to its end, and the number would be gone on its first frame)
  const still = useReducedMotion();
  const timed = { reduceMotion: ReduceMotion.Never };
  // (the head shake of a sour one runs on plain time)
  const p = useSharedValue(delay > 0 ? 0 : ON_MOUNT);
  // (with no delay it is already a third of the way in on the frame it mounts: fully opaque, still big)
  const land = useSharedValue(delay > 0 ? 0 : 1 / 3);
  const leaveOp = useSharedValue(0);
  const leaveLift = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(fxMs(delay), withTiming(1, { duration: fxMs(total), easing: EASE.linear, ...timed }), ReduceMotion.Never);
    land.value = withDelay(fxMs(delay), withTiming(1, { duration: fxMs(MS.feedback), easing: EASE.enter, ...timed }), ReduceMotion.Never);
    leaveOp.value = withDelay(fxMs(delay + hold), withTiming(1, { duration: fxMs(out), easing: EASE.exitSoft, ...timed }), ReduceMotion.Never);
    // Ease-out upward lift so floating damage numbers glide softly to rest instead of hard-stopping on their final frame
    leaveLift.value = withDelay(fxMs(delay + hold), withTiming(1, { duration: fxMs(out), easing: EASE.ui, ...timed }), ReduceMotion.Never);
    return () => {
      cancelAnimation(p);
      cancelAnimation(land);
      cancelAnimation(leaveOp);
      cancelAnimation(leaveLift);
    };
    // once, on mount: a piece never restarts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const leadSlam = effBigTier >= 5 ? 1.78 : effBigTier === 4 ? 1.7 : STAMP_LAND.lead;
  const big = still ? 1 : lead ? leadSlam : STAMP_LAND.other;
  const rise = still ? 0 : 12 + tier * 6;
  const shake = !!sour && !still;
  const wanted = sticker
    ? STICKER_SIZE + tier * 3
    : lead
      ? LEAD_STAMP_SIZE[tier] + (effBigTier >= 5 ? 6 : effBigTier === 4 ? 3 : 0)
      : STAMP_SIZE[tier];
  // Heavy capitals (fontWeight 900) run wide; reserve sticker chrome + tier>=2 letterSpacing + peak slam scale
  const peakScale = sour ? 1 : big;
  const em = sticker ? 0.76 : 0.78;
  const letterSpacing = tier >= 2 ? 1 : 0;
  const chrome = sticker ? 22 : 0;
  const maxUnscaledWidth = Math.max(40, Math.floor((maxX - 12) / peakScale));
  // A bare positive number ("14!") is as big as its tier says. A long word ("MEGA RAINBOW 254 DMG") is drawn smaller:
  // it must stay on the screen even at peak slam scale, and the Set's own callout should not cover more than two thirds.
  const room = lead ? Math.min(maxX * 0.66, maxUnscaledWidth) : maxUnscaledWidth;
  const textRoom = Math.max(24, room - chrome - text.length * letterSpacing);
  const size = Math.max(sticker ? 11 : 14, Math.min(wanted, Math.floor(textRoom / Math.max(1, text.length * em))));
  // keep the whole word (and its lead comic starburst!) 100% inside [4, maxX - 4] with zero right-edge spike clipping
  const topWordMinW = topWord ? Math.ceil(topWord.length * 8.5 + 18) : 0;
  const width = Math.min(
    maxUnscaledWidth,
    Math.max(topWordMinW, Math.ceil(text.length * size * em + text.length * letterSpacing + chrome))
  );
  const showLeadBurst = !sticker && Boolean(lead) && !sour;
  const unitSize = unit ? Math.max(10, Math.round(size * 0.34)) : 0;
  const stackH = Math.round(size * 1.12) + (unit ? Math.round(unitSize * 0.95) : 0);
  const burstW = Math.max(80, Math.round(Math.max(width, size * 1.65) * 1.44));
  const burstH = Math.max(66, Math.round(stackH * 1.56));
  const leadBurstHalfPad = showLeadBurst ? Math.ceil((burstW - width) / 2) + 4 : 6;
  const overhang = sour ? 6 : lead ? leadBurstHalfPad : Math.ceil(((big - 1) * width) / 2) + 4;
  const minLeft = Math.max(4, Math.min(overhang, Math.floor((maxX - width) / 2)));
  const maxLeft = Math.max(minLeft, maxX - width - overhang);
  // `fromLeft`: the word starts at the point instead of being centred on it (a long word next to a small target)
  const left = Math.max(minLeft, Math.min(maxLeft, fromLeft ? at.x : at.x - width / 2));
  // Celebratory emerald green for player-dealt enemy damage (never error red!), upgrading to royal gold on ULTRA/STARFALL.
  const leadColor = effBigTier >= 5 ? '#FFF3B0' : effBigTier === 4 ? '#F6C844' : '#148A52';
  const style = useAnimatedStyle(() => {
    const t = p.value;
    const l = land.value;
    return {
      // in over the first two frames of the slam (never a pop), out as it lifts
      opacity: t <= 0 ? 0 : Math.min(1, l * 3) * (1 - leaveOp.value),
      transform: [
        { translateX: shake ? seg(t, [0, 0.06, 0.12, 0.18, 0.24], [0, -6, 6, -4, 0]) : 0 },
        { translateY: -rise * leaveLift.value },
        { scale: sour ? 1 : big + (1 - big) * l },
      ],
    };
  });
  const bcx = burstW / 2;
  const bcy = burstH / 2;
  const br = Math.min(bcx, bcy) - 2;
  const topOffset = topWord ? 18 : 0;
  const a11yLabel = [topWord, text, unit].filter(Boolean).join(' ');
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLabel={a11yLabel}
      style={[
        st.abs,
        { left, top: Math.max(2, at.y - size * 0.72 - topOffset * 0.5), width, alignItems: 'center', justifyContent: 'center', zIndex: lead ? 50 : 30 },
        style,
      ]}
      testID={testID ?? `floater-tier-${tier}`}
    >
      {/* Comic jagged amber/gold layered cut-paper starburst behind positive lead damage stamps */}
      {showLeadBurst && (
        <View
          pointerEvents="none"
          style={[
            st.stampBurstWrap,
            {
              width: burstW,
              height: burstH,
              left: (width - burstW) / 2,
              top: topOffset + (stackH - burstH) / 2,
            },
          ]}
        >
          <Svg width={burstW} height={burstH}>
            <Polygon points={starPoints(11, br, br * 0.56, bcx + 3.0, bcy + 4.0)} fill="rgba(48, 28, 12, 0.36)" />
            <Polygon points={starPoints(11, br, br * 0.56, bcx, bcy)} fill="#FFF8E4" stroke="#4A2C16" strokeWidth={1.6} strokeLinejoin="round" />
            <Polygon points={starPoints(11, br * 0.88, br * 0.48, bcx + 2.0, bcy + 2.8)} fill="rgba(48, 28, 12, 0.34)" />
            <Polygon points={starPoints(11, br * 0.88, br * 0.48, bcx, bcy)} fill={effBigTier >= 5 ? '#C98A1A' : effBigTier === 4 ? '#7C3AED' : '#D97706'} stroke="#4A2C16" strokeWidth={1.5} strokeLinejoin="round" />
            <Polygon points={starPoints(9, br * 0.68, br * 0.36, bcx + 1.4, bcy + 2.0, 0.22)} fill="rgba(48, 28, 12, 0.3)" />
            <Polygon points={starPoints(9, br * 0.68, br * 0.36, bcx, bcy, 0.22)} fill={effBigTier >= 5 ? '#E8AE28' : effBigTier === 4 ? '#A855F7' : '#F59E0B'} stroke="#4A2C16" strokeWidth={1.3} strokeLinejoin="round" />
            <Polygon points={starPoints(8, br * 0.48, br * 0.25, bcx, bcy, -0.15)} fill="#FEF08A" stroke="#4A2C16" strokeWidth={1.1} strokeLinejoin="round" />
          </Svg>
        </View>
      )}
      {topWord && (
        <View style={[st.sticker, st.leadTopWordPill]} testID="fx-lead-word">
          <Text numberOfLines={1} style={[st.leadTopWordText, { color: topWordColor ?? leadColor }]}>
            {topWord}
          </Text>
        </View>
      )}
      <View style={[st.stampTextLayer, sticker && st.sticker]}>
        <Text
          numberOfLines={1}
          // Bold comic cut-paper damage stamps with thick warm-white die-cut outline & sepia cast shadow
          style={[
            st.stamp,
            { color: lead ? leadColor : color, fontSize: size, lineHeight: size * 1.06 },
            !sticker && (lead ? (effBigTier >= 4 ? st.stampSupernova : st.stampLead) : st.stampGlow),
            !sticker && (lead ? WEB_PAPER_LEAD_SHADOW : WEB_PAPER_STAMP_SHADOW),
            tier >= 2 && st.stampHeavy,
          ]}
        >
          {text}
        </Text>
        {unit && !sticker && (
          <Text
            numberOfLines={1}
            style={[
              st.stamp,
              st.leadUnitText,
              { color: lead ? leadColor : color, fontSize: unitSize, lineHeight: unitSize * 1.1 },
              lead ? (effBigTier >= 4 ? st.stampSupernova : st.stampLead) : st.stampGlow,
              WEB_PAPER_STAMP_SHADOW,
            ]}
          >
            {unit}
          </Text>
        )}
      </View>
    </Animated.View>
  );
};

/**
 * A moment of the fight itself (opening FIGHT!, wave banner, or knockout):
 * a tilted plate that slams in with tokenized `EASE.pop`, holds cleanly, and
 * lifts away with eased deceleration + `EASE.exitSoft` opacity (zero linear ramps).
 * Under reduced motion, holds a crisp fade-in/out with `STAYS` and static scale 1.
 */
export const Banner: React.FC<{ rect: Rect; text: string; color: string; delay?: number }> = ({ rect, text, color, delay = 0 }) => {
  const still = useReducedMotion();
  const enterOp = useSharedValue(0);
  const enterScale = useSharedValue(still ? 1 : 1.75);
  const leaveOp = useSharedValue(0);
  const leaveLift = useSharedValue(0);

  useEffect(() => {
    const enterMs = still ? ACCESSIBLE.fadeMs : MS.quick;
    const holdEndMs = 540;
    const leaveMs = still ? ACCESSIBLE.fadeMs : exitMs(MS.move);

    enterOp.value = withDelay(
      fxMs(delay),
      withTiming(1, { duration: fxMs(still ? ACCESSIBLE.fadeMs : 80), easing: EASE.ui, ...STAYS }),
      STAYS.reduceMotion
    );
    if (still) {
      enterScale.value = 1;
    } else {
      // Slam in with EASE.pop, then subtle Disney #12 moving-hold micro-swell (1.0 -> 1.025) so hold stays alive
      enterScale.value = withDelay(
        fxMs(delay),
        withSequence(
          withTiming(1, { duration: fxMs(enterMs), easing: EASE.pop }),
          withTiming(1.025, { duration: fxMs(Math.max(80, holdEndMs - enterMs)), easing: EASE.drift })
        )
      );
    }
    leaveOp.value = withDelay(
      fxMs(delay + holdEndMs),
      withTiming(1, { duration: fxMs(leaveMs), easing: EASE.exitSoft, ...STAYS }),
      STAYS.reduceMotion
    );
    if (!still) {
      leaveLift.value = withDelay(
        fxMs(delay + holdEndMs),
        withTiming(1, { duration: fxMs(leaveMs), easing: EASE.ui })
      );
    }

    return () => {
      cancelAnimation(enterOp);
      cancelAnimation(enterScale);
      cancelAnimation(leaveOp);
      cancelAnimation(leaveLift);
    };
    // once, on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // As big as fits: a short shout ("K.O.!") fills the board, a longer one ("BOSS FIGHT!") is sized to stay on it
  const size = Math.max(26, Math.min(64, rect.w * 0.17, (rect.w - 40) / (text.length * 0.62 + 1)));
  const isGoldBanner = color.toUpperCase() === PAPER.gold.toUpperCase() || color.toUpperCase() === '#FFDE00';
  const style = useAnimatedStyle(() => ({
    opacity: enterOp.value * (1 - leaveOp.value),
    transform: [
      { translateY: still ? 0 : -24 * leaveLift.value },
      { scale: enterScale.value },
      { rotate: '-5deg' },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[st.abs, { left: rect.x, top: rect.y + rect.h * 0.34 - size, width: rect.w, alignItems: 'center' }, style]}
      testID="fx-banner"
    >
      <View
        style={[
          st.bannerPlate,
          {
            backgroundColor: color,
            borderColor: isGoldBanner ? PAPER.goldEdge : WHITE,
            borderBottomColor: isGoldBanner ? '#A07414' : PAPER.ink,
            paddingHorizontal: size * 0.52,
            borderRadius: size * 0.28,
          },
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            st.bannerStitch,
            {
              borderRadius: Math.max(4, size * 0.28 - 5),
              borderColor: isGoldBanner ? 'rgba(130, 88, 12, 0.52)' : 'rgba(251, 248, 241, 0.58)',
            },
          ]}
        />
        <Text
          numberOfLines={1}
          style={[
            st.bannerText,
            isGoldBanner && st.bannerTextGold,
            { fontSize: size, lineHeight: size * 1.16 },
          ]}
        >
          {text}
        </Text>
      </View>
    </Animated.View>
  );
};

/** A small dark tag under the weapon, skill or evolution that just fired, naming it. */
export const Tag: React.FC<{ at: Point; text: string; maxX: number }> = ({ at, text, maxX }) => {
  const still = useReducedMotion();
  const enterOp = useSharedValue(0);
  const enterPop = useSharedValue(still ? 1 : 0);
  const leaveOp = useSharedValue(0);

  useEffect(() => {
    enterOp.value = withTiming(1, { duration: fxMs(still ? ACCESSIBLE.fadeMs : 72), easing: EASE.ui, ...STAYS });
    if (!still) {
      enterPop.value = withTiming(1, { duration: fxMs(MS.feedback), easing: EASE.popSoft });
    }
    leaveOp.value = withDelay(
      fxMs(520),
      withTiming(1, { duration: fxMs(exitMs(MS.quick)), easing: EASE.exitSoft, ...STAYS }),
      STAYS.reduceMotion
    );
    return () => {
      cancelAnimation(enterOp);
      cancelAnimation(enterPop);
      cancelAnimation(leaveOp);
    };
    // once, on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const width = Math.max(0, Math.min(maxX - 8, text.length * 6.4 + 14));
  const left = Math.max(4, Math.min(Math.max(4, maxX - width - 4), at.x - width / 2));
  const style = useAnimatedStyle(() => ({
    opacity: enterOp.value * (1 - leaveOp.value),
    transform: [
      { translateY: still ? 0 : (1 - enterPop.value) * -5 },
      { scale: still ? 1 : 0.78 + 0.22 * enterPop.value },
    ],
  }));
  return (
    <Animated.View pointerEvents="none" style={[st.abs, st.tag, { left, top: at.y, width }, style]} testID="fx-source-tag">
      <Text numberOfLines={1} style={st.tagText}>{text}</Text>
    </Animated.View>
  );
};

// ─── A card that is no longer there ───────────────────────────────

/** How a card leaves or transforms: 'throw' flies to foe, 'flip' lifts and flips a hidden card face-up in place */
export type GhostBreak = 'shatter' | 'vaporise' | 'throw' | 'flip';

/** Exaggerated throw physics for Set cards (velocity stretch, bolder pullback/bank & wobble). */
export const THROW_PHYSICS = {
  /** Share of the flight spent coiling back before launch */
  pickUp: 0.16,
  /** Scale at wind-up apex and at target contact */
  lift: 1.14,
  arrive: 0.34,
  /** Pullback distance away from target at 90 px card reference (px) */
  drawBack: 16,
  /** Maximum mid-flight bank angle (±deg) */
  bankDeg: 42,
  /** Volume-preserving mid-flight velocity stretch (scaleY / scaleX ≈ 1.18 / 0.86) */
  stretchPeakY: 1.18,
  squashPeakX: 0.86,
  /** Transverse off-center wobble amplitude (px) */
  wobblePx: 3,
  /** Initial velocity share on release */
  launch: 0.38,
  /** Arc bow fraction, cap, and 3-card fan spread (px) */
  bowShare: 0.07,
  bowMax: 24,
  fan: 12,
} as const;

/** Shared flight arc bow so `Ghost` and `SwishRibbon` follow the exact same curve. */
export const ghostBendOf = (len: number, order = 0): number =>
  Math.max(4, Math.min(THROW_PHYSICS.bowMax, len * THROW_PHYSICS.bowShare) + (order - 1) * THROW_PHYSICS.fan);

const TIER_HOLD_MS = [48, 64, 96, 136] as const;
const MOVE_HOLD_MULT: Record<string, number> = {
  hit: 1,
  rainbow: 1.15,
  surge_hit: 1.2,
  blast: 1.25,
  pinata_break: 1.25,
  laser: 0.9,
  ricochet: 0.85,
  link_burst: 0.85,
  parry: 1.15,
  perfect_parry: 1.35,
};

/** Impact freeze duration (ms) matching Sakurai's tier-scaled hitstop table. */
export const ghostHitstopHoldMs = (tier: HitTier, moveKind?: string): number =>
  Math.min(145, Math.round(TIER_HOLD_MS[tier] * ((moveKind && MOVE_HOLD_MULT[moveKind]) || 1)));

/** How long each way of leaving takes (the stage keeps the ghost mounted this long) */
export const GHOST_BREAK_MS: Record<GhostBreak, number> = FX_BUDGET.ghostBreakMs;

/** Sample a point on a quadratic Bézier curve `P0 -> C -> P2` at `t` in `[0, 1]`. */
const quadPt = (p0: Point, ctrl: Point, p2: Point, t: number): Point => {
  const m = 1 - t;
  return {
    x: m * m * p0.x + 2 * m * t * ctrl.x + t * t * p2.x,
    y: m * m * p0.y + 2 * m * t * ctrl.y + t * t * p2.y,
  };
};

const subCurvePath = (p0: Point, ctrl: Point, p2: Point, t0: number, t1: number): string => {
  const a = quadPt(p0, ctrl, p2, t0);
  const mid = quadPt(p0, ctrl, p2, (t0 + t1) / 2);
  const b = quadPt(p0, ctrl, p2, t1);
  // Control point that passes the quadratic through `mid` at 0.5
  const cx = 2 * mid.x - 0.5 * (a.x + b.x);
  const cy = 2 * mid.y - 0.5 * (a.y + b.y);
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
};

/**
 * Curved color-matched swish ribbon trailing a thrown `Ghost` card (Ep. #177).
 * Three width-tapered quadratic Bézier segments with `#161412` ink outer stroke;
 * strictly GPU `opacity` animated and skipped under `useReducedMotion`.
 */
export const SwishRibbon: React.FC<{
  from: Point;
  to: Point;
  bend: number;
  color: string;
  delay?: number;
  ms: number;
  testID?: string;
}> = ({ from, to, bend, color, delay = 0, ms, testID }) => {
  const reduced = useReducedMotion();
  const total = Math.max(80, ms + 48);
  const flightRatio = Math.min(1, ms / total);
  const p = useProgress(total, delay, EASE.linear);

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  // Matches Ghost's sideways normal `(uy, -ux)` so the ribbon traces the exact flight arc
  const ux = dx / len;
  const uy = dy / len;
  // Generous curved stage-side paper-wind arrival arc (avoids slicing straight across TraitChecks / Formula Ribbon)
  const ctrl: Point = {
    x: (from.x + to.x) / 2 + uy * bend * 2.4,
    y: (from.y + to.y) / 2 - ux * bend * 2.4,
  };

  const pad = 28;
  const minX = Math.min(from.x, to.x, ctrl.x) - pad;
  const minY = Math.min(from.y, to.y, ctrl.y) - pad;
  const w = Math.max(24, Math.max(from.x, to.x, ctrl.x) + pad - minX);
  const h = Math.max(24, Math.max(from.y, to.y, ctrl.y) + pad - minY);

  const lp0: Point = { x: from.x - minX, y: from.y - minY };
  const lctrl: Point = { x: ctrl.x - minX, y: ctrl.y - minY };
  const lp2: Point = { x: to.x - minX, y: to.y - minY };

  const segTail = subCurvePath(lp0, lctrl, lp2, 0.72, 0.84);
  const segMid = subCurvePath(lp0, lctrl, lp2, 0.8, 0.92);
  const segHead = subCurvePath(lp0, lctrl, lp2, 0.88, 0.99);

  // Each segment reveals strictly BEHIND the accelerating thrown Ghost card
  // with smooth cubic-out scale whip (zero hard-stop or fade-only artifacts).
  const tailStyle = useAnimatedStyle(() => {
    const t = p.value;
    const f = flightRatio;
    const u = Math.max(0, Math.min(1, (t - 0.24 * f) / Math.max(0.05, 0.54 * f)));
    const easeOut = 1 - (1 - u) * (1 - u) * (1 - u);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : seg(t, [0, 0.24 * f, 0.44 * f, 0.78 * f, 1], [0, 0, 0.72, 0, 0]),
      transform: [{ scale: 0.88 + 0.14 * easeOut }],
    };
  });
  const midStyle = useAnimatedStyle(() => {
    const t = p.value;
    const f = flightRatio;
    const u = Math.max(0, Math.min(1, (t - 0.48 * f) / Math.max(0.05, 0.46 * f)));
    const easeOut = 1 - (1 - u) * (1 - u) * (1 - u);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : seg(t, [0, 0.48 * f, 0.72 * f, Math.min(0.98, 0.98 * f + 0.08), 1], [0, 0, 0.78, 0, 0]),
      transform: [{ scale: 0.88 + 0.14 * easeOut }],
    };
  });
  const headStyle = useAnimatedStyle(() => {
    const t = p.value;
    const f = flightRatio;
    const u = Math.max(0, Math.min(1, (t - 0.68 * f) / Math.max(0.05, 1 - 0.68 * f)));
    const easeOut = 1 - (1 - u) * (1 - u) * (1 - u);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : seg(t, [0, 0.68 * f, 0.9 * f, 1], [0, 0, 0.84, 0]),
      transform: [{ scale: 0.88 + 0.14 * easeOut }],
    };
  });

  if (reduced) return null;

  return (
    <View
      pointerEvents="none"
      testID={testID ?? 'fx-swish-ribbon'}
      style={[st.abs, { left: minX, top: minY, width: w, height: h }]}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, tailStyle]}>
        <Svg width={w} height={h}>
          <Path d={segTail} fill="none" stroke={PAPER_CAST} strokeWidth={3.0} strokeLinecap="round" opacity={0.28} />
          <Path d={segTail} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" opacity={0.42} />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, midStyle]}>
        <Svg width={w} height={h}>
          <Path d={segMid} fill="none" stroke={PAPER_CAST} strokeWidth={4.4} strokeLinecap="round" opacity={0.34} />
          <Path d={segMid} fill="none" stroke={color} strokeWidth={3.0} strokeLinecap="round" opacity={0.54} />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, headStyle]}>
        <Svg width={w} height={h}>
          <Path d={segHead} fill="none" stroke={PAPER_CAST} strokeWidth={5.8} strokeLinecap="round" opacity={0.38} />
          <Path d={segHead} fill="none" stroke={color} strokeWidth={4.2} strokeLinecap="round" opacity={0.64} />
        </Svg>
      </Animated.View>
    </View>
  );
};

/**
 * Quick 160 ms Disney-style Synergy morph pop rendered on a board card when
 * an elemental/synergy beat triggers in-place without removing the card
 * (e.g. standalone `fire` ignition). Strictly GPU transform + opacity and
 * 0 ms added to `FX_BUDGET`.
 */
export const CardMorphPop: React.FC<{
  rect: Rect;
  synergy: SynergyAttrId;
  delay?: number;
  ms?: number;
}> = ({ rect, synergy, delay = 0, ms = 180 }) => {
  const reduced = useReducedMotion();
  const p = useProgress(ms, delay, EASE.ui);
  const spec = SYNERGY_CARD_MORPHS[synergy];
  const glyphSize = Math.max(30, Math.round(unitOf(rect) * 0.72));

  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (reduced) {
      return {
        opacity: t <= 0 || t >= 1 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.9, 0.9, 0]),
      };
    }
    const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : seg(t, [0, 0.16, 0.65, 1], [0, 1, 0.95, 0]),
      transform: [
        { scaleX: seg(t, [0, 0.22, 0.55, 1], [0.42, 1.18, 1.04, 0.86 + 0.14 * easeOut]) },
        { scaleY: seg(t, [0, 0.22, 0.55, 1], [0.42, 0.92, 1.12, 0.86 + 0.14 * easeOut]) },
        { translateY: -8 * easeOut },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      testID={`fx-card-morph-pop-${synergy}`}
      style={[
        st.abs,
        {
          left: rect.x,
          top: rect.y,
          width: rect.w,
          height: rect.h,
          borderRadius: 12,
          backgroundColor: `${spec.bgTint}D9`,
          borderWidth: 2,
          borderColor: spec.accent,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <CardMorphGlyph synergy={synergy} size={glyphSize} />
    </Animated.View>
  );
};

/**
 * Dedicated celebratory 3D flip-up reveal for a previously face-down card (`how === 'flip'`).
 *
 * Holds the face-down `?` cardstock steadily over the slot while Set cards fly and explosions
 * detonate (`broken === false`), then plays a clear lift -> 90° edge-on spin -> bright face-up
 * unfold + sunlit golden sheen -> tactile settle back onto the identical live card underneath.
 * An opaque warm-parchment board recess (`PAPER.creamDeep`) hides the already-flipped live card
 * underneath during the 3D spin so the front face never peeks through prematurely.
 */
const CardFlipGhost: React.FC<{
  rect: Rect;
  card: CardType;
  broken: boolean;
  ms: number;
  reduced: boolean;
}> = memo(function CardFlipGhost({ rect, card, broken, ms, reduced }) {
  const p = useSharedValue(0);
  const revealedCard = React.useMemo<CardType>(() => ({ ...card, isFaceDown: false }), [card]);
  const mid = ms > 0 ? Math.min(0.65, Math.max(0.25, CARD_FLIP_MIDPOINT_MS / ms)) : 0.4375;

  useEffect(() => {
    if (broken) {
      p.value = withTiming(
        1,
        reduced
          ? { duration: fxMs(ACCESSIBLE.fadeMs * 2), easing: EASE.ui, ...STAYS }
          : { duration: fxMs(ms), easing: EASE.linear }
      );
    }
    return () => cancelAnimation(p);
  }, [broken, ms, reduced, p]);

  // Opaque sunlit cream-parchment board recess masks the live face-up card & drop shadow underneath
  // until the flipping card lands completely flat on top (`t >= 0.96`), avoiding double-card bleed or fade-only edges.
  const recessStyle = useAnimatedStyle(() => {
    if (!broken) return { opacity: 1 };
    const t = p.value;
    if (reduced) return { opacity: t < 0.92 ? 1 : 0 };
    return { opacity: t < 0.96 ? 1 : 0 };
  });

  // Soft cast shadow oval directly underneath the rising card for crisp 3D height feel
  const shadowStyle = useAnimatedStyle(() => {
    if (!broken || reduced) return { opacity: 0, transform: [{ scaleX: 0.9 }, { scaleY: 0.9 }] };
    const t = p.value;
    return {
      opacity: seg(t, [0, 0.14, mid, 0.78, 1], [0, 0.34, 0.68, 0.26, 0]),
      transform: [
        { scaleX: seg(t, [0, 0.14, mid, 0.78, 1], [0.92, 0.98, 0.72, 1.02, 0.94]) },
        { scaleY: seg(t, [0, 0.14, mid, 0.78, 1], [0.85, 0.95, 1.15, 0.9, 0.85]) },
      ],
    };
  });

  // Card anticipation crouch -> energetic lift -> pop at reveal -> tactile landing settle
  const bodyStyle = useAnimatedStyle(() => {
    if (!broken || reduced) return { transform: [{ translateY: 0 }, { scale: 1 }, { rotate: '0deg' }] };
    const t = p.value;
    return {
      transform: [
        { translateY: seg(t, [0, 0.1, 0.26, mid, 0.68, 0.86, 1], [0, 2.5, -13, -15, -4, 2.5, 0]) },
        { scale: seg(t, [0, 0.1, 0.26, mid, 0.58, 0.86, 1], [1, 0.96, 1.13, 1.16, 1.2, 0.97, 1]) },
        { rotate: `${seg(t, [0, 0.12, mid, 0.6, 0.86, 1], [0, -2.5, -4.5, 3.5, -1, 0])}deg` },
      ],
    };
  });

  // Back face (`?` cardstock): lifts first, then spins smoothly 0° -> 90° right into the midpoint
  const backFaceStyle = useAnimatedStyle(() => {
    if (!broken) return { opacity: 1, transform: [{ perspective: 720 }, { rotateY: '0deg' }] };
    const t = p.value;
    if (reduced) {
      return { opacity: seg(t, [0, 0.5, 1], [1, 0, 0]) };
    }
    return {
      opacity: t < mid ? 1 : 0,
      transform: [
        { perspective: 720 },
        { rotateY: `${seg(t, [0, 0.18, mid], [0, 8, 90])}deg` },
      ],
    };
  });

  // Revealed front face: snaps open -90° -> +6° -> -2° -> 0° starting on the exact reveal midpoint
  const frontFaceStyle = useAnimatedStyle(() => {
    if (!broken) return { opacity: 0, transform: [{ perspective: 720 }, { rotateY: '-90deg' }] };
    const t = p.value;
    if (reduced) {
      return { opacity: seg(t, [0, 0.45, 1], [0, 1, 1]) };
    }
    return {
      opacity: t >= mid ? 1 : 0,
      transform: [
        { perspective: 720 },
        { rotateY: `${seg(t, [mid, 0.72, 0.88, 1], [-90, 6, -2, 0])}deg` },
      ],
    };
  });

  // Sunlit golden highlight wash on the newly revealed face peaking at the snap-open midpoint
  const sheenStyle = useAnimatedStyle(() => {
    if (!broken) return { opacity: 0 };
    const t = p.value;
    if (reduced) {
      return { opacity: seg(t, [0, 0.45, 0.7, 1], [0, 0.34, 0.18, 0]) };
    }
    return {
      opacity: seg(t, [0, mid - 0.01, mid + 0.04, 0.7, 1], [0, 0, 0.44, 0.14, 0]),
    };
  });

  const shadowW = rect.w * 0.82;
  const shadowH = Math.max(12, rect.h * 0.16);

  return (
    <View
      pointerEvents={broken ? 'none' : 'auto'}
      style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: 18 }]}
      testID="fx-card-flip-ghost"
    >
      <Animated.View
        pointerEvents="none"
        style={[
          st.abs,
          { left: -2, top: -2, right: -2, bottom: -4, borderRadius: 12, backgroundColor: '#EFE6D5' },
          recessStyle,
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          st.abs,
          {
            left: (rect.w - shadowW) / 2,
            top: rect.h - shadowH * 0.65,
            width: shadowW,
            height: shadowH,
            borderRadius: 999,
            backgroundColor: 'rgba(54, 41, 32, 0.28)',
          },
          shadowStyle,
        ]}
      />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, bodyStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, backFaceStyle]}>
          <StaticCardFace card={card} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, frontFaceStyle]}>
          <StaticCardFace card={revealedCard} />
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: 12, backgroundColor: '#FFE875' },
              sheenStyle,
            ]}
          />
        </Animated.View>
      </Animated.View>
    </View>
  );
});

/**
 * The card that was in a slot before something removed it. The engine swaps
 * in the next card at once; an unbroken covering ghost sits on top until its
 * beat arrives, while flying thrown cards and breaking ghosts use
 * `pointerEvents="none"` so freshly dealt cards underneath stay
 * immediately tappable.
 */
export const Ghost: React.FC<{
  rect: Rect;
  card: CardType;
  broken: boolean;
  how: GhostBreak;
  color: string;
  to?: Point | null;
  order?: number;
  ms?: number;
  /** Optional hitstop freeze hold on arrival before unmount. */
  holdMs?: number;
  /** Optional 15-node Synergy Graph Disney morph glyph shown right inside `totalDuration`. */
  morphSynergy?: SynergyAttrId | null;
  /** Enable Dopamine Max bespoke physical card destruction (16 distinct weapon choreographies). */
  dopamineMax?: boolean;
  /** Resolved Dopamine Max profile for the firing weapon/event. */
  dopamineProfile?: WeaponVfxProfile | null;
  /** Canonical weapon name for rendering the weapon's own `<WeaponArtwork>` SVG on the card. */
  weaponName?: string | null;
  /** Weapon rarity trim forwarded to `<WeaponArtwork>` (`'legendary'` on active evolutions). */
  weaponRarity?: WeaponRarity;
  /** Effective damage dealt by the dominant effect taking charge of this card (scales launch velocity). */
  damage?: number;
  /** True when part of a battle-winning finishing blow (simulates 2× damage for extra launch weight). */
  isFinishingBlow?: boolean;
  /** When true, flying card pieces bounce off the stage viewport edges (`stageSize`). */
  edgeBounce?: boolean;
  /** Stage viewport dimensions for `edgeBounce` reflections. */
  stageSize?: { w: number; h: number };
  /** True when DopamineMaxLayer renders the weapon icon ON TOP of the 2D particle canvas. */
  suppressEmbeddedIcon?: boolean;
  /** True when a higher-damage weapon out-damaged the lead Set and took charge of breaking this card. */
  dominantOverride?: boolean;
}> = memo(function Ghost({
  rect,
  card,
  broken,
  how,
  color,
  to,
  order = 0,
  ms,
  holdMs = 0,
  morphSynergy = null,
  dopamineMax = false,
  dopamineProfile = null,
  weaponName = null,
  weaponRarity,
  damage,
  isFinishingBlow = false,
  edgeBounce = false,
  stageSize,
  suppressEmbeddedIcon = false,
  dominantOverride = false,
}) {
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  const thrown = how === 'throw';
  const flightDuration = ms ?? GHOST_BREAK_MS[how];
  const totalDuration = thrown && holdMs > 0 ? flightDuration + holdMs : flightDuration;
  const flightShare = totalDuration > 0 ? Math.min(1, flightDuration / totalDuration) : 1;
  const morphSpec = morphSynergy ? SYNERGY_CARD_MORPHS[morphSynergy] : null;
  const glyphSize = Math.max(34, Math.round(unitOf(rect) * 0.78));

  useEffect(() => {
    if (broken) {
      p.value = withTiming(1, {
        duration: fxMs(totalDuration),
        easing: thrown || morphSynergy ? EASE.linear : EASE.impact,
      });
    }
    return () => cancelAnimation(p);
  }, [broken, totalDuration, thrown, morphSynergy, p]);

  const dx = to ? to.x - (rect.x + rect.w / 2) : 0;
  const dy = to ? to.y - (rect.y + rect.h / 2) : -rect.h * 0.4;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const bend = ghostBendOf(len, order);
  const spin = order % 2 ? -1 : 1;
  const drawBackPx = THROW_PHYSICS.drawBack * Math.max(0.85, unitOf(rect) / 90);
  const pivotOrigin = order % 2 ? '36% 58%' : '64% 58%';

  const style = useAnimatedStyle(() => {
    const rawT = p.value;
    if (thrown) {
      if (reduced) {
        return {
          opacity: seg(rawT, [0, 0.65, 1], [1, 0.85, 0]),
          transform: [{ scale: CARD_MOTION.pickedScale }],
        };
      }
      // Clamp normalized flight time at 1.0 so the card holds cleanly at the foe's edge across hitstop
      const t = flightShare > 0 ? Math.min(1, rawT / flightShare) : 1;
      const pickFrac = t < THROW_PHYSICS.pickUp ? t / THROW_PHYSICS.pickUp : 1;
      const pickEase = 1 - (1 - pickFrac) * (1 - pickFrac) * (1 - pickFrac);
      const u = seg(t, [0, THROW_PHYSICS.pickUp, 1], [0, 0, 1]);
      // ease-in, already moving as it leaves the hand, accelerating into impact
      const fly = u * (THROW_PHYSICS.launch + (1 - THROW_PHYSICS.launch) * u);
      const back = drawBackPx * (t < THROW_PHYSICS.pickUp ? pickEase : seg(t, [THROW_PHYSICS.pickUp, THROW_PHYSICS.pickUp * 2], [1, 0]));
      const bow = Math.sin(Math.PI * u) * bend;
      const wobble = Math.sin(u * Math.PI * 4) * THROW_PHYSICS.wobblePx * (1 - u);
      const baseScale =
        t < THROW_PHYSICS.pickUp
          ? CARD_MOTION.pickedScale + (THROW_PHYSICS.lift - CARD_MOTION.pickedScale) * pickEase
          : THROW_PHYSICS.lift + (THROW_PHYSICS.arrive - THROW_PHYSICS.lift) * fly;
      // Mid-flight volume-preserving velocity stretch (1.18 Y / 0.86 X peak at u = 0.5)
      const stretchPhase = Math.sin(Math.PI * u);
      const stretchY = 1 + (THROW_PHYSICS.stretchPeakY - 1) * stretchPhase;
      const squashX = 1 - (1 - THROW_PHYSICS.squashPeakX) * stretchPhase;
      return {
        // Whole all the way: holds crisp on the target edge across hitstop until unmounted
        opacity: 1,
        transform: [
          { translateX: dx * fly - ux * back + uy * (bow + wobble) },
          { translateY: dy * fly - uy * back - ux * (bow + wobble) },
          { scaleX: baseScale * squashX },
          { scaleY: baseScale * stretchY },
          { rotate: `${spin * THROW_PHYSICS.bankDeg * fly}deg` },
        ],
      };
    }
    if (reduced) {
      return { opacity: seg(rawT, [0, 0.55, 1], [1, 0.82, 0]) };
    }
    if (morphSynergy) {
      // Disney anticipation squash → bold synergy silhouette hold → clean vanish into FX
      return how === 'vaporise'
        ? {
            opacity: seg(rawT, [0, 0.8, 1], [1, 1, 0]),
            transform: [
              { scaleX: seg(rawT, [0, 0.2, 0.65, 1], [1, 1.14, 1.06, 1.2]) },
              { scaleY: seg(rawT, [0, 0.2, 0.65, 1], [1, 0.82, 1.04, 0.08]) },
            ],
          }
        : {
            opacity: seg(rawT, [0, 0.84, 1], [1, 1, 0]),
            transform: [
              { scaleX: seg(rawT, [0, 0.18, 0.45, 0.84, 1], [1, 1.15, 0.96, 1.12, 0.62]) },
              { scaleY: seg(rawT, [0, 0.18, 0.45, 0.84, 1], [1, 0.84, 1.12, 1.06, 0.62]) },
              { rotate: `${seg(rawT, [0, 0.22, 0.68, 1], [0, -5, 5, 10])}deg` },
            ],
          };
    }
    return how === 'vaporise'
      ? { opacity: seg(rawT, [0, 0.5, 1], [1, 1, 0]), transform: [{ scaleX: seg(rawT, [0, 0.3, 1], [1, 1.08, 1.2]) }, { scaleY: seg(rawT, [0, 0.3, 1], [1, 0.9, 0.04]) }] }
      : { opacity: seg(rawT, [0, 0.45, 1], [1, 1, 0]), transform: [{ scale: seg(rawT, [0, 0.3, 1], [1, 1.14, 0.35]) }, { rotate: `${rawT * 16}deg` }] };
  });

  const showClassicWeapon = !thrown && hasWeaponArtwork(weaponName);
  const showClassicMorph = Boolean(morphSynergy || showClassicWeapon);

  // Original card shapes recede as the Disney morph silhouette emerges
  const cardShapesStyle = useAnimatedStyle(() => {
    if (!showClassicMorph || thrown) return { opacity: 1 };
    return { opacity: seg(p.value, [0, 0.08, 0.24, 1], [1, 0.85, 0.14, 0.05]) };
  });

  // A thrown card flies as itself (no wash); a broken one washes out (or tints into its morph backdrop)
  const tint = useAnimatedStyle(() => {
    if (thrown) return { opacity: 0 };
    if (showClassicMorph) {
      return { opacity: seg(p.value, [0, 0.08, 0.22, 0.86, 1], [0, 0.55, 0.95, 0.92, 0]) };
    }
    return { opacity: seg(p.value, [0, 0.25, 1], [0, 0.85, 0.6]) };
  });

  // Weapon artwork (or fallback Synergy Morph Glyph) popping out of the squashed card center
  const morphStyle = useAnimatedStyle(() => {
    const t = p.value;
    if (!showClassicMorph) return { opacity: 0 };
    if (thrown) {
      if (reduced) {
        return { opacity: seg(t, [0, 0.15, 0.4, 0.55], [0, 0.85, 0.85, 0]) };
      }
      return {
        opacity: seg(t, [0, 0.06, 0.28, 0.48], [0, 0.96, 0.92, 0]),
        transform: [{ scale: seg(t, [0, 0.16, 0.42], [0.45, 1.16, 0.82]) }],
      };
    }
    if (reduced) {
      return { opacity: seg(t, [0, 0.14, 0.8, 1], [0, 0.96, 0.96, 0]) };
    }
    return {
      opacity: seg(t, [0, 0.06, 0.18, 0.86, 1], [0, 0.78, 1, 1, 0]),
      transform: [
        { scale: seg(t, [0, 0.16, 0.36, 0.82, 1], [0.42, 1.06, 1.2, 1.12, 1.26]) },
        { rotate: `${seg(t, [0, 0.28, 0.68, 1], [-10, 6, -4, 6])}deg` },
      ],
    };
  });

  // Face-down card flip-up reveal: dedicated 3D lift, turn, sunlit sheen & tactile settle
  if (how === 'flip') {
    return (
      <CardFlipGhost
        rect={rect}
        card={card}
        broken={broken}
        ms={flightDuration}
        reduced={Boolean(reduced)}
      />
    );
  }

  // Dopamine Max physical card destruction: bespoke break for weapon/collateral cards AND
  // when a higher-damage weapon takes visual charge of a lead Set card (`dominantOverride`)
  if (dopamineMax && (!thrown || dominantOverride) && dopamineProfile) {
    return (
      <View
        pointerEvents={broken ? 'none' : 'auto'}
        style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}
        testID="fx-ghost"
      >
        <DopamineCardDestruction
          rect={{ x: 0, y: 0, w: rect.w, h: rect.h }}
          card={card}
          styleKind={dopamineProfile.destruction}
          primaryColor={dopamineProfile.primaryColor}
          secondaryColor={dopamineProfile.secondaryColor}
          coreColor={dopamineProfile.coreColor}
          inkColor={dopamineProfile.inkColor}
          weaponName={weaponName}
          weaponRarity={weaponRarity}
          icon={dopamineProfile.icon}
          damage={damage}
          isFinishingBlow={isFinishingBlow}
          edgeBounce={edgeBounce}
          stageRect={rect}
          stageSize={stageSize}
          suppressEmbeddedIcon={suppressEmbeddedIcon}
          ms={dominantOverride ? FX_BUDGET.ghostBreakMs.shatter : totalDuration}
          broken={broken}
          reduced={Boolean(reduced)}
        />
      </View>
    );
  }

  return (
    // Only unbroken covering ghosts intercept taps; thrown cards and breaking ghosts never swallow taps on fresh dealt cards.
    <Animated.View
      pointerEvents={thrown || broken ? 'none' : 'auto'}
      style={[
        st.abs,
        { left: rect.x, top: rect.y, width: rect.w, height: rect.h, ...(thrown ? { transformOrigin: pivotOrigin } : null) },
        style,
      ]}
      testID="fx-ghost"
    >
      {/* (a thrown card is drawn whole, not dimmed like a card you cannot tap: it is the Set itself, in flight) */}
      <Animated.View style={[StyleSheet.absoluteFill, cardShapesStyle]}>
        <StaticCardFace card={card} disabled={!thrown} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: 12,
            backgroundColor: morphSpec ? morphSpec.bgTint : how === 'vaporise' ? color : WHITE,
            ...(morphSpec ? { borderWidth: 2.5, borderColor: morphSpec.accent } : null),
          },
          tint,
        ]}
      />
      {showClassicMorph && (
        <Animated.View
          pointerEvents="none"
          testID={morphSynergy ? `fx-card-morph-${morphSynergy}` : 'fx-card-morph-weapon'}
          style={[StyleSheet.absoluteFill, st.morphCenter, morphStyle]}
        >
          {showClassicWeapon ? (
            <View
              pointerEvents="none"
              testID="fx-card-morph-weapon-artwork"
              accessibilityLabel={weaponName!}
              style={{ width: glyphSize, height: glyphSize }}
            >
              <WeaponArtwork name={weaponName!} rarity={weaponRarity} />
            </View>
          ) : morphSynergy ? (
            <CardMorphGlyph synergy={morphSynergy} size={glyphSize} />
          ) : null}
        </Animated.View>
      )}
    </Animated.View>
  );
});

const st = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  inked: { borderWidth: 1.6, borderColor: WHITE, ...PAPER_SHADOW.sm },
  paperOrbHead: {
    borderWidth: 2,
    borderColor: WHITE,
    ...PAPER_SHADOW.sm,
  },
  paperOrbTail: {
    borderWidth: 1.5,
    borderColor: WHITE,
  },
  core: { position: 'absolute', left: '18%', top: '16%', backgroundColor: WHITE, opacity: 0.92 },
  stampBurstWrap: { position: 'absolute', zIndex: 0 },
  stampTextLayer: { position: 'relative', zIndex: 1, alignItems: 'center' },
  stamp: { fontFamily: DISPLAY_FONT, fontWeight: '900', textAlign: 'center' },
  leadUnitText: { letterSpacing: 1.4, marginTop: -5 },
  leadTopWordPill: { position: 'relative', zIndex: 2, marginBottom: -3, paddingHorizontal: 6, paddingVertical: 1 },
  leadTopWordText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.6, textAlign: 'center' },
  stampGlow: { textShadowColor: WHITE, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  stampLead: { textShadowColor: WHITE, textShadowRadius: 5, textShadowOffset: { width: 1.5, height: 2.5 } },
  stampSupernova: { textShadowColor: '#2A1810', textShadowRadius: 5, textShadowOffset: { width: 1.5, height: 2.5 } },
  stampHeavy: { letterSpacing: 1 },
  sticker: {
    backgroundColor: WHITE,
    borderRadius: 9,
    borderWidth: 1.8,
    borderBottomWidth: 3.2,
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 8,
    paddingVertical: 1.5,
    ...PAPER_SHADOW.sm,
  },
  bannerPlate: {
    position: 'relative',
    borderWidth: 3.5,
    borderBottomWidth: 7,
    borderColor: WHITE,
    paddingVertical: 4,
    ...PAPER_SHADOW.lg,
  },
  bannerStitch: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    bottom: 4,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  bannerText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 2,
    color: WHITE,
    textShadowColor: SEPIA_INK,
    textShadowRadius: 0,
    textShadowOffset: { width: 2, height: 3 },
  },
  bannerTextGold: {
    color: SEPIA_INK,
    textShadowColor: 'rgba(255, 248, 224, 0.85)',
    textShadowRadius: 0,
    textShadowOffset: { width: 0, height: 1.5 },
  },
  tag: {
    backgroundColor: PAPER.navy,
    borderRadius: 7,
    borderWidth: 1.2,
    borderColor: PAPER.gold,
    paddingVertical: 2,
    alignItems: 'center',
    ...PAPER_SHADOW.sm,
  },
  tagText: { color: WHITE, fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  morphCenter: { alignItems: 'center', justifyContent: 'center' },
});
