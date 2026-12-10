/**
 * Lazy-loaded Three.js 2D-Cel 3D Enemy Preview — Web implementation.
 *
 * - Default 2D modes NEVER mount this component (0 WebGL contexts, 0 GPU cost).
 * - Dynamically imports `EnemyToonController` and `enemy3DAssets` ONLY on Web when mounted,
 *   supporting ALL 84 NShapes enemies (67 bespoke GLBs + 17 palette-override siblings) on a
 *   single reused WebGL2 context!
 * - Mirrors the battle-tested craft and mobile resilience of `Style3DAxolotlPreview.tsx`:
 *   - `preserveDrawingBuffer: false`, `webglcontextlost`/`webglcontextrestored` recovery,
 *     `ResizeObserver` backing-store sync, and strict `active` gating so hidden tabs burn 0% CPU.
 *   - Silky 360° touch/mouse drag-to-orbit with iOS flick inertia (`touch-action: none`,
 *     non-passive native touch handlers, zero 120Hz React re-renders).
 *   - Tap-to-cycle clips (`idle -> windup -> attack -> hurt -> defeat -> neutral`, plus `sleepy`
 *     when `naturallySleepy`).
 *   - Graceful fallback UI when a GLB is not yet registered (`resolveEnemy3DGlbUrl === null`)
 *     or when WebGL2 is unavailable, with a clean `Switch to 2D` callback.
 *   - Warm radial parchment stage backdrop matching `StyleStoreModal`'s `stageSpotlight3D`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MOCHI_INK } from '@/rig/mannequin';
import { MONO_FONT } from '@/utils/fonts';
import type { Enemy3DClipId, Enemy3DFamily } from '@/three/enemy3DProfiles';
import type { Enemy3DTelemetry, EnemyToonController } from '@/three/enemyToonRenderer';

export type { Enemy3DClipId, Enemy3DFamily, Enemy3DTelemetry };

export interface Enemy3DClipMeta {
  id: Enemy3DClipId;
  label: string;
  caption: string;
  peakT: number;
}

export interface Enemy3DCameraPreset {
  id: string;
  label: string;
  yaw: number;
  pitch: number;
  zoom?: number;
}

export const ENEMY_3D_CLIPS: readonly Enemy3DClipMeta[] = [
  { id: 'idle', label: 'Idle', caption: 'Ambient Stance Loop', peakT: 0.25 },
  { id: 'windup', label: 'Windup', caption: 'Telegraph Coil', peakT: 0.55 },
  { id: 'attack', label: 'Attack', caption: 'Signature Lunge Strike', peakT: 0.55 },
  { id: 'hurt', label: 'Hurt', caption: 'Hitstop Recoil', peakT: 0.55 },
  { id: 'defeat', label: 'Defeat', caption: 'KO Collapse', peakT: 0.72 },
  { id: 'neutral', label: 'Neutral', caption: 'Canonical Pose0', peakT: 0.0 },
];

export const ENEMY_3D_SLEEPY_CLIP: Enemy3DClipMeta = {
  id: 'sleepy',
  label: 'Sleepy',
  caption: 'Cozy Doze Sway',
  peakT: 0.5,
};

export const ALL_ENEMY_3D_CLIPS: readonly Enemy3DClipMeta[] = [
  ...ENEMY_3D_CLIPS,
  ENEMY_3D_SLEEPY_CLIP,
];

export const ENEMY_3D_CAMERA_PRESETS: readonly Enemy3DCameraPreset[] = [
  { id: 'front', label: '0°', yaw: 0, pitch: 0 },
  { id: 'three_quarter', label: '3/4', yaw: 32, pitch: 4 },
  { id: 'side', label: 'Side', yaw: 90, pitch: 0 },
  { id: 'back', label: 'Back', yaw: 180, pitch: 0 },
];

const CORE_TAP_CYCLE: readonly Enemy3DClipId[] = [
  'idle',
  'windup',
  'attack',
  'hurt',
  'defeat',
  'neutral',
];

const SLEEPY_TAP_CYCLE: readonly Enemy3DClipId[] = [...CORE_TAP_CYCLE, 'sleepy'];

/** Returns the 6 core combat clips, appending `sleepy` for naturally sleepy enemies. */
export function getClipsForEnemy3D(naturallySleepy: boolean): readonly Enemy3DClipMeta[] {
  return naturallySleepy ? ALL_ENEMY_3D_CLIPS : ENEMY_3D_CLIPS;
}

