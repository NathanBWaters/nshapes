# 12-Principles Animation Audit & Polish — Fight FX, Cards, Combat HUD & Feedback

**Lane:** Wave 2 Lane 1 (`fix-fight-fx`)  
**Base Commit:** `5f6c6db5` (Wave 1 `v0.1.432`)  
**Scope:** All Fight FX (`src/adventure/fx/**`), Combat HUD & Cards (`src/adventure/components/*`, `src/components/{Card,CardMotion,HintButton}.tsx`), Feedback UI (`src/feedback/**`), and `v0.1.432` newly added combat components.  
**Hard Guardrails Preserved:** `FX_BUDGET` (`<= 450 ms` board settle, `<= 650 ms` cascade hold, zero cards left `onFire`), WCAG 2.3.1 (`<= 3 flashes/s`), GPU-only `transform`/`opacity`, `useGuardedFrameCallback` only, `useAppActive()` + `cancelAnimation` cleanup.

---

## 1. Visual Motion-Loop Verification (Port 8102)

All 10 target surfaces were captured BEFORE (`before`), AFTER (`r1`, plus `r2` on `fx-evolution` after visual inspection caught an exit defect), under OS reduced motion (`r1-reduced` / `r2-reduced`), and side-by-side (`compare-before-vs-r1.png` / `compare-before-vs-r2.png`), and visually inspected frame-by-frame via `read_file`.

