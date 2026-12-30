import { generateRoomCode, isCoopRoomMode, normalizeRoomCode, type CoopCreateRoomResponse, type CoopRoomMode } from '../../../src/coop/protocol';
import { DIRECTOR_RATE_LIMIT } from '../../../src/director/protocol';
import type {
  PairFriendRequest, PatchProfileRequest, SubmitModerationReportRequest, SubmitRunRequest, UpsertProfileRequest,
} from '../../../src/social/protocol';
import type { ResolveItemFeedbackRequest, SubmitItemFeedbackRequest } from '../../../src/feedback/protocol';
import { buildClipCacheKey, resolveClipViewport, type ClipRenderRequest } from '../../../src/social/clipRenderProtocol';
import { safeJsonParse } from './shared';
import { CoopRoom } from './coopRoom';
import { SocialHub, type SocialEnv } from './socialHub';
import { renderReplayOgPng, renderReplayOgSvg, renderReplayShareHtml } from './ogCard';

export { CoopRoom, SocialHub };
export type Env = SocialEnv;

const SOCIAL_HUB_INSTANCE_NAME = 'global-v1';
const DEFAULT_CLIP_RENDERER_URL = 'https://render.trioevo.com';
const MAX_RENDER_BODY_BYTES = 2 * 1024 * 1024;
const CLIP_RATE_LIMIT = { maxPerWindow: 10, windowMs: 60 * 60 * 1000 } as const;

const ALLOWED_CORS_ORIGINS = new Set([
  'https://trioevo.com',
  'https://www.trioevo.com',
  'https://nathanbwaters.github.io',
  'https://app.crazygames.com',
  'capacitor://app.crazygames.com',
]);
const LOCAL_CORS_ORIGIN_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
const CRAZYGAMES_CORS_ORIGIN_RE =
  /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*(?:game-files\.crazygames\.com|crazygames\.com|crazygames\.net|1001juegos\.com)$/i;

export function isAllowedCorsOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  const trimmed = origin.trim();
  return (
    ALLOWED_CORS_ORIGINS.has(trimmed) ||
    LOCAL_CORS_ORIGIN_RE.test(trimmed) ||
    CRAZYGAMES_CORS_ORIGIN_RE.test(trimmed)
  );
}

/**
 * Tight CORS allowlist:
 * - Never exposes `X-Admin-Key` in CORS headers.
 * - Whenever a browser sends `Origin`, strictly reflects ONLY allowlisted origins (rejecting untrusted origins).
 * - Never emits `*` on `/social/*`, `/feedback*`, `/og/*`, or `/r/*`.
 */
function buildCorsHeaders(request: Request, allowOriginlessPublic = false): Record<string, string> {
  const origin = request.headers.get('Origin')?.trim() ?? '';
  let allowOrigin: string | null = null;
  if (origin) allowOrigin = isAllowedCorsOrigin(origin) ? origin : null;
  else if (allowOriginlessPublic) allowOrigin = '*';
  return {
    ...(allowOrigin ? { 'Access-Control-Allow-Origin': allowOrigin } : {}),
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Expose-Headers':
      'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Duration-Ms, X-Clip-Render-Ms, X-Clip-Format, X-Clip-Cache, X-Director-Cache, X-Director-Cache-Key, X-Director-Duration-Sec, X-Director-Fps, X-Director-Width, X-Director-Height, X-Director-Render-Ms, Retry-After',
  };
}

function withCors(request: Request, response: Response, allowOriginlessPublic = false, extra?: Record<string, string>): Response {
  if (response.status === 101) return response; // Never wrap a 101 WebSocket upgrade response
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries({ ...buildCorsHeaders(request, allowOriginlessPublic), ...extra })) headers.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const jsonRes = (request: Request, body: unknown, status = 200, allowOriginlessPublic = false, extra?: Record<string, string>): Response =>
  withCors(request, Response.json(body, { status }), allowOriginlessPublic, extra);
const errRes = (request: Request, error: string, status: number, extra?: Record<string, string>): Response =>
  jsonRes(request, { error }, status, false, extra);
