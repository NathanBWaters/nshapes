/**
 * Web GPU-Instanced (WebGL2) + HiDPI Sprite-Atlas Canvas2D host for TrioEvo "Dopamine Max".
 *
 * - Hardware GPU available (`failIfMajorPerformanceCaveat: true`): renders all particles,
 *   world-space sepia shadows, and velocity streaks in 2–4 WebGL2 instanced draw calls while
 *   keeping a dormant-when-empty 2D canvas for low-count board signatures & tethers.
 * - Software/headless fallback: renders everything on Canvas2D using pre-baked HiDPI sprite
 *   stamps (1–2 `drawImage` blits/particle, zero per-frame vector path tessellation).
 * - On-demand dormant rAF loop gated by `useAppActive()` with `cancelAnimationFrame` cleanup.
 */
import React, { memo, useCallback, useEffect, useRef } from 'react';
import { useAppActive } from '@/hooks/useAppActive';
import { registerFrameLoop } from '@/utils/perfWatchdog';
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
    (window as unknown as { __TRIOEVO_VFX_METRICS__?: WindowVfxMetrics }).__TRIOEVO_VFX_METRICS__ = SHARED_VFX_METRICS;
  }
};

export const scaleCanvasFrameDtMs = (elapsedRealMs: number, clockSlow: number): number => {
  const slow = Number.isFinite(clockSlow) && clockSlow > 0 ? Math.max(0.1, Math.min(20, clockSlow)) : 1;
  const clampedReal = Math.min(50, Math.max(0, Number.isFinite(elapsedRealMs) ? elapsedRealMs : 0));
  return clampedReal / slow;
};

const MAX_ENGINE_SUBSTEP_MS = 25;
/** Cap active VFX bursts to 60fps so 120Hz ProMotion doesn't double GPU/Canvas2D work. */
const MIN_BURST_FRAME_MS = 15.5;
const MAX_TRACKED_BURST_IDS = 400;

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

