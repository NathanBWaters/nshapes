# TrioEvo Art Direction & UI Style Guide: "Papercraft × Cel-Shaded Anime"

> **North Star:** Every screen, card, creature, icon, and menu in **TrioEvo** belongs to one cohesive handmade world — a **Papercraft × Cel-Shaded Anime Tabletop** where thick die-cut anime animal standees battle on corrugated-cardboard dioramas, layered cream cardstock sheets and manila folders organize every screen, pastel washi tape pins notes in place, and ultra-readable geometric puzzle cards sit crisply on warm paper stock.

---

## 1. Visual North Star & World Cohesion

Every element in TrioEvo follows five tactile craft pillars:

1. **Matte Cardstock, Kraft Cardboard & Sepia Ink:** Panels sit on textured warm cream cardstock (`#FBF6EA`) over cream-kraft backdrops (`#F3EAD8`), framed by corrugated kraft clipboards (`#D7BE96` / `#B59466`), evening walnut (`#46382C`), or deep navy theater construction paper (`#1E2C3A`). Primary ink is warm espresso-sepia (`#362920`), replacing sterile black/gray chrome.
2. **Stitched Seams, Manila Tabs & Washi Tape:** Interactive panels feature dashed saddle-stitch seams (`rgba(92, 68, 44, 0.38)` on light paper, `rgba(255, 250, 238, 0.55)` on colored/dark paper), physical manila folder tabs where the active cream sheet overlaps the divider seam, torn construction-paper callout strips, and translucent pastel washi tape strips.
3. **Die-Cut Paper Standees & 12 FPS Stepped Motion:** Every 2D fighter, enemy, weapon, cosmetic, and 3D Style Store preview wears a uniform warm off-white die-cut sticker outline (`#FBF8F1`) with soft tabletop cast shadow and folded standee base tabs on battle/map stages. Character idle/combat poses step on a crisp 12 FPS stop-motion anime cadence while UI interactions stay snappy 60 FPS.
4. **Corrugated Depth & Physical Press Ledges:** Map stages and Shadowboxes use fluted corrugated cardboard edges (`#7A5A36` / `#543C22`), while buttons compress down into physical bottom ledges (`StitchedButton`, `Btn`) with optional corner staples and chamfered corners.
5. **Restrained Background, Luminous Gameplay:** Non-interactive scenery (layered cut-paper hills, theater drapes, tabletop textures) stays muted relative to active puzzle cards, Parry telegraphs, and standees so the player's eye locks immediately onto playable trios.

---

## 2. Core Color Palette (`src/utils/colors.ts`)

### `PAPER` Craft Tokens

| Group | Tokens & Hex | Role & Usage |
|---|---|---|
| **Warm Cream Cardstock** | `cream` `#FBF6EA` · `creamDeep` `#F3EAD8` · `creamMuted` `#EAE0CA` | Primary sheets, screen backdrops, inset paper cards, folded notes |
| **Kraft & Corrugated** | `kraft` `#D7BE96` · `kraftLight` `#E5D2B2` · `kraftDark` `#B59466` · `kraftRim` `#8C6C44` · `corrugated` `#7A5A36` · `corrugatedDark` `#543C22` | Clipboard frames, inactive manila tabs, shadowbox bevels, corrugated pedestal side walls |
| **Warm Sepia Ink** | `ink` `#362920` · `inkMuted` `#665648` · `inkSoft` `#8C7A68` | Headings, body copy, stitched borders, secondary metadata |
| **Sunny Paper Gold** | `gold` `#F2C744` · `goldLight` `#F9DF7B` · `goldDark` `#C89B22` · `goldEdge` `#A97D16` | Primary CTAs (`CONTINUE`, `FIGHT!`, `DONE`), scalloped trophy headers, ribbons, star goals |
| **Forest Teal Paper** | `teal` `#246960` · `tealLight` `#2F7F74` · `tealDark` `#194D46` | Starfall Summit card, Settings scalloped header, active toggles (`6.43:1` with `#FFFFFF`) |
| **Walnut & Navy Stages** | `walnut` `#46382C` · `walnutSurface` `#564537` · `walnutBorder` `#7A6653` · `navy` `#1E2C3A` · `navySurface` `#26384A` · `navyBorder` `#485E74` | Camp/Bounties evening craft desk; Reward Reveal theater curtains & Spotlight Coach |
| **Construction Accents** | `crimson` `#C93B36` · `crimsonDark` `#992925` · `terracotta` `#D96B2B` | HP tags, danger buttons (`5.05:1`), `ROGUELIKE` stitched pills |
| **Pastel Paper Strips** | `skyBanner` `#CFE6F7` · `goldBanner` `#F7C96B` · `lavenderBanner` `#E6DCF5` · `sageHeader` `#D7E8CF` · `roseBanner` `#F6D2D0` | Torn tip banners, folder headers, synergy trays, alert strips |
| **Sticker & Thread** | `stickerWhite` `#FBF8F1` · `stitchLight` `rgba(255,250,238,0.55)` · `stitchDark` `rgba(92,68,44,0.38)` | Die-cut borders, inner dashed thread seams |

