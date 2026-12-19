# principles-audit-spire-prism

Comprehensive Disney-12 Animation Principles, Reduced-Motion (`STAYS` / `reducedFadeMs` / `reducedStaggerDelay`), Battery (`useAppActive`, `cancelAnimation`, GPU-only `transform`/`opacity`), Tactile Tabletop Press, Modal Exit Choreography, and Sound-to-Picture Sync overhaul across **all 24 live Starfall Summit (`src/spire/**`) UI files** + `src/spire/engine/reelSoundtrack.ts`.

> **Scope note (Prism Mode):** `src/prism/**` and `app/dev/prism.tsx` were intentionally removed in `v0.1.354` (`83037d17`) and do not exist on `origin/main` (`v0.1.432`). Per coordinator sync (#35), zero Prism code or shots were re-added; 100% of this audit and fix pass covers every live Starfall Summit surface including the 3 new `v0.1.432` components (`SpireSwapForgePanel.tsx`, `SummitBlueprintVaultCard.tsx`, `spireUi.tsx`).

Scores are **Response / Readability / Motion / Staging / Rhythm / Identity / Sync**.

## Scores Across All 9 Captured Surfaces

| Surface (Shot) | Before | Final | Compare & Reduced Sheets |
|---|---|---|---|
| `spire-reward-draft` | 6/6/5/5/5/8/7 | **9/9/9/9/9/9/9** (`r2`) | `motion-out/spire-reward-draft/r2/compare-before-vs-r2.png`, `motion-out/spire-reward-draft/reduced` |
| `spire-shop-buy` | 8/7/6/6/6/8/8 | **9/9/9/9/9/9/9** (`r1`) | `motion-out/spire-shop-buy/r1/compare-before-vs-r1.png` |
| `spire-end-victory` | 7/7/6/7/6/8/8 | **9/9/9/9/9/9/9** (`r1`) | `motion-out/spire-end-victory/r1/compare-before-vs-r1.png`, `motion-out/spire-end-victory/reduced` |
| `spire-campfire-rest` | 8/8/6/8/7/9/8 | **9/9/9/9/9/9/9** (`r1`) | `motion-out/spire-campfire-rest/r1/compare-before-vs-r1.png`, `motion-out/spire-campfire-rest/reduced` |
| `spire-highlight-reel` | 8/7/6/8/7/9/5 | **9/9/9/9/9/9/9** (`r1`) | `motion-out/spire-highlight-reel/r1/compare-before-vs-r1.png`, `motion-out/spire-highlight-reel/reduced` |
| `spire-group-photo` | 7/7/4/7/6/9/8 | **9/9/9/9/9/9/9** (`r1`) | `motion-out/spire-group-photo/r1/compare-before-vs-r1.png`, `motion-out/spire-group-photo/reduced` |
| `spire-preview-tabs` | 5/6/3/5/5/8/8 | **9/9/9/9/9/9/9** (`r1`) | `motion-out/spire-preview-tabs/r1/compare-before-vs-r1.png` |
| `spire-swap-forge` | 6/7/5/6/6/8/8 | **9/9/9/9/9/9/9** (`r1`) | `motion-out/spire-swap-forge/r1/compare-before-vs-r1.png` |
| `spire-blueprint-vault` | 6/6/5/6/6/8/8 | **9/9/9/9/9/9/9** (`r1`) | `motion-out/spire-blueprint-vault/r1/compare-before-vs-r1.png`, `motion-out/spire-blueprint-vault/reduced` |

## Baseline Critique (`before`)

Authentic baseline captures on `5f6c6db5` (`v0.1.432`, viewport `390×844`, port `8105`) verified every code-level defect:

1. **Exit curves & 1-frame swap stalls (`SpireMotion.tsx` — `spire-campfire-rest`, `spire-end-victory`):** `useSpireScreenTransition` and `SpireCrossfadeSwap` exited with `EASE.ui` (ease-out, decelerating into nothing) instead of ease-in (`EASE.exitSoft`), and waited on `setTimeout(..., outDur + 16)` causing a visible 2-frame empty brown void (`f7→f9` on Campfire; `f8` stuck on faded old screen on End Victory).
2. **Instant modal unmount (`SummitGroupPhotoModal.tsx` — `spire-group-photo`):** `if (!visible) return null` produced **35× `POP-OUT` at f68** on Close with zero exit animation; backdrop switches hard-cut in 1 frame; `handleRandomize` used non-deterministic `Math.random()`.
3. **Audio leading picture & opacity bounce (`SummitHighlightReelModal.tsx` + `reelSoundtrack.ts` — `spire-highlight-reel`):** `sting:blast-powder` fired at `f0` / `sting:snowball` at `f28` (0 ms) while `WeaponArsenalShowcase` did not enter until `+180 ms`; `GoldenStarburst` drove opacity from a bouncing spring; diagonal whip-wipe cut harshly at start/end; `LiveSoundtrackPill` pulsed aggressively without `EASE.drift`; `FighterAvatar` instances lacked `appActive && !reduced && !closing` gating; 11 controls used raw `TouchableOpacity`.
4. **Hard-cut tabs, stages & claims (`SpireRewardScreen.tsx`, `SpireEncounterPreview.tsx`, `SpireSwapForgePanel.tsx`, `SummitBlueprintVaultCard.tsx`):**
   - `spire-reward-draft`: 0-frame hard cut on `Results → Weapon`, zero card stagger, 18× `JUMP` on claim.
   - `spire-preview-tabs`: 0-frame hard cut (`Brief → Enemy → Belt`).
   - `spire-swap-forge`: 7× `POP-OUT` at `f28` on claiming a forged swap.
   - `spire-blueprint-vault`: 0-frame picker disappearance on Save; broken `1 → 1` no-op opacity under reduced motion.
5. **Competing impulse & double coin pop (`SpireShop.tsx`, `SpireHeader.tsx` — `spire-shop-buy`):** Buying a weapon expanded the outer row UP (`1.08×`) against the `SOLD` stamp slamming DOWN, and `SpireHeader` fired both `SpireStatPop` and `SpireCountUp`'s finish bump on the same coin decrement.
6. **Additional Spire-wide defects fixed across remaining components:**
   - `SpireMode.tsx`: Co-Op mid-climb phase transitions bypassed `roomTx.go` / `screenTx.go`.
   - `SpireBeltBar.tsx`: `key={`${w.id}-${i}`} value={`${w.id}-${i}`}` remounted `SpireStatPop` on reorder (dead animation) and inspector used unmounting `PopIn`.
   - `SpireSetup.tsx`: `starTwinkle` used raw `Easing.inOut(Easing.sin)` & magic durations; Co-Op sat outside `SpireCrossfadeSwap`; `resumeCard`, `showSeedTools`, `confirmAbandon`, and `confirmStartKind` hard-cut.
   - `spireUi.tsx`: `SpireFolderTabs` used raw `Pressable` (`opacity: 0.9` snap); `SpireCoopReadyBanner` popped in/out without `AnimatedDisclosure`.
   - `SpireEndScreen.tsx`: `crestOp` skipped fade under reduced motion; `HighlightReelModal` unmounted early on close without retaining `lastHighlightPlanRef`; raw `TouchableOpacity` CTAs and hardcoded `380 ms`.
   - `SpireFighterPicker.tsx`: Restored tactile press + crisp selection hop (`liftY`/`popScale` + `cancelAnimation`) and subtle selected-only `SpireLightweightBreath`; wrapped passives in `AnimatedDisclosure`.
   - `SpireCampfire.tsx`: Added calm `STAYS` ring opacity pulse under reduced motion, `PHASE.uiGatherMs` / `EASE.anticipate` dip before heal burst, and `SpireInlineDrawer` on belt bar.
   - `SpireTreasure.tsx`: Aligned inner `SpireStaggerItem` `baseDelayMs` to `MS.feedback` (eliminating 48 ms hollow-card window) and migrated `ringOp` to `stayDelay`/`staySequence`/`stayTiming`.
   - `SpireMap.tsx`: Derived `bobPeriodMs` & `bobPhase` from `seedFromKey(node.id)` + `IDLE_LOOP.primePeriodsMs` × `IDLE_LOOP.goldenSwayRatio`; wrapped Co-Op vote pins in `PopIn` (`bottom-left`/`bottom-right`).
   - `SpireCoopBanner.tsx`, `SpireCoopLobby.tsx`, `CoopDamageComparisonCard.tsx`: Eliminated every raw `TouchableOpacity` (zero remaining across all 24 `src/spire/components/` files), added 3P–8P squad heart `SpireStatPop`, `AnimatedDisclosure` on inline confirmation/status bars, `SpireCrossfadeSwap` on lobby join/room swap, and staggered damage cards.

## Brief

```
SURFACE   All 24 Starfall Summit UI files + reelSoundtrack.ts (9 captured Playwright shots)
GOAL      Achieve 100% Disney-12, WCAG reduced-motion (STAYS), battery lifecycle, tactile press,
          modal content-leads-exit, and audio-to-picture sync parity across Starfall Summit.
HERO      Clean physical continuity: ease-in exits handing off via finish callback with zero
          blank frames, crisp single-beat hero stamps (SOLD, Blueprint Seal, Weapon Claim),
          and frame-locked Highlight Reel weapon stings.
MOTION    Exits: EASE.exitSoft via stayTiming finish callback (runOnJS) + OVERLAP.primaryMs safety.
          Staggers: STAGGER.card / STAGGER.item via reducedStaggerDelay (0 under reduced motion).
          Modals: useModalMotion / SpireModalShell with independent backdrop + content-leads-exit.
          Idle loops: IDLE_LOOP.primePeriodsMs * goldenSwayRatio, subtle <= uiAmbientScaleMax,
          strictly gated on appActive && !reduced && !closing with cancelAnimation cleanup.
SOUND     pickReelEntranceStings(..., MS.quick) on spotlight beats so sting #0 lands at 180 ms
          (f12.7 / f39.2), locked to WeaponArsenalShowcase entrance — never before picture.
BANNED    Raw TouchableOpacity, Math.random(), raw useFrameCallback, ease-out exits, outDur+16
          swap stalls, spring-driven opacity, if (!visible) return null modals, competing pops.
REDUCED   Calm STAYS opacity crossfades (reducedFadeMs), 0 stagger delay, 0 translate/scale
          wobble, calm STAYS shutter/campfire pulses, fighter rigs frozen (animate={false}).
```

## Rounds & Visual Verification

- **Round 1 (`r1`, all 9 surfaces captured & visually inspected on `contact.png` + `compare-before-vs-r1.png`):**
  - `spire-group-photo`: **35× `POP-OUT` eliminated**; modal sheet exits over `f68→f78` (`opacity 1→0` in 6f/96 ms, independent backdrop fade `f71`, clean unmount `f79`); Polaroid backdrop crossfades smoothly at `f25`.
  - `spire-highlight-reel`: Weapon entrance stings shifted from `f0`/`f28` → **`f12.7`/`f39.2`** (`~180–200 ms`, frame-locked to arsenal cards); `GoldenStarburst` opacity decoupled (`0.01→0.65` monotonic while scale overshoots `+8%`); whip-wipe feathered (`opacity 0.47→0.9→0.32`).
  - `spire-campfire-rest`: Outgoing `Rest`/`Forge` exit with **`ease-in`** (`f1→f7`, unmount `f8`), incoming `Ready to Climb!` mounts immediately on **`f8`** (`ease-out` `f8→f16`) — **0 blank stall frames**.
  - `spire-end-victory`: Outgoing boss victory screen exits with `EASE.exitSoft` (`f1→f7`) and swaps cleanly on `f8` via `runOnJS` callback (fixing the `before` `f8` stall).
  - `spire-shop-buy`: Single crisp `SOLD` stamp slam (`-14°→-4°`, `+10%` overshoot, `f0→f25`), zero competing outer row bounce, single `Gear 2/6` pop (`f0→f16`), single header coin decrement pop per purchase.
  - `spire-preview-tabs`: Smooth `SpireCrossfadeSwap` on `Brief → Enemy` (`f0→f14`) and `Enemy → Belt` (`f27→f42`), 0 `POP-IN`/`POP-OUT`.
  - `spire-swap-forge`: **7× `POP-OUT` eliminated**; reroll crossfades (`f0→f14`) and forge claim smoothly transitions into `WEAPON SWAP FORGED!` (`f27→f43`).
  - `spire-blueprint-vault`: Option cards exit cleanly (`f0→f5`, `ease-in`) before gold seal slam (`f6→f14`, `SCALE.slam → 0.94 → 1`).
  - **Defect caught by inspecting `spire-reward-draft` `r1/report.md`:** `#spire-draft-reroll "Reroll (20)"` logged `POP-OUT f32` because the reroll action bar sat outside `<SpireCrossfadeSwap>`.
- **Round 2 (`r2`, `SpireRewardScreen.tsx` + `spire-reward-draft` re-captured & compared):**
  - Wrapped both weapon Reroll and evolution Reroll header actions in `<AnimatedDisclosure visible={!reward.*Claimed} travelY={-4}>`.
  - Re-captured `motion-out/spire-reward-draft/r2` and compared via `compare-before-vs-r2.png`: **`POP-OUT f32 · #spire-draft-reroll` completely eliminated**; Results exits cleanly (`f0→f5`), 3 draft cards cascade top-to-bottom (`f6→f14`), and claim fades out Reroll + offers cleanly (`f32→f38`).
- **Reduced Motion (`--reduced`, 6 key surfaces captured & inspected):**
  - `spire-campfire-rest/reduced`: Calm `STAYS` halo opacity pulse (`0→0.65→0` in 11f/176 ms) + pure fade swap (`f0→f10`).
  - `spire-blueprint-vault/reduced`: `#spire-blueprint-saved-seal` fades cleanly `opacity 0→1` in 5f/80 ms (fixing the broken `1→1` snap).
  - `spire-group-photo/reduced`: Calm `STAYS` shutter pulse (`0→0.28→0`, 11f/176 ms), smooth `1→0` modal exit (`f68→f71`), ambient fighter motion cut from `3965 px/f` → `33 px/f`.
  - `spire-highlight-reel/reduced`: 0 ambient rig motion, calm opacity transitions (`GoldenStarburst` `0.01→0.65`), zero whip-wipe sweep.
  - `spire-end-victory/reduced` & `spire-reward-draft/reduced`: Pure `FADE-ONLY` transitions with zero translate/scale motion and collapsed stagger.

## Verification

- **Unit tests:** `__tests__/spirePrismPrinciples.test.tsx` (12 tests guarding `reelSoundtrack` `MS.quick` offset, synchronous live children in `SpireCrossfadeSwap`, `SpireCountUp` `bumpOnFinish`, `SpireLightweightBreath`, `SpireFolderTabs`, `SpireBeltBar` reorder/drawer, deterministic `SummitGroupPhotoModal`, `SpireCoopBanner` 3P–8P disclosures, and static zero-`TouchableOpacity`/zero-`Math.random`/zero-raw-`useFrameCallback` checks across all 24 `src/spire/components/` files) + all existing Spire Jest suites.
- **Guardrails & full fast test suite:** `npm run verify:guardrails && npm run test:fast -- --maxWorkers=4`.
