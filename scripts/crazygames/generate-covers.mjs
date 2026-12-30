#!/usr/bin/env node
/**
 * Reproducibly renders the 3 mandatory CrazyGames Developer Portal cover images
 * with one unified high-craft TrioEvo papercraft visual identity:
 *   - store-assets/crazygames/cover-landscape-1920x1080.png (1920x1080, 16:9, RGB opaque)
 *   - store-assets/crazygames/cover-portrait-800x1200.png   (800x1200,  2:3, RGB opaque)
 *   - store-assets/crazygames/cover-square-800x800.png      (800x800,   1:1, RGB opaque)
 *
 * Strict CrazyGames Cover QA compliance:
 *   - Bold stylized TrioEvo title ONLY (zero other text, badges, taglines, or numbers)
 *   - Full-bleed edge-to-edge artwork (zero borders or frames)
 *   - Zero store icons, external logos, or raw gameplay screenshots
 *
 * Usage: node scripts/crazygames/generate-covers.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { buildStarburstPolygon, stripAlphaToRgb } from '../store/generate-brand-assets.mjs';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'store-assets', 'crazygames');

// Verified TrioEvo card palette & geometry (matching src/utils/cardVisuals.ts)
const COLOR_ORANGE = '#DF5A00';
const COLOR_BLUE = '#007ED9';
const COLOR_PURPLE = '#940E65';
const ACTION_YELLOW = '#FFDE00';
const INK = '#2C221C';
const PAPER_CREAM = '#FBF7EE';
const BOLT_POINTS_24x30 = '14.8,1.8 12.5,11.8 22.4,9.2 9.2,28.2 11.5,18.2 1.6,20.8';
const TRIANGLE_POINTS_24x30 = '12,2.2 22,26.8 2,26.8';

const dataUriCache = new Map();
function assetUri(relPath) {
  if (dataUriCache.has(relPath)) return dataUriCache.get(relPath);
  const abs = path.join(ROOT, relPath);
  const ext = path.extname(relPath).slice(1).toLowerCase();
  const mime = ext === 'webp' ? 'image/webp' : ext === 'png' ? 'image/png' : 'application/octet-stream';
  const uri = `data:${mime};base64,${fs.readFileSync(abs).toString('base64')}`;
  dataUriCache.set(relPath, uri);
  return uri;
}

/** Painted hero puppet definitions matching src/heroes/heroKits.generated.ts & src/heroes/faces.ts */
const HERO_SPECS = {
  orange_tabby: {
    dir: 'assets/heroes/orange_tabby',
    parts: {
      tail: { box: [1.88, 65.36, 23.31, 20.41], rimPad: 2.26 },
      torso: { box: [18.2, 35.61, 61.88, 55.32], rimPad: 2.26 },
      footL: { box: [28.73, 79.97, 14.39, 14.39], rimPad: 2.26 },
      footR: { box: [56.34, 79.86, 14.5, 14.39], rimPad: 2.26 },
      armL: { box: [26.26, 60.85, 9.88, 17.19], rimPad: 2.26, rot: 22, piv: [30.06, 62.63] },
      armR: { box: [61.92, 59.78, 9.67, 17.72], rimPad: 2.26, rot: -22, piv: [67.35, 61.66] },
      earL: { box: [22.18, 16.7, 17.29, 16.11], rimPad: 2.26 },
      earR: { box: [53.01, 14.44, 18.8, 16.76], rimPad: 2.26 },
      head: { box: [18.74, 20.89, 57.47, 38.89], rimPad: 2.26 },
      nose: { box: [41.51, 43.13, 4.51, 3.01] },
    },
    face: {
      eyes: [
        { x: 33.4, y: 41.6, rx: 5.6, ry: 5.1, r: 4.15 },
        { x: 54.9, y: 40.2, rx: 5.9, ry: 5.2, r: 4.25 },
      ],
      irisColor: '#8A4B2A',
      lid: 0.16,
      lidColor: '#E3A868',
      cheeks: [[32.6, 48.8], [57.6, 47.6]],
      cheekColor: '#F0827C',
      brows: { kind: 'dab', color: '#B27A48', at: [[34.3, 35.4, -12], [52.2, 34.3, 12]] },
      mouth: 'happy_open',
      mouthPos: { x: 44, y: 47.6, w: 5.2 },
      whiskers: true,
    },
  },
  axolotl: {
    dir: 'assets/heroes/axolotl',
    parts: {
      tail: { box: [62.52, 79.76, 30.72, 18.26], rimPad: 2.26 },
      torso: { box: [28.84, 47.64, 45.44, 44.47], rimPad: 2.26 },
      footL: { box: [32.17, 78.04, 12.89, 17.19], rimPad: 2.26 },
      footR: { box: [56.34, 78.47, 12.78, 16.87], rimPad: 2.26 },
      armL: { box: [29.12, 58.59, 13.11, 16.44], rimPad: 2.26, rot: 46, piv: [38.59, 60.44] },
      armR: { box: [61.39, 60.95, 13, 16.33], rimPad: 2.26, rot: -24, piv: [64.89, 62.74] },
      earL: { box: [9.07, 12.19, 26.1, 41.14], rimPad: 2.26 },
      earR: { box: [72.45, 16.48, 27.82, 42.43], rimPad: 2.26 },
      head: { box: [24.76, 19.28, 56.93, 40.28], rimPad: 2.26 },
    },
    face: {
      eyes: [
        { x: 39.1, y: 39.0, rx: 5.1, ry: 5.1, r: 4.1 },
        { x: 65.3, y: 40.5, rx: 5.3, ry: 5.3, r: 4.25 },
      ],
      irisColor: '#8A4B2A',
      lid: 0,
      lidColor: '#F6C3CB',
      cheeks: [[35.2, 45.8], [67.4, 47.8]],
      cheekColor: '#F0827C',
      mouth: 'wavy',
      mouthPos: { x: 51.8, y: 47.3, w: 8.2 },
    },
  },
  emperor_penguin: {
    dir: 'assets/heroes/emperor_penguin',
    parts: {
      torso: { box: [21.86, 44.31, 54.68, 48.77], rimPad: 2.26 },
      footL: { box: [30.34, 80.4, 13.64, 12.35], rimPad: 2.26 },
      footR: { box: [55.16, 81.26, 13.64, 12.14], rimPad: 2.26 },
      armL: { box: [17.56, 58.06, 11.28, 19.55], rimPad: 2.26, rot: 40, piv: [26.07, 60.42] },
      armR: { box: [68.8, 57.84, 11.92, 20.3], rimPad: 2.26, rot: -42, piv: [71.92, 60.32] },
      head: { box: [21.32, 18.74, 56.07, 43.08], rimPad: 2.26 },
      nose: { box: [40.12, 43.23, 15.9, 8.81] },
    },
    face: {
      eyes: [
        { x: 37.6, y: 40.0, rx: 5.6, ry: 5.8, r: 4.5 },
        { x: 59.5, y: 40.2, rx: 5.7, ry: 5.7, r: 4.55 },
      ],
      irisColor: '#8A4B2A',
      lid: 0,
      lidColor: '#F5EEDD',
      cheeks: [[33.4, 47.4], [64.0, 48.2]],
      cheekColor: '#F0827C',
      mouth: 'none',
      mouthPos: { x: 48.2, y: 48.8, w: 6 },
    },
  },
};

