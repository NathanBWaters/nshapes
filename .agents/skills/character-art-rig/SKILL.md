---
name: character-art-rig
description: >-
  Art direction, canonical Mashimaro reference images, current Gemini image &
  video model rules, and pure-code 16-bone 2.5D skeletal rig playbook for
  TrioEvo characters. Use whenever generating character concept portraits,
  choosing image/video models, authoring or fixing a playable fighter rig in
  `src/rig/characters/`, wiring `SPECIES_CODE`/`wardrobeStore.ts`/`ICON_REGISTRY`,
  visually auditing characters in `/dev/rig-studio`, or deciding between
  Mashimaro skeletal rigs and `8×8` Gemini Omni WebP sprite atlases.
---

# Character art and rigs

> **Changed in v0.1.467: playable heroes are painted paper puppets.** Read [docs/heroes.md](../../../docs/heroes.md) first; it replaces every step below that sculpts a hero's body, face or arms from SVG shapes (`src/rig/characters/*.ts` `parts`, `FaceRig`, `LiveArmLayer`, `SPECIES_CODE`). Those shapes are no longer drawn. Hero art comes from `scripts/art/heroes/` (`gemini-nano-banana-3`, `thinking_level: high`), in the style of the alien standees. What still holds below: enemy art, the wardrobe, sockets, and checking everything by eye in `/dev/rig-studio`.

## Core rule

```
ALWAYS PASS BOTH COMMITTED MASHIMARO REFERENCE IMAGES TO A CURRENT NON-DEPRECATED
IMAGE MODEL, AUTHOR PLAYABLE FIGHTERS AS PURE-CODE 16-BONE MOCHI RIGS WITH ZERO
DEFAULT CLOTHES, AND VERIFY ALL 4 TABS VISUALLY IN /dev/rig-studio.
```

Playable fighters in TrioEvo render at **Priority 1** via `SkeletalRigRenderer` (`src/rig/`), NOT legacy `assets/fighters/*.webp` sprite sheets. A pure-code Mashimaro mochi rig locked to the unified front-facing `100×100` mannequin automatically inherits all **50 free Style Store cosmetics**, **10 swappable eye styles**, **23 gameplay emotions**, **8 emotes**, **2.5D spherical yaw turns**, and **wear-and-tear overlays** with zero per-species cosmetic hacks.

Companion playbooks: [add-character](../add-character/SKILL.md) (full E2E checklist) · [character-passives-synergy](../character-passives-synergy/SKILL.md) (gameplay & skill webs) · [motion-loop](../motion-loop/SKILL.md) (frame-by-frame motion verification).

---

## 1. Committed Canonical Mashimaro Reference Images

Never depend on ephemeral scratch paths. Every character concept generation and rig sculpt MUST reference the two canonical sheets committed directly inside this skill:

| Reference Image | Path | What It Locks |
|---|---|---|
| **Bare Roster Sheet** | [bare-roster-reference.png](references/bare-roster-reference.png) | Exact Mashimaro / mochi plush silhouette across all 6 baseline fighters: warm dark-espresso `#231A16` hand-inked outlines, muted vintage storybook cel palette (zero neon), dusty-rose `#E68F88` cheek blush, warm cream `#FFFBF2` highlight pills, warm taupe `#C4AD8E` ground shadow oval, plump pear-dumpling body, and **zero default clothing**. |
| **Socket Alignment Guide Sheet** | [bare-roster-guides-reference.png](references/bare-roster-guides-reference.png) | Shared front-facing `100×100` horizontal alignment bands across species: **crown band `y ≈ 21.5`** (orange dashed line), **eye line `y ≈ 41.5`** (teal dashed line), and **neck seam `y ≈ 57.5`** (crimson dashed line) so every hat, eyewear, neckwear, outfit, cape, and prop swaps seamlessly. |

---

## 2. Image & Video Model Policy (Current vs. Banned)

### 2.1 Approved Current Models

