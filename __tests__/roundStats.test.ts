/**
 * Tests for per-round statistics helpers (`src/game/roundStats.ts`).
 */
import {
  addWeaponImpact,
  createInitialRoundStats,
  getSortedWeaponImpacts,
} from '@/game/roundStats';

describe('roundStats', () => {
  it('initializes default counters, sets, and resource counts', () => {
    const stats = createInitialRoundStats(100, 3, 2);

    expect(stats.totalMatches).toBe(0);
    expect(stats.currentStreak).toBe(0);
    expect(stats.maxStreak).toBe(0);
    expect(stats.invalidMatches).toBe(0);
    expect(stats.currentScore).toBe(0);
    expect(stats.targetScore).toBe(100);
    expect(stats.timeRemaining).toBe(60);
    expect(stats.cardsRemaining).toBe(12);
    expect(stats.hintsRemaining).toBe(3);
    expect(stats.gracesRemaining).toBe(2);
    expect(stats.matchTimes).toEqual([]);
    expect(stats.shapesMatched).toBeInstanceOf(Set);
    expect(stats.colorsMatched).toBeInstanceOf(Set);
    expect(stats.weaponEffectsTriggered).toBeInstanceOf(Set);
    expect(stats.weaponImpacts).toBeInstanceOf(Map);
  });

  it('accumulates weapon impacts and sorts entries by impact value descending', () => {
    const stats = createInitialRoundStats();

    addWeaponImpact(stats, 'spark', 'Spark', 'flame', { pointsEarned: 5 });
    addWeaponImpact(stats, 'heartstone', 'Heartstone', 'heart', { heartsEarned: 1 });
    addWeaponImpact(stats, 'spark', 'Spark', 'flame', { cardsDestroyed: 2, moneyEarned: 2 });

    const sorted = getSortedWeaponImpacts(stats);
    expect(sorted).toHaveLength(2);
    // spark: 5 + 2*2 + 2 = 11 > heartstone: 1*10 = 10
    expect(sorted[0]).toMatchObject({
      weaponId: 'spark',
      pointsEarned: 5,
      cardsDestroyed: 2,
      moneyEarned: 2,
    });
    expect(sorted[1]).toMatchObject({
      weaponId: 'heartstone',
      heartsEarned: 1,
    });
  });

  it('returns empty impact list when weaponImpacts is absent', () => {
    const stats = createInitialRoundStats();
    delete (stats as { weaponImpacts?: unknown }).weaponImpacts;
    expect(getSortedWeaponImpacts(stats)).toEqual([]);
  });
});
