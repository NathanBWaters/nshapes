---
name: nb3-ui-craft
description: >-
  Nano Banana 3 (`gemini-nano-banana-3`, v1beta Interactions API) UI,
  environment, 9-slice plate, and batched sticker-icon craft playbook for
  NShapes. Use whenever building or overhauling papercraft UI screens,
  Adventure/Summit biome environments, battle stage backdrops, 9-slice cards,
  weapon/passive sticker icons, or replacing hand-coded SVG approximations with
  layered NB3 RGBA WebP assets.
---

# Nano Banana 3 Papercraft UI Craft Playbook

## Core Rule

```
NEVER PLAY THE "LLM SVG TELEPHONE GAME" ON STYLIZED PAPERCRAFT UI.
EXTRACT TEXT-FREE, CHARACTER-FREE NATIVE-ALPHA RGBA LAYERS WITH
`gemini-nano-banana-3`, PACK AS TIGHT WEBPS, SANDWICH LIVE UI + GPU-ONLY
MOTION BETWEEN LAYERS, AND VERIFY WITH TARGET REF | BEFORE | AFTER TRIPTICHS.
```

Hand-coding hundreds of `<Svg>` `<Path>`/`<LinearGradient>` approximations by eye from a mockup produces flat, synthetic geometry that misses real paper fibers, beveled cast shadows, and proportions. Extracting genuine layered RGBA assets from Nano Banana 3 (`v1beta/interactions`) lets NShapes hit studio-grade fidelity at low bundle weight (~`4–6 KB`/icon, ~`15–55 KB`/plate) and ultra-low API cost.

- **Exact API payloads & Python helpers:** [references/nb3-api-patterns.md](./references/nb3-api-patterns.md)
- **Reusable alpha-clean, trim, checkerboard QA & `cwebp` packer:** [scripts/nb3_pack.py](./scripts/nb3_pack.py)
- **Companion NShapes playbooks:** [motion-loop](../motion-loop/SKILL.md) (GPU-only motion & `--reduced` verification) · [character-art-rig](../character-art-rig/SKILL.md) (fighters & enemies stay on Mashimaro / Omni pipelines).

---

## 1. Hybrid Decision Matrix (NB3 WebP vs. Crisp SVG / Code)

| Surface | Pipeline | NShapes Registry / Primitive |
|---|---|---|
| World maps, battle stage backdrops, menu/hub dioramas | **NB3 WebP RGBA** | `assets/papercraft/map-*.webp`, `stage-*.webp`, `home-*.webp` → `nb3EnvAssets.ts`, `nb3Assets.ts` |
| 3D frames, shadowboxes, clipboards, theater curtains, pedestals, scalable cards/buttons | **NB3 WebP RGBA** (+ 9-slice or aspect-lock) | `NineSlicePlate.tsx`, `nb3BattleUiAssets.ts`, `nb3SummitAssets.ts`, `nb3HubAssets.ts` |
| Weapons, passives, room & UI die-cut stickers | **NB3 `4×3` 2K RGBA Sticker Grids** → dual-tier sliced WebP | `assets/papercraft/weapons/*.webp` (`160px` UI) + `weapons-hd/*.webp` (`480px` hero), `passives/*.webp` → `nb3IconAssets.ts` (`<WeaponArtIcon>` auto-selects `sm` vs `hd` by `size × DPR`, `<PassiveArtIcon>` with `ICON_REGISTRY` SVG fallback) |
| Set playing card shapes, shading & colorblind badges | **Crisp SVG / Code** | Exact geometric clarity & instant pattern recognition at any DPI |
| Dynamic winding map roads, secret dashed branches, Spire graphs, Skill Web edges | **Crisp SVG / Code** | Adapts cleanly to unlocked branches, procedural seeds, and scroll height |
| Playable fighters & enemies | **Do NOT replace with static NB3 plates** | `FighterAvatar` (16-bone Mashimaro rig) & `EnemyAvatar` (`8×8` Gemini Omni atlas) |
| Live meters, counters, typography | **Native React Native `<Text>` / `<View>`** | Accessibility, localization, tabular numbers, dynamic states |

