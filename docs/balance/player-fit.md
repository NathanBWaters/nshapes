# Is the simulated player like the real ones?

Written by `npm run balance:fit-player -- --write`. Every recorded fight and Shop is replayed on the version it was played on, so a patch never looks like a mistake of the simulator. ×1.00 is a perfect match, the range behind it is what luck leaves open, ✗ is a gap that luck does not explain. No other number in the balance lab corrects for anything found here: a gap is closed in the player (`playerModel.ts`, `playerFit.json`), never by changing the foe.

```
203 recorded solo fights on 0.1.491, 0.1.492, 0.1.498, 0.1.501, 0.1.502, 0.1.513

The Shop: 104 of 118 visits rebuilt exactly
  buy        253 choices   by luck -2.395   on climbs it has not seen -2.118   fitted -2.046
  roll       221 choices   by luck -0.693   on climbs it has not seen -0.481   fitted -0.445
  lock       182 choices   by luck -0.693   on climbs it has not seen -0.477   fitted -0.455
  chest       29 choices   by luck -1.099   on climbs it has not seen -1.124   fitted -1.099
  evolve      34 choices   by luck -2.015   on climbs it has not seen -1.794   fitted -1.725
  a basket is worth: weapon −0.83, item −0.66, craft −0.52, dare −2.07, price −0.21, rare +0.92, legendary +1.90, signature +0.62, owned +1.16, lockedBefore +1.78, stronger +0.63, coinsLeft −0.21, threeOrMore +0.20, copyAndFee +0.70, copyNoFee −1.92
  another Roll: always +0.14, coinsLeft +0.97, boughtNothing −0.73, rollsSoFar −0.92, freeRoll −0.25
  a lock on the way out: always −1.97, tooExpensive +0.14, rareOrBetter +0.27, synergy +0.45
  an evolution: stronger +3.102; chest {"rarity":0,"synergy":0,"skip":0.07}, fuses 0.81, pays with a heart (Tabby) 0.25
  saved: src/lab/balance/playerFit.json

1. The same fight with the real build (158 fights on Standard): the simulated player next to the real one
  ✓ strength                   ×1.06 (0.96 to 1.17)   won 74%, simulated 78%
  ✓ time for a Set             ×0.98 (0.92 to 1.04)
  ✓ damage of a Set            ×0.98 (0.94 to 1.03)
  ✓ Sets made within           3 s: 34%, simulated 32%   5 s: 67%, simulated 63%   8 s: 82%, simulated 83%   15 s: 93%, simulated 96%
  ✓ strength on floor 1        ×1.14 (0.89 to 1.47)   38 fights
  ✓ strength on floor 2        ×0.94 (0.82 to 1.07)   36 fights
  ✓ strength on floor 3        ×1.00 (0.85 to 1.18)   34 fights
  ✗ strength on floor 4        ×1.35 (1.01 to 1.80)   21 fights
  ✓ strength on floor 5        ×0.92 (0.70 to 1.22)   16 fights
  ✓ strength on floor 6        ×1.14 (0.76 to 1.70)   13 fights

2. The same Shop with the same coins (103 visits): how strong is the next fight, next to what they really bought?
  ✗ the simulated shopper      ×0.92 (0.88 to 0.97)   buys 3.0, Rolls 1.7, coins left 36, weapons 3.8, items 4.5, fused 0.85
    buying at random           ×0.96 (0.90 to 1.01)   buys 4.3, Rolls 2.3, coins left 6, weapons 4.3, items 5.3, fused 0.52
  ✓ Shops 1 to 3               ×0.94 (0.89 to 0.99)   at random ×0.99 (0.94 to 1.05)   81 visits
  ✗ Shops 4 and 5              ×0.87 (0.75 to 1.00)   at random ×0.84 (0.72 to 0.98)   22 visits
    the real shopper           ×1.00                  buys 3.2, Rolls 1.6, coins left 27, weapons 3.8, items 4.6, fused 0.92

3. Whole climbs on Standard, the same heroes on the same versions, first try at each floor
  ✓ floor 1: won 95% of 38, simulated 96%   damage of a Set ×1.08 (0.90 to 1.30)
  ✓ floor 2: won 97% of 34, simulated 92%   damage of a Set ×0.96 (0.79 to 1.16)
  ✓ floor 3: won 53% of 32, simulated 62%   damage of a Set ×0.97 (0.77 to 1.23)
  ✓ floor 4: won 58% of 19, simulated 63%   damage of a Set ×0.87 (0.66 to 1.14)
  ✗ floor 5: won 86% of 14, simulated 63%   damage of a Set ×0.66 (0.44 to 0.99)
  ✓ floor 6: won 62% of 13, simulated 67%   damage of a Set ×0.88 (0.53 to 1.47)

4. How different people are (10 with Summit fights)
  time for a Set, next to the simulated player: ×0.94, ×1.12, ×1.23, ×1.25, ×1.32, ×1.52, ×1.52, ×1.59, ×1.62, ×2.16; the person in the middle ×1.42
  middle    takes ×1.42 as long for a usual Set, ×1.10 as uneven, slips ×1.0 as often, buying +0, Rolling +0
  expert    takes ×1.15 as long for a usual Set, ×1.05 as uneven, slips ×0.4 as often, buying +0.15, Rolling −0.35
  newcomer  takes ×1.43 as long for a usual Set, ×1.28 as uneven, slips ×2.2 as often, buying −0.95, Rolling −2.7

Off: strength on floor 4, the simulated shopper, Shops 4 and 5, climbs, floor 5
```
