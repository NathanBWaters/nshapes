#!/usr/bin/env node
/** PR clip exporter: stitches deterministic 60fps PNG sequences into MP4 / WebM / GIF via ffmpeg. */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FRAME_MS, parseArgs, readJson, runCli, writeJson } from './lib.mjs';

export const DEFAULT_FPS = 60;
export const VERTICAL_SIZE = { width: 720, height: 1280 };
export const DEFAULT_FORMATS = ['mp4', 'webm', 'gif'];
export const SLOWMO_WINDOW_BEFORE = 2;
export const SLOWMO_WINDOW_AFTER = 10;
export const SLOWMO_SCALE = 2;

export function hasFfmpeg() {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return !probe.error && probe.status === 0;
}

export function collectOrderedFrames(framesDir) {
  if (!fs.existsSync(framesDir)) return [];
  const names = fs.readdirSync(framesDir).filter(f => f.endsWith('.png'));
  const pick = (re, sign) =>
    names.filter(f => re.test(f)).map(name => ({ name, index: sign * Number(name.slice(1, -4)) })).sort((a, b) => a.index - b.index);
  return [...pick(/^p\d+\.png$/, -1), ...pick(/^f\d+\.png$/, 1)].map(e => ({ ...e, file: path.join(framesDir, e.name) }));
}

export function findPeakActivityFrame(capture) {
  const activity = Array.isArray(capture?.activity) ? capture.activity : [];
  const preroll = Number.isFinite(capture?.preroll) ? capture.preroll : 0;
  let bestIdx = 0, bestVal = -1;
  for (let i = preroll; i < activity.length; i++) {
    const val = Number(activity[i]) || 0;
    if (val > bestVal) { bestVal = val; bestIdx = i - preroll; }
  }
  return bestIdx;
}

export function buildSlowMoFrameList(frames, { fps = DEFAULT_FPS, slowmoImpact = false, impactFrame = 0 } = {}) {
  const baseDur = 1 / fps;
  const lo = impactFrame - SLOWMO_WINDOW_BEFORE, hi = impactFrame + SLOWMO_WINDOW_AFTER;
  return frames.map(frame => {
    const slowmo = slowmoImpact && frame.index >= lo && frame.index <= hi;
    return { ...frame, slowmo, durationSec: slowmo ? baseDur * SLOWMO_SCALE : baseDur };
  });
}

