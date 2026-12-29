# Summit Peak 7-Pillar Balance Report (deep)

Generated: 2026-12-29T09:15:18.618Z · Seed Offset: 90000 · Total Simulated Climbs: **12035**

## Executive Health Scorecard: **61 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration & Habit Realism | 10 / 10 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 11 / 15 |
| 3. Difficulty × Pace Curve & Multi-Path Parity | 10 / 15 |
| 4. 15-Hero Parity | 13 / 15 |
| 5. 14-Archetype Parity & Shop Reachability (Gates B + C) | 6 / 20 |
| 6. 36-Weapon, 72-Evo Branch & Union Craft | 11 / 15 |
| 7. Relic Honesty (127), Pacing & Red-Team | 0 / 10 |

### Tuning Outliers to Address Next
- Red-Team pacing alert [pig-coin-looper]: Boss clock blowout (83% clock left in 4.17 Sets)
- Red-Team pacing alert [bolt-storm-capy]: Boss blowout (3.83 avg Sets < 4, 81% clock left)
- Red-Team pacing alert [tiny-board-fortress]: Boss clock blowout (83% clock left in 4.67 Sets)
- Combo Hunter blowout [Emperor Penguin + proximity-mine + master-anvil/tar-detonator/five-star-genius]: Floor-6 Boss <=2-Set blowout (2 matches, 91% clock left!)
- Combo Hunter blowout [Axolotl + rally-horn + tar-detonator/black-market/mark-dominion]: Floor-6 Boss <=2-Set blowout (2 matches, 93% clock left!)
- Combo Hunter blowout [Cairn Turtle + echo-stone + treasure-map/prism-veil/black-market]: Floor-6 Boss <=2-Set blowout (2 matches, 91% clock left!)
- Combo Hunter blowout [Chill Capybara + oil-canister + chameleon-crown/smelt-hammer/confetti-nova]: Floor-6 Boss <=2-Set blowout (2 matches, 89% clock left!)
- Combo Hunter blowout [Cairn Turtle + echo-stone + treasure-map/prism-veil/aegis-nova]: Floor-6 Boss <=2-Set blowout (2 matches, 93% clock left!)
- Gate C SCALING_STARVED [explosions]: Ceiling 67%, Pivot 67%, Slope 195.14×.
- Gate C SCALING_STARVED [crit]: Ceiling 67%, Pivot 58%, Slope 399.07×.
- Gate C SCALING_STARVED [economy_coins]: Ceiling 67%, Pivot 75%, Slope 402.17×.
- Gate C SHOP_STARVED [marks]: Ceiling 100% vs Pivot 58% (gap +33pt).
- Gate C SHOP_STARVED [pinata_sticky]: Ceiling 100% vs Pivot 75% (gap +67pt).
- Gate C SHOP_STARVED [links_bounce]: Ceiling 92% vs Pivot 8% (gap +25pt).
- Gate C SHOP_STARVED [compact_shields]: Ceiling 92% vs Pivot 75% (gap +34pt).
- Experience Pacing: Standard F3 too easy (59% clock left vs 15–42% target, 24% blowouts, 5.9 avg Sets).
- Experience Pacing: Standard F4 too easy (58% clock left vs 15–42% target, 32% blowouts, 6.3 avg Sets).
- Experience Pacing: Standard F5 too easy (58% clock left vs 15–42% target, 31% blowouts, 7.2 avg Sets).
- Experience Pacing: Standard F6 too easy (56% clock left vs 15–42% target, 24% blowouts, 8.4 avg Sets).
- Synergy Epistasis runaway: candy-cannon + confetti-nova on Corgi (pairLift=1.07×, epistasis=0.95×, F6=3.3 Sets).
- Pillar 2 Hero share 37.6% outside 20–35% target band.

## Pillar 1 — PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 7.8% / 25% cap · Observed Mistake Rate: 8.1% · Hint Rate: 6.5%)

