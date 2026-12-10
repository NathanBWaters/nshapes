/**
 * Lazy-loaded Three.js 2D-Cel 3D Character Preview — isolated strictly to StyleStoreModal.
 *
 * - Default Style Store 2D mode NEVER mounts this component (0 WebGL contexts, 0 GPU cost).
 * - Dynamically imports `AxolotlToonController` only on Web when the user flips the Style menu
 *   to 3D mode, supporting ALL 14 playable NShapes fighters on a single reused WebGL context!
 * - Renders onto a transparent WebGL canvas so the Style Store's own warm parchment spotlight
 *   and floor halo shine cleanly behind the character.
 * - Supports 360° drag-to-orbit with silky iPhone touch inertia, quick tap-to-cycle animations,
 *   all 14 Omni-grounded acting & emote clips, all 23 live faces, all 10 swappable eye styles,
 *   optional 6-socket gizmo preview, and clean `active` gating so hidden/backgrounded tabs burn 0% CPU.
 * - Structured with a typed `THREE_D_TRACKS` registry so Track B (Tripo3D) and Track C (Meshy)
 *   can drop right in alongside Track A (Blender 5.3) later.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MOCHI_INK } from '@/rig/mannequin';
import type { EyeStyleId, RigCharacterId, RigEmotionId } from '@/rig/types';
import { MONO_FONT } from '@/utils/fonts';
import {
  resolveCharacter3DGlbUrl,
  type ThreeDTrackId,
} from '@/three/character3DAssets';
import type {
  AxolotlClipId,
  AxolotlCoreClipId,
  AxolotlEmoteClipId,
  AxolotlToonController,
  Cosmetic3DColorOverrides,
  Cosmetic3DLoadout,
} from '@/three/axolotlToonRenderer';

export type { AxolotlClipId, AxolotlCoreClipId, AxolotlEmoteClipId, ThreeDTrackId };

export interface ThreeDTrackMeta {
  id: ThreeDTrackId;
  label: string;
  shortLabel: string;
  description: string;
  available: boolean;
}

export const THREE_D_TRACKS: readonly ThreeDTrackMeta[] = [
  {
    id: 'track_a',
    label: 'Track A · Blender',
    shortLabel: 'Track A',
    description: '2D-Cel Storybook · Ink outlines · 14 clips · 23 faces · 10 eyes',
    available: true,
  },
];

export interface ThreeDClipMeta {
  id: AxolotlClipId;
  label: string;
  caption: string;
}

export const THREE_D_CLIPS: readonly ThreeDClipMeta[] = [
  { id: 'idle', label: 'Idle', caption: '3D Track A · Happy Idle Loop' },
  { id: 'attack', label: 'Attack', caption: '3D Track A · Double-Paw Lunge!' },
  { id: 'cheer', label: 'Cheer', caption: '3D Track A · Joyful Victory Cheer!' },
  { id: 'hurt', label: 'Hurt', caption: '3D Track A · 3D CheekPuff Morph!' },
  { id: 'sleepy', label: 'Sleepy', caption: '3D Track A · Cozy Sleepy Sway' },
  { id: 'neutral', label: 'Neutral', caption: '3D Track A · Canonical Pose0' },
];

export const THREE_D_EMOTE_CLIPS: readonly ThreeDClipMeta[] = [
  { id: 'victory_boogie', label: 'Boogie', caption: '3D Emote · Victory Boogie!' },
  { id: 'cool_shades_flex', label: 'Shades', caption: '3D Emote · Cool Shades Flex!' },
  { id: 'happy_zoomies_spin', label: '360° Spin', caption: '3D Emote · Happy Zoomies 360° Spin!' },
  { id: 'counter_stance', label: 'Parry', caption: '3D Emote · Counter Stance!' },
  { id: 'muscle_flex', label: 'Flex', caption: '3D Emote · Muscle Flex!' },
  { id: 'dramatic_oops', label: 'Oops', caption: '3D Emote · Dramatic Oops!' },
  { id: 'hero_bow', label: 'Hero Bow', caption: '3D Emote · Hero Bow!' },
  { id: 'bouncy_vibe', label: 'Vibe ;P', caption: '3D Emote · Bouncy Vibe!' },
];

export const ALL_THREE_D_CLIPS: readonly ThreeDClipMeta[] = [
  ...THREE_D_CLIPS,
  ...THREE_D_EMOTE_CLIPS,
];

const THREE_D_EMOTE_CLIP_SET = new Set<string>(THREE_D_EMOTE_CLIPS.map((c) => c.id));

export function isThreeDEmoteClipId(id: string): id is AxolotlEmoteClipId {
  return THREE_D_EMOTE_CLIP_SET.has(id);
}

export interface Style3DAxolotlPreviewProps {
  characterId?: RigCharacterId;
  equipped?: Cosmetic3DLoadout;
  colorOverrides?: Cosmetic3DColorOverrides;
  clip: AxolotlClipId;
  emotion?: RigEmotionId | null;
  eyeStyle?: EyeStyleId;
  track: ThreeDTrackId;
  /** Strictly pauses requestAnimationFrame when modal is closed or app is backgrounded. */
  active: boolean;
  yawDeg: number;
  pitchDeg: number;
  autoSpin: boolean;
  showSockets: boolean;
  /** Render the 3D character as a die-cut paper standee via orthographic FBO + GLSL shader (default `true`). */
  paperCutout?: boolean;
  size: number;
  onOrbitChange: (yawDeg: number, pitchDeg: number) => void;
  onTap?: () => void;
  /** Optional fallback callback offered when WebGL2 is unavailable on the device */
  onFallbackTo2D?: () => void;
  testID?: string;
}

