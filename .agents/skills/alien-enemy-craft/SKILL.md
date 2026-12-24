---
name: alien-enemy-craft
description: >-
  Permanent art direction, worldbuilding, Nano Banana 3 (`gemini-nano-banana-3`)
  multi-ref prompt formulas, 6-state damage-reaction asset pack rules, and
  lightweight code-motion playbook for TrioEvo' sci-fi papercraft alien enemies.
  Use whenever designing, generating, auditing, or adding any alien enemy, boss,
  close-up portrait, damage-tier reaction pose (`1-50` / `51-199` / `200+` / KO),
  alien cosmetic loot drop, or `AlienCodeMotionLayer` effect in TrioEvo.
---

# TrioEvo Alien Enemy Craft Playbook

> **The game is Summit Peak now (`src/lab`).** Foes are picked per floor in `src/lab/engine.ts` from `src/utils/enemies/` and `src/utils/alienRoster.ts`. Campaign levels, parry patterns and per-level loot below belong to the retired Adventure mode; the art rules still hold.

## Core Rule

```
EVERY TRIOEVO ENEMY IS A 100% PURE EXTRATERRESTRIAL, PLAYFUL DIE-CUT PAPERCRAFT
SCI-FI ALIEN STANDEE (ZERO EARTH ANIMALS!) GENERATED WITH `gemini-nano-banana-3`
AS A 6-STATE PACK (`idle`, `closeup`, `hit_light`, `hit_medium`, `hit_heavy`,
`defeated`), TELEGRAPHING ITS BRAIN TIER, ARMORY WEAPON, MECHANIC/COUNTER,
TRIOEVO CARDS, AND WORN COSMETIC LOOT WITH ZERO BAKED DIORAMA BACKDROP AND
LIGHTWEIGHT GPU CODE-MOTION OVERLAYS.
```

---

## 0. ZERO EARTH ANIMALS — Non-Negotiable Pure-Alien Anatomy Hard Rule

Playable heroes in TrioEvo are cute Mashimaro animals; **100% of enemies MUST read instantaneously as pure extraterrestrial sci-fi aliens** — NEVER as Earth animals wearing hats or glass domes!

### Strictly Forbidden (Instant Audit FAIL)
- **NO terrestrial mammal faces or features:** zero animal snouts, pig/boar noses or tusks, bear/polar-bear/wolf/direwolf/fox/cat/lynx/sabertooth/dog/hyena/badger/wolverine muzzles, mouse/rat/squirrel/chipmunk/beaver cheeks, buck-teeth, or whiskers, bunny/hare long ears, mole noses, tapir/elephant/mammoth trunks, fur pelts, Earth-animal ears, paws, claws, hooves, or mammal tails.
- **NO birds or avian traits:** zero beaks, duck/goose bills, feathers, feathered wings, bird talons, or webbed bird feet (no owls, crows, ravens, magpies, hawks, falcons, eagles, vultures, geese).
- **NO insects or arachnids:** zero insect/bee/moth/butterfly/ant wings, yellow-black bee stripes, segmented ant thoraxes/abdomens, mandibles, arachnid spider legs, or scorpion stingers/claws.
- **NO Earth reptiles, amphibians, or marine animals:** zero frog/toad faces, gecko/chameleon/lizard heads or curled tails, snake/cobra/viper hoods/scales/coils/forked tongues, shark fins or gills, crab shells or crustacean claws, Earth octopus mantles/8-tentacle bodies, Earth squid mantles/fins, or fantasy dragon snouts/leathery bat-wings *(the sole canonical horned cosmic multi-head exception is Finale Overlord `Nebula Tri-Hydra`, anchored directly to `ref-04`)*.

