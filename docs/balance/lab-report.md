# Balance lab

v0.1.513, era E116. **15 of 100.** Written by `npm run balance -- --write`; what it measures and why: [the design](../plans/2026-12-30-balance-lab-design.md).

**Power** is the share of the foe's health taken over the share of the clock used: 1 is a win on the last second, 1.25 a win with 20% of the clock left. **A blowout** is a win with 70% or more left. Numbers in brackets are the range the true value is in, 19 times out of 20.

## Goals

| Goal | Now | Target | Last report |
|---|---:|---:|---:|
| ❌ Wins are close | 55% of the clock left on a normal win (floors 3 to 6); the average fight of the typical player, won or lost, is worth 42% | about 20% (15 to 30%) | ❌ 57% of the clock left on a normal win (floors 3 to 6); the average fight of the typical player, won or lost, is worth 40% |
| 🟡 A good shopper usually gets to the top | clears 96% (94% to 98%) | 75 to 93% | 🟡 clears 99% (97% to 100%) |
| 🟡 No hero is a dud or a free win | Sly Fox is ×1.40 as strong as Cairn Turtle; clears differ by 0 points (luck taken out) | at most ×1.35 and 20 points | ❌ Sleepy Sloth is ×1.97 as strong as Emperor Penguin; clears differ by 16 points (luck taken out) |
| ❌ What you buy matters | buying at random loses 21% (16% to 26%) of the clears | 40 to 60% | ❌ buying at random loses 19% (15% to 24%) of the clears |
| ❌ Buying for your build matters | buying the best cards whatever the build loses 2% (-1% to 5%) of the clears | 15% or more |  |
| ❌ Speed matters, but is no cliff | a slow player loses 48% (41% to 54%) of the clears | about 20% (10 to 30%) | ❌ a slow player loses 42% (35% to 49%) of the clears |
| ❌ A good build lets you be slow | slow with a good build clears 74%, quick with a random one 95% | the good build wins | ❌ slow with a good build clears 86%, quick with a random one 94% |
| ❌ Total destruction is earned | a master blows 58% of the foes away, a random shopper 12% | master 15 to 50%, random at most 5% | ❌ a master blows 63% of the foes away, a random shopper 13% |
| 🟡 Which Set you play matters | the best Set on the board hits ×1.57 an average one | ×1.8 or more, with a good build | ❌ the best Set on the board hits ×1.37 an average one |
| ❌ Items are real choices | 7 of 251 are right for every build, 0 decide the climb, 11 do nothing, 1 make you weaker | at most 10% right for every build; the rest 0 | ❌ 26 of 251 are right for every build, 4 decide the climb, 20 do nothing, 3 make you weaker |

## Kinds of player (Standard)

**Typical** is measured from the two people who play the most. The median person takes ×1.27 as long for a Set, so for most people the game is harder than that row says ([how close the simulated player is](player-fit.md)).

| Player | Clears | Power | Clock left | Blowouts | F1 won · left | F2 won · left | F3 won · left | F4 won · left | F5 won · left | F6 won · left |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Typical | 86% (82%–89%) | 1.74 | 48% | 14% | 100% · 77% | 100% · 75% | 91% · 51% | 86% · 49% | 86% · 48% | 74% · 43% |
| Quick | 96% (94%–98%) | 2.67 | 63% | 34% | 100% · 84% | 100% · 83% | 98% · 67% | 95% · 64% | 95% · 62% | 92% · 59% |
| Slow | 45% (40%–50%) | 1.09 | 35% | 5% | 97% · 65% | 97% · 63% | 60% · 35% | 54% · 33% | 62% · 35% | 55% · 36% |
| Sloppy | 80% (76%–84%) | 1.55 | 48% | 12% | 100% · 76% | 100% · 75% | 87% · 50% | 82% · 47% | 79% · 47% | 68% · 45% |
| Buys at random | 76% (72%–81%) | 1.60 | 48% | 12% | 100% · 77% | 99% · 76% | 92% · 54% | 79% · 45% | 74% · 43% | 72% · 50% |
| Buys for the build | 96% (94%–98%) | 2.60 | 61% | 31% | 100% · 77% | 100% · 80% | 96% · 63% | 96% · 58% | 94% · 62% | 93% · 59% |
| Buys the best cards, ignores the build | 95% (92%–97%) | 2.24 | 56% | 23% | 100% · 77% | 100% · 79% | 95% · 62% | 94% · 54% | 92% · 56% | 89% · 54% |
| Looks for a better Set | 73% (68%–77%) | 1.54 | 46% | 10% | 100% · 79% | 100% · 76% | 85% · 50% | 83% · 48% | 74% · 44% | 67% · 39% |
| Slow, good build | 74% (69%–78%) | 1.57 | 45% | 14% | 97% · 65% | 97% · 70% | 82% · 47% | 72% · 40% | 81% · 48% | 76% · 43% |
| Quick, random build | 95% (92%–97%) | 2.56 | 63% | 33% | 100% · 84% | 100% · 83% | 99% · 69% | 94% · 60% | 93% · 60% | 88% · 60% |
| Master | 99% (98%–100%) | 4.07 | 74% | 58% | 100% · 84% | 100% · 86% | 99% · 76% | 99% · 72% | 100% · 75% | 97% · 74% |

