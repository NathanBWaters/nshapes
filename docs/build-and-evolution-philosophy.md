# NShapes Build, Evolution & Synergy Philosophy

> **Purpose:** Permanent design bible for weapons, evolutions, board mechanics, and synergies in NShapes. Captures playtester/creator learnings on what makes builds inspiring vs. forgettable, grounded in **Masahiro Sakurai's** principles and **Brotato / Hades / Clair Obscur** roguelike build-craft. Companion to [clarity-lessons.md](./clarity-lessons.md).

---

## 1. The Diagnosis — Why Old Evolutions Felt Unreadable & Samey

1. **Walls of text killed curiosity.** Stacking base copy + 2 passive `SYNERGY SCALING` hooks + `In-Fight Growth` + a generic evolution stat chassis (`+18 burst, +8 base, +0.2× mult`) + 2–3 sentences per evolution caused players to stop reading evolutions altogether.
2. **Universal stat-stick padding erased build identity.** When every evolution gives `+18 burst / +8 base / +0.2×`, players get points without ever engaging with the twist. *(Sakurai: "Average equals mediocre" — flattening everything into generic output kills personality.)*
3. **Repetitive "numbers go up" filler.** Across the old 192 evolutions, `blast 2×2`, `Holo 2`, and `+X per stack` repeated everywhere (`destruction` on 71 evos, `holo` on 61 evos) while entire nodes sat thin (`parries` on 11 evos, `graces`/`vitality` on 5 base weapons).
4. **Disconnected islands.** Mechanics like Speed Combo felt isolated to a single fighter instead of forming a dense web of cross-weapon contraptions.

---

## 2. What Works (Keep & Amplify)

| Principle | What the Player Loves | Concrete Examples |
|---|---|---|
| **Changes how you play the board** | Mechanics that reshape scanning, timing, or card selection — not passive DPS ticks. | **Piñata** (hold & double-tap), **Greedy Chest** (let it fatten before cracking), **Link Stone** (keep weaving connected slots), **War Drum** (play fast), **Row by Row** (scan horizontally), **Powder Keg** (save 2 Piñatas for one Set). |
| **Permanent fight-long scaling** | Actions that permanently upgrade a weapon, probability, or board slot for the rest of the fight. | **Rally Horn** (`+8` permanent Rally damage on all-Bolt Rally), **Counter Fanfare** (`2×` Rally damage for the fight on Perfect Parry), **Resonance Wave** (`+20%` Echo per trap defused), **Buddy Gem** (`+10%` Echo per evo triggered), permanent **Board Slot Power** (`+1` to a 3×3 area). |
| **Brotato pros & cons (turning cons into builds!)** | Dramatic drawbacks that simultaneously unlock whole new archetypes. | **Horizon Monolith** (`+6` field, whole board **Sticky**), **Phoenix Pyre** (heal adds Marks + makes a row **Sticky**), **Immortal Bloom** (`+1` Max Heart vs. all-Orange **shrinks field** down to 6 cards), **Sanctuary Pulse** (Parry at full HP → `+3` field, `-1` heart), **Self-triggered Shading** (turn 4th trait ON for huge payoffs, or quench back to Solid). |
| **Board sculpting (trait feeders)** | Weapons/evolutions that rewrite dealt card colors, shapes, numbers, or shading so *other* weapons go nuclear. | **Overvolt Arc** (refill with all-**Bolts** → feeds **Rally Horn**), **Red Rum** (Echoes refill all-**Orange** → feeds **Immortal Bloom** / burn), **Banish** evolutions (deal zero Orange/Blue/Pink/Circles/Triangles/Bolts). |
| **High-focus 1-shot finishers** | Clair Obscur-style peak tension: pull off one exact play, collect an absurd payoff, and end the evolution immediately. | **Counter Fanfare** (Perfect Parry on Rally → double Rally damage permanently & end evo), **Harmonic Overload** (`3×` next Set & end evo), **Circuit Breaker** (snap every Link at once → Board Wipe if 4+). |
| **Card Power vs. Permanent Board-Slot Power** | Crystal-clear mechanical and wording separation between buffs on *cards* vs. buffs on *board positions*. | **Card Power**: `+10 damage to current board cards` (lost when matched). **Board-Slot Power**: `+1 permanent damage to board slots in a 3×3 area` (persists under new refills, just like Links). |
| **Echo Parity** | Auto-matched Echo Sets are first-class Sets. | Every "when matched" weapon, evolution, and scaling rule fires on Echo Sets as if the player matched them manually. |
| **Clean 5% intervals** | Crisp, memorable odds with zero jagged math. | Every percentage uses multiples of `5%` (`5%, 10%, 15%, …, 35%, 50%`), including per-level increments. |

