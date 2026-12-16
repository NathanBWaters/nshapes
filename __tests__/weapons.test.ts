import { DEFAULT_PLAYER_STATS, SHARED_WEAPONS, WEAPONS } from '@/utils/gameDefinitions';
import { applyWeaponToStats } from '@/adventure/loadout';
import type { Weapon, WeaponRarity } from '@/types';

describe('Weapon Definitions', () => {
  describe('WEAPONS array', () => {
    it('should have exactly 24 shared weapons (dead Free-Play-only sympathetic-flames removed; revenge-linker lives in ADVENTURE_WEAPONS)', () => {
      expect(WEAPONS).toHaveLength(24);
      expect(WEAPONS).toEqual(SHARED_WEAPONS);
    });
    it.each<[WeaponRarity, number, string]>([
      ['common', 17, '17 common weapons'],
      ['rare', 0, '0 rare weapons'],
      ['epic', 0, 'no epic weapons (bundles of two effects are evolutions now)'],
      ['legendary', 7, '7 legendary weapons (bridges, connector specials, Chain Reaction)'],
    ])('should have %s', (rarity, count) => { expect(WEAPONS.filter(w => w.rarity === rarity)).toHaveLength(count); });

    it('has unique ids and no cap-increase (Mastery) weapons', () => {
      expect(new Set(WEAPONS.map(w => w.id)).size).toBe(WEAPONS.length);
      expect(WEAPONS.filter(w => w.name.includes('Mastery'))).toEqual([]);
    });

    it('should have all required weapon types', () => {
      const names = new Set(WEAPONS.map(w => w.name));
      for (const t of ['Blast Powder', 'Field Stone', 'Growth Seed', 'Flint Spark', 'Life Vessel', 'Mending Charm', 'Crystal Orb', 'Seeker Lens', "Fortune's Favor", 'Chrono Shard', 'Time Drop', 'Prismatic Ray', 'Chaos Shard', 'Echo Stone', 'Chain Reaction']) {
        expect(names.has(t)).toBe(true);
      }
    });

    it.each<[WeaponRarity, number, number]>([['common', 5, 10], ['legendary', 10, 14]])('%s weapons should cost %i-%i coins', (rarity, lo, hi) => {
      for (const w of WEAPONS.filter(x => x.rarity === rarity)) { expect(w.price).toBeGreaterThanOrEqual(lo); expect(w.price).toBeLessThanOrEqual(hi); }
    });

    it('each weapon is one item: no two entries share a name and the same effects', () => {
      const byName = new Map<string, Weapon[]>();
      for (const w of WEAPONS) byName.set(w.name, [...(byName.get(w.name) ?? []), w]);
      for (const [, list] of byName) {
        expect(list).toHaveLength(1);
      }
    });
  });

  describe('Weapon Effects', () => {
    it.each<[string, keyof Weapon['effects']]>([
      ['Blast Powder', 'explosionChance'], ['Field Stone', 'fieldSize'], ['Life Vessel', 'maxHealth'],
      ['Mending Charm', 'healingChance'], ['Crystal Orb', 'maxHints'], ['Chrono Shard', 'startingTime'], ['Prismatic Ray', 'laserChance'],
    ])('%s should have %s effect', (name, key) => {
      for (const w of WEAPONS.filter(x => x.name === name)) {
        expect(w.effects).toHaveProperty(key);
        expect(w.effects[key] as number).toBeGreaterThan(0);
      }
    });

    it('every number a weapon has grows by a flat amount per level (perLevel)', () => {
      const levelled = WEAPONS.filter(w => w.perLevel);
      expect(levelled.length).toBeGreaterThanOrEqual(24);
      for (const w of levelled) {
        for (const [key, gain] of Object.entries(w.perLevel!)) { expect(gain).toBeGreaterThan(0); if (key !== 'bridgeChance') expect(w.effects).toHaveProperty(key); }
        for (const [key, base] of Object.entries(w.effects)) if (typeof base === 'number' && key !== 'health') expect(w.perLevel).toHaveProperty(key);
      }
    });

    it('no weapon bundles two unrelated effects (combos are evolutions)', () => {
      for (const id of ['entropy-engine', 'terra-foundation', 'vital-core', 'life-bloom', 'hourglass-of-ages', 'sympathetic-flames']) {
        expect(WEAPONS.find(w => w.id === id)).toBeUndefined();
      }
    });

    it('removed auto-hint weapons Oracle Eye and Mystic Sight are absent from WEAPONS', () => {
      expect([WEAPONS.find(w => w.id === 'oracle-eye'), WEAPONS.find(w => w.id === 'mystic-sight')]).toEqual([undefined, undefined]);
    });
  });

  describe('applyWeaponToStats', () => {
    const byName = (name: string) => WEAPONS.find(w => w.name === name)!;

    it('adds weapon effects to base stats cleanly and stacks multiple copies', () => {
      const base = { ...DEFAULT_PLAYER_STATS };
      const withOne = applyWeaponToStats(base, byName('Life Vessel'));
      expect(withOne.maxHealth).toBe(base.maxHealth + 1);
      const withTwo = applyWeaponToStats(withOne, byName('Crystal Orb'));
      expect([withTwo.maxHealth, withTwo.maxHints]).toEqual([base.maxHealth + 1, base.maxHints + 1]);
    });

    it.each<[string, keyof typeof DEFAULT_PLAYER_STATS, number]>([
      ['Blast Powder', 'explosionChance', 10],
      ['Mending Charm', 'healingChance', 5],
      ['Prismatic Ray', 'laserChance', 5],
      ['Chrono Shard', 'startingTime', 15],
    ])('correctly adds %s stat', (name, key, expected) => {
      const total = applyWeaponToStats({ ...DEFAULT_PLAYER_STATS }, byName(name));
      expect(total[key]).toBe((DEFAULT_PLAYER_STATS[key] as number) + expected);
    });
  });
});
