#!/usr/bin/env node
import crypto from 'node:crypto';
import http from 'node:http';
import { closeWarmBrowser, enqueueClipRender, resolveClipViewport } from './renderClip.mjs';
import { createDirectorJobManager, createSlidingWindowRateLimiter, extractClientIp, hasReplayBundle, lruSet, sha256Hex24 } from './directorJobs.mjs';

const PORT = Number(process.env.PORT || 8788), HOST = process.env.HOST || '0.0.0.0';
const MODE = process.env.CLIP_RENDER_MODE || (process.platform === 'darwin' ? 'mac' : 'cloudflare');
const MAX_BODY_BYTES = 2 * 1024 * 1024, MAX_CACHE_ENTRIES = 8;
const CLIP_RATE_LIMIT = Object.freeze({ maxPerWindow: 10, windowMs: 60 * 60 * 1000 });
const ALLOWED_ORIGINS = new Set(['https://trioevo.com', 'https://www.trioevo.com', 'https://nathanbwaters.github.io']);
const LOCAL_ORIGIN_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

const directorManager = createDirectorJobManager({ mode: MODE });
const clipRateLimiter = createSlidingWindowRateLimiter(CLIP_RATE_LIMIT);
const memoryCache = new Map();

function corsHeaders(req, extra = {}) {
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  const allowOrigin = origin && (ALLOWED_ORIGINS.has(origin) || LOCAL_ORIGIN_RE.test(origin)) ? origin : null;
  return {
    ...(allowOrigin ? { 'Access-Control-Allow-Origin': allowOrigin } : {}),
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Director-Shard',
    'Access-Control-Expose-Headers':
      'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Duration-Ms, X-Clip-Render-Ms, X-Clip-Format, X-Clip-Cache, X-Director-Cache, X-Director-Cache-Key, X-Director-Duration-Sec, X-Director-Fps, X-Director-Width, X-Director-Height, X-Director-Render-Ms, Retry-After',
    ...extra,
  };
}

function constantTimeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function isAuthorized(req) {
  const secret = (process.env.CLIP_RENDERER_SECRET || '').trim();
  if (!secret) return true;
  const provided = typeof req.headers['x-clip-renderer-secret'] === 'string' ? req.headers['x-clip-renderer-secret'].trim() : '';
  return Boolean(provided && constantTimeEqual(provided, secret));
}

function sendJson(req, res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, corsHeaders(req, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload), ...extraHeaders }));
  res.end(payload);
}

function sendClipVideo(req, res, clip, hit) {
  res.writeHead(200, corsHeaders(req, {
    'Content-Type': 'video/mp4', 'Content-Length': clip.buffer.byteLength, 'Cache-Control': 'public, max-age=86400',
    'X-Clip-Fps': String(clip.fps), 'X-Clip-Width': String(clip.width), 'X-Clip-Height': String(clip.height),
    'X-Clip-Duration-Ms': String(clip.durationMs), 'X-Clip-Render-Ms': hit ? '0' : String(clip.renderMs),
    'X-Clip-Format': clip.format, 'X-Clip-Cache': hit ? 'HIT' : 'MISS',
  }));
  res.end(clip.buffer);
}

async function readBodyOrError(req, res) {
  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    sendJson(req, res, 413, { error: 'Request body too large (max 2 MB).' });
    req.resume();
    return null;
  }
  try {
    return await new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      let rejected = false;
      req.on('data', (chunk) => {
        if (rejected) return;
        if ((size += chunk.length) > MAX_BODY_BYTES) {
          rejected = true;
          const err = new Error('Request body too large (max 2 MB).');
          err.statusCode = 413;
          reject(err);
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (rejected) return;
        try { const text = Buffer.concat(chunks).toString('utf8'); resolve(text ? JSON.parse(text) : {}); }
        catch { reject(new Error('Invalid JSON payload.')); }
      });
      req.on('error', (err) => { if (!rejected) reject(err); });
    });
  } catch (err) {
    const status = err && typeof err === 'object' && 'statusCode' in err && err.statusCode === 413 ? 413 : 400;
    sendJson(req, res, status, { error: err instanceof Error ? err.message : 'Bad request.' });
    return null;
  }
}

