#!/usr/bin/env node
/**
 * Way 8 — Build-Time Playwright Procedural Watercolor-Paper Part Baker (DEV-ONLY PROTOTYPE).
 *
 * Renders a TrioEvo skeletal fighter's SVG layers (either directly from `src/rig/characters/*.ts`
 * via a zero-server SVG harness, or live from a running `/dev/rig-studio` via `--url`) through a
 * Playwright Chromium physical cold-press watercolor paper shader:
 *   1. Real `assets/textures/paper-cream.webp` + procedural 300gsm cold-press cellulose tooth
 *   2. Watercolor pigment-edge pooling + wet-wash granulation (clipped strictly inside alpha)
 *   3. Dry-brush `#342119` warm espresso ink nib break
 *   4. Pass-0 die-cut cardstock (`#FDFBF7` + `#D4BE9B` kraft edge) silhouette backing
 *
 * Outputs a packed 4×2 RGBA WebP part sheet + dark-checkerboard Before/After QA preview sheet +
 * JSON manifest. Strictly dev-only in `scripts/rig/` (0 KB production bundle delta).
 *
 * Usage:
 *   node scripts/rig/bake-paper-parts.mjs --fighter orangeTabby --out /tmp/paper-bake-preview
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const STORYBOOK_INK = '#342119';
const DIE_CUT_CARDSTOCK = '#FDFBF7';
const DIE_CUT_KRAFT_EDGE = '#D4BE9B';

const BIOME_PRESETS = {
  meadow: { label: 'Sunny Meadow', ambientHex: '#F3DC9B', ambientMix: 0.11, skyHex: '#E8F6E3', groundHex: '#B9E2A6' },
  woods:  { label: 'Crash-Site Woods', ambientHex: '#B8D49E', ambientMix: 0.12, skyHex: '#DCEBDD', groundHex: '#7FB38A' },
  canyon: { label: 'S.S. Galaxy Noggin', ambientHex: '#E2A87E', ambientMix: 0.11, skyHex: '#DCEBF2', groundHex: '#7EA5B8' },
  peaks:  { label: 'Planet Noggin-9', ambientHex: '#C9C4F0', ambientMix: 0.12, skyHex: '#EBE3FA', groundHex: '#B19BE0' },
  summit: { label: "Overlord's Citadel", ambientHex: '#B9A3E3', ambientMix: 0.14, skyHex: '#E6DCF7', groundHex: '#8C74B8' },
};

const FIGHTER_FILES = {
  orange_tabby: 'orangeTabby',
  sly_fox: 'slyFox',
  panda: 'panda',
  emperor_penguin: 'emperorPenguin',
  corgi: 'corgi',
  axolotl: 'axolotl',
  cairn_turtle: 'cairnTurtle',
  ember_tiger: 'emberTiger',
  plump_pig: 'plumpPig',
  bandit_raccoon: 'banditRaccoon',
  crafty_platypus: 'craftyPlatypus',
  chill_capybara: 'chillCapybara',
  sleepy_sloth: 'sleepySloth',
  march_hare: 'marchHare',
  monkey: 'monkey',
};

function printHelp() {
  console.log(`Way 8 — Build-Time Playwright Procedural Watercolor-Paper Part Baker (DEV-ONLY)

Usage:
  node scripts/rig/bake-paper-parts.mjs [options]

Options:
  --fighter <id>      Fighter ID, camelCase file name, or display name (default: orangeTabby)
  --out <dir>         Output directory (default: /tmp/paper-bake-preview)
  --size <px>         Pixel size per baked part tile in the 4x2 sheet (default: 256)
  --seed <n>          Deterministic paper tooth & pigment grain seed (default: 42)
  --biome <id>        Biome lighting grade: meadow|woods|canyon|peaks|summit (default: meadow)
  --url <baseUrl>     Optional running Expo web URL (e.g. http://localhost:8099) to extract live
                      SVG layers from /dev/rig-studio; omit to use the zero-server SVG harness
  --quality <1-100>   WebP encoding quality (default: 90)
  --no-rim            Disable Pass-0 die-cut cardstock border on the composite tile
  --list              List all 15 supported fighters and exit
  --help, -h          Show this help text

Outputs (in --out):
  <fighter>-paper-parts.webp      Packed 4x2 RGBA WebP baked part sheet (composite + 7 body parts)
  <fighter>-hero-baked.webp       Standalone 512x512 RGBA WebP baked composite hero
  <fighter>-qa-checkerboard.png   Dark-checkerboard Before/After + 3x edge zoom + 8-part QA sheet
  <fighter>-qa-checkerboard.webp  WebP copy of the QA sheet
  <fighter>-manifest.json         Part rectangles, byte sizes, alpha coverage, and bake parameters`);
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { out.help = true; continue; }
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 0) { out[a.slice(2, eq)] = a.slice(eq + 1); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

function resolveFighterId(raw) {
  const norm = String(raw || 'orangeTabby')
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (FIGHTER_FILES[norm]) return norm;
  for (const [id, camel] of Object.entries(FIGHTER_FILES)) {
    if (camel.toLowerCase() === norm.replace(/_/g, '')) return id;
  }
  throw new Error(`Unknown fighter "${raw}". Run with --list to see all ${Object.keys(FIGHTER_FILES).length} fighters.`);
}

/* -------------------------------------------------------------------------- */
/* Zero-Server Pure-TS Loader for src/rig/characters/*.ts                     */
/* -------------------------------------------------------------------------- */

