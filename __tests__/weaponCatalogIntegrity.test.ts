/** Canonical Weapon Catalog, Entropy PRNG, Whole-Stat Determinism, Role Sharpening, and Growth/Copy Integrity Tests. */
import fs from 'fs';
import path from 'path';
import { FREE_PLAY_ONLY_DEFINITIONS, LEGACY_WEAPON_RARITY, SHARED_WEAPONS, WEAPONS } from '@/utils/gameDefinitions';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import { ALL_ARMORY_WEAPON_IDS, FREE_PLAY_ONLY_WEAPONS, armoryBaseWeapon, getArmoryWeapon, weaponRuleSource } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/weaponEvolutions';
import { LEVEL_BRIEFS, MECHANIC_VISUAL_DEFAULTS } from '@/adventure/data/levelBriefs';
import { FIGHTERS } from '@/adventure/data/fighters';
import { LEVEL_CHALLENGES } from '@/adventure/data/levelChallenges';
import { MECHANICS } from '@/adventure/data/mechanics';
import { resetDevOverrides, setDevOverrides } from '@/adventure/engine/devOverrides';
import {
  WEAPON_CADENCE, WEAPON_CATALOG, WEAPON_CATALOG_LIST, bracketParam, exportWeaponParameterTable, getWeaponCatalogEntry,
} from '@/adventure/data/weapons/catalog';
import { WHOLE_STATS, formatStat, weaponStatDefs, weaponStatLines, weaponValues } from '@/adventure/data/weaponStats';
import { WEAPON_GROWTH } from '@/adventure/data/weaponGrowth';
import { WEAPON_GUIDE, hasWeaponGuide } from '@/adventure/data/weaponGuide';
import { getUpgrade } from '@/adventure/data/upgrades';
import { hasWeaponRole } from '@/adventure/data/weaponRoles';
import { hasWeaponVoice } from '@/audio/voices';
import { BALANCE_TARGETS } from '@/adventure/balance/targets';
import { resolveWholeStats } from '@/adventure/loadout';
import { ENTROPY_JITTER_FRACTION, createProcAccumulator, getEntropyCharge, rollEntropyBatch, rollEntropyProc } from '@/adventure/engine/entropy';

const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

describe('[TP-10] Canonical 56-Weapon Parameter Registry & zero shadowing', () => {
  it('has zero duplicate IDs across SHARED_WEAPONS, FREE_PLAY_ONLY_DEFINITIONS, and ADVENTURE_WEAPONS', () => {
    const sharedIds = SHARED_WEAPONS.map(w => w.id);
    const freePlayOnlyIds = FREE_PLAY_ONLY_DEFINITIONS.map(w => w.id);
    const advIds = ADVENTURE_WEAPONS.map(w => w.id);
    for (const list of [sharedIds, freePlayOnlyIds, advIds, [...sharedIds, ...freePlayOnlyIds, ...advIds]]) {
      expect(new Set(list).size).toBe(list.length);
    }
    expect(WEAPONS.some(w => w.id === 'revenge-linker')).toBe(false);
    expect(ADVENTURE_WEAPONS.some(w => w.id === 'revenge-linker')).toBe(true);
    expect(LEGACY_WEAPON_RARITY['revenge-linker']).toBe('legendary');
    expect(FREE_PLAY_ONLY_WEAPONS).toContain('sympathetic-flames');
  });

  it('preserves all 69 Armory weapons in WEAPON_CATALOG with 100% Lv 1–5 equivalence', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(69);
    expect(WEAPON_CATALOG_LIST).toHaveLength(69);
    expect(Object.keys(WEAPON_CATALOG)).toHaveLength(69);
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const entry = getWeaponCatalogEntry(id)!;
      expect(entry).toBeDefined();
      expect([hasWeaponGuide(id), hasWeaponRole(id), hasWeaponVoice(id)]).toEqual([true, true, true]);
      const base = armoryBaseWeapon(id)!;
      expect(base).toBeDefined();
      for (const level of [1, 2, 3, 4, 5] as const) expect(entry.levels[level - 1]).toEqual(weaponValues(base, { level, tuning: {} }));
      for (const spec of Object.values(entry.stats)) {
        expect(spec.bracketLabel).toBe(bracketParam(spec.label));
        expect(spec.bracketLabel).toMatch(/^\[.+\]$/);
        expect(spec.levels).toHaveLength(5);
      }
    }
  });

  it('exports a non-empty flat parameter spreadsheet table with all 69 weapons represented', () => {
    const rows = exportWeaponParameterTable();
    expect(rows.length).toBeGreaterThanOrEqual(69);
    expect(new Set(rows.map(r => r.id)).size).toBe(69);
    for (const row of rows) {
      expect(row.bracketLabel).toMatch(/^\[.+\]$/);
      expect(Number.isFinite(row.lv1) && Number.isFinite(row.lv5)).toBe(true);
    }
    expect([WEAPON_CADENCE.CLARITY_EVERY, WEAPON_CADENCE.CLARITY_EVERY_HIGH]).toEqual([5, 4]);
  });
});

