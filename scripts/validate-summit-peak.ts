/**
 * Static Guardrail Validator for Summit Peak (`scripts/validate-summit-peak.ts` — Master Plan v3).
 *
 * Enforces Master Plan v3 invariants across catalog, bullets, heroes, weapons, relics, enemies & icons:
 *  1. Every Attribute (20), Hero (15), Weapon (36), Union (24), Relic (95–105), Ability (16),
 *     Alien (71), Peak Boss (6), and Crimson Dare (6) has unique IDs & registered ICON_REGISTRY keys.
 *  2. Zero duplicate Hero starters (30/30 unique) and strictly 3 starting Hints on all 15 Heroes.
 *  3. Pure Green + / Red − polarity & strict lexical banlist across ALL player-facing copy:
 *     ZERO "Catch:", "Downside:", "Penalty:", "Tradeoff:", "Gambit", "dimension", "attribute",
 *     "1D".."5D", "/dim", "Pink", "grace", "inactivity", "Rare+", "Set damage", "effect damage",
 *     "HP", "dmg", "Slot Power" (use Spot Power), or trademarked terms.
 *  4. 36-Weapon 2-Way Branching Evolution invariants (evolutionA & evolutionB <= 12 words + unionFacets).
 *  5. 15 Global Signatures (3 T2 / 6 T3 / 6 T4), 8 Big-Brain Relics (4 Hint-Earners), 77 combat aliens
 *     referencing real slugs in `alienEnemyAssets.ts`, and 0 trap abilities on Standard.
 *  6. 100% Mechanical Honesty: every Weapon & Relic ID wired in `src/lab/engine.ts` + `LAB_VOICE_MAP`.
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  LAB_ALIEN_POOL,
  LAB_ATTRIBUTES,
  LAB_BIG_BRAIN_CHALLENGES,
  LAB_CRIMSON_DARES,
  LAB_ENEMIES,
  LAB_ENEMY_ABILITIES,
  LAB_FIGHTER_PASSIVES,
  LAB_PEAK_BOSSES,
  LAB_PRESETS,
  LAB_RELICS,
  LAB_RELIC_MAP,
  LAB_SHOP_CRAFTS,
  LAB_SHOP_CRAFT_MAP,
  LAB_WEAPONS,
  LAB_WEAPON_MAP,
} from '../src/lab/catalog';
import { LAB_DIFFICULTIES } from '../src/lab/difficulty';
import { getShopCraftCost, POP_OFF_CARD_STAMP_COST, type ShopCraftAction } from '../src/lab/deckEngine';
import { LAB_VOICE_MAP, MAX_WEAPON_LEVEL } from '../src/lab/engine';
import { resolveLabItemArt } from '../src/lab/itemArt';
import { FOE_MAX_LETTERS, FOE_MAX_WORDS, labFoeSays } from '../src/lab/foeSays';
import { fitsLabHero } from '../src/lab/heroRules';
import { LAB_ARCHETYPE_MANIFEST } from '../src/lab/balance/archetypeManifest';
import {
  LAB_CRAFT_BULLETS,
  LAB_DARE_BULLETS,
  LAB_EXTRA_WORDS,
  LAB_HERO_BULLETS,
  LAB_RELIC_BULLETS,
  LAB_WEAPON_BULLETS,
  LAB_WEAPON_EVO_BULLETS,
  LAB_WEAPON_EVO_B_BULLETS,
  LAB_WORD_MEANINGS,
  labBulletsText,
  labWeaponBullets,
} from '../src/lab/itemBullets';
import type { LabAttrId, LabBullets, LabGlossaryTermId, LabWordId } from '../src/lab/types';

const REPO_ROOT = path.resolve(__dirname, '..');
const errors: string[] = [];

// 1. Parse ICON_REGISTRY keys & asset bindings directly from src/components/Icon.tsx
const iconSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Icon.tsx'), 'utf8');
const validIcons = new Set<string>();
const iconAssetBindings = new Map<string, string>();
for (const [, sym, relPath] of iconSrc.matchAll(/const\s+(\w+)\s*=\s*require\(['"]([^'"]+)['"]\)/g)) {
  iconAssetBindings.set(sym, relPath.replace(/^(\.\.\/)+/, ''));
}
const iconRegBody = iconSrc.match(/const ICON_REGISTRY\s*=\s*\{([\s\S]*?)\}\s*as\s*const/)?.[1] ?? '';
const iconToFile = new Map<string, string>();
for (const [, key, sym] of iconRegBody.matchAll(/'([a-z0-9-]+\/[a-z0-9-]+)'\s*:\s*(\w+)/g)) {
  validIcons.add(key);
  const f = iconAssetBindings.get(sym);
  if (f) iconToFile.set(key, f);
}

// Parse NB3 weapon, item, and passive registries for zero-reuse art auditing
const nb3IconSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/papercraft/nb3IconAssets.ts'), 'utf8');
const parseNb3Map = (constName: string): Map<string, string> => {
  const m = nb3IconSrc.match(new RegExp(`export\\s+const\\s+${constName}[^=]*=\\s*\\{([\\s\\S]*?)\\};`));
  const out = new Map<string, string>();
  if (!m) return out;
  for (const [, k, relPath] of m[1].matchAll(/['"]?([a-z0-9_-]+)['"]?\s*:\s*require\(['"]([^'"]+)['"]\)/g)) {
    out.set(k, relPath.replace(/^(\.\.\/)+/, ''));
  }
  return out;
};
const nb3WeaponFiles = parseNb3Map('NB3_WEAPON_ICONS');
const nb3ItemFiles = parseNb3Map('NB3_ITEM_ICONS');
const nb3PassiveFiles = parseNb3Map('NB3_PASSIVE_ICONS');

// Parse valid alien slugs from src/components/enemies/alienEnemyAssets.ts
const alienAssetsSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/enemies/alienEnemyAssets.ts'), 'utf8');
const validAlienSlugs = new Set<string>();
for (const m of alienAssetsSrc.matchAll(/'([a-z0-9-]+)':\s*pack\(/g)) {
  validAlienSlugs.add(m[1]);
}

// The engine reads what an item pays, and what it costs, from `prices.ts`.
const engineSrc = ['engine.ts', 'prices.ts', 'weaponUpgrades.ts'].map(f => fs.readFileSync(path.join(REPO_ROOT, 'src/lab', f), 'utf8')).join('\n');
const deckEngineSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/lab/deckEngine.ts'), 'utf8');
const enemyEngineSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/lab/enemyEngine.ts'), 'utf8');
const bigBrainEngineSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/lab/bigBrainEngine.ts'), 'utf8');
const contractsTestPath = path.join(REPO_ROOT, '__tests__/pbt/summitPeakCatalogContracts.pbt.test.ts');
const contractsTestSrc = fs.existsSync(contractsTestPath) ? fs.readFileSync(contractsTestPath, 'utf8') : '';
const forbiddenTerm = ['bro', 'tato'].join('');

const bannedCopyRegex =
  /(catch:|downside:|penalty:|tradeoff:|burning the gambit|\bgambit\b|\bdimensions?\b|\battributes?\b|\b[1-5]d\b|\/dim\b|\bpink\b|\bgraces?\b|\binactivity\b|rare\+|\b(?:set|match) damage\b|\beffect damage\b|\bHP\b|\bdmg\b|\bslot power\b)/i;

/** Words that were on the cards once and that nobody understands the first time. */
const hardWords = /\b(weaves?|snap(?:s|ped)?|stamps?|fresh|splash(?:es)?|orchard|ripe(?:ns)?|procs?|streak|retriggers?|manual|safe (?:set|match)|clean (?:set|match)|bolt charge|spot power|card power|max hearts?|refills?)\b/i;

