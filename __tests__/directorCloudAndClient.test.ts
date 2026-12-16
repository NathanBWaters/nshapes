import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildDirectorCacheKey, DIRECTOR_RATE_LIMIT, DIRECTOR_VIDEO_HEIGHT, DIRECTOR_VIDEO_WIDTH,
  normalizeDirectorDuration, normalizeDirectorFps, type DirectorJobStatus, type DirectorRenderRequest,
} from '@/director/protocol';
import {
  formatDirectorStageLabel, renderAndDeliverDirectorsCut, resolveDirectorJobsEndpoint, resolveDirectorSubUrl,
} from '@/social/directorClient';
import { coerceToDirectorRequest, extractReplayIdFromInput, parseDirectorCliArgs } from '../scripts/director-cut';
import { withPatchedProps } from './testUtils/coopSpireTestHarness';

jest.mock('@cloudflare/containers', () => ({
  Container: class MockContainer {
    ctx: unknown; env: unknown;
    constructor(ctx: unknown, env: unknown) { this.ctx = ctx; this.env = env; }
  },
}), { virtual: true });

const SAMPLE_BUNDLE = {
  recordingJson: JSON.stringify({ format: 1, seed: 4242, actions: [] }),
  saveSnapshotJson: JSON.stringify({ selectedFighter: 'Axolotl', equipped: ['echo-stone'] }),
};
const SAMPLE_REQUEST: DirectorRenderRequest = {
  replayBundle: SAMPLE_BUNDLE, replayId: 'RBY6N8K', displayName: 'Jared', mode: 'summit', stars: 3, won: true, durationSec: 60,
};

function makeFakeMp4Bytes(tag = 'ftyp'): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(8 + tag.length));
  bytes.set([0, 0, 0, 24, ...Array.from(tag).map(c => c.charCodeAt(0)), 1, 2, 3, 4]);
  return bytes;
}

const makeJob = (over: Partial<DirectorJobStatus> = {}): DirectorJobStatus => ({
  jobId: 's2-job01', status: 'queued', progress: 0.02, stageLabel: "Queued for Director's Cut…",
  durationSec: 60, fps: 30, width: DIRECTOR_VIDEO_WIDTH, height: DIRECTOR_VIDEO_HEIGHT,
  cacheKey: 'director-v1-RBY6N8K-60s-1080x1920-30fps.mp4', createdAt: 1000, updatedAt: 1000, ...over,
});

const jobEnvelope = (job: DirectorJobStatus, status = 202) =>
  Response.json({ job, pollUrl: `/director/jobs/${job.jobId}`, videoUrl: `/director/jobs/${job.jobId}/video` }, { status });

const mp4Resp = (headers: Record<string, string>) =>
  new Response(new Blob([makeFakeMp4Bytes()], { type: 'video/mp4' }), { status: 200, headers: { 'Content-Type': 'video/mp4', ...headers } });

const withMockEdgeCache = (fn: (edgeStore: Map<string, Response>) => Promise<void>) => {
  const edgeStore = new Map<string, Response>();
  const caches = {
    default: {
      match: async (req: Request) => edgeStore.get(req.url)?.clone(),
      put: async (req: Request, res: Response) => { edgeStore.set(req.url, res.clone()); },
    },
  };
  return withPatchedProps(globalThis, { caches }, () => fn(edgeStore));
};