### Mandatory Pure-Alien Anatomy Vocabulary (Anchored ONLY to `ref-01..06`)
Every enemy body MUST be built strictly from these pure sci-fi silhouettes:
1. **Jelly / Mochi Cyclops & Multi-Eyed Blobs (`ref-01`):** smooth rounded pastel gelatinous bodies, 1–3 huge glossy eyes, short stubby bobble-antennae, rosy cheek stripes, soft stubby nub-limbs.
2. **Glass-Domed Exposed Brains on Retro Riveted Bots (`ref-02`):** bubbly clear glass bell-jars housing expressive blushing pink cartoon brains atop riveted pastel tin-robot torsos, armored cryo/hover-mechs, or wheeled/hovering saucer chassis with dials & mechanical clamp-hands.
3. **Bulbous Floating Craniums & Psychic Coral/Crystal Beings (`ref-03`):** comically massive coral-crested, faceted crystal, or nebula-veined megacraniums, 3–7 hypnotic eyes, levitating bio-lotus/gyro/prism hover-thrones, smooth alien hands or detached floating telekinetic orb-hands.
4. **Saucer-Riding Multi-Eyed Worms/Slugs & Hover-Pod Pilots (`ref-05`):** cheerful 3-eyed segmented pastel alien worms/blobs emerging from riveted retro UFO flying saucers with glowing portholes & landing struts.
5. **Spiky Dish-Antenna Hustlers & Radio Critters (`ref-06`):** bulbous round/spiky alien critters with twin metallic satellite-dish stalks, 3–4 mischievous eyes, smooth wide alien grins, and scavenged 80s Earth electronics.
6. **Crystalline Prism Entities, Hover-Pod Mech Aliens & Cosmic Nebulae (`ref-04` + Tier 5):** geometric faceted crystal beings, floating obelisk/astrolabe/orrery constructs, starry nebula-orb entities, suction-pad energy tendrils on bulbous floating craniums, and `ref-04`'s cosmic galaxy-portal Tri-Hydra.

### Prompt Hygiene & Earth-Salvage Cosmetic Rule
- **ZERO Legacy Animal Words & ZERO Pink-Elephant Negative Priming in Prompts:** Never write legacy Earth-animal names (`Raging Bear`, `Wild Goose`, `Night Owl`, `Busy Beaver`, `Panda's Grove`, etc.) or Earth-animal body-part nouns (`paw`, `snout`, `beak`, `wing`, `feather`, `talon`, `hoof`, `tusk`, `trunk`, `tail`, `whiskers`, `fur`, `scales`, `webbed`, `kangaroo`) inside ANY `prompts.*` string — **not even inside negative parens like `(ZERO bear ears, ZERO shark fin)` or parenthetical mechanic notes!** Naming forbidden animals inside a prompt pink-elephant-primes image models to render them. Describe 100% positive pure-alien anatomy only.
- **Worn Earth-Salvage Novelty Cosmetics:** Required wearable loot drops whose names reference Earth objects (`frog_bucket_hat`, `rubber_duck_perch`, `rubber_chicken`, `fairy_wings`, `crystal_dragon_horns`, `tentacle_scarf`) MUST be drawn strictly as clearly artificial cloth/plastic/plush/crystal costume accessories **worn on top of a 100% pure alien body** — never mutating the alien's own face or anatomy.

- **Full worldbuilding, intro script, 3 Finale Bosses & 59-level loot design:** [`docs/alien-invasion-bible.md`](../../../docs/alien-invasion-bible.md)
- **Canonical 78-enemy manifest & 468 bespoke prompts:** [`docs/alien-roster-manifest.json`](../../../docs/alien-roster-manifest.json)
- **Companion playbooks:** [nb3-ui-craft](../nb3-ui-craft/SKILL.md) (NB3 papercraft UI & alpha packing) · [motion-loop](../motion-loop/SKILL.md) (GPU-only motion & frame budgets) · [character-art-rig](../character-art-rig/SKILL.md) (playable fighters remain on 16-bone Mashimaro skeletal rigs — NEVER replace playable fighters with static standees).

---

## 1. Canonical Style Reference Anchors (`./references/`)

Always attach **2–3 tier-matched references** from `.agents/skills/alien-enemy-craft/references/` when generating a new alien's `idle` image (and then attach the generated `idle` image + 1 reference when generating its other 5 poses):

