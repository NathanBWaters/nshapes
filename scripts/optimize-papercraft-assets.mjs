#!/usr/bin/env node
/**
 * Reproducible Nano Banana 3 Papercraft & Seamless Texture Optimizer
 *
 * Right-sizes oversized papercraft WebP assets to crisp iPhone 14 Retina budgets
 * (preserving exact aspect ratios, alpha edges, and proportional 9-slice insets)
 * and converts `assets/textures/*.png` to compact WebP + pre-baked alpha grain
 * overlays (eliminating Safari/WebKit `mix-blend-mode: multiply` isolation layers).
 *
 * Usage:
 *   node scripts/optimize-papercraft-assets.mjs [--dry-run]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DRY_RUN = process.argv.includes('--dry-run');

const CWEBP = fs.existsSync('/opt/homebrew/bin/cwebp')
  ? '/opt/homebrew/bin/cwebp'
  : 'cwebp';

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
    } else if (!entry.name.startsWith('.')) {
      out.push(full);
    }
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
    if (chunk === 'VP8X') {
      return {
        fmt: 'WEBP',
        w: 1 + buf.readUIntLE(24, 3),
        h: 1 + buf.readUIntLE(27, 3),
        bytes: buf.length,
      };
    }
    if (chunk === 'VP8 ') {
      return {
        fmt: 'WEBP',
        w: buf.readUInt16LE(26) & 0x3fff,
        h: buf.readUInt16LE(28) & 0x3fff,
        bytes: buf.length,
      };
    }
    if (chunk === 'VP8L') {
      const bits = buf.readUInt32LE(21);
      return {
        fmt: 'WEBP',
        w: (bits & 0x3fff) + 1,
        h: ((bits >> 14) & 0x3fff) + 1,
        bytes: buf.length,
      };
    }
  }
  throw new Error(`Unsupported image format: ${filePath}`);
}

/**
 * Exact 9-slice specs keyed by filename in `assets/papercraft/`.
 * Each plate scales uniformly to `targetDpr` (capped by optional `maxSide`),
 * and the script emits exact proportional `slice` insets while keeping logical `edgeWidth` fixed.
 */
