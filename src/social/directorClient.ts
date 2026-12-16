/**
 * Client for TrioEvo Director's Cut Async Video Renderer (Cloudflare / R2 / Local Mac).
 */
import { toFriendlyError } from '@/utils/friendlyError';
import {
  DIRECTOR_VIDEO_HEIGHT, DIRECTOR_VIDEO_WIDTH, normalizeDirectorDuration, type DirectorDurationSec,
  type DirectorJobCreateResponse, type DirectorJobStage, type DirectorJobStatus, type DirectorRenderRequest,
} from '../director/protocol';
import { ensureSocialProfile } from './client';
import { canDeliverVideoOnPlatform, isAbortError, makeAbortError, readResponseErrorMessage, resolveRendererEndpoint } from './delivery';
import { SocialProfileStorage } from './profile';
import { deliverVideoBlob, type HighlightVideoResult } from './videoCapture';

export const DIRECTOR_DEFAULT_POLL_INTERVAL_MS = 1200;
const DIRECTOR_DEFAULT_MAX_WAIT_MS = 10 * 60 * 1000;
const MAX_CONSECUTIVE_POLL_ERRORS = 3;

export interface DirectorRenderClientOptions {
  rendererUrl?: string | null; serverBaseUrl?: string | null; authToken?: string | null; fileBaseName?: string;
  skipDelivery?: boolean; onProgress?: (job: DirectorJobStatus) => void;
  pollIntervalMs?: number; maxWaitMs?: number; signal?: AbortSignal;
  fetchImpl?: typeof fetch; sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface DirectorRenderClientResult extends HighlightVideoResult {
  job?: DirectorJobStatus; durationSec?: DirectorDurationSec;
  width?: number; height?: number; fps?: number; renderMs?: number;
  cacheStatus?: string | null; cacheHit?: boolean;
}

function normalizeDirectorJobsUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/director/jobs') || trimmed.endsWith('/social/director/jobs')) return trimmed;
  if (trimmed.endsWith('/social/clips/render')) return `${trimmed.slice(0, -'/social/clips/render'.length)}/social/director/jobs`;
  if (trimmed.endsWith('/render')) return `${trimmed.slice(0, -'/render'.length)}/director/jobs`;
  return `${trimmed}/director/jobs`;
}

export const resolveDirectorJobsEndpoint = (options?: { rendererUrl?: string | null; serverBaseUrl?: string | null }): string =>
  resolveRendererEndpoint({
    rendererUrl: options?.rendererUrl, serverBaseUrl: options?.serverBaseUrl,
    queryParams: ['directorRenderer', 'clipRenderer'],
    envKeys: ['EXPO_PUBLIC_DIRECTOR_RENDER_URL', 'EXPO_PUBLIC_CLIP_RENDER_URL'],
    normalize: normalizeDirectorJobsUrl, defaultPath: '/social/director/jobs',
  });

export function resolveDirectorSubUrl(
  jobsEndpoint: string, returnedUrl: string | undefined | null, fallbackJobId: string, suffix: '' | '/video' = '',
): string {
  const cleanJobsBase = jobsEndpoint.replace(/\/+$/, '');
  const fallback = `${cleanJobsBase}/${encodeURIComponent(fallbackJobId)}${suffix}`;
  const trimmed = returnedUrl?.trim();
  if (!trimmed) return fallback;
  try {
    const baseOrigin = new URL(cleanJobsBase).origin;
    if (/^https?:\/\//i.test(trimmed)) {
      const target = new URL(trimmed);
      return target.origin === baseOrigin ? target.toString() : fallback;
    }
    if (cleanJobsBase.endsWith('/social/director/jobs') && trimmed.startsWith('/director/jobs/')) return `${baseOrigin}/social${trimmed}`;
    const resolved = new URL(trimmed, `${baseOrigin}/`);
    return resolved.origin === baseOrigin ? resolved.toString() : fallback;
  } catch { return fallback; }
}

