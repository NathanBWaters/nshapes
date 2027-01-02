import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * Comprehensive Orientation-Rotation E2E Regression Suite
 *
 * Verifies portrait <-> landscape rotations across mobile & tablet viewports
 * (375x667 <-> 667x375, 390x844 <-> 844x390, 412x915 <-> 915x412, 768x1024 <-> 1024x768),
 * including P->L->P, L->P->L, and rapid back-and-forth flips.
 *
 * Every interaction uses REAL non-forced clicks (never `{ force: true }`) paired with
 * `document.elementFromPoint(cx, cy)` hit-target verification so invisible overlays,
 * shingled cards, and offscreen/unscrollable buttons can never regress silently.
 */

interface ViewportSpec {
  width: number;
  height: number;
  label: string;
}

const VP = {
  seP: { width: 375, height: 667, label: '375x667 (iPhone SE P)' },
  seL: { width: 667, height: 375, label: '667x375 (iPhone SE L)' },
  iphoneP: { width: 390, height: 844, label: '390x844 (iPhone P)' },
  iphoneL: { width: 844, height: 390, label: '844x390 (iPhone L)' },
  androidP: { width: 412, height: 915, label: '412x915 (Android P)' },
  androidL: { width: 915, height: 412, label: '915x412 (Android L)' },
  tabletP: { width: 768, height: 1024, label: '768x1024 (Tablet P)' },
  tabletL: { width: 1024, height: 768, label: '1024x768 (Tablet L)' },
} as const satisfies Record<string, ViewportSpec>;

function attachErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

/**
 * Resize viewport, dispatch browser `orientationchange` + `resize`, wait 2 animation
 * frames + layout settle, and assert zero document horizontal overflow or runtime errors.
 */
async function rotateAndSettle(
  page: Page,
  width: number,
  height: number,
  errors: string[],
  contextLabel: string,
  settleMs = 260
): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.evaluate(
    () =>
      new Promise<void>(resolve => {
        window.dispatchEvent(new Event('orientationchange'));
        window.dispatchEvent(new Event('resize'));
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );
  if (settleMs > 0) {
    await page.waitForTimeout(settleMs);
  }

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    overflow.scrollWidth,
    `[${contextLabel}] Horizontal overflow after rotate to ${width}x${height} (scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth})`
  ).toBeLessThanOrEqual(overflow.innerWidth + 2);

  expect(errors, `[${contextLabel}] Runtime console/page errors after rotate to ${width}x${height}`).toEqual([]);
}

/** Returns the first visible match for a locator (safe when responsive branches share a testID). */
async function resolveVisible(locator: Locator): Promise<Locator> {
  const count = await locator.count();
  for (let idx = 0; idx < count; idx++) {
    const candidate = locator.nth(idx);
    if (await candidate.isVisible()) {
      return candidate;
    }
  }
  return locator.first();
}

interface HittableOptions {
  minWidth?: number;
  minHeight?: number;
  tolerancePx?: number;
  timeout?: number;
}

/**
 * Asserts a control is visible, has non-zero usable dimensions, sits strictly inside
 * `[0..innerWidth, 0..innerHeight]`, AND `document.elementFromPoint(cx, cy)` hits the
 * element or one of its descendants (proving zero invisible overlay or sibling occlusion).
 */