function starPath(cx, cy, r, inner = 0.45, tips = 5) {
  let d = '';
  for (let i = 0; i < tips * 2; i++) {
    const a = (Math.PI * i) / tips - Math.PI / 2;
    const k = i % 2 ? r * inner : r;
    d += `${i ? 'L' : 'M'} ${(cx + Math.cos(a) * k).toFixed(2)} ${(cy + Math.sin(a) * k).toFixed(2)} `;
  }
  return `${d}Z`;
}

function renderPaperFaceSvg(heroId, uid, sparkEyes = false) {
  const { face } = HERO_SPECS[heroId];
  const blushId = `${uid}-blush`;
  const cheeksSvg = face.cheeks
    .map(
      ([cx, cy]) => `
    <g>
      <ellipse cx="${cx}" cy="${cy}" rx="5.2" ry="3.6" fill="url(#${blushId})" />
      ${[-2.1, -0.7, 0.7, 2.1]
        .map(
          (dx) =>
            `<line x1="${(cx + dx + 0.55).toFixed(2)}" y1="${(cy - 0.95).toFixed(2)}" x2="${(cx + dx - 0.5).toFixed(2)}" y2="${(cy + 0.95).toFixed(2)}" stroke="#D65A52" stroke-width="0.44" stroke-linecap="round" opacity="0.65" />`,
        )
        .join('')}
    </g>`,
    )
    .join('');

  const eyesSvg = face.eyes
    .map((e, i) => {
      const gid = `${uid}-iris-${i}`;
      const spark = sparkEyes
        ? `<path d="${starPath(e.x, e.y - e.r * 0.02, e.r * 0.62)}" fill="#FFE27A" stroke="#FFF7DC" stroke-width="0.42" stroke-linejoin="round" />`
        : `<ellipse cx="${(e.x - e.r * 0.3).toFixed(2)}" cy="${(e.y - e.r * 0.38).toFixed(2)}" rx="${(e.r * 0.3).toFixed(2)}" ry="${(e.r * 0.35).toFixed(2)}" fill="#FFFFFF" transform="rotate(28 ${(e.x - e.r * 0.3).toFixed(2)} ${(e.y - e.r * 0.38).toFixed(2)})" />
           <circle cx="${(e.x + e.r * 0.42).toFixed(2)}" cy="${(e.y + e.r * 0.4).toFixed(2)}" r="${(e.r * 0.15).toFixed(2)}" fill="#FFFFFF" opacity="0.82" />`;
      const lidSvg =
        face.lid > 0.04
          ? `<path d="M ${(e.x - e.rx - 0.5).toFixed(2)} ${(e.y - e.ry + 2 * e.ry * face.lid).toFixed(2)} Q ${e.x} ${(e.y - e.ry + 2 * e.ry * face.lid - 0.9).toFixed(2)} ${(e.x + e.rx + 0.5).toFixed(2)} ${(e.y - e.ry + 2 * e.ry * face.lid).toFixed(2)} A ${(e.rx + 0.6).toFixed(2)} ${(e.ry + 0.6).toFixed(2)} 0 0 0 ${(e.x - e.rx - 0.5).toFixed(2)} ${(e.y - e.ry + 2 * e.ry * face.lid).toFixed(2)} Z" fill="${face.lidColor}" />
             <path d="M ${(e.x - e.rx - 0.6).toFixed(2)} ${(e.y - e.ry + 2 * e.ry * face.lid).toFixed(2)} Q ${e.x} ${(e.y - e.ry + 2 * e.ry * face.lid - 0.9).toFixed(2)} ${(e.x + e.rx + 0.6).toFixed(2)} ${(e.y - e.ry + 2 * e.ry * face.lid).toFixed(2)}" fill="none" stroke="${INK}" stroke-width="1.45" stroke-linecap="round" />`
          : '';
      return `
      <g>
        <defs>
          <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.28" stop-color="#24140D" />
            <stop offset="0.74" stop-color="${face.irisColor}" />
            <stop offset="1" stop-color="${face.irisColor}" />
          </linearGradient>
        </defs>
        <ellipse cx="${e.x}" cy="${e.y}" rx="${e.rx}" ry="${e.ry}" fill="#FFFDF7" />
        <path d="M ${(e.x - e.rx).toFixed(2)} ${e.y} A ${e.rx} ${e.ry} 0 0 1 ${(e.x + e.rx).toFixed(2)} ${e.y} Q ${e.x} ${(e.y - e.ry * 0.95).toFixed(2)} ${(e.x - e.rx).toFixed(2)} ${e.y} Z" fill="#CFC6DA" opacity="0.7" />
        <circle cx="${e.x}" cy="${e.y}" r="${e.r}" fill="url(#${gid})" stroke="#1C100B" stroke-width="0.55" />
        <ellipse cx="${e.x}" cy="${(e.y - e.r * 0.1).toFixed(2)}" rx="${(e.r * 0.54).toFixed(2)}" ry="${(e.r * 0.58).toFixed(2)}" fill="#1C100B" />
        ${spark}
        <ellipse cx="${e.x}" cy="${e.y}" rx="${(e.rx + 0.15).toFixed(2)}" ry="${(e.ry + 0.15).toFixed(2)}" fill="none" stroke="${INK}" stroke-width="0.9" />
        ${lidSvg}
      </g>`;
    })
    .join('');

  const browsSvg = face.brows
    ? face.brows.at
        .map(
          ([bx, by, rot]) =>
            `<ellipse cx="${bx}" cy="${by}" rx="2.1" ry="1.05" fill="${face.brows.color}" transform="rotate(${rot} ${bx} ${by})" />`,
        )
        .join('')
    : '';

  const { x, y, w } = face.mouthPos;
  let mouthSvg = '';
  if (face.mouth === 'happy_open') {
    const cave = `M ${(x - w).toFixed(2)} ${(y + 0.4).toFixed(2)} Q ${(x - w * 0.5).toFixed(2)} ${(y + 1.6).toFixed(2)} ${x} ${(y + 0.5).toFixed(2)} Q ${(x + w * 0.5).toFixed(2)} ${(y + 1.6).toFixed(2)} ${(x + w).toFixed(2)} ${(y + 0.4).toFixed(2)} C ${(x + w * 0.85).toFixed(2)} ${(y + 6.9).toFixed(2)} ${(x - w * 0.85).toFixed(2)} ${(y + 6.9).toFixed(2)} ${(x - w).toFixed(2)} ${(y + 0.4).toFixed(2)} Z`;
    mouthSvg = `
      <g>
        <path d="${cave}" fill="#642622" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round" />
        <ellipse cx="${x}" cy="${(y + 4.8).toFixed(2)}" rx="${(w * 0.55).toFixed(2)}" ry="1.95" fill="#EE8A80" />
        <path d="M ${(x - w - 0.8).toFixed(2)} ${(y - 0.4).toFixed(2)} Q ${(x - w * 0.5).toFixed(2)} ${(y + 2.0).toFixed(2)} ${x} ${(y + 0.4).toFixed(2)} Q ${(x + w * 0.5).toFixed(2)} ${(y + 2.0).toFixed(2)} ${(x + w + 0.8).toFixed(2)} ${(y - 0.4).toFixed(2)}" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" />
      </g>`;
  } else if (face.mouth === 'wavy') {
    mouthSvg = `<path d="M ${(x - w).toFixed(2)} ${(y - 0.8).toFixed(2)} C ${(x - w * 0.62).toFixed(2)} ${(y + 1.8).toFixed(2)} ${(x - w * 0.3).toFixed(2)} ${(y + 0.9).toFixed(2)} ${x} ${(y + 0.9).toFixed(2)} C ${(x + w * 0.3).toFixed(2)} ${(y + 0.9).toFixed(2)} ${(x + w * 0.62).toFixed(2)} ${(y + 1.9).toFixed(2)} ${(x + w).toFixed(2)} ${y}" fill="none" stroke="${INK}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" />`;
  }

  const whiskersSvg = face.whiskers
    ? `<path d="M 68.4 43.9 L 75.8 43.4 M 68.4 46.3 L 77.2 47.4 M 26 45.2 L 18.0 44.2 M 26.4 48 L 19.0 49.4" fill="none" stroke="${INK}" stroke-width="0.78" stroke-linecap="round" />`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;">
    <defs>
      <radialGradient id="${blushId}" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="${face.cheekColor}" stop-opacity="0.68" />
        <stop offset="0.62" stop-color="${face.cheekColor}" stop-opacity="0.48" />
        <stop offset="1" stop-color="${face.cheekColor}" stop-opacity="0" />
      </radialGradient>
    </defs>
    ${cheeksSvg}
    ${eyesSvg}
    ${browsSvg}
    ${mouthSvg}
    ${whiskersSvg}
  </svg>`;
}

/** Assembles a real painted TrioEvo paper puppet with die-cut cardstock rim and expressive face. */
function renderPaperHeroHtml(heroId, { left, top, size, rot = 0, flipX = false, sparkEyes = false, uid = heroId }) {
  const spec = HERO_SPECS[heroId];
  const order = ['tail', 'torso', 'footL', 'footR', 'armL', 'armR', 'earL', 'earR', 'head'];

  const renderLayer = (mode) =>
    order
      .filter((k) => spec.parts[k])
      .map((k) => {
        const p = spec.parts[k];
        const pad = mode === 'rim' ? p.rimPad ?? 0 : 0;
        const [x, y, w, h] = p.box;
        const file = mode === 'rim' ? `${spec.dir}/${k}-rim.webp` : `${spec.dir}/${k}.webp`;
        const src = assetUri(file);
        const tf = p.rot
          ? `transform-origin:${(((p.piv[0] - (x - pad)) / (w + pad * 2)) * 100).toFixed(2)}% ${(((p.piv[1] - (y - pad)) / (h + pad * 2)) * 100).toFixed(2)}%;transform:rotate(${p.rot}deg);`
          : '';
        return `<img src="${src}" alt="" style="position:absolute;left:${(x - pad).toFixed(2)}%;top:${(y - pad).toFixed(2)}%;width:${(w + pad * 2).toFixed(2)}%;height:${(h + pad * 2).toFixed(2)}%;object-fit:fill;${tf}" />`;
      })
      .join('');

  const noseHtml = spec.parts.nose
    ? (() => {
        const [x, y, w, h] = spec.parts.nose.box;
        return `<img src="${assetUri(`${spec.dir}/nose.webp`)}" alt="" style="position:absolute;left:${x}%;top:${y}%;width:${w}%;height:${h}%;object-fit:fill;" />`;
      })()
    : '';

  const flip = flipX ? 'scaleX(-1) ' : '';
  return `
  <div style="position:absolute;left:${left}px;top:${top}px;width:${size}px;height:${size}px;transform:${flip}rotate(${rot}deg);filter:drop-shadow(0 ${Math.round(size * 0.035)}px ${Math.round(size * 0.045)}px rgba(10,14,34,0.48));">
    <div style="position:absolute;inset:0;transform:translate(${(size * 0.008).toFixed(1)}px,${(size * 0.012).toFixed(1)}px);filter:brightness(0.74) sepia(0.45) saturate(0.8);">${renderLayer('rim')}</div>
    <div style="position:absolute;inset:0;">${renderLayer('rim')}</div>
    <div style="position:absolute;inset:0;">${renderLayer('paint')}</div>
    <div style="position:absolute;inset:0;">${renderPaperFaceSvg(heroId, uid, sparkEyes)}</div>
    <div style="position:absolute;inset:0;">${noseHtml}</div>
  </div>`;
}

/** Crisp 3-card TrioEvo matching Set fan (1 Orange Open Circle, 2 Blue Striped Triangles, 3 Purple Solid Bolts). */
function renderCardTriadSvg({ cx, cy, scale = 1, uid = 'triad' }) {
  const burstOuter = buildStarburstPolygon(cx, cy, 245 * scale, 152 * scale, 18);
  const burstInner = buildStarburstPolygon(cx, cy, 190 * scale, 122 * scale, 18);
  const hatchId = `${uid}-blueHatch`;
  const glowId = `${uid}-comboGlow`;
  const shadowId = `${uid}-cardShadow`;

  const triAt = (y) =>
    `<g transform="translate(-8 ${y}) scale(2.08)"><polygon points="${TRIANGLE_POINTS_24x30}" fill="url(#${hatchId})" stroke="${COLOR_BLUE}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" /></g>`;
  const boltAt = (x) =>
    `<g transform="translate(${x} -32) scale(2.08)"><polygon points="${BOLT_POINTS_24x30}" fill="${COLOR_PURPLE}" stroke="${COLOR_PURPLE}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" /></g>`;

  return `
  <defs>
    <radialGradient id="${glowId}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FFF5A5" stop-opacity="0.96" />
      <stop offset="44%" stop-color="#FFDE00" stop-opacity="0.62" />
      <stop offset="72%" stop-color="#FF8A2B" stop-opacity="0.24" />
      <stop offset="100%" stop-color="#FF8A2B" stop-opacity="0" />
    </radialGradient>
    <pattern id="${hatchId}" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)">
      <rect x="0" y="0" width="5" height="2.4" fill="${COLOR_BLUE}" />
    </pattern>
    <filter id="${shadowId}" x="-22%" y="-22%" width="148%" height="152%">
      <feDropShadow dx="0" dy="${Math.round(14 * scale)}" stdDeviation="${Math.round(12 * scale)}" flood-color="#0B1028" flood-opacity="0.46" />
    </filter>
  </defs>

  <!-- Radiant golden combo glow & papercraft starburst -->
  <circle cx="${cx}" cy="${cy}" r="${Math.round(290 * scale)}" fill="url(#${glowId})" />
  <polygon points="${burstOuter}" fill="#FF9C38" fill-opacity="0.34" stroke="#FFE066" stroke-width="${(3 * scale).toFixed(1)}" stroke-opacity="0.7" />
  <polygon points="${burstInner}" fill="${ACTION_YELLOW}" fill-opacity="0.76" stroke="${PAPER_CREAM}" stroke-width="${(3.5 * scale).toFixed(1)}" stroke-linejoin="round" />

  <!-- Energy lightning arcs linking the 3-card triad -->
  <g fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.92">
    <path d="M ${(cx - 172 * scale).toFixed(1)} ${(cy - 45 * scale).toFixed(1)} Q ${(cx - 95 * scale).toFixed(1)} ${(cy - 135 * scale).toFixed(1)} ${(cx - 12 * scale).toFixed(1)} ${(cy - 115 * scale).toFixed(1)}" stroke="${COLOR_ORANGE}" stroke-width="${(6 * scale).toFixed(1)}" />
    <path d="M ${(cx + 12 * scale).toFixed(1)} ${(cy - 115 * scale).toFixed(1)} Q ${(cx + 95 * scale).toFixed(1)} ${(cy - 132 * scale).toFixed(1)} ${(cx + 170 * scale).toFixed(1)} ${(cy - 40 * scale).toFixed(1)}" stroke="${COLOR_BLUE}" stroke-width="${(6 * scale).toFixed(1)}" />
    <path d="M ${(cx - 140 * scale).toFixed(1)} ${(cy + 108 * scale).toFixed(1)} Q ${cx} ${(cy + 162 * scale).toFixed(1)} ${(cx + 142 * scale).toFixed(1)} ${(cy + 106 * scale).toFixed(1)}" stroke="${COLOR_PURPLE}" stroke-width="${(6 * scale).toFixed(1)}" />
  </g>

  <!-- Card 1 (Left): 1 Orange Open Circle -->
  <g transform="translate(${(cx - 148 * scale).toFixed(1)} ${(cy + 28 * scale).toFixed(1)}) rotate(-18) scale(${scale})" filter="url(#${shadowId})">
    <rect x="-80" y="-110" width="160" height="220" rx="22" fill="${PAPER_CREAM}" stroke="${INK}" stroke-width="6" />
    <rect x="-70" y="-100" width="140" height="200" rx="14" fill="none" stroke="rgba(223,90,0,0.28)" stroke-width="2.5" />
    <circle cx="-12" cy="0" r="38" fill="none" stroke="${COLOR_ORANGE}" stroke-width="11.5" />
  </g>

  <!-- Card 3 (Right): 2 Blue Striped Triangles -->
  <g transform="translate(${(cx + 148 * scale).toFixed(1)} ${(cy + 30 * scale).toFixed(1)}) rotate(18) scale(${scale})" filter="url(#${shadowId})">
    <rect x="-80" y="-110" width="160" height="220" rx="22" fill="#EAF2FB" stroke="${INK}" stroke-width="6" />
    <rect x="-70" y="-100" width="140" height="200" rx="14" fill="none" stroke="rgba(0,126,217,0.32)" stroke-width="2.5" />
    ${triAt(-74)}${triAt(12)}
  </g>

  <!-- Card 2 (Center Hero Card): 3 Purple Solid Bolts with golden highlight frame -->
  <g transform="translate(${cx} ${(cy - 20 * scale).toFixed(1)}) rotate(-1.5) scale(${scale})" filter="url(#${shadowId})">
    <rect x="-94" y="-128" width="188" height="256" rx="26" fill="${ACTION_YELLOW}" />
    <rect x="-86" y="-120" width="172" height="240" rx="20" fill="#FFFFFF" stroke="${INK}" stroke-width="6" />
    <rect x="-76" y="-110" width="152" height="220" rx="13" fill="none" stroke="rgba(148,14,101,0.22)" stroke-width="2.2" />
    ${boltAt(-77)}${boltAt(-25)}${boltAt(27)}
  </g>

  <!-- Four-point papercraft sparkles around the triad -->
  <g fill="${ACTION_YELLOW}" stroke="${INK}" stroke-width="${(2.4 * scale).toFixed(1)}" stroke-linejoin="round">
    <path d="${starPath(cx - 228 * scale, cy - 110 * scale, 22 * scale, 0.36, 4)}" />
    <path d="${starPath(cx + 225 * scale, cy - 118 * scale, 19 * scale, 0.36, 4)}" />
    <path d="${starPath(cx + 205 * scale, cy + 135 * scale, 15 * scale, 0.36, 4)}" />
    <path d="${starPath(cx - 200 * scale, cy + 145 * scale, 14 * scale, 0.36, 4)}" />
  </g>`;
}

/** Layered full-bleed papercraft Summit Peak twilight backdrop (vector sharp at any size + subtle paper grain). */
function renderBackdropSvg(
  width,
  height,
  { horizonY, peakCx, peakY, uid, planet1 = [0.11, 0.16], planet2 = [0.89, 0.15], ridgeY = 0.87, showStrings = true },
) {
  const stars = [
    [0.07, 0.11, 14], [0.16, 0.06, 9], [0.24, 0.18, 12], [0.35, 0.07, 8],
    [0.64, 0.06, 10], [0.76, 0.13, 14], [0.88, 0.08, 11], [0.93, 0.22, 13],
    [0.11, 0.32, 8], [0.84, 0.33, 9], [0.47, 0.05, 7], [0.56, 0.19, 8],
  ];
  const starMarks = stars
    .map(([fx, fy, r]) => {
      const sx = (fx * width).toFixed(1);
      const sy = (fy * height).toFixed(1);
      const sr = (r * (Math.min(width, height) / 1000)).toFixed(1);
      return `<path d="${starPath(Number(sx), Number(sy), Number(sr), 0.38, 4)}" fill="#FFF3BD" opacity="0.88" />`;
    })
    .join('');

  const dotStars = [
    [0.04, 0.21], [0.12, 0.14], [0.29, 0.12], [0.41, 0.22], [0.52, 0.11],
    [0.69, 0.21], [0.79, 0.06], [0.91, 0.15], [0.95, 0.34], [0.06, 0.37],
  ]
    .map(([fx, fy]) => `<circle cx="${(fx * width).toFixed(1)}" cy="${(fy * height).toFixed(1)}" r="${(2.6 * (Math.min(width, height) / 1000)).toFixed(1)}" fill="#FFF9DC" opacity="0.72" />`)
    .join('');

  // Hanging papercraft ringed planets echoing stage-peaks.webp
  const pScale = Math.min(width, height) / 1080;
  const p1x = Math.round(width * planet1[0]);
  const p1y = Math.round(height * planet1[1]);
  const p2x = Math.round(width * planet2[0]);
  const p2y = Math.round(height * planet2[1]);

  const farPeakPath = `M 0 ${height} L 0 ${Math.round(horizonY + height * 0.03)} L ${Math.round(width * 0.18)} ${Math.round(horizonY - height * 0.09)} L ${Math.round(width * 0.36)} ${Math.round(horizonY + height * 0.01)} L ${peakCx} ${peakY} L ${Math.round(width * 0.72)} ${Math.round(horizonY - height * 0.02)} L ${Math.round(width * 0.89)} ${Math.round(horizonY - height * 0.12)} L ${width} ${Math.round(horizonY - height * 0.03)} L ${width} ${height} Z`;
  const peakShadePath = `M ${peakCx} ${peakY} L ${Math.round(width * 0.72)} ${Math.round(horizonY - height * 0.02)} L ${Math.round(width * 0.64)} ${height} L ${peakCx} ${height} Z`;
  const snowCapLeft = Math.round(peakCx - width * 0.068);
  const snowCapRight = Math.round(peakCx + width * 0.072);
  const snowCapY = Math.round(peakY + height * 0.115);
  const snowPath = `M ${peakCx} ${peakY} L ${snowCapRight} ${snowCapY} L ${Math.round(peakCx + width * 0.03)} ${Math.round(snowCapY - height * 0.022)} L ${Math.round(peakCx)} ${Math.round(snowCapY + height * 0.016)} L ${Math.round(peakCx - width * 0.028)} ${Math.round(snowCapY - height * 0.02)} L ${snowCapLeft} ${snowCapY} Z`;

  const midHill1 = `M 0 ${height} L 0 ${Math.round(horizonY + height * 0.13)} Q ${Math.round(width * 0.24)} ${Math.round(horizonY + height * 0.02)} ${Math.round(width * 0.54)} ${Math.round(horizonY + height * 0.17)} T ${width} ${Math.round(horizonY + height * 0.11)} L ${width} ${height} Z`;
  const midHill2 = `M 0 ${height} L 0 ${Math.round(horizonY + height * 0.23)} Q ${Math.round(width * 0.35)} ${Math.round(horizonY + height * 0.13)} ${Math.round(width * 0.68)} ${Math.round(horizonY + height * 0.21)} Q ${Math.round(width * 0.86)} ${Math.round(horizonY + height * 0.25)} ${width} ${Math.round(horizonY + height * 0.18)} L ${width} ${height} Z`;
  const foreRidge = `M 0 ${height} L 0 ${Math.round(height * ridgeY)} Q ${Math.round(width * 0.28)} ${Math.round(height * (ridgeY - 0.055))} ${Math.round(width * 0.52)} ${Math.round(height * (ridgeY - 0.005))} Q ${Math.round(width * 0.78)} ${Math.round(height * (ridgeY + 0.035))} ${width} ${Math.round(height * (ridgeY - 0.025))} L ${width} ${height} Z`;
  const foreStitch = `M 0 ${Math.round(height * (ridgeY + 0.02))} Q ${Math.round(width * 0.28)} ${Math.round(height * (ridgeY - 0.035))} ${Math.round(width * 0.52)} ${Math.round(height * (ridgeY + 0.015))} Q ${Math.round(width * 0.78)} ${Math.round(height * (ridgeY + 0.055))} ${width} ${Math.round(height * (ridgeY - 0.005))}`;

  return `
  <defs>
    <linearGradient id="${uid}-sky" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#172047" />
      <stop offset="42%" stop-color="#283B7A" />
      <stop offset="76%" stop-color="#4A5596" />
      <stop offset="100%" stop-color="#7B679E" />
    </linearGradient>
    <radialGradient id="${uid}-dawn" cx="${Math.round((peakCx / width) * 100)}%" cy="${Math.round(((peakY + height * 0.14) / height) * 100)}%" r="54%">
      <stop offset="0%" stop-color="#FFE082" stop-opacity="0.62" />
      <stop offset="46%" stop-color="#FF9B54" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#FF9B54" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="${uid}-mtnFar" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#53609B" />
      <stop offset="100%" stop-color="#313B6B" />
    </linearGradient>
    <linearGradient id="${uid}-hill1" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#467E73" />
      <stop offset="100%" stop-color="#2A544F" />
    </linearGradient>
    <linearGradient id="${uid}-hill2" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#69A76C" />
      <stop offset="100%" stop-color="#3A6E46" />
    </linearGradient>
    <linearGradient id="${uid}-ridge" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#E7C995" />
      <stop offset="100%" stop-color="#C69D63" />
    </linearGradient>
    <filter id="${uid}-cutout" x="-6%" y="-10%" width="112%" height="125%">
      <feDropShadow dx="0" dy="${Math.round(-5 * pScale)}" stdDeviation="${Math.round(8 * pScale)}" flood-color="#0D1330" flood-opacity="0.34" />
    </filter>
    <filter id="${uid}-planetShadow" x="-25%" y="-25%" width="150%" height="150%">
      <feDropShadow dx="0" dy="${Math.round(10 * pScale)}" stdDeviation="${Math.round(8 * pScale)}" flood-color="#0B1028" flood-opacity="0.38" />
    </filter>
  </defs>

  <rect width="${width}" height="${height}" fill="url(#${uid}-sky)" />
  <rect width="${width}" height="${height}" fill="url(#${uid}-dawn)" />
  ${dotStars}
  ${starMarks}

  <!-- Subtle hanging papercraft ringed planets echoing stage-peaks.webp -->
  <g filter="url(#${uid}-planetShadow)" opacity="0.92">
    ${showStrings ? `<line x1="${p1x}" y1="0" x2="${p1x}" y2="${p1y}" stroke="rgba(255,245,214,0.3)" stroke-width="${(2.2 * pScale).toFixed(1)}" />` : ''}
    <ellipse cx="${p1x}" cy="${p1y}" rx="${(76 * pScale).toFixed(1)}" ry="${(20 * pScale).toFixed(1)}" fill="none" stroke="#9EE6D8" stroke-width="${(10 * pScale).toFixed(1)}" transform="rotate(-16 ${p1x} ${p1y})" />
    <circle cx="${p1x}" cy="${p1y}" r="${(40 * pScale).toFixed(1)}" fill="#7CD4C4" stroke="#EBFBF7" stroke-width="${(3 * pScale).toFixed(1)}" />
    <path d="M ${(p1x - 36 * pScale).toFixed(1)} ${(p1y - 8 * pScale).toFixed(1)} Q ${p1x} ${(p1y - 22 * pScale).toFixed(1)} ${(p1x + 36 * pScale).toFixed(1)} ${(p1y - 10 * pScale).toFixed(1)}" fill="none" stroke="#53AD9E" stroke-width="${(7 * pScale).toFixed(1)}" stroke-linecap="round" />
  </g>
  <g filter="url(#${uid}-planetShadow)" opacity="0.88">
    ${showStrings ? `<line x1="${p2x}" y1="0" x2="${p2x}" y2="${p2y}" stroke="rgba(255,245,214,0.28)" stroke-width="${(2.2 * pScale).toFixed(1)}" />` : ''}
    <ellipse cx="${p2x}" cy="${p2y}" rx="${(68 * pScale).toFixed(1)}" ry="${(18 * pScale).toFixed(1)}" fill="none" stroke="#F7C98A" stroke-width="${(9 * pScale).toFixed(1)}" transform="rotate(14 ${p2x} ${p2y})" />
    <circle cx="${p2x}" cy="${p2y}" r="${(35 * pScale).toFixed(1)}" fill="#D998C8" stroke="#FCEAF7" stroke-width="${(3 * pScale).toFixed(1)}" />
  </g>

  <!-- Layered die-cut papercraft Summit Peak & alpine meadow hills -->
  <g filter="url(#${uid}-cutout)">
    <path d="${farPeakPath}" fill="url(#${uid}-mtnFar)" stroke="rgba(255,248,232,0.34)" stroke-width="${(3 * pScale).toFixed(1)}" />
    <path d="${peakShadePath}" fill="rgba(18,22,52,0.22)" />
    <path d="${snowPath}" fill="#F6F2E9" opacity="0.95" />
  </g>
  <path d="${midHill1}" fill="url(#${uid}-hill1)" stroke="rgba(255,248,232,0.34)" stroke-width="${(3.2 * pScale).toFixed(1)}" stroke-dasharray="${(12 * pScale).toFixed(1)} ${(9 * pScale).toFixed(1)}" filter="url(#${uid}-cutout)" />
  <path d="${midHill2}" fill="url(#${uid}-hill2)" stroke="rgba(255,248,232,0.42)" stroke-width="${(3.5 * pScale).toFixed(1)}" filter="url(#${uid}-cutout)" />
  <path d="${foreRidge}" fill="url(#${uid}-ridge)" stroke="#FFF7E4" stroke-width="${(4.5 * pScale).toFixed(1)}" filter="url(#${uid}-cutout)" />
  <path d="${foreStitch}" fill="none" stroke="rgba(148,104,54,0.34)" stroke-width="${(2.6 * pScale).toFixed(1)}" stroke-dasharray="${(14 * pScale).toFixed(1)} ${(10 * pScale).toFixed(1)}" />`;
}

function renderPaperShell(width, height, innerHtml) {
  const grainUri = assetUri('assets/textures/paper-cream-grain.webp');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background: #172047;
  }
  .canvas {
    position: relative;
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
  }
  .paper-grain {
    position: absolute;
    inset: 0;
    background-image: url("${grainUri}");
    background-size: 256px 256px;
    opacity: 0.14;
    mix-blend-mode: soft-light;
    pointer-events: none;
  }
  .vignette {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 56%, rgba(8,12,30,0.28) 100%);
    pointer-events: none;
  }
</style>
</head>
<body>
  <div class="canvas">
    ${innerHtml}
    <div class="paper-grain"></div>
    <div class="vignette"></div>
  </div>
</body>
</html>`;
}