const wordCount = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

const checkCopy = (owner: string, text: string, maxLen = 135) => {
  if (!text || text.trim().length === 0) {
    errors.push(`${owner}: empty copy`);
    return;
  }
  if (text.length > maxLen) {
    errors.push(`${owner}: copy exceeds ${maxLen} chars (${text.length}): "${text}"`);
  }
  const banned = text.match(bannedCopyRegex);
  if (banned) {
    errors.push(`${owner}: banned player-facing term "${banned[0]}" in "${text}"`);
  }
  if (text.toLowerCase().includes(forbiddenTerm)) {
    errors.push(`${owner}: forbidden trademarked term in "${text}"`);
  }
};

const ALL_GLOSSARY_IDS = new Set<string>([
  ...LAB_ATTRIBUTES.map(a => a.id),
  ...Object.keys(LAB_EXTRA_WORDS),
]);

/** Bidirectional drift guard: any card mentioning these game-specific words MUST list them in `words` (`itemBullets.ts`). */
const REQUIRED_CARD_WORD_RULES: readonly (readonly [LabWordId, RegExp])[] = [
  ['blast', /\bBlasts?\b|\bblast\b/],
  ['fire', /\bFire\b|\bFires (?:burn|deal)|\bOil Fires\b|\bburns?\b|\bBurned\b/],
  ['laser', /\bLasers?\b/],
  ['ricochet', /\bBounces?\b/],
  ['echo', /\bEcho(?:es)?\b/],
  ['crit', /\bCrits?\b/],
  ['holo', /\bHolo\b/],
  ['links', /\bLinks?\b/],
  ['shields', /\bShields?\b/],
  ['marks', /\bMarks?\b|\bMarked\b/],
  ['luck', /\bLuck\b/],
  ['bolts', /\bBolt damage\b/],
  ['rainbow', /\bRainbows?\b/],
  ['sticky', /\bSticky\b/],
  ['gold', /\bGold\b/],
  ['glass', /\bGlass\b/],
  ['steel', /\bSteel\b/],
  ['wild', /\bWild\b|\bwild trait\b/],
  ['deck', /\bdeck\b/i],
  ['trait', /\btraits?\b/i],
  ['all_climb', /\ball climb\b/i],
  ['this_floor', /\bthis floor\b/i],
  ['oil', /\bOil\b/],
  ['mine', /\bMines?\b/],
  ['copy_mark', /\bCopy marks?\b/],
  ['replay', /\bReplay\b/],
  ['pinata', /Piñatas?/],
  ['hidden_chest', /\b(?:Hidden|Treasure) Chests?\b/],
  ['spike_trap', /\bSpike trap\b/],
  ['timed_trap', /\bMatch the Trap\b/],
  ['roll', /\bRolls?\b/],
  ['lock', /\bLock\b/],
  ['evolve', /\bEvolve\b/],
  ['hint', /\bHints?\b/],
  ['elite_boss', /\bElites?\b|\bBosses?\b/],
  ['weapon', /\bweapons?\b/i],
  ['full_hearts', /\bfull hearts\b/i],
  ['fast_set', /\b(?:Sets?|Match(?:es)?) under \d+ seconds\b|\bfast (?:Set|Match)/i],
];

