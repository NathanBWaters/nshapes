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
export const MAX_RENDER_BODY_BYTES = 2 * 1024 * 1024;
export const CLIP_RATE_LIMIT = { maxUncachedPerWindow: 10, windowMs: 60 * 60 * 1000 } as const;
const DEFAULT_SOCIAL_VERIFY_URL = 'https://api.trioevo.com';

const ALLOWED_CORS_ORIGINS = new Set([
  'https://trioevo.com',
  'https://www.trioevo.com',
  'https://nathanbwaters.github.io',
]);
const LOCAL_CORS_ORIGIN_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

export function isAllowedClipCorsOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  const trimmed = origin.trim();
  return ALLOWED_CORS_ORIGINS.has(trimmed) || LOCAL_CORS_ORIGIN_RE.test(trimmed);
}

function buildCorsHeaders(request?: Request | null): Record<string, string> {
  const origin = request?.headers.get('Origin')?.trim() ?? '';
  return {
    ...(isAllowedClipCorsOrigin(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Director-Shard',
    'Access-Control-Expose-Headers':
      'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Duration-Ms, X-Clip-Render-Ms, X-Clip-Format, X-Clip-Cache, X-Director-Cache, X-Director-Cache-Key, X-Director-Duration-Sec, X-Director-Fps, X-Director-Width, X-Director-Height, X-Director-Render-Ms, Retry-After',
  };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface Env {
  CLIP_RENDERER: DurableObjectNamespace<ClipRendererContainer>;
  MAC_TUNNEL_URL?: string;
  CLIP_APP_BASE_URL?: string;
  GEMINI_API_KEY?: string;
  CLIP_RENDERER_SECRET?: string;
  SOCIAL_VERIFY_URL?: string;
  DIRECTOR_BUCKET?: R2Bucket;
  VERIFY_BEARER_TOKEN?: (token: string) => Promise<{ ok: true; playerId: string } | { ok: false }>;
}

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
      ...(env.CLIP_RENDERER_SECRET ? { CLIP_RENDERER_SECRET: env.CLIP_RENDERER_SECRET } : {}),
    };
  }
  override onStart() { logJson('clip_container_started'); }
  override onStop() { logJson('clip_container_stopped'); }
  override onError(error: unknown) { logJson('clip_container_error', { error: errMsg(error) }, true); }

  /** Durable SQLite sliding-window rate limiter shared across Worker isolates. */
  async checkRateLimit(
    bucketKey: string,
    maxPerWindow: number,
    windowMs: number,
    now = Date.now(),
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
    const sql = (this.ctx as unknown as { storage?: { sql?: SqlStorage } })?.storage?.sql;
    if (!sql) return checkDirectorEdgeRateLimit(bucketKey, now, maxPerWindow, windowMs);
    sql.exec(
      `CREATE TABLE IF NOT EXISTS render_rate_limits (bucket_key TEXT NOT NULL, ts INTEGER NOT NULL);
       CREATE INDEX IF NOT EXISTS idx_render_rate_key_ts ON render_rate_limits(bucket_key, ts);`,
    );
    const cutoff = now - windowMs;
    sql.exec(`DELETE FROM render_rate_limits WHERE ts <= ?`, cutoff);
    const rows = sql.exec<{ ts: number }>(
      `SELECT ts FROM render_rate_limits WHERE bucket_key = ? AND ts > ? ORDER BY ts ASC`,
      bucketKey,
      cutoff,
    ).toArray();
    if (rows.length >= maxPerWindow) {
      const oldest = Number(rows[0]?.ts) || now;
      return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil(Math.max(1000, oldest + windowMs - now) / 1000)) };
    }
    sql.exec(`INSERT INTO render_rate_limits (bucket_key, ts) VALUES (?, ?)`, bucketKey, now);
    return { allowed: true, remaining: Math.max(0, maxPerWindow - rows.length - 1), retryAfterSec: 0 };
  }
}

export const DIRECTOR_SHARD_COUNT = 4;
export type DirectorJobRoute = { target: 'mac' } | { target: 'edge'; cacheKey: string } | { target: 'shard'; shardIndex: number; shardName: string };

