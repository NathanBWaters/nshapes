/** Shared helpers for scripts/motion tools. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUT_ROOT = path.join(REPO_ROOT, 'motion-out');
export const FRAME_MS = 16;
export const DEFAULT_BASE = process.env.MOTION_BASE_URL || 'http://localhost:8099';
export const PHONE = { width: 390, height: 844 };

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 0) { out[a.slice(2, eq)] = a.slice(eq + 1); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

export const num = (v, fallback) => (v === undefined || v === true || Number.isNaN(Number(v)) ? fallback : Number(v));
export const frameName = i => (i < 0 ? `p${String(-i).padStart(3, '0')}.png` : `f${String(i).padStart(3, '0')}.png`);
export const frameLabel = (i, step = FRAME_MS) => (i < 0 ? `pre${i}` : `f${i} · ${Math.round(i * step)}ms`);

let PNG = null;
export function png() {
  if (PNG !== null) return PNG;
  try { PNG = require('pngjs').PNG; } catch { PNG = false; }
  return PNG;
}

export const decodePng = buffer => {
  const P = png();
  return P ? P.sync.read(buffer) : null;
};

export function diffFrames(a, b, threshold = 24) {
  if (!a || !b || a.width !== b.width || a.height !== b.height) return { changed: 0, box: null };
  const { width, height, data: da } = a;
  const db = b.data;
  let changed = 0, x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0, row = y * width * 4; x < width; x++, row += 4) {
      if (Math.abs(da[row] - db[row]) + Math.abs(da[row + 1] - db[row + 1]) + Math.abs(da[row + 2] - db[row + 2]) > threshold) {
        changed++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return { changed, box: x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } };
}

export function unionBox(a, b) {
  if (!a || !b) return a || b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

export function padBox(box, pad, bounds) {
  if (!box) return null;
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  return { x, y, width: Math.min(bounds.width, box.x + box.width + pad) - x, height: Math.min(bounds.height, box.y + box.height + pad) - y };
}

export function activeRange(capture) {
  const pre = capture.preroll;
  const live = capture.activity.slice(pre);
  const ambient = capture.ambient ?? (pre > 1 ? Math.max(0, ...capture.activity.slice(1, pre)) : 0);
  const quiet = ambient * 1.5 + 2;
  let first = null, last = null;
  live.forEach((v, i) => {
    if (v > quiet) {
      if (first == null) first = i;
      last = i;
    }
  });
  return { first, last, ambient, quiet, live };
}

const BARS = ' ▁▂▃▄▅▆▇█';
export function sparkline(values) {
  const max = Math.max(1, ...values);
  return values.map(v => (v <= 0 ? '·' : BARS[Math.max(1, Math.round((Math.log(1 + v) / Math.log(1 + max)) * 8))])).join('');
}

export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

export function gitSha() {
  try {
    const { execSync } = require('node:child_process');
    const run = cmd => execSync(cmd, { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const sha = run('git rev-parse --short HEAD');
    return run('git status --porcelain --untracked-files=no') ? `${sha}+` : sha;
  } catch {
    return 'unknown';
  }
}

export const round = (v, places = 1) => {
  const m = 10 ** places;
  return Math.round(v * m) / m;
};

export function runCli(metaUrl, fn) {
  if (process.argv[1] && fileURLToPath(metaUrl) === path.resolve(process.argv[1])) {
    Promise.resolve(fn()).catch(e => {
      console.error(String(e?.message || e));
      process.exit(1);
    });
  }
}
