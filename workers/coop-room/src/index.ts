import {
  generateRoomCode,
  isCoopRoomMode,
  normalizeRoomCode,
  type CoopCreateRoomResponse,
  type CoopRoomMode,
} from '../../../src/coop/protocol';
import type {
  PairFriendRequest,
  PatchProfileRequest,
  SubmitRunRequest,
  UpsertProfileRequest,
} from '../../../src/social/protocol';
import type {
  ResolveItemFeedbackRequest,
  SubmitItemFeedbackRequest,
} from '../../../src/feedback/protocol';
import {
  buildClipCacheKey,
  resolveClipViewport,
  type ClipRenderRequest,
} from '../../../src/social/clipRenderProtocol';
import { CoopRoom } from './coopRoom';
import { SocialHub, type SocialEnv } from './socialHub';
import { renderReplayOgSvg, renderReplayShareHtml } from './ogCard';

export { CoopRoom, SocialHub };
export type Env = SocialEnv;

const SOCIAL_HUB_INSTANCE_NAME = 'global-v1';
const DEFAULT_CLIP_RENDERER_URL = 'https://nshapes-clip-renderer.nshapes-coop-room.workers.dev';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
  'Access-Control-Expose-Headers':
    'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Duration-Ms, X-Clip-Render-Ms, X-Clip-Format, X-Clip-Cache, X-Director-Cache, X-Director-Cache-Key, X-Director-Duration-Sec, X-Director-Fps, X-Director-Width, X-Director-Height, X-Director-Render-Ms, Retry-After',
};

function withCors(response: Response): Response {
  // Never wrap a 101 WebSocket upgrade response; browsers & workerd require the original upgrade Response.
  if (response.status === 101) {
    return response;
  }
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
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

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : null;
}

async function parseJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

async function handleCreateRoom(request: Request, env: Env): Promise<Response> {
  const body = await parseJsonBody<{ mode?: unknown }>(request);
  const mode: CoopRoomMode = isCoopRoomMode(body?.mode) ? body.mode : 'summit';

  // Retry up to 8 times in the rare event a randomly generated 4-char code is already active.
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateRoomCode();
    const stub = env.COOP_ROOM.getByName(code);
    const result = await stub.initRoom(code, mode);
    if (result.initialized) {
      const payload: CoopCreateRoomResponse = {
        code: result.code,
        wsPath: `/room/${result.code}/ws`,
        mode: result.mode,
      };
      return jsonResponse(payload, 201);
    }
  }
  return jsonResponse({ error: 'Unable to allocate unique room code.' }, 503);
}

