#!/usr/bin/env npx tsx
/**
 * Icon Validation Script
 *
 * Validates that:
 *  1. Every key registered in `ICON_REGISTRY` inside `src/components/Icon.tsx`
 *     resolves to a declared asset binding whose target file exists on disk.
 *  2. Zero legacy monochrome game-icons SVG files (`assets/icons/<author>/*.svg`)
 *     are imported in `src/components/Icon.tsx` (only `discord-symbol.svg` is permitted
 *     as an SVG; all gameplay/UI icons use papercraft WebP stickers).
 *
 * Usage:
 *   npx tsx scripts/validate-icons.ts
 *   npm run validate:icons
 */

import * as fs from 'fs';
import * as path from 'path';

const ICON_FILE = path.join(__dirname, '../src/components/Icon.tsx');
const ICON_DIR = path.dirname(ICON_FILE);

interface RegistryEntry {
  key: string;
  symbol: string;
}

function parseIconFile(): {
  bindings: Map<string, string>;
  entries: RegistryEntry[];
  legacySvgImports: string[];
} {
  const content = fs.readFileSync(ICON_FILE, 'utf-8');
  const bindings = new Map<string, string>();
  const legacySvgImports: string[] = [];

  // Static ES imports (e.g. `import DiscordSymbol from '../../assets/icons/discord-symbol.svg';`)
  const importRe = /^\s*import\s+(\w+)\s+from\s+['"]([^'"]+)['"]\s*;/gm;
  let m: RegExpExecArray | null;
  while ((m = importRe.exec(content)) !== null) {
    const [, sym, rel] = m;
    if (rel.startsWith('.')) {
      bindings.set(sym, rel);
      if (rel.includes('assets/icons/') && !rel.endsWith('discord-symbol.svg')) {
        legacySvgImports.push(rel);
      }
    }
  }

  // Static require bindings (e.g. `const ART_FOO = require('../../assets/papercraft/...') as ...;`)
  const reqRe = /^\s*const\s+(\w+)\s*=\s*require\(['"]([^'"]+)['"]\)/gm;
  while ((m = reqRe.exec(content)) !== null) {
    const [, sym, rel] = m;
    bindings.set(sym, rel);
    if (rel.includes('assets/icons/') && !rel.endsWith('discord-symbol.svg')) {
      legacySvgImports.push(rel);
    }
  }

  const registryMatch = content.match(/const ICON_REGISTRY\s*=\s*\{([\s\S]*?)\}\s*as\s*const/);
  if (!registryMatch) {
    console.error('Could not find ICON_REGISTRY in src/components/Icon.tsx');
    process.exit(1);
  }

  const entries: RegistryEntry[] = [];
  const entryRe = /^\s*'([^']+)':\s*(\w+)\s*,?\s*$/gm;
  while ((m = entryRe.exec(registryMatch[1])) !== null) {
    entries.push({ key: m[1], symbol: m[2] });
  }

  return { bindings, entries, legacySvgImports };
}

function main() {
  console.log('Validating papercraft icon registry...\n');

  const { bindings, entries, legacySvgImports } = parseIconFile();
  console.log(`Found ${entries.length} icons in ICON_REGISTRY (${bindings.size} asset bindings)\n`);

  const errors: string[] = [];

  if (legacySvgImports.length > 0) {
    for (const rel of legacySvgImports) {
      errors.push(`Legacy monochrome SVG import disallowed: ${rel}`);
    }
  }

  const uniqueAssets = new Set<string>();
  for (const { key, symbol } of entries) {
    const rel = bindings.get(symbol);
    if (!rel) {
      errors.push(`Unresolved binding "${symbol}" for key "${key}"`);
      continue;
    }
    const absPath = path.resolve(ICON_DIR, rel);
    if (!fs.existsSync(absPath)) {
      errors.push(`Missing asset for "${key}" (${symbol}): ${absPath}`);
      continue;
    }
    uniqueAssets.add(absPath);
  }

  if (errors.length === 0) {
    console.log(`✓ All ${entries.length} icons validated cleanly across ${uniqueAssets.size} on-disk assets!`);
    console.log('✓ Zero legacy monochrome game-icons SVG imports found.');
    process.exit(0);
  }

  console.error(`✗ ${errors.length} icon validation error(s):\n`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

main();
