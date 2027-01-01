import { expect, test, type Page } from '@playwright/test';
import { assertAllTextVisible, assertNothingScrolls } from './support/textVisible';

/** Every screen of the game shows all of its words, on the smallest phone, a usual one and a tablet. */
const SCREENS = [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 768, height: 1024 }] as const;
const KEY = 'trioevo-storage\\';

const PLACES: readonly [name: string, url: string, ready: string][] = [
  ['Fight', '/dev/lab?view=fight&floor=5&seed=7', 'lab-board-wrap'],
  ['Shop', '/dev/lab?view=shop&floor=5&seed=7', 'lab-shop-view'],
  // Three of the tallest cards there are, with a price in hearts beside each.
  ['Shop with tall cards', '/dev/lab?view=shop&floor=3&seed=10', 'lab-shop-view'],
  ['Shop with a Set to look for', '/dev/lab?view=shop&floor=8&seed=5', 'lab-shop-view'],
  ['Treasure chest', '/dev/lab?view=chest-reveal&chest=4&seed=3', 'lab-treasure-skip'],
  ['Floor won', '/dev/lab?view=win&floor=3&seed=7', 'lab-win-screen'],
  ['Floor won, much stronger', '/dev/lab?view=win&floor=5&seed=2', 'lab-win-screen'],
  ['Next foe', '/dev/lab?view=foe&floor=4&seed=7', 'lab-foe-intro'],
  ['Next foes', '/dev/lab?view=foe&floor=18&seed=19', 'lab-foe-squad'],
  ['Evolution', '/dev/lab?view=evo&floor=4&seed=7', 'lab-evo-window'],
  ['Loss', '/dev/lab?view=defeat&floor=5&seed=7', 'lab-defeat-screen'],
  ['Win', '/dev/lab?view=victory&seed=7', 'lab-victory-screen'],
];

const calm = (page: Page) => page.addInitScript(prefix => {
  localStorage.setItem(`${prefix}spotlight_guides_v1`, JSON.stringify({ version: 1, seenIds: [], disabledAll: true }));
  localStorage.setItem(`${prefix}summit_progress`, JSON.stringify({ v: 1, demoDone: true, climbs: 2, heroes: ['Corgi'], lastHero: 'Corgi' }));
}, KEY);

for (const size of SCREENS) {
  const at = `${size.width}×${size.height}`;

  test(`menu, settings, wardrobe and picking a hero (${at})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await calm(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(500);
    await assertAllTextVisible(page, `Main menu ${at}`);

    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    await assertAllTextVisible(page, `Settings ${at}`);
    await page.getByTestId('options-close').click();
    await expect(page.getByTestId('settings-sheet')).toHaveCount(0);

    await page.getByTestId('menu-style-store').click();
    await expect(page.getByTestId('style-store-close')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(600);
    await assertAllTextVisible(page, `Wardrobe ${at}`);
    await page.getByTestId('style-store-close').click();
    await expect(page.getByTestId('style-store-close')).toHaveCount(0);

    await page.getByTestId('menu-start').click();
    await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);
    await assertAllTextVisible(page, `Pick a hero ${at}`);
    await assertNothingScrolls(page, `Pick a hero ${at}`);
    await page.getByTestId('lab-hero-more').click();
    await expect(page.getByTestId('lab-hero-card')).toBeVisible();
    await page.waitForTimeout(500);
    await assertAllTextVisible(page, `About a hero ${at}`);
    await page.getByTestId('lab-hero-card-close').click();
    await page.getByTestId('lab-start-run').click();
    await expect(page.getByTestId('lab-difficulty-screen')).toBeVisible();
    await page.waitForTimeout(500);
    await assertAllTextVisible(page, `How hard ${at}`);
    await assertNothingScrolls(page, `How hard ${at}`);
  });

  test(`fight, build, Shop, evolution and the end of a climb (${at})`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(size);
    await calm(page);
    for (const [name, url, ready] of PLACES) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId(ready)).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(name === 'Treasure chest' ? 2600 : 1200);
      await assertAllTextVisible(page, `${name} ${at}`);
      await assertNothingScrolls(page, `${name} ${at}`);
      if (name === 'Shop') {
        await page.getByTestId('lab-shop-build-btn').click();
        await expect(page.getByTestId('lab-build-drawer')).toBeVisible({ timeout: 10_000 });
        await page.waitForTimeout(600);
        await assertAllTextVisible(page, `Build ${at}`);
        await page.getByTestId('lab-drawer-close').click();
        await page.getByTestId('lab-shop-why-0').click();
        await expect(page.getByTestId('lab-item-demo')).toBeVisible({ timeout: 10_000 });
        await page.waitForTimeout(600);
        await assertAllTextVisible(page, `About an item ${at}`);
        await page.getByTestId('lab-item-explain-got-it').click();
        await expect(page.getByTestId('lab-item-explain')).toBeHidden({ timeout: 5_000 });
      }
    }
  });

  test(`Auto Buy, while it shops and when it is done (${at})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await calm(page);
    await page.goto('/dev/lab?view=shop&floor=5&seed=7&fighter=Panda', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('lab-shop-auto-buy').click({ timeout: 60_000 });
    await expect(page.getByTestId('lab-stall-note')).toBeVisible({ timeout: 5_000 });
    await assertNothingScrolls(page, `Auto Buy at work ${at}`);
    await expect(page.getByTestId('lab-stall-note-done')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);
    await assertAllTextVisible(page, `Auto Buy done ${at}`);
    await assertNothingScrolls(page, `Auto Buy done ${at}`);
  });

  test(`a new trait's lesson (${at})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await page.goto('/dev/lab?view=shop&floor=2&seed=7&learn=true', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('spotlight-skip').click({ timeout: 60_000 });
    await page.getByTestId('lab-shop-next-floor').click();
    for (const [step, ready, next] of [['examples', 'lab-lesson-go', 'lab-lesson-go'], ['question', 'lab-quiz-yes', 'lab-quiz-yes'], ['answer', 'lab-quiz-next', '']] as const) {
      await expect(page.getByTestId(ready)).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(900);
      await assertAllTextVisible(page, `Lesson, ${step} ${at}`);
      await assertNothingScrolls(page, `Lesson, ${step} ${at}`);
      if (next) await page.getByTestId(next).click();
    }
  });
}
