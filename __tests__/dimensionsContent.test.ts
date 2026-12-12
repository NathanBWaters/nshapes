/**
 * Comprehensive content & calibration invariants for Dynamic Enemy Dimensions
 * across all 59 Adventure Campaign levels, 1-4D Practice, and Starfall Summit.
 */
import {
  ALL_DIMENSION_TRAITS,
  CONDITIONAL_BRANCH_IDS,
  HYDRA_HEAD_DIMENSIONS,
  LEVEL_DIMENSIONS,
  canReach4D,
  describeTraitLocks,
  hasConditionalGate,
  peakDimensionsOf,
  peakPermanentDimensions,
} from '@/adventure/data/dimensions';
import {
  FINALE_LEVEL_IDS,
  LEVELS,
  MAIN_LEVELS,
  MAX_EXTERNAL_PRESSURES,
  PRACTICE_LEVELS,
  externalPressuresOf,
  getFinaleBossLevel,
  getLevel,
  isFinaleLevel,
} from '@/adventure/data/levels';
import { validateCampaignHpCurve } from '@/adventure/balance/tuner';
import { resolvePracticeLevel } from '@/adventure/coach';
import { createRun, runReducer } from '@/adventure/engine/run';
import { createRng } from '@/adventure/engine/rng';
import { createNewSave, createSaveBefore } from '@/adventure/progress';
import { COOP_MAX_BOSS_HP } from '@/coop/protocol';
import { MAX_ASCENSION } from '@/spire/data/ascensions';
import {
  ACT1_ROW0_OPENER_POOL,
  MAX_SAFE_ENDLESS_HP,
  SUMMIT_ENDLESS_ACT_SCALE,
  SUMMIT_HP_CURVE,
  canonicalLevelEnemyName,
  expectedSpireEncounterBudget,
  generateSpireEncounter,
} from '@/spire/data/encounters';
import { scaleFoeHpForParty, spireEncounterToLevel } from '@/spire/engine/bridge';
import { createSpireRun } from '@/spire/engine/runState';
import type { DimensionProfile, DimensionTrait } from '@/adventure/types';

const worldOfId = (id: string): number => Number(id.split('-')[0]);
const stageNumOfMain = (id: string): number => Number(id.split('-')[1]);

const allProfileTraits = (p: DimensionProfile): DimensionTrait[] => {
  const out: DimensionTrait[] = [...p.start, ...p.steps.map(s => s.addTrait)];
  if (p.surge?.trait) out.push(p.surge.trait);
  return out;
};

