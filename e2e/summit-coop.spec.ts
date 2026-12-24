import { spawn, type ChildProcess } from 'child_process';
import * as path from 'path';
import { expect, test, type Browser, type Page } from '@playwright/test';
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

const phone = async (browser: Browser, name: string): Promise<{ page: Page; errors: string[] }> => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  await page.addInitScript(prefix => {
    localStorage.setItem(`${prefix}spotlight_guides_v1`, JSON.stringify({ version: 1, seenIds: [], disabledAll: true }));
    if (!localStorage.getItem(`${prefix}summit_progress`)) localStorage.setItem(`${prefix}summit_progress`, JSON.stringify({ v: 1, demoDone: true, climbs: 2, lastHero: 'Corgi' }));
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
