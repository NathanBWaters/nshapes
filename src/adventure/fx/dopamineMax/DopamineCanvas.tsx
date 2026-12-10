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
import { Circle, Path, Polygon, Svg } from 'react-native-svg';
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

const PAPER_CREAM = '#FFF8E4';
const PAPER_SHADOW_FILL = 'rgba(55, 32, 12, 0.34)';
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

const IMPACT_BOX_HALF = 36;
const IMPACT_BOX_SIZE = IMPACT_BOX_HALF * 2;

const NativeEnemyImpactLayer: React.FC<{
  target: Point;
  burst: DopamineBurstPayload;
  delayMs: number;
}> = React.memo(({ target, burst, delayMs }) => {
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
        x: IMPACT_BOX_HALF + Math.cos(ang) * dist,
        y: IMPACT_BOX_HALF + Math.sin(ang) * dist,
        r: 2.8 + rng() * 1.6,
        color: palette[i % palette.length],
      });
    }
    return out;
  }, [burst.profile.particles.palette, burst.profile.primaryColor, burst.profile.secondaryColor, burst.seed]);

  const tierShadow = 'rgba(55, 32, 12, 0.32)';
  const starR = Math.min(ENEMY_IMPACT_MAX_RADIUS_PX, 21);

  return (
    <Animated.View
      testID="dopamine-native-homing-impact"
      pointerEvents="none"
      style={[
        styles.localLayer,
        {
          left: target.x - IMPACT_BOX_HALF,
          top: target.y - IMPACT_BOX_HALF,
          width: IMPACT_BOX_SIZE,
          height: IMPACT_BOX_SIZE,
        },
        impactStyle,
      ]}
    >
      <Svg
        width={IMPACT_BOX_SIZE}
        height={IMPACT_BOX_SIZE}
        viewBox={`0 0 ${IMPACT_BOX_SIZE} ${IMPACT_BOX_SIZE}`}
        pointerEvents="none"
      >
        {/* 4-tier layered matte cut-paper starburst (zero wireframe outlines) */}
        <Polygon
          points={starPoints(IMPACT_BOX_HALF + 1.8, IMPACT_BOX_HALF + 2.4, starR, starR * 0.5, 10)}
          fill={PAPER_SHADOW_FILL}
        />
        <Polygon
          points={starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, starR, starR * 0.5, 10)}
          fill={PAPER_CREAM}
        />
        <Polygon
          points={starPoints(IMPACT_BOX_HALF + 1.2, IMPACT_BOX_HALF + 1.8, starR * 0.86, starR * 0.44, 10)}
          fill={tierShadow}
        />
        <Polygon
          points={starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, starR * 0.86, starR * 0.44, 10)}
          fill="#C93B36"
        />
        <Polygon
          points={starPoints(IMPACT_BOX_HALF + 0.9, IMPACT_BOX_HALF + 1.4, starR * 0.66, starR * 0.34, 8, 0.24)}
          fill={tierShadow}
        />
        <Polygon
          points={starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, starR * 0.66, starR * 0.34, 8, 0.24)}
          fill="#EE832B"
        />
        <Polygon
          points={starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, starR * 0.45, starR * 0.22, 6, -0.15)}
          fill="#FCE172"
        />
        <Polygon
          points={starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, starR * 0.22, starR * 0.11, 6)}
          fill={PAPER_CREAM}
        />
        {/* Folded origami paper diamond scraps with soft cast drop shadows (zero black outlines) */}
        {specks.map((sp, idx) => (
          <React.Fragment key={`impact-sp-${idx}`}>
            <Polygon
              points={diamondPoints(sp.x + 1.2, sp.y + 1.8, sp.r * 1.45)}
              fill={PAPER_SHADOW_FILL}
            />
            <Polygon
              points={diamondPoints(sp.x, sp.y, sp.r * 1.45)}
              fill={PAPER_CREAM}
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
  const tierShadow = 'rgba(55, 32, 12, 0.32)';
  const boardClipTop = burst.boardRect ? Math.max(0, burst.boardRect.y + 2) : 0;
  const slots = slotRects.slice(0, MAX_NATIVE_SLOTS_PER_BURST);
  const centers = useMemo(() => slots.map(centerOf), [slots]);
  const homingTrails = useMemo(
    () => (homingTargetPoint && (burst.damage ?? 0) > 0 ? buildNativeHomingTrails(centers, homingTargetPoint, burst) : []),
    [burst, centers, homingTargetPoint]
  );

  // Compute tight local bounding box so native CoreAnimation never allocates a full-screen 3x SVG backing texture per burst
  const bounds = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const include = (x: number, y: number, pad: number) => {
      if (x - pad < minX) minX = x - pad;
      if (y - pad < minY) minY = y - pad;
      if (x + pad > maxX) maxX = x + pad;
      if (y + pad > maxY) maxY = y + pad;
    };
    for (let i = 0; i < slots.length; i++) {
      const r = slots[i];
      const c = centers[i];
      const pad = Math.max(24, Math.min(r.w, r.h)) * 0.55 + 10;
      include(c.x, c.y, pad);
    }
    if (sourcePoint) include(sourcePoint.x, sourcePoint.y, 12);
    if (homingTargetPoint) include(homingTargetPoint.x, homingTargetPoint.y, 20);
    for (let i = 0; i < homingTrails.length; i++) {
      include(homingTrails[i].beadX, homingTrails[i].beadY, 24);
    }
    const x0 = Math.max(0, Math.floor(minX));
    const y0 = Math.max(0, Math.floor(minY));
    const x1 = Math.min(width, Math.ceil(maxX));
    const y1 = Math.min(height, Math.ceil(maxY));
    return {
      x: x0,
      y: y0,
      w: Math.max(1, x1 - x0),
      h: Math.max(1, y1 - y0),
    };
  }, [slots, centers, sourcePoint, homingTargetPoint, homingTrails, width, height]);

  if (slots.length === 0) return null;

  const triadPoints = isLeadSet && centers.length >= 2
    ? centers.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    : null;

  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.localLayer,
          { left: bounds.x, top: bounds.y, width: bounds.w, height: bounds.h },
          animStyle,
        ]}
      >
        <Svg
          width={bounds.w}
          height={bounds.h}
          viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
          pointerEvents="none"
        >
          {triadPoints && (
            <>
              <Polygon
                points={triadPoints}
                fill="none"
                stroke={PAPER_SHADOW_FILL}
                strokeWidth={5.2}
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

          {/* Braided kraft-twine fuse ONLY on actual Bomb blasts (`blast-crater`) starting right at Bomb wick with spark, arcing leftward clear of `BASE 10` (`t1_out_04.jpg`) */}
          {sourcePoint &&
            profile.signature === 'blast-crater' &&
            !isLeadSet &&
            !burst.isFoeOrSour &&
            (burst.damage ?? 0) > 0 &&
            centers.slice(0, 1).map((pt, idx) => {
              const fromX = sourcePoint.x + 2;
              const fromY = sourcePoint.y - 4;
              const ctrlX = Math.max(12, Math.min(fromX, pt.x) - 24);
              const ctrlY = fromY + (pt.y - fromY) * 0.56;
              const curveD = `M ${fromX.toFixed(1)} ${fromY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
              const shadowD = `M ${(fromX + 1.5).toFixed(1)} ${(fromY + 2.2).toFixed(1)} Q ${(ctrlX + 1.5).toFixed(1)} ${(ctrlY + 2.2).toFixed(1)} ${(pt.x + 1.5).toFixed(1)} ${(pt.y + 2.2).toFixed(1)}`;
              return (
                <React.Fragment key={`tether-${idx}`}>
                  <Path
                    d={shadowD}
                    fill="none"
                    stroke={PAPER_SHADOW_FILL}
                    strokeWidth={8.2}
                    strokeLinecap="round"
                  />
                  <Path
                    d={curveD}
                    fill="none"
                    stroke="#5C3B1E"
                    strokeWidth={7.2}
                    strokeLinecap="round"
                  />
                  <Path
                    d={curveD}
                    fill="none"
                    stroke="#D8B684"
                    strokeWidth={5.2}
                    strokeLinecap="round"
                  />
                  <Path
                    d={curveD}
                    fill="none"
                    stroke="#5C3B1E"
                    strokeWidth={3.0}
                    strokeDasharray="3,5"
                    strokeLinecap="round"
                  />
                  {/* Warm crimson/gold ignition spark starburst on the firing Bomb tile */}
                  <Polygon
                    points={starPoints(fromX + 1.4, fromY + 2.0, 12.5, 6.2, 8)}
                    fill={PAPER_SHADOW_FILL}
                  />
                  <Polygon
                    points={starPoints(fromX, fromY, 12.5, 6.2, 8)}
                    fill={PAPER_CREAM}
                  />
                  <Polygon
                    points={starPoints(fromX, fromY, 10.2, 5.0, 8)}
                    fill="#C93B36"
                  />
                  <Polygon
                    points={starPoints(fromX, fromY, 7.4, 3.6, 8, 0.25)}
                    fill="#FCE172"
                  />
                </React.Fragment>
              );
            })}

          {slots.map((rect, idx) => {
            const c = centers[idx];
            const unit = Math.max(24, Math.min(rect.w, rect.h));
            const outerR = Math.min(unit * 0.54, boardClipTop > 0 ? Math.max(18, c.y - boardClipTop) : unit * 0.54);
            return (
              <React.Fragment key={`slot-${idx}`}>
                {/* 4-tier layered matte cut-paper anime starburst (zero wireframe strokes) */}
                <Polygon
                  points={starPoints(c.x + 2.2, c.y + 3.0, outerR, outerR * 0.52, 11)}
                  fill={PAPER_SHADOW_FILL}
                />
                <Polygon
                  points={starPoints(c.x, c.y, outerR, outerR * 0.52, 11)}
                  fill={PAPER_CREAM}
                />
                <Polygon
                  points={starPoints(c.x + 1.5, c.y + 2.2, outerR * 0.88, outerR * 0.46, 11)}
                  fill={tierShadow}
                />
                <Polygon
                  points={starPoints(c.x, c.y, outerR * 0.88, outerR * 0.46, 11)}
                  fill="#C93B36"
                />
                <Polygon
                  points={starPoints(c.x + 1.2, c.y + 1.8, outerR * 0.7, outerR * 0.35, 9, 0.22)}
                  fill={tierShadow}
                />
                <Polygon
                  points={starPoints(c.x, c.y, outerR * 0.7, outerR * 0.35, 9, 0.22)}
                  fill="#EE832B"
                />
                <Polygon
                  points={starPoints(c.x + 0.8, c.y + 1.2, outerR * 0.48, outerR * 0.24, 7, -0.16)}
                  fill={tierShadow}
                />
                <Polygon
                  points={starPoints(c.x, c.y, outerR * 0.48, outerR * 0.24, 7, -0.16)}
                  fill="#FCE172"
                />
                <Polygon
                  points={starPoints(c.x, c.y, outerR * 0.24, outerR * 0.12, 6)}
                  fill={PAPER_CREAM}
                />
              </React.Fragment>
            );
          })}

          {homingTrails.map((trail, idx) => (
            <React.Fragment key={`homing-${idx}`}>
              <Path
                d={trail.d}
                fill="none"
                stroke={PAPER_SHADOW_FILL}
                strokeWidth={4.4}
                strokeLinecap="round"
              />
              <Path
                d={trail.d}
                fill="none"
                stroke={trail.color}
                strokeWidth={2.6}
                strokeLinecap="round"
              />
              <Circle
                cx={trail.beadX + 1.2}
                cy={trail.beadY + 1.8}
                r={4.2}
                fill={PAPER_SHADOW_FILL}
              />
              <Circle
                cx={trail.beadX}
                cy={trail.beadY}
                r={4.2}
                fill={trail.color}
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
          target={{ x: Math.min(width - 24, homingTargetPoint.x + 74), y: Math.max(24, homingTargetPoint.y - 14) }}
          burst={burst}
          delayMs={totalDelayMs + HOMING_FLIGHT_MIN_MS}
        />
      )}
    </>
  );
});

NativeBurstLayer.displayName = 'NativeBurstLayer';

export const DopamineCanvas: React.FC<DopamineCanvasProps> = React.memo(function DopamineCanvas({
  bursts,
  width,
  height,
  active,
  reduced,
}) {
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
});

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  localLayer: {
    position: 'absolute',
  },
});

export default DopamineCanvas;
