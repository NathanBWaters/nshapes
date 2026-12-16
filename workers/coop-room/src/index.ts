import { generateRoomCode, isCoopRoomMode, normalizeRoomCode, type CoopCreateRoomResponse, type CoopRoomMode } from '../../../src/coop/protocol';
import type { PairFriendRequest, PatchProfileRequest, SubmitRunRequest, UpsertProfileRequest } from '../../../src/social/protocol';
import type { ResolveItemFeedbackRequest, SubmitItemFeedbackRequest } from '../../../src/feedback/protocol';
import { buildClipCacheKey, resolveClipViewport, type ClipRenderRequest } from '../../../src/social/clipRenderProtocol';
import { safeJsonParse } from './shared';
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
  if (response.status === 101) return response; // Never wrap a 101 WebSocket upgrade response
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const jsonRes = (body: unknown, status = 200): Response => withCors(Response.json(body, { status }));
const errRes = (error: string, status: number): Response => jsonRes({ error }, status);
const safeDecode = (raw: string): string | null => { try { return decodeURIComponent(raw); } catch { return null; } };
const intParam = (q: URLSearchParams, name: string): number | undefined => { const n = Number.parseInt(q.get(name) ?? '', 10); return Number.isFinite(n) ? n : undefined; };
const rendererBase = (env: Env): string => (env.CLIP_RENDERER_URL || DEFAULT_CLIP_RENDERER_URL).replace(/\/+$/, '');
const extractBearerToken = (req: Request): string | null => /^Bearer\s+(.+)$/i.exec((req.headers.get('Authorization') ?? '').trim())?.[1].trim() ?? null;
const parseJson = async <T>(req: Request): Promise<T | null> => { try { return (await req.json()) as T; } catch { return null; } };
const withBody = async <T>(req: Request, fn: (body: T) => Promise<Response>): Promise<Response> => { const b = await parseJson<T>(req); return b ? fn(b) : errRes("We couldn't read that request — please try again.", 400); };
const withDecoded = (raw: string, _label: string, fn: (val: string) => Promise<Response>): Promise<Response> | Response => { const v = safeDecode(raw); return v ? fn(v) : errRes('That link or code looks incomplete — please double-check it.', 400); };

type RpcFail = { ok: false; status: number; error: string; reason?: string };
function rpcJson<R extends { ok: true } | RpcFail>(
  res: R, pick: (ok: Extract<R, { ok: true }>) => unknown, status: number | ((ok: Extract<R, { ok: true }>) => number) = 200,
): Response {
  if (!res.ok) return jsonRes({ error: res.error, ...(res.reason ? { reason: res.reason } : {}) }, res.status);
  const ok = res as Extract<R, { ok: true }>;
  return jsonRes(pick(ok), typeof status === 'function' ? status(ok) : status);
}

async function parseReplayBody<T extends { replayBundle?: { recordingJson?: string; saveSnapshotJson?: string } }>(
  req: Request,
): Promise<{ bodyText: string; parsed: T } | Response> {
  const bodyText = await req.text().catch(() => '');
  const parsed = safeJsonParse<T | null>(bodyText, null);
  if (!parsed) return errRes("We couldn't read that request — please try again.", 400);
  if (!parsed.replayBundle?.recordingJson || !parsed.replayBundle?.saveSnapshotJson) {
    return errRes('This replay is missing data needed to create a video.', 400);
  }
  return { bodyText, parsed };
}

async function fetchRenderer(url: string, init: RequestInit, label: string): Promise<Response | { failed: Response }> {
  try { return await fetch(url, init); } catch (err) {
    console.error({ message: `${label} fetch error`, error: err instanceof Error ? err.message : String(err) });
    return { failed: errRes('The video maker is taking a quick breather — try again in a moment.', 502) };
  }
}

async function handleCreateRoom(req: Request, env: Env): Promise<Response> {
  const body = await parseJson<{ mode?: unknown }>(req);
  const mode: CoopRoomMode = isCoopRoomMode(body?.mode) ? body.mode : 'summit';
  for (let i = 0; i < 8; i++) {
    const code = generateRoomCode();
    const res = await env.COOP_ROOM.getByName(code).initRoom(code, mode);
    if (res.initialized) {
      return jsonRes({ code: res.code, wsPath: `/room/${res.code}/ws`, mode: res.mode } satisfies CoopCreateRoomResponse, 201);
    }
  }
  return errRes('Party rooms are busy right now — please try again in a moment.', 503);
}