---

## 3. What to Avoid (Hard Anti-Patterns)

- **Never add universal stat-stick bonuses to evolutions.** Zero global `+18 burst / +8 base / +0.2×` chassis. An evolution's twist *is* its reward.
- **Keep straightforward stat evolutions rare (~1 in 21, ≤ 10 of 192).** A few clean workhorses like *Fertile Expanse* or *Vanguard Blast* are welcome for players who want straightforward reliability; the other ~95% must bend rules, sculpt the board, scale permanently, or bridge synergies.
- **Never write multi-sentence evolution paragraphs.** Strict **1-sentence limit (≤ 155 characters)** — if a player can't grasp the idea in 2 seconds and immediately imagine a combo, cut a clause.
- **Never ship isolated or one-way synergy nodes.** Every node must be a thriving two-way hub with real anti-stat tradeoff builds.
- **Never blend Card Power and Board-Slot Power copy.** Always specify *"current board cards"* vs. *"permanent damage to board slots"*.

---

## 4. The Synergy Graph Architecture & Built-In Lint Law

### Two-Tier Model: Granular Graph, Tight Armory Filters
- **Under the hood (28 granular nodes):**
  - **18 Core Mechanic Nodes:** `Blast`, `Board Wipe`, `Field Size`, `Board Power`, `Sticky`, `Marks`, `Burn`, `Links`, `Holo`, `Echoes`, `Parries`, `Speed & Combo`, `Hazards`, `Coins`, `Graces`, `Hints`, `Healing`, `Max Hearts`.
  - **10 Card Trait Nodes:** `Prism (All-Diff)`, `Orange`, `Blue`, `Pink`, `Circles`, `Triangles`, `Bolts`, `1-2-3 Numbers`, `Same Number`, `Shading`.
- **In the Armory UI (tight grouped filter bar):**
  - Replaces the old broad Role filter strip (`Damage`, `Tricks`, `Board gambles`, ...) with **multi-select Synergy buttons**.
  - Trait groups display compactly as `Color`, `Shape`, `Number`, `Shading`, `Prism` — tapping `Color`, `Shape`, or `Number` expands inline sub-chips (`Orange · Blue · Pink`, `Circles · Triangles · Bolts`, `1-2-3 · Same`).
  - Filtering matches **both base weapons AND their evolutions**, highlighting which evolution bridges the selected nodes. Tapping any Synergy chip inside `WeaponExplainer` jumps straight to that filter.

### Enforced CI Guardrail (`npm run validate:synergies`)
Every single one of the **28 granular Synergy nodes** MUST satisfy all five automated invariants (fighter passives & skill trees are extra, never counted toward the floor):

1. **≥ 8 distinct bridging weapons/evolutions** connecting this node to at least one *other* node.
2. **≥ 6 distinct base weapons** represented across those bridging items.
3. **≥ 4 enablers** (produce, spawn, trigger, or sculpt the board toward this node).
4. **≥ 4 payoffs** (scale off, reward, or detonate off this node — an item may be both enabler and payoff).
5. **≥ 2 anti / tradeoff edges** (directly decrease, spend, sacrifice, banish, quench, snap, or invert this node — enabling real anti-stat builds!).

Plus global copy & craft checks:
- **≤ 10 straightforward workhorse evolutions** (~1/21 of 192).
- **1-sentence clarity cap** (`≤ 155` characters per evolution tagline).
- **100% clean 5% intervals** on all evolution & weapon percentages.

---

## 5. Key Board Interaction Laws

