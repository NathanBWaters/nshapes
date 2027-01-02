import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist-crazygames');
const PORT = Number(process.env.CG_SUBPATH_PORT ?? 8165);
const SUBPATH_PREFIX = '/trioevo/v1/';
const ENTRY_PATH = `${SUBPATH_PREFIX}index.html`;
const ENTRY_URL = `http://127.0.0.1:${PORT}${ENTRY_PATH}`;
const STORAGE_PREFIX = 'trioevo-storage\\';
const SCREENSHOT_DIR = process.env.CG_SCREENSHOT_DIR ?? '';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pack': 'application/octet-stream',
};

interface StubOptions {
  initialAdblock?: boolean;
  initialMuteAudio?: boolean;
  adBehavior?: 'adsDisabled' | 'unfilled';
}

function startSubpathServer(): Promise<{ server: http.Server; close: () => Promise<void> }> {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error(
      `Missing ${path.relative(ROOT, DIST_DIR)}/index.html — run "npm run crazygames:build" first.`
    );
  }

  const resolvedDist = path.resolve(DIST_DIR);

  const server = http.createServer((req, res) => {
    const rawUrl = req.url ?? '/';
    const urlPath = rawUrl.split('?')[0];

    // Strict subpath enforcement: anything outside /trioevo/v1/ MUST return 404
    if (!urlPath.startsWith(SUBPATH_PREFIX)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Not Found (outside subpath ${SUBPATH_PREFIX}): ${urlPath}`);
      return;
    }

    const rel = urlPath.slice(SUBPATH_PREFIX.length) || 'index.html';
    const filePath = path.resolve(resolvedDist, decodeURIComponent(rel));

    if (!filePath.startsWith(resolvedDist) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Not Found: ${rel}`);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', () => {
      resolve({
        server,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}

async function installCrazyGamesStubAndSeed(page: Page, opts: StubOptions = {}) {
  let sdkScriptRequested = false;

  await page.route('https://sdk.crazygames.com/crazygames-sdk-v3.js', async (route) => {
    sdkScriptRequested = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: '/* CrazyGames SDK v3 stubbed for Playwright E2E */',
    });
  });

  await page.addInitScript(
    ([prefix, initialAdblock, initialMuteAudio, adBehavior]) => {
      const w = window as unknown as Record<string, unknown>;
      const sdkLog: string[] = [];
      w.__CG_SDK_LOG__ = sdkLog;

      const settingsListeners = new Set<(s: { muteAudio: boolean; disableChat: boolean }) => void>();
      const dataStore = new Map<string, string>();
      let currentSettings = { muteAudio: Boolean(initialMuteAudio), disableChat: false };

      const sdkObj = {
        environment: 'uninitialized',
        init: async () => {
          sdkLog.push('init');
          sdkObj.environment = 'local';
        },
        game: {
          get settings() {
            return currentSettings;
          },
          isInstantMultiplayer: false,
          isOfflineMode: false,
          inviteParams: null,
          loadingStart: () => {
            sdkLog.push('loadingStart');
          },
          loadingStop: () => {
            sdkLog.push('loadingStop');
          },
          gameplayStart: () => {
            sdkLog.push('gameplayStart');
          },
          gameplayStop: () => {
            sdkLog.push('gameplayStop');
          },
          happytime: () => {
            sdkLog.push('happytime');
          },
          reportGameCompletedPercentage: () => undefined,
          addSettingsChangeListener: (fn: (s: { muteAudio: boolean; disableChat: boolean }) => void) => {
            settingsListeners.add(fn);
          },
          removeSettingsChangeListener: (fn: (s: { muteAudio: boolean; disableChat: boolean }) => void) => {
            settingsListeners.delete(fn);
          },
          inviteLink: (params: Record<string, string>) =>
            `https://www.crazygames.com/game/trioevo?${new URLSearchParams(params).toString()}`,
          getInviteParam: () => null,
          updateRoom: () => undefined,
          leftRoom: () => undefined,
          addJoinRoomListener: () => undefined,
          removeJoinRoomListener: () => undefined,
          showInviteButton: () => '',
          hideInviteButton: () => undefined,
        },
        ad: {
          requestAd: (
            adType: string,
            cb: { adError?: (err: { code: string; message: string }) => void }
          ) => {
            sdkLog.push(`requestAd:${adType}`);
            const code = adBehavior === 'unfilled' ? 'unfilled' : 'adsDisabled';
            setTimeout(() => {
              cb?.adError?.({ code, message: `Stubbed ${code}` });
            }, 25);
          },
          hasAdblock: async () => {
            sdkLog.push('hasAdblock');
            return Boolean(initialAdblock);
          },
        },
        data: {
          getItem: (k: string) => dataStore.get(k) ?? null,
          setItem: (k: string, v: string) => {
            dataStore.set(k, v);
          },
          removeItem: (k: string) => {
            dataStore.delete(k);
          },
          clear: () => dataStore.clear(),
        },
        user: {
          isUserAccountAvailable: true,
          systemInfo: {
            countryCode: 'US',
            locale: 'en-US',
            device: { type: 'desktop' },
            applicationType: 'web',
          },
          getUser: async () => null,
          addAuthListener: () => undefined,
          removeAuthListener: () => undefined,
        },
      };

      w.CrazyGames = { SDK: sdkObj };
      w.__CG_EMIT_SETTINGS__ = (next: { muteAudio: boolean; disableChat: boolean }) => {
        currentSettings = { muteAudio: Boolean(next.muteAudio), disableChat: Boolean(next.disableChat) };
        settingsListeners.forEach((fn) => fn(currentSettings));
      };

      if (!sessionStorage.getItem('cg_e2e_seeded')) {
        sessionStorage.setItem('cg_e2e_seeded', '1');
        localStorage.setItem(
          `${prefix}spotlight_guides_v1`,
          JSON.stringify({ version: 1, seenIds: [], disabledAll: true })
        );
        localStorage.setItem(
          `${prefix}summit_progress`,
          JSON.stringify({ v: 1, demoDone: true, climbs: 1, heroes: ['Corgi'], lastHero: 'Corgi', lastDifficulty: 'standard' })
        );
      }
    },
    [STORAGE_PREFIX, opts.initialAdblock ?? false, opts.initialMuteAudio ?? false, opts.adBehavior ?? 'adsDisabled'] as const
  );

  return () => sdkScriptRequested;
}

async function getSdkLog(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const log = (window as unknown as { __CG_SDK_LOG__?: string[] }).__CG_SDK_LOG__;
    return Array.isArray(log) ? [...log] : [];
  });
}