function createTsLoader() {
  const cache = new Map();

  function resolveFile(spec, fromDir) {
    let base = null;
    if (spec.startsWith('@/')) base = path.join(REPO_ROOT, 'src', spec.slice(2));
    else if (spec.startsWith('./') || spec.startsWith('../')) base = path.resolve(fromDir, spec);
    else return null;

    const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    return null;
  }

  function load(absPath) {
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const mod = { exports: {} };
    cache.set(absPath, mod);
    const source = fs.readFileSync(absPath, 'utf8');
    const transpiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
      fileName: absPath,
    }).outputText;

    const dir = path.dirname(absPath);
    const localRequire = spec => {
      const resolved = resolveFile(spec, dir);
      if (resolved) return load(resolved);
      return require(spec);
    };

    const fn = vm.runInThisContext(
      `(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`,
      { filename: absPath }
    );
    fn(mod.exports, localRequire, mod, absPath, dir);
    return mod.exports;
  }

  return load;
}

function loadCharacterDef(fighterId) {
  const fileStem = FIGHTER_FILES[fighterId];
  const filePath = path.join(REPO_ROOT, 'src', 'rig', 'characters', `${fileStem}.ts`);
  const load = createTsLoader();
  const exportsObj = load(filePath);
  for (const val of Object.values(exportsObj)) {
    if (val && typeof val === 'object' && val.id === fighterId && val.parts && val.palette) {
      return val;
    }
  }
  throw new Error(`Could not locate CharacterAppearanceDef for "${fighterId}" in ${filePath}`);
}

/* -------------------------------------------------------------------------- */
/* Color Grading & Declarative RigShapeSpec -> Standalone SVG Serializer      */
/* -------------------------------------------------------------------------- */

