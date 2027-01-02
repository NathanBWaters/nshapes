import { expect, test, type Page } from '@playwright/test';
import { advanceAfterLabFloorWin, createLabRunForFighter, LAB_FINAL_FLOOR, startLabFloor } from '../src/lab/engine';
import { isValidCombination } from '../src/utils/gameUtils';
import { assertAllTextVisible, assertNothingScrolls } from './support/textVisible';

/** The whole game from the front door: a new player's demo, Start and Resume, and what a win brings. */
const KEY = 'trioevo-storage\\';
const PHONES = [{ width: 320, height: 568 }, { width: 393, height: 852 }] as const;
const NO_GUIDES = JSON.stringify({ version: 1, seenIds: [], disabledAll: true });
const RETURNING = JSON.stringify({ v: 1, demoDone: true, climbs: 2, heroes: ['Corgi'], lastHero: 'Corgi', lastDifficulty: 'challenging' });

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

/** Answers the question on screen from the line that a screen reader is given: "Color: orange, orange, blue". */
const answerQuiz = async (page: Page, wrong = false) => {
  const said = await page.getByTestId('lab-quiz-check').getAttribute('aria-label');
  const isSet = said!.split('. ').every(line => new Set(line.split(': ')[1].split(', ')).size !== 2);
  await page.getByTestId(isSet !== wrong ? 'lab-quiz-yes' : 'lab-quiz-no').click();
  await expect(page.getByTestId('lab-quiz-next')).toBeVisible();
};

/** Plays the demo by reading what it asks for and the cards' own labels, as a screen reader user would. */
const playDemo = async (page: Page) => {
  let quizzed = false;
  // The rule first, as one picture.
  await expect(page.getByTestId('lab-demo-rule-page')).toContainText('2 and 1');
  await assertNothingScrolls(page, 'The rule');
  await page.getByTestId('lab-demo-go').click();
  let missed = false;
  for (let turn = 0; turn < 60 && !(await page.getByTestId('lab-setup-screen').count()); turn++) {
    // Tapping fast can pick three cards of a board that has just changed: its page is read and closed like any other.
    if (await page.getByTestId('lab-miss-got-it').count()) {
      await page.getByTestId('lab-miss-got-it').click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(350);
      continue;
    }
    if (await page.getByTestId('lab-quiz-yes').count()) {
      // The first answer is wrong on purpose: it is explained, and its kind comes back at the end.
      const wrong = !quizzed;
      quizzed = true;
      await answerQuiz(page, wrong);
      await page.waitForTimeout(300);
      await assertAllTextVisible(page, `Quiz, ${wrong ? 'wrong' : 'right'} answer`);
      if (wrong) await expect(page.getByTestId('lab-demo-line')).toContainText('2 and 1 is never a Match!');
      await page.getByTestId('lab-quiz-next').click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(250);
      continue;
    }
    if (await page.getByTestId('lab-quiz-next').count()) {
      quizzed = true;
      await page.getByTestId('lab-quiz-next').click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(250);
      continue;
    }
    const goals = await page.$$eval('[data-testid^="lab-demo-goal-"]', els => els.map(e => (e as HTMLElement).dataset.testid!.slice(14)));
    const goal = goals.find(g => !g.endsWith('-done'))?.split(':');
    const cards = page.locator('[data-testid="lab-board-wrap"] [data-testid^="card-slot-"] [aria-label]');
    const seen = (await cards.evaluateAll(els => els.map((e, at) => ({
      at,
      label: e.getAttribute('aria-label')!.toLowerCase(),
      selected: (e.textContent ?? '').includes('✓'),
    }))))
      .map(c => ({ ...c, color: COLORS.findIndex(x => c.label.includes(x)), shape: SHAPES.findIndex(x => c.label.includes(x)) })).filter(c => c.color >= 0 && c.shape >= 0);
    const kinds = (t: typeof seen, k: 'color' | 'shape') => new Set(t.map(c => c[k])).size;
    const fits = (t: typeof seen) => {
      const c = kinds(t, 'color'), s = kinds(t, 'shape');
      if (!goal || goal[1] === 'any') return c !== 2 && s !== 2;
      const [lesson, want] = goal;
      if (lesson === 'color' || lesson === 'shape') return want === 'mix' ? kinds(t, lesson) === 3 : kinds(t, lesson) === 1;
      return want === 'mix' ? c === 3 && s === 3 : want === 'color' ? c === 1 && s === 3 : s === 1 && c === 3;
    };
    const trios = seen.flatMap((a, i) => seen.slice(i + 1).flatMap((b, j) => seen.slice(i + j + 2).map(c => [a, b, c])));
    // Somebody who does not know the rule yet gets it wrong first. The page says why, and cannot be switched off here.
    const wrong = missed || goal?.[0] !== 'color' ? undefined : trios.find(t => kinds(t, 'color') === 2);
    if (wrong) {
      missed = true;
      for (const card of wrong) await cards.nth(card.at).click();
      await expect(page.getByTestId('lab-miss-sheet')).toContainText('Color must be:', { timeout: 5_000 });
      await expect(page.getByTestId('lab-miss-never')).toHaveCount(0);
      await page.waitForTimeout(900);
      await assertAllTextVisible(page, 'A wrong pick in the demo');
      await assertNothingScrolls(page, 'A wrong pick in the demo');
      await page.getByTestId('lab-miss-got-it').click();
      await expect(page.getByTestId('lab-miss-sheet')).toBeHidden({ timeout: 5_000 });
      continue;
    }
    const trio = trios.find(fits);
    if (trio) {
      const wantSet = new Set(trio.map(c => c.at));
      for (const stray of seen.filter(c => c.selected && !wantSet.has(c.at))) {
        await cards.nth(stray.at).click({ timeout: 1500 }).catch(() => {});
      }
      for (const card of trio) {
        if (!card.selected) await cards.nth(card.at).click({ timeout: 1500 }).catch(() => {});
      }
    }
    await page.waitForTimeout(900);
  }
  expect([quizzed, missed]).toEqual([true, true]);
};

