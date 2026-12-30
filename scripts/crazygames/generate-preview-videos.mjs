#!/usr/bin/env node
/**
 * Captures and stitches the 2 mandatory CrazyGames muted hover preview videos
 * from live Summit Peak gameplay (zero audio, cover opening frame, full-bleed,
 * zero cursor, zero black frames/bars, 16-18s, H.264 yuv420p, <= 50 MB):
 *   - store-assets/crazygames/preview-landscape-1920x1080.mp4 (1920x1080, 16:9)
 *   - store-assets/crazygames/preview-portrait-1080x1620.mp4  (1080x1620, 2:3)
 *
 * Requires a local TrioEvo web dev server (default http://127.0.0.1:8162):
 *   npx expo start --web --port 8162
 *   node scripts/crazygames/generate-preview-videos.mjs
 *
 * Optional flags:
 *   --base=http://127.0.0.1:8162
 *   --contact-sheets=/path/to/dir   (writes 4-frame QA contact sheets for visual inspection)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'store-assets', 'crazygames');
const DEFAULT_BASE_URL = process.env.CRAZYGAMES_PREVIEW_BASE_URL || 'http://127.0.0.1:8162';

const STORAGE = {
  'trioevo-storage\\spotlight_guides_v1': JSON.stringify({ version: 1, seenIds: [], disabledAll: true }),
  'trioevo-storage\\summit_progress': JSON.stringify({
    v: 1,
    demoDone: true,
    climbs: 6,
    lastHero: 'Orange Tabby',
    lastDifficulty: 'big_brain',
    taught: ['color', 'shape', 'number', 'shading'],
    practice: {},
  }),
};

const HIDE_CURSOR_CSS = `
  *, *::before, *::after {
    cursor: none !important;
    caret-color: transparent !important;
  }
`;

function checkTool(bin) {
  const res = spawnSync(bin, ['-version'], { stdio: 'ignore' });
  if (res.error || res.status !== 0) {
    throw new Error(`Required tool "${bin}" not found in PATH. Install ffmpeg (e.g. \`brew install ffmpeg\`).`);
  }
}

function ffprobeJson(filePath) {
  const raw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath],
    { encoding: 'utf8' },
  );
  return JSON.parse(raw);
}

function probeDuration(filePath) {
  const info = ffprobeJson(filePath);
  const fmtDur = Number(info.format?.duration);
  if (Number.isFinite(fmtDur) && fmtDur > 0) return fmtDur;
  const vStream = (info.streams || []).find((s) => s.codec_type === 'video');
  const sDur = Number(vStream?.duration);
  if (Number.isFinite(sDur) && sDur > 0) return sDur;
  // WebM written by Chromium sometimes omits duration metadata in headers — count packets cleanly.
  const pktRaw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', filePath],
    { encoding: 'utf8' },
  );
  const pts = pktRaw
    .trim()
    .split(/\s+/)
    .map(Number)
    .filter((v) => Number.isFinite(v));
  return pts.length ? pts[pts.length - 1] + 0.04 : 0;
}

/** Parses rendered TrioEvo card aria-labels and picks a clean valid 3-card Set (preferring non-trap cards). */
async function findValidSetIndices(page) {
  const rawCards = await page.locator('[data-testid^="card-slot-"]').evaluateAll((els) =>
    els.map((el, idx) => {
      const lbl = (
        el.getAttribute('aria-label') ||
        el.querySelector('[aria-label]')?.getAttribute('aria-label') ||
        ''
      ).toLowerCase();
      return { idx, lbl };
    }),
  );

  const parsed = rawCards
    .map(({ idx, lbl }) => {
      if (!lbl || lbl.includes('locked') || lbl.includes('frozen') || lbl.includes('crystal')) return null;
      const m = lbl.match(/\b([123])\s+(orange|blue|purple)\s+(solid|striped|open)\s+(circle|triangle|bolt)\b/);
      if (!m) return null;
      return {
        idx,
        number: Number(m[1]),
        color: m[2],
        shading: m[3],
        shape: m[4],
        isTrap: lbl.includes('trap') || lbl.includes('bomb') || lbl.includes('spike'),
        isWild: lbl.includes('wild'),
      };
    })
    .filter(Boolean);

  // Detect active traits from visible trait badges (fallback to all 4 traits).
  const bodyText = await page.evaluate(() => document.body.innerText || '');
  const attrs = [];
  if (/\bAll 4 traits\b/i.test(bodyText)) {
    attrs.push('color', 'shape', 'number', 'shading');
  } else {
    if (/\bColor\b/.test(bodyText)) attrs.push('color');
    if (/\bShape\b/.test(bodyText)) attrs.push('shape');
    if (/\bCount\b/.test(bodyText)) attrs.push('number');
    if (/\bShading\b/.test(bodyText)) attrs.push('shading');
    if (attrs.length < 2) attrs.push('color', 'shape', 'number', 'shading');
  }

  const isSet = (a, b, c, checkAttrs) =>
    checkAttrs.every((k) => {
      const s = new Set([a[k], b[k], c[k]]).size;
      return s === 1 || s === 3;
    });

  // Score trios: prefer zero traps + colorful all-different colors (visually exciting!).
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      for (let k = j + 1; k < parsed.length; k++) {
        const a = parsed[i];
        const b = parsed[j];
        const c = parsed[k];
        if (a.isWild || b.isWild || c.isWild) continue;
        if (!isSet(a, b, c, attrs)) continue;
        const traps = (a.isTrap ? 1 : 0) + (b.isTrap ? 1 : 0) + (c.isTrap ? 1 : 0);
        const colors = new Set([a.color, b.color, c.color]).size;
        const shapes = new Set([a.shape, b.shape, c.shape]).size;
        const score = colors * 5 + shapes * 2 - traps * 20;
        if (score > bestScore) {
          bestScore = score;
          best = [a.idx, b.idx, c.idx];
        }
      }
    }
  }
  return best;
}

