#!/usr/bin/env node
/**
 * [TP-07] Reproducible 15-second Zero-Logo Gameplay Trailer Stitcher.
 * Usage: node scripts/pr/build-trailer.mjs [--label trailer] [--aspect vertical|square] [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { OUT_ROOT, parseArgs, writeJson } from '../motion/lib.mjs';
import { hasFfmpeg } from '../motion/exportClip.mjs';

const ROOT = process.cwd();

export const TRAILER_SEGMENTS = [
  { id: 'lab-set', label: 'A Set, no logo first', startSec: 0.0, durationSec: 3.0 },
  { id: 'lab-chest-reveal', label: 'A treasure chest', startSec: 3.0, durationSec: 2.5 },
  { id: 'lab-finisher', label: 'The blow that beats a foe', startSec: 5.5, durationSec: 3.0 },
  { id: 'lab-win-prizes', label: 'The top: a style, a hero, an item', startSec: 8.5, durationSec: 3.0 },
  { id: 'og-hero', label: 'Title Card & Playable CTA', startSec: 11.5, durationSec: 3.5, imagePath: 'public/og-hero.png' },
];

export const ASPECT_PRESETS = {
  vertical: { width: 720, height: 1280 },
  square: { width: 1080, height: 1080 },
};

function resolveSegmentInput(seg, captureLabel) {
  if (seg.imagePath) return path.resolve(ROOT, seg.imagePath);
  const baseDir = path.join(OUT_ROOT, seg.id.replace(/[^a-zA-Z0-9._-]+/g, '-'), captureLabel);
  const slowmo = path.join(baseDir, 'clip-slowmo.mp4');
  return fs.existsSync(slowmo) ? slowmo : path.join(baseDir, 'clip.mp4');
}

export function buildTrailerPlan({ label = 'trailer', aspect = 'vertical', outMp4 = 'public/media/gameplay-trailer-15s.mp4', outWebm = 'public/media/gameplay-loop.webm' } = {}) {
  const dims = ASPECT_PRESETS[aspect] ?? ASPECT_PRESETS.vertical;
  const inputs = TRAILER_SEGMENTS.map((seg) => {
    const file = resolveSegmentInput(seg, label);
    return { ...seg, file, exists: fs.existsSync(file) };
  });

  const ffmpegInputs = [];
  const filterParts = inputs.map((seg, i) => {
    ffmpegInputs.push(...(seg.imagePath ? ['-loop', '1'] : []), '-t', String(seg.durationSec), '-i', seg.file);
    return `[${i}:v]scale=${dims.width}:${dims.height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${dims.width}:${dims.height}:(ow-iw)/2:(oh-ih)/2:color=0xF4EFE6,fps=60,setsar=1,trim=duration=${seg.durationSec},setpts=PTS-STARTPTS[v${i}]`;
  });
  const filterComplex = [...filterParts, `${inputs.map((_, i) => `[v${i}]`).join('')}concat=n=${inputs.length}:v=1:a=0[vout]`].join(';');
  const mp4Path = path.resolve(ROOT, outMp4);
  const webmPath = path.resolve(ROOT, outWebm);

  return {
    totalDurationSec: TRAILER_SEGMENTS.reduce((acc, s) => acc + s.durationSec, 0),
    aspect, dims, inputs, filterComplex, mp4Path, webmPath,
    mp4Args: ['-y', ...ffmpegInputs, '-filter_complex', filterComplex, '-map', '[vout]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4Path],
    webmArgs: ['-y', '-i', mp4Path, '-t', '10.0', '-vf', `scale=${Math.min(540, dims.width)}:-2:flags=lanczos,fps=30`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-pix_fmt', 'yuv420p', '-an', webmPath],
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const label = typeof args.label === 'string' ? args.label : 'trailer';
  const aspect = typeof args.aspect === 'string' ? args.aspect : 'vertical';
  const plan = buildTrailerPlan({ label, aspect });
  const missing = plan.inputs.filter((s) => !s.exists);

  console.log(`TrioEvo 15s Trailer Plan (${plan.aspect} ${plan.dims.width}×${plan.dims.height}, ${plan.totalDurationSec.toFixed(1)}s):`);
  for (const s of plan.inputs) {
    console.log(`  [${s.startSec.toFixed(1)}s + ${s.durationSec.toFixed(1)}s] ${s.id.padEnd(11)} ${(s.exists ? '✓' : '○ missing').padEnd(10)} ${path.relative(ROOT, s.file)}`);
  }

  const manifestPath = path.join(OUT_ROOT, 'trailer-plan.json');
  writeJson(manifestPath, {
    totalDurationSec: plan.totalDurationSec, aspect: plan.aspect, dims: plan.dims, ffmpegAvailable: hasFfmpeg(),
    segments: plan.inputs.map(({ id, label: l, startSec, durationSec, file, exists }) => ({ id, label: l, startSec, durationSec, file: path.relative(ROOT, file), exists })),
    mp4Output: path.relative(ROOT, plan.mp4Path), webmOutput: path.relative(ROOT, plan.webmPath),
  });

  if (args['dry-run']) { console.log(`\nDry run complete. Plan saved to ${path.relative(ROOT, manifestPath)}.`); return; }
  if (!hasFfmpeg()) { console.log(`\nℹ ffmpeg is not installed in PATH. Install via \`brew install ffmpeg\` and re-run:\n  node scripts/pr/build-trailer.mjs --label ${label}`); return; }
  if (missing.length) {
    console.error('\n✖ Missing captured PR showcase clips. Capture them first while Expo web runs on :8099:');
    missing.forEach((s) => console.error(s.imagePath ? '  node scripts/store/generate-og-hero.mjs' : `  node scripts/motion/capture.mjs ${s.id} --label ${label} --clip --slowmo-impact`));
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(plan.mp4Path), { recursive: true });
  for (const [ffArgs, outFile] of [[plan.mp4Args, plan.mp4Path], [plan.webmArgs, plan.webmPath]]) {
    const res = spawnSync('ffmpeg', ffArgs, { stdio: 'inherit' });
    if (res.status !== 0) process.exit(res.status ?? 1);
    console.log(`✓ Rendered ${path.relative(ROOT, outFile)}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