function withCors(request: Request, res: Response, extra?: Record<string, string>): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries({ ...buildCorsHeaders(request), ...extra })) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
const jsonResponse = (request: Request, body: unknown, status = 200, extra?: Record<string, string>): Response =>
  withCors(request, Response.json(body, { status }), extra);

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
  subjectKey: string, now = Date.now(),
  maxPerWindow: number = DIRECTOR_RATE_LIMIT.maxUncachedPerWindow, windowMs: number = DIRECTOR_RATE_LIMIT.windowMs,
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const key = subjectKey.split(',')[0].trim().toLowerCase() || 'unknown';
  const active = (directorIpBuckets.get(key) ?? []).filter(ts => ts > now - windowMs);
  if (active.length >= maxPerWindow) {
    directorIpBuckets.set(key, active);
    return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil(Math.max(1000, active[0] + windowMs - now) / 1000)) };
  }
  active.push(now);
  directorIpBuckets.set(key, active);
  if (directorIpBuckets.size > 1024) {
    for (const [k, list] of directorIpBuckets) {
      if (list.every(ts => ts <= now - windowMs)) directorIpBuckets.delete(k);
    }
  }
  return { allowed: true, remaining: Math.max(0, maxPerWindow - active.length), retryAfterSec: 0 };
}
export const resetDirectorEdgeRateLimitForTest = (): void => { directorIpBuckets.clear(); };

async function checkDurableOrLocalRateLimit(
  env: Env,
  bucketKey: string,
  maxPerWindow: number,
  windowMs: number,
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  try {
    const stub = env.CLIP_RENDERER?.get(env.CLIP_RENDERER.idFromName('rate-limit-v1')) as unknown as {
      checkRateLimit?: (k: string, max: number, win: number) => Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }>;
    } | undefined;
    if (typeof stub?.checkRateLimit === 'function') {
      return await stub.checkRateLimit(bucketKey, maxPerWindow, windowMs);
    }
  } catch (err) {
    logJson('durable_rate_limit_fallback', { error: errMsg(err) });
  }
  return checkDirectorEdgeRateLimit(bucketKey, Date.now(), maxPerWindow, windowMs);
}

const getMacUrl = (env: Env): string | undefined => env.MAC_TUNNEL_URL?.trim().replace(/\/+$/, '') || undefined;
const getR2Bucket = (env: Env): R2Bucket | null => env.DIRECTOR_BUCKET ?? null;
const directorEdgeReq = (key: string): Request => new Request(`https://director.trioevo.internal/${encodeURIComponent(key)}`);
const fetchShard = (env: Env, shardName: string, path: string, init?: RequestInit): Promise<Response> =>
  env.CLIP_RENDERER.get(env.CLIP_RENDERER.idFromName(shardName)).fetch(new Request(`http://container${path}`, init));

/** Never trust spoofable X-Forwarded-For; only trust Cloudflare-injected CF-Connecting-IP. */
const getClientIp = (req: Request): string => req.headers.get('CF-Connecting-IP')?.trim() || 'unknown';
const extractBearerToken = (req: Request): string | null =>
  /^Bearer\s+(.+)$/i.exec((req.headers.get('Authorization') ?? '').trim())?.[1].trim() ?? null;

async function authenticateRenderRequest(
  request: Request,
  env: Env,
): Promise<{ ok: true; subject: string } | { ok: false; response: Response }> {
  const expectedSecret = (env.CLIP_RENDERER_SECRET || '').trim();
  const providedSecret = (request.headers.get('X-Clip-Renderer-Secret') || '').trim();
  if (expectedSecret && providedSecret && constantTimeEqual(providedSecret, expectedSecret)) {
    const playerId = request.headers.get('X-Authenticated-Player-Id')?.trim();
    return { ok: true, subject: playerId ? `player:${playerId}` : `ip:${getClientIp(request)}` };
  }

  const token = extractBearerToken(request);
  if (!token || token.length < 8) {
    return { ok: false, response: jsonResponse(request, { error: 'Authentication required to render videos.' }, 401) };
  }

  if (typeof env.VERIFY_BEARER_TOKEN === 'function') {
    const verified = await env.VERIFY_BEARER_TOKEN(token).catch(() => ({ ok: false as const }));
    return verified.ok
      ? { ok: true, subject: `player:${verified.playerId}` }
      : { ok: false, response: jsonResponse(request, { error: 'Invalid or expired authentication token.' }, 401) };
  }

  const verifyBase = (env.SOCIAL_VERIFY_URL || DEFAULT_SOCIAL_VERIFY_URL).trim().replace(/\/+$/, '');
  try {
    const res = await fetch(`${verifyBase}/social/profile`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return { ok: false, response: jsonResponse(request, { error: 'Invalid or expired authentication token.' }, 401) };
    }
    const data = (await res.json().catch(() => null)) as { profile?: { playerId?: string } } | null;
    const playerId = data?.profile?.playerId?.trim();
    if (!playerId) {
      return { ok: false, response: jsonResponse(request, { error: 'Invalid or expired authentication token.' }, 401) };
    }
    return { ok: true, subject: `player:${playerId}` };
  } catch (err) {
    logJson('render_auth_verify_error', { error: errMsg(err) }, true);
    return { ok: false, response: jsonResponse(request, { error: 'Could not verify authentication right now — please try again.' }, 503) };
  }
}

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
  const bucket = getR2Bucket(env);
  if (!bucket) return null;
  try { const head = await bucket.head(cacheKey); if (head) return { source: 'R2-HIT', videoBytes: head.size }; }
  catch (err) { if (logR2Err) logJson('director_r2_head_error', { error: errMsg(err) }); }
  return null;
}