| Task | Model ID | When & How to Use |
|---|---|---|
| **Concept Portrait / Multi-Ref Style Lock (Default)** | **`gemini-nano-banana-2.1`** | Default model for generating new playable fighter concept art. Supports **multi-image reference fusion up to 14 reference images** (`-i`). **ALWAYS pass both `bare-roster-reference.png` and `bare-roster-guides-reference.png`** so ink weight, blush, proportions, and bare-plush style match 1:1. |
| **Hero-Quality Reference Sheet / `Pose0`** | **`gemini-3-pro-image`** *(Nano Banana Pro)* | Use for high-craft multi-character hero sheets or clean chroma-key `Pose0` anchors (`~$0.134`/1K–2K image; combine 4–8 characters on one sheet when batching). Always pass both reference sheets via `-i`. |
| **Rapid Rough Silhouette Drafts Only** | **`gemini-3.1-flash-lite-image`** | Fast silhouette brainstorming only; always upgrade final references to `gemini-nano-banana-2.1` or `gemini-3-pro-image`. |
| **Animated `8×8` WebP Sprite-Atlas Loops (Enemies & Bosses)** | **`gemini-omni-1.2-flash`** *(Interactions API)* | Use for **enemies & bosses** (`assets/enemies/*.webp`, 3/4 LEFT stance), **NOT playable fighters**. Pass the pixel-identical `1280×720` `#00FF00` (or `#FF00FF` for green creatures) `Pose0` PNG **twice** (`-i pose0.png -i pose0.png`), `duration: 3s`, `16:9`, `720p` (bosses) or `360p` (mobs), locked static tripod camera via natural language (**no `<FIRST_FRAME>` tags**). Follow the global `sprite-atlas-loops` skill (`AVAssetReader` `extract_native_frames.swift` + `atlas_utils.py` single global union bbox + `SPRITE-POP` gate). |

### 2.2 Deprecated / Banned Models — NEVER USE

- **NEVER use deprecated image models:** `gemini-3.1-flash-image-preview`, `gemini-3.1-flash-image`, `gemini-2.5-flash-image`, `imagen-4.0-*`, `imagen-3.0-*`.
- **NEVER use deprecated video models:** `gemini-omni-1.1-flash`, `gemini-omni-flash-preview`, `veo-3.1-*`, `veo-3.0-*`, `veo-2.0-*`.

### 2.3 Playable Fighter vs. Enemy Rendering Decision Matrix

| Character Type | Primary Visual Pipeline | Why |
|---|---|---|
| **Playable Fighter** | **Mashimaro 16-Bone 2.5D Skeletal Rig** (`src/rig/characters/<id>.ts` → `SkeletalRigRenderer`, Priority 1) | Supports all 50 free cosmetics, 10 swappable eyes, 23 emotions, 8 emotes, 2.5D yaw spins, and zero extra asset bundle weight. **Do NOT create legacy `assets/fighters/*.webp` files** for new fighters (and ensure `__tests__/artAndSilhouettes.test.tsx` scopes its legacy `FIGHTER_SPRITE_ATLASES` assertion strictly to the original legacy atlas keys). |
| **Enemy / Boss** | **Gemini Omni `8×8` WebP Sprite Atlas** (`assets/enemies/<slug>.webp` → `EnemySpriteRig`) | 3/4 LEFT facing, rich painterly animation loops (`idle`, `windup`, `attack`, `cheer`, `hurt`, `sleepy`), zero cosmetic equip requirements. |

---

## 3. Generating Character Reference Art (Two Paths)

### Path A — Antigravity `image-generator` Subagent (Preferred Inside Antigravity)

When running in an Antigravity session with an image-generation subagent available, invoke it with:
1. **Explicit model lock:** Request **`gemini-nano-banana-2.1`** (default) or **`gemini-3-pro-image`** (hero sheet)—explicitly forbidding deprecated `gemini-3.1-flash-image-preview` and `imagen-*`.
2. **Both committed reference paths attached:**
   - `.agents/skills/character-art-rig/references/bare-roster-reference.png`
   - `.agents/skills/character-art-rig/references/bare-roster-guides-reference.png`
3. **Locked prompt spec:**
   > Front-facing straight-on bare Mashimaro mochi plush portrait of **`<SPECIES>`** matching the EXACT art style, warm dark-espresso `#231A16` hand-inked outlines, muted vintage storybook cel shading (zero neon), dusty-rose `#E68F88` cheek blush, warm `#FFFBF2` highlight pills, plump dumpling-pear proportions, aligned crown/eye/neck bands, and **ZERO clothing or accessories** of the attached reference characters. Plain `#F4EFEA` warm cream paper backdrop, centered with generous top headroom for hats, no text, no sparkles, no ground props.

### Path B — `gemini-api` CLI (Shell / Script Workflow)

