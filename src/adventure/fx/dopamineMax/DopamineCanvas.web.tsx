/**
 * Web Canvas2D host for NShapes' "Dopamine Max" 2D VFX engine.
 *
 * Battery & motion-capture guarantees:
 * - On-demand dormant rAF loop: never ticks when `engine.isIdle()` is true; clears
 *   the canvas and sleeps at 0% CPU until a new burst arrives (including queued
 *   `explosionDelayMs` Act-1→Act-2 handoffs and Act-3 homing arrival impact bursts).
 * - Foreground-gated exclusively via `useAppActive()` (never raw `visibilitychange`).
 * - Always pairs `requestAnimationFrame` with `cancelAnimationFrame` on idle,
 *   background, disable, and unmount.
 * - Scales `dtMs` by `fxClock.slow` and reads `performance.now()` so `/dev/fx`
 *   slow-mo and `motion:capture` virtual clocks step frame-exact.
 * - Zero React state updates per frame (100% ref-driven canvas rendering).
 */
import React, { memo, useEffect, useRef } from 'react';
import { useAppActive } from '@/hooks/useAppActive';
import { effectiveCanvasSlow } from '../clock';
import { DopamineParticleEngine } from './particleEngine';
import type { DopamineCanvasProps } from './types';

export type { DopamineCanvasProps };

/**
 * Scale an elapsed real-time frame delta by `fxClock.slow`:
 * - `slow > 1` slows time (`10` = `0.1×`, `2` = `0.5×`)
 * - `slow < 1` accelerates time (`0.5` = `2×`, `0.25` = `4×`)
 */
export const scaleCanvasFrameDtMs = (elapsedRealMs: number, clockSlow: number): number => {
  const slow = Number.isFinite(clockSlow) && clockSlow > 0 ? Math.max(0.1, Math.min(20, clockSlow)) : 1;
  const clampedReal = Math.min(50, Math.max(0, Number.isFinite(elapsedRealMs) ? elapsedRealMs : 0));
  return clampedReal / slow;
};

const MAX_ENGINE_SUBSTEP_MS = 25;

const MAX_TRACKED_BURST_IDS = 400;

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

const resolveCanvasDpr = (width: number): number => {
  if (typeof window === 'undefined' || typeof window.devicePixelRatio !== 'number') return 1;
  const raw = Math.max(1, window.devicePixelRatio);
  const isMobileViewport =
    width <= 520 ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
  return Math.min(isMobileViewport ? 1.5 : 2, raw);
};

