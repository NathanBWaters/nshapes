#!/usr/bin/env node
/**
 * Reproducibly renders crisp vector-sharp TrioEvo brand assets around the verified triad:
 * Shapes: Circle · Triangle · 6-vertex Bolt | Colors: #DF5A00 · #007ED9 · #940E65.
 * Strips alpha channels on Apple/Google opaque store assets (ITMS-90717 safe).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();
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

export function buildStarburstPolygon(cx, cy, outerR, innerR, points = 16) {
  return Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (Math.PI * i) / points - Math.PI / 2;
    return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');
}

export function buildOrangeTabbyMascot({ x, y, scale = 2.05, ink = INK, shadowFilter = 'softShadow', shadowFill = 'rgba(4, 14, 34, 0.34)' }) {
  return `<g transform="translate(${x} ${y}) scale(${scale})" filter="url(#${shadowFilter})">
    <ellipse cx="50" cy="91" rx="28" ry="6" fill="${shadowFill}" />
    <path d="M 68 80 C 84 79, 93 66, 89 50 C 87 42, 79 41, 78 48 C 77 54, 83 56, 83 63 C 83 70, 75 74, 67 75 Z" fill="${TABBY_ORANGE}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round" />
    <path d="M 82 69 L 88 67 M 84 58 L 90 56" stroke="${TABBY_STRIPE}" stroke-width="2.8" stroke-linecap="round" />
    <path d="M 31 58 C 25 69, 26 86, 36 89 L 64 89 C 74 86, 75 69, 69 58 Z" fill="${TABBY_ORANGE}" stroke="${ink}" stroke-width="3.3" stroke-linejoin="round" />
    <ellipse cx="50" cy="76" rx="12.5" ry="10.5" fill="${TABBY_CREAM}" />
    <path d="M 29 70 L 35 71 M 28 77 L 35 77 M 71 70 L 65 71 M 72 77 L 65 77" stroke="${TABBY_STRIPE}" stroke-width="2.6" stroke-linecap="round" />
    <path d="M 34 61 Q 50 67 66 61" stroke="${LOGIC_TEAL}" stroke-width="5.2" stroke-linecap="round" fill="none" />
    <path d="M 34 61 Q 50 67 66 61" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" fill="none" />
    <circle cx="50" cy="66.5" r="4.2" fill="${ACTION_YELLOW}" stroke="${ink}" stroke-width="2.2" />
    <circle cx="50" cy="67.5" r="1.1" fill="${ink}" />
    <path d="M 24 35 L 20 12 L 41 25 Z" fill="${TABBY_ORANGE}" stroke="${ink}" stroke-width="3.3" stroke-linejoin="round" />
    <polygon points="25,31 23,17 36,25" fill="${NOSE_PINK}" />
    <path d="M 76 35 L 80 12 L 59 25 Z" fill="${TABBY_ORANGE}" stroke="${ink}" stroke-width="3.3" stroke-linejoin="round" />
    <polygon points="75,31 77,17 64,25" fill="${NOSE_PINK}" />
    <path d="M 24 45 C 24 27, 36 22, 50 22 C 64 22, 76 27, 76 45 C 77 56, 65 63, 50 63 C 35 63, 23 56, 24 45 Z" fill="${TABBY_ORANGE}" stroke="${ink}" stroke-width="3.3" stroke-linejoin="round" />
    <path d="M 43 24 L 45 31 M 50 23 L 50 32 M 57 24 L 55 31" stroke="${TABBY_STRIPE}" stroke-width="2.8" stroke-linecap="round" />
    <ellipse cx="50" cy="52.5" rx="12.5" ry="7.5" fill="${TABBY_CREAM}" />
    <g stroke="${ink}" stroke-width="2.1" stroke-linecap="round"><line x1="17" y1="46" x2="28" y2="48" /><line x1="16" y1="52" x2="28" y2="52" /><line x1="83" y1="46" x2="72" y2="48" /><line x1="84" y1="52" x2="72" y2="52" /></g>
    <circle cx="39.5" cy="42.5" r="4.8" fill="${ink}" /><circle cx="41.1" cy="40.9" r="1.7" fill="#FFF" /><circle cx="38.2" cy="44.3" r="0.9" fill="#FFF" />
    <circle cx="62.5" cy="42.5" r="4.8" fill="${ink}" /><circle cx="64.1" cy="40.9" r="1.7" fill="#FFF" /><circle cx="61.2" cy="44.3" r="0.9" fill="#FFF" />
    <polygon points="46.8,48.5 53.2,48.5 50,52.2" fill="${NOSE_PINK}" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round" />
    <path d="M 44.5 53 Q 50 61.5 55.5 53 Z" fill="${NOSE_PINK}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round" />
    <ellipse cx="25" cy="60" rx="6.5" ry="5.5" fill="${TABBY_CREAM}" stroke="${ink}" stroke-width="2.8" /><circle cx="25" cy="60.5" r="2" fill="${NOSE_PINK}" />
    <ellipse cx="75" cy="59" rx="6.5" ry="5.5" fill="${TABBY_CREAM}" stroke="${ink}" stroke-width="2.8" /><circle cx="75" cy="59.5" r="2" fill="${NOSE_PINK}" />
  </g>`;
}

/** Guarantee true 8-bit RGB PNG (color_type=2, zero alpha channel) for Apple ITMS-90717. */
export function stripAlphaToRgb(filePath, bgRgb = [16, 50, 96]) {
  const py = `
from PIL import Image
import sys
p, r, g, b = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
img = Image.open(p)
if img.mode != 'RGB':
    bg = Image.new('RGB', img.size, (r, g, b))
    bg.paste(img, mask=img.split()[3] if img.mode == 'RGBA' else None)
    bg.save(p, 'PNG', optimize=True)
else:
    img.save(p, 'PNG', optimize=True)
`;
  execFileSync('python3', ['-c', py, filePath, ...bgRgb.map(String)], { stdio: 'inherit' });
}

