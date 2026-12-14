/**
 * Web GPU-Instanced (WebGL2) + HiDPI Sprite-Atlas Canvas2D host for NShapes "Dopamine Max".
 *
 * - Hardware GPU available (`failIfMajorPerformanceCaveat: true`): renders all particles,
 *   world-space sepia shadows, and velocity streaks in 2–4 WebGL2 instanced draw calls while
 *   keeping a dormant-when-empty 2D canvas for low-count board signatures & tethers.
 * - Software/headless fallback: renders everything on Canvas2D using pre-baked HiDPI sprite
 *   stamps (1–2 `drawImage` blits/particle, zero per-frame vector path tessellation).
 * - On-demand dormant rAF loop gated by `useAppActive()` with `cancelAnimationFrame` cleanup.
 */
import React, { memo, useEffect, useRef } from 'react';
import { useAppActive } from '@/hooks/useAppActive';
import { effectiveCanvasSlow } from '../clock';
import { DopamineParticleEngine } from './particleEngine';
import { getCanvas2DSpriteCache } from './spriteAtlas';
import type { DopamineCanvasProps } from './types';
import { WebGLPaperRenderer } from './webglRenderer';

export type { DopamineCanvasProps };

export type VfxRenderBackend = 'webgl2' | 'canvas2d-atlas' | 'canvas2d-vector';

export interface WindowVfxMetrics {
  liveParticles: number;
  peakParticles: number;
  collisions: number;
  bounces: number;
  backend: VfxRenderBackend;
}

const SHARED_VFX_METRICS: WindowVfxMetrics = {
  liveParticles: 0,
  peakParticles: 0,
  collisions: 0,
  bounces: 0,
  backend: 'canvas2d-vector',
};

