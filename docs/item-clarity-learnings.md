# TrioEvo Item Clarity & Truthfulness — Permanent Playbook & Living Learnings

> **Purpose:** Canonical shared ruleset and deduplicated engineering playbook for TrioEvo's item copy, `?` info modal explanations, card/board marks, live engine demos, terminology enforcement, and UI inspection surfaces.
>
> **Maintainer:** `integrator` (updated after every audit, fix, and visual-QA round).
>
> **Architecture Baseline (`v0.1.535` @ `e0d375b8`):** `wt/item-clarity` was cleanly re-rooted onto `origin/main` after two major upstream releases:
> - **`v0.1.534` (`aa9f5506` — Calm Fight Top):** Rebuilt `LabFightHud.tsx` & `LabHeroTell.tsx`, moved gear/stat pills out of the top bar, and added `LabFightBar.tsx`, `LabPausePage.tsx`, `LabHearts.tsx`, `CardBack.tsx`, and `foeNow.ts`.
> - **`v0.1.535` (`e0d375b8` — Lv 1–5 Weapon Upgrades & 30 Promoted Relics):** Deleted `src/lab/unions.ts` (Self-Fuse / Cross-Fuse / Buy & Fuse removed), introduced `src/lab/weaponUpgrades.ts` (in-place Lv 1→5 upgrades across 36 weapons × Base/Evo A/Evo B with inline `old → new` bullet diffs), and promoted all 30 Cross-Unions into standalone Relics (`relic:union-*`, 154 Relics total with unique NB3 WebP art in `src/lab/itemArt.ts`).
> - Pre-`v0.1.534` Rounds 1–6 + balance-fixed work is preserved on read-only reference branch `wt/item-clarity-v533` (`5b841cf2`); obsolete union-fusing and old-top-belt hunks are **not** ported, while all promoted `relic:union-*`, weapon/evo/relic/craft/dare/hero truth, terminology, visual mark, real-board demo, and `?` Info UI fixes are ported cleanly onto `v0.1.535`.

---

## Core Rules (Non-Negotiable)

### Rule 1: Terminology — Zero `"Set"` / `"Sets"` in Player-Facing Text
- **NEVER** use the word `"set"` or `"sets"` (any casing) in any text shown to the player (trademark risk).
- **ALWAYS** use `"match"` / `"matches"` instead (preserving natural grammar and casing: e.g., `"Not a Match!"`, `"Find a Match"`, `"Make a Match of 3 bolts"`, `"Fast Match"`, `"Every 3rd Match"`).
- Also enforce TrioEvo's existing player vocabulary:
  - Card colors are **Orange, Blue, Purple** — never `"Pink"`.
  - Card attributes are **traits** (`trait` / `traits`) — never `"dimension"`, `"dimensions"`, `"1D–5D"`, or `"/dim"`.
  - Attack output is **damage** — never `"points"`.
  - A 3-card valid play is a **Match** — never `"Set"` or `"Trio"`.
  - Avoid raw/banned terms like `"Overheal"`, `"PERM"`, `"World Shift"`, or internal identifiers in player copy.
- **Enforcement:** Permanently enforced by `trioevo-copy/no-set-term` (`scripts/eslint-plugin-trioevo-copy.js`, `eslint.config.js`) + `npm run validate:terminology` (`scripts/validate-terminology.ts`, wired into `npm run verify:guardrails`) + `__tests__/eslintCopyPlugin.test.ts` with **zero permanent exemptions** for player-facing files.

### Rule 2: Engine Truth — 100% Fidelity to Live Engine Code
- Every card bullet (`src/lab/itemBullets.ts`), catalog summary (`src/lab/catalog.ts`), and `?` info explanation (`src/lab/itemHow.ts`) **MUST** match the live engine (`src/lab/engine.ts`, `deckEngine.ts`, `unions.ts`, `bigBrainEngine.ts`, `enemyEngine.ts`, `prices.ts`, `heroRules.ts`) 100%.
- Covers **every** item kind: base weapons, **both** evolved branches (`:A`, `:B`), cross-unions & self-unions (`union:<id>`), relics (including Big-Brain, Orchard, and Signature relics), shop crafts (`craft:<id>`), Crimson Dares (`dare:<id>`), and all 15 playable heroes (`hero:<fighter>`).
- Verify exact conditions, caps, probabilities, execution order, prerequisites, and downsides (`prices.ts` / red lines). When engine and copy disagree, explicitly record whether the copy drifted or the engine has a bug before fixing.

### Rule 3: Newcomer Clarity — Crisp Cards, Crystal-Clear Info Modal
- **Item cards (`LabItemCard.tsx` / `src/lab/itemBullets.ts`):** Crisp and scannable — **<= 2 good lines and <= 1 bad (red) line**, plain everyday English, `<= 36` chars/bullet, clean `5%` intervals, zero math-soup.
- **`?` Info modal (`LabItemExplain.tsx` / `src/lab/itemHow.ts`):** Clarity beats terseness. Someone who has **never played before** (or is reading in their 3rd language) must immediately grasp:
  1. **What to look for / what you do** (trigger condition & where to look on the board/card).
  2. **What happens when it fires** (concrete effect, payoff, or board change).
  3. **Any price, downside, or prerequisite** (e.g., costs a max heart, needs a Fire/Blast/Laser/Link/Mark weapon, resets on a wrong pick, or waives a base penalty on evolution).
- **Zero unexplained jargon:** Every special game word in `bullets`, `itemHow`, Union `halves`, or Hero guides must be detected and explained accurately in the glossary (`LabBullets.tsx` / `LabItemExplain.tsx`).
- Avoid duplicating tuned numbers in `itemHow.ts` that already stand on the card above it unless essential to comprehension.

### Rule 4: Visual Marks on Cards & Board — One Picture, One Name
- Everything an item puts onto a card or a board spot (materials, stamps, holo, wild/wildMask, marked/target, sticky charges, piñata/bounty, orchard kinds & stacks, golden ball, twins, bonus coins, replay/retrigger, mirror splitter, links/connections, slotPower, boardSlotStamps, hot/again/used/best spots, oiled slots, hidden chest, traps/dares) **MUST** be visibly drawn on the real `Card` / `GameBoard` / `LabBoard` / `LabChainOverlay`.
- The mark's icon, color, and name in `src/components/cardMarks.ts` must agree with the item card (`catalog.ts` / `itemBullets.ts`), live fight board (`Card.tsx` / `GameBoard.tsx`), and demo intro badge (`LabItemDemo.tsx`).
- Marks must stay legible at both fight scale and compact `LabItemDemo` scale with zero z-index occlusion or collision between unrelated mechanics.

### Rule 5: Real-Board Demos — Truthful, Specific, Narrated
- `src/lab/itemScene.ts` + `src/lab/LabItemDemo.tsx` **MUST** run the real engine (`resolveLabMatch` / `startLabFloor`) on the real `LabBoard` — never fake or hand-drawn boards.
- **Specificity required:** Evolution (`:A`/`:B`) demos must demonstrate the evolution's own upgraded effect; Union (`union:<id>`) demos must actually equip and fire the union's fused ability (not merely one parent).
- **Diff-driven `after` narration (`sayAfter`):** Never default to `"New cards come in."` when the item's signature effect is visible on the `after` board (Links, Paint, Clones, Marks, Sticky, Growing, Bingo dots, Spot Power, Board resize, etc.).
- **Coverage:** Every item with a visible board/combat effect — including board-size/sculpting items, orchard boosters, hidden-chest/elite relics, crafts, Crimson Dares (`dare:*`), and Heroes — gets a real-engine demo; only purely shop-only / between-floor / meta-only items stay words-only.
- **Clean beat copy (`sayBeat`):** Zero raw engine shorthand, zero `"Set"`/`"Sets"`, zero leaked item names or raw `→` fragments.

### Rule 6: UI Entry Points & Edge Cases — Inspectable Everywhere, Zero Accidents
- The `?` info trigger (`LabItemExplain.tsx` via `useItemExplain`) must work cleanly across **every** surface: Shop (normal/first/spotlight/locked/sold/free/crafts/dares/Auto-Buy Ledger), Treasure Chest (every reward kind + `branch`/`parts`), Evolution Modal (`A`/`B` + base weapon), Build Drawer (hero, weapons, evos, unions, every relic, fuse previews, damage steps), Fight HUD (weapons belt, relics bar, inspect banner, hero passive), Win Rewards, Win/End Screens, Board Forge Modal, Setup Screen / Hero Card, and `/dev/items`.
- Tapping `?` must **never** accidentally buy, claim, fuse, evolve, or dismiss the underlying modal; must handle rapid switching, backdrop/Escape/Android back cleanly; and must fit with zero clipping across `375×667`, `667×375` landscape, `390×844`, `1280×800`, and `textScale > 1`.

---

## Diagnostic & Verification Tooling

- **Read-only item audit dumper:** `/Users/nathan/.gemini/antigravity/brain/94c3a542-446e-4789-86c3-5450d2f5827b/scratch/dump-item-audit.ts`
  - Examples: `--refs weapon:blast-powder,relic:hot-spot` | `--slice 1/5 --offset 0 --limit 10` | `--json`
- **Scene generator:** `npm run scenes:write` (`scripts/write-item-scenes.ts`)
- **Terminology check:** `npm run validate:terminology`
- **Full local gates:** `npm run verify:guardrails && npm run test:fast`

---

## Discovered Pitfalls by Round