function buildLandscapeHtml() {
  const W = 1920;
  const H = 1080;
  const logoUri = assetUri('assets/papercraft/home-title-logo.webp');
  const bossUri = assetUri('assets/enemies/aliens/nebula-tri-hydra/idle.webp');
  const prismUri = assetUri('assets/papercraft/weapons-hd/catalyst-prism.webp');
  const bombUri = assetUri('assets/papercraft/weapons-hd/blast-powder.webp');

  return renderPaperShell(
    W,
    H,
    `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;">
      ${renderBackdropSvg(W, H, { horizonY: 590, peakCx: 960, peakY: 220, uid: 'land', planet1: [0.1, 0.17], planet2: [0.9, 0.16], ridgeY: 0.89 })}
      ${renderCardTriadSvg({ cx: 952, cy: 635, scale: 1.26, uid: 'land-triad' })}
    </svg>

    <!-- Nebula Tri-Hydra cosmic boss soaring right -->
    <img src="${bossUri}" alt="" style="position:absolute;right:52px;top:255px;width:665px;height:665px;object-fit:contain;transform:rotate(3deg);filter:drop-shadow(0 24px 28px rgba(8,10,32,0.58));" />

    <!-- Real papercraft weapon stickers orbiting the combo -->
    <img src="${prismUri}" alt="" style="position:absolute;left:575px;top:375px;width:158px;height:158px;object-fit:contain;transform:rotate(-16deg);filter:drop-shadow(0 12px 14px rgba(10,14,34,0.45));" />
    <img src="${bombUri}" alt="" style="position:absolute;left:1162px;top:755px;width:166px;height:166px;object-fit:contain;transform:rotate(14deg);filter:drop-shadow(0 12px 14px rgba(10,14,34,0.45));" />

    <!-- Painted paper hero crew on left foreground ridge -->
    ${renderPaperHeroHtml('axolotl', { left: 32, top: 455, size: 390, rot: -6, sparkEyes: false, uid: 'land-axo' })}
    ${renderPaperHeroHtml('orange_tabby', { left: 215, top: 445, size: 520, rot: 3, sparkEyes: true, uid: 'land-tabby' })}

    <!-- Official papercraft TRIOEVO cutout title ONLY (top-center safe zone, zero other text) -->
    <img src="${logoUri}" alt="TrioEvo" style="position:absolute;left:50%;top:38px;transform:translateX(-50%);width:960px;height:auto;filter:drop-shadow(0 16px 24px rgba(8,12,32,0.56)) drop-shadow(0 4px 0 rgba(20,16,12,0.34));" />
    `,
  );
}