describe('[GP-19] Clean integer WHOLE_STATS & deterministic damped entropy PRNG', () => {
  it('resolves every WHOLE_STATS field as a clean integer across all 56 weapons × Lv 1–5 × T0–T4', () => {
    const wholeSet = new Set<string>(WHOLE_STATS);
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const base = armoryBaseWeapon(id)!;
      const defs = weaponStatDefs(base);
      const keys = Object.keys(defs);
      for (const level of [1, 2, 3, 4, 5] as const) {
        for (const tier of [0, 1, 2, 3, 4] as const) {
          const tuning = Object.fromEntries(keys.map(k => [k, tier]));
          for (const [k, v] of Object.entries(weaponValues(base, { level, tuning }))) {
            if (wholeSet.has(k) || defs[k]?.whole) {
              expect({ id, level, tier, k, v, isInt: Number.isInteger(v) }).toEqual({ id, level, tier, k, v, isInt: true });
            }
          }
          const built = getArmoryWeapon(id, { [id]: { level, tuning } })!;
          for (const line of weaponStatLines(base, { level, tuning })) {
            if (line.unit === 'count') expect(formatStat(line.unit, line.value)).not.toMatch(/\d+-\d+/);
          }
          expect(built.description).not.toMatch(/\b\d+-\d+\s+(extra\s+)?(cards?|hints?|hearts?|links?)\b/i);
        }
      }
    }
  });

  it('resolveWholeStats is 100% deterministic regardless of rand input', () => {
    const sample = { maxHealth: 4.6, hints: 2.2, maxHints: 3.8, fieldSize: 1.5, startingConnections: 2 };
    const a = resolveWholeStats(sample, () => 0.0001);
    expect(a).toEqual(resolveWholeStats(sample, () => 0.9999));
    expect(a).toEqual({ maxHealth: 5, hints: 2, maxHints: 4, fieldSize: 2, startingConnections: 2 });
  });

  it('rollEntropyProc maintains unbiased expectation and enforces bounded dry streaks', () => {
    const rand = mulberry32(20261126);
    for (const pct of [18, 34, 55]) {
      let state = createProcAccumulator();
      let totalTriggers = 0;
      let streak = 0;
      let maxStreak = 0;
      const trials = 10000;
      for (let i = 0; i < trials; i++) {
        const res = rollEntropyProc(state, 'blast', pct, rand);
        state = res.nextState;
        expect(res.nextAccum).toBeGreaterThanOrEqual(0);
        expect(res.nextAccum).toBeLessThan(100);
        expect(res.chargeRatio).toBeCloseTo(getEntropyCharge(state, 'blast'), 6);
        if (res.triggered) { totalTriggers += res.triggers; streak = 0; }
        else maxStreak = Math.max(maxStreak, ++streak);
      }
      expect(Math.abs((totalTriggers / trials) * 100 - pct)).toBeLessThan(1.0);
      expect(maxStreak).toBeLessThanOrEqual(Math.ceil(100 / (pct * (1 - ENTROPY_JITTER_FRACTION))) - 1);
    }
  });

  it('handles edge rates (<=0%, 100%, >100%) and batch rolling deterministically', () => {
    const start = createProcAccumulator();
    expect(rollEntropyProc(start, 'blast', 0, () => 0.5)).toMatchObject({ triggered: false, triggers: 0 });
    expect(rollEntropyProc(start, 'blast', -10, () => 0.5).triggered).toBe(false);
    expect(rollEntropyProc(start, 'blast', 100, () => 0.5)).toMatchObject({ triggered: true, triggers: 1 });
    expect(rollEntropyProc(start, 'blast', 200, () => 0.5).triggers).toBe(2);
    expect(rollEntropyBatch(start, [['blast', 60], ['echo', 60]], mulberry32(42)))
      .toEqual(rollEntropyBatch(start, [['blast', 60], ['echo', 60]], mulberry32(42)));
  });
});

