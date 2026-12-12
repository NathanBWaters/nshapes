# Motion Review: `map-world-healing`

## Brief

```
SURFACE   map-world-healing · shot map-world-healing · seen after every battle & on map return

GOAL      Show every cleared battle visibly healing the alien-wrecked world —
          restoring Earth (Worlds 1–2) into sunlit origami blooms and
          overcutesifying the alien empire (Worlds 3–5) with pastel bows,
          smiling potted flowers, and gold-stitched roads. When returning to
          the map after clearing 1+ battles, replay the entire healing wave
          from the player's persisted lastSeenMapLevelId up to the new frontier.

REFERENCE Paper Mario pop-up book fold-ups + Disney squash-and-stretch,
          follow-through, and overlapping action (SPRING.lively / SPRING.playful,
          EASE.enterSoft, OVERLAP.primaryMs stagger).

HERO      The scalloped golden-coral Paper Magic Healing Wave sweeping upward
          as dark alien craters/wreckage squash down and Paper Mario origami
          blooms / cutesified ribbons fold up behind it.

POSES     f0    Map lands at the last-seen frontier (1-1); gloomy alien veil
                hangs above the scalloped wave; craters flank uncleared stages.
          f19   Fighter leaps along the road toward Battle 2 while camera
                glides smoothly upward; bottom-left "Healing World 1/3 · Skip ▸"
                pill tracks progress clear of bottom-right action buttons.
          f28   Stage 1-2 heals: expanding golden shockwave + 5 curved confetti
                petals fire on arrival; left & right craters squash-vanish while
                origami flower blooms fold up with +3% spring overshoot; gloom
                curtain translates smoothly upward ahead of the wave.
          f67   Stage 1-3 heals in rhythm: road lights gold, blooms unfold on
                staggered flank timing (0 ms primary / OVERLAP.primaryMs + 35 ms
                secondary), camera keeps the active stage in the sharp focal band.
          f105  Stage 1-4 heals (weaponGet flourish) and frontier settles cleanly;
                tapping Skip or enabling reduced motion settles immediately.

MOTION    gloom curtain: GPU translateY-only (`top: -mapHeight`, zero height
                         reflow) · MS.panel + 80 · EASE.enterSoft
          shockwave:     scale 0.28 → 1.95 · MS.move + 110 · EASE.enterSoft
                         + 5 curved confetti petals · MS.panel + 60 · EASE.enterSoft
          paper fold-up: wrecked prop squashes scaleY 1 → 0.25 & fades (160 ms);
                         healed origami bloom unfolds rotateX -74° → 0° +
                         scaleY 0.25 → 1.0 · SPRING.playful (+3% overshoot)
          camera track:  finite rAF quartic ease-in-out `panCameraTo` following
                         every catch-up beat (`focusId = catchUpStatus ? cameraFocusId : ...`)
          pacing:        adaptive Disney step duration (600 ms for 1–2 stages,
                         compressing cleanly to 360 ms / 260 ms for multi-stage catch-ups)

SOUND     sfx('click') on each intermediate beat; sfx('weaponGet') on final frontier settle (f105.1).

BANNED    Animating curtain height/top (causes layout reflow), blocking KeyWalker
          rescues, hiding behind unrevealed branch locks during catch-up,
          overlapping bottom-right Trophy/Music/Settings icons, double-alpha
          horizontal seams above the scalloped wave, extra infinite frame loops.

REDUCED   Zero multi-step wave replay; gloom curtain snaps directly to the final
          healed frontier, healed props render statically in place, watermark
          commits immediately.

CHECK     first change <= f1 · camera tracks 1-1 → 1-4 smoothly · seamless gloom
          veil down to scalloped wave (zero bands) · Skip pill clear of HUD ·
          60-node map activeFrameLoops <= 6 (0 when inactive) · all scores 8+.
```

## Rounds

### Round 1 (`r1`)
- **Built:** Persisted `lastSeenMapLevelId` watermark (`progress.ts` / `save.ts`), continuous GPU `AlienGloomCurtain` with scalloped golden-coral wave crest, `WorldDioramaPropsLayer` with `AnimatedPaperPopProp` 3D fold-ups, `StageHealShockwave` ring + 5 confetti petals, and multi-stage catch-up sequence with Skip pill.
- **Report & Frame Findings:**
  1. **Camera locked on unrevealed branch (`1-4D`):** `focusId` prioritized `[...arrivals.keys()][0]` over `cameraFocusId` while `catchUpStatus` was active, holding the viewport on `1-4D` instead of riding `1-1 → 1-4`. Fix: prioritize `cameraFocusId` whenever `catchUpStatus` is active.
  2. **Skip pill HUD collision:** Centered `Healing World · Skip ▸` pill overlapped the bottom-right Trophy/Music/Settings buttons at `390px` width. Fix: anchor `catchUpOverlay` at `bottom: 16, left: 14, alignItems: 'flex-start'`.
