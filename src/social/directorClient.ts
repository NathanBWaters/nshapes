/**
 * Client for TrioEvo Director's Cut Async Video Renderer
 * (Cloudflare Container / Edge Cache / R2 / Local Mac).
 *
 * Resolution priority for the jobs endpoint:
 *  1. Explicit `rendererUrl` option (tests / dev / Mac direct)
 *  2. Browser query param `?directorRenderer=...` or `?clipRenderer=...`
 *  3. `EXPO_PUBLIC_DIRECTOR_RENDER_URL` or `EXPO_PUBLIC_CLIP_RENDER_URL` env var
 *  4. Default: `${resolveSocialHttpBaseUrl(serverBaseUrl)}/social/director/jobs`
 *     (the SocialHub Cloudflare Worker proxy, which routes to `clip-renderer`,
 *      serves repeat exports directly from Edge Cache / R2, and isolates jobs
 *      deterministically by shard-encoded `jobId`)
 */
import { Platform } from 'react-native';
import {
  DIRECTOR_VIDEO_HEIGHT,
  DIRECTOR_VIDEO_WIDTH,
  normalizeDirectorDuration,
  type DirectorDurationSec,
  type DirectorJobCreateResponse,
  type DirectorJobStage,
  type DirectorJobStatus,
  type DirectorRenderRequest,
} from '../director/protocol';
import { resolveSocialHttpBaseUrl } from './client';
import { deliverVideoBlob, type HighlightVideoResult } from './videoCapture';

export const DIRECTOR_DEFAULT_POLL_INTERVAL_MS = 1200;
const DIRECTOR_DEFAULT_MAX_WAIT_MS = 10 * 60 * 1000;
const MAX_CONSECUTIVE_POLL_ERRORS = 3;

export interface DirectorRenderClientOptions {
  /** Optional explicit renderer base URL (e.g. `http://localhost:8788` on Mac). */
  rendererUrl?: string | null;
  /** Optional override for the SocialHub Worker base URL. */
  serverBaseUrl?: string | null;
  /** Output filename base (without `.mp4`). */
  fileBaseName?: string;
  /** Skip browser share/download delivery (useful in automated tests). */
  skipDelivery?: boolean;
  /** Live stage/percentage progress callback invoked on create and every poll tick. */
  onProgress?: (job: DirectorJobStatus) => void;
  /** Polling cadence in milliseconds (default `1200`). */
  pollIntervalMs?: number;
  /** Safety timeout across the full async render lifecycle (default 10 minutes). */
  maxWaitMs?: number;
  /** AbortSignal for cancellation when the modal closes mid-render. */
  signal?: AbortSignal;
  /** Optional custom fetch implementation (unit tests). */
  fetchImpl?: typeof fetch;
  /** Optional custom sleep implementation (instant deterministic unit tests). */
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface DirectorRenderClientResult extends HighlightVideoResult {
  job?: DirectorJobStatus;
  durationSec?: DirectorDurationSec;
  width?: number;
  height?: number;
  fps?: number;
  renderMs?: number;
  cacheStatus?: string | null;
  cacheHit?: boolean;
}

function normalizeDirectorJobsUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/director/jobs') || trimmed.endsWith('/social/director/jobs')) {
    return trimmed;
  }
  if (trimmed.endsWith('/social/clips/render')) {
    return `${trimmed.slice(0, -'/social/clips/render'.length)}/social/director/jobs`;
  }
  if (trimmed.endsWith('/render')) {
    return `${trimmed.slice(0, -'/render'.length)}/director/jobs`;
  }
  return `${trimmed}/director/jobs`;
}

/** Resolve the active `POST .../director/jobs` endpoint URL. */
export function resolveDirectorJobsEndpoint(options?: {
  rendererUrl?: string | null;
  serverBaseUrl?: string | null;
}): string {
  if (options?.rendererUrl && options.rendererUrl.trim()) {
    return normalizeDirectorJobsUrl(options.rendererUrl);
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.search) {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromDirectorQuery = params.get('directorRenderer')?.trim();
      if (fromDirectorQuery) return normalizeDirectorJobsUrl(fromDirectorQuery);
      const fromClipQuery = params.get('clipRenderer')?.trim();
      if (fromClipQuery) return normalizeDirectorJobsUrl(fromClipQuery);
    } catch {
      // ignore malformed query string
    }
  }
  const fromDirectorEnv =
    typeof process !== 'undefined'
      ? process.env?.EXPO_PUBLIC_DIRECTOR_RENDER_URL?.trim()
      : undefined;
  if (fromDirectorEnv) {
    return normalizeDirectorJobsUrl(fromDirectorEnv);
  }
  const fromClipEnv =
    typeof process !== 'undefined'
      ? process.env?.EXPO_PUBLIC_CLIP_RENDER_URL?.trim()
      : undefined;
  if (fromClipEnv) {
    return normalizeDirectorJobsUrl(fromClipEnv);
  }
  const base = resolveSocialHttpBaseUrl(options?.serverBaseUrl);
  return `${base}/social/director/jobs`;
}

