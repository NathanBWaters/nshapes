#!/usr/bin/env node
/**
 * Generates the App Store and Google Play screenshots from the real screens of Summit Peak.
 *
 * Needs the web dev server, because `/dev/lab` is what opens any moment of a climb a bot has really played:
 *   npm run web            (in another terminal; STORE_SCREENSHOT_BASE_URL if it is not on :8081)
 *   npm run store:screenshots            all scenes, all sizes
 *   npm run store:screenshots -- --scene=01-spot-a-set
 *   npm run store:screenshots -- --about   the four pictures on the website's About page
 * Outputs 8-bit opaque RGB PNGs (colorType=2, Apple ITMS-90717 safe).
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { stripAlphaToRgb } from './generate-brand-assets.mjs';

const ROOT = process.cwd();
const OUT_ROOT = path.join(ROOT, 'store-assets', 'screenshots');

const TARGETS = [
  { id: 'ios-iphone-6.9', outW: 1320, outH: 2868, viewportW: 440, viewportH: 956, scale: 2, frameRadius: 56, isTablet: false },
  { id: 'ios-iphone-6.5', outW: 1284, outH: 2778, viewportW: 428, viewportH: 926, scale: 2, frameRadius: 54, isTablet: false },
  { id: 'ios-ipad-13', outW: 2064, outH: 2752, viewportW: 1032, viewportH: 1376, scale: 2, frameRadius: 44, isTablet: true },
  { id: 'android-phone', outW: 1080, outH: 1920, viewportW: 412, viewportH: 732, scale: 2, frameRadius: 40, isTablet: false },
  { id: 'android-tablet-7', outW: 1200, outH: 1920, viewportW: 600, viewportH: 960, scale: 2, frameRadius: 38, isTablet: true },
  { id: 'android-tablet-10', outW: 1600, outH: 2560, viewportW: 768, viewportH: 1228, scale: 2, frameRadius: 40, isTablet: true },
];

const STORAGE = {
  'trioevo-storage\\spotlight_guides_v1': JSON.stringify({ version: 1, seenIds: [], disabledAll: true }),
  'trioevo-storage\\summit_progress': JSON.stringify({ v: 1, demoDone: true, climbs: 4, lastHero: 'Orange Tabby' }),
};

const tapIfPresent = async (loc, waitMs) => {
  if ((await loc.count()) > 0) { await loc.first().click({ noWaitAfter: true }); await loc.page().waitForTimeout(waitMs); }
};

const SCENES = [
  {
    slug: '01-spot-a-set', eyebrow: 'PATTERN-MATCHING ROGUELIKE', headline: 'Spot 3 Cards.\nStart a Chain.',
    accent: '#FFDE00', bgTop: '#1A54A2', bgBottom: '#0B234A', url: '/dev/lab?view=fight&floor=5&seed=7&fighter=Sly%20Fox', ready: 'lab-fight-screen', waitMs: 2600,
    setup: p => tapIfPresent(p.getByTestId('lab-hint-btn'), 700),
  },
  {
    slug: '02-shop', eyebrow: '36 WEAPONS · 149 ITEMS', headline: 'Build Something\nRidiculous',
    accent: '#FF9D5C', bgTop: '#3E2763', bgBottom: '#19132E', url: '/dev/lab?view=shop&floor=4&seed=7', ready: 'lab-shop-next-floor', waitMs: 2200,
  },
  {
    slug: '03-evolve', eyebrow: '72 BRANCHING EVOLUTIONS', headline: 'Turn a Good Weapon\nInto a Great One',
    accent: '#FFE074', bgTop: '#0F6B66', bgBottom: '#08343E', url: '/dev/lab?view=evo&floor=4&seed=7', ready: 'lab-evo-window', waitMs: 2200,
  },
  {
    slug: '04-heroes', eyebrow: '15 HEROES · 4 DIFFICULTIES', headline: 'Win With a Hero.\nUnlock a Friend.',
    accent: '#7CE8D8', bgTop: '#164C64', bgBottom: '#0B2234', url: '/dev/lab', ready: 'lab-setup-screen', waitMs: 2000,
  },
  {
    slug: '05-crew', eyebrow: 'SOLO OR UP TO 8 PLAYERS', headline: 'Climb Together.\nTake the Photo.',
    accent: '#FFDE00', bgTop: '#2B357D', bgBottom: '#11183D', url: '/dev/lab?view=victory&crew=4', ready: 'lab-victory-screen', waitMs: 1500,
    // The prizes come first, one at a time.
    setup: async p => { while (await p.getByTestId('lab-next-prize').count()) await tapIfPresent(p.getByTestId('lab-next-prize'), 700); await tapIfPresent(p.getByTestId('lab-take-photo'), 1800); },
  },
  {
    slug: '06-style', eyebrow: '100% FREE · NO ADS', headline: 'Win Hats, Capes\nand Shades',
    accent: '#FFE074', bgTop: '#1D548B', bgBottom: '#0D274A', url: '/?style=Orange%20Tabby', ready: 'style-store-hero-stage', waitMs: 2200,
  },
];

/** The pictures on the About page: the screen itself, no frame. */
const ABOUT = { width: 390, height: 844, scale: 2, slugs: ['01-spot-a-set', '02-shop', '04-heroes', '05-crew'] };

