import { Container } from '@cloudflare/containers';
import { buildClipCacheKey, resolveClipViewport, type ClipRenderRequest } from '../../../src/social/clipRenderProtocol';
import {
  buildDirectorCacheKey, DIRECTOR_RATE_LIMIT, DIRECTOR_VIDEO_HEIGHT, DIRECTOR_VIDEO_WIDTH,
  normalizeDirectorDuration, normalizeDirectorFps, type DirectorJobStatus, type DirectorRenderRequest,
} from '../../../src/director/protocol';

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const logJson = (event: string, data?: Record<string, unknown>, isErr = false) =>
  (isErr ? console.error : console.log)(JSON.stringify({ event, ...data }));
const CACHE_PUBLIC = { 'Cache-Control': 'public, max-age=86400' };
const JSON_CT = { 'Content-Type': 'application/json' };
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Director-Shard',
  'Access-Control-Expose-Headers':
    'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Duration-Ms, X-Clip-Render-Ms, X-Clip-Format, X-Clip-Cache, X-Director-Cache, X-Director-Cache-Key, X-Director-Duration-Sec, X-Director-Fps, X-Director-Width, X-Director-Height, X-Director-Render-Ms, Retry-After',
};

export interface Env {
  CLIP_RENDERER: DurableObjectNamespace<ClipRendererContainer>;
  MAC_TUNNEL_URL?: string; CLIP_APP_BASE_URL?: string; GEMINI_API_KEY?: string;
  DIRECTOR_BUCKET?: R2Bucket;
}

export class ClipRendererContainer extends Container<Env> {
  defaultPort = 8788;
  sleepAfter = '5m';
  envVars: Record<string, string>;
  constructor(ctx: ConstructorParameters<typeof Container<Env>>[0], env: Env) {
    super(ctx, env);
    this.envVars = {
      CLIP_RENDER_MODE: 'cloudflare', CLIP_APP_BASE_URL: env.CLIP_APP_BASE_URL || 'https://trioevo.com',
      ...(env.GEMINI_API_KEY ? { GEMINI_API_KEY: env.GEMINI_API_KEY } : {}),
    };
  }
  override onStart() { logJson('clip_container_started'); }
  override onStop() { logJson('clip_container_stopped'); }
  override onError(error: unknown) { logJson('clip_container_error', { error: errMsg(error) }, true); }
}

export const DIRECTOR_SHARD_COUNT = 4;
export type DirectorJobRoute = { target: 'mac' } | { target: 'edge'; cacheKey: string } | { target: 'shard'; shardIndex: number; shardName: string };

function withCors(res: Response, extra?: Record<string, string>): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries({ ...CORS_HEADERS, ...extra })) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
const jsonResponse = (body: unknown, status = 200, extra?: Record<string, string>): Response => withCors(Response.json(body, { status }), extra);

export function selectShardIndex(replayId: string | null | undefined): number {
  const id = (replayId || 'default').trim().toUpperCase();
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % DIRECTOR_SHARD_COUNT;
}
export const selectShardName = (replayId: string | null | undefined): string => `clip-shard-${selectShardIndex(replayId)}`;

export function parseDirectorJobRoute(jobId: string): DirectorJobRoute | null {
  const trimmed = jobId.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('edge-')) {
    const cacheKey = trimmed.slice(5);
    return cacheKey && /^[a-zA-Z0-9._-]+$/.test(cacheKey) ? { target: 'edge', cacheKey } : null;
  }
  if (trimmed.startsWith('mac-')) return { target: 'mac' };
  const m = /^s([0-9]+)-[a-zA-Z0-9_-]+$/.exec(trimmed);
  if (!m) return null;
  const shardIndex = Number.parseInt(m[1], 10) % DIRECTOR_SHARD_COUNT;
  return { target: 'shard', shardIndex, shardName: `clip-shard-${shardIndex}` };
}

const directorIpBuckets = new Map<string, number[]>();
export function checkDirectorEdgeRateLimit(
  ip: string, now = Date.now(),
  maxPerWindow = DIRECTOR_RATE_LIMIT.maxUncachedPerWindow, windowMs = DIRECTOR_RATE_LIMIT.windowMs,
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const key = ip.split(',')[0].trim().toLowerCase() || 'unknown';
  const active = (directorIpBuckets.get(key) ?? []).filter(ts => ts > now - windowMs);
  if (active.length >= maxPerWindow) {
    directorIpBuckets.set(key, active);
    return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil(Math.max(1000, active[0] + windowMs - now) / 1000)) };
  }
  active.push(now);
  directorIpBuckets.set(key, active);
  return { allowed: true, remaining: Math.max(0, maxPerWindow - active.length), retryAfterSec: 0 };
}
export const resetDirectorEdgeRateLimitForTest = (): void => { directorIpBuckets.clear(); };

