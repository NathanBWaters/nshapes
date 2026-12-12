# Motion Review: `map-focus-select`

## Brief

```
SURFACE   map-focus-select · shot map-focus-select · seen often

GOAL      When the player taps another character on the zoomed Adventure Map,
          the diorama camera smoothly centers that stage inside the sharp
          tilt-shift focal band while the fighter hops over, the cardboard
          stage expands, and the battle opponent grows larger ready to fight.

REFERENCE Miniature diorama camera pan + NShapes parabolic fighter hop
          (matches KeyWalker / ARC jump gravity and SPRING.lively/playful).

HERO      The fighter hopping onto the tapped stage & the stage/opponent
          expanding into the sharp focal zone.

POSES     f0   Tap lands on unselected Stage 3 while focused on Stage 4
               (tactile SCALE.press feedback on Stage 3).
          f2   Camera pan eases downward; FighterTraveler lifts off in a
               parabolic arc from Stage 4; Stage 3 begins expanding.
          f12  Mid-flight arc over the golden stitched road; Stage 3 glides
               into the sharp center focal band while Stage 4 moves into the
               soft upper tilt-shift bokeh.
          f22  Fighter lands on Stage 3's left golden deck; handoff crossfades
               cleanly to the grounded standee; Clover Frog swells larger.
          f32  Fully settled: big golden stage + big Fighter + big Opponent
               razor-sharp at center; surrounding stages rest in upper/lower
               bokeh; bottom Play CTA reads "Play Battle 3 / vs Clover Frog".

MOTION    camera pan: 176 px vertical · travelMs(MS.panel, dist) (320–440 ms) ·
                      quartic ease-in-out (CURVE.move) · finite rAF (Web) /
                      native animated ScrollView · cancels on drag/unmount
          fighter hop: parabolic arc (sampleJumpArcY, ARC.jumpApexT) ·
                       travelMs(MS.move, dist) · EASE.move · starts f0
          stage grow: scale 0.72 → 1.0 · SPRING.lively · starts f2 (OVERLAP.primaryMs)
          foe grow:   scale 0.76 → 1.0 · SPRING.playful · starts ~52% of hop
          key flank:  translateX · MS.move · EASE.enterSoft
          tilt-shift: static 3-stop GPU backdropFilter + feathered maskImage
                      (zero JS loops, zero animated blur radii)

SOUND     sfx('click') on f0 tap.

BANNED    1-frame scroll teleport, animating layout width/height/top/left,
          per-frame JS blur loops, linear fighter flight, popping LevelPreview
          on the first tap of an unselected node.

REDUCED   Instant camera focus (animated: false), zero fighter hop or springs,
          clean final stage/opponent framing; tilt-shift stays static.

CHECK     first change <= f1 · smooth camera glide (0 JUMP hints) ·
          0 POP-OUT hints · --reduced has 0 tracked movers & 0 hints ·
          all seven scores 8+.
```

## Rounds

### Baseline (`before` — prior AdventureMap)
- **Visual/framing defects:** 6 small stages (`ROW = 115`, `pedW = 96`, `spriteSize = 70`) crowded the viewport simultaneously with no depth-of-field cue, Fighter floated outside the left edge of the pedestal, foreground props crowded both sides (10 props/biome), and tapping any unselected node jumped straight into `LevelPreview` without focusing the camera or moving the fighter.
- **Scores:** `6/5/5/4/5/7/6`

