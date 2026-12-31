# Balance lab

v0.1.522, era E120. **57 of 100.** Written by `npm run balance -- --write`; what it measures and why: [the design](../plans/2026-12-30-balance-lab-design.md).

**Power** is the share of the foe's health taken over the share of the clock used: 1 is a win on the last second, 1.25 a win with 20% of the clock left. **A blowout** is a win with 70% or more left. Numbers in brackets are the range the true value is in, 19 times out of 20.

## Goals

| Goal | Now | Target | Last report |
|---|---:|---:|---:|
| 🟡 Wins are close | 31% of the clock left on a normal win (floors 3 to 6); the average fight of the typical player, won or lost, is worth 0% | about 20% (15 to 30%) | 🟡 36% of the clock left on a normal win (floors 3 to 6); the average fight of the typical player, won or lost, is worth 14% |
| ✅ Somebody new wins on Relaxed | clears 76% (69% to 81%) | 75 to 97% |  |
| ✅ Somebody new can win on Standard | clears 30% (25% to 35%) | 25 to 55% |  |
| ✅ A normal player usually gets to the top on Standard | clears 82% (78% to 86%) | 65 to 85% | ✅ clears 52% (47% to 57%) |
| ❌ An expert nearly always does | clears 57% (52% to 62%) | 75 to 95% | 🟡 clears 75% (70% to 79%) |
| 🟡 A good shopper usually gets to the top | clears 70% (65% to 74%) | 75 to 93% | ✅ clears 84% (80% to 88%) |
| 🟡 No hero is a dud or a free win | Emperor Penguin is ×1.34 as strong as Ember Tiger; clears differ by 24 points (luck taken out) | at most ×1.35 and 20 points | ✅ Axolotl is ×1.30 as strong as Ember Tiger; clears differ by 15 points (luck taken out) |
| ✅ What you buy matters | buying at random loses 62% (57% to 67%) of the climbs; a good build is ×1.47 as strong | loses 60 to 70% | 🟡 buying at random loses 55% (50% to 60%) of the climbs; a good build is ×1.59 as strong |
| 🟡 Buying for your build matters | buying the best cards whatever the build loses 10% (0% to 19%) of the clears | 15% or more | 🟡 buying the best cards whatever the build loses 11% (5% to 18%) of the clears |
| 🟡 Slow people can win with a good build | twice as slow with a good build loses 51% (46% to 56%) of the climbs, with a normal one 88% | loses about 40% (30 to 45%) | ✅ twice as slow with a good build loses 42% (37% to 47%) of the climbs, with a normal one 76% |
| ❌ A good build lets you be slow | slow with a good build clears 49%, quick with a random one 71% | the good build wins | ❌ slow with a good build clears 58%, quick with a random one 82% |
| ✅ Total destruction is earned | a master blows 30% of the foes away, a random shopper 4% | master 15 to 50%, random at most 5% | 🟡 a master blows 33% of the foes away, a random shopper 6% |
| 🟡 Coins buy a few cards, and choosing well pays | 2.4 new cards a Shop; a random buyer earns ×1.14 what a normal one does | 2.5 to 4.5 cards; random at most ×1.05 | 🟡 2.6 new cards a Shop; a random buyer earns ×1.14 what a normal one does |
| 🟡 Which Set you play matters | the best Set on the board hits ×1.67 an average one | ×1.8 or more, with a good build | ❌ the best Set on the board hits ×1.49 an average one |
| ❌ Items are real choices | 3 of 249 are worth buying whatever you play (no choice to make), 0 win the climb alone, 6 make no difference you could notice, 0 make you weaker | at most 10% worth it for everybody; the rest 0 |  |

## Kinds of player (Standard)

Everybody here is measured from real players ([how close they are](player-fit.md)). **Typical** is the person in the middle; the expert and the newcomer are two real people, with their own speed, slips and shopping.

| Player | Clears | Power | Clock left | Blowouts | F1 won · left | F2 won · left | F3 won · left | F4 won · left | F5 won · left | F6 won · left |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Typical | 82% (78%–86%) | 1.60 | 45% | 12% | 100% · 76% | 99% · 74% | 89% · 53% | 82% · 44% | 74% · 40% | 77% · 44% |
| Expert (measured) | 93% (90%–96%) | 2.13 | 56% | 22% | 100% · 81% | 100% · 81% | 97% · 61% | 91% · 54% | 89% · 55% | 86% · 55% |
| Newcomer (measured) | 30% (26%–35%) | 0.99 | 35% | 3% | 99% · 74% | 97% · 66% | 59% · 39% | 54% · 32% | 42% · 32% | 41% · 33% |
| Quick | 95% (92%–97%) | 2.44 | 61% | 30% | 100% · 84% | 100% · 83% | 99% · 67% | 95% · 59% | 92% · 58% | 86% · 60% |
| Twice as slow | 55% (50%–60%) | 1.19 | 37% | 7% | 98% · 69% | 98% · 68% | 75% · 42% | 61% · 35% | 61% · 35% | 58% · 39% |
| Sloppy | 76% (71%–80%) | 1.40 | 45% | 10% | 100% · 76% | 99% · 74% | 86% · 52% | 78% · 43% | 73% · 39% | 62% · 44% |
| Buys at random | 77% (73%–81%) | 1.55 | 46% | 13% | 100% · 76% | 100% · 77% | 88% · 55% | 78% · 42% | 73% · 43% | 71% · 44% |
| Only presses Auto Buy | 96% (94%–98%) | 2.42 | 59% | 29% | 100% · 76% | 100% · 80% | 98% · 63% | 93% · 57% | 93% · 56% | 89% · 59% |
| Newcomer who presses Auto Buy | 92% (88%–94%) | 2.10 | 56% | 26% | 99% · 74% | 100% · 79% | 93% · 62% | 88% · 53% | 86% · 55% | 83% · 56% |
| Buys for the build | 97% (95%–99%) | 2.54 | 60% | 29% | 100% · 76% | 100% · 79% | 98% · 64% | 95% · 58% | 95% · 61% | 91% · 57% |
| Buys the best cards, ignores the build | 94% (92%–96%) | 2.16 | 57% | 22% | 100% · 76% | 100% · 80% | 99% · 62% | 90% · 54% | 90% · 57% | 87% · 51% |
| Looks for a better Set | 74% (69%–78%) | 1.50 | 46% | 12% | 100% · 79% | 99% · 76% | 87% · 50% | 78% · 44% | 73% · 45% | 67% · 38% |
| Twice as slow, good build | 88% (85%–91%) | 1.87 | 52% | 19% | 98% · 69% | 98% · 74% | 89% · 56% | 79% · 50% | 91% · 53% | 80% · 49% |
| Quick, random build | 94% (92%–96%) | 2.41 | 62% | 32% | 100% · 84% | 100% · 84% | 98% · 70% | 93% · 59% | 90% · 57% | 86% · 60% |
| Master | 100% (98%–100%) | 4.05 | 74% | 59% | 100% · 84% | 100% · 86% | 100% · 75% | 99% · 72% | 100% · 76% | 99% · 71% |