## Harder climbs

| Difficulty | Player | Clears | Power | Clock left | Blowouts | F1 won · left | F2 won · left | F3 won · left | F4 won · left | F5 won · left | F6 won · left |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Challenging | Typical | 74% (68%–80%) | 1.57 | 47% | 14% | 99% · 72% | 95% · 69% | 82% · 46% | 77% · 44% | 76% · 48% | 74% · 50% |
| Challenging | Buys at random | 67% (60%–74%) | 1.37 | 43% | 9% | 99% · 72% | 98% · 73% | 88% · 48% | 70% · 37% | 67% · 42% | 64% · 46% |
| Challenging | Buys for the build | 95% (91%–97%) | 2.30 | 56% | 26% | 99% · 72% | 100% · 75% | 90% · 55% | 94% · 53% | 95% · 57% | 90% · 58% |
| Big Brain | Typical | 60% (53%–67%) | 1.41 | 48% | 12% | 95% · 67% | 85% · 56% | 83% · 50% | 91% · 50% | 77% · 46% | 44% · 40% |
| Big Brain | Buys at random | 56% (49%–63%) | 1.31 | 44% | 9% | 95% · 67% | 92% · 52% | 82% · 46% | 85% · 45% | 74% · 47% | 41% · 34% |
| Big Brain | Buys for the build | 86% (80%–90%) | 2.13 | 57% | 24% | 95% · 67% | 90% · 63% | 90% · 58% | 95% · 60% | 89% · 58% | 77% · 55% |

## Heroes (Standard, typical and planning players)

| Hero | Power, floors 3–6 | Clears | Clock left |
|---|---:|---:|---:|
| Sly Fox | 3.27 (2.80–3.81) | 96% (86%–99%) | 53% |
| Emperor Penguin | 3.10 (2.61–3.67) | 90% (78%–96%) | 65% |
| Panda | 3.01 (2.72–3.33) | 90% (78%–96%) | 58% |
| Axolotl | 2.95 (2.70–3.22) | 96% (86%–99%) | 58% |
| Crafty Platypus | 2.80 (2.52–3.11) | 92% (80%–97%) | 58% |
| Orange Tabby | 2.79 (2.53–3.08) | 90% (78%–96%) | 54% |
| March Hare | 2.54 (2.29–2.82) | 94% (83%–98%) | 51% |
| Corgi | 2.54 (2.35–2.73) | 90% (78%–96%) | 51% |
| Monkey | 2.42 (2.23–2.63) | 83% (70%–91%) | 50% |
| Sleepy Sloth | 2.38 (2.19–2.59) | 92% (80%–97%) | 54% |
| Bandit Raccoon | 2.36 (2.12–2.63) | 90% (78%–96%) | 57% |
| Plump Pig | 2.34 (2.04–2.68) | 85% (73%–93%) | 55% |
| Ember Tiger | 2.29 (2.06–2.55) | 88% (75%–94%) | 57% |
| Chill Capybara | 2.25 (2.04–2.47) | 92% (80%–97%) | 56% |
| Cairn Turtle | 2.14 (2.01–2.28) | 100% (93%–100%) | 50% |

## Does it matter which Set you play?

How much harder the best Set on the board hits than an average one, for a player with a planned build.

| Floor | Usual board | One board in ten |
|---|---:|---:|
| F1 | ×1.76 | ×3.48 |
| F2 | ×1.61 | ×2.79 |
| F3 | ×1.46 | ×2.62 |
| F4 | ×1.60 | ×3.30 |
| F5 | ×1.63 | ×3.22 |
| F6 | ×1.61 | ×2.71 |

## Items

What one copy does to power, from 6000 climbs that bought at random and never stopped. "Wrong build" shares few traits with the item, "right build" many.

### Auto-buy (7)

Help every build. Give them a price that hurts the wrong build, or make them ask for something.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Iron Bamboo | +38% ±13 | +29% ±13 | ★★★★ | 168 |  | 298 |
| Proximity Mine | +24% ±6 | +41% ±5 | ★★ | 24 | yes | 3674 |
| Prism Veil | +23% ±6 | +13% ±6 | ★★ | 26 | yes | 1382 |
| Glass Furnace | +22% ±9 | +22% ±9 | ★★★★ | 64 | yes | 1000 |
| Echo Stone | +21% ±6 | +30% ±9 | ★★★ | 40 | yes | 2606 |
| Snowball | +19% ±4 | +9% ±6 | ★ | 15 | yes | 3723 |
| Magnet | +18% ±4 | +22% ±4 | ★ | 14 | yes | 4066 |

### Hurts (1)

Make you weaker, even where they fit best. A bug, or a card nobody should buy.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Miracle Fertilizer | −2% ±5 | −5% ±6 | ★★★ | 36 | yes | 1222 |