export function buildConcatContent(timedFrames) {
  const esc = f => f.replace(/'/g, "'\\''");
  const lines = ['ffconcat version 1.0'];
  for (const frame of timedFrames) lines.push(`file '${esc(frame.file)}'`, `duration ${frame.durationSec.toFixed(6)}`);
  if (timedFrames.length) lines.push(`file '${esc(timedFrames[timedFrames.length - 1].file)}'`);
  return `${lines.join('\n')}\n`;
}

export function buildVideoFilter({ vertical = true, width = VERTICAL_SIZE.width, height = VERTICAL_SIZE.height, fit = 'pad' } = {}) {
  if (!vertical) return 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos';
  if (fit === 'crop') return `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height}`;
  return `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0xF4EFE6`;
}

export function buildFfmpegArgs({ concatPath, outputPath, format, fps = DEFAULT_FPS, vertical = true, fit = 'pad' }) {
  const vf = buildVideoFilter({ vertical, fit });
  const base = ['-y', '-f', 'concat', '-safe', '0', '-i', concatPath];
  if (format === 'mp4') return [...base, '-vf', `${vf},fps=${fps}`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath];
  if (format === 'webm') return [...base, '-vf', `${vf},fps=${fps}`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '28', '-pix_fmt', 'yuv420p', '-an', outputPath];
  if (format === 'gif') {
    const gw = vertical ? 480 : 420;
    const gs = vertical ? `${vf},scale=${gw}:-2:flags=lanczos` : `scale=${gw}:-2:flags=lanczos`;
    return [...base, '-vf', `${gs},fps=30,split[s0][s1];[s0]palettegen=max_colors=192:stats_mode=diff[p];[s1][p]paletteuse=dither=sierra2_4a`, '-loop', '0', outputPath];
  }
  throw new Error(`Unsupported clip format "${format}". Expected mp4, webm, or gif.`);
}

export function exportClip(outDir, opts = {}) {
  const resolvedOut = path.resolve(outDir);
  const framesDir = path.join(resolvedOut, 'frames');
  const capturePath = path.join(resolvedOut, 'capture.json');
  const capture = fs.existsSync(capturePath) ? readJson(capturePath) : null;
  const frames = collectOrderedFrames(framesDir);
  if (!frames.length) throw new Error(`No PNG frames found in ${framesDir}. Run scripts/motion/capture.mjs first.`);

  const fps = Number.isFinite(opts.fps) ? opts.fps : Math.round(1000 / (capture?.step || FRAME_MS));
  const slowmoImpact = !!opts.slowmoImpact;
  const vertical = opts.vertical !== false;
  const fit = opts.fit === 'crop' ? 'crop' : 'pad';
  const formats = Array.isArray(opts.formats) && opts.formats.length ? opts.formats.map(f => String(f).trim().toLowerCase()).filter(Boolean) : DEFAULT_FORMATS;
  const impactFrame = Number.isFinite(opts.impactFrame) ? opts.impactFrame : findPeakActivityFrame(capture);

  const timedFrames = buildSlowMoFrameList(frames, { fps, slowmoImpact, impactFrame });
  const totalDurationSec = Number(timedFrames.reduce((s, f) => s + f.durationSec, 0).toFixed(3));
  const concatPath = path.join(resolvedOut, 'clip-frames.txt');
  fs.writeFileSync(concatPath, buildConcatContent(timedFrames), 'utf8');

  const suffix = slowmoImpact ? '-slowmo' : '';
  const planned = formats.map(format => {
    const outputPath = path.join(resolvedOut, `clip${suffix}.${format}`);
    return { format, outputPath, args: buildFfmpegArgs({ concatPath, outputPath, format, fps, vertical, fit }) };
  });

  const manifestPath = path.join(resolvedOut, 'clip-manifest.json');
  const ffmpegAvailable = hasFfmpeg();
  const exported = [], errors = [];
  if (ffmpegAvailable && !opts.dryRun) {
    for (const job of planned) {
      const res = spawnSync('ffmpeg', job.args, { encoding: 'utf8' });
      if (res.status === 0) exported.push({ format: job.format, file: job.outputPath });
      else errors.push({ format: job.format, error: (res.stderr || res.stdout || 'ffmpeg failed').slice(-400) });
    }
  }
  const rel = p => path.relative(process.cwd(), p);
  const manifest = {
    shot: capture?.shot?.id ?? path.basename(resolvedOut),
    frames: frames.length, fps, vertical, size: vertical ? VERTICAL_SIZE : capture?.size ?? null,
    fit, slowmoImpact, impactFrame,
    slowmoWindow: slowmoImpact ? [impactFrame - SLOWMO_WINDOW_BEFORE, impactFrame + SLOWMO_WINDOW_AFTER] : null,
    totalDurationSec, concatPath: rel(concatPath), ffmpegAvailable,
    exported: exported.map(e => ({ format: e.format, file: rel(e.file) })),
    commands: planned.map(j => ({ format: j.format, file: rel(j.outputPath), cmd: `ffmpeg ${j.args.map(a => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}` })),
    errors,
  };
  writeJson(manifestPath, manifest);
  return { manifest, manifestPath, concatPath, exported, ffmpegMissing: !ffmpegAvailable, errors };
}

runCli(import.meta.url, () => {
  const args = parseArgs(process.argv.slice(2));
  const targetDir = args._[0];
  if (!targetDir || args.help) {
    console.log('usage: node scripts/motion/exportClip.mjs <capture-dir> [--slowmo-impact] [--vertical|--no-vertical] [--fit pad|crop] [--formats mp4,webm,gif] [--fps 60] [--impact-frame N] [--dry-run]');
    return;
  }
  const res = exportClip(targetDir, {
    slowmoImpact: !!args['slowmo-impact'],
    vertical: args['no-vertical'] ? false : args.vertical !== 'false',
    fit: typeof args.fit === 'string' ? args.fit : 'pad',
    formats: typeof args.formats === 'string' ? args.formats.split(',') : DEFAULT_FORMATS,
    fps: args.fps !== undefined ? Number(args.fps) : undefined,
    impactFrame: args['impact-frame'] !== undefined ? Number(args['impact-frame']) : undefined,
    dryRun: !!args['dry-run'],
  });
  if (res.ffmpegMissing) {
    console.log(`ℹ ffmpeg not found in PATH — wrote ${path.relative(process.cwd(), res.concatPath)} and ${path.relative(process.cwd(), res.manifestPath)}.`);
    console.log('  Install ffmpeg (e.g. `brew install ffmpeg`) and re-run this command to render MP4/WebM/GIF.');
  } else {
    for (const out of res.exported) console.log(`✓ Exported ${out.format.toUpperCase()}: ${path.relative(process.cwd(), out.file)}`);
    if (res.errors.length) {
      for (const err of res.errors) console.error(`✖ ${err.format}: ${err.error}`);
      process.exitCode = 1;
    }
  }
});
