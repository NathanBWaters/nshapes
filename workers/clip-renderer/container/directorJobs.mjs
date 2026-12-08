/**
 * Dual Local Mac / Cloudflare Container Async Job Server for TrioEvo Director's Cut.
 *
 * Runs identically in BOTH environments:
 *  - Locally on Nathan's Mac (`CLIP_RENDER_MODE=mac`, default 60 FPS)
 *  - Inside a Cloudflare Container (`CLIP_RENDER_MODE=cloudflare`, default 30 FPS)
 *
 * Responsibilities:
 *  - Deterministic cache keys matching `src/director/protocol.ts` (`buildDirectorCacheKey`)
 *  - Bounded memory + disk MP4 cache with instant cache-hit jobs
 *  - Per-IP sliding-window rate limiting (5 uncached renders/hour; cache hits exempt)
 *  - Shard-prefixed `jobId` generation (`s<shard>-<uuid>` / `mac-<uuid>`) so Worker
 *    polling & video fetches ALWAYS route to the exact owning container shard
 *  - Single-flight background pipeline execution streaming live NDJSON stage progress
 *    from `scripts/director-cut.ts`
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const DIRECTOR_VIDEO_WIDTH = 1080;
export const DIRECTOR_VIDEO_HEIGHT = 1920;
export const DIRECTOR_SCHEMA_VERSION = 1;
export const DIRECTOR_LOCAL_DEFAULT_FPS = 60;
export const DIRECTOR_CLOUD_DEFAULT_FPS = 30;
export const DIRECTOR_PROGRESS_PREFIX = 'DIRECTOR_PROGRESS:';

export const DIRECTOR_RATE_LIMIT = Object.freeze({
  maxUncachedPerWindow: 5,
  windowMs: 60 * 60 * 1000,
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function normalizeDirectorDuration(raw) {
  const n = Number(raw);
  if (n === 30) return 30;
  if (n === 120) return 120;
  return 60;
}

export function normalizeDirectorFps(raw, mode = 'mac') {
  const n = Number(raw);
  if (n === 60) return 60;
  if (n === 30) return 30;
  return mode === 'cloudflare' ? DIRECTOR_CLOUD_DEFAULT_FPS : DIRECTOR_LOCAL_DEFAULT_FPS;
}

export function computeDirectorContentHash(body) {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        recordingJson: body?.replayBundle?.recordingJson || '',
        saveSnapshotJson: body?.replayBundle?.saveSnapshotJson || '',
        wardrobe: body?.wardrobe || null,
        displayName: body?.displayName || '',
        mode: body?.mode || '',
        stars: body?.stars ?? null,
        won: body?.won ?? null,
        recordedMeta: body?.recordedMeta || null,
      }),
    )
    .digest('hex')
    .slice(0, 24);
}

/** Mirror of `buildDirectorCacheKey` in `src/director/protocol.ts`. */
export function buildDirectorCacheKey({ replayId, contentHash, durationSec, fps }) {
  const rawId =
    typeof replayId === 'string' && replayId.trim()
      ? replayId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase()
      : (contentHash || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'RUN';
  return `director-v${DIRECTOR_SCHEMA_VERSION}-${rawId}-${durationSec}s-${DIRECTOR_VIDEO_WIDTH}x${DIRECTOR_VIDEO_HEIGHT}-${fps}fps.mp4`;
}

export function encodeDirectorJobId(prefix = 's0', rawId = null) {
  const cleanPrefix = String(prefix || 's0').replace(/[^a-zA-Z0-9]/g, '') || 's0';
  const id = rawId || crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${cleanPrefix}-${id}`;
}

/** Lightweight per-IP sliding-window rate limiter (uncached renders only). */
export function createSlidingWindowRateLimiter({
  maxPerWindow = DIRECTOR_RATE_LIMIT.maxUncachedPerWindow,
  windowMs = DIRECTOR_RATE_LIMIT.windowMs,
  nowFn = () => Date.now(),
} = {}) {
  /** @type {Map<string, number[]>} */
  const buckets = new Map();

  function prune(key, now) {
    const cutoff = now - windowMs;
    const prev = buckets.get(key);
    if (!prev || prev.length === 0) return [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length === 0) buckets.delete(key);
    else buckets.set(key, active);
    return active;
  }

  function normalizeIp(ip) {
    return String(ip || 'unknown')
      .split(',')[0]
      .trim()
      .toLowerCase() || 'unknown';
  }

  return {
    checkAndConsume(ip) {
      const now = nowFn();
      const key = normalizeIp(ip);
      const active = prune(key, now);
      if (active.length >= maxPerWindow) {
        const oldest = active[0];
        const retryAfterMs = Math.max(1000, oldest + windowMs - now);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)),
        };
      }
      active.push(now);
      buckets.set(key, active);
      return {
        allowed: true,
        remaining: Math.max(0, maxPerWindow - active.length),
        retryAfterSec: 0,
      };
    },
    peek(ip) {
      const now = nowFn();
      const key = normalizeIp(ip);
      const active = prune(key, now);
      return {
        used: active.length,
        remaining: Math.max(0, maxPerWindow - active.length),
      };
    },
    reset() {
      buckets.clear();
    },
  };
}

function resolveRepoRoot(explicitRoot) {
  if (explicitRoot) return explicitRoot;
  if (process.env.DIRECTOR_REPO_ROOT) return process.env.DIRECTOR_REPO_ROOT;
  // Default: workers/clip-renderer/container/directorJobs.mjs → repo root (../../../)
  const candidate = path.resolve(__dirname, '../../..');
  if (fs.existsSync(path.join(candidate, 'scripts/director-cut.ts'))) {
    return candidate;
  }
  if (fs.existsSync('/app/scripts/director-cut.ts')) {
    return '/app';
  }
  return candidate;
}

function resolveTsxCommand(repoRoot) {
  const candidates = [
    path.join(repoRoot, 'node_modules/.bin/tsx'),
    path.join(process.cwd(), 'node_modules/.bin/tsx'),
    '/app/node_modules/.bin/tsx',
  ];
  for (const bin of candidates) {
    if (fs.existsSync(bin)) {
      return { command: bin, prefixArgs: [] };
    }
  }
  return { command: 'npx', prefixArgs: ['--no-install', 'tsx'] };
}

/**
 * Default pipeline runner: invokes `scripts/director-cut.ts` with `--progress-json`
 * so CLI and Server share 100% identical Match Analysis, Gemini Director, TTS,
 * TrioEvo Audio Synthesis, and Remotion 1080×1920 rendering!
 */
export async function spawnDirectorCliPipeline({
  request,
  outPath,
  durationSec,
  fps,
  repoRoot,
  onProgress,
}) {
  const root = resolveRepoRoot(repoRoot);
  const scriptPath = path.join(root, 'scripts/director-cut.ts');
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Director CLI script not found at ${scriptPath}`);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-director-req-'));
  const reqPath = path.join(tmpDir, 'request.json');
  fs.writeFileSync(reqPath, JSON.stringify(request), 'utf8');

  const { command, prefixArgs } = resolveTsxCommand(root);
  const args = [
    ...prefixArgs,
    scriptPath,
    '--input-json',
    reqPath,
    '--duration',
    String(durationSec),
    '--fps',
    String(fps),
    '--out',
    outPath,
    '--progress-json',
  ];
  if (request?.offlineFallback) {
    args.push('--offline');
  }

  const startedAt = Date.now();
  let actualDurationMs;
  let lastErrorLine = '';

  try {
    await new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        cwd: root,
        env: { ...process.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdoutBuf = '';
      const handleLine = (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (trimmed.startsWith(DIRECTOR_PROGRESS_PREFIX)) {
          try {
            const evt = JSON.parse(trimmed.slice(DIRECTOR_PROGRESS_PREFIX.length));
            if (typeof evt.actualDurationMs === 'number' && evt.actualDurationMs > 0) {
              actualDurationMs = evt.actualDurationMs;
            }
            onProgress?.(evt);
          } catch {
            // ignore malformed progress event
          }
        }
      };

      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop() || '';
        for (const line of lines) handleLine(line);
      });

      child.stderr.on('data', (chunk) => {
        const text = chunk.toString('utf8').trim();
        if (text) {
          // Keep last non-empty stderr line (redacting any accidental API key pattern)
          lastErrorLine = text.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]').slice(-400);
        }
      });

      child.on('error', reject);
      child.on('close', (code) => {
        if (stdoutBuf.trim()) handleLine(stdoutBuf);
        if (code === 0) resolve();
        else {
          reject(
            new Error(
              `Director pipeline exited with code ${code}${lastErrorLine ? `: ${lastErrorLine}` : ''}`,
            ),
          );
        }
      });
    });

    if (!fs.existsSync(outPath)) {
      throw new Error('Director pipeline completed without writing output MP4.');
    }

    return {
      actualDurationMs: actualDurationMs || durationSec * 1000,
      renderMs: Date.now() - startedAt,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function extractClientIp(req) {
  const cfIp = req?.headers?.['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const xff = req?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req?.socket?.remoteAddress || '127.0.0.1';
}

/**
 * Create a self-contained async Director's Cut job manager with bounded memory +
 * disk caching, per-IP rate limiting, single-flight execution queue, and shard-encoded jobIds.
 */
export function createDirectorJobManager({
  mode = process.env.CLIP_RENDER_MODE || (process.platform === 'darwin' ? 'mac' : 'cloudflare'),
  repoRoot = undefined,
  cacheDir = process.env.DIRECTOR_CACHE_DIR || path.join(os.tmpdir(), 'nshapes-director-cache'),
  maxMemoryCacheEntries = 6,
  maxJobHistory = 128,
  rateLimit = DIRECTOR_RATE_LIMIT,
  nowFn = () => Date.now(),
  runPipeline = spawnDirectorCliPipeline,
} = {}) {
  const resolvedRoot = resolveRepoRoot(repoRoot);
  fs.mkdirSync(cacheDir, { recursive: true });

  /** @type {Map<string, any>} */
  const jobs = new Map();
  /** @type {Map<string, { buffer: Buffer, durationSec: number, fps: number, actualDurationMs: number, renderMs: number }>} */
  const memoryCache = new Map();
  const rateLimiter = createSlidingWindowRateLimiter({
    maxPerWindow: rateLimit.maxUncachedPerWindow,
    windowMs: rateLimit.windowMs,
    nowFn,
  });

  let queue = Promise.resolve();
  let activeJobs = 0;

  function putMemoryCache(key, entry) {
    if (memoryCache.has(key)) memoryCache.delete(key);
    memoryCache.set(key, entry);
    while (memoryCache.size > maxMemoryCacheEntries) {
      const oldest = memoryCache.keys().next().value;
      if (oldest !== undefined) memoryCache.delete(oldest);
    }
  }

  function trimJobHistory() {
    while (jobs.size > maxJobHistory) {
      const oldest = jobs.keys().next().value;
      if (oldest === undefined) break;
      const candidate = jobs.get(oldest);
      if (candidate && candidate.status !== 'done' && candidate.status !== 'error') {
        break;
      }
      jobs.delete(oldest);
    }
  }

  function diskPathForKey(cacheKey) {
    const safeName = path.basename(cacheKey).replace(/[^a-zA-Z0-9._-]/g, '');
    return path.join(cacheDir, safeName);
  }

  function readCachedArtifact(cacheKey, fallbackDurationSec, fallbackFps) {
    const mem = memoryCache.get(cacheKey);
    if (mem && mem.buffer?.byteLength > 0) {
      // Refresh LRU order
      memoryCache.delete(cacheKey);
      memoryCache.set(cacheKey, mem);
      return mem;
    }
    const diskPath = diskPathForKey(cacheKey);
    if (fs.existsSync(diskPath)) {
      try {
        const buffer = fs.readFileSync(diskPath);
        if (buffer.byteLength > 0) {
          const entry = {
            buffer,
            durationSec: fallbackDurationSec,
            fps: fallbackFps,
            actualDurationMs: fallbackDurationSec * 1000,
            renderMs: 0,
          };
          putMemoryCache(cacheKey, entry);
          return entry;
        }
      } catch {
        // ignore unreadable disk cache entry
      }
    }
    return null;
  }

  function buildUrls(jobId, routePrefix = '/director/jobs') {
    const cleanPrefix = routePrefix.replace(/\/+$/, '');
    const encoded = encodeURIComponent(jobId);
    return {
      pollUrl: `${cleanPrefix}/${encoded}`,
      videoUrl: `${cleanPrefix}/${encoded}/video`,
    };
  }

  function createJob(
    body,
    { clientIp = '127.0.0.1', shardPrefix = null, queryFps = null, routePrefix = '/director/jobs' } = {},
  ) {
    if (!body?.replayBundle?.recordingJson || !body?.replayBundle?.saveSnapshotJson) {
      return {
        status: 400,
        body: { error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' },
      };
    }

    const durationSec = normalizeDirectorDuration(body.durationSec);
    const fps = normalizeDirectorFps(queryFps ?? body.fps, mode);
    const contentHash = computeDirectorContentHash(body);
    const cacheKey = buildDirectorCacheKey({
      replayId: body.replayId,
      contentHash,
      durationSec,
      fps,
    });

    const prefix = shardPrefix || (mode === 'mac' ? 'mac' : 's0');
    const now = nowFn();

    // 1. Instant memory / disk cache HIT (does NOT consume rate-limit quota!)
    const cached = readCachedArtifact(cacheKey, durationSec, fps);
    if (cached) {
      const jobId = encodeDirectorJobId(prefix);
      const { pollUrl, videoUrl } = buildUrls(jobId, routePrefix);
      const job = {
        jobId,
        status: 'done',
        progress: 1,
        stageLabel: 'Ready (cached)',
        durationSec,
        fps,
        width: DIRECTOR_VIDEO_WIDTH,
        height: DIRECTOR_VIDEO_HEIGHT,
        cacheKey,
        cacheHit: true,
        videoPath: videoUrl,
        videoBytes: cached.buffer.byteLength,
        actualDurationMs: cached.actualDurationMs,
        renderMs: 0,
        createdAt: now,
        updatedAt: now,
      };
      jobs.set(jobId, job);
      trimJobHistory();
      return {
        status: 200,
        body: { job, pollUrl, videoUrl },
      };
    }

    // 2. Per-IP sliding-window rate limit for uncached renders (5/hour)
    const rate = rateLimiter.checkAndConsume(clientIp);
    if (!rate.allowed) {
      return {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSec) },
        body: {
          error: `Rate limit exceeded (${rateLimit.maxUncachedPerWindow} uncached Director's Cut renders per hour).`,
          retryAfterSec: rate.retryAfterSec,
        },
      };
    }

    // 3. Create async queued job and enqueue onto single-flight pipeline runner
    const jobId = encodeDirectorJobId(prefix);
    const { pollUrl, videoUrl } = buildUrls(jobId, routePrefix);
    const job = {
      jobId,
      status: 'queued',
      progress: 0.02,
      stageLabel: "Queued for Director's Cut…",
      durationSec,
      fps,
      width: DIRECTOR_VIDEO_WIDTH,
      height: DIRECTOR_VIDEO_HEIGHT,
      cacheKey,
      cacheHit: false,
      createdAt: now,
      updatedAt: now,
    };
    jobs.set(jobId, job);
    trimJobHistory();

    const requestPayload = {
      ...body,
      durationSec,
      fps,
    };

    const runTask = async () => {
      activeJobs += 1;
      const startedAt = nowFn();
      const tmpOut = path.join(cacheDir, `.tmp-${jobId}.mp4`);
      try {
        job.status = 'analyzing';
        job.progress = 0.06;
        job.stageLabel = 'Analyzing moves…';
        job.updatedAt = nowFn();

        const meta = await runPipeline({
          request: requestPayload,
          outPath: tmpOut,
          durationSec,
          fps,
          repoRoot: resolvedRoot,
          onProgress: (evt) => {
            if (!evt || typeof evt !== 'object') return;
            if (typeof evt.status === 'string') job.status = evt.status;
            if (typeof evt.progress === 'number' && Number.isFinite(evt.progress)) {
              job.progress = Math.max(0, Math.min(0.99, evt.progress));
            }
            if (typeof evt.stageLabel === 'string' && evt.stageLabel.trim()) {
              job.stageLabel = evt.stageLabel.trim();
            }
            job.updatedAt = nowFn();
          },
        });

        const finalBuffer = fs.readFileSync(tmpOut);
        if (!finalBuffer || finalBuffer.byteLength === 0) {
          throw new Error("Director's Cut produced an empty MP4 file.");
        }

        const diskTarget = diskPathForKey(cacheKey);
        fs.renameSync(tmpOut, diskTarget);
        const renderMs = meta?.renderMs ?? Math.max(0, nowFn() - startedAt);
        const actualDurationMs = meta?.actualDurationMs ?? durationSec * 1000;

        putMemoryCache(cacheKey, {
          buffer: finalBuffer,
          durationSec,
          fps,
          actualDurationMs,
          renderMs,
        });

        job.status = 'done';
        job.progress = 1;
        job.stageLabel = "Director's Cut ready!";
        job.videoPath = videoUrl;
        job.videoBytes = finalBuffer.byteLength;
        job.actualDurationMs = actualDurationMs;
        job.renderMs = renderMs;
        job.updatedAt = nowFn();

        console.log(
          JSON.stringify({
            event: 'director_cut_rendered',
            mode,
            jobId,
            replayId: body.replayId || null,
            durationSec,
            fps,
            bytes: finalBuffer.byteLength,
            renderMs,
            cacheKey,
          }),
        );
      } catch (err) {
        try {
          if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
        } catch {
          // ignore cleanup error
        }
        const safeErr =
          err instanceof Error
            ? err.message.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]')
            : "Director's Cut render failed.";
        job.status = 'error';
        job.error = safeErr;
        job.stageLabel = "Director's Cut failed.";
        job.updatedAt = nowFn();

        console.error(
          JSON.stringify({
            event: 'director_cut_failed',
            mode,
            jobId,
            error: safeErr,
          }),
        );
      } finally {
        activeJobs = Math.max(0, activeJobs - 1);
      }
    };

    queue = queue.then(runTask, runTask);

    return {
      status: 202,
      body: { job: { ...job }, pollUrl, videoUrl },
    };
  }

  function getJob(jobId) {
    const job = jobs.get(jobId);
    return job ? { ...job } : null;
  }

  function getJobVideo(jobId) {
    const job = jobs.get(jobId);
    if (!job) {
      return { ok: false, status: 404, error: "Director's Cut job not found." };
    }
    if (job.status === 'error') {
      return { ok: false, status: 500, error: job.error || "Director's Cut render failed." };
    }
    if (job.status !== 'done') {
      return { ok: false, status: 409, error: 'Video not ready yet.', jobStatus: job.status };
    }
    const cached = readCachedArtifact(job.cacheKey, job.durationSec, job.fps);
    if (!cached || !cached.buffer) {
      return { ok: false, status: 404, error: "Director's Cut artifact expired from cache." };
    }
    return {
      ok: true,
      buffer: cached.buffer,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(cached.buffer.byteLength),
        'Cache-Control': 'public, max-age=86400',
        'X-Director-Cache': job.cacheHit ? 'HIT' : 'MISS',
        'X-Director-Cache-Key': job.cacheKey,
        'X-Director-Duration-Sec': String(job.durationSec),
        'X-Director-Fps': String(job.fps),
        'X-Director-Width': String(DIRECTOR_VIDEO_WIDTH),
        'X-Director-Height': String(DIRECTOR_VIDEO_HEIGHT),
        'X-Director-Render-Ms': String(job.renderMs ?? 0),
      },
    };
  }

  return {
    mode,
    cacheDir,
    createJob,
    getJob,
    getJobVideo,
    getStats() {
      return {
        activeJobs,
        totalJobs: jobs.size,
        cacheSize: memoryCache.size,
      };
    },
    waitForIdle() {
      return queue;
    },
    resetRateLimits() {
      rateLimiter.reset();
    },
  };
}
