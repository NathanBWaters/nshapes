/**
 * Asset, Caching & Bundle Performance Budget Validator (`scripts/validate-assets.ts`).
 * Validates WebP budgets across enemies/backdrops/papercraft/textures, dual-tier weapon
 * resolution & AST callsite Retina density, `public/_headers`, and `babel.config.js`.
 */
import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';
import { ALL_ARMORY_WEAPON_IDS } from '../src/adventure/data/armory';

const ROOT = path.resolve(__dirname, '..');
const KB = 1024, MB = 1024 * 1024;
const BUDGETS = {
  enemyAssetMaxBytes: 400 * KB, enemyAssetMaxDim: 1280, enemiesTotalMaxBytes: Math.round(21 * MB),
  backdropMaxBytes: 120 * KB, backdropMaxW: 1280, backdropMaxH: 720,
  papercraftFileMaxBytes: 120 * KB, papercraftStandardTotalMaxBytes: Math.round(3.8 * MB),
  papercraftCombinedTotalMaxBytes: Math.round(6.6 * MB), papercraftMaxEdge: 1400, papercraftMaxPixels: 1_000_000,
  weaponSmMaxBytes: 20 * KB, weaponSmTotalMaxBytes: 820 * KB, weaponSmMaxEdgeCeiling: 168,
  weaponHdMaxBytes: 70 * KB, weaponHdTotalMaxBytes: Math.round(3.1 * MB), weaponAspectMaxDelta: 0.03,
  minRetinaDensityRatio: 2.5, texturesTotalMaxBytes: 100 * KB, texturesMaxDim: 256,
  assetsTotalMaxBytes: Math.round(34 * MB),
} as const;

interface ImageDims { w: number; h: number; }
interface ScannedWebp { file: string; relPath: string; bytes: number; dims: ImageDims; }
const rel = (absPath: string) => path.relative(ROOT, absPath).replace(/\\/g, '/');
const fmtKb = (bytes: number) => `${(bytes / KB).toFixed(1)} KB`;

function readWebpDims(buf: Buffer): ImageDims | null {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { w: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)), h: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)) };
  if (chunk === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') { const bits = buf.readUInt32LE(21); return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }; }
  return null;
}

function walkFiles(dir: string, includeDotFiles = false): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!includeDotFiles && e.name === '.DS_Store') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkFiles(full, includeDotFiles));
    else if (e.isFile()) out.push(full);
  }
  return out.sort();
}

