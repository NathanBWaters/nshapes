#!/usr/bin/env node
/**
 * 3D Cosmetics & Cross-Character Anti-Clipping Visual Audit Renderer.
 *
 * Uses the REAL `AxolotlToonController` + `Cosmetic3DManager` in live Chromium WebGL to render
 * 5 high-res inspection contact sheets so every single one of the 50 cosmetics AND tricky
 * cross-character anatomy combinations (ears, horns, beak, flippers, turtle shell, dragon wings,
 * frog eye bumps, jellyfish bell skirt, tails, and raised Cheer arms) can be visually audited!
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const OUT_DIR = '/Users/nathan/.gemini/antigravity/brain/0ead9f31-5e72-4408-8209-e8f17f1638a9/scratch/cosmetics-3d';
fs.mkdirSync(OUT_DIR, { recursive: true });

// Extract the exact COSMETICS_BY_ID defaultColors + slots directly from live TS catalog via tsx!
const cosmeticsJson = execFileSync(
  'npx',
  [
    'tsx',
    '-e',
    `import { COSMETICS_BY_ID, COSMETICS_BY_SLOT } from './src/rig/cosmetics/index.ts';
     const lite = {};
     for (const [k, v] of Object.entries(COSMETICS_BY_ID)) {
       lite[k] = { id: v.id, name: v.name, slot: v.slot, defaultColors: v.defaultColors };
     }
     const bySlot = {};
     for (const [s, arr] of Object.entries(COSMETICS_BY_SLOT)) {
       bySlot[s] = arr.map(v => v.id);
     }
     process.stdout.write(JSON.stringify({ byId: lite, bySlot }));`,
  ],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }
);
const COSMETICS_DATA = JSON.parse(cosmeticsJson);

function transpileTs(absPath) {
  const src = fs.readFileSync(absPath, 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
    fileName: absPath,
  });
  return out.outputText
    .replace(/from\s+['"]\.\/axolotlFaceAtlas['"]/g, "from './axolotlFaceAtlas.ts'")
    .replace(/from\s+['"]\.\/character3DProfiles['"]/g, "from './character3DProfiles.ts'")
    .replace(/from\s+['"]\.\/cosmetic3DManager['"]/g, "from './cosmetic3DManager.ts'")
    .replace(/from\s+['"]\.\/webglResilience['"]/g, "from './webglResilience.ts'")
    .replace(/from\s+['"]\.\/studioPbrLighting['"]/g, "from './studioPbrLighting.ts'")
    .replace(/from\s+['"]@\/three\/character3DProfiles['"]/g, "from '/src/three/character3DProfiles.ts'")
    .replace(/from\s+['"]@\/three\/studioPbrLighting['"]/g, "from '/src/three/studioPbrLighting.ts'")
    .replace(/from\s+['"]@\/three\/character3DAssets['"]/g, "from '/mock/character3DAssets.js'")
    .replace(/from\s+['"]@\/rig\/cosmetics['"]/g, "from '/mock/cosmetics.js'");
}

const MIME = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.ts': 'application/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath === '/' || urlPath === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>* { margin: 0; padding: 0; } body { background: #F4ECDA; overflow: hidden; } canvas { display: block; }</style>
  <script type="importmap">
  { "imports": { "three": "/node_modules/three/build/three.module.js", "three/examples/jsm/": "/node_modules/three/examples/jsm/" } }
  </script>
</head>
<body>
  <canvas id="c" width="240" height="240"></canvas>
  <script type="module">
    import { AxolotlToonController } from '/src/three/axolotlToonRenderer.ts';
    import { getCharacter3DProfile } from '/src/three/character3DProfiles.ts';
    const canvas = document.getElementById('c');
    const ctrl = new AxolotlToonController(
      canvas,
      {
        backgroundHex: '#F4ECDA',
        outlinePx: 3.9,
        showOutlines: false,
        showGroundShadow: true,
        renderMode: 'studio',
      },
      'axolotl',
      { preserveDrawingBuffer: true }
    );
    ctrl.resize(240, 240, 1);

    let loadedChar = null;
    window.__RENDER_TILE__ = async ({ charId, equipped, yaw = 0, pitch = 0, zoom = 0.94, clip = 'neutral', normT = 0 }) => {
      const slug = charId.replace(/_/g, '-');
      if (loadedChar !== charId) {
        const prof = getCharacter3DProfile(charId);
        await ctrl.loadGlb('/assets/3d/' + slug + '-blender.glb', charId);
        ctrl.setEyeStyle(prof.defaultEyeStyle);
        ctrl.setEmotion(null);
        ctrl.setExpression(null);
        loadedChar = charId;
      }
      ctrl.setCosmetics(equipped || {});
      // Wait for async pack fetch & attach
      await new Promise((r) => setTimeout(r, 45));
      ctrl.seekClipNormalized(clip, normT);
      ctrl.setOrbit(yaw, pitch, zoom);
      ctrl.renderOnce();
      return canvas.toDataURL('image/png');
    };
    window.__READY__ = true;
  </script>
</body>
</html>`);
        return;
      }
      if (urlPath === '/mock/character3DAssets.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(`
          const PACK_FILES = {
            hat: '/assets/3d/cosmetics-hats.glb',
            eyewear: '/assets/3d/cosmetics-eyewear.glb',
            neck: '/assets/3d/cosmetics-neck.glb',
            outfit: '/assets/3d/cosmetics-outfits.glb',
            cape: '/assets/3d/cosmetics-capes.glb',
            prop: '/assets/3d/cosmetics-props.glb',
          };
          export async function resolveCosmetic3DPackUrl(slot) { return PACK_FILES[slot]; }
          export async function fetchGlbArrayBuffer(u) { return (await fetch(u)).arrayBuffer(); }
        `);
        return;
      }
      if (urlPath === '/mock/cosmetics.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(`export const COSMETICS_BY_ID = ${JSON.stringify(COSMETICS_DATA.byId)};`);
        return;
      }
      const rel = urlPath.replace(/^\/+/, '');
      const abs = path.resolve(ROOT, rel);
      if (!abs.startsWith(ROOT) || !fs.existsSync(abs)) {
        res.writeHead(404);
        res.end('Not found: ' + urlPath);
        return;
      }
      if (abs.endsWith('.ts') || abs.endsWith('.tsx')) {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(transpileTs(abs));
        return;
      }
      const ext = path.extname(abs).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(abs).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

async function stitchSheet(page, title, tiles, cols, outPath) {
  const b64 = await page.evaluate(
    async ({ title, tiles, cols }) => {
      const rows = Math.ceil(tiles.length / cols);
      const tw = 220;
      const th = 220;
      const lblH = 24;
      const pad = 6;
      const headH = 38;
      const c = document.createElement('canvas');
      c.width = cols * (tw + pad) + pad;
      c.height = headH + rows * (th + lblH + pad) + pad;
      const g = c.getContext('2d');
      g.fillStyle = '#EAE0CC';
      g.fillRect(0, 0, c.width, c.height);

      g.fillStyle = '#2B211C';
      g.fillRect(0, 0, c.width, headH - 4);
      g.fillStyle = '#FFFDF8';
      g.font = '900 18px system-ui, -apple-system, sans-serif';
      g.fillText(title, 12, 24);

      for (let i = 0; i < tiles.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = pad + col * (tw + pad);
        const y = headH + pad + row * (th + lblH + pad);
        const img = new Image();
        img.src = tiles[i].dataUrl;
        await new Promise((r) => { img.onload = r; });

        g.fillStyle = '#F4ECDA';
        g.fillRect(x, y, tw, th + lblH);
        g.drawImage(img, x, y, tw, th);
        g.strokeStyle = '#361E1D';
        g.lineWidth = 1.5;
        g.strokeRect(x, y, tw, th + lblH);

        g.fillStyle = '#2B211C';
        g.fillRect(x, y + th, tw, lblH);
        g.fillStyle = '#FFFDF8';
        g.font = '800 11px monospace';
        g.fillText(tiles[i].label, x + 6, y + th + 16);
      }
      return c.toDataURL('image/png').split(',')[1];
    },
    { title, tiles, cols }
  );
  fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
  console.log('[AUDIT SHEET]', outPath);
}

async function main() {
  const { server, url } = await startServer();
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
    page.on('console', (m) => { if (m.type() === 'error') console.error('[BROWSER ERROR]', m.text()); });
    page.on('pageerror', (e) => console.error('[PAGEERROR]', e.message));
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__READY__ === true, { timeout: 15000 });

    const render = (spec) => page.evaluate((s) => window.__RENDER_TILE__(s), spec);

    // 1. ALL 17 HATS (Front + 3/4 on Axolotl, 6 cols x 6 rows = 34 tiles)
    {
      const tiles = [];
      for (const id of COSMETICS_DATA.bySlot.hat) {
        tiles.push({ label: `${id} (0°)`, dataUrl: await render({ charId: 'axolotl', equipped: { hat: id }, yaw: 0, zoom: 0.90 }) });
        tiles.push({ label: `${id} (+32°)`, dataUrl: await render({ charId: 'axolotl', equipped: { hat: id }, yaw: 32, zoom: 0.90 }) });
      }
      await stitchSheet(page, '3D HATS AUDIT · ALL 17 HATS (FRONT 0° + 3/4 +32°)', tiles, 6, path.join(OUT_DIR, 'audit_cosmetics_hats.png'));
    }

    // 2. ALL 7 EYEWEAR + ALL 6 NECKWEAR (Front + 3/4)
    {
      const tiles = [];
      for (const id of COSMETICS_DATA.bySlot.eyewear) {
        tiles.push({ label: `EYE:${id} (0°)`, dataUrl: await render({ charId: 'axolotl', equipped: { eyewear: id }, yaw: 0, zoom: 1.0 }) });
        tiles.push({ label: `EYE:${id} (+35°)`, dataUrl: await render({ charId: 'axolotl', equipped: { eyewear: id }, yaw: 35, zoom: 1.0 }) });
      }
      for (const id of COSMETICS_DATA.bySlot.neck) {
        tiles.push({ label: `NECK:${id} (0°)`, dataUrl: await render({ charId: 'orange_tabby', equipped: { neck: id }, yaw: 0, zoom: 0.98 }) });
        tiles.push({ label: `NECK:${id} (+35°)`, dataUrl: await render({ charId: 'orange_tabby', equipped: { neck: id }, yaw: 35, zoom: 0.98 }) });
      }
      await stitchSheet(page, '3D EYEWEAR (7) & NECKWEAR (6) AUDIT', tiles, 6, path.join(OUT_DIR, 'audit_cosmetics_eyewear_neck.png'));
    }

    // 3. ALL 9 OUTFITS (Front 0°, 3/4 +35°, Back 180° on Panda)
    {
      const tiles = [];
      for (const id of COSMETICS_DATA.bySlot.outfit) {
        tiles.push({ label: `${id} (0°)`, dataUrl: await render({ charId: 'panda', equipped: { outfit: id }, yaw: 0, zoom: 0.96 }) });
        tiles.push({ label: `${id} (+35°)`, dataUrl: await render({ charId: 'panda', equipped: { outfit: id }, yaw: 35, zoom: 0.96 }) });
        tiles.push({ label: `${id} (BACK)`, dataUrl: await render({ charId: 'panda', equipped: { outfit: id }, yaw: 180, zoom: 0.96 }) });
      }
      await stitchSheet(page, '3D OUTFITS AUDIT · ALL 9 OUTFITS (FRONT / 3/4 / BACK ON PANDA)', tiles, 6, path.join(OUT_DIR, 'audit_cosmetics_outfits.png'));
    }

    // 4. ALL 6 CAPES/BACK (Front / 3/4 / Back) + ALL 5 PROPS (Front / 3/4 / Cheer Peak)
    {
      const tiles = [];
      for (const id of COSMETICS_DATA.bySlot.cape) {
        tiles.push({ label: `CAPE:${id} (0°)`, dataUrl: await render({ charId: 'corgi', equipped: { cape: id }, yaw: 0, zoom: 0.90 }) });
        tiles.push({ label: `CAPE:${id} (+40°)`, dataUrl: await render({ charId: 'corgi', equipped: { cape: id }, yaw: 40, zoom: 0.90 }) });
        tiles.push({ label: `CAPE:${id} (BACK)`, dataUrl: await render({ charId: 'corgi', equipped: { cape: id }, yaw: 180, zoom: 0.90 }) });
      }
      for (const id of COSMETICS_DATA.bySlot.prop) {
        tiles.push({ label: `PROP:${id} (0°)`, dataUrl: await render({ charId: 'axolotl', equipped: { prop: id }, yaw: 0, zoom: 0.90 }) });
        tiles.push({ label: `PROP:${id} (+35°)`, dataUrl: await render({ charId: 'axolotl', equipped: { prop: id }, yaw: 35, zoom: 0.90 }) });
        tiles.push({ label: `PROP:${id} (CHEER)`, dataUrl: await render({ charId: 'axolotl', equipped: { prop: id }, yaw: 0, zoom: 0.88, clip: 'cheer', normT: 0.5 }) });
      }
      await stitchSheet(page, '3D CAPES/BACK (6) & HANDHELD PROPS (5) AUDIT', tiles, 6, path.join(OUT_DIR, 'audit_cosmetics_capes_props.png'));
    }

    // 5. CROSS-CHARACTER ANTI-CLIPPING STRESS TEST (10 tricky fighters × 4 views: Front, 3/4, Back, Cheer!)
    const stressCombos = [
      { charId: 'axolotl', eq: { hat: 'propeller_beanie', eyewear: 'heart_glasses', neck: 'star_bandana', outfit: 'cozy_hoodie', cape: 'fairy_wings', prop: 'lollipop' } },
      { charId: 'orange_tabby', eq: { hat: 'ribbed_knit_beanie', eyewear: 'cool_shades', neck: 'red_bell_collar', outfit: 'rainbow_sweater', cape: 'cozy_scarf_tails', prop: 'foam_finger' } },
      { charId: 'emperor_penguin', eq: { hat: 'tiny_top_hat', eyewear: 'monocle', neck: 'dapper_bowtie', outfit: 'dapper_tuxedo', cape: 'hero_cape', prop: 'magic_wand' } },
      { charId: 'cairn_turtle', eq: { hat: 'viking_helm', eyewear: 'pixel_shades', neck: 'striped_fringe_scarf', outfit: 'knight_tunic', cape: 'jet_pack', prop: 'champion_trophy' } },
      { charId: 'ember_tiger', eq: { hat: 'royal_crown', eyewear: 'cool_shades', neck: 'striped_fringe_scarf', outfit: 'pirate_vest', cape: 'hero_cape', prop: 'rubber_chicken' } },
      { charId: 'plump_pig', eq: { hat: 'frog_bucket_hat', eyewear: 'heart_glasses', neck: 'star_bandana', outfit: 'rainbow_sweater', cape: 'fairy_wings', prop: 'lollipop' } },
      { charId: 'crafty_platypus', eq: { hat: 'tiny_green_fedora', eyewear: 'monocle', neck: 'dapper_bowtie', outfit: 'explorer_vest', cape: 'star_backpack', prop: 'magic_wand' } },
      { charId: 'chill_capybara', eq: { hat: 'golden_halo', eyewear: 'cool_shades', neck: 'chunky_knit_muffler', outfit: 'cozy_hoodie', cape: 'angel_wings', prop: 'foam_finger' } },
      { charId: 'sleepy_sloth', eq: { hat: 'ribbed_knit_beanie', eyewear: 'scholar_glasses', neck: 'striped_fringe_scarf', outfit: 'wizard_robe', cape: 'cozy_scarf_tails', prop: 'champion_trophy' } },
      { charId: 'march_hare', eq: { hat: 'wizard_hat', eyewear: 'starburst_shades', neck: 'star_bandana', outfit: 'wizard_robe', cape: 'angel_wings', prop: 'magic_wand' } },
    ];
    {
      const tiles = [];
      for (const c of stressCombos) {
        tiles.push({ label: `${c.charId} 0°`, dataUrl: await render({ charId: c.charId, equipped: c.eq, yaw: 0, zoom: 0.88 }) });
        tiles.push({ label: `${c.charId} +35°`, dataUrl: await render({ charId: c.charId, equipped: c.eq, yaw: 35, zoom: 0.88 }) });
        tiles.push({ label: `${c.charId} BACK`, dataUrl: await render({ charId: c.charId, equipped: c.eq, yaw: 180, zoom: 0.88 }) });
        tiles.push({ label: `${c.charId} CHEER`, dataUrl: await render({ charId: c.charId, equipped: c.eq, yaw: 0, zoom: 0.84, clip: 'cheer', normT: 0.5 }) });
      }
      await stitchSheet(page, 'CROSS-CHARACTER 6-SLOT CLIPPING STRESS TEST (10 TRICKY FIGHTERS × 4 VIEWS)', tiles, 8, path.join(OUT_DIR, 'audit_cosmetics_cross_character.png'));
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
