/** Shot registry loader (scripts/motion/shots/<area>.mjs). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SHOTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots');
const PREFERRED = ['lab', 'menu', 'creatures'];

const areaFiles = fs.readdirSync(SHOTS_DIR).filter(f => f.endsWith('.mjs')).sort((a, b) => {
  const [aa, ab] = [a.slice(0, -4), b.slice(0, -4)];
  const [ia, ib] = [PREFERRED.indexOf(aa), PREFERRED.indexOf(ab)];
  return ia !== -1 && ib !== -1 ? ia - ib : ia !== -1 ? -1 : ib !== -1 ? 1 : aa.localeCompare(ab);
});

const AREAS = {};
const SHOTS = {};
for (const file of areaFiles) {
  const area = file.slice(0, -4);
  const shots = (await import(pathToFileURL(path.join(SHOTS_DIR, file)).href)).default ?? {};
  AREAS[area] = shots;
  for (const [name, shot] of Object.entries(shots)) {
    if (SHOTS[name]) throw new Error(`Two shots are called "${name}" (the second is in shots/${area}.mjs)`);
    if (shot.id !== name) throw new Error(`Shot "${name}" in shots/${area}.mjs has id "${shot.id}"`);
    SHOTS[name] = { ...shot, area };
  }
}

export function resolveShot(name) {
  if (SHOTS[name]) return SHOTS[name];
  throw new Error(`Unknown shot "${name}". Run: npm run motion:shots`);
}

export function describeShots() {
  const lines = ['Shots (scripts/motion/shots/<area>.mjs):'];
  for (const area of Object.keys(AREAS)) {
    const list = Object.values(SHOTS).filter(s => s.area === area);
    lines.push('', `${area}${list.length ? '' : '  (none yet)'}`);
    for (const s of list) lines.push(`  ${s.id.padEnd(20)} ${s.about}`);
  }
  return lines.join('\n');
}
