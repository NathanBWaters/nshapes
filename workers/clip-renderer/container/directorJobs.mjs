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
export const DIRECTOR_RATE_LIMIT = Object.freeze({ maxUncachedPerWindow: 5, windowMs: 60 * 60 * 1000 });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const redactApiKey = (s) => s.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');

export const hasReplayBundle = (b) => Boolean(b?.replayBundle?.recordingJson && b?.replayBundle?.saveSnapshotJson);
export const sha256Hex24 = (obj) => crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 24);
export function lruSet(map, key, value, maxEntries) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxEntries) map.delete(map.keys().next().value);
}

export const normalizeDirectorDuration = (raw) => { const n = Number(raw); return n === 30 ? 30 : n === 120 ? 120 : 60; };
export const normalizeDirectorFps = (raw, mode = 'mac') => {
  const n = Number(raw);
  return n === 60 || n === 30 ? n : mode === 'cloudflare' ? DIRECTOR_CLOUD_DEFAULT_FPS : DIRECTOR_LOCAL_DEFAULT_FPS;
};
export const computeDirectorContentHash = (body) => sha256Hex24({
  recordingJson: body?.replayBundle?.recordingJson || '', saveSnapshotJson: body?.replayBundle?.saveSnapshotJson || '',
  levelSnapshotJson: body?.replayBundle?.levelSnapshotJson || '',
  wardrobe: body?.wardrobe || null, displayName: body?.displayName || '', mode: body?.mode || '',
  stars: body?.stars ?? null, won: body?.won ?? null, recordedMeta: body?.recordedMeta || null,
});
export function buildDirectorCacheKey({ replayId, contentHash, durationSec, fps }) {
  const safeReplay = typeof replayId === 'string' && replayId.trim()
    ? replayId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24)
    : '';
  const safeHash = typeof contentHash === 'string' && contentHash.trim()
    ? contentHash.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
    : '';
  const rawId = safeReplay && safeHash
    ? `${safeReplay}-${safeHash}`
    : safeHash || safeReplay || 'RUN';
  return `director-v${DIRECTOR_SCHEMA_VERSION}-${rawId}-${durationSec}s-${DIRECTOR_VIDEO_WIDTH}x${DIRECTOR_VIDEO_HEIGHT}-${fps}fps.mp4`;
}
export const encodeDirectorJobId = (prefix = 's0', rawId = null) =>
  `${String(prefix || 's0').replace(/[^a-zA-Z0-9]/g, '') || 's0'}-${rawId || crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

export function createSlidingWindowRateLimiter({ maxPerWindow = DIRECTOR_RATE_LIMIT.maxUncachedPerWindow, windowMs = DIRECTOR_RATE_LIMIT.windowMs, nowFn = () => Date.now() } = {}) {
  const buckets = new Map();
  const getActive = (ip, now) => {
    const key = String(ip || 'unknown').split(',')[0].trim().toLowerCase() || 'unknown';
    const active = (buckets.get(key) || []).filter((ts) => ts > now - windowMs);
    active.length ? buckets.set(key, active) : buckets.delete(key);
    return { key, active };
  };
  return {
    checkAndConsume(ip) {
      const now = nowFn(), { key, active } = getActive(ip, now);
      if (active.length >= maxPerWindow) {
        return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil(Math.max(1000, active[0] + windowMs - now) / 1000)) };
      }
      active.push(now);
      buckets.set(key, active);
      return { allowed: true, remaining: Math.max(0, maxPerWindow - active.length), retryAfterSec: 0 };
    },
    peek: (ip) => { const { active } = getActive(ip, nowFn()); return { used: active.length, remaining: Math.max(0, maxPerWindow - active.length) }; },
    reset: () => buckets.clear(),
  };
}

function resolveRepoRoot(explicitRoot) {
  if (explicitRoot || process.env.DIRECTOR_REPO_ROOT) return explicitRoot || process.env.DIRECTOR_REPO_ROOT;
  const candidate = path.resolve(__dirname, '../../..');
  return [candidate, '/app'].find((d) => fs.existsSync(path.join(d, 'scripts/director-cut.ts'))) || candidate;
}

export const DEFAULT_DIRECTOR_JOB_TIMEOUT_MS = 5 * 60 * 1000;
export const DEFAULT_DISK_CACHE_MAX_ENTRIES = 24;
export const DEFAULT_DISK_CACHE_MAX_BYTES = 512 * 1024 * 1024;
export const DEFAULT_DISK_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export async function spawnDirectorCliPipeline({ request, outPath, durationSec, fps, repoRoot, onProgress, timeoutMs = DEFAULT_DIRECTOR_JOB_TIMEOUT_MS }) {
  const root = resolveRepoRoot(repoRoot), scriptPath = path.join(root, 'scripts/director-cut.ts');
  if (!fs.existsSync(scriptPath)) throw new Error(`Director CLI script not found at ${scriptPath}`);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-director-req-')), reqPath = path.join(tmpDir, 'request.json');
  fs.writeFileSync(reqPath, JSON.stringify(request), 'utf8');

  const tsxBin = [root, process.cwd(), '/app'].map((d) => path.join(d, 'node_modules/.bin/tsx')).find((p) => fs.existsSync(p));
  const args = [
    ...(tsxBin ? [] : ['--no-install', 'tsx']), scriptPath, '--input-json', reqPath,
    '--duration', String(durationSec), '--fps', String(fps), '--out', outPath, '--progress-json',
    ...(request?.offlineFallback ? ['--offline'] : []),
  ];
  const startedAt = Date.now();
  let actualDurationMs, lastErrorLine = '';

  try {
    await new Promise((resolve, reject) => {
      const child = spawn(tsxBin || 'npx', args, { cwd: root, env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdoutBuf = '', settled = false;
      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        err ? reject(err) : resolve();
      };
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch {}
        done(new Error(`Director pipeline timed out after ${Math.round(timeoutMs / 1000)}s.`));
      }, Math.max(5_000, timeoutMs));
      timer.unref?.();
      const handleLine = (line) => {
        const t = line.trim();
        if (!t.startsWith(DIRECTOR_PROGRESS_PREFIX)) return;
        try {
          const evt = JSON.parse(t.slice(DIRECTOR_PROGRESS_PREFIX.length));
          if (typeof evt.actualDurationMs === 'number' && evt.actualDurationMs > 0) actualDurationMs = evt.actualDurationMs;
          onProgress?.(evt);
        } catch {}
      };
      child.stdout.on('data', (chunk) => {
        const lines = (stdoutBuf + chunk.toString('utf8')).split(/\r?\n/);
        stdoutBuf = lines.pop() || '';
        lines.forEach(handleLine);
      });
      child.stderr.on('data', (chunk) => { const t = chunk.toString('utf8').trim(); if (t) lastErrorLine = redactApiKey(t).slice(-400); });
      child.on('error', (err) => done(err));
      child.on('close', (code) => {
        if (stdoutBuf.trim()) handleLine(stdoutBuf);
        code === 0 ? done(null) : done(new Error(`Director pipeline exited with code ${code}${lastErrorLine ? `: ${lastErrorLine}` : ''}`));
      });
    });
    if (!fs.existsSync(outPath)) throw new Error('Director pipeline completed without writing output MP4.');
    return { actualDurationMs: actualDurationMs || durationSec * 1000, renderMs: Date.now() - startedAt };
  } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
}

/** Never trust spoofable X-Forwarded-For directly; prefer CF-Connecting-IP or authenticated proxy header / socket IP. */
export const extractClientIp = (req) => {
  const h = req?.headers;
  return (typeof h?.['cf-connecting-ip'] === 'string' && h['cf-connecting-ip'].trim())
    || (typeof h?.['x-authenticated-player-id'] === 'string' && h['x-authenticated-player-id'].trim())
    || req?.socket?.remoteAddress || '127.0.0.1';
};

export function evictDiskCacheDir(
  cacheDir,
  {
    maxEntries = DEFAULT_DISK_CACHE_MAX_ENTRIES,
    maxBytes = DEFAULT_DISK_CACHE_MAX_BYTES,
    maxAgeMs = DEFAULT_DISK_CACHE_MAX_AGE_MS,
    now = Date.now(),
  } = {},
) {
  let removed = 0;
  try {
    const names = fs.readdirSync(cacheDir);
    const kept = [];
    for (const name of names) {
      const fullPath = path.join(cacheDir, name);
      let stat;
      try { stat = fs.statSync(fullPath); } catch { continue; }
      if (!stat.isFile()) continue;
      if (name.startsWith('.tmp-')) {
        if (now - stat.mtimeMs > 60 * 60 * 1000) {
          try { fs.unlinkSync(fullPath); removed += 1; } catch {}
        }
        continue;
      }
      if (!name.endsWith('.mp4')) continue;
      if (maxAgeMs > 0 && now - stat.mtimeMs > maxAgeMs) {
        try { fs.unlinkSync(fullPath); removed += 1; } catch {}
        continue;
      }
      kept.push({ fullPath, mtimeMs: stat.mtimeMs, size: stat.size });
    }
    kept.sort((a, b) => a.mtimeMs - b.mtimeMs);
    let totalBytes = kept.reduce((s, f) => s + f.size, 0);
    while (kept.length > 0 && (kept.length > maxEntries || totalBytes > maxBytes)) {
      const oldest = kept.shift();
      try { fs.unlinkSync(oldest.fullPath); removed += 1; } catch {}
      totalBytes -= oldest.size;
    }
  } catch {}
  return removed;
}

export function createDirectorJobManager({
  mode = process.env.CLIP_RENDER_MODE || (process.platform === 'darwin' ? 'mac' : 'cloudflare'),
  repoRoot = undefined, cacheDir = process.env.DIRECTOR_CACHE_DIR || path.join(os.tmpdir(), 'trioevo-director-cache'),
  maxMemoryCacheEntries = 6, maxJobHistory = 128,
  maxDiskCacheEntries = DEFAULT_DISK_CACHE_MAX_ENTRIES,
  maxDiskCacheBytes = DEFAULT_DISK_CACHE_MAX_BYTES,
  maxDiskCacheAgeMs = DEFAULT_DISK_CACHE_MAX_AGE_MS,
  rateLimit = DIRECTOR_RATE_LIMIT,
  nowFn = () => Date.now(), runPipeline = spawnDirectorCliPipeline,
} = {}) {
  const resolvedRoot = resolveRepoRoot(repoRoot);
  fs.mkdirSync(cacheDir, { recursive: true });
  const runDiskEviction = () => evictDiskCacheDir(cacheDir, {
    maxEntries: maxDiskCacheEntries, maxBytes: maxDiskCacheBytes, maxAgeMs: maxDiskCacheAgeMs, now: nowFn(),
  });
  runDiskEviction();
  const jobs = new Map(), memoryCache = new Map();
  const rateLimiter = createSlidingWindowRateLimiter({ maxPerWindow: rateLimit.maxUncachedPerWindow, windowMs: rateLimit.windowMs, nowFn });
  let queue = Promise.resolve(), activeJobs = 0;
  const diskPathForKey = (k) => path.join(cacheDir, path.basename(k).replace(/[^a-zA-Z0-9._-]/g, ''));

  function readCachedArtifact(cacheKey, durationSec, fps) {
    const mem = memoryCache.get(cacheKey);
    if (mem?.buffer?.byteLength > 0) { lruSet(memoryCache, cacheKey, mem, maxMemoryCacheEntries); return mem; }
    try {
      const filePath = diskPathForKey(cacheKey);
      const stat = fs.statSync(filePath);
      if (maxDiskCacheAgeMs > 0 && nowFn() - stat.mtimeMs > maxDiskCacheAgeMs) {
        try { fs.unlinkSync(filePath); } catch {}
        return null;
      }
      const buffer = fs.readFileSync(filePath);
      if (buffer.byteLength > 0) {
        const entry = { buffer, durationSec, fps, actualDurationMs: durationSec * 1000, renderMs: 0 };
        lruSet(memoryCache, cacheKey, entry, maxMemoryCacheEntries);
        return entry;
      }
    } catch {}
    return null;
  }

  function createJob(body, { clientIp = '127.0.0.1', shardPrefix = null, queryFps = null, routePrefix = '/director/jobs' } = {}) {
    if (!hasReplayBundle(body)) return { status: 400, body: { error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' } };
    const durationSec = normalizeDirectorDuration(body.durationSec);
    const fps = normalizeDirectorFps(queryFps ?? body.fps, mode);
    const cacheKey = buildDirectorCacheKey({ replayId: body.replayId, contentHash: computeDirectorContentHash(body), durationSec, fps });
    const prefix = shardPrefix || (mode === 'mac' ? 'mac' : 's0'), now = nowFn();

    const registerJob = (extra) => {
      const jobId = encodeDirectorJobId(prefix), pollUrl = `${routePrefix.replace(/\/+$/, '')}/${encodeURIComponent(jobId)}`, videoUrl = `${pollUrl}/video`;
      const job = { jobId, durationSec, fps, width: DIRECTOR_VIDEO_WIDTH, height: DIRECTOR_VIDEO_HEIGHT, cacheKey, createdAt: now, updatedAt: now, ...extra(videoUrl) };
      jobs.set(jobId, job);
      for (let k; jobs.size > maxJobHistory && (k = jobs.keys().next().value) !== undefined; jobs.delete(k)) {
        const s = jobs.get(k)?.status;
        if (s && s !== 'done' && s !== 'error') break;
      }
      return { job, pollUrl, videoUrl };
    };

    const cached = readCachedArtifact(cacheKey, durationSec, fps);
    if (cached) {
      return {
        status: 200,
        body: registerJob((videoPath) => ({ status: 'done', progress: 1, stageLabel: 'Ready (cached)', cacheHit: true, videoPath, videoBytes: cached.buffer.byteLength, actualDurationMs: cached.actualDurationMs, renderMs: 0 })),
      };
    }
    const rate = rateLimiter.checkAndConsume(clientIp);
    if (!rate.allowed) {
      return {
        status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) },
        body: { error: `Rate limit exceeded (${rateLimit.maxUncachedPerWindow} uncached Director's Cut renders per hour).`, retryAfterSec: rate.retryAfterSec },
      };
    }
    const { job, pollUrl, videoUrl } = registerJob(() => ({ status: 'queued', progress: 0.02, stageLabel: "Queued for Director's Cut…", cacheHit: false }));
    const runTask = async () => {
      activeJobs += 1;
      const startedAt = nowFn(), tmpOut = path.join(cacheDir, `.tmp-${job.jobId}.mp4`);
      try {
        Object.assign(job, { status: 'analyzing', progress: 0.06, stageLabel: 'Analyzing moves…', updatedAt: nowFn() });
        const meta = await runPipeline({
          request: { ...body, durationSec, fps }, outPath: tmpOut, durationSec, fps, repoRoot: resolvedRoot,
          onProgress: (evt) => {
            if (!evt || typeof evt !== 'object') return;
            if (typeof evt.status === 'string') job.status = evt.status;
            if (typeof evt.progress === 'number' && Number.isFinite(evt.progress)) job.progress = Math.max(0, Math.min(0.99, evt.progress));
            if (typeof evt.stageLabel === 'string' && evt.stageLabel.trim()) job.stageLabel = evt.stageLabel.trim();
            job.updatedAt = nowFn();
          },
        });
        const finalBuffer = fs.readFileSync(tmpOut);
        if (!finalBuffer?.byteLength) throw new Error("Director's Cut produced an empty MP4 file.");
        fs.renameSync(tmpOut, diskPathForKey(cacheKey));
        runDiskEviction();
        const renderMs = meta?.renderMs ?? Math.max(0, nowFn() - startedAt), actualDurationMs = meta?.actualDurationMs ?? durationSec * 1000;
        lruSet(memoryCache, cacheKey, { buffer: finalBuffer, durationSec, fps, actualDurationMs, renderMs }, maxMemoryCacheEntries);
        Object.assign(job, { status: 'done', progress: 1, stageLabel: "Director's Cut ready!", videoPath: videoUrl, videoBytes: finalBuffer.byteLength, actualDurationMs, renderMs, updatedAt: nowFn() });
        console.log(JSON.stringify({ event: 'director_cut_rendered', mode, jobId: job.jobId, replayId: body.replayId || null, durationSec, fps, bytes: finalBuffer.byteLength, renderMs, cacheKey }));
      } catch (err) {
        try { fs.unlinkSync(tmpOut); } catch {}
        const safeErr = err instanceof Error ? redactApiKey(err.message) : "Director's Cut render failed.";
        Object.assign(job, { status: 'error', error: safeErr, stageLabel: "Director's Cut failed.", updatedAt: nowFn() });
        console.error(JSON.stringify({ event: 'director_cut_failed', mode, jobId: job.jobId, error: safeErr }));
      } finally { activeJobs = Math.max(0, activeJobs - 1); }
    };

    queue = queue.then(runTask, runTask);
    return { status: 202, body: { job: { ...job }, pollUrl, videoUrl } };
  }

  function getJobVideo(jobId) {
    const job = jobs.get(jobId);
    if (!job) return { ok: false, status: 404, error: "Director's Cut job not found." };
    if (job.status === 'error') return { ok: false, status: 500, error: job.error || "Director's Cut render failed." };
    if (job.status !== 'done') return { ok: false, status: 409, error: 'Video not ready yet.', jobStatus: job.status };
    const cached = readCachedArtifact(job.cacheKey, job.durationSec, job.fps);
    if (!cached?.buffer) return { ok: false, status: 404, error: "Director's Cut artifact expired from cache." };
    return {
      ok: true, buffer: cached.buffer,
      headers: {
        'Content-Type': 'video/mp4', 'Content-Length': String(cached.buffer.byteLength), 'Cache-Control': 'public, max-age=86400',
        'X-Director-Cache': job.cacheHit ? 'HIT' : 'MISS', 'X-Director-Cache-Key': job.cacheKey,
        'X-Director-Duration-Sec': String(job.durationSec), 'X-Director-Fps': String(job.fps),
        'X-Director-Width': String(DIRECTOR_VIDEO_WIDTH), 'X-Director-Height': String(DIRECTOR_VIDEO_HEIGHT), 'X-Director-Render-Ms': String(job.renderMs ?? 0),
      },
    };
  }

  return {
    mode, cacheDir, createJob, getJobVideo,
    getJob: (jobId) => (jobs.has(jobId) ? { ...jobs.get(jobId) } : null),
    getStats: () => ({ activeJobs, totalJobs: jobs.size, cacheSize: memoryCache.size }),
    waitForIdle: () => queue, resetRateLimits: () => rateLimiter.reset(),
  };
}
