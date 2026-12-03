---
name: character-passives-synergy
description: >-
  Brotato +/- passive design, single-root 5–6 branch radial skill webs, 30-node
  Synergy Graph honesty, canonical combat keywords, bot piloting, and Sakurai
  Ep. #245 fighter balancing playbook for NShapes. Use whenever designing a new
  fighter's core passive or drawback, authoring or auditing a fighter's skill
  tree in `src/adventure/data/skillTrees.ts`, wiring `synergyAudit.ts`,
  teaching `engine/bot.ts` to pilot a fighter, or balancing fighter power with
  `balance:power` and `balance:era:record`.
---

# Character Passives, 6-Branch Synergy Skill Webs & Balancing

## Core rule

```
WARP HOW YOU PLAY SET WITH BOLD +/− PASSIVES, BRANCH INTO 5–6 DISTINCT SYNERGY
NODES WITHOUT LOCK-IN, HONOR EVERY ENGINE KEYWORD & GUARDRAIL, AND PROVE
BALANCE VIA BOT PILOTING + REAL-ENEMY GAUNTLETS + BALANCE ERAS.
```

Companion playbooks: [add-character](../add-character/SKILL.md) (full E2E checklist) · [character-art-rig](../character-art-rig/SKILL.md) (art & Mashimaro rig) · [balance-analysis](../balance-analysis/SKILL.md) (`1.00×` rankings, live PostHog blending & Balance Eras) · [docs/build-and-evolution-philosophy.md](../../../docs/build-and-evolution-philosophy.md).

---

## 1. Brotato + Sakurai Character Design Principles

Every playable fighter must satisfy **5 design laws**:

1. **Asymmetric Brotato `+/-` Rule-Warp (Never a Stat-Stick):**
   - A fighter's core passive MUST pair a **high-excitement positive (`+`)** with a **meaningful, identity-defining drawback (`−`)** that changes *what a skilled Set looks like*—not flat "+15% damage".
   - Great drawbacks create decisions AND turn into build hooks (e.g., unanchored Set tax, back-to-back `diffCount` repeat tax, 2+-trait felony penalty, 10s Storm survival dare, mandatory 3.0s 2nd-Set follow-up, two-sided rush/drag beat tax).
2. **Reward Skillful Set Play:**
   Anchor each fighter around a distinct human Set-playing skill axis:
   - **Pre-reading / planning ahead** (coiling while reading 2–3 Sets before firing a 3s chain)
   - **Cadence & rhythm** (hitting an oscillating beat pocket without rushing OR dragging)
   - **Memory & tap-order choreography** (remembering veiled shells, ordering the 3rd-tapped focal card)
   - **Board geometry & sculpting** (chiseling/shattering Sticky Cairns, harvesting timed Embers right before ash)
   - **Trait mastery & risk timing** (climbing strictly ascending `diffCount` staircases, triggering +1/+2 extra-trait Storms on All-Bolt Sets, intentionally forging exact 1-trait-off near-misses)
3. **Never Lock a Fighter to One Synergy Node:**
   - The core passive changes *HOW* you play Set; the fighter's **5–6 branch radial skill web** connects that single core passive outward into **5–6 DIFFERENT nodes of the 30-node `SYNERGY_ATTR_IDS`**, bridged by cross-branch ring nodes (`x-*`) so players can pivot freely across Armory weapon belts!