function buildPortraitHtml() {
  const W = 800;
  const H = 1200;
  const logoUri = assetUri('assets/papercraft/home-title-logo.webp');
  const bossUri = assetUri('assets/enemies/aliens/nebula-tri-hydra/idle.webp');
  const prismUri = assetUri('assets/papercraft/weapons-hd/catalyst-prism.webp');
  const bombUri = assetUri('assets/papercraft/weapons-hd/blast-powder.webp');

  return renderPaperShell(
    W,
    H,
    `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;">
      ${renderBackdropSvg(W, H, { horizonY: 720, peakCx: 400, peakY: 345, uid: 'port', planet1: [0.11, 0.29], planet2: [0.89, 0.28], ridgeY: 0.87, showStrings: false })}
    </svg>

    <!-- Nebula Tri-Hydra cosmic boss towering cleanly below title -->
    <img src="${bossUri}" alt="" style="position:absolute;left:50%;top:234px;transform:translateX(-50%);width:468px;height:468px;object-fit:contain;filter:drop-shadow(0 18px 24px rgba(8,10,32,0.55));" />

    <!-- Crisp 3-card matching Set fan bursting in front of the boss -->
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;pointer-events:none;">
      ${renderCardTriadSvg({ cx: 400, cy: 748, scale: 0.94, uid: 'port-triad' })}
    </svg>

    <!-- Weapon stickers framing the card burst -->
    <img src="${prismUri}" alt="" style="position:absolute;left:34px;top:604px;width:128px;height:128px;object-fit:contain;transform:rotate(-18deg);filter:drop-shadow(0 10px 12px rgba(10,14,34,0.45));" />
    <img src="${bombUri}" alt="" style="position:absolute;right:32px;top:610px;width:132px;height:132px;object-fit:contain;transform:rotate(16deg);filter:drop-shadow(0 10px 12px rgba(10,14,34,0.45));" />

    <!-- Hero duo planted on the bottom ridge -->
    ${renderPaperHeroHtml('orange_tabby', { left: 40, top: 822, size: 378, rot: -4, sparkEyes: true, uid: 'port-tabby' })}
    ${renderPaperHeroHtml('axolotl', { left: 412, top: 856, size: 336, rot: 5, sparkEyes: false, uid: 'port-axo' })}

    <!-- Official papercraft TRIOEVO cutout title ONLY -->
    <img src="${logoUri}" alt="TrioEvo" style="position:absolute;left:50%;top:42px;transform:translateX(-50%);width:684px;height:auto;filter:drop-shadow(0 14px 20px rgba(8,12,32,0.56)) drop-shadow(0 3px 0 rgba(20,16,12,0.34));" />
    `,
  );
}

