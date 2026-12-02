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
| **Card Power vs. Permanent Board-Slot Power** | Crystal-clear mechanical and wording separation between buffs on *cards* vs. buffs on *board positions*. | **Card Power (`card.bonusPoints`)**: `+10 temporary Card Power to current board cards` (lost when matched or destroyed; `card.charge` retired). **Board-Slot Power (`RunState.slotBonus[pos]`)**: `+1 permanent damage to board slots` (persists under refills, stamped by base **Mirror Shard** and slot-power evolutions). |
| **Grace vs. Overshield** | Two cleanly separated forgiveness layers — both first-class Synergy Graph nodes. | **Grace (`graces`)**: 1-trait near-miss save (cycles 3 cards safely). **Overshield (`shields`)**: blocks **ANY 1 heart loss** (mistakes, traps, bombs, thorns, Hot Potato, or unparried foe strikes; wave-expiring `waveShields` consume before persistent `shields`, and Shield-blocked mistakes skip `onMistakeGear`). |
| **Echo Parity & Manual Priming** | Auto-matched Echo Sets are first-class Sets while primed burst multipliers stay safe. | Every "on Set" weapon, evolution, and scaling rule fires on Echo Sets as if matched manually — while primed `nextSetMultiplier` bursts and `"Every Nth Set"` counters reserve themselves for **manual Sets** so Echoes never steal a primed `2×`/`3×` hit or self-loop. |
| **Clean 5% intervals** | Crisp, memorable odds with zero jagged math. | Every percentage uses multiples of `5%` (`5%, 10%, 15%, …, 35%, 50%`), including per-level increments. |

---

## 3. What to Avoid (Hard Anti-Patterns)

- **Never add universal stat-stick bonuses to evolutions.** Zero global `+18 burst / +8 base / +0.2×` chassis. An evolution's twist *is* its reward.
- **Keep straightforward stat evolutions rare (≤ 10 of 180 across the 60 Armory weapons).** A few clean workhorses like *Fertile Expanse* or *Vanguard Blast* are welcome for players who want straightforward reliability; the other ~95% must bend rules, sculpt the board, scale permanently, or bridge synergies.
- **Never write multi-sentence evolution paragraphs.** Strict **1-sentence limit (≤ 155 characters)** — if a player can't grasp the idea in 2 seconds and immediately imagine a combo, cut a clause.
- **Never ship isolated, one-way, or dishonestly tagged synergy nodes.** Every node must be a thriving two-way hub with real anti-stat tradeoff builds, and every declared `enables` / `payoffs` / `anti` tag must match live runtime behavior 1:1.
- **Never blend Card Power and Board-Slot Power copy, or Grace and Overshield copy.** Always distinguish temporary **Card Power** vs. permanent **Board-Slot Power**, and **Grace** (1-trait near-miss) vs. **Overshield** (blocks any 1 heart loss).

---

## 4. The 30-Node Honest Synergy Graph & Built-In Lint Law

### Two-Tier Model: 30 Granular Nodes, 25 Compact Armory Filters
- **Under the hood (30 granular nodes across 60 Armory weapons × 3 = 180 evolutions):**
  - **20 Core Mechanic Nodes:** `Blast`, `Board Wipe`, `Field Size`, `Board Power`, `Sticky`, `Marks`, `Burn`, `Links`, `Holo`, `Echoes`, `Parries`, `Speed & Combo`, `Time / Clock`, `Hazards`, `Coins`, `Graces`, `Overshield`, `Hints`, `Healing`, `Max Hearts`.
  - **10 Card Trait Nodes:** `Prism (All-Diff)`, `Orange`, `Blue`, `Pink`, `Circles`, `Triangles`, `Bolts`, `1-2-3 Numbers`, `Same Number`, `Shading`.