describe('[GP-11] Role sharpening & utility purity', () => {
  const PURE_UTILITY_IDS = [
    'clarity-lens', 'mending-charm', 'life-vessel', 'field-stone', 'fortunes-favor', 'crystal-orb', 'fortunes-blessing',
  ] as const;

  it('pure utility weapons carry zero direct hit/blast/laser/setDamage riders', () => {
    for (const id of PURE_UTILITY_IDS) {
      for (const level of [1, 5] as const) {
        const source = weaponRuleSource(getArmoryWeapon(id, { [id]: { level, tuning: {} } })!);
        const hasRawDamageRule = (source.rules ?? []).some(ru =>
          ru.effects.some(e => e.do === 'damage' || e.do === 'explode' || e.do === 'laser')
        );
        const mods = source.modifiers ?? {};
        const hasRawDamageMod = (mods.setDamage ?? 0) > 0 || (mods.conditionalDamage?.length ?? 0) > 0 || (mods.hintHeldDamage ?? 0) > 0;
        expect({ id, level, hasRawDamageRule, hasRawDamageMod }).toEqual({ id, level, hasRawDamageRule: false, hasRawDamageMod: false });
      }
    }
  });

  it('updates BALANCE_TARGETS utility floors, base-damage share, and per-weapon evolution floors', () => {
    expect(BALANCE_TARGETS.baseDamageShare[0]).toBe(0.6);
    for (const k of ['board', 'survival', 'insight', 'tempo'] as const) expect(BALANCE_TARGETS.soloLate[k][0]).toBe(0.95);
    expect(BALANCE_TARGETS.inBuild[0]).toBe(1.06);
    expect(BALANCE_TARGETS.evoRuleLift[0]).toBe(1.05);
  });
});

describe('[GP-09] Obscure weapon growth micro-watches eliminated', () => {
  it('uses zero corners, oneTwoThree, sameColorAgain, or allRed watches in WEAPON_GROWTH', () => {
    const forbiddenTests = new Set(['corners', 'oneTwoThree', 'sameColorAgain']);
    for (const [weaponId, defs] of Object.entries(WEAPON_GROWTH)) {
      for (const def of defs) {
        const testName = def.watch.on === 'set' ? def.watch.test : undefined;
        expect({ weaponId, testName, forbidden: testName ? forbiddenTests.has(testName) : false }).toEqual({ weaponId, testName, forbidden: false });
        expect(def.watch.on === 'mistake' && def.watch.allRed === true).toBe(false);
      }
    }
  });
});

