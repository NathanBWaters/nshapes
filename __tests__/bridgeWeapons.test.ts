import { WEAPONS, getBridgeWeaponsForTrigger, rollBridgeEffects, hasBridgeWeaponsForTrigger } from '@/utils/gameDefinitions';
import { Weapon, BridgeTriggerType, BridgeEffectType } from '@/types';

describe('Bridge Weapons', () => {
  const bridgeWeapons = WEAPONS.filter(w => w.specialEffect === 'bridge');

  describe('Weapon Definitions', () => {
    it('should have 5 bridge weapons', () => expect(bridgeWeapons.length).toBe(5));
    it('all bridge weapons should be legendary rarity', () => bridgeWeapons.forEach(w => expect(w.rarity).toBe('legendary')));
    it('all bridge weapons should have empty effects (no stat bonuses)', () => bridgeWeapons.forEach(w => expect(Object.keys(w.effects).length).toBe(0)));
    it('all bridge weapons should have bridgeEffect defined', () => {
      bridgeWeapons.forEach(w => {
        expect(w.bridgeEffect).toBeDefined();
        expect(w.bridgeEffect?.trigger).toBeDefined();
        expect(w.bridgeEffect?.chance).toBeGreaterThan(0);
        expect(w.bridgeEffect?.effect).toBeDefined();
      });
    });
    it('all bridge weapons should have maxCount defined', () => {
      bridgeWeapons.forEach(w => {
        expect(w.maxCount).toBeGreaterThan(0);
        expect(w.maxCount).toBeLessThanOrEqual(3);
      });
    });
    it('bridge weapon prices should be in balanced range (10-14 coins)', () => {
      bridgeWeapons.forEach(w => {
        expect(w.price).toBeGreaterThanOrEqual(10);
        expect(w.price).toBeLessThanOrEqual(14);
      });
    });
  });

  describe('Trigger Coverage', () => {
    const expectedTriggers: BridgeTriggerType[] = ['onTimeGain', 'onDestruction', 'onEcho', 'onCoinGain', 'onHealthLoss'];
    it('should cover all used trigger types', () => {
      const usedTriggers = bridgeWeapons.map(w => w.bridgeEffect?.trigger);
      expectedTriggers.forEach(t => expect(usedTriggers).toContain(t));
    });
  });

  describe('Effect Coverage', () => {
    const usedEffects = bridgeWeapons.map(w => w.bridgeEffect?.effect);
    it.each<[string, BridgeEffectType]>([
      ['echo', 'triggerEcho'], ['heal', 'heal'], ['fire', 'fireCard'], ['hint', 'gainHint'], ['explosion', 'explosion'],
    ])('should have %s effects', (_label, eff) => expect(usedEffects).toContain(eff));
  });

  describe('Specific Bridge Weapons', () => {
    it.each<[string, BridgeTriggerType, BridgeEffectType, number, number]>([
      ['Temporal Rift', 'onTimeGain', 'triggerEcho', 25, 2],
      ['Soul Harvest', 'onDestruction', 'heal', 10, 3],
      ['Cascade Core', 'onEcho', 'fireCard', 20, 2],
      ["Fortune's Blessing", 'onCoinGain', 'gainHint', 20, 3],
      ['Life Link', 'onHealthLoss', 'explosion', 30, 2],
    ])('%s should trigger %s on %s at %i%% chance (max %i)', (name, trigger, effect, chance, maxCount) => {
      const weapon = WEAPONS.find(w => w.name === name);
      expect(weapon?.bridgeEffect).toMatchObject({ trigger, effect, chance });
      expect(weapon?.maxCount).toBe(maxCount);
    });
  });

  describe('Bridge Effect Amounts', () => {
    it.each<[string, string, number]>([
      ['Soul Harvest', 'heal 1 HP', 1],
      ['Cascade Core', 'fire 1 card', 1],
      ["Fortune's Blessing", 'give 1 hint', 1],
    ])('%s should %s', (name, _desc, amount) => {
      expect(WEAPONS.find(w => w.name === name)?.bridgeEffect?.amount).toBe(amount);
    });
  });

  describe('Bridge Resolution Functions', () => {
    const soulHarvest = WEAPONS.find(w => w.name === 'Soul Harvest')!;
    const lifeLink = WEAPONS.find(w => w.name === 'Life Link')!;
    const mkBridge = (id: string, chance: number, amount = 1): Weapon => ({
      ...soulHarvest, id, bridgeEffect: { trigger: 'onDestruction', chance, effect: 'heal', amount },
    });

    describe('getBridgeWeaponsForTrigger', () => {
      it('should return empty array when no bridge weapons', () => {
        expect(getBridgeWeaponsForTrigger('onDestruction', WEAPONS.filter(w => w.specialEffect !== 'bridge').slice(0, 5))).toEqual([]);
      });
      it('should return matching bridge weapons for trigger', () => {
        const result = getBridgeWeaponsForTrigger('onDestruction', [soulHarvest, lifeLink]);
        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('Soul Harvest');
      });
      it('should return all matching weapons when multiple exist', () => {
        expect(getBridgeWeaponsForTrigger('onDestruction', [soulHarvest, { ...soulHarvest, id: 'soul-harvest-2' }, lifeLink])).toHaveLength(2);
      });
      it('should return empty array when trigger type does not match', () => {
        expect(getBridgeWeaponsForTrigger('onTimeGain', [soulHarvest])).toEqual([]);
      });
    });

    describe('hasBridgeWeaponsForTrigger', () => {
      it('should return false when no matching bridge weapons', () => expect(hasBridgeWeaponsForTrigger('onTimeGain', [soulHarvest])).toBe(false));
      it('should return true when matching bridge weapons exist', () => expect(hasBridgeWeaponsForTrigger('onDestruction', [soulHarvest])).toBe(true));
    });

    describe('rollBridgeEffects', () => {
      it('should return empty array when no matching bridge weapons', () => expect(rollBridgeEffects('onTimeGain', [soulHarvest])).toEqual([]));
      it('should respect chance probability (100% chance should always trigger)', () => {
        const w = [mkBridge('guaranteed-test', 100)];
        for (let i = 0; i < 10; i++) expect(rollBridgeEffects('onDestruction', w)).toEqual([expect.objectContaining({ effect: 'heal', amount: 1 })]);
      });
      it('should respect chance probability (0% chance should never trigger)', () => {
        const w = [mkBridge('impossible-test', 0)];
        for (let i = 0; i < 10; i++) expect(rollBridgeEffects('onDestruction', w)).toEqual([]);
      });
      it('should include weapon name in result', () => {
        expect(rollBridgeEffects('onDestruction', [mkBridge('named-test', 100)])[0].weaponName).toBe('Soul Harvest');
      });
      it('should roll for each matching weapon independently', () => {
        const result = rollBridgeEffects('onDestruction', [mkBridge('test-1', 100, 1), mkBridge('test-2', 100, 2)]);
        expect(result.map(r => r.amount)).toEqual([1, 2]);
      });
    });
  });
});