function buildSquareHtml() {
  const W = 800;
  const H = 800;
  const logoUri = assetUri('assets/papercraft/home-title-logo.webp');
  const bossUri = assetUri('assets/enemies/aliens/nebula-tri-hydra/idle.webp');
  const prismUri = assetUri('assets/papercraft/weapons-hd/catalyst-prism.webp');
  const bombUri = assetUri('assets/papercraft/weapons-hd/blast-powder.webp');

  return renderPaperShell(
    W,
    H,
    `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;">
      ${renderBackdropSvg(W, H, { horizonY: 495, peakCx: 400, peakY: 225, uid: 'sq', planet1: [0.1, 0.31], planet2: [0.9, 0.3], ridgeY: 0.86, showStrings: false })}
    </svg>

    <!-- Nebula Tri-Hydra cosmic boss positioned cleanly below title with zero overlap -->
    <img src="${bossUri}" alt="" style="position:absolute;left:50%;top:186px;transform:translateX(-50%);width:392px;height:392px;object-fit:contain;filter:drop-shadow(0 16px 22px rgba(8,10,32,0.54));" />

    <!-- Crisp 3-card matching Set fan centered in focal zone -->
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;pointer-events:none;">
      ${renderCardTriadSvg({ cx: 400, cy: 520, scale: 0.78, uid: 'sq-triad' })}
    </svg>

    <!-- Weapon sticker accents -->
    <img src="${prismUri}" alt="" style="position:absolute;left:36px;top:372px;width:108px;height:108px;object-fit:contain;transform:rotate(-16deg);filter:drop-shadow(0 9px 10px rgba(10,14,34,0.45));" />
    <img src="${bombUri}" alt="" style="position:absolute;right:36px;top:378px;width:112px;height:112px;object-fit:contain;transform:rotate(14deg);filter:drop-shadow(0 9px 10px rgba(10,14,34,0.45));" />

    <!-- Hero duo framing bottom corners -->
    ${renderPaperHeroHtml('orange_tabby', { left: 16, top: 492, size: 298, rot: -4, sparkEyes: true, uid: 'sq-tabby' })}
    ${renderPaperHeroHtml('axolotl', { left: 504, top: 516, size: 274, rot: 5, sparkEyes: false, uid: 'sq-axo' })}

    <!-- Official papercraft TRIOEVO cutout title ONLY -->
    <img src="${logoUri}" alt="TrioEvo" style="position:absolute;left:50%;top:22px;transform:translateX(-50%);width:632px;height:auto;filter:drop-shadow(0 12px 18px rgba(8,12,32,0.58)) drop-shadow(0 3px 0 rgba(20,16,12,0.34));" />
    `,
  );
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function verifyOpaquePng(filePath, expectedW, expectedH) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 26 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error(`Invalid PNG signature: ${filePath}`);
  }
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const colorType = buf.readUInt8(25);
  if (w !== expectedW || h !== expectedH) {
    throw new Error(`${filePath}: expected ${expectedW}x${expectedH}, got ${w}x${h}`);
  }
  if (colorType !== 2 && colorType !== 0) {
    throw new Error(`${filePath}: expected opaque RGB PNG (colorType=2), got colorType=${colorType}`);
  }
  return { w, h, colorType, bytes: buf.length };
}

