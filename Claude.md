# TrioEvo

A pattern-matching roguelike for iOS, Android and the web, built with Expo/React Native. There is one game: **Summit Peak**.

> **Git, Worktree & Shipping Rule (CRITICAL):** Multiple agents work on this repo in parallel. **Before making any file edit**, follow the **Parallel Worktree Flow** in [AGENTS.md](./AGENTS.md): if you are in the shared main checkout (`[ -d .git ]`), never edit files there — create an isolated sibling worktree (`../trioevo-wt-<slug>` from `origin/main`, cloning `node_modules` with `cp -c -R` and copying `.env*`), rebase onto `origin/main`, increment the patch version in `package.json`, run `npm run verify:guardrails && npm run test:fast`, commit, push via `git push origin HEAD:main`, confirm `npm run verify:ci -- <pushed-sha>` succeeds on GitHub Actions (enforced by `.githooks/pre-push` and `.agents/hooks.json`), and clean up the temporary worktree before finishing. Nothing is live in production — never leave completed work uncommitted or ask permission to push.

## The game

**One rule for every screen** ([design](./docs/plans/2026-12-30-friendlier-game-design.md)): one thing to look at, one thing to decide, one gold button, and it fits a 320 × 568 phone without scrolling (`assertNothingScrolls` in `e2e/layout-text-visibility.spec.ts`). A screen decides how much air it has by the room it really gets, `height - topInset - bottomInset` (a notch and a home bar take 80 px), and leaves 20 px or more over: letters are taller on some phones. Three item cards on a short phone are `tight` (`LabItemCard`). What an expert wants is one tap away, never in front of somebody who did not ask. Only pages for looking things up (Build, the opened Numbers) scroll.

Find **Sets** of three cards. A Set is three cards where every trait is all the same or all different. Sets hurt the foe; weapons and items turn each Set into a chain of effects. Beat the foe, spend your coins in the Shop, climb on.

**A climb** (`src/lab/engine.ts`): six floors, a Shop after each, then endless floors for those who want them. The engine is pure: `(run, fight, action) => { run, fight }`, and every bit of chance comes from the run's seed (`nextLabRand`). Three cards that are not a Set cost a heart. A lost floor can be tried again twice.

**Around the climb:**

1. **Menu** (`components/MainMenu.tsx`, `components/Game.tsx`). One gold button. A new player sees START HERE! and goes straight into the demo. Everyone else sees Start, or Resume with the floor and the hero.
2. **The demo** (`lab/demo.ts`, `LabDemoCoach.tsx`): the rule as one page of real cards (`LabDemoRule`: all the same ✓, all different ✓, 2 and 1: never), then colors, shapes, both, a short quiz that fills the bomb, the bomb (weapons work by themselves), the foe falls over. No story. What teaches the rule after that: "Learning the Set" below.
3. **Pick a hero** (`LabSetupScreen.tsx`: the hero, one line, the faces; the rest is behind More, and no rewards are shown), **then how hard** on a screen of its own (`LabDifficultyScreen.tsx`: tap one and the climb starts). 3 of the 15 heroes are open from the start (Orange Tabby, Axolotl, Panda), Panda is picked for a new player. With friends every hero is open, and the team comes together on its own screen ("Co-op" below).
4. **The climb.** Fight, the win screen (`LabWinScreen.tsx`: every coin of the floor, the three items that dealt the most, what grew), a found chest, a free Evolution (`LabEvoModal.tsx`, one weapon at a time), the Shop, a new trait's lesson, the next foe (`LabFoeIntro.tsx`), fight. Do not change this flow without being asked. A floor's health and its clock go up together (`LAB_ENEMIES`): health alone makes a fight harder, not longer.
5. **The end** (`LabEndScreen.tsx`): prizes one at a time (`winPrizes`), who was who (`crewStory.ts`), the team photo (`LabGroupPhoto.tsx`), the numbers.

