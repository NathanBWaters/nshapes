# Motion Principles Audit & Motion-Loop Review — Creatures, Skeletal Rigs, Enemies, Weapons & Wardrobe

- **Branch / Base:** Wave 2 Lane 2 (`fix-creatures-rig`) rebased on `5f6c6db5` (`v0.1.432`)
- **Surfaces Covered:** `src/rig/**`, `src/components/creatures/**`, `src/components/fighters/**`, `src/components/enemies/**`, `src/components/weapons/WeaponAvatar.tsx`, `src/components/wardrobe/**`
- **Tests Added:** `__tests__/creaturesRigPrinciples.test.ts` (12 tests covering P0–P3 invariants)

---

## 1. Summary of Findings Fixed (All 24 In-Scope Defects)

| ID | Sev | Surface / File(s) | Principle(s) | Fix Implemented |
|---|---|---|---|---|
| #1 / #13 | P0/P2 | `WeaponAvatar.tsx` | Reduced Motion, #1 Squash & Stretch, #2 Anticipation, #5 Follow-Through, #9 Timing | Replaced broken reduced-motion glint `withSequence` with `staySequence`/`stayTiming`/`stayDelay`; delayed `burstPrimary` by `wind` and `burstSecondary` by `wind + WEAPON_FX.particleStaggerMs` so sparks ignite at strike peak instead of crouch windup; added `volumeScale` + pre-pulse gather dip on `vitality`, `tome`, `connector`, and gather dip + `EASE.state` wind on `chrono`. |
| #2 | P0 | `SkeletalRigRenderer.tsx` | #12 Appeal (seam-free loops), #6 Slow In/Out | Eliminated all fractional harmonics on `% TAU` wrapped phases across all species, prop idle pump (`2 * sPhase`), and `bob_float` hats (added dedicated `volBuf[8]` phase accumulator); replaced March Hare & mouth-chatter `Math.abs(Math.sin(...))` cusps with smooth `sin^2`. |
| #3 | P0 | `FaceRig.tsx` | #12 Appeal (seam-free loops) | Quantized all fractional harmonics on `% TAU` wrapped `faceBuf[19]` (`diamond_gleam`, `spiral_swirl`, `star_eyes`, `dizzyStar1/2`, `eyeSparkleL/R`) to exact integer harmonics. |
| #4 | P1 | `FighterAvatar.tsx`, `SkeletalRigRenderer.tsx`, `EnemyAvatar.tsx`, `CreatureDamageOverlay.tsx` | #11 Solid Drawing (grounding), #5 Follow-Through | Enabled live bone-coupled ground shadow on `SkeletalRigRenderer` (`showShadow` + `shadowTestID="fighter-ground-shadow"`) and removed static `CreatureStage` shadow; coupled `AlienFullEnemyAvatar` ground shadow & `CreatureDamageOverlay` (`alienDamageHeadStyle`) to live `AlienStandeeRig` transforms (`externalBodyTx/Ty/SquashY`); migrated `CreatureDamageOverlay` & `RigBattleWear` to `stayTiming`, `reducedFadeMs`, `+ HIT.snapMs` timer slack, and `volumeScale`. |
| #5 | P1 | `SkeletalRigRenderer.tsx` | #2 Anticipation, #5 Follow-Through, #6 Slow In/Out, #9 Timing, Battery/Cleanup | Overhauled all combat & support reactions (`fighter-support-reactions`): `throw` (`THROW.windMs` 32ms snap startup + `EASE.enter`), `pain` (1f `HIT.snapMs` + tier-scaled `hitstopHoldMs` + `geometricShakeKeyframes` honoring `hitTier`), `joy`/`ecstatic` (honors `releaseMs` + `CHEER.*` + `EASE.impact` gravity fall), distinct choreographies for `dizzy_joy` (volumetric 360° spin), `powerup`, `entrance`, `heal`, `pet`, `relief`, `hint`, `silly`; gated effect on `appActive` and cancelled all 29 `*React*` channels on unmount; replaced raw `Easing.*` with `EASE.*` tokens. |
| #6 | P1 | `SkeletalRigRenderer.tsx`, `useCreatureMotion.ts` | Battery / Perf Guardrail | Eliminated `boneBuf.modify(...)` / `updateBuf` closure allocations inside `SkeletalRigRenderer`'s `useGuardedFrameCallback` and hoisted `stepSimInPlace` out of `useCreatureMotion`'s frame loop (0 per-frame closure allocations). |
| #7 | P1 | `SkeletalRigRenderer.tsx` | #1 Squash & Stretch | Preserved area volume (`1 / clampWorklet(totalSy, 0.72, 1.35)`) on `biasSquashY` in the live simulation loop. |
| #8 | P1 | `StyleStoreModal.tsx`, `WardrobeUnlockModal.tsx` | #5 Follow-Through, #6 Slow In/Out, Reduced Motion | Replaced hard early `return null` exit-killers on `StyleStoreModal`, `StyleStoreHost`, and `WardrobeUnlockModal` with `useModalMotion` shells (caching `lastAssetKeysRef` on `WardrobeUnlockModal` through close) so `<MotionModal visible interactive={!closing}>` plays its full exit choreography. *(Note: `Style3DAxolotlPreview.tsx` was previously removed in `v0.1.354`.)* |
| #9 | P1 | `src/rig/emotes/emoteClips.ts` | #6 Slow In/Out, #7 Arcs | Replaced all 25 `easing: 'linear'` keyframes across `victory_boogie`, `happy_zoomies_spin`, `dramatic_oops`, and `bouncy_vibe` with `gravityUp`, `gravityDown`, `easeOut`, and `easeInOut`. |
| #10 | P1 | `FaceRig.tsx` | #8 Secondary Action, #6 Slow In/Out | Decoupled `star_eyes` (`eyeAnimMode === 2`) twinkle from `useCleanBlinkArc` so star eyes actually twinkle; removed scale discontinuities in `popVeinVfxStyle`. |
| #11 | P1 | Legacy SVG rigs | — | Confirmed `BeastPredatorRigs.tsx` and `RodentWoodlandRigs.tsx` were already deleted in `v0.1.354`. |
| #12 | P2 | Rig & Creature layers | Battery / Perf | Verified zero `willChange` properties remain across `src/rig/**` and `src/components/creatures/**`. |
| #14 | P2 | `EnemyAvatar.tsx`, `AlienStandeeRig.tsx`, `AlienCodeMotionLayer.tsx` | #1 Squash & Stretch, #7 Arcs, #11 Solid Drawing | Centered `{ rotate }` before `{ translateY: footAnchorY }` in `AlienStandeeRig` so `rage_spin` rotates in place instead of swinging 70px down over the enemy label; pure `(1 / sy) * baseScale` volume conservation; foot-anchored + `volumeScale` `bossKoStyle`; `stayTiming` + `exitMs(MS.quick)` on `corneredFrameOpacity`; staggered asymmetric ears on `blast`/`zap`/`rage_spin`; `EASE.state` on `rage_spin`; `HIT.snapMs` on `entrance`; purposeful scale/translate tractor-beam breathe on `UfoBeamNode` and eased `BrainPulseGroup`/`MusicalNotesGroup`/`SparkBurstGroup`. |
| #15 | P2 | `FighterAvatar.tsx` | #5 Follow-Through, #9 Timing, #11 Solid Drawing | Removed 1ms snap hack on fallback `dizzy_joy`; added distinct `relief`, `heal`, `powerup`, `hint`, `parry` fallback reactions; broke ear mirror twinning; replaced magic `18/96/32/16` literals with `HIT.snapMs`, `CREATURE_FX.fidgetStepMs`, `OVERLAP.primaryMs`, `stayTiming`, `stayDelay`. |
| #16 | P2 | `useCreatureMotion.ts` | #11 Solid Drawing | Confirmed legacy `atlasBakedIdle` attenuation path was already removed; ground shadow scale/opacity now tracks live `bodyTy`/`squashY` directly. |
| #17 | P2 | `useEffectsDriver.ts`, `FighterEffectsOverlay.tsx`, `EnemyEffectsOverlay.tsx` | Reduced Motion, #6 Slow In/Out, #8 Secondary Action | Migrated fades to `stayTiming` + `reducedFadeMs`; replaced magic `+ 40` with `+ OVERLAP.primaryMs`; wired internal `useReducedMotion()` in `FighterEffectsOverlay`; eased `sleepy` rise/scale (`easeOutQuad`) and split welded enemy `Z`s into 2 staggered layers; broke enraged aura arc symmetry; tokenized ambient Hz constants. |
| #18 | P2 | `StyleStoreModal.tsx`, `WardrobeUnlockModal.tsx`, `WardrobeUnlockView.tsx`, `wardrobeShared.tsx` | #1 Squash & Stretch, #5 Follow-Through, #8 Secondary Action, Reduced Motion | Added `UnlockCardReveal` staggered reveal (`MODAL_MOTION.contentLagMs` + `reducedStaggerDelay`) synced with `sfx('unlock')`; swapped uniform `stagePop` in `WardrobeUnlockView` for `volumeScale(SCALE.pop, SQUASH_TIER.ui.conserve)`; adopted `TactilePressable` across Wardrobe interactive controls; animated `stageCaptionPill` and `stopEmoteBtn` via `<AnimatedDisclosure>` (eliminating 0ms pop-in/hard-cut vanish); added `activeTab` catalog crossfade (`MS.feedback`); fixed `StyleStorePeelStickerCard` `staySequence` & reduced-motion idle card press opacity. |
| #19 | P2 | `RigVfxLayer.tsx` | #7 Arcs, #11 Solid Drawing | Broke mirror twinning on dust puffs & sweat drops (staggered right-side timing, spread, lift, arc, rotation); eased `smearSlash`, `smearWave`, `musicNote1/2`, `parryFlash`, `heartPop`, and smooth `useBubbleStyle` (removing `u = 0.82` kink). |
| #20 | P2 | `emotions.ts`, `SkeletalRigRenderer.tsx`, `emoteClips.ts` | #11 Solid Drawing (anti-twinning) | Broke `armL === -armR` mirror twinning across `focused`, `fired_up`, `mistake_oops`, `pain_wince`, idle `bKind` beats, combat/support reactions, and `muscle_flex` (`t: 0.18`). |
| #21 | P2 | `panda.ts`, `plumpPig.ts`, `emperorPenguin.ts`, `corgi.ts` | #9 Timing (`MASS_CLASS` cadence) | Capped `breathIntensity <= 0.04` (`IDLE_LOOP.creatureBreathMax`) across all 15 characters and aligned `breathCycleMs` and `tempoScale` monotonically (`heavy` slower than `nimble`). |
| #23–#26 | P3 | `SkeletalRigRenderer.tsx`, `FaceRig.tsx`, `useCreatureMotion.ts` | #1 Squash & Stretch, #6 Slow In/Out, Tokenization | Smoothstepped `evalBlinkCurve` with `BLINK.*` tokens, smoothstepped `popSy` & Fox ear flick, eased `AnimatedLensGlint`, eased `FaceRig` `healVfxStyle` & `sleepyZzzStyle` (`easeOutQuad`), added volume-preserving blink `scaleX = 1 / blinkSy` in `useCreatureMotion`. *(Note: `EnemySpriteRig.tsx` was deleted in `v0.1.354`.)* |