| Shot | Before Sheet | After / Compare Sheet | Reduced Sheet | Key Visual & Metric Improvements |
|---|---|---|---|---|
| `fx-cascade-effects-off` *(new shot)* | `motion-out/fx-cascade-effects-off/before/contact.png` | `motion-out/fx-cascade-effects-off/r1/compare-before-vs-r1.png` | Covered by `fx-cascade/r1-reduced` | **Huge P0 win (`effects-off-cascade` ledger todo):** Before piled all 8 labels on frame 1 at `1.8×` scale slam (`53 DMG` overlapping `+3s`, `ALMOST READY!`, `BLAST +18`, `LASER +12`, `RICOCHET +9`). After (`r1`), all 8 labels fade smoothly at `1.0×` scale in two clean non-overlapping rows/columns (`f1 → f22`), keeping `scriptHoldMs === 0` (`at=0, land=0`). |
| `fx-hit-effects-off` | `motion-out/fx-hit-effects-off/before/contact.png` | `motion-out/fx-hit-effects-off/r1/compare-before-vs-r1.png` | `motion-out/fx-hit/r1-reduced/contact.png` | Eliminated `1.35×` scale slam on frame 1 when Effects are off; `14 DMG` now fades calmly in place (`opacity 0.35→1`, `f1→f7`, `STAYS`). |
| `fx-evolution` (`r1` → **`r2`**) | `motion-out/fx-evolution/before/contact.png` | `motion-out/fx-evolution/r2/compare-before-vs-r2.png` | `motion-out/fx-evolution/r2-reduced/contact.png` | **R1:** Split `bandBg` (`scaleY` overshoot) from `bandContent` (opacity-only), eliminating medallion/text pancake squash on `f20–f30`. **Visual review caught `r1 f105` defect:** `<CutInBurstBackdrop />` stayed at `opacity: 1` after `contentOut` cleared text/medallion. **R2 fix:** Wired `medalStyle` (`contentOut`) onto `CutInBurstBackdrop` + faded `bandBg` with `1 - out.value`; `r2 f105` now closes cleanly with zero orphaned burst. `r2-reduced` shows pure calm `EvolutionBanner` fade-in (`f9→f19`). |
| `parry-state-shift` | `motion-out/parry-state-shift/before/contact.png` | `motion-out/parry-state-shift/r1/compare-before-vs-r1.png` | `motion-out/parry-state-shift/r1-reduced/contact.png` | Eliminated `POP-OUT f30 · #parry-perfect-rim` by keeping `PerfectRimPulse` mounted through fade-out; split `trayOp` (`EASE.ui`) from `traySlide` (`EASE.enterSoft`); kept `STALL +3s` badge mounted during windup fade-out; scaled timings with `fxMs`. |
| `tarantino-win` | `motion-out/tarantino-win/before/contact.png` | `motion-out/tarantino-win/r1/compare-before-vs-r1.png` | `motion-out/tarantino-win/r1-reduced/contact.png` | Eliminated banner `setTimeout` vs `withDelay` race, added smooth fade-in on `Tap to continue`, faster `exitMs(MS.feedback)` slash exit, gravity arc on `ChromaShard`, smooth `EASE.enterSoft` camera return (replacing `EASE.exitSoft` wall-stop). Under `r1-reduced`, zero flash/slash/shards/bullet-time — `FLAWLESS VICTORY!` and staggered damage callouts fade in calmly (`f0→f18`). |
| `fx:hit` | `motion-out/fx-hit/before/contact.png` | `motion-out/fx-hit/r1/compare-before-vs-r1.png` | `motion-out/fx-hit/r1-reduced/contact.png` | Zero machine hints (`_None._`); `payout` sound frame-locked at `f16.6` against `f16` impact; `r1-reduced` reduces to 2 calm fade movers (`f1→f7`). |
| `fx:laser` | `motion-out/fx-laser/before/contact.png` | `motion-out/fx-laser/r1/compare-before-vs-r1.png` | — | Eased beam collapse (`EASE.enterSoft` + smooth opacity tail), `volumeScale` conservation on `CardMorphPop`, balanced prism destruction arcs. |
| `fx-cascade` | `motion-out/fx-cascade/before/contact.png` | `motion-out/fx-cascade/r1/compare-before-vs-r1.png` | `motion-out/fx-cascade/r1-reduced/contact.png` | All 8 cascade events fire with frame-locked SFX (`payout f16.6`, `blast f6.2`, `laser f11.5`, `ricochet f16.7`, `coins f24.5`, `heal f29.7`) inside `FX_BUDGET`; `r1-reduced` renders all 8 non-overlapping calm labels (`f1→f59`). |
| `hint-cooldown` | `motion-out/hint-cooldown/before/contact.png` | `motion-out/hint-cooldown/r1/compare-before-vs-r1.png` | `motion-out/hint-cooldown/r1-reduced/contact.png` | Replaced ascending `EASE.popSoft` kink with `EASE.enter`; kept `timerBadge` & `droughtCallout` mounted through `exitMs(MS.feedback)` exit; upgraded button press to `BTN_PRESS.downMs/upMs`. |
| `board-miss` | `motion-out/board-miss/before/contact.png` | `motion-out/board-miss/r1/compare-before-vs-r1.png` | `motion-out/board-miss/r1-reduced/contact.png` | Enforced `exit < enter` on `MistakeXOverlay` (`MS.feedback` → `exitMs(MS.feedback)`), `staySequence`/`stayTiming` throughout, clean `r1-reduced` opacity-only feedback (`0` shake). |

---

## 2. Summary of Fixes by Severity

