#!/usr/bin/env node
/**
 * Cut the painted item pictures into their loose pieces.
 *
 * usage: items.mjs <pictures dir>
 * Writes assets/heroes/items/<item>-<piece>.webp and src/heroes/itemArt.generated.ts.
 * Pieces lie in one row, so the widest empty columns are the cuts. Widths (rig units) come from itemSizes.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { EDGE_FROM, RIM_PX, pack, packAll, pieces, r2, rimOf } from './paint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..');
const ITEMS = JSON.parse(fs.readFileSync(path.join(HERE, 'items.json'), 'utf8'));
const SIZES = JSON.parse(fs.readFileSync(path.join(HERE, 'itemSizes.json'), 'utf8'));
const IN = path.resolve(process.argv[2]), OUT = path.join(ROOT, 'assets/heroes/items');
const TABLE = path.join(ROOT, 'src/heroes/itemArt.generated.ts');
const PX = 7.6, out = id => path.join(OUT, `${id}.webp`);

fs.mkdirSync(OUT, { recursive: true });
const rows = [];
for (const [item, parts] of Object.entries(ITEMS)) {
  const names = Object.keys(parts), cut = pieces(PNG.sync.read(fs.readFileSync(path.join(IN, `${item}.png`))), names.length);
  const cells = names.map((name, i) => {
    const w = SIZES[item][name], png = cut[i], h = r2(w * png.height / png.width), id = `${item}-${name}`;
    pack(png, out(id), Math.max(40, w * PX));
    let edge = '';
    if (w >= EDGE_FROM) { const r = rimOf(png, png.width / w); pack(r.png, out(`${id}-rim`), (w + r.pad * 2) * RIM_PX); edge = `, rim: require('../../assets/heroes/items/${id}-rim.webp'), rimPad: ${r2(r.pad)}`; }
    return `    ${name}: { src: require('../../assets/heroes/items/${id}.webp'), w: ${w}, h: ${h}${edge} },`;
  });
  rows.push(`  ${item}: {\n${cells.join('\n')}\n  },`);
}
const count = await packAll();
fs.writeFileSync(TABLE, `// Written by scripts/art/heroes/items.mjs. Do not edit by hand.\nimport type { ItemArtTable } from './living';\n\n/** The painted pieces of every living item. Sizes are in the rig's 0..100 space. */\nexport const ITEM_ART = {\n${rows.join('\n')}\n} as const satisfies ItemArtTable;\n`);
console.log(`${rows.length} items, ${count} pictures`);
