/**
 * One-shot GPU-composited (`transform` + `opacity`) fight effect visuals in stage coordinates.
 */
import React,{ useEffect } from 'react';
import { Platform,StyleSheet,Text,View,type TextStyle } from 'react-native';
import Animated,{ useAnimatedStyle,useSharedValue,withTiming } from 'react-native-reanimated';
import { Svg,Circle,Polygon } from 'react-native-svg';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER,PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { ACCESSIBLE,EASE,MS,SHAKE,STAGGER,exitMs,geometricShakeKeyframes,stayDelay,staySequence,stayTiming } from '@/utils/motion';
import { fxMs } from './clock';
import { boxAt,cancelAll,CloudSvg,LayeredStarSvg,ON_MOUNT,seg,useProgress,type StarTierSpec } from './fxShared';
import type { BigHitTier,HitTier,Point,Rect } from './types';
import { WEB_VISUALS } from './webVisuals';
const CHARCOAL_INK = '#161412';
const WHITE = PAPER.stickerWhite;
const PAPER_CAST = 'rgba(55, 32, 12, 0.34)';
const TIER_SHADOW = 'rgba(55, 32, 12, 0.32)';

const webShadow = (s: string): TextStyle | undefined =>
  Platform.OS === 'web' ? ({ textShadow: s } as unknown as TextStyle) : undefined;
const WEB_PAPER_STAMP_SHADOW = webShadow('2px 0 0 #FBF8F1, -2px 0 0 #FBF8F1, 0 2px 0 #FBF8F1, 0 -2px 0 #FBF8F1, 1.5px 1.5px 0 #FBF8F1, -1.5px -1.5px 0 #FBF8F1, 1.5px -1.5px 0 #FBF8F1, -1.5px 1.5px 0 #FBF8F1, 2.5px 4px 0 rgba(54, 28, 18, 0.58)');
const WEB_PAPER_LEAD_SHADOW = webShadow('2.5px 0 0 #FBF8F1, -2.5px 0 0 #FBF8F1, 0 2.5px 0 #FBF8F1, 0 -2.5px 0 #FBF8F1, 2px 2px 0 #FBF8F1, -2px -2px 0 #FBF8F1, 2px -2px 0 #FBF8F1, -2px 2px 0 #FBF8F1, 3px 5px 0 rgba(22, 54, 34, 0.68)');

export const centerOf = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const unitOf = (r: Rect): number => Math.min(r.w, r.h);

const leadBurstTiers = (r: number, bigTier: BigHitTier, withCore: boolean): StarTierSpec[] => {
  const spikes = bigTier >= 4 ? 13 : 11;
  const tiers: StarTierSpec[] = [
    { spikes, outer: r, inner: r * 0.56, fill: withCore ? WHITE : '#FFF8E4', stroke: '#4A2C16', strokeWidth: 1.6, shadow: [3, 4, 'rgba(48, 28, 12, 0.36)'] },
    { spikes, outer: r * 0.88, inner: r * 0.49, fill: bigTier >= 5 ? '#C98A1A' : bigTier === 4 ? '#7C3AED' : '#D97706', stroke: '#4A2C16', strokeWidth: 1.5, shadow: [2, 2.8, TIER_SHADOW] },
    { spikes: 9, outer: r * 0.7, inner: r * 0.35, fill: bigTier >= 5 ? '#E8AE28' : bigTier === 4 ? '#A855F7' : '#F59E0B', phase: 0.2, stroke: '#4A2C16', strokeWidth: 1.3, shadow: [1.5, 2.1, TIER_SHADOW] },
    { spikes: 8, outer: r * 0.48, inner: r * 0.24, fill: '#FEF08A', phase: -0.14, stroke: '#4A2C16', strokeWidth: 1.1, shadow: withCore ? [1, 1.5, TIER_SHADOW] : undefined },
  ];
  if (withCore) tiers.push({ spikes: 6, outer: r * 0.24, inner: r * 0.12, fill: WHITE });
  return tiers;
};

export const RING_TIMING = { durationMs: MS.move, reducedDurationMs: ACCESSIBLE.fadeMs * 2 } as const;

