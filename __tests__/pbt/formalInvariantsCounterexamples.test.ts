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
import type { AttributeName } from '@/types';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';

import { sampleJumpArcY } from '@/utils/motion';
import { makeSoftClipCurve } from '@/audio/chip';

const ATTRS_2D: AttributeName[] = ['shape', 'color'];
const ATTRS_3D: AttributeName[] = ['shape', 'color', 'number'];

describe('Confirmed Live Counterexamples on origin/main (Repro Witnesses)', () => {

  it('[FIXED] INV-044: makeSoftClipCurve handles samples=1 and amount=0 without NaN', () => {
    expect(Number.isNaN(makeSoftClipCurve(1)[0])).toBe(false);
    expect(Number.isNaN(makeSoftClipCurve(16, 0)[0])).toBe(false);
  });

  it('[FIXED] INV-047: sampleJumpArcY is continuous for extreme apexT and avoids -0 at t=0,1', () => {
    const left = sampleJumpArcY(0.02, 100, 0.02);
    const right = sampleJumpArcY(0.020001, 100, 0.02);
    expect(Math.abs(left - right)).toBeLessThan(1);
    expect(Object.is(sampleJumpArcY(0, 100), -0)).toBe(false);
    expect(Object.is(sampleJumpArcY(1, 100), -0)).toBe(false);
  });
});

// Keep ATTRIBUTE_VALUES referenced cleanly if needed by TS strict checks
void ATTRIBUTE_VALUES;
