import { test, expect, type CDPSession, type Locator, type Page } from '@playwright/test';

/**
 * iPhone 14 Interaction Snappiness, Hydration & Zero-Late-Image E2E Guardrail Suite.
 *
 * Emulates iPhone 14 (`390×844`, `3× DPR`, `hasTouch: true`, `4× CPU` via CDP)
 * and walks every critical interactive surface across Home, Settings, Style Store,
 * picking a hero, the Shop, the build drawer and a real Set in a fight.
 */

const IS_CI = Boolean(process.env.CI);
// Local dev machines (Apple Silicon) emulate iPhone 14 with 4× CDP CPU throttling at 1.0× budgets.
// GitHub Actions ubuntu-24.04 2-vCPU runners are already ~3× slower single-threaded than local dev,
// so stacking 4× CDP throttling produces ~12× slowdown on unminified Metro dev bundles; use 2× CDP
// throttling on CI (~6× effective slowdown) with 1.8× budgets so real regressions fail without flakes.
const BUDGET_MULT = IS_CI ? 1.8 : 1.0;
const CPU_THROTTLE_RATE = IS_CI ? 2 : 4;

interface TapMetrics {
  paintMs: number;
  maxLongTaskMs: number;
  longTaskCount: number;
}

interface ImageAudit {
  brokenImages: string[];
  unloadedSpriteCanvases: number;
  uniqueImageCount: number;
  uniqueRgbaMb: number;
}

async function installSnappinessHooks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // Disable first-time async onboarding spotlight overlays so benchmark/guardrail clicks never race a tutorial modal
    try {
      window.localStorage.setItem(
        'trioevo-storage\\spotlight_guides_v1',
        JSON.stringify({ version: 1, seenIds: [], disabledAll: true })
      );
    } catch {
      // Ignore restricted storage contexts
    }

    const perfState = {
      longTasks: [] as { start: number; duration: number }[],
      lastClickTs: 0,
      lastPaintMs: 0,
      lastPaintDone: false,
    };
    (window as unknown as Record<string, unknown>).__SNAP_PERF__ = perfState;

    const onGesture = () => {
      const tClick = performance.now();
      perfState.lastClickTs = tClick;
      perfState.lastPaintMs = 0;
      perfState.lastPaintDone = false;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (perfState.lastClickTs === tClick) {
            perfState.lastPaintMs = performance.now() - tClick;
            perfState.lastPaintDone = true;
          }
        });
      });
    };

    window.addEventListener('click', onGesture, { capture: true });

    if (typeof PerformanceObserver === 'function') {
      try {
        const ltObs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            perfState.longTasks.push({ start: entry.startTime, duration: entry.duration });
          }
        });
        ltObs.observe({ type: 'longtask', buffered: true });
      } catch {
        // Ignore if longtask unsupported
      }
    }
  });
}

async function configureIphone14Cdp(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE_RATE });
  return cdp;
}

async function dismissSpotlightIfVisible(page: Page): Promise<void> {
  const skip = page.getByTestId('spotlight-skip');
  if (await skip.isVisible().catch(() => false)) {
    await skip.click({ force: true }).catch(() => {});
    await page.waitForTimeout(200);
  }
}

