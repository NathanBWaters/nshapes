---
name: weapon-craft
description: >-
  Permanent TrioEvo weapon, evolution, growth, and passive design & copywriting
  playbook distilled from Nathan's handwritten examples, Mom playtest clarity
  lessons, arena-roguelike/Hades/Clair Obscur build-craft, and Masahiro Sakurai's game
  design principles. Use whenever designing, auditing, rewriting, simplifying,
  or reviewing any Armory weapon, weapon evolution, in-fight growth track,
  late-term scaling passive, fighter passive, or `WeaponExplainer.tsx` card UI
  in TrioEvo.
---

# TrioEvo Weapon, Evolution & Passive Craft

> **The game is Summit Peak now (`src/lab`).** The taste in this guide still holds, word for word. Its examples come from the retired Adventure mode ([docs/history/old-modes.md](../../../docs/history/old-modes.md)), so read "evolution" as a weapon's evolution in `src/lab/catalog.ts`, "weapon guide" as `src/lab/itemBullets.ts`, and skip anything about skill trees, parries, stars or Catalysts. After a change run `npm run validate:summit-peak` and `npm run balance:summit-peak`.
>
> **Words live in `src/lab/itemBullets.ts` and nowhere else**: at most two good lines, one bad one, 36 letters a line, 20 words a card. Taglines, short verbs and separate summaries are gone. The engine does exactly what those lines say: no riders, no hidden caps, no −5% taxes. Why: [simple cards](../../../docs/plans/2026-12-28-simple-cards-design.md).

## Core Law

```
SHOW, DON'T TELL (3RD-LANGUAGE / SUPER SMASH BROS. CLARITY):
DO ONE OR TWO BOLD, MEMORABLE THINGS IN ONE CRISP PLAIN-ENGLISH SENTENCE
THAT SOMEONE PLAYING IN THEIR 3RD LANGUAGE (OR A 70-YEAR-OLD MOM) GETS IN
≤ 2 SECONDS — BACKED BY A LIVE REAL-BOARD DEMO, NEVER A 2-PARAGRAPH WALL OF TEXT.
```

> **The 3rd-Language / Super Smash Bros. Tenet:** Imagine someone playing TrioEvo in their 3rd language. *Super Smash Bros.* teaches every fighter, item, and hazard through unmistakable silhouette, motion, and live demonstration — not paragraphs. In TrioEvo:
> 1. **One sentence on the surface:** Every Armory weapon in `WEAPON_SUMMARIES` is strictly **one crisp plain-English sentence (`<= 125` chars, zero digits/math-soup, zero tutorial trailers like *"stays on your belt forever / never used up"*)**.
> 2. **Live `3×3` real-board visual right beside it:** Show the weapon firing (or zoom onto its real Mark/Piñata/Wanted/Chest badge) on the real `GameBoard` + `Card` via `LiveDemoBoard` / `WeaponDemoClip`.
> 3. **Zero 2-paragraph walls of text:** Never stack `description` + `weaponGuide.tip` as two prose blocks; keep exact numeric formulas concise inside `Details ▾` / `Stats ▾`.
> 4. **Calm, unambiguous visual cues:** Steady (never scan-distracting pulsating) crimson danger frames on deadly traps, clear safe-target cues, and canonical **Orange (`O`) / Blue (`B`) / Purple (`P`)** color labels (never `"Pink"`).

> **Why this skill exists (Dec 5, 2026):** After an exponential scaling pass bolted 3–5 micro-multipliers onto evolutions — turning **Sanctuary Pulse** into `"Gain +0.10×/card over 12 & +0.15×/Overheal; full-HP Parry spends 1♥ to grow +3 & compound ×1.40 Set damage (Ascend: grow +2 & ×1.25)."` and **Immortal Bloom** into `"Gain +0.10×/Max♥; diff-shape Sets 35% add +1 Max♥ (max +4) & +0.15× Set, while Orange shrinks -1 & adds +0.10× (Ascend: ×1.20)."` — Nathan wrote:
>
> *"This description isn't it. It does all these little things. They're uninteresting. It's so hard to parse. This is terrible. One of the goals is to be clear. Easy to read description. You get it on the first read. It does one or two things. Weapon that requires more thought or planning should have MUCH more of a payoff, having tradeoffs is good, look at Sakurai skill for inspiration, my 70 year old mom should be able to parse it, does one or two things, allows for fun builds."*

Companion playbooks: [docs/clarity-lessons.md](../../../docs/clarity-lessons.md) · [balance-analysis](../balance-analysis/SKILL.md) · [sakurai](/Users/nathan/.gemini/config/skills/sakurai/SKILL.md).

---

## 1. Nathan's Handwritten Gold Standard (Study These First)

Whenever you write or rewrite a weapon, evolution, or passive, read Nathan's own handwritten examples first. Notice how **every single one** paints an instant picture on the board, uses everyday English, does **one or two things**, and immediately sparks build ideas.

### 1.1 Handwritten Evolutions (Verbatim from Nathan, Dec 1, 2026)