async function clickCardSet(page, indices, cadenceMs = 200) {
  const slots = page.locator('[data-testid^="card-slot-"]');
  for (const idx of indices) {
    await slots.nth(idx).click({ timeout: 2500 }).catch(() => {});
    await page.waitForTimeout(cadenceMs);
  }
}

/** Records one clean live beat using exact matching viewport & recordVideo size, then tail-trims past any load screen. */
async function recordBeat(browser, { baseUrl, viewport, tmpDir, slug, url, readySelector, targetSec, drive }) {
  const beatDir = path.join(tmpDir, slug);
  fs.mkdirSync(beatDir, { recursive: true });
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
    recordVideo: { dir: beatDir, size: viewport },
  });
  await ctx.addInitScript((map) => {
    Object.entries(map).forEach(([k, v]) => localStorage.setItem(k, v));
  }, STORAGE);
  await ctx.addInitScript((css) => {
    const inject = () => {
      if (document.getElementById('cg-no-cursor')) return;
      const st = document.createElement('style');
      st.id = 'cg-no-cursor';
      st.textContent = css;
      (document.head || document.documentElement).appendChild(st);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
    else inject();
  }, HIDE_CURSOR_CSS);

  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.route('https://**/*', (r) =>
    /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(r.request().url()) ? r.continue() : r.abort(),
  );

  await page.goto(`${baseUrl}${url}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.waitForSelector(readySelector, { timeout: 25_000 });
  await page.addStyleTag({ content: HIDE_CURSOR_CSS });
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  // Let initial scene animations and WebP images finish painting cleanly before action window starts.
  await page.waitForTimeout(1200);

  const t0 = Date.now();
  await drive(page);
  const elapsedSec = (Date.now() - t0) / 1000;
  const remainingMs = Math.max(150, Math.round((targetSec - elapsedSec) * 1000));
  await page.waitForTimeout(remainingMs + 180);

  const actualActionSec = (Date.now() - t0) / 1000;
  const video = page.video();
  await ctx.close();
  const rawWebm = await video.path();

  if (pageErrors.length) {
    console.warn(`⚠ Page errors during ${slug}: ${pageErrors.slice(0, 3).join(' | ')}`);
  }

  const rawDur = probeDuration(rawWebm);
  const trimDur = targetSec;
  // Anchor directly to when drive() started (elapsed from tail) so zero loading screen appears
  // and the first card selections are always preserved cleanly.
  const trimStart = Math.max(0, rawDur - actualActionSec - 0.05);
  const clampedStart = Math.min(trimStart, Math.max(0, rawDur - trimDur - 0.05));
  return { rawWebm, trimStart: clampedStart, trimDur, rawDur };
}

function runFfmpeg(args) {
  const res = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`ffmpeg failed (${res.status}):\n${(res.stderr || res.stdout || '').slice(-1000)}`);
  }
}

function verifyFinalMp4(mp4Path, expectedW, expectedH) {
  const info = ffprobeJson(mp4Path);
  const vStreams = (info.streams || []).filter((s) => s.codec_type === 'video');
  const aStreams = (info.streams || []).filter((s) => s.codec_type === 'audio');
  if (vStreams.length !== 1) throw new Error(`${mp4Path}: expected 1 video stream, got ${vStreams.length}`);
  if (aStreams.length !== 0) throw new Error(`${mp4Path}: expected 0 audio streams (muted), got ${aStreams.length}`);
  const v = vStreams[0];
  const w = Number(v.width);
  const h = Number(v.height);
  const duration = Number(info.format?.duration ?? v.duration);
  const bytes = fs.statSync(mp4Path).size;
  if (w !== expectedW || h !== expectedH) {
    throw new Error(`${mp4Path}: expected ${expectedW}x${expectedH}, got ${w}x${h}`);
  }
  if (!(duration >= 15.0 && duration <= 20.0)) {
    throw new Error(`${mp4Path}: duration ${duration.toFixed(2)}s outside CrazyGames 15-20s window`);
  }
  if (bytes > 50 * 1024 * 1024) {
    throw new Error(`${mp4Path}: size ${(bytes / (1024 * 1024)).toFixed(2)} MB exceeds 50 MB limit`);
  }
  return {
    file: path.relative(ROOT, mp4Path),
    width: w,
    height: h,
    codec: v.codec_name,
    pixFmt: v.pix_fmt,
    durationSec: Number(duration.toFixed(2)),
    audioStreams: aStreams.length,
    bytes,
    mb: Number((bytes / (1024 * 1024)).toFixed(2)),
  };
}

function buildContactSheet(mp4Path, outPngPath, durationSec) {
  fs.mkdirSync(path.dirname(outPngPath), { recursive: true });
  const timestamps = [0.25, durationSec * 0.25, durationSec * 0.52, durationSec * 0.82];
  const tmpFrames = [];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-sheet-'));
  try {
    timestamps.forEach((ts, idx) => {
      const f = path.join(tmpDir, `f${idx}.png`);
      runFfmpeg(['-y', '-ss', ts.toFixed(2), '-i', mp4Path, '-frames:v', '1', '-q:v', '2', f]);
      tmpFrames.push(f);
    });
    runFfmpeg([
      '-y',
      '-i', tmpFrames[0],
      '-i', tmpFrames[1],
      '-i', tmpFrames[2],
      '-i', tmpFrames[3],
      '-filter_complex',
      '[0:v]scale=480:-1[v0];[1:v]scale=480:-1[v1];[2:v]scale=480:-1[v2];[3:v]scale=480:-1[v3];[v0][v1]hstack=inputs=2[top];[v2][v3]hstack=inputs=2[bot];[top][bot]vstack=inputs=2',
      outPngPath,
    ]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function generateOneVideo(browser, { baseUrl, name, coverFile, outFile, captureViewport, outW, outH, contactSheetDir }) {
  const coverPath = path.join(OUT_DIR, coverFile);
  if (!fs.existsSync(coverPath)) {
    throw new Error(`Missing cover image ${coverPath}. Run \`node scripts/crazygames/generate-covers.mjs\` first.`);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `cg-video-${name}-`));
  try {
    const beats = [
      {
        slug: 'beat1-fight-chains',
        url: '/dev/lab?view=fight&floor=4&seed=11&difficulty=big_brain&fighter=Orange%20Tabby',
        readySelector: '[data-testid="lab-fight-screen"]',
        targetSec: 5.6,
        drive: async (page) => {
          await page.waitForTimeout(320);
          const set1 = await findValidSetIndices(page);
          if (set1) await clickCardSet(page, set1, 180);
          await page.waitForTimeout(1650);
          const set2 = await findValidSetIndices(page);
          if (set2) await clickCardSet(page, set2, 180);
          await page.waitForTimeout(1450);
        },
      },
      {
        slug: 'beat2-evo-and-shop',
        url: '/dev/lab?view=evo&floor=4&seed=7&fighter=Orange%20Tabby',
        readySelector: '[data-testid="lab-evo-window"]',
        targetSec: 4.2,
        drive: async (page) => {
          await page.waitForTimeout(850);
          // Skip non-clickable `lab-evolve-group-*` container wrappers and click the first Branch A weapon card.
          const evoBtn = page.locator('[data-testid^="lab-evolve-"]:not([data-testid^="lab-evolve-group-"])').first();
          if ((await evoBtn.count()) > 0) {
            await evoBtn.click({ timeout: 2500 }).catch(() => {});
          }
          await page.waitForSelector('[data-testid="lab-shop-view"]', { timeout: 5000 }).catch(() => {});
          await page.waitForTimeout(850);
          const offer = page.getByTestId('lab-shop-offer-0');
          if ((await offer.count()) > 0) {
            await offer.click({ timeout: 2500 }).catch(() => {});
          }
          await page.waitForTimeout(750);
          const reroll = page.getByTestId('lab-shop-reroll');
          if ((await reroll.count()) > 0) {
            await reroll.click({ timeout: 2500 }).catch(() => {});
          }
          await page.waitForTimeout(700);
        },
      },
      {
        slug: 'beat3-boss-finisher',
        url: '/dev/lab?view=fight&floor=6&seed=11&difficulty=big_brain&fighter=Orange%20Tabby&against=nebula-tri-hydra&hp=1',
        readySelector: '[data-testid="lab-fight-screen"]',
        targetSec: 6.4,
        drive: async (page) => {
          await page.waitForTimeout(550);
          const bossSet = await findValidSetIndices(page);
          if (bossSet) await clickCardSet(page, bossSet, 190);
          // Let full chain fireworks + slow-mo boss KO + Summit Peak victory burst play out cleanly.
          await page.waitForTimeout(4400);
        },
      },
    ];

    const normalizedSegments = [];

    // Segment 0: Static cover opening frame (0.80s, exact required CrazyGames opening frame)
    const coverSeg = path.join(tmpDir, 'seg0-cover.mp4');
    runFfmpeg([
      '-y',
      '-loop', '1',
      '-t', '0.80',
      '-i', coverPath,
      '-vf', `scale=${outW}:${outH}:flags=lanczos,fps=30,format=yuv420p`,
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-an',
      coverSeg,
    ]);
    normalizedSegments.push(coverSeg);

    // Record & normalize each live gameplay beat
    for (let i = 0; i < beats.length; i++) {
      const beat = beats[i];
      console.log(`  • [${name}] Capturing ${beat.slug} (${captureViewport.width}x${captureViewport.height})...`);
      const rec = await recordBeat(browser, {
        baseUrl,
        viewport: captureViewport,
        tmpDir,
        ...beat,
      });
      const segMp4 = path.join(tmpDir, `seg${i + 1}-${beat.slug}.mp4`);
      runFfmpeg([
        '-y',
        '-ss', rec.trimStart.toFixed(3),
        '-t', rec.trimDur.toFixed(3),
        '-i', rec.rawWebm,
        '-vf', `scale=${outW}:${outH}:flags=lanczos,fps=30,format=yuv420p`,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '18',
        '-pix_fmt', 'yuv420p',
        '-an',
        segMp4,
      ]);
      normalizedSegments.push(segMp4);
    }

    // Stitch cleanly with zero black frames & encode compact H.264 MP4 (<= 50 MB, target ~3-8 MB, muted)
    const outPath = path.join(OUT_DIR, outFile);
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const inputs = normalizedSegments.flatMap((s) => ['-i', s]);
    const concatFilter = `${normalizedSegments.map((_, i) => `[${i}:v]`).join('')}concat=n=${normalizedSegments.length}:v=1:a=0[outv]`;
    runFfmpeg([
      '-y',
      ...inputs,
      '-filter_complex', concatFilter,
      '-map', '[outv]',
      '-c:v', 'libx264',
      '-preset', 'slow',
      '-crf', '22',
      '-maxrate', '4200k',
      '-bufsize', '8400k',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      '-an',
      outPath,
    ]);

    const metrics = verifyFinalMp4(outPath, outW, outH);
    console.log(
      `✓ Generated ${metrics.file} (${metrics.width}x${metrics.height}, ${metrics.durationSec}s, ${metrics.codec}/${metrics.pixFmt}, audio=${metrics.audioStreams}, ${metrics.mb} MB)`,
    );

    if (contactSheetDir) {
      const sheetPath = path.join(contactSheetDir, `contact-sheet-${name}.png`);
      buildContactSheet(outPath, sheetPath, metrics.durationSec);
      console.log(`  ↳ Contact sheet saved: ${sheetPath}`);
    }
    return metrics;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function generateCrazyGamesPreviewVideos({ baseUrl = DEFAULT_BASE_URL, contactSheetDir = null } = {}) {
  checkTool('ffmpeg');
  checkTool('ffprobe');

  await fetch(baseUrl).catch(() => {
    throw new Error(`No TrioEvo web server reachable at ${baseUrl}. Start one with \`npx expo start --web --port 8162\`.`);
  });

  const browser = await chromium.launch({ args: ['--mute-audio'] });
  const results = [];
  try {
    results.push(
      await generateOneVideo(browser, {
        baseUrl,
        name: 'landscape',
        coverFile: 'cover-landscape-1920x1080.png',
        outFile: 'preview-landscape-1920x1080.mp4',
        captureViewport: { width: 1280, height: 720 },
        outW: 1920,
        outH: 1080,
        contactSheetDir,
      }),
    );
    results.push(
      await generateOneVideo(browser, {
        baseUrl,
        name: 'portrait',
        coverFile: 'cover-portrait-800x1200.png',
        outFile: 'preview-portrait-1080x1620.mp4',
        captureViewport: { width: 540, height: 810 },
        outW: 1080,
        outH: 1620,
        contactSheetDir,
      }),
    );
  } finally {
    await browser.close();
  }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const baseArg = process.argv.find((a) => a.startsWith('--base='))?.slice('--base='.length);
  const sheetArg = process.argv.find((a) => a.startsWith('--contact-sheets='))?.slice('--contact-sheets='.length);
  generateCrazyGamesPreviewVideos({
    baseUrl: baseArg || DEFAULT_BASE_URL,
    contactSheetDir: sheetArg || null,
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