const NINE_SLICE_SPECS = {
  // nb3Assets.ts
  'home-card-summit.webp': {
    registry: 'nb3Assets',
    key: 'homeCardSummit',
    slice: { top: 46, right: 86, bottom: 52, left: 74 },
    edgeWidth: { top: 18, right: 34, bottom: 20, left: 28 },
    targetDpr: 2.5,
  },
  'home-card-freeplay.webp': {
    registry: 'nb3Assets',
    key: 'homeCardFreeplay',
    slice: { top: 44, right: 56, bottom: 48, left: 56 },
    edgeWidth: { top: 16, right: 20, bottom: 18, left: 20 },
    targetDpr: 2.5,
  },
  'home-pill-roguelike.webp': {
    registry: 'nb3Assets',
    key: 'homePillRoguelike',
    slice: { top: 28, right: 32, bottom: 30, left: 32 },
    edgeWidth: { top: 7, right: 9, bottom: 8, left: 9 },
    targetDpr: 2.5,
  },
  'map-play-btn-gold.webp': {
    registry: 'nb3Assets',
    key: 'mapPlayBtnGold',
    slice: { top: 40, right: 54, bottom: 46, left: 54 },
    edgeWidth: { top: 13, right: 17, bottom: 15, left: 17 },
    targetDpr: 2.5,
  },
  'map-coach-note.webp': {
    registry: 'nb3Assets',
    key: 'mapCoachNote',
    slice: { top: 48, right: 86, bottom: 52, left: 52 },
    edgeWidth: { top: 16, right: 28, bottom: 17, left: 17 },
    targetDpr: 2.5,
  },

  // nb3BattleUiAssets.ts
  'briefing-clipboard-shell.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingClipboardShell',
    slice: { top: 72, right: 72, bottom: 76, left: 72 },
    edgeWidth: { top: 24, right: 24, bottom: 26, left: 24 },
    targetDpr: 2.25,
    maxSide: 525,
  },
  'briefing-sheet-cream.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingSheetCream',
    slice: { top: 74, right: 74, bottom: 78, left: 74 },
    edgeWidth: { top: 22, right: 22, bottom: 24, left: 22 },
    targetDpr: 2.5,
    maxSide: 480,
  },
  'briefing-header-sage.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingHeaderSage',
    slice: { top: 138, right: 56, bottom: 72, left: 186 },
    edgeWidth: { top: 44, right: 18, bottom: 22, left: 58 },
    targetDpr: 2.5,
    maxSide: 520,
  },
  'briefing-weapon-card.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingWeaponCard',
    slice: { top: 56, right: 56, bottom: 62, left: 56 },
    edgeWidth: { top: 16, right: 16, bottom: 18, left: 16 },
    targetDpr: 2.5,
  },
  'briefing-weapon-card-selected.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingWeaponCardSelected',
    slice: { top: 64, right: 64, bottom: 70, left: 64 },
    edgeWidth: { top: 18, right: 18, bottom: 20, left: 18 },
    targetDpr: 2.5,
  },
  'briefing-goal-card.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingGoalCard',
    slice: { top: 48, right: 48, bottom: 54, left: 48 },
    edgeWidth: { top: 15, right: 15, bottom: 17, left: 15 },
    targetDpr: 2.5,
  },
  'briefing-torn-gold.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingTornGold',
    slice: { top: 44, right: 58, bottom: 48, left: 58 },
    edgeWidth: { top: 14, right: 18, bottom: 15, left: 18 },
    targetDpr: 2.5,
  },
  'briefing-rules-ribbon.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingRulesRibbon',
    slice: { top: 38, right: 92, bottom: 42, left: 92 },
    edgeWidth: { top: 11, right: 26, bottom: 12, left: 26 },
    targetDpr: 2.5,
  },
  'briefing-fight-plaque.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingFightPlaque',
    slice: { top: 56, right: 224, bottom: 62, left: 224 },
    edgeWidth: { top: 15, right: 60, bottom: 17, left: 60 },
    targetDpr: 2.5,
  },
  'briefing-fight-stapled.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'briefingFightStapled',
    slice: { top: 46, right: 108, bottom: 52, left: 108 },
    edgeWidth: { top: 13, right: 30, bottom: 15, left: 30 },
    targetDpr: 2.5,
  },
  'battle-hp-frame.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'battleHpFrame',
    slice: { top: 32, right: 64, bottom: 34, left: 64 },
    edgeWidth: { top: 8, right: 15, bottom: 8, left: 15 },
    targetDpr: 2.5,
  },
  'battle-hud-pill.webp': {
    registry: 'nb3BattleUiAssets',
    key: 'battleHudPill',
    slice: { top: 36, right: 78, bottom: 42, left: 78 },
    edgeWidth: { top: 9, right: 18, bottom: 10, left: 18 },
    targetDpr: 2.5,
  },

  // nb3HubAssets.ts
  'hub-lb-header-gold.webp': {
    registry: 'nb3HubAssets',
    key: 'lbHeaderGold',
    slice: { top: 42, right: 56, bottom: 48, left: 56 },
    edgeWidth: { top: 15, right: 18, bottom: 17, left: 18 },
    targetDpr: 2.5,
  },
  'hub-lb-footer-riveted.webp': {
    registry: 'nb3HubAssets',
    key: 'lbFooterRiveted',
    slice: { top: 62, right: 78, bottom: 66, left: 78 },
    edgeWidth: { top: 18, right: 22, bottom: 19, left: 22 },
    targetDpr: 2.5,
  },
  'hub-lb-code-tape.webp': {
    registry: 'nb3HubAssets',
    key: 'lbCodeTape',
    slice: { top: 34, right: 112, bottom: 36, left: 112 },
    edgeWidth: { top: 8, right: 24, bottom: 8, left: 24 },
    targetDpr: 2.5,
  },
  'hub-wardrobe-header-gold.webp': {
    registry: 'nb3HubAssets',
    key: 'wardrobeHeaderGold',
    slice: { top: 44, right: 56, bottom: 48, left: 56 },
    edgeWidth: { top: 12, right: 16, bottom: 14, left: 16 },
    targetDpr: 2.5,
  },
  'hub-wardrobe-swatch-tray.webp': {
    registry: 'nb3HubAssets',
    key: 'wardrobeSwatchTray',
    slice: { top: 34, right: 86, bottom: 38, left: 86 },
    edgeWidth: { top: 9, right: 24, bottom: 10, left: 24 },
    targetDpr: 2.5,
  },
  'hub-workbench-header.webp': {
    registry: 'nb3HubAssets',
    key: 'workbenchHeader',
    slice: { top: 76, right: 84, bottom: 78, left: 84 },
    edgeWidth: { top: 18, right: 20, bottom: 18, left: 20 },
    targetDpr: 2.5,
  },
  'hub-card-cream.webp': {
    registry: 'nb3HubAssets',
    key: 'cardCream',
    slice: { top: 48, right: 48, bottom: 52, left: 48 },
    edgeWidth: { top: 12, right: 12, bottom: 13, left: 12 },
    targetDpr: 2.5,
  },
  'hub-card-equipped.webp': {
    registry: 'nb3HubAssets',
    key: 'cardEquipped',
    slice: { top: 38, right: 38, bottom: 42, left: 38 },
    edgeWidth: { top: 12, right: 12, bottom: 13, left: 12 },
    targetDpr: 2.5,
  },
  'hub-card-locked.webp': {
    registry: 'nb3HubAssets',
    key: 'cardLocked',
    slice: { top: 38, right: 38, bottom: 42, left: 38 },
    edgeWidth: { top: 12, right: 12, bottom: 13, left: 12 },
    targetDpr: 2.5,
  },
  'hub-pill-gold.webp': {
    registry: 'nb3HubAssets',
    key: 'pillGold',
    slice: { top: 36, right: 50, bottom: 40, left: 50 },
    edgeWidth: { top: 9, right: 13, bottom: 10, left: 13 },
    targetDpr: 2.5,
  },
  'hub-pill-teal.webp': {
    registry: 'nb3HubAssets',
    key: 'pillTeal',
    slice: { top: 36, right: 50, bottom: 40, left: 50 },
    edgeWidth: { top: 9, right: 13, bottom: 10, left: 13 },
    targetDpr: 2.5,
  },
  'hub-tab-gold.webp': {
    registry: 'nb3HubAssets',
    key: 'tabGold',
    slice: { top: 40, right: 72, bottom: 16, left: 72 },
    edgeWidth: { top: 11, right: 18, bottom: 4, left: 18 },
    targetDpr: 2.5,
  },
  'hub-tab-dark.webp': {
    registry: 'nb3HubAssets',
    key: 'tabDark',
    slice: { top: 40, right: 72, bottom: 16, left: 72 },
    edgeWidth: { top: 11, right: 18, bottom: 4, left: 18 },
    targetDpr: 2.5,
  },
  'hub-ribbon-new-red.webp': {
    registry: 'nb3HubAssets',
    key: 'ribbonNewRed',
    slice: { top: 26, right: 58, bottom: 30, left: 72 },
    edgeWidth: { top: 5, right: 10, bottom: 6, left: 13 },
    targetDpr: 2.75,
  },

  // nb3SummitAssets.ts
  'summit-hub-bg.webp': {
    registry: 'nb3SummitAssets',
    key: 'hubBg',
    slice: { top: 32, right: 32, bottom: 32, left: 32 },
    edgeWidth: { top: 14, right: 14, bottom: 14, left: 14 },
    fixedWidth: 576,
  },
  'summit-hub-cta-gold.webp': {
    registry: 'nb3SummitAssets',
    key: 'hubCtaGold',
    slice: { top: 34, right: 56, bottom: 42, left: 56 },
    edgeWidth: { top: 11, right: 18, bottom: 14, left: 18 },
    targetDpr: 2.5,
  },
  'summit-asc-card.webp': {
    registry: 'nb3SummitAssets',
    key: 'ascCard',
    slice: { top: 34, right: 42, bottom: 38, left: 42 },
    edgeWidth: { top: 11, right: 14, bottom: 13, left: 14 },
    targetDpr: 2.5,
  },
  'summit-gear-ribbon.webp': {
    registry: 'nb3SummitAssets',
    key: 'gearRibbon',
    slice: { top: 24, right: 64, bottom: 28, left: 34 },
    edgeWidth: { top: 7, right: 20, bottom: 8, left: 10 },
    targetDpr: 2.5,
  },
  'summit-tab-active.webp': {
    registry: 'nb3SummitAssets',
    key: 'tabActive',
    slice: { top: 44, right: 48, bottom: 12, left: 48 },
    edgeWidth: { top: 12, right: 14, bottom: 3, left: 14 },
    targetDpr: 2.5,
  },
  'summit-tab-inactive.webp': {
    registry: 'nb3SummitAssets',
    key: 'tabInactive',
    slice: { top: 44, right: 48, bottom: 12, left: 48 },
    edgeWidth: { top: 12, right: 14, bottom: 3, left: 14 },
    targetDpr: 2.5,
  },
  'summit-ranks-gold.webp': {
    registry: 'nb3SummitAssets',
    key: 'ranksGold',
    slice: { top: 44, right: 64, bottom: 46, left: 64 },
    edgeWidth: { top: 11, right: 16, bottom: 12, left: 16 },
    targetDpr: 2.5,
  },
  'summit-briefing-frame.webp': {
    registry: 'nb3SummitAssets',
    key: 'briefingFrame',
    slice: { top: 64, right: 62, bottom: 64, left: 62 },
    edgeWidth: { top: 24, right: 23, bottom: 24, left: 23 },
    fixedWidth: 520,
  },
  'summit-parry-card.webp': {
    registry: 'nb3SummitAssets',
    key: 'parryCard',
    slice: { top: 38, right: 96, bottom: 42, left: 96 },
    edgeWidth: { top: 13, right: 32, bottom: 14, left: 32 },
    targetDpr: 2.5,
  },
  'summit-trick-strip.webp': {
    registry: 'nb3SummitAssets',
    key: 'trickStrip',
    slice: { top: 42, right: 96, bottom: 38, left: 96 },
    edgeWidth: { top: 13, right: 28, bottom: 12, left: 28 },
    targetDpr: 2.5,
  },
  'summit-ribbon-teal.webp': {
    registry: 'nb3SummitAssets',
    key: 'ribbonTeal',
    slice: { top: 24, right: 54, bottom: 36, left: 64 },
    edgeWidth: { top: 6, right: 14, bottom: 9, left: 17 },
    targetDpr: 2.5,
  },
  'summit-act-ribbon.webp': {
    registry: 'nb3SummitAssets',
    key: 'actRibbon',
    slice: { top: 42, right: 112, bottom: 42, left: 160 },
    edgeWidth: { top: 11, right: 28, bottom: 11, left: 42 },
    targetDpr: 2.5,
  },
};