export function formatDirectorStageLabel(job: Pick<DirectorJobStatus, 'status' | 'progress' | 'stageLabel' | 'cacheHit'>): string {
  if (job.stageLabel?.trim()) return job.stageLabel;
  const pct = Math.max(0, Math.min(100, Math.round((job.progress || 0) * 100)));
  const stageMap: Record<DirectorJobStage, string> = {
    queued: "Queuing Director's Cut…", analyzing: 'Analyzing moves…', scripting: 'Writing breakdown…',
    voicing: 'Recording narrator…', mixing: 'Mixing soundtrack…',
    rendering: pct > 0 ? `Rendering ${pct}%…` : 'Rendering video…',
    done: job.cacheHit ? 'Ready (cached)!' : "Director's Cut ready!", error: "Director's Cut failed.",
  };
  return stageMap[job.status] ?? "Rendering Director's Cut…";
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(makeAbortError());
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => { clearTimeout(timer); reject(makeAbortError()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const dirResult = (channel: 'failed' | 'cancelled' | 'unsupported', message: string, job?: DirectorJobStatus): DirectorRenderClientResult =>
  ({ ok: false, supported: channel !== 'unsupported', channel, ...(job ? { job } : {}), message });

const readDirectorError = (res: Response, fallback: string) =>
  readResponseErrorMessage(res, fallback, { rateLimitLabel: "Director's Cut" });

async function safeDirectorFetch(
  fetcher: typeof fetch, url: string, init: RequestInit, signal: AbortSignal | undefined, netErrPrefix: string, job?: DirectorJobStatus,
): Promise<{ ok: true; res: Response } | { ok: false; result: DirectorRenderClientResult }> {
  try {
    return { ok: true, res: await fetcher(url, { ...init, signal }) };
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) return { ok: false, result: dirResult('cancelled', "Director's Cut cancelled.", job) };
    return { ok: false, result: dirResult('failed', toFriendlyError(err, `${netErrPrefix} — check your internet and try again.`), job) };
  }
}

export async function renderAndDeliverDirectorsCut(
  request: DirectorRenderRequest, options: DirectorRenderClientOptions = {},
): Promise<DirectorRenderClientResult> {
  if (options.signal?.aborted) return dirResult('cancelled', "Director's Cut cancelled.");
  if (!options.skipDelivery && !canDeliverVideoOnPlatform()) {
    return dirResult('unsupported', "Director's Cut MP4 download is available on Web — use Share Link to share this replay on mobile.");
  }
  const fetcher = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') return dirResult('unsupported', "Director's Cut needs an internet connection on this device.");

  const sleep = options.sleepImpl ?? abortableSleep;
  const pollIntervalMs = Math.max(50, options.pollIntervalMs ?? DIRECTOR_DEFAULT_POLL_INTERVAL_MS);
  const maxWaitMs = Math.max(5_000, options.maxWaitMs ?? DIRECTOR_DEFAULT_MAX_WAIT_MS);
  const durationSec = normalizeDirectorDuration(request.durationSec);
  const jobsEndpoint = resolveDirectorJobsEndpoint(options);
  const fileBaseName = options.fileBaseName ?? `trioevo-directors-cut-${request.replayId ?? request.build?.levelId ?? request.mode ?? 'run'}-${durationSec}s`;

  let token = options.authToken?.trim() || SocialProfileStorage.load()?.token || null;
  if (!token && !options.fetchImpl) {
    const ensured = await ensureSocialProfile(request.build?.fighter, undefined, { serverBaseUrl: options.serverBaseUrl }).catch(() => null);
    token = ensured?.token ?? null;
  }
  const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

  const createdFetch = await safeDirectorFetch(
    fetcher, jobsEndpoint,
    { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders }, body: JSON.stringify({ ...request, durationSec }) },
    options.signal, "Could not reach Director's Cut renderer",
  );
  if (!createdFetch.ok) return createdFetch.result;
  const createRes = createdFetch.res;
  if (!createRes.ok) return dirResult('failed', await readDirectorError(createRes, "Couldn't start Director's Cut right now — try again in a moment."));
  if ((createRes.headers.get('Content-Type') || '').includes('video/mp4')) {
    return finalizeVideoResponse(createRes, { durationSec, fileBaseName, skipDelivery: options.skipDelivery });
  }

  let created: DirectorJobCreateResponse;
  try { created = (await createRes.json()) as DirectorJobCreateResponse; }
  catch { return dirResult('failed', "Couldn't start Director's Cut — please try again."); }
  if (!created?.job?.jobId) return dirResult('failed', "Couldn't start Director's Cut — please try again.");

  let job: DirectorJobStatus = created.job;
  const pollUrl = resolveDirectorSubUrl(jobsEndpoint, created.pollUrl, job.jobId, '');
  const videoUrl = resolveDirectorSubUrl(jobsEndpoint, created.videoUrl, job.jobId, '/video');
  options.onProgress?.(job);

  const startedAt = Date.now();
  let consecutivePollErrors = 0;

  while (job.status !== 'done' && job.status !== 'error') {
    if (options.signal?.aborted) return dirResult('cancelled', "Director's Cut cancelled.", job);
    if (Date.now() - startedAt > maxWaitMs) return dirResult('failed', "Director's Cut timed out while rendering.", job);
    try { await sleep(pollIntervalMs, options.signal); }
    catch (err) {
      if (isAbortError(err) || options.signal?.aborted) return dirResult('cancelled', "Director's Cut cancelled.", job);
      throw err;
    }

    const pollFetch = await safeDirectorFetch(fetcher, pollUrl, { method: 'GET' }, options.signal, "Lost connection while rendering Director's Cut", job);
    if (!pollFetch.ok) {
      if (pollFetch.result.channel === 'cancelled' || ++consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) return pollFetch.result;
      continue;
    }
    const pollRes = pollFetch.res;
    if (!pollRes.ok) {
      if (pollRes.status >= 500 && ++consecutivePollErrors < MAX_CONSECUTIVE_POLL_ERRORS) continue;
      return dirResult('failed', await readDirectorError(pollRes, "Couldn't check Director's Cut progress — please try again."), job);
    }

    consecutivePollErrors = 0;
    try {
      const parsed = (await pollRes.json()) as DirectorJobStatus | { job: DirectorJobStatus };
      const nextJob = 'job' in parsed && parsed.job ? parsed.job : (parsed as DirectorJobStatus);
      if (nextJob && typeof nextJob.status === 'string') { job = nextJob; options.onProgress?.(job); }
    } catch {
      if (++consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) return dirResult('failed', "Lost track of your Director's Cut video — please try again.", job);
    }
  }

  if (job.status === 'error') return dirResult('failed', toFriendlyError(job.error, "Director's Cut couldn't finish — please try again."), job);

  const videoFetch = await safeDirectorFetch(fetcher, videoUrl, { method: 'GET' }, options.signal, "Couldn't download Director's Cut video", job);
  if (!videoFetch.ok) return videoFetch.result;
  if (!videoFetch.res.ok) return dirResult('failed', await readDirectorError(videoFetch.res, "Couldn't download Director's Cut video — please try again."), job);
  return finalizeVideoResponse(videoFetch.res, { job, durationSec: job.durationSec ?? durationSec, fileBaseName, skipDelivery: options.skipDelivery });
}

async function finalizeVideoResponse(
  res: Response, meta: { job?: DirectorJobStatus; durationSec: DirectorDurationSec; fileBaseName: string; skipDelivery?: boolean },
): Promise<DirectorRenderClientResult> {
  const blob = await res.blob();
  if (!blob || blob.size === 0) return dirResult('failed', "Server returned an empty Director's Cut video.", meta.job);

  const mimeType = res.headers.get('Content-Type') || 'video/mp4';
  const fps = Number(res.headers.get('X-Director-Fps')) || meta.job?.fps || 30;
  const width = Number(res.headers.get('X-Director-Width')) || meta.job?.width || DIRECTOR_VIDEO_WIDTH;
  const height = Number(res.headers.get('X-Director-Height')) || meta.job?.height || DIRECTOR_VIDEO_HEIGHT;
  const headerDur = Number(res.headers.get('X-Director-Duration-Sec'));
  const durationSec = normalizeDirectorDuration(Number.isFinite(headerDur) && headerDur > 0 ? headerDur : meta.durationSec);
  const renderMs = Number(res.headers.get('X-Director-Render-Ms')) || meta.job?.renderMs || undefined;
  const cacheStatus = res.headers.get('X-Director-Cache');
  const cacheHit = Boolean(meta.job?.cacheHit || cacheStatus?.toUpperCase().includes('HIT'));
  const actualDurationSec = meta.job?.actualDurationMs && meta.job.actualDurationMs > 0 ? meta.job.actualDurationMs / 1000 : durationSec;
  const framesCaptured = Math.max(1, Math.round(actualDurationSec * fps));
  const extra = { job: meta.job, durationSec, width, height, fps, renderMs, cacheStatus, cacheHit };

  if (meta.skipDelivery) {
    return {
      ok: true, supported: true, mimeType, channel: 'download', framesCaptured, blob, ...extra,
      message: `${cacheHit ? 'Ready from cache:' : 'Rendered'} ${durationSec}s Director's Cut (${width}×${height} @ ${fps}fps)!`,
    };
  }
  return { ...(await deliverVideoBlob(blob, mimeType, meta.fileBaseName, framesCaptured)), ...extra };
}
