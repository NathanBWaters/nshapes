#!/usr/bin/env node
/**
 * Die-Cut Paper Standee Chroma-Key Cutout, Baseline Normalizer & WebP Optimizer
 * (`scripts/art/cutout_standee.mjs`)
 *
 * Converts raw Nano Banana 3 (`gemini-nano-banana-3`) solid-chroma-background PNG/JPEG
 * renders into razor-clean transparent WebP paper standees:
 *  1. Auto-detects background chroma key from corners (`#00FF00` green or `#FF00FF` magenta).
 *  2. Edge flood-fill + strict interior chroma-hole removal (100% protects interior art!).
 *  3. Exact optical color unmixing + outer-ring bounce-light despill so the crisp white
 *     die-cut paper border has ZERO green/magenta halo.
 *  4. Micro-speck pruning (preserves legitimate floating comic stars/shapes).
 *  5. Tight trim + shared-scale foot-baseline normalization across `idle`, `hit_light`,
 *     `hit_medium`, `hit_heavy`, `defeated` (512×512) and tight centering for `closeup` (320×320).
 *  6. Premultiplied-alpha Lanczos downsampling + `cwebp` encoding tuned to ~20–45 KB.
 *
 * CLI usage:
 *   node scripts/art/cutout_standee.mjs --in raw.png --out idle.webp --mode full [--metrics-out m.json] [--ref-metrics m.json]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const __filename = fileURLToPath(import.meta.url);

const CWEBP = fs.existsSync('/opt/homebrew/bin/cwebp')
  ? '/opt/homebrew/bin/cwebp'
  : 'cwebp';

const DEFAULT_FULL_SIZE = 512;
const DEFAULT_CLOSEUP_SIZE = 320;
const FULL_BASELINE_Y = 490; // 22px bottom margin on 512px canvas
const FULL_MARGIN_X = 20;
const FULL_MARGIN_TOP = 20;
const CLOSEUP_MARGIN = 10;

function clampByte(v) {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function median(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Ensure input file is readable as RGBA PNG buffer (converts JPEG/WebP via PIL if needed). */
function loadPngBuffer(inputPath) {
  const buf = fs.readFileSync(inputPath);
  const isPng =
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  if (isPng) {
    return PNG.sync.read(buf);
  }
  const tmpPng = path.join(
    os.tmpdir(),
    `nshapes-decode-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.png`
  );
  try {
    execFileSync(
      'python3',
      [
        '-c',
        'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], "PNG")',
        inputPath,
        tmpPng,
      ],
      { stdio: 'pipe' }
    );
    return PNG.sync.read(fs.readFileSync(tmpPng));
  } finally {
    fs.rmSync(tmpPng, { force: true });
  }
}

/** Detect background chroma color from 4 corner patches (16×16 each). */
function detectBackgroundKey(data, width, height) {
  const patch = Math.min(16, Math.floor(Math.min(width, height) / 8));
  const corners = [
    [0, 0],
    [width - patch, 0],
    [0, height - patch],
    [width - patch, height - patch],
  ];
  const rs = [];
  const gs = [];
  const bs = [];
  for (const [sx, sy] of corners) {
    for (let y = sy; y < sy + patch; y++) {
      for (let x = sx; x < sx + patch; x++) {
        const idx = (y * width + x) * 4;
        rs.push(data[idx]);
        gs.push(data[idx + 1]);
        bs.push(data[idx + 2]);
      }
    }
  }
  const kr = median(rs);
  const kg = median(gs);
  const kb = median(bs);

  const greenExcess = kg - Math.max(kr, kb);
  const magentaExcess = Math.min(kr, kb) - kg;

  let mode = 'flat';
  let keyExcess = 0;
  if (greenExcess >= 60 && greenExcess >= magentaExcess) {
    mode = 'green';
    keyExcess = greenExcess;
  } else if (magentaExcess >= 60) {
    mode = 'magenta';
    keyExcess = magentaExcess;
  }

  return { kr, kg, kb, mode, keyExcess };
}

function chromaExcess(r, g, b, mode) {
  if (mode === 'green') return g - Math.max(r, b);
  if (mode === 'magenta') return Math.min(r, b) - g;
  return 0;
}

