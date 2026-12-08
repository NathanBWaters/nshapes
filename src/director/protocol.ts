/**
 * TrioEvo Director's Cut — Shared Request, Job Lifecycle, Cache & Format Protocol.
 *
 * Pure TypeScript (zero React Native / DOM / Node dependencies) shared 1:1 between:
 *  - Client (`src/social/directorClient.ts` & `ReplayTheaterModal.tsx`)
 *  - Shared Match Analyzer & Gemini Director (`src/director/*`)
 *  - Pure Remotion Studio & Renderer (`remotion/*`)
 *  - Cloudflare Worker + Dual Local/Cloud Container (`workers/clip-renderer/*` & `workers/coop-room/*`)
 */
import type {
  FrozenWardrobeSnapshot,
  SocialBuildSnapshot,
  SocialReplayBundle,
  SocialRunMode,
  SocialRunStats,
} from '../social/protocol';

/** Supported Director's Cut editorial length presets (seconds). */
export type DirectorDurationSec = 30 | 60 | 120;

export const DIRECTOR_DURATIONS: readonly DirectorDurationSec[] = [30, 60, 120] as const;

/** Fixed 9:16 Full HD vertical output exclusively tuned for TikTok, Instagram Reels & YouTube Shorts. */
export const DIRECTOR_VIDEO_WIDTH = 1080;
export const DIRECTOR_VIDEO_HEIGHT = 1920;
export const DIRECTOR_LOCAL_DEFAULT_FPS = 60;
export const DIRECTOR_CLOUD_DEFAULT_FPS = 30;
export const DIRECTOR_SCHEMA_VERSION = 1;

/** Safe-zone pixel insets (1080×1920) preventing TikTok / Reels / Shorts UI buttons & caption overlap. */
export const DIRECTOR_SAFE_ZONE = {
  top: 144,
  bottom: 336,
  left: 44,
  right: 136,
} as const;

export interface DirectorRecordedMeta {
  posthogUuid?: string;
  floor?: number;
  act?: number;
  nodeKind?: string;
  parries?: number;
  perfectParries?: number;
  evolutionsTriggered?: number;
  scalingPassive?: string;
  spireWeaponLevels?: Record<string, number>;
  leaderboardRank?: number;
  leaderboardNote?: string;
}

export interface DirectorRenderRequest {
  replayBundle: SocialReplayBundle;
  replayId?: string | null;
  displayName?: string;
  mode?: SocialRunMode;
  stars?: number;
  won?: boolean;
  stats?: SocialRunStats;
  build?: SocialBuildSnapshot;
  wardrobe?: FrozenWardrobeSnapshot | null;
  /** Target video length preset: `30` (Viral Hook), `60` (TikTok Masterclass), or `120` (Full Breakdown). */
  durationSec?: DirectorDurationSec;
  /** Output FPS (`60` local default, `30` Cloudflare default; `?fps=60` overrides cloud). */
  fps?: 30 | 60;
  /** Optional authentic run metadata (e.g. PostHog / Leaderboard context for Summit rounds). */
  recordedMeta?: DirectorRecordedMeta | null;
  /** Skip live Gemini calls and use deterministic script/voice fallback (tests / offline dev). */
  offlineFallback?: boolean;
}

export type DirectorJobStage =
  | 'queued'
  | 'analyzing'
  | 'scripting'
  | 'voicing'
  | 'mixing'
  | 'rendering'
  | 'done'
  | 'error';

export interface DirectorJobStatus {
  jobId: string;
  status: DirectorJobStage;
  /** Progress fraction `0..1`. */
  progress: number;
  /** Human-readable live stage label shown in-app and CLI. */
  stageLabel: string;
  durationSec: DirectorDurationSec;
  fps: 30 | 60;
  width: number;
  height: number;
  cacheKey: string;
  cacheHit?: boolean;
  /** Present when `status === 'done'`. */
  videoPath?: string;
  videoBytes?: number;
  actualDurationMs?: number;
  renderMs?: number;
  /** Present when `status === 'error'`. */
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface DirectorJobCreateResponse {
  job: DirectorJobStatus;
  pollUrl: string;
  videoUrl: string;
}

export const DIRECTOR_RATE_LIMIT = {
  maxUncachedPerWindow: 5,
  windowMs: 60 * 60 * 1000, // 5 uncached renders per hour per IP
} as const;

export function normalizeDirectorDuration(raw?: number | string | null): DirectorDurationSec {
  const n = Number(raw);
  if (n === 30) return 30;
  if (n === 120) return 120;
  return 60;
}

export function normalizeDirectorFps(
  raw?: number | string | null,
  mode: 'local' | 'cloudflare' = 'local',
): 30 | 60 {
  const n = Number(raw);
  if (n === 60) return 60;
  if (n === 30) return 30;
  return mode === 'cloudflare' ? DIRECTOR_CLOUD_DEFAULT_FPS : DIRECTOR_LOCAL_DEFAULT_FPS;
}

/** Deterministic Edge/Container/R2 cache key for Director's Cut MP4 artifacts. */
export function buildDirectorCacheKey(params: {
  replayId?: string | null;
  contentHash?: string;
  durationSec: DirectorDurationSec;
  fps: 30 | 60;
}): string {
  const rawId = params.replayId?.trim()
    ? params.replayId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase()
    : params.contentHash?.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'RUN';
  return `director-v${DIRECTOR_SCHEMA_VERSION}-${rawId}-${params.durationSec}s-${DIRECTOR_VIDEO_WIDTH}x${DIRECTOR_VIDEO_HEIGHT}-${params.fps}fps.mp4`;
}
