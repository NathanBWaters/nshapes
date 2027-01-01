import { spawn, type ChildProcess } from 'child_process';
import * as path from 'path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { LAB_DIFFICULTIES } from '../src/lab/difficulty';
import { assertAllTextVisible } from './support/textVisible';

/** Two phones climb together through the real co-op server, run on this machine (`npm run test:e2e:coop`; not part of CI). */
const COOP_PORT = Number(process.env.COOP_TEST_PORT || 8787);
const COOP_SERVER_URL = `http://127.0.0.1:${COOP_PORT}`;
const KEY = 'trioevo-storage\\';

async function isWorkerHealthy(): Promise<boolean> {
  try {
    const res = await fetch(`${COOP_SERVER_URL}/health`);
    if (!res.ok) return false;
    const json = (await res.json()) as { ok?: boolean };
    return json?.ok === true;
  } catch {
    return false;
  }
}

async function startLocalCoopWorker(): Promise<ChildProcess | null> {
  if (await isWorkerHealthy()) {
    return null;
  }
  const workerDir = path.resolve(__dirname, '../workers/coop-room');
  const child = spawn(
    'npx',
    ['wrangler', 'dev', '--port', String(COOP_PORT), '--local', '--ip', '127.0.0.1'],
    {
      cwd: workerDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: '1' },
    }
  );

  let logs = '';
  child.stdout?.on('data', chunk => {
    logs += String(chunk);
  });
  child.stderr?.on('data', chunk => {
    logs += String(chunk);
  });

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`wrangler dev exited prematurely (${child.exitCode}):\n${logs}`);
    }
    if (await isWorkerHealthy()) {
      return child;
    }
    await new Promise(resolve => setTimeout(resolve, 350));
  }

  child.kill('SIGKILL');
  throw new Error(`Timed out waiting for local wrangler dev on ${COOP_SERVER_URL}:\n${logs}`);
}

