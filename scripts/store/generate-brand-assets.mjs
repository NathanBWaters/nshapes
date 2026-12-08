#!/usr/bin/env node
/**
 * Reproducibly renders crisp, vector-sharp NShapes brand assets built around
 * our scientifically verified, zero-SET-overlap triad:
 *   Shapes: Circle · Triangle · Pointed 6-vertex Bolt
 *   Colors: Tangerine Orange (#DF5A00) · Electric Sky Blue (#007ED9) · Berry Pink (#940E65)
 *
 * Strips alpha channels from Apple/Google opaque store assets so ITMS-90717
 * checks always pass.
 *
 * Usage: node scripts/store/generate-brand-assets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();

// Exact verified palette & geometry (matching src/utils/cardVisuals.ts)
const COLOR_ORANGE = '#DF5A00';
const COLOR_BLUE = '#007ED9';
const COLOR_PINK = '#940E65';
const ACTION_YELLOW = '#FFDE00';
const INK = '#1E2530';
const LOGIC_TEAL = '#16AA98';
const TABBY_ORANGE = '#FF9538';
const TABBY_STRIPE = '#C2410C';
const TABBY_CREAM = '#FFF7ED';
const NOSE_PINK = '#FF7169';
const BOLT_POINTS_24x30 = '14.8,1.8 12.5,11.8 22.4,9.2 9.2,28.2 11.5,18.2 1.6,20.8';
const TRIANGLE_POINTS_24x30 = '12,2.2 22,26.8 2,26.8';

function buildStarburstPolygon(cx, cy, outerR, innerR, points = 16) {
  const coords = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI * i) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return coords.join(' ');
}

function buildOrangeTabbyMascot({ x, y, scale = 2.05 }) {
  return `
    <g transform="translate(${x} ${y}) scale(${scale})" filter="url(#softShadow)">
      <ellipse cx="50" cy="91" rx="28" ry="6" fill="rgba(4, 14, 34, 0.34)" />
      <!-- Striped curling tail -->
      <path
        d="M 68 80 C 84 79, 93 66, 89 50 C 87 42, 79 41, 78 48 C 77 54, 83 56, 83 63 C 83 70, 75 74, 67 75 Z"
        fill="${TABBY_ORANGE}"
        stroke="${INK}"
        stroke-width="3.2"
        stroke-linejoin="round"
      />
      <path d="M 82 69 L 88 67" stroke="${TABBY_STRIPE}" stroke-width="2.8" stroke-linecap="round" />
      <path d="M 84 58 L 90 56" stroke="${TABBY_STRIPE}" stroke-width="2.8" stroke-linecap="round" />
      <!-- Sitting body + teal collar & gold bell -->
      <path
        d="M 31 58 C 25 69, 26 86, 36 89 L 64 89 C 74 86, 75 69, 69 58 Z"
        fill="${TABBY_ORANGE}"
        stroke="${INK}"
        stroke-width="3.3"
        stroke-linejoin="round"
      />
      <ellipse cx="50" cy="76" rx="12.5" ry="10.5" fill="${TABBY_CREAM}" />
      <path d="M 29 70 L 35 71 M 28 77 L 35 77" stroke="${TABBY_STRIPE}" stroke-width="2.6" stroke-linecap="round" />
      <path d="M 71 70 L 65 71 M 72 77 L 65 77" stroke="${TABBY_STRIPE}" stroke-width="2.6" stroke-linecap="round" />
      <path d="M 34 61 Q 50 67 66 61" stroke="${LOGIC_TEAL}" stroke-width="5.2" stroke-linecap="round" fill="none" />
      <path d="M 34 61 Q 50 67 66 61" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" fill="none" />
      <circle cx="50" cy="66.5" r="4.2" fill="${ACTION_YELLOW}" stroke="${INK}" stroke-width="2.2" />
      <circle cx="50" cy="67.5" r="1.1" fill="${INK}" />
      <!-- Ears -->
      <path d="M 24 35 L 20 12 L 41 25 Z" fill="${TABBY_ORANGE}" stroke="${INK}" stroke-width="3.3" stroke-linejoin="round" />
      <polygon points="25,31 23,17 36,25" fill="${NOSE_PINK}" />
      <path d="M 76 35 L 80 12 L 59 25 Z" fill="${TABBY_ORANGE}" stroke="${INK}" stroke-width="3.3" stroke-linejoin="round" />
      <polygon points="75,31 77,17 64,25" fill="${NOSE_PINK}" />
      <!-- Head & whiskers -->
      <path
        d="M 24 45 C 24 27, 36 22, 50 22 C 64 22, 76 27, 76 45 C 77 56, 65 63, 50 63 C 35 63, 23 56, 24 45 Z"
        fill="${TABBY_ORANGE}"
        stroke="${INK}"
        stroke-width="3.3"
        stroke-linejoin="round"
      />
      <path d="M 43 24 L 45 31 M 50 23 L 50 32 M 57 24 L 55 31" stroke="${TABBY_STRIPE}" stroke-width="2.8" stroke-linecap="round" />
      <ellipse cx="50" cy="52.5" rx="12.5" ry="7.5" fill="${TABBY_CREAM}" />
      <g stroke="${INK}" stroke-width="2.1" stroke-linecap="round">
        <line x1="17" y1="46" x2="28" y2="48" />
        <line x1="16" y1="52" x2="28" y2="52" />
        <line x1="83" y1="46" x2="72" y2="48" />
        <line x1="84" y1="52" x2="72" y2="52" />
      </g>
      <!-- Eyes -->
      <circle cx="39.5" cy="42.5" r="4.8" fill="${INK}" />
      <circle cx="41.1" cy="40.9" r="1.7" fill="#FFFFFF" />
      <circle cx="38.2" cy="44.3" r="0.9" fill="#FFFFFF" />
      <circle cx="62.5" cy="42.5" r="4.8" fill="${INK}" />
      <circle cx="64.1" cy="40.9" r="1.7" fill="#FFFFFF" />
      <circle cx="61.2" cy="44.3" r="0.9" fill="#FFFFFF" />
      <!-- Nose & happy grin -->
      <polygon points="46.8,48.5 53.2,48.5 50,52.2" fill="${NOSE_PINK}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" />
      <path d="M 44.5 53 Q 50 61.5 55.5 53 Z" fill="${NOSE_PINK}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" />
      <!-- Cheering paws -->
      <ellipse cx="25" cy="60" rx="6.5" ry="5.5" fill="${TABBY_CREAM}" stroke="${INK}" stroke-width="2.8" />
      <circle cx="25" cy="60.5" r="2" fill="${NOSE_PINK}" />
      <ellipse cx="75" cy="59" rx="6.5" ry="5.5" fill="${TABBY_CREAM}" stroke="${INK}" stroke-width="2.8" />
      <circle cx="75" cy="59.5" r="2" fill="${NOSE_PINK}" />
    </g>
  `;
}

const ensureDir = (filePath) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
};

/**
 * Iconic NShapes Geometric Triad Badge:
 * Warm ivory rounded square tile framed in deep charcoal housing the 3 signature
 * shapes (Electric Blue Triangle, Berry Pink Circle, Tangerine Bolt) in balanced triangular symmetry.
 */
