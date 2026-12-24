#!/usr/bin/env node
/**
 * Cut, place and dye the repainted wardrobe.
 *
 * usage: wardrobe.mjs [item ...]     (reads source/wardrobe; without names it does everything)
 *
 * source/wardrobe/paint/<item>.webp     the painting, its pieces in one row (wardrobe.py)
 * source/wardrobe/drawings/…            the old flat drawing of every part in every colour: <item>-<part>-<colour>.webp
 * source/wardrobe/wardrobe.json         where each part sat on the pattern cat, and every item's colours
 *
 * Writes assets/heroes/wardrobe/*.webp and src/heroes/wardrobeArt.generated.ts.
 * A painting is laid over the box its drawing had. It is dyed by looking at what the drawing did: where a colour of
 * the drawing changed from one choice to another, the paint nearest that colour makes the same change.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { EDGE_FROM, RIM_PX, pack, packAll, pieces, r2, rimOf, run, soft, tmp, toLab, toRgb } from './paint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), SRC = path.join(HERE, 'source/wardrobe');
const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const ITEMS = json(path.join(HERE, 'wardrobe.json')), FIT = json(path.join(HERE, 'wardrobeFit.json')), { sockets: AT, boxes: BOXES, items: DEFS } = json(path.join(SRC, 'wardrobe.json'));
const OUT = path.join(ROOT, 'assets/heroes/wardrobe'), TABLE = path.join(ROOT, 'src/heroes/wardrobeArt.generated.ts');
const PX = 7.6, DYED_PX = 6.4;
/** Pieces painted once and worn twice, the second one mirrored: they belong to the right half of the drawing. */
const HALVES = new Set(['wing', 'rocket', 'tail', 'glass', 'lamp', 'strap']);
const GROUP = { spin: 'spin', sleeve: 'sleeve', front: 'front', strap: 'front' };
const ORIGIN = {
  hat: { x: AT.hat.x, y: AT.hat.y, k: AT.hat.bandWidth / 38, turn: 0 }, eyewear: { x: AT.eyes.x, y: AT.eyes.y, k: AT.eyes.eyeSpan / 20, turn: AT.eyes.angle },
  neck: { x: AT.neck.x, y: AT.neck.y, k: AT.neck.width / 40, turn: 0 }, outfit: { x: 50, y: 74, k: 1, turn: 0 }, cape: { x: 50, y: 57, k: 1, turn: 0 }, prop: { x: AT.handR.x, y: AT.handR.y, k: 1, turn: 0 },
};

let n = 0;
async function read(file) { const out = path.join(tmp, `in${n++}.png`); await run('dwebp', ['-quiet', file, '-o', out]); return PNG.sync.read(fs.readFileSync(out)); }
const drawing = (item, part, i) => path.join(SRC, 'drawings', `${item}-${part}-${i}.webp`);

/* ------------------------------------ dye ------------------------------------ */

const d2 = (a, b, from = 0) => { const l = (a[0] - b[from]) * 0.6, u = a[1] - b[from + 1], v = a[2] - b[from + 2]; return l * l + u * u + v * v; };
function clusters(px, k, dist) {
  let c = [px[0]];
  while (c.length < Math.min(k, px.length)) { let far = 0, at = 0; for (let i = 0; i < px.length; i += 3) { let m = 9; for (const o of c) m = Math.min(m, dist(px[i], o)); if (m > far) { far = m; at = i; } } if (far < 2e-4) break; c.push(px[at]); }
  let size = [];
  for (let t = 0; t < 14; t++) {
    const sum = c.map(o => o.map(() => 0)); size = c.map(() => 0);
    for (const p of px) { let b = 0, m = 9; c.forEach((o, i) => { const d = dist(p, o); if (d < m) { m = d; b = i; } }); size[b]++; for (let j = 0; j < p.length; j++) sum[b][j] += p[j]; }
    c = c.map((o, i) => (size[i] ? sum[i].map(v => v / size[i]) : o));
  }
  return c.map((o, i) => ({ c: o, share: size[i] / px.length })).filter(o => o.share > 0.002);
}
const solid = (png, step) => { const out = []; for (let i = 0; i < png.data.length; i += 4 * step) if (png.data[i + 3] > 235) out.push(toLab(png.data[i], png.data[i + 1], png.data[i + 2])); return out; };

