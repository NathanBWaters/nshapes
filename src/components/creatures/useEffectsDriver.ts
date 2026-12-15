import { useEffect, useRef, useState } from 'react';
import { EasingFunction, SharedValue, cancelAnimation, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { ACCESSIBLE, EASE, MS, OVERLAP, STAYS } from '@/utils/motion';
import { advancePhase, expApproach, sampleBurstArcX, sampleBurstArcY } from '@/utils/proceduralMotion';

export interface BurstArcSpec { spreadX: number; bowX: number; liftY: number; gravityY: number; spinDeg: number }

export const BURST_ARC_PRESETS: readonly [BurstArcSpec, BurstArcSpec, BurstArcSpec, BurstArcSpec, BurstArcSpec] = [
  { spreadX: -22, bowX: -4, liftY: 18, gravityY: 8, spinDeg: -26 },
  { spreadX: -11, bowX: -2, liftY: 25, gravityY: 6, spinDeg: -14 },
  { spreadX: 2, bowX: 3, liftY: 29, gravityY: 5, spinDeg: 9 },
  { spreadX: 13, bowX: 2, liftY: 23, gravityY: 7, spinDeg: 18 },
  { spreadX: 24, bowX: 4, liftY: 16, gravityY: 9, spinDeg: 29 },
] as const;

export function sampleBurstParticle(progress: number, spec: BurstArcSpec) {
  'worklet';
  const t = Math.max(0, Math.min(1, progress));
  const opacity = t <= 0.001 ? 0 : t < 0.14 ? t / 0.14 : t > 0.72 ? (1 - t) / 0.28 : 1;
  const scale = t < 0.18 ? 0.45 + (t / 0.18) * 0.72 : 1.17 - ((t - 0.18) / 0.82) * 0.42;
  return {
    tx: sampleBurstArcX(t, spec.spreadX, spec.bowX),
    ty: sampleBurstArcY(t, spec.liftY, spec.gravityY),
    rotDeg: spec.spinDeg * t, opacity, scale,
  };
}

/** Mount-until-exited latch for reduced-motion/still reaction bursts (`ACCESSIBLE.fadeMs`, zero POP-OUT). */
export function useReducedBurstLatch<T extends string>(
  activeReaction: T | null, reactionId: number, isStillMode: boolean, appActive: boolean, exitPaddingMs = 0
): { renderedReaction: T | null; reducedOpacity: SharedValue<number> } {
  const [renderedReaction, setRenderedReaction] = useState<T | null>(activeReaction);
  const renderedRef = useRef<T | null>(activeReaction);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reducedOpacity = useSharedValue(activeReaction ? 1 : 0);

  if (appActive && activeReaction && renderedReaction !== activeReaction) {
    renderedRef.current = activeReaction;
    setRenderedReaction(activeReaction);
  }

  useEffect(() => {
    const clearExit = () => { if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; } };
    clearExit();
    if (!appActive) {
      cancelAnimation(reducedOpacity);
      reducedOpacity.value = 0;
      renderedRef.current = null;
      setRenderedReaction(null);
      return;
    }
    if (activeReaction) {
      renderedRef.current = activeReaction;
      setRenderedReaction(activeReaction);
      if (isStillMode) {
        reducedOpacity.value = 0;
        reducedOpacity.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
      } else { cancelAnimation(reducedOpacity); reducedOpacity.value = 1; }
      return;
    }
    if (isStillMode && renderedRef.current) {
      reducedOpacity.value = withTiming(0, { duration: ACCESSIBLE.fadeMs, easing: EASE.exitSoft, ...STAYS });
      exitTimerRef.current = setTimeout(() => { exitTimerRef.current = null; renderedRef.current = null; setRenderedReaction(null); }, ACCESSIBLE.fadeMs + exitPaddingMs);
    } else {
      renderedRef.current = null;
      setRenderedReaction(null);
      reducedOpacity.value = 0;
    }
    return clearExit;
  }, [appActive, activeReaction, reactionId, isStillMode, exitPaddingMs, reducedOpacity]);

  useEffect(() => () => {
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    cancelAnimation(reducedOpacity);
  }, [reducedOpacity]);

  return { renderedReaction, reducedOpacity };
}

export type ParticleProgressTuple = readonly [
  SharedValue<number>, SharedValue<number>, SharedValue<number>, SharedValue<number>, SharedValue<number>,
];

interface EffectsDriverOptions {
  animate: boolean; initialAmbientHz: number; ambientHz: number;
  presenceTargets: readonly [number, number, number]; fadeMs: number;
  activeReaction: string | null; reactionId: number; burstMs: number; staticBurstProgress: number;
  stillBurst?: boolean; burstEasing?: EasingFunction; rehitFrom?: number; restartKey?: unknown;
  particleStaggerMs?: number; particleStartOffsetMs?: number;
}

