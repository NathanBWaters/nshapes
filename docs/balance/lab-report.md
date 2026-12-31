# Balance lab

v0.1.517, era E118. **54 of 100.** Written by `npm run balance -- --write`; what it measures and why: [the design](../plans/2026-12-30-balance-lab-design.md).

**Power** is the share of the foe's health taken over the share of the clock used: 1 is a win on the last second, 1.25 a win with 20% of the clock left. **A blowout** is a win with 70% or more left. Numbers in brackets are the range the true value is in, 19 times out of 20.

## Goals

| Goal | Now | Target | Last report |
|---|---:|---:|---:|
| 🟡 Wins are close | 36% of the clock left on a normal win (floors 3 to 6); the average fight of the typical player, won or lost, is worth 14% | about 20% (15 to 30%) |  |
| ✅ A normal player gets to the top about every second time | clears 52% (47% to 57%) | 45 to 70% | ✅ clears 53% (48% to 58%) |
| 🟡 An expert nearly always does | clears 75% (70% to 79%) | 75 to 95% |  |
| ✅ A good shopper usually gets to the top | clears 84% (80% to 88%) | 75 to 93% |  |
| ✅ No hero is a dud or a free win | Axolotl is ×1.30 as strong as Ember Tiger; clears differ by 15 points (luck taken out) | at most ×1.35 and 20 points | ✅ Corgi is ×1.27 as strong as Ember Tiger; clears differ by 14 points (luck taken out) |
| 🟡 What you buy matters | buying at random loses 55% (50% to 60%) of the climbs; a good build is ×1.59 as strong | loses 60 to 70% | 🟡 buying at random loses 56% (51% to 61%) of the climbs; a good build is ×1.61 as strong |
| 🟡 Buying for your build matters | buying the best cards whatever the build loses 11% (5% to 18%) of the clears | 15% or more |  |
| ✅ Slow people can win with a good build | twice as slow with a good build loses 42% (37% to 47%) of the climbs, with a normal one 76% | loses about 40% (30 to 45%) | ✅ twice as slow with a good build loses 45% (40% to 50%) of the climbs, with a normal one 76% |
| ❌ A good build lets you be slow | slow with a good build clears 58%, quick with a random one 82% | the good build wins | ❌ slow with a good build clears 55%, quick with a random one 83% |
| 🟡 Total destruction is earned | a master blows 33% of the foes away, a random shopper 6% | master 15 to 50%, random at most 5% | 🟡 a master blows 35% of the foes away, a random shopper 6% |
| 🟡 Coins buy a few cards, and choosing well pays | 2.6 new cards a Shop; a random buyer earns ×1.14 what a normal one does | 2.5 to 4.5 cards; random at most ×1.05 |  |
| ❌ Which Set you play matters | the best Set on the board hits ×1.49 an average one | ×1.8 or more, with a good build | ❌ the best Set on the board hits ×1.51 an average one |
| ❌ Items are real choices | 4 of 250 are worth buying whatever you play (no choice to make), 1 win the climb alone, 6 make no difference you could notice, 1 make you weaker | at most 10% worth it for everybody; the rest 0 |  |

## Kinds of player (Standard)

Everybody here is measured from real players ([how close they are](player-fit.md)). **Typical** is the person in the middle; the expert and the newcomer are two real people, with their own speed, slips and shopping.

| Player | Clears | Power | Clock left | Blowouts | F1 won · left | F2 won · left | F3 won · left | F4 won · left | F5 won · left | F6 won · left |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Typical | 52% (47%–57%) | 1.16 | 36% | 7% | 98% · 67% | 96% · 65% | 69% · 37% | 67% · 35% | 55% · 36% | 60% · 37% |
| Expert (measured) | 75% (70%–79%) | 1.52 | 44% | 11% | 100% · 73% | 98% · 70% | 81% · 48% | 78% · 42% | 73% · 43% | 73% · 43% |
| Newcomer (measured) | 9% (7%–13%) | 0.74 | 30% | 2% | 93% · 64% | 85% · 53% | 38% · 31% | 33% · 27% | 33% · 32% | 26% · 36% |
| Quick | 85% (81%–89%) | 1.78 | 49% | 16% | 100% · 78% | 99% · 77% | 92% · 54% | 86% · 48% | 83% · 48% | 77% · 46% |
| Twice as slow | 24% (20%–29%) | 0.84 | 32% | 4% | 88% · 58% | 87% · 55% | 47% · 30% | 47% · 30% | 47% · 36% | 42% · 36% |
| Sloppy | 50% (45%–55%) | 1.11 | 37% | 7% | 98% · 66% | 97% · 65% | 66% · 38% | 63% · 34% | 56% · 40% | 60% · 39% |
| Buys at random | 45% (40%–50%) | 1.06 | 36% | 6% | 98% · 67% | 97% · 65% | 69% · 38% | 51% · 29% | 59% · 36% | 55% · 39% |
| Only presses Auto Buy | 76% (71%–80%) | 1.59 | 45% | 13% | 98% · 67% | 99% · 70% | 82% · 44% | 74% · 44% | 74% · 44% | 79% · 50% |
| Newcomer who presses Auto Buy | 69% (64%–74%) | 1.45 | 45% | 12% | 93% · 64% | 97% · 68% | 73% · 43% | 68% · 45% | 74% · 47% | 76% · 49% |
| Buys for the build | 84% (80%–88%) | 1.69 | 48% | 16% | 98% · 67% | 97% · 72% | 86% · 48% | 80% · 45% | 86% · 51% | 79% · 50% |
| Buys the best cards, ignores the build | 75% (70%–79%) | 1.47 | 44% | 10% | 98% · 67% | 99% · 69% | 85% · 47% | 73% · 43% | 75% · 43% | 71% · 42% |
| Looks for a better Set | 44% (39%–49%) | 1.06 | 37% | 5% | 98% · 70% | 96% · 67% | 63% · 38% | 57% · 34% | 59% · 37% | 52% · 40% |
| Twice as slow, good build | 58% (53%–63%) | 1.21 | 41% | 10% | 88% · 58% | 92% · 65% | 69% · 43% | 59% · 38% | 73% · 45% | 66% · 41% |
| Quick, random build | 82% (78%–86%) | 1.73 | 49% | 15% | 100% · 78% | 99% · 76% | 92% · 56% | 79% · 44% | 81% · 48% | 77% · 50% |
| Master | 98% (96%–99%) | 2.72 | 62% | 33% | 100% · 78% | 100% · 81% | 97% · 65% | 98% · 60% | 96% · 63% | 94% · 62% |

