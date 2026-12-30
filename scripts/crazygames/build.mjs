#!/usr/bin/env node
/**
 * CrazyGames HTML5 Web Build & Asset Packager (`scripts/crazygames/build.mjs`)
 *
 * 1. Runs `NODE_ENV=production EXPO_PUBLIC_DISTRIBUTION=crazygames npx expo export --platform web --output-dir dist-crazygames`
 * 2. Strips all `public/` marketing/SEO/header files and non-entry static routes (`_sitemap.html`, `feedback.html`, `+not-found.html`, `_expo/.routes.json`)
 * 3. Packs high-count WebP asset directories into compact binary `cg-packs/*.pack` bundles + `cg-packs/manifest.js`
 *    (zero quality loss, on-demand loading, brings file count from ~2,380 -> ~150, well under CrazyGames' 1,500-file cap)
 * 4. Rewrites ALL root-relative `/_expo/...`, `/assets/...`, and `/favicon.ico` references in HTML, CSS, and JS
 *    to relative `./_expo/...`, `./assets/...`, `./favicon.ico` for arbitrary subpath iframe hosting
 * 5. Packages `dist-crazygames/` into `dist-crazygames-submission/trioevo-crazygames.zip` with `index.html` at the ZIP root
 * 6. Prints a full size / file-count / initial-download metrics summary
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'dist-crazygames');
const SUBMISSION_DIR = path.join(ROOT, 'dist-crazygames-submission');
const ZIP_PATH = path.join(SUBMISSION_DIR, 'trioevo-crazygames.zip');
const PACKS_DIR = path.join(OUT_DIR, 'cg-packs');
const PUBLIC_DIR = path.join(ROOT, 'public');

const SKIP_EXPORT = process.argv.includes('--skip-export');

const STRIP_ALWAYS = [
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
  path.join('_expo', '.routes.json'),
];

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function pruneEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const sub = path.join(dir, entry.name);
      pruneEmptyDirs(sub);
      if (fs.readdirSync(sub).length === 0) fs.rmdirSync(sub);
    }
  }
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function longestCommonDirPrefix(paths) {
  if (paths.length === 0) return '';
  let prefix = paths[0];
  const lastSlash = prefix.lastIndexOf('/');
  prefix = lastSlash >= 0 ? prefix.slice(0, lastSlash + 1) : '';
  for (let i = 1; i < paths.length && prefix.length > 0; i++) {
    while (prefix.length > 0 && !paths[i].startsWith(prefix)) {
      const prev = prefix.lastIndexOf('/', prefix.length - 2);
      prefix = prev >= 0 ? prefix.slice(0, prev + 1) : '';
    }
  }
  return prefix;
}

/**
 * Partition atomic entity groups (e.g. one alien slug's 6 poses, or one wardrobe item's pieces)
 * into balanced packs near `targetBytes` without splitting an entity across multiple packs.
 */