function colorDist(r, g, b, kr, kg, kb) {
  const dr = r - kr;
  const dg = g - kg;
  const db = b - kb;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Remove chroma background while keeping the white die-cut paper sticker border
 * 100% intact and completely free of green/magenta color halo.
 */
function keyOutStandee(png) {
  const { width, height, data } = png;
  const n = width * height;
  const key = detectBackgroundKey(data, width, height);
  const { kr, kg, kb, mode, keyExcess } = key;

  // 1. Mark definitely-background pixels connected to image borders (4-neighbor BFS)
  const bgMask = new Uint8Array(n); // 1 = transparent background
  const queue = new Int32Array(n);
  let qHead = 0;
  let qTail = 0;

  const isHardBg = (idx) => {
    const o = idx * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const a = data[o + 3];
    if (a < 16) return true;
    const d = colorDist(r, g, b, kr, kg, kb);
    if (mode === 'flat') return d <= 42;
    const ex = chromaExcess(r, g, b, mode);
    // Hard bg: strong chroma excess matching key OR close Euclidean color to corner key
    return ex >= Math.max(95, keyExcess * 0.56) || (d <= 78 && ex >= keyExcess * 0.38);
  };

  const trySeed = (x, y) => {
    const idx = y * width + x;
    if (bgMask[idx] === 0 && isHardBg(idx)) {
      bgMask[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) {
      const nb = idx - 1;
      if (bgMask[nb] === 0 && isHardBg(nb)) {
        bgMask[nb] = 1;
        queue[qTail++] = nb;
      }
    }
    if (x + 1 < width) {
      const nb = idx + 1;
      if (bgMask[nb] === 0 && isHardBg(nb)) {
        bgMask[nb] = 1;
        queue[qTail++] = nb;
      }
    }
    if (y > 0) {
      const nb = idx - width;
      if (bgMask[nb] === 0 && isHardBg(nb)) {
        bgMask[nb] = 1;
        queue[qTail++] = nb;
      }
    }
    if (y + 1 < height) {
      const nb = idx + width;
      if (bgMask[nb] === 0 && isHardBg(nb)) {
        bgMask[nb] = 1;
        queue[qTail++] = nb;
      }
    }
  }

  // 2. Detect enclosed interior pure-chroma holes (e.g. gap between arms/body or saucer struts)
  // Strict threshold so pastel mint skin / pink brains are NEVER touched!
  if (mode !== 'flat') {
    const visitedHole = new Uint8Array(n);
    const compBuf = new Int32Array(n);
    const isStrictChromaHole = (idx) => {
      if (bgMask[idx]) return false;
      const o = idx * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const ex = chromaExcess(r, g, b, mode);
      const d = colorDist(r, g, b, kr, kg, kb);
      return ex >= Math.max(145, keyExcess * 0.72) && d <= 86;
    };

    for (let i = 0; i < n; i++) {
      if (visitedHole[i] || !isStrictChromaHole(i)) continue;
      let cHead = 0;
      let cTail = 0;
      visitedHole[i] = 1;
      compBuf[cTail++] = i;
      while (cHead < cTail) {
        const cur = compBuf[cHead++];
        const x = cur % width;
        const y = (cur - x) / width;
        const neighbors = [];
        if (x > 0) neighbors.push(cur - 1);
        if (x + 1 < width) neighbors.push(cur + 1);
        if (y > 0) neighbors.push(cur - width);
        if (y + 1 < height) neighbors.push(cur + width);
        for (const nb of neighbors) {
          if (!visitedHole[nb] && isStrictChromaHole(nb)) {
            visitedHole[nb] = 1;
            compBuf[cTail++] = nb;
          }
        }
      }
      if (cTail >= 24) {
        for (let k = 0; k < cTail; k++) {
          bgMask[compBuf[k]] = 1;
        }
      }
    }
  }

  // 3. Build 5-pixel inward distance ring around background boundary
  const MAX_RING = 5;
  const ringDist = new Uint8Array(n); // 0 = bg, 1..MAX_RING = edge fringe, 255 = deep interior
  ringDist.fill(255);
  qHead = 0;
  qTail = 0;
  for (let i = 0; i < n; i++) {
    if (bgMask[i]) {
      ringDist[i] = 0;
      queue[qTail++] = i;
    }
  }
  while (qHead < qTail) {
    const idx = queue[qHead++];
    const d = ringDist[idx];
    if (d >= MAX_RING) continue;
    const nextD = d + 1;
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0 && ringDist[idx - 1] > nextD) {
      ringDist[idx - 1] = nextD;
      queue[qTail++] = idx - 1;
    }
    if (x + 1 < width && ringDist[idx + 1] > nextD) {
      ringDist[idx + 1] = nextD;
      queue[qTail++] = idx + 1;
    }
    if (y > 0 && ringDist[idx - width] > nextD) {
      ringDist[idx - width] = nextD;
      queue[qTail++] = idx - width;
    }
    if (y + 1 < height && ringDist[idx + width] > nextD) {
      ringDist[idx + width] = nextD;
      queue[qTail++] = idx + width;
    }
  }

  // 4. Write alpha + optical unmixing + outer-ring bounce-light despill
  const out = Buffer.from(data);
  const softTop = Math.max(95, keyExcess * 0.56);
  const softFloor = 10;

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (bgMask[i]) {
      out[o] = 0;
      out[o + 1] = 0;
      out[o + 2] = 0;
      out[o + 3] = 0;
      continue;
    }

    const rd = ringDist[i];
    if (rd > MAX_RING) continue; // Interior artwork untouched!

    let r = out[o];
    let g = out[o + 1];
    let b = out[o + 2];

    if (mode === 'flat') {
      const dist = colorDist(r, g, b, kr, kg, kb);
      if (rd <= 2 && dist < 68) {
        const a = clampByte(((dist - 36) / 32) * 255);
        if (a <= 4) {
          out[o] = 0;
          out[o + 1] = 0;
          out[o + 2] = 0;
          out[o + 3] = 0;
        } else {
          out[o + 3] = a;
        }
      }
      continue;
    }

    const ex = chromaExcess(r, g, b, mode);
    if (rd <= 3 && ex > softFloor) {
      // Smooth linear alpha ramp from optical chroma excess
      const bgFrac = Math.max(0, Math.min(1, (ex - softFloor) / Math.max(1, softTop - softFloor)));
      const alphaF = 1 - bgFrac;
      const alphaByte = clampByte(alphaF * 255);

      if (alphaByte <= 6) {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
        out[o + 3] = 0;
        continue;
      }

      // Exact optical unmixing: F = (P - (1 - a) * K) / a
      const invA = Math.max(alphaF, 0.14);
      let fr = clampByte((r - (1 - alphaF) * kr) / invA);
      let fg = clampByte((g - (1 - alphaF) * kg) / invA);
      let fb = clampByte((b - (1 - alphaF) * kb) / invA);

      // Final despill on anti-aliased white-paper edge
      if (mode === 'green') {
        const cap = Math.round((fr + fb) * 0.5) + 2;
        if (fg > cap) fg = cap;
        // Pull very bright near-white fringe pixels to crisp neutral warm paper white
        if (fr > 190 && fb > 185) {
          fg = Math.min(fg, Math.max(fr, fb));
        }
      } else if (mode === 'magenta') {
        const cap = fg + 3;
        if (fr > cap && fb > cap) {
          fr = Math.min(fr, cap);
          fb = Math.min(fb, cap);
        }
      }

      out[o] = fr;
      out[o + 1] = fg;
      out[o + 2] = fb;
      out[o + 3] = alphaByte;
    } else if (ex > 3) {
      // Fully opaque outer white paper border (rings 1..5): suppress subtle chroma bounce light
      if (mode === 'green' && Math.min(r, b) > 135) {
        const neutral = Math.round((r + b) * 0.5) + 1;
        if (g > neutral) out[o + 1] = neutral;
      } else if (mode === 'magenta' && g > 135) {
        const neutral = g + 2;
        if (r > neutral && b > neutral) {
          out[o] = neutral;
          out[o + 2] = neutral;
        }
      }
    }
  }

  // 5. Remove tiny isolated dust specks (< 36 opaque pixels), keeping main creature + floating comic props
  const vis = new Uint8Array(n);
  const comp = new Int32Array(n);
  const components = [];
  for (let i = 0; i < n; i++) {
    if (vis[i] || out[i * 4 + 3] <= 20) continue;
    let cHead = 0;
    let cTail = 0;
    let opaqueCount = 0;
    vis[i] = 1;
    comp[cTail++] = i;
    while (cHead < cTail) {
      const cur = comp[cHead++];
      if (out[cur * 4 + 3] >= 128) opaqueCount++;
      const x = cur % width;
      const y = (cur - x) / width;
      if (x > 0 && !vis[cur - 1] && out[(cur - 1) * 4 + 3] > 20) {
        vis[cur - 1] = 1;
        comp[cTail++] = cur - 1;
      }
      if (x + 1 < width && !vis[cur + 1] && out[(cur + 1) * 4 + 3] > 20) {
        vis[cur + 1] = 1;
        comp[cTail++] = cur + 1;
      }
      if (y > 0 && !vis[cur - width] && out[(cur - width) * 4 + 3] > 20) {
        vis[cur - width] = 1;
        comp[cTail++] = cur - width;
      }
      if (y + 1 < height && !vis[cur + width] && out[(cur + width) * 4 + 3] > 20) {
        vis[cur + width] = 1;
        comp[cTail++] = cur + width;
      }
    }
    components.push({ pixels: Array.from(comp.subarray(0, cTail)), opaqueCount });
  }

  if (components.length > 1) {
    components.sort((a, b) => b.opaqueCount - a.opaqueCount);
    for (let k = 1; k < components.length; k++) {
      if (components[k].opaqueCount < 36) {
        for (const p of components[k].pixels) {
          const o = p * 4;
          out[o] = 0;
          out[o + 1] = 0;
          out[o + 2] = 0;
          out[o + 3] = 0;
        }
      }
    }
  }

  // Zero RGB on any remaining very-low-alpha pixels to keep WebP clean
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (out[o + 3] <= 6) {
      out[o] = 0;
      out[o + 1] = 0;
      out[o + 2] = 0;
      out[o + 3] = 0;
    }
  }

  // 6. Compute tight bounding box + quality telemetry
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let opaquePixels = 0;
  let edgePixels = 0;
  let haloPixels = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const o = idx * 4;
      const a = out[o + 3];
      if (a >= 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (a >= 128) opaquePixels++;
      if (a > 24 && ringDist[idx] >= 1 && ringDist[idx] <= 3 && mode !== 'flat') {
        edgePixels++;
        const ex = chromaExcess(out[o], out[o + 1], out[o + 2], mode);
        if (ex > 20) haloPixels++;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error('Cutout produced an empty transparent image — check chroma background.');
  }

  const outPng = new PNG({ width, height });
  out.copy(outPng.data);

  return {
    png: outPng,
    key,
    bbox: { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 },
    stats: {
      rawWidth: width,
      rawHeight: height,
      opaquePixels,
      edgePixels,
      haloPixels,
      haloPct: edgePixels > 0 ? Number(((haloPixels / edgePixels) * 100).toFixed(3)) : 0,
      touchesRawEdge: minX <= 1 || minY <= 1 || maxX >= width - 2 || maxY >= height - 2,
    },
  };
}

