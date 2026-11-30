# NShapes 2D Skeletal Rig & Style Store Editing Guide

NShapes' 6 playable fighters (**Orange Tabby**, **Sly Fox**, **Badger**, **Emperor Penguin**, **Corgi**, and **Pelican**) run on a **100% pure-code 2D vector skeletal rig** built in `src/rig/`.

Everything is plain TypeScript data + SVG vector shapes—no external image editors, no sprite baking, no binary exports. You can tweak any animal's fur color, ear shape, snout, hat perch, or sunglasses fit in seconds and inspect all 6 species side-by-side at **`/dev/rig-studio`**.

---

## 1. File Map

```text
src/rig/
├── types.ts                  # Canonical TypeScript contracts (skeleton, sockets, cosmetics, emotes)
├── mannequin.ts              # 100×100 chibi blueprint + 9-slice parametric fit helpers
├── emotions.ts               # All 23 gameplay emotions & live gameplay resolution rules
├── expressions.tsx           # Cartoon facial expression renderer (eyes, brows, mouths, marks, 3-step blinks)
├── SkeletalRigRenderer.tsx   # Nested parent→child bone renderer (Reanimated + react-native-svg)
├── index.ts                  # Public barrel export for the rig & catalog
├── wardrobeStore.ts          # Free per-character saved loadouts & persistence
├── characters/               # One clean, easy-to-edit file per playable fighter
│   ├── orangeTabby.ts
│   ├── slyFox.ts
│   ├── badger.ts
│   ├── emperorPenguin.ts
│   ├── corgi.ts
│   └── pelican.ts
├── cosmetics/                # Free parametric vector cosmetics (all 5 slots)
│   ├── hats.ts               # 12 hats (propeller beanie, top hat, crown, wizard hat, ...)
│   ├── eyewear.ts            # 7 eyewear pieces (9-slice shades, starburst, visor, monocle, ...)
│   ├── outfits.ts            # 8 multi-bone costumes (hoodie, tuxedo, knight, astronaut, ...)
│   ├── capes.ts              # 6 capes & back bling (hero cape, wings, jetpack, backpack, ...)
│   └── props.ts              # 5 held hand props (foam finger, wand, rubber chicken, trophy, ...)
└── emotes/
    └── emoteClips.ts         # 8 reusable bone-keyframe emotes shared across all 6 fighters
```

---

## 2. Canonical Bone Hierarchy (`100×100` ViewBox)

Every fighter shares one **3/4 right-facing chibi mannequin** inside a `0..100 × 0..100` coordinate space:

```text
root (size × size, optional closeup="face" zoom)
 └─ hips (pivot ~ 50, 79) — bounce, crouch, jump, squash & stretch
     ├─ backSlot (synced to torso, behind legs) — capes, wings, jetpacks, backpacks
     ├─ tail (pivot ~ 34, 75) — species tail wag
     ├─ legBack (pivot ~ 42, 81)
     ├─ legFront (pivot ~ 57, 81)
     └─ torso (pivot ~ 50, 76) — breathing lean & sway
         ├─ armBack (pivot ~ 37, 63) — back arm + outfit back sleeve
         ├─ torsoBase + outfit.torso + outfit.neck
         ├─ head (pivot ~ 51, 56) — nods, tilts, hit recoil
         │   ├─ hatBack (secondary spring follow-through!)
         │   ├─ earBack / earFront (layered via sockets.hat.earMode)
         │   ├─ headBase + markings + snoutOrBeak
         │   ├─ face (expressions.tsx: 23 emotions + 3-step blink + gaze)
         │   ├─ eyewear (9-slice parametric sunglasses/glasses/visor)
         │   └─ hatFront (secondary spring follow-through!)
         └─ armFront (pivot ~ 62, 64) — front arm + outfit front sleeve
             └─ prop (anchored to sockets.handR!)
```

