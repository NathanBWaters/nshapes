/**
 * React Native (iOS & Android) Zero-SVG-Thrash GPU Worklet Particle Host for `DopamineCanvas`.
 *
 * - Mounts ONCE a fixed pool of GPU-composited `Animated.View` paper cutouts driven by a
 *   single dormant-at-rest `useGuardedFrameCallback` worklet operating on a flat pre-allocated
 *   `SharedValue<number[]>` SoA buffer (zero worklet allocations, zero per-burst SVG rebuilds).
 * - Supports real 3D paper-flip tumble (`scaleY`/`scaleX`), aerodynamic lateral flutter,
 *   all 24 weapon launch patterns, and dt-invariant 4-wall viewport bounce on mobile!
 * - Preserves compact `dopamine-native-homing-impact` bursts for enemy contact synchronization.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Polygon, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { ACCESSIBLE, EASE, MS, stayDelay, stayTiming } from '@/utils/motion';
import { effectiveCanvasSlow, fxClock, fxMs, releaseSpeedAt, subscribeFxClock } from '../clock';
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
import type { DopamineBurstPayload, DopamineCanvasProps, ParticleShape, Point } from './types';
import { BURST_PATTERN_ID, computePatternLaunchInto, type LaunchOut } from './weaponPaths';

export type { DopamineCanvasProps };

const PAPER_CREAM = '#FFF8E4';
const PAPER_INK = '#161412';
const PAPER_SHADOW_FILL = 'rgba(55, 32, 12, 0.34)';
const TIER_SHADOW = 'rgba(55, 32, 12, 0.32)';
const MAX_NATIVE_BURSTS = 8;
const IMPACT_BOX_HALF = 36;
const IMPACT_BOX_SIZE = IMPACT_BOX_HALF * 2;

const NATIVE_POOL_SIZE = 64;
const DEAD_AGE_MS = -999999;
const DEAD_AGE_THRESHOLD = -99999;
/**
 * Flat SoA layout per pooled native particle (17 floats):
 * 0: ageMs (<= DEAD_AGE_THRESHOLD = dead; -delayMs..-1 = waiting to spawn), 1: ttlMs, 2: x, 3: y, 4: vx, 5: vy,
 * 6: gravity, 7: drag, 8: size, 9: rotRad, 10: spin, 11: phase,
 * 12: bouncesLeft, 13: restitution, 14: aspectX, 15: aspectY, 16: rotOffsetRad
 */
const NATIVE_STRIDE = 17;
const POOL_INDICES: readonly number[] = Array.from({ length: NATIVE_POOL_SIZE }, (_, i) => i);
const NATIVE_LAUNCH_OUT: LaunchOut = { x: 0, y: 0, vx: 0, vy: 0, rotation: 0, spawnDelayMs: 0, swirlPull: 0, pathParam: 0 };

export type NativeParticleShapeKind = 'orb' | 'diamond' | 'streak' | 'ribbon' | 'petal' | 'chip';

export interface NativeParticleShapeProfile {
  kind: NativeParticleShapeKind;
  borderRadius: number;
  aspectX: number;
  aspectY: number;
  rotOffsetRad: number;
}

const SHAPE_PROFILES: Record<NativeParticleShapeKind, NativeParticleShapeProfile> = {
  orb: { kind: 'orb', borderRadius: 10, aspectX: 1, aspectY: 1, rotOffsetRad: 0 },
  diamond: { kind: 'diamond', borderRadius: 2, aspectX: 0.94, aspectY: 0.94, rotOffsetRad: Math.PI * 0.25 },
  streak: { kind: 'streak', borderRadius: 3, aspectX: 1.56, aspectY: 0.52, rotOffsetRad: 0 },
  ribbon: { kind: 'ribbon', borderRadius: 2, aspectX: 1.38, aspectY: 0.62, rotOffsetRad: 0 },
  petal: { kind: 'petal', borderRadius: 8, aspectX: 1.18, aspectY: 0.72, rotOffsetRad: 0 },
  chip: { kind: 'chip', borderRadius: 4, aspectX: 1.08, aspectY: 0.86, rotOffsetRad: 0 },
};

