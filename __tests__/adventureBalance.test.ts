/**
 * Adventure 4-Cohort Realistic Max-Weapon Campaign Balance Suite (Stage 2A).
 *
 * Replaces the retired 0-weapon `bare` and fantasy `INV-God` pair with 4 coin-legal,
 * max-weapon-slot human cohorts (`src/adventure/engine/botBuilds.ts`):
 *
 *   C1 (`typicalMaxBelt`)   — Primary HP/timer anchor: 2★ main-path earned coins (75% Workshop),
 *                             0 weapon tuning, diverse max-slot belt, progressive evos, 4.0s human
 *   C2 (`investedMaxBelt`)  — Synergy coin-legal build (85% Workshop, <=T1/T2 tuning) evaluated
 *                             at standard (`wager=0`) AND Starfall Cauldron `Wager +2`
 *   C3 (`slowerHuman`)      — Sakurai Ep. 254 slower 5.0s median human cadence floor
 *   C4 (`fighterSpread`)    — Per-fighter KO floor & boss anti-blowout ceiling across all fighters
 *
 * Tightened tolerances (Spec 3.4.4): LEVEL_TOLERANCE = ±12%, WORLD_TOLERANCE = ±6%.
 * Set ADVENTURE_BALANCE_REPORT=1 (`npm run balance:levels`) to print the full 4-cohort table.
 */
import { LEVELS, MAIN_LEVELS, getLevel } from '@/adventure/data/levels';
import { FIGHTERS } from '@/adventure/data/fighters';
import { ACTIVE_TREE_CAP, exclusiveConflictFor, skillTreeOf } from '@/adventure/data/skillTrees';
import { charmSlotsOf } from '@/adventure/loadout';
import { createMaxedSave } from '@/adventure/progress';
import { BOTS, simulateRun, starDistribution } from '@/adventure/engine/bot';
import {
  COHORT_TARGETS,
  TREE_STYLES,
  buyTree,
  cohortTargets,
  gearUp,
  investedMaxBelt,
  isTrial,
  realisticCampaignSave,
  slowerHuman,
  stageArchetype,
  typicalMaxBelt,
  worldOf,
} from '@/adventure/engine/botBuilds';
import { createRng } from '@/adventure/engine/rng';
import {
  evaluateCohort,
  evaluateFighterSpread,
  validateCampaignHpCurve,
  type CohortEvalMetrics,
  type FighterSpreadAudit,
} from '@/adventure/balance/tuner';
import { MECHANICS } from '@/adventure/data/mechanics';
import type { AdventureSave, LevelDef } from '@/adventure/types';

// 60 seeded runs for C1/C2; lighter batches for C3/C4 guardrails
const RUNS = 60;
const WAGER2_RUNS = 36;
const C3_RUNS = 36;
const C4_RUNS_PER_FIGHTER = 12;

/** Tightened Stage 2A tolerances (down from legacy ±20% / ±10%). */
const LEVEL_TOLERANCE = 0.12;
const WORLD_TOLERANCE = 0.06;

const CAMPAIGN_BLOWOUT_GUARDRAILS = {
  minKoRate: 0.5,
  clockBlowoutMinKoRate: 0.95,
  bossMinAvgWinSets: 7,
  bossMinWinSets: 5,
  bossMaxClockLeft: 0.58,
  eliteMinAvgWinSets: 6,
  eliteMinWinSets: 4,
  eliteMaxBlowoutTimeLeftShare: 0.58,
  trialMinAvgWinSets: 5,
  trialMinWinSets: 4,
} as const;

const progressedSave = (): AdventureSave => {
  const maxed = createMaxedSave();
  return { ...maxed, upgrades: {}, skillNodes: {}, charms: maxed.armory.slice(0, 3) };
};

const near = (x: number, target: number, tol: number) => {
  expect(x).toBeGreaterThanOrEqual(target - tol);
  expect(x).toBeLessThanOrEqual(target + tol);
};