async function emitSdkSettings(page: Page, settings: { muteAudio: boolean; disableChat?: boolean }) {
  await page.evaluate((next) => {
    const emit = (window as unknown as {
      __CG_EMIT_SETTINGS__?: (s: { muteAudio: boolean; disableChat: boolean }) => void;
    }).__CG_EMIT_SETTINGS__;
    emit?.({ muteAudio: next.muteAudio, disableChat: Boolean(next.disableChat) });
  }, settings);
}

async function assertNoExternalLinks(page: Page, stageLabel: string) {
  const leaks = await page.evaluate(() => {
    const found: string[] = [];
    for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      const rect = a.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const href = a.getAttribute('href') ?? '';
      if (/trioevo\.com|discord\.|\/(?:about|support|privacy|guide)\b/i.test(href)) {
        found.push(`a[href=${href}]`);
      }
    }
    const bodyText = document.body.innerText ?? '';
    for (const forbidden of ['trioevo.com', 'Discord', 'Privacy Policy', 'Support & FAQ']) {
      if (bodyText.toLowerCase().includes(forbidden.toLowerCase())) {
        found.push(`text:${forbidden}`);
      }
    }
    return found;
  });
  expect(leaks, `${stageLabel}: unexpected external site/community links visible`).toEqual([]);
}