describe('Adventure Campaign — Dynamic Enemy Dimensions Content Invariants', () => {
  it('assigns a valid, duplicate-free DimensionProfile to every single one of the 61 campaign levels', () => {
    expect(LEVELS).toHaveLength(61);
    expect(MAIN_LEVELS).toHaveLength(48);
    const branches = LEVELS.filter(l => Boolean(l.branchOf));
    expect(branches).toHaveLength(13);

    for (const level of LEVELS) {
      const profile = level.rules.dimensions;
      expect(profile).toBeDefined();
      expect(LEVEL_DIMENSIONS[level.id]).toBeDefined();
      expect(profile!.start.length).toBeGreaterThanOrEqual(1);
      expect(profile!.start.length).toBeLessThanOrEqual(4);

      // No duplicate traits in start + steps
      const permanentTraits = [...profile!.start, ...profile!.steps.map(s => s.addTrait)];
      expect(new Set(permanentTraits).size).toBe(permanentTraits.length);
      for (const t of permanentTraits) {
        expect(ALL_DIMENSION_TRAITS).toContain(t);
      }

      // Trigger hygiene: move-limited levels use moves; timed levels use seconds
      const isTimed = typeof level.rules.timer === 'number';
      const isMoveLimited = typeof level.rules.moves === 'number';
      for (const step of profile!.steps) {
        if (step.gate) {
          expect(step.gate.target).toBeGreaterThanOrEqual(1);
          expect(step.gate.label.trim().length).toBeGreaterThan(0);
          // Every conditional gate MUST have a slow fallback so zero players can be softlocked
          const hasFallback =
            (step.gate.fallbackSec !== undefined && step.gate.fallbackSec > 0) ||
            (step.gate.fallbackMoves !== undefined && step.gate.fallbackMoves > 0);
          expect(hasFallback).toBe(true);
          if (isMoveLimited && !isTimed) {
            expect(step.gate.fallbackMoves).toBeGreaterThan(0);
            expect(step.gate.fallbackSec).toBeUndefined();
          }
          if (isTimed) {
            expect(step.gate.fallbackSec).toBeGreaterThan(0);
            expect(step.gate.fallbackMoves).toBeUndefined();
          }
        } else if (isMoveLimited && !isTimed) {
          expect(step.atMoves).toBeGreaterThan(0);
          expect(step.atSec).toBeUndefined();
        } else if (isTimed) {
          expect(step.atSec).toBeGreaterThan(0);
          expect(step.atMoves).toBeUndefined();
        }
      }
    }
  });

  it('enforces the strict World 1 trait-teaching ramp and zero shading in Worlds 1–2', () => {
    // 1-1..1-4: ONLY shape & color (max 2D, boardSize 9)
    for (const id of ['1-1', '1-2', '1-3', '1-4']) {
      const level = getLevel(id);
      const profile = level.rules.dimensions!;
      const traits = allProfileTraits(profile);
      for (const t of traits) {
        expect(['shape', 'color']).toContain(t);
      }
      expect(profile.start).toHaveLength(1);
      expect(peakDimensionsOf(profile, Boolean(level.rules.shadingSurge))).toBe(2);
      expect(level.rules.boardSize).toBe(9);
    }

    // 1-5 (Nutkin — introduces Number!): starts 1D Number, All Blue Bolts!
    const lvl15 = getLevel('1-5');
    expect(lvl15.rules.dimensions?.start).toEqual(['number']);
    expect(lvl15.rules.dimensions?.locks).toEqual({
      shape: 'squiggle',
      color: 'green',
      shading: 'solid',
    });
    expect(describeTraitLocks(lvl15.rules.dimensions?.locks, lvl15.rules.dimensions?.start)).toBe(
      'All Blue Bolts'
    );
    expect(lvl15.rules.dimensions?.steps).toEqual([
      { addTrait: 'color', atMoves: 4 },
      { addTrait: 'shape', atMoves: 7 },
    ]);
    expect(lvl15.rules.boardSize).toBe(12);

    // 1-5..1-10 & ALL of World 2 (including W1/W2 branches): ZERO shading!
    for (const level of LEVELS) {
      const w = worldOfId(level.id);
      if (w <= 2) {
        const profile = level.rules.dimensions!;
        expect(allProfileTraits(profile)).not.toContain('shading');
        expect(profile.surge).toBeUndefined();
        expect(Boolean(level.rules.shadingSurge)).toBe(false);
        expect(peakDimensionsOf(profile)).toBeLessThanOrEqual(3);
        if (w === 2) {
          expect(level.rules.boardSize).toBe(12);
        }
      }
    }

    // Early World 2 (2-1..2-4) starts 1D and holds 1D for >= 18s confidence high
    for (const id of ['2-1', '2-2', '2-3', '2-4']) {
      const p = getLevel(id).rules.dimensions!;
      expect(p.start).toHaveLength(1);
      expect(p.steps[0].atSec).toBeGreaterThanOrEqual(18);
      expect(peakPermanentDimensions(p)).toBe(3);
    }

    // Mid/late World 2 & Boss 2-10 start 2D with varied pairs -> 3D
    const w2MidPairs = new Set<string>();
    for (const id of ['2-5', '2-6', '2-7', '2-8', '2-9', '2-10']) {
      const p = getLevel(id).rules.dimensions!;
      expect(p.start).toHaveLength(2);
      expect(peakPermanentDimensions(p)).toBe(3);
      w2MidPairs.add([...p.start].sort().join('+'));
    }
    expect(w2MidPairs.size).toBe(3); // All 3 pairs: color+number, color+shape, number+shape
  });

  it('introduces Shading at 3-1 (1D Shading, All 1 Orange Circle) and uses interchangeable 4-trait ladders across Worlds 3–5', () => {
    const lvl31 = getLevel('3-1');
    const p31 = lvl31.rules.dimensions!;
    expect(p31.start).toEqual(['shading']);
    expect(p31.locks).toEqual({ shape: 'oval', color: 'red', number: 1 });
    expect(describeTraitLocks(p31.locks, p31.start)).toBe('All 1 Orange Circle');
    expect(p31.steps.map(s => s.addTrait)).toEqual(['color', 'shape']);
    expect(p31.surge?.trait).toBe('number');
    expect(canReach4D(p31, Boolean(lvl31.rules.shadingSurge))).toBe(true);
    expect(lvl31.rules.boardSize).toBeGreaterThanOrEqual(15);

    // Worlds 4–5 use all 4 distinct 3D starting subsets (never hardcoded only to shape+color+number)
    const w45ThreeDStarts = new Set<string>();
    for (const level of LEVELS) {
      if (worldOfId(level.id) >= 4) {
        const p = level.rules.dimensions!;
        if (p.start.length === 3) {
          w45ThreeDStarts.add([...p.start].sort().join('+'));
        }
      }
    }
    expect(w45ThreeDStarts.size).toBe(4);

    // 5-5 Nebula Tri-Hydra: 3 distinct per-wave Hydra Head dimension overrides
    const hydra = getFinaleBossLevel('nebula-tri-hydra');
    expect(hydra.foes).toHaveLength(3);
    expect(hydra.foes[0].dimensions).toEqual(HYDRA_HEAD_DIMENSIONS[1]);
    expect(hydra.foes[1].dimensions).toEqual(HYDRA_HEAD_DIMENSIONS[2]);
    expect(hydra.foes[2].dimensions).toEqual(HYDRA_HEAD_DIMENSIONS[3]);
    expect(hydra.foes[0].dimensions!.start).toEqual(['shape', 'color', 'number']);
    expect(hydra.foes[1].dimensions!.start).toEqual(['shading', 'color', 'number']);
    expect(hydra.foes[2].dimensions!.start).toEqual(['shape', 'color', 'shading']);
    for (const head of hydra.foes) {
      expect(peakPermanentDimensions(head.dimensions!)).toBe(4);
    }
  });

  it('gives exactly 7 of the 13 side branches experimental conditional gates (with slow fallbacks) and 6 clean ladders', () => {
    const branches = LEVELS.filter(l => Boolean(l.branchOf));
    expect(branches).toHaveLength(13);

    const gated = branches.filter(l => hasConditionalGate(l.rules.dimensions!));
    const clean = branches.filter(l => !hasConditionalGate(l.rules.dimensions!));
    expect(gated.map(l => l.id).sort()).toEqual([...CONDITIONAL_BRANCH_IDS].sort());
    expect(gated).toHaveLength(7);
    expect(clean).toHaveLength(6);

    // Verify thematic gate assignments
    expect(getLevel('1-5F').rules.dimensions!.steps[0].gate?.kind).toBe('combo_reach');
    expect(getLevel('2-5C').rules.dimensions!.steps[0].gate?.kind).toBe('bonus_cards');
    expect(getLevel('2-9P').rules.dimensions!.steps[0].gate?.kind).toBe('rainbow_sets');
    expect(getLevel('3-3E').rules.dimensions!.steps[0].gate?.kind).toBe('ignite_cards');
    expect(getLevel('3-3E2').rules.dimensions!.steps[0].gate?.kind).toBe('defuse_traps');
    expect(getLevel('4-2E').rules.dimensions!.steps[0].gate?.kind).toBe('parry_landed');
    expect(getLevel('4-7E2').rules.dimensions!.steps[0].gate?.kind).toBe('all_unique_sets');

    // Main-path levels never carry experimental conditional gates
    for (const main of MAIN_LEVELS) {
      expect(hasConditionalGate(main.rules.dimensions!)).toBe(false);
    }
  });

  it('enforces fixed boardSize >= 15 on every 4D-capable level, externalPressures <= 2 outside 5-5, and clean Practice 1-4D', () => {
    for (const level of LEVELS) {
      const p = level.rules.dimensions!;
      if (canReach4D(p, Boolean(level.rules.shadingSurge))) {
        expect(level.rules.boardSize).toBeGreaterThanOrEqual(15);
      } else if (peakDimensionsOf(p) === 3) {
        expect(level.rules.boardSize).toBeGreaterThanOrEqual(12);
      }
      const cap = isFinaleLevel(level) ? 3 : MAX_EXTERNAL_PRESSURES;
      expect(externalPressuresOf(level).length).toBeLessThanOrEqual(cap);
    }
    for (const finaleId of FINALE_LEVEL_IDS) {
      expect(externalPressuresOf(getLevel(finaleId)).length).toBe(3);
    }

    // Practice 1-4D stays dynamically driven by resolvePracticeLevel without breaking pre/post 1-5 traits
    expect(PRACTICE_LEVELS.map(l => l.id)).toEqual(['1-4D']);
    const practice = getLevel('1-4D');
    expect(practice.rules.dimensions).toBeUndefined();
    const early = resolvePracticeLevel(practice, createSaveBefore('1-5'));
    const late = resolvePracticeLevel(practice, createSaveBefore('2-1'));
    expect(early.rules.attributes).toEqual(['shape', 'color']);
    expect(late.rules.attributes).toEqual(['shape', 'color', 'number']);
  });

  it('satisfies monotonic campaign HP curve validation across Worlds 1–5', () => {
    const check = validateCampaignHpCurve(LEVELS);
    expect(check.violations).toEqual([]);
  });

  it('runs live combat smoke checks for 1-5 Blue Bolts, 3-1 Shading + Number Surge, and 5-5 Hydra Head transitions', () => {
    // 1-5 starts 1D Number, all Blue Bolts, fixed 12 cards
    const run15 = createRun(getLevel('1-5'), createSaveBefore('1-5'), { seed: 15 });
    expect(run15.attributes).toEqual(['number']);
    expect(run15.board).toHaveLength(12);
    expect(run15.board.every(c => c.shape === 'squiggle' && c.color === 'green' && c.shading === 'solid')).toBe(true);

    // 3-1 starts 1D Shading, all 1 Orange Circle, fixed 15 cards
    const run31 = createRun(getLevel('3-1'), createSaveBefore('3-1'), { seed: 31 });
    expect(run31.attributes).toEqual(['shading']);
    expect(run31.board).toHaveLength(15);
    expect(run31.board.every(c => c.shape === 'oval' && c.color === 'red' && c.number === 1)).toBe(true);
    expect(run31.surge).not.toBeNull();

    // 5-5 Nebula Tri-Hydra starts Head I (shape+color+number) -> NEXT_WAVE Head II (shading+color+number) -> Head III (shape+color+shading)
    let run55 = createRun(getFinaleBossLevel('nebula-tri-hydra'), createSaveBefore('5-5'), { seed: 55 });
    expect(run55.attributes).toEqual(['shape', 'color', 'number']);
    run55 = runReducer({ ...run55, foeHp: 0, status: 'intermission' }, { type: 'NEXT_WAVE' });
    expect(run55.wave).toBe(1);
    expect(run55.attributes).toEqual(['shading', 'color', 'number']);
    expect(run55.board.every(c => c.shape === 'squiggle')).toBe(true);
    run55 = runReducer({ ...run55, foeHp: 0, status: 'intermission' }, { type: 'NEXT_WAVE' });
    expect(run55.wave).toBe(2);
    expect(run55.attributes).toEqual(['shape', 'color', 'shading']);
    expect(run55.board.every(c => c.number === 3)).toBe(true);
  });
});

