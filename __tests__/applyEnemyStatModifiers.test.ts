/**
 * Unit tests for applyEnemyStatModifiers function
 */
import { applyEnemyStatModifiers } from '@/utils/enemyFactory';
import { createDummyEnemy } from '@/utils/enemyEffects';
import { activeEnemyCounters } from '@/adventure/engine/run';
import { startFight, testLevel } from './testUtils/adventureFight';
import type { PlayerStats } from '@/types';
import type { EnemyInstance, EnemyStatModifiers } from '@/types/enemy';

// Helper to create a mock enemy with specific stat modifiers
const createMockEnemyWithModifiers = (modifiers: Partial<EnemyStatModifiers>): EnemyInstance => {
  const dummy = createDummyEnemy();
  return {
    ...dummy,
    getStatModifiers: () => modifiers as EnemyStatModifiers,
  };
};

// Helper to create base player stats
const createBaseStats = (overrides: Partial<PlayerStats> = {}): PlayerStats => ({
  level: 1,
  money: 0,
  luck: 0,
  health: 3,
  maxHealth: 3,
  fieldSize: 12,
  freeRerolls: 0,
  explosion: 0,
  damage: 0,
  bombTimer: 0,
  hints: 3,
  maxHints: 5,
  explosionChance: 0,
  explosionDamage: 0,
  laserDamage: 0,
  ricochetDamage: 0,
  burnDamage: 0,
  boardGrowthChance: 0,
  boardGrowthAmount: 0,
  fireSpreadChance: 0,
  healingChance: 0,
  hintGainChance: 0,
  coinGainChance: 0,
  timeGainChance: 0,
  timeGainAmount: 0,
  laserChance: 0,
  startingTime: 0,
  ricochetChance: 0,
  ricochetChainChance: 0,
  echoChance: 0,
  chainReactionChance: 0,
  timeGainTriggerCap: 5,
  // Connector weapon stats
  connectionChance: 0,
  startingConnections: 0,
  echoTimeBonusPerLink: 0,
  linkedFireMultiplier: 1,
  bonusConnectionChance: 0,
  ...overrides,
});

