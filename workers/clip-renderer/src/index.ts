import { Container } from '@cloudflare/containers';
import {
  buildClipCacheKey,
  resolveClipViewport,
  type ClipRenderRequest,
} from '../../../src/social/clipRenderProtocol';
import {
  buildDirectorCacheKey,
  DIRECTOR_RATE_LIMIT,
  DIRECTOR_VIDEO_HEIGHT,
  DIRECTOR_VIDEO_WIDTH,
  normalizeDirectorDuration,
  normalizeDirectorFps,
  type DirectorJobStatus,
  type DirectorRenderRequest,
} from '../../../src/director/protocol';

/**
 * Serverless Cloudflare Container running Playwright Chromium + Remotion + ffmpeg.
 * Serves BOTH:
 *  - Fast 60.000 FPS Highlight Clips (`POST /render`)
 *  - Async 1080×1920 AI-Narrated Director's Cut Videos (`POST /director/jobs`)
 * Automatically scales to zero after inactivity so idle cost is $0.
 */
export class ClipRendererContainer extends Container<Env> {
  defaultPort = 8788;
  sleepAfter = '5m';
  envVars: Record<string, string>;

  constructor(ctx: ConstructorParameters<typeof Container<Env>>[0], env: Env) {
    super(ctx, env);
    this.envVars = {
      CLIP_RENDER_MODE: 'cloudflare',
      CLIP_APP_BASE_URL: env.CLIP_APP_BASE_URL || 'https://trioevo.com',
      ...(env.GEMINI_API_KEY ? { GEMINI_API_KEY: env.GEMINI_API_KEY } : {}),
    };
  }

  override onStart() {
    console.log(JSON.stringify({ event: 'clip_container_started' }));
  }

  override onStop() {
    console.log(JSON.stringify({ event: 'clip_container_stopped' }));
  }

  override onError(error: unknown) {
    console.error(
      JSON.stringify({
        event: 'clip_container_error',
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}

export interface Env {
  CLIP_RENDERER: DurableObjectNamespace<ClipRendererContainer>;
  /** Optional Cloudflare Tunnel URL pointing to a local Mac runner (tried first when set). */
  MAC_TUNNEL_URL?: string;
  /** Optional override for the production NShapes app URL rendered inside Chromium. */
  CLIP_APP_BASE_URL?: string;
  /** Worker secret forwarded into container env for Gemini Director + TTS (never logged). */
  GEMINI_API_KEY?: string;
  /** Optional R2 bucket for durable cross-POP Director's Cut MP4 caching (toggle in wrangler.jsonc). */
  DIRECTOR_BUCKET?: R2Bucket;
}

export const DIRECTOR_SHARD_COUNT = 4;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Director-Shard',
  'Access-Control-Expose-Headers':
    'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Duration-Ms, X-Clip-Render-Ms, X-Clip-Format, X-Clip-Cache, X-Director-Cache, X-Director-Cache-Key, X-Director-Duration-Sec, X-Director-Fps, X-Director-Width, X-Director-Height, X-Director-Render-Ms, Retry-After',
};

function withCors(response: Response, extraHeaders?: Record<string, string>): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return withCors(Response.json(body, { status }), extraHeaders);
}

export function selectShardIndex(replayId: string | null | undefined): number {
  const id = (replayId || 'default').trim().toUpperCase();
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % DIRECTOR_SHARD_COUNT;
}

export function selectShardName(replayId: string | null | undefined): string {
  // Spread concurrent renders cleanly across up to 4 warm container shards while
  // routing identical replayIds to the same shard for warm browser/memory cache hits.
  return `clip-shard-${selectShardIndex(replayId)}`;
}

export type DirectorJobRoute =
  | { target: 'mac' }
  | { target: 'edge'; cacheKey: string }
  | { target: 'shard'; shardIndex: number; shardName: string };

/**
 * Deterministically decode a Director's Cut `jobId` into its owning target:
 *  - `edge-<cacheKey>` → served straight from Edge Cache / R2 (zero container wakeup)
 *  - `mac-<id>`        → routed back to `MAC_TUNNEL_URL`
 *  - `s<idx>-<id>`     → routed straight to Durable Object shard `clip-shard-<idx>`
 */
export function parseDirectorJobRoute(jobId: string): DirectorJobRoute | null {
  const trimmed = jobId.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('edge-')) {
    const cacheKey = trimmed.slice('edge-'.length);
    if (!cacheKey || !/^[a-zA-Z0-9._-]+$/.test(cacheKey)) return null;
    return { target: 'edge', cacheKey };
  }
  if (trimmed.startsWith('mac-')) {
    return { target: 'mac' };
  }
  const shardMatch = /^s([0-9]+)-[a-zA-Z0-9_-]+$/.exec(trimmed);
  if (shardMatch) {
    const idx = Number.parseInt(shardMatch[1], 10) % DIRECTOR_SHARD_COUNT;
    return { target: 'shard', shardIndex: idx, shardName: `clip-shard-${idx}` };
  }
  return null;
}

// Lightweight per-isolate sliding-window rate limiter (5 uncached Director's Cut renders/hr per IP)
const directorIpBuckets = new Map<string, number[]>();

export function checkDirectorEdgeRateLimit(
  ip: string,
  now = Date.now(),
  maxPerWindow = DIRECTOR_RATE_LIMIT.maxUncachedPerWindow,
  windowMs = DIRECTOR_RATE_LIMIT.windowMs,
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const key = ip.split(',')[0].trim().toLowerCase() || 'unknown';
  const cutoff = now - windowMs;
  const prev = directorIpBuckets.get(key) ?? [];
  const active = prev.filter(ts => ts > cutoff);
  if (active.length >= maxPerWindow) {
    directorIpBuckets.set(key, active);
    const retryAfterMs = Math.max(1000, active[0] + windowMs - now);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    };
  }
  active.push(now);
  directorIpBuckets.set(key, active);
  return {
    allowed: true,
    remaining: Math.max(0, maxPerWindow - active.length),
    retryAfterSec: 0,
  };
}

