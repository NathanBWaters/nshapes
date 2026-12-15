import { test, expect } from '@playwright/test';

/**
 * Old-School Phone 60 FPS 1,000,000-Damage VFX & Multi-Weapon Variety E2E Guardrail.
 *
 * Emulates a low-end mobile viewport (375×667, 2× DPR) and verifies that:
 *   1. A 1,000,000-damage 8-weapon bouncing collision burst unleashes hundreds to 1,600
 *      colliding, wall-bouncing paper particles (`window.__TRIOEVO_VFX_METRICS__`), holding
 *      rock-solid 60 FPS on normal CPU and smooth stutter-free pacing even under 4× old-phone
 *      CPU throttling (both WebGL2 GPU and software headless Canvas2D-Atlas fallback).
 *   2. Multi-weapon variety Quad A & Quad B render cleanly with zero page errors.
 *   3. `prefers-reduced-motion: reduce` cleanly suppresses the chaotic particle canvas.
 */

const IS_CI = Boolean(process.env.CI);
const CPU_THROTTLE_RATE = IS_CI ? 2 : 4;

interface VfxSampleResult {
  elapsedMs: number;
  deltas: number[];
  longTasks: number[];
  metrics: {
    liveParticles: number;
    peakParticles: number;
    collisions: number;
    bounces: number;
    backend: string;
  };
}

test.describe('1,000,000-Damage VFX 60 FPS Old-Phone Stress Guardrails', () => {
  test.describe.configure({ mode: 'serial' });

  test('1,000,000-damage bouncing collision swarm holds 60 FPS and stays smooth under old-phone CPU throttling', async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width: 375, height: 667 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    await context.addInitScript(() => {
      try {
        window.localStorage.setItem(
          'trioevo-storage\\spotlight_guides_v1',
          JSON.stringify({ version: 1, seenIds: [], disabledAll: true }),
        );
      } catch {
        // Ignore restricted storage
      }
    });

    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', e => pageErrors.push(String(e)));

    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');

    await page.goto('/dev/fx', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect(page.getByTestId('fx-stress-1m-bounce')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(800);

    // Warmup once so sprite atlas / WebGL shaders & JIT are warm
    await page.evaluate(() => {
      (document.querySelector('[data-testid="fx-dopamine-hyper-cascade"]') as HTMLElement | null)?.click();
    });
    await page.waitForTimeout(1400);

    const sampleActiveSwarm = async (throttleRate: number, settleMs: number): Promise<VfxSampleResult> => {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttleRate });
      await page.waitForTimeout(250);
      await page.evaluate(() => {
        (document.querySelector('[data-testid="fx-stress-1m-bounce"]') as HTMLElement | null)?.click();
      });
      await page.waitForTimeout(settleMs);
      return page.evaluate(() => {
        return new Promise<VfxSampleResult>(resolve => {
          const deltas: number[] = [];
          const longTasks: number[] = [];
          let obs: PerformanceObserver | null = null;
          if (typeof PerformanceObserver === 'function') {
            try {
              obs = new PerformanceObserver(list => {
                for (const e of list.getEntries()) longTasks.push(e.duration);
              });
              obs.observe({ type: 'longtask' });
            } catch {
              // Ignore unsupported longtask observer
            }
          }
          const start = performance.now();
          let prev = start;
          let peakParticles = 0;
          let collisions = 0;
          let bounces = 0;
          let liveParticles = 0;
          let backend = 'unknown';

          const readMetrics = () => {
            const m = (window as unknown as {
              __TRIOEVO_VFX_METRICS__?: {
                liveParticles?: number;
                peakParticles?: number;
                collisions?: number;
                bounces?: number;
                backend?: string;
              };
            }).__TRIOEVO_VFX_METRICS__;
            if (!m) return;
            liveParticles = Math.max(liveParticles, m.liveParticles ?? 0);
            peakParticles = Math.max(peakParticles, m.peakParticles ?? 0);
            collisions = Math.max(collisions, m.collisions ?? 0);
            bounces = Math.max(bounces, m.bounces ?? 0);
            if (m.backend) backend = m.backend;
          };

          const tick = (now: number) => {
            const dt = now - prev;
            prev = now;
            if (dt > 0 && dt < 2000) deltas.push(dt);
            readMetrics();
            if (now - start >= 1200) {
              try { obs?.disconnect(); } catch { /* noop */ }
              resolve({
                elapsedMs: now - start,
                deltas,
                longTasks,
                metrics: { liveParticles, peakParticles, collisions, bounces, backend },
              });
              return;
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
      });
    };

    // 1. Unthrottled 1× active colliding/bouncing mega-swarm: locked 60 FPS
    const run1x = await sampleActiveSwarm(1, 900);
    const fps1x = run1x.elapsedMs > 0 ? (run1x.deltas.length / run1x.elapsedMs) * 1000 : 0;
    const sorted1x = [...run1x.deltas].sort((a, b) => a - b);
    const p951x = sorted1x[Math.min(sorted1x.length - 1, Math.floor((sorted1x.length - 1) * 0.95))] ?? 0;

    expect(pageErrors).toEqual([]);
    expect(run1x.metrics.peakParticles).toBeGreaterThanOrEqual(450);
    expect(run1x.metrics.collisions).toBeGreaterThan(500);
    expect(run1x.metrics.bounces).toBeGreaterThan(50);
    expect(fps1x).toBeGreaterThanOrEqual(IS_CI ? 45 : 54);
    expect(p951x).toBeLessThanOrEqual(IS_CI ? 32 : 22);

    await page.waitForTimeout(900);

    // 2. Old-school phone CPU-throttled active colliding/bouncing mega-swarm
    const runThrottled = await sampleActiveSwarm(CPU_THROTTLE_RATE, 1800);
    const fpsThrottled = runThrottled.elapsedMs > 0 ? (runThrottled.deltas.length / runThrottled.elapsedMs) * 1000 : 0;
    const minThrottledFps = runThrottled.metrics.backend === 'webgl2' ? (IS_CI ? 40 : 50) : (IS_CI ? 20 : 24);

    expect(pageErrors).toEqual([]);
    expect(runThrottled.metrics.liveParticles).toBeGreaterThan(50);
    expect(runThrottled.metrics.collisions).toBeGreaterThan(500);
    expect(runThrottled.metrics.bounces).toBeGreaterThan(50);
    expect(fpsThrottled).toBeGreaterThanOrEqual(minThrottledFps);
    expect(runThrottled.longTasks.filter(d => d > 160)).toEqual([]);

    // 3. Verify multi-weapon variety Quads A & B trigger cleanly with zero page errors
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.evaluate(() => {
      (document.querySelector('[data-testid="fx-weapon-variety-quad-a"]') as HTMLElement | null)?.click();
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      (document.querySelector('[data-testid="fx-weapon-variety-quad-b"]') as HTMLElement | null)?.click();
    });
    await page.waitForTimeout(300);
    expect(pageErrors).toEqual([]);

    await context.close();
  });

  test('prefers-reduced-motion suppresses chaotic 1,000,000-damage canvas particles', async ({ browser }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({
      viewport: { width: 375, height: 667 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto('/dev/fx', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await expect(page.getByTestId('fx-stress-1m-bounce')).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => {
      (document.querySelector('[data-testid="fx-stress-1m-bounce"]') as HTMLElement | null)?.click();
    });
    await page.waitForTimeout(250);
    await expect(page.getByTestId('dopamine-max-canvas')).toHaveCount(0);
    await context.close();
  });
});