/**
 * Resolve a server-returned `pollUrl` or `videoUrl` against `jobsEndpoint`,
 * preserving `/social/director/jobs` prefixes when proxied through `coop-room`.
 */
export function resolveDirectorSubUrl(
  jobsEndpoint: string,
  returnedUrl: string | undefined | null,
  fallbackJobId: string,
  suffix: '' | '/video' = '',
): string {
  const cleanJobsBase = jobsEndpoint.replace(/\/+$/, '');
  const fallback = `${cleanJobsBase}/${encodeURIComponent(fallbackJobId)}${suffix}`;
  if (!returnedUrl || !returnedUrl.trim()) {
    return fallback;
  }
  const trimmed = returnedUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  try {
    const baseParsed = new URL(cleanJobsBase);
    // Preserve `/social/director/jobs` proxy prefix if upstream returned `/director/jobs/...`
    if (
      cleanJobsBase.endsWith('/social/director/jobs') &&
      trimmed.startsWith('/director/jobs/')
    ) {
      return `${baseParsed.origin}/social${trimmed}`;
    }
    return new URL(trimmed, `${baseParsed.origin}/`).toString();
  } catch {
    return fallback;
  }
}

/** Crisp stage text for the ReplayTheaterModal button & status banner. */
export function formatDirectorStageLabel(job: Pick<DirectorJobStatus, 'status' | 'progress' | 'stageLabel' | 'cacheHit'>): string {
  if (job.stageLabel && job.stageLabel.trim().length > 0) {
    return job.stageLabel;
  }
  const pct = Math.max(0, Math.min(100, Math.round((job.progress || 0) * 100)));
  const stageMap: Record<DirectorJobStage, string> = {
    queued: "Queuing Director's Cut…",
    analyzing: 'Analyzing moves…',
    scripting: 'Writing breakdown…',
    voicing: 'Recording narrator…',
    mixing: 'Mixing soundtrack…',
    rendering: pct > 0 ? `Rendering ${pct}%…` : 'Rendering video…',
    done: job.cacheHit ? 'Ready (cached)!' : "Director's Cut ready!",
    error: "Director's Cut failed.",
  };
  return stageMap[job.status] ?? "Rendering Director's Cut…";
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    return Promise.reject(err);
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isAbortError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  if (res.status === 429) {
    const retryAfterRaw = res.headers.get('Retry-After');
    const retrySec = retryAfterRaw ? Number.parseInt(retryAfterRaw, 10) : NaN;
    if (Number.isFinite(retrySec) && retrySec > 0) {
      const mins = Math.max(1, Math.ceil(retrySec / 60));
      return `Hourly Director's Cut limit reached — try again in ${mins}m.`;
    }
    return "Hourly Director's Cut limit reached — try again shortly.";
  }
  try {
    const text = await res.text();
    if (text) {
      try {
        const parsed = JSON.parse(text) as { error?: string };
        if (parsed.error) return parsed.error;
      } catch {
        return text.slice(0, 180);
      }
    }
  } catch {
    // ignore body read errors
  }
  return fallback;
}

/**
 * Start an async TrioEvo Director's Cut render (`30s` / `60s` / `120s`, 1080×1920),
 * poll live stage progress until completion (or instant cache hit), fetch the
 * finished MP4, and deliver it via native Web Share API or direct `.mp4` download.
 */
