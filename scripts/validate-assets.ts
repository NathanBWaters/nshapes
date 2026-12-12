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
 *     `<= 1400 px` max edge, `<= 1.0 MP` each; non-HD papercraft `<= 3.5 MB`,
 *     on-demand `weapons-hd/` `<= 2.4 MB`, combined `<= 5.8 MB`).
 *  5. Dual-tier Armory weapon resolution integrity:
 *     - Every weapon in `ALL_ARMORY_WEAPON_IDS` has matching `weapons/<id>.webp` (`sm`,
 *       `160px`, `<= 20 KB`) and `weapons-hd/<id>.webp` (`hd`, `400–480px`, `<= 70 KB`)
 *       assets registered in `NB3_WEAPON_ICONS` & `NB3_WEAPON_ICONS_HD` with matching
 *       aspect ratios (`|Δar| <= 0.03`).
 *     - Static TypeScript AST scan of every `<WeaponArtIcon>` & `<PassiveArtIcon>` callsite
 *       across `src/` & `app/` guarantees on-disk pixel resolution meets `>= 2.5×` Retina
 *       density at the largest rendered logical size, bans forcing `tier="sm"` on large
 *       weapons or `tier="hd"` on tiny icons, bans bypassing `<WeaponArtIcon>` via direct
 *       `NB3_WEAPON_ICONS` indexing, and guarantees `nb3Preload.ts` never eagerly warms HD.
 *  6. All `assets/textures/*` are optimized WebP (zero PNGs, `<= 256×256` each,
 *     total `<= 100 KB`).
 *  7. `public/_headers` configures `immutable` `Cache-Control` for both
 *     `/_expo/static/*` and `/assets/*`.
 *  8. `babel.config.js` retains `omitNativeOnlyData` on `react-native-worklets/plugin`
 *     for Web builds so dead worklet source strings stay stripped.
 */
import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';
import { ALL_ARMORY_WEAPON_IDS } from '../src/adventure/data/armory';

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
  papercraftStandardTotalMaxBytes: Math.round(3.5 * MB),
  papercraftCombinedTotalMaxBytes: Math.round(5.8 * MB),
  papercraftMaxEdge: 1400,
  papercraftMaxPixels: 1_000_000,
  weaponSmMaxBytes: 20 * KB,
  weaponSmTotalMaxBytes: 650 * KB,
  weaponSmMaxEdgeCeiling: 168,
  weaponHdMaxBytes: 70 * KB,
  weaponHdTotalMaxBytes: Math.round(2.4 * MB),
  weaponAspectMaxDelta: 0.03,
  minRetinaDensityRatio: 2.5,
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

interface WeaponRegistryMeta {
  smMaxPx: number;
  hdMinPx: number;
  hdMaxPx: number;
  smSlugs: Set<string>;
  hdSlugs: Set<string>;
}

function parseWeaponIconRegistry(iconAssetsSrc: string): WeaponRegistryMeta {
  const readConst = (name: string): number => {
    const m = iconAssetsSrc.match(new RegExp(`export\\s+const\\s+${name}\\s*=\\s*(\\d+)`));
    return m ? Number(m[1]) : 0;
  };
  const readRecordSlugs = (constName: string, folder: string): Set<string> => {
    const blockRe = new RegExp(`export\\s+const\\s+${constName}\\s*:[^=]*=\\s*\\{([\\s\\S]*?)\\};`);
    const m = iconAssetsSrc.match(blockRe);
    const out = new Set<string>();
    if (!m) return out;
    const itemRe = new RegExp(`assets/papercraft/${folder}/([a-z0-9-]+)\\.webp`, 'g');
    let hit: RegExpExecArray | null;
    while ((hit = itemRe.exec(m[1])) !== null) {
      out.add(hit[1]);
    }
    return out;
  };
  return {
    smMaxPx: readConst('WEAPON_ART_SM_MAX_PX'),
    hdMinPx: readConst('WEAPON_ART_HD_MIN_PX'),
    hdMaxPx: readConst('WEAPON_ART_HD_MAX_PX'),
    smSlugs: readRecordSlugs('NB3_WEAPON_ICONS', 'weapons'),
    hdSlugs: readRecordSlugs('NB3_WEAPON_ICONS_HD', 'weapons-hd'),
  };
}