const RingNative: React.FC<{ at: Point; delay?: number; size: number; color: string; ms?: number; width?: number; testID?: string }> = ({
  at, delay = 0, size, color, ms = RING_TIMING.durationMs, width = 3, testID,
}) => {
  const reduced = useReducedMotion();
  const p = useProgress(reduced ? RING_TIMING.reducedDurationMs : ms, delay, EASE.ui, reduced);
  const style = useAnimatedStyle(() => ({
    opacity: p.value <= 0 ? 0 : reduced ? seg(p.value, [0, 0.25, 0.7, 1], [0, 0.78, 0.78, 0]) : seg(p.value, [0, 0.45, 1], [1, 0.9, 0]),
    transform: [{ scale: reduced ? 0.92 : 0.25 + 0.75 * p.value }],
  }));
  const c = size / 2, outerStroke = width + 1.8, r = Math.max(2, c - outerStroke / 2 - 1);
  return (
    <Animated.View pointerEvents="none" testID={testID ?? 'fx-ring'} style={[st.abs, boxAt(at, size), style]}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={r} fill="none" stroke={CHARCOAL_INK} strokeWidth={outerStroke} opacity={0.78} />
        <Circle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={width} />
      </Svg>
    </Animated.View>
  );
};
export const Ring = WEB_VISUALS?.Ring ?? RingNative;

export interface TickRaySpec { deg: number; len: number; thick: number }
const rays = (...rows: [number, number, number][]): readonly TickRaySpec[] => rows.map(([deg, len, thick]) => ({ deg, len, thick }));

export const TICK_RAYS: Record<HitTier, readonly TickRaySpec[]> = {
  0: rays([-156, 0.26, 3.0], [-104, 0.2, 2.6], [-34, 0.28, 3.2], [42, 0.19, 2.6], [134, 0.24, 2.8]),
  1: rays([-162, 0.29, 3.4], [-118, 0.21, 2.8], [-54, 0.3, 3.5], [16, 0.2, 2.8], [74, 0.27, 3.2], [138, 0.22, 2.9]),
  2: rays([-160, 0.32, 3.8], [-116, 0.23, 3.0], [-48, 0.34, 4.0], [18, 0.22, 3.0], [76, 0.31, 3.6], [134, 0.24, 3.2]),
  3: rays([-158, 0.34, 4.2], [-118, 0.21, 3.0], [-52, 0.33, 4.2], [14, 0.2, 3.0], [68, 0.34, 4.0], [126, 0.22, 3.1], [172, 0.3, 3.8]),
};

const TicksNative: React.FC<{ at: Point; delay?: number; size: number; color: string; ms?: number; tier?: HitTier; testID?: string }> = ({
  at, delay = 0, size, color, ms = 220, tier = 0, testID,
}) => {
  const reduced = useReducedMotion();
  const p = useProgress(reduced ? ACCESSIBLE.fadeMs * 2 : ms, delay, EASE.ui, reduced);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (reduced) {
      return { opacity: t <= 0 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.82, 0.82, 0]), transform: [{ scale: 0.9 }] };
    }
    return { opacity: t <= 0 ? 0 : seg(t, [0, 0.55, 1], [1, 1, 0]), transform: [{ scale: 0.45 + 0.75 * t }] };
  });
  const c = size / 2, innerR = c * 0.32;
  const poly = (tx: number, ty: number, ox: number, oy: number, nx: number, ny: number, ht: number, hb: number, dx = 0, dy = 0) =>
    `${(tx + nx * ht + dx).toFixed(1)},${(ty + ny * ht + dy).toFixed(1)} ${(ox + nx * hb + dx).toFixed(1)},${(oy + ny * hb + dy).toFixed(1)} ${(ox - nx * hb + dx).toFixed(1)},${(oy - ny * hb + dy).toFixed(1)} ${(tx - nx * ht + dx).toFixed(1)},${(ty - ny * ht + dy).toFixed(1)}`;
  return (
    <Animated.View pointerEvents="none" testID={testID ?? 'fx-ticks'} style={[st.abs, boxAt(at, size), style]}>
      <Svg width={size} height={size}>
        {TICK_RAYS[tier].map((ray, idx) => {
          const rad = (ray.deg * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
          const outerR = Math.min(c - 3, innerR + size * ray.len);
          const hb = ray.thick * 0.92, ht = Math.max(0.8, ray.thick * 0.22);
          const tx = c + cos * innerR, ty = c + sin * innerR, ox = c + cos * outerR, oy = c + sin * outerR;
          return (
            <React.Fragment key={idx}>
              <Polygon points={poly(tx, ty, ox, oy, -sin, cos, ht, hb, 1.5, 2)} fill={PAPER_CAST} />
              <Polygon points={poly(tx, ty, ox, oy, -sin, cos, ht, hb)} fill={idx % 3 === 0 ? '#EE6C29' : idx % 3 === 1 ? '#F7C942' : color} />
            </React.Fragment>
          );
        })}
      </Svg>
    </Animated.View>
  );
};
export const Ticks = WEB_VISUALS?.Ticks ?? TicksNative;

export const STARBURST_DEFAULT_MS = 220;