/** Pure Green + / Red − bullets: 1–2 good, 0–1 bad, concise, zero banned words or punctuation, complete card glossary. */
const checkBullets = (owner: string, b: LabBullets | undefined) => {
  if (!b || b.good.length < 1 || b.good.length > 2) {
    errors.push(`${owner}: needs 1 or 2 good bullets in itemBullets.ts`);
    return;
  }
  const rendered = labBulletsText(b);
  const renderedBan = rendered.match(bannedCopyRegex);
  if (renderedBan) {
    errors.push(`${owner}: banned term "${renderedBan[0]}" in rendered bullet text "${rendered}"`);
  }
  for (const one of [...b.good, ...(b.bad ? [b.bad] : [])]) {
    checkCopy(`${owner} bullet`, one.text, 36);
    if (/[,;:()→!¢]/.test(one.text)) {
      errors.push(`${owner}: bullet has forbidden punctuation "${one.text.match(/[,;:()→!¢]/)![0]}": "${one.text}"`);
    }
    if ((one.text.match(/\band\b/g) ?? []).length > 1) {
      errors.push(`${owner}: bullet has more than one "and": "${one.text}"`);
    }
  }
  if (b.bad && wordCount(b.bad.text) > 8) {
    errors.push(`${owner}: red − bullet exceeds 8 words (${wordCount(b.bad.text)}): "${b.bad.text}"`);
  }
  if (b.when) checkCopy(`${owner} trigger`, b.when, 34);
  // One look, two seconds: a card is a glance, not a paragraph.
  if (wordCount(rendered) > 20) errors.push(`${owner}: ${wordCount(rendered)} words on one card, at most 20: "${rendered}"`);
  const hard = rendered.match(hardWords);
  if (hard) errors.push(`${owner}: "${hard[0]}" is a word a new player has to be taught: "${rendered}"`);
  // Validate card-stored glossary words (all valid, deduped, and covering every game keyword in the card text).
  const declaredWords = b.words ?? [];
  const seenWords = new Set<string>();
  for (const wid of declaredWords) {
    if (!ALL_GLOSSARY_IDS.has(wid)) {
      errors.push(`${owner}: unknown glossary word "${wid}" in itemBullets.ts`);
    }
    if (seenWords.has(wid)) {
      errors.push(`${owner}: duplicate glossary word "${wid}" in itemBullets.ts`);
    }
    seenWords.add(wid);
  }
  for (const [wid, re] of REQUIRED_CARD_WORD_RULES) {
    if (re.test(rendered) && !seenWords.has(wid)) {
      errors.push(`${owner}: mentions "${rendered.match(re)![0]}" — add '${wid}' to its words list in src/lab/itemBullets.ts`);
    }
  }
};

// 2. Validate 20 Attributes & Full Card Glossary Meanings
const attrIds = new Set<string>();
for (const a of LAB_ATTRIBUTES) {
  if (attrIds.has(a.id)) errors.push(`Duplicate attribute id: ${a.id}`);
  attrIds.add(a.id);
  if (!validIcons.has(a.icon)) errors.push(`Attribute ${a.id} uses unregistered icon: ${a.icon}`);
  checkCopy(`Word meaning ${a.id}`, LAB_WORD_MEANINGS[a.id], 100);
}
for (const [tid, meta] of Object.entries(LAB_EXTRA_WORDS) as [LabGlossaryTermId, (typeof LAB_EXTRA_WORDS)[LabGlossaryTermId]][]) {
  if (!validIcons.has(meta.icon)) errors.push(`Glossary word ${tid} uses unregistered icon: ${meta.icon}`);
  checkCopy(`Glossary label ${tid}`, meta.label, 30);
  checkCopy(`Glossary meaning ${tid}`, meta.meaning, 100);
}
if (!attrIds.has('crit') || !attrIds.has('vitality') || !attrIds.has('clones')) {
  errors.push('Summit Peak must include first-class `crit`, `vitality`, and `clones` attributes.');
}

// 3. Validate 15 Heroes (0 duplicate starters, strictly 3 hints, Green+/Red−)
if (LAB_FIGHTER_PASSIVES.length !== 15) {
  errors.push(`Expected 15 fighters, found ${LAB_FIGHTER_PASSIVES.length}`);
}
const seenStarters = new Map<string, string>();
for (const fp of LAB_FIGHTER_PASSIVES) {
  if (!validIcons.has(fp.icon)) errors.push(`Fighter ${fp.fighter} uses unregistered icon: ${fp.icon}`);
  if (fp.starterHints !== 3) errors.push(`Fighter ${fp.fighter} must start with strictly 3 hints (found ${fp.starterHints})`);
  checkCopy(`Fighter ${fp.fighter}`, fp.summary, 140);
  const hb = LAB_HERO_BULLETS[fp.fighter];
  checkBullets(`Fighter ${fp.fighter}`, hb);
  if (hb && wordCount(hb.good.map(g => g.text).join(' ')) > 14) {
    errors.push(`Fighter ${fp.fighter} green + copy exceeds 14 words: "${hb.good.map(g => g.text).join(' ')}"`);
  }
  if (fp.starterWeapons.length !== 2) {
    errors.push(`Fighter ${fp.fighter} must start with exactly 2 starter weapons (found ${fp.starterWeapons.length})`);
  }
  for (const wid of fp.starterWeapons) {
    if (!LAB_WEAPON_MAP.has(wid)) {
      errors.push(`Fighter ${fp.fighter} references missing starter weapon: ${wid}`);
    }
    const prevOwner = seenStarters.get(wid);
    if (prevOwner) {
      errors.push(`Duplicate starter weapon '${wid}' shared by ${prevOwner} and ${fp.fighter}`);
    }
    seenStarters.set(wid, fp.fighter);
  }
}
if (seenStarters.size !== 30) {
  errors.push(`Expected 30 unique hero starter weapons, found ${seenStarters.size}`);
}