### P0 — Critical
- **#1 (`visuals.tsx`, `webVisuals.web.tsx`, `webVisuals.tsx`):** Added `STAYS` / `stayTiming` / `stayDelay` / `staySequence` reduced-motion support across `useProgress`, `Dot`/`Comet`, `Ticks`, `Starburst`, `Beam`, `Flash`, `Drop`/`Flames`, `Cloud`/`Puff`, `CardMorphPop`, `ClassicGhost`, `Stamp`, `Tag`, and `Banner` (both Native Reanimated and Web WAAPI parity). Enforced `leaveMs = exitMs(enterMs)` on `Banner` and split opacity from `CURVE.pop` transform on `TagWeb`/`BannerWeb` so opacity never overshoots.
- **#2 (`BoardOverlays.tsx`, `AdventureRun.tsx`):** Exported `BOARD_CUE_TOTAL_MS` (`MS.feedback + 140 + exitMs(MS.feedback)`), wired internal `useReducedMotion()` + `fxMs` + `staySequence` + `exit < enter` in `BoardCueFlash`, and scaled `AdventureRun`'s clear timeout with `fxMs(BOARD_CUE_TOTAL_MS + 20)`.
- **#3 (`script.ts`, `FxStage.tsx`, `visuals.tsx`, `webVisuals.web.tsx` — `effects-off-cascade` ledger todo):** Assigned immutable non-overlapping quiet lane keys in `script.ts` while preserving `at === 0, land === 0, total === 0`, laid out quiet callouts in staggered 2-column rows in `FxStage.tsx`, honored `beat.quiet` in `StampNative`/`StampWeb` (zero scale slam or rise), and replaced rigid sour shake with eased `geometricShakeKeyframes`.
- **#5 (`DopamineCanvas.tsx`):** Centered `NativeEnemyImpactLayer` anchors locally inside viewport bounds, switched homing beads to cubic easing with `MS.screen` + `useReducedMotion()` + `stayTiming`.
- **#6 (`AdventureRun.tsx`, `FxPreviewStage.tsx`):** Replaced `EASE.exitSoft` wall-stop on finisher camera return (`victoryZoom`, `finisherZoom/PanY/Tilt`) with smooth `EASE.enterSoft` deceleration; wired `useReducedMotion()` across all children of `FxPreviewStage`.
- **#7 (`PassiveChips.tsx`):** Replaced layout-thrashing `left: %` needle on `HareBeatChip` with GPU-composited `translateX` + smooth `scaleX` bar and capped BPM pulse to `<= 2%` (`IDLE_LOOP.uiAmbientScaleMax`, `EASE.drift`).