/** Some drawings are partly see-through: their colours count all the same. */
const SEEN = 80;
/** What the drawing's colours turned into, as [before, after] pairs. */
async function changes(item, i) {
  const px = [];
  for (const part of Object.keys(BOXES[item])) {
    const [a, b] = await Promise.all([read(drawing(item, part, 0)), read(drawing(item, part, i))]), w = Math.min(a.width, b.width), h = Math.min(a.height, b.height);
    for (let y = 0; y < h; y += 2) for (let x = y % 3; x < w; x += 3) {
      const p = (y * a.width + x) * 4, q = (y * b.width + x) * 4;
      if (a.data[p + 3] > SEEN && b.data[q + 3] > SEEN) px.push([...toLab(a.data[p], a.data[p + 1], a.data[p + 2]), ...toLab(b.data[q], b.data[q + 1], b.data[q + 2])]);
    }
  }
  return clusters(px, 16, (p, o) => d2(p, o) + d2([p[3], p[4], p[5]], o, 3) * 0.6);
}

/** For every colour of the paint: how much of it lies on each colour of the drawing. */
async function under(item, i, paint, pairs, laid) {
  const votes = paint.map(() => pairs.map(() => 0));
  for (const { png, part, half } of laid) {
    const [a, b] = await Promise.all([read(drawing(item, part, 0)), read(drawing(item, part, i))]), [hx, hy, hw, hh] = half ?? [0, 0, a.width, a.height], step = Math.max(2, Math.round(Math.sqrt((png.width * png.height) / 9000)));
    for (let y = 0; y < png.height; y += step) for (let x = 0; x < png.width; x += step) {
      const o = (y * png.width + x) * 4, u = Math.round(hx + (x / png.width) * hw), v = Math.round(hy + (y / png.height) * hh);
      if (png.data[o + 3] < 235 || u >= Math.min(a.width, b.width) || v >= Math.min(a.height, b.height)) continue;
      const p = (v * a.width + u) * 4, q = (v * b.width + u) * 4; if (a.data[p + 3] < SEEN || b.data[q + 3] < SEEN) continue;
      const c = toLab(png.data[o], png.data[o + 1], png.data[o + 2]), was = toLab(a.data[p], a.data[p + 1], a.data[p + 2]), is = toLab(b.data[q], b.data[q + 1], b.data[q + 2]);
      votes[nearest(paint, o2 => d2(c, o2.c))][nearest(pairs, o2 => d2(was, o2.c) + d2(is, o2.c, 3) * 0.6)]++;
    }
  }
  return votes.map(v => { const all = v.reduce((x, y) => x + y, 0); return v.map(k => (all > 12 ? k / all : 0)); });
}
const nearest = (list, cost) => { let at = 0, low = 1e9; list.forEach((o, i) => { const d = cost(o); if (d < low) { low = d; at = i; } }); return at; };

/** The new colour, as strong or as faint as the paint was, leaning the same way. Adding what is left of blue to orange would make grey. */
function tint(p, [, a0, b0, , a1, b1]) {
  const was = Math.hypot(a0, b0), is = Math.hypot(a1, b1), own = Math.hypot(p[1], p[2]);
  if (was < 0.03 || is < 0.02 || own < 0.012) { const k = 0.55 * Math.min(1, Math.max(0.35, is / Math.max(0.03, was))); return [a1 + (p[1] - a0) * k, b1 + (p[2] - b0) * k]; }
  let lean = Math.atan2(p[2], p[1]) - Math.atan2(b0, a0); lean = Math.atan2(Math.sin(lean), Math.cos(lean));
  const hue = Math.atan2(b1, a1) + Math.max(-0.35, Math.min(0.35, lean * 0.45)), c = is * Math.min(1.35, 0.35 + 0.65 * (own / was));
  return [Math.cos(hue) * c, Math.sin(hue) * c];
}