function triadEmblemGroup({ cx = 512, cy = 512, size = 700, showShadow = true } = {}) {
  const s = size / 700;
  const x = cx - size / 2;
  const y = cy - size / 2;
  const rx = Math.round(142 * s);
  const borderW = Math.round(22 * s);

  // Place the 3 shapes inside the 700x700 coordinate box mapped from 24x30 geometry
  // Top: Electric Sky Blue Triangle
  // Bottom-Left: Berry Pink Circle
  // Bottom-Right: Tangerine Orange Chunky Bolt
  const shapeScale = 10.6 * s;
  const triX = cx - 12 * shapeScale;
  const triY = cy - 294 * s;
  const circX = cx - 152 * s;
  const circY = cy + 128 * s;
  const circR = 100 * s;
  const boltX = cx + 24 * s;
  const boltY = cy - 31 * s;

  return `
    ${
      showShadow
        ? `<rect x="${x}" y="${y + Math.round(22 * s)}" width="${size}" height="${size}" rx="${rx}" fill="rgba(4, 14, 34, 0.36)" filter="url(#emblemShadow)" />`
        : ''
    }
    <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="#FAF7F0" stroke="#1E2530" stroke-width="${borderW}" />
    <!-- Subtle geometric prism highlight ring inside tile -->
    <circle cx="${cx}" cy="${cy + Math.round(18 * s)}" r="${Math.round(238 * s)}" fill="none" stroke="rgba(30, 37, 48, 0.08)" stroke-width="${Math.round(6 * s)}" stroke-dasharray="${Math.round(16 * s)} ${Math.round(14 * s)}" />

    <!-- Top: Electric Sky Blue Triangle -->
    <g transform="translate(${triX.toFixed(1)} ${triY.toFixed(1)}) scale(${shapeScale.toFixed(3)})">
      <polygon points="${TRIANGLE_POINTS_24x30}" fill="${COLOR_BLUE}" stroke="${COLOR_BLUE}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
    </g>

    <!-- Bottom-Left: Berry Pink Circle -->
    <circle cx="${circX.toFixed(1)}" cy="${circY.toFixed(1)}" r="${circR.toFixed(1)}" fill="${COLOR_PINK}" />

    <!-- Bottom-Right: Tangerine Orange Chunky Bolt -->
    <g transform="translate(${boltX.toFixed(1)} ${boltY.toFixed(1)}) scale(${shapeScale.toFixed(3)})">
      <polygon points="${BOLT_POINTS_24x30}" fill="${COLOR_ORANGE}" stroke="${COLOR_ORANGE}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" />
    </g>
  `;
}