function collectReferencedAssets(dirs: readonly string[]): Set<string> {
  const referenced = new Set<string>();
  const refRe = /(?:require\s*\(\s*|from\s+)['"]([^'"]*assets\/(?:icons|sounds|backdrops)\/[^'"]+)['"]/g;
  for (const dir of dirs) {
    for (const file of walkFiles(path.join(ROOT, dir))) {
      if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;
      const content = fs.readFileSync(file, 'utf8');
      for (const m of content.matchAll(refRe)) {
        const rawSpec = m[1];
        const abs = rawSpec.startsWith('.') ? path.resolve(path.dirname(file), rawSpec) : path.join(ROOT, rawSpec.replace(/^@\//, ''));
        referenced.add(rel(abs));
      }
    }
  }
  return referenced;
}

function auditOrphanedAndTotalAssets(errors: string[]): { totalAssetsBytes: number; iconFiles: number; soundFiles: number } {
  const allAssetFiles = walkFiles(path.join(ROOT, 'assets'), true);
  let totalAssetsBytes = 0;
  for (const file of allAssetFiles) {
    if (path.basename(file) === '.DS_Store') {
      errors.push(`Stray macOS metadata file under assets/: ${rel(file)} — remove it.`);
      continue;
    }
    totalAssetsBytes += fs.statSync(file).size;
  }
  if (totalAssetsBytes > BUDGETS.assetsTotalMaxBytes) {
    errors.push(`assets/ total size is ${(totalAssetsBytes / MB).toFixed(2)} MB (budget <= ${(BUDGETS.assetsTotalMaxBytes / MB).toFixed(2)} MB).`);
  }

  const referenced = collectReferencedAssets(['src', 'app']);

  const iconFiles = walkFiles(path.join(ROOT, 'assets/icons'), true);
  for (const file of iconFiles) {
    if (path.basename(file) === '.DS_Store') continue;
    const relPath = rel(file);
    if (!referenced.has(relPath)) {
      errors.push(`Orphaned asset in assets/icons/: ${relPath} is not imported or required by src/ or app/.`);
    }
  }

  const soundFiles = walkFiles(path.join(ROOT, 'assets/sounds'), true);
  for (const file of soundFiles) {
    if (path.basename(file) === '.DS_Store') continue;
    const relPath = rel(file);
    if (!referenced.has(relPath)) {
      errors.push(`Orphaned audio file in assets/sounds/: ${relPath} is not referenced (audio is procedurally synthesized).`);
    }
  }

  const backdropFiles = walkFiles(path.join(ROOT, 'assets/backdrops'), true);
  for (const file of backdropFiles) {
    if (path.basename(file) === '.DS_Store') continue;
    const relPath = rel(file);
    if (!referenced.has(relPath)) {
      errors.push(`Orphaned backdrop in assets/backdrops/: ${relPath} is not imported or required by src/ or app/.`);
    }
  }

  return { totalAssetsBytes, iconFiles: iconFiles.length, soundFiles: soundFiles.length };
}

function scanWebpDir(
  relDir: string, errors: string[],
  limits: { maxBytes?: number; maxW?: number; maxH?: number; maxEdge?: number; maxPixels?: number; nonEmpty?: boolean },
): { items: ScannedWebp[]; totalBytes: number; maxBytes: number } {
  const files = walkFiles(path.join(ROOT, relDir));
  if (limits.nonEmpty && !files.length) errors.push(`No assets found under ${relDir}/.`);
  const items: ScannedWebp[] = [];
  let totalBytes = 0, maxBytes = 0;
  for (const file of files) {
    const relPath = rel(file);
    if (path.extname(file).toLowerCase() !== '.webp') { errors.push(`Non-WebP asset in ${relDir}/: ${relPath} (must be optimized .webp).`); continue; }
    const buf = fs.readFileSync(file);
    totalBytes += buf.length;
    if (buf.length > maxBytes) maxBytes = buf.length;
    const dims = readWebpDims(buf);
    if (!dims) { errors.push(`${relPath} is not a valid WebP image.`); continue; }
    if (limits.maxBytes && buf.length > limits.maxBytes) errors.push(`${relPath} is ${fmtKb(buf.length)} (budget <= ${fmtKb(limits.maxBytes)}).`);
    if (limits.maxW && limits.maxH && (dims.w > limits.maxW || dims.h > limits.maxH)) errors.push(`${relPath} is ${dims.w}x${dims.h} (budget <= ${limits.maxW}x${limits.maxH}).`);
    if (limits.maxEdge && Math.max(dims.w, dims.h) > limits.maxEdge) errors.push(`${relPath} is ${dims.w}x${dims.h} (max edge budget <= ${limits.maxEdge}px).`);
    if (limits.maxPixels && dims.w * dims.h > limits.maxPixels) errors.push(`${relPath} has ${(dims.w * dims.h).toLocaleString()} px (budget <= ${limits.maxPixels.toLocaleString()} px).`);
    items.push({ file, relPath, bytes: buf.length, dims });
  }
  return { items, totalBytes, maxBytes };
}

function checkStaticConfigs(errors: string[]): void {
  const headersPath = path.join(ROOT, 'public', '_headers');
  if (!fs.existsSync(headersPath)) errors.push('Missing `public/_headers` Cloudflare immutable caching configuration.');
  else {
    const blocks = new Map<string, string[]>();
    let cur: string | null = null;
    for (const raw of fs.readFileSync(headersPath, 'utf8').split(/\r?\n/)) {
      const t = raw.trim();
      if (!t || t.startsWith('#')) continue;
      if (!/^\s/.test(raw) && t.startsWith('/')) { cur = t; if (!blocks.has(t)) blocks.set(t, []); }
      else if (cur) blocks.get(cur)!.push(t);
    }
    for (const route of ['/_expo/static/*', '/assets/*']) {
      const hdrs = blocks.get(route);
      if (!hdrs?.length) errors.push(`public/_headers is missing route block \`${route}\`.`);
      else if (!hdrs.some(h => /^cache-control\s*:/i.test(h) && /\bimmutable\b/i.test(h))) errors.push(`public/_headers route \`${route}\` must set \`Cache-Control\` with \`immutable\`.`);
    }
  }
  const babelPath = path.join(ROOT, 'babel.config.js');
  if (!fs.existsSync(babelPath)) errors.push('Missing `babel.config.js`.');
  else {
    const content = fs.readFileSync(babelPath, 'utf8');
    if (!content.includes('react-native-worklets/plugin')) errors.push('babel.config.js must register `react-native-worklets/plugin`.');
    if (!/omitNativeOnlyData\s*:\s*true/.test(content)) errors.push('babel.config.js must retain `omitNativeOnlyData: true` on Web worklets to strip ~450 KB of dead `__initData.code` strings.');
  }
}

function parseWeaponIconRegistry(src: string) {
  const readConst = (name: string) => Number(src.match(new RegExp(`export\\s+const\\s+${name}\\s*=\\s*(\\d+)`))?.[1] ?? 0);
  const readSlugs = (constName: string, folder: string) => {
    const m = src.match(new RegExp(`export\\s+const\\s+${constName}\\s*:[^=]*=\\s*\\{([\\s\\S]*?)\\};`));
    return new Set(m ? Array.from(m[1].matchAll(new RegExp(`assets/papercraft/${folder}/([a-z0-9-]+)\\.webp`, 'g')), h => h[1]) : []);
  };
  return {
    smMaxPx: readConst('WEAPON_ART_SM_MAX_PX'), hdMinPx: readConst('WEAPON_ART_HD_MIN_PX'), hdMaxPx: readConst('WEAPON_ART_HD_MAX_PX'),
    smSlugs: readSlugs('NB3_WEAPON_ICONS', 'weapons'), hdSlugs: readSlugs('NB3_WEAPON_ICONS_HD', 'weapons-hd'),
  };
}

const BIN_OPS: Partial<Record<ts.SyntaxKind, (l: number, r: number) => number | null>> = {
  [ts.SyntaxKind.PlusToken]: (l, r) => l + r, [ts.SyntaxKind.MinusToken]: (l, r) => l - r,
  [ts.SyntaxKind.AsteriskToken]: (l, r) => l * r, [ts.SyntaxKind.SlashToken]: (l, r) => (r !== 0 ? l / r : null),
  [ts.SyntaxKind.QuestionQuestionToken]: Math.max, [ts.SyntaxKind.BarBarToken]: Math.max,
};

function evalNumericMax(expr: ts.Expression, consts: ReadonlyMap<string, ts.Expression>, seen = new Set<string>()): number | null {
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr) || ts.isNonNullExpression(expr)) return evalNumericMax(expr.expression, consts, seen);
  if (ts.isNumericLiteral(expr)) return Number(expr.text);
  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.MinusToken) { const v = evalNumericMax(expr.operand, consts, seen); return v !== null ? -v : null; }
  if (ts.isIdentifier(expr)) { const b = !seen.has(expr.text) ? consts.get(expr.text) : undefined; return b ? evalNumericMax(b, consts, new Set([...seen, expr.text])) : null; }
  if (ts.isConditionalExpression(expr)) {
    const a = evalNumericMax(expr.whenTrue, consts, seen), b = evalNumericMax(expr.whenFalse, consts, seen);
    return a !== null && b !== null ? Math.max(a, b) : (a ?? b);
  }
  if (ts.isBinaryExpression(expr)) {
    const fn = BIN_OPS[expr.operatorToken.kind], l = fn ? evalNumericMax(expr.left, consts, seen) : null, r = fn ? evalNumericMax(expr.right, consts, seen) : null;
    return fn && l !== null && r !== null ? fn(l, r) : null;
  }
  if (ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) && ts.isIdentifier(expr.expression.expression) && expr.expression.expression.text === 'Math') {
    const fn = expr.expression.name.text, vals = expr.arguments.map(a => evalNumericMax(a, consts, seen)).filter((v): v is number => v !== null);
    if (!vals.length) return null;
    if (fn === 'max' || fn === 'min') return Math[fn](...vals);
    if (fn === 'round' || fn === 'ceil' || fn === 'floor') return Math[fn](vals[0]);
  }
  return null;
}