export async function generateCrazyGamesCovers() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const specs = [
    { file: 'cover-landscape-1920x1080.png', width: 1920, height: 1080, html: buildLandscapeHtml() },
    { file: 'cover-portrait-800x1200.png', width: 800, height: 1200, html: buildPortraitHtml() },
    { file: 'cover-square-800x800.png', width: 800, height: 800, html: buildSquareHtml() },
  ];

  const browser = await chromium.launch({ args: ['--mute-audio'] });
  const results = [];
  try {
    for (const spec of specs) {
      const outPath = path.join(OUT_DIR, spec.file);
      const page = await browser.newPage({
        viewport: { width: spec.width, height: spec.height },
        deviceScaleFactor: 1,
      });
      await page.setContent(spec.html, { waitUntil: 'load' });
      await page.evaluate(async () => {
        const imgs = Array.from(document.querySelectorAll('img'));
        await Promise.all(imgs.map((im) => im.decode().catch(() => {})));
      });
      await page.screenshot({ path: outPath, omitBackground: false });
      await page.close();
      stripAlphaToRgb(outPath, [23, 32, 71]);
      const meta = verifyOpaquePng(outPath, spec.width, spec.height);
      results.push({ file: path.relative(ROOT, outPath), ...meta });
      console.log(`✓ Generated ${path.relative(ROOT, outPath)} (${meta.w}x${meta.h}, RGB colorType=${meta.colorType}, ${(meta.bytes / 1024).toFixed(1)} KB)`);
    }
  } finally {
    await browser.close();
  }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  generateCrazyGamesCovers().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
