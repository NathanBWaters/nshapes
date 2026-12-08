/**
 * React Native (iOS & Android) lightweight SVG fallback for `DopamineCanvas`.
 *
 * Uses strictly GPU-composited `transform` + `opacity` one-shot Reanimated
 * timings with `cancelAnimation` cleanup, zero web DOM references, and zero
 * infinite loops so mobile battery stays locked at 0% idle overhead.
 *
 * Mirrors Web Canvas2D's 3-Act timeline:
 * - Respects `explosionDelayMs` (`85ms` Act 1 icon stamp hold) before Act 2 erupts.
 * - Renders deterministic curved weapon-specific homing trails into `homingTargetPoint`.
 * - Fires a compact HUD-safe radial enemy impact burst (`r <= 24px`, `<= 240ms`) on arrival.
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Circle, Line, Path, Polygon, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { EASE } from '@/utils/motion';
import { fxMs } from '../clock';
import {
  createSeededRng,
  damageDistanceScale,
  damageTtlScale,
  effectiveVfxDamage,
  ENEMY_IMPACT_MAX_RADIUS_PX,
  ENEMY_IMPACT_MAX_TTL_MS,
  HOMING_FLIGHT_MIN_MS,
  MAX_HIGH_DAMAGE_TTL_MS,
} from './particleEngine';
import type { DopamineBurstPayload, DopamineCanvasProps, Point, Rect } from './types';

export type { DopamineCanvasProps };

const DEFAULT_INK = '#161412';
const PAPER_CREAM = '#FBF8F1';
const PAPER_SHADOW_FILL = 'rgba(54, 41, 32, 0.26)';
const MAX_NATIVE_SLOTS_PER_BURST = 6;
const MAX_NATIVE_BURSTS = 8;
const MAX_NATIVE_HOMING_TRAILS = 5;

const centerOf = (r: Rect): Point => ({ x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 });

const starPoints = (
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  phaseRad = 0
): string => {
  const parts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const ang = (i * Math.PI) / spikes - Math.PI * 0.5 + phaseRad;
    const rad = i % 2 === 0 ? outerR : innerR;
    parts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
  }
  return parts.join(' ');
};

const diamondPoints = (cx: number, cy: number, r: number): string =>
  `${cx.toFixed(1)},${(cy - r).toFixed(1)} ${(cx + r).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + r).toFixed(1)} ${(cx - r).toFixed(1)},${cy.toFixed(1)}`;

interface NativeHomingTrailSpec {
  d: string;
  beadX: number;
  beadY: number;
  color: string;
}

const buildNativeHomingTrails = (
  centers: readonly Point[],
  target: Point,
  burst: DopamineBurstPayload
): NativeHomingTrailSpec[] => {
  if (centers.length === 0) return [];
  const rng = createSeededRng((burst.seed ^ 0x6c8e9cf5) >>> 0);
  const count = Math.max(
    2,
    Math.min(MAX_NATIVE_HOMING_TRAILS, burst.homingCount ?? 4)
  );
  const palette =
    burst.profile.particles.palette && burst.profile.particles.palette.length > 0
      ? burst.profile.particles.palette
      : [burst.profile.primaryColor, burst.profile.secondaryColor];

  const trails: NativeHomingTrailSpec[] = [];
  for (let i = 0; i < count; i++) {
    const origin = centers[i % centers.length];
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const side = i % 2 === 0 ? 1 : -1;
    const arc = Math.min(72, Math.max(20, dist * (0.14 + rng() * 0.14)));
    const ctrlX = (origin.x + target.x) * 0.5 + nx * side * arc;
    const ctrlY = (origin.y + target.y) * 0.5 + ny * side * arc;
    // Sample quadratic Bézier at t = 0.68 for a bright mid-flight weapon bead
    const t = 0.68;
    const mt = 1 - t;
    const beadX = mt * mt * origin.x + 2 * mt * t * ctrlX + t * t * target.x;
    const beadY = mt * mt * origin.y + 2 * mt * t * ctrlY + t * t * target.y;
    const color = palette[i % palette.length];
    trails.push({
      d: `M ${origin.x.toFixed(1)} ${origin.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${target.x.toFixed(1)} ${target.y.toFixed(1)}`,
      beadX,
      beadY,
      color,
    });
  }
  return trails;
};

const NativeEnemyImpactLayer: React.FC<{
  target: Point;
  burst: DopamineBurstPayload;
  delayMs: number;
  width: number;
  height: number;
}> = React.memo(({ target, burst, delayMs, width, height }) => {
  const impactProgress = useSharedValue(0);

  useEffect(() => {
    const ttl = Math.min(ENEMY_IMPACT_MAX_TTL_MS, 220);
    const timing = withTiming(1, { duration: fxMs(ttl), easing: EASE.enter });
    impactProgress.value = delayMs > 0 ? withDelay(fxMs(delayMs), timing) : timing;
    return () => {
      cancelAnimation(impactProgress);
    };
  }, [delayMs, impactProgress]);

  const impactStyle = useAnimatedStyle(() => {
    const t = impactProgress.value;
    const opacity = t <= 0 || t >= 1 ? 0 : t < 0.62 ? 1 : (1 - t) / 0.38;
    const scale = 0.65 + t * 0.45;
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const specks = useMemo(() => {
    const rng = createSeededRng((burst.seed ^ 0x94d049bb) >>> 0);
    const palette =
      burst.profile.particles.palette && burst.profile.particles.palette.length > 0
        ? burst.profile.particles.palette
        : [burst.profile.primaryColor, burst.profile.secondaryColor];
    const out: { x: number; y: number; r: number; color: string }[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.3;
      const dist = 14 + rng() * 9; // strictly inside <= 28px HUD-safe envelope
      out.push({
        x: target.x + Math.cos(ang) * dist,
        y: target.y + Math.sin(ang) * dist,
        r: 2.8 + rng() * 1.6,
        color: palette[i % palette.length],
      });
    }
    return out;
  }, [burst.profile.particles.palette, burst.profile.primaryColor, burst.profile.secondaryColor, burst.seed, target.x, target.y]);

  const ink = burst.profile.inkColor || DEFAULT_INK;
  const ringR = Math.min(ENEMY_IMPACT_MAX_RADIUS_PX, 22);

  return (
    <Animated.View
      testID="dopamine-native-homing-impact"
      pointerEvents="none"
      style={[StyleSheet.absoluteFillObject, impactStyle]}
    >
      <Svg width={width} height={height} pointerEvents="none">
        <Circle
          cx={target.x}
          cy={target.y}
          r={ringR}
          fill="none"
          stroke={PAPER_CREAM}
          strokeWidth={6}
        />
        <Circle
          cx={target.x}
          cy={target.y}
          r={ringR}
          fill="none"
          stroke={ink}
          strokeWidth={3.6}
        />
        <Circle
          cx={target.x}
          cy={target.y}
          r={ringR}
          fill="none"
          stroke={burst.profile.primaryColor}
          strokeWidth={2}
        />
        <Polygon
          points={starPoints(target.x + 1.5, target.y + 2, 16, 7, 8)}
          fill={PAPER_SHADOW_FILL}
        />
        <Polygon
          points={starPoints(target.x, target.y, 16, 7, 8)}
          fill={burst.profile.primaryColor}
          stroke={PAPER_CREAM}
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
        <Polygon
          points={starPoints(target.x, target.y, 10, 4.4, 6, 0.25)}
          fill={burst.profile.coreColor}
          stroke={ink}
          strokeWidth={1.2}
          strokeLinejoin="round"
        />
        {/* Folded origami paper diamond scraps with colored inner diamonds */}
        {specks.map((sp, idx) => (
          <React.Fragment key={`impact-sp-${idx}`}>
            <Polygon
              points={diamondPoints(sp.x, sp.y, sp.r * 1.45)}
              fill={PAPER_CREAM}
              stroke={ink}
              strokeWidth={1.1}
              strokeLinejoin="round"
            />
            <Polygon
              points={diamondPoints(sp.x, sp.y, sp.r * 0.78)}
              fill={sp.color}
            />
          </React.Fragment>
        ))}
      </Svg>
    </Animated.View>
  );
});

