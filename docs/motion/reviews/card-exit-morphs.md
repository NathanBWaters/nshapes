# Motion Review: Disney-Style 15-Node Synergy Card Exit Morphs (`card-exit-morphs`)

**Date:** 2026-11-30  
**Surfaces:** `blast-on-board` (`fx:blast`), `fire-burn` (`fx:fire`, `fx-fire-cascade`), and all 15 Synergy Graph exit morphs (`SYNERGY_ATTR_IDS`)  
**Files:**
- `src/adventure/fx/cardMorphs.tsx` — 15 bespoke comic-ink SVG morph glyphs + `resolveCardExitMorph`
- `src/adventure/fx/useFightFx.ts` — attaches `morphSynergy` to `LiveGhost`
- `src/adventure/fx/visuals.tsx` — `Ghost` Disney anticipation squash → bold synergy silhouette → seamless vanish, plus `CardMorphPop` for non-removing elemental beats
- `src/adventure/fx/FxStage.tsx` — passes `morphSynergy` into `<Ghost />`, adds `56 ms` bomb anticipation lead (`24 ms` per-slot stagger) before `Explosion` detonates on breaking bomb cards, and pairs `CardMorphPop` with `Flames` on standalone fire ignition

## Before Capture
- `motion-out/fx-blast/before/contact.png`: Blasted cards washed out to plain white squares while tilted, with slot 1 immediately obscured at `t = 0` by `ExplosionFlashStage` before the player could read the bomb cue.
- `motion-out/fx-fire/before/contact.png` & `motion-out/fx-fire-cascade/before/contact.png`: Burning/ignited cards simply faded to white under small teardrop flames with no geometric card-shape transformation.

## Round 1 Critique (`r1`)
- `motion-out/fx-blast/r1/strip.png` & `contact.png`:
  - **Win:** All 4 cards visibly squashed and transformed into crisp comic-ink round bombs with sizzling lit fuses (`f2–f5`).
  - **Defect caught on strip (`f6–f7`):** `Ghost` used `EASE.ui` on top of piecewise `seg()`, compressing the morph into the first 75 ms so all 4 bombs faded down to ~30% opacity on `f6` *before* slots 3, 4, and 7 detonated on `f9–f13` (a 1–2 frame ghost gap).
- `motion-out/fx-fire/r1/contact.png` & `motion-out/fx-fire-cascade/r1/contact.png`:
  - Crisp 3-layer Disney Cartoon Flames emerged cleanly inside slots 5, 9, 6, and 10 across both synchronous burn waves with 0 ms added to `FX_BUDGET`.

## Round 2 Fix & Verification (`r2` + `--reduced`)
- Switched breaking morph `Ghost` progress easing to `EASE.linear` (letting the piecewise `seg()` curves control Disney squash/swell/vanish across the full `160 ms` break window) and held bomb opacity crisp through `0.86`.
- Tightened `Explosion` anticipation lead on breaking bomb cards from `70 ms + i * 35 ms` to `56 ms + i * 24 ms`.
- **Verified on `motion-out/fx-blast/r2/strip.png`:**
  - `f2–f5`: All 4 blasted cards squash and transform into full-opacity comic-ink round bombs with sparking fuses.
  - `f6→f11`: Slot 1 (`f6`), slot 3 (`f7`), slot 4 (`f9`), and slot 7 (`f10`) each flash and erupt directly out of their full-opacity bomb silhouette with **zero fade gap**.
  - All ghosts cleanly unmount by `f11/f12` (`180 ms` — **0 ms added to `FX_BUDGET`**; `maxBoardSettleMs <= 450 ms`, `maxCascadeMs <= 650 ms` preserved).
- **Verified on `motion-out/fx-fire-cascade/r2/contact.png`:** Both synchronous burn waves morph crisply into Cartoon Flames inside the `432 ms` board settle window.
- **Verified on `motion-out/fx-blast/reduced/contact.png` & `motion-out/fx-fire-cascade/reduced/contact.png`:** Reduced motion swaps to clean opacity crossfades with zero scale/squash/shake jumps.

## Rubric Scores (Before → After)
- `blast-on-board`: `9/9/8/8/8/9/9` → `10/10/9/9/10/10/10`
- `fire-burn`: `10/9/9/9/10/9/10` → `10/10/10/9/10/10/10`