function dyeing(paint, pairs, votes) {
  const marks = paint.map(({ c }, i) => {
    const at = nearest(pairs, p => d2(c, p.c) * (p.share < 0.01 ? 1.6 : 1) + (1 - Math.min(1, votes[i][pairs.indexOf(p)] * 1.8)) * 0.034);
    const best = pairs[at].c, by = best.slice(3).map((v, j) => v - best[j]), far = Math.sqrt(d2(c, best)) * (votes[i][at] > 0.4 ? 0.45 : 1);
    // Paint the drawing knows nothing about, and colours that did not change, stay as they are.
    return { c, best, by, on: (1 - soft(far, 0.13, 0.22)) * soft(Math.hypot(...by), 0.012, 0.035) };
  });
  const seen = new Map();
  return (R, G, B) => {
    const key = (R << 16) | (G << 8) | B; let q = seen.get(key);
    if (q) return q;
    const p = toLab(R, G, B), out = [0, 0, 0]; let sum = 0;
    const w = marks.map(m => { const v = Math.exp(-d2(p, m.c) / 0.0022) + 1e-9; sum += v; return v; });
    marks.forEach((m, i) => {
      const k = w[i] / sum, tone = m.best[3] / Math.max(0.2, m.best[0]), to = [0, 0, 0];
      const L = Math.min(0.985, m.best[3] + (p[0] - m.best[0]) * Math.min(1.9, Math.max(0.6, tone)));
      to[0] = L; [to[1], to[2]] = tint(p, m.best);
      for (let j = 0; j < 3; j++) out[j] += k * (p[j] + (to[j] - p[j]) * m.on);
    });
    q = toRgb(out); seen.set(key, q);
    return q;
  };
}
/** Dark cloth can turn white, but the line round it stays ink: dark paint close to the edge keeps its colour. */
function dyed(png, dye, line) {
  const { width: w, height: h, data } = png, out = new PNG({ width: w, height: h }), clear = (x, y) => x < 0 || y < 0 || x >= w || y >= h || data[(y * w + x) * 4 + 3] < 90; data.copy(out.data);
  const ring = [0.35, 0.7, 1].flatMap(k => Array.from({ length: 8 }, (_, i) => [Math.round(Math.cos((i * Math.PI) / 4) * line * k), Math.round(Math.sin((i * Math.PI) / 4) * line * k), 1.25 - k]));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; if (!data[i + 3]) continue;
    const q = dye(data[i], data[i + 1], data[i + 2]), light = (data[i] * 2 + data[i + 1] * 5 + data[i + 2]) / 8;
    let ink = 0; if (light < 80) for (const [dx, dy, k] of ring) if (k > ink && clear(x + dx, y + dy)) ink = k;
    ink = Math.min(1, ink * 1.6) * (1 - soft(light, 55, 80));
    for (let j = 0; j < 3; j++) out.data[i + j] = Math.round(q[j] + (data[i + j] - q[j]) * ink);
  }
  return out;
}

/* ----------------------------------- place ----------------------------------- */

/** Box of the right half of a drawing, in rig units. */
async function rightHalf(item, part) {
  const png = await read(drawing(item, part, 0)), [x, y] = BOXES[item][part], u = 6; let x0 = 1e4, x1 = 0, y0 = 1e4, y1 = 0;
  for (let j = 0; j < png.height; j++) for (let i = png.width >> 1; i < png.width; i++) if (png.data[(j * png.width + i) * 4 + 3] > 90) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); }
  return [x + x0 / u, y + y0 / u, (x1 - x0) / u, (y1 - y0) / u];
}

async function place(item, slot, name, png) {
  const fit = FIT[item]?.[name] ?? {}, ratio = png.height / png.width, o = ORIGIN[slot], done = (w, x, y) => ({ w: r2(w), h: r2(w * ratio), at: [r2(x), r2(y)] });
  if (name === 'sleeve') return done(fit.w ?? 12, ...(fit.at ?? [0, 0]));
  if (fit.w && fit.at) return done(fit.w, ...fit.at);
  const part = GROUP[name] ?? (slot === 'cape' ? 'back' : 'main'), [x, y, bw, bh] = HALVES.has(name) ? await rightHalf(item, part) : BOXES[item][part];
  // As big as the drawing was, whatever its proportions have become; clothes keep their width.
  const w = (slot === 'outfit' || slot === 'neck' || name === 'back' ? bw : Math.sqrt((bw * bh) / ratio)) * (fit.size ?? 1), h = w * ratio;
  const cx = x + bw / 2 - o.x, cy = (slot === 'hat' && name === 'main' ? y + bh - h / 2 : slot === 'neck' || slot === 'outfit' ? y + h / 2 : y + bh / 2) - o.y;
  const t = (-o.turn * Math.PI) / 180, dx = (cx * Math.cos(t) - cy * Math.sin(t)) / o.k, dy = (cx * Math.sin(t) + cy * Math.cos(t)) / o.k, [mx, my] = fit.by ?? [0, 0];
  return done(w / o.k, dx + mx, dy + my);
}