for (const size of PHONES) {
  test(`a new player: START HERE, the demo, then picking a hero (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watch(page);
    await page.setViewportSize(size);
    await seed(page, { spotlight_guides_v1: JSON.stringify({ version: 1, seenIds: ['lab_shop_intro'], disabledAll: true }) });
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
    // Played to the end, it brings the first Shop's guide back, and leaves tips off for who turned them off.
    expect(await stored(page, 'spotlight_guides_v1')).toEqual({ version: 1, seenIds: [], disabledAll: true });
    expect(await stored(page, 'lab_run')).toBeNull();
    await assertNothingScrolls(page, 'Pick a hero');

    // Three heroes, one of them picked; then how hard, on its own screen; and the easiest one is really what is played.
    await expect(page.getByTestId('lab-hero-Panda')).toBeVisible();
    await page.getByTestId('lab-start-run').click();
    await expect(page.getByTestId('lab-difficulty-screen')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    await assertAllTextVisible(page, 'How hard');
    await assertNothingScrolls(page, 'How hard');
    await page.getByTestId('lab-difficulty-relaxed').click();
    await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(700);
    await assertAllTextVisible(page, 'The first fight');
    // No card gives the answer away, and none glows, in the first real fight.
    const { run, fight } = await stored(page, 'lab_run');
    expect([run.difficulty, run.fighter, run.floor, fight.hiddenChestSlot, fight.enemy.abilityId ?? null, fight.activeHintCardIds ?? []]).toEqual(['relaxed', 'Panda', 1, null, null, []]);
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
  await page.getByTestId('lab-difficulty-challenging').click();
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
  const before = await stored(page, 'lab_run');
  expect([before.run.fighter, before.run.difficulty, before.run.floor]).toEqual(['Corgi', 'challenging', 1]);

  // Match a real Set mid-fight (avoiding Golden Ball so Floor 1 never 1-shots into KillCam before pausing)
  const { board, activeAttributes } = before.fight as ReturnType<typeof startLabFloor>['fight'];
  const validTrios = board
    .flatMap((_, a) => board.slice(a + 1).flatMap((__, j) => board.slice(a + j + 2).map((___, k) => [a, a + j + 1, a + j + k + 2])))
    .filter(at => isValidCombination(at.map(i => board[i]), activeAttributes).isValid);
  const validTrio = validTrios.find(at => at.every(i => !board[i].isGoldenBall)) ?? validTrios[0]!;
  await page.waitForTimeout(1200);
  const slots = page.locator('[data-testid^="card-slot-"]');
  for (const idx of validTrio) await slots.nth(idx).click();
  await page.waitForTimeout(900);

  // Take a break, go to the Main Menu from there, then hit Resume
  await page.getByTestId('lab-pause').click();
  await page.getByTestId('lab-fight-exit').click();
  await expect(page.getByTestId('menu-start')).toContainText('Floor 1 · Corgi', { timeout: 20_000 });
  const paused = await stored(page, 'lab_run');
  expect(paused.fight.matches).toBeGreaterThanOrEqual(1);
  expect(paused.fight.foeHp).toBeLessThan(before.fight.foeMaxHp);
  expect(paused.fight.timeLeftMs).toBeLessThan(before.fight.timerTotalMs);

  // Reload the page completely, confirm Resume still shows the exact mid-fight spot
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('menu-start')).toContainText('Floor 1 · Corgi', { timeout: 60_000 });
  await page.waitForTimeout(400);
  await assertAllTextVisible(page, 'Main menu, a climb under way');
  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
  const resumed = await stored(page, 'lab_run');
  expect(resumed.fight.board).toEqual(paused.fight.board);
  expect(resumed.fight.foeHp).toBe(paused.fight.foeHp);
  expect(resumed.fight.matches).toBe(paused.fight.matches);
  expect(errors).toEqual([]);
});

test('quit in the Shop via Back button, come back to the exact same Shop with purchases kept', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  let run = createLabRunForFighter('Corgi', 21, { difficulty: 'challenging', unlockedItems: [] });
  for (let i = 0; i < 2; i++) { const f = startLabFloor(run); run = advanceAfterLabFloorWin(f.run, { ...f.fight, foeHp: 0, status: 'won' }); }
  run = { ...run, coins: 120, pendingTreasure: null };
  await page.setViewportSize(PHONES[0]);
  await seed(page, { summit_progress: RETURNING, lab_run: JSON.stringify({ v: 1, run, fight: null }) });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid^="lab-shop-price-"]')).toHaveCount(run.shop!.offers.length);

  // Buy an offer & reroll, then hit Back to Main Menu and hit Resume
  const buyIdx = run.shop!.offers.findIndex(o => !o.sold && o.price <= 120 && o.kind !== 'craft');
  expect(buyIdx).toBeGreaterThanOrEqual(0);
  await page.getByTestId(`lab-shop-offer-${buyIdx}`).click();
  await page.waitForTimeout(250);
  await page.getByTestId('lab-shop-reroll').click();
  await page.waitForTimeout(250);
  const beforeBack = await stored(page, 'lab_run');

  await page.getByTestId('lab-shop-exit').click();
  await expect(page.getByTestId('menu-start')).toContainText(`Floor ${run.floor} · Corgi`, { timeout: 20_000 });
  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 20_000 });
  const afterResume = await stored(page, 'lab_run');
  expect(afterResume.run.phase).toBe('shop');
  expect(afterResume.run.coins).toBe(beforeBack.run.coins);
  expect(afterResume.run.shop.offers.map((o: { itemId: string }) => o.itemId)).toEqual(
    beforeBack.run.shop.offers.map((o: { itemId: string }) => o.itemId)
  );
  expect(errors).toEqual([]);
});

test('Auto Buy sits beside Roll, steps through build-smart buys and rolls on a 500 ms beat, and triggers its returning-player spotlight once', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  let run = createLabRunForFighter('Emperor Penguin', 7, { difficulty: 'standard', unlockedItems: [] });
  const f = startLabFloor(run);
  run = { ...advanceAfterLabFloorWin(f.run, { ...f.fight, foeHp: 0, status: 'won' }), coins: 95, pendingTreasure: null };
  await page.setViewportSize(PHONES[0]);
  await seed(page, {
    summit_progress: RETURNING,
    // Returning player: already saw `lab_shop_intro`, has NOT seen `lab_shop_auto_buy` yet!
    spotlight_guides_v1: JSON.stringify({ version: 1, seenIds: ['lab_shop_intro', 'lab_shop_lock'], disabledAll: false }),
    lab_run: JSON.stringify({ v: 1, run, fight: null }),
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('menu-start').click({ timeout: 60_000 });
  await expect(page.getByTestId('lab-shop-view')).toBeVisible({ timeout: 20_000 });

  // Returning-player Auto Buy spotlight appears cleanly and dismisses on tap
  await expect(page.getByTestId('spotlight-dialogue')).toContainText('Auto Buy', { timeout: 10_000 });
  await page.getByTestId('spotlight-next').click();
  await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 5_000 });

  // Verify layout & zero text clipping on 320px iPhone SE with Lock + Roll + Auto Buy!
  await page.waitForTimeout(300);
  await assertAllTextVisible(page, 'Shop with Auto Buy 320×568');

  // Verify Auto Buy is positioned directly to the right of Roll
  const rollBox = await page.getByTestId('lab-shop-reroll').boundingBox();
  const autoBox = await page.getByTestId('lab-shop-auto-buy').boundingBox();
  expect(rollBox && autoBox && autoBox.x > rollBox.x).toBe(true);

  // Trigger Auto Buy and let it run its 500 ms beats to completion
  const coinsBefore = (await stored(page, 'lab_run')).run.coins as number;
  await page.getByTestId('lab-shop-auto-buy').click();
  await expect(page.getByTestId('lab-stall-note')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByTestId('lab-shop-auto-buy')).toContainText('Auto Buy', { timeout: 12_000 });

  // The hero says how it went, in a bubble that is all on the smallest phone.
  await expect(page.getByTestId('lab-stall-note-done')).toBeVisible();
  const noteBox = await page.getByTestId('lab-stall-note').boundingBox();
  expect(noteBox && noteBox.x >= 0 && noteBox.x + noteBox.width <= 320).toBe(true);
  await page.waitForTimeout(250);
  await assertAllTextVisible(page, 'Shop after Auto Buy 320×568');

  // A tap on it opens every note, newest first, and both go away again.
  await page.getByTestId('lab-stall-note-open').click();
  await expect(page.getByTestId('lab-auto-buy-build-pill')).toContainText('Laser build');
  await expect(page.getByTestId('lab-auto-buy-entry-0')).toBeVisible();
  await page.getByTestId('lab-auto-buy-ledger-dismiss').click();
  await expect(page.getByTestId('lab-auto-buy-ledger')).toBeHidden({ timeout: 3_000 });
  await page.getByTestId('lab-stall-note-close').click();
  await expect(page.getByTestId('lab-stall-note')).toBeHidden({ timeout: 3_000 });

  const after = (await stored(page, 'lab_run')).run;
  expect(after.coins).toBeLessThan(coinsBefore);
  expect(after.stats.shopBuys).toBeGreaterThanOrEqual(1);
  expect(after.activeDares ?? []).toHaveLength(0);
  expect(after.relics).not.toContain('tardigrade-shell');
  expect(after.relics).not.toContain('prism-veil');
  expect(after.relics).not.toContain('bone-dice');
  expect(errors).toEqual([]);
});

test('Endless Floor 13 March Hare pause via Back -> Main Menu -> Resume keeps Floor 13 mid-fight state', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  let run = createLabRunForFighter('March Hare', 57649, { difficulty: 'standard', unlockedItems: [] });
  run = { ...run, floor: 13, weapons: [...run.weapons, 'blast-powder'] };
  const started = startLabFloor(run);
  const bigFight = { ...started.fight, matches: 2 };
  const initialFoeHp = bigFight.foeHp;
  await page.setViewportSize(PHONES[1]);
  await seed(page, {
    summit_progress: RETURNING,
    lab_run: JSON.stringify({ v: 1, run: started.run, fight: bigFight }),
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('menu-start')).toContainText('Floor 13 · March Hare', { timeout: 60_000 });
  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });

  // Match 1 valid Set on Endless Floor 13 (fires March Hare's 3rd-Set Salvo + Blast Powder!)
  const { board, activeAttributes } = bigFight;
  const validTrio = board
    .flatMap((_, a) => board.slice(a + 1).flatMap((__, j) => board.slice(a + j + 2).map((___, k) => [a, a + j + 1, a + j + k + 2])))
    .find(at => isValidCombination(at.map(i => board[i]), activeAttributes).isValid)!;
  await page.waitForTimeout(1000);
  const slots = page.locator('[data-testid^="card-slot-"]');
  for (const idx of validTrio) await slots.nth(idx).click();
  await page.waitForTimeout(900);

  // Back to Main Menu -> Resume -> still Floor 13 mid-fight!
  await page.getByTestId('lab-pause').click();
  await page.getByTestId('lab-fight-exit').click();
  await expect(page.getByTestId('menu-start')).toContainText('Floor 13 · March Hare', { timeout: 20_000 });
  const paused = await stored(page, 'lab_run');
  expect(paused.run.floor).toBe(13);
  expect(paused.fight.matches).toBe(3);
  expect(paused.fight.foeHp).toBeLessThan(initialFoeHp);

  await page.getByTestId('menu-start').click();
  await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
  const resumed = await stored(page, 'lab_run');
  expect(resumed.run.floor).toBe(13);
  expect(resumed.fight.matches).toBe(3);
  expect(resumed.fight.foeHp).toBe(paused.fight.foeHp);
  expect(errors).toEqual([]);
});

for (const size of PHONES) {
  test(`a first Shop by doing, then the new trait, then a fight that explains a miss (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = watch(page);
    const f = startLabFloor(createLabRunForFighter('Corgi', 21, { difficulty: 'standard', unlockedItems: [], isFirstRun: true }));
    const run = { ...advanceAfterLabFloorWin(f.run, { ...f.fight, foeHp: 0, status: 'won' }), pendingTreasure: null };
    await page.setViewportSize(size);
    await seed(page, {
      spotlight_guides_v1: JSON.stringify({ version: 1, seenIds: ['lab_hidden_chest', 'lab_marked_card', 'lab_pinata_auto'], disabledAll: false }),
      summit_progress: JSON.stringify({ v: 1, demoDone: true, climbs: 1, lastHero: 'Corgi', taught: ['color', 'shape'], practice: {} }),
      lab_run: JSON.stringify({ v: 1, run, fight: null }),
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('menu-start').click({ timeout: 60_000 });

    // Buy a card, it works by itself, then the way out. Nothing else is on the screen yet.
    await expect(page.getByTestId('spotlight-dialogue')).toContainText('Tap a card to buy it!', { timeout: 20_000 });
    for (const id of ['lab-shop-lock-0', 'lab-shop-auto-buy', 'lab-shop-see-foe']) await expect(page.getByTestId(id)).toHaveCount(0);
    await assertNothingScrolls(page, 'The first Shop');
    const coins = run.coins, at = run.shop!.offers.findIndex(o => o.price <= coins), price = run.shop!.offers[at].price;
    await page.waitForTimeout(800);
    // Whoever does not know a card can ask, also while the guide is open.
    await page.getByTestId(`lab-shop-why-${at}`).click();
    await expect(page.getByTestId('lab-item-explain-how')).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(900);
    await assertAllTextVisible(page, 'What a card does');
    await page.getByTestId('lab-item-explain-got-it').click();
    await expect(page.getByTestId('lab-item-explain')).toBeHidden({ timeout: 5_000 });
    expect((await stored(page, 'lab_run')).run.coins).toBe(coins);
    await page.getByTestId(`lab-shop-offer-${at}`).click();
    await expect(page.getByTestId('spotlight-dialogue')).toContainText('It works by itself!', { timeout: 10_000 });
    await page.waitForTimeout(600);
    await assertAllTextVisible(page, 'The Shop guide');
    await page.getByTestId('spotlight-next').click();
    await expect(page.getByTestId('spotlight-dialogue')).toContainText('or fight!', { timeout: 10_000 });
    expect((await stored(page, 'lab_run')).run.coins).toBe(coins - price);
    await page.waitForTimeout(600);
    await page.getByTestId('spotlight-next').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 5_000 });

    // Count is new on floor 2.
    await page.getByTestId('lab-shop-next-floor').click();
    await expect(page.getByTestId('lab-lesson-line')).toContainText('New trait: Count!');
    await page.waitForTimeout(400);
    await assertAllTextVisible(page, 'Lesson');
    await page.getByTestId('lab-lesson-go').click();
    for (let i = 0; i < 3; i++) {
      await answerQuiz(page);
      await page.waitForTimeout(300);
      await assertAllTextVisible(page, `Lesson, question ${i + 1}`);
      await page.getByTestId('lab-quiz-next').click();
      await page.waitForTimeout(300);
    }
    // Then who is waiting up there, on a screen of its own.
    await expect(page.getByTestId('lab-foe-intro')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(700);
    await assertAllTextVisible(page, 'The next foe');
    await assertNothingScrolls(page, 'The next foe');
    await page.getByTestId('lab-foe-go').click();
    await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 10_000 });
    expect((await stored(page, 'summit_progress')).taught).toEqual(['color', 'shape', 'number']);

    // A miss says why, in the cards that were picked.
    const { board, activeAttributes } = (await stored(page, 'lab_run')).fight as ReturnType<typeof startLabFloor>['fight'];
    const miss = [...Array(8)].map((_, i) => [0, 1, i + 2]).find(trio => !isValidCombination(trio.map(i => board[i]), activeAttributes).isValid)!;
    await page.waitForTimeout(700);
    const slots = page.locator('[data-testid^="card-slot-"]');
    await slots.nth(miss[0]).click();
    await slots.nth(miss[1]).click();
    await expect(page.getByTestId('lab-learn-check')).toBeVisible();
    await slots.nth(miss[2]).click();
    // The game stops: a page with the cards, the trait that broke and what it has to be. The clock waits with it.
    await expect(page.getByTestId('lab-miss-sheet')).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(900);
    await expect(page.getByTestId('lab-miss-sheet')).toContainText('Not a Match!');
    await assertAllTextVisible(page, 'Why it was not a Set');
    await assertNothingScrolls(page, 'Why it was not a Set');
    await page.getByTestId('lab-miss-got-it').click();
    await expect(page.getByTestId('lab-miss-sheet')).toBeHidden({ timeout: 5_000 });

    // "Don't show this again" leaves one short line, and the rule is a tap away.
    await page.waitForTimeout(700);
    for (const i of miss) await slots.nth(i).click();
    await page.getByTestId('lab-miss-never').click({ timeout: 5_000 });
    await expect(page.getByTestId('lab-miss-sheet')).toBeHidden({ timeout: 5_000 });
    await page.waitForTimeout(700);
    for (const i of miss) await slots.nth(i).click();
    await expect(page.getByTestId('lab-miss-note')).toContainText('Not a Match.');
    await page.waitForTimeout(700);
    await expect(page.getByTestId('lab-miss-sheet')).toHaveCount(0);
    await assertAllTextVisible(page, 'Why it was not a Set, in one line');
    // The break: the clock stands still, every card lies face down, and the rule is one tap away.
    await page.getByTestId('lab-pause').click();
    await expect(page.getByTestId('lab-pause-page')).toBeVisible();
    await page.waitForTimeout(700);
    await assertAllTextVisible(page, 'The break');
    await assertNothingScrolls(page, 'The break');
    await expect(page.getByTestId('card-back')).toHaveCount(await slots.count());
    const stopped = await page.getByTestId('lab-clock').getAttribute('aria-label');
    await page.getByTestId('lab-rule-btn').click();
    await expect(page.getByTestId('lab-rule-card')).toBeVisible();
    await page.waitForTimeout(1500);
    await assertAllTextVisible(page, 'The rule, in the break');
    await assertNothingScrolls(page, 'The rule, in the break');
    expect(await page.getByTestId('lab-clock').getAttribute('aria-label')).toBe(stopped);
    await page.getByTestId('lab-rule-back').click();
    await page.getByTestId('lab-pause-go').click();
    await expect(page.getByTestId('lab-pause-page')).toHaveCount(0);
    await expect(page.getByTestId('card-back')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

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
  // Read live cards from the rendered DOM (enemy abilities like `spike_trapper` may arm & re-finalize the board after load!).
  const colorMap: Record<string, 'red' | 'green' | 'purple'> = { orange: 'red', blue: 'green', purple: 'purple' };
  const shapeMap: Record<string, 'oval' | 'diamond' | 'squiggle'> = { circle: 'oval', triangle: 'diamond', bolt: 'squiggle' };
  const liveCards = await page.locator('[data-testid^="card-slot-"]').evaluateAll(els =>
    els.map((el, idx) => {
      const lbl = (el.getAttribute('aria-label') || el.querySelector('[aria-label]')?.getAttribute('aria-label') || '').toLowerCase();
      return { idx, lbl };
    })
  );
  const parsed = liveCards.map(({ idx, lbl }) => {
    const m = lbl.match(/\b([123])\s+(orange|blue|purple)\s+(solid|striped|open)\s+(circle|triangle|bolt)\b/);
    return m
      ? { id: `dom-${idx}`, number: Number(m[1]) as 1 | 2 | 3, color: colorMap[m[2]], shading: m[3] as 'solid' | 'striped' | 'open', shape: shapeMap[m[4]], selected: false }
      : fight.board[idx];
  });
  const { activeAttributes } = fight;
  const trio = parsed.flatMap((_, a) => parsed.slice(a + 1).flatMap((_x, j) => parsed.slice(a + j + 2).map((_y, k) => [a, a + j + 1, a + j + k + 2])))
    .find(at => isValidCombination(at.map(i => parsed[i]), activeAttributes).isValid)!;
  for (const at of trio) await page.locator('[data-testid^="card-slot-"]').nth(at).click();

  await expect(page.getByTestId('lab-win-rewards')).toBeVisible({ timeout: 30_000 });
  // One prize at a time, the hardest one first, and nothing beside it.
  for (const id of ['big_brain', 'challenging', 'standard']) {
    await expect(page.getByTestId(`lab-reward-look-${id}`)).toBeVisible();
    await expect(page.locator('[data-testid^="lab-reward-look-"]')).toHaveCount(1);
    await page.getByTestId('lab-next-prize').click();
  }
  expect((await stored(page, 'summit_progress')).rewards.looks).toEqual(['standard', 'challenging', 'big_brain']);
  expect(errors).toEqual([]);
});

for (const size of PHONES) {
  test(`a win brings a look, a hero and an item, and four friends get their story and their photo (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = watch(page);
    await page.setViewportSize(size);
    await seed(page, {});
    await page.goto('/dev/lab?view=victory&fighter=Panda&seed=7&unlock=none&crew=4', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('lab-win-rewards')).toBeVisible({ timeout: 60_000 });
    // The look, the hero, the item: one after the other.
    expect((await stored(page, 'summit_progress')).rewards.looks).toEqual(['standard']);
    await expect(page.getByTestId('lab-reward-hero')).toHaveCount(0);
    await page.waitForTimeout(900);
    await assertAllTextVisible(page, 'A new look');
    await assertNothingScrolls(page, 'A new look');
    await page.getByTestId('lab-look-wear-standard').click();
    await expect(page.getByTestId('lab-look-wear-standard')).toContainText('Take it off');
    await page.getByTestId('lab-next-prize').click();
    await expect(page.getByTestId('lab-reward-hero')).toContainText('Sly Fox');
    await page.waitForTimeout(600);
    await assertAllTextVisible(page, 'A new hero');
    await page.getByTestId('lab-next-prize').click();
    await expect(page.getByTestId('lab-reward-item-iron-bamboo')).toBeVisible();
    await page.waitForTimeout(600);
    await assertAllTextVisible(page, 'A new item');
    await assertNothingScrolls(page, 'A new item');
    await page.getByTestId('lab-next-prize').click();
    await page.waitForTimeout(600);
    await assertAllTextVisible(page, 'Who was who');

    await expect(page.locator('[data-testid="lab-crew-story"] [data-testid^="lab-crew-"]')).toHaveCount(4);
    await page.getByTestId('lab-take-photo').click();
    await expect(page.getByTestId('lab-photo-stage')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('lab-photo-snap').click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('lab-photo-save').click({ timeout: 20_000 })]);
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    expect(errors).toEqual([]);
  });
}