### P1 — High
- **#8 (`DefeatOverlay.tsx`, `AdventureRun.tsx`):** Added `visible` prop + `useModalMotion(visible, { travelY: 18 })` with ref retention in `AdventureRun` + `TactilePressable` actions.
- **#9 (`AdventureRun.tsx`, `BattleReplayStage.tsx`):** Kept `SettingsSheet` mounted (`visible={settingsOpen}`); moved `tip` into `TipOverlayModal` (`MotionModal` + `useModalMotion`); added `visible` fade-out retention to `EvolutionGlow`/`SurgeGlow`, `coopToastWrap`, `frozen`, and `CoopCageOverlay`.
- **#10 (`ItemFeedbackModal.tsx`):** Retained last non-null `request`/`activeItem` snapshot in ref so `useModalMotion` plays clean exit choreography before unmount.
- **#11 (`KillCamOverlay.tsx`):** Wired internal `useReducedMotion()`, `stayTiming`/`stayDelay`/`staySequence`, smooth fade-in on `kill-cam-skip-hint`, eliminated `setTimeout` vs `withDelay` banner race, faster `exitMs(MS.feedback)` slash exit, and parabolic gravity arc on `ChromaShard`.
- **#12 (`DefeatFreezeOverlay.tsx`):** Wired internal `useReducedMotion()`, `staySequence`/`stayDelay`/`stayTiming`, fade-out tail in both quiet & standard modes, decoupled `tagWrap` with `OVERLAP.primaryMs` stagger, and faster slash exit.
- **#13 (`EvolutionCutIn.tsx`):** Isolated `scaleY` overshoot to `bandBg` so weapon/medallion/text stay undistorted; wired `CutInBurstBackdrop` into `medalStyle` (`r2`); switched `SpeedLine` from linear to `EASE.enter`; capped `medalGlow` to `<= 2%` (`IDLE_LOOP.uiAmbientScaleMax`); added smooth reduced-motion queue crossfade.
- **#14 (`ChiaroscuroFlash.tsx`):** Enforced WCAG 2.3.1 rolling 1000 ms flash rate limiter (`ACCESSIBLE.maxFlashesPerSec = 3`) via exported `claimChiaroscuroFlashSlot`.
- **#15 (`GearBelt.tsx`):** Wrapped timings in `fxMs`, used `stayTiming` on hold bar & badge fades, fixed `EASE.pop` ascending sequence kinks → `EASE.enter`, upgraded controls to `TactilePressable`.
- **#16 (`AdventureRun.tsx`, `useReplayStageController.ts`):** Forwarded replay `speed` to `playSounds(..., paceScale)` and synced `band.setSfxPace(speed)` (restoring `1` on cleanup/inactive); wrapped opening bell (`fxMs(168)`) & refill timers (`fxMs(REPLACE_DELAY_MS)` etc.); raised `AUTO_WAVE_MS` to `740` (`fxMs`) so `WAVE` banner finishes its 130 ms exit before `NEXT_WAVE`.
- **#17 (`ParryIntentBar.tsx`):** Kept `PerfectRimPulse` & `parry-stall-badge` mounted through exit fade (fixing `POP-OUT f30`), split `trayOp` (`EASE.ui`) from `traySlide` (`EASE.enterSoft`), applied `fxMs` and `TactilePressable`.
- **#18 (`HintButton.tsx`):** Kept `timerBadge` & `droughtCallout` mounted through `exitMs(MS.feedback)` fade-out, fixed `EASE.popSoft` kink → `EASE.enter`, replaced magic `220` → `MS.screen`, applied `BTN_PRESS.downMs/upMs`.
- **#19 (`StageBubble.tsx`):** Added `visible` exit fade, fade-out-before-swap text transition, `fxMs` + `stayDelay`/`stayTiming`, and `TactilePressable`.
- **#20 (`CardMotion.tsx`, `visuals.tsx`):** Enforced `exit < enter` on `MistakeXOverlay` and `Banner`, snapped idle hops cleanly when inactive/reduced, used `STAYS` helpers.
- **#21 (`WeaponUpgradeDelta.tsx`):** Eliminated 120 ms dead hold on entry, staggered `AnimatedDeltaStatRow` via `OVERLAP.uiContentMs + reducedStaggerDelay`, added smooth dismiss exit and `TactilePressable`.
- **#22 (`WeaponDemoClip.tsx`, `LiveDemoBoard.tsx`):** Verified `WeaponDemoClip` now delegates to real-board `LiveDemoBoard`; upgraded `LiveDemoBoard` `DemoHudStrip` counter fill from layout `width: %` to GPU-animated `scaleX` (`MS.quick`, `EASE.ui`) and `stayTiming` fade.
- **#23 (`CoopCageOverlay.tsx`, `TraitChecks.tsx`, `MatchBreakdownReceipt.tsx`, `battleShared.tsx`):** Added `useModalMotion` enter/exit & clean float cycle on `CoopCageOverlay`; removed `isTwoFeatureAllDifferent` static bypass + `reducedStaggerDelay(..., STAGGER.card)` + `OVERLAP.uiContentMs` + mode crossfade in `TraitChecks`; migrated `MatchBreakdownReceipt` to `AnimatedDisclosure` (with ref retention) + `TactilePressable`; animated `ExpandCaret` with GPU `0deg → 180deg` rotation.