function buildFramedHtml({ target, scene, screenshotDataUrl }) {
  const { outW, outH, frameRadius, isTablet, viewportW, viewportH } = target;
  const headerH = Math.round(outH * (isTablet ? 0.195 : 0.21));
  const padX = Math.round(outW * (isTablet ? 0.075 : 0.062));
  const availW = outW - padX * 2, availH = outH - headerH - Math.round(outH * 0.032);
  const aspect = viewportW / viewportH;
  const frameH = Math.min(availH, Math.round(availW / aspect));
  const frameW = Math.min(availW, Math.round(frameH * aspect));
  const bezel = Math.round(outW * 0.014);
  const eyebrowSize = Math.round(outW * (isTablet ? 0.0165 : 0.0235));
  const headlineSize = Math.round(outW * (isTablet ? 0.043 : 0.063));
  return `<!doctype html><html><head><meta charset="utf-8" /><style>
    * { box-sizing:border-box; }
    html,body { margin:0; padding:0; width:${outW}px; height:${outH}px; overflow:hidden; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; background:radial-gradient(circle at 50% 44%,rgba(255,255,255,0.12) 0%,rgba(255,255,255,0) 58%),linear-gradient(165deg,${scene.bgTop} 0%,${scene.bgBottom} 100%); color:#FFF; display:flex; flex-direction:column; align-items:center; }
    .header { width:100%; height:${headerH}px; display:flex; flex-direction:column; justify-content:center; align-items:center; text-align:center; padding:${Math.round(outH * 0.032)}px ${padX}px ${Math.round(outH * 0.014)}px; }
    .eyebrow { display:inline-block; background:${scene.accent}; color:#16202C; font-size:${eyebrowSize}px; font-weight:900; letter-spacing:${Math.round(eyebrowSize * 0.11)}px; padding:${Math.round(eyebrowSize * 0.36)}px ${Math.round(eyebrowSize * 0.92)}px; border-radius:999px; margin-bottom:${Math.round(headlineSize * 0.26)}px; box-shadow:0 4px 14px rgba(0,0,0,0.22); }
    .headline { margin:0; font-size:${headlineSize}px; font-weight:900; line-height:1.08; letter-spacing:-0.02em; white-space:pre-line; text-shadow:0 6px 24px rgba(0,0,0,0.30); }
    .stage { flex:1; width:100%; display:flex; align-items:flex-start; justify-content:center; }
    .device { width:${frameW}px; height:${frameH}px; padding:${bezel}px; border-radius:${frameRadius}px; background:linear-gradient(145deg,#2D3848 0%,#11161E 100%); box-shadow:0 ${Math.round(outH * 0.022)}px ${Math.round(outH * 0.048)}px rgba(0,0,0,0.48), inset 0 0 0 3px rgba(255,255,255,0.16); }
    .screen { width:100%; height:100%; border-radius:${Math.max(12, frameRadius - bezel)}px; overflow:hidden; background:#F5F2EB; }
    .screen img { width:100%; height:100%; object-fit:cover; object-position:top center; display:block; }
  </style></head><body>
    <div class="header"><div class="eyebrow">${scene.eyebrow}</div><h1 class="headline">${scene.headline}</h1></div>
    <div class="stage"><div class="device"><div class="screen"><img src="${screenshotDataUrl}" alt="${scene.slug}" /></div></div></div>
  </body></html>`;
}