/** Cycles tap-to-act clips cleanly: `idle -> windup -> attack -> hurt -> defeat -> neutral` (+ `sleepy`). */
export function getNextEnemy3DClip(
  current: Enemy3DClipId,
  naturallySleepy: boolean
): Enemy3DClipId {
  const order = naturallySleepy ? SLEEPY_TAP_CYCLE : CORE_TAP_CYCLE;
  const idx = order.indexOf(current);
  if (idx < 0) return order[0];
  return order[(idx + 1) % order.length];
}

export interface Enemy3DPreviewProps {
  enemyName: string;
  clip: Enemy3DClipId;
  /** Strictly pauses requestAnimationFrame when hidden, closed, or backgrounded. */
  active: boolean;
  yawDeg: number;
  pitchDeg: number;
  autoSpin: boolean;
  size: number;
  /** Optional camera zoom multiplier (defaults cleanly by viewport size). */
  zoom?: number;
  /** Defaults to `'transparent'` so the warm radial parchment spotlight shines through. */
  backgroundHex?: string;
  showOutlines?: boolean;
  outlinePx?: number;
  wireframe?: boolean;
  showGroundShadow?: boolean;
  /** Render via OrthographicCamera -> 512x512 FBO + 12-tap GLSL die-cut border & paper grain (default `true`). */
  paperCutout?: boolean;
  /** Pause clip advancement (used by `/dev/3d-sandbox` scrubber); still renders orbit/style updates. */
  paused?: boolean;
  /** Normalized `[0..1]` timeline seek position when scrubbing. */
  seekNormT?: number | null;
  /** Wraps canvas with `StyleStoreModal`-matched warm radial parchment spotlight (default true). */
  showStageBackdrop?: boolean;
  onOrbitChange: (yawDeg: number, pitchDeg: number) => void;
  onTap?: () => void;
  /** Optional fallback callback offered when WebGL2 fails or a GLB is not yet bundled. */
  onFallbackTo2D?: () => void;
  /** Optional live geometry/bone/clip telemetry callback after GLB loads. */
  onTelemetry?: (telemetry: Enemy3DTelemetry | null) => void;
  /** Optional FPS & frame-time reporter (used by `/dev/3d-sandbox`). */
  onFrameMetrics?: (fps: number, frameMs: number, normT: number) => void;
  /** Optional wheel zoom handler (used by `/dev/3d-sandbox`). */
  onZoomChange?: (nextZoom: number) => void;
  testID?: string;
}

