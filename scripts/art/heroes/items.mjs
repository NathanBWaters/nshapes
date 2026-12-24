#!/usr/bin/env node
/**
 * Cut the painted item pictures into their loose pieces.
 *
 * usage: items.mjs <pictures dir>
 * Writes assets/heroes/items/<item>-<piece>.webp and src/heroes/itemArt.generated.ts.
 * Pieces lie in one row, so the widest empty columns are the cuts. Widths (rig units) come from itemSizes.json.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..');
const ITEMS = JSON.parse(fs.readFileSync(path.join(HERE, 'items.json'), 'utf8'));
const SIZES = JSON.parse(fs.readFileSync(path.join(HERE, 'itemSizes.json'), 'utf8'));
const IN = path.resolve(process.argv[2]), OUT = path.join(ROOT, 'assets/heroes/items');
const TABLE = path.join(ROOT, 'src/heroes/itemArt.generated.ts');
const PX = 7.6, RIM = 1.7, RIM_PX = 2.4;
/** Too small to carry a paper edge of their own. */
const EDGE_FROM = 7;
const run = promisify(execFile), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'items-')), jobs = [];
const r2 = v => Math.round(v * 100) / 100;

function pieces(png, n) {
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
function rimOf(png, perUnit) {
  const r = RIM * perUnit, pad = Math.ceil(r) + 2, w = png.width + pad * 2, h = png.height + pad * 2, d = new Float32Array(w * h).fill(1e6);
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) if (png.data[(y * png.width + x) * 4 + 3] > 120) d[(y + pad) * w + x + pad] = 0;
  const pass = (from, to, step, nb) => { for (let i = from; i !== to; i += step) { const x = i % w; for (const [dx, dy, c] of nb) { const nx = x + dx, j = i + dy * w + dx; if (nx >= 0 && nx < w && j >= 0 && j < w * h && d[j] + c < d[i]) d[i] = d[j] + c; } } };
  pass(0, w * h, 1, [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]]);
  pass(w * h - 1, -1, -1, [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]]);
  const out = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) { out.data.set([253, 251, 247, Math.round(255 * Math.max(0, Math.min(1, r - d[i] + 0.5)))], i * 4); }
  return { png: out, pad: pad / perUnit };
}

function pack(png, name, width) {
  const src = path.join(tmp, `${name}.png`);
  fs.writeFileSync(src, PNG.sync.write(png));
  jobs.push(() => run('cwebp', ['-quiet', '-q', '88', '-alpha_q', '95', '-m', '6', '-sharp_yuv', '-resize', String(Math.round(width)), '0', src, '-o', path.join(OUT, `${name}.webp`)]));
}

fs.mkdirSync(OUT, { recursive: true });
const rows = [];
for (const [item, parts] of Object.entries(ITEMS)) {
  const names = Object.keys(parts), cut = pieces(PNG.sync.read(fs.readFileSync(path.join(IN, `${item}.png`))), names.length);
  const cells = names.map((name, i) => {
    const w = SIZES[item][name], png = cut[i], h = r2(w * png.height / png.width), id = `${item}-${name}`;
    pack(png, id, Math.max(40, w * PX));
    let edge = '';
    if (w >= EDGE_FROM) { const r = rimOf(png, png.width / w); pack(r.png, `${id}-rim`, (w + r.pad * 2) * RIM_PX); edge = `, rim: require('../../assets/heroes/items/${id}-rim.webp'), rimPad: ${r2(r.pad)}`; }
    return `    ${name}: { src: require('../../assets/heroes/items/${id}.webp'), w: ${w}, h: ${h}${edge} },`;
  });
  rows.push(`  ${item}: {\n${cells.join('\n')}\n  },`);
}
for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(j => j()));
fs.writeFileSync(TABLE, `// Written by scripts/art/heroes/items.mjs. Do not edit by hand.\nimport type { ItemArtTable } from './living';\n\n/** The painted pieces of every living item. Sizes are in the rig's 0..100 space. */\nexport const ITEM_ART = {\n${rows.join('\n')}\n} as const satisfies ItemArtTable;\n`);
console.log(`${rows.length} items, ${jobs.length} pictures`);