const StarburstNative: React.FC<{ at: Point; delay?: number; size: number; color: string; ms?: number; bigTier?: BigHitTier; testID?: string }> = ({
  at, delay = 0, size, ms = STARBURST_DEFAULT_MS, bigTier = 0, testID,
}) => {
  const reduced = useReducedMotion();
  const p = useProgress(reduced ? ACCESSIBLE.fadeMs * 2 : ms, delay, EASE.ui, reduced);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (reduced) {
      return { opacity: t <= 0 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.9, 0.9, 0]), transform: [{ scale: 1 }, { rotate: '0deg' }] };
    }
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.76, 1], [1, 1, 0]),
      transform: [{ scale: seg(t, [0, 0.14, 0.76, 1], [0.82, bigTier >= 5 ? 1.24 : 1.16, 1.06, 0.74]) }, { rotate: `${seg(t, [0, 1], [-10, 6])}deg` }],
    };
  });
  return (
    <Animated.View pointerEvents="none" testID={testID ?? 'fx-starburst'} style={[st.abs, boxAt(at, size), style]}>
      <LayeredStarSvg width={size} tiers={leadBurstTiers(size / 2 - 2.5, bigTier, true)} />
    </Animated.View>
  );
};
export const Starburst = WEB_VISUALS?.Starburst ?? StarburstNative;

// ─── 4-Stage Explosion ──────────────────────────────────────────────────────

export const MAX_EXPLOSION_EMBERS = 24;
export const EXPLOSION_TIMING = {
  flashMs: 32, fireballDelayMs: 16, fireballMs: 114,
  smokeDelayMs: 85, smokeMs: 235, emberDelayMs: 100, emberMs: 280, totalMs: 380,
} as const;

export const explosionSlotBudgets = (slotCount: number, slotIndex: number): { cloudBudget: number; emberBudget: number } => {
  if (slotCount <= 2) return { cloudBudget: 4, emberBudget: 6 };
  if (slotCount === 3) return { cloudBudget: 3, emberBudget: 5 };
  if (slotCount === 4) return { cloudBudget: 3, emberBudget: 3 };
  const slotTotal = Math.floor(MAX_EXPLOSION_EMBERS / slotCount) + (slotIndex < MAX_EXPLOSION_EMBERS % slotCount ? 1 : 0);
  if (slotTotal <= 0) return { cloudBudget: 0, emberBudget: 0 };
  if (slotTotal === 1) return { cloudBudget: 1, emberBudget: 0 };
  const cloudBudget = Math.min(4, Math.max(1, Math.floor(slotTotal / 2)));
  return { cloudBudget, emberBudget: Math.min(6, slotTotal - cloudBudget) };
};

const SMOKE_CLOUDS = [
  [-0.22, -0.14, 0.58, '#F1E9D8', '#D6C7AC', 0], [0.24, -0.06, 0.52, '#E8DEC9', '#C9B799', 18],
  [-0.04, -0.26, 0.62, '#F6F0E4', '#D9CBB2', 32], [0.1, 0.16, 0.48, '#E2D6BE', '#BFA98A', 44],
] as const;

const EXPLOSION_EMBERS = [
  [-148, 0.68, 0.21, '#D97706', 0, -90], [-96, 0.74, 0.18, '#EA580C', 16, 75],
  [-36, 0.7, 0.2, '#F2C744', 8, 105], [28, 0.62, 0.17, PAPER.teal, 24, -80],
  [112, 0.6, 0.19, '#F59E0B', 12, 95], [168, 0.66, 0.17, '#148A52', 28, -110],
] as const;

