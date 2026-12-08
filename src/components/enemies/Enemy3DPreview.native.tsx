/**
 * Native (iOS & Android) lightweight stub for `Enemy3DPreview`.
 *
 * 3D WebGL enemy preview runs exclusively on Web (`Enemy3DPreview.tsx`).
 * Keeping this `.native.tsx` module completely free of `@/three/*` and
 * `assets/3d/enemies/*.glb` imports ensures Metro strips unused WebGL GLB assets
 * and Three.js from iOS IPA and Android AAB production bundles.
 */
import React from 'react';

export type Enemy3DFamily = 'rodents' | 'beasts' | 'winged' | 'reptiles' | 'bosses';

export type Enemy3DClipId =
  | 'neutral'
  | 'idle'
  | 'windup'
  | 'attack'
  | 'hurt'
  | 'defeat'
  | 'sleepy';

export interface Enemy3DTelemetry {
  triangles: number;
  vertices: number;
  bones: number;
  clips: string[];
  drawCalls: number;
}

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

export function getClipsForEnemy3D(naturallySleepy: boolean): readonly Enemy3DClipMeta[] {
  return naturallySleepy ? ALL_ENEMY_3D_CLIPS : ENEMY_3D_CLIPS;
}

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
  active: boolean;
  yawDeg: number;
  pitchDeg: number;
  autoSpin: boolean;
  size: number;
  zoom?: number;
  backgroundHex?: string;
  showOutlines?: boolean;
  outlinePx?: number;
  wireframe?: boolean;
  showGroundShadow?: boolean;
  paused?: boolean;
  seekNormT?: number | null;
  showStageBackdrop?: boolean;
  onOrbitChange: (yawDeg: number, pitchDeg: number) => void;
  onTap?: () => void;
  onFallbackTo2D?: () => void;
  onTelemetry?: (telemetry: Enemy3DTelemetry | null) => void;
  onFrameMetrics?: (fps: number, frameMs: number, normT: number) => void;
  onZoomChange?: (nextZoom: number) => void;
  testID?: string;
}

export const Enemy3DPreview: React.FC<Enemy3DPreviewProps> = () => null;

export default Enemy3DPreview;