function safeDecodeUriComponent(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (request.method === 'GET' && path === '/health') {
        return jsonResponse({ ok: true });
      }

      // ─── Existing Co-Op Room Routes ───────────────────────────────────────
      if (request.method === 'POST' && (path === '/room' || path === '/rooms')) {
        return await handleCreateRoom(request, env);
      }

      const wsMatch = /^\/room\/([^/]+)\/ws$/i.exec(path);
      if (request.method === 'GET' && wsMatch) {
        const decodedCode = safeDecodeUriComponent(wsMatch[1]);
        const code = decodedCode ? normalizeRoomCode(decodedCode) : null;
        if (!code) {
          return jsonResponse({ error: 'Invalid 4-character room code.' }, 400);
        }
        const stub = env.COOP_ROOM.getByName(code);
        return await stub.fetch(request);
      }

      // ─── Social, Friends, Leaderboards & Replays Routes ───────────────────
      const socialHub = env.SOCIAL_HUB.getByName(SOCIAL_HUB_INSTANCE_NAME);
      const token = extractBearerToken(request);

      if (request.method === 'GET' && path === '/social/profile') {
        const res = await socialHub.getProfile(token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse({ profile: res.profile });
      }

      if (request.method === 'POST' && path === '/social/profile') {
        const body = await parseJsonBody<UpsertProfileRequest>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        const res = await socialHub.upsertProfile(body, token);
        if (!res.ok) {
          return jsonResponse(
            { error: res.error, ...(res.reason ? { reason: res.reason } : {}) },
            res.status,
          );
        }
        return jsonResponse({ profile: res.profile, created: res.created }, res.created ? 201 : 200);
      }

      if (request.method === 'PATCH' && path === '/social/profile') {
        const body = await parseJsonBody<PatchProfileRequest>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        const res = await socialHub.patchProfile(body, token);
        if (!res.ok) {
          return jsonResponse(
            { error: res.error, ...(res.reason ? { reason: res.reason } : {}) },
            res.status,
          );
        }
        return jsonResponse({ profile: res.profile });
      }

      if (request.method === 'GET' && path === '/social/friends') {
        const res = await socialHub.listFriends(token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse({ friends: res.friends });
      }

      if (request.method === 'POST' && path === '/social/friends/pair') {
        const body = await parseJsonBody<PairFriendRequest>(request);
        if (!body || typeof body.friendCode !== 'string') {
          return jsonResponse({ error: 'Missing friendCode.' }, 400);
        }
        const res = await socialHub.pairFriend(body.friendCode, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse(res.data, res.data.alreadyFriends ? 200 : 201);
      }

      const delFriendMatch = /^\/social\/friends\/([^/]+)$/i.exec(path);
      if (request.method === 'DELETE' && delFriendMatch) {
        const friendId = safeDecodeUriComponent(delFriendMatch[1]);
        if (!friendId) return jsonResponse({ error: 'Invalid friendId encoding.' }, 400);
        const res = await socialHub.removeFriend(friendId, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse({ removed: res.removed });
      }

      if (request.method === 'POST' && path === '/social/runs') {
        const body = await parseJsonBody<SubmitRunRequest>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        const res = await socialHub.submitRun(body, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse(res.data, res.deduped ? 200 : 201);
      }

      if (request.method === 'GET' && path === '/social/leaderboard') {
        const scope = url.searchParams.get('scope') ?? '';
        const metric = url.searchParams.get('metric');
        const view = url.searchParams.get('view');
        const rawLimit = url.searchParams.get('limit');
        const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;
        const limit = Number.isFinite(parsedLimit) ? parsedLimit : undefined;
        const res = await socialHub.getLeaderboard({ scope, metric, view, limit }, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse(res.data);
      }

      const replayMatch = /^\/social\/replay\/([^/]+)$/i.exec(path);
      if (request.method === 'GET' && replayMatch) {
        const replayId = safeDecodeUriComponent(replayMatch[1]);
        if (!replayId) return jsonResponse({ error: 'Invalid replayId encoding.' }, 400);
        const res = await socialHub.getReplay(replayId);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse(res.data);
      }

      // ─── Server-Side 60 FPS Clip Rendering (Cloudflare Container / Mac Tunnel) ─
      if (request.method === 'POST' && path === '/social/clips/render') {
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
        const edgeCache =
          typeof caches !== 'undefined'
            ? ((caches as unknown as { default?: Cache }).default ?? null)
            : null;
        const cacheReq =
          edgeCache && parsed.replayId
            ? new Request(`https://clips.nshapes.internal/${buildClipCacheKey(parsed.replayId, vp)}`, {
                method: 'GET',
              })
            : null;
        if (edgeCache && cacheReq) {
          const hit = await edgeCache.match(cacheReq);
          if (hit) {
            const hitHeaders = new Headers(hit.headers);
            hitHeaders.set('X-Clip-Cache', 'EDGE-HIT');
            return withCors(new Response(hit.body, { status: hit.status, headers: hitHeaders }));
          }
        }

        const rendererBase = (env.CLIP_RENDERER_URL || DEFAULT_CLIP_RENDERER_URL).replace(/\/+$/, '');
        try {
          const upstream = await fetch(`${rendererBase}/render`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: bodyText,
          });
          if (!upstream.ok) {
            const errText = await upstream.text().catch(() => 'Clip renderer unavailable.');
            return jsonResponse({ error: errText || 'Clip renderer unavailable.' }, upstream.status || 502);
          }
          const out = withCors(upstream);
          if (edgeCache && cacheReq && ctx && typeof ctx.waitUntil === 'function') {
            ctx.waitUntil(edgeCache.put(cacheReq, out.clone()));
          }
          return out;
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? `Clip renderer unreachable: ${err.message}`
                  : 'Clip renderer unreachable.',
            },
            502,
          );
        }
      }

      // ─── Director's Cut Async Proxy (`/social/director/*` → `CLIP_RENDERER_URL`) ─
      if (request.method === 'POST' && path === '/social/director/jobs') {
        let bodyText: string;
        let parsed: { replayBundle?: { recordingJson?: string; saveSnapshotJson?: string } };
        try {
          bodyText = await request.text();
          parsed = JSON.parse(bodyText) as typeof parsed;
        } catch {
          return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        }
        if (!parsed?.replayBundle?.recordingJson || !parsed?.replayBundle?.saveSnapshotJson) {
          return jsonResponse({ error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' }, 400);
        }

        const rendererBase = (env.CLIP_RENDERER_URL || DEFAULT_CLIP_RENDERER_URL).replace(/\/+$/, '');
        const forwardIp =
          request.headers.get('CF-Connecting-IP') ||
          request.headers.get('X-Forwarded-For') ||
          '';
        try {
          const upstream = await fetch(`${rendererBase}/director/jobs${url.search}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(forwardIp ? { 'X-Forwarded-For': forwardIp } : {}),
            },
            body: bodyText,
          });
          const upstreamType = upstream.headers.get('Content-Type') || '';
          if (upstream.ok && upstreamType.includes('application/json')) {
            const data = (await upstream.json()) as {
              job?: { jobId?: string; videoPath?: string };
              pollUrl?: string;
              videoUrl?: string;
            };
            const rewriteUrl = (u?: string) =>
              typeof u === 'string' && u.startsWith('/director/jobs/')
                ? `/social${u}`
                : u;
            const rewritten = {
              ...data,
              ...(data.job
                ? {
                    job: {
                      ...data.job,
                      ...(data.job.videoPath
                        ? { videoPath: rewriteUrl(data.job.videoPath) }
                        : {}),
                    },
                  }
                : {}),
              ...(data.pollUrl ? { pollUrl: rewriteUrl(data.pollUrl) } : {}),
              ...(data.videoUrl ? { videoUrl: rewriteUrl(data.videoUrl) } : {}),
            };
            const headers = new Headers(upstream.headers);
            headers.delete('Content-Length');
            return withCors(
              new Response(JSON.stringify(rewritten), {
                status: upstream.status,
                headers,
              }),
            );
          }
          return withCors(upstream);
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? `Director renderer unreachable: ${err.message}`
                  : 'Director renderer unreachable.',
            },
            502,
          );
        }
      }

      const directorVideoMatch = /^\/social\/director\/jobs\/([^/]+)\/video$/i.exec(path);
      if (request.method === 'GET' && directorVideoMatch) {
        const jobId = safeDecodeUriComponent(directorVideoMatch[1]);
        if (!jobId) return jsonResponse({ error: 'Invalid jobId encoding.' }, 400);
        const rendererBase = (env.CLIP_RENDERER_URL || DEFAULT_CLIP_RENDERER_URL).replace(/\/+$/, '');
        try {
          const upstream = await fetch(
            `${rendererBase}/director/jobs/${encodeURIComponent(jobId)}/video`,
            { method: 'GET' },
          );
          return withCors(upstream);
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? `Director renderer unreachable: ${err.message}`
                  : 'Director renderer unreachable.',
            },
            502,
          );
        }
      }

      const directorPollMatch = /^\/social\/director\/jobs\/([^/]+)$/i.exec(path);
      if (request.method === 'GET' && directorPollMatch) {
        const jobId = safeDecodeUriComponent(directorPollMatch[1]);
        if (!jobId) return jsonResponse({ error: 'Invalid jobId encoding.' }, 400);
        const rendererBase = (env.CLIP_RENDERER_URL || DEFAULT_CLIP_RENDERER_URL).replace(/\/+$/, '');
        try {
          const upstream = await fetch(
            `${rendererBase}/director/jobs/${encodeURIComponent(jobId)}`,
            { method: 'GET' },
          );
          return withCors(upstream);
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? `Director renderer unreachable: ${err.message}`
                  : 'Director renderer unreachable.',
            },
            502,
          );
        }
      }

      // ─── Item Feedback Routes (Weapons, Evolutions, Passives & Fighters) ─
      if (request.method === 'POST' && path === '/feedback') {
        const body = await parseJsonBody<SubmitItemFeedbackRequest>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        const res = await socialHub.upsertFeedback(body, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse({ entry: res.entry, created: res.created }, res.created ? 201 : 200);
      }

      if (request.method === 'GET' && path === '/feedback/mine') {
        const playerCode = url.searchParams.get('playerCode');
        const res = await socialHub.listMyFeedback(token, playerCode);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse(res.data);
      }

      if (request.method === 'GET' && path === '/feedback') {
        const rawSince = url.searchParams.get('since');
        const rawLimit = url.searchParams.get('limit');
        const since = rawSince ? Number.parseInt(rawSince, 10) : undefined;
        const limit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;
        const res = await socialHub.listFeedback({
          status: url.searchParams.get('status'),
          verdict: url.searchParams.get('verdict'),
          targetType: url.searchParams.get('targetType'),
          targetId: url.searchParams.get('targetId'),
          author: url.searchParams.get('author'),
          era: url.searchParams.get('era'),
          since: Number.isFinite(since) ? since : undefined,
          limit: Number.isFinite(limit) ? limit : undefined,
        });
        return jsonResponse(res.data);
      }

      const patchFeedbackMatch = /^\/feedback\/([^/]+)$/i.exec(path);
      if (request.method === 'PATCH' && patchFeedbackMatch) {
        const id = safeDecodeUriComponent(patchFeedbackMatch[1]);
        if (!id) return jsonResponse({ error: 'Invalid feedback id encoding.' }, 400);
        const body = await parseJsonBody<ResolveItemFeedbackRequest>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        const adminKey = request.headers.get('X-Admin-Key') || token;
        const res = await socialHub.resolveFeedback(id, body, adminKey);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse({ entry: res.entry });
      }

      const delFeedbackMatch = /^\/feedback\/([^/]+)\/(.+)$/i.exec(path);
      if (request.method === 'DELETE' && delFeedbackMatch) {
        const targetType = safeDecodeUriComponent(delFeedbackMatch[1]);
        const targetId = safeDecodeUriComponent(delFeedbackMatch[2]);
        if (!targetType || !targetId) {
          return jsonResponse({ error: 'Invalid feedback target encoding.' }, 400);
        }
        const playerCode = url.searchParams.get('playerCode');
        const res = await socialHub.deleteMyFeedback(targetType, targetId, token, playerCode);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse({ removed: res.removed });
      }

      // ─── Dynamic Social Open Graph Card & Share Landing Redirect ──────────
      const ogMatch = /^\/og\/([^/]+)$/i.exec(path);
      if (request.method === 'GET' && ogMatch) {
        const replayId = safeDecodeUriComponent(ogMatch[1]);
        if (!replayId) return jsonResponse({ error: 'Invalid replayId encoding.' }, 400);
        const res = await socialHub.getReplay(replayId);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return withCors(
          new Response(renderReplayOgSvg(res.data), {
            status: 200,
            headers: {
              'Content-Type': 'image/svg+xml; charset=utf-8',
              'Cache-Control': 'public, max-age=60',
            },
          }),
        );
      }

      const shareMatch = /^\/r\/([^/]+)$/i.exec(path);
      if (request.method === 'GET' && shareMatch) {
        const replayId = safeDecodeUriComponent(shareMatch[1]);
        if (!replayId) return jsonResponse({ error: 'Invalid replayId encoding.' }, 400);
        const res = await socialHub.getReplay(replayId);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return withCors(
          new Response(renderReplayShareHtml(res.data, url.origin, env.APP_BASE_URL), {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'public, max-age=60',
            },
          }),
        );
      }

      return jsonResponse({ error: 'Not Found' }, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal Server Error';
      console.error({ message: 'coop-room worker error', error: message });
      return jsonResponse({ error: 'Internal Server Error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
