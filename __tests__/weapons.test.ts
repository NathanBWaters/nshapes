import { WEAPONS, generateShopWeapons, getRandomShopWeapon, getWeaponsByRarity, calculatePlayerTotalStats, initializePlayer, canObtainWeapon, getPlayerWeaponCount } from '@/utils/gameDefinitions';
import type { Weapon, WeaponRarity } from '@/types';
import { createRng } from '@/adventure/engine/rng';

describe('Weapon Definitions', () => {
  describe('WEAPONS array', () => {
    it('should have exactly 25 weapons (24 shared + 1 Free-Play-only; duplicate revenge-linker lives in ADVENTURE_WEAPONS)', () => { expect(WEAPONS).toHaveLength(25); });
    it.each<[WeaponRarity, number, string]>([
      ['common', 17, '17 common weapons'],
      ['rare', 1, '1 rare weapon (Sympathetic Flames, Free Play only)'],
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

    it.each<[WeaponRarity, number, number]>([['common', 5, 10], ['rare', 10, 20], ['legendary', 10, 14]])('%s weapons should cost %i-%i coins', (rarity, lo, hi) => {
      for (const w of WEAPONS.filter(x => x.rarity === rarity)) { expect(w.price).toBeGreaterThanOrEqual(lo); expect(w.price).toBeLessThanOrEqual(hi); }
    });

    it('each weapon is one item: no two entries share a name and the same effects', () => {
      const byName = new Map<string, Weapon[]>();
      for (const w of WEAPONS) byName.set(w.name, [...(byName.get(w.name) ?? []), w]);
      for (const [name, list] of byName) {
        if (list.length === 1) continue;
        expect(name).toBe('Oracle Eye');
        expect(new Set(list.map(w => Object.keys(w.effects).sort().join())).size).toBe(2);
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
      for (const id of ['entropy-engine', 'terra-foundation', 'vital-core', 'life-bloom', 'hourglass-of-ages']) expect(WEAPONS.find(w => w.id === id)).toBeUndefined();
    });

    it('removed auto-hint weapons Oracle Eye and Mystic Sight are absent from WEAPONS', () => {
      expect([WEAPONS.find(w => w.id === 'oracle-eye'), WEAPONS.find(w => w.id === 'mystic-sight')]).toEqual([undefined, undefined]);
    });
  });

  describe('generateShopWeapons', () => {
    it('should generate the specified number of weapons', () => { expect(generateShopWeapons(4)).toHaveLength(4); });
    it('should generate weapons with valid properties', () => {
      for (const w of generateShopWeapons(10)) for (const k of ['id', 'name', 'rarity', 'price']) expect(w).toHaveProperty(k);
    });
    it('should follow approximate rarity distribution over many samples', () => {
      const rng = createRng(2026);
      const spy = jest.spyOn(Math, 'random').mockImplementation(() => rng.next());
      try {
        const total = 1000, weapons: Weapon[] = [];
        for (let i = 0; i < total / 4; i++) weapons.push(...generateShopWeapons(4));
        const cnt = (r: WeaponRarity) => weapons.filter(w => w.rarity === r).length;
        expect(cnt('common') / total).toBeGreaterThan(0.35); expect(cnt('common') / total).toBeLessThan(0.85);
        expect(cnt('rare') / total).toBeGreaterThan(0.10); expect(cnt('rare') / total).toBeLessThan(0.40);
        expect(cnt('epic')).toBeGreaterThanOrEqual(0); expect(cnt('epic') / total).toBeLessThan(0.30);
        expect(cnt('legendary') / total).toBeGreaterThanOrEqual(0.005); expect(cnt('legendary') / total).toBeLessThan(0.15);
      } finally { spy.mockRestore(); }
    });
  });

  describe('getRandomShopWeapon', () => {
    it('should return a valid weapon', () => {
      const w = getRandomShopWeapon();
      for (const k of ['id', 'name', 'rarity']) expect(w).toHaveProperty(k);
    });
    it('should not return weapons at maxCount when player weapons provided', () => {
      const cr = WEAPONS.find(w => w.name === 'Chain Reaction')!;
      for (let i = 0; i < 100; i++) expect(getRandomShopWeapon([cr]).name).not.toBe('Chain Reaction');
    });
  });

  describe('canObtainWeapon', () => {
    const bp = WEAPONS.find(w => w.name === 'Blast Powder')!, cr = WEAPONS.find(w => w.name === 'Chain Reaction')!;
    it('should return true for weapons without maxCount', () => { expect(canObtainWeapon(bp, [bp, bp, bp])).toBe(true); });
    it('should return false when player has maxCount of weapon', () => { expect(canObtainWeapon(cr, [cr])).toBe(false); });
    it('should return true when player has less than maxCount', () => { expect(canObtainWeapon(cr, [])).toBe(true); });
  });

  describe('getPlayerWeaponCount', () => {
    const bp = WEAPONS.find(w => w.name === 'Blast Powder' && w.rarity === 'common')!, sl = WEAPONS.find(w => w.name === 'Seeker Lens')!;
    it('should return 0 for empty weapon list', () => { expect(getPlayerWeaponCount('Chain Reaction', [])).toBe(0); });
    it('should count weapons by name', () => { expect(getPlayerWeaponCount('Blast Powder', [bp, bp, bp])).toBe(3); });
    it('should only count weapons with matching name', () => { expect([getPlayerWeaponCount('Blast Powder', [bp, sl, bp]), getPlayerWeaponCount('Seeker Lens', [bp, sl, bp])]).toEqual([2, 1]); });
  });
});

describe('Stats Calculation', () => {
  describe('calculatePlayerTotalStats', () => {
    const mkPlayer = () => initializePlayer('test', 'Test Player', 'Orange Tabby');
    const byName = (name: string, rarity?: WeaponRarity) => WEAPONS.find(w => w.name === name && (!rarity || w.rarity === rarity))!;

    it('should return base stats for player with no weapons', () => {
      const total = calculatePlayerTotalStats(mkPlayer());
      expect(total.health).toBeDefined(); expect(total.maxHealth).toBeDefined(); expect(total.money).toBeDefined();
    });
    it('should add weapon effects to base stats', () => {
      const p = mkPlayer();
      p.weapons.push(byName('Life Vessel', 'common'));
      expect(calculatePlayerTotalStats(p).maxHealth).toBe(mkPlayer().stats.maxHealth + 2);
    });
    it('should stack multiple weapons of the same type', () => {
      const p = mkPlayer(), lv = byName('Life Vessel', 'common');
      p.weapons.push({ ...lv, id: 'lv1' }, { ...lv, id: 'lv2' }, { ...lv, id: 'lv3' });
      expect(calculatePlayerTotalStats(p).maxHealth).toBe(mkPlayer().stats.maxHealth + 4);
    });
    it('should combine effects from different weapon types', () => {
      const p = mkPlayer(), base = mkPlayer().stats;
      p.weapons.push(byName('Life Vessel', 'common'), byName('Crystal Orb', 'common'));
      const total = calculatePlayerTotalStats(p);
      expect([total.maxHealth, total.maxHints]).toEqual([base.maxHealth + 2, base.maxHints + 1]);
    });
    it.each<[string, WeaponRarity | undefined, keyof ReturnType<typeof calculatePlayerTotalStats>, number]>([
      ['Blast Powder', 'common', 'explosionChance', 10],
      ['Mending Charm', undefined, 'healingChance', 10],
      ['Prismatic Ray', undefined, 'laserChance', 5],
      ['Chrono Shard', 'common', 'startingTime', 15],
    ])('should correctly calculate %s stat', (name, rarity, key, expected) => {
      const p = mkPlayer();
      p.weapons.push(byName(name, rarity));
      expect(calculatePlayerTotalStats(p)[key]).toBe(expected);
    });
  });

  describe('getWeaponsByRarity', () => {
    it('returns all weapons matching the requested rarity', () => {
      for (const r of ['common', 'rare', 'epic', 'legendary'] as WeaponRarity[]) {
        const res = getWeaponsByRarity(r);
        expect(res).toHaveLength(WEAPONS.filter(w => w.rarity === r).length);
        for (const w of res) expect(w.rarity).toBe(r);
      }
    });
  });
});