/* ------------------------------------ all ------------------------------------ */

async function make(def) {
  const { id, slot } = def, names = Object.keys(ITEMS[id]), png = await read(path.join(SRC, 'paint', `${id}.webp`)), cut = pieces(png, names.length), rows = [];
  const paint = clusters(cut.flatMap(p => solid(p, Math.max(5, Math.round((p.width * p.height) / 9000)))), 14, d2);
  const laid = [];
  for (const [i, name] of names.entries()) {
    const part = GROUP[name] ?? (slot === 'cape' ? 'back' : 'main'); if (FIT[id]?.[name]?.at && !GROUP[name]) continue;
    const half = HALVES.has(name) ? (([x, y, w, h]) => [(x - BOXES[id][part][0]) * 6, (y - BOXES[id][part][1]) * 6, w * 6, h * 6])(await rightHalf(id, part)) : undefined;
    laid.push({ png: cut[i], part, half });
  }
  const dyes = await Promise.all(def.sw.slice(1).map(async (_, i) => { const pairs = await changes(id, i + 1); return dyeing(paint, pairs, await under(id, i + 1, paint, pairs, laid)); }));
  for (const [i, name] of names.entries()) {
    const { w, h, at } = await place(id, slot, name, cut[i]), base = `${id}-${name}`, file = f => path.join(OUT, `${f}.webp`), src = f => `require('../../assets/heroes/wardrobe/${f}.webp')`;
    pack(cut[i], file(base), Math.max(40, w * PX), 84);
    dyes.forEach((dye, k) => pack(dyed(cut[i], dye, (cut[i].width / w) * 0.75), file(`${base}-${k + 1}`), Math.max(36, w * DYED_PX), 78));
    let edge = '';
    if (w >= EDGE_FROM) { const r = rimOf(cut[i], cut[i].width / w); pack(r.png, file(`${base}-rim`), (w + r.pad * 2) * RIM_PX, 80); edge = `, rim: ${src(`${base}-rim`)}, rimPad: ${r2(r.pad)}`; }
    rows.push(`    ${name}: { src: ${src(base)}, w: ${w}, h: ${h}, at: [${at.join(', ')}]${edge}, dyed: [${dyes.map((_, k) => src(`${base}-${k + 1}`)).join(', ')}] },`);
  }
  return `  ${id}: {\n${rows.join('\n')}\n  },`;
}

fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2), todo = DEFS.filter(d => !only.length || only.includes(d.id)), made = {};
if (only.length && fs.existsSync(TABLE)) for (const m of fs.readFileSync(TABLE, 'utf8').matchAll(/^ {2}(\w+): \{\n[\s\S]*?^ {2}\},/gm)) made[m[1]] = m[0];
let next = 0; const failed = [];
await Promise.all(Array.from({ length: 6 }, async () => { while (next < todo.length) { const d = todo[next++]; try { made[d.id] = await make(d); } catch (e) { failed.push(`${d.id}: ${e.message.split('\n')[0].slice(0, 160)}`); } } }));
const count = await packAll();
fs.writeFileSync(TABLE, `// Written by scripts/art/heroes/wardrobe.mjs. Do not edit by hand.\nimport type { WardrobeArtTable } from './wardrobe';\n\n/** The painted wardrobe: where each piece sits, and what it looks like in every colour after the first. */\nexport const WARDROBE_ART = {\n${DEFS.filter(d => made[d.id]).map(d => made[d.id]).join('\n')}\n} as const satisfies WardrobeArtTable;\n`);
console.log(`${todo.length - failed.length} items, ${count} pictures${failed.length ? `\nFAILED\n${failed.join('\n')}` : ''}`);
if (failed.length) process.exitCode = 1;
