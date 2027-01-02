/**
 * Permanent Terminology Guardrail (`scripts/validate-terminology.ts`).
 *
 * Enforces ZERO standalone "set" / "sets" (trademark risk; always use "match" / "matches")
 * AND ZERO player-facing gamer jargon / engine shorthand (`proc`/`procs`, `CLIMB!`, raw
 * internal trait keys like `"Turned off number"` / `"Eased number"`) across:
 *   1. All `src/**` and `app/**` TypeScript/TSX files via ESLint rule `trioevo-copy/no-set-term`
 *      (excluding only offline CLI balance reports under `src/lab/balance/**`).
 *   2. All static player-facing web/config files (`public/**\/*.html`, `public/manifest.json`,
 *      `app.config.js`), scanning visible HTML text, meta/JSON-LD descriptions, and config text
 *      while ignoring script/style blocks and asset URLs.
 *   3. Player-facing Summit Peak copy modules (`PLAYER_COPY_JARGON_FILES`), scanning string
 *      and template literals while skipping comments and regex literals.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ESLint } from 'eslint';

const REPO_ROOT = path.resolve(__dirname, '..');
const SET_WORD_RE = /(?<![A-Za-z0-9_$])sets?(?![A-Za-z0-9_])/i;

/**
 * Banned gamer jargon, engine shorthand, and raw internal trait names in player-facing copy.
 * (`CLIMB!` is case-sensitive so plain English "all climb!" stays legal.)
 */
const PLAYER_COPY_JARGON_RULES: readonly { label: string; re: RegExp }[] = [
  { label: 'gamer jargon "proc(s)"', re: /\bprocs?\b/i },
  { label: 'engine shorthand "CLIMB!"', re: /\bCLIMB!/ },
  { label: 'raw internal trait key', re: /\b(?:Turned off|Eased)\s+(?:number|shape|color|shading)\b/ },
];

/** Player-facing copy modules scanned for banned jargon/shorthand. */
const PLAYER_COPY_JARGON_FILES: readonly string[] = [
  'src/lab/itemHow.ts',
  'src/lab/itemBullets.ts',
  'src/lab/weaponUpgrades.ts',
  'src/lab/LabBullets.tsx',
  'src/lab/LabItemExplain.tsx',
  'src/lab/LabItemDemo.tsx',
  'src/lab/itemScene.ts',
];

interface Violation {
  file: string;
  line: number;
  word: string;
  snippet: string;
}

function walkFiles(dir: string, exts: ReadonlySet<string>, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'node_modules' || ent.name === '.git') continue;
      walkFiles(full, exts, out);
    } else if (exts.has(path.extname(ent.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

function scanHtmlFile(absPath: string, violations: Violation[]) {
  const rel = path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');
  const raw = fs.readFileSync(absPath, 'utf8');

  // Remove inline <style>...</style> and non-JSON-LD <script>...</script> blocks while preserving line numbers.
  const blankLines = (match: string) => match.replace(/[^\n]/g, ' ');
  const stripped = raw
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, blankLines)
    .replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/gi, blankLines);

  const lines = stripped.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Extract player-visible pieces from each HTML line:
    //  a) text outside tags, b) content="..." / alt="..." / title="..." / aria-label="..." attrs,
    //  c) JSON-LD string fields ("description", "text", "name").
    const visiblePieces: string[] = [];

    for (const m of line.matchAll(/\b(?:content|alt|title|aria-label)\s*=\s*"([^"]*)"/gi)) {
      visiblePieces.push(m[1]);
    }
    const textOnly = line.replace(/<[^>]+>/g, ' ').trim();
    if (textOnly) visiblePieces.push(textOnly);

    for (const piece of visiblePieces) {
      // Ignore asset paths / URLs like "/about/01-spot-a-set.webp"
      const withoutUrls = piece.replace(/(?:https?:\/\/|\/)\S+/g, ' ');
      const hit = SET_WORD_RE.exec(withoutUrls);
      if (hit) {
        violations.push({
          file: rel,
          line: i + 1,
          word: hit[0],
          snippet: piece.trim().slice(0, 120),
        });
        break;
      }
    }
  }
}