/**
 * Evaluates the numeric upper bound of a TypeScript AST expression (literals,
 * ternaries, local `const` bindings, arithmetic, `Math.max`/`min`/`round`).
 */
function evalNumericMax(
  expr: ts.Expression,
  localConsts: ReadonlyMap<string, ts.Expression>,
  seen: Set<string> = new Set()
): number | null {
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr) || ts.isNonNullExpression(expr)) {
    return evalNumericMax(expr.expression, localConsts, seen);
  }
  if (ts.isNumericLiteral(expr)) {
    return Number(expr.text);
  }
  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.MinusToken) {
    const inner = evalNumericMax(expr.operand, localConsts, seen);
    return inner !== null ? -inner : null;
  }
  if (ts.isIdentifier(expr)) {
    const name = expr.text;
    if (seen.has(name)) return null;
    const bound = localConsts.get(name);
    if (!bound) return null;
    const nextSeen = new Set(seen);
    nextSeen.add(name);
    return evalNumericMax(bound, localConsts, nextSeen);
  }
  if (ts.isConditionalExpression(expr)) {
    const a = evalNumericMax(expr.whenTrue, localConsts, seen);
    const b = evalNumericMax(expr.whenFalse, localConsts, seen);
    if (a !== null && b !== null) return Math.max(a, b);
    return a ?? b;
  }
  if (ts.isBinaryExpression(expr)) {
    const l = evalNumericMax(expr.left, localConsts, seen);
    const r = evalNumericMax(expr.right, localConsts, seen);
    if (l === null || r === null) return null;
    switch (expr.operatorToken.kind) {
      case ts.SyntaxKind.PlusToken:
        return l + r;
      case ts.SyntaxKind.MinusToken:
        return l - r;
      case ts.SyntaxKind.AsteriskToken:
        return l * r;
      case ts.SyntaxKind.SlashToken:
        return r !== 0 ? l / r : null;
      case ts.SyntaxKind.QuestionQuestionToken:
      case ts.SyntaxKind.BarBarToken:
        return Math.max(l, r);
      default:
        return null;
    }
  }
  if (
    ts.isCallExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    ts.isIdentifier(expr.expression.expression) &&
    expr.expression.expression.text === 'Math'
  ) {
    const fn = expr.expression.name.text;
    const vals = expr.arguments
      .map((arg) => evalNumericMax(arg, localConsts, seen))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    if (fn === 'max') return Math.max(...vals);
    if (fn === 'min') return Math.min(...vals);
    if (fn === 'round' || fn === 'ceil' || fn === 'floor') return Math[fn](vals[0]);
  }
  return null;
}

function evalStringLiteral(expr: ts.Expression): string | null {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text;
  }
  return null;
}