## Money (Standard)

At the start of each floor: coins earned so far · coins still in hand · weapons and items owned. The usual climb.

| Player | F1 | F2 | F3 | F4 | F5 | F6 |
|---|---:|---:|---:|---:|---:|---:|
| Typical | 25 · 25 · 2 | 100 · 13 · 5 | 197.5 · 11 · 7 | 316 · 14 · 9 | 480 · 14 · 12 | 710.5 · 19.5 · 15 |
| Expert (measured) | 25 · 25 · 2 | 99.5 · 17 · 5 | 198 · 12 · 7 | 323 · 15 · 9 | 485 · 17 · 12 | 741 · 19.5 · 15 |
| Newcomer (measured) | 25 · 25 · 2 | 100 · 84 · 3 | 193 · 114 · 4 | 312 · 141 · 6 | 456 · 175 · 8 | 643 · 251.5 · 10 |
| Quick | 25 · 25 · 2 | 100 · 13 · 5 | 196 · 11 · 7 | 320 · 15 · 9 | 476 · 16 · 12 | 715.5 · 19 · 15 |
| Twice as slow | 25 · 25 · 2 | 102.5 · 17 · 5 | 198 · 12 · 7 | 314.5 · 15 · 9 | 483 · 16 · 12 | 676 · 16 · 15 |
| Sloppy | 25 · 25 · 2 | 100 · 14 · 5 | 197 · 11 · 7 | 316 · 16 · 9 | 480 · 15 · 12 | 696.5 · 18.5 · 15 |
| Buys at random | 25 · 25 · 2 | 100 · 4.5 · 6 | 198 · 4.5 · 9 | 323 · 7 · 12 | 515 · 8 · 16 | 807 · 8.5 · 20 |
| Only presses Auto Buy | 25 · 25 · 2 | 100 · 12 · 6 | 200.5 · 11 · 9 | 330 · 16 · 12 | 499 · 17 · 15 | 758 · 16 · 19 |
| Newcomer who presses Auto Buy | 25 · 25 · 2 | 100 · 11 · 6 | 202 · 11 · 9 | 334.5 · 15 · 12 | 496 · 16 · 15 | 733 · 17 · 18 |
| Buys for the build | 25 · 25 · 2 | 100 · 15.5 · 6 | 194 · 13 · 9 | 310 · 15 · 11 | 446 · 17 · 14 | 647 · 19 · 16.5 |
| Buys the best cards, ignores the build | 25 · 25 · 2 | 100 · 14 · 6 | 189 · 12 · 9 | 299 · 16 · 11.5 | 427 · 15 · 14 | 606 · 17 · 17 |
| Looks for a better Set | 25 · 25 · 2 | 101 · 16 · 5 | 194 · 11 · 7 | 311 · 17 · 9 | 477.5 · 20 · 12 | 690 · 18.5 · 15 |
| Twice as slow, good build | 25 · 25 · 2 | 101 · 15 · 6 | 196 · 11 · 9 | 312 · 16 · 11 | 461 · 18 · 14 | 655 · 21 · 17 |
| Quick, random build | 25 · 25 · 2 | 100 · 4 · 6 | 194 · 4 · 9 | 324 · 7 · 12 | 514.5 · 8.5 · 16 | 804.5 · 9 · 21 |
| Master | 25 · 25 · 2 | 100 · 13 · 6 | 192 · 13 · 9 | 300.5 · 15 · 11 | 433 · 15 · 14 | 609 · 19 · 16 |

## Harder climbs

| Difficulty | Player | Clears | Power | Clock left | Blowouts | F1 won · left | F2 won · left | F3 won · left | F4 won · left | F5 won · left | F6 won · left |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Challenging | Typical | 37% (30%–44%) | 0.99 | 36% | 4% | 94% · 62% | 90% · 59% | 45% · 34% | 55% · 38% | 55% · 36% | 60% · 38% |
| Challenging | Buys at random | 37% (30%–44%) | 0.95 | 33% | 3% | 94% · 62% | 88% · 62% | 51% · 34% | 43% · 28% | 57% · 32% | 65% · 36% |
| Challenging | Buys for the build | 67% (60%–73%) | 1.37 | 42% | 10% | 94% · 62% | 95% · 61% | 74% · 41% | 66% · 44% | 73% · 43% | 74% · 44% |
| Big Brain | Typical | 26% (20%–33%) | 0.97 | 36% | 5% | 74% · 59% | 64% · 41% | 57% · 35% | 70% · 38% | 57% · 35% | 33% · 33% |
| Big Brain | Buys at random | 27% (21%–34%) | 0.96 | 34% | 5% | 74% · 59% | 65% · 48% | 60% · 34% | 67% · 37% | 59% · 33% | 32% · 31% |
| Big Brain | Buys for the build | 62% (55%–69%) | 1.49 | 45% | 15% | 74% · 59% | 75% · 50% | 81% · 47% | 85% · 48% | 75% · 49% | 63% · 38% |