### Coordinate Budget
- **`y = 2..26`** — Generous headroom for tall hats, crowns, halos, and tall ears inside `0..100`.
- **`y = 26..58`** — Chibi head (`eyeY ≈ 42`, `mouthY ≈ 51`).
- **`y = 58..81`** — Shared torso clothing envelope (`x = 50, y = 69.5, width = 28, height = 22`).
- **`y = 80..92`** — Stubby chibi legs & feet (ground shadow at `y = 92`).

---

## 3. How to Edit Any Character's Look

Open any file in `src/rig/characters/` (for example, `src/rig/characters/slyFox.ts`). Each file is pure TypeScript with four clean sections:

### A. Change Fur / Plumage Colors (`palette`)
Update `lit` (top-left highlight), `base` (mid-tone), and `shadow` (bottom-right bounce shadow). Any shape with `fill: 'primary'` or `fill: 'secondary'` automatically renders with NShapes' 3-stop directional lighting gradient!

```ts
palette: {
  lit: '#FFB866',
  base: '#FF9538',
  shadow: '#C95814',
  secondaryLit: '#FFFDF7',
  secondary: '#FFF5E6',
  secondaryShadow: '#E6CFAF',
  accent: '#16AA98',
  marking: '#B43E09',
  cheek: '#FF7169',
  stroke: '#383838',
}
```

### B. Tune Cosmetic & Expression Alignment (`sockets`)
If a hat sits slightly too high/low or sunglasses arms look too long/short on a species, tweak that character's `sockets`—you never have to touch individual hats or glasses:

- **`sockets.eyes`**:
  - `x`, `y`: midpoint between both eyes.
  - `eyeSpan`: center-to-center distance between left & right eyes (controls nose bridge width!).
  - `templeX`: X coordinate of the left side of the head at eye height (eyewear temple arms automatically terminate right here!).
  - `angle`: subtle eye-line tilt.
- **`sockets.hat`**:
  - `x`, `y`: crown anchor where the hatband rests.
  - `bandWidth`: width of the head across the hatband (`30` is canonical 1.0× scale).
  - `angle`: jaunty resting tilt in degrees.
  - `earMode`:
    - `'between'` — hat back sits behind ears, hat front sits over forehead (best for Tabby, Fox, Corgi).
    - `'behind'` — hat wraps cleanly over small ears or crests (best for Badger, Penguin, Pelican).
    - `'front'` — near ear pokes out in front of the hat side.
- **`sockets.torso` & `sockets.neck`**: center/size of the character's chest & collar so hoodies, tuxedos, armor, and robes hug cleanly.
- **`sockets.handR` & `sockets.back`**: exact grip for held props and upper-back anchor for capes/wings/jetpacks.
- **`sockets.mouth`**: `{ x, y, scale, kind }` where `kind` is `'cat' | 'canine' | 'mammal' | 'beak_short' | 'beak_long'`.

### C. Edit Vector Shapes (`parts`)
Every part (`head`, `markings`, `earBack`, `earFront`, `snoutOrBeak`, `tail`, `torsoBase`, `armBack`, `armFront`, `legBack`, `legFront`) is an array of declarative `RigShapeSpec` primitives (`path`, `circle`, `ellipse`, `rect`, `polygon`, `line`, `star`, `sparkle`, `rim`, `group`).

- Use `kind: 'rim'` for warm `#FFFDF5` upper-left sunlit edge highlights—they automatically vanish in `#121212` Silhouette Audit mode.
- Add `skipInSilhouette: true` on glossy reflections or translucent washes.

---

## 4. How to Add a New Cosmetic (Hat, Sunglasses, Outfit, Cape, or Prop)

All cosmetics are **100% free** (`free: true`) and live in `src/rig/cosmetics/*.ts`.

### Adding a Hat (`src/rig/cosmetics/hats.ts`)
Draw your hat in local hat space where `(0, 0)` is the center of the hatband, `x ∈ [-15, 15]` is width `30`, and `y < 0` rises upward. Wrap it in `computeHatFit(sockets.hat).transform`:

```ts
{
  id: 'hat_party_cone',
  name: 'Party Cone',
  slot: 'hat',
  tagline: 'Confetti-ready celebration point.',
  category: 'Silly',
  free: true,
  defaultColors: { primary: '#FF7169', secondary: '#FFDE00', accent: '#16AA98' },
  renderFront: (sockets, colors) => {
    const fit = computeHatFit(sockets.hat);
    return [
      {
        kind: 'group',
        transform: fit.transform,
        children: [
          { kind: 'polygon', points: '-12,1 0,-22 12,1', fill: colors.primary, stroke: 'stroke', strokeWidth: 2.6 },
          { kind: 'circle', cx: 0, cy: -22, r: 3.5, fill: colors.secondary, stroke: 'stroke', strokeWidth: 2.1 },
        ],
      },
    ];
  },
}
```

### Adding Eyewear (`src/rig/cosmetics/eyewear.ts`)
Call `computeEyewearFit(sockets.eyes, { lensWidth: 10.4, lensHeight: 7.4 })`:
- Draw the left lens at `fit.leftCenter` (`lensWidth × lensHeight`) and right lens at `fit.rightCenter` — lenses stay **undistorted** on every face!
- Connect the bridge from `fit.bridgeStartX` to `fit.bridgeEndX` at `fit.bridgeY`.
- Draw the 3/4 temple arm from `fit.templeStartX` to `fit.templeEndX` at `fit.templeY` (automatically lands on the head edge of skinny Fox AND wide Badger AND Pelican!).

### Adding an Outfit (`src/rig/cosmetics/outfits.ts`)
Use `outfitLayers: { torso, armBack, armFront, neck }` with `computeOutfitFit(sockets.torso, sockets.neck)`. Putting sleeves in `armBack` / `armFront` ensures they move seamlessly with the skeleton's arm bones during every emote and attack!

---

## 5. Gameplay Emotions & Emotes

### All 23 Emotions (`src/rig/emotions.ts` & `src/rig/expressions.tsx`)
- **Ambient:** `neutral`, `confident`, `focused`, `fired_up`, `sleepy_doze`, `urgent_sweat`
- **Combat:** `attack_fierce`, `counter_parry`, `shield_block`, `battered_grit`
- **Feedback:** `mistake_oops`, `grace_relief`, `pain_wince`, `dizzy_ko`, `aha_hint`, `defeat_slump`
- **Celebration & Playful:** `heal_bliss`, `powerup_hype`, `ecstatic_joy`, `victory_proud`, `pet_blush`, `cool_shades`, `silly_blep`

To add a new emotion: add its ID to `RIG_EMOTION_IDS` in `src/rig/types.ts`, metadata to `EMOTION_META` in `src/rig/emotions.ts`, and eye/brow/mouth artwork in `src/rig/expressions.tsx`.

### Adding a New Emote (`src/rig/emotes/emoteClips.ts`)
Add an `EmoteDef` with keyframes (`t` from `0` to `1`) targeting any subset of canonical bones (`hips`, `torso`, `head`, `armBack`, `armFront`, `legBack`, `legFront`, `tail`, `earBack`, `earFront`, `hatBounce`, `capeSway`, `prop`) and Disney easings (`'anticipate'`, `'pop'`, `'snapBack'`, `'easeOut'`, `'easeIn'`, `'easeInOut'`). Every emote automatically works on all 6 fighters!

---

## 6. Visual Verification Workflow

1. Open **`/dev/rig-studio`** in the web app (`npx expo start --web`) to inspect:
   - **6×Cosmetic Fit Matrix** (all 6 animals side-by-side wearing any hat, eyewear, outfit, cape, and prop)
   - **Full 23-Emotion Sheet** (verify instant readability at both small HUD and large preview sizes)
   - **Emote & Silhouette Audit** (`#121212` silhouette check across all 6 species)
2. Run automated checks before committing:
   ```bash
   npm run verify:guardrails && npm run test:fast
   ```