- **In the Armory UI (25 compact filter groups):**
  - Replaces the old broad Role filter strip (`Damage`, `Tricks`, `Board gambles`, ...) with **multi-select Synergy buttons** (20 Core chips + 5 Trait chips).
  - Trait groups display compactly as `Color`, `Shape`, `Number`, `Shading`, `Prism` — tapping `Color`, `Shape`, or `Number` expands inline sub-chips (`Orange · Blue · Pink`, `Circles · Triangles · Bolts`, `1-2-3 · Same`).
  - Filtering matches **both base weapons AND their unlocked evolutions**, highlighting which evolution bridges the selected nodes. Tapping any Synergy chip inside `WeaponExplainer` jumps straight to that filter, and **Understudy** dynamically mirrors its left neighbor's Synergy attributes in belt order.

### Enforced CI Guardrail (`npm run validate:synergies`)
Every single one of the **30 granular Synergy nodes** MUST satisfy all five automated invariants (fighter passives & skill trees are extra, never counted toward the floor):

1. **≥ 8 distinct bridging weapons/evolutions** connecting this node to at least one *other* node.
2. **≥ 6 distinct base weapons** represented across those bridging items.
3. **≥ 4 enablers** (produce, spawn, trigger, or sculpt the board toward this node).
4. **≥ 4 payoffs** (scale off, reward, or detonate off this node — an item may be both enabler and payoff).
5. **≥ 2 anti / tradeoff edges** (directly decrease, spend, sacrifice, banish, quench, snap, shatter Shield, spend Time, or invert this node — enabling real anti-stat builds!).

Plus global copy & craft checks:
- **60 Armory weapons / 180 evolutions** (3 per weapon, 0 duplicate IDs or names).
- **≤ 10 straightforward workhorse evolutions** across all 180 evolutions.
- **1-sentence clarity cap** (`≤ 155` characters per evolution tagline).
- **100% clean 5% intervals** on all evolution & weapon percentages.

---

## 5. Key Board Interaction Laws

1. **Board Wipes & Board Wipe Cleanse (`cleanseBoard`).** Normal blasts/lasers only chip 1 health off Sticky cards, preserving their tactical obstacle feel — while a full **Board Wipe** shatters every Sticky card and pays out all Piñata/Sticky bounties immediately (making *Horizon Monolith* + *Board Wipe* a dream combo). **`cleanseBoard`** performs a clean full Board Wipe via `wipeBoard` (destroying every card including locked cards, triggering `board_wipe` synergies, and crediting `trapDefused` for swept bombs and snares).
2. **Field Shrink floor = 6 cards (2×3).** Mirroring `MAX_BOARD = 21` (7×3), shrinking below 12 down to 6 creates a bold, ultra-dense Compact Board archetype. Shrinking past 6 overflows into a compact-board power burst; the dealer always guarantees ≥ 1 valid Set.
3. **Self-triggered Shading.** Shading-enabler weapons/evolutions can switch Shading ON during any 3+ trait fight as a self-inflicted risk/reward lever, while anti-Shading evolutions quench/flatten Shading back to Solid for burst damage, healing, Overshields, or Holo cards.
4. **Universal Speed Combo & Honest Time / Patience.** Speed Combo (`streaks`) is a first-class fight counter accessible to all fighters via weapons and evolutions. **`Time / Clock` (`time`)** owns clock gain, clock slow, freeze, Patience (`5s` real-time window, advancing even during Deep Freeze), and `spendTime` anti-Time tradeoffs — converting time gains into active evolution extensions + bonus base damage (and clock slow into `+10%` base damage per `10%` slow) on untimed move-limited levels so Time builds stay live everywhere.
5. **Overshield (`shields`) Unification.** `shields` (persistent, capped at 5) and `waveShields` (wave-expiring, consumed first and cleared on `NEXT_WAVE`) replace all legacy mistake/wave/dodge shields. Absorbing any heart loss emits `shieldBlocked` and bumps `synergy.shields`; `forfeitShield` enables Brotato anti-Shield bursts.

---

## 6. Keyword Unification Principle (Zero Fragmented One-Offs)

Every recurring card state, match trigger, or combat status MUST belong to ONE canonical keyword family — sharing one engine predicate, one visual signifier, and one player-facing word. Never invent slight-variation one-offs (like "free Set" vs. "scooped Set", "Charged Card" vs. "Power Card", "Mistake Shield" vs. "Wave Shield", or bespoke target-card checks) that silently break cross-weapon synergies or make players memorize parallel vocabularies.

