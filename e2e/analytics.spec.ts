import { test, expect } from '@playwright/test';

test.describe('TrioEvo PostHog game analytics E2E', () => {
  test.setTimeout(90_000);

  for (const vp of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 375, height: 667 },
  ]) {
    test(`/dev/analytics?source=simulated renders all 5 tabs & charts cleanly on ${vp.name}`, async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', err => pageErrors.push(err.message));

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dev/analytics?source=simulated');

      await expect(page.getByTestId('analytics-dashboard-root')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('analytics-retention-chart')).toBeVisible();

      await page.getByTestId('analytics-tab-funnel').click();
      await expect(page.getByTestId('analytics-funnel-chart')).toBeVisible();

      await page.getByTestId('analytics-tab-balance').click();
      await expect(page.getByTestId('analytics-balance-chart')).toBeVisible();
      await page.getByTestId('analytics-balance-fighters').click();
      await expect(page.getByText(/Fighters Balance/i)).toBeVisible();
      await page.getByTestId('analytics-balance-evolutions').click();
      await expect(page.getByText(/Evolutions Balance/i)).toBeVisible();

      await page.getByTestId('analytics-tab-enjoyment').click();
      await expect(page.getByTestId('analytics-enjoyment-chart')).toBeVisible();

      await page.getByTestId('analytics-tab-posthog').click();
      await expect(page.getByText(/Project 738615/i)).toBeVisible();

      // Verify zero unintended horizontal page overflow and zero uncaught runtime errors
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
      expect(pageErrors).toHaveLength(0);
    });
  }
});