### Dead (11)

Move nothing, even where they fit best.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Slim Deck Blade | +9% ±6 | +0% ±5 | ★★★ | 38 |  | 1152 |
| Phoenix Feather | +4% ±6 | −1% ±6 | ★★★ | 84 |  | 816 |
| Tile Anvil (upgrade) | +2% ±4 | −3% ±4 | ★★ | 20 |  | 1905 |
| Chameleon Crown | +1% ±5 | −1% ±5 | ★★★ | 36 | yes | 1736 |
| Smelt Hammer | +1% ±4 | −2% ±4 | ★★ | 24 | yes | 2226 |
| Mirror Mint | +1% ±2 | +2% ±2 | ★ | 14 |  | 10063 |
| Repaint 8 Cards (upgrade) | +0% ±2 | −2% ±2 | ★ | 15 |  | 6500 |
| Trim 5 Cards (upgrade) | −0% ±3 | +3% ±3 | ★ | 15 |  | 4736 |
| Count Cadence | −0% ±7 | −5% ±6 | ★★★ | 38 |  | 805 |
| Unique Catalyst | −1% ±7 | −2% ±8 | ★★★★ | 64 | yes | 757 |
| Mirror Stamp ×3 (upgrade) | −2% ±4 | +2% ±4 | ★★★ | 25 |  | 2138 |

### Pays elsewhere (23)

Give hearts, coins, Rolls or Luck, which this measure does not see: judge them by hand.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Pyro Mint | +5% ±3 | −1% ±3 | ★ | 14 |  | 2719 |
| Treasure Map | +5% ±5 | +1% ±6 | ★★ | 24 |  | 1491 |
| Fortress Vault | +5% ±2 | +3% ±3 | ★ | 14 |  | 4060 |
| Loaded Dice | +5% ±4 | +4% ±4 | ★★ | 24 | yes | 2687 |
| Tardigrade Ward | +5% ±4 | +1% ±5 | ★★ | 26 | yes | 1383 |
| Bargain Coupon | +3% ±2 | +1% ±2 | ★ | 14 |  | 8450 |
| Piggy Bank | +3% ±4 | +1% ±5 | ★★ | 22 |  | 2774 |
| Rainbow Mint | +3% ±4 | −2% ±4 | ★★ | 24 |  | 2735 |
| Holo Mint | +3% ±3 | +5% ±3 | ★ | 14 |  | 3199 |
| Gold Dip ×4 (upgrade) | +2% ±4 | +0% ±4 | ★★ | 25 |  | 2359 |
| Bounty Tag | +2% ±2 | +2% ±3 | ★ | 14 |  | 4049 |
| Link Mender | +2% ±8 | −2% ±7 | ★★ | 24 |  | 675 |
| Laser Mint | +2% ±5 | +5% ±5 | ★★ | 22 |  | 1543 |
| Piggy Nest | +1% ±4 | −2% ±4 | ★★ | 24 |  | 3110 |
| Lucky Clover | +1% ±2 | −2% ±3 | ★ | 12 | yes | 4591 |
| Gilded Tethers | −1% ±4 | −0% ±4 | ★ | 14 |  | 1698 |
| Dread Banner | −2% ±4 | −4% ±4 | ★★★ | 38 | yes | 1971 |
| Black Market | −2% ±5 | −4% ±6 | ★★★ | 44 |  | 1905 |
| Golden Ticket (upgrade) | −2% ±3 | −4% ±4 | ★★ | 20 |  | 2373 |
| Clover Bunny | −2% ±5 | +7% ±6 | ★★ | 48 |  | 1288 |
| Echo Mint | −3% ±6 | +0% ±6 | ★★ | 24 |  | 1012 |
| Medic Pouch | −4% ±5 | −3% ±5 | ★★★ | 38 | yes | 965 |
| Midas Debt | −14% ±4 | −10% ±5 | ★★★ | 42 | yes | 1587 |

### Needs a build (13)

Worth a lot in the right build and nothing in the wrong one. This is what a good card looks like.

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Chain Reaction | +3% ±9 | +11% ±9 | ★★★★ | 64 | yes | 487 |
| Prism Lens | +2% ±2 | +30% ±3 | ★ | 12 | yes | 8703 |
| Bouncer Pin | +2% ±2 | +15% ±4 | ★ | 12 |  | 4520 |
| Optic Focus | +1% ±6 | +70% ±13 | ★★★ | 38 |  | 1065 |
| Volt Overdrive | +1% ±12 | +10% ±13 | ★★★★ | 62 |  | 297 |
| Lightning Rod | +1% ±6 | +11% ±5 | ★★★ | 38 |  | 912 |
| Bolt Forge ×12 (upgrade) | −0% ±3 | +8% ±3 | ★ | 15 |  | 5173 |
| Overvolt Coil | −1% ±5 | +14% ±10 | ★★★ | 38 |  | 2592 |
| Chroma Supernova | −1% ±6 | +8% ±8 | ★★★★ | 66 | yes | 980 |
| Thunderhead | −5% ±8 | +5% ±8 | ★★★★ | 66 |  | 1032 |
| Rainbow Focus | −9% ±4 | +2% ±5 | ★★ | 24 | yes | 2672 |
| Volt Purist | −18% ±6 | +34% ±11 | ★★ | 24 | yes | 680 |
| Pure Optics Rig | −20% ±7 | +13% ±9 | ★★★★ | 62 | yes | 664 |

