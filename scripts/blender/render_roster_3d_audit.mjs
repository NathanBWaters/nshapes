#!/usr/bin/env node
/**
 * Multi-Species 3D Toon Visual Audit Sheet Renderer.
 *
 * Renders each requested fighter across 6 critical verification views in live Chromium WebGL:
 *   1. Front 0° (Neutral + species default eyes)
 *   2. 3/4 +30° (Neutral — checks cheek/beak/snout/ears/markings)
 *   3. Profile +90° (Neutral — checks tail, shell, wings, beak silhouette)
 *   4. Back 180° (Neutral — checks back markings, shell, wings, tail attachment)
 *   5. Cheer Peak (t=0.50, Front 0° — checks overhead arm sockets & joyful face)
 *   6. Cool Shades / Spin Oblique (+34° — checks grounded feet & shoulder solidity)
 *
 * Usage:
 *   node scripts/blender/render_roster_3d_audit.mjs --species orange_tabby,sly_fox,panda,emperor_penguin,corgi --out /path/to/sheet.png
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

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
  <canvas id="c" width="260" height="260"></canvas>
  <script type="module">
    import { AxolotlToonController } from '/src/three/axolotlToonRenderer.ts';
    import { getCharacter3DProfile } from '/src/three/character3DProfiles.ts';
    const canvas = document.getElementById('c');
    const ctrl = new AxolotlToonController(
      canvas,
      {
        backgroundHex: '#F4ECDA',
        outlinePx: 4.1,
        showOutlines: false,
        showGroundShadow: true,
        renderMode: 'studio',
      },
      'axolotl',
      { preserveDrawingBuffer: true }
    );
    ctrl.resize(260, 260, 1);
    window.__LOAD_CHAR__ = async (charId, glbUrl) => {
      const prof = getCharacter3DProfile(charId);
      const tel = await ctrl.loadGlb(glbUrl, charId);
      ctrl.setEyeStyle(prof.defaultEyeStyle);
      ctrl.setEmotion(null);
      ctrl.setExpression(null);
      return tel;
    };
    window.__CTRL__ = ctrl;
    window.__READY__ = true;
  </script>
</body>
</html>`);
        return;
      }
      if (urlPath === '/mock/cosmetics.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end('export const COSMETICS_BY_ID = {}; export const COSMETICS_BY_SLOT = {};');
        return;
      }
      if (urlPath === '/mock/character3DAssets.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end('export async function resolveCosmetic3DPackUrl() { return ""; } export async function fetchGlbArrayBuffer(u) { return (await fetch(u)).arrayBuffer(); }');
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
      const mime = ext === '.js' || ext === '.mjs' ? 'application/javascript' : ext === '.glb' ? 'model/gltf-binary' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(abs).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  const speciesList = getArg('species', getArg('--species', 'orange_tabby')).split(',').map((s) => s.trim()).filter(Boolean);
  const outFile = getArg('--out', path.join(os.tmpdir(), 'roster_3d_audit.png'));
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-audit-'));

  const { server, port } = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 260, height: 260 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__READY__ === true, { timeout: 20000 });

    const views = [
      { tag: 'FRONT 0°', clip: 'neutral', t: 0.0, yaw: 0, zoom: 0.88, expr: 'neutral' },
      { tag: '3/4 +30°', clip: 'neutral', t: 0.0, yaw: 30, zoom: 0.88, expr: 'neutral' },
      { tag: 'PROFILE +90°', clip: 'neutral', t: 0.0, yaw: 90, zoom: 0.82, expr: 'neutral' },
      { tag: 'BACK 180°', clip: 'neutral', t: 0.0, yaw: 180, zoom: 0.88, expr: 'neutral' },
      { tag: 'CHEER PEAK', clip: 'cheer', t: 0.50, yaw: 0, zoom: 0.86, expr: 'cheer' },
      { tag: 'SHADES +34°', clip: 'cool_shades_flex', t: 0.45, yaw: 34, zoom: 0.86, expr: 'cool_shades' },
    ];

    const rows = [];
    for (const sp of speciesList) {
      const slug = sp.replace(/_/g, '-');
      const tel = await page.evaluate(
        ({ id, url }) => window.__LOAD_CHAR__(id, url),
        { id: sp, url: `/assets/3d/${slug}-blender.glb` }
      );
      console.log(`[Audit] ${sp}: tris=${tel.triangles}, bones=${tel.bones}, clips=${tel.clips.length}, draws=${tel.drawCalls}`);
      const frames = [];
      for (let i = 0; i < views.length; i++) {
        const vw = views[i];
        await page.evaluate((v) => {
          const c = window.__CTRL__;
          c.setAutoTailTrail(false);
          c.setManualCheekPuff(null);
          c.setExpression(v.expr);
          c.setOrbit(v.yaw, 4, v.zoom);
          c.seekClipNormalized(v.clip, v.t);
          c.renderOnce();
        }, vw);
        const p = path.join(tmpDir, `${sp}_${i}.png`);
        await page.locator('#c').screenshot({ path: p });
        frames.push({ tag: vw.tag, path: p });
      }
      rows.push({ species: sp, tris: tel.triangles, frames });
    }

    const py = `
from PIL import Image, ImageDraw
import os, shutil

rows = ${JSON.stringify(rows)}
out_file = ${JSON.stringify(path.resolve(outFile))}
cw, ch, hdr = 260, 260, 24
cols = len(rows[0]["frames"])
canvas = Image.new("RGB", (cols * cw, len(rows) * (hdr + ch)), (32, 24, 22))
draw = ImageDraw.Draw(canvas)
y = 0
for r in rows:
    draw.rectangle([0, y, cols * cw, y + hdr], fill=(35, 26, 22))
    draw.text((10, y + 6), f"{r['species'].upper()} · {r['tris']} tris · 14 Omni Clips", fill=(255, 245, 228))
    y += hdr
    for i, fr in enumerate(r["frames"]):
        im = Image.open(fr["path"]).convert("RGB")
        ox, oy = i * cw, y
        canvas.paste(im, (ox, oy))
        draw.line([ox, oy + 220, ox + cw, oy + 220], fill=(185, 145, 115), width=1)
        draw.rectangle([ox + 4, oy + 4, ox + 96, oy + 20], fill=(24, 20, 28))
        draw.text((ox + 8, oy + 6), fr["tag"], fill=(255, 255, 255))
    y += ch
canvas.save(out_file)
shutil.rmtree(${JSON.stringify(tmpDir)}, ignore_errors=True)
print("Saved audit sheet:", out_file)
`;
    execFileSync('python3', ['-c', py], { stdio: 'inherit' });

    if (errors.length > 0) {
      console.error('[Audit] Browser errors:', errors);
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