function extractInlineStyleMaxDim(expr: ts.Expression, consts: ReadonlyMap<string, ts.Expression>): number | null {
  if (ts.isObjectLiteralExpression(expr)) {
    return expr.properties.reduce<number | null>((best, p) => {
      if (!ts.isPropertyAssignment(p) || !(ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) || (p.name.text !== 'width' && p.name.text !== 'height')) return best;
      const v = evalNumericMax(p.initializer, consts);
      return v === null ? best : best === null ? v : Math.max(best, v);
    }, null);
  }
  if (ts.isArrayLiteralExpression(expr)) {
    return expr.elements.reduce<number | null>((best, el) => { const v = extractInlineStyleMaxDim(el, consts); return v === null ? best : best === null ? v : Math.max(best, v); }, null);
  }
  return null;
}

const WEAPON_ART_FORWARDERS = new Set([
  'src/components/weapons/WeaponAvatar.tsx',
  'src/adventure/fx/cardMorphs.tsx',
]);
const WEAPON_AVATAR_FORWARDERS = new Set([
  'src/adventure/components/rewards.tsx',
]);

function jsxSubtreeHasTag(node: ts.Node, tags: ReadonlySet<string>): string | null {
  let found: string | null = null;
  const walk = (n: ts.Node) => {
    if (found) return;
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && ts.isIdentifier(n.tagName) && tags.has(n.tagName.text)) {
      found = n.tagName.text;
      return;
    }
    ts.forEachChild(n, walk);
  };
  ts.forEachChild(node, walk);
  return found;
}

