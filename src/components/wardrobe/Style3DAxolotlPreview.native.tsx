/**
 * Native (iOS & Android) lightweight stub for `Style3DAxolotlPreview`.
 *
 * 3D WebGL character preview runs exclusively on Web (`Style3DAxolotlPreview.tsx`).
 * Keeping this `.native.tsx` module free of `@/three/*` and `assets/3d/*.glb`
 * imports ensures Metro strips ~48 MB of unused WebGL GLB assets and Three.js
 * from iOS IPA and Android AAB production bundles.
 */
import React from 'react';
import type { EyeStyleId, RigCharacterId, RigEmotionId } from '@/rig/types';

export type ThreeDTrackId = 'track_a';
export type AxolotlCoreClipId = 'idle' | 'attack' | 'cheer' | 'hurt' | 'sleepy' | 'neutral';
export type AxolotlEmoteClipId =
  | 'victory_boogie'
  | 'cool_shades_flex'
  | 'happy_zoomies_spin'
  | 'counter_stance'
  | 'muscle_flex'
  | 'dramatic_oops'
  | 'hero_bow'
  | 'bouncy_vibe';
export type AxolotlClipId = AxolotlCoreClipId | AxolotlEmoteClipId;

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
    description: 'Headless Blender 5.3 + 2D-cel shader (14 clips · 23 faces · 10 eyes)',
    available: false,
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
  equipped?: Record<string, unknown>;
  colorOverrides?: Record<string, unknown>;
  clip: AxolotlClipId;
  emotion?: RigEmotionId | null;
  eyeStyle?: EyeStyleId;
  track: ThreeDTrackId;
  active: boolean;
  yawDeg: number;
  pitchDeg: number;
  autoSpin: boolean;
  showSockets: boolean;
  size: number;
  onOrbitChange: (yawDeg: number, pitchDeg: number) => void;
  onTap?: () => void;
  onFallbackTo2D?: () => void;
  testID?: string;
}

export const Style3DAxolotlPreview: React.FC<Style3DAxolotlPreviewProps> = () => null;
