#!/usr/bin/env node
/**
 * Step 3: slice the registered layers into puppet parts and write the kit table.
 *
 * usage: slice.mjs <layers dir> <concepts dir> [hero ...]
 * Writes assets/heroes/<hero>/<part>.webp and src/heroes/heroKits.generated.ts.
 *
 * Every layer shares the concept's canvas, which is the 440 px guide picture of a 400 px rig,
 * so a pixel maps straight onto the rig's 0..100 space.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BRIEFS = JSON.parse(fs.readFileSync(path.join(HERE, 'heroes.json'), 'utf8'));
const HEROES = Object.keys(BRIEFS);
const OUT = path.join(ROOT, 'assets/heroes');
const TABLE = path.join(ROOT, 'src/heroes/heroKits.generated.ts');
const BOUNDS = path.join(HERE, 'bounds.json');
const PARTS = ['tail', 'torso', 'footL', 'footR', 'armL', 'armR', 'earL', 'earR', 'head', 'nose'];
/** Longest side a part is stored at: about 3x the size it is drawn at on the biggest stage. */
const PX_PER_UNIT = 6.4;
/** The die-cut white edge, in rig units, and the resolution its flat shape is stored at. */
const RIM = 2;
const RIM_PX_PER_UNIT = 2.4;

const read = f => PNG.sync.read(fs.readFileSync(f));
const toUnit = (px, w) => (px * (440 / w) - 20) / 4;

function components(png, minShare = 0.0006) {
  const { width: w, height: h, data } = png;
  const seen = new Uint8Array(w * h), out = [], queue = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || data[i * 4 + 3] < 60) continue;
    let head = 0, tail = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, sx = 0, sy = 0;
    queue[tail++] = i; seen[i] = 1;
    while (head < tail) {
      const p = queue[head++], x = p % w, y = (p - x) / w;
      sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (!seen[q] && data[q * 4 + 3] >= 60) { seen[q] = 1; queue[tail++] = q; }
      }
    }
    if (tail < w * h * minShare) continue;
    out.push({ px: queue.slice(0, tail), area: tail, x0, x1, y0, y1, cx: toUnit(sx / tail, w), cy: toUnit(sy / tail, w) });
  }
  return out.sort((a, b) => b.area - a.area);
}

/** Name the loose pieces by where they sit on the body. */
function nameBits(comps, hero) {
  const named = {};
  const add = (k, c) => { (named[k] ??= []).push(c); };
  const rest = [];
  for (const c of comps) {
    if (c.cy < 52) add(c.cx < 50 ? 'earL' : 'earR', c);
    else rest.push(c);
  }
  const feet = rest.filter(c => c.cy > 78 && Math.abs(c.cx - 50) < 24).sort((a, b) => Math.abs(a.cx - 50) - Math.abs(b.cx - 50)).slice(0, 2);
  for (const f of feet) add(f.cx < 50 ? 'footL' : 'footR', f);
  const others = rest.filter(c => !feet.includes(c));
  if (hero === 'cairn_turtle') {
    const shell = others.reduce((a, b) => (a.area > b.area ? a : b));
    add('tail', shell);
    others.splice(others.indexOf(shell), 1);
  }
  // Arms sit at one height on both sides; what is left over is the tail.
  const armness = c => Math.abs(c.cx - 50) + 2 * (c.cy - 60);
  const [l, r] = [others.filter(c => c.cx < 50), others.filter(c => c.cx > 50)].map(side => side.sort((a, b) => armness(a) - armness(b))[0]);
  if (l) add('armL', l);
  if (r) add('armR', r);
  for (const c of others) if (c !== l && c !== r && hero !== 'cairn_turtle') add('tail', c);
  return named;
}

