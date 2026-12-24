/** What the item cutters share: Oklab, cutting a row of pieces apart, the die-cut edge, and packing to WebP. */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';

export const run = promisify(execFile), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paint-'));
export const r2 = v => Math.round(v * 100) / 100;
export const RIM = 1.7, RIM_PX = 2.4;
/** Narrower than this, a piece is too small to carry a paper edge of its own. */
export const EDGE_FROM = 7;

const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), LIN = Float64Array.from({ length: 256 }, (_, i) => lin(i / 255));
const gam = c => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)));
export function toLab(R, G, B) {
  const r = LIN[R], g = LIN[G], b = LIN[B];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function toRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
export const toHex = rgb => `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
export const soft = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Pieces lie in one row, so the widest empty columns are the cuts. */
export function pieces(png, n) {
  const { width: w, height: h, data } = png, col = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 40) col[x]++;
  const filled = x => col[x] > 1, runs = [];
  for (let x = 0; x < w; x++) if (filled(x)) { if (runs.length && x - runs.at(-1)[1] <= 2) runs.at(-1)[1] = x; else runs.push([x, x]); }
  while (runs.length > n) {
    let k = 1; for (let i = 1; i < runs.length; i++) if (runs[i][0] - runs[i - 1][1] < runs[k][0] - runs[k - 1][1]) k = i;
    runs[k - 1][1] = runs[k][1]; runs.splice(k, 1);
  }
  if (runs.length !== n) throw new Error(`found ${runs.length} pieces, wanted ${n}`);
  return runs.map(([a, b]) => {
    let t = h, u = 0;
    for (let y = 0; y < h; y++) for (let x = a; x <= b; x++) if (data[(y * w + x) * 4 + 3] > 40) { t = Math.min(t, y); u = Math.max(u, y); }
    const x0 = Math.max(0, a - 2), y0 = Math.max(0, t - 2), out = new PNG({ width: Math.min(w, b + 3) - x0, height: Math.min(h, u + 3) - y0 });
    PNG.bitblt(png, out, x0, y0, out.width, out.height, 0, 0);
    return out;
  });
}

/** The outline grown by RIM units and filled white: the die-cut paper edge. */
export function rimOf(png, perUnit) {
  const r = RIM * perUnit, pad = Math.ceil(r) + 2, w = png.width + pad * 2, h = png.height + pad * 2, d = new Float32Array(w * h).fill(1e6);
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) if (png.data[(y * png.width + x) * 4 + 3] > 120) d[(y + pad) * w + x + pad] = 0;
  const pass = (from, to, step, nb) => { for (let i = from; i !== to; i += step) { const x = i % w; for (const [dx, dy, c] of nb) { const nx = x + dx, j = i + dy * w + dx; if (nx >= 0 && nx < w && j >= 0 && j < w * h && d[j] + c < d[i]) d[i] = d[j] + c; } } };
  pass(0, w * h, 1, [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]]);
  pass(w * h - 1, -1, -1, [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]]);
  const out = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) { out.data.set([253, 251, 247, Math.round(255 * Math.max(0, Math.min(1, r - d[i] + 0.5)))], i * 4); }
  return { png: out, pad: pad / perUnit };
}

const jobs = [];
/** Queue one picture; `width` in pixels. */
export function pack(png, file, width, quality = 88) {
  const src = path.join(tmp, `${jobs.length}.png`);
  fs.writeFileSync(src, PNG.sync.write(png, { deflateLevel: 1 }));
  jobs.push(() => run('cwebp', ['-quiet', '-q', String(quality), '-alpha_q', '95', '-m', '6', '-sharp_yuv', '-resize', String(Math.round(Math.min(width, png.width))), '0', src, '-o', file]));
}
/** Pack everything queued, six at a time. */
export async function packAll() {
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < jobs.length) await jobs[next++](); }));
  return jobs.length;
}
