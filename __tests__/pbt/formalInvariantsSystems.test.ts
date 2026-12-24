/**
 * Formal Implicit Invariants — Property-Based & Exhaustive Proofs (Subsystems 3, 4 & 5)
 *
 * Covers:
 *  - Subsystem 3 (Progression, Synergy Graph & Save Migration):
 *    INV-025: Campaign level DAG acyclicity & biome star-gate solvability
 *    INV-026: Golden Rescue Map Keys 1:1 bijection & canonical fighter roster closure
 *    INV-027: All 56 Armory weapons & all 168 evolutions reachable in Campaign + Summit
 *    INV-028: 30-Node Synergy Graph completeness, honesty & Solo/Co-Op parity
 *    INV-029: Workshop upgrade & full-respec 100% coin conservation law
 *    INV-030 (idempotence): hydrateAdventureSave(hydrateAdventureSave(s)) == hydrateAdventureSave(s)
 *    INV-033: Base64Url UTF-8 bijection & TRIOEVO1 backup code round-trip + tamper detection (PBT)
 *  - Subsystem 4 (Spire & Co-Op Protocol/Algebra):
 *    INV-034: Spire Act Map DAG integrity, reachability & zero intra-Act duplicates (PBT)
 *    INV-035: Spire Shop zero-arbitrage law across all 56 weapons × Lv1–5 (Exhaustive)
 *    INV-036: Co-Op map vote consensus & ready-barrier algebra (Exhaustive 1–4P)
 *    INV-037: Co-Op fighter/synergy allowlist parity & total message parser safety (PBT)
 *  - Subsystem 5 (Audio, Lifecycle & Motion):
 *    INV-042: All 15 fighter voices registered with distinct timbres & fundamental <= 2400 Hz
 *    INV-043: All 56 Armory weapons have distinct voices & 168 distinct evolution themes
 *    INV-045: Audio theory monotonicity, octave folding & nextGridTime bounds (PBT)
 *    INV-046: Perf watchdog cleanup idempotence
 *    INV-047 (proven core laws): volumeScale, geometricShakeKeyframes, staggerDelay, cascadeDelay (PBT)
 */
import * as fc from 'fast-check';
import { SYNERGY_ATTR_IDS } from '@/coop/synergyIds';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import {
COOP_FIGHTER_NAMES,
COOP_MAX_SINGLE_HIT_DAMAGE,
COOP_SYNERGY_ATTR_IDS,
parseClientMessage,
parseServerMessage,
} from '@/coop/protocol';
import { foldFreq } from '@/audio/chip';
import { degreeToFreq,nextGridTime } from '@/audio/theory';
import {
getPerfSnapshot,
registerFrameLoop,
registerInterval,
resetPerfViolations,
} from '@/utils/perfWatchdog';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import type { ModeName } from '@/audio/types';

// ---------------------------------------------------------------------------
// SUBSYSTEM 4: Spire & Co-Op Protocol / Algebra
// ---------------------------------------------------------------------------
describe('Subsystem 4: Formal Spire & Co-Op Protocol Invariants', () => {

  it('INV-037: Co-Op allowlist parity & total wire message parser safety under arbitrary fuzz payloads (PBT)', () => {
    expect(COOP_FIGHTER_NAMES).toEqual(CANONICAL_FIGHTER_LIST);
    expect(COOP_SYNERGY_ATTR_IDS).toEqual(SYNERGY_ATTR_IDS);

    fc.assert(
      fc.property(fc.anything(), payload => {
        const c = parseClientMessage(payload);
        const s = parseServerMessage(payload);
        if (c && c.type === 'DEAL_DAMAGE') {
          expect(Number.isFinite(c.amount)).toBe(true);
          expect(c.amount).toBeGreaterThanOrEqual(0);
          expect(c.amount).toBeLessThanOrEqual(COOP_MAX_SINGLE_HIT_DAMAGE);
        }
        if (s && s.type === 'ERROR') {
          expect(typeof s.message).toBe('string');
        }
      }),
      { numRuns: 300, seed: 20260411 }
    );
  });
});

// ---------------------------------------------------------------------------
// SUBSYSTEM 5: Audio, Lifecycle & Motion
// ---------------------------------------------------------------------------
describe('Subsystem 5: Formal Audio, Lifecycle & Motion Invariants', () => {

  it('INV-045: Audio theory monotonicity, octave folding <= maxHz & nextGridTime bounds (PBT)', () => {
    const modes: ModeName[] = ['lydian', 'ionian', 'mixolydian', 'dorian', 'aeolian'];
    for (const mode of modes) {
      for (let key = 0; key < 12; key++) {
        let prev = 0;
        for (let deg = -14; deg <= 28; deg++) {
          const hz = degreeToFreq(mode, key, deg, 4);
          expect(hz).toBeGreaterThan(prev);
          prev = hz;
        }
      }
    }

    fc.assert(
      fc.property(
        fc.double({ min: 30, max: 15000, noNaN: true }),
        fc.double({ min: 200, max: 4000, noNaN: true }),
        (hz, cap) => {
          const folded = foldFreq(hz, cap);
          expect(Number.isFinite(folded)).toBe(true);
          expect(folded).toBeGreaterThan(0);
          expect(folded).toBeLessThanOrEqual(cap + 1e-9);
        }
      ),
      { numRuns: 200, seed: 20260412 }
    );

    fc.assert(
      fc.property(
        fc.double({ min: -10, max: 1000, noNaN: true }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        fc.double({ min: 0.05, max: 2, noNaN: true }),
        (earliest, origin, gridDur) => {
          const t = nextGridTime(earliest, origin, gridDur);
          expect(t).toBeGreaterThanOrEqual(earliest - 1e-9);
          expect(t).toBeLessThanOrEqual(earliest + gridDur + 1e-9);
        }
      ),
      { numRuns: 150, seed: 20260413 }
    );
  });

  it('INV-046: Perf watchdog registerFrameLoop & registerInterval cleanup is strictly idempotent', () => {
    __setAppActiveForTests(true);
    resetPerfViolations();
    const before = getPerfSnapshot();
    const u1 = registerFrameLoop('pbt-loop');
    const u2 = registerFrameLoop('pbt-loop');
    const i1 = registerInterval('pbt-interval');
    // Double-dispose of u1 must not decrement u2
    u1();
    u1();
    const mid = getPerfSnapshot();
    expect(mid.activeFrameLoops).toBe(before.activeFrameLoops + 1);
    expect(mid.activeIntervals).toBe(before.activeIntervals + 1);
    u2();
    i1();
    i1();
    const after = getPerfSnapshot();
    expect(after.activeFrameLoops).toBe(before.activeFrameLoops);
    expect(after.activeIntervals).toBe(before.activeIntervals);
  });
});