| File | Subject | Brain Tier & Style Anchor Role |
|---|---|---|
| [`references/ref-01-scout-spoon.jpg`](./references/ref-01-scout-spoon.jpg) | Cute chubby mint cyclops with tiny nub-antennae, red bandana & wooden kitchen spoon | **Tier 1 (*Bloop-Cadets*)** — soft rounded pea-brain silhouette, rosy blush marks, warm dark-espresso outlines, wooden household relic charm. |
| [`references/ref-02-brain-bot-bowtie.jpg`](./references/ref-02-brain-bot-bowtie.jpg) | Grumpy blushing pink cartoon brain floating in a bubbly glass dome on a riveted teal robot torso w/ bowtie | **Tier 2 (*Dome-Bots*)** — exposed cute glass-jar brains, riveted retro tin bodies, chest pressure gauges, quirky dapper fashion. |
| [`references/ref-03-psychic-lotus-throne.jpg`](./references/ref-03-psychic-lotus-throne.jpg) | Smug 5-eyed coral-crested psychic alien reclining on a bio-rocket lotus throne juggling glowing shapes | **Tier 4 (*Cerebral Aristocrats*)** — massive psychic craniums, multi-eyed smug expressions, levitating thrones, floating glowing TrioEvo shapes. |
| [`references/ref-04-cosmic-hydra-portal.jpg`](./references/ref-04-cosmic-hydra-portal.jpg) | Epic 3-headed horned purple cosmic alien hydra erupting from a starry spiral galaxy portal w/ tri-color lightning halos | **Tier 5 (*Singularity Overlords*)** — jaw-dropping cosmic multi-head/portal/orrery detail while keeping crisp warm-inked die-cut papercraft charm. |
| [`references/ref-05-saucer-worm-plunger.jpg`](./references/ref-05-saucer-worm-plunger.jpg) | Goofy cheerful 3-eyed peach alien worm in a riveted UFO wearing a star wizard hat & waving a toilet plunger | **Tier 1–2 (*Saucer-Worms*)** — goofy saucer pilots, absurd scavenged Earth relics treated as grand magic wands, playful open-mouth glee. |
| [`references/ref-06-boombox-jammer.jpg`](./references/ref-06-boombox-jammer.jpg) | Joyful spiky lavender 3-eyed dish-antenna alien rocking a retro teal/orange boombox & chrome mic w/ comic lightning/notes | **Tier 3 (*Boom-Wave Hustlers*)** — satellite dish antennae, scavenged 80s Earth electronics, floating comic sparks & musical bursts. |

---

## 2. World Lore & Brain-Scale Visual Progression

### Why Aliens & Why TrioEvo?
- **The Cerebrum Armada ("The Big-Brain Joyride")** from **Planet Noggin-9** crashed onto Earth purely for chaotic fun — beaming our animal friends into floating Claw-Machine Abduction Pods and scattering Golden Pod Keys along the road.
- They hoard ordinary human junk (**wooden spoons, toilet plungers, boomboxes, colanders, toasters, traffic cones, lava lamps, alarm clocks, rubber chickens**) believing it is peak galactic super-tech and royal fashion.
- Physical hits bounce off their saucer shields — **only TrioEvo card-matching short-circuits their Neuro-Geometric Brains!** Every valid 3-card match fires a Harmonic Logic Pulse that hilariously overclocks their cranium.

### Mandatory Brain-Scale Progression (Cute & Funny — NEVER Creepy or Gory)

| Brain Tier | Worlds | Caste | Mandatory Visual Brain Cues |
|---|---|---|---|
| **Tier 1** | World 1 (*Sunny Meadow*) | *Bloop-Cadets* | Tiny smooth heads or squishy jellybean domes implying tiny pea-brains; short stubby nub-antennae; simple 1–2 huge curious eyes; no exposed glass domes yet. |
| **Tier 2** | World 2 (*Whispering Woods*) | *Dome-Bots & Saucer-Worms* | Visibly growing noggins: first bubbly glass bell-jars holding cute blushing pink cartoon brains atop riveted robot bodies, OR goofy 3-eyed saucer-cockpit worms with springy antennae. |
| **Tier 3** | World 3 (*Ember Canyon*) | *Boom-Wave Hustlers* | Swollen pulsing craniums with twin satellite dishes, glowing cranial fins, translucent neon visor-domes, 3–4 mischievous eyes, and loud scavenged Earth audio/arcade gear. |
| **Tier 4** | World 4 (*Frozen Peaks*) | *Cerebral Aristocrats* | Comically massive coral-crested, faceted-crystal, or cryo-cooled megacraniums, 4–7 hypnotic eyes, levitating rocket/lotus hover-thrones, glowing third eyes, and orbiting TrioEvo cards/shapes. |
| **Tier 5** | World 5 & Finale (*Starfall Summit*) | *Singularity Overlords* | Mind-blowingly intricate cosmic brain-lords — galaxy portals, multi-brain celestial glass orreries, six-armed crystal hourglass astrolabe titans, crackling tri-color lightning halos. Still warm, hand-inked, expressive, and non-gory! |