const getMacUrl = (env: Env): string | undefined => env.MAC_TUNNEL_URL?.trim().replace(/\/+$/, '') || undefined;
const directorEdgeReq = (key: string): Request => new Request(`https://director.trioevo.internal/${encodeURIComponent(key)}`);
const fetchShard = (env: Env, shardName: string, path: string, init?: RequestInit): Promise<Response> =>
  env.CLIP_RENDERER.get(env.CLIP_RENDERER.idFromName(shardName)).fetch(new Request(`http://container${path}`, init));
const getClientIp = (req: Request): string =>
  req.headers.get('CF-Connecting-IP')?.trim() || req.headers.get('X-Forwarded-For')?.split(',')[0].trim() || '0.0.0.0';

async function computeContentHashHex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function parseMetaFromCacheKey(cacheKey: string): { durationSec: 30 | 60 | 120; fps: 30 | 60 } {
  const m = /-(\d+)s-\d+x\d+-(\d+)fps\.mp4$/i.exec(cacheKey);
  return { durationSec: normalizeDirectorDuration(m ? m[1] : 60), fps: normalizeDirectorFps(m ? m[2] : 30, 'cloudflare') };
}
function buildEdgeHitJobStatus(
  cacheKey: string, routePrefix: string, { durationSec, fps, videoBytes }: { durationSec: 30 | 60 | 120; fps: 30 | 60; videoBytes?: number },
): { job: DirectorJobStatus; pollUrl: string; videoUrl: string } {
  const jobId = `edge-${cacheKey}`, pollUrl = `${routePrefix.replace(/\/+$/, '')}/${encodeURIComponent(jobId)}`, videoUrl = `${pollUrl}/video`, now = Date.now();
  return {
    job: {
      jobId, status: 'done', progress: 1, stageLabel: 'Ready (cached)', durationSec, fps,
      width: DIRECTOR_VIDEO_WIDTH, height: DIRECTOR_VIDEO_HEIGHT, cacheKey, cacheHit: true, videoPath: videoUrl,
      ...(videoBytes ? { videoBytes } : {}), actualDurationMs: durationSec * 1000, renderMs: 0, createdAt: now, updatedAt: now,
    },
    pollUrl, videoUrl,
  };
}

async function lookupDirectorCacheMeta(env: Env, cacheKey: string, logR2Err = false): Promise<{ source: 'EDGE-HIT' | 'R2-HIT'; videoBytes?: number } | null> {
  const edgeHit = await caches.default.match(directorEdgeReq(cacheKey));
  if (edgeHit) return { source: 'EDGE-HIT', videoBytes: Number(edgeHit.headers.get('Content-Length')) || undefined };
  if (!env.DIRECTOR_BUCKET) return null;
  try { const head = await env.DIRECTOR_BUCKET.head(cacheKey); if (head) return { source: 'R2-HIT', videoBytes: head.size }; }
  catch (err) { if (logR2Err) logJson('director_r2_head_error', { error: errMsg(err) }); }
  return null;
}

