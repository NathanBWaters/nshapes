# TrioEvo

A roguelike deckbuilding match-three puzzle game for iOS, Android, and Web, built with Expo/React Native.

> **Git, Worktree & Shipping Rule (CRITICAL):** Multiple agents work on this repo in parallel. **Before making any file edit**, follow the **Parallel Worktree Flow** in [AGENTS.md](./AGENTS.md): if you are in the shared main checkout (`[ -d .git ]`), never edit files there — create an isolated sibling worktree (`../trioevo-wt-<slug>` from `origin/main`, cloning `node_modules` with `cp -c -R` and copying `.env*`), rebase onto `origin/main`, increment the patch version in `package.json`, run `npm run verify:guardrails && npm run test:fast`, commit, push via `git push origin HEAD:main`, confirm `npm run verify:ci -- <pushed-sha>` succeeds on GitHub Actions (enforced by `.githooks/pre-push` and `.agents/hooks.json`), and clean up the temporary worktree before finishing. Nothing is live in production — never leave completed work uncommitted or ask permission to push.

## Game Overview

TrioEvo combines the classic SET card matching game with roguelike progression mechanics. The game offers two modes: **Adventure Mode** (a map-based campaign where every level teaches one new mechanic) and **Free Play** (a customizable practice mode).

### Core Mechanics

**Card Attributes:** Cards are defined by up to **5 attributes**, each with 3 possible values:

1. **Shape** (Diamond, Squiggle, Oval)
2. **Color** (Red, Green, Purple)
3. **Number** (1, 2, 3)
4. **Shading** (Solid, Striped, Open)
5. **Background Color** (High-contrast variants)

**The SET Rule:** A valid match requires 3 cards where **each active attribute** is either **all the same** OR **all different** across the three cards.

