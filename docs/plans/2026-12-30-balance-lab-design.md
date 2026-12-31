# Balance Lab: one command that says whether the game is balanced

`npm run balance` pulls real fights, plays thousands of climbs as many kinds of player, and grades the result against
Nathan's goals. It replaces guessing which of the older reports to believe; they stay for the questions they answer.

## The goals (Nathan, Dec 30 2026, second round)

`goals.ts` holds the numbers and grades them.

| Goal | Wanted |
|---|---|
| Wins are close | About 20% of the clock left on a normal win |
| A normal player gets to the top | About every second time (45 to 70%) |
| An expert nearly always does, a good shopper too | 75% or more |
| No hero is a dud or a free win | At most ×1.35 in strength and 20 points in clears |
| What you buy matters | Buying at random loses 60 to 70% of the climbs |
| Slow people can win, with a good build | Twice as slow loses about 40% |
| A good build lets you be slow | It beats quick hands with a random build |
| Coins buy a few cards, and choosing well pays | 2.5 to 4.5 new cards a Shop |
| Total destruction is earned | Common for a master, rare for random buys |
| Items are real choices | Few that are worth it for everybody; none that do nothing or win alone |

**Two words of the item goal.** *Worth buying whatever you play*: the card makes every build stronger, also those it has
nothing to do with. There is nothing to decide, you just buy it. *Makes no difference you could notice*: even in the build
it is made for, climbs with the card go as far as climbs without it.

## What other people do, and what we take

