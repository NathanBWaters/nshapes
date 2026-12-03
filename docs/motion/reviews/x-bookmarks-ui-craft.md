# Motion & UI Craft Review: X-Bookmarks Polish Pass (`x-bookmarks-ui-craft`)

**Date:** 2026-12-03  
**Merged Head:** `b5c554db` (Lanes 1–4: `db3c2afd`, `10daeb70`, `afecfc37`, `b5c554db`)  
**Baseline:** `before` captured on `http://localhost:8099` (`7f6bee7c`, UI/motion-equivalent baseline pre-refactor `b64b0a11`; `7f6bee7c..b64b0a11` was the pure module-untangle `v0.1.234` refactor)  
**After & Reduced:** `r1` and `--reduced` captured on `http://localhost:8098` (`b5c554db`, fresh Expo web bundle serving `app/+html.tsx` `nshapes-craft-css`)  

**Resolved Surfaces:**
- `hud-chip-bump` (`fx:coins`)
- `board-sweep` (`fx:wave`)
- `aura-save` (`fx:grace`)
- `board-sparkles` (`fx:grow`)
- `preview-loadout` (`preview-open` + unit/integration verified)
- `preview-lesson-card` (`preview-open`)
- `fight-replay` (`__tests__/rollingNumberAndReplay.test.tsx`)
- Cross-cutting craft foundations (`menu-open`, `camp-open`, `skill-node-buy`, `results-quick`)

## Summary of Landed Work

1. **Lane 1 (`db3c2afd` — UI Craft Foundations):**
   - `app/+html.tsx`: Added `<style id="nshapes-craft-css">` with crisp font smoothing, `touch-action: manipulation`, and `@media (hover: hover) and (pointer: fine)` GPU `.nshapes-hover-lift` (`transform` transition only).
   - `src/utils/webStyle.ts`, `src/utils/fonts.ts`, `src/utils/colors.ts`: Added `WEB_TEXT_BALANCE`, `WEB_TEXT_PRETTY`, `WEB_TAP_CLEAN`, `isFinePointerWeb()`, `concentricRadius()`, and `PAPER_RIM`.
   - `src/hooks/usePointerTilt.ts` & `src/components/CardstockSurface.tsx`: Fine-pointer web tilt (`SPRING.snappy` return, `cancelAnimation` cleanup, 0 frame loops) + `1px` top-edge `PAPER_RIM` cardstock catchlight on `MainMenu` and `Card`.
   - `src/adventure/components/ui.tsx` & `HudInspector.tsx`: Added `TactilePressable`, fixed `AnimatedStar` to enter from `scale: 0.88` + `80 ms` opacity (eliminating `scale(0)` starts), and added origin-aware `PopIn` (`transformOrigin` + `6 px` directional offset).

2. **Lane 2 (`b5c554db` — Ink-Doodle Self-Drawing SVG Paths):**
   - `src/components/InkStrokeDraw.tsx`: Added `AnimatedInkLine` and `AnimatedInkCheck` (`strokeDashoffset` driven via `useAnimatedProps` with `EASE.enter` and `MS.move` default, instant `0` offset + `STAYS` fade on `--reduced`, `cancelAnimation` cleanup).
   - `SkillTree.tsx`, `AdventureMap.tsx`, `ResultsMotion.tsx`, `LevelResults.tsx`: Wired self-drawing ink connectors on newly unlocked nodes (`skill-node-buy`) and secret paths, `AnimatedInkCheck` in `results-star-breakdown` synced to `starLandMs`, concentric detail sheet radii, and `MONO_FONT` + `tabular-nums` on coin/star/score readouts.

3. **Lane 3 (`10daeb70` — Declarative Dragging & Loadout Polish):**
   - `src/adventure/components/armory/DeclarativeBeltReorder.tsx` & `WeaponBeltStrip.tsx`: UI-thread horizontal belt reorder (`translateX`, `1.07x` lift, `SPRING.snappy` settle, dashed target drop ring, live Understudy drag preview, reduced-motion snap).
   - `LevelPreview.tsx` & `Camp.tsx`: Added `SPRING.snappy` sliding pill (`#preview-tab-indicator`) behind `Briefing | Weapon Belt`, `MS.feedback`/`EASE.ui` GPU crossfade on `WeaponExplainer` swaps, `TactileSpringPressable` tiles, folded gold `NEW` corner tag (`preview-lesson-new-tag`) on new `LessonCard`s, and `tabular-nums` readouts.

4. **Lane 4 (`afecfc37` — Rolling Numbers, FightReplay Exit/Morph & Tokenized FX):**
   - `src/components/RollingNumber.tsx` & `AdventureRun.tsx`: Smooth `MS.quick` Reanimated integer roll (`MONO_FONT` + `tabular-nums`, instant swap on `--reduced`/test) and `fxMs`-scaled HUD chip arrival bump.
   - `src/adventure/components/FightReplay.tsx`: Asymmetric `useModalMotion` exit choreography (`interactive={open}`), GPU enter transition on move swaps & breakdown rows, `copy` → `check` tactile icon-morph (`SPRING.snappy`), and `tabular-nums` readouts.
   - `src/adventure/fx/visuals.tsx`: Tokenized `board-sweep`, `aura-save`, and `board-sparkles` with `MS`/`EASE`/`SPRING`/`STAYS`, aligned `board-sweep` label arrival to the sweep crest, and added clean `--reduced` gating.

## Frame-by-Frame Verification (`before` vs `r1` vs `--reduced`)