| Weapon | Evolution | Nathan's Exact Handwritten Design | Why It Works on First Read |
|---|---|---|---|
| **Blast Powder** | *Marked Column* | *"Marked cards blow up their whole column."* | 7 words. One vivid spatial image. Immediately makes you pair Blast + Marks. |
| **Blast Powder** | *Pyro Blast* | *"Explosions have a 50% chance to start fires."* | 8 words. Pure two-node synergy bridge (`Blast → Burn`). Zero filler. |
| **Blast Powder** | *Supernova Core* | *"5% chance to wipe the board when an explosion. That 5% increases by +10% for every all-different number matches you do during the evolution."* | **One bold scaling lever** tied to a real scanning hunt (`1-2-3` Sets → rising Board Wipe odds). |
| **Rally Horn** | *Base scaling* | *"Having an all lightning set for rally horn triggers increases the rally horn damage by +8 for the game."* | Rewards planning your 4th Set to be all Bolts; scales permanently all fight. |
| **Rally Horn** | *Counter Fanfare* | *"If you perfect parry at the same time rally horn is triggered, you double the base damage of a rally for the game. This ends the evolution immediately."* | **Gold-standard exponential design:** one hard, high-focus play → **doubles** for the whole fight! Zero math soup. |
| **Mending Charm** | *Sanctuary Pulse* | *"If you parry while at full health, increase field size by 3 but lose 1 health."* | Crisp `+/-` tradeoff (`+3 cards`, `-1 heart`) gated by an active play (`Parry at full hearts`). |
| **Mending Charm** | *Phoenix Pyre* | *"Every 2nd Set heals +1 heart. Every increased health adds two marks and makes one random row sticky."* | Two tightly linked halves: heal engine → marks (pro) + sticky row (con that becomes a pro with Sticky/Wipe builds!). |
| **Mending Charm** | *Immortal Bloom* | *"Every all differently shaped match has a 30% [chance] to increase your max health by 1. All only red [Orange] matches decrease your field size by 1."* | Pro + Con that unlocks two archetypes (`Max Hearts` AND `Compact Board`). Turning a con into a strength! |
| **Echo Stone** | *Resonance Wave* | *"The echo set will specifically target traps, marks, and holo cards. Each trap defused increases [echo] likelihood by 20%."* | Changes *what* echoes do + one clear permanent scaling loop (`+20%` per trap defused). |
| **Echo Stone** | *Buddy Gem* | *"Echoes specifically will try to unlock other evolutions automatically for you. Each evolution triggered by this increases [echo] likelihood by 10%."* | One memorable team-player job + one clean permanent ramp. |
| **Echo Stone** | *Red Rum* | *"Each set destroyed by an echo is replaced by red [Orange] cards only."* | **Board sculpting in 13 words.** Feeds every Orange weapon/evolution in the game. |
| **Amplifier Coil** | *Overvolt Arc* | *"Any match that triggers Amplifier Coil is replaced by all lightning bolt cards."* | **Board sculpting in 12 words.** Instantly dreams up `Overvolt Arc + Rally Horn`! |
| **Amplifier Coil** | *Harmonic Overload* | *"3× the next match and then end this evolution."* | 9 words. Pure Clair Obscur 1-shot burst tension. |
| **Field Stone** | *Base* | *"Increase the field size by 3."* | Clean, unmistakable base identity. |
| **Field Stone** | *Row by Row* | *"If you match a set across a row, you gain +3 field size."* | Reshapes how your eyes scan the grid (horizontally!) with one clear payoff. |
| **Field Stone** | *Horizon Monolith* | *"Increases the field size by +6 and makes the entire field sticky (have +1 heart on each card)."* | Dramatic board transformation with a massive pro AND massive con — dream combo with Board Wipes! |
| **Piñata** | *Candy Barrage* | *"If you counter while destroying a piñata, then you add piñatas on the entire right column."* | Hard timing + target play → thrilling visual spectacle across a whole column. |
| **Piñata** | *Powder Keg* | *"If you match with two piñatas in it, you wipe the field."* | **Peak planning:** forces you to *hold back* and save two Piñatas for one huge Set! |
| **Piñata** | *Gilded Jackpot* | *"All cards in a 3×3 area around a broken piñata become holographic."* | One explosive spatial transformation. Immediately feeds every Holo payoff. |

### 1.2 Handwritten Base Weapons & Passives (Verbatim from Nathan)

- **Mending Charm (Mom-friendly plain English, Nov 28):** *"Whenever you get a valid match, there's a 15% chance to heal 1 heart. If this triggers when you already have full hearts, you'll gain an Overshield which blocks your next hit."*
- **King Cobra (`Coiled Ambush`, Dec 3):** *"Steadily increases your attack power while waiting (up to 1.5×). After a Set, you must make another Set within 3 seconds or lose 1 heart. A 3rd Set within 3 seconds deals 2×."*
- **Storm Jellyfish (`Voltaic Storm`, Dec 3):** *"Match all Bolts to turn on an extra card feature. If you don't make a Set in 10 seconds (without a hint), lose 1 heart. Match all Bolts again to add a 2nd extra feature and extend the timer."*
- **Card Power vs. Board-Slot Power (Dec 2):** *"Card power goes away once the card is matched or destroyed. Board slot power remains and is applied to each card that is added to that slot."*

### 1.3 Why Nathan's Examples Read So Cleanly
1. **Subject → Action → Payoff in everyday English.** Always `"When X happens, Y happens."` Never algebraic ratios (`+0.10×/card over 12`).
2. **One visual picture on the board.** You immediately *see* a column exploding, a row turning Sticky, a 3×3 glowing Holo, or refills arriving all Bolts.
3. **Zero "and also +0.15× perm mult" trailers.** When an item does something cool, **stop talking**. Do not glue 3 unrelated numeric dribbles onto it.
4. **Simple arithmetic you can do in your head.** Nathan's core combat law: *"Add up all the base points first, then do all the multipliers. It should be easy to reason about."*

---

## 2. The 70-Year-Old Mom Readability Test (HARD GATE)

Every weapon description, evolution tagline, short verb, growth line, scaling passive, and fighter passive MUST pass this test:

> **The Test:** Hand the card to Nathan's 70-year-old mom (smart, plays SET, zero roguelike/RPG vocabulary). She reads it **once** in **≤ 2 seconds**. Can she immediately explain what it does without asking what a single word, symbol, or formula means?

