import { test, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const COOP_PORT = Number(process.env.COOP_TEST_PORT || 8787);
const COOP_SERVER_URL = `http://127.0.0.1:${COOP_PORT}`;
const COOP_WS_BASE = `ws://127.0.0.1:${COOP_PORT}`;
const SHOT_DIR = process.env.COOP_SHOT_DIR || '';

function readAct1SummitHp(): { r0: number; r1: number; r2Elite: number; boss: number } {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/spire/data/encounters.ts'), 'utf8');
  const match = src.match(
    /SUMMIT_HP_CURVE[\s\S]*?1:\s*\{\s*start:\s*(\d+),\s*end:\s*(\d+),\s*eliteMult:\s*([\d.]+),\s*boss:\s*(\d+)/
  );
  if (!match) {
    throw new Error('Could not parse Act 1 SUMMIT_HP_CURVE from src/spire/data/encounters.ts');
  }
  const start = Number(match[1]);
  const end = Number(match[2]);
  const eliteMult = Number(match[3]);
  const boss = Number(match[4]);
  return {
    r0: start,
    r1: Math.round(start * Math.pow(end / Math.max(1, start), 1 / 5)),
    r2Elite: Math.round(start * Math.pow(end / Math.max(1, start), 2 / 5) * eliteMult),
    boss,
  };
}

const ACT1_HP = readAct1SummitHp();

async function maybeShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: false });
}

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

async function readFoeHp(page: Page): Promise<{ hp: number; max: number }> {
  const label = await page.getByTestId('run-foe-hp').getAttribute('aria-label');
  const match = label ? /Foe health\s+(\d+)\s+of\s+(\d+)/i.exec(label) : null;
  if (!match) {
    throw new Error(`Unexpected run-foe-hp aria-label: "${label}"`);
  }
  return { hp: Number.parseInt(match[1], 10), max: Number.parseInt(match[2], 10) };
}

async function assertAllTextVisible(page: Page, contextLabel: string): Promise<void> {
  const violations = await page.evaluate(label => {
    const out: string[] = [];
    const vw = window.innerWidth;

    if (document.documentElement.scrollWidth > vw + 2) {
      out.push(
        `[${label}] Document horizontal overflow: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${vw}`
      );
    }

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

      const parentStyle = getComputedStyle(parent);
      const allowsEllipsis = parentStyle.textOverflow === 'ellipsis';
      const checkRect = allowsEllipsis ? parent.getBoundingClientRect() : rect;

      if (checkRect.left < -2 || checkRect.right > vw + 2) {
        out.push(
          `[${label}] Text clipped off viewport (${Math.round(checkRect.left)}..${Math.round(checkRect.right)} vs 0..${vw}): "${text.slice(0, 60)}"`
        );
        continue;
      }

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
    }

    return out;
  }, contextLabel);

  expect(violations, `Layout/text clipping violations on ${contextLabel}`).toEqual([]);
}

interface WsHarness {
  ws: WebSocket;
  messages: Record<string, unknown>[];
  send: (msg: Record<string, unknown>) => void;
  waitFor: (predicate: (msg: Record<string, unknown>) => boolean, timeoutMs?: number) => Promise<Record<string, unknown>>;
  close: () => void;
}

async function openCoopWs(
  code: string,
  params: { playerId: string; name: string; fighter: string }
): Promise<WsHarness> {
  const query = new URLSearchParams({
    playerId: params.playerId,
    name: params.name,
    fighter: params.fighter,
  });
  const ws = new WebSocket(`${COOP_WS_BASE}/room/${code}/ws?${query.toString()}`);
  const messages: Record<string, unknown>[] = [];
  const waiters: {
    predicate: (msg: Record<string, unknown>) => boolean;
    resolve: (msg: Record<string, unknown>) => void;
  }[] = [];

  ws.addEventListener('message', ev => {
    const raw = typeof ev.data === 'string' ? ev.data : '';
    if (!raw || raw === 'pong') return;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      messages.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].predicate(parsed)) {
          const w = waiters.splice(i, 1)[0];
          w.resolve(parsed);
        }
      }
    } catch {
      // ignore non-JSON frames
    }
  });

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WebSocket open timeout')), 10_000);
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolve();
    });
    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('WebSocket connection error'));
    });
  });

  return {
    ws,
    messages,
    send: msg => ws.send(JSON.stringify(msg)),
    waitFor: (predicate, timeoutMs = 15_000) => {
      const existing = messages.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve, reject) => {
        const entry = {
          predicate,
          resolve: (m: Record<string, unknown>) => {
            clearTimeout(timer);
            resolve(m);
          },
        };
        const timer = setTimeout(() => {
          const idx = waiters.indexOf(entry);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error(`Timed out waiting for co-op WS message (received ${messages.length})`));
        }, timeoutMs);
        waiters.push(entry);
      });
    },
    close: () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    },
  };
}