### P2 & P3 + `v0.1.432` Additions
- **#24–#26 (`visuals.tsx`, `DopamineCardDestruction.{tsx,web.tsx}`, `destructionStyles.ts`, `particleEngine.ts`):** `volumeScale` conservation on `CardMorphPop`, `hitstopHoldMs` from `motion.ts`, balanced crush volume (`chain-yank`, while preserving `sonic-bass` signature bass-drop squash exaggeration contract), eased ramps + parabolic gravity arcs on halves/quads/pinball, Bezier loft on `pulse` tether.
- **#27 (`MultiplierIgnition.tsx`):** Replaced `FlameTongue` `setTimeout` with UI-thread `withDelay` + `volumeScale`, fixed `EASE.pop` kinks → `EASE.enter`, `TactilePressable`.
- **#28 (`anchors.tsx`):** Capped HUD bump scale `1.28 → SCALE.reward` (`1.18`), tokenized `CURVE.enterSoft` & `MS.feedback`.
- **#29 (`BattleHudShared.tsx`):** Added `effects` prop to `HpBar`, `EASE.ui` soft settle on drain, tokenized delays (`MS.quick`, `MS.quick + MS.feedback * 2`, `fxMs(MS.screen)`) + `fxMs` drain durations, fixed `MovesLeftBadge` `EASE.pop` wiggle kink → `EASE.enter`, `TactilePressable`.
- **#30 (`AdventureRun.tsx`, `FxPreviewStage.tsx`):** Smooth GPU `scaleX` `SmoothScaleBar`/`SmoothPreviewFill` on inactivity/evo/HP bars; isolated 10 Hz finisher timer into memoized leaf `FinisherPhaseBar` so `FxPreviewStage` stops re-rendering the entire 12-card stage at 10 Hz.
- **#31 (`CoopAllyHud.tsx`):** Moved rescue pulse to rim-only overlay (`<= 2%` scale, keeping text crisp at `1.0`), removed double-dwell `reverse: true`, `TactilePressable`.
- **#33 (`Card.tsx`):** Fixed `CardHoloBadge` `holoPop` kink → `EASE.enter`, tokenized press durations to `BTN_PRESS.downMs/upMs`.
- **#35 (`BattleBriefingChrome.tsx`):** Gated `FighterAvatar` `animate={appActive && !reducedMotion}` (living fighter), `TactilePressable`.
- **#36 (`RunFx.tsx`):** `EvolutionBanner` opacity uses `EASE.ui` + `staySequence`; `EvolutionRing` adds `visible` fade-out and wraps drains in `fxMs`.
- **#38–#39 (`AdventureRun.tsx`, `src/feedback/**`):** `MultiplierIgnition` `enabled={effects && !reducedMotion}` parity; smooth GPU `scaleX` progress fill + `TactilePressable` across `feedbackUi`, `FeedbackComposer`, `FeedbackDeckScreen`, `FxFeedbackDeckScreen`.
- **`v0.1.432` Additions (`DimensionHud.tsx`, `WeaponFirstTriggerBanner.tsx`, `SwapLensTray.tsx`, `FighterTutorialBar.tsx`, `FighterTutorialPrompt.tsx`, `AdventureCoopBanner.tsx`, `CoopAllyVolleyOverlay.tsx`):** Fixed `EASE.pop`/`EASE.popSoft` ascending kinks → `EASE.enter`, smooth GPU `scaleX` fills in `DimensionHud`, smooth exit + calm reduced fade in `WeaponFirstTriggerBanner`, `AnimatedDisclosure` with ref retention in `SwapLensTray` and `AdventureCoopBanner`, reduced-motion `staySequence` confirmation in `FighterTutorialBar`, `appActive` gating in `FighterTutorialPrompt`, `TactilePressable` across all buttons, and `exit < enter` `staySequence` in `CoopAllyVolleyOverlay`.

---

## 3. Automated Verification

- New targeted guardrail suite: `__tests__/fightFxPrinciples.test.tsx` (6/6 tests: WCAG 2.3.1 `<= 3/s` rate limiter, non-overlapping zero-hold `effects-off-cascade`, `BoardCueFlash` timing contract, internal `useReducedMotion()` enforcement in `KillCamOverlay`/`DefeatFreezeOverlay`, `useModalMotion` lifecycle on `CoopCageOverlay`/`ItemFeedbackModal`, and `useReplayStageController` audio/clock pace sync).
- Full local verification: `npm run verify:guardrails && npm run test:fast -- --maxWorkers=4`.