### Fine, or too rare to say (196)

| Item | Wrong build | Right build | Rarity | Coins | Red line | Fights |
|---|---:|---:|---:|---:|---:|---:|
| Waxed Lanes (Bowling Ball A) | +64% ±17 | +64% ±17 | ★★ | – |  | 45 |
| King's Vault (Greedy Chest B) | +63% ±24 | +63% ±24 | ★★ | – |  | 45 |
| Harmonic Echo (Echo Stone A) | +59% ±13 | +59% ±13 | ★★★ | – |  | 45 |
| Anvil Row (Mirror Shard A) | +57% ±10 | +57% ±10 | ★★ | – |  | 45 |
| Blast Corral (Card Lasso B) | +54% ±12 | +54% ±12 | ★★ | – |  | 45 |
| Rope Corral (Card Lasso A) | +53% ±12 | +53% ±12 | ★★ | – |  | 45 |
| Row by Row (Field Stone A) | +53% ±16 | +53% ±16 | ★ | – |  | 45 |
| Apex Scope (Sniper Lens A) | +52% ±13 | +52% ±13 | ★★★ | – |  | 45 |
| Resonance Surge (Echo Stone B) | +50% ±11 | +50% ±11 | ★★★ | – |  | 45 |
| Seismic Charge (Proximity Mine B) | +47% ±14 | +47% ±14 | ★★ | – |  | 45 |
| Golden Motherlode (Golden Goose B) | +45% ±12 | +45% ±12 | ★★ | – |  | 45 |
| Kaleido Array (Mirror Splitter A) | +44% ±12 | +44% ±12 | ★ | – |  | 45 |
| Mimic Vault (Greedy Chest A) | +44% ±14 | +44% ±14 | ★★ | – |  | 45 |
| Thunder Cadence (War Drum A) | +43% ±13 | +43% ±13 | ★ | – |  | 45 |
| Twin Nova (Twin Seed B) | +42% ±8 | +42% ±8 | ★★ | – |  | 45 |
| Warpath Beat (War Drum B) | +38% ±12 | +38% ±12 | ★ | – |  | 45 |
| Minefield Grid (Proximity Mine A) | +37% ±10 | +37% ±10 | ★★ | – |  | 45 |
| Rainbow Coat (Paint Roller A) | +37% ±12 | +37% ±12 | ★ | – |  | 45 |
| Glacier Crush (Snowball B) | +37% ±8 | +37% ±8 | ★ | – | yes | 45 |
| Lead Actor (Understudy B) | +36% ±11 | +36% ±11 | ★★★ | – |  | 45 |
| Scrap Press (Trash Compactor A) | +36% ±11 | +36% ±11 | ★★ | – |  | 45 |
| Zen Grid (Neat Freak A) | +33% ±11 | +33% ±11 | ★ | – |  | 45 |
| Neural Web (Link Stone A) | +33% ±9 | +33% ±9 | ★ | – |  | 45 |
| Turkey Strike (Bowling Ball B) | +33% ±10 | +33% ±10 | ★★ | – |  | 45 |
| Infinite Hall (Clone Mirror A) | +33% ±12 | +33% ±12 | ★★ | – |  | 45 |
| Retribution Aegis (Aegis Ward B) | +32% ±11 | +32% ±11 | ★★ | – |  | 45 |
| Deadeye Sight (Crossbow Sight A) | +32% ±10 | +32% ±10 | ★★ | – |  | 45 |
| Wildfire Trail (Flint Spark A) | +32% ±10 | +32% ±10 | ★ | – |  | 45 |
| Pyro Mortar (Blast Powder A) | +31% ±10 | +31% ±10 | ★ | – |  | 45 |
| Horizon Monolith (Field Stone B) | +31% ±7 | +31% ±7 | ★ | – |  | 45 |
| Lodestone Beam (Magnet A) | +31% ±12 | +31% ±12 | ★ | – |  | 45 |
| Polar Pull (Magnet B) | +30% ±8 | +30% ±8 | ★ | – |  | 45 |
| Supernova Core (Blast Powder B) | +29% ±9 | +29% ±9 | ★ | – |  | 45 |
| Headshot Lens (Sniper Lens B) | +28% ±10 | +28% ±10 | ★★★ | – |  | 45 |
| Spectrum Nova (Prism Compass B) | +27% ±8 | +27% ±8 | ★★★ | – |  | 45 |
| Chrome Finish (Paint Roller B) | +27% ±9 | +27% ±9 | ★ | – |  | 45 |
| Bastion Ring (Aegis Ward A) | +26% ±8 | +26% ±8 | ★★ | – |  | 45 |
| Mirrored Echo (Twin Seed A) | +25% ±8 | +25% ±8 | ★★ | – |  | 45 |
| Voltage Tether (Link Stone B) | +25% ±7 | +25% ±7 | ★ | – |  | 45 |
| Powder Keg (Piñata B) | +25% ±10 | +25% ±10 | ★★ | – |  | 45 |
| Avalanche Roll (Snowball A) | +24% ±8 | +24% ±8 | ★ | – | yes | 45 |
| Gilded Jackpot (Piñata A) | +24% ±7 | +24% ±7 | ★★ | – |  | 45 |
| Twin Stage (Understudy A) | +24% ±9 | +24% ±9 | ★★★ | – |  | 45 |
| Molten Socket (Mirror Shard B) | +23% ±7 | +23% ±7 | ★★ | – |  | 45 |
| Masterpiece Canvas (World Brush A) | +22% ±7 | +22% ±7 | ★★★ | – |  | 45 |
| Singularity Cube (Trash Compactor B) | +21% ±9 | +21% ±9 | ★★ | – |  | 45 |
| Prism Reflection (Clone Mirror B) | +20% ±8 | +20% ±8 | ★★ | – |  | 45 |
| Overclock Drum | +20% ±7 | −2% ±10 | ★★★ | 38 | yes | 775 |
| Hyper Pinball (Chaos Shard B) | +20% ±7 | +20% ±7 | ★★ | – |  | 45 |
| Gilded Mural (World Brush B) | +20% ±8 | +20% ±8 | ★★★ | – |  | 45 |
| Twin Stiletto (Keen Dagger A) | +19% ±8 | +19% ±8 | ★ | – | yes | 45 |
| Chaos Shard | +19% ±6 | +33% ±9 | ★★ | 24 |  | 2393 |
| Trait Weaver (Wild Card A) | +18% ±9 | +18% ±9 | ★★ | – |  | 45 |
| Meteor Slam (Falling Tiles B) | +18% ±5 | +18% ±5 | ★ | – |  | 45 |
| Sniper Lens | +18% ±5 | +19% ±5 | ★★★ | 40 | yes | 3317 |
| Sunbeam Lens (Mirror Splitter B) | +17% ±7 | +17% ±7 | ★ | – |  | 45 |
| Lightning Tail | +17% ±7 | +10% ±9 | ★★ | 24 | yes | 1973 |
| Prism Compass | +17% ±4 | +11% ±5 | ★★★ | 38 |  | 3459 |
| High Tide | +17% ±9 | +32% ±8 | ★★★★ | 64 |  | 1093 |
| Piercing Bolt (Crossbow Sight B) | +17% ±8 | +17% ±8 | ★★ | – |  | 45 |
| Power Nap | +17% ±5 | +19% ±7 | ★★ | 24 | yes | 2134 |
| Understudy | +17% ±6 | +18% ±7 | ★★★ | 40 | yes | 894 |
| Storm Generator (Overvolt Coil A) | +17% ±6 | +17% ±6 | ★★★ | – |  | 45 |
| Assassin's Edge (Keen Dagger B) | +17% ±7 | +17% ±7 | ★ | – | yes | 45 |
| Slick Pipeline (Oil Canister A) | +16% ±7 | +16% ±7 | ★ | – |  | 45 |
| Flint Spark | +16% ±4 | +17% ±4 | ★ | 14 |  | 4390 |
| Live Wire | +16% ±15 | +39% ±13 | ★★★★ | 62 |  | 264 |
| Crit Echo | +16% ±7 | +19% ±6 | ★★★ | 40 | yes | 1093 |
| Link Stone | +16% ±4 | +44% ±6 | ★ | 14 |  | 3175 |
| Piñata | +16% ±4 | +16% ±4 | ★★ | 24 |  | 4298 |
| Keen Dagger | +16% ±4 | +13% ±5 | ★ | 14 | yes | 3604 |
| Titan Anvil | +16% ±7 | +37% ±10 | ★★★★ | 64 |  | 860 |
| Spotless Sweep (Neat Freak B) | +16% ±8 | +16% ±8 | ★ | – |  | 45 |
| Boss Hunter | +16% ±7 | +15% ±7 | ★★★ | 38 | yes | 1067 |
| Pressure Cooker | +16% ±8 | +10% ±7 | ★★ | 24 |  | 604 |
| Aegis Ward | +16% ±6 | +29% ±9 | ★★ | 24 | yes | 2507 |
| Wild Card | +16% ±4 | +9% ±4 | ★★ | 22 | yes | 4184 |
| Focus Beam (Prismatic Ray B) | +15% ±5 | +15% ±5 | ★★ | – |  | 45 |
| Trash Compactor | +15% ±4 | +19% ±6 | ★★ | 26 | yes | 4227 |
| Fourth Beat | +15% ±8 | +9% ±8 | ★★★ | 42 |  | 1091 |
| Card Lasso | +15% ±4 | +20% ±5 | ★★ | 24 | yes | 3489 |
| Glass Coat ×6 (upgrade) | +15% ±5 | +9% ±4 | ★★ | 25 | yes | 2047 |
| Prismatic Ray | +15% ±5 | +28% ±9 | ★★ | 26 |  | 2733 |
| Time Crystal ×3 (upgrade) | +15% ±6 | +11% ±5 | ★★★ | 25 |  | 1624 |
| Ancient Orchard (Bonsai Sapling A) | +15% ±5 | +15% ±5 | ★★ | – |  | 45 |
| Napalm Drum (Oil Canister B) | +14% ±7 | +14% ±7 | ★ | – |  | 45 |
| Mirror Shard | +14% ±4 | +15% ±5 | ★★ | 24 |  | 2930 |
| Sharp Whetstone | +14% ±2 | +12% ±3 | ★ | 12 | yes | 5343 |
| Apex Prism (Prism Compass A) | +14% ±7 | +14% ±7 | ★★★ | – |  | 45 |
| Mirror Splitter | +14% ±3 | +23% ±3 | ★ | 14 | yes | 7429 |
| Crit Shrapnel | +14% ±5 | +23% ±6 | ★★ | 26 | yes | 1877 |
| Glass Lance | +13% ±5 | +18% ±5 | ★★ | 26 | yes | 1717 |
| Smelter's Echo | +13% ±7 | +35% ±10 | ★★★ | 40 |  | 794 |
| Gilded Ember | +12% ±4 | +14% ±4 | ★★ | 25 | yes | 2826 |
| World Tree (Bonsai Sapling B) | +12% ±4 | +12% ±4 | ★★ | – |  | 45 |
| Oil Canister | +12% ±3 | +25% ±3 | ★ | 14 | yes | 4563 |
| Cramped Dynamite | +12% ±4 | +23% ±5 | ★★ | 24 | yes | 2189 |
| Crucible Blaze (Flint Spark B) | +12% ±6 | +12% ±6 | ★ | – |  | 45 |
| Gilded Flock (Golden Goose A) | +12% ±6 | +12% ±6 | ★★ | – |  | 45 |
| Prism Lattice (Prismatic Ray A) | +12% ±6 | +12% ±6 | ★★ | – |  | 45 |
| Shield Bash | +12% ±6 | +28% ±10 | ★★★ | 38 | yes | 971 |
| Mark Detonator | +12% ±9 | +3% ±8 | ★★★★ | 64 |  | 561 |
| Storm Fanfare (Rally Horn B) | +12% ±5 | +12% ±5 | ★★ | – |  | 45 |
| Flawless Crystal | +12% ±8 | +16% ±9 | ★★ | 26 | yes | 592 |
| Bingo Card | +12% ±5 | +13% ±5 | ★★ | 24 |  | 2207 |
| Crossbow Sight | +11% ±5 | +5% ±6 | ★★ | 24 |  | 2922 |
| Super Ball | +11% ±7 | +23% ±8 | ★★ | 26 | yes | 1334 |
| Heart Siphon | +11% ±5 | +12% ±5 | ★★ | 24 |  | 1953 |
| Falling Tiles | +11% ±3 | +11% ±2 | ★ | 14 |  | 7685 |
| Blast Powder | +11% ±4 | +33% ±7 | ★ | 14 | yes | 4311 |
| Clone Mirror | +11% ±4 | +7% ±3 | ★★ | 26 |  | 4602 |
| Sugar Rush | +11% ±7 | +14% ±9 | ★★ | 24 |  | 570 |
| Eternal Flame | +11% ±8 | +24% ±7 | ★★★ | 42 | yes | 1610 |
| Field Stone | +11% ±4 | +7% ±3 | ★ | 15 |  | 4410 |
| Sticky Shrapnel | +11% ±5 | +8% ±5 | ★ | 14 |  | 1408 |
| Scarred Crown | +11% ±6 | +9% ±6 | ★★★ | 38 |  | 1037 |
| Clarity Lens | +11% ±3 | +6% ±3 | ★ | 16 | yes | 6546 |
| Pinball Storm (Chaos Shard A) | +10% ±6 | +10% ±6 | ★★ | – |  | 45 |
| Foil Collector | +10% ±5 | +8% ±5 | ★★★ | 38 |  | 1767 |
| Immortal Bloom | +10% ±9 | +15% ±9 | ★★★★ | 64 |  | 588 |
| Storm Battery | +10% ±10 | +15% ±9 | ★★★ | 40 |  | 522 |
| Thunder Brigade (Rally Horn A) | +10% ±5 | +10% ±5 | ★★ | – |  | 45 |
| Inferno Core | +10% ±8 | +17% ±10 | ★★★ | 42 |  | 848 |
| Coin Beam | +10% ±5 | +23% ±6 | ★★★ | 40 | yes | 1799 |
| Double Take | +10% ±4 | +20% ±4 | ★★ | 24 | yes | 3540 |
| Amber Hammer | +10% ±7 | +3% ±7 | ★★ | 24 |  | 636 |
| Full Board Bounty | +10% ±6 | +35% ±7 | ★★★ | 40 | yes | 969 |
| Bowling Ball | +9% ±4 | +16% ±4 | ★★ | 24 | yes | 3702 |
| Avalanche Drop (Falling Tiles A) | +9% ±4 | +9% ±4 | ★ | – |  | 45 |
| Twin Seed | +9% ±4 | +15% ±4 | ★★ | 24 | yes | 4002 |
| Greedy Chest | +9% ±4 | +6% ±4 | ★★ | 26 |  | 4046 |
| Executioner's Crown | +9% ±11 | +22% ±12 | ★★★★ | 66 | yes | 577 |
| Tesla Overload (Overvolt Coil B) | +9% ±5 | +9% ±5 | ★★★ | – |  | 45 |
| Living Mountain | +8% ±6 | +22% ±7 | ★★★ | 42 |  | 1831 |
| Speed Sparks | +8% ±3 | +8% ±3 | ★ | 12 |  | 4971 |
| Neat Freak | +8% ±3 | +11% ±3 | ★ | 15 |  | 5735 |
| Joker's Deal (Wild Card B) | +8% ±4 | +8% ±4 | ★★ | – |  | 45 |
| Golden Goose | +8% ±5 | +9% ±4 | ★★ | 26 | yes | 2124 |
| Ascending Ladder | +8% ±4 | +4% ±4 | ★★ | 24 |  | 2211 |
| Steel Plating ×2 (upgrade) | +8% ±4 | +11% ±5 | ★★ | 25 | yes | 2298 |
| Clean Floor | +7% ±11 | +19% ±12 | ★★ | 66 | yes | 342 |
| Rally Horn | +7% ±6 | +25% ±11 | ★★ | 24 |  | 2524 |
| World Brush | +7% ±4 | +7% ±3 | ★★★ | 38 |  | 3305 |
| Golden Catalyst | +7% ±5 | +13% ±5 | ★★★ | 40 | yes | 1766 |
| Amber Detonator | +7% ±5 | +13% ±5 | ★★★ | 40 |  | 1857 |
| Aegis Nova | +7% ±8 | +18% ±9 | ★★★★ | 62 | yes | 526 |
| Top Banana | +7% ±7 | +11% ±6 | ★★★★ | 64 |  | 957 |
| Nine Lives | +7% ±5 | +2% ±6 | ★★★ | 42 |  | 1385 |
| Trait Sculptor | +7% ±6 | +6% ±5 | ★★★ | 40 |  | 1314 |
| Double-Dip Sap | +7% ±8 | +12% ±8 | ★★ | 24 |  | 616 |
| Devil's Bargain | +7% ±4 | +8% ±5 | ★★ | 24 | yes | 1584 |
| Bone Dice | +7% ±4 | +9% ±4 | ★★ | 22 | yes | 3403 |
| Copper Fuse | +7% ±2 | +25% ±3 | ★ | 12 |  | 7567 |
| Northern Lights | +7% ±7 | +53% ±14 | ★★★★ | 64 |  | 999 |
| Shop Mirror | +6% ±5 | +2% ±6 | ★★★ | 54 |  | 1569 |
| War Drum | +6% ±4 | +27% ±9 | ★ | 14 | yes | 3111 |
| Kintsugi Gold | +6% ±17 | +5% ±17 | ★★★ | 36 |  | 83 |
| Powder Purse | +6% ±4 | +19% ±6 | ★★★ | 40 | yes | 1781 |
| Razor Links | +6% ±10 | +15% ±10 | ★★★ | 40 | yes | 404 |
| Sticky Sap ×7 (upgrade) | +5% ±5 | +7% ±4 | ★★ | 25 |  | 2158 |
| Confetti Nova | +5% ±9 | +0% ±7 | ★★ | 24 |  | 574 |
| Golden Bone | +5% ±7 | +14% ±7 | ★★★ | 42 |  | 1449 |
| Prism Stamp ×3 (upgrade) | +5% ±4 | +5% ±4 | ★★★ | 25 |  | 2098 |
| Jackpot Crown | +5% ±8 | +8% ±9 | ★★★★ | 64 | yes | 784 |
| Master's Anvil | +5% ±8 | +3% ±8 | ★★★★ | 60 |  | 733 |
| Hot Spot | +5% ±4 | +4% ±3 | ★★ | 24 |  | 2972 |
| Bullseye Tally | +4% ±5 | +18% ±5 | ★★ | 26 |  | 1526 |
| Heavy Purse | +4% ±4 | +5% ±4 | ★★ | 24 |  | 2916 |
| Holo Fuse | +4% ±5 | +1% ±5 | ★★ | 26 |  | 1341 |
| Retrigger Pack (upgrade) | +4% ±4 | +6% ±3 | ★★★★ | 50 |  | 2450 |
| Echo Well (upgrade) | +4% ±5 | +2% ±4 | ★★★ | 35 |  | 1785 |
| Oil Slick ×3 (upgrade) | +3% ±5 | +5% ±5 | ★★ | 25 |  | 1178 |
| Marked Column | +3% ±5 | +8% ±5 | ★★ | 24 |  | 1631 |
| Shrapnel Loom | +3% ±5 | +2% ±6 | ★★★ | 38 |  | 1375 |
| Prism Pinball | +2% ±12 | +2% ±12 | ★★★★ | 62 |  | 268 |
| Shape Carousel | +2% ±4 | +3% ±4 | ★★ | 24 |  | 2112 |
| Link Spool ×2 (upgrade) | +2% ±3 | +4% ±3 | ★ | 20 |  | 4079 |
| Paint Roller | +2% ±3 | +6% ±3 | ★ | 14 |  | 6104 |
| Ink Blotter | +2% ±3 | +5% ±3 | ★ | 14 |  | 3960 |
| Bonsai Sapling | +2% ±5 | +7% ±5 | ★★ | 24 |  | 1969 |
| Bounty Ink ×6 (upgrade) | +1% ±5 | +2% ±4 | ★★ | 25 |  | 2034 |
| Arc Conductor | +1% ±5 | +4% ±5 | ★★ | 24 |  | 1401 |
| Harvest Scythe | +1% ±6 | +1% ±5 | ★★★ | 38 | yes | 1294 |
| Color Waltz | +1% ±4 | +2% ±4 | ★★ | 24 |  | 2671 |
| Abyssal Hook | +1% ±5 | +1% ±5 | ★★ | 24 |  | 1527 |
| Static Coin | +0% ±3 | +5% ±3 | ★ | 14 |  | 4393 |
| Overheal Cannon | +0% ±5 | +6% ±5 | ★★ | 26 |  | 1772 |
| Pinball Bombs | +0% ±7 | +3% ±7 | ★★ | 25 |  | 651 |
| Powder Seal ×3 (upgrade) | +0% ±5 | +3% ±4 | ★★ | 25 |  | 1769 |
| Volatile Tethers | +0% ±11 | +8% ±9 | ★★★ | 40 |  | 421 |
| Money Cannon | −0% ±6 | −2% ±8 | ★★★★ | 64 |  | 1674 |
| Prism Chrysalis | −1% ±5 | +6% ±5 | ★★ | 26 | yes | 1485 |
| Unique Purist | −2% ±4 | +1% ±5 | ★★★ | 42 | yes | 1255 |
| 2 Trait Wilds (upgrade) | −2% ±3 | +3% ±4 | ★★★ | 25 |  | 2125 |
| Five-Star Genius | −3% ±6 | +2% ±6 | ★★★★ | 50 |  | 883 |
| Pinball Bumper | −9% ±10 | −1% ±10 | ★★★ | 38 | yes | 419 |