## Money (Standard)

At the start of each floor: coins earned so far · coins still in hand · weapons and items owned. The usual climb.

| Player | F1 | F2 | F3 | F4 | F5 | F6 |
|---|---:|---:|---:|---:|---:|---:|
| Typical | 25 · 25 · 2 | 100 · 26 · 4 | 196 · 16.5 · 7 | 320 · 26 · 9 | 471.5 · 22 · 11 | 695 · 33 · 14 |
| Expert (measured) | 25 · 25 · 2 | 99 · 27.5 · 4 | 192 · 21.5 · 7 | 314 · 33 · 9 | 472 · 34 · 12 | 687 · 41 · 14 |
| Newcomer (measured) | 25 · 25 · 2 | 100 · 88.5 · 3 | 195 · 131.5 · 4 | 315.5 · 195.5 · 5 | 476.5 · 276 · 7 | 682.5 · 334 · 8 |
| Quick | 25 · 25 · 2 | 100 · 24.5 · 4 | 192 · 17 · 7 | 312 · 24 · 9 | 465 · 25 · 11 | 680.5 · 34 · 14 |
| Twice as slow | 25 · 25 · 2 | 104.5 · 26.5 · 4 | 198 · 16 · 7 | 323 · 26 · 9 | 468 · 24 · 11 | 670 · 35 · 14 |
| Sloppy | 25 · 25 · 2 | 100 · 26 · 4 | 195 · 17 · 7 | 320 · 29 · 9 | 476 · 23 · 11 | 696 · 34 · 14 |
| Buys at random | 25 · 25 · 2 | 100 · 4 · 6 | 198.5 · 4 · 9 | 333 · 7 · 12 | 530 · 9 · 15 | 818 · 10 · 19 |
| Only presses Auto Buy | 25 · 25 · 2 | 100 · 15 · 6 | 196 · 11 · 9 | 322 · 16 · 12 | 509 · 14 · 15 | 766 · 17 · 18 |
| Newcomer who presses Auto Buy | 25 · 25 · 2 | 100 · 15 · 6 | 198 · 11 · 9 | 324 · 15 · 12 | 504 · 14 · 15 | 769 · 18 · 18 |
| Buys for the build | 25 · 25 · 2 | 100 · 11 · 6 | 194 · 10 · 9 | 303 · 14 · 11 | 439 · 17 · 13 | 607 · 16 · 16 |
| Buys the best cards, ignores the build | 25 · 25 · 2 | 100 · 12 · 7 | 188.5 · 10 · 9 | 297 · 13 · 12 | 420 · 14 · 14 | 578 · 16 · 16 |
| Looks for a better Set | 25 · 25 · 2 | 101.5 · 28 · 4 | 195.5 · 18 · 7 | 313.5 · 23 · 9 | 472.5 · 24 · 11 | 695 · 33 · 13 |
| Twice as slow, good build | 25 · 25 · 2 | 104 · 11 · 6 | 195 · 10 · 9 | 309 · 14 · 11 | 442 · 15 · 14 | 611 · 19 · 16 |
| Quick, random build | 25 · 25 · 2 | 100 · 4 · 6 | 198 · 4 · 9 | 327 · 6 · 12 | 514.5 · 7 · 15 | 815 · 11 · 19 |
| Master | 25 · 25 · 2 | 100 · 11 · 6 | 190 · 10 · 9 | 302 · 14 · 11 | 433 · 16 · 13 | 597 · 17 · 15 |

## Relaxed, Challenging and Big Brain

