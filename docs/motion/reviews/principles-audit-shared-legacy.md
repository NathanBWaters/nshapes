# principles-audit-shared-legacy

Full 12 Disney Principles, Reduced Motion (`STAYS`), Battery/GPU, Token, and Modern Web audit & fix sweep across Shared UI, Main Menu, Social Modals, Spotlight Guides, Papercraft Primitives, Audio Studio, Dev Studios, and App Shell (Wave 2 Lane 5, rebased on Wave 1 `5f6c6db5` `v0.1.432`).

Shots captured on `http://localhost:8106` (viewport `390×844`, random seed `7`):
- `btn-tactile-press` (28 f / 448 ms, fixed stale selector → `menu-options`)
- `spotlight-hand` (70 f / 1120 ms, updated to `/dev/adventure?save=before:1-7&guides=true` real `tap-target` `PointingHand`)
- `spotlight-combat` (72 f / 1152 ms, `/dev/spotlight`)
- `keybinding-sheet-toggle` (68 f / 1088 ms, new shot covering open + listening banner + active pulse + close)
- `settings-sheet-toggle` (64 f / 1024 ms, fixed close timing `at: 32` to capture full enter + settle + exit)
- `leaderboard-toggle` (64 f / 1024 ms, new shot covering open + exit choreography)
- `menu-open` (45 f / 720 ms, MainMenu mount entrance)
- `menu-mascot-tap` (40 f / 640 ms, mascot tap burst & companion swap)

Scores are Response / Readability / Motion / Staging / Rhythm / Identity / Sync.

## Scores

| Surface | Before | Final | Reduced (`--reduced`) | Compare / Capture |
|---|---|---|---|---|
| `btn-tactile-press` | 6/7/4/7/5/6/7 | 9/9/9/9/9/9/9 (`r1`) | 1-frame opacity cue, 0 bounce/scale (`reduced`) | `motion-out/btn-tactile-press/r1/compare-before-vs-r1.png` |
| `spotlight-hand` | 8/5/5/6/5/8/6 | 9/9/9/9/9/9/9 (`r1`) | Resting hand, 0 frozen yellow dot, pure `STAYS` fade (`reduced`) | `motion-out/spotlight-hand/r1/compare-before-vs-r1.png`, `motion-out/spotlight-hand/r1/strip.png` |
| `spotlight-combat` | 8/8/7/8/7/9/8 | 9/9/9/9/9/9/9 (`r2`) | Pure `STAYS` crossfade, 0 `POP-IN` (`reduced`) | `motion-out/spotlight-combat/r2/compare-before-vs-r2.png` |
| `keybinding-sheet-toggle` | 7/6/6/6/5/8/7 | 9/9/9/9/9/9/9 (`r2`) | Pure `STAYS` fades (modal + banner), 0 pulse/slide (`reduced`) | `motion-out/keybinding-sheet-toggle/r2/compare-before-vs-r2.png` |
| `settings-sheet-toggle` | 8/8/7/8/8/9/8 | 9/9/9/9/9/9/9 (`r2`) | Pure `STAYS` enter & exit fade, 0 slide (`reduced`) | `motion-out/settings-sheet-toggle/r2/compare-before-vs-r2.png` |
| `leaderboard-toggle` | 8/8/7/8/8/9/8 | 9/9/9/9/9/9/9 (`r1`) | Pure `STAYS` enter & exit fade, 0 slide (`reduced`) | `motion-out/leaderboard-toggle/r1/compare-before-vs-r1.png` |
| `menu-open` | 8/8/8/8/8/9/8 | 9/9/9/9/9/9/9 (`r1`) | Simultaneous `5f/80ms` `STAYS` crossfade, 0 stagger/slide (`reduced`) | `motion-out/menu-open/r1/compare-before-vs-r1.png` |
| `menu-mascot-tap` | 8/8/8/8/8/9/8 | 9/9/9/9/9/9/9 (`r1`) | Ring synced to `OVERLAP.uiContentMs + MS.move`, callback cleanup | `motion-out/menu-mascot-tap/r1/compare-before-vs-r1.png` |

## Baseline critique (`before`)

