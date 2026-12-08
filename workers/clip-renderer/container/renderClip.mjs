/**
 * Shared Dimension Solver & Deterministic 60.000 FPS Headless Chromium + ffmpeg
 * Clip Renderer (`renderClip.mjs`).
 *
 * Runs identically in BOTH environments:
 *  - Locally on Nathan's Mac (`npm run clip-renderer:mac`)
 *  - Inside a Cloudflare Container (`workers/clip-renderer/Dockerfile`)
 *
 * Architecture guarantees:
 *  - Mounts the REAL full-bleed `1.0×` `/clip-render` route (which mounts the
 *    actual `AdventureRun` component verbatim — zero replica, zero scale drift).
 *  - Drives time deterministically via `page.clock` in exact `1000/fps` ms steps
 *    so the output MP4 is mathematically locked at **60.000 FPS** with zero
 *    dropped frames or freezes, even on chaotic 18-card World 5 boss fights.
 *  - Pipes CDP frames directly into `ffmpeg` stdin (`image2pipe`) with zero
 *    per-frame PNG disk overhead.
 *  - Renders bit-exact stereo 48 kHz game audio via `OfflineAudioContext` and
 *    muxes crisp 192 kbps AAC with `-movflags +faststart`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const EPOCH = Date.UTC(2026, 0, 15, 20, 0, 0);
const DEFAULT_APP_BASE_URL = process.env.CLIP_APP_BASE_URL || 'https://trioevo.com';
const VERTICAL_CSS_W = 450;
const VERTICAL_CSS_H = 800;
const VERTICAL_DPR = 1.6;
const VERTICAL_OUT_W = 720;
const VERTICAL_OUT_H = 1280;
const DEFAULT_FPS = 60;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const toEven = (n) => Math.max(2, Math.round(n / 2) * 2);

/** Mirror of `resolveClipViewport` in `src/social/clipRenderProtocol.ts`. */
export function resolveClipViewport(input = {}) {
  const format = input.format === 'match' ? 'match' : 'vertical';
  const fps = Math.round(clamp(Number(input.fps) || DEFAULT_FPS, 24, 60));

  if (format === 'vertical') {
    return {
      format: 'vertical',
      cssWidth: VERTICAL_CSS_W,
      cssHeight: VERTICAL_CSS_H,
      dpr: VERTICAL_DPR,
      outputWidth: VERTICAL_OUT_W,
      outputHeight: VERTICAL_OUT_H,
      fps,
    };
  }

  const rawW = Number(input.viewportWidth);
  const rawH = Number(input.viewportHeight);
  if (!Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW < 200 || rawH < 200) {
    return {
      format: 'vertical',
      cssWidth: VERTICAL_CSS_W,
      cssHeight: VERTICAL_CSS_H,
      dpr: VERTICAL_DPR,
      outputWidth: VERTICAL_OUT_W,
      outputHeight: VERTICAL_OUT_H,
      fps,
    };
  }

  const maxCss = 1280;
  const minCss = 320;
  let cssW = Math.round(rawW);
  let cssH = Math.round(rawH);
  if (Math.max(cssW, cssH) > maxCss) {
    const scale = maxCss / Math.max(cssW, cssH);
    cssW = Math.round(cssW * scale);
    cssH = Math.round(cssH * scale);
  }
  cssW = clamp(cssW, minCss, maxCss);
  cssH = clamp(cssH, minCss, maxCss);

  const maxOut = 1280;
  const longestCss = Math.max(cssW, cssH);
  const dpr = longestCss <= 640 ? 2 : longestCss <= 900 ? 1.5 : 1;
  const rawOutW = cssW * dpr;
  const rawOutH = cssH * dpr;
  const outScale = Math.max(rawOutW, rawOutH) > maxOut ? maxOut / Math.max(rawOutW, rawOutH) : 1;

  return {
    format: 'match',
    cssWidth: cssW,
    cssHeight: cssH,
    dpr,
    outputWidth: toEven(rawOutW * outScale),
    outputHeight: toEven(rawOutH * outScale),
    fps,
  };
}

/** Validate `appBaseUrl` strictly to prevent SSRF in cloud deployments while allowing localhost on Mac/dev. */
export function resolveAllowedAppBaseUrl(requestedUrl) {
  const allowLocal = process.env.CLIP_ALLOW_LOCAL_APP === 'true' || process.env.CLIP_RENDER_MODE === 'mac';
  if (!requestedUrl || typeof requestedUrl !== 'string') {
    return DEFAULT_APP_BASE_URL.replace(/\/+$/, '');
  }
  try {
    const parsed = new URL(requestedUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_APP_BASE_URL.replace(/\/+$/, '');
    }
    const isLocalHost =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';
    const isOfficialProd =
      parsed.hostname === 'trioevo.com' ||
      parsed.hostname === 'www.trioevo.com' ||
      (parsed.hostname === 'nathanbwaters.github.io' && parsed.pathname.startsWith('/nshapes'));
    if (isOfficialProd || (allowLocal && isLocalHost)) {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    }
  } catch {
    // ignore malformed URL
  }
  return DEFAULT_APP_BASE_URL.replace(/\/+$/, '');
}