const safeDecode = (raw: string): string | null => { try { return decodeURIComponent(raw); } catch { return null; } };
const intParam = (q: URLSearchParams, name: string): number | undefined => { const n = Number.parseInt(q.get(name) ?? '', 10); return Number.isFinite(n) ? n : undefined; };
const rendererBase = (env: Env): string => (env.CLIP_RENDERER_URL || DEFAULT_CLIP_RENDERER_URL).replace(/\/+$/, '');
const extractBearerToken = (req: Request): string | null => /^Bearer\s+(.+)$/i.exec((req.headers.get('Authorization') ?? '').trim())?.[1].trim() ?? null;
const parseJson = async <T>(req: Request): Promise<T | null> => { try { return (await req.json()) as T; } catch { return null; } };
const withBody = async <T>(req: Request, fn: (body: T) => Promise<Response>): Promise<Response> => {
  const b = await parseJson<T>(req);
  return b ? fn(b) : errRes(req, "We couldn't read that request — please try again.", 400);
};
const withDecoded = (req: Request, raw: string, _label: string, fn: (val: string) => Promise<Response>): Promise<Response> | Response => {
  const v = safeDecode(raw);
  return v ? fn(v) : errRes(req, 'That link or code looks incomplete — please double-check it.', 400);
};

async function computePayloadHashHex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
}

type RpcFail = { ok: false; status: number; error: string; reason?: string; retryAfterSec?: number };
function rpcJson<R extends { ok: true } | RpcFail>(
  request: Request,
  res: R,
  pick: (ok: Extract<R, { ok: true }>) => unknown,
  status: number | ((ok: Extract<R, { ok: true }>) => number) = 200,
): Response {
  if (!res.ok) {
    return jsonRes(
      request,
      { error: res.error, ...(res.reason ? { reason: res.reason } : {}), ...(res.retryAfterSec ? { retryAfterSec: res.retryAfterSec } : {}) },
      res.status,
      false,
      res.retryAfterSec ? { 'Retry-After': String(res.retryAfterSec) } : undefined,
    );
  }
  const ok = res as Extract<R, { ok: true }>;
  return jsonRes(request, pick(ok), typeof status === 'function' ? status(ok) : status);
}

async function readBoundedText(req: Request, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false; status: 413 }> {
  const declared = Number(req.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, status: 413 };
  if (req.body && typeof req.body.getReader === 'function') {
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            return { ok: false, status: 413 };
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
    return { ok: true, text: new TextDecoder().decode(merged) };
  }
  const text = await req.text().catch(() => '');
  if (new TextEncoder().encode(text).byteLength > maxBytes) return { ok: false, status: 413 };
  return { ok: true, text };
}

async function parseReplayBody<T extends { replayId?: string | null; replayBundle?: { recordingJson?: string; saveSnapshotJson?: string } }>(
  req: Request,
): Promise<{ bodyText: string; parsed: T } | Response> {
  const read = await readBoundedText(req, MAX_RENDER_BODY_BYTES);
  if (!read.ok) return errRes(req, 'Request body too large (max 2 MB).', 413);
  const bodyText = read.text;
  const parsed = safeJsonParse<T | null>(bodyText, null);
  if (!parsed) return errRes(req, "We couldn't read that request — please try again.", 400);
  if (!parsed.replayBundle?.recordingJson || !parsed.replayBundle?.saveSnapshotJson) {
    return errRes(req, 'This replay is missing data needed to create a video.', 400);
  }
  return { bodyText, parsed };
}

async function fetchRenderer(
  request: Request, env: Env, pathAndQuery: string, init: RequestInit, label: string,
): Promise<Response | { failed: Response }> {
  try {
    const headers = new Headers(init.headers);
    if (env.CLIP_RENDERER_SECRET) headers.set('X-Clip-Renderer-Secret', env.CLIP_RENDERER_SECRET);
    const nextInit: RequestInit = { ...init, headers };
    if (env.CLIP_RENDERER_SERVICE) {
      return await env.CLIP_RENDERER_SERVICE.fetch(new Request(`https://clip-renderer.internal${pathAndQuery}`, nextInit));
    }
    return await fetch(`${rendererBase(env)}${pathAndQuery}`, nextInit);
  } catch (err) {
    console.error({ message: `${label} fetch error`, error: err instanceof Error ? err.message : String(err) });
    return { failed: errRes(request, 'The video maker is taking a quick breather — try again in a moment.', 502) };
  }
}