1. **Board Wipes shatter Sticky cards unconditionally.** Normal blasts/lasers still only chip 1 health off Sticky cards, preserving their tactical obstacle feel — while a full **Board Wipe** shatters every Sticky card and pays out all Piñata/Sticky bounties immediately (making *Horizon Monolith* + *Board Wipe* a dream combo).
2. **Field Shrink floor = 6 cards (2×3).** Mirroring `MAX_BOARD = 21` (7×3), shrinking below 12 down to 6 creates a bold, ultra-dense Compact Board archetype. Shrinking past 6 overflows into a compact-board power burst; the dealer always guarantees ≥ 1 valid Set.
3. **Self-triggered Shading.** Shading-enabler weapons/evolutions can switch Shading ON during any 3+ trait fight as a self-inflicted risk/reward lever, while anti-Shading evolutions quench/flatten Shading back to Solid for burst damage, healing, or clarity.
4. **Universal Speed Combo.** Speed Combo is a first-class fight counter accessible to *all* fighters via weapons and evolutions (Sly Fox's passives simply start with built-in Combo & Hot Streak mastery on top).

---

## 6. Keyword Unification Principle (Zero Fragmented One-Offs)

Every recurring card state, match trigger, or combat status MUST belong to ONE canonical keyword family — sharing one engine predicate, one visual signifier, and one player-facing word. Never invent slight-variation one-offs (like "free Set" vs. "scooped Set", "Charged Card" vs. "Power Card", or bespoke target-card checks) that silently break cross-weapon synergies or make players memorize parallel vocabularies.

| Canonical Keyword | Single Source of Truth | What Belongs Here | Hard Rule for New Features |
|---|---|---|---|
| **Mark** | `isCardMarked(c, bounty?)` & `primaryMarkFlavor(c, bounty?)` | Generic Marks, **Magnet** (`Mark + Magnet`), **Wanted Poster** (evaluated dynamically from active trait, never stale-stamped), **Piñata** (`Mark + Sticky`), **Greedy Chest**, **Hot Potato**, and lifted **Cursed Idol** rewards. | Every target-card weapon/evolution MUST evaluate as Marked, render inside the single crimson Mark chip slot, and fire all Mark synergies (`Marked Column`, `Bounty Atlas`, `Repel Field`, `Resonance Wave`, `Seraph Halo`). |
| **Echo Set** | Single `autoSet(d, opts)` funnel | Every non-manual auto-matched Set: **Echo Stone**, **Chain Reaction**, **Temporal Rift**, Axolotl's **Big Scoop**, Panda's **Jackpot**, Penguin's **Absolute Zero**, Corgi's **Best Friend**, and every rule-driven auto-Set. | Never say `"free Set"` or `"scooped Set"`. Every Echo Set IS a full Set (firing all `on: 'set'`, `echoSet`, `weapon('echo')`, Echo Banking, and bridge rules) bounded by recursion/action caps (`_echoDepth < 2`, `MAX_ECHOES_PER_ACTION`). |
| **Sticky** | `isCardSticky(c)` & `isCardCrackedSticky(c)` | Every card that stays on the board when hit or matched: **Piñata**, **Tar Pit** rows, **Horizon Monolith**, **Stacked Deck** Wilds, **Phoenix Pyre**, enemy Armor, and **Chain Gang** stays (`health > 1` or `stay`, with explicit `wasSticky` on the final breaking hit). | Every Sticky card shares the unified Sticky dashed rim + `sticky-boot` badge. Normal blasts/lasers chip 1 hit; full Board Wipes shatter all Sticky cards and pay bounties. |
| **Hazard** *(Cleanse vs. Defuse)* | `isCardHazard(c)` & `cleanseHazardCard(c)` | Negative board obstacles: `dud`, enemy face-down, `locked`, `hasBomb`, `hasCountdown`, `snare`, `thorn`, `fuse`, `fuseDud`, `cursed`, `frozen`. Friendly `fogFlipAt` is explicitly excluded so Cleanse never sabotages Fog Lantern. | Keep **Defuse** (player matches a trap) distinct from **Cleanse** (automatic hazard removal), while crediting `trapDefused` when Cleanse clears bombs or snares. |
| **Card Power vs. Slot Power** | `bonusPoints`/`charge` *(cards)* vs. `slotBonus` *(board slots)* | **Power Card / Card Power** = temporary `+N` on current cards (lost when matched). **Board-Slot Power / Slot Power** = permanent `+N` on board sockets (persists under refills). | Retire `"Charged Card"` in all player-facing copy; always say **Power Card** vs. **Board-Slot Power**. |
| **Staggered & Shield Names** | Parry stagger state & truthful shield counters | **Stagger / Staggered** for parry stagger windows; **Wave-1 Shield** (blocks any 1 hit in Wave 1) vs. **Mistake Shield** (blocks a wrong guess). | Never write `"Stunned"` for Stagger windows, and always name shields after what they actually block. |