// 4. Validate 36 Weapons (2-Way Branching Evos, Union Facets, Icons, Copy, Honesty)
if (LAB_WEAPONS.length !== 36) {
  errors.push(`Expected 36 weapons in Master Plan v3 roster, found ${LAB_WEAPONS.length}`);
}
const weaponIds = new Set<string>();
for (const w of LAB_WEAPONS) {
  if (weaponIds.has(w.id)) errors.push(`Duplicate weapon id: ${w.id}`);
  weaponIds.add(w.id);
  if (w.price <= 0) errors.push(`Weapon ${w.id} must have a positive coin price (got ${w.price})`);
  if (!validIcons.has(w.icon)) errors.push(`Weapon ${w.id} uses unregistered icon: ${w.icon}`);
  if (w.evolutionA.icon && !validIcons.has(w.evolutionA.icon)) errors.push(`Weapon ${w.id} evoA uses unregistered icon: ${w.evolutionA.icon}`);
  if (w.evolutionB.icon && !validIcons.has(w.evolutionB.icon)) errors.push(`Weapon ${w.id} evoB uses unregistered icon: ${w.evolutionB.icon}`);
  if (!LAB_VOICE_MAP[w.id]) errors.push(`Weapon ${w.id} missing from LAB_VOICE_MAP`);
  checkCopy(`Weapon ${w.id} summary`, w.summary, 135);
  checkCopy(`Weapon ${w.id} evoA`, w.evolutionA.desc, 120);
  checkCopy(`Weapon ${w.id} evoB`, w.evolutionB.desc, 120);
  if (!w.unionFacets?.delivery || !w.unionFacets?.payload) {
    errors.push(`Weapon ${w.id} missing unionFacets { delivery, payload }`);
  }
  checkBullets(`Weapon ${w.id}`, LAB_WEAPON_BULLETS[w.id]);
  checkBullets(`Weapon ${w.id} evoA`, LAB_WEAPON_EVO_BULLETS[w.id]);
  checkBullets(`Weapon ${w.id} evoB`, LAB_WEAPON_EVO_B_BULLETS[w.id]);
  // Validate ALL 5 upgrade levels (Lv 1..5) for Base, Evo A, and Evo B (540 total states!)
  for (const [label, evo, br] of [['base', false, 'A'], ['evoA', true, 'A'], ['evoB', true, 'B']] as const) {
    let prevText = '';
    for (let lv = 1; lv <= MAX_WEAPON_LEVEL; lv++) {
      const b = labWeaponBullets(w.id, evo, br, lv);
      checkBullets(`Weapon ${w.id} ${label} Lv${lv}`, b);
      const txt = b ? labBulletsText(b) : '';
      if (lv > 1 && txt === prevText) {
        errors.push(`Weapon ${w.id} ${label} Lv${lv - 1}->Lv${lv} has identical card text: "${txt}"`);
      }
      prevText = txt;
    }
  }
  if (!engineSrc.includes(`'${w.id}'`) && !engineSrc.includes(`${w.id}:`)) {
    errors.push(`Mechanical honesty failure: weapon '${w.id}' is never wired in src/lab/engine.ts`);
  }
}

// 5. Validate Relics (140–165 anti-bloat bound including 30 promoted Cross-Synergy Relics), 15 Global Signatures & 8 Big-Brain Relics
if (LAB_RELICS.length < 140 || LAB_RELICS.length > 165) {
  errors.push(`Expected 140–165 relics (anti-bloat cap), found ${LAB_RELICS.length}`);
}
const relicIds = new Set<string>();
let critRelics = 0;
let vitalityRelics = 0;
let bigBrainRelics = 0;
let hintEarnerRelics = 0;
const sigByTier: Record<number, number> = { 2: 0, 3: 0, 4: 0 };

for (const r of LAB_RELICS) {
  if (relicIds.has(r.id)) errors.push(`Duplicate relic id: ${r.id}`);
  relicIds.add(r.id);
  if (r.price <= 0) errors.push(`Relic ${r.id} must have a positive coin price (got ${r.price})`);
  if (!validIcons.has(r.icon)) errors.push(`Relic ${r.id} uses unregistered icon: ${r.icon}`);
  checkCopy(`Relic ${r.id} summary`, r.summary, 135);
  checkBullets(`Item ${r.id}`, LAB_RELIC_BULLETS[r.id]);
  if (!engineSrc.includes(`'${r.id}'`) && !engineSrc.includes(`'relic:${r.id}'`)) {
    errors.push(`Mechanical honesty failure: relic '${r.id}' is never wired in src/lab/engine.ts`);
  }
  if (r.from.includes('crit') || r.to.includes('crit')) critRelics += 1;
  if (r.from.includes('vitality') || r.to.includes('vitality')) vitalityRelics += 1;
  if (r.bigBrainId) bigBrainRelics += 1;
  if (r.earnsHint) hintEarnerRelics += 1;
  if (r.signatureOf) sigByTier[r.rarity] = (sigByTier[r.rarity] ?? 0) + 1;
}
if (critRelics < 8) errors.push(`Crit archetype underrepresented: expected >= 8 Crit relics, found ${critRelics}`);
if (vitalityRelics < 10) errors.push(`Vitality archetype underrepresented: expected >= 10 Vitality relics, found ${vitalityRelics}`);
if (bigBrainRelics !== 7 || LAB_BIG_BRAIN_CHALLENGES.length !== 7) {
  errors.push(`Expected 7 Big-Brain relics/challenges, found ${bigBrainRelics}/${LAB_BIG_BRAIN_CHALLENGES.length}`);
}
if (hintEarnerRelics !== 3) {
  errors.push(`Expected 3 Hint-Earner Big-Brain relics, found ${hintEarnerRelics}`);
}
if (sigByTier[2] !== 3 || sigByTier[3] !== 6 || sigByTier[4] !== 6) {
  errors.push(`Expected Global Signatures re-tiered 3 T2 / 6 T3 / 6 T4, found ${sigByTier[2]} / ${sigByTier[3]} / ${sigByTier[4]}`);
}

// 6. Validate Presets, Enemy Abilities, 77 Aliens/Bosses, Crimson Dares & Difficulty Gates
for (const p of LAB_PRESETS) {
  for (const wid of p.weapons) {
    if (!LAB_WEAPON_MAP.has(wid)) errors.push(`Preset ${p.id} references missing weapon: ${wid}`);
  }
  for (const rid of p.relics) {
    if (!LAB_RELIC_MAP.has(rid)) errors.push(`Preset ${p.id} references missing relic: ${rid}`);
  }
}