async function readBoundedText(request: Request, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false; status: 413 }> {
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, status: 413 };
  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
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
    let offset = 0;
    for (const c of chunks) { merged.set(c, offset); offset += c.byteLength; }
    return { ok: true, text: new TextDecoder().decode(merged) };
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) return { ok: false, status: 413 };
  return { ok: true, text };
}

async function parseReplayBody<T extends { replayBundle?: { recordingJson?: string; saveSnapshotJson?: string } }>(
  request: Request,
): Promise<{ bodyText: string; parsed: T } | Response> {
  try {
    const read = await readBoundedText(request, MAX_RENDER_BODY_BYTES);
    if (!read.ok) return jsonResponse(request, { error: 'Request body too large (max 2 MB).' }, 413);
    const bodyText = read.text;
    const parsed = JSON.parse(bodyText) as T;
    return parsed?.replayBundle?.recordingJson && parsed?.replayBundle?.saveSnapshotJson
      ? { bodyText, parsed } : jsonResponse(request, { error: 'Missing replayBundle.recordingJson or saveSnapshotJson.' }, 400);
  } catch { return jsonResponse(request, { error: 'Invalid JSON body.' }, 400); }
}

async function tryMacPost(env: Env, path: string, body: string, headers: Record<string, string>, timeoutMs: number, event: string): Promise<Response | null> {
  const macUrl = getMacUrl(env);
  if (!macUrl) return null;
  try { return await fetch(`${macUrl}${path}`, { method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs) }); }
  catch (err) { logJson(event, { error: errMsg(err) }); return null; }
}

function internalHeaders(env: Env, extra?: Record<string, string>): Record<string, string> {
  return {
    ...JSON_CT,
    ...(env.CLIP_RENDERER_SECRET ? { 'X-Clip-Renderer-Secret': env.CLIP_RENDERER_SECRET } : {}),
    ...extra,
  };
}

async function handleClipRender(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const auth = await authenticateRenderRequest(request, env);
  if (!auth.ok) return auth.response;

  const body = await parseReplayBody<ClipRenderRequest>(request);
  if (body instanceof Response) return body;
  const { bodyText, parsed } = body;
  const vp = resolveClipViewport(parsed);
  const contentHash = await computeContentHashHex(JSON.stringify({
    recordingJson: parsed.replayBundle.recordingJson || '',
    saveSnapshotJson: parsed.replayBundle.saveSnapshotJson || '',
    levelSnapshotJson: parsed.replayBundle.levelSnapshotJson || '',
    wardrobe: parsed.wardrobe || null,
    displayName: parsed.displayName || '',
    mode: parsed.mode || '',
    stars: parsed.stars ?? null,
    won: parsed.won ?? null,
    vp,
  }));
  const cacheKey = buildClipCacheKey(parsed.replayId || 'CLIP', vp, contentHash);
  const cache = caches.default;
  const cacheReq = new Request(`https://clips.trioevo.internal/${cacheKey}`);
  const cached = await cache.match(cacheReq);
  if (cached) return withCors(request, cached, { 'X-Clip-Cache': 'EDGE-HIT' });

  const rate = await checkDurableOrLocalRateLimit(
    env,
    `clip:${auth.subject}`,
    CLIP_RATE_LIMIT.maxUncachedPerWindow,
    CLIP_RATE_LIMIT.windowMs,
  );
  if (!rate.allowed) {
    return jsonResponse(
      request,
      { error: `Rate limit exceeded (${CLIP_RATE_LIMIT.maxUncachedPerWindow} uncached clip renders per hour).`, retryAfterSec: rate.retryAfterSec },
      429,
      { 'Retry-After': String(rate.retryAfterSec) },
    );
  }

  const fwdHeaders = internalHeaders(env, { 'X-Authenticated-Player-Id': auth.subject });
  const macRes = await tryMacPost(env, '/render', bodyText, fwdHeaders, 45_000, 'mac_tunnel_fallback_to_cloudflare');
  let finalRes: Response;
  if (macRes?.ok && macRes.headers.get('Content-Type')?.includes('video/mp4')) {
    finalRes = withCors(request, macRes, { 'X-Clip-Cache': 'MAC-MISS' });
  } else {
    const containerRes = await fetchShard(env, selectShardName(parsed.replayId || contentHash), '/render', { method: 'POST', headers: fwdHeaders, body: bodyText });
    if (!containerRes.ok) return jsonResponse(request, { error: await containerRes.text().catch(() => 'Container render failed.') }, containerRes.status || 500);
    finalRes = withCors(request, containerRes, CACHE_PUBLIC);
  }
  ctx.waitUntil(cache.put(cacheReq, finalRes.clone()));
  return finalRes;
}