NativeEnemyImpactLayer.displayName = 'NativeEnemyImpactLayer';

const NativeBurstLayer: React.FC<{
  burst: DopamineBurstPayload;
  width: number;
  height: number;
}> = React.memo(({ burst, width, height }) => {
  const progress = useSharedValue(0);
  const totalDelayMs = Math.max(0, burst.delayMs) + Math.max(0, burst.explosionDelayMs ?? 0);
  const simDamage = effectiveVfxDamage(burst.damage, burst.isFinishingBlow);
  const ttlScale = damageTtlScale(simDamage);
  const distScale = damageDistanceScale(simDamage);
  const scaledTtl = Math.min(
    MAX_HIGH_DAMAGE_TTL_MS,
    Math.round(Math.min(520, Math.max(240, burst.profile.particles.ttlMs)) * ttlScale)
  );
  const scaleSpan = 0.28 + Math.min(0.42, Math.max(0, distScale - 1) * 0.21);

  useEffect(() => {
    const timing = withTiming(1, { duration: fxMs(scaledTtl), easing: EASE.enter });
    progress.value = totalDelayMs > 0 ? withDelay(fxMs(totalDelayMs), timing) : timing;
    return () => {
      cancelAnimation(progress);
    };
  }, [totalDelayMs, scaledTtl, progress]);

  const animStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const opacity = t <= 0 || t >= 1 ? 0 : t < 0.65 ? 1 : (1 - t) / 0.35;
    const scale = 0.84 + t * scaleSpan;
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  const { profile, sourcePoint, slotRects, isLeadSet, homingTargetPoint } = burst;
  const ink = profile.inkColor || DEFAULT_INK;
  const slots = slotRects.slice(0, MAX_NATIVE_SLOTS_PER_BURST);
  const centers = useMemo(() => slots.map(centerOf), [slots]);
  const homingTrails = useMemo(
    () => (homingTargetPoint ? buildNativeHomingTrails(centers, homingTargetPoint, burst) : []),
    [burst, centers, homingTargetPoint]
  );

  if (slots.length === 0) return null;

  const triadPoints = isLeadSet && centers.length >= 2
    ? centers.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    : null;

  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, animStyle]}
      >
        <Svg width={width} height={height} pointerEvents="none">
          {triadPoints && (
            <>
              <Polygon
                points={triadPoints}
                fill="none"
                stroke={ink}
                strokeWidth={6}
                strokeLinejoin="round"
              />
              <Polygon
                points={triadPoints}
                fill="none"
                stroke={profile.primaryColor}
                strokeWidth={3.2}
                strokeLinejoin="round"
              />
            </>
          )}

          {sourcePoint &&
            centers.slice(0, 3).map((pt, idx) => (
              <React.Fragment key={`tether-${idx}`}>
                <Line
                  x1={sourcePoint.x}
                  y1={sourcePoint.y}
                  x2={pt.x}
                  y2={pt.y}
                  stroke={ink}
                  strokeWidth={5.5}
                  strokeLinecap="round"
                />
                <Line
                  x1={sourcePoint.x}
                  y1={sourcePoint.y}
                  x2={pt.x}
                  y2={pt.y}
                  stroke={profile.primaryColor}
                  strokeWidth={2.8}
                  strokeLinecap="round"
                />
              </React.Fragment>
            ))}

          {slots.map((rect, idx) => {
            const c = centers[idx];
            const unit = Math.max(24, Math.min(rect.w, rect.h));
            const ringR = unit * 0.48;
            return (
              <React.Fragment key={`slot-${idx}`}>
                <Circle
                  cx={c.x}
                  cy={c.y}
                  r={ringR}
                  fill="none"
                  stroke={PAPER_CREAM}
                  strokeWidth={6}
                />
                <Circle
                  cx={c.x}
                  cy={c.y}
                  r={ringR}
                  fill="none"
                  stroke={ink}
                  strokeWidth={4}
                />
                <Circle
                  cx={c.x}
                  cy={c.y}
                  r={ringR}
                  fill="none"
                  stroke={profile.primaryColor}
                  strokeWidth={2.2}
                />
                {/* Layered jagged cut-paper anime starburst */}
                <Polygon
                  points={starPoints(c.x + 2, c.y + 2.8, unit * 0.42, unit * 0.2, 10)}
                  fill={PAPER_SHADOW_FILL}
                />
                <Polygon
                  points={starPoints(c.x, c.y, unit * 0.42, unit * 0.2, 10)}
                  fill={profile.primaryColor}
                  stroke={PAPER_CREAM}
                  strokeWidth={2.6}
                  strokeLinejoin="round"
                />
                <Polygon
                  points={starPoints(c.x, c.y, unit * 0.3, unit * 0.14, 8, 0.22)}
                  fill={profile.secondaryColor}
                  stroke={ink}
                  strokeWidth={1.4}
                  strokeLinejoin="round"
                />
                <Polygon
                  points={starPoints(c.x, c.y, unit * 0.17, unit * 0.08, 6)}
                  fill={profile.coreColor}
                />
              </React.Fragment>
            );
          })}

          {homingTrails.map((trail, idx) => (
            <React.Fragment key={`homing-${idx}`}>
              <Path
                d={trail.d}
                fill="none"
                stroke={ink}
                strokeWidth={4.8}
                strokeLinecap="round"
              />
              <Path
                d={trail.d}
                fill="none"
                stroke={trail.color}
                strokeWidth={2.4}
                strokeLinecap="round"
              />
              <Circle
                cx={trail.beadX}
                cy={trail.beadY}
                r={4.2}
                fill={trail.color}
                stroke={ink}
                strokeWidth={1.6}
              />
              <Circle
                cx={trail.beadX}
                cy={trail.beadY}
                r={1.7}
                fill={profile.coreColor}
              />
            </React.Fragment>
          ))}
        </Svg>
      </Animated.View>

      {homingTargetPoint && (
        <NativeEnemyImpactLayer
          target={homingTargetPoint}
          burst={burst}
          delayMs={totalDelayMs + HOMING_FLIGHT_MIN_MS}
          width={width}
          height={height}
        />
      )}
    </>
  );
});

NativeBurstLayer.displayName = 'NativeBurstLayer';

export const DopamineCanvas: React.FC<DopamineCanvasProps> = ({
  bursts,
  width,
  height,
  active,
  reduced,
}) => {
  const appActive = useAppActive();

  if (!active || !appActive || reduced || width <= 0 || height <= 0) {
    return null;
  }

  const recentBursts = bursts.slice(-MAX_NATIVE_BURSTS);

  return (
    <View
      testID="dopamine-max-canvas"
      pointerEvents="none"
      style={[styles.overlay, { width, height }]}
    >
      {recentBursts.map(burst => (
        <NativeBurstLayer
          key={burst.id}
          burst={burst}
          width={width}
          height={height}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});

export default DopamineCanvas;
