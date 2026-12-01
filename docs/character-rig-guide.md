# NShapes 2D Skeletal Rig & Style Store Editing Guide

NShapes' 6 playable fighters (**Orange Tabby**, **Sly Fox**, **Panda**, **Emperor Penguin**, **Corgi**, and **Axolotl**) run on a **100% pure-code front-facing Mashimaro / mochi plush 2D vector skeletal rig** built in `src/rig/`.

Everything is plain TypeScript data + hand-inked SVG vector shapes with warm dark-espresso outlines (`#231A16`), muted vintage cel shading, dusty-rose plush cheeks (`#E68F88`), and zero default clothes on base characters—every hat, bandana, scarf, vest, eye style, shade, cape, prop, and emote lives in the **100% Free Style Store** and can be previewed side-by-side at **`/dev/rig-studio`**.

---

## 1. File Map

```text
src/rig/
├── types.ts                  # Canonical TypeScript contracts (skeleton, sockets, 6 slots, 10 eye styles, emotes)
├── mannequin.ts              # Unified front-facing 100×100 mochi mannequin + parametric fit helpers
├── emotions.ts               # 10 swappable doc Eye Styles + 23 gameplay emotions & resolution rules
├── expressions.tsx           # Hand-inked Mashimaro facial expression & Eye Style renderer
├── SkeletalRigRenderer.tsx   # Nested parent→child bone renderer (Reanimated + react-native-svg)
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

**Key rule for adding or editing characters:** every playable critter locks onto the **exact same front-facing head center `(50, 41)`, crown `y ≈ 21.5`, head width `~44u` (`x = 28..72`), eye line `y ≈ 42` (`eyeSpan ≈ 20`), neck seam `y ≈ 57.5` (`width ≈ 32`), and plump pear torso `y = 56..87` (`width ≈ 44`)**. That invariant (checked automatically by `validateCharacterSockets`) guarantees every hat, eyewear, bandana, scarf, vest, cape, prop, and future animal snaps cleanly without per-item hacks!

### Bone & Layer Hierarchy (Back → Front)

```text
root (size × size, optional warm oval ground shadow + closeup="face" zoom)
 └─ hips (pivot 50, 82) — plush squish, jump & bounce
     ├─ backSlot (synced to torso, pivot 50, 58) — symmetric capes, wings, jetpacks, backpacks
     ├─ tail (pivot 68, 79; left 32, 79 on Tabby) — species tail wag
     ├─ torsoBase + outfit.torso (pivot 50, 79) — plump pear body + Explorer Vest / Hoodie / Tuxedo
     ├─ legBack (40, 85) & legFront (60, 85) — sitting paws / webbed feet / standing legs
     └─ torsoUpper (pivot 50, 79)
         ├─ armBack (33, 61) — viewer's LEFT tucked arm + outfit left sleeve
         ├─ armFront (67, 61) — viewer's RIGHT tucked arm + outfit right sleeve
         │   └─ prop (sockets.handR ~ 75, 71) — handheld cosmetic prop
         ├─ neckSlot (sockets.neck ~ 50, 57.5) — Star Bandana, Scarf, Explorer Neckerchief, Bell Collar (OVER outfit!)
         └─ head (pivot 50, 56; chin naturally overlaps top rim of neckwear!)
             ├─ hatBack & ears (layered via sockets.hat.earMode)
             ├─ headBase + markings + snoutOrBeak
             ├─ face (expressions.tsx: 10 swappable Eye Styles + 23 Mashimaro emotions + dusty rose cheeks)
             ├─ snoutOverlay (nose / beak details)
             ├─ eyewear (symmetric front-facing 9-slice shades/glasses/visor)
             └─ hatFront (secondary spring follow-through!)
```

---

## 3. How to Edit Any Character's Look

Open any file in `src/rig/characters/` (for example, `src/rig/characters/panda.ts`). Every file is pure TypeScript (no JSX):

### A. Colors (`palette`)
- Keep outlines warm dark-espresso (`stroke: MOCHI_INK` = `'#231A16'`) and cheeks dusty rose (`cheek: MOCHI_BLUSH` = `'#E68F88'`).
- Shapes with `fill: 'primary'` or `fill: 'secondary'` automatically receive a subtle vintage storybook cel gradient (`lit` → broad flat `base` → warm `shadow`).

### B. Signature Resting Eyes & Cheeks
- `defaultEyeStyle`: sets the character's default resting eyes (`'happy_arcs'`, `'chill_lines'`, `'diamond_gleam'`, `'googly_wide'`, `'star_eyes'`, `'spiral_swirl'`, `'plus_cross'`, `'sleepy_lids'`, `'target_rings'`, or `'cozy_dots'`).
- `cheekStyle`: `'oval'` (soft dusty rose blush ovals) or `'hashes'` (Panda's 3 slanted blush slashes).
- Leave static cheek blush OUT of `parts.markings` — `expressions.tsx` renders resting cheeks automatically and softens/hides them during hurt/KO/sad emotions!

### C. Unified Sockets (`sockets`)
Keep `eyes.x` & `hat.x` within `[48, 52]`, `hat.y` within `[19.5, 24.5]`, `eyes.y` within `[39.5, 44.5]`, and `eyes.eyeSpan` within `[17, 23]` so `validateCharacterSockets` stays green and every cosmetic fits across all critters.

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
- **Emotes (`src/rig/emotes/emoteClips.ts`)**: animate canonical bones (`hips`, `torso`, `head`, `armBack`, `armFront`, `legBack`, `legFront`, `tail`, `earBack`, `earFront`, `hatBounce`, `capeSway`, `prop`) with Disney easings (`anticipate`, `pop`, `snapBack`, `easeOut`, `easeIn`, `easeInOut`).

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
