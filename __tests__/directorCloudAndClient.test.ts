import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildDirectorCacheKey,
  DIRECTOR_RATE_LIMIT,
  DIRECTOR_VIDEO_HEIGHT,
  DIRECTOR_VIDEO_WIDTH,
  normalizeDirectorDuration,
  normalizeDirectorFps,
  type DirectorJobStatus,
  type DirectorRenderRequest,
} from '@/director/protocol';
import {
  formatDirectorStageLabel,
  renderAndDeliverDirectorsCut,
  resolveDirectorJobsEndpoint,
  resolveDirectorSubUrl,
} from '@/social/directorClient';
import {
  coerceToDirectorRequest,
  extractReplayIdFromInput,
  parseDirectorCliArgs,
} from '../scripts/director-cut';

// Virtual mock so Jest can execute `workers/clip-renderer/src/index.ts` directly without root worker deps
jest.mock(
  '@cloudflare/containers',
  () => ({
    Container: class MockContainer {
      ctx: unknown;
      env: unknown;
      constructor(ctx: unknown, env: unknown) {
        this.ctx = ctx;
        this.env = env;
      }
    },
  }),
  { virtual: true },
);

const SAMPLE_BUNDLE = {
  recordingJson: JSON.stringify({ format: 1, seed: 4242, actions: [] }),
  saveSnapshotJson: JSON.stringify({ selectedFighter: 'Axolotl', equipped: ['echo-stone'] }),
};

const SAMPLE_REQUEST: DirectorRenderRequest = {
  replayBundle: SAMPLE_BUNDLE,
  replayId: 'RBY6N8K',
  displayName: 'Jared',
  mode: 'summit',
  stars: 3,
  won: true,
  durationSec: 60,
};

function makeFakeMp4Bytes(tag = 'ftyp'): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(8 + tag.length));
  bytes.set([0, 0, 0, 24, ...Array.from(tag).map(c => c.charCodeAt(0)), 1, 2, 3, 4]);
  return bytes;
}

