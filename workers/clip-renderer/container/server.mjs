#!/usr/bin/env node
/**
 * Dual-Target 60 FPS Clip Renderer HTTP Server (`server.mjs`).
 *
 * Runs identically in BOTH places:
 *  1. Locally on Nathan's Mac: `npm run clip-renderer:mac` (listens on `:8788`,
 *     allows `localhost` app origins for live dev & Playwright E2E, and can be
 *     exposed via `cloudflared tunnel --url http://localhost:8788`).
 *  2. Inside a Cloudflare Container (`workers/clip-renderer/Dockerfile`,
 *     listening on `:8788`, fronted by `ClipRendererContainer` in `src/index.ts`).
 *
 * Endpoints:
 *  - `GET /health`  → JSON readiness probe
 *  - `POST /render` → accepts `ClipRenderRequest` JSON, returns `video/mp4` bytes
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { closeWarmBrowser, enqueueClipRender, resolveClipViewport } from './renderClip.mjs';

const PORT = Number(process.env.PORT || 8788);
const HOST = process.env.HOST || '0.0.0.0';
const MODE = process.env.CLIP_RENDER_MODE || (process.platform === 'darwin' ? 'mac' : 'cloudflare');
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB cap (typical ReplayBundle is 10–40 KB)

// Simple bounded in-memory LRU cache (8 clips) so repeated local Mac / container requests return instantly
const MAX_CACHE_ENTRIES = 8;
const memoryCache = new Map();

function corsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Expose-Headers':
      'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Duration-Ms, X-Clip-Render-Ms, X-Clip-Format, X-Clip-Cache',
    ...extra,
  };
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(
    status,
    corsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
    }),
  );
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large (max 2 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function cacheKeyOf(body) {
  const vp = resolveClipViewport({
    format: body.format,
    viewportWidth: body.viewportWidth,
    viewportHeight: body.viewportHeight,
    fps: body.fps,
  });
  const hash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        recordingJson: body.replayBundle?.recordingJson || '',
        saveSnapshotJson: body.replayBundle?.saveSnapshotJson || '',
        wardrobe: body.wardrobe || null,
        displayName: body.displayName || '',
        replayId: body.replayId || '',
        vp,
      }),
    )
    .digest('hex')
    .slice(0, 24);
  return `${vp.format}-${vp.outputWidth}x${vp.outputHeight}-${vp.fps}fps-${hash}`;
}

function putCache(key, value) {
  if (memoryCache.has(key)) memoryCache.delete(key);
  memoryCache.set(key, value);
  while (memoryCache.size > MAX_CACHE_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest !== undefined) memoryCache.delete(oldest);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders());
    res.end();
    return;
  }

  if (req.method === 'GET' && pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      mode: MODE,
      platform: process.platform,
      cacheSize: memoryCache.size,
      appBaseUrl: process.env.CLIP_APP_BASE_URL || 'https://nathanbwaters.github.io/nshapes',
    });
    return;
  }

  if (req.method === 'POST' && (pathname === '/render' || pathname === '/social/clips/render')) {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : 'Bad request.' });
      return;
    }

    if (!body?.replayBundle?.recordingJson || !body?.replayBundle?.saveSnapshotJson) {
      sendJson(res, 400, { error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' });
      return;
    }

    const key = cacheKeyOf(body);
    const cached = memoryCache.get(key);
    if (cached) {
      res.writeHead(
        200,
        corsHeaders({
          'Content-Type': 'video/mp4',
          'Content-Length': cached.buffer.byteLength,
          'Cache-Control': 'public, max-age=86400',
          'X-Clip-Fps': String(cached.fps),
          'X-Clip-Width': String(cached.width),
          'X-Clip-Height': String(cached.height),
          'X-Clip-Duration-Ms': String(cached.durationMs),
          'X-Clip-Render-Ms': '0',
          'X-Clip-Format': cached.format,
          'X-Clip-Cache': 'HIT',
        }),
      );
      res.end(cached.buffer);
      return;
    }

    try {
      const result = await enqueueClipRender(body);
      putCache(key, result);
      console.log(
        JSON.stringify({
          event: 'clip_rendered',
          mode: MODE,
          replayId: body.replayId || null,
          format: result.format,
          width: result.width,
          height: result.height,
          fps: result.fps,
          frames: result.frames,
          hasAudio: result.hasAudio,
          bytes: result.buffer.byteLength,
          renderMs: result.renderMs,
        }),
      );
      res.writeHead(
        200,
        corsHeaders({
          'Content-Type': 'video/mp4',
          'Content-Length': result.buffer.byteLength,
          'Cache-Control': 'public, max-age=86400',
          'X-Clip-Fps': String(result.fps),
          'X-Clip-Width': String(result.width),
          'X-Clip-Height': String(result.height),
          'X-Clip-Duration-Ms': String(result.durationMs),
          'X-Clip-Render-Ms': String(result.renderMs),
          'X-Clip-Format': result.format,
          'X-Clip-Cache': 'MISS',
        }),
      );
      res.end(result.buffer);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'clip_render_failed',
          mode: MODE,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Clip render failed.',
      });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found.' });
});

server.listen(PORT, HOST, () => {
  console.log(
    JSON.stringify({
      event: 'clip_renderer_listening',
      mode: MODE,
      url: `http://${HOST}:${PORT}`,
      appBaseUrl: process.env.CLIP_APP_BASE_URL || 'https://nathanbwaters.github.io/nshapes',
    }),
  );
});

const shutdown = async () => {
  server.close();
  await closeWarmBrowser();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