async function stopLocalCoopWorker(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await new Promise<void>(resolve => {
    const timer = setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL');
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const phone = async (browser: Browser, name: string, isNew = false): Promise<{ page: Page; errors: string[] }> => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  if (!isNew) await page.addInitScript(prefix => {
    localStorage.setItem(`${prefix}spotlight_guides_v1`, JSON.stringify({ version: 1, seenIds: [], disabledAll: true }));
    if (!localStorage.getItem(`${prefix}summit_progress`)) localStorage.setItem(`${prefix}summit_progress`, JSON.stringify({ v: 1, demoDone: true, climbs: 2, heroes: ['Corgi'], lastHero: 'Corgi' }));
  }, KEY);
  return { page, errors };
};

let worker: ChildProcess | null = null;
test.beforeAll(async () => { test.setTimeout(60_000); worker = await startLocalCoopWorker(); });
test.afterAll(async () => { await stopLocalCoopWorker(worker); });

test('two friends: a room, an invite link, both ready, and the same foe on two boards', async ({ browser }) => {
  test.setTimeout(150_000);
  const server = encodeURIComponent(COOP_SERVER_URL);
  const host = await phone(browser, 'host'), guest = await phone(browser, 'guest');

  await host.page.goto(`/?coopServer=${server}`, { waitUntil: 'domcontentloaded' });
  await host.page.getByTestId('menu-party').click({ timeout: 60_000 });
  await host.page.getByTestId('coop-create-btn').click({ timeout: 20_000 });
  await expect(host.page.getByTestId('coop-room-code')).toHaveText(/^[A-Z0-9]{4,8}$/, { timeout: 20_000 });
  const code = (await host.page.getByTestId('coop-room-code').innerText()).trim();

  await guest.page.goto(`/?coop=${code}&coopServer=${server}`, { waitUntil: 'domcontentloaded' });
  await expect(guest.page.getByTestId('coop-room-code')).toHaveText(code, { timeout: 60_000 });
  await host.page.waitForTimeout(700);
  await assertAllTextVisible(host.page, 'Lobby, host');
  await assertAllTextVisible(guest.page, 'Lobby, guest');

  await guest.page.getByTestId('coop-ready-btn').click();
  await host.page.getByTestId('coop-ready-btn').click();
  await host.page.getByTestId('coop-start-btn').click({ timeout: 20_000 });
  for (const { page } of [host, guest]) {
    await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('coop-ally-hud')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('card-slot-0-0')).toBeVisible({ timeout: 20_000 });
  }
  await host.page.waitForTimeout(900);
  await assertAllTextVisible(host.page, 'Co-op fight');
  expect([...host.errors, ...guest.errors]).toEqual([]);
});

test('a friend who has never played learns the rule before Ready, and still plays the same fight', async ({ browser }) => {
  test.setTimeout(150_000);
  const server = encodeURIComponent(COOP_SERVER_URL);
  const host = await phone(browser, 'host'), friend = await phone(browser, 'friend', true);
  await host.page.goto(`/?coopServer=${server}`, { waitUntil: 'domcontentloaded' });
  await host.page.getByTestId('menu-party').click({ timeout: 60_000 });
  await host.page.getByTestId('coop-create-btn').click({ timeout: 20_000 });
  await expect(host.page.getByTestId('coop-room-code')).toHaveText(/^[A-Z0-9]{4,8}$/, { timeout: 20_000 });
  const code = (await host.page.getByTestId('coop-room-code').innerText()).trim();
  await friend.page.goto(`/?coop=${code}&coopServer=${server}`, { waitUntil: 'domcontentloaded' });
  await expect(friend.page.getByTestId('coop-room-code')).toHaveText(code, { timeout: 60_000 });

  await friend.page.getByTestId('coop-ready-btn').click();
  await expect(friend.page.getByTestId('lab-lesson-rule')).toBeVisible();
  await friend.page.waitForTimeout(400);
  await assertAllTextVisible(friend.page, 'The rule, in a party');
  await friend.page.getByTestId('lab-lesson-go').click();
  for (let i = 0; i < 8 && (await friend.page.getByTestId('lab-set-quiz').count()); i++) {
    const said = await friend.page.getByTestId('lab-quiz-check').getAttribute('aria-label');
    const isSet = said!.split('. ').every(line => new Set(line.split(': ')[1].split(', ')).size !== 2);
    await friend.page.getByTestId(isSet ? 'lab-quiz-yes' : 'lab-quiz-no').click();
    await friend.page.getByTestId('lab-quiz-next').click();
    await friend.page.waitForTimeout(300);
  }
  // The lesson ends in the lobby, with Ready pressed.
  await expect(friend.page.getByTestId('coop-room-code')).toHaveText(code);
  await host.page.getByTestId('coop-ready-btn').click();
  await host.page.getByTestId('coop-start-btn').click({ timeout: 20_000 });
  for (const { page } of [host, friend]) await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 30_000 });
  await friend.page.waitForTimeout(900);
  for (const at of [0, 1]) await friend.page.locator('[data-testid^="card-slot-"]').nth(at).click();
  await expect(friend.page.getByTestId('lab-learn-check')).toBeVisible();
  expect([...host.errors, ...friend.errors]).toEqual([]);
});