### Round 1 (`r1`)
- **Built:** Thinned foreground scenery props by ~25% across all 5 biomes with staggered even spacing (`fg-left` 5→4, `fg-right` 5→3, atmosphere −25%); zoomed layout (`ROW = 176`); enlarged selected golden cardboard stage (`heroPedW ~176px`) hosting both Fighter and enlarged Opponent; added tap-to-focus camera + `FighterTraveler` arc hop + 2-band `TiltShiftOverlay`.
- **Report & Frame Findings:**
  1. **Camera teleport (`JUMP f0` ×10):** RN Web `scrollTo({ animated: true })` snapped 74px in 1 frame under virtual clock. Fix: finite rAF ease-in-out quartic `panCameraTo` (`MS.panel`, cancelled on drag/unmount).
  2. **Upper Meadow prop overlap (`f000.png`):** `showUpperFg` in `SunnyMeadowNb3Scenery` stamped mirrored daisy bush & flowers over baked upper ridge trees. Fix: remove `showUpperFg` in Sunny Meadow.
  3. **Hero standee scale & ribbon clearance (`f044.png`, `preview-open-node/r1/f000.png`):** Fighter (`88px`) and Enemy (`96px`) left excess empty gold deck space; `NEW` ribbon tucked behind ears. Fix: enlarge to `0.56×` / `0.60×` `pedW` (`~99px` / `~106px`), align baselines, lift `NEW` ribbon to `top: -8`, upgrade `TiltShiftOverlay` to velvety 3-stop progressive bokeh (`1.8px → 3.6px → 6.4px`).
- **Scores:** `8/7/5/7/6/8/6`

### Round 2 (`r2`)
- **Report & Frame Findings:**
  - All 10 `JUMP` hints eliminated! Smooth `176px` ease-in-out camera glide over `320ms`; clean airy hills with zero prop-on-tree overlap; `--reduced` produced `0` movers and `0` hints.
  - Remaining defects:
    1. `POP-OUT f24 · #map-fighter-traveler`: hard unmount on arrival + ~3px vertical handoff shift.
    2. `startTs` initialized outside first rAF tick caused 1-frame `--twice` variance.
    3. Spot-check of `save=fresh` (`1-1`) revealed a horizontal seam at `bottom: 220px` beneath the lower-left bush.
- **Scores:** `9/9/8/9/9/9/7`

### Round 3 (`r3` — accepted)
- **Changes:** Added 2-frame landing dissolve (`t ∈ [0.9, 1.0]`) + matched `fighterDeckPoint` Y baseline; anchored `startTs` on first rAF tick; anchored Sunny Meadow base hill plate cleanly at `bottom: 0` (erasing the `1-1` bottom seam completely).
- **Report & Frame Verdict:**
  - Response: **f0** (0 ms); settled **f32** (512 ms); **0 hints** (`_None._`)!
  - Camera glide: `176px` in `21f/336ms`, `ease-in-out`.
  - Fighter hop: `84px` curved arc (`53px` bow) in `20f/320ms`, `ease-in-out`, smooth handoff.
  - `--twice`: zero effect variance (only 3px idle `"zZ"` sleep particle).
  - `--reduced`: `0` tracked movers, `0` hints.
  - Spot checks verified razor-sharp hero framing on `1-1` (bottom of campaign), `1-4` (mid-Meadow with `NEW`, chest & `WIN KEY`), and `5-5` (Starfall Summit boss Hydra).
- **Final Scores:** `9/10/9/10/9/10/9`

### Round 4 (`r4-live` — mathematical non-overlap layout solver)
- **Changes:** Extracted single-source-of-truth geometry & pairwise 3-state non-overlap solver (`mapLayoutGeometry.ts`) shared across `computeMapLayout`, `MapNode`, `MapKeyNode`, `fighterDeckPoint`, and `FighterTraveler`. Tightened `TouchableOpacity` width to `pedW` with `pointerEvents="none"` on overhanging pedestal art and locked `WIN KEY` badges; gave side/practice Hero Stages proportional width (`Math.min(156, 0.415 × mapWidth)`); stepped side branches diagonally upward with deterministic 3-state hit-box (`>= 16px`) & visual-envelope (`>= 8px`) clearance across all 60 nodes, 14 Golden Rescue Keys, and 240px–560px widths.
- **Report & Frame Verdict:**
  - `r4-live`: **f0** response (0 ms), settled **f31** (496 ms), **0 hints** (`_None._`), `202px` ease-in-out camera glide (`21f/336ms`), `88px` curved fighter hop (`20f/320ms`); `--reduced` has `0` movers & `0` hints.
  - Verified live Playwright DOM bounding boxes + pointer clicks on `before:1-5` (`1-4D` Training Dummy expanded → `1-4` re-selectable immediately without interception, `key-1` clear of expanded `1-4`) and `maxed` (all 60 nodes + chained `3-3` → `3-3E` → `3-3E2`) on `390×844` and `320×568`.