const resolveCanvasDpr = (width: number): number => {
  if (typeof window === 'undefined' || typeof window.devicePixelRatio !== 'number') return 1;
  const isMobile =
    width <= 520 ||
    Math.min(window.innerWidth || width, window.innerHeight || 9999) <= 520 ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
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
  const canvas2dVisibleRef = useRef(false);
  const glCanvasVisibleRef = useRef(false);
  const unmountedRef = useRef(false);

  const engineRef = useRef<DopamineParticleEngine | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const seenAllyIdsRef = useRef<Set<string>>(new Set());
  const rafIdRef = useRef<number | null>(null);
  const unregRafRef = useRef<(() => void) | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const dimsRef = useRef({ width, height, dpr: 1, pixelW: 1, pixelH: 1 });
  const canRunRef = useRef(canRun);

  const setCanvas2dVisible = useCallback((visible: boolean) => {
    canvas2dVisibleRef.current = visible;
    const el = canvas2dRef.current;
    if (el) {
      const next = visible ? 'visible' : 'hidden';
      if (el.style.visibility !== next) el.style.visibility = next;
    }
  }, []);

  const setGlCanvasVisible = useCallback((visible: boolean) => {
    glCanvasVisibleRef.current = visible;
    const el = glCanvasRef.current;
    if (el) {
      const next = visible ? 'visible' : 'hidden';
      if (el.style.visibility !== next) el.style.visibility = next;
    }
  }, []);

  const setCanvas2dNode = useCallback((node: HTMLCanvasElement | null) => {
    if (canvas2dRef.current !== node) ctx2dRef.current = null;
    canvas2dRef.current = node;
    if (node) node.style.visibility = canvas2dVisibleRef.current ? 'visible' : 'hidden';
  }, []);

  const setGlCanvasNode = useCallback((node: HTMLCanvasElement | null) => {
    glCanvasRef.current = node;
    if (node) node.style.visibility = glCanvasVisibleRef.current ? 'visible' : 'hidden';
  }, []);

  const stopRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (unregRafRef.current) {
      unregRafRef.current();
      unregRafRef.current = null;
    }
    lastTsRef.current = null;
  }, []);

  /** Initialize 2D + optional hardware WebGL2 surfaces outside the rAF loop. */
  const initSurfaces = useCallback((w: number, h: number, dpr: number) => {
    const glCanvas = glCanvasRef.current;
    if (glCanvas && w > 0 && h > 0 && !glFailedRef.current) {
      const glPixelW = Math.max(1, Math.round(w * dpr));
      const glPixelH = Math.max(1, Math.round(h * dpr));
      if (glCanvas.width !== glPixelW) glCanvas.width = glPixelW;
      if (glCanvas.height !== glPixelH) glCanvas.height = glPixelH;
      if (!glRendererRef.current || glRendererRef.current.isContextLost()) {
        glRendererRef.current?.dispose(false);
        const nextGl = WebGLPaperRenderer.createForCanvas(glCanvas);
        if (nextGl) {
          glRendererRef.current = nextGl;
          backendRef.current = 'webgl2';
        } else {
          glRendererRef.current = null;
          glFailedRef.current = true;
          // Shrink unused GL canvas so fallback mode allocates zero full-screen WebGL backing store
          glCanvas.width = 1;
          glCanvas.height = 1;
          setGlCanvasVisible(false);
          backendRef.current = getCanvas2DSpriteCache() ? 'canvas2d-atlas' : 'canvas2d-vector';
        }
      } else {
        backendRef.current = 'webgl2';
      }
    } else {
      if (glCanvas && glFailedRef.current) {
        if (glCanvas.width !== 1) glCanvas.width = 1;
        if (glCanvas.height !== 1) glCanvas.height = 1;
        setGlCanvasVisible(false);
      }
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
  }, [setGlCanvasVisible]);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;
    const onLost = (e: Event) => {
      if (unmountedRef.current) return;
      e.preventDefault();
      glRendererRef.current?.dispose(false);
      glRendererRef.current = null;
      glFailedRef.current = true;
      glDirtyRef.current = false;
      setGlCanvasVisible(false);
      backendRef.current = getCanvas2DSpriteCache() ? 'canvas2d-atlas' : 'canvas2d-vector';
      engineRef.current?.setSoftwareFallbackCap(480);
      initSurfaces(dimsRef.current.width, dimsRef.current.height, 1);
      if (engineRef.current) publishMetrics(engineRef.current, backendRef.current);
    };
    const onRestored = () => {
      if (unmountedRef.current) return;
      glFailedRef.current = false;
      glRendererRef.current?.dispose(false);
      glRendererRef.current = null;
      const dpr = resolveCanvasDpr(dimsRef.current.width);
      initSurfaces(dimsRef.current.width, dimsRef.current.height, dpr);
      if (engineRef.current) {
        engineRef.current.setSoftwareFallbackCap(backendRef.current === 'webgl2' ? null : 480);
        publishMetrics(engineRef.current, backendRef.current);
      }
    };
    glCanvas.addEventListener('webglcontextlost', onLost, false);
    glCanvas.addEventListener('webglcontextrestored', onRestored, false);
    return () => {
      glCanvas.removeEventListener('webglcontextlost', onLost, false);
      glCanvas.removeEventListener('webglcontextrestored', onRestored, false);
    };
  }, [active, reduced, initSurfaces, setGlCanvasVisible]);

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
      if (overlay2dDirtyRef.current) {
        const ctx = ctx2dRef.current;
        if (ctx) {
          const effDpr = dimsRef.current.dpr;
          ctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
          ctx.clearRect(0, 0, width, height);
        }
        overlay2dDirtyRef.current = false;
      }
      if (glDirtyRef.current && glRendererRef.current && !glRendererRef.current.isContextLost()) {
        glRendererRef.current.clear(dimsRef.current.pixelW, dimsRef.current.pixelH);
      }
      glDirtyRef.current = false;
      setCanvas2dVisible(false);
      setGlCanvasVisible(false);
      if (engineRef.current) publishMetrics(engineRef.current, backendRef.current);
    } else if (!engineRef.current || engineRef.current.isIdle()) {
      setCanvas2dVisible(false);
      setGlCanvasVisible(false);
    }
  }, [canRun, width, height, edgeBounce, initSurfaces, stopRaf, setCanvas2dVisible, setGlCanvasVisible]);

  useEffect(() => {
    if (!canRun || (bursts.length === 0 && allyVolleys.length === 0)) return;
    const engine = engineRef.current ?? (engineRef.current = new DopamineParticleEngine());
    const addedBursts = enqueueUnseen(bursts, seenIdsRef, b => engine.enqueue(b));
    const addedAllies = enqueueUnseen(allyVolleys, seenAllyIdsRef, v => engine.enqueueAllyVolley(v));

    // Skip redundant surface checks & metrics updates when beats prune while idle or loop is already ticking
    if (!addedBursts && !addedAllies && (engine.isIdle() || rafIdRef.current !== null)) return;

    const d = dimsRef.current;
    if (!ctx2dRef.current || (!glRendererRef.current && !glFailedRef.current)) {
      initSurfaces(d.width, d.height, resolveCanvasDpr(d.width));
    }
    engine.setViewport(dimsRef.current.width, dimsRef.current.height);
    engine.setEdgeBounce(edgeBounce);
    engine.setSoftwareFallbackCap(backendRef.current === 'webgl2' ? null : 480);

    publishMetrics(engine, backendRef.current);
    if (engine.isIdle() || rafIdRef.current !== null) return;

    lastTsRef.current = null;
    const tick = (frameTs?: number): void => {
      rafIdRef.current = null;
      const eng = engineRef.current;
      if (!canRunRef.current || !eng) {
        lastTsRef.current = null;
        if (unregRafRef.current) {
          unregRafRef.current();
          unregRafRef.current = null;
        }
        setCanvas2dVisible(false);
        setGlCanvasVisible(false);
        return;
      }

      // The display's own frame time, not "when this callback got to run": late callbacks would otherwise make
      // the paper step unevenly, and a 15.4 ms reading would throw away a real 60 Hz frame
      const now = typeof frameTs === 'number' && frameTs > 0 ? frameTs : nowMs();
      const prev = lastTsRef.current;
      if (prev !== null) {
        const elapsedRealMs = now - prev;
        // Cap burst rendering to <= 60fps on 90–120Hz ProMotion displays without skipping 60Hz or 0ms test ticks
        if (elapsedRealMs > 0 && elapsedRealMs < MIN_BURST_FRAME_MS) {
          rafIdRef.current = requestAnimationFrame(tick);
          return;
        }
        lastTsRef.current = now;
        let remDtMs = scaleCanvasFrameDtMs(elapsedRealMs, effectiveCanvasSlow());
        while (remDtMs > 0) {
          const stepDt = Math.min(MAX_ENGINE_SUBSTEP_MS, remDtMs);
          eng.step(stepDt);
          remDtMs -= stepDt;
        }
      } else {
        lastTsRef.current = now;
      }

      const { width: w, height: h, dpr, pixelW, pixelH } = dimsRef.current;
      const glr = glRendererRef.current;
      const ctx2d = ctx2dRef.current;

      if (glr && !glr.isContextLost()) {
        // Fast Path #1: Hardware WebGL2 instanced quads for all particles/shadows/streaks
        eng.renderWebGL(glr, w, h, pixelW, pixelH);
        const hasGl = glr.particleCount > 0 || glr.streakCount > 0;
        glDirtyRef.current = hasGl;
        setGlCanvasVisible(hasGl);

        // Low-count 2D canvas ONLY draws/clears/shows when vector signatures/tethers/trails exist
        if (ctx2d) {
          const has2d = eng.hasOverlay2DVisuals();
          if (has2d) {
            setCanvas2dVisible(true);
            ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
            eng.renderOverlay2D(ctx2d, w, h);
            overlay2dDirtyRef.current = true;
          } else if (overlay2dDirtyRef.current) {
            ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx2d.clearRect(0, 0, w, h);
            overlay2dDirtyRef.current = false;
            setCanvas2dVisible(false);
          } else {
            setCanvas2dVisible(false);
          }
        }
      } else if (ctx2d) {
        // Fast Path #2: Pre-baked HiDPI Canvas2D Sprite-Stamp Cache fallback
        setGlCanvasVisible(false);
        const stillActive = !eng.isIdle();
        if (stillActive) setCanvas2dVisible(true);
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        eng.render(ctx2d, w, h);
        overlay2dDirtyRef.current = stillActive;
        if (!stillActive) setCanvas2dVisible(false);
      }

      publishMetrics(eng, backendRef.current);

      if (eng.isIdle()) {
        lastTsRef.current = null;
        if (unregRafRef.current) {
          unregRafRef.current();
          unregRafRef.current = null;
        }
        if (glDirtyRef.current && glr && !glr.isContextLost()) {
          glr.clear(pixelW, pixelH);
          glDirtyRef.current = false;
        }
        if (overlay2dDirtyRef.current && ctx2d) {
          ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx2d.clearRect(0, 0, w, h);
          overlay2dDirtyRef.current = false;
        }
        setCanvas2dVisible(false);
        setGlCanvasVisible(false);
        return;
      }
      rafIdRef.current = requestAnimationFrame(tick);
    };

    if (!unregRafRef.current) {
      unregRafRef.current = registerFrameLoop('dopamine-web-canvas');
    }
    rafIdRef.current = requestAnimationFrame(tick);
  }, [bursts, allyVolleys, canRun, edgeBounce, initSurfaces, setCanvas2dVisible, setGlCanvasVisible]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopRaf();
      ctx2dRef.current = null;
      canvas2dVisibleRef.current = false;
      glCanvasVisibleRef.current = false;
      glRendererRef.current?.dispose(true);
      glRendererRef.current = null;
      engineRef.current?.clear();
    };
  }, [stopRaf]);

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
      <canvas ref={setCanvas2dNode} style={layerStyle} />
      <canvas ref={setGlCanvasNode} style={layerStyle} />
    </div>
  );
});

export default DopamineCanvas;
