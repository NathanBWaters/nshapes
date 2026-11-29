# Motion Review — Spotlight Coach (`spotlight-combat`, `spotlight-hand`)

**Surface:** `spotlight-coach` (Shared UI — just-in-time Clair-Obscur × Storybook guided walkthroughs across Combat, Adventure menus, and Starfall Summit)
**Shots:** `spotlight-combat`, `spotlight-hand` (`scripts/motion/shots/spotlight.mjs`, route `/dev/spotlight`)
**Tokens used:** `MS.feedback`, `MS.quick`, `MS.move`, `MS.panel`, `MS.hero`, `OVERLAP.primaryMs`, `OVERLAP.secondaryMs`, `OVERLAP.tertiaryMs`, `OVERLAP.uiContentMs`, `OVERLAP.exitContentLeadMs`, `EASE.ui`, `EASE.enter`, `EASE.enterSoft`, `EASE.popSoft`, `EASE.drift`, `EASE.exitSoft`, `SPRING.snappy`, `SCALE.pop`, `ACCESSIBLE.fadeMs`, `STAYS`, `exitMs`, `reducedMs`.

## Baseline (`before`) Findings
1. **Unmounted Pop-Out (`POP-OUT`, 10–11 elements on `f56` / `f54`):** Completing or dismissing a tour immediately returned `null`, causing the dark cutout scrim, focus halo, pointing hand, and fighter dialogue card to vanish in 1 frame with zero exit choreography.
2. **Inverted Beckoning Vector on `PointingHand` (`direction === 'down'`):** Outer `rotator` rotated 180° while `AXIS_OFFSET` also negated Y, causing the pointing glove to bob upward away from the target instead of beckoning toward the glowing button; `44×44` silhouette also read slightly small.
3. **Focus Halo Flashed on `f0`:** `SpotlightFocusRing` appeared at full opacity on `f0` before the dark cutout scrim began dimming.
4. **Speaker Badge Truncation & Low-Contrast Escape Hatch:** `"Orange Tabby"` clipped to `"Orange T..."` under the 56 px portrait, and `"Exit guides"` read faint on `#1D1A17`.

## Changes Applied (`r1` → `r2`)
1. **Content-Leads-Scrim Exit (`SpotlightOverlay.tsx`):** Retained `renderedSession` during a non-blocking (`pointerEvents="none"` on frame 0) exit pass: dialogue card, portrait, focus halo, and pointing hand fade/slide out over `exitMs(MS.quick)` (`112 ms`, `EASE.exitSoft`), leading the cutout scrim dissolve (`OVERLAP.exitContentLeadMs = 48 ms` + `exitMs(MS.feedback) = 112 ms`) until `scrimO` reaches `0.00` before unmount. Active step-to-step measurement holds the current view without triggering a false exit.
2. **Unified `PointingHand` Vector & Scale (`PointingHand.tsx`, `geometry.ts`):** Removed duplicate axis negation so local `-Y` (`translateY: -8 * bob.value`) always beckons directly toward the spotlighted control in all 4 orientations; enlarged inked tabletop glove to `52×52` with a crisp `2.8 px` ink outline and tighter `2 px` halo gap; eased `bob`/`ripple` down on exit to remove `HARD-STOP f54`.
3. **Synced Focus Ring Entrance (`SpotlightOverlay.tsx`):** Wrapped focus halo + pointing hand in `ringO` delayed by `OVERLAP.primaryMs` (`32 ms`) so the world dims first (`f1`), the golden halo blooms (`f3`), the dialogue card + fighter arrive (`f4`), and the beckoning hand joins (`f7`).
4. **Readability & Accessibility Polish (`SpotlightOverlay.tsx`):** Added `SHORT_SPEAKER_NAME` (`Tabby`, `Sly Fox`, `Badger`, `Penguin`, `Corgi`, `Pelican`) so badges never ellipsis-clip, framed `Exit guides` in a legible pill (`#E3DACB`), and verified clean `ACCESSIBLE.fadeMs` (`80 ms`) reduced-motion paths with zero continuous bobbing or pulsing (`--reduced`).

## Verification (`before` → `r2` + `reduced`)
- **`spotlight-combat` (`r2`):** **0 machine hints** (down from 10 `POP-OUT` + 1 `FADE-ONLY`). `#spotlight-cutout` smoothly animates `opacity 0 → 1 → 0` (`f0 → f64`, unmounts `f67`).
- **`spotlight-hand` (`r2`):** **0 machine hints** (down from 11 `POP-OUT` + 1 `FADE-ONLY`; `r1`'s `HARD-STOP f54` eliminated). Real tap-through on `sandbox-interactive-btn` registers `(tapped 1×)` on `f54` and triggers the smooth exit.
- **Reduced motion (`--reduced`):** Both shots complete clean `80 ms` opacity crossfades on enter and exit with zero continuous looping motion.

## Scores (Response / Readability / Motion / Staging / Rhythm / Identity / Sync)
- **Before:** `7 / 7 / 5 / 6 / 5 / 8 / 6`
- **After (`r2`):** `9 / 9 / 9 / 9 / 9 / 10 / 9`

## Audit Polish Pass (`r3`)
- Pinned top-docked combat portrait to top-left (`dialogueRowTop: { alignItems: 'flex-start' }`) so Tabby & fighters never hang below the top dialogue card over the board when docked at top.
- Added `260 ms` post-settle stability re-measure in `SpotlightContext.tsx` so targets inside sliding `MotionModal` sheets (e.g. `SkillTree` Buy button) lock pixel-exact onto their resting position.
- Verified `spotlight-combat [r3]` (`f0 → f64`, 0 hints) and `spotlight-hand [r3]` (`f0 → f62`, 0 hints) contact sheets: crisp top-left alignment, zero pop-out, zero overlap.

## Face-Portrait & Multi-Viewport Geometry Pass (`r4`)
- Upgraded portrait medallion in `SpotlightOverlay.tsx` to zoomed per-fighter face-crop (`FighterAvatar closeup="face"`) inside circular clipping `avatarFrame` (`borderRadius: 999`, `overflow: 'hidden'`), restyled passive `Tap it!` into a dashed-gold status pill distinct from clickable yellow CTAs, tamed outer ring glow to opacity-only pulse, and added live `onLayout` card height + 2D wide-screen docking + stability settle loop (`80 ms` × 2 reads `<= 1 px`, max `640 ms`) + scroll/resize re-measure.
- Verified `spotlight-combat [r4]` (`f0 → f64`, unmounts `f67`, **0 machine hints**) and `spotlight-hand [r4]` (`f0 → f62`, unmounts `f65`, **0 machine hints**) contact sheets: zoomed circular Tabby face reads crisply on both top-left and bottom-right docks with zero corner clipping, single-row CTAs (`Perfect Parry?` / `Ready!`), clean step-2 nod, distinct `Tap it!` pill, and smooth content-leads-scrim exit.
