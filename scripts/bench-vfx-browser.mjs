#!/usr/bin/env node
/**
 * Real-Browser Old-School Phone 60 FPS 1,000,000-Damage VFX Stress Benchmark.
 *
 * Drives the live `/dev/fx` studio in headless Chromium at low-end mobile
 * viewport (375×667, DPR 2) under 1×, 4×, and 6× CDP CPU throttling and
 * measures real uninstrumented rAF frame timing, FPS, p95/p99 frame ms,
 * dropped frames (>20ms / >33ms), Long Tasks, CDP ScriptDuration, and JS heap.
 *
 * Usage:
 *   node scripts/bench-vfx-browser.mjs --base http://localhost:8111 --label before
 *   node scripts/bench-vfx-browser.mjs --base http://localhost:8111 --save /tmp/browser-before.json
 *   node scripts/bench-vfx-browser.mjs --base http://localhost:8111 --compare /tmp/browser-before.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const argVal = (flag, fallback = null) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const BASE_URL = (argVal('--base', process.env.MOTION_BASE_URL || 'http://localhost:8111') || '').replace(/\/$/, '');
const LABEL = argVal('--label', 'run');
const SAVE_PATH = argVal('--save', null);
const COMPARE_PATH = argVal('--compare', null);
const SCREENSHOT_DIR = argVal('--screenshot-dir', null);
const USE_GPU = args.includes('--gpu');
const THROTTLES = (argVal('--throttles', '1,4,6') || '1,4,6').split(',').map(Number).filter(n => Number.isFinite(n) && n >= 1);

const VIEWPORT = { width: 375, height: 667 };

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

async function getCdpMetrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map(m => [m.name, m.value]));
}

async function measureWorkload(page, cdp, { name, testId, durationMs, throttleRate, screenshotPath = null }) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttleRate });
  await page.waitForTimeout(350);

  const exists = await page.evaluate(id => Boolean(document.querySelector(`[data-testid="${id}"]`)), testId);
  if (!exists) throw new Error(`Missing testId "${testId}" before ${name}`);

  const m0 = await getCdpMetrics(cdp);

  // Start rAF sampler + longtask observer BEFORE triggering
  const samplerPromise = page.evaluate(ms => {
    return new Promise(resolve => {
      const deltas = [];
      const longTasks = [];
      let obs = null;
      if (typeof PerformanceObserver === 'function') {
        try {
          obs = new PerformanceObserver(list => {
            for (const e of list.getEntries()) longTasks.push(e.duration);
          });
          obs.observe({ type: 'longtask' });
        } catch {}
      }

      const start = performance.now();
      let prev = start;
      let peakParticles = 0;
      let totalCollisions = 0;
      let totalBounces = 0;
      let renderBackend = 'canvas2d';

      const readVfxMetrics = () => {
        const m = window.__NSHAPES_VFX_METRICS__;
        if (m) {
          if (typeof m.liveParticles === 'number' && m.liveParticles > peakParticles) peakParticles = m.liveParticles;
          if (typeof m.peakParticles === 'number' && m.peakParticles > peakParticles) peakParticles = m.peakParticles;
          if (typeof m.collisions === 'number' && m.collisions > totalCollisions) totalCollisions = m.collisions;
          if (typeof m.bounces === 'number' && m.bounces > totalBounces) totalBounces = m.bounces;
          if (typeof m.backend === 'string') renderBackend = m.backend;
        }
      };

      const tick = now => {
        const dt = now - prev;
        prev = now;
        if (dt > 0 && dt < 5000) deltas.push(dt);
        readVfxMetrics();
        if (now - start >= ms) {
          if (obs) {
            try { obs.disconnect(); } catch {}
          }
          resolve({
            elapsedMs: now - start,
            deltas,
            longTasks,
            vfxMetrics: { peakParticles, totalCollisions, totalBounces, renderBackend },
          });
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, durationMs);

  // Trigger the burst via DOM click so we don't scroll the stage away from viewport top
  await page.evaluate(id => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (el) el.click();
  }, testId);

  if (screenshotPath) {
    // Capture peak chaos frame (~280ms after trigger)
    await page.waitForTimeout(280);
    await page.evaluate(() => window.scrollTo(0, 0));
    fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
    await page.screenshot({ path: screenshotPath, fullPage: false });
  }

  const raw = await samplerPromise;
  const m1 = await getCdpMetrics(cdp);

  const deltas = raw.deltas;
  const sorted = [...deltas].sort((a, b) => a - b);
  const frameCount = deltas.length;
  const avgFrameMs = frameCount > 0 ? deltas.reduce((s, v) => s + v, 0) / frameCount : 0;
  const effectiveFps = raw.elapsedMs > 0 ? (frameCount / raw.elapsedMs) * 1000 : 0;
  const droppedOver20 = deltas.filter(d => d > 20.5).length;
  const droppedOver33 = deltas.filter(d => d > 33.4).length;
  const scriptMs = Math.max(0, (m1.ScriptDuration - m0.ScriptDuration) * 1000);
  const scriptPctOfWall = raw.elapsedMs > 0 ? (scriptMs / raw.elapsedMs) * 100 : 0;
  const layoutCount = Math.max(0, Math.round((m1.LayoutCount ?? 0) - (m0.LayoutCount ?? 0)));
  const recalcStyleCount = Math.max(0, Math.round((m1.RecalcStyleCount ?? 0) - (m0.RecalcStyleCount ?? 0)));
  const heapDeltaMb = ((m1.JSHeapUsedSize ?? 0) - (m0.JSHeapUsedSize ?? 0)) / (1024 * 1024);

  return {
    name,
    testId,
    throttleRate,
    durationMs: raw.elapsedMs,
    frameCount,
    effectiveFps,
    avgFrameMs,
    p50FrameMs: percentile(sorted, 0.5),
    p95FrameMs: percentile(sorted, 0.95),
    p99FrameMs: percentile(sorted, 0.99),
    maxFrameMs: sorted[sorted.length - 1] ?? 0,
    droppedOver20Count: droppedOver20,
    droppedOver20Pct: frameCount > 0 ? (droppedOver20 / frameCount) * 100 : 0,
    droppedOver33Count: droppedOver33,
    droppedOver33Pct: frameCount > 0 ? (droppedOver33 / frameCount) * 100 : 0,
    longTaskCount: raw.longTasks.length,
    maxLongTaskMs: raw.longTasks.length > 0 ? Math.max(...raw.longTasks) : 0,
    scriptMs,
    scriptPctOfWall,
    layoutCount,
    recalcStyleCount,
    heapDeltaMb,
    vfxMetrics: raw.vfxMetrics,
  };
}

async function main() {
  const launchArgs = ['--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'];
  if (USE_GPU) {
    launchArgs.push('--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist');
  }
  const browser = await chromium.launch({
    headless: true,
    args: launchArgs,
  });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem(
        'nshapes-storage\\spotlight_guides_v1',
        JSON.stringify({ version: 1, seenIds: [], disabledAll: true }),
      );
    } catch {}
  });

  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');

  await page.goto(`${BASE_URL}/dev/fx`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.locator('[data-testid="fx-stress-1m-bounce"]').first().waitFor({ state: 'visible', timeout: 60000 });
  // Let initial bundle & idle animations stabilize
  await page.waitForTimeout(1200);

  // Warmup burst once at 1× so shaders/canvases/JIT are warm
  await page.evaluate(() => {
    document.querySelector('[data-testid="fx-dopamine-hyper-cascade"]')?.click();
  });
  await page.waitForTimeout(1400);

  const results = [];
  for (const rate of THROTTLES) {
    // 1) Single 1,000,000 DMG 8-weapon bounce burst
    const shot1 = SCREENSHOT_DIR && rate === THROTTLES[0]
      ? path.join(SCREENSHOT_DIR, `browser-1m-burst-${LABEL}.png`)
      : null;
    results.push(
      await measureWorkload(page, cdp, {
        name: `1m_burst_bounce@${rate}x`,
        testId: 'fx-stress-1m-bounce',
        durationMs: 2200,
        throttleRate: rate,
        screenshotPath: shot1,
      }),
    );

    await page.waitForTimeout(800);

    // 2) Sustained 3-wave 1,000,000 DMG bounce flood
    const shot2 = SCREENSHOT_DIR && rate === THROTTLES[THROTTLES.length - 1]
      ? path.join(SCREENSHOT_DIR, `browser-1m-sustained-${rate}x-${LABEL}.png`)
      : null;
    results.push(
      await measureWorkload(page, cdp, {
        name: `1m_sustained_bounce@${rate}x`,
        testId: 'fx-stress-1m-sustained',
        durationMs: 2600,
        throttleRate: rate,
        screenshotPath: shot2,
      }),
    );

    await page.waitForTimeout(900);
  }

  // Also grab a peak screenshot of Weapon Variety Quad A & B at 1×
  if (SCREENSHOT_DIR) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    for (const [id, tag] of [
      ['fx-weapon-variety-quad-a', 'variety-quad-a'],
      ['fx-weapon-variety-quad-b', 'variety-quad-b'],
    ]) {
      await page.evaluate(tid => document.querySelector(`[data-testid="${tid}"]`)?.click(), id);
      await page.waitForTimeout(260);
      await page.evaluate(() => window.scrollTo(0, 0));
      const p = path.join(SCREENSHOT_DIR, `browser-${tag}-${LABEL}.png`);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      await page.screenshot({ path: p, fullPage: false });
      await page.waitForTimeout(900);
    }
  }

  await browser.close();

  const report = {
    timestamp: new Date().toISOString(),
    label: LABEL,
    baseUrl: BASE_URL,
    viewport: VIEWPORT,
    results,
  };

  if (SAVE_PATH) {
    fs.mkdirSync(path.dirname(path.resolve(SAVE_PATH)), { recursive: true });
    fs.writeFileSync(SAVE_PATH, JSON.stringify(report, null, 2));
  }

  const baseline = COMPARE_PATH ? JSON.parse(fs.readFileSync(COMPARE_PATH, 'utf8')) : null;
  const baseByName = new Map((baseline?.results ?? []).map(r => [r.name, r]));

  const fmt = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : 'NaN');
  console.log(`\n══════════════════════════════════════════════════════════════════════════════════════════`);
  console.log(`  Real-Browser Old-Phone 60 FPS VFX Stress Benchmark (${VIEWPORT.width}×${VIEWPORT.height} @2× DPR) · [${LABEL}]`);
  console.log(`══════════════════════════════════════════════════════════════════════════════════════════\n`);
  console.log(
    `${'Workload'.padEnd(28)} ${'FPS'.padStart(6)} ${'Avg ms'.padStart(8)} ${'p95 ms'.padStart(8)} ${'p99 ms'.padStart(8)} ${'Max ms'.padStart(8)} ${'>20ms%'.padStart(7)} ${'LongT'.padStart(6)} ${'Script%'.padStart(8)} ${'PeakP'.padStart(6)} ${'Coll'.padStart(8)} ${'Bnc'.padStart(6)} ${'Backend'.padStart(14)}`,
  );
  console.log('─'.repeat(126));

  for (const r of results) {
    console.log(
      `${r.name.padEnd(28)} ${fmt(r.effectiveFps, 1).padStart(6)} ${fmt(r.avgFrameMs, 2).padStart(8)} ${fmt(r.p95FrameMs, 2).padStart(8)} ${fmt(r.p99FrameMs, 2).padStart(8)} ${fmt(r.maxFrameMs, 1).padStart(8)} ${fmt(r.droppedOver20Pct, 1).padStart(7)} ${String(r.longTaskCount).padStart(6)} ${fmt(r.scriptPctOfWall, 1).padStart(8)} ${String(r.vfxMetrics.peakParticles || '-').padStart(6)} ${String(r.vfxMetrics.totalCollisions || '-').padStart(8)} ${String(r.vfxMetrics.totalBounces || '-').padStart(6)} ${String(r.vfxMetrics.renderBackend || '-').padStart(14)}`,
    );
    const b = baseByName.get(r.name);
    if (b) {
      const fpsDiff = r.effectiveFps - b.effectiveFps;
      const scriptSpeedup = r.scriptMs > 0 ? b.scriptMs / r.scriptMs : Infinity;
      console.log(
        `  ↳ vs BEFORE: FPS ${fmt(b.effectiveFps, 1)} → ${fmt(r.effectiveFps, 1)} (${fpsDiff >= 0 ? '+' : ''}${fmt(fpsDiff, 1)}) · p95 ${fmt(b.p95FrameMs, 1)}→${fmt(r.p95FrameMs, 1)}ms · ScriptCPU ${fmt(scriptSpeedup, 1)}× less · Dropped>20ms ${fmt(b.droppedOver20Pct, 1)}%→${fmt(r.droppedOver20Pct, 1)}%`,
      );
    }
  }
  console.log('');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