async function handleClipRender(req: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const body = await parseReplayBody<ClipRenderRequest>(req);
  if (body instanceof Response) return body;
  const { bodyText, parsed } = body;
  const vp = resolveClipViewport({ format: parsed.format, viewportWidth: parsed.viewportWidth, viewportHeight: parsed.viewportHeight, fps: parsed.fps });
  const edgeCache = typeof caches !== 'undefined' ? ((caches as unknown as { default?: Cache }).default ?? null) : null;
  const cacheReq = edgeCache && parsed.replayId ? new Request(`https://clips.trioevo.internal/${buildClipCacheKey(parsed.replayId, vp)}`, { method: 'GET' }) : null;
  if (edgeCache && cacheReq) {
    const hit = await edgeCache.match(cacheReq);
    if (hit) {
      const h = new Headers(hit.headers);
      h.set('X-Clip-Cache', 'EDGE-HIT');
      return withCors(new Response(hit.body, { status: hit.status, headers: h }));
    }
  }
  const upstream = await fetchRenderer(`${rendererBase(env)}/render`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: bodyText }, 'Clip renderer');
  if (!(upstream instanceof Response)) return upstream.failed;
  if (!upstream.ok) return errRes('The video maker is taking a quick breather — try again in a moment.', upstream.status || 502);
  const out = withCors(upstream);
  if (edgeCache && cacheReq && ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(edgeCache.put(cacheReq, out.clone()));
  return out;
}

