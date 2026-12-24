import { expect, test, type Page } from '@playwright/test';
import { advanceAfterLabFloorWin, createLabRunForFighter, LAB_FINAL_FLOOR, startLabFloor } from '../src/lab/engine';
import { isValidCombination } from '../src/utils/gameUtils';
import { assertAllTextVisible } from './support/textVisible';

/** The whole game from the front door: a new player's demo, Start and Resume, and what a win brings. */
const KEY = 'trioevo-storage\\';
const PHONES = [{ width: 320, height: 568 }, { width: 393, height: 852 }] as const;
const NO_GUIDES = JSON.stringify({ version: 1, seenIds: [], disabledAll: true });
const RETURNING = JSON.stringify({ v: 1, demoDone: true, climbs: 2, lastHero: 'Corgi', lastDifficulty: 'challenging' });

const seed = (page: Page, stores: Record<string, string>) => page.addInitScript(([prefix, all]) => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  for (const [k, v] of Object.entries(all as Record<string, string>)) localStorage.setItem(`${prefix}${k}`, v);
}, [KEY, { spotlight_guides_v1: NO_GUIDES, ...stores }] as const);
const stored = (page: Page, key: string) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), `${KEY}${key}`);
const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return errors;
};

const COLORS = ['orange', 'blue', 'purple'], SHAPES = ['circle', 'triangle', 'bolt'];
const VALUE: Record<string, number> = { red: 0, green: 1, purple: 2, oval: 0, diamond: 1, squiggle: 2 };

/** Plays the demo by reading what it asks for and the cards' own labels, as a screen reader user would. */
const playDemo = async (page: Page) => {
  for (let turn = 0; turn < 60 && !(await page.getByTestId('lab-setup-screen').count()); turn++) {
    const goals = await page.$$eval('[data-testid^="lab-demo-goal-"]', els => els.map(e => (e as HTMLElement).dataset.testid!.slice(14)));
    const goal = goals.find(g => !g.endsWith('-done'))?.split(':');
    const cards = page.locator('[data-testid="lab-board-wrap"] [aria-label]');
    const seen = (await cards.evaluateAll(els => els.map((e, at) => ({ at, label: e.getAttribute('aria-label')!.toLowerCase() }))))
      .map(c => ({ at: c.at, color: COLORS.findIndex(x => c.label.includes(x)), shape: SHAPES.findIndex(x => c.label.includes(x)) })).filter(c => c.color >= 0 && c.shape >= 0);
    const kinds = (t: typeof seen, k: 'color' | 'shape') => new Set(t.map(c => c[k])).size;
    const fits = (t: typeof seen) => {
      const c = kinds(t, 'color'), s = kinds(t, 'shape');
      if (!goal) return c !== 2 && s !== 2;
      const [lesson, want] = goal;
      if (lesson === 'color' || lesson === 'shape') return want === 'mix' ? kinds(t, lesson) === 3 : kinds(t, lesson) === 1 && t[0][lesson] === VALUE[want];
      return want === 'mix' ? c === 3 && s === 3 : want === 'color' ? c === 1 && s === 3 : s === 1 && c === 3;
    };
    const trio = seen.flatMap((a, i) => seen.slice(i + 1).flatMap((b, j) => seen.slice(i + j + 2).map(c => [a, b, c]))).find(fits);
    if (trio) for (const card of trio) await cards.nth(card.at).click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(900);
  }
};

