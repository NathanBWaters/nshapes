# Motion Review — Positive Enemy Damage Callouts (`set-throw-lands`, `cascade-labels`, `effects-off-cascade`)

## Why
Playtesters reported that big damage numbers appearing over the enemy in red with a leading minus sign (`−14`, `BLAST −6`, `LASER −12`) looked like a mistake or penalty against the player rather than celebratory damage dealt to the foe.

## Changes
- **Positive labels (zero minus signs on enemy damage):**
  - `src/adventure/fx/catalog.ts`: `hit` (`14 DMG`, `Overheal! 7 DMG`), `rainbow` (`RAINBOW 28 DMG`), `blast` / `laser` / `ricochet` / `pinata_break` / `board_wipe` / `links_snapped` (`WORD N DMG`), `surge_hit` (`SURGE N DMG`). Negative player penalties (`hurt` `−1♥`, `storm_backlash`, `viper_overextend`) retain `−` and `FX_COLOR.sour`.
- **Non-red celebratory emerald + sunlit amber-gold palette:**
  - `src/adventure/fx/catalog.ts`: `FX_COLOR.hit` `#F0483E → #148A52` (emerald green), `FX_COLOR.fire` `#F0483E → #EA580C`.
  - `src/adventure/fx/visuals.tsx`: `Stamp` lead digits `#148A52` with thick warm-white die-cut outline & neutral sepia drop shadow; `Starburst` and `Stamp` comic burst tiers 0–3 switched from crimson (`#C93B36`) to sunlit amber-gold (`#D97706 → #F59E0B → #FEF08A`).
  - `src/adventure/fx/dopamineMax/eventProfiles.ts`, `DopamineCanvas.tsx`, `particleEngine.ts`: `EVENT_DOPAMINE_PROFILES.hit` and generic cut-paper impact bursts switched from crimson (`#F0483E`/`#C93B36`) to emerald/amber-gold.
  - `src/adventure/fx/MultiplierIgnition.tsx`, `MatchBreakdownReceipt.tsx`, `BattleReplayStage.tsx`, `AdventureRun.tsx`: top-bar `totalBlazing` (`#15803D`), `barBlazing` (`#14533C`), `multPill` / `multPillHot` / `scoreChipMult` (`#6D28D9` / `#7C3AED`), and replay `DMG` pills (`#15803D`) removed all error-red styling.
- **Unified lead `Stamp` layout + stacked follow-up stickers:**
  - `src/adventure/fx/FxStage.tsx` & `src/adventure/fx/visuals.tsx`: `leadParts` splits `"14 DMG"` / `"RAINBOW 28 DMG"` into `{ word, number, unit }` rendered inside one unified `zIndex: 50` `Stamp` (big emerald number over sunlit starburst, crisp `DMG` tucked cleanly beneath, optional `RAINBOW`/`MEGA` badge riding above). Non-lead foe damage stickers stack cleanly in one non-overlapping vertical column to the left of the foe.

## Captures (`before → r1 → r2` on 390×844 viewport)
- **Before (`motion-out/fx-hit/before`, `motion-out/fx-cascade/before`):**
  - Crimson `−14` inside a red starburst; `BLAST −18`, `LASER −12`, `RICOCHET −9` with minus signs; red board burst spikes.
- **Round 1 (`motion-out/fx-hit/r1`, `motion-out/fx-cascade/r1`):**
  - Emerald green + sunlit gold palette read immediately as positive, but visual inspection caught two layout issues:
    1. Separate `fx-lead-word` (`DMG`, `zIndex: 30`) sat behind `14!` (`zIndex: 50`), leaving only `G` peeking out.
    2. Wider follow-up stickers (`BLAST 18 DMG`, `LASER 12 DMG`) overlapped horizontally in the old 2-column row.
- **Round 2 (`motion-out/fx-hit/r2`, `motion-out/fx-rainbow/r2`, `motion-out/fx-cascade/r2`, `motion-out/fx-hit-effects-off/r2`, `motion-out/fx-hit/r2-reduced`):**
  - `fx:hit` (`f020`): giant emerald `14` + crisp `DMG` centered cleanly inside the sunlit amber-gold starburst; 0 hints, 0 overlaps, response on `f0` (0 ms).
  - `fx:rainbow` (`f020`): purple `RAINBOW` badge cleanly above `28 / DMG` inside the golden starburst; 0 collisions.
  - `fx-cascade` (`f034`): `BLAST 18 DMG`, `LASER 12 DMG`, `RICOCHET 9 DMG` stack cleanly in a vertical receipt column to the left of `14 / DMG` with zero horizontal overlap.
  - `fx-hit-effects-off` & `fx:hit --reduced`: unified emerald `14 / DMG` over sunlit starburst renders on `f1` (16 ms) with zero drift or hints (`r2-reduced`: 0 hints, 1 active frame).

## Rubric Scores (before → after)
- `set-throw-lands`: `9/9/8/9/9/9/9` → `9/10/9/10/9/10/9`
- `cascade-labels`: `10/9/9/9/10/9/10` → `10/10/9/10/10/10/10`
- `effects-off-cascade`: `—` → `9/10/9/9/9/9/9`

## Follow-up Update — Full-Turn Enemy Damage Match & 1-5 Damage Bar Modal Gate
- **Exact enemy stamp ↔ Damage Bar parity (`src/adventure/fx/script.ts`, `AdventureRun.tsx`, `HighlightStageModal.tsx`):** The big lead stamp over the enemy now displays the full move total (`turnDamage` = primary match + all after-effects such as Blast Powder, Laser, Ricochet, Piñata, Burn, Echo), while `beat.damage` stays per-event so HP-bar drain never double-counts. Follow-up side stickers format cleanly as `+N` contributions (`BLAST +18`, `LASER +12`, `RICOCHET +9`) and sit 18px further left (`r.x - 104`) to clear Tier-3 `MEGA` bursts.
- **Verified `fx-cascade` (`r1 → r2` + `--reduced`):** `f034` renders `MEGA / 53 / DMG` (matching `14 + 18 + 12 + 9 = 53`) cleanly beside `BLAST +18`, `LASER +12`, and `RICOCHET +9` with zero spike overlap.
- **Early Damage Bar ergonomics (`MultiplierIgnition.tsx`, `coach.ts`, `useCombatSpotlights.ts`):** Damage Bar stays non-selectable (no `?` dot, no empty right spacer) on 1-1 through 1-4; 1-1's `combat_score_equation` explains what the bar does via `pause`, and `combat_score_modal` introduces tapping the bar for the full breakdown starting at 1-5 when 4+ weapons are active.