function cacheKeyOf(body) {
  const vp = resolveClipViewport(body);
  const hash = sha256Hex24({
    recordingJson: body.replayBundle?.recordingJson || '', saveSnapshotJson: body.replayBundle?.saveSnapshotJson || '',
    levelSnapshotJson: body.replayBundle?.levelSnapshotJson || '',
    wardrobe: body.wardrobe || null, displayName: body.displayName || '', replayId: body.replayId || '', vp,
  });
  return `${vp.format}-${vp.outputWidth}x${vp.outputHeight}-${vp.fps}fps-${hash}`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS') return res.writeHead(204, corsHeaders(req)).end();

  if (req.method === 'GET' && pathname === '/health') {
    const { activeJobs, cacheSize } = directorManager.getStats();
    return sendJson(req, res, 200, {
      ok: true, mode: MODE, platform: process.platform, cacheSize: memoryCache.size,
      directorJobsActive: activeJobs, directorCacheSize: cacheSize, appBaseUrl: process.env.CLIP_APP_BASE_URL || 'https://trioevo.com',
    });
  }

  if (req.method === 'POST' && (pathname === '/director/jobs' || pathname === '/social/director/jobs')) {
    if (!isAuthorized(req)) return sendJson(req, res, 401, { error: 'Authentication required to render videos.' });
    const body = await readBodyOrError(req, res);
    if (!body) return;
    const shard = typeof req.headers['x-director-shard'] === 'string' ? req.headers['x-director-shard'].trim() : null;
    const out = directorManager.createJob(body, {
      clientIp: extractClientIp(req), shardPrefix: shard || (MODE === 'mac' ? 'mac' : 's0'), queryFps: url.searchParams.get('fps'), routePrefix: pathname,
    });
    return sendJson(req, res, out.status, out.body, out.headers || {});
  }

  const jobMatch = /^\/(?:social\/)?director\/jobs\/([^/]+)(\/video)?$/i.exec(pathname);
  if (req.method === 'GET' && jobMatch) {
    let jobId;
    try { jobId = decodeURIComponent(jobMatch[1]); } catch { return sendJson(req, res, 400, { error: 'Invalid jobId encoding.' }); }
    if (jobMatch[2]) {
      const r = directorManager.getJobVideo(jobId);
      if (!r.ok) return sendJson(req, res, r.status, { error: r.error, ...(r.jobStatus ? { status: r.jobStatus } : {}) });
      return res.writeHead(200, corsHeaders(req, r.headers)).end(r.buffer);
    }
    const job = directorManager.getJob(jobId);
    return job ? sendJson(req, res, 200, job) : sendJson(req, res, 404, { error: "Director's Cut job not found." });
  }

  if (req.method === 'POST' && (pathname === '/render' || pathname === '/social/clips/render')) {
    if (!isAuthorized(req)) return sendJson(req, res, 401, { error: 'Authentication required to render videos.' });
    const body = await readBodyOrError(req, res);
    if (!body) return;
    if (!hasReplayBundle(body)) return sendJson(req, res, 400, { error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' });
    const key = cacheKeyOf(body), cached = memoryCache.get(key);
    if (cached) return sendClipVideo(req, res, cached, true);
    const rate = clipRateLimiter.checkAndConsume(extractClientIp(req));
    if (!rate.allowed) {
      return sendJson(
        req, res, 429,
        { error: `Rate limit exceeded (${CLIP_RATE_LIMIT.maxPerWindow} uncached clip renders per hour).`, retryAfterSec: rate.retryAfterSec },
        { 'Retry-After': String(rate.retryAfterSec) },
      );
    }
    try {
      const r = await enqueueClipRender(body);
      lruSet(memoryCache, key, r, MAX_CACHE_ENTRIES);
      console.log(JSON.stringify({
        event: 'clip_rendered', mode: MODE, replayId: body.replayId || null,
        format: r.format, width: r.width, height: r.height, fps: r.fps, frames: r.frames, hasAudio: r.hasAudio, bytes: r.buffer.byteLength, renderMs: r.renderMs,
      }));
      return sendClipVideo(req, res, r, false);
    } catch (err) {
      console.error(JSON.stringify({ event: 'clip_render_failed', mode: MODE, error: err instanceof Error ? err.message : String(err) }));
      return sendJson(req, res, 500, { error: err instanceof Error ? err.message : 'Clip render failed.' });
    }
  }

  return sendJson(req, res, 404, { error: 'Not found.' });
});

server.listen(PORT, HOST, () => console.log(JSON.stringify({
  event: 'clip_renderer_listening', mode: MODE, url: `http://${HOST}:${PORT}`, appBaseUrl: process.env.CLIP_APP_BASE_URL || 'https://trioevo.com',
})));

const shutdown = async () => { server.close(); await closeWarmBrowser(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
