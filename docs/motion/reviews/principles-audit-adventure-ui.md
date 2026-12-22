# Adventure UI Animation Principles Audit (Wave 2 Lane 3)

Comprehensive 12-Disney-Principles, Reduced Motion (`STAYS` / `useReducedMotion`), Battery (`useAppActive`, `cancelAnimation`, GPU-only `transform`/`opacity`, zero persistent `willChange`), and Modern Web/UI craft overhaul across all Adventure screens, Map, Camp, Armory, Story Intro/Ending, Unlock Reveal, Friend Rescue, Bounties, Field Guide, Replay, and Results (`#11` findings `#1`–`#34` + `#35` `v0.1.432` Adventure UI additions).

> **Note on scope:**
> - `#16` (`SkillTree.tsx`): Removed in `v0.1.354` — marked N/A (not recreated).
> - `#18` (`ui.tsx` `Bob`/`PopIn`) and `#30` (`AnimatedStar`): Fixed in Wave 1 (`5f6c6db5` / `dfc6ad07`).
> - `camp-equip-pop` lives in `scripts/motion/shots/menu-camp.mjs` (Lane 5 owned) and was already `NO-CHANGE` in BEFORE `@5f6c6db5`; left untouched.

## Visual Motion-Loop Verification Summary

All captures run against live Expo web build on isolated port `8104` (`--base http://localhost:8104`) with deterministic seed `7`, inspecting every `report.md`, `contact.png`, `strip.png`, `compare-*.png`, and `--reduced` sheet via `read_file`.

| Shot | Baseline (`before`) | Final (`r1`/`r2`) | Reduced (`--reduced`) | Compare Sheet | Visual Outcome |
|---|---|---|---|---|---|
| `results-quick` | `before` | `r1` (**0 hints**) | `reduced` (calm settled) | `motion-out/results-quick/r1/compare-before-vs-r1.png` | Independent multi-star thump channels (`starThump0..4`), frame-synced `starSwoosh` (`f5.5`/`f26.8`) → `star` (`f19.3`/`f40.5`) → `rankSeal` (`f49.3`) → `cheer` (`f53`). |
| `results-hero-tap` | `before` | `r1` | — | `motion-out/results-hero-tap/r1/compare-before-vs-r1.png` | Replaced `EASE.anticipate` crouch with `EASE.ui` + `volumeScale()` + `SQUASH_TIER.playful`; crisp anticipation squash (`f1–f3`) → buoyant hop + dual golden halo bursts (`f4–f15`) with zero double-reversal jitter. |
| `results-story` | broken shot (`advance(6400)` past sweep) | `r1` (fixed shot) | `reduced` (calm settled) | `motion-out/results-story/r1/contact.png` | Live 2.7s cumulative stacked-area crescendo sweep + GPU `scaleX` `DamageSourceBar` rows + crossfaded callout pills + `storyClimax` MVP pop at `f158`. |
| `unlock-open` | `before` | `r2` | — | `motion-out/unlock-open/r2/compare-before-vs-r2.png` | **r2 visual fix:** `Claim All` bound to `backdrop * leave` (`topActionsStyle`) so it fades in with curtains (no `f20` pop-in); pedestal anchored directly on wooden theater stage floor instead of dark bottom void. |
| `unlock-reveal` | `before` | `r2` (**0 `JUMP` hints**) | `reduced` (`f1→f11` calm crossfade) | `motion-out/unlock-reveal/r2/compare-before-vs-r2.png` | **r2 visual fix:** Eliminated 170px vertical pedestal teleport at `f15` (`scroll: flex-start`, consistent `paddingTop`); true 3D `{ perspective, rotateY }` card flip in place on stage (`f14→f24`), golden burst ring (`f29`), smooth detail rise (`f34–f49`). |
| `unlock-return` | hung on 21-unlock `toLastReveal` | `r2` (**0 `POP-OUT` hints**) | `reduced` (`f0→f6` calm fade) | `motion-out/unlock-return/r2/compare-r1-vs-r2.png` | **r2 visual fix:** Wrapped `!revealed` tease & footer in `leaveStyle` so ALL foreground content (`Claim All`, eyebrow, title, parcel, tease, `REVEAL`) dissolves out cleanly (`f1–f8`) ahead of velvet curtains (`f9–f15`, unmount `f16`). |
| `preview-open` | `before` | `r2` | `reduced` (`f0→f6` fade) | `motion-out/preview-open/r2/compare-before-vs-r2.png` | **r2 visual fix:** Tightened clipboard `fade` (`MS.feedback`) & `contentO`/`contentY` (`OVERLAP.primaryMs`) so cream briefing page glides onto translucent clipboard at `f4` with zero empty brown cardboard slab. |
| `preview-close` | `before` | `r2` (**0 `POP-OUT` hints**) | `reduced` (`f0→f4` fade) | `motion-out/preview-close/r2/compare-before-vs-r2.png` | **r2 visual fix:** Content leads exit (`f1→f11`, `EASE.exitSoft`) while clipboard & scrim dissolve right behind (`lead = OVERLAP.exitContentLeadMs`, `f5→f15`), eliminating the `r1` 2-frame empty cardboard slab. |
| `story-open` | `before` | `r2` | `reduced` | `motion-out/story-open/r2/compare-before-vs-r2.png` | Integer-harmonic `clockSec` loop (`IDLE_LOOP.primePeriodsMs[4]`), `sampleArcPoint` UFO swoop, `volumeScale` + `SQUASH_TIER.heavy` claw pods, `sampleJumpArcY` keys, `AnimatedStepDot`, pause gating. |
| `story-ending-alive` | `before` | `r1` | `reduced` (`f0→f7` zero-stagger fade) | `motion-out/story-ending-alive/r1/compare-before-vs-r1.png` | Wired `modal.panelStyle`/`contentStyle`, fixed reduced opacity initialization (`0→1` `STAYS` fade), `volumeScale()` on `ReunionFriendChip`, crossfaded scene beats, staggered crew wave (`f3→f16`). |
| `map-open` | `before` | `r1` (**0 `JUMP`/`POP`**) | `reduced` (`f0→f6` fade) | `motion-out/map-open/r1/compare-before-vs-r1.png` | Perimeter map buttons glide in with map (`f0→f7`), `Arrival` tag uses `exitMs(MS.quick)`, `KeyWalker` uses `sampleArcPoint`+`sampleJumpArcY`+`volumeScale`, zero 60ms release lag on `useScalePress`, `IDLE_LOOP.primePeriodsMs`-derived bounded `MAP_BOB_PERIODS`. |
| `friend-rescue` | `before` | `r1` | `reduced` (`f0→f6` fade) | `motion-out/friend-rescue/r1/compare-before-vs-r1.png` | `BTN_PRESS.reducedOpacity` on `RescuePickerCard`, `reducedStaggerDelay`, `EASE.exitSoft` golden burst ring (`f32→f58`), `AnimatedDisclosure` + `RotatingCaret` on ability details, `keyFound` (`f19.8`) + `friendRescued` (`f31`). |
| `armory-evo-picker` | `before` | `r1` | — | `motion-out/armory-evo-picker/r1/compare-before-vs-r1.png` | Single `SPRING.snappy` evolution pop (`f0→f19`, `×1→×1.08→×1.01`) replacing double-overshoot; `AnimatedDisclosure` + `RotatingCaret` details. |
| `map-ufo-transit` | `before` | `r1` | — | `motion-out/map-ufo-transit/r1/compare-before-vs-r1.png` | Tokenized durations, `volumeScale()` on saucer & rider, `geometricShakeKeyframes`, `AnimatedDisclosure` locked toast, `TactilePressable`, `isStill` check. |