## Real players

First tries on Standard, alone (pulled 2026-12-30T16:31). "Then" is against the foe they met, "today" the same damage per second against today's foe. Heroes and items changed between versions too, so compare "today" with the simulator only for the newest group. Nothing is corrected for: how close the simulated player is to real ones is measured apart from this, on the versions they played (`npm run balance:fit-player`, docs/balance/player-fit.md).

### v0.1.500 and later

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 3 | 1 | 100% | 3.74 | 2.80 | 4.81 |
| F2 | 2 | 1 | 100% | 1.98 | 2.11 | 4.39 |
| F3 | 2 | 1 | 100% | 1.19 | 1.01 | 1.94 |
| F4 | 1 | 1 | 100% | 1.00 | 0.70 | 1.81 |
| F5 | 1 | 1 | 100% | 1.78 | 1.63 | 1.76 |
| F6 | 1 | 1 | 100% | 1.77 | 1.40 | 1.49 |

### v0.1.492 to v0.1.499

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 22 | 1 | 100% | 4.25 | 3.24 | 4.81 |
| F2 | 22 | 1 | 100% | 2.98 | 3.18 | 4.39 |
| F3 | 23 | 1 | 48% | 1.31 | 1.36 | 1.94 |
| F4 | 12 | 1 | 58% | 1.08 | 1.15 | 1.81 |
| F5 | 8 | 1 | 100% | 2.66 | 2.94 | 1.76 |
| F6 | 8 | 1 | 63% | 1.65 | 1.80 | 1.49 |

### v0.1.484 to v0.1.491

| Floor | Fights | Players | Won | Power then | Power today | Simulated typical player |
|---|---:|---:|---:|---:|---:|---:|
| F1 | 12 | 3 | 92% | 3.17 | 2.63 | 4.81 |
| F2 | 10 | 2 | 90% | 2.25 | 2.70 | 4.39 |
| F3 | 7 | 2 | 71% | 1.66 | 1.49 | 1.94 |
| F4 | 6 | 2 | 50% | 0.86 | 0.66 | 1.81 |
| F5 | 4 | 2 | 50% | 1.52 | 1.30 | 1.76 |
| F6 | 4 | 2 | 25% | 0.44 | 0.34 | 1.49 |
