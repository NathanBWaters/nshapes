import { spawn, type ChildProcess } from 'child_process';
import * as os from 'os';
import * as path from 'path';
import { expect, test, type Browser, type Page, type WebSocketRoute } from '@playwright/test';
import { LAB_DIFFICULTIES } from '../src/lab/difficulty';
import { assertAllTextVisible } from './support/textVisible';

/** Two phones climb together through the real co-op server, run on this machine (`npm run test:e2e:coop`; not part of CI). */
/** A server for each worker: the first one to finish stops its own, not the one the others still play on. */
const COOP_PORT = Number(process.env.COOP_TEST_PORT || 8787) + Number(process.env.TEST_PARALLEL_INDEX || 0);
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
    ['wrangler', 'dev', '--port', String(COOP_PORT), '--inspector-port', String(COOP_PORT + 40), '--persist-to', path.join(os.tmpdir(), `trioevo-coop-${COOP_PORT}`), '--local', '--ip', '127.0.0.1'],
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

interface Phone { page: Page; errors: string[] }
const phone = async (browser: Browser, name: string, { isNew = false, small = false } = {}): Promise<Phone> => {
  const context = await browser.newContext({ viewport: small ? { width: 320, height: 568 } : { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  if (!isNew) await page.addInitScript(prefix => {
    localStorage.setItem(`${prefix}spotlight_guides_v1`, JSON.stringify({ version: 1, seenIds: [], disabledAll: true }));
    if (!localStorage.getItem(`${prefix}summit_progress`)) localStorage.setItem(`${prefix}summit_progress`, JSON.stringify({ v: 1, demoDone: true, climbs: 2, heroes: ['Corgi'], lastHero: 'Corgi', taught: ['color', 'shape', 'number', 'shading'] }));
  }, KEY);
  return { page, errors };
};
const server = encodeURIComponent(COOP_SERVER_URL);

let worker: ChildProcess | null = null;
test.beforeAll(async () => { test.setTimeout(60_000); worker = await startLocalCoopWorker(); });
test.afterAll(async () => { await stopLocalCoopWorker(worker); });

/** One makes a team, the other follows the link they were sent. */
const meet = async (host: Page, guest: Page): Promise<string> => {
  await host.goto(`/?coopServer=${server}`, { waitUntil: 'domcontentloaded' });
  await host.getByTestId('menu-party').click({ timeout: 60_000 });
  await host.getByTestId('coop-create-btn').click({ timeout: 20_000 });
  await expect(host.getByTestId('coop-room-code')).toHaveText(/^[A-Z0-9]{4}$/, { timeout: 20_000 });
  const code = (await host.getByTestId('coop-room-code').innerText()).replace(/\s/g, '');
  await guest.goto(`/?coop=${code}&coopServer=${server}`, { waitUntil: 'domcontentloaded' });
  await expect(guest.getByTestId('coop-team')).toBeVisible({ timeout: 60_000 });
  return code;
};
/** Nobody has to say that they are ready: the gold button works as soon as everybody is in. */
const start = async (host: Page, guest: Page) => {
  await expect(guest.getByTestId('coop-in')).toBeVisible({ timeout: 20_000 });
  await expect(host.getByTestId('coop-start-btn')).toContainText('Start!', { timeout: 20_000 });
  await host.getByTestId('coop-start-btn').click({ timeout: 20_000 });
  for (const page of [host, guest]) {
    await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('card-slot-0-0')).toBeVisible({ timeout: 20_000 });
  }
};

test('two friends: an invite link, one button, and the same foe on two boards', async ({ browser }) => {
  test.setTimeout(150_000);
  const host = await phone(browser, 'host', { small: true }), guest = await phone(browser, 'guest');
  await meet(host.page, guest.page);
  await expect(guest.page.getByTestId('coop-in')).toBeVisible({ timeout: 20_000 });
  await host.page.waitForTimeout(700);
  await assertAllTextVisible(host.page, 'The team, who starts');
  await assertAllTextVisible(guest.page, 'The team, a friend');
  await start(host.page, guest.page);
  for (const { page } of [host, guest]) await expect(page.getByTestId('coop-team-row')).toBeVisible({ timeout: 20_000 });
  await host.page.waitForTimeout(900);
  await assertAllTextVisible(host.page, 'Co-op fight');

  // One tap on a friend: everybody, and the code to come back with.
  await host.page.getByTestId('coop-team-open').click();
  await expect(host.page.getByTestId('coop-team-page')).toBeVisible();
  await host.page.waitForTimeout(500);
  await assertAllTextVisible(host.page, 'Everybody');
  await host.page.getByTestId('coop-team-close').click();

  // Leaving is asked first, and the menu leads straight back into the fight.
  await guest.page.getByTestId('lab-pause').click();
  await expect(guest.page.getByTestId('lab-pause-page')).toContainText('The clock is still running!');
  await guest.page.waitForTimeout(500);
  await assertAllTextVisible(guest.page, 'The menu, with friends');
  await guest.page.getByTestId('lab-fight-exit').click();
  await guest.page.getByTestId('coop-ask-go').click();
  await expect(host.page.getByTestId('coop-team-row')).toContainText('Away', { timeout: 20_000 });
  await guest.page.getByTestId('menu-party').click({ timeout: 20_000 });
  await expect(guest.page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 30_000 });
  await expect(host.page.getByTestId('coop-team-row')).not.toContainText('Away', { timeout: 20_000 });
  expect([...host.errors, ...guest.errors]).toEqual([]);
});

test('a friend who has never played sees their friend, learns the rule, and plays the same fight', async ({ browser }) => {
  test.setTimeout(150_000);
  const host = await phone(browser, 'host'), friend = await phone(browser, 'friend', { isNew: true, small: true });
  await meet(host.page, friend.page);
  await friend.page.waitForTimeout(500);
  await assertAllTextVisible(friend.page, 'The team, a new friend');
  await friend.page.getByTestId('coop-learn').click();
  await expect(friend.page.getByTestId('lab-lesson-rule')).toBeVisible();
  await friend.page.waitForTimeout(400);
  await assertAllTextVisible(friend.page, 'The rule, in a team');
  await friend.page.getByTestId('lab-lesson-go').click();
  for (let i = 0; i < 8 && (await friend.page.getByTestId('lab-set-quiz').count()); i++) {
    const said = await friend.page.getByTestId('lab-quiz-check').getAttribute('aria-label');
    const isSet = said!.split('. ').every(line => new Set(line.split(': ')[1].split(', ')).size !== 2);
    await friend.page.getByTestId(isSet ? 'lab-quiz-yes' : 'lab-quiz-no').click();
    await friend.page.getByTestId('lab-quiz-next').click();
    await friend.page.waitForTimeout(300);
  }
  // The lesson ends with the team, and that is all it takes to be in.
  await start(host.page, friend.page);
  await friend.page.waitForTimeout(900);
  for (const at of [0, 1]) await friend.page.locator('[data-testid^="card-slot-"]').nth(at).click();
  await expect(friend.page.getByTestId('lab-learn-check')).toBeVisible();
  expect([...host.errors, ...friend.errors]).toEqual([]);
});

/** Every three cards on the board, as what they are. */
const threes = async (page: Page) => {
  const cards = page.locator('[data-testid="lab-board-wrap"] [data-testid^="card-slot-"] [aria-label]');
  const traits = (await cards.evaluateAll(els => els.map(e => e.getAttribute('aria-label') ?? '')))
    .flatMap((label, at) => { const m = /^(\d) (orange|blue|purple) (\w+) (\w+)/.exec(label); return m ? [{ at, is: m.slice(1) }] : []; });
  return { cards, trios: traits.flatMap((a, i) => traits.slice(i + 1).flatMap((b, j) => traits.slice(i + j + 2).map(c => [a, b, c]))) };
};
const broken = (trio: { is: string[] }[]) => trio[0].is.some((_, t) => new Set(trio.map(card => card.is[t])).size === 2);

test('a line that goes dead in a fight: no Set is lost, and none counts twice', async ({ browser }) => {
  test.setTimeout(150_000);
  const host = await phone(browser, 'host'), guest = await phone(browser, 'guest');
  const lines: WebSocketRoute[] = [];
  let dead = false;
  // A foe that no lucky Set can beat, or there would be nothing left to compare.
  await host.page.routeWebSocket(/\/room\//, line => {
    const far = line.connectToServer();
    line.onMessage(m => { far.send(String(m).replace(/"bossMaxHp":\d+/, '"bossMaxHp":9000')); });
    far.onMessage(m => { line.send(m); });
  });
  await guest.page.routeWebSocket(/\/room\//, line => {
    const far = line.connectToServer();
    line.onMessage(m => { if (!dead) far.send(m); });
    far.onMessage(m => { if (!dead) line.send(m); });
    lines.push(line);
  });
  await meet(host.page, guest.page);
  await start(host.page, guest.page);
  const left = async (page: Page) => Number(/(\d+)/.exec((await page.getByTestId('lab-enemy-hp').innerText()).replace(/,/g, ''))?.[1] ?? NaN);
  const aSet = async (page: Page) => {
    const before = await left(page), { cards, trios } = await threes(page);
    for (const card of trios.find(trio => !broken(trio)) ?? []) await cards.nth(card.at).click({ timeout: 1500 });
    await expect.poll(() => left(page), { timeout: 15_000 }).toBeLessThan(before);
    await page.waitForTimeout(2500);
  };
  await guest.page.waitForTimeout(1200);
  await aSet(guest.page);
  await expect.poll(async () => (await left(host.page)) - (await left(guest.page)), { timeout: 10_000 }).toBe(0);

  // Both at once: the foe's health only ever goes down, on both phones, and ends the same.
  const watch = (page: Page) => page.evaluate(() => new Promise<number[]>(done => {
    const seen: number[] = [], look = setInterval(() => {
      const at = Number(/(\d+)/.exec((document.querySelector('[data-testid="lab-enemy-hp"]')?.textContent ?? '').replace(/,/g, ''))?.[1]);
      if (at !== seen[seen.length - 1]) seen.push(at);
    }, 16);
    setTimeout(() => { clearInterval(look); done(seen); }, 7000);
  }));
  const [seenHost, seenGuest] = await Promise.all([watch(host.page), watch(guest.page), aSet(host.page), aSet(guest.page)]);
  for (const seen of [seenHost, seenGuest]) expect(seen).toEqual([...seen].sort((a, b) => b - a));
  expect(await left(host.page)).toBe(await left(guest.page));

  const full = await left(host.page);
  dead = true;
  await aSet(guest.page);
  const mine = await left(guest.page);
  expect(mine).toBeLessThan(full);
  expect(await left(host.page)).toBe(full);
  dead = false;
  await lines[lines.length - 1].close({ code: 3001, reason: 'gone' });
  await expect.poll(() => left(host.page), { timeout: 20_000 }).toBe(mine);
  await guest.page.waitForTimeout(1500);
  expect([await left(host.page), await left(guest.page)]).toEqual([mine, mine]);
  expect([...host.errors, ...guest.errors]).toEqual([]);
});