---

## 2. Motion-Loop Captures & Visual Inspection (BEFORE vs AFTER `r1` & Reduced Motion)

All captures executed on port `8103` (`--base http://localhost:8103`), with `report.md`, `compare-before-vs-r1.png`, and `reduced/contact.png` visually inspected frame-by-frame.

### A. Full-Motion Comparisons (`before` → `r1`)

| Shot | BEFORE Hints & Issues | AFTER (`r1`) Hints & Visual Verdict | Compare Sheet |
|---|---|---|---|
| `axolotl-living-idle` | 1 hint (`HARD-STOP` f83 at fixed 90f loop cutoff); fractional phase harmonics on wrapped phases | 1 hint (`HARD-STOP` f83 — expected fixed-window cutoff of infinite living idle). Clean smoothstep curved blink at `f32`, cascading 6-frond gill lag, seamless spiral-eye & tail wave with zero wrap seam. | `motion-out/axolotl-living-idle/r1/compare-before-vs-r1.png` |
| `rig-emote-boogie` | 1 hint (`LOOP-SEAM` f88, 25.86% — shot captures 88f/1408ms vs clip's 2200ms period); linear hip/arm sweeps | 1 hint (`LOOP-SEAM` f88, 25.88% — same capture-window mismatch vs 2200ms clip). Linear keyframes eliminated; visibly smoother ease-in-out hip/arm arcs across `f12–f28` and `f48–f64`. | `motion-out/rig-emote-boogie/r1/compare-before-vs-r1.png` |
| `rig-emote-zoomies` | 1 hint (`POP-OUT` f46 — intentional back-face head swap at 90° turntable yaw); linear airborne translation & landing | 1 hint (`POP-OUT` f46 — intentional turntable back-face swap). Noticeably richer `gravityUp` apex hangtime (`f28–f44`) and accelerated `gravityDown` landing squash (`f68–f72`). | `motion-out/rig-emote-zoomies/r1/compare-before-vs-r1.png` |
| `rig-store-equip` | 0 hints; visually: `"Equipped Propeller Beanie"` popped in at 100% on `f0`, symmetric arms, weak equip bounce | Smooth `<AnimatedDisclosure>` fade+slide on `"Equipped Propeller Beanie"` (`f0→f6`); crisp `powerup` anticipation squash (`f3–f6`) → asymmetric high-energy celebration hop (`f9–f39`, zero arm twinning) → `EASE.impact` grounded settle (`f42–f45`). | `motion-out/rig-store-equip/r1/compare-before-vs-r1.png` |
| `fighter-tabby-pounce` | 9 hints (`JUMP` f0, `LINEAR` f24, `SPRITE-POP` ×4, `POP-OUT` ×2, `HARD-STOP` f43); 195ms slow throw windup + completely frozen ground shadow | **`LINEAR` f24 and `HARD-STOP` f43 eliminated.** Crisp 32ms crouch coil (`f3–f6`) → explosive lunge & high-paw swipe at `f9–f15` frame-locked with `multStep` (`f9`/`f12.1`) + live coupled ground shadow shifting/softening beneath Tabby. (Remaining `SPRITE-POP` hints are intentional paw-gesture swaps & HUD counter updates inside the crop.) | `motion-out/fighter-tabby-pounce/r1/compare-before-vs-r1.png` |
| `weapon-burst-explosive` | 0 hints; visually: `#weapon-tap-burst` detonated at `f3` while Blast Powder was still squashed in crouch windup | **0 hints.** `f3` is pure anticipation squash with zero premature sparks; `#weapon-tap-burst` ignites cleanly at `f5–f6` launch and peaks with staggered `#weapon-burst-secondary-explosive` debris (`f8–f9`) right on the strike stretch apex. | `motion-out/weapon-burst-explosive/r1/compare-before-vs-r1.png` |
| `foe-hit` | 1 hint (`FADE-ONLY` f2 on `alien-motion-ufo-beam`); static ground shadow | **0 hints.** `FADE-ONLY` eliminated via subtle tractor-beam scale/translate breathe; `#enemy-ground-shadow` & penumbra track live alien hit recoil (`5px` hop, `×1.07` squash pulse) with crisp 1f hitstop flash. | `motion-out/foe-hit/r1/compare-before-vs-r1.png` |
| `foe-rage-spin` | 2 hints (`FADE-ONLY` f2, `JUMP` f6); visually: saucer pivoted around bottom `footAnchorY` and swung ~70px down over the `"Junk Rat"` text label (`f8–f10`) | **0 hints.** Centered rotation before foot-anchored volume-preserving squash keeps Junk Rat cleanly framed throughout the full 360° spin (`f6–f16`), zero label overlap, live `#enemy-ground-shadow` apex shrink (`×0.88`), smooth spring settle (`f18–f26`). | `motion-out/foe-rage-spin/r1/compare-before-vs-r1.png` |

### B. Reduced-Motion Verification (`--reduced`)

| Shot | Contact Sheet | Visual & Machine Verdict |
|---|---|---|
| `axolotl-living-idle` | `motion-out/axolotl-living-idle/reduced/contact.png` | 0 tracked movers; calm static Axolotl, zero idle loops/gills/shake. |
| `rig-store-equip` | `motion-out/rig-store-equip/reduced/contact.png` | Immediate beaming happy expression + Propeller Beanie with zero jump/bounce; `"Equipped Propeller Beanie"` crossfades cleanly in 4f / 64ms (`reducedFadeMs`). |
| `fighter-tabby-pounce` | `motion-out/fighter-tabby-pounce/reduced/contact.png` | 0 pops (max centroid shift `0.63 px`); Tabby holds fierce strike pose (`f5–f35`) while subtle sparkles crossfade cleanly — zero lunge/shake. |
| `weapon-burst-explosive` | `motion-out/weapon-burst-explosive/reduced/contact.png` | **0 hints**; Blast Powder remains completely still while starburst badge crossfades (`f0→f19`, `0→0.9→0`) via `staySequence`/`stayTiming`. |
| `foe-hit` | `motion-out/foe-hit/reduced/contact.png` | Clean swap to `hit_light` pose (`f2–f38`) with gentle impact-flash opacity fade (`f0→f41`) and zero recoil shake. |

---

## 3. Verification Summary

- `npm run typecheck`: 0 errors.
- `npx jest __tests__/creaturesRigPrinciples.test.ts --maxWorkers=4`: 12/12 passed.
- `npm run verify:guardrails && npm run test:fast -- --maxWorkers=4`: Verified green before commit.