test.describe('Starfall Summit 2P Co-Op (Real Cloudflare DO + Two-Browser E2E)', () => {
  test.describe.configure({ mode: 'serial' });

  let workerProcess: ChildProcess | null = null;

  test.beforeAll(async () => {
    test.setTimeout(60_000);
    workerProcess = await startLocalCoopWorker();
  });

  test.afterAll(async () => {
    await stopLocalCoopWorker(workerProcess);
    workerProcess = null;
  });

  test('Full Two-Browser Duo Climb: Non-OG Fighters & Stats → Invite Join → Back-to-Back Battles (1→2→Elite→Campfire→Event→Shop Gift→Act 1 Boss→Act 2)', async ({
    browser,
  }) => {
    test.setTimeout(360_000);

    const vp = { width: 390, height: 844 };
    const hostCtx = await browser.newContext({ viewport: vp });
    const guestCtx = await browser.newContext({ viewport: vp });
    const hostPage = await hostCtx.newPage();
    const guestPage = await guestCtx.newPage();

    const hostErrors: string[] = [];
    const guestErrors: string[] = [];
    hostPage.on('pageerror', err => hostErrors.push(err.message));
    guestPage.on('pageerror', err => guestErrors.push(err.message));

    const dismissSpotlightIfOpen = async (page: Page) => {
      const exitBtn = page.getByTestId('spotlight-exit-all');
      if (await exitBtn.isVisible().catch(() => false)) {
        await exitBtn.click();
        await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 }).catch(() => {});
      }
    };

    const dismissWardrobeUnlockIfOpen = async (page: Page) => {
      const wardrobeBtn = page.getByTestId('wardrobe-unlock-continue');
      if (await wardrobeBtn.isVisible().catch(() => false)) {
        await wardrobeBtn.click();
        await page.waitForTimeout(200);
      }
    };

    const waitForRewardScreen = async (page: Page, timeout: number) => {
      const wardrobeBtn = page.getByTestId('wardrobe-unlock-continue');
      const reward = page.getByTestId('spire-reward-screen');
      await expect(wardrobeBtn.or(reward).first()).toBeVisible({ timeout });
      if (await wardrobeBtn.isVisible().catch(() => false)) {
        await wardrobeBtn.click();
        await page.waitForTimeout(200);
      }
      await expect(reward).toBeVisible({ timeout: 20_000 });
    };

    const finishRewardDraft = async (page: Page) => {
      await page.waitForTimeout(350);
      await dismissWardrobeUnlockIfOpen(page);
      await dismissSpotlightIfOpen(page);
      if (await page.getByTestId('spire-reward-next-stage').isVisible().catch(() => false)) {
        await page.getByTestId('spire-reward-next-stage').click();
        await page.waitForTimeout(150);
      }
      await dismissSpotlightIfOpen(page);
      if (await page.getByTestId('spire-weapon-draft').isVisible().catch(() => false)) {
        const pickBtn = page.getByTestId('spire-draft-pick-0');
        const label = ((await pickBtn.innerText().catch(() => '')) || '').trim();
        if (/swap/i.test(label) && (await page.getByTestId('spire-draft-skip').isVisible().catch(() => false))) {
          await page.getByTestId('spire-draft-skip').click();
        } else {
          await pickBtn.click();
        }
        await page.waitForTimeout(150);
      }
      await dismissSpotlightIfOpen(page);
      if (await page.getByTestId('spire-skill-draft').isVisible().catch(() => false)) {
        const skillPick = page.getByTestId('spire-skill-pick-0');
        if (await skillPick.isVisible().catch(() => false)) {
          await skillPick.click();
          await page.waitForTimeout(150);
        }
      }
      await dismissSpotlightIfOpen(page);
      if (await page.getByTestId('spire-evo-draft').isVisible().catch(() => false)) {
        const evoPick = page.getByTestId('spire-evo-pick-0');
        if (await evoPick.isVisible().catch(() => false)) {
          await evoPick.click();
          await page.waitForTimeout(150);
        }
      }
      await dismissSpotlightIfOpen(page);
      while (await page.getByTestId('spire-reward-next-stage').isVisible().catch(() => false)) {
        await page.getByTestId('spire-reward-next-stage').click();
        await page.waitForTimeout(150);
        if (await page.getByTestId('spire-draft-pick-0').isVisible().catch(() => false)) {
          const label = ((await page.getByTestId('spire-draft-pick-0').innerText().catch(() => '')) || '').trim();
          if (/swap/i.test(label) && (await page.getByTestId('spire-draft-skip').isVisible().catch(() => false))) {
            await page.getByTestId('spire-draft-skip').click();
          } else {
            await page.getByTestId('spire-draft-pick-0').click();
          }
        } else if (await page.getByTestId('spire-skill-pick-0').isVisible().catch(() => false)) {
          await page.getByTestId('spire-skill-pick-0').click();
        } else if (await page.getByTestId('spire-evo-pick-0').isVisible().catch(() => false)) {
          await page.getByTestId('spire-evo-pick-0').click();
        }
        await page.waitForTimeout(150);
      }
      await page.getByTestId('spire-reward-continue').click();
    };

    const enterCombatViaPreview = async (p1: Page, p2: Page) => {
      await expect(p1.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15_000 });
      await expect(p2.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15_000 });
      await dismissSpotlightIfOpen(p1);
      await dismissSpotlightIfOpen(p2);
      await p1.getByTestId('spire-enter-fight').click();
      await p2.getByTestId('spire-enter-fight').click();
      await expect(p1.getByTestId('run-stage')).toBeVisible({ timeout: 15_000 });
      await expect(p2.getByTestId('run-stage')).toBeVisible({ timeout: 15_000 });
    };

    try {
      // (a) Host opens Summit Setup, creates a Duo room against the real local Cloudflare DO
      await hostPage.goto(
        `/?mode=summit&seed=4242&autoplayer=true&coopServer=${encodeURIComponent(COOP_SERVER_URL)}`
      );
      await expect(hostPage.getByTestId('spire-setup')).toBeVisible({ timeout: 25_000 });
      await hostPage.waitForTimeout(500);
      await dismissSpotlightIfOpen(hostPage);
      await hostPage.getByTestId('spire-mode-coop').click();
      await expect(hostPage.getByTestId('coop-create-btn')).toBeVisible({ timeout: 10_000 });

      await hostPage.getByTestId('coop-create-btn').click();
      await expect(hostPage.getByTestId('coop-room-code')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('coop-connection-status')).toContainText('CONNECTED', {
        timeout: 15_000,
      });

      // Verify Ready Up copy consistency & starter stats kit UI in Co-Op lobby
      await expect(hostPage.getByTestId('coop-lobby')).toContainText('Tap Ready Up when set');
      await expect(hostPage.getByTestId('coop-lobby')).not.toContainText('Tap Ready when set');
      await expect(hostPage.getByTestId('coop-ready-btn')).toContainText('Ready Up');
      await expect(hostPage.getByTestId('coop-fighter-kit')).toBeVisible();

      const roomCode = (await hostPage.getByTestId('coop-room-code').innerText()).trim();
      expect(roomCode).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);

      const inviteUrl = (await hostPage.getByTestId('coop-invite-url').innerText()).trim();
      expect(inviteUrl).toContain('mode=summit');
      expect(inviteUrl).toContain(`coop=${roomCode}`);
      expect(inviteUrl).toContain('coopServer=');

      // (b) Guest opens the exact invite URL (+ autoplayer so both players fight Boss/fights together)
      const guestInviteUrl = `${inviteUrl}${inviteUrl.includes('?') ? '&' : '?'}autoplayer=true`;
      await guestPage.goto(guestInviteUrl);
      await expect(guestPage.getByTestId('coop-room-code')).toHaveText(roomCode, {
        timeout: 25_000,
      });
      await expect(guestPage.getByTestId('coop-connection-status')).toContainText('CONNECTED', {
        timeout: 15_000,
      });

      // Pick NON-OG fighters (Host: Axolotl, Guest: Ember Tiger) & verify live kit stats update!
      await hostPage.getByTestId('coop-fighter-Axolotl').click();
      await expect(hostPage.getByTestId('coop-fighter-kit')).toContainText('Axolotl');
      await expect(hostPage.getByTestId('coop-fighter-kit')).toContainText('Echo Stone');
      await expect(hostPage.getByTestId('coop-fighter-kit')).toContainText('7 HP');
      await expect(hostPage.getByTestId('coop-fighter-kit')).toContainText('3 Hints');

      await guestPage.getByTestId('coop-fighter-Ember Tiger').click();
      await expect(guestPage.getByTestId('coop-fighter-kit')).toContainText('Ember Tiger');
      await expect(guestPage.getByTestId('coop-fighter-kit')).toContainText('Flint Spark');
      await expect(guestPage.getByTestId('coop-fighter-kit')).toContainText('9 HP');

      await expect(hostPage.getByTestId('coop-ally-status')).toContainText('Ember Tiger', {
        timeout: 10_000,
      });
      await expect(guestPage.getByTestId('coop-ally-status')).toContainText('Axolotl', {
        timeout: 10_000,
      });

      await hostPage.getByTestId('coop-ready-btn').click();
      await guestPage.getByTestId('coop-ready-btn').click();

      await expect(hostPage.getByTestId('coop-ally-status')).toContainText('Ready', {
        timeout: 10_000,
      });
      await expect(hostPage.getByTestId('coop-start-btn')).toBeEnabled({ timeout: 10_000 });

      await hostPage.waitForTimeout(300);
      await assertAllTextVisible(hostPage, 'Co-Op Duo Lobby Ready (390x844)');
      await maybeShot(hostPage, '01-coop-lobby-ready');

      // Launch Duo Climb — both players enter Act 1 Map simultaneously
      await hostPage.getByTestId('coop-start-btn').click();
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('coop-banner-room-code')).toContainText(roomCode);
      await expect(guestPage.getByTestId('coop-banner-room-code')).toContainText(roomCode);

      // (c) Map Voting: dual-pin mismatch first, then consensus launch on Battle 1 (a1-r0-c0)
      await hostPage.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      await guestPage.getByTestId('spire-node-a1-r0-c1').click({ force: true });

      await expect(hostPage.getByTestId('spire-map-coop-status')).toContainText(
        'Waiting for ally to agree',
        { timeout: 10_000 }
      );
      await expect(hostPage.getByTestId('spire-node-vote-local-a1-r0-c0')).toBeVisible();
      await expect(hostPage.getByTestId('spire-node-vote-ally-a1-r0-c1')).toBeVisible();

      await hostPage.waitForTimeout(300);
      await assertAllTextVisible(hostPage, 'Co-Op Map Dual-Pin Voting (390x844)');
      await maybeShot(hostPage, '02-coop-map-dual-vote');

      // Guest agrees on a1-r0-c0 → both enter Adventure-style Before-Fight preview, then fight together!
      await guestPage.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      await enterCombatViaPreview(hostPage, guestPage);
      await expect(hostPage.getByTestId('coop-ally-hud')).toBeVisible({ timeout: 10_000 });
      await expect(guestPage.getByTestId('coop-ally-hud')).toBeVisible({ timeout: 10_000 });

      // (d) Battle 1: verify 2× co-op HP and real-time DO sync
      const b1Max = ACT1_HP.r0 * 2;
      const battle1Initial = await readFoeHp(guestPage);
      expect(battle1Initial.max).toBe(b1Max);
      expect(battle1Initial.hp).toBeGreaterThan(0);

      // Wait until Host's autoplayer lands Sets and Guest's Boss HP drops strictly below max
      await expect
        .poll(async () => (await readFoeHp(guestPage)).hp, {
          timeout: 25_000,
          message: 'Guest Boss HP should drop from Host Sets via DO',
        })
        .toBeLessThan(battle1Initial.max);

      const hostMidHp = await readFoeHp(hostPage);
      const guestMidHp = await readFoeHp(guestPage);
      expect(hostMidHp.hp).toBeLessThan(b1Max);
      expect(guestMidHp.hp).toBeLessThan(b1Max);

      await guestPage.waitForTimeout(250);
      await assertAllTextVisible(guestPage, 'Co-Op Live Twin-Critter Stage (390x844)');
      await maybeShot(guestPage, '03-coop-live-combat-stage');

      // Reconnect resilience: Guest reloads mid-fight and hydrates authoritative DO SNAPSHOT
      if (guestMidHp.hp > 0) {
        await guestPage.reload();
        await expect(
          guestPage.getByTestId('run-stage').or(guestPage.getByTestId('spire-reward-screen'))
        ).toBeVisible({ timeout: 20_000 });

        if (await guestPage.getByTestId('run-stage').isVisible()) {
          await expect
            .poll(
              async () => {
                if (
                  await guestPage
                    .getByTestId('spire-reward-screen')
                    .isVisible()
                    .catch(() => false)
                ) {
                  return { max: b1Max, hp: 0 };
                }
                return readFoeHp(guestPage);
              },
              {
                timeout: 15_000,
                message: `Reloaded Guest should hydrate ${b1Max} max HP and settle below mid-fight HP`,
              }
            )
            .toMatchObject({ max: b1Max });
          await expect
            .poll(
              async () => {
                if (
                  await guestPage
                    .getByTestId('spire-reward-screen')
                    .isVisible()
                    .catch(() => false)
                ) {
                  return 0;
                }
                return (await readFoeHp(guestPage)).hp;
              },
              {
                timeout: 15_000,
                message: `Reloaded Guest foe HP should hydrate <= pre-reload HP (< ${b1Max})`,
              }
            )
            .toBeLessThanOrEqual(guestMidHp.hp);
        }
      }

      // Wait for Battle 1 KO → BOTH advance to SpireRewardScreen with Co-Op Damage Comparison & Remaining Timer!
      await waitForRewardScreen(hostPage, 75_000);
      await waitForRewardScreen(guestPage, 20_000);
      await expect(hostPage.getByTestId('coop-damage-comparison')).toBeVisible();
      await expect(hostPage.getByTestId('spire-reward-time-left')).toBeVisible();

      // (e) Ready Barrier on Rewards: Host drafts & readies up → waits until Guest readies up!
      await finishRewardDraft(hostPage);
      await expect(hostPage.getByTestId('spire-reward-coop-status')).toContainText(
        'Waiting for Ember Tiger',
        { timeout: 10_000 }
      );
      await expect(guestPage.getByTestId('spire-reward-coop-status')).toContainText(
        'Axolotl is ready',
        { timeout: 10_000 }
      );

      await finishRewardDraft(guestPage);
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });

      // (f) BACK-TO-BACK BATTLE 2 (a1-r1-c1, Magpie):
      // Regression test for instant 0-HP win & stuck Continue button!
      await hostPage.getByTestId('spire-node-a1-r1-c1').click({ force: true });
      await guestPage.getByTestId('spire-node-a1-r1-c1').click({ force: true });
      await enterCombatViaPreview(hostPage, guestPage);

      const hostB2Hp = await readFoeHp(hostPage);
      const guestB2Hp = await readFoeHp(guestPage);
      expect(hostB2Hp.max).toBe(ACT1_HP.r1 * 2);
      expect(guestB2Hp.max).toBe(ACT1_HP.r1 * 2);
      expect(hostB2Hp.hp).toBeGreaterThan(0);
      expect(guestB2Hp.hp).toBeGreaterThan(0);

      await waitForRewardScreen(hostPage, 75_000);
      await waitForRewardScreen(guestPage, 20_000);
      await finishRewardDraft(hostPage);
      await finishRewardDraft(guestPage);
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });

      // (g) BATTLE 3 ELITE (a1-r2-c1, Bully Boar)
      await hostPage.getByTestId('spire-node-a1-r2-c1').click({ force: true });
      await guestPage.getByTestId('spire-node-a1-r2-c1').click({ force: true });
      await enterCombatViaPreview(hostPage, guestPage);

      const hostB3Hp = await readFoeHp(hostPage);
      const guestB3Hp = await readFoeHp(guestPage);
      expect(hostB3Hp.max).toBe(ACT1_HP.r2Elite * 2);
      expect(guestB3Hp.max).toBe(ACT1_HP.r2Elite * 2);
      expect(hostB3Hp.hp).toBeGreaterThan(0);
      expect(guestB3Hp.hp).toBeGreaterThan(0);

      await waitForRewardScreen(hostPage, 120_000);
      await waitForRewardScreen(guestPage, 20_000);
      await finishRewardDraft(hostPage);
      await finishRewardDraft(guestPage);
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });

      // (h) Row 3 Campfire (a1-r3-c1) -> Act (Heal Ally / Rest) & Ready Barrier
      await hostPage.getByTestId('spire-node-a1-r3-c1').click({ force: true });
      await guestPage.getByTestId('spire-node-a1-r3-c1').click({ force: true });
      await expect(hostPage.getByTestId('spire-campfire')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-campfire')).toBeVisible({ timeout: 15_000 });
      await hostPage.waitForTimeout(450);
      await dismissSpotlightIfOpen(hostPage);
      await dismissSpotlightIfOpen(guestPage);
      await hostPage.getByTestId('spire-campfire-heal-ally').click();
      await guestPage.getByTestId('spire-campfire-rest').click();
      await expect(hostPage.getByTestId('spire-campfire-leave')).toBeVisible({ timeout: 10_000 });
      await expect(guestPage.getByTestId('spire-campfire-leave')).toBeVisible({ timeout: 10_000 });
      await hostPage.getByTestId('spire-campfire-leave').click();
      await expect(hostPage.getByTestId('spire-campfire-coop-status')).toContainText(
        'Waiting for Ember Tiger',
        { timeout: 10_000 }
      );
      await guestPage.getByTestId('spire-campfire-leave').click();
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });

      // (i) Row 4 Mystery Event (a1-r4-c1) -> Resolve & Ready Barrier
      await hostPage.getByTestId('spire-node-a1-r4-c1').click({ force: true });
      await guestPage.getByTestId('spire-node-a1-r4-c1').click({ force: true });
      await expect(hostPage.getByTestId('spire-event')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-event')).toBeVisible({ timeout: 15_000 });
      const resolveEventPage = async (page: Page) => {
        await page.waitForTimeout(450);
        await dismissSpotlightIfOpen(page);
        for (let i = 2; i >= 0; i--) {
          const opt = page.getByTestId(`spire-event-opt-${i}`);
          if ((await opt.count()) > 0 && (await opt.isEnabled())) {
            await opt.click();
            break;
          }
        }
        if (await page.getByTestId('spire-event-weapon-skip').isVisible()) {
          await page.getByTestId('spire-event-weapon-skip').click();
        } else if (await page.getByTestId('spire-event-weapon-btn-0').isVisible()) {
          await page.getByTestId('spire-event-weapon-btn-0').click();
        }
        if (await page.getByTestId('spire-event-skill-0').isVisible()) {
          await page.getByTestId('spire-event-skill-0').click();
        }
        const forgeBtn = page.locator('[data-testid^="spire-event-forge-"]').first();
        if (await forgeBtn.isVisible()) {
          await forgeBtn.click();
        }
        await dismissSpotlightIfOpen(page);
        await expect(page.getByTestId('spire-event-leave')).toBeVisible({ timeout: 10_000 });
        await page.getByTestId('spire-event-leave').click();
      };
      await resolveEventPage(hostPage);
      await resolveEventPage(guestPage);
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });

      // (j) Row 5 Merchant Shop (a1-r5-c1) -> Host gifts weapon to Guest + Ready Barrier
      await hostPage.getByTestId('spire-node-a1-r5-c1').click({ force: true });
      await guestPage.getByTestId('spire-node-a1-r5-c1').click({ force: true });
      await expect(hostPage.getByTestId('spire-shop')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-shop')).toBeVisible({ timeout: 15_000 });
      await hostPage.waitForTimeout(450);
      await dismissSpotlightIfOpen(hostPage);
      await dismissSpotlightIfOpen(guestPage);

      await hostPage.getByTestId('spire-shop-gift-toggle').click();
      await expect(hostPage.getByTestId('spire-shop-gift-toggle')).toContainText('GIFT MODE ON');
      await expect(
        hostPage.locator('[data-testid^="spire-shop-gift-weapon-"]').first()
      ).toBeVisible({ timeout: 8_000 });

      let gifted = false;
      await expect
        .poll(
          async () => {
            if (gifted) return true;
            for (let i = 0; i < 4; i++) {
              const btn = hostPage.getByTestId(`spire-shop-gift-weapon-${i}`);
              if ((await btn.count()) > 0 && (await btn.isEnabled())) {
                await btn.click();
                gifted = true;
                return true;
              }
            }
            return false;
          },
          {
            timeout: 8_000,
            message: 'Host should afford at least one weapon gift in Row 5 shop',
          }
        )
        .toBe(true);
      expect(gifted, 'Host should afford at least one weapon gift in Row 5 shop').toBe(true);
      await expect(guestPage.getByTestId('coop-banner-notice')).toContainText('Axolotl gifted', {
        timeout: 10_000,
      });

      // Exit gift mode on Host and let both climbers buy affordable upgrades/weapons/forge for the 2× Boss!
      if ((await hostPage.getByTestId('spire-shop-gift-toggle').innerText().catch(() => '')).includes('GIFT MODE ON')) {
        await hostPage.getByTestId('spire-shop-gift-toggle').click();
        await hostPage.waitForTimeout(150);
      }
      const gearUpInShop = async (page: Page) => {
        for (let i = 0; i < 3; i++) {
          const upgBtn = page.getByTestId(`spire-shop-upgrade-${i}`);
          if ((await upgBtn.isVisible().catch(() => false)) && (await upgBtn.isEnabled().catch(() => false))) {
            await upgBtn.click();
            await page.waitForTimeout(150);
          }
        }
        for (let i = 0; i < 4; i++) {
          const beltFull = await page.getByTestId('spire-shop-belt-full').isVisible().catch(() => false);
          if (beltFull) break;
          const weapBtn = page.getByTestId(`spire-shop-weapon-${i}`);
          if ((await weapBtn.isVisible().catch(() => false)) && (await weapBtn.isEnabled().catch(() => false))) {
            await weapBtn.click();
            await page.waitForTimeout(150);
          }
        }
        const forgeToggle = page.getByTestId('spire-shop-forge-toggle');
        if ((await forgeToggle.isVisible().catch(() => false)) && (await forgeToggle.isEnabled().catch(() => false))) {
          await forgeToggle.click();
          await page.waitForTimeout(150);
          const forgeTargets = page.locator('[data-testid^="spire-shop-forge-"]');
          const count = await forgeTargets.count();
          for (let i = 0; i < count; i++) {
            const candidate = forgeTargets.nth(i);
            const tid = (await candidate.getAttribute('data-testid')) || '';
            if (tid === 'spire-shop-forge-toggle' || tid.startsWith('spire-shop-forge-preview-')) continue;
            if ((await candidate.isVisible().catch(() => false)) && (await candidate.isEnabled().catch(() => false))) {
              await candidate.click();
              await page.waitForTimeout(150);
              break;
            }
          }
        }
      };
      await gearUpInShop(hostPage);
      await gearUpInShop(guestPage);

      await hostPage.getByTestId('spire-shop-leave').click();
      await expect(hostPage.getByTestId('spire-shop-coop-status')).toContainText(
        'Waiting for Ember Tiger',
        { timeout: 10_000 }
      );
      await guestPage.getByTestId('spire-shop-leave').click();
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });

      // (k) ACT 1 BOSS (a1-r6-c1, Trap Weaver) -> Reward -> ACT 2 MAP!
      await hostPage.getByTestId('spire-node-a1-r6-c1').click({ force: true });
      await guestPage.getByTestId('spire-node-a1-r6-c1').click({ force: true });
      await enterCombatViaPreview(hostPage, guestPage);

      const hostBossHp = await readFoeHp(hostPage);
      const guestBossHp = await readFoeHp(guestPage);
      expect(hostBossHp.max).toBe(ACT1_HP.boss * 2);
      expect(guestBossHp.max).toBe(ACT1_HP.boss * 2);
      expect(hostBossHp.hp).toBeGreaterThan(0);
      expect(guestBossHp.hp).toBeGreaterThan(0);

      await waitForRewardScreen(hostPage, 180_000);
      await waitForRewardScreen(guestPage, 20_000);
      await finishRewardDraft(hostPage);
      await finishRewardDraft(guestPage);

      // Both players reach Act 2 Map & launch Act 2 Floor 1 Battle cleanly!
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('spire-map')).toContainText(/ACT 2 OF 3/i);
      await expect(guestPage.getByTestId('spire-map')).toContainText(/ACT 2 OF 3/i);

      await hostPage.getByTestId('spire-node-a2-r0-c0').click({ force: true });
      await guestPage.getByTestId('spire-node-a2-r0-c0').click({ force: true });
      await enterCombatViaPreview(hostPage, guestPage);
      const act2BattleHp = await readFoeHp(hostPage);
      expect(act2BattleHp.hp).toBeGreaterThan(0);
      expect(act2BattleHp.max).toBeGreaterThan(0);

      expect(hostErrors).toEqual([]);
      expect(guestErrors).toEqual([]);
    } finally {
      await hostCtx.close();
      await guestCtx.close();
    }
  });

  test('Live Real-DO Combat Sync: Cross-Parry Stagger, Shared Synergy, Wild Card Gift, and Brotato KO + Cheer + 1 ♥ Survive-to-Revive', async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const guestPage = await ctx.newPage();
    const pageErrors: string[] = [];
    guestPage.on('pageerror', err => pageErrors.push(err.message));

    // Create room via real Worker HTTP API & connect real Host WebSocket directly to Durable Object
    const createRes = await fetch(`${COOP_SERVER_URL}/room`, { method: 'POST' });
    expect(createRes.status).toBe(201);
    const { code } = (await createRes.json()) as { code: string; wsPath: string };
    const hostWs = await openCoopWs(code, {
      playerId: 'e2e_host_ws',
      name: 'Orange Tabby',
      fighter: 'Orange Tabby',
    });

    try {
      await hostWs.waitFor(m => m.type === 'SNAPSHOT');
      hostWs.send({ type: 'UPDATE_LOBBY', fighter: 'Orange Tabby', name: 'Orange Tabby', ready: true });

      // Real browser Guest joins via invite URL (manual play, no autoplayer)
      await guestPage.goto(
        `/?mode=summit&coop=${code}&coopServer=${encodeURIComponent(COOP_SERVER_URL)}`
      );
      await expect(guestPage.getByTestId('coop-room-code')).toHaveText(code, { timeout: 25_000 });
      await expect(guestPage.getByTestId('coop-connection-status')).toContainText('CONNECTED', {
        timeout: 15_000,
      });

      await guestPage.getByTestId('coop-fighter-Sly Fox').click();
      await guestPage.getByTestId('coop-ready-btn').click();

      // Wait until DO confirms Guest is ready, then Host launches climb
      await hostWs.waitFor(m => {
        if (m.type !== 'SNAPSHOT') return false;
        const snap = m.snapshot as { players: { playerId: string; ready: boolean }[] };
        const guest = snap.players.find(p => p.playerId !== 'e2e_host_ws');
        return Boolean(guest?.ready);
      });

      hostWs.send({ type: 'START_CLIMB', seed: 4242, ascension: 0 });
      await expect(guestPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });

      // Both vote a1-r0-c0 → Preview → Both ready to enter combat
      hostWs.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
      await guestPage.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      await expect(guestPage.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15_000 });
      hostWs.send({ type: 'PHASE_READY', ready: true, nextPhase: 'fight' });
      await guestPage.getByTestId('spire-enter-fight').click();
      await expect(guestPage.getByTestId('run-stage')).toBeVisible({ timeout: 15_000 });
      await hostWs.waitFor(m => m.type === 'FIGHT_STARTED');

      // 1. Ally Hit sync + Combo badge (2× Foe HP)
      const initHp = await readFoeHp(guestPage);
      expect(initHp.max).toBe(ACT1_HP.r0 * 2);
      hostWs.send({ type: 'DEAL_DAMAGE', amount: 44, combo: 3, isRainbow: true });
      await expect
        .poll(async () => (await readFoeHp(guestPage)).hp, { timeout: 10_000 })
        .toBe(initHp.max - 44);
      await expect(guestPage.getByTestId('coop-ally-combo')).toContainText('×3');

      // 2. Shared Synergy + Cross-Parry Stagger sync
      hostWs.send({ type: 'SYNERGY_DELTA', deltas: { burn: 4, parries: 1 } });
      hostWs.send({ type: 'PARRY_REPORT', kind: 'perfect', staggerMs: 6000 });
      await expect(guestPage.getByTestId('run-parry-bar')).toContainText(/STAGGER/i, {
        timeout: 10_000,
      });

      // 3. Ally Wild Card Gift delivery
      hostWs.send({ type: 'SEND_GIFT', kind: 'wild_card' });
      await expect(guestPage.getByText(/WILD CARD/i).first()).toBeVisible({ timeout: 10_000 });

      // 4. Pure Brotato KO + Cheer + 1 ♥ Survive-to-Revive end-to-end through the real Durable Object!
      // Guest intentionally makes invalid 3-card picks on the real board to lose hearts → Golden Cage!
      const slotCombos: [string, string, string][] = [
        ['card-slot-0-0', 'card-slot-0-1', 'card-slot-0-2'],
        ['card-slot-0-0', 'card-slot-0-1', 'card-slot-1-0'],
        ['card-slot-0-0', 'card-slot-1-1', 'card-slot-2-2'],
        ['card-slot-0-1', 'card-slot-1-0', 'card-slot-1-2'],
        ['card-slot-1-0', 'card-slot-1-1', 'card-slot-1-2'],
      ];
      for (let attempt = 0; attempt < 14; attempt++) {
        if (await guestPage.getByTestId('coop-cage-overlay').isVisible()) break;
        const [a, b, c] = slotCombos[attempt % slotCombos.length];
        await guestPage.getByTestId(a).click({ force: true });
        await guestPage.getByTestId(b).click({ force: true });
        await guestPage.getByTestId(c).click({ force: true });
        await guestPage.waitForTimeout(450);
      }

      await expect(guestPage.getByTestId('coop-cage-overlay')).toBeVisible({ timeout: 10_000 });
      await expect(guestPage.getByTestId('coop-cage-status-text')).toContainText('return with 1 ♥');

      // Guest taps Cheer button inside KO overlay → Host receives real EMOTE_RECEIVED over DO!
      const cheerPromise = hostWs.waitFor(m => m.type === 'EMOTE_RECEIVED' && m.emote === 'cheer');
      await guestPage.getByTestId('coop-cage-cheer-btn').click();
      await cheerPromise;

      // Host lands 3 non-lethal Sets → Guest stays KO'd (no mid-fight rescue, Pure Brotato!)
      hostWs.send({ type: 'DEAL_DAMAGE', amount: 15, combo: 1 });
      hostWs.send({ type: 'DEAL_DAMAGE', amount: 15, combo: 2 });
      hostWs.send({ type: 'DEAL_DAMAGE', amount: 15, combo: 3 });
      await guestPage.waitForTimeout(350);
      await expect(guestPage.getByTestId('coop-cage-overlay')).toBeVisible();

      // Surviving Host lands lethal hit → Guest revives on Reward screen with 1 ♥!
      hostWs.send({ type: 'DEAL_DAMAGE', amount: ACT1_HP.r0 * 2 + 60, combo: 4 });
      await expect(guestPage.getByTestId('spire-reward-screen')).toBeVisible({ timeout: 15_000 });
      await expect(guestPage.getByTestId('spire-header-hearts')).toContainText(/♥?\s*1\//);

      expect(pageErrors).toEqual([]);
    } finally {
      hostWs.close();
      await ctx.close();
    }
  });

  test('Three-Player Party Climb (Real DO + Live 3P Lobby, 3× Boss HP, Multi-Ally HUD & Unanimous Vote)', async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    const hostCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const g1Ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const g2Ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const hostPage = await hostCtx.newPage();
    const g1Page = await g1Ctx.newPage();
    const g2Page = await g2Ctx.newPage();

    const errors: string[] = [];
    hostPage.on('pageerror', err => errors.push(`host:${err.message}`));
    g1Page.on('pageerror', err => errors.push(`g1:${err.message}`));
    g2Page.on('pageerror', err => errors.push(`g2:${err.message}`));

    const dismissSpotlight = async (page: Page) => {
      const exitBtn = page.getByTestId('spotlight-exit-all');
      if (await exitBtn.isVisible().catch(() => false)) {
        await exitBtn.click();
        await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 }).catch(() => {});
      }
    };

    try {
      await hostPage.goto(
        `/?mode=summit&seed=4242&coopServer=${encodeURIComponent(COOP_SERVER_URL)}`
      );
      await expect(hostPage.getByTestId('spire-setup')).toBeVisible({ timeout: 25_000 });
      await hostPage.waitForTimeout(500);
      await dismissSpotlight(hostPage);
      await hostPage.getByTestId('spire-mode-coop').click();
      await expect(hostPage.getByTestId('coop-create-btn')).toBeVisible({ timeout: 10_000 });
      await hostPage.getByTestId('coop-create-btn').click();
      await expect(hostPage.getByTestId('coop-room-code')).toBeVisible({ timeout: 15_000 });
      const roomCode = (await hostPage.getByTestId('coop-room-code').innerText()).trim();
      const guestUrl = `/?mode=summit&coop=${roomCode}&coopServer=${encodeURIComponent(COOP_SERVER_URL)}`;

      await g1Page.goto(guestUrl);
      await g2Page.goto(guestUrl);
      await expect(g1Page.getByTestId('coop-room-code')).toHaveText(roomCode, { timeout: 20_000 });
      await expect(g2Page.getByTestId('coop-room-code')).toHaveText(roomCode, { timeout: 20_000 });
      await expect(hostPage.getByTestId('coop-scaling-pill')).toContainText('3P Party · 3× Foe HP', {
        timeout: 10_000,
      });

      await hostPage.getByTestId('coop-fighter-Orange Tabby').click();
      await g1Page.getByTestId('coop-fighter-Sly Fox').click();
      await g2Page.getByTestId('coop-fighter-Emperor Penguin').click();

      await hostPage.getByTestId('coop-ready-btn').click();
      await g1Page.getByTestId('coop-ready-btn').click();
      await g2Page.getByTestId('coop-ready-btn').click();

      await expect(hostPage.getByTestId('coop-start-btn')).toContainText('Start 3P Climb');
      await expect(hostPage.getByTestId('coop-start-btn')).toBeEnabled({ timeout: 10_000 });
      await assertAllTextVisible(hostPage, '3P Co-Op Lobby Ready (390x844)');

      await hostPage.getByTestId('coop-start-btn').click();
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(g1Page.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(g2Page.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('coop-banner-room-code')).toContainText(`${roomCode} · 3P`);

      await hostPage.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      await g1Page.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      // Still waiting on 3rd player before advancing off map
      await expect(hostPage.getByTestId('spire-map')).toBeVisible();
      await g2Page.getByTestId('spire-node-a1-r0-c0').click({ force: true });

      await expect(hostPage.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15_000 });
      await expect(g1Page.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15_000 });
      await expect(g2Page.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15_000 });

      await dismissSpotlight(hostPage);
      await dismissSpotlight(g1Page);
      await dismissSpotlight(g2Page);
      await hostPage.getByTestId('spire-enter-fight').click();
      await g1Page.getByTestId('spire-enter-fight').click();
      await g2Page.getByTestId('spire-enter-fight').click();

      await expect(hostPage.getByTestId('run-stage')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('coop-ally-hud')).toBeVisible({ timeout: 10_000 });
      const hp3p = await readFoeHp(hostPage);
      expect(hp3p.max).toBe(ACT1_HP.r0 * 3);
      await expect(hostPage.getByTestId('coop-ally-avatar')).toBeVisible();
      await expect(hostPage.getByTestId('coop-ally-avatar-1')).toBeVisible();
      await assertAllTextVisible(hostPage, '3P Co-Op Live Combat Stage (390x844)');

      expect(errors).toEqual([]);
    } finally {
      await hostCtx.close();
      await g1Ctx.close();
      await g2Ctx.close();
    }
  });

  test('Four-Player Party Climb (Real DO + Lobby Leave/Rejoin, 4× Boss HP, 3-Ally HUD & 4P Damage Chart)', async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    const vp = { width: 390, height: 844 };
    const hostCtx = await browser.newContext({ viewport: vp });
    const g1Ctx = await browser.newContext({ viewport: vp });
    const g2Ctx = await browser.newContext({ viewport: vp });
    const g3Ctx = await browser.newContext({ viewport: vp });
    const hostPage = await hostCtx.newPage();
    const g1Page = await g1Ctx.newPage();
    const g2Page = await g2Ctx.newPage();
    const g3Page = await g3Ctx.newPage();

    const errors: string[] = [];
    hostPage.on('pageerror', err => errors.push(`host:${err.message}`));
    g1Page.on('pageerror', err => errors.push(`g1:${err.message}`));
    g2Page.on('pageerror', err => errors.push(`g2:${err.message}`));
    g3Page.on('pageerror', err => errors.push(`g3:${err.message}`));

    const dismissSpotlight = async (page: Page) => {
      const exitBtn = page.getByTestId('spotlight-exit-all');
      if (await exitBtn.isVisible().catch(() => false)) {
        await exitBtn.click();
        await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 }).catch(() => {});
      }
    };

    const completeRewardScreen = async (page: Page) => {
      await page.waitForTimeout(300);
      const wardrobeBtn = page.getByTestId('wardrobe-unlock-continue');
      if (await wardrobeBtn.isVisible().catch(() => false)) {
        await wardrobeBtn.click();
        await page.waitForTimeout(200);
      }
      await dismissSpotlight(page);
      if (await page.getByTestId('spire-reward-next-stage').isVisible().catch(() => false)) {
        await page.getByTestId('spire-reward-next-stage').click();
        await page.waitForTimeout(150);
      }
      await dismissSpotlight(page);
      if (await page.getByTestId('spire-weapon-draft').isVisible().catch(() => false)) {
        await page.getByTestId('spire-draft-pick-0').click();
        await page.waitForTimeout(150);
      }
      await dismissSpotlight(page);
      if (await page.getByTestId('spire-skill-draft').isVisible().catch(() => false)) {
        const skillPick = page.getByTestId('spire-skill-pick-0');
        if (await skillPick.isVisible().catch(() => false)) {
          await skillPick.click();
          await page.waitForTimeout(150);
        }
      }
      await dismissSpotlight(page);
      await page.getByTestId('spire-reward-continue').click();
      await page.waitForTimeout(150);
      if (await page.getByTestId('spire-reward-confirm-skip').isVisible().catch(() => false)) {
        await page.getByTestId('spire-reward-continue').click();
      }
    };

    try {
      await hostPage.goto(
        `/?mode=summit&seed=4242&autoplayer=true&coopServer=${encodeURIComponent(COOP_SERVER_URL)}`
      );
      await expect(hostPage.getByTestId('spire-setup')).toBeVisible({ timeout: 25_000 });
      await hostPage.waitForTimeout(500);
      await dismissSpotlight(hostPage);
      await hostPage.getByTestId('spire-mode-coop').click();
      await expect(hostPage.getByTestId('coop-create-btn')).toBeVisible({ timeout: 10_000 });
      await hostPage.getByTestId('coop-create-btn').click();
      await expect(hostPage.getByTestId('coop-room-code')).toBeVisible({ timeout: 15_000 });
      const roomCode = (await hostPage.getByTestId('coop-room-code').innerText()).trim();
      const guestAutoUrl = `/?mode=summit&coop=${roomCode}&autoplayer=true&coopServer=${encodeURIComponent(COOP_SERVER_URL)}`;
      const guestManualUrl = `/?mode=summit&coop=${roomCode}&coopServer=${encodeURIComponent(COOP_SERVER_URL)}`;

      await g1Page.goto(guestAutoUrl);
      await g2Page.goto(guestManualUrl);
      await g3Page.goto(guestManualUrl);
      for (const gp of [g1Page, g2Page, g3Page]) {
        await expect(gp.getByTestId('coop-room-code')).toHaveText(roomCode, { timeout: 20_000 });
      }
      await expect(hostPage.getByTestId('coop-scaling-pill')).toContainText('4P Party · 4× Foe HP', {
        timeout: 10_000,
      });

      // Verify lobby leave cleanup drops party cleanly to 3P, then rejoin restores 4P
      await g3Page.getByTestId('coop-leave-btn').click();
      await expect(hostPage.getByTestId('coop-scaling-pill')).toContainText('3P Party · 3× Foe HP', {
        timeout: 10_000,
      });
      await g3Page.getByTestId('coop-join-input').fill(roomCode);
      await g3Page.getByTestId('coop-join-btn').click();
      await expect(g3Page.getByTestId('coop-room-code')).toHaveText(roomCode, { timeout: 15_000 });
      await expect(hostPage.getByTestId('coop-scaling-pill')).toContainText('4P Party · 4× Foe HP', {
        timeout: 10_000,
      });

      await hostPage.getByTestId('coop-fighter-Orange Tabby').click();
      await g1Page.getByTestId('coop-fighter-Sly Fox').click();
      await g2Page.getByTestId('coop-fighter-Emperor Penguin').click();
      await g3Page.getByTestId('coop-fighter-Panda').click();

      for (const p of [hostPage, g1Page, g2Page, g3Page]) {
        await p.getByTestId('coop-ready-btn').click();
      }

      await expect(hostPage.getByTestId('coop-start-btn')).toContainText('Start 4P Climb');
      await expect(hostPage.getByTestId('coop-start-btn')).toBeEnabled({ timeout: 10_000 });
      await assertAllTextVisible(hostPage, '4P Co-Op Lobby Ready (390x844)');

      await hostPage.getByTestId('coop-start-btn').click();
      for (const p of [hostPage, g1Page, g2Page, g3Page]) {
        await expect(p.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
        await expect(p.getByTestId('coop-banner-room-code')).toContainText(`${roomCode} · 4P`);
      }

      // Unanimous 4-player map vote on a1-r0-c0
      await hostPage.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      await g1Page.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      await g2Page.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      await expect(hostPage.getByTestId('spire-map')).toBeVisible();
      await g3Page.getByTestId('spire-node-a1-r0-c0').click({ force: true });

      for (const p of [hostPage, g1Page, g2Page, g3Page]) {
        await expect(p.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15_000 });
        await expect(p.getByTestId('spire-encounter-preview')).toContainText(
          `${(ACT1_HP.r0 * 4).toLocaleString()} HP`
        );
        await dismissSpotlight(p);
      }
      for (const p of [hostPage, g1Page, g2Page, g3Page]) {
        await p.getByTestId('spire-enter-fight').click();
      }

      await expect(hostPage.getByTestId('run-stage')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('coop-ally-hud')).toBeVisible({ timeout: 10_000 });
      const hp4p = await readFoeHp(hostPage);
      expect(hp4p.max).toBe(ACT1_HP.r0 * 4);
      await expect(hostPage.getByTestId('coop-ally-avatar')).toBeVisible();
      await expect(hostPage.getByTestId('coop-ally-avatar-1')).toBeVisible();
      await expect(hostPage.getByTestId('coop-ally-avatar-2')).toBeVisible();
      await assertAllTextVisible(hostPage, '4P Co-Op Live Combat Stage (390x844)');

      // Autoplayers finish 4× fight -> verify 4-player reward damage comparison & layout
      await expect(hostPage.getByTestId('spire-reward-screen')).toBeVisible({ timeout: 90_000 });
      await expect(hostPage.getByTestId('coop-damage-comparison')).toBeVisible({ timeout: 10_000 });
      await expect(hostPage.getByTestId('coop-damage-player-local')).toBeVisible();
      await expect(hostPage.getByTestId('coop-damage-player-ally')).toBeVisible();
      await expect(hostPage.getByTestId('coop-damage-player-ally-1')).toBeVisible();
      await expect(hostPage.getByTestId('coop-damage-player-ally-2')).toBeVisible();
      await assertAllTextVisible(hostPage, '4P Co-Op Reward Screen (390x844)');

      // Offline deadlock recovery: Guest 3 closes mid-reward -> remaining 3 ready up -> Host unblocks via banner CTA!
      await g3Ctx.close();
      await completeRewardScreen(hostPage);
      await completeRewardScreen(g1Page);
      await completeRewardScreen(g2Page);
      await expect(hostPage.getByTestId('coop-continue-offline-btn')).toBeVisible({ timeout: 15_000 });
      await assertAllTextVisible(hostPage, '4P Offline Continue Banner (390x844)');
      await hostPage.getByTestId('coop-continue-offline-btn').click();

      for (const p of [hostPage, g1Page, g2Page]) {
        await expect(p.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      }

      expect(errors).toEqual([]);
    } finally {
      await Promise.allSettled([hostCtx.close(), g1Ctx.close(), g2Ctx.close(), g3Ctx.close()]);
    }
  });

  test('Eight-Player Party Climb (Real DO + 8P Lobby, 9th ROOM_FULL, +4 Map Vote Pin, 8× Boss HP, 7-Ally HUD & 8P Damage Chart)', async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    const vp = { width: 390, height: 844 };
    const hostCtx = await browser.newContext({ viewport: vp });
    const hostPage = await hostCtx.newPage();
    const errors: string[] = [];
    hostPage.on('pageerror', err => errors.push(`host:${err.message}`));

    const dismissSpotlight = async (page: Page) => {
      const exitBtn = page.getByTestId('spotlight-exit-all');
      if (await exitBtn.isVisible().catch(() => false)) {
        await exitBtn.click();
        await expect(page.getByTestId('spotlight-overlay')).toBeHidden({ timeout: 4000 }).catch(() => {});
      }
    };

    const guestSockets: WsHarness[] = [];
    let ninthSocket: WsHarness | null = null;

    try {
      // 1. Host creates a real room on the local Cloudflare Worker DO
      await hostPage.goto(
        `/?mode=summit&seed=4242&coopServer=${encodeURIComponent(COOP_SERVER_URL)}`
      );
      await expect(hostPage.getByTestId('spire-setup')).toBeVisible({ timeout: 25_000 });
      await hostPage.waitForTimeout(500);
      await dismissSpotlight(hostPage);
      await hostPage.getByTestId('spire-mode-coop').click();
      await expect(hostPage.getByTestId('coop-create-btn')).toBeVisible({ timeout: 10_000 });
      await hostPage.getByTestId('coop-create-btn').click();
      await expect(hostPage.getByTestId('coop-room-code')).toBeVisible({ timeout: 15_000 });
      const roomCode = (await hostPage.getByTestId('coop-room-code').innerText()).trim();

      // 2. Seven real WebSocket guests join the room -> 8P Party · 8× Foe HP
      const guestDefs = [
        { playerId: 'e2e_8p_g1', name: 'Fox', fighter: 'Sly Fox' },
        { playerId: 'e2e_8p_g2', name: 'Penguin', fighter: 'Emperor Penguin' },
        { playerId: 'e2e_8p_g3', name: 'Panda', fighter: 'Panda' },
        { playerId: 'e2e_8p_g4', name: 'Corgi', fighter: 'Corgi' },
        { playerId: 'e2e_8p_g5', name: 'Axolotl', fighter: 'Axolotl' },
        { playerId: 'e2e_8p_g6', name: 'Turtle', fighter: 'Cairn Turtle' },
        { playerId: 'e2e_8p_g7', name: 'Tiger', fighter: 'Ember Tiger' },
      ];
      for (const g of guestDefs) {
        const ws = await openCoopWs(roomCode, g);
        guestSockets.push(ws);
        await ws.waitFor(m => m.type === 'SNAPSHOT');
      }

      await expect(hostPage.getByTestId('coop-scaling-pill')).toContainText('8P Party · 8× Foe HP', {
        timeout: 15_000,
      });
      for (let slot = 2; slot <= 8; slot++) {
        await expect(hostPage.getByTestId(`coop-party-slot-${slot}`)).toBeVisible();
      }

      // 3. 9th climber attempting to join is rejected with ROOM_FULL
      ninthSocket = await openCoopWs(roomCode, {
        playerId: 'e2e_8p_g8_overflow',
        name: 'Overflow',
        fighter: 'March Hare',
      });
      const fullErr = await ninthSocket.waitFor(m => m.type === 'ERROR');
      expect(fullErr.code).toBe('ROOM_FULL');
      ninthSocket.close();
      ninthSocket = null;

      // 4. All 8 climbers ready up -> Host starts 8P Climb
      for (let i = 0; i < guestSockets.length; i++) {
        guestSockets[i].send({
          type: 'UPDATE_LOBBY',
          fighter: guestDefs[i].fighter,
          name: guestDefs[i].name,
          ready: true,
        });
      }
      await hostPage.getByTestId('coop-ready-btn').click();
      await expect(hostPage.getByTestId('coop-start-btn')).toContainText('Start 8P Climb', {
        timeout: 10_000,
      });
      await expect(hostPage.getByTestId('coop-start-btn')).toBeEnabled({ timeout: 10_000 });
      await assertAllTextVisible(hostPage, '8P Co-Op Lobby Ready (390x844)');

      await hostPage.getByTestId('coop-start-btn').click();
      await expect(hostPage.getByTestId('spire-map')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('coop-banner-room-code')).toContainText(`${roomCode} · 8P`);

      // 5. All 7 allies vote a1-r0-c0 -> map stays on map with "+4" overflow vote badge until Host agrees
      for (const ws of guestSockets) {
        ws.send({ type: 'VOTE_NODE', nodeId: 'a1-r0-c0', nodeKind: 'skirmish' });
      }
      await expect(hostPage.getByTestId('spire-node-vote-ally-more-a1-r0-c0')).toContainText('+4', {
        timeout: 10_000,
      });
      await assertAllTextVisible(hostPage, '8P Co-Op Map With 7 Ally Votes (390x844)');

      // Host agrees -> Encounter Preview with 8× Foe HP
      await hostPage.getByTestId('spire-node-a1-r0-c0').click({ force: true });
      await expect(hostPage.getByTestId('spire-encounter-preview')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('spire-encounter-preview')).toContainText(
        `${(ACT1_HP.r0 * 8).toLocaleString()} HP`
      );
      await assertAllTextVisible(hostPage, '8P Co-Op Encounter Preview (390x844)');

      await dismissSpotlight(hostPage);
      for (const ws of guestSockets) {
        ws.send({ type: 'PHASE_READY', ready: true, nextPhase: 'fight' });
      }
      await hostPage.getByTestId('spire-enter-fight').click();

      // 6. Live 8P Combat Stage: 8× Foe HP + all 7 allies rendered cleanly in 2-row compact HUD
      await expect(hostPage.getByTestId('run-stage')).toBeVisible({ timeout: 15_000 });
      await expect(hostPage.getByTestId('coop-ally-hud')).toBeVisible({ timeout: 10_000 });
      await guestSockets[0].waitFor(m => m.type === 'FIGHT_STARTED');

      const hp8p = await readFoeHp(hostPage);
      expect(hp8p.max).toBe(ACT1_HP.r0 * 8);
      await expect(hostPage.getByTestId('coop-ally-avatar')).toBeVisible();
      for (let idx = 1; idx <= 6; idx++) {
        await expect(hostPage.getByTestId(`coop-ally-avatar-${idx}`)).toBeVisible();
      }
      await assertAllTextVisible(hostPage, '8P Co-Op Live Combat Stage (390x844)');

      // 7. Guests deal damage & KO the 8× foe -> 8-player CoopDamageComparisonCard renders cleanly on Reward screen
      const chunk = Math.ceil((ACT1_HP.r0 * 8) / 7) + 10;
      for (let i = 0; i < guestSockets.length; i++) {
        guestSockets[i].send({ type: 'DEAL_DAMAGE', amount: chunk, combo: i + 1 });
      }
      await expect(hostPage.getByTestId('spire-reward-screen')).toBeVisible({ timeout: 20_000 });
      await expect(hostPage.getByTestId('coop-damage-comparison')).toBeVisible({ timeout: 10_000 });
      await expect(hostPage.getByTestId('coop-damage-player-local')).toBeVisible();
      await expect(hostPage.getByTestId('coop-damage-player-ally')).toBeVisible();
      for (let idx = 1; idx <= 6; idx++) {
        await expect(hostPage.getByTestId(`coop-damage-player-ally-${idx}`)).toBeVisible();
      }
      await assertAllTextVisible(hostPage, '8P Co-Op Reward Screen (390x844)');

      expect(errors).toEqual([]);
    } finally {
      ninthSocket?.close();
      for (const ws of guestSockets) ws.close();
      await hostCtx.close();
    }
  });
});