describe("TrioEvo Director's Cut — Protocol, Cache Keys, CLI & Client", () => {
  it('normalizes editorial duration presets (30/60/120) and local vs cloud default FPS', () => {
    for (const [raw, exp] of [[30, 30], ['30', 30], [60, 60], [120, 120], ['120', 120], [45, 60], [undefined, 60]] as const) {
      expect(normalizeDirectorDuration(raw)).toBe(exp);
    }
    expect([
      normalizeDirectorFps(undefined, 'local'), normalizeDirectorFps(undefined, 'cloudflare'),
      normalizeDirectorFps(60, 'cloudflare'), normalizeDirectorFps('60', 'cloudflare'), normalizeDirectorFps(30, 'local'),
    ]).toEqual([60, 30, 60, 60, 30]);
  });

  it('builds deterministic cache keys partitioned by replayId, contentHash, duration, dims, and fps (#8)', () => {
    const keys = [
      buildDirectorCacheKey({ replayId: 'rby6n8k', durationSec: 60, fps: 30 }),
      buildDirectorCacheKey({ replayId: 'RBY6N8K', durationSec: 60, fps: 60 }),
      buildDirectorCacheKey({ replayId: 'rby6n8k', durationSec: 30, fps: 30 }),
      buildDirectorCacheKey({ replayId: null, contentHash: 'deadbeef1234567890abcdef9999', durationSec: 120, fps: 60 }),
      buildDirectorCacheKey({ replayId: 'RBY6N8K', contentHash: 'aaaa1111bbbb2222cccc3333', durationSec: 60, fps: 30 }),
      buildDirectorCacheKey({ replayId: 'RBY6N8K', contentHash: '999988887777666655554444', durationSec: 60, fps: 30 }),
    ];
    expect(keys).toEqual([
      'director-v1-RBY6N8K-60s-1080x1920-30fps.mp4', 'director-v1-RBY6N8K-60s-1080x1920-60fps.mp4',
      'director-v1-RBY6N8K-30s-1080x1920-30fps.mp4', 'director-v1-deadbeef1234567890abcdef-120s-1080x1920-60fps.mp4',
      'director-v1-RBY6N8K-aaaa1111bbbb2222cccc3333-60s-1080x1920-30fps.mp4',
      'director-v1-RBY6N8K-999988887777666655554444-60s-1080x1920-30fps.mp4',
    ]);
    expect(new Set(keys).size).toBe(6);
  });

  it('Dockerfile copies all transitive scripts/lib imports of scripts/director-cut.ts (#6)', () => {
    const dockerfile = fs.readFileSync(path.resolve(__dirname, '../workers/clip-renderer/Dockerfile'), 'utf8');
    for (const requiredFile of [
      'scripts/director-cut.ts',
      'scripts/lib/loadEnv.ts',
      'scripts/lib/fetchGameById.ts',
      'scripts/lib/posthogFetch.ts',
      'package.json',
    ]) {
      expect(dockerfile).toContain(requiredFile);
    }
  });

  it('resolves Director endpoints and preserves /social/director/jobs proxy prefix on relative URLs', () => {
    expect([
      resolveDirectorJobsEndpoint({ rendererUrl: 'http://localhost:8788' }),
      resolveDirectorJobsEndpoint({ rendererUrl: 'http://localhost:8788/render' }),
      resolveDirectorJobsEndpoint({ rendererUrl: 'https://api.trioevo.com/social/clips/render' }),
      resolveDirectorJobsEndpoint({ serverBaseUrl: 'https://worker.example/' }),
      resolveDirectorSubUrl('https://api.trioevo.com/social/director/jobs', '/director/jobs/s2-abc123', 's2-abc123', ''),
      resolveDirectorSubUrl('http://localhost:8788/director/jobs', '/director/jobs/mac-xyz/video', 'mac-xyz', '/video'),
    ]).toEqual([
      'http://localhost:8788/director/jobs', 'http://localhost:8788/director/jobs',
      'https://api.trioevo.com/social/director/jobs', 'https://worker.example/social/director/jobs',
      'https://api.trioevo.com/social/director/jobs/s2-abc123', 'http://localhost:8788/director/jobs/mac-xyz/video',
    ]);
  });

  it('parses CLI flags, extracts replay IDs from URLs/codes, and coerces SocialReplayResponse', () => {
    expect(parseDirectorCliArgs(['https://trioevo.com/r/rby6n8k', '--duration', '120', '--fps=30', '--out', 'out/video.mp4', '--offline', '--progress-json'])).toMatchObject({
      input: 'https://trioevo.com/r/rby6n8k', durationSec: 120, fps: 30, fpsExplicit: true, outPath: 'out/video.mp4', offline: true, progressJson: true,
    });
    for (const [inp, exp] of [['rby6n8k', 'RBY6N8K'], ['https://trioevo.com/r/abc1234', 'ABC1234'], ['https://api.trioevo.com/social/replay/xyz9876', 'XYZ9876'], ['https://trioevo.com/?replay=QWE1234', 'QWE1234']] as const) {
      expect(extractReplayIdFromInput(inp)).toBe(exp);
    }

    expect(coerceToDirectorRequest({
      replayId: 'RBY6N8K', displayName: 'Jared', mode: 'summit',
      stats: { dpm: 50000, clearMs: 85000, biggestHit: 100000, totalDamage: 500000, matches: 40, mistakes: 0, stars: 3, victory: true },
      appearance: { fighter: 'Axolotl', wardrobe: { hat: 'top-hat' } }, replayBundle: SAMPLE_BUNDLE,
    }, { durationSec: 30, offline: true })).toMatchObject({ replayId: 'RBY6N8K', won: true, stars: 3, durationSec: 30, offlineFallback: true, wardrobe: { hat: 'top-hat' } });
  });

  it('polls async job through every stage and downloads finished 1080×1920 MP4', async () => {
    const stages: DirectorJobStatus[] = [
      makeJob(),
      makeJob({ status: 'analyzing', progress: 0.15, stageLabel: 'Analyzing moves…', updatedAt: 1500 }),
      makeJob({ status: 'rendering', progress: 0.64, stageLabel: 'Rendering 64%…', updatedAt: 3000 }),
      makeJob({ status: 'done', progress: 1, stageLabel: "Director's Cut ready!", cacheHit: false, actualDurationMs: 61500, renderMs: 18400, updatedAt: 19400 }),
    ];
    let pollIdx = 1;
    const calls: string[] = [];
    const mockFetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'POST') return jobEnvelope(stages[0], 202);
      if (url.endsWith('/video')) return mp4Resp({ 'X-Director-Cache': 'MISS', 'X-Director-Duration-Sec': '60', 'X-Director-Fps': '30', 'X-Director-Width': '1080', 'X-Director-Height': '1920', 'X-Director-Render-Ms': '18400' });
      return Response.json(stages[Math.min(pollIdx++, stages.length - 1)], { status: 200 });
    }) as unknown as typeof fetch;

    const seenStages: string[] = [];
    const result = await renderAndDeliverDirectorsCut(SAMPLE_REQUEST, {
      serverBaseUrl: 'https://api.trioevo.com', skipDelivery: true, fetchImpl: mockFetch, sleepImpl: async () => {},
      onProgress: job => { seenStages.push(`${job.status}:${formatDirectorStageLabel(job)}`); },
    });
    expect(result).toMatchObject({ ok: true, width: 1080, height: 1920, fps: 30, durationSec: 60, cacheHit: false, framesCaptured: Math.round(61.5 * 30) });
    expect(seenStages).toEqual(["queued:Queued for Director's Cut…", 'analyzing:Analyzing moves…', 'rendering:Rendering 64%…', "done:Director's Cut ready!"]);
    expect(calls).toEqual([
      'POST https://api.trioevo.com/social/director/jobs',
      'GET https://api.trioevo.com/social/director/jobs/s2-job01',
      'GET https://api.trioevo.com/social/director/jobs/s2-job01',
      'GET https://api.trioevo.com/social/director/jobs/s2-job01',
      'GET https://api.trioevo.com/social/director/jobs/s2-job01/video',
    ]);
  });

  it('short-circuits polling on instant cache hit and reports cacheHit=true', async () => {
    const calls: string[] = [];
    const doneJob = makeJob({
      jobId: 'edge-director-v1-RBY6N8K-30s-1080x1920-30fps.mp4', status: 'done', progress: 1, stageLabel: 'Ready (cached)',
      durationSec: 30, cacheKey: 'director-v1-RBY6N8K-30s-1080x1920-30fps.mp4', cacheHit: true, renderMs: 0,
    });
    const mockFetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return init?.method === 'POST' ? jobEnvelope(doneJob, 200) : mp4Resp({ 'X-Director-Cache': 'EDGE-HIT', 'X-Director-Duration-Sec': '30', 'X-Director-Fps': '30' });
    }) as unknown as typeof fetch;

    const result = await renderAndDeliverDirectorsCut({ ...SAMPLE_REQUEST, durationSec: 30 }, { rendererUrl: 'http://localhost:8788', skipDelivery: true, fetchImpl: mockFetch });
    expect(result).toMatchObject({ ok: true, cacheHit: true, cacheStatus: 'EDGE-HIT' });
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('/video');
  });

  it('cancels cleanly mid-poll when AbortSignal fires and surfaces 429 rate-limit messages', async () => {
    const abortCtrl = new AbortController();
    const mockFetchCancel = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return jobEnvelope(makeJob({ jobId: 's1-cancel', status: 'analyzing', progress: 0.1, stageLabel: 'Analyzing moves…', cacheKey: 'k', createdAt: 1, updatedAt: 1 }), 202);
      throw new Error('Should not poll after abort');
    }) as unknown as typeof fetch;

    const cancelled = await renderAndDeliverDirectorsCut(SAMPLE_REQUEST, {
      rendererUrl: 'http://localhost:8788', signal: abortCtrl.signal, skipDelivery: true, fetchImpl: mockFetchCancel,
      sleepImpl: async (_ms, signal) => { abortCtrl.abort(); if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' }); },
    });
    expect(cancelled).toMatchObject({ ok: false, channel: 'cancelled' });

    const mockFetch429 = (async () => new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429, headers: { 'Retry-After': '900' } })) as unknown as typeof fetch;
    const rateLimited = await renderAndDeliverDirectorsCut(SAMPLE_REQUEST, { rendererUrl: 'http://localhost:8788', skipDelivery: true, fetchImpl: mockFetch429 });
    expect(rateLimited).toMatchObject({ ok: false, channel: 'failed' });
    expect(rateLimited.message).toMatch(/15m/);
  });
});

