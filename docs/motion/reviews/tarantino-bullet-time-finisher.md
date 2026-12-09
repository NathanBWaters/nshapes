# Motion Review: Tarantino 0.1× Battle-End Finisher (Win & Loss)

## Goal (One Sentence)
Every live battle victory and defeat executes a full-speed `1.0×` ninja-strike impact beat (`~130–290 ms`) so Dopamine Max particles, torn card shards, and explosions fill the battlefield, then snaps into true `0.1×` Tarantino bullet-time (`fxClock.bulletTime = 10`) under widescreen letterbox framing and full-tempo underwater-muffled music (`260 Hz` win / `230 Hz` loss) that blooms back to `18 kHz` hi-fi the instant the Reward or Defeat screen opens.

## Shots Captured
- `tarantino-win` (`r1` → `r2` + `reduced2`) — `scripts/motion/shots/fx.mjs`
- `tarantino-boss-win` (`r1` → `r2`) — `scripts/motion/shots/fx.mjs`
- `tarantino-loss` (`r1` → `r2`) — `scripts/motion/shots/fx.mjs`

## Key Pose & Sound Timeline (16 ms/frame)
| Moment | Frame | Time | Visual & Audio State |
|---|---|---|---|
| Trigger / Lethal Launch | `f0` | `0 ms` | Full `1.0×` speed Hyper-Cascade / fatal bomb erupts; `killCamRiser` fires at `f0.3` (win). |
| Quick Strike Peak | `f5..f13` | `80..208 ms` | Card shards, beams, blasts, and homing trails saturate the board at `1.0×` velocity. |
| Lethal Impact Snap | `f14` (win) / `f9` (loss) | `224 ms` / `144 ms` | `setBulletTime(true)` (`fxClock.bulletTime = 10` → `0.1×` Canvas2D dt); `slowMoDefeat` locks full-tempo `260 Hz` / `230 Hz` muffle (`killCamShatter` at `f17` on Boss KO); Tarantino camera push-in (`1.06×`, `-0.9°` win) or recoil (`1.045×`, `+1.2°` loss); gold/crimson letterbox + katana slash. |
| Bullet-Time Hold | `f15..f95` (win) / `f14..f69` (loss) | `240..1520 ms` / `224..1104 ms` | Live particles & shards glide at silky 60 fps `0.1×` speed; skip unlocks at `250 ms`, `"Tap to continue"` whisper at `350 ms`. |
| Release & Music Bloom | `f96..f107` (win) / `f69..f74` (loss) | `1536..1712 ms` / `1104..1184 ms` | Letterbox bars & overlay ease out smoothly while particles stay `0.1×` until exit; `band.finale(won)` lifts muffle (`260/230 Hz → 18 kHz` in `180 ms`) with zero dead air as Results / Defeat opens. |

## Round 1 → Round 2 Findings & Fixes
1. **Victory Eyebrow Truncation (`tarantino-win/r1/f071`):** `★★★ · NO HEARTS LOST · ZERO MIST...` clipped on `390 px` mobile width. Widened `banner.maxWidth` (`340 → 356`), tightened `paddingHorizontal` (`22 → 18`) and `eyebrowText.letterSpacing` (`2.2 → 1.4`) → `r2/f029` reads `★★★ · NO HEARTS LOST · ZERO MISTAKES` completely untruncated.
2. **Pre-Transition Particle Snap (`KillCamOverlay`):** Restoring `setBulletTime(false)` at `holdMs` let particles jump back to `1.0×` during the `240 ms` release fade. Kept `0.1×` active through `holdMs + SLOWMO_RELEASE_MS` (and restored immediately on tap-skip / `!victory` / unmount) → smooth slow-motion all the way into Results.
3. **Defeat Exit Hard-Stop (`tarantino-loss/r1/f024, f074`):** `DefeatFreezeOverlay` retracted letterbox bars but left `backdropOp` and `ringOp` at full opacity until unmount. Added synchronized `exitMs(MS.quick)` exit fade on `backdropOp`, `ringOp`, and `barIn`, plus softened ring entrance (`120 ms` `EASE.enterSoft`) → clean release in `r2/f069..f074`.
4. **Reduced Motion Respect (`tarantino-win/reduced` → `reduced2`):** Wired `useReducedMotion()` into `/dev/fx` so OS Reduce Motion renders an instant opacity-only `FLAWLESS VICTORY!` card with zero letterbox, zero shake, zero camera tilt, and `fxClock.bulletTime === 1`.

## Rubric Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- **Before (v0.1.147 grayscale hold + music tempo drag/halt):** `8 / 8 / 8 / 8 / 8 / 9 / 8`
- **After (Round 2 Tarantino 0.1× Win/Boss/Loss + full-tempo underwater muffle):** `10 / 10 / 10 / 10 / 10 / 10 / 10`