## Heroes (Standard, typical and planning players)

| Hero | Power, floors 3–6 | Clears | Clock left |
|---|---:|---:|---:|
| Axolotl | 1.87 (1.70–2.06) | 77% (64%–87%) | 35% |
| Emperor Penguin | 1.85 (1.52–2.25) | 79% (66%–88%) | 58% |
| Panda | 1.84 (1.62–2.08) | 69% (55%–80%) | 56% |
| Sly Fox | 1.82 (1.59–2.07) | 48% (35%–62%) | 41% |
| Crafty Platypus | 1.74 (1.57–1.92) | 79% (66%–88%) | 49% |
| Orange Tabby | 1.72 (1.53–1.94) | 67% (53%–78%) | 47% |
| Sleepy Sloth | 1.71 (1.52–1.93) | 79% (66%–88%) | 40% |
| Plump Pig | 1.69 (1.43–1.99) | 63% (48%–75%) | 46% |
| Corgi | 1.66 (1.48–1.87) | 69% (55%–80%) | 43% |
| Bandit Raccoon | 1.62 (1.44–1.83) | 65% (50%–77%) | 46% |
| March Hare | 1.62 (1.46–1.80) | 60% (46%–73%) | 38% |
| Monkey | 1.45 (1.32–1.59) | 69% (55%–80%) | 32% |
| Chill Capybara | 1.40 (1.28–1.53) | 58% (44%–71%) | 38% |
| Cairn Turtle | 1.36 (1.27–1.46) | 73% (59%–83%) | 36% |
| Ember Tiger | 1.35 (1.19–1.53) | 71% (57%–82%) | 44% |

## Does it matter which Set you play?

How much harder the best Set on the board hits than an average one, for a player with a planned build.

| Floor | Usual board | One board in ten |
|---|---:|---:|
| F1 | ×1.76 | ×3.59 |
| F2 | ×1.76 | ×2.65 |
| F3 | ×1.61 | ×2.66 |
| F4 | ×1.49 | ×3.17 |
| F5 | ×1.51 | ×3.77 |
| F6 | ×1.40 | ×2.54 |

## Items

What one copy does to power, from 3000 climbs that bought at random and never stopped. "Wrong build" shares few traits with the item, "right build" many.

### Auto-buy (4)

Worth buying whatever you play, so there is nothing to decide. Give them a price that hurts the wrong build, or make them ask for something.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Glass Furnace | +50% ±15 | +19% ±15 | ★★★★ | 64 | yes | 405 |
| Prism Veil | +31% ±9 | +23% ±10 | ★★ | 26 | yes | 741 |
| Fourth Beat | +29% ±14 | +4% ±11 | ★★★ | 42 |  | 487 |
| Glass Coat ×6 (upgrade) | +24% ±8 | +22% ±7 | ★★ | 25 | yes | 987 |

### Runaway (1)

One of these wins the climb by itself.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Optic Focus | +5% ±10 | +84% ±21 | ★★★ | 38 |  | 543 |

### Hurts (1)

Make you weaker, even where they fit best. A bug, or a card nobody should buy.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Smelt Hammer | +3% ±6 | −6% ±5 | ★★ | 24 | yes | 1051 |

### Dead (6)

You could not tell whether you own one, even in the build they are for.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| World Brush | +8% ±6 | −2% ±5 | ★★★ | 38 |  | 1635 |
| Retrigger Pack (upgrade) | +6% ±7 | −2% ±6 | ★★★★ | 50 |  | 1177 |
| Mirror Stamp ×3 (upgrade) | +1% ±7 | −1% ±6 | ★★★ | 25 |  | 1107 |
| Mirror Mint | +1% ±3 | +2% ±3 | ★ | 14 |  | 4782 |
| Repaint 8 Cards (upgrade) | +0% ±3 | +0% ±4 | ★ | 15 |  | 3278 |
| Prism Pinball | −8% ±24 | −12% ±21 | ★★★★ | 62 |  | 98 |

### Pays elsewhere (23)

