/**
 * Static Guardrail Validator for Summit Peak (`scripts/validate-summit-peak.ts`).
 *
 * Enforces Adventure-grade integrity across Summit Peak's catalog, engine, copy, and icons:
 *  1. Every Fighter (15), Weapon (38), Relic (153), and Attribute (20) has unique IDs & registered ICON_REGISTRY keys.
 *  2. 100% Mechanical Honesty: EVERY weapon ID and relic ID in `catalog.ts` is referenced in `src/lab/engine.ts`.
 *  3. Plain-English Copy Standard: summaries <= 135 chars, zero banned terms ("dimension", "attribute" (the word is "trait"), "1D".."5D", "pink").
 *  4. Zero trademarked references across `src/lab/`.
 *  5. Complete audio voice mapping (`LAB_VOICE_MAP`) and Crit/Vitality/Clones archetype coverage.
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  LAB_ATTRIBUTES,
  LAB_FIGHTER_PASSIVES,
  LAB_RELICS,
  LAB_WEAPONS,
  LAB_WEAPON_MAP,
} from '../src/lab/catalog';
import { LAB_VOICE_MAP } from '../src/lab/engine';
import { LAB_HERO_BULLETS, LAB_RELIC_BULLETS, LAB_WEAPON_BULLETS, LAB_WEAPON_EVO_BULLETS } from '../src/lab/itemBullets';
import type { LabBullets } from '../src/lab/types';

const REPO_ROOT = path.resolve(__dirname, '..');
const errors: string[] = [];

// 1. Parse ICON_REGISTRY keys directly from src/components/Icon.tsx
const iconSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Icon.tsx'), 'utf8');
const validIcons = new Set<string>();
for (const m of iconSrc.matchAll(/'([a-z0-9-]+\/[a-z0-9-]+)'\s*:/g)) {
  validIcons.add(m[1]);
}

const engineSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/lab/engine.ts'), 'utf8');
const forbiddenTerm = ['bro', 'tato'].join('');
const bannedCopyRegex = /\b(dimensions?|attributes?|[1-5]d|pink)\b/i;

const checkCopy = (owner: string, text: string, maxLen = 135) => {
  if (!text || text.trim().length === 0) {
    errors.push(`${owner}: empty copy`);
    return;
  }
  if (text.length > maxLen) {
    errors.push(`${owner}: copy exceeds ${maxLen} chars (${text.length}): "${text}"`);
  }
  if (bannedCopyRegex.test(text)) {
    errors.push(`${owner}: banned player-facing term in "${text}"`);
  }
  if (text.toLowerCase().includes(forbiddenTerm)) {
    errors.push(`${owner}: forbidden trademarked term in "${text}"`);
  }
};

/** At most two good bullets and one bad one, each short and one thought long. */
const checkBullets = (owner: string, b: LabBullets | undefined) => {
  if (!b || b.good.length < 1 || b.good.length > 2) {
    errors.push(`${owner}: needs 1 or 2 good bullets in itemBullets.ts`);
    return;
  }
  for (const one of [...b.good, ...(b.bad ? [b.bad] : [])]) {
    checkCopy(`${owner} bullet`, one.text, 36);
    if (/[,;()→!]/.test(one.text)) errors.push(`${owner}: a bullet is one plain fact, without "${one.text.match(/[,;()→!]/)![0]}": "${one.text}"`);
  }
  if (b.when) checkCopy(`${owner} trigger`, b.when, 34);
};

// 2. Validate 19 Attributes
const attrIds = new Set<string>();
for (const a of LAB_ATTRIBUTES) {
  if (attrIds.has(a.id)) errors.push(`Duplicate attribute id: ${a.id}`);
  attrIds.add(a.id);
  if (!validIcons.has(a.icon)) errors.push(`Attribute ${a.id} uses unregistered icon: ${a.icon}`);
}
if (!attrIds.has('crit') || !attrIds.has('vitality') || !attrIds.has('clones')) {
  errors.push('Summit Peak must include first-class `crit`, `vitality`, and `clones` attributes.');
}

