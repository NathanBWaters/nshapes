import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { BOUNTIES } from '@/adventure/data/bounties';
import { LEVEL_BRIEFS, MECHANIC_VISUAL_DEFAULTS } from '@/adventure/data/levelBriefs';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { MECHANICS } from '@/adventure/data/mechanics';
import { starRewards } from '@/adventure/data/rewards';
import { BASE_RULES, COIN_CARD_VALUES, rollCoinCardValue } from '@/adventure/data/rules';
import { buildBriefDemoSteps } from '@/adventure/components/BriefVisualCard';
import { validateCampaignHpCurve } from '@/adventure/balance/tuner';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import { createSaveBefore } from '@/adventure/progress';
import { createGoldenMole } from '@/utils/enemies/tier1/goldenMole';
import type { Card } from '@/types';

const makeBoard = (count = 12): Card[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `card-${i}`,
    shape: 'oval',
    color: 'red',
    number: 1,
    shading: 'solid',
    selected: false,
  }));

describe('Round 2 Workstream 2 — Gold Coin Cards (+15/+20/+25), 1-4 Brief, 1-5/1-6 Swap & 1-5F Rebalance', () => {
  it('defines COIN_CARD_VALUES = [15, 20, 25] and rolls all three denominations deterministically', () => {
    expect(COIN_CARD_VALUES).toEqual([15, 20, 25]);
    expect(BASE_RULES.coinCardValue).toBe(20);
    expect(rollCoinCardValue(() => 0.0)).toBe(15);
    expect(rollCoinCardValue(() => 0.34)).toBe(20);
    expect(rollCoinCardValue(() => 0.67)).toBe(25);
    expect(rollCoinCardValue(() => 0.9999)).toBe(25);
  });

  it('guarantees an opening Gold Coin card (+15/+20/+25) on 1-4 deterministically across seeds and pays its exact rolled value on match', () => {
    const save14 = createSaveBefore('1-4');
    const lvl14 = getLevel('1-4');
    const seenValues = new Set<number>();

    for (let seed = 1; seed <= 30; seed++) {
      const rA = createRun(lvl14, save14, { seed });
      const rB = createRun(lvl14, save14, { seed });
      const goldsA = rA.board
        .map((c, slot) => ({ slot, shape: c.shape, color: c.color, number: c.number, bonusMoney: c.bonusMoney }))
        .filter(c => (c.bonusMoney ?? 0) > 0);
      const goldsB = rB.board
        .map((c, slot) => ({ slot, shape: c.shape, color: c.color, number: c.number, bonusMoney: c.bonusMoney }))
        .filter(c => (c.bonusMoney ?? 0) > 0);

      // Deterministic for replays (same slot, traits, and rolled bonusMoney)
      expect(goldsA).toEqual(goldsB);
      expect(goldsA.length).toBeGreaterThanOrEqual(1);
      for (const g of goldsA) {
        expect(COIN_CARD_VALUES).toContain(g.bonusMoney);
        seenValues.add(g.bonusMoney!);
      }
    }
    expect([...seenValues].sort((a, b) => a - b)).toEqual([15, 20, 25]);

    // Matching a Gold Coin card pays its exact rolled bonusMoney (+ base 3 coins, scaled by level.coinMultiplier)
    const cleanSave = { ...save14, upgrades: {}, charms: [], armory: [] };
    const baseRun = createRun(lvl14, cleanSave, { seed: 7 });
    const sets = allSets(baseRun.board, baseRun.attributes);
    expect(sets.length).toBeGreaterThan(0);
    const targetSet = sets[0];
    const targetIds = new Set(targetSet.map(c => c.id));

    for (const rolledVal of COIN_CARD_VALUES) {
      const patchedBoard = baseRun.board.map(c => {
        if (!targetIds.has(c.id)) return { ...c, bonusMoney: undefined };
        return c.id === targetSet[0].id
          ? { ...c, bonusMoney: rolledVal }
          : { ...c, bonusMoney: undefined };
      });
      const patchedTargetSet = targetSet.map(c => patchedBoard.find(b => b.id === c.id)!);
      const testRun = { ...baseRun, board: patchedBoard, coins: 0, coinsEarnedThisFight: 0 };
      const after = runReducer(testRun, { type: 'MATCH', cards: patchedTargetSet, resolveWeapons: true });
      // Base 3 cards (1 coin each) + rolledVal, scaled by 1-4 coinMultiplier (1.1)
      const expected = Math.round((3 + rolledVal) * lvl14.coinMultiplier);
      expect(after.coins).toBe(expected);
    }
  });

  it('updates Bling-Digger (1-8) to deterministically stamp +15/+20/+25 Gold Coin cards with zero hardcoded +2/+3', () => {
    const mole = createGoldenMole();
    expect(mole.description).toContain('+15 to +25');
    expect(mole.description).not.toMatch(/\+[23]\b/);

    const board = makeBoard(12);
    const seen = new Set<number>();
    for (const r of [0.05, 0.5, 0.9]) {
      const fresh = createGoldenMole();
      const start = fresh.onRoundStart(board, () => r);
      const val = start.cardModifications[0]?.changes.bonusMoney;
      expect(COIN_CARD_VALUES).toContain(val);
      seen.add(val!);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([15, 20, 25]);
  });

  it('overhauls 1-4 Brief to "Hunt Gold Coin Cards!" (+15–25) and shows +15/+20/+25 on BriefVisualCard gold_card demo', () => {
    expect(LEVEL_BRIEFS['1-4']).toEqual({
      headline: 'Hunt Gold Coin Cards!',
      sentence: 'Match shimmering Gold cards for +15 to +25 bonus coins to power up at Workshop!',
      visual: 'gold_card',
      badgeText: '+15–25',
    });
    expect(LEVEL_BRIEFS['1-8'].badgeText).toBe('+15–25');
    expect(MECHANIC_VISUAL_DEFAULTS.golden_mole.badgeText).toBe('+15–25');
    expect(MECHANIC_VISUAL_DEFAULTS.coins.badgeText).toBe('+15–25');
    expect(MECHANICS.coins.tagline).not.toMatch(/\+3\b/);
    expect(MECHANICS.golden_mole.tagline).not.toMatch(/\+2\b/);

    const demo = buildBriefDemoSteps('gold_card', { badgeText: '+15–25' })!;
    expect(demo).toBeTruthy();
    const demoMoneyVals = demo.steps[0].cards
      .map(c => c.bonusMoney)
      .filter((v): v is number => typeof v === 'number' && v > 0)
      .sort((a, b) => a - b);
    expect(demoMoneyVals).toEqual([15, 20, 25]);
    expect(JSON.stringify(demo)).not.toMatch(/\+[23]\b/);
  });

  it('awards Rainbow Charm on 1-5 BEFORE 1-6 Rainbow Hunt and Field Stone on 1-6 while keeping all 69 weapons and 14 Rescue Keys reachable', () => {
    expect(getLevel('1-5').rewards.star2.weapons).toEqual(['rainbow-charm']);
    expect(getLevel('1-6').rewards.star2.weapons).toEqual(['field-stone']);
    expect(getLevel('1-6').rewards.star3.weapons).toEqual(['blast-powder']);
    expect(MAP_KEYS.find(k => k.id === 'key-2')?.afterLevel).toBe('1-6');
    expect(MAP_KEYS).toHaveLength(14);

    // Entering 1-6, player ALREADY owns rainbow-charm!
    const before16 = createSaveBefore('1-6');
    expect(before16.armory).toContain('rainbow-charm');

    // 100% of all 69 Armory weapons remain reachable across campaign rewards + bounties
    const reachable = new Set<string>();
    for (const lvl of LEVELS) {
      for (const r of starRewards(lvl)) {
        for (const w of r.weapons ?? []) reachable.add(w);
      }
    }
    for (const b of BOUNTIES) {
      for (const w of b.reward.weapons ?? []) reachable.add(w);
    }
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(69);
    for (const wid of ALL_ARMORY_WEAPON_IDS) {
      expect(reachable.has(wid)).toBe(true);
    }
  });

  it('rebalances 1-5F Fox Den (Pounce-Bloop) to 1,600 HP — below World 1 Boss 1-10 (2,700 HP) — with zero HP curve violations', () => {
    const foxDen = getLevel('1-5F');
    const w1Boss = getLevel('1-10');
    expect(foxDen.foes[0].hp).toBe(1600);
    expect(foxDen.foes[0].hp).toBeLessThan(w1Boss.foes[0].hp);
    expect(validateCampaignHpCurve(LEVELS).violations).toEqual([]);
  });
});