for (const size of PHONES) {
  test(`a new player: START HERE, the demo, then picking a hero (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watch(page);
    await page.setViewportSize(size);
    await seed(page, {});
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start-here')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(400);
    await assertAllTextVisible(page, 'Main menu, new player');
    await page.getByTestId('menu-start').click();
    await expect(page.getByTestId('lab-demo-line')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('lab-demo-skip')).toBeVisible();
    await page.waitForTimeout(700);
    await assertAllTextVisible(page, 'Demo');
    await playDemo(page);
    await expect(page.getByTestId('lab-setup-welcome')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    await assertAllTextVisible(page, 'Pick a hero');
    expect((await stored(page, 'summit_progress')).demoDone).toBe(true);
    expect(await stored(page, 'lab_run')).toBeNull();

    await page.getByTestId('lab-back-menu').click();
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('menu-start-here')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('quit in the middle of a fight, come back to the same floor and the same cards', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  await page.setViewportSize(PHONES[1]);
  await seed(page, { summit_progress: RETURNING });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-hero-Corgi')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('lab-start-run').click();
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
  const before = await stored(page, 'lab_run');
  expect([before.run.fighter, before.run.difficulty, before.run.floor]).toEqual(['Corgi', 'challenging', 1]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('menu-start')).toContainText('Floor 1 · Corgi', { timeout: 60_000 });
  await page.waitForTimeout(400);
  await assertAllTextVisible(page, 'Main menu, a climb under way');
  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
  expect((await stored(page, 'lab_run')).fight.board).toEqual(before.fight.board);
  expect(errors).toEqual([]);
});

test('quit in the Shop, come back to the same Shop', async ({ page }) => {
  test.setTimeout(90_000);
  let run = createLabRunForFighter('Corgi', 21, { difficulty: 'challenging', unlockedItems: [] });
  for (let i = 0; i < 2; i++) { const f = startLabFloor(run); run = advanceAfterLabFloorWin(f.run, { ...f.fight, foeHp: 0, status: 'won' }); }
  await page.setViewportSize(PHONES[0]);
  await seed(page, { summit_progress: RETURNING, lab_run: JSON.stringify({ v: 1, run, fight: null }) });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid^="lab-shop-price-"]')).toHaveCount(run.shop!.offers.length);
  expect((await stored(page, 'lab_run')).run.shop.offers.map((o: { itemId: string }) => o.itemId)).toEqual(run.shop!.offers.map(o => o.itemId));
});

test('the last blow on Big Brain, played for real, brings all three looks and keeps them', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  let run = createLabRunForFighter('Corgi', 77, { difficulty: 'big_brain' });
  run = { ...run, floor: LAB_FINAL_FLOOR };
  const started = startLabFloor(run), fight = { ...started.fight, foeHp: 1 };
  await page.setViewportSize(PHONES[1]);
  await seed(page, { summit_progress: RETURNING, lab_run: JSON.stringify({ v: 1, run: started.run, fight }) });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(900);
  const { board, activeAttributes } = fight;
  const trio = board.flatMap((_, a) => board.slice(a + 1).flatMap((_x, j) => board.slice(a + j + 2).map((_y, k) => [a, a + j + 1, a + j + k + 2])))
    .find(at => isValidCombination(at.map(i => board[i]), activeAttributes).isValid)!;
  for (const at of trio) await page.locator('[data-testid^="card-slot-"]').nth(at).click();

  await expect(page.getByTestId('lab-win-rewards')).toBeVisible({ timeout: 30_000 });
  for (const id of ['standard', 'challenging', 'big_brain']) await expect(page.getByTestId(`lab-reward-look-${id}`)).toBeAttached();
  await expect(page.getByTestId('lab-next-look')).toHaveCount(0);
  expect((await stored(page, 'summit_progress')).rewards.looks).toEqual(['standard', 'challenging', 'big_brain']);
  expect(errors).toEqual([]);
});

for (const size of PHONES) {
  test(`a win brings a look, a hero and an item, and four friends get their story and their photo (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = watch(page);
    await page.setViewportSize(size);
    await seed(page, {});
    await page.goto('/dev/lab?view=victory&fighter=Sly%20Fox&seed=7&unlock=none&crew=4', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('lab-win-rewards')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('lab-reward-hero')).toContainText('Raccoon');
    await expect(page.getByTestId('lab-reward-item-lightning-tail')).toBeVisible();
    await page.waitForTimeout(900);
    await assertAllTextVisible(page, 'Victory');

    expect((await stored(page, 'summit_progress')).rewards.looks).toEqual(['standard']);
    await page.getByTestId('lab-look-wear-standard').click();
    await expect(page.getByTestId('lab-look-wear-standard')).toContainText('Take it off');
    await assertAllTextVisible(page, 'Dressed');
    await expect(page.getByTestId('lab-next-look')).toContainText('Challenging');

    await expect(page.locator('[data-testid="lab-crew-story"] [data-testid^="lab-crew-"]')).toHaveCount(4);
    await page.getByTestId('lab-take-photo').click();
    await expect(page.getByTestId('lab-photo-stage')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('lab-photo-snap').click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('lab-photo-save').click({ timeout: 20_000 })]);
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    expect(errors).toEqual([]);
  });
}