Give hearts, coins, Rolls or Luck, which this measure does not see: judge them by hand.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Pyro Mint | +10% ±6 | +4% ±6 | ★ | 14 |  | 1328 |
| Treasure Map | +8% ±7 | +6% ±8 | ★★ | 24 |  | 686 |
| Clover Bunny | +8% ±8 | +6% ±7 | ★★ | 48 |  | 629 |
| Fortress Vault | +7% ±3 | +8% ±5 | ★ | 14 |  | 2017 |
| Echo Mint | +5% ±12 | −6% ±8 | ★★ | 24 |  | 518 |
| Gilded Tethers | +5% ±6 | −6% ±6 | ★ | 14 |  | 818 |
| Holo Mint | +4% ±5 | +3% ±5 | ★ | 14 |  | 1550 |
| Tardigrade Ward | +3% ±7 | +2% ±7 | ★★ | 26 | yes | 612 |
| Rainbow Mint | +2% ±6 | +1% ±7 | ★★ | 24 |  | 1384 |
| Piggy Bank | +2% ±6 | +3% ±7 | ★★ | 22 |  | 1345 |
| Bargain Coupon | +1% ±3 | −0% ±3 | ★ | 14 |  | 4053 |
| Lucky Clover | −0% ±4 | +1% ±4 | ★ | 12 | yes | 2254 |
| Golden Ticket (upgrade) | −0% ±5 | −2% ±6 | ★★ | 20 |  | 1277 |
| Loaded Dice | −0% ±6 | +5% ±6 | ★★ | 24 | yes | 1305 |
| Laser Mint | −0% ±7 | +8% ±8 | ★★ | 22 |  | 720 |
| Piggy Nest | −1% ±7 | −0% ±6 | ★★ | 24 |  | 1448 |
| Bounty Tag | −2% ±4 | +3% ±4 | ★ | 14 |  | 2082 |
| Gold Dip ×4 (upgrade) | −2% ±6 | −2% ±6 | ★★ | 25 |  | 1206 |
| Dread Banner | −5% ±7 | +0% ±7 | ★★★ | 38 | yes | 945 |
| Medic Pouch | −6% ±9 | −5% ±9 | ★★★ | 38 | yes | 403 |
| Link Mender | −6% ±10 | −8% ±11 | ★★ | 24 |  | 343 |
| Black Market | −7% ±7 | −7% ±8 | ★★★ | 44 |  | 1019 |
| Midas Debt | −16% ±6 | −14% ±7 | ★★★ | 42 | yes | 841 |

### Asks for a feat (7)

Pay for Sets made in a certain order. The simulated player never aims for one, so this says nothing about them.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Ascending Ladder | +10% ±8 | +9% ±7 | ★★ | 24 |  | 1079 |
| Shape Carousel | +6% ±5 | +5% ±6 | ★★ | 24 |  | 1074 |
| Chameleon Crown | +3% ±8 | −7% ±9 | ★★★ | 36 | yes | 814 |
| Clean Floor | +3% ±14 | +2% ±12 | ★★ | 66 | yes | 156 |
| Color Waltz | +3% ±7 | −4% ±6 | ★★ | 24 |  | 1278 |
| Five-Star Genius | +3% ±10 | −7% ±9 | ★★★★ | 50 |  | 456 |
| Count Cadence | +2% ±11 | −8% ±8 | ★★★ | 38 |  | 345 |

### Needs a build (12)

Worth a lot in the right build and nothing in the wrong one. This is what a good card looks like.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Razor Links | +1% ±12 | +16% ±14 | ★★★ | 40 | yes | 242 |
| Prism Lens | +1% ±3 | +32% ±4 | ★ | 12 | yes | 4263 |
| Bouncer Pin | +1% ±4 | +16% ±5 | ★ | 12 |  | 2251 |
| Pinball Bumper | +0% ±15 | +9% ±15 | ★★★ | 38 | yes | 191 |
| Top Banana | −3% ±10 | +9% ±12 | ★★★★ | 64 |  | 448 |
| Flawless Crystal | −4% ±12 | +19% ±13 | ★★ | 26 | yes | 273 |
| Storm Battery | −5% ±12 | +21% ±17 | ★★★ | 40 |  | 276 |
| Amber Hammer | −7% ±11 | +14% ±12 | ★★ | 24 |  | 299 |
| Shop Mirror | −8% ±8 | +1% ±9 | ★★★ | 54 |  | 683 |
| Rainbow Focus | −12% ±6 | +13% ±8 | ★★ | 24 | yes | 1423 |
| Volt Purist | −13% ±11 | +38% ±18 | ★★ | 24 | yes | 325 |
| Pure Optics Rig | −22% ±11 | +14% ±14 | ★★★★ | 62 | yes | 334 |

