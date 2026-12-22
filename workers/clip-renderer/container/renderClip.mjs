import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const EPOCH = Date.UTC(2026, 0, 15, 20, 0, 0);
const DEFAULT_APP_BASE_URL = process.env.CLIP_APP_BASE_URL || 'https://trioevo.com';
const VERTICAL_VP = { format: 'vertical', cssWidth: 450, cssHeight: 800, dpr: 1.6, outputWidth: 720, outputHeight: 1280 };
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const toEven = (n) => Math.max(2, Math.round(n / 2) * 2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function resolveClipViewport(input = {}) {
  const fps = Math.round(clamp(Number(input.fps) || 60, 24, 60));
  const [rawW, rawH] = [Number(input.viewportWidth), Number(input.viewportHeight)];
  if (input.format !== 'match' || !Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW < 200 || rawH < 200) return { ...VERTICAL_VP, fps };
  const [rW, rH] = [Math.round(rawW), Math.round(rawH)];
  const sc = Math.max(rW, rH) > 1280 ? 1280 / Math.max(rW, rH) : 1;
  const [cssW, cssH] = [clamp(Math.round(rW * sc), 320, 1280), clamp(Math.round(rH * sc), 320, 1280)];
  const dpr = Math.max(cssW, cssH) <= 640 ? 2 : Math.max(cssW, cssH) <= 900 ? 1.5 : 1;
  const outScale = Math.max(cssW * dpr, cssH * dpr) > 1280 ? 1280 / Math.max(cssW * dpr, cssH * dpr) : 1;
  return { format: 'match', cssWidth: cssW, cssHeight: cssH, dpr, outputWidth: toEven(cssW * dpr * outScale), outputHeight: toEven(cssH * dpr * outScale), fps };
}

export function resolveAllowedAppBaseUrl(requestedUrl) {
  const fallback = DEFAULT_APP_BASE_URL.replace(/\/+$/, '');
  const allowLocal = process.env.CLIP_ALLOW_LOCAL_APP === 'true' || process.env.CLIP_RENDER_MODE === 'mac';
  if (!requestedUrl || typeof requestedUrl !== 'string') return fallback;
  try {
    const { protocol, hostname, origin, pathname } = new URL(requestedUrl);
    const isProd = hostname === 'trioevo.com' || hostname === 'www.trioevo.com' || (hostname === 'nathanbwaters.github.io' && pathname.startsWith('/trioevo'));
    if ((protocol === 'http:' || protocol === 'https:') && (isProd || (allowLocal && LOCAL_HOSTS.has(hostname)))) return `${origin}${pathname}`.replace(/\/+$/, '');
  } catch {}
  return fallback;
}

async function loadPlaywrightChromium() {
  try { const mod = await import('playwright'); if (mod?.chromium) return mod.chromium; } catch {}
  const req = createRequire(import.meta.url);
  for (const base of ['', path.resolve(process.cwd(), 'node_modules'), path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../node_modules')]) {
    for (const pkg of ['playwright', '@playwright/test']) {
      try { const mod = req(base ? path.join(base, pkg) : pkg); if (mod?.chromium) return mod.chromium; } catch {}
    }
  }
  throw new Error('Playwright Chromium module not found. Run `npm install` at repo root or container.');
}

let warmBrowserPromise = null;
async function getWarmBrowser() {
  if (warmBrowserPromise) {
    try { const b = await warmBrowserPromise; if (b.isConnected()) return b; } catch {}
    warmBrowserPromise = null;
  }
  warmBrowserPromise = loadPlaywrightChromium().then((chromium) => chromium.launch({
    headless: true,
    args: [
      '--mute-audio',
      '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required',
      ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] : []),
    ],
  }));
  return warmBrowserPromise;
}
export async function closeWarmBrowser() {
  if (!warmBrowserPromise) return;
  try { await (await warmBrowserPromise).close(); } catch {}
  warmBrowserPromise = null;
}