for (const ab of LAB_ENEMY_ABILITIES) {
  if (!validIcons.has(ab.icon)) errors.push(`Ability ${ab.id} uses unregistered icon: ${ab.icon}`);
  for (const d of LAB_DIFFICULTIES) {
    const says = labFoeSays(ab.id, { traits: ['shape', 'color', 'number'], difficulty: d.id });
    checkCopy(`Ability ${ab.id}`, says, FOE_MAX_LETTERS);
    if (wordCount(says) > FOE_MAX_WORDS) {
      errors.push(`Ability ${ab.id} says more than ${FOE_MAX_WORDS} words (${wordCount(says)}): "${says}"`);
    }
  }
  if (ab.isTrap && ab.minDifficulty === 'standard') {
    errors.push(`Trap ability ${ab.id} must be gated to challenging/big_brain (0 traps on Standard!)`);
  }
  if (!enemyEngineSrc.includes(`'${ab.id}'`)) {
    errors.push(`Mechanical honesty failure: enemy ability '${ab.id}' is never wired in src/lab/enemyEngine.ts`);
  }
}

const stdDiff = LAB_DIFFICULTIES.find(d => d.id === 'standard');
if (!stdDiff || stdDiff.trapsEnabled || stdDiff.trapDensity !== 0) {
  errors.push('Standard difficulty must have trapsEnabled=false and trapDensity=0');
}

const seenSlugs = new Set<string>();
for (const a of LAB_ALIEN_POOL) {
  if (seenSlugs.has(a.slug)) errors.push(`Duplicate alien pool slug: ${a.slug}`);
  seenSlugs.add(a.slug);
  if (!validIcons.has(a.icon)) errors.push(`Alien ${a.slug} uses unregistered icon: ${a.icon}`);
  if (!validAlienSlugs.has(a.slug)) errors.push(`Alien ${a.slug} missing from alienEnemyAssets.ts`);
  checkCopy(`Alien ${a.slug} taunt`, a.taunt, 120);
}
for (const b of LAB_PEAK_BOSSES) {
  if (seenSlugs.has(b.slug)) errors.push(`Duplicate peak boss slug: ${b.slug}`);
  seenSlugs.add(b.slug);
  if (!validIcons.has(b.icon)) errors.push(`Peak Boss ${b.slug} uses unregistered icon: ${b.icon}`);
  if (!validAlienSlugs.has(b.slug)) errors.push(`Peak Boss ${b.slug} missing from alienEnemyAssets.ts`);
  checkCopy(`Peak Boss ${b.slug} taunt`, b.taunt, 120);
}
if (LAB_PEAK_BOSSES.length !== 6) {
  errors.push(`Expected 6 Peak Bosses, found ${LAB_PEAK_BOSSES.length}`);
}
if (seenSlugs.size < 77) {
  errors.push(`Expected >= 77 combat alien packs (71 floor + 6 bosses), found ${seenSlugs.size}`);
}
if (LAB_ENEMIES.length !== 6) {
  errors.push(`Expected 6 canonical floor entries in LAB_ENEMIES, found ${LAB_ENEMIES.length}`);
}
for (const dare of LAB_CRIMSON_DARES) {
  if (!validIcons.has(dare.icon)) errors.push(`Crimson Dare ${dare.id} uses unregistered icon: ${dare.icon}`);
  if (dare.price <= 0) errors.push(`Crimson Dare ${dare.id} must have a positive coin price (got ${dare.price})`);
  if (![1, 2, 3, 4].includes(dare.rarity)) errors.push(`Crimson Dare ${dare.id} must have valid rarity 1-4 (got ${dare.rarity})`);
  checkCopy(`Crimson Dare ${dare.id}`, dare.summary, 130);
  checkBullets(`Crimson Dare ${dare.id}`, LAB_DARE_BULLETS[dare.id]);
  if (dare.isTrap && dare.minDifficulty === 'standard') {
    errors.push(`Trap Dare ${dare.id} must not appear on Standard difficulty`);
  }
  if (!bigBrainEngineSrc.includes(`'${dare.id}'`) && !engineSrc.includes(`'${dare.id}'`)) {
    errors.push(`Mechanical honesty failure: Crimson Dare '${dare.id}' is never wired in bigBrainEngine.ts/engine.ts`);
  }
}
const craftIds = new Set<string>();
for (const craft of LAB_SHOP_CRAFTS) {
  if (craftIds.has(craft.id)) errors.push(`Duplicate shop craft id: ${craft.id}`);
  craftIds.add(craft.id);
  if (craft.price <= 0) errors.push(`Shop Craft ${craft.id} must have a positive coin price (got ${craft.price})`);
  if (!validIcons.has(craft.icon)) errors.push(`Shop Craft ${craft.id} uses unregistered icon: ${craft.icon}`);
  checkCopy(`Shop Craft ${craft.id} name`, craft.name, 36);
  checkBullets(`Shop Craft ${craft.id}`, LAB_CRAFT_BULLETS[craft.id]);
  checkCopy(`Shop Craft ${craft.id} summary`, craft.summary, 130);
  if (craft.craftKind === 'pop_off_stamp' && craft.price !== POP_OFF_CARD_STAMP_COST) {
    errors.push(`Craft price drift: '${craft.id}' catalog price (${craft.price}) !== deckEngine POP_OFF_CARD_STAMP_COST (${POP_OFF_CARD_STAMP_COST})`);
  }
  if (craft.craftKind && !deckEngineSrc.includes(`'${craft.craftKind}'`)) {
    errors.push(`Mechanical honesty failure: craft '${craft.id}' kind '${craft.craftKind}' not handled in deckEngine.ts`);
  }
  if (craft.startingLinksGain && !engineSrc.includes('startingLinksGain')) {
    errors.push(`Mechanical honesty failure: craft '${craft.id}' startingLinksGain not handled in engine.ts`);
  }
  if (craft.craftKind && craft.craftKind !== 'pop_off_stamp') {
    const sampleAction: ShopCraftAction =
      craft.craftKind === 'remove_5_trait'
        ? ({ kind: 'remove_5_trait', count: craft.craftCount ?? 5 } as ShopCraftAction)
        : craft.craftKind === 'repaint_8_trait'
          ? { kind: 'repaint_8_trait', trait: 'color', value: 'red', count: craft.craftCount ?? 8 }
          : craft.craftKind === 'repaint_8_bolts'
            ? ({ kind: 'repaint_8_bolts', count: craft.craftCount ?? 8 } as ShopCraftAction)
            : craft.craftKind === 'mark_coat'
              ? ({ kind: 'mark_coat', count: craft.craftCount ?? 6 } as ShopCraftAction)
              : craft.craftKind === 'retrigger_pack'
                ? { kind: 'retrigger_pack', usesSoFar: 0 }
                : craft.craftKind === 'gold_bonus'
                  ? { kind: 'gold_bonus', count: craft.craftCount ?? 1, amount: craft.craftAmount ?? 20 }
                  : ({ kind: craft.craftKind, count: craft.craftCount ?? 2 } as ShopCraftAction);
    const runtimeCost = getShopCraftCost(sampleAction);
    if (runtimeCost !== craft.price) {
      errors.push(`Craft price drift: '${craft.id}' catalog price (${craft.price}) !== deckEngine getShopCraftCost (${runtimeCost})`);
    }
  }
}

