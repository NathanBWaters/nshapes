# Motion Review: `parry-state-shift` (Bottom Counter Bar + Shatter Explosion)

- **Surface:** Full-width bottom Counter Bar tray & shatter explosion (`src/adventure/components/ParryIntentBar.tsx`, `src/adventure/components/AdventureRun.tsx`, `src/adventure/fx/FxStage.tsx`, `src/adventure/fx/dopamineMax/DopamineMaxLayer.tsx`)
- **Shot:** `scripts/motion/shots/weapons-hud.mjs` → `parry-state-shift` (Training Lab: golden Perfect Counter window → Counter match landed at `f26` → 340 ms bar shatter explosion + upward energy beam + smooth tray collapse to `height: 0`)

## Round 1 (`r1` + `--twice` + `reduced` @ merged lanes)
- **Defects caught by reading `motion-out/parry-state-shift/r1/contact.png`, `strip-burst.png` & `report.md`:**
  1. **Critical mobile-portrait unmount (`f30`):** In `AdventureRun.tsx`, `thumbZoneGuarded` flipped `true → false` on the exact frame a Counter landed (`parry.phase` `windup → calm` + `boardSelectedCount` `3 → 0`), swapping `<TouchableOpacity testID="run-parry-guard"><ParryIntentBar /></TouchableOpacity>` for bare `<ParryIntentBar />`. React unmounted and remounted `ParryIntentBar` on `f30` (`[mounts f30]`), resetting `prevParriesRef` and silently killing the entire 340 ms shatter beat (`f30–f38` showed an empty bottom row before the `f39` canvas shockwave).
  2. **1-frame collapse dip on `phase → calm` (`f30`):** Even without unmounting, setting `exploding` inside `useEffect` caused the commit render (`windup=false`, `exploding=null`) to evaluate `isTrayOpen=false` for 1 frame before flipping back to `true`.
  3. **Reduced-motion snap-out (`reduced/f29→f30`):** Under `--reduced`, the bar jumped straight out on `f30` (`JUMP`/`POP-OUT`) instead of holding the readable `"★ PERFECT COUNTER! SHATTERED!"` confirmation before fading cleanly.
  4. **Capture crop & seed (`weapons-hud.mjs`):** `padRect` was passed `[84, 16, 14, 16]` instead of `[padL, padT, padR, padB] = [16, 92, 16, 14]`, clipping upward shatter shards, and missing `&seed=42` caused different boards across `--twice`.
- **Scores (Round 1):** Response `8` / Readability `4` / Motion `5` / Staging `5` / Rhythm `4` / Identity `6` / Sync & Safety `5` (`8/4/5/5/4/6/5`).

## Round 2 (`r2` + `--twice` + `reduced-r2` + `compare-r1-vs-r2.png`)
- **Fixes implemented:**
  - Passed `guardPress={thumbZoneGuarded}` directly into `<ParryIntentBar />` (removing the conditional `TouchableOpacity` wrapper in `AdventureRun.tsx`) so `<ParryIntentBar />` never unmounts mid-Counter while preserving the 250 ms mobile portrait long-press guard.
  - Derived synchronous `justParried = parry.parries > prevCounts.parries` state so `isExploding` and `isTrayOpen` remain `true` on frame 0 with zero 1-frame height dip; keyed `explodeProg` on `[isExploding, parry.parries]` so the 340 ms shatter timeline starts once and never restarts.
  - Under `--reduced`: holds static, fully legible `"★ PERFECT COUNTER! SHATTERED!"` at `opacity: 1` (zero shake, shards, or cracks) for `260 ms` before fading cleanly via `ACCESSIBLE.fadeMs` (`80 ms`, `STAYS`).
  - Updated `weapons-hud.mjs` (`&seed=42`, `[16, 92, 16, 14]`, `frames: 76`) and `shot-kit.mjs` (`openTrainingLab` opens collapsed `training-lab-tools-toggle`).
- **Frame evidence (`r2/contact.png`, `r2/strip-burst.png`, `r2/frames/f031.png`, `r2/frames/f043.png`, `reduced-r2/contact.png`):**
  - `f0–f29`: full-width bottom golden Counter Bar fills smoothly into the gold zone with `11px` `"ANY MATCH"` label preserved and crisp `"★ PERFECT COUNTER! ANY MATCH · 2.3s→1.8s"` countdown.
  - `f30–f39`: immediate shatter beat on `f30` — incandescent flash (`phaseFlash` `0.92 → 0` over `210 ms`), 4 diagonal crack fissures, expanding golden `#parry-shatter-ring` (`×1 → ×2.61`, `f30–f51`), and 8 cut-paper shards (`#F5B800`, `#FDE047`, `#38BDF8`, `#FFFFFF`) arcing cleanly upward over the bottom card row while `"★ PERFECT COUNTER! SHATTERED!"` stays sharp and readable.
  - `f40–f52`: upward golden beam (`#fx-beam`, `counterBar → foe`), twin concentric `#fx-ring` shockwaves (`f40–f64`), and screen-wide shatter particle bursts launch seamlessly as the bar dissolves (`perfectParry` audio cue synced at `f38.6`).
  - `f52–f58`: bottom tray collapses smoothly back to `height: 0` (`exitMs(MS.quick) = 120 ms`, `EASE.exitSoft`), board shifts cleanly back to full height, and `onTraySettled` re-measures FX anchors.
  - `reduced-r2`: crisp static `"★ PERFECT COUNTER! SHATTERED!"` holds cleanly `f30–f45` (`~260 ms`, zero movement/flash), fades out `f47–f51`, and collapses `f52–f56`.
  - `--twice`: shatter ring & bar trajectory repeatable within `4–6 px` across runs (remaining late-frame diff after `f58` is solely from randomized Training Lab refill cards after Blast Powder explosions).
- **Scores (Round 2 — Final):** Response `9` / Readability `9` / Motion `9` / Staging `9` / Rhythm `9` / Identity `10` / Sync & Safety `9` (`9/9/9/9/9/10/9` — all ≥ 8).
