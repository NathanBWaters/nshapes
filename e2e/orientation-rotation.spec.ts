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
    rect.width,
    `[${label}] width ${rect.width.toFixed(1)}px is smaller than min ${minWidth}px`
  ).toBeGreaterThanOrEqual(minWidth);
  expect(
    rect.height,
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

interface ParsedPrismCard {
  idx: number;
  wild: boolean;
  number: number | null;
  color: string | null;
  shape: string | null;
}

async function findValidPrismTrio(page: Page, cardCount: number): Promise<[number, number, number] | null> {
  const COLOR_ALIAS: Record<string, string> = {
    orange: 'red',
    red: 'red',
    blue: 'green',
    teal: 'green',
    green: 'green',
    pink: 'purple',
    purple: 'purple',
  };
  const SHAPE_ALIAS: Record<string, string> = {
    circle: 'oval',
    oval: 'oval',
    bolt: 'squiggle',
    moon: 'squiggle',
    squiggle: 'squiggle',
    triangle: 'diamond',
    diamond: 'diamond',
  };

  const cards: ParsedPrismCard[] = [];
  for (let i = 0; i < cardCount; i++) {
    const label = (await page.getByTestId(`prism-card-${i}`).getAttribute('aria-label')) ?? '';
    const wild = /^Wild\b/i.test(label);
    const m = label.match(
      /^([123])\s+(orange|blue|pink|teal|red|green|purple)\s+(circle|bolt|moon|triangle|oval|squiggle|diamond)/i
    );
    cards.push({
      idx: i,
      wild,
      number: m ? Number(m[1]) : null,
      color: m ? (COLOR_ALIAS[m[2].toLowerCase()] ?? null) : null,
      shape: m ? (SHAPE_ALIAS[m[3].toLowerCase()] ?? null) : null,
    });
  }

  const traitOk = (vals: (string | number | null)[]): boolean => {
    const concrete = vals.filter((v): v is string | number => v !== null);
    if (concrete.length <= 2) return true;
    const [a, b, c] = concrete;
    return (a === b && b === c) || (a !== b && b !== c && a !== c);
  };

  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      for (let k = j + 1; k < cards.length; k++) {
        const trio = [cards[i], cards[j], cards[k]];
        if (
          traitOk(trio.map(x => (x.wild ? null : x.number))) &&
          traitOk(trio.map(x => (x.wild ? null : x.color))) &&
          traitOk(trio.map(x => (x.wild ? null : x.shape)))
        ) {
          return [i, j, k];
        }
      }
    }
  }
  return null;
}