async function measureTap(
  page: Page,
  target: Locator,
  label: string,
  budget: { maxPaintMs: number; maxLongTaskMs: number }
): Promise<TapMetrics> {
  await dismissSpotlightIfVisible(page);
  await expect(target).toBeVisible({ timeout: 15_000 });
  await target.scrollIntoViewIfNeeded().catch(() => {});

  await page.evaluate(() => {
    const state = (
      window as unknown as {
        __SNAP_PERF__?: {
          longTasks: { start: number; duration: number }[];
          lastClickTs: number;
          lastPaintMs: number;
          lastPaintDone: boolean;
        };
      }
    ).__SNAP_PERF__;
    if (state) {
      state.longTasks.length = 0;
      state.lastClickTs = 0;
      state.lastPaintMs = 0;
      state.lastPaintDone = false;
    }
  });

  await target.click();

  const result = await page.evaluate(async () => {
    const state = (
      window as unknown as {
        __SNAP_PERF__?: {
          longTasks: { start: number; duration: number }[];
          lastClickTs: number;
          lastPaintMs: number;
          lastPaintDone: boolean;
        };
      }
    ).__SNAP_PERF__;

    if (state && state.lastClickTs > 0 && !state.lastPaintDone) {
      await new Promise<void>((resolve) => {
        const check = () => {
          if (state.lastPaintDone) resolve();
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
    } else {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    }

    const t0 = state?.lastClickTs ?? 0;
    const paintMs = state?.lastPaintMs ?? 0;
    const tasks = (state?.longTasks ?? []).filter((t) =>
      t0 > 0 ? t.start + t.duration >= t0 - 16 : true
    );
    const maxLongTaskMs = tasks.reduce((m, t) => Math.max(m, t.duration), 0);
    return {
      paintMs,
      maxLongTaskMs,
      longTaskCount: tasks.length,
    };
  });

  const paintLimit = Math.round(budget.maxPaintMs * BUDGET_MULT);
  const ltLimit = Math.round(budget.maxLongTaskMs * BUDGET_MULT);
  console.log(
    `[snappiness] ${label}: paint=${result.paintMs.toFixed(1)}ms (<= ${paintLimit}ms), maxLT=${result.maxLongTaskMs.toFixed(1)}ms (<= ${ltLimit}ms), LTs=${result.longTaskCount}`
  );
  expect(
    result.paintMs,
    `[${label}] click-to-paint ${result.paintMs.toFixed(1)}ms exceeded ${paintLimit}ms`
  ).toBeLessThanOrEqual(paintLimit);
  expect(
    result.maxLongTaskMs,
    `[${label}] max Long Task ${result.maxLongTaskMs.toFixed(1)}ms exceeded ${ltLimit}ms`
  ).toBeLessThanOrEqual(ltLimit);

  return result;
}

async function auditScreenImages(
  page: Page,
  label: string,
  opts: { maxUniqueRgbaMb?: number; waitMs?: number } = {}
): Promise<ImageAudit> {
  const deadline = Date.now() + (opts.waitMs ?? 3_500);
  let audit: ImageAudit = {
    brokenImages: [],
    unloadedSpriteCanvases: 0,
    uniqueImageCount: 0,
    uniqueRgbaMb: 0,
  };

  while (true) {
    audit = await page.evaluate(() => {
      const broken: string[] = [];
      const seenSrc = new Map<string, number>();

      const isVisible = (el: Element): boolean => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1) return false;
        let cur: Element | null = el;
        while (cur && cur !== document.body) {
          const cs = getComputedStyle(cur);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.02) {
            return false;
          }
          cur = cur.parentElement;
        }
        return true;
      };

      for (const img of Array.from(document.querySelectorAll('img'))) {
        if (!isVisible(img)) continue;
        const src = img.currentSrc || img.getAttribute('src') || '';
        if (!src) continue;
        if (!img.complete || img.naturalWidth === 0) {
          broken.push(src.slice(0, 120));
        } else if (!seenSrc.has(src)) {
          seenSrc.set(src, img.naturalWidth * img.naturalHeight * 4);
        }
      }

      let unloadedSpriteCanvases = 0;
      for (const canvas of Array.from(
        document.querySelectorAll('canvas[data-enemy-sprite-canvas="true"]')
      )) {
        if (!isVisible(canvas)) continue;
        if ((canvas as HTMLElement).dataset.spriteLoaded !== 'true') {
          unloadedSpriteCanvases += 1;
        }
      }

      let totalBytes = 0;
      for (const b of seenSrc.values()) totalBytes += b;
      return {
        brokenImages: broken,
        unloadedSpriteCanvases,
        uniqueImageCount: seenSrc.size,
        uniqueRgbaMb: totalBytes / (1024 * 1024),
      };
    });

    if (
      (audit.brokenImages.length === 0 && audit.unloadedSpriteCanvases === 0) ||
      Date.now() >= deadline
    ) {
      break;
    }
    await page.waitForTimeout(120);
  }

  expect(audit.brokenImages, `[${label}] unloaded/broken visible <img> elements`).toEqual([]);
  expect(
    audit.unloadedSpriteCanvases,
    `[${label}] visible enemy sprite <canvas> elements not yet painted`
  ).toBe(0);

  if (typeof opts.maxUniqueRgbaMb === 'number') {
    expect(
      audit.uniqueRgbaMb,
      `[${label}] unique mounted <img> RGBA ${audit.uniqueRgbaMb.toFixed(1)} MB exceeded ${opts.maxUniqueRgbaMb} MB`
    ).toBeLessThanOrEqual(opts.maxUniqueRgbaMb);
  }

  return audit;
}