async function assertControlInViewportAndHittable(
  page: Page,
  locator: Locator,
  label: string,
  opts: HittableOptions = {}
): Promise<{ x: number; y: number; width: number; height: number }> {
  const minWidth = opts.minWidth ?? 24;
  const minHeight = opts.minHeight ?? 24;
  const tol = opts.tolerancePx ?? 2;
  const target = await resolveVisible(locator);

  await expect(target, `[${label}] should be visible`).toBeVisible({
    timeout: opts.timeout ?? 8_000,
  });

  const box = await target.boundingBox();
  expect(box, `[${label}] should have a non-null bounding box`).not.toBeNull();
  const rect = box!;

  expect(
    rect.width + 0.25,
    `[${label}] width ${rect.width.toFixed(1)}px is smaller than min ${minWidth}px`
  ).toBeGreaterThanOrEqual(minWidth);
  expect(
    rect.height + 0.25,
    `[${label}] height ${rect.height.toFixed(1)}px is smaller than min ${minHeight}px`
  ).toBeGreaterThanOrEqual(minHeight);

  const probe = await target.evaluate(el => {
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const topHit = document.elementFromPoint(cx, cy);
    const hitSelf = topHit !== null && (topHit === el || el.contains(topHit));
    const describe = (node: Element | null): string => {
      if (!node) return 'null';
      const tid = node.getAttribute('data-testid');
      const role = node.getAttribute('role');
      const txt = (node.textContent ?? '').trim().slice(0, 32);
      return `<${node.tagName.toLowerCase()}${tid ? ` data-testid="${tid}"` : ''}${role ? ` role="${role}"` : ''}> "${txt}"`;
    };
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      vw,
      vh,
      cx,
      cy,
      hitSelf,
      topHitDesc: describe(topHit),
    };
  });

  expect(
    probe.left,
    `[${label}] clipped past left edge (left=${probe.left.toFixed(1)}, vw=${probe.vw})`
  ).toBeGreaterThanOrEqual(-tol);
  expect(
    probe.top,
    `[${label}] clipped past top edge (top=${probe.top.toFixed(1)}, vh=${probe.vh})`
  ).toBeGreaterThanOrEqual(-tol);
  expect(
    probe.right,
    `[${label}] clipped past right edge (right=${probe.right.toFixed(1)}, vw=${probe.vw})`
  ).toBeLessThanOrEqual(probe.vw + tol);
  expect(
    probe.bottom,
    `[${label}] clipped past bottom edge (bottom=${probe.bottom.toFixed(1)}, vh=${probe.vh})`
  ).toBeLessThanOrEqual(probe.vh + tol);

  expect(
    probe.hitSelf,
    `[${label}] occluded at center (${probe.cx.toFixed(1)}, ${probe.cy.toFixed(1)}); document.elementFromPoint hit ${probe.topHitDesc}`
  ).toBe(true);

  return rect;
}

/**
 * Verifies a control is either directly inside the viewport OR inside a genuine
 * vertically scrolling ancestor (`overflowY: auto|scroll` with `scrollHeight > clientHeight`),
 * scrolls it into view if needed, and runs `assertControlInViewportAndHittable`.
 * Fails immediately on offscreen elements trapped inside non-scrolling containers.
 */
async function scrollReachableAndAssertHittable(
  page: Page,
  locator: Locator,
  label: string,
  opts: HittableOptions = {}
): Promise<void> {
  const target = await resolveVisible(locator);
  await expect(target, `[${label}] should be attached and visible`).toBeVisible({
    timeout: opts.timeout ?? 8_000,
  });

  const status = await target.evaluate(el => {
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const inViewport = r.left >= -2 && r.top >= -2 && r.right <= vw + 2 && r.bottom <= vh + 2;
    let scrollerFound = false;
    let clippedByScroller = false;
    let cur: Element | null = el.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const cs = getComputedStyle(cur);
      if (
        (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
        cur.scrollHeight > cur.clientHeight + 1
      ) {
        scrollerFound = true;
        const sr = cur.getBoundingClientRect();
        if (r.top < sr.top - 2 || r.bottom > sr.bottom + 2) {
          clippedByScroller = true;
        }
      }
      cur = cur.parentElement;
    }
    return {
      inViewport,
      scrollerFound,
      clippedByScroller,
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      vw,
      vh,
    };
  });

  if (!status.inViewport || status.clippedByScroller) {
    expect(
      status.scrollerFound,
      `[${label}] is offscreen (${Math.round(status.rect.left)},${Math.round(status.rect.top)}..${Math.round(status.rect.right)},${Math.round(status.rect.bottom)} vs ${status.vw}x${status.vh}) with NO scrollable ancestor`
    ).toBe(true);

    await target.evaluate(el => {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
    });
    await page.evaluate(
      () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    );
  }

  await assertControlInViewportAndHittable(page, target, label, opts);
}