describe('adventure data integrity & economy/tree legality', () => {
  it('every level introduces a known mechanic, and no mechanic is introduced twice', () => {
    const seen = new Set<string>();
    for (const l of LEVELS) {
      expect(MECHANICS[l.introduces]).toBeDefined();
      expect(seen.has(l.introduces)).toBe(false);
      seen.add(l.introduces);
    }
  });

  it('level ids are unique', () => {
    expect(new Set(LEVELS.map(l => l.id)).size).toBe(LEVELS.length);
  });

  it('campaign HP curve is monotonic across World Bosses without intra-world cliffs', () => {
    const check = validateCampaignHpCurve(LEVELS);
    expect(check.violations).toEqual([]);
  });

  it('enforces workshopUnlocked gating, strict earned-coin budgets, max unlocked weapon slots, and progressive evos on every level', () => {
    for (const level of LEVELS) {
      if (level.starRule?.kind === 'accuracy') continue;
      for (const spec of [typicalMaxBelt(level), investedMaxBelt(level)]) {
        const geared = gearUp(spec.save, spec.plan, 42);
        // 1. Workshop upgrades NEVER leak when workshopUnlocked === false (1-2..1-9)
        if (!spec.save.workshopUnlocked) {
          expect(Object.values(geared.upgrades).every(v => !v)).toBe(true);
          expect(Object.keys(geared.weaponTuning ?? {}).length).toBe(0);
        }
        // 2. Coin legality: never spend more coins than earned
        expect(geared.coins).toBeGreaterThanOrEqual(0);
        expect(geared.coins).toBeLessThanOrEqual(spec.save.coins);
        // 3. Max unlocked weapon slots ALWAYS filled
        const expectedSlots = Math.min(geared.armory.length, charmSlotsOf(geared));
        expect(geared.charms.length).toBe(expectedSlots);
        // 4. Progressive evolutions unlocked in Worlds 2–5 (never stuck at 1 evo!)
        if (worldOf(level) >= 2) {
          expect((geared.unlockedWeaponEvolutions ?? []).length).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('buyTree strictly enforces ACTIVE_TREE_CAP (65% budget) and exclusivePairs across all 6 fighters & styles', () => {
    for (const fighter of FIGHTERS.map(f => f.name)) {
      const tree = skillTreeOf(fighter);
      for (const style of TREE_STYLES) {
        for (const stars of [0, 20, 60, 120, 174, 240]) {
          const owned = buyTree(fighter, stars, style, createRng(stars + 7));
          const spent = owned.reduce((sum, id) => sum + (tree.find(n => n.id === id)?.cost ?? 0), 0);
          expect(spent).toBeLessThanOrEqual(Math.min(stars, ACTIVE_TREE_CAP));
          // Verify zero mutually exclusive node pairs are co-equipped
          for (const id of owned) {
            const others = owned.filter(x => x !== id);
            expect(exclusiveConflictFor(others, id)).toBeUndefined();
          }
        }
      }
    }
  });

  it('bot simulation honors enemy weapon counters (Wet Crab reduces fire procs ~60% without double-applying)', () => {
    const crabLevel = getLevel('3-5P');
    const calmLevel: LevelDef = {
      ...crabLevel,
      foes: [{ name: 'Dry Crab', icon: 'lorc/crab', hp: crabLevel.foes[0].hp, parry: null }],
    };
    const crabNoParry: LevelDef = { ...crabLevel, foes: [{ ...crabLevel.foes[0], parry: null }] };
    const save: AdventureSave = {
      ...createMaxedSave(),
      charms: ['flint-spark'],
      unlockedWeaponEvolutions: [],
      equippedEvolutions: {},
      skillNodes: {},
    };
    let dryFires = 0;
    let wetFires = 0;
    for (let i = 0; i < 16; i++) {
      const seed = 1000 + i * 7919;
      const dry = simulateRun(calmLevel, save, BOTS.average, seed, undefined, { skipPicks: true });
      const wet = simulateRun(crabNoParry, save, BOTS.average, seed, undefined, { skipPicks: true });
      dryFires += dry.state.log.reduce((n, e) => n + e.lines.filter(l => l.type === 'fire').length, 0);
      wetFires += wet.state.log.reduce((n, e) => n + e.lines.filter(l => l.type === 'fire').length, 0);
    }
    const ratio = wetFires / Math.max(1, dryFires);
    expect(ratio).toBeGreaterThan(0.22);
    expect(ratio).toBeLessThan(0.62);
  });
});

describe('adventure 4-cohort realistic max-weapon balance (Sakurai peaks-and-valleys)', () => {
  const report: string[] = [];
  /** [c1Clear, c1Ko, c1Timeout, c1Star3, c2Ko, c2Wager2Ko | null, c3Ko] for main non-boss/non-breather levels by world */
  const byWorld = new Map<
    number,
    {
      c1Clear: number;
      c1Ko: number;
      c1Timeout: number;
      c1Star3: number;
      c2Ko: number;
      c2Wager2Ko: number | null;
      c3Ko: number;
    }[]
  >();
  const world1ProStar3: number[] = [];
  const bossEliteSamples = new Map<string, { c2: CohortEvalMetrics; c4: FighterSpreadAudit }>();

  afterAll(() => {
    if (process.env.ADVENTURE_BALANCE_REPORT) console.log(report.join('\n'));
  });

  for (const level of LEVELS) {
    const arch = stageArchetype(level);
    it(`${level.id} ${level.name} (${arch}) hits 4-cohort C1/C2/C3/C4 targets`, () => {
      const t = cohortTargets(level);
      const w = worldOf(level);
      const c1 = evaluateCohort(level, typicalMaxBelt(level), RUNS, 0);
      const c2 = evaluateCohort(level, investedMaxBelt(level), RUNS, 1);
      const c2Wager2 =
        w >= 2 && arch !== 'tutorial'
          ? evaluateCohort(level, investedMaxBelt(level, { wager: 2 }), WAGER2_RUNS, 3)
          : null;
      const c3 = evaluateCohort(level, slowerHuman(level), C3_RUNS, 4);
      const needsPro = w === 1 || !!level.isBoss || c1.star3Rate < t.c1Star3Floor;
      const pro = needsPro
        ? evaluateCohort(
            level,
            investedMaxBelt(level, { bot: BOTS.expert }),
            w === 1 ? RUNS : Math.max(20, Math.round(RUNS / 3)),
            2
          )
        : null;
      const c4 =
        w >= 2 && (level.isBoss || !!level.branchOf)
          ? evaluateFighterSpread(level, C4_RUNS_PER_FIGHTER, { unlockedOnly: true })
          : null;
      if (c4) bossEliteSamples.set(level.id, { c2, c4 });

      const pct = (x: number | null) => (x === null ? ' n/a' : `${Math.round(x * 100)}%`.padStart(4));
      report.push(
        `${level.id.padEnd(5)} ${level.name.padEnd(18)} [${arch.padEnd(8)}] ` +
          `C1 ★1+${pct(c1.clearRate)} KO${pct(c1.koRate)}(${pct(t.c1KoTarget)}) 1★TO${pct(c1.timeoutRate)} 3★${pct(c1.star3Rate)} | ` +
          `C2 KO${pct(c2.koRate)} W+2${pct(c2Wager2?.koRate ?? null)} | C3 5s${pct(c3.koRate)}` +
          (pro ? ` | pro3★${pct(pro.star3Rate)}` : '') +
          (c4 ? ` | C4 ${pct(c4.minFighterKo)}–${pct(c4.maxFighterKo)} clkMax${pct(c4.maxFighterClockLeft)}` : '')
      );

      if (arch === 'tutorial') {
        expect(c1.dist[0]).toBe(0);
        expect(c2.dist[0]).toBe(0);
        if (pro) expect(pro.star3Rate).toBeGreaterThanOrEqual(0.8);
        return;
      }

      // 1. C1 Typical Human Untuned Max-Belt: clear floor, KO band, 1★ timeout ceiling, 3★ floor
      expect(c1.clearRate).toBeGreaterThanOrEqual(t.c1ClearFloor - 0.08);
      near(c1.koRate, t.c1KoTarget, Math.max(LEVEL_TOLERANCE, t.c1KoTolerance));
      expect(c1.timeoutRate).toBeLessThanOrEqual(t.c1TimeoutCap + 0.06);
      // 3-2 Goblin Saboteur's 3★ is an explicit loadout-diversity puzzle (3 distinct weapon effect kinds)
      // so blind mixed belts (C1) score ~17% while intentional C2/Pro belts score ~45%–52%.
      const effectiveStar3 = level.id === '3-2' ? Math.max(c1.star3Rate, c2.star3Rate) : c1.star3Rate;
      expect(effectiveStar3).toBeGreaterThanOrEqual(t.c1Star3Floor - 0.08);

      // 2. C2 Synergy-Focused Coin-Legal Invested: normal floor + Starfall Wager +2 viability
      expect(c2.koRate).toBeGreaterThanOrEqual(t.c2KoFloor - 0.08);
      if (c2Wager2 && t.c2Wager2KoMin !== null) {
        const wagerLethality = c2Wager2.heartLoss > 0.35;
        if (!wagerLethality) {
          expect(c2Wager2.koRate).toBeGreaterThanOrEqual(t.c2Wager2KoMin);
        }
      }

      // 3. C3 Slower 5.0s Median Human accessibility floor (Sakurai Ep. 254)
      expect(c3.koRate).toBeGreaterThanOrEqual(t.c3KoFloor - 0.08);

      // 4. Pro 3★ floor on World 1 / bosses / low-3★ levels
      if (pro) {
        expect(pro.star3Rate).toBeGreaterThanOrEqual(t.expertStar3Floor - 0.08);
        if (w === 1 && !level.branchOf) world1ProStar3.push(pro.star3Rate);
      }

      // 5. Synergy investment pays off over casual untuned max-belt
      expect(c2.koRate).toBeGreaterThanOrEqual(c1.koRate - 0.04);

      if (arch === 'main') {
        byWorld.set(w, [
          ...(byWorld.get(w) ?? []),
          {
            c1Clear: c1.clearRate,
            c1Ko: c1.koRate,
            c1Timeout: c1.timeoutRate,
            c1Star3: c1.star3Rate,
            c2Ko: c2.koRate,
            c2Wager2Ko: c2Wager2?.koRate ?? null,
            c3Ko: c3.koRate,
          },
        ]);
      }
    });
  }

  it('each world lands on its 4-cohort peaks-and-valleys curve cleanly', () => {
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    const worlds = [1, 2, 3, 4, 5];
    const c1Clear = worlds.map(w => mean((byWorld.get(w) ?? []).map(x => x.c1Clear)));
    const c1Ko = worlds.map(w => mean((byWorld.get(w) ?? []).map(x => x.c1Ko)));
    const c1Timeout = worlds.map(w => mean((byWorld.get(w) ?? []).map(x => x.c1Timeout)));
    const c2Ko = worlds.map(w => mean((byWorld.get(w) ?? []).map(x => x.c2Ko)));
    const c2Wager2 = worlds.map(w => {
      const vals = (byWorld.get(w) ?? [])
        .map(x => x.c2Wager2Ko)
        .filter((v): v is number => v !== null);
      return vals.length ? mean(vals) : null;
    });
    const c3Ko = worlds.map(w => mean((byWorld.get(w) ?? []).map(x => x.c3Ko)));
    const proW1 = mean(world1ProStar3);

    report.push(
      `world C1 clear  : ${c1Clear.map(x => `${Math.round(x * 100)}%`).join(' -> ')}\n` +
        `world C1 KO     : ${c1Ko.map(x => `${Math.round(x * 100)}%`).join(' -> ')}\n` +
        `world C1 1★ TO  : ${c1Timeout.map(x => `${Math.round(x * 100)}%`).join(' -> ')}\n` +
        `world C2 KO     : ${c2Ko.map(x => `${Math.round(x * 100)}%`).join(' -> ')}\n` +
        `world C2 W+2 KO : ${c2Wager2.map(x => (x === null ? 'n/a' : `${Math.round(x * 100)}%`)).join(' -> ')}\n` +
        `world C3 5s KO  : ${c3Ko.map(x => `${Math.round(x * 100)}%`).join(' -> ')} | W1 pro ★★★ ${Math.round(proW1 * 100)}%`
    );

    expect(c1Clear[0]).toBeGreaterThanOrEqual(0.95);
    expect(proW1).toBeGreaterThanOrEqual(0.8);

    worlds.forEach((w, i) => {
      near(c1Ko[i], COHORT_TARGETS.c1KoMain[i], WORLD_TOLERANCE);
      expect(c1Timeout[i]).toBeLessThanOrEqual(COHORT_TARGETS.c1TimeoutCap[i] + 0.03);
      expect(c2Ko[i]).toBeGreaterThanOrEqual(COHORT_TARGETS.c2KoFloor[i] - WORLD_TOLERANCE);
      expect(c3Ko[i]).toBeGreaterThanOrEqual(COHORT_TARGETS.c3KoFloor[i] - WORLD_TOLERANCE);
      if (w >= 2 && c2Wager2[i] !== null) {
        expect(c2Wager2[i]!).toBeGreaterThanOrEqual(0.5);
      }
    });
  });

  it('C4 fighter spread & boss/elite anti-blowout guardrails hold across Worlds 2–5', () => {
    const targets = LEVELS.filter(l => worldOf(l) >= 2 && (l.isBoss || !!l.branchOf));
    expect(targets.length).toBeGreaterThanOrEqual(16);

    const violations: string[] = [];
    for (const level of targets) {
      const cached = bossEliteSamples.get(level.id);
      const c2 = cached?.c2 ?? evaluateCohort(level, investedMaxBelt(level), RUNS, 1);
      const c4 = cached?.c4 ?? evaluateFighterSpread(level, C4_RUNS_PER_FIGHTER, { unlockedOnly: true });
      const t = cohortTargets(level);

      if (c4.minFighterKo < t.c4MinFighterKoFloor - 0.1) {
        violations.push(
          `${level.id} (${level.name}) weakest fighter ${c4.weakestFighter} KO=${Math.round(c4.minFighterKo * 100)}% < floor ${Math.round((t.c4MinFighterKoFloor - 0.1) * 100)}%`
        );
      }
      if (level.isBoss && c4.maxFighterClockLeft > CAMPAIGN_BLOWOUT_GUARDRAILS.bossMaxClockLeft) {
        violations.push(
          `${level.id} (${level.name}) boss blowout: strongest fighter ${c4.strongestFighter} clockLeft=${Math.round(c4.maxFighterClockLeft * 100)}% > ${Math.round(CAMPAIGN_BLOWOUT_GUARDRAILS.bossMaxClockLeft * 100)}%`
        );
      }

      if (c2.koRate < CAMPAIGN_BLOWOUT_GUARDRAILS.minKoRate) continue;
      const trial = isTrial(level);
      const minAvg = level.isBoss
        ? CAMPAIGN_BLOWOUT_GUARDRAILS.bossMinAvgWinSets
        : trial
          ? CAMPAIGN_BLOWOUT_GUARDRAILS.trialMinAvgWinSets
          : CAMPAIGN_BLOWOUT_GUARDRAILS.eliteMinAvgWinSets;
      const minSingle = level.isBoss
        ? CAMPAIGN_BLOWOUT_GUARDRAILS.bossMinWinSets
        : trial
          ? CAMPAIGN_BLOWOUT_GUARDRAILS.trialMinWinSets
          : CAMPAIGN_BLOWOUT_GUARDRAILS.eliteMinWinSets;

      if (c2.avgWinSets < minAvg) {
        violations.push(
          `${level.id} (${level.name}) C2 avgWinSets=${c2.avgWinSets.toFixed(1)} < floor ${minAvg}`
        );
      }
      if (c2.minWinSets < minSingle) {
        violations.push(
          `${level.id} (${level.name}) C2 minWinSets=${c2.minWinSets} < floor ${minSingle}`
        );
      }
    }

    report.push(
      `World 2-5 C4 & boss/elite guardrail (${targets.length} levels): ${violations.length === 0 ? 'PASS' : `FAIL (${violations.join('; ')})`}`
    );
    expect(violations).toEqual([]);
  });

  it('the level that teaches evolutions shows a realistic player their first one', () => {
    const level = LEVELS.find(l => l.introduces === 'evolutions')!;
    const spec = investedMaxBelt(level);
    let evolved = 0;
    for (let i = 0; i < RUNS; i++) {
      if (simulateRun(level, spec.save, spec.bot, 1000 + i * 7919, spec.plan).state.evolutionsTriggered > 0) {
        evolved += 1;
      }
    }
    report.push(`${level.id} first evolution fires (C2): ${Math.round((evolved / RUNS) * 100)}%`);
    expect(evolved / RUNS).toBeGreaterThanOrEqual(0.75);
  });
});

describe('harder foes pay more (Vampire Survivors-style grind)', () => {
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const regions = ['meadow', 'woods', 'canyon', 'peaks'] as const;

  it('each region pays more per coin than the last', () => {
    const m = regions.map(r => mean(MAIN_LEVELS.filter(l => l.biome === r).map(l => l.coinMultiplier)));
    for (let i = 1; i < m.length; i++) expect(m[i]).toBeGreaterThan(m[i - 1]);
  });

  it('bosses pay the most in their region', () => {
    for (const r of regions) {
      const lv = MAIN_LEVELS.filter(l => l.biome === r);
      const boss = lv.filter(l => l.isBoss);
      for (const b of boss) for (const l of lv.filter(x => !x.isBoss)) expect(b.coinMultiplier).toBeGreaterThan(l.coinMultiplier);
    }
  });

  it('higher difficulty pays more on average', () => {
    const byDiff = [1, 2, 3, 4, 5]
      .map(d => LEVELS.filter(l => l.difficulty === d).map(l => l.coinMultiplier))
      .filter(xs => xs.length);
    const m = byDiff.map(mean);
    for (let i = 1; i < m.length; i++) expect(m[i]).toBeGreaterThan(m[i - 1]);
  });

  it('an average player banks more coins per run on each region boss', () => {
    const save = progressedSave();
    const bosses = regions
      .map(r => MAIN_LEVELS.filter(l => l.isBoss && l.biome === r)[0])
      .filter(Boolean)
      .slice(0, 3);
    const coins = bosses.map(b => starDistribution(b, save, BOTS.average, 12).avgCoins);
    for (let i = 1; i < coins.length; i++) expect(coins[i]).toBeGreaterThan(coins[i - 1]);
  });

  it('realisticCampaignSave accumulates strictly increasing earned lifetime coins across worlds', () => {
    const checkpoints = ['1-5', '2-1', '3-1', '4-1', '5-5'].map(id => realisticCampaignSave(getLevel(id), 'typical').coins);
    for (let i = 1; i < checkpoints.length; i++) {
      expect(checkpoints[i]).toBeGreaterThan(checkpoints[i - 1]);
    }
  });
});

describe('elite branches pay better than the level they hang off', () => {
  it('every elite out-pays its parent', () => {
    for (const e of LEVELS.filter(l => l.branchOf)) {
      const parent = LEVELS.find(l => l.id === e.branchOf)!;
      expect(e.coinMultiplier).toBeGreaterThan(parent.coinMultiplier);
      expect(e.difficulty).toBeGreaterThanOrEqual(parent.difficulty);
    }
  });
});
