# Balance Lab: one command that says whether the game is balanced

`npm run balance` pulls real fights, plays thousands of climbs as many kinds of player, and grades the result against
Nathan's goals. It replaces guessing which of the older reports to believe; they stay for the questions they answer.

## The goals (Nathan, Dec 30 2026)

| # | Goal | How it is graded |
|---|---|---|
| 1 | Wins are close: about 20% of the clock left | Median clock left on won Floors 3–6, typical player |
| 2 | No hero is a dud or a free win | Best minus worst hero, clear rate and power |
| 3 | The Shop matters most | Buying at random loses 40–60% of the clears a good shopper gets |
| 4 | Speed matters, less than the Shop | A slow player loses about 20%, never a cliff |
| 5 | A good build buys time | Slow with a good build beats quick with a random one |
| 6 | Total destruction is earned | Blowouts are common for a master's build, rare for random buys |
| 7 | Choices are real | Few items that help every build with no price; no dead ones; none that decide the climb alone |
| 8 | The simulator is honest | Predictions beside real fights, floor by floor |

## What other people do, and what we take

- **Slay the Spire** logged every choice and watched two numbers per card: how often it is picked, and how often it is in
  winning decks. They changed one thing, shipped, looked again, and did not treat it as a purely mathematical problem
  ([Game Developer](https://gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder)).
- **Few real players:** simulated players plus real data predict difficulty better than either alone
  ([Kristensen & Burelli 2024](https://arxiv.org/abs/2401.17436)), and the simulated side should be a *population*
  with different skill, not one agent ([Roohi et al. 2020](https://arxiv.org/abs/2008.12937)). Hence the player styles.
- **Fixed seeds** make a before/after a comparison and not a re-roll ([Mazocarta 2026](https://arxiv.org/html/2605.08319)).
  That paper also warns that a low win rate can mean a hard game or a weak bot. Hence goal 8.
- **A well-known arena roguelike** gives most items a price in a stat you may not use. Nathan asks for the same thing in the item wiki
  ("−30% Laser damage ... may or may not be helpful for you").

## One number for wins and losses: power

Won fights end early and lost ones end with foe health left, so "clock left" and "win rate" each see half of the story.
`power = (share of the foe's health taken) / (share of the clock used)`. 1.0 is a win on the last second, 1.25 is a win
with 20% of the clock left, 0.5 is half the foe when time ran out. It exists for every fight, simulated or real, so far
fewer climbs settle a question. Averages are taken on its logarithm.

## Player styles

Around one **typical player**, one thing at a time:

- **pace**: how long a Set takes to find
- **slips**: how often three cards are not a Set
- **look**: how many Sets are found before one is played. A second one costs what finding it really takes
- **shop**: `casual` is how real people shop, `random` buys anything it can pay for, `planner` buys for the build

plus the mixes the goals ask about: slow with a plan, quick at random, and a **master** (quick, careful, with a plan).
Slow (×1.5), quick (×0.7) and sloppy (×3) are taken from how far apart real players are.

`planner` buys by what the experiment below measured, with the build it has in mind; `tier_list` buys the items that are
best on average and never looks at its build. The gap between those two is what a *build* is worth, apart from good taste.

## The typical player is measured, part by part

`npm run balance:fit-player` replays every recorded fight and Shop on the version of the game it was played on, then swaps
real parts for simulated ones, one at a time ([the last result](../balance/player-fit.md)):

1. **The same fight with the real build.** Only the hands are simulated: how long a Set takes, which one is taken, slips,
   hints (`playerModel.ts`).
2. **The same Shop with the same coins.** The simulated shopper buys, then both builds play the next fight
   (`playerShop.ts`). A visit is rebuilt from the recordings before and after it, and counts only when it ends in exactly
   the same coins, cards and random state: 93 of 106 did.
3. **Whole climbs**, next to the real ones.

How people shop: they buy about a third of what they can pay for. What pulls is rarity, one they locked, and the second
copy of a weapon when the fee to fuse the two is there as well; whether it fits the hero does not. Half of the visits have
two Rolls or more. An evolution is different: of
everything tried, only "how much stronger would I be in the next fight" explains what they pick, so the simulated player
asks that too (`strengthNow.ts`).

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

## Where the game stands (v0.1.513, next to v0.1.508 played by the same simulated people)

The whole table: [lab-report.md](../balance/lab-report.md). Score 15 of 100, was 5. Most goals are **not** met yet.

| Goal | v0.1.508 | v0.1.513 | Wanted |
|---|---|---|---|
| Clock left on a normal win | 57% | 55% | 20% |
| Strongest hero next to the weakest | ×1.97 | ×1.40 | ×1.35 |
| Buying at random loses | 19% | 21% | 40–60% |
| Buying the best cards, whatever the build, loses | 1% | 2% | 15% |
| A slow player loses | 42% | 48% | 20% |
| Items right for every build / that do nothing | 26 / 20 | 7 / 11 | 25 / 0 |
| Items that decide the climb alone | 4 | 0 | 0 |
| The best Set next to an average one | ×1.37 | ×1.57 | ×1.8 |

## What the numbers taught us

- **"Wins with 20% left" and "slow players lose only 20%" pull against each other.** If a normal player wins with 20%
  left, one who takes 1.5 times as long needs 120% of the clock. What a Retry or a build gives back has to cover that.
- **Luck inside one fight is most of how it goes** (spread 0.70 on the logarithm; real fights: 0.71). So a floor that is
  even on average is still won with half the clock left when it goes well. Longer fights do not help: builds grow in them.
- **Looking for a better Set does not pay.** Finding a second one costs about a fifth more time, and hits too little harder.
- **Early Shops hardly matter, late ones do.** Real choices beat random ones only from Shop 4 on.
- **A Retry with 25% more clock is not the answer.** What slow players lose falls only from 48% to 40%, and random buying
  costs less still (12% and not 21%): it helps everybody (`npm run balance -- --only styles --retry-clock 0.25`).

## Where the simulated player is still not a real one

- **The last builds of a climb are too weak.** On floor 5 its Sets do ×0.57 of the real damage (0.42 to 0.78, 13 fights),
  and after Shops 4 and 5 its next fight is ×0.85 of the real one (0.74 to 0.99, 20 visits). Real people choose better
  there, and nothing we tried says how: 9 ideas, none better on climbs the fit had not seen. So what the late Shops are
  worth, and how good a typical late build is, are told too low.
- **Floor 4 is played too well** (×1.38, 1.03 to 1.85, 19 fights).
- **`typical` is two regulars, not the median person.** They played 373 of the 473 fights with a measured pace. The person in
  the middle of the nine takes ×1.27 as long for a Set. At that pace a climb is cleared 60% of the time and not 80%, and a
  win leaves 39% of the clock and not 49% (210 climbs each). The older `balance:summit-peak` aims at everybody's pace, so its
  pace check now says DRIFT. Which of the two the goals are for is Nathan's decision.
- **The good shoppers are ideas, not people:** nobody recorded shops like `planner`, `tier_list` or `master`.

More recorded climbs close these: `npm run balance:fit-player -- --refresh --write`.