---

## 3. Gameplay-Honest Visual Design (4 Mandatory Pillars)

Before writing a prompt for ANY enemy, check `src/adventure/data/levels.ts`, `src/utils/enemies/`, `src/adventure/data/parry.ts`, `src/adventure/data/weaponGuide.ts`, and `src/rig/cosmetics/`. Every enemy MUST visually showcase all four pillars:

1. **Armory Weapon Showcase:** Visually hold, wear, or mount a stylized prop/emblem of its level's primary rewarded Armory weapon (e.g., glowing **Blast Powder** satchel, **Prismatic Ray** crystal emitter, **Snowball** orb, **War Drum**, **Catalyst Prism**, **Bounty Poster**, **Glass Sword**, **Echo Stone**, **Wild Card**).
2. **Mechanic & Counter-Parry Telegraph:** Visibly telegraph BOTH its `src/utils/enemies/` kit (e.g., face-down card flippers, ticking bomb fuses, triple-layered armor plates, coin-gleaming magnets, clock-draining hourglasses, tentacle weapon-locks) AND its `parry.ts` counter trait using **TrioEvo' exact universal CVD-safe card palette & shapes**:
   - **Colors:** Tangerine **Orange** (`#DF5A00`, internal `red`), Electric **Blue** (`#007ED9`, internal `green`), Berry **Pink** (`#940E65`, internal `purple`)
   - **Shapes:** **Circle** (`oval`), **Triangle** (`diamond`), **Bolt** (`squiggle`)
   - **Counts & Shading:** **1 · 2 · 3** pips and **Solid · Striped · Open** fills
3. **TrioEvo Game Elements:** Weave miniature floating playing cards, glowing geometric shape runes, prism crystals, multiplier badges (`×2`, `×3`), or card-frame trims directly into the alien's silhouette.
4. **Visible Worn Style Store Cosmetics (100% Loot Honesty):** Every campaign Adventure battle grants **1–3 wearable cosmetics** on **non-colliding slots** (`hat`, `eyewear`, `neck`, `outfit`, `cape`, `prop`). The alien MUST visibly wear/hold EVERY cosmetic it drops across `idle`, `closeup`, `hit_*`, and `defeated`! *(Practice level `1-4D` Training Dummy is explicitly excluded with `0` cosmetic rewards.)*

---

## 4. Papercraft Die-Cut Standee Craft & Backdrop Rules

### Visual Style Specification (Non-Negotiable)
- **Medium:** Hand-crafted 2D storybook papercraft die-cut standee illustration (matching `ref-01`..`ref-06` verbatim).
- **Linework:** Warm dark-espresso hand-inked contours (`#3B261D` / `#342119`, NEVER harsh `#000000`), gentle tapered line weights.
- **Color & Shading:** Soft matte pastel gouache/watercolor cel-shading, subtle warm paper grain, cute rosy blush stripes or ovals on cheeks/brains, crisp white glossy specular pills on glass domes, eyeballs, and chrome salvage.
- **Die-Cut White Paper Border:** Every single pose (except full-bleed `closeup` portraits if framed, though keeping a clean white sticker rim on `closeup` works great on map badges too!) is surrounded by a **thick, continuous, crisp opaque off-white cardstock die-cut border (`#FDFBF7`)** hugging the entire character silhouette cleanly with rounded outer corners and NO disconnected floating fragments outside the white contour!