describe("TrioEvo Director's Cut — Protocol, Cache Keys, CLI & Client", () => {
  it('normalizes editorial duration presets (30/60/120) and local vs cloud default FPS', () => {
    expect(normalizeDirectorDuration(30)).toBe(30);
    expect(normalizeDirectorDuration('30')).toBe(30);
    expect(normalizeDirectorDuration(60)).toBe(60);
    expect(normalizeDirectorDuration(120)).toBe(120);
    expect(normalizeDirectorDuration('120')).toBe(120);
    expect(normalizeDirectorDuration(45)).toBe(60);
    expect(normalizeDirectorDuration(undefined)).toBe(60);

    expect(normalizeDirectorFps(undefined, 'local')).toBe(60);
    expect(normalizeDirectorFps(undefined, 'cloudflare')).toBe(30);
    expect(normalizeDirectorFps(60, 'cloudflare')).toBe(60);
    expect(normalizeDirectorFps('60', 'cloudflare')).toBe(60);
    expect(normalizeDirectorFps(30, 'local')).toBe(30);
  });

  it('builds deterministic cache keys partitioned by replayId, duration, dims, and fps', () => {
    const k60 = buildDirectorCacheKey({ replayId: 'rby6n8k', durationSec: 60, fps: 30 });
    const k60Hi = buildDirectorCacheKey({ replayId: 'RBY6N8K', durationSec: 60, fps: 60 });
    const k30 = buildDirectorCacheKey({ replayId: 'rby6n8k', durationSec: 30, fps: 30 });
    const kHash = buildDirectorCacheKey({
      replayId: null,
      contentHash: 'deadbeef1234567890abcdef9999',
      durationSec: 120,
      fps: 60,
    });

    expect(k60).toBe('director-v1-RBY6N8K-60s-1080x1920-30fps.mp4');
    expect(k60Hi).toBe('director-v1-RBY6N8K-60s-1080x1920-60fps.mp4');
    expect(k30).toBe('director-v1-RBY6N8K-30s-1080x1920-30fps.mp4');
    expect(kHash).toBe('director-v1-deadbeef1234567890abcdef-120s-1080x1920-60fps.mp4');
    expect(new Set([k60, k60Hi, k30, kHash]).size).toBe(4);
  });

  it('resolves Director endpoints and preserves /social/director/jobs proxy prefix on relative URLs', () => {
    expect(resolveDirectorJobsEndpoint({ rendererUrl: 'http://localhost:8788' })).toBe(
      'http://localhost:8788/director/jobs',
    );
    expect(resolveDirectorJobsEndpoint({ rendererUrl: 'http://localhost:8788/render' })).toBe(
      'http://localhost:8788/director/jobs',
    );
    expect(resolveDirectorJobsEndpoint({ rendererUrl: 'https://api.trioevo.com/social/clips/render' })).toBe(
      'https://api.trioevo.com/social/director/jobs',
    );
    expect(resolveDirectorJobsEndpoint({ serverBaseUrl: 'https://worker.example/' })).toBe(
      'https://worker.example/social/director/jobs',
    );

    expect(
      resolveDirectorSubUrl(
        'https://api.trioevo.com/social/director/jobs',
        '/director/jobs/s2-abc123',
        's2-abc123',
        '',
      ),
    ).toBe('https://api.trioevo.com/social/director/jobs/s2-abc123');

    expect(
      resolveDirectorSubUrl(
        'http://localhost:8788/director/jobs',
        '/director/jobs/mac-xyz/video',
        'mac-xyz',
        '/video',
      ),
    ).toBe('http://localhost:8788/director/jobs/mac-xyz/video');
  });

  it('parses CLI flags, extracts replay IDs from URLs/codes, and coerces SocialReplayResponse', () => {
    const parsed = parseDirectorCliArgs([
      'https://trioevo.com/r/rby6n8k',
      '--duration',
      '120',
      '--fps=30',
      '--out',
      'out/video.mp4',
      '--offline',
      '--progress-json',
    ]);
    expect(parsed.input).toBe('https://trioevo.com/r/rby6n8k');
    expect(parsed.durationSec).toBe(120);
    expect(parsed.fps).toBe(30);
    expect(parsed.fpsExplicit).toBe(true);
    expect(parsed.outPath).toBe('out/video.mp4');
    expect(parsed.offline).toBe(true);
    expect(parsed.progressJson).toBe(true);

    expect(extractReplayIdFromInput('rby6n8k')).toBe('RBY6N8K');
    expect(extractReplayIdFromInput('https://trioevo.com/r/abc1234')).toBe('ABC1234');
    expect(extractReplayIdFromInput('https://api.trioevo.com/social/replay/xyz9876')).toBe('XYZ9876');
    expect(extractReplayIdFromInput('https://trioevo.com/?replay=QWE1234')).toBe('QWE1234');

    const coerced = coerceToDirectorRequest(
      {
        replayId: 'RBY6N8K',
        displayName: 'Jared',
        mode: 'summit',
        stats: {
          dpm: 50000,
          clearMs: 85000,
          biggestHit: 100000,
          totalDamage: 500000,
          matches: 40,
          mistakes: 0,
          stars: 3,
          victory: true,
        },
        appearance: {
          fighter: 'Axolotl',
          wardrobe: { hat: 'top-hat' },
        },
        replayBundle: SAMPLE_BUNDLE,
      },
      { durationSec: 30, offline: true },
    );
    expect(coerced.replayId).toBe('RBY6N8K');
    expect(coerced.won).toBe(true);
    expect(coerced.stars).toBe(3);
    expect(coerced.durationSec).toBe(30);
    expect(coerced.offlineFallback).toBe(true);
    expect(coerced.wardrobe).toEqual({ hat: 'top-hat' });
  });

  it('polls async job through every stage and downloads finished 1080×1920 MP4', async () => {
    const stages: DirectorJobStatus[] = [
      {
        jobId: 's2-job01',
        status: 'queued',
        progress: 0.02,
        stageLabel: "Queued for Director's Cut…",
        durationSec: 60,
        fps: 30,
        width: DIRECTOR_VIDEO_WIDTH,
        height: DIRECTOR_VIDEO_HEIGHT,
        cacheKey: 'director-v1-RBY6N8K-60s-1080x1920-30fps.mp4',
        createdAt: 1000,
        updatedAt: 1000,
      },
      {
        jobId: 's2-job01',
        status: 'analyzing',
        progress: 0.15,
        stageLabel: 'Analyzing moves…',
        durationSec: 60,
        fps: 30,
        width: DIRECTOR_VIDEO_WIDTH,
        height: DIRECTOR_VIDEO_HEIGHT,
        cacheKey: 'director-v1-RBY6N8K-60s-1080x1920-30fps.mp4',
        createdAt: 1000,
        updatedAt: 1500,
      },
      {
        jobId: 's2-job01',
        status: 'rendering',
        progress: 0.64,
        stageLabel: 'Rendering 64%…',
        durationSec: 60,
        fps: 30,
        width: DIRECTOR_VIDEO_WIDTH,
        height: DIRECTOR_VIDEO_HEIGHT,
        cacheKey: 'director-v1-RBY6N8K-60s-1080x1920-30fps.mp4',
        createdAt: 1000,
        updatedAt: 3000,
      },
      {
        jobId: 's2-job01',
        status: 'done',
        progress: 1,
        stageLabel: "Director's Cut ready!",
        durationSec: 60,
        fps: 30,
        width: DIRECTOR_VIDEO_WIDTH,
        height: DIRECTOR_VIDEO_HEIGHT,
        cacheKey: 'director-v1-RBY6N8K-60s-1080x1920-30fps.mp4',
        cacheHit: false,
        actualDurationMs: 61500,
        renderMs: 18400,
        createdAt: 1000,
        updatedAt: 19400,
      },
    ];

    let pollIdx = 1;
    const calls: string[] = [];
    const mockFetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'POST') {
        return Response.json(
          {
            job: stages[0],
            pollUrl: '/director/jobs/s2-job01',
            videoUrl: '/director/jobs/s2-job01/video',
          },
          { status: 202 },
        );
      }
      if (url.endsWith('/video')) {
        const blob = new Blob([makeFakeMp4Bytes()], { type: 'video/mp4' });
        return new Response(blob, {
          status: 200,
          headers: {
            'Content-Type': 'video/mp4',
            'X-Director-Cache': 'MISS',
            'X-Director-Duration-Sec': '60',
            'X-Director-Fps': '30',
            'X-Director-Width': '1080',
            'X-Director-Height': '1920',
            'X-Director-Render-Ms': '18400',
          },
        });
      }
      const next = stages[Math.min(pollIdx++, stages.length - 1)];
      return Response.json(next, { status: 200 });
    }) as unknown as typeof fetch;

    const seenStages: string[] = [];
    const result = await renderAndDeliverDirectorsCut(SAMPLE_REQUEST, {
      serverBaseUrl: 'https://api.trioevo.com',
      skipDelivery: true,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
      onProgress: job => {
        seenStages.push(`${job.status}:${formatDirectorStageLabel(job)}`);
      },
    });

    expect(result.ok).toBe(true);
    expect(result.width).toBe(1080);
    expect(result.height).toBe(1920);
    expect(result.fps).toBe(30);
    expect(result.durationSec).toBe(60);
    expect(result.cacheHit).toBe(false);
    expect(result.framesCaptured).toBe(Math.round(61.5 * 30));
    expect(seenStages).toEqual([
      "queued:Queued for Director's Cut…",
      'analyzing:Analyzing moves…',
      'rendering:Rendering 64%…',
      "done:Director's Cut ready!",
    ]);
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
    const doneJob: DirectorJobStatus = {
      jobId: 'edge-director-v1-RBY6N8K-30s-1080x1920-30fps.mp4',
      status: 'done',
      progress: 1,
      stageLabel: 'Ready (cached)',
      durationSec: 30,
      fps: 30,
      width: 1080,
      height: 1920,
      cacheKey: 'director-v1-RBY6N8K-30s-1080x1920-30fps.mp4',
      cacheHit: true,
      renderMs: 0,
      createdAt: 1000,
      updatedAt: 1000,
    };

    const mockFetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'POST') {
        return Response.json(
          {
            job: doneJob,
            pollUrl: `/director/jobs/${doneJob.jobId}`,
            videoUrl: `/director/jobs/${doneJob.jobId}/video`,
          },
          { status: 200 },
        );
      }
      return new Response(new Blob([makeFakeMp4Bytes()], { type: 'video/mp4' }), {
        status: 200,
        headers: {
          'Content-Type': 'video/mp4',
          'X-Director-Cache': 'EDGE-HIT',
          'X-Director-Duration-Sec': '30',
          'X-Director-Fps': '30',
        },
      });
    }) as unknown as typeof fetch;

    const result = await renderAndDeliverDirectorsCut(
      { ...SAMPLE_REQUEST, durationSec: 30 },
      {
        rendererUrl: 'http://localhost:8788',
        skipDelivery: true,
        fetchImpl: mockFetch,
      },
    );

    expect(result.ok).toBe(true);
    expect(result.cacheHit).toBe(true);
    expect(result.cacheStatus).toBe('EDGE-HIT');
    // Zero GET poll calls — straight from POST -> GET /video!
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('/video');
  });

  it('cancels cleanly mid-poll when AbortSignal fires and surfaces 429 rate-limit messages', async () => {
    const abortCtrl = new AbortController();
    const mockFetchCancel = (async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Response.json(
          {
            job: {
              jobId: 's1-cancel',
              status: 'analyzing',
              progress: 0.1,
              stageLabel: 'Analyzing moves…',
              durationSec: 60,
              fps: 30,
              width: 1080,
              height: 1920,
              cacheKey: 'k',
              createdAt: 1,
              updatedAt: 1,
            },
            pollUrl: '/director/jobs/s1-cancel',
            videoUrl: '/director/jobs/s1-cancel/video',
          },
          { status: 202 },
        );
      }
      throw new Error('Should not poll after abort');
    }) as unknown as typeof fetch;

    const cancelled = await renderAndDeliverDirectorsCut(SAMPLE_REQUEST, {
      rendererUrl: 'http://localhost:8788',
      signal: abortCtrl.signal,
      skipDelivery: true,
      fetchImpl: mockFetchCancel,
      sleepImpl: async (_ms, signal) => {
        abortCtrl.abort();
        if (signal?.aborted) {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          throw err;
        }
      },
    });
    expect(cancelled.ok).toBe(false);
    expect(cancelled.channel).toBe('cancelled');

    const mockFetch429 = (async () =>
      new Response(JSON.stringify({ error: 'Too many requests' }), {
        status: 429,
        headers: { 'Retry-After': '900' },
      })) as unknown as typeof fetch;

    const rateLimited = await renderAndDeliverDirectorsCut(SAMPLE_REQUEST, {
      rendererUrl: 'http://localhost:8788',
      skipDelivery: true,
      fetchImpl: mockFetch429,
    });
    expect(rateLimited.ok).toBe(false);
    expect(rateLimited.channel).toBe('failed');
    expect(rateLimited.message).toMatch(/15m/);
  });
});