const SUMMIT_TILE_FILES = [
  'summit-tile-battle.webp',
  'summit-tile-active.webp',
  'summit-tile-elite.webp',
  'summit-tile-locked.webp',
  'summit-tile-event.webp',
  'summit-tile-campfire.webp',
  'summit-tile-treasure.webp',
  'summit-tile-shop.webp',
];
for (const tf of SUMMIT_TILE_FILES) {
  NINE_SLICE_SPECS[tf] = {
    registry: 'nb3SummitAssets',
    key: 'roomTile',
    slice: { top: 48, right: 52, bottom: 52, left: 52 },
    edgeWidth: { top: 15, right: 16, bottom: 16, left: 16 },
    fixedWidth: 230, // uniform 0.7667x across all 8 summit tiles so roomTile slice matches identically
  };
}

/**
 * Target max width / max side for non-9-slice papercraft WebPs, calibrated to
 * iPhone 14 (390×844, 3× DPR) rendered logical dimensions with zero visible softness.
 */
function getTargetDims(relPath, w, h) {
  const bn = path.basename(relPath);

  if (relPath.startsWith('assets/papercraft/weapons-hd/')) {
    const maxSide = 480;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 82 };
  }
  if (relPath.startsWith('assets/papercraft/weapons/')) {
    const maxSide = 160;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 86 };
  }
  if (relPath.startsWith('assets/papercraft/passives/')) {
    const maxSide = 96;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 90 };
  }

  // 9-slice plates
  if (NINE_SLICE_SPECS[bn]) {
    const spec = NINE_SLICE_SPECS[bn];
    let scale = 1;
    if (spec.fixedWidth) {
      scale = Math.min(1, spec.fixedWidth / w);
    } else {
      const currentDpr = Math.max(
        spec.slice.top / spec.edgeWidth.top,
        spec.slice.right / spec.edgeWidth.right,
        spec.slice.bottom / spec.edgeWidth.bottom,
        spec.slice.left / spec.edgeWidth.left
      );
      if (currentDpr > spec.targetDpr) {
        scale = spec.targetDpr / currentDpr;
      }
      if (spec.maxSide && Math.max(w * scale, h * scale) > spec.maxSide) {
        scale = Math.min(scale, spec.maxSide / Math.max(w, h));
      }
    }
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 90 };
  }

  // Full-viewport terrain backgrounds (rendered at 390pt wide on iPhone 14)
  if (
    bn === 'map-meadow-full-bg.webp' ||
    bn === 'map-woods-bg.webp' ||
    bn === 'map-canyon-bg.webp' ||
    bn === 'map-peaks-bg.webp' ||
    bn === 'map-summit-bg.webp' ||
    bn === 'summit-map-bg.webp'
  ) {
    const targetW = 600;
    return { w: targetW, h: Math.round((h * targetW) / w), q: 88 };
  }
  if (bn === 'home-bg-layer0.webp' || bn === 'theater-bg.webp') {
    const targetW = 576;
    return { w: targetW, h: Math.round((h * targetW) / w), q: 90 };
  }

  // Sparse 90-98% transparent swaying foreground / cloud / star overlays
  if (
    bn.includes('-fg-left.webp') ||
    bn.includes('-fg-right.webp') ||
    bn === 'home-bg-layer1-clouds.webp' ||
    bn === 'home-bg-layer2-pines.webp' ||
    bn === 'theater-stars.webp'
  ) {
    const targetW = 540;
    return { w: targetW, h: Math.round((h * targetW) / w), q: 90 };
  }
  if (bn === 'theater-curtains.webp') {
    const targetW = 576;
    return { w: targetW, h: Math.round((h * targetW) / w), q: 90 };
  }

  // Hero Home shadowbox & wordmark & Battle stage backdrops (keep tack-sharp!)
  if (
    bn === 'home-shadowbox-frame.webp' ||
    bn === 'home-title-logo.webp' ||
    bn.startsWith('stage-') && !bn.startsWith('stage-clouds-')
  ) {
    const targetW = 780;
    return { w: targetW, h: Math.round((h * targetW) / w), q: 90 };
  }

  // Secondary dioramas, aprons, canopies, banners
  if (
    bn === 'home-shadowbox-diorama.webp' ||
    bn === 'home-shadowbox-grass.webp' ||
    bn === 'home-subtitle-ribbon.webp' ||
    bn === 'battle-stage-apron.webp' ||
    bn === 'summit-canopy-woods.webp' ||
    bn === 'hub-camp-awning-backdrop.webp'
  ) {
    const targetW = 720;
    return { w: targetW, h: Math.round((h * targetW) / w), q: 90 };
  }

  if (
    bn === 'stage-clouds-day.webp' ||
    bn === 'stage-clouds-night.webp' ||
    bn === 'briefing-torn-sky.webp' ||
    bn === 'summit-hub-title.webp'
  ) {
    const targetW = 640;
    return { w: targetW, h: Math.round((h * targetW) / w), q: 90 };
  }

  if (bn === 'theater-pedestal.webp') {
    return { w: 512, h: Math.round((h * 512) / w), q: 90 };
  }
  if (bn === 'hub-camp-corkboard-bg.webp') {
    return { w: 480, h: Math.round((h * 480) / w), q: 88 };
  }
  if (
    bn === 'hub-wardrobe-stage-boutique.webp' ||
    bn === 'hub-wardrobe-stage-arctic.webp' ||
    bn === 'hub-wardrobe-shadowbox-frame.webp'
  ) {
    return { w: 384, h: 384, q: 90 };
  }
  if (bn === 'summit-hub-mountains.webp' || bn === 'summit-hub-stars.webp') {
    return { w: 432, h: Math.round((h * 432) / w), q: 90 };
  }

  // Round map pedestals (rendered ~101pt wide -> 256px = 2.53x DPR)
  if (bn.startsWith('map-pedestal-')) {
    return { w: 256, h: Math.round((h * 256) / w), q: 90 };
  }
  if (bn === 'map-ribbon-new.webp' || bn === 'summit-washi-stripe.webp') {
    return { w: 240, h: Math.round((h * 240) / w), q: 90 };
  }

  // Small icons & buttons (exact 3.0x Retina for max rendered logical size)
  if (bn.startsWith('home-tile-')) {
    const scale = Math.min(1, 132 / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 90 };
  }
  if (bn.startsWith('home-icon-') || bn.startsWith('briefing-trophy-')) {
    const scale = Math.min(1, 144 / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 90 };
  }
  if (
    bn === 'map-icon-star.webp' ||
    bn === 'map-icon-star-empty.webp' ||
    bn === 'map-icon-coins.webp' ||
    bn === 'map-icon-lock.webp'
  ) {
    const scale = Math.min(1, 84 / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 90 };
  }
  if (
    bn.startsWith('map-icon-') ||
    bn.startsWith('summit-icon-') ||
    bn.startsWith('hub-lb-medal-') ||
    bn === 'hub-lb-trophy.webp' ||
    bn === 'briefing-close-btn.webp' ||
    bn === 'battle-pause-btn.webp'
  ) {
    const scale = Math.min(1, 112 / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale), q: 90 };
  }

  // Already tiny (e.g. hub-brass-pin 65x72)
  return { w, h, q: 92 };
}