function partitionEntityGroups(entityMap, namePrefix, targetBytes) {
  const entities = [...entityMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const result = new Map();
  let packIndex = 0;
  let currentBytes = 0;
  let currentFiles = [];

  const flush = () => {
    if (currentFiles.length === 0) return;
    const packName = `${namePrefix}-${String(packIndex).padStart(2, '0')}.pack`;
    result.set(packName, currentFiles);
    packIndex += 1;
    currentBytes = 0;
    currentFiles = [];
  };

  for (const [, files] of entities) {
    const groupBytes = files.reduce((sum, f) => sum + f.size, 0);
    if (currentFiles.length > 0 && currentBytes + groupBytes > targetBytes) {
      flush();
    }
    currentFiles.push(...files);
    currentBytes += groupBytes;
  }
  flush();
  return result;
}

/**
 * Build pack assignments for high-count asset directories while keeping small/critical
 * UI chrome (`papercraft/*.webp`), paper textures (`textures/`), and RNW PNGs unpacked.
 */
function buildPackPlan(assetFiles) {
  const packs = new Map();
  const addToPack = (packName, item) => {
    let list = packs.get(packName);
    if (!list) {
      list = [];
      packs.set(packName, list);
    }
    list.push(item);
  };

  const wardrobeByItem = new Map();
  const aliensBySlug = new Map();
  const weaponsHdByFile = new Map();

  for (const item of assetFiles) {
    const rel = item.rel; // posix relative path from dist-crazygames/

    // 1. Hero wardrobe cosmetics (737 files, ~5.5 MB) -> ~6 balanced packs grouped by item folder
    const wardrobeMatch = /^assets\/assets\/heroes\/wardrobe\/([^/]+)\//.exec(rel);
    if (wardrobeMatch) {
      const itemId = wardrobeMatch[1];
      if (!wardrobeByItem.has(itemId)) wardrobeByItem.set(itemId, []);
      wardrobeByItem.get(itemId).push(item);
      continue;
    }

    // 2. Hero standalone items (105 files, ~0.55 MB) -> 1 pack
    if (rel.startsWith('assets/assets/heroes/items/')) {
      addToPack('hero-items.pack', item);
      continue;
    }

    // 3. Hero alternate coats (411 files, ~2.5 MB) -> 1 small pack per hero (~170 KB each)
    const coatMatch = /^assets\/assets\/heroes\/([^/]+)\/coats\//.exec(rel);
    if (coatMatch) {
      addToPack(`coats-${coatMatch[1]}.pack`, item);
      continue;
    }

    // 4. Base hero puppet limbs + rims (261 files, ~1.05 MB) -> 1 tiny pack per hero (~70 KB each)
    const heroMatch = /^assets\/assets\/heroes\/([^/]+)\//.exec(rel);
    if (heroMatch) {
      addToPack(`hero-${heroMatch[1]}.pack`, item);
      continue;
    }

    // 5. Alien enemies (458 files, ~17.4 MB) -> ~12-15 balanced packs grouped by alien slug (~1.3 MB each)
    const alienMatch = /^assets\/assets\/enemies\/aliens\/([^/]+)\//.exec(rel);
    if (alienMatch) {
      const slug = alienMatch[1];
      if (!aliensBySlug.has(slug)) aliensBySlug.set(slug, []);
      aliensBySlug.get(slug).push(item);
      continue;
    }

    // 6. Papercraft HD weapon art (69 files, ~2.3 MB) -> 2 packs (~1.15 MB each), loaded only on detail inspect
    if (rel.startsWith('assets/assets/papercraft/weapons-hd/')) {
      weaponsHdByFile.set(rel, [item]);
      continue;
    }

    // 7. Papercraft sticker collections (weapons 69, passives 66, icons 82) -> 1 compact pack each
    if (rel.startsWith('assets/assets/papercraft/weapons/')) {
      addToPack('papercraft-weapons.pack', item);
      continue;
    }
    if (rel.startsWith('assets/assets/papercraft/passives/')) {
      addToPack('papercraft-passives.pack', item);
      continue;
    }
    if (rel.startsWith('assets/assets/papercraft/icons/')) {
      addToPack('papercraft-icons.pack', item);
      continue;
    }
  }

  for (const [packName, items] of partitionEntityGroups(wardrobeByItem, 'wardrobe', 1024 * 1024)) {
    packs.set(packName, items);
  }
  for (const [packName, items] of partitionEntityGroups(aliensBySlug, 'aliens', 1350 * 1024)) {
    packs.set(packName, items);
  }
  for (const [packName, items] of partitionEntityGroups(weaponsHdByFile, 'weapons-hd', 1200 * 1024)) {
    packs.set(packName, items);
  }

  return packs;
}

function stepExport() {
  if (SKIP_EXPORT) {
    if (!fs.existsSync(OUT_DIR)) {
      throw new Error('--skip-export passed, but dist-crazygames/ does not exist.');
    }
    console.log('› Skipping expo export (--skip-export)');
    return;
  }

  console.log('› Step 1/5: Exporting Expo web bundle for CrazyGames...');
  fs.rmSync(OUT_DIR, { recursive: true, force: true });

  const env = { ...process.env };
  env.NODE_ENV = 'production';
  env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
  delete env.EXPO_BASE_URL;

  const res = spawnSync(
    'npx',
    ['expo', 'export', '--platform', 'web', '--output-dir', 'dist-crazygames'],
    { cwd: ROOT, env, stdio: 'inherit' }
  );
  if (res.status !== 0) {
    throw new Error(`expo export failed with exit code ${res.status ?? 'unknown'}`);
  }
}

function stepStripPublicAndNonEntry() {
  console.log('› Step 2/5: Stripping public/ marketing, SEO, header, and non-entry route files...');
  const toRemove = new Set(STRIP_ALWAYS);
  if (fs.existsSync(PUBLIC_DIR)) {
    for (const entry of fs.readdirSync(PUBLIC_DIR)) {
      toRemove.add(entry);
    }
  }
  // Never strip index.html, favicon.ico, _expo, assets, or cg-packs
  for (const keep of ['index.html', 'favicon.ico', '_expo', 'assets', 'cg-packs']) {
    toRemove.delete(keep);
  }

  let removedCount = 0;
  for (const rel of toRemove) {
    const target = path.join(OUT_DIR, rel);
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
      removedCount += 1;
    }
  }
  console.log(`  Removed ${removedCount} public/marketing/non-entry paths.`);
}

