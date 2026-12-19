import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  EASE,
  IMPACT_FX,
  MS,
  OVERLAP,
  nextDeterministicUnit,
  seedFromKey,
} from '@/utils/motion';
import { sampleBurstArcX, sampleBurstArcY } from '@/utils/proceduralMotion';
import { useAppActive } from './useAppActive';
import { useReducedMotion } from './useReducedMotion';

export type ParticleType = 'sparkle' | 'explosion';

export interface ParticleOrigin {
  x: number;
  y: number;
}

export interface Particle {
  id: string;
  originX: number;
  originY: number;
  spreadX: number;
  bowX: number;
  liftY: number;
  gravityY: number;
  startRotation: number;
  spinDeg: number;
  startScale: number;
  endScale: number;
  color: string;
  type: ParticleType;
  durationMs: number;
}

const PARTICLE_INK = '#2A2420';
const MAX_ACTIVE_PARTICLES = IMPACT_FX.maxParticlesPerBeat * 2;
const IS_JEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

const PARTICLE_COLORS: Record<ParticleType, readonly string[]> = {
  sparkle: ['#FFDE00', '#FFFDF7', '#FFE54C'],
  explosion: ['#FF9538', '#FF7169', '#FFDE00', '#383838'],
};

/**
 * Pure deterministic burst particle generator (`seedFromKey` + `nextDeterministicUnit`).
 * Zero `Math.random()` / `Date.now()` so motion captures (`--twice`) and replays match frame-for-frame.
 * Clamps every beat to `IMPACT_FX.maxParticlesPerBeat` (12).
 */
export function buildDeterministicParticles(
  count: number,
  origin: ParticleOrigin,
  type: ParticleType,
  burstSeq: number,
): Particle[] {
  const safeCount = Math.max(0, Math.min(IMPACT_FX.maxParticlesPerBeat, Math.floor(count)));
  if (safeCount === 0) return [];

  const colors = PARTICLE_COLORS[type];
  let seed = seedFromKey(`particles:${type}:${Math.round(origin.x)}:${Math.round(origin.y)}:${burstSeq}`);
  const nextUnit = (): number => {
    const step = nextDeterministicUnit(seed);
    seed = step.nextSeed;
    return step.value;
  };

  const out: Particle[] = [];
  for (let i = 0; i < safeCount; i++) {
    const color = colors[Math.floor(nextUnit() * colors.length) % colors.length];
    const baseAngle = ((i + 0.5) / safeCount) * Math.PI * 2;
    const angleJitter = (nextUnit() - 0.5) * 0.55;
    const angle = baseAngle + angleJitter;
    const speedUnit = nextUnit();
    const lifeUnit = nextUnit();
    const rotUnit = nextUnit();
    const spinUnit = nextUnit();
    const scaleUnit = nextUnit();
    const bowUnit = nextUnit();

    if (type === 'sparkle') {
      const horiz = 28 + speedUnit * 44;
      const spreadX = Math.cos(angle) * horiz;
      const bowX = (bowUnit - 0.5) * 18;
      const liftY = 36 + Math.abs(Math.sin(angle)) * 34 + speedUnit * 18;
      const gravityY = -12 - speedUnit * 16; // gentle upward float
      const startScale = 0.65 + scaleUnit * 0.45;
      out.push({
        id: `p-${burstSeq}-${i}`,
        originX: origin.x,
        originY: origin.y,
        spreadX,
        bowX,
        liftY,
        gravityY,
        startRotation: rotUnit * 360,
        spinDeg: (spinUnit - 0.5) * 240,
        startScale,
        endScale: startScale * 0.35,
        color,
        type,
        durationMs: Math.round(MS.panel + lifeUnit * MS.move),
      });
    } else {
      const horiz = 54 + speedUnit * 82;
      const spreadX = Math.cos(angle) * horiz;
      const bowX = (bowUnit - 0.5) * 22;
      const liftY = 38 + Math.max(0, -Math.sin(angle)) * 46 + speedUnit * 28;
      const gravityY = 72 + speedUnit * 64; // crisp parabolic drop
      const startScale = 0.85 + scaleUnit * 0.4;
      out.push({
        id: `p-${burstSeq}-${i}`,
        originX: origin.x,
        originY: origin.y,
        spreadX,
        bowX,
        liftY,
        gravityY,
        startRotation: rotUnit * 360,
        spinDeg: (spinUnit - 0.5) * 420,
        startScale,
        endScale: 0.15,
        color,
        type,
        durationMs: Math.round(IMPACT_FX.fireballMs + IMPACT_FX.dissipateMs + lifeUnit * MS.quick),
      });
    }
  }
  return out;
}

interface ParticleComponentProps {
  particle: Particle;
  onFinish: (id: string) => void;
}