function installPreClockHooks(jobPayload) {
  window.__TRIOEVO_CLIP_JOB__ = jobPayload;
  window.__TRIOEVO_CLIP_CONTROLLED__ = true;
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

function installPostClockHooks(frameStepMs) {
  const clockSet = window.setTimeout.bind(window), clockClear = window.clearTimeout.bind(window);
  const nativeRaf = window.__clipNativeRaf || window.requestAnimationFrame.bind(window);
  const nativeSetTimeout = window.__clipNativeSetTimeout || clockSet;
  let nextRafId = 1, rafQueue = new Map(), rafTimer = null;

  const flushRafBatch = () => {
    rafTimer = null;
    const batch = rafQueue, ts = performance.now();
    rafQueue = new Map();
    for (const cb of batch.values()) { try { cb(ts); } catch (err) { console.error('[clip-render rAF error]', err); } }
  };
  window.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    if (rafTimer === null) rafTimer = clockSet(flushRafBatch, frameStepMs);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
    if (!rafQueue.size && rafTimer !== null) { clockClear(rafTimer); rafTimer = null; }
  };

  const animStarts = new WeakMap();
  const realFrame = () => new Promise((r) => nativeRaf(() => r(true)));
  const turns = async (n) => {
    for (let i = 1; i < n; i++) await new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(true); ch.port2.postMessage(0); });
  };

  window.__clipStep = async (virtualNow, stepMs, deepSettle) => {
    window.__trioevoClipControl?.syncVirtualTimeMs(virtualNow);
    for (const a of document.getAnimations()) {
      let info = animStarts.get(a);
      if (!info) { info = { t0: virtualNow - stepMs }; animStarts.set(a, info); try { a.pause(); } catch {} }
      const local = Math.max(0, virtualNow - info.t0);
      try {
        const end = a.effect?.getComputedTiming ? a.effect.getComputedTiming().endTime : Infinity;
        if (Number.isFinite(end) && local >= end) a.finish(); else a.currentTime = local;
      } catch {}
    }
    const seenSvgs = new Set();
    for (const node of document.querySelectorAll('svg animate, svg animateTransform, svg animateMotion')) {
      const svg = node.ownerSVGElement;
      if (!svg || seenSvgs.has(svg)) continue;
      seenSvgs.add(svg);
      try { svg.pauseAnimations(); svg.setCurrentTime(virtualNow / 1000); } catch {}
    }
    if (deepSettle) { await turns(8); await realFrame(); await turns(6); await realFrame(); } else await turns(2);
    return true;
  };

  window.__clipWaitImages = async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(imgs.map(async (img) => {
      if (img.complete && img.naturalWidth > 0) return;
      try { if (typeof img.decode === 'function') await Promise.race([img.decode(), new Promise((r) => nativeSetTimeout(r, 1500))]); } catch {}
    }));
    return imgs.length;
  };
}

const DEFAULT_CLIP_RENDER_TIMEOUT_MS = Math.max(
  15_000,
  Number(process.env.CLIP_RENDER_TIMEOUT_MS) || 180_000,
);

function killProcSafe(proc) {
  if (!proc) return;
  try { proc.stdin?.destroy?.(); } catch {}
  try {
    if (!proc.killed && proc.exitCode === null) proc.kill('SIGKILL');
  } catch {}
}

