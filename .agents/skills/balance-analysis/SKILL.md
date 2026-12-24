---
name: balance-analysis
description: >-
  How to measure and tune Summit Peak: clear rates by difficulty, hero, weapon
  and item, live data from PostHog, and balance eras. Use when asked what is
  strong or weak, or before and after changing any number in src/lab.
---

# Balance

A headless bot (`src/lab/balance/simBot.ts`) climbs the mountain many times; `analyzer.ts` compares climbs with and without a thing.

```bash
npm run balance:summit-peak                        # the report
npx tsx scripts/balance-summit-peak.ts --mode deep # more climbs, less noise
npm run balance:summit-peak:check                  # fails on items that never fire
npm run balance:era:status                         # what changed since the last era
npm run balance:era:record -- --summary "…"        # record a change (needed before a push)
npm run analytics:posthog:pull-balance             # real players (needs the key in .env.local)
```

## What we aim for

- **Difficulty:** an average player clears Standard about nine times in ten, Challenging about two in three, Big Brain about half the time. A slow player should still win Standard. The three difficulties are data in `src/lab/difficulty.ts`.
- **Items are meant to be exciting.** A strong Legendary is fine; an item that does nothing is not. Fix dead items first, then traps, then runaways.
- **A hero's signature item** should visibly lift that hero, more than it lifts anyone else.

## Reading the numbers

- Pace matters more than anything: check slow, average and fast players, not one of them.
- Compare with the same seeds, with and without. Differences of a few points in quick mode are noise.
- The bot is good at looking and bad at planning. If a build needs a plan, teach the bot in `simBot.ts` before you call the build weak.
- Never mix data from before and after a balance era: [docs/posthog-analysis-rules.md](../../../docs/posthog-analysis-rules.md).
- Rows with mode `adventure`, `spire`, `free_play` or `classic` are from modes that no longer exist. The current game is mode `lab`.