const ORB_SHAPES = new Set<ParticleShape>([
  'coin', 'bubble', 'heart', 'ember', 'smoke', 'eye-glint', 'tar-blob', 'seed-pod', 'soul-wisp', 'lens-ring',
]);
const DIAMOND_SHAPES = new Set<ParticleShape>([
  'shard', 'prism-tri', 'star4', 'star8', 'snowflake', 'ice-crystal', 'shield-chip', 'card-suit',
]);
const STREAK_SHAPES = new Set<ParticleShape>([
  'spark', 'lightning-seg', 'bolt-chevron', 'thorn', 'origami-dart', 'flame-tongue', 'spark-fuse',
]);
const RIBBON_SHAPES = new Set<ParticleShape>([
  'confetti', 'ribbon-curl', 'feather', 'wave-arc', 'tag-pennant', 'stamp-ticket',
]);
const PETAL_SHAPES = new Set<ParticleShape>([
  'petal', 'clover', 'crescent', 'broken-heart', 'mask-half',
]);

export const nativeShapeProfileFor = (shape: ParticleShape | undefined): NativeParticleShapeProfile => {
  if (!shape) return SHAPE_PROFILES.chip;
  if (ORB_SHAPES.has(shape)) return SHAPE_PROFILES.orb;
  if (DIAMOND_SHAPES.has(shape)) return SHAPE_PROFILES.diamond;
  if (STREAK_SHAPES.has(shape)) return SHAPE_PROFILES.streak;
  if (RIBBON_SHAPES.has(shape)) return SHAPE_PROFILES.ribbon;
  if (PETAL_SHAPES.has(shape)) return SHAPE_PROFILES.petal;
  return SHAPE_PROFILES.chip;
};

/** Monotonic sleep deadline so a brief burst can never freeze an earlier longer-lived burst. */
export const computeNextSleepDeadlineMs = (
  currentDeadlineMs: number,
  nowMs: number,
  maxLifeMs: number,
  clockSlow = 1,
  padMs = 140,
): number => {
  const safeSlow = Number.isFinite(clockSlow) && clockSlow > 0 ? Math.max(1, Math.min(20, clockSlow)) : 1;
  const candidate = nowMs + Math.ceil(Math.max(0, maxLifeMs) * safeSlow) + padMs;
  return candidate > currentDeadlineMs ? candidate : currentDeadlineMs;
};

/** Pure bullet-time / slow-mo dt scaler for NativeParticleLoop (parity with Web `scaleCanvasFrameDtMs`). */
export const scaleNativeFrameDtMs = (rawDtMs: number, clockSlow: number): number => {
  'worklet';
  const clamped = rawDtMs > 33 ? 33 : rawDtMs < 0 ? 0 : rawDtMs;
  const slow = clockSlow > 0.1 ? (clockSlow < 20 ? clockSlow : 20) : 0.1;
  return clamped / slow;
};

const starPoints = (cx: number, cy: number, outerR: number, innerR: number, spikes: number, phaseRad = 0): string => {
  const parts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const ang = (i * Math.PI) / spikes - Math.PI * 0.5 + phaseRad;
    const rad = (i & 1) === 0 ? outerR : innerR;
    parts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
  }
  return parts.join(' ');
};

// Pre-computed static impact starburst polygon strings (zero per-mount trig)
const IMPACT_STAR_R = Math.min(ENEMY_IMPACT_MAX_RADIUS_PX, 21);
const IMPACT_STAR_TIERS: readonly (readonly [points: string, fill: string])[] = [
  [starPoints(IMPACT_BOX_HALF + 1.8, IMPACT_BOX_HALF + 2.4, IMPACT_STAR_R, IMPACT_STAR_R * 0.5, 10, 0), PAPER_SHADOW_FILL],
  [starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, IMPACT_STAR_R, IMPACT_STAR_R * 0.5, 10, 0), PAPER_CREAM],
  [starPoints(IMPACT_BOX_HALF + 1.2, IMPACT_BOX_HALF + 1.8, IMPACT_STAR_R * 0.86, IMPACT_STAR_R * 0.44, 10, 0), TIER_SHADOW],
  [starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, IMPACT_STAR_R * 0.86, IMPACT_STAR_R * 0.44, 10, 0), '#D97706'],
  [starPoints(IMPACT_BOX_HALF + 0.9, IMPACT_BOX_HALF + 1.4, IMPACT_STAR_R * 0.66, IMPACT_STAR_R * 0.34, 8, 0.24), TIER_SHADOW],
  [starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, IMPACT_STAR_R * 0.66, IMPACT_STAR_R * 0.34, 8, 0.24), '#F59E0B'],
  [starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, IMPACT_STAR_R * 0.45, IMPACT_STAR_R * 0.22, 6, -0.15), '#FCE172'],
  [starPoints(IMPACT_BOX_HALF, IMPACT_BOX_HALF, IMPACT_STAR_R * 0.22, IMPACT_STAR_R * 0.11, 6, 0), PAPER_CREAM],
];