### Fine, or too rare to say (197)

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Waxed Lanes (Bowling Ball A) | +65% ±18 | +65% ±18 | ★★ | – |  | 45 |
| Seismic Charge (Proximity Mine B) | +59% ±14 | +59% ±14 | ★★ | – |  | 45 |
| Row by Row (Field Stone A) | +57% ±18 | +57% ±18 | ★ | – |  | 45 |
| Anvil Row (Mirror Shard A) | +57% ±12 | +57% ±12 | ★★ | – |  | 45 |
| Harmonic Echo (Echo Stone A) | +55% ±14 | +55% ±14 | ★★★ | – |  | 45 |
| Apex Scope (Sniper Lens A) | +55% ±15 | +55% ±15 | ★★★ | – |  | 45 |
| Blast Corral (Card Lasso B) | +52% ±15 | +52% ±15 | ★★ | – |  | 45 |
| Lead Actor (Understudy B) | +52% ±16 | +52% ±16 | ★★★ | – |  | 45 |
| Rope Corral (Card Lasso A) | +51% ±12 | +51% ±12 | ★★ | – |  | 45 |
| Kaleido Array (Mirror Splitter A) | +50% ±15 | +50% ±15 | ★ | – |  | 45 |
| Glacier Crush (Snowball B) | +49% ±9 | +49% ±9 | ★ | – | yes | 45 |
| King's Vault (Greedy Chest B) | +47% ±21 | +47% ±21 | ★★ | – |  | 45 |
| Twin Nova (Twin Seed B) | +46% ±13 | +46% ±13 | ★★ | – |  | 45 |
| Golden Motherlode (Golden Goose B) | +46% ±12 | +46% ±12 | ★★ | – |  | 45 |
| Thunder Cadence (War Drum A) | +45% ±13 | +45% ±13 | ★ | – |  | 45 |
| Minefield Grid (Proximity Mine A) | +44% ±12 | +44% ±12 | ★★ | – |  | 45 |
| Supernova Core (Blast Powder B) | +43% ±14 | +43% ±14 | ★ | – |  | 45 |
| Rainbow Coat (Paint Roller A) | +42% ±13 | +42% ±13 | ★ | – |  | 45 |
| Pyro Mortar (Blast Powder A) | +41% ±12 | +41% ±12 | ★ | – |  | 45 |
| Scrap Press (Trash Compactor A) | +41% ±14 | +41% ±14 | ★★ | – |  | 45 |
| Warpath Beat (War Drum B) | +40% ±13 | +40% ±13 | ★ | – |  | 45 |
| Infinite Hall (Clone Mirror A) | +37% ±12 | +37% ±12 | ★★ | – |  | 45 |
| Resonance Surge (Echo Stone B) | +36% ±11 | +36% ±11 | ★★★ | – |  | 45 |
| Turkey Strike (Bowling Ball B) | +36% ±11 | +36% ±11 | ★★ | – |  | 45 |
| Headshot Lens (Sniper Lens B) | +34% ±12 | +34% ±12 | ★★★ | – |  | 45 |
| Twin Stage (Understudy A) | +33% ±13 | +33% ±13 | ★★★ | – |  | 45 |
| Deadeye Sight (Crossbow Sight A) | +32% ±13 | +32% ±13 | ★★ | – |  | 45 |
| Mimic Vault (Greedy Chest A) | +32% ±13 | +32% ±13 | ★★ | – |  | 45 |
| Volatile Tethers | +32% ±20 | +21% ±17 | ★★★ | 40 |  | 248 |
| Zen Grid (Neat Freak A) | +31% ±11 | +31% ±11 | ★ | – |  | 45 |
| Lodestone Beam (Magnet A) | +31% ±13 | +31% ±13 | ★ | – |  | 45 |
| Horizon Monolith (Field Stone B) | +30% ±10 | +30% ±10 | ★ | – |  | 45 |
| Wildfire Trail (Flint Spark A) | +30% ±13 | +30% ±13 | ★ | – |  | 45 |
| Spectrum Nova (Prism Compass B) | +29% ±13 | +29% ±13 | ★★★ | – |  | 45 |
| Chrome Finish (Paint Roller B) | +29% ±9 | +29% ±9 | ★ | – |  | 45 |
| Neural Web (Link Stone A) | +28% ±13 | +28% ±13 | ★ | – |  | 45 |
| High Tide | +28% ±16 | +54% ±15 | ★★★★ | 64 |  | 525 |
| Avalanche Roll (Snowball A) | +28% ±9 | +28% ±9 | ★ | – | yes | 45 |
| Polar Pull (Magnet B) | +27% ±11 | +27% ±11 | ★ | – |  | 45 |
| Retribution Aegis (Aegis Ward B) | +27% ±8 | +27% ±8 | ★★ | – |  | 45 |
| Molten Socket (Mirror Shard B) | +27% ±9 | +27% ±9 | ★★ | – |  | 45 |
| Power Nap | +26% ±12 | +26% ±12 | ★★ | 24 | yes | 976 |
| Pressure Cooker | +26% ±16 | +17% ±12 | ★★ | 24 |  | 306 |
| Singularity Cube (Trash Compactor B) | +26% ±11 | +26% ±11 | ★★ | – |  | 45 |
| Hyper Pinball (Chaos Shard B) | +25% ±8 | +25% ±8 | ★★ | – |  | 45 |
| Mirrored Echo (Twin Seed A) | +25% ±8 | +25% ±8 | ★★ | – |  | 45 |
| Prism Reflection (Clone Mirror B) | +25% ±11 | +25% ±11 | ★★ | – |  | 45 |
| Aegis Ward | +24% ±9 | +37% ±14 | ★★ | 24 | yes | 1290 |
| Shield Bash | +24% ±12 | +15% ±12 | ★★★ | 38 | yes | 446 |
| Inferno Core | +24% ±14 | +18% ±16 | ★★★ | 42 |  | 356 |
| Voltage Tether (Link Stone B) | +24% ±12 | +24% ±12 | ★ | – |  | 45 |
| Focus Beam (Prismatic Ray B) | +23% ±10 | +23% ±10 | ★★ | – |  | 45 |
| Prism Lattice (Prismatic Ray A) | +22% ±8 | +22% ±8 | ★★ | – |  | 45 |
| Gilded Jackpot (Piñata A) | +22% ±7 | +22% ±7 | ★★ | – |  | 45 |
| Jackpot Crown | +22% ±14 | +28% ±16 | ★★★★ | 64 | yes | 335 |
| Wild Card | +21% ±7 | +12% ±7 | ★★ | 22 | yes | 2068 |
| Understudy | +21% ±9 | +31% ±11 | ★★★ | 40 | yes | 438 |
| Trait Weaver (Wild Card A) | +21% ±10 | +21% ±10 | ★★ | – |  | 45 |
| Slim Deck Blade | +21% ±12 | +2% ±9 | ★★★ | 38 |  | 617 |
| Spotless Sweep (Neat Freak B) | +21% ±8 | +21% ±8 | ★ | – |  | 45 |
| Bastion Ring (Aegis Ward A) | +20% ±8 | +20% ±8 | ★★ | – |  | 45 |
| Iron Bamboo | +20% ±21 | +8% ±19 | ★★★★ | 168 |  | 122 |
| Powder Keg (Piñata B) | +20% ±11 | +20% ±11 | ★★ | – |  | 45 |
| Sunbeam Lens (Mirror Splitter B) | +20% ±8 | +20% ±8 | ★ | – |  | 45 |
| Titan Anvil | +20% ±11 | +46% ±15 | ★★★★ | 64 |  | 417 |
| Piercing Bolt (Crossbow Sight B) | +20% ±11 | +20% ±11 | ★★ | – |  | 45 |
| Executioner's Crown | +19% ±16 | +33% ±22 | ★★★★ | 66 | yes | 228 |
| Magnet | +19% ±6 | +23% ±6 | ★ | 14 | yes | 1912 |
| Piñata | +19% ±6 | +26% ±7 | ★★ | 24 |  | 2128 |
| Snowball | +19% ±6 | +12% ±9 | ★ | 15 | yes | 1960 |
| Napalm Drum (Oil Canister B) | +19% ±12 | +19% ±12 | ★ | – |  | 45 |
| Full Board Bounty | +18% ±11 | +54% ±14 | ★★★ | 40 | yes | 418 |
| Link Stone | +18% ±7 | +46% ±11 | ★ | 14 |  | 1555 |
| Slick Pipeline (Oil Canister A) | +18% ±9 | +18% ±9 | ★ | – |  | 45 |
| Volt Overdrive | +17% ±21 | +32% ±26 | ★★★★ | 62 |  | 127 |
| Live Wire | +17% ±19 | +24% ±22 | ★★★★ | 62 |  | 113 |
| Crit Shrapnel | +17% ±8 | +36% ±9 | ★★ | 26 | yes | 935 |
| Echo Stone | +17% ±9 | +28% ±13 | ★★★ | 40 | yes | 1290 |
| Glass Lance | +16% ±9 | +19% ±9 | ★★ | 26 | yes | 868 |
| Chaos Shard | +16% ±10 | +43% ±17 | ★★ | 24 |  | 1203 |
| Double Take | +16% ±7 | +20% ±6 | ★★ | 24 | yes | 1597 |
| Crucible Blaze (Flint Spark B) | +16% ±7 | +16% ±7 | ★ | – |  | 45 |
| Scarred Crown | +16% ±10 | +24% ±10 | ★★★ | 38 |  | 516 |
| Card Lasso | +16% ±8 | +25% ±9 | ★★ | 24 | yes | 1664 |
| Sniper Lens | +16% ±7 | +22% ±8 | ★★★ | 40 | yes | 1660 |
| Immortal Bloom | +15% ±13 | +7% ±15 | ★★★★ | 64 |  | 277 |
| Sharp Whetstone | +15% ±4 | +10% ±4 | ★ | 12 | yes | 2689 |
| Pinball Storm (Chaos Shard A) | +15% ±7 | +15% ±7 | ★★ | – |  | 45 |
| Double-Dip Sap | +14% ±12 | +21% ±12 | ★★ | 24 |  | 240 |
| Sticky Sap ×7 (upgrade) | +14% ±8 | +13% ±6 | ★★ | 25 |  | 1100 |
| Meteor Slam (Falling Tiles B) | +14% ±7 | +14% ±7 | ★ | – |  | 45 |
| Gilded Flock (Golden Goose A) | +14% ±9 | +14% ±9 | ★★ | – |  | 45 |
| Super Ball | +14% ±14 | +17% ±13 | ★★ | 26 | yes | 629 |
| Gilded Ember | +14% ±7 | +18% ±7 | ★★ | 25 | yes | 1319 |
| Clarity Lens | +14% ±5 | +8% ±4 | ★ | 16 | yes | 3330 |
| Crit Echo | +14% ±10 | +22% ±11 | ★★★ | 40 | yes | 600 |
| Proximity Mine | +14% ±9 | +40% ±10 | ★★ | 24 | yes | 1849 |
| Assassin's Edge (Keen Dagger B) | +13% ±6 | +13% ±6 | ★ | – | yes | 45 |
| Masterpiece Canvas (World Brush A) | +13% ±10 | +13% ±10 | ★★★ | – |  | 45 |
| Unique Catalyst | +13% ±12 | +14% ±13 | ★★★★ | 64 | yes | 358 |
| Clone Mirror | +13% ±6 | +8% ±6 | ★★ | 26 |  | 2349 |
| Mirror Splitter | +13% ±4 | +23% ±5 | ★ | 14 | yes | 3772 |
| Twin Stiletto (Keen Dagger A) | +13% ±8 | +13% ±8 | ★ | – | yes | 45 |
| Time Crystal ×3 (upgrade) | +13% ±9 | +11% ±8 | ★★★ | 25 |  | 740 |
| Flint Spark | +13% ±6 | +13% ±6 | ★ | 14 |  | 2252 |
| Rally Horn | +13% ±10 | +48% ±19 | ★★ | 24 |  | 1268 |
| Avalanche Drop (Falling Tiles A) | +13% ±8 | +13% ±8 | ★ | – |  | 45 |
| Storm Generator (Overvolt Coil A) | +13% ±7 | +13% ±7 | ★★★ | – |  | 45 |
| Chain Reaction | +13% ±14 | +18% ±14 | ★★★★ | 64 | yes | 248 |
| Confetti Nova | +13% ±15 | +0% ±14 | ★★ | 24 |  | 247 |
| Mirror Shard | +12% ±7 | +18% ±8 | ★★ | 24 |  | 1450 |
| Tesla Overload (Overvolt Coil B) | +12% ±6 | +12% ±6 | ★★★ | – |  | 45 |
| Oil Canister | +12% ±5 | +28% ±5 | ★ | 14 | yes | 2314 |
| Lightning Tail | +12% ±11 | +1% ±13 | ★★ | 24 | yes | 874 |
| Gilded Mural (World Brush B) | +12% ±11 | +12% ±11 | ★★★ | – |  | 45 |
| Boss Hunter | +12% ±10 | +15% ±10 | ★★★ | 38 | yes | 512 |
| Amber Detonator | +12% ±7 | +19% ±7 | ★★★ | 40 |  | 938 |
| Phoenix Feather | +11% ±10 | +6% ±9 | ★★★ | 84 |  | 398 |
| Foil Collector | +11% ±8 | +17% ±9 | ★★★ | 38 |  | 831 |
| Bingo Card | +11% ±7 | +16% ±7 | ★★ | 24 |  | 1135 |
| Bone Dice | +10% ±6 | +16% ±7 | ★★ | 22 | yes | 1549 |
| Bowling Ball | +10% ±6 | +22% ±6 | ★★ | 24 | yes | 1875 |
| Golden Goose | +10% ±7 | +10% ±7 | ★★ | 26 | yes | 1034 |
| Golden Catalyst | +10% ±8 | +15% ±8 | ★★★ | 40 | yes | 825 |
| Prism Compass | +10% ±7 | +4% ±9 | ★★★ | 38 |  | 1731 |
| Joker's Deal (Wild Card B) | +10% ±5 | +10% ±5 | ★★ | – |  | 45 |
| Chroma Supernova | +10% ±10 | +26% ±14 | ★★★★ | 66 | yes | 498 |
| Trash Compactor | +10% ±6 | +20% ±10 | ★★ | 26 | yes | 2055 |
| Harvest Scythe | +10% ±10 | +12% ±9 | ★★★ | 38 | yes | 607 |
| Smelter's Echo | +10% ±13 | +37% ±15 | ★★★ | 40 |  | 427 |
| Blast Powder | +9% ±5 | +30% ±10 | ★ | 14 | yes | 2157 |
| Keen Dagger | +9% ±7 | +7% ±8 | ★ | 14 | yes | 1803 |
| Apex Prism (Prism Compass A) | +9% ±7 | +9% ±7 | ★★★ | – |  | 45 |
| Twin Seed | +9% ±6 | +15% ±6 | ★★ | 24 | yes | 1993 |
| Kintsugi Gold | +9% ±19 | +11% ±18 | ★★★ | 36 |  | 29 |
| Eternal Flame | +9% ±11 | +21% ±11 | ★★★ | 42 | yes | 762 |
| Cramped Dynamite | +9% ±7 | +18% ±7 | ★★ | 24 | yes | 1153 |
| Powder Seal ×3 (upgrade) | +9% ±8 | +10% ±9 | ★★ | 25 |  | 772 |
| Pinball Bombs | +9% ±10 | +12% ±12 | ★★ | 25 |  | 338 |
| Shrapnel Loom | +9% ±9 | +4% ±11 | ★★★ | 38 |  | 607 |
| Devil's Bargain | +9% ±7 | +13% ±7 | ★★ | 24 | yes | 797 |
| Speed Sparks | +9% ±4 | +5% ±4 | ★ | 12 |  | 2341 |
| Neat Freak | +9% ±5 | +10% ±5 | ★ | 15 |  | 2777 |
| World Tree (Bonsai Sapling B) | +8% ±4 | +8% ±4 | ★★ | – |  | 45 |
| Sticky Shrapnel | +8% ±7 | +4% ±8 | ★ | 14 |  | 730 |
| Lightning Rod | +8% ±9 | +12% ±12 | ★★★ | 38 |  | 464 |
| Field Stone | +8% ±6 | +2% ±4 | ★ | 15 |  | 2064 |
| Tile Anvil (upgrade) | +8% ±7 | +7% ±7 | ★★ | 20 |  | 918 |
| Money Cannon | +8% ±10 | +20% ±15 | ★★★★ | 64 |  | 821 |
| Northern Lights | +8% ±11 | +42% ±20 | ★★★★ | 64 |  | 495 |
| Heart Siphon | +8% ±7 | +16% ±8 | ★★ | 24 |  | 972 |
| Copper Fuse | +8% ±3 | +28% ±5 | ★ | 12 |  | 3583 |
| Greedy Chest | +8% ±5 | +6% ±6 | ★★ | 26 |  | 2096 |
| Prismatic Ray | +8% ±7 | +20% ±16 | ★★ | 26 |  | 1390 |
| Falling Tiles | +7% ±4 | +7% ±4 | ★ | 14 |  | 3707 |
| Thunderhead | +7% ±13 | +21% ±14 | ★★★★ | 66 |  | 517 |
| Oil Slick ×3 (upgrade) | +7% ±8 | +11% ±7 | ★★ | 25 |  | 569 |
| Steel Plating ×2 (upgrade) | +7% ±8 | +5% ±7 | ★★ | 25 | yes | 1049 |
| Sugar Rush | +7% ±11 | +5% ±12 | ★★ | 24 |  | 289 |
| Prism Stamp ×3 (upgrade) | +7% ±6 | +8% ±7 | ★★★ | 25 |  | 996 |
| Crossbow Sight | +7% ±7 | +2% ±11 | ★★ | 24 |  | 1423 |
| Nine Lives | +7% ±8 | +2% ±9 | ★★★ | 42 |  | 669 |
| Ancient Orchard (Bonsai Sapling A) | +7% ±5 | +7% ±5 | ★★ | – |  | 45 |
| Overheal Cannon | +6% ±8 | +3% ±7 | ★★ | 26 |  | 906 |
| Unique Purist | +6% ±7 | +12% ±8 | ★★★ | 42 | yes | 676 |
| Master's Anvil | +6% ±13 | +15% ±13 | ★★★★ | 60 |  | 378 |
| Bullseye Tally | +6% ±8 | +10% ±8 | ★★ | 26 |  | 716 |
| Heavy Purse | +6% ±7 | +3% ±5 | ★★ | 24 |  | 1380 |
| 2 Trait Wilds (upgrade) | +6% ±6 | −0% ±7 | ★★★ | 25 |  | 1022 |
| Golden Bone | +6% ±11 | +8% ±11 | ★★★ | 42 |  | 698 |
| Overvolt Coil | +6% ±8 | +13% ±15 | ★★★ | 38 |  | 1297 |
| Living Mountain | +6% ±9 | +30% ±13 | ★★★ | 42 |  | 888 |
| Echo Well (upgrade) | +5% ±8 | +0% ±7 | ★★★ | 35 |  | 842 |
| Bonsai Sapling | +5% ±7 | +7% ±6 | ★★ | 24 |  | 949 |
| Ink Blotter | +5% ±5 | +5% ±5 | ★ | 14 |  | 1891 |
| Holo Fuse | +5% ±7 | +9% ±10 | ★★ | 26 |  | 698 |
| Paint Roller | +4% ±5 | +6% ±4 | ★ | 14 |  | 3084 |
| Trait Sculptor | +4% ±9 | +6% ±7 | ★★★ | 40 |  | 635 |
| Powder Purse | +4% ±7 | +16% ±8 | ★★★ | 40 | yes | 764 |
| War Drum | +4% ±6 | +21% ±13 | ★ | 14 | yes | 1588 |
| Coin Beam | +4% ±7 | +26% ±9 | ★★★ | 40 | yes | 923 |
| Hot Spot | +4% ±5 | +3% ±5 | ★★ | 24 |  | 1419 |
| Marked Column | +3% ±7 | +15% ±9 | ★★ | 24 |  | 807 |
| Prism Chrysalis | +3% ±9 | +8% ±8 | ★★ | 26 | yes | 713 |
| Aegis Nova | +2% ±12 | +4% ±13 | ★★★★ | 62 | yes | 283 |
| Storm Fanfare (Rally Horn B) | +2% ±9 | +2% ±9 | ★★ | – |  | 45 |
| Arc Conductor | +2% ±7 | +2% ±9 | ★★ | 24 |  | 641 |
| Thunder Brigade (Rally Horn A) | +2% ±10 | +2% ±10 | ★★ | – |  | 45 |
| Bolt Forge ×12 (upgrade) | +1% ±4 | +8% ±4 | ★ | 15 |  | 2459 |
| Overclock Drum | +1% ±9 | +0% ±17 | ★★★ | 38 | yes | 355 |
| Link Spool ×2 (upgrade) | −0% ±5 | +2% ±4 | ★ | 20 |  | 2095 |
| Mark Detonator | −0% ±11 | −3% ±12 | ★★★★ | 64 |  | 302 |
| Miracle Fertilizer | −1% ±9 | +1% ±8 | ★★★ | 36 |  | 605 |
| Bounty Ink ×6 (upgrade) | −1% ±6 | +1% ±6 | ★★ | 25 |  | 1064 |
| Static Coin | −1% ±4 | +3% ±4 | ★ | 14 |  | 2185 |
| Trim 5 Cards (upgrade) | −1% ±5 | +3% ±4 | ★ | 15 |  | 2247 |
| Abyssal Hook | −2% ±8 | +3% ±7 | ★★ | 24 |  | 725 |