function extractInlineStyleMaxDim(
  expr: ts.Expression,
  localConsts: ReadonlyMap<string, ts.Expression>
): number | null {
  if (ts.isObjectLiteralExpression(expr)) {
    let best: number | null = null;
    for (const prop of expr.properties) {
      if (
        ts.isPropertyAssignment(prop) &&
        (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
        (prop.name.text === 'width' || prop.name.text === 'height')
      ) {
        const val = evalNumericMax(prop.initializer, localConsts);
        if (val !== null) best = best === null ? val : Math.max(best, val);
      }
    }
    return best;
  }
  if (ts.isArrayLiteralExpression(expr)) {
    let best: number | null = null;
    for (const el of expr.elements) {
      const val = extractInlineStyleMaxDim(el, localConsts);
      if (val !== null) best = best === null ? val : Math.max(best, val);
    }
    return best;
  }
  return null;
}

interface ArtCallsiteSummary {
  weaponCalls: number;
  passiveCalls: number;
  maxWeaponSize: number;
  maxWeaponLoc: string;
  maxPassiveSize: number;
  maxPassiveLoc: string;
}

function auditArtIconCallsites(
  errors: string[],
  smMaxPx: number
): ArtCallsiteSummary {
  const sourceRoots = [path.join(ROOT, 'src'), path.join(ROOT, 'app')];
  const files = sourceRoots
    .flatMap((dir) => walkFiles(dir))
    .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));

  let weaponCalls = 0;
  let passiveCalls = 0;
  let maxWeaponSize = 0;
  let maxWeaponLoc = 'none';
  let maxPassiveSize = 0;
  let maxPassiveLoc = 'none';

  for (const file of files) {
    const relPath = rel(file);
    const content = fs.readFileSync(file, 'utf8');

    // Enforce single automatic tier-selecting <WeaponArtIcon> entrypoint outside src/components/papercraft/
    const isPapercraftInternal = relPath.startsWith('src/components/papercraft/');
    if (!isPapercraftInternal && /\bNB3_WEAPON_ICONS(?:_HD)?\b/.test(content)) {
      errors.push(
        `${relPath} references NB3_WEAPON_ICONS directly — render via <WeaponArtIcon> or resolveWeaponArtSource() so automatic sm/hd resolution tiering is never bypassed.`
      );
    }

    if (!file.endsWith('.tsx')) continue;
    if (!content.includes('WeaponArtIcon') && !content.includes('PassiveArtIcon')) continue;

    const sf = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

    // Collect local variable initializers for resolving expressions like `size={weaponHeroSize}`
    const localConsts = new Map<string, ts.Expression>();
    const collectConsts = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        if (!localConsts.has(node.name.text)) {
          localConsts.set(node.name.text, node.initializer);
        }
      }
      ts.forEachChild(node, collectConsts);
    };
    collectConsts(sf);

    const visit = (node: ts.Node): void => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = ts.isIdentifier(node.tagName) ? node.tagName.text : '';
        if (tag === 'WeaponArtIcon' || tag === 'PassiveArtIcon') {
          const defaultSize = tag === 'WeaponArtIcon' ? 32 : 18;
          let sizeVal: number | null = defaultSize;
          let scaleVal = 1;
          let tierVal: string | null = null;
          let styleMaxDim: number | null = null;

          for (const attr of node.attributes.properties) {
            if (!ts.isJsxAttribute(attr) || !ts.isIdentifier(attr.name) || !attr.initializer) continue;
            const attrName = attr.name.text;
            if (attrName === 'size' && ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
              sizeVal = evalNumericMax(attr.initializer.expression, localConsts);
            } else if (attrName === 'scale' && ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
              const s = evalNumericMax(attr.initializer.expression, localConsts);
              if (s !== null && s > 1) scaleVal = s;
            } else if (attrName === 'tier') {
              if (ts.isStringLiteral(attr.initializer)) {
                tierVal = attr.initializer.text;
              } else if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
                tierVal = evalStringLiteral(attr.initializer.expression);
              }
            } else if (attrName === 'style' && ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
              styleMaxDim = extractInlineStyleMaxDim(attr.initializer.expression, localConsts);
            }
          }

          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          const loc = `${relPath}:${line}`;

          if (sizeVal === null) {
            errors.push(
              `${loc}: <${tag}> uses a non-static \`size\` expression that cannot be resolution-verified. Use a numeric literal, ternary, or local constant so CI can verify Retina sharpness.`
            );
          } else {
            const effectiveSize = Math.max(sizeVal, styleMaxDim ?? 0) * scaleVal;
            if (tag === 'WeaponArtIcon') {
              weaponCalls++;
              if (effectiveSize > maxWeaponSize) {
                maxWeaponSize = effectiveSize;
                maxWeaponLoc = loc;
              }
              if (tierVal === 'sm' && effectiveSize * 2 > smMaxPx) {
                errors.push(
                  `${loc}: <WeaponArtIcon size={${effectiveSize}} tier="sm"> forces low-res thumbnail at ${effectiveSize * 2}px @2x (> ${smMaxPx}px). Remove tier="sm" to use automatic resolution selection.`
                );
              }
              if (tierVal === 'hd' && effectiveSize <= 36) {
                errors.push(
                  `${loc}: <WeaponArtIcon size={${effectiveSize}} tier="hd"> forces HD hero texture on a tiny ${effectiveSize}pt icon. Remove tier="hd" so small icons stay lightweight.`
                );
              }
            } else {
              passiveCalls++;
              if (effectiveSize > maxPassiveSize) {
                maxPassiveSize = effectiveSize;
                maxPassiveLoc = loc;
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  return {
    weaponCalls,
    passiveCalls,
    maxWeaponSize,
    maxWeaponLoc,
    maxPassiveSize,
    maxPassiveLoc,
  };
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

  // 3. Papercraft NB3 assets (standard <= 3.5 MB, on-demand weapons-hd <= 2.4 MB, combined <= 5.8 MB)
  const papercraftFiles = walkFiles(path.join(ROOT, 'assets', 'papercraft'));
  let papercraftStandardBytes = 0;
  let papercraftHdBytes = 0;
  let papercraftMaxBytes = 0;
  const weaponSmAssets = new Map<string, { dims: ImageDims; bytes: number }>();
  const weaponHdAssets = new Map<string, { dims: ImageDims; bytes: number }>();
  let minPassiveMajorPx = Infinity;

  for (const file of papercraftFiles) {
    const relPath = rel(file);
    const ext = path.extname(file).toLowerCase();
    if (ext !== '.webp') {
      errors.push(`Non-WebP asset in assets/papercraft/: ${relPath} (must be optimized .webp).`);
      continue;
    }
    const buf = fs.readFileSync(file);
    const isWeaponHd = relPath.startsWith('assets/papercraft/weapons-hd/');
    const isWeaponSm = relPath.startsWith('assets/papercraft/weapons/');
    const isPassive = relPath.startsWith('assets/papercraft/passives/');
    if (isWeaponHd) papercraftHdBytes += buf.length;
    else papercraftStandardBytes += buf.length;
    if (buf.length > papercraftMaxBytes) papercraftMaxBytes = buf.length;

    const dims = readWebpDims(buf);
    if (!dims) {
      errors.push(`${relPath} is not a valid WebP image.`);
      continue;
    }
    if (buf.length > BUDGETS.papercraftFileMaxBytes) {
      errors.push(
        `${relPath} is ${fmtKb(buf.length)} (budget <= ${fmtKb(BUDGETS.papercraftFileMaxBytes)}).`
      );
    }
    if (Math.max(dims.w, dims.h) > BUDGETS.papercraftMaxEdge) {
      errors.push(
        `${relPath} is ${dims.w}x${dims.h} (max edge budget <= ${BUDGETS.papercraftMaxEdge}px).`
      );
    }
    if (dims.w * dims.h > BUDGETS.papercraftMaxPixels) {
      errors.push(
        `${relPath} has ${(dims.w * dims.h).toLocaleString()} px (budget <= ${BUDGETS.papercraftMaxPixels.toLocaleString()} px).`
      );
    }

    const slug = path.basename(file, '.webp');
    if (isWeaponSm) weaponSmAssets.set(slug, { dims, bytes: buf.length });
    else if (isWeaponHd) weaponHdAssets.set(slug, { dims, bytes: buf.length });
    else if (isPassive) minPassiveMajorPx = Math.min(minPassiveMajorPx, Math.max(dims.w, dims.h));
  }

  const papercraftTotalBytes = papercraftStandardBytes + papercraftHdBytes;
  if (papercraftStandardBytes > BUDGETS.papercraftStandardTotalMaxBytes) {
    errors.push(
      `assets/papercraft/ (standard non-HD) total size is ${(papercraftStandardBytes / MB).toFixed(2)} MB (budget <= ${(BUDGETS.papercraftStandardTotalMaxBytes / MB).toFixed(2)} MB).`
    );
  }
  if (papercraftHdBytes > BUDGETS.weaponHdTotalMaxBytes) {
    errors.push(
      `assets/papercraft/weapons-hd/ total size is ${(papercraftHdBytes / MB).toFixed(2)} MB (budget <= ${(BUDGETS.weaponHdTotalMaxBytes / MB).toFixed(2)} MB).`
    );
  }
  if (papercraftTotalBytes > BUDGETS.papercraftCombinedTotalMaxBytes) {
    errors.push(
      `assets/papercraft/ combined total size is ${(papercraftTotalBytes / MB).toFixed(2)} MB (budget <= ${(BUDGETS.papercraftCombinedTotalMaxBytes / MB).toFixed(2)} MB).`
    );
  }

  // 3b. Dual-tier Armory weapon art coverage, pixel/byte bounds, and static callsite Retina guardrails
  const iconAssetsPath = path.join(ROOT, 'src', 'components', 'papercraft', 'nb3IconAssets.ts');
  const iconAssetsSrc = fs.readFileSync(iconAssetsPath, 'utf8');
  const weaponMeta = parseWeaponIconRegistry(iconAssetsSrc);

  if (weaponMeta.smMaxPx <= 0 || weaponMeta.hdMinPx <= 0 || weaponMeta.hdMaxPx <= 0) {
    errors.push('Failed to parse WEAPON_ART_SM_MAX_PX / HD bounds from nb3IconAssets.ts.');
  }

  const preloadSrc = fs.readFileSync(
    path.join(ROOT, 'src', 'components', 'papercraft', 'nb3Preload.ts'),
    'utf8'
  );
  if (/NB3_WEAPON_ICONS_HD|weapons-hd/.test(preloadSrc)) {
    errors.push(
      'src/components/papercraft/nb3Preload.ts must never eagerly preload HD weapon assets at startup.'
    );
  }

  const armoryIdSet = new Set(ALL_ARMORY_WEAPON_IDS);
  let weaponSmTotalBytes = 0;
  let minWeaponSmMajorPx = Infinity;
  let minWeaponHdMajorPx = Infinity;
  let maxWeaponHdMajorPx = 0;

  for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
    const sm = weaponSmAssets.get(weaponId);
    const hd = weaponHdAssets.get(weaponId);
    if (!sm) {
      errors.push(`Armory weapon "${weaponId}" is missing sm icon assets/papercraft/weapons/${weaponId}.webp.`);
    }
    if (!hd) {
      errors.push(`Armory weapon "${weaponId}" is missing HD hero asset assets/papercraft/weapons-hd/${weaponId}.webp.`);
    }
    if (!weaponMeta.smSlugs.has(weaponId)) {
      errors.push(`Armory weapon "${weaponId}" is missing from NB3_WEAPON_ICONS in nb3IconAssets.ts.`);
    }
    if (!weaponMeta.hdSlugs.has(weaponId)) {
      errors.push(`Armory weapon "${weaponId}" is missing from NB3_WEAPON_ICONS_HD in nb3IconAssets.ts.`);
    }
    if (sm) {
      weaponSmTotalBytes += sm.bytes;
      const smMajor = Math.max(sm.dims.w, sm.dims.h);
      minWeaponSmMajorPx = Math.min(minWeaponSmMajorPx, smMajor);
      if (sm.bytes > BUDGETS.weaponSmMaxBytes) {
        errors.push(
          `assets/papercraft/weapons/${weaponId}.webp is ${fmtKb(sm.bytes)} (sm budget <= ${fmtKb(BUDGETS.weaponSmMaxBytes)}).`
        );
      }
      if (smMajor < weaponMeta.smMaxPx) {
        errors.push(
          `assets/papercraft/weapons/${weaponId}.webp is ${sm.dims.w}x${sm.dims.h} (major edge ${smMajor}px < WEAPON_ART_SM_MAX_PX ${weaponMeta.smMaxPx}px — would upscale before HD promotion!).`
        );
      }
      if (smMajor > BUDGETS.weaponSmMaxEdgeCeiling) {
        errors.push(
          `assets/papercraft/weapons/${weaponId}.webp is ${sm.dims.w}x${sm.dims.h} (sm ceiling <= ${BUDGETS.weaponSmMaxEdgeCeiling}px to keep list VRAM lean).`
        );
      }
    }
    if (hd) {
      const hdMajor = Math.max(hd.dims.w, hd.dims.h);
      minWeaponHdMajorPx = Math.min(minWeaponHdMajorPx, hdMajor);
      maxWeaponHdMajorPx = Math.max(maxWeaponHdMajorPx, hdMajor);
      if (hd.bytes > BUDGETS.weaponHdMaxBytes) {
        errors.push(
          `assets/papercraft/weapons-hd/${weaponId}.webp is ${fmtKb(hd.bytes)} (hd budget <= ${fmtKb(BUDGETS.weaponHdMaxBytes)}).`
        );
      }
      if (hdMajor < weaponMeta.hdMinPx) {
        errors.push(
          `assets/papercraft/weapons-hd/${weaponId}.webp is ${hd.dims.w}x${hd.dims.h} (major edge ${hdMajor}px < WEAPON_ART_HD_MIN_PX ${weaponMeta.hdMinPx}px).`
        );
      }
      if (hdMajor > weaponMeta.hdMaxPx) {
        errors.push(
          `assets/papercraft/weapons-hd/${weaponId}.webp is ${hd.dims.w}x${hd.dims.h} (major edge ${hdMajor}px > WEAPON_ART_HD_MAX_PX ${weaponMeta.hdMaxPx}px).`
        );
      }
    }
    if (sm && hd) {
      const arSm = sm.dims.w / sm.dims.h;
      const arHd = hd.dims.w / hd.dims.h;
      if (Math.abs(arSm - arHd) > BUDGETS.weaponAspectMaxDelta) {
        errors.push(
          `Weapon "${weaponId}" aspect mismatch between sm (${sm.dims.w}x${sm.dims.h}) and hd (${hd.dims.w}x${hd.dims.h}) — repack both tiers from the same source PNG.`
        );
      }
    }
  }

  for (const slug of weaponSmAssets.keys()) {
    if (!armoryIdSet.has(slug)) {
      errors.push(`Orphan sm weapon asset assets/papercraft/weapons/${slug}.webp is not in ALL_ARMORY_WEAPON_IDS.`);
    }
  }
  for (const slug of weaponHdAssets.keys()) {
    if (!armoryIdSet.has(slug)) {
      errors.push(`Orphan hd weapon asset assets/papercraft/weapons-hd/${slug}.webp is not in ALL_ARMORY_WEAPON_IDS.`);
    }
  }
  if (weaponSmTotalBytes > BUDGETS.weaponSmTotalMaxBytes) {
    errors.push(
      `assets/papercraft/weapons/ total size is ${fmtKb(weaponSmTotalBytes)} (budget <= ${fmtKb(BUDGETS.weaponSmTotalMaxBytes)}).`
    );
  }

  const callsiteSummary = auditArtIconCallsites(errors, weaponMeta.smMaxPx);
  const requiredWeaponHdPx = Math.floor(
    callsiteSummary.maxWeaponSize * BUDGETS.minRetinaDensityRatio
  );
  if (
    Number.isFinite(minWeaponHdMajorPx) &&
    requiredWeaponHdPx > minWeaponHdMajorPx
  ) {
    errors.push(
      `Largest <WeaponArtIcon> is ${callsiteSummary.maxWeaponSize}pt at ${callsiteSummary.maxWeaponLoc} (requires >= ${requiredWeaponHdPx}px at ${BUDGETS.minRetinaDensityRatio}× Retina), but smallest HD weapon asset is only ${minWeaponHdMajorPx}px.`
    );
  }
  const requiredPassivePx = Math.floor(
    callsiteSummary.maxPassiveSize * BUDGETS.minRetinaDensityRatio
  );
  if (
    Number.isFinite(minPassiveMajorPx) &&
    requiredPassivePx > minPassiveMajorPx
  ) {
    errors.push(
      `Largest <PassiveArtIcon> is ${callsiteSummary.maxPassiveSize}pt at ${callsiteSummary.maxPassiveLoc} (requires >= ${requiredPassivePx}px at ${BUDGETS.minRetinaDensityRatio}× Retina), but smallest passive asset is only ${minPassiveMajorPx}px — add a dual-tier passives-hd/ set.`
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
      `${papercraftFiles.length} WebP papercraft (std ${(papercraftStandardBytes / MB).toFixed(2)} MB + on-demand hd ${(papercraftHdBytes / MB).toFixed(2)} MB, max ${fmtKb(papercraftMaxBytes)}), ` +
      `weapon tiers (${weaponSmAssets.size}/${ALL_ARMORY_WEAPON_IDS.length} sm >=${minWeaponSmMajorPx}px [${fmtKb(weaponSmTotalBytes)}] + hd ${minWeaponHdMajorPx}–${maxWeaponHdMajorPx}px [${(papercraftHdBytes / MB).toFixed(2)} MB]; ${callsiteSummary.weaponCalls} callsites max ${callsiteSummary.maxWeaponSize}pt @ ${callsiteSummary.maxWeaponLoc}; ${callsiteSummary.passiveCalls} passive callsites max ${callsiteSummary.maxPassiveSize}pt), ` +
      `${textureFiles.length} WebP textures (${fmtKb(texturesTotalBytes)}), ` +
      `public/_headers immutable OK, babel omitNativeOnlyData OK.`
  );
}

main();