export async function renderAndDeliverDirectorsCut(
  request: DirectorRenderRequest,
  options: DirectorRenderClientOptions = {},
): Promise<DirectorRenderClientResult> {
  if (options.signal?.aborted) {
    return {
      ok: false,
      supported: true,
      channel: 'cancelled',
      message: "Director's Cut cancelled.",
    };
  }

  const fetcher = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') {
    return {
      ok: false,
      supported: false,
      channel: 'unsupported',
      message: "Network fetch unavailable for Director's Cut rendering.",
    };
  }

  const sleep = options.sleepImpl ?? abortableSleep;
  const pollIntervalMs = Math.max(50, options.pollIntervalMs ?? DIRECTOR_DEFAULT_POLL_INTERVAL_MS);
  const maxWaitMs = Math.max(5_000, options.maxWaitMs ?? DIRECTOR_DEFAULT_MAX_WAIT_MS);
  const durationSec = normalizeDirectorDuration(request.durationSec);
  const jobsEndpoint = resolveDirectorJobsEndpoint({
    rendererUrl: options.rendererUrl,
    serverBaseUrl: options.serverBaseUrl,
  });

  const payload: DirectorRenderRequest = {
    ...request,
    durationSec,
  };

  let createRes: Response;
  try {
    createRes = await fetcher(jobsEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  } catch (err) {
    if (isAbortError(err) || options.signal?.aborted) {
      return {
        ok: false,
        supported: true,
        channel: 'cancelled',
        message: "Director's Cut cancelled.",
      };
    }
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      message:
        err instanceof Error
          ? `Could not reach Director's Cut renderer: ${err.message}`
          : "Could not reach Director's Cut renderer.",
    };
  }

  if (!createRes.ok) {
    const message = await readErrorMessage(
      createRes,
      `Director's Cut request failed (${createRes.status}).`,
    );
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      message,
    };
  }

  const contentType = createRes.headers.get('Content-Type') || '';
  const fileBaseName =
    options.fileBaseName ??
    `trioevo-directors-cut-${request.replayId ?? request.build?.levelId ?? request.mode ?? 'run'}-${durationSec}s`;

  // Fast-path: if an edge proxy returned cached MP4 directly from POST
  if (contentType.includes('video/mp4')) {
    return await finalizeVideoResponse(createRes, {
      durationSec,
      fileBaseName,
      skipDelivery: options.skipDelivery,
    });
  }

  let created: DirectorJobCreateResponse;
  try {
    created = (await createRes.json()) as DirectorJobCreateResponse;
  } catch {
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      message: "Renderer returned invalid Director's Cut job payload.",
    };
  }

  if (!created?.job?.jobId) {
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      message: "Renderer did not return a valid Director's Cut job ID.",
    };
  }

  let job: DirectorJobStatus = created.job;
  const pollUrl = resolveDirectorSubUrl(jobsEndpoint, created.pollUrl, job.jobId, '');
  const videoUrl = resolveDirectorSubUrl(jobsEndpoint, created.videoUrl, job.jobId, '/video');

  options.onProgress?.(job);

  const startedAt = Date.now();
  let consecutivePollErrors = 0;

  while (job.status !== 'done' && job.status !== 'error') {
    if (options.signal?.aborted) {
      return {
        ok: false,
        supported: true,
        channel: 'cancelled',
        job,
        message: "Director's Cut cancelled.",
      };
    }

    if (Date.now() - startedAt > maxWaitMs) {
      return {
        ok: false,
        supported: true,
        channel: 'failed',
        job,
        message: "Director's Cut timed out while rendering.",
      };
    }

    try {
      await sleep(pollIntervalMs, options.signal);
    } catch (err) {
      if (isAbortError(err) || options.signal?.aborted) {
        return {
          ok: false,
          supported: true,
          channel: 'cancelled',
          job,
          message: "Director's Cut cancelled.",
        };
      }
      throw err;
    }

    let pollRes: Response;
    try {
      pollRes = await fetcher(pollUrl, {
        method: 'GET',
        signal: options.signal,
      });
    } catch (err) {
      if (isAbortError(err) || options.signal?.aborted) {
        return {
          ok: false,
          supported: true,
          channel: 'cancelled',
          job,
          message: "Director's Cut cancelled.",
        };
      }
      consecutivePollErrors += 1;
      if (consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
        return {
          ok: false,
          supported: true,
          channel: 'failed',
          job,
          message:
            err instanceof Error
              ? `Lost connection while rendering Director's Cut: ${err.message}`
              : "Lost connection while rendering Director's Cut.",
        };
      }
      continue;
    }

    if (!pollRes.ok) {
      if (pollRes.status >= 500 && consecutivePollErrors + 1 < MAX_CONSECUTIVE_POLL_ERRORS) {
        consecutivePollErrors += 1;
        continue;
      }
      const message = await readErrorMessage(
        pollRes,
        `Director's Cut status check failed (${pollRes.status}).`,
      );
      return {
        ok: false,
        supported: true,
        channel: 'failed',
        job,
        message,
      };
    }

    consecutivePollErrors = 0;
    try {
      const parsed = (await pollRes.json()) as DirectorJobStatus | { job: DirectorJobStatus };
      const nextJob = 'job' in parsed && parsed.job ? parsed.job : (parsed as DirectorJobStatus);
      if (nextJob && typeof nextJob.status === 'string') {
        job = nextJob;
        options.onProgress?.(job);
      }
    } catch {
      consecutivePollErrors += 1;
      if (consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
        return {
          ok: false,
          supported: true,
          channel: 'failed',
          job,
          message: "Director's Cut status response was malformed.",
        };
      }
    }
  }

  if (job.status === 'error') {
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      job,
      message: job.error || "Director's Cut render failed.",
    };
  }

  // Fetch final MP4 artifact
  let videoRes: Response;
  try {
    videoRes = await fetcher(videoUrl, {
      method: 'GET',
      signal: options.signal,
    });
  } catch (err) {
    if (isAbortError(err) || options.signal?.aborted) {
      return {
        ok: false,
        supported: true,
        channel: 'cancelled',
        job,
        message: "Director's Cut cancelled.",
      };
    }
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      job,
      message:
        err instanceof Error
          ? `Could not download Director's Cut video: ${err.message}`
          : "Could not download Director's Cut video.",
    };
  }

  if (!videoRes.ok) {
    const message = await readErrorMessage(
      videoRes,
      `Could not download Director's Cut video (${videoRes.status}).`,
    );
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      job,
      message,
    };
  }

  return await finalizeVideoResponse(videoRes, {
    job,
    durationSec: job.durationSec ?? durationSec,
    fileBaseName,
    skipDelivery: options.skipDelivery,
  });
}