function spawnFfmpeg(args, stdinMode, errPrefix) {
  const proc = spawn('ffmpeg', args, { stdio: [stdinMode, 'ignore', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', (d) => { stderr += d.toString(); });
  if (proc.stdin) proc.stdin.on('error', () => {});
  const done = new Promise((resolve, reject) => {
    proc.on('error', reject);
    proc.on('close', (code, signal) => code === 0
      ? resolve()
      : reject(new Error(`${errPrefix} (${code ?? signal ?? 'unknown'}): ${stderr.slice(-600)}`)));
  });
  return { proc, done };
}

let renderQueue = Promise.resolve();
export function enqueueClipRender(job) {
  const next = renderQueue.then(() => renderClipJob(job), () => renderClipJob(job));
  renderQueue = next.then(() => {}, () => {});
  return next;
}

export async function renderClipJob(job) {
  const startedAt = Date.now();
  if (!job?.replayBundle?.recordingJson || !job?.replayBundle?.saveSnapshotJson) throw new Error('Missing replayBundle.recordingJson or replayBundle.saveSnapshotJson.');
  const timeoutMs = Math.max(5_000, Math.min(300_000, Number(job.timeoutMs) || DEFAULT_CLIP_RENDER_TIMEOUT_MS));
  const deadline = startedAt + timeoutMs;
  const checkDeadline = () => {
    if (Date.now() > deadline) throw new Error(`Clip render timed out after ${Math.round(timeoutMs / 1000)}s.`);
  };
  const vp = resolveClipViewport(job), renderUrl = `${resolveAllowedAppBaseUrl(job.appBaseUrl)}/clip-render`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-clip-'));
  const [rawVideoPath, wavPath, finalVideoPath] = ['video.mp4', 'audio.wav', 'final.mp4'].map((f) => path.join(tmpDir, f));
  const context = await (await getWarmBrowser()).newContext({
    viewport: { width: vp.cssWidth, height: vp.cssHeight }, deviceScaleFactor: vp.dpr, reducedMotion: 'no-preference',
  });
  let activeFfmpeg = null;
  let timedOut = false;
  const hardTimer = setTimeout(() => {
    timedOut = true;
    killProcSafe(activeFfmpeg);
    context.close().catch(() => {});
  }, timeoutMs);
  hardTimer.unref?.();

  try {
    const page = await context.newPage();
    await page.route(/posthog|sentry/i, (r) => r.abort());
    const pageErrors = [];
    let inflight = 0, netAt = Date.now();
    const onNetDone = () => { inflight = Math.max(0, inflight - 1); netAt = Date.now(); };
    page.on('pageerror', (err) => pageErrors.push(err?.message || String(err)));
    page.on('request', () => { inflight++; netAt = Date.now(); });
    page.on('requestfinished', onNetDone);
    page.on('requestfailed', onNetDone);

    const stepMs = 1000 / vp.fps;
    await page.addInitScript(installPreClockHooks, job);
    await page.clock.install({ time: EPOCH });
    await page.clock.pauseAt(EPOCH + 1000);
    await page.addInitScript(installPostClockHooks, stepMs);
    await page.goto(renderUrl, { waitUntil: 'domcontentloaded', timeout: Math.min(60_000, timeoutMs) });

    let ready = false, bootError = null;
    for (const bootDeadline = Math.min(deadline, Date.now() + 60_000); Date.now() < bootDeadline;) {
      checkDeadline();
      const status = await page.evaluate(() => { const api = window.__trioevoClipControl; return api ? { ready: api.isReady(), error: api.getError() } : { ready: false, error: null }; }).catch(() => ({ ready: false, error: null }));
      if (status.error) { bootError = status.error; break; }
      if (status.ready) { ready = true; break; }
      if (inflight > 0 && Date.now() - netAt < 3000) { await sleep(40); continue; }
      await page.clock.runFor(stepMs);
      await sleep(15);
    }
    if (bootError) throw new Error(`Clip route reported error: ${bootError}`);
    if (!ready) throw new Error(`Timed out waiting for ${renderUrl} to hydrate replay${pageErrors.length ? ` (pageerror: ${pageErrors[0]})` : ''}.`);

    const timeline = await page.evaluate(() => window.__trioevoClipControl?.getTimeline());
    if (!timeline || !Number.isFinite(timeline.totalDurationMs) || timeline.totalDurationMs <= 0) throw new Error('Clip timeline was empty.');

    const totalDurationMs = Math.min(38_000, Math.max(2_000, Math.round(timeline.totalDurationMs)));
    const totalFrames = Math.ceil((totalDurationMs / 1000) * vp.fps);
    const transitionFrames = new Set([0, Math.round((timeline.act2StartMs / 1000) * vp.fps), ...(timeline.clips || []).map((c) => Math.round((c.startMs / 1000) * vp.fps))]);

    const { proc: ffmpegProc, done: ffmpegDone } = spawnFfmpeg([
      '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(vp.fps), '-i', 'pipe:0',
      '-vf', `scale=${vp.outputWidth}:${vp.outputHeight}:flags=lanczos:in_range=full:out_range=tv,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-profile:v', 'high', '-level', '4.1',
      '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-r', String(vp.fps), '-movflags', '+faststart', rawVideoPath,
    ], 'pipe', 'ffmpeg video encode failed');
    activeFfmpeg = ffmpegProc;

    const cdp = await context.newCDPSession(page);
    for (let f = 0; f < totalFrames; f++) {
      if (f % 15 === 0) checkDeadline();
      const tMs = f * stepMs, isTransition = transitionFrames.has(f);
      if (f > 0) await page.clock.runFor(stepMs);
      await page.evaluate(([now, step, deep]) => window.__clipStep(now, step, deep), [tMs, stepMs, isTransition]);
      if (isTransition) {
        await page.evaluate(() => window.__clipWaitImages());
        await page.evaluate(([now, step]) => window.__clipStep(now, step, true), [tMs, stepMs]);
      }
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, fromSurface: true });
      if (ffmpegProc.killed || ffmpegProc.exitCode !== null) throw new Error('ffmpeg exited unexpectedly during frame capture.');
      if (!ffmpegProc.stdin.write(Buffer.from(shot.data, 'base64'))) {
        await new Promise((r, rej) => {
          const onDrain = () => { ffmpegProc.off('close', onEarlyClose); r(); };
          const onEarlyClose = () => { ffmpegProc.stdin.off('drain', onDrain); rej(new Error('ffmpeg closed pipe during encode.')); };
          ffmpegProc.stdin.once('drain', onDrain);
          ffmpegProc.once('close', onEarlyClose);
        });
      }
    }
    ffmpegProc.stdin.end();
    await ffmpegDone;
    activeFfmpeg = null;
    checkDeadline();

    const wavBase64 = await page.evaluate(() => window.__trioevoClipControl?.renderAudioWavBase64());
    const hasAudio = typeof wavBase64 === 'string' && wavBase64.length > 64;
    if (hasAudio) {
      fs.writeFileSync(wavPath, Buffer.from(wavBase64, 'base64'));
      const mux = spawnFfmpeg([
        '-y', '-i', rawVideoPath, '-i', wavPath, '-c:v', 'copy',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest', '-movflags', '+faststart', finalVideoPath,
      ], 'ignore', 'ffmpeg audio mux failed');
      activeFfmpeg = mux.proc;
      await mux.done;
      activeFfmpeg = null;
    } else fs.copyFileSync(rawVideoPath, finalVideoPath);

    return {
      buffer: fs.readFileSync(finalVideoPath), width: vp.outputWidth, height: vp.outputHeight,
      fps: vp.fps, format: vp.format, durationMs: totalDurationMs, frames: totalFrames, hasAudio, renderMs: Date.now() - startedAt,
    };
  } catch (err) {
    if (timedOut) throw new Error(`Clip render timed out after ${Math.round(timeoutMs / 1000)}s.`);
    throw err;
  } finally {
    clearTimeout(hardTimer);
    killProcSafe(activeFfmpeg);
    await context.close().catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