describe("Cloudflare Worker Shard Routing, Edge Cache, R2 & Container Async Jobs", () => {
  const workerPath = ['..', 'workers', 'clip-renderer', 'src', 'index'].join('/');
  const workerMod = require(workerPath) as {
    selectShardIndex: (replayId?: string | null) => number;
    selectShardName: (replayId?: string | null) => string;
    parseDirectorJobRoute: (
      jobId: string,
    ) =>
      | { target: 'mac' }
      | { target: 'edge'; cacheKey: string }
      | { target: 'shard'; shardIndex: number; shardName: string }
      | null;
    checkDirectorEdgeRateLimit: (
      ip: string,
      now?: number,
      maxPerWindow?: number,
      windowMs?: number,
    ) => { allowed: boolean; remaining: number; retryAfterSec: number };
    resetDirectorEdgeRateLimitForTest: () => void;
    default: {
      fetch: (request: Request, env: Record<string, unknown>, ctx: { waitUntil: (p: Promise<unknown>) => void }) => Promise<Response>;
    };
  };

  // Transform ESM `directorJobs.mjs` to CJS in-memory so Jest (without --experimental-vm-modules) executes the exact module
  const directorJobsPath = path.resolve(
    __dirname,
    '../workers/clip-renderer/container/directorJobs.mjs',
  );
  type DirectorJobsModule = {
    buildDirectorCacheKey: (p: {
      replayId?: string | null;
      contentHash?: string;
      durationSec: number;
      fps: number;
    }) => string;
    createDirectorJobManager: (opts?: Record<string, unknown>) => {
      createJob: (
        body: unknown,
        meta?: Record<string, unknown>,
      ) => { status: number; headers?: Record<string, string>; body: Record<string, unknown> };
      getJob: (jobId: string) => DirectorJobStatus | null;
      getJobVideo: (jobId: string) => {
        ok: boolean;
        status?: number;
        buffer?: Buffer;
        headers?: Record<string, string>;
        error?: string;
      };
      waitForIdle: () => Promise<void>;
    };
    createSlidingWindowRateLimiter: (opts?: Record<string, unknown>) => {
      checkAndConsume: (ip: string) => { allowed: boolean; remaining: number; retryAfterSec: number };
    };
  };
  let directorJobsMod!: DirectorJobsModule;

  beforeAll(() => {
    const babel = require('@babel/core') as {
      transformSync: (
        code: string,
        opts: Record<string, unknown>,
      ) => { code?: string } | null;
    };
    const raw = fs
      .readFileSync(directorJobsPath, 'utf8')
      .replace(/import\.meta\.url/g, JSON.stringify(pathToFileURL(directorJobsPath).href));
    const compiled = babel.transformSync(raw, {
      filename: directorJobsPath,
      babelrc: false,
      configFile: false,
      plugins: ['@babel/plugin-transform-modules-commonjs'],
    });
    const mod = { exports: {} as DirectorJobsModule };
    const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', compiled?.code || '');
    fn(require, mod, mod.exports, directorJobsPath, path.dirname(directorJobsPath));
    directorJobsMod = mod.exports;
  });

  beforeEach(() => {
    workerMod.resetDirectorEdgeRateLimitForTest();
  });

  it('encodes and decodes shard-pinned, Mac tunnel, and Edge cache jobIds deterministically', () => {
    const idx = workerMod.selectShardIndex('RBY6N8K');
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(4);
    expect(workerMod.selectShardName('RBY6N8K')).toBe(`clip-shard-${idx}`);

    expect(workerMod.parseDirectorJobRoute('s2-abcdef123456')).toEqual({
      target: 'shard',
      shardIndex: 2,
      shardName: 'clip-shard-2',
    });
    expect(workerMod.parseDirectorJobRoute('mac-99887766')).toEqual({ target: 'mac' });
    expect(
      workerMod.parseDirectorJobRoute('edge-director-v1-RBY6N8K-60s-1080x1920-30fps.mp4'),
    ).toEqual({
      target: 'edge',
      cacheKey: 'director-v1-RBY6N8K-60s-1080x1920-30fps.mp4',
    });
    expect(workerMod.parseDirectorJobRoute('edge-../escape')).toBeNull();
    expect(workerMod.parseDirectorJobRoute('unknown-123')).toBeNull();
  });

  it('enforces per-IP sliding-window rate limit (5 uncached/hr) with Retry-After and window expiry', () => {
    let now = 1_000_000;
    const limiter = directorJobsMod.createSlidingWindowRateLimiter({
      maxPerWindow: DIRECTOR_RATE_LIMIT.maxUncachedPerWindow,
      windowMs: DIRECTOR_RATE_LIMIT.windowMs,
      nowFn: () => now,
    });

    for (let i = 0; i < 5; i++) {
      const r = limiter.checkAndConsume('203.0.113.10');
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(4 - i);
      now += 10_000;
    }

    const blocked = limiter.checkAndConsume('203.0.113.10');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(3500);

    // Different IP is unaffected
    expect(limiter.checkAndConsume('203.0.113.11').allowed).toBe(true);

    // Advance past 1 hour window from first request -> slot frees up
    now = 1_000_000 + DIRECTOR_RATE_LIMIT.windowMs + 1000;
    expect(limiter.checkAndConsume('203.0.113.10').allowed).toBe(true);
  });

  it('runs async container jobs, caches MP4 to disk/memory, exempts cache hits from rate limit, and sets headers', async () => {
    const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-dir-test-'));
    let pipelineRuns = 0;

    try {
      const mgr = directorJobsMod.createDirectorJobManager({
        mode: 'cloudflare',
        cacheDir: tmpCache,
        runPipeline: async ({ outPath, onProgress }: { outPath: string; onProgress: (e: unknown) => void }) => {
          pipelineRuns += 1;
          onProgress({ status: 'scripting', progress: 0.25, stageLabel: 'Writing breakdown…' });
          onProgress({ status: 'rendering', progress: 0.75, stageLabel: 'Rendering 75%…' });
          fs.writeFileSync(outPath, Buffer.from(makeFakeMp4Bytes('ftyp')));
          return { actualDurationMs: 60_500, renderMs: 420 };
        },
      });

      // Parity check on cache key builder
      expect(
        directorJobsMod.buildDirectorCacheKey({ replayId: 'RBY6N8K', durationSec: 60, fps: 30 }),
      ).toBe(buildDirectorCacheKey({ replayId: 'RBY6N8K', durationSec: 60, fps: 30 }));

      // First request -> 202 Accepted, shard-prefixed jobId, default 30fps on cloudflare
      const created = mgr.createJob(SAMPLE_REQUEST, {
        clientIp: '198.51.100.7',
        shardPrefix: 's3',
      });
      expect(created.status).toBe(202);
      const createdJob = created.body.job as DirectorJobStatus;
      expect(createdJob.jobId.startsWith('s3-')).toBe(true);
      expect(createdJob.fps).toBe(30);
      expect(createdJob.cacheHit).toBe(false);

      await mgr.waitForIdle();
      expect(pipelineRuns).toBe(1);

      const done = mgr.getJob(createdJob.jobId);
      expect(done?.status).toBe('done');
      expect(done?.progress).toBe(1);

      const video = mgr.getJobVideo(createdJob.jobId);
      expect(video.ok).toBe(true);
      expect(video.headers?.['Content-Type']).toBe('video/mp4');
      expect(video.headers?.['Cache-Control']).toBe('public, max-age=86400');
      expect(video.headers?.['X-Director-Fps']).toBe('30');
      expect(video.headers?.['X-Director-Duration-Sec']).toBe('60');

      // Exhaust remaining 4 uncached quota slots with distinct replayIds
      for (let i = 0; i < 4; i++) {
        const res = mgr.createJob(
          { ...SAMPLE_REQUEST, replayId: `UNIQ00${i}` },
          { clientIp: '198.51.100.7', shardPrefix: 's1' },
        );
        expect(res.status).toBe(202);
      }
      await mgr.waitForIdle();

      // 6th uncached request returns 429 + Retry-After
      const throttled = mgr.createJob(
        { ...SAMPLE_REQUEST, replayId: 'OVERLIMIT' },
        { clientIp: '198.51.100.7', shardPrefix: 's1' },
      );
      expect(throttled.status).toBe(429);
      expect(Number(throttled.headers?.['Retry-After'])).toBeGreaterThan(0);

      // Repeat request for cached RBY6N8K STILL succeeds instantly as 200 cache HIT!
      const hit = mgr.createJob(SAMPLE_REQUEST, {
        clientIp: '198.51.100.7',
        shardPrefix: 's3',
      });
      expect(hit.status).toBe(200);
      expect((hit.body.job as DirectorJobStatus).cacheHit).toBe(true);
      expect((hit.body.job as DirectorJobStatus).status).toBe('done');
      expect(pipelineRuns).toBe(5);
    } finally {
      fs.rmSync(tmpCache, { recursive: true, force: true });
    }
  });

  it('routes Cloudflare Worker POST/poll/video to the exact shard and serves repeat requests from Edge Cache', async () => {
    const edgeStore = new Map<string, Response>();
    const prevCaches = (globalThis as Record<string, unknown>).caches;
    (globalThis as Record<string, unknown>).caches = {
      default: {
        match: async (req: Request) => {
          const hit = edgeStore.get(req.url);
          return hit ? hit.clone() : undefined;
        },
        put: async (req: Request, res: Response) => {
          edgeStore.set(req.url, res.clone());
        },
      },
    };

    const shardFetches: { shard: string; url: string; shardHeader: string | null }[] = [];
    const expectedShardIdx = workerMod.selectShardIndex('RBY6N8K');
    const expectedShardName = `clip-shard-${expectedShardIdx}`;
    const cacheKey = buildDirectorCacheKey({ replayId: 'RBY6N8K', durationSec: 60, fps: 30 });

    const mockEnv = {
      CLIP_RENDERER: {
        idFromName: (name: string) => name,
        get: (shard: string) => ({
          fetch: async (req: Request) => {
            shardFetches.push({
              shard,
              url: req.url,
              shardHeader: req.headers.get('X-Director-Shard'),
            });
            if (req.method === 'POST') {
              return Response.json(
                {
                  job: {
                    jobId: `s${expectedShardIdx}-abc123`,
                    status: 'queued',
                    progress: 0.02,
                    stageLabel: 'Queued…',
                    durationSec: 60,
                    fps: 30,
                    width: 1080,
                    height: 1920,
                    cacheKey,
                    createdAt: 1,
                    updatedAt: 1,
                  },
                  pollUrl: `/director/jobs/s${expectedShardIdx}-abc123`,
                  videoUrl: `/director/jobs/s${expectedShardIdx}-abc123/video`,
                },
                { status: 202 },
              );
            }
            if (req.url.endsWith('/video')) {
              return new Response(new Blob([makeFakeMp4Bytes()], { type: 'video/mp4' }), {
                status: 200,
                headers: {
                  'Content-Type': 'video/mp4',
                  'X-Director-Cache': 'MISS',
                  'X-Director-Cache-Key': cacheKey,
                  'X-Director-Duration-Sec': '60',
                  'X-Director-Fps': '30',
                },
              });
            }
            return Response.json({
              jobId: `s${expectedShardIdx}-abc123`,
              status: 'done',
              progress: 1,
              stageLabel: "Director's Cut ready!",
              durationSec: 60,
              fps: 30,
              width: 1080,
              height: 1920,
              cacheKey,
              createdAt: 1,
              updatedAt: 2,
            });
          },
        }),
      },
    };

    const waitTasks: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waitTasks.push(p) };

    try {
      // 1. POST creates job on deterministic shard with X-Director-Shard header
      const postRes = await workerMod.default.fetch(
        new Request('https://clip.example/director/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
          body: JSON.stringify(SAMPLE_REQUEST),
        }),
        mockEnv,
        ctx,
      );
      expect(postRes.status).toBe(202);
      expect(shardFetches[0]).toEqual({
        shard: expectedShardName,
        url: 'http://container/director/jobs',
        shardHeader: `s${expectedShardIdx}`,
      });

      // 2. GET poll routes straight to the exact shard encoded in jobId
      const pollRes = await workerMod.default.fetch(
        new Request(`https://clip.example/director/jobs/s${expectedShardIdx}-abc123`),
        mockEnv,
        ctx,
      );
      expect(pollRes.status).toBe(200);
      expect(shardFetches[1].shard).toBe(expectedShardName);

      // 3. GET video downloads from exact shard AND populates Edge Cache
      const vidRes = await workerMod.default.fetch(
        new Request(`https://clip.example/director/jobs/s${expectedShardIdx}-abc123/video`),
        mockEnv,
        ctx,
      );
      expect(vidRes.status).toBe(200);
      await Promise.all(waitTasks);
      expect(shardFetches).toHaveLength(3);

      // 4. Repeat POST for same replayId+duration+fps hits Edge Cache immediately (ZERO container calls!)
      const edgePostRes = await workerMod.default.fetch(
        new Request('https://clip.example/director/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.9' },
          body: JSON.stringify(SAMPLE_REQUEST),
        }),
        mockEnv,
        ctx,
      );
      expect(edgePostRes.status).toBe(200);
      expect(edgePostRes.headers.get('X-Director-Cache')).toBe('EDGE-HIT');
      const edgeJson = (await edgePostRes.json()) as { job: DirectorJobStatus; videoUrl: string };
      expect(edgeJson.job.cacheHit).toBe(true);
      expect(edgeJson.job.jobId.startsWith('edge-')).toBe(true);
      expect(shardFetches).toHaveLength(3); // container untouched!

      // 5. Fetching edge video serves directly from Edge Cache with X-Director-Cache: EDGE-HIT
      const edgeVidRes = await workerMod.default.fetch(
        new Request(`https://clip.example${edgeJson.videoUrl}`),
        mockEnv,
        ctx,
      );
      expect(edgeVidRes.status).toBe(200);
      expect(edgeVidRes.headers.get('X-Director-Cache')).toBe('EDGE-HIT');
      expect(shardFetches).toHaveLength(3);
    } finally {
      (globalThis as Record<string, unknown>).caches = prevCaches;
    }
  });

  it('serves R2 hits without waking containers, enforces Worker 429 rate limits, and honors mac/cloud FPS defaults', async () => {
    const edgeStore = new Map<string, Response>();
    const prevCaches = (globalThis as Record<string, unknown>).caches;
    (globalThis as Record<string, unknown>).caches = {
      default: {
        match: async (req: Request) => {
          const hit = edgeStore.get(req.url);
          return hit ? hit.clone() : undefined;
        },
        put: async (req: Request, res: Response) => {
          edgeStore.set(req.url, res.clone());
        },
      },
    };

    const r2Key = buildDirectorCacheKey({ replayId: 'R2HIT99', durationSec: 30, fps: 30 });
    const mp4Bytes = makeFakeMp4Bytes('ftyp');
    const r2Objects = new Map<string, Uint8Array<ArrayBuffer>>([[r2Key, mp4Bytes]]);
    let containerCalls = 0;

    const mockEnv = {
      DIRECTOR_BUCKET: {
        head: async (key: string) => (r2Objects.has(key) ? { size: r2Objects.get(key)!.byteLength } : null),
        get: async (key: string) => {
          const buf = r2Objects.get(key);
          if (!buf) return null;
          return {
            body: new Blob([buf]).stream(),
            size: buf.byteLength,
            httpMetadata: { contentType: 'video/mp4' },
            customMetadata: { durationSec: '30', fps: '30' },
          };
        },
        put: async () => {},
      },
      CLIP_RENDERER: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async () => {
            containerCalls += 1;
            return Response.json(
              {
                job: {
                  jobId: 's0-fresh',
                  status: 'queued',
                  progress: 0.02,
                  stageLabel: 'Queued…',
                  durationSec: 60,
                  fps: 30,
                  width: 1080,
                  height: 1920,
                  cacheKey: 'fresh',
                  createdAt: 1,
                  updatedAt: 1,
                },
                pollUrl: '/director/jobs/s0-fresh',
                videoUrl: '/director/jobs/s0-fresh/video',
              },
              { status: 202 },
            );
          },
        }),
      },
    };

    const waitTasks: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waitTasks.push(p) };

    try {
      // 1. R2 HIT returns instant 200 job without touching container
      const r2Post = await workerMod.default.fetch(
        new Request('https://clip.example/director/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1' },
          body: JSON.stringify({ ...SAMPLE_REQUEST, replayId: 'R2HIT99', durationSec: 30 }),
        }),
        mockEnv,
        ctx,
      );
      expect(r2Post.status).toBe(200);
      expect(r2Post.headers.get('X-Director-Cache')).toBe('R2-HIT');
      const r2Json = (await r2Post.json()) as { job: DirectorJobStatus; videoUrl: string };
      expect(r2Json.job.cacheHit).toBe(true);
      expect(containerCalls).toBe(0);

      // 2. Downloading R2 job video returns R2-HIT and backfills Edge Cache
      const r2Vid = await workerMod.default.fetch(
        new Request(`https://clip.example${r2Json.videoUrl}`),
        mockEnv,
        ctx,
      );
      expect(r2Vid.status).toBe(200);
      expect(r2Vid.headers.get('X-Director-Cache')).toBe('R2-HIT');
      await Promise.all(waitTasks);
      expect(edgeStore.size).toBe(1);

      // 3. Worker edge rate limit allows 5 uncached requests from same IP, then returns 429 + Retry-After
      for (let i = 0; i < 5; i++) {
        const okRes = await workerMod.default.fetch(
          new Request('https://clip.example/director/jobs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.2' },
            body: JSON.stringify({ ...SAMPLE_REQUEST, replayId: `MISS00${i}` }),
          }),
          mockEnv,
          ctx,
        );
        expect(okRes.status).toBe(202);
      }
      const blockedRes = await workerMod.default.fetch(
        new Request('https://clip.example/director/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.2' },
          body: JSON.stringify({ ...SAMPLE_REQUEST, replayId: 'MISS999' }),
        }),
        mockEnv,
        ctx,
      );
      expect(blockedRes.status).toBe(429);
      expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThan(0);

      // 4. Local Mac mode defaults to 60 FPS; cloudflare mode defaults to 30 FPS but honors ?fps=60 override
      const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-dir-fps-'));
      try {
        const noopPipeline = async ({ outPath }: { outPath: string }) => {
          fs.writeFileSync(outPath, Buffer.from(mp4Bytes));
          return { actualDurationMs: 30_000, renderMs: 50 };
        };
        const macMgr = directorJobsMod.createDirectorJobManager({
          mode: 'mac',
          cacheDir: tmpCache,
          runPipeline: noopPipeline,
        });
        const macCreated = macMgr.createJob({ ...SAMPLE_REQUEST, replayId: 'MACFPS1', durationSec: 30 });
        expect((macCreated.body.job as DirectorJobStatus).fps).toBe(60);
        expect((macCreated.body.job as DirectorJobStatus).jobId.startsWith('mac-')).toBe(true);
        await macMgr.waitForIdle();

        const cfMgr = directorJobsMod.createDirectorJobManager({
          mode: 'cloudflare',
          cacheDir: tmpCache,
          runPipeline: noopPipeline,
        });
        const cfOverride = cfMgr.createJob(
          { ...SAMPLE_REQUEST, replayId: 'CFFPS60', durationSec: 30 },
          { queryFps: '60', shardPrefix: 's2' },
        );
        expect((cfOverride.body.job as DirectorJobStatus).fps).toBe(60);
        expect((cfOverride.body.job as DirectorJobStatus).jobId.startsWith('s2-')).toBe(true);
        await cfMgr.waitForIdle();
      } finally {
        fs.rmSync(tmpCache, { recursive: true, force: true });
      }
    } finally {
      (globalThis as Record<string, unknown>).caches = prevCaches;
    }
  });
});
