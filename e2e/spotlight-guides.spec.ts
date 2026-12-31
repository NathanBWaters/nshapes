import { test, expect, type Page } from '@playwright/test';

const MOBILE_VIEWPORT = { width: 375, height: 667 };

function attachErrorGuard(page: Page): () => void {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignore unrelated favicon/dev-server noise if any
      if (!txt.includes('favicon')) errors.push(`console.error: ${txt}`);
    }
  });
  return () => {
    expect(errors, `Unexpected runtime errors:\n${errors.join('\n')}`).toEqual([]);
  };
}

test.describe('Spotlight Coach — Just-in-Time Guided Learning E2E', () => {
  test.use({ viewport: MOBILE_VIEWPORT });

  test('Studio sandbox: the Shop guide, a one-step guide, and one in a fight', async ({ page }) => {
    const assertNoErrors = attachErrorGuard(page);

    await page.goto('/dev/spotlight', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('dev-spotlight-studio')).toBeVisible({ timeout: 20000 });

    // 1. The Shop guide: it says what to do, and can be skipped
    await page.getByTestId('sandbox-launch-shop').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('spotlight-cutout')).toBeVisible();
    await expect(page.getByTestId('spotlight-focus-ring')).toBeVisible();
    await expect(page.getByText('Tap a card to buy it!')).toBeVisible();

    await page.getByTestId('spotlight-skip').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });
    await expect(page.getByText(/CATALOG \(1\/\d+ SEEN/)).toBeVisible();

    // 2. One card and one button
    await page.getByTestId('sandbox-launch-menu').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('You can try again!')).toBeVisible();
    await page.getByTestId('spotlight-next').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });

    // The button underneath works freely once dismissed
    await page.getByTestId('sandbox-interactive-btn').click();
    await expect(page.getByText(/tapped 1×/)).toBeVisible({ timeout: 3000 });

    // 3. Everything but the lit card is dark, and one tap ends it
    await page.getByTestId('sandbox-launch-marked').click();
    await expect(page.getByTestId('spotlight-dialogue')).toContainText('Match this marked card!', { timeout: 5000 });
    await expect(page.getByTestId('spotlight-dialogue').getByRole('button')).toHaveCount(1);
    await page.getByTestId('spotlight-next').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });

    assertNoErrors();
  });

  test('Main Menu Options exposes Guided Spotlights toggle and Reset button', async ({ page }) => {
    const assertNoErrors = attachErrorGuard(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('menu-options').click({ timeout: 20000 });

    const toggle = page.getByTestId('options-spotlight-guides-toggle');
    await expect(toggle).toBeVisible({ timeout: 5000 });
    await expect(toggle).toContainText('ON');

    await toggle.click();
    await expect(toggle).toContainText('OFF');

    await toggle.click();
    await expect(toggle).toContainText('ON');

    await expect(page.getByTestId('options-spotlight-guides-reset')).toBeVisible();

    assertNoErrors();
  });
});