/**
 * Verifies every `card-slot-${r}-${c}` on a GameBoard is strictly inside the viewport,
 * has non-crushed dimensions, passes `elementFromPoint`, has ZERO vertical or horizontal
 * overlap with adjacent slots, and responds to real non-forced `.click()` selection toggles.
 */
async function assertBoardCardsNonOverlappingAndClickable(
  page: Page,
  rows: number,
  cols: number,
  contextLabel: string,
  clickSampleSlots: readonly [number, number][] = [
    [0, 0],
    [rows - 1, cols - 1],
  ]
): Promise<void> {
  const rects: { x: number; y: number; width: number; height: number }[][] = [];
  for (let r = 0; r < rows; r++) {
    const rowRects: { x: number; y: number; width: number; height: number }[] = [];
    for (let c = 0; c < cols; c++) {
      const slot = page.getByTestId(`card-slot-${r}-${c}`);
      const rect = await assertControlInViewportAndHittable(
        page,
        slot,
        `${contextLabel} card-slot-${r}-${c}`,
        { minWidth: 36, minHeight: 36 }
      );
      rowRects.push(rect);
    }
    rects.push(rowRects);
  }

  // Row N bottom <= Row N+1 top + 2px tolerance (catches shingled/crushed rows)
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows - 1; r++) {
      const upperBottom = rects[r][c].y + rects[r][c].height;
      const lowerTop = rects[r + 1][c].y;
      expect(
        upperBottom,
        `[${contextLabel}] Vertical overlap between card-slot-${r}-${c} (bottom=${upperBottom.toFixed(1)}) and card-slot-${r + 1}-${c} (top=${lowerTop.toFixed(1)})`
      ).toBeLessThanOrEqual(lowerTop + 2);
    }
  }

  // Col C right <= Col C+1 left + 2px tolerance
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const leftRight = rects[r][c].x + rects[r][c].width;
      const rightLeft = rects[r][c + 1].x;
      expect(
        leftRight,
        `[${contextLabel}] Horizontal overlap between card-slot-${r}-${c} (right=${leftRight.toFixed(1)}) and card-slot-${r}-${c + 1} (left=${rightLeft.toFixed(1)})`
      ).toBeLessThanOrEqual(rightLeft + 2);
    }
  }

  // Real non-forced click toggles card selection ring on and back off
  for (const [r, c] of clickSampleSlots) {
    const slot = page.getByTestId(`card-slot-${r}-${c}`);
    const ring = slot.getByTestId('card-selected-ring');
    const wasSelected = (await ring.count()) > 0;
    await slot.click();
    if (wasSelected) {
      await expect(ring, `[${contextLabel}] card-slot-${r}-${c} should deselect after real click`).toHaveCount(0);
      await slot.click();
      await expect(ring, `[${contextLabel}] card-slot-${r}-${c} should reselect after real click`).toBeVisible();
    } else {
      await expect(ring, `[${contextLabel}] card-slot-${r}-${c} should select after real click`).toBeVisible();
      await slot.click();
      await expect(ring, `[${contextLabel}] card-slot-${r}-${c} should deselect after second click`).toHaveCount(0);
    }
  }
}

const quietGuides = (page: Page) => page.addInitScript(() =>
  localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true })));

