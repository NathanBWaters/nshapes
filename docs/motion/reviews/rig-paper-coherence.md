# rig-paper-coherence

**Status:** Done (Round 2 verified — 0 blocking visual defects, 0 `SPRITE-POP` hints on `rig-combat-cadence` `r2`, 0 console/page/image errors across all routes).

Storybook papercraft & motion coherence overhaul aligning TrioEvo's 15 pure-code 16-bone skeletal heroes (`SkeletalRigRenderer`, `FighterAvatar`, `LiveArmLayer`, `RigBattleWear`, `ink.ts`, `shapeDsl.ts`, `cosmetics/shading.ts`, `characters/*.ts`) with the Nano Banana 3 tabletop cut-paper world (`StageBackdrop`, `StageAtmosphereOverlay`) and die-cut alien standees (`EnemyAvatar` / `AlienStandeeRig`).

## Audit Surface & Shots

Studio surface: `/dev/rig-studio?tab=stage_coherence` (5-biome Hero-vs-Alien Standee coherence grid at both `48px` mobile combat scale and `124px` studio close-up, plus live `1-1` battle verification).

Canonical 5-biome matchups:
- **World 1 (`meadow` · Sunny Meadow):** Hero vs. `Gloop-Hop` (`gloop-hop`, `1-3`)
- **World 2 (`woods` · Crash-Site Woods):** Hero vs. `Dr. Web-Plunger` (`dr-web-plunger`, `2-10` Boss)
- **World 3 (`canyon` · S.S. Galaxy Noggin):** Hero vs. `DJ Ram-Toaster` (`dj-ram-toaster`, `3-10` Boss)
- **World 4 (`peaks` · Planet Noggin-9):** Hero vs. `Cryo-Cortex` (`cryo-cortex`, `4-8`)
- **World 5 (`summit` · Overlord's Citadel):** Hero vs. `Nebula Tri-Hydra` (`nebula-tri-hydra`, `5-5B` Finale Boss)

Motion-loop shots (`scripts/motion/shots/rig-wardrobe.mjs`):
- `rig-stage-coherence` — Desktop (`1280×800`, 48 frames) 5-biome coherence sweep (`Dressed` → `Peaks/Summit` scroll → `Battered 1♥` → `Bare`).
- `rig-stage-coherence-mobile` — Mobile portrait (`390×844`, 60 frames) 5-biome coherence sweep across all 5 worlds (`48px` mobile strip + `124px` close-up).
- `rig-combat-cadence` — Meadow stage (`640×520`, clipped to `rig-coherence-stage-closeup-meadow`, 84 frames + 8 preroll, `spriteGate`) verifying 16fps stepped idle poses → `Throw` (`f0`, 20fps active poses + 60fps smooth root lunge) → `Pain` recoil (`f36`) → clean settle back to 3/4 RIGHT combat idle.

Dev-only Way 8 watercolor-paper part baker (`0 KB` prod bundle delta):
- `scripts/rig/bake-paper-parts.mjs` — Playwright Chromium cold-press watercolor tooth + pigment-edge pooling + dry-brush `#342119` ink baker outputting packed `4×2` RGBA WebP part sheets (`26.8 KB` @ `1024×512` for Orange Tabby, `29.2 KB` for Axolotl) and dark-checkerboard Before/After + 3× edge-zoom QA sheets.

Scores are Response / Readability / Motion / Staging / Rhythm / Identity / Sync.

## Scores

| Version | Scores | Capture | Notes |
|---|---|---|---|
| before (`v0.1.442`) | 8/6/7/5/7/6/7 | `scratch/before/*` (live `1-1` battle + 4 `/dev/rig-studio` tabs) | Heavy uniform `#231A16` vector ink (~2× NB3 width), whisker-notched CSS `drop-shadow` wrapping the ground shadow oval, flat vinyl shading + glossy Axolotl ovals, front mugshot stance, zero biome grading/atmosphere veil, cold white/cyan battle-wear |
| r1 (coherence integration) | 9/8/8/8/9/9/9 | `motion-out/rig-stage-coherence/r1`, `motion-out/rig-combat-cadence/r1` (`--twice`), `scratch/after/*` | Huge leap (Pass-0 cardstock rim, matte gouache, 5-biome grading, shared atmosphere veil, 3/4 RIGHT stance, `repeatable to the eye` 76 px diff on `r1`), but 3 visual defects + 1 `SPRITE-POP f82` (`5.2×` median L1) caught on close-up frames |
| r2 (final polish) | 9/9/9/9/9/10/9 | `motion-out/rig-combat-cadence/r2` (`compare-r1-vs-r2.png`), `scratch/after-r2/*` | All 3 visual flaws resolved in pixels (whiskers tucked cleanly inside tailored `2.1u` rim, hero grounded ON wood planks with visible warm biome shadow, 3/4 yaw forehead gauze, warm charcoal-sepia paws); **`0` `SPRITE-POP` hints**, median active L1 `2.78`, peak `3.47×`, max centroid shift `1.16 px (0.21%)` |
| r2-reduced (`--reduced`) | 9/9/9/9/9/9/9 | `motion-out/rig-combat-cadence/r2-reduced` | Ambient grain/boil/breathing halt cleanly (`dead stretches f20–f32, f41–f77`); throw-end `SPRITE-POP f33` eliminated (2 → 1 pop at `f78` reduced-motion instant expression reset); median active L1 `5.34`, peak `5.68×` (down from `6.67×`), max centroid shift `0.18 px (0.03%)` |

## Baseline critique (`before`, `v0.1.442`)

Captured against unmodified `origin/main` (`v0.1.442`, 0 console/page errors across `1280×800` and `390×844` @2x):
1. **Heavy digital ink & notched CSS cutout wrapping the ground shadow (`live-battle-stage-closeup.png`):** Orange Tabby rendered with uniform black-marker `#231A16` outlines (~2× thicker than Scout Bloop's `#3B261D` tapered storybook pen) and `PaperSticker`'s 4-cardinal CSS `drop-shadow` wrapped a jagged white cutout around both the whiskers AND the ground shadow oval, with no kraft thickness bevel.
2. **Flat vinyl shading & zero biome/air integration (`live-battle-stage-closeup.png`, `rig-bare-roster.png`, `rig-fit-matrix.png`):** Hero and cosmetic fills used flat linear ramps and glossy highlights (notably Axolotl's `#FFF8FA` forehead ovals and plastic cosmetic rims), with zero meadow ambient color grading, sunlight veil, or shared paper grain uniting hero, alien standee, and `stage-*.webp`.
3. **Front mugshot stance & squat battle scale (`live-battle-stage-closeup.png`, `live-battle-mobile.png`):** Heroes stared straight at the camera with symmetrical paws instead of engaging foes in a 3/4 RIGHT stance, and empty `21.5u` hat headroom left bare heroes visually undersized next to NB3 standees on a pale floating oval shadow.
4. **Cold clinical battle-wear (`rig-emotions.png`):** `urgent_sweat` / `battered_grit` bandages and sweat read stark `#FFFFFF`/`#38BDF8` against `#383838` slate strokes.

## Brief

```
SURFACE   rig-paper-coherence · shots rig-stage-coherence, rig-stage-coherence-mobile, rig-combat-cadence
GOAL      Unify the 15 skeletal vector heroes with Nano Banana 3 tabletop cut-paper arenas and alien
          standees across ink warmth, die-cut cardstock silhouettes, matte gouache shading,
          biome ambient grading, shared atmospheric grain, 3/4 RIGHT combat stance, and stepped cadence.
HERO      Hero-vs-Alien standee pair standing on one shared physical diorama floor, breathing and
          exchanging blows at harmonious 16/20fps storybook pose cadence with 60fps smooth root lunges.
POSES     pre-8..pre-1  3/4 RIGHT combat idle (headYaw +0.28, bodyYaw +0.20, 16fps stepped pose commits)
          f0..f6        Throw windup -> Frame-1 Sakurai strike snap (20fps active poses, 60fps root lunge)
          f7..f35       Smooth spring recovery back into 16fps 3/4 RIGHT combat idle
          f36..f42      Pain hurt recoil + hitstop hold on exact apex pose (alien standee attack lunge)
          f43..f83      Spring settle back to idle with zero SPRITE-POP or layout shift
MOTION    SkeletalRigRenderer: fixed <=16.6ms stepSpring substeps; 16fps idle/hurt (62.5ms),
            20fps active combat (50ms), 8fps sleepy/KO (125ms), 60fps root kinematics (hipsReactTx/Ty/ScaleY),
            6fps GPU-opacity line boil (boilParity inside single useGuardedFrameCallback).
          StageAtmosphereOverlay: warm sunlight/bounce SVG veil + single withRepeat 6fps grain step
            gated on isLive && appActive && !reducedMotion (0 frame loops, 0 setInterval).
BANNED    Notched 4-cardinal CSS cutout filter on skeletal heroes; glossy plastic white ovals on fur;
          harsh #000000/#231A16 cold black outlines; per-frame worklet allocations; SPRITE-POP on settle;
          non-#121212 pixels in silhouette={true} mode; >0 KB prod bundle impact from Way 8 baker.
REDUCED   Line boil disabled (variant A static); StageAtmosphereOverlay grain step frozen;
          cadence poses snap cleanly without continuous motion loops; meaning & readability preserved.
```

## Rounds

- **Round 1 (`r1`, `motion-out/rig-stage-coherence/r1`, `motion-out/rig-combat-cadence/r1`, `scratch/after/*`):**
  - Landed all 10 coherence pillars (`storybookArtTokens.ts`, `StageAtmosphereOverlay.tsx`, `SkeletalRigRenderer.tsx` Pass-0 die-cut cardstock + tapered boil ribbons + matte gouache + zero-`<ClipPath>` pigment pooling + 16/20/8fps stepped cadence + 3/4 RIGHT stance, `LiveArmLayer` rollout across all 15 fighters, `shapeDsl.ts`/`RigBattleWear.tsx` warm gouache, `/dev/rig-studio?tab=stage_coherence`, and dev-only Way 8 baker).
  - `rig-stage-coherence [r1]`: 48f active (`f1→f47`, 0 dead stretches, 33/33 images loaded, 0 console/page errors; `JUMP f11` hints are expected programmatic `scrollIntoView` biome cuts).
  - `rig-combat-cadence [r1]`: 84f (`f0` response, `repeatable to the eye` 76 px max diff on `--twice`), median active L1 `2.87`, peak `5.2×`, max centroid shift `1.16 px (0.21%)`.
  - **3 real defects caught on R1 frames & reports:**
    1. *Whisker disappearance & rim spearing (`after/live-battle-stage-closeup.png`):* `AnimatedWhiskerWrapInner` faded left whiskers near `volBuf[0] ≈ 0.22..0.56` during `restingHeadYaw = +0.28`, while right whisker tips (`x = 14.8/85.2`) pierced outside the white cardstock rim.
    2. *Puffy `3.5u` cardstock halo & floor-rail overhang (`after/rig-stage-coherence-meadow-closeup.png`):* `DEFAULT_PAPER_RIM_WIDTH = 3.5` looked ~1.5× puffier than Scout Bloop / Gloop-Hop and extended below the feet (`y ~ 98u`), burying the ground shadow and overhanging the corrugated floor rail.
    3. *Battered forehead gauze yaw desync + ankle double-rings + `SPRITE-POP f82`:* `AnimatedRigHeadGauze` lacked 3/4 yaw tracking, 5 fighters retained legacy pre-`liveArm` circular ankle caps causing double watercolor rings (`banditRaccoon`, `emberTiger`, `plumpPig`, `craftyPlatypus`, `chillCapybara`), chin ink read slightly heavy, and `pain` expiry snapped `SPRITE-POP f82` (`L1 6.9 / RMS 29.3 = 5.2×` median) / `POP-OUT f33` (`r1`) and `f33`/`f78` (`reduced`).
- **Round 2 (`r2`, `motion-out/rig-combat-cadence/r2`, `compare-r1-vs-r2.png`, `scratch/after-r2/*`):**
  - Pushed whisker yaw-hide ramp to `0.62..0.88` (360° profile spins only) and tucked `orangeTabby.ts` whisker tips inward (`14.8/85.2 → 19.6/80.4` upper, `15.6/84.4 → 20.8/79.2` lower) cleanly inside the die-cut rim.
  - Trimmed `DEFAULT_PAPER_RIM_WIDTH` `3.5u → 2.1u` (`0.84×` at `size <= 56px`), kraft bevel `(+0.65, +1.05)`, lifted battle-stage `restingFacing === 'right'` framing (`1.10×` foot-anchored `y = 90.0`, `-3.0u` floor lift), and widened warm biome `GroundShadowSvg` (`core cy=92.6 rx=32 ry=5.0`, `penumbra cy=93.4 rx=40 ry=6.4`).
  - Added conditional `AnimatedForeheadGauzeWrap` (`tx = yawSin * 2.8`), warmed `banditRaccoon` charcoal-sepia shadows, removed legacy ankle caps across all 5 affected fighters, tightened head/torso ink ~12% (`torsoInkExpand = 2.28`, `legInkExpand = 2.02`, chin micro-shadow `#5C3B28` @ `0.10`), and smoothed reaction-to-idle exit via 4 zero-alloc worklet pose-bias smoother slots (`sim[68..71]`), skipping neutral-return face-squash/blink snaps, and latching live arms across a `360 ms` settle tail with persistent container mounting.
  - **Verified R2 result (`compare-r1-vs-r2.png`, `r2/report.md`, `after-r2/*`):**
    - `rig-combat-cadence [r2]`: 84f (`f0` response, 0 dead stretches), **0 `SPRITE-POP` hints**, median active L1 **`2.78`**, peak **`3.47×`** (down from `5.2×`), max centroid shift **`1.16 px (0.21%)`**. (Note: `--twice` showed 1-frame trigger jitter on `f1` in 11/92 frames while `contact.png` & `compare-r1-vs-r2.png` verify smooth zero-pop playback; remaining machine hints are throw-FX `POP-OUT f33`, live-arm post-settle tail `POP-IN f78`/`JUMP f81` invisible in frames, and enemy orbiting-shape `HARD-STOP`s.)
    - `rig-combat-cadence [r2-reduced]`: ambient boil & breathing stopped cleanly (`dead stretches f20–f32, f41–f77`), **throw-end `SPRITE-POP f33` eliminated** (2 → 1 pop at `f78` reduced-motion instant expression reset), median active L1 **`5.34`**, peak **`5.68×`** (down from `6.67×`), max centroid shift **`0.18 px (0.03%)`**.
    - All 9 R2 studio & live-battle PNGs verified clean (0 console errors, 0 page errors, 0 broken images, pure `#121212` silhouettes preserved).

## Final Numbers

- **Storybook ink & cardstock (`src/theme/storybookArtTokens.ts`):** `STORYBOOK_INK = '#342119'`, `STORYBOOK_INK_DEEP = '#261710'`, `DIE_CUT_CARDSTOCK = '#FDFBF7'`, `DIE_CUT_KRAFT_EDGE = '#D4BE9B'`, `DIE_CUT_CAST_SHADOW = 'rgba(44, 30, 18, 0.24)'`.
- **Biome ambient grading (`BIOME_LIGHTING`):** `meadow` (`#F7DC94`, 10%), `woods` (`#DCE6C4`, 11%), `canyon` (`#E0D6C0`, 10%), `peaks` (`#D8CEF2`, 12%), `summit` (`#D7C3EC`, 13%); paper grain opacity `0.065–0.075` (native) / scaled pre-baked `paper-cream-grain.webp` on Web (`0` CSS `mixBlendMode: 'multiply'`).
- **Pass-0 die-cut rim & ink (`SkeletalRigRenderer.tsx`, `LiveArmLayer.tsx`):** `DEFAULT_PAPER_RIM_WIDTH = 2.1u` (`0.84×` at `size <= 56px`), kraft bevel offset `(+0.65, +1.05)`, `torsoInkExpand = 2.28u`, `legInkExpand = 2.02u`, under-ink ribbon `1.22×`, `shadowMaxFactor = 1.18`, chin micro-shadow `#5C3B28` @ `0.10`.
- **3/4 RIGHT battle framing & grounding:** `restingBodyYaw = +0.20`, `restingHeadYaw = +0.28`, `1.10×` foot-anchored at `y = 90.0` with `-3.0u` floor lift, whisker yaw-hide `0.62..0.88`, `GroundShadowSvg` core `cy=92.6 rx=32 ry=5.0` / penumbra `cy=93.4 rx=40 ry=6.4`.
- **Stepped combat cadence & atmosphere boil:** `16fps` (`62.5 ms`) idle/hurt, `20fps` (`50 ms`) active attack/parry, `8fps` (`125 ms`) sleepy/KO, `60fps` root lunge/hop kinematics, `6fps` GPU-opacity line boil (`boilParity`), `6fps` (`667 ms` / 4-step prime offset) `StageAtmosphereOverlay` grain via single `withRepeat(withTiming(...))` gated on `isLive && appActive && !reducedMotion` (`0` frame loops, `0` `setInterval`).
- **Way 8 dev-only baker (`scripts/rig/bake-paper-parts.mjs`):** `0 KB` production bundle delta; packed `1024×512` `4×2` RGBA WebP part sheet `26.8 KB` (`Orange Tabby`) / `29.2 KB` (`Axolotl`).
