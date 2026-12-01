# NShapes 2D Skeletal Rig & Style Store Editing Guide

NShapes' 6 playable fighters (**Orange Tabby**, **Sly Fox**, **Panda**, **Emperor Penguin**, **Corgi**, and **Axolotl**) run on a **100% pure-code front-facing Mashimaro / mochi plush 2D vector skeletal rig** built in `src/rig/`.

Everything is plain TypeScript data + hand-inked SVG vector shapes with warm dark-espresso outlines (`#231A16`), muted vintage cel shading, dusty-rose plush cheeks (`#E68F88`), and zero default clothes on base characters—every hat, bandana, scarf, vest, eye style, shade, cape, prop, and emote lives in the **100% Free Style Store** and can be previewed side-by-side at **`/dev/rig-studio`**.

---

## 1. File Map

```text
src/rig/
├── types.ts                  # Canonical TypeScript contracts (16 bones, 2.5D volumetric, FacePose, VFX, 6 slots, 10 eyes)
├── mannequin.ts              # Unified front-facing 100×100 mochi mannequin, PersonalityProfile, true gravity easings & fitters
├── emotions.ts               # 10 blinkable doc Eye Styles + 23 gameplay emotions & resolution rules
├── FaceRig.tsx               # 60fps UI-thread decomposed 6-layer living face (blinks, saccades, brows, mouth chatter, live VFX)
├── expressions.tsx           # Static fallback / reference Mashimaro facial expression renderer
├── RigVfxLayer.tsx           # GPU-animated cartoon motion VFX (foot dust puffs, smears, music notes, sparkles, parry flash)
├── SkeletalRigRenderer.tsx   # Nested 2-segment arms, world-space grounded feet, 2.5D parallax, 6×6 combinatorial idle & springs
├── index.ts                  # Public barrel export (`WARDROBE_CATALOG`, `resolveLoadoutToRigProps`)
├── wardrobeStore.ts          # Free per-character loadouts, persistence & Badger→Panda / Pelican→Axolotl migration
├── characters/               # One clean, easy-to-edit file per playable fighter (zero default clothes!)
│   ├── orangeTabby.ts        # Warm muted cinnamon-orange mochi tabby (`chill_lines` `- -` eyes)
│   ├── slyFox.ts             # Cozy russet fox with fluffy cheek tufts & cream chest (`happy_arcs` `^ ^` eyes)
│   ├── panda.ts              # Plump chill panda with dark patches & 3 blush hashes (`diamond_gleam` eyes)
│   ├── emperorPenguin.ts     # Smooth slate-blue mochi penguin with heart face (`googly_wide` eyes)
│   ├── corgi.ts              # Tall rounded ears, forehead blaze & white socks (`star_eyes` eyes)
│   └── axolotl.ts            # Pastel pink plush axolotl with 3 coral gill fronds/side (`spiral_swirl` eyes)
├── cosmetics/                # 100% FREE parametric vector cosmetics across all 6 slots
│   ├── hats.ts               # 17 hats (Propeller Beanie, Knit Beanie, Explorer Cap, Nightcap, Fedora, Tangerine, ...)
│   ├── eyewear.ts            # 7 front-facing 9-slice eyewear pieces (Cool Shades, Starburst, Heart, Pixel, Visor, ...)
│   ├── neck.ts               # 6 dedicated neckwear items (Star Bandana, Fringe Scarf, Explorer Neckerchief, Bell Collar, ...)
│   ├── outfits.ts            # 9 multi-bone costumes (Explorer Vest, Cozy Hoodie, Tuxedo, Knight, Astronaut, ...)
│   ├── capes.ts              # 6 symmetric front-facing capes & back bling (Hero Cape, Fairy/Angel Wings, Jetpack, ...)
│   └── props.ts              # 5 handheld right-hand props (Foam Finger, Magic Wand, Rubber Chicken, Trophy, Lollipop)
└── emotes/
    └── emoteClips.ts         # 8 reusable bone-keyframe emotes shared across all 6 fighters
```

---

## 2. Unified Front-Facing Mochi Mannequin (`100×100` ViewBox)