function buildAppIconHtml(size = 1024, { roundedMask = false } = {}) {
  const clip = roundedMask
    ? `<clipPath id="round"><rect x="0" y="0" width="1024" height="1024" rx="224" /></clipPath>`
    : '';
  const groupAttr = roundedMask ? 'clip-path="url(#round)"' : '';
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent;}</style></head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="72%">
      <stop offset="0%" stop-color="#1E4B8A" />
      <stop offset="60%" stop-color="#103260" />
      <stop offset="100%" stop-color="#081C3A" />
    </radialGradient>
    <filter id="emblemShadow" x="-18%" y="-18%" width="136%" height="140%">
      <feGaussianBlur stdDeviation="20" />
    </filter>
    ${clip}
  </defs>
  <g ${groupAttr}>
    <rect width="1024" height="1024" fill="url(#bg)" />
    <circle cx="512" cy="512" r="445" fill="none" stroke="rgba(255,255,255,0.07)" stroke-width="4" />
    ${triadEmblemGroup({ cx: 512, cy: 512, size: 736, showShadow: true })}
  </g>
</svg>
</body>
</html>`;
}

function buildAdaptiveForegroundHtml() {
  // Android adaptive icon safe zone is central 66% (676px diameter).
  // Keep rounded tile at 520x520 so corners stay comfortably inside circular/squircle masks!
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;width:1024px;height:1024px;overflow:hidden;background:transparent;}</style></head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <filter id="emblemShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="14" />
    </filter>
  </defs>
  ${triadEmblemGroup({ cx: 512, cy: 512, size: 520, showShadow: true })}
</svg>
</body>
</html>`;
}

function buildAdaptiveMonochromeHtml() {
  // Android 13+ Material You themed icon: bold pure-white Triad (Triangle + Circle + Bolt) inside safe zone
  const s = 540 / 700;
  const cx = 512;
  const cy = 512;
  const shapeScale = 11.2 * s;
  const triX = cx - 12 * shapeScale;
  const triY = cy - 306 * s;
  const circX = cx - 156 * s;
  const circY = cy + 132 * s;
  const circR = 106 * s;
  const boltX = cx + 22 * s;
  const boltY = cy - 32 * s;

  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;width:1024px;height:1024px;overflow:hidden;background:transparent;}</style></head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <g transform="translate(${triX.toFixed(1)} ${triY.toFixed(1)}) scale(${shapeScale.toFixed(3)})">
    <polygon points="${TRIANGLE_POINTS_24x30}" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
  </g>
  <circle cx="${circX.toFixed(1)}" cy="${circY.toFixed(1)}" r="${circR.toFixed(1)}" fill="#FFFFFF" />
  <g transform="translate(${boltX.toFixed(1)} ${boltY.toFixed(1)}) scale(${shapeScale.toFixed(3)})">
    <polygon points="${BOLT_POINTS_24x30}" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" />
  </g>