- **Scores:** `8/7/7/6/8/9/8`

### Round 2 (`r2`)
- **Report & Frame Findings:**
  - Camera smoothly tracked every stage (`1-1 → 1-2 → 1-3 → 1-4`), craters squashed into popping Paper Mario blooms (`+3%` overshoot), shockwaves expanded cleanly (`scale ×1→×9.6` ease-out), and the bottom-left Skip pill sat completely clear of bottom-right HUD buttons.
  - **Visual seam spotted on full-screen verification & contact sheet:** `gloomTintEdge` (`height: 110`) plus `waveRibbon` (`bottom: -22`, overlapping `14px` of `gloomTintBase`) created two faint horizontal density bands above the scalloped healing wave.
- **Scores:** `9/9/9/9/9/10/9`

### Round 3 (`r3` — accepted)
- **Changes:** Removed `gloomTintEdge`, unified `gloomTintBase` (`rgba(28, 22, 44, 0.36)`) with `wavePath` fill, and anchored `waveRibbon` cleanly at `bottom: -36` (`height: 36`) so `y=0` butts flush against the curtain edge with zero overlap.
- **Report & Frame Verdict:**
  - Response: **f1** (16 ms); continuous rhythmic wave progression across `111f / 1776 ms` with **zero dead stretches**; `weaponGet` locked at `f105.1`.
  - Visual check (`r3/contact.png`): 100% seamless velvety alien gloom wash flowing cleanly into the scalloped golden-coral paper-magic crest; every crater folds into vibrant papercraft blooms; bottom-left Skip pill completely unobstructed.
  - Battery budget verified (`__tests__/performanceLifecycle.test.tsx`: `<= 6` active frame loops on 60-node map, `0` when inactive).
- **Final Scores:** `9/10/9/10/9/10/9`

### Round 4 (`r4–r5` + `map-single-mission-heal/r2` & `map-alien-cutesify-heal/r2` — single-win & visual magic overhaul)
- **Playtest Findings Fixed:**
  1. **Started backward on `X - 1`:** `startId` previously initialized to `lastSeenMapLevelId` (`X - 1`) instead of `queue[0]` (`X`), causing the hero to step back 1 stage before hopping twice forward. Fixed so single-mission and multi-stage ceremonies ALWAYS start cleanly on `queue[0]` (`X`), heal `X` in place (hero `mood="victory"`, defeated foe `mood="defeat"`), and hop ONCE forward `X → X + 1`.
  2. **Effect cleanup killing mid-flight timers & Golden Key swallowing healing:** Moved layout/callback lookups into refs so `useEffect` only triggers on `[active, pendingHealSignature, reducedMotion, hasWalkingKey]`, moved `setFighterTravel` out of `setSelectionEpoch` updater, paused `adv_map_intro` spotlight during healing, and deferred healing cleanly while `walkingKeyId` is active so Golden Key wins (`1-4`, `1-6`, etc.) play their full healing wave right after the Rescue Modal closes.
  3. **Dramatic Paper Mario & Disney world evolution:** Upgraded `AlienGloomCurtain` to a deep stormy alien smog veil (`rgba(22, 16, 38, 0.56)`) with floating cut-paper storm smoke wisps & purple alien static sparks (zero `backdropFilter` readback — 100% Mobile Safari safe!) flush with a glowing golden-coral sunrise crest, doubled per-stage diorama density to 4 staggered Paper Mario crafts (larger hero stickers + die-cut paper daisies/butterflies on Earth and pastel washi-tape bunting garlands + coral ribbon bows in Alien Worlds), dual shockwave rings + 8 confetti petals, and a 10-bead GPU-composited golden craft-paper road painting itself along the Bézier curve from `X → X + 1` led by a magic comet orb (`zIndex: 4`).
- **Frame Verdict (`map-single-mission-heal/r2`, `map-alien-cutesify-heal/r2`, `map-world-healing/r5`, `--reduced`):**
  - `f4→f9`: Opens dead-center on Mission `X` (`1-5` on Earth / `3-3` aboard `S.S. Galaxy Noggin`), zero backward step, stark bleak-grayscale-above vs vibrant-color-below contrast.
  - `f14→f54`: Golden-coral wave sweeps smoothly upward into vivid color, 4 Paper Mario crafts squash craters/wreckage and spring-pop up, golden/pastel road beads paint `X → X + 1`.
  - `f59→f84`: One clean parabolic hop `X → X + 1` as camera glides up to frame `X + 1` ready to battle; `--reduced` settles immediately on `X + 1` with zero motion.
- **Final Scores:** `10/10/10/10/10/10/10`
