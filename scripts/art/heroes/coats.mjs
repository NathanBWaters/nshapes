#!/usr/bin/env node
/**
 * Dye the painted heroes: same brushwork, outlines and joints, other colours.
 *
 * usage: coats.mjs palette [hero ...]   print each hero's main colours
 *        coats.mjs dye [hero ...]       write assets/heroes/<hero>/coats/<coat>/<part>.webp and src/heroes/coats.generated.ts
 *
 * coats.json: every dye is [from, to, reach]. A pixel takes a dye by how near it is to `from` (in OKLab);
 * its own light and shade is kept, so fur stays painted.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { run, soft, tmp, toHex, toLab, toRgb } from './paint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), ART = path.join(ROOT, 'assets/heroes');
const HEROES = Object.keys(JSON.parse(fs.readFileSync(path.join(HERE, 'heroes.json'), 'utf8')));
const PARTS = ['tail', 'torso', 'footL', 'footR', 'armL', 'armR', 'earL', 'earR', 'head', 'nose'];

const hex = h => toLab(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));

async function decode(file) {
  const out = path.join(tmp, `${Math.random().toString(36).slice(2)}.png`);
  await run('dwebp', ['-quiet', file, '-o', out]);
  return PNG.sync.read(fs.readFileSync(out));
}

/** The dyed colour of one Lab pixel. Weights compete, so a pixel between two dyes takes a mix, not both. */
function dye(p, swaps) {
  let sum = 0; const w = [];
  for (const s of swaps) {
    const dl = (p[0] - s.from[0]) * 0.55, da = p[1] - s.from[1], db = p[2] - s.from[2];
    const near = Math.exp(-((dl * dl + (da * da + db * db) * 2.2) / (s.reach * s.reach)));
    w.push(near); sum += near;
  }
  if (sum < 0.02) return p;
  // The nearest dye takes nearly all of it: white fur next to brown fur must stay white.
  const total = Math.min(1, sum * 1.9), best = w.reduce((n, v) => n + v ** 4, 0), out = [0, 0, 0];
  swaps.forEach((s, i) => {
    const k = w[i] ** 4 / best, span = s.to[0] / s.from[0];
    out[0] += k * Math.min(0.985, s.to[0] + (p[0] - s.from[0]) * Math.min(1.25, Math.max(0.75, span)));
    out[1] += k * (s.to[1] + (p[1] - s.from[1]) * 0.45); out[2] += k * (s.to[2] + (p[2] - s.from[2]) * 0.45);
  });
  // The brown ink stays ink, unless a dye asks for something as dark as that.
  const ink = swaps.some(s => s.from[0] < 0.4) ? soft(p[0], 0.16, 0.24) : soft(p[0], 0.33, 0.47), t = total * ink;
  return [p[0] + (out[0] - p[0]) * t, p[1] + (out[1] - p[1]) * t, p[2] + (out[2] - p[2]) * t];
}

async function palette(hero) {
  const px = [];
  for (const part of PARTS) {
    const f = path.join(ART, hero, `${part}.webp`); if (part === 'nose' || !fs.existsSync(f)) continue;
    const { data } = await decode(f);
    for (let i = 0; i < data.length; i += 4 * 23) if (data[i + 3] > 200) px.push(toLab(data[i], data[i + 1], data[i + 2]));
  }
  let c = Array.from({ length: 7 }, (_, i) => px[Math.floor((px.length * (i + 0.5)) / 7)]), n;
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  for (let k = 0; k < 25; k++) {
    const sum = c.map(() => [0, 0, 0]); n = c.map(() => 0);
    for (const p of px) { let b = 0; for (let i = 1; i < 7; i++) if (d2(p, c[i]) < d2(p, c[b])) b = i; n[b]++; for (let j = 0; j < 3; j++) sum[b][j] += p[j]; }
    c = c.map((o, i) => (n[i] ? sum[i].map(v => v / n[i]) : o));
  }
  return `${hero.padEnd(16)} ${c.map((v, i) => [n[i], toHex(toRgb(v))]).sort((a, b) => b[0] - a[0]).map(([k, h]) => `${h}:${Math.round((k * 100) / px.length)}`).join(' ')}`;
}