describe('Starfall Summit — Dynamic Dimensions & HP Curve Invariants', () => {
  it('assigns varied interchangeable Summit dimension profiles by (act, row, kind) and forwards them through spireEncounterToLevel', () => {
    const seen1DStarts = new Set<DimensionTrait>();
    const seen2DStarts = new Set<string>();
    const seen3DStarts = new Set<string>();
    let sawConditionalEliteGate = false;

    for (let seed = 1; seed <= 30; seed++) {
      const rng = createRng(seed * 997);

      // Act 1 Rows 0-2 Skirmishes: 1D -> 2D -> 3D, boardSize 12
      const sk0 = generateSpireEncounter({ act: 1, row: seed % 3, kind: 'skirmish', ascension: 0, rng, id: `sk0-${seed}` });
      expect(sk0.dimensions).toBeDefined();
      expect(sk0.dimensions!.start).toHaveLength(1);
      expect(peakDimensionsOf(sk0.dimensions!, sk0.shadingSurge)).toBe(3);
      expect(sk0.boardSize).toBe(12);
      seen1DStarts.add(sk0.dimensions!.start[0]);

      // Act 1 Rows 4-5 Skirmishes: 2D -> 3D + Trait Surge to 4D, boardSize 15
      const sk4 = generateSpireEncounter({ act: 1, row: 4 + (seed % 2), kind: 'skirmish', ascension: 0, rng, id: `sk4-${seed}` });
      expect(sk4.dimensions!.start).toHaveLength(2);
      expect(sk4.dimensions!.surge).toBeDefined();
      expect(canReach4D(sk4.dimensions!, sk4.shadingSurge)).toBe(true);
      expect(sk4.boardSize).toBe(15);
      seen2DStarts.add([...sk4.dimensions!.start].sort().join('+'));

      // Act 1 Boss & Act 2-3: 3D -> 4D, boardSize 15
      const a1Boss = generateSpireEncounter({ act: 1, row: 8, kind: 'boss', ascension: 0, rng, id: `b1-${seed}` });
      const a2Elite = generateSpireEncounter({ act: 2, row: 4, kind: 'elite', ascension: 0, rng, id: `e2-${seed}` });
      const a3Sk = generateSpireEncounter({ act: 3, row: 2, kind: 'skirmish', ascension: 0, rng, id: `s3-${seed}` });
      for (const enc of [a1Boss, a2Elite, a3Sk]) {
        expect(enc.dimensions!.start).toHaveLength(3);
        expect(peakPermanentDimensions(enc.dimensions!)).toBe(4);
        expect(enc.boardSize).toBe(15);
        seen3DStarts.add([...enc.dimensions!.start].sort().join('+'));
      }
      if (hasConditionalGate(a2Elite.dimensions!)) {
        sawConditionalEliteGate = true;
        expect(a2Elite.dimensions!.steps[0].gate!.fallbackSec).toBeGreaterThan(0);
      }
    }

    // All 4 traits appear as Act 1 opening 1D starters, multiple 2D & 3D subsets appear, and conditional gates survive!
    expect(seen1DStarts.size).toBe(4);
    expect(seen2DStarts.size).toBeGreaterThanOrEqual(4);
    expect(seen3DStarts.size).toBe(4);
    expect(sawConditionalEliteGate).toBe(true);

    // Row 0 Battle 1 uses early 1D→2D / 1D→2D→3D Adventure characters, ~half timer (85s), and 1D→2D with late 3D near the end
    const openerNames = new Set(ACT1_ROW0_OPENER_POOL.map(canonicalLevelEnemyName));
    for (let seed = 1; seed <= 20; seed++) {
      const b1 = generateSpireEncounter({ act: 1, row: 0, kind: 'skirmish', ascension: 0, rng: createRng(seed * 313), id: `b1-open-${seed}` });
      expect(openerNames.has(b1.name)).toBe(true);
      expect(b1.timer).toBeLessThanOrEqual(90);
      expect(b1.dimensions!.start).toHaveLength(1);
      expect(b1.dimensions!.steps).toHaveLength(2);
      expect(b1.dimensions!.steps[1].atSec).toBeGreaterThanOrEqual(45);
    }

    // Bridge forwards `encounter.dimensions` into `LevelDef.rules.dimensions` cleanly
    const run = createSpireRun('Orange Tabby', 0, 777);
    const enc = generateSpireEncounter({ act: 1, row: 0, kind: 'skirmish', ascension: 0, rng: createRng(777), id: 'bridge-probe' });
    const level = spireEncounterToLevel(run, enc);
    expect(level.rules.dimensions).toEqual(enc.dimensions);
    expect(level.foes[0].dimensions).toBeUndefined();
    const liveRun = createRun(level, createNewSave(), { seed: 777 });
    expect(liveRun.attributes).toEqual([...enc.dimensions!.start]);
  });

  it('maintains strict Boss > Elite > Row6 > Row0 ordering and <= COOP_MAX_BOSS_HP across Acts 1..20 x Asc 0..20 x 1..8P and deep Endless', () => {
    const f1 = expectedSpireEncounterBudget({ act: 1, row: 0, kind: 'skirmish', ascension: 0 });
    const a3Boss = expectedSpireEncounterBudget({ act: 3, row: 8, kind: 'boss', ascension: 0 });
    const a4Boss = expectedSpireEncounterBudget({ act: 4, row: 8, kind: 'boss', ascension: 0 });
    expect(f1.hp).toBe(SUMMIT_HP_CURVE[1].start);
    expect(a3Boss.hp / f1.hp).toBeGreaterThanOrEqual(500);
    expect(a4Boss.hp).toBeGreaterThanOrEqual(Math.round(a3Boss.hp * SUMMIT_ENDLESS_ACT_SCALE));

    for (const ascension of [0, 10, MAX_ASCENSION]) {
      for (let act = 1; act <= 20; act++) {
        const r0 = expectedSpireEncounterBudget({ act, row: 0, kind: 'skirmish', ascension });
        const r6 = expectedSpireEncounterBudget({ act, row: 6, kind: 'skirmish', ascension });
        const elite = expectedSpireEncounterBudget({ act, row: 6, kind: 'elite', ascension });
        const boss = expectedSpireEncounterBudget({ act, row: 8, kind: 'boss', ascension });
        const nextBoss = expectedSpireEncounterBudget({ act: act + 1, row: 8, kind: 'boss', ascension });

        expect(r6.hp).toBeGreaterThan(r0.hp);
        expect(elite.hp).toBeGreaterThan(r6.hp);
        expect(boss.hp).toBeGreaterThan(elite.hp);
        expect(nextBoss.hp).toBeGreaterThan(boss.hp);

        if (ascension === 0) {
          const nextStart = expectedSpireEncounterBudget({ act: act + 1, row: 0, kind: 'skirmish', ascension: 0 });
          expect(nextStart.hp).toBeGreaterThan(boss.hp);
        }

        for (const hp of [r0.hp, r6.hp, elite.hp, boss.hp, nextBoss.hp]) {
          expect(Number.isSafeInteger(hp)).toBe(true);
          expect(hp).toBeLessThanOrEqual(MAX_SAFE_ENDLESS_HP);
          const hp8p = scaleFoeHpForParty(hp, 8);
          expect(Number.isSafeInteger(hp8p)).toBe(true);
          expect(hp8p).toBeLessThanOrEqual(COOP_MAX_BOSS_HP);
        }
      }
    }

    for (const extremeAct of [50, 100, 999]) {
      const r6 = expectedSpireEncounterBudget({ act: extremeAct, row: 6, kind: 'skirmish', ascension: MAX_ASCENSION });
      const elite = expectedSpireEncounterBudget({ act: extremeAct, row: 6, kind: 'elite', ascension: MAX_ASCENSION });
      const boss = expectedSpireEncounterBudget({ act: extremeAct, row: 8, kind: 'boss', ascension: MAX_ASCENSION });
      expect(boss.hp).toBeGreaterThan(elite.hp);
      expect(elite.hp).toBeGreaterThan(r6.hp);
      expect(scaleFoeHpForParty(boss.hp, 8)).toBeLessThanOrEqual(COOP_MAX_BOSS_HP);
    }
  });
});

// Keep helper used for clarity in case stageNumOfMain is inspected
void stageNumOfMain;
