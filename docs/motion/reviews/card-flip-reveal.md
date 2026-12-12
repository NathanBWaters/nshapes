# Motion Review: `card-flip-reveal`

**Surface:** Face-down card flipping back face-up after a valid match (World 1-4 Sunny Gecko, Night Owl 2-7, and enemy flip-up timers).
**Shot:** `fight-flip-reveal` (`/dev/adventure?save=before:1-5&level=1-4&weapons=blast-powder&seed=4242&intro=false`, plus `fx:card_revealed` in `/dev/fx`).

## Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)

- **Before (`9af3d187+`):** `5 / 2 / 3 / 2 / 2 / 3 / 1`
- **After (`r2`):** `9 / 10 / 9 / 10 / 10 / 10 / 10`

## Baseline Diagnosis (`before`)

- Slot 2 silently flipped face-up at `f6–f7` (`96–112 ms`) via `Card.tsx`'s immediate `isFaceDown` transition while the 3 matched Set cards were still flying (`f5–f22`) and **13 frames before Blast Powder exploded (`f20–f32`)**.
- Zero lift/anticipation, zero sparkles or rings, zero `"FLIPPED!"` callout, and zero sound cue in `## Sound cues` — players (especially first-time players) couldn't tell a face-down card had flipped back up or that their match caused it.

## Changes Made (`r1` → `r2`)

1. **Post-explosion engine event (`card_revealed`):**
   - `src/adventure/engine/fight.ts` (`flushRevealedCards`) & `src/adventure/engine/run.ts`: records face-down card IDs flipped during `applyMatch` or `tickClock` and emits `card_revealed` **after** `drain(d)` and `resolve(d)` only for surviving face-down cards (never firing phantom reveals on cards destroyed by Blast Powder or after K.O.).
2. **Post-explosion script scheduling & audio lock (`src/adventure/fx/script.ts`):**
   - Schedules `card_revealed` strictly after the last weapon explosion/beam/zap (`blast` clears at `f32`, flip starts at `f32`), within `FX_BUDGET.maxCascadeMs` (`650 ms`).
   - Locks `beat.cue = beat.land = beat.at + CARD_FLIP_MIDPOINT_MS` (`140 ms`) and emits `heardAfterMs = cue - slotAt` so `playSounds` schedules the chime on the exact reveal midpoint frame.
3. **Celebratory 3D flip choreography (`src/adventure/fx/visuals.tsx`, `FxStage.tsx`, `useFightFx.ts`):**
   - `CardFlipGhost` holds the opaque `?` back-face steadily while Set cards fly and Blast Powder detonates (`f5–f32`), then lifts (`translateY: -15 px`, `scale: 1.16×`, `-4.5°` wrist flick, dynamic cast shadow oval) over an opaque `#EFE6D5` board recess (`-2/-2/-2/-4 px` pad) that hides the live face-up card & drop shadow underneath.
   - At `CARD_FLIP_MIDPOINT_MS` (`140 ms`, `f40–f41`), swaps to the revealed face (`rotateY: -90° → +6° → -2° → 0°`) with a warm sunlit golden wash (`0.44` peak), twin concentric golden rings (`#F5B800` / `#FFE46B`), 4-corner cut-paper `FlipSparkles`, and a bold `"FLIPPED!"` sticker centered above the card's top edge.
4. **Ascending 3-note `"da — da — DAAA!"` chime (`src/audio/band.ts`, `defaults.ts`, `fightAudio.ts`):**
   - Added Tier A cue `cardReveal`: soft papery flip snap (`whoosh` + `woodblock`) + ascending major triad (`marimba` + `celesta` on degrees `[2, 4, 7]`, chord-harmonized when a synthwave pack is active) + ringing `bell` halo + subtle `tamb` shimmer on the top note.
5. **Round 2 polish (`r1` → `r2`, confirmed on `f036`/`f040`/`f042`/`f046`/`f053`):**
   - Excluded `card_revealed` from `DopamineMaxLayer` `sacred-halo` bursts so no vertical beam poked into the formula bar or placed an oval behind `"FLIPPED!"`.
   - Matched the opaque recess cover to `#EFE6D5` padded `{ left: -2, top: -2, right: -2, bottom: -4 }` so the live card's drop shadow underneath never created a double-card outline during the 90° spin (`f040`).
   - Moved golden stars to 4 outer corners (`FlipSparkles`) and dialed sheen peak `0.60 → 0.44` so the newly revealed card shape stays 100% unobstructed from `f42` onward.

## Verification

- **`r2` (`motion-out/fight-flip-reveal/r2/report.md`, `compare.png`):**
  - Blast Powder shatters `f20→f32` (`blast: f20.9`).
  - `fx-card-flip-ghost` stays locked face-down `f5→f32`, then lifts, spins 3D, snaps face-up at `f40–f41`, pops at `+18%` overshoot, and lands seamlessly on `f52` (unmounts `f53`, `0 px` handoff jump).
  - `cardReveal` fires at **`f40.9`** — 0.9 frames after the `f40` midpoint and synced to `#fx-ring` (`f41`) and `"FLIPPED!"`.
- **`--reduced` (`motion-out/fight-flip-reveal/reduced/report.md`, `contact.png`):**
  - Zero 3D spin or lift; clean stationary opacity crossfade (`f5→f9`), warm golden wash on the card, `"FLIPPED!"` sticker anchored right above the revealed card, and `cardReveal` audio at `f26.9` after `blast` (`f18.5`) & `coins` (`f22.7`).