const wrapSvgHtml = (w, h, svgInner, viewBox = `0 0 ${w} ${h}`, bg = 'transparent') =>
  `<!doctype html><html><head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:${bg};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;}</style></head><body><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox}">${svgInner}</svg></body></html>`;

function triadShapes({ cx = 512, cy = 512, s = 1, mono = false }) {
  const sc = (mono ? 11.2 : 10.6) * s;
  const cBlue = mono ? '#FFFFFF' : COLOR_BLUE;
  const cPink = mono ? '#FFFFFF' : COLOR_PINK;
  const cOrange = mono ? '#FFFFFF' : COLOR_ORANGE;
  return `
    <g transform="translate(${(cx - 12 * sc).toFixed(1)} ${(cy - (mono ? 306 : 294) * s).toFixed(1)}) scale(${sc.toFixed(3)})"><polygon points="${TRIANGLE_POINTS_24x30}" fill="${cBlue}" stroke="${cBlue}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" /></g>
    <circle cx="${(cx - (mono ? 156 : 152) * s).toFixed(1)}" cy="${(cy + (mono ? 132 : 128) * s).toFixed(1)}" r="${((mono ? 106 : 100) * s).toFixed(1)}" fill="${cPink}" />
    <g transform="translate(${(cx + (mono ? 22 : 24) * s).toFixed(1)} ${(cy - (mono ? 32 : 31) * s).toFixed(1)}) scale(${sc.toFixed(3)})"><polygon points="${BOLT_POINTS_24x30}" fill="${cOrange}" stroke="${cOrange}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" /></g>`;
}

function triadEmblemGroup({ cx = 512, cy = 512, size = 700, showShadow = true } = {}) {
  const s = size / 700, x = cx - size / 2, y = cy - size / 2, rx = Math.round(142 * s);
  return `
    ${showShadow ? `<rect x="${x}" y="${y + Math.round(22 * s)}" width="${size}" height="${size}" rx="${rx}" fill="rgba(4,14,34,0.36)" filter="url(#emblemShadow)" />` : ''}
    <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="#FAF7F0" stroke="#1E2530" stroke-width="${Math.round(22 * s)}" />
    <circle cx="${cx}" cy="${cy + Math.round(18 * s)}" r="${Math.round(238 * s)}" fill="none" stroke="rgba(30,37,48,0.08)" stroke-width="${Math.round(6 * s)}" stroke-dasharray="${Math.round(16 * s)} ${Math.round(14 * s)}" />
    ${triadShapes({ cx, cy, s })}`;
}

const buildAppIconHtml = (size = 1024, { roundedMask = false } = {}) => wrapSvgHtml(size, size, `
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="72%"><stop offset="0%" stop-color="#1E4B8A" /><stop offset="60%" stop-color="#103260" /><stop offset="100%" stop-color="#081C3A" /></radialGradient>
    <filter id="emblemShadow" x="-18%" y="-18%" width="136%" height="140%"><feGaussianBlur stdDeviation="20" /></filter>
    ${roundedMask ? '<clipPath id="round"><rect x="0" y="0" width="1024" height="1024" rx="224" /></clipPath>' : ''}
  </defs>
  <g ${roundedMask ? 'clip-path="url(#round)"' : ''}>
    <rect width="1024" height="1024" fill="url(#bg)" />
    <circle cx="512" cy="512" r="445" fill="none" stroke="rgba(255,255,255,0.07)" stroke-width="4" />
    ${triadEmblemGroup({ cx: 512, cy: 512, size: 736 })}
  </g>`, '0 0 1024 1024');

