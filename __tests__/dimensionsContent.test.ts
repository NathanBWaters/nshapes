/** Content & calibration invariants for Dynamic Enemy Dimensions across Campaign, Practice, and Summit. */
import {
  ALL_DIMENSION_TRAITS, CONDITIONAL_BRANCH_IDS, HYDRA_HEAD_DIMENSIONS, LEVEL_DIMENSIONS,
  canReach4D, describeTraitLocks, hasConditionalGate, peakDimensionsOf, peakPermanentDimensions,
} from '@/adventure/data/dimensions';
import {
  FINALE_LEVEL_IDS, LEVELS, MAIN_LEVELS, MAX_EXTERNAL_PRESSURES, PRACTICE_LEVELS,
  externalPressuresOf, getFinaleBossLevel, getLevel, isFinaleLevel,
} from '@/adventure/data/levels';
import { validateCampaignHpCurve } from '@/adventure/balance/tuner';
import { resolvePracticeLevel } from '@/adventure/coach';
import { createRun, runReducer } from '@/adventure/engine/run';
import { createRng } from '@/adventure/engine/rng';
import { createNewSave, createSaveBefore } from '@/adventure/progress';
import { COOP_MAX_BOSS_HP } from '@/coop/protocol';
import { MAX_ASCENSION } from '@/spire/data/ascensions';
import {
  ACT1_ROW0_OPENER_POOL, MAX_SAFE_ENDLESS_HP, SUMMIT_ENDLESS_ACT_SCALE, SUMMIT_HP_CURVE,
  canonicalLevelEnemyName, expectedSpireEncounterBudget, generateSpireEncounter,
} from '@/spire/data/encounters';
import { scaleFoeHpForParty, spireEncounterToLevel } from '@/spire/engine/bridge';
import { createSpireRun } from '@/spire/engine/runState';
import type { DimensionProfile, DimensionTrait } from '@/adventure/types';

const worldOfId = (id: string) => Number(id.split('-')[0]);
const allProfileTraits = (p: DimensionProfile): DimensionTrait[] => [
  ...p.start, ...p.steps.map(s => s.addTrait), ...(p.surge?.trait ? [p.surge.trait] : []),
];

