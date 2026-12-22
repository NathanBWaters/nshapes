/**
 * Permanent CI Trademark Guardrail:
 * Ensures zero case-insensitive occurrences of forbidden third-party game trademarks
 * remain anywhere in TrioEvo source code, tests, scripts, docs, public pages,
 * Remotion scenes, agent skills, or Cloudflare Workers.
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');

const SCAN_TARGETS: readonly string[] = [
  'src',
  '__tests__',
  'e2e',
  'scripts',
  'docs',
  'public',
  'remotion',
  '.agents',
  'AGENTS.md',
  'workers',
];

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'assets',
  '.wrangler',
  '.expo',
  'out',
]);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.svgz',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.mp3',
  '.mp4',
  '.wav',
  '.ogg',
  '.webm',
  '.pdf',
  '.zip',
  '.gz',
  '.tar',
  '.wasm',
  '.sqlite',
  '.db',
  '.icns',
  '.mov',
]);

// Constructed dynamically so this guardrail file itself contains zero literal matches.
const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  new RegExp(['bro', 'tato'].join(''), 'i'),
];

const toRel = (absPath: string): string =>
  path.relative(ROOT, absPath).split(path.sep).join('/');

function collectFiles(targets: readonly string[]): string[] {
  const files: string[] = [];

  const visit = (absPath: string): void => {
    if (!fs.existsSync(absPath)) return;
    const stat = fs.lstatSync(absPath);
    if (stat.isSymbolicLink()) return;
    if (stat.isFile()) {
      const ext = path.extname(absPath).toLowerCase();
      if (!BINARY_EXTENSIONS.has(ext)) {
        files.push(absPath);
      }
      return;
    }
    if (!stat.isDirectory()) return;

    for (const entry of fs.readdirSync(absPath, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          visit(path.join(absPath, entry.name));
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!BINARY_EXTENSIONS.has(ext)) {
          files.push(path.join(absPath, entry.name));
        }
      }
    }
  };

  for (const target of targets) {
    visit(path.join(ROOT, target));
  }

  return files.sort();
}

describe('no third-party trademark guardrails', () => {
  it('contains zero case-insensitive occurrences of forbidden trademarks across the repository', () => {
    const files = collectFiles(SCAN_TARGETS);
    expect(files.length).toBeGreaterThan(0);

    const matches: string[] = [];
    for (const absPath of files) {
      const content = fs.readFileSync(absPath, 'utf8');
      if (!FORBIDDEN_PATTERNS.some(re => re.test(content))) continue;

      const relPath = toRel(absPath);
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (FORBIDDEN_PATTERNS.some(re => re.test(line))) {
          const snippet = line.trim().slice(0, 140);
          matches.push(`${relPath}:${i + 1}: ${snippet}`);
        }
      }
    }

    expect(matches).toEqual([]);
  });
});