async function assertAllVisibleImagesLoaded(page: Page, stageLabel: string) {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const brokenImgs: string[] = [];
          let visibleImgCount = 0;
          let blobImgCount = 0;
          for (const img of Array.from(document.querySelectorAll('img'))) {
            const rect = img.getBoundingClientRect();
            const cs = getComputedStyle(img);
            if (
              rect.width < 1 ||
              rect.height < 1 ||
              cs.display === 'none' ||
              cs.visibility === 'hidden' ||
              parseFloat(cs.opacity) === 0
            ) {
              continue;
            }
            visibleImgCount += 1;
            const src = img.getAttribute('src') ?? '';
            if (src.startsWith('blob:')) blobImgCount += 1;
            if (!src || !img.complete || img.naturalWidth === 0) {
              brokenImgs.push(`img[src=${src || '<empty>'} complete=${img.complete} nw=${img.naturalWidth}]`);
            }
          }

          const brokenSvgImgs: string[] = [];
          for (const svgImg of Array.from(document.querySelectorAll('image'))) {
            const rect = svgImg.getBoundingClientRect();
            const cs = getComputedStyle(svgImg);
            if (rect.width < 1 || rect.height < 1 || cs.display === 'none' || cs.visibility === 'hidden') continue;
            const href = svgImg.getAttribute('href') ?? svgImg.getAttribute('xlink:href') ?? '';
            if (!href) brokenSvgImgs.push('svg:image[missing href]');
          }

          // Check Nb3Image tinted kraft rims (maskImage / -webkit-mask-image) resolved to blob: or valid url()
          let maskedCount = 0;
          const brokenMasks: string[] = [];
          for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-tint-color]'))) {
            const rect = el.getBoundingClientRect();
            if (rect.width < 1 || rect.height < 1) continue;
            maskedCount += 1;
            const mask = el.style.maskImage || el.style.getPropertyValue('-webkit-mask-image') || '';
            if (!mask || !mask.includes('url(')) {
              brokenMasks.push(`mask[tint=${el.dataset.tintColor} val=${mask || '<empty>'}]`);
            }
          }

          return {
            visibleImgCount,
            blobImgCount,
            maskedCount,
            broken: [...brokenImgs, ...brokenSvgImgs, ...brokenMasks],
          };
        }),
      {
        timeout: 15_000,
        message: `Expected all visible <img>, SVG <image>, and tinted masks to load on ${stageLabel}`,
      }
    )
    .toMatchObject({ broken: [] });

  const stats = await page.evaluate(() => {
    const cgPacks = (
      window as unknown as {
        __CG_PACKS__?: {
          entryCount: () => number;
          packCount: () => number;
          loadedPackCount: () => number;
          loadedBlobCount: () => number;
        };
      }
    ).__CG_PACKS__;
    const visibleImgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      const r = img.getBoundingClientRect();
      const cs = getComputedStyle(img);
      return r.width >= 1 && r.height >= 1 && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0;
    });
    return {
      visibleImgs: visibleImgs.length,
      blobImgs: visibleImgs.filter((i) => (i.getAttribute('src') ?? '').startsWith('blob:')).length,
      entryCount: cgPacks?.entryCount() ?? 0,
      packCount: cgPacks?.packCount() ?? 0,
      loadedPackCount: cgPacks?.loadedPackCount() ?? 0,
      loadedBlobCount: cgPacks?.loadedBlobCount() ?? 0,
    };
  });

  expect(stats.visibleImgs, `${stageLabel}: expected visible images`).toBeGreaterThan(0);
  expect(stats.entryCount, `${stageLabel}: expected packed asset registry`).toBeGreaterThan(1500);
  expect(stats.loadedPackCount, `${stageLabel}: expected packs fetched on demand`).toBeGreaterThan(0);
  expect(stats.blobImgs, `${stageLabel}: expected packed hero/enemy images unpacked as blob: URLs`).toBeGreaterThan(0);
  return stats;
}

const VIEWPORTS = [
  { name: 'desktop-1280x720', width: 1280, height: 720, saveScreenshots: true },
  { name: 'iframe-800x450', width: 800, height: 450, saveScreenshots: true },
  { name: 'mobile-390x844', width: 390, height: 844, saveScreenshots: false },
] as const;

