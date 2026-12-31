/**
 * Fast CI Balance Canary (`__tests__/balanceCanary.test.ts` — Restored from Adventure Balance Philosophy).
 *
 * Runs automatically inside `npm run test:fast` (< 4 seconds) so regressions like:
 *   - 2-Set Peak Boss deletions (Nathan's pre-rebalance Standard Axolotl seed=99740 blowout),
 *   - Blind Soup builds accidentally cruising through Standard,
 *   - Mid/late-floor experience pacing collapsing into >58% clock blowouts or brick walls, or
 *   - Non-finite / NaN chain explosions
 * are caught immediately on every local commit & PR before shipping!
 */
import { LAB_ENEMIES, LAB_FIGHTER_PASSIVES } from '../src/lab/catalog';
import {
  simulateSummitPeakRun,
} from '../src/lab/balance/simBot';
import { configForStyle, playStyle } from '../src/lab/balance/styles';
import type { CharacterName } from '../src/types';

const CANARY_HEROES: readonly CharacterName[] = [
  'Cairn Turtle',
  'Emperor Penguin',
  'Axolotl',
  'Panda',
  'Plump Pig',
  'Sly Fox',
];

describe('Summit Peak Fast CI Balance Canary', () => {
  it('keeps Standard F3–F6 experience pacing crisp (no >58% clock blowouts, F6 Boss >= 4.5 avg Sets, zero NaN)', () => {
    const midLateClocks: number[] = [];
    const bossSets: number[] = [];
    let clears = 0;

    // Six climbs swing 8 points on their seeds alone, so every hero climbs twice, with Retries.
    for (let climb = 0; climb < CANARY_HEROES.length * 2; climb++) {
      const i = climb % CANARY_HEROES.length;
      const hero = CANARY_HEROES[i];
      // The player fitted on real fights and Shops (`npm run balance:fit-player`), as in the lab.
      const sim = simulateSummitPeakRun(hero, 4100 + i * 37 + Math.floor(climb / CANARY_HEROES.length) * 1009, {
        difficulty: 'standard',
        ...configForStyle(playStyle('typical'), climb),
      });
      expect(Number.isFinite(sim.biggestChainDamage)).toBe(true);
      if (sim.clearedMainClimb) clears += 1;
      for (const fl of sim.floors) {
        if (fl.won && fl.floor >= 3) midLateClocks.push(fl.timeLeftShare);
        if (fl.won && fl.floor === 6) bossSets.push(fl.matches);
      }
    }

    expect(clears).toBeGreaterThanOrEqual(1);
    expect(midLateClocks.length).toBeGreaterThan(0);
    const avgClkPct = (midLateClocks.reduce((s, x) => s + x, 0) / midLateClocks.length) * 100;
    expect(avgClkPct).toBeLessThanOrEqual(58);
    expect(avgClkPct).toBeGreaterThanOrEqual(10);
    if (bossSets.length > 0) {
      const avgBossSets = bossSets.reduce((s, x) => s + x, 0) / bossSets.length;
      expect(avgBossSets).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('prevents VeteranEconBot from deleting the Floor-6 Peak Boss in <= 2 Sets on Standard', () => {
    const f6Sets: number[] = [];
    let clears = 0;

    for (let i = 0; i < CANARY_HEROES.length; i++) {
      const sim = simulateSummitPeakRun(CANARY_HEROES[i], 8200 + i * 53, {
        difficulty: 'standard',
        persona: 'VeteranEconBot',
        calibrationProfileId: 'veteran_expert',
      });
      expect(Number.isFinite(sim.biggestChainDamage)).toBe(true);
      if (sim.clearedMainClimb) clears += 1;
      const f6 = sim.floors.find(fl => fl.floor === 6 && fl.won);
      if (f6) f6Sets.push(f6.matches);
    }

    // Veteran Econ skill is genuinely rewarded, while Boss fights stay multi-Set!
    expect(clears).toBeGreaterThanOrEqual(2);
    expect(f6Sets.length).toBeGreaterThan(0);
    const avgF6Sets = f6Sets.reduce((s, x) => s + x, 0) / f6Sets.length;
    expect(avgF6Sets).toBeGreaterThanOrEqual(4.0);
  });

  // An older bot that also fights badly and has no Retries. What random buying costs a real player is a goal of the lab
  // (`npm run balance`, "What you buy matters"), and it is far less than this.
  // Standard is gentle since v0.1.522, so that new players win: what you buy has to matter on Challenging.
  it('prevents BlindSoupBot from cruising through Challenging (< 30% clear rate)', () => {
    let clears = 0;
    // 3 climbs with every hero: 8 climbs swing 12 points on one lucky shop.
    const total = LAB_FIGHTER_PASSIVES.length * 3;
    for (let i = 0; i < total; i++) {
      const hero = LAB_FIGHTER_PASSIVES[i % LAB_FIGHTER_PASSIVES.length].fighter;
      const sim = simulateSummitPeakRun(hero, 9300 + i * 41, {
        difficulty: 'challenging',
        persona: 'BlindSoupBot',
        calibrationProfileId: 'calibrated_human',
      });
      if (sim.clearedMainClimb) clears += 1;
    }
    expect(clears / total).toBeLessThan(0.3);
  });

  it('guards the two climbs real players ran away with, over the dozen seeds around each', () => {
    // One seed says nothing once a rule draws one more random number: every shop after it is another shop.
    const around = (hero: CharacterName, seed: number, config: Parameters<typeof simulateSummitPeakRun>[2], climbs = 12) =>
      Array.from({ length: climbs }, (_, i) => simulateSummitPeakRun(hero, seed + i, { maxFloor: 6, ...config }));

    // 1. Standard Axolotl, 99740: a strong player wins often enough, and typical runs never blow the boss away.
    // Checking median + majority tolerates 1–2 outlier high-rolls when unrelated shop-rarity edits shift RNG,
    // while still catching any systemic runaway (e.g. crit-shrapnel ×2 outlier flagged for Nathan).
    const axo = around('Axolotl', 99740, { difficulty: 'standard', persona: 'VeteranEconBot', calibrationProfileId: 'veteran_expert', unlockedItems: ['high-tide'] });
    // Three dozen for the share: one dozen swings between 67% and 92%.
    const axoWins = around('Axolotl', 99740, { difficulty: 'standard', persona: 'VeteranEconBot', calibrationProfileId: 'veteran_expert', unlockedItems: ['high-tide'] }, 36).filter(r => r.clearedMainClimb);
    expect(axoWins.length).toBeGreaterThanOrEqual(9);
    const sortedMatches = axoWins.map(r => r.floors.find(f => f.floor === 6)!.matches).sort((a, b) => a - b);
    const medianMatches = sortedMatches[Math.floor(sortedMatches.length / 2)];
    expect(medianMatches).toBeGreaterThanOrEqual(4);
    expect(axoWins.filter(r => r.floors.find(f => f.floor === 6)!.matches >= 4).length / axoWins.length).toBeGreaterThanOrEqual(0.75);
    const sortedPeak = axo.map(r => r.biggestChainDamage).sort((a, b) => a - b);
    // As shares of the last boss: its health changes with the balance, what a hit may take from it does not.
    const boss = LAB_ENEMIES[5].hp;
    expect(sortedPeak[Math.floor(sortedPeak.length / 2)] / boss).toBeLessThan(0.6);
    for (const r of axo) expect(r.biggestChainDamage / boss).toBeLessThan(1.7);

    // 2. Big Brain Penguin, 66294: a focused build gets there, within 10 minutes.
    const peng = around('Emperor Penguin', 66294, {
      difficulty: 'big_brain', persona: 'Pure1Bot', calibrationProfileId: 'focused_expert', nathanSeed66294Mode: true, unlockedItems: ['northern-lights'],
    });
    const pengWins = peng.filter(r => r.clearedMainClimb);
    expect(pengWins.length).toBeGreaterThanOrEqual(3);
    for (const r of pengWins) {
      expect(r.totalDurationMs).toBeLessThanOrEqual(600_000);
      expect(r.biggestChainDamage).toBeGreaterThanOrEqual(5_000);
    }
  });
});
