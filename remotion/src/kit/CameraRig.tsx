import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';

export interface CameraImpactHit {
  /** Frame (relative to this CameraRig's sequence) when impact occurs. */
  atFrame: number;
  /** Shake amplitude in pixels (e.g. `14` crisp hit, `28` massive KO smash). */
  intensity: number;
  /** Shake duration in frames (default: ~14 frames at 60fps). */
  durationFrames?: number;
}

export interface CameraRigProps {
  /** Zoom scale (`1` = neutral, `1.12` = tactical close-up). */
  zoom?: number;
  /** Horizontal pan in px. */
  panX?: number;
  /** Vertical pan in px. */
  panY?: number;
  /** Subtle Dutch tilt in degrees. */
  tiltDeg?: number;
  /** Transform origin CSS string (default: `'50% 50%'`). */
  origin?: string;
  /** Deterministic impact shake impulses triggered at exact beat frames. */
  impacts?: readonly CameraImpactHit[];
  children: React.ReactNode;
}

/**
 * Pure deterministic 2.5D Camera Rig with spring-smooth pan/zoom/tilt + directional impact screen-shake.
 * Zero state, zero `requestAnimationFrame` — 100% pure math from `useCurrentFrame()`.
 */
export const CameraRig: React.FC<CameraRigProps> = ({
  zoom = 1,
  panX = 0,
  panY = 0,
  tiltDeg = 0,
  origin = '50% 50%',
  impacts = [],
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  let shakeX = 0;
  let shakeY = 0;
  let shakeRot = 0;

  for (let i = 0; i < impacts.length; i++) {
    const hit = impacts[i];
    const dt = frame - hit.atFrame;
    const dur = hit.durationFrames ?? Math.max(8, Math.round(fps * 0.28));
    if (dt >= 0 && dt < dur) {
      const progress = dt / dur;
      // Exponentially decaying high-frequency comic impact tremor
      const decay = Math.pow(1 - progress, 2.1);
      const seed = (i + 1) * 17.3;
      const t = (dt / fps) * 60;
      shakeX += Math.sin(t * 2.4 + seed) * hit.intensity * decay;
      shakeY += Math.cos(t * 3.1 + seed * 0.7) * hit.intensity * 0.78 * decay;
      shakeRot += Math.sin(t * 2.0 + seed * 1.3) * (hit.intensity * 0.07) * decay;
    }
  }

  const totalX = panX + shakeX;
  const totalY = panY + shakeY;
  const totalRot = tiltDeg + shakeRot;

  return (
    <AbsoluteFill
      style={{
        transformOrigin: origin,
        transform: `translate3d(${totalX.toFixed(2)}px, ${totalY.toFixed(2)}px, 0) scale(${zoom.toFixed(4)}) rotate(${totalRot.toFixed(2)}deg)`,
        willChange: 'transform',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