test.describe('CrazyGames subpath HTML5 build', () => {
  test.describe.configure({ mode: 'serial' });
  let closeServer: (() => Promise<void>) | null = null;

  test.beforeAll(async () => {
    const started = await startSubpathServer();
    closeServer = started.close;
  });

  test.afterAll(async () => {
    if (closeServer) await closeServer();
  });

  for (const vp of VIEWPORTS) {
    test(`loads from ${ENTRY_PATH}, unpacks heroes & enemies, verifies SDK & UX (${vp.name})`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });

      const failedResponses: string[] = [];
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];

      page.on('response', (res) => {
        if (res.status() >= 400) {
          failedResponses.push(`${res.status()} ${res.url()}`);
        }
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      const wasSdkRequested = await installCrazyGamesStubAndSeed(page);

      // 1. Main Menu
      await page.goto(ENTRY_URL, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(500);

      expect(wasSdkRequested(), 'Expected CrazyGames SDK v3 script tag to load in <head>').toBe(true);
      expect(await page.evaluate(() => window.location.pathname)).toBe(ENTRY_PATH);

      // Verify SDK boot lifecycle: init() -> loadingStart() -> loadingStop()
      await expect
        .poll(async () => {
          const log = await getSdkLog(page);
          const initIdx = log.indexOf('init');
          const startIdx = log.indexOf('loadingStart');
          const stopIdx = log.indexOf('loadingStop');
          return initIdx !== -1 && startIdx > initIdx && stopIdx > startIdx && !log.includes('gameplayStart');
        }, { timeout: 10_000, message: 'Expected init -> loadingStart -> loadingStop sequence on MainMenu' })
        .toBe(true);

      // Verify visible QuickMuteButton on MainMenu + zero external links
      const menuMuteBtn = page.getByTestId('menu-quick-mute');
      await expect(menuMuteBtn).toBeVisible();
      await expect(page.getByTestId('menu-dojo-link')).toHaveCount(0);
      await expect(page.getByTestId('menu-web-legal-footer')).toHaveCount(0);
      await expect(page.getByTestId('menu-about-link')).toHaveCount(0);
      await expect(page.getByTestId('menu-support-link')).toHaveCount(0);
      await expect(page.getByTestId('menu-privacy-link')).toHaveCount(0);
      await assertNoExternalLinks(page, `MainMenu ${vp.name}`);

      // Verify MainMenu subtitle ribbon fits WITHOUT ellipsis at 800x450 (and desktop)
      if (vp.name === 'iframe-800x450' || vp.name === 'desktop-1280x720') {
        const pitchMetrics = await page.getByTestId('menu-pitch').evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const parentRect = el.parentElement?.getBoundingClientRect();
          return {
            text: (el.textContent ?? '').trim(),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            fitsInParent: parentRect ? rect.right <= parentRect.right + 2 && rect.left >= parentRect.left - 2 : true,
          };
        });
        expect(pitchMetrics.text.length, `${vp.name}: subtitle pitch must be non-empty`).toBeGreaterThan(10);
        expect(
          pitchMetrics.scrollWidth,
          `${vp.name}: subtitle ribbon "${pitchMetrics.text}" must fit without ellipsis (scrollWidth=${pitchMetrics.scrollWidth} > clientWidth=${pitchMetrics.clientWidth})`
        ).toBeLessThanOrEqual(pitchMetrics.clientWidth + 2);
        expect(pitchMetrics.fitsInParent, `${vp.name}: subtitle text must fit inside ribbon`).toBe(true);
      }

      const menuStats = await assertAllVisibleImagesLoaded(page, `MainMenu ${vp.name}`);

      // Verify zero horizontal overflow on Main Menu
      const menuOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(menuOverflow, `MainMenu ${vp.name} horizontal overflow`).toBeLessThanOrEqual(2);

      if (vp.saveScreenshots && SCREENSHOT_DIR) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `cg-menu-${vp.name}.png`) });
      }

      // Verify Space/ArrowDown scroll prevention & right-click contextmenu prevention + SettingsSheet + SDK muteAudio
      if (vp.name === 'iframe-800x450' || vp.name === 'desktop-1280x720') {
        const uxGuards = await page.evaluate(() => {
          const spaceEv = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true, bubbles: true });
          window.dispatchEvent(spaceEv);
          const downEv = new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', cancelable: true, bubbles: true });
          window.dispatchEvent(downEv);
          const ctxEv = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
          document.dispatchEvent(ctxEv);
          return {
            spacePrevented: spaceEv.defaultPrevented,
            arrowDownPrevented: downEv.defaultPrevented,
            contextMenuPrevented: ctxEv.defaultPrevented,
          };
        });
        expect(uxGuards, `${vp.name}: CrazyGames keyboard & contextmenu UX guards`).toEqual({
          spacePrevented: true,
          arrowDownPrevented: true,
          contextMenuPrevented: true,
        });

        await page.keyboard.press('Space');
        await page.keyboard.press('ArrowDown');
        expect(await page.evaluate(() => window.scrollY), `${vp.name}: page must not scroll on Space/ArrowDown`).toBe(0);

        // Toggle SDK muteAudio=true via settings listener -> verify QuickMuteButton & SettingsSheet react live
        await emitSdkSettings(page, { muteAudio: true, disableChat: false });
        await expect(menuMuteBtn).toHaveAttribute('aria-label', 'Audio muted by platform');

        // Open SettingsSheet -> verify SDK muted banner + zero external links / analytics toggle
        await page.getByTestId('menu-options').click();
        await expect(page.getByTestId('options-done')).toBeVisible({ timeout: 10_000 });
        await expect(page.getByTestId('options-sdk-muted-note')).toBeVisible();
        await expect(page.getByTestId('options-privacy-link')).toHaveCount(0);
        await expect(page.getByTestId('options-support-link')).toHaveCount(0);
        await expect(page.getByTestId('options-analytics-toggle')).toHaveCount(0);
        await assertNoExternalLinks(page, `SettingsSheet ${vp.name}`);
        await page.getByTestId('options-done').click();
        await expect(page.getByTestId('options-done')).toHaveCount(0);

        // Restore SDK muteAudio=false -> verify QuickMuteButton becomes interactive again
        await emitSdkSettings(page, { muteAudio: false, disableChat: false });
        await expect(menuMuteBtn).toHaveAttribute('aria-label', /Mute audio|Unmute audio/);
      }

      // 2. Wardrobe / Style Store on desktop (exercises wardrobe-*.pack + coats-*.pack)
      if (vp.name === 'desktop-1280x720') {
        await page.getByTestId('menu-style-store').click();
        await expect(page.getByTestId('style-store-close')).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(600);
        expect(await page.evaluate(() => window.location.pathname)).toBe(ENTRY_PATH);
        await assertAllVisibleImagesLoaded(page, `Wardrobe ${vp.name}`);
        await page.getByTestId('style-store-close').click();
        await expect(page.getByTestId('style-store-close')).toHaveCount(0);
      }

      // 3. Hero Setup Screen (loads multiple hero packs + icons)
      await page.getByTestId('menu-start').click();
      await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => window.location.pathname)).toBe(ENTRY_PATH);
      await assertAllVisibleImagesLoaded(page, `Setup ${vp.name}`);

      // 4. Live Battle (loads Floor 1 alien enemy + hero puppet + weapons/icons from cg-packs/)
      await page.getByTestId('lab-start-run').click();
      await page.getByTestId('lab-difficulty-standard').click();
      await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('lab-board-wrap')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(700);

      expect(await page.evaluate(() => window.location.pathname)).toBe(ENTRY_PATH);
      const fightStats = await assertAllVisibleImagesLoaded(page, `Fight ${vp.name}`);
      expect(fightStats.loadedPackCount).toBeGreaterThanOrEqual(menuStats.loadedPackCount);

      // Verify gameplayStart() fired upon entering Fight + the break, where the sound is
      await expect
        .poll(async () => {
          const log = await getSdkLog(page);
          return log.filter((e) => e === 'gameplayStart' || e === 'gameplayStop');
        }, { timeout: 10_000, message: 'Expected gameplayStart() when entering Fight' })
        .toEqual(['gameplayStart']);

      const playLog = async () => (await getSdkLog(page)).filter((e) => e === 'gameplayStart' || e === 'gameplayStop');
      const fightMuteBtn = page.getByTestId('lab-quick-mute');
      await page.getByTestId('lab-pause').click();
      await expect(fightMuteBtn).toBeVisible();
      await expect.poll(playLog).toEqual(['gameplayStart', 'gameplayStop']);

      // Verify LabTopRow Hint button is never clipped off the right edge of the Fight HUD card
      const hintBounds = await page.getByTestId('lab-hint-btn').evaluate((el) => {
        const rect = el.getBoundingClientRect();
        let clipParent = el.parentElement;
        let clippedRight = false;
        while (clipParent && clipParent !== document.body) {
          const cs = getComputedStyle(clipParent);
          if (cs.overflow === 'hidden' || cs.overflowX === 'hidden') {
            const pr = clipParent.getBoundingClientRect();
            if (rect.right > pr.right + 1) clippedRight = true;
          }
          clipParent = clipParent.parentElement;
        }
        return { right: rect.right, winW: window.innerWidth, clippedRight };
      });
      expect(hintBounds.clippedRight, `Fight ${vp.name}: lab-hint-btn must not clip inside Fight HUD card`).toBe(false);
      expect(hintBounds.right, `Fight ${vp.name}: lab-hint-btn must stay inside viewport`).toBeLessThanOrEqual(hintBounds.winW + 1);

      if (vp.saveScreenshots && SCREENSHOT_DIR) {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `cg-fight-${vp.name}.png`) });
      }

      // Verify live muteAudio listener in Fight HUD + gameplayStop() on Build drawer & Fight exit
      if (vp.name === 'iframe-800x450' || vp.name === 'desktop-1280x720') {
        await emitSdkSettings(page, { muteAudio: true, disableChat: false });
        await expect(fightMuteBtn).toHaveAttribute('aria-label', 'The site has turned the sound off');
        await emitSdkSettings(page, { muteAudio: false, disableChat: false });
        await expect(fightMuteBtn).toHaveAttribute('aria-label', /Turn it (on|off)/);
      }
      await page.getByTestId('lab-pause-go').click();
      await expect(page.getByTestId('lab-pause-page')).toHaveCount(0);
      await expect.poll(playLog).toEqual(['gameplayStart', 'gameplayStop', 'gameplayStart']);

      if (vp.name === 'iframe-800x450' || vp.name === 'desktop-1280x720') {
        // Open Build drawer -> gameplayStop()
        await page.getByTestId('lab-open-build').click();
        await expect(page.getByTestId('lab-build-drawer')).toBeVisible({ timeout: 10_000 });
        await expect
          .poll(async () => (await getSdkLog(page)).filter((e) => e === 'gameplayStart' || e === 'gameplayStop'))
          .toEqual(['gameplayStart', 'gameplayStop', 'gameplayStart', 'gameplayStop']);

        // Close Build drawer -> gameplayStart()
        await page.getByTestId('lab-drawer-close').click();
        await expect(page.getByTestId('lab-build-drawer')).toHaveCount(0);
        await expect
          .poll(async () => (await getSdkLog(page)).filter((e) => e === 'gameplayStart' || e === 'gameplayStop'))
          .toEqual(['gameplayStart', 'gameplayStop', 'gameplayStart', 'gameplayStop', 'gameplayStart']);
      }

      // Verify runtime packed asset interceptors directly on a raw packed ./assets/... path:
      // fetch(), CSS backgroundImage, and SVG <image href> MUST all resolve with zero 404s.
      const samplePackedRel = (() => {
        const raw = fs.readFileSync(path.join(DIST_DIR, 'cg-packs', 'manifest.js'), 'utf8');
        const m = /__CG_REGISTER_PACKS__\((\{[\s\S]*\})\);?\s*$/.exec(raw);
        if (!m) return '';
        const parsed = JSON.parse(m[1]) as { packs: [string, string, [string, number, number][]][] };
        const [, prefix, entries] = parsed.packs[0];
        return `./${prefix}${entries[0][0]}`;
      })();
      expect(samplePackedRel).toMatch(/^\.\/assets\/.+\.webp$/);

      const interceptorChecks = await page.evaluate(async (relPath) => {
        // 4a. fetch() on raw packed path
        const res = await fetch(relPath);
        const blob = res.ok ? await res.blob() : null;
        const fetchOk = Boolean(res.ok && blob && blob.size > 100 && blob.type.includes('image/webp'));

        // 4b. CSS backgroundImage on raw packed path
        const div = document.createElement('div');
        div.style.backgroundImage = `url("${relPath}")`;
        document.body.appendChild(div);
        await new Promise((r) => setTimeout(r, 80));
        const bgOk = div.style.backgroundImage.includes('blob:');
        div.remove();

        // 4c. SVG <image href> on raw packed path
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const svgImg = document.createElementNS('http://www.w3.org/2000/svg', 'image');
        svgImg.setAttribute('href', relPath);
        svg.appendChild(svgImg);
        document.body.appendChild(svg);
        await new Promise((r) => setTimeout(r, 80));
        const svgOk = (svgImg.getAttribute('href') ?? '').startsWith('blob:');
        svg.remove();

        // 4d. History guard check: calling replaceState("/") must keep ENTRY_PATH intact
        const pathBefore = window.location.pathname;
        window.history.replaceState({ test: 1 }, '', '/');
        window.history.pushState({ test: 2 }, '', '/some-other-route');
        const pathAfter = window.location.pathname;

        return { fetchOk, bgOk, svgOk, historyKept: pathBefore === pathAfter && pathAfter === '/trioevo/v1/index.html' };
      }, samplePackedRel);

      expect(interceptorChecks).toEqual({
        fetchOk: true,
        bgOk: true,
        svgOk: true,
        historyKept: true,
      });

      // Verify zero horizontal overflow in live Fight
      const fightOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(fightOverflow, `Fight ${vp.name} horizontal overflow`).toBeLessThanOrEqual(2);

      // Exit Fight to MainMenu -> gameplayStop() must fire
      if (vp.name === 'iframe-800x450' || vp.name === 'desktop-1280x720') {
        await page.getByTestId('lab-pause').click();
        await page.getByTestId('lab-fight-exit').click();
        await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 15_000 });
        await expect
          .poll(async () => (await getSdkLog(page)).filter((e) => e === 'gameplayStart' || e === 'gameplayStop'))
          .toEqual(['gameplayStart', 'gameplayStop', 'gameplayStart', 'gameplayStop', 'gameplayStart', 'gameplayStop']);
      }

      // Final zero-error assertions
      expect(failedResponses, `Unexpected >=400 HTTP responses (${vp.name})`).toEqual([]);
      expect(pageErrors, `Unexpected pageerror (${vp.name})`).toEqual([]);
      expect(consoleErrors, `Unexpected console.error (${vp.name})`).toEqual([]);
    });
  }

  test('Basic Launch adsDisabled & AdBlock modes never freeze or leave dead rewarded buttons', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 800, height: 450 });

    const failedResponses: string[] = [];
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await installCrazyGamesStubAndSeed(page, { initialAdblock: false });

    // Start a real run so a valid Summit Peak save (`lab_run`) is written to localStorage
    await page.goto(ENTRY_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('menu-start').click();
    await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('lab-start-run').click();
    await page.getByTestId('lab-difficulty-standard').click();
    await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
    // Pause back to Main Menu before editing localStorage so live pagehide autosave doesn't overwrite the test mutation.
    await page.getByTestId('lab-pause').click();
    await page.getByTestId('lab-fight-exit').click();
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 20_000 });

    // Mutate saved fight to 0 retries & 400ms remaining so timeout transitions cleanly to defeat screen
    const mutated = await page.evaluate((prefix) => {
      const key = `${prefix}lab_run`;
      const raw = localStorage.getItem(key);
      if (!raw) return false;
      const saved = JSON.parse(raw) as {
        v: number;
        rev?: number;
        savedAt?: number;
        run: { retriesLeft: number };
        fight: { timeLeftMs: number } | null;
      };
      if (!saved?.run || !saved?.fight) return false;
      saved.run.retriesLeft = 0;
      saved.fight.timeLeftMs = 400;
      saved.rev = (saved.rev ?? 0) + 1;
      saved.savedAt = Date.now() + 5000;
      localStorage.setItem(key, JSON.stringify(saved));
      return true;
    }, STORAGE_PREFIX);
    expect(mutated, 'Expected valid lab_run in localStorage').toBe(true);

    // Reload, resume into the 400ms fight, let clock expire -> Defeat screen with 0 retries left
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('menu-start').click();
    await expect(page.getByTestId('lab-defeat-screen')).toBeVisible({ timeout: 25_000 });

    // Both equal-prominence choices appear before first adsDisabled response
    const rewardedBtn = page.getByTestId('lab-rewarded-retry');
    const newClimbBtn = page.getByTestId('lab-play-again');
    await expect(rewardedBtn).toBeVisible();
    await expect(newClimbBtn).toBeVisible();

    // Click Watch Ad: +1 Retry -> stub returns adError({ code: 'adsDisabled' })
    // Must NOT freeze, must hide dead rewarded button immediately, and keep New climb interactive
    await rewardedBtn.click();
    await expect(rewardedBtn).toHaveCount(0, { timeout: 10_000 });
    await expect(newClimbBtn).toBeVisible();
    await expect(newClimbBtn).toBeEnabled();

    // Clicking New climb requests optional midgame ad (also returns adsDisabled) -> must still proceed cleanly!
    await newClimbBtn.click();
    await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 15_000 });

    const sdkLog = await getSdkLog(page);
    expect(sdkLog).toContain('requestAd:rewarded');
    expect(sdkLog).toContain('requestAd:midgame');

    expect(failedResponses).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('AdBlock detected hides rewarded retry button upfront without dead controls', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 800, height: 450 });

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await installCrazyGamesStubAndSeed(page, { initialAdblock: true });

    await page.goto(ENTRY_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('menu-start').click();
    await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('lab-start-run').click();
    await page.getByTestId('lab-difficulty-standard').click();
    await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('lab-pause').click();
    await page.getByTestId('lab-fight-exit').click();
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 20_000 });

    const mutated = await page.evaluate((prefix) => {
      const key = `${prefix}lab_run`;
      const raw = localStorage.getItem(key);
      if (!raw) return false;
      const saved = JSON.parse(raw) as {
        v: number;
        rev?: number;
        savedAt?: number;
        run: { retriesLeft: number };
        fight: { timeLeftMs: number } | null;
      };
      if (!saved?.run || !saved?.fight) return false;
      saved.run.retriesLeft = 0;
      saved.fight.timeLeftMs = 400;
      saved.rev = (saved.rev ?? 0) + 1;
      saved.savedAt = Date.now() + 5000;
      localStorage.setItem(key, JSON.stringify(saved));
      return true;
    }, STORAGE_PREFIX);
    expect(mutated).toBe(true);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('menu-start').click();
    await expect(page.getByTestId('lab-defeat-screen')).toBeVisible({ timeout: 25_000 });

    // Because hasAdblock() resolved true at boot, rewarded button MUST NOT render at all
    await expect(page.getByTestId('lab-rewarded-retry')).toHaveCount(0);
    await expect(page.getByTestId('lab-play-again')).toBeVisible();
    await page.getByTestId('lab-play-again').click();
    await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 15_000 });
    expect(pageErrors).toEqual([]);
  });

  test('Unfilled rewarded ad hides retry button and shows honest inline feedback', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 800, height: 450 });

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await installCrazyGamesStubAndSeed(page, { adBehavior: 'unfilled' });

    await page.goto(ENTRY_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('menu-start').click();
    await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('lab-start-run').click();
    await page.getByTestId('lab-difficulty-standard').click();
    await expect(page.getByTestId('lab-fight-screen')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('lab-pause').click();
    await page.getByTestId('lab-fight-exit').click();
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 20_000 });

    const mutated = await page.evaluate((prefix) => {
      const key = `${prefix}lab_run`;
      const raw = localStorage.getItem(key);
      if (!raw) return false;
      const saved = JSON.parse(raw) as {
        v: number;
        rev?: number;
        savedAt?: number;
        run: { retriesLeft: number };
        fight: { timeLeftMs: number } | null;
      };
      if (!saved?.run || !saved?.fight) return false;
      saved.run.retriesLeft = 0;
      saved.fight.timeLeftMs = 400;
      saved.rev = (saved.rev ?? 0) + 1;
      saved.savedAt = Date.now() + 5000;
      localStorage.setItem(key, JSON.stringify(saved));
      return true;
    }, STORAGE_PREFIX);
    expect(mutated).toBe(true);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-start')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('menu-start').click();
    await expect(page.getByTestId('lab-defeat-screen')).toBeVisible({ timeout: 25_000 });

    await page.getByTestId('lab-rewarded-retry').click();
    await expect(page.getByTestId('lab-rewarded-retry')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('lab-rewarded-ad-notice')).toContainText('No ad available right now');
    await page.getByTestId('lab-play-again').click();
    await expect(page.getByTestId('lab-setup-screen')).toBeVisible({ timeout: 15_000 });
    expect(pageErrors).toEqual([]);
  });
});