## Real players

First tries on Standard, alone (pulled 2026-12-31T01:54). "Then" is against the foe they met, "today" the same damage per second against today's foe. Heroes and items changed between versions too, so compare "today" with the simulator only for the newest group. Nothing is corrected for: how close the simulated player is to real ones is measured apart from this, on the versions they played (`npm run balance:fit-player`, docs/balance/player-fit.md).

### v0.1.500 and later

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 6 | 2 | 83% | 1.57 | 1.35 | 3.23 |
| F2 | 4 | 2 | 100% | 2.45 | 2.39 | 2.89 |
| F3 | 4 | 2 | 75% | 1.06 | 0.98 | 1.26 |
| F4 | 3 | 2 | 67% | 0.79 | 0.68 | 1.25 |
| F5 | 3 | 2 | 67% | 0.95 | 0.90 | 1.05 |
| F6 | 2 | 1 | 100% | 3.46 | 2.73 | 1.05 |

### v0.1.492 to v0.1.499

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 22 | 1 | 100% | 4.25 | 3.24 | 3.23 |
| F2 | 22 | 1 | 100% | 2.98 | 3.18 | 2.89 |
| F3 | 23 | 1 | 48% | 1.31 | 1.36 | 1.26 |
| F4 | 12 | 1 | 58% | 1.08 | 1.15 | 1.25 |
| F5 | 8 | 1 | 100% | 2.66 | 2.94 | 1.05 |
| F6 | 8 | 1 | 63% | 1.65 | 1.80 | 1.05 |

### v0.1.484 to v0.1.491

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 12 | 3 | 92% | 3.17 | 2.63 | 3.23 |
| F2 | 10 | 2 | 90% | 2.25 | 2.70 | 2.89 |
| F3 | 7 | 2 | 71% | 1.66 | 1.49 | 1.26 |
| F4 | 6 | 2 | 50% | 0.86 | 0.66 | 1.25 |
| F5 | 4 | 2 | 50% | 1.52 | 1.30 | 1.05 |
| F6 | 4 | 2 | 25% | 0.44 | 0.34 | 1.05 |