```bash
# 1. Verify active auth source first (beware exported GEMINI_API_KEY overriding keychain!)
gemini-api whoami

# 2. Generate reference portrait locked to BOTH committed Mashimaro sheets (supports up to 14 -i refs)
gemini-api image \
  "Create a front-facing bare Mashimaro mochi plush character portrait of <SPECIES> matching the EXACT art style, warm dark-espresso #231A16 hand-inked outlines, muted vintage storybook cel shading (zero neon), dusty-rose #E68F88 cheek blush, warm #FFFBF2 highlight pills, plump pear-body proportions, centered crown/eye/neck alignment bands, and ZERO clothing or accessories of the reference sheets. Plain #F4EFEA warm cream paper background, generous top headroom for hats, no text, no sparkles." \
  -m gemini-nano-banana-2.1 \
  -i .agents/skills/character-art-rig/references/bare-roster-reference.png \
  -i .agents/skills/character-art-rig/references/bare-roster-guides-reference.png \
  --aspect-ratio 1:1 --image-size 1K \
  --out ./scratch/<slug>-ref.png

# (Optional hero multi-character sheet: swap to -m gemini-3-pro-image --image-size 2K)
```

> **Offline / No-Key Fallback:** Because playable fighters render 100% from pure-code TypeScript vector rigs (`src/rig/characters/<id>.ts`), if `gemini-api` CLI or `GEMINI_API_KEY` is unavailable in the current shell, inspect `bare-roster-reference.png` and `bare-roster-guides-reference.png` directly with `read_file`, author the vector rig against those exact tokens and socket bands, and iterate visually against live `/dev/rig-studio` screenshots!

---

## 4. Authoring a Mashimaro 16-Bone 2.5D Skeletal Rig (`src/rig/characters/<id>.ts`)

Use `src/rig/characters/orangeTabby.ts` (or `corgi.ts`, `axolotl.ts`, `emperorPenguin.ts` for beak species) as your structural template. Every character file is **pure TypeScript `RigShapeSpec[]` with zero JSX**.

### 4.1 Mandatory Art Tokens (`src/rig/mannequin.ts`)

| Token | Value | Usage |
|---|---|---|
| `MOCHI_INK` | `#231A16` | Warm dark-espresso hand-inked outlines (**never cold `#000000`**) |
| `MOCHI_BLUSH` | `#E68F88` | Dusty rose plush cheek blush (`cheekStyle: 'oval'` or `'hashes'`) |
| `MOCHI_HIGHLIGHT` | `#FFFBF2` | Warm cream highlight pills & `kind: 'rim'` specular arcs |
| `MOCHI_GROUND_SHADOW` | `#C4AD8E` | Grounding oval at `y = 91.5` (rendered automatically by `SkeletalRigRenderer`) |
| `MOCHI_STROKE` | `outer: 3.0`, `limb: 2.5`, `inner: 1.45`, `delicate: 1.2` | 3-tier storybook stroke hierarchy |
| **Palette rule** | Muted vintage storybook tones (`lit`, `base`, `shadow`, `secondaryLit`, `secondary`, `secondaryShadow`, `accent`, `marking`, `cheek`, `lidFill`, `darkEyeMask`) | **Zero neon colors; zero default clothes** on base character geometry. Set `darkEyeMask: true` if eyes sit on dark fur/mask patches (like Panda/Raccoon) so eyes invert crisply. |

### 4.2 Hard `validateCharacterSockets` Bounds (`src/rig/mannequin.ts`)

Every `CharacterAppearanceDef` is validated in unit tests (`__tests__/skeletalRig.test.tsx`) and `/dev/rig-studio`. Stay inside these exact bounds in `0..100` SVG space:

| Socket | Required Bounds | Canonical Target | Notes |
|---|---|---|---|
| `eyes` | `x ∈ [48, 52]`, `y ∈ [39.5, 44.5]`, `eyeSpan ∈ [17, 28]`, `templeX ∈ [14, leftEyeX - 3)`, `rightTempleX ∈ (rightEyeX + 3, 86]` | `x: 50, y: 41..42, eyeSpan: 20..22, templeX: 23..28, rightTempleX: 72..77` | Locks all eyewear bridges & temple arms |
| `hat` | `x ∈ [48, 52]`, `y ∈ [18.5, 24.5]`, `bandWidth ∈ [28, 42]`, `earMode ∈ {'between','front','behind'}` | `x: 50, y: 21..21.8, bandWidth: 30..38` | Leaves `y = 1..21.5` tall-hat headroom; choose `earMode` so ears layer cleanly with caps/beanies |
| `neck` | `x ∈ [46, 54]`, `y ∈ [52, 63]`, `width ∈ [22, 48]` | `x: 50, y: 57.5, width: 32..40` | Bandanas, scarves & collars snap here |
| `torso` | `x ∈ [46, 54]`, `y ∈ [65, 79]`, `width ∈ [34, 66]`, `height ∈ [24, 38]` | `x: 50, y: 72.5, width: 44..60, height: 31..33` | Plump mochi pear envelope for outfits |
| `handR` | `x ∈ [64, 94]`, `y ∈ [56, 84]` | Glued directly to viewer's **RIGHT** paw tip (`~65..78, ~70..83`) | Held props mount here inside `forearmFront` space |
| `back` | `x ∈ [44, 56]`, `y ∈ [52, 66]` | `x: 50, y: 58` | Center-back anchor for capes, wings & backpacks |
| `mouth` | `x ∈ [46, 54]`, `y ∈ [42, 53]`, `kind ∈ {'mammal','cat','canine','panda_smile','axolotl_wave','beak_short','beak_long'}` | `x: 50, y: 47..48.5` | Reuse an existing `MouthStyleKind` (or add a new kind in `src/rig/FaceRig.tsx` + `src/rig/expressions.tsx`) |
| `faceCrop` | `{ cx, cy, scale >= 1 }` | `{ cx: 50, cy: 40..42, scale: 1.5..1.85 }` | Circular HUD portrait zoom (`closeup="face"`) |
| `pivots` | All finite inside `[0, 100]` | `hips: { x: 50, y: 90.5 }` + `torso`, `head`, `earBack`, `earFront`, `armBack`, `forearmBack`, `armFront`, `forearmFront`, `legBack`, `legFront`, `tail` | Rounded shoulder & elbow joints stay seamless during 360° emotes |