async function handleCreateRoom(req: Request, env: Env): Promise<Response> {
  const body = await parseJson<{ mode?: unknown }>(req);
  const mode: CoopRoomMode = isCoopRoomMode(body?.mode) ? body.mode : 'summit';
  for (let i = 0; i < 8; i++) {
    const code = generateRoomCode();
    const res = await env.COOP_ROOM.getByName(code).initRoom(code, mode);
    if (res.initialized) {
      return jsonRes(req, { code: res.code, wsPath: `/room/${res.code}/ws`, mode: res.mode } satisfies CoopCreateRoomResponse, 201, true);
    }
  }
  return errRes(req, 'Party rooms are busy right now — please try again in a moment.', 503);
}

async function handleClipRender(
  req: Request, env: Env, hub: DurableObjectStub<SocialHub>, token: string | null, ctx?: ExecutionContext,
): Promise<Response> {
  const auth = await hub.authenticateToken(token);
  if (!auth.ok) return errRes(req, 'Please sign in to render 60 FPS clips.', 401);

  const body = await parseReplayBody<ClipRenderRequest>(req);
  if (body instanceof Response) return body;
  const { bodyText, parsed } = body;

  if (parsed.replayId) {
    const verified = await hub.verifyStoredReplayBundle(
      parsed.replayId, parsed.replayBundle.recordingJson, parsed.replayBundle.saveSnapshotJson,
    );
    if (!verified.ok) return errRes(req, verified.error, verified.status);
  }

  const vp = resolveClipViewport({ format: parsed.format, viewportWidth: parsed.viewportWidth, viewportHeight: parsed.viewportHeight, fps: parsed.fps });
  const contentHash = await computePayloadHashHex(JSON.stringify({
    recordingJson: parsed.replayBundle.recordingJson,
    saveSnapshotJson: parsed.replayBundle.saveSnapshotJson || '',
    levelSnapshotJson: parsed.replayBundle.levelSnapshotJson || '',
    wardrobe: parsed.wardrobe || null,
    displayName: parsed.displayName || '',
    mode: parsed.mode || '',
    stars: parsed.stars ?? null,
    won: parsed.won ?? null,
    vp,
  }));
  const edgeCache = typeof caches !== 'undefined' ? ((caches as unknown as { default?: Cache }).default ?? null) : null;
  const cacheReq = edgeCache
    ? new Request(`https://clips.trioevo.internal/${buildClipCacheKey(parsed.replayId || 'CLIP', vp, contentHash)}`, { method: 'GET' })
    : null;
  if (edgeCache && cacheReq) {
    const hit = await edgeCache.match(cacheReq);
    if (hit) return withCors(req, hit, false, { 'X-Clip-Cache': 'EDGE-HIT' });
  }

  const rate = await hub.checkDurableRateLimit(`clip:${auth.playerId}`, CLIP_RATE_LIMIT.maxPerWindow, CLIP_RATE_LIMIT.windowMs);
  if (!rate.allowed) {
    return jsonRes(
      req,
      { error: `Rate limit exceeded (${CLIP_RATE_LIMIT.maxPerWindow} uncached clip renders per hour).`, retryAfterSec: rate.retryAfterSec },
      429,
      false,
      { 'Retry-After': String(rate.retryAfterSec) },
    );
  }

  const upstream = await fetchRenderer(
    req,
    env,
    '/render',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Authenticated-Player-Id': auth.playerId,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: bodyText,
    },
    'Clip renderer',
  );
  if (!(upstream instanceof Response)) return upstream.failed;
  if (!upstream.ok) return errRes(req, 'The video maker is taking a quick breather — try again in a moment.', upstream.status || 502);
  const out = withCors(req, upstream);
  if (edgeCache && cacheReq && ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(edgeCache.put(cacheReq, out.clone()));
  return out;
}