### Backdrop & Pedestal Isolation Rules (CRITICAL for Clean Alpha Cutouts)
- **NO Meadow Diorama Background:** NEVER include rolling paper hills, trees, daisies, wooden signposts, or warm cream sky in generated game assets!
- **NO Baked Corrugated Cardboard Disc:** NEVER draw the circular corrugated cardboard pedestal disc under the feet! TrioEvo renders `<CorrugatedPedestal>` on maps and `<PaperStandee>` in battle stages dynamically — baking a cardboard disc creates double-pedestal artifacts and broken bounce squash-and-stretch.
- **Flat Chroma Isolation Backdrop:** Render the white-bordered die-cut standee centered on a **100% flat, shadowless, unlit solid chroma backdrop** (`#00FF00` chroma green or `#FF00FF` chroma magenta as configured by `scripts/art/generate-alien-enemies.mjs`). Because the character is completely wrapped inside the opaque `#FDFBF7` white die-cut paper border, exterior flood-fill chroma removal stops dead at the white rim — preserving interior mint-green AND pink/purple alien hues with **ZERO interior holes and ZERO edge halo!**
- **Consistent Foot Baseline:** All 5 battle poses (`idle`, `hit_light`, `hit_medium`, `hit_heavy`, `defeated`) MUST anchor their bottom-most standee edge to a consistent horizontal baseline (~`88%` canvas height) with generous breathing margin (`>= 8%` padding on top/left/right) so mid-fight pose swaps NEVER jump vertically or clip!

---

## 5. Nano Banana 3 (`gemini-nano-banana-3`) Multi-Ref Pipeline

### Model Lock
- **ALWAYS use `gemini-nano-banana-3`** (via `gemini-api image -m gemini-nano-banana-3` or `POST /v1beta/interactions` with `model: "gemini-nano-banana-3"`).
- **NEVER use deprecated models** (`gemini-2.5-flash-image`, `gemini-3.1-flash-image-preview`, `imagen-*`).

### Two-Stage Character-Locked Generation Flow

#### Stage 1: Generate `idle` (Anchored to Tier Style Refs)
Pass 2–3 style anchors from `.agents/skills/alien-enemy-craft/references/` via `-i`:

```bash
gemini-api image -m gemini-nano-banana-3 \
  -i .agents/skills/alien-enemy-craft/references/ref-01-scout-spoon.jpg \
  -i .agents/skills/alien-enemy-craft/references/ref-05-saucer-worm-plunger.jpg \
  -p "<MANIFEST.prompts.idle>" \
  -o raw/<slug>/idle.png
```

**`idle` Prompt Formula:**
> `Die-cut papercraft tabletop game standee illustration in the exact warm hand-inked dark-espresso outline, soft pastel gouache cel-shaded, thick crisp opaque white cardstock die-cut border style of the reference images. 100% PURE EXTRATERRESTRIAL SCI-FI ALIEN ANATOMY ONLY (ZERO Earth animals: NO snouts, beaks, feathers, fur, scales, animal ears, paws, claws, hooves, tails, trunks, tusks, insect/bat/bird wings, crab/spider legs, or octopus/squid/reptile bodies). NO meadow background, NO grass, NO sky, NO corrugated cardboard circular base disc — isolate the white-bordered paper cutout cleanly centered on a 100% flat, uniform, shadowless solid chroma-green (#00FF00) background with generous empty margin on all sides and clean flat standee bottom baseline. Facing slightly 3/4 left in a lively battle-ready idle pose. SUBJECT: [Alien Name, brain-tier pure-alien silhouette from ref-01..06, exact body/brain colors, expressions]. WORN COSMETICS: [every dropped cosmetic clearly visible]. WEAPON & MECHANIC PROPS: [Armory weapon showcase + visual mechanic/parry counter cues + TrioEvo Orange/Blue/Pink Circle/Triangle/Bolt card elements]. ZERO text, ZERO watermarks, keep all elements fused inside one continuous crisp white die-cut paper border.`

#### Stage 2: Generate the Other 5 States (Locked to `raw/<slug>/idle.png` ONLY!)
Pass **`raw/<slug>/idle.png` ONLY** (do NOT re-attach the original meadow diorama reference JPGs in Stage 2 — verified empirically in pilot QA to eliminate 100% of meadow/cardboard leakage while locking character colors, weapon props, and worn cosmetics identically across all 5 derived poses!):

