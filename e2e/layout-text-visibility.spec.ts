import { test, expect, type Page } from '@playwright/test';

/**
 * Mobile Pixel-Geometry Text Visibility Audit
 *
 * Programmatically catches React Native / react-native-web text clipping & horizontal overflow
 * bugs (such as flexShrink: 0 / minWidth: auto pushing text off the right edge of mobile viewports)
 * across every critical screen and modal in the app.
 */
async function assertAllTextVisible(page: Page, contextLabel: string): Promise<void> {
  const violations = await page.evaluate((label) => {
    const out: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (document.documentElement.scrollWidth > vw + 2) {
      out.push(`[${label}] Document horizontal overflow: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${vw}`);
    }

    const criticalSelector = [
      '[data-testid="story-intro"]',
      '[data-testid="map-guide-banner"]',
      '[data-testid="preview-coach"]',
      '[data-testid="preview-lesson"]',
      '[data-testid="run-coach-banner"]',
      '[data-testid="run-foe-taunt"]',
      '[data-testid="results-companion-bubble"]',
      '[data-testid="results-star-breakdown"]',
      '[data-testid="results-actions"]',
      '[data-testid="lesson-modal"]',
      '[data-testid="tutorial-tooltip"]',
      '[data-testid="set-examples-modal"]',
      '[data-testid="unlock-modal"]',
      '[role="tablist"]',
    ].join(', ');

    const isHidden = (el: Element): boolean => {
      let cur: Element | null = el;
      while (cur && cur !== document.body) {
        const cs = getComputedStyle(cur);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
          return true;
        }
        if (cur.getAttribute('aria-hidden') === 'true') {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = (node.textContent ?? '').trim();
      if (!text) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest('svg')) continue;
      if (isHidden(parent)) continue;

      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width <= 0.5 || rect.height <= 0.5) continue;

      // Skip nodes that belong to a horizontal ScrollView carousel, while checking the carousel itself fits
      let hScroller: Element | null = null;
      const clippingAncestors: { el: Element; rect: DOMRect }[] = [];
      let anc: Element | null = parent.parentElement;
      while (anc && anc !== document.body) {
        const cs = getComputedStyle(anc);
        if (
          (cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
          anc.scrollWidth > anc.clientWidth + 2
        ) {
          hScroller = anc;
          break;
        }
        if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') {
          clippingAncestors.push({ el: anc, rect: anc.getBoundingClientRect() });
        }
        anc = anc.parentElement;
      }

      if (hScroller) {
        const sr = hScroller.getBoundingClientRect();
        if (sr.left < -2 || sr.right > vw + 2) {
          out.push(
            `[${label}] Horizontal scroller overflows viewport (${Math.round(sr.left)}..${Math.round(sr.right)} vs 0..${vw}) around "${text.slice(0, 40)}"`
          );
        }
        continue;
      }

      // Check 1: No rendered text extends past left/right edge of mobile viewport
      if (rect.left < -2 || rect.right > vw + 2) {
        out.push(
          `[${label}] Text clipped off viewport (${Math.round(rect.left)}..${Math.round(rect.right)} vs 0..${vw}): "${text.slice(0, 60)}"`
        );
        continue;
      }

      // Check 2: No text extends outside an overflow-clipping ancestor unless intentional ellipsis
      const parentStyle = getComputedStyle(parent);
      const allowsEllipsis = parentStyle.textOverflow === 'ellipsis' && !parent.closest(criticalSelector);
      if (!allowsEllipsis) {
        for (const ca of clippingAncestors) {
          if (ca.rect.width <= 1) continue;
          if (rect.left < ca.rect.left - 3 || rect.right > ca.rect.right + 3) {
            out.push(
              `[${label}] Text clipped by ancestor (${Math.round(rect.left)}..${Math.round(rect.right)} vs box ${Math.round(ca.rect.left)}..${Math.round(ca.rect.right)}): "${text.slice(0, 60)}"`
            );
            break;
          }
        }
      }

      // Check 3: Critical onboarding, companion bubbles, star breakdown, and modals must not silently truncate
      if (parent.closest(criticalSelector)) {
        if (parent.scrollWidth > parent.clientWidth + 3) {
          out.push(
            `[${label}] Critical UI text overflows/truncates its box (scrollWidth=${parent.scrollWidth} > clientWidth=${parent.clientWidth}): "${text.slice(0, 60)}"`
          );
        }
        if (rect.top >= 0 && rect.bottom <= vh && rect.height > 2000) {
          out.push(`[${label}] Implausible text box height ${rect.height} for "${text.slice(0, 40)}"`);
        }
      }
    }

    return out;
  }, contextLabel);

  expect(violations, `Layout/text clipping violations on ${contextLabel}`).toEqual([]);
}