function scanJsonOrConfigFile(absPath: string, violations: Violation[]) {
  const rel = path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');
  const lines = fs.readFileSync(absPath, 'utf8').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(\/\/|\*)/.test(line)) continue;
    for (const m of line.matchAll(/(["'])((?:\\.|(?!\1).)*)\1/g)) {
      const text = m[2];
      if (/^(?:\/|https?:\/\/)\S+$/.test(text.trim())) continue;
      const hit = SET_WORD_RE.exec(text);
      if (hit) {
        violations.push({
          file: rel,
          line: i + 1,
          word: hit[0],
          snippet: text.trim().slice(0, 120),
        });
        break;
      }
    }
  }
}

function scanPlayerCopyJargon(absPath: string, violations: Violation[]) {
  const rel = path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');
  const src = fs.readFileSync(absPath, 'utf8');
  let line = 1;
  let i = 0;

  const checkChunk = (chunk: string, startLine: number) => {
    for (const rule of PLAYER_COPY_JARGON_RULES) {
      const hit = rule.re.exec(chunk);
      if (hit) {
        violations.push({
          file: rel,
          line: startLine,
          word: `${hit[0]} (${rule.label})`,
          snippet: chunk.trim().replace(/\s+/g, ' ').slice(0, 120),
        });
      }
    }
  };

  // Minimal TS/TSX scanner that inspects only string & template literal text (skipping comments and regex literals).
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line += 1;
        i += 1;
      }
      i += 2;
      continue;
    }
    // Single- or double-quoted string literal
    if (ch === '\'' || ch === '"') {
      const quote = ch;
      const startLine = line;
      i += 1;
      let buf = '';
      while (i < src.length && src[i] !== quote) {
        if (src[i] === '\\' && i + 1 < src.length) {
          if (src[i + 1] === '\n') line += 1;
          buf += src[i + 1];
          i += 2;
          continue;
        }
        if (src[i] === '\n') {
          line += 1;
          break;
        }
        buf += src[i];
        i += 1;
      }
      if (src[i] === quote) i += 1;
      checkChunk(buf, startLine);
      continue;
    }
    // Template literal (scan static text outside `${...}` expressions)
    if (ch === '`') {
      const startLine = line;
      i += 1;
      let buf = '';
      while (i < src.length && src[i] !== '`') {
        if (src[i] === '\\' && i + 1 < src.length) {
          if (src[i + 1] === '\n') line += 1;
          buf += src[i + 1];
          i += 2;
          continue;
        }
        if (src[i] === '$' && src[i + 1] === '{') {
          buf += ' ';
          i += 2;
          let depth = 1;
          while (i < src.length && depth > 0) {
            if (src[i] === '\n') line += 1;
            else if (src[i] === '{') depth += 1;
            else if (src[i] === '}') depth -= 1;
            i += 1;
          }
          continue;
        }
        if (src[i] === '\n') line += 1;
        buf += src[i];
        i += 1;
      }
      if (src[i] === '`') i += 1;
      checkChunk(buf, startLine);
      continue;
    }
    // Skip regex literals `/.../` after typical expression-start punctuation/keywords
    if (ch === '/') {
      let prevIdx = i - 1;
      while (prevIdx >= 0 && /\s/.test(src[prevIdx])) prevIdx -= 1;
      const prev = prevIdx >= 0 ? src[prevIdx] : '';
      if ('=(,:[!&|?;{'.includes(prev)) {
        i += 1;
        let inClass = false;
        while (i < src.length && src[i] !== '\n') {
          if (src[i] === '\\') {
            i += 2;
            continue;
          }
          if (src[i] === '[') inClass = true;
          else if (src[i] === ']') inClass = false;
          else if (src[i] === '/' && !inClass) {
            i += 1;
            while (i < src.length && /[a-z]/i.test(src[i])) i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }
    }

    i += 1;
  }
}

async function main() {
  const violations: Violation[] = [];

  // 1. Run ESLint `trioevo-copy/no-set-term` over all src/** and app/**
  const eslint = new ESLint({
    cwd: REPO_ROOT,
    overrideConfigFile: path.join(REPO_ROOT, 'eslint.config.js'),
  });
  const results = await eslint.lintFiles(['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}']);
  for (const res of results) {
    const rel = path.relative(REPO_ROOT, res.filePath).replace(/\\/g, '/');
    for (const msg of res.messages) {
      if (msg.ruleId === 'trioevo-copy/no-set-term') {
        violations.push({
          file: rel,
          line: msg.line,
          word: msg.message.match(/"([^"]+)"/)?.[1] ?? 'set',
          snippet: msg.message,
        });
      }
    }
  }

  // 2. Scan public/**/*.html, public/manifest.json, and app.config.js
  for (const htmlFile of walkFiles(path.join(REPO_ROOT, 'public'), new Set(['.html']))) {
    scanHtmlFile(htmlFile, violations);
  }
  for (const extra of ['public/manifest.json', 'app.config.js']) {
    const abs = path.join(REPO_ROOT, extra);
    if (fs.existsSync(abs)) scanJsonOrConfigFile(abs, violations);
  }

  // 3. Scan player-facing Summit Peak copy files for banned gamer jargon, shorthand, and raw internal trait keys
  for (const relPath of PLAYER_COPY_JARGON_FILES) {
    const abs = path.join(REPO_ROOT, relPath);
    if (fs.existsSync(abs)) scanPlayerCopyJargon(abs, violations);
  }

  if (violations.length > 0) {
    const byFile = new Map<string, Violation[]>();
    for (const v of violations) {
      const list = byFile.get(v.file) ?? [];
      list.push(v);
      byFile.set(v.file, list);
    }
    console.error(`\n✗ Terminology guardrail FAILED (${violations.length} violation(s) across ${byFile.size} file(s)):`);
    for (const [file, list] of [...byFile.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      console.error(`  ${file} (${list.length}):`);
      for (const v of list.slice(0, 8)) {
        console.error(`    L${v.line} [${v.word}]: ${v.snippet}`);
      }
      if (list.length > 8) console.error(`    ... +${list.length - 8} more`);
    }
    process.exit(1);
  }

  console.log('✓ Terminology guardrail passed: 0 player-facing "set"/"sets" or banned jargon terms across src/, app/, public/, and app.config.js.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
