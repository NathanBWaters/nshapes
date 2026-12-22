#!/usr/bin/env node
/** Renders contact sheets, cropped strips, and before/after comparisons from motion captures. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { activeRange, frameLabel, frameName, num, parseArgs, readJson, runCli, unionBox } from './lib.mjs';

const SHEET_WIDTH = 1500;
const GAP = 3;
const PAD = { value: 16 };

const imageSize = c => ({ width: Math.round(c.size.width * c.dpr), height: Math.round(c.size.height * c.dpr) });
const clampAuto = (box, full) => (!box || box.width * box.height > full.width * full.height * 0.7 ? { x: 0, y: 0, ...full } : box);

function parseRoi(value, capture) {
  const full = imageSize(capture);
  if (!value || value === 'full') return { x: 0, y: 0, ...full };
  if (value === 'auto') return clampAuto(capture.roi, full);
  const parts = String(value).split(',').map(Number);
  if (parts.length === 4 && parts.every(Number.isFinite)) return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
  const region = capture.regions?.[value];
  if (!region) {
    throw new Error(`--roi "${value}" is not auto, full, x,y,w,h or a test id seen in this capture. Seen: ${Object.keys(capture.regions ?? {}).slice(0, 40).join(', ')}`);
  }
  const pad = PAD.value, d = capture.dpr;
  const x = Math.max(0, (region[0] - pad) * d);
  const y = Math.max(0, (region[1] - pad) * d);
  return { x, y, width: Math.min(full.width - x, (region[2] + pad * 2) * d), height: Math.min(full.height - y, (region[3] + pad * 2) * d) };
}

async function render({ rows, roi, full, cols, out, title }) {
  const thumbW = Math.max(40, Math.min(Math.floor((SHEET_WIDTH - GAP * (cols + 1)) / cols), Math.round(roi.width * 2)));
  const scale = thumbW / roi.width;
  const thumbH = Math.round(roi.height * scale);
  const cell = c =>
    `<div class="c" style="width:${thumbW}px;height:${thumbH}px"><img src="${pathToFileURL(c.file).href}" style="width:${Math.round(full.width * scale)}px;margin-left:${-Math.round(roi.x * scale)}px;margin-top:${-Math.round(roi.y * scale)}px"><b class="${c.tone ?? ''}">${c.label}</b></div>`;
  const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#16161a;font:11px/1.25 -apple-system,system-ui,sans-serif;color:#fff}
h1{font-size:12px;font-weight:600;margin:0;padding:4px 6px;color:#cfd2da}.r{display:flex;gap:${GAP}px;padding:0 ${GAP}px ${GAP}px}
.c{position:relative;overflow:hidden;background:#2a2a30;flex:none}.c img{display:block;max-width:none}
.c b{position:absolute;left:0;top:0;background:rgba(0,0,0,.74);padding:1px 4px;font-weight:700;white-space:nowrap}
.c b.a{background:rgba(120,60,0,.86)}.c b.b{background:rgba(0,90,60,.9)}
</style><h1>${title}</h1>${rows.map(r => `<div class="r">${r.cells.map(cell).join('')}</div>`).join('')}`;
  const htmlFile = out.replace(/\.png$/, '.html');
  fs.writeFileSync(htmlFile, html);
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: cols * (thumbW + GAP) + GAP, height: 400 } });
    await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
    await page.screenshot({ path: out, fullPage: true });
  } finally {
    await browser.close();
    fs.rmSync(htmlFile, { force: true });
  }
  return out;
}

const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const cellsFor = (dir, c, frames, tone, prefix = '') =>
  frames.map(i => ({ file: path.join(dir, 'frames', frameName(i)), label: prefix + frameLabel(i, c.step), tone }));

function pickFrames(capture, { from, to, every, limit }) {
  const last = capture.frames - 1;
  const a = Math.max(-capture.preroll, Math.min(last, from));
  const b = Math.max(a, Math.min(last, to));
  let step = Math.max(1, every ?? 1);
  if (limit) while ((b - a) / step + 1 > limit) step++;
  const frames = [];
  for (let i = a; i <= b; i += step) frames.push(i);
  return { frames, step };
}

export async function buildSheet(dir, options = {}) {
  const capture = readJson(path.join(dir, 'capture.json'));
  const full = imageSize(capture);
  const roi = parseRoi(options.roi ?? 'full', capture);
  const cols = options.cols ?? 8;
  const { frames, step } = pickFrames(capture, { from: options.from ?? 0, to: options.to ?? capture.frames - 1, every: options.every, limit: options.limit });
  const out = options.out ?? path.join(dir, `sheet-f${frames[0]}-f${frames[frames.length - 1]}.png`);
  const title = `${capture.shot.id} [${capture.label}] · f${frames[0]}–f${frames[frames.length - 1]}${step > 1 ? ` every ${step}` : ''} · ${capture.step} ms per frame${roi.width < full.width ? ' · cropped to the motion' : ''}`;
  await render({ rows: chunk(cellsFor(dir, capture, frames), cols).map(cells => ({ cells })), roi, full, cols, out, title });
  return out;
}

export async function buildDefaultSheets(dir) {
  const capture = readJson(path.join(dir, 'capture.json'));
  const ar = activeRange(capture);
  const first = ar.first ?? 0, last = ar.last ?? Math.max(0, capture.frames - 1);
  const contact = await buildSheet(dir, { from: capture.preroll ? -1 : 0, to: Math.min(capture.frames - 1, last + 4), limit: 24, roi: 'full', out: path.join(dir, 'contact.png') });
  const from = Math.max(0, first - 1);
  const strip = await buildSheet(dir, { from, to: Math.min(capture.frames - 1, from + 15), every: 1, roi: 'auto', out: path.join(dir, 'strip.png') });
  return [
    { file: contact, about: 'the whole effect as a storyboard' },
    { file: strip, about: `16 consecutive frames from f${from}, cropped to the motion` },
  ];
}

export async function buildCompare(dirA, dirB, options = {}) {
  const [a, b] = [readJson(path.join(dirA, 'capture.json')), readJson(path.join(dirB, 'capture.json'))];
  const [ra, rb] = [activeRange(a), activeRange(b)];
  const full = imageSize(a);
  const roi = (options.roi ?? 'auto') === 'auto' ? clampAuto(unionBox(a.roi, b.roi), full) : parseRoi(options.roi, a);
  const cols = options.cols ?? 8;
  const from = options.from ?? Math.max(0, Math.min(ra.first ?? 0, rb.first ?? 0) - 1);
  const to = options.to ?? Math.max(ra.last ?? a.frames - 1, rb.last ?? b.frames - 1) + 2;
  const { frames, step } = pickFrames({ ...a, frames: Math.max(a.frames, b.frames) }, { from, to, every: options.every, limit: options.limit ?? 24 });
  const rows = [];
  for (const part of chunk(frames, cols)) {
    rows.push({ cells: cellsFor(dirA, a, part.filter(i => i < a.frames), 'a', `${a.label} `) });
    rows.push({ cells: cellsFor(dirB, b, part.filter(i => i < b.frames), 'b', `${b.label} `) });
  }
  const out = options.out ?? path.join(dirB, `compare-${a.label}-vs-${b.label}.png`);
  const title = `${a.shot.id}: ${a.label} (brown labels, @${a.sha}) above ${b.label} (green labels, @${b.sha}) · f${frames[0]}–f${frames[frames.length - 1]}${step > 1 ? ` every ${step}` : ''} · ${a.step} ms per frame · ${frames.filter(i => i < a.frames).length} frames each`;
  await render({ rows: rows.filter(r => r.cells.length), roi, full, cols, out, title });
  return out;
}

runCli(import.meta.url, async () => {
  const args = parseArgs(process.argv.slice(2));
  const opt = {
    from: args.from !== undefined ? num(args.from, 0) : undefined,
    to: args.to !== undefined ? num(args.to, 0) : undefined,
    every: args.every !== undefined ? num(args.every, 1) : undefined,
    cols: args.cols !== undefined ? num(args.cols, 8) : undefined,
    limit: args.limit !== undefined ? num(args.limit, 24) : undefined,
    roi: typeof args.roi === 'string' ? args.roi : undefined,
    out: typeof args.out === 'string' ? path.resolve(args.out) : undefined,
  };
  if (args.pad !== undefined) PAD.value = num(args.pad, 16);
  if (args.compare) {
    const [a, b] = args.compare === true ? [args._[0], args._[1]] : [args.compare, args._[0]];
    if (!a || !b) throw new Error('usage: node scripts/motion/sheet.mjs --compare <beforeDir> <afterDir>');
    console.log(path.relative(process.cwd(), await buildCompare(path.resolve(a), path.resolve(b), opt)));
    return;
  }
  const dir = args._[0];
  if (!dir) throw new Error('usage: node scripts/motion/sheet.mjs <captureDir> [--from A --to B --every N --cols C --roi auto|full|x,y,w,h]');
  if (opt.from === undefined && opt.to === undefined) {
    for (const s of await buildDefaultSheets(path.resolve(dir))) console.log(`${path.relative(process.cwd(), s.file)}  (${s.about})`);
    return;
  }
  console.log(path.relative(process.cwd(), await buildSheet(path.resolve(dir), { roi: 'auto', ...opt })));
});