describe('Adventure Campaign — Dynamic Enemy Dimensions Content Invariants', () => {
  it('assigns a valid, duplicate-free DimensionProfile to every single one of the 61 campaign levels', () => {
    expect(LEVELS).toHaveLength(61);
    expect(MAIN_LEVELS).toHaveLength(48);
    expect(LEVELS.filter(l => Boolean(l.branchOf))).toHaveLength(13);

    for (const level of LEVELS) {
      const p = level.rules.dimensions!;
      expect(p).toBeDefined();
      expect(LEVEL_DIMENSIONS[level.id]).toBeDefined();
      expect(p.start.length).toBeGreaterThanOrEqual(1);
      expect(p.start.length).toBeLessThanOrEqual(4);

      const permanent = [...p.start, ...p.steps.map(s => s.addTrait)];
      expect(new Set(permanent).size).toBe(permanent.length);
      for (const t of permanent) expect(ALL_DIMENSION_TRAITS).toContain(t);

      const isTimed = typeof level.rules.timer === 'number';
      const isMoveLimited = typeof level.rules.moves === 'number';
      for (const step of p.steps) {
        if (step.gate) {
          expect(step.gate.target).toBeGreaterThanOrEqual(1);
          expect(step.gate.label.trim().length).toBeGreaterThan(0);
          expect((step.gate.fallbackSec ?? 0) > 0 || (step.gate.fallbackMoves ?? 0) > 0).toBe(true);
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
    for (const id of ['1-1', '1-2', '1-3', '1-4']) {
      const level = getLevel(id);
      const p = level.rules.dimensions!;
      for (const t of allProfileTraits(p)) expect(['shape', 'color']).toContain(t);
      expect(p.start).toHaveLength(1);
      expect(peakDimensionsOf(p, Boolean(level.rules.shadingSurge))).toBe(2);
      expect(level.rules.boardSize).toBe(9);
    }

    const lvl15 = getLevel('1-5');
    expect(lvl15.rules.dimensions?.start).toEqual(['number']);
    expect(lvl15.rules.dimensions?.locks).toEqual({ shape: 'squiggle', color: 'green', shading: 'solid' });
    expect(describeTraitLocks(lvl15.rules.dimensions?.locks, lvl15.rules.dimensions?.start)).toBe('All Blue Bolts');
    expect(lvl15.rules.dimensions?.steps).toEqual([{ addTrait: 'color', atMoves: 4 }, { addTrait: 'shape', atMoves: 7 }]);
    expect(lvl15.rules.boardSize).toBe(12);

    for (const level of LEVELS) {
      const w = worldOfId(level.id);
      if (w > 2) continue;
      const p = level.rules.dimensions!;
      expect(allProfileTraits(p)).not.toContain('shading');
      expect(p.surge).toBeUndefined();
      expect(Boolean(level.rules.shadingSurge)).toBe(false);
      expect(peakDimensionsOf(p)).toBeLessThanOrEqual(3);
      if (w === 2) expect(level.rules.boardSize).toBe(12);
    }

    for (const id of ['2-1', '2-2', '2-3', '2-4']) {
      const p = getLevel(id).rules.dimensions!;
      expect(p.start).toHaveLength(1);
      expect(p.steps[0].atSec).toBeGreaterThanOrEqual(18);
      expect(peakPermanentDimensions(p)).toBe(3);
    }

    const w2MidPairs = new Set<string>();
    for (const id of ['2-5', '2-6', '2-7', '2-8', '2-9', '2-10']) {
      const p = getLevel(id).rules.dimensions!;
      expect(p.start).toHaveLength(2);
      expect(peakPermanentDimensions(p)).toBe(3);
      w2MidPairs.add([...p.start].sort().join('+'));
    }
    expect(w2MidPairs.size).toBe(3);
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

    const w45ThreeDStarts = new Set<string>();
    for (const level of LEVELS) {
      if (worldOfId(level.id) >= 4 && level.rules.dimensions!.start.length === 3) {
        w45ThreeDStarts.add([...level.rules.dimensions!.start].sort().join('+'));
      }
    }
    expect(w45ThreeDStarts.size).toBe(4);

    const hydra = getFinaleBossLevel('nebula-tri-hydra');
    expect(hydra.foes).toHaveLength(3);
    expect(hydra.foes.map(h => h.dimensions)).toEqual([HYDRA_HEAD_DIMENSIONS[1], HYDRA_HEAD_DIMENSIONS[2], HYDRA_HEAD_DIMENSIONS[3]]);
    expect(hydra.foes.map(h => h.dimensions!.start)).toEqual([
      ['shape', 'color', 'number'],
      ['shading', 'color', 'number'],
      ['shape', 'color', 'shading'],
    ]);
    for (const head of hydra.foes) expect(peakPermanentDimensions(head.dimensions!)).toBe(4);
  });

  it('gives exactly 7 of the 13 side branches experimental conditional gates (with slow fallbacks) and 6 clean ladders', () => {
    const branches = LEVELS.filter(l => Boolean(l.branchOf));
    const gated = branches.filter(l => hasConditionalGate(l.rules.dimensions!));
    expect(branches).toHaveLength(13);
    expect(gated.map(l => l.id).sort()).toEqual([...CONDITIONAL_BRANCH_IDS].sort());
    expect(gated).toHaveLength(7);
    expect(branches.length - gated.length).toBe(6);

    const expectedGates: [string, string][] = [
      ['1-5F', 'combo_reach'], ['2-5C', 'bonus_cards'], ['2-9P', 'rainbow_sets'],
      ['3-3E', 'ignite_cards'], ['3-3E2', 'defuse_traps'], ['4-2E', 'parry_landed'], ['4-7E2', 'all_unique_sets'],
    ];
    for (const [id, kind] of expectedGates) expect(getLevel(id).rules.dimensions!.steps[0].gate?.kind).toBe(kind);
    for (const main of MAIN_LEVELS) expect(hasConditionalGate(main.rules.dimensions!)).toBe(false);
  });

  it('enforces fixed boardSize >= 15 on every 4D-capable level, externalPressures <= 2 outside 5-5, and clean Practice 1-4D', () => {
    for (const level of LEVELS) {
      const p = level.rules.dimensions!;
      if (canReach4D(p, Boolean(level.rules.shadingSurge))) expect(level.rules.boardSize).toBeGreaterThanOrEqual(15);
      else if (peakDimensionsOf(p) === 3) expect(level.rules.boardSize).toBeGreaterThanOrEqual(12);
      expect(externalPressuresOf(level).length).toBeLessThanOrEqual(isFinaleLevel(level) ? 3 : MAX_EXTERNAL_PRESSURES);
    }
    for (const finaleId of FINALE_LEVEL_IDS) expect(externalPressuresOf(getLevel(finaleId)).length).toBe(3);

    expect(PRACTICE_LEVELS.map(l => l.id)).toEqual(['1-4D']);
    const practice = getLevel('1-4D');
    expect(practice.rules.dimensions).toBeUndefined();
    expect(resolvePracticeLevel(practice, createSaveBefore('1-5')).rules.attributes).toEqual(['shape', 'color']);
    expect(resolvePracticeLevel(practice, createSaveBefore('2-1')).rules.attributes).toEqual(['shape', 'color', 'number']);
  });

  it('satisfies monotonic campaign HP curve validation across Worlds 1–5', () => {
    expect(validateCampaignHpCurve(LEVELS).violations).toEqual([]);
  });

  it('runs live combat smoke checks for 1-5 Blue Bolts, 3-1 Shading + Number Surge, and 5-5 Hydra Head transitions', () => {
    const run15 = createRun(getLevel('1-5'), createSaveBefore('1-5'), { seed: 15 });
    expect(run15.attributes).toEqual(['number']);
    expect(run15.board).toHaveLength(12);
    expect(run15.board.every(c => c.shape === 'squiggle' && c.color === 'green' && c.shading === 'solid')).toBe(true);

    const run31 = createRun(getLevel('3-1'), createSaveBefore('3-1'), { seed: 31 });
    expect(run31.attributes).toEqual(['shading']);
    expect(run31.board).toHaveLength(15);
    expect(run31.board.every(c => c.shape === 'oval' && c.color === 'red' && c.number === 1)).toBe(true);
    expect(run31.surge).not.toBeNull();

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
    const seen1D = new Set<DimensionTrait>();
    const seen2D = new Set<string>();
    const seen3D = new Set<string>();
    let sawConditionalEliteGate = false;

    for (let seed = 1; seed <= 30; seed++) {
      const rng = createRng(seed * 997);
      const sk0 = generateSpireEncounter({ act: 1, row: seed % 3, kind: 'skirmish', ascension: 0, rng, id: `sk0-${seed}` });
      expect(sk0.dimensions!.start).toHaveLength(1);
      expect(peakDimensionsOf(sk0.dimensions!, sk0.shadingSurge)).toBe(3);
      expect(sk0.boardSize).toBe(12);
      seen1D.add(sk0.dimensions!.start[0]);

      const sk4 = generateSpireEncounter({ act: 1, row: 4 + (seed % 2), kind: 'skirmish', ascension: 0, rng, id: `sk4-${seed}` });
      expect(sk4.dimensions!.start).toHaveLength(2);
      expect(sk4.dimensions!.surge).toBeDefined();
      expect(canReach4D(sk4.dimensions!, sk4.shadingSurge)).toBe(true);
      expect(sk4.boardSize).toBe(15);
      seen2D.add([...sk4.dimensions!.start].sort().join('+'));

      const a1Boss = generateSpireEncounter({ act: 1, row: 8, kind: 'boss', ascension: 0, rng, id: `b1-${seed}` });
      const a2Elite = generateSpireEncounter({ act: 2, row: 4, kind: 'elite', ascension: 0, rng, id: `e2-${seed}` });
      const a3Sk = generateSpireEncounter({ act: 3, row: 2, kind: 'skirmish', ascension: 0, rng, id: `s3-${seed}` });
      for (const enc of [a1Boss, a2Elite, a3Sk]) {
        expect(enc.dimensions!.start).toHaveLength(3);
        expect(peakPermanentDimensions(enc.dimensions!)).toBe(4);
        expect(enc.boardSize).toBe(15);
        seen3D.add([...enc.dimensions!.start].sort().join('+'));
      }
      if (hasConditionalGate(a2Elite.dimensions!)) {
        sawConditionalEliteGate = true;
        expect(a2Elite.dimensions!.steps[0].gate!.fallbackSec).toBeGreaterThan(0);
      }
    }

    expect(seen1D.size).toBe(4);
    expect(seen2D.size).toBeGreaterThanOrEqual(4);
    expect(seen3D.size).toBe(4);
    expect(sawConditionalEliteGate).toBe(true);

    const openerNames = new Set(ACT1_ROW0_OPENER_POOL.map(canonicalLevelEnemyName));
    for (let seed = 1; seed <= 20; seed++) {
      const b1 = generateSpireEncounter({ act: 1, row: 0, kind: 'skirmish', ascension: 0, rng: createRng(seed * 313), id: `b1-open-${seed}` });
      expect(openerNames.has(b1.name)).toBe(true);
      expect(b1.timer).toBeLessThanOrEqual(90);
      expect(b1.dimensions!.start).toHaveLength(1);
      expect(b1.dimensions!.steps).toHaveLength(2);
      expect(b1.dimensions!.steps[1].atSec).toBeGreaterThanOrEqual(45);
    }

    const enc = generateSpireEncounter({ act: 1, row: 0, kind: 'skirmish', ascension: 0, rng: createRng(777), id: 'bridge-probe' });
    const level = spireEncounterToLevel(createSpireRun('Orange Tabby', 0, 777), enc);
    expect(level.rules.dimensions).toEqual(enc.dimensions);
    expect(level.foes[0].dimensions).toBeUndefined();
    expect(createRun(level, createNewSave(), { seed: 777 }).attributes).toEqual([...enc.dimensions!.start]);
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
          expect(expectedSpireEncounterBudget({ act: act + 1, row: 0, kind: 'skirmish', ascension: 0 }).hp).toBeGreaterThan(boss.hp);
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

    for (const act of [50, 100, 999]) {
      const r6 = expectedSpireEncounterBudget({ act, row: 6, kind: 'skirmish', ascension: MAX_ASCENSION });
      const elite = expectedSpireEncounterBudget({ act, row: 6, kind: 'elite', ascension: MAX_ASCENSION });
      const boss = expectedSpireEncounterBudget({ act, row: 8, kind: 'boss', ascension: MAX_ASCENSION });
      expect(boss.hp).toBeGreaterThan(elite.hp);
      expect(elite.hp).toBeGreaterThan(r6.hp);
      expect(scaleFoeHpForParty(boss.hp, 8)).toBeLessThanOrEqual(COOP_MAX_BOSS_HP);
    }
  });
});