function ParticleComponent({ particle, onFinish }: ParticleComponentProps) {
  const progress = useSharedValue(0);
  const opacity = useSharedValue(1);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    const handleDone = () => {
      onFinishRef.current(particle.id);
    };

    // Single normalized physics clock drives parabolic `sampleBurstArcX/Y` trajectories
    progress.value = withTiming(
      1,
      { duration: particle.durationMs, easing: EASE.linear },
      !IS_JEST
        ? (finished) => {
            'worklet';
            if (finished) runOnJS(handleDone)();
          }
        : undefined,
    );
    opacity.value = withTiming(0, { duration: particle.durationMs, easing: EASE.exitSoft });

    return () => {
      cancelAnimation(progress);
      cancelAnimation(opacity);
    };
  }, [opacity, particle.durationMs, particle.id, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const x = particle.originX + sampleBurstArcX(t, particle.spreadX, particle.bowX);
    const y = particle.originY + sampleBurstArcY(t, particle.liftY, particle.gravityY);
    const rot = particle.startRotation + particle.spinDeg * t;
    const sc = particle.startScale + (particle.endScale - particle.startScale) * t;
    return {
      position: 'absolute',
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${rot}deg` },
        { scale: sc },
      ],
      opacity: opacity.value,
    };
  });

  const shapeStyle =
    particle.type === 'sparkle'
      ? {
          width: 7,
          height: 7,
          borderRadius: 3.5,
          backgroundColor: particle.color,
          borderWidth: 1,
          borderColor: PARTICLE_INK,
        }
      : {
          width: 11,
          height: 11,
          borderRadius: 5.5,
          backgroundColor: particle.color,
          borderWidth: 1.25,
          borderColor: PARTICLE_INK,
        };

  return <Animated.View style={[animatedStyle, shapeStyle]} />;
}

function ParticlesLayer({
  subscribe,
  getSnapshot,
  onFinish,
}: {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => Particle[];
  onFinish: (id: string) => void;
}) {
  const particles = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {particles.map((particle) => (
        <ParticleComponent key={particle.id} particle={particle} onFinish={onFinish} />
      ))}
    </View>
  );
}

export function useParticles() {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const storeRef = useRef<{ particles: Particle[]; listeners: Set<() => void> }>({
    particles: [],
    listeners: new Set(),
  });
  const burstSeqRef = useRef(0);
  const cleanupTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const emit = useCallback(() => {
    storeRef.current.listeners.forEach((listener) => listener());
  }, []);

  const subscribe = useCallback((listener: () => void) => {
    storeRef.current.listeners.add(listener);
    return () => {
      storeRef.current.listeners.delete(listener);
    };
  }, []);

  const getSnapshot = useCallback(() => storeRef.current.particles, []);

  const removeParticle = useCallback(
    (id: string) => {
      const timer = cleanupTimersRef.current.get(id);
      if (timer !== undefined) {
        clearTimeout(timer);
        cleanupTimersRef.current.delete(id);
      }
      const prev = storeRef.current.particles;
      const next = prev.filter((p) => p.id !== id);
      if (next.length !== prev.length) {
        storeRef.current.particles = next;
        emit();
      }
    },
    [emit],
  );

  const clearAll = useCallback(() => {
    cleanupTimersRef.current.forEach(clearTimeout);
    cleanupTimersRef.current.clear();
    if (storeRef.current.particles.length > 0) {
      storeRef.current.particles = [];
      emit();
    }
  }, [emit]);

  useEffect(() => {
    if (!appActive || reducedMotion) {
      clearAll();
    }
  }, [appActive, reducedMotion, clearAll]);

  useEffect(() => () => {
    cleanupTimersRef.current.forEach(clearTimeout);
    cleanupTimersRef.current.clear();
  }, []);

  const spawnParticles = useCallback(
    (count: number, origin: ParticleOrigin, type: ParticleType) => {
      if (reducedMotion || !appActive) return;
      burstSeqRef.current += 1;
      const newParticles = buildDeterministicParticles(count, origin, type, burstSeqRef.current);
      if (newParticles.length === 0) return;

      const combined = [...storeRef.current.particles, ...newParticles];
      const overflow = combined.length - MAX_ACTIVE_PARTICLES;
      if (overflow > 0) {
        for (let i = 0; i < overflow; i++) {
          const evicted = combined[i];
          const timer = cleanupTimersRef.current.get(evicted.id);
          if (timer !== undefined) {
            clearTimeout(timer);
            cleanupTimersRef.current.delete(evicted.id);
          }
        }
        storeRef.current.particles = combined.slice(overflow);
      } else {
        storeRef.current.particles = combined;
      }
      emit();

      // Safety fallback cleanup in case an animation callback is dropped (e.g. backgrounding/Jest)
      newParticles.forEach((particle) => {
        const timer = setTimeout(() => {
          cleanupTimersRef.current.delete(particle.id);
          removeParticle(particle.id);
        }, particle.durationMs + OVERLAP.secondaryMs);
        cleanupTimersRef.current.set(particle.id, timer);
      });
    },
    [reducedMotion, appActive, emit, removeParticle],
  );

  // Stable component identity: never remounts active ParticleComponents when particles spawn or expire
  const ParticlesComponent = useCallback(
    () => (
      <ParticlesLayer
        subscribe={subscribe}
        getSnapshot={getSnapshot}
        onFinish={removeParticle}
      />
    ),
    [subscribe, getSnapshot, removeParticle],
  );

  return {
    spawnParticles,
    Particles: ParticlesComponent,
  };
}