| Difficulty | Player | Clears | Power | Clock left | Blowouts | F1 won · left | F2 won · left | F3 won · left | F4 won · left | F5 won · left | F6 won · left |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Relaxed | Typical | 98% (95%–99%) | 3.15 | 69% | 46% | 100% · 88% | 99% · 88% | 99% · 76% | 98% · 66% | 97% · 69% | 93% · 66% |
| Relaxed | Newcomer (measured) | 76% (69%–81%) | 1.56 | 52% | 14% | 100% · 87% | 100% · 84% | 94% · 59% | 87% · 52% | 77% · 46% | 53% · 50% |
| Relaxed | Twice as slow | 97% (94%–99%) | 2.37 | 60% | 28% | 100% · 85% | 99% · 85% | 97% · 68% | 95% · 58% | 97% · 59% | 87% · 55% |
| Challenging | Typical | 33% (28%–38%) | 0.96 | 31% | 4% | 94% · 61% | 90% · 59% | 56% · 31% | 49% · 32% | 49% · 28% | 52% · 37% |
| Challenging | Expert (measured) | 57% (52%–62%) | 1.22 | 40% | 8% | 98% · 69% | 95% · 67% | 71% · 40% | 65% · 39% | 61% · 39% | 61% · 42% |
| Challenging | Newcomer (measured) | 3% (2%–5%) | 0.64 | 23% | 1% | 89% · 59% | 75% · 49% | 26% · 21% | 24% · 24% | 20% · 22% | 25% · 30% |
| Challenging | Quick | 69% (64%–74%) | 1.45 | 44% | 12% | 100% · 74% | 95% · 70% | 82% · 47% | 75% · 45% | 71% · 41% | 66% · 42% |
| Challenging | Twice as slow | 12% (9%–16%) | 0.78 | 29% | 2% | 84% · 55% | 78% · 47% | 35% · 30% | 32% · 27% | 41% · 32% | 40% · 33% |
| Challenging | Sloppy | 29% (24%–34%) | 0.91 | 33% | 4% | 93% · 61% | 90% · 57% | 54% · 30% | 47% · 34% | 46% · 34% | 45% · 40% |
| Challenging | Buys at random | 38% (33%–43%) | 0.97 | 34% | 4% | 94% · 61% | 94% · 62% | 57% · 37% | 44% · 29% | 53% · 35% | 62% · 44% |
| Challenging | Only presses Auto Buy | 67% (62%–72%) | 1.42 | 43% | 12% | 94% · 61% | 98% · 64% | 71% · 41% | 70% · 39% | 72% · 46% | 74% · 45% |
| Challenging | Newcomer who presses Auto Buy | 51% (46%–56%) | 1.26 | 43% | 11% | 89% · 59% | 94% · 63% | 61% · 40% | 61% · 42% | 68% · 46% | 62% · 48% |
| Challenging | Buys for the build | 70% (65%–74%) | 1.43 | 44% | 11% | 94% · 61% | 97% · 66% | 81% · 42% | 69% · 39% | 79% · 47% | 68% · 45% |
| Challenging | Buys the best cards, ignores the build | 63% (58%–68%) | 1.26 | 40% | 8% | 94% · 61% | 97% · 65% | 79% · 41% | 61% · 37% | 74% · 40% | 61% · 39% |
| Challenging | Looks for a better Set | 28% (23%–33%) | 0.90 | 30% | 3% | 97% · 64% | 93% · 59% | 51% · 35% | 46% · 27% | 51% · 28% | 40% · 31% |
| Challenging | Twice as slow, good build | 49% (44%–54%) | 1.14 | 40% | 8% | 84% · 55% | 91% · 60% | 60% · 38% | 54% · 37% | 74% · 46% | 63% · 45% |
| Challenging | Quick, random build | 71% (66%–75%) | 1.40 | 46% | 11% | 100% · 74% | 99% · 75% | 85% · 49% | 75% · 42% | 72% · 44% | 63% · 48% |
| Challenging | Master | 96% (93%–98%) | 2.51 | 60% | 30% | 100% · 74% | 100% · 78% | 95% · 62% | 90% · 58% | 96% · 60% | 91% · 59% |
| Big Brain | Typical | 21% (15%–27%) | 0.95 | 33% | 4% | 74% · 59% | 59% · 41% | 65% · 30% | 71% · 38% | 58% · 28% | 23% · 26% |
| Big Brain | Buys at random | 29% (23%–36%) | 0.98 | 37% | 5% | 74% · 59% | 76% · 40% | 63% · 35% | 68% · 39% | 60% · 40% | 30% · 35% |
| Big Brain | Buys for the build | 61% (53%–67%) | 1.54 | 48% | 13% | 74% · 59% | 78% · 53% | 83% · 47% | 81% · 49% | 79% · 52% | 65% · 43% |

## Heroes (Standard, typical and planning players)

| Hero | Power, floors 3–6 | Clears | Clock left |
|---|---:|---:|---:|
| Emperor Penguin | 2.93 (2.44–3.51) | 85% (73%–93%) | 64% |
| March Hare | 2.75 (2.50–3.02) | 94% (83%–98%) | 53% |
| Panda | 2.71 (2.33–3.15) | 83% (70%–91%) | 55% |
| Sly Fox | 2.68 (2.34–3.07) | 67% (53%–78%) | 50% |
| Orange Tabby | 2.57 (2.30–2.88) | 85% (73%–93%) | 55% |
| Axolotl | 2.53 (2.31–2.77) | 96% (86%–99%) | 53% |
| Corgi | 2.52 (2.29–2.77) | 92% (80%–97%) | 51% |
| Crafty Platypus | 2.48 (2.25–2.73) | 98% (89%–100%) | 51% |
| Sleepy Sloth | 2.42 (2.17–2.69) | 96% (86%–99%) | 55% |
| Plump Pig | 2.39 (2.14–2.67) | 98% (89%–100%) | 56% |
| Monkey | 2.37 (2.18–2.59) | 90% (78%–96%) | 53% |
| Bandit Raccoon | 2.25 (2.04–2.50) | 85% (73%–93%) | 57% |
| Chill Capybara | 2.04 (1.84–2.25) | 94% (83%–98%) | 49% |
| Cairn Turtle | 2.00 (1.89–2.12) | 98% (89%–100%) | 48% |
| Ember Tiger | 1.94 (1.77–2.13) | 85% (73%–93%) | 52% |

## Does it matter which Set you play?

How much harder the best Set on the board hits than an average one, for a player with a planned build.

| Floor | Usual board | One board in ten |
|---|---:|---:|
| F1 | ×1.76 | ×3.56 |
| F2 | ×1.71 | ×2.84 |
| F3 | ×1.57 | ×3.14 |
| F4 | ×1.51 | ×3.31 |
| F5 | ×1.75 | ×3.44 |
| F6 | ×1.80 | ×3.17 |

## Items

What one copy does to power, from 3000 climbs that bought at random and never stopped. "Wrong build" shares few traits with the item, "right build" many.

### Auto-buy (3)

Worth buying whatever you play, so there is nothing to decide. Give them a price that hurts the wrong build, or make them ask for something.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Volt Overdrive | +35% ±20 | +49% ±30 | ★★★★ | 62 |  | 126 |
| Scarred Crown | +28% ±12 | +16% ±8 | ★★★ | 38 |  | 451 |
| Boss Hunter | +26% ±10 | +21% ±10 | ★★★ | 38 | yes | 428 |

