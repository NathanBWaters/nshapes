#!/usr/bin/env node
/**
 * Generates Apple App Store & Google Play Store marketing screenshots directly
 * from a genuine production NShapes web bundle (`__DEV__ === false`, zero dev UI)
 * using Playwright Chromium.
 *
 * Outputs (all 8-bit opaque RGB PNG, colorType=2, zero alpha — Apple ITMS-90717 safe):
 *   store-assets/screenshots/ios-iphone-6.9/      (1320 x 2868)
 *   store-assets/screenshots/ios-iphone-6.5/      (1284 x 2778)
 *   store-assets/screenshots/ios-ipad-13/         (2064 x 2752)
 *   store-assets/screenshots/android-phone/       (1080 x 1920)
 *   store-assets/screenshots/android-tablet-7/    (1200 x 1920)
 *   store-assets/screenshots/android-tablet-10/   (1600 x 2560)
 *
 * Usage:
 *   node scripts/store/generate-screenshots.mjs
 *   STORE_SCREENSHOT_DIST=/tmp/nshapes-store-web node scripts/store/generate-screenshots.mjs
 *   STORE_SCREENSHOT_BASE_URL=http://127.0.0.1:8089 node scripts/store/generate-screenshots.mjs
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const OUT_ROOT = path.join(ROOT, 'store-assets', 'screenshots');

const TARGETS = [
  {
    id: 'ios-iphone-6.9',
    outW: 1320,
    outH: 2868,
    viewportW: 440,
    viewportH: 956,
    scale: 2,
    frameRadius: 56,
    isTablet: false,
  },
  {
    id: 'ios-iphone-6.5',
    outW: 1284,
    outH: 2778,
    viewportW: 428,
    viewportH: 926,
    scale: 2,
    frameRadius: 54,
    isTablet: false,
  },
  {
    id: 'ios-ipad-13',
    outW: 2064,
    outH: 2752,
    viewportW: 820,
    viewportH: 1094,
    scale: 2,
    frameRadius: 44,
    isTablet: true,
  },
  {
    id: 'android-phone',
    outW: 1080,
    outH: 1920,
    viewportW: 412,
    viewportH: 732,
    scale: 2,
    frameRadius: 40,
    isTablet: false,
  },
  {
    id: 'android-tablet-7',
    outW: 1200,
    outH: 1920,
    viewportW: 600,
    viewportH: 960,
    scale: 2,
    frameRadius: 38,
    isTablet: true,
  },
  {
    id: 'android-tablet-10',
    outW: 1600,
    outH: 2560,
    viewportW: 768,
    viewportH: 1228,
    scale: 2,
    frameRadius: 40,
    isTablet: true,
  },
];

function buildFixtures() {
  const raw = execFileSync(
    'npx',
    [
      'tsx',
      '-e',
      `
import { createSaveBefore, createMaxedSave } from './src/adventure/progress';
import { createSpireRun } from './src/spire/engine/runState';
import { defaultEvolutionForWeapon } from './src/adventure/data/weaponEvolutions';
import { ALL_WARDROBE_ASSET_KEYS } from './src/rig/cosmeticUnlocks';
import { CAPES, OUTFITS, PROPS } from './src/rig/cosmetics';

// 1. Clean sequential mid-campaign save for World Map (zero stray road skips)
const mapSave = createSaveBefore('2-4', { leaveKeysReady: false });
mapSave.selectedFighter = 'Orange Tabby';
mapSave.coins = 1480;
mapSave.unlockedCosmetics = [...ALL_WARDROBE_ASSET_KEYS];

// 2. Rich 6-weapon evolved save for Live Combat & Armory showcase
const BELT = ['blast-powder', 'prismatic-ray', 'rainbow-charm', 'pinata', 'rally-horn', 'chaos-shard'];
const richSave = createMaxedSave();
richSave.selectedFighter = 'Orange Tabby';
richSave.charms = BELT;
const eqEvos: Record<string, string> = {};
const unlEvos = [...(richSave.unlockedWeaponEvolutions || [])];
for (const w of BELT) {
  const evo = defaultEvolutionForWeapon(w);
  if (evo) {
    eqEvos[w] = evo.id;
    if (!unlEvos.includes(evo.id)) unlEvos.push(evo.id);
  }
}
richSave.equippedEvolutions = eqEvos;
richSave.unlockedWeaponEvolutions = unlEvos;
richSave.coins = 3250;
richSave.unlockedCosmetics = [...ALL_WARDROBE_ASSET_KEYS];

// Keep combat stat bar clean with zero chip crowding on narrow mobile widths
// (Sly Fox has a compact passive badge, avoiding double shield chips on 412px phones)
const combatSave = {
  ...richSave,
  selectedFighter: 'Sly Fox',
  skillNodes: {},
};

// 3. Active Starfall Summit run with 4 iconic weapons
const spireRun = createSpireRun('Sly Fox', 2, 4242);
spireRun.weapons = ['blast-powder', 'prismatic-ray', 'rainbow-charm', 'mending-charm'];
spireRun.weaponLevels = {
  'blast-powder': 3,
  'prismatic-ray': 2,
  'rainbow-charm': 2,
  'mending-charm': 2,
};
spireRun.coins = 185;

const spireMeta = {
  version: 1,
  totalRuns: 7,
  victories: 2,
  highestAscensionUnlocked: 3,
  highestAscensionCleared: 2,
  bestFloor: 21,
  bestEndlessFloor: 0,
  bestBiggestHit: 248,
  bestDpm: 1420,
  fighterWins: { 'Orange Tabby': 1, 'Sly Fox': 1 },
  bestSummitRating: 1480,
  dailyStreak: 4,
  bestDailyStreak: 4,
  lastDailyDate: null,
  completedDailyDates: [],
  dailyBestRatings: {},
};

// 4. Deterministic curated Royal Tabby outfit with all 76 free looks unlocked
const wardrobe = {
  version: 3,
  loadouts: {
    orange_tabby: {
      hat: 'royal_crown',
      eyewear: 'starburst_shades',
      neck: 'star_bandana',
      outfit: OUTFITS[0]?.id ?? null,
      cape: CAPES[0]?.id ?? null,
      prop: PROPS[0]?.id ?? null,
      eyeStyle: 'default',
      swatches: {},
      favoriteEmoteId: null,
    },
  },
  unlockedAssets: [...ALL_WARDROBE_ASSET_KEYS],
  unseenUnlockedAssets: [],
};

console.log('__FIXTURES__' + JSON.stringify({ mapSave, richSave, combatSave, spireRun, spireMeta, wardrobe }));
`,
    ],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  );
  const line = raw
    .split('\n')
    .find((l) => l.startsWith('__FIXTURES__'));
  if (!line) {
    throw new Error('Failed to generate store screenshot fixtures via tsx');
  }
  return JSON.parse(line.slice('__FIXTURES__'.length));
}

function buildScenes(fixtures) {
  const baseStorage = {
    'nshapes-storage\\spotlight_guides_v1': JSON.stringify({
      version: 1,
      seenIds: [],
      disabledAll: true,
    }),
    'nshapes-storage\\sound_enabled': 'true',
    'nshapes-storage\\music_enabled': 'true',
    'nshapes-storage\\spire_v1_meta': JSON.stringify(fixtures.spireMeta),
    'nshapes-storage\\nshapes_wardrobe_v1': JSON.stringify(fixtures.wardrobe),
    nshapes_wardrobe_v1: JSON.stringify(fixtures.wardrobe),
  };

  return [
    {
      slug: '01-combat-combos',
      eyebrow: 'PATTERN-MATCHING ROGUELIKE',
      headline: 'Spot 3-Card Matches.\nUnleash Wild Combos.',
      accent: '#FFDE00',
      bgTop: '#1A54A2',
      bgBottom: '#0B234A',
      url: '/?mode=adventure&level=2-10&seed=4242',
      waitMs: 1200,
      storage: {
        ...baseStorage,
        'nshapes-storage\\adventure_v2_save': JSON.stringify(fixtures.combatSave),
      },
      setup: async (page) => {
        const playBtn = page.getByTestId('preview-play');
        if ((await playBtn.count()) > 0) {
          await playBtn.click();
          await page.waitForTimeout(1300);
        }
        // Highlight a live valid 3-card match on the board for instant readability
        const hintBtn = page.getByTestId('run-hint');
        if ((await hintBtn.count()) > 0) {
          await hintBtn.click();
          await page.waitForTimeout(350);
        }
      },
    },
    {
      slug: '02-adventure-map',
      eyebrow: '5-WORLD CAMPAIGN',
      headline: '59 Stages, Secrets &\nGolden Rescue Keys',
      accent: '#FFE074',
      bgTop: '#0F6B66',
      bgBottom: '#08343E',
      url: '/?mode=adventure',
      waitMs: 1300,
      storage: {
        ...baseStorage,
        'nshapes-storage\\adventure_v2_save': JSON.stringify(fixtures.mapSave),
      },
    },
    {
      slug: '03-armory-evolutions',
      eyebrow: '60 WEAPONS · 180 EVOLUTIONS',
      headline: 'Forge Synergies &\nEvolve Your Belt',
      accent: '#FF9D5C',
      bgTop: '#3E2763',
      bgBottom: '#19132E',
      url: '/?mode=adventure',
      waitMs: 1100,
      storage: {
        ...baseStorage,
        'nshapes-storage\\adventure_v2_save': JSON.stringify(fixtures.richSave),
      },
      setup: async (page) => {
        const campBtn = page.getByTestId('map-dock-camp');
        if ((await campBtn.count()) > 0) {
          await campBtn.click();
          await page.waitForTimeout(700);
          const armoryTab = page.getByTestId('camp-tab-armory');
          if ((await armoryTab.count()) > 0) {
            await armoryTab.click();
            await page.waitForTimeout(700);
          }
        }
      },
    },
    {
      slug: '04-starfall-summit',
      eyebrow: 'STARFALL SUMMIT',
      headline: 'Chart Your Roguelike\nClimb to the Summit',
      accent: '#7CE8D8',
      bgTop: '#164C64',
      bgBottom: '#0B2234',
      url: '/?mode=summit',
      waitMs: 1100,
      storage: {
        ...baseStorage,
        'nshapes-storage\\adventure_v2_save': JSON.stringify(fixtures.richSave),
        'nshapes-storage\\spire_v1_run': JSON.stringify(fixtures.spireRun),
      },
      setup: async (page) => {
        const resumeBtn = page.getByText(/RESUME CLIMB/i).first();
        if ((await resumeBtn.count()) > 0) {
          await resumeBtn.click();
          await page.waitForTimeout(900);
        }
      },
    },
    {
      slug: '05-critters-coop',
      eyebrow: '14 CRITTERS · SOLO & CO-OP',
      headline: 'Pick Your Climber.\nTeam Up in 2–4P Co-Op.',
      accent: '#FFDE00',
      bgTop: '#2B357D',
      bgBottom: '#11183D',
      url: '/?mode=summit',
      waitMs: 1200,
      storage: {
        ...baseStorage,
        'nshapes-storage\\adventure_v2_save': JSON.stringify(fixtures.richSave),
      },
    },
    {
      slug: '06-style-wardrobe',
      eyebrow: '100% FREE · ZERO PAYWALLS',
      headline: 'Unlock Free Looks\nJust By Playing',
      accent: '#FFE074',
      bgTop: '#1D548B',
      bgBottom: '#0D274A',
      url: '/?style=Orange+Tabby',
      waitMs: 1300,
      storage: {
        ...baseStorage,
        'nshapes-storage\\adventure_v2_save': JSON.stringify(fixtures.richSave),
      },
      setup: async (page) => {
        // Native iOS/Android hides the WebGL-only 2D|3D toggle (Apple Guideline 2.3.3 accuracy)
        await page.evaluate(() => {
          const toggle = document.querySelector('[data-testid="style-store-render-mode-toggle"]');
          if (toggle instanceof HTMLElement) {
            toggle.style.display = 'none';
          }
        });
        await page.waitForTimeout(150);
      },
    },
  ];
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.m4a': 'audio/mp4',
  '.webp': 'image/webp',
};

async function startStaticServer(distDir) {
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    let filePath = path.join(distDir, reqPath === '/' ? 'index.html' : reqPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

function ensureOpaqueRgbPng(filePath) {
  const py = `
from PIL import Image
import sys
p = sys.argv[1]
img = Image.open(p)
if img.mode != 'RGB':
    bg = Image.new('RGB', img.size, (16, 50, 96))
    if img.mode == 'RGBA':
        bg.paste(img, mask=img.split()[3])
    else:
        bg.paste(img)
    bg.save(p, 'PNG', optimize=True)
else:
    img.save(p, 'PNG', optimize=True)
`;
  execFileSync('python3', ['-c', py, filePath], { stdio: 'inherit' });
}

function buildFramedHtml({ target, scene, screenshotDataUrl }) {
  const { outW, outH, frameRadius, isTablet } = target;
  const headerH = Math.round(outH * (isTablet ? 0.195 : 0.21));
  const padX = Math.round(outW * (isTablet ? 0.075 : 0.062));
  const padBottom = Math.round(outH * 0.032);
  const availW = outW - padX * 2;
  const availH = outH - headerH - padBottom;
  const aspect = target.viewportW / target.viewportH;
  let frameW = availW;
  let frameH = Math.round(frameW / aspect);
  if (frameH > availH) {
    frameH = availH;
    frameW = Math.round(frameH * aspect);
  }
  const bezel = Math.round(outW * 0.014);
  const eyebrowSize = Math.round(outW * (isTablet ? 0.0165 : 0.0235));
  const headlineSize = Math.round(outW * (isTablet ? 0.043 : 0.063));

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: ${outW}px;
    height: ${outH}px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    background:
      radial-gradient(circle at 50% 44%, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0) 58%),
      linear-gradient(165deg, ${scene.bgTop} 0%, ${scene.bgBottom} 100%);
    color: #FFFFFF;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .header {
    width: 100%;
    height: ${headerH}px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    text-align: center;
    padding: ${Math.round(outH * 0.032)}px ${padX}px ${Math.round(outH * 0.014)}px;
  }
  .eyebrow {
    display: inline-block;
    background: ${scene.accent};
    color: #16202C;
    font-size: ${eyebrowSize}px;
    font-weight: 900;
    letter-spacing: ${Math.round(eyebrowSize * 0.11)}px;
    padding: ${Math.round(eyebrowSize * 0.36)}px ${Math.round(eyebrowSize * 0.92)}px;
    border-radius: 999px;
    margin-bottom: ${Math.round(headlineSize * 0.26)}px;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
  }
  .headline {
    margin: 0;
    font-size: ${headlineSize}px;
    font-weight: 900;
    line-height: 1.08;
    letter-spacing: -0.02em;
    white-space: pre-line;
    text-shadow: 0 6px 24px rgba(0, 0, 0, 0.30);
  }
  .stage {
    flex: 1;
    width: 100%;
    display: flex;
    align-items: flex-start;
    justify-content: center;
  }
  .device {
    width: ${frameW}px;
    height: ${frameH}px;
    padding: ${bezel}px;
    border-radius: ${frameRadius}px;
    background: linear-gradient(145deg, #2D3848 0%, #11161E 100%);
    box-shadow: 0 ${Math.round(outH * 0.022)}px ${Math.round(outH * 0.048)}px rgba(0, 0, 0, 0.48),
                inset 0 0 0 3px rgba(255, 255, 255, 0.16);
  }
  .screen {
    width: 100%;
    height: 100%;
    border-radius: ${Math.max(12, frameRadius - bezel)}px;
    overflow: hidden;
    background: #F5F2EB;
  }
  .screen img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    display: block;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="eyebrow">${scene.eyebrow}</div>
    <h1 class="headline">${scene.headline}</h1>
  </div>
  <div class="stage">
    <div class="device">
      <div class="screen">
        <img src="${screenshotDataUrl}" alt="${scene.slug}" />
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  let baseUrl = process.env.STORE_SCREENSHOT_BASE_URL || '';
  let staticServer = null;
  let tempDistDir = null;

  if (!baseUrl) {
    let distDir = process.env.STORE_SCREENSHOT_DIST || '';
    if (!distDir || !fs.existsSync(path.join(distDir, 'index.html'))) {
      tempDistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-store-web-'));
      distDir = tempDistDir;
      console.log(`Exporting production web bundle to ${distDir} (zero __DEV__ UI)...`);
      execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', distDir], {
        cwd: ROOT,
        stdio: 'inherit',
      });
    }
    const started = await startStaticServer(distDir);
    staticServer = started.server;
    baseUrl = started.baseUrl;
    console.log(`✓ Serving production web bundle at ${baseUrl}`);
  }

  const sceneArg = process.argv.find((a) => a.startsWith('--scene='))?.slice('--scene='.length);
  const fixtures = buildFixtures();
  const allScenes = buildScenes(fixtures);
  const scenes = sceneArg ? allScenes.filter((s) => s.slug === sceneArg) : allScenes;
  if (scenes.length === 0) {
    throw new Error(`No scene matched --scene=${sceneArg}`);
  }
  const browser = await chromium.launch();

  try {
    for (const target of TARGETS) {
      const targetDir = path.join(OUT_ROOT, target.id);
      fs.mkdirSync(targetDir, { recursive: true });
      // Remove stale PNGs from previous naming schemes before full runs
      if (!sceneArg) {
        for (const existing of fs.readdirSync(targetDir)) {
          if (existing.endsWith('.png')) {
            fs.unlinkSync(path.join(targetDir, existing));
          }
        }
      }

      for (const scene of scenes) {
        const ctx = await browser.newContext({
          viewport: { width: target.viewportW, height: target.viewportH },
          deviceScaleFactor: target.scale,
          reducedMotion: 'reduce',
        });
        await ctx.addInitScript((map) => {
          localStorage.clear();
          for (const [k, v] of Object.entries(map)) {
            localStorage.setItem(k, v);
          }
        }, scene.storage);
        const page = await ctx.newPage();
        // Keep screenshots deterministic & fast offline (no external analytics/leaderboard waits)
        await page.route('https://**/*', (route) => route.abort());
        await page.goto(`${baseUrl}${scene.url}`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(scene.waitMs);
        if (scene.setup) {
          await scene.setup(page);
        }
        const rawBuf = await page.screenshot({ type: 'png' });
        await ctx.close();

        // Compose into framed store marketing screenshot at exact pixel size
        const framePage = await browser.newPage({
          viewport: { width: target.outW, height: target.outH },
          deviceScaleFactor: 1,
        });
        const html = buildFramedHtml({
          target,
          scene,
          screenshotDataUrl: `data:image/png;base64,${rawBuf.toString('base64')}`,
        });
        await framePage.setContent(html, { waitUntil: 'load' });
        const outFile = path.join(targetDir, `${scene.slug}.png`);
        await framePage.screenshot({ path: outFile, omitBackground: false });
        await framePage.close();
        ensureOpaqueRgbPng(outFile);
        console.log(`✓ ${path.relative(ROOT, outFile)} (${target.outW}x${target.outH}, RGB opaque)`);
      }
    }
  } finally {
    await browser.close();
    if (staticServer) {
      staticServer.close();
    }
    if (tempDistDir) {
      fs.rmSync(tempDistDir, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