const buildTransparentEmblemHtml = (size, blur) => wrapSvgHtml(1024, 1024, `
  <defs><filter id="emblemShadow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${blur}" /></filter></defs>
  ${triadEmblemGroup({ cx: 512, cy: 512, size })}`);

const buildAdaptiveMonochromeHtml = () => wrapSvgHtml(1024, 1024, triadShapes({ cx: 512, cy: 512, s: 540 / 700, mono: true }));

function buildFeatureGraphicHtml() {
  const burstOuter = buildStarburstPolygon(258, 246, 186, 118, 16);
  const burstInner = buildStarburstPolygon(258, 246, 146, 94, 16);
  const boltAt = (x) => `<g transform="translate(${x} -23) scale(1.52)"><polygon points="${BOLT_POINTS_24x30}" fill="${COLOR_PINK}" stroke="${COLOR_PINK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" /></g>`;
  const triAt = (y) => `<g transform="translate(6 ${y}) scale(1.88)"><polygon points="${TRIANGLE_POINTS_24x30}" fill="url(#blueHatch)" stroke="${COLOR_BLUE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" /></g>`;
  return wrapSvgHtml(1024, 500, `
    <defs>
      <linearGradient id="fgBg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#1E4E92" /><stop offset="52%" stop-color="#103260" /><stop offset="100%" stop-color="#071934" /></linearGradient>
      <radialGradient id="glow" cx="25%" cy="48%" r="44%"><stop offset="0%" stop-color="rgba(255,222,0,0.34)" /><stop offset="52%" stop-color="rgba(255,149,56,0.14)" /><stop offset="100%" stop-color="rgba(255,212,92,0)" /></radialGradient>
      <filter id="softShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="10" stdDeviation="11" flood-color="#030D1E" flood-opacity="0.46" /></filter>
      <filter id="badgeShadow" x="-15%" y="-15%" width="135%" height="145%"><feDropShadow dx="0" dy="4" stdDeviation="0" flood-color="#081428" flood-opacity="0.9" /></filter>
      <pattern id="blueHatch" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)"><rect x="0" y="0" width="5" height="2.5" fill="${COLOR_BLUE}" /></pattern>
    </defs>
    <rect width="1024" height="500" fill="url(#fgBg)" /><rect width="1024" height="500" fill="url(#glow)" />
    <g opacity="0.09" stroke="#FFF" stroke-width="1.5" fill="none"><circle cx="930" cy="66" r="135" /><circle cx="930" cy="66" r="205" /><circle cx="98" cy="456" r="145" /></g>
    <polygon points="${burstOuter}" fill="#FF9538" fill-opacity="0.22" stroke="${ACTION_YELLOW}" stroke-width="1.8" stroke-opacity="0.34" />
    <polygon points="${burstInner}" fill="${ACTION_YELLOW}" fill-opacity="0.24" />
    <g fill="${ACTION_YELLOW}" stroke="${INK}" stroke-width="2" stroke-linejoin="round">
      <polygon points="94,96 99,109 112,114 99,119 94,132 89,119 76,114 89,109" />
      <polygon points="412,92 416,102 426,106 416,110 412,120 408,110 398,106 408,102" />
      <polygon points="402,384 406,392 414,396 406,400 402,408 398,400 390,396 398,392" />
    </g>
    <g transform="translate(152 246) rotate(-17)" filter="url(#softShadow)"><rect x="-66" y="-92" width="132" height="184" rx="18" fill="#FAF7F0" stroke="${INK}" stroke-width="5" /><circle cx="-18" cy="-4" r="28" fill="none" stroke="${COLOR_ORANGE}" stroke-width="7.5" /></g>
    <g transform="translate(352 248) rotate(17)" filter="url(#softShadow)"><rect x="-66" y="-92" width="132" height="184" rx="18" fill="#E2ECF7" stroke="${INK}" stroke-width="5" /><rect x="-58" y="-84" width="116" height="168" rx="12" fill="none" stroke="#6489B8" stroke-width="1.8" />${triAt(-64)}${triAt(6)}</g>
    <g transform="translate(254 218) rotate(-1)" filter="url(#softShadow)"><rect x="-80" y="-110" width="160" height="220" rx="20" fill="${ACTION_YELLOW}" /><rect x="-74" y="-104" width="148" height="208" rx="16" fill="#FFF" stroke="${INK}" stroke-width="4.5" />${boltAt(-61)}${boltAt(-18)}${boltAt(25)}</g>
    <g transform="translate(342 122) rotate(8)" filter="url(#badgeShadow)"><rect x="-50" y="-21" width="100" height="42" rx="12" fill="${COLOR_ORANGE}" stroke="${INK}" stroke-width="3.5" /><text x="0" y="8" text-anchor="middle" font-size="23" font-weight="900" letter-spacing="0.4" fill="#FFF">+142!</text></g>
    ${buildOrangeTabbyMascot({ x: 58, y: 262, scale: 1.98 })}
    <g transform="translate(458 98)">
      <g filter="url(#badgeShadow)"><rect x="0" y="0" width="296" height="36" rx="18" fill="${ACTION_YELLOW}" stroke="${INK}" stroke-width="2.8" /><text x="148" y="23.5" text-anchor="middle" font-size="14" font-weight="900" letter-spacing="1.6" fill="${INK}">PATTERN-MATCHING ROGUELIKE</text></g>
      <text x="3" y="129" font-size="86" font-weight="900" letter-spacing="4.5" fill="rgba(4,14,34,0.55)">TRIOEVO</text>
      <text x="0" y="124" font-size="86" font-weight="900" letter-spacing="4.5" fill="#FFF">TRIO<tspan fill="${ACTION_YELLOW}">EVO</tspan></text>
      <rect x="2" y="142" width="140" height="7" rx="3.5" fill="${COLOR_ORANGE}" /><rect x="152" y="142" width="140" height="7" rx="3.5" fill="${COLOR_BLUE}" /><rect x="302" y="142" width="140" height="7" rx="3.5" fill="${COLOR_PINK}" />
      <text x="2" y="190" font-size="23" font-weight="800" fill="#FFF">Spot 3-card matches. Build wild combos.</text>
      <text x="2" y="220" font-size="17.5" font-weight="600" fill="rgba(220,235,255,0.90)">Parry bosses, evolve 60 weapons &amp; play 14 critters.</text>
      <g transform="translate(0 250)">
        <rect x="0" y="0" width="148" height="42" rx="11" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.34)" stroke-width="1.6" /><text x="74" y="26.5" text-anchor="middle" font-size="13.5" font-weight="800" letter-spacing="0.9" fill="#FFF">5-WORLD MAP</text>
        <rect x="160" y="0" width="174" height="42" rx="11" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.34)" stroke-width="1.6" /><text x="247" y="26.5" text-anchor="middle" font-size="13.5" font-weight="800" letter-spacing="0.9" fill="#FFF">STARFALL SUMMIT</text>
        <rect x="346" y="0" width="152" height="42" rx="11" fill="rgba(255,222,0,0.18)" stroke="rgba(255,222,0,0.72)" stroke-width="1.6" /><text x="422" y="26.5" text-anchor="middle" font-size="13.5" font-weight="800" letter-spacing="0.9" fill="#FFE666">SOLO &amp; CO-OP</text>
      </g>
    </g>`);
}