## Rounds & Key Visual Catches

- **r1 → r2 (`LevelPreview.tsx`):** Inspecting `preview-open/r1/strip.png` (`f3–f4`) and `preview-close/r1/strip.png` (`f12–f13`) caught a 2-frame empty brown cardboard slab caused by `fade` completing (`64ms`) ahead of `contentO`'s `OVERLAP.uiContentMs` (`80ms`) delay on open, and `fade` waiting until `out - vanish` on close. Syncing `fade` (`MS.feedback` open / `stayDelay(OVERLAP.exitContentLeadMs, shellOut)` close) and `contentO` (`OVERLAP.primaryMs` open / `shellOut` lead close) produced seamless paper-on-clipboard overlap in `r2`.
- **r1 → r2 (`UnlockReveal.tsx`):**
  1. Inspecting `unlock-reveal/r1/contact.png` (`f14→f19`) and `unlock-open/r1/contact.png` (`f20–f44`) caught (a) a 170px upward pedestal jump when `revealed` mounted the detail card and shrank `heroStageWrap` (`flexGrow: 1, justifyContent: 'flex-end'`) + dropped `paddingTop` (`162→104`), and (b) `Claim All` popping in on `f20` before the theater curtains faded in. Anchoring `scroll` to `flex-start`, removing `flexGrow: 1`, unifying `paddingTop`, and multiplying `topActionsStyle` by `backdrop * leave` eliminated all 3 `JUMP` hints in `r2`.
  2. Inspecting `unlock-return/r1/strip.png` (`f8–f15`) caught that the `!revealed` tease line and `REVEAL` footer button were not wrapped in `leaveStyle`, remaining visible while the velvet curtains dissolved. Moving `leaveStyle` onto the outer `footer` and wrapping `!revealed` tease fixed it cleanly in `r2` (`compare-r1-vs-r2.png`).

