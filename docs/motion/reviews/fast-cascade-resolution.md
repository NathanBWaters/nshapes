# Motion review: Fast Consequence Resolution (`fx-cascade`, `fx-fire-cascade`)

**Date / commit:** `998d19f+` (shipping in `v0.1.204`)
**Shots captured:**
- `fx-cascade`: `before`, `r1` (`--twice`), `reduced` (`--reduced`), `compare-before-vs-r1.png`
- `fx-fire-cascade`: `r1` (`--twice`), `reduced` (`--reduced`), `r2` (`--twice`), `compare-r1-vs-r2.png`

## Why this changed
1. **Fire serialized asynchronously across multi-second stalls:** Fire was the only weapon leaving `onFire: true` cards on the board for React's `useBurnTimer` (250 ms). Because `AdventureRun` paused `GameBoard` whenever `fx.busy` was `true`, each burning card froze every other burning card for 600–1,600 ms per burn wave, stretching Fire cascades to 3–10+ seconds.
2. **Multi-weapon cascades stretched past 1.3–2.3 s:** `strideFor` (`3/2/1` 32nd notes), `settleMs: 180`, `GHOST_BREAK_MS: { shatter: 240, vaporise: 240, throw: 300 }`, and `REPLACE_COLLATERAL_DELAY_MS: 460` delayed late blast/laser/ricochet ghost shatters past 750–1,088 ms and kept the fight clock held past 1,344 ms.

## Changes landed
- **Synchronous Fire resolution (`src/adventure/engine/run.ts`, `src/adventure/rules/engine.ts`, `src/adventure/engine/fight.ts`):** All ignited cards, 10% neighbor jumps, and `cardBurned` spread waves resolve synchronously inside `drain(d)` before the reducer action returns (capped at `MAX_BURNS_PER_ACTION = 24`, emitting batched `'Burn'` hits with ghost `cards`). Zero cards ever linger `onFire`.
- **Hard speed budgets (`FX_BUDGET` in `src/adventure/fx/script.ts`):**
  - `maxBoardSettleMs: 450` — pre-scan compresses `stride` (quantized down to 1/64 grid step) so every non-quiet board-removing ghost (`shatter`/`vaporise`/`throw`) finishes clearing `<= 450 ms`.
  - `maxCascadeMs: 650` — pre-scan compresses `stride` so every non-cutIn beat segment (including repeat non-blocking Evolution banners) finishes landing and releases the fight clock `<= 650 ms` across all tempos (`30..200 ms` grid) and chain lengths (`1..60+`), while `playSounds(sounds, segment.stride)` stays 100% locked to each visual beat.
  - Tightened `GHOST_BREAK_MS` to `{ shatter: 160, vaporise: 160, throw: 240 }`, `FX_TIMING.strikeMs = 80`, `FX_TIMING.settleMs = 60`, `Flames` (`Drop`) to `260 ms`, `MAX_SLIP_MS = 60`, and `REPLACE_DELAY_MS = 220` / `REPLACE_COLLATERAL_DELAY_MS = 280` / `REPLACE_INVALID_DELAY_MS = 340`.
- **`r1 → r2` visual polish (`src/adventure/fx/catalog.ts`):** `fx-fire-cascade [r1]` showed the `"BURNING"` sticker from `EVENT_FX.fire` lingering over freshly dealt replacement cards until `f51` (816 ms) after the burned card had already shattered at `f19–f27`. Removing `EVENT_FX.fire.label` lets the crisp 260 ms `Flames` burst + foe `"Burn −X"` badges carry the signal while leaving the 12-card board spotless by `f32`.

## Before vs After measurements
| Metric | `fx-cascade` `before` | `fx-cascade` `r1` | `fx-fire-cascade` `r2` |
|---|---|---|---|
| Active frames (incl. 850 ms HUD label linger) | 121 f (1,936 ms) | 82 f (1,312 ms) | 86 f (1,376 ms) |
| Laser beam mount → finish | `f32` (512 ms) → `f50` (800 ms) | `f11` (176 ms) → `f29` (464 ms) | — |
| Ricochet / Wave-2 burn mount → finish | `f47` (752 ms) → `f68` (1,088 ms) | `f16` (256 ms) → `f37` (592 ms) | `f17` (272 ms) → `f35` (560 ms) |
| Board ghosts completely clear | ~`f66` (1,056 ms) | `f27` (432 ms) (`<= 450 ms`) | `f27` (432 ms) (`<= 450 ms`) |
| Fight clock unlocked (`held` → `60s`) | `f84` (1,344 ms) | `f41` (656 ms) (`<= 650 ms` script) | `f41` (656 ms) (`<= 650 ms` script) |
| Stale stickers over replaced cards | None | None | Fixed `r1` → `r2` (0 stale stickers) |
| Reduced motion (`--reduced`) | — | Clean crossfade, 0 hold | Clean crossfade, 0 hold |

## Rubric scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- `cascade-labels` / `fx-cascade`: `6/5/5/5/6/6/6 → 10/9/9/9/10/9/10`
- `fire-burn` / `fx-fire-cascade`: `5/6/5/6/5/6/6 → 10/9/9/9/10/9/10`
- `card-leave-and-deal`: `6/6/7/5/5/7/7 → 9/9/9/9/9/9/9`