/**
 * Resize tightly-trimmed RGBA PNG onto normalized square canvas using premultiplied-alpha
 * Lanczos resampling (via Python PIL, zero dark edge fringes!) and encode to WebP via `cwebp`.
 */
function normalizeAndEncodeWebp({
  cutoutPng,
  bbox,
  outWebpPath,
  outPngPath = null,
  mode = 'full', // 'full' | 'closeup'
  canvasSize,
  refMetrics = null,
  maxBytes = 48 * 1024,
}) {
  const size = canvasSize ?? (mode === 'closeup' ? DEFAULT_CLOSEUP_SIZE : DEFAULT_FULL_SIZE);
  const trimW = bbox.w;
  const trimH = bbox.h;

  let scale;
  let pasteX;
  let pasteY;

  if (mode === 'closeup') {
    const avail = size - CLOSEUP_MARGIN * 2;
    scale = Math.min(avail / trimW, avail / trimH);
    const dstW = Math.max(1, Math.round(trimW * scale));
    const dstH = Math.max(1, Math.round(trimH * scale));
    pasteX = Math.round((size - dstW) / 2);
    pasteY = Math.round((size - dstH) / 2);
  } else {
    const scaleFactor = size / DEFAULT_FULL_SIZE;
    const marginX = Math.round(FULL_MARGIN_X * scaleFactor);
    const marginTop = Math.round(FULL_MARGIN_TOP * scaleFactor);
    const baselineY = Math.round(FULL_BASELINE_Y * scaleFactor);
    const maxW = size - marginX * 2;
    const maxH = baselineY - marginTop;

    const fitScale = Math.min(maxW / trimW, maxH / trimH);
    if (refMetrics && typeof refMetrics.scale === 'number' && refMetrics.scale > 0) {
      // Lock scale to `idle` so swapping mid-fight never jumps size; only shrink if wider/taller pose would clip
      const hardMaxW = size - Math.round(12 * scaleFactor) * 2;
      const hardMaxH = baselineY - Math.round(12 * scaleFactor);
      const safeFit = Math.min(hardMaxW / trimW, hardMaxH / trimH);
      scale = Math.min(refMetrics.scale, safeFit);
    } else {
      scale = fitScale;
    }

    const dstW = Math.max(1, Math.round(trimW * scale));
    const dstH = Math.max(1, Math.round(trimH * scale));
    pasteX = Math.round((size - dstW) / 2);
    pasteY = baselineY - dstH;
  }

  const dstW = Math.max(1, Math.round(trimW * scale));
  const dstH = Math.max(1, Math.round(trimH * scale));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-standee-'));
  const tmpCutoutPng = path.join(tmpDir, 'cutout.png');
  const tmpNormPng = path.join(tmpDir, 'norm.png');

  try {
    fs.writeFileSync(tmpCutoutPng, PNG.sync.write(cutoutPng));

    const pyResize = `
import json, sys
from PIL import Image

cfg = json.loads(sys.argv[1])
im = Image.open(cfg["src"]).convert("RGBA")
crop = im.crop((cfg["minX"], cfg["minY"], cfg["maxX"] + 1, cfg["maxY"] + 1))

# Premultiply RGB by alpha before Lanczos resampling to eliminate halo/dark fringes
w, h = crop.size
px = crop.load()
premul = Image.new("RGBA", (w, h))
ppx = premul.load()
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        if a == 0:
            ppx[x, y] = (0, 0, 0, 0)
        elif a == 255:
            ppx[x, y] = (r, g, b, 255)
        else:
            f = a / 255.0
            ppx[x, y] = (int(round(r * f)), int(round(g * f)), int(round(b * f)), a)

resized = premul.resize((cfg["dstW"], cfg["dstH"]), Image.LANCZOS)
rw, rh = resized.size
rpx = resized.load()
unpremul = Image.new("RGBA", (rw, rh))
upx = unpremul.load()
for y in range(rh):
    for x in range(rw):
        r, g, b, a = rpx[x, y]
        if a <= 3:
            upx[x, y] = (0, 0, 0, 0)
        elif a == 255:
            upx[x, y] = (r, g, b, 255)
        else:
            inv = 255.0 / a
            upx[x, y] = (
                min(255, int(round(r * inv))),
                min(255, int(round(g * inv))),
                min(255, int(round(b * inv))),
                a,
            )

canvas = Image.new("RGBA", (cfg["size"], cfg["size"]), (0, 0, 0, 0))
canvas.paste(unpremul, (cfg["pasteX"], cfg["pasteY"]))
canvas.save(cfg["dst"], "PNG")
`;

    execFileSync(
      'python3',
      [
        '-c',
        pyResize,
        JSON.stringify({
          src: tmpCutoutPng,
          dst: tmpNormPng,
          minX: bbox.minX,
          minY: bbox.minY,
          maxX: bbox.maxX,
          maxY: bbox.maxY,
          dstW,
          dstH,
          pasteX,
          pasteY,
          size,
        }),
      ],
      { stdio: 'pipe' }
    );

    if (outPngPath) {
      fs.mkdirSync(path.dirname(outPngPath), { recursive: true });
      fs.copyFileSync(tmpNormPng, outPngPath);
    }

    fs.mkdirSync(path.dirname(outWebpPath), { recursive: true });

    // Encode crisp WebP; step down quality gently if file exceeds target byte budget
    const qualitySteps = [88, 82, 76, 70];
    let finalQuality = qualitySteps[0];
    let finalBytes = 0;

    for (const q of qualitySteps) {
      execFileSync(
        CWEBP,
        [
          '-quiet',
          '-q',
          String(q),
          '-alpha_q',
          '95',
          '-m',
          '6',
          '-sharp_yuv',
          tmpNormPng,
          '-o',
          outWebpPath,
        ],
        { stdio: 'pipe' }
      );
      finalQuality = q;
      finalBytes = fs.statSync(outWebpPath).size;
      if (finalBytes <= maxBytes) break;
    }

    return {
      canvasSize: size,
      trimW,
      trimH,
      dstW,
      dstH,
      pasteX,
      pasteY,
      scale,
      baselineY: mode === 'full' ? pasteY + dstH : null,
      webpBytes: finalBytes,
      webpQuality: finalQuality,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** End-to-end cutout + normalization + WebP encode for a single raw NB3 image. */
export function processStandeeCutout({
  inputPath,
  outWebpPath,
  outPngPath = null,
  mode = 'full',
  canvasSize,
  refMetrics = null,
  maxBytes = 48 * 1024,
}) {
  const rawPng = loadPngBuffer(inputPath);
  const { png: cutoutPng, key, bbox, stats } = keyOutStandee(rawPng);
  const norm = normalizeAndEncodeWebp({
    cutoutPng,
    bbox,
    outWebpPath,
    outPngPath,
    mode,
    canvasSize,
    refMetrics,
    maxBytes,
  });

  return {
    key,
    bbox,
    stats,
    norm,
  };
}

/**
 * Composite all 6 alien WebP states onto a checkered + meadow-card preview contact sheet
 * (both light checkerboard & dark/meadow swatches to expose ANY halo or alignment jump!).
 */
export function buildPilotContactSheet({
  title,
  items, // Array<{ label: string, sublabel?: string, path: string }>
  outPath,
  backdropPath = null,
}) {
  const pySheet = `
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

def load_font(size):
    for fp in [
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/SFNS.ttf",
    ]:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()

cfg = json.loads(sys.argv[1])
items = cfg["items"]
cols = 3
rows = (len(items) + cols - 1) // cols
cell_w = 420
cell_h = 474
pad = 24
header_h = 74

font_title = load_font(20)
font_sub = load_font(13)
font_label = load_font(15)
font_meta = load_font(12)

sheet_w = pad + cols * (cell_w + pad)
sheet_h = header_h + pad + rows * (cell_h + pad)
sheet = Image.new("RGBA", (sheet_w, sheet_h), (34, 30, 26, 255))
draw = ImageDraw.Draw(sheet)

# Header bar
draw.rectangle([0, 0, sheet_w, header_h], fill=(46, 36, 28, 255))
draw.text((pad, 14), cfg["title"], fill=(252, 246, 232, 255), font=font_title)
draw.text((pad, 44), "Top row: light/dark checker + red foot-baseline guide (y=490/512) | Bottom row: meadow diorama backdrop test", fill=(208, 196, 174, 255), font=font_sub)

meadow_bg = None
if cfg.get("backdropPath") and os.path.exists(cfg["backdropPath"]):
    meadow_bg = Image.open(cfg["backdropPath"]).convert("RGBA")

for idx, item in enumerate(items):
    c = idx % cols
    r = idx // cols
    x0 = pad + c * (cell_w + pad)
    y0 = header_h + pad + r * (cell_h + pad)

    # Cell frame
    draw.rectangle([x0 - 2, y0 - 2, x0 + cell_w + 2, y0 + cell_h + 2], fill=(82, 68, 54, 255))

    # Background test surface inside 388x388 preview box
    box_x = x0 + 16
    box_y = y0 + 14
    box_s = 388
    if r == 0:
        # Split half light checkerboard / half dark navy checkerboard to reveal white/green halos instantly!
        tile = 16
        for ty in range(0, box_s, tile):
            for tx in range(0, box_s, tile):
                even = ((tx // tile) + (ty // tile)) % 2 == 0
                if tx < box_s // 2:
                    col = (232, 226, 214, 255) if even else (206, 198, 184, 255)
                else:
                    col = (44, 52, 66, 255) if even else (32, 38, 50, 255)
                draw.rectangle([box_x + tx, box_y + ty, min(box_x + box_s, box_x + tx + tile), min(box_y + box_s, box_y + ty + tile)], fill=col)
    else:
        if meadow_bg is not None:
            mw, mh = meadow_bg.size
            crop_s = min(mw, mh)
            mx = (mw - crop_s) // 2
            my = (mh - crop_s) // 2
            bg_tile = meadow_bg.crop((mx, my, mx + crop_s, my + crop_s)).resize((box_s, box_s), Image.LANCZOS)
            sheet.paste(bg_tile, (box_x, box_y))
        else:
            tile = 16
            for ty in range(0, box_s, tile):
                for tx in range(0, box_s, tile):
                    even = ((tx // tile) + (ty // tile)) % 2 == 0
                    col = (74, 58, 92, 255) if even else (58, 44, 74, 255)
                    draw.rectangle([box_x + tx, box_y + ty, min(box_x + box_s, box_x + tx + tile), min(box_y + box_s, box_y + ty + tile)], fill=col)

    # Draw subtle horizontal foot-baseline reference line for full poses (490/512)
    if item.get("showBaseline", True):
        by = box_y + int(round(box_s * (490.0 / 512.0)))
        draw.line([(box_x, by), (box_x + box_s, by)], fill=(255, 86, 86, 190), width=2)

    # Paste WebP cutout with true alpha compositing
    im = Image.open(item["path"]).convert("RGBA")
    if im.size != (box_s, box_s):
        im = im.resize((box_s, box_s), Image.LANCZOS)
    sheet.alpha_composite(im, (box_x, box_y))

    # Label footer
    label_y = box_y + box_s + 10
    draw.rectangle([x0, label_y - 4, x0 + cell_w, y0 + cell_h], fill=(42, 36, 32, 255))
    draw.text((x0 + 16, label_y + 4), item["label"], fill=(255, 240, 200, 255), font=font_label)
    if item.get("sublabel"):
        draw.text((x0 + 16, label_y + 28), item["sublabel"], fill=(195, 190, 180, 255), font=font_meta)

os.makedirs(os.path.dirname(cfg["outPath"]), exist_ok=True)
sheet.convert("RGB").save(cfg["outPath"], "PNG")
print("Saved contact sheet:", cfg["outPath"])
`;

  execFileSync(
    'python3',
    ['-c', pySheet, JSON.stringify({ title, items, outPath, backdropPath })],
    { stdio: 'inherit' }
  );
}

// CLI entrypoint
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback = null) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
  };
  const inputPath = getArg('--in');
  const outWebpPath = getArg('--out');
  const outPngPath = getArg('--out-png');
  const mode = getArg('--mode', 'full');
  const sizeArg = getArg('--size');
  const refMetricsPath = getArg('--ref-metrics');
  const metricsOutPath = getArg('--metrics-out');

  if (!inputPath || !outWebpPath) {
    console.error(
      'Usage: node scripts/art/cutout_standee.mjs --in <raw.png> --out <out.webp> [--mode full|closeup] [--size 512|320] [--ref-metrics ref.json] [--metrics-out m.json]'
    );
    process.exit(2);
  }

  const refMetrics =
    refMetricsPath && fs.existsSync(refMetricsPath)
      ? JSON.parse(fs.readFileSync(refMetricsPath, 'utf8')).norm
      : null;

  const result = processStandeeCutout({
    inputPath,
    outWebpPath,
    outPngPath,
    mode,
    canvasSize: sizeArg ? Number(sizeArg) : undefined,
    refMetrics,
  });

  if (metricsOutPath) {
    fs.mkdirSync(path.dirname(metricsOutPath), { recursive: true });
    fs.writeFileSync(metricsOutPath, JSON.stringify(result, null, 2));
  }

  console.log(JSON.stringify(result, null, 2));
}