function auditSingleWeaponArtPipeline(errors: string[]): void {
  const legacyDir = path.join(ROOT, 'src/components/weapons/illustrations');
  if (fs.existsSync(legacyDir)) {
    errors.push('src/components/weapons/illustrations/ must not exist — all weapon visuals must route through the single NB3 <WeaponArtIcon> pipeline.');
  }
  const legacyArt = path.join(ROOT, 'src/components/weapons/WeaponArtwork.tsx');
  if (fs.existsSync(legacyArt)) {
    errors.push('src/components/weapons/WeaponArtwork.tsx must not exist — render static weapon art via <WeaponArtIcon> and animated flourishes via <WeaponAvatar>.');
  }
  const avatarPath = path.join(ROOT, 'src/components/weapons/WeaponAvatar.tsx');
  if (!fs.existsSync(avatarPath)) {
    errors.push('src/components/weapons/WeaponAvatar.tsx is missing.');
    return;
  }
  const avatarSrc = fs.readFileSync(avatarPath, 'utf8');
  if (!/<WeaponArtIcon\b/.test(avatarSrc)) {
    errors.push('src/components/weapons/WeaponAvatar.tsx must render <WeaponArtIcon> as its sole weapon art visual.');
  }
  if (/\bPaperSticker\b/.test(avatarSrc)) {
    errors.push('src/components/weapons/WeaponAvatar.tsx must not wrap NB3 weapon stickers in <PaperSticker> (die-cut borders are already baked in).');
  }
}

const WEAPON_ART_TAGS = new Set(['WeaponArtIcon', 'WeaponAvatar']);

