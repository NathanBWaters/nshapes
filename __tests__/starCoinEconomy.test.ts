import { LEVELS, PRACTICE_LEVELS, getLevel } from '@/adventure/data/levels';
import { levelChallengesOf } from '@/adventure/data/levelChallenges';
import { clearRewardOf } from '@/adventure/data/rewards';
import { UPGRADES } from '@/adventure/data/upgrades';
import { TUNING_COSTS } from '@/adventure/data/weaponStats';
import { applyLevelResult, createNewSave } from '@/adventure/progress';

describe('Clear Reward + Optional Challenge Coin Payouts & Proportional Workshop Economy', () => {
  it('gates coins & Workshop until 1-3 clear and pays unified Clear Reward + one-time Optional Challenge coin bonuses', () => {
    const fresh = createNewSave();
    expect(fresh.coinsUnlocked).toBe(false);
    expect(fresh.workshopUnlocked).toBe(false);

    const lvl1 = getLevel('1-1');
    const clear1 = clearRewardOf(lvl1).coins;
    const ch1 = levelChallengesOf(lvl1)[0];
    expect(clear1).toBe(250);
    expect(ch1.coins).toBe(70);

    // Main Objective clear only (0 challenge stars) → unified Clear Reward (250¢)
    const r0 = applyLevelResult(fresh, lvl1, 0, 0, undefined, { cleared: true });
    expect(r0.starCoins).toBe(250);
    expect(r0.save.coins).toBe(250);
    expect(r0.save.coinsUnlocked).toBe(false);

    // Completing 1-1's 1★ Optional Challenge → +70¢ (320¢ cumulative)
    const r1 = applyLevelResult(r0.save, lvl1, 1, 0);
    expect(r1.starCoins).toBe(70);
    expect(r1.save.coins).toBe(320);

    // Replaying an already-mastered level pays 0 repeat clear/challenge coins!
    const replay = applyLevelResult(r1.save, lvl1, 1, 0);
    expect(replay.starCoins).toBe(0);
    expect(replay.save.coins).toBe(320);

    // Clearing 1-3 unlocks Coins AND Workshop together
    const after12 = applyLevelResult(r1.save, getLevel('1-2'), 0, 0, undefined, { cleared: true }).save;
    const after13 = applyLevelResult(after12, getLevel('1-3'), 0, 0, undefined, { cleared: true }).save;
    expect(after13.coinsUnlocked).toBe(true);
    expect(after13.workshopUnlocked).toBe(true);
    // Clear rewards across 1-1..1-3 fund early Tier-1 Workshop upgrades cleanly
    expect(after13.coins).toBeGreaterThanOrEqual(750);
  });

  it('pays positive Clear + Optional Challenge coins across all campaign levels and 0¢ on practice levels', () => {
    for (const lvl of LEVELS) {
      const clearCoins = clearRewardOf(lvl).coins;
      const challengeCoins = levelChallengesOf(lvl).reduce((s, c) => s + (c.coins ?? 0), 0);
      expect(clearCoins).toBeGreaterThanOrEqual(250);
      expect(challengeCoins).toBeGreaterThan(0);
    }
    for (const p of PRACTICE_LEVELS) {
      expect(clearRewardOf(p).coins).toBe(0);
      expect(levelChallengesOf(p)).toEqual([]);
    }
  });

  it('keeps early Workshop upgrades immediately affordable after 1-3 and scales tuning costs cleanly', () => {
    const heavy = UPGRADES.find(u => u.id === 'heavy_hitter')!;
    const tough = UPGRADES.find(u => u.id === 'tough_hide')!;
    const lucky = UPGRADES.find(u => u.id === 'lucky_purse')!;
    expect(heavy.costs[0]).toBe(400);
    expect(tough.costs[0]).toBe(300);
    expect(lucky.costs[0]).toBe(200);
    expect(heavy.description(1)).toMatch(/every match/i);
    expect(TUNING_COSTS[0]).toBe(240);
  });
});