/**
 * Finds 3 visible board card slots that form a valid Trio/Set by parsing their
 * accessible labels (shape, color, count, shading). Falls back to first 3 cards
 * if a special modifier obscures labels.
 */
async function findValidSetSlotTestIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const slots = Array.from(document.querySelectorAll('[data-testid^="card-slot-"]'));
    type Parsed = {
      testId: string;
      count: number;
      shading: string;
      color: string;
      shape: string;
    };
    const parsed: Parsed[] = [];
    const fallback: string[] = [];

    for (const slot of slots) {
      const testId = slot.getAttribute('data-testid');
      if (!testId || testId === 'card-slot-emptied') continue;
      const btn = slot.querySelector('[aria-label]') ?? (slot.hasAttribute('aria-label') ? slot : null);
      const label = (btn?.getAttribute('aria-label') || '').toLowerCase();
      if (!label || label.includes('face down') || label.includes('dud')) continue;
      fallback.push(testId);

      const m = label.match(
        /\b([123])\s+(solid|striped|open)\s+(red|green|purple|orange|blue|pink)\s+(diamond|oval|squiggle|circle|triangle|bolt)s?\b/
      );
      if (m) {
        parsed.push({
          testId,
          count: Number(m[1]),
          shading: m[2],
          color: m[3],
          shape: m[4],
        });
      }
    }

    const okTrait = <T,>(a: T, b: T, c: T) => (a === b && b === c) || (a !== b && b !== c && a !== c);
    for (let i = 0; i < parsed.length; i++) {
      for (let j = i + 1; j < parsed.length; j++) {
        for (let k = j + 1; k < parsed.length; k++) {
          const A = parsed[i];
          const B = parsed[j];
          const C = parsed[k];
          if (
            okTrait(A.count, B.count, C.count) &&
            okTrait(A.shading, B.shading, C.shading) &&
            okTrait(A.color, B.color, C.color) &&
            okTrait(A.shape, B.shape, C.shape)
          ) {
            return [A.testId, B.testId, C.testId];
          }
        }
      }
    }

    return fallback.slice(0, 3);
  });
}

