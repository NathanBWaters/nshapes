#!/usr/bin/env node
/** Deterministic virtual-clock frame capture for TrioEvo animations. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { chromium } from 'playwright';
import { DEFAULT_BASE, FRAME_MS, OUT_ROOT, PHONE, decodePng, diffFrames, frameName, gitSha, num, padBox, parseArgs, png, runCli, unionBox, writeJson } from './lib.mjs';
import { analyze } from './analyze.mjs';
import { exportClip } from './exportClip.mjs';
import { buildDefaultSheets } from './sheet.mjs';
import { describeShots, resolveShot } from './shots.mjs';

const EPOCH = Date.UTC(2026, 0, 15, 20, 0, 0);

function seedRandom(seed) {
  let s = seed >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function installProbes() {
  const nativeRaf = window.requestAnimationFrame.bind(window);
  try {
    const audio = window.BaseAudioContext?.prototype, ctx = window.AudioContext?.prototype;
    if (audio) {
      Object.defineProperty(audio, 'currentTime', { configurable: true, get: () => performance.now() / 1000 });
      Object.defineProperty(audio, 'state', { configurable: true, get: () => 'running' });
    }
    if (ctx) { const wake = ctx.resume; ctx.resume = function resume() { try { wake.call(this).catch(() => {}); } catch {} return Promise.resolve(); }; }
  } catch { /* no Web Audio */ }

  const state = { ids: new WeakMap(), next: 1, fresh: [], anims: new WeakMap() };
  const describe = el => {
    const own = el.getAttribute?.('data-testid'), near = !own && el.closest ? el.closest('[data-testid]') : null;
    const tag = el.tagName ? el.tagName.toLowerCase() : 'node', aria = el.getAttribute?.('aria-label');
    const text = el.childElementCount <= 4 ? (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 22) : '';
    return (own ? `#${own}` : near ? `${near.getAttribute('data-testid')}›${tag}` : tag) + (aria ? ` [${aria.slice(0, 22)}]` : '') + (text ? ` "${text}"` : '');
  };
  const measure = extra => {
    const rows = [], seen = new Set(), memo = new Map();
    const shown = el => {
      if (!el || el === document.documentElement) return 1;
      if (memo.has(el)) return memo.get(el);
      const cs = getComputedStyle(el);
      const v = cs.display === 'none' || cs.visibility === 'hidden' ? 0 : Number(cs.opacity) * shown(el.parentElement);
      memo.set(el, v);
      return v;
    };
    const visit = el => {
      if (seen.has(el)) return;
      seen.add(el);
      const r = el.getBoundingClientRect();
      if (r.width < 1 && r.height < 1) return;
      let id = state.ids.get(el);
      if (!id) { id = state.next++; state.ids.set(el, id); state.fresh.push([id, describe(el)]); }
      const t = getComputedStyle(el).transform, m = t && t !== 'none' ? t.match(/matrix(3d)?\(([^)]+)\)/) : null;
      const v = m ? m[2].split(',').map(Number) : null;
      const angle = v ? Math.round(Math.atan2(v[1], v[0]) * (1800 / Math.PI)) / 10 : 0;
      rows.push([id, Math.round((r.x + r.width / 2) * 10) / 10, Math.round((r.y + r.height / 2) * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10, Math.round(shown(el) * 1000) / 1000, angle]);
    };
    for (const sel of ['[style*="transform"],[style*="opacity"]', ...(extra || [])]) document.querySelectorAll(sel).forEach(visit);
    const fresh = state.fresh; state.fresh = [];
    return { rows, fresh };
  };
  const sync = (virtualNow, step) => {
    let count = 0;
    for (const a of document.getAnimations()) {
      count++;
      let info = state.anims.get(a);
      if (!info) { info = { t0: virtualNow - step }; state.anims.set(a, info); try { a.pause(); } catch {} }
      const local = Math.max(0, virtualNow - info.t0);
      try {
        const end = a.effect?.getComputedTiming ? a.effect.getComputedTiming().endTime : Infinity;
        if (Number.isFinite(end) && local >= end) a.finish(); else a.currentTime = local;
      } catch {}
    }
    for (const svg of document.querySelectorAll('svg')) {
      if (svg.querySelector?.('animate,animateTransform,animateMotion,set')) try { svg.pauseAnimations(); svg.setCurrentTime(virtualNow / 1000); } catch {}
    }
    return count;
  };
  const turns = n => new Promise(res => { let h = n; const hop = () => { if (--h <= 0) return res(true); const c = new MessageChannel(); c.port1.onmessage = hop; c.port2.postMessage(0); }; hop(); });
  const realFrame = () => new Promise(res => nativeRaf(() => nativeRaf(() => res(true))));
  const flush = async () => { await turns(12); for (let i = 0; i < 2; i++) { await realFrame(); await turns(12); } return true; };
  const present = sel => [...document.querySelectorAll(sel)].some(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  const regions = () => [...document.querySelectorAll('[data-testid]')].map(el => [el.getAttribute('data-testid'), el.getBoundingClientRect()])
    .filter(([, r]) => r.width >= 1 && r.height >= 1).map(([id, r]) => [id, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]);
  window.__motion = { measure, sync, flush, present, regions };
}