function parseHex(hex) {
  if (typeof hex !== 'string' || !hex.startsWith('#')) return null;
  const clean = hex.slice(1);
  if (clean.length !== 6) return null;
  const n = parseInt(clean, 16);
  return Number.isNaN(n) ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpHex(fromHex, toHex, t) {
  const a = parseHex(fromHex), b = parseHex(toHex);
  if (!a || !b) return fromHex;
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

function gradePalette(palette, biome) {
  const grade = hex => lerpHex(hex, biome.ambientHex, biome.ambientMix);
  return {
    ...palette,
    lit: grade(palette.lit),
    base: grade(palette.base),
    shadow: grade(palette.shadow),
    secondaryLit: grade(palette.secondaryLit),
    secondary: grade(palette.secondary),
    secondaryShadow: grade(palette.secondaryShadow),
    accent: grade(palette.accent),
    marking: grade(palette.marking),
    cheek: grade(palette.cheek),
    stroke: STORYBOOK_INK,
  };
}

function escAttr(v) {
  return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function starPolygonPoints(cx, cy, outer, inner, tips = 5) {
  const pts = [];
  for (let i = 0; i < tips * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / tips - Math.PI / 2;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return pts.join(' ');
}

function sparklePath(cx, cy, r) {
  const m = r * 0.28;
  return `M ${cx} ${cy - r} Q ${cx + m} ${cy - m} ${cx + r} ${cy} Q ${cx + m} ${cy + m} ${cx} ${cy + r} Q ${cx - m} ${cy + m} ${cx - r} ${cy} Q ${cx - m} ${cy - m} ${cx} ${cy - r} Z`;
}

function buildPartSvgPayload(character, palette, partKey, shapesList, opts = {}) {
  const defs = [];
  let gradSeq = 0;

  defs.push(
    `<linearGradient id="pri" x1="14%" y1="10%" x2="88%" y2="92%" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0%" stop-color="${palette.lit}"/>` +
      `<stop offset="46%" stop-color="${palette.base}"/>` +
      `<stop offset="100%" stop-color="${palette.shadow}"/>` +
    `</linearGradient>`,
    `<linearGradient id="sec" x1="16%" y1="12%" x2="86%" y2="90%" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0%" stop-color="${palette.secondaryLit}"/>` +
      `<stop offset="52%" stop-color="${palette.secondary}"/>` +
      `<stop offset="100%" stop-color="${palette.secondaryShadow}"/>` +
    `</linearGradient>`,
  );

  const resolveFillRef = ref => {
    if (!ref || ref === 'none') return 'none';
    if (ref === 'primary') return 'url(#pri)';
    if (ref === 'secondary') return 'url(#sec)';
    if (ref === 'accent') return palette.accent;
    if (ref === 'marking') return palette.marking;
    if (ref === 'cheek') return palette.cheek;
    if (ref === 'stroke') return STORYBOOK_INK;
    if (ref === 'lit') return palette.lit;
    if (ref === 'shadow') return palette.shadow;
    if (ref === 'secondaryShadow') return palette.secondaryShadow;
    if (ref === 'iris') return STORYBOOK_INK;
    return String(ref);
  };

  const registerGradient = spec => {
    if (spec.radialGradient) {
      const id = `rg_${partKey}_${++gradSeq}`;
      const rg = spec.radialGradient;
      const stops = (rg.stops || [])
        .map(st => `<stop offset="${st.offset}" stop-color="${st.color}"${st.opacity !== undefined ? ` stop-opacity="${st.opacity}"` : ''}/>`)
        .join('');
      defs.push(`<radialGradient id="${id}" cx="${rg.cx}" cy="${rg.cy}" r="${rg.r}"${rg.fx !== undefined ? ` fx="${rg.fx}"` : ''}${rg.fy !== undefined ? ` fy="${rg.fy}"` : ''}>${stops}</radialGradient>`);
      return `url(#${id})`;
    }
    if (spec.gradient) {
      const id = `lg_${partKey}_${++gradSeq}`;
      const g = spec.gradient;
      defs.push(
        `<linearGradient id="${id}" x1="${g.x1 ?? '14%'}" y1="${g.y1 ?? '10%'}" x2="${g.x2 ?? '88%'}" y2="${g.y2 ?? '92%'}">` +
          `<stop offset="0%" stop-color="${g.lit}"/>` +
          `<stop offset="50%" stop-color="${g.base}"/>` +
          `<stop offset="100%" stop-color="${g.shadow}"/>` +
        `</linearGradient>`
      );
      return `url(#${id})`;
    }
    return null;
  };

  const layers = [];
  const rimEls = [];
  let curFill = [];
  let curInk = [];

  function flushLayer() {
    if (curFill.length || curInk.length) {
      layers.push({ fillSvg: curFill.join(''), inkSvg: curInk.join('') });
      curFill = [];
      curInk = [];
    }
  }

  function emitShape(s, groupTransform = '') {
    if (!s || s.backOnly) return;
    if (s.kind === 'group') {
      const tf = [groupTransform, s.transform].filter(Boolean).join(' ').trim();
      for (const child of s.children || []) emitShape(child, tf);
      return;
    }

    const tf = [groupTransform, s.transform].filter(Boolean).join(' ').trim();
    const tfAttr = tf ? ` transform="${escAttr(tf)}"` : '';
    const opAttr = s.opacity !== undefined ? ` opacity="${s.opacity}"` : '';
    const capAttr = s.lineCap ? ` stroke-linecap="${s.lineCap}"` : ' stroke-linecap="round"';
    const joinAttr = s.lineJoin ? ` stroke-linejoin="${s.lineJoin}"` : ' stroke-linejoin="round"';

    if (s.kind === 'rim') {
      curFill.push(
        `<path d="${escAttr(s.d)}" fill="none" stroke="#F9F2E2" stroke-width="${s.strokeWidth ?? 1.8}" opacity="${((s.opacity ?? 0.35) * 0.36).toFixed(2)}" stroke-linecap="round"${tfAttr}/>`
      );
      return;
    }

    const gradUrl = registerGradient(s);
    const fillVal = gradUrl ?? (s.fill !== undefined ? resolveFillRef(s.fill) : 'none');
    const hasFill = fillVal !== 'none';
    const strokeVal = s.stroke && s.stroke !== 'none' ? resolveFillRef(s.stroke) : 'none';
    const hasStroke = strokeVal !== 'none';
    const strokeW = s.strokeWidth ?? 2.4;

    const buildTag = (fillAttr, strokeAttr, extra = '') => {
      switch (s.kind) {
        case 'path':
          return `<path d="${escAttr(s.d)}" fill="${fillAttr}" stroke="${strokeAttr}"${extra}${tfAttr}${opAttr}/>`;
        case 'circle':
          return `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="${fillAttr}" stroke="${strokeAttr}"${extra}${tfAttr}${opAttr}/>`;
        case 'ellipse':
          return `<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" fill="${fillAttr}" stroke="${strokeAttr}"${extra}${tfAttr}${opAttr}/>`;
        case 'rect':
          return `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}"${s.rx ? ` rx="${s.rx}"` : ''}${s.ry ? ` ry="${s.ry}"` : ''} fill="${fillAttr}" stroke="${strokeAttr}"${extra}${tfAttr}${opAttr}/>`;
        case 'polygon':
          return `<polygon points="${escAttr(s.points)}" fill="${fillAttr}" stroke="${strokeAttr}"${extra}${tfAttr}${opAttr}/>`;
        case 'line':
          return `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" fill="none" stroke="${strokeAttr}"${extra}${tfAttr}${opAttr}/>`;
        case 'star':
          return `<polygon points="${starPolygonPoints(s.cx, s.cy, s.outer, s.inner, s.tips)}" fill="${fillAttr}" stroke="${strokeAttr}"${extra}${tfAttr}${opAttr}/>`;
        case 'sparkle':
          return `<path d="${sparklePath(s.cx, s.cy, s.r)}" fill="${fillAttr}" stroke="${strokeAttr}"${extra}${tfAttr}${opAttr}/>`;
        default:
          return '';
      }
    };

    if (hasFill) {
      curFill.push(buildTag(fillVal, 'none'));
      if (!s.skipInSilhouette) {
        rimEls.push(buildTag(DIE_CUT_CARDSTOCK, DIE_CUT_CARDSTOCK, ` stroke-width="5.8"${capAttr}${joinAttr}`));
      }
    }

    if (hasStroke) {
      const isInkStroke = s.stroke === 'stroke' || strokeVal.toLowerCase() === STORYBOOK_INK.toLowerCase() || strokeVal.toLowerCase() === '#231a16';
      const targetList = isInkStroke ? curInk : curFill;
      const tunedSw = isInkStroke ? +(strokeW * 0.82).toFixed(2) : strokeW;
      targetList.push(buildTag('none', strokeVal, ` stroke-width="${tunedSw}"${capAttr}${joinAttr}`));
      // Exclude delicate whiskers / interior fine lines (<= 1.6u) from Pass-0 die-cut cardstock rim to prevent jagged notches
      if (!s.skipInSilhouette && isInkStroke && strokeW > 1.6) {
        rimEls.push(buildTag('none', DIE_CUT_CARDSTOCK, ` stroke-width="${(tunedSw + 5.8).toFixed(2)}"${capAttr}${joinAttr}`));
      }
    }
  }

  for (const list of shapesList) {
    if (!Array.isArray(list)) continue;
    for (const shape of list) emitShape(shape);
    flushLayer();
  }

  if (opts.includeFacePreview) {
    const eyes = character.sockets.eyes;
    const mouth = character.sockets.mouth;
    const leftX = eyes.x - eyes.eyeSpan / 2;
    const rightX = eyes.x + eyes.eyeSpan / 2;
    const r = Math.min(3.6, (eyes.eyeRadius ?? 4.5) * 0.78);
    const cheekY = eyes.y + 5.4;
    curFill.push(
      `<ellipse cx="${(leftX - 4.2).toFixed(1)}" cy="${cheekY.toFixed(1)}" rx="4.4" ry="2.7" fill="${palette.cheek}" opacity="0.52"/>`,
      `<ellipse cx="${(rightX + 4.2).toFixed(1)}" cy="${cheekY.toFixed(1)}" rx="4.4" ry="2.7" fill="${palette.cheek}" opacity="0.52"/>`
    );
    curInk.push(
      `<circle cx="${leftX.toFixed(1)}" cy="${eyes.y.toFixed(1)}" r="${r.toFixed(2)}" fill="${STORYBOOK_INK}"/>`,
      `<circle cx="${(leftX - r * 0.28).toFixed(1)}" cy="${(eyes.y - r * 0.28).toFixed(1)}" r="${(r * 0.34).toFixed(2)}" fill="#FFFDF7"/>`,
      `<circle cx="${rightX.toFixed(1)}" cy="${eyes.y.toFixed(1)}" r="${r.toFixed(2)}" fill="${STORYBOOK_INK}"/>`,
      `<circle cx="${(rightX - r * 0.28).toFixed(1)}" cy="${(eyes.y - r * 0.28).toFixed(1)}" r="${(r * 0.34).toFixed(2)}" fill="#FFFDF7"/>`,
      `<path d="M ${(mouth.x - 4.2).toFixed(1)} ${(mouth.y - 0.6).toFixed(1)} Q ${(mouth.x - 2.1).toFixed(1)} ${(mouth.y + 2.4).toFixed(1)} ${mouth.x.toFixed(1)} ${(mouth.y + 0.2).toFixed(1)} Q ${(mouth.x + 2.1).toFixed(1)} ${(mouth.y + 2.4).toFixed(1)} ${(mouth.x + 4.2).toFixed(1)} ${(mouth.y - 0.6).toFixed(1)}" fill="none" stroke="${STORYBOOK_INK}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`
    );
    flushLayer();
  }

  return {
    key: partKey,
    defs: defs.join(''),
    layers,
    rimSvg: rimEls.join(''),
    shadowColor: palette.shadow,
  };
}

function resolvePartShapes(content, ctx) {
  if (!content) return [];
  if (typeof content === 'function') {
    const out = content(ctx);
    return Array.isArray(out) ? out : [];
  }
  return Array.isArray(content) ? content : [];
}

function buildFighterPartsFromDef(character, biome, includeRim) {
  const palette = gradePalette(character.palette, biome);
  const p = character.parts;
  const ctx = { palette, sockets: character.sockets, emotion: 'neutral', healthState: 'pristine', silhouette: false };
  const s = part => resolvePartShapes(part, ctx);
  const frondsBack = (p.earFrondsBack || []).flatMap(f => f.shapes || []);
  const frondsFront = (p.earFrondsFront || []).flatMap(f => f.shapes || []);
  const headAll = [s(p.head), s(p.markings), s(p.snoutOrBeak), s(p.beakLower), s(p.beakUpper), s(p.snoutOverlay)];
  const earsAll = [frondsBack, s(p.earBack), frondsFront, s(p.earFront)];

  const partSpecs = [
    {
      key: 'composite',
      label: 'Full Hero (Die-Cut)',
      rim: includeRim,
      face: true,
      lists: [
        s(p.tail), s(p.legBack), s(p.legFront), s(p.armBack), s(p.forearmBack),
        s(p.torsoBase), ...earsAll, ...headAll, s(p.armFront), s(p.forearmFront),
      ],
    },
    { key: 'head', label: 'Head + Markings', rim: false, face: false, lists: headAll },
    { key: 'ears', label: 'Ears & Fronds', rim: false, face: false, lists: earsAll },
    { key: 'torso', label: 'Torso (Front)', rim: false, face: false, lists: [s(p.torsoBase)] },
    { key: 'tail', label: 'Tail', rim: false, face: false, lists: [s(p.tail)] },
    { key: 'legs', label: 'Legs (L+R)', rim: false, face: false, lists: [s(p.legBack), s(p.legFront)] },
    { key: 'arm_back', label: 'Back Arm', rim: false, face: false, lists: [s(p.armBack), s(p.forearmBack)] },
    { key: 'arm_front', label: 'Front Arm', rim: false, face: false, lists: [s(p.armFront), s(p.forearmFront)] },
  ];

  return partSpecs.map(spec => ({
    ...buildPartSvgPayload(character, palette, spec.key, spec.lists, { includeFacePreview: spec.face }),
    label: spec.label,
    withRim: spec.rim,
  }));
}

async function extractLiveRigSvgFromStudio(browser, baseUrl, fighterId) {
  const page = await browser.newPage({ viewport: { width: 420, height: 420 } });
  const url = `${baseUrl.replace(/\/$/, '')}/dev/rig-studio?stage=1&char=${fighterId}&mode=idle&bare=1&size=260&controls=0&label=0&shadow=0&bg=transparent`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="rig-studio-stage-rig"] svg', { timeout: 20000 });
  await page.waitForTimeout(350);
  const extracted = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="rig-studio-stage-rig"]');
    if (!root) return null;
    const svgs = [...root.querySelectorAll('svg')];
    const parts = svgs.map((svg, idx) => ({
      idx,
      viewBox: svg.getAttribute('viewBox') || '0 0 100 100',
      inner: svg.innerHTML,
    }));
    return { count: parts.length, parts };
  });
  await page.close();
  return extracted;
}