```bash
gemini-api image -m gemini-nano-banana-3 \
  -i raw/<slug>/idle.png \
  -p "<MANIFEST.prompts.<state>>" \
  -o raw/<slug>/<state>.png
```

---

## 6. The 6-State Asset Pack & Damage-Tier Escalation Rules

Every alien outputs **6 tightly trimmed, baseline-aligned transparent WebPs** in `assets/enemies/aliens/<slug>/`:

| File | Damage Trigger / Surface | Max Size | Target KB | Mandatory Visual Acting |
|---|---|---|---|---|
| `idle.webp` | Default battle stance & gallery | `512×512` | `25–45 KB` | Confident/playful 3/4-left battle stance; all cosmetics, weapon prop, brain tier & TrioEvo cues clearly legible. |
| `closeup.webp` | Intro screens, `LevelPreview`, `BattleBriefingChrome`, map badges, Summit crest, VS banners | `320×320` | `15–30 KB` | Tight expressive bust/face + brain-dome + hat/eyewear close-up portrait (referencing `idle.png`) with crisp circular/sticker die-cut white border and mischievous personality! |
| `hit_light.webp` | **1–50 damage** (`damage <= 50`, `300 ms` hold) | `512×512` | `25–45 KB` | Funny rattled/annoyed hiccup: squinting or blinking one eye in disbelief, antennae twitching crooked, hat/cosmetic bumped slightly askew, tiny cartoon `"bonk"` puff lines — same character & baseline as `idle`. |
| `hit_medium.webp` | **51–199 damage** (`50 < damage < 200`, `420 ms` hold) | `512×512` | `25–45 KB` | Very funny exaggerated cartoon jolt: crossed or popping googly eyes, pink brain sloshing sideways inside its glass dome, mouth in startled `"O"`, saucer jolting tilted, scavenged relic hopping slightly off grip, comic blue/orange zap sparks! |
| `hit_heavy.webp` | **200+ damage** (`damage >= 200`, `540 ms` hold) | `512×512` | `25–45 KB` | Hilariously extreme cartoon wallop / **Galaxy-Brain Meltdown**: dramatic squash-and-stretch knockback lean, giant jaw-drop, brain rattling like gelatin with cartoon steam whistles & tiny floating impact stars/TrioEvo shapes bursting around head, hat/cosmetic hovering an inch above the dome! |
| `defeated.webp` | **Knockout (`0 HP`)** | `512×512` | `25–45 KB` | Playful cartoon KO: dizzy spiral eyes (`@_@`), tongue poking out or snoring tiny brain with floating `Zzz`s, slumped body or flipped-over tiny saucer, dropped human relic & gleaming cosmetic lying harmlessly inside the bottom of the white die-cut border! |

---

## 7. Lightweight Code-Animated Overlay Layer Rules (`AlienCodeMotionLayer`)

Instead of heavy 64-frame sprite atlases, TrioEvo brings static 6-state paper standees to life using **physics-driven standee squash/sway** PLUS **lightweight SVG + Reanimated GPU-composited code-motion layers** defined in `src/components/enemies/alienEnemyTypes.ts` and `AlienCodeMotionLayer.tsx`.

### Canonical `codeMotionLayers` Tokens
Use ONLY these exact tokens in `docs/alien-roster-manifest.json` and `alienEnemyTypes.ts`:

| Token | Layer Placement | Visual Effect | Best Alien Fit |
|---|---|---|---|
| `orbiting_cards` | Back + Front 2.5D elliptical orbit | 2–3 mini TrioEvo cards (Orange Circle, Blue Triangle, Pink Bolt) orbiting smoothly around the alien | Tier 4–5 psychics, card manipulators, All the Brains, Chrono-Architect Zero |
| `rotating_eye` | Front overlay | Slowly swiveling / scanning alien pupil or brass targeting reticle shimmer | Cyclops scouts, Night Owl/Hoot-Beam, One-Eyed Terror/Oracle Cyclo-Vox, stalkers |
| `brain_pulse` | Back + Front halo | Soft concentric pastel psychic brain-wave rings pulsing above glass jars / huge craniums | All Tier 2–5 dome brains, psychics, and Singularity Overlords |
| `ufo_hover_beam` | Back cone + bob | Translucent mint/cyan tractor-beam cone shimmer beneath hovering saucers & lotus thrones | Saucer-worms, floating drones, hover-thrones, Chrono-Architect Zero |
| `lightning_halo` | Back + Front arc | Crackling TrioEvo tri-color (Orange/Blue/Pink) comic lightning arcs around crowns & horns | Tier 4–5 bosses, Nebula Tri-Hydra, electric jammers, Storm drones |
| `orbiting_shapes` | Back + Front float | Glowing geometric Circle / Triangle / Bolt runes lazily circling the creature | Prism aliens, Rainbow/All-Unique specialists, Lotus psychics |
| `musical_notes` | Front pop | Drifting papercraft eighth-notes & comic sound zaps bobbing upward | Boombox Jammers, War Drum / Rally Horn elites, DJ Ram-Toaster |
| `spark_burst` | Front accent | Tiny flickering cartoon fuse sparks or plasma glints near bombs/weapons | Bomb-planters, Fire aliens, Plasma shooters, Finale Bosses |
| `dizzy_stars` | Front (KO / Stagger) | Orbiting golden cartoon stars spinning above the cranium when Staggered or `defeated` | Automatically active on `defeated` / Staggered, also tagged on dizzy/goofy aliens |
| `standee_pedestal` | Standee rig base | Subtle tabletop cardstock micro-rocking & contact shadow sync on `<PaperStandee>` | Grounded Tier 1–3 standees & Training Dummy |

### Performance & Battery Guardrails (Enforced by `npm run test:perf`)
- **Zero-Allocation Frame Loops:** Drive continuous orbits/pulses strictly through `src/hooks/useGuardedFrameCallback.ts` with a leading `'worklet';` directive and ZERO object/array/closure allocations per frame.
- **GPU-Only Transforms:** Animate strictly `transform` (`translateX`, `translateY`, `scaleX`, `scaleY`, `rotate`) and `opacity`.
- **Lifecycle & Accessibility Gating:** Gate every infinite loop (`withRepeat(..., -1)`) on `useAppActive() && !useReducedMotion()`, and cancel cleanly on unmount with `cancelAnimation(...)`.
- **Fast Consequence Resolution (`FX_BUDGET`):** Hit-tier pose flashes and recoil springs must settle cleanly inside TrioEvo' `FX_BUDGET` (`<= 450 ms` board settle, `<= 650 ms` non-cutIn cascade) so rapid chaining stays razor-snappy!

---

## 8. Mandatory Cutout & Visual QA Gate (Before Wiring Any Alien)

Every generated 6-state pack MUST pass visual inspection via `read_file` on a dark-checkerboard contact sheet:
1. **ZERO Earth-Animal Lookalikes:** The alien MUST pass the "squint test" as 100% extraterrestrial (`ref-01..06` anatomy) with ZERO animal snouts, beaks, animal ears, fur, feathers, insect/bird/bat wings, paws, tails, trunks, spider/crab legs, or Earth-creature bodies. Any slight Earth-animal resemblance is an immediate FAIL & redesign.
2. **Crisp Die-Cut Border:** Continuous, clean `#FDFBF7` white paper border around the silhouette; zero ragged gaps, zero disconnected dust specks.
3. **Zero Chroma Halo:** Zero green (`#00FF00`) or magenta (`#FF00FF`) color fringe bleeding onto the white cardstock rim or inside glass domes.
4. **Zero Baked Diorama / Pedestal:** No meadow grass, sky, or cardboard disc baked into the transparent PNG/WebP.
5. **6-State Identity Lock:** Same alien species, skin color, brain dome, weapon prop, and worn cosmetic(s) across `idle`, `closeup`, `hit_light`, `hit_medium`, `hit_heavy`, and `defeated`.
6. **Unmistakable Comedic Escalation:** `hit_light` (rattled) → `hit_medium` (cross-eyed jolt) → `hit_heavy` (full jaw-drop brain-melt!) → `defeated` (dizzy spiral KO) must read instantly at mobile battle sizes (`88–140px`).
7. **Consistent Baseline:** Overlaying `idle` and `hit_*` shows zero vertical foot jump.