function auditArtIconCallsites(errors: string[], smMaxPx: number) {
  const files = ['src', 'app'].flatMap(d => walkFiles(path.join(ROOT, d))).filter(f => f.endsWith('.ts') || f.endsWith('.tsx'));
  let weaponCalls = 0, passiveCalls = 0, maxWeaponSize = 0, maxPassiveSize = 0, maxWeaponLoc = 'none', maxPassiveLoc = 'none';

  for (const file of files) {
    const relPath = rel(file), content = fs.readFileSync(file, 'utf8');
    if (!relPath.startsWith('src/components/papercraft/') && /\bNB3_WEAPON_ICONS(?:_HD)?\b/.test(content)) {
      errors.push(`${relPath} references NB3_WEAPON_ICONS directly — render via <WeaponArtIcon> or resolveWeaponArtSource() so automatic sm/hd resolution tiering is never bypassed.`);
    }
    if (!file.endsWith('.tsx') || (!content.includes('WeaponArtIcon') && !content.includes('PassiveArtIcon') && !content.includes('WeaponAvatar') && !content.includes('PaperSticker'))) continue;

    const sf = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const localConsts = new Map<string, ts.Expression>();
    const collect = (n: ts.Node) => { if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && !localConsts.has(n.name.text)) localConsts.set(n.name.text, n.initializer); ts.forEachChild(n, collect); };
    collect(sf);

    const visit = (node: ts.Node) => {
      if (ts.isJsxElement(node) && ts.isIdentifier(node.openingElement.tagName) && node.openingElement.tagName.text === 'PaperSticker') {
        const nestedWeapon = jsxSubtreeHasTag(node, WEAPON_ART_TAGS);
        if (nestedWeapon) {
          const loc = `${relPath}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`;
          errors.push(`${loc}: <PaperSticker> wraps <${nestedWeapon}> — remove <PaperSticker> because NB3 weapon stickers already include baked die-cut borders.`);
        }
      }
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = ts.isIdentifier(node.tagName) ? node.tagName.text : '';
        const isWeaponTag = tag === 'WeaponArtIcon' || tag === 'WeaponAvatar';
        if (isWeaponTag || tag === 'PassiveArtIcon') {
          if (tag === 'WeaponArtIcon' && WEAPON_ART_FORWARDERS.has(relPath)) { ts.forEachChild(node, visit); return; }
          if (tag === 'WeaponAvatar' && WEAPON_AVATAR_FORWARDERS.has(relPath)) { ts.forEachChild(node, visit); return; }
          let sizeVal: number | null = isWeaponTag ? 32 : 18, scaleVal = 1, tierVal: string | null = null, styleMaxDim: number | null = null;
          for (const attr of node.attributes.properties) {
            if (!ts.isJsxAttribute(attr) || !ts.isIdentifier(attr.name) || !attr.initializer) continue;
            const expr = ts.isJsxExpression(attr.initializer) ? attr.initializer.expression : undefined;
            if (attr.name.text === 'size' && expr) sizeVal = evalNumericMax(expr, localConsts);
            else if (attr.name.text === 'scale' && expr) { const s = evalNumericMax(expr, localConsts); if (s !== null && s > 1) scaleVal = s; }
            else if (attr.name.text === 'tier') tierVal = ts.isStringLiteral(attr.initializer) ? attr.initializer.text : expr && (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) ? expr.text : null;
            else if (attr.name.text === 'style' && expr) styleMaxDim = extractInlineStyleMaxDim(expr, localConsts);
          }
          const loc = `${relPath}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`;
          if (sizeVal === null) errors.push(`${loc}: <${tag}> uses a non-static \`size\` expression that cannot be resolution-verified. Use a numeric literal, ternary, or local constant so CI can verify Retina sharpness.`);
          else {
            const eff = Math.max(sizeVal, styleMaxDim ?? 0) * scaleVal;
            if (isWeaponTag) {
              weaponCalls++;
              if (eff > maxWeaponSize) { maxWeaponSize = eff; maxWeaponLoc = loc; }
              if (tierVal === 'sm' && eff * 2 > smMaxPx) errors.push(`${loc}: <${tag} size={${eff}} tier="sm"> forces low-res thumbnail at ${eff * 2}px @2x (> ${smMaxPx}px). Remove tier="sm" to use automatic resolution selection.`);
              if (tierVal === 'hd' && eff <= 36) errors.push(`${loc}: <${tag} size={${eff}} tier="hd"> forces HD hero texture on a tiny ${eff}pt icon. Remove tier="hd" so small icons stay lightweight.`);
            } else { passiveCalls++; if (eff > maxPassiveSize) { maxPassiveSize = eff; maxPassiveLoc = loc; } }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { weaponCalls, passiveCalls, maxWeaponSize, maxWeaponLoc, maxPassiveSize, maxPassiveLoc };
}

function main(): void {
  const errors: string[] = [];
  const enemies = scanWebpDir('assets/enemies', errors, { maxBytes: BUDGETS.enemyAssetMaxBytes, maxW: BUDGETS.enemyAssetMaxDim, maxH: BUDGETS.enemyAssetMaxDim });
  if (enemies.totalBytes > BUDGETS.enemiesTotalMaxBytes) {
    errors.push(`assets/enemies/ total size is ${(enemies.totalBytes / MB).toFixed(2)} MB (budget <= ${(BUDGETS.enemiesTotalMaxBytes / MB).toFixed(2)} MB).`);
  }
  const backdrops = scanWebpDir('assets/backdrops', errors, { maxBytes: BUDGETS.backdropMaxBytes, maxW: BUDGETS.backdropMaxW, maxH: BUDGETS.backdropMaxH, nonEmpty: true });
  const papercraft = scanWebpDir('assets/papercraft', errors, { maxBytes: BUDGETS.papercraftFileMaxBytes, maxEdge: BUDGETS.papercraftMaxEdge, maxPixels: BUDGETS.papercraftMaxPixels });

  let papercraftStdBytes = 0, papercraftHdBytes = 0, minPassiveMajorPx = Infinity;
  const weaponSmAssets = new Map<string, ScannedWebp>(), weaponHdAssets = new Map<string, ScannedWebp>();
  for (const item of papercraft.items) {
    const slug = path.basename(item.file, '.webp');
    if (item.relPath.startsWith('assets/papercraft/weapons-hd/')) { papercraftHdBytes += item.bytes; weaponHdAssets.set(slug, item); }
    else {
      papercraftStdBytes += item.bytes;
      if (item.relPath.startsWith('assets/papercraft/weapons/')) weaponSmAssets.set(slug, item);
      else if (item.relPath.startsWith('assets/papercraft/passives/')) minPassiveMajorPx = Math.min(minPassiveMajorPx, Math.max(item.dims.w, item.dims.h));
    }
  }
  for (const [actual, max, label] of [[papercraftStdBytes, BUDGETS.papercraftStandardTotalMaxBytes, 'assets/papercraft/ (standard non-HD)'], [papercraftHdBytes, BUDGETS.weaponHdTotalMaxBytes, 'assets/papercraft/weapons-hd/'], [papercraftStdBytes + papercraftHdBytes, BUDGETS.papercraftCombinedTotalMaxBytes, 'assets/papercraft/ combined']] as const) {
    if (actual > max) errors.push(`${label} total size is ${(actual / MB).toFixed(2)} MB (budget <= ${(max / MB).toFixed(2)} MB).`);
  }

  const wm = parseWeaponIconRegistry(fs.readFileSync(path.join(ROOT, 'src/components/papercraft/nb3IconAssets.ts'), 'utf8'));
  if (wm.smMaxPx <= 0 || wm.hdMinPx <= 0 || wm.hdMaxPx <= 0) errors.push('Failed to parse WEAPON_ART_SM_MAX_PX / HD bounds from nb3IconAssets.ts.');
  if (/NB3_WEAPON_ICONS_HD|weapons-hd/.test(fs.readFileSync(path.join(ROOT, 'src/components/papercraft/nb3Preload.ts'), 'utf8'))) errors.push('src/components/papercraft/nb3Preload.ts must never eagerly preload HD weapon assets at startup.');

  const armorySet = new Set(ALL_ARMORY_WEAPON_IDS);
  let weaponSmTotalBytes = 0, minWeaponSmMajorPx = Infinity, minWeaponHdMajorPx = Infinity, maxWeaponHdMajorPx = 0;
  for (const id of ALL_ARMORY_WEAPON_IDS) {
    const sm = weaponSmAssets.get(id), hd = weaponHdAssets.get(id);
    if (!sm) errors.push(`Armory weapon "${id}" is missing sm icon assets/papercraft/weapons/${id}.webp.`);
    if (!hd) errors.push(`Armory weapon "${id}" is missing HD hero asset assets/papercraft/weapons-hd/${id}.webp.`);
    if (!wm.smSlugs.has(id)) errors.push(`Armory weapon "${id}" is missing from NB3_WEAPON_ICONS in nb3IconAssets.ts.`);
    if (!wm.hdSlugs.has(id)) errors.push(`Armory weapon "${id}" is missing from NB3_WEAPON_ICONS_HD in nb3IconAssets.ts.`);
    if (sm) {
      weaponSmTotalBytes += sm.bytes;
      const major = Math.max(sm.dims.w, sm.dims.h);
      minWeaponSmMajorPx = Math.min(minWeaponSmMajorPx, major);
      if (sm.bytes > BUDGETS.weaponSmMaxBytes) errors.push(`${sm.relPath} is ${fmtKb(sm.bytes)} (sm budget <= ${fmtKb(BUDGETS.weaponSmMaxBytes)}).`);
      if (major < wm.smMaxPx) errors.push(`${sm.relPath} is ${sm.dims.w}x${sm.dims.h} (major edge ${major}px < WEAPON_ART_SM_MAX_PX ${wm.smMaxPx}px — would upscale before HD promotion!).`);
      if (major > BUDGETS.weaponSmMaxEdgeCeiling) errors.push(`${sm.relPath} is ${sm.dims.w}x${sm.dims.h} (sm ceiling <= ${BUDGETS.weaponSmMaxEdgeCeiling}px to keep list VRAM lean).`);
    }
    if (hd) {
      const major = Math.max(hd.dims.w, hd.dims.h);
      minWeaponHdMajorPx = Math.min(minWeaponHdMajorPx, major); maxWeaponHdMajorPx = Math.max(maxWeaponHdMajorPx, major);
      if (hd.bytes > BUDGETS.weaponHdMaxBytes) errors.push(`${hd.relPath} is ${fmtKb(hd.bytes)} (hd budget <= ${fmtKb(BUDGETS.weaponHdMaxBytes)}).`);
      if (major < wm.hdMinPx) errors.push(`${hd.relPath} is ${hd.dims.w}x${hd.dims.h} (major edge ${major}px < WEAPON_ART_HD_MIN_PX ${wm.hdMinPx}px).`);
      if (major > wm.hdMaxPx) errors.push(`${hd.relPath} is ${hd.dims.w}x${hd.dims.h} (major edge ${major}px > WEAPON_ART_HD_MAX_PX ${wm.hdMaxPx}px).`);
    }
    if (sm && hd && Math.abs(sm.dims.w / sm.dims.h - hd.dims.w / hd.dims.h) > BUDGETS.weaponAspectMaxDelta) {
      errors.push(`Weapon "${id}" aspect mismatch between sm (${sm.dims.w}x${sm.dims.h}) and hd (${hd.dims.w}x${hd.dims.h}) — repack both tiers from the same source PNG.`);
    }
  }
  for (const slug of weaponSmAssets.keys()) if (!armorySet.has(slug)) errors.push(`Orphan sm weapon asset assets/papercraft/weapons/${slug}.webp is not in ALL_ARMORY_WEAPON_IDS.`);
  for (const slug of weaponHdAssets.keys()) if (!armorySet.has(slug)) errors.push(`Orphan hd weapon asset assets/papercraft/weapons-hd/${slug}.webp is not in ALL_ARMORY_WEAPON_IDS.`);
  if (weaponSmTotalBytes > BUDGETS.weaponSmTotalMaxBytes) errors.push(`assets/papercraft/weapons/ total size is ${fmtKb(weaponSmTotalBytes)} (budget <= ${fmtKb(BUDGETS.weaponSmTotalMaxBytes)}).`);

  auditSingleWeaponArtPipeline(errors);
  const cs = auditArtIconCallsites(errors, wm.smMaxPx);
  const reqWpnPx = Math.floor(cs.maxWeaponSize * BUDGETS.minRetinaDensityRatio);
  if (Number.isFinite(minWeaponHdMajorPx) && reqWpnPx > minWeaponHdMajorPx) errors.push(`Largest <WeaponArtIcon> is ${cs.maxWeaponSize}pt at ${cs.maxWeaponLoc} (requires >= ${reqWpnPx}px at ${BUDGETS.minRetinaDensityRatio}× Retina), but smallest HD weapon asset is only ${minWeaponHdMajorPx}px.`);
  const reqPasPx = Math.floor(cs.maxPassiveSize * BUDGETS.minRetinaDensityRatio);
  if (Number.isFinite(minPassiveMajorPx) && reqPasPx > minPassiveMajorPx) errors.push(`Largest <PassiveArtIcon> is ${cs.maxPassiveSize}pt at ${cs.maxPassiveLoc} (requires >= ${reqPasPx}px at ${BUDGETS.minRetinaDensityRatio}× Retina), but smallest passive asset is only ${minPassiveMajorPx}px — add a dual-tier passives-hd/ set.`);

  const textures = scanWebpDir('assets/textures', errors, { maxW: BUDGETS.texturesMaxDim, maxH: BUDGETS.texturesMaxDim });
  if (textures.totalBytes > BUDGETS.texturesTotalMaxBytes) errors.push(`assets/textures/ total size is ${fmtKb(textures.totalBytes)} (budget <= ${fmtKb(BUDGETS.texturesTotalMaxBytes)}).`);
  const hygiene = auditOrphanedAndTotalAssets(errors);
  checkStaticConfigs(errors);

  if (errors.length) { console.error(`\n✗ Asset & bundle budget validation FAILED (${errors.length} issue(s)):\n${errors.map(e => `  • ${e}`).join('\n')}`); process.exit(1); }
  console.log(`✓ Asset & bundle budgets validated: ${(hygiene.totalAssetsBytes / MB).toFixed(2)} MB total assets (icons=${hygiene.iconFiles}, sounds=${hygiene.soundFiles}), ${enemies.items.length} enemy WebP assets (${(enemies.totalBytes / MB).toFixed(2)} MB, max ${fmtKb(enemies.maxBytes)}), ${backdrops.items.length} WebP backdrops (max ${fmtKb(backdrops.maxBytes)}), ${papercraft.items.length} WebP papercraft (std ${(papercraftStdBytes / MB).toFixed(2)} MB + on-demand hd ${(papercraftHdBytes / MB).toFixed(2)} MB, max ${fmtKb(papercraft.maxBytes)}), weapon tiers (${weaponSmAssets.size}/${ALL_ARMORY_WEAPON_IDS.length} sm >=${minWeaponSmMajorPx}px [${fmtKb(weaponSmTotalBytes)}] + hd ${minWeaponHdMajorPx}–${maxWeaponHdMajorPx}px [${(papercraftHdBytes / MB).toFixed(2)} MB]; ${cs.weaponCalls} callsites max ${cs.maxWeaponSize}pt @ ${cs.maxWeaponLoc}; ${cs.passiveCalls} passive callsites max ${cs.maxPassiveSize}pt), ${textures.items.length} WebP textures (${fmtKb(textures.totalBytes)}), public/_headers immutable OK, babel omitNativeOnlyData OK.`);
}

main();