function optimizePapercraftAssets() {
  const dir = path.join(ROOT, 'assets', 'papercraft');
  const files = walk(dir).filter((f) => f.endsWith('.webp'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-nb3-opt-'));

  let beforeBytes = 0;
  let afterBytes = 0;
  let beforeRgba = 0;
  let afterRgba = 0;
  let resizedCount = 0;
  const updatedSlices = {};

  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const bn = path.basename(file);
    const before = getImageInfo(file);
    beforeBytes += before.bytes;
    beforeRgba += before.w * before.h * 4;

    const target = getTargetDims(rel, before.w, before.h);
    const willResize = target.w < before.w || target.h < before.h;

    if (NINE_SLICE_SPECS[bn]) {
      const spec = NINE_SLICE_SPECS[bn];
      const sx = target.w / before.w;
      const sy = target.h / before.h;
      const nextSlice = {
        top: Math.max(4, Math.round(spec.slice.top * sy)),
        right: Math.max(4, Math.round(spec.slice.right * sx)),
        bottom: Math.max(4, Math.round(spec.slice.bottom * sy)),
        left: Math.max(4, Math.round(spec.slice.left * sx)),
      };
      // Guard against slice overlap
      if (nextSlice.left + nextSlice.right >= target.w - 4) {
        throw new Error(`Horizontal slice overflow on ${bn}: ${JSON.stringify(nextSlice)} vs ${target.w}`);
      }
      if (nextSlice.top + nextSlice.bottom >= target.h - 4) {
        throw new Error(`Vertical slice overflow on ${bn}: ${JSON.stringify(nextSlice)} vs ${target.h}`);
      }
      updatedSlices[`${spec.registry}.${spec.key}`] = {
        file: bn,
        from: `${before.w}x${before.h}`,
        to: `${target.w}x${target.h}`,
        slice: nextSlice,
        edgeWidth: spec.edgeWidth,
      };
    }

    if (!willResize) {
      afterBytes += before.bytes;
      afterRgba += before.w * before.h * 4;
      continue;
    }

    const tmpOut = path.join(tmpDir, `${resizedCount}_${bn}`);
    const args = [
      '-quiet',
      '-q', String(target.q),
      '-alpha_q', '95',
      '-m', '6',
      '-sharp_yuv',
      '-resize', String(target.w), String(target.h),
      file,
      '-o', tmpOut,
    ];

    execFileSync(CWEBP, args, { stdio: 'inherit' });
    const after = getImageInfo(tmpOut);
    afterBytes += after.bytes;
    afterRgba += after.w * after.h * 4;
    resizedCount++;

    if (!DRY_RUN) {
      fs.copyFileSync(tmpOut, file);
    }
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log('\n=== assets/papercraft/ SUMMARY ===');
  console.log(`Files: ${files.length} (resized: ${resizedCount})`);
  console.log(
    `Disk: ${(beforeBytes / 1024).toFixed(1)} KB -> ${(afterBytes / 1024).toFixed(1)} KB (${(((afterBytes - beforeBytes) / beforeBytes) * 100).toFixed(1)}%)`
  );
  console.log(
    `Decoded RGBA: ${(beforeRgba / 1024 / 1024).toFixed(2)} MB -> ${(afterRgba / 1024 / 1024).toFixed(2)} MB (${(((afterRgba - beforeRgba) / beforeRgba) * 100).toFixed(1)}%)`
  );
  console.log('\n=== UPDATED 9-SLICE INSETS ===');
  for (const [k, v] of Object.entries(updatedSlices)) {
    console.log(
      `  ${k.padEnd(46)} ${v.from.padEnd(9)} -> ${v.to.padEnd(9)} slice: { top: ${v.slice.top}, right: ${v.slice.right}, bottom: ${v.slice.bottom}, left: ${v.slice.left} }`
    );
  }
}

function optimizeTextureAssets() {
  const texDir = path.join(ROOT, 'assets', 'textures');
  const pngFiles = walk(texDir).filter((f) => f.endsWith('.png'));
  if (pngFiles.length === 0) {
    console.log('\n=== assets/textures/ already converted to WebP ===');
    return;
  }

  let beforeBytes = 0;
  let beforeRgba = 0;
  for (const f of pngFiles) {
    const info = getImageInfo(f);
    beforeBytes += info.bytes;
    beforeRgba += info.w * info.h * 4;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-tex-opt-'));
  const generated = [];

  for (const png of pngFiles) {
    const base = path.basename(png, '.png');
    const outWebp = path.join(DRY_RUN ? tmpDir : texDir, `${base}.webp`);
    const isCorrugated = base.startsWith('corrugated-edge');
    const args = isCorrugated
      ? ['-quiet', '-q', '95', '-m', '6', '-sharp_yuv', png, '-o', outWebp]
      : ['-quiet', '-q', '92', '-m', '6', '-sharp_yuv', png, '-o', outWebp];
    execFileSync(CWEBP, args, { stdio: 'inherit' });
    generated.push(outWebp);
  }

  // Pre-bake translucent warm-sepia fiber grain WebPs for cream & kraft so Web
  // PaperTextureLayer renders blendMode="multiply" at mix-blend-mode: normal
  // with ZERO WebKit offscreen compositor isolation passes!
  const pyBake = `
import os, sys
from PIL import Image

tex_dir, out_dir = sys.argv[1], sys.argv[2]
specs = [
    ("paper-cream.png", "paper-cream-grain.png", (48, 30, 12), 0.95),
    ("paper-kraft.png", "paper-kraft-grain.png", (64, 42, 16), 0.92),
]
for src_name, dst_name, ink, mult in specs:
    im = Image.open(os.path.join(tex_dir, src_name)).convert("RGB").resize((192, 192), Image.LANCZOS)
    w, h = im.size
    out = Image.new("RGBA", (w, h))
    src_px = im.load()
    dst_px = out.load()
    ir, ig, ib = ink
    for y in range(h):
        for x in range(w):
            r, g, b = src_px[x, y]
            luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
            a = int(round(min(1.0, max(0.0, (1.0 - luma) * mult)) * 255))
            a = min(255, int(round(a / 3.0) * 3))
            dst_px[x, y] = (ir, ig, ib, a)
    out.save(os.path.join(out_dir, dst_name))
`;
  execFileSync('python3', ['-c', pyBake, texDir, tmpDir], { stdio: 'inherit' });

  for (const grainBase of ['paper-cream-grain', 'paper-kraft-grain']) {
    const srcPng = path.join(tmpDir, `${grainBase}.png`);
    const outWebp = path.join(DRY_RUN ? tmpDir : texDir, `${grainBase}.webp`);
    execFileSync(
      CWEBP,
      ['-quiet', '-q', '85', '-alpha_q', '90', '-alpha_filter', 'best', '-m', '6', srcPng, '-o', outWebp],
      { stdio: 'inherit' }
    );
    generated.push(outWebp);
  }

  let afterBytes = 0;
  let afterRgba = 0;
  for (const f of generated) {
    const info = getImageInfo(f);
    afterBytes += info.bytes;
    afterRgba += info.w * info.h * 4;
    console.log(
      `  ${path.basename(f).padEnd(32)} ${info.w}x${info.h}  ${(info.bytes / 1024).toFixed(1)} KB`
    );
  }

  if (!DRY_RUN) {
    for (const png of pngFiles) {
      fs.unlinkSync(png);
    }
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log('\n=== assets/textures/ SUMMARY ===');
  console.log(
    `Disk: ${(beforeBytes / 1024).toFixed(1)} KB (7 PNGs) -> ${(afterBytes / 1024).toFixed(1)} KB (${generated.length} WebPs, ${(((afterBytes - beforeBytes) / beforeBytes) * 100).toFixed(1)}%)`
  );
  console.log(
    `Decoded RGBA: ${(beforeRgba / 1024 / 1024).toFixed(2)} MB -> ${(afterRgba / 1024 / 1024).toFixed(2)} MB (includes 2 pre-baked alpha-grain tiles for zero-mix-blend-mode compositing)`
  );
}

optimizeTextureAssets();
optimizePapercraftAssets();
