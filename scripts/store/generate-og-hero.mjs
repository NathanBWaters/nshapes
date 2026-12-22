#!/usr/bin/env node
/**
 * Reproducibly renders the 1200×630 TrioEvo OpenGraph & social hero card (`public/og-hero.png`).
 * Usage: node scripts/store/generate-og-hero.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { buildOrangeTabbyMascot, buildStarburstPolygon, stripAlphaToRgb } from './generate-brand-assets.mjs';

const ROOT = process.cwd();
const OUT_PATH = 'public/og-hero.png';
const WIDTH = 1200;
const HEIGHT = 630;

// Verified zero-SET-overlap card palette & geometry (matching src/utils/cardVisuals.ts)
const COLOR_ORANGE = '#DF5A00';
const COLOR_BLUE = '#007ED9';
const COLOR_PINK = '#940E65';
const BOLT_POINTS_24x30 = '14.8,1.8 12.5,11.8 22.4,9.2 9.2,28.2 11.5,18.2 1.6,20.8';
const TRIANGLE_POINTS_24x30 = '12,2.2 22,26.8 2,26.8';
const PAPER_CREAM = '#F4EFE6';
const INK = '#2C2C2C';
const ACTION_YELLOW = '#FFDE00';
const LOGIC_TEAL = '#16AA98';

export function buildOgHeroHtml() {
  const burstOuter = buildStarburstPolygon(365, 295, 250, 152, 16);
  const burstInner = buildStarburstPolygon(365, 295, 198, 126, 16);
  const triAt = (y) => `<g transform="translate(-8 ${y}) scale(2.05)"><polygon points="${TRIANGLE_POINTS_24x30}" fill="url(#blueHatch)" stroke="${COLOR_BLUE}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" /></g>`;
  const boltAt = (x) => `<g transform="translate(${x} -26) scale(1.72)"><polygon points="${BOLT_POINTS_24x30}" fill="${COLOR_PINK}" stroke="${COLOR_PINK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" /></g>`;
  const chip = (x, w, text) => `<rect x="${x}" y="0" width="${w}" height="44" rx="10" fill="#FFF" stroke="${INK}" stroke-width="3" /><text x="${x + w / 2}" y="28" text-anchor="middle" font-size="15" font-weight="900" letter-spacing="0.8" fill="${INK}">${text}</text>`;

  return `<!doctype html><html><head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;background:${PAPER_CREAM};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <radialGradient id="paperBg" cx="32%" cy="46%" r="76%"><stop offset="0%" stop-color="#FFFDF8" /><stop offset="56%" stop-color="${PAPER_CREAM}" /><stop offset="100%" stop-color="#E5DAC6" /></radialGradient>
    <radialGradient id="comboGlow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#FFDE00" stop-opacity="0.88" /><stop offset="48%" stop-color="#FF9538" stop-opacity="0.34" /><stop offset="100%" stop-color="#FF9538" stop-opacity="0" /></radialGradient>
    <pattern id="paperDots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="rgba(44,44,44,0.06)" /></pattern>
    <pattern id="blueHatch" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)"><rect x="0" y="0" width="5" height="2.5" fill="${COLOR_BLUE}" /></pattern>
    <filter id="cardShadow" x="-18%" y="-18%" width="142%" height="146%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#1E1B16" flood-opacity="0.28" /></filter>
    <filter id="heroShadow" x="-18%" y="-18%" width="142%" height="146%"><feDropShadow dx="0" dy="8" stdDeviation="7" flood-color="#1E1B16" flood-opacity="0.22" /></filter>
    <filter id="badgeShadow" x="-15%" y="-15%" width="135%" height="145%"><feDropShadow dx="0" dy="5" stdDeviation="0" flood-color="${INK}" flood-opacity="1" /></filter>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#paperBg)" /><rect width="${WIDTH}" height="${HEIGHT}" fill="url(#paperDots)" />
  <path d="M 1030 0 L 1200 0 L 1200 170 Z" fill="rgba(22,170,152,0.12)" /><path d="M 0 470 L 0 630 L 160 630 Z" fill="rgba(223,90,0,0.1)" />
  <rect x="18" y="18" width="${WIDTH - 36}" height="${HEIGHT - 36}" rx="28" fill="none" stroke="${INK}" stroke-width="6" />
  <rect x="28" y="28" width="${WIDTH - 56}" height="${HEIGHT - 56}" rx="20" fill="none" stroke="rgba(44,44,44,0.16)" stroke-width="2" />
  <circle cx="365" cy="295" r="265" fill="url(#comboGlow)" />
  <polygon points="${burstOuter}" fill="#FF9538" fill-opacity="0.26" stroke="${COLOR_ORANGE}" stroke-width="2.5" stroke-opacity="0.55" />
  <polygon points="${burstInner}" fill="${ACTION_YELLOW}" fill-opacity="0.72" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round" />
  <g fill="${ACTION_YELLOW}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round">
    <polygon points="154,132 162,150 180,158 162,166 154,184 146,166 128,158 146,150" />
    <polygon points="562,126 568,140 582,146 568,152 562,166 556,152 542,146 556,140" />
    <polygon points="546,434 551,445 562,450 551,455 546,466 541,455 530,450 541,445" />
  </g>
  <circle cx="212" cy="108" r="7" fill="${COLOR_BLUE}" stroke="${INK}" stroke-width="2.5" />
  <circle cx="510" cy="104" r="8" fill="${COLOR_PINK}" stroke="${INK}" stroke-width="2.5" />
  <circle cx="114" cy="284" r="6" fill="${LOGIC_TEAL}" stroke="${INK}" stroke-width="2.2" />
  <g transform="translate(226 264) rotate(-18)" filter="url(#cardShadow)">
    <rect x="-74" y="-102" width="148" height="204" rx="18" fill="#FFF" stroke="${INK}" stroke-width="5.5" />
    <rect x="-66" y="-94" width="132" height="188" rx="12" fill="none" stroke="rgba(223,90,0,0.25)" stroke-width="2" />
    <circle cx="-14" cy="-2" r="32" fill="none" stroke="${COLOR_ORANGE}" stroke-width="8.5" />
  </g>
  <g transform="translate(494 266) rotate(18)" filter="url(#cardShadow)">
    <rect x="-74" y="-102" width="148" height="204" rx="18" fill="#E2ECF7" stroke="${INK}" stroke-width="5.5" />
    <rect x="-66" y="-94" width="132" height="188" rx="12" fill="none" stroke="#6489B8" stroke-width="2" />
    ${triAt(-72)}${triAt(8)}
  </g>
  <g transform="translate(360 226) rotate(-1)" filter="url(#cardShadow)">
    <rect x="-90" y="-122" width="180" height="244" rx="22" fill="${ACTION_YELLOW}" />
    <rect x="-84" y="-116" width="168" height="232" rx="18" fill="#FFF" stroke="${INK}" stroke-width="5.5" />
    ${boltAt(-69)}${boltAt(-20)}${boltAt(29)}
  </g>
  <g transform="translate(474 118) rotate(8)" filter="url(#badgeShadow)"><rect x="-64" y="-26" width="128" height="52" rx="14" fill="${COLOR_ORANGE}" stroke="${INK}" stroke-width="4" /><text x="0" y="9" text-anchor="middle" font-size="28" font-weight="900" letter-spacing="0.5" fill="#FFF">+142!</text></g>
  ${buildOrangeTabbyMascot({ x: 86, y: 318, scale: 2.62, ink: INK, shadowFilter: 'heroShadow', shadowFill: 'rgba(44,44,44,0.2)' })}
  <g transform="translate(612 118)">
    <g filter="url(#badgeShadow)"><rect x="0" y="0" width="380" height="42" rx="10" fill="${ACTION_YELLOW}" stroke="${INK}" stroke-width="3.5" /><text x="190" y="27" text-anchor="middle" font-size="16" font-weight="900" letter-spacing="2" fill="${INK}">PATTERN-MATCHING ROGUELIKE</text></g>
    <text x="4" y="152" font-size="100" font-weight="900" letter-spacing="4" fill="${INK}">TRIOEVO</text>
    <text x="0" y="147" font-size="100" font-weight="900" letter-spacing="4" fill="#FFF" stroke="${INK}" stroke-width="5" paint-order="stroke">TRIO<tspan fill="${ACTION_YELLOW}">EVO</tspan></text>
    <rect x="2" y="170" width="144" height="8" rx="4" fill="${COLOR_ORANGE}" /><rect x="156" y="170" width="144" height="8" rx="4" fill="${COLOR_BLUE}" /><rect x="310" y="170" width="144" height="8" rx="4" fill="${COLOR_PINK}" />
    <text x="2" y="224" font-size="26" font-weight="800" fill="${INK}">Spot 3-card trios. Awaken 180+ evolutions.</text>
    <text x="2" y="259" font-size="22.5" font-weight="700" fill="#4B5563">Parry boss attacks &amp; build wild critter loadouts.</text>
    <g transform="translate(0 296)">${chip(0, 166, '14 CRITTERS')}${chip(180, 174, '180+ EVOS')}${chip(368, 164, 'SOLO &amp; CO-OP')}</g>
    <g transform="translate(0 364)" filter="url(#badgeShadow)"><rect x="0" y="0" width="356" height="58" rx="14" fill="${LOGIC_TEAL}" stroke="${INK}" stroke-width="4" /><text x="178" y="37" text-anchor="middle" font-size="22" font-weight="900" letter-spacing="1.2" fill="#FFF">PLAY FREE IN BROWSER ▶</text></g>
  </g>
</svg></body></html>`;
}

export async function generateOgHero(outRelPath = OUT_PATH) {
  const fullPath = path.resolve(ROOT, outRelPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.setContent(buildOgHeroHtml(), { waitUntil: 'load' });
    await page.screenshot({ path: fullPath, omitBackground: false });
    await page.close();
  } finally {
    await browser.close();
  }
  stripAlphaToRgb(fullPath, [244, 239, 230]);
  console.log(`✓ Generated ${outRelPath} (${WIDTH}x${HEIGHT}, RGB opaque)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  generateOgHero().catch((err) => { console.error(err); process.exit(1); });
}