const ExplosionStarStage: React.FC<{
  kind: 'flash' | 'fireball' | 'reduced'; at: Point; size: number; color: string; delay: number;
}> = ({ kind, at, size, color, delay }) => {
  const p = useProgress(
    kind === 'flash' ? EXPLOSION_TIMING.flashMs : kind === 'fireball' ? EXPLOSION_TIMING.fireballMs : MS.quick,
    kind === 'fireball' ? delay + EXPLOSION_TIMING.fireballDelayMs : delay,
    kind === 'flash' ? EASE.enter : kind === 'fireball' ? EASE.enter : EASE.ui,
    kind === 'reduced'
  );
  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (kind === 'flash') return { opacity: t <= 0 || t >= 0.99 ? 0 : 1, transform: [{ scale: 0.6 + 0.45 * t }] };
    if (kind === 'reduced') return { opacity: t <= 0 ? 0 : seg(t, [0, 0.4, 1], [0.9, 0.85, 0]) };
    return { opacity: t <= 0 ? 0 : seg(t, [0, 0.68, 1], [1, 0.95, 0]), transform: [{ scale: seg(t, [0, 0.55, 1], [0.35, 1.18, 1.04]) }, { rotate: `${seg(t, [0, 1], [-10, 12])}deg` }] };
  });
  const c = size / 2, sh = 'rgba(44, 28, 16, 0.22)';
  const tiers: StarTierSpec[] =
    kind === 'flash'
      ? [{ spikes: 10, outer: c - 2, inner: c * 0.66, fill: '#FFF8D6', shadow: [1.8, 2.6, PAPER_CAST] }, { spikes: 8, outer: c * 0.64, inner: c * 0.38, fill: WHITE, phase: 0.2 }]
      : kind === 'reduced'
        ? [{ spikes: 10, outer: c - 2, inner: c * 0.62, fill: WHITE, shadow: [1.8, 2.4, PAPER_CAST] }, { spikes: 10, outer: c * 0.84, inner: c * 0.5, fill: color }]
        : [
            { spikes: 11, outer: c - 2.5, inner: c * 0.56, fill: WHITE, shadow: [2.2, 3.2, PAPER_CAST] },
            { spikes: 11, outer: c * 0.88, inner: c * 0.49, fill: '#D13B32', shadow: [1.6, 2.4, sh] },
            { spikes: 9, outer: c * 0.72, inner: c * 0.37, fill: color || '#EE6C29', phase: 0.2, shadow: [1.4, 2, sh] },
            { spikes: 8, outer: c * 0.5, inner: c * 0.24, fill: '#FBD444', phase: -0.15, shadow: [1, 1.5, sh] },
            { spikes: 6, outer: c * 0.25, inner: c * 0.12, fill: WHITE },
          ];
  return (
    <Animated.View pointerEvents="none" testID={kind === 'fireball' ? 'fx-explosion-fireball' : 'fx-explosion-flash'} style={[st.abs, boxAt(at, size), style]}>
      <LayeredStarSvg width={size} tiers={tiers} />
    </Animated.View>
  );
};

const ExplosionSmokeCloud: React.FC<{ at: Point; dx: number; dy: number; size: number; fill: string; shade: string; delay: number }> = ({
  at, dx, dy, size, fill, shade, delay,
}) => {
  const p = useProgress(EXPLOSION_TIMING.smokeMs, delay, EASE.ui);
  const style = useAnimatedStyle(() => ({
    opacity: p.value <= 0 ? 0 : seg(p.value, [0, 0.22, 0.58, 1], [0.94, 0.96, 0.86, 0]),
    transform: [{ translateX: dx * p.value }, { translateY: dy * p.value }, { scale: 0.45 + 0.7 * p.value }],
  }));
  return (
    <Animated.View pointerEvents="none" testID="fx-explosion-smoke" style={[st.abs, boxAt(at, size), style]}>
      <CloudSvg size={size} outerFill={shade} midFill={fill} />
    </Animated.View>
  );
};

const ExplosionEmberShard: React.FC<{ at: Point; deg: number; dist: number; size: number; fill: string; delay: number; spin: number }> = ({
  at, deg, dist, size, fill, delay, spin,
}) => {
  const p = useProgress(EXPLOSION_TIMING.emberMs, delay, EASE.enterSoft);
  const rad = (deg * Math.PI) / 180, dx = Math.cos(rad) * dist, dy = Math.sin(rad) * dist;
  const style = useAnimatedStyle(() => {
    const t = p.value, inv = 1 - t;
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.45, 1], [1, 0.9, 0]),
      transform: [{ translateX: dx * t }, { translateY: dy * t - 8 * t * inv * inv }, { scale: seg(t, [0, 0.18, 1], [0.95, 1.05, 0.14]) }, { rotate: `${deg + spin * t}deg` }],
    };
  });
  return (
    <Animated.View pointerEvents="none" testID="fx-explosion-ember" style={[st.abs, boxAt(at, size), style]}>
      <Svg width={size} height={size} viewBox="0 0 18 18">
        <Polygon points="10.2,2.4 16.4,10.0 10.2,17.4 4.0,10.0" fill={PAPER_CAST} />
        <Polygon points="9,1 15.5,9 9,17 2.5,9" fill={WHITE} />
        <Polygon points="9,9 15.5,9 9,17 2.5,9" fill="rgba(182, 160, 128, 0.22)" />
        <Polygon points="9,4.2 12.6,9 9,13.8 5.4,9" fill={fill} />
      </Svg>
    </Animated.View>
  );
};