async function handleDirectorJobCreate(req: Request, url: URL, env: Env): Promise<Response> {
  const body = await parseReplayBody<{ replayBundle?: { recordingJson?: string; saveSnapshotJson?: string } }>(req);
  if (body instanceof Response) return body;
  const ip = req.headers.get('CF-Connecting-IP') || req.headers.get('X-Forwarded-For') || '';
  const upstream = await fetchRenderer(
    `${rendererBase(env)}/director/jobs${url.search}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json', ...(ip ? { 'X-Forwarded-For': ip } : {}) }, body: body.bodyText },
    'Director renderer',
  );
  if (!(upstream instanceof Response)) return upstream.failed;
  const isJson = (upstream.headers.get('Content-Type') || '').includes('application/json');
  if (!upstream.ok && !isJson) return errRes("Director's Cut is taking a quick breather — try again in a moment.", upstream.status || 502);
  if (!upstream.ok || !isJson) return withCors(upstream);

  const data = (await upstream.json()) as { job?: { jobId?: string; videoPath?: string }; pollUrl?: string; videoUrl?: string };
  const rw = (u?: string) => (typeof u === 'string' && u.startsWith('/director/jobs/') ? `/social${u}` : u);
  const rewritten = {
    ...data,
    ...(data.job ? { job: { ...data.job, ...(data.job.videoPath ? { videoPath: rw(data.job.videoPath) } : {}) } } : {}),
    ...(data.pollUrl ? { pollUrl: rw(data.pollUrl) } : {}),
    ...(data.videoUrl ? { videoUrl: rw(data.videoUrl) } : {}),
  };
  const headers = new Headers(upstream.headers);
  headers.delete('Content-Length');
  return withCors(new Response(JSON.stringify(rewritten), { status: upstream.status, headers }));
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const { method } = request;
    const match = (m: string, re: RegExp) => (method === m ? re.exec(path) : null);

    try {
      if (method === 'GET' && path === '/health') return jsonRes({ ok: true });
      if (method === 'POST' && (path === '/room' || path === '/rooms')) return await handleCreateRoom(request, env);

      const wsM = match('GET', /^\/room\/([^/]+)\/ws$/i);
      if (wsM) {
        const decoded = safeDecode(wsM[1]);
        const code = decoded ? normalizeRoomCode(decoded) : null;
        return code ? await env.COOP_ROOM.getByName(code).fetch(request) : errRes('Please enter a valid 4-letter room code.', 400);
      }

      const hub = env.SOCIAL_HUB.getByName(SOCIAL_HUB_INSTANCE_NAME);
      const token = extractBearerToken(request);
      const q = url.searchParams;

      if (path === '/social/profile') {
        if (method === 'GET') return rpcJson(await hub.getProfile(token), r => ({ profile: r.profile }));
        if (method === 'POST') return withBody<UpsertProfileRequest>(request, async b => rpcJson(await hub.upsertProfile(b, token), r => ({ profile: r.profile, created: r.created }), r => (r.created ? 201 : 200)));
        if (method === 'PATCH') return withBody<PatchProfileRequest>(request, async b => rpcJson(await hub.patchProfile(b, token), r => ({ profile: r.profile })));
      }
      if (method === 'GET' && path === '/social/friends') return rpcJson(await hub.listFriends(token), r => ({ friends: r.friends }));
      if (method === 'POST' && path === '/social/friends/pair') {
        const body = await parseJson<PairFriendRequest>(request);
        if (!body || typeof body.friendCode !== 'string') return errRes('Please enter a 6-character Friend Code.', 400);
        return rpcJson(await hub.pairFriend(body.friendCode, token), r => r.data, r => (r.data.alreadyFriends ? 200 : 201));
      }
      const delFriend = match('DELETE', /^\/social\/friends\/([^/]+)$/i);
      if (delFriend) return await withDecoded(delFriend[1], 'friendId', async id => rpcJson(await hub.removeFriend(id, token), r => ({ removed: r.removed })));
      if (method === 'POST' && path === '/social/runs') {
        return withBody<SubmitRunRequest>(request, async b => rpcJson(await hub.submitRun(b, token), r => r.data, r => (r.deduped ? 200 : 201)));
      }
      if (method === 'GET' && path === '/social/leaderboard') {
        return rpcJson(await hub.getLeaderboard({ scope: q.get('scope') ?? '', metric: q.get('metric'), view: q.get('view'), limit: intParam(q, 'limit') }, token), r => r.data);
      }
      const replayM = match('GET', /^\/social\/replay\/([^/]+)$/i);
      if (replayM) return await withDecoded(replayM[1], 'replayId', async id => rpcJson(await hub.getReplay(id), r => r.data));
      if (method === 'POST' && path === '/social/clips/render') return await handleClipRender(request, env, ctx);
      if (method === 'POST' && path === '/social/director/jobs') return await handleDirectorJobCreate(request, url, env);

      const directorM = match('GET', /^\/social\/director\/jobs\/([^/]+)(\/video)?$/i);
      if (directorM) {
        return await withDecoded(directorM[1], 'jobId', async jobId => {
          const res = await fetchRenderer(`${rendererBase(env)}/director/jobs/${encodeURIComponent(jobId)}${directorM[2] ? '/video' : ''}`, { method: 'GET' }, 'Director renderer');
          if (!(res instanceof Response)) return res.failed;
          if (!res.ok && !(res.headers.get('Content-Type') || '').includes('application/json')) {
            return errRes("Director's Cut is taking a quick breather — try again in a moment.", res.status || 502);
          }
          return withCors(res);
        });
      }

      if (path === '/feedback') {
        if (method === 'POST') return withBody<SubmitItemFeedbackRequest>(request, async b => rpcJson(await hub.upsertFeedback(b, token), r => ({ entry: r.entry, created: r.created }), r => (r.created ? 201 : 200)));
        if (method === 'GET') {
          const res = await hub.listFeedback({
            status: q.get('status'), verdict: q.get('verdict'), targetType: q.get('targetType'), targetId: q.get('targetId'),
            author: q.get('author'), era: q.get('era'), since: intParam(q, 'since'), limit: intParam(q, 'limit'),
          });
          return jsonRes(res.data);
        }
      }
      if (method === 'GET' && path === '/feedback/mine') return rpcJson(await hub.listMyFeedback(token, q.get('playerCode')), r => r.data);
      const patchFb = match('PATCH', /^\/feedback\/([^/]+)$/i);
      if (patchFb) {
        return await withDecoded(patchFb[1], 'feedback id', id =>
          withBody<ResolveItemFeedbackRequest>(request, async b => rpcJson(await hub.resolveFeedback(id, b, request.headers.get('X-Admin-Key') || token), r => ({ entry: r.entry }))),
        );
      }
      const delFb = match('DELETE', /^\/feedback\/([^/]+)\/(.+)$/i);
      if (delFb) {
        const [tType, tId] = [safeDecode(delFb[1]), safeDecode(delFb[2])];
        return tType && tId ? rpcJson(await hub.deleteMyFeedback(tType, tId, token, q.get('playerCode')), r => ({ removed: r.removed })) : errRes('Could not find that feedback entry — please try again.', 400);
      }
      const shareM = match('GET', /^\/(og|r)\/([^/]+)$/i);
      if (shareM) {
        return await withDecoded(shareM[2], 'replayId', async id => {
          const res = await hub.getReplay(id);
          if (!res.ok) return errRes(res.error, res.status);
          const isOg = shareM[1].toLowerCase() === 'og';
          const body = isOg ? renderReplayOgSvg(res.data) : renderReplayShareHtml(res.data, url.origin, env.APP_BASE_URL);
          return withCors(new Response(body, { status: 200, headers: { 'Content-Type': `${isOg ? 'image/svg+xml' : 'text/html'}; charset=utf-8`, 'Cache-Control': 'public, max-age=60' } }));
        });
      }
      return errRes("We couldn't find what you were looking for.", 404);
    } catch (err) {
      console.error({ message: 'coop-room worker error', error: err instanceof Error ? err.message : 'Internal Server Error' });
      return errRes('Something went wrong on our end — please try again in a moment.', 500);
    }
  },
} satisfies ExportedHandler<Env>;