1. **1-frame tactile snap (`btn-tactile-press/before`):** `MainMenu` `UtilityTile` (`#menu-options`) used a bare React Native `Pressable` `pressed && { transform: [{ scale: 0.96 }] }`. Capture showed only 3 active frames (`f4`, `f12`, `f13`) — a flat 1-frame snap down, an 8-frame dead stretch, and a 1-frame snap back with zero spring follow-through.
2. **P0 frozen yellow ripple dot & loop seam (`spotlight-hand/before/strip.png`):** `PointingHand.tsx` drove its ripple with `(1 - rippleP) * 0.78`, which sat frozen at `0.78` opacity over the white fingertip throughout `f0..f15` (240 ms) while the hand approached, then popped `1 → 0` at loop wrap. Under `reducedMotion` or backgrounded app, a static `0.78` dot remained stuck over the fingertip.
3. **Hard banner pop-in/pop-out & dead stretch (`keybinding-sheet-toggle/before/contact.png`):** Tapping `#1` teleported `listeningBanner` in at 100% opacity on `f20`, froze completely across `f20..f37` (`DEAD-STRETCH`), and vanished in 1 frame on `f38` while the sheet was still visible before exit.
4. **Layout-property animations & step pop-in (`spotlight-combat/before`, `SettingsSheet`, `PaperSlider`, `AudioControls`, `TransportDock`, `ReplayTheaterModal`):** `SpotlightOverlay` animated step dots via layout `width: 6→16`, popped `#spotlight-back` in with zero entrance on step 2 (`f28`), and snapped `tapPromptNudge` without spring physics. Five sliders/meters animated layout `width`/`left` instead of GPU `scaleX`/`translateX`.
5. **Modal exit truncation & non-animated sub-modals (`LocalSocialOverlay`, `SocialReplayHost`, `SharedReplayLandingModal`, `ReplayTheaterModal`, `LeaderboardModal`, `AudioStudioSheet`, `RewardsStudioHost`):** Unmounting modals on `visible=false` or clearing `replay`/`plan` props aborted `useModalMotion` exits on frame 0; 6 sub-modals bypassed `useModalMotion` entirely.
6. **Notification read-time & reduced-motion gaps (`Notification.tsx`, `Game.tsx` `socialToast`, `EvoBadge.tsx`, `TheaterCurtain.tsx`, `StitchedButton.tsx`):** `Notification` defaulted to fixed `1500 ms` instead of `MS.quick + textHoldMs(words)`; `Game` `socialToast` popped in/out with zero animation; `EvoBadge` skipped its delta badge entirely under `reducedMotion`; `TheaterCurtain` jumped from `0 → -1` on frame 1 and replayed curtains on foreground resume; `StitchedButton` double-dimmed under `reducedMotion && disabled`.

## Brief

```
SURFACE   Shared UI, Main Menu, Social, Spotlight, Papercraft, Audio Studio, Dev Studios, App Shell
GOAL      Bring every owned surface to full 12 Disney Principles, STAYS reduced-motion,
          GPU-only transform/opacity, battery lifecycle, and motion.ts token compliance.
HERO      1. Tactile tabletop press feel (`TactilePressable`) on every 3D ledge/tile CTA.
          2. Zero-seam PointingHand press (`volumeScale` + `sin(pi * p^0.55)` ripple bloom on impact).
          3. Complete enter + exit choreography (`useModalMotion` + retained refs, `AnimatedDisclosure`).
          4. Zero layout-property (`width`/`left`) animations across all sliders, scrubbers & meters.
MOTION    Tokens strictly from `src/utils/motion.ts`: `MS.*`, `EASE.*`, `SPRING.*`, `STAGGER.*`,
          `OVERLAP.*`, `BTN_PRESS.*`, `SQUASH_TIER.*`, `CARD_MOTION.missHoldMs`, `FX_BUDGET.maxBoardSettleMs`,
          `textHoldMs`, `exitMs`, `stayTiming`, `stayDelay`, `staySequence`, `reducedFadeMs`, `reducedStaggerDelay`.
BANNED    1-frame Pressable scale snaps; layout width/left animation; unmounted modal exit truncation;
          plain 0.01->1 opacity dips; invisible reduced-motion state changes; frozen ripple dots; magic literals.
REDUCED   Every state change stays perceptible via `stayTiming` crossfade (`reducedFadeMs`), zero spatial
          translation/bounce, zero stagger delay (`reducedStaggerDelay`), zero infinite idle pulses.
```

## Rounds

- **r1** (`motion-out/*/r1`, 8 compare sheets):
  - `btn-tactile-press`: `UtilityTile` upgraded to `TactilePressable` → 15 active frames (`240 ms`), visible press-down sink + snappy spring overshoot & settle (`0` hints).
  - `spotlight-hand`: `pointingHandRippleOpacity(p)` (`Math.sin(Math.PI * Math.pow(p, 0.55)) * 0.78`) + `volumeScale` (`SQUASH_TIER.lively`) press eliminated the 240 ms frozen yellow dot (`f0..f11` clean hand, `f12..f36` smooth `0 → 0.76 → 0.01` ripple bloom on impact).
  - `keybinding-sheet-toggle`: `AnimatedDisclosure` with retained ref smoothly faded `listeningBanner` in (`f20..f25`) and out (`f39..f42`) instead of teleporting/vanishing; GPU `listenPulseStyle` added on active `PRESS...` cells.
  - `settings-sheet-toggle` & `leaderboard-toggle`: Full enter + settle + exit choreography verified; `SettingsVolumeRow` converted to GPU `scaleX`/`translateX` (confirmed pixel-accurate brass knob position on full-res `f027.png`).
  - `menu-open` & `menu-mascot-tap`: Reduced-motion mount staggers collapsed to `0`, outgoing mascot cleanup driven by `stayTiming` callback, ring burst synced to `OVERLAP.uiContentMs + MS.move`, `startHereQuip` crossfaded.
  - Remaining micro-defects spotted on `r1` visual audit:
    1. `spotlight-combat`: `#spotlight-back` popped in at `f28` (`POP-IN` hint) when advancing from step 1 to step 2.
    2. `keybinding-sheet-toggle`: `MS.hero` (500 ms half-cycle) made active `PRESS...` breathing pause briefly across `f26..f29` before becoming visible.
    3. `settings-sheet-toggle`: disabled `+` step button at `100%` looked slightly faint at `opacity: 0.42`.
