# Motion Review: `last-move-wiggle` (`MovesLeftBadge`)

- **Surface:** Move-limited HUD remaining-moves badge (`src/adventure/components/BattleHudShared.tsx`, `src/adventure/components/AdventureRun.tsx`, `src/audio/director.ts`, `src/audio/fightAudio.ts`)
- **Shot:** `scripts/motion/shots/hud-playtest.mjs` → `last-move-wiggle` (`1-2`, dropping `movesLeft` `2 -> 1`)

## Baseline (`before` @ `a4baa1de`)
- **Defects observed in `motion-out/last-move-wiggle/before/contact.png` & `report.md`:**
  1. Badge popped once (`f5–f26`) from `2 MOVES` to `1 LAST!`, then sat completely motionless with no icon or ongoing peripheral urgency cue (`f27–f67`).
  2. Separately, `fightAudio.ts` fabricated `timeLeft = movesLeft * 4` / `timeTotal = 400`, causing woodblock timer ticking to start at `movesLeft <= 5` on untimed fights.

## Round 1 (`r1` + `--twice` + `reduced` @ `a4baa1de+`)
- **Brief implemented:**
  - Mounted registered die-cut warning icon (`Icon name="lorc/laser-warning"`, `testID="run-moves-left-icon"`) on the leading edge of `MovesLeftBadge` when `movesLeft === 1`.
  - GPU-only continuous bell-wiggle (`transform: [{ rotate }]` via `withRepeat(..., -1, false)`): `-10° (75 ms, EASE.pop) → +10° (90 ms, EASE.state) → -7° (85 ms, EASE.state) → +7° (85 ms, EASE.state) → 0° (85 ms, EASE.enterSoft) → 360 ms rest` (`780 ms` cycle), strictly gated on `movesLeft === 1 && effects && !reducedMotion && appActive && active` with `cancelAnimation(...)` cleanup.
  - Reduced motion (`--reduced`): static `⚠️ (1) LAST!` badge appears cleanly on `f5` (`80 ms`) with `0°` rotation and zero scale pop.
- **Frame evidence (`compare-before-vs-r1.png`, `r1/report.md`, `reduced/contact.png`):**
  - Zero machine hints.
  - Determinism (`--twice`): `repeatable: a second capture matched (largest difference 0 px; measured positions within 0.6 px)`.
  - `f5–f26`: crisp `2 -> 1` pop; `f32–f56`: unmistakable rhythmic wiggle (`±10°`) once `ticking` resumes; `f57–f82`: clean breathing rest keeping `1 LAST!` legible; `f84–f88`: next alert beat starts on schedule.
- **Scores (Round 1 — Final):** Response `9` · Easing `9` · Hierarchy `9` · Staging `9` · Identity `9` · Reduced Motion `9` · Determinism `10` (all ≥ 8).
