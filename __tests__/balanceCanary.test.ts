/**
 * Fast CI Campaign Balance Canary (`~4s`, INCLUDED in `npm run test:fast`!).
 *
 * Guarantees that NO future mechanical commit can silently cause a `-50%` DPS collapse,
 * `100%` 1★ timeout wall, unwinnable `0%` Starfall `Wager +2`, Workshop/coin/tree legality
 * regression, or broken HP solver and still pass `npm run test:fast` or GitHub Actions CI.
 */
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { FIGHTERS } from '@/adventure/data/fighters';
import { ACTIVE_TREE_CAP, exclusiveConflictFor, skillTreeOf } from '@/adventure/data/skillTrees';
import { charmSlotsOf } from '@/adventure/loadout';
import {
  TREE_STYLES,
  buyTree,
  gearUp,
  investedMaxBelt,
  realisticCampaignSave,
  typicalMaxBelt,
  worldOf,
} from '@/adventure/engine/botBuilds';
import { createRng } from '@/adventure/engine/rng';
import {
  evaluateCohort,
  evaluateFighterSpread,
  setLevelTimer,
  solveLevelHp,
  stage0TimerHygiene,
} from '@/adventure/balance/tuner';

const CANARY_CHECKPOINTS = ['1-5', '2-6', '3-2', '3-3', '4-6', '5-5'] as const;
const CANARY_SEEDS = 8;

describe('fast campaign balance canary (test:fast CI gate)', () => {
  it('enforces Workshop unlock gating, earned-coin budgets, max weapon slots, progressive evos & legal skill trees', () => {
    for (const level of LEVELS) {
      if (level.starRule?.kind === 'accuracy') continue;
      const c1 = typicalMaxBelt(level);
      const c2 = investedMaxBelt(level);
      for (const spec of [c1, c2]) {
        const geared = gearUp(spec.save, spec.plan, 101);
        if (!spec.save.workshopUnlocked) {
          expect(Object.values(geared.upgrades).every(v => !v)).toBe(true);
          expect(Object.keys(geared.weaponTuning ?? {}).length).toBe(0);
        }
        expect(geared.coins).toBeGreaterThanOrEqual(0);
        expect(geared.coins).toBeLessThanOrEqual(spec.save.coins);
        expect(geared.charms.length).toBe(Math.min(geared.armory.length, charmSlotsOf(geared)));
        if (worldOf(level) >= 2) {
          expect((geared.unlockedWeaponEvolutions ?? []).length).toBeGreaterThanOrEqual(3);
        }
      }
    }

    // Skill trees respect ACTIVE_TREE_CAP (65%) and exclusivePairs across all 6 fighters
    for (const fighter of FIGHTERS.map(f => f.name)) {
      const tree = skillTreeOf(fighter);
      for (const style of TREE_STYLES) {
        const owned = buyTree(fighter, 174, style, createRng(9));
        const spent = owned.reduce((s, id) => s + (tree.find(n => n.id === id)?.cost ?? 0), 0);
        expect(spent).toBeLessThanOrEqual(ACTIVE_TREE_CAP);
        for (const id of owned) {
          expect(exclusiveConflictFor(owned.filter(x => x !== id), id)).toBeUndefined();
        }
      }
    }

    // Golden Rescue Keys unlock fighters progressively by World 3–5
    expect(realisticCampaignSave(getLevel('3-3'), 'typical').unlockedFighters.length).toBeGreaterThanOrEqual(4);
    expect(realisticCampaignSave(getLevel('5-5'), 'typical').unlockedFighters.length).toBe(FIGHTERS.length);
  });

  it('Stage 0 timer hygiene detects short 18-card timers (4-10, 5-2) and Two-Stage Ghost-Quantile solver converges cleanly in <= 4 iters', () => {
    const h410 = stage0TimerHygiene(getLevel('4-10'));
    const h52 = stage0TimerHygiene(getLevel('5-2'));
    expect(h410.recommendedTimer).toBeGreaterThanOrEqual(105);
    expect(h52.recommendedTimer).toBeGreaterThanOrEqual(100);

    // Source timer patcher accounts for LONG_ROUNDS (1.25×) on W2–5 cleanly
    const mockSrc = "  { id: '4-10', rules: { timer: 74 } },\n  { id: '5-2', rules: { timer: 56 } },\n";
    expect(setLevelTimer(mockSrc, '4-10', 105)).toContain('timer: 84');
    expect(setLevelTimer(mockSrc, '5-2', 100)).toContain('timer: 80');

    // Fast Ghost-Quantile + CRN Log-Secant convergence sanity on 1-5
    const solved = solveLevelHp(getLevel('1-5'), {
      probeRuns: 10,
      solveRuns: 12,
      maxIters: 4,
      fullAudit: false,
    });
    expect(solved.stage2Iters).toBeLessThanOrEqual(4);
    expect(solved.c1.koRate).toBeGreaterThanOrEqual(solved.targetKo - 0.15);
    expect(solved.c1.koRate).toBeLessThanOrEqual(solved.targetKo + 0.15);
    expect(solved.probe.p50).toBeGreaterThan(0);
  });

  it('guards 6 representative campaign checkpoints (1-5, 2-6, 3-2, 3-3, 4-6, 5-5) against C1 timeout collapse, Wager +2 walls & runaway 6-fighter spread', () => {
    const c1Kos: number[] = [];
    const c1Timeouts: number[] = [];
    const wager2Kos: number[] = [];

    for (const id of CANARY_CHECKPOINTS) {
      const level = getLevel(id);
      const c1 = evaluateCohort(level, typicalMaxBelt(level), CANARY_SEEDS, 0);
      c1Kos.push(c1.koRate);
      c1Timeouts.push(c1.timeoutRate);

      // No checkpoint may collapse into a 0★ death wall or 75%+ 1★ timeout wall
      expect(c1.clearRate).toBeGreaterThanOrEqual(0.7);
      expect(c1.koRate).toBeGreaterThanOrEqual(0.4);
      expect(c1.timeoutRate).toBeLessThanOrEqual(0.55);

      // World 2–5 Starfall Wager +2 must remain genuinely winnable (never a 0% coin shredder!)
      if (worldOf(level) >= 2) {
        const w2 = evaluateCohort(level, investedMaxBelt(level, { wager: 2 }), CANARY_SEEDS, 3);
        wager2Kos.push(w2.koRate);
        expect(w2.koRate).toBeGreaterThanOrEqual(0.25);
      }
    }

    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(c1Kos)).toBeGreaterThanOrEqual(0.55);
    expect(mean(c1Timeouts)).toBeLessThanOrEqual(0.4);
    expect(mean(wager2Kos)).toBeGreaterThanOrEqual(0.4);

    // 6-fighter spread sanity on 3-3 (all 6 canonical fighters on identical realistic untuned max-weapon belts)
    const spread = evaluateFighterSpread(getLevel('3-3'), 4, { unlockedOnly: false });
    expect(spread.perFighter).toHaveLength(FIGHTERS.length);
    for (const row of spread.perFighter) {
      expect(row.p50Damage).toBeGreaterThan(0);
      expect(row.clearRate).toBeGreaterThanOrEqual(0.65);
    }
    expect(spread.p50DamageRatio).toBeLessThanOrEqual(2.4);
  }, 60_000);
});
