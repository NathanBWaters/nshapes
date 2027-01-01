import { expect, test } from '@playwright/test';

/**
 * No number or icon may sit on top of a card's shapes, whatever the phone, the text size and the number of cards.
 * `/dev/lab?view=fight&crowd=N` puts every badge there is on every card of a real Summit Peak board.
 */
const SCREENS = [[360, 640], [390, 844], [820, 1180], [1280, 800]] as const;
const BADGES = [
  'card-coin-badge', 'card-holo-badge', 'card-power-badge', 'card-marked-badge', 'card-sticky-badge', 'card-golden-egg-badge',
  'card-state-overflow', 'card-mark-', 'board-slot-mat-tab', 'lab-hidden-chest-pip',
].map(id => `[data-testid^="${id}"]`).join(',');

for (const [width, height] of SCREENS) {
  for (const text of ['normal', 'large'] as const) {
    test(`badges stay off the shapes at ${width}×${height}, ${text} text`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await page.addInitScript(mode => {
        localStorage.setItem('trioevo-storage\\text_size_mode', mode);
        localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true }));
      }, text);
      for (const cards of [9, 12, 15, 18]) {
        await page.goto(`/dev/lab?view=fight&floor=4&crowd=${cards}`, { waitUntil: 'domcontentloaded' });
        await page.getByTestId('lab-board-wrap').waitFor({ timeout: 60_000 });
        await expect.poll(() => page.locator('#card-shapes').count()).toBeGreaterThanOrEqual(cards);
        await page.waitForTimeout(500);
        const seen = await page.evaluate(selector => {
          const over = (a: DOMRect, b: DOMRect) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
          const badges = [...document.querySelectorAll<HTMLElement>(selector)]
            .map(el => ({ id: el.dataset.testid ?? '', box: el.getBoundingClientRect() })).filter(b => b.box.width > 0);
          const shapes = [...document.querySelectorAll('#card-shapes svg circle, #card-shapes svg polygon, #card-shapes svg path')]
            .map(el => el.getBoundingClientRect()).filter(r => r.width > 6 && r.height > 6);
          const covered = shapes.flatMap(s => badges.filter(b => over(s, b.box)).map(b => b.id));
          const stacked = badges.flatMap((a, i) => badges.slice(i + 1).filter(b => over(a.box, b.box)).map(b => `${a.id} on ${b.id}`));
          return { badges: badges.length, shapes: shapes.length, covered, stacked };
        }, BADGES);
        expect(seen.badges, `${cards} cards: badges are drawn`).toBeGreaterThanOrEqual(cards);
        expect(seen.shapes, `${cards} cards: shapes are drawn`).toBeGreaterThanOrEqual(cards);
        expect(seen.covered, `${cards} cards: badges on shapes`).toEqual([]);
        expect(seen.stacked, `${cards} cards: badges on badges`).toEqual([]);
      }
    });
  }
}