async function dyeAll(todo) {
  const COATS = JSON.parse(fs.readFileSync(path.join(HERE, 'coats.json'), 'utf8')), packs = [];
  const faces = fs.readFileSync(path.join(ROOT, 'src/heroes/faces.ts'), 'utf8');
  const lids = Object.fromEntries(HEROES.map(h => [h, faces.slice(faces.indexOf(`  ${h}: {`)).match(/lidColor: '(#\w{6})'/)[1]]));
  // Brows that are a dab of fur take the dye; drawn ones stay ink.
  const brows = Object.fromEntries(HEROES.map(h => { const at = faces.indexOf(`  ${h}: {`), m = faces.slice(at, faces.indexOf('\n  },', at)).match(/kind: 'dab', color: '(#\w{6})'/); return [h, m?.[1]]; }));
  const read = Object.fromEntries(Object.entries(COATS).map(([h, cs]) => [h, Object.fromEntries(Object.entries(cs).map(([id, c]) => [id, { ...c, swaps: c.dyes.map(([from, to, reach = 0.13]) => ({ from: hex(from), to: hex(to), reach })) }]))]));
  for (const hero of todo) for (const [id, coat] of Object.entries(read[hero])) {
    const dir = path.join(ART, hero, 'coats', id); fs.mkdirSync(dir, { recursive: true });
    for (const part of PARTS) {
      const f = path.join(ART, hero, `${part}.webp`); if (!fs.existsSync(f)) continue;
      const png = await decode(f), { data } = png, seen = new Map();
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]; let q = seen.get(key);
        if (!q) { q = toRgb(dye(toLab(data[i], data[i + 1], data[i + 2]), coat.swaps)); seen.set(key, q); }
        data[i] = q[0]; data[i + 1] = q[1]; data[i + 2] = q[2];
      }
      const t = path.join(tmp, `${hero}-${id}-${part}.png`); fs.writeFileSync(t, PNG.sync.write(png));
      packs.push(() => run('cwebp', ['-quiet', '-q', '84', '-alpha_q', '90', '-m', '6', '-sharp_yuv', t, '-o', path.join(dir, `${part}.webp`)]));
    }
  }
  for (let i = 0; i < packs.length; i += 6) await Promise.all(packs.slice(i, i + 6).map(p => p()));
  const rows = HEROES.filter(h => COATS[h]).map(h => `  ${h}: {\n${Object.entries(read[h]).map(([id, c]) => {
    const have = PARTS.filter(p => fs.existsSync(path.join(ART, h, `${p}.webp`)));
    return `    ${id}: {\n      name: ${JSON.stringify(c.name)}, swatch: '${c.swatch}', lidColor: '${toHex(toRgb(dye(hex(lids[h]), c.swaps)))}',${brows[h] ? ` browColor: '${toHex(toRgb(dye(hex(brows[h]), c.swaps)))}',` : ''}\n      art: {\n${have.map(p => `        ${p}: require('../../assets/heroes/${h}/coats/${id}/${p}.webp'),`).join('\n')}\n      },\n    },`;
  }).join('\n')}\n  },`);
  fs.writeFileSync(path.join(ROOT, 'src/heroes/coats.generated.ts'), `// Written by scripts/art/heroes/coats.mjs. Do not edit by hand.\nimport type { CoatTable } from './coats';\n\nexport const COAT_ART: CoatTable = {\n${rows.join('\n')}\n};\n`);
  console.log(`${packs.length} pictures`);
}

const [mode, ...names] = process.argv.slice(2), todo = names.length ? names : HEROES;
if (mode === 'palette') console.log((await Promise.all(todo.map(palette))).join('\n'));
else await dyeAll(todo);
