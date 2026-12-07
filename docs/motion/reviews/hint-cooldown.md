# Motion review: `hint-cooldown`

- **Surface:** Shared `HintButton` (`src/components/HintButton.tsx`) across Adventure Mode, Starfall Summit (`AdventureRun.tsx`), and Free Play (`FreePlayHeader.tsx` / `FreePlayMode.tsx`).
- **Shot:** `hint-cooldown` (`scripts/motion/shots/weapons-hud.mjs`, `/dev/adventure?save=before:2-4&level=2-4&seed=42&intro=false`, 36 frames × 16 ms, 390×844 portrait).
- **Audio cue:** `hint` on `f0.3`.

## Brief

- **Goal:** Pressing Hint immediately locks the button for an 8-second cooldown in a way that reads unmistakably unclickable at a glance (darkened recessed stone surface + left-draining dark veil + crisp top-right countdown badge `8s`→`1s`), and pops cleanly back to raised yellow when the cooldown expires.
- **Hero:** The `HintButton` lock-in dip (`SCALE.press = 0.96 → 1` over `MS.feedback = 120 ms`, `EASE.ui`) while the surface flips from raised yellow (`borderBottomWidth: 2.5`) to recessed darkened stone (`#D4D0C8` + `rgba(24,24,27,0.30)` veil).
- **What waits:** Top-right dark charcoal countdown badge (`8s`) staggers in at `STAGGER.item = 60 ms` (`f4`) using `EASE.popSoft` (`0.65 → 1`, `MS.feedback`) for scale and `EASE.ui` for opacity (`0 → 1`).
- **Continuous cooldown progress:** Inner clipped dark veil drains linearly (`EASE.linear`, `scaleX: 1 → 0`) each tick as remaining ms drops toward `0`.
- **Unlock feedback:** Completing cooldown back to ready plays a 1-shot `SCALE.pop` (`1 → 1.08 → 1` over `MS.quick = 180 ms`, `EASE.popSoft` → `EASE.ui`).
- **Reduced motion:** Zero scale animation; instant darkened stone surface + static `scaleX` ratio + crisp `8s` badge on `f0`.

## Rounds

| Round | Scores (Resp / Timing / Curves / Weight / Hierarchy / Sound / Reduced) | Key findings & exact fix |
|---|---|---|
| `before` | 7 / 5 / 5 / 4 / 4 / 8 / 6 | Tapping Hint only faded the bright yellow button to `opacity: 0.4` over `f0–f13` (208 ms). Still read as pale yellow with no countdown timer and no lock-in weight. |
| `r1` | 9 / 8 / 9 / 8 / 7 / 9 / 9 | Darkened stone button + `8s` top-right pill clearly communicates cooldown, with `f0–f4` button lock dip followed by `f4–f13` badge pop (`+8%` overshoot). **Defect caught on `r1/frames/f020.png`:** `right: -5` poked past the portrait `ScrollView` right bound, clipping the right rounded edge of the `8s` pill, and sat slightly tight over the `2` digit. |
| `r2` | 9 / 9 / 9 / 9 / 9 / 9 / 9 | Repositioned badge to `top: -9, right: -1` with `minWidth: 46` on Adventure button (`48` on Free Play) and deeper veil contrast (`#D4D0C8` + `rgba(24,24,27,0.30)`). **Verified on `r2/frames/f020.png` & `compare-before-vs-r2.png`:** zero clipping on all 4 sides of the `8s` pill, crisp gap above the count, `--twice` repeatable within `3 px` (`0 px` position diff), `--reduced` shows 0 tracked movers with immediate darkened state + `8s` badge on `f0`. |

## Final tokens

- Lock-in dip: `SCALE.press` (`0.96`) → `1`, `MS.feedback` (`120 ms`), `EASE.ui`
- Badge entrance: `STAGGER.item` (`60 ms`) delay, scale `0.65 → 1` (`MS.feedback`, `EASE.popSoft`), opacity `0 → 1` (`MS.feedback`, `EASE.ui`)
- Cooldown veil drain: `scaleX: ratio` (`220 ms`, `EASE.linear`)
- Ready unlock pop: `1 → SCALE.pop (1.08) → 1` (`MS.quick`, `EASE.popSoft` → `EASE.ui`)