async function renderHtmlToPng(browser, html, width, height, outPath, { transparent = false, opaqueRgb = false } = {}) {
  const fullPath = path.resolve(ROOT, outPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: fullPath, omitBackground: transparent });
  await page.close();
  if (opaqueRgb) stripAlphaToRgb(fullPath);
  console.log(`✓ Generated ${outPath} (${width}x${height}${opaqueRgb ? ', RGB opaque' : ', RGBA'})`);
}

async function main() {
  const storeOnly = process.argv.includes('--store-only');
  const jobs = [
    [buildAppIconHtml(1024), 1024, 1024, 'assets/icon.png', { opaqueRgb: true }],
    [buildTransparentEmblemHtml(520, 14), 1024, 1024, 'assets/adaptive-icon.png', { transparent: true }],
    [buildAdaptiveMonochromeHtml(), 1024, 1024, 'assets/adaptive-icon-monochrome.png', { transparent: true }],
    [buildTransparentEmblemHtml(700, 20), 1024, 1024, 'assets/splash-icon.png', { transparent: true }],
    ...(!storeOnly ? [
      [buildAppIconHtml(512, { roundedMask: true }), 512, 512, 'assets/favicon.png', { transparent: true }],
      [buildAppIconHtml(512), 512, 512, 'public/icons/icon-512.png', { opaqueRgb: true }],
      [buildAppIconHtml(192), 192, 192, 'public/icons/icon-192.png', { opaqueRgb: true }],
      [buildAppIconHtml(180), 180, 180, 'public/icons/apple-touch-icon.png', { opaqueRgb: true }],
    ] : []),
    [buildAppIconHtml(512), 512, 512, 'store-assets/google-play/app-icon-512.png', { opaqueRgb: true }],
    [buildFeatureGraphicHtml(), 1024, 500, 'store-assets/google-play/feature-graphic.png', { opaqueRgb: true }],
  ];
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  try {
    for (const [html, w, h, out, opts] of jobs) await renderHtmlToPng(browser, html, w, h, out, opts);
  } finally {
    await browser.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