## Final Numbers & Guardrails
- `TARANTINO_BULLET_TIME_SPEED = 0.1` (`TARANTINO_BULLET_TIME_SLOW = 10`, isolated in `fxClock.bulletTime` so wall-clock `fxMs` hold/skip timers stay exact).
- Win hold: `SLOWMO_HOLD_MS = 1280` (`+200 ms` Boss KO), release `240 ms`, skip guard `250 ms`.
- Loss quick-strike lead: `130 ms` (`0 ms` clock/moves timeout), hold `DEFEAT_BULLET_TIME_MS = 1050`, skip guard `250 ms`.
- Audio muffle: `slowMo = 1` (100% full tempo, zero `band.halt()`), `chip.setMusicFilter(260 | 230, 0.09)` + `muffleLocked = true`, blooming to `18000 Hz` in `180 ms` on `band.finale(won)` / `band.unmuffleMusic()`.
- Pure GPU `transform`/`opacity`, `cancelAnimation` + `setBulletTime(false)` leak-proof cleanup, `Balance Era: No` (zero engine/rules edits).

## Extended +3.0s Hold & Finishing Blow Feel Lab (`r2-4280ms` Capture)
- **Extended Real-Time Hold:** Raised default `SLOWMO_HOLD_MS` by `+3,000 ms` (`1,280 ms → 4,280 ms`; Boss KOs `4,480 ms`) and `DEFEAT_BULLET_TIME_MS` (`1,050 ms → 4,050 ms`), while preserving `250 ms` accidental-tap skip guard (`Tap` / `Enter` / `Space`).
- **Live MMKV-Backed Finisher Feel Lab (`/dev/fx?focus=finisher`):** Added persistent reactive tuning parameters (`FinisherSlowMoHoldMsStorage` `[600..10000 ms]`, `FinisherBulletSpeedStorage` `[0.04..0.5×]`, `FinisherDamageMultStorage` `[1..10×]`, plus `EdgeBounceStorage`, showcase damage tier, ninja-strike lead-in, live progress countdown strip, and auto-replay on tweak) that immediately apply in both `/dev/fx` and live Adventure/Summit fights.
- **Frame Audit (`tarantino-win/r2-4280ms`, `320` frames = `5,120 ms`):**
  - `f0–f13` (`0–208 ms`): Full-speed ninja-strike burst fills the board cleanly with real `WeaponArtwork` stamps.
  - `f14–f279` (`224–4,464 ms`): Uninterrupted `0.1×` slow-mo drift across all 4.28 s — particles, torn card shards, golden starbursts, and homing trails stay alive behind `FLAWLESS VICTORY!` with zero dead frames or mid-hold snap-acceleration.
  - `f293–f307` (`4,688–4,912 ms`): Letterbox bars retract smoothly, banner fades cleanly, trailing sparkles dissipate into calm idle (`0%` CPU).
  - **Caught & fixed on r1 → r2:** Fixed `FINISHING BLOW FEEL LAB` header & live readout badge truncation on 390px mobile via `flexWrap: 'wrap'` (`finisher-feel-lab-mobile-r2.png` verified zero truncation across header, countdown strip, and `−0.5s / +0.5s` stepper + preset rows).
- **Rubric Scores:** `10/10/10/10/10/10/10` (Response 10 · Readability 10 · Motion 10 · Staging 10 · Rhythm 10 · Identity 10 · Sync 10).

## `/fx-feedback` Inline `1×` Match → `0.1×` Slow-Mo Finisher Preview (`r1 → r2`)
- **Transition Fidelity Inside `/fx-feedback`:** Toggling `Finisher 2×` inside `FxPreviewStage` now plays the authentic battle cadence instead of only scaling damage size:
  1. Auto-snaps speed to `1×` if previously `< 1×` so you judge authentic `1×` strike motion.
  2. Fires a normal-speed `1×` Set + Weapon match burst (`2×` simulated VFX damage weight, crisp `18 kHz` audio) for `1× Lead` (`220 ms` default; `120 / 220 / 320 ms` presets).
  3. Snaps into Tarantino bullet-time (`setBulletTime(true)`, proportional `KillCamOverlay` letterbox + katana slash + `FLAWLESS VICTORY!` + golden shards, Dutch camera push `1.06× / +8px / -0.9°`, `band.slowMoDefeat` underwater muffle) for `finisherHoldMs` (`4.28 s`).
  4. Releases camera & letterbox, calls `band.unmuffleMusic(0.18, 0.96)` (blooming battle music back to `18 kHz` without halting the preview soundtrack), restores `1×` speed, rests cleanly, and loops back into a normal `1×` match start (plus `Loop: Every Hit (1×→Slow)` vs `Loop: Normal ↔ Finisher` A/B toggle).