export const Explosion: React.FC<{
  rect: Rect; color?: string; delay?: number; cloudBudget?: number; emberBudget?: number; testID?: string;
}> = ({ rect, color = '#FF7A1A', delay = 0, cloudBudget = 4, emberBudget = 6, testID }) => {
  const reduced = useReducedMotion();
  const at = centerOf(rect), u = Math.max(36, unitOf(rect));
  const fireballSize = Math.round(Math.min(rect.w * 1.28, Math.max(u * 1.32, 46)));
  if (reduced) {
    return (
      <View pointerEvents="none" testID={testID ?? 'fx-explosion'} style={StyleSheet.absoluteFill}>
        <ExplosionStarStage kind="reduced" at={at} size={fireballSize} color={color} delay={delay} />
      </View>
    );
  }
  return (
    <View pointerEvents="none" testID={testID ?? 'fx-explosion'} style={StyleSheet.absoluteFill}>
      {SMOKE_CLOUDS.slice(0, Math.max(0, Math.min(SMOKE_CLOUDS.length, cloudBudget))).map(([dx, dy, sh, fill, shade, d], idx) => (
        <ExplosionSmokeCloud key={`smoke-${idx}`} at={at} dx={dx * u} dy={(dy - 0.25) * u} size={Math.max(18, Math.round(u * sh))} fill={fill} shade={shade} delay={delay + EXPLOSION_TIMING.smokeDelayMs + d} />
      ))}
      <ExplosionStarStage kind="fireball" at={at} size={fireballSize} color={color} delay={delay} />
      <ExplosionStarStage kind="flash" at={at} size={Math.round(u * 0.96)} color={color} delay={delay} />
      {EXPLOSION_EMBERS.slice(0, Math.max(0, Math.min(EXPLOSION_EMBERS.length, emberBudget))).map(([deg, dist, sh, fill, d, spin], idx) => (
        <ExplosionEmberShard key={`ember-${idx}`} at={at} deg={deg} dist={u * dist} size={Math.max(10, Math.round(u * sh))} fill={fill} delay={delay + EXPLOSION_TIMING.emberDelayMs + d} spin={spin} />
      ))}
    </View>
  );
};

// ─── Beams & On-Card FX ─────────────────────────────────────────────────────

export const BEAM_TIMING = { growMs: 28, zapGrowMs: 64, defaultHoldMs: 140, zapHoldMs: 70, fadeMs: 110, flickerHz: 30, endpointSparkDelayMs: 24, endpointSparkMs: 180 } as const;

export const Beam: React.FC<{ from: Point; to: Point; delay?: number; thickness: number; color: string; hold?: number; core?: boolean; testID?: string }> = ({
  from, to, delay = 0, thickness, color, hold = BEAM_TIMING.defaultHoldMs, core = true, testID,
}) => {
  const still = useReducedMotion();
  const grow = core ? BEAM_TIMING.growMs : BEAM_TIMING.zapGrowMs;
  const total = grow + hold + BEAM_TIMING.fadeMs;
  const p = useProgress(still ? ACCESSIBLE.fadeMs * 2 : total, delay, still ? EASE.ui : EASE.linear, still);
  const len = Math.hypot(to.x - from.x, to.y - from.y), angle = Math.atan2(to.y - from.y, to.x - from.x);
  const a = grow / total, b = (grow + hold) / total;
  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (still) {
      return {
        opacity: t <= 0 || t >= 1 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.9, 0.9, 0]),
        transform: [{ rotate: `${angle}rad` }, { scaleX: 1 }, { scaleY: 1 }],
      };
    }
    const inv = 1 - (a > 0 ? Math.min(1, t / a) : 1);
    const snapX = t < a ? 0.04 + 0.96 * (1 - inv * inv * inv) : 1;
    const crackleY = 1 + 0.34 * Math.sin((((t - a) * total) / 1000) * Math.PI * BEAM_TIMING.flickerHz);
    const fadeU = t <= b ? 0 : Math.min(1, (t - b) / Math.max(0.01, 1 - b));
    const fadeEaseOut = 1 - (1 - fadeU) ** 3;
    const op = t <= 0 || t >= 1 ? 0 : t < b ? 1 : 1 - fadeU * fadeU;
    return {
      opacity: op,
      transform: [{ rotate: `${angle}rad` }, { scaleX: snapX }, { scaleY: t < a ? 1 : t < b ? crackleY : 1 - 0.95 * fadeEaseOut }],
    };
  });
  const coreStyle = useAnimatedStyle(() => ({
    opacity: still || p.value < a || p.value >= b ? 0.95 : 0.72 + 0.28 * Math.cos((((p.value - a) * total) / 1000) * Math.PI * BEAM_TIMING.flickerHz),
  }));
  return (
    <Animated.View pointerEvents="none" testID={testID ?? 'fx-beam'} style={[st.abs, st.inked, { left: from.x, top: from.y - thickness / 2, width: len, height: thickness, borderRadius: thickness / 2, backgroundColor: color, transformOrigin: 'left center', justifyContent: 'center' }, style]}>
      {core && <Animated.View style={[{ height: Math.max(2, thickness * 0.36), marginHorizontal: thickness * 0.28, borderRadius: thickness, backgroundColor: WHITE }, coreStyle]} />}
    </Animated.View>
  );
};