export function useEffectsDriver({
  animate, initialAmbientHz, ambientHz, presenceTargets, fadeMs, activeReaction, reactionId,
  burstMs, staticBurstProgress, stillBurst = false, burstEasing, rehitFrom, restartKey,
  particleStaggerMs = OVERLAP.primaryMs, particleStartOffsetMs = 0,
}: EffectsDriverOptions) {
  const lastBurstRef = useRef<string | null>(null);
  const burstProgress = useSharedValue(0);
  const p0 = useSharedValue(0), p1 = useSharedValue(0), p2 = useSharedValue(0), p3 = useSharedValue(0), p4 = useSharedValue(0);
  const ambientPhase = useSharedValue(0), ambientFreqHz = useSharedValue(initialAmbientHz);
  const [targetA, targetB, targetC] = presenceTargets;
  const presenceA = useSharedValue(targetA), presenceB = useSharedValue(targetB), presenceC = useSharedValue(targetC);

  const hasTarget = targetA > 0 || targetB > 0 || targetC > 0;
  const [fadingOut, setFadingOut] = useState(false);
  const prevHasTargetRef = useRef(hasTarget);

  useEffect(() => {
    const prev = prevHasTargetRef.current;
    prevHasTargetRef.current = hasTarget;
    if (!animate || hasTarget) { setFadingOut(false); return; }
    if (prev) {
      setFadingOut(true);
      const timer = setTimeout(() => setFadingOut(false), fadeMs + 40);
      return () => clearTimeout(timer);
    }
  }, [animate, hasTarget, fadeMs]);

  useGuardedFrameCallback((frameInfo) => {
    'worklet';
    const dtMs = frameInfo.timeSincePreviousFrame;
    if (dtMs === null || dtMs <= 0) return;
    const dt = Math.min(dtMs / 1000, 0.11);
    ambientFreqHz.value = expApproach(ambientFreqHz.value, ambientHz, 8, dt);
    ambientPhase.value = advancePhase(ambientPhase.value, ambientFreqHz.value, dt);
  }, animate && (hasTarget || fadingOut), 'useEffectsDriver', 12);

  useEffect(() => {
    const cfg = { duration: fadeMs, easing: EASE.drift };
    presenceA.value = animate ? withTiming(targetA, cfg) : targetA;
    presenceB.value = animate ? withTiming(targetB, cfg) : targetB;
    presenceC.value = animate ? withTiming(targetC, cfg) : targetC;
  }, [animate, targetA, targetB, targetC, fadeMs, presenceA, presenceB, presenceC]);

  useEffect(() => {
    const previous = lastBurstRef.current;
    lastBurstRef.current = activeReaction;
    const particles = [p0, p1, p2, p3, p4] as const;

    if (!activeReaction || !animate || stillBurst) {
      cancelAnimation(burstProgress);
      burstProgress.value = activeReaction ? staticBurstProgress : 0;
      particles.forEach((p, i) => {
        cancelAnimation(p);
        p.value = activeReaction ? Math.max(0, Math.min(1, staticBurstProgress - i * 0.08)) : 0;
      });
      return;
    }

    const now = burstProgress.value;
    const rehit = rehitFrom !== undefined && previous === activeReaction && now > rehitFrom && now < 1;
    const effectiveDuration = rehit ? Math.round(burstMs * (1 - rehitFrom)) : burstMs;
    const easing = burstEasing ?? EASE.ui;
    burstProgress.value = rehit ? rehitFrom : 0;
    burstProgress.value = withTiming(1, { duration: effectiveDuration, easing });

    const leadMs = rehit ? 0 : Math.max(0, Math.min(effectiveDuration - MS.feedback, particleStartOffsetMs));
    const availableSpan = Math.max(MS.feedback, effectiveDuration - leadMs);
    const stepMs = Math.min(Math.max(0, particleStaggerMs), Math.floor((availableSpan * 0.45) / (particles.length - 1)));
    particles.forEach((p, i) => {
      const delayMs = leadMs + i * stepMs;
      p.value = rehit ? rehitFrom : 0;
      const anim = withTiming(1, { duration: Math.max(MS.feedback, availableSpan - i * stepMs), easing });
      p.value = delayMs > 0 ? withDelay(delayMs, anim) : anim;
    });
  }, [activeReaction, reactionId, animate, stillBurst, burstProgress, p0, p1, p2, p3, p4, burstMs, burstEasing, rehitFrom, staticBurstProgress, restartKey, particleStaggerMs, particleStartOffsetMs]);

  useEffect(() => () => {
    for (const sv of [burstProgress, p0, p1, p2, p3, p4, presenceA, presenceB, presenceC]) cancelAnimation(sv);
  }, [burstProgress, p0, p1, p2, p3, p4, presenceA, presenceB, presenceC]);

  return {
    burstProgress,
    particleProgresses: [p0, p1, p2, p3, p4] as ParticleProgressTuple,
    ambientPhase,
    presences: [presenceA, presenceB, presenceC] as readonly [SharedValue<number>, SharedValue<number>, SharedValue<number>],
  };
}