const toSelector = target => (/[[\].#>:= ]/.test(target) ? target : `[data-testid="${target}"]`);

async function resolveClip(page, clip, viewport) {
  if (!clip) return null;
  const what = typeof clip === 'string' ? toSelector(clip) : "the shot's clip";
  let box = typeof clip === 'function' ? await clip(page) : clip;
  if (typeof box === 'string') box = await page.locator(toSelector(box)).first().boundingBox();
  if (!box) throw new Error(`The shot is clipped to ${what}, which is not on the page. Capturing the whole screen instead would measure the wrong thing.`);
  const x = Math.max(0, Math.floor(box.x)), y = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(viewport.width, Math.ceil(box.x + box.width)), y1 = Math.min(viewport.height, Math.ceil(box.y + box.height));
  if (x1 - x < 8 || y1 - y < 8) throw new Error(`The shot is clipped to ${what}, which is off screen (at ${Math.round(box.x)},${Math.round(box.y)}, ${Math.round(box.width)}×${Math.round(box.height)}). Scroll it into view in the shot's prepare step: h.reveal(target).`);
  return { x, y, width: x1 - x, height: y1 - y };
}

async function captureOnce(shot, opts, outDir) {
  const viewport = shot.viewport ?? PHONE, step = opts.step, framesDir = path.join(outDir, 'frames');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });

  const browser = await chromium.launch({ headless: !opts.headed, args: ['--mute-audio', ...(opts.gpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [])] });
  const context = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
  await context.route(url => !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname), route => route.abort());
  if (opts.seed != null) await context.addInitScript(seedRandom, opts.seed);
  await context.addInitScript(installProbes);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(String(e).slice(0, 300)));
  let inflight = 0, netAt = Date.now(), virtual = 0;
  page.on('request', () => { inflight++; netAt = Date.now(); });
  const settled = () => { inflight = Math.max(0, inflight - 1); netAt = Date.now(); };
  page.on('requestfinished', settled); page.on('requestfailed', settled);

  await page.clock.install({ time: EPOCH });
  await page.clock.pauseAt(EPOCH + 1000);

  const inPage = (fn, arg) => page.evaluate(fn, arg).catch(() => null);
  const flush = () => inPage(() => window.__motion?.flush() ?? null);
  const present = async target => typeof target === 'function' ? !!(await target(page)) : !!(await inPage(s => window.__motion?.present(s) ?? false, toSelector(target)));
  const advance = async ms => { await page.clock.runFor(ms); virtual += ms; await flush(); };
  const until = async (target, { timeout = 90000, chunk = step } = {}) => {
    const deadline = Date.now() + timeout;
    let stalled = Date.now(), moving = false;
    for (;;) {
      await flush();
      if (await present(target)) return;
      if (Date.now() > deadline) throw new Error(`Timed out after ${timeout} ms waiting for ${typeof target === 'string' ? toSelector(target) : 'a condition'} (shot "${shot.id}"). Is the route right, and does that test id exist?`);
      if (inflight > 0 && Date.now() - netAt < 1500) { stalled = Date.now(); await page.waitForTimeout(20); continue; }
      if (!moving && Date.now() - stalled < 250) { await page.waitForTimeout(15); continue; }
      moving = true; await advance(chunk);
    }
  };
  const helpers = {
    base: opts.base, reduced: opts.reduced, page, until, advance, present,
    tap: target => page.locator(toSelector(target)).first().click(),
    reveal: async target => { await inPage(sel => document.querySelector(sel)?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }), toSelector(target)); await flush(); },
    go: async target => { await until(target); await page.locator(toSelector(target)).first().click(); await flush(); },
    evaluate: (fn, arg) => page.evaluate(fn, arg),
  };

  const url = opts.base.replace(/\/$/, '') + shot.path;
  try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); }
  catch (e) { await browser.close(); throw new Error(`Could not open ${url}\n  ${String(e.message).split('\n')[0]}\n  Is the web dev server running? Start it with: npx expo start --web --port ${new URL(opts.base).port || 8099}`); }
  try { await shot.ready(page, helpers); if (shot.prepare) await shot.prepare(page, helpers); }
  catch (e) {
    await page.screenshot({ path: path.join(outDir, 'stuck.png') }).catch(() => {});
    await browser.close();
    throw new Error(`${String(e.message).split('\n')[0]}\n  What the screen showed is in ${path.relative(process.cwd(), path.join(outDir, 'stuck.png'))}${problems.length ? `\n  Page errors: ${problems.slice(0, 3).join(' | ')}` : ''}`);
  }
  await advance(shot.settleMs ?? 320);
  const clip = await resolveClip(page, shot.clip, viewport), bounds = clip ?? { x: 0, y: 0, width: viewport.width, height: viewport.height };
  const tracks = new Map(), regions = new Map(), activity = [], boxes = [], hashes = [];
  let roi = null, prev = null, cssAnimations = 0;
  const canDiff = !!png(), startedAt = virtual;

  const noteRegions = async () => {
    for (const [name, x, y, width, height] of (await inPage(() => window.__motion.regions())) ?? []) {
      const box = { x: x - bounds.x, y: y - bounds.y, width, height };
      if (box.x + box.width >= 0 && box.y + box.height >= 0 && box.x <= bounds.width && box.y <= bounds.height) regions.set(name, unionBox(regions.get(name) ?? null, box));
    }
  };
  const grab = async index => {
    cssAnimations = Math.max(cssAnimations, (await inPage(([t, s]) => window.__motion.sync(t, s), [virtual, step])) ?? 0);
    if (index >= 0 && opts.measure) {
      const got = await inPage(extra => window.__motion.measure(extra), (shot.track ?? []).map(toSelector));
      if (got) {
        for (const [id, label] of got.fresh) tracks.set(id, { id, label, first: index, s: [], last: index });
        for (const row of got.rows) {
          const t = tracks.get(row[0]);
          if (!t) continue;
          const x = row[1] - bounds.x, y = row[2] - bounds.y;
          if (x + row[3] / 2 < 0 || y + row[4] / 2 < 0 || x - row[3] / 2 > bounds.width || y - row[4] / 2 > bounds.height) continue;
          t.s.push([index, x, y, row[3], row[4], row[5], row[6]]); t.last = index;
        }
      }
    }
    const buffer = await page.screenshot({ clip: clip ?? undefined, type: 'png', animations: 'allow', caret: 'hide' });
    fs.writeFileSync(path.join(framesDir, frameName(index)), buffer);
    hashes.push(crypto.createHash('sha1').update(buffer).digest('hex'));
    let changed = 0, box = null;
    if (canDiff) {
      const img = decodePng(buffer);
      if (prev) { const d = diffFrames(prev, img); changed = d.changed; box = d.box; if (index >= 0 && d.box) roi = unionBox(roi, d.box); }
      prev = img;
    }
    activity.push(changed); boxes.push(box ? [box.x, box.y, box.width, box.height] : null);
    return changed;
  };

  for (let i = -opts.preroll; i < 0; i++) { if (i > -opts.preroll) await advance(step); await grab(i); }
  const ambient = typeof shot.ambient === 'number' ? shot.ambient : opts.preroll > 1 ? Math.max(0, ...activity.slice(1)) : 0;
  const quiet = ambient * 1.5 + 2, triggerAt = (await inPage(() => performance.now())) ?? 0;
  await shot.trigger(page, helpers); await flush();

  const actions = [...(shot.actions ?? [])].sort((a, b) => a.at - b.at);
  const fixed = opts.frames === 'auto' ? (typeof shot.frames === 'number' ? shot.frames : null) : opts.frames;
  const max = fixed ?? opts.max, minFrames = shot.minFrames ?? 24, quietFrames = shot.quietFrames ?? 18;
  let calm = 0, count = 0;
  let stopped = fixed ? `ran its fixed ${fixed} frames` : `hit the ${max}-frame limit while still moving (pass --frames N or --max N)`;
  for (let i = 0; i < max; i++) {
    while (actions.length && actions[0].at === i) { await actions.shift().do(page, helpers); await flush(); }
    if (i > 0) await advance(step);
    const changed = await grab(i);
    if (i % 8 === 0) await noteRegions();
    count = i + 1;
    calm = changed <= quiet ? calm + 1 : 0;
    if (!fixed && !actions.length && i >= minFrames && calm >= quietFrames) { stopped = `stopped by itself after ${quietFrames} still frames`; break; }
  }
  await noteRegions();

  for (const t of tracks.values()) if (t.last < count - 1) t.gone = t.last + 1;
  const moved = [...tracks.values()].filter(t => {
    if (!t.s.length) return false;
    if (t.first > 0 || t.gone != null) return true;
    const a = t.s[0];
    return t.s.some(r => Math.abs(r[1] - a[1]) > 0.6 || Math.abs(r[2] - a[2]) > 0.6 || Math.abs(r[3] - a[3]) > 0.6 || Math.abs(r[4] - a[4]) > 0.6 || Math.abs(r[5] - a[5]) > 0.01 || Math.abs(r[6] - a[6]) > 0.3);
  });

  let seam = null;
  if (shot.loop?.frames && canDiff && count > shot.loop.frames) {
    const a = decodePng(fs.readFileSync(path.join(framesDir, frameName(0)))), b = decodePng(fs.readFileSync(path.join(framesDir, frameName(shot.loop.frames))));
    seam = { frame: shot.loop.frames, ratio: diffFrames(a, b, 16).changed / (a.width * a.height) };
  }
  const cueLog = await inPage(() => (Array.isArray(window.__trioevoCueLog) ? window.__trioevoCueLog.map(c => ({ name: String(c.name), t: Number(c.t) })) : null));
  const cues = cueLog ? cueLog.filter(c => Number.isFinite(c.t) && c.t >= triggerAt - step).map(c => ({ name: c.name, frame: Math.round(((c.t - triggerAt) / step) * 10) / 10 })) : null;
  await browser.close();

  const capture = {
    shot: { id: shot.id, about: shot.about ?? '', path: shot.path, mute: shot.mute ?? [] },
    label: opts.label, url, sha: gitSha(), at: new Date().toISOString(), step, dpr: opts.dpr, viewport, clip, size: bounds,
    preroll: opts.preroll, ambient, frames: count, reduced: !!opts.reduced, seed: opts.seed, warmupMs: startedAt, stopped,
    activity, boxes, roi: roi ? padBox(roi, 10, { width: bounds.width * opts.dpr, height: bounds.height * opts.dpr }) : null,
    cssAnimations, regions: Object.fromEntries([...regions.entries()].map(([n, b]) => [n, [b.x, b.y, b.width, b.height]])),
    cues, seam, problems, tracks: moved,
  };
  writeJson(path.join(outDir, 'capture.json'), capture);
  return { capture, hashes };
}