const FlashNative: React.FC<{ rect: Rect; delay?: number; color?: string; ms?: number }> = ({ rect, delay = 0, color = WHITE, ms = 220 }) => {
  const reduced = useReducedMotion();
  const p = useProgress(reduced ? ACCESSIBLE.fadeMs * 2 : ms, delay, EASE.ui, reduced);
  const style = useAnimatedStyle(() => ({
    opacity: p.value <= 0 ? 0 : reduced ? seg(p.value, [0, 0.25, 0.7, 1], [0, 0.5, 0.5, 0]) : seg(p.value, [0, 0.2, 1], [0.95, 0.8, 0]),
  }));
  return <Animated.View pointerEvents="none" style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: 12, backgroundColor: color }, style]} />;
};
export const Flash = WEB_VISUALS?.Flash ?? FlashNative;

const Drop: React.FC<{ at: Point; delay: number; size: number; color: string; rise: number; sway: number }> = ({ at, delay, size, color, rise, sway }) => {
  const reduced = useReducedMotion();
  const p = useProgress(reduced ? ACCESSIBLE.fadeMs * 2 : 260, delay, EASE.ui, reduced);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (reduced) {
      return {
        opacity: t <= 0 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.8, 0.8, 0]),
        transform: [{ scale: 0.9 }, { rotate: '-45deg' }],
      };
    }
    return {
      opacity: t <= 0 ? 0 : seg(t, [0, 0.7, 1], [1, 0.9, 0]),
      transform: [{ translateX: sway * Math.sin(t * Math.PI * 2) }, { translateY: -rise * t }, { scale: seg(t, [0, 0.25, 1], [0.3, 1.1, 0.5]) }, { rotate: '-45deg' }],
    };
  });
  return <Animated.View pointerEvents="none" style={[st.abs, st.inked, boxAt(at, size), { borderRadius: size / 2, borderTopRightRadius: 2, backgroundColor: color }, style]} />;
};

export const Flames: React.FC<{ rect: Rect; delay?: number; color: string }> = ({ rect, delay = 0, color }) => {
  const reduced = useReducedMotion();
  const s = unitOf(rect) * 0.34, y = rect.y + rect.h * 0.82;
  if (reduced) {
    return <Ring at={centerOf(rect)} size={unitOf(rect) * 1.08} color="#FF6B1A" delay={delay} width={3.5} ms={210} />;
  }
  return (
    <>
      <Ring at={centerOf(rect)} size={unitOf(rect) * 1.08} color="#FF6B1A" delay={delay} width={3.5} ms={210} />
      <Drop at={{ x: rect.x + rect.w * 0.18, y }} delay={delay + 12} size={s * 0.82} color="#D92B1C" rise={rect.h * 0.48} sway={5} />
      <Drop at={{ x: rect.x + rect.w * 0.82, y }} delay={delay + 24} size={s * 0.82} color="#D92B1C" rise={rect.h * 0.46} sway={-5} />
      <Drop at={{ x: rect.x + rect.w * 0.34, y }} delay={delay} size={s * 1.02} color={color} rise={rect.h * 0.62} sway={4} />
      <Drop at={{ x: rect.x + rect.w * 0.66, y }} delay={delay + 16} size={s * 0.98} color="#FF9538" rise={rect.h * 0.58} sway={-4} />
      <Drop at={{ x: rect.x + rect.w * 0.5, y }} delay={delay + 8} size={s * 1.24} color="#FFE066" rise={rect.h * 0.78} sway={3} />
    </>
  );
};

export const SPARKLE_TIMING = { durationMs: MS.panel, staggerMs: STAGGER.item, reducedDurationMs: ACCESSIBLE.fadeMs * 2 } as const;

const Twinkle: React.FC<{ at: Point; delay: number; size: number; color: string; testID?: string }> = ({ at, delay, size, color, testID }) => {
  const reduced = useReducedMotion();
  const p = useProgress(reduced ? SPARKLE_TIMING.reducedDurationMs : SPARKLE_TIMING.durationMs, delay, EASE.ui, reduced);
  const style = useAnimatedStyle(() => {
    const t = p.value;
    if (reduced) return { opacity: t <= 0 ? 0 : seg(t, [0, 0.25, 0.7, 1], [0, 0.85, 0.85, 0]), transform: [{ scale: 0.9 }] };
    return { opacity: t <= 0 ? 0 : seg(t, [0, 0.14, 0.7, 1], [0, 1, 1, 0]), transform: [{ scale: seg(t, [0, 0.28, 0.6, 1], [0.45, 1.25, 0.95, 0.4]) }, { rotate: `${t * 90}deg` }] };
  });
  const c = size / 2;
  return (
    <Animated.View pointerEvents="none" testID={testID} style={[st.abs, boxAt(at, size), style]}>
      <LayeredStarSvg width={size} tiers={[{ spikes: 4, outer: c - 1.5, inner: c * 0.28, fill: WHITE, shadow: [1.4, 2, PAPER_CAST] }, { spikes: 4, outer: c * 0.78, inner: c * 0.2, fill: color }]} />
    </Animated.View>
  );
};

