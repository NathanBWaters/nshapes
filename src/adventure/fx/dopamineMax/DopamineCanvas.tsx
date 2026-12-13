/**
 * React Native (iOS & Android) lightweight SVG fallback for `DopamineCanvas`.
 * Pure GPU `transform` + `opacity` one-shot Reanimated timings with `cancelAnimation` cleanup.
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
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
const TIER_SHADOW = 'rgba(55, 32, 12, 0.32)';
const MAX_NATIVE_SLOTS_PER_BURST = 6;
const MAX_NATIVE_BURSTS = 8;
const MAX_NATIVE_HOMING_TRAILS = 5;
const IMPACT_BOX_HALF = 36;
const IMPACT_BOX_SIZE = IMPACT_BOX_HALF * 2;

const centerOf = (r: Rect): Point => ({ x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 });

const burstPaletteOf = (burst: DopamineBurstPayload): readonly string[] =>
  burst.profile.particles.palette && burst.profile.particles.palette.length > 0
    ? burst.profile.particles.palette
    : [burst.profile.primaryColor, burst.profile.secondaryColor];

const starPoints = (cx: number, cy: number, outerR: number, innerR: number, spikes: number, phaseRad = 0): string => {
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

const useOneShotProgress = (durationMs: number, delayMs: number) => {
  const p = useSharedValue(0);
  useEffect(() => {
    const timing = withTiming(1, { duration: fxMs(durationMs), easing: EASE.enter });
    p.value = delayMs > 0 ? withDelay(fxMs(delayMs), timing) : timing;
    return () => cancelAnimation(p);
  }, [delayMs, durationMs, p]);
  return p;
};

const renderStarburstPolys = (cx: number, cy: number, r: number, compact: boolean) => {
  const tiers: readonly (readonly [number, number, number, number, number, number, string])[] = compact
    ? [
        [1.8, 2.4, 1.0, 0.5, 10, 0, PAPER_SHADOW_FILL], [0, 0, 1.0, 0.5, 10, 0, PAPER_CREAM],
        [1.2, 1.8, 0.86, 0.44, 10, 0, TIER_SHADOW], [0, 0, 0.86, 0.44, 10, 0, '#D97706'],
        [0.9, 1.4, 0.66, 0.34, 8, 0.24, TIER_SHADOW], [0, 0, 0.66, 0.34, 8, 0.24, '#F59E0B'],
        [0, 0, 0.45, 0.22, 6, -0.15, '#FCE172'], [0, 0, 0.22, 0.11, 6, 0, PAPER_CREAM],
      ]
    : [
        [2.2, 3.0, 1.0, 0.52, 11, 0, PAPER_SHADOW_FILL], [0, 0, 1.0, 0.52, 11, 0, PAPER_CREAM],
        [1.5, 2.2, 0.88, 0.46, 11, 0, TIER_SHADOW], [0, 0, 0.88, 0.46, 11, 0, '#D97706'],
        [1.2, 1.8, 0.7, 0.35, 9, 0.22, TIER_SHADOW], [0, 0, 0.7, 0.35, 9, 0.22, '#F59E0B'],
        [0.8, 1.2, 0.48, 0.24, 7, -0.16, TIER_SHADOW], [0, 0, 0.48, 0.24, 7, -0.16, '#FCE172'],
        [0, 0, 0.24, 0.12, 6, 0, PAPER_CREAM],
      ];
  return tiers.map(([dx, dy, oS, iS, sp, ph, fill], i) => (
    <Polygon key={i} points={starPoints(cx + dx, cy + dy, r * oS, r * iS, sp, ph)} fill={fill} />
  ));
};

interface NativeHomingTrailSpec { d: string; beadX: number; beadY: number; color: string; }

const buildNativeHomingTrails = (centers: readonly Point[], target: Point, burst: DopamineBurstPayload): NativeHomingTrailSpec[] => {
  if (centers.length === 0) return [];
  const rng = createSeededRng((burst.seed ^ 0x6c8e9cf5) >>> 0);
  const count = Math.max(2, Math.min(MAX_NATIVE_HOMING_TRAILS, burst.homingCount ?? 4));
  const palette = burstPaletteOf(burst);
  const trails: NativeHomingTrailSpec[] = [];
  for (let i = 0; i < count; i++) {
    const o = centers[i % centers.length];
    const dx = target.x - o.x;
    const dy = target.y - o.y;
    const dist = Math.hypot(dx, dy) || 1;
    const side = i % 2 === 0 ? 1 : -1;
    const arc = Math.min(72, Math.max(20, dist * (0.14 + rng() * 0.14)));
    const cx = (o.x + target.x) * 0.5 + (-dy / dist) * side * arc;
    const cy = (o.y + target.y) * 0.5 + (dx / dist) * side * arc;
    const t = 0.68;
    const mt = 1 - t;
    trails.push({
      d: `M ${o.x.toFixed(1)} ${o.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${target.x.toFixed(1)} ${target.y.toFixed(1)}`,
      beadX: mt * mt * o.x + 2 * mt * t * cx + t * t * target.x,
      beadY: mt * mt * o.y + 2 * mt * t * cy + t * t * target.y,
      color: palette[i % palette.length],
    });
  }
  return trails;
};

const NativeEnemyImpactLayer: React.FC<{ target: Point; burst: DopamineBurstPayload; delayMs: number }> = React.memo(
  ({ target, burst, delayMs }) => {
    const impactProgress = useOneShotProgress(Math.min(ENEMY_IMPACT_MAX_TTL_MS, 220), delayMs);
    const impactStyle = useAnimatedStyle(() => {
      const t = impactProgress.value;
      return { opacity: t <= 0 || t >= 1 ? 0 : t < 0.62 ? 1 : (1 - t) / 0.38, transform: [{ scale: 0.65 + t * 0.45 }] };
    });

    const specks = useMemo(() => {
      const rng = createSeededRng((burst.seed ^ 0x94d049bb) >>> 0);
      const palette = burstPaletteOf(burst);
      return Array.from({ length: 6 }, (_, i) => {
        const ang = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.3;
        const dist = 14 + rng() * 9;
        return { x: IMPACT_BOX_HALF + Math.cos(ang) * dist, y: IMPACT_BOX_HALF + Math.sin(ang) * dist, r: 2.8 + rng() * 1.6, color: palette[i % palette.length] };
      });
    }, [burst]);

    const starR = Math.min(ENEMY_IMPACT_MAX_RADIUS_PX, 21);
    return (
      <Animated.View
        testID="dopamine-native-homing-impact"
        pointerEvents="none"
        style={[styles.localLayer, { left: target.x - IMPACT_BOX_HALF, top: target.y - IMPACT_BOX_HALF, width: IMPACT_BOX_SIZE, height: IMPACT_BOX_SIZE }, impactStyle]}
      >
        <Svg width={IMPACT_BOX_SIZE} height={IMPACT_BOX_SIZE} viewBox={`0 0 ${IMPACT_BOX_SIZE} ${IMPACT_BOX_SIZE}`} pointerEvents="none">
          {renderStarburstPolys(IMPACT_BOX_HALF, IMPACT_BOX_HALF, starR, true)}
          {specks.map((sp, idx) => (
            <React.Fragment key={`impact-sp-${idx}`}>
              <Polygon points={diamondPoints(sp.x + 1.2, sp.y + 1.8, sp.r * 1.45)} fill={PAPER_SHADOW_FILL} />
              <Polygon points={diamondPoints(sp.x, sp.y, sp.r * 1.45)} fill={PAPER_CREAM} />
              <Polygon points={diamondPoints(sp.x, sp.y, sp.r * 0.78)} fill={sp.color} />
            </React.Fragment>
          ))}
        </Svg>
      </Animated.View>
    );
  },
);
NativeEnemyImpactLayer.displayName = 'NativeEnemyImpactLayer';

const NativeBurstLayer: React.FC<{ burst: DopamineBurstPayload; width: number; height: number }> = React.memo(
  ({ burst, width, height }) => {
    const totalDelayMs = Math.max(0, burst.delayMs) + Math.max(0, burst.explosionDelayMs ?? 0);
    const simDamage = effectiveVfxDamage(burst.damage, burst.isFinishingBlow);
    const scaledTtl = Math.min(MAX_HIGH_DAMAGE_TTL_MS, Math.round(Math.min(520, Math.max(240, burst.profile.particles.ttlMs)) * damageTtlScale(simDamage)));
    const scaleSpan = 0.28 + Math.min(0.42, Math.max(0, damageDistanceScale(simDamage) - 1) * 0.21);
    const progress = useOneShotProgress(scaledTtl, totalDelayMs);

    const animStyle = useAnimatedStyle(() => {
      const t = progress.value;
      return { opacity: t <= 0 || t >= 1 ? 0 : t < 0.65 ? 1 : (1 - t) / 0.35, transform: [{ scale: 0.84 + t * scaleSpan }] };
    });

    const { profile, sourcePoint, slotRects, isLeadSet, homingTargetPoint } = burst;
    const boardClipTop = burst.boardRect ? Math.max(0, burst.boardRect.y + 2) : 0;
    const slots = slotRects.slice(0, MAX_NATIVE_SLOTS_PER_BURST);
    const centers = useMemo(() => slots.map(centerOf), [slots]);
    const homingTrails = useMemo(
      () => (homingTargetPoint && (burst.damage ?? 0) > 0 ? buildNativeHomingTrails(centers, homingTargetPoint, burst) : []),
      [burst, centers, homingTargetPoint],
    );

    const bounds = useMemo(() => {
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      const include = (x: number, y: number, pad: number) => {
        if (x - pad < minX) minX = x - pad;
        if (y - pad < minY) minY = y - pad;
        if (x + pad > maxX) maxX = x + pad;
        if (y + pad > maxY) maxY = y + pad;
      };
      slots.forEach((r, i) => include(centers[i].x, centers[i].y, Math.max(24, Math.min(r.w, r.h)) * 0.55 + 10));
      if (sourcePoint) include(sourcePoint.x, sourcePoint.y, 12);
      if (homingTargetPoint) include(homingTargetPoint.x, homingTargetPoint.y, 20);
      for (const tr of homingTrails) include(tr.beadX, tr.beadY, 24);
      const x0 = Math.max(0, Math.floor(minX));
      const y0 = Math.max(0, Math.floor(minY));
      return { x: x0, y: y0, w: Math.max(1, Math.min(width, Math.ceil(maxX)) - x0), h: Math.max(1, Math.min(height, Math.ceil(maxY)) - y0) };
    }, [slots, centers, sourcePoint, homingTargetPoint, homingTrails, width, height]);

    if (slots.length === 0) return null;
    const triadPoints = isLeadSet && centers.length >= 2 ? centers.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : null;
    const showBombFuse = Boolean(sourcePoint && profile.signature === 'blast-crater' && !isLeadSet && !burst.isFoeOrSour && (burst.damage ?? 0) > 0);

    return (
      <>
        <Animated.View pointerEvents="none" style={[styles.localLayer, { left: bounds.x, top: bounds.y, width: bounds.w, height: bounds.h }, animStyle]}>
          <Svg width={bounds.w} height={bounds.h} viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`} pointerEvents="none">
            {triadPoints && (
              <>
                <Polygon points={triadPoints} fill="none" stroke={PAPER_SHADOW_FILL} strokeWidth={5.2} strokeLinejoin="round" />
                <Polygon points={triadPoints} fill="none" stroke={profile.primaryColor} strokeWidth={3.2} strokeLinejoin="round" />
              </>
            )}

            {showBombFuse && sourcePoint && centers.slice(0, 1).map((pt, idx) => {
              const fx = sourcePoint.x + 2;
              const fy = sourcePoint.y - 4;
              const cx = Math.max(12, Math.min(fx, pt.x) - 24);
              const cy = fy + (pt.y - fy) * 0.56;
              const curveD = `M ${fx.toFixed(1)} ${fy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
              const shadowD = `M ${(fx + 1.5).toFixed(1)} ${(fy + 2.2).toFixed(1)} Q ${(cx + 1.5).toFixed(1)} ${(cy + 2.2).toFixed(1)} ${(pt.x + 1.5).toFixed(1)} ${(pt.y + 2.2).toFixed(1)}`;
              return (
                <React.Fragment key={`tether-${idx}`}>
                  <Path d={shadowD} fill="none" stroke={PAPER_SHADOW_FILL} strokeWidth={8.2} strokeLinecap="round" />
                  <Path d={curveD} fill="none" stroke="#5C3B1E" strokeWidth={7.2} strokeLinecap="round" />
                  <Path d={curveD} fill="none" stroke="#D8B684" strokeWidth={5.2} strokeLinecap="round" />
                  <Path d={curveD} fill="none" stroke="#5C3B1E" strokeWidth={3.0} strokeDasharray="3,5" strokeLinecap="round" />
                  <Polygon points={starPoints(fx + 1.4, fy + 2.0, 12.5, 6.2, 8)} fill={PAPER_SHADOW_FILL} />
                  <Polygon points={starPoints(fx, fy, 12.5, 6.2, 8)} fill={PAPER_CREAM} />
                  <Polygon points={starPoints(fx, fy, 10.2, 5.0, 8)} fill="#D97706" />
                  <Polygon points={starPoints(fx, fy, 7.4, 3.6, 8, 0.25)} fill="#FCE172" />
                </React.Fragment>
              );
            })}

            {slots.map((rect, idx) => {
              const c = centers[idx];
              const unit = Math.max(24, Math.min(rect.w, rect.h));
              const outerR = Math.min(unit * 0.54, boardClipTop > 0 ? Math.max(18, c.y - boardClipTop) : unit * 0.54);
              return <React.Fragment key={`slot-${idx}`}>{renderStarburstPolys(c.x, c.y, outerR, false)}</React.Fragment>;
            })}

            {homingTrails.map((tr, idx) => (
              <React.Fragment key={`homing-${idx}`}>
                <Path d={tr.d} fill="none" stroke={PAPER_SHADOW_FILL} strokeWidth={4.4} strokeLinecap="round" />
                <Path d={tr.d} fill="none" stroke={tr.color} strokeWidth={2.6} strokeLinecap="round" />
                <Circle cx={tr.beadX + 1.2} cy={tr.beadY + 1.8} r={4.2} fill={PAPER_SHADOW_FILL} />
                <Circle cx={tr.beadX} cy={tr.beadY} r={4.2} fill={tr.color} />
                <Circle cx={tr.beadX} cy={tr.beadY} r={1.7} fill={profile.coreColor} />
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
  },
);
NativeBurstLayer.displayName = 'NativeBurstLayer';

export const DopamineCanvas: React.FC<DopamineCanvasProps> = React.memo(function DopamineCanvas({
  bursts, width, height, active, reduced,
}) {
  const appActive = useAppActive();
  if (!active || !appActive || reduced || width <= 0 || height <= 0) return null;
  return (
    <View testID="dopamine-max-canvas" pointerEvents="none" style={[styles.overlay, { width, height }]}>
      {bursts.slice(-MAX_NATIVE_BURSTS).map(burst => (
        <NativeBurstLayer key={burst.id} burst={burst} width={width} height={height} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0 },
  localLayer: { position: 'absolute' },
});

export default DopamineCanvas;