async function shootScreen(browser, baseUrl, scene, { width, height, scale }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  try {
    await ctx.addInitScript(map => Object.entries(map).forEach(([k, v]) => localStorage.setItem(k, v)), STORAGE);
    const page = await ctx.newPage();
    // Nothing leaves this computer but the request for the game's own font: without it every word is in the wrong letters.
    await page.route('https://**/*', r => (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(r.request().url()) ? r.continue() : r.abort()));
    await page.goto(`${baseUrl}${scene.url}`, { waitUntil: 'domcontentloaded' });
    if (scene.ready) await page.getByTestId(scene.ready).first().waitFor({ timeout: 45_000 });
    await page.waitForTimeout(scene.waitMs);
    await page.evaluate(() => document.fonts.ready);
    if (scene.setup) await scene.setup(page);
    // Hide web-only legal footer and dev debug drawer toggles, and wait for images (e.g. photo scene thumbnails) to decode.
    await page.evaluate(async () => {
      for (const el of document.querySelectorAll('[data-testid="menu-web-legal-footer"], [data-testid*="debug"]')) {
        if (el instanceof HTMLElement) el.style.display = 'none';
      }
      const imgs = [...document.querySelectorAll('img')];
      await Promise.all(imgs.map(img => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))));
    });
    await page.waitForTimeout(250);
    return await page.screenshot({ type: 'png' });
  } finally {
    await ctx.close();
  }
}

async function shootStore(browser, baseUrl, target, scene) {
  const raw = await shootScreen(browser, baseUrl, scene, { width: target.viewportW, height: target.viewportH, scale: target.scale });
  const page = await browser.newPage({ viewport: { width: target.outW, height: target.outH }, deviceScaleFactor: 1 });
  await page.setContent(buildFramedHtml({ target, scene, screenshotDataUrl: `data:image/png;base64,${raw.toString('base64')}` }), { waitUntil: 'load' });
  const outFile = path.join(OUT_ROOT, target.id, `${scene.slug}.png`);
  await page.screenshot({ path: outFile });
  await page.close();
  stripAlphaToRgb(outFile);
  console.log(`✓ ${path.relative(ROOT, outFile)} (${target.outW}x${target.outH}, RGB opaque)`);
}

async function shootAbout(browser, baseUrl, scene) {
  const raw = await shootScreen(browser, baseUrl, scene, ABOUT);
  const page = await browser.newPage();
  const webp = await page.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/webp', 0.86).split(',')[1];
  }, `data:image/png;base64,${raw.toString('base64')}`);
  await page.close();
  const outFile = path.join(ROOT, 'public', 'about', `${scene.slug}.webp`);
  fs.writeFileSync(outFile, Buffer.from(webp, 'base64'));
  console.log(`✓ ${path.relative(ROOT, outFile)}`);
}

async function main() {
  const baseUrl = process.env.STORE_SCREENSHOT_BASE_URL || 'http://localhost:8081';
  await fetch(baseUrl).catch(() => { throw new Error(`No web dev server at ${baseUrl}. Start one with "npm run web".`); });

  const sceneArg = process.argv.find(a => a.startsWith('--scene='))?.slice('--scene='.length);
  const about = process.argv.includes('--about');
  const scenes = SCENES.filter(s => (!sceneArg || s.slug === sceneArg) && (!about || ABOUT.slugs.includes(s.slug)));
  if (!scenes.length) throw new Error(`No scene matched --scene=${sceneArg}`);

  const browser = await chromium.launch({ args: ['--mute-audio'] });
  const jobs = about
    ? scenes.map(scene => () => shootAbout(browser, baseUrl, scene))
    : TARGETS.flatMap(target => scenes.map(scene => () => shootStore(browser, baseUrl, target, scene)));
  if (!about) {
    for (const target of TARGETS) {
      const dir = path.join(OUT_ROOT, target.id);
      fs.mkdirSync(dir, { recursive: true });
      // A scene that is gone must not stay behind in the store folder.
      for (const f of fs.readdirSync(dir)) if (f.endsWith('.png') && !SCENES.some(s => f === `${s.slug}.png`)) fs.unlinkSync(path.join(dir, f));
    }
  }
  const worker = async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job(); };
  try {
    await Promise.all(Array.from({ length: 2 }, worker));
  } finally {
    await browser.close();
  }
}

main().catch(err => { console.error(err); process.exit(1); });