- **r2** (`motion-out/{spotlight-combat,keybinding-sheet-toggle,settings-sheet-toggle}/r2`):
  - Wrapped `#spotlight-back` in `<PopIn delay={0}>` → `POP-IN` hint at `f28` completely eliminated on `spotlight-combat/r2`.
  - Tuned `KeybindingSheet` `listenPulse` half-cycle to `MS.panel` (`300 ms`) → continuous calm breathing across every frame `f26..f37` (`▄▄▃▃▃▃▄▄▃▃▃▄`) with zero dead frames on the pixel timeline.
  - Tuned `SettingsVolumeRow` `slimStepBtnDisabled` opacity to `0.52` for crisp readability.
- **reduced (`--reduced`)**: Captured across 7 surfaces (`menu-open`, `btn-tactile-press`, `settings-sheet-toggle`, `spotlight-hand`, `spotlight-combat`, `leaderboard-toggle`, `keybinding-sheet-toggle`). Confirmed zero spatial slide/bounce, zero frozen ripple dot on `spotlight-hand`, zero mount stagger delay on `menu-open` (`5f/80ms` simultaneous fade), and zero infinite pulses under reduced motion.

## Shipped Values & Key Files

- `src/components/Notification.tsx`: `defaultNotificationDurationMs(message)` = `MS.quick + textHoldMs(words)`, `OVERLAP.uiContentMs`, `stayTiming`, `accessibilityRole="alert"`.
- `src/spotlight/PointingHand.tsx`: `pointingHandRippleOpacity(p)` smooth impact curve (`0` at `p=0`/`p=1`, `0` under `reducedMotion || !appActive`), `volumeScale` (`SQUASH_TIER.lively`).
- `src/spotlight/SpotlightOverlay.tsx`: `SpotlightStepDot` GPU `scaleX`, `PopIn` on `#spotlight-back`, `SPRING.snappy` `tapPromptNudge`, step-text lift, `stayTiming` exit callback.
- `src/components/GameBoard.tsx`: Tokenized `CARD_MOTION.missHoldMs` (replacing literal `380`) and eased `DimmedSlotView` (`stayTiming`, `reducedFadeMs`) while preserving standalone `REWARD_REVEAL_MS = 1500` contract (Adventure/Summit uses `quietRewards` + `FX_BUDGET.maxBoardSettleMs`).
- `src/components/RewardReveal.tsx`: `SQUASH_TIER.playful` `volumeScale`, `reducedStaggerDelay(..., STAGGER.card)`, `exitMs(MS.quick)` exit.
- `src/components/EvoBadge.tsx`: `staySequence`/`stayTiming` delta badge under `reducedMotion`, `volumeScale` (`SQUASH_TIER.lively`), `TactilePressable` pill.
- `src/components/papercraft/{PaperSlider,TheaterCurtain,StitchedButton,ManilaTabs,ScallopedHeader}.tsx`: GPU `scaleX`/`translateX` slider, frame-1 jump & resume guard fixes, single-dimming disabled state, `TactilePressable` + snappy tab lift.
- `src/social/components/{socialUi,LocalSocialOverlay,SocialReplayHost,LeaderboardModal,ReplayTheaterModal,SharedReplayLandingModal,UsernameModal,RivalComparisonCard}.tsx`: Retained modal/sub-modal refs + `useModalMotion`, `AnimatedDisclosure`, `LivingBreath`, `geometricShakeKeyframes`, SVG `strokeDashoffset` rival graph draw-on, GPU scrubbers/progress bars, `TactilePressable`.
- `src/components/{Game,MainMenu,SettingsSheet,KeybindingSheet,SongSwitcherPill,RollingNumber,RoundFunPrompt,InkStrokeDraw}.tsx`, `src/components/audio-studio/**`, `src/dev/{RewardsStudioHost,studioUi}.tsx`, `app/{dev/fx,clip-render,_layout}.tsx`: Full token, GPU, `TactilePressable`, `AnimatedDisclosure`, `useModalMotion`, and `STAYS` compliance.