---

## 2. Five Cost-Efficient `gemini-nano-banana-3` Extraction Patterns

Call `POST https://generativelanguage.googleapis.com/v1beta/interactions` with `Api-Revision: 2026-05-20` and `model: "gemini-nano-banana-3"` (see [references/nb3-api-patterns.md](./references/nb3-api-patterns.md)). Always pass canonical visual style anchors (reference mockups + shipped `assets/papercraft/` stickers) as multimodal inputs:

1. **Full-Canvas Registered Multi-Layer Decomposition** — Request 3 z-ordered layers at identical canvas coordinates ("do not re-center, enlarge, or crop any layer"), removing all characters & text from every layer (e.g., `diorama_bg` → live characters + GPU motion → `fg_grass` RGBA → `bezel_frame` RGBA with transparent open window).
2. **Red-Box Visual-Markup Object Segmentation** — Pass clean Image 1 + Image 2 with a crisp 4px `#FF0000` box around one element and `response_format.background = "transparent"` to extract blank cards, curved ribbons, tiles, pedestals, or crests cleanly.
3. **Hard-Mask Seamless Extensions & Seam Patching** — Pass `reference_type: "base_image"` + binary PNG `reference_type: "mask"` (`255` = regenerate, `0` = lock) to extend scrolling biomes seamlessly or patch small horizon notches without regenerating the whole scene.
4. **Batched `4×3` 2K RGBA Sticker-Sheet Grids (Icons/Weapons/Passives)** — Generate **12 distinct die-cut stickers per `2K` 4:3 transparent PNG** (`~512px`/cell, zero grid lines, zero text labels, generous cell padding) style-anchored to 2–4 shipped stickers (`map-icon-chest.webp`, `home-icon-swords.webp`, `map-icon-campfire.webp`). Slice per cell, inspect every single icon on a dark checkerboard, and regenerate *only* any dud cell (~10× cheaper and 100% consistent ink weight & lighting).
5. **Reuse Before Generating** — Before calling NB3 for secondary screens or modals, reuse existing 9-slice plates, headers, ribbons, and sticker registries (`nb3*Assets.ts`) for `0`-call full-game cohesion.

---

## 3. Post-Processing & Checkerboard QA (Mandatory Before Wiring)

Run [scripts/nb3_pack.py](./scripts/nb3_pack.py) on extracted PNGs before touching React Native code:

1. **Alpha Cleanup (`alpha < 16 -> 0`)**: Strips faint near-transparent fringe so WebP cards never show subtle rectangular boxes.
2. **Tight Alpha Trim & Asymmetric Margin Check**: Trim standalone icons/plates (`pad = 4`), then inspect `thr=8` vs `thr=220` bounding boxes. Trim asymmetric transparent drop-shadow margins on cards/buttons so sibling cards align pixel-flush.
3. **Dark-Checkerboard Contact-Sheet Gate**: Generate a contact sheet (`--sheet`) and inspect EVERY asset with `read_file` before wiring. Reject any stray text, clipped bevel, halo, or off-model icon immediately.
4. **Retina Resize + Dual-Tier WebP Pack**: Pack Armory weapons in **two matching tiers** from the same ~512px sliced PNGs via `nb3_pack.py slice --hd-out-dir` or `nb3_pack.py pack-tiers`: `160px` (`q=86`) in `assets/papercraft/weapons/` for chips/lists/cards (`<= 53pt @3x`) and `480px` (`q=82`) in `assets/papercraft/weapons-hd/` for hero unlock showcases (`> 160px` physical, e.g. `UnlockReveal`). `<WeaponArtIcon>` selects the right tier automatically from `size × devicePixelRatio` — never index `NB3_WEAPON_ICONS` directly outside `src/components/papercraft/`. Target `96–160px` for passive/UI stickers, `600–780px` wide for scrolling mobile maps, and `720–780px` wide for hero plates; compress with `cwebp -quiet -q 86 -alpha_q 95 -m 6 -sharp_yuv`. Enforced by `npm run validate:assets`.

