#!/usr/bin/env node
/**
 * CrazyGames Automated Build & Submission Validator (`scripts/crazygames/validate.mjs`)
 *
 * Validates `dist-crazygames/` AND `dist-crazygames-submission/trioevo-crazygames.zip`:
 *   - `index.html` at ZIP root (no wrapper directory, no `.DS_Store`/`__MACOSX`)
 *   - File count <= 1,500
 *   - Total unzipped size <= 250 MB and initial entry bundle <= 20 MB (Mobile Homepage cap)
 *   - Zero forbidden root-relative `/_expo/`, `/assets/`, `/manifest.json`, `/favicon.ico`,
 *     `/icons/apple-touch-icon.png` in HTML/CSS/JS, and zero `/about`, `/guide`, `/privacy`,
 *     `/support` in HTML/CSS (or clickable links in HTML)
 *   - `https://sdk.crazygames.com/crazygames-sdk-v3.js` present in `<head>` before any game scripts
 *   - Inline subpath History guard + packed asset resolver present in `<head>`
 *   - `cg-packs/manifest.js` & binary `.pack` slice integrity (valid RIFF/WEBP headers & bounds)
 *   - Zero leaked `public/` files (`_headers`, `robots.txt`, `sitemap.xml`, etc.) or `app/dev` routes
 *   - Optional `--check-assets`: validates `store-assets/crazygames/` PNG covers (`1920x1080`,
 *     `800x1200`, `800x800`) and MP4 hover previews (`15-20s`, muted, `<= 50 MB`)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist-crazygames');
const ZIP_PATH = path.join(ROOT, 'dist-crazygames-submission', 'trioevo-crazygames.zip');
const STORE_ASSETS_DIR = path.join(ROOT, 'store-assets', 'crazygames');

const CHECK_ASSETS = process.argv.includes('--check-assets');
const STRICT_JS_ROUTES = process.argv.includes('--strict-js-routes');

const MAX_FILES = 1500;
const MAX_UNZIPPED_BYTES = 250 * 1024 * 1024;
const MAX_INITIAL_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const FORBIDDEN_TOP_LEVEL = [
  '_headers',
  '.assetsignore',
  'manifest.json',
  'robots.txt',
  'sitemap.xml',
  'link-card.jpg',
  'privacy.html',
  'support.html',
  'about',
  'guide',
  'icons',
  'colorblind-friendly-card-puzzle',
  'games-like-balatro',
  'pattern-matching-roguelike',
  '_sitemap.html',
  'feedback.html',
  '+not-found.html',
  'dev',
];

const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);
const check = (cond, msg) => {
  if (!cond) fail(msg);
};

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validateDistAndZip() {
  if (!fs.existsSync(DIST_DIR)) {
    fail(`Missing build output directory: ${path.relative(ROOT, DIST_DIR)}/ (run node scripts/crazygames/build.mjs first)`);
    return;
  }
  if (!fs.existsSync(ZIP_PATH)) {
    fail(`Missing submission ZIP: ${path.relative(ROOT, ZIP_PATH)} (run node scripts/crazygames/build.mjs first)`);
    return;
  }

  // 1. Inspect dist-crazygames/ files and size
  const distFiles = walkFiles(DIST_DIR);
  const distRelFiles = distFiles.map((f) => path.relative(DIST_DIR, f).split(path.sep).join('/'));
  const totalUnzipped = distFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);
  const zipSize = fs.statSync(ZIP_PATH).size;

  check(distRelFiles.includes('index.html'), 'dist-crazygames/index.html is missing');
  check(distFiles.length <= MAX_FILES, `dist-crazygames/ has ${distFiles.length} files (exceeds CrazyGames limit of ${MAX_FILES})`);
  check(
    totalUnzipped <= MAX_UNZIPPED_BYTES,
    `dist-crazygames/ total unzipped size is ${formatMB(totalUnzipped)} (exceeds 250 MB cap)`
  );

  // 2. Inspect ZIP entries via `unzip -Z1`
  let zipEntries = [];
  try {
    const raw = execFileSync('unzip', ['-Z1', ZIP_PATH], { encoding: 'utf8' });
    zipEntries = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.endsWith('/'));
  } catch (err) {
    fail(`Failed to inspect ZIP archive (${ZIP_PATH}): ${String(err)}`);
  }

  if (zipEntries.length > 0) {
    check(zipEntries.includes('index.html'), 'index.html MUST be at the ZIP root (no wrapper directory)');
    const nestedIndex = zipEntries.filter((e) => e !== 'index.html' && e.endsWith('/index.html'));
    check(nestedIndex.length === 0, `Found unexpected nested index.html in ZIP: ${nestedIndex.join(', ')}`);
    check(zipEntries.length <= MAX_FILES, `ZIP contains ${zipEntries.length} files (exceeds CrazyGames limit of ${MAX_FILES})`);
    const junk = zipEntries.filter((e) => e.includes('__MACOSX') || path.basename(e) === '.DS_Store');
    check(junk.length === 0, `ZIP contains OS junk files: ${junk.slice(0, 5).join(', ')}`);
  }

  // 3. Check zero leaked public/ files or dev/ routes
  for (const forbidden of FORBIDDEN_TOP_LEVEL) {
    const full = path.join(DIST_DIR, forbidden);
    check(!fs.existsSync(full), `Leaked forbidden public/non-entry path in dist-crazygames/: ${forbidden}`);
  }
  const leakedDevFiles = distRelFiles.filter((rel) => /(^|\/)dev\//.test(rel));
  check(leakedDevFiles.length === 0, `Leaked app/dev files in build: ${leakedDevFiles.join(', ')}`);

  // 4. Inspect index.html: SDK tag order, bootstrap guard, relative scripts, initial bundle size
  const indexPath = path.join(DIST_DIR, 'index.html');
  let initialUncompressed = 0;
  let initialGzipped = 0;
  if (fs.existsSync(indexPath)) {
    const html = fs.readFileSync(indexPath, 'utf8');
    const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html);
    check(Boolean(headMatch), 'index.html is missing <head>...</head>');
    if (headMatch) {
      const head = headMatch[1];
      const sdkIdx = head.indexOf(SDK_URL);
      check(sdkIdx !== -1, `index.html <head> is missing CrazyGames SDK v3 script (${SDK_URL})`);

      // Verify SDK appears before any game/bootstrap/expo scripts in <head> and <body>
      const fullSdkIdx = html.indexOf(SDK_URL);
      const firstGameScriptIdx = html.search(/<script\b[^>]*(?:cg-runtime-bootstrap|cg-packs\/|_expo\/)/i);
      check(
        fullSdkIdx !== -1 && (firstGameScriptIdx === -1 || fullSdkIdx < firstGameScriptIdx),
        `CrazyGames SDK script (${SDK_URL}) MUST appear in <head> BEFORE any game/bootstrap scripts`
      );
      check(head.includes('cg-runtime-bootstrap'), 'index.html <head> is missing inline #cg-runtime-bootstrap subpath/pack script');
      check(head.includes('__CG_BASE_URL__') && head.includes('__CG_REGISTER_PACKS__'), 'index.html bootstrap is missing subpath guard or pack resolver hooks');
    }

    // Verify all referenced relative scripts/stylesheets exist and compute initial entry bundle size
    const bootFiles = new Set(['index.html']);
    for (const m of html.matchAll(/(?:href|src)=["']\.\/([^"']+)["']/g)) {
      const rel = m[1];
      const abs = path.join(DIST_DIR, rel);
      check(fs.existsSync(abs), `index.html references missing relative file: ./${rel}`);
      if (fs.existsSync(abs)) bootFiles.add(rel);
    }
    for (const rel of bootFiles) {
      const buf = fs.readFileSync(path.join(DIST_DIR, rel));
      initialUncompressed += buf.length;
      initialGzipped += zlib.gzipSync(buf, { level: 9 }).length;
    }
    check(
      initialUncompressed <= MAX_INITIAL_BYTES,
      `Initial entry bundle is ${formatMB(initialUncompressed)} uncompressed (exceeds CrazyGames 20 MB mobile homepage cap)`
    );

    // HTML forbidden strings (marketing, SEO, root-relative)
    for (const [label, re] of [
      ['root-relative /_expo/', /(?:href|src|content)=["']\/_expo\//],
      ['root-relative /assets/', /(?:href|src|content)=["']\/assets\//],
      ['root-relative /manifest.json', /\/manifest\.json/],
      ['root-relative /favicon.ico', /href=["']\/favicon\.ico["']/],
      ['root-relative /icons/', /\/icons\/apple-touch-icon\.png/],
      ['forbidden /about link', /href=["']\/about["']/],
      ['forbidden /guide link', /href=["']\/guide["']/],
      ['forbidden /privacy link', /href=["']\/privacy["']/],
      ['forbidden /support link', /href=["']\/support["']/],
      ['trioevo.com canonical/OG metadata', /https:\/\/trioevo\.com\//],
    ]) {
      check(!re.test(html), `index.html contains forbidden ${label}`);
    }
  }

  // 5. Scan ALL CSS and JS files for forbidden root-relative paths and leaked dev routes
  const cssAndJsFiles = distFiles.filter((f) => /\.(css|js)$/i.test(f));
  let jsDeadRouteLiteralCount = 0;

  for (const abs of cssAndJsFiles) {
    const rel = path.relative(DIST_DIR, abs).split(path.sep).join('/');
    if (rel === 'cg-packs/manifest.js') continue;
    const text = fs.readFileSync(abs, 'utf8');
    const isCss = rel.endsWith('.css');

    // Root-relative /_expo/ or /assets/ or /manifest.json
    const rootExpoRe = isCss ? /url\(\s*['"]?\/_expo\// : /["'`]\/_expo\//;
    const rootAssetsRe = isCss ? /url\(\s*['"]?\/assets\// : /["'`]\/assets\//;
    const manifestRe = /["'`(]\/manifest\.json/;
    check(!rootExpoRe.test(text), `${rel} contains forbidden root-relative /_expo/ reference`);
    check(!rootAssetsRe.test(text), `${rel} contains forbidden root-relative /assets/ reference`);
    check(!manifestRe.test(text), `${rel} contains forbidden /manifest.json reference`);

    // Leaked app/dev routes
    check(!/["'`]\/dev\/lab|app\/dev\//.test(text), `${rel} contains leaked app/dev route reference`);

    if (isCss) {
      for (const route of ['/about', '/guide', '/privacy', '/support']) {
        check(!text.includes(route), `${rel} contains forbidden route reference: ${route}`);
      }
    } else {
      // Hard fail if active HTML href or direct openURL targets forbidden root-relative site pages
      const directForbidden = text.match(/(?:href\s*[:=]\s*|openURL\(\s*)["'`]\/(?:about|guide|privacy|support)["'`]/g);
      check(!directForbidden, `${rel} contains direct forbidden navigation: ${directForbidden?.slice(0, 3).join(', ')}`);

      // Detect any remaining literal '/about', '/guide', '/privacy', '/support' strings in JS
      const routeLiterals = text.match(/["'`]\/(?:about|guide|privacy|support)["'`]/g);
      if (routeLiterals && routeLiterals.length > 0) {
        jsDeadRouteLiteralCount += routeLiterals.length;
        const msg = `${rel} still contains ${routeLiterals.length} root-relative site-route string literal(s) (${[...new Set(routeLiterals)].join(', ')})`;
        if (STRICT_JS_ROUTES) fail(msg);
        else warn(`${msg} — ensure UI links are gated off by EXPO_PUBLIC_DISTRIBUTION=crazygames`);
      }
    }
  }

  // 6. Validate cg-packs/manifest.js + binary .pack slice integrity
  const manifestPath = path.join(DIST_DIR, 'cg-packs', 'manifest.js');
  let packedEntriesCount = 0;
  let packFileCount = 0;
  if (!fs.existsSync(manifestPath)) {
    fail('Missing dist-crazygames/cg-packs/manifest.js');
  } else {
    const rawManifest = fs.readFileSync(manifestPath, 'utf8');
    const jsonMatch = /__CG_REGISTER_PACKS__\((\{[\s\S]*\})\);?\s*$/.exec(rawManifest);
    if (!jsonMatch) {
      fail('cg-packs/manifest.js does not match expected __CG_REGISTER_PACKS__({...}) format');
    } else {
      const parsed = JSON.parse(jsonMatch[1]);
      check(Array.isArray(parsed.packs) && parsed.packs.length > 0, 'cg-packs/manifest.js has empty packs list');
      packFileCount = parsed.packs.length;
      for (const [packName, prefix, entries] of parsed.packs) {
        const packPath = path.join(DIST_DIR, 'cg-packs', packName);
        if (!fs.existsSync(packPath)) {
          fail(`Manifest references missing pack file: cg-packs/${packName}`);
          continue;
        }
        const packBuf = fs.readFileSync(packPath);
        for (const [suffix, offset, len] of entries) {
          packedEntriesCount += 1;
          const key = `${prefix}${suffix}`;
          if (offset < 0 || len <= 0 || offset + len > packBuf.length) {
            fail(`Out-of-bounds slice in ${packName} for ${key} (${offset}+${len} > ${packBuf.length})`);
            continue;
          }
          if (key.endsWith('.webp')) {
            const riff = packBuf.subarray(offset, offset + 4).toString('ascii');
            const webp = packBuf.subarray(offset + 8, offset + 12).toString('ascii');
            if (riff !== 'RIFF' || webp !== 'WEBP') {
              fail(`Corrupt WebP header in ${packName} for ${key}`);
            }
          }
        }
      }
    }
  }

  console.log('CrazyGames Build Validation Summary:');
  console.log(`  dist files          : ${distFiles.length} / ${MAX_FILES}`);
  console.log(`  ZIP files           : ${zipEntries.length} / ${MAX_FILES}`);
  console.log(`  Packed WebPs        : ${packedEntriesCount} entries across ${packFileCount} .pack bundles (headers verified)`);
  console.log(`  Total unzipped size : ${formatMB(totalUnzipped)} / 250.00 MB`);
  console.log(`  ZIP size            : ${formatMB(zipSize)}`);
  console.log(`  Initial boot bundle : ${formatMB(initialUncompressed)} uncompressed (${formatMB(initialGzipped)} gzipped) / 20.00 MB`);
  if (jsDeadRouteLiteralCount > 0 && !STRICT_JS_ROUTES) {
    console.log(`  JS route literals   : ${jsDeadRouteLiteralCount} unused literal(s) warned (pass --strict-js-routes to enforce)`);
  }
}

function assertPng(relPath, expectedW, expectedH) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    fail(`Missing CrazyGames cover PNG: ${relPath}`);
    return;
  }
  const buf = fs.readFileSync(full);
  if (buf.length < 26 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    fail(`Invalid PNG header: ${relPath}`);
    return;
  }
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  check(w === expectedW && h === expectedH, `${relPath} must be ${expectedW}x${expectedH}, found ${w}x${h}`);
}

function assertMp4(relPath, expectedW, expectedH) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    fail(`Missing CrazyGames hover preview video: ${relPath}`);
    return;
  }
  const size = fs.statSync(full).size;
  check(size <= MAX_VIDEO_BYTES, `${relPath} is ${formatMB(size)} (exceeds 50 MB cap)`);

  let probe;
  try {
    const out = execFileSync(
      'ffprobe',
      [
        '-v', 'error',
        '-show_entries', 'format=duration,size:stream=codec_type,width,height',
        '-of', 'json',
        full,
      ],
      { encoding: 'utf8' }
    );
    probe = JSON.parse(out);
  } catch (err) {
    fail(`ffprobe failed on ${relPath}: ${String(err)}`);
    return;
  }

  const duration = Number(probe.format?.duration ?? 0);
  check(duration >= 15 && duration <= 20, `${relPath} duration must be 15-20s, found ${duration.toFixed(2)}s`);
  const streams = Array.isArray(probe.streams) ? probe.streams : [];
  const audioStreams = streams.filter((s) => s.codec_type === 'audio');
  check(audioStreams.length === 0, `${relPath} must be muted (0 audio streams), found ${audioStreams.length}`);
  const videoStream = streams.find((s) => s.codec_type === 'video');
  if (!videoStream) {
    fail(`${relPath} has no video stream`);
  } else if (expectedW && expectedH) {
    check(
      videoStream.width === expectedW && videoStream.height === expectedH,
      `${relPath} must be ${expectedW}x${expectedH}, found ${videoStream.width}x${videoStream.height}`
    );
  }
}

function validateStoreAssets() {
  if (!fs.existsSync(STORE_ASSETS_DIR)) {
    fail(`--check-assets specified, but ${path.relative(ROOT, STORE_ASSETS_DIR)}/ does not exist`);
    return;
  }
  console.log('\nChecking CrazyGames store creative assets (store-assets/crazygames/):');
  assertPng('store-assets/crazygames/cover-landscape-1920x1080.png', 1920, 1080);
  assertPng('store-assets/crazygames/cover-portrait-800x1200.png', 800, 1200);
  assertPng('store-assets/crazygames/cover-square-800x800.png', 800, 800);
  assertMp4('store-assets/crazygames/preview-landscape-1920x1080.mp4', 1920, 1080);
  assertMp4('store-assets/crazygames/preview-portrait-1080x1620.mp4', 1080, 1620);
}

validateDistAndZip();
if (CHECK_ASSETS) validateStoreAssets();

if (warnings.length > 0) {
  console.warn('\nWarnings:\n' + warnings.map((w) => `  ! ${w}`).join('\n'));
}
if (errors.length > 0) {
  console.error('\n✖ CrazyGames validation FAILED:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}
console.log('\n✓ CrazyGames build & ZIP validation passed!');