/** Three cards that are not a Set, whatever this floor counts. The page that says why is read and closed, or left open. */
const missASet = async (page: Page, leaveOpen = false) => {
  const { cards, trios } = await threes(page), wrong = trios.find(broken);
  for (const card of wrong ?? []) await cards.nth(card.at).click({ timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(1100);
  if (leaveOpen) return;
  await page.getByTestId('lab-miss-got-it').click({ timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(350);
};

test('a team that loses a floor on Relaxed can try it again together, with every heart back', async ({ browser }) => {
  test.setTimeout(170_000);
  const host = await phone(browser, 'host', { small: true }), guest = await phone(browser, 'guest');
  await meet(host.page, guest.page);

  // The leader picks the easiest one on a page of its own, and the friend sees it.
  await host.page.getByTestId('coop-difficulty').click();
  await host.page.getByTestId('lab-difficulty-relaxed').click();
  await expect(guest.page.getByTestId('coop-difficulty')).toContainText(LAB_DIFFICULTIES.find(d => d.id === 'relaxed')!.name, { timeout: 10_000 });
  await start(host.page, guest.page);
  const friends = [host.page, guest.page];
  await host.page.waitForTimeout(1200);

  const defeated = (page: Page) => page.getByTestId('lab-defeat-screen').count();
  for (let round = 0; round < 2; round++) {
    if (round === 1) {
      // The friend loses the last heart first, and is still reading why when the team loses and the leader goes on.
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
    await expect(guest.page.getByTestId('lab-coop-waits')).toContainText('can try this floor again');
    await expect(host.page.getByTestId('lab-retry-floor')).toContainText('Retry Floor 1');
    if (round === 0) await assertAllTextVisible(host.page, 'A lost floor, in a team');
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