export const Enemy3DPreview: React.FC<Enemy3DPreviewProps> = ({
  enemyName,
  clip,
  active,
  yawDeg,
  pitchDeg,
  autoSpin,
  size,
  zoom,
  backgroundHex = 'transparent',
  showOutlines = true,
  outlinePx = 6.2,
  wireframe = false,
  showGroundShadow = true,
  paperCutout = true,
  paused = false,
  seekNormT = null,
  showStageBackdrop = true,
  onOrbitChange,
  onTap,
  onFallbackTo2D,
  onTelemetry,
  onFrameMetrics,
  onZoomChange,
  testID = 'enemy-3d-preview',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctrlRef = useRef<EnemyToonController | null>(null);
  const [ctrlReady, setCtrlReady] = useState(false);
  const [contextNonce, setContextNonce] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const contextLostRef = useRef(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [loadedEnemyName, setLoadedEnemyName] = useState<string | null>(null);
  const [isSwitching, setIsSwitching] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const hasLoadedOnceRef = useRef(false);

  const activeRef = useRef(active);
  const sizeRef = useRef(size);
  const enemyNameRef = useRef(enemyName);
  const clipRef = useRef(clip);
  const autoSpinRef = useRef(autoSpin);
  const pausedRef = useRef(paused);
  const seekNormTRef = useRef(seekNormT);
  const styleRef = useRef({
    backgroundHex,
    showOutlines,
    outlinePx,
    wireframe,
    showGroundShadow,
    paperCutout,
  });
  const onOrbitChangeRef = useRef(onOrbitChange);
  const onTapRef = useRef(onTap);
  const onTelemetryRef = useRef(onTelemetry);
  const onFrameMetricsRef = useRef(onFrameMetrics);
  const onZoomChangeRef = useRef(onZoomChange);

  // Continuous unwrapped float camera angles + silky iOS flick inertia (ZERO React re-renders while dragging!)
  const yawRef = useRef<number>(yawDeg);
  const pitchRef = useRef<number>(pitchDeg);
  const targetYawRef = useRef<number>(yawDeg);
  const targetPitchRef = useRef<number>(pitchDeg);
  const velYawRef = useRef<number>(0);
  const velPitchRef = useRef<number>(0);
  const inertiaActiveRef = useRef<boolean>(false);
  const lastCommittedYawPropRef = useRef<number>(yawDeg);
  const lastCommittedPitchPropRef = useRef<number>(pitchDeg);
  const defaultZoom = size < 140 ? 0.94 : 1.02;
  const zoomRef = useRef(zoom ?? defaultZoom);
  const dragRef = useRef<{
    active: boolean;
    touchId: number | null;
    lastX: number;
    lastY: number;
    lastTs: number;
    movedPx: number;
    cachedDegPerPx: number;
  }>({
    active: false,
    touchId: null,
    lastX: 0,
    lastY: 0,
    lastTs: 0,
    movedPx: 0,
    cachedDegPerPx: 1.15,
  });

  useEffect(() => {
    onOrbitChangeRef.current = onOrbitChange;
  }, [onOrbitChange]);

  useEffect(() => {
    onTapRef.current = onTap;
  }, [onTap]);

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    onFrameMetricsRef.current = onFrameMetrics;
  }, [onFrameMetrics]);

  useEffect(() => {
    onZoomChangeRef.current = onZoomChange;
  }, [onZoomChange]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    enemyNameRef.current = enemyName;
  }, [enemyName]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    seekNormTRef.current = seekNormT;
    if (ctrlRef.current && seekNormT !== null && Number.isFinite(seekNormT)) {
      ctrlRef.current.seekClipNormalized(clipRef.current, seekNormT);
      ctrlRef.current.renderOnce();
    }
  }, [seekNormT]);

  useEffect(() => {
    clipRef.current = clip;
    if (ctrlRef.current) {
      if (pausedRef.current && seekNormTRef.current !== null && Number.isFinite(seekNormTRef.current)) {
        ctrlRef.current.seekClipNormalized(clip, seekNormTRef.current);
        ctrlRef.current.renderOnce();
      } else {
        ctrlRef.current.playClip(clip, 0.14);
        if (!activeRef.current || pausedRef.current) {
          ctrlRef.current.renderOnce();
        }
      }
    }
  }, [clip]);

  useEffect(() => {
    autoSpinRef.current = autoSpin;
    if (autoSpin) {
      velYawRef.current = 0;
      velPitchRef.current = 0;
    }
  }, [autoSpin]);

  // Apply external camera preset updates (0° / 3/4 / Side / Back / Reset) via shortest arc;
  // ignore echo updates triggered by our own drag-end callback!
  useEffect(() => {
    if (
      yawDeg === lastCommittedYawPropRef.current &&
      pitchDeg === lastCommittedPitchPropRef.current
    ) {
      return;
    }
    lastCommittedYawPropRef.current = yawDeg;
    lastCommittedPitchPropRef.current = pitchDeg;
    const curNorm = ((targetYawRef.current % 360) + 360) % 360;
    let delta = ((yawDeg - curNorm + 540) % 360) - 180;
    if (delta < -180) delta += 360;
    targetYawRef.current += delta;
    targetPitchRef.current = pitchDeg;
    velYawRef.current = 0;
    velPitchRef.current = 0;
    if ((!activeRef.current || pausedRef.current) && ctrlRef.current) {
      yawRef.current = targetYawRef.current;
      pitchRef.current = targetPitchRef.current;
      ctrlRef.current.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
      ctrlRef.current.renderOnce();
    }
  }, [yawDeg, pitchDeg]);

  useEffect(() => {
    styleRef.current = {
      backgroundHex,
      showOutlines,
      outlinePx,
      wireframe,
      showGroundShadow,
      paperCutout,
    };
    if (ctrlRef.current) {
      ctrlRef.current.setStyle(styleRef.current);
      if (!activeRef.current || pausedRef.current) {
        ctrlRef.current.renderOnce();
      }
    }
  }, [backgroundHex, showOutlines, outlinePx, wireframe, showGroundShadow, paperCutout]);

  useEffect(() => {
    sizeRef.current = size;
    zoomRef.current = zoom ?? (size < 140 ? 0.94 : 1.02);
    if (ctrlRef.current && Platform.OS === 'web') {
      const dim = Math.max(96, Math.round(size));
      ctrlRef.current.resize(dim, dim);
      ctrlRef.current.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
      if (!activeRef.current || pausedRef.current) ctrlRef.current.renderOnce();
    }
  }, [size, zoom]);

  // Mount ONE shared Three.js WebGL2 controller lazily on Web (never destroys/recreates WebGL contexts on enemy swap!)
  // Includes Android WebGL context-loss recovery & ResizeObserver backing-store sync.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLostRef.current = true;
      setContextLost(true);
      ctrlRef.current?.setContextLost(true);
    };

    const handleContextRestored = () => {
      if (cancelled) return;
      contextLostRef.current = false;
      setContextLost(false);
      ctrlRef.current?.setContextLost(false);
      hasLoadedOnceRef.current = false;
      setContextNonce((n) => n + 1);
    };

    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

    const initController = async () => {
      try {
        const { EnemyToonController: CtrlClass, DEFAULT_ENEMY_TOON_STYLE } = await import(
          '@/three/threeRenderersBundle'
        );
        if (cancelled) return;

        const ctrl = new CtrlClass(
          canvas,
          {
            ...DEFAULT_ENEMY_TOON_STYLE,
            ...styleRef.current,
          },
          enemyNameRef.current,
          { preserveDrawingBuffer: false }
        );
        ctrlRef.current = ctrl;

        const syncCanvasSize = () => {
          const rect = canvas.getBoundingClientRect();
          const measured = Math.round(Math.min(rect.width || 0, rect.height || 0));
          const targetDim =
            measured >= 48 ? Math.max(96, measured) : Math.max(96, Math.round(sizeRef.current));
          ctrl.resize(targetDim, targetDim);
        };
        syncCanvasSize();

        if (typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(() => {
            if (!cancelled && ctrlRef.current) {
              syncCanvasSize();
              if (!activeRef.current || pausedRef.current) ctrlRef.current.renderOnce();
            }
          });
          resizeObserver.observe(canvas);
        }

        setCtrlReady(true);
      } catch (err) {
        if (cancelled) return;
        setErrMsg(err instanceof Error ? err.message : String(err));
        setStatus('error');
      }
    };

    void initController();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      setCtrlReady(false);
      if (ctrlRef.current) {
        ctrlRef.current.dispose();
        ctrlRef.current = null;
      }
    };
    // Single WebGL context for component lifetime (re-inits cleanly on contextNonce after webglcontextrestored).
  }, [contextNonce]);

  // Load or swap the active enemy's GLB cleanly on the SAME WebGL context whenever enemyName changes
  useEffect(() => {
    if (Platform.OS !== 'web' || !ctrlReady) return;
    const ctrl = ctrlRef.current;
    if (!ctrl) return;

    let cancelled = false;
    if (!hasLoadedOnceRef.current) {
      setStatus('loading');
    } else {
      setIsSwitching(true);
    }
    setErrMsg(null);

    const loadActiveEnemy = async () => {
      try {
        const { resolveEnemy3DGlbUrl } = await import('@/three/enemy3DAssets');
        const glbUrl = await resolveEnemy3DGlbUrl(enemyName);
        if (cancelled) return;

        if (!glbUrl) {
          setIsSwitching(false);
          setLoadedEnemyName(null);
          onTelemetryRef.current?.(null);
          setStatus('unavailable');
          return;
        }

        const telemetry = await ctrl.loadGlb(glbUrl, enemyName);
        if (cancelled) return;

        ctrl.setStyle(styleRef.current);
        ctrl.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
        if (pausedRef.current && seekNormTRef.current !== null && Number.isFinite(seekNormTRef.current)) {
          ctrl.seekClipNormalized(clipRef.current, seekNormTRef.current);
        } else {
          ctrl.playClip(clipRef.current, 0);
        }
        ctrl.renderOnce();
        hasLoadedOnceRef.current = true;
        setLoadedEnemyName(enemyName);
        setIsSwitching(false);
        onTelemetryRef.current?.(telemetry);
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        setIsSwitching(false);
        onTelemetryRef.current?.(null);
        setErrMsg(err instanceof Error ? err.message : String(err));
        setStatus('error');
      }
    };

    void loadActiveEnemy();

    return () => {
      cancelled = true;
    };
  }, [ctrlReady, enemyName, contextNonce]);

  // Strictly active-gated WebGL frame loop (0% CPU when hidden/backgrounded, unavailable, or contextLost!)
  useEffect(() => {
    if (Platform.OS !== 'web' || status !== 'ready' || !active || contextLost) return;

    let rafId = 0;
    let lastTs = performance.now();
    let fpsFrames = 0;
    let fpsAccumMs = 0;
    let renderAccumMs = 0;

    const tick = (now: number) => {
      const ctrl = ctrlRef.current;
      if (!ctrl || !activeRef.current || contextLostRef.current) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (autoSpinRef.current && !dragRef.current.active) {
        targetYawRef.current += dt * 42;
      } else if (!dragRef.current.active) {
        // Silky iOS flick inertia when user releases a thumb swipe
        if (Math.abs(velYawRef.current) > 0.35 || Math.abs(velPitchRef.current) > 0.2) {
          inertiaActiveRef.current = true;
          targetYawRef.current += velYawRef.current * dt;
          targetPitchRef.current = Math.max(
            -28,
            Math.min(28, targetPitchRef.current + velPitchRef.current * dt)
          );
          const decay = Math.exp(-7.5 * dt);
          velYawRef.current *= decay;
          velPitchRef.current *= decay;
        } else {
          velYawRef.current = 0;
          velPitchRef.current = 0;
          if (inertiaActiveRef.current) {
            inertiaActiveRef.current = false;
            const normYaw = Math.round(((targetYawRef.current % 360) + 360) % 360);
            const normPitch = Math.round(Math.max(-28, Math.min(28, targetPitchRef.current)));
            lastCommittedYawPropRef.current = normYaw;
            lastCommittedPitchPropRef.current = normPitch;
            onOrbitChangeRef.current(normYaw, normPitch);
          }
        }
      }

      const smooth = 1 - Math.exp(-28 * dt);
      yawRef.current += (targetYawRef.current - yawRef.current) * smooth;
      pitchRef.current += (targetPitchRef.current - pitchRef.current) * smooth;

      ctrl.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);

      const t0 = performance.now();
      if (pausedRef.current) {
        ctrl.renderOnce();
      } else {
        ctrl.update(dt);
      }
      renderAccumMs += performance.now() - t0;

      if (onFrameMetricsRef.current) {
        fpsFrames++;
        fpsAccumMs += dt * 1000;
        if (fpsAccumMs >= 450) {
          const fps = Math.round((fpsFrames * 1000) / fpsAccumMs);
          const frameMs = Number((renderAccumMs / Math.max(1, fpsFrames)).toFixed(2));
          onFrameMetricsRef.current(fps, frameMs, ctrl.getNormalizedTime());
          fpsFrames = 0;
          fpsAccumMs = 0;
          renderAccumMs = 0;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [status, active, contextLost]);

  const commitOrbitToParent = useCallback(() => {
    const normYaw = Math.round(((targetYawRef.current % 360) + 360) % 360);
    const normPitch = Math.round(Math.max(-28, Math.min(28, targetPitchRef.current)));
    lastCommittedYawPropRef.current = normYaw;
    lastCommittedPitchPropRef.current = normPitch;
    onOrbitChangeRef.current(normYaw, normPitch);
  }, []);

  const beginDrag = useCallback(
    (x: number, y: number, touchId: number | null, degPerPx = 1.15) => {
      dragRef.current = {
        active: true,
        touchId,
        lastX: x,
        lastY: y,
        lastTs: performance.now(),
        movedPx: 0,
        cachedDegPerPx: degPerPx,
      };
      velYawRef.current = 0;
      velPitchRef.current = 0;
      inertiaActiveRef.current = false;
      if (autoSpinRef.current) {
        autoSpinRef.current = false;
        commitOrbitToParent();
      }
    },
    [commitOrbitToParent]
  );

  const moveDrag = useCallback((x: number, y: number, sensitivityX: number, sensitivityY: number) => {
    const d = dragRef.current;
    if (!d.active) return;
    const now = performance.now();
    const dx = x - d.lastX;
    const dy = y - d.lastY;
    const dt = Math.max(0.004, Math.min(0.06, (now - d.lastTs) / 1000));
    d.lastX = x;
    d.lastY = y;
    d.lastTs = now;
    d.movedPx += Math.abs(dx) + Math.abs(dy);
    if (d.movedPx >= 3) {
      const dYaw = dx * sensitivityX;
      const dPitch = dy * sensitivityY;
      targetYawRef.current += dYaw;
      targetPitchRef.current = Math.max(-28, Math.min(28, targetPitchRef.current + dPitch));
      const instYawVel = Math.max(-420, Math.min(420, dYaw / dt));
      const instPitchVel = Math.max(-140, Math.min(140, dPitch / dt));
      velYawRef.current = velYawRef.current * 0.55 + instYawVel * 0.45;
      velPitchRef.current = velPitchRef.current * 0.55 + instPitchVel * 0.45;
    }
  }, []);

  const endDrag = useCallback(() => {
    const d = dragRef.current;
    if (!d.active) return;
    const wasTap = d.movedPx < 8;
    const staleMs = performance.now() - d.lastTs;
    if (staleMs > 65) {
      velYawRef.current = 0;
      velPitchRef.current = 0;
    }
    d.active = false;
    d.touchId = null;
    if (wasTap) {
      velYawRef.current = 0;
      velPitchRef.current = 0;
      onTapRef.current?.();
    } else {
      commitOrbitToParent();
    }
  }, [commitOrbitToParent]);

  // Native non-passive iOS Safari / mobile touch handlers -> ZERO scroll drift & ZERO double-firing!
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const t = e.changedTouches[0] ?? e.touches[0];
      if (!t) return;
      const rectW = Math.max(100, canvas.getBoundingClientRect().width || 160);
      const degPerPx = Math.min(1.65, Math.max(0.85, 210 / rectW));
      beginDrag(t.clientX, t.clientY, t.identifier, degPerPx);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!dragRef.current.active) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const targetId = dragRef.current.touchId;
      let t: Touch | null = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === targetId) {
          t = e.touches[i];
          break;
        }
      }
      if (!t) return;
      const degPerPx = dragRef.current.cachedDegPerPx;
      moveDrag(t.clientX, t.clientY, degPerPx, degPerPx * 0.45);
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!dragRef.current.active) return;
      const targetId = dragRef.current.touchId;
      let ended = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === targetId) {
          ended = true;
          break;
        }
      }
      if (ended || e.touches.length === 0) {
        if (e.cancelable) e.preventDefault();
        endDrag();
      }
    };

    canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
    canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });

    return () => {
      canvas.removeEventListener('touchstart', handleTouchStart);
      canvas.removeEventListener('touchmove', handleTouchMove);
      canvas.removeEventListener('touchend', handleTouchEnd);
      canvas.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [beginDrag, moveDrag, endDrag]);

  // Desktop mouse / pen pointer handlers (explicitly ignore touch so touch uses native non-passive path!)
  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'touch') return;
      beginDrag(e.clientX, e.clientY, null);
      if (typeof e.currentTarget.setPointerCapture === 'function') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic / detached pointer events may reject capture cleanly
        }
      }
    },
    [beginDrag]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'touch') return;
      moveDrag(e.clientX, e.clientY, 0.78, 0.45);
    },
    [moveDrag]
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'touch') return;
      if (typeof e.currentTarget.hasPointerCapture === 'function') {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore synthetic pointer release mismatch
        }
      }
      endDrag();
    },
    [endDrag]
  );

  const onWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!onZoomChangeRef.current) return;
    e.preventDefault();
    const next = Number(
      Math.max(0.65, Math.min(1.65, zoomRef.current - e.deltaY * 0.001)).toFixed(2)
    );
    zoomRef.current = next;
    onZoomChangeRef.current(next);
  }, []);

  const dim = Math.max(96, Math.round(size));

  if (Platform.OS !== 'web') {
    return (
      <View testID={testID} style={[st.fallbackBox, { width: dim, height: dim }]}>
        <Text style={st.fallbackTitle}>3D Bestiary</Text>
        <Text style={st.fallbackSub}>WebGL preview runs on Web</Text>
      </View>
    );
  }

  return (
    <View
      testID={testID}
      style={[
        st.canvasWrap,
        showStageBackdrop && st.stageBackdrop,
        { width: dim, height: dim },
      ]}
    >
      <canvas
        ref={canvasRef}
        width={dim}
        height={dim}
        data-testid={`${testID}-canvas`}
        data-enemy={enemyName}
        data-loaded-enemy={loadedEnemyName ?? ''}
        data-status={status}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: status === 'ready' ? 'grab' : 'default',
          opacity: status === 'unavailable' || status === 'error' ? 0 : 1,
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      />
      {status === 'loading' && (
        <View style={st.overlay} pointerEvents="none" testID={`${testID}-loading`}>
          <Text style={st.overlayText}>Loading 3D…</Text>
        </View>
      )}
      {status === 'ready' && isSwitching && (
        <View style={st.switchingPill} pointerEvents="none">
          <Text style={st.switchingText}>Loading…</Text>
        </View>
      )}
      {status === 'unavailable' && (
        <View style={st.fallbackOverlay} testID={`${testID}-unavailable`}>
          <Text style={st.unavailableTitle} numberOfLines={2}>
            3D Sculpt Pending
          </Text>
          <Text style={st.unavailableSub} numberOfLines={2}>
            {enemyName} GLB is not bundled yet
          </Text>
          {onFallbackTo2D && (
            <Pressable
              testID={`${testID}-fallback-2d`}
              onPress={onFallbackTo2D}
              style={st.fallback2dBtn}
            >
              <Text style={st.fallback2dText}>Switch to 2D</Text>
            </Pressable>
          )}
        </View>
      )}
      {status === 'error' && (
        <View style={st.fallbackOverlay} testID={`${testID}-error`}>
          <Text style={st.errorText}>3D Unavailable</Text>
          {errMsg ? (
            <Text style={st.errorDetail} numberOfLines={2}>
              {errMsg}
            </Text>
          ) : null}
          {onFallbackTo2D && (
            <Pressable
              testID={`${testID}-fallback-2d`}
              onPress={onFallbackTo2D}
              style={st.fallback2dBtn}
            >
              <Text style={st.fallback2dText}>Switch to 2D</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  canvasWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageBackdrop: {
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: '#EFE4D2',
    ...(Platform.OS === 'web'
      ? ({
          backgroundImage:
            'radial-gradient(ellipse 76% 68% at 50% 42%, #FFFDF9 0%, #F5EBDA 54%, #E3D2B7 100%)',
        } as object)
      : {}),
  },
  overlay: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  fallbackOverlay: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    gap: 4,
    backgroundColor: 'rgba(245, 235, 218, 0.92)',
  },
  overlayText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: MOCHI_INK,
    opacity: 0.72,
  },
  switchingPill: {
    position: 'absolute',
    bottom: 6,
    alignSelf: 'center',
    backgroundColor: 'rgba(255,253,248,0.88)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  switchingText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    color: MOCHI_INK,
    opacity: 0.78,
  },
  unavailableTitle: {
    fontSize: 11.5,
    fontWeight: '900',
    color: MOCHI_INK,
    textAlign: 'center',
    flexShrink: 1,
  },
  unavailableSub: {
    fontSize: 9.5,
    color: MOCHI_INK,
    opacity: 0.72,
    textAlign: 'center',
    flexShrink: 1,
  },
  errorText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#B91C1C',
    textAlign: 'center',
  },
  errorDetail: {
    fontSize: 9.5,
    color: MOCHI_INK,
    textAlign: 'center',
    flexShrink: 1,
  },
  fallback2dBtn: {
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: MOCHI_INK,
  },
  fallback2dText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFDF8',
  },
  fallbackBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    gap: 3,
  },
  fallbackTitle: {
    fontSize: 11.5,
    fontWeight: '900',
    color: MOCHI_INK,
  },
  fallbackSub: {
    fontSize: 9.5,
    color: MOCHI_INK,
    opacity: 0.68,
    textAlign: 'center',
  },
});

export default Enemy3DPreview;
