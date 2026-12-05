#!/usr/bin/env node
/**
 * Multi-Frame Motion & Rig Integrity Filmstrip Auditor (Front 0° + Oblique 3/4 +38°).
 *
 * Captures 8 evenly spaced frames across ALL animated clips (including 12 dense frames
 * across `happy_zoomies_spin`'s 360° airborne rotation!) with ground shadows enabled so
 * ANY lifted foot, detached shoulder, or spin hitch is immediately visible to the eye.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const outIdx = process.argv.indexOf('--out-dir');
const OUT_DIR =
  outIdx >= 0 && process.argv[outIdx + 1]
    ? path.resolve(process.argv[outIdx + 1])
    : path.join(os.tmpdir(), 'nshapes-axolotl-3d-filmstrips');

function parseLabel() {
  const idx = process.argv.indexOf('--label');
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : 'r21';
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
  <style>* { margin: 0; padding: 0; } body { background: #F4ECDA; overflow: hidden; } canvas { display: block; }</style>
  <script type="importmap">
  { "imports": { "three": "/node_modules/three/build/three.module.js", "three/examples/jsm/": "/node_modules/three/examples/jsm/" } }
  </script>
</head>
<body>
  <canvas id="c" width="240" height="240"></canvas>
  <script type="module">
    import { AxolotlToonController } from '/src/three/axolotlToonRenderer.ts';
    const canvas = document.getElementById('c');
    const ctrl = new AxolotlToonController(canvas, {
      backgroundHex: '#F4ECDA',
      outlinePx: 4.0,
      showOutlines: true,
      showGroundShadow: true,
    });
    ctrl.resize(240, 240, 1);
    await ctrl.loadGlb('/assets/3d/axolotl-blender.glb');
    window.__AXOLOTL_CTRL__ = ctrl;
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
        res.end('Not found');
        return;
      }
      if (abs.endsWith('.ts')) {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(transpileTs(abs));
        return;
      }
      const ext = path.extname(abs).toLowerCase();
      const mime = ext === '.js' || ext === '.mjs' ? 'application/javascript' : ext === '.glb' ? 'model/gltf-binary' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(abs).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function captureStrip(page, clip, tsList, yaw, label, tag) {
  const frames = [];
  for (let i = 0; i < tsList.length; i++) {
    const t = tsList[i];
    await page.evaluate(({ clipName, normT, y }) => {
      const c = window.__AXOLOTL_CTRL__;
      c.setStyle({ backgroundHex: '#F4ECDA', showGroundShadow: true });
      c.setAutoTailTrail(false);
      c.setManualCheekPuff(null);
      c.setExpression(null);
      c.setOrbit(y, 4, 0.86);
      c.seekClipNormalized(clipName, normT);
      c.renderOnce();
    }, { clipName: clip, normT: t, y: yaw });
    const p = path.join(OUT_DIR, `tmp_${tag}_${i}.png`);
    await page.locator('#c').screenshot({ path: p });
    frames.push({ t, path: p });
  }
  return frames;
}

async function main() {
  const label = parseLabel();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, port } = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 240, height: 240 }, deviceScaleFactor: 1 });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__AXOLOTL_READY__ === true, { timeout: 25000 });

    const ts8 = [0.00, 0.14, 0.28, 0.42, 0.56, 0.70, 0.84, 0.96];
    const tsSpin12 = [0.08, 0.16, 0.24, 0.30, 0.36, 0.42, 0.48, 0.54, 0.60, 0.68, 0.78, 0.92];

    // Group 1: Core 5 clips (Front 0° + 3/4 +38° on attack/cheer/hurt)
    const groups = [
      {
        outName: `filmstrip_core_${label}.png`,
        rows: [
          { title: 'IDLE · FRONT 0° (GROUNDED)', clip: 'idle', yaw: 0, ts: ts8 },
          { title: 'ATTACK · FRONT 0°', clip: 'attack', yaw: 0, ts: ts8 },
          { title: 'ATTACK · OBLIQUE +38° (SHOULDER CHECK)', clip: 'attack', yaw: 38, ts: ts8 },
          { title: 'CHEER · FRONT 0°', clip: 'cheer', yaw: 0, ts: ts8 },
          { title: 'HURT · FRONT 0° (GROUNDED)', clip: 'hurt', yaw: 0, ts: ts8 },
          { title: 'HURT · OBLIQUE +38° (SHOULDER CHECK)', clip: 'hurt', yaw: 38, ts: ts8 },
          { title: 'SLEEPY · FRONT 0° (GROUNDED)', clip: 'sleepy', yaw: 0, ts: ts8 },
        ],
      },
      {
        outName: `filmstrip_emotes_a_${label}.png`,
        rows: [
          { title: 'VICTORY BOOGIE · FRONT 0°', clip: 'victory_boogie', yaw: 0, ts: ts8 },
          { title: 'COOL SHADES FLEX · FRONT 0° (GROUNDED)', clip: 'cool_shades_flex', yaw: 0, ts: ts8 },
          { title: 'COOL SHADES FLEX · OBLIQUE +38°', clip: 'cool_shades_flex', yaw: 38, ts: ts8 },
          { title: 'COUNTER STANCE · FRONT 0° (GROUNDED)', clip: 'counter_stance', yaw: 0, ts: ts8 },
          { title: 'COUNTER STANCE · OBLIQUE +38°', clip: 'counter_stance', yaw: 38, ts: ts8 },
          { title: 'MUSCLE FLEX · FRONT 0° (GROUNDED)', clip: 'muscle_flex', yaw: 0, ts: ts8 },
        ],
      },
      {
        outName: `filmstrip_emotes_b_${label}.png`,
        rows: [
          { title: 'DRAMATIC OOPS · FRONT 0°', clip: 'dramatic_oops', yaw: 0, ts: ts8 },
          { title: 'DRAMATIC OOPS · OBLIQUE +38°', clip: 'dramatic_oops', yaw: 38, ts: ts8 },
          { title: 'HERO BOW · FRONT 0° (GROUNDED)', clip: 'hero_bow', yaw: 0, ts: ts8 },
          { title: 'HERO BOW · OBLIQUE +38°', clip: 'hero_bow', yaw: 38, ts: ts8 },
          { title: 'BOUNCY VIBE · FRONT 0° (GROUNDED)', clip: 'bouncy_vibe', yaw: 0, ts: ts8 },
          { title: 'BOUNCY VIBE · OBLIQUE +38°', clip: 'bouncy_vibe', yaw: 38, ts: ts8 },
        ],
      },
      {
        outName: `filmstrip_zoomies_spin_${label}.png`,
        rows: [
          { title: 'HAPPY ZOOMIES SPIN · 12 DENSE FRAMES · FRONT 0°', clip: 'happy_zoomies_spin', yaw: 0, ts: tsSpin12 },
          { title: 'HAPPY ZOOMIES SPIN · 12 DENSE FRAMES · OBLIQUE +38°', clip: 'happy_zoomies_spin', yaw: 38, ts: tsSpin12 },
        ],
      },
    ];

    const manifest = [];
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      const builtRows = [];
      for (let ri = 0; ri < g.rows.length; ri++) {
        const r = g.rows[ri];
        const frames = await captureStrip(page, r.clip, r.ts, r.yaw, label, `g${gi}_r${ri}`);
        builtRows.push({ title: r.title, frames });
      }
      manifest.push({ outPath: path.join(OUT_DIR, g.outName), rows: builtRows });
    }

    const py = `
from PIL import Image, ImageDraw
import os, json

manifest = ${JSON.stringify(manifest)}
for sheet_spec in manifest:
    rows = sheet_spec["rows"]
    max_cols = max(len(r["frames"]) for r in rows)
    cell_w, cell_h = 240, 240
    hdr_h = 24
    # If 12 cols, split into 2 sub-rows of 6 for crisp readability!
    if max_cols == 12:
        W = 6 * cell_w
        H = len(rows) * (hdr_h + 2 * cell_h)
        canvas = Image.new("RGB", (W, H), (30, 24, 22))
        draw = ImageDraw.Draw(canvas)
        y = 0
        for r in rows:
            draw.rectangle([0, y, W, y + hdr_h], fill=(35, 26, 22))
            draw.text((10, y + 6), r["title"], fill=(255, 245, 228))
            y += hdr_h
            for idx, fr in enumerate(r["frames"]):
                sr, sc = divmod(idx, 6)
                im = Image.open(fr["path"]).convert("RGB")
                ox, oy = sc * cell_w, y + sr * cell_h
                canvas.paste(im, (ox, oy))
                # Draw subtle floor reference baseline + frame timestamp badge
                draw.line([ox, oy + 204, ox + cell_w, oy + 204], fill=(180, 140, 110), width=1)
                draw.rectangle([ox + 4, oy + 4, ox + 66, oy + 20], fill=(24, 20, 28))
                draw.text((ox + 8, oy + 6), f"t={fr['t']:.2f}", fill=(255, 255, 255))
                os.remove(fr["path"])
            y += 2 * cell_h
    else:
        W = max_cols * cell_w
        H = len(rows) * (hdr_h + cell_h)
        canvas = Image.new("RGB", (W, H), (30, 24, 22))
        draw = ImageDraw.Draw(canvas)
        y = 0
        for r in rows:
            draw.rectangle([0, y, W, y + hdr_h], fill=(35, 26, 22))
            draw.text((10, y + 6), r["title"], fill=(255, 245, 228))
            y += hdr_h
            for idx, fr in enumerate(r["frames"]):
                im = Image.open(fr["path"]).convert("RGB")
                ox, oy = idx * cell_w, y
                canvas.paste(im, (ox, oy))
                draw.line([ox, oy + 204, ox + cell_w, oy + 204], fill=(180, 140, 110), width=1)
                draw.rectangle([ox + 4, oy + 4, ox + 66, oy + 20], fill=(24, 20, 28))
                draw.text((ox + 8, oy + 6), f"t={fr['t']:.2f}", fill=(255, 255, 255))
                os.remove(fr["path"])
            y += cell_h
    canvas.save(sheet_spec["outPath"])
    print("Saved filmstrip:", sheet_spec["outPath"])
`;
    execFileSync('python3', ['-c', py], { stdio: 'inherit' });
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