| Canonical Keyword | Single Source of Truth | What Belongs Here | Hard Rule for New Features |
|---|---|---|---|
| **Mark** | `isCardMarked(c, bounty?)` & `primaryMarkFlavor(c, bounty?)` | Generic Marks, **Magnet** (`Mark + Magnet`), **Wanted Poster** (evaluated dynamically from active trait, never stale-stamped), **Piñata** (`Mark + Sticky`), **Greedy Chest**, **Hot Potato**, and lifted **Cursed Idol** rewards. | Every target-card weapon/evolution MUST evaluate as Marked, render inside the single crimson Mark chip slot, purge cleanly in `purgeMarks`, and fire all Mark synergies (`Marked Column`, `Bounty Atlas`, `Repel Field`, `Resonance Wave`, `Seraph Halo`). |
| **Echo Set** | Single `autoSet(d, opts)` funnel | Every non-manual auto-matched Set: **Echo Stone**, **Chain Reaction**, **Temporal Rift**, Axolotl's **Big Scoop**, Panda's **Jackpot**, Penguin's **Absolute Zero**, Corgi's **Best Friend**, and every rule-driven auto-Set. | Never say `"free Set"` or `"scooped Set"`. Every Echo Set IS a full Set (firing all `on: 'set'`, `echoSet`, `weapon('echo')`, Echo Banking, and bridge rules) while reserving primed `nextSetMultiplier` and `"Every Nth Set"` counters for manual Sets (`_echoDepth < 2`, `MAX_ECHOES_PER_ACTION`). |
| **Sticky** | `isCardSticky(c)` & `isCardCrackedSticky(c)` | Every card that stays on the board when hit or matched: **Piñata**, **Tar Pit** rows, **Horizon Monolith**, **Stacked Deck** Wilds, **Phoenix Pyre**, enemy Armor, and **Chain Gang** single-matched stays (unified onto `health >= 2` + `wasSticky`; `card.stay` retired). | Every Sticky card shares the unified Sticky dashed rim + `sticky-boot` badge. Normal blasts/lasers chip 1 hit; full Board Wipes shatter all Sticky cards and pay bounties. |
| **Hazard & Board Wipe Cleanse** | `isCardHazard(c)`, `cleanseHazardCard(c)`, `cleanseBoard(d)` | Negative board obstacles: `dud`, enemy face-down, `locked`, `hasBomb`/`hasCountdown` (unified seconds), `snare`, `thorn`, `fuse`, `fuseDud`, `cursed`, `frozen`. Friendly `fogFlipAt` is excluded from `isCardHazard` so single-hazard cleanse never sabotages Fog Lantern. | Keep **Defuse** (player matches a trap) distinct from **Cleanse** (`cleanseBoard` = full Board Wipe via `wipeBoard` that clears every card cleanly and credits `trapDefused` for swept bombs/snares). |
| **Card Power vs. Board-Slot Power** | `card.bonusPoints` *(cards)* vs. `RunState.slotBonus` *(board slots)* | **Card Power / Power Card** = temporary `+N` on current cards (lost when matched/destroyed; `card.charge` retired). **Board-Slot Power / Slot Power** = permanent `+N` on board sockets (persists under refills). | Retire `"Charged Card"` in all player-facing copy; always say **Card Power / Power Card** vs. **Board-Slot Power / Slot Power**. |
| **Grace vs. Overshield (`Shield`)** | `d.stats.graces` vs. `d.shields` / `d.waveShields` | **Grace** = 1-trait near-miss save. **Overshield (`Shield`)** = blocks ANY 1 heart loss (`waveShields` consumed before persistent `shields`, emits `shieldBlocked`, skips `onMistakeGear`). **Stagger / Staggered** for parry stagger windows. | Never write `"Stunned"` for Stagger windows, and never mix **Grace** (1-trait near-miss) with **Overshield** (universal 1-heart-loss block). |