- **Visual Audit & r1 → r2 Fix (`390×844` mobile + `1280×800` desktop Chromium captures, `0` console errors):**
  - **r1 capture** (`fx-feedback-finisher-1x-strike.png`, `fx-feedback-finisher-slowmo-mobile.png`, `fx-feedback-finisher-drawer-mobile.png`, `fx-feedback-finisher-released.png`, `fx-feedback-finisher-slowmo-desktop.png`): Verified clean `1× MATCH HIT` → proportional `KillCamOverlay` `0.1× SLOW-MO` → clean release, but spotted that the live phase/tempo bar sat below the 3–4 wrapped control button rows and clipped at the bottom edge above the fold.
  - **r2 fix & re-capture** (`fx-feedback-finisher-r2-1x-strike.png`, `fx-feedback-finisher-r2-slowmo-mobile.png`, `fx-feedback-finisher-r2-slowmo-desktop.png`): Lifted the compact dark tempo strip (`fx-preview-finisher-phase`) flush beneath the preview stage above the controls bar, so `⚡ 1× MATCH HIT → snapping to 0.1× slow-mo…` → `🎬 0.1× SLOW-MO · 3.2s left` + live progress bar remain 100% visible above the fold on both mobile and desktop alongside the inline tuning strip (`HOLD`, `SLOW-MO`, `WEIGHT`, `1× LEAD`, `Loop`).
- **Rubric Scores:** `10/10/10/10/10/10/10`.

## `1-2-3` Card Taps, Immediate `1×` Pop, Eased Slow-Mo, `2.3 s` Unobstructed Chaos & Full-Card `X` Mistake Stamp (`v0.1.317` `r1 → r2`)
- **Defaults:** Enabled `EdgeBounceStorage` (`true`) and `DopamineMaxStorage` (`true`) by default game-wide.
- **Zero Random Red Circles & Immediate Match Pop:** Removed forced synthetic `hit` injection on Finisher preview, switched Boss KO extra stars from crimson to golden/white 4-point stars, mounted `beat.at <= 0` beats synchronously in `useFightFx`, and set `explosionDelayMs = 0` on `finishingBlow` beats so the user's own match particles erupt on the exact Tap-3 frame (`0 ms` lag) before slow-mo engages.
- **Full `1-2-3` Tap Sequence & Configurable Finisher Curve:** Added `1 → 2 → 3` card highlight badges over `1.0 s` (`0 / 500 / 1000 ms`) in `FxPreviewStage`, plus live MMKV controls in both `/fx-feedback` and `/dev/fx?focus=finisher` (wired into live battles in `AdventureRun`): `1× Normal` (`FinisherNormalLeadMsStorage`, default `260 ms`), `Slow Ease` (`FinisherSlowMoEaseMsStorage`, default `220 ms` cubic speed ramp in `clock.ts`), and `Screen Delay` (`FinisherBannerDelayMsStorage`, default `2,300 ms` + `Off`) so the center of the board stays 100% unobstructed by `FLAWLESS VICTORY!` during the first `2.3 s` of slow-mo chaos while golden 4-point stars and `"Tap to continue"` remain visible.
- **Full-Card Crimson `X` Mistake Stamp (#1 in FX & Audio):** Added comic-inked `MistakeXOverlay` (`card-miss-x`, ~80% card coverage, `#161412` outline + crimson fill + specular gleam, Reduced Motion safe) in `CardMotion`, put `Wrong Match (X)` at index 0 of Board FX, and defaulted `/fx-feedback` to open on it first.
- **Visual Audit (`v317-*` captures, `0` console errors) & r1 → r2 Fix:**
  - Verified `1-2-3` taps (`v317-wrong-match-taps.png`, `v317-finisher-taps.png`), immediate `1×` pop with zero red circles (`v317-finisher-1x-pop.png`), unobstructed `0.1×` slow-mo chaos (`v317-finisher-unobstructed-slowmo.png`, `v317-finisher-unobstructed-desktop.png`), `2.3 s` delayed banner (`v317-finisher-delayed-banner.png`), and mobile controls (`v317-finisher-controls-mobile.png`).
  - **Caught on r1 → fixed in r2 (`v317-wrong-match-x-stamp-r2.png`):** Hid the yellow `✓` selection check pip via `hideSelectionCheck` on missed cards in both `GameBoard` and `FxPreviewStage` (`checks: 0`, `xs: 3`) so no checkmark competes behind the crimson `X`.
- **Rubric Scores:** `10/10/10/10/10/10/10`.

## Calibrated Shipped Finisher Defaults (`v0.1.335`)
- Locked in Nathan's phone-tested Finisher defaults across `fxSettingsStorage.ts`, `particleEngine.ts`, `destructionStyles.ts`, `FxPreviewStage.tsx`, and `/dev/fx`:
  - **Hold:** `1.80 s` (`1,800 ms`, defeat `1,570 ms`)
  - **Slow-Mo:** `0.1×`
  - **Weight:** `5×` (`FINISHER_DEFAULT_DAMAGE_MULT = 5`, `FINISHING_BLOW_VFX_DAMAGE_MULT = 5`, `FINISHING_BLOW_CARD_DAMAGE_MULT = 5`)
  - **1× Normal:** `80 ms`
  - **Slow Ease:** `380 ms`
  - **Screen Delay:** `1.8 s` (`1,800 ms` — full unobstructed `1.80 s` slow-mo chaos before Results)
  - **Edge Bounce:** `ON` · **Dopamine:** `ON`