async function parseReplayBody<T extends { replayBundle?: { recordingJson?: string; saveSnapshotJson?: string } }>(request: Request): Promise<{ bodyText: string; parsed: T } | Response> {
  try {
    const bodyText = await request.text(), parsed = JSON.parse(bodyText) as T;
    return parsed?.replayBundle?.recordingJson && parsed?.replayBundle?.saveSnapshotJson
      ? { bodyText, parsed } : jsonResponse({ error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' }, 400);
  } catch { return jsonResponse({ error: 'Invalid JSON body.' }, 400); }
}

async function tryMacPost(env: Env, path: string, body: string, headers: Record<string, string>, timeoutMs: number, event: string): Promise<Response | null> {
  const macUrl = getMacUrl(env);
  if (!macUrl) return null;
  try { return await fetch(`${macUrl}${path}`, { method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs) }); }
  catch (err) { logJson(event, { error: errMsg(err) }); return null; }
}

async function handleClipRender(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const body = await parseReplayBody<ClipRenderRequest>(request);
  if (body instanceof Response) return body;
  const { bodyText, parsed } = body;
  const cache = caches.default;
  const cacheReq = parsed.replayId ? new Request(`https://clips.trioevo.internal/${buildClipCacheKey(parsed.replayId, resolveClipViewport(parsed))}`) : null;
  const cached = cacheReq ? await cache.match(cacheReq) : null;
  if (cached) return withCors(cached, { 'X-Clip-Cache': 'EDGE-HIT' });

  const macRes = await tryMacPost(env, '/render', bodyText, JSON_CT, 45_000, 'mac_tunnel_fallback_to_cloudflare');
  let finalRes: Response;
  if (macRes?.ok && macRes.headers.get('Content-Type')?.includes('video/mp4')) {
    finalRes = withCors(macRes, { 'X-Clip-Cache': 'MAC-MISS' });
  } else {
    const containerRes = await fetchShard(env, selectShardName(parsed.replayId), '/render', { method: 'POST', headers: JSON_CT, body: bodyText });
    if (!containerRes.ok) return jsonResponse({ error: await containerRes.text().catch(() => 'Container render failed.') }, containerRes.status || 500);
    finalRes = withCors(containerRes, CACHE_PUBLIC);
  }
  if (cacheReq) ctx.waitUntil(cache.put(cacheReq, finalRes.clone()));
  return finalRes;
}

async function handleDirectorCreate(request: Request, url: URL, path: string, env: Env): Promise<Response> {
  const body = await parseReplayBody<DirectorRenderRequest>(request);
  if (body instanceof Response) return body;
  const { bodyText, parsed } = body;
  const durationSec = normalizeDirectorDuration(parsed.durationSec);
  const fps = normalizeDirectorFps(url.searchParams.get('fps') ?? parsed.fps, getMacUrl(env) ? 'local' : 'cloudflare');
  const contentHash = parsed.replayId ? undefined : await computeContentHashHex(JSON.stringify({
    recordingJson: parsed.replayBundle.recordingJson || '', saveSnapshotJson: parsed.replayBundle.saveSnapshotJson || '',
    levelSnapshotJson: parsed.replayBundle.levelSnapshotJson || '',
    wardrobe: parsed.wardrobe || null, displayName: parsed.displayName || '', mode: parsed.mode || '',
    stars: parsed.stars ?? null, won: parsed.won ?? null, recordedMeta: (parsed as { recordedMeta?: unknown }).recordedMeta || null,
  }));
  const cacheKey = buildDirectorCacheKey({ replayId: parsed.replayId, contentHash, durationSec, fps });

  const hit = await lookupDirectorCacheMeta(env, cacheKey, true);
  if (hit) return jsonResponse(buildEdgeHitJobStatus(cacheKey, path, { durationSec, fps, videoBytes: hit.videoBytes }), 200, { 'X-Director-Cache': hit.source });

  const clientIp = getClientIp(request);
  const rate = checkDirectorEdgeRateLimit(clientIp);
  if (!rate.allowed) {
    return jsonResponse(
      { error: `Rate limit exceeded (${DIRECTOR_RATE_LIMIT.maxUncachedPerWindow} uncached Director's Cut renders per hour).`, retryAfterSec: rate.retryAfterSec },
      429, { 'Retry-After': String(rate.retryAfterSec) },
    );
  }
  const macRes = await tryMacPost(env, `/director/jobs${url.search}`, bodyText, { ...JSON_CT, 'X-Forwarded-For': clientIp, 'X-Director-Shard': 'mac' }, 8_000, 'director_mac_tunnel_fallback_to_cloudflare');
  if (macRes && (macRes.ok || macRes.status === 429)) return withCors(macRes);

  const shardIndex = selectShardIndex(parsed.replayId || contentHash);
  return withCors(await fetchShard(env, `clip-shard-${shardIndex}`, `/director/jobs${url.search}`, {
    method: 'POST', headers: { ...JSON_CT, 'X-Forwarded-For': clientIp, 'X-Director-Shard': `s${shardIndex}` }, body: bodyText,
  }));
}

async function handleDirectorJobGet(rawId: string, isVideo: boolean, path: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  let jobId: string;
  try { jobId = decodeURIComponent(rawId); } catch { return jsonResponse({ error: 'Invalid jobId encoding.' }, 400); }
  const route = parseDirectorJobRoute(jobId);
  if (!route) return jsonResponse({ error: 'Unknown Director job ID.' }, 404);

  const cache = caches.default;
  if (route.target === 'edge') {
    if (!isVideo) {
      const hit = await lookupDirectorCacheMeta(env, route.cacheKey);
      if (!hit) return jsonResponse({ error: 'Cached Director job expired.' }, 404);
      const prefix = path.startsWith('/social/') ? '/social/director/jobs' : '/director/jobs';
      return jsonResponse(buildEdgeHitJobStatus(route.cacheKey, prefix, { ...parseMetaFromCacheKey(route.cacheKey), videoBytes: hit.videoBytes }).job, 200, { 'X-Director-Cache': hit.source });
    }
    const edgeReq = directorEdgeReq(route.cacheKey);
    const edgeHit = await cache.match(edgeReq);
    if (edgeHit) return withCors(edgeHit, { 'X-Director-Cache': 'EDGE-HIT' });
    const obj = await env.DIRECTOR_BUCKET?.get(route.cacheKey);
    if (!obj?.body) return jsonResponse({ error: 'Cached Director video expired.' }, 404);
    const meta = parseMetaFromCacheKey(route.cacheKey);
    const r2Res = withCors(new Response(obj.body, {
      status: 200,
      headers: {
        ...CACHE_PUBLIC, 'Content-Type': obj.httpMetadata?.contentType || 'video/mp4', 'Content-Length': String(obj.size),
        'X-Director-Cache': 'R2-HIT', 'X-Director-Cache-Key': route.cacheKey,
        'X-Director-Duration-Sec': obj.customMetadata?.durationSec || String(meta.durationSec), 'X-Director-Fps': obj.customMetadata?.fps || String(meta.fps),
        'X-Director-Width': String(DIRECTOR_VIDEO_WIDTH), 'X-Director-Height': String(DIRECTOR_VIDEO_HEIGHT),
      },
    }));
    ctx.waitUntil(cache.put(edgeReq, r2Res.clone()));
    return r2Res;
  }

  const suffix = `/director/jobs/${encodeURIComponent(jobId)}${isVideo ? '/video' : ''}`;
  const macUrl = route.target === 'mac' ? getMacUrl(env) : undefined;
  if (route.target === 'mac' && !macUrl) return jsonResponse({ error: 'Mac renderer tunnel is not configured.' }, 502);
  let upstreamRes: Response;
  if (route.target === 'mac') {
    try {
      upstreamRes = await fetch(`${macUrl}${suffix}`, { signal: AbortSignal.timeout(15_000) });
    } catch (err) {
      logJson('director_mac_job_fetch_error', { jobId, isVideo, error: errMsg(err) });
      return jsonResponse({ error: 'Mac renderer tunnel is unreachable.' }, 502);
    }
  } else {
    upstreamRes = await fetchShard(env, route.shardName, suffix);
  }
  if (!isVideo || !upstreamRes.ok) return withCors(upstreamRes);

  const finalRes = withCors(upstreamRes, CACHE_PUBLIC);
  const cacheKey = finalRes.headers.get('X-Director-Cache-Key');
  if (cacheKey && finalRes.headers.get('Content-Type')?.includes('video/mp4')) {
    ctx.waitUntil(cache.put(directorEdgeReq(cacheKey), finalRes.clone()));
    if (env.DIRECTOR_BUCKET) ctx.waitUntil(env.DIRECTOR_BUCKET.put(cacheKey, finalRes.clone().body, {
      httpMetadata: { contentType: 'video/mp4', cacheControl: 'public, max-age=86400' },
      customMetadata: { durationSec: finalRes.headers.get('X-Director-Duration-Sec') || '60', fps: finalRes.headers.get('X-Director-Fps') || '30' },
    }).catch(() => {}));
  }
  return finalRes;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '') || '/';
    if (request.method === 'GET' && path === '/health') {
      return jsonResponse({
        ok: true, service: 'trioevo-clip-renderer', macTunnelConfigured: Boolean(env.MAC_TUNNEL_URL),
        directorSupported: true, r2Configured: Boolean(env.DIRECTOR_BUCKET), geminiConfigured: Boolean(env.GEMINI_API_KEY),
      });
    }
    if (request.method === 'POST' && (path === '/render' || path === '/social/clips/render')) return handleClipRender(request, env, ctx);
    if (request.method === 'POST' && (path === '/director/jobs' || path === '/social/director/jobs')) return handleDirectorCreate(request, url, path, env);
    const jobMatch = /^\/(?:social\/)?director\/jobs\/([^/]+)(\/video)?$/i.exec(path);
    if (request.method === 'GET' && jobMatch) return handleDirectorJobGet(jobMatch[1], Boolean(jobMatch[2]), path, env, ctx);
    return jsonResponse({ error: 'Not Found' }, 404);
  },
} satisfies ExportedHandler<Env>;