### Dead (6)

You could not tell whether you own one, even in the build they are for.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Master's Anvil | +8% ±12 | −7% ±12 | ★★★★ | 60 |  | 352 |
| Smelt Hammer | +7% ±7 | −1% ±6 | ★★ | 24 | yes | 1032 |
| Bone Dice | +3% ±7 | −1% ±7 | ★★ | 22 | yes | 1572 |
| Mirror Mint | −0% ±3 | +1% ±3 | ★ | 14 |  | 4528 |
| Mirror Stamp ×3 (upgrade) | −1% ±7 | −5% ±6 | ★★★ | 25 |  | 1123 |
| Repaint 8 Cards (upgrade) | −4% ±3 | −2% ±3 | ★ | 15 |  | 2871 |

### Pays elsewhere (21)

Give hearts, coins, Rolls or Luck, which this measure does not see: judge them by hand.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Clover Bunny | +11% ±9 | +10% ±11 | ★★ | 48 |  | 483 |
| Fortress Vault | +8% ±4 | +9% ±4 | ★ | 14 |  | 1875 |
| Pyro Mint | +6% ±5 | −3% ±5 | ★ | 14 |  | 1406 |
| Rainbow Mint | +4% ±6 | −6% ±6 | ★★ | 24 |  | 1163 |
| Golden Ticket (upgrade) | +4% ±6 | +2% ±6 | ★★ | 20 |  | 1134 |
| Lucky Clover | +3% ±4 | +1% ±5 | ★ | 12 | yes | 1943 |
| Loaded Dice | +3% ±6 | −4% ±6 | ★★ | 24 | yes | 1278 |
| Bargain Coupon | +3% ±3 | +5% ±4 | ★ | 14 |  | 3594 |
| Holo Mint | +2% ±5 | +2% ±5 | ★ | 14 |  | 1531 |
| Gilded Tethers | +1% ±8 | −7% ±7 | ★ | 14 |  | 671 |
| Piggy Nest | +1% ±6 | +2% ±6 | ★★ | 24 |  | 1423 |
| Gold Dip ×4 (upgrade) | −0% ±6 | +7% ±6 | ★★ | 25 |  | 995 |
| Echo Mint | −1% ±11 | +5% ±10 | ★★ | 24 |  | 474 |
| Treasure Map | −1% ±8 | +2% ±8 | ★★ | 24 |  | 692 |
| Bounty Tag | −2% ±5 | −2% ±4 | ★ | 14 |  | 1898 |
| Black Market | −3% ±7 | −9% ±9 | ★★★ | 44 |  | 998 |
| Dread Banner | −4% ±7 | −7% ±7 | ★★★ | 38 | yes | 947 |
| Piggy Bank | −4% ±6 | −5% ±7 | ★★ | 22 |  | 1310 |
| Link Mender | −5% ±10 | −8% ±8 | ★★ | 24 |  | 316 |
| Midas Debt | −10% ±7 | −8% ±9 | ★★★ | 42 | yes | 729 |
| Medic Pouch | −10% ±8 | −6% ±9 | ★★★ | 38 | yes | 461 |

### Asks for a feat (7)

Pay for Sets made in a certain order. The simulated player never aims for one, so this says nothing about them.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Shape Carousel | +10% ±6 | +5% ±7 | ★★ | 24 |  | 879 |
| Ascending Ladder | +5% ±7 | +4% ±7 | ★★ | 24 |  | 972 |
| Color Waltz | +4% ±7 | +2% ±7 | ★★ | 24 |  | 1235 |
| Count Cadence | +1% ±10 | +2% ±10 | ★★★ | 38 |  | 359 |
| Clean Floor | −1% ±15 | +8% ±13 | ★★ | 66 | yes | 167 |
| Five-Star Genius | −3% ±10 | +9% ±11 | ★★★★ | 50 |  | 429 |
| Chameleon Crown | −3% ±7 | +9% ±9 | ★★★ | 36 | yes | 779 |

### Needs a build (13)

Worth a lot in the right build and nothing in the wrong one. This is what a good card looks like.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Bouncer Pin | +3% ±3 | +13% ±5 | ★ | 12 |  | 1972 |
| Full Board Bounty | +3% ±11 | +45% ±11 | ★★★ | 40 | yes | 410 |
| Prism Lens | +0% ±3 | +32% ±5 | ★ | 12 | yes | 4056 |
| Golden Catalyst | −1% ±8 | +12% ±9 | ★★★ | 40 | yes | 743 |
| Bolt Forge ×12 (upgrade) | −1% ±4 | +7% ±4 | ★ | 15 |  | 2148 |
| Laser Mint | −5% ±8 | +11% ±10 | ★★ | 22 |  | 730 |
| Razor Links | −9% ±15 | +10% ±17 | ★★★ | 40 | yes | 194 |
| Storm Battery | −9% ±15 | +16% ±15 | ★★★ | 40 |  | 250 |
| Rainbow Focus | −9% ±6 | +14% ±8 | ★★ | 24 | yes | 1277 |
| Mark Detonator | −11% ±12 | +1% ±12 | ★★★★ | 64 |  | 268 |
| Prism Pinball | −14% ±17 | +1% ±23 | ★★★★ | 62 |  | 130 |
| Volt Purist | −22% ±13 | +45% ±14 | ★★ | 24 | yes | 301 |
| Pure Optics Rig | −25% ±9 | +1% ±11 | ★★★★ | 62 | yes | 323 |