**The fight's screen** ([design](./docs/plans/2027-01-01-calm-fight-design.md)): what you look at all the time is there all the time, and nothing else is. Your hero, the foe and its health bar, your hearts, the clock with the floor under it, pause, Build, and Hint, the only gold thing (`LabFightHud.tsx`, `LabFightBar.tsx`, `LabHearts.tsx`). No coins, names, traits, stats or gear up there: they are one tap away, on the foe, on the hero, in Build or on the pause page. What matters for a moment is ONE line over the scene (`NoticeSlot`), and a foe that is about to hurt you says so there (`foeNow.ts`). The top never changes its height in a fight, so the board never moves. Before you add anything to it, take something away.

* **A break is not a free look** (`LabPausePage.tsx`): alone the clock stands still while the pause page or Build is open, and every card lies face down (`CardBack.tsx`, `faceDown`). It comes by itself when the app is left in the middle of a fight. With friends the clock cannot stop: the page is called Menu and says so. Sound, speed, settings, the rule and the way out are on this page.
* Three shapes, one set of pieces: over the board, beside it on a phone on its side, and beside it as one tall painted scene on a laptop. Look at all of them (`/dev/lab?view=fight` at 320 × 568, 393 × 852, 844 × 390, 820 × 1180, 1440 × 900).

**Learning the Set** ([design](./docs/plans/2026-12-25-learn-the-set-design.md)): one picture for one rule, wherever a Set is talked about.

* **The Set check** (`lab/setCheck.ts`, `LabSetCheck.tsx`): one line for each trait, three marks and an answer (all the same ✓, all different ✓, 2 and 1 ✗). Demo, quiz, lesson, fight, a wrong pick and the rule card all draw this one. Never write a second one.
* **A new trait** is taught before the first floor that uses it (`LabSetLesson.tsx`, `setLesson.ts`): three examples, then questions that build up one trait at a time, between the Shop's button and the fight, so no clock runs. With friends it stands before the wait for the others, and nothing new is sent to the server. What a player knows is in `progress.ts` (`taught`, `practice`).
* **While learning** (fewer than 8 Sets with a trait, or 2 misses in this fight) the line over the board is the Set check (it has its place from the first second of the fight; who starts to need it later sees it over the scene). Alone, the clock of floor 1 waits for the first Set. Nothing ever lights up a Set unasked: Hint is the only hint. It hops when somebody has looked for a while, and after 25 seconds a line says so. The rule is on the pause page.
* **A wrong pick stops the game** ([design](./docs/plans/2026-12-31-explain-it-design.md)): the crosses, then a page (`LabMissSheet.tsx`, `missSheet.ts`) with the three cards, the Set check, and the broken trait as it has to be, all the same or all different. It waits for "Got it!"; alone the clock waits too. On for everybody until "Don't show this again" (Settings turns it back on); then the old short line says it (`LabMissNote`).
* **A first climb** (`isFirstRun`) starts with Color and Shape and brings one new trait on each of the next two floors, hides no chest on floor 1, and its first fights leave out the sign beside the hero (`calm` in `LabFightHud.tsx`).
* **The first Shop** is learned by doing (`lab_shop_intro`): buy a card, it works by itself, fight. Lock, Evolve and Auto Buy stay hidden until the next one. A guide darkens everything else and asks for one thing (`src/spotlight/`). A demo played to its end brings this guide, the lessons and the tips back.

**Rules that hold it together:**