function stepPackAssets() {
  console.log('› Step 3/5: Packing high-count WebP directories into cg-packs/*.pack...');
  fs.rmSync(PACKS_DIR, { recursive: true, force: true });
  fs.mkdirSync(PACKS_DIR, { recursive: true });

  const assetsRoot = path.join(OUT_DIR, 'assets');
  const assetFiles = walkFiles(assetsRoot)
    .map((abs) => ({
      abs,
      rel: path.relative(OUT_DIR, abs).split(path.sep).join('/'),
      size: fs.statSync(abs).size,
    }))
    .sort((a, b) => a.rel.localeCompare(b.rel));

  const packPlan = buildPackPlan(assetFiles);
  const manifestPacks = [];
  let packedFileCount = 0;
  let packedByteCount = 0;

  const sortedPackNames = [...packPlan.keys()].sort();
  for (const packName of sortedPackNames) {
    const items = packPlan.get(packName).sort((a, b) => a.rel.localeCompare(b.rel));
    const prefix = longestCommonDirPrefix(items.map((it) => it.rel));
    const buffers = [];
    const entries = [];
    let offset = 0;

    for (const item of items) {
      const buf = fs.readFileSync(item.abs);
      buffers.push(buf);
      entries.push([item.rel.slice(prefix.length), offset, buf.length]);
      offset += buf.length;
      packedFileCount += 1;
      packedByteCount += buf.length;
    }

    const packBuf = Buffer.concat(buffers, offset);
    fs.writeFileSync(path.join(PACKS_DIR, packName), packBuf);
    manifestPacks.push([packName, prefix, entries]);

    for (const item of items) {
      fs.unlinkSync(item.abs);
    }
  }

  pruneEmptyDirs(assetsRoot);

  const manifestPayload = JSON.stringify({ v: 1, packs: manifestPacks });
  const manifestJs = `window.__CG_REGISTER_PACKS__&&window.__CG_REGISTER_PACKS__(${manifestPayload});\n`;
  fs.writeFileSync(path.join(PACKS_DIR, 'manifest.js'), manifestJs, 'utf8');

  console.log(
    `  Packed ${packedFileCount} files (${formatMB(packedByteCount)}) into ${sortedPackNames.length} packs + manifest.js (${formatKB(Buffer.byteLength(manifestJs))}).`
  );
  return { packedFileCount, packCount: sortedPackNames.length, manifestBytes: Buffer.byteLength(manifestJs) };
}