### Fine, or too rare to say (200)

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Blast Corral (Card Lasso B) | +61% ±14 | +61% ±14 | ★★ | – |  | 45 |
| King's Vault (Greedy Chest B) | +61% ±22 | +61% ±22 | ★★ | – |  | 45 |
| Waxed Lanes (Bowling Ball A) | +56% ±17 | +56% ±17 | ★★ | – |  | 45 |
| Anvil Row (Mirror Shard A) | +55% ±10 | +55% ±10 | ★★ | – |  | 45 |
| Row by Row (Field Stone A) | +52% ±15 | +52% ±15 | ★ | – |  | 45 |
| Kaleido Array (Mirror Splitter A) | +52% ±17 | +52% ±17 | ★ | – |  | 45 |
| Rope Corral (Card Lasso A) | +51% ±12 | +51% ±12 | ★★ | – |  | 45 |
| Harmonic Echo (Echo Stone A) | +49% ±11 | +49% ±11 | ★★★ | – |  | 45 |
| Glacier Crush (Snowball B) | +46% ±11 | +46% ±11 | ★ | – | yes | 45 |
| Seismic Charge (Proximity Mine B) | +46% ±14 | +46% ±14 | ★★ | – |  | 45 |
| Resonance Surge (Echo Stone B) | +45% ±10 | +45% ±10 | ★★★ | – |  | 45 |
| Mimic Vault (Greedy Chest A) | +43% ±16 | +43% ±16 | ★★ | – |  | 45 |
| Twin Nova (Twin Seed B) | +41% ±13 | +41% ±13 | ★★ | – |  | 45 |
| Prism Reflection (Clone Mirror B) | +39% ±10 | +39% ±10 | ★★ | – |  | 45 |
| Apex Scope (Sniper Lens A) | +39% ±12 | +39% ±12 | ★★★ | – |  | 45 |
| Scrap Press (Trash Compactor A) | +39% ±12 | +39% ±12 | ★★ | – |  | 45 |
| Lodestone Beam (Magnet A) | +39% ±12 | +39% ±12 | ★ | – |  | 45 |
| Minefield Grid (Proximity Mine A) | +37% ±11 | +37% ±11 | ★★ | – |  | 45 |
| Pyro Mortar (Blast Powder A) | +36% ±9 | +36% ±9 | ★ | – |  | 45 |
| Thunder Cadence (War Drum A) | +36% ±13 | +36% ±13 | ★ | – |  | 45 |
| Warpath Beat (War Drum B) | +36% ±10 | +36% ±10 | ★ | – |  | 45 |
| Lead Actor (Understudy B) | +36% ±11 | +36% ±11 | ★★★ | – |  | 45 |
| Infinite Hall (Clone Mirror A) | +35% ±13 | +35% ±13 | ★★ | – |  | 45 |
| Powder Keg (Piñata B) | +34% ±10 | +34% ±10 | ★★ | – |  | 45 |
| Golden Motherlode (Golden Goose B) | +34% ±12 | +34% ±12 | ★★ | – |  | 45 |
| Supernova Core (Blast Powder B) | +34% ±11 | +34% ±11 | ★ | – |  | 45 |
| Gilded Jackpot (Piñata A) | +33% ±9 | +33% ±9 | ★★ | – |  | 45 |
| Neural Web (Link Stone A) | +32% ±11 | +32% ±11 | ★ | – |  | 45 |
| Live Wire | +32% ±23 | +42% ±25 | ★★★★ | 62 |  | 117 |
| Horizon Monolith (Field Stone B) | +32% ±9 | +32% ±9 | ★ | – |  | 45 |
| Molten Socket (Mirror Shard B) | +32% ±7 | +32% ±7 | ★★ | – |  | 45 |
| Polar Pull (Magnet B) | +31% ±10 | +31% ±10 | ★ | – |  | 45 |
| Rainbow Coat (Paint Roller A) | +31% ±13 | +31% ±13 | ★ | – |  | 45 |
| Turkey Strike (Bowling Ball B) | +31% ±10 | +31% ±10 | ★★ | – |  | 45 |
| Wildfire Trail (Flint Spark A) | +30% ±11 | +30% ±11 | ★ | – |  | 45 |
| Deadeye Sight (Crossbow Sight A) | +29% ±10 | +29% ±10 | ★★ | – |  | 45 |
| Spectrum Nova (Prism Compass B) | +29% ±10 | +29% ±10 | ★★★ | – |  | 45 |
| Pressure Cooker | +28% ±16 | +16% ±11 | ★★ | 24 |  | 330 |
| Zen Grid (Neat Freak A) | +28% ±9 | +28% ±9 | ★ | – |  | 45 |
| Chrome Finish (Paint Roller B) | +28% ±9 | +28% ±9 | ★ | – |  | 45 |
| Voltage Tether (Link Stone B) | +26% ±10 | +26% ±10 | ★ | – |  | 45 |
| Retribution Aegis (Aegis Ward B) | +25% ±9 | +25% ±9 | ★★ | – |  | 45 |
| Avalanche Roll (Snowball A) | +24% ±7 | +24% ±7 | ★ | – | yes | 45 |
| Immortal Bloom | +23% ±16 | +19% ±15 | ★★★★ | 64 |  | 276 |
| Understudy | +23% ±12 | +22% ±14 | ★★★ | 40 | yes | 321 |
| Headshot Lens (Sniper Lens B) | +23% ±10 | +23% ±10 | ★★★ | – |  | 45 |
| Chaos Shard | +22% ±10 | +51% ±16 | ★★ | 24 |  | 1234 |
| Singularity Cube (Trash Compactor B) | +22% ±13 | +22% ±13 | ★★ | – |  | 45 |
| Bingo Card | +21% ±9 | +8% ±8 | ★★ | 24 |  | 911 |
| Echo Stone | +21% ±8 | +14% ±13 | ★★★ | 40 | yes | 1290 |
| Masterpiece Canvas (World Brush A) | +21% ±7 | +21% ±7 | ★★★ | – |  | 45 |
| Gilded Mural (World Brush B) | +21% ±9 | +21% ±9 | ★★★ | – |  | 45 |
| Shield Bash | +21% ±10 | +23% ±12 | ★★★ | 38 | yes | 366 |
| Apex Prism (Prism Compass A) | +20% ±8 | +20% ±8 | ★★★ | – |  | 45 |
| Proximity Mine | +20% ±11 | +39% ±8 | ★★ | 24 | yes | 1878 |
| Trait Weaver (Wild Card A) | +20% ±8 | +20% ±8 | ★★ | – |  | 45 |
| Sunbeam Lens (Mirror Splitter B) | +20% ±7 | +20% ±7 | ★ | – |  | 45 |
| Iron Bamboo | +20% ±17 | +28% ±17 | ★★★★ | 168 |  | 166 |
| Inferno Core | +19% ±12 | +22% ±13 | ★★★ | 42 |  | 370 |
| Super Ball | +19% ±14 | +40% ±15 | ★★ | 26 | yes | 713 |
| Napalm Drum (Oil Canister B) | +19% ±8 | +19% ±8 | ★ | – |  | 45 |
| Smelter's Echo | +19% ±12 | +40% ±15 | ★★★ | 40 |  | 361 |
| Oil Canister | +18% ±5 | +26% ±5 | ★ | 14 | yes | 2464 |
| Keen Dagger | +18% ±6 | +9% ±7 | ★ | 14 | yes | 1915 |
| Clone Mirror | +18% ±6 | +11% ±5 | ★★ | 26 |  | 2435 |
| Focus Beam (Prismatic Ray B) | +18% ±6 | +18% ±6 | ★★ | – |  | 45 |
| Mirrored Echo (Twin Seed A) | +18% ±10 | +18% ±10 | ★★ | – |  | 45 |
| Bastion Ring (Aegis Ward A) | +18% ±8 | +18% ±8 | ★★ | – |  | 45 |
| Slick Pipeline (Oil Canister A) | +18% ±8 | +18% ±8 | ★ | – |  | 45 |
| Glass Coat ×6 (upgrade) | +18% ±7 | +12% ±7 | ★★ | 25 | yes | 946 |
| Aegis Ward | +17% ±8 | +24% ±12 | ★★ | 24 | yes | 1238 |
| Amber Hammer | +17% ±13 | +12% ±13 | ★★ | 24 |  | 265 |
| Piercing Bolt (Crossbow Sight B) | +17% ±10 | +17% ±10 | ★★ | – |  | 45 |
| Trash Compactor | +17% ±6 | +21% ±8 | ★★ | 26 | yes | 2232 |
| Sniper Lens | +17% ±8 | +22% ±7 | ★★★ | 40 | yes | 1723 |
| Prism Lattice (Prismatic Ray A) | +17% ±7 | +17% ±7 | ★★ | – |  | 45 |
| Mirror Shard | +17% ±7 | +12% ±8 | ★★ | 24 |  | 1431 |
| World Tree (Bonsai Sapling B) | +16% ±5 | +16% ±5 | ★★ | – |  | 45 |
| Snowball | +16% ±6 | +7% ±8 | ★ | 15 | yes | 1968 |
| Spotless Sweep (Neat Freak B) | +16% ±8 | +16% ±8 | ★ | – |  | 45 |
| Prism Compass | +16% ±7 | +10% ±9 | ★★★ | 38 |  | 1602 |
| Titan Anvil | +16% ±11 | +35% ±15 | ★★★★ | 64 |  | 437 |
| Prism Veil | +16% ±11 | +20% ±10 | ★★ | 26 | yes | 718 |
| Twin Stiletto (Keen Dagger A) | +16% ±5 | +16% ±5 | ★ | – | yes | 45 |
| Flawless Crystal | +16% ±13 | +12% ±12 | ★★ | 26 | yes | 268 |
| Prismatic Ray | +16% ±8 | +28% ±12 | ★★ | 26 |  | 1363 |
| Confetti Nova | +16% ±12 | +15% ±12 | ★★ | 24 |  | 274 |
| Sugar Rush | +16% ±12 | +20% ±13 | ★★ | 24 |  | 277 |
| Storm Generator (Overvolt Coil A) | +16% ±6 | +16% ±6 | ★★★ | – |  | 45 |
| Bowling Ball | +16% ±6 | +21% ±6 | ★★ | 24 | yes | 1886 |
| Harvest Scythe | +16% ±12 | −1% ±9 | ★★★ | 38 | yes | 580 |
| Fourth Beat | +15% ±12 | +7% ±10 | ★★★ | 42 |  | 573 |
| Crit Echo | +15% ±12 | +16% ±12 | ★★★ | 40 | yes | 439 |
| Avalanche Drop (Falling Tiles A) | +15% ±5 | +15% ±5 | ★ | – |  | 45 |
| Card Lasso | +15% ±7 | +18% ±7 | ★★ | 24 | yes | 1797 |
| Cramped Dynamite | +15% ±7 | +24% ±7 | ★★ | 24 | yes | 1160 |
| Hyper Pinball (Chaos Shard B) | +14% ±7 | +14% ±7 | ★★ | – |  | 45 |
| Mirror Splitter | +14% ±4 | +22% ±4 | ★ | 14 | yes | 4086 |
| Wild Card | +14% ±6 | +10% ±7 | ★★ | 22 | yes | 2174 |
| Foil Collector | +14% ±9 | +14% ±7 | ★★★ | 38 |  | 844 |
| Tardigrade Ward | +13% ±8 | +15% ±9 | ★★ | 26 | yes | 597 |
| Crit Shrapnel | +13% ±8 | +37% ±10 | ★★ | 26 | yes | 809 |
| Aegis Nova | +13% ±13 | +20% ±15 | ★★★★ | 62 | yes | 210 |
| Power Nap | +13% ±9 | +12% ±10 | ★★ | 24 | yes | 1092 |
| Rally Horn | +13% ±10 | +30% ±15 | ★★ | 24 |  | 1199 |
| Clarity Lens | +13% ±5 | +2% ±4 | ★ | 16 | yes | 3013 |
| Magnet | +13% ±6 | +23% ±6 | ★ | 14 | yes | 2065 |
| Glass Furnace | +13% ±13 | +25% ±16 | ★★★★ | 64 | yes | 404 |
| Assassin's Edge (Keen Dagger B) | +13% ±5 | +13% ±5 | ★ | – | yes | 45 |
| Blast Powder | +13% ±6 | +20% ±10 | ★ | 14 | yes | 2236 |
| Piñata | +13% ±5 | +25% ±6 | ★★ | 24 |  | 2318 |
| Glass Lance | +13% ±7 | +23% ±8 | ★★ | 26 | yes | 772 |
| High Tide | +12% ±11 | +32% ±15 | ★★★★ | 64 |  | 589 |
| Living Mountain | +12% ±9 | +38% ±12 | ★★★ | 42 |  | 893 |
| Eternal Flame | +12% ±10 | +15% ±10 | ★★★ | 42 | yes | 884 |
| Heart Siphon | +12% ±6 | +13% ±7 | ★★ | 24 |  | 865 |
| Sharp Whetstone | +12% ±4 | +14% ±4 | ★ | 12 | yes | 2339 |
| Crucible Blaze (Flint Spark B) | +11% ±7 | +11% ±7 | ★ | – |  | 45 |
| Chroma Supernova | +11% ±13 | +25% ±16 | ★★★★ | 66 | yes | 392 |
| Money Cannon | +11% ±12 | +17% ±18 | ★★★★ | 64 |  | 920 |
| Link Stone | +11% ±6 | +42% ±12 | ★ | 14 |  | 1633 |
| Meteor Slam (Falling Tiles B) | +11% ±5 | +11% ±5 | ★ | – |  | 45 |
| Ancient Orchard (Bonsai Sapling A) | +11% ±5 | +11% ±5 | ★★ | – |  | 45 |
| Neat Freak | +11% ±4 | +10% ±4 | ★ | 15 |  | 3190 |
| Flint Spark | +11% ±6 | +14% ±5 | ★ | 14 |  | 2243 |
| Optic Focus | +11% ±8 | +70% ±17 | ★★★ | 38 |  | 526 |
| Bullseye Tally | +10% ±8 | +24% ±7 | ★★ | 26 |  | 724 |
| Joker's Deal (Wild Card B) | +10% ±4 | +10% ±4 | ★★ | – |  | 45 |
| Amber Detonator | +10% ±8 | +8% ±8 | ★★★ | 40 |  | 980 |
| Gilded Ember | +10% ±5 | +9% ±7 | ★★ | 25 | yes | 1181 |
| Chain Reaction | +10% ±16 | +17% ±14 | ★★★★ | 64 | yes | 228 |
| Golden Goose | +10% ±6 | +10% ±6 | ★★ | 26 | yes | 1186 |
| Northern Lights | +10% ±13 | +34% ±16 | ★★★★ | 64 |  | 589 |
| Copper Fuse | +10% ±3 | +31% ±5 | ★ | 12 |  | 3356 |
| Slim Deck Blade | +10% ±9 | +7% ±9 | ★★★ | 38 |  | 636 |
| Phoenix Feather | +9% ±10 | +5% ±10 | ★★★ | 84 |  | 438 |
| Twin Seed | +9% ±5 | +17% ±6 | ★★ | 24 | yes | 2054 |
| Greedy Chest | +9% ±5 | +13% ±6 | ★★ | 26 |  | 2030 |
| Sticky Shrapnel | +9% ±8 | +10% ±8 | ★ | 14 |  | 718 |
| Executioner's Crown | +9% ±17 | +21% ±16 | ★★★★ | 66 | yes | 222 |
| Jackpot Crown | +9% ±13 | +17% ±14 | ★★★★ | 64 | yes | 389 |
| Falling Tiles | +9% ±4 | +10% ±4 | ★ | 14 |  | 4116 |
| Thunderhead | +9% ±11 | +5% ±11 | ★★★★ | 66 |  | 633 |
| Kintsugi Gold | +9% ±23 | +7% ±21 | ★★★ | 36 |  | 29 |
| Thunder Brigade (Rally Horn A) | +9% ±6 | +9% ±6 | ★★ | – |  | 45 |
| Marked Column | +9% ±9 | +8% ±9 | ★★ | 24 |  | 817 |
| World Brush | +8% ±6 | +4% ±5 | ★★★ | 38 |  | 1739 |
| Holo Fuse | +8% ±8 | +8% ±7 | ★★ | 26 |  | 594 |
| Retrigger Pack (upgrade) | +8% ±6 | +4% ±5 | ★★★★ | 50 |  | 1649 |
| Speed Sparks | +8% ±4 | +7% ±5 | ★ | 12 |  | 2189 |
| Double Take | +8% ±6 | +16% ±5 | ★★ | 24 | yes | 1567 |
| Sticky Sap ×7 (upgrade) | +8% ±7 | +6% ±6 | ★★ | 25 |  | 973 |
| Crossbow Sight | +8% ±7 | +6% ±9 | ★★ | 24 |  | 1403 |
| Double-Dip Sap | +7% ±10 | +9% ±12 | ★★ | 24 |  | 292 |
| Time Crystal ×3 (upgrade) | +7% ±8 | +6% ±8 | ★★★ | 25 |  | 791 |
| Overheal Cannon | +7% ±7 | +4% ±8 | ★★ | 26 |  | 761 |
| Pinball Bombs | +7% ±11 | +19% ±12 | ★★ | 25 |  | 349 |
| Field Stone | +7% ±5 | +3% ±4 | ★ | 15 |  | 2311 |
| Bonsai Sapling | +7% ±6 | +7% ±5 | ★★ | 24 |  | 1140 |
| Ink Blotter | +7% ±5 | +6% ±5 | ★ | 14 |  | 1816 |
| Nine Lives | +6% ±8 | +2% ±9 | ★★★ | 42 |  | 733 |
| Coin Beam | +6% ±8 | +13% ±10 | ★★★ | 40 | yes | 875 |
| Storm Fanfare (Rally Horn B) | +6% ±6 | +6% ±6 | ★★ | – |  | 45 |
| Oil Slick ×3 (upgrade) | +6% ±7 | −0% ±8 | ★★ | 25 |  | 656 |
| Unique Purist | +6% ±7 | +8% ±8 | ★★★ | 42 | yes | 577 |
| Steel Plating ×2 (upgrade) | +5% ±8 | +9% ±8 | ★★ | 25 | yes | 957 |
| Devil's Bargain | +5% ±7 | +9% ±8 | ★★ | 24 | yes | 691 |
| Heavy Purse | +5% ±6 | +6% ±7 | ★★ | 24 |  | 1215 |
| Volatile Tethers | +5% ±15 | +17% ±15 | ★★★ | 40 |  | 203 |
| Shrapnel Loom | +5% ±8 | +11% ±9 | ★★★ | 38 |  | 625 |
| Tesla Overload (Overvolt Coil B) | +5% ±4 | +5% ±4 | ★★★ | – |  | 45 |
| Top Banana | +5% ±10 | +11% ±11 | ★★★★ | 64 |  | 561 |
| Pinball Storm (Chaos Shard A) | +5% ±6 | +5% ±6 | ★★ | – |  | 45 |
| Echo Well (upgrade) | +5% ±7 | +3% ±7 | ★★★ | 35 |  | 1002 |
| Powder Purse | +5% ±7 | +24% ±10 | ★★★ | 40 | yes | 807 |
| Trait Sculptor | +5% ±8 | +6% ±8 | ★★★ | 40 |  | 621 |
| Shop Mirror | +4% ±7 | +5% ±9 | ★★★ | 54 |  | 720 |
| War Drum | +4% ±6 | +8% ±10 | ★ | 14 | yes | 1597 |
| Lightning Tail | +4% ±9 | +9% ±15 | ★★ | 24 | yes | 1021 |
| Trim 5 Cards (upgrade) | +4% ±5 | +3% ±4 | ★ | 15 |  | 2143 |
| Overclock Drum | +4% ±10 | +2% ±10 | ★★★ | 38 | yes | 380 |
| Lightning Rod | +3% ±10 | +12% ±12 | ★★★ | 38 |  | 453 |
| Link Spool ×2 (upgrade) | +3% ±5 | +4% ±5 | ★ | 20 |  | 1709 |
| Miracle Fertilizer | +3% ±9 | +10% ±10 | ★★★ | 36 |  | 618 |
| Tile Anvil (upgrade) | +2% ±6 | +2% ±6 | ★★ | 20 |  | 1004 |
| Prism Chrysalis | +2% ±9 | +5% ±9 | ★★ | 26 | yes | 720 |
| Bounty Ink ×6 (upgrade) | +2% ±7 | +4% ±7 | ★★ | 25 |  | 906 |
| Gilded Flock (Golden Goose A) | +2% ±8 | +2% ±8 | ★★ | – |  | 45 |
| Pinball Bumper | +2% ±14 | +7% ±12 | ★★★ | 38 | yes | 229 |
| Hot Spot | +2% ±5 | +7% ±5 | ★★ | 24 |  | 1259 |
| Prism Stamp ×3 (upgrade) | +2% ±6 | +10% ±6 | ★★★ | 25 |  | 1103 |
| Golden Bone | +2% ±9 | +6% ±10 | ★★★ | 42 |  | 780 |
| Arc Conductor | +2% ±7 | +5% ±8 | ★★ | 24 |  | 648 |
| Unique Catalyst | +1% ±12 | +8% ±14 | ★★★★ | 64 | yes | 360 |
| 2 Trait Wilds (upgrade) | +1% ±5 | +3% ±6 | ★★★ | 25 |  | 1018 |
| Overvolt Coil | +1% ±9 | +8% ±17 | ★★★ | 38 |  | 1273 |
| Paint Roller | +1% ±4 | +7% ±4 | ★ | 14 |  | 3244 |
| Static Coin | −0% ±4 | +6% ±5 | ★ | 14 |  | 1993 |
| Powder Seal ×3 (upgrade) | −1% ±7 | +5% ±10 | ★★ | 25 |  | 851 |
| Abyssal Hook | −1% ±7 | +2% ±8 | ★★ | 24 |  | 714 |

