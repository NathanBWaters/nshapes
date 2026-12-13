/**
 * Web Canvas2D host for NShapes' "Dopamine Max" 2D VFX engine.
 * On-demand dormant rAF loop gated by `useAppActive()` with `cancelAnimationFrame` cleanup.
 */
import React, { memo, useEffect, useRef } from 'react';
import { useAppActive } from '@/hooks/useAppActive';
import { effectiveCanvasSlow } from '../clock';
import { DopamineParticleEngine } from './particleEngine';
import type { DopamineCanvasProps } from './types';

export type { DopamineCanvasProps };

export const scaleCanvasFrameDtMs = (elapsedRealMs: number, clockSlow: number): number => {
  const slow = Number.isFinite(clockSlow) && clockSlow > 0 ? Math.max(0.1, Math.min(20, clockSlow)) : 1;
  const clampedReal = Math.min(50, Math.max(0, Number.isFinite(elapsedRealMs) ? elapsedRealMs : 0));
  return clampedReal / slow;
};

const MAX_ENGINE_SUBSTEP_MS = 25;
const MAX_TRACKED_BURST_IDS = 400;

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

const resolveCanvasDpr = (width: number): number => {
  if (typeof window === 'undefined' || typeof window.devicePixelRatio !== 'number') return 1;
  const isMobile = width <= 520 || (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
  return Math.min(isMobile ? 1.5 : 2, Math.max(1, window.devicePixelRatio));
};

const enqueueUnseen = <T extends { id: string }>(
  items: readonly T[],
  seenRef: React.MutableRefObject<Set<string>>,
  onNew: (item: T) => void,
): boolean => {
  const seen = seenRef.current;
  let added = false;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!seen.has(item.id)) { seen.add(item.id); onNew(item); added = true; }
  }
  if (seen.size > MAX_TRACKED_BURST_IDS) {
    seenRef.current = new Set(items.map(it => it.id));
  }
  return added;
};

export const DopamineCanvas: React.FC<DopamineCanvasProps> = memo(function DopamineCanvas({
  bursts, allyVolleys = [], width, height, active, reduced, edgeBounce = false,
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
  const dimsRef = useRef({ width, height, dpr: 1 });
  const canRunRef = useRef(canRun);

  const stopRaf = () => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    lastTsRef.current = null;
  };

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
      if (!ctxRef.current || ctxRef.current.canvas !== canvas) ctxRef.current = canvas.getContext('2d');
    } else if (!canvas) {
      ctxRef.current = null;
    }

    if (!canRun) {
      stopRaf();
      engineRef.current?.clear();
      const ctx = ctxRef.current;
      if (ctx) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, width, height); }
    }
  }, [canRun, width, height, edgeBounce]);

  useEffect(() => {
    if (!canRun || (bursts.length === 0 && allyVolleys.length === 0)) return;
    const engine = engineRef.current ?? (engineRef.current = new DopamineParticleEngine());
    engine.setViewport(dimsRef.current.width, dimsRef.current.height);
    engine.setEdgeBounce(edgeBounce);

    const addedBursts = enqueueUnseen(bursts, seenIdsRef, b => engine.enqueue(b));
    const addedAllies = enqueueUnseen(allyVolleys, seenAllyIdsRef, v => engine.enqueueAllyVolley(v));
    if (!addedBursts && !addedAllies && engine.isIdle()) return;

    const initCanvas = canvasRef.current;
    if (initCanvas && (!ctxRef.current || ctxRef.current.canvas !== initCanvas)) {
      ctxRef.current = initCanvas.getContext('2d');
    }
    if (engine.isIdle() || rafIdRef.current !== null) return;

    lastTsRef.current = null;
    const tick = (): void => {
      rafIdRef.current = null;
      const eng = engineRef.current;
      if (!canRunRef.current || !eng) { lastTsRef.current = null; return; }

      const now = nowMs();
      const prev = lastTsRef.current;
      lastTsRef.current = now;
      if (prev !== null) {
        let remDtMs = scaleCanvasFrameDtMs(now - prev, effectiveCanvasSlow());
        while (remDtMs > 0) {
          const stepDt = Math.min(MAX_ENGINE_SUBSTEP_MS, remDtMs);
          eng.step(stepDt);
          remDtMs -= stepDt;
        }
      }
      const ctx = ctxRef.current;
      if (ctx) {
        const { width: w, height: h, dpr } = dimsRef.current;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        eng.render(ctx, w, h);
      }
      if (eng.isIdle()) { lastTsRef.current = null; return; }
      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [bursts, allyVolleys, canRun, edgeBounce]);

  useEffect(() => () => {
    stopRaf();
    ctxRef.current = null;
    engineRef.current?.clear();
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