* **Difficulties** (`lab/difficulty.ts`): Relaxed, Standard, Challenging, Big Brain. Relaxed is Standard with twice its time, and foes without a habit until the boss (`gentleFoes`); it is what a new player is offered first. Standard has 40% more time than the two above it, those change foe health, and Big Brain adds one trait to every floor. In a party Relaxed is sent as Standard with a mark (`RELAXED_MARK`), so older apps in the room do not read it as something harder.
* **Heroes** (`lab/heroRules.ts`, their numbers in `heroNumbers.ts`): a hero is one habit, the Set, card or moment worth more to them than to anybody else (fox: be quick, sloth: wait, hare: every 3rd Set, penguin: Rainbows, turtle: the middle spot, pig: hold coins...), nearly always with a price for doing without it. The engine, the balance bot and the sign beside the hero (`LabHeroTell.tsx`) all ask that file; `LAB_HERO_BULLETS` says it in words. The Shop leans towards what the hero is about (`fitsLabHero`, "Fits your hero"). A new hero needs a new habit, not a bigger number.
* **What a win pays** (`lab/progress.ts`, `signatures.ts`): a hero's first win at each difficulty brings a new hero; a hero's first win ever brings the item made for them (Rare or Legendary, and it changes a rule); a win brings that hero's look for the difficulty and their easier ones. Power is never bought between climbs.
* **Looks** (`lab/looks.ts`): 45 of them, one per hero for each of Standard, Challenging and Big Brain (Relaxed brings the hero and the item, no look), and every style that is not free from the start is in exactly one (a test checks it). So Big Brain with everybody is the whole wardrobe. A new style must be added to a look. A lost climb that reached floor 3 brings home one piece, never a look's first one, its star (`souvenirs.ts`).
* **Resume** (`lab/runSave.ts`): one solo climb is kept on the device as it stood when the floor began, and after every purchase. Closing the app never gives a free try. Co-op climbs rejoin by room.
* **Items** (`lab/catalog.ts`): weapons and items are data. What a card says is at most two good lines and one bad one, 20 words in all, and `itemBullets.ts` is the ONLY place it is written (a number that is tuned stands in `itemNumbers.ts`, asked by the card and by the engine): summaries, evolutions, unions, crafts, dares and price tags are made from it. The engine does what the card says and nothing more. Drawn by ONE card, `LabItemCard.tsx`: a big picture on paper in the color of its rarity (`LAB_RARITIES`, rays behind Rare and Legendary), the price under the picture, the words beside it. It comes in five sizes (`CARD_DENSITIES`). Never write a second one ([design](./docs/plans/2026-12-28-simple-cards-design.md)).
* **Every item has a page behind its "?"** (`LabItemExplain.tsx`, `useItemExplain`; the tab is `LabCardTab.tsx`), in the Shop, a chest, an evolution, Build and a fight: the card, plain sentences (`itemHow.ts`, no numbers), a small board on which the real engine plays the item (`itemScene.ts`, `LabItemDemo.tsx`) and what its words mean. A new item needs a sentence, and `npm run scenes:write` to find its demo; `__tests__/labItemExplain.test.tsx` says so. Never draw a demo by hand.
* **Foes** (`lab/enemyEngine.ts`): 10 habits for the floors and 6 bosses, each one habit you can answer, and the harder difficulties add at most one more. A foe does what it says (`foeSays.ts`) and nothing else, and what it puts on a card (bomb, spikes, Brain, shiny) is always seen: those badges push every other one out (`cardBadges.ts`). When it hurts you, a note says why, with a sound and a shake (`sayFoeEvents`). `__tests__/labFoeRules.test.ts` plays every one of them in real fights. Bosses are kept equally hard with `hpMult` in the catalog.
* **The Shop** (`LabShopView.tsx`) is a wooden market stall (`LabStall.tsx`): three cards (`LAB_SHOP_SIZE`) on shelves that share the whole height, one free Roll, Build and Fight. Info, Lock, Pay 1 and Fuse are small tabs beside a card (with all four, Info and Lock share a row as pictures). It starts with the biggest cards for the room and takes smaller ones until nothing scrolls (`useFitDensity`), so never make up for a tall card by hand. While Auto Buy shops, the hero says why in a bubble where the sign hangs (`LabStallNote`); a tap on it afterwards opens every note. Weapon belt, Fuse, odds and what the words mean are on the Build page.
* **The next foe** (`LabFoeIntro.tsx`), on its own screen between the Shop and the fight: what it does, said by the foe (`foeSays.ts`, the only place those words are written, with numbers asked of the engine), and three cards with everything that counts all different. It is skipped where there is nothing to say (floor 1, Relaxed before the boss). That is how the coming board looks; an arrow leads to the cards it ends with when the traits change.
* **Hearts** come from items only, never from coins. A card or a Roll that costs hearts is neither offered nor sold to somebody it would leave with none (`canPayHearts` in `prices.ts`).
* **Auto Buy** (`lab/autoBuy.ts`) shops for the player, one step every half second, and asks the same rules as a tap does. The lab presses it too (`auto_buy` in `styles.ts`), so a change to it is measured like any other.
* **Build** (`LabBuildDrawer.tsx`) is the one button beside Fight. Its pages are Build, Deck (`LabDeckTab.tsx`) and Damage. The Deck page ends in the cards themselves (`LabDeckCards.tsx`): the most changed first, tap one to read what was done to it, then the plain ones. What counts as a change, and its words, is `deckChanges.ts`: a new thing that can happen to a deck card needs a line there. Do not put a third button in the dock: the way on has to be plain.
* **Treasure Chests** never stop a fight. A found chest hops to your hero and waits there (`LabChestFlight.tsx`, `run.pendingTreasure`); it is opened on its own screen after the win, and only then is the Shop stocked. Losing the floor loses the chest, and the last floor hides none (no Shop follows).
* **Co-op** ([design](./docs/plans/2027-01-01-friendly-coop-design.md); `lab/useCoopLab.ts`, `src/coop/`, `workers/coop-room/`): up to 8 friends against the same foe, each on their own board. It is the climb you play alone, with your friends standing next to you.
  * **Friends are in the fight's stage and nowhere else** (`CoopTeamRow.tsx`): no bar, no code, no badge of any kind over the fight. A tap on them opens who is who, with the code and Remove (`CoopTeamPage.tsx`). Everybody wears one small tag with their hearts, you too. News is one line for a moment; your own broken line is one calm line while it lasts.
  * **Nobody presses Ready.** On the team's screen (`LabTeamScreen.tsx`) whoever joined is ready by being there; one who has never played is taught the rule first. Only the one who made the team has a gold button: Start, and then the same screen for how hard as alone. After the Shop you wait on `LabTeamWait.tsx`. The app still sends the server's ready flag, for older apps.
  * **Words:** friend, team, code, invite. Never party, room, lobby, host, ally, teammate, session, server. What the server says goes through `sayError.ts`, and `__tests__/coopTeam.test.tsx` checks every sentence of it.
  * **No Set is lost to a bad line** (`hitLedger.ts`): a hit is kept until the server has counted it, and sent again once when it did not. A dead line is noticed by a ping (`client.ts`), and the app never gives up on a climb it was in. Closed the app? The menu offers the way back (`seats.ts`).
  * The shared health falls when a friend's shot lands (`showSharedHp` in `LabMode.tsx`), and never goes up again on screen.
  * The one who made the team can try a lost floor again for everybody, twice in a climb, as alone. The server is shared by every version of the app: do not change what it accepts without thinking of older clients.
