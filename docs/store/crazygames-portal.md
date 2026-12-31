# CrazyGames Developer Portal Listing — TrioEvo

Ready-to-copy-paste metadata, controls, platform declarations, and creative asset manifest for submitting **TrioEvo** on [developer.crazygames.com/games](https://developer.crazygames.com/games).

> **Policy Check Verified:** Zero `"No Ads"` claims, zero playable-web links (`trioevo.com`), zero in-game App Store / Google Play links, and player-facing card copy uses **Orange, Blue, and Purple** (never "Pink") and **traits** (never "dimensions").

---

## 1. Core Game Information

| Developer Portal Field | Exact Value to Enter |
|---|---|
| **Game Title** | `TrioEvo` |
| **Primary Category** | **Puzzle** |
| **Secondary Tags / Genres** | `Card`, `Roguelike`, `Logic`, `Strategy`, `Co-op`, `Multiplayer`, `Single Player` |
| **Languages** | **English** *(mandatory default)* |
| **Content / Age Rating** | **PEGI 12** *(Teen & adult strategy/roguelike audience; NOT targeted at young children. Whimsical papercraft animals, comic alien bosses, abstract damage numbers; zero blood, gore, profanity, gambling, or free-text chat.)* |

---

## 2. SEO Description *(Copy-Paste Ready)*

```text
Spot three cards. Trigger wild chain reactions. Climb Summit Peak.

TrioEvo is a fast-paced pattern-matching roguelike built around crisp logic and explosive combos. Find three cards where every active trait—Color, Shape, Count, and Shading—is all the same or all different. Every match fires your entire loadout at once: blasts, chain lightning, prism links, echoes, and weapon synergies that ripple across the board.

Spend coins between floors in the Shop, evolve your favorite weapons into game-breaking forms, and face quirky cosmic alien bosses on your way to the summit.

CLIMB SUMMIT PEAK
• 6 escalating floors capped by a Peak Boss, followed by Endless floors to push your build as far as it can go.
• 36 unique weapons—each with branching evolutions—plus 124 items and shop crafts for endless build combinations.
• 70+ distinct papercraft alien foes and 6 Peak Bosses with unique board mechanics like crystal locks, frost, and traps.

15 PLAYABLE HEROES
• Play as Orange Tabby, Sly Fox, Corgi, Axolotl, Emperor Penguin, Panda, and more—each with their own signature passive and starting kit.
• Win climbs to unlock new heroes, signature items, and papercraft hats, shades, outfits, and capes.

4 DIFFICULTIES
• Relaxed: Twice the time, and foes that leave you alone until the boss.
• Standard: A smooth, trap-free climb to learn combos and experiment with builds.
• Challenging: Adds tactical Bomb and Spike traps for higher stakes.
• Big Brain: Adds an extra active card trait on every floor for maximum multiplier payoffs.

SOLO OR 8-PLAYER ONLINE CO-OP
• Team up with up to 8 friends in real time using CrazyGames invite links or a 4-character room code.
• Fight the same boss together, see each player's impact, and snap a victory crew photo at the top.

BUILT FOR INSTANT CLARITY
• Quick interactive demo teaches the rules in seconds—no long walls of text.
• High-contrast Orange, Blue, and Purple cards with Circles, Triangles, and Bolts, plus built-in Colorblind Mode, larger text, and effect toggles.
• Cloud progress saving via the CrazyGames SDK so your unlocks and climbs follow you across sessions.
```

---

## 3. How to Play / Controls *(Copy-Paste Ready)*

```text
HOW TO PLAY
Match 3 cards where each active trait (Color, Shape, Count, Shading) is either ALL THE SAME or ALL DIFFERENT. Every valid Set fires your weapons and items in a chain reaction to damage the foe before the clock runs out. After each floor, visit the Shop to buy items, evolve weapons, and build a stronger combo for the next climb.

MOUSE CONTROLS
• Left-Click Cards: Select 3 cards to form a Set (click a selected card again to deselect)
• Left-Click UI: Buy items, evolve weapons, reroll the Shop, use Hints, or toggle quick mute

TOUCH CONTROLS (MOBILE & TABLET)
• Tap Cards: Select 3 cards to form a Set
• Tap UI: Navigate menus, Shop cards, weapon evolutions, and battle actions

KEYBOARD CONTROLS (DESKTOP — CUSTOMIZABLE IN SETTINGS)
• 1–9, 0, -, = (or Q W E / A S D / Z X C): Toggle board card slots 1–12
• Enter / Space: Confirm, start fight, or advance reward screens
• H: Highlight a Hint card
• Backspace: Clear currently selected cards
• J: Swap 1 Heart to redraw clogged cards
• R: Quick retry on defeat
• Arrow Keys: Navigate menus and pickers
• Esc: Pause or close active drawer (use the on-screen pause icon when playing in fullscreen)
```

---

## 4. Platform, Build, Cloud Save & Multiplayer Settings

| Developer Portal Field | Exact Value to Select |
|---|---|
| **Build Package (`.zip`)** | `dist-crazygames-submission/trioevo-crazygames.zip` *(flat ZIP with `index.html` at root)* |
| **Supported Devices** | **Desktop**, **Mobile**, **Tablet** |
| **Supported Orientations** | **Landscape** and **Portrait** |
| **Progress Save** | **`Yes, using the Data Module from the CrazyGames SDK`** *(CRITICAL — leaving this off causes `SDK.data` to throw `dataModuleDisabled` in production/Preview!)* |
| **Multiplayer Enabled** | **Yes** |
| **Multiplayer Lobby Size** | **`8`** *(up to 8 players per Co-Op room; supports Instant Multiplayer, `updateRoom`, `leftRoom`, and native CrazyGames Invite Links)* |
| **In-Game Chat** | **No** *(preset reaction emotes only; respects `SDK.game.settings.disableChat`)* |
| **External Mobile Store Links** | Optional — enter Apple App Store / Google Play URLs **only** in the Portal's dedicated External Store Links fields once live (never inside the game or description copy). |

---

## 5. Mandatory Art & Media Assets Manifest (Art Tab — 5 Files)

All 5 mandatory CrazyGames creative assets are generated reproducibly in `store-assets/crazygames/` and verified against CrazyGames Art QA rules (bold **TrioEvo** title only, zero borders/frames, zero extra promo text/badges, zero audio tracks on videos, static cover opening frame, full-bleed framing):

| Portal Art Slot | Required Spec | Exact Repo Path |
|---|---|---|
| **Landscape Cover** | `1920 × 1080 px` (`16:9`), opaque RGB PNG | `store-assets/crazygames/cover-landscape-1920x1080.png` |
| **Portrait Cover** | `800 × 1200 px` (`2:3`), opaque RGB PNG | `store-assets/crazygames/cover-portrait-800x1200.png` |
| **Square Cover** | `800 × 800 px` (`1:1`), opaque RGB PNG | `store-assets/crazygames/cover-square-800x800.png` |
| **Landscape Hover Preview Video** | `1920 × 1080` (`16:9`), `15–20s`, H.264 MP4, **muted (0 audio)**, `≤ 50 MB` | `store-assets/crazygames/preview-landscape-1920x1080.mp4` |
| **Portrait Hover Preview Video** | `1080 × 1620` (`2:3`), `15–20s`, H.264 MP4, **muted (0 audio)**, `≤ 50 MB` | `store-assets/crazygames/preview-portrait-1080x1620.mp4` |
