/** TrioEvo Director's Cut — Shared Request, Job Lifecycle, Cache & Format Protocol. */
import type {
  FrozenWardrobeSnapshot, SocialBuildSnapshot, SocialReplayBundle, SocialRunMode, SocialRunStats,
} from '../social/protocol';

export type DirectorDurationSec = 30 | 60 | 120;
export const DIRECTOR_DURATIONS: readonly DirectorDurationSec[] = [30, 60, 120] as const;
export const DIRECTOR_VIDEO_WIDTH = 1080;
export const DIRECTOR_VIDEO_HEIGHT = 1920;
export const DIRECTOR_LOCAL_DEFAULT_FPS = 60;
export const DIRECTOR_CLOUD_DEFAULT_FPS = 30;
export const DIRECTOR_SCHEMA_VERSION = 1;
export const DIRECTOR_SAFE_ZONE = { top: 144, bottom: 336, left: 44, right: 136 } as const;
export const DIRECTOR_RATE_LIMIT = { maxUncachedPerWindow: 5, windowMs: 60 * 60 * 1000 } as const;

export interface DirectorRecordedMeta {
  posthogUuid?: string;
  floor?: number; act?: number; nodeKind?: string;
  parries?: number; perfectParries?: number; evolutionsTriggered?: number;
  scalingPassive?: string;
  spireWeaponLevels?: Record<string, number>;
  leaderboardRank?: number; leaderboardNote?: string;
}

export interface DirectorRenderRequest {
  replayBundle: SocialReplayBundle;
  replayId?: string | null;
  displayName?: string;
  mode?: SocialRunMode;
  stars?: number; won?: boolean;
  stats?: SocialRunStats;
  build?: SocialBuildSnapshot;
  wardrobe?: FrozenWardrobeSnapshot | null;
  durationSec?: DirectorDurationSec;
  fps?: 30 | 60;
  recordedMeta?: DirectorRecordedMeta | null;
  offlineFallback?: boolean;
}

export type DirectorJobStage =
  | 'queued' | 'analyzing' | 'scripting' | 'voicing' | 'mixing' | 'rendering' | 'done' | 'error';

export interface DirectorJobStatus {
  jobId: string; status: DirectorJobStage;
  progress: number; stageLabel: string;
  durationSec: DirectorDurationSec; fps: 30 | 60;
  width: number; height: number;
  cacheKey: string; cacheHit?: boolean;
  videoPath?: string; videoBytes?: number;
  actualDurationMs?: number; renderMs?: number;
  error?: string;
  createdAt: number; updatedAt: number;
}

export interface DirectorJobCreateResponse {
  job: DirectorJobStatus;
  pollUrl: string;
  videoUrl: string;
}

export function normalizeDirectorDuration(raw?: number | string | null): DirectorDurationSec {
  const n = Number(raw);
  return n === 30 || n === 120 ? n : 60;
}

export function normalizeDirectorFps(raw?: number | string | null, mode: 'local' | 'cloudflare' = 'local'): 30 | 60 {
  const n = Number(raw);
  if (n === 60 || n === 30) return n;
  return mode === 'cloudflare' ? DIRECTOR_CLOUD_DEFAULT_FPS : DIRECTOR_LOCAL_DEFAULT_FPS;
}

/** Deterministic Edge/Container/R2 cache key mirrored in `workers/clip-renderer/container/directorJobs.mjs`. */
export function buildDirectorCacheKey(params: {
  replayId?: string | null; contentHash?: string; durationSec: DirectorDurationSec; fps: 30 | 60;
}): string {
  const safeReplay = params.replayId?.trim()
    ? params.replayId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24)
    : '';
  const safeHash = params.contentHash?.trim()
    ? params.contentHash.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
    : '';
  const rawId = safeReplay && safeHash
    ? `${safeReplay}-${safeHash}`
    : safeHash || safeReplay || 'RUN';
  return `director-v${DIRECTOR_SCHEMA_VERSION}-${rawId}-${params.durationSec}s-${DIRECTOR_VIDEO_WIDTH}x${DIRECTOR_VIDEO_HEIGHT}-${params.fps}fps.mp4`;
}