describe('applyEnemyStatModifiers', () => {
  describe('percentage reduction behavior', () => {
    it('applies exact configured explosion reduction percentage', () => {
      const baseStats = createBaseStats({ explosionChance: 40 });
      const enemy = createMockEnemyWithModifiers({ explosionChanceReduction: 35 });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      // 40 * (1 - 0.35) = 26
      expect(result.explosionChance).toBe(26);
    });

    it('applies exact configured fire spread reduction percentage', () => {
      const baseStats = createBaseStats({ fireSpreadChance: 30 });
      const enemy = createMockEnemyWithModifiers({ fireSpreadChanceReduction: 20 });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      // 30 * (1 - 0.20) = 24
      expect(result.fireSpreadChance).toBe(24);
    });

    it('applies exact configured laser reduction percentage', () => {
      const baseStats = createBaseStats({ laserChance: 45 });
      const enemy = createMockEnemyWithModifiers({ laserChanceReduction: 25 });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      // Math.round(45 * 0.75) = 34
      expect(result.laserChance).toBe(34);
    });

    it('applies exact configured hint gain reduction percentage', () => {
      const baseStats = createBaseStats({ hintGainChance: 60 });
      const enemy = createMockEnemyWithModifiers({ hintGainChanceReduction: 35 });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      // 60 * 0.65 = 39
      expect(result.hintGainChance).toBe(39);
    });

    it('applies exact configured time gain reduction percentage', () => {
      const baseStats = createBaseStats({ timeGainChance: 24 });
      const enemy = createMockEnemyWithModifiers({ timeGainChanceReduction: 15 });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      // Math.round(24 * 0.85) = 20
      expect(result.timeGainChance).toBe(20);
    });

    it('applies exact configured healing reduction percentage', () => {
      const baseStats = createBaseStats({ healingChance: 33 });
      const enemy = createMockEnemyWithModifiers({ healingChanceReduction: 20 });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      // Math.round(33 * 0.80) = 26
      expect(result.healingChance).toBe(26);
    });
  });

  describe('retains some capability', () => {
    it('never reduces explosion chance to 0 when player has non-zero chance', () => {
      const baseStats = createBaseStats({ explosionChance: 10 });
      const enemy = createMockEnemyWithModifiers({ explosionChanceReduction: 100 });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      // 10 / 3 ≈ 3 (rounded) - still > 0
      expect(result.explosionChance).toBeGreaterThan(0);
    });

    it('returns 0 only when base stat is 0', () => {
      const baseStats = createBaseStats({ explosionChance: 0 });
      const enemy = createMockEnemyWithModifiers({ explosionChanceReduction: 35 });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      expect(result.explosionChance).toBe(0);
    });
  });

  describe('no enemy', () => {
    it('returns base stats unchanged when enemy is null', () => {
      const baseStats = createBaseStats({ explosionChance: 40 });

      const result = applyEnemyStatModifiers(baseStats, null);

      expect(result.explosionChance).toBe(40);
    });

    it('returns base stats unchanged when enemy is undefined', () => {
      const baseStats = createBaseStats({ explosionChance: 40 });

      const result = applyEnemyStatModifiers(baseStats, undefined);

      expect(result.explosionChance).toBe(40);
    });
  });

  describe('no reduction', () => {
    it('does not modify stats when enemy has no reductions', () => {
      const baseStats = createBaseStats({
        explosionChance: 40,
        fireSpreadChance: 30,
        laserChance: 20,
      });
      const enemy = createMockEnemyWithModifiers({});

      const result = applyEnemyStatModifiers(baseStats, enemy);

      expect(result.explosionChance).toBe(40);
      expect(result.fireSpreadChance).toBe(30);
      expect(result.laserChance).toBe(20);
    });
  });

  describe('multiple reductions', () => {
    it('applies division independently to each stat', () => {
      const baseStats = createBaseStats({
        explosionChance: 30,
        fireSpreadChance: 60,
        healingChance: 45,
      });
      const enemy = createMockEnemyWithModifiers({
        explosionChanceReduction: 20,
        fireSpreadChanceReduction: 30,
        healingChanceReduction: 25,
      });

      const result = applyEnemyStatModifiers(baseStats, enemy);

      expect(result.explosionChance).toBe(24);  // 30 * 0.80
      expect(result.fireSpreadChance).toBe(42);  // 60 * 0.70
      expect(result.healingChance).toBe(34);  // Math.round(45 * 0.75)
    });
  });

  describe('Adventure run integration', () => {
    it('wires enemy stat modifiers into RunState.stats and exposes activeEnemyCounters', () => {
      const dummyRun = startFight({
        save: { armory: ['flint-spark'], charms: ['flint-spark'] },
        level: testLevel({ foes: [{ name: 'Dummy', hp: 100 }] }),
        features: ['hearts', 'gear'],
      });
      const crabRun = startFight({
        save: { armory: ['flint-spark'], charms: ['flint-spark'] },
        level: testLevel({ foes: [{ enemy: 'Wet Crab', hp: 100 }] }),
        features: ['hearts', 'gear'],
      });
      expect(dummyRun.stats.fireSpreadChance).toBeGreaterThan(0);
      const crabRed = crabRun.foe.getStatModifiers().fireSpreadChanceReduction ?? 0;
      expect(crabRed).toBeGreaterThan(0);
      expect(crabRun.stats.fireSpreadChance).toBe(Math.max(1, Math.round(dummyRun.stats.fireSpreadChance * (1 - crabRed / 100))));
      const counters = activeEnemyCounters(crabRun);
      expect(counters).toContainEqual(
        expect.objectContaining({ stat: 'fireSpreadChance', label: 'Fire Spread' })
      );
      expect(activeEnemyCounters(dummyRun)).toEqual([]);
    });
  });
});
