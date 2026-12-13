/**
 * Formal Implicit Invariants — Minimal Counterexample Witnesses on `origin/main`
 *
 * Each test in this file is a minimal, deterministic reproduction witness for a
 * REAL implicit-invariant violation discovered on unmodified `origin/main` and
 * reported to `@coordinator` (see `docs/verification/implicit-invariants-report.md`
 * and `npx tsx scripts/verify-invariants.ts`).
 *
 * Policy:
 *  - Per Pillar 4 ownership rules, `prover` does not modify production `src/` or
 *    `workers/` files before coordinated integration.
 *  - Rather than weakening invariants or leaving unannounced broken Jest suites,
 *    these witnesses assert the exact minimal counterexample trace so every bug is
 *    machine-verified and regression-tracked.
 *  - When each root cause is fixed on the integration branch, flip the matching
 *    witness to assert the strengthened invariant (and run
 *    `npx tsx scripts/verify-invariants.ts --strict` until it exits 0).
 */
import type { AttributeName, Card } from '@/types';
import { ATTRIBUTE_VALUES, createDeck, isValidCombination } from '@/utils/gameUtils';
import { DEFAULT_EFFECT_CAPS, DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import { processWeaponEffects } from '@/utils/weaponEffects';
import { migrateFighterNumberRecord } from '@/utils/fighterMigration';
import { sampleJumpArcY } from '@/utils/motion';
import { allSets, hasAnySet } from '@/adventure/engine/sets';
import { boardVariety, kindsOfSet } from '@/adventure/engine/dealer';
import { createRng } from '@/adventure/engine/rng';
import {
  begin,
  ensureBoardHasSet,
  foldSetRuleDamage,
  redeal,
  refill,
  shrinkBoard,
} from '@/adventure/engine/fight';
import type { SetDamageFold } from '@/adventure/engine/fight';
import { createRun, runReducer } from '@/adventure/engine/run';
import { inflateAction } from '@/adventure/engine/replay';
import { adaptParryRequirement, resolveParryOnSet, setMatchesCounter } from '@/adventure/engine/parry';
import { FX_BUDGET, scriptFor } from '@/adventure/fx/script';
import { getLevel } from '@/adventure/data/levels';
import { createNewSave, isBiomeOpen, totalStarsEarned } from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import { hydrateSpireMeta, hydrateSpireRun } from '@/spire/save';
import { makeSoftClipCurve } from '@/audio/chip';
import type { LevelDef, ParrySpec, RunEvent } from '@/adventure/types';

const ATTRS_2D: AttributeName[] = ['shape', 'color'];
const ATTRS_3D: AttributeName[] = ['shape', 'color', 'number'];

describe('Confirmed Live Counterexamples on origin/main (Repro Witnesses)', () => {
  // ── P0 ────────────────────────────────────────────────────────────────────
  it('[P0] INV-016: COOP_FORCE_DEFEAT(out_of_moves) turns defeat into status="won" on 1-2 with full boss HP', () => {
    const save = createNewSave();
    const run = createRun(getLevel('1-2'), save, { seed: 7, overrides: { isCoop: true } });
    const after = runReducer(run, { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
    // Counterexample witness: run.ts:4240-4245 checks only starRule.kind !== 'goals',
    // omitting mainObjective.kind === 'defeat' and levelChallengesOf(level).length > 0.
    expect(after.foeHp).toBe(run.foeMaxHp);
    expect(after.status).toBe('won');
  });

  // ── P1 ────────────────────────────────────────────────────────────────────
  it('[P1] INV-008: refill() sculptRefillCards overwrites Clarity Lens (d.simplified) after dress()', () => {
    const run = createRun(getLevel('2-1'), createNewSave(), { seed: 77 });
    const d = begin(run, { autoSet: () => false, burnPending: () => 0 });
    d.simplified = { attribute: 'color', value: 'red', remainingMs: 10000 };
    d.board = d.board.map(c => ({ ...c, color: 'red' }));
    d.refillBias = { scope: 'next_refill', bias: { triColorHolo: true } };
    refill(d, [0, 1, 2]);
    const nonRed = d.board.filter(c => c.color !== 'red');
    expect(nonRed.length).toBeGreaterThan(0);
  });

  it('[P1] INV-010: runReducer(TICK) accepts negative/NaN/Infinity ms and corrupts clocks', () => {
    const base = createRun(getLevel('2-1'), createNewSave(), { seed: 1 });
    expect(runReducer(base, { type: 'TICK', ms: -5000 }).realElapsedMs).toBeLessThan(0);
    expect(Number.isNaN(runReducer(base, { type: 'TICK', ms: Number.NaN }).realElapsedMs)).toBe(true);
    expect(Number.isFinite(runReducer(base, { type: 'TICK', ms: Number.POSITIVE_INFINITY }).elapsedMs)).toBe(
      false
    );
  });

  it('[P1] INV-011: runReducer(MATCH) accepts invalid non-Sets, duplicate card refs, and empty []', () => {
    const s0 = createRun(getLevel('2-1'), createNewSave(), { seed: 42 });
    let nonSet: Card[] | null = null;
    outer: for (let i = 0; i < s0.board.length; i++) {
      for (let j = i + 1; j < s0.board.length; j++) {
        for (let k = j + 1; k < s0.board.length; k++) {
          const triple = [s0.board[i], s0.board[j], s0.board[k]];
          if (!isValidCombination(triple, s0.attributes).isValid) {
            nonSet = triple;
            break outer;
          }
        }
      }
    }
    expect(nonSet).not.toBeNull();
    expect(runReducer(s0, { type: 'MATCH', cards: nonSet!, resolveWeapons: true }).totalDamage).toBeGreaterThan(0);
    expect(
      runReducer(s0, { type: 'MATCH', cards: [s0.board[0], s0.board[0], s0.board[0]], resolveWeapons: true })
        .totalDamage
    ).toBeGreaterThan(0);
    expect(runReducer(s0, { type: 'MATCH', cards: [], resolveWeapons: true }).matches).toBe(1);
  });

  it('[P1] INV-019: Counter-Parry all_different is mathematically unsolvable while Clarity Lens (d.simplified) is active', () => {
    const run = createRun(getLevel('2-10'), createNewSave(), { seed: 42 });
    const d = begin(run, { autoSet: () => false, burnPending: () => 0 });
    d.simplified = { attribute: 'color', value: 'red', remainingMs: 10000 };
    d.board = d.board.map(c => ({ ...c, color: 'red' }));
    const effectiveReq = adaptParryRequirement({ kind: 'all_different' }, d.attributes, {});
    const boardSets = allSets(d.board, d.attributes);
    expect(boardSets.length).toBeGreaterThan(0);
    const matching = boardSets.filter(s => setMatchesCounter(s, d.attributes, effectiveReq));
    expect(matching).toHaveLength(0);
  });

  it('[FIXED] INV-031: migrateFighterNumberRecord is prototype-safe for Object.prototype keys via hasOwn', () => {
    const sumRes = migrateFighterNumberRecord({ toString: 3 }, 'sum') as unknown as Record<string, unknown>;
    expect(sumRes.toString).toBe(3);
    const maxRes = migrateFighterNumberRecord({ valueOf: 5 }, 'max') as unknown as Record<string, unknown>;
    expect(maxRes.valueOf).toBe(5);
  });

  it('[P1] INV-032: hydrateSpireMeta & hydrateSpireRun pass through unsanitized corrupted JSON fields', () => {
    const meta = hydrateSpireMeta({
      version: 1,
      totalRuns: 'not-a-number',
      victories: -5,
      highestAscensionUnlocked: 9999,
      bestFloor: Number.NaN,
      dailyStreak: 10,
      bestDailyStreak: 2,
      fighterWins: { toString: 3 },
    } as unknown);
    expect(meta).not.toBeNull();
    expect(meta!.totalRuns as unknown).toBe('not-a-number');
    expect(meta!.victories).toBe(-5);
    expect(meta!.highestAscensionUnlocked).toBe(9999);
    expect(Number.isNaN(meta!.bestFloor)).toBe(true);
    expect(meta!.dailyStreak ?? 0).toBeGreaterThan(meta!.bestDailyStreak ?? 0);

    const run = hydrateSpireRun({
      version: 1,
      fighter: 'Corgi',
      map: { nodes: [] },
    } as unknown);
    expect(run).not.toBeNull();
    expect((run as unknown as Record<string, unknown>).weapons).toBeUndefined();
  });

  // ── P2 ────────────────────────────────────────────────────────────────────
  it('[P2] INV-005: boardVariety().kinds exceeds kindsOfSet(attrs) on 2D multi-copy boards', () => {
    const base = createDeck(ATTRS_2D);
    const board = [
      base[0],
      { ...base[0], id: `${base[0].id}-copy1` },
      { ...base[0], id: `${base[0].id}-copy2` },
      ...base.slice(1),
    ];
    expect(boardVariety(board, ATTRS_2D).kinds).toBeGreaterThan(kindsOfSet(ATTRS_2D));
  });

  it('[P2] INV-009 & INV-048: placeTargetedCard clobbers TraitLocks.shading and ensureBoardHasSet ignores banishColors', () => {
    const baseLvl = getLevel('1-2');
    const lockedLvl: LevelDef = {
      ...baseLvl,
      rules: {
        ...baseLvl.rules,
        attributes: ['shape', 'color'],
        dimensions: { start: ['shape', 'color'], locks: { shading: 'striped' }, steps: [] },
      },
    };
    const d1 = begin(createRun(lockedLvl, createNewSave(), { seed: 99 }), {
      autoSet: () => false,
      burnPending: () => 0,
    });
    const cap2: [Card['shape'], Card['color']][] = [
      ['oval', 'red'],
      ['oval', 'green'],
      ['squiggle', 'red'],
      ['squiggle', 'green'],
    ];
    const cand1 = d1.board.map((c, i) =>
      i < 4
        ? { ...c, shape: cap2[i][0], color: cap2[i][1], shading: 'striped' as const, isDud: false }
        : { ...c, shading: 'striped' as const, isDud: true }
    );
    ensureBoardHasSet(d1, cand1, [4], { skipFoeDrawEffects: true });
    expect(cand1[4].shading).toBe('solid');

    // INV-048: banishColors ignored
    const d2 = begin(createRun(baseLvl, createNewSave(), { seed: 21 }), {
      autoSet: () => false,
      burnPending: () => 0,
    });
    d2.refillBias = { scope: 'next_refill', bias: { banishColors: ['purple'] } };
    let spawnedBanished = false;
    for (let s = 1; s <= 10; s++) {
      d2._rng = createRng(s);
      const cand2 = d2.board.map((c, i) =>
        i < 4
          ? { ...c, shape: cap2[i][0], color: cap2[i][1], isDud: false }
          : { ...c, color: 'red' as const, isDud: true }
      );
      ensureBoardHasSet(d2, cand2, [4], { skipFoeDrawEffects: true });
      if (cand2[4].color === 'purple') {
        spawnedBanished = true;
        break;
      }
    }
    expect(spawnedBanished).toBe(true);
  });

  it('[P2] INV-013: card_revealed flip beats exceed FX_BUDGET.maxBoardSettleMs (450ms)', () => {
    const dummy = createDeck(ATTRS_3D)[0];
    const events: RunEvent[] = [
      { id: 1, type: 'hit', amount: 42, slots: [0, 1, 2], cards: [dummy, dummy, dummy] },
      { id: 2, type: 'blast', amount: 12, slots: [3], cards: [dummy] },
      { id: 3, type: 'card_revealed', slots: [5], cards: [dummy] },
    ];
    const sc = scriptFor(events, {
      weapons: [{ id: 'blast-powder', name: 'Blast Powder' }],
      gridMs: 160,
      skipCutIn: true,
    });
    let maxFlipSettle = 0;
    for (const seg of sc.segments) {
      if (seg.kind !== 'beats') continue;
      for (const b of seg.beats) {
        if (b.row.board === 'flip') {
          maxFlipSettle = Math.max(
            maxFlipSettle,
            b.at + FX_BUDGET.ghostBreakMs.flip + FX_BUDGET.ghostSlackMs
          );
        }
      }
    }
    expect(maxFlipSettle).toBeGreaterThan(FX_BUDGET.maxBoardSettleMs);
  });

  it('[P2] INV-014: foldSetRuleDamage bypasses opening tutorial HP floor', () => {
    const run = createRun(getLevel('1-1'), createNewSave(), {
      seed: 42,
      overrides: { forceOpeningTutorial: true },
    });
    const d = begin(run, { autoSet: () => false, burnPending: () => 0 });
    d._setFold = {
      setCtx: {
        cards: d.board.slice(0, 3),
        slots: [0, 1, 2],
        attrs: d.attributes,
      } as unknown as SetDamageFold['setCtx'],
      baseFlat: 6,
      totalMult: 1,
      dealtSoFar: 6,
      hpBeforeSet: d.foeHp,
      overkillCredited: 0,
      primaryEventId: 0,
      primaryLineIdx: 0,
      isPrimary: true,
      inAutoSet: false,
    };
    foldSetRuleDamage(d, 500, { label: 'Fold Witness' });
    expect(d.foeHp).toBe(0);
  });

  it('[P2] INV-017: FightRecorder inflateAction corrupts arbitrary strings matching "@b<idx>"', () => {
    const s = createRun(getLevel('2-1'), createNewSave(), { seed: 42 });
    const inflated = inflateAction(
      { type: 'COOP_RECEIVE_GIFT', gift: 'heal', fromName: '@b0' } as unknown as Parameters<
        typeof inflateAction
      >[0],
      s
    ) as unknown as { fromName: string };
    expect(inflated.fromName).toBe(s.board[0].id);
    expect(inflated.fromName).not.toBe('@b0');
  });

  it('[P2] INV-018: TICK(20000) diverges from 20×TICK(1000) due to dropped phase overshoot in tickParry', () => {
    const lvl = getLevel('2-10');
    const save = createNewSave();
    const sBig = runReducer(createRun(lvl, save, { seed: 314 }), { type: 'TICK', ms: 20000 });
    let sSmall = createRun(lvl, save, { seed: 314 });
    for (let i = 0; i < 20; i++) {
      sSmall = runReducer(sSmall, { type: 'TICK', ms: 1000 });
    }
    expect(sBig.parry?.msLeft).not.toBe(sSmall.parry?.msLeft);
  });

  it('[P2] INV-020: shrinkBoard ignores d.replacing when checking hasAnySet & redeal leaks timeBombIds', () => {
    const run = createRun(getLevel('1-2'), createNewSave(), { seed: 11 });
    const d1 = begin(run, { autoSet: () => false, burnPending: () => 0 });
    const bombId = d1.board[0].id;
    d1.board[0] = { ...d1.board[0], hasCountdown: true, countdownTimer: 10 };
    d1.timeBombIds = [bombId];
    redeal(d1);
    expect(d1.timeBombIds.includes(bombId)).toBe(true);

    // shrinkBoard counting d.replacing cards as part of a live Set
    const d2 = begin(run, { autoSet: () => false, burnPending: () => 0 });
    const cap2: [Card['shape'], Card['color']][] = [
      ['oval', 'red'],
      ['oval', 'green'],
      ['squiggle', 'red'],
      ['squiggle', 'green'],
    ];
    d2.board = d2.board.slice(0, 7).map((c, i) => {
      if (i < 4) return { ...c, shape: cap2[i][0], color: cap2[i][1] };
      if (i === 4) return { ...c, shape: 'diamond', color: 'purple' }; // completes Set with [0,3]
      return { ...c, shape: 'oval', color: 'red' };
    });
    // Mark slots 4 and 5 as replacing -> only [0,1,2,3] (a 2D cap set) are live, plus slot 6 (dup of 0)
    d2.replacing = [d2.board[4].id, d2.board[5].id];
    shrinkBoard(d2, 6);
    const live = d2.board.filter(c => !d2.replacing.includes(c.id));
    expect(hasAnySet(live, d2.attributes)).toBe(false);
  });

  it('[P2] INV-022: processWeaponEffects returns cards simultaneously in explosiveCards and fireCards', () => {
    const board = createDeck(ATTRS_3D).slice(0, 12);
    const matched = allSets(board, ATTRS_3D)[0];
    const stats = {
      ...DEFAULT_PLAYER_STATS,
      explosionChance: 55,
      fireSpreadChance: 55,
      effectCaps: { ...DEFAULT_EFFECT_CAPS },
    };
    const fx = processWeaponEffects(board, matched, stats, [], ATTRS_3D, false, undefined, () => 0);
    const destroyedIds = new Set(fx.explosiveCards.map(c => c.id));
    const overlap = fx.fireCards.filter(c => destroyedIds.has(c.id));
    expect(overlap.length).toBeGreaterThan(0);
  });

  it('[P2] INV-030: sanitizeStarsRecord permits phantom levelIds up to 25 stars each, bypassing World 5 gate', () => {
    const phantom = hydrateAdventureSave({
      version: 1,
      stars: { 'phantom-1': 25, 'phantom-2': 25, 'phantom-3': 25, 'phantom-4': 25, 'phantom-5': 25 },
    });
    expect(phantom).not.toBeNull();
    expect(totalStarsEarned(phantom!)).toBe(125);
    expect(isBiomeOpen(phantom!, 'summit')).toBe(true);
  });

  it('[P2] INV-044: makeSoftClipCurve emits NaN for samples=1 or amount=0', () => {
    expect(Number.isNaN(makeSoftClipCurve(1)[0])).toBe(true);
    expect(Number.isNaN(makeSoftClipCurve(16, 0)[0])).toBe(true);
  });

  it('[P2] INV-047: sampleJumpArcY has jump discontinuity when apexT < 0.05 and returns -0 at t=0', () => {
    const left = sampleJumpArcY(0.02, 100, 0.02);
    const right = sampleJumpArcY(0.020001, 100, 0.02);
    expect(Math.abs(left - right)).toBeGreaterThan(30);
    expect(Object.is(sampleJumpArcY(0, 100), -0)).toBe(true);
  });

  it('[P2] INV-049: resolveParryOnSet stalls boss windup indefinitely without capping stallsUsed', () => {
    const run = createRun(getLevel('2-10'), createNewSave(), { seed: 42 });
    const d = begin(run, { autoSet: () => false, burnPending: () => 0 });
    const spec: ParrySpec = {
      attackName: 'Witness Slam',
      icon: 'lorc/sword-clash',
      cooldownMs: 8000,
      windupMs: 10000,
      perfectWindowMs: 2000,
      counter: { kind: 'all_different' },
      alternateCounter: { kind: 'same_number' },
      staggerMs: 0,
      penalty: 'heart',
    };
    d.simplified = { attribute: 'color', value: 'red', remainingMs: 60000 };
    d.board = d.board.map(c => ({ ...c, color: 'red' }));
    d.parry = {
      spec,
      phase: 'windup',
      msLeft: 4000,
      durationMs: 10000,
      effectivePerfectWindowMs: 2000,
      warned: false,
      stallsUsed: 0,
      parries: 0,
      perfectParries: 0,
    };
    const anySet = allSets(d.board, d.attributes)[0];
    let stalls = 0;
    for (let i = 0; i < 12; i++) {
      if (resolveParryOnSet(d, anySet, false).kind === 'stalled') stalls++;
    }
    expect(stalls).toBe(12);
    expect(d.parry?.stallsUsed).toBe(12);
    expect(d.parry?.msLeft).toBe(10000);
  });
});

// Keep ATTRIBUTE_VALUES referenced cleanly if needed by TS strict checks
void ATTRIBUTE_VALUES;