### Harmonized `COLORS` Tokens (WCAG-AA Backwards-Compatible)

| Token | Hex | Contrast / Notes |
|---|---|---|
| `COLORS.canvasWhite` | `#FFFFFF` | Preserved intact for active puzzle card stock & crisp light text |
| `COLORS.ivoryCard` | `#FBF6EA` | Warm cream cardstock panels & modals |
| `COLORS.paperBeige` | `#F3EAD8` | Warm tabletop canvas & web shell background |
| `COLORS.slateCharcoal` | `#362920` | Warm sepia primary ink (`13.03:1` on cream, `8.72:1` on gold) |
| `COLORS.actionYellow` | `#F2C744` | Sunny paper gold primary CTA & accents |
| `COLORS.tealSurface` | `#246960` | `6.43:1` with `#FFFFFF` |
| `COLORS.redSurface` | `#C93B36` | `5.05:1` with `#FFFFFF` |
| `COLORS.orangeSurface` | `#C24E1A` | `4.77:1` with `#FFFFFF` |
| `COLORS.walnutFrame` / `walnutSurface` / `walnutBorder` | `#46382C` / `#564537` / `#7A6653` | Lantern-lit evening craft table |

---

## 3. Card Visual Identity (`src/utils/cardVisuals.ts`)

Puzzle cards remain calibrated for universal color-vision deficiency (CVD) legibility and grayscale luminance separation (untouched by decorative background warming):
- **Shapes (`24×30` SVG viewBox, `1.9` stroke, `-45°` hatch):** Circle (`oval`), Triangle (`diamond`), Bolt (`squiggle`).
- **Universal CVD-Safe Shape Colors:** Orange `#DF5A00` / `#FFAC24` (`O`), Blue `#007ED9` / `#7CE4FF` (`B`), Purple `#940E65` / `#E6459E` (`P`).
- **Card Stocks (5-Attribute Mode):** White `#FFFFFF`, Blueprint Mist `#E2ECF7` (border `#6489B8`), Charcoal `#383838`.

---

## 4. Typography (`src/utils/fonts.ts`)

All typography flows through semantic tokens in `src/utils/fonts.ts` (never raw `'monospace'`):

| Token | Web Stack | iOS | Android | Role |
|---|---|---|---|---|
| `DISPLAY_FONT` | `'Fredoka', 'Nunito', 'Plus Jakarta Sans', system-ui, sans-serif` | `AvenirNext-Heavy` | `sans-serif-black` | Extruded titles (`TRIOEVO`, `SETTINGS`), ribbons, CTA labels, headings |
| `BODY_FONT` | `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` | `System` | `sans-serif` | Body copy, tooltips, weapon explainers, plain-English descriptions |
| `MONO_FONT` | `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` | `Menlo` | `monospace` | Timers, damage math, tabular counters, Player & Friend Codes |

Always pair `MONO_FONT` with `fontVariant: ['tabular-nums']` for live counters and maintain the `11px` caption legibility floor.

---

## 5. Reusable Papercraft Kit (`src/components/papercraft/`)

Import shared tactile building blocks from `@/components/papercraft`:

- **Surfaces & Frames:** `PaperSurface` (matte cardstock + optional texture, dashed stitch, folded corner, corrugated lip), `CorrugatedFrame` (kraft clipboard with tilted peeking paper layers), `CardboardShadowbox` (recessed 3D diorama box with beveled kraft inner walls), `CorrugatedPedestal` (round & beveled rectangular corrugated platforms), `TheaterCurtain` (deep navy pleated gold-trimmed stage + hanging paper stars + spotlight + 2-tier scalloped pedestal).
- **Navigation, Headers & Controls:** `ManilaTabs` (stitched folder tabs seamlessly joining the active sheet), `ScallopedHeader` (teal/gold stitched scalloped modal header with round close button), `StitchedButton` (stitched press-ledge button with optional corner staples & chamfered corners), `PaperSlider` (stitched kraft track + concentric layered paper thumb + `-`/`+` round buttons).
- **Editorial & Die-Cut Callouts:** `PaperTitle` (chunky extruded paper-cut display heading with warm white sticker outline & drop shadow), `TornBanner` (SVG deckled construction-paper callout strip with optional washi tape), `PaperRibbon` (swallowtail notched paper banner), `WashiTape` (translucent pastel/plaid/kraft masking tape with jagged SVG ends).
- **Die-Cut Artwork Primitives:** `PaperSticker` (8-direction alpha-contour `#FBF8F1` die-cut border + soft shadow) & `PaperStandee` (sticker + folded tabletop base tab).
- **Seamless Paper Textures (`src/utils/paperTextures.ts`):** `PaperTextureLayer` (`cream | kraft | walnut | navy | felt`) and `CorrugatedStrip` backed by seamless tiled PNG textures in `assets/textures/`.

---

## 6. Iconography, Accessibility & Performance Guardrails

- **Single Icon Registry:** Every UI icon MUST use `<Icon name="..." />` from `src/components/Icon.tsx` (`npm run validate:icons`). **Zero raw OS emojis** in live UI.
- **Tap Targets & Contrast:** Minimum `44×44px` interactive hit area (`hitSlop` on compact controls); `>= 4.5:1` WCAG-AA text contrast on all buttons and surfaces.
- **Battery & Motion Safety:** Zero unguarded frame callbacks (`useGuardedFrameCallback` only with `'worklet';` and zero allocations), infinite Reanimated loops strictly gated on `useAppActive()` & `useReducedMotion()` animating GPU-composited `transform`/`opacity` only, and no `transition: all` in web CSS.
- **Motion & Audio Alignment:** Durations/springs live in `src/utils/motion.ts`; all SFX/music route through `src/audio/chip.ts`.
- **Plain-Language Clarity:** Follow **[docs/clarity-lessons.md](./docs/clarity-lessons.md)** and **`.agents/skills/weapon-craft/SKILL.md`**.

---

## 7. "Show, Don't Tell" — The 3rd-Language / Super Smash Bros. Standard

TrioEvo is designed so someone playing in their **3rd language** — or a 70-year-old parent who ignores paragraphs — grasps every card, weapon, trap, and screen at a glance, just like *Super Smash Bros.*:

1. **Demonstrate on the Real Board:** Tutorials, weapon reveals (`UnlockReveal` / `WeaponDemoClip`), and trap briefs (`BriefVisualCard` / `MechanicIntro`) run live `3×3` loops on the real `GameBoard` + `Card` components (`LiveDemoBoard`), zooming onto real Mark/Piñata/Bomb/Snare badges so players immediately recognize them in battle. Never duplicate card SVGs or rely on 2-paragraph explanations.
2. **One Crisp Sentence Above the Fold:** Collapsed weapon cards and reward reveals show **Icon + Name + 1 plain-English sentence (`<= 125` chars, zero digits/math-soup) + live visual demo**. Exact numbers and build tags stay neatly tucked inside `Stats ▾` / `Details ▾`.
3. **Calm, Steady Danger Signals (Zero Scan-Distracting Pulses):** Deadly board traps (`Time Bomb`, `Countdown`, `Snare`, `Thorn`, `Hot Potato`) broadcast danger via a **steady** crimson glow and clear spatial target markers (e.g. a steady green `DEFUSE ✓` frame on a Snare's safe neighbor) — never strobe or pulse in a way that breaks Set scanning.
4. **Visual Attribution & Physical Guidance:** Defeat screens show visual icon + count breakdowns of what cost hearts (plus a mini top-right `[💡]` Hint diagram when hints went unused), and onboarding physically spotlights real UI targets (Map → Camp → Workshop → Upgrade) instead of writing multi-sentence instructions.
5. **Canonical Card Color Labels:** Always label the three card colors **Orange (`O`)**, **Blue (`B`)**, and **Purple (`P`)** — never `"Pink"`.