### Round 1 — Comprehensive 7-Dimension Audit & Infrastructure Synthesis
*(Consolidated from `@term-linter` #31, `@surface-fixer` #45, and full 302-ref read-only audits `@audit-1` #44, `@audit-2` #49, `@audit-3` #43, `@audit-4` #50, `@audit-5` #47.)*

#### 1. Terminology & Copy Linting (`#31`, `#43`, `#49`)
1. **Pluralization trap (`Match` → `Matches`, never `Matchs`):** Generic `+ 's'` pluralizers (`crewStory.ts`, `LabFightHud.tsx`) break on `"Match"`; always pass explicit `'Matches'` / `'es'`.
2. **Character-budget squeeze (+2/+3 chars):** Tight budgets (`itemBullets.ts` `<= 36` chars, `foeSays.ts` `<= 50`, `demo.ts`/`setLesson.ts` `<= 62`) can overflow after `Set` → `Match` (e.g., `PRICED_SETS.rushed` hits 38 chars → use `"under 4s"`). Avoid awkward `"Match ... Matches"` repetition.
3. **Eliminate verb idioms (`set off`, `All set`, `Not set yet`, `Set Your Username`):** Rewording these (including `proximity-mine:A`'s `"set each other off"`) lets `trioevo-copy/no-set-term` enforce strict `\bsets?\b` with zero fragile verb loopholes.
4. **ESLint AST gotcha:** Never skip `TSAsExpression` / `TSSatisfiesExpression` when ignoring TS type nodes, or `'Nice Set!' as const` bypasses linting.
5. **Balance fingerprints on copy-only edits:** Editing copy inside watched files (`engine.ts`, `catalog.ts`, `heroRules.ts`, `difficulty.ts`, `deckEngine.ts`, `enemyEngine.ts`) triggers `balanceFingerprints.ts`; refresh with `npm run balance:era:record -- --init-fingerprints` for pure copy changes, or record a real Balance Era when mechanics/numbers change.

#### 2. Engine Truth, Attribution & State Hygiene (`#43`, `#44`, `#47`, `#49`, `#50`)
1. **Anonymous proc counters kill Damage Story & demos:** Weapons, evolutions, relics, and unions that increment anonymous `freeBlasts` / `freeLasers` / `freeRicochets` / `extraEchoesThisSet` drop `sourceRefOverride`, attributing hits to `'board'` and stripping consequence beats (`magnet:A/B`, `snowball:A`, `rally-horn:A/B`, `war-drum:A/B`, `aegis-ward:B`, `crossbow-sight:B`, `prism-compass:B`, `sticky-shrapnel`, `holo-fuse`, `arc-conductor`, `mirror-echo`, `#95/#97/#103/#108/#115/#120/#123`). Always pass explicit `sourceRefOverride` (and emit `union:<id>` instead of `weapon:<parentA>` for union procs).
2. **`story.ts` `giverOf` / `GIVERS` false credit:** Unconditional `GIVERS` credit 0%-contribution items (`copper-coil`/`prism-shard`/`bouncer-pin`/`cramped-dynamite` fire; threshold relics `powder-purse`/`coin-beam`/`gilded-ember` below `60¢`, `golden-catalyst` below `200¢`, `bolt-surge` below `15` Bolt). Guard threshold givers strictly and register all wave-generating relics/unions accurately.
3. **`LAB_FAST_MATCH_MS` (5s) is bypassed globally:** `engine.ts` evaluates Sly Fox's `7s`/`10s` `foxWindow` + free Match #1 for all fast-Match items (`war-drum`, `speed-sparks`, `lightning-tail`, `tempo-engine`) instead of their stated 5s window.
4. **Never reuse `card.bonusMoney` for weapon hoards:** `greedy-chest` storing coins in `card.bonusMoney` double-pays (`goldFromCards` + harvest) and leaves ghost coins in `deckEngine.ts:stripOrchardAt`. Keep hoard counters separate from deck coin pips.
5. **Guard replaced base branches & waive parent penalties on evolutions/unions:**
   - Evolutions that replace a base proc (`golden-goose:B`) must suppress the base proc so it doesn't double-dip or hijack demos.
   - Cross-Unions render as evolved with zero red bullet, yet unevolved parent `LAB_PRICES` (`engine.ts:816`) silently self-sabotage 10+ unions; waive parent `LAB_PRICES` on Cross-Unions and resolve parent mechanic conflicts explicitly (`Accordion Grid`, `Twin Joker`, `Understudy` `pricesPaid`).
6. **Defer board-seeding mutations to Phase E (and never skip permanent deck upgrades on KO):**
   - Running union/weapon board mutations before Wave-0 refill or Phase-B AoE lets `Storm Beam`, `Gilded Dragon`, `Twin Kaleidoscope`, `Solar Refinery`, `Gilded Canvas`, `Chain Crater`, and `Confetti Keg` destroy or overwrite their own fresh cards.
   - Conversely, permanent run-long deck upgrades (`confetti-nova` permanent Holos) must NOT live inside Phase E where floor-winning/KO Matches skip them.
7. **Separate per-Match, per-Floor, and climb-wide state cleanly — and avoid silent mutations or duplicate call sites:**
   - Move climb carries off `LabFightState` (`#68/#71`), track live `fight.firesThisFight` (`#92`), pause Big-Brain streaks when traits drop (`#85/#86`), and prevent duplicate sub-engine calls (`clockwork_snare` double-stamping Replay).
   - Emit explicit `pushStep`s (with accurate `affectedSlots` and cap-checked text, e.g. never `"+0 Shield!"` at 5-cap) for currently silent mutations (`aegis-ward:A`, `Dragon Forge`, `Zenith Prism`, `Iron Press`, `Avalanche Peak`, `Chain Crater`).
8. **Heart-price permanence & Blood Shop invariant:** Heart-priced relics (`devils-bargain`, `#82/#104/#107/#110`) permanently lower `maxHearts` (leaving `missingHearts === 0` if `devils-bargain` lowers cap instead of taking current HP, and breaking Orange Tabby's 5-heart Blood Shop floor if unchecked); `buyLabCraftAction` must also honor `canPayHearts`.

#### 3. Shop Gating, Catalog Metadata & Number Governance (`#43`, `#44`, `#47`, `#49`, `#50`)
1. **CI-verify `catalog.ts` `from`/`to`/`produces`/`scope`/`icon`:** Stale tags silently lock beloved relics out of ~85% of Shops/Chests (`prism-veil`, `count-cadence`, `golden-bone`), allow dead relics into `SELF_ENABLING` or un-gated pools (`static-mint` adding 0 standalone Bolt dmg, `copper-coil`/`prism-shard`/`bouncer-pin`, `overheal-cannon`, `smelt-hammer`, 2-trait F2 `clarity-lens`/`ascending-ladder`, `#81/#82/#103/#105/#113`), mislabel static scopes as `run_grow`/`wave`, and show wrong icons (`#109 locked-chest`).
2. **Never derive `LAB_LANE_CARDS` from bullet icon or loose `"Fires"` regex:** `"Fires 3"` on `chroma-supernova` wrongly flags it as Fire, `'blast'` icon on `phoenix-feather` flags Blast, `'echo'` icon on `count-cadence` flags Echo; meanwhile evolved lane weapons & `Understudy` are excluded and duplicates quadratic-stack. Match Fire strictly as a noun/effect and derive lane membership explicitly.
3. **Single source of truth for numbers (`HERO.*` / `ITEM.*`) + evo dominance checks:** Never hardcode numbers in UI, `causeText`, `badge`, or demo fixtures (caught stale `Tile Anvil (+8)` vs `+50`, `spot: 20`, `wild-card` `"+4s"` vs `+2s`, `Sly Fox` `"2×"` vs `3×`, `March Hare` 4-way `3×`/`5×`/cap-4 split, `Ember Tiger` `"a free Fire"` vs 3, `pinata:A` `"double"` vs `×2.5`, single-difficulty Dare fuses `15s`/`14s`). Add a dominance assertion in CI so Evo B can never be strictly worse than Evo A (`falling-tiles:B` `<` `:A`, `bowling-ball` 3-in-a-line `<` 2-in-a-col on big boards).

#### 4. Copy, Bullets, `itemHow` & Glossary Truthfulness (`#43`, `#44`, `#45`, `#47`, `#49`, `#50`)
1. **Evolution cards & `itemHow` must be 100% self-contained (never delta-only or base fallback):**
   - Evo bullets replace base bullets on screen; never omit still-active base effects (`echo-stone:A/B`, `overvolt-coil:A/B`, `sniper-lens:B`, `twin-seed:A/B`, `clone-mirror:B`, `prismatic-ray` Rainbow trigger) or active red downsides (`trash-compactor:A`, `golden-goose:A`, `wild-card:B`), and write absolute totals (`50%`) rather than relative deltas (`"+15%"`).
   - Provide dedicated `:A` and `:B` entries in `itemHow.ts` (and dedicated Union + Hero entries), explicitly explaining when evolving waives the base weapon's `prices.ts` penalty.
2. **Keep `itemHow.ts` synced with `prices.ts`, prerequisites, and heart permanence:** Base/relic `itemHow` omitted `prices.ts` red lines on 16+ relics/weapons, omitted `"You need ..."` prerequisites on 8+ payoff relics, and said `"a heart"` when permanent Max Hearts are removed (`−N max heart(s)`).
3. **Fix systemic glossary & mechanic lies:**
   - **Replay (`craft-retrigger`, `craft-echo-well`, `LAB_EXTRA_WORDS.replay`):** Does **NOT** re-fire weapons on 14/15 heroes (`engine.ts:5799-5896` replays Core Match passes + Crits only).
   - **Luck (`lucky-clover`, `loaded-dice`, `LAB_ATTR_MAP`):** `goldSpawnPct` spawns `+4¢` `bonusMoney` paper cards, NOT `material:'gold'` double-coin cards (and also boosts Hidden Chests).
   - **Fast Match (`fast_set`):** Does not universally "reset your count" (only `war-drum` has a streak).
   - **Links wording:** Watch off-by-2× phrasing (`"Links 3 cards"` vs 3 Link edges on `Voltaic`/`Pinball Tether`).
4. **Disambiguated glossary scanning:** Extract words from `bullets`, `itemHow`, Union `halves`, and Hero guides with explicit disambiguation (`Prism` stamp vs all-different `prism`, `Treasure Chest`/`burning fuse` vs `growing`/`fire`, `Clock` stamp vs trap clock, verb `"fires a Laser"` vs `fire`, plus missing `'mirror'` term).
5. **Never slice away critical Hero mechanics:** `LabSetupScreen.tsx:136` slicing `good[0]` hides Orange Tabby's Blood Shop heart-buying rule. Promote all 15 Heroes and 6 Dares to first-class `itemHow` + glossary + demo citizens.

#### 5. Card/Board Visuals & Invisible Fight/Shop State (`#43`, `#44`, `#47`, `#49`, `#50`)
1. **Unify `CARD_MARKS` ↔ `Card.tsx` ↔ `catalog.ts` ↔ `LabBullets.tsx` icons & colors:** Reconcile `CARD_MARKS.target` brown vs `Card.tsx` red, `SPOT_MARKS.again` mirror icon colliding with `Mirror Splitter`, `Card.tsx` `isCardSticky` breaking Piñata's cracked cue, `LAB_ATTR_MAP.holo` blue vs purple card, `powerBadge` vs `BoardSlotMatTab`, `'circle'` explosion icon, `keen-dagger` glass sword art, `pinata:B` hammer icon, 3-way Spike/Gold/Coins/Copy/Bounty Ink/Cairn icon drift, and `isLabCardMarked` vs `CARD_MARKS.target`.
2. **Prevent single-flag visual collisions & missing marks:** `bombed_chest` draws 2× dynamite (`15s`+`BOMB`) with 0 Chest icon; `guillotine_crown`/`clockwork_snare` look identical to 1-heart Enemy Bombs; `Corgi`'s `goldenBall` is missing from `CARD_MARKS` and draws a sitting-dog icon; filter/remap inactive `card.wildMask` inside `projectCardToActiveTraits`/`adaptBoardForTraits` so 2T boards never show dead wild traits.
3. **Sync board previews with engine rules:** `BoardLinkTethers`/`GameBoard` must preview the engine's actual `1`/`2`-hop link chain (not ∞ hops); `oiledSlots` must clean up on `refillClearedSlots`; `sortBoardNeatFreak` must run after solvency swaps/enemy moves.
4. **Surface off-board counters & primed states in HUD/Shop:** Expose `flawlessStacks`, `critTriggerCarry`, `X/5` Medic, `X/2` Shield, `totalCoinsEarned` (`X/60¢`), `war-drum` 5s/streak, `snowball` size/3rd-Match, `field-stone:B` `0/3`, `power-nap`/`speed-sparks`/`lightning-tail` timers on non-Fox/Sloth heroes, Motherlode Egg stored dmg, `wildJokerNextDouble` ×2, `piggy-nest` `+N¢`, `cursed-hook` lock discount, `treasure-map` `+20¢`, `bone-dice` free-Roll heart cost, `duplicator-mirror` `×2`, `prism-veil` `+1 trait`, active Dares, belt slot cues (`#88/#89/#90/#92/#117/#118`), Build Drawer lane mults, and fix raw `"No number"` HUD leak.

#### 6. Real-Board Demo Pipeline (`itemScene.ts`, `LabItemDemo.tsx`, `story.ts`) (`#43`, `#44`, `#47`, `#49`, `#50`, `#52`)
1. **Fix Union fixture wipe (`syncWeaponSlots`):** `itemScene.ts:105` passing 2-elem `weapons` with 1-elem `slots` caused `syncWeaponSlots()` to strip `unionId`/`unionPartnerId` before Match 1 (0/30 union demos ran the union). Match `weapons.length === weaponSlots.length` (`weapons: [u.parentA]`) and require a `union:<id>` beat.
2. **Preserve helper cause beats on payoff relics:** Filtering strictly to `sourceRef === ref` strips the triggering Laser/Fire/Blast/Bounce/Echo/Spot/Glass beat on >40% of relic demos (`pyro-mint`, `laser-mint`, `link-mender`, `super-ball`, `smelt-hammer`, etc.). Keep the parent cause beat and name the boosted lane in `sayBeat`.
3. **Avoid synthetic deck distortion, slot starvation & monochrome Floor-1 traps:**
   - `findValidLabSets(..., { limit: 12 })` starves slots 7–11 on 2-trait boards — prioritize special-card slots while guarding non-orchard progression (`nextSafe`) so growing cards aren't harvested at 0 stacks.
   - `calm()` clock clamping hides time-cost dares (`hourglass_hoard`) unless `keepClock` is preserved.
   - Floor-1 monochrome Red projection breaks `world-brush` base/A/B (`red: 12 -> 12`).
   - 25%-deck seeding inflates `smelt-hammer` (`+1318` vs `+600`) and triggers 2-Holo/2-line (`bingo-card` `+70` on `+30` card) anomalies.
   - Add per-evo invariants (`understudy:A` needs 2 neighbors, `understudy:B` 3 procs, `prism-compass:B` All-Different, `aegis-ward` Match #3, `pinata`/`:A` break, `field-stone` 15-card board, `field-stone:B` `2→1`, distinct `falling-tiles`), stop `once()` from dropping distinct-slot hits (`pinata:B`), and sync `core.badge` after `tellChain` splits.
4. **Replace `"New cards come in."` with diff-driven `sayAfter(scene)` & clean `sayBeat`:** Narrate real `before`→`after` changes (Links, Paint, Clones, Marks, Sticky, Growing, Bingo dots, Spot Power, Board size), note that replanted Orchard crops reuse existing board card IDs (so diff `beforeById.get(c.id)?.orchardKind !== afterKind`), strip embedded item names & `→` artifacts in `sayBeat`, and remove base-weapon name leaks in `story.ts`/`engine.ts` for evolved steps.
5. **Card badge z-index & color parity guardrails:** Unit-test every card badge's `zIndex` against `selectedInnerRing` (`zIndex: 15`, e.g., Holo badge moved to `zIndex: 16`) and assert `CARD_MARKS` color parity with `Card.tsx` (`CARD_MARKS.target` crimson `#C93B36`).
6. **P0 Dare/Deck engine bugs uncovered while wiring demos (`#52`):**
   - `engine.ts:10396` (`finalizeLabBoardState` → `resyncBoardMetadataSlots:2177`) nulls `lethalTrap`/`bombedChest` when their card leaves on Wave-0 refill **before** `resolveCrimsonDareOnMatch` (`10564`) runs, silently breaking live-fight defusal/rewards on `bombed_chest`, `guillotine_crown`, and `clockwork_snare`.
   - `engine.ts:1681` (`makeRandomCard`) omits `dc?.isTrapSpike` (Tardigrade Ward's Spike Trap never deals onto boards), and `deckEngine.ts:325` (`deckCardToBoardCard`) omits `deckCard.marked`.

#### 7. UI Entry Points & Modal Edge Cases (`#45`)
1. **Zero words-only layout flicker:** Check `hasDemoScene(ref)` synchronously before rendering `<DemoFrame>` so words-only items don't collapse after 260ms or leave a 50% blank desktop column.
2. **Branch normalization & Self-Union dedup:** Always normalize `branch = evolved ? (rawBranch ?? 'A') : undefined` and deduplicate Self-Union `parts` so evolved slots never fall back to base demos and Self-Unions never duplicate React keys or copy.
3. **Multi-kind reward resolution:** Never hardcode binary `kind === 'relic' ? 'relic' : 'weapon'` on reward surfaces (Treasure Chest, Auto-Buy); use a unified resolver covering `weapon | relic | craft | dare | union` plus `branch`/`parts`.
4. **Nested modal stacking & back-button hygiene:** Every parent `<MotionModal>` hosting a nested `useItemExplain` must gate `useAndroidBackHandler` and claim/skip shortcuts on `!explainOpen`, and call `forget()` on close/swap.
5. **Keep `LabItemCard.tsx` light & enforce viewport floors:** Avoid `FighterAvatar` imports in `LabItemCard.tsx` (keeps pure unit tests fast), and verify 3-card + side-tab layouts across `375×667`, `667×375` landscape, and `1280×800` desktop (`maxWidth >= 820` for 3 side-by-side tiles; `>= 78px` for 4-tab `shareRow`).

---

### Round 2 — Demo-Engine Merge, Engine Fixes & Copy Rewrites
- **From `@copy-fixer` (302 `itemHow` entries, `itemBullets`, `LabBullets` & zero-`"Set"` completion, #61):**
  1. **`itemScene.ts` `MAKES` word-list coupling:** For relics outside `NEEDS`, `itemScene.ts` derives setup indices directly from `LAB_RELIC_BULLETS[id].words` filtered through `MAKES`. Never reorder or remove existing `MAKES`-keyed words on relics without regenerating `itemScenes.json`.
  2. **Card-bullet `hardWords` vs `itemHow` vocabulary rules:** `validate-summit-peak.ts` and `labItemBullets.test.ts` ban `"max heart(s)"`, `"streak"`, `"match damage"`, `"refill"`, and `[,;:()→!¢]` on card bullets — express permanent heart costs as `"−N heart(s) all climb"` + `'all_climb'` on cards, and spell out permanent `"max hearts"` cleanly in `itemHow.ts` (where `\d%` and `"trigger"` are disallowed instead).
  3. **`LabBullets` matcher & mini-card traps:** `SET_CARDS.different` previously rendered 3 solid cards (failing "nothing the same" on 4-trait floors), and `TEXT_WORD_MATCHERS` requires negative lookaheads on both `"Fires <N/a>"` (vs Fire lane) and `"Prism <ItemName>"` (vs `prism_stamp`).

- **From `@ui-hud-fixer` (Visuals, Card Marks, Board Links & HUD/Shop Cues, #65):**
  1. **Inspect NB3 asset bindings in `Icon.tsx` before renaming icons:** `'delapouite/sitting-dog'` maps to `assets/papercraft/passives/fetch.webp` (an actual painted Golden Fetch Ball sticker, not a sitting dog); always verify rendered WebP art in `ICON_REGISTRY` rather than judging from legacy key names.
  2. **Thread runtime board overlays through `boardViewOf` (`boardView.ts`) instead of mutating `cards`:** Deriving `linkMaxHops` and `lethalTrap` in `boardViewOf` keeps `LabMode`, `LabItemDemo`, and `LabBoardForgeModal` 100% consistent without cloning `fight.board` arrays per frame or breaking `Card` memoization.
  3. **Avoid JSX child fragmentation on dynamic text labels:** Render dynamic HUD pills like `` `${trait} turned off (${n} left)` `` as a single template string so `Text` layout and `collectText` test assertions never suffer stray inter-node spaces.

- **From `@engine-fixer` (Engine Truth, Attribution, Crimson Dares, Weapons/Relics/Unions/Heroes, #71):**
  1. **Outer vs. inner KO gates:** Permanent deck rewards (e.g., `Confetti Nova`) placed after an inner `foeSurvivesPhaseD` check can still be trapped inside Phase D's outer `currentTargetHpBefore - totalDamage > 0` guard — always hoist permanent deck mutations outside the entire Phase D/E block and verify with a 1-shot `foeHp = 5` KO test.
  2. **`sayStep` badge regex vs `¢`:** `combo.ts:sayStep` omits `¢` from its allowed badge charset (`/^[\\wÀ-ÿ\\s+\\-−×!%./·]+$/`); any 0-damage/0-coin step with `¢` in its `badge` is flagged `mute` by `labStory.test.ts`.
  3. **Wave-0 `finalizeLabBoardState` pointer wipe:** `resyncBoardMetadataSlots` runs inside `executeSingleSet` before post-match systems (`resolveCrimsonDareOnMatch`), wiping `lethalTrap`/`bombedChest` when their card is cleared; always snapshot pre-Match trap pointers (`dareRuntimeBeforeSet`) before Wave-0 refill.
  4. **`validate-summit-peak.ts` Gate A synergy honesty:** Fixing false `weapon.produces` (e.g., `snowball` `'blast'`) or pruning `SELF_ENABLING_RELIC_IDS` exposes stale hero `synergies` (e.g., `Sly Fox` `'blast'`) via the 25% starter-dead rate check.

### Round 2 — Fresh-Eyes 302-Ref Audits & Live Browser Visual QA (`#114`, `#115`, `#116`, `#117`, `#118`, `#120`)

#### A. Glossary Matchers & Copy Leaks (`#114`, `#115`, `#116`, `#117`, `#118`, `#120`)
1. **Never use `/i` on capitalized gameplay-noun regexes in `LabBullets.tsx` (`TEXT_WORD_MATCHERS`):** Case-insensitive matching injects bogus glossaries across 25+ items — lowercase verbs `"fire"`/`"fires one"` → `Fire`, `"mark(s/ed)"` → `Marks`, `"bounces"` → `Bounce`, `"fuse"` → `Fuse`, `"blasts"` → `Blast`, `"one extra Match"` → `Echo`, compound `"Echo Well"` → `Echo`, and flat shape `"bolts"` → growing `Bolt damage`. Split case-sensitive mechanic nouns from lowercase verbs/shapes and enforce a negative-assertion glossary matrix in unit tests.
2. **Strip waived `LAB_PRICES` sentences in Cross-Union `halvesOf` (`LabItemExplain.tsx`):** Showing a parent's `"The price: ..."` sentence right beneath the union's `"with no ... penalty"` contradicts the player on 13/30 unions; also audit non-`LAB_PRICES` parent downsides on Cross-Unions.
3. **Eliminate raw `→` leaks in `sayBeat`/`sayAfter` and live `CLIMB!` shorthand:** `sayBeat()` still leaked raw `→` on 60+ demos (`engine.ts` also emitted live `CLIMB!` shorthand at `5830`/`5848`). Strip/convert arrows to plain English punctuation (`:` / `,`) centrally.

#### B. Engine Truth, Shop Gating & Attribution (`#114`, `#115`, `#116`, `#117`, `#118`)
1. **Audit `HARD_DEP_SHOP_ATTRS` & `catalog.ts` `produces`/`from`/`to` via CI:** Stale hard-dep tags silently locked universal relics (`prism-chrysalis` 13/15 heroes, `clean-floor` 14/15 heroes) and poisoned Shops with dead relics via false `produces` (`understudy`, `twin-seed`, `clone-mirror`, `world-brush`, `falling-tiles`, `field-stone`, `bingo-card`, `candy-cannon`, `pressure-cooker`, `inferno-core`, `glass-furnace`) or wrong `hasHealBuild` (`immortal-bloom`) and typos (`'volt-overdrive'`). Also mirror evolved weapon lanes inside `buildCurrentProfile` (`engine.ts:11659`) and derive `autoBuy.ts` `HERO_PRIMARY_LANES` from `catalog.ts` so Auto-Buy never rejects a hero's own signature.
2. **Thread `run` / `evolved` into every attribution & build-summary caller:** All 4 `tellChain()` callers (`itemScene`, `LabMode`, `LabBuildDrawer`, `combo`) omitted `run` (leaking base weapon names on evolved hits), `summarizeLabBuild()` ignored `evolved`/`branch` (showing waived red prices in Build Drawer on 18+ evolved weapons), and `damageStory.ts` resolved Union bars to `parentA` icon/bullets instead of `unionId`.
3. **Prevent duplicate Phase-E procs, missing queues, and bypassed stats:**
   - Never stack Phase-E `wantXbowRep` with on-match `pendingCrossbowAMarks` (double-stamps Marks).
   - Add a `grantFreeFires` attribution queue (Ember Tiger `bonusFires += 3` was 100% misattributed to `flint-spark`) and keep `passiveChanceRepeatMult` synced with evolved weapon odds (`chaos-shard:B`, `echo-stone:A`, Monkey/March Hare/Platypus).
   - Fold ALL lane multipliers (`kinetic-coil`, `ricochet-prism`, `echoDamageMult`) into `computeLabLiveStats` so Build Drawer, Damage Story, and demos agree.
   - Pass `t.effectiveAttrs` (not `fight.activeAttributes`) to `advanceBigBrainChallenges` so Clarity Lens pauses streaks instead of wiping them to 0.
   - Handle `status === 'won'` on reactive revives (`phoenix-feather` board-wipe KO on mistake/tick soft-locked `LabMode.tsx` at 0 HP).
   - Filter `cardSuperstarScore === 0` in deck-removal / Steel crafts (`craft-remove-5`, `craft-steel-2`) so crafts never delete or brick upgraded cards.

#### C. Card/Board Visuals, Icon Art & HUD Truth (`#114`, `#115`, `#116`, `#117`, `#118`, `#120`)
1. **Pack multi-part hazard badges into a single chip (`Card.tsx`):** Emitting two separate chips (`[dynamite 15s]` + `[chest CHEST]`) for `dare:bombed_chest` overflows the 90px rail into `+1` at phone/demo scale — combine into one single `[chest] 15s` pill.
2. **Never reuse audio `LAB_VOICE_MAP` for `<WeaponArtIcon>` & audit rendered WebP art:** Reusing voice IDs put wrong/duplicate stickers on 6 weapons (18 refs); similarly `LAB_EXTRA_WORDS.spike_trap` (`lorc/spiked-halo` → royal crown `ui-crown.webp`), `living-mountain` (prose said green turtle while art draws stone cairn), `inferno-core`, `shrapnel-loom`, `pinball-bombs`, `bolt-surge`, and `prism-chrysalis` (`lorc/flowers` → acorn) drifted from rendered WebP art. Always verify rendered WebP art in `ICON_REGISTRY`.
3. **Let explicit `stickyCharges` override `stamps:['sticky']` in `Card.tsx`:** Otherwise 1-charge Sticky cards stay visually stuck at `🍯 2` and break clearing tap-lock. Also unify `isLabCardMarked` across `engine.ts`, `cardMarks.ts`, and `autoBuy.ts`.
4. **Audit HUD counters & Shop eligibility directly against live engine fields (never duplicate predicates):**
   - Never freeze Match #1 fast-match pill at green `"Fast 5s"` or hide 5s weapon/relic pills on wider-window heroes like Sly Fox (`war-drum`, `speed-sparks`, `lightning-tail`, `tempo-engine`).
   - Fix live HUD lies: `shield-mint` (`ft.fullHpMatches % 2`, not `fight.matches % 2`), `crit-echo` (every Crit, not `0/2` `crit-shrapnel`), `golden-catalyst` (`+5%/copy`, not `+10%`), `cursed-hook` (`−35%`/`−58%`, not `"½ price"`), `Glass Vow · 2♥` persisting after vow floor clears, `LabSetupScreen` stripping `bad` on tradeoff heroes.
   - Share Tabby Blood Shop (`maxHearts - 1 - offerHeartCost >= 5`) and Duplicator Mirror eligibility predicates between `engine.ts` and `LabShopView.tsx`.
   - Deduplicate `LabBuildDrawer.fusablePairs` when holding 3+ copies of a weapon, and lower `LabItemExplain` 2-column landscape breakpoint from `700` to `>= 600` for `667×375`.

#### D. Real-Board Demo Pipeline (`itemScene.ts`) (`#114`, `#115`, `#116`, `#117`, `#118`)
1. **Prevent Floor-1 monochrome Orange flattening:** Pass `extraRequiredTraits: ['color', 'shape']` (or seed `TWO_TRAITS` before `startLabFloor`) in `itemScene.ts:open()` so ~50% of Floor-1 seeds don't project to monochrome Orange (`red: 12`), fixing `paint-roller/*`, `oil-canister:A`, `flint-spark:A`, `link-stone/*`, and 25+ Craft/Union demos.
2. **Sync penalized `core.damageDelta` & non-collapsing barrages:** When `tellChain` splits a penalized Match and `isGift` strips the `bad` beat, `core.damageDelta` lies (`12` vs `6`/`10` on `wild-card`, `echo-stone`); keep penalized beats or sync displayed hit. Don't let `once()` drop distinct-slot barrages (`pinata:B`, `prism-compass:B`, `aegis-ward:B`).
3. **Gate helper `sayAfter` diffs, stamp `lethalTrapKind`, & narrate off-board `NEEDS`:** Only let `sayAfter` credit `newLinks` / `newSticky` / `newMarks` to items that actually own that effect (not helper `link-stone` or Piñata), stamp `lethalTrapKind` in Dare demos so `sceneLook` shows Guillotine/Clockwork instead of dynamite, preserve clock deltas for `craft-time-3`/`sonic-boom`, keep `craft-tile-power` synced to `ITEM.tileAnvil.damage` (`+50`, not `+20`), narrate off-board `NEEDS` preconditions in `sceneLook`, and add real-engine demos for board/combat Heroes under Rule 5.

- **Round 2 Fixer Implementation Learnings (`#129`, `#133`, `#134`, `#138`):**
  - Strip waived `LAB_PRICES` from BOTH Cross-Union `halvesOf` prose AND `parentInfo.bullets`; avoid JS regex lookbehind in `TEXT_WORD_MATCHERS` for RN/Hermes portability and audit all 302 computed glossary sets on edits.
  - Never strip generic `/^[^:!→]{2,28}: /` in `sayBeat` (eats `"3 bolts: "` / `"Matched 1 Mark: "`); exclude `'board'` when searching triggering Crit beats in `keepContextFor`; include `isGoldenBall`, `twinOf`, and `cairnSlot` in `prioritySlotsOf` and compact `>MAX_BEATS` barrages.
  - Maintain a dedicated `LAB_WEAPON_ART_MAP` (never reuse audio `LAB_VOICE_MAP`) and verify desktop `1280×800` multi-trait Fight HUD side-panel width (`~357px`).
  - Store temporary crop hoard coins on dedicated `chestCoins` (never overload deck `bonusMoney`), decouple Phase-E replenishment floors (`Math.max(0, floor - pending)`), pin deterministic Laser origins, and use catalog self-loops safely without false Shop hard-deps.

## Round 3 Discovered Pitfalls
*(Consolidated from Round 3 Fresh-Eyes 302-Ref Audits & Live Browser QA: `#193`, `#194`, `#195`, `#196`, `#198`, `#199`.)*

#### A. Engine Truth, Single-Source Lists & Attribution (`#193`, `#194`, `#195`, `#196`, `#199`)
1. **Export ONE canonical `SELF_ENABLING_RELIC_IDS` and `unevolvedOwnedWeaponIds(run)`:** Three separate copies of `SELF_ENABLING` (`engine.ts`, `autoBuy.ts`, `validate-summit-peak.ts`) let `flawless-crystal` fall out and lock on 14/15 heroes; similarly, Shop/Evo/Auto-Buy must share `unevolvedOwnedWeaponIds(run)` over `syncWeaponSlots` (including `slot.unionPartnerId`) so `master-anvil`'s `"Evolve · Free"` button never lights up for an unreachable modal.
2. **Conditional `"Always on X"` must guarantee (raise to `100%`), not stack `+100%` on passive odds:** Stacking `+100%` `grantFree*` onto passive `65%/35%/50%/30%` on `blast-powder*`, `flint-spark*`, and `prismatic-ray*` fires 2 waves from 1 weapon (`130–165%`), contradicting `"or always on"` copy.
3. **Fold evolved weapon global lane mults into `computeLabLiveStats` & `*Parts`:** `flint-spark:B` (`×3 Fire`), `prismatic-ray:B` (`×2 Laser`), and `chaos-shard:B` (`×2 Bounce`) were hidden in Build Drawer and got 0% Damage Story credit on allied waves.
4. **Preserve board integrity across gravity, Twins, forced Echoes, & Cross-Unions:**
   - Gravity movers (`falling-tiles`) must remap slot-indexed `fight.connections` alongside `resyncBoardMetadataSlots`.
   - Exclude `slotsToClear` in Twin refills and prune stale `twinOf` pointers (`twin-seed`).
   - Protect Orchard Eggs on forced Echoes (`golden-goose`), defer ALL Cross-Union board mutations (Link-weaving on `woven-grid`/`voltaic-tether`/`pinball-tether`, Bolt refills on `storm-magnet`, stackable `>3` refills on `arc-conductor`) to Phase E, and use per-target original-first attribution for `understudy` (not global `% 2` parity).
5. **Fix `causeText` / `badge` at the `engine.ts` source (not only in `sayBeat`):** `LabBuildDrawer.tsx:727` renders live `step.causeText` verbatim — eliminate raw `→`, forbidden `CLIMB!` (`kintsugi-gold`), raw internal trait keys (`"number"`/`"shading"` on `clarity-lens`), and blanket `/Crit/g` substitutions directly in `engine.ts` (and lint them in `validate:terminology`).

#### B. Visual Art Parity, Compact Chip Overflow & Secondary Surfaces (`#193`, `#194`, `#195`, `#196`, `#198`, `#199`)
1. **Replace ALL `<WeaponArtIcon>` callers & thread `relic.artId` into `damageStory.ts`:** `LabCombo.tsx:32` and `damageStory.ts:83` still passed audio `LAB_VOICE_MAP` instead of pure `labWeaponArtId` (21+ refs showed wrong stickers), and `damageStory.ts:102` ignored `relic.artId` (`super-ball` rendered crossed swords instead of `fetch.webp`). Visually audit every bundled WebP (`soul-harvest.webp` unused scythe vs demon face on `harvest-scythe`, `ui-rose.webp` vs acorn on `immortal-bloom`, `glass-sword.webp` on `guillotine`/`shattered-glass`, `decoy.webp` rubber ducky on `understudy`, `twin-seed.webp` pea pod on `clone-mirror`/`mirror-echo`, `syn-gems.webp` on `pyro-mint`/`gilded-ember`, `ui-sword-clash.webp` on `chaos-shard` Bounce, `mirror-shard` vs `mirror-splitter`, `lucky-bunny`, `tardigrade-shell`, `piggy-nest`, `double-dip-sap`, `glass-furnace`).
2. **Guard sole-chip width overflow (`Card.tsx`):** Large orchard hoards (`greedy-chest:B` `+4352·+384¢` = `106px > 95px`) collapse a card's ONLY chip into an empty black `+1` pill at demo/phone scale — compact numbers (`4.4k`) and never collapse `chips.length === 1` into `+1`.
3. **Audit secondary surfaces & HUD deduplication:**
   - Never fall back to base `def.tradeoffLabel` for evolved weapons in `summarizeLabBuild` (`golden-goose:B`, `wild-card:A`, `understudy:A/B`).
   - Mirror `LabShopView` `heartCost` on `LabTreasureChestModal` `FREE` tags so `−1♥..−4♥` max-heart costs are never hidden; route `union:*` + `parentB` through belt hops, `anchors.bump`, and `DidLine`; fix stale Replay copy in `deckChanges.ts` and `LabBoardForgeModal` Echo vs Replay drift.
   - Suppress duplicate legacy `streak` stat chip when `lab-cue-fast-match` renders for War Drum; mirror `effectiveAttrs` pause in `getBigBrainHudPips`; ensure `BoardSlotMatTab` labels (`'Best'`) aren't shadowed by `roundedPower > 0`.

#### C. Glossary Negation Hygiene & Demo Honesty (`#193`, `#194`, `#195`, `#196`, `#198`, `#199`)
1. **Strip negation/waiver clauses before `LabBullets.tsx` glossary scanning:** Clauses like `"with no <X> penalty"` in Cross-Union `itemHow.ts` injected bogus glossaries onto 10 unions; also keep `evolve` case-sensitive and remove `|burns` from `board_wipe` (`eternal-flame`).
2. **Eliminate hardcoded / stale demo strings & `once()` boost drops (`itemScene.ts`):**
   - Lint `sceneLook`/`sayAfter` against `hardWords` (`"procs"` on `powder-purse`/`coin-beam`/`gilded-ember`) and stale numbers (`"+16"` on `devils-bargain`).
   - Derive `sceneLook` and `sayAfter` from live board state (inspect live `wildMask` key on `wild-card:A` instead of hardcoding `"star-shaped card"`, derive remaining Sticky hits on `double-dip-sap` instead of `"1 more Match"`, derive healed hearts on `Axolotl`, wire `power-nap`/`lightning-tail`/`tempo-engine` into `sayAfter` clock branch, guard `ascending-ladder` vs `count-cadence` copy-paste).
   - Never let `once()` silently drop `boost` steps (`March Hare`), generalize `syncCore` to all kept non-boost beats (`high-tide`), format `>=1000` cleanly without duplicating damage (`greedy-chest:B`), use `&&` in multi-feature `SPECIAL_CHECK` (`understudy:B`), and guard Wave-0 refill collisions on craft demos (`craft-glass-6`, `craft-prism-3`).

### Round 4 — Round 3 Fixer Learnings & Fresh-Eyes Convergence
- **From `@r3-copy` (Glossary Waivers, Case-Sensitive Guardrails & Rendered Cross-Union Tests, #211):**
  1. **Never strip generic `without [^.,;!?]+` before glossary scanning:** Clauses like `"without it hurts the foe and turns another card Holo or Gold"` would lose real terms; strip waived-penalty reassurance clauses specifically (`no ... penalty`, `penalty is gone`, `<lane> deal full damage again`).
  2. **Test `CLIMB!` case-sensitively (`/\bCLIMB!/`, no `/i`):** Ensures plain-English `"all climb!"` never false-fails the jargon scanner.
  3. **Test Cross-Union negative glossaries through full rendered `ExplainPage`:** Testing union + BOTH parent halves catches parent-half leaks (like `union-accordion-grid` inheriting `field-stone`'s `"evolve"`) that union-only checks miss.

- **From `@r3-hud` (Sole-Chip Overflow Guard, Unified `labWeaponArtId`, Verified WebPs & HUD Deduplication, #214):**
  1. **`scripts/validate-assets.ts` scans comments too:** Even JSDoc comments mentioning `NB3_WEAPON_ICONS` outside `src/components/papercraft/` trigger the asset boundary validator; keep comments generic outside `papercraft/`.
  2. **Align `run.weaponSlots` with `run.weapons` in UI modals (`LabEvoModal.tsx`):** Verify `weaponSlots` aligns with `run.weapons` (mirroring `syncWeaponSlots`) before reading `slot.unionPartnerId`, so synthetic fixtures overriding only `run.weapons` don't read stale starter slots.
  3. **Route relic `artId` via `passive:<artId>` in `resolveWeaponArtSource`:** Lets `BattleDamageStory`, `DamageSourceExplainer`, and Co-Op breakdowns render painted relic stickers seamlessly while keeping audio `LAB_VOICE_MAP` strictly isolated to `crescendoBeats`.

- **From `@r3-demo` (Zero-Monochrome 290/290 Demos, Dynamic `wildMask`/Sticky/Clock Diffs & `foldReplayBoosts`, #216):**
  1. **Preserve `waveIndex` in `once()` ONLY for `kind === 'boost'` (not non-boost AoE waves):** Keying non-boost waves on `waveIndex` re-admits same-row duplicate Oil/Laser hits; fold Replay child boosts via `foldReplayBoosts`.
  2. **Pass `extraRequiredTraits: ['color', 'shape']` (or `['color', 'number']`) on Floor-4 (`allTraits = true`) demos too:** Without it, Floor-4 seeds can roll `['shape','number','shading']` and project monochrome 12-Orange boards (`count-cadence`, `ascending-ladder`).
  3. **Track `usedBendSlots` on `craft-prism-3` demos:** Wave-0 can refill a cleared Prism slot mid-chain and cause a Laser to bend back across the same row — require every bent Laser's intersection to be an unused, visible `before` non-pick Prism.

- **From `@r3-engine` (Understudy Attribution, Single-Source Lists, Zero Live `→`/`CLIMB!` & Phase-E Deferral, #219):**
  1. **Never call full `resyncBoardMetadataSlots(fight)` inside non-gravity `refillClearedSlots`:** Invoked up to 10× per Match during micro-refill chains; keep it on gravity compaction and `finalizeLabBoardState` to preserve `Fresh-Refill Cycle Bombs` p99 latency budgets.
  2. **Cross-check `itemScene.ts` `SPECIAL_CHECK` regexes when refining `engine.ts` `causeText`:** Updating `nine-lives` (`"+100% damage"` → `"double damage"`) requires updating its scene matcher so post-merge `npm run scenes:write` keeps all 290 recipes.
  3. **Check `validate-summit-peak` Gate A's `>= 3` non-sig relic backing floor when removing stale catalog tags:** Removing stale `slot_power` from `bingo-card` requires confirming which engine-true relics (e.g., `gilded-ember`'s Fire `+2` spot power) back that attribute cleanly.

## Round 4 Discovered Pitfalls
*(Consolidated from Round 4 Fresh-Eyes 302-Ref Audits & Live Browser QA (`0 P0 · 0 P1` visual QA): `#269`, `#270`, `#271`, `#272`, `#274`, `#276`.)*

#### A. Live Gameplay Soft-Locks & Hazard Safety (`#270`, `#271`, `#276`)
1. **Re-check `canPayHearts` (and preserve `mapBonusCoins` across save/reload) at Treasure Chest claim time:** A player can uncover a Hidden Chest early and drop to `1♥` before claiming; `LabTreasureChestModal` must receive `run`, disable unaffordable heart-priced rewards as `"Low hearts"`, and never fade to `opacity: 0` when `claimLabTreasureChoice` rejects.
2. **Exclude hazard/dare cards from Phase-D Echo selection (`engine.ts:10935`):** `findValidLabSets(..., { avoidOrchard: true, limit: 1 })` still picks armed `isTrapBomb`/`isBombedChest`/`isCursedChest`/`isTrapSpike` cards, letting Wave-0 destroy paid Crimson Dares with zero reward or refund. Fetch up to 32 candidates, filter out all hazard/dare cards, and stop echoing if none are safe.
3. **Propagate `dareRes.run.activeDares` & check remaining deck/board hazards:** `resolveLabMatch` dropped `dareRes.run.activeDares` after `hourglass_hoard` cleared its final Cursed Chest; keep HUD/Shop/Build post-vow badges (`glass_vow`, `hourglass_hoard`) strictly synced to live remaining hazards/vow state.

#### B. Board Permuters, Orchard Symmetry, Echo Parts & Channel Lockouts (`#269`, `#270`, `#271`, `#272`, `#276`)
1. **Every board permuter must remap `fight.connections` & run opening stamps after `openingSolv`:** `sortBoardNeatFreak` reordered `fight.board` without remapping slot-indexed Links (matching `falling-tiles` gravity), and `field-stone:B` ran before `openingSolv`, leaving swapped opening cards non-Sticky.
2. **Keep Orchard protection, Twin linking, and Steel smelting strictly symmetric:**
   - Guard ALL 5 Orchard kinds (`greedy_chest`, `golden_egg`, `bonsai`, `piggy_nest`, `chrysalis`) uniformly on forced Echoes.
   - Defer board-buffing hatches (`golden-goose`) and bolt-spawning relic refills (`arc-conductor`) past Wave-0/Phase-B without gating damage on an empty target pool.
   - Require `cardsMatchActive` on `twinOf` pops, clear `twinOf` on trait mutation (`clone-mirror`/`paint-roller`), and never stamp `twinOf` onto Wave-0 removed card IDs (`union-twin-kaleidoscope`).
   - Bypass sticky hold on smeltable Steel and skip Steel in `field-stone:B` so a destroyed Steel card can never smelt 2×–3× (`smelt-hammer`).
3. **Propagate channel lockouts (`pureOpticsLocked`), Cross-Union lanes, & Co-Op formulas everywhere:**
   - Block pure Blast/Fire-only relics/weapons/crafts in Shop/Chest/Auto-Buy and mark Blast/Fire HUD pills `"Paused"` (`smelters-echo`, `eternal-flame`, `powder-purse`, `gilded-ember`, `crit-shrapnel`, `snowball:A`, `speed-sparks`, `prism-compass:B`) when `pure-optics-rig` is owned.
   - Register union-granted lanes (`union-avalanche-peak` Blast, `union-accordion-grid`/`union-mural-master` Spot Power) in `LAB_LANE_CARDS`, `laneCardCount`, `buildCurrentProfile`, and `autoBuy.ts`; mirror situational mults (`cloneMirrorBMult`, `mirror-echo`) in `isEcho` `setParts`, pass `tell` on card-printed relic/bolt hits (`smelt-hammer`, `rally-horn:B`), use `whoIs` for Fire wave `sourceName`, and sync Co-Op formulas (`dread-banner` `0.1`, not `0.2`).
4. **Isolate per-relic counters & settle all fight coins cleanly:** Don't share `tempEchoBonusPct` (`crit-echo` vs `echo-stone:B`) or `bonusEchoPct` (`chain-reaction` vs `prism-compass:A`); emit `ChainStep` for `spike_hit` (`tardigrade-shell`), guard `secAdded > 0` (`union-sonic-boom`), and route Hint-overflow/Pickpocket/Phoenix/Dare coins into `money-cannon`.

#### C. Secondary Copy Surfaces, Shared UI Helpers & Demo Hop/Count Parity (`#269`, `#270`, `#271`, `#272`, `#274`, `#276`)
1. **Audit secondary prose & shared UI helpers:** Update `autoBuyNotes.ts` (`craft-echo-well` Replay vs Echo, `craft-mirror-3` Copy mark vs Clone/Holo, `craft-gold-card` coin card vs Gold card), `LabBoardForgeModal.tsx`, `deckChanges.ts` (`isCursedChest`/`isBombedChest` red locked-chest icon), and share Understudy target resolution, `countUpgradedDeckCards`, `partBranches` (`LabShopView` `buy_fuse`), and `partnerEvolvedBranch` (`LabBuildDrawer` `Twin Joker`) with UI.
2. **Never break `CARD_MARKS` when repointing shared `ICON_REGISTRY` keys:** Repointing `delapouite/gemini` for `mirror-echo` accidentally changed `CARD_MARKS.twin` to collide with `CARD_MARKS.copy` — give `twin` a dedicated key (`trioevo/twin-seed` → `ART_WEAPONS_TWIN_SEED`).
3. **Keep demo `sceneLook` & `SPECIAL_CHECK` counts honest:** Use `getReachableWithinHops(..., view.linkMaxHops ?? 1)` in `itemScene.ts` (`link-stone:A` pops 4 Links, not 2), require single-trigger picks (`pickedMirrors === 1`, `minesPicked === 1`) when `sceneLook` is singular, embed dealt damage before `&` in compound `causeText` (`thunderhead`, `lightning-rod`, `chain-bounty`), and guard conditional Cross-Union `itemHow` (`union-gilded-dragon`/`union-gilded-canvas` vs `Golden Motherlode`).

#### D. Round 4 Fixer Implementation Learnings
- **From `@r4-demo-copy` (#282):** Keep `src/lab/itemScene.ts` free of React Native `.tsx` component imports (`BoardLinkTethers.tsx` calls `StyleSheet.create` + imports `react-native-svg`), because Node `tsx` scripts (`scripts/write-item-scenes.ts`, `dump-item-audit.ts`) stub only `Platform`/`AppState`; mirror pure BFS locally and assert parity with `getReachableWithinHops` in Jest.
- **From `@r4-hud` (#285):**
  1. Disambiguate fused parent pills vs union pills (`Retribution Aegis` Blast pause vs `Iron Press` Shield countdown) in `LabFightHud` when `slotForWeapon()` returns a Cross-Union slot.
  2. Guard `canAffordFuse` directly in `LabShopView` (`run.coins >= match.totalCost || fuseWithHeart`) rather than trusting `match.canAfford` alone, and use compact dual-cost labels (`1♥+40¢`) inside `LabCardTab`'s `45–78px` `numberOfLines={1}` rail.
- **From `@r4-engine` (#289):**
  1. Deferring board-buffing hatches (`golden-goose`) to Phase C avoids Wave-0/Phase-B AoE destruction, and preferring untouched slots (`!matchedSlots.includes(idx)`) before newly refilled slots preserves deterministic board behavior while still falling back on tight boards.
  2. When adding `tell` story splits to steps whose `causeText` embeds damage (`smelt-hammer`, `rally-horn:B` allied Bolt hits), format `causeText` with the pre-multiplier base so Beat 1's narration matches Beat 1's `from` damage before the multiplier beat fires.

## Round 5 Discovered Pitfalls
*(Consolidated from Round 5 Fresh-Eyes 302-Ref Audits & Live Browser QA (`0 P0 · 0 P1 · 2 P2` visual QA): `#331`, `#332`, `#333`, `#334`, `#335`, `#336`, `#337`, `#338`.)*

#### A. Post-Commit Damage, Phase Ordering, Retries & Board Integrity (`#332`, `#333`, `#334`, `#335`, `#336`, `#337`)
1. **Deduct post-`:11798` `pushStep` damage from live `foeHp`/`squadHps` (and never hit dead 0-HP foes):** Post-Match `resolveMoneyCannonDelta` ran after `fight.foeHp`/`squadHps` settled, producing phantom damage steps with zero HP deducted (and hitting already-dead foes on Pickpocket KO); reactive `!defer` Phoenix wipes must also include `moneyCannonCarry`.
2. **Defer weapon bolt refills past own Phase-B Lasers & run opening Sticky after `finalizeLabBoardState`:** `rally-horn:A/B`'s Wave-0 `boltRefillCount` refilled `matchedSlots[0..1]` right before its own Phase-B Laser sliced the row (`~80%` self-zap + broken demos) — defer to Phase-E `pendingRallyHornBolts`; move `field-stone:B` opening board-wide Sticky (with Double-Dip Sap) after `armBombedChestDare`/`keepFoeCards`/`finalizeLabBoardState` so tight boards don't leak non-Sticky cards.
3. **Harden refill mutators, Twin pointers, shrunk boards, & secondary regrow/overflow paths:**
   - Guard `twinRefillChance` on `!isWild && !isCardUnmatchable && !forceBolt && !forceOrangeOil`, clear `twinOf: undefined` on `isWild` and every Phase-E bolt/shape mutation (`arc-conductor`, `union-arc-pinball`, `union-storm-beam`, `union-storm-magnet`), prune/rebind orphaned/Steel/Wild `twinOf` in `resyncBoardMetadataSlots`, and gate `Card.tsx` Twin cue on `!hasLockedCover && !isWildFace`.
   - Prune OOB `bingoStampedSlots < boardLen`, guard `bingo-card` diagonals on 10–11 card shrunk boards, and deduplicate multi-line Bingo intersection clears (`allLineSlots`); guard `smelt-hammer` overflow refills with `!shatteredCardIds.has(c.id)`; apply `sapBonus` in Void-Maw stagger regrow (`double-dip-sap`); scale `clone-mirror:B` Holo cap by `2 * cloneCopies`; check `anyWildsInMatch === 0` on `wild-card:B`.
4. **Mirror ALL carry counters in `floorEntrySnapshot` & `growth.ts`:** Snapshot `burnedCardsCarry` (`smelters-echo`) and `horizonStickyCleared` (`field-stone:B`) on floor entry/Retry; keep `LAB_GROWS` (`growth.ts`) synced whenever `run.attrs` counters split or expand (`chainReactionEchoPct`, `bonusRicochetDmgPct`).

#### B. Attribution, Echo `setParts`, Guaranteed Triggers & Scaling Parity (`#331`, `#334`, `#335`, `#336`, `#337`)
1. **Mirror ALL per-Echo/trait multipliers in `isEcho` `setParts` & gate trait-purist penalties on active traits:** Gate `rainbow-focus`/`chroma-supernova` (`t.colorActive`) and `volt-purist` (`t.shapeActive`) on active traits, cap stacked penalties at `0.25`, and include `paintRollerBMult`, `rainbow-focus`, `volt-purist`, `chroma-supernova`, `unique-purist`, and `chameleon-crown` in `isEcho` `setParts`.
2. **Prevent passive double-counting & attribution erasure:** Subtract guaranteed-trigger weapons' passive `%` (`blast-powder*`, `flint-spark*`, `prismatic-ray*`) before March Hare / Monkey free wave grants; split multi-source Replay passes by source count instead of collapsing `nonHareReplayRef` onto `'card:replay'` (`count-cadence`); pass `tell` `StoryPart`s on multiplicative `harvest-scythe` boosts (`greedy_chest`, `golden-goose:B`); fold `living-mountain` into scaled spot power (or mirror Holo/Crit/Replay/Echo) and fold `crossbow-sight:A` `+1.25` inside `executioners-crown`'s `×2`.

#### C. Channel Lockouts (`pureOpticsLocked`), Shop/Auto-Buy Gating & Gift Locks (`#331`, `#332`, `#333`, `#334`, `#336`, `#337`)
1. **Propagate `pure-optics-rig` lockout across `run.attrs`, board seeding, Shop/Auto-Buy & HUD:** Guard `prism-compass` `bonusBlastPct` writes and `oil-canister` floor-start/Phase-E badge seeding on `!pureOpticsLocked`; clear `blast`/`fire` in `autoBuy.ts:buildProfileFor` under `pure-optics-rig` (so Laser staples aren't rejected as `price_clash`), drop `tar-detonator` when no non-Blast Sticky payoff exists, hide Blast/Fire mult pills in `LabBuildDrawer`, and dim `Ember Tiger` / `Avalanche Peak` Snowball pills when paused.
2. **Exhaustive lane, Mark, & unfused-slot gating in Shop & Auto-Buy:**
   - Keep `LAB_UNION_GRANTED_LANES` exhaustive (`union-painted-pinata: ['holo']`, `gilded-dragon: ['holo']`, `gilded-canvas: ['coins']`) and remove `!isCrossUnion` bypasses; add `'powder-purse'` to `REAL_BLAST_SOURCES`, derive `hasRealBlast`/`laneCardCount` strictly from owned gear (not hero `synergies`/`primaryLanes`), include deck `mirror` stamps in `'clones'`, gate `>=2`-Mark payoffs (`target-surge`, `chain-bounty`) on shared `hasMultiMarkSource(run)`, and iterate unfused `normalizeWeaponSlots(run)` for `autoBuy` `union_setup`.
   - Fold unconditional `when: 'any'` (`clarity-lens` `×0.8`) into `baseDamageMult`/`damageParts`, and check `floor < 6` for `dread-banner` Hidden Chest summary.
3. **Keep Shop/Chest pricing mutators & predicates atomic:** When `black-market` stamps `gift: true`, prefer unlocked paid offers, clear `preLockPrice: undefined`, guard `toggleLabShopLock` restore and `hasHookDiscount` on `!offer.gift`, and never read `offer.gift` independently of `offer.price` in `LabShopView.tsx`; discount carried `lockedShopOffers` on `coupon-clip` Chest claims; align `canDuplicateShopOffer` (`plain > n`) with `buyLabShopOffer` (`craft-steel-2` at `plain === 3`).

#### D. Evolved Self-Unions, Icon Collisions, HUD Disambiguation & Demo Truth (`#331`, `#332`, `#333`, `#336`, `#337`, `#338`)
1. **Thread `selfBranch` into Self-Union cards/previews & mirror Cross-Union parity:** Derive evolved Self-Union `bad`/`words` from `labWeaponBullets(parentA, true, selfBranch)` in `labUnionItemInfo`/`labWeaponSlotInfo`/previews so waived red prices & bogus glossaries disappear on evolved Self-Unions; keep `partnerEvolvedBranch` synced across engine, `damageStory`, and Co-Op protocol (`union-twin-joker`), and support `union:<id>` dominant sources in `useCoopLab` VFX + belt-hop anchor keys (`union:${slot.unionId}`).
2. **Audit shared `ICON_REGISTRY` keys against hero-branded `passives/*.webp` overrides:** `delapouite/metronome` resolves to March Hare's bunny-eared `four_four_pocket.webp` and leaked onto generic relic `count-cadence`; switch `twin-seed` (`catalog.ts` & `engine.ts`) to dedicated `'trioevo/twin-seed'`.
3. **Mirror fused-parent HUD overrides, per-floor Dare flags & secondary copy fixes:**
   - Extend `#285` fused-parent HUD disambiguation to `Scrap Press` (`trash-compactor:A`) and `Bastion Ring` (`aegis-ward:A`); render `snowball:A` under Pure Optics as `'+0 · Paused'` (not bare `'Paused'`); multiply `lab-cue-horizon-sticky` by `effectivePassiveWeaponCount`; mirror `medic-pouch` `hasActiveOverhealCannon` gating on `heart-siphon`; track per-floor `bombedChestDefused` instead of cumulative `treasuresEarned` (`dare:bombed_chest`).
   - Update stale secondary notes in `autoBuyNotes.ts` (`craft-retrigger` 3 cards + Replay != double weapon fire; `lucky-bunny` → `Clover Bunny` free Rolls only).
4. **Enforce single-trigger, full-crater, & ID-based Link diffs in `itemScene.ts`:** Keep `s.kind === 'link'` in `keepContextFor` & narrate snapped Links on `hero:Orange Tabby`; diff demo Links by endpoint card IDs (not slot index) for Neat-Freak shifts (`union-woven-grid`); require `pickedMarks === 1` (`magnet:A`, `crossbow-sight:A`), `pickedOils === 1 && fires.length === 1 && affectedSlots.length >= 4` (`oil-canister/*`), `affectedSlots.length >= 9` (`blast-powder:B`), and add prior-Crit `sceneLook` for `relic:crit-shrapnel`.

#### E. Round 5 Fixer Implementation Learnings
- **From `@r5-ui-demo` (#343):**
  1. `src/fx/types.ts` `AnchorName` does not yet include `` `union:${string}` `` (currently cast via `as AnchorName` in `LabFightHud.tsx`; widen `AnchorName` when touching `fx/types.ts`).
  2. `effectivePassiveWeaponCount` is module-private in `engine.ts` — UI surfaces needing passive multiplier parity (`LabFightHud.tsx` `lab-cue-horizon-sticky`) mirror `labWeaponCount` + Iron Bamboo slots 0–1 (or export the helper from `engine.ts`).
  3. Always re-run `npm run scenes:write` after merging engine phase-ordering fixes (`rally-horn:A/:B` Phase-E bolts) so regenerated demos pick up the updated engine behavior.
- **From `@r5-engine` (#346):**
  1. Keeping `living-mountain`'s own `pushStep` inside the Replay/Echo pass loop (mirroring Holo/Crit/Replay/Echo) achieves exact `2×` scaling while preserving `itemScenes.json` and `summitPeakInteractions.pbt.test.ts` contracts.
  2. `delapouite/pendulum-swing` (`board-pendulum.webp`) provides a clean non-bunny swinging brass pendulum icon for `count-cadence` with zero collisions across all 302 Lab items.

## Round 6 Discovered Pitfalls
*(Consolidated from Round 6 Homeostasis Audits on `3d80d72f`: `#385`, `#388`, `#390`, `#391`, `#392`, plus `#393` live browser QA. `r6-visual-qa` reached **VISUAL QA HOMEOSTASIS: 0 P0 · 0 P1 · 0 P2** on all 4 viewports. What is left is engine edge cases only: 0 copy, glossary, terminology, icon or demo-visual defects.)*

#### A. Phase Ordering: Board Seeders vs. AoE, Echoes, Gravity & KO (`#388`, `#390`, `#392`)
1. **Move the last Wave-0 / Phase-B / Phase-C board seeders to Phase E (same fix as R5 `rally-horn`):** The `overvolt-coil/*` Wave-0 `boltRefillCount` gets wiped by Phase-B Lasers, Bounces, Blasts and Fires (30/30 repro). The `world-brush/*` Phase-C repaint, Holo and Gold get broken by Phase-D Echoes (92%). `shrapnel-loom` weaves Links *before* `refillClearedSlots`, so the `falling-tiles` gravity remap deletes about 33% of the Links it just announced. Defer each one (`pendingOvervoltCoilBolts`, `pendingShrapnelLoomLinks`, deferred repaint), preferring `matchedSlots`.
2. **Gate post-Match bursts on KO:** `world-brush:A/:B` fire phantom Holo/Gold bursts after the foe is already dead (37/100 on `foeHp = 5`). Never emit `"Turned 0 cards ..."` / `"made 0 new bolt cards!"` steps with empty `affectedSlots` (`world-brush:A/:B`, `Chill Capybara` on a board that is already all bolts).
3. **Place enemy `crystal_locks` / `boss_quill_star` BEFORE opening weapon stamps:** Locks placed after `mirror-splitter` / `oil-canister` stamps hide their badges behind `Card.tsx` `hasLockedCover`, but the cards still act: Lasers bend off invisible Mirrors and hidden Oil keeps triggering Fires (33% F2, 40% F6). Guard `!isCardUnmatchable` on every passive board-card trigger (`isMirrorSplitterCard`, Laser bend, `Sunbeam Lens`, `oiledSlots`, Fire Oil, Phase-E counts, `enemyEngine.applyFrostLocks`), and test opening-stamp invariants on locked F2 and F6 floors, not just F1.

#### B. Refill Mutators, Twins & Deck Identity (`#390`, `#391`, `#392`)
1. **Guard ALL `makeRefilledCard` mutators on `!isCardUnmatchable && !isSlotOrchard && !hasWildMask && !isSlotAoEImmune`:** `wild-card/*` stamping `isWild` / `wildMask` on unmatchable Steel soft-locks `liveWilds < 1` for the whole floor and halves a ripe Chrysalis harvest. Twin refills landing on a Golden Egg have the same root cause. Keep `twinOf` **bidirectional** so both partners show the Twin badge.
2. **Keep `deckCardId` on every deck-drawn replacement:** The `phoenix-feather` wipe replaces 12 cards with new `id`s and no `deckCardId: dc.id`, so all 12 drop out of `discardPile` (this breaks Corgi Golden Ball, Golden Bone and Glass shatter). Mark null fallbacks `ephemeral: true`. Update `*CardId` whenever you update `*Slot` on reactive wipes (`goldenBallCardId` next to `goldenBallSlot`), or `resyncBoardMetadataSlots` clears the pointer.
3. **Pin Pass-1 random params on Duplicator Mirror Pass 2:** `craft-repaint-8` Pass 2 rolls a new random color and undoes Pass 1 two times in three. Reuse Pass 1's painted value.

#### C. Damage Floors, Coin Accounting & Multiplier Parity (`#390`, `#391`, `#392`)
1. **Apply `bossPhaseFloor` (not just the squad floor) in every reactive damage path:** `applyReactiveDefenseEffects` clamps the Phoenix wipe and reactive Money Cannon only to `wipeSquadFloor`. That skips Solo Boss Phase 2 and desyncs from Co-Op `clampCoopBossPhaseDamage`.
2. **Diff subsystem coins against the subsystem's own result, not the shared `run.coins`:** `dareFallbackCoins = run.coins - coinsBeforeDare` ran after the Phoenix revive had already added `reactiveCoins`. That invented a fake `Chest Bonus!` step and fed Money Cannon twice. Use `dareRes.run.coins`.
3. **Keep unconditional multipliers in `computeLabLiveStats` and in Echo `setParts`:** `Plump Pig`'s `pigSavingsMult` exists only in `resolveLabMatch`, so post-Match Money Cannon, the Phoenix wipe and Build Drawer all leave it out. `storm-capacitor`'s `×2` is missing from `boltEffectMult`. `isEcho` `setParts` leaves out `glassManualMult` and `heroWorth.mult` (`craft-glass-6`, `Ember Tiger`, `Chill Capybara`).
4. **Use `effectivePassiveWeaponCount` the same way for spawn, replant and harvest:** `greedy-chest/*` mixes `labWeaponCount` and `effectiveWeaponTriggers`, so Iron Bamboo counts 4× and the card badge shows half the real payout. Also count stacked copies per slot for `union-avalanche-peak` (`.some()` vs. a per-slot loop). Apply the Self-Fuse `mult = 2` in `understudyStatus`, and never print `"Does nothing in the first slot"` for Understudy inside Cross-Union `union-twin-joker`.

#### D. Finishing `pure-optics-rig` & Subset-Predicate Drift (`#385`, `#390`, `#391`, `#392`)
1. **Give `proximity-mine/*` the same fix `oil-canister` got in R5:** Guard Mine seeding (`engine.ts:1325, 3349, 11351`), `mineStartMarks`, `marksCount` / `marks` / `:B` `slot_power` leaks, and the Shop / Auto-Buy profile on `!pureOpticsLocked`. Also remove `'blast'` / `'fire'` from `autoBuy.ts` `primaryLanes`, `consumed` and `getAutoBuyBuildIdentity` (today `trash-compactor` still reads as a "Blast build").
2. **Check `pure-optics-rig` on EVERY offer path:** The Floor-3 guaranteed Signature Shop slot bypasses `isRelicBlockedByPureOptics` (it forces a dead `eternal-flame` on Ember Tiger). `canOfferCraft` leaves out `PURE_OPTICS_BLOCKED_CRAFTS` (`craft-oil-3`, `craft-powder-3`, `craft-echo-well`). Auto-Buy buys `craft-steel-2` for a dead `smelt-hammer` (guard on `!profile.hasBlast`).
3. **Check every subset predicate against its canonical set:** `hasNonBlastStickyPayoff` leaves out `double-dip-sap`, which is a non-Blast payoff, so `tar-detonator` looks dead under `pure-optics-rig`. When you add a category subset next to a canonical list (`STICKY_RELIC_IDS`), go through every member (or subtract the Blast-only IDs) so nothing silently falls out.

#### E. HUD, Resolver & Demo Parity (`#388`, `#390`, `#391`)
1. **Apply the `#285` / `#338` fused-parent HUD title fix to EVERY `slotForWeapon(...)` cue:** `field-stone:B` fused into `Accordion Grid` still shows `Accordion Grid (0/3 Sticky)` instead of `Horizon Monolith`. Every `weapon:<id>` resolver (`labOwnedInfo`, `stepExplain`) should prefer unfused slots over Cross-Union slots, so Podium names are not duplicated and the `?` modal opens the right item.
2. **Never use `findValidLabSets(..., { limit: 64 })` to check whether a slot has a Match:** Cutting off at 64 (and leaving out `simplifiedTrait`) gives Cairn Turtle a false `"No middle Match"` cue on dense boards. Use a real per-slot existence check.
3. **Check `itemScene.ts` `.slice(0, 1)` caps whenever you add `tell` boost splits:** The R5 `harvest-scythe` `tell` split made `.slice(0, 1)` drop the new `×5` boost beat and fold `+1,904` back into `weapon:greedy-chest`. Keep the boost beat, then re-run `scenes:write`. Twin demos must also show the badged partner popping once `twinOf` is bidirectional.

#### F. Round 6 Fix Notes (`wt/r6-fix`)
1. **Split "burst now, board later" items into two beats:** `world-brush:A/:B` deal their burst in Phase C (`Brush stroke: +N damage!`, before Echoes, so a lethal burst KOs cleanly and the KO guard keeps it silent on a killing Match), then a Phase-E `board` beat paints and converts with the real `affectedSlots`. Never describe a board change in a beat that runs before the change lands.
2. **Predicates beat per-call-site guards:** `isMirrorSplitterCard` and the new `isLiveOilCard` both return `false` for unmatchable (Crystal/Frost/Steel) cards, so every Laser bend, Oil Fire, `oiledSlots` resync and Phase-E count inherits the fix. `enemyEngine.isProtectedTargetSlot` also protects Mirror/Oil cards from Frost locks, and opening Crystal locks prefer cards without weapon marks.
3. **Keep `twinOf` symmetric in ONE place plus a resync pass:** `makeRefilledCard` stamps the source back, and `resyncBoardMetadataSlots` mirrors any one-way pointer. `itemScene` `sayAfter` counts only newly dealt Twins (`!beforeById.has`), because the old partner now wears the badge too.
4. **"Can this craft still do anything" is not the same as "may the Shop stock it":** `labCraftHasEffect` (effect + Pure Optics guard) is what Shop buttons and Auto-Buy re-check after same-shelf purchases; `canOfferCraft` adds the Floor-2 first-shop tile rule on top. Gating the buy button on `canOfferCraft` broke the first-shop tile flow.
5. **Reactive damage paths share `reactiveBossPhaseFloor`:** the Phoenix wipe and its Money Cannon shot now use the same Phase-2 floor as `resolveLabMatch`.
6. **Never shrink human-tested timing windows to fit stale copy (Balance Gate caught Sly Fox `-39 pts`):** Shrinking `isFastMatch` from `foxFastWindowMs` (`7s` on 2–3 traits, `10s` on 4 traits + Match #1 free) to flat `5s` made `war-drum`/`lightning-tail`/`speed-sparks`/`tempo-engine` dead on Floors 3–6 for real human players and crashed Sly Fox from `76%` → `37%` Standard. Keep human-playable trait-scaled timing in the engine and update card/HUD/glossary copy to state it truthfully.
7. **Move ALL members of a shared `Math.max` budget together when refactoring Wave-0 → Phase E (Balance Gate caught Chill Capybara `100%`):** Leaving Chill Capybara on Wave-0 `boltRefillCount = 2` while moving `rally-horn` (`2`) and `overvolt-coil` (`3`) to separate Phase-E counters turned `Math.max(2, 2, 3) = 3` into additive `2 + 2 + 3 = 7` bolts/Match. Keep all three in one shared Phase-E `pendingBoltRefillPool = Math.max(...)` and subtract naturally refilled bolts in `matchedSlots`.

---

## Round 7 — `v0.1.535` Clean Port Learnings
*(Clean 4-porter rebase onto `v0.1.534` Calm Fight Top + `v0.1.535` Lv 1–5 Weapon Upgrades & 30 Promoted Union-Relics.)*

1. **Preserve upstream `v0.1.535` balanced hero constants dynamically instead of reverting or splitting rules:** Keep `v0.1.535`'s unified Fast Match window (`HERO.foxFastMs = 8000`, `HERO.foxFast4tMs = 12000`, + Match 1 always counts via `foxFastWindowMs`) across ALL Fast Match gear and Sly Fox, and keep March Hare's `HERO.hareOnBeat = 3` / `HERO.hareSalvoReplays = 5` wired dynamically across engine, `heroRules.ts`, `itemBullets.ts`, `itemHow.ts`, `LabBullets.tsx`, and `itemScene.ts` — one rule for players, zero balance regressions.
2. **From `@port-term-nonlab` (`b1602420`):** Always diff `.tsx` test counterparts against upstream before porting from an older ref (`labBigNumber.test.tsx` dropped `homeOf`/`onLand` in `v0.1.534`), and remember new `v0.1.534` modules like `foeNow.ts` are directly asserted by `__tests__/labFightTop.test.tsx`.
3. **From `@port-ui-art` (`399329a3`):** On `v0.1.534` Calm Fight Top, `LabFightHud`'s tapped hero inspect `? Info` button must call `setInspect(null)` before `onExplainHero()` so the banner does not linger beneath the modal; `boardViewOf` maps `dareRuntime.lethalTrap.dareId` → `lethalTrap.kind`; and `src/fx/types.ts` no longer needs `union:` anchors on `v0.1.535`.
4. **From `@port-copy-demo` (`0d24343d`):** Always interpolate hero balance constants (`HERO.foxWeaponRepeats`, `HERO.hareOnBeat`, `HERO.hareSalvoReplays`, `HERO.foxFastMs`/`foxFast4tMs`) across `engine.ts` `causeText`, `itemBullets.ts`, `weaponUpgrades.ts`, `itemHow.ts`, and `itemScene.ts` (`v0.1.535` left Sly Fox's `causeText` hardcoded to `"All Weapons fire 2×"` despite `HERO.foxWeaponRepeats === 4`); keep `sayBeat`'s `'board'` guard scoped to `s.sourceRef === 'board' && s.kind === 'match'` so non-match board steps still narrate; and check `weaponUpgrades.ts` for honest red downsides & unused glossary tags on every Lv 1–5 weapon branch.
5. **From `@port-engine` (`a949aeac`):**
   - When an evolved weapon's Lv 2–5 upgrade count exceeds its primary target pool (e.g., `clone-mirror:B` `evoBHoloCount` `[2,3,4,5,7]` > `copies` `[2,2,3,4,5]`), spill extra upgrades onto eligible pool cards so Lv 2–5 always deliver the card-promised count.
   - Audit promoted Relic `to` tags against real engine effects (`union-gilded-canvas` had phantom `'holo'` even though it turns 2 cards Gold, never Holo — trimming `'holo'` from `catalog.ts` prevents dead `holo-mint`/`holo-fuse` Shop/Auto-Buy offers).
   - `understudy:A` at Lv 3 copies each adjacent weapon twice (`evoACopyCount[2] === 2`), and `trash-compactor:A` retains its honest red board-shrink downside in `summarizeLabBuild`.
6. **Balance Gate learnings on `v0.1.535` (real-player 100-climb check):**
   - **Keep additive guaranteed procs on Lv 1–5 weapons (`prismatic-ray`, `blast-powder`, `flint-spark`):** Subtracting a weapon's own Lv 1–5 passive `%` (`35%→70%`) whenever its conditional guaranteed proc fires (`isRainbow`/`allCircles`/`allOrange`) broke Lv 1→5 scaling on the weapon's own signature Match and dropped `Emperor Penguin` `-11 pts` (`71% → 60%`) and `Monkey` `-9 pts`. Keep guaranteed procs additive on top of regular `%` rolls and state `+1 Laser on a Rainbow` / `+1 Blast on 3 circles` / `+1 Fire on 3 orange cards` honestly in `weaponUpgrades.ts` & `itemHow.ts`.
   - **Wire `HERO.hareSalvoReplays = 3` to match `v0.1.535`'s actual runtime 3× salvo:** `v0.1.535` had an unused `5` in `heroNumbers.ts` while `engine.ts` ran `3×`; setting `HERO.hareSalvoReplays = 3` and interpolating it dynamically everywhere restores `March Hare`'s balanced curve (`84%` Std / `30%` Chal) with 100% engine-copy truth.
   - **Unify ALL 7 Phase-E bolt refillers in ONE `pendingBoltRefillPool = Math.max(...)` and cap `overvolt-coil` `refillBolts` at `[2, 2, 3, 3, 3]`:** `v0.1.535` had `refillBolts: [3, 3, 4, 5, 7]` silently truncated to 3 by Wave-0 `matchedSlots`; moving bolt refills to Phase E (so Lasers/AoE don't eat fresh bolts) made `overvolt-coil` Lv 3–5 spill 4–7 bolts into untouched cards and catapulted `Chill Capybara` to `98% Std / 83% Chal`. Unifying all 7 bolt refillers (`Chill Capybara`, `rally-horn`, `overvolt-coil`, `arc-conductor`, `union-arc-pinball`, `union-storm-beam`, `union-storm-magnet`) into one Phase-E `Math.max` pool and setting `overvolt-coil` `refillBolts: [2, 2, 3, 3, 3]` keeps Phase-E bolt survival 100% honest while landing `Chill Capybara` right on target (`97% Std / 69% flawless / 52% Chal`).
   - **Keep `Emperor Penguin` `HERO.penguinOther = 0.80` (dynamically interpolated in `itemBullets.ts`):** Restores `Emperor Penguin` to `77%` Standard (`27%` Challenging), keeping the 15-hero Standard spread comfortably inside the 20-point gate.
7. **Node 20 CI Jest Fake-Timer Teardown Rule (caught hung CI run `#582`):** In any Jest suite using `jest.useFakeTimers()` alongside React components that arm recursive timers (`LabItemExplain` / `LabItemDemo`), always call `s.unmount()` explicitly inside every test before `afterEach(() => jest.useRealTimers())` runs; otherwise Node 20 (used in GitHub Actions `deploy.yml`) deadlocks during teardown while passing on Node 26. Do **not** call manual `cleanup()` inside `afterEach` alongside React 19 `react-test-renderer` (double cleanup breaks subsequent `render()` calls with `Can't access .root on unmounted test renderer`).

### G. Round 7 Audit & Fix Learnings (`v0.1.535`–`v0.1.538` Parity + Lv 1–5 + Promoted Relics + Calm Top)

1. **Lv 1–5 hard-cap & evo-dominance CI tests:** Every weapon's Lv 1–5 table in `src/lab/weaponUpgrades.ts` must respect real runtime caps (e.g., `echo-stone:B` lifted `3.5` cap; `keen-dagger:A` smooth Crit overflow above `200%`; `wild-card` `Math.min(0.65, ...)` scaled by `wildRefillCopies`; `overvolt-coil` `[2,2,3,3,3]` honest refill) AND guarantee evolved branches strictly dominate Base at every level (`__tests__/labItemBullets.test.ts` now enforces column parity & evo dominance in CI).
2. **Single-source `LAB_MAX_SHIELDS = 8`:** Never hardcode `5` for Shield caps (`runSave.ts:sanitizeFight`, `applyCoopLabGift`, `summitPeakHarness.ts`, `autoBuy.ts` must all import `LAB_MAX_SHIELDS`).
3. **Promoted `relic:union-*` detachment checklist:** When Unions become standalone Tier-4 Relics, audit all 6 layers together: (a) Phase-E board seeders (`union-gilded-dragon`, `union-twin-kaleidoscope`, `union-mural-master`, `union-bounty-corral`, `union-gilded-canvas`, `union-confetti-keg`), (b) dedicated durable counters (`run.attrs.frostbiteShivDmg` never halved on mistakes), (c) ordering vs paired relics (`union-crushed-bulwark` before `union-bulwark-anvil`), (d) `hasAnyLaserGear` / `SELF_ENABLING_RELIC_IDS` / `REAL_BLAST_SOURCES` / `autoBuy.ts` gating, (e) `story.ts` & `itemHow.ts` prose, and (f) real-board demo recipes firing the Relic itself.
4. **Uniform `isLive*Card` across all 3 pop-off stamps (`mirror`, `oil`, `powder`):** Gate `isLabCardMarked`, `enqueuePopOffStampsForWave`, Blast origin picking, `union-chain-crater`, and Phase-E Mine replenishment on `!isCardUnmatchable(c)` (`isLiveMineCard` beside `isLiveOilCard`), and protect `stamps?.length`, `retriggerCount`, `isWild`, and `hasLabWildMask` in `enemyEngine.ts:isProtectedTargetSlot` and `engine.ts:carriesOpeningWeaponMark`.
5. **Reactive HP clamp must still run Mid-Fight Trait Shift + Hidden Chest + `foeTierDamageMult`:** Inside `applyReactiveDefenseEffects` (`phoenix-feather`, reactive Money Cannon), check `!defer && foeHp > 0 && !traitShifted && foeHp <= foeMaxHp * shiftAtHpPct` so reactive wipes never skip a Peak Boss Phase 2 shift, award `hiddenChestSlot` if wiped (`'lorc/locked-chest'`), and apply `foeTierDamageMult` (`silver-bullet`) consistently.
6. **Echo `setParts` / `setPrices` parity & Hero live-stat attribution:** Re-evaluate `when === 'rainbow'` `setPrices` against `t.isRainbow` on Echoes, carry `...setPriceParts`, `...statsBefore.damageParts`, `bossHunterMult`, `fighter:Crafty Platypus`, and `fighter:Panda` onto Echo `setParts`, and keep `Panda`'s `×2.6` in `computeLabLiveStats().baseDamageMult` + `damageParts` so reactive wipes and UI readouts match.
7. **Post-solvency hooks in `finalizeLabBoardState`:** Any relic or hero invariant that depends on board solvency swaps (`double-dip-sap` board boosts, Corgi `ensureCorgiGoldenBall` after `applyLabMistake` & `tickLabFightEnemy`) must run inside/after solvency swaps rather than only at floor start.
8. **Big Brain `hitNext`-before-breather & Trap #2 fallback:** In `bigBrainEngine.ts`, advance `hitNext` before breather floors (`color-waltz`, `count-cadence`, `shape-carousel`) and keep a defusal reward fallback when Trap #2 clears without re-arming (`!rearmed.armed`).
9. **Calm Top UI & Modal Stack Hygiene:**
   - Gate keyboard fight hotkeys on `!itemExplain.isOpen` so opening `? Info` never triggers board card picks or actions underneath.
   - Keep internal modal back-stacks guarded (`LabHeroCard.tsx:41` `onRequestClose={() => { if (!explainOpen) onClose(); }}`) so hardware/Escape close dismisses `? Info` first instead of closing the underlying card.
   - Never nest `<Pressable>`/`<button>` inside another `<Pressable>`/`<button>` on RN Web (causes invalid HTML hydration & double-click bugs) — place sibling `? Info` buttons beside the trigger or inside a non-button wrapper.
   - Keep bespoke weapon/stamp art icons synced atomically across `Icon.tsx`, `cardMarks.ts`, `catalog.ts`, `itemBullets.ts`, `story.ts`, `engine.ts`, and `weaponProfiles.ts` (`'trioevo/proximity-mine'` replacing `'lorc/time-bomb'` for Proximity Mine / Mine stamps while leaving enemy Bomb traps on `'lorc/time-bomb'`).
   - **Never force a sole tray chip past `room` when other badges occupy the bottom rail (`Card.tsx` `soleChip`):** `soleChip` must require `!hasOtherBottomItems || leftChips[0].width <= room` (and gate the `+1` overflow pill on `shownCount > 0 || PILL_W <= room`), otherwise crowded 9–18-card boards overlap `card-marked-badge` onto `card-power-badge`/`card-coin-badge` and `card-sticky-badge` onto `card-mark-mirror` (caught by `e2e/card-badges.spec.ts`!).