function crop(png, comps) {
  const { width: w, height: h, data } = png;
  const pad = 3;
  const x0 = Math.max(0, Math.min(...comps.map(c => c.x0)) - pad), y0 = Math.max(0, Math.min(...comps.map(c => c.y0)) - pad);
  const x1 = Math.min(w - 1, Math.max(...comps.map(c => c.x1)) + pad), y1 = Math.min(h - 1, Math.max(...comps.map(c => c.y1)) + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, out = new PNG({ width: cw, height: ch });
  out.data.fill(0);
  const put = (x, y) => {
    const s = (y * w + x) * 4;
    if (x < x0 || y < y0 || x > x1 || y > y1 || data[s + 3] < 12) return;
    data.copy(out.data, ((y - y0) * cw + (x - x0)) * 4, s, s + 4);
  };
  // Copy each solid pixel with its soft neighbours, so edges keep their anti-aliasing.
  for (const c of comps) for (const p of c.px) {
    const x = p % w, y = (p - x) / w;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(x + dx, y + dy);
  }
  const u = v => Math.round(v * 100) / 100;
  return { png: out, box: [u(toUnit(x0, w)), u(toUnit(y0, w)), u(cw * 110 / w), u(ch * 110 / w)] };
}

/** The point a piece turns on, and the point furthest from it (the paw of an arm). */
function joints(part, png, comps) {
  const w = png.width, pts = [];
  for (const c of comps) for (let i = 0; i < c.px.length; i += 5) pts.push([toUnit(c.px[i] % w, w), toUnit(Math.floor(c.px[i] / w), w)]);
  const mean = ps => ps.reduce((a, p) => [a[0] + p[0] / ps.length, a[1] + p[1] / ps.length], [0, 0]);
  // Where each piece is held: arms at the top, ears at the head's middle, tails at the seat.
  const towards = { arm: ([, y]) => y, ear: ([x, y]) => Math.hypot(x - 50, y - 38), tail: ([x, y]) => Math.hypot(x - 50, y - 80), foo: ([, y]) => y }[part.slice(0, 3)] ?? (([x, y]) => Math.hypot(x - 50, y - 80));
  const near = [...pts].sort((a, b) => towards(a) - towards(b));
  const joint = mean(near.slice(0, Math.max(4, Math.round(pts.length * 0.12))));
  const far = [...pts].sort((a, b) => Math.hypot(b[0] - joint[0], b[1] - joint[1]) - Math.hypot(a[0] - joint[0], a[1] - joint[1]));
  return { joint, tip: mean(far.slice(0, Math.max(4, Math.round(pts.length * 0.12)))) };
}

/** Grow a cropped piece's outline by RIM units into a flat white shape (chamfer distance). */
function rimOf(png) {
  const r = RIM * 1024 / 110, pad = Math.ceil(r) + 2, w = png.width + pad * 2, h = png.height + pad * 2;
  const d = new Float32Array(w * h).fill(1e6);
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) if (png.data[(y * png.width + x) * 4 + 3] > 120) d[(y + pad) * w + x + pad] = 0;
  const pass = (from, to, step, nb) => { for (let i = from; i !== to; i += step) { const x = i % w; for (const [dx, dy, c] of nb) { const nx = x + dx, j = i + dy * w + dx; if (nx >= 0 && nx < w && j >= 0 && j < w * h && d[j] + c < d[i]) d[i] = d[j] + c; } } };
  pass(0, w * h, 1, [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]]);
  pass(w * h - 1, -1, -1, [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]]);
  const out = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) { out.data[i * 4] = 253; out.data[i * 4 + 1] = 251; out.data[i * 4 + 2] = 247; out.data[i * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, r - d[i] + 0.5))); }
  return { png: out, padUnits: pad * 110 / 1024 };
}

/**
 * The painter sometimes puts a loose limb back a little off its place. Slide it over the concept
 * until its colours agree best, and return that shift in rig units.
 */
function settle(png, comps, concept) {
  const w = png.width, k = concept.width / w, pts = [];
  const total = comps.reduce((n, c) => n + c.px.length, 0), step = Math.max(1, Math.floor(total / 500));
  for (const c of comps) for (let i = 0; i < c.px.length; i += step) pts.push(c.px[i]);
  const cost = (dx, dy) => {
    let sum = 0;
    for (const p of pts) {
      const x = Math.round((p % w + dx) * k), y = Math.round((Math.floor(p / w) + dy) * k);
      const q = (y * concept.width + x) * 4;
      if (x < 0 || y < 0 || x >= concept.width || y >= concept.height || concept.data[q + 3] < 60) { sum += 260; continue; }
      for (let c = 0; c < 3; c++) sum += Math.abs(concept.data[q + c] - png.data[p * 4 + c]);
    }
    return sum / pts.length;
  };
  const unit = w / 110, home = cost(0, 0);
  let best = { dx: 0, dy: 0, c: home };
  // A long slide has to earn itself: each unit moved costs a little.
  for (let y = -6; y <= 18; y += 0.5) for (let x = -10; x <= 10; x += 0.5) {
    const c = cost(x * unit, y * unit) + Math.hypot(x, y) * 1.2;
    if (c < best.c) best = { dx: x, dy: y, c };
  }
  return best.c < home * 0.8 ? [best.dx, best.dy] : [0, 0];
}

/** Rub out thin strips (in rig units) where the painter let two pieces touch. */
function cut(png, strips = []) {
  const px = v => Math.round((v * 4 + 20) * png.width / 440);
  for (const [x0, y0, x1, y1] of strips) for (let y = px(y0); y < px(y1); y++) for (let x = px(x0); x < px(x1); x++) png.data[(y * png.width + x) * 4 + 3] = 0;
  return png;
}

