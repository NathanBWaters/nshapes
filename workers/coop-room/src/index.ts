import {
  generateRoomCode,
  normalizeRoomCode,
  type CoopCreateRoomResponse,
} from '../../../src/coop/protocol';
import type {
  PairFriendRequest,
  SubmitRunRequest,
  UpsertProfileRequest,
} from '../../../src/social/protocol';
import { CoopRoom } from './coopRoom';
import { SocialHub, type SocialEnv } from './socialHub';
import { renderReplayOgSvg, renderReplayShareHtml } from './ogCard';

export { CoopRoom, SocialHub };
export type Env = SocialEnv;

const SOCIAL_HUB_INSTANCE_NAME = 'global-v1';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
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

async function handleCreateRoom(env: Env): Promise<Response> {
  // Retry up to 8 times in the rare event a randomly generated 4-char code is already active.
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateRoomCode();
    const stub = env.COOP_ROOM.getByName(code);
    const result = await stub.initRoom(code);
    if (result.initialized) {
      const payload: CoopCreateRoomResponse = {
        code: result.code,
        wsPath: `/room/${result.code}/ws`,
      };
      return jsonResponse(payload, 201);
    }
  }
  return jsonResponse({ error: 'Unable to allocate unique room code.' }, 503);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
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
      if (request.method === 'POST' && path === '/room') {
        return await handleCreateRoom(env);
      }

      const wsMatch = /^\/room\/([^/]+)\/ws$/i.exec(path);
      if (request.method === 'GET' && wsMatch) {
        const code = normalizeRoomCode(decodeURIComponent(wsMatch[1]));
        if (!code) {
          return jsonResponse({ error: 'Invalid 4-character room code.' }, 400);
        }
        const stub = env.COOP_ROOM.getByName(code);
        return await stub.fetch(request);
      }

      // ─── Social, Friends, Leaderboards & Replays Routes ───────────────────
      const socialHub = env.SOCIAL_HUB.getByName(SOCIAL_HUB_INSTANCE_NAME);
      const token = extractBearerToken(request);

      if (request.method === 'POST' && path === '/social/profile') {
        const body = await parseJsonBody<UpsertProfileRequest>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        const res = await socialHub.upsertProfile(body, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse({ profile: res.profile, created: res.created }, res.created ? 201 : 200);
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
        const friendId = decodeURIComponent(delFriendMatch[1]);
        const res = await socialHub.removeFriend(friendId, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse({ removed: res.removed });
      }

      if (request.method === 'POST' && path === '/social/runs') {
        const body = await parseJsonBody<SubmitRunRequest>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        const res = await socialHub.submitRun(body, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse(res.data, 201);
      }

      if (request.method === 'GET' && path === '/social/leaderboard') {
        const scope = url.searchParams.get('scope') ?? '';
        const metric = url.searchParams.get('metric');
        const view = url.searchParams.get('view');
        const rawLimit = url.searchParams.get('limit');
        const limit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;
        const res = await socialHub.getLeaderboard({ scope, metric, view, limit }, token);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse(res.data);
      }

      const replayMatch = /^\/social\/replay\/([^/]+)$/i.exec(path);
      if (request.method === 'GET' && replayMatch) {
        const replayId = decodeURIComponent(replayMatch[1]);
        const res = await socialHub.getReplay(replayId);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return jsonResponse(res.data);
      }

      // ─── Dynamic Social Open Graph Card & Share Landing Redirect ──────────
      const ogMatch = /^\/og\/([^/]+)$/i.exec(path);
      if (request.method === 'GET' && ogMatch) {
        const replayId = decodeURIComponent(ogMatch[1]);
        const res = await socialHub.getReplay(replayId);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return withCors(
          new Response(renderReplayOgSvg(res.data), {
            status: 200,
            headers: {
              'Content-Type': 'image/svg+xml; charset=utf-8',
              'Cache-Control': 'public, max-age=3600',
            },
          }),
        );
      }

      const shareMatch = /^\/r\/([^/]+)$/i.exec(path);
      if (request.method === 'GET' && shareMatch) {
        const replayId = decodeURIComponent(shareMatch[1]);
        const res = await socialHub.getReplay(replayId);
        if (!res.ok) return jsonResponse({ error: res.error }, res.status);
        return withCors(
          new Response(renderReplayShareHtml(res.data, url.origin, env.APP_BASE_URL), {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'public, max-age=300',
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