* **One board** (`LabBoard.tsx`): the fight, the demo on an item's page and the page where a stamp is put down all draw this one, from the run and the fight alone (`boardView.ts`). Never use `GameBoard` in `src/lab` directly, and never pass it a mark from outside: what is drawn in one place has to be drawn in all.
* **What lies on a card or a spot is seen there** (`components/cardMarks.ts`): one picture and one name for each mark, and the item that puts it down, the word that explains it and the badge all use them. A spot that an item waits for has a tab, only for whoever owns the item ("Hot", "Again", "Best", a red dot for bingo). `__tests__/cardMarks.test.tsx` lets the engine play every item and fails when it leaves something on a card that is not drawn.
* **Badges on cards** only sit where `components/cardBadges.ts` allows, and over the wash of a picked card, so they can be read while you pick; `e2e/card-badges.spec.ts` checks that none covers a shape.
* **Every Summit screen is a place on the mountain** (`LabPlace.tsx`).

The modes this game used to have (Adventure, Starfall Summit, Free Play) are gone. What was in them, what is worth bringing back and the last commit that had them: [docs/history/old-modes.md](./docs/history/old-modes.md).

## Balance

* **`npm run balance`** is the place to start: one command, about 5 minutes. Fifteen kinds of player (the median person, an expert and a newcomer are measured from real ones) climb thousands of times, every item, evolution and hero is measured, real fights stand beside them, and Nathan's goals get a grade ([docs/balance/lab-report.md](./docs/balance/lab-report.md), [how it works](./docs/plans/2026-12-30-balance-lab-design.md)). Run it before and after you change a number, and save the new report with `-- --write`. How to read it: the `balance-analysis` skill.
* **Prices** (`lab/prices.ts`): a strong item takes something from *another* stat, or counts the cards of its lane, so no item is right for every build. The red line on the card is written from that file. An item that everybody should buy is a bug.
* **Hero numbers** live once, in `lab/heroNumbers.ts`.
* **`npm run balance:fit-player`** replays the recorded fights and Shops on the versions they were played on and says how close the simulated player comes ([player-fit.md](./docs/balance/player-fit.md)); `-- --refresh --write` learns from the newest ones. A gap is closed in the player, never made up for in the foes.
* `npm run balance:summit-peak` plays climbs with a bot (`lab/balance/`) and writes [docs/balance/summit-peak-report.md](./docs/balance/summit-peak-report.md). `npm run validate:summit-peak` checks the catalog (copy, prices, triggers) and runs in CI.
* When you change engine rules, items, heroes or difficulty, record a new balance era: `npm run balance:era:record -- --summary "<change>" --version <next-version>`. Looks, words, sound and motion need none. See [docs/posthog-analysis-rules.md](./docs/posthog-analysis-rules.md).

