import {
  computeClearScore,
  countSet1Evos,
  DEFAULT_CALIBRATED_HUMAN_BOT,
  GAUNTLET_TIER_FIGHTERS,
  GAUNTLET_TIER_IDS,
  renderGauntletMarkdown,
  runGauntlet,
} from '@/adventure/balance/gauntlet';
import { PARTNER_WEAPONS } from '@/adventure/balance/targets';
import { FIGHTERS } from '@/adventure/data/fighters';
import { getLevel } from '@/adventure/data/levels';
import type { RunState } from '@/adventure/types';

describe('gauntlet (6-Tier Multi-Difficulty Enemy Gauntlet)', () => {
  it('computes the smooth Encounter Clear Score, blowoutRate, and set1Evos metrics accurately', () => {
    const timedLevel = getLevel('2-5');
    const levelTimer = timedLevel.rules.timer!;
    const mockBlowoutWin = {
      status: 'won',
      endReason: 'defeated',
      totalDamage: 5000, // > 1.5x of 2000 -> capped at 1.5
      foeHp: 0,
      foeMaxHp: 2000,
      timeLeft: levelTimer * 0.5, // 0.50 share
      movesLeft: null,
      hearts: 3,
      maxHearts: 3, // 1.00 share
      matches: 3,
      log: [
        { kind: 'wave', t: 0, lines: [] },
        {
          kind: 'set',
          t: 3200,
          lines: [
            { type: 'hit', amount: 180 },
            { type: 'evolution_start', text: 'Cluster Charge' },
          ],
        },
        // Immediate synchronous burn cascade on same timestamp as Set 1 counts toward Set 1 evos
        {
          kind: 'burn',
          t: 3200,
          lines: [{ type: 'evolution_start', text: 'Wildfire' }],
        },
        // Set 2 ignitions must NOT count toward set1Evos
        {
          kind: 'set',
          t: 6400,
          lines: [{ type: 'evolution_start', text: 'Later Evo' }],
        },
      ],
    } as unknown as RunState;

    const winMetrics = computeClearScore(mockBlowoutWin, timedLevel);
    // 0.50 * 1.5 + 0.30 * 1 + 0.20 * ((0.5 + 1.0) / 2) = 0.75 + 0.30 + 0.15 = 1.20
    expect(winMetrics.damageRatio).toBeCloseTo(1.5, 4);
    expect(winMetrics.winRate).toBe(1);
    expect(winMetrics.survivalRate).toBe(1);
    expect(winMetrics.clearScore).toBeCloseTo(1.2, 4);
    expect(winMetrics.avgSets).toBe(3);
    expect(winMetrics.blowoutRate).toBe(1);
    expect(winMetrics.set1Evos).toBe(2);
    expect(countSet1Evos(mockBlowoutWin)).toBe(2);

    // 4-Set KO win is NOT a <=3-Set blowout
    const normalWin = { ...mockBlowoutWin, matches: 4 } as unknown as RunState;
    expect(computeClearScore(normalWin, timedLevel).blowoutRate).toBe(0);
    expect(computeClearScore(normalWin, timedLevel).avgSets).toBe(4);

    // Timeout survival (foe still alive) is NOT a blowout even with <= 3 matches
    const survivedWin = { ...mockBlowoutWin, foeHp: 250, endReason: 'survived', matches: 2 } as unknown as RunState;
    expect(computeClearScore(survivedWin, timedLevel).winRate).toBe(0);
    expect(computeClearScore(survivedWin, timedLevel).blowoutRate).toBe(0);

    const mockCloseLoss = {
      status: 'lost',
      endReason: 'hearts',
      totalDamage: 1800,
      foeHp: 200,
      foeMaxHp: 2000,
      timeLeft: levelTimer * 0.2, // 0.20 share
      movesLeft: null,
      hearts: 0,
      maxHearts: 3,
      matches: 2,
      log: [],
    } as unknown as RunState;

    const lossMetrics = computeClearScore(mockCloseLoss, timedLevel);
    // 0.50 * 0.90 + 0.30 * 0 + 0.20 * ((0.20 + 0) / 2) = 0.45 + 0.02 = 0.47
    expect(lossMetrics.winRate).toBe(0);
    expect(lossMetrics.survivalRate).toBe(0);
    expect(lossMetrics.clearScore).toBeCloseTo(0.47, 4);
    expect(lossMetrics.avgSets).toBe(2);
    expect(lossMetrics.blowoutRate).toBe(0);
    expect(lossMetrics.set1Evos).toBe(0);
  });

  it('assigns all 6 distinct canonical fighters and diversified base belts across T1..T6 while surfacing blowout & Set-1 evo telemetry', () => {
    const report = runGauntlet({
      humanBot: DEFAULT_CALIBRATED_HUMAN_BOT,
      weaponIds: ['blast-powder', 'mending-charm', 'catalyst-prism', 'understudy', 'encore-mask'],
      fighterNames: ['Orange Tabby', 'Sly Fox'],
      evolutionIds: ['blast-powder:cluster-charge', 'encore-mask:second-act'],
      weaponSeedsOverride: { T1: 1, T2: 1, T3: 1, T4: 1, T5: 1, T6: 1 },
      fighterSeedsOverride: { T1: 1, T2: 1, T3: 1, T4: 1, T5: 1, T6: 1 },
      evoSeedsOverride: { T3: 1, T4: 1, T5: 1 },
    });

    // All 6 canonical tiers present with real non-dummy alien enemies & Finale Overlords
    expect(report.tiers.map(t => t.id)).toEqual([...GAUNTLET_TIER_IDS]);
    expect(report.tiers[0].encounters[0].enemy).toBe('Commander Clank-Dome');
    expect(report.tiers[1].encounters.map(e => e.enemy)).toEqual(['Snare-Spinner', 'Hoard-Bot']);
    expect(['All the Brains', 'Nebula Tri-Hydra', 'Chrono-Architect Zero']).toContain(report.tiers[2].encounters[0].enemy);
    expect(report.tiers[3].encounters.map(e => e.enemy)).toEqual(['Viper-Clock', 'Fang-Dominion']);
    expect(report.tiers[4].mode).toBe('spire');
    expect(report.tiers[4].encounters.some(e => (e.ascension ?? 0) >= 15)).toBe(true);
    expect(report.tiers[5].encounters[0].enemy).toBe('All the Brains');

    // Per-tier fighter diversity: all 6 canonical fighters assigned 1-to-1 across T1..T6
    const tierFighters = report.tiers.map(t => t.benchmarkFighter);
    expect(tierFighters).toEqual([
      'Orange Tabby',
      'Corgi',
      'Emperor Penguin',
      'Sly Fox',
      'Panda',
      'Axolotl',
    ]);
    expect(new Set(tierFighters).size).toBe(GAUNTLET_TIER_IDS.length);
    for (const f of tierFighters) {
      expect(FIGHTERS.some(def => def.name === f)).toBe(true);
    }
    for (const tid of GAUNTLET_TIER_IDS) {
      expect(report.tiers.find(t => t.id === tid)!.benchmarkFighter).toBe(GAUNTLET_TIER_FIGHTERS[tid]);
    }

    // Diversified baseBelts across tiers (distinct belts with Prism/Board/Tempo/Insight partners, zero partner weapons)
    const beltSigs = report.tiers.map(t => [...t.baseBelt].sort().join(','));
    expect(new Set(beltSigs).size).toBe(6);
    const allBaseBeltWeapons = new Set(report.tiers.flatMap(t => t.baseBelt));
    expect(allBaseBeltWeapons.has('rainbow-charm')).toBe(true);
    expect(allBaseBeltWeapons.has('field-stone')).toBe(true);
    expect(allBaseBeltWeapons.has('time-drop')).toBe(true);
    for (const p of PARTNER_WEAPONS) {
      expect(allBaseBeltWeapons.has(p)).toBe(false);
    }

    // Weapons: 1.00x-anchored, partner weapons evaluated safely, blowout/set1Evos telemetry surfaced
    expect(report.weapons).toHaveLength(5);
    expect(Math.min(...report.weapons.map(w => w.humanMult))).toBeCloseTo(1.0, 4);
    expect(Math.min(...report.weapons.map(w => w.avgMult))).toBeCloseTo(1.0, 4);
    const understudy = report.weapons.find(w => w.id === 'understudy')!;
    expect(understudy.partner).toBe(true);
    expect(understudy.avgBotLift).toBeGreaterThan(0.5);
    expect(Object.keys(understudy.byTier)).toEqual([...GAUNTLET_TIER_IDS]);
    for (const w of report.weapons) {
      expect(w.avgSets).toBeGreaterThan(0);
      expect(w.humanSets).toBeGreaterThan(0);
      expect(w.avgBlowoutRate).toBeGreaterThanOrEqual(0);
      expect(w.avgBlowoutRate).toBeLessThanOrEqual(1);
      expect(w.humanBlowoutRate).toBeGreaterThanOrEqual(0);
      expect(w.humanBlowoutRate).toBeLessThanOrEqual(1);
      expect(w.avgSet1Evos).toBeGreaterThanOrEqual(0);
      expect(w.humanSet1Evos).toBeGreaterThanOrEqual(0);
    }

    // Fighters: 1.00x-anchored with scaled skill trees through 160★ endgame + blowout/set1Evos telemetry
    expect(report.fighters).toHaveLength(2);
    expect(Math.min(...report.fighters.map(f => f.humanMult))).toBeCloseTo(1.0, 4);
    expect(report.tiers[5].fighterStars).toBe(160);
    for (const f of report.fighters) {
      expect(f.avgSets).toBeGreaterThan(0);
      expect(f.humanSets).toBeGreaterThan(0);
      expect(f.avgBlowoutRate).toBeGreaterThanOrEqual(0);
      expect(f.avgBlowoutRate).toBeLessThanOrEqual(1);
      expect(f.humanBlowoutRate).toBeGreaterThanOrEqual(0);
      expect(f.humanBlowoutRate).toBeLessThanOrEqual(1);
      expect(f.avgSet1Evos).toBeGreaterThanOrEqual(0);
      expect(f.humanSet1Evos).toBeGreaterThanOrEqual(0);
    }

    // Evolutions: per-weapon timed evolutions evaluated cleanly + blowout/set1Evos telemetry
    expect(report.evolutions).toHaveLength(2);
    const cluster = report.evolutions.find(e => e.id === 'blast-powder:cluster-charge')!;
    const secondAct = report.evolutions.find(e => e.id === 'encore-mask:second-act')!;
    expect(cluster.weaponId).toBe('blast-powder');
    expect(cluster.variantIndex).toBe(0);
    expect(secondAct.weaponId).toBe('encore-mask');
    expect(secondAct.variantIndex).toBe(0);
    expect(Math.min(...report.evolutions.map(e => e.humanMult))).toBeCloseTo(1.0, 4);
    expect(Math.min(...report.evolutions.map(e => e.avgMult))).toBeCloseTo(1.0, 4);
    expect(secondAct.humanBotLift).toBeGreaterThan(0.5);
    expect(cluster.avgTriggersPerFight).toBeGreaterThanOrEqual(0);
    for (const e of report.evolutions) {
      expect(e.avgSets).toBeGreaterThan(0);
      expect(e.humanSets).toBeGreaterThan(0);
      expect(e.avgBlowoutRate).toBeGreaterThanOrEqual(0);
      expect(e.avgBlowoutRate).toBeLessThanOrEqual(1);
      expect(e.humanBlowoutRate).toBeGreaterThanOrEqual(0);
      expect(e.humanBlowoutRate).toBeLessThanOrEqual(1);
      expect(e.avgSet1Evos).toBeGreaterThanOrEqual(0);
      expect(e.humanSet1Evos).toBeGreaterThanOrEqual(0);
    }

    // Markdown renders cleanly with benchmark fighters, base belts, and new telemetry columns
    const md = renderGauntletMarkdown(report, { top: 5, bottom: 2 });
    expect(md).toContain('# TrioEvo 6-Tier Multi-Difficulty Enemy Gauntlet Report');
    expect(md).toContain('Commander Clank-Dome');
    expect(md).toContain('All the Brains');
    expect(md).toContain('Emperor Penguin');
    expect(md).toContain('Blowout%');
    expect(md).toContain('Set1 Evos');
  }, 60_000);
});
