#!/usr/bin/env npx tsx
/**
 * Icon Validation Script (`npm run validate:icons`).
 * Verifies every `ICON_REGISTRY` key resolves to an on-disk asset and bans legacy game-icons SVGs.
 */
import * as fs from 'fs';
import * as path from 'path';

const ICON_FILE = path.join(__dirname, '../src/components/Icon.tsx');
const ICON_DIR = path.dirname(ICON_FILE);

function main() {
  console.log('Validating papercraft icon registry...\n');
  const content = fs.readFileSync(ICON_FILE, 'utf-8');
  const bindings = new Map<string, string>();
  const legacySvgImports: string[] = [];

  for (const re of [/^\s*import\s+(\w+)\s+from\s+['"]([^'"]+)['"]\s*;/gm, /^\s*const\s+(\w+)\s*=\s*require\(['"]([^'"]+)['"]\)/gm]) {
    for (const [, sym, rel] of content.matchAll(re)) {
      if (!rel.startsWith('.')) continue;
      bindings.set(sym, rel);
      if (rel.includes('assets/icons/') && !rel.endsWith('discord-symbol.svg')) legacySvgImports.push(rel);
    }
  }

  const registryMatch = content.match(/const ICON_REGISTRY\s*=\s*\{([\s\S]*?)\}\s*as\s*const/);
  if (!registryMatch) { console.error('Could not find ICON_REGISTRY in src/components/Icon.tsx'); process.exit(1); }

  const entries = Array.from(registryMatch[1].matchAll(/^\s*'([^']+)':\s*(\w+)\s*,?\s*$/gm), ([, key, symbol]) => ({ key, symbol }));
  console.log(`Found ${entries.length} icons in ICON_REGISTRY (${bindings.size} asset bindings)\n`);

  const errors = legacySvgImports.map(rel => `Legacy monochrome SVG import disallowed: ${rel}`);
  const uniqueAssets = new Set<string>();
  for (const { key, symbol } of entries) {
    const rel = bindings.get(symbol);
    if (!rel) { errors.push(`Unresolved binding "${symbol}" for key "${key}"`); continue; }
    const absPath = path.resolve(ICON_DIR, rel);
    if (!fs.existsSync(absPath)) { errors.push(`Missing asset for "${key}" (${symbol}): ${absPath}`); continue; }
    uniqueAssets.add(absPath);
  }

  if (!errors.length) {
    console.log(`✓ All ${entries.length} icons validated cleanly across ${uniqueAssets.size} on-disk assets!`);
    console.log('✓ Zero legacy monochrome game-icons SVG imports found.');
    process.exit(0);
  }
  console.error(`✗ ${errors.length} icon validation error(s):\n${errors.map(e => `  - ${e}`).join('\n')}`);
  process.exit(1);
}

main();
