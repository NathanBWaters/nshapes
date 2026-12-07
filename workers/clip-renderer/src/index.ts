import { Container } from '@cloudflare/containers';
import {
  buildClipCacheKey,
  resolveClipViewport,
  type ClipRenderRequest,
} from '../../../src/social/clipRenderProtocol';

/**
 * Serverless Cloudflare Container running Playwright Chromium + ffmpeg at locked
 * 60.000 FPS. Automatically scales to zero after 2 minutes of inactivity so idle
 * cost is $0.
 */
export class ClipRendererContainer extends Container<Env> {
  defaultPort = 8788;
  sleepAfter = '2m';
  envVars = {
    CLIP_RENDER_MODE: 'cloudflare',
    CLIP_APP_BASE_URL: 'https://nathanbwaters.github.io/nshapes',
  };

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
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Expose-Headers':
    'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Duration-Ms, X-Clip-Render-Ms, X-Clip-Format, X-Clip-Cache',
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

function jsonResponse(body: unknown, status = 200): Response {
  return withCors(Response.json(body, { status }));
}

function selectShardName(replayId: string | null | undefined): string {
  // Spread concurrent renders cleanly across up to 4 warm container shards while
  // routing identical replayIds to the same shard for warm browser/memory cache hits.
  const id = (replayId || 'default').trim().toUpperCase();
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return `clip-shard-${hash % 4}`;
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
      });
    }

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

      // Check Cloudflare Edge Cache when a canonical replayId is provided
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

      // Optional Mac Tunnel fast-path (when configured and awake) before falling back to Cloudflare Container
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

    return jsonResponse({ error: 'Not Found' }, 404);
  },
} satisfies ExportedHandler<Env>;