function stepRewriteRelativePaths() {
  console.log('› Step 4/5: Rewriting root-relative /_expo/, /assets/, and /favicon.ico URLs to relative ./ paths...');

  // 4a. index.html
  const indexPath = path.join(OUT_DIR, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  html = html.replace(/((?:href|src)=["'])\/(_expo\/|assets\/|favicon\.ico)/g, '$1./$2');

  // Inject cg-packs/manifest.js (defer) right BEFORE the first ./_expo/ script so it executes before Metro boots
  const manifestTag = '<script src="./cg-packs/manifest.js" defer></script>';
  if (!html.includes('./cg-packs/manifest.js')) {
    const firstExpoScript = /<script\s+src="\.\/_expo\//;
    if (!firstExpoScript.test(html)) {
      throw new Error('Could not find ./_expo/ <script> tag in dist-crazygames/index.html');
    }
    html = html.replace(firstExpoScript, `${manifestTag}$&`);
  }
  fs.writeFileSync(indexPath, html, 'utf8');

  // 4b. CSS files
  const cssDir = path.join(OUT_DIR, '_expo', 'static', 'css');
  let cssRewrites = 0;
  if (fs.existsSync(cssDir)) {
    for (const file of fs.readdirSync(cssDir).filter((f) => f.endsWith('.css'))) {
      const full = path.join(cssDir, file);
      const before = fs.readFileSync(full, 'utf8');
      const after = before.replace(/(url\(\s*['"]?)\/(_expo\/|assets\/)/g, '$1./$2');
      if (after !== before) {
        fs.writeFileSync(full, after, 'utf8');
        cssRewrites += 1;
      }
    }
  }

  // 4c. JS bundles (including entry, __common, and all async Metro chunks)
  const jsDir = path.join(OUT_DIR, '_expo', 'static', 'js', 'web');
  let jsExpoCount = 0;
  let jsAssetCount = 0;
  if (fs.existsSync(jsDir)) {
    for (const file of fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'))) {
      const full = path.join(jsDir, file);
      const before = fs.readFileSync(full, 'utf8');
      let after = before.replace(/(["'`])\/_expo\//g, (_m, q) => {
        jsExpoCount += 1;
        return `${q}./_expo/`;
      });
      after = after.replace(/(["'`])\/assets\//g, (_m, q) => {
        jsAssetCount += 1;
        return `${q}./assets/`;
      });
      if (after !== before) {
        fs.writeFileSync(full, after, 'utf8');
      }
    }
  }

  console.log(`  Rewrote index.html, ${cssRewrites} CSS files, and JS refs (${jsExpoCount} _expo + ${jsAssetCount} assets).`);
}

function stepZipSubmission() {
  console.log('› Step 5/5: Creating CrazyGames submission ZIP...');
  fs.mkdirSync(SUBMISSION_DIR, { recursive: true });
  fs.rmSync(ZIP_PATH, { force: true });

  execFileSync(
    'zip',
    ['-r', '-9', '-X', '-q', ZIP_PATH, '.', '-x', '*.DS_Store', '*__MACOSX*'],
    { cwd: OUT_DIR, stdio: 'inherit' }
  );
}

function computeAndPrintMetrics(packStats) {
  const allFiles = walkFiles(OUT_DIR);
  const totalFiles = allFiles.length;
  const totalUnzippedBytes = allFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);
  const zipBytes = fs.statSync(ZIP_PATH).size;

  // Initial entry payload: index.html + linked CSS + linked <script> tags in index.html
  const indexHtml = fs.readFileSync(path.join(OUT_DIR, 'index.html'), 'utf8');
  const bootRelPaths = new Set(['index.html']);
  for (const m of indexHtml.matchAll(/(?:href|src)=["']\.\/([^"']+)["']/g)) {
    const rel = m[1];
    if (fs.existsSync(path.join(OUT_DIR, rel))) bootRelPaths.add(rel);
  }

  let initialUncompressed = 0;
  let initialGzipped = 0;
  for (const rel of bootRelPaths) {
    const buf = fs.readFileSync(path.join(OUT_DIR, rel));
    initialUncompressed += buf.length;
    initialGzipped += zlib.gzipSync(buf, { level: 9 }).length;
  }

  // Textures + top-level UI chrome unpacked assets (loaded during/shortly after initial screen)
  let unpackedAssetsBytes = 0;
  let unpackedAssetsCount = 0;
  for (const abs of allFiles) {
    const rel = path.relative(OUT_DIR, abs).split(path.sep).join('/');
    if (rel.startsWith('assets/')) {
      unpackedAssetsCount += 1;
      unpackedAssetsBytes += fs.statSync(abs).size;
    }
  }

  console.log('\n════════════════════════════════════════════════════════════');
  console.log('  CrazyGames HTML5 Build Summary');
  console.log('════════════════════════════════════════════════════════════');
  console.log(`  Output folder       : ${path.relative(ROOT, OUT_DIR)}/`);
  console.log(`  Submission ZIP      : ${path.relative(ROOT, ZIP_PATH)}`);
  console.log(`  Total files         : ${totalFiles} (limit <= 1,500)`);
  console.log(`    - Packed assets   : ${packStats.packedFileCount} WebPs -> ${packStats.packCount} .pack files + manifest.js`);
  console.log(`    - Unpacked assets : ${unpackedAssetsCount} files (${formatMB(unpackedAssetsBytes)})`);
  console.log(`  Total unzipped size : ${formatMB(totalUnzippedBytes)} (limit <= 250 MB)`);
  console.log(`  Submission ZIP size : ${formatMB(zipBytes)}`);
  console.log(
    `  Initial boot bundle : ${formatMB(initialUncompressed)} uncompressed / ${formatMB(initialGzipped)} gzipped (${bootRelPaths.size} files; mobile cap <= 20 MB)`
  );
  console.log(
    `  Initial + UI chrome : ${formatMB(initialUncompressed + unpackedAssetsBytes)} uncompressed / ${formatMB(initialGzipped + unpackedAssetsBytes)} wire est.`
  );
  console.log('════════════════════════════════════════════════════════════\n');
}

function main() {
  const t0 = Date.now();
  stepExport();
  stepStripPublicAndNonEntry();
  const packStats = stepPackAssets();
  stepRewriteRelativePaths();
  stepZipSubmission();
  computeAndPrintMetrics(packStats);
  console.log(`✓ CrazyGames build finished in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main();