test.describe('iPhone 14 Interaction Snappiness & Zero-Late-Image Guardrails', () => {
  test.describe.configure({ mode: 'serial' });

  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  test('Cold boot (/), Settings, Style Store & Summit Setup stay snappy with 0 hydration/console errors', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore network errors from optional external leaderboard API in isolated CI
        if (!text.includes('/social/') && !text.includes('ERR_CONNECTION_REFUSED')) {
          errors.push(`console.error: ${text}`);
        }
      }
    });

    await installSnappinessHooks(page);
    await configureIphone14Cdp(page);
    // A returning player: Start opens the setup screen, not the demo.
    await page.addInitScript(() => localStorage.setItem('trioevo-storage\\summit_progress', JSON.stringify({ v: 1, demoDone: true })));

    // 1. Cold load Home (`/`) — assert 0 React #418 hydration errors and ready images
    await page.goto('/', { timeout: 90_000, waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 45_000 });
    // Let Game.tsx's idle prefetch (`1800ms + 450ms*2` for `StyleStoreModal` & `deferredBundle`)
    // and `nb3Preload` (`2600ms`) trigger and finish compiling/evaluating in Metro dev mode so
    // subsequent taps measure real UI interaction latency rather than background bundle eval mid-click.
    await page.waitForTimeout(3400);
    await page.waitForLoadState('networkidle', { timeout: 25_000 }).catch(() => {});
    await page.waitForTimeout(450);

    const hydrationErrors = errors.filter(
      (e) => e.includes('#418') || e.toLowerCase().includes('hydrat')
    );
    expect(hydrationErrors, 'Cold load `/` must have ZERO React #418 hydration errors').toEqual([]);
    await auditScreenImages(page, 'Home');

    // 2. Settings open & close
    await measureTap(page, page.getByTestId('menu-options'), 'Home -> Settings', {
      maxPaintMs: 750,
      maxLongTaskMs: 700,
    });
    await expect(page.getByTestId('settings-sheet')).toBeVisible({ timeout: 15_000 });
    await measureTap(page, page.getByTestId('options-close'), 'Settings -> Close', {
      maxPaintMs: 500,
      maxLongTaskMs: 450,
    });
    await expect(page.getByTestId('settings-sheet')).toHaveCount(0);

    // 3. Style Store open, fighter pill switch & close
    await measureTap(page, page.getByTestId('menu-style-store'), 'Home -> Style Store', {
      maxPaintMs: 1200,
      maxLongTaskMs: 1100,
    });
    await expect(page.getByTestId('style-store-close')).toBeVisible({ timeout: 15_000 });
    await auditScreenImages(page, 'Style Store');
    await measureTap(page, page.getByTestId('style-store-char-corgi'), 'Style Store -> Corgi', {
      maxPaintMs: 850,
      maxLongTaskMs: 700,
    });
    await measureTap(page, page.getByTestId('style-store-close'), 'Style Store -> Close', {
      maxPaintMs: 500,
      maxLongTaskMs: 450,
    });
    await expect(page.getByTestId('style-store-close')).toHaveCount(0);

    // 4. Summit Peak Setup + Fighter select + Back
    await measureTap(page, page.getByTestId('menu-start'), 'Home -> Summit Peak Setup', {
      maxPaintMs: 1200,
      maxLongTaskMs: 1100,
    });
    await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 15_000 });
    await auditScreenImages(page, 'Summit Peak Setup');
    await measureTap(page, page.getByTestId('lab-fighter-corgi_golden_ball'), 'Summit Peak -> Select Corgi', {
      maxPaintMs: 450,
      maxLongTaskMs: 400,
    });
    // The big hero lands right after the tap's own paint; Back is timed once they are on stage.
    await expect(page.getByTestId('lab-hero-Corgi')).toBeVisible();
    await measureTap(page, page.getByTestId('lab-back-menu'), 'Summit Peak Setup -> Back', {
      maxPaintMs: 650,
      maxLongTaskMs: 600,
    });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 15_000 });

    expect(errors, 'Zero console/page errors across Home, Modals & Summit').toEqual([]);
  });

  test('Shop, build drawer and a Set in a fight meet latency, memory and image budgets', async ({ page }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('ERR_CONNECTION_REFUSED')) errors.push(`console.error: ${msg.text()}`);
    });
    await installSnappinessHooks(page);
    await configureIphone14Cdp(page);

    await page.goto('/dev/lab?view=shop&floor=5&seed=7', { timeout: 90_000, waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(1200);
    await auditScreenImages(page, 'Shop', { maxUniqueRgbaMb: 65 });
    await measureTap(page, page.getByTestId('lab-shop-build-btn'), 'Shop -> Build', { maxPaintMs: 900, maxLongTaskMs: 850 });
    await expect(page.getByTestId('lab-build-drawer')).toBeVisible({ timeout: 15_000 });
    await auditScreenImages(page, 'Build');
    await measureTap(page, page.getByTestId('lab-drawer-close').first(), 'Build -> Shop', { maxPaintMs: 650, maxLongTaskMs: 600 });
    await expect(page.getByTestId('lab-build-drawer')).toHaveCount(0);
    await measureTap(page, page.getByTestId('lab-shop-next-floor'), 'Shop -> Next foe', { maxPaintMs: 900, maxLongTaskMs: 850 });
    await measureTap(page, page.getByTestId('lab-foe-go'), 'Next foe -> Fight', { maxPaintMs: 1350, maxLongTaskMs: 1100 });

    await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('card-slot-0-0')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1200);
    await auditScreenImages(page, 'Fight', { maxUniqueRgbaMb: 65 });
    const trio = await findValidSetSlotTestIds(page);
    expect(trio).toHaveLength(3);
    await measureTap(page, page.getByTestId(trio[0]), 'Fight -> 1st card', { maxPaintMs: 450, maxLongTaskMs: 400 });
    await measureTap(page, page.getByTestId(trio[1]), 'Fight -> 2nd card', { maxPaintMs: 450, maxLongTaskMs: 400 });
    await measureTap(page, page.getByTestId(trio[2]), 'Fight -> 3rd card, a Set', { maxPaintMs: 900, maxLongTaskMs: 850 });

    const perf = await page.evaluate(() => (window as any).__TRIOEVO_PERF__?.getSnapshot?.());
    expect(perf?.violations ?? []).toEqual([]);
    expect(errors).toEqual([]);
  });
});