// 6b. 100% PBT Contract-Table Coverage Check (fail if ANY catalog ID lacks a contract in summitPeakCatalogContracts!)
if (!contractsTestSrc) {
  errors.push('Missing exhaustive contract suite: __tests__/pbt/summitPeakCatalogContracts.pbt.test.ts');
} else {
  for (const fp of LAB_FIGHTER_PASSIVES) {
    if (!contractsTestSrc.includes(`'${fp.fighter}'`)) {
      errors.push(`Contract coverage gap: hero '${fp.fighter}' missing from summitPeakCatalogContracts.pbt.test.ts`);
    }
  }
  for (const w of LAB_WEAPONS) {
    if (!contractsTestSrc.includes(`'${w.id}':`) && !contractsTestSrc.includes(`${w.id}:`)) {
      errors.push(`Contract coverage gap: weapon '${w.id}' missing from WEAPON_CONTRACTS in summitPeakCatalogContracts.pbt.test.ts`);
    }
  }
  for (const r of LAB_RELICS) {
    if (!contractsTestSrc.includes(`'${r.id}':`) && !contractsTestSrc.includes(`${r.id}:`)) {
      errors.push(`Contract coverage gap: relic '${r.id}' missing from RELIC_CONTRACTS in summitPeakCatalogContracts.pbt.test.ts`);
    }
  }
  for (const ab of LAB_ENEMY_ABILITIES) {
    if (!contractsTestSrc.includes(`'${ab.id}'`)) {
      errors.push(`Contract coverage gap: enemy ability '${ab.id}' missing from ENEMY_ABILITY_CONTRACT_IDS in summitPeakCatalogContracts.pbt.test.ts`);
    }
  }
}