## Analytics

[docs/analytics.md](./docs/analytics.md). Playing sends `app_opened` and **one wide `fight_ended` per finished fight**, never one per move. Look at it at `/dev/analytics`.

## Sound

[docs/sound-design.md](./docs/sound-design.md); studio at `/dev/sound`. One adaptive score, synthesized live in `src/audio/`.

* `director.ts` is the only place that decides what a state of the fight sounds like.
* Never play a raw frequency in a fight: use a cue (`band.cue`), in scale steps, so it stays in key.
* `LAB_VOICE_MAP` gives every weapon a voice (`voices.ts`).

## Fight effects

A Set plays as a chain (`LabChainOverlay.tsx`): its cards fly at the foe, then each weapon and item that adds something hops in turn, and the total climbs in big paper numerals in the middle of the board (`LabBigNumber.tsx`; how hot and how big: `bigNumber.ts`, by the share of the foe's health). It is the only running total on screen. **A hit is told as the sum it is** (`lab/story.ts`): the engine writes down every part of it (`StoryPart`: 12, +20 from the spots, 3 traits ×2, the hero, each item, a price, the foe), `tellChain` plays the parts as beats, each with the picture of who did it, and the foe is hit once, on the last one (`landsOf`). A new item that changes damage must add its part where the engine multiplies it in; `npm run audit:story` and `__tests__/labStory.test.ts` fail when something changes the number unseen, goes off without a word, or is missing from the sum. What each step sounds like: `stepSound.ts`, one cue for one meaning. Around it (`LabCombo.tsx`): above, one seat for every item that went off, in order (`combo.ts`); below, the coins and stats the Set raised (`growth.ts`, `ChainStep.gains`); behind, the paper spikes (`LabBigBurst.tsx`). The win screen then tells the whole floor as one show, on one timetable that pictures and sounds both read (`winShow.ts`): all the coins it brought (`lastVictory.coinsEarned`, not only the prize for the foe), the podium of the items that dealt the most (`LabPodium.tsx`), what grew (`LabGrowthStrip.tsx`, `lastVictory.grew`). **Who dealt what is `credit.ts`**, for the podium, the Build and Damage pages and the end: each hit is paid out by its own sum, so an item that doubles your Sets is thanked for it. `fight.sourceDamage` (who threw the hit) stays what analytics and the balance lab read. A new stat that items can raise needs a row in `LAB_GROWS`. The blow that beats the foe ends in "YOU WIN!" over the slow motion (`LabYouWin.tsx`, drawn by `KillCamOverlay`), also when a friend lands it. `lab/labDopamine.ts` picks the particles, `src/fx/` draws them, and `src/fx/anchors.tsx` says where things are on screen. Players can turn effects, shake and flash off; the same steps play, without the movement.

## Motion (IMPORTANT)

> **Full documentation:** the `motion-loop` skill, [.agents/skills/motion-loop/SKILL.md](./.agents/skills/motion-loop/SKILL.md) (linked into `.claude/skills/`, so `/motion-loop` works). Doing many surfaces with sub-agents: `motion-sweep`.

A model cannot watch an animation, so every motion change goes round one loop: capture the real animation frame by frame, read the frames and the measurements, write notes in frames, decide in numbers, change the code, capture again.

* **No motion change is done until its frames have been read, before and after.** `npm run motion:capture -- <shot> --label before` (`scripts/motion/`) drives the web build on a virtual clock, one 16 ms frame at a time, and writes `motion-out/<shot>/<label>/`: `report.md` (who moved, on what curve, from which frame, plus hints such as LINEAR, POP-IN, DEAD-STRETCH), `contact.png` and `strip.png`. `npm run motion:sheet -- --compare <before> <after>` puts two captures one above the other.
* **Numbers come from `src/utils/motion.ts`** (`MS`, `EASE`, `SPRING`, `STAGGER`, `SCALE`, `SQUASH`): a literal duration or curve at a call site is a decision nobody made. What each is for: the skill's `references/numbers.md`.
* **Every surface has a shot** (`scripts/motion/shots/<area>.mjs`, `npm run motion:shots`). `lab-set` is a Set in a real fight, `lab-big-number` and `lab-combo` long chains with a strong build, `lab-growth` the win screen after a floor and `lab-win-hurry` the tap that ends its show, `lab-foe-in` the next foe stepping in, `lab-demo-rule` the rule page, `lab-finisher` the blow that beats a foe, `lab-chest-found` and `lab-chest-reveal` a chest found and opened, `lab-foe-waits` and `lab-foe-spikes` a foe that hurts you, `lab-pause` a break, `lab-cards-down` the cards turning their backs, `lab-hint-calls` the hint that hops, `lab-lesson-examples`, `lab-quiz`, `lab-learn-miss` and `lab-shop-guide` what a new player is taught, `lab-item-info` and `lab-item-demo` the page about an item, `coop-friend-joins`, `coop-friend-hit`, `coop-friend-out` and `coop-team-page` a climb with friends (the room is a pretend one inside the page, `shots/coop.mjs`). Add a shot in the same change as a new animation: it is how the next agent sees it.
* **The ledger** ([docs/motion/ledger.md](./docs/motion/ledger.md)) lists every surface of the game with its priority, problems, shot, status and scores; reviews are in `docs/motion/reviews/`.
* **House rules:** enter with ease-out, leave with ease-in in two thirds of the time, linear only for rotation, progress and loop phase; one hero move per beat; position and scale may bounce, opacity never; an effect starts on the frame that causes it; a sound lands on its picture's frame or one after, never before; reduced motion drops the movement and keeps the meaning.

## Card visual rules (IMPORTANT)

**Borders and outlines are ONLY for selection.** Every other state of a card is a small icon in a corner (`cardBadges.ts`), never a border. Cards that are out of play get a colour wash.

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

## Words

Short, plain English that someone playing in their third language understands in two seconds. Show it on a real board rather than explain it. Say "trait", never "attribute" or "dimension", and call them Color, Shape, Count and Shading. See [docs/clarity-lessons.md](./docs/clarity-lessons.md).

## Tech stack and structure

Expo 54 with Expo Router, React Native, TypeScript, NativeWind, Reanimated 4, MMKV. Import from `src/` with `@/`.

```
app/                 routes: index (the game), feedback, dev/ (left out of production builds)
src/lab/             Summit Peak: engine, catalog, screens, co-op hook, saves, balance bot
src/components/      Game, MainMenu, GameBoard, Card, SettingsSheet, creatures, papercraft, ui
src/fx/              particles, knockout camera, anchors
src/rig/ src/heroes/ the heroes' skeleton, wardrobe and pictures
src/coop/            playing with friends: the line to the room, its protocol, the team on screen
src/audio/           the band
src/analytics/       events, dashboards, balance eras
src/social/          names, feedback and the server's protocol
src/spotlight/       just-in-time guides
src/utils/           motion numbers, storage, set maths, lifecycle
workers/coop-room/   the co-op and feedback server (Cloudflare)
```

Parked, not used by the game: `remotion/`, `workers/clip-renderer/` and `src/director/` (the automatic highlight reel). See the history page.

## Dev pages (`/dev`)

* **`/dev/lab`**: any moment of a climb a bot has really played: `?view=fight|win|shop|foe|evo|victory|defeat|demo` (`view=demo&lesson=quiz` begins there) with `&floor=5&fighter=Panda&seed=7&difficulty=big_brain`; `view=fight&crowd=18` puts every badge on every card, `view=fight&states=true` shows each card state once, `view=fight&item=weapon:mirror-splitter` the fight an item's page shows, before its Set is made, `view=fight&floor=6&seed=39&foe=2000` sets the foe's full health (the Set's number at any heat), `view=victory&crew=4&unlock=none` the end with a team; `view=chest-reveal` a chest opened before the Shop; `against=boss_draconis` any foe, by its ability or its slug (fight and shop); `start=true`; `learn=true` a player who is still learning (the Set check, the lesson, the first Shop).
* **`/dev/link-card`** the picture a chat shows for a link to trioevo.com, made of the game's own art; `npm run store:link-card` photographs it into `public/link-card.jpg`.
* **`/dev/items`** every item with the page behind its "?" (`?ref=relic:hot-spot` opens one, `?only=craft`, `?none=true` without a demo).
* **`/dev/looks`** every look, worn by the hero who wins it (`?hero=panda`) · **`/dev/fighters`** creatures and their moods · **`/dev/rig-studio`** hero rigs · **`/dev/living-items`** wardrobe pieces that move · **`/dev/sound`** · **`/dev/spotlight`** guides · **`/dev/analytics`** · **`/dev/assets`**, **`/dev/svg-pipeline`** pictures.

## Tests

`npm run test:fast` (all of Jest), `npm run test:e2e:ci` (browser), `npm run test:e2e:coop` (two browsers and the real room server, on your machine), `npm run test:coop:worker`.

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

## Design documents

* [One game: the plan](./docs/plans/2026-12-24-one-game-summit-peak-design.md) and [what the old modes were](./docs/history/old-modes.md)
* [Heroes](./docs/heroes.md), [character rigs](./docs/character-rig-guide.md), [style guide](./style_guide.md)
* [Sound](./docs/sound-design.md), [motion ledger](./docs/motion/ledger.md), [clarity lessons](./docs/clarity-lessons.md)
* [Analytics](./docs/analytics.md), [reading the numbers](./docs/posthog-analysis-rules.md), [balance report](./docs/balance/summit-peak-report.md)