function checkRepeatability(first, again, outDir, opts) {
  const n = Math.min(first.hashes.length, again.hashes.length);
  const area = first.capture.size.width * first.capture.size.height * opts.dpr * opts.dpr;
  let worst = 0, worstAt = null, off = 0, drift = 0;
  for (let i = 0; i < n; i++) {
    if (first.hashes[i] === again.hashes[i]) continue;
    const name = frameName(i - opts.preroll);
    const d = diffFrames(decodePng(fs.readFileSync(path.join(outDir, 'frames', name))), decodePng(fs.readFileSync(path.join(outDir + '.again', 'frames', name))));
    if (d.changed > area * 0.004) off++;
    if (d.changed > worst) { worst = d.changed; worstAt = i - opts.preroll; }
  }
  const sign = t => `${t.label}|${t.first}|${Math.round(t.s[0]?.[1] ?? 0)},${Math.round(t.s[0]?.[2] ?? 0)}|${Math.round(t.s[0]?.[3] ?? 0)}`;
  const other = new Map();
  for (const t of again.capture.tracks) if (!other.has(sign(t))) other.set(sign(t), t);
  const strays = new Map();
  for (const t of first.capture.tracks) {
    const u = other.get(sign(t));
    let d = u ? 0 : Infinity;
    if (u) {
      const byFrame = new Map(u.s.map(r => [r[0], r]));
      for (const r of t.s) { const q = byFrame.get(r[0]); if (q) for (let j = 1; j <= 4; j++) d = Math.max(d, Math.abs(r[j] - q[j])); }
    }
    if (d > 1.5) strays.set(t.label, Math.max(strays.get(t.label) ?? 0, d));
    if (Number.isFinite(d)) drift = Math.max(drift, d);
  }
  const where = worstAt == null ? '' : worstAt < 0 ? `pre${worstAt}` : `f${worstAt}`;
  const who = [...strays.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([l, d]) => `${l} (${Number.isFinite(d) ? `${Math.round(d)} px` : 'only in one run'})`);
  return off === 0 && !strays.size
    ? `repeatable: a second capture matched (largest difference ${worst} px${where ? ` on ${where}` : ''}; measured positions within ${Math.round(drift * 10) / 10} px).`
    : off === 0
      ? `repeatable to the eye: a second capture gave the same pictures (largest difference ${worst} px${where ? ` on ${where}` : ''}). ${strays.size} element group(s) sat a few pixels apart: ${who.join('; ')}.`
      : `NOT fully repeatable: a second capture differs on ${off} of ${n} frames (worst ${worst} px on ${where}). ${strays.size ? `${strays.size} element group(s) moved differently: ${who.join('; ')}.` : 'Measured positions matched, so the difference is in drawing only.'}`;
}