## Complete Findings Fixed (`#11` + `#35`)

### P0 Critical
- **#1 (`HudInspector.tsx`):** Migrated from early-return + `PopIn` to `useModalMotion(Boolean(props.target), { travelY: 18 })` with `lastTargetRef`, `backdropStyle`/`panelStyle`/`contentStyle`, and `pointerEvents={modal.closing ? 'none' : 'auto'}`.
- **#2 (`LevelResults.tsx`):** Kept `FightReplay` mounted with `visible={replayOpen}` and `HighlightReelModal` mounted with `lastHighlightPlanRef` + `visible={Boolean(highlightReelPlan)}` so exits never pop out in 0ms.
- **#3 (`AdventureMode.tsx` + `UnlockReveal.tsx`):** Routed `claimAll()` and `finishAndNavigate()` through `exitThen(...)` (with `SCREEN_INSTANT` sync preservation + explicit `'worklet';` on every `stayTiming` callback), bound `topActions` to `backdrop * leave`, and bound `!revealed` tease + footer to `leaveStyle`.
- **#4 (`StoryEndingModal.tsx`):** Wired `modal.panelStyle` & `modal.contentStyle` and initialized reduced-motion opacities to `0` so `stayTiming(1, ...)` crossfades cleanly.
- **#5 (`BattleDamageStory.tsx`):** Defaulted `reduced = reducedProp ?? useReducedMotion()` so callers omitting `reduced` respect OS Reduced Motion.
- **#6 (`ResultsMotion.tsx`):** Replaced single shared thump with 5 independent star-thump channels frame-locked to `starLandMs(i)` + tokenized amplitudes (zero multi-star desync).
- **#7 (`Camp.tsx`):** Animated Armory bottom-sheet dock (`dockModal = useModalMotion(dockOpen, { travelY: 48, sheet: true })`) with `effectiveDockFocus` cache and crossfaded weapon swaps (`dockSwapStyle`).
- **#35 P0 (`AdventureCoopModal.tsx`, `EvoCounterExplainer.tsx`):** Migrated both modals to `useModalMotion(visible, { travelY: 18 })` with `backdropStyle`/`panelStyle`/`contentStyle` and `pointerEvents={modal.closing ? 'none' : 'auto'}`.

### P1 High
- **#8 (`UnlockReveal.tsx`, `ResultsMotion.tsx` `TurnOver`):** True 3D `{ perspective: TILT.perspective }, { rotateY }` flips with midpoint backface swap (`'worklet';` on `stayTiming` callback), zero reduced delay, `EASE.exitSoft` fade-out.
- **#9 (`ResultsMotion.tsx` `HeroSpotlightHop`):** Replaced `EASE.anticipate` crouch with `EASE.ui` + `volumeScale()` + `SQUASH_TIER.playful`.
- **#10 (`DeclarativeBeltReorder.tsx`):** Smooth `BTN_PRESS.pressInMs` pickup, `SCALE.pop`, spring settle on drop, animated magnetic sibling `shiftX`, animated `dropRing`.
- **#11 (`UnlockReveal.tsx`):** Exit duration `<` backdrop enter (`exitMs`), collapsed `Rise` delay under `reduced` (`storybookChrome.tsx`), removed duplicate `KEEP` and raw `Easing.linear`.
- **#12 (`LevelPreview.tsx`):** Content-leads-exit (`OVERLAP.exitContentLeadMs`, `EASE.exitSoft`), removed duplicate `KEEP`, preserved `exitSafetyTimer`, directional tab-pane crossfade (`SCREEN_SHIFT.compactPx`).
- **#13 (`FieldGuide.tsx`):** Directional tab crossfade (`MS.feedback`, `SCREEN_SHIFT.compactPx`, `stayTiming`), staggered `PopIn` (`reducedStaggerDelay`), `AnimatedDisclosure` + `RotatingCaret`, `TactilePressable`.
- **#14 (`StoryIntro.tsx`):** Fixed fractional-harmonic wrap seam (`clockSec` loops `0 → 2π` over `IDLE_LOOP.primePeriodsMs[4]` with integer harmonics only), `sampleArcPoint` on `UfoSwoop`, `volumeScale`/`SQUASH_TIER.heavy` on `DroppingClawPod`, `sampleJumpArcY` on `ScatteredKey`, `MatchCardLift` spring lift, pause gating across all scenes, `AnimatedStepDot`.
- **#15 (`AdventureMap.tsx`):** Fixed `Arrival` tag exit (`exitMs(MS.quick)` + `SPRING.lively`), `sampleArcPoint` + `sampleJumpArcY` + `volumeScale` on `KeyWalker`, `volumeScale` on `FighterTraveler`, removed 60ms release lag in `useScalePress` + added `BTN_PRESS.reducedOpacity`, prime-derived bounded `MAP_BOB_PERIODS`.
- **#17 (`HighlightStageModal.tsx`):** Waited for modal enter settle (`SCREEN_INSTANT ? OVERLAP.primaryMs : MODAL_MOTION.enterMs + OVERLAP.uiContentMs`) before autoplay, wrapped `ScallopedHeader` + body together in `contentStyle`, upgraded controls to `TactilePressable`.
- **#35 P1 (`CoinBankAnimation.tsx`, `WeaponSwapDiff.tsx`, `WorldTransitDevice.tsx`, `SetExamplesModal.tsx`):** Tokenized durations, `sampleJumpArcY` + `volumeScale`, removed double-overshoot on `earnedScale` / `avatarScale`, `geometricShakeKeyframes`, `useModalMotion(isTooltipStage)` on `SetExamplesModal`, `stayDelay`/`stayTiming` zero-delay reduced entrances, `TactilePressable`.