/* -------------------------------------------------------------------------- */
/* Playwright Chromium Watercolor Paper Shader + WebP Sheet & QA Synthesizer  */
/* -------------------------------------------------------------------------- */

function buildBakerHtml() {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><style>
  html, body { margin: 0; padding: 0; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
</style></head>
<body><div id="mount"></div></body>
</html>`;
}

async function runPlaywrightBake(payload) {
  const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
  try {
    let liveLayerCount = 0;
    let liveCompositeInner = null;
    if (payload.liveUrl) {
      const live = await extractLiveRigSvgFromStudio(browser, payload.liveUrl, payload.fighterId);
      if (live && live.parts.length > 0) {
        liveLayerCount = live.count;
        liveCompositeInner = live.parts.map(p => `<g>${p.inner}</g>`).join('');
      }
    }

    const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
    await page.setContent(buildBakerHtml(), { waitUntil: 'load' });

    const result = await page.evaluate(async cfg => {
      const loadImage = src => new Promise((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to decode embedded image/SVG'));
        img.src = src;
      });

      const svgToDataUrl = svgMarkup =>
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

      const paperImg = cfg.paperDataUri ? await loadImage(cfg.paperDataUri) : null;

      // Deterministic PRNG for procedural 300gsm cold-press cellulose tooth & granulation
      function makeRng(seed) {
        let s = (seed >>> 0) || 1;
        return () => {
          s = (s + 0x6d2b79f5) | 0;
          let t = Math.imul(s ^ (s >>> 15), 1 | s);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }

      // Synthesize a seamless 256x256 cold-press paper bump + fiber texture tile
      function buildColdPressPaperTile(seed) {
        const s = 256;
        const c = document.createElement('canvas');
        c.width = s;
        c.height = s;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#F7F1E3';
        ctx.fillRect(0, 0, s, s);
        if (paperImg) {
          ctx.globalAlpha = 0.72;
          ctx.drawImage(paperImg, 0, 0, s, s);
          ctx.globalAlpha = 1;
        }
        const imgData = ctx.getImageData(0, 0, s, s);
        const d = imgData.data;
        const rng = makeRng(seed * 911 + 17);
        // Low-frequency cold-press dimple field (64x64 grid bilinear upsampled)
        const g = 64;
        const grid = new Float32Array(g * g);
        for (let i = 0; i < grid.length; i++) grid[i] = rng() * 2 - 1;

        for (let y = 0; y < s; y++) {
          const gy = (y / s) * g;
          const y0 = Math.floor(gy) % g;
          const y1 = (y0 + 1) % g;
          const fy = gy - Math.floor(gy);
          for (let x = 0; x < s; x++) {
            const gx = (x / s) * g;
            const x0 = Math.floor(gx) % g;
            const x1 = (x0 + 1) % g;
            const fx = gx - Math.floor(gx);
            const a = grid[y0 * g + x0] * (1 - fx) + grid[y0 * g + x1] * fx;
            const b = grid[y1 * g + x0] * (1 - fx) + grid[y1 * g + x1] * fx;
            const dimple = (a * (1 - fy) + b * fy) * 14;
            const micro = (rng() - 0.5) * 9;
            const delta = dimple + micro;
            const idx = (y * s + x) * 4;
            d[idx]     = Math.max(200, Math.min(255, d[idx] + delta));
            d[idx + 1] = Math.max(194, Math.min(252, d[idx + 1] + delta * 0.98));
            d[idx + 2] = Math.max(182, Math.min(244, d[idx + 2] + delta * 0.94));
            d[idx + 3] = 255;
          }
        }
        ctx.putImageData(imgData, 0, 0);

        // Subtle warm cotton pulp fibers
        ctx.strokeStyle = 'rgba(138, 108, 76, 0.14)';
        ctx.lineWidth = 0.8;
        for (let i = 0; i < 95; i++) {
          const x = rng() * s;
          const y = rng() * s;
          const len = 4 + rng() * 11;
          const ang = rng() * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(
            x + Math.cos(ang + 0.4) * len * 0.5,
            y + Math.sin(ang + 0.4) * len * 0.5,
            x + Math.cos(ang) * len,
            y + Math.sin(ang) * len
          );
          ctx.stroke();
        }
        return c;
      }

      const paperTile = buildColdPressPaperTile(cfg.seed);

      // Build raw vector SVG markup (no filters) for Before comparison
      function makeRawSvg(part) {
        if (part.key === 'composite' && cfg.liveCompositeInner) {
          return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 116 116" width="512" height="512">${cfg.liveCompositeInner}</svg>`;
        }
        const body = (part.layers || []).map(l => `${l.fillSvg}${l.inkSvg}`).join('');
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 116 116" width="512" height="512">` +
          `<defs>${part.defs}</defs>` +
          `<g>${body}</g>` +
        `</svg>`;
      }

      // Build procedural watercolor-paper SVG markup with pigment pooling + wet wobble + dry-brush ink
      function makeWatercolorSvg(part, seed) {
        const fFill = `wcFill_${part.key}`;
        const fInk = `wcInk_${part.key}`;
        const fRim = `wcRim_${part.key}`;
        const rimGroup = part.withRim && part.rimSvg
          ? `<g filter="url(#${fRim})">` +
              `<g transform="translate(0.9, 1.5)" opacity="0.96">${part.rimSvg.replaceAll(cfg.dieCutCardstock, cfg.dieCutKraftEdge)}</g>` +
              `<g>${part.rimSvg}</g>` +
            `</g>`
          : '';
        const layerMarkup = (part.key === 'composite' && cfg.liveCompositeInner)
          ? `<g filter="url(#${fFill})">${cfg.liveCompositeInner}</g>`
          : (part.layers || []).map(l =>
              `<g>` +
                (l.fillSvg ? `<g filter="url(#${fFill})">${l.fillSvg}</g>` : '') +
                (l.inkSvg ? `<g filter="url(#${fInk})">${l.inkSvg}</g>` : '') +
              `</g>`
            ).join('');
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 116 116" width="512" height="512">` +
          `<defs>` +
            `${part.defs}` +
            // Die-cut paper silhouette deckle softening
            `<filter id="${fRim}" x="-18%" y="-18%" width="136%" height="136%" color-interpolation-filters="sRGB">` +
              `<feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="${seed + 3}" result="rNoise"/>` +
              `<feDisplacementMap in="SourceGraphic" in2="rNoise" scale="0.75" xChannelSelector="R" yChannelSelector="G"/>` +
            `</filter>` +
            // Watercolor fill: wet-edge displacement + interior pigment edge pooling + wash granulation
            `<filter id="${fFill}" x="-16%" y="-16%" width="132%" height="132%" color-interpolation-filters="sRGB">` +
              `<feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="3" seed="${seed}" result="wetNoise"/>` +
              `<feDisplacementMap in="SourceGraphic" in2="wetNoise" scale="1.55" xChannelSelector="R" yChannelSelector="G" result="wobbled"/>` +
              // Erode alpha to isolate the wet drying perimeter ring where watercolor pigment pools
              `<feMorphology in="wobbled" operator="erode" radius="0.85" result="innerCore"/>` +
              `<feGaussianBlur in="innerCore" stdDeviation="0.95" result="softCore"/>` +
              `<feComposite in="wobbled" in2="softCore" operator="out" result="edgeRing"/>` +
              `<feFlood flood-color="${part.shadowColor || '#7A5432'}" flood-opacity="0.34" result="poolTint"/>` +
              `<feComposite in="poolTint" in2="edgeRing" operator="in" result="pooledColor"/>` +
              `<feMerge result="withPool"><feMergeNode in="wobbled"/><feMergeNode in="pooledColor"/></feMerge>` +
              // Soft watercolor granulation variation across interior wash
              `<feTurbulence type="fractalNoise" baseFrequency="0.075" numOctaves="3" seed="${seed + 41}" result="gran"/>` +
              `<feColorMatrix in="gran" type="matrix" values="0.14 0 0 0 0.88  0 0.13 0 0 0.87  0 0 0.12 0 0.85  0 0 0 1 0" result="granSoft"/>` +
              `<feBlend in="withPool" in2="granSoft" mode="multiply" result="granulated"/>` +
              `<feComposite in="granulated" in2="wobbled" operator="in"/>` +
            `</filter>` +
            // Dry-brush espresso ink: subtle organic pen wobble + cold-press nib tooth
            `<filter id="${fInk}" x="-16%" y="-16%" width="132%" height="132%" color-interpolation-filters="sRGB">` +
              `<feTurbulence type="fractalNoise" baseFrequency="0.068 0.048" numOctaves="3" seed="${seed + 97}" result="nibNoise"/>` +
              `<feDisplacementMap in="SourceGraphic" in2="nibNoise" scale="1.25" xChannelSelector="R" yChannelSelector="G" result="inkWobble"/>` +
              `<feTurbulence type="fractalNoise" baseFrequency="0.28" numOctaves="2" seed="${seed + 131}" result="tooth"/>` +
              `<feColorMatrix in="tooth" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.34 0.78" result="toothAlpha"/>` +
              `<feComposite in="inkWobble" in2="toothAlpha" operator="in"/>` +
            `</filter>` +
          `</defs>` +
          `${rimGroup}` +
          `${layerMarkup}` +
        `</svg>`;
      }

      // Render a part onto a target px canvas and embed physical cold-press paper tooth strictly inside alpha
      async function renderPartCanvas(svgMarkup, sizePx, applyPaperTooth) {
        const c = document.createElement('canvas');
        c.width = sizePx;
        c.height = sizePx;
        const ctx = c.getContext('2d');
        const img = await loadImage(svgToDataUrl(svgMarkup));
        ctx.clearRect(0, 0, sizePx, sizePx);
        ctx.drawImage(img, 0, 0, sizePx, sizePx);

        if (applyPaperTooth) {
          const pCanvas = document.createElement('canvas');
          pCanvas.width = sizePx;
          pCanvas.height = sizePx;
          const pCtx = pCanvas.getContext('2d');
          const pat = pCtx.createPattern(paperTile, 'repeat');
          pCtx.fillStyle = pat;
          pCtx.fillRect(0, 0, sizePx, sizePx);

          const src = ctx.getImageData(0, 0, sizePx, sizePx);
          const pap = pCtx.getImageData(0, 0, sizePx, sizePx);
          const sd = src.data;
          const pd = pap.data;
          // Multiply physical paper tooth gently into painted pixels while preserving 100% crisp alpha
          const strength = 0.56;
          for (let i = 0; i < sd.length; i += 4) {
            if (sd[i + 3] === 0) continue;
            const pr = pd[i] / 255;
            const pg = pd[i + 1] / 255;
            const pb = pd[i + 2] / 255;
            sd[i]     = Math.round(sd[i]     * (1 - strength + strength * pr));
            sd[i + 1] = Math.round(sd[i + 1] * (1 - strength + strength * pg));
            sd[i + 2] = Math.round(sd[i + 2] * (1 - strength + strength * pb));
          }
          ctx.putImageData(src, 0, 0);
        }

        // Measure non-transparent alpha coverage
        const px = ctx.getImageData(0, 0, sizePx, sizePx).data;
        let opaque = 0;
        for (let i = 3; i < px.length; i += 4) if (px[i] > 16) opaque++;
        const alphaCoveragePct = Math.round((opaque / (sizePx * sizePx)) * 1000) / 10;
        return { canvas: c, alphaCoveragePct };
      }

      const tileSize = cfg.tileSize;
      const heroSize = 512;
      const cols = 4;
      const rows = 2;

      const sheetCanvas = document.createElement('canvas');
      sheetCanvas.width = tileSize * cols;
      sheetCanvas.height = tileSize * rows;
      const sheetCtx = sheetCanvas.getContext('2d');

      const bakedTiles = [];
      const partManifest = [];

      for (let idx = 0; idx < cfg.parts.length; idx++) {
        const part = cfg.parts[idx];
        const svg = makeWatercolorSvg(part, cfg.seed + idx * 13);
        const { canvas, alphaCoveragePct } = await renderPartCanvas(svg, tileSize, true);
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        sheetCtx.drawImage(canvas, col * tileSize, row * tileSize);
        bakedTiles.push({ key: part.key, label: part.label, canvas, alphaCoveragePct });
        partManifest.push({
          key: part.key,
          label: part.label,
          x: col * tileSize,
          y: row * tileSize,
          width: tileSize,
          height: tileSize,
          alphaCoveragePct,
        });
      }

      // Render high-res 512x512 Raw vs Baked composite hero for standalone export & QA sheet
      const compositePart = cfg.parts[0];
      const rawHero = await renderPartCanvas(makeRawSvg(compositePart), heroSize, false);
      const bakedHero = await renderPartCanvas(makeWatercolorSvg(compositePart, cfg.seed), heroSize, true);

      // Build Dark-Checkerboard QA Preview Sheet (1280 x 980)
      const qaW = 1280;
      const qaH = 980;
      const qaCanvas = document.createElement('canvas');
      qaCanvas.width = qaW;
      qaCanvas.height = qaH;
      const q = qaCanvas.getContext('2d');

      // Dark studio checkerboard background
      const sq = 16;
      for (let y = 0; y < qaH; y += sq) {
        for (let x = 0; x < qaW; x += sq) {
          q.fillStyle = ((x / sq + y / sq) & 1) === 0 ? '#1B2230' : '#252E40';
          q.fillRect(x, y, sq, sq);
        }
      }

      // Top header bar
      q.fillStyle = '#101622';
      q.fillRect(0, 0, qaW, 64);
      q.fillStyle = '#F5B82E';
      q.fillRect(0, 62, qaW, 2);
      q.fillStyle = '#FDFBF7';
      q.font = '900 20px -apple-system, BlinkMacSystemFont, sans-serif';
      q.fillText(`WAY 8 WATERCOLOR-PAPER PART BAKER · ${cfg.fighterName.toUpperCase()}`, 24, 30);
      q.fillStyle = '#94A3B8';
      q.font = '700 12px monospace';
      q.fillText(
        `BIOME: ${cfg.biomeLabel} (${Math.round(cfg.biomeMix * 100)}% grade) · SEED: ${cfg.seed} · SHEET: ${sheetCanvas.width}x${sheetCanvas.height} RGBA WebP · SOURCE: ${cfg.sourceMode} · 0 KB PROD DELTA`,
        24,
        50
      );

      // Helper for QA card boxes
      function drawQaFrame(x, y, w, h, title, subtitle) {
        q.strokeStyle = 'rgba(253, 251, 247, 0.24)';
        q.lineWidth = 1.5;
        q.strokeRect(x, y, w, h);
        q.fillStyle = 'rgba(16, 22, 34, 0.86)';
        q.fillRect(x, y, w, 28);
        q.fillStyle = '#FDFBF7';
        q.font = '800 12px monospace';
        q.fillText(title, x + 10, y + 18);
        if (subtitle) {
          q.fillStyle = '#94A3B8';
          q.font = '700 11px monospace';
          q.fillText(subtitle, x + w - q.measureText(subtitle).width - 10, y + 18);
        }
      }

      // Row 1: Before (Raw Vector) | After (Watercolor Paper Bake) | 3x Edge Zoom | 48px Combat Scale
      const topY = 82;
      const topH = 340;
      drawQaFrame(24, topY, 300, topH, '1. BEFORE · VECTOR', 'flat fill');
      q.drawImage(rawHero.canvas, 34, topY + 34, 280, 280);

      drawQaFrame(340, topY, 300, topH, '2. AFTER · PAPER BAKE', 'die-cut + pool');
      q.drawImage(bakedHero.canvas, 350, topY + 34, 280, 280);

      drawQaFrame(656, topY, 300, topH, '3. 3x EDGE ZOOM', 'tooth + dry-ink');
      q.imageSmoothingEnabled = true;
      // Crop upper-left ear/crown/cheek area (where sunlight, ear contour, paper tooth & rim meet)
      q.drawImage(bakedHero.canvas, 96, 86, 150, 150, 666, topY + 34, 280, 280);

      drawQaFrame(972, topY, 284, topH, '4. 48px COMBAT', cfg.biomeLabel);
      // Mini biome backdrop preview box
      const stageX = 996, stageY = topY + 66, stageW = 236, stageH = 104;
      q.fillStyle = cfg.biomeSkyHex;
      q.fillRect(stageX, stageY, stageW, stageH * 0.62);
      q.fillStyle = cfg.biomeGroundHex;
      q.fillRect(stageX, stageY + stageH * 0.62, stageW, stageH * 0.38);
      q.strokeStyle = '#342119';
      q.lineWidth = 2;
      q.strokeRect(stageX, stageY, stageW, stageH);
      q.drawImage(rawHero.canvas, stageX + 34, stageY + 42, 48, 48);
      q.drawImage(bakedHero.canvas, stageX + 150, stageY + 42, 48, 48);
      q.fillStyle = '#342119';
      q.font = '800 10px monospace';
      q.fillText('RAW 48px', stageX + 32, stageY + 20);
      q.fillText('BAKED 48px', stageX + 144, stageY + 20);
      // Also draw 48px baked directly on dark checkerboard below to verify zero white/black fringe
      q.drawImage(bakedHero.canvas, stageX + 94, stageY + 136, 48, 48);
      q.fillStyle = '#CBD5E1';
      q.font = '700 11px monospace';
      q.fillText('48px alpha check (dark bg)', stageX + 34, stageY + 204);

      // Row 2: All 8 isolated RGBA baked parts on dark checkerboard
      const gridY = 444;
      q.fillStyle = '#FDFBF7';
      q.font = '800 13px monospace';
      q.fillText(`PACKED 4x2 RGBA PART SHEET (${sheetCanvas.width}x${sheetCanvas.height}px · 8 ISOLATED RIG LAYERS ON DARK CHECKERBOARD)`, 24, gridY);

      const cellW = 296;
      const cellH = 244;
      const gapX = 16;
      const gapY = 16;
      for (let i = 0; i < bakedTiles.length; i++) {
        const col = i % 4;
        const row = Math.floor(i / 4);
        const cx = 24 + col * (cellW + gapX);
        const cy = gridY + 14 + row * (cellH + gapY);
        const tile = bakedTiles[i];
        drawQaFrame(cx, cy, cellW, cellH, `${i + 1}. ${tile.key}`, `${tile.alphaCoveragePct}% alpha`);
        q.drawImage(tile.canvas, cx + 48, cy + 34, 200, 200);
      }

      const webpQ = Math.max(0.1, Math.min(1, cfg.quality / 100));
      return {
        sheetWebpDataUrl: sheetCanvas.toDataURL('image/webp', webpQ),
        heroWebpDataUrl: bakedHero.canvas.toDataURL('image/webp', webpQ),
        qaPngDataUrl: qaCanvas.toDataURL('image/png'),
        qaWebpDataUrl: qaCanvas.toDataURL('image/webp', webpQ),
        sheetDims: { width: sheetCanvas.width, height: sheetCanvas.height },
        heroDims: { width: heroSize, height: heroSize },
        qaDims: { width: qaW, height: qaH },
        parts: partManifest,
      };
    }, {
      ...payload,
      dieCutCardstock: DIE_CUT_CARDSTOCK,
      dieCutKraftEdge: DIE_CUT_KRAFT_EDGE,
      liveLayerCount,
      liveCompositeInner,
      sourceMode: liveLayerCount > 0 ? `live-rig-studio (${liveLayerCount} SVGs)` : 'ts-harness',
    });

    return { ...result, liveLayerCount };
  } finally {
    await browser.close();
  }
}