const createInitialPoolArray = (): number[] => {
  const arr = new Array<number>(NATIVE_POOL_SIZE * NATIVE_STRIDE).fill(0);
  for (let i = 0; i < NATIVE_POOL_SIZE; i++) arr[i * NATIVE_STRIDE] = DEAD_AGE_MS;
  return arr;
};

const NativePaperChip: React.FC<{
  index: number;
  poolBuf: SharedValue<number[]>;
  fillColor: string;
  borderRadius: number;
}> = React.memo(({ index, poolBuf, fillColor, borderRadius }) => {
  const base = index * NATIVE_STRIDE;

  const chipStyle = useAnimatedStyle(() => {
    const arr = poolBuf.value;
    const age = arr[base];
    const ttl = arr[base + 1];
    if (age < 0 || ttl <= 0 || age >= ttl) {
      return {
        opacity: 0,
        transform: [{ translateX: -999 }, { translateY: -999 }, { scaleX: 0.01 }, { scaleY: 0.01 }, { rotate: '0rad' }],
      };
    }
    const t = age / ttl;
    const enterRaw = t < 0.12 ? t / 0.12 : 1;
    const enterInv = 1 - enterRaw;
    const enter = 0.52 + 0.48 * (1 - enterInv * enterInv * enterInv);
    const exitRaw = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
    const exitClamped = exitRaw > 0 ? exitRaw : 0;
    const exit = exitClamped * exitClamped;
    const r = arr[base + 8] * enter * (0.45 + 0.55 * exit);
    const scale = r * 0.1;
    const aspectX = arr[base + 14] || 1;
    const aspectY = arr[base + 15] || 1;
    const rotOffset = arr[base + 16] || 0;
    const flipY = 0.26 + 0.74 * Math.abs(Math.cos(arr[base + 11]));
    return {
      opacity: exit,
      transform: [
        { translateX: arr[base + 2] - 10 },
        { translateY: arr[base + 3] - 10 },
        { rotate: `${arr[base + 9] + rotOffset}rad` },
        { scaleX: scale * aspectX },
        { scaleY: scale * aspectY * flipY },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.paperChip, { backgroundColor: fillColor, borderRadius }, chipStyle]}
    />
  );
});
NativePaperChip.displayName = 'NativePaperChip';

const NativeEnemyImpactLayer: React.FC<{ target: Point; delayMs: number }> = React.memo(
  ({ target, delayMs }) => {
    const reduced = useReducedMotion();
    const impactProgress = useSharedValue(0);
    useEffect(() => {
      const dur = fxMs(reduced ? ACCESSIBLE.fadeMs * 2 : Math.min(ENEMY_IMPACT_MAX_TTL_MS, MS.screen));
      const timing = reduced
        ? stayTiming(1, { duration: dur, easing: EASE.ui })
        : withTiming(1, { duration: dur, easing: EASE.enter });
      impactProgress.value = delayMs > 0
        ? (reduced ? stayDelay(fxMs(delayMs), timing) : withDelay(fxMs(delayMs), timing))
        : timing;
      return () => cancelAnimation(impactProgress);
    }, [delayMs, reduced, impactProgress]);

    const impactStyle = useAnimatedStyle(() => {
      const t = impactProgress.value;
      if (reduced) {
        const fade = t <= 0 || t >= 1 ? 0 : t < 0.25 ? t / 0.25 : t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
        return { opacity: fade * 0.85, transform: [{ scale: 0.95 }] };
      }
      const tail = t < 0.55 ? 0 : (t - 0.55) / 0.45;
      return {
        opacity: t <= 0 || t >= 1 ? 0 : 1 - tail * tail,
        transform: [{ scale: 0.65 + t * 0.45 }],
      };
    });

    return (
      <Animated.View
        testID="dopamine-native-homing-impact"
        pointerEvents="none"
        style={[
          styles.localLayer,
          { left: target.x - IMPACT_BOX_HALF, top: target.y - IMPACT_BOX_HALF, width: IMPACT_BOX_SIZE, height: IMPACT_BOX_SIZE },
          impactStyle,
        ]}
      >
        <Svg width={IMPACT_BOX_SIZE} height={IMPACT_BOX_SIZE} viewBox={`0 0 ${IMPACT_BOX_SIZE} ${IMPACT_BOX_SIZE}`} pointerEvents="none">
          {IMPACT_STAR_TIERS.map(([pts, fill], idx) => (
            <Polygon key={idx} points={pts} fill={fill} />
          ))}
        </Svg>
      </Animated.View>
    );
  },
);
NativeEnemyImpactLayer.displayName = 'NativeEnemyImpactLayer';

const NativeParticleLoop: React.FC<{
  active: boolean;
  poolBuf: SharedValue<number[]>;
  poolAlive: SharedValue<number>;
  viewW: SharedValue<number>;
  viewH: SharedValue<number>;
  clockSlowSV: SharedValue<number>;
  btTargetSV: SharedValue<number>;
  btRampDurSV: SharedValue<number>;
  btRampElapsedSV: SharedValue<number>;
  btReleaseSV: SharedValue<number>;
}> = React.memo(({ active, poolBuf, poolAlive, viewW, viewH, clockSlowSV, btTargetSV, btRampDurSV, btRampElapsedSV, btReleaseSV }) => {
  useGuardedFrameCallback(
    frameInfo => {
      'worklet';
      if (poolAlive.value === 0) return;
      const rawDt = frameInfo.timeSincePreviousFrame ?? 16.67;
      const clampedRealDt = rawDt > 33 ? 33 : rawDt < 0 ? 0 : rawDt;
      if (clampedRealDt <= 0) return;

      let btSlow = btTargetSV.value;
      const rampDur = btRampDurSV.value;
      if (btSlow > 1 && rampDur > 0) {
        const elapsed = btRampElapsedSV.value + clampedRealDt;
        btRampElapsedSV.value = elapsed;
        if (btReleaseSV.value === 1) {
          btSlow = 1 / releaseSpeedAt(elapsed / rampDur, 1 / btSlow);
        } else if (elapsed < rampDur) {
          const u = elapsed / rampDur;
          const inv = 1 - u;
          const eased = 1 - inv * inv * inv;
          const targetSpeed = 1 / btSlow;
          const blendedSpeed = 1 + (targetSpeed - 1) * eased;
          const clampedSpeed = blendedSpeed < targetSpeed ? targetSpeed : blendedSpeed > 1 ? 1 : blendedSpeed;
          btSlow = 1 / clampedSpeed;
        }
      }
      const dtMs = scaleNativeFrameDtMs(clampedRealDt, clockSlowSV.value * btSlow);
      if (dtMs <= 0) return;
      const dtSec = dtMs * 0.001;
      const vw = viewW.value;
      const vh = viewH.value;

      let alive = 0;
      poolBuf.modify(arr => {
        'worklet';
        for (let i = 0; i < NATIVE_POOL_SIZE; i++) {
          const b = i * NATIVE_STRIDE;
          const age = arr[b];
          if (age <= DEAD_AGE_THRESHOLD) continue;
          const nextAge = age + dtMs;
          if (nextAge < 0) {
            arr[b] = nextAge;
            alive += 1;
            continue;
          }
          const ttl = arr[b + 1];
          if (nextAge >= ttl) {
            arr[b] = DEAD_AGE_MS;
            continue;
          }
          alive += 1;
          arr[b] = nextAge;
          const drag = arr[b + 7];
          const dragPow = dtMs > 15 && dtMs < 18 ? drag : Math.pow(drag, dtSec * 60);
          let vx = arr[b + 4] * dragPow;
          let vy = arr[b + 5] * dragPow + arr[b + 6] * dtSec;
          const phase = arr[b + 11] + 12 * dtSec;
          let x = arr[b + 2] + (vx + Math.sin(phase) * 26) * dtSec;
          let y = arr[b + 3] + vy * dtSec;

          // 4-wall viewport bounce
          let bounces = arr[b + 12];
          if (bounces > 0 && vw > 0 && vh > 0) {
            const m = 10;
            const e = arr[b + 13];
            let hit = false;
            if (x < m && vx < 0) { x = m; vx = -vx * e; hit = true; }
            else if (x > vw - m && vx > 0) { x = vw - m; vx = -vx * e; hit = true; }
            if (y < m && vy < 0) { y = m; vy = -vy * e; hit = true; }
            else if (y > vh - m && vy > 0) { y = vh - m; vy = -vy * e; hit = true; }
            if (hit) {
              arr[b + 10] = -arr[b + 10] * 1.25;
              bounces -= 1;
              arr[b + 12] = bounces;
            }
          }

          arr[b + 2] = x;
          arr[b + 3] = y;
          arr[b + 4] = vx;
          arr[b + 5] = vy;
          arr[b + 9] += arr[b + 10] * dtSec;
          arr[b + 11] = phase;
        }
        return arr;
      });
      if (alive === 0) poolAlive.value = 0;
    },
    active,
    'dopamine-native-particles',
  );
  return null;
});
NativeParticleLoop.displayName = 'NativeParticleLoop';

export const DopamineCanvas: React.FC<DopamineCanvasProps> = React.memo(function DopamineCanvas({
  bursts, width, height, active, reduced, edgeBounce = false,
}) {
  const appActive = useAppActive();
  const canRun = active && appActive && !reduced && width > 0 && height > 0;

  const initialPool = useMemo(createInitialPoolArray, []);
  const poolBuf = useSharedValue<number[]>(initialPool);
  const poolAlive = useSharedValue(0);
  const viewW = useSharedValue(width);
  const viewH = useSharedValue(height);
  const clockSlowSV = useSharedValue(fxClock.slow);
  const btTargetSV = useSharedValue(fxClock.bulletTime);
  const btRampDurSV = useSharedValue(fxClock.bulletTimeRamp?.durationMs ?? 0);
  const btRampElapsedSV = useSharedValue(0);
  const btReleaseSV = useSharedValue(0);
  const [chipVisuals, setChipVisuals] = useState<{ colors: string[]; radii: number[] }>(() => ({
    colors: new Array<string>(NATIVE_POOL_SIZE).fill('#F59E0B'),
    radii: new Array<number>(NATIVE_POOL_SIZE).fill(4),
  }));
  const chipVisualsRef = useRef(chipVisuals);
  const [hasLiveParticles, setHasLiveParticles] = useState(false);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const writeCursorRef = useRef(0);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepUntilRef = useRef(0);

  useEffect(() => {
    const syncClock = () => {
      clockSlowSV.value = fxClock.slow;
      btTargetSV.value = fxClock.bulletTime;
      btRampDurSV.value = fxClock.bulletTimeRamp?.durationMs ?? 0;
      btRampElapsedSV.value = 0;
      btReleaseSV.value = fxClock.bulletTimeRamp?.release ? 1 : 0;
    };
    syncClock();
    return subscribeFxClock(syncClock);
  }, [clockSlowSV, btTargetSV, btRampDurSV, btRampElapsedSV, btReleaseSV]);

  useEffect(() => {
    viewW.value = width;
    viewH.value = height;
  }, [width, height, viewW, viewH]);

  useEffect(() => {
    if (!canRun) {
      poolAlive.value = 0;
      setHasLiveParticles(false);
      sleepUntilRef.current = 0;
      if (sleepTimerRef.current) { clearTimeout(sleepTimerRef.current); sleepTimerRef.current = null; }
      return;
    }
    if (bursts.length === 0) return;

    const seen = seenIdsRef.current;
    const fresh: DopamineBurstPayload[] = [];
    for (let i = 0; i < bursts.length; i++) {
      if (!seen.has(bursts[i].id)) {
        seen.add(bursts[i].id);
        fresh.push(bursts[i]);
      }
    }
    if (seen.size > 300) seenIdsRef.current = new Set(bursts.map(b => b.id));
    if (fresh.length === 0) return;

    const nextColors = chipVisualsRef.current.colors.slice();
    const nextRadii = chipVisualsRef.current.radii.slice();
    const spawned: number[] = [];
    let maxLifeMs = 0;

    for (let bi = 0; bi < fresh.length; bi++) {
      const burst = fresh[bi];
      const rects = burst.slotRects;
      if (rects.length === 0) continue;
      const rng = createSeededRng(burst.seed);
      const spec = burst.profile.particles;
      const simDmg = effectiveVfxDamage(burst.damage, burst.isFinishingBlow);
      const distMult = damageDistanceScale(simDmg);
      const ttlMult = damageTtlScale(simDmg);
      const pal = spec.palette && spec.palette.length > 0 ? spec.palette : [burst.profile.primaryColor, burst.profile.secondaryColor];
      const primaryShape = nativeShapeProfileFor(spec.primary);
      const secondaryShape = nativeShapeProfileFor(spec.secondary ?? spec.primary);
      const bounceOn = Boolean(burst.edgeBounce ?? edgeBounce);
      const bounces = bounceOn ? (simDmg > 100000 ? 5 : 2) : 0;
      const rest = spec.restitution ?? 0.78;
      const perBurst = simDmg > 100000 ? 16 : 8;
      const startDelayMs = Math.min(2000, Math.max(0, Math.round((burst.delayMs ?? 0) + (burst.explosionDelayMs ?? 0))));
      const patternId = BURST_PATTERN_ID[spec.pattern] ?? 0;
      const slashRad = ((burst.profile.slashAngleDeg ?? -35) * Math.PI) / 180;
      const pathParamBias = spec.pathParam ?? 0;

      for (let k = 0; k < perBurst; k++) {
        const slotIdx = writeCursorRef.current % NATIVE_POOL_SIZE;
        writeCursorRef.current = (slotIdx + 1) % NATIVE_POOL_SIZE;
        const rect = rects[k % rects.length];
        const cx = rect.x + rect.w * 0.5;
        const cy = rect.y + rect.h * 0.5;
        const speed = (spec.speedMin + (spec.speedMax - spec.speedMin) * rng()) * distMult;
        const ttlMs = Math.min(MAX_HIGH_DAMAGE_TTL_MS, Math.max(180, Math.round(spec.ttlMs * ttlMult)));
        const size = Math.max(6, Math.min(18, spec.sizeMin + (spec.sizeMax - spec.sizeMin) * rng()));
        if (startDelayMs + ttlMs > maxLifeMs) maxLifeMs = startDelayMs + ttlMs;

        computePatternLaunchInto(
          patternId, cx, cy, rect.w, rect.h, speed, slashRad,
          k, perBurst, 0, pathParamBias, rng, NATIVE_LAUNCH_OUT,
        );

        const shapeProf = k % 3 === 0 ? secondaryShape : primaryShape;
        nextColors[slotIdx] = pal[k % pal.length];
        nextRadii[slotIdx] = shapeProf.borderRadius;
        spawned.push(
          slotIdx, startDelayMs > 0 ? -startDelayMs : 0, ttlMs,
          NATIVE_LAUNCH_OUT.x, NATIVE_LAUNCH_OUT.y,
          NATIVE_LAUNCH_OUT.vx, NATIVE_LAUNCH_OUT.vy,
          spec.gravity, spec.drag ?? 0.94, size,
          NATIVE_LAUNCH_OUT.rotation, (rng() * 2 - 1) * (spec.spinSpeed ?? 7.5),
          rng() * Math.PI * 2, bounces, rest,
          shapeProf.aspectX, shapeProf.aspectY, shapeProf.rotOffsetRad,
        );
      }
    }

    if (spawned.length > 0) {
      const nextVisuals = { colors: nextColors, radii: nextRadii };
      chipVisualsRef.current = nextVisuals;
      setChipVisuals(nextVisuals);
      setHasLiveParticles(true);
      poolAlive.value = 1;
      poolBuf.modify(arr => {
        'worklet';
        const stridePlusSlot = NATIVE_STRIDE + 1;
        for (let p = 0; p < spawned.length; p += stridePlusSlot) {
          const base = spawned[p] * NATIVE_STRIDE;
          arr[base] = spawned[p + 1];
          arr[base + 1] = spawned[p + 2];
          arr[base + 2] = spawned[p + 3];
          arr[base + 3] = spawned[p + 4];
          arr[base + 4] = spawned[p + 5];
          arr[base + 5] = spawned[p + 6];
          arr[base + 6] = spawned[p + 7];
          arr[base + 7] = spawned[p + 8];
          arr[base + 8] = spawned[p + 9];
          arr[base + 9] = spawned[p + 10];
          arr[base + 10] = spawned[p + 11];
          arr[base + 11] = spawned[p + 12];
          arr[base + 12] = spawned[p + 13];
          arr[base + 13] = spawned[p + 14];
          arr[base + 14] = spawned[p + 15];
          arr[base + 15] = spawned[p + 16];
          arr[base + 16] = spawned[p + 17];
        }
        return arr;
      });
      const now = Date.now();
      const nextDeadline = computeNextSleepDeadlineMs(sleepUntilRef.current, now, maxLifeMs, effectiveCanvasSlow());
      sleepUntilRef.current = nextDeadline;
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
      const scheduleSleep = (delayMs: number) => {
        sleepTimerRef.current = setTimeout(() => {
          const rem = sleepUntilRef.current - Date.now();
          if (rem > 20) {
            scheduleSleep(rem);
            return;
          }
          // Under bullet-time or slow-mo, live particles may still be ticking — re-check rather than freezing mid-air
          if (poolAlive.value > 0 && effectiveCanvasSlow() > 1.05) {
            sleepUntilRef.current = Date.now() + 240;
            scheduleSleep(240);
            return;
          }
          sleepUntilRef.current = 0;
          setHasLiveParticles(false);
          sleepTimerRef.current = null;
        }, Math.max(40, delayMs));
      };
      scheduleSleep(nextDeadline - now);
    }
  }, [bursts, canRun, edgeBounce, poolAlive, poolBuf]);

  useEffect(() => () => {
    if (sleepTimerRef.current) { clearTimeout(sleepTimerRef.current); sleepTimerRef.current = null; }
  }, []);

  const shouldTick = canRun && hasLiveParticles;

  const impactBursts = useMemo(() => {
    const out: { id: string; target: Point; delayMs: number }[] = [];
    const recent = bursts.slice(-MAX_NATIVE_BURSTS);
    for (let i = 0; i < recent.length; i++) {
      const b = recent[i];
      if (!b.homingTargetPoint || b.slotRects.length === 0) continue;
      const totalDelayMs = Math.max(0, b.delayMs) + Math.max(0, b.explosionDelayMs ?? 0);
      out.push({
        id: b.id,
        target: {
          x: Math.max(IMPACT_BOX_HALF, Math.min(width - IMPACT_BOX_HALF, b.homingTargetPoint.x)),
          y: Math.max(IMPACT_BOX_HALF, Math.min(height - IMPACT_BOX_HALF, b.homingTargetPoint.y)),
        },
        delayMs: totalDelayMs + HOMING_FLIGHT_MIN_MS,
      });
    }
    return out;
  }, [bursts, width, height]);

  if (!canRun) return null;

  return (
    <View testID="dopamine-max-canvas" pointerEvents="none" style={[styles.overlay, { width, height }]}>
      {shouldTick && (
        <NativeParticleLoop
          active={shouldTick}
          poolBuf={poolBuf}
          poolAlive={poolAlive}
          viewW={viewW}
          viewH={viewH}
          clockSlowSV={clockSlowSV}
          btTargetSV={btTargetSV}
          btRampDurSV={btRampDurSV}
          btRampElapsedSV={btRampElapsedSV}
          btReleaseSV={btReleaseSV}
        />
      )}
      {POOL_INDICES.map(idx => (
        <NativePaperChip
          key={idx}
          index={idx}
          poolBuf={poolBuf}
          fillColor={chipVisuals.colors[idx]}
          borderRadius={chipVisuals.radii[idx]}
        />
      ))}
      {impactBursts.map(ib => (
        <NativeEnemyImpactLayer key={`imp-${ib.id}`} target={ib.target} delayMs={ib.delayMs} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0 },
  localLayer: { position: 'absolute' },
  paperChip: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: PAPER_CREAM,
    shadowColor: PAPER_INK,
    shadowOffset: { width: 1.5, height: 2 },
    shadowOpacity: 0.34,
    shadowRadius: 0,
  },
});

export default DopamineCanvas;