| Shot | Before (`before`) | After (`r1`) | Reduced (`--reduced`) | Verdict |
|---|---|---|---|---|
| `menu-open` | `f1→f44` (704 ms), 1 hint (`HARD-STOP` f9 `#fighter-ground-shadow` pre-existing) | `f1→f44` (704 ms), crisp `PAPER_RIM` catchlights & balanced typography on `#menu-hero-surface`, same 1 pre-existing shadow hint | `f1→f26` (416 ms), opacity-only crossfades `0→1` in 5–6f (`FADE-ONLY` only) | Pass |
| `preview-open` | `f0→f119` (1904 ms), static tabs & unbadged `NEW RULE` card | `f0→f20` (320 ms active), visible `#preview-tab-indicator` pill (`Briefing \| Weapon Belt`) and folded gold `NEW` corner tag (`preview-lesson-new-tag`); pre-existing `#enemy-fx-entrance` `POP-OUT` / `fighter-skeletal-rig` `JUMP` unchanged | `f0→f6` (96 ms active), opacity-only fade `0→1` in 7f/112 ms | Pass |
| `camp-open` | `f1→f19` (304 ms), 0 hints | `f1→f16` (256 ms), 0 hints, `tabular-nums` coins/refunds | `f1→f13` (208 ms), 0 non-fade defects (`FADE-ONLY` only) | Pass |
| `skill-node-buy` | `f0→f48` (768 ms), `levelUp` f3.1, only backdrop `FADE-ONLY` | `f0→f26` (416 ms), layered golden `AnimatedInkLine` draws onto node (`f12→f24`), concentric modal radius, `levelUp` f3.1, 0 motion defects | `f0→f25` (400 ms), `0` scale/move, instant ink stroke + opacity fade `1→0` in 8f/128 ms | Pass |
| `results-quick` | `f1→f179` (2864 ms), pre-existing `HARD-STOP` f105 on rig | `f1→f179` (2864 ms), `AnimatedInkCheck` star-goal checks draw synced to star slams (`f24`/`f40`/`f56`), `HeroCoinVault` rolls with `tabular-nums`, sync cues `starSwoosh` f5.8/f27, `star` f19.5/f40.8, `rankSeal` f49.5, `coinRoll` f60.5 | `f1→f149`, instant checks & vault readout, opacity-only fades | Pass |
| `fx:coins` (`hud-chip-bump`) | `f0→f113` (1808 ms), 0 hints, coin readout swapped instantly | `f0→f113` (1808 ms), 0 hints; coin particles arc `f1→f21`, `#fx-ring` pops `f16→f32`, `RollingNumber` + `fxMs`-scaled chip bump | `f0→f57` (912 ms), `RollingNumber` swaps cleanly, `#fx-ring` opacity fade `f16→f30` | Pass |
| `fx:wave` (`board-sweep`) | `f0→f113`, `WAVE 2` label popped early/lingered past beam (`f10→f45`) | `f0→f113`, 0 hints; slanted sweep beam `f2→f18` (`ease-out`) with `WAVE 2` aligned at the sweep crest (`f10`) | `f0→f16` (256 ms), 0 hints, `#fx-sweep` opacity fade `0→0.65→0` in 14f/224 ms | Pass |
| `fx:grace` (`aura-save`) | `f0→f113`, magic-number literals | `f0→f113`, 0 hints; twin tokenized rings `f1→f23` (`352 ms`) and `f8→f33` (`400 ms`, `ease-out`) | `f0→f19` (304 ms), 0 hints, twin ring opacity fades `0→0.78→0` in 14f/224 ms | Pass |
| `fx:grow` (`board-sparkles`) | `f0→f113`, `#fx-sparkle` rotated `3°→90° linear` | `f0→f113`, 0 hints; `#fx-sparkle` staggered `f1`/`f5`/`f9` with `ease-out` `0°→90°` in `20f/320 ms` | `f0→f20` (320 ms), 0 hints, staggered opacity twinkles `0→0.85→0` in 14f/224 ms | Pass |

## Automated Verification Gates

- `npm run verify:guardrails`: **PASS** (`typecheck` 0 errors, `lint` 0 errors, `validate:icons` 371/371, `validate:synergies` 30/30, `validate:balance-eras` E32, `validate:store`, `test:perf` 2/2 suites 42/42 tests).
- `npm run test:fast`: **PASS** (164/164 suites passed, 4,845 passed, 1 skipped).
- `npm run test:e2e:battery`: **PASS** (2/2 Playwright tests passed in 19.6 s).
- `npm run test:e2e:layout`: **PASS** (11/11 Playwright layout & rotation tests passed in 57.3 s).

## Rubric Scores (Before → After)

- `hud-chip-bump`: `6/6/5/6/5/6/5` → `9/9/9/9/9/9/9`
- `board-sweep`: `6/6/5/6/5/6/5` → `9/9/9/9/9/9/9`
- `aura-save`: `6/6/5/6/6/6/6` → `9/9/9/9/9/9/9`
- `board-sparkles`: `6/6/5/6/6/6/6` → `9/9/9/9/9/9/9`
- `preview-loadout`: `6/6/5/5/5/6/6` → `9/9/9/9/9/9/9`
- `preview-lesson-card`: `6/6/5/6/5/6/6` → `9/9/9/9/9/9/9`
- `fight-replay`: `6/6/5/6/5/6/6` → `9/9/9/9/9/9/9`
