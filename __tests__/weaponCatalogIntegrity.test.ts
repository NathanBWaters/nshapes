/** Canonical Weapon Catalog, Entropy PRNG, Whole-Stat Determinism, Role Sharpening, and Growth/Copy Integrity Tests. */
import { FREE_PLAY_ONLY_DEFINITIONS, LEGACY_WEAPON_RARITY, SHARED_WEAPONS, WEAPONS } from '@/utils/gameDefinitions';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import { ALL_ARMORY_WEAPON_IDS, FREE_PLAY_ONLY_WEAPONS, armoryBaseWeapon, getArmoryWeapon, weaponRuleSource } from '@/adventure/data/armory';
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
});