function pack(png, file, unitW, density = PX_PER_UNIT) {
  const tmp = path.join(os.tmpdir(), `hero-${process.pid}-${path.basename(path.dirname(file))}-${path.basename(file)}.png`);
  fs.writeFileSync(tmp, PNG.sync.write(png));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const width = Math.min(png.width, Math.max(24, Math.round(unitW * density)));
  execFileSync('cwebp', ['-quiet', '-q', '88', '-alpha_q', '95', '-m', '6', '-sharp_yuv', '-resize', String(width), '0', tmp, '-o', file]);
  fs.rmSync(tmp, { force: true });
}

const [layers, concepts, ...only] = process.argv.slice(2);
const bounds = fs.existsSync(BOUNDS) ? JSON.parse(fs.readFileSync(BOUNDS, 'utf8')) : {};
for (const hero of only.length ? only : HEROES) {
  const layer = k => path.join(layers, `${hero}-${k}.png`);
  if (!['body', 'head', 'bits'].every(k => fs.existsSync(layer(k)))) { console.log(`${hero}: layers missing`); continue; }
  const kit = {}, concept = read(path.join(concepts, `${hero}.png`));
  const save = (part, png, comps) => {
    const c = crop(png, comps), j = joints(part, png, comps), fit = BRIEFS[hero].fit?.[part] ?? {};
    let [x, y, w, h] = c.box, { joint, tip } = j;
    const move = (dx, dy) => { x += dx; y += dy; joint = [joint[0] + dx, joint[1] + dy]; tip = [tip[0] + dx, tip[1] + dy]; };
    if (fit.grow) { x -= w * (fit.grow - 1) / 2; y -= h * (fit.grow - 1) / 2; w *= fit.grow; h *= fit.grow; }
    if (fit.shift) move(...fit.shift);
    else if (/^(arm|tail)/.test(part) && !fit.joint) move(...settle(png, comps, concept));
    if (fit.joint) move(fit.joint[0] - joint[0], fit.joint[1] - joint[1]);
    const u = a => a.map(v => Math.round(v * 100) / 100);
    kit[part] = { box: u([x, y, w, h]), joint: u(joint), tip: u(tip) };
    const file = path.join(OUT, hero, `${part}.webp`);
    pack(c.png, file, w);
    if (part !== 'nose') { const r = rimOf(c.png); kit[part].rim = u([r.padUnits * (fit.grow ?? 1)])[0]; pack(r.png, file.replace('.webp', '-rim.webp'), w + r.padUnits * 2, RIM_PX_PER_UNIT); }
  };
  const body = read(layer('body')); save('torso', body, components(body).slice(0, 1));
  const head = read(layer('head')); save('head', head, components(head).slice(0, 1));
  const bits = cut(read(layer('bits')), BRIEFS[hero].cut);
  for (const [part, comps] of Object.entries(nameBits(components(bits), hero))) save(part, bits, comps);
  if (fs.existsSync(layer('nose'))) { const nose = read(layer('nose')); save('nose', nose, components(nose, 0.0001).slice(0, 1)); }
  bounds[hero] = Object.fromEntries(PARTS.filter(p => kit[p]).map(p => [p, kit[p]]));
  console.log(hero, JSON.stringify(bounds[hero]));
}
fs.writeFileSync(BOUNDS, `{\n${Object.entries(bounds).map(([h, k]) => ` ${JSON.stringify(h)}: ${JSON.stringify(k)}`).join(',\n')}\n}\n`);

const rows = HEROES.filter(h => bounds[h]).map(h => `  ${h}: {\n${Object.entries(bounds[h]).map(([p, b]) =>
  `    ${p}: { src: require('../../assets/heroes/${h}/${p}.webp'), box: [${b.box.join(', ')}], joint: [${b.joint.join(', ')}], tip: [${b.tip.join(', ')}]${
    b.rim ? `, rim: require('../../assets/heroes/${h}/${p}-rim.webp'), rimPad: ${b.rim}` : ''} },`).join('\n')}\n  },`);
fs.mkdirSync(path.dirname(TABLE), { recursive: true });
fs.writeFileSync(TABLE, `// Written by scripts/art/heroes/slice.mjs. Do not edit by hand.
import type { HeroKitTable } from './types';

/** Painted puppet parts. \`box\` is [x, y, width, height] in the rig's 0..100 space. */
export const HERO_KITS: HeroKitTable = {
${rows.join('\n')}
};
`);
