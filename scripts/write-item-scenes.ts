#!/usr/bin/env npx tsx
/**
 * Finds the clearest demo of every item for the page behind its "?" and keeps the way to it (`npm run scenes:write`).
 * Run it when `__tests__/labItemExplain.test.tsx` says that an item no longer does anything in its scene.
 *
 * Usage: npx tsx scripts/write-item-scenes.ts [--print] [--only relic:hot-spot]   (five processes, about 20 seconds)
 */
import { execFile } from 'child_process';
import fs from 'fs';
import Module from 'module';
import os from 'os';
import path from 'path';

const mod = Module as unknown as { _load: (r: string, p: NodeModule | null, m: boolean) => unknown };
const load = mod._load;
mod._load = function patched(request, parent, isMain) {
  if (request === 'react-native') return { Platform: { OS: 'web', select: (o: Record<string, unknown>) => o.web ?? o.default }, AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) } };
  if (request === 'react-native-reanimated') return { Easing: { bezier: () => (t: number) => t, linear: (t: number) => t }, ReduceMotion: { Never: 'never', Always: 'always', System: 'system' } };
  if (request === 'react-native-mmkv') { class M { getString() { return undefined; } set() {} remove() {} delete() {} } return { createMMKV: () => new M(), MMKV: M }; }
  return load.call(this, request, parent, isMain);
};
const arg = (name: string): string | undefined => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined; };

const TARGET = path.join(__dirname, '../src/lab/itemScenes.json'), PARTS = 5;
const write = (out: Record<string, unknown>, file: string) => fs.writeFileSync(file, `{\n${Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);

/** Every part looks through its share of the items, and the shares are put together at the end. */
async function inParts() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'item-scenes-'));
  const files = Array.from({ length: PARTS }, (_, i) => path.join(dir, `${i + 1}.json`));
  const print = process.argv.includes('--print') ? ['--print'] : [];
  await Promise.all(files.map((file, i) => new Promise<void>((resolve, reject) => {
    execFile('npx', ['tsx', __filename, '--part', `${i + 1}/${PARTS}`, '--out', file, ...print], { maxBuffer: 1 << 26 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${err.message}\n${stderr}`));
      else { if (print.length) console.log(stdout); resolve(); }
    });
  })));
  const out = Object.assign({}, ...files.map(f => JSON.parse(fs.readFileSync(f, 'utf8')))) as Record<string, unknown>;
  write(out, TARGET);
  fs.rmSync(dir, { recursive: true });
  console.log(`${Object.keys(out).length} scenes`);
}

async function main() {
  if (!arg('part') && !arg('only')) return inParts();
  const { LAB_CRIMSON_DARES, LAB_FIGHTER_PASSIVES, LAB_RELICS, LAB_SHOP_CRAFTS, LAB_WEAPONS } = await import('../src/lab/catalog');
  const { sayAfter, sayBeat, searchItemScene } = await import('../src/lab/itemScene');
  const all = [
    ...LAB_WEAPONS.flatMap(w => [`weapon:${w.id}`, `weapon:${w.id}:A`, `weapon:${w.id}:B`]),
    ...LAB_RELICS.map(r => `relic:${r.id}`),
    ...LAB_SHOP_CRAFTS.map(c => `craft:${c.id}`),
    ...LAB_CRIMSON_DARES.map(d => `dare:${d.id}`),
    ...LAB_FIGHTER_PASSIVES.map(f => `hero:${f.fighter}`),
  ];
  const only = arg('only'), [part, parts] = (arg('part') ?? '1/1').split('/').map(Number);
  const out: Record<string, unknown> = {};
  for (const ref of all.filter((r, i) => (only ? r.startsWith(only) : i % parts === part - 1))) {
    const found = searchItemScene(ref, 16, true);
    if (found) out[ref] = found.recipe;
    if (process.argv.includes('--print')) {
      console.log(found
        ? `${ref}\n    ${found.scene.beats.map(b => `[${b.affectedSlots.join('.')}] ${sayBeat(b)}`).join('\n    ')}\n    AFTER: ${sayAfter(found.scene)}`
        : `${ref}\n    NO SCENE`);
    }
  }
  if (only) return;
  write(out, arg('out') ?? TARGET);
  console.log(`${Object.keys(out).length} scenes of ${all.length} items`);
}
void main();
