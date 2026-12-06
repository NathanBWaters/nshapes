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
import React, { useEffect, useRef } from 'react';
import { useAppActive } from '@/hooks/useAppActive';
import { fxClock } from '../clock';
import { DopamineParticleEngine } from './particleEngine';
import type { DopamineCanvasProps } from './types';

export type { DopamineCanvasProps };

const MAX_TRACKED_BURST_IDS = 400;

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

export const DopamineCanvas: React.FC<DopamineCanvasProps> = ({
  bursts,
  width,
  height,
  active,
  reduced,
}) => {
  const appActive = useAppActive();
  const canRun = active && appActive && !reduced && width > 0 && height > 0;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<DopamineParticleEngine | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const rafIdRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const dimsRef = useRef<{ width: number; height: number; dpr: number }>({
    width,
    height,
    dpr: 1,
  });
  const canRunRef = useRef<boolean>(canRun);

  // Sync backing canvas pixel size & live refs whenever geometry or active state changes
  useEffect(() => {
    canRunRef.current = canRun;
    const dpr =
      typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
        ? Math.min(2, Math.max(1, window.devicePixelRatio))
        : 1;
    dimsRef.current = { width, height, dpr };

    const canvas = canvasRef.current;
    if (canvas && width > 0 && height > 0) {
      const targetW = Math.max(1, Math.round(width * dpr));
      const targetH = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== targetW) canvas.width = targetW;
      if (canvas.height !== targetH) canvas.height = targetH;
    }

    if (!canRun) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      lastTsRef.current = null;
      engineRef.current?.clear();
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);
        }
      }
    }
  }, [canRun, width, height]);

  // Enqueue newly arrived bursts and wake the dormant rAF loop on demand
  useEffect(() => {
    if (!canRun || bursts.length === 0) return;

    let engine = engineRef.current;
    if (!engine) {
      engine = new DopamineParticleEngine();
      engineRef.current = engine;
    }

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

    // Bound tracked ID memory across marathon runs
    if (seen.size > MAX_TRACKED_BURST_IDS) {
      const keep = new Set<string>();
      for (let i = 0; i < bursts.length; i++) {
        keep.add(bursts[i].id);
      }
      seenIdsRef.current = keep;
    }

    if (!enqueuedAny && engine.isIdle()) return;

    const renderFrame = (): void => {
      const canvas = canvasRef.current;
      const eng = engineRef.current;
      if (!canvas || !eng) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { width: w, height: h, dpr } = dimsRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      eng.render(ctx, w, h);
    };

    // Paint frame 0 immediately so captures/frames at t=0 show the impact flash
    renderFrame();

    if (engine.isIdle() || rafIdRef.current !== null) return;

    lastTsRef.current = nowMs();

    const tick = (): void => {
      rafIdRef.current = null;
      const eng = engineRef.current;
      if (!canRunRef.current || !eng) {
        lastTsRef.current = null;
        return;
      }

      const now = nowMs();
      const prev = lastTsRef.current ?? now;
      lastTsRef.current = now;
      const slow = Math.max(1, fxClock.slow);
      const dtMs = Math.min(50, Math.max(0, now - prev)) / slow;

      eng.step(dtMs);
      renderFrame();

      if (eng.isIdle()) {
        // Go completely dormant until the next burst arrives
        lastTsRef.current = null;
        return;
      }
      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [bursts, canRun]);

  // Guaranteed cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      lastTsRef.current = null;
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
};

export default DopamineCanvas;