test.describe('Orientation Rotation & Viewport Resilience E2E', () => {
  test.describe.configure({ mode: 'serial' });

  test('1. Adventure Fight (12-card 5-weapon 2-4 & 15-card 3-3) survives mobile/tablet rotations & rapid flips', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = attachErrorCollector(page);

    // ── Part A: 12-card 5-weapon fight (level 2-4) across P->L->P, L->P->L & rapid flips ──
    await page.setViewportSize({ width: VP.iphoneP.width, height: VP.iphoneP.height });
    await page.goto(
      '/dev/adventure?save=maxed&level=2-4&weapons=blast-powder,flint-spark,prismatic-ray,echo-stone,war-drum&intro=false&seed=4242',
      { waitUntil: 'domcontentloaded' }
    );
    await expect(page.getByTestId('run-stage')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('card-slot-0-0')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(350);

    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Adv 2-4 @ 390x844');

    // Keep card-slot-0-0 selected across rotation to prove state preservation
    await page.getByTestId('card-slot-0-0').click();
    await expect(page.getByTestId('card-slot-0-0').getByTestId('card-selected-ring')).toBeVisible();

    // Helper: if run-coach-banner is visible in compact landscape, confirm it stays wide & bounded inside run-stage
    // and never overlaps run-pause or run-foe-inspect (regression guard for narrow vertical-tower collapse).
    const assertCoachBubbleBounded = async (label: string) => {
      const coach = page.getByTestId('run-coach-banner');
      if (!(await coach.isVisible().catch(() => false))) return;
      const [coachBox, stageBox, pauseBox, foeBox] = await Promise.all([
        coach.boundingBox(),
        page.getByTestId('run-stage').boundingBox(),
        page.getByTestId('run-pause').boundingBox(),
        page.getByTestId('run-foe-inspect').boundingBox(),
      ]);
      expect(coachBox, `[${label}] run-coach-banner boundingBox`).not.toBeNull();
      expect(stageBox, `[${label}] run-stage boundingBox`).not.toBeNull();
      expect(
        coachBox!.width,
        `[${label}] run-coach-banner collapsed too narrow (${coachBox!.width.toFixed(1)}px)`
      ).toBeGreaterThanOrEqual(80);
      expect(
        coachBox!.y,
        `[${label}] run-coach-banner overflows above run-stage (${coachBox!.y.toFixed(1)} < ${stageBox!.y.toFixed(1)})`
      ).toBeGreaterThanOrEqual(stageBox!.y - 4);
      expect(
        coachBox!.y + coachBox!.height,
        `[${label}] run-coach-banner overflows below run-stage (${(coachBox!.y + coachBox!.height).toFixed(1)} > ${(stageBox!.y + stageBox!.height).toFixed(1)})`
      ).toBeLessThanOrEqual(stageBox!.y + stageBox!.height + 4);
      for (const [otherName, otherBox] of [
        ['run-pause', pauseBox],
        ['run-foe-inspect', foeBox],
      ] as const) {
        if (!otherBox) continue;
        const ox =
          Math.min(coachBox!.x + coachBox!.width, otherBox.x + otherBox.width) -
          Math.max(coachBox!.x, otherBox.x);
        const oy =
          Math.min(coachBox!.y + coachBox!.height, otherBox.y + otherBox.height) -
          Math.max(coachBox!.y, otherBox.y);
        expect(
          ox > 1 && oy > 1,
          `[${label}] run-coach-banner overlaps ${otherName} by ${ox.toFixed(1)}x${oy.toFixed(1)}px`
        ).toBe(false);
      }
    };

    // Rotate 390x844 -> 844x390 -> 667x375
    await rotateAndSettle(page, VP.iphoneL.width, VP.iphoneL.height, errors, 'Adv 2-4 P->L 844x390');
    await expect(
      page.getByTestId('card-slot-0-0').getByTestId('card-selected-ring'),
      'Card selection must survive portrait -> landscape rotation'
    ).toBeVisible();
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Adv 2-4 @ 844x390');
    await assertCoachBubbleBounded('Adv 2-4 @ 844x390');

    // Direct 844x390 -> 667x375 rotation (repro sequence for coach bubble collapse)
    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'Adv 2-4 844x390 -> 667x375');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Adv 2-4 @ 667x375 (from 844x390)');
    await assertCoachBubbleBounded('Adv 2-4 @ 667x375 (from 844x390)');

    // Rotate 667x375 -> 375x667 -> 667x375
    await rotateAndSettle(page, VP.seP.width, VP.seP.height, errors, 'Adv 2-4 -> 375x667');
    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'Adv 2-4 P->L 667x375');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Adv 2-4 @ 667x375');
    await assertCoachBubbleBounded('Adv 2-4 @ 667x375');

    // Rotate 667x375 -> 412x915 -> 915x412 (Android wide breakpoint)
    await rotateAndSettle(page, VP.androidP.width, VP.androidP.height, errors, 'Adv 2-4 -> 412x915');
    await rotateAndSettle(page, VP.androidL.width, VP.androidL.height, errors, 'Adv 2-4 P->L 915x412');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Adv 2-4 @ 915x412');

    // Header buttons & weapons must remain reachable and clickable without pushing header offscreen
    await assertControlInViewportAndHittable(page, page.getByTestId('run-pause'), 'Adv 2-4 @ 915x412 run-pause');
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('run-foe-inspect'),
      'Adv 2-4 @ 915x412 run-foe-inspect'
    );

    const blastBtn = page.getByTestId('wide-weapon-blast-powder').or(page.getByTestId('belt-blast-powder'));
    const warDrumBtn = page.getByTestId('wide-weapon-war-drum').or(page.getByTestId('belt-war-drum'));
    await scrollReachableAndAssertHittable(page, blastBtn, 'Adv 2-4 @ 915x412 blast-powder weapon');
    await scrollReachableAndAssertHittable(page, warDrumBtn, 'Adv 2-4 @ 915x412 war-drum weapon');

    // Real click on war-drum opens WeaponInspect and does NOT scroll header offscreen
    const visibleWarDrum = await resolveVisible(warDrumBtn);
    await visibleWarDrum.click();
    await expect(page.getByTestId('weapon-inspect-modal')).toBeVisible({ timeout: 5_000 });
    await scrollReachableAndAssertHittable(
      page,
      page.getByTestId('inspect-close'),
      'Adv 2-4 @ 915x412 inspect-close'
    );
    await page.getByTestId('inspect-close').click();
    await expect(page.getByTestId('weapon-inspect-modal')).toBeHidden({ timeout: 5_000 });

    // Confirm run-pause & run-foe-inspect stayed cleanly inside viewport (no y < 0 scroll jump)
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('run-pause'),
      'Adv 2-4 @ 915x412 run-pause post-weapon-tap'
    );
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('run-foe-inspect'),
      'Adv 2-4 @ 915x412 run-foe-inspect post-weapon-tap'
    );

    // Tablet L -> P -> L
    await rotateAndSettle(page, VP.tabletL.width, VP.tabletL.height, errors, 'Adv 2-4 -> 1024x768');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Adv 2-4 @ 1024x768');
    await rotateAndSettle(page, VP.tabletP.width, VP.tabletP.height, errors, 'Adv 2-4 L->P 768x1024');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Adv 2-4 @ 768x1024');
    await rotateAndSettle(page, VP.tabletL.width, VP.tabletL.height, errors, 'Adv 2-4 P->L 1024x768');

    // Rapid 4x P <-> L flips must leave zero stuck locks or broken hit targets
    for (let flip = 0; flip < 2; flip++) {
      await rotateAndSettle(page, VP.iphoneP.width, VP.iphoneP.height, errors, `Adv 2-4 rapid P #${flip}`, 60);
      await rotateAndSettle(page, VP.iphoneL.width, VP.iphoneL.height, errors, `Adv 2-4 rapid L #${flip}`, 60);
    }
    await rotateAndSettle(page, VP.iphoneP.width, VP.iphoneP.height, errors, 'Adv 2-4 post-rapid settle');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Adv 2-4 post-rapid @ 390x844');

    // ── Part B: 15-card 5-row board (level 3-3) across mobile landscape viewports ──
    await page.setViewportSize({ width: VP.iphoneP.width, height: VP.iphoneP.height });
    await page.goto(
      '/dev/adventure?save=maxed&level=3-3&weapons=blast-powder,flint-spark,prismatic-ray,echo-stone,war-drum&intro=false&seed=4242',
      { waitUntil: 'domcontentloaded' }
    );
    await expect(page.getByTestId('card-slot-4-2')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(350);

    await rotateAndSettle(page, VP.iphoneL.width, VP.iphoneL.height, errors, 'Adv 3-3 15-card @ 844x390');
    await assertBoardCardsNonOverlappingAndClickable(page, 5, 3, 'Adv 3-3 15-card @ 844x390');

    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'Adv 3-3 15-card @ 667x375');
    await assertBoardCardsNonOverlappingAndClickable(page, 5, 3, 'Adv 3-3 15-card @ 667x375');

    await rotateAndSettle(page, VP.androidL.width, VP.androidL.height, errors, 'Adv 3-3 15-card @ 915x412');
    await assertBoardCardsNonOverlappingAndClickable(page, 5, 3, 'Adv 3-3 15-card @ 915x412');

    await rotateAndSettle(page, VP.iphoneP.width, VP.iphoneP.height, errors, 'Adv 3-3 15-card back to 390x844');
    await assertBoardCardsNonOverlappingAndClickable(page, 5, 3, 'Adv 3-3 15-card @ 390x844');
  });

  test('2. Adventure In-Fight Modals (Pause, WeaponInspect) & Combat Spotlight Overlay work after rotation', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = attachErrorCollector(page);

    // ── Part A: Pause modal rotated P -> L (667x375, 844x390, 915x412) ──
    await page.setViewportSize({ width: VP.seP.width, height: VP.seP.height });
    await page.goto(
      '/dev/adventure?save=maxed&level=2-4&weapons=blast-powder,flint-spark,prismatic-ray,echo-stone,war-drum&intro=false&seed=4242',
      { waitUntil: 'domcontentloaded' }
    );
    await expect(page.getByTestId('run-pause')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(300);

    await page.getByTestId('run-pause').click();
    const resumeBtn = page
      .getByTestId('pause-resume')
      .or(page.getByRole('button', { name: /^Resume$/i }));
    const retreatBtn = page
      .getByTestId('retreat')
      .or(page.getByTestId('pause-retreat'))
      .or(page.getByRole('button', { name: /Retreat to map/i }));

    await expect(resumeBtn.first()).toBeVisible({ timeout: 5_000 });

    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'Pause modal @ 667x375');
    await scrollReachableAndAssertHittable(page, retreatBtn, 'Pause modal Retreat @ 667x375');
    await scrollReachableAndAssertHittable(page, resumeBtn, 'Pause modal Resume @ 667x375');

    await rotateAndSettle(page, VP.iphoneL.width, VP.iphoneL.height, errors, 'Pause modal @ 844x390');
    await scrollReachableAndAssertHittable(page, retreatBtn, 'Pause modal Retreat @ 844x390');

    await rotateAndSettle(page, VP.androidL.width, VP.androidL.height, errors, 'Pause modal @ 915x412');
    await scrollReachableAndAssertHittable(page, resumeBtn, 'Pause modal Resume @ 915x412');

    // Real non-forced click on Resume dismisses Pause modal cleanly
    await (await resolveVisible(resumeBtn)).click();
    await expect(resumeBtn.first()).toBeHidden({ timeout: 5_000 });
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('card-slot-0-0'),
      'Card hittable after Pause Resume'
    );

    // ── Part B: WeaponInspect modal rotated P -> L (667x375 & 844x390) ──
    await rotateAndSettle(page, VP.seP.width, VP.seP.height, errors, 'WeaponInspect prep @ 375x667');
    const beltWeapon = page.getByTestId('belt-blast-powder').or(page.getByTestId('wide-weapon-blast-powder'));
    await assertControlInViewportAndHittable(page, beltWeapon, 'Belt weapon @ 375x667');
    await (await resolveVisible(beltWeapon)).click();
    await expect(page.getByTestId('weapon-inspect-modal')).toBeVisible({ timeout: 5_000 });

    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'WeaponInspect @ 667x375');
    await scrollReachableAndAssertHittable(
      page,
      page.getByTestId('inspect-close'),
      'WeaponInspect inspect-close @ 667x375'
    );

    await rotateAndSettle(page, VP.iphoneL.width, VP.iphoneL.height, errors, 'WeaponInspect @ 844x390');
    await scrollReachableAndAssertHittable(
      page,
      page.getByTestId('inspect-close'),
      'WeaponInspect inspect-close @ 844x390'
    );

    // Real non-forced click dismisses WeaponInspect cleanly
    await page.getByTestId('inspect-close').click();
    await expect(page.getByTestId('weapon-inspect-modal')).toBeHidden({ timeout: 5_000 });

    // ── Part C: Live Combat Spotlight Overlay (`spotlight-next` / `spotlight-skip`) at 915x412 & 667x375 ──
    await page.setViewportSize({ width: VP.androidL.width, height: VP.androidL.height });
    await page.goto(
      '/dev/adventure?save=before:2-4&level=2-4&weapons=blast-powder&intro=false&autoplay=true&seed=4242',
      { waitUntil: 'domcontentloaded' }
    );
    await expect(page.getByTestId('run-pause')).toBeVisible({ timeout: 20_000 });

    // Open Pause -> verify toggle-effects is reachable in landscape & launch live Combat Spotlight guide
    await page.getByTestId('run-pause').click();
    const toggleEffects = page.getByTestId('toggle-effects');
    await scrollReachableAndAssertHittable(page, toggleEffects, 'Pause toggle-effects @ 915x412');
    const effectsLabel = (await toggleEffects.innerText()).trim();
    if (/Effects:\s*on/i.test(effectsLabel)) {
      await toggleEffects.click();
    }
    const pauseGuideBtn = page.getByTestId('pause-spotlight-guide');
    await scrollReachableAndAssertHittable(page, pauseGuideBtn, 'Pause spotlight guide @ 915x412');
    await pauseGuideBtn.click();

    const spotlightOverlay = page.getByTestId('spotlight-overlay');
    const spotlightNext = page.getByTestId('spotlight-next');
    const spotlightSkip = page.getByTestId('spotlight-skip');
    await expect(spotlightOverlay, 'Combat spotlight overlay should appear from Pause guide button').toBeVisible({
      timeout: 10_000,
    });

    // Must be inside viewport & hittable at 915x412 (never offscreen soft-lock)
    await scrollReachableAndAssertHittable(page, spotlightNext, 'Spotlight next @ 915x412');

    // Rotate while spotlight is open to 667x375 — still reachable & hittable!
    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'Combat spotlight @ 667x375');
    await scrollReachableAndAssertHittable(page, spotlightNext, 'Spotlight next @ 667x375');
    await scrollReachableAndAssertHittable(page, spotlightSkip, 'Spotlight skip @ 667x375');

    // Real non-forced click dismisses the combat spotlight cleanly
    await spotlightSkip.click();
    await expect(spotlightOverlay, 'Combat spotlight should dismiss after real click on spotlight-skip').toBeHidden({
      timeout: 5_000,
    });
  });

  test('3. Adventure LevelPreview (non-collapsed ScrollView) & StoryIntro (non-overlapping CTA) in 667x375', async ({
    page,
  }) => {
    test.setTimeout(75_000);
    const errors = attachErrorCollector(page);

    // ── Part A: LevelPreview rotated to 667x375 ──
    await page.setViewportSize({ width: VP.seP.width, height: VP.seP.height });
    await page.goto('/dev/adventure?save=before:2-4&intro=false', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('map-play-next')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(300);

    await page.getByTestId('map-play-next').click();
    await expect(page.getByTestId('preview-sheet-root')).toBeVisible({ timeout: 8_000 });
    await expect(page.getByTestId('preview-play')).toBeVisible({ timeout: 8_000 });

    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'LevelPreview @ 667x375');

    // Assert inner ScrollView did NOT collapse to 0px (must have >= 100px usable height)
    const maxScrollHeight = await page.getByTestId('preview-sheet-root').evaluate(root => {
      let bestClientHeight = 0;
      const all = root.querySelectorAll('*');
      for (const el of Array.from(all)) {
        const cs = getComputedStyle(el);
        if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') {
          if (el.clientHeight > bestClientHeight) {
            bestClientHeight = el.clientHeight;
          }
        }
      }
      return bestClientHeight;
    });
    expect(
      maxScrollHeight,
      `LevelPreview inner ScrollView collapsed in 667x375 landscape (clientHeight=${maxScrollHeight}px, expected >= 100px)`
    ).toBeGreaterThanOrEqual(100);

    // preview-play must be strictly in viewport, hittable, and launch the fight via real click
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('preview-play'),
      'LevelPreview preview-play @ 667x375'
    );
    await page.getByTestId('preview-play').click();
    await expect(page.getByTestId('run-stage')).toBeVisible({ timeout: 15_000 });

    // ── Part B: StoryIntro rotated to 667x375 ──
    await page.setViewportSize({ width: VP.seP.width, height: VP.seP.height });
    await page.goto('/dev/adventure?save=fresh', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('story-intro')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('story-next')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(700);

    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'StoryIntro @ 667x375');

    const nextRect = await assertControlInViewportAndHittable(
      page,
      page.getByTestId('story-next'),
      'StoryIntro story-next @ 667x375'
    );
    await assertControlInViewportAndHittable(
      page,
      page.getByTestId('story-skip'),
      'StoryIntro story-skip @ 667x375'
    );

    // Assert story-next button does NOT overlap any visible text inside story-body
    const overlaps = await page.evaluate(ctaTop => {
      const issues: string[] = [];
      const bodies = Array.from(document.querySelectorAll('[data-testid="story-body"]'));
      for (const body of bodies) {
        const bcs = getComputedStyle(body);
        if (bcs.display === 'none' || bcs.visibility === 'hidden' || parseFloat(bcs.opacity) < 0.05) {
          continue;
        }
        const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
          const text = (node.textContent ?? '').trim();
          if (!text || !node.parentElement) continue;
          const pcs = getComputedStyle(node.parentElement);
          if (pcs.display === 'none' || pcs.visibility === 'hidden' || parseFloat(pcs.opacity) < 0.05) {
            continue;
          }
          const range = document.createRange();
          range.selectNodeContents(node);
          const r = range.getBoundingClientRect();
          if (r.width <= 0.5 || r.height <= 0.5) continue;
          if (r.bottom > ctaTop + 2) {
            issues.push(
              `Story text "${text.slice(0, 48)}" bottom (${r.bottom.toFixed(1)}) overlaps story-next top (${ctaTop.toFixed(1)})`
            );
          }
        }
      }
      return issues;
    }, nextRect.y);
    expect(overlaps, 'StoryIntro text must not overlap story-next CTA in 667x375 landscape').toEqual([]);

    // Real non-forced clicks on story-next advance cleanly through beats into the opening fight
    for (let step = 0; step < 4; step++) {
      if (await page.getByTestId('run-stage').isVisible()) break;
      const nextBtn = page.getByTestId('story-next');
      if (await nextBtn.isVisible()) {
        await assertControlInViewportAndHittable(page, nextBtn, `StoryIntro story-next step ${step} @ 667x375`);
        await nextBtn.click();
        await page.waitForTimeout(350);
      }
    }
    await expect(page.getByTestId('run-stage')).toBeVisible({ timeout: 15_000 });
  });

  test('4. StyleStoreModal keeps Surprise Me! & Close inside viewport and clickable across 844x390 & 667x375', async ({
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

  test('5. Prism Deck (PrismPlayScreen + Pause Modal) keeps all 9 cards, actions & pause controls hittable in landscape', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = attachErrorCollector(page);

    await page.setViewportSize({ width: VP.seP.width, height: VP.seP.height });
    await page.goto('/dev/prism?seed=PLAYTEST42', { waitUntil: 'domcontentloaded' });

    // Skip tutorial if it opens on first launch
    const skipBtn = page.getByTestId('prism-tutorial-skip');
    if (await skipBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await skipBtn.click();
    }

    await expect(page.getByTestId('prism-start-run')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('prism-start-run').click();
    await expect(page.getByTestId('prism-play-blind')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('prism-play-blind').click();
    await expect(page.getByTestId('prism-card-0')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(350);

    const landscapeSpecs = [VP.seL, VP.iphoneL, VP.androidL];
    const prismTopBarIds = [
      'prism-open-deck',
      'prism-open-hands',
      'prism-toggle-blueprint',
      'prism-toggle-colorblind',
      'prism-toggle-audio',
      'prism-pause',
    ] as const;
    for (const vp of landscapeSpecs) {
      await rotateAndSettle(page, vp.width, vp.height, errors, `PrismPlay @ ${vp.label}`);

      // All 6 top-left utility controls must be in viewport, hittable via elementFromPoint,
      // and have ZERO pairwise bounding-box overlap (Deck/Hands vs Hint/CB/All/Menu regression guard).
      const topBarRects: { id: string; rect: { x: number; y: number; width: number; height: number } }[] = [];
      for (const id of prismTopBarIds) {
        const rect = await assertControlInViewportAndHittable(
          page,
          page.getByTestId(id),
          `PrismPlay @ ${vp.label} ${id}`,
          { minWidth: 28, minHeight: 24 }
        );
        topBarRects.push({ id, rect });
      }
      for (let a = 0; a < topBarRects.length; a++) {
        for (let b = a + 1; b < topBarRects.length; b++) {
          const ra = topBarRects[a].rect;
          const rb = topBarRects[b].rect;
          const overlapX = Math.min(ra.x + ra.width, rb.x + rb.width) - Math.max(ra.x, rb.x);
          const overlapY = Math.min(ra.y + ra.height, rb.y + rb.height) - Math.max(ra.y, rb.y);
          expect(
            overlapX > 1 && overlapY > 1,
            `[PrismPlay @ ${vp.label}] ${topBarRects[a].id} overlaps ${topBarRects[b].id} by ${overlapX.toFixed(1)}x${overlapY.toFixed(1)}px`
          ).toBe(false);
        }
      }

      // Every single card 0..8 must be strictly inside viewport and pass elementFromPoint
      // (catches bottom bar occluding Row 2/3 & 915x412 Row 3 bottom clipping)
      const cardRects: { x: number; y: number; width: number; height: number }[] = [];
      for (let i = 0; i < 9; i++) {
        const rect = await assertControlInViewportAndHittable(
          page,
          page.getByTestId(`prism-card-${i}`),
          `PrismPlay @ ${vp.label} prism-card-${i}`,
          { minWidth: 36, minHeight: 36 }
        );
        cardRects.push(rect);
      }

      // Verify zero pairwise overlap among all 9 cards
      for (let a = 0; a < cardRects.length; a++) {
        for (let b = a + 1; b < cardRects.length; b++) {
          const ra = cardRects[a];
          const rb = cardRects[b];
          const overlapX = Math.min(ra.x + ra.width, rb.x + rb.width) - Math.max(ra.x, rb.x);
          const overlapY = Math.min(ra.y + ra.height, rb.y + rb.height) - Math.max(ra.y, rb.y);
          expect(
            overlapX > 3 && overlapY > 3,
            `[PrismPlay @ ${vp.label}] prism-card-${a} overlaps prism-card-${b} by ${overlapX.toFixed(1)}x${overlapY.toFixed(1)}px`
          ).toBe(false);
        }
      }

      // Select a valid trio (or card 0 if none) so action bar buttons are enabled and hittable
      const trio = await findValidPrismTrio(page, 9);
      if (trio) {
        for (const idx of trio) {
          await page.getByTestId(`prism-card-${idx}`).click();
        }
        await assertControlInViewportAndHittable(
          page,
          page.getByTestId('prism-play-set'),
          `PrismPlay @ ${vp.label} prism-play-set`
        );
      } else {
        await page.getByTestId('prism-card-0').click();
      }

      await assertControlInViewportAndHittable(
        page,
        page.getByTestId('prism-discard'),
        `PrismPlay @ ${vp.label} prism-discard`
      );
      await assertControlInViewportAndHittable(
        page,
        page.getByTestId('prism-clear'),
        `PrismPlay @ ${vp.label} prism-clear`
      );

      // Real non-forced click on Clear resets selection back to (0/3)
      await page.getByTestId('prism-clear').click();
      await expect(page.getByTestId('prism-play-set')).toContainText('(0/3)');
    }

    // Rotate across 915x412 -> 412x915 -> 667x375 and test Pause Modal
    await rotateAndSettle(page, VP.androidP.width, VP.androidP.height, errors, 'PrismPlay -> 412x915');
    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'PrismPlay -> 667x375 for Pause');

    await assertControlInViewportAndHittable(page, page.getByTestId('prism-pause'), 'Prism pause button @ 667x375');
    await page.getByTestId('prism-pause').click();
    await expect(page.getByTestId('prism-pause-modal')).toBeVisible({ timeout: 5_000 });

    await scrollReachableAndAssertHittable(
      page,
      page.getByTestId('prism-pause-menu'),
      'Prism pause-menu @ 667x375'
    );
    await scrollReachableAndAssertHittable(
      page,
      page.getByTestId('prism-pause-resume'),
      'Prism pause-resume @ 667x375'
    );

    // Real non-forced click on Resume closes Prism Pause Modal cleanly
    await page.getByTestId('prism-pause-resume').click();
    await expect(page.getByTestId('prism-pause-modal')).toBeHidden({ timeout: 5_000 });
  });

  test('6. FreePlay Daily Mode toast does NOT occlude bottom-right card (card-slot-3-2) at 667x375', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const errors = attachErrorCollector(page);

    await page.setViewportSize({ width: VP.seL.width, height: VP.seL.height });
    await page.goto('/?mode=freeplay', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('freeplay-daily-launch')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(250);

    await scrollReachableAndAssertHittable(
      page,
      page.getByTestId('freeplay-daily-launch'),
      'FreePlay daily launch @ 667x375'
    );
    await page.getByTestId('freeplay-daily-launch').click();

    // Immediately verify bottom-right card is NOT occluded by the Daily Meadow Notification toast
    const cornerSlot = page.getByTestId('card-slot-3-2');
    await expect(cornerSlot).toBeVisible({ timeout: 10_000 });
    await assertControlInViewportAndHittable(
      page,
      cornerSlot,
      'FreePlay Daily card-slot-3-2 while toast visible @ 667x375',
      { minWidth: 36, minHeight: 36 }
    );

    // Real non-forced click selects card-slot-3-2 right through the Notification toast
    await cornerSlot.click();
    await expect(
      cornerSlot.getByTestId('card-selected-ring'),
      'FreePlay Daily card-slot-3-2 must toggle selection on real click while toast is shown'
    ).toBeVisible();
    await cornerSlot.click();
    await expect(cornerSlot.getByTestId('card-selected-ring')).toHaveCount(0);

    // Rotate L -> P -> L and confirm all 12 cards stay non-overlapping & clickable
    await rotateAndSettle(page, VP.seP.width, VP.seP.height, errors, 'FreePlay Daily L->P 375x667');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'FreePlay Daily @ 375x667');
    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'FreePlay Daily P->L 667x375');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'FreePlay Daily @ 667x375');
  });

  test('7. Starfall Summit (Spire) Combat keeps cards uncrushed & clickable across 390x844 -> 844x390 -> 390x844', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const errors = attachErrorCollector(page);

    await page.setViewportSize({ width: VP.iphoneP.width, height: VP.iphoneP.height });
    await page.goto('/dev/spire?start=true&fight=true&seed=24', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('run-stage')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('card-slot-0-0')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(350);

    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Spire Combat @ 390x844');

    // Keep card-slot-0-0 selected across rotation
    await page.getByTestId('card-slot-0-0').click();
    await expect(page.getByTestId('card-slot-0-0').getByTestId('card-selected-ring')).toBeVisible();

    // Rotate 390x844 -> 844x390
    await rotateAndSettle(page, VP.iphoneL.width, VP.iphoneL.height, errors, 'Spire Combat P->L 844x390');
    await expect(
      page.getByTestId('card-slot-0-0').getByTestId('card-selected-ring'),
      'Spire Combat card selection must survive portrait -> landscape rotation'
    ).toBeVisible();
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Spire Combat @ 844x390');

    // Rotate 844x390 -> 667x375 -> 390x844
    await rotateAndSettle(page, VP.seL.width, VP.seL.height, errors, 'Spire Combat @ 667x375');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Spire Combat @ 667x375');

    await rotateAndSettle(page, VP.iphoneP.width, VP.iphoneP.height, errors, 'Spire Combat L->P 390x844');
    await assertBoardCardsNonOverlappingAndClickable(page, 4, 3, 'Spire Combat back @ 390x844');
  });
});
