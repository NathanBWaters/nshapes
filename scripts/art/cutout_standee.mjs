#!/usr/bin/env node
/**
 * Die-Cut Paper Standee Chroma-Key Cutout, Baseline Normalizer & WebP Optimizer.
 * Usage: node scripts/art/cutout_standee.mjs --in raw.png --out idle.webp [--mode full|closeup] [--ref-metrics m.json] [--metrics-out m.json]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const __filename = fileURLToPath(import.meta.url);
const CWEBP = fs.existsSync('/opt/homebrew/bin/cwebp') ? '/opt/homebrew/bin/cwebp' : 'cwebp';
const DEFAULT_FULL_SIZE = 512, DEFAULT_CLOSEUP_SIZE = 320, FULL_BASELINE_Y = 490, FULL_MARGIN = 20, CLOSEUP_MARGIN = 10;

const clampByte = (v) => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));
const median = (arr) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
const chromaExcess = (r, g, b, mode) => (mode === 'green' ? g - Math.max(r, b) : mode === 'magenta' ? Math.min(r, b) - g : 0);
const colorDist = (r, g, b, kr, kg, kb) => Math.hypot(r - kr, g - kg, b - kb);
const zeroPx = (buf, o) => { buf[o] = buf[o + 1] = buf[o + 2] = buf[o + 3] = 0; };

function forNeighbors4(idx, width, height, fn) {
  const x = idx % width, y = (idx - x) / width;
  if (x > 0) fn(idx - 1);
  if (x + 1 < width) fn(idx + 1);
  if (y > 0) fn(idx - width);
  if (y + 1 < height) fn(idx + width);
}

function loadPngBuffer(inputPath) {
  const buf = fs.readFileSync(inputPath);
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return PNG.sync.read(buf);
  const tmpPng = path.join(os.tmpdir(), `trioevo-decode-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.png`);
  try {
    execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], "PNG")', inputPath, tmpPng], { stdio: 'pipe' });
    return PNG.sync.read(fs.readFileSync(tmpPng));
  } finally {
    fs.rmSync(tmpPng, { force: true });
  }
}

function detectBackgroundKey(data, width, height) {
  const p = Math.min(16, Math.floor(Math.min(width, height) / 8));
  const rs = [], gs = [], bs = [];
  for (const [sx, sy] of [[0, 0], [width - p, 0], [0, height - p], [width - p, height - p]]) {
    for (let y = sy; y < sy + p; y++) for (let x = sx; x < sx + p; x++) {
      const i = (y * width + x) * 4; rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]);
    }
  }
  const kr = median(rs), kg = median(gs), kb = median(bs);
  const gEx = kg - Math.max(kr, kb), mEx = Math.min(kr, kb) - kg;
  if (gEx >= 60 && gEx >= mEx) return { kr, kg, kb, mode: 'green', keyExcess: gEx };
  if (mEx >= 60) return { kr, kg, kb, mode: 'magenta', keyExcess: mEx };
  return { kr, kg, kb, mode: 'flat', keyExcess: 0 };
}

function keyOutStandee(png) {
  const { width, height, data } = png;
  const n = width * height;
  const key = detectBackgroundKey(data, width, height);
  const { kr, kg, kb, mode, keyExcess } = key;

  // 1. Edge flood-fill hard background
  const bgMask = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qHead = 0, qTail = 0;
  const isHardBg = (idx) => {
    const o = idx * 4, r = data[o], g = data[o + 1], b = data[o + 2];
    if (data[o + 3] < 16) return true;
    const d = colorDist(r, g, b, kr, kg, kb);
    if (mode === 'flat') return d <= 42;
    const ex = chromaExcess(r, g, b, mode);
    return ex >= Math.max(95, keyExcess * 0.56) || (d <= 78 && ex >= keyExcess * 0.38);
  };
  const trySeed = (idx) => { if (!bgMask[idx] && isHardBg(idx)) { bgMask[idx] = 1; queue[qTail++] = idx; } };
  for (let x = 0; x < width; x++) { trySeed(x); trySeed((height - 1) * width + x); }
  for (let y = 1; y < height - 1; y++) { trySeed(y * width); trySeed(y * width + width - 1); }
  while (qHead < qTail) forNeighbors4(queue[qHead++], width, height, trySeed);

  // 2. Enclosed interior pure-chroma holes (strict threshold protects pastel skin/pink brains)
  if (mode !== 'flat') {
    const vis = new Uint8Array(n), comp = new Int32Array(n);
    const isHole = (idx) => {
      if (bgMask[idx]) return false;
      const o = idx * 4;
      return chromaExcess(data[o], data[o + 1], data[o + 2], mode) >= Math.max(145, keyExcess * 0.72) && colorDist(data[o], data[o + 1], data[o + 2], kr, kg, kb) <= 86;
    };
    for (let i = 0; i < n; i++) {
      if (vis[i] || !isHole(i)) continue;
      let h = 0, t = 0; vis[i] = 1; comp[t++] = i;
      while (h < t) forNeighbors4(comp[h++], width, height, (nb) => { if (!vis[nb] && isHole(nb)) { vis[nb] = 1; comp[t++] = nb; } });
      if (t >= 24) for (let k = 0; k < t; k++) bgMask[comp[k]] = 1;
    }
  }

  // 3. 5-pixel inward distance ring around background boundary
  const MAX_RING = 5;
  const ringDist = new Uint8Array(n).fill(255);
  qHead = 0; qTail = 0;
  for (let i = 0; i < n; i++) if (bgMask[i]) { ringDist[i] = 0; queue[qTail++] = i; }
  while (qHead < qTail) {
    const idx = queue[qHead++], nextD = ringDist[idx] + 1;
    if (nextD <= MAX_RING) forNeighbors4(idx, width, height, (nb) => { if (ringDist[nb] > nextD) { ringDist[nb] = nextD; queue[qTail++] = nb; } });
  }

  // 4. Optical unmixing + outer-ring bounce-light despill
  const out = Buffer.from(data);
  const softTop = Math.max(95, keyExcess * 0.56), softFloor = 10;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (bgMask[i]) { zeroPx(out, o); continue; }
    const rd = ringDist[i];
    if (rd > MAX_RING) continue;
    const r = out[o], g = out[o + 1], b = out[o + 2];
    if (mode === 'flat') {
      const dist = colorDist(r, g, b, kr, kg, kb);
      if (rd <= 2 && dist < 68) {
        const a = clampByte(((dist - 36) / 32) * 255);
        if (a <= 4) zeroPx(out, o); else out[o + 3] = a;
      }
      continue;
    }
    const ex = chromaExcess(r, g, b, mode);
    if (rd <= 3 && ex > softFloor) {
      const alphaF = 1 - Math.max(0, Math.min(1, (ex - softFloor) / Math.max(1, softTop - softFloor)));
      const alphaByte = clampByte(alphaF * 255);
      if (alphaByte <= 6) { zeroPx(out, o); continue; }
      const invA = Math.max(alphaF, 0.14);
      let fr = clampByte((r - (1 - alphaF) * kr) / invA);
      let fg = clampByte((g - (1 - alphaF) * kg) / invA);
      let fb = clampByte((b - (1 - alphaF) * kb) / invA);
      if (mode === 'green') {
        fg = Math.min(fg, Math.round((fr + fb) * 0.5) + 2);
        if (fr > 190 && fb > 185) fg = Math.min(fg, Math.max(fr, fb));
      } else if (mode === 'magenta') {
        const cap = fg + 3;
        if (fr > cap && fb > cap) { fr = Math.min(fr, cap); fb = Math.min(fb, cap); }
      }
      out[o] = fr; out[o + 1] = fg; out[o + 2] = fb; out[o + 3] = alphaByte;
    } else if (ex > 3) {
      if (mode === 'green' && Math.min(r, b) > 135) out[o + 1] = Math.min(out[o + 1], Math.round((r + b) * 0.5) + 1);
      else if (mode === 'magenta' && g > 135 && r > g + 2 && b > g + 2) { out[o] = g + 2; out[o + 2] = g + 2; }
    }
  }

  // 5. Remove tiny isolated dust specks (< 36 opaque pixels)
  const vis = new Uint8Array(n), comp = new Int32Array(n), components = [];
  for (let i = 0; i < n; i++) {
    if (vis[i] || out[i * 4 + 3] <= 20) continue;
    let h = 0, t = 0, opaqueCount = 0; vis[i] = 1; comp[t++] = i;
    while (h < t) {
      const cur = comp[h++];
      if (out[cur * 4 + 3] >= 128) opaqueCount++;
      forNeighbors4(cur, width, height, (nb) => { if (!vis[nb] && out[nb * 4 + 3] > 20) { vis[nb] = 1; comp[t++] = nb; } });
    }
    components.push({ pixels: Array.from(comp.subarray(0, t)), opaqueCount });
  }
  components.sort((a, b) => b.opaqueCount - a.opaqueCount);
  for (let k = 1; k < components.length; k++) {
    if (components[k].opaqueCount < 36) for (const p of components[k].pixels) zeroPx(out, p * 4);
  }
  for (let i = 0; i < n; i++) if (out[i * 4 + 3] <= 6) zeroPx(out, i * 4);

  // 6. Tight bounding box + halo telemetry
  let minX = width, minY = height, maxX = -1, maxY = -1, opaquePixels = 0, edgePixels = 0, haloPixels = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const idx = y * width + x, o = idx * 4, a = out[o + 3];
    if (a >= 16) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    if (a >= 128) opaquePixels++;
    if (a > 24 && ringDist[idx] >= 1 && ringDist[idx] <= 3 && mode !== 'flat') {
      edgePixels++;
      if (chromaExcess(out[o], out[o + 1], out[o + 2], mode) > 20) haloPixels++;
    }
  }
  if (maxX < minX || maxY < minY) throw new Error('Cutout produced an empty transparent image — check chroma background.');
  const outPng = new PNG({ width, height });
  out.copy(outPng.data);
  return {
    png: outPng, key,
    bbox: { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 },
    stats: {
      rawWidth: width, rawHeight: height, opaquePixels, edgePixels, haloPixels,
      haloPct: edgePixels > 0 ? Number(((haloPixels / edgePixels) * 100).toFixed(3)) : 0,
      touchesRawEdge: minX <= 1 || minY <= 1 || maxX >= width - 2 || maxY >= height - 2,
    },
  };
}

function normalizeAndEncodeWebp({ cutoutPng, bbox, outWebpPath, outPngPath = null, mode = 'full', canvasSize, refMetrics = null, maxBytes = 48 * 1024 }) {
  const size = canvasSize ?? (mode === 'closeup' ? DEFAULT_CLOSEUP_SIZE : DEFAULT_FULL_SIZE);
  const { w: trimW, h: trimH } = bbox;
  let scale, pasteX, pasteY;
  if (mode === 'closeup') {
    const avail = size - CLOSEUP_MARGIN * 2;
    scale = Math.min(avail / trimW, avail / trimH);
    pasteX = Math.round((size - Math.max(1, Math.round(trimW * scale))) / 2);
    pasteY = Math.round((size - Math.max(1, Math.round(trimH * scale))) / 2);
  } else {
    const sf = size / DEFAULT_FULL_SIZE, margin = Math.round(FULL_MARGIN * sf), baselineY = Math.round(FULL_BASELINE_Y * sf);
    const fitScale = Math.min((size - margin * 2) / trimW, (baselineY - margin) / trimH);
    if (refMetrics?.scale > 0) {
      const m = Math.round(12 * sf);
      scale = Math.min(refMetrics.scale, Math.min((size - m * 2) / trimW, (baselineY - m) / trimH));
    } else scale = fitScale;
    pasteX = Math.round((size - Math.max(1, Math.round(trimW * scale))) / 2);
    pasteY = baselineY - Math.max(1, Math.round(trimH * scale));
  }
  const dstW = Math.max(1, Math.round(trimW * scale)), dstH = Math.max(1, Math.round(trimH * scale));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-standee-'));
  const tmpCutoutPng = path.join(tmpDir, 'cutout.png'), tmpNormPng = path.join(tmpDir, 'norm.png');

  try {
    fs.writeFileSync(tmpCutoutPng, PNG.sync.write(cutoutPng));
    const pyResize = `
import json, sys
from PIL import Image
c = json.loads(sys.argv[1])
crop = Image.open(c["src"]).convert("RGBA").crop((c["minX"], c["minY"], c["maxX"]+1, c["maxY"]+1))
w, h = crop.size
px, pre = crop.load(), Image.new("RGBA", (w, h))
pp = pre.load()
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        pp[x, y] = (0,0,0,0) if a == 0 else (r,g,b,255) if a == 255 else (int(round(r*a/255)), int(round(g*a/255)), int(round(b*a/255)), a)
res = pre.resize((c["dstW"], c["dstH"]), Image.LANCZOS)
rw, rh = res.size
rp, out = res.load(), Image.new("RGBA", (rw, rh))
op = out.load()
for y in range(rh):
    for x in range(rw):
        r, g, b, a = rp[x, y]
        op[x, y] = (0,0,0,0) if a <= 3 else (r,g,b,255) if a == 255 else (min(255, int(round(r*255/a))), min(255, int(round(g*255/a))), min(255, int(round(b*255/a))), a)
canvas = Image.new("RGBA", (c["size"], c["size"]), (0,0,0,0))
canvas.paste(out, (c["pasteX"], c["pasteY"]))
canvas.save(c["dst"], "PNG")
`;
    execFileSync('python3', ['-c', pyResize, JSON.stringify({ src: tmpCutoutPng, dst: tmpNormPng, minX: bbox.minX, minY: bbox.minY, maxX: bbox.maxX, maxY: bbox.maxY, dstW, dstH, pasteX, pasteY, size })], { stdio: 'pipe' });
    if (outPngPath) { fs.mkdirSync(path.dirname(outPngPath), { recursive: true }); fs.copyFileSync(tmpNormPng, outPngPath); }
    fs.mkdirSync(path.dirname(outWebpPath), { recursive: true });

    let finalQuality = 88, finalBytes = 0;
    for (const q of [88, 82, 76, 70]) {
      execFileSync(CWEBP, ['-quiet', '-q', String(q), '-alpha_q', '95', '-m', '6', '-sharp_yuv', tmpNormPng, '-o', outWebpPath], { stdio: 'pipe' });
      finalQuality = q;
      finalBytes = fs.statSync(outWebpPath).size;
      if (finalBytes <= maxBytes) break;
    }
    return { canvasSize: size, trimW, trimH, dstW, dstH, pasteX, pasteY, scale, baselineY: mode === 'full' ? pasteY + dstH : null, webpBytes: finalBytes, webpQuality: finalQuality };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function processStandeeCutout({ inputPath, outWebpPath, outPngPath = null, mode = 'full', canvasSize, refMetrics = null, maxBytes = 48 * 1024 }) {
  const { png: cutoutPng, key, bbox, stats } = keyOutStandee(loadPngBuffer(inputPath));
  const norm = normalizeAndEncodeWebp({ cutoutPng, bbox, outWebpPath, outPngPath, mode, canvasSize, refMetrics, maxBytes });
  return { key, bbox, stats, norm };
}

export function buildPilotContactSheet({ title, items, outPath, backdropPath = null }) {
  const pySheet = `
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
def fnt(sz):
    for p in ["/System/Library/Fonts/Helvetica.ttc","/System/Library/Fonts/Supplemental/Arial Bold.ttf","/System/Library/Fonts/SFNS.ttf"]:
        if os.path.exists(p):
            try: return ImageFont.truetype(p, sz)
            except Exception: pass
    return ImageFont.load_default()
cfg = json.loads(sys.argv[1])
items, cols, cw, ch, pad, hh, bs = cfg["items"], 3, 420, 474, 24, 74, 388
rows = (len(items) + cols - 1) // cols
sw, sh = pad + cols*(cw+pad), hh + pad + rows*(ch+pad)
sheet = Image.new("RGBA", (sw, sh), (34,30,26,255))
draw = ImageDraw.Draw(sheet)
draw.rectangle([0,0,sw,hh], fill=(46,36,28,255))
draw.text((pad,14), cfg["title"], fill=(252,246,232,255), font=fnt(20))
draw.text((pad,44), "Top row: light/dark checker + red foot-baseline guide (y=490/512) | Bottom row: meadow diorama backdrop test", fill=(208,196,174,255), font=fnt(13))
bg = Image.open(cfg["backdropPath"]).convert("RGBA") if cfg.get("backdropPath") and os.path.exists(cfg["backdropPath"]) else None
def checker(bx, by, split):
    for ty in range(0, bs, 16):
        for tx in range(0, bs, 16):
            e = ((tx//16)+(ty//16))%2 == 0
            col = ((232,226,214,255) if e else (206,198,184,255)) if (split and tx < bs//2) else ((44,52,66,255) if e else (32,38,50,255)) if split else ((74,58,92,255) if e else (58,44,74,255))
            draw.rectangle([bx+tx, by+ty, min(bx+bs, bx+tx+16), min(by+bs, by+ty+16)], fill=col)
for idx, it in enumerate(items):
    x0, y0 = pad + (idx%cols)*(cw+pad), hh + pad + (idx//cols)*(ch+pad)
    draw.rectangle([x0-2, y0-2, x0+cw+2, y0+ch+2], fill=(82,68,54,255))
    bx, by = x0+16, y0+14
    if idx//cols == 0: checker(bx, by, True)
    elif bg is not None:
        mw, mh = bg.size; cs = min(mw, mh); mx, my = (mw-cs)//2, (mh-cs)//2
        sheet.paste(bg.crop((mx,my,mx+cs,my+cs)).resize((bs,bs), Image.LANCZOS), (bx,by))
    else: checker(bx, by, False)
    if it.get("showBaseline", True):
        gy = by + int(round(bs * 490.0 / 512.0))
        draw.line([(bx, gy), (bx+bs, gy)], fill=(255,86,86,190), width=2)
    im = Image.open(it["path"]).convert("RGBA")
    sheet.alpha_composite(im if im.size==(bs,bs) else im.resize((bs,bs), Image.LANCZOS), (bx,by))
    ly = by + bs + 10
    draw.rectangle([x0, ly-4, x0+cw, y0+ch], fill=(42,36,32,255))
    draw.text((x0+16, ly+4), it["label"], fill=(255,240,200,255), font=fnt(15))
    if it.get("sublabel"): draw.text((x0+16, ly+28), it["sublabel"], fill=(195,190,180,255), font=fnt(12))
os.makedirs(os.path.dirname(cfg["outPath"]), exist_ok=True)
sheet.convert("RGB").save(cfg["outPath"], "PNG")
print("Saved contact sheet:", cfg["outPath"])
`;
  execFileSync('python3', ['-c', pySheet, JSON.stringify({ title, items, outPath, backdropPath })], { stdio: 'inherit' });
}

if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const get = (f, d = null) => { const i = args.indexOf(f); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
  const inputPath = get('--in'), outWebpPath = get('--out');
  if (!inputPath || !outWebpPath) {
    console.error('Usage: node scripts/art/cutout_standee.mjs --in <raw.png> --out <out.webp> [--mode full|closeup] [--size 512|320] [--ref-metrics ref.json] [--metrics-out m.json]');
    process.exit(2);
  }
  const refPath = get('--ref-metrics');
  const result = processStandeeCutout({
    inputPath, outWebpPath, outPngPath: get('--out-png'), mode: get('--mode', 'full'),
    canvasSize: get('--size') ? Number(get('--size')) : undefined,
    refMetrics: refPath && fs.existsSync(refPath) ? JSON.parse(fs.readFileSync(refPath, 'utf8')).norm : null,
  });
  const metricsOut = get('--metrics-out');
  if (metricsOut) { fs.mkdirSync(path.dirname(metricsOut), { recursive: true }); fs.writeFileSync(metricsOut, JSON.stringify(result, null, 2)); }
  console.log(JSON.stringify(result, null, 2));
}