**Key rule for adding or editing characters:** every playable critter locks onto the **exact same front-facing head center `(50, 41)`, crown `y ≈ 21.5`, eye line `y ≈ 41.5..42.5`, and neck seam `y ≈ 57.5`**, while filling a plump mochi-pear envelope (`50–60u` wide chubby dumpling heads flowing seamlessly into `54–62u` pear bodies, or Axolotl's chibi `53u` head over `40u` body). That invariant (checked automatically by `validateCharacterSockets`) guarantees every hat, eyewear, bandana, scarf, vest, cape, prop, and future animal snaps cleanly without per-item hacks!

### Bone & Layer Hierarchy (Back → Front)

```text
root (size × size, dynamic ground shadow coupled to live hips height/squash + closeup="face" zoom)
 └─ hips (grounded pivot 50, 90.5) — foot-anchored plush squish, jump & U-arc weight shift
     ├─ backSlot (synced to torso, pivot 50, 58) — symmetric capes/wings with 2nd-order spring lag
     ├─ tail (pivot 72, 79; left on Tabby) — species tail wag
     ├─ torsoBase + outfit.torso (pivot 50, 79) — wide plump pear body + Explorer Vest / Hoodie / Tuxedo
     ├─ legBack (38, 86) & legFront (62, 86) — sitting paws / webbed feet / standing legs
     └─ torsoUpper (pivot 50, 79)
         ├─ armBack (29, 62) — viewer's LEFT open-rooted arm + outfit left sleeve
         ├─ armFront (71, 62) — viewer's RIGHT open-rooted arm + outfit right sleeve
         │   └─ prop (sockets.handR ~ 80, 72) — handheld cosmetic prop
         ├─ neckSlot (bone `neckSway`, pivot sockets.neck ~ 50, 57.5) — Bandana, Scarf, Neckerchief, Bell Collar (2nd-order spring lag, OVER outfit!)
         └─ head (pivot 50, 56; soft chin overlap & micro-squash lag!)
             ├─ hatBack & ears (layered via sockets.hat.earMode; independent 2nd-order spring lag)
             ├─ headBase + markings + snoutOrBeak
             ├─ face (expressions.tsx: 10 Eye Styles + 23 emotions + feathered radial cheek blushes / Panda hashes + `panda_smile`)
             ├─ snoutOverlay (nose / beak details)
             ├─ eyewear (symmetric front-facing 9-slice shades/glasses/visor)
             └─ hatFront (physics-tuned 2nd-order damped spring follow-through!)
```

---

## 3. How to Edit Any Character's Look

Open any file in `src/rig/characters/` (for example, `src/rig/characters/panda.ts`). Every file is pure TypeScript (no JSX):

### A. Colors, Painterly Gradients & Stroke Hierarchy (`palette`, `MOCHI_STROKE`)
- Keep outlines warm dark-espresso (`stroke: MOCHI_INK` = `'#231A16'`) and cheeks dusty rose (`cheek: MOCHI_BLUSH` = `'#E68F88'`).
- Use the 3-tier stroke hierarchy exported from `mannequin.ts`: `MOCHI_STROKE = { outer: 3.0, limb: 2.5, inner: 1.45, delicate: 1.2 }` (avoid harsh horizontal chin guillotines; draw open-rooted arms so shoulders flow seamlessly into torso fur).
- Shapes support:
  - `fill: 'primary'` / `'secondary'` (automatic warm cel gradient)
  - `gradient: { lit, base, shadow, x1?, y1?, x2?, y2?, stops? }` (directional multi-stop linear gradients for vertical feathered fur fades on Fox ears/paws & Axolotl coral gills)
  - `radialGradient: { cx, cy, r, fx?, fy?, stops }` (soft feathered cheek/crown/belly glows)

### B. Signature Resting Eyes, Mouths & Cheeks
- `defaultEyeStyle`: sets the character's default resting eyes (`'happy_arcs'`, `'chill_lines'`, `'diamond_gleam'`, `'googly_wide'`, `'star_eyes'`, `'spiral_swirl'`, `'plus_cross'`, `'sleepy_lids'`, `'target_rings'`, or `'cozy_dots'`).
- `sockets.mouth.kind`: `'mammal'`, `'cat'`, `'canine'`, `'panda_smile'` (tiny open dusty-rose smile tongue under compact `w` lip), `'beak_short'`, or `'beak_long'`.
- `cheekStyle`: `'oval'` (feathered radial dusty-rose blush glow) or `'hashes'` (Panda's 3 slanted blush slashes).
- Leave static cheek blush OUT of `parts.markings` — `expressions.tsx` renders feathered radial cheeks automatically and softens/hides them during hurt/KO/sad emotions!

### C. Unified Sockets (`sockets`)
Keep `eyes.x` & `hat.x` within `[48, 52]`, `hat.y` within `[18.5, 24.5]`, `eyes.y` within `[39.5, 44.5]`, `eyes.eyeSpan` within `[17, 28]`, `hat.bandWidth` within `[28, 42]`, `neck.width` within `[22, 48]`, and `torso.width` within `[34, 66]` so `validateCharacterSockets` stays green and every cosmetic scales cleanly across all critters.

---

## 4. Swappable Eye Styles & 23 Gameplay Emotions

- **10 Free Eye Styles (`EYE_STYLES` in `src/rig/emotions.ts`):**
  `happy_arcs` (`^ ^`), `chill_lines` (`- -`), `diamond_gleam`, `googly_wide`, `star_eyes`, `spiral_swirl`, `plus_cross` (`+ +`), `sleepy_lids`, `target_rings`, `cozy_dots`.
- **23 Dynamic Gameplay Emotions (`EMOTION_META` in `src/rig/emotions.ts`):**
  During live gameplay beats (`confident`, `focused`, `fired_up`, `attack_fierce`, `counter_parry`, `shield_block`, `mistake_oops`, `grace_relief`, `pain_wince`, `battered_grit`, `dizzy_ko`, `heal_bliss`, `powerup_hype`, `aha_hint`, `pet_blush`, `ecstatic_joy`, `victory_proud`, `defeat_slump`, `sleepy_doze`, `urgent_sweat`, `cool_shades`, `silly_blep`), the dynamic expression takes over and then smoothly returns to the player's equipped `eyeStyle` at rest!

---

## 5. How to Add Cosmetics & Emotes

All cosmetics live in `src/rig/cosmetics/*.ts` and use parametric fitters from `src/rig/mannequin.ts`:
- **Hats (`hats.ts`)**: draw in local hat space `(0, 0)` with band width `32` (`x ∈ [-16, 16]`, `y < 0` up) wrapped in `computeHatFit(sockets.hat).transform`.
- **Eyewear (`eyewear.ts`)**: use `computeEyewearFit(sockets.eyes)` — lenses stay undistorted at `leftCenter`/`rightCenter`, bridge adapts to `eyeSpan`, and BOTH left (`templeStartX → templeEndX`) and right (`rightTempleStartX → rightTempleEndX`) arms hug the mochi cheeks cleanly.
- **Neckwear (`neck.ts`)**: draw in local neck space `(0, 0)` with width `32` (`x ∈ [-16, 16]`, `y >= 0` chest drape) wrapped in `computeNeckFit(sockets.neck).transform`. Renders cleanly OVER outfits (`Explorer Vest` + `Explorer Neckerchief`!) and UNDER the chin!
- **Outfits (`outfits.ts`)**: use `outfitLayers: { torso, armBack, armFront, neck }` with `computeOutfitFit(sockets.torso, sockets.neck)`.
- **Capes (`capes.ts`)**: draw symmetrically around local `(0, 0)` wrapped in `computeCapeFit(sockets.back, sockets.torso).transform`.
- **Props (`props.ts`)**: draw at local `(0, 0)` wrapped in `computePropFit(sockets.handR).transform`.
- **Emotes (`src/rig/emotes/emoteClips.ts`)**: animate all 14 canonical bones (`hips`, `torso`, `head`, `armBack`, `armFront`, `legBack`, `legFront`, `tail`, `earBack`, `earFront`, `hatBounce`, `capeSway`, `neckSway`, `prop`) with Disney/Sakurai easings (`snap`, `bounceOut`, `arcHold`, `anticipate`, `pop`, `snapBack`, `easeOut`, `easeIn`, `easeInOut`). Stagger per-bone peaks by drag hierarchy (`hips` → `torso`/`arms` → `head` → `ears`/`hatBounce`/`capeSway`/`neckSway`/`tail`) for authentic overlapping action!

---

## 6. Visual Verification Workflow

1. Open **`/dev/rig-studio`** (`npx expo start --web`) to inspect:
   - All 6 bare mochi characters side-by-side (verify unified head alignment & hand-inked charm)
   - Full 6-slot Cosmetic Fit Matrix (Hat + Shades + Neck + Outfit + Cape + Prop)
   - All 10 Swappable Eye Styles + all 23 Gameplay Emotions
   - Emote Scrub/Live & Solid `#121212` Silhouette Audit
2. Run all automated checks before committing:
   ```bash
   npm run verify:guardrails && npm run test:fast
   ```