test.describe('Mobile Text Visibility & Zero-Clipping Guardrails', () => {
  test.describe.configure({ mode: 'serial' });

  test('First-minute Adventure onboarding screens fit 100% of text on 375px and 320px viewports', async ({ page }) => {
    test.setTimeout(120_000);
    for (const vp of [
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(vp);

      // A brand-new player: the Alien Invasion cold-open (three crisp beats), then straight onto the guided 1-1 board
      await page.goto('/dev/adventure?save=fresh');
      await expect(page.getByTestId('story-intro')).toBeVisible({ timeout: 20000 });
      for (let beat = 1; beat <= 3; beat++) {
        // (the words of a beat rise in a moment after its scene starts)
        await page.waitForTimeout(beat === 1 ? 1500 : 700);
        await assertAllTextVisible(page, `Story beat ${beat} (${vp.width}x${vp.height})`);
        await page.getByTestId('story-next').click();
      }
      // [OB-15] Board-first opening: 1-1 shows the live board + character tutorial tooltip BEFORE any modal!
      await expect(page.getByTestId('tutorial-tooltip')).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId('tutorial-tooltip-next')).toBeVisible();
      await page.waitForTimeout(350);
      await assertAllTextVisible(page, `1-1 Opening Board Tooltip (${vp.width}x${vp.height})`);
      await page.getByTestId('tutorial-tooltip-next').click();

      // Modal 1: Valid Color Matches (2 rows, all-same rotates every 1.5s)
      await expect(page.getByTestId('set-examples-modal')).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId('set-examples-cta')).toBeVisible();
      await page.waitForTimeout(450);
      await assertAllTextVisible(page, `1-1 Valid Color Examples Modal (${vp.width}x${vp.height})`);
      await page.getByTestId('set-examples-cta').click();

      // Modal 2: Invalid Color Matches (2 of one + 1 of another)
      await expect(page.getByTestId('set-examples-modal')).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(350);
      await assertAllTextVisible(page, `1-1 Invalid Color Examples Modal (${vp.width}x${vp.height})`);
      await page.getByTestId('set-examples-cta').click();
      await expect(page.getByTestId('set-examples-modal')).toBeHidden({ timeout: 5000 });

      await expect(page.getByTestId('run-coach-banner')).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId('run-foe-taunt')).toHaveCount(0);
      await expect(page.getByTestId('run-stage')).toBeVisible();
      await page.waitForTimeout(400);
      await assertAllTextVisible(page, `1-1 Guided Board (${vp.width}x${vp.height})`);

      // The same save from the map: its greeting, and the 1-1 preview sheet
      await page.goto('/dev/adventure?save=fresh&intro=false');
      await expect(page.getByTestId('map-guide-banner')).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId('map-play-next')).toBeVisible();
      await page.waitForTimeout(350);
      await assertAllTextVisible(page, `Fresh Map (${vp.width}x${vp.height})`);

      // Frontier node gently bobs via <Bob>, so click directly without Playwright stability wait
      await page.getByTestId('map-node-1-1').click({ force: true });
      await expect(page.getByTestId('preview-coach')).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId('preview-play')).toBeVisible();
      await page.waitForTimeout(350);
      await assertAllTextVisible(page, `1-1 Preview (${vp.width}x${vp.height})`);
    }
  });

  test('World 1-5 Numbers (3rd-dimension) Examples Modal fits 100% of text on 375px and 320px viewports', async ({ page }) => {
    test.setTimeout(90_000);
    for (const vp of [
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/dev/adventure?save=before:1-5&intro=false');
      await expect(page.getByTestId('map-node-1-5')).toBeVisible({ timeout: 20000 });
      await page.getByTestId('map-node-1-5').click({ force: true });
      await expect(page.getByTestId('preview-play')).toBeVisible({ timeout: 10000 });
      await page.getByTestId('preview-play').click();
      await expect(page.getByTestId('set-examples-modal')).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(450);
      await assertAllTextVisible(page, `1-5 Numbers Examples Modal (${vp.width}x${vp.height})`);
      await page.getByTestId('set-examples-cta').click();
      await expect(page.getByTestId('set-examples-modal')).toBeHidden({ timeout: 5000 });
    }
  });

  test('Completing 1-1 renders LevelResults first with bottom See Rewards CTA, then UnlockReveal, then launches 1-2 with zero text clipping on 375px mobile', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dev/adventure?save=fresh&autoplay=true');
    // Skip the story: the first fight starts at once and plays itself
    await expect(page.getByTestId('story-skip')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('story-skip').click();

    // Linear post-battle flow: lands on LevelResults first with See Rewards pinned at the very bottom (never auto-yanks!)
    await expect(page.getByTestId('results-companion-bubble')).toBeVisible({ timeout: 45000 });
    await expect(page.getByTestId('results-star-breakdown')).toBeVisible();
    await expect(page.getByTestId('results-claim-rewards')).toBeVisible();
    await expect(page.getByTestId('results-claim-rewards')).toBeInViewport();
    await page.waitForTimeout(450);
    await expect(page.getByTestId('unlock-modal')).toHaveCount(0);
    await assertAllTextVisible(page, '1-1 LevelResults & Bottom See Rewards CTA (375x667)');

    // Tapping bottom See Rewards opens UnlockReveal
    await page.getByTestId('results-claim-rewards').click();
    await expect(page.getByTestId('unlock-reveal')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(350);
    await assertAllTextVisible(page, 'UnlockReveal Pre-Reveal (375x667)');

    await page.getByTestId('unlock-reveal').click();
    await expect(page.getByTestId('unlock-primary')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(400);
    await assertAllTextVisible(page, 'UnlockReveal Revealed Card (375x667)');
    // ...and so is the button that moves on from a reward
    await expect(page.getByTestId('unlock-primary')).toBeInViewport();

    await page.getByTestId('unlock-primary').click();
    // Dismiss any follow-up reveal (e.g., 1-1's 2-hat Wardrobe choice) after auditing its text too
    await page.waitForTimeout(350);
    if (await page.getByTestId('unlock-primary').isVisible()) {
      await assertAllTextVisible(page, 'UnlockReveal Follow-up Card (375x667)');
      await page.getByTestId('unlock-primary').click();
      await page.waitForTimeout(300);
    }
    await expect(page.getByTestId('unlock-modal')).toHaveCount(0);
    // Flows directly forward into Battle 2 (no whiplash back to 1-1 Results!)
    await expect(page.getByTestId('run-stage')).toBeVisible({ timeout: 10000 });
  });

  test('Main Menu, Options Reset, MechanicIntro (1-2), Camp tabs & Field Guide fit 100% of text on 375px mobile', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 375, height: 667 });

    // Main Menu & Options Menu Reset confirmation
    await page.goto('/');
    await expect(page.getByTestId('menu-adventure')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'Main Menu (375x667)');

    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('options-reset-game')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'Options Menu (375x667)');

    await page.getByTestId('options-reset-game').click();
    await expect(page.getByTestId('options-reset-confirm-box')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(200);
    await assertAllTextVisible(page, 'Options Reset Confirmation (375x667)');

    // 1-2 Preview: the level's lesson card (the new mechanic and its picture), and the full page behind it
    await page.goto('/dev/adventure?save=before:1-2');
    await expect(page.getByTestId('map-play-next')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('map-play-next').click();
    await expect(page.getByTestId('preview-lesson')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(350);
    await assertAllTextVisible(page, '1-2 Preview (375x667)');

    await page.getByTestId('preview-lesson-more').click();
    await expect(page.getByTestId('lesson-modal')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(350);
    await assertAllTextVisible(page, '1-2 MechanicIntro (375x667)');
    await page.getByTestId('mechanic-intro-ok').click();

    // Fight! starts the fight straight from the sheet: the 1-2 board with its battle stage
    await page.getByTestId('preview-play').click();
    await expect(page.getByTestId('run-stage')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('run-coach-banner')).toBeVisible();
    await page.waitForTimeout(400);
    await assertAllTextVisible(page, '1-2 Fight (375x667)');

    // Maxed Map, Field Guide & Camp screens
    await page.goto('/dev/adventure?save=maxed');
    await expect(page.getByTestId('map-play-next')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(350);
    await assertAllTextVisible(page, 'Maxed Adventure Map (375x667)');

    await page.getByTestId('map-dock-guide').click();
    await expect(page.getByTestId('guide-tab-evolutions')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'FieldGuide Mechanics (375x667)');

    await page.getByTestId('guide-tab-evolutions').click();
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'FieldGuide Evolutions (375x667)');

    await page.getByLabel('Back to map').click();
    await expect(page.getByTestId('map-dock-camp')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('map-dock-camp').click();
    await expect(page.getByTestId('camp-tab-fighters')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'Camp Menu (375x667)');

    for (const tabId of ['fighters', 'armory', 'workshop', 'bounties'] as const) {
      await page.getByTestId(`camp-tab-${tabId}`).click();
      await page.waitForTimeout(300);
      await assertAllTextVisible(page, `Camp ${tabId} (375x667)`);
      if (tabId === 'armory') {
        // Verify WeaponExplainer 1-of-3 Evolution selector & 1-tap swap fit cleanly on 375px portrait
        await page.getByTestId('camp-armory-blast-powder').click();
        await expect(page.getByTestId('weapon-explainer-evo-selector-blast-powder')).toBeVisible({ timeout: 5000 });
        await page.getByTestId('evo-option-blast-powder:napalm-payload').click();
        await page.waitForTimeout(250);
        await assertAllTextVisible(page, 'Camp Armory WeaponExplainer 1-of-3 Evo Picker (375x667)');
      }
      if (tabId === 'bounties') {
        // Verify 215-bounty mobile layout across Evos & By Weapon filter tabs
        await expect(page.getByTestId('bounty-total-count')).toContainText('/215');
        await page.getByTestId('bounty-filter-evos').click();
        await page.waitForTimeout(200);
        await assertAllTextVisible(page, 'Camp 215-Bounty Board Evos Tab (375x667)');
        await page.getByTestId('bounty-filter-by_weapon').click();
        await page.waitForTimeout(200);
        await assertAllTextVisible(page, 'Camp 215-Bounty Board By Weapon Tab (375x667)');
      }
      await page.getByLabel('Back to camp').click();
      await expect(page.getByTestId('camp-tab-fighters')).toBeVisible({ timeout: 5000 });
    }

    // 5-Slot GearBelt Portrait Fit (375x667) with active per-weapon evolution rails
    const fiveWeapons = ['blast-powder', 'flint-spark', 'prismatic-ray', 'echo-stone', 'war-drum'];
    await page.goto(`/dev/adventure?save=maxed&level=2-4&weapons=${fiveWeapons.join(',')}&intro=false`);
    await expect(page.getByTestId('run-stage')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('gear-belt')).toBeVisible({ timeout: 10000 });
    for (const id of fiveWeapons) {
      const box = await page.getByTestId(`belt-${id}`).boundingBox();
      expect(box, `5-slot GearBelt slot belt-${id} should have bounding box`).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(376);
    }
    await page.waitForTimeout(350);
    await assertAllTextVisible(page, '5-Slot GearBelt Portrait Fight (375x667)');
  });

  test('iPad / Tablet portrait (768x1024) Main Menu, Options (Privacy & Support), and Adventure Map render with zero clipping', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 768, height: 1024 });

    await page.goto('/');
    await expect(page.getByTestId('menu-adventure')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(350);
    await assertAllTextVisible(page, 'Main Menu (iPad 768x1024)');

    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('options-privacy-link')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('options-support-link')).toBeVisible();
    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'Options Menu (iPad 768x1024)');

    await page.goto('/dev/adventure?save=maxed&intro=false');
    await expect(page.getByTestId('map-play-next')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(350);
    await assertAllTextVisible(page, 'Maxed Adventure Map (iPad 768x1024)');
  });

  test('Locked evolution cards (spoiler-free BountyCards) stay hidden before 1-10 and render with zero clipping once Evolutions unlock on 375px mobile', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 375, height: 667 });

    // Before 1-10: Evolutions are NOT unlocked yet, so Camp Armory hides the Evolutions selector completely
    await page.goto('/dev/adventure?save=before:1-10&intro=false');
    await expect(page.getByTestId('map-dock-camp')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('map-dock-camp').click();
    await expect(page.getByTestId('camp-tab-armory')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('camp-tab-armory').click();
    await expect(page.getByTestId('camp-armory-blast-powder')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('camp-armory-blast-powder').click();
    await expect(page.getByTestId('weapon-explainer-evo-selector-blast-powder')).toHaveCount(0);
    await expect(page.getByText('Cluster Charge')).toHaveCount(0);
    await expect(page.getByText('Supernova Core')).toHaveCount(0);
    await expect(page.getByText('Napalm Payload')).toHaveCount(0);

    // Before 2-1: 1-10 ★1 unlocked Cluster Charge + Bounties; Armory shows locked spoiler-free BountyCards cleanly
    await page.goto('/dev/adventure?save=before:2-1&intro=false');
    await expect(page.getByTestId('map-dock-camp')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('map-dock-camp').click();
    await expect(page.getByTestId('camp-tab-armory')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('camp-tab-armory').click();
    await expect(page.getByTestId('camp-armory-blast-powder')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('camp-armory-blast-powder').click();

    await expect(page.getByTestId('weapon-explainer-evo-selector-blast-powder')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('evo-lock-icon-blast-powder:supernova-core')).toBeVisible();
    await expect(page.getByTestId('evo-bounty-card-blast-powder:supernova-core')).toBeVisible();
    await expect(page.getByTestId('evo-bounty-card-blast-powder:napalm-payload')).toBeVisible();
    await expect(page.getByText('Supernova Core')).toHaveCount(0);
    await expect(page.getByText('Napalm Payload')).toHaveCount(0);
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'Camp Armory Locked Evolutions (375x667)');

    // Before 2-1: verify FieldGuide Evolutions Locked tab + Bounty Board deep-link
    await page.goto('/dev/adventure?save=before:2-1&intro=false');
    await expect(page.getByTestId('map-dock-guide')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('map-dock-guide').click();
    await expect(page.getByTestId('guide-tab-evolutions')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('guide-tab-evolutions').click();
    await expect(page.getByTestId('guide-evo-filter-locked')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('guide-evo-filter-locked').click();
    await expect(page.getByTestId('evo-bounty-card-blast-powder:supernova-core')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Supernova Core')).toHaveCount(0);
    await expect(page.getByText('Napalm Payload')).toHaveCount(0);
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'FieldGuide Locked Evolutions (375x667)');

    // Deep-link straight from the locked evolution's BountyCard to the Camp Bounty Board
    await page.getByTestId('evo-bounty-jump-blast-powder:supernova-core').click();
    await expect(page.getByTestId('bounty-card-bounty_blast_powder_3')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'Camp Bounty Board Deep-Link from FieldGuide (375x667)');
  });

  test('Unified MatchBreakdownReceipt dropdowns fit cleanly in both in-game HudInspector and end-screen FightReplay on 375px mobile', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 375, height: 667 });

    // 1. In-game Damage Breakdown modal (tapping Score bar ? -> expandable NEXT SET PRIMED dropdowns)
    await page.goto('/dev/adventure?save=maxed&level=2-4&weapons=blast-powder,flint-spark,war-drum&intro=false');
    await expect(page.getByTestId('score-info-dot')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('score-info-dot').click();
    await expect(page.getByTestId('hud-inspector-modal')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('hud-score-primed-equation')).toBeVisible();
    await page.getByTestId('hud-score-primed-0').click();
    await expect(page.getByTestId('hud-score-primed-detail-0')).toBeVisible();
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'In-Game HudInspector Match Breakdown Dropdown (375x667)');
    await page.getByTestId('hud-inspector-close').click();

    // 2. End-screen BattleDamageStory (expanded by default) inline row expansion + FightReplay unified MatchBreakdownReceipt
    await page.goto('/dev/adventure?save=maxed&level=1-4&weapons=blast-powder,flint-spark,war-drum&intro=false&autoplay=true');
    await expect(page.getByTestId('results-replay')).toBeVisible({ timeout: 45000 });
    await expect(page.getByTestId('battle-damage-story-row-0')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('battle-damage-story-row-0').click();
    await expect(page.getByTestId('battle-damage-story-item-0').getByTestId('battle-damage-story-inspector')).toBeVisible();
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'End-Screen BattleDamageStory Inline Row Expansion (375x667)');

    await page.getByTestId('results-replay').click();
    await expect(page.getByTestId('replay-match-receipt')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('replay-card-0').click();
    await expect(page.getByTestId('replay-card-detail-0')).toBeVisible();
    await page.getByTestId('replay-math-0').click();
    await expect(page.getByTestId('replay-math-detail-0')).toBeVisible();
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'End-Screen FightReplay MatchBreakdownReceipt Dropdown (375x667)');
  });

  test('AdventureMap guarantees zero DOM hit-box overlap between expanded Training Dummy (1-4D), Stage 4 (1-4), Golden Key, and all 60 nodes on 390px and 320px viewports', async ({ page }) => {
    test.setTimeout(90_000);

    const assertZeroMapNodeOverlap = async (label: string) => {
      const overlaps = await page.evaluate((ctxLabel) => {
        const els = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="map-node-"]'));
        const rects = els
          .map(el => ({
            id: el.getAttribute('data-testid') ?? '',
            r: el.getBoundingClientRect(),
          }))
          .filter(item => item.r.width > 1 && item.r.height > 1);
        const issues: string[] = [];
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            const xGap = Math.max(a.r.left - b.r.right, b.r.left - a.r.right);
            const yGap = Math.max(a.r.top - b.r.bottom, b.r.top - a.r.bottom);
            const gap = Math.max(xGap, yGap);
            if (gap < 8) {
              issues.push(
                `[${ctxLabel}] ${a.id} (${Math.round(a.r.left)},${Math.round(a.r.top)}..${Math.round(a.r.right)},${Math.round(a.r.bottom)}) ` +
                  `overlaps/crowds ${b.id} (${Math.round(b.r.left)},${Math.round(b.r.top)}..${Math.round(b.r.right)},${Math.round(b.r.bottom)}): gap=${gap.toFixed(1)}px`
              );
            }
          }
        }
        return { count: rects.length, issues };
      }, label);

      expect(overlaps.count).toBeGreaterThanOrEqual(45);
      expect(overlaps.issues, `DOM hit-box overlap detected on ${label}`).toEqual([]);
    };

    for (const vp of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(vp);

      // 1. Open right after clearing 1-4 with Training Dummy (1-4D) open AND Golden Key (key-1) ready
      await page.goto('/dev/adventure?save=before:1-5&keys=ready&intro=false');
      await expect(page.getByTestId('map-node-1-4D')).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId('map-node-1-4')).toBeVisible();
      // Wait for initial secret-path reveal animation & camera pan to settle
      await page.waitForTimeout(2600);
      await assertZeroMapNodeOverlap(`before:1-5 initial (${vp.width}x${vp.height})`);

      // 2. Tap Training Dummy (1-4D) via real pointer click -> expands into Hero Stage (and single-tap opens Preview)
      await page.getByTestId('map-node-1-4D').scrollIntoViewIfNeeded();
      await page.getByTestId('map-node-1-4D').click();
      if (await page.getByTestId('preview-close').isVisible({ timeout: 2500 }).catch(() => false)) {
        await page.getByTestId('preview-close').click();
        await expect(page.getByTestId('preview-close')).toBeHidden({ timeout: 5000 });
      }
      await expect(page.getByTestId('map-play-next')).toContainText('Practice Arena', { timeout: 5000 });
      await page.waitForTimeout(600);
      await assertZeroMapNodeOverlap(`before:1-5 1-4D Hero (${vp.width}x${vp.height})`);

      // 3. Re-select Stage 4 (1-4) via real pointer click (MUST NOT be blocked by enlarged 1-4D!)
      await page.getByTestId('map-node-1-4').scrollIntoViewIfNeeded();
      await page.getByTestId('map-node-1-4').click();
      if (await page.getByTestId('preview-close').isVisible({ timeout: 2500 }).catch(() => false)) {
        await page.getByTestId('preview-close').click();
        await expect(page.getByTestId('preview-close')).toBeHidden({ timeout: 5000 });
      }
      await expect(page.getByTestId('map-play-next')).toContainText('Play Battle 4', { timeout: 5000 });
      await page.waitForTimeout(600);
      await assertZeroMapNodeOverlap(`before:1-5 1-4 Hero (${vp.width}x${vp.height})`);

      // 4. Verify Golden Key (key-1) button does not overlap its expanded parent 1-4 button
      const keyGap = await page.evaluate(() => {
        const keyEl = document.querySelector('[data-testid="map-key-key-1"]');
        const nodeEl = document.querySelector('[data-testid="map-node-1-4"]');
        if (!keyEl || !nodeEl) return -999;
        const kr = keyEl.getBoundingClientRect();
        const nr = nodeEl.getBoundingClientRect();
        return Math.max(kr.left - nr.right, nr.left - kr.right, kr.top - nr.bottom, nr.top - kr.bottom);
      });
      expect(keyGap, `key-1 vs expanded 1-4 gap (${vp.width}x${vp.height})`).toBeGreaterThanOrEqual(4);

      // 5. Verify ALL 60 nodes on a maxed save (all 11 side branch trees open simultaneously)
      await page.goto('/dev/adventure?save=maxed&intro=false');
      await expect(page.getByTestId('map-node-5-5')).toBeVisible({ timeout: 20000 });
      await page.waitForTimeout(500);
      await assertZeroMapNodeOverlap(`maxed all-60 (${vp.width}x${vp.height})`);
    }
  });

  test('WeaponArtIcon serves HD hero assets on UnlockReveal and compact sm thumbnails on Armory/Guide lists at 3x Retina DPR', async ({ browser }) => {
    test.setTimeout(90_000);

    // 1. Hero weapon unlock on 3x iPhone 14 Pro Retina -> MUST use HD tier (>= 400px) with crisp pixel density
    const unlockCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
    });
    const unlockPage = await unlockCtx.newPage();
    try {
      await unlockPage.goto('/dev/results?case=first');
      await expect(unlockPage.getByTestId('results-claim-rewards')).toBeVisible({ timeout: 25000 });
      await unlockPage.getByTestId('results-claim-rewards').click();
      await expect(unlockPage.getByTestId('unlock-modal')).toBeVisible({ timeout: 10000 });

      // Tap through until a weapon unlock hero appears on the theater pedestal
      let foundWeapon = false;
      for (let guard = 0; guard < 12; guard++) {
        const revealedWeapon = unlockPage.getByTestId('unlock-revealed-weapon');
        if (await revealedWeapon.isVisible().catch(() => false)) {
          foundWeapon = true;
          break;
        }
        const revealBtn = unlockPage.getByRole('button', { name: 'Reveal reward' });
        if (await revealBtn.isVisible().catch(() => false)) {
          await revealBtn.click();
          await unlockPage.waitForTimeout(700);
          continue;
        }
        const primaryBtn = unlockPage.getByTestId('unlock-primary');
        if (await primaryBtn.isVisible().catch(() => false)) {
          await primaryBtn.click();
          await unlockPage.waitForTimeout(700);
          continue;
        }
        await unlockPage.waitForTimeout(400);
      }
      expect(foundWeapon, 'Expected a weapon unlock reveal on /dev/results?case=first').toBe(true);

      const heroMetrics = await unlockPage.evaluate(async () => {
        const img = document.querySelector<HTMLImageElement>('[data-testid="unlock-revealed-weapon"]');
        if (!img) return null;
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
            setTimeout(resolve, 4000);
          });
        }
        const rect = img.getBoundingClientRect();
        const natMax = Math.max(img.naturalWidth, img.naturalHeight);
        const physMax = Math.max(rect.width, rect.height) * window.devicePixelRatio;
        return {
          src: img.currentSrc || img.src,
          tier: img.getAttribute('data-art-tier'),
          fetchPriority: img.getAttribute('fetchpriority'),
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          natMax,
          physMax,
          upscaleRatio: natMax > 0 ? physMax / natMax : 999,
        };
      });

      expect(heroMetrics).not.toBeNull();
      expect(heroMetrics!.tier).toBe('hd');
      expect(heroMetrics!.fetchPriority).toBe('high');
      expect(heroMetrics!.src).toContain('weapons-hd');
      expect(heroMetrics!.natMax).toBeGreaterThanOrEqual(400);
      expect(heroMetrics!.upscaleRatio).toBeLessThanOrEqual(1.25);
    } finally {
      await unlockCtx.close();
    }

    // 2. Camp Armory & Field Guide lists at 3x DPR -> MUST stay on compact 160px sm tier with ZERO weapons-hd requests
    const listCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
    });
    const listPage = await listCtx.newPage();
    const hdRequests: string[] = [];
    listPage.on('request', (req) => {
      if (req.url().includes('weapons-hd')) {
        hdRequests.push(req.url());
      }
    });
    try {
      await listPage.goto('/dev/adventure?save=maxed&intro=false');
      await expect(listPage.getByTestId('map-dock-camp')).toBeVisible({ timeout: 25000 });
      await listPage.getByTestId('map-dock-camp').click();
      await expect(listPage.getByTestId('camp-tab-armory')).toBeVisible({ timeout: 10000 });
      await listPage.getByTestId('camp-tab-armory').click();
      await expect(listPage.getByTestId('camp-armory-blast-powder')).toBeVisible({ timeout: 10000 });
      await listPage.getByTestId('camp-armory-blast-powder').click();
      await expect(listPage.getByTestId('weapon-explainer-art-blast-powder')).toBeVisible({ timeout: 10000 });
      await listPage.waitForTimeout(300);

      const assertAllVisibleSmAndCrisp = async (label: string, minCount: number) => {
        const visible = await listPage.evaluate(async () => {
          const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img[data-art-tier]'));
          await Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((resolve) => {
                    img.addEventListener('load', () => resolve(), { once: true });
                    img.addEventListener('error', () => resolve(), { once: true });
                    setTimeout(resolve, 4000);
                  })
            )
          );
          return imgs
            .map((img) => {
              const rect = img.getBoundingClientRect();
              const natMax = Math.max(img.naturalWidth, img.naturalHeight);
              const physMax = Math.max(rect.width, rect.height) * window.devicePixelRatio;
              return {
                tier: img.getAttribute('data-art-tier'),
                src: img.currentSrc || img.src,
                natMax,
                physMax,
                upscaleRatio: natMax > 0 ? physMax / natMax : 999,
                visible: rect.width > 1 && rect.height > 1,
              };
            })
            .filter((item) => item.visible);
        });

        expect(visible.length, `[${label}] expected visible WeaponArtIcon imgs`).toBeGreaterThanOrEqual(minCount);
        for (const item of visible) {
          expect(item.tier, `[${label}] expected sm tier`).toBe('sm');
          expect(item.natMax, `[${label}] expected 160px sm major edge`).toBe(160);
          expect(item.upscaleRatio, `[${label}] unexpected upscaling`).toBeLessThanOrEqual(1.05);
        }
      };

      await assertAllVisibleSmAndCrisp('Camp Armory WeaponExplainer (50pt @3x)', 1);

      // Also verify Field Guide Evolutions multi-weapon list stays 100% on sm with zero HD downloads
      await listPage.goto('/dev/adventure?save=maxed&intro=false');
      await expect(listPage.getByTestId('map-dock-guide')).toBeVisible({ timeout: 25000 });
      await listPage.getByTestId('map-dock-guide').click();
      await expect(listPage.getByTestId('guide-tab-evolutions')).toBeVisible({ timeout: 10000 });
      await listPage.getByTestId('guide-tab-evolutions').click();
      await expect(listPage.locator('img[data-art-tier]').first()).toBeVisible({ timeout: 10000 });
      await listPage.waitForTimeout(300);

      await assertAllVisibleSmAndCrisp('Field Guide Weapons List (34pt @3x)', 4);
      expect(hdRequests, 'Armory/Field Guide lists should never download HD hero weapon textures').toEqual([]);
    } finally {
      await listCtx.close();
    }
  });

  test('TheaterCurtain fills full viewport width & bottom edge seamlessly on UnlockReveal across portrait and landscape', async ({ browser }) => {
    test.setTimeout(90_000);
    const viewports = [
      { name: 'iphone-portrait-odd', width: 393, height: 852, dpr: 3 },
      { name: 'landscape', width: 844, height: 390, dpr: 1 },
    ];

    for (const vp of viewports) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.dpr,
      });
      const page = await ctx.newPage();
      try {
        await page.goto('/dev/results?case=fighter');
        await expect(page.getByTestId('results-claim-rewards')).toBeVisible({ timeout: 25000 });
        await page.getByTestId('results-claim-rewards').click();
        await expect(page.getByTestId('unlock-modal')).toBeVisible({ timeout: 10000 });
        await page.waitForTimeout(700);

        const metrics = await page.evaluate(() => {
          const modal = document.querySelector<HTMLElement>('[data-testid="unlock-modal"]');
          const curtains = Array.from(
            document.querySelectorAll<HTMLImageElement>('[data-testid="theater-curtain-image"]')
          );
          const bg = document.querySelector<HTMLImageElement>('[data-testid="theater-bg-image"]');
          if (!modal || curtains.length === 0 || !bg) return null;
          const modalRect = modal.getBoundingClientRect();
          const curtainRect = curtains[0].getBoundingClientRect();
          const bgRect = bg.getBoundingClientRect();
          return {
            curtainCount: curtains.length,
            curtainMaxWidth: getComputedStyle(curtains[0]).maxWidth,
            modalRect: { left: modalRect.left, right: modalRect.right, top: modalRect.top, bottom: modalRect.bottom, width: modalRect.width, height: modalRect.height },
            curtainRect: { left: curtainRect.left, right: curtainRect.right, top: curtainRect.top, bottom: curtainRect.bottom, width: curtainRect.width, height: curtainRect.height },
            bgRect: { left: bgRect.left, right: bgRect.right, top: bgRect.top, bottom: bgRect.bottom, width: bgRect.width, height: bgRect.height },
          };
        });

        expect(metrics, `[${vp.name}] TheaterCurtain images should render`).not.toBeNull();
        expect(metrics!.curtainCount, `[${vp.name}] single unbroken curtain image`).toBe(1);
        expect(metrics!.curtainMaxWidth, `[${vp.name}] Tailwind max-width preflight defeated`).toBe('none');
        expect(metrics!.curtainRect.left, `[${vp.name}] curtain covers left edge`).toBeLessThanOrEqual(metrics!.modalRect.left + 1);
        expect(metrics!.curtainRect.right, `[${vp.name}] curtain covers right edge`).toBeGreaterThanOrEqual(metrics!.modalRect.right - 1);
        expect(metrics!.curtainRect.width, `[${vp.name}] curtain spans full modal width`).toBeGreaterThanOrEqual(metrics!.modalRect.width - 2);
        expect(metrics!.bgRect.bottom, `[${vp.name}] stage backdrop reaches bottom edge with zero seam`).toBeGreaterThanOrEqual(metrics!.modalRect.bottom - 1);
      } finally {
        await ctx.close();
      }
    }
  });

  test('LevelPreview 4-tab ManilaTabs are evenly sized, icon-over-label, uncluttered, and never ellipsis on 320px, 375px, and 393px phones', async ({ page }) => {
    test.setTimeout(90_000);
    const tabIds = ['preview-tab-briefing', 'preview-tab-enemy', 'preview-tab-objectives', 'preview-tab-loadout'] as const;

    for (const vp of [
      { width: 393, height: 852 },
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/dev/adventure?save=before:3-1&intro=false');
      await expect(page.getByTestId('map-node-3-1')).toBeVisible({ timeout: 20000 });
      await page.getByTestId('map-node-3-1').click({ force: true });
      await expect(page.getByTestId('preview-tabs')).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(350);

      for (const activeTabId of ['preview-tab-briefing', 'preview-tab-objectives', 'preview-tab-loadout'] as const) {
        if (activeTabId !== 'preview-tab-briefing') {
          await page.getByTestId(activeTabId).click();
          await page.waitForTimeout(200);
        }

        const metrics = await page.evaluate((ids) => {
          const tabBar = document.querySelector<HTMLElement>('[data-testid="preview-tabs"]');
          const tabs = ids.map(id => {
            const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
            if (!el) return null;
            const rect = el.getBoundingClientRect();
            const svg = el.querySelector('svg');
            const svgRect = svg?.getBoundingClientRect() ?? null;
            const textEls = Array.from(el.querySelectorAll<HTMLElement>('*')).filter(child => {
              if (child.closest('svg')) return false;
              const directText = Array.from(child.childNodes)
                .filter(n => n.nodeType === Node.TEXT_NODE)
                .map(n => n.textContent?.trim() ?? '')
                .join('');
              return directText.length > 0;
            });
            const labels = textEls.map(t => {
              const r = t.getBoundingClientRect();
              return {
                text: (t.textContent ?? '').trim(),
                scrollWidth: t.scrollWidth,
                clientWidth: t.clientWidth,
                top: r.top,
                bottom: r.bottom,
              };
            });
            return {
              id,
              width: rect.width,
              height: rect.height,
              iconWidth: svgRect?.width ?? 0,
              iconHeight: svgRect?.height ?? 0,
              iconBottom: svgRect?.bottom ?? 0,
              labels,
            };
          });
          return {
            barText: (tabBar?.textContent ?? '').trim(),
            tabs,
          };
        }, [...tabIds]);

        expect(metrics.barText, `${vp.width}px ${activeTabId} should not show 0/7 clutter`).not.toMatch(/\b\d+\/\d+\b/);
        expect(metrics.tabs.every(Boolean), `${vp.width}px all 4 tabs rendered`).toBe(true);

        const widths = metrics.tabs.map(t => t!.width);
        const spread = Math.max(...widths) - Math.min(...widths);
        expect(spread, `${vp.width}px ${activeTabId} tab widths should be even (${widths.map(w => w.toFixed(1)).join(', ')})`).toBeLessThanOrEqual(2);

        for (const tab of metrics.tabs) {
          expect(tab!.iconWidth, `${vp.width}px ${tab!.id} big icon width`).toBeGreaterThanOrEqual(20);
          expect(tab!.iconHeight, `${vp.width}px ${tab!.id} big icon height`).toBeGreaterThanOrEqual(20);
          expect(tab!.labels.length, `${vp.width}px ${tab!.id} single clean caption`).toBe(1);
          const lbl = tab!.labels[0];
          expect(lbl.scrollWidth, `${vp.width}px ${tab!.id} "${lbl.text}" must not truncate/ellipsis`).toBeLessThanOrEqual(lbl.clientWidth + 1);
          expect(lbl.top, `${vp.width}px ${tab!.id} label sits below icon`).toBeGreaterThanOrEqual(tab!.iconBottom - 2);
        }

        if (vp.width >= 375) {
          await assertAllTextVisible(page, `3-1 Preview ${activeTabId} (${vp.width}x${vp.height})`);
        }
      }
    }
  });

  test('Starfall Summit Setup (3 tabs) and Pre-Fight Briefing (4 tabs) are evenly sized, icon-over-label, uncluttered, and never ellipsis on 320px, 375px, and 393px phones', async ({ page }) => {
    test.setTimeout(90_000);
    const setupTabIds = ['spire-mode-solo', 'spire-tab-daily', 'spire-mode-coop'] as const;
    const previewTabIds = ['spire-preview-tab-briefing', 'spire-preview-tab-enemy', 'spire-preview-tab-goals', 'spire-preview-tab-gear'] as const;

    const assertFolderTabGroup = async (ids: readonly string[], label: string) => {
      const tabs = await page.evaluate((tabIds) => {
        return tabIds.map(id => {
          const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          const svg = el.querySelector('svg');
          const svgRect = svg?.getBoundingClientRect() ?? null;
          const textEls = Array.from(el.querySelectorAll<HTMLElement>('*')).filter(child => {
            if (child.closest('svg')) return false;
            const directText = Array.from(child.childNodes)
              .filter(n => n.nodeType === Node.TEXT_NODE)
              .map(n => n.textContent?.trim() ?? '')
              .join('');
            return directText.length > 0;
          });
          return {
            id,
            text: (el.textContent ?? '').trim(),
            width: rect.width,
            iconWidth: svgRect?.width ?? 0,
            iconHeight: svgRect?.height ?? 0,
            iconBottom: svgRect?.bottom ?? 0,
            labels: textEls.map(t => {
              const r = t.getBoundingClientRect();
              return { text: (t.textContent ?? '').trim(), scrollWidth: t.scrollWidth, clientWidth: t.clientWidth, top: r.top };
            }),
          };
        });
      }, [...ids]);

      expect(tabs.every(Boolean), `${label}: all tabs rendered`).toBe(true);
      const widths = tabs.map(t => t!.width);
      const spread = Math.max(...widths) - Math.min(...widths);
      expect(spread, `${label}: even widths (${widths.map(w => w.toFixed(1)).join(', ')})`).toBeLessThanOrEqual(2);

      for (const tab of tabs) {
        expect(tab!.text, `${label} ${tab!.id} no (x/y) clutter`).not.toMatch(/\(\d+\/\d+\)/);
        expect(tab!.iconWidth, `${label} ${tab!.id} big icon width`).toBeGreaterThanOrEqual(20);
        expect(tab!.iconHeight, `${label} ${tab!.id} big icon height`).toBeGreaterThanOrEqual(20);
        expect(tab!.labels.length, `${label} ${tab!.id} single caption`).toBeGreaterThanOrEqual(1);
        const lbl = tab!.labels[0];
        expect(lbl.scrollWidth, `${label} ${tab!.id} "${lbl.text}" must not truncate`).toBeLessThanOrEqual(lbl.clientWidth + 1);
        expect(lbl.top, `${label} ${tab!.id} label sits below icon`).toBeGreaterThanOrEqual(tab!.iconBottom - 2);
      }
    };

    for (const vp of [
      { width: 393, height: 852 },
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/dev/spire');
      await expect(page.getByTestId('spire-setup')).toBeVisible({ timeout: 25000 });
      await page.waitForTimeout(300);
      await assertFolderTabGroup(setupTabIds, `SpireSetup (${vp.width}px)`);

      await page.goto('/dev/spire?start=true&fighter=Orange%20Tabby&seed=4242');
      await expect(page.getByTestId('spire-map')).toBeVisible({ timeout: 25000 });
      await page.locator('[data-testid^="spire-node-"]').first().click({ force: true });
      await expect(page.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(300);

      for (const activeId of previewTabIds) {
        if (activeId !== 'spire-preview-tab-briefing') {
          await page.getByTestId(activeId).click();
          await page.waitForTimeout(200);
        }
        await assertFolderTabGroup(previewTabIds, `SpireEncounterPreview ${activeId} (${vp.width}px)`);
        if (vp.width >= 375) {
          await assertAllTextVisible(page, `Summit Preview ${activeId} (${vp.width}x${vp.height})`);
        }
      }
    }
  });

  test('Pre-battle Weapon Belt Effects vs Evolution Triggers filters stay hidden before evolutions and render cleanly with tutorial tooltip on 375px mobile', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 375, height: 667 });

    // Before 1-10: zero evolutions unlocked -> Evolution Triggers tab & help button stay completely hidden
    await page.goto('/dev/adventure?save=before:1-10&intro=false');
    await expect(page.getByTestId('map-node-1-10')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('map-node-1-10').click({ force: true });
    await expect(page.getByTestId('preview-tab-loadout')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('preview-tab-loadout').click();
    await expect(page.getByTestId('preview-synergy-filter-bar')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('preview-filter-mode-row')).toHaveCount(0);
    await expect(page.getByTestId('preview-filter-tab-triggers')).toHaveCount(0);
    await expect(page.getByTestId('preview-filter-help-btn')).toHaveCount(0);

    // With evolutions unlocked: both Effects & Evolution Triggers tabs + ? tooltip render with zero clipping
    await page.goto('/dev/adventure?save=maxed&intro=false');
    await expect(page.getByTestId('map-node-2-2')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('map-node-2-2').click({ force: true });
    await expect(page.getByTestId('preview-tab-loadout')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('preview-tab-loadout').click();
    await expect(page.getByTestId('preview-filter-mode-row')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'LevelPreview Belt Effects Filter Bar (375x667)');

    // Open inline ? tutorial tooltip and verify crisp layout
    await page.getByTestId('preview-filter-help-btn').click();
    await expect(page.getByTestId('preview-filter-help-tooltip')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(200);
    await assertAllTextVisible(page, 'LevelPreview Belt Filter Help Tooltip (375x667)');
    await page.getByTestId('preview-filter-help-close').click();
    await expect(page.getByTestId('preview-filter-help-tooltip')).toHaveCount(0);

    // Switch to Evolution Triggers -> Color -> Blue and verify TRIGGER MATCH highlight
    await page.getByTestId('preview-filter-tab-triggers').click();
    await expect(page.getByTestId('preview-trigger-filter-bar')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('preview-trigger-group-trigger_color').click();
    await expect(page.getByTestId('preview-trigger-subrow-trigger_color')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('preview-trigger-sub-trigger_color_blue').click();
    await expect(page.getByTestId('charm-flint-spark')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('charm-blast-powder')).toHaveCount(0);
    await page.getByTestId('charm-flint-spark').click();
    await expect(page.getByTestId('evo-trigger-match-flint-spark:smelting-forge')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'LevelPreview Belt Evolution Triggers Blue Filter (375x667)');
  });
});