4. **Preserve Identity When Balancing (Sakurai Ep. #245 — *"Amplify Strengths—and Weaknesses Too"*):**
   - Never sand down bold highs and drawbacks into bland averages during balance passes.
   - Keep dynamic range wide: adjust across secondary levers (cooldowns, charge durations, cap counts, forgiveness windows, scaling rates, starting resources) via `PASSIVE_TUNING` while keeping signature payoffs explosive and drawbacks genuinely felt.
5. **Untimed / Move-Limited, Multi-Trait (2–5) & Anti-Softlock Parity:**
   - **Pause safety:** Drive all timers strictly from reducer `dtMs` / `elapsedMs` / `realElapsedMs` (**never `Date.now()`**); freeze cleanly in modals, hitstop/cascade holds, wave intermissions, and `frozenMs` (except intentional Patience/Coil mechanics explicitly documented to advance during Freeze).
   - **KO / wave-end mercy:** Auto-close punishing countdown chains/storms with **zero heart loss** when the foe is KO'd or the wave ends, and cleanly restore any mutated `d.attributes` on `NEXT_WAVE`.
   - **2–5 trait scaling:** Scale trait-dependent mechanics across 2-trait (`color, shape`), 3-trait (`+ number`), 4-trait (`+ shading`), and 5-trait (`+ background`) without ever duplicating attributes or exceeding 5 traits (overflow converts into bonus multiplier/flat).
   - **Zero-softlock valves:** Any constraint that penalizes board states (repeating `diffCount`, veiled cards, temporary ash/rubble duds) MUST guarantee `>= 1` valid Set (`ensureBoardHasSet`) and provide an explicit escape valve (e.g., Free Note if only repeat Sets exist, Free Peek + zero-face-up auto-lift on veiled shells, hard cap `<= 2` temporary duds).

---

## 2. Single-Root 5–6 Branch Interconnected Skill Web (`src/adventure/data/skillTrees.ts`)

### 2.1 Grid Geometry & Visual Canvas (`SkillTree.tsx`)

- **Grid width:** Strictly **`COLS = 7`** (`0 <= pos.col <= 6`, `pos.row >= 0`), enforced by `__tests__/adventureProgressionSystems.test.ts`.
- **No overlapping coordinates:** Every root and skill node must occupy a unique `[col, row]` cell.
- **1-Root Radial Web Compatibility:**
  - Keep `FighterDef.passives` supporting `readonly [PassiveId] | readonly [PassiveId, PassiveId]` and `TreeSpec.roots` supporting 1 or 2 roots so new fighters use **1 centered core passive root (`P1` at `col: 3`)** radiating into **5–6 distinct synergy branches** while legacy 2-root fighters stay untouched.
  - Place `P1` centrally (e.g. `[3, 4]` or `[3, 2]` / `[3, 5]`) so 5–6 spokes fan outward cleanly with **zero collinear edges passing behind unrelated nodes**.
- **Interconnected Ring Bridges (`x-*`):** Add 4–5 cross-branch bridge nodes (`x-1..x-5`) linking adjacent spokes so the web has genuine multi-path loops (`edges + rootLinks > nodes.length + 2`).

### 2.2 Star Economy, Caps & Automated Test Invariants

Enforced by `__tests__/adventureProgressionSystems.test.ts` and `__tests__/adventureRules.test.ts`:

| Invariant | Exact Rule / Source of Truth |
|---|---|
| **Node count** | **`22..26` nodes** (recommended standard: **24 nodes** = 6 branches × 3 tiers + 5 ring bridges `x-1..x-5` + 1 sealed apex capstone `cap-1`). |
| **Star budget (`scaleCosts`)** | Authored as integer weights (`1` for root-adjacent openers, `2–3` for mid-tier & ring bridges, `4–5` for major tips, `6` for sealed apex). `scaleCosts(weights, TREE_BUDGET)` automatically scales every fighter's tree to sum to **`TREE_BUDGET = CAMPAIGN_STARS - TREE_SLACK`** (`LEVELS.length * 3 - 8`). |
| **Active Build Cap (`65%`)** | **`ACTIVE_TREE_CAP = Math.round(TREE_BUDGET * 0.65)`** (`ACTIVE_TREE_CAP_RATIO = 0.65`). Players can equip up to 65% of the tree at once (3–4 full branches + ring pivots + capstone) with 100% free respecs anytime. |
| **Cost gradient** | Root passive MUST touch at least one minimum-cost (`cheapest`) node; tip cost MUST satisfy `max(cost) >= cheapest * 5`. |
| **Sealed apex capstone** | **Exactly `1`** node per fighter marked `'sealed'` (`requires: { starsEarned: SEALED_AT }`, where `SEALED_AT = getBiome('peaks').starGate`, currently `46★`). |
| **Capstone ID prefix** | Name capstone keys starting with **`cap-`** (e.g. `cap-1`) because `src/adventure/engine/botBuilds.ts` builds `'plan'` specs by matching `n.id.includes('-cap-')`! |
| **Exclusive capstone pairs** | **2 `exclusivePairs` (`4` nodes with symmetric `exclusiveWith`)** per fighter—enforced by `__tests__/adventureRules.test.ts` (`[GP-13]`) and crucial for replayable build identity! |
| **Zero `'laser'` in skill trees** | **HARD TEST RULE (`[GP-13]`):** `expect(e.do).not.toEqual('laser')` across ALL `SKILL_NODES`. Lasers belong strictly to Armory weapons—use `explode`, `ignite`, `autoSet`, `empowerSlots`, `mark`, `link`, `cleanse`, or passive-specific effects instead! |
| **Copy & mechanical rules** | Every `node.text` **`<= 90` characters**, true in **any purchase order** (say `"+6 more"`, **never `"(was ...)"`**), zero bare `"+1 heart"` stat-stick nodes, and every node defines non-empty `rules` or `modifiers`. |
| **Unique globally-stable IDs** | IDs are `${slug}-${key}` (`SLUG` in `skillTrees.ts`). Never rename keys after shipping (breaks saved trees). |

---

## 3. Canonical Keywords, 30-Node Synergy Graph & Hard Engine Guardrails

### 3.1 Canonical Keyword Laws (`docs/build-and-evolution-philosophy.md` §6)

Every fighter passive, skill node, HUD tooltip, and replay string MUST obey NShapes' unified keyword vocabulary:

| Canonical Keyword | Exact Meaning & Engine Source | Banned / Anti-Pattern |
|---|---|---|
| **Card Power** *(temporary)* vs. **Board-Slot Power** *(permanent)* | **Card Power** = `card.bonusPoints` (lost when card leaves board). **Board-Slot Power** = `RunState.slotBonus[pos]` (persists permanently under refills). | Never say `"Charged Card"` or use retired `card.charge`; never blur Card Power with Slot Power. |
| **Sticky** | `isCardSticky(c)` (`health >= 2` / `wasSticky`). Stays in slot when matched/blasted; shattered & paid out cleanly by full Board Wipes (`wipeBoard` / `cleanseBoard`). | Never use retired `card.stay`. |
| **Mark** | `isCardMarked(c)` & `primaryMarkFlavor(c)`. Shares the single crimson Mark chip slot and fires all Mark synergies + `purgeMarks`. | Never invent parallel target-card flags that bypass `isCardMarked`. |
| **Echo Set** | Single `autoSet(d, opts)` funnel. Fires full `on: 'set'` & `echoSet` rules while reserving primed `nextSetMultiplier` & `"Every Nth Set"` counters for **manual Sets**. | Never say `"free Set"` or `"scooped Set"`; never let Echo Sets break manual passive streaks or self-loop (`_echoDepth < 2`). |
| **Overshield (`Shield`)** vs. **Grace** | **Overshield** (`d.shields` / `d.waveShields`, wave shields consumed first) blocks **ANY 1 heart loss** (mistakes, foe hits, passive recoil, hazards), emits `shieldBlocked`. **Grace** (`d.stats.graces`) = **1-trait near-miss save** only. | Never blur Grace with Overshield or invent bespoke "mistake shields". |
| **Stagger / Staggered** | Parry stagger window on foes. | Never say `"Stunned"`. |
| **Clean `5%` intervals** | Every probability uses multiples of `5%` (`25%`, `30%`, `35%`, `40%`, `50%`, `75%`, `100%`). | Never use jagged odds like `17%` or `33%`. |
| **Synchronous Fire (`onFire`)** | **HARD CI GUARDRAIL (`FX_BUDGET` & `adventureRules.test.ts`):** `afterMatch.board.some(c => c.onFire)` MUST be **`false`** after every `MATCH` and `INVALID`! | **NEVER leave `card.onFire = true` across turns.** For lingering flame/ember puzzles, use a dedicated card field (`emberUntil` / `emberSetsLeft`) while emitting canonical `burn` synergy! |
| **Selectable Blind Cards** | `isCardSelectable(c)` returns `false` when `card.isFaceDown === true`, and `isCardHazard(c)` treats `isFaceDown` as an enemy hazard. | **NEVER set `card.isFaceDown = true`** on friendly selectable memory cards; use a dedicated field (e.g. `veiled?: boolean`)! |

### 3.2 The 30-Node `SYNERGY_ATTR_IDS` Registry (`src/adventure/data/synergyIds.ts`)

Pick **5–6 DIFFERENT nodes** across a fighter's radial skill-web branches:

- **20 Core Mechanic Nodes:**
  `destruction`, `board_wipe`, `field_size`, `board_power`, `sticky`, `marks`, `burn`, `links`, `holo`, `echoes`, `parries`, `streaks`, `time`, `hazards`, `coins`, `graces`, `shields`, `hints`, `vitality`, `max_hearts`
- **10 Card-Trait Nodes** *(note exact code ↔ UI mapping!)*:
  - `prism` (all-different Rainbow)
  - `color_orange` (`card.color === 'red'`), `color_blue` (`'green'`), `color_pink` (`'purple'`)
  - `shape_circle` (`card.shape === 'oval'`), `shape_triangle` (`'diamond'`), `shape_bolt` (`'squiggle'` — UI **"Bolt"** / Lightning!)
  - `number_diff` (`1-2-3`), `number_same`, `shading` (`'solid' | 'striped' | 'open'`; 5th trait is `background: 'white' | 'beige' | 'charcoal'`)

---

## 4. Synergy Honesty, Bot Piloting & Balancing Workflow

### 4.1 Synergy Honesty (`src/adventure/data/synergyAudit.ts` & `validate:synergies`)

- Fighter passives & skill trees are additive on top of the 60-weapon / 180-evolution Synergy Graph floors (`>= 8` bridges, `>= 6` base weapons, `>= 4` enablers, `>= 4` payoffs, `>= 2` anti per node).
- **CRITICAL:** Whenever you add new `Trigger`, `Condition`, `Effect`, or `Scale` primitives to `src/adventure/rules/types.ts` + `rules/engine.ts` for a fighter's skill web, **add exhaustive cases in `src/adventure/data/synergyAudit.ts`** so the mechanical-honesty extractor maps every primitive accurately—and update `buildBalatroBreakdown()` in `src/adventure/fx/MultiplierIgnition.tsx` so live damage previews stay exact!
- Run `npm run validate:synergies` after any rule DSL or synergy touch.

### 4.2 Bot Piloting (`src/adventure/engine/bot.ts` & `botBuilds.ts`)

Headless simulations (`balance:report`, `balance:atlas`, `balance:gauntlet`, `balance:power`) are only truthful when `bot.ts` actually plays each fighter's mechanic! If you skip `bot.ts`, specialized fighters look falsely weak in simulation (`BOT_BLIND_SLEEPER`).

Update `chooseSet()`, `submit()`, and `simulateRun()` in `src/adventure/engine/bot.ts` to model human intent:
- **Board-object fighters:** Prefer Sets containing priority cards (Cairns, White-Hot Embers, Marked/Sticky targets) and respect chisel/shatter thresholds.
- **Tap-order / memory fighters:** Reorder `trio[0..2]` so the highest-bonus card (Holo, Veiled Shell, Power, Gold, Mark) lands at index `2` (3rd tap).
- **Sequence / trait fighters:** Prefer ascending `diffCount` (avoiding repeat penalty), trigger All-Bolt Storm intentionally when healthy, and prioritize fast unhinted Sets during active Storm timers.
- **Near-miss fighters:** Intentionally submit exact 1-trait-off near-misses when Stamp or Graces are available, while avoiding sloppy 2+-trait misses.
- **Timing / cadence fighters:** Wait to ramp Coil before firing 2–3 pre-read Sets inside the 3s chain window; delay or pace submissions to hit Beat Pocket windows cleanly.
- **Capstone plans (`botBuilds.ts`):** Naming capstones `cap-*` lets `botBuilds.ts` build representative active `ACTIVE_TREE_CAP` plans automatically.

### 4.3 Downstream Affinity Wiring (Required for Every Fighter)

| File | Symbol | Purpose |
|---|---|---|
| `src/adventure/balance/redTeam.ts` | `FIGHTER_SIGNATURE_SYNERGIES` | 3 signature `SynergyAttrId` tags driving automated synergy belt search. |
| `src/spire/data/encounters.ts` | `STARTER_KITS` | 2 starter Armory weapons, `maxHearts`, `startingCoins`, `startingHints`, `startingGraces`, and `tagline` for Starfall Summit runs. |
| `src/spire/engine/runState.ts` | `FIGHTER_WANTED_TAGS` | 2–3 `SynergyAttrId` affinity tags powering Brotato's invisible 5% `wanted_tags` draft weighting. |

### 4.4 Balancing Loop & Balance Era Recording

Run the full simulation and ranking loop (see [balance-analysis](../balance-analysis/SKILL.md) for all lenses & live PostHog Empirical Bayes blending):

```bash
# 1. Regenerate sim artifacts & 6-tier real-enemy gauntlet (Uniform vs calibrated_human)
npm run balance:report
npm run balance:atlas
npm run balance:gauntlet -- --write

# 2. Inspect fighter 1.00× power rankings across ALL 3 critical lenses
npm run balance:power -- --category fighters --format md
npm run balance:power -- --category fighters --lens gauntletHuman --format md
npm run balance:power -- --category fighters --lens gauntletSpire --format md

# 3. Check single-fighter & head-to-head breakdown
npm run balance:power -- --item "<Fighter Name>"
npm run balance:power -- --compare "<New Fighter>","Orange Tabby"
```

**Tuning target & Sakurai Ep. #245 check:**
- Compare dummy `composite` (`F7`) against **real-enemy `gauntletHuman`** (captures Lognormal Set-find droughts & survival!) and **`gauntletSpire`** (Starfall Summit Act 2/3).
- Aim for healthy win-rate & composite parity across the full roster (no fighter wildly dominant or unviable) **WITHOUT erasing the fighter's bold `+` peak or `−` drawback**—tune via `PASSIVE_TUNING` levers (windows, flat/mult coefficients, caps, starting Shields/Graces, `STARTER_KITS` HP/coins).
- Watch for `HUMAN_DROUGHT_GAP` alerts: if a timed passive collapses under realistic human Set-find droughts (`calibrated_human`), widen the forgiveness window or add an untimed/drought valve rather than nerfing the payoff!

**Record the Balance Era before pushing (MANDATORY):**

```bash
npm run balance:era:record -- --summary "Add/rebalance <Fighter Name(s)>" --bump
npm run balance:power -- --write
npm run analytics:export
npm run validate:balance-eras
npm run verify:guardrails && npm run test:fast
```

---

## Red Flags & Common Mistakes

| Mistake | Fix |
|---|---|
| Giving a fighter `+15% damage` or `"all Sets +X"` with no real drawback | Redesign around a bold Brotato `+/-` rule-warp that forces a distinct way of scanning, timing, or sequencing Sets. |
| Making all 6 skill-tree branches scale the same single synergy node | Spread the 5–6 radial branches across 5–6 *distinct* `SYNERGY_ATTR_IDS` nodes with cross-branch `x-*` ring bridges. |
| Putting `{ do: 'laser' }` inside a fighter skill node | Fails `__tests__/adventureRules.test.ts` (`[GP-13]`). Lasers belong strictly to Armory weapons. |
| Writing `"(was 2s)"` or `> 90` char copy in `skillTrees.ts` | Keep node copy `<= 90` chars and order-independent (`"+0.5s longer"`, `"+4 more"`). |
| Leaving `card.onFire = true` across turns or using `isFaceDown: true` for selectable cards | Violates synchronous Fire CI guardrail or blocks `isCardSelectable`. Use dedicated `Card` fields (`emberUntil`, `veiled`, etc.). |
| Running `balance:power` before updating `engine/bot.ts` | Teach `bot.ts` the fighter's mechanic first, or sim rankings will be misleadingly depressed. |
| Shaving away a fighter's highs/lows to equalize numbers | Follow Sakurai Ep. #245: preserve dramatic strengths and real weaknesses; tune via secondary levers and `PASSIVE_TUNING`. |
| Forgetting `npm run balance:era:record` | `validate:balance-eras` (and `.githooks/pre-push` / CI) will reject the commit until the mechanical change is recorded in `balanceEras.json`. |