export function resetDirectorEdgeRateLimitForTest(): void {
  directorIpBuckets.clear();
}

function getClientIp(request: Request): string {
  const cf = request.headers.get('CF-Connecting-IP');
  if (cf && cf.trim()) return cf.trim();
  const xff = request.headers.get('X-Forwarded-For');
  if (xff && xff.trim()) return xff.split(',')[0].trim();
  return '0.0.0.0';
}

async function computeContentHashHex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 12 && i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function directorEdgeCacheRequest(cacheKey: string): Request {
  return new Request(`https://director.nshapes.internal/${encodeURIComponent(cacheKey)}`, {
    method: 'GET',
  });
}

function parseMetaFromCacheKey(cacheKey: string): { durationSec: 30 | 60 | 120; fps: 30 | 60 } {
  const durMatch = /-(\d+)s-\d+x\d+-(\d+)fps\.mp4$/i.exec(cacheKey);
  return {
    durationSec: normalizeDirectorDuration(durMatch ? durMatch[1] : 60),
    fps: normalizeDirectorFps(durMatch ? durMatch[2] : 30, 'cloudflare'),
  };
}

function buildEdgeHitJobStatus(
  cacheKey: string,
  routePrefix: string,
  meta: { durationSec: 30 | 60 | 120; fps: 30 | 60; videoBytes?: number },
): { job: DirectorJobStatus; pollUrl: string; videoUrl: string } {
  const jobId = `edge-${cacheKey}`;
  const cleanPrefix = routePrefix.replace(/\/+$/, '');
  const encodedId = encodeURIComponent(jobId);
  const pollUrl = `${cleanPrefix}/${encodedId}`;
  const videoUrl = `${cleanPrefix}/${encodedId}/video`;
  const now = Date.now();
  const job: DirectorJobStatus = {
    jobId,
    status: 'done',
    progress: 1,
    stageLabel: 'Ready (cached)',
    durationSec: meta.durationSec,
    fps: meta.fps,
    width: DIRECTOR_VIDEO_WIDTH,
    height: DIRECTOR_VIDEO_HEIGHT,
    cacheKey,
    cacheHit: true,
    videoPath: videoUrl,
    ...(meta.videoBytes ? { videoBytes: meta.videoBytes } : {}),
    actualDurationMs: meta.durationSec * 1000,
    renderMs: 0,
    createdAt: now,
    updatedAt: now,
  };
  return { job, pollUrl, videoUrl };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET' && path === '/health') {
      return jsonResponse({
        ok: true,
        service: 'nshapes-clip-renderer',
        macTunnelConfigured: Boolean(env.MAC_TUNNEL_URL),
        directorSupported: true,
        r2Configured: Boolean(env.DIRECTOR_BUCKET),
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
      });
    }

    // ─── Existing Fast 60 FPS Clip Render Route (Preserved Unchanged) ───────
    if (request.method === 'POST' && (path === '/render' || path === '/social/clips/render')) {
      let bodyText: string;
      let parsed: ClipRenderRequest;
      try {
        bodyText = await request.text();
        parsed = JSON.parse(bodyText) as ClipRenderRequest;
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400);
      }

      if (!parsed?.replayBundle?.recordingJson || !parsed?.replayBundle?.saveSnapshotJson) {
        return jsonResponse({ error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' }, 400);
      }

      const vp = resolveClipViewport({
        format: parsed.format,
        viewportWidth: parsed.viewportWidth,
        viewportHeight: parsed.viewportHeight,
        fps: parsed.fps,
      });

      const cache = caches.default;
      const cacheKeyUrl = parsed.replayId
        ? new Request(`https://clips.nshapes.internal/${buildClipCacheKey(parsed.replayId, vp)}`, {
            method: 'GET',
          })
        : null;

      if (cacheKeyUrl) {
        const cached = await cache.match(cacheKeyUrl);
        if (cached) {
          return withCors(cached, { 'X-Clip-Cache': 'EDGE-HIT' });
        }
      }

      const macUrl = env.MAC_TUNNEL_URL?.trim().replace(/\/+$/, '');
      if (macUrl) {
        try {
          const macRes = await fetch(`${macUrl}/render`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: bodyText,
            signal: AbortSignal.timeout(45_000),
          });
          if (macRes.ok && macRes.headers.get('Content-Type')?.includes('video/mp4')) {
            const response = withCors(macRes, { 'X-Clip-Cache': 'MAC-MISS' });
            if (cacheKeyUrl) {
              ctx.waitUntil(cache.put(cacheKeyUrl, response.clone()));
            }
            return response;
          }
        } catch (err) {
          console.log(
            JSON.stringify({
              event: 'mac_tunnel_fallback_to_cloudflare',
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        }
      }

      const shard = selectShardName(parsed.replayId);
      const id = env.CLIP_RENDERER.idFromName(shard);
      const stub = env.CLIP_RENDERER.get(id);

      const containerReq = new Request('http://container/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyText,
      });

      const containerRes = await stub.fetch(containerReq);
      if (!containerRes.ok) {
        const errText = await containerRes.text().catch(() => 'Container render failed.');
        return jsonResponse({ error: errText }, containerRes.status || 500);
      }

      const finalRes = withCors(containerRes, {
        'Cache-Control': 'public, max-age=86400',
      });
      if (cacheKeyUrl) {
        ctx.waitUntil(cache.put(cacheKeyUrl, finalRes.clone()));
      }
      return finalRes;
    }

    // ─── Director's Cut: Create Async Job (Edge Cache + Optional R2 + Shard Routing) ─
    if (request.method === 'POST' && (path === '/director/jobs' || path === '/social/director/jobs')) {
      let bodyText: string;
      let parsed: DirectorRenderRequest;
      try {
        bodyText = await request.text();
        parsed = JSON.parse(bodyText) as DirectorRenderRequest;
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400);
      }

      if (!parsed?.replayBundle?.recordingJson || !parsed?.replayBundle?.saveSnapshotJson) {
        return jsonResponse({ error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' }, 400);
      }

      const durationSec = normalizeDirectorDuration(parsed.durationSec);
      const queryFps = url.searchParams.get('fps');
      const macUrl = env.MAC_TUNNEL_URL?.trim().replace(/\/+$/, '');
      const fps = normalizeDirectorFps(
        queryFps ?? parsed.fps,
        macUrl ? 'local' : 'cloudflare',
      );
      const contentHash = parsed.replayId
        ? undefined
        : await computeContentHashHex(
            JSON.stringify({
              recordingJson: parsed.replayBundle.recordingJson,
              saveSnapshotJson: parsed.replayBundle.saveSnapshotJson,
              wardrobe: parsed.wardrobe ?? null,
              displayName: parsed.displayName ?? '',
              mode: parsed.mode ?? '',
            }),
          );
      const cacheKey = buildDirectorCacheKey({
        replayId: parsed.replayId,
        contentHash,
        durationSec,
        fps,
      });

      const cache = caches.default;
      const edgeReq = directorEdgeCacheRequest(cacheKey);
      const edgeHit = await cache.match(edgeReq);
      if (edgeHit) {
        const bytes = Number(edgeHit.headers.get('Content-Length')) || undefined;
        return jsonResponse(
          buildEdgeHitJobStatus(cacheKey, path, { durationSec, fps, videoBytes: bytes }),
          200,
          { 'X-Director-Cache': 'EDGE-HIT' },
        );
      }

      if (env.DIRECTOR_BUCKET) {
        try {
          const head = await env.DIRECTOR_BUCKET.head(cacheKey);
          if (head) {
            return jsonResponse(
              buildEdgeHitJobStatus(cacheKey, path, { durationSec, fps, videoBytes: head.size }),
              200,
              { 'X-Director-Cache': 'R2-HIT' },
            );
          }
        } catch (err) {
          console.log(
            JSON.stringify({
              event: 'director_r2_head_error',
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        }
      }

      // Per-IP sliding-window rate limit for uncached Director's Cut renders
      const clientIp = getClientIp(request);
      const rate = checkDirectorEdgeRateLimit(clientIp);
      if (!rate.allowed) {
        return jsonResponse(
          {
            error: `Rate limit exceeded (${DIRECTOR_RATE_LIMIT.maxUncachedPerWindow} uncached Director's Cut renders per hour).`,
            retryAfterSec: rate.retryAfterSec,
          },
          429,
          { 'Retry-After': String(rate.retryAfterSec) },
        );
      }

      // Optional Mac Tunnel fast-path before Cloudflare Container
      if (macUrl) {
        try {
          const macRes = await fetch(`${macUrl}/director/jobs${url.search}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': clientIp,
              'X-Director-Shard': 'mac',
            },
            body: bodyText,
            signal: AbortSignal.timeout(8_000),
          });
          if (macRes.ok || macRes.status === 429) {
            return withCors(macRes);
          }
        } catch (err) {
          console.log(
            JSON.stringify({
              event: 'director_mac_tunnel_fallback_to_cloudflare',
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        }
      }

      // Deterministic Durable Object shard selection; embed `s<idx>` prefix into jobId!
      const shardIndex = selectShardIndex(parsed.replayId || contentHash);
      const shardName = `clip-shard-${shardIndex}`;
      const stub = env.CLIP_RENDERER.get(env.CLIP_RENDERER.idFromName(shardName));

      const containerReq = new Request(`http://container/director/jobs${url.search}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': clientIp,
          'X-Director-Shard': `s${shardIndex}`,
        },
        body: bodyText,
      });

      const containerRes = await stub.fetch(containerReq);
      return withCors(containerRes);
    }

    // ─── Director's Cut: Download Finished MP4 (Edge / R2 / Shard Streaming) ─
    const directorVideoMatch = /^\/(?:social\/)?director\/jobs\/([^/]+)\/video$/i.exec(path);
    if (request.method === 'GET' && directorVideoMatch) {
      let jobId: string;
      try {
        jobId = decodeURIComponent(directorVideoMatch[1]);
      } catch {
        return jsonResponse({ error: 'Invalid jobId encoding.' }, 400);
      }

      const route = parseDirectorJobRoute(jobId);
      if (!route) {
        return jsonResponse({ error: 'Unknown Director job ID.' }, 404);
      }

      const cache = caches.default;

      if (route.target === 'edge') {
        const edgeReq = directorEdgeCacheRequest(route.cacheKey);
        const edgeHit = await cache.match(edgeReq);
        if (edgeHit) {
          return withCors(edgeHit, { 'X-Director-Cache': 'EDGE-HIT' });
        }
        if (env.DIRECTOR_BUCKET) {
          const obj = await env.DIRECTOR_BUCKET.get(route.cacheKey);
          if (obj && obj.body) {
            const meta = parseMetaFromCacheKey(route.cacheKey);
            const r2Res = withCors(
              new Response(obj.body, {
                status: 200,
                headers: {
                  'Content-Type': obj.httpMetadata?.contentType || 'video/mp4',
                  'Content-Length': String(obj.size),
                  'Cache-Control': 'public, max-age=86400',
                  'X-Director-Cache': 'R2-HIT',
                  'X-Director-Cache-Key': route.cacheKey,
                  'X-Director-Duration-Sec': obj.customMetadata?.durationSec || String(meta.durationSec),
                  'X-Director-Fps': obj.customMetadata?.fps || String(meta.fps),
                  'X-Director-Width': String(DIRECTOR_VIDEO_WIDTH),
                  'X-Director-Height': String(DIRECTOR_VIDEO_HEIGHT),
                },
              }),
            );
            ctx.waitUntil(cache.put(edgeReq, r2Res.clone()));
            return r2Res;
          }
        }
        return jsonResponse({ error: 'Cached Director video expired.' }, 404);
      }

      let upstreamRes: Response;
      if (route.target === 'mac') {
        const macUrl = env.MAC_TUNNEL_URL?.trim().replace(/\/+$/, '');
        if (!macUrl) {
          return jsonResponse({ error: 'Mac renderer tunnel is not configured.' }, 502);
        }
        upstreamRes = await fetch(`${macUrl}/director/jobs/${encodeURIComponent(jobId)}/video`, {
          method: 'GET',
        });
      } else {
        const stub = env.CLIP_RENDERER.get(env.CLIP_RENDERER.idFromName(route.shardName));
        upstreamRes = await stub.fetch(
          new Request(`http://container/director/jobs/${encodeURIComponent(jobId)}/video`, {
            method: 'GET',
          }),
        );
      }

      if (!upstreamRes.ok) {
        return withCors(upstreamRes);
      }

      const finalRes = withCors(upstreamRes, {
        'Cache-Control': 'public, max-age=86400',
      });
      const cacheKey = finalRes.headers.get('X-Director-Cache-Key');
      if (cacheKey && finalRes.headers.get('Content-Type')?.includes('video/mp4')) {
        const edgeReq = directorEdgeCacheRequest(cacheKey);
        ctx.waitUntil(cache.put(edgeReq, finalRes.clone()));
        if (env.DIRECTOR_BUCKET) {
          const r2Clone = finalRes.clone();
          const durationHeader = finalRes.headers.get('X-Director-Duration-Sec') || '60';
          const fpsHeader = finalRes.headers.get('X-Director-Fps') || '30';
          ctx.waitUntil(
            env.DIRECTOR_BUCKET.put(cacheKey, r2Clone.body, {
              httpMetadata: {
                contentType: 'video/mp4',
                cacheControl: 'public, max-age=86400',
              },
              customMetadata: {
                durationSec: durationHeader,
                fps: fpsHeader,
              },
            }).catch(() => {}),
          );
        }
      }
      return finalRes;
    }

    // ─── Director's Cut: Poll Live Job Status (Exact Shard Routing) ─────────
    const directorPollMatch = /^\/(?:social\/)?director\/jobs\/([^/]+)$/i.exec(path);
    if (request.method === 'GET' && directorPollMatch) {
      let jobId: string;
      try {
        jobId = decodeURIComponent(directorPollMatch[1]);
      } catch {
        return jsonResponse({ error: 'Invalid jobId encoding.' }, 400);
      }

      const route = parseDirectorJobRoute(jobId);
      if (!route) {
        return jsonResponse({ error: 'Unknown Director job ID.' }, 404);
      }

      if (route.target === 'edge') {
        const cache = caches.default;
        const edgeHit = await cache.match(directorEdgeCacheRequest(route.cacheKey));
        const r2Head = !edgeHit && env.DIRECTOR_BUCKET
          ? await env.DIRECTOR_BUCKET.head(route.cacheKey).catch(() => null)
          : null;
        if (!edgeHit && !r2Head) {
          return jsonResponse({ error: 'Cached Director job expired.' }, 404);
        }
        const meta = parseMetaFromCacheKey(route.cacheKey);
        const bytes = edgeHit
          ? Number(edgeHit.headers.get('Content-Length')) || undefined
          : r2Head?.size;
        const prefix = path.startsWith('/social/') ? '/social/director/jobs' : '/director/jobs';
        const { job } = buildEdgeHitJobStatus(route.cacheKey, prefix, {
          ...meta,
          videoBytes: bytes,
        });
        return jsonResponse(job, 200, {
          'X-Director-Cache': edgeHit ? 'EDGE-HIT' : 'R2-HIT',
        });
      }

      if (route.target === 'mac') {
        const macUrl = env.MAC_TUNNEL_URL?.trim().replace(/\/+$/, '');
        if (!macUrl) {
          return jsonResponse({ error: 'Mac renderer tunnel is not configured.' }, 502);
        }
        const macRes = await fetch(`${macUrl}/director/jobs/${encodeURIComponent(jobId)}`, {
          method: 'GET',
        });
        return withCors(macRes);
      }

      const stub = env.CLIP_RENDERER.get(env.CLIP_RENDERER.idFromName(route.shardName));
      const containerRes = await stub.fetch(
        new Request(`http://container/director/jobs/${encodeURIComponent(jobId)}`, {
          method: 'GET',
        }),
      );
      return withCors(containerRes);
    }

    return jsonResponse({ error: 'Not Found' }, 404);
  },
} satisfies ExportedHandler<Env>;
