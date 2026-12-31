# TrioEvo Clarity & Onboarding Lessons ("Grandma-Friendly" Game Design)

> **Purpose:** Permanent design standards for TrioEvo grounded in UX research and real playtesting with casual, non-gamer players. Every screen, mechanic, weapon, and piece of copy in TrioEvo — from Sunny Meadow `1-1` to Starfall Summit — must remain effortless for first-time players while preserving full build-crafting depth for veterans.

---

## 1. Seven Evidence-Backed Clarity Principles

### Principle 1: Progressive Disclosure — Just-in-Time, Never Just-in-Case
- **Sources:** Nielsen Norman Group (*Progressive Disclosure*); Dr. Celia Hodent (*The Gamer's Brain* — **Minimum Workload**); Masahiro Sakurai (*Ep. 017 "Just Let Them Play First"*, *Ep. 085 "Natural Tutorials"*, *Ep. 240 "Be Kind and Welcoming to Beginners"*).
- **Why it matters:** Non-gamers do not carry pre-built genre schemas (RPG loadouts, damage-per-minute graphs, synergy matrices, unlock trees). Human working memory is strictly bounded; every unintroduced control or locked future teaser steals attention from the core matching rule.
- **TrioEvo rule:** Never display, badge, or tease a system (Bounties, locked weapon belt slots, Armory filters/presets/auto-equip, Evolutions, advanced DPS breakdowns, unseen hazards) before the player has reached the moment they need it. Veteran power tools appear automatically once inventory/progress crosses the threshold where they help.

### Principle 2: Mutually Exclusive Signifiers for Clickable vs. Static UI
- **Sources:** Don Norman (*The Design of Everyday Things* — **Affordances vs. Signifiers**); Nielsen Norman Group, Kate Moran (*"Flat UI Elements Attract Less Attention and Cause Uncertainty"*); Celia Hodent (**Form Follows Function**); Masahiro Sakurai (*Ep. 104 "Eliminate Non-Responses"*).
- **Why it matters:** On touchscreens, every bounded rectangle technically affords tapping. When informational callouts use pill/button chrome — or real buttons look flat — players hesitate, tap dead zones, and feel the interface is broken.
- **TrioEvo rule:**
  - **Interactive controls** always have tactile elevation (`borderBottomWidth: 3–5`), clear button contrast, and an action verb or chevron (`›`).
  - **Static info cards & notices** stay visually flat (subtle fill, thin border, zero drop shadow or raised bottom lip) and never look like pills or CTAs.
  - **Zero non-responses:** If a surface looks tappable, either wire a useful action or strip all interactive chrome.

### Principle 3: Tabs Must Look Physically Attached & Inactive Once Open
- **Sources:** Nielsen Norman Group (*"Tabs, Used Right"*).
- **Why it matters:** Standalone pill buttons used as tabs still look like clickable triggers even when selected, causing players to tap an active tab (`Briefing`) repeatedly expecting it to launch or advance.
- **TrioEvo rule:** Render tab switches with a **folder-tab affordance**: the active tab fuses seamlessly into the content panel below (matching background, no bottom divider seam, muted/non-pressing active state), while inactive tabs sit slightly recessed behind the seam. Keep tab bars single-row with short, parallel 1–2 word labels.

### Principle 4: Plain English Over Gamer & Internal Jargon
- **Sources:** Jakob Nielsen's Usability Heuristic #2 (*"Match Between System and the Real World"*); Masahiro Sakurai (*Ep. 227 "Put Help Text on Menus"*); Celia Hodent (**Clarity**).
- **Why it matters:** Abbreviations, developer terminology, and unexplained lore (`Star Shards`, `KO`, `Dmg`, `Loadout`, `Traits`, `Respec`, `Capstone`, `DPM`, `W1/W2`) force players to translate vocabulary while trying to solve a visual pattern puzzle.
- **TrioEvo rule:** Speak everyday English everywhere a casual player can read it. Never write circular help text ("Loadout = edit your loadout") or internal abbreviations. Preserve veteran mechanical precision through clear, plain words rather than cryptic shorthand.

### Principle 5: Clear Visual Ownership & Self-Evident Iconography
- **Sources:** Masahiro Sakurai (*Ep. 132 "Color-Coding"*, *Ep. 145 "Make Important Things Bigger"*, *Ep. 238 "Make It Understandable Without Words"*, *Ep. 252 "HUD"*); Celia Hodent (**Signs & Feedback**).
- **Why it matters:** Players must distinguish *who they are* (hero portrait, hero hearts, hero status) from *who they are fighting* (enemy portrait, enemy HP, enemy attacks) in under a second. Floating player badges over the enemy or using ambiguous standalone icons (devil skulls for difficulty, decorative icons on info boxes, bare `?`/`x` controls) breaks spatial comprehension.
- **TrioEvo rule:** Anchor every stat and callout directly to its owner's portrait/zone. Scale hero and enemy avatars generously so characters read as living actors rather than tiny thumbnails. Pair non-obvious icons with plain 1–2 word labels, and avoid off-putting or ambiguous symbols (no devil skulls for difficulty meters).

### Principle 6: Teach the SET Rule via Concrete Features & the "No Pairs" Model
- **Sources:** SET puzzle onboarding UX pedagogy; Game Accessibility Guidelines; Masahiro Sakurai (*Ep. 212 "A World with Faded Colors"*).
- **Why it matters:** Newcomers naturally interpret "matching" as "identical cards." Abstract words like *"traits"* mean nothing until anchored to visible card properties, and generic *"Not a Set"* errors don't teach *why* a pick failed.
- **TrioEvo rule:**
  - Introduce card properties one at a time (*shape & color* → *number* → *shading*) and always name the concrete properties rather than abstract *"traits"*.
  - Frame the rule as **"all 3 the same, or all 3 different — never 2 alike and 1 odd"** so illegal pairs jump out immediately.
  - On every invalid selection in a fight, identify the exact broken property (*e.g., "2 orange and 1 blue — colors must be all the same or all different"*).
  - Use **`Set`** consistently for a 3-card match across the entire app (never use `"Trio"` or mix `"Trio"` and `"Set"` across lessons, prompts, and guides).
  - Use **one progress currency** in combat: **matches deal damage** (never confuse players with separate *"points"* vs. *"damage"*).
  - Support color-vision accessibility as a first-class feature with live card previews and plain-English descriptions.

### Principle 7: Zero-Pressure Discovery & Unmistakable Escapes
- **Sources:** Game Accessibility Guidelines (*Cognitive & Motor Flexibility*); Masahiro Sakurai (*Ep. 178 "Always Make It Skippable and Pausable"*, *Ep. 233 "Open with a Climax"*, *Ep. 240 "Be Kind and Welcoming to Beginners"*).
- **Why it matters:** Early timers, sudden failure states, dead-end screens, and unlabeled exits create immediate anxiety for casual and older players.
- **TrioEvo rule:** Start players in a calm, forgiving first fight with minimal preamble; give every story beat a pause/skip control; never trap players in a mode without a clearly labeled `← Menu` exit in a consistent top-left slot; and fade tutorial hand-holding quickly once the player succeeds, returning hints only when they actually get stuck.

---

## 2. Playtest Lessons & Anti-Patterns (Mom Playtest → Permanent Rules)

Every rule below traces directly to real friction observed during an unscripted playtest with a non-gamer parent (and extrapolated across the whole game).

| Real Playtest Moment / Quote | Root Cause | Permanent TrioEvo Design Rule |
|---|---|---|
| *"Should I read the directions?"* (overwhelmed on Home; unsure how to leave Free Play) | Dense Home subtitles + small, low-contrast `"Exit"` pill in Free Play + dead `♥` / `Lv` HUD badges despite *"No clock, no hearts"*. | Keep Home subtitles crisp & premise-first (*"A game of shapes and colors"*). Give every mode a labeled `← Menu` top-left button. Never render unused HUD stats (remove hearts & level from Free Play). |
| *"What are Star Shards? Who are 'they'?"* | Lore jargon introduced before the player knows the premise; vague pronoun *"they"* in Story Intro. | **Ban `"Star Shards"`** across intro, map, results, coach lines, unlocks, and ending — call them **stars**. Name actors explicitly (*"Wild critters stole..."*, *"Orange Tabby"*). |
| *"Tap 3 cards below..."* → *"There are no cards below!"* | On-screen prompt rendered during the story overlay before the card board exists. | Never issue board-interaction instructions until the actual cards are visible and tappable on screen. |
| *"What is a trait?"* / confused if matches give points or damage | Abstract word `"trait"` without naming *shape, color, number*; weapon copy splitting `"points"` and `"damage"`; mixed `"Trio"` vs. `"Set"`. | Name concrete properties (*shape, color, number, shading*). Always state **"all the same or all different — never 2 alike and 1 odd"**. In combat, **points == damage** (rewrite all weapon/explainer text to say `damage`). Always use **`Set`** (never `"Trio"`). |
| *"Is this top bar for decoration?"* / unsure who you are vs. enemy / *"Unscathed"* floating over enemy | Weak visual ownership between hero & enemy HUD; tiny avatars; victory/status callout anchored near enemy portrait. | Keep **your hero (Orange Tabby) + your hearts** clearly grouped on your side, and **the enemy + enemy HP + enemy name** on the opponent's side. Use large, expressive portraits. Never float player praise (*"Unscathed"*) over the enemy. Always address enemies by name (*"Clover Frog is still standing"*, not *"That one"*). |
| Tapped `"Briefing"` 4× while already on Briefing; tapped `"New Hearts"` box and `"Opens 3 new Bounties at Camp!"` expecting action | Non-interactive info cards styled like raised buttons/pills; active tab styled like a clickable CTA. | Enforce **Principle 2 & Principle 3**: flat muted cardstock for info boxes; folder-tab styling for tabs with inactive active-tab chrome; never put button-pill chrome on static announcements. |
| Bounties mentioned on `1-1`/`1-2`; Loadout, filters, presets, `W1`/`W2` slots, `EVOS (0/192)` visible with ≤3 weapons | Systems revealed before unlocked or relevant (premature disclosure). | Gate Bounties notices on `save.bountiesUnlocked`. Hide Armory Search/Filters/Sort until `armory.length >= 6`, Auto-Equip & Presets until `armory.length > slots`, locked belt milestone slots until current slots are filled, and `FieldGuide` Evolutions tab + unseen hazards until discovered. |
| Read `"1-2"` as *"1 through 2"*; confused by `"Red Clover"`, `"Boom Practice"`, `"Fox Den"`, devil icons, `W1`/`W2` | Hyphenated IDs read as ranges; flavor nicknames obscure the enemy; `lorc/daemon-skull` looks scary/cryptic; `W1`/`W2` read as waves. | Show clear battle numbering (`Battle 2` / `World 1 · Battle 2`) paired prominently with the **enemy's name** (`vs Clover Frog`). Replace `Skulls` (`daemon-skull`) with neutral difficulty pips + plain word label. Replace `W1`/`W2` slot badges with `"Boss 1"` / `"Boss 2"` (and hide early). Remove purely decorative icons from text-only info rows. |
| *"When would I throw the bomb?"* / Gecko card flipped back on its own despite hint saying *"Make matches to flip it back over"* | Passive auto-firing weapons read like active abilities; enemy code (3s timer auto-flip) contradicted its own coach hint. | Explicitly state that **weapons fire automatically when you match** (*"Fires on its own"*). Audit every enemy & hazard hint against engine code so the displayed rule is 100% truthful (e.g., Sunny Gecko flips back on making a match, matching its hint; Counter bar & copy show real `+10/×1.35`, `+20/×1.65`, `+30/×2` counter math, never mismatched multipliers). |
| Auto-highlight stayed on too long in `1-1`; `1-4` hints spammed | Over-scaffolding removes discovery; under-scaffolding leaves newcomers stuck. | In `1-1`, highlight only the **1st match**, then turn off highlights and only bring one back if the player struggles for **15 seconds**. In `1-4`, cap free hints at **2**, then step back. |
| `14%` / `18%` trigger odds felt arbitrary; didn't lose hearts so Mending Charm (*"Overhealing..."*) felt pointless; `1-4` 3-star goal (*"2 explosions"*) depended on RNG | Messy non-5% numbers; overly generous starting hearts; luck-gated star challenges. | Start all weapon base trigger chances on **clean 5% intervals** (`15%`, `20%`, `25%`, never `14%` / `18%`). Start players at **3 hearts** so defense/healing feels meaningful. Make **3-star challenges skill-based** (pattern mastery, e.g., all-different or specific-shape sets), never RNG proc counts — and ensure normal play + starter gear cleanly beats early enemy HP. |

---

## 3. Banned Jargon & Plain-English Replacement Table

Avoid these terms in player-facing copy anywhere in the game (internal code/type names may stay unchanged):

| Avoid (Gamer / Dev Jargon) | Use Instead (Plain English) |
|---|---|
| `Star Shards` / `shards` *(as stars)* | `Stars` / `earned stars` |
| `KO` / `K.O.` | `Knock Out` / `Defeated` / `Win` |
| `Dmg` / `DMG` | `damage` |
| `DPM` / `dmg / min` | `Damage / Min` |
| `Points` *(in combat)* | `damage` |
| `Loadout` | `Weapon Belt` / `Weapons` / `Gear` |
| `Test Loadout` | `Practice` |
| `Slot 1` *(early game)* | `Weapon 1` (or show slots visually without numbering jargon) |
| `Traits` *(without examples)* | `Shape, color, number` (or `features`) |
| `Trio` | `Set` *(always use `"Set"`, never `"Trio"`)* |
| `W1` / `W2` *(belt slot badges)* | `Boss 1` / `Boss 2` (hidden until needed) |
| `1-2` *(as player title)* | `Battle 2` / `World 1 · Battle 2` |
| `3s Story` | `Replay Chart` |
| `Peak +16 at 0:31s` | `Biggest hit: 16 damage` |
| `Overhealing` | `Healing at full hearts` |
| `inactivity` | `without a match` (e.g., `45s without a match`) |
| `Respec` | `Free refunds anytime` |
| `Capstone` / `Mutually exclusive` | `Big Upgrade` / `Pick 1 of 2 upgrades` |
| `Active Capacity (Build Cap)` | `Skill Limit` |
| `Evos` / `evos armed` | `Evolutions` / `Evolutions ready` |
| `1-varied` / `3+ varied` | `Only 1 feature differs` / `All 3 features differ` |
| `Deterministic deck` | `Same cards for everyone today` |
| `UP 40¢` / `BEST FL` / `A0` / `wpns` | `Upgrade 40¢` / `Best Floor` / `Ascension 0` / `weapons` |
| `Parry ×2` *(when math differs)* | Exact Counter math (`+10 & ×1.35` / `+20 & ×1.65` / `+30 & ×2`) *(always match actual engine math!)* |
| `STALL +3s` | `Extra Time +3s` |

---

## Lessons from the first real new players (December 2026)

- **An order is not a rule.** A checklist of things to pick ("3 orange, 3 blue") was followed perfectly and taught nothing: when it stopped, players did not know what to do. Name the goal by the rule (*Same*, *Different*), and make the last goal one with no order in it (*You choose*).
- **Show what is wrong, not only what is right.** Nobody can learn "all the same or all different" without ever seeing "2 and 1".
- **One picture for one rule.** Color, shape, count and shading use the same line with the same three answers. If a new trait needs a new explanation, the picture is wrong.
- **Say why, in the player's own cards.** "2 orange and 1 blue" beats "every trait must be all the same or all different".
- **Do not mark the answer before the question is answered**, and keep a wrong pick in sight while it is explained.
- **Cut the rule, not the words.** When a card needs small print, take the extra effect out of the engine. A hidden rider helps nobody.
- **Write each rule once.** A number copied into a tip is wrong a month later. Tips say what to do, the card says how much.
- **Let the one who does it say it.** "I steal your coins", in a bubble that points at the foe, needs no heading. The same words on a grey tag were read as a rule of the Shop.
- **A foe that takes a heart says why, there and then.** One rule for each foe, said before the fight, and a note when it bites. A second rule nobody told you about feels like a bug.
- **What you must find has to be readable.** A pale picture of a brain in a corner was missed; the word "Brain" on purple is not. A badge that can cost a heart is never the one hidden behind "+2".
- **Draw the board, do not list the traits.** Three all-different cards say "color and shape count" faster than two word chips, and it is what the player will see a moment later.
- **Two buttons beside each other are read, four are not.** What you look up now and then (deck, damage) lives behind the button you already know.
- **A sign belongs to its number.** "+ Burns 2 cards" reads like a sum.
- **Say what is wrong in the first ten seconds.** A very clever player finished the demo and still did not know that two of a kind spoils a Set. The rule now opens the demo as three rows of real cards: all the same ✓, all different ✓, 2 and 1 ✗.
- **One thing to look at, one thing to decide, one gold button.** Hero, difficulty, win, Shop, next foe: each has a screen of its own. Two decisions on one screen are read as none.
- **A game screen does not scroll.** What does not fit on a small phone is too much, not too long. Check it with the tallest cards, not with the first Shop you open: one Shop fitted, more than half of the others did not. Only pages for looking things up may scroll.
- **Three to choose from.** Three heroes, three cards in the Shop, like the treasure chest. Everything else is won, or one tap away.
- **Do not show the answer to somebody who did not ask.** A Set lit up by itself felt like being told off, not helped.
- **Say who does the work.** "Your weapons do the rest" has to be said, twice: a player who does not know that weapons work by themselves looks for the button.
- **A word for a state has to be a state.** Keep and Kept looked like the same button; Lock and Locked do not.
- **Teach a screen by using it.** One tap on the real button beats a paragraph. Hide what is not needed yet, and let the player see what their tap did before the next tip.

---

## 4. Pre-Ship Clarity PR Checklist

Before shipping any new TrioEvo screen, enemy, weapon, mechanic, or UI tweak, verify every box:

- [ ] **Plain-English Pass:** Could a non-gamer parent read every button, header, tooltip, and modal without asking what a single word or abbreviation means? (Zero items from the Banned Jargon table.)
- [ ] **Honest Signifiers:** Do clickable elements look unmistakably elevated/interactive, and do informational boxes look completely flat and non-clickable? Do tab bars use folder-tab styling so active tabs never invite repeat clicks?
- [ ] **Progressive Disclosure Gate:** Is every new feature, filter, badge, locked slot, or stat hidden until the player has unlocked and actually needs it?
- [ ] **Exact Rule & Math Truthfulness:** Does every hint, enemy description, parry label, and weapon card match what the engine *actually* executes (zero stale timers, zero mismatched multipliers, zero *"points"* in combat)?
- [ ] **Visual Ownership:** Is it immediately obvious which portrait, hearts, and status belong to the player vs. the enemy, with no player badges floating over the enemy?
- [ ] **Clean Escape & Zero Dead Ends:** Does the screen have an unmistakable labeled exit (`← Menu` / `Back`) and accessible controls (Colorblind Mode, Text Size, Reduced Motion)?
- [ ] **Clean Numbers & Fair Goals:** Do new weapon trigger odds start on clean 5% multiples (`15%`, `20%`, ...), and are any new 3-star goals skill-based rather than RNG-dependent?
- [ ] **Consistent Match Rule Teaching:** Does every error/tutorial message reinforce concrete card features (*shape, color, number, shading*) and *"all the same or all different — never 2 alike and 1 odd"* using the app's single unified match noun?