</svg>
</body>
</html>`;
}

function buildSplashIconHtml() {
  // Transparent emblem placed cleanly on #103260 splash background
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;width:1024px;height:1024px;overflow:hidden;background:transparent;}</style></head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <filter id="emblemShadow" x="-15%" y="-15%" width="130%" height="135%">
      <feGaussianBlur stdDeviation="20" />
    </filter>
  </defs>
  ${triadEmblemGroup({ cx: 512, cy: 512, size: 700, showShadow: true })}
</svg>
</body>
</html>`;
}

function buildFeatureGraphicHtml() {
  // 1024x500 Google Play Feature Graphic:
  // Cohesive deep-navy palette matching the App Icon, featuring Orange Tabby mascot,
  // golden starburst + fanned All-Unique NShapes Match (Circle / Triangle / Bolt),
  // generous safe margins (>= 50px all sides), and crisp current Dec 2026 feature pills.
  const burstOuter = buildStarburstPolygon(258, 246, 186, 118, 16);
  const burstInner = buildStarburstPolygon(258, 246, 146, 94, 16);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 1024px;
    height: 500px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }
</style>
</head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
  <defs>
    <linearGradient id="fgBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1E4E92" />
      <stop offset="52%" stop-color="#103260" />
      <stop offset="100%" stop-color="#071934" />
    </linearGradient>
    <radialGradient id="glow" cx="25%" cy="48%" r="44%">
      <stop offset="0%" stop-color="rgba(255, 222, 0, 0.34)" />
      <stop offset="52%" stop-color="rgba(255, 149, 56, 0.14)" />
      <stop offset="100%" stop-color="rgba(255, 212, 92, 0)" />
    </radialGradient>
    <filter id="softShadow" x="-20%" y="-20%" width="145%" height="145%">
      <feDropShadow dx="0" dy="10" stdDeviation="11" flood-color="#030D1E" flood-opacity="0.46" />
    </filter>
    <filter id="badgeShadow" x="-15%" y="-15%" width="135%" height="145%">
      <feDropShadow dx="0" dy="4" stdDeviation="0" flood-color="#081428" flood-opacity="0.9" />
    </filter>
    <!-- -45° diagonal hatch ("\\") for Electric Blue Triangles card -->
    <pattern id="blueHatch" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)">
      <rect x="0" y="0" width="5" height="2.5" fill="${COLOR_BLUE}" />
    </pattern>
  </defs>

  <rect width="1024" height="500" fill="url(#fgBg)" />
  <rect width="1024" height="500" fill="url(#glow)" />

  <!-- Subtle geometric blueprint rings -->
  <g opacity="0.09" stroke="#FFFFFF" stroke-width="1.5" fill="none">
    <circle cx="930" cy="66" r="135" />
    <circle cx="930" cy="66" r="205" />
    <circle cx="98" cy="456" r="145" />
  </g>

  <!-- Starburst energy behind fanned 3-card Set -->
  <polygon points="${burstOuter}" fill="#FF9538" fill-opacity="0.22" stroke="${ACTION_YELLOW}" stroke-width="1.8" stroke-opacity="0.34" />
  <polygon points="${burstInner}" fill="${ACTION_YELLOW}" fill-opacity="0.24" />

  <!-- Sparkle accents inside safe zone -->
  <g fill="${ACTION_YELLOW}" stroke="${INK}" stroke-width="2" stroke-linejoin="round">
    <polygon points="94,96 99,109 112,114 99,119 94,132 89,119 76,114 89,109" />
    <polygon points="412,92 416,102 426,106 416,110 412,120 408,110 398,106 408,102" />
    <polygon points="402,384 406,392 414,396 406,400 402,408 398,400 390,396 398,392" />
  </g>

  <!-- Fanned NShapes Trio (All-Different: 1 Orange Outlined Circle · 2 Blue Hatched Triangles on Mist · 3 Berry Pink Solid Bolts) -->
  <!-- Card 1 (Left): 1 Orange Outlined Circle -->
  <g transform="translate(152 246) rotate(-17)" filter="url(#softShadow)">
    <rect x="-66" y="-92" width="132" height="184" rx="18" fill="#FAF7F0" stroke="${INK}" stroke-width="5" />
    <circle cx="-18" cy="-4" r="28" fill="none" stroke="${COLOR_ORANGE}" stroke-width="7.5" />
  </g>

  <!-- Card 2 (Right): 2 Electric Blue Diagonal-Hatched Triangles on Blueprint Mist Stock -->
  <g transform="translate(352 248) rotate(17)" filter="url(#softShadow)">
    <rect x="-66" y="-92" width="132" height="184" rx="18" fill="#E2ECF7" stroke="${INK}" stroke-width="5" />
    <rect x="-58" y="-84" width="116" height="168" rx="12" fill="none" stroke="#6489B8" stroke-width="1.8" />
    <g transform="translate(6 -64) scale(1.88)">
      <polygon points="${TRIANGLE_POINTS_24x30}" fill="url(#blueHatch)" stroke="${COLOR_BLUE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
    </g>
    <g transform="translate(6 6) scale(1.88)">
      <polygon points="${TRIANGLE_POINTS_24x30}" fill="url(#blueHatch)" stroke="${COLOR_BLUE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
    </g>
  </g>

  <!-- Card 3 (Center Hero): 3 Berry Pink Solid Bolts with golden selection border -->
  <g transform="translate(254 218) rotate(-1)" filter="url(#softShadow)">
    <rect x="-80" y="-110" width="160" height="220" rx="20" fill="${ACTION_YELLOW}" />
    <rect x="-74" y="-104" width="148" height="208" rx="16" fill="#FFFFFF" stroke="${INK}" stroke-width="4.5" />
    <g transform="translate(-61 -23) scale(1.52)">
      <polygon points="${BOLT_POINTS_24x30}" fill="${COLOR_PINK}" stroke="${COLOR_PINK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
    </g>
    <g transform="translate(-18 -23) scale(1.52)">
      <polygon points="${BOLT_POINTS_24x30}" fill="${COLOR_PINK}" stroke="${COLOR_PINK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
    </g>
    <g transform="translate(25 -23) scale(1.52)">
      <polygon points="${BOLT_POINTS_24x30}" fill="${COLOR_PINK}" stroke="${COLOR_PINK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
    </g>
  </g>

  <!-- Combo Damage Callout Badge -->
  <g transform="translate(342 122) rotate(8)" filter="url(#badgeShadow)">
    <rect x="-50" y="-21" width="100" height="42" rx="12" fill="${COLOR_ORANGE}" stroke="${INK}" stroke-width="3.5" />
    <text x="0" y="8" text-anchor="middle" font-size="23" font-weight="900" letter-spacing="0.4" fill="#FFFFFF">+142!</text>
  </g>

  <!-- Orange Tabby Hero Mascot in lower-left foreground (clean inside safe margins) -->
  ${buildOrangeTabbyMascot({ x: 58, y: 262, scale: 1.98 })}

  <!-- Right Side: Title, Tagline & Feature Chips (all inside safe margins x: 458..960, y: 88..412) -->
  <g transform="translate(458 98)">
    <!-- Eyebrow pill -->
    <g filter="url(#badgeShadow)">
      <rect x="0" y="0" width="296" height="36" rx="18" fill="${ACTION_YELLOW}" stroke="${INK}" stroke-width="2.8" />
      <text x="148" y="23.5" text-anchor="middle" font-size="14" font-weight="900" letter-spacing="1.6" fill="${INK}">PATTERN-MATCHING ROGUELIKE</text>
    </g>

    <!-- Main Wordmark (two-tone TRIO + EVO) -->
    <text x="3" y="129" font-size="86" font-weight="900" letter-spacing="4.5" fill="rgba(4, 14, 34, 0.55)">TRIOEVO</text>
    <text x="0" y="124" font-size="86" font-weight="900" letter-spacing="4.5" fill="#FFFFFF">TRIO<tspan fill="${ACTION_YELLOW}">EVO</tspan></text>

    <!-- Verified Triad Color Accent Bar -->
    <rect x="2" y="142" width="140" height="7" rx="3.5" fill="${COLOR_ORANGE}" />
    <rect x="152" y="142" width="140" height="7" rx="3.5" fill="${COLOR_BLUE}" />
    <rect x="302" y="142" width="140" height="7" rx="3.5" fill="${COLOR_PINK}" />

    <!-- Tagline -->
    <text x="2" y="190" font-size="23" font-weight="800" fill="#FFFFFF">
      Spot 3-card matches. Build wild combos.
    </text>
    <text x="2" y="220" font-size="17.5" font-weight="600" fill="rgba(220, 235, 255, 0.90)">
      Parry bosses, evolve 60 weapons &amp; play 14 critters.
    </text>

    <!-- Current Feature Pills (accurate to Dec 2026 NShapes; zero fake CTA buttons) -->
    <g transform="translate(0 250)">
      <rect x="0" y="0" width="148" height="42" rx="11" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.34)" stroke-width="1.6" />
      <text x="74" y="26.5" text-anchor="middle" font-size="13.5" font-weight="800" letter-spacing="0.9" fill="#FFFFFF">5-WORLD MAP</text>

      <rect x="160" y="0" width="174" height="42" rx="11" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.34)" stroke-width="1.6" />
      <text x="247" y="26.5" text-anchor="middle" font-size="13.5" font-weight="800" letter-spacing="0.9" fill="#FFFFFF">STARFALL SUMMIT</text>

      <rect x="346" y="0" width="152" height="42" rx="11" fill="rgba(255, 222, 0, 0.18)" stroke="rgba(255, 222, 0, 0.72)" stroke-width="1.6" />
      <text x="422" y="26.5" text-anchor="middle" font-size="13.5" font-weight="800" letter-spacing="0.9" fill="#FFE666">SOLO &amp; CO-OP</text>
    </g>
  </g>