// 3. Validate 15 Fighters
if (LAB_FIGHTER_PASSIVES.length !== 15) {
  errors.push(`Expected 15 fighters, found ${LAB_FIGHTER_PASSIVES.length}`);
}
for (const fp of LAB_FIGHTER_PASSIVES) {
  if (!validIcons.has(fp.icon)) errors.push(`Fighter ${fp.fighter} uses unregistered icon: ${fp.icon}`);
  checkCopy(`Fighter ${fp.fighter}`, fp.summary, 140);
  checkBullets(`Fighter ${fp.fighter}`, LAB_HERO_BULLETS[fp.fighter]);
  if (fp.starterWeapons.length < 1 || fp.starterWeapons.length > 2) {
    errors.push(`Fighter ${fp.fighter} must start with 1–2 starter weapons (found ${fp.starterWeapons.length})`);
  }
  for (const wid of fp.starterWeapons) {
    if (!LAB_WEAPON_MAP.has(wid)) {
      errors.push(`Fighter ${fp.fighter} references missing starter weapon: ${wid}`);
    }
  }
}

// 4. Validate Weapons (IDs, Icons, Voices, Copy, Mechanical Honesty)
const weaponIds = new Set<string>();
for (const w of LAB_WEAPONS) {
  if (weaponIds.has(w.id)) errors.push(`Duplicate weapon id: ${w.id}`);
  weaponIds.add(w.id);
  if (!validIcons.has(w.icon)) errors.push(`Weapon ${w.id} uses unregistered icon: ${w.icon}`);
  if (!LAB_VOICE_MAP[w.id]) errors.push(`Weapon ${w.id} missing from LAB_VOICE_MAP`);
  checkCopy(`Weapon ${w.id} summary`, w.summary, 135);
  checkCopy(`Weapon ${w.id} evoSummary`, w.evoSummary, 135);
  checkBullets(`Weapon ${w.id}`, LAB_WEAPON_BULLETS[w.id]);
  checkBullets(`Weapon ${w.id} evolved`, LAB_WEAPON_EVO_BULLETS[w.id]);
  if (!engineSrc.includes(`'${w.id}'`) && !engineSrc.includes(`${w.id}:`)) {
    errors.push(`Mechanical honesty failure: weapon '${w.id}' is never wired in src/lab/engine.ts`);
  }
}

// 5. Validate Relics (IDs, Icons, Copy, Mechanical Honesty, Archetype Ratios)
const relicIds = new Set<string>();
let critRelics = 0;
let vitalityRelics = 0;
for (const r of LAB_RELICS) {
  if (relicIds.has(r.id)) errors.push(`Duplicate relic id: ${r.id}`);
  relicIds.add(r.id);
  if (!validIcons.has(r.icon)) errors.push(`Relic ${r.id} uses unregistered icon: ${r.icon}`);
  checkCopy(`Relic ${r.id} summary`, r.summary, 135);
  checkBullets(`Item ${r.id}`, LAB_RELIC_BULLETS[r.id]);
  if (!engineSrc.includes(`'${r.id}'`)) {
    errors.push(`Mechanical honesty failure: relic '${r.id}' is never wired in src/lab/engine.ts`);
  }
  if (r.from.includes('crit') || r.to.includes('crit')) critRelics += 1;
  if (r.from.includes('vitality') || r.to.includes('vitality')) vitalityRelics += 1;
}
if (critRelics < 8) errors.push(`Crit archetype underrepresented: expected >= 8 Crit relics, found ${critRelics}`);
if (vitalityRelics < 10) errors.push(`Vitality archetype underrepresented: expected >= 10 Vitality relics, found ${vitalityRelics}`);

// 6. Zero trademark mentions in src/lab/
const labDir = path.join(REPO_ROOT, 'src/lab');
const scanDir = (dir: string) => {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) scanDir(full);
    else if (/\.(ts|tsx)$/.test(ent.name)) {
      const content = fs.readFileSync(full, 'utf8').toLowerCase();
      if (content.includes(forbiddenTerm)) {
        errors.push(`Forbidden trademarked term found in ${path.relative(REPO_ROOT, full)}`);
      }
    }
  }
};
scanDir(labDir);

if (errors.length > 0) {
  console.error(`\nSummit Peak validation FAILED (${errors.length} issues):`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}

console.log(
  `✓ Summit Peak validated: ${LAB_ATTRIBUTES.length} attrs, ${LAB_FIGHTER_PASSIVES.length} fighters, ${LAB_WEAPONS.length} weapons, ${LAB_RELICS.length} relics (${critRelics} Crit, ${vitalityRelics} Vitality), 100% mechanical honesty, 0 trademark hits.`
);