---

## 4. NShapes Layout, RN Web & Accessibility Guardrails

- **9-Slice vs. Aspect-Locked Plates**:
  - Use `NineSlicePlate` (`src/components/papercraft/NineSlicePlate.tsx` — CSS `border-image` on Web, `capInsets` on iOS) for rectangular scalable cards, buttons, clipboards, and taped notes. Keep slice insets *inside* decorative corner sparkles, washi tape, and speech tails so corners never stretch.
  - **Never 9-slice curved/arched ribbons or composite shadowbox frames** — lock the container's `aspectRatio` to the exact natural pixel ratio (`w / h`) and render registered layers with `resizeMode="stretch"` (0 distortion when aspect-locked) or `resizeMode="contain"`.
- **RN Web `<Image>` Explicit Dimensions (CRITICAL)**: Always specify explicit numeric or `width: '100%', height: '100%'` styles on EVERY `<Image>`. Bare `StyleSheet.absoluteFillObject` without explicit `width`/`height` falls back to intrinsic pixel dimensions on React Native Web, causing giant zoomed overlays.
- **Pointer-Passthrough Overlays**: Never pass `pointerEvents="none"` directly on `<Image>` (fails RN TypeScript types); wrap in `<View pointerEvents="none">`.
- **Zero Horizontal Cover-Cropping on Scrolling Maps**: Render full-width (`width: '100%'`) at natural aspect anchored to the exact climb coordinate (`heroFrameBottom`), and extend above/below with horizontally mirrored layers + subtle CSS gradient edge feathers so side landmarks (signposts, wildflowers, ruins) are never cropped.
- **Wordmark Accessibility & E2E Parity**: Whenever a sculpted NB3 wordmark image replaces live `<Text>` (e.g., `TRIOEVO`, `STARFALL SUMMIT`), keep `accessibilityLabel` AND a visually hidden screen-reader `<Text style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }}>` so screen readers and Playwright `toContainText()` checks pass while `layout-text-visibility.spec.ts` skips `opacity: 0`.
- **GPU-Only Ambient Motion & Battery Budgets**: Any ambient motion on NB3 layers (cloud drift, foliage breeze, lantern sway, curtain parting, sticker peel-pop) must use `src/utils/motion.ts` tokens, animate ONLY GPU `transform`/`opacity`, gate infinite `withRepeat(..., -1)` on `useAppActive() && !useReducedMotion()`, clean up with `cancelAnimation`, and pass `e2e/battery-budget.spec.ts`.
- **Preserve `ICON_REGISTRY` & Single-Explainer Rules**: Keep `<Icon>` SVG fallbacks in `<WeaponArtIcon>` / `<PassiveArtIcon>` so `npm run validate:icons` stays green; never bypass `WeaponExplainer.tsx` or touch combat engine rules during UI-only passes (so `validate:balance-eras` stays untouched).

---

## 5. Visual Critique & Verification Loop

1. Capture live Playwright screenshots on an isolated port (`8151–8199`) across **`390×844` (mobile)**, **`320×568` (iPhone SE)**, **`1280×800` (desktop)**, and **`--reduced` motion**.
2. **Never Reuse a `CI=1` Expo Dev Server Across Edits**: `CI=1` disables Metro file watching and silently serves cached stale bundles. Start a fresh Expo server per capture round (or omit `CI=1`) and terminate it cleanly afterward.
3. Assert `0` broken images (`img.complete && img.naturalWidth > 0`), `0` zero-sized images, and `0` console/page errors in the capture script.
4. Composite **Target Ref | Before | After** triptychs, inspect with `read_file`, iterate on spacing/alignment/truncation until faithful, and finish with:
   ```bash
   npm run verify:guardrails
   npm run test:fast -- --maxWorkers=4
   PLAYWRIGHT_PORT=8166 npx playwright test e2e/battery-budget.spec.ts e2e/layout-text-visibility.spec.ts e2e/orientation-rotation.spec.ts --project=chromium --workers=2 --reporter=list
   npm run build:web
   ```