async function handleDirectorCreate(request: Request, url: URL, path: string, env: Env): Promise<Response> {
  const auth = await authenticateRenderRequest(request, env);
  if (!auth.ok) return auth.response;

  const body = await parseReplayBody<DirectorRenderRequest>(request);
  if (body instanceof Response) return body;
  const { bodyText, parsed } = body;
  const durationSec = normalizeDirectorDuration(parsed.durationSec);
  const fps = normalizeDirectorFps(url.searchParams.get('fps') ?? parsed.fps, getMacUrl(env) ? 'local' : 'cloudflare');
  // Always hash full payload so attackers cannot poison 24h Edge/R2 caches by supplying a victim's replayId.
  const contentHash = await computeContentHashHex(JSON.stringify({
    recordingJson: parsed.replayBundle.recordingJson || '', saveSnapshotJson: parsed.replayBundle.saveSnapshotJson || '',
    levelSnapshotJson: parsed.replayBundle.levelSnapshotJson || '',
    wardrobe: parsed.wardrobe || null, displayName: parsed.displayName || '', mode: parsed.mode || '',
    stars: parsed.stars ?? null, won: parsed.won ?? null, recordedMeta: (parsed as { recordedMeta?: unknown }).recordedMeta || null,
  }));
  const cacheKey = buildDirectorCacheKey({ replayId: parsed.replayId, contentHash, durationSec, fps });

  const hit = await lookupDirectorCacheMeta(env, cacheKey, true);
  if (hit) return jsonResponse(request, buildEdgeHitJobStatus(cacheKey, path, { durationSec, fps, videoBytes: hit.videoBytes }), 200, { 'X-Director-Cache': hit.source });

  const rate = await checkDurableOrLocalRateLimit(
    env,
    `director:${auth.subject}`,
    DIRECTOR_RATE_LIMIT.maxUncachedPerWindow,
    DIRECTOR_RATE_LIMIT.windowMs,
  );
  if (!rate.allowed) {
    return jsonResponse(
      request,
      { error: `Rate limit exceeded (${DIRECTOR_RATE_LIMIT.maxUncachedPerWindow} uncached Director's Cut renders per hour).`, retryAfterSec: rate.retryAfterSec },
      429,
      { 'Retry-After': String(rate.retryAfterSec) },
    );
  }
  const clientIp = getClientIp(request);
  const macRes = await tryMacPost(
    env,
    `/director/jobs${url.search}`,
    bodyText,
    internalHeaders(env, { 'CF-Connecting-IP': clientIp, 'X-Authenticated-Player-Id': auth.subject, 'X-Director-Shard': 'mac' }),
    8_000,
    'director_mac_tunnel_fallback_to_cloudflare',
  );
  if (macRes && (macRes.ok || macRes.status === 429)) return withCors(request, macRes);

  const shardIndex = selectShardIndex(parsed.replayId || contentHash);
  return withCors(request, await fetchShard(env, `clip-shard-${shardIndex}`, `/director/jobs${url.search}`, {
    method: 'POST',
    headers: internalHeaders(env, { 'CF-Connecting-IP': clientIp, 'X-Authenticated-Player-Id': auth.subject, 'X-Director-Shard': `s${shardIndex}` }),
    body: bodyText,
  }));
}