export const DopamineCanvas: React.FC<DopamineCanvasProps> = memo(function DopamineCanvas({
  bursts,
  allyVolleys = [],
  width,
  height,
  active,
  reduced,
  edgeBounce = false,
}) {
  const appActive = useAppActive();
  const canRun = active && appActive && !reduced && width > 0 && height > 0;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const engineRef = useRef<DopamineParticleEngine | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const seenAllyIdsRef = useRef<Set<string>>(new Set());
  const rafIdRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const dimsRef = useRef<{ width: number; height: number; dpr: number }>({
    width,
    height,
    dpr: 1,
  });
  const canRunRef = useRef<boolean>(canRun);

  // Sync backing canvas pixel size & cached 2D context whenever geometry or active state changes
  useEffect(() => {
    canRunRef.current = canRun;
    const dpr = resolveCanvasDpr(width);
    dimsRef.current = { width, height, dpr };
    if (engineRef.current) {
      engineRef.current.setViewport(width, height);
      engineRef.current.setEdgeBounce(edgeBounce);
    }

    const canvas = canvasRef.current;
    if (canvas && width > 0 && height > 0) {
      const targetW = Math.max(1, Math.round(width * dpr));
      const targetH = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== targetW) canvas.width = targetW;
      if (canvas.height !== targetH) canvas.height = targetH;
      if (!ctxRef.current || ctxRef.current.canvas !== canvas) {
        ctxRef.current = canvas.getContext('2d');
      }
    } else if (!canvas) {
      ctxRef.current = null;
    }

    if (!canRun) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      lastTsRef.current = null;
      engineRef.current?.clear();
      const ctx = ctxRef.current;
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
      }
    }
  }, [canRun, width, height, edgeBounce]);

  // Enqueue newly arrived bursts & Co-Op stage ally volleys and wake the dormant rAF loop on demand
  useEffect(() => {
    if (!canRun || (bursts.length === 0 && allyVolleys.length === 0)) return;

    let engine = engineRef.current;
    if (!engine) {
      engine = new DopamineParticleEngine();
      engineRef.current = engine;
    }
    engine.setViewport(dimsRef.current.width, dimsRef.current.height);
    engine.setEdgeBounce(edgeBounce);

    const seen = seenIdsRef.current;
    let enqueuedAny = false;
    for (let i = 0; i < bursts.length; i++) {
      const burst = bursts[i];
      if (!seen.has(burst.id)) {
        seen.add(burst.id);
        engine.enqueue(burst);
        enqueuedAny = true;
      }
    }

    const seenAlly = seenAllyIdsRef.current;
    for (let i = 0; i < allyVolleys.length; i++) {
      const volley = allyVolleys[i];
      if (!seenAlly.has(volley.id)) {
        seenAlly.add(volley.id);
        engine.enqueueAllyVolley(volley);
        enqueuedAny = true;
      }
    }

    // Bound tracked ID memory across marathon runs
    if (seen.size > MAX_TRACKED_BURST_IDS) {
      const keep = new Set<string>();
      for (let i = 0; i < bursts.length; i++) {
        keep.add(bursts[i].id);
      }
      seenIdsRef.current = keep;
    }
    if (seenAlly.size > MAX_TRACKED_BURST_IDS) {
      const keep = new Set<string>();
      for (let i = 0; i < allyVolleys.length; i++) {
        keep.add(allyVolleys[i].id);
      }
      seenAllyIdsRef.current = keep;
    }

    if (!enqueuedAny && engine.isIdle()) return;

    const initCanvas = canvasRef.current;
    if (initCanvas && (!ctxRef.current || ctxRef.current.canvas !== initCanvas)) {
      ctxRef.current = initCanvas.getContext('2d');
    }

    const renderFrame = (): void => {
      const eng = engineRef.current;
      const ctx = ctxRef.current;
      if (!ctx || !eng) return;
      const { width: w, height: h, dpr } = dimsRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      eng.render(ctx, w, h);
    };

    if (engine.isIdle() || rafIdRef.current !== null) return;

    // Schedule frame-0 render on the very next vsync rAF (never block React commit with sync Canvas2D draw!)
    lastTsRef.current = null;

    const tick = (): void => {
      rafIdRef.current = null;
      const eng = engineRef.current;
      if (!canRunRef.current || !eng) {
        lastTsRef.current = null;
        return;
      }

      const now = nowMs();
      const prev = lastTsRef.current;
      lastTsRef.current = now;
      if (prev !== null) {
        let remDtMs = scaleCanvasFrameDtMs(now - prev, effectiveCanvasSlow());

        // Sub-step accelerated playback (2× / 4×) so physics & Act 1->2 / Act 3 arrival thresholds stay exact
        if (remDtMs <= MAX_ENGINE_SUBSTEP_MS) {
          eng.step(remDtMs);
        } else {
          while (remDtMs > 0) {
            const stepDt = Math.min(MAX_ENGINE_SUBSTEP_MS, remDtMs);
            eng.step(stepDt);
            remDtMs -= stepDt;
          }
        }
      }
      renderFrame();

      if (eng.isIdle()) {
        // Go completely dormant until the next burst arrives
        lastTsRef.current = null;
        return;
      }
      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [bursts, allyVolleys, canRun, edgeBounce]);

  // Guaranteed cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      lastTsRef.current = null;
      ctxRef.current = null;
      engineRef.current?.clear();
    };
  }, []);

  if (!active || reduced) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="dopamine-max-canvas"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: Math.max(0, width),
        height: Math.max(0, height),
        pointerEvents: 'none',
      }}
    />
  );
});

export default DopamineCanvas;