/** Load Playwright from container `node_modules` OR the monorepo root `node_modules` (Mac local run). */
async function loadPlaywrightChromium() {
  try {
    const mod = await import('playwright');
    if (mod?.chromium) return mod.chromium;
  } catch {
    // Fall back to resolving from monorepo root
  }
  const req = createRequire(import.meta.url);
  for (const candidate of [
    'playwright',
    '@playwright/test',
    path.resolve(process.cwd(), 'node_modules/playwright'),
    path.resolve(process.cwd(), 'node_modules/@playwright/test'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../node_modules/playwright'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../node_modules/@playwright/test'),
  ]) {
    try {
      const mod = req(candidate);
      if (mod?.chromium) return mod.chromium;
    } catch {
      // try next
    }
  }
  throw new Error('Playwright Chromium module not found. Run `npm install` at repo root or container.');
}

let warmBrowserPromise = null;

async function getWarmBrowser() {
  if (warmBrowserPromise) {
    try {
      const existing = await warmBrowserPromise;
      if (existing.isConnected()) return existing;
    } catch {
      // recreate below
    }
    warmBrowserPromise = null;
  }

  warmBrowserPromise = (async () => {
    const chromium = await loadPlaywrightChromium();
    const isLinux = process.platform === 'linux';
    const args = [
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--autoplay-policy=no-user-gesture-required',
    ];
    if (isLinux) {
      args.push('--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage');
    }
    return await chromium.launch({ headless: true, args });
  })();

  return await warmBrowserPromise;
}

export async function closeWarmBrowser() {
  if (!warmBrowserPromise) return;
  try {
    const b = await warmBrowserPromise;
    await b.close();
  } catch {
    // ignore
  }
  warmBrowserPromise = null;
}

/**
 * Pre-clock init script: runs BEFORE `page.clock.install()` so it captures the
 * real browser `requestAnimationFrame` and `setTimeout` handles for safe image
 * decode timeouts and transition settles.
 */
function installPreClockHooks(jobPayload) {
  window.__NSHAPES_CLIP_JOB__ = jobPayload;
  window.__NSHAPES_CLIP_CONTROLLED__ = true;

  // Seeded Math.random for deterministic ambient blinks/confetti
  let s = 424242 >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  window.__clipNativeRaf = window.requestAnimationFrame.bind(window);
  window.__clipNativeSetTimeout = window.setTimeout.bind(window);
}

/**
 * Post-clock init script: runs AFTER `page.clock.install()`.
 *
 * Batches ALL `requestAnimationFrame` callbacks (Reanimated worklets, Canvas2D,
 * BattleDamageStory, rig idle loops) onto ONE single exact `1000/fps` ms fake
 * timer per frame — matching real browser frame batching AND avoiding Playwright's
 * per-timer async yield overhead (an ~8–10× speedup with exact 60.000 Hz cadence).
 */