function writeDataUrl(filePath, dataUrl) {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error(`Invalid data URL for ${filePath}`);
  const buf = Buffer.from(dataUrl.slice(comma + 1), 'base64');
  fs.writeFileSync(filePath, buf);
  return buf.length;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }
  if (args.list) {
    console.log('Supported fighters:');
    for (const [id, camel] of Object.entries(FIGHTER_FILES)) {
      console.log(`  ${id.padEnd(18)} (${camel})`);
    }
    return;
  }

  const fighterId = resolveFighterId(args.fighter || args._[0] || 'orangeTabby');
  const outDir = path.resolve(String(args.out || '/tmp/paper-bake-preview'));
  const tileSize = Math.max(64, Math.min(1024, Number(args.size) || 256));
  const seed = Number.isFinite(Number(args.seed)) ? Math.round(Number(args.seed)) : 42;
  const quality = Math.max(10, Math.min(100, Number(args.quality) || 90));
  const biomeKey = String(args.biome || 'meadow').toLowerCase();
  const biome = BIOME_PRESETS[biomeKey];
  if (!biome) {
    throw new Error(`Unknown biome "${biomeKey}". Choose one of: ${Object.keys(BIOME_PRESETS).join(', ')}`);
  }
  const includeRim = !args['no-rim'];
  const liveUrl = typeof args.url === 'string' ? args.url : null;

  const character = loadCharacterDef(fighterId);
  const parts = buildFighterPartsFromDef(character, biome, includeRim);

  const paperPath = path.join(REPO_ROOT, 'assets', 'textures', 'paper-cream.webp');
  const paperDataUri = fs.existsSync(paperPath)
    ? `data:image/webp;base64,${fs.readFileSync(paperPath).toString('base64')}`
    : null;

  fs.mkdirSync(outDir, { recursive: true });
  const baked = await runPlaywrightBake({
    fighterId,
    fighterName: character.name,
    biomeId: biomeKey,
    biomeLabel: biome.label,
    biomeMix: biome.ambientMix,
    biomeSkyHex: biome.skyHex,
    biomeGroundHex: biome.groundHex,
    tileSize,
    seed,
    quality,
    parts,
    paperDataUri,
    liveUrl,
  });

  const slug = fighterId.replace(/_/g, '-');
  const sheetPath = path.join(outDir, `${slug}-paper-parts.webp`);
  const heroPath = path.join(outDir, `${slug}-hero-baked.webp`);
  const qaPngPath = path.join(outDir, `${slug}-qa-checkerboard.png`);
  const qaWebpPath = path.join(outDir, `${slug}-qa-checkerboard.webp`);
  const manifestPath = path.join(outDir, `${slug}-manifest.json`);

  const sheetBytes = writeDataUrl(sheetPath, baked.sheetWebpDataUrl);
  const heroBytes = writeDataUrl(heroPath, baked.heroWebpDataUrl);
  const qaPngBytes = writeDataUrl(qaPngPath, baked.qaPngDataUrl);
  const qaWebpBytes = writeDataUrl(qaWebpPath, baked.qaWebpDataUrl);

  const manifest = {
    schema: 'trioevo-way8-watercolor-part-sheet/v1',
    devOnly: true,
    prodBundleDeltaBytes: 0,
    fighterId,
    fighterName: character.name,
    biomeId: biomeKey,
    seed,
    quality,
    includeRim,
    sourceMode: baked.liveLayerCount > 0 ? 'live-rig-studio' : 'ts-harness',
    sheet: { file: path.basename(sheetPath), ...baked.sheetDims, bytes: sheetBytes },
    hero: { file: path.basename(heroPath), ...baked.heroDims, bytes: heroBytes },
    qa: { png: path.basename(qaPngPath), webp: path.basename(qaWebpPath), ...baked.qaDims, pngBytes: qaPngBytes, webpBytes: qaWebpBytes },
    parts: baked.parts,
  };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const kb = n => `${(n / 1024).toFixed(1)} KB`;
  console.log(`✓ Baked Way 8 watercolor-paper parts for ${character.name} (${fighterId}) [${biome.label}, seed=${seed}]`);
  console.log(`  - Part sheet (4x2 RGBA WebP): ${sheetPath} (${baked.sheetDims.width}x${baked.sheetDims.height}, ${kb(sheetBytes)})`);
  console.log(`  - Hero composite (RGBA WebP): ${heroPath} (${baked.heroDims.width}x${baked.heroDims.height}, ${kb(heroBytes)})`);
  console.log(`  - Dark-checkerboard QA (PNG): ${qaPngPath} (${baked.qaDims.width}x${baked.qaDims.height}, ${kb(qaPngBytes)})`);
  console.log(`  - Dark-checkerboard QA (WebP): ${qaWebpPath} (${kb(qaWebpBytes)})`);
  console.log(`  - Manifest JSON:              ${manifestPath}`);
}

main().catch(err => {
  console.error(`✗ bake-paper-parts failed: ${err?.message || err}`);
  process.exit(1);
});
