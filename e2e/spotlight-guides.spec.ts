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

  test('Studio sandbox: Combat Top-Left freeze, Menu Bottom-Right interactive tap-through + PointingHand, and Exit guides', async ({ page }) => {
    const assertNoErrors = attachErrorGuard(page);

    await page.goto('/dev/spotlight', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('dev-spotlight-studio')).toBeVisible({ timeout: 20000 });

    // 1. Combat Top-Left 2-step Counter Bar spotlight
    await page.getByTestId('sandbox-launch-combat').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('spotlight-speaker-left')).toBeVisible();
    await expect(page.getByTestId('spotlight-cutout')).toBeVisible();
    await expect(page.getByTestId('spotlight-focus-ring')).toBeVisible();
    await expect(page.getByText('Incoming Enemy Attack!')).toBeVisible();

    // Advance Step 1 -> Step 2 (Perfect Parry)
    await page.getByTestId('spotlight-next').click();
    await expect(page.getByText(/Gold Zone = Perfect Parry/)).toBeVisible();

    // Finish Step 2 -> smooth exit
    await page.getByTestId('spotlight-next').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });
    await expect(page.getByText(/CATALOG \(1\/\d+ SEEN/)).toBeVisible();

    // 2. Menu Bottom-Right interactive tap-target + animated PointingHand
    await page.getByTestId('sandbox-launch-menu').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('spotlight-speaker-right')).toBeVisible();
    await expect(page.getByTestId('spotlight-pointing-hand')).toBeVisible();
    await expect(page.getByTestId('spotlight-tap-prompt')).toBeVisible();

    // Clicking the REAL underlying Camp button through the cutout hole triggers its handler AND completes guide!
    await page.getByTestId('sandbox-interactive-btn').click();
    await expect(page.getByText(/tapped 1×/)).toBeVisible({ timeout: 3000 });
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });

    // 3. 1-tap "Exit guides" escape hatch disables tutorials globally until Reset
    await page.getByTestId('sandbox-launch-marked').click();
    await expect(page.getByTestId('spotlight-exit-all')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('spotlight-exit-all').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });
    await expect(page.getByText(/MUTED/)).toBeVisible();

    // Reset restores ACTIVE state
    await page.getByTestId('dev-spotlight-reset').click();
    await expect(page.getByText(/ACTIVE/)).toBeVisible();

    assertNoErrors();
  });

  test('Adventure Mode (?guides=true): Map -> real tap-through Camp -> Armory -> Skill Tree Modal PortalHost', async ({ page }) => {
    const assertNoErrors = attachErrorGuard(page);

    await page.goto('/dev/adventure?save=before:1-7&guides=true', { waitUntil: 'domcontentloaded' });

    // Map Intro auto-triggers with Menu Bottom-Right speaker
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('spotlight-speaker-right')).toBeVisible();
    await expect(page.getByText('Your Stars Unlock Everything!')).toBeVisible();

    // Step 2 is an interactive tap-target on PLAY 1-7 with auto-dodged dialogue & PointingHand; skip it to advance to Camp Nudge!
    await page.getByTestId('spotlight-next').click();
    await expect(page.getByText('Tap Here for Your Next Fight!')).toBeVisible();
    await expect(page.getByTestId('spotlight-pointing-hand')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('spotlight-skip').click();

    await expect(page.getByText('Let’s Power Up at Camp!')).toBeVisible({ timeout: 6000 });
    await expect(page.getByTestId('spotlight-pointing-hand')).toBeVisible({ timeout: 5000 });

    // Click the REAL Camp dock button right through the spotlight cutout!
    await page.getByTestId('map-dock-camp').click();

    // Camp Hub auto-triggers
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 6000 });
    await expect(page.getByText(/Fighters & Skill Trees/)).toBeVisible();
    await page.getByTestId('spotlight-skip').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });

    // Open Fighters -> Skill Tree -> interactive Skill Circle -> Modal PortalHost over Buy button!
    await page.getByTestId('camp-tab-fighters').click();
    await page.getByTestId('camp-open-tree-Orange Tabby').click();

    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 6000 });
    await expect(page.getByText('Every Fighter Gets ALL Your Stars!')).toBeVisible();
    // Advance past Stars & Roots to the interactive glowing skill node step
    await page.getByTestId('spotlight-next').click();
    await expect(page.getByText('Branch Out From Your Passives')).toBeVisible();
    await page.getByTestId('spotlight-next').click();

    // Interactive pick-node (with PointingHand) appears because before:1-7 has unspent stars!
    await expect(page.getByTestId('spotlight-pointing-hand')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Tap a Glowing Skill Circle!')).toBeVisible();
    await page.getByTestId('spotlight-skip').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });

    assertNoErrors();
  });

  test('Starfall Summit Roguelike (?guides=true): Map Intro, Build Modal PortalHost & Combat Top-Left Freeze', async ({ page }) => {
    const assertNoErrors = attachErrorGuard(page);

    // 1. Summit Map Intro + Build Modal Evolutions PortalHost
    await page.goto('/dev/summit?start=true&guides=true', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('spotlight-speaker-right')).toBeVisible();
    await expect(page.getByText('Hearts Carry Between Fights!')).toBeVisible();
    await page.getByTestId('spotlight-skip').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });

    // Open Build Modal -> Evolutions guide renders ABOVE the modal via SpotlightPortalHost
    await page.getByTestId('spire-open-build').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 6000 });
    await expect(page.getByText('Inspect & Reorder Your Weapons')).toBeVisible();
    await page.getByTestId('spotlight-skip').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 });

    // 2. Summit Combat -> Fighter stays TOP-LEFT when board is out!
    await page.goto('/dev/summit?start=true&fight=true&guides=true', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('spotlight-speaker-left')).toBeVisible();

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