## Real players

First tries on Standard, alone (pulled just now). "Then" is against the foe they met, "today" the same damage per second against today's foe. Heroes and items changed between versions too, so compare "today" with the simulator only for the newest group. Nothing is corrected for: how close the simulated player is to real ones is measured apart from this, on the versions they played (`npm run balance:fit-player`, docs/balance/player-fit.md).

### v0.1.500 and later

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 13 | 4 | 92% | 5.37 | 5.30 | 4.55 |
| F2 | 10 | 4 | 100% | 4.99 | 5.71 | 4.15 |
| F3 | 10 | 4 | 80% | 1.97 | 2.28 | 1.95 |
| F4 | 8 | 4 | 75% | 1.67 | 1.84 | 1.61 |
| F5 | 7 | 3 | 86% | 2.47 | 2.83 | 1.45 |
| F6 | 6 | 2 | 100% | 3.11 | 3.70 | 1.46 |

### v0.1.492 to v0.1.499

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 22 | 1 | 100% | 5.98 | 4.57 | 4.55 |
| F2 | 22 | 1 | 100% | 4.19 | 4.47 | 4.15 |
| F3 | 23 | 1 | 48% | 1.54 | 1.59 | 1.95 |
| F4 | 12 | 1 | 58% | 1.31 | 1.39 | 1.61 |
| F5 | 8 | 1 | 100% | 3.73 | 4.12 | 1.45 |
| F6 | 8 | 1 | 63% | 2.03 | 2.22 | 1.46 |

### v0.1.484 to v0.1.491

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 12 | 3 | 92% | 4.22 | 3.50 | 4.55 |
| F2 | 10 | 2 | 90% | 3.05 | 3.66 | 4.15 |
| F3 | 7 | 2 | 71% | 2.11 | 1.89 | 1.95 |
| F4 | 6 | 2 | 50% | 1.02 | 0.78 | 1.61 |
| F5 | 4 | 2 | 50% | 1.80 | 1.53 | 1.45 |
| F6 | 4 | 2 | 25% | 0.48 | 0.37 | 1.46 |