- **Slay the Spire** logged every choice and watched two numbers per card: how often it is picked, and how often it is in
  winning decks. They changed one thing, shipped, looked again, and did not treat it as a purely mathematical problem
  ([Game Developer](https://gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder)).
- **Few real players:** simulated players plus real data predict difficulty better than either alone
  ([Kristensen & Burelli 2024](https://arxiv.org/abs/2401.17436)), and the simulated side should be a *population*
  with different skill, not one agent ([Roohi et al. 2020](https://arxiv.org/abs/2008.12937)). Hence the player styles.
- **Fixed seeds** make a before/after a comparison and not a re-roll ([Mazocarta 2026](https://arxiv.org/html/2605.08319)).
  That paper also warns that a low win rate can mean a hard game or a weak bot. Hence goal 8.
  Their [GDC talk](https://briefread.pages.dev/en-GB/summary/slay-the-spire-metrics-driven-design) splits the numbers by how
  good the player is: a card can be a trap for beginners and a favourite of experts. Hence an expert and a newcomer here.
- **A well-known arena roguelike** steers its Shop and its money and lets the player do the rest: slots are 65% items and
  35% weapons, a weapon you own comes back 20% of the time and one of its class 15%, prices and Rolls get dearer with every
  wave, a locked card keeps its price, foes grow on a fixed line. Ours does the same: what is offered leans towards the build,
  prices rise 12% a floor, Rolls 5, 10, 15, 25 coins. So the lab looks at money and cards on every floor too.
- **The same game** gives most items a price in a stat you may not use. Nathan asks for the same thing in the item wiki
  ("−30% Laser damage ... may or may not be helpful for you").

## One number for wins and losses: power

Won fights end early and lost ones end with foe health left, so "clock left" and "win rate" each see half of the story.
`power = (share of the foe's health taken) / (share of the clock used)`. 1.0 is a win on the last second, 1.25 is a win
with 20% of the clock left, 0.5 is half the foe when time ran out. It exists for every fight, simulated or real, so far
fewer climbs settle a question. Averages are taken on its logarithm.

## Player styles

Real people first, all measured (`playerFit.json`, `people`): the **typical** player is the person in the middle of the ten
who have played, the **expert** and the **newcomer** are two real people. Around the typical one, one thing changes at a time:

- **pace**: how long a usual Set takes. **uneven**: how much longer the slow ones take
- **slips**: how often three cards are not a Set
- **look**: how many Sets are found before one is played. A second one costs what finding it really takes
- **shop**: `casual` is how real people shop, `random` buys anything it can pay for, `planner` buys for the build,
  `auto_buy` presses the Shop's Auto Buy button and nothing else, through the same code (`autoBuy.ts`)
- **habits**: how much more than others somebody likes to buy and to Roll

plus the mixes the goals ask about: twice as slow with a plan, quick at random, and a **master** (quick, careful, with a plan).

`planner` buys by what the experiment below measured, with the build it has in mind; `tier_list` buys the items that are
best on average and never looks at its build. The gap between those two is what a *build* is worth, apart from good taste.

Auto Buy came in while this was measured. It shops better than people do: the typical player clears 76% with it instead of
52%, the newcomer 69% instead of 9%. No real fight with it has been recorded yet, so this is a prediction.

## The typical player is measured, part by part

`npm run balance:fit-player` replays every recorded fight and Shop on the version of the game it was played on, then swaps
real parts for simulated ones, one at a time ([the last result](../balance/player-fit.md)):

1. **The same fight with the real build.** Only the hands are simulated: how long a Set takes, which one is taken, slips,
   hints (`playerModel.ts`).
2. **The same Shop with the same coins.** The simulated shopper buys, then both builds play the next fight
   (`playerShop.ts`). A visit is rebuilt from the recordings before and after it, and counts only when it ends in exactly
   the same coins, cards and random state: 104 of 118 did.
3. **Whole climbs**, next to the real ones.

How people shop: they buy about a third of what they can pay for. What pulls is rarity, one they locked, and the second
copy of a weapon when the fee to fuse the two is there as well; whether it fits the hero does not. Half of the visits have
two Rolls or more. An evolution is different: of
everything tried, only "how much stronger would I be in the next fight" explains what they pick, so the simulated player
asks that too (`strengthNow.ts`).

**How quick people are** is read straight from the replays: 1121 looks at a board, each next to what the simulated player
needs on that very board, and a look that the clock cut short counts as "at least that long" (`speedOf` in
`scripts/fit-player.ts`). Slow people turned out not to be slow at every Set. Below the median all of them lie on the same
curve; what differs is how long they are stuck now and then. Two shortcuts were tried first and were wrong: one average pace a
person (the newcomer made 40% of the Sets within 5 seconds, simulated 16%), and simulating again and again until the averages
met (it ran away: that simulated newcomer won 19% of the fights the real one won 35% of).

**The rule this taught us:** the first version was a third too strong, and foes were given ×1.35 health to make up for it.
That hid the reason (a shopper who bought a third more than people do) and made everything that hangs on pace look
milder than it is. A gap is closed in the player. No number corrects for a wrong model.

## The Shop experiment

Climbs that buy at random and never stop when they lose are a randomised trial of every item at once: who got which item
was chance. Comparing power with and without an item, for builds it fits and builds it does not, gives:

- **fit lift** and **off-build lift**. The gap is what choosing well is worth.
- **auto-buy**: helps builds it has nothing to do with, and has no price. This is what makes random buying fine.
- **dead**: moves nothing even where it fits. **runaway**: decides the climb alone.

Evolutions are measured by playing the same climb twice, with and without it, since players choose them on purpose.
Heroes have a trial of their own: every hero climbs the same number of times and never stops when it loses. The luck that
is left in 15 averages is taken out before the best is compared with the worst (`withoutLuck`).

## Prices and gifts (`src/lab/prices.ts`)

The first run showed what Nathan suspected: 39 of 232 items were right for everybody, and buying the best cards whatever
the build was as good as buying for one. The recordings say half of the same: in the first three Shops of a real climb,
buying at random with the same coins would have made the next fight just as strong (×1.01, 0.95 to 1.07, 76 visits). In
Shops 4 and 5 real choices do matter: random buying is worth ×0.81 of them (0.71 to 0.92, 20 visits).

Two rules work against that, both data and both on the card. They cut the items that are right for everybody, but they are not
enough yet (see the end):

- **A price** takes from another stat: half damage from one lane, less damage on Sets of one kind, less clock. A Fire
  build does not care about "Half Laser damage"; a Laser build does.
- **A gift that counts**: "+50% Blast damage for every Blast weapon and item" is worth little alone and a lot in its build.

## What changed in v0.1.517

- **Hearts are a real price.** A card that costs hearts is not offered to somebody who cannot pay it and live, and cannot be
  bought or fused; the same for Rolls that cost one (`canPayHearts` in `prices.ts`). It was free at 1 heart before.
- **Coins buy no hearts.** Items heal, and nothing else.
- **21 weak cards hit harder**, no card got weaker. Their numbers stand in `itemNumbers.ts`, asked by the card and by the engine.
- **Five weak heroes are stronger**: Sly Fox (7 seconds, weapons fire 3 times), Bandit Raccoon (+25% a weapon), March Hare (×3),
  Corgi (the golden ball is ×4 and +150, was ×2 and +400: more late, less on the warm-up floors) and Sleepy Sloth (×1.4 for waiting; they lost the second floor one time in three).
- **The Shop tells somebody who buys next to nothing** that there is money for another card.
- **The foes are the same.**

## Where the game stands

The whole table: [lab-report.md](../balance/lab-report.md). 54 of 100. The columns before it were played by other simulated
people (a typical player much quicker than the median person), so only the last one says how the game is.

| Goal | v0.1.517 | Wanted |
|---|---|---|
| A normal player clears | 52% | 45–70% ✅ |
| A good shopper clears | 84% | 75–93% ✅ |
| Strongest hero next to the weakest | ×1.30 | ×1.35 ✅ |
| Twice as slow with a good build loses | 42% | 30–45% ✅ |
| Buying at random loses | 55% (50–60) | 60–70% 🟡 |
| The expert clears | 75% (70–79) | 75–95% 🟡 |
| Clock left on a normal win | 36% | 20% 🟡 |
| Slow with a good build next to quick with a random one | 58% and 82% | the first wins ❌ |
| The best Set next to an average one | ×1.49 | ×1.8 ❌ |

## What the numbers taught us

- **Foe health moves everybody alike.** 12% more on floor 4 and 10% on floor 6 bring random buying to 60% lost, and take the
  same 4 to 6 points from the expert and from slow people with a good build. The gap between good and random buying has to
  come from cards.
- **Coins for a quick win do the opposite of what they promise.** One coin for each second left lifts a random buyer from
  41% to 68% clears, more than anybody else: more coins are more cards, and cards bought at random add up.
- **Softer early floors help random buyers most** as well (floors 3 and 4 at 0.8: 41% to 53%, a normal player no change).
- **A win with 20% left and luck pull against each other.** Luck inside one fight is most of how it goes (spread 0.74 on the
  logarithm; real fights 0.71), so a floor that is even on average is still won with a third of the clock left.
- **Rarity hardly pays.** A Rare weapon (39 coins) lifts its build as much as a common one (14 coins).
- **Early Shops hardly matter, late ones do.** What real people buy in Shops 1 to 3 is as good as random (×0.99); in Shops 4
  and 5 it is a fifth better.
- **Looking for a better Set does not pay.** Finding a second one costs about a fifth more time, and hits too little harder.

## Where the simulated player is still not a real one

Everything below is luck or a gap nobody has explained yet; none of it is corrected for.

- **Late Shops.** After Shops 4 and 5 the simulated shopper's next fight is ×0.87 of the real one (0.75 to 1.00, 22 visits), and
  on floor 5 it wins 63% where people won 86% (14 fights). Its purchases are as many, only not the right ones. `npm run
  balance:fit-player -- --reasons` tries one reason after another; none helps on climbs the fit has not seen. So the expert
  and the typical player are a bit too weak late in a climb.
- **Floor 4 is played too well** (×1.35, 1.01 to 1.80, 21 fights).
- **Feats.** The simulated player never aims for "3 Rainbows in a row", so the lab says nothing about the cards that ask for one.
- **Few people.** Ten have a measured pace, four left recordings, and two of them made nine in ten of the 203 recorded fights.
- **The good shoppers are ideas, not people:** nobody recorded shops like `planner`, `tier_list` or `master`.

More recorded climbs close these: `npm run balance:fit-player -- --refresh --write`.