### 4.3 Required Phase-4 Articulated Parts Checklist

Author ALL of these parts on `parts: CharacterPartsDef` so 2.5D acting, 360° spins, emotes, and `#121212` silhouettes look studio-grade:

1. **`head` & `headBack` (`HEAD_BACK`):** Full plump domed crown + dedicated volumetric rear-of-head silhouette rendered cleanly when `|headYaw| > 0.85` during 360° spin emotes (`happy_zoomies_spin`).
2. **`markings`:** Stripes, spots, brow dots, or shell/scale accents layered over `head`. Mark subtle gloss highlights/rims with `skipInSilhouette: true` (or `kind: 'rim'`, auto-stripped in silhouette mode).
3. **`earBack` & `earFront`:** Viewer's LEFT and RIGHT ears/horns/fronds/bell-flaps, pivoting naturally with secondary spring physics.
4. **`snoutOrBeak` / `snoutOverlay`** *(optional; use `beakUpper` + `beakLower` for hinged beaks/snouts)*.
5. **`tail`:** Species-distinctive tail/tentacle/shell silhouette behind torso (`wagSin` driven).
6. **`torsoBase`:** Seamless plump pear body with soft belly radial glow and **zero clothing**.
7. **2-Segment Rounded-Shoulder Arms:**
   - Viewer's LEFT: `armBack` (upper arm shoulder cap) → `forearmBack` (forearm + resting paw).
   - Viewer's RIGHT: `armFront` (upper arm shoulder cap) → `forearmFront` (forearm + resting paw, owns `prop` at `sockets.handR`).
8. **All 6 Klei Discrete Paw Gesture Overrides:** Provide BOTH `pawGesturesBack` and `pawGesturesFront` for all 6 non-rest gestures: **`wave`**, **`fist`**, **`clap`**, **`cheek`**, **`point`**, **`guard`** (`rest` is the default `forearmBack`/`forearmFront`).
9. **Grounded Stepping Legs:** `legBack` (viewer's LEFT foot) and `legFront` (viewer's RIGHT foot) cleanly seated near `groundY = 91.5` so world-space foot pinning never floats.

### 4.4 Rig, Wardrobe & Icon Registration Files

After creating `src/rig/characters/<id>.ts`, wire all 7 companion files:

1. `src/rig/types.ts`: Add snake_case ID to `RIG_CHARACTER_IDS`, display name to `RigCharacterName`, entries to `CHARACTER_NAME_TO_RIG_ID` and `RIG_ID_TO_CHARACTER_NAME`, and species quirk to `IdleQuirkKind`.
2. `src/rig/mannequin.ts`: Add `DEFAULT_PERSONALITIES[<id>]` (`tempoScale`, `squashElasticity`, `secondaryStiffness`, `secondaryDamping`, `idleQuirk`, `defaultAdditiveTilt`).
3. `src/rig/characters/index.ts`: Import and register in `CHARACTERS` and `CHARACTERS_BY_ID`.
4. `src/rig/SkeletalRigRenderer.tsx`: Assign next unique integer in `SPECIES_CODE` and add species micro-act + subtle idle flavor branches inside the `'worklet'` frame callback (**strictly zero object/array/closure allocations!**).
5. `src/rig/wardrobeStore.ts`: Ensure `createDefaultWardrobeMap()` includes the new `RigCharacterId` (iterating `RIG_CHARACTER_IDS` avoids future drift).
6. `src/components/fighters/fighterRegistry.tsx`: Register `FIGHTER_CREATURES` entry (`personality`, `massClass`, pivots; fallback `Rig` can use `FallbackFighterRig` because `SkeletalRigRenderer` always wins at Priority 1).
7. `app/dev/rig-studio.tsx`: Add `buildDocReferenceLook(<id>)` showcase outfit case (or explicit bare plush case).
8. `src/components/Icon.tsx`: Confirm unique fighter `IconName` exists in `ICON_REGISTRY` (or register an unused SVG from `assets/icons/` in 2 lines) and run `npm run validate:icons`.

