# Motion Review: `blast-on-board` (Domino Pop Cascade)

- **Area:** Blast Powder multi-card board explosions (Dopamine Max Web + Native GPU worklet + Classic fallback + Band audio pop chain)
- **Shots:** `fx-blast-cascade` (7 touching cards around a matched all-Circle center column `[1, 4, 7]` → clockwise wave `[0, 3, 6, 10, 8, 5, 2]`), `fx:blast` (4-card standalone blast)
- **Date:** 2026-12-16

## Baseline (`before` @ `eea4dd90+`)

**Scores (Responsiveness / Timing / Weight / Follow-through / Clarity / Cohesion / Reduced):** `8 / 6 / 5 / 4 / 4 / 7 / 5`

**What the frames showed:**
1. **Simultaneous flat wall:** All 7 touching cards mounted, shattered, and stamped on the exact same frame (`f15`), reading as one uniform brick instead of an energetic domino wave.
2. **Stale bomb medallion cover-up:** `WeaponIconStamp.web.tsx` inflated `over-particles` duration to `920 ms` (`57f`, `f15 → f74`), leaving 7 opaque bomb medallions sitting on top of fresh playable cards for nearly half a second after the explosion ended at `f44`.
3. **No cascade spread headroom:** `blast.at = 250 ms` (`f15`) consumed almost the entire `FX_BUDGET.maxBoardSettleMs (450 ms)` before any stagger could run, and `/dev/fx` did not wire `onSegment` for sound-cue frame verification.

## Brief

- **Feeling:** Magical, brisk "pop, pop, pop, pop, POP!" domino flow that ripples around every touching card without slowing down the game.
- **Spatial path:** `orderExplosionWaveIndices` walks contiguous orthogonally-adjacent touching cards (starting top-leftmost, greedy nearest-neighbor) so the eye follows a smooth loop around the matched Circle Set instead of teleporting across the board.
- **Timing budget:** Strictly inside `FX_BUDGET.maxBoardSettleMs (450 ms)` and `FX_BUDGET.maxCascadeMs (650 ms)`. Accelerating cadence (`BLAST_POP`: `firstGapMs: 36`, `shrink: 0.88`, `minGapMs: 20`, `maxSpreadMs: 160`, compressed to `28 ms` when a `card_revealed` flip follows).
- **Audio lock:** Single braided paper fuse ignites Card 0 (`blast`), followed by ascending column-panned percussive `blastPop` cues locked to each card's shatter beat, culminating in a warm brass boom on the final pop.

## Variants Considered

1. **Uniform linear stagger (`30 ms × i`):** Felt mechanical and exceeded `FX_BUDGET.maxBoardSettleMs` at 7–8 touching cards.
2. **Simultaneous shatter + staggered particles only:** Kept cards snapping open together; failed the physical domino-pop feel.
3. **Full-stack accelerating domino wave (chosen):** `script.ts` computes bounded accelerating `slotDelays` -> `useFightFx` staggers per-card ghost shatters -> `DopamineMaxLayer` emits per-card sub-bursts (`burstLeadMs: 48 ms`, `stampMs: 175 ms`, `signatureTtlMs: 190 / 240 ms`) + single belt fuse on Card 0 + ripple homing embers -> `band.ts` plays frame-locked ascending column-panned `blastPop` chain -> Native `DopamineCanvas` honors negative `ageMs` pre-spawn delays on the UI-thread worklet -> Classic `FxStage` passes `slotDelays` to `<Explosion>`.

## Rounds

### Round 1 (`r1`)
- **Changes:** Added `BLAST_POP` (`stampMs: 250`, `maxSpreadMs: 160`, `burstLeadMs: 48`), `slotDelays` in `script.ts`, per-ghost staggering in `useFightFx.ts`, staggered sub-bursts & stamps in `DopamineMaxLayer.tsx`, native worklet delay support in `DopamineCanvas.tsx`, classic `<Explosion>` stagger in `FxStage.tsx`, ascending column-panned `blastPop` chain in `band.ts`/`fightAudio.ts`, and `onSegment` wiring in `/dev/fx`.
- **Measured (`r1`):**
  - Ghost shatters staggered cleanly clockwise: mounts `f7 → f10 → f12 → f13 → f15 → f16 → f17`, all unmounted by `f29` (`464 ms`).
  - Sound cues locked sub-frame: `blast` `f7.6`, `blastPop` `f9.8, f11.8, f13.5, f15, f16.3, f17.6`.
  - Bomb medallion linger slashed from `920 ms` (`f74`) to `256 ms` (`f33`).
- **Two defects spotted on `strip-blast.png`:**
  1. `stampMs: 250 ms` (`15.6f`) > `maxSpreadMs: 160 ms` (`10f`), so all 7 bombs briefly sat on the board simultaneously around `f17–f21`.
  2. The last two `blast-crater` starburst signatures (`rawSigTtl ~ 400 ms`) stayed bright over fresh playable cards until `f39` (`624 ms`), `160 ms` after the board unlocked at `f30`.

### Round 2 (`r2` — shipped)
- **Changes:** Tightened `BLAST_POP.stampMs` to `175 ms` (`~11f`) and added `BLAST_POP.signatureTtlMs: 190` / `finaleSignatureTtlMs: 240` wired via optional `DopamineBurstPayload.signatureTtlMs` into `particleEngine.ts`.
- **Measured (`r2`):**
  - Clockwise ghost shatters: `f7 → f10 → f12 → f13 → f15 → f16 → f17`, unmounts `f19 → f21 → f23 → f25 → f26 → f27 → f29`.
  - Rolling bomb wave: Card 0 clears at `f18` right as Card 6 pops in at `f17` (only 3–4 bombs visible simultaneously like a running fuse); all 7 bombs clear completely by `f28` (`448 ms`), zero `HARD-STOP` hints.
  - Finale starburst finishes fading cleanly by `f34` (`544 ms`), leaving zero opaque craters over unlocked cards.
  - Sound lock preserved: `blast` `f7.6`, `blastPop` `f9.8, f11.8, f13.5, f15, f16.3, f17.6`.
  - Neighbor shot `fx:blast` (`r2`): 4 cards pop in sequence (`f1, f3, f5, f6`, unmounts `f12..f18`) with `blast: f0.8`, `blastPop: f3, f5, f6.8` and a single braided fuse from Blast Powder to Card 0.
- **Reduced motion (`reduced`):** Zero stagger, zero particles/stamps, clean opacity-only damage/coin floaters settling in `64 ms` (`4 frames`).

## Final Scores (`r2`)

| Criterion | Before | r2 |
| --- | --- | --- |
| Responsiveness | 8 | 9 |
| Timing & pacing | 6 | 9 |
| Weight & squash | 5 | 9 |
| Follow-through & settle | 4 | 9 |
| Clarity & hierarchy | 4 | 9 |
| Cohesion & personality | 7 | 9 |
| Reduced motion & rest | 5 | 9 |

## Final Constants (`src/utils/motion.ts`)

- `BLAST_POP.firstGapMs = 36`
- `BLAST_POP.shrink = 0.88`
- `BLAST_POP.minGapMs = 20`
- `BLAST_POP.maxSpreadMs = 160`
- `BLAST_POP.flipMaxSpreadMs = 28`
- `BLAST_POP.stampMs = 175`
- `BLAST_POP.burstLeadMs = 48`
- `BLAST_POP.signatureTtlMs = 190`
- `BLAST_POP.finaleSignatureTtlMs = 240`
