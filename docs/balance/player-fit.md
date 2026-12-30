# Is the simulated player like the real ones?

Written by `npm run balance:fit-player -- --write`. Every recorded fight and Shop is replayed on the version it was played on, so a patch never looks like a mistake of the simulator. ×1.00 is a perfect match, the range behind it is what luck leaves open, ✗ is a gap that luck does not explain. No other number in the balance lab corrects for anything found here: a gap is closed in the player (`playerModel.ts`, `playerFit.json`), never by changing the foe.

```
174 recorded solo fights on 0.1.491, 0.1.492, 0.1.498, 0.1.501, 0.1.502

The Shop: 93 of 106 visits rebuilt exactly
  buy        225 choices   by luck -2.363   on climbs it has not seen -2.103   fitted -2.017
  roll       195 choices   by luck -0.693   on climbs it has not seen -0.403   fitted -0.374
  lock       158 choices   by luck -0.693   on climbs it has not seen -0.502   fitted -0.474
  chest       23 choices   by luck -1.099   on climbs it has not seen -1.183   fitted -1.099
  evolve      30 choices   by luck -2.026   on climbs it has not seen -1.836   fitted -1.770
  a basket is worth: weapon −0.83, item −0.65, craft −0.47, dare −2.07, price −0.25, rare +0.86, legendary +1.59, signature +0.71, owned +1.15, lockedBefore +1.67, stronger +0.61, coinsLeft −0.38, threeOrMore +0.22, copyAndFee +0.76, copyNoFee −1.92
  another Roll: always −0.35, coinsLeft +1.51, boughtNothing −0.63, rollsSoFar −1.33, freeRoll −0.36
  a lock on the way out: always −1.60, tooExpensive −0.32, rareOrBetter +0.48, synergy +0.51
  an evolution: stronger +2.79; chest {"rarity":0,"synergy":0,"skip":0.08}, heals 0.11, fuses 0.89, pays with a heart (Tabby) 0.18
  saved: src/lab/balance/playerFit.json

1. The same fight with the real build (143 fights on Standard): the simulated player next to the real one
  ✓ strength                   ×1.05 (0.96 to 1.16)   won 76%, simulated 81%
  ✓ time for a Set             ×0.97 (0.92 to 1.03)
  ✓ damage of a Set            ×0.98 (0.94 to 1.03)
  ✓ strength on floor 1        ×1.08 (0.86 to 1.35)   35 fights
  ✓ strength on floor 2        ×0.93 (0.81 to 1.06)   34 fights
  ✓ strength on floor 3        ×1.03 (0.85 to 1.24)   30 fights
  ✗ strength on floor 4        ×1.38 (1.03 to 1.85)   19 fights
  ✓ strength on floor 5        ×0.81 (0.63 to 1.05)   13 fights
  ✓ strength on floor 6        ×1.28 (0.86 to 1.90)   12 fights

2. The same Shop with the same coins (96 visits): how strong is the next fight, next to what they really bought?
  ✓ the simulated shopper      ×0.94 (0.89 to 0.99)   buys 3.2, Rolls 1.7, coins left 22, weapons 3.8, items 4.6, fused 0.94
    buying at random           ×0.96 (0.91 to 1.02)   buys 4.1, Rolls 2.3, coins left 6, weapons 4.4, items 5.3, fused 0.55
  ✓ Shops 1 to 3               ×0.96 (0.90 to 1.01)   at random ×1.01 (0.95 to 1.07)   76 visits
  ✗ Shops 4 and 5              ×0.85 (0.74 to 0.99)   at random ×0.81 (0.71 to 0.92)   20 visits
    the real shopper           ×1.00                  buys 3.3, Rolls 1.7, coins left 16, weapons 3.9, items 4.7, fused 0.98

3. Whole climbs on Standard, the same heroes on the same versions, first try at each floor
  ✓ floor 1: won 97% of 35, simulated 99%   damage of a Set ×1.04 (0.86 to 1.25)
  ✓ floor 2: won 97% of 32, simulated 94%   damage of a Set ×0.97 (0.82 to 1.15)
  ✓ floor 3: won 53% of 30, simulated 67%   damage of a Set ×1.00 (0.78 to 1.27)
  ✓ floor 4: won 61% of 18, simulated 67%   damage of a Set ×0.86 (0.65 to 1.14)
  ✗ floor 5: won 92% of 13, simulated 66%   damage of a Set ×0.57 (0.42 to 0.78)
  ✓ floor 6: won 62% of 13, simulated 72%   damage of a Set ×0.92 (0.55 to 1.53)

4. How different people are (9 with Summit fights): each next to the two who play the most
  time for a Set: ×0.92, ×1.09, ×1.19, ×1.20, ×1.27, ×1.47, ×1.53, ×1.57, ×2.08   (simulated: quick ×0.7, slow ×1.5)
  mistakes: ×0.5, ×0.6, ×0.8, ×1.3, ×1.8, ×3.0, ×4.5 of the average   (simulated: sloppy ×3, master ×0.5)

Off: strength on floor 4, Shops 4 and 5, climbs, floor 5
```