| Traits | Samples | PostHog Truth (ms) | Sim Median (ms) | Drift % | Verdict |
|---|---:|---:|---:|---:|---|
| 2T | 2265 | 4188ms | 4107ms | 1.9% | PASS |
| 3T | 4477 | 5500ms | 5327ms | 3.1% | PASS |
| 4T | 1758 | 8438ms | 7779ms | 7.8% | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **120** · Single Relic Dominance: **living-mountain (4.1%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **37.6%** | 20% – 35% | 7.4% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **32.3%** | 30% – 45% | 35.6% | PASS |
| Relics, Deck & Board Forge | **30.1%** | 25% – 40% | 28.5% (Base 28.6%) | PASS |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 7pt** (Cap <= 12pt) · Chal 3pt · BB 3pt · BlindSoup Std: **3%** (<25% cap) · ZeroReroll Unspent Coins: **16.7%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 90 | **83%** | 80–95% | 5.7 | 38624 | 32s | 2.8% | 0.4 | 3.5 | 1.2 | PASS |
| standard | Dual2Bot | 90 | **80%** | 80–95% | 5.7 | 39772 | 33.1s | 3.5% | 0.6 | 3.8 | 1.2 | PASS |
| standard | LooperBot | 90 | **87%** | 80–95% | 5.8 | 46807 | 33.4s | 3.7% | 0.5 | 3.7 | 1.3 | PASS |
| standard | VeteranEconBot | 90 | **98%** | 90–100% | 6.0 | 35760 | 23.3s | 2.4% | 0.0 | 3.5 | 1.1 | PASS |
| standard | ZeroRerollHumanBot | 90 | **66%** | 65–85% | 5.3 | 24966 | 41.9s | 16.7% | 1.9 | 2.7 | 1.2 | PASS |
| standard | BlindSoupBot | 90 | **3%** | 0–24% | 2.4 | 12077 | 48.4s | 40.7% | 2.5 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 75 | **65%** | 58–76% | 5.2 | 41918 | 37.6s | 4% | 0.9 | 3.2 | 1.1 | PASS |
| challenging | Dual2Bot | 75 | **67%** | 58–76% | 5.3 | 49689 | 37.3s | 3.5% | 1.0 | 3.1 | 1.3 | PASS |
| challenging | LooperBot | 75 | **68%** | 58–76% | 5.2 | 47461 | 36.7s | 3.8% | 0.8 | 3.3 | 1.1 | PASS |
| challenging | VeteranEconBot | 75 | **95%** | 75–92% | 6.0 | 40627 | 27.6s | 3% | 0.1 | 3.7 | 1.4 | TUNE |
| challenging | ZeroRerollHumanBot | 75 | **33%** | 35–55% | 4.4 | 27023 | 45.9s | 23.6% | 2.1 | 2.2 | 0.9 | TUNE |
| challenging | BlindSoupBot | 75 | **1%** | 0–10% | 1.7 | 33227 | 46.2s | 50.8% | 2.2 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 75 | **52%** | 45–65% | 4.8 | 45661 | 45.6s | 4.3% | 1.4 | 2.9 | 0.9 | PASS |
| big_brain | Dual2Bot | 75 | **53%** | 45–65% | 4.7 | 39233 | 46.9s | 4.1% | 1.5 | 2.6 | 0.6 | PASS |
| big_brain | LooperBot | 75 | **55%** | 45–65% | 4.8 | 37410 | 47.3s | 4.2% | 1.5 | 2.9 | 0.8 | PASS |
| big_brain | VeteranEconBot | 75 | **81%** | 60–82% | 5.5 | 58236 | 34.4s | 3.4% | 0.3 | 3.0 | 1.0 | PASS |
| big_brain | ZeroRerollHumanBot | 75 | **35%** | 20–40% | 4.2 | 35100 | 51s | 12.3% | 2.8 | 2.3 | 0.9 | PASS |
| big_brain | BlindSoupBot | 75 | **1%** | 0–5% | 1.8 | 64249 | 56.5s | 37.5% | 2.8 | 0.0 | 0.0 | PASS |

## 15-Hero Power Rankings (1.00× Weakest-Anchored, Focused Paths A/B/C)

| Rank | Hero | Archetype | Power | Std % | Chal % | BB % | Avg Floor | F6 Dmg/Set | Avg Fight | Status |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | Plump Pig | Save your coins | **1.25×** | 100% | 60% | 33% | 6.0 | 92699 | 28.9s | OK |
| 2 | Cairn Turtle | Middle spot | **1.21×** | 94% | 80% | 80% | 5.9 | 26985 | 30.4s | OK |
| 3 | Chill Capybara | Bolt Sets | **1.21×** | 94% | 100% | 47% | 5.9 | 38871 | 31.1s | OK |
| 4 | Panda | Only 3 weapons | **1.18×** | 89% | 53% | 60% | 5.9 | 37705 | 31.7s | OK |
| 5 | Sly Fox | Be quick | **1.17×** | 89% | 60% | 53% | 5.8 | 24548 | 32.9s | OK |
| 6 | Emperor Penguin | Rainbows | **1.16×** | 89% | 73% | 27% | 5.8 | 54061 | 29.2s | OK |
| 7 | March Hare | Every 3rd Set | **1.16×** | 83% | 100% | 60% | 5.7 | 58149 | 29.7s | OK |
| 8 | Axolotl | Echoes heal | **1.14×** | 83% | 47% | 53% | 5.6 | 22946 | 31.7s | OK |
| 9 | Bandit Raccoon | 9 weapons | **1.14×** | 89% | 80% | 67% | 5.8 | 43228 | 34.9s | OK |
| 10 | Crafty Platypus | Weapons ×3 | **1.13×** | 78% | 40% | 53% | 5.8 | 23743 | 30.5s | OK |
| 11 | Orange Tabby | Pay with hearts | **1.13×** | 78% | 60% | 67% | 5.7 | 31202 | 31.2s | OK |
| 12 | Monkey | Left and right | **1.08×** | 72% | 40% | 33% | 5.7 | 22466 | 31.8s | OK |
| 13 | Ember Tiger | Orange Sets | **1.07×** | 67% | 67% | 67% | 5.6 | 56772 | 29.9s | OK |
| 14 | Sleepy Sloth | Take your time | **1.01×** | 72% | 67% | 80% | 5.3 | 46041 | 54.1s | OK |
| 15 | Corgi | Golden ball | **1.00×** | 72% | 73% | 20% | 5.1 | 49215 | 36.5s | OK |

## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)

| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| standard | F1 | 100% | 3.3 (1) | 15.2s | 137 | **73%** | 27% | 1% | OK | 183 |
| standard | F2 | 100% | 4.1 (1) | 18.5s | 317 | **72%** | 18% | 1% | TUNE | 443 |
| standard | F3 | 98% | 5.9 (2) | 31.5s | 900 | **59%** | 24% | 10% | TUNE | 1551 |
| standard | F4 | 98% | 6.3 (1) | 35.7s | 2534 | **58%** | 32% | 12% | TUNE | 4249 |
| standard | F5 | 95% | 7.2 (1) | 41.2s | 5116 | **58%** | 31% | 11% | TUNE | 8736 |
| standard | F6 | 90% | 8.4 (2) | 57.4s | 41800 | **56%** | 24% | 17% | OK | 85061 |
| challenging | F1 | 100% | 3.7 (1) | 18s | 142 | **65%** | 17% | 7% | OK | 202 |
| challenging | F2 | 96% | 5.2 (1) | 24.1s | 306 | **62%** | 5% | 11% | OK | 444 |
| challenging | F3 | 97% | 7.0 (3) | 36.4s | 954 | **50%** | 17% | 23% | OK | 1700 |
| challenging | F4 | 94% | 7.9 (3) | 43.2s | 2459 | **48%** | 17% | 26% | OK | 4374 |
| challenging | F5 | 87% | 8.3 (2) | 48.4s | 5606 | **50%** | 20% | 23% | OK | 9509 |
| challenging | F6 | 87% | 8.5 (2) | 60.5s | 46286 | **53%** | 15% | 19% | OK | 106816 |
| big_brain | F1 | 99% | 3.8 (1) | 22.9s | 241 | **65%** | 24% | 1% | OK | 341 |
| big_brain | F2 | 99% | 5.7 (2) | 33.4s | 540 | **54%** | 2% | 13% | OK | 857 |
| big_brain | F3 | 86% | 6.4 (2) | 47.4s | 1986 | **48%** | 13% | 27% | OK | 4436 |
| big_brain | F4 | 90% | 6.1 (2) | 51.2s | 7170 | **48%** | 18% | 22% | OK | 12722 |
| big_brain | F5 | 91% | 6.5 (2) | 56.8s | 11729 | **46%** | 15% | 27% | OK | 20625 |
| big_brain | F6 | 77% | 9.6 (1) | 81.5s | 40797 | **45%** | 12% | 33% | OK | 75464 |

## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)

| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| standard | Calibrated Human (Median) | 45 | **69%** | 5.3 | **50%** | 8.5 | 38.1s | 16% | 26% |
| standard | Veteran Expert (Nathan Pace) | 45 | **98%** | 6.0 | **68%** | 8.0 | 24.3s | 45% | 3% |
| standard | Slow & Careful (Casual) | 45 | **58%** | 5.0 | **45%** | 8.3 | 41.6s | 16% | 29% |
| standard | Fast & Sloppy (High Mistakes) | 45 | **78%** | 5.5 | **65%** | 8.3 | 26.7s | 42% | 4% |
| standard | Zero-Reroll Casual | 45 | **64%** | 5.0 | **48%** | 8.6 | 39.3s | 16% | 26% |
| challenging | Calibrated Human (Median) | 45 | **51%** | 4.9 | **43%** | 7.8 | 43.2s | 14% | 35% |
| challenging | Veteran Expert (Nathan Pace) | 45 | **96%** | 5.9 | **62%** | 8.5 | 28.1s | 33% | 10% |
| challenging | Slow & Careful (Casual) | 45 | **47%** | 4.4 | **40%** | 6.8 | 43.6s | 13% | 41% |
| challenging | Fast & Sloppy (High Mistakes) | 45 | **84%** | 5.8 | **61%** | 8.2 | 28.8s | 40% | 17% |
| challenging | Zero-Reroll Casual | 45 | **38%** | 4.4 | **41%** | 10.1 | 44.5s | 10% | 37% |
| big_brain | Calibrated Human (Median) | 45 | **58%** | 5.0 | **47%** | 8.5 | 46.5s | 17% | 28% |
| big_brain | Veteran Expert (Nathan Pace) | 45 | **93%** | 5.9 | **62%** | 9.8 | 32s | 34% | 11% |
| big_brain | Slow & Careful (Casual) | 45 | **56%** | 4.5 | **45%** | 7.9 | 47.7s | 11% | 29% |
| big_brain | Fast & Sloppy (High Mistakes) | 45 | **78%** | 5.5 | **63%** | 8.5 | 32.6s | 31% | 15% |
| big_brain | Zero-Reroll Casual | 45 | **24%** | 3.9 | **42%** | 8.0 | 51.1s | 10% | 36% |

## Gate B — Monte-Carlo Shop Reachability (500 climbs/cell · Verdict: **PASS**)

Shop-2 Blackout: **0%** (avg **1.3** non-sig relics) · Full-Belt Buy & Fuse: Panda **50%**, 6-Slot **31%** · Non-Coin Coin-Relic Share: **19%**

| Archetype | Cohort | RR | P(>=1 by S3) | P(>=2 in 5S) | Whiff % | Avg Seen | S2 Non-Sig | Verdict |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Lasers & Rainbows | Emperor Penguin | 1 | 98% | 95% | **0%** | 3.4 | 1.3 (0% bo) | PASS |
| Lasers & Rainbows | Neutral Pivot | 1 | 96% | 89% | **0%** | 3 | 2.1 (0% bo) | PASS |
| Explosions & Blast | Panda | 1 | 93% | 85% | **1%** | 2.8 | 1.6 (0% bo) | PASS |
| Explosions & Blast | Neutral Pivot | 1 | 92% | 90% | **1%** | 2.9 | 2.1 (0% bo) | PASS |
| Fire & Oil Wildfire | Ember Tiger | 1 | 90% | 80% | **3%** | 2.6 | 1.3 (0% bo) | PASS |
| Fire & Oil Wildfire | Neutral Pivot | 1 | 94% | 85% | **1%** | 2.6 | 2.1 (0% bo) | PASS |
| Lightning Bolts | Chill Capybara | 1 | 98% | 98% | **0%** | 3.9 | 1.3 (0% bo) | PASS |
| Lightning Bolts | Neutral Pivot | 1 | 99% | 98% | **0%** | 4.1 | 2.1 (0% bo) | PASS |
| Board Marks | Monkey | 1 | 92% | 90% | **2%** | 3.1 | 1.3 (0% bo) | PASS |
| Board Marks | Neutral Pivot | 1 | 98% | 95% | **1%** | 3.5 | 2.1 (0% bo) | PASS |
| Piñata & Sticky | Corgi | 1 | 89% | 87% | **2%** | 2.9 | 1.3 (0% bo) | PASS |
| Piñata & Sticky | Neutral Pivot | 1 | 90% | 86% | **2%** | 2.9 | 2 (0% bo) | PASS |
| Deck-Craft & Foils | Corgi | 1 | 90% | 88% | **2%** | 3.2 | 1.2 (0% bo) | PASS |
| Deck-Craft & Foils | Neutral Pivot | 1 | 96% | 91% | **1%** | 3.5 | 1.8 (0% bo) | PASS |
| Orchard Harvest | Plump Pig | 1 | 87% | 81% | **4%** | 2.5 | 1.2 (0% bo) | PASS |
| Orchard Harvest | Neutral Pivot | 1 | 72% | 61% | **13%** | 2 | 1.7 (0% bo) | TUNE |
| Echo & Replays | Axolotl | 1 | 80% | 86% | **3%** | 2.8 | 1.3 (0% bo) | TUNE |
| Echo & Replays | Neutral Pivot | 1 | 70% | 73% | **6%** | 2.4 | 2.1 (0% bo) | TUNE |
| Precision Crit | March Hare | 1 | 92% | 91% | **1%** | 3.3 | 1.3 (0% bo) | PASS |
| Precision Crit | Neutral Pivot | 1 | 99% | 95% | **0%** | 3.4 | 2 (0% bo) | PASS |
| Spot Power & Anvil | Cairn Turtle | 1 | 70% | 68% | **9%** | 2.1 | 1.3 (0% bo) | TUNE |
| Spot Power & Anvil | Neutral Pivot | 1 | 75% | 76% | **5%** | 2.4 | 2.1 (0% bo) | PASS |
| Links & Pinball Bounce | Orange Tabby | 1 | 90% | 79% | **3%** | 2.5 | 1.3 (0% bo) | PASS |
| Links & Pinball Bounce | Neutral Pivot | 1 | 100% | 99% | **0%** | 4.4 | 2.1 (0% bo) | PASS |
| Economy & Coin Converters | Plump Pig | 1 | 94% | 96% | **0%** | 3.9 | 1.3 (0% bo) | PASS |
| Economy & Coin Converters | Neutral Pivot | 1 | 96% | 95% | **1%** | 3.7 | 2 (0% bo) | PASS |
| Compact Board & Shield Fortress | Corgi | 1 | 78% | 72% | **5%** | 2.2 | 1.3 (0% bo) | TUNE |
| Compact Board & Shield Fortress | Neutral Pivot | 1 | 98% | 92% | **1%** | 3 | 2 (0% bo) | PASS |

### T3/T4 Craft Sight Rates (5 Shops, 1 rr/shop)

| Craft | Tier | Sight % (1rr) | Avg Seen/Run | Verdict |
|---|---:|---:|---:|---|
| 2 Trait Wilds (`craft-wild-2`) | T3 | **18%** | 0.20 | PASS |
| Prism Stamp ×3 (`craft-prism-3`) | T3 | **20%** | 0.22 | PASS |
| Mirror Stamp ×3 (`craft-mirror-3`) | T3 | **27%** | 0.31 | PASS |
| Time Crystal ×3 (`craft-time-3`) | T3 | **22%** | 0.25 | PASS |
| Retrigger Pack (`craft-retrigger`) | T4 | **36%** | 0.42 | PASS |
| Echo Well (`craft-echo-well`) | T3 | **23%** | 0.26 | PASS |

## Gate C — 14-Archetype Paired Ceiling vs Natural-Shop Matrix

| Diff / Pace | Archetype | Power | Ceil % | Native % | Pivot % | Gap | Unanch % | F1→F6 Slope | F6 DPM (p10/p50/p90) | Boss Sets | Clock % | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---|
| standard/slow | Lasers & Rainbows | **1.13×** | 67% | 42% | 8% | +25pt | 0% | 105→24938 (237.5×) | 33833/147002/260765 | 5.0 | 45% | **SHOP_STARVED** |
| standard/slow | Explosions & Blast | **1.23×** | 75% | 75% | 50% | 0pt | — | 119→24860 (208.9×) | 92705/179047/370714 | 8.5 | 38% | **OK** |
| standard/slow | Fire & Oil Wildfire | **1.30×** | 100% | 58% | 50% | +42pt | 67% | 104→37257 (358.2×) | 61785/280015/436818 | 5.9 | 52% | **OK** |
| standard/slow | Lightning Bolts | **1.09×** | 50% | 75% | 17% | -25pt | 0% | 73→41160 (563.8×) | 92114/306729/494812 | 6.4 | 45% | **SCALING_STARVED** |
| standard/slow | Board Marks | **1.24×** | 100% | 50% | 58% | +50pt | — | 116→33281 (286.9×) | 63979/187204/414082 | 6.9 | 44% | **SHOP_STARVED** |
| standard/slow | Piñata & Sticky | **1.22×** | 100% | 50% | 25% | +50pt | — | 93→43101 (463.4×) | 190217/324557/448853 | 5.3 | 42% | **SHOP_STARVED** |
| standard/slow | Deck-Craft & Foils | **1.16×** | 92% | 42% | 42% | +50pt | — | 108→18116 (167.7×) | 68369/175012/415801 | 8.9 | 38% | **SHOP_STARVED** |
| standard/slow | Orchard Harvest | **1.00×** | 75% | 25% | 33% | +50pt | — | 53→37240 (702.6×) | 190573/273868/401585 | 6.0 | 36% | **SHOP_STARVED** |
| standard/slow | Echo & Replays | **1.28×** | 83% | 67% | 67% | +16pt | — | 182→29442 (161.8×) | 91404/224447/378764 | 7.6 | 49% | **OK** |
| standard/slow | Precision Crit | **1.20×** | 75% | 75% | 33% | 0pt | — | 63→27240 (432.4×) | 91898/195819/271408 | 7.8 | 42% | **OK** |
| standard/slow | Spot Power & Anvil | **1.20×** | 50% | 83% | 25% | -33pt | — | 78→21220 (272.1×) | 50418/190340/249827 | 9.2 | 44% | **SCALING_STARVED** |
| standard/slow | Links & Pinball Bounce | **1.23×** | 83% | 58% | 25% | +25pt | — | 68→28734 (422.6×) | 109400/217564/431598 | 7.4 | 45% | **OK** |
| standard/slow | Economy & Coin Converters | **1.10×** | 83% | 50% | 33% | +33pt | — | 108→40777 (377.6×) | 94786/246159/785161 | 5.5 | 37% | **SHOP_STARVED** |
| standard/slow | Compact Board & Shield Fortress | **1.31×** | 75% | 83% | 42% | -8pt | — | 111→16801 (151.4×) | 38609/152500/399614 | 10.1 | 38% | **OK** |
| standard/average | Lasers & Rainbows | **1.33×** | 92% | 100% | 25% | -8pt | 25% | 106→29310 (276.5×) | 39502/215474/757334 | 5.7 | 53% | **OK** |
| standard/average | Explosions & Blast | **1.17×** | 67% | 83% | 67% | -16pt | — | 146→28491 (195.1×) | 134499/234461/713621 | 7.2 | 51% | **SCALING_STARVED** |
| standard/average | Fire & Oil Wildfire | **1.29×** | 100% | 75% | 50% | +25pt | 50% | 104→29698 (285.6×) | 76416/232311/367149 | 6.9 | 58% | **OK** |
| standard/average | Lightning Bolts | **1.24×** | 83% | 92% | 33% | -9pt | 8% | 78→51778 (663.8×) | 142149/524067/925459 | 5.3 | 50% | **OK** |
| standard/average | Board Marks | **1.29×** | 100% | 67% | 58% | +33pt | — | 120→33263 (277.2×) | 76057/242442/478047 | 7.5 | 46% | **SHOP_STARVED** |
| standard/average | Piñata & Sticky | **1.09×** | 100% | 33% | 75% | +67pt | — | 92→94029 (1022.0×) | 277151/460117/1459528 | 4.0 | 46% | **SHOP_STARVED** |
| standard/average | Deck-Craft & Foils | **1.23×** | 92% | 75% | 25% | +17pt | — | 105→23825 (226.9×) | 89003/276433/412839 | 8.9 | 46% | **OK** |
| standard/average | Orchard Harvest | **1.31×** | 100% | 75% | 42% | +25pt | — | 52→53282 (1024.7×) | 236518/364263/742559 | 4.9 | 48% | **OK** |
| standard/average | Echo & Replays | **1.22×** | 75% | 67% | 83% | +8pt | — | 153→23258 (152.0×) | 80485/177605/300567 | 8.3 | 50% | **OK** |
| standard/average | Precision Crit | **1.07×** | 67% | 50% | 58% | +17pt | — | 58→23146 (399.1×) | 83343/170480/469943 | 8.6 | 48% | **SCALING_STARVED** |
| standard/average | Spot Power & Anvil | **1.18×** | 75% | 67% | 42% | +8pt | — | 80→17760 (222.0×) | 43961/126353/260089 | 9.9 | 48% | **OK** |
| standard/average | Links & Pinball Bounce | **1.26×** | 92% | 67% | 8% | +25pt | — | 67→17867 (266.7×) | 60470/156425/280483 | 9.3 | 49% | **SHOP_STARVED** |
| standard/average | Economy & Coin Converters | **1.00×** | 67% | 58% | 75% | +9pt | — | 109→43836 (402.2×) | 134609/348561/825963 | 5.8 | 47% | **SCALING_STARVED** |
| standard/average | Compact Board & Shield Fortress | **1.21×** | 92% | 58% | 75% | +34pt | — | 109→19018 (174.5×) | 98887/213850/349756 | 9.6 | 47% | **SHOP_STARVED** |
| standard/fast | Lasers & Rainbows | **1.02×** | 100% | 92% | 42% | +8pt | 67% | 105→20329 (193.6×) | 48742/200287/982583 | 8.1 | 60% | **OK** |
| standard/fast | Explosions & Blast | **1.00×** | 92% | 100% | 75% | -8pt | — | 114→26154 (229.4×) | 134773/319372/618648 | 8.8 | 61% | **OK** |
| standard/fast | Fire & Oil Wildfire | **1.06×** | 100% | 100% | 75% | 0pt | 92% | 99→40490 (409.0×) | 214386/401898/765248 | 6.0 | 68% | **OK** |
| standard/fast | Lightning Bolts | **1.04×** | 100% | 100% | 75% | 0pt | 33% | 77→35193 (457.1×) | 204451/423110/1188749 | 6.8 | 62% | **OK** |
| standard/fast | Board Marks | **1.06×** | 100% | 100% | 92% | 0pt | — | 124→33197 (267.7×) | 140904/356800/727871 | 8.3 | 63% | **OK** |
| standard/fast | Piñata & Sticky | **1.02×** | 100% | 92% | 100% | +8pt | — | 95→74663 (785.9×) | 364852/623229/1923907 | 4.6 | 64% | **OK** |
| standard/fast | Deck-Craft & Foils | **1.03×** | 100% | 100% | 75% | 0pt | — | 108→28955 (268.1×) | 148724/440743/822131 | 8.6 | 64% | **OK** |
| standard/fast | Orchard Harvest | **1.06×** | 100% | 100% | 75% | 0pt | — | 48→48463 (1009.6×) | 459608/694173/2052132 | 6.0 | 60% | **OK** |
| standard/fast | Echo & Replays | **1.03×** | 100% | 92% | 92% | +8pt | — | 180→26622 (147.9×) | 145420/358273/690180 | 8.3 | 66% | **OK** |
| standard/fast | Precision Crit | **1.02×** | 100% | 100% | 100% | 0pt | — | 58→27910 (481.2×) | 133497/281020/562513 | 8.6 | 64% | **OK** |
| standard/fast | Spot Power & Anvil | **1.03×** | 100% | 100% | 100% | 0pt | — | 77→19245 (249.9×) | 138416/251516/382626 | 11.3 | 63% | **OK** |
| standard/fast | Links & Pinball Bounce | **1.01×** | 100% | 83% | 75% | +17pt | — | 67→17345 (258.9×) | 116888/244317/492712 | 11.8 | 54% | **OK** |
| standard/fast | Economy & Coin Converters | **1.02×** | 92% | 100% | 100% | -8pt | — | 109→40913 (375.4×) | 301490/546015/1599345 | 5.9 | 67% | **OK** |
| standard/fast | Compact Board & Shield Fortress | **1.02×** | 92% | 100% | 100% | -8pt | — | 110→17799 (161.8×) | 132083/252465/463845 | 11.7 | 61% | **OK** |
| challenging/slow | Lasers & Rainbows | **1.67×** | 58% | 33% | 17% | +25pt | 0% | 130→29523 (227.1×) | 40848/190262/295375 | 7.2 | 42% | **RUNAWAY_OP** |
| challenging/slow | Explosions & Blast | **1.54×** | 33% | 50% | 42% | -17pt | — | 135→43485 (322.1×) | 195869/276293/395318 | 6.6 | 38% | **RUNAWAY_OP** |
| challenging/slow | Fire & Oil Wildfire | **1.97×** | 75% | 75% | 17% | 0pt | 8% | 99→37262 (376.4×) | 95974/248130/532916 | 7.0 | 51% | **RUNAWAY_OP** |
| challenging/slow | Lightning Bolts | **1.57×** | 42% | 58% | 17% | -16pt | 0% | 85→52972 (623.2×) | 94904/401305/630013 | 5.3 | 39% | **RUNAWAY_OP** |
| challenging/slow | Board Marks | **1.90×** | 92% | 42% | 25% | +50pt | — | 118→46043 (390.2×) | 41394/363166/668152 | 6.0 | 45% | **RUNAWAY_OP** |
| challenging/slow | Piñata & Sticky | **1.52×** | 83% | 17% | 8% | +66pt | — | 100→81575 (815.8×) | 413101/560478/560478 | 4.7 | 37% | **SHOP_STARVED** |
| challenging/slow | Deck-Craft & Foils | **1.52×** | 75% | 25% | 25% | +50pt | — | 106→21044 (198.5×) | 85584/197042/1603336 | 6.3 | 38% | **SHOP_STARVED** |
| challenging/slow | Orchard Harvest | **1.60×** | 67% | 42% | 8% | +25pt | — | 54→66296 (1227.7×) | 268924/643342/1101559 | 4.5 | 50% | **RUNAWAY_OP** |
| challenging/slow | Echo & Replays | **1.73×** | 58% | 50% | 25% | +8pt | — | 190→28523 (150.1×) | 71954/216828/457269 | 8.2 | 42% | **RUNAWAY_OP** |
| challenging/slow | Precision Crit | **1.79×** | 83% | 42% | 8% | +41pt | — | 57→29397 (515.7×) | 73770/165104/418858 | 7.5 | 45% | **RUNAWAY_OP** |
| challenging/slow | Spot Power & Anvil | **1.66×** | 50% | 50% | 17% | 0pt | — | 93→22748 (244.6×) | 85154/202519/236709 | 10.3 | 45% | **RUNAWAY_OP** |
| challenging/slow | Links & Pinball Bounce | **1.67×** | 67% | 33% | 0% | +34pt | — | 64→22243 (347.6×) | 78348/127134/258753 | 9.5 | 38% | **RUNAWAY_OP** |
| challenging/slow | Economy & Coin Converters | **1.00×** | 25% | 17% | 33% | +8pt | — | 103→63965 (621.0×) | 230065/502569/917836 | 4.8 | 33% | **SCALING_STARVED** |
| challenging/slow | Compact Board & Shield Fortress | **1.69×** | 83% | 25% | 25% | +58pt | — | 114→19717 (173.0×) | 20995/179492/273017 | 11.2 | 30% | **SHOP_STARVED** |
| challenging/average | Lasers & Rainbows | **1.07×** | 25% | 25% | 0% | 0pt | 25% | 130→19665 (151.3×) | 87383/148288/320713 | 11.0 | 37% | **SCALING_STARVED** |
| challenging/average | Explosions & Blast | **1.33×** | 42% | 83% | 25% | -41pt | — | 133→27115 (203.9×) | 135545/218264/523021 | 9.4 | 39% | **SCALING_STARVED** |
| challenging/average | Fire & Oil Wildfire | **1.44×** | 92% | 50% | 33% | +42pt | 58% | 101→43644 (432.1×) | 64574/300518/491021 | 6.0 | 45% | **RUNAWAY_OP** |
| challenging/average | Lightning Bolts | **1.00×** | 33% | 50% | 8% | -17pt | 0% | 78→43400 (556.4×) | 97060/296880/582870 | 6.6 | 48% | **SCALING_STARVED** |
| challenging/average | Board Marks | **1.40×** | 92% | 42% | 67% | +50pt | — | 122→32030 (262.5×) | 127615/262497/480762 | 7.2 | 42% | **SHOP_STARVED** |
| challenging/average | Piñata & Sticky | **1.38×** | 92% | 50% | 33% | +42pt | — | 101→70463 (697.6×) | 242445/470190/2200762 | 4.9 | 41% | **OK** |
| challenging/average | Deck-Craft & Foils | **1.19×** | 92% | 17% | 17% | +75pt | — | 107→19138 (178.9×) | 41554/227955/393574 | 8.3 | 43% | **SHOP_STARVED** |
| challenging/average | Orchard Harvest | **1.37×** | 92% | 50% | 0% | +42pt | — | 43→72169 (1678.3×) | 81545/781204/1385474 | 3.8 | 40% | **RUNAWAY_OP** |
| challenging/average | Echo & Replays | **1.54×** | 92% | 75% | 33% | +17pt | — | 208→35137 (168.9×) | 141779/242277/440631 | 8.7 | 47% | **RUNAWAY_OP** |
| challenging/average | Precision Crit | **1.39×** | 83% | 58% | 33% | +25pt | — | 61→34221 (561.0×) | 111778/256583/475812 | 7.2 | 45% | **OK** |
| challenging/average | Spot Power & Anvil | **1.28×** | 58% | 50% | 17% | +8pt | — | 87→18837 (216.5×) | 75680/164935/273366 | 9.5 | 42% | **OK** |
| challenging/average | Links & Pinball Bounce | **1.51×** | 92% | 67% | 8% | +25pt | — | 64→31895 (498.4×) | 119648/215218/417293 | 9.7 | 46% | **RUNAWAY_OP** |
| challenging/average | Economy & Coin Converters | **1.00×** | 42% | 42% | 42% | 0pt | — | 100→75542 (755.4×) | 94673/546447/1202326 | 4.2 | 52% | **SCALING_STARVED** |
| challenging/average | Compact Board & Shield Fortress | **1.48×** | 83% | 58% | 25% | +25pt | — | 108→26230 (242.9×) | 121540/276555/396587 | 8.2 | 47% | **RUNAWAY_OP** |
| challenging/fast | Lasers & Rainbows | **1.12×** | 83% | 100% | 50% | -17pt | 17% | 104→30198 (290.4×) | 165444/323684/869112 | 9.0 | 57% | **OK** |
| challenging/fast | Explosions & Blast | **1.00×** | 75% | 67% | 83% | +8pt | — | 131→29110 (222.2×) | 210772/316592/719632 | 9.0 | 56% | **OK** |
| challenging/fast | Fire & Oil Wildfire | **1.16×** | 100% | 100% | 92% | 0pt | 83% | 101→37334 (369.6×) | 191371/356050/606714 | 8.8 | 57% | **OK** |
| challenging/fast | Lightning Bolts | **1.16×** | 100% | 92% | 67% | +8pt | 0% | 84→32622 (388.4×) | 278023/450068/1183022 | 7.9 | 59% | **OK** |
| challenging/fast | Board Marks | **1.13×** | 100% | 83% | 67% | +17pt | — | 134→50746 (378.7×) | 199860/599557/1023399 | 7.1 | 55% | **OK** |
| challenging/fast | Piñata & Sticky | **1.13×** | 100% | 83% | 75% | +17pt | — | 101→81836 (810.3×) | 307402/1015329/3034162 | 4.9 | 55% | **OK** |
| challenging/fast | Deck-Craft & Foils | **1.06×** | 100% | 75% | 100% | +25pt | — | 108→29430 (272.5×) | 207640/402740/827090 | 10.9 | 55% | **OK** |
| challenging/fast | Orchard Harvest | **1.18×** | 100% | 100% | 92% | 0pt | — | 48→53689 (1118.5×) | 286618/778073/1406293 | 6.0 | 61% | **OK** |
| challenging/fast | Echo & Replays | **1.15×** | 100% | 92% | 92% | +8pt | — | 194→37800 (194.8×) | 230761/469893/1145354 | 8.1 | 63% | **OK** |
| challenging/fast | Precision Crit | **1.13×** | 100% | 92% | 92% | +8pt | — | 63→27449 (435.7×) | 162892/288973/680953 | 9.8 | 53% | **OK** |
| challenging/fast | Spot Power & Anvil | **1.16×** | 100% | 100% | 83% | 0pt | — | 85→22491 (264.6×) | 179805/275426/610202 | 11.6 | 62% | **OK** |
| challenging/fast | Links & Pinball Bounce | **1.13×** | 100% | 83% | 50% | +17pt | — | 69→29524 (427.9×) | 128608/348888/706042 | 8.9 | 56% | **OK** |
| challenging/fast | Economy & Coin Converters | **1.14×** | 100% | 92% | 100% | +8pt | — | 101→57239 (566.7×) | 299212/725547/2117221 | 6.9 | 61% | **OK** |
| challenging/fast | Compact Board & Shield Fortress | **1.14×** | 100% | 92% | 83% | +8pt | — | 110→24872 (226.1×) | 174008/365329/1416354 | 10.7 | 52% | **OK** |
| big_brain/slow | Lasers & Rainbows | **1.25×** | 58% | 33% | 0% | +25pt | 8% | 233→22698 (97.4×) | 71692/114697/193939 | 9.0 | 33% | **OK** |
| big_brain/slow | Explosions & Blast | **1.11×** | 42% | 42% | 17% | 0pt | — | 233→42166 (181.0×) | 44938/273303/583170 | 6.1 | 48% | **OK** |
| big_brain/slow | Fire & Oil Wildfire | **1.21×** | 67% | 58% | 17% | +9pt | 17% | 172→51279 (298.1×) | 161092/317754/1091337 | 5.2 | 50% | **OK** |
| big_brain/slow | Lightning Bolts | **1.22×** | 75% | 42% | 0% | +33pt | 0% | 169→36937 (218.6×) | 131529/199966/439001 | 6.6 | 46% | **OK** |
| big_brain/slow | Board Marks | **1.40×** | 100% | 33% | 50% | +67pt | — | 203→47968 (236.3×) | 109803/307628/477255 | 5.5 | 46% | **OK** |
| big_brain/slow | Piñata & Sticky | **1.11×** | 58% | 33% | 33% | +25pt | — | 183→60601 (331.1×) | 162658/288675/1078253 | 4.8 | 35% | **OK** |
| big_brain/slow | Deck-Craft & Foils | **1.18×** | 67% | 17% | 8% | +50pt | — | 198→19676 (99.4×) | 98793/135665/216007 | 8.7 | 41% | **SHOP_STARVED** |
| big_brain/slow | Orchard Harvest | **1.06×** | 67% | 17% | 17% | +50pt | — | 85→62026 (729.7×) | 252922/291490/677393 | 5.8 | 36% | **SHOP_STARVED** |
| big_brain/slow | Echo & Replays | **1.32×** | 67% | 50% | 17% | +17pt | — | 257→37166 (144.6×) | 95895/200015/378237 | 7.3 | 39% | **OK** |
| big_brain/slow | Precision Crit | **1.35×** | 75% | 67% | 0% | +8pt | — | 87→35892 (412.6×) | 107667/243122/389285 | 6.9 | 43% | **OK** |
| big_brain/slow | Spot Power & Anvil | **1.12×** | 17% | 50% | 8% | -33pt | — | 129→24827 (192.5×) | 71839/162921/367570 | 10.6 | 43% | **SCALING_STARVED** |
| big_brain/slow | Links & Pinball Bounce | **1.34×** | 92% | 25% | 0% | +67pt | — | 130→24759 (190.4×) | 76556/112253/195983 | 9.3 | 39% | **OK** |
| big_brain/slow | Economy & Coin Converters | **1.00×** | 42% | 25% | 33% | +17pt | — | 222→58592 (263.9×) | 54553/472227/1032789 | 5.6 | 44% | **OK** |
| big_brain/slow | Compact Board & Shield Fortress | **1.32×** | 75% | 33% | 8% | +42pt | — | 221→20303 (91.9×) | 50043/136959/241677 | 11.6 | 41% | **OK** |
| big_brain/average | Lasers & Rainbows | **1.10×** | 42% | 50% | 17% | -8pt | 8% | 225→43254 (192.2×) | 66279/379756/1380997 | 6.4 | 49% | **OK** |
| big_brain/average | Explosions & Blast | **1.11×** | 25% | 67% | 58% | -42pt | — | 217→30160 (139.0×) | 107424/261420/842988 | 8.1 | 41% | **SCALING_STARVED** |
| big_brain/average | Fire & Oil Wildfire | **1.33×** | 83% | 83% | 25% | 0pt | 25% | 169→73378 (434.2×) | 157029/376475/1072780 | 4.9 | 54% | **OK** |
| big_brain/average | Lightning Bolts | **1.13×** | 50% | 67% | 0% | -17pt | 0% | 146→33112 (226.8×) | 98106/234097/621553 | 8.1 | 45% | **OK** |
| big_brain/average | Board Marks | **1.22×** | 100% | 33% | 58% | +67pt | — | 233→39630 (170.1×) | 130508/300999/513961 | 6.5 | 49% | **SHOP_STARVED** |
| big_brain/average | Piñata & Sticky | **1.02×** | 83% | 17% | 25% | +66pt | — | 174→38293 (220.1×) | 57785/235064/515382 | 5.8 | 40% | **SHOP_STARVED** |
| big_brain/average | Deck-Craft & Foils | **1.07×** | 75% | 33% | 33% | +42pt | — | 191→32630 (170.8×) | 143247/254522/580242 | 7.1 | 41% | **SHOP_STARVED** |
| big_brain/average | Orchard Harvest | **1.00×** | 67% | 33% | 0% | +34pt | — | 110→70782 (643.5×) | 288803/429662/500388 | 4.0 | 46% | **SHOP_STARVED** |
| big_brain/average | Echo & Replays | **1.23×** | 58% | 67% | 25% | -9pt | — | 285→41766 (146.6×) | 158835/206776/348690 | 7.6 | 39% | **OK** |
| big_brain/average | Precision Crit | **1.27×** | 83% | 75% | 17% | +8pt | — | 100→43500 (435.0×) | 145394/287369/447791 | 7.5 | 48% | **OK** |
| big_brain/average | Spot Power & Anvil | **1.03×** | 33% | 50% | 8% | -17pt | — | 133→27837 (209.3×) | 53996/197565/343371 | 11.0 | 40% | **SCALING_STARVED** |
| big_brain/average | Links & Pinball Bounce | **1.29×** | 100% | 42% | 8% | +58pt | — | 119→18853 (158.4×) | 45503/126657/291000 | 10.5 | 43% | **OK** |
| big_brain/average | Economy & Coin Converters | **1.00×** | 58% | 42% | 25% | +16pt | — | 183→44027 (240.6×) | 87182/447537/588186 | 6.5 | 41% | **OK** |
| big_brain/average | Compact Board & Shield Fortress | **1.06×** | 67% | 17% | 42% | +50pt | — | 215→18513 (86.1×) | 78577/151184/291862 | 11.9 | 40% | **SHOP_STARVED** |
| big_brain/fast | Lasers & Rainbows | **1.06×** | 92% | 92% | 50% | 0pt | 42% | 233→25799 (110.7×) | 99242/240353/1220505 | 9.1 | 56% | **OK** |
| big_brain/fast | Explosions & Blast | **1.04×** | 100% | 83% | 67% | +17pt | — | 233→25831 (110.9×) | 141871/335815/597572 | 11.3 | 51% | **OK** |
| big_brain/fast | Fire & Oil Wildfire | **1.10×** | 100% | 100% | 67% | 0pt | 92% | 177→41883 (236.6×) | 171736/385388/835249 | 7.5 | 60% | **OK** |
| big_brain/fast | Lightning Bolts | **1.09×** | 100% | 100% | 42% | 0pt | 33% | 143→58361 (408.1×) | 125279/563622/1489133 | 6.2 | 60% | **OK** |
| big_brain/fast | Board Marks | **1.10×** | 100% | 92% | 100% | +8pt | — | 200→36960 (184.8×) | 240909/429839/1088576 | 8.0 | 60% | **OK** |
| big_brain/fast | Piñata & Sticky | **1.01×** | 100% | 75% | 75% | +25pt | — | 184→70266 (381.9×) | 168295/625642/2203441 | 6.4 | 53% | **OK** |
| big_brain/fast | Deck-Craft & Foils | **1.06×** | 100% | 83% | 75% | +17pt | — | 206→30930 (150.2×) | 172316/280005/623093 | 12.2 | 53% | **OK** |
| big_brain/fast | Orchard Harvest | **1.11×** | 100% | 100% | 50% | 0pt | — | 84→73448 (874.4×) | 240656/647790/1578460 | 6.2 | 57% | **OK** |
| big_brain/fast | Echo & Replays | **1.08×** | 100% | 92% | 100% | +8pt | — | 231→27796 (120.3×) | 155741/265712/666042 | 10.2 | 60% | **OK** |
| big_brain/fast | Precision Crit | **1.09×** | 100% | 100% | 92% | 0pt | — | 115→28763 (250.1×) | 173789/300110/638960 | 10.3 | 60% | **OK** |
| big_brain/fast | Spot Power & Anvil | **1.08×** | 100% | 100% | 58% | 0pt | — | 139→28980 (208.5×) | 187484/285744/590390 | 11.5 | 55% | **OK** |
| big_brain/fast | Links & Pinball Bounce | **1.09×** | 100% | 92% | 50% | +8pt | — | 132→24751 (187.5×) | 154169/243155/783768 | 9.9 | 58% | **OK** |
| big_brain/fast | Economy & Coin Converters | **1.09×** | 100% | 100% | 92% | 0pt | — | 189→50738 (268.5×) | 275264/558220/1426553 | 7.0 | 59% | **OK** |
| big_brain/fast | Compact Board & Shield Fortress | **1.00×** | 92% | 75% | 100% | +17pt | — | 219→28108 (128.3×) | 206919/311311/573436 | 13.5 | 57% | **OK** |

## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit

| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `midas-debt` + `powder-purse` | Axolotl | 1.00× | 0.99× | **1.01×** | 1.02× | 5.7 | OK |
| `glass-furnace` + `high-tide` | Axolotl | 0.99× | 1.00× | **1.01×** | 1.02× | 6.0 | OK |
| `optic-focus` + `northern-lights` | Emperor Penguin | 1.00× | 1.01× | **1.03×** | 1.02× | 5.7 | OK |
| `midas-debt` + `money-cannon` | Plump Pig | 1.03× | 0.98× | **1.02×** | 1.01× | 4.3 | OK |
| `flawless-crystal` + `silver-bullet` | Sly Fox | 1.01× | 1.01× | **1.03×** | 1.01× | 4.7 | OK |
| `overheal-cannon` + `immortal-bloom` | Axolotl | 1.01× | 1.00× | **1.02×** | 1.01× | 6.3 | OK |
| `midas-debt` + `golden-catalyst` | Axolotl | 1.00× | 1.00× | **1.00×** | 1.00× | 6.7 | OK |
| `arc-conductor` + `storm-capacitor` | Chill Capybara | 0.99× | 1.02× | **1.01×** | 1.00× | 7.0 | OK |
| `bulwark-bash` + `aegis-nova` | Corgi | 0.99× | 1.01× | **1.00×** | 1.00× | 10.7 | OK |
| `high-tide` + `golden-catalyst` | Axolotl | 1.02× | 1.01× | **1.02×** | 0.99× | 6.0 | OK |
| `living-mountain` + `omega-anvil` | Cairn Turtle | 1.02× | 1.02× | **1.02×** | 0.98× | 8.7 | OK |
| `powder-purse` + `money-cannon` | Axolotl | 1.02× | 1.01× | **1.00×** | 0.97× | 8.7 | OK |
| `bolt-surge` + `volt-purist` | Chill Capybara | 1.03× | 1.04× | **1.04×** | 0.97× | 4.0 | OK |
| `pure-optics-rig` + `coin-beam` | Emperor Penguin | 1.03× | 1.02× | **1.01×** | 0.96× | 10.3 | OK |
| `gilded-ember` + `eternal-flame` | Ember Tiger | 1.01× | 1.07× | **1.04×** | 0.96× | 4.0 | OK |
| `mark-dominion` + `chain-bounty` | Monkey | 1.07× | 1.00× | **1.02×** | 0.95× | 9.0 | OK |
| `candy-cannon` + `confetti-nova` | Corgi | 1.08× | 1.04× | **1.07×** | 0.95× | 3.3 | RUNAWAY_PAIR |
| `duplicator-mirror` + `golden-catalyst` | Axolotl | 1.03× | 1.15× | **1.02×** | 0.86× | 6.5 | OK |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **337s** (5.6m vs. v0.1.480 18.2m F5 loss!) · Sets: 45 · Peak Chain: **67148**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 3 | 14.8s | 76% | 238 | 640 | 290 |
| F2 | YES | 6 | 31.8s | 55% | 405 | 2400 | 502 |
| F3 | YES | 8 | 55.3s | 29% | 1323 | 10130 | 3034 |
| F4 | YES | 5 | 48.9s | 43% | 6852 | 34160 | 17167 |
| F5 | YES | 8 | 68.9s | 25% | 7479 | 59800 | 21207 |
| F6 | YES | 15 | 117.6s | 0% | 19172 | 286650 | 67148 |

## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **122s** · Sets: 31 · Peak Chain: **34692**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 1 | 1.6s | 97% | 348 | 290 | 348 |
| F2 | YES | 3 | 10s | 84% | 322 | 960 | 468 |
| F3 | YES | 5 | 27.4s | 61% | 970 | 4050 | 1493 |
| F4 | YES | 5 | 20.4s | 74% | 2463 | 12200 | 2775 |
| F5 | YES | 7 | 24.1s | 71% | 3730 | 26000 | 4869 |
| F6 | YES | 10 | 38.9s | 60% | 21628 | 195000 | 34692 |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Mirror Shard | T2 | 2.31× | 1.66× | 1.59× | 1.04× | 0% | OK |
| Card Lasso | T2 | 2.27× | 1.66× | 1.73× | 1.04× | 0% | OK |
| Oil Canister | T1 | 2.10× | 1.69× | 1.58× | 1.07× | 0% | OK |
| Bowling Ball | T2 | 2.02× | 1.54× | 1.36× | 1.14× | 0% | OK |
| Sniper Lens | T3 | 1.98× | 1.41× | 1.20× | 1.18× | 0% | OK |
| Neat Freak | T1 | 1.93× | 1.19× | 1.26× | 1.06× | 0% | OK |
| Field Stone | T1 | 1.91× | 1.98× | 1.59× | 1.24× | 0% | OK |
| Rally Horn | T2 | 1.80× | 1.34× | 1.40× | 1.05× | 0% | OK |
| Proximity Mine | T2 | 1.77× | 1.80× | 1.96× | 1.09× | 0% | OK |
| Prism Compass | T3 | 1.77× | 1.98× | 1.89× | 1.05× | 0% | OK |
| Paint Roller | T1 | 1.76× | 1.22× | 1.22× | 1.00× | 0% | OK |
| Overvolt Coil | T3 | 1.76× | 1.29× | 1.32× | 1.02× | 0% | OK |
| Piñata | T2 | 1.74× | 1.73× | 2.24× | 1.30× | 0% | OK |
| Bonsai Sapling | T2 | 1.74× | 1.61× | 1.45× | 1.11× | 0% | OK |
| Twin Seed | T2 | 1.73× | 1.06× | 1.22× | 1.15× | 0% | OK |
| Magnet | T1 | 1.70× | 1.54× | 1.35× | 1.13× | 0% | OK |
| Prismatic Ray | T2 | 1.67× | 1.49× | 1.47× | 1.01× | 0% | OK |
| Understudy | T3 | 1.66× | 1.35× | 1.49× | 1.10× | 0% | OK |
| Mirror Splitter | T1 | 1.62× | 1.71× | 1.50× | 1.14× | 0% | OK |
| World Brush | T3 | 1.60× | 1.26× | 1.43× | 1.13× | 0% | OK |
| Flint Spark | T1 | 1.57× | 1.89× | 1.80× | 1.05× | 0% | OK |
| Snowball | T1 | 1.53× | 1.43× | 1.44× | 1.01× | 0% | OK |
| Falling Tiles | T1 | 1.52× | 1.30× | 1.30× | 1.00× | 0% | OK |
| Echo Stone | T3 | 1.50× | 1.58× | 1.70× | 1.08× | 0% | OK |
| Trash Compactor | T2 | 1.46× | 1.66× | 1.77× | 1.07× | 0% | OK |
| Clone Mirror | T2 | 1.46× | 1.67× | 1.91× | 1.14× | 0% | OK |
| Greedy Chest | T2 | 1.45× | 2.25× | 1.95× | 1.16× | 0% | OK |
| Chaos Shard | T2 | 1.40× | 1.18× | 1.51× | 1.28× | 0% | OK |
| Wild Card | T2 | 1.39× | 1.18× | 1.25× | 1.06× | 0% | OK |
| Aegis Ward | T2 | 1.36× | 1.62× | 1.68× | 1.03× | 0% | OK |
| Golden Goose | T2 | 1.30× | 1.55× | 1.39× | 1.11× | 0% | OK |
| Blast Powder | T1 | 1.22× | 1.60× | 1.74× | 1.09× | 0% | OK |
| War Drum | T1 | 1.22× | 2.04× | 1.64× | 1.24× | 0% | OK |
| Crossbow Sight | T2 | 1.21× | 1.43× | 1.87× | 1.31× | 0% | OK |
| Keen Dagger | T1 | 1.17× | 1.12× | 1.18× | 1.05× | 0% | OK |
| Link Stone | T1 | 1.00× | 1.61× | 1.71× | 1.06× | 0% | OK |

## Phase-1 Iconic Cross-Unions (30 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.11× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.34× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.43× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.36× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 1.22× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.33× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.45× | OK |
| Streamer Piñata | pinata + link-stone | 1.28× | OK |
| Sonic Boom | echo-stone + war-drum | 1.16× | OK |
| Mural Master | paint-roller + world-brush | 1.62× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.34× | OK |
| Bounty Corral | card-lasso + magnet | 1.37× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.41× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.46× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.36× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.10× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.29× | OK |
| Twin Joker | wild-card + understudy | 1.28× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.08× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.35× | OK |
| Woven Grid | neat-freak + link-stone | 1.24× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.13× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.35× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.18× | OK |
| Storm Magnet | magnet + overvolt-coil | 1.12× | OK |
| Confetti Keg | pinata + blast-powder | 1.42× | OK |
| Voltaic Tether | rally-horn + link-stone | 1.07× | OK |
| Pinball Tether | chaos-shard + link-stone | 1.31× | OK |
| Iron Press | trash-compactor + aegis-ward | 1.59× | OK |
| Fiesta Mural | pinata + world-brush | 1.16× | OK |

## Flagged Relics (3 / 127)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|
| Phoenix Feather (`phoenix-feather`) | T3 | 1.28× | 1.90× | 1.39× | 8 | UNIVERSAL_SOUP_OP |
| Overclock Drum (`tempo-engine`) | T3 | 1.20× | 1.61× | 1.60× | 188 | UNIVERSAL_SOUP_OP |
| Bingo Card (`bingo-card`) | T2 | 1.11× | 1.82× | 1.32× | 72 | UNIVERSAL_SOUP_OP |

## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (300 trials · 22 findings)

| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon) | 100% | 6.7 | 67% | 33% | 824582 | 7.7 | OK |
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 4.7 | 73% | 50% | 469061 | 8.0 | OK |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 6.3 | 73% | 50% | 487247 | 8.0 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 100% | 6.3 | 77% | 67% | 407752 | 7.7 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 5.8 | 70% | 33% | 842658 | 7.3 | OK |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 100% | 8.2 | 66% | 0% | 701134 | 8.0 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 8.8 | 57% | 17% | 501470 | 7.7 | OK |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas) | 100% | 4.2 | 83% | 83% | 1792749 | 8.0 | Boss clock blowout (83% clock left in 4.17 Sets) |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 3.8 | 81% | 67% | 272360 | 7.0 | Boss blowout (3.83 avg Sets < 4, 81% clock left) |
| Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless) | 100% | 5.5 | 82% | 83% | 987086 | 8.0 | OK |
| Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace) | 100% | 5.8 | 76% | 67% | 834380 | 7.7 | OK |
| Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin) | 100% | 8.0 | 69% | 33% | 308391 | 7.5 | OK |
| Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance) | 100% | 8.0 | 69% | 50% | 1915768 | 8.0 | OK |
| Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip) | 100% | 5.8 | 84% | 67% | 1197293 | 8.0 | OK |
| Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst) | 100% | 5.7 | 73% | 50% | 990700 | 8.0 | OK |
| Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Polar Opposites) | 100% | 8.2 | 61% | 33% | 533214 | 7.7 | OK |
| Mark Storm (Monkey + Magnet + Mark Spread + Mark Dominion + Chain Bounty) | 100% | 7.8 | 63% | 33% | 357187 | 7.7 | OK |
| Sticky Confetti Bomb (Corgi + Pinata + Double-Dip Sap + Candy Cannon + Confetti Nova) | 100% | 6.0 | 63% | 33% | 1015623 | 8.0 | OK |
| Tiny Board Fortress (Panda + Aegis Ward + Pressure Cooker + Bulwark Bash + Aegis Nova) | 100% | 4.7 | 83% | 100% | 304902 | 7.8 | Boss clock blowout (83% clock left in 4.67 Sets) |
| Pinball Tether (Platypus + Chaos Shard + Super Ball + Kinetic Coil + Web Conductor) | 100% | 8.0 | 62% | 33% | 560474 | 8.0 | OK |
| Storm Capacitor (Capybara + Overvolt + Static Mint + Arc Conductor + Storm Capacitor) | 100% | 5.0 | 82% | 67% | 575826 | 7.3 | OK |