async function handleDirectorJobCreate(
  req: Request, url: URL, env: Env, hub: DurableObjectStub<SocialHub>, token: string | null,
): Promise<Response> {
  const auth = await hub.authenticateToken(token);
  if (!auth.ok) return errRes(req, "Please sign in to render Director's Cut videos.", 401);

  const body = await parseReplayBody<{ replayId?: string | null; replayBundle?: { recordingJson?: string; saveSnapshotJson?: string } }>(req);
  if (body instanceof Response) return body;
  const { parsed } = body;

  if (parsed.replayId && parsed.replayBundle?.recordingJson) {
    const verified = await hub.verifyStoredReplayBundle(
      parsed.replayId, parsed.replayBundle.recordingJson, parsed.replayBundle.saveSnapshotJson,
    );
    if (!verified.ok) return errRes(req, verified.error, verified.status);
  }

  const rate = await hub.checkDurableRateLimit(
    `director:${auth.playerId}`,
    DIRECTOR_RATE_LIMIT.maxUncachedPerWindow,
    DIRECTOR_RATE_LIMIT.windowMs,
  );
  if (!rate.allowed) {
    return jsonRes(
      req,
      { error: `Rate limit exceeded (${DIRECTOR_RATE_LIMIT.maxUncachedPerWindow} uncached Director's Cut renders per hour).`, retryAfterSec: rate.retryAfterSec },
      429,
      false,
      { 'Retry-After': String(rate.retryAfterSec) },
    );
  }

  const cfIp = req.headers.get('CF-Connecting-IP')?.trim();
  const upstream = await fetchRenderer(
    req,
    env,
    `/director/jobs${url.search}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Authenticated-Player-Id': auth.playerId,
        ...(cfIp ? { 'CF-Connecting-IP': cfIp } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body.bodyText,
    },
    'Director renderer',
  );
  if (!(upstream instanceof Response)) return upstream.failed;
  const isJson = (upstream.headers.get('Content-Type') || '').includes('application/json');
  if (!upstream.ok && !isJson) return errRes(req, "Director's Cut is taking a quick breather — try again in a moment.", upstream.status || 502);
  if (!upstream.ok || !isJson) return withCors(req, upstream);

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
  return withCors(req, new Response(JSON.stringify(rewritten), { status: upstream.status, headers }));
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const isPublicRoomPath = path === '/health' || path === '/room' || path === '/rooms';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, isPublicRoomPath) });
    }
    const { method } = request;
    const match = (m: string, re: RegExp) => (method === m ? re.exec(path) : null);

    try {
      if (method === 'GET' && path === '/health') return jsonRes(request, { ok: true }, 200, true);
      if (method === 'POST' && (path === '/room' || path === '/rooms')) return await handleCreateRoom(request, env);

      const wsM = match('GET', /^\/room\/([^/]+)\/ws$/i);
      if (wsM) {
        const decoded = safeDecode(wsM[1]);
        const code = decoded ? normalizeRoomCode(decoded) : null;
        return code ? await env.COOP_ROOM.getByName(code).fetch(request) : errRes(request, 'Please enter a valid 4-letter room code.', 400);
      }

      const hub = env.SOCIAL_HUB.getByName(SOCIAL_HUB_INSTANCE_NAME);
      const token = extractBearerToken(request);
      const q = url.searchParams;

      if (path === '/social/profile') {
        if (method === 'GET') return rpcJson(request, await hub.getProfile(token), r => ({ profile: r.profile }));
        if (method === 'POST') return withBody<UpsertProfileRequest>(request, async b => rpcJson(request, await hub.upsertProfile(b, token), r => ({ profile: r.profile, created: r.created }), r => (r.created ? 201 : 200)));
        if (method === 'PATCH') return withBody<PatchProfileRequest>(request, async b => rpcJson(request, await hub.patchProfile(b, token), r => ({ profile: r.profile })));
      }
      if (method === 'GET' && path === '/social/friends') return rpcJson(request, await hub.listFriends(token), r => ({ friends: r.friends }));
      if (method === 'GET' && path === '/social/friends/requests') {
        return rpcJson(request, await hub.listFriendRequests(token), r => ({
          requests: r.requests,
          incoming: r.requests.filter(x => x.direction === 'incoming'),
          outgoing: r.requests.filter(x => x.direction === 'outgoing'),
        }));
      }
      if (method === 'POST' && path === '/social/friends/requests/respond') {
        return withBody<{ playerId?: string; accept?: boolean }>(request, async b =>
          rpcJson(request, await hub.respondFriendRequest(b.playerId ?? '', Boolean(b.accept), token), r => ({
            accepted: r.accepted,
            ...(r.friend ? { friend: r.friend } : {}),
          })),
        );
      }
      if (method === 'POST' && path === '/social/friends/pair') {
        const body = await parseJson<PairFriendRequest>(request);
        if (!body || typeof body.friendCode !== 'string') return errRes(request, 'Please enter a 6-character Friend Code.', 400);
        return rpcJson(request, await hub.pairFriend(body.friendCode, token), r => r.data, r => r.status);
      }
      const reqActionM = match('POST', /^\/social\/friends\/requests\/([^/]+)\/(accept|decline)$/i);
      if (reqActionM) {
        return await withDecoded(request, reqActionM[1], 'playerId', async id =>
          rpcJson(request, await hub.respondFriendRequest(id, reqActionM[2].toLowerCase() === 'accept', token), r => ({
            accepted: r.accepted,
            ...(r.friend ? { friend: r.friend } : {}),
          })),
        );
      }
      const delFriend = match('DELETE', /^\/social\/friends\/([^/]+)$/i);
      if (delFriend) return await withDecoded(request, delFriend[1], 'friendId', async id => rpcJson(request, await hub.removeFriend(id, token), r => ({ removed: r.removed })));

      if (path === '/social/blocks') {
        if (method === 'GET') return rpcJson(request, await hub.listBlocks(token), r => ({ blockedPlayerIds: r.blockedPlayerIds }));
        if (method === 'POST') {
          return withBody<{ playerId?: string }>(request, async b =>
            rpcJson(request, await hub.blockPlayer(b.playerId ?? '', token), r => ({ blocked: r.blocked }), 200),
          );
        }
      }
      const delBlock = match('DELETE', /^\/social\/blocks\/([^/]+)$/i);
      if (delBlock) {
        return await withDecoded(request, delBlock[1], 'playerId', async id =>
          rpcJson(request, await hub.unblockPlayer(id, token), r => ({ unblocked: r.unblocked })),
        );
      }

      if (method === 'POST' && path === '/social/report') {
        const cfIp = request.headers.get('CF-Connecting-IP')?.trim() ?? null;
        return withBody<SubmitModerationReportRequest>(request, async b =>
          rpcJson(request, await hub.submitReport(b, token, cfIp), r => r.data, 201),
        );
      }
      if (method === 'GET' && path === '/social/reports') {
        return rpcJson(
          request,
          await hub.listReports({ status: q.get('status'), limit: intParam(q, 'limit') }, request.headers.get('X-Admin-Key')),
          r => ({ reports: r.reports }),
        );
      }

      if (method === 'POST' && path === '/social/runs') {
        return withBody<SubmitRunRequest>(request, async b => rpcJson(request, await hub.submitRun(b, token), r => r.data, r => (r.deduped ? 200 : 201)));
      }
      if (method === 'GET' && path === '/social/leaderboard') {
        return rpcJson(
          request,
          await hub.getLeaderboard({ scope: q.get('scope') ?? '', metric: q.get('metric'), view: q.get('view'), limit: intParam(q, 'limit'), era: q.get('era') }, token),
          r => r.data,
        );
      }
      const replayM = match('GET', /^\/social\/replay\/([^/]+)$/i);
      if (replayM) return await withDecoded(request, replayM[1], 'replayId', async id => rpcJson(request, await hub.getReplay(id), r => r.data));
      if (method === 'POST' && path === '/social/clips/render') return await handleClipRender(request, env, hub, token, ctx);
      if (method === 'POST' && path === '/social/director/jobs') return await handleDirectorJobCreate(request, url, env, hub, token);

      const directorM = match('GET', /^\/social\/director\/jobs\/([^/]+)(\/video)?$/i);
      if (directorM) {
        return await withDecoded(request, directorM[1], 'jobId', async jobId => {
          const res = await fetchRenderer(request, env, `/director/jobs/${encodeURIComponent(jobId)}${directorM[2] ? '/video' : ''}`, { method: 'GET' }, 'Director renderer');
          if (!(res instanceof Response)) return res.failed;
          if (!res.ok && !(res.headers.get('Content-Type') || '').includes('application/json')) {
            return errRes(request, "Director's Cut is taking a quick breather — try again in a moment.", res.status || 502);
          }
          return withCors(request, res);
        });
      }

      if (path === '/feedback') {
        if (method === 'POST') return withBody<SubmitItemFeedbackRequest>(request, async b => rpcJson(request, await hub.upsertFeedback(b, token), r => ({ entry: r.entry, created: r.created }), r => (r.created ? 201 : 200)));
        if (method === 'GET') {
          const res = await hub.listFeedback(
            {
              status: q.get('status'), verdict: q.get('verdict'), targetType: q.get('targetType'), targetId: q.get('targetId'),
              author: q.get('author'), era: q.get('era'), since: intParam(q, 'since'), limit: intParam(q, 'limit'),
            },
            request.headers.get('X-Admin-Key'),
          );
          return rpcJson(request, res, r => r.data);
        }
      }
      if (method === 'GET' && path === '/feedback/mine') return rpcJson(request, await hub.listMyFeedback(token), r => r.data);
      const patchFb = match('PATCH', /^\/feedback\/([^/]+)$/i);
      if (patchFb) {
        return await withDecoded(request, patchFb[1], 'feedback id', id =>
          withBody<ResolveItemFeedbackRequest>(request, async b => rpcJson(request, await hub.resolveFeedback(id, b, request.headers.get('X-Admin-Key')), r => ({ entry: r.entry }))),
        );
      }
      const delFb = match('DELETE', /^\/feedback\/([^/]+)\/(.+)$/i);
      if (delFb) {
        const [tType, tId] = [safeDecode(delFb[1]), safeDecode(delFb[2])];
        return tType && tId ? rpcJson(request, await hub.deleteMyFeedback(tType, tId, token), r => ({ removed: r.removed })) : errRes(request, 'Could not find that feedback entry — please try again.', 400);
      }

      const shareM = match('GET', /^\/(og|r)\/([^/]+)$/i);
      if (shareM) {
        return await withDecoded(request, shareM[2], 'replayId', async rawId => {
          const isOg = shareM[1].toLowerCase() === 'og';
          const wantsSvg = isOg && (/\.svg$/i.test(rawId) || q.get('format')?.toLowerCase() === 'svg');
          const cleanId = rawId.replace(/\.(?:png|svg)$/i, '');
          const res = await hub.getReplay(cleanId);
          if (!res.ok) return errRes(request, res.error, res.status);
          if (!isOg) {
            const html = renderReplayShareHtml(res.data, url.origin, env.APP_BASE_URL);
            return withCors(request, new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' } }));
          }
          if (wantsSvg) {
            const svg = renderReplayOgSvg(res.data);
            return withCors(request, new Response(svg, { status: 200, headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=60' } }));
          }
          const png = await renderReplayOgPng(res.data);
          return withCors(request, new Response(png, { status: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' } }));
        });
      }
      return errRes(request, "We couldn't find what you were looking for.", 404);
    } catch (err) {
      console.error({ message: 'coop-room worker error', error: err instanceof Error ? err.message : 'Internal Server Error' });
      return errRes(request, 'Something went wrong on our end — please try again in a moment.', 500);
    }
  },
} satisfies ExportedHandler<Env>;
