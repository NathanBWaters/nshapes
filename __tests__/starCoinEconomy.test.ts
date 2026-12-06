import { LEVELS, PRACTICE_LEVELS, getLevel } from '@/adventure/data/levels';
import { UPGRADES } from '@/adventure/data/upgrades';
import { TUNING_COSTS } from '@/adventure/data/weaponStats';
import { applyLevelResult, createNewSave } from '@/adventure/progress';

describe('Steep Star-Scaled Coin Payouts & Proportional Workshop Economy', () => {
  it('gates coins & Workshop until 1-3 clear and pays 1★=100, 2★=250, 3★=600 cumulative on World 1 base levels', () => {
    const fresh = createNewSave();
    expect(fresh.coinsUnlocked).toBe(false);
    expect(fresh.workshopUnlocked).toBe(false);

    const lvl1 = getLevel('1-1');
    expect(lvl1.rewards.star1.coins).toBe(100);
    expect(lvl1.rewards.star2.coins).toBe(150);
    expect(lvl1.rewards.star3.coins).toBe(350);

    // 1★ first clear → 100¢
    const r1 = applyLevelResult(fresh, lvl1, 1, 0);
    expect(r1.starCoins).toBe(100);
    expect(r1.save.coins).toBe(100);
    expect(r1.save.coinsUnlocked).toBe(false);

    // Improving to 2★ → +150¢ (250¢ cumulative)
    const r2 = applyLevelResult(r1.save, lvl1, 2, 0);
    expect(r2.starCoins).toBe(150);
    expect(r2.save.coins).toBe(250);

    // Improving to 3★ → +350¢ (600¢ cumulative)
    const r3 = applyLevelResult(r2.save, lvl1, 3, 0);
    expect(r3.starCoins).toBe(350);
    expect(r3.save.coins).toBe(600);

    // Replaying an already 3★ level pays 0 repeat star coins (first-time-per-star only!)
    const replay = applyLevelResult(r3.save, lvl1, 3, 0);
    expect(replay.starCoins).toBe(0);
    expect(replay.save.coins).toBe(600);

    // Clearing 1-3 unlocks Coins AND Workshop together
    const after12 = applyLevelResult(r1.save, getLevel('1-2'), 1, 0).save;
    const after13 = applyLevelResult(after12, getLevel('1-3'), 1, 0).save;
    expect(after13.coinsUnlocked).toBe(true);
    expect(after13.workshopUnlocked).toBe(true);
    // Even with minimal 1★ clears across 1-1..1-3 (300¢), at least 2 Tier-1 Workshop upgrades are affordable!
    expect(after13.coins).toBeGreaterThanOrEqual(300);
  });

  it('enforces strictly ascending star payouts across all campaign levels and 0¢ on practice levels', () => {
    for (const lvl of LEVELS) {
      const { star1, star2, star3 } = lvl.rewards;
      expect(star1.coins).toBeGreaterThanOrEqual(100);
      expect(star2.coins).toBeGreaterThan(star1.coins);
      expect(star3.coins).toBeGreaterThan(star2.coins);
      expect(star1.coins + star2.coins + star3.coins).toBeGreaterThanOrEqual(600);
    }
    for (const p of PRACTICE_LEVELS) {
      expect(p.rewards.star1.coins).toBe(0);
      expect(p.rewards.star2.coins).toBe(0);
      expect(p.rewards.star3.coins).toBe(0);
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