const SparkleGroup: React.FC<{ rect: Rect; delay: number; color: string; testID: string; baseSize: number; pts: readonly (readonly [number, number, number, number])[] }> = ({
  rect, delay, color, testID, baseSize, pts,
}) => <>{pts.map(([fx, fy, d, sc], i) => <Twinkle key={i} at={{ x: rect.x + rect.w * fx, y: rect.y + rect.h * fy }} delay={delay + d} size={baseSize * sc} color={color} testID={testID} />)}</>;

const SPARKLE_PTS = [[0.22, 0.26, 0, 1], [0.8, 0.4, SPARKLE_TIMING.staggerMs, 1.25], [0.42, 0.8, SPARKLE_TIMING.staggerMs * 2, 0.85]] as const;

export const Sparkles: React.FC<{ rect: Rect; delay?: number; color: string; testID?: string }> = ({ rect, delay = 0, color, testID = 'fx-sparkle' }) =>
  <SparkleGroup rect={rect} delay={delay} color={color} testID={testID} baseSize={Math.max(14, unitOf(rect) * 0.36)} pts={SPARKLE_PTS} />;

const STAMP_SIZE: Record<HitTier, number> = { 0: 19, 1: 27, 2: 35, 3: 44 };
const LEAD_STAMP_SIZE: Record<HitTier, number> = { 0: 34, 1: 38, 2: 44, 3: 52 };