async function handleDirectorJobGet(request: Request, rawId: string, isVideo: boolean, path: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  let jobId: string;
  try { jobId = decodeURIComponent(rawId); } catch { return jsonResponse(request, { error: 'Invalid jobId encoding.' }, 400); }
  const route = parseDirectorJobRoute(jobId);
  if (!route) return jsonResponse(request, { error: 'Unknown Director job ID.' }, 404);

  const cache = caches.default;
  if (route.target === 'edge') {
    if (!isVideo) {
      const hit = await lookupDirectorCacheMeta(env, route.cacheKey);
      if (!hit) return jsonResponse(request, { error: 'Cached Director job expired.' }, 404);
      const prefix = path.startsWith('/social/') ? '/social/director/jobs' : '/director/jobs';
      return jsonResponse(request, buildEdgeHitJobStatus(route.cacheKey, prefix, { ...parseMetaFromCacheKey(route.cacheKey), videoBytes: hit.videoBytes }).job, 200, { 'X-Director-Cache': hit.source });
    }
    const edgeReq = directorEdgeReq(route.cacheKey);
    const edgeHit = await cache.match(edgeReq);
    if (edgeHit) return withCors(request, edgeHit, { 'X-Director-Cache': 'EDGE-HIT' });
    const obj = await getR2Bucket(env)?.get(route.cacheKey);
    if (!obj?.body) return jsonResponse(request, { error: 'Cached Director video expired.' }, 404);
    const meta = parseMetaFromCacheKey(route.cacheKey);
    const r2Res = withCors(request, new Response(obj.body, {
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
  if (route.target === 'mac' && !macUrl) return jsonResponse(request, { error: 'Mac renderer tunnel is not configured.' }, 502);
  let upstreamRes: Response;
  if (route.target === 'mac') {
    try {
      upstreamRes = await fetch(`${macUrl}${suffix}`, { signal: AbortSignal.timeout(15_000) });
    } catch (err) {
      logJson('director_mac_job_fetch_error', { jobId, isVideo, error: errMsg(err) });
      return jsonResponse(request, { error: 'Mac renderer tunnel is unreachable.' }, 502);
    }
  } else {
    upstreamRes = await fetchShard(env, route.shardName, suffix);
  }
  if (!isVideo || !upstreamRes.ok) return withCors(request, upstreamRes);

  const finalRes = withCors(request, upstreamRes, CACHE_PUBLIC);
  const cacheKey = finalRes.headers.get('X-Director-Cache-Key');
  const validCacheKey = Boolean(cacheKey && /^director-v\d+-[a-zA-Z0-9_-]{1,64}-\d+s-\d+x\d+-\d+fps\.mp4$/.test(cacheKey));
  if (validCacheKey && cacheKey && finalRes.headers.get('Content-Type')?.includes('video/mp4')) {
    ctx.waitUntil(cache.put(directorEdgeReq(cacheKey), finalRes.clone()));
    const bucket = getR2Bucket(env);
    if (bucket) ctx.waitUntil(bucket.put(cacheKey, finalRes.clone().body, {
      httpMetadata: { contentType: 'video/mp4', cacheControl: 'public, max-age=86400' },
      customMetadata: { durationSec: finalRes.headers.get('X-Director-Duration-Sec') || '60', fps: finalRes.headers.get('X-Director-Fps') || '30' },
    }).catch(() => {}));
  }
  return finalRes;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '') || '/';
    if (request.method === 'GET' && path === '/health') {
      return jsonResponse(request, {
        ok: true, service: 'trioevo-clip-renderer', macTunnelConfigured: Boolean(env.MAC_TUNNEL_URL),
        directorSupported: true, r2Configured: Boolean(getR2Bucket(env)), geminiConfigured: Boolean(env.GEMINI_API_KEY),
      });
    }
    if (request.method === 'POST' && (path === '/render' || path === '/social/clips/render')) return handleClipRender(request, env, ctx);
    if (request.method === 'POST' && (path === '/director/jobs' || path === '/social/director/jobs')) return handleDirectorCreate(request, url, path, env);
    const jobMatch = /^\/(?:social\/)?director\/jobs\/([^/]+)(\/video)?$/i.exec(path);
    if (request.method === 'GET' && jobMatch) return handleDirectorJobGet(request, jobMatch[1], Boolean(jobMatch[2]), path, env, ctx);
    return jsonResponse(request, { error: 'Not Found' }, 404);
  },
} satisfies ExportedHandler<Env>;
