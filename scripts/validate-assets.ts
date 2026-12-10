/**
 * Asset, Caching & Bundle Performance Budget Validator (`scripts/validate-assets.ts`).
 *
 * Prevents iPhone 14 Mobile Safari & iOS asset/texture/bundle regressions:
 *  1. `assets/enemies/enemy-thumbs-pose0.webp` exists, covers every enemy slug
 *     registered in `src/components/enemies/enemySpriteRegistry.ts`, stays
 *     `<= 150 KB` and `<= 1024×1024`.
 *  2. Every individual `assets/enemies/*.webp` sprite atlas stays `<= 400 KB`
 *     and `<= 1280×1280` (zero raw PNG regressions).
 *  3. All `assets/backdrops/*` are optimized WebP (`<= 120 KB` each, zero PNGs).
 *  4. All `assets/papercraft/**` are optimized WebP (zero PNGs, `<= 120 KB` each,
 *     `<= 1400 px` max edge, `<= 1.0 MP` each, total `<= 3.5 MB`).
 *  5. All `assets/textures/*` are optimized WebP (zero PNGs, `<= 256×256` each,
 *     total `<= 100 KB`).
 *  6. `public/_headers` configures `immutable` `Cache-Control` for both
 *     `/_expo/static/*` and `/assets/*`.
 *  7. `babel.config.js` retains `omitNativeOnlyData` on `react-native-worklets/plugin`
 *     for Web builds so dead worklet source strings stay stripped.
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');

const KB = 1024;
const MB = 1024 * 1024;

const BUDGETS = {
  enemyThumbMaxBytes: 150 * KB,
  enemyThumbMaxDim: 1024,
  enemyAtlasMaxBytes: 400 * KB,
  enemyAtlasMaxDim: 1280,
  backdropMaxBytes: 120 * KB,
  backdropMaxW: 1280,
  backdropMaxH: 720,
  papercraftFileMaxBytes: 120 * KB,
  papercraftTotalMaxBytes: Math.round(3.5 * MB),
  papercraftMaxEdge: 1400,
  papercraftMaxPixels: 1_000_000,
  texturesTotalMaxBytes: 100 * KB,
  texturesMaxDim: 256,
} as const;

interface ImageDims {
  w: number;
  h: number;
}

function readWebpDims(buf: Buffer): ImageDims | null {
  if (buf.length < 30) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { w, h };
  }
  if (chunk === 'VP8 ') {
    // Lossy VP8 bitstream frame header starts at offset 20 (chunk header 12..20, frame tag 20..23, sync code 23..26)
    const w = buf.readUInt16LE(26) & 0x3fff;
    const h = buf.readUInt16LE(28) & 0x3fff;
    return { w, h };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    const w = (bits & 0x3fff) + 1;
    const h = ((bits >> 14) & 0x3fff) + 1;
    return { w, h };
  }
  return null;
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out.sort();
}

function rel(absPath: string): string {
  return path.relative(ROOT, absPath).replace(/\\/g, '/');
}

function fmtKb(bytes: number): string {
  return `${(bytes / KB).toFixed(1)} KB`;
}

function parseEnemyRegistrySlugs(src: string): {
  atlasSlugs: string[];
  thumbSlotSlugs: Map<string, number>;
  cols: number;
  rows: number;
} {
  const colsMatch = src.match(/export\s+const\s+ENEMY_THUMB_SHEET_COLS\s*=\s*(\d+)/);
  const rowsMatch = src.match(/export\s+const\s+ENEMY_THUMB_SHEET_ROWS\s*=\s*(\d+)/);
  const cols = colsMatch ? Number(colsMatch[1]) : 0;
  const rows = rowsMatch ? Number(rowsMatch[1]) : 0;

  const sourcesMatch = src.match(/const\s+ENEMY_ATLAS_SOURCES\s*=\s*\{([\s\S]*?)\}\s*as\s+const/);
  const atlasSlugs: string[] = [];
  if (sourcesMatch) {
    const body = sourcesMatch[1];
    const lineRe = /assets\/enemies\/([a-z0-9-]+)\.webp/g;
    let m: RegExpExecArray | null;
    while ((m = lineRe.exec(body)) !== null) {
      atlasSlugs.push(m[1]);
    }
  }

  const slotsMatch = src.match(
    /const\s+ENEMY_THUMB_SLOTS\s*:[\s\S]*?=\s*\{([\s\S]*?)\};/
  );
  const thumbSlotSlugs = new Map<string, number>();
  if (slotsMatch) {
    const body = slotsMatch[1];
    const slotRe = /(?:'([a-z0-9-]+)'|"([a-z0-9-]+)"|([a-z0-9-]+))\s*:\s*(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = slotRe.exec(body)) !== null) {
      const slug = m[1] || m[2] || m[3];
      thumbSlotSlugs.set(slug, Number(m[4]));
    }
  }

  return { atlasSlugs, thumbSlotSlugs, cols, rows };
}

function checkHeadersFile(errors: string[]): void {
  const headersPath = path.join(ROOT, 'public', '_headers');
  if (!fs.existsSync(headersPath)) {
    errors.push('Missing `public/_headers` Cloudflare immutable caching configuration.');
    return;
  }
  const content = fs.readFileSync(headersPath, 'utf8');
  const lines = content.split(/\r?\n/);

  const blocks = new Map<string, string[]>();
  let currentPath: string | null = null;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(rawLine) && trimmed.startsWith('/')) {
      currentPath = trimmed;
      if (!blocks.has(currentPath)) blocks.set(currentPath, []);
    } else if (currentPath) {
      blocks.get(currentPath)!.push(trimmed);
    }
  }

  for (const requiredRoute of ['/_expo/static/*', '/assets/*']) {
    const hdrs = blocks.get(requiredRoute);
    if (!hdrs || hdrs.length === 0) {
      errors.push(`public/_headers is missing route block \`${requiredRoute}\`.`);
      continue;
    }
    const hasImmutable = hdrs.some(
      (h) => /^cache-control\s*:/i.test(h) && /\bimmutable\b/i.test(h)
    );
    if (!hasImmutable) {
      errors.push(
        `public/_headers route \`${requiredRoute}\` must set \`Cache-Control\` with \`immutable\`.`
      );
    }
  }
}

function checkBabelWorkletsConfig(errors: string[]): void {
  const babelPath = path.join(ROOT, 'babel.config.js');
  if (!fs.existsSync(babelPath)) {
    errors.push('Missing `babel.config.js`.');
    return;
  }
  const content = fs.readFileSync(babelPath, 'utf8');
  if (!content.includes('react-native-worklets/plugin')) {
    errors.push('babel.config.js must register `react-native-worklets/plugin`.');
  }
  if (!/omitNativeOnlyData\s*:\s*true/.test(content)) {
    errors.push(
      'babel.config.js must retain `omitNativeOnlyData: true` on Web worklets to strip ~450 KB of dead `__initData.code` strings.'
    );
  }
}

function main(): void {
  const errors: string[] = [];

  // 1. Enemy Pose0 Thumbnail Sheet + Enemy Sprite Atlases
  const registryPath = path.join(ROOT, 'src', 'components', 'enemies', 'enemySpriteRegistry.ts');
  const registrySrc = fs.readFileSync(registryPath, 'utf8');
  const { atlasSlugs, thumbSlotSlugs, cols, rows } = parseEnemyRegistrySlugs(registrySrc);

  if (atlasSlugs.length === 0) {
    errors.push('Failed to parse enemy atlas slugs from enemySpriteRegistry.ts.');
  }

  const thumbPath = path.join(ROOT, 'assets', 'enemies', 'enemy-thumbs-pose0.webp');
  let thumbBytes = 0;
  let thumbDims: ImageDims | null = null;
  if (!fs.existsSync(thumbPath)) {
    errors.push('Missing combined Pose0 enemy thumbnail sheet `assets/enemies/enemy-thumbs-pose0.webp`.');
  } else {
    const buf = fs.readFileSync(thumbPath);
    thumbBytes = buf.length;
    thumbDims = readWebpDims(buf);
    if (!thumbDims) {
      errors.push(`${rel(thumbPath)} is not a valid WebP image.`);
    } else {
      if (thumbBytes > BUDGETS.enemyThumbMaxBytes) {
        errors.push(
          `${rel(thumbPath)} is ${fmtKb(thumbBytes)} (budget <= ${fmtKb(BUDGETS.enemyThumbMaxBytes)}).`
        );
      }
      if (thumbDims.w > BUDGETS.enemyThumbMaxDim || thumbDims.h > BUDGETS.enemyThumbMaxDim) {
        errors.push(
          `${rel(thumbPath)} is ${thumbDims.w}x${thumbDims.h} (budget <= ${BUDGETS.enemyThumbMaxDim}x${BUDGETS.enemyThumbMaxDim}).`
        );
      }
    }
  }

  const maxSlots = cols * rows;
  for (const slug of atlasSlugs) {
    const slot = thumbSlotSlugs.get(slug);
    if (slot === undefined) {
      errors.push(
        `Enemy slug "${slug}" in ENEMY_ATLAS_SOURCES is missing a slot in ENEMY_THUMB_SLOTS (enemy-thumbs-pose0.webp coverage).`
      );
    } else if (maxSlots > 0 && (slot < 0 || slot >= maxSlots)) {
      errors.push(
        `Enemy slug "${slug}" thumb slot ${slot} exceeds ${cols}x${rows} Pose0 sheet capacity (${maxSlots}).`
      );
    }
    const atlasFile = path.join(ROOT, 'assets', 'enemies', `${slug}.webp`);
    if (!fs.existsSync(atlasFile)) {
      errors.push(`Registered enemy atlas missing on disk: ${rel(atlasFile)}.`);
    }
  }

  const enemyFiles = walkFiles(path.join(ROOT, 'assets', 'enemies'));
  let enemyAtlasCount = 0;
  let enemyAtlasMaxBytes = 0;
  for (const file of enemyFiles) {
    const base = path.basename(file);
    const ext = path.extname(file).toLowerCase();
    if (ext !== '.webp') {
      errors.push(`Non-WebP asset in assets/enemies/: ${rel(file)} (must be optimized .webp).`);
      continue;
    }
    if (base === 'enemy-thumbs-pose0.webp') continue;
    enemyAtlasCount++;
    const buf = fs.readFileSync(file);
    if (buf.length > enemyAtlasMaxBytes) enemyAtlasMaxBytes = buf.length;
    const dims = readWebpDims(buf);
    if (!dims) {
      errors.push(`${rel(file)} is not a valid WebP image.`);
      continue;
    }
    if (buf.length > BUDGETS.enemyAtlasMaxBytes) {
      errors.push(
        `${rel(file)} is ${fmtKb(buf.length)} (budget <= ${fmtKb(BUDGETS.enemyAtlasMaxBytes)}).`
      );
    }
    if (dims.w > BUDGETS.enemyAtlasMaxDim || dims.h > BUDGETS.enemyAtlasMaxDim) {
      errors.push(
        `${rel(file)} is ${dims.w}x${dims.h} (budget <= ${BUDGETS.enemyAtlasMaxDim}x${BUDGETS.enemyAtlasMaxDim}).`
      );
    }
  }

  // 2. Backdrops (all WebP <= 120 KB, zero PNG regressions)
  const backdropFiles = walkFiles(path.join(ROOT, 'assets', 'backdrops'));
  if (backdropFiles.length === 0) {
    errors.push('No backdrop assets found under assets/backdrops/.');
  }
  let backdropMaxBytes = 0;
  for (const file of backdropFiles) {
    const ext = path.extname(file).toLowerCase();
    if (ext !== '.webp') {
      errors.push(`Unoptimized non-WebP backdrop in assets/backdrops/: ${rel(file)}.`);
      continue;
    }
    const buf = fs.readFileSync(file);
    if (buf.length > backdropMaxBytes) backdropMaxBytes = buf.length;
    const dims = readWebpDims(buf);
    if (!dims) {
      errors.push(`${rel(file)} is not a valid WebP image.`);
      continue;
    }
    if (buf.length > BUDGETS.backdropMaxBytes) {
      errors.push(
        `${rel(file)} is ${fmtKb(buf.length)} (budget <= ${fmtKb(BUDGETS.backdropMaxBytes)}).`
      );
    }
    if (dims.w > BUDGETS.backdropMaxW || dims.h > BUDGETS.backdropMaxH) {
      errors.push(
        `${rel(file)} is ${dims.w}x${dims.h} (budget <= ${BUDGETS.backdropMaxW}x${BUDGETS.backdropMaxH}).`
      );
    }
  }

  // 3. Papercraft NB3 assets (all WebP, individual <= 120 KB, <= 1400 edge, <= 1 MP, total <= 3.5 MB)
  const papercraftFiles = walkFiles(path.join(ROOT, 'assets', 'papercraft'));
  let papercraftTotalBytes = 0;
  let papercraftMaxBytes = 0;
  for (const file of papercraftFiles) {
    const ext = path.extname(file).toLowerCase();
    if (ext !== '.webp') {
      errors.push(`Non-WebP asset in assets/papercraft/: ${rel(file)} (must be optimized .webp).`);
      continue;
    }
    const buf = fs.readFileSync(file);
    papercraftTotalBytes += buf.length;
    if (buf.length > papercraftMaxBytes) papercraftMaxBytes = buf.length;
    const dims = readWebpDims(buf);
    if (!dims) {
      errors.push(`${rel(file)} is not a valid WebP image.`);
      continue;
    }
    if (buf.length > BUDGETS.papercraftFileMaxBytes) {
      errors.push(
        `${rel(file)} is ${fmtKb(buf.length)} (budget <= ${fmtKb(BUDGETS.papercraftFileMaxBytes)}).`
      );
    }
    if (Math.max(dims.w, dims.h) > BUDGETS.papercraftMaxEdge) {
      errors.push(
        `${rel(file)} is ${dims.w}x${dims.h} (max edge budget <= ${BUDGETS.papercraftMaxEdge}px).`
      );
    }
    if (dims.w * dims.h > BUDGETS.papercraftMaxPixels) {
      errors.push(
        `${rel(file)} has ${(dims.w * dims.h).toLocaleString()} px (budget <= ${BUDGETS.papercraftMaxPixels.toLocaleString()} px).`
      );
    }
  }
  if (papercraftTotalBytes > BUDGETS.papercraftTotalMaxBytes) {
    errors.push(
      `assets/papercraft/ total size is ${(papercraftTotalBytes / MB).toFixed(2)} MB (budget <= ${(BUDGETS.papercraftTotalMaxBytes / MB).toFixed(2)} MB).`
    );
  }

  // 4. Textures (all WebP, zero PNGs, <= 256x256, total <= 100 KB)
  const textureFiles = walkFiles(path.join(ROOT, 'assets', 'textures'));
  let texturesTotalBytes = 0;
  for (const file of textureFiles) {
    const ext = path.extname(file).toLowerCase();
    if (ext !== '.webp') {
      errors.push(`Non-WebP texture in assets/textures/: ${rel(file)} (must be optimized .webp).`);
      continue;
    }
    const buf = fs.readFileSync(file);
    texturesTotalBytes += buf.length;
    const dims = readWebpDims(buf);
    if (!dims) {
      errors.push(`${rel(file)} is not a valid WebP image.`);
      continue;
    }
    if (dims.w > BUDGETS.texturesMaxDim || dims.h > BUDGETS.texturesMaxDim) {
      errors.push(
        `${rel(file)} is ${dims.w}x${dims.h} (budget <= ${BUDGETS.texturesMaxDim}x${BUDGETS.texturesMaxDim}).`
      );
    }
  }
  if (texturesTotalBytes > BUDGETS.texturesTotalMaxBytes) {
    errors.push(
      `assets/textures/ total size is ${fmtKb(texturesTotalBytes)} (budget <= ${fmtKb(BUDGETS.texturesTotalMaxBytes)}).`
    );
  }

  // 5. Cloudflare immutable cache headers & Babel web worklet stripping
  checkHeadersFile(errors);
  checkBabelWorkletsConfig(errors);

  if (errors.length > 0) {
    console.error(`\n✗ Asset & bundle budget validation FAILED (${errors.length} issue(s)):\n`);
    for (const err of errors) {
      console.error(`  • ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `✓ Asset & bundle budgets validated: ` +
      `Pose0 thumbs (${fmtKb(thumbBytes)}, ${thumbDims?.w}x${thumbDims?.h}, ${atlasSlugs.length}/${atlasSlugs.length} slugs), ` +
      `${enemyAtlasCount} enemy atlases (max ${fmtKb(enemyAtlasMaxBytes)}), ` +
      `${backdropFiles.length} WebP backdrops (max ${fmtKb(backdropMaxBytes)}), ` +
      `${papercraftFiles.length} WebP papercraft (${(papercraftTotalBytes / MB).toFixed(2)} MB, max ${fmtKb(papercraftMaxBytes)}), ` +
      `${textureFiles.length} WebP textures (${fmtKb(texturesTotalBytes)}), ` +
      `public/_headers immutable OK, babel omitNativeOnlyData OK.`
  );
}

main();