describe('[weapon-craft] Mom-readable weapon, growth & Evolution Lab copy guardrails', () => {
  const BANNED_JARGON =
    /\bcompound(?:s|ing)?\b|\bperm\b|\bmult\b|\bdmg\b|\bevos?\b|diff-shape|\boverheal(?:s|ing)?\b|\btrio\b|charged card|\bHP\b|timed evolutions?|Ascend(?:s|ing|ed)?|\bdimensions?\b|\bdimensional\b|\/dim\b/i;

  it('keeps all 56 base weapons, growth tracks, 56 guide tips, and Evolution Lab free of banned jargon and stale timed-evo copy', () => {
    const violations: string[] = [];
    const check = (tag: string, text: string) => { if (BANNED_JARGON.test(text)) violations.push(`${tag} -> ${text}`); };

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const built = getArmoryWeapon(id, { [id]: { level: 1, tuning: {} } })!;
      check(`weapon:${id}.description`, built.description);
      check(`weapon:${id}.shortDescription`, built.shortDescription);
      if (WEAPON_GUIDE[id]) check(`guide:${id}.tip`, WEAPON_GUIDE[id].tip);
    }
    for (const [id, defs] of Object.entries(WEAPON_GROWTH)) {
      for (const def of defs) { check(`growth:${id}.gives`, def.gives); check(`growth:${id}.look`, def.look); }
    }
    const evoLab = getUpgrade('evolution_lab');
    for (const tier of [1, 2, 3]) {
      const text = evoLab.description(tier);
      if (/duration|\+\d+s/i.test(text) || BANNED_JARGON.test(text)) violations.push(`upgrade:evolution_lab(t=${tier}) -> ${text}`);
    }
    expect(violations).toEqual([]);
  });

  it('keeps all 207 evolutions free of banned abbreviations, heart glyphs, and "free Echo Match" copy', () => {
    const EVO_BANNED = /\bdmg\b|(?<!\{)\bevos?\b(?!\})|♥|\b(same-#|1-diff)\b|\bTri\b|\boverheal\w*|\bfree\s+(?:Echo\s+)?Match/i;
    const violations: string[] = [];
    for (const evo of WEAPON_EVOLUTIONS) {
      for (const field of ['tagline', 'shortVerb', 'conditionText'] as const) {
        const text = evo[field];
        if (text && EVO_BANNED.test(text)) {
          violations.push(`${evo.id}.${field} -> ${text}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('keeps Level 1-7 Big Hits target aligned across challenges, mechanics, and briefs and keeps public HTML free of stale counts/retired systems', () => {
    const bigHit = LEVEL_CHALLENGES['1-7'].find(c => c.id === '1-7:big-hit');
    expect(bigHit?.condition).toEqual({ kind: 'bigHit', n: 300 });
    expect(LEVEL_BRIEFS['1-7'].sentence).toContain('300+');
    expect(LEVEL_BRIEFS['1-7'].badgeText).toBe('300+');
    expect(MECHANIC_VISUAL_DEFAULTS.big_hits.badgeText).toBe('300+');
    expect(MECHANICS.big_hits.body.join(' ')).toContain('300');
    expect(MECHANICS.big_hits.coach).toContain('300');

    const htmlFiles = [
      'public/guide/index.html',
      'public/about/index.html',
      'public/support.html',
      'public/privacy.html',
      'public/games-like-balatro/index.html',
      'public/pattern-matching-roguelike/index.html',
    ];
    const UNIFIED_META_PITCH =
      'Spot 3-card trios to fire explosive combos, parry boss attacks, and awaken 180+ weapon evolutions in a fast pattern-matching roguelike.';
    const STALE_HTML_RE = /skill webs?|skill nodes?|59 (?:Campaign|hand-crafted|handcrafted|campaign|Adventure)|59-stage|60\+?\s+(?:Armory\s+)?[Ww]eapons|180\+?\s+(?:bespoke\s+)?(?:[Ww]eapon\s+)?[Ee]volutions|58 (?:free |Style Store )?cosmetics|2(?:–|-|&ndash;)4(?:P| [Pp]layer)|up to 3 friends|\bGrudge\b|Keen Eye|Phoenix Pyre|Training Lab|2× Stagger/;
    const staleHits: string[] = [];
    for (const rel of htmlFiles) {
      const content = fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8').split(UNIFIED_META_PITCH).join('');
      const m = content.match(STALE_HTML_RE);
      if (m) staleHits.push(`${rel}: ${m[0]}`);
    }
    expect(staleHits).toEqual([]);
  });

  it('keeps Camp fighter archetype subtitles cleanly Title-Cased and aligned with each fighter summary', () => {
    for (const fighter of FIGHTERS) {
      const blurbPrefix = fighter.blurb.split(':')[0]?.trim() ?? '';
      const summaryPrefix = fighter.summary.split(':')[0]?.trim() ?? '';
      // Camp.tsx capitalizes space-separated words only, so hyphenated words must already use Title Case after hyphens.
      expect(blurbPrefix).not.toMatch(/-[a-z]/);
      expect(blurbPrefix.toLowerCase()).toContain(summaryPrefix.toLowerCase());
    }
  });

  it('keeps untuned Lv 1–5 weapon damage stats clean (no "3.5 damage" / "22.5" drift) and formats quarter-seconds honestly', () => {
    const ALLOWED_FRACTIONAL_DMG = new Set(['card-lasso:perCard', 'snowball:step']);
    const violations: string[] = [];
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const base = armoryBaseWeapon(id)!;
      let prevVals: Record<string, number> | null = null;
      for (let lv = 1; lv <= 5; lv++) {
        const lines = weaponStatLines(base, { level: lv, tuning: {} });
        const curVals: Record<string, number> = {};
        for (const l of lines) {
          curVals[l.key] = l.value;
          if (l.unit === 'dmg' && !Number.isInteger(l.value) && !ALLOWED_FRACTIONAL_DMG.has(`${id}:${l.key}`)) {
            violations.push(`${id} Lv${lv} ${l.key}=${l.value}`);
          }
          if (/\bSet\b|\bSets\b/.test(l.label)) {
            violations.push(`${id} label uses Set: ${l.label}`);
          }
        }
        if (prevVals && lines.length > 0) {
          for (const l of lines) {
            if (curVals[l.key] < prevVals[l.key]) violations.push(`${id} Lv${lv - 1}->Lv${lv} regressed ${l.key}`);
          }
          if (id === 'flint-spark' && !lines.some(l => curVals[l.key] > prevVals![l.key])) {
            violations.push(`${id} Lv${lv - 1}->Lv${lv} upgraded zero stats`);
          }
        }
        prevVals = curVals;
      }
    }
    expect(violations).toEqual([]);
    expect(getArmoryWeapon('flint-spark', { 'flint-spark': { level: 2, tuning: {} } })!.shortDescription).not.toContain('3.5');
    expect(getArmoryWeapon('echo-chamber', { 'echo-chamber': { level: 1, tuning: {} } })!.shortDescription).toContain('1.5s');
    expect(getArmoryWeapon('echo-chamber', { 'echo-chamber': { level: 2, tuning: {} } })!.shortDescription).toContain('2s');
    expect(getArmoryWeapon('echo-chamber', { 'echo-chamber': { level: 4, tuning: {} } })!.shortDescription).toContain('3s');
    expect(formatStat('s', 1.25)).toBe('1.25s');
    expect(formatStat('s', 1.75)).toBe('1.75s');
  });

  it('wires __DEV__ getEffectiveWeaponStats overrides through weaponStatLines, weaponValues, and getArmoryWeapon', () => {
    resetDevOverrides();
    try {
      const base = armoryBaseWeapon('blast-powder')!;
      expect(weaponValues(base, { level: 1, tuning: {} }).explosionChance).toBe(20);
      setDevOverrides({ weapons: { 'blast-powder': { explosionChance: 55 } } });
      expect(weaponValues(base, { level: 1, tuning: {} }).explosionChance).toBe(55);
      expect(weaponStatLines(base, { level: 1, tuning: {} }).find(l => l.key === 'explosionChance')?.value).toBe(55);
      expect(getArmoryWeapon('blast-powder')!.description).toContain('55%');
    } finally {
      resetDevOverrides();
    }
    expect(getArmoryWeapon('blast-powder')!.description).toContain('20%');
  });
});
