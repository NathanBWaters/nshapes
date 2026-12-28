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
import { LAB_FIGHTER_PASSIVES } from '../src/lab/catalog';
import {
  simulateSummitPeakRun,
  simulateNathanAxolotl99740Probe,
  simulateNathanSeed66294Probe,
} from '../src/lab/balance/simBot';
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

    for (let i = 0; i < CANARY_HEROES.length; i++) {
      const hero = CANARY_HEROES[i];
      const sim = simulateSummitPeakRun(hero, 4100 + i * 37, {
        difficulty: 'standard',
        persona: i % 2 === 0 ? 'Dual2Bot' : 'Pure1Bot',
        calibrationProfileId: 'calibrated_human',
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

  it('prevents BlindSoupBot from cruising through Standard (< 30% clear rate)', () => {
    let clears = 0;
    const total = 8;
    for (let i = 0; i < total; i++) {
      const hero = LAB_FIGHTER_PASSIVES[(i * 2) % LAB_FIGHTER_PASSIVES.length].fighter;
      const sim = simulateSummitPeakRun(hero, 9300 + i * 41, {
        difficulty: 'standard',
        persona: 'BlindSoupBot',
        calibrationProfileId: 'calibrated_human',
      });
      if (sim.clearedMainClimb) clears += 1;
    }
    expect(clears / total).toBeLessThan(0.3);
  });

  it('guards both real PostHog Nathan probes (seed=99740 anti-blowout & seed=66294 Big Brain scaling)', () => {
    // 1. Nathan seed=99740 Standard Axolotl: must NOT delete F6 Boss in <= 2 Sets or explode past 90k peak!
    const axo = simulateNathanAxolotl99740Probe();
    const axoF6 = axo.floors.find(fl => fl.floor === 6);
    expect(axo.clearedMainClimb).toBe(true);
    expect(axoF6?.matches ?? 0).toBeGreaterThanOrEqual(4);
    expect(axo.biggestChainDamage).toBeLessThan(90_000);

    // 2. Nathan seed=66294 Big Brain Penguin: focused scaling clears F6 cleanly under 10m!
    const peng = simulateNathanSeed66294Probe();
    expect(peng.clearedMainClimb).toBe(true);
    expect(peng.totalDurationMs).toBeLessThanOrEqual(600_000);
    expect(peng.biggestChainDamage).toBeGreaterThanOrEqual(5_000);
  });
});
