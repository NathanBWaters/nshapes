# Motion Review: `objectives-complete` (`ChallengeStrip` & `CompactChallengePill`)

- **Surface:** In-game Optional Objectives strip (`src/adventure/components/BattleHudShared.tsx`, `src/adventure/engine/challenges.ts`, `src/adventure/components/AdventureRun.tsx`)
- **Shot:** `scripts/motion/shots/hud-playtest.mjs` → `objectives-complete` (`1-2`, 4-match streak completing on 4th clean match while 2× all-orange remains active)

## Baseline (`before` @ `a4baa1de`)
- **Defects observed in `motion-out/objectives-complete/before/contact.png` & `report.md`:**
  1. `AdventureRun.tsx` passed a fresh `secondaryGoal` object literal on every 250 ms clock tick while `ChallengeStrip`'s `useEffect` depended on `secondaryGoal`, triggering a `1 -> 1.04/1.08 -> withSpring(1)` bounce **4×/sec nonstop** (`f51–f71` activity bars stay pinned high after card FX settle).
  2. Completed progressive objectives stayed mounted permanently (`f5–f71`), cluttering the HUD and starving vertical board space.
  3. Both `ChallengeStrip` and `CompactChallengePill` ran spring-pop scaling on updates instead of staying calm.

## Round 1 (`r1` + `reduced` @ `a4baa1de+`)
- **Brief implemented:**
  - Removed all `pop` scale/spring bounce animation from `ChallengeStrip` and `CompactChallengePill`; narrowed chime `useEffect` dependencies to strictly primitive booleans (`hasSecondary`, `secMet`, `secFailed`, `met`, `failed`).
  - Exposed `isPreservation` on `ChallengeProgress` / `EvaluatedLevelChallenge` (`noMistakes`, `fullHearts`, `movesLeft`, `timeLeft`, `hintsLeft`, pure difficulty toggles) so preservation goals never dismiss mid-fight.
  - Non-preservation goals flipping `met: false -> true` hold teal `✓` + `band.cue('star')` (`f5.3`) for `550 ms` (`fxMs(550)`), then smoothly fade out GPU-only (`opacity: 1 -> 0`, `translateY: 0 -> -3` over `MS.quick` = `180 ms`, `EASE.exitSoft`) and unmount cleanly (`f52+`), collapsing the row/strip.
  - Reduced motion (`--reduced`): `opacity: 1 -> 0` over `MS.feedback` (`120 ms`, `STAYS`), zero `translateY`, clean unmount at `f48`.
- **Frame evidence (`compare-before-vs-r1.png` & `reduced/contact.png`):**
  - `f5` (`80 ms`): teal `✓` + `star` chime (`f5.3`), scale `1.00` (zero bounce).
  - `f5–f39`: calm, legible hold; `f43–f51`: smooth exit glide/fade; `f52–f71`: row gone, score bar & board reclaim vertical height, remaining unfinished row completely motionless across 250 ms ticks.
- **Scores (Round 1 — Final):** Response `9` · Easing `9` · Hierarchy `9` · Staging `9` · Identity `9` · Reduced Motion `9` · Audio Sync `9` (all ≥ 8).