export const Style3DAxolotlPreview: React.FC<Style3DAxolotlPreviewProps> = ({
  characterId = 'axolotl',
  equipped,
  colorOverrides,
  clip,
  emotion = null,
  eyeStyle = 'spiral_swirl',
  track,
  active,
  yawDeg,
  pitchDeg,
  autoSpin,
  showSockets,
  paperCutout = true,
  size,
  onOrbitChange,
  onTap,
  onFallbackTo2D,
  testID = 'style-store-3d-preview',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctrlRef = useRef<AxolotlToonController | null>(null);
  const [ctrlReady, setCtrlReady] = useState(false);
  const [contextNonce, setContextNonce] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const contextLostRef = useRef(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadedCharId, setLoadedCharId] = useState<RigCharacterId | null>(null);
  const [isSwitching, setIsSwitching] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const hasLoadedOnceRef = useRef(false);

  const activeRef = useRef(active);
  const sizeRef = useRef(size);
  const characterIdRef = useRef<RigCharacterId>(characterId);
  const equippedRef = useRef<Cosmetic3DLoadout | undefined>(equipped);
  const colorOverridesRef = useRef<Cosmetic3DColorOverrides | undefined>(colorOverrides);
  const clipRef = useRef(clip);
  const emotionRef = useRef<RigEmotionId | null>(emotion);
  const eyeStyleRef = useRef<EyeStyleId>(eyeStyle);
  const showSocketsRef = useRef<boolean>(showSockets);
  const paperCutoutRef = useRef<boolean>(paperCutout);
  const autoSpinRef = useRef(autoSpin);
  const onOrbitChangeRef = useRef(onOrbitChange);
  const onTapRef = useRef(onTap);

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
  const zoomRef = useRef(size < 140 ? 0.94 : 1.04);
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
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    clipRef.current = clip;
    if (ctrlRef.current) {
      ctrlRef.current.playClip(clip, 0.14);
    }
  }, [clip]);

  useEffect(() => {
    emotionRef.current = emotion;
    if (ctrlRef.current) {
      ctrlRef.current.setEmotion(emotion);
    }
  }, [emotion]);

  useEffect(() => {
    eyeStyleRef.current = eyeStyle;
    if (ctrlRef.current) {
      ctrlRef.current.setEyeStyle(eyeStyle);
    }
  }, [eyeStyle]);

  useEffect(() => {
    equippedRef.current = equipped;
    colorOverridesRef.current = colorOverrides;
    if (ctrlRef.current) {
      ctrlRef.current.setCosmetics(equipped, colorOverrides);
    }
  }, [equipped, colorOverrides]);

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
    if (!activeRef.current && ctrlRef.current) {
      yawRef.current = targetYawRef.current;
      pitchRef.current = targetPitchRef.current;
      ctrlRef.current.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
      ctrlRef.current.renderOnce();
    }
  }, [yawDeg, pitchDeg]);

  useEffect(() => {
    characterIdRef.current = characterId;
  }, [characterId]);

  useEffect(() => {
    showSocketsRef.current = showSockets;
    paperCutoutRef.current = paperCutout;
    if (ctrlRef.current) {
      ctrlRef.current.setStyle({
        showSockets,
        backgroundHex: 'transparent',
        showGroundShadow: true,
        paperCutout,
      });
      if (!activeRef.current) ctrlRef.current.renderOnce();
    }
  }, [showSockets, paperCutout]);

  useEffect(() => {
    sizeRef.current = size;
    zoomRef.current = size < 140 ? 0.94 : 1.04;
    if (ctrlRef.current && Platform.OS === 'web') {
      const dim = Math.max(96, Math.round(size));
      ctrlRef.current.resize(dim, dim);
      ctrlRef.current.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
      if (!activeRef.current) ctrlRef.current.renderOnce();
    }
  }, [size]);

  // Mount ONE shared Three.js WebGL controller lazily on Web (never destroys/recreates WebGL contexts on fighter swap!)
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
        const { AxolotlToonController: CtrlClass, DEFAULT_TOON_STYLE } = await import(
          '@/three/threeRenderersBundle'
        );
        if (cancelled) return;

        const ctrl = new CtrlClass(
          canvas,
          {
            ...DEFAULT_TOON_STYLE,
            backgroundHex: 'transparent',
            showGroundShadow: true,
            showSockets: showSocketsRef.current,
            paperCutout: paperCutoutRef.current,
          },
          characterIdRef.current,
          { preserveDrawingBuffer: false }
        );
        ctrlRef.current = ctrl;

        const syncCanvasSize = () => {
          const rect = canvas.getBoundingClientRect();
          const measured = Math.round(Math.min(rect.width || 0, rect.height || 0));
          // Use measured viewport size once laid out (>= 48px) so rotation shrink updates cleanly,
          // while falling back to the latest `sizeRef.current` during initial 0px / scale-in frames.
          const targetDim =
            measured >= 48 ? Math.max(96, measured) : Math.max(96, Math.round(sizeRef.current));
          ctrl.resize(targetDim, targetDim);
        };
        syncCanvasSize();

        if (typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(() => {
            if (!cancelled && ctrlRef.current) {
              syncCanvasSize();
              if (!activeRef.current) ctrlRef.current.renderOnce();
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
    // Single WebGL context for component lifetime (re-inits cleanly on contextNonce after Android webglcontextrestored).
  }, [contextNonce]);

  // Load or swap the active fighter's GLB cleanly on the SAME WebGL context whenever characterId or track changes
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

    const loadActiveCharacter = async () => {
      try {
        const glbUrl = await resolveCharacter3DGlbUrl(characterId, track);
        if (cancelled) return;
        await ctrl.loadGlb(glbUrl, characterId);
        if (cancelled) return;

        ctrl.setStyle({
          showSockets: showSocketsRef.current,
          backgroundHex: 'transparent',
          showGroundShadow: true,
          paperCutout: paperCutoutRef.current,
        });
        ctrl.setEyeStyle(eyeStyleRef.current);
        ctrl.setEmotion(emotionRef.current);
        ctrl.setCosmetics(equippedRef.current, colorOverridesRef.current);
        ctrl.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
        ctrl.playClip(clipRef.current, 0);
        ctrl.renderOnce();
        hasLoadedOnceRef.current = true;
        setLoadedCharId(characterId);
        setIsSwitching(false);
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        setIsSwitching(false);
        setErrMsg(err instanceof Error ? err.message : String(err));
        setStatus('error');
      }
    };

    void loadActiveCharacter();

    return () => {
      cancelled = true;
    };
  }, [ctrlReady, characterId, track, contextNonce]);

  // Strictly active-gated WebGL frame loop (zero CPU when closed/backgrounded or while WebGL context is lost; single-pass silky 120Hz orbit!)
  useEffect(() => {
    if (Platform.OS !== 'web' || status !== 'ready' || !active || contextLost) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const ctrl = ctrlRef.current;
      if (!ctrl || !activeRef.current || contextLostRef.current) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (autoSpinRef.current && !dragRef.current.active) {
        targetYawRef.current += dt * 44;
      } else if (!dragRef.current.active) {
        // Silky iOS flick inertia when user releases a thumb swipe
        if (Math.abs(velYawRef.current) > 0.35 || Math.abs(velPitchRef.current) > 0.2) {
          inertiaActiveRef.current = true;
          targetYawRef.current += velYawRef.current * dt;
          targetPitchRef.current = Math.max(-28, Math.min(28, targetPitchRef.current + velPitchRef.current * dt));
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

      // Ultra-snappy exponential micro-jitter filter (kills raw capacitive touch jitter with ~36ms response)
      const smooth = 1 - Math.exp(-28 * dt);
      yawRef.current += (targetYawRef.current - yawRef.current) * smooth;
      pitchRef.current += (targetPitchRef.current - pitchRef.current) * smooth;

      ctrl.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
      ctrl.update(dt);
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

  const beginDrag = useCallback((x: number, y: number, touchId: number | null, degPerPx = 1.15) => {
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
  }, [commitOrbitToParent]);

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
      // Smoothly track release angular velocity (clamped to prevent wild flick jumps)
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

  // Native non-passive iOS Safari / mobile touch handlers -> ZERO scroll fighting & ZERO double-firing!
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
      // Compute sensitivity ONCE on touchstart (zero synchronous DOM reflow during 120Hz touchmove!)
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

  const dim = Math.max(96, Math.round(size));

  if (Platform.OS !== 'web') {
    return (
      <View
        testID={testID}
        style={[st.fallbackBox, { width: dim, height: dim }]}
      >
        <Text style={st.fallbackTitle}>3D Track A</Text>
        <Text style={st.fallbackSub}>WebGL preview runs on Web</Text>
      </View>
    );
  }

  return (
    <View testID={testID} style={[st.canvasWrap, { width: dim, height: dim }]}>
      <canvas
        ref={canvasRef}
        width={dim}
        height={dim}
        data-testid={`${testID}-canvas`}
        data-character={characterId}
        data-loaded-character={loadedCharId ?? ''}
        data-status={status}
        data-equipped-count={String(equipped ? Object.values(equipped).filter(Boolean).length : 0)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: 'grab',
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      />
      {status === 'loading' && (
        <View style={st.overlay} pointerEvents="none">
          <Text style={st.overlayText}>Loading 3D…</Text>
        </View>
      )}
      {status === 'ready' && isSwitching && (
        <View style={st.switchingPill} pointerEvents="none">
          <Text style={st.switchingText}>Loading…</Text>
        </View>
      )}
      {status === 'error' && (
        <View style={st.overlay} testID={`${testID}-error`}>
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
              <Text style={st.fallback2dText}>Use 2D View</Text>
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
  overlay: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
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
  errorText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#B91C1C',
  },
  errorDetail: {
    fontSize: 9.5,
    color: MOCHI_INK,
    textAlign: 'center',
  },
  fallback2dBtn: {
    marginTop: 6,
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
    fontWeight: '700',
    color: MOCHI_INK,
    opacity: 0.72,
    textAlign: 'center',
  },
});
