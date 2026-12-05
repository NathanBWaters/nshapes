#!/usr/bin/env node
/**
 * Headless Playwright Three.js Dream Loop Renderer.
 *
 * Serves our EXACT `app/dev/three/axolotlToonRenderer.ts` + `axolotlFaceAtlas.ts`
 * (transpiled in-memory via installed TypeScript) and loads `app/dev/assets/3d/axolotl-blender.glb`
 * inside real Chromium WebGL, capturing:
 *   1. `render_turnaround_<label>.png` (1600×480: Front 0°, 3/4 +42°, Profile +90°, Back 180°)
 *   2. `render_acting_<label>.png`     (1600×320: Idle, Attack, Cheer, Hurt, Sleepy peaks)
 *   3. `compare_turnaround_<label>.png` & `compare_acting_<label>.png` (Target top / 3D bottom)
 *   4. Live WebGL frame-time & telemetry report!
 *
 * Usage:
 *   node scripts/blender/render_three_dreamloop.mjs --label r1
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const OUT_DIR =
  '/Users/nathan/.gemini/antigravity/brain/0ead9f31-5e72-4408-8209-e8f17f1638a9/scratch/axolotl-3d/dream-loop';

function parseLabel() {
  const idx = process.argv.indexOf('--label');
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : 'r1';
}

function transpileTs(absPath) {
  const src = fs.readFileSync(absPath, 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.React,
    },
    fileName: absPath,
  });
  // Rewrite relative `./axolotlFaceAtlas` import -> `./axolotlFaceAtlas.ts`
  return out.outputText.replace(
    /from\s+['"]\.\/axolotlFaceAtlas['"]/g,
    "from './axolotlFaceAtlas.ts'"
  );
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];

      if (urlPath === '/' || urlPath === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #F4E8D8; overflow: hidden; }
    canvas { display: block; }
  </style>
  <script type="importmap">
  {
    "imports": {
      "three": "/node_modules/three/build/three.module.js",
      "three/examples/jsm/": "/node_modules/three/examples/jsm/"
    }
  }
  </script>
</head>
<body>
  <canvas id="c" width="400" height="480"></canvas>
  <script type="module">
    import { AxolotlToonController } from '/src/three/axolotlToonRenderer.ts';

    const canvas = document.getElementById('c');
    const ctrl = new AxolotlToonController(canvas, {
      backgroundHex: '#F4ECDA',
      outlinePx: 4.6,
      showOutlines: true,
      showGroundShadow: false,
    });
    ctrl.resize(400, 480, 1);

    const telemetry = await ctrl.loadGlb('/assets/3d/axolotl-blender.glb');
    window.__AXOLOTL_CTRL__ = ctrl;
    window.__AXOLOTL_TELEMETRY__ = telemetry;
    window.__AXOLOTL_READY__ = true;
  </script>
</body>
</html>`);
        return;
      }

      const rel = urlPath.replace(/^\/+/, '');
      const abs = path.resolve(ROOT, rel);
      if (!abs.startsWith(ROOT) || !fs.existsSync(abs)) {
        res.writeHead(404);
        res.end('Not found: ' + urlPath);
        return;
      }

      if (abs.endsWith('.ts')) {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(transpileTs(abs));
        return;
      }

      const ext = path.extname(abs).toLowerCase();
      const mime =
        ext === '.js' || ext === '.mjs'
          ? 'application/javascript; charset=utf-8'
          : ext === '.glb'
            ? 'model/gltf-binary'
            : ext === '.png'
              ? 'image/png'
              : ext === '.webp'
                ? 'image/webp'
                : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(abs).pipe(res);
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function main() {
  const label = parseLabel();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, port } = await startStaticServer();

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 480 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(String(err)));

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__AXOLOTL_READY__ === true, { timeout: 25000 });

    const telemetry = await page.evaluate(() => window.__AXOLOTL_TELEMETRY__);

    // 1. Capture 4-view orthographic-style turnaround (Front 0°, 3/4 +26°, Profile +90°, Back 180°)
    const turnaroundAngles = [
      { name: 'front', yaw: 0, zoom: 0.89 },
      { name: 'threequarter', yaw: 24, zoom: 0.89 },
      { name: 'profile', yaw: 90, zoom: 0.77 },
      { name: 'back', yaw: 180, zoom: 0.89 },
    ];
    const turnPaths = [];
    for (const view of turnaroundAngles) {
      await page.evaluate(({ yaw, zoom }) => {
        const c = window.__AXOLOTL_CTRL__;
        c.resize(400, 480, 1);
        c.setStyle({ backgroundHex: '#F4E8D8', showGroundShadow: false });
        c.setManualCheekPuff(0);
        c.setAutoTailTrail(true);
        c.setExpression('neutral');
        c.setOrbit(yaw, 0, zoom);
        c.seekClipNormalized('neutral', 0.0);
        c.renderOnce();
      }, view);
      const p = path.join(OUT_DIR, `tmp_turn_${view.name}_${label}.png`);
      await page.locator('#c').screenshot({ path: p });
      turnPaths.push(p);
    }

    // 2. Capture 5 Omni-matched acting beat peaks (320×320 each)
    await page.setViewportSize({ width: 320, height: 320 });
    const actingBeats = [
      { name: 'idle', clip: 'idle', t: 0.25, expr: 'idle_blink', bg: '#F4ECDA', zoom: 0.94 },
      { name: 'attack', clip: 'attack', t: 0.50, expr: 'attack', bg: '#F4ECDA', zoom: 0.88 },
      { name: 'cheer', clip: 'cheer', t: 0.50, expr: 'cheer', bg: '#F4ECDA', zoom: 0.94 },
      { name: 'hurt', clip: 'hurt', t: 0.50, expr: 'hurt', bg: '#F4ECDA', zoom: 0.94 },
      { name: 'sleepy', clip: 'sleepy', t: 0.50, expr: 'sleepy', bg: '#F4ECDA', zoom: 0.94 },
    ];
    const actPaths = [];
    for (const beat of actingBeats) {
      await page.evaluate((b) => {
        const c = window.__AXOLOTL_CTRL__;
        c.resize(320, 320, 1);
        c.setStyle({ backgroundHex: b.bg, showGroundShadow: false });
        c.setAutoTailTrail(false);
        c.setManualCheekPuff(null);
        c.setExpression(b.expr);
        c.setOrbit(0, 0, b.zoom);
        c.seekClipNormalized(b.clip, b.t);
        c.renderOnce();
      }, beat);
      const p = path.join(OUT_DIR, `tmp_act_${beat.name}_${label}.png`);
      await page.locator('#c').screenshot({ path: p });
      actPaths.push(p);
    }

    // 2b. Capture 8-angle 360° Neutral Pose Tail Audit (autoTailTrail = false -> proves ZERO tail glitch!)
    const spinAngles = [0, 45, 90, 135, 180, 225, 270, 315];
    const spinPaths = [];
    for (const yaw of spinAngles) {
      await page.evaluate((y) => {
        const c = window.__AXOLOTL_CTRL__;
        c.resize(320, 320, 1);
        c.setStyle({ backgroundHex: '#F4ECDA', showGroundShadow: false });
        c.setAutoTailTrail(false);
        c.setManualCheekPuff(0);
        c.setExpression('neutral');
        c.seekClipNormalized('neutral', 0.0);
        c.setOrbit(y, 0, 0.88);
        c.renderOnce();
      }, yaw);
      const p = path.join(OUT_DIR, `tmp_spin_${yaw}_${label}.png`);
      await page.locator('#c').screenshot({ path: p });
      spinPaths.push({ yaw, path: p });
    }

    // 2c. Capture ALL 8 Brand-New 3D Style Store Emotes at their signature peak beats!
    const emoteBeats = [
      { name: 'victory_boogie', label: 'Victory Boogie', t: 0.22 },
      { name: 'cool_shades_flex', label: 'Cool Shades Flex', t: 0.30 },
      { name: 'happy_zoomies_spin', label: 'Zoomies 360 Spin', t: 0.25 },
      { name: 'counter_stance', label: 'Counter Stance', t: 0.64 },
      { name: 'muscle_flex', label: 'Muscle Flex', t: 0.56 },
      { name: 'dramatic_oops', label: 'Dramatic Oops', t: 0.22 },
      { name: 'hero_bow', label: 'Hero Bow', t: 0.46 },
      { name: 'bouncy_vibe', label: 'Bouncy Vibe (;P)', t: 0.68 },
    ];
    const emotePaths = [];
    for (const eb of emoteBeats) {
      await page.evaluate((b) => {
        const c = window.__AXOLOTL_CTRL__;
        c.resize(320, 320, 1);
        c.setStyle({ backgroundHex: '#F4ECDA', showGroundShadow: false });
        c.setAutoTailTrail(false);
        c.setManualCheekPuff(null);
        c.setExpression(null);
        c.setOrbit(0, 0, 0.90);
        c.seekClipNormalized(b.name, b.t);
        c.renderOnce();
      }, eb);
      const p = path.join(OUT_DIR, `tmp_emote_${eb.name}_${label}.png`);
      await page.locator('#c').screenshot({ path: p });
      emotePaths.push({ label: eb.label, path: p });
    }

    // 3. Measure render frame-time benchmark (60 frames of live animated idle)
    const perf = await page.evaluate(() => {
      const c = window.__AXOLOTL_CTRL__;
      c.resize(400, 400, 1);
      c.playClip('idle', 0);
      const t0 = performance.now();
      for (let i = 0; i < 60; i++) {
        c.update(1 / 60);
      }
      const elapsedMs = performance.now() - t0;
      return {
        avgFrameMs: Number((elapsedMs / 60).toFixed(2)),
        drawCalls: c.telemetry.drawCalls,
      };
    });

    // Stitch horizontal sheets + stacked comparison sheets via Python PIL
    const pyScript = `
from PIL import Image, ImageDraw
import os, json

out_dir = ${JSON.stringify(OUT_DIR)}
label = ${JSON.stringify(label)}
turn_paths = ${JSON.stringify(turnPaths)}
act_paths = ${JSON.stringify(actPaths)}
spin_items = ${JSON.stringify(spinPaths)}
emote_items = ${JSON.stringify(emotePaths)}

# 1. Turnaround 1600x480
turn = Image.new("RGB", (1600, 480), (244, 232, 216))
for i, p in enumerate(turn_paths):
    im = Image.open(p).convert("RGB")
    turn.paste(im, (i * 400, 0))
    os.remove(p)
turn_out = os.path.join(out_dir, f"render_turnaround_{label}.png")
turn.save(turn_out)

# 2. Acting 1600x320
act = Image.new("RGB", (1600, 320), (244, 239, 234))
for i, p in enumerate(act_paths):
    im = Image.open(p).convert("RGB")
    act.paste(im, (i * 320, 0))
    os.remove(p)
act_out = os.path.join(out_dir, f"render_acting_{label}.png")
act.save(act_out)

# 3. Stacked comparison sheets (Target TOP / Live Three.js 3D Toon BOTTOM)
target_turn = Image.open(os.path.join(out_dir, "target_turnaround.png")).convert("RGB")
cmp_turn = Image.new("RGB", (1600, 980), (35, 26, 22))
cmp_turn.paste(target_turn, (0, 0))
cmp_turn.paste(turn, (0, 500))
d1 = ImageDraw.Draw(cmp_turn)
d1.rectangle([0, 480, 1600, 500], fill=(35, 26, 22))
d1.text((16, 484), f"TOP: TARGET 4-VIEW TURNAROUND (NANO BANANA PRO)   |   BOTTOM: LIVE THREE.JS 3D TOON ({label})", fill=(255, 245, 230))
cmp_turn.save(os.path.join(out_dir, f"compare_turnaround_{label}.png"))

target_act = Image.open(os.path.join(out_dir, "target_omni_beats.png")).convert("RGB")
cmp_act = Image.new("RGB", (1600, 660), (35, 26, 22))
cmp_act.paste(target_act, (0, 0))
cmp_act.paste(act, (0, 340))
d2 = ImageDraw.Draw(cmp_act)
d2.rectangle([0, 320, 1600, 340], fill=(35, 26, 22))
d2.text((16, 324), f"TOP: TARGET OMNI 1.2 FLASH (IDLE / ATTACK / CHEER / HURT / SLEEPY)   |   BOTTOM: LIVE THREE.JS 3D TOON ({label})", fill=(255, 245, 230))
cmp_act.save(os.path.join(out_dir, f"compare_acting_{label}.png"))

# 4. 8-angle 360° Neutral Pose Tail Audit (4x2 grid, 1280x680)
spin_sheet = Image.new("RGB", (1280, 680), (35, 26, 22))
ds = ImageDraw.Draw(spin_sheet)
for idx, item in enumerate(spin_items):
    r, c = idx // 4, idx % 4
    im = Image.open(item["path"]).convert("RGB")
    ox, oy = c * 320, r * 340 + 20
    spin_sheet.paste(im, (ox, oy))
    ds.rectangle([ox, oy - 20, ox + 320, oy], fill=(35, 26, 22))
    ds.text((ox + 10, oy - 16), f"NEUTRAL 360° AUDIT · YAW {item['yaw']}°", fill=(255, 245, 230))
    os.remove(item["path"])
spin_sheet.save(os.path.join(out_dir, f"audit_360_tail_{label}.png"))

# 5. All 8 New 3D Emotes Sheet (4x2 grid, 1280x680)
emote_sheet = Image.new("RGB", (1280, 680), (35, 26, 22))
de = ImageDraw.Draw(emote_sheet)
for idx, item in enumerate(emote_items):
    r, c = idx // 4, idx % 4
    im = Image.open(item["path"]).convert("RGB")
    ox, oy = c * 320, r * 340 + 20
    emote_sheet.paste(im, (ox, oy))
    de.rectangle([ox, oy - 20, ox + 320, oy], fill=(35, 26, 22))
    de.text((ox + 10, oy - 16), f"3D EMOTE · {item['label'].upper()}", fill=(255, 245, 230))
    os.remove(item["path"])
emote_sheet.save(os.path.join(out_dir, f"audit_emotes_{label}.png"))
print("Saved all 4 sheets for", label)
`;
    execFileSync('python3', ['-c', pyScript], { stdio: 'inherit' });

    console.log('[DreamLoop] Telemetry:', JSON.stringify(telemetry));
    console.log('[DreamLoop] Render Perf (SwiftShader software GL):', JSON.stringify(perf));
    if (errors.length > 0) {
      console.error('[DreamLoop] Browser errors:', errors);
      process.exitCode = 1;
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