runCli(import.meta.url, async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.list || !args._.length) {
    console.log(describeShots());
    if (!args.list) console.log('\nusage: node scripts/motion/capture.mjs <shot> [--label before] [--base URL] [--frames N] [--twice] [--reduced]');
    return;
  }
  const shot = resolveShot(args._[0]);
  const opts = {
    base: typeof args.base === 'string' ? args.base : DEFAULT_BASE, label: typeof args.label === 'string' ? args.label : 'run',
    step: num(args.step, shot.step ?? FRAME_MS), preroll: num(args.preroll, shot.preroll ?? 8), dpr: num(args.dpr, 1),
    max: num(args.max, shot.maxFrames ?? 240), frames: args.frames === undefined || args.frames === 'auto' ? 'auto' : num(args.frames, 'auto'),
    reduced: !!args.reduced, seed: args['no-seed'] ? null : num(args.seed, 7), measure: !args['no-measure'], headed: !!args.headed, gpu: !!args.gpu,
  };
  const outDir = typeof args.out === 'string' ? path.resolve(args.out) : path.join(OUT_ROOT, shot.id.replace(/[^a-zA-Z0-9._-]+/g, '-'), opts.label);
  const first = await captureOnce(shot, opts, outDir);
  if (args.twice) {
    const again = await captureOnce(shot, { ...opts, frames: first.capture.frames }, outDir + '.again');
    first.capture.determinism = checkRepeatability(first, again, outDir, opts);
    writeJson(path.join(outDir, 'capture.json'), first.capture);
    fs.rmSync(outDir + '.again', { recursive: true, force: true });
  }
  const { report } = analyze(outDir);
  const sheets = args['no-sheets'] ? [] : await buildDefaultSheets(outDir);
  const clipResult = args.clip || args['slowmo-impact'] ? exportClip(outDir, {
    slowmoImpact: !!args['slowmo-impact'], vertical: args['no-vertical'] ? false : args.vertical !== 'false',
    fit: typeof args.fit === 'string' ? args.fit : 'pad',
    formats: typeof args['clip-formats'] === 'string' ? args['clip-formats'].split(',') : undefined,
    impactFrame: args['impact-frame'] !== undefined ? num(args['impact-frame'], undefined) : undefined,
  }) : null;
  const rel = p => path.relative(process.cwd(), p);
  console.log(report);
  if (first.capture.problems.length) console.log(`Page errors during capture:\n- ${first.capture.problems.slice(0, 5).join('\n- ')}\n`);
  console.log('## Files\n');
  console.log(`- ${rel(path.join(outDir, 'report.md'))}`);
  for (const s of sheets) console.log(`- ${rel(s.file)}  (${s.about})`);
  if (clipResult) {
    console.log(`- ${rel(clipResult.manifestPath)}  (PR clip manifest${clipResult.manifest.slowmoImpact ? `, 0.5× impact slow-mo around f${clipResult.manifest.impactFrame}` : ''})`);
    for (const out of clipResult.exported) console.log(`- ${rel(out.file)}  (PR ${out.format.toUpperCase()} clip)`);
    if (clipResult.ffmpegMissing) console.log(`- (ffmpeg not in PATH — install ffmpeg and run \`node scripts/motion/exportClip.mjs ${rel(outDir)}${clipResult.manifest.slowmoImpact ? ' --slowmo-impact' : ''}\`)`);
  }
  console.log(`- ${rel(path.join(outDir, 'frames'))}/f000.png … one PNG per frame (p00N.png = before the trigger)`);
});