</svg>
</body>
</html>`;
}

function stripAlphaToRgb(filePath) {
  // Guarantee true 8-bit RGB (color_type=2, zero alpha channel) for Apple ITMS-90717
  const py = `
from PIL import Image
import sys
p = sys.argv[1]
img = Image.open(p)
if img.mode != 'RGB':
    bg = Image.new('RGB', img.size, (16, 50, 96))
    if img.mode == 'RGBA':
        bg.paste(img, mask=img.split()[3])
    else:
        bg.paste(img)
    bg.save(p, 'PNG', optimize=True)
`;
  execFileSync('python3', ['-c', py, filePath], { stdio: 'inherit' });
}

async function renderHtmlToPng(browser, html, width, height, outPath, { transparent = false, opaqueRgb = false } = {}) {
  const fullPath = path.resolve(ROOT, outPath);
  ensureDir(fullPath);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: fullPath, omitBackground: transparent });
  await page.close();
  if (opaqueRgb) {
    stripAlphaToRgb(fullPath);
  }
  console.log(`✓ Generated ${outPath} (${width}x${height}${opaqueRgb ? ', RGB opaque' : ', RGBA'})`);
}

async function main() {
  const storeOnly = process.argv.includes('--store-only');
  const browser = await chromium.launch();
  try {
    await renderHtmlToPng(browser, buildAppIconHtml(1024), 1024, 1024, 'assets/icon.png', { opaqueRgb: true });
    await renderHtmlToPng(browser, buildAdaptiveForegroundHtml(), 1024, 1024, 'assets/adaptive-icon.png', { transparent: true });
    await renderHtmlToPng(browser, buildAdaptiveMonochromeHtml(), 1024, 1024, 'assets/adaptive-icon-monochrome.png', { transparent: true });
    await renderHtmlToPng(browser, buildSplashIconHtml(), 1024, 1024, 'assets/splash-icon.png', { transparent: true });
    if (!storeOnly) {
      await renderHtmlToPng(browser, buildAppIconHtml(512, { roundedMask: true }), 512, 512, 'assets/favicon.png', { transparent: true });
      await renderHtmlToPng(browser, buildAppIconHtml(512), 512, 512, 'public/icons/icon-512.png', { opaqueRgb: true });
      await renderHtmlToPng(browser, buildAppIconHtml(192), 192, 192, 'public/icons/icon-192.png', { opaqueRgb: true });
      await renderHtmlToPng(browser, buildAppIconHtml(180), 180, 180, 'public/icons/apple-touch-icon.png', { opaqueRgb: true });
    }
    await renderHtmlToPng(browser, buildAppIconHtml(512), 512, 512, 'store-assets/google-play/app-icon-512.png', { opaqueRgb: true });
    await renderHtmlToPng(browser, buildFeatureGraphicHtml(), 1024, 500, 'store-assets/google-play/feature-graphic.png', { opaqueRgb: true });
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
