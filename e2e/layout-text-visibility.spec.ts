import { expect, test, type Page } from '@playwright/test';
import { assertAllTextVisible } from './support/textVisible';

/** Every screen of the game shows all of its words, on the smallest phone, a usual one and a tablet. */
const SCREENS = [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 768, height: 1024 }] as const;
const KEY = 'trioevo-storage\\';

const PLACES: readonly [name: string, url: string, ready: string][] = [
  ['Fight', '/dev/lab?view=fight&floor=5&seed=7', 'lab-board-wrap'],
  ['Shop', '/dev/lab?view=shop&floor=5&seed=7', 'lab-shop-view'],
  ['Evolution', '/dev/lab?view=evo&floor=4&seed=7', 'lab-evo-window'],
  ['Loss', '/dev/lab?view=defeat&floor=5&seed=7', 'lab-end-build-btn'],
];

const calm = (page: Page) => page.addInitScript(prefix => {
  localStorage.setItem(`${prefix}spotlight_guides_v1`, JSON.stringify({ version: 1, seenIds: [], disabledAll: true }));
  localStorage.setItem(`${prefix}summit_progress`, JSON.stringify({ v: 1, demoDone: true, climbs: 2, lastHero: 'Corgi' }));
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
  });

  test(`fight, build, Shop, evolution and the end of a climb (${at})`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(size);
    await calm(page);
    for (const [name, url, ready] of PLACES) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId(ready)).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(1200);
      await assertAllTextVisible(page, `${name} ${at}`);
      if (name === 'Shop') {
        await page.getByTestId('lab-shop-build-btn').click();
        await expect(page.getByTestId('lab-build-drawer')).toBeVisible({ timeout: 10_000 });
        await page.waitForTimeout(600);
        await assertAllTextVisible(page, `Build ${at}`);
      }
    }
  });
}