async function finalizeVideoResponse(
  res: Response,
  meta: {
    job?: DirectorJobStatus;
    durationSec: DirectorDurationSec;
    fileBaseName: string;
    skipDelivery?: boolean;
  },
): Promise<DirectorRenderClientResult> {
  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      job: meta.job,
      message: "Server returned an empty Director's Cut video.",
    };
  }

  const mimeType = res.headers.get('Content-Type') || 'video/mp4';
  const fps = Number(res.headers.get('X-Director-Fps')) || meta.job?.fps || 30;
  const width = Number(res.headers.get('X-Director-Width')) || meta.job?.width || DIRECTOR_VIDEO_WIDTH;
  const height = Number(res.headers.get('X-Director-Height')) || meta.job?.height || DIRECTOR_VIDEO_HEIGHT;
  const headerDurationSec = Number(res.headers.get('X-Director-Duration-Sec'));
  const durationSec = normalizeDirectorDuration(
    Number.isFinite(headerDurationSec) && headerDurationSec > 0 ? headerDurationSec : meta.durationSec,
  );
  const renderMs =
    Number(res.headers.get('X-Director-Render-Ms')) || meta.job?.renderMs || undefined;
  const cacheStatus = res.headers.get('X-Director-Cache');
  const cacheHit = Boolean(meta.job?.cacheHit || (cacheStatus && cacheStatus.toUpperCase().includes('HIT')));
  const actualDurationSec =
    meta.job?.actualDurationMs && meta.job.actualDurationMs > 0
      ? meta.job.actualDurationMs / 1000
      : durationSec;
  const framesCaptured = Math.max(1, Math.round(actualDurationSec * fps));

  if (meta.skipDelivery) {
    return {
      ok: true,
      supported: true,
      mimeType,
      channel: 'download',
      framesCaptured,
      blob,
      job: meta.job,
      durationSec,
      width,
      height,
      fps,
      renderMs,
      cacheStatus,
      cacheHit,
      message: cacheHit
        ? `Ready from cache: ${durationSec}s Director's Cut (${width}×${height} @ ${fps}fps)!`
        : `Rendered ${durationSec}s Director's Cut (${width}×${height} @ ${fps}fps)!`,
    };
  }

  const delivered = await deliverVideoBlob(blob, mimeType, meta.fileBaseName, framesCaptured);
  return {
    ...delivered,
    job: meta.job,
    durationSec,
    width,
    height,
    fps,
    renderMs,
    cacheStatus,
    cacheHit,
  };
}