test.describe('Orientation Rotation & Viewport Resilience E2E', () => {
  test.describe.configure({ mode: 'serial' });

  test('1. A fight keeps its cards whole, apart and tappable through every turn of the phone', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = attachErrorCollector(page);
    await quietGuides(page);
    await page.setViewportSize({ width: VP.iphoneP.width, height: VP.iphoneP.height });
    await page.goto('/dev/lab?view=fight&floor=4&seed=7', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('card-slot-0-0')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1200);
    const rows = await page.locator('[data-testid^="card-slot-"][data-testid$="-0"]').count();
    await assertBoardCardsNonOverlappingAndClickable(page, rows, 3, `Fight @ ${VP.iphoneP.label}`);

    // A picked card stays picked.
    await page.getByTestId('card-slot-0-0').click();
    const ring = page.getByTestId('card-slot-0-0').getByTestId('card-selected-ring');
    await expect(ring).toBeVisible();
    for (const vp of [VP.iphoneL, VP.seP, VP.seL, VP.androidP, VP.androidL, VP.tabletL, VP.tabletP, VP.iphoneP]) {
      await rotateAndSettle(page, vp.width, vp.height, errors, `Fight @ ${vp.label}`);
      await expect(ring, `the pick survives the turn to ${vp.label}`).toBeVisible();
      await assertBoardCardsNonOverlappingAndClickable(page, rows, 3, `Fight @ ${vp.label}`);
      for (const id of ['lab-pause', 'lab-hint-btn', 'lab-open-build']) await assertControlInViewportAndHittable(page, page.getByTestId(id), `${id} @ ${vp.label}`);
    }
  });

  test('2. The Shop and the end of a climb keep their buttons in reach on a sideways phone', async ({ page }) => {
    test.setTimeout(150_000);
    const errors = attachErrorCollector(page);
    await quietGuides(page);
    for (const [url, button] of [['/dev/lab?view=shop&floor=5&seed=7', 'lab-shop-next-floor'], ['/dev/lab?view=defeat&floor=5&seed=7', 'lab-retry-floor'], ['/dev/lab?view=win&floor=3&seed=7', 'lab-win-next'], ['/dev/lab?view=foe&floor=4&seed=7', 'lab-foe-go']] as const) {
      await page.setViewportSize({ width: VP.seP.width, height: VP.seP.height });
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId(button)).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(1200);
      for (const vp of [VP.seL, VP.iphoneL, VP.seP]) {
        await rotateAndSettle(page, vp.width, vp.height, errors, `${button} @ ${vp.label}`);
        await scrollReachableAndAssertHittable(page, page.getByTestId(button), `${button} @ ${vp.label}`);
      }
    }
  });

  test('3. StyleStoreModal keeps Surprise Me! & Close inside viewport and clickable across 844x390 & 667x375', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const errors = attachErrorCollector(page);

    await page.setViewportSize({ width: VP.iphoneP.width, height: VP.iphoneP.height });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-style-store')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(300);

    await page.getByTestId('menu-style-store').click();
    await expect(page.getByTestId('style-store-modal')).toBeVisible({ timeout: 8_000 });

    // Rotate 390x844 -> 844x390 (previously crossed w>=820 wide layout & clipped Surprise offscreen)
    await rotateAndSettle(page, VP.iphoneL.width, VP.iphoneL.height, errors, 'StyleStore @ 844x390');
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('style-store-close'),
      'StyleStore close @ 844x390'
    );
    await scrollReachableAndAssertHittable(
      page,
      page.getByTestId('style-store-surprise'),
      'StyleStore surprise @ 844x390'
    );
    await (await resolveVisible(page.getByTestId('style-store-surprise'))).click();
    await page.waitForTimeout(200);

    // Rotate 844x390 -> 667x375
    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'StyleStore @ 667x375');
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('style-store-close'),
      'StyleStore close @ 667x375'
    );
    await scrollReachableAndAssertHittable(
      page,
      page.getByTestId('style-store-surprise'),
      'StyleStore surprise @ 667x375'
    );
    await (await resolveVisible(page.getByTestId('style-store-surprise'))).click();
    await page.waitForTimeout(200);

    // Real non-forced click on Close dismisses StyleStoreModal cleanly back to menu
    await page.getByTestId('style-store-close').click();
    await expect(page.getByTestId('style-store-modal')).toBeHidden({ timeout: 5_000 });
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('menu-style-store'),
      'Menu Style Store button post-close @ 667x375'
    );
  });
});
