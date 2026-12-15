#!/usr/bin/env node
/**
 * Reproducible Nano Banana 3 Papercraft & Seamless Texture Optimizer.
 * Usage: node scripts/optimize-papercraft-assets.mjs [--dry-run]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRY_RUN = process.argv.includes('--dry-run');
const CWEBP = fs.existsSync('/opt/homebrew/bin/cwebp') ? '/opt/homebrew/bin/cwebp' : 'cwebp';

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else if (!e.name.startsWith('.')) out.push(full);
  }
  return out.sort();
}

function getImageInfo(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { fmt: 'PNG', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), bytes: buf.length };
  }
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') {
    const chunk = buf.subarray(12, 16).toString();
    if (chunk === 'VP8X') return { fmt: 'WEBP', w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3), bytes: buf.length };
    if (chunk === 'VP8 ') return { fmt: 'WEBP', w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, bytes: buf.length };
    if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return { fmt: 'WEBP', w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, bytes: buf.length }; }
  }
  throw new Error(`Unsupported image format: ${filePath}`);
}

const box = ([top, right, bottom, left]) => ({ top, right, bottom, left });
const NINE_SLICE_ROWS = [
  ['home-card-summit.webp', 'nb3Assets', 'homeCardSummit', [46, 86, 52, 74], [18, 34, 20, 28], { targetDpr: 2.5 }],
  ['home-card-freeplay.webp', 'nb3Assets', 'homeCardFreeplay', [44, 56, 48, 56], [16, 20, 18, 20], { targetDpr: 2.5 }],
  ['home-pill-roguelike.webp', 'nb3Assets', 'homePillRoguelike', [28, 32, 30, 32], [7, 9, 8, 9], { targetDpr: 2.5 }],
  ['map-play-btn-gold.webp', 'nb3Assets', 'mapPlayBtnGold', [40, 54, 46, 54], [13, 17, 15, 17], { targetDpr: 2.5 }],
  ['map-coach-note.webp', 'nb3Assets', 'mapCoachNote', [48, 86, 52, 52], [16, 28, 17, 17], { targetDpr: 2.5 }],
  ['briefing-clipboard-shell.webp', 'nb3BattleUiAssets', 'briefingClipboardShell', [72, 72, 76, 72], [24, 24, 26, 24], { targetDpr: 2.25, maxSide: 525 }],
  ['briefing-sheet-cream.webp', 'nb3BattleUiAssets', 'briefingSheetCream', [74, 74, 78, 74], [22, 22, 24, 22], { targetDpr: 2.5, maxSide: 480 }],
  ['briefing-header-sage.webp', 'nb3BattleUiAssets', 'briefingHeaderSage', [138, 56, 72, 186], [44, 18, 22, 58], { targetDpr: 2.5, maxSide: 520 }],
  ['briefing-weapon-card.webp', 'nb3BattleUiAssets', 'briefingWeaponCard', [56, 56, 62, 56], [16, 16, 18, 16], { targetDpr: 2.5 }],
  ['briefing-weapon-card-selected.webp', 'nb3BattleUiAssets', 'briefingWeaponCardSelected', [64, 64, 70, 64], [18, 18, 20, 18], { targetDpr: 2.5 }],
  ['briefing-goal-card.webp', 'nb3BattleUiAssets', 'briefingGoalCard', [48, 48, 54, 48], [15, 15, 17, 15], { targetDpr: 2.5 }],
  ['briefing-torn-gold.webp', 'nb3BattleUiAssets', 'briefingTornGold', [44, 58, 48, 58], [14, 18, 15, 18], { targetDpr: 2.5 }],
  ['briefing-rules-ribbon.webp', 'nb3BattleUiAssets', 'briefingRulesRibbon', [38, 92, 42, 92], [11, 26, 12, 26], { targetDpr: 2.5 }],
  ['briefing-fight-plaque.webp', 'nb3BattleUiAssets', 'briefingFightPlaque', [56, 224, 62, 224], [15, 60, 17, 60], { targetDpr: 2.5 }],
  ['briefing-fight-stapled.webp', 'nb3BattleUiAssets', 'briefingFightStapled', [46, 108, 52, 108], [13, 30, 15, 30], { targetDpr: 2.5 }],
  ['battle-hp-frame.webp', 'nb3BattleUiAssets', 'battleHpFrame', [32, 64, 34, 64], [8, 15, 8, 15], { targetDpr: 2.5 }],
  ['battle-hud-pill.webp', 'nb3BattleUiAssets', 'battleHudPill', [36, 78, 42, 78], [9, 18, 10, 18], { targetDpr: 2.5 }],
  ['hub-lb-header-gold.webp', 'nb3HubAssets', 'lbHeaderGold', [42, 56, 48, 56], [15, 18, 17, 18], { targetDpr: 2.5 }],
  ['hub-lb-footer-riveted.webp', 'nb3HubAssets', 'lbFooterRiveted', [62, 78, 66, 78], [18, 22, 19, 22], { targetDpr: 2.5 }],
  ['hub-lb-code-tape.webp', 'nb3HubAssets', 'lbCodeTape', [34, 112, 36, 112], [8, 24, 8, 24], { targetDpr: 2.5 }],
  ['hub-wardrobe-header-gold.webp', 'nb3HubAssets', 'wardrobeHeaderGold', [44, 56, 48, 56], [12, 16, 14, 16], { targetDpr: 2.5 }],
  ['hub-wardrobe-swatch-tray.webp', 'nb3HubAssets', 'wardrobeSwatchTray', [34, 86, 38, 86], [9, 24, 10, 24], { targetDpr: 2.5 }],
  ['hub-workbench-header.webp', 'nb3HubAssets', 'workbenchHeader', [76, 84, 78, 84], [18, 20, 18, 20], { targetDpr: 2.5 }],
  ['hub-card-cream.webp', 'nb3HubAssets', 'cardCream', [48, 48, 52, 48], [12, 12, 13, 12], { targetDpr: 2.5 }],
  ['hub-card-equipped.webp', 'nb3HubAssets', 'cardEquipped', [38, 38, 42, 38], [12, 12, 13, 12], { targetDpr: 2.5 }],
  ['hub-card-locked.webp', 'nb3HubAssets', 'cardLocked', [38, 38, 42, 38], [12, 12, 13, 12], { targetDpr: 2.5 }],
  ['hub-pill-gold.webp', 'nb3HubAssets', 'pillGold', [36, 50, 40, 50], [9, 13, 10, 13], { targetDpr: 2.5 }],
  ['hub-pill-teal.webp', 'nb3HubAssets', 'pillTeal', [36, 50, 40, 50], [9, 13, 10, 13], { targetDpr: 2.5 }],
  ['hub-tab-gold.webp', 'nb3HubAssets', 'tabGold', [40, 72, 16, 72], [11, 18, 4, 18], { targetDpr: 2.5 }],
  ['hub-tab-dark.webp', 'nb3HubAssets', 'tabDark', [40, 72, 16, 72], [11, 18, 4, 18], { targetDpr: 2.5 }],
  ['hub-ribbon-new-red.webp', 'nb3HubAssets', 'ribbonNewRed', [26, 58, 30, 72], [5, 10, 6, 13], { targetDpr: 2.75 }],
  ['summit-hub-bg.webp', 'nb3SummitAssets', 'hubBg', [32, 32, 32, 32], [14, 14, 14, 14], { fixedWidth: 576 }],
  ['summit-hub-cta-gold.webp', 'nb3SummitAssets', 'hubCtaGold', [34, 56, 42, 56], [11, 18, 14, 18], { targetDpr: 2.5 }],
  ['summit-asc-card.webp', 'nb3SummitAssets', 'ascCard', [34, 42, 38, 42], [11, 14, 13, 14], { targetDpr: 2.5 }],
  ['summit-gear-ribbon.webp', 'nb3SummitAssets', 'gearRibbon', [24, 64, 28, 34], [7, 20, 8, 10], { targetDpr: 2.5 }],
  ['summit-tab-active.webp', 'nb3SummitAssets', 'tabActive', [44, 48, 12, 48], [12, 14, 3, 14], { targetDpr: 2.5 }],
  ['summit-tab-inactive.webp', 'nb3SummitAssets', 'tabInactive', [44, 48, 12, 48], [12, 14, 3, 14], { targetDpr: 2.5 }],
  ['summit-ranks-gold.webp', 'nb3SummitAssets', 'ranksGold', [44, 64, 46, 64], [11, 16, 12, 16], { targetDpr: 2.5 }],
  ['summit-briefing-frame.webp', 'nb3SummitAssets', 'briefingFrame', [64, 62, 64, 62], [24, 23, 24, 23], { fixedWidth: 520 }],
  ['summit-parry-card.webp', 'nb3SummitAssets', 'parryCard', [38, 96, 42, 96], [13, 32, 14, 32], { targetDpr: 2.5 }],
  ['summit-trick-strip.webp', 'nb3SummitAssets', 'trickStrip', [42, 96, 38, 96], [13, 28, 12, 28], { targetDpr: 2.5 }],
  ['summit-ribbon-teal.webp', 'nb3SummitAssets', 'ribbonTeal', [24, 54, 36, 64], [6, 14, 9, 17], { targetDpr: 2.5 }],
  ['summit-act-ribbon.webp', 'nb3SummitAssets', 'actRibbon', [42, 112, 42, 160], [11, 28, 11, 42], { targetDpr: 2.5 }],
  ...['battle', 'active', 'elite', 'locked', 'event', 'campfire', 'treasure', 'shop'].map((k) => [
    `summit-tile-${k}.webp`, 'nb3SummitAssets', 'roomTile', [48, 52, 52, 52], [15, 16, 16, 16], { fixedWidth: 230 },
  ]),
];
const NINE_SLICE_SPECS = Object.fromEntries(
  NINE_SLICE_ROWS.map(([f, registry, key, s, e, opts]) => [f, { registry, key, slice: box(s), edgeWidth: box(e), ...opts }])
);

const fitSide = (w, h, maxSide, q) => { const s = Math.min(1, maxSide / Math.max(w, h)); return { w: Math.round(w * s), h: Math.round(h * s), q }; };
const fitWidth = (w, h, tw, q = 90) => ({ w: tw, h: Math.round((h * tw) / w), q });

const WIDTH_BY_NAME = {
  'map-meadow-full-bg.webp': [600, 88], 'map-woods-bg.webp': [600, 88], 'map-canyon-bg.webp': [600, 88],
  'map-peaks-bg.webp': [600, 88], 'map-summit-bg.webp': [600, 88], 'summit-map-bg.webp': [600, 88],
  'home-bg-layer0.webp': [576, 90], 'theater-bg.webp': [576, 90], 'theater-curtains.webp': [576, 90],
  'home-bg-layer1-clouds.webp': [540, 90], 'home-bg-layer2-pines.webp': [540, 90], 'theater-stars.webp': [540, 90],
  'home-shadowbox-frame.webp': [780, 90], 'home-title-logo.webp': [780, 90],
  'home-shadowbox-diorama.webp': [720, 90], 'home-shadowbox-grass.webp': [720, 90], 'home-subtitle-ribbon.webp': [720, 90],
  'battle-stage-apron.webp': [720, 90], 'summit-canopy-woods.webp': [720, 90], 'hub-camp-awning-backdrop.webp': [720, 90],
  'stage-clouds-day.webp': [640, 90], 'stage-clouds-night.webp': [640, 90], 'briefing-torn-sky.webp': [640, 90], 'summit-hub-title.webp': [640, 90],
  'theater-pedestal.webp': [512, 90], 'hub-camp-corkboard-bg.webp': [480, 88],
  'summit-hub-mountains.webp': [432, 90], 'summit-hub-stars.webp': [432, 90],
  'map-ribbon-new.webp': [240, 90], 'summit-washi-stripe.webp': [240, 90],
};
const SQUARE_384 = new Set(['hub-wardrobe-stage-boutique.webp', 'hub-wardrobe-stage-arctic.webp', 'hub-wardrobe-shadowbox-frame.webp']);
const SMALL_84 = new Set(['map-icon-star.webp', 'map-icon-star-empty.webp', 'map-icon-coins.webp', 'map-icon-lock.webp']);
const SMALL_112 = new Set(['hub-lb-trophy.webp', 'briefing-close-btn.webp', 'battle-pause-btn.webp']);

function getTargetDims(relPath, w, h) {
  const bn = path.basename(relPath);
  if (relPath.startsWith('assets/papercraft/weapons-hd/')) return fitSide(w, h, 480, 82);
  if (relPath.startsWith('assets/papercraft/weapons/')) return fitSide(w, h, 160, 86);
  if (relPath.startsWith('assets/papercraft/passives/')) return fitSide(w, h, 96, 90);
  if (NINE_SLICE_SPECS[bn]) {
    const sp = NINE_SLICE_SPECS[bn];
    let scale = 1;
    if (sp.fixedWidth) scale = Math.min(1, sp.fixedWidth / w);
    else {
      const curDpr = Math.max(...['top', 'right', 'bottom', 'left'].map((k) => sp.slice[k] / sp.edgeWidth[k]));
      if (curDpr > sp.targetDpr) scale = sp.targetDpr / curDpr;
      if (sp.maxSide && Math.max(w * scale, h * scale) > sp.maxSide) scale = Math.min(scale, sp.maxSide / Math.max(w, h));
    }
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 90 };
  }
  if (WIDTH_BY_NAME[bn]) return fitWidth(w, h, ...WIDTH_BY_NAME[bn]);
  if (bn.includes('-fg-left.webp') || bn.includes('-fg-right.webp')) return fitWidth(w, h, 540, 90);
  if (bn.startsWith('stage-') && !bn.startsWith('stage-clouds-')) return fitWidth(w, h, 780, 90);
  if (SQUARE_384.has(bn)) return { w: 384, h: 384, q: 90 };
  if (bn.startsWith('map-pedestal-')) return fitWidth(w, h, 256, 90);
  if (bn.startsWith('home-tile-')) return fitSide(w, h, 132, 90);
  if (bn.startsWith('home-icon-') || bn.startsWith('briefing-trophy-')) return fitSide(w, h, 144, 90);
  if (SMALL_84.has(bn)) return fitSide(w, h, 84, 90);
  if (bn.startsWith('map-icon-') || bn.startsWith('summit-icon-') || bn.startsWith('hub-lb-medal-') || SMALL_112.has(bn)) return fitSide(w, h, 112, 90);
  return { w, h, q: 92 };
}

function optimizePapercraftAssets() {
  const files = walk(path.join(ROOT, 'assets', 'papercraft')).filter((f) => f.endsWith('.webp'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-nb3-opt-'));
  let beforeBytes = 0, afterBytes = 0, beforeRgba = 0, afterRgba = 0, resized = 0;
  const updatedSlices = {};

  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const bn = path.basename(file);
    const before = getImageInfo(file);
    beforeBytes += before.bytes;
    beforeRgba += before.w * before.h * 4;
    const target = getTargetDims(rel, before.w, before.h);

    if (NINE_SLICE_SPECS[bn]) {
      const sp = NINE_SLICE_SPECS[bn], sx = target.w / before.w, sy = target.h / before.h;
      const nextSlice = {
        top: Math.max(4, Math.round(sp.slice.top * sy)), right: Math.max(4, Math.round(sp.slice.right * sx)),
        bottom: Math.max(4, Math.round(sp.slice.bottom * sy)), left: Math.max(4, Math.round(sp.slice.left * sx)),
      };
      if (nextSlice.left + nextSlice.right >= target.w - 4) throw new Error(`Horizontal slice overflow on ${bn}: ${JSON.stringify(nextSlice)} vs ${target.w}`);
      if (nextSlice.top + nextSlice.bottom >= target.h - 4) throw new Error(`Vertical slice overflow on ${bn}: ${JSON.stringify(nextSlice)} vs ${target.h}`);
      updatedSlices[`${sp.registry}.${sp.key}`] = { from: `${before.w}x${before.h}`, to: `${target.w}x${target.h}`, slice: nextSlice };
    }

    if (target.w >= before.w && target.h >= before.h) {
      afterBytes += before.bytes; afterRgba += before.w * before.h * 4; continue;
    }
    const tmpOut = path.join(tmpDir, `${resized}_${bn}`);
    execFileSync(CWEBP, ['-quiet', '-q', String(target.q), '-alpha_q', '95', '-m', '6', '-sharp_yuv', '-resize', String(target.w), String(target.h), file, '-o', tmpOut], { stdio: 'inherit' });
    const after = getImageInfo(tmpOut);
    afterBytes += after.bytes; afterRgba += after.w * after.h * 4; resized++;
    if (!DRY_RUN) fs.copyFileSync(tmpOut, file);
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\n=== assets/papercraft/ SUMMARY ===\nFiles: ${files.length} (resized: ${resized})`);
  console.log(`Disk: ${(beforeBytes / 1024).toFixed(1)} KB -> ${(afterBytes / 1024).toFixed(1)} KB (${(((afterBytes - beforeBytes) / beforeBytes) * 100).toFixed(1)}%)`);
  console.log(`Decoded RGBA: ${(beforeRgba / 1048576).toFixed(2)} MB -> ${(afterRgba / 1048576).toFixed(2)} MB (${(((afterRgba - beforeRgba) / beforeRgba) * 100).toFixed(1)}%)\n\n=== UPDATED 9-SLICE INSETS ===`);
  for (const [k, v] of Object.entries(updatedSlices)) {
    console.log(`  ${k.padEnd(46)} ${v.from.padEnd(9)} -> ${v.to.padEnd(9)} slice: { top: ${v.slice.top}, right: ${v.slice.right}, bottom: ${v.slice.bottom}, left: ${v.slice.left} }`);
  }
}

function optimizeTextureAssets() {
  const texDir = path.join(ROOT, 'assets', 'textures');
  const pngFiles = walk(texDir).filter((f) => f.endsWith('.png'));
  if (!pngFiles.length) { console.log('\n=== assets/textures/ already converted to WebP ==='); return; }

  let beforeBytes = 0, beforeRgba = 0, afterBytes = 0, afterRgba = 0;
  for (const f of pngFiles) { const i = getImageInfo(f); beforeBytes += i.bytes; beforeRgba += i.w * i.h * 4; }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-tex-opt-'));
  const generated = [];

  for (const png of pngFiles) {
    const base = path.basename(png, '.png');
    const outWebp = path.join(DRY_RUN ? tmpDir : texDir, `${base}.webp`);
    execFileSync(CWEBP, ['-quiet', '-q', base.startsWith('corrugated-edge') ? '95' : '92', '-m', '6', '-sharp_yuv', png, '-o', outWebp], { stdio: 'inherit' });
    generated.push(outWebp);
  }
  const pyBake = `
import os, sys
from PIL import Image
tex_dir, out_dir = sys.argv[1], sys.argv[2]
for src, dst, ink, mult in [("paper-cream.png","paper-cream-grain.png",(48,30,12),0.95),("paper-kraft.png","paper-kraft-grain.png",(64,42,16),0.92)]:
    im = Image.open(os.path.join(tex_dir, src)).convert("RGB").resize((192, 192), Image.LANCZOS)
    out = Image.new("RGBA", im.size)
    sp, dp = im.load(), out.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            r, g, b = sp[x, y]
            a = min(255, int(round(min(1.0, max(0.0, (1.0 - (0.299*r + 0.587*g + 0.114*b)/255.0) * mult)) * 255 / 3.0) * 3))
            dp[x, y] = (*ink, a)
    out.save(os.path.join(out_dir, dst))
`;
  execFileSync('python3', ['-c', pyBake, texDir, tmpDir], { stdio: 'inherit' });
  for (const base of ['paper-cream-grain', 'paper-kraft-grain']) {
    const outWebp = path.join(DRY_RUN ? tmpDir : texDir, `${base}.webp`);
    execFileSync(CWEBP, ['-quiet', '-q', '85', '-alpha_q', '90', '-alpha_filter', 'best', '-m', '6', path.join(tmpDir, `${base}.png`), '-o', outWebp], { stdio: 'inherit' });
    generated.push(outWebp);
  }
  for (const f of generated) {
    const i = getImageInfo(f); afterBytes += i.bytes; afterRgba += i.w * i.h * 4;
    console.log(`  ${path.basename(f).padEnd(32)} ${i.w}x${i.h}  ${(i.bytes / 1024).toFixed(1)} KB`);
  }
  if (!DRY_RUN) pngFiles.forEach((p) => fs.unlinkSync(p));
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(`\n=== assets/textures/ SUMMARY ===\nDisk: ${(beforeBytes / 1024).toFixed(1)} KB (7 PNGs) -> ${(afterBytes / 1024).toFixed(1)} KB (${generated.length} WebPs, ${(((afterBytes - beforeBytes) / beforeBytes) * 100).toFixed(1)}%)`);
  console.log(`Decoded RGBA: ${(beforeRgba / 1048576).toFixed(2)} MB -> ${(afterRgba / 1048576).toFixed(2)} MB (includes 2 pre-baked alpha-grain tiles for zero-mix-blend-mode compositing)`);
}

optimizeTextureAssets();
optimizePapercraftAssets();