If she pauses, squints, or asks *"wait, what does `compound ×1.40` / `diff-shape` / `/Overheal` / `Ascend:` mean?"* — **FAIL. Rewrite it.**

### 2.1 Banned Math-Soup & Jargon Table

| NEVER Write (Instant Fail) | Write Instead (Mom-Readable Plain English) |
|---|---|
| `compound ×1.40 Set damage` / `×1.15 compounding damage` | `doubles Rally damage for the rest of the fight` · `all future Sets deal +40% more damage (stacks!)` · `each time, your Sets grow ×1.4 stronger for the fight` |
| `diff-shape` / `diffCount` / `Same-#` / `1-varied` / `O/B/P` | `all 3 shapes different` · `different card features` · `same number on all 3 cards` · `1 feature differs` · `Orange, Blue, or Purple` |
| `+0.10×/card over 12` / `+0.10×/Max♥` / `+0.15×/Overheal` / `/10¢` | `+10% Set damage for each extra card past 12` · `extra damage for every Max Heart you have` *(only if it IS the card's 1 core thing!)* |
| `perm` / `mult` / `dmg` / `evo` / `HP` / `1/turn` / `T3` | `for the rest of the fight` / `permanently` · `multiplier` (or `×2`) · `damage` · `evolution` · `hearts` / `health` · `once per Set` |
| `(Ascend: grow +2 & ×1.25)` stuffed into taglines | **Do NOT tack `(Ascend: ...)` onto taglines.** Either let repeat triggers naturally stack the main effect (*"each time..."*) or render repeat-bonus info in one clean UI row outside the tagline. |
| `Overheal` / `Overhealing` | `Healing at full hearts` |
| `points` *(in combat)* / `Trio` / `Charged Card` | `damage` · `Set` · `Card Power` *(temporary on card)* vs. `Board-Slot Power` *(permanent on slot)* |
| `dimension` / `dimensions` / `1D–5D` / `÷4/dim` *(when referring to card traits)* | **BANNED WORD — always write `trait` / `traits` / `1–5 traits` / `÷4 per trait`.** |
| `Unanchored Sets ×0.8` / `Calm Sets ×0.8` / `Plain 3rd tap ×0.8` | `Sets without a Cairn deal 20% less damage` · `Sets outside a Storm deal less damage` · `Ordinary 3rd cards deal less damage` |
| `evo tick at Apex` / `ally evo ignites/Ascends` | `charges your evolutions` · `when another weapon evolves` |
| `14%`, `18%`, `33%`, `49%` *(jagged percentages)* | **Clean `5%` intervals ONLY** (`5%, 10%, 15%, 20%, 25%, 30%, 35%, 50%, 75%, 100%`) |
| `Gain +0.10×/X & +0.15×/Y; do A to get B & C & D` | **Cut to 1–2 bold things.** Never chain 3+ unrelated bonuses with `&` and `;`. |

### 2.2 Copy Length & Punctuation Budget
- **Weapon surface summary (`WEAPON_SUMMARIES`):** **Strictly 1 crisp plain-English sentence (`<= 125` chars, zero digits, zero math symbols, zero `"stays on your belt forever / never used up"` trailer).** Enforced by Jest guardrail!
- **Base weapon `description` (`weaponStats.ts` / `adventureWeapons.ts`):** 1–2 short, punchy plain-English sentences (zero 2-paragraph walls of text, zero `"stays on your belt forever / never used up"` trailer). State automatically-firing weapons clearly (*"Each match has a 20% chance to..."*).
- **Evolution `tagline`:** **1 crisp sentence** (hard CI cap `≤ 155` chars; **target `55–115` chars**). Prefer **zero semicolons** (max 1 only for a tight `Pro; Con` or `Setup; Payoff` pair).
- **Evolution `shortVerb`:** Plain, scannable `≤ 58` chars (no slash-soup like `+0.10×/extra card & +0.15×/Overheal; full-HP Parry ×1.40`).
- **Late-term scaling passive `tagline`:** 1 crisp sentence: `[Clear tradeoff/condition]; [1 bold scaling payoff]` (target `≤ 120` chars).
- **Fighter core passive:** Clear `+` upside and `−` downside in plain English — zero internal variable names (`diffCount`), zero terse math symbols like `+3/×1.12 → +6/×1.22`.
- **In-fight weapon growth (`weaponGrowth.ts`):** 1 simple line (`Every [clear feat]: [1 clear permanent upgrade]`). Never list 4 separate things on one growth line!

---

## 3. The "One or Two Bold Things" Rule (Anti-Kitchen-Sink Law)

The #1 bug that destroys TrioEvo weapon cards is **clause accumulation** — starting with a great 1-sentence idea, then bolting on a trait multiplier (`Orange 1.3×`), a passive per-counter drip (`+0.10×/Max♥`), a second trigger bonus (`+0.15× perm`), and an Ascension rider (`Ascend: ×1.20`) until the card reads like a tax form.

### Hard Clause Limits
| Clause Count | Verdict | Guidance |
|---|---|---|
| **1 bold thing** | **IDEAL** | One memorable rule-bend, board transformation, trait feeder, or exponential ramp. (*"Marked cards blow up their whole column."*, *"Matching 2 Piñatas wipes the board."*) |
| **2 tightly linked things** | **GREAT** | Allowed ONLY when the two halves are **one unified idea**: `Setup → Payoff`, `Pro ↔ Con Tradeoff`, or `Board Twist + Its Own Scaling Lever`. (*"Parrying at full hearts costs 1 heart, grows the board +3, and doubles your growth scaling."*, *"Grow +6 and make the whole board Sticky."*) |
| **3 things** | **BORDERLINE — CUT ONE** | Only permitted if the 3rd piece is a tiny clarifying guard (e.g., *"then ends"* on a 1-shot finisher). Otherwise collapse or cut! |
| **4+ things** | **AUTOMATIC REJECT** | "All these little things." Delete every tiny micro-bonus and concentrate the entire power budget into the 1–2 signature things. |

### Zero Universal Stat-Stick Padding
- **Never** add a flat generic bonus (`+18 burst`, `Orange Sets deal 1.3×`, `Gain +0.10×/X`) just to pad DPS or hit a balance number.
- **Keep straightforward workhorse evolutions rare:** `≤ 10` of 180 evolutions (enforced by `validate:synergies`). The other ~95% must reshape play, sculpt the board, bridge synergies, or run a bold scaling loop.
- **Concentrate power instead of sprinkling crumbs.** One bold `×1.5` or `double for the fight` beats four weak `+0.10×` sprinkles every single time — same math power, 10× more exciting, 10× easier to read!

---

## 4. Thinking & Planning = MUCH Bigger Exponential Payoff ("Big Number Go Up" Done Cleanly)

Nathan wants **BOTH**:
1. **Crystal-clear 1–2 thing descriptions** (70-year-old Mom reads it once and gets it), AND
2. **True exponential "Big Number Go Up!" progression** (~`10%` passive / `20%` base weapons / `20%` base evolutions / `50%` long-term fight scaling), where **harder, higher-planning plays pay off dramatically more** than easy auto-pilot plays.

The mistake was trying to achieve exponential scaling by **gluing `+0.10×` / `+0.15×` / `Ascend ×1.20` onto all 180 evolutions and 60 weapons**. The right way is **Effort-Correlated Clean Levers**:

### 4.1 The 3-Tier Effort-to-Scaling Ladder

| Tier | Player Effort Required | Examples | Allowed Scaling Power | Design Rule |
|---|---|---|---|---|
| **Tier 1: Easy / Auto-Pilot / Utility** | Zero extra planning; fires automatically on normal matching or gives passive safety/space. | *Blast Powder, Field Stone, Mending Charm, Chrono Shard, Life Vessel, Flint Spark, Chaos Shard, Field utility* | **Flat / Modest / Pure Utility.** Zero compounding base-weapon multipliers! | Keep these ultra-clean, welcoming floors and combo enablers. Easy weapons should NEVER outscale planning weapons. |
| **Tier 2: Tactical Hunt / Rhythm / Board Shaping** | Makes you scan for specific cards, spots, colors, shapes, or rhythm beats. | *Piñata, Magnet, War Drum, Mirror Shard, Bounty Poster, Rally Horn, Odd One Out, Link Stone, Echo Stone* | **Strong Steady Scaling** via **ONE** clean escalating lever tied to its own feat. | Every feat you hit visibly upgrades that weapon's own number or adds one clean scaling step for the rest of the fight. |
| **Tier 3: High-Skill / Multi-Turn Planning / Bold Risk** | Demands waiting, holding cards, risky parries, sacrificing hearts/slots/shields, strict sequences, or juggling hazards. | *Counter Fanfare, Powder Keg, Greedy Chest, Long Fuse, Cursed Idol, Decoy, Glass Sword, Horizon Monolith, Sanctuary Pulse, Storm/Viper/Cairn passives* | **DRAMATIC EXPONENTIAL SCALING ("Big Number Go Up!")** — doubling, huge stacking multipliers, or permanent board-wide transformation! | Earn the right to go nuclear! Deliver exponential power through **ONE bold, unmistakable lever** — never 4 tiny stacked multipliers. |

### 4.2 Five Clean Exponential Patterns (Zero Math Soup!)
Use these 5 proven patterns to make hard evolutions & passives scale exponentially in **one mom-readable sentence**:

1. **The Clean Doubler (1-Shot or Milestone):**
   *"Perfect Parrying on a Rally doubles Rally damage for the rest of the fight, then ends."* (1st trigger = `2×`, 2nd = `4×`, 3rd = `8×` — pure exponential drama in 16 plain words!)
2. **One Escalating Fight-Long Stack:**
   *"Matching 2 Piñatas in one Set wipes the whole board and boosts all future Sets by +50% for the rest of the fight."* (Stacks multiplicatively under the hood, reads cleanly on first glance!)
3. **Permanent Board-Engine Snowball:**
   *"Matching a Set across one horizontal row grows the board by +3 cards and adds +3 permanent power to every slot in that row."* (Every card dealt into that row inherits permanent power that multiplies with every Set!)
4. **Permanent Chance / Trigger Escalation:**
   *"Echoes target traps, Marks, and Holo cards first — and every trap cleared permanently adds +20% Echo chance."* (Turns Echoes into a runaway chain engine in one sentence!)
5. **Bold Sacrifice → Huge Multiplier:**
   *"Parrying at full hearts costs 1 heart, adds 3 cards to the board, and makes all your future Sets deal +50% more damage."* (You feel the cost AND the massive exponential thrill — only 2 linked clauses!)

> **Rule of Thumb for Exponential Evolutions:**
> - **Utility / Board-Sculpting evolutions** (like *Red Rum*, *Overvolt Arc*, *Gilded Jackpot*, *Marked Column*) create exponential power **through synergy combos** with other weapons! They do NOT need a fake `+0.15× perm` tax glued onto them; if they scale, give them **one** clean boost tied to their exact mechanic (e.g., *Overvolt Arc* refills Bolts AND lets Bolt Sets grow stronger — or simply stays a pure, ultra-clean Bolt feeder that supercharges *Rally Horn*!).
> - **Scaling evolutions** (especially Tier 2–3 hard conditions) get **ONE big scaling lever** (`×1.4`, `×1.5`, or `×2` on a real feat), not three `+0.10×` crumbs.
> - **Permanent evolutions in fights:** Remember Nathan's rule on how `WeaponExplainer.tsx` displays them — **never show a fake `26s`/`28s` countdown timer badge on a permanent evolution!** If an evolution stays active for the fight, show `Permanent` (or `Until end of fight`) and omit duration clutter.

---

## 5. Tradeoffs, Build-Arounds & Canonical Synergies (Arena-Roguelike + Hades + Clair Obscur)

### 5.1 `+/-` Tradeoffs That Turn Cons Into Builds
Nathan repeatedly highlighted this as his favorite part of roguelike build-craft:
> *"I like the pros and cons. And the cons to decrease your field size should also have synergies around it. Turning a con into a strength is so fun."*

- **Great drawbacks are active levers, not boring stat taxes:**
  - Shrinking the board toward `6` cards (`Immortal Bloom`) → enables Compact Board payoffs!
  - Making the entire board **Sticky** (`Horizon Monolith`) or a row Sticky (`Phoenix Pyre`) → obstacle alone, nuclear combo with **Board Wipe** or Sticky-shatter payoffs!
  - Spending **1 heart** (`Sanctuary Pulse`), **1 Max Heart** (`Devil's Bargain` / `Nine Scars`), **Overshields**, or **Clock Time** → feeds low-HP / `Scrappy` / `Grudge` / anti-stat builds!
  - Turning **Shading ON** manually → harder 4-trait scanning, massive damage multiplier!
- **Late-Term Scaling Passives (3 per fighter, pick 1 mid/late run):**
  - Discovered mid-run (Act 2 Boss in Summit; mutually exclusive skill-tree picks in Adventure — **never** forced up-front as a confusing "Scaling Stance").
  - Every scaling passive MUST have **1 clear `+/-` drawback + 1 bold exponential scaling engine** in plain English.

### 5.2 Board Sculpting & Cross-Weapon Contraptions
The best TrioEvo builds feel like assembling a Rube Goldberg machine out of simple, readable parts:
- **Board Sculpting (Trait Feeders):** *Overvolt Arc* (refills all Bolts) → feeds *Rally Horn* (all-Bolt Rally adds `+8` permanent Rally damage) → *Counter Fanfare* (Perfect Parry on Rally **doubles** Rally damage for the fight!).
- **Obstacle + Detonator:** *Horizon Monolith* (`+6` cards, whole board Sticky) → *Powder Keg* (match 2 Piñatas → **Board Wipe** shatters every Sticky card at once!).
- **Eco Loop:** *Red Rum* (Echoes refill all Orange) → *Immortal Bloom* (all-Orange shrinks board to 6 cards) → Compact-Board nukes!

### 5.3 Canonical Vocabulary & 30-Node Synergy Graph Rules (Zero One-Offs)
Always plug into TrioEvo' unified mechanics (`docs/build-and-evolution-philosophy.md` §4 & §6) — never invent parallel one-offs:
- **Mark:** Magnet, Wanted Poster, Piñata (`Mark + Sticky`), Greedy Chest, Hot Potato, lifted Cursed Idol — all count as Marks.
- **Echo Set:** Every auto-matched Set (`Echo Stone`, `Chain Reaction`, Axolotl's `Big Scoop`, etc.). Counts as a full Set for on-Set rules; primed `nextSetMultiplier` & `"every Nth Set"` reserve themselves for manual Sets.
- **Sticky:** Multi-hit cards (`health >= 2`). Normal blasts chip 1 hit; full **Board Wipes** shatter all Sticky cards immediately.
- **Card Power vs. Board-Slot Power:** **Card Power** = temporary bonus on a card (gone when matched/destroyed). **Board-Slot Power** = permanent bonus on a board spot (stays on every new card dealt there).
- **Overshield (`Shield`):** Blocks **any 1 heart loss**.
- **Retired mechanics (NEVER reintroduce):** Graces (removed completely), Auto-hints on weapons/passives, XP, Arcana, universal evolution stat chassis, jagged non-5% odds.
- **CI Synergy Graph Floor (`npm run validate:synergies`):** Every one of the **30 granular nodes** must keep `≥ 8` bridging weapons/evolutions, `≥ 6` distinct base weapons, `≥ 4` enablers, `≥ 4` payoffs, and `≥ 2` anti/tradeoff edges — and every declared synergy tag must truthfully match live runtime rules (`synergyAudit.ts`). **When simplifying a cluttered evolution, preserve its core synergy bridge(s) while cutting the noise!**

---

## 6. Masahiro Sakurai's Principles for TrioEvo Weapons

Every weapon, evolution, and passive should pass Sakurai's core lenses:

1. **Risk and Reward Close Together (Ep. #006 & #236 *"How Good Was That Action?"*):**
   Audit every payoff by asking *"Did the player really do something THAT good to earn this?"* Auto-firing procs shouldn't hand out giant multipliers; pulling off a risky Parry, holding 2 Piñatas, waiting on a hot Fuse, or playing with 1 heart left SHOULD feel explosively rewarding.
2. **Tension and Release (Ep. #009 *"Squeeze Tight, Then Release"*):**
   Great weapons create rising tension (*Greedy Chest* fattening each Set, *Long Fuse* ticking toward its last 5 seconds, *Glass Sword* risking a shatter, *Powder Keg* waiting for two Piñatas) followed by an unmistakable release!
3. **Opposite Qualities Create Excitement (Ep. #065 *"Flight Only Feels Good If You Can Fall"* & Ep. #133):**
   Speed feels thrilling because slowing down breaks your streak; growing a huge board feels wild because shrinking to 6 cards exists; making cards Sticky feels tactile because Board Wipes shatter them all at once. Pair every major strength with a clear drawback.
4. **Average Equals Mediocre (Ep. #245 *"Amplify Strengths—and Weaknesses Too"*):**
   Never sand off a weapon's sharp peaks or bolt the same generic `+0.10×` scaling onto every card. When tuning balance, keep each weapon's signature payoff bold and adjust secondary knobs (charge count, cooldown, cap, risk cost).
5. **One-Sentence Sharpness (Sakurai §1):**
   Sharpen every weapon and evolution until its identity fits in **one plain sentence**. If it takes a paragraph to explain, the design isn't sharp yet.
6. **Allow Clever Combos Within the Rules (Ep. #048 *"Allowing Cheap Tricks and Exploits"*):**
   When a player discovers an absurd 3-weapon contraption (*Overvolt Arc + Rally Horn + Counter Fanfare*), celebrate it! Only block literal infinite loops (`MAX_ECHOES_PER_ACTION`, `hintUsedThisSet`).
7. **Zero Jargon & Self-Evident Clarity (Ep. #227, #238, #254):**
   Never assume players share developer mental models. Handicap yourself into a fresh newcomer's shoes — plain words beat clever shorthand every time.

---

## 7. Concrete Before / After Rewrite Patterns (Real TrioEvo Offenders)

Use these **10 real transformations** as direct templates when auditing and rewriting weapons, evolutions, growth tracks, and passives.

### Pattern 1 — Sanctuary Pulse *(Mending Charm Evolution — Nathan's Screenshot #1)*
- **BAD (4+ things, slash-soup, jargon):**
  `"Gain +0.10×/card over 12 & +0.15×/Overheal; full-HP Parry spends 1♥ to grow +3 & compound ×1.40 Set damage (Ascend: grow +2 & ×1.25)."`
  *Why it fails:* 5 separate clauses, slash-math (`+0.10×/card over 12`), `"Overheal"`, `"compound ×1.40"`, and an `(Ascend: ...)` trailer. Unparseable on first read.
- **GOOD (2 tightly linked things, Mom-readable, still exponential!):**
  `"Parrying at full hearts costs 1 heart, adds 3 cards to the board, and boosts all future Sets by ×1.4 for the rest of the fight."`
  *Why it wins:* Exact spirit of Nathan's handwritten design (`Parry at full hearts → -1 heart, +3 board`) + ONE bold exponential payoff for pulling off a risky full-heart Parry! Preserves `parries`, `vitality` (anti), and `field_size` (enabler) bridges.

### Pattern 2 — Immortal Bloom *(Mending Charm Evolution — Nathan's Screenshot #2)*
- **BAD (4+ things, abbreviations, stacked drips):**
  `"Gain +0.10×/Max♥; diff-shape Sets 35% add +1 Max♥ (max +4) & +0.15× Set, while Orange shrinks -1 & adds +0.10× (Ascend: ×1.20)."`
  *Why it fails:* `diff-shape`, `/Max♥`, three separate tiny multipliers (`+0.10×`, `+0.15×`, `+0.10×`), parenthetical cap + Ascend clutter.
- **GOOD (Pro ↔ Con pair, crisp & scalable):**
  `"Sets with 3 different shapes have a 35% chance to add +1 Max Heart (and +20% Set damage per Max Heart); all-Orange Sets shrink the board by 1 card."`
  *(Or even cleaner if paired with Max-Heart payoffs:)*
  `"Sets with 3 different shapes have a 35% chance to grant +1 Max Heart and +25% future Set damage; all-Orange Sets shrink the board by 1 card."`
  *Why it wins:* Nathan's exact Pro/Con heart + ONE clean scaling payoff, zero abbreviations, preserves `max_hearts`, `color_orange`, and `field_size` (anti) bridges!

### Pattern 3 — Horizon Monolith *(Field Stone Evolution — Bloated by Scaling Pass)*
- **BAD (4 clauses + Ascend):**
  `"Grow +6 & make whole board Sticky; gain +0.15×/Sticky on board, and every 3 Sticky broken compound ×1.25 Set (Ascend: Sticky 3 & ×1.25)."`
- **GOOD (1 bold transformation + 1 clean payoff, 1 sentence):**
  `"Add 6 cards and make the whole board Sticky; every 3 Sticky cards you clear boost all future Sets by ×1.3 for the rest of the fight."`
  *Why it wins:* Immediately paints the giant Sticky board AND rewards clearing it (especially with a Board Wipe!) via one clean exponential lever in a single `validate:synergies`-legal sentence.

### Pattern 4 — Row by Row *(Field Stone Evolution — Bloated by Scaling Pass)*
- **BAD (5 things crammed together):**
  `"Same-row Sets deal 1.35×, grow +3, add +2 perm row Slot Power & +0.20× perm Slot/Set mult (Ascend: ×1.35 all Slot Power)."`
- **GOOD (1 clear spatial hunt + 1 strong snowball):**
  `"Matching a Set across one horizontal row adds 3 cards to the board and permanently gives every spot in that row +3 Board-Slot Power."`
  *Why it wins:* Zero jargon, teaches you how to scan (horizontally!), scales permanently all fight through Board-Slot Power.

### Pattern 5 — Powder Keg *(Piñata Evolution — Bloated by Scaling Pass)*
- **BAD (4 unrelated clauses):**
  `"Circle Sets deal 1.25× & hang 1 Piñata; matching 2+ Piñatas Wipes the Board and permanently compounds ×1.40 Set & Mark damage (Ascend: ×1.20)."`
  *Why it fails:* Random `Circle Sets 1.25×` glued onto an iconic Piñata combo just to pad tags/stats!
- **GOOD (1 unforgettable planning play + 1 dramatic exponential payoff):**
  `"Matching 2 Piñatas in the same Set wipes the whole board and boosts all future Sets by ×1.5 for the rest of the fight."`
  *(If Circle synergy bridge is needed, make it a clean 2-part setup: `"All-Circle Sets hang a Piñata; matching 2 Piñatas in one Set wipes the whole board and boosts future Sets by ×1.5."`)*
  *Why it wins:* Pure planning tension (*save two Piñatas!*), explosive Board Wipe + huge exponential payoff!

### Pattern 6 — Supernova Core *(Blast Powder Evolution — Nathan's Handwritten Scaling)*
- **BAD (math-soup):**
  `"Explosions gain 5% Wipe (+10% & +0.15× perm mult per 1-2-3 Set); Wipes compound ×1.20 Set & ×1.15 Blast damage (Ascend: ×1.20)."`
- **GOOD (Nathan's clean scaling + 1 bold Wipe payoff, 1 sentence):**
  `"Blasts start with a 5% chance to wipe the board (+10% per 1-2-3 Set), and each Board Wipe boosts all future Sets by ×1.35."`
  *Why it wins:* Plain English, single sentence, rewards hunting `1-2-3` Sets, and turns repeated Board Wipes into exponential fireworks!

### Pattern 7 — Counter Fanfare *(Rally Horn Evolution — 1-Shot Exponential Finisher)*
- **BAD (redundant double multiplier):**
  `"Perfect Parrying on a Rally permanently doubles Rally damage and compounds ×1.50 Set damage for the fight, then ends."`
- **GOOD (Nathan's pure 1-shot exponential masterpiece):**
  `"Perfect Parrying on a Rally doubles your Rally damage for the rest of the fight, then this evolution ends."`
  *Why it wins:* Doubling Rally (`2× → 4× → 8×`) IS already exponential! Adding a second `×1.50` muddied the purity of the coolest 1-shot in the game.

### Pattern 8 — Kintsugi Blade *(Glass Sword Evolution — 5-Clause Kitchen Sink)*
- **BAD (5 unrelated bonuses + jargon):**
  `"Gain ×1.25 & Holo 2; every Reforge adds +10 perm Glass dmg, Holos 2, +50% Parry window & compounds ×1.35 Set damage (Ascend: ×1.25 & Holo 2)."`
- **GOOD (1 poetic mechanic — broken sword returns exponentially stronger!):**
  `"When Glass Sword shatters and comes back, turn 2 cards Holo and boost all future Sets by ×1.4 for the rest of the fight."`
  *Why it wins:* Captures the actual *Kintsugi* fantasy (gold-repaired cracks!) in one mom-readable sentence with real risk/reward exponential scaling.

### Pattern 9 — Chromatic Ladder *(Prism Frog Core Passive — Dev Jargon Fix)*
- **BAD (leaks internal variable `diffCount` & terse shorthand):**
  `"+ Climbing strictly higher diffCount scales +3/×1.12 → +6/×1.22 (+1 evo tick at Apex). − Matching the SAME diffCount back-to-back deals ×0.75 & resets!"`
- **GOOD (plain English, instant comprehension):**
  `"+ Make Sets with more differing features in a row (1 → 2 → 3+) for bigger damage and evolution charge. − Repeating the same number of differences twice in a row deals 25% less damage and resets."`
  *Why it wins:* Zero `diffCount`, zero `+3/×1.12 → +6/×1.22`, zero `evo tick at Apex`. Every word is ordinary English!

### Pattern 10 — Catnip Detonator *(Orange Tabby Late-Term Scaling Passive)*
- **BAD (cluttered multi-clause math):**
  `"Sets after a quiet Set (0 extra cards broken) deal ×0.85; every 6 broken cards gives ×1.15 Set damage (stacks) & +2 Board-Slot Power."`
- **GOOD (1 crisp `+/-` tradeoff + 1 bold exponential engine):**
  `"Sets that don't blow up extra cards deal less damage, but every 6 extra cards you destroy makes all future Sets ×1.2 stronger for the fight."`
  *Why it wins:* Instant `−` / `+` rhythm; one clean scaling lever instead of juggling `×1.15` AND `+2 Board-Slot Power` on the same trigger.

---

## 8. Card UI Presentation Rules (`WeaponExplainer.tsx`)

Even crisp copy feels exhausting if the card chrome piles up badges and fake timers:
1. **No duration badges on permanent evolutions:** If an evolution stays active for the rest of the fight (not timed), NEVER display a stale `26s`/`28s` clock pill next to it. Show `Rest of fight` (or `1-Shot` for finishers) only where helpful.
2. **Keep the closed weapon card scannable in 2 seconds:** Avatar + Name/Lv + Plain 1–2 sentence description + clean Synergy chips + 1-line equipped evolution summary.
3. **Never bury the core idea under stacked micro-sections:** If a weapon has in-fight growth, show ONE short plain line (*"Every Piñata you crack: future Piñatas hit harder for the rest of the fight"*), not a multi-bullet formula block (`+3 Mirror damage, +1 extra permanent Board-Slot Power per reuse, +1 memory (up to 3), and ×1.15 compounding damage`).
4. **Always match live engine math (`clarity-lessons.md`):** Never lie or approximate numbers; keep all displayed percentages on clean `5%` intervals and all combat copy saying `damage` (never `points`).

---

## 9. Hard Author & Verifier Checklist (PASS / FAIL Gate)

Run every single weapon, evolution, growth track, scaling passive, and fighter passive through all 8 checks before shipping:

- [ ] **1. 70-Year-Old Mom First-Read Pass:** Read it aloud once. Zero squinting, zero rereading, zero questions about any word or symbol. Understood in **≤ 2 seconds**.
- [ ] **2. One or Two Bold Things Only:** Strictly **1 core thing** or **2 tightly linked halves** (`Setup → Payoff` or `Pro ↔ Con`). Zero 4-clause kitchen sinks; zero universal stat-stick padding.
- [ ] **3. Zero Banned Jargon / Math Soup:** Zero `compound`, `compounding`, `perm`, `mult`, `dmg`, `evo`, `diff-shape`, `diffCount`, `Same-#`, `O/B/P`, `/Max♥`, `/Overheal`, `/card over 12`, `/10¢`, `(Ascend: ...)`, `Overheal`, `points` (in combat), `Trio`, `Charged Card`, or `dimension`/`dimensions`/`dim` (always use `trait`/`traits`).
- [ ] **4. Effort Matches Exponential Payoff:** Easy auto-pilot items stay simple & modest; high-thought / planning / risky items get **ONE bold, unmistakable exponential scaling lever** (never 4 tiny `+0.10×` sprinkles).
- [ ] **5. Real Tradeoffs & Build Inspiration:** After reading it, can you immediately imagine at least one fun combo with another weapon or fighter? Are drawbacks meaningful and convertible into builds?
- [ ] **6. Sakurai Sharpness & Honesty:** Fits in one sharp sentence (`tagline <= 155` chars, target `55–115`; `shortVerb <= 58` chars), percentages are clean `5%` intervals, and copy matches actual engine math 100%.
- [ ] **7. Canonical Keywords & 30-Node Synergy Integrity:** Uses only canonical keywords (`Mark`, `Echo Set`, `Sticky`, `Card Power`, `Board-Slot Power`, `Overshield`, `Board Wipe`, `Parry`, `Stagger`, `Shading`, `Links`, `Holo`), and `npm run validate:synergies` passes all 30 node floors (`≥ 8` bridges, `≥ 6` base weapons, `≥ 4` enablers, `≥ 4` payoffs, `≥ 2` anti, `≤ 10` workhorses).
- [ ] **8. Balance Era & Verification Gates:** Any mechanical weapon/evolution/passive rewrite records a Balance Era (`npm run balance:era:record`), runs the balance loop (`balance:report`, `balance:gauntlet`, `balance:power`), and passes `npm run verify:guardrails && npm run test:fast`.

---

## 10. Continuous In-App Feedback Loop & Learned Taste Log

Players (and Nathan on his phone via **Settings → Feedback** or by **long-pressing any weapon, evolution, passive, or fighter in-game**) submit structured ratings (`love` / `ok` / `needs_work` / `delete`), quick tags, free-form notes, exact `copySnapshot` text, and live fight context straight into `SocialHub` SQLite (`workers/coop-room/src/socialHub.ts`).

### How Every Future Agent Uses This Loop
1. **Pull open feedback first** whenever iterating on weapons, evolutions, passives, fighters, or balance:
   ```bash
   npm run feedback:pull -- --status open
   # Filter to Nathan's notes, cut candidates, or a single category:
   npm run feedback:pull -- --author Nathan --status open
   npm run feedback:pull -- --verdict delete --status all
   ```
   The CLI automatically compares each entry's `copySnapshot` against the current repo copy and flags `[CHANGED IN REPO]` if the text was already rewritten.
2. **Act & Resolve back to the phone UI:** Once a requested change is implemented and shipped in version `0.1.Y`, mark each addressed item so it lights up under **Fixed (Re-check)** on Nathan's phone:
   ```bash
   npm run feedback:resolve -- --id <feedbackId> --version 0.1.Y --reply "<1-line summary of what changed>"
   ```
3. **Distill recurring taste patterns below:** Whenever 2+ ratings or free-form notes reveal a broader taste principle (e.g., a mechanic family Nathan repeatedly loves, hates, or cuts), append a concise dated bullet to the **Learned Taste Log** below so every future session adapts automatically.

### Learned Taste Log
- **2026-12-05 (Baseline from Jetski chats & Mom clarity audit):**
  - *Loves:* Bold single-lever exponential payoffs tied to planning/skill (*Sanctuary Pulse*, *Counter Fanfare*, *Row by Row*, *Horizon Monolith*, *Candy Barrage*, *Buddy Gem*, *Marked Column*); tactile `+/-` tradeoffs that create real build tension; instant 1st-read clarity.
  - *Dislikes / Cut Triggers:* 4–5 clause kitchen sinks stacking unrelated micro-bonuses (`+0.10×/card over 12 & +0.15×/Overheal ...`); fake duration clocks (`26s`/`28s`) on permanent evolutions; math-soup shorthand (`compound`, `perm`, `mult`, `dmg`, `diffCount`, `(Ascend: ...)`); flat stat-stick passives with no build story.
- **2026-12-05 (Feedback Sweep #1 — 7 base weapon notes):**
  - *Loves:* Ultra-clean 1-line utility cards (*Field Stone* `+3 starting board size`); crisp instant-burst identity (*Blast Powder*); resource-hoard-vs-spend tradeoffs; and earned pattern-streak proc scaling on utility weapons (*Growth Seed* `3` all-Circle Sets in a row → `+10%` board-growth chance).
  - *Dislikes / Cut Triggers:* Identical damage/coin stats across two offensive base weapons (*Flint Spark* must feel mechanically distinct from *Blast Powder* via spreading chain fire + permanent scorched Board-Slot Power); guaranteed wave healing over percent-chance healing (`10%` is the right baseline for powerful heal effects like *Life Vessel*); tiny flat `5%` proc rates with no way to scale them up during a short fight.
- **2026-12-12 (Grace mechanic cut):**
  - *Dislikes / Cut Triggers:* Grace (1-trait near-miss forgiveness) felt unfun and redundant with Overshields — cut entirely along with its 4 dedicated Armory weapons and synergy node. Never reintroduce Grace.