### P2 & P3 Polish
- **#19 (`Camp.tsx`):** Capped shelf stagger (`reducedStaggerDelay`), `AnimatedDisclosure`/`PopIn` trays/notes, `LivingBreath` on idle fighters, `EASE.exitSoft` on `AnimatedBeltSlot`, `SCALE.reward` + reduced cue on `AnimatedPip`.
- **#20 (`BattleDamageStory.tsx`):** GPU `scaleX` (`FILL_LEFT`) on `DamageSourceBar` (zero layout-width animation), single `SPRING.lively` MVP pop, crossfaded `liveCallout`, `AnimatedDisclosure` details.
- **#21 (`BountyCard.tsx`, `BountyBoard.tsx`):** Synced `BountyProgressBar` delay with entrance (no scroll-recycle replay from 0), `AnimatedDisclosure` + `RotatingCaret` drawers/groups, `STAGGER.item` + `reducedStaggerDelay`.
- **#22 (`FightReplay.tsx`):** `animated: !reducedMotion` on `scrollTo`, `AnimatedDisclosure` with cached refs, `BTN_PRESS.pressInMs`, `TactilePressable`.
- **#23 (`FriendRescueModal.tsx`):** `BTN_PRESS.reducedOpacity`, `reducedStaggerDelay`, `EASE.exitSoft` on `ringO`, `AnimatedDisclosure` + `RotatingCaret`.
- **#24 (`MechanicIntro.tsx`):** `SCREEN_SHIFT.minorPx`, `stayTiming`/`reducedFadeMs`, reduced quiz verdict fade (`verdictO`), `AnimatedStepDot`, `TactilePressable`.
- **#25 (`StoryEndingModal.tsx`):** `volumeScale()` on `ReunionFriendChip`, crossfaded beat swaps, pause gating.
- **#26 (`ResultsMotion.tsx`):** Tokenized `BigStar`/`ClimaxFleck`/`VictorySunburst`/`VictorySeal`/`FlyingCoin` (`volumeScale` on `VictorySeal`, `EASE.exitSoft` on `socketOp`, `EASE.move` on `FlyingCoin`).
- **#27 (`WeaponExplainer`, `DamageSourceExplainer`, `ParryPreviewCard`, `SharedCards`, `TrainingLabBar`, `SynergyFilterBar`, `BattleHistory`, `armoryHudShared`):** Shared GPU `RotatingCaret` + `AnimatedDisclosure` across all collapsible disclosures; smooth GPU `scaleX` on `LiveEvolutionCard`; single `SPRING.snappy` on `EvoOptionCard`; `EASE.enter` default on `useRisingScalePop`.
- **#28 (`AdventureMode.tsx`):** Smooth enter/exit + `TactilePressable` on map perimeter buttons; unlock/ending delays derived from `starLandMs`.
- **#29–#34 (`BattleResultsChrome`, `CompanionBubble`, `GearChips`, `WeaponBeltStrip`, `FocusedWeaponBar`, `CritterGallery`, `FightDebugDrawer`, `AdventureCoopPreviewBar`, `BriefVisualCard`, `storybookChrome`):** Upgraded interactive controls to `TactilePressable`/`Btn`; `STAGGER.item` + `reducedStaggerDelay` on `BattleResultsScoreStrip`; `volumeScale(scaleY, 0.85)` + zero `willChange` on `LivingBreath` (`battery-budget.spec.ts` `willChangeCount === 0` compliant); bounded 3-pulse Glass Sword warning in `GearChips`; `cancelOnPress: true` on `WeaponBeltStrip`; `CritterGallery` `autoCycle` gated on `!reducedMotion`; `FightDebugDrawer` timer cleanup + `AnimatedDisclosure`. Confirmed `DimensionLadderCard.tsx`, `MapTiltShiftLens.tsx`, `PatternNudgeModal.tsx`, and `EvoRichText.tsx` clean.