/** Three cards that are not a Set, whatever this floor counts. The page that says why is read and closed, or left open. */
const missASet = async (page: Page, leaveOpen = false) => {
  const cards = page.locator('[data-testid="lab-board-wrap"] [data-testid^="card-slot-"] [aria-label]');
  const traits = (await cards.evaluateAll(els => els.map(e => e.getAttribute('aria-label') ?? '')))
    .flatMap((label, at) => { const m = /^(\d) (orange|blue|purple) (\w+) (\w+)/.exec(label); return m ? [{ at, is: m.slice(1) }] : []; });
  const wrong = traits.flatMap((a, i) => traits.slice(i + 1).flatMap((b, j) => traits.slice(i + j + 2).map(c => [a, b, c])))
    .find(trio => trio[0].is.some((_, t) => new Set(trio.map(card => card.is[t])).size === 2));
  for (const card of wrong ?? []) await cards.nth(card.at).click({ timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(1100);
  if (leaveOpen) return;
  await page.getByTestId('lab-miss-got-it').click({ timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(350);
};

test('a party that loses a floor on Relaxed can try it again together, with every heart back', async ({ browser }) => {
  test.setTimeout(170_000);
  const server = encodeURIComponent(COOP_SERVER_URL);
  const host = await phone(browser, 'host'), guest = await phone(browser, 'guest');
  await host.page.goto(`/?coopServer=${server}`, { waitUntil: 'domcontentloaded' });
  await host.page.getByTestId('menu-party').click({ timeout: 60_000 });
  await host.page.getByTestId('coop-create-btn').click({ timeout: 20_000 });
  await expect(host.page.getByTestId('coop-room-code')).toHaveText(/^[A-Z0-9]{4,8}$/, { timeout: 20_000 });
  const code = (await host.page.getByTestId('coop-room-code').innerText()).trim();
  await guest.page.goto(`/?coop=${code}&coopServer=${server}`, { waitUntil: 'domcontentloaded' });
  await expect(guest.page.getByTestId('coop-room-code')).toHaveText(code, { timeout: 60_000 });

  // The host picks the easiest one, and the friend sees it.
  await host.page.getByTestId('lab-difficulty-relaxed').click();
  await expect(guest.page.getByTestId('lab-difficulty-line')).toHaveText(LAB_DIFFICULTIES.find(d => d.id === 'relaxed')!.line, { timeout: 10_000 });
  await host.page.waitForTimeout(500);
  await assertAllTextVisible(host.page, 'Lobby with four difficulties');
  await guest.page.getByTestId('coop-ready-btn').click();
  await host.page.getByTestId('coop-ready-btn').click();
  await host.page.getByTestId('coop-start-btn').click({ timeout: 20_000 });
  const friends = [host.page, guest.page];
  for (const page of friends) await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 30_000 });
  await host.page.waitForTimeout(1200);

  const defeated = (page: Page) => page.getByTestId('lab-defeat-screen').count();
  for (let round = 0; round < 2; round++) {
    if (round === 1) {
      // The friend loses the last heart first, and is still reading why when the party loses and the host goes on.
      const caged = guest.page.getByTestId('coop-cage-overlay');
      for (let i = 0; i < 12 && !(await caged.count()); i++) { await guest.page.getByTestId('lab-miss-got-it').click({ timeout: 300 }).catch(() => {}); await guest.page.waitForTimeout(350); await missASet(guest.page, true); }
      await expect(guest.page.getByTestId('lab-miss-sheet')).toContainText('The clock is still running!');
      for (let i = 0; i < 12 && !(await defeated(host.page)); i++) await missASet(host.page);
    } else await Promise.all(friends.map(async page => { for (let i = 0; i < 12 && !(await defeated(page)); i++) await missASet(page); }));
    for (const page of friends) await expect(page.getByTestId('lab-defeat-screen')).toBeVisible({ timeout: 20_000 });
    // The miss that ended it is explained over the end screen.
    for (const page of round === 1 ? [host.page] : friends) {
      await page.getByTestId('lab-miss-got-it').click({ timeout: 2_000 }).catch(() => {});
      await expect(page.getByTestId('lab-miss-sheet')).toBeHidden({ timeout: 5_000 });
    }
    if (round === 1) await expect(guest.page.getByTestId('lab-miss-sheet')).toBeVisible();
    await expect(guest.page.getByTestId('lab-retry-floor')).toHaveCount(0);
    await expect(guest.page.getByText('Your host can try this floor again')).toBeVisible();
    await expect(host.page.getByTestId('lab-retry-floor')).toContainText('Retry Floor 1');
    if (round === 0) await assertAllTextVisible(host.page, 'A lost floor, in a party');
    await host.page.getByTestId('lab-retry-floor').click();
    for (const page of friends) {
      await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('card-slot-0-0')).toBeVisible({ timeout: 20_000 });
    }
    await host.page.waitForTimeout(1200);
    // What was wrong on the old board is not in the way of the new one.
    for (const page of friends) await expect(page.getByTestId('lab-miss-sheet')).toHaveCount(0);
  }
  expect([...host.errors, ...guest.errors]).toEqual([]);
});