const publishMetrics = (engine: DopamineParticleEngine, backend: VfxRenderBackend): void => {
  const m = engine.getPerfMetrics();
  SHARED_VFX_METRICS.liveParticles = m.liveParticles;
  SHARED_VFX_METRICS.peakParticles = m.peakParticles;
  SHARED_VFX_METRICS.collisions = m.collisions;
  SHARED_VFX_METRICS.bounces = m.bounces;
  SHARED_VFX_METRICS.backend = backend;
  if (typeof window !== 'undefined') {
    (window as unknown as { __NSHAPES_VFX_METRICS__?: WindowVfxMetrics }).__NSHAPES_VFX_METRICS__ = SHARED_VFX_METRICS;
  }
};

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

  const canvas2dRef = useRef<HTMLCanvasElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctx2dRef = useRef<CanvasRenderingContext2D | null>(null);
  const glRendererRef = useRef<WebGLPaperRenderer | null>(null);
  const glFailedRef = useRef(false);
  const backendRef = useRef<VfxRenderBackend>('canvas2d-vector');
  const overlay2dDirtyRef = useRef(false);
  const glDirtyRef = useRef(false);

  const engineRef = useRef<DopamineParticleEngine | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const seenAllyIdsRef = useRef<Set<string>>(new Set());
  const rafIdRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const dimsRef = useRef({ width, height, dpr: 1, pixelW: 1, pixelH: 1 });
  const canRunRef = useRef(canRun);

  const stopRaf = () => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    lastTsRef.current = null;
  };

  /** Initialize 2D + optional hardware WebGL2 surfaces outside the rAF loop. */
  const initSurfaces = (w: number, h: number, dpr: number) => {
    const glCanvas = glCanvasRef.current;
    if (glCanvas && w > 0 && h > 0 && !glFailedRef.current) {
      const glPixelW = Math.max(1, Math.round(w * dpr));
      const glPixelH = Math.max(1, Math.round(h * dpr));
      if (glCanvas.width !== glPixelW) glCanvas.width = glPixelW;
      if (glCanvas.height !== glPixelH) glCanvas.height = glPixelH;
      if (!glRendererRef.current || glRendererRef.current.isContextLost()) {
        glRendererRef.current?.dispose();
        const nextGl = WebGLPaperRenderer.createForCanvas(glCanvas);
        if (nextGl) {
          glRendererRef.current = nextGl;
          backendRef.current = 'webgl2';
        } else {
          glRendererRef.current = null;
          glFailedRef.current = true;
          backendRef.current = getCanvas2DSpriteCache() ? 'canvas2d-atlas' : 'canvas2d-vector';
        }
      } else {
        backendRef.current = 'webgl2';
      }
    } else {
      backendRef.current = glRendererRef.current && !glRendererRef.current.isContextLost()
        ? 'webgl2'
        : getCanvas2DSpriteCache() ? 'canvas2d-atlas' : 'canvas2d-vector';
    }

    // Hardware WebGL2 renders at HiDPI + full 1,600-particle mega swarm;
    // Software Canvas2D fallback uses dpr=1 + 480-particle cap (15× lighter software rasterization -> 60 FPS on no-GPU old phones!)
    const isGl = backendRef.current === 'webgl2';
    const effDpr = isGl ? dpr : 1;
    const pixelW = Math.max(1, Math.round(w * effDpr));
    const pixelH = Math.max(1, Math.round(h * effDpr));
    dimsRef.current = { width: w, height: h, dpr: effDpr, pixelW, pixelH };

    const c2d = canvas2dRef.current;
    if (c2d && w > 0 && h > 0) {
      if (c2d.width !== pixelW) c2d.width = pixelW;
      if (c2d.height !== pixelH) c2d.height = pixelH;
      if (!ctx2dRef.current || ctx2dRef.current.canvas !== c2d) {
        ctx2dRef.current = c2d.getContext('2d');
      }
    } else if (!c2d) {
      ctx2dRef.current = null;
    }

    if (engineRef.current) {
      engineRef.current.setSoftwareFallbackCap(isGl ? null : 480);
    }
  };

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;
    const onLost = (e: Event) => {
      e.preventDefault();
      glRendererRef.current?.dispose();
      glRendererRef.current = null;
      glFailedRef.current = true;
      backendRef.current = getCanvas2DSpriteCache() ? 'canvas2d-atlas' : 'canvas2d-vector';
      engineRef.current?.setSoftwareFallbackCap(480);
      initSurfaces(dimsRef.current.width, dimsRef.current.height, 1);
    };
    glCanvas.addEventListener('webglcontextlost', onLost, false);
    return () => { glCanvas.removeEventListener('webglcontextlost', onLost, false); };
  }, [active, reduced]);

  useEffect(() => {
    canRunRef.current = canRun;
    const dpr = resolveCanvasDpr(width);
    initSurfaces(width, height, dpr);

    if (engineRef.current) {
      engineRef.current.setViewport(width, height);
      engineRef.current.setEdgeBounce(edgeBounce);
    }

    if (!canRun) {
      stopRaf();
      engineRef.current?.clear();
      const ctx = ctx2dRef.current;
      if (ctx) {
        const effDpr = dimsRef.current.dpr;
        ctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
      }
      overlay2dDirtyRef.current = false;
      if (glRendererRef.current && !glRendererRef.current.isContextLost()) {
        glRendererRef.current.clear(dimsRef.current.pixelW, dimsRef.current.pixelH);
      }
      glDirtyRef.current = false;
      if (engineRef.current) publishMetrics(engineRef.current, backendRef.current);
    }
  }, [canRun, width, height, edgeBounce]);

  useEffect(() => {
    if (!canRun || (bursts.length === 0 && allyVolleys.length === 0)) return;
    const engine = engineRef.current ?? (engineRef.current = new DopamineParticleEngine());
    const d = dimsRef.current;
    initSurfaces(d.width, d.height, resolveCanvasDpr(d.width));
    engine.setViewport(d.width, d.height);
    engine.setEdgeBounce(edgeBounce);
    engine.setSoftwareFallbackCap(backendRef.current === 'webgl2' ? null : 480);

    const addedBursts = enqueueUnseen(bursts, seenIdsRef, b => engine.enqueue(b));
    const addedAllies = enqueueUnseen(allyVolleys, seenAllyIdsRef, v => engine.enqueueAllyVolley(v));
    if (!addedBursts && !addedAllies && engine.isIdle()) return;

    publishMetrics(engine, backendRef.current);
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

      const { width: w, height: h, dpr, pixelW, pixelH } = dimsRef.current;
      const glr = glRendererRef.current;
      const ctx2d = ctx2dRef.current;

      if (glr && !glr.isContextLost()) {
        // Fast Path #1: Hardware WebGL2 instanced quads for all particles/shadows/streaks
        eng.renderWebGL(glr, w, h, pixelW, pixelH);
        glDirtyRef.current = glr.particleCount > 0 || glr.streakCount > 0;

        // Low-count 2D canvas ONLY draws/clears when vector signatures/tethers/trails exist
        if (ctx2d) {
          const has2d = eng.hasOverlay2DVisuals();
          if (has2d) {
            ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
            eng.renderOverlay2D(ctx2d, w, h);
            overlay2dDirtyRef.current = true;
          } else if (overlay2dDirtyRef.current) {
            ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx2d.clearRect(0, 0, w, h);
            overlay2dDirtyRef.current = false;
          }
        }
      } else if (ctx2d) {
        // Fast Path #2: Pre-baked HiDPI Canvas2D Sprite-Stamp Cache fallback
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        eng.render(ctx2d, w, h);
        overlay2dDirtyRef.current = !eng.isIdle();
      }

      publishMetrics(eng, backendRef.current);

      if (eng.isIdle()) {
        lastTsRef.current = null;
        if (glDirtyRef.current && glr && !glr.isContextLost()) {
          glr.clear(pixelW, pixelH);
          glDirtyRef.current = false;
        }
        return;
      }
      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [bursts, allyVolleys, canRun, edgeBounce]);

  useEffect(() => () => {
    stopRaf();
    ctx2dRef.current = null;
    glRendererRef.current?.dispose();
    glRendererRef.current = null;
    engineRef.current?.clear();
  }, []);

  if (!active || reduced) return null;

  const wCss = Math.max(0, width);
  const hCss = Math.max(0, height);
  const layerStyle: React.CSSProperties = {
    position: 'absolute',
    top: 0,
    left: 0,
    width: wCss,
    height: hCss,
    pointerEvents: 'none',
  };

  return (
    <div data-testid="dopamine-max-canvas" style={layerStyle}>
      <canvas ref={canvas2dRef} style={layerStyle} />
      <canvas ref={glCanvasRef} style={layerStyle} />
    </div>
  );
});

export default DopamineCanvas;