function installPostClockHooks(frameStepMs) {
  const clockSetTimeout = window.setTimeout.bind(window);
  const clockClearTimeout = window.clearTimeout.bind(window);
  const nativeRaf = window.__clipNativeRaf || window.requestAnimationFrame.bind(window);
  const nativeSetTimeout = window.__clipNativeSetTimeout || clockSetTimeout;

  let nextRafId = 1;
  let rafQueue = new Map();
  let rafTimer = null;

  const flushRafBatch = () => {
    rafTimer = null;
    const batch = rafQueue;
    rafQueue = new Map();
    const ts = performance.now();
    for (const cb of batch.values()) {
      try {
        cb(ts);
      } catch (err) {
        console.error('[clip-render rAF error]', err);
      }
    }
  };

  window.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    if (rafTimer === null) {
      rafTimer = clockSetTimeout(flushRafBatch, frameStepMs);
    }
    return id;
  };

  window.cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
    if (rafQueue.size === 0 && rafTimer !== null) {
      clockClearTimeout(rafTimer);
      rafTimer = null;
    }
  };

  const animStarts = new WeakMap();

  const turns = (n) =>
    new Promise((resolve) => {
      let hops = n;
      const hop = () => {
        if (--hops <= 0) return resolve(true);
        const ch = new MessageChannel();
        ch.port1.onmessage = hop;
        ch.port2.postMessage(0);
      };
      hop();
    });

  const realFrame = () => new Promise((resolve) => nativeRaf(() => resolve(true)));

  window.__clipStep = async (virtualNow, stepMs, deepSettle) => {
    window.__nshapesClipControl?.syncVirtualTimeMs(virtualNow);

    for (const a of document.getAnimations()) {
      let info = animStarts.get(a);
      if (!info) {
        info = { t0: virtualNow - stepMs };
        animStarts.set(a, info);
        try {
          a.pause();
        } catch {
          // ignore finished
        }
      }
      const local = Math.max(0, virtualNow - info.t0);
      try {
        const end = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().endTime : Infinity;
        if (Number.isFinite(end) && local >= end) a.finish();
        else a.currentTime = local;
      } catch {
        // ignore unmovable animation
      }
    }

    const smilNodes = document.querySelectorAll('svg animate, svg animateTransform, svg animateMotion');
    if (smilNodes.length > 0) {
      const seenSvgs = new Set();
      for (const node of smilNodes) {
        const svg = node.ownerSVGElement;
        if (!svg || seenSvgs.has(svg)) continue;
        seenSvgs.add(svg);
        try {
          svg.pauseAnimations();
          svg.setCurrentTime(virtualNow / 1000);
        } catch {
          // ignore
        }
      }
    }

    if (deepSettle) {
      await turns(8);
      await realFrame();
      await turns(6);
      await realFrame();
    } else {
      await turns(2);
    }
    return true;
  };

  window.__clipWaitImages = async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(
      imgs.map(async (img) => {
        if (img.complete && img.naturalWidth > 0) return;
        try {
          if (typeof img.decode === 'function') {
            await Promise.race([img.decode(), new Promise((r) => nativeSetTimeout(r, 1500))]);
          }
        } catch {
          // ignore broken image
        }
      }),
    );
    return imgs.length;
  };
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-600)}`));
    });
  });
}

// Single-flight queue per container/Mac instance so Chromium + ffmpeg never OOM under burst load
let renderQueue = Promise.resolve();

export function enqueueClipRender(job) {
  const next = renderQueue.then(
    () => renderClipJob(job),
    () => renderClipJob(job),
  );
  renderQueue = next.then(
    () => {},
    () => {},
  );
  return next;
}

/**
 * Render one deterministic 60.000 FPS MP4 clip from a `ClipRenderRequest`.
 */
export async function renderClipJob(job) {
  const startedAt = Date.now();
  if (!job?.replayBundle?.recordingJson || !job?.replayBundle?.saveSnapshotJson) {
    throw new Error('Missing replayBundle.recordingJson or replayBundle.saveSnapshotJson.');
  }

  const vp = resolveClipViewport({
    format: job.format,
    viewportWidth: job.viewportWidth,
    viewportHeight: job.viewportHeight,
    fps: job.fps,
  });
  const appBaseUrl = resolveAllowedAppBaseUrl(job.appBaseUrl);
  const renderUrl = `${appBaseUrl}/clip-render`;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-clip-'));
  const rawVideoPath = path.join(tmpDir, 'video.mp4');
  const wavPath = path.join(tmpDir, 'audio.wav');
  const finalVideoPath = path.join(tmpDir, 'final.mp4');

  const browser = await getWarmBrowser();
  const context = await browser.newContext({
    viewport: { width: vp.cssWidth, height: vp.cssHeight },
    deviceScaleFactor: vp.dpr,
    reducedMotion: 'no-preference',
  });

  try {
    const page = await context.newPage();

    // Never send telemetry/analytics from headless clip renders
    await page.route('**/*posthog*', (route) => route.abort());
    await page.route('**/*sentry*', (route) => route.abort());

    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err?.message || String(err)));
    let inflight = 0;
    let netAt = Date.now();
    page.on('request', () => {
      inflight++;
      netAt = Date.now();
    });
    const onNetDone = () => {
      inflight = Math.max(0, inflight - 1);
      netAt = Date.now();
    };
    page.on('requestfinished', onNetDone);
    page.on('requestfailed', onNetDone);

    const stepMs = 1000 / vp.fps;
    await page.addInitScript(installPreClockHooks, job);
    await page.clock.install({ time: EPOCH });
    await page.clock.pauseAt(EPOCH + 1000);
    await page.addInitScript(installPostClockHooks, stepMs);

    await page.goto(renderUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });

    // Wait for bundle download & React mount without racing virtual timers while network is busy
    let ready = false;
    let bootError = null;
    const bootDeadline = Date.now() + 60_000;
    while (Date.now() < bootDeadline) {
      const status = await page
        .evaluate(() => {
          const api = window.__nshapesClipControl;
          if (!api) return { ready: false, error: null };
          return { ready: api.isReady(), error: api.getError() };
        })
        .catch(() => ({ ready: false, error: null }));
      if (status.error) {
        bootError = status.error;
        break;
      }
      if (status.ready) {
        ready = true;
        break;
      }
      if (inflight > 0 && Date.now() - netAt < 3000) {
        await new Promise((r) => setTimeout(r, 40));
        continue;
      }
      await page.clock.runFor(stepMs);
      await new Promise((r) => setTimeout(r, 15));
    }

    if (bootError) {
      throw new Error(`Clip route reported error: ${bootError}`);
    }
    if (!ready) {
      const extra = pageErrors.length > 0 ? ` (pageerror: ${pageErrors[0]})` : '';
      throw new Error(`Timed out waiting for ${renderUrl} to hydrate replay${extra}.`);
    }

    const timeline = await page.evaluate(() => window.__nshapesClipControl?.getTimeline());
    if (!timeline || !Number.isFinite(timeline.totalDurationMs) || timeline.totalDurationMs <= 0) {
      throw new Error('Clip timeline was empty.');
    }

    const totalDurationMs = Math.min(38_000, Math.max(2_000, Math.round(timeline.totalDurationMs)));
    const totalFrames = Math.ceil((totalDurationMs / 1000) * vp.fps);

    // Precompute exact transition timestamps so clip/act switches get an extra image/anchor settle pass
    const transitionFrames = new Set([0]);
    for (const c of timeline.clips || []) {
      transitionFrames.add(Math.round((c.startMs / 1000) * vp.fps));
    }
    transitionFrames.add(Math.round((timeline.act2StartMs / 1000) * vp.fps));

    // Spawn ffmpeg streaming MJPEG frames directly from stdin → standard BT.709 yuv420p H.264 MP4
    const ffmpegArgs = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', String(vp.fps),
      '-i', 'pipe:0',
      '-vf', `scale=${vp.outputWidth}:${vp.outputHeight}:flags=lanczos:in_range=full:out_range=tv,format=yuv420p`,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '21',
      '-profile:v', 'high',
      '-level', '4.1',
      '-pix_fmt', 'yuv420p',
      '-color_range', 'tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-r', String(vp.fps),
      '-movflags', '+faststart',
      rawVideoPath,
    ];
    const ffmpegProc = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffmpegStderr = '';
    ffmpegProc.stderr.on('data', (d) => {
      ffmpegStderr += d.toString();
    });
    const ffmpegDone = new Promise((resolve, reject) => {
      ffmpegProc.on('error', reject);
      ffmpegProc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg video encode failed (${code}): ${ffmpegStderr.slice(-600)}`));
      });
    });

    const cdp = await context.newCDPSession(page);

    for (let f = 0; f < totalFrames; f++) {
      const tMs = f * stepMs;
      const isTransition = transitionFrames.has(f);

      if (f > 0) {
        await page.clock.runFor(stepMs);
      }
      await page.evaluate(([now, step, deep]) => window.__clipStep(now, step, deep), [tMs, stepMs, isTransition]);
      if (isTransition) {
        await page.evaluate(() => window.__clipWaitImages());
        await page.evaluate(([now, step]) => window.__clipStep(now, step, true), [tMs, stepMs]);
      }

      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 94,
        fromSurface: true,
      });
      const frameBuf = Buffer.from(shot.data, 'base64');
      if (!ffmpegProc.stdin.write(frameBuf)) {
        await new Promise((resolve) => ffmpegProc.stdin.once('drain', resolve));
      }
    }

    ffmpegProc.stdin.end();
    await ffmpegDone;

    // Render mastered stereo 48 kHz OfflineAudioContext track and mux cleanly into final MP4
    const wavBase64 = await page.evaluate(() => window.__nshapesClipControl?.renderAudioWavBase64());
    let hasAudio = false;
    if (typeof wavBase64 === 'string' && wavBase64.length > 64) {
      fs.writeFileSync(wavPath, Buffer.from(wavBase64, 'base64'));
      await runFfmpeg([
        '-y',
        '-i', rawVideoPath,
        '-i', wavPath,
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ar', '48000',
        '-ac', '2',
        '-shortest',
        '-movflags', '+faststart',
        finalVideoPath,
      ]);
      hasAudio = true;
    } else {
      fs.copyFileSync(rawVideoPath, finalVideoPath);
    }

    const mp4Buffer = fs.readFileSync(finalVideoPath);
    const renderMs = Date.now() - startedAt;

    return {
      buffer: mp4Buffer,
      width: vp.outputWidth,
      height: vp.outputHeight,
      fps: vp.fps,
      format: vp.format,
      durationMs: totalDurationMs,
      frames: totalFrames,
      hasAudio,
      renderMs,
    };
  } finally {
    await context.close().catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