const StampNative: React.FC<{
  at: Point; text: string; unit?: string; topWord?: string; topWordColor?: string;
  color: string; tier?: HitTier; bigTier?: BigHitTier; delay?: number;
  sticker?: boolean; sour?: boolean; fromLeft?: boolean; lead?: boolean; quiet?: boolean; maxX: number; testID?: string;
}> = ({ at, text, unit, topWord, topWordColor, color, tier = 0, bigTier, delay = 0, sticker, sour, fromLeft, lead, quiet, maxX, testID }) => {
  const effBigTier: BigHitTier = bigTier ?? tier;
  const hold = lead ? Math.max(1020, 860 + tier * 200) : 520 + tier * 200;
  const sysReduced = useReducedMotion();
  const still = sysReduced || Boolean(quiet);
  const out = still ? exitMs(ACCESSIBLE.fadeMs) : exitMs(MS.quick);
  const p = useSharedValue(delay > 0 ? 0 : ON_MOUNT);
  const land = useSharedValue(still || delay > 0 ? 0 : 1 / 3);
  const shakeX = useSharedValue(0);
  const leaveOp = useSharedValue(0);
  const leaveLift = useSharedValue(0);

  const shake = !!sour && !still;

  useEffect(() => {
    const enterMs = still ? ACCESSIBLE.fadeMs : MS.feedback;
    p.value = stayDelay(fxMs(delay), stayTiming(1, { duration: fxMs(hold + out), easing: EASE.linear }));
    land.value = stayDelay(fxMs(delay), stayTiming(1, { duration: fxMs(enterMs), easing: still ? EASE.ui : EASE.enter }));
    if (shake) {
      const legs = geometricShakeKeyframes(6, 4, SHAKE.decay, -1);
      shakeX.value = stayDelay(
        fxMs(delay),
        staySequence(
          ...legs.map((x, idx) =>
            withTiming(x, {
              duration: fxMs(idx === 0 ? SHAKE.firstLegMs : idx === legs.length - 1 ? SHAKE.settleMs : SHAKE.legMs),
              easing: idx === legs.length - 1 ? EASE.enterSoft : EASE.move,
            }),
          ),
        ),
      );
    }
    leaveOp.value = stayDelay(fxMs(delay + hold), stayTiming(1, { duration: fxMs(out), easing: EASE.exitSoft }));
    if (!still) {
      leaveLift.value = stayDelay(fxMs(delay + hold), stayTiming(1, { duration: fxMs(out), easing: EASE.ui }));
    }
    return () => cancelAll(p, land, shakeX, leaveOp, leaveLift);
    // once, on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const big = still ? 1 : lead ? (effBigTier >= 5 ? 1.78 : effBigTier === 4 ? 1.7 : 1.6) : 1.3;
  const rise = still ? 0 : 12 + tier * 6;
  const wanted = sticker ? 13 + tier * 3 : lead ? LEAD_STAMP_SIZE[tier] + (effBigTier >= 5 ? 6 : effBigTier === 4 ? 3 : 0) : STAMP_SIZE[tier];
  const em = sticker ? 0.76 : 0.78, letterSpacing = tier >= 2 ? 1 : 0, chrome = sticker ? 22 : 0;
  const maxUnscaledW = Math.max(40, Math.floor((maxX - 12) / (sour ? 1 : big)));
  const size = Math.max(sticker ? 11 : 14, Math.min(wanted, Math.floor(Math.max(24, (lead ? Math.min(maxX * 0.66, maxUnscaledW) : maxUnscaledW) - chrome - text.length * letterSpacing) / Math.max(1, text.length * em))));
  const width = Math.min(maxUnscaledW, Math.max(topWord ? Math.ceil(topWord.length * 8.5 + 18) : 0, Math.ceil(text.length * size * em + text.length * letterSpacing + chrome)));
  const showLeadBurst = !sticker && Boolean(lead) && !sour;
  const unitSize = unit ? Math.max(10, Math.round(size * 0.34)) : 0;
  const stackH = Math.round(size * 1.12) + (unit ? Math.round(unitSize * 0.95) : 0);
  const burstW = Math.max(80, Math.round(Math.max(width, size * 1.65) * 1.44));
  const burstH = Math.max(66, Math.round(stackH * 1.56));
  const overhang = sour ? 6 : showLeadBurst ? Math.ceil((burstW - width) / 2) + 4 : Math.ceil(((big - 1) * width) / 2) + 4;
  const minLeft = Math.max(4, Math.min(overhang, Math.floor((maxX - width) / 2)));
  const left = Math.max(minLeft, Math.min(Math.max(minLeft, maxX - width - overhang), fromLeft ? at.x : at.x - width / 2));
  const leadColor = effBigTier >= 5 ? '#FFF3B0' : effBigTier === 4 ? '#F6C844' : '#148A52';
  const glowStyle = lead ? (effBigTier >= 4 ? st.stampSupernova : st.stampLead) : st.stampGlow;
  const topOffset = topWord ? 18 : 0;

  const style = useAnimatedStyle(() => ({
    opacity: p.value <= 0 ? 0 : (still ? land.value : Math.min(1, land.value * 3)) * (1 - leaveOp.value),
    transform: [
      { translateX: shake ? shakeX.value : 0 },
      { translateY: -rise * leaveLift.value },
      { scale: still || sour ? 1 : big + (1 - big) * land.value },
    ],
  }));

  return (
    <Animated.View pointerEvents="none" accessibilityLabel={[topWord, text, unit].filter(Boolean).join(' ')} style={[st.abs, { left, top: Math.max(2, at.y - size * 0.72 - topOffset * 0.5), width, alignItems: 'center', justifyContent: 'center', zIndex: lead ? 50 : 30 }, style]} testID={testID ?? `floater-tier-${tier}`}>
      {showLeadBurst && (
        <View pointerEvents="none" style={[st.stampBurstWrap, { width: burstW, height: burstH, left: (width - burstW) / 2, top: topOffset + (stackH - burstH) / 2 }]}>
          <LayeredStarSvg width={burstW} height={burstH} tiers={leadBurstTiers(Math.min(burstW, burstH) / 2 - 2, effBigTier, false)} />
        </View>
      )}
      {topWord && (
        <View style={[st.sticker, st.leadTopWordPill]} testID="fx-lead-word">
          <Text numberOfLines={1} style={[st.leadTopWordText, { color: topWordColor ?? leadColor }]}>{topWord}</Text>
        </View>
      )}
      <View style={[st.stampTextLayer, sticker && st.sticker]}>
        <Text numberOfLines={1} style={[st.stamp, { color: lead ? leadColor : color, fontSize: size, lineHeight: size * 1.06 }, !sticker && glowStyle, !sticker && (lead ? WEB_PAPER_LEAD_SHADOW : WEB_PAPER_STAMP_SHADOW), tier >= 2 && st.stampHeavy]}>{text}</Text>
        {unit && !sticker && <Text numberOfLines={1} style={[st.stamp, st.leadUnitText, { color: lead ? leadColor : color, fontSize: unitSize, lineHeight: unitSize * 1.1 }, glowStyle, WEB_PAPER_STAMP_SHADOW]}>{unit}</Text>}
      </View>
    </Animated.View>
  );
};
export const Stamp = WEB_VISUALS?.Stamp ?? StampNative;

const st = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  inked: { borderWidth: 1.6, borderColor: WHITE, ...PAPER_SHADOW.sm },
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
  sticker: { backgroundColor: WHITE, borderRadius: 9, borderWidth: 1.8, borderBottomWidth: 3.2, borderColor: PAPER.kraftDark, paddingHorizontal: 8, paddingVertical: 1.5, ...PAPER_SHADOW.sm },
});
