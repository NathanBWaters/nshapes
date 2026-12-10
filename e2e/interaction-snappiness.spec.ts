import { test, expect, type CDPSession, type Locator, type Page } from '@playwright/test';

/**
 * iPhone 14 Interaction Snappiness, Hydration & Zero-Late-Image E2E Guardrail Suite.
 *
 * Emulates iPhone 14 (`390×844`, `3× DPR`, `hasTouch: true`, `4× CPU` via CDP)
 * and walks every critical interactive surface across Home, Settings, Style Store,
 * Starfall Summit Setup, Classic Free Play, 60-node Adventure Map, Camp
 * (Fighters & Armory), LevelPreview (Loadout, Fighter switch, Passives, Fight),
 * and In-Battle (1st/2nd/3rd card tap + real Match w/ Dopamine Max + Pause/Resume + Hint).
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
        'nshapes-storage\\spotlight_guides_v1',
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

  test('Cold boot (/), Settings, Style Store, Summit Setup & Classic Free Play stay snappy with 0 hydration/console errors', async ({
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

    // 1. Cold load Home (`/`) — assert 0 React #418 hydration errors and ready images
    await page.goto('/', { timeout: 90_000, waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-adventure')).toBeVisible({ timeout: 45_000 });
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

    // 4. Starfall Summit Setup + Fighter select + Back
    await measureTap(page, page.getByTestId('menu-spire'), 'Home -> Summit Setup', {
      maxPaintMs: 1200,
      maxLongTaskMs: 1100,
    });
    await expect(page.getByTestId('spire-setup')).toBeVisible({ timeout: 15_000 });
    await auditScreenImages(page, 'Summit Setup');
    await measureTap(page, page.getByTestId('spire-fighter-Corgi'), 'Summit -> Select Corgi', {
      maxPaintMs: 450,
      maxLongTaskMs: 400,
    });
    await measureTap(page, page.getByTestId('spire-setup-back'), 'Summit Setup -> Back', {
      maxPaintMs: 650,
      maxLongTaskMs: 600,
    });
    await expect(page.getByTestId('menu-adventure')).toBeVisible({ timeout: 15_000 });

    // 5. Classic Free Play Hub -> Select Medium -> board card taps
    await measureTap(page, page.getByTestId('menu-freeplay'), 'Home -> Classic Free Play Hub', {
      maxPaintMs: 1000,
      maxLongTaskMs: 900,
    });
    const mediumBtn = page.getByRole('button', { name: /Start Free Play on Medium/i });
    await expect(mediumBtn).toBeVisible({ timeout: 15_000 });
    await measureTap(page, mediumBtn, 'Classic Hub -> Select Medium', {
      maxPaintMs: 900,
      maxLongTaskMs: 850,
    });
    await expect(page.getByTestId('free-play-screen')).toBeVisible({ timeout: 15_000 });
    const fpCard0 = page.getByTestId('card-slot-0-0');
    const fpCard1 = page.getByTestId('card-slot-0-1');
    await expect(fpCard0).toBeVisible({ timeout: 15_000 });
    await measureTap(page, fpCard0, 'Classic Free Play -> Card 1', {
      maxPaintMs: 450,
      maxLongTaskMs: 400,
    });
    await measureTap(page, fpCard1, 'Classic Free Play -> Card 2', {
      maxPaintMs: 450,
      maxLongTaskMs: 400,
    });

    expect(errors, 'Zero console/page errors across Home, Modals, Summit & Classic').toEqual([]);
  });

  test('Maxed Adventure Map, Camp, LevelPreview & In-Battle Match (Dopamine Max) meet latency, RGBA & image budgets', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('/social/') && !text.includes('ERR_CONNECTION_REFUSED')) {
          errors.push(`console.error: ${text}`);
        }
      }
    });

    await installSnappinessHooks(page);
    await configureIphone14Cdp(page);

    // 1. 60-node maxed Adventure Map: verify lean RGBA footprint (<= 65 MB vs 247.8 MB baseline) & ready images
    await page.goto('/dev/adventure?save=maxed', { timeout: 90_000, waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('map-play-next')).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(500);

    await auditScreenImages(page, 'Adventure Map (60 nodes)', { maxUniqueRgbaMb: 65 });
    const mapPerf = await page.evaluate(() => (window as any).__NSHAPES_PERF__?.getSnapshot?.());
    if (mapPerf) {
      expect(mapPerf.violations).toEqual([]);
      expect(mapPerf.activeFrameLoops).toBeLessThanOrEqual(6);
    }

    // 2. Camp (Hub -> Fighters -> Armory -> Map)
    await measureTap(page, page.getByTestId('map-dock-camp'), 'Map -> Camp', {
      maxPaintMs: 900,
      maxLongTaskMs: 850,
    });
    await expect(page.getByTestId('camp-tab-fighters')).toBeVisible({ timeout: 15_000 });
    await measureTap(page, page.getByTestId('camp-tab-fighters'), 'Camp -> Fighters', {
      maxPaintMs: 900,
      maxLongTaskMs: 850,
    });
    await expect(page.getByTestId('camp-section-tabs-armory')).toBeVisible({ timeout: 15_000 });
    await auditScreenImages(page, 'Camp Fighters');
    await measureTap(page, page.getByTestId('camp-section-tabs-armory'), 'Camp -> Armory', {
      maxPaintMs: 950,
      maxLongTaskMs: 900,
    });
    await auditScreenImages(page, 'Camp Armory');
    await measureTap(page, page.getByLabel('Back to camp'), 'Camp Armory -> Hub', {
      maxPaintMs: 700,
      maxLongTaskMs: 650,
    });
    await measureTap(page, page.getByLabel('Back to map'), 'Camp Hub -> Map', {
      maxPaintMs: 900,
      maxLongTaskMs: 850,
    });
    await expect(page.getByTestId('map-play-next')).toBeVisible({ timeout: 15_000 });

    // 3. LevelPreview (Open -> Loadout Tab -> Switch Fighter -> Toggle Passives -> Enter Fight)
    await measureTap(page, page.getByTestId('map-play-next'), 'Map -> LevelPreview', {
      maxPaintMs: 900,
      maxLongTaskMs: 850,
    });
    await expect(page.getByTestId('preview-play')).toBeVisible({ timeout: 15_000 });
    await auditScreenImages(page, 'LevelPreview Briefing');

    await measureTap(page, page.getByTestId('preview-tab-loadout'), 'LevelPreview -> Loadout Tab', {
      maxPaintMs: 1050,
      maxLongTaskMs: 950,
    });
    await expect(page.getByTestId('preview-fighter-Corgi')).toBeVisible({ timeout: 15_000 });
    await measureTap(
      page,
      page.getByTestId('preview-fighter-Corgi'),
      'LevelPreview -> Switch Fighter (Corgi)',
      {
        maxPaintMs: 500,
        maxLongTaskMs: 450,
      }
    );
    await measureTap(
      page,
      page.getByTestId('preview-passives-toggle'),
      'LevelPreview -> Toggle Passives',
      {
        maxPaintMs: 450,
        maxLongTaskMs: 400,
      }
    );
    await measureTap(page, page.getByTestId('preview-play'), 'LevelPreview -> Enter Fight', {
      maxPaintMs: 1350,
      maxLongTaskMs: 1100,
    });

    // 4. In-Battle: verify stage + sprite canvas loaded, 1st/2nd/3rd card tap + Match (Dopamine Max), Pause/Resume, Hint
    await expect(page.getByTestId('run-stage')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('game-board')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500);
    await auditScreenImages(page, 'Battle Stage');

    const triple = await findValidSetSlotTestIds(page);
    expect(triple.length).toBe(3);

    await measureTap(page, page.getByTestId(triple[0]), 'Battle -> 1st Card Tap', {
      maxPaintMs: 450,
      maxLongTaskMs: 400,
    });
    await measureTap(page, page.getByTestId(triple[1]), 'Battle -> 2nd Card Tap', {
      maxPaintMs: 450,
      maxLongTaskMs: 400,
    });
    await measureTap(
      page,
      page.getByTestId(triple[2]),
      'Battle -> 3rd Card Match (Dopamine Max)',
      {
        maxPaintMs: 900,
        maxLongTaskMs: 850,
      }
    );
    await page.waitForTimeout(700);

    // Pause -> Resume -> Hint
    await measureTap(page, page.getByTestId('run-pause'), 'Battle -> Pause', {
      maxPaintMs: 550,
      maxLongTaskMs: 500,
    });
    await expect(page.getByTestId('pause-resume')).toBeVisible({ timeout: 10_000 });
    await measureTap(page, page.getByTestId('pause-resume'), 'Battle -> Resume', {
      maxPaintMs: 500,
      maxLongTaskMs: 450,
    });
    await expect(page.getByTestId('pause-resume')).toHaveCount(0);

    const hintBtn = page.getByTestId('run-hint').first();
    if (await hintBtn.isVisible().catch(() => false)) {
      await measureTap(page, hintBtn, 'Battle -> Hint', {
        maxPaintMs: 500,
        maxLongTaskMs: 450,
      });
    }

    const battlePerf = await page.evaluate(() => (window as any).__NSHAPES_PERF__?.getSnapshot?.());
    if (battlePerf) {
      expect(battlePerf.violations).toEqual([]);
    }
    expect(errors, 'Zero console/page errors across Adventure Map, Camp, Preview & Battle').toEqual(
      []
    );
  });
});
