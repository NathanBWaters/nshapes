---
name: balance-analysis
description: >-
  How to measure and tune Summit Peak: clear rates by difficulty, hero, weapon
  and item, live data from PostHog, and balance eras. Use when asked what is
  strong or weak, or before and after changing any number in src/lab.
---

# Balance

**Start here:** `npm run balance`. One command, about 5 minutes: fifteen kinds of player climb thousands of times, every item, evolution and hero is measured, real fights stand beside them, and each of Nathan's goals gets a grade. Read `docs/balance/lab-report.md` top to bottom: the grades, the players, the heroes, then the items by verdict.

```bash
npm run balance                                    # grades, and what changed since the committed report
npm run balance -- --write                         # save it as the new report (do this in the same change as the numbers)
npm run balance -- --only items --items 600        # before you change ONE item: the noise falls from ±7% to ±4%
npm run balance -- --only styles --worth a.json    # reuse the item table of an earlier run: 3 minutes
npm run balance -- --foe-health 3:1.2 --clock 1.1  # what if, without touching the code
npm run balance -- --against a.json --out b.json   # compare any two runs (same seeds)
```

The loop: change one group of numbers → run it with the same seeds → read what moved → keep it or put it back.

| Verdict on an item | What it means | What to do |
|---|---|---|
| auto-buy | Helps builds it has nothing to do with more than a normal item helps its own | Give it a price on another stat (`prices.ts`), or make its gift count cards of its lane |
| runaway | Decides the climb alone | Lower the number |
| dead | Moves nothing, even where it fits | Check first that it works at all (some were bugs), then raise it |
| hurts | You are weaker with it | The price is too high |
| needs a build | Good where it fits, bad elsewhere | Nothing. This is the goal |
| pays elsewhere | Hearts, coins, Rolls: not damage | Judge it by the climbs, not by power |
| asks for a feat | Pays for Sets in a certain order, which the bot never aims for | Judge it by hand |

Older tools, for the questions they answer. A headless bot (`src/lab/balance/simBot.ts`) climbs the mountain many times; `analyzer.ts` compares climbs with and without a thing.

```bash
npm run balance:summit-peak                        # the report
npx tsx scripts/balance-summit-peak.ts --mode deep # more climbs, less noise
npm run balance:summit-peak:check                  # fails on items that never fire
npm run balance:era:status                         # what changed since the last era
npm run balance:era:record -- --summary "…"        # record a change (needed before a push)
npm run analytics:posthog:pull-balance             # real players (needs the key in .env.local)
```

## What we aim for

- **Nathan's goals** are in [docs/balance-philosophy.md](../../../docs/balance-philosophy.md), section 0, and `goals.ts` grades them.
- **Difficulty:** somebody new wins Relaxed 75 to 97% and Standard 25 to 55% of the time, a normal player Standard 65 to 85%. The goals for people who know the game are graded on Challenging: buying at random loses 60 to 70%, twice as slow with a good build about 40%. The four difficulties are data in `src/lab/difficulty.ts`.
- **Items are meant to be exciting.** A strong Legendary is fine; an item that does nothing is not. Fix dead items first, then traps, then runaways.
- **A hero's signature item** should visibly lift that hero, more than it lifts anyone else.

## Reading the numbers

- **The typical player is measured, not guessed** (`playerModel.ts`, `playerShop.ts`, `playerFit.json`). `npm run balance:fit-player` replays every recorded fight and Shop on the version it was played on and says how close the simulated player comes ([player-fit.md](../../../docs/balance/player-fit.md)). Run it with `--refresh --write` when more people have played.
- **Never make up for a wrong model with a factor.** Until v0.1.509 foes were given ×1.35 health "because the bot is too strong". The real fault was one part of it (it shopped better than people do), and the factor hid how hard slow players have it. Find the part that is wrong by swapping in real parts one at a time: the real build, then the real Shop.
- **Raise weak cards before you lower strong ones.** Nathan does not like nerfs. Numbers of single cards stand in `itemNumbers.ts`, asked by the card's words and by the engine.
- **Foe health and coins move everybody alike.** Neither makes good buying matter more; only cards do.
- **The good shoppers are not measured**: nobody recorded so far shops like `planner`. They say what the game allows, not what people do.
- **Most of what happens in a fight is luck** (70% of the variance of its strength), so one climb, or one real loss, proves nothing.
- Pace matters more than anything: check slow, average and fast players, not one of them.
- Compare with the same seeds, with and without. Differences of a few points in quick mode are noise.
- The bot is good at looking and bad at planning. If a build needs a plan, teach the shopper in `styles.ts` or the bot in `simBot.ts` before you call the build weak.
- Never mix data from before and after a balance era: [docs/posthog-analysis-rules.md](../../../docs/posthog-analysis-rules.md).
- Rows with mode `adventure`, `spire`, `free_play` or `classic` are from modes that no longer exist. The current game is mode `lab`.
