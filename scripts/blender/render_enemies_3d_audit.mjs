#!/usr/bin/env node
/**
 * Multi-Enemy 3D 2D-Cel Visual Audit Sheet Renderer.
 *
 * Renders each requested enemy through the REAL `EnemyToonController` in headless Chromium WebGL
 * across 5 critical verification views and stitches a crisp labeled audit sheet:
 *   1. FRONT 0°     (neutral, t=0.0, yaw=0°  — silhouette, eyes, colors, grounding)
 *   2. 3/4 +30°     (neutral, t=0.0, yaw=30° — depth, snout/beak/horns/shield, cel shadow band)
 *   3. PROFILE +90° (neutral, t=0.0, yaw=90° — tail, wings, shell, posture, attachment)
 *   4. BACK 180°    (neutral, t=0.0, yaw=180°— back silhouette, wings/tails/headband/cloak)
 *   5. ATTACK PEAK  (attack,  t=0.55, yaw=18°— combat lunge peak, zero limb detachment!)
 *
 * Usage:
 *   node scripts/blender/render_enemies_3d_audit.mjs --enemies "Training Dummy,Sparring Foe" --out /path/to/sheet.png
 *   node scripts/blender/render_enemies_3d_audit.mjs --family rodents --out /path/to/rodents.png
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
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.React,
    },
    fileName: absPath,
  });
  return out.outputText
    .replace(/from\s+['"]\.\/enemy3DProfiles['"]/g, "from './enemy3DProfiles.ts'")
    .replace(/from\s+['"]\.\/webglResilience['"]/g, "from './webglResilience.ts'")
    .replace(/from\s+['"]\.\/enemyToonRenderer['"]/g, "from './enemyToonRenderer.ts'");
}

function startStaticServer(cellSize) {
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
  <canvas id="c" width="${cellSize}" height="${cellSize}"></canvas>
  <script type="module">
    import { EnemyToonController } from '/src/three/enemyToonRenderer.ts';
    import {
      ENEMY_3D_PROFILES,
      getEnemy3DProfile,
      getEnemy3DProfilesByFamily,
    } from '/src/three/enemy3DProfiles.ts';

    const canvas = document.getElementById('c');
    const ctrl = new EnemyToonController(
      canvas,
      {
        backgroundHex: '#F4ECDA',
        outlinePx: 6.2,
        showOutlines: true,
        showGroundShadow: true,
      },
      'Training Dummy',
      { preserveDrawingBuffer: true }
    );
    ctrl.resize(${cellSize}, ${cellSize}, 1);

    function resolveProfile(nameOrSlug) {
      if (ENEMY_3D_PROFILES[nameOrSlug]) return ENEMY_3D_PROFILES[nameOrSlug];
      const bySlug = Object.values(ENEMY_3D_PROFILES).find((p) => p.glbSlug === nameOrSlug);
      if (bySlug) return bySlug;
      const lower = nameOrSlug.toLowerCase();
      const byLower = Object.values(ENEMY_3D_PROFILES).find(
        (p) => p.enemyName.toLowerCase() === lower || p.glbSlug.toLowerCase() === lower
      );
      return byLower || getEnemy3DProfile(nameOrSlug);
    }

    window.__LIST_FAMILY__ = (fam) =>
      getEnemy3DProfilesByFamily(fam).map((p) => p.enemyName);

    window.__LOAD_ENEMY__ = async (nameOrSlug) => {
      const prof = resolveProfile(nameOrSlug);
      const glbUrl = '/assets/3d/enemies/' + prof.glbSlug + '.glb';
      const tel = await ctrl.loadGlb(glbUrl, prof);
      return {
        enemyName: prof.enemyName,
        glbSlug: prof.glbSlug,
        bodyPlan: prof.bodyPlan,
        hover: prof.hover,
        hasOverride: Boolean(prof.paletteOverrides && Object.keys(prof.paletteOverrides).length > 0),
        tel,
      };
    };

    window.__CTRL__ = ctrl;
    window.__READY__ = true;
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
          ? 'application/javascript'
          : ext === '.glb'
            ? 'model/gltf-binary'
            : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(abs).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  const enemiesArg = getArg('--enemies', '');
  const familyArg = getArg('--family', '');
  const outFile = getArg('--out', path.join(os.tmpdir(), 'enemies_3d_audit.png'));
  const cellSize = Math.max(160, Math.min(512, parseInt(getArg('--size', '260'), 10) || 260));

  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-enemy-audit-'));

  const { server, port } = await startStaticServer(cellSize);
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
    const page = await browser.newPage({
      viewport: { width: cellSize, height: cellSize },
      deviceScaleFactor: 1,
    });
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__READY__ === true, { timeout: 20000 });

    let enemyList = [];
    if (enemiesArg.trim()) {
      enemyList = enemiesArg
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (familyArg.trim()) {
      enemyList = await page.evaluate((fam) => window.__LIST_FAMILY__(fam), familyArg.trim());
    } else {
      enemyList = ['Training Dummy'];
    }

    if (enemyList.length === 0) {
      throw new Error('No enemies resolved for audit sheet.');
    }

    const views = [
      { tag: 'FRONT 0°', clip: 'neutral', t: 0.0, yaw: 0, pitch: 4, zoom: 0.90 },
      { tag: '3/4 +30°', clip: 'neutral', t: 0.0, yaw: 30, pitch: 4, zoom: 0.90 },
      { tag: 'PROFILE +90°', clip: 'neutral', t: 0.0, yaw: 90, pitch: 4, zoom: 0.84 },
      { tag: 'BACK 180°', clip: 'neutral', t: 0.0, yaw: 180, pitch: 4, zoom: 0.90 },
      { tag: 'ATTACK PEAK', clip: 'attack', t: 0.55, yaw: 18, pitch: 4, zoom: 0.86 },
    ];

    const rows = [];
    for (let rIdx = 0; rIdx < enemyList.length; rIdx++) {
      const targetName = enemyList[rIdx];
      const info = await page.evaluate((name) => window.__LOAD_ENEMY__(name), targetName);
      const { enemyName, glbSlug, bodyPlan, hover, hasOverride, tel } = info;
      console.log(
        `[EnemyAudit] ${enemyName} (${glbSlug}.glb): tris=${tel.triangles}, bones=${tel.bones}, clips=${tel.clips.length} [${tel.clips.join(',')}], draws=${tel.drawCalls}${hasOverride ? ' [OVERRIDE]' : ''}`
      );

      const frames = [];
      for (let i = 0; i < views.length; i++) {
        const vw = views[i];
        await page.evaluate((v) => {
          const c = window.__CTRL__;
          c.setOrbit(v.yaw, v.pitch, v.zoom);
          c.seekClipNormalized(v.clip, v.t);
          c.renderOnce();
        }, vw);
        const framePath = path.join(tmpDir, `e${rIdx}_${i}.png`);
        await page.locator('#c').screenshot({ path: framePath });
        frames.push({ tag: vw.tag, path: framePath });
      }

      rows.push({
        enemyName,
        glbSlug,
        bodyPlan,
        hover,
        hasOverride,
        tris: tel.triangles,
        bones: tel.bones,
        clipsCount: tel.clips.length,
        frames,
      });
    }

    const py = `
from PIL import Image, ImageDraw
import json, shutil

rows = json.loads(${JSON.stringify(JSON.stringify(rows))})
out_file = ${JSON.stringify(path.resolve(outFile))}
cw, ch, hdr = ${cellSize}, ${cellSize}, 26
cols = len(rows[0]["frames"])
canvas = Image.new("RGB", (cols * cw, len(rows) * (hdr + ch)), (32, 24, 22))
draw = ImageDraw.Draw(canvas)
y = 0
for r in rows:
    draw.rectangle([0, y, cols * cw, y + hdr], fill=(35, 26, 22))
    ov = " · PALETTE OVERRIDE" if r["hasOverride"] else ""
    hv = " · HOVER" if r["hover"] else ""
    title = f"{r['enemyName'].upper()} ({r['glbSlug']}.glb) · {r['tris']} tris · {r['bones']} bones · {r['clipsCount']} clips · {r['bodyPlan']}{hv}{ov}"
    draw.text((10, y + 7), title, fill=(255, 245, 228))
    y += hdr
    for i, fr in enumerate(r["frames"]):
        im = Image.open(fr["path"]).convert("RGB")
        ox, oy = i * cw, y
        canvas.paste(im, (ox, oy))
        if not r["hover"]:
            ground_y = oy + int(ch * 0.855)
            draw.line([ox, ground_y, ox + cw, ground_y], fill=(185, 145, 115), width=1)
        badge_w = max(84, len(fr["tag"]) * 7 + 16)
        draw.rectangle([ox + 4, oy + 4, ox + 4 + badge_w, oy + 21], fill=(28, 22, 20))
        draw.text((ox + 9, oy + 7), fr["tag"], fill=(255, 250, 242))
    y += ch
canvas.save(out_file)
shutil.rmtree(${JSON.stringify(tmpDir)}, ignore_errors=True)
print("Saved enemy audit sheet:", out_file)
`;
    execFileSync('python3', ['-c', py], { stdio: 'inherit' });

    if (errors.length > 0) {
      console.error('[EnemyAudit] Browser errors:', errors);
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