**Invalid Match Mechanic:** When a player selects 3 cards that do NOT form a valid SET:
* The player loses 1 health (heart) (unless an Overshield blocks the hit, or Bandit Raccoon's Forgery Stamp converts an exact 1-trait near-miss into a Contraband Match)
* The 3 selected cards are **removed** from the board and replaced with new cards
* This creates a strategic "sacrifice" option—stuck players can spend health to cycle in new cards

### Game Modes

**Adventure Mode** - Map campaign (Angry Birds / Bloons map + Vampire Survivors meta-progression):

> **Full documentation:** [docs/adventure-design.md](./docs/adventure-design.md) and the v3 build spec [docs/adventure-v3-design.md](./docs/adventure-v3-design.md). All code lives in `src/adventure/` and is **data-driven**: edit `src/adventure/data/*.ts`, not the engine.

* A tappable map of 5 star-gated worlds (8 / 9 / 10 / 11 / 5 main levels) with **secret side paths** (`branchOf`, which can chain): a side path is not on the map at all until it opens (★★ on its parent, or its own `opensAt`), then it is revealed after the result and draws itself onto the map once. Side paths are elites, **fighter trials** that teach a newly recruited fighter, or practice. Each node opens a preview: foe, difficulty, star goals, rewards, fighter and weapon loadout, armed evolutions and hazards.
* **The Back Field (1-4D):** the surprise behind 1-4. Any clear of 1-4 opens a Training Dummy with endless health, no clock and no move limit (`rules.sandbox`): hearts refill, everything learned so far is on, nothing is banked, and the player leaves with Done. It lives in `PRACTICE_LEVELS`, outside the campaign's `LEVELS`.
* **One new mechanic per level**, and the level that introduces a mechanic rewards *using* it: its ★★★ challenge asks for it (e.g. "use 3 hints") and its ★★ reward makes that easier. 1-1 is bare: 2 traits, no gear, can't be lost.
* **Teaching: show, then say** (`src/adventure/coach.ts`). The board lights the cards; the fighter says one short line (about 60 characters) from the battle stage. 1-1 is a walk-through: 3 of one colour, 3 of one shape, 3 with nothing in common, then "your turn". A wrong pick is explained with the cards that were picked ("Almost! Color was 2 red + 1 green.") and per-trait ✓/✗ pills. Each mechanic's opening line is its `coach` field in `data/mechanics.ts`.
* **Passing remarks** (`coach.ts` `fightRemarks`): once per fight each, and only into silence, the fighter says how it is going ("Halfway there!", "Prickle is wobbling!", "One heart left. Careful!", the ★★★ goal done, a run of quick Sets), plus "Last move. Make it count!" and "One more Set does it!" in World 1.
* **Stuck help** (`data/rules.ts` `ASSIST_RULES`, `coach.ts` `assistStepsFor`): in Worlds 1–2, when no Set has been made for a while, the companion lights a Set one card at a time (1-1: 5/9/13 s; World 1: 8/14/20 s on two traits, 12/20/28 s on three; World 2: two cards at 20/34 s). It prefers a Set that moves the level's ★★★ challenge, costs nothing, is off from World 3, and a foe that disables auto-hints disables it.
* **Shading Surge (Worlds 3–5):** boards play on 3 traits with every card solid; every 45s of clock, shading switches on for 15s and every Set's base damage is ×5 (3 → 15; "next Set ×2" etc. stack on top). Background is not used in Adventure. Numbers in `SURGE_RULES` (`src/adventure/data/rules.ts`).
* **Stars:** ★ survive · ★★ knock out every foe · ★★★ knock out + challenge (1-1 scores accuracy). Stars are also the skill-tree currency (spent stars never re-lock worlds).
* **Rewards:** every star pays coins; some also unlock a weapon, fighter, evolution or campaign system, hidden as a silhouette until earned.
* **One rule vocabulary** (`src/adventure/rules/types.ts`, interpreted by `rules/engine.ts`): fighter passives, skill-tree nodes, adventure weapons, and evolutions are all data written as `Rule` (trigger + conditions + effects) and `Modifiers`, so any source can chain into any other (a heal can cause an explosion, an explosion can add a Combo step).
* **Fighters** (`data/fighters.ts`, `data/passives.ts`): no starting gear; each has two passives that change how you play (e.g. Sly Fox: Combo + Hot Streak; Badger: Grudge + Thick Hide).
* **Skill trees** (`data/skillTrees.ts`): Clair Obscur–style webs, 23–24 nodes per fighter in a unique shape (paw, lightning tail, burrows, snowflake, bone, braided waves). Buy any node linked to one you own (or to a passive) with stars; every fighter spends every star earned (no shared pool), and a full tree costs `TREE_BUDGET` = campaign stars − 8 (160 of 168), derived from the level list so adding levels scales costs; branches fork and rejoin; one capstone per fighter is sealed until 56★ earned. Refunds are free (single nodes when nothing hangs off them, or the whole fighter).
* **Weapon Belt (Charms):** charms are your whole weapon loadout, 3 slots (up to 6 with World 1/2 bosses + the Workshop's Charm Belt).
* **Evolutions** (`data/weaponEvolutions.ts`): **3 per Armory weapon (168 across 56 weapons)**. Each has its own twist (finales, cashing in hints/shields, gold/power conversion, free mistakes, board cleanses, scaling damage), not just "A also does B". Refills may spawn the Catalyst card (chance = evolution likelihood, raised by Evolution Lab and Catalyst Prism); matching it starts a power state. `__tests__/adventureEvolutions.test.ts` keeps the roster honest.
* **Long rounds from World 2:** foes have double HP and clocks double time (`LONG_ROUNDS` in `data/levels.ts`), so builds have time to snowball.
* **Hazards** (`LevelRules.hazards`): Time Bombs (match before the fuse runs out) from 1-7, Snares (matching it hurts; matching the card its arrow points at defuses it) from 2-2.
* **Coins** drop from matches, bank even on a loss (not on retreat), and are spent at **Camp** (Workshop upgrades and weapon tuning).
* **Weapon growth** (`data/weaponGrowth.ts`, `engine/growth.ts`): every weapon but Blast Powder, Field Stone and Growth Seed has something to look for in a fight (a Set at full hearts, two corner cards, an all-red mistake, its own payout). Each time, it gains a stack that raises one of its numbers, a standing modifier, or does something at once, until the fight ends. Damage weapons grow sideways and a little; support weapons are the ones that take off. Growth belongs to the weapon alone: evolutions do not change it. The belt shows each weapon's stacks; the explainer's Scaling line says what it grows on (in the Armory the explainer is docked at the bottom).
* **Camp** (`components/Camp.tsx`) opens on a menu of sections: Fighters, Armory, Workshop, **Bounties** and **History**, plus the sound and effects switches. The map's top bar holds only back, stars and coins; its dock is Guide · Play · Camp.
* **Battle history** (`history.ts`, stored apart from the save): every battle is recorded with its **damage per minute** (damage over the fight clock), shown on the results screen against the best on that level and listed at Camp → History with a DPM timeline chart, damage split bar, and persisted `FightReplay` logs for recent fights.
* Adventure-only weapons (`data/adventureWeapons.ts`, e.g. War Drum, Amplifier Coil, Piñata) join the Armory through `getArmoryWeapon`; Free Play doesn't use them.
* **Weapons in Adventure:** every weapon does something visible alone at level 1, support weapons also hit the foe, and weapons that react to another effect bring a little of it themselves. Adventure's numbers for the shared weapons live in `src/adventure/data/weaponTuning.ts` (Free Play's stay in `gameDefinitions.ts`).
* **Trick weapons** (`src/adventure/engine/gear.ts`): Magnet, Bounty Poster, Mirror Shard, Odd One Out, Collector's Album, Snowball, Glass Sword, Devil's Bargain, Tightrope, Wild Card, Understudy, Encore Mask, and the **board gambles** that make the board harder for a bigger payoff: Cursed Idol, Chain Gang, Thorn Bush, Rust, Tar Pit, Decoy, Long Fuse, Ice Block, Greedy Chest, Hot Potato, Twin Seed, Fog Lantern. Live state shows as HUD chips or small card icons (Decoy is unmarked on purpose). Each sits in 3 evolution recipes.
* **Balance system** ([docs/balance-system.md](./docs/balance-system.md)): `src/adventure/balance/` measures every weapon and recipe as a with/without counterfactual at three stages and three skill tiers, against bands in `balance/targets.ts`. After changing a weapon, recipe or rule: run `npx jest __tests__/adventureBalanceLab.test.ts`, then `npm run balance:report` (writes `docs/balance-report.md`), then `npm run balance:levels`, and `npm run balance:tune` if levels drifted.
* **Evolutions:** matching the Catalyst hits the foe for 10 and starts 30 seconds in which every Set deals ×1.5 and +2, on top of the recipe's own rules.
* **Power** (`src/adventure/data/weaponPower.ts`): every weapon's Scaling feeds a fight-wide damage multiplier (HUD `POWER ×N`). Targets on a 3-minute endgame fight vs no gear: one weapon ≈ ×10, a recipe pair ≈ ×50, a full build ≈ ×300 (`__tests__/adventurePower.test.ts`; retune with `POWER_TUNE=1 npx jest __tests__/adventurePowerTuner.test.ts`).
* Balance is checked by headless bots: `ADVENTURE_BALANCE_REPORT=1 npx jest __tests__/adventureBalance.test.ts`. `__tests__/adventureBuilds.test.ts` checks that no build runs away and that no evolution is a dead pick. They play every level as two players (see [balance-philosophy.md](./docs/balance-philosophy.md)): a **bare** player (no stars, coins or recipe chasing; target wins 50/30/10/0/0% by world) and an **invested** one (every star, the Workshop maxed, a solid recipe build; 97/90/80/70/50%). `__tests__/adventureBuilds.test.ts` sweeps every weapon pair, evolution, full tree and random endgame build for broken combinations.
* The legacy 10-round adventure flow is still in `Game.tsx` but is no longer reachable from the main menu.

**Free Play Mode** - Relaxed Practice:

* **Difficulty Selector:** Choose the number of active attributes before starting:
* **Easy:** 2 Attributes
* **Medium:** 3 Attributes
* **Hard:** 4 Attributes
* **Omega Brained:** 5 Attributes

* No timer, no score targets—continuous endless gameplay.

## Analytics

> **Full documentation:** [docs/analytics.md](./docs/analytics.md)

TrioEvo follows the **minimal wide-event** game telemetry standard (`src/analytics/`): normal gameplay sends only `app_opened` (on session start/launch) and **one wide `fight_ended` event per finished round/fight** across Adventure (`level_order`, foe/fighter/gear/shop choices `offered`/`picked`/`bought`/`rerolls`, tempo `median_find_ms`/`max_drought_ms`, close-call & `died_with_hints` flags, `recording` + `save` for exact replay via `FIGHTS=fights.json npm run fights:replay`), Free Play, and Classic modes. Player enjoyment (`👍`/`👎` `fun_rating` + feedback `fun_tags`) and `replay_opened` are **merged in place** into the staged `fight_ended` event before commit/flush (or fall back to `fight_rated` only when editing older already-flushed battles in Camp → History).

* **User identity & journey:** Anonymous MMKV `installId` + shareable `playerCode` (`TRIO-XXXXXXXX`), rolling 30-minute `$session_id` (`session_fight_index`), server-derived `$set`/`$set_once` properties and `journey_stage` (`new_player` → `onboarding` → `early_adventure` → `mid_adventure` → `late_adventure` → `veteran`, plus `free_play_explorer`), optional `identifyPlayer` account linking (`$identify`), and user opt-out toggles in both Camp Settings and Classic Options. No personal data is collected.
* **Dashboards & Balance Engine:** `src/analytics/dashboardEngine.ts` computes D0–D30 cohort retention, campaign progression funnels + churn wall scores, Simpson's-Paradox-adjusted weapon/fighter/evolution balance tables, and enjoyment vs friction segments. Inspect interactively at **`/dev/analytics`** or sync 4 HogQL dashboards (17 insights) to PostHog project `738615` via `npm run analytics:export` and `npm run analytics:posthog:sync`.
* **Keep the engine deterministic.** All randomness in a fight goes through `d._rng`; foe effects' `Math.random` is seeded by `withFoeDice` in `engine/run.ts`. `__tests__/adventureReplay.test.ts` replays a bot fight on every level and fails if anything leaks.

## Weapon System

> **Full documentation:** [specs/weapons-design.md](./specs/weapons-design.md)

The `WEAPONS` array in `src/utils/gameDefinitions.ts` is the roster (34 weapons). **One item per weapon, and each does one thing:** combinations of two effects are evolutions, not items (Entropy Engine is now an evolution). Adventure has no rarities: every weapon starts solid at level 1 and grows two ways (`src/adventure/data/weaponStats.ts`): **levels 1-5 are found in the world** (repeat star/bounty rewards; each adds the flat `perLevel` gain to every number), and **Workshop tuning** multiplies one number (×1.1/×1.2/×1.35/×1.5). Old saves map removed ids through `LEGACY_WEAPON_IDS`.

**Key Mechanics:**
* **Stacking:** In Free Play, copies of the same weapon stack additively (3x 10% = 30%). Adventure fights never offer a weapon you already hold
* **Independent Rolls:** Destructive effects (Laser, Time Drop) roll separately per weapon
* **Max Count:** Some weapons limited to 1 copy (Mystic Sight, Chain Reaction)
* **Purchase:** Buy in shop between rounds; choose free weapon on level up

**Card States:**
* **Holographic:** 2x points when matched
* **On Fire:** Burns after 0.25s, 10% spread chance
* **Connected:** Part of a connector weapon link

## Explaining weapons (IMPORTANT)

A weapon is explained by ONE card, `src/adventure/components/WeaponExplainer.tsx`, used before a fight (level preview, under the charms) and after it (fight replay, "Your gear this fight", with what the weapon did). Never write a second weapon description UI: use this card.

* **What it does** comes from the weapon itself (`description`, built from its current numbers). Never hand-copy numbers into other text.
* **When it works, what to look for on a card, how to play it** come from the weapon's row in `src/adventure/data/weaponGuide.ts`. The same row tells the fight replay and the band which fight events the weapon caused (`events`, `calls`).
* **Adding a weapon:** add its row to `weaponGuide.ts` (and `weaponRoles.ts`, `src/audio/voices.ts`). `__tests__/weaponGuide.test.tsx` fails for any Armory weapon without a guide row, a role, a voice or a description, and renders the card for every weapon.
* **If the weapon marks a card,** put the same icon and colour in its guide row's `look` that `Card.tsx` draws.

## Sound (IMPORTANT)

> **Full documentation:** [docs/sound-design.md](./docs/sound-design.md). Sound studio: `/dev/sound`.

Adventure's sound is one adaptive score, synthesized live in `src/audio/` (no audio files, web only). Everything is written in scale steps and lands on the beat, so every sound is in key with the music.

* **The music shows the state of the fight** (hearts, clock, foe HP, streak, evolutions, what is on the board). `src/audio/director.ts` is the only place that decides what a state sounds like.
* **Every weapon has a voice** (`src/audio/voices.ts`): when you add a weapon, add its row (instrument, riff, why). Unvoiced weapons fail `__tests__/audioScore.test.ts`.
* **Every run event has a cue** (`src/audio/fightAudio.ts` `EVENT_CUE`, a full Record): when you add a `RunEventType`, give it a row.
* **Never play a raw frequency in a fight.** Use a cue (`band.cue`), in scale steps, so it stays in key.

## Fight effects (IMPORTANT)

> **Full documentation:** [docs/fx-design.md](./docs/fx-design.md). Effects studio: `/dev/fx`.

Everything that happens in an Adventure fight is SHOWN: one move plays as a cascade over the board and HUD (`src/adventure/fx/`), in step with the band, and the fight clock stands still while it plays.

* **Every run event has a look** (`src/adventure/fx/catalog.ts` `EVENT_FX`, a full Record): when you add a `RunEventType`, give it a row (and its sound row in `EVENT_CUE`). `__tests__/fightFx.test.tsx` fails an empty row.
* **Events say where they happened:** if an event touches cards, pass `{ slots, cards }` to `emit` (`engine/fight.ts`) so the effect plays on those cards.
* **A Set's own cards are thrown at the foe** (`fx/visuals.tsx` `Ghost` `'throw'`): `AdventureRun` hands the stage the cards of the Set's lead hit, the board keeps the scored card under the flying copy for a moment (`CardLeaving`), and the hit lands as a burst with the big number (a word in front of it, "RAINBOW", rides on top as a small tag). The board shows no per-card reward text in Adventure (`GameBoard` `quietRewards`).
* **The fighter's words live on the battle stage** (`components/StageBubble.tsx`), which keeps their room, so the board never moves when the words change. Cards are dealt in, lift when picked and hop while pointed out (`src/components/CardMotion.tsx`); never use a border for any of that.
* **The same effect looks the same whoever caused it.** Do not draw a second laser; add to the catalog row or the shared pieces in `fx/visuals.tsx`.
* **Never animate fight feedback inside `AdventureRun.tsx`.** HUD parts are `<Anchor name="…">`; the stage aims at them and makes them jump.
* **A row is `damage` only if its amount was dealt right then.** Bonuses inside the Set's hit carry no damage of their own (or the HP bar drops twice).
* **The clock waits for the player's own moves** (`fx.busy`). Events the clock itself causes are emitted with `clock: true` (every `TICK`) and play while it runs; rows that repeat (`ambient`) never hold it either.
* Players can turn effects off (Pause → Effects); the code path is the same script with `reduced: true`.

## Motion (IMPORTANT)

> **Full documentation:** the `motion-loop` skill, [.agents/skills/motion-loop/SKILL.md](./.agents/skills/motion-loop/SKILL.md) (linked into `.claude/skills/`, so `/motion-loop` works). Doing many surfaces with sub-agents: `motion-sweep`.

A model cannot watch an animation, so every motion change goes round one loop: capture the real animation frame by frame, read the frames and the measurements, write notes in frames, decide in numbers, change the code, capture again.

* **No motion change is done until its frames have been read, before and after.** `npm run motion:capture -- <shot> --label before` (`scripts/motion/`) drives the web build on a virtual clock, one 16 ms frame at a time, and writes `motion-out/<shot>/<label>/`: `report.md` (who moved, on what curve, from which frame, plus hints such as LINEAR, POP-IN, DEAD-STRETCH), `contact.png` and `strip.png`. `npm run motion:sheet -- --compare <before> <after>` puts two captures one above the other.
* **Numbers come from `src/utils/motion.ts`** (`MS`, `EASE`, `SPRING`, `STAGGER`, `SCALE`, `SQUASH`): a literal duration or curve at a call site is a decision nobody made. What each is for: the skill's `references/numbers.md`.
* **Every surface has a shot** (`scripts/motion/shots/<area>.mjs`, `npm run motion:shots`). `fx:<event>` plays any fight event in the effects studio; `fight-set`, `fight-miss`, `fight-open`, `fight-win` are real fights. Add a shot in the same change as a new animation: it is how the next agent sees it.
* **The ledger** ([docs/motion/ledger.md](./docs/motion/ledger.md)) lists every surface of the game with its priority, problems, shot, status and scores; reviews are in `docs/motion/reviews/`, the audit of every animation in `docs/motion/inventory/`.
* **House rules:** enter with ease-out, leave with ease-in in two thirds of the time, linear only for rotation, progress and loop phase; one hero move per beat; position and scale may bounce, opacity never; an effect starts on the frame that causes it; a sound lands on its picture's frame or one after, never before; reduced motion drops the movement and keeps the meaning.

## Card Visual Rules (IMPORTANT)

**Borders/outlines are EXCLUSIVELY for selection.** Never use card borders or outlines to indicate any other state (fire, connections, etc.).

**State indicators use small icons** in the bottom left corner of cards:
* Icons are ~1/5 the size of the card shapes (about 10-14px)
* Multiple states can stack horizontally
* Current icons:
  * 🔥 Fire: `lorc/campfire` (red)
  * 🔗 Connection: `lorc/linked-rings` (gray)
  * 🧲 Magnet mark: `lorc/magnet` (red)
  * ♊ Twin: `delapouite/gemini` (purple)
  * Board gambles: curse `lorc/cursed-star`, chain `lorc/crossed-chains`, thorns `lorc/thorny-vine`, rust `delapouite/rusty-sword`, tar `delapouite/sticky-boot`, fuse `delapouite/time-dynamite`, ice `lorc/ice-cube`, chest `delapouite/mimic-chest`, hot potato `delapouite/potato`

Cursed and frozen cards are out of play: they get a colour wash over the card (never a border).

This rule ensures visual consistency and prevents confusion with selection state.

## Key Features

* 6 playable characters (Orange Tabby, Sly Fox, Emperor Penguin unlocked by default in `storage.ts`; Corgi, Pelican, Badger locked)
* Weapon roster in `WEAPONS` (see [weapons-design.md](./specs/weapons-design.md))
* Grace auto-use system (prevents health loss on near-misses)
* Match trigger effects (healing, hints, time, graces, explosions, lasers, fire)
* Auto-hint system (shows 1 card from valid set after idle time)
* Options menu with sound toggle (persisted to MMKV storage)

### UI Features

* **Inventory Bar:** Horizontal scrollable bar at top of Shop and Level Up screens showing all collected weapons
* **Stats Preview:** Shop and Level Up show before→after stat comparison when viewing weapons
* **Double-Tap Purchase:** Double-tap a weapon in the shop to instantly purchase (no confirmation)
* **Free Indicator:** Level Up screen clearly shows rewards are free with "FREE" badge and banner
* **Menu Pause:** Timer pauses when the game menu is open

## Notes

* **Enemy selection is skipped.** The game goes directly from character selection to the round phase.
* **Shop shows only weapons.** Items have been replaced by the weapon system.
* **Level-up shows only weapons.** No stat upgrade options.

## Tech Stack

* **Expo 54** with Expo Router
* **React Native** for iOS, Android, and Web
* **TypeScript**
* **NativeWind/TailwindCSS** for styling

## Project Structure

```
app/                        # Expo Router routes only
├── _layout.tsx             # Root navigation layout
├── index.tsx               # App entry point (home screen)
└── dev/                    # play, store, adventure, fighters, victory dev pages

src/                        # Shared code (imported via @/ alias)
├── adventure/              # Adventure Mode (data-driven; see docs/adventure-design.md)
├── heroes/                 # Painted paper heroes: art kits, faces, personalities, engine (see docs/heroes.md)
├── game/                   # Pure game rules: board, rounds, inventory, effect caps, round stats
├── hooks/                  # React hooks (timers, conductors, auto-hint, safe-area, reduced motion)
├── audio/                # Synth sound effects and songs
├── components/
│   ├── Game.tsx            # Main controller (handles game phases, weapon effects)
│   ├── GameBoard.tsx       # Card display (auto-hint system)
│   ├── Card.tsx            # Renders shapes, fills, holographic shimmer, fire effects
│   ├── WeaponShop.tsx      # Weapon purchase interface (double-tap, stats preview)
│   ├── LevelUp.tsx         # Weapon selection on level up (FREE indicator)
│   ├── InventoryBar.tsx    # Horizontal weapon inventory display
│   ├── CharacterUnlockScreen.tsx  # Character unlock celebration
│   ├── VictoryScreen.tsx   # End-game celebration screen
│   ├── OptionsMenu.tsx     # Sound settings modal
│   ├── RoundSummary.tsx
│   ├── creatures/          # Shared creature rig, motion and damage overlay
│   ├── fighters/ enemies/ weapons/  # Animated avatars
│   ├── illustration/       # SVG drawing primitives
│   └── ui/                 # Shared UI pieces
├── context/                # Tutorial and keyword-tooltip state
├── types.ts / types/       # Interfaces for Cards, Weapons, PlayerStats, enemies
└── utils/
    ├── gameDefinitions.ts  # Characters, weapons (WEAPONS array)
    ├── gameConfig.ts       # Game constants, default stats, difficulty progressions
    ├── gameUtils.ts        # Modular SET validation for N-attributes
    ├── matchResolution.ts  # What one successful Set does to the board (effects, links, echoes, rewards)
    ├── weaponEffects.ts    # Weapon trigger rolls (capped via src/game/effectCaps.ts)
    └── storage.ts          # MMKV persistence (settings, character unlocks, wins)

```

**Import Alias:** Use `@/` to import from `src/` (configured in `tsconfig.json`).

## Performance & Battery Guardrails (IMPORTANT)

* **React Compiler:** Enabled across Metro (`app.config.js` `experiments.reactCompiler: true`) and Jest (`babel.config.js`). Heavy avatar rigs (`EnemyAvatar`, `FighterAvatar`) also keep explicit `React.memo` boundaries and stable prop references across 4 Hz fight clock ticks.
* **Frame loops (`useGuardedFrameCallback`):** Never call Reanimated's `useFrameCallback` directly. Use `src/hooks/useGuardedFrameCallback.ts` (auto-gated on `useAppActive()` and tracked by `src/utils/perfWatchdog.ts`) with a leading `'worklet';` directive and zero object/array/closure allocations inside the callback.
* **Infinite Reanimated loops (`withRepeat(..., -1)`):** Animate only GPU-composited `transform`/`opacity` styles, gate on `useAppActive()`, and cancel with `cancelAnimation(...)` in effect cleanup.
* **Single lifecycle & audio gateways:** Subscribe to `AppState`/`visibilitychange`/`pagehide` only in `src/utils/appLifecycle.ts`, and instantiate `AudioContext` only in `src/audio/chip.ts`. Pair recurring `setInterval` timers with `useAppActive()` and `registerInterval(...)` from `src/utils/perfWatchdog.ts`.
* **Static AST & runtime checks:** Enforced by custom ESLint plugin `scripts/eslint-plugin-trioevo-perf.js` (`eslint.config.js`), `__tests__/performanceLifecycle.test.tsx`, `e2e/battery-budget.spec.ts` (Playwright + CDP CPU/layout/audio budgets), and CI (`.github/workflows/deploy.yml`). Run `npm run verify:guardrails` and `npm run test:e2e:battery`.

## Icon System (IMPORTANT)

The game uses SVG icons from `assets/icons/` with a **type-safe registry system**. Icons are organized by artist (e.g., `lorc/`, `delapouite/`, `caro-asercion/`).

### How Icons Work

1. **Icon Registry:** All icons must be imported and registered in `src/components/Icon.tsx`
2. **Type Safety:** The `IconName` type is a union of all registered icon paths
3. **Build-Time Validation:** TypeScript catches any invalid icon paths at compile time

### Adding a New Icon

When adding a new icon, you MUST do both steps:

```typescript
// 1. Add the import at the top of Icon.tsx
import MyNewIcon from '../../assets/icons/lorc/my-new-icon.svg';

// 2. Add to ICON_REGISTRY (inside the object)
const ICON_REGISTRY = {
  // ... existing icons
  'lorc/my-new-icon': MyNewIcon,  // Add this line
} as const satisfies Record<string, React.FC<SvgProps>>;
```

### Using Icons

```typescript
// Import IconName type when needed for type annotations
import Icon, { IconName } from './Icon';

// Use in JSX - TypeScript validates the name
<Icon name="lorc/cat" size={24} color={COLORS.slateCharcoal} />

// For typed objects containing icons
const myConfig: { icon: IconName } = {
  icon: 'lorc/cat',  // TypeScript validates this
};
```

### NEVER Do This

- **Never use a string icon path without adding it to ICON_REGISTRY first**
- **Never guess icon paths** - check `assets/icons/` for available SVGs
- **Never use `icon: string`** - always use `icon: IconName` for type safety

### Validation Commands

```bash
npm run typecheck        # Catches invalid icon paths
npm run validate:icons   # Verifies all registered icons have SVG files
```

### Icon Locations

- SVG files: `assets/icons/{artist}/{icon-name}.svg`
- Registry: `src/components/Icon.tsx` (ICON_REGISTRY)
- Type definitions: `src/types.ts` (uses IconName for Weapon, Character, etc.)

## Game Flow

**Adventure Mode:**

0. **First time only: the cold open.** Main Menu → Adventure → a three-beat **story** (`components/StoryIntro.tsx`, text in `data/story.ts`: a star fell on the Summit, its shards made the critters wild, the stars you earn are those shards) → straight into the 1-1 fight. No map, no preview and no lesson card before the first card is tapped.
1. Main Menu → Adventure → **Map** (frontier node bobs; your fighter stands beside it). The menu's Adventure button reads **Play** for a new player and **Continue · next foe · ★** for a returning one. On the map, each region's banner shows its star progress, the foes further down the road are shown dimmed (a gated region keeps its padlocks), and a small chest tags every level that still hides a reward.
2. Tap a foe → **Preview** (foe + taunt, skulls, rules, ★/★★/★★★ goals + rewards, fighter pick). **The preview is the lesson:** a level that teaches something new shows it there as a NEW card with its picture (`preview-lesson`), and Fight starts the fight. Only the evolutions lesson still gets its own card first (`lessons.ts` `taughtOnPreview`). A lesson that is used at Camp (skill trees on 1-7: the mechanic's `camp` field) offers a button to go there before the fight. Gear management appears when it is taught: weapons simply "come along" until 1-4 teaches charms, passives appear from 1-5.
3. **Fight**: the **battle stage** (your fighter and their hearts on the left, the foe on the right, what your fighter says in a speech bubble; it is as tall as the board can spare), the foe's HP bar, moves or clock, coins, hint, XP, the weapon belt, live ★★★ challenge. A fight opens with a FIGHT! banner and the foe's taunt, in its own speech bubble. A Set's cards are thrown at the foe and land as a burst with the damage number; every move plays as a cascade of effects while the clock waits; the ★★★ goal strip jumps each time it moves forward; the fighter calls the last move and the last Set; a knockout gets a banner; an evolution opens with a tap-to-continue cut-in. Waves auto-advance through a brief intermission banner.
4. **Results**: stars pop in ("N of 3 star shards won back"), coins bank, first-time star rewards unlock weapons/fighters/regions, and a secret side path the result opened is revealed last. What to do next is pinned under the screen: a Next button with the next foe on it, then Retry / Map / Camp.

**Free Play Mode:**

1. Character Selection → Choose Free Play.
2. **Select Difficulty:** Toggle 2, 3, 4, or 5 attributes.
3. Play continuously; exit anytime.

## Game Board Layout

The layout adapts based on the number of active attributes to ensure a Set is mathematically likely to be on the board:

* **2–3 Attributes:** 3x3 or 3x4 grid (9–12 cards).
* **4–5 Attributes:** 3x5 or 3x6 grid (15–18 cards) to prevent "No-Set" deadlocks.

**Field Size:** The actual board size is the maximum of:
1. The minimum required for the attribute count (as above)
2. The player's `fieldSize` stat (base 12 + weapon bonuses from Field Stone)

This means Field Stone weapons can increase the starting board size beyond the minimum, giving players more cards to work with from the start of each round.

## Dev Testing

**`/dev/play`** - Full game with dev tools:
* Access dev tools through MENU button -> Dev Tools
* Toggle timer on/off
* Reset board, add cards
* Change round (1-10) and difficulty (3-5 attributes)
* Set cards on fire, make holographic
* Add graces
* Add the rarest weapon of a category

**`/dev/adventure`** - Adventure map (`?save=maxed` everything unlocked + 50k coins, `?save=fresh` (opens on the story and the first fight; add `&intro=false` to open on the map), `?save=before:1-4` ★★★ on everything before that level, `?autoplay=true`)

**`/dev/results`** - The real results flow (AdventureMode → LevelResults → UnlockReveal) on a fight the bot has just won, in seconds: `?case=perfect` (1-1 ★★★, coins), `two` (★★), `first` (first ★★★ on 2-5: level-up, fighter, weapon, secret path), `fighter` (1-5: fighter, path), or `?level=2-8&stars=2&save=before|maxed|fresh&seed=N`. Shots `results-quick`, `results-two`, `unlock-open`, `unlock-reveal`, `unlock-advance`, `unlock-return`

**`/dev/lab`** - Summit Peak (`src/lab/`): `?view=fight|shop|evo|victory|defeat` opens that screen on a climb a bot has really played (`&floor=5&fighter=Panda&seed=7`); `?view=chest-reveal`; `?view=fight&crowd=18` puts every badge on every card (`e2e/card-badges.spec.ts` checks that none covers a shape). Every Summit screen is a place on the mountain (`LabPlace`), every item is shown with `LabItemCard`, and card badges only sit where `src/components/cardBadges.ts` allows.

* **What a Summit item does is said in bullets, never in a sentence:** `src/lab/itemBullets.ts` holds the words for every hero, weapon, evolution and item, and `LabBullets` (`src/lab/LabBullets.tsx`) is the one way to draw them. At most **two good bullets and one bad**, each one plain fact of 36 characters or less, with no commas and no brackets. A Set to look for is a `set` pattern (drawn as three small cards). The price is always shown, last and in red. A small extra may be left off with `trimmed: true`: My Build then offers "Every detail" (the catalog's full `summary`). `__tests__/labItemBullets.test.ts` and `npm run validate:summit-peak` check all of it, including that the numbers match the full rule.

**`/dev/fx`** - Effects studio: a button for every fight event, a sample cascade and the evolution cut-in, on a stand-in fight screen; real time or 4×/10× slower; effects on/off

**`/dev/sound`** - Sound studio: start the band, change the fight state and hear the music follow; audition every weapon voice, evolution theme and cue; "Check levels" renders a fight offline and reports peak/RMS

**`/dev/living-items`** - The 24 painted living items worn by the heroes; tap one to set it off (`?hero=panda`, `?only=a,b`, `?thumbs=1`). `?slot=hat` shows the 149 painted wardrobe items of a slot instead (`&dye=1`, `&cast=1`, `&still=1`)

**`/dev/fighters`** - Interactive fighter animation & battle wear-and-tear studio (all 6 creatures, health tiers, reactions, moods, tap-to-pet)

**`/dev/store`** - Standalone weapon shop tester:
* Starts with $50,000
* Buy weapons, reroll shop
* Test stat preview and inventory display
* "Continue" refreshes the shop for more testing

**`/dev/analytics`** - Interactive PostHog-compatible analytics, balance & enjoyment studio (`?source=local`, `?source=simulated`, `?source=import`):
* Overview (D0–D30 cohort retention, 95% Wilson CI on fun score, journey stages, player inspector)
* Funnel (Adventure campaign progression & composite churn wall scores)
* Balance (Simpson's-Paradox-adjusted win Δ vs fun rate quadrant & offer-vs-pick rates across Weapons, Fighters, Evolutions)
* Enjoyment (win vs loss, close call, fast board vs drought, died-with-hints, and 👍/👎 tag rankings)
* PostHog tab (18 copyable HogQL queries for the 4 synced PostHog dashboards)

## Versioning, Committing, Pushing & CI Verification (IMPORTANT)

Nothing in this repository is live in production. Agents must **always commit and push immediately** once local checks (`npm run verify:guardrails && npm run test:fast`) pass, and then confirm GitHub Actions finishes green (`npm run verify:ci` via `schedule` timers, enforced by `.githooks/pre-push` and `.agents/hooks.json`)—never leave finished work sitting uncommitted and never pause to ask whether to commit or push.

When making commits, **ALWAYS increment the patch version** in `package.json`:

```bash
# Example: 0.1.0 → 0.1.1 → 0.1.2
```

After pushing and verifying CI passes on `origin/main`, **ALWAYS report the new version number** in your output:

```
✓ Pushed version X.Y.Z
```

This ensures builds can be verified to contain the latest changes.

---

## Design Documents

When working on specific systems, load the relevant design doc for detailed specifications:

* **[Adventure Mode](./docs/adventure-design.md)** - Map, levels, stars, economy, fighters, audio synth, balance bots
* **[Balance System](./docs/balance-system.md)** - The lab, the generated report, level balance and the HP tuner; **[Balance Philosophy](./docs/balance-philosophy.md)** - what we are aiming at
* **[Motion loop](./.agents/skills/motion-loop/SKILL.md)** - How every animation is captured, judged and improved; the ledger of surfaces is [docs/motion/ledger.md](./docs/motion/ledger.md)
* **[Heroes](./docs/heroes.md)** - The 15 painted paper puppets: art pipeline, faces, personalities, how to write an act, the painted wardrobe and its colours, living items, coats, Summit Peak souvenirs
* **[Fight effects](./docs/fx-design.md)** - The cascade, the clock hold, the weapon belt, the evolution cut-in, how to add an effect
* **[Sound](./docs/sound-design.md)** - The adaptive score: what the music tells you, weapon voices, evolution themes, the casino layer
* **[Weapon System](./specs/weapons-design.md)** - Complete weapon roster, rarities, effects, synergies, and balance notes
* **[Enemy System](./specs/enemy-design.md)** - Enemy roster, tier scaling, defeat conditions, and weapon counters (in development)
* **[Balance Philosophy](./docs/balance-philosophy.md)** - Rough target win rates by world for a bare vs a fully invested player
* **[Style Guide](./style_guide.md)** - UI design system including colors, typography, and component styles
* **[Clarity & Onboarding Lessons](./docs/clarity-lessons.md)** - Evidence-backed grandma-friendly UX principles, playtest lessons, banned jargon replacements, and pre-ship clarity checklist
