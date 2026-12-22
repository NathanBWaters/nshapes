#!/usr/bin/env node
/** Turns motion captures into a self-contained HTML side-by-side flipbook player. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { activeRange, frameName, num, parseArgs, readJson, runCli } from './lib.mjs';

async function loadClip(page, dir, { from, to, every, width, quality }) {
  const capture = readJson(path.join(dir, 'capture.json'));
  const frames = [];
  for (let i = from; i <= Math.min(to, capture.frames - 1); i += every) {
    const file = path.join(dir, 'frames', frameName(i));
    if (!fs.existsSync(file)) break;
    frames.push({ index: i, file });
  }
  const urls = [];
  for (let at = 0; at < frames.length; at += 12) {
    const batch = frames.slice(at, at + 12).map(f => `data:image/png;base64,${fs.readFileSync(f.file).toString('base64')}`);
    urls.push(...(await page.evaluate(async ({ list, width: w, quality: q }) => {
      const out = [], canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
      for (const src of list) {
        const img = new Image();
        img.src = src;
        await img.decode();
        canvas.width = w;
        canvas.height = Math.round(img.naturalHeight * (w / img.naturalWidth));
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        out.push(canvas.toDataURL('image/jpeg', q));
      }
      return out;
    }, { list: batch, width, quality })));
  }
  return { label: capture.label, sha: capture.sha, shot: capture.shot.id, step: capture.step, indices: frames.map(f => f.index), urls };
}

const PLAYER = `(()=>{const S=[1,.5,.25,.1];for(const el of document.querySelectorAll('.film')){const d=JSON.parse(el.querySelector('script[type="application/json"]').textContent),imgs=[...el.querySelectorAll('img.frame')],lbl=el.querySelector('.label'),rng=el.querySelector('input[type=range]'),play=el.querySelector('.play'),spd=el.querySelector('.speed'),n=Math.max(...d.clips.map(c=>c.urls.length));rng.max=String(n-1);const calm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;let i=0,on=!calm,rate=1,last=0,acc=0,hold=0,seen=true;if(window.IntersectionObserver)new IntersectionObserver(e=>{seen=e[0].isIntersecting},{rootMargin:'120px'}).observe(el);if(calm)play.textContent='Play';const show=()=>{d.clips.forEach((c,k)=>{imgs[k].src=c.urls[Math.min(i,c.urls.length-1)]});const fr=d.clips[0].indices[Math.min(i,d.clips[0].indices.length-1)];lbl.textContent=fr<0?'before the tap':'f'+fr+' · '+Math.round(fr*d.step)+' ms';rng.value=String(i)};const tick=now=>{if(on&&seen){acc+=Math.min(100,now-last)*rate;const per=d.step*d.every;while(acc>=per){acc-=per;if(hold>0){hold--;continue}if(++i>=n){i=0;hold=Math.round(500/per)}}show()}last=now;requestAnimationFrame(tick)};play.onclick=()=>{on=!on;play.textContent=on?'Pause':'Play'};spd.onclick=()=>{rate=S[(S.indexOf(rate)+1)%S.length];spd.textContent=rate===1?'Full speed':rate+'× speed'};rng.oninput=()=>{on=false;play.textContent='Play';i=Number(rng.value);show()};show();requestAnimationFrame(t=>{last=t;requestAnimationFrame(tick)})}})();`;

const CSS = `:root{--bg:#f6f3ec;--ink:#22252b;--soft:#6b6f78;--card:#fff;--line:#d9d4c7;--accent:#0f766e}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#16181c;--ink:#eceae4;--soft:#a2a6ae;--card:#20232a;--line:#343842;--accent:#5eead4}}
:root[data-theme="dark"]{--bg:#16181c;--ink:#eceae4;--soft:#a2a6ae;--card:#20232a;--line:#343842;--accent:#5eead4}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,system-ui,Segoe UI,sans-serif}
main{max-width:980px;margin:0 auto;padding:20px 16px 60px}h1{font-size:22px;margin:8px 0 4px}h2{font-size:17px;margin:0 0 2px}
p{margin:6px 0;color:var(--soft)}.film{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:18px 0}
.screens{display:flex;gap:12px;flex-wrap:wrap;margin-top:10px}.screen{flex:1 1 150px;min-width:140px;max-width:300px}
.screen b{display:block;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--soft);margin-bottom:4px}
.screen img{display:block;width:100%;height:auto;border-radius:8px;border:1px solid var(--line);background:#fff}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}
button{font:inherit;font-weight:600;color:var(--ink);background:transparent;border:1.5px solid var(--line);border-radius:8px;padding:6px 12px;min-height:36px;cursor:pointer}
button:hover{border-color:var(--accent)}input[type=range]{flex:1 1 160px;accent-color:var(--accent);min-width:120px}
.label{font-variant-numeric:tabular-nums;color:var(--soft);min-width:120px}`;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function buildFlipbook(pairs, options = {}) {
  const { width = 240, quality = 0.6, every = 1, title = 'Motion flipbook', intro } = options;
  const out = options.out ?? path.join(path.dirname(pairs[0].dirs[0]), 'flipbook.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const stub = out.replace(/\.html$/, '.loading.html');
  fs.writeFileSync(stub, '<!doctype html><meta charset="utf-8"><title>loading</title>');
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  const sections = [];
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(stub).href);
    for (const pair of pairs) {
      const captures = pair.dirs.map(d => readJson(path.join(d, 'capture.json')));
      const to = pair.to ?? (options.to ?? Math.max(...captures.map(c => activeRange(c).last ?? 0))) + 12;
      const from = pair.from ?? options.from ?? -Math.min(4, ...captures.map(c => c.preroll));
      const clips = [];
      for (const dir of pair.dirs) clips.push(await loadClip(page, dir, { from, to, every, width, quality }));
      const data = { step: clips[0].step, every, clips: clips.map(c => ({ urls: c.urls, indices: c.indices })) };
      sections.push(
        `<section class="film"><h2>${esc(pair.title)}</h2>${pair.note ? `<p>${esc(pair.note)}</p>` : ''}` +
          `<div class="screens">${clips.map(c => `<div class="screen"><b>${esc(c.label)} · ${esc(c.sha)}</b><img class="frame" alt="${esc(c.shot)} ${esc(c.label)}"></div>`).join('')}</div>` +
          `<div class="bar"><button class="play">Pause</button><button class="speed">Full speed</button><input type="range" min="0" value="0" aria-label="Frame"><span class="label"></span></div>` +
          `<script type="application/json">${JSON.stringify(data)}</script></section>`,
      );
    }
  } finally {
    await browser.close();
    fs.rmSync(stub, { force: true });
  }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main><h1>${esc(title)}</h1>${intro ? `<p>${esc(intro)}</p>` : ''}${sections.join('')}</main><script>${PLAYER}</script></body></html>`;
  fs.writeFileSync(out, html);
  return { out, bytes: Buffer.byteLength(html) };
}

runCli(import.meta.url, async () => {
  const raw = process.argv.slice(2);
  const args = parseArgs(raw);
  const pairs = [];
  raw.forEach((a, i) => {
    if (a !== '--pair' || !raw[i + 1]) return;
    const [title, dirA, dirB, from, to, note] = raw[i + 1].split('|');
    const pair = { title, dirs: [dirA, dirB].filter(Boolean).map(d => path.resolve(d)) };
    if (from) pair.from = Number(from);
    if (to) pair.to = Number(to);
    if (note) pair.note = note;
    pairs.push(pair);
  });
  if (!pairs.length) {
    if (!args._.length) throw new Error('usage: node scripts/motion/flipbook.mjs <captureDir> [<captureDir>] [--out file.html]  |  --pair "Title|dirA|dirB" …');
    const dirs = args._.map(d => path.resolve(d));
    pairs.push({ title: readJson(path.join(dirs[0], 'capture.json')).shot.id, dirs });
  }
  const result = await buildFlipbook(pairs, {
    out: typeof args.out === 'string' ? path.resolve(args.out) : undefined,
    width: num(args.width, 240),
    quality: num(args.quality, 0.6),
    every: num(args.every, 1),
    from: args.from !== undefined ? num(args.from, 0) : undefined,
    to: args.to !== undefined ? num(args.to, 0) : undefined,
    title: typeof args.title === 'string' ? args.title : undefined,
  });
  console.log(`${path.relative(process.cwd(), result.out)}  (${Math.round(result.bytes / 1024)} KB)`);
});
