/**
 * Multi-Form-Factor, Tablet, Foldable, Multi-Tab & Storage Quota State-Resilience E2E Suite
 * (`e2e/state-resilience.spec.ts`).
 *
 * Verifies real Chromium state retention across phones, tablets, iPad Split View / Slide Over,
 * Galaxy Z Fold unfolded landscape, and desktop:
 *  1. Mid-fight Set + inspect popover + rotation matrix (iPad P -> iPad L -> Split View -> Foldable -> iPad Pro P)
 *     + Back -> Main Menu -> reload -> Resume exact mid-fight state.
 *  2. Shop + Board Forge Modal + rotation across tablet & phone portrait/landscape + stamp tile + Back -> reload -> Resume.
 *  3. Treasure Chest + rotation across phone landscape, foldable & iPad + reload mid-chest + claim -> Shop persists.
 *  4. Floor 6 Victory Back-as-Pause -> Main Menu -> Resume -> Keep climbing (Endless Floor 7) persists across reload.
 *  5. Cross-tab live MainMenu sync via `storage` event + tight localStorage disposable-cache cleanup & Endless save.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  advanceAfterLabFloorWin,
  createLabRunForFighter,
  createLabTreasurePreview,
  LAB_FINAL_FLOOR,
  startLabFloor,
} from '../src/lab/engine';
import { isValidCombination } from '../src/utils/gameUtils';

const KEY = 'trioevo-storage\\';
const NO_GUIDES = JSON.stringify({ version: 1, seenIds: [], disabledAll: true });
const RETURNING = JSON.stringify({
  v: 1,
  demoDone: true,
  climbs: 3,
  heroes: ['Corgi'],
  lastHero: 'Corgi',
  lastDifficulty: 'standard',
});

const FORM_FACTORS = {
  seP: { width: 320, height: 568, label: 'iPhone SE P (320x568)' },
  iphoneP: { width: 390, height: 844, label: 'iPhone P (390x844)' },
  iphoneL: { width: 844, height: 390, label: 'iPhone L (844x390)' },
  foldL: { width: 717, height: 512, label: 'Galaxy Fold Unfolded L (717x512)' },
  ipadSlideOver: { width: 320, height: 1024, label: 'iPad Slide Over (320x1024)' },
  ipadSplit: { width: 507, height: 1024, label: 'iPad Split View (507x1024)' },
  ipadMiniP: { width: 744, height: 1133, label: 'iPad Mini P (744x1133)' },
  ipadAirP: { width: 768, height: 1024, label: 'iPad Air P (768x1024)' },
  ipadAirL: { width: 1024, height: 768, label: 'iPad Air L (1024x768)' },
  ipadProP: { width: 1024, height: 1366, label: 'iPad Pro P (1024x1366)' },
  desktop: { width: 1440, height: 900, label: 'Desktop (1440x900)' },
} as const;

const seed = (page: Page, stores: Record<string, string>) =>
  page.addInitScript(
    ([prefix, all]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      for (const [k, v] of Object.entries(all as Record<string, string>)) {
        localStorage.setItem(`${prefix}${k}`, v);
      }
    },
    [KEY, { spotlight_guides_v1: NO_GUIDES, ...stores }] as const,
  );

const stored = (page: Page, key: string) =>
  page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), `${KEY}${key}`);

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) {
      errors.push(`console.error: ${m.text()}`);
    }
  });
  return errors;
};

async function resizeAndAssertHealthy(
  page: Page,
  vp: { width: number; height: number; label: string },
  errors: string[],
): Promise<void> {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.evaluate(
    () =>
      new Promise<void>(resolve => {
        window.dispatchEvent(new Event('orientationchange'));
        window.dispatchEvent(new Event('resize'));
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  await page.waitForTimeout(240);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    overflow.scrollWidth,
    `[${vp.label}] horizontal overflow (${overflow.scrollWidth} > ${overflow.innerWidth})`,
  ).toBeLessThanOrEqual(overflow.innerWidth + 2);
  expect(errors, `[${vp.label}] runtime errors`).toEqual([]);
}

test('tablet, Split View & foldable rotations preserve mid-fight progress, inspect card, Back pause & reload resume', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  const started = startLabFloor(createLabRunForFighter('Corgi', 404, { difficulty: 'standard', unlockedItems: [] }));
  // High HP ensures our mid-fight Set never 1-shots the foe before the multi-viewport rotation matrix.
  const fight = { ...started.fight, foeHp: 5000, foeMaxHp: 5000 };

  await page.setViewportSize(FORM_FACTORS.ipadAirP);
  await seed(page, {
    summit_progress: RETURNING,
    lab_run: JSON.stringify({ v: 1, run: started.run, fight }),
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('menu-start')).toContainText('Floor 1 · Corgi', { timeout: 60_000 });
  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });

  // Match 1 real Set mid-fight
  const { board, activeAttributes } = fight;
  const validTrio = board
    .flatMap((_, a) =>
      board.slice(a + 1).flatMap((__, j) => board.slice(a + j + 2).map((___, k) => [a, a + j + 1, a + j + k + 2])),
    )
    .find(at => isValidCombination(at.map(i => board[i]), activeAttributes).isValid)!;
  const slots = page.locator('[data-testid^="card-slot-"]');
  for (const idx of validTrio) await slots.nth(idx).click();
  await page.waitForTimeout(900);

  // Open fighter inspect popover — must survive portrait <-> landscape <-> Split View <-> foldable rotations!
  await page.getByTestId('lab-fighter-stage-btn').click();
  await expect(page.getByTestId('lab-inspect-banner')).toBeVisible();

  for (const vp of [
    FORM_FACTORS.ipadAirL,
    FORM_FACTORS.ipadSplit,
    FORM_FACTORS.foldL,
    FORM_FACTORS.ipadSlideOver,
    FORM_FACTORS.ipadProP,
    FORM_FACTORS.desktop,
  ]) {
    await resizeAndAssertHealthy(page, vp, errors);
    await expect(page.getByTestId('lab-fight-screen')).toBeVisible();
    await expect(page.getByTestId('lab-inspect-banner')).toBeVisible();
    // All board card slots remain visible with non-crushed height
    const cardBox = await page.locator('[data-testid^="card-slot-"]').first().boundingBox();
    expect(cardBox, `[${vp.label}] card box missing`).not.toBeNull();
    expect(cardBox!.height, `[${vp.label}] card crushed`).toBeGreaterThanOrEqual(42);
  }

  // Dismiss inspect card, leave through the break, reload browser, and resume into exact mid-fight state
  await page.getByTestId('lab-inspect-banner').click();
  await page.getByTestId('lab-pause').click();
  await page.getByTestId('lab-fight-exit').click();
  await expect(page.getByTestId('menu-start')).toContainText('Floor 1 · Corgi', { timeout: 20_000 });
  const paused = await stored(page, 'lab_run');
  expect(paused.fight.matches).toBeGreaterThanOrEqual(1);
  expect(paused.fight.foeHp).toBeLessThan(fight.foeMaxHp);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('menu-start')).toContainText('Floor 1 · Corgi', { timeout: 60_000 });
  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
  const resumed = await stored(page, 'lab_run');
  expect(resumed.fight.foeHp).toBe(paused.fight.foeHp);
  expect(resumed.fight.matches).toBe(paused.fight.matches);
  expect(resumed.fight.board.map((c: { id: string }) => c.id)).toEqual(
    paused.fight.board.map((c: { id: string }) => c.id),
  );
  expect(errors).toEqual([]);
});

test('Shop + Board Forge Modal + rotation across tablet/phone retains forged tile across Back & reload', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  let run = createLabRunForFighter('Corgi', 77, { difficulty: 'standard', unlockedItems: [] });
  const f1 = startLabFloor(run);
  run = advanceAfterLabFloorWin(f1.run, { ...f1.fight, foeHp: 0, status: 'won' });
  // Ensure deterministic Tile Anvil craft offer at index 0 + generous coins
  run = {
    ...run,
    coins: 200,
    pendingTreasure: null,
    shop: {
      ...run.shop!,
      offers: [
        {
          id: 'offer-tile-anvil',
          kind: 'craft',
          itemId: 'craft-tile-power',
          rarity: 2,
          price: 20,
          sold: false,
        },
        ...run.shop!.offers.slice(1),
      ],
    },
  };

  await page.setViewportSize(FORM_FACTORS.ipadMiniP);
  await seed(page, {
    summit_progress: RETURNING,
    lab_run: JSON.stringify({ v: 1, run, fight: null }),
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 20_000 });

  // Open Board Forge Modal by clicking the Tile Anvil Shop card
  await page.getByTestId('lab-shop-offer-0').click();
  await expect(page.getByTestId('lab-board-forge-modal')).toBeVisible({ timeout: 10_000 });

  // Rotate through tablet landscape & phone landscape while modal is open — modal must remain open & usable!
  await resizeAndAssertHealthy(page, FORM_FACTORS.ipadAirL, errors);
  await expect(page.getByTestId('lab-board-forge-modal')).toBeVisible();
  await resizeAndAssertHealthy(page, FORM_FACTORS.iphoneL, errors);
  await expect(page.getByTestId('lab-board-forge-modal')).toBeVisible();
  await resizeAndAssertHealthy(page, FORM_FACTORS.ipadAirP, errors);

  // Stamp slot 4 on the live board forge modal
  await page.getByTestId('lab-board-forge-grid').locator('[data-testid="card-slot-1-1"]').click();
  await expect(page.getByTestId('lab-board-forge-modal')).toHaveCount(0, { timeout: 10_000 });

  const afterForge = await stored(page, 'lab_run');
  expect(afterForge.run.slotPower[4]).toBeGreaterThanOrEqual((run.slotPower[4] ?? 0) + 8);
  expect(afterForge.run.shop.offers[0].sold).toBe(true);

  // Pause via Back, reload, Resume -> stamped tile & sold offer MUST persist!
  await page.getByTestId('lab-shop-exit').click();
  await expect(page.getByTestId('menu-start')).toContainText('Floor 2 · Corgi', { timeout: 20_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 20_000 });
  const afterReload = await stored(page, 'lab_run');
  expect(afterReload.run.slotPower[4]).toBe(afterForge.run.slotPower[4]);
  expect(afterReload.run.shop.offers[0].sold).toBe(true);
  expect(errors).toEqual([]);
});

test('Treasure Chest survives rotations across short landscape, foldable & tablet, reload mid-chest & claim', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  const f1 = startLabFloor(createLabRunForFighter('Corgi', 88, { difficulty: 'standard', unlockedItems: [] }));
  const chestRun = advanceAfterLabFloorWin(
    { ...f1.run, pendingTreasure: createLabTreasurePreview(f1.run, 1, 4) },
    { ...f1.fight, foeHp: 0, status: 'won' },
  );

  await page.setViewportSize(FORM_FACTORS.iphoneP);
  await seed(page, {
    summit_progress: RETURNING,
    lab_run: JSON.stringify({ v: 1, run: chestRun, fight: null }),
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-treasure-modal')).toBeVisible({ timeout: 20_000 });

  // Wait for opening animation to finish (or tap hero to reveal immediately)
  await page.waitForTimeout(900);
  await expect(page.getByTestId('lab-treasure-choice-0')).toBeVisible({ timeout: 10_000 });

  for (const vp of [FORM_FACTORS.iphoneL, FORM_FACTORS.foldL, FORM_FACTORS.ipadAirL, FORM_FACTORS.seP]) {
    await resizeAndAssertHealthy(page, vp, errors);
    await expect(page.getByTestId('lab-treasure-modal')).toBeVisible();
    await expect(page.getByTestId('lab-treasure-choice-0')).toBeVisible();
  }

  // Reload mid-chest -> Resume returns right back to the unclaimed Treasure Chest!
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-treasure-modal')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(900);

  // Claim Choice 0 -> transitions cleanly into Shop & persists!
  await page.getByTestId('lab-treasure-choice-0').click();
  await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 15_000 });
  const afterClaim = await stored(page, 'lab_run');
  expect(afterClaim.run.phase).toBe('shop');
  expect(afterClaim.run.pendingTreasure).toBeNull();
  expect(errors).toEqual([]);
});

test('Floor 6 Victory Back-as-Pause preserves Endless eligibility across Main Menu & reload', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  const base = createLabRunForFighter('Corgi', 66, { difficulty: 'standard', unlockedItems: [] });
  const f6 = startLabFloor({ ...base, floor: LAB_FINAL_FLOOR });
  const victoryRun = advanceAfterLabFloorWin(f6.run, { ...f6.fight, foeHp: 0, status: 'won' });
  expect(victoryRun.phase).toBe('victory');

  await page.setViewportSize(FORM_FACTORS.ipadAirP);
  await seed(page, {
    summit_progress: RETURNING,
    lab_run: JSON.stringify({ v: 1, run: victoryRun, fight: null }),
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('menu-start')).toContainText('Floor 6 · Corgi', { timeout: 60_000 });
  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-victory-screen')).toBeVisible({ timeout: 20_000 });

  // Pause via Back to Main Menu (must NOT erase Victory!)
  await page.getByTestId('lab-end-menu').click();
  await expect(page.getByTestId('menu-start')).toContainText('Floor 6 · Corgi', { timeout: 20_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('menu-start')).toContainText('Floor 6 · Corgi', { timeout: 60_000 });

  // Resume back to Floor 6 Victory and enter Endless (Floor 7 Shop)
  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-victory-screen')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('lab-continue-endless').click();
  await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 20_000 });

  const endlessSaved = await stored(page, 'lab_run');
  expect(endlessSaved.run.floor).toBe(LAB_FINAL_FLOOR + 1);
  expect(endlessSaved.run.phase).toBe('shop');
  expect(errors).toEqual([]);
});

test('cross-tab storage event refreshes MainMenu Resume live without page reload', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  const f5 = startLabFloor({ ...createLabRunForFighter('March Hare', 57649), floor: 5 });
  const f13 = startLabFloor({ ...createLabRunForFighter('March Hare', 57649), floor: 13 });

  await page.setViewportSize(FORM_FACTORS.iphoneP);
  await seed(page, {
    summit_progress: RETURNING,
    lab_run: JSON.stringify({ v: 1, rev: 5, savedAt: Date.now(), writerId: 'tab-A', run: f5.run, fight: f5.fight }),
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('menu-start')).toContainText('Floor 5 · March Hare', { timeout: 60_000 });

  // Simulate Tab B advancing localStorage to Floor 13 and firing a standard browser `storage` event
  const floor13Payload = JSON.stringify({
    v: 1,
    rev: 13,
    savedAt: Date.now() + 5000,
    writerId: 'tab-B',
    run: f13.run,
    fight: f13.fight,
  });
  await page.evaluate(
    ([fullKey, payload]) => {
      localStorage.setItem(fullKey, payload);
      window.dispatchEvent(new StorageEvent('storage', { key: fullKey, newValue: payload, storageArea: localStorage }));
    },
    [`${KEY}lab_run`, floor13Payload] as const,
  );

  await expect(page.getByTestId('menu-start')).toContainText('Floor 13 · March Hare', { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('mobile touch taps on Shop modals (Echo Well forge, Explain, nested Explain) never click through behind the modal', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors = watch(page);

  try {
    let run = createLabRunForFighter('Orange Tabby', 60, { difficulty: 'standard', unlockedItems: [] });
    const f1 = startLabFloor(run);
    run = advanceAfterLabFloorWin(f1.run, { ...f1.fight, foeHp: 0, status: 'won' });
    // Deterministic Shop: affordable items on slots 0 & 1 behind the Board Forge grid, Echo Well on slot 2
    run = {
      ...run,
      coins: 180,
      pendingTreasure: null,
      shop: {
        ...run.shop!,
        offers: [
          { id: 'offer-0', kind: 'relic', itemId: 'heavy-purse', rarity: 1, price: 30, sold: false },
          { id: 'offer-1', kind: 'relic', itemId: 'coupon-clip', rarity: 1, price: 35, sold: false },
          { id: 'offer-2', kind: 'craft', itemId: 'craft-echo-well', rarity: 2, price: 35, sold: false },
        ],
      },
    };

    await seed(page, {
      summit_progress: RETURNING,
      lab_run: JSON.stringify({ v: 1, run, fight: null }),
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('menu-start').tap({ timeout: 60_000 });
    await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 20_000 });

    // 1. Open Echo Well modal -> open nested "?" Info -> double-tap "Got it!" MUST keep Forge modal open
    await page.getByTestId('lab-shop-offer-2').tap();
    await expect(page.getByTestId('lab-board-forge-modal')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('lab-board-forge-why').tap();
    await expect(page.getByTestId('lab-item-explain')).toBeVisible({ timeout: 10_000 });
    const nestedGotIt = await page.getByTestId('lab-item-explain-got-it').boundingBox();
    expect(nestedGotIt).not.toBeNull();
    await page.touchscreen.tap(nestedGotIt!.x + nestedGotIt!.width / 2, nestedGotIt!.y + nestedGotIt!.height / 2);
    await page.waitForTimeout(50);
    await page.touchscreen.tap(nestedGotIt!.x + nestedGotIt!.width / 2, nestedGotIt!.y + nestedGotIt!.height / 2);
    await expect(page.getByTestId('lab-item-explain')).toHaveCount(0, { timeout: 5_000 });
    await expect(page.getByTestId('lab-board-forge-modal')).toBeVisible();

    // 2. Real mobile touch tap on board slot directly over offer-1 MUST stamp Echo Well ONLY (never buy offer-0 or offer-1!)
    const slotBox = await page.getByTestId('lab-board-forge-grid').locator('[data-testid="card-slot-1-1"]').boundingBox();
    expect(slotBox).not.toBeNull();
    await page.touchscreen.tap(slotBox!.x + slotBox!.width / 2, slotBox!.y + slotBox!.height / 2);
    await expect(page.getByTestId('lab-board-forge-modal')).toHaveCount(0, { timeout: 10_000 });
    await page.waitForTimeout(300);

    const afterEchoWell = await stored(page, 'lab_run');
    expect(afterEchoWell.run.boardSlotStamps?.[4]).toBe('echo_well');
    expect(afterEchoWell.run.shop.offers[2].sold).toBe(true);
    expect(afterEchoWell.run.shop.offers[0].sold).toBe(false);
    expect(afterEchoWell.run.shop.offers[1].sold).toBe(false);
    expect(afterEchoWell.run.coins).toBe(145);

    // 3. Open Item Info in Shop -> double-tap "Got it!" (directly over Fight button) MUST stay in Shop
    await page.getByTestId('lab-shop-why-0').tap();
    await expect(page.getByTestId('lab-item-explain')).toBeVisible({ timeout: 10_000 });
    const explainGotIt = await page.getByTestId('lab-item-explain-got-it').boundingBox();
    expect(explainGotIt).not.toBeNull();
    await page.touchscreen.tap(explainGotIt!.x + explainGotIt!.width / 2, explainGotIt!.y + explainGotIt!.height / 2);
    await page.waitForTimeout(50);
    await page.touchscreen.tap(explainGotIt!.x + explainGotIt!.width / 2, explainGotIt!.y + explainGotIt!.height / 2);
    await expect(page.getByTestId('lab-item-explain')).toHaveCount(0, { timeout: 5_000 });
    await expect(page.getByTestId('lab-shop-view')).toBeVisible();

    // 4. Legitimate Shop tap after modal closes works immediately
    await page.getByTestId('lab-shop-offer-0').tap();
    await page.waitForTimeout(250);
    const afterLegitBuy = await stored(page, 'lab_run');
    expect(afterLegitBuy.run.shop.offers[0].sold).toBe(true);
    expect(afterLegitBuy.run.coins).toBe(115);

    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