// 6c. Pure-Node Import Guard for core Summit Peak simulation & balance modules
const forbiddenPureImport = /(?:from\s+['"]|require\(\s*['"])(react-native|react-native-mmkv|react-native-reanimated|@react-native-async-storage|expo-)/;
for (const rel of [
  'src/lab/engine.ts',
  'src/lab/itemArt.ts',
  'src/lab/deckEngine.ts',
  'src/lab/enemyEngine.ts',
  'src/lab/bigBrainEngine.ts',
  'src/lab/balance/archetypeManifest.ts',
  'src/lab/balance/shopReachability.ts',
  'src/lab/balance/botCalibrator.ts',
  'src/lab/balance/simBot.ts',
  'src/lab/balance/analyzer.ts',
]) {
  const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
  const hit = src.match(forbiddenPureImport);
  if (hit) {
    errors.push(`Pure-Node violation: ${rel} imports forbidden native/UI module '${hit[1]}'`);
  }
}

// 8. Gate A — 14-Archetype Scaling-Ladder, Attribute Backing, Starter-Dead & Tag Honesty
if (LAB_ARCHETYPE_MANIFEST.length < 14) {
  errors.push(`Gate A: expected >= 14 archetypes in LAB_ARCHETYPE_MANIFEST, found ${LAB_ARCHETYPE_MANIFEST.length}`);
}
for (const arch of LAB_ARCHETYPE_MANIFEST) {
  if (arch.ladder.weapons.length < 2) {
    errors.push(`Gate A [${arch.id}]: needs >= 2 weapons in ladder (found ${arch.ladder.weapons.length})`);
  }
  for (const wid of [...arch.ladder.weapons, ...arch.coreWeapons, ...arch.shopTargets.preferWeapons]) {
    if (!LAB_WEAPON_MAP.has(wid)) {
      errors.push(`Gate A [${arch.id}]: unknown weapon '${wid}' in manifest`);
    }
  }
  for (const rid of arch.ceilingRelics) {
    const r = LAB_RELIC_MAP.get(rid);
    if (!r) errors.push(`Gate A [${arch.id}]: unknown ceilingRelic '${rid}'`);
    else if (r.signatureOf) errors.push(`Gate A [${arch.id}]: ceilingRelic '${rid}' must be non-signature`);
  }
  for (const cid of [...(arch.ceilingCrafts ?? []), ...arch.shopTargets.preferCrafts]) {
    if (!LAB_SHOP_CRAFT_MAP.has(cid)) {
      errors.push(`Gate A [${arch.id}]: unknown craft '${cid}' in manifest`);
    }
  }

  let validEnablers = 0;
  for (const id of arch.ladder.enablersT1T2) {
    const r = LAB_RELIC_MAP.get(id);
    const c = LAB_SHOP_CRAFT_MAP.get(id);
    if (r && !r.signatureOf && r.rarity <= 2) validEnablers += 1;
    else if (c && c.rarity <= 2) validEnablers += 1;
    else errors.push(`Gate A [${arch.id}]: enabler '${id}' must be non-sig T1/T2 relic or craft`);
  }
  if (validEnablers < 1) {
    errors.push(`Gate A [${arch.id}]: needs >= 1 non-sig T1/T2 enabler`);
  }

  let validScalers = 0;
  for (const id of arch.ladder.scalersT2T3) {
    const r = LAB_RELIC_MAP.get(id);
    const c = LAB_SHOP_CRAFT_MAP.get(id);
    if (r && !r.signatureOf && r.rarity >= 2 && r.rarity <= 3) validScalers += 1;
    else if (c && c.rarity >= 2 && c.rarity <= 3) validScalers += 1;
    else errors.push(`Gate A [${arch.id}]: scaler '${id}' must be non-sig T2/T3 relic or craft`);
  }
  if (validScalers < 2) {
    errors.push(`Gate A [${arch.id}]: needs >= 2 non-sig T2/T3 scalers (found ${validScalers})`);
  }

  let validKeystones = 0;
  for (const id of arch.ladder.keystonesT3T4) {
    const r = LAB_RELIC_MAP.get(id);
    if (r && !r.signatureOf && r.rarity >= 3) validKeystones += 1;
    else errors.push(`Gate A [${arch.id}]: keystone '${id}' must be non-sig T3/T4 relic`);
  }
  if (validKeystones < 1) {
    errors.push(`Gate A [${arch.id}]: needs >= 1 non-sig T3/T4 keystone`);
  }

  let validConverters = 0;
  for (const id of arch.ladder.crossConverters) {
    const r = LAB_RELIC_MAP.get(id);
    if (r && (new Set([...r.from, ...r.to]).size >= 2 || id.startsWith('union-'))) {
      validConverters += 1;
    } else {
      errors.push(`Gate A [${arch.id}]: crossConverter '${id}' must be a valid cross-synergy relic`);
    }
  }
  if (validConverters < 1) {
    errors.push(`Gate A [${arch.id}]: needs >= 1 cross-archetype converter or union`);
  }

  let validEcon = 0;
  for (const id of arch.ladder.econOrTempo) {
    if (LAB_RELIC_MAP.has(id) || LAB_SHOP_CRAFT_MAP.has(id)) validEcon += 1;
    else errors.push(`Gate A [${arch.id}]: econOrTempo '${id}' missing from catalog`);
  }
  if (validEcon < 1) {
    errors.push(`Gate A [${arch.id}]: needs >= 1 economy/tempo hook`);
  }
}

// 8b. Attribute Backing Floor: every hero synergy attribute has >= 3 non-signature relics referencing it
const heroSynergyAttrs = new Set<LabAttrId>();
for (const fp of LAB_FIGHTER_PASSIVES) {
  for (const a of fp.synergies) heroSynergyAttrs.add(a);
}
for (const attr of heroSynergyAttrs) {
  const backing = LAB_RELICS.filter(
    r => !r.signatureOf && (r.from.includes(attr) || r.to.includes(attr))
  ).length;
  if (backing < 3) {
    errors.push(`Gate A: hero synergy attribute '${attr}' has only ${backing} non-sig relics (minimum 3)`);
  }
}

// 8c. Hero `fitsLabHero` Starter-Dead Rate < 25% across all 15 Heroes
const UNIVERSAL_STARTER_ATTRS = new Set<LabAttrId>([
  'coins',
  'luck',
  'crit',
  'vitality',
  'board',
  'streak',
  'rainbow',
  'prism',
  'shields',
]);
const HERO_PASSIVE_ATTRS: Readonly<Record<string, readonly LabAttrId[]>> = {
  'Cairn Turtle': ['slot_power'],
  'Emperor Penguin': ['laser', 'rainbow'],
  Axolotl: ['echo', 'vitality'],
  Monkey: ['clones', 'board'],
  Panda: ['blast'],
  'Crafty Platypus': ['ricochet'],
  'March Hare': ['crit', 'echo'],
  'Sleepy Sloth': ['crit'],
  'Plump Pig': ['coins'],
  'Bandit Raccoon': ['coins', 'luck'],
  'Orange Tabby': ['vitality', 'links'],
  'Sly Fox': ['streak'],
  Corgi: ['holo', 'coins', 'board'],
  'Ember Tiger': ['fire'],
  'Chill Capybara': ['bolts'],
};
const SELF_ENABLING_RELICS = new Set<string>([
  'mark-spread',
  'static-mint',
  'hot-spot',
  'twin-mint',
  'mirror-echo',
  'pressure-cooker',
  'speed-sparks',
  'pyro-mint',
  'laser-mint',
  'rainbow-mint',
  'holo-mint',
  'shield-mint',
  'echo-mint',
  'bounty-mint',
  'sticky-shrapnel',
  'amber-hammer',
  'double-dip-sap',
  'candy-cannon',
  'tar-detonator',
  'confetti-nova',
  'flawless-crystal',
  'devils-bargain',
  'blood-pact',
  'tempo-engine',
  'gilded-deck',
  'prism-chrysalis',
  'piggy-nest',
  'ascending-ladder',
  'color-waltz',
  'count-cadence',
  'shape-carousel',
  'five-star-genius',
  'chameleon-crown',
  'lucky-clover',
  'piggy-bank',
  'coupon-clip',
  'lucky-bunny',
  'bone-dice',
  'duplicator-mirror',
  'cursed-hook',
  'dread-banner',
  'treasure-map',
  'master-anvil',
  'black-market',
  'clarity-lens',
  'clean-floor',
  'phoenix-feather',
  'tardigrade-shell',
  'loaded-dice',
  'union-gilded-dragon',
  'union-accordion-grid',
  'union-twin-kaleidoscope',
  'union-arc-pinball',
  'union-avalanche-peak',
  'union-streamer-pinata',
  'union-sonic-boom',
  'union-mural-master',
  'union-scorched-alley',
  'union-bounty-corral',
  'union-chain-crater',
  'union-twin-joker',
  'union-woven-grid',
  'union-gilded-canvas',
  'union-crushed-bulwark',
  'union-painted-pinata',
]);

for (const fp of LAB_FIGHTER_PASSIVES) {
  const produced = new Set<LabAttrId>([...UNIVERSAL_STARTER_ATTRS, ...(HERO_PASSIVE_ATTRS[fp.fighter] ?? [])]);
  for (const wid of fp.starterWeapons) {
    const w = LAB_WEAPON_MAP.get(wid);
    if (w) for (const a of w.produces) produced.add(a);
  }
  const fitting = LAB_RELICS.filter(r => !r.signatureOf && fitsLabHero(fp.fighter, 'relic', r.id));
  const starterDead = fitting.filter(
    r => r.from.length > 0 && !SELF_ENABLING_RELICS.has(r.id) && !r.from.some(a => produced.has(a))
  );
  const deadRate = fitting.length > 0 ? starterDead.length / fitting.length : 0;
  if (deadRate >= 0.25) {
    errors.push(
      `Gate A: hero '${fp.fighter}' fitsLabHero starter-dead rate ${Math.round(deadRate * 100)}% >= 25% (${starterDead.map(r => r.id).join(', ')})`
    );
  }
}

// 8d. Tag-to-Engine Honesty for Marks & Piñata Evo B 2-Piñata copy contract
if (!engineSrc.includes('isLabCardMarked')) {
  errors.push('Gate A: src/lab/engine.ts must define unified isLabCardMarked helper');
}
for (const w of LAB_WEAPONS) {
  if (w.produces.includes('marks') && !engineSrc.includes(`'${w.id}'`)) {
    errors.push(`Gate A: marks-tagged weapon '${w.id}' not wired in engine.ts`);
  }
}
const pinataEvoB = LAB_WEAPON_EVO_B_BULLETS['pinata'];
if (pinataEvoB) {
  const pinataBText = labBulletsText(pinataEvoB).toLowerCase();
  if (!/(2|two|both)/.test(pinataBText)) {
    errors.push(`Gate A: pinata Evo B bullet must clearly reflect 2 Piñatas: "${labBulletsText(pinataEvoB)}"`);
  }
}

// Guardrail: Zero floating eyebrow/badge tabs ("High Risk", "Fits your build", "Fits your hero") above LabItemCard
for (const rel of ['src/lab/LabItemCard.tsx', 'src/lab/LabShopView.tsx', 'src/lab/LabTreasureChestModal.tsx']) {
  const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
  for (const bannedBadge of ['High Risk', 'High Danger', 'Fits your build', 'Fits your hero']) {
    if (src.includes(bannedBadge)) {
      errors.push(`Forbidden item-card eyebrow badge "${bannedBadge}" found in ${rel}`);
    }
  }
}

// 6d. Zero Art Reuse Guardrail across all Weapons (36), Relics (154), Crafts (19), and Dares (6)
const artOwnersByFile = new Map<string, string[]>();
const recordItemArt = (label: string, kind: 'weapon' | 'relic' | 'craft' | 'dare', id: string, icon: string, signatureArtId?: string) => {
  const ref = resolveLabItemArt(kind, id, icon as Parameters<typeof resolveLabItemArt>[2], signatureArtId);
  let resolvedFile: string | undefined;
  if (ref.kind === 'weapon') resolvedFile = nb3WeaponFiles.get(ref.id);
  else if (ref.kind === 'item') resolvedFile = nb3ItemFiles.get(ref.id);
  else if (ref.kind === 'passive') resolvedFile = nb3PassiveFiles.get(ref.id);
  else resolvedFile = iconToFile.get(ref.name);

  if (!resolvedFile) {
    errors.push(`Item art missing: ${label} resolved to ${JSON.stringify(ref)} which is not registered in nb3IconAssets.ts / Icon.tsx`);
    return;
  }
  if (!fs.existsSync(path.join(REPO_ROOT, resolvedFile))) {
    errors.push(`Item art file missing on disk: ${label} -> ${resolvedFile}`);
    return;
  }
  const owners = artOwnersByFile.get(resolvedFile) ?? [];
  owners.push(label);
  artOwnersByFile.set(resolvedFile, owners);
};

for (const w of LAB_WEAPONS) recordItemArt(`weapon:${w.id}`, 'weapon', w.id, w.icon);
for (const r of LAB_RELICS) recordItemArt(`relic:${r.id}`, 'relic', r.id, r.icon, r.artId);
for (const c of LAB_SHOP_CRAFTS) recordItemArt(`craft:${c.id}`, 'craft', c.id, c.icon);
for (const d of LAB_CRIMSON_DARES) recordItemArt(`dare:${d.id}`, 'dare', d.id, d.icon);

for (const [file, owners] of artOwnersByFile.entries()) {
  if (owners.length > 1) {
    errors.push(`Duplicate item art (${owners.length}x) for ${file}: ${owners.join(', ')}`);
  }
}

// 7. Zero trademark mentions in src/lab/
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
  `✓ Summit Peak v3 validated: ${LAB_ATTRIBUTES.length} attrs, ${LAB_FIGHTER_PASSIVES.length} heroes (30/30 starters, 3 hints), ${LAB_WEAPONS.length} weapons (72 2-way evos × Lv 1-5 = 540 states), ${LAB_RELICS.length} relics (${critRelics} Crit, ${vitalityRelics} Vitality, ${bigBrainRelics} Big-Brain/${hintEarnerRelics} Hint-Earners), ${LAB_ALIEN_POOL.length} floor aliens + ${LAB_PEAK_BOSSES.length} Peak Bosses (${seenSlugs.size} packs), 0 banned terms.`
);