describe('Cloudflare Worker Shard Routing, Edge Cache, R2 & Container Async Jobs', () => {
  const workerMod = require(['..', 'workers', 'clip-renderer', 'src', 'index'].join('/')) as {
    selectShardIndex: (replayId?: string | null) => number;
    selectShardName: (replayId?: string | null) => string;
    parseDirectorJobRoute: (jobId: string) => { target: 'mac' } | { target: 'edge'; cacheKey: string } | { target: 'shard'; shardIndex: number; shardName: string } | null;
    checkDirectorEdgeRateLimit: (ip: string, now?: number, maxPerWindow?: number, windowMs?: number) => { allowed: boolean; remaining: number; retryAfterSec: number };
    resetDirectorEdgeRateLimitForTest: () => void;
    default: { fetch: (request: Request, env: Record<string, unknown>, ctx: { waitUntil: (p: Promise<unknown>) => void }) => Promise<Response> };
  };

  const directorJobsPath = path.resolve(__dirname, '../workers/clip-renderer/container/directorJobs.mjs');
  type DirectorJobsModule = {
    computeDirectorContentHash: (body: unknown) => string;
    buildDirectorCacheKey: (p: { replayId?: string | null; contentHash?: string; durationSec: number; fps: number }) => string;
    createDirectorJobManager: (opts?: Record<string, unknown>) => {
      createJob: (body: unknown, meta?: Record<string, unknown>) => { status: number; headers?: Record<string, string>; body: Record<string, unknown> };
      getJob: (jobId: string) => DirectorJobStatus | null;
      getJobVideo: (jobId: string) => { ok: boolean; status?: number; buffer?: Buffer; headers?: Record<string, string>; error?: string };
      waitForIdle: () => Promise<void>;
    };
    createSlidingWindowRateLimiter: (opts?: Record<string, unknown>) => { checkAndConsume: (ip: string) => { allowed: boolean; remaining: number; retryAfterSec: number } };
  };
  let directorJobsMod!: DirectorJobsModule;

  beforeAll(() => {
    const babel = require('@babel/core') as { transformSync: (code: string, opts: Record<string, unknown>) => { code?: string } | null };
    const raw = fs.readFileSync(directorJobsPath, 'utf8').replace(/import\.meta\.url/g, JSON.stringify(pathToFileURL(directorJobsPath).href));
    const compiled = babel.transformSync(raw, { filename: directorJobsPath, babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] });
    const mod = { exports: {} as DirectorJobsModule };
    new Function('require', 'module', 'exports', '__filename', '__dirname', compiled?.code || '')(require, mod, mod.exports, directorJobsPath, path.dirname(directorJobsPath));
    directorJobsMod = mod.exports;
  });

  beforeEach(() => { workerMod.resetDirectorEdgeRateLimitForTest(); });

  const TEST_SECRET = 'clip-renderer-test-secret-0123456789';
  const postJobReq = (body: unknown, ip: string, opts: { auth?: boolean; origin?: string } = {}) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip };
    if (opts.auth !== false) headers['X-Clip-Renderer-Secret'] = TEST_SECRET;
    if (opts.origin) headers.Origin = opts.origin;
    return new Request('https://clip.example/director/jobs', {
      method: 'POST', headers, body: JSON.stringify(body),
    });
  };

  it('encodes and decodes shard-pinned, Mac tunnel, and Edge cache jobIds deterministically', () => {
    const idx = workerMod.selectShardIndex('RBY6N8K');
    expect(idx >= 0 && idx < 4).toBe(true);
    expect(workerMod.selectShardName('RBY6N8K')).toBe(`clip-shard-${idx}`);
    expect(workerMod.parseDirectorJobRoute('s2-abcdef123456')).toEqual({ target: 'shard', shardIndex: 2, shardName: 'clip-shard-2' });
    expect(workerMod.parseDirectorJobRoute('mac-99887766')).toEqual({ target: 'mac' });
    expect(workerMod.parseDirectorJobRoute('edge-director-v1-RBY6N8K-60s-1080x1920-30fps.mp4')).toEqual({ target: 'edge', cacheKey: 'director-v1-RBY6N8K-60s-1080x1920-30fps.mp4' });
    expect([workerMod.parseDirectorJobRoute('edge-../escape'), workerMod.parseDirectorJobRoute('unknown-123')]).toEqual([null, null]);
  });

  it('enforces per-IP sliding-window rate limit (5 uncached/hr) with Retry-After and window expiry', () => {
    let now = 1_000_000;
    const limiter = directorJobsMod.createSlidingWindowRateLimiter({ maxPerWindow: DIRECTOR_RATE_LIMIT.maxUncachedPerWindow, windowMs: DIRECTOR_RATE_LIMIT.windowMs, nowFn: () => now });
    for (let i = 0; i < 5; i++) { expect(limiter.checkAndConsume('203.0.113.10')).toMatchObject({ allowed: true, remaining: 4 - i }); now += 10_000; }
    const blocked = limiter.checkAndConsume('203.0.113.10');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(3500);
    expect(limiter.checkAndConsume('203.0.113.11').allowed).toBe(true);
    now = 1_000_000 + DIRECTOR_RATE_LIMIT.windowMs + 1000;
    expect(limiter.checkAndConsume('203.0.113.10').allowed).toBe(true);
  });

  it('runs async container jobs, caches MP4 to disk/memory, exempts cache hits from rate limit, and sets headers', async () => {
    const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-dir-test-'));
    let pipelineRuns = 0;
    try {
      const mgr = directorJobsMod.createDirectorJobManager({
        mode: 'cloudflare', cacheDir: tmpCache,
        runPipeline: async ({ outPath, onProgress }: { outPath: string; onProgress: (e: unknown) => void }) => {
          pipelineRuns += 1;
          onProgress({ status: 'scripting', progress: 0.25, stageLabel: 'Writing breakdown…' });
          onProgress({ status: 'rendering', progress: 0.75, stageLabel: 'Rendering 75%…' });
          fs.writeFileSync(outPath, Buffer.from(makeFakeMp4Bytes('ftyp')));
          return { actualDurationMs: 60_500, renderMs: 420 };
        },
      });
      expect(directorJobsMod.buildDirectorCacheKey({ replayId: 'RBY6N8K', durationSec: 60, fps: 30 })).toBe(buildDirectorCacheKey({ replayId: 'RBY6N8K', durationSec: 60, fps: 30 }));

      const created = mgr.createJob(SAMPLE_REQUEST, { clientIp: '198.51.100.7', shardPrefix: 's3' });
      const createdJob = created.body.job as DirectorJobStatus;
      expect([created.status, createdJob.jobId.startsWith('s3-')]).toEqual([202, true]);
      expect(createdJob).toMatchObject({ fps: 30, cacheHit: false });

      await mgr.waitForIdle();
      expect(pipelineRuns).toBe(1);
      expect(mgr.getJob(createdJob.jobId)).toMatchObject({ status: 'done', progress: 1 });
      const video = mgr.getJobVideo(createdJob.jobId);
      expect(video.ok).toBe(true);
      expect(video.headers).toMatchObject({ 'Content-Type': 'video/mp4', 'Cache-Control': 'public, max-age=86400', 'X-Director-Fps': '30', 'X-Director-Duration-Sec': '60' });

      for (let i = 0; i < 4; i++) expect(mgr.createJob({ ...SAMPLE_REQUEST, replayId: `UNIQ00${i}` }, { clientIp: '198.51.100.7', shardPrefix: 's1' }).status).toBe(202);
      await mgr.waitForIdle();

      const throttled = mgr.createJob({ ...SAMPLE_REQUEST, replayId: 'OVERLIMIT' }, { clientIp: '198.51.100.7', shardPrefix: 's1' });
      expect(throttled.status).toBe(429);
      expect(Number(throttled.headers?.['Retry-After'])).toBeGreaterThan(0);

      const hit = mgr.createJob(SAMPLE_REQUEST, { clientIp: '198.51.100.7', shardPrefix: 's3' });
      expect(hit.status).toBe(200);
      expect(hit.body.job as DirectorJobStatus).toMatchObject({ cacheHit: true, status: 'done' });
      expect(pipelineRuns).toBe(5);
    } finally { fs.rmSync(tmpCache, { recursive: true, force: true }); }
  });

  it('routes Cloudflare Worker POST/poll/video to the exact shard, requires auth, prevents cache poisoning, and serves repeat requests from Edge Cache (#7, #8, #26)', async () => {
    await withMockEdgeCache(async () => {
      const shardFetches: { shard: string; url: string; shardHeader: string | null }[] = [];
      const expectedShardIdx = workerMod.selectShardIndex('RBY6N8K');
      const expectedShardName = `clip-shard-${expectedShardIdx}`;
      const contentHash = directorJobsMod.computeDirectorContentHash(SAMPLE_REQUEST);
      const cacheKey = buildDirectorCacheKey({ replayId: 'RBY6N8K', contentHash, durationSec: 60, fps: 30 });
      const jobId = `s${expectedShardIdx}-abc123`;
      const mockEnv = {
        CLIP_RENDERER_SECRET: TEST_SECRET,
        CLIP_RENDERER: {
          idFromName: (name: string) => name,
          get: (shard: string) => ({
            fetch: async (req: Request) => {
              shardFetches.push({ shard, url: req.url, shardHeader: req.headers.get('X-Director-Shard') });
              if (req.method === 'POST') return jobEnvelope(makeJob({ jobId, stageLabel: 'Queued…', cacheKey, createdAt: 1, updatedAt: 1 }), 202);
              if (req.url.endsWith('/video')) return mp4Resp({ 'X-Director-Cache': 'MISS', 'X-Director-Cache-Key': cacheKey, 'X-Director-Duration-Sec': '60', 'X-Director-Fps': '30' });
              return Response.json(makeJob({ jobId, status: 'done', progress: 1, stageLabel: "Director's Cut ready!", cacheKey, createdAt: 1, updatedAt: 2 }));
            },
          }),
        },
      };
      const waitTasks: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => waitTasks.push(p) };

      // #7: Unauthenticated POST is rejected with 401
      expect((await workerMod.default.fetch(postJobReq(SAMPLE_REQUEST, '1.2.3.4', { auth: false }), mockEnv, ctx)).status).toBe(401);

      expect((await workerMod.default.fetch(postJobReq(SAMPLE_REQUEST, '1.2.3.4'), mockEnv, ctx)).status).toBe(202);
      expect(shardFetches[0]).toEqual({ shard: expectedShardName, url: 'http://container/director/jobs', shardHeader: `s${expectedShardIdx}` });
      expect((await workerMod.default.fetch(new Request(`https://clip.example/director/jobs/${jobId}`), mockEnv, ctx)).status).toBe(200);
      expect(shardFetches[1].shard).toBe(expectedShardName);
      expect((await workerMod.default.fetch(new Request(`https://clip.example/director/jobs/${jobId}/video`), mockEnv, ctx)).status).toBe(200);
      await Promise.all(waitTasks);
      expect(shardFetches).toHaveLength(3);

      const edgePostRes = await workerMod.default.fetch(postJobReq(SAMPLE_REQUEST, '9.9.9.9'), mockEnv, ctx);
      const edgeJson = (await edgePostRes.json()) as { job: DirectorJobStatus; videoUrl: string };
      expect([edgePostRes.status, edgePostRes.headers.get('X-Director-Cache'), edgeJson.job.cacheHit, edgeJson.job.jobId.startsWith('edge-'), shardFetches.length]).toEqual([200, 'EDGE-HIT', true, true, 3]);

      // #8: Different payload with the SAME replayId MUST NOT hit the poisoned/unrelated cache entry
      const alteredReq = {
        ...SAMPLE_REQUEST,
        replayBundle: {
          ...SAMPLE_REQUEST.replayBundle,
          recordingJson: JSON.stringify({ format: 1, seed: 9999, actions: [] }),
        },
      };
      const alteredRes = await workerMod.default.fetch(postJobReq(alteredReq, '9.9.9.8'), mockEnv, ctx);
      expect(alteredRes.status).toBe(202);
      expect(shardFetches).toHaveLength(4);

      const edgeVidRes = await workerMod.default.fetch(new Request(`https://clip.example${edgeJson.videoUrl}`), mockEnv, ctx);
      expect([edgeVidRes.status, edgeVidRes.headers.get('X-Director-Cache'), shardFetches.length]).toEqual([200, 'EDGE-HIT', 4]);
    });
  });

  it('serves R2 hits without waking containers, enforces Worker 429 rate limits, enforces CORS allowlist, and honors mac/cloud FPS defaults (#7, #8, #85, #99)', async () => {
    await withMockEdgeCache(async edgeStore => {
      const r2Req = { ...SAMPLE_REQUEST, replayId: 'R2HIT99', durationSec: 30 as const };
      const r2Key = buildDirectorCacheKey({
        replayId: 'R2HIT99',
        contentHash: directorJobsMod.computeDirectorContentHash(r2Req),
        durationSec: 30,
        fps: 30,
      });
      const mp4Bytes = makeFakeMp4Bytes('ftyp');
      const r2Objects = new Map<string, Uint8Array<ArrayBuffer>>([[r2Key, mp4Bytes]]);
      let containerCalls = 0;

      const mockEnv = {
        CLIP_RENDERER_SECRET: TEST_SECRET,
        DIRECTOR_BUCKET: {
          head: async (key: string) => (r2Objects.has(key) ? { size: r2Objects.get(key)!.byteLength } : null),
          get: async (key: string) => { const buf = r2Objects.get(key); return buf ? { body: new Blob([buf]).stream(), size: buf.byteLength, httpMetadata: { contentType: 'video/mp4' }, customMetadata: { durationSec: '30', fps: '30' } } : null; },
          put: async () => {},
        },
        CLIP_RENDERER: {
          idFromName: (name: string) => name,
          get: () => ({ fetch: async () => { containerCalls += 1; return jobEnvelope(makeJob({ jobId: 's0-fresh', stageLabel: 'Queued…', cacheKey: 'fresh', createdAt: 1, updatedAt: 1 }), 202); } }),
        },
      };
      const waitTasks: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => waitTasks.push(p) };

      const r2Post = await workerMod.default.fetch(postJobReq(r2Req, '10.0.0.1'), mockEnv, ctx);
      const r2Json = (await r2Post.json()) as { job: DirectorJobStatus; videoUrl: string };
      expect([r2Post.status, r2Post.headers.get('X-Director-Cache'), r2Json.job.cacheHit, containerCalls]).toEqual([200, 'R2-HIT', true, 0]);

      const r2Vid = await workerMod.default.fetch(new Request(`https://clip.example${r2Json.videoUrl}`), mockEnv, ctx);
      await Promise.all(waitTasks);
      expect([r2Vid.status, r2Vid.headers.get('X-Director-Cache'), edgeStore.size]).toEqual([200, 'R2-HIT', 1]);

      for (let i = 0; i < 5; i++) expect((await workerMod.default.fetch(postJobReq({ ...SAMPLE_REQUEST, replayId: `MISS00${i}` }, '10.0.0.2'), mockEnv, ctx)).status).toBe(202);
      const blockedRes = await workerMod.default.fetch(postJobReq({ ...SAMPLE_REQUEST, replayId: 'MISS999' }, '10.0.0.2'), mockEnv, ctx);
      expect(blockedRes.status).toBe(429);
      expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThan(0);

      // #26: Oversized body >2MB returns 413
      const hugeRes = await workerMod.default.fetch(
        new Request('https://clip.example/director/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Clip-Renderer-Secret': TEST_SECRET, 'CF-Connecting-IP': '10.0.0.5' },
          body: JSON.stringify({ replayBundle: { recordingJson: 'a'.repeat(2 * 1024 * 1024 + 128), saveSnapshotJson: '{}' } }),
        }),
        mockEnv,
        ctx,
      );
      expect(hugeRes.status).toBe(413);

      const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-dir-fps-'));
      try {
        const noopPipeline = async ({ outPath }: { outPath: string }) => { fs.writeFileSync(outPath, Buffer.from(mp4Bytes)); return { actualDurationMs: 30_000, renderMs: 50 }; };
        const macMgr = directorJobsMod.createDirectorJobManager({ mode: 'mac', cacheDir: tmpCache, maxDiskCacheEntries: 2, runPipeline: noopPipeline });
        const macJob = macMgr.createJob({ ...SAMPLE_REQUEST, replayId: 'MACFPS1', durationSec: 30 }).body.job as DirectorJobStatus;
        expect([macJob.fps, macJob.jobId.startsWith('mac-')]).toEqual([60, true]);
        await macMgr.waitForIdle();

        // #99: Disk cache eviction keeps <= maxDiskCacheEntries .mp4 files on disk
        macMgr.createJob({ ...SAMPLE_REQUEST, replayId: 'MACFPS2', durationSec: 30 });
        await macMgr.waitForIdle();
        macMgr.createJob({ ...SAMPLE_REQUEST, replayId: 'MACFPS3', durationSec: 30 });
        await macMgr.waitForIdle();
        expect(fs.readdirSync(tmpCache).filter(f => f.endsWith('.mp4')).length).toBeLessThanOrEqual(2);

        const cfMgr = directorJobsMod.createDirectorJobManager({ mode: 'cloudflare', cacheDir: tmpCache, runPipeline: noopPipeline });
        const cfJob = cfMgr.createJob({ ...SAMPLE_REQUEST, replayId: 'CFFPS60', durationSec: 30 }, { queryFps: '60', shardPrefix: 's2' }).body.job as DirectorJobStatus;
        expect([cfJob.fps, cfJob.jobId.startsWith('s2-')]).toEqual([60, true]);
        await cfMgr.waitForIdle();
      } finally { fs.rmSync(tmpCache, { recursive: true, force: true }); }

      // Local (no replayId) Worker & Container cache keys must match identically (including stars, won, levelSnapshotJson)
      const localReq = {
        ...SAMPLE_REQUEST,
        replayId: null,
        replayBundle: { ...SAMPLE_REQUEST.replayBundle, levelSnapshotJson: JSON.stringify({ id: 'spire-a1-f3' }) },
        stars: 3,
        won: true,
        durationSec: 30 as const,
      };
      const containerKey = directorJobsMod.buildDirectorCacheKey({
        replayId: null,
        contentHash: directorJobsMod.computeDirectorContentHash(localReq),
        durationSec: 30,
        fps: 30,
      });
      r2Objects.set(containerKey, mp4Bytes);
      const localHit = await workerMod.default.fetch(postJobReq(localReq, '10.0.0.9'), mockEnv, ctx);
      expect([localHit.status, localHit.headers.get('X-Director-Cache')]).toEqual([200, 'R2-HIT']);

      // Unreachable Mac tunnel on GET job status returns CORS-allowlisted 502 JSON instead of wildcard '*' (#85)
      const prevFetch = globalThis.fetch;
      globalThis.fetch = jest.fn(async () => { throw new Error('connect ECONNREFUSED'); }) as unknown as typeof fetch;
      try {
        const macDownAllowed = await workerMod.default.fetch(
          new Request('https://clip.example/director/jobs/mac-deadbeef0000', { headers: { Origin: 'https://trioevo.com' } }),
          { ...mockEnv, MAC_TUNNEL_URL: 'https://mac.invalid' },
          ctx,
        );
        expect(macDownAllowed.status).toBe(502);
        expect(macDownAllowed.headers.get('Access-Control-Allow-Origin')).toBe('https://trioevo.com');

        const macDownEvil = await workerMod.default.fetch(
          new Request('https://clip.example/director/jobs/mac-deadbeef0000', { headers: { Origin: 'https://evil.attacker.tld' } }),
          { ...mockEnv, MAC_TUNNEL_URL: 'https://mac.invalid' },
          ctx,
        );
        expect(macDownEvil.status).toBe(502);
        expect(macDownEvil.headers.get('Access-Control-Allow-Origin')).toBeNull();
      } finally {
        globalThis.fetch = prevFetch;
      }
    });
  });
});