---

## 5. Mandatory Visual Verification in `/dev/rig-studio`

```
NEVER SHIP A RIG WITHOUT INSPECTING REAL RENDERED SCREENSHOTS ACROSS ALL 4 STUDIO TABS.
```

Start the dev server (`npx expo start --web --port 8099`) and inspect (or capture via Playwright and inspect with `read_file`):

| Studio Tab URL | What to Audit Visually | Pass Criteria |
|---|---|---|
| `/dev/rig-studio?tab=bare_roster` *(toggle alignment guides ON)* | Bare plush silhouette alongside existing roster | Crown aligns to orange dashed line, eyes to teal line, neck to crimson line; `OK` socket pill; warm `#231A16` ink & muted storybook palette; unmistakable species silhouette at a glance; zero default clothes. |
| `/dev/rig-studio?tab=fit_matrix` | All 6 cosmetic slots (`hat`, `eyewear`, `neck`, `outfit`, `cape`, `prop`) | Hat hugs crown without detaching or clipping eyes; eyewear bridges eyes cleanly with temples touching cheeks; bandana/collar sits flush on neck seam; vest/hoodie covers torso cleanly; cape peeks symmetrically behind; prop grips right paw tip (`handR`). |
| `/dev/rig-studio?tab=emotions` | All **23 gameplay emotions** + **10 swappable eye styles** | Zero floating/clipped eyes or mouth; readable expression contrast on dark masks (`darkEyeMask: true` if dark face patches); crisp blink lids (`lidFill`). |
| `/dev/rig-studio?tab=emotes_silhouette` | All **8 emotes** (scrub `0 → 0.25 → 0.5 → 0.75 → 1` + live play) AND **`#121212` Silhouette Audit** | Smooth 360° spin showing clean `HEAD_BACK`; zero detached shoulder/elbow seams; all 6 Klei paw gestures clean; `#121212` solid-black silhouette is immediately distinguishable from every other fighter! |

Also run rig unit tests and motion shots if you added custom rig motion:

```bash
npx jest __tests__/skeletalRig.test.tsx __tests__/artAndSilhouettes.test.tsx __tests__/fighters.test.tsx
npm run validate:icons
npm run test:perf
# Optional motion-loop capture for emote/wardrobe regressions (see motion-loop skill):
# npm run motion:capture -- rig-emote-boogie --label after
# npm run motion:capture -- rig-emote-zoomies --label after
```

---

## Red Flags & Common Mistakes

| Mistake | Fix |
|---|---|
| Using `gemini-3.1-flash-image-preview` or `imagen-*` | Always use `gemini-nano-banana-2.1` (default) or `gemini-3-pro-image`; for enemy/boss video loops use `gemini-omni-1.2-flash`. |
| Generating character concept art without passing reference images | Always pass BOTH `references/bare-roster-reference.png` and `references/bare-roster-guides-reference.png` via `-i` (or subagent attachment). |
| Baking clothes, hats, or props onto the base character rig | Base fighters MUST be bare plush. Put optional showcase accessories in `buildDocReferenceLook` or `src/rig/cosmetics/`. |
| Forgetting `HEAD_BACK` or 6 Klei `pawGestures*` | 360° spin emotes (`happy_zoomies_spin`) show a hollow/flat back-of-head and gestures freeze in resting pose—always author `headBack` and all 6 gestures (`wave`, `fist`, `clap`, `cheek`, `point`, `guard`). |
| Allocating `{}`/`[]` inside `SkeletalRigRenderer.tsx` worklet quirks | Violates `useGuardedFrameCallback` battery guardrail (`npm run test:perf`). Use scalar arithmetic only. |
| Leaving `FIGHTER_SPRITE_ATLASES` assertion spanning all `CHARACTERS` | New playable fighters are pure-code skeletal rigs, not `.webp` atlases; keep legacy atlas checks scoped to the original legacy atlas keys. |
