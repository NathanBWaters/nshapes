# Summit Peak 7-Pillar Balance Report (deep)

Generated: 2026-12-29T23:52:37.807Z · Seed Offset: 550000 · Total Simulated Climbs: **14832**

## Executive Health Scorecard: **66 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration & Habit Realism | 10 / 10 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 8 / 15 |
| 3. Difficulty × Pace Curve & Multi-Path Parity | 15 / 15 |
| 4. 15-Hero Parity | 14 / 15 |
| 5. 14-Archetype Parity & Shop Reachability (Gates B + C) | 2 / 20 |
| 6. 36-Weapon, 72-Evo Branch & Union Craft | 14 / 15 |
| 7. Relic Honesty (127), Pacing & Red-Team | 3 / 10 |

### Tuning Outliers to Address Next
- Red-Team pacing alert [crit-overdrive]: Boss blowout (3.67 avg Sets < 4, 76% clock left)
- Red-Team pacing alert [inferno-glass]: Boss blowout (3.83 avg Sets < 4, 81% clock left)
- Red-Team pacing alert [links-coins-bombs]: Boss clock blowout (82% clock left in 4.33 Sets)
- Red-Team pacing alert [pig-coin-looper]: Boss blowout (2.83 avg Sets < 4, 82% clock left)
- Red-Team pacing alert [bolt-storm-capy]: Boss clock blowout (84% clock left in 4.67 Sets)
- Red-Team pacing alert [fox-blitz-echo]: Boss clock blowout (91% clock left in 4.17 Sets)
- Red-Team pacing alert [raccoon-9slot-luck]: Boss clock blowout (84% clock left in 4.5 Sets)
- Red-Team pacing alert [sticky-bomb-corgi]: Boss blowout (3.83 avg Sets < 4, 82% clock left)
- Red-Team pacing alert [tiny-board-fortress]: Boss blowout (3.17 avg Sets < 4, 84% clock left)
- Combo Hunter blowout [Axolotl + greedy-chest + gilded-ember/jackpot-crown/midas-debt]: Floor-6 Boss <=2-Set blowout (2 matches, 92% clock left!)
- Combo Hunter blowout [Orange Tabby + prism-compass + loaded-dice/five-star-genius/black-market]: Floor-6 Boss <=2-Set blowout (2 matches, 94% clock left!)
- Combo Hunter blowout [Orange Tabby + war-drum + coin-beam/laser-mint/loaded-dice]: Floor-6 Boss <=2-Set blowout (2 matches, 92% clock left!)
- Combo Hunter blowout [Orange Tabby + prism-compass + loaded-dice/five-star-genius/dread-banner]: Floor-6 Boss <=2-Set blowout (2 matches, 95% clock left!)
- Combo Hunter blowout [Orange Tabby + field-stone + loaded-dice/five-star-genius/gilded-ember]: Floor-6 Boss <=2-Set blowout (2 matches, 80% clock left!)
- Gate C SCALING_STARVED [bolts]: Ceiling 67%, Pivot 25%, Slope 394.23×.
- Gate C SCALING_STARVED [orchard]: Ceiling 67%, Pivot 42%, Slope 505.33×.
- Gate C SHOP_STARVED [explosions]: Ceiling 83% vs Pivot 83% (gap +25pt).
- Gate C SHOP_STARVED [marks]: Ceiling 100% vs Pivot 58% (gap +33pt).
- Gate C SHOP_STARVED [crit]: Ceiling 100% vs Pivot 25% (gap +33pt).
- Gate C RUNAWAY_OP [lasers]: power=1.16×, Boss=6.8 Sets, Blowout=26%.
- Gate C RUNAWAY_OP [fire]: power=1.12×, Boss=5.7 Sets, Blowout=32%.
- Gate C RUNAWAY_OP [echo]: power=1.24×, Boss=6.2 Sets, Blowout=30%.
- Gate C RUNAWAY_OP [economy_coins]: power=1.10×, Boss=5.9 Sets, Blowout=27%.
- Experience Pacing: Standard F4 too easy (55% clock left vs 15–42% target, 25% blowouts, 5.5 avg Sets).
- Experience Pacing: Standard F5 too easy (56% clock left vs 15–42% target, 27% blowouts, 6.1 avg Sets).
- Synergy Epistasis runaway: flawless-crystal + silver-bullet on Sly Fox (pairLift=1.02×, epistasis=1.01×, F6=3.3 Sets).
- Synergy Epistasis runaway: midas-debt + powder-purse on Axolotl (pairLift=1.03×, epistasis=1×, F6=3.3 Sets).
- Synergy Epistasis runaway: midas-debt + money-cannon on Plump Pig (pairLift=0.98×, epistasis=0.99×, F6=3.3 Sets).
- Pillar 2 Hero share 41.4% outside 20–35% target band.
- Pillar 2 Relics+Deck share 24.4% outside 25–40% target band.
- Pillar 4 Honest Hero Parity spread 20.3pp (top=Sly Fox 91%, bottom=Panda 70%).

## Pillar 1 — Multi-Persona PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 6.1% / 10% cap · CalHuman Mistake Rate: 7.4% · Hint Rate: 3.7%)

| Human Persona | 2T Sim / Target (Drift) | 3T Sim / Target (Drift) | 4T Sim / Target (Drift) | Max Drift | Verdict |
|---|---|---|---|---:|---|
| `calibrated_human` | 4150ms / 4188ms (0.9%) | 5544ms / 5500ms (0.8%) | 8097ms / 8438ms (4%) | **4%** | PASS |
| `zero_reroll_casual` | 4294ms / 4188ms (2.5%) | 5534ms / 5500ms (0.6%) | 7923ms / 8438ms (6.1%) | **6.1%** | PASS |
| `slow_accurate` | 4817ms / 4900ms (1.7%) | 6532ms / 6450ms (1.3%) | 9428ms / 9700ms (2.8%) | **2.8%** | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **120** · Single Relic Dominance: **prism-shard (3.3%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **41.4%** | 20% – 35% | 8.5% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **34.2%** | 30% – 45% | 39.5% | PASS |
| Relics, Deck & Board Forge | **24.4%** | 25% – 40% | 24% (Base 28%) | OUTSIDE |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 6pt** (Cap <= 12pt) · Chal 4pt · BB 8pt · BlindSoup Std: **4%** (<25% cap) · ZeroReroll Unspent Coins: **14.7%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 90 | **81%** | 75–94% | 5.5 | 26873 | 34.6s | 3.9% | 0.9 | 3.4 | 1.0 | PASS |
| standard | Dual2Bot | 90 | **83%** | 75–94% | 5.6 | 29400 | 34.5s | 3.7% | 0.9 | 3.4 | 1.1 | PASS |
| standard | LooperBot | 90 | **87%** | 75–94% | 5.7 | 29425 | 35.5s | 3.5% | 0.9 | 3.4 | 1.0 | PASS |
| standard | VeteranEconBot | 90 | **98%** | 88–100% | 5.9 | 31311 | 22.9s | 2.1% | 0.0 | 3.8 | 1.3 | PASS |
| standard | ZeroRerollHumanBot | 90 | **70%** | 60–85% | 5.2 | 23185 | 37.9s | 14.7% | 1.3 | 2.3 | 0.9 | PASS |
| standard | BlindSoupBot | 90 | **4%** | 0–18% | 2.9 | 9733 | 49.2s | 41.6% | 2.2 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 75 | **75%** | 55–74% | 5.3 | 35131 | 37s | 2.2% | 0.9 | 3.2 | 1.1 | TUNE |
| challenging | Dual2Bot | 75 | **75%** | 55–74% | 5.3 | 36232 | 36.6s | 2.5% | 0.8 | 3.3 | 1.0 | TUNE |
| challenging | LooperBot | 75 | **71%** | 55–74% | 5.2 | 37921 | 38.3s | 2.3% | 0.9 | 3.5 | 1.0 | PASS |
| challenging | VeteranEconBot | 75 | **97%** | 70–92% | 6.0 | 37315 | 23.7s | 2.7% | 0.0 | 3.6 | 1.2 | TUNE |
| challenging | ZeroRerollHumanBot | 75 | **60%** | 35–60% | 5.0 | 34951 | 42.8s | 15.4% | 1.5 | 2.6 | 1.1 | PASS |
| challenging | BlindSoupBot | 75 | **3%** | 0–8% | 2.1 | 12306 | 48.1s | 44.5% | 1.9 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 75 | **52%** | 40–62% | 4.8 | 40146 | 45.7s | 4.2% | 1.7 | 2.7 | 0.7 | PASS |
| big_brain | Dual2Bot | 75 | **44%** | 40–62% | 4.6 | 35430 | 47.9s | 4.2% | 1.7 | 2.7 | 0.8 | PASS |
| big_brain | LooperBot | 75 | **47%** | 40–62% | 4.6 | 31948 | 47.6s | 4.1% | 1.6 | 2.4 | 0.7 | PASS |
| big_brain | VeteranEconBot | 75 | **95%** | 55–82% | 6.0 | 40289 | 31.7s | 2.3% | 0.0 | 3.2 | 0.9 | TUNE |
| big_brain | ZeroRerollHumanBot | 75 | **41%** | 20–45% | 4.4 | 37183 | 47.7s | 11.2% | 2.0 | 2.1 | 0.8 | PASS |
| big_brain | BlindSoupBot | 75 | **4%** | 0–4% | 2.4 | 19514 | 54.8s | 49.2% | 2.5 | 0.0 | 0.0 | PASS |

## Honest 15-Hero Parity Matrix (REAL Clear % · Independent Seeds: 64 Std / 24 Chal / 24 BB per Hero)

Calibrated Human Std Spread: **20.3pp** (Sly Fox **91%** vs Panda **70%**) · Chal Spread: **37.5pp** · BB Spread: **37.5pp** · Orange Tabby Sane (<=3H) **73%** vs Aggressive (<=7H) **95%** · Gate: **PASS**

| Rank | Hero | CalHuman Std (Wilson 95% CI) | Slow Std | ZeroRR Std | Chal % | BB % | F1–F6 Deaths (Std) | Timeout/Heart | Hints@Loss | Status |
|---:|---|---|---:|---:|---:|---:|---|---|---:|---|
| 1 | March Hare | **89%** [79–95%] | 79% | 83% | 79% | 71% | F1:1 F2:0 F3:4 F4:0 F5:1 F6:1 | 7T / 0H (100% T) | 2.0 | **OK** |
| 2 | Crafty Platypus | **89%** [79–95%] | 79% | 83% | 75% | 46% | F1:0 F2:0 F3:1 F4:1 F5:1 F6:4 | 7T / 0H (100% T) | 1.9 | **OK** |
| 3 | Sly Fox | **91%** [81–96%] | 63% | 75% | 79% | 46% | F1:0 F2:1 F3:0 F4:1 F5:2 F6:2 | 6T / 0H (100% T) | 1.8 | **OK** |
| 4 | Emperor Penguin | **84%** [74–91%] | 63% | 79% | 63% | 54% | F1:0 F2:0 F3:0 F4:4 F5:2 F6:4 | 10T / 0H (100% T) | 2.1 | **OK** |
| 5 | Bandit Raccoon | **75%** [63–84%] | 79% | 88% | 71% | 38% | F1:0 F2:0 F3:4 F4:5 F5:3 F6:4 | 15T / 1H (94% T) | 2.8 | **OK** |
| 6 | Axolotl | **80%** [68–88%] | 46% | 92% | 75% | 50% | F1:0 F2:0 F3:0 F4:2 F5:2 F6:9 | 13T / 0H (100% T) | 1.8 | **OK** |
| 7 | Ember Tiger | **80%** [68–88%] | 83% | 71% | 58% | 54% | F1:1 F2:1 F3:0 F4:1 F5:2 F6:8 | 13T / 0H (100% T) | 2.1 | **OK** |
| 8 | Cairn Turtle | **78%** [67–87%] | 83% | 83% | 54% | 50% | F1:1 F2:0 F3:2 F4:3 F5:4 F6:4 | 13T / 1H (93% T) | 2.3 | **OK** |
| 9 | Orange Tabby | **73%** [62–83%] | 83% | 71% | 75% | 33% | F1:0 F2:0 F3:0 F4:3 F5:5 F6:9 | 17T / 0H (100% T) | 1.4 | **OK** |
| 10 | Corgi | **77%** [65–85%] | 75% | 75% | 71% | 33% | F1:0 F2:0 F3:0 F4:3 F5:3 F6:9 | 15T / 0H (100% T) | 1.6 | **OK** |
| 11 | Chill Capybara | **81%** [70–89%] | 63% | 63% | 63% | 58% | F1:2 F2:1 F3:5 F4:4 F5:0 F6:0 | 12T / 0H (100% T) | 2.7 | **OK** |
| 12 | Monkey | **73%** [62–83%] | 67% | 83% | 63% | 50% | F1:0 F2:0 F3:3 F4:1 F5:4 F6:9 | 17T / 0H (100% T) | 2.3 | **OK** |
| 13 | Sleepy Sloth | **80%** [68–88%] | 71% | 58% | 71% | 38% | F1:0 F2:3 F3:0 F4:4 F5:4 F6:2 | 13T / 0H (100% T) | 1.7 | **OK** |
| 14 | Plump Pig | **72%** [60–81%] | 63% | 46% | 71% | 67% | F1:0 F2:2 F3:6 F4:7 F5:2 F6:1 | 17T / 1H (94% T) | 2.2 | **OK** |
| 15 | Panda | **70%** [58–80%] | 67% | 54% | 42% | 63% | F1:0 F2:0 F3:6 F4:1 F5:6 F6:6 | 19T / 0H (100% T) | 2.4 | **OK** |

## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)

| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| standard | F1 | 99% | 2.9 (1) | 15.9s | 166 | **74%** | 46% | 1% | OK | 214 |
| standard | F2 | 100% | 3.6 (1) | 20.6s | 362 | **68%** | 25% | 6% | OK | 497 |
| standard | F3 | 97% | 5.4 (2) | 34.7s | 902 | **54%** | 17% | 16% | OK | 1547 |
| standard | F4 | 97% | 5.5 (1) | 39.1s | 2614 | **55%** | 25% | 17% | OK | 4116 |
| standard | F5 | 98% | 6.1 (1) | 41s | 5130 | **56%** | 27% | 14% | OK | 8724 |
| standard | F6 | 93% | 7.3 (2) | 61.2s | 28587 | **54%** | 18% | 22% | OK | 61701 |
| challenging | F1 | 100% | 3.4 (1) | 19s | 171 | **67%** | 43% | 7% | OK | 234 |
| challenging | F2 | 99% | 4.3 (1) | 24.9s | 384 | **62%** | 11% | 9% | OK | 530 |
| challenging | F3 | 91% | 5.9 (3) | 37.5s | 982 | **54%** | 19% | 11% | OK | 1796 |
| challenging | F4 | 95% | 6.1 (1) | 40.8s | 3110 | **53%** | 22% | 18% | OK | 5014 |
| challenging | F5 | 92% | 6.2 (2) | 45.2s | 5857 | **55%** | 28% | 16% | OK | 9481 |
| challenging | F6 | 93% | 7.2 (2) | 63.1s | 36401 | **54%** | 20% | 19% | OK | 79698 |
| big_brain | F1 | 99% | 3.4 (1) | 22.4s | 302 | **67%** | 41% | 15% | OK | 405 |
| big_brain | F2 | 95% | 4.3 (1) | 31s | 769 | **60%** | 14% | 10% | OK | 1126 |
| big_brain | F3 | 90% | 4.8 (2) | 44.4s | 2479 | **52%** | 20% | 19% | OK | 4964 |
| big_brain | F4 | 87% | 4.8 (1) | 53s | 7817 | **48%** | 20% | 26% | OK | 12086 |
| big_brain | F5 | 92% | 5.3 (1) | 55.6s | 13383 | **49%** | 20% | 27% | OK | 21848 |
| big_brain | F6 | 70% | 9.3 (2) | 93.4s | 35979 | **42%** | 9% | 36% | OK | 73175 |

## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)

| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| standard | Calibrated Human (Median) | 960 | **79%** | 5.5 | **54%** | 7.2 | 36s | 23% | 16% |
| standard | Veteran Expert (Nathan Pace) | 45 | **100%** | 6.0 | **71%** | 6.7 | 22.4s | 50% | 3% |
| standard | Slow & Careful (Casual) | 360 | **71%** | 5.3 | **49%** | 7.1 | 40.3s | 16% | 23% |
| standard | Fast & Sloppy (High Mistakes) | 45 | **91%** | 5.8 | **68%** | 7.6 | 23.9s | 45% | 5% |
| standard | Zero-Reroll Casual | 360 | **74%** | 5.3 | **51%** | 8.3 | 38.1s | 17% | 19% |
| challenging | Calibrated Human (Median) | 360 | **67%** | 5.1 | **50%** | 7.5 | 39.4s | 18% | 21% |
| challenging | Veteran Expert (Nathan Pace) | 45 | **98%** | 5.9 | **71%** | 6.6 | 24.1s | 52% | 9% |
| challenging | Slow & Careful (Casual) | 180 | **55%** | 4.8 | **46%** | 7.0 | 43s | 12% | 27% |
| challenging | Fast & Sloppy (High Mistakes) | 45 | **93%** | 5.8 | **65%** | 7.6 | 26.7s | 39% | 11% |
| challenging | Zero-Reroll Casual | 180 | **54%** | 4.8 | **45%** | 8.9 | 42.7s | 12% | 29% |
| big_brain | Calibrated Human (Median) | 360 | **50%** | 4.8 | **48%** | 8.1 | 46.6s | 15% | 26% |
| big_brain | Veteran Expert (Nathan Pace) | 45 | **91%** | 5.8 | **62%** | 10.1 | 33.1s | 35% | 9% |
| big_brain | Slow & Careful (Casual) | 180 | **37%** | 4.4 | **44%** | 8.1 | 51.1s | 11% | 30% |
| big_brain | Fast & Sloppy (High Mistakes) | 45 | **64%** | 5.5 | **60%** | 9.4 | 36s | 31% | 12% |
| big_brain | Zero-Reroll Casual | 180 | **47%** | 4.7 | **45%** | 8.9 | 49.6s | 13% | 29% |

## Gate B — Monte-Carlo Shop Reachability (500 climbs/cell · Verdict: **PASS**)

Shop-2 Blackout: **0%** (avg **1.3** non-sig relics) · Full-Belt Buy & Fuse: Panda **50%**, 6-Slot **31%** · Non-Coin Coin-Relic Share: **23%**

| Archetype | Cohort | RR | P(>=1 by S3) | P(>=2 in 5S) | Whiff % | Avg Seen | S2 Non-Sig | Verdict |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Lasers & Rainbows | Emperor Penguin | 1 | 99% | 97% | **0%** | 3.8 | 1.3 (0% bo) | PASS |
| Lasers & Rainbows | Neutral Pivot | 1 | 99% | 95% | **0%** | 3.5 | 2.1 (0% bo) | PASS |
| Explosions & Blast | Panda | 1 | 94% | 92% | **0%** | 3 | 1.6 (0% bo) | PASS |
| Explosions & Blast | Neutral Pivot | 1 | 94% | 89% | **1%** | 3 | 2.1 (0% bo) | PASS |
| Fire & Oil Wildfire | Ember Tiger | 1 | 96% | 91% | **0%** | 3 | 1.3 (0% bo) | PASS |
| Fire & Oil Wildfire | Neutral Pivot | 1 | 97% | 92% | **1%** | 3 | 2.1 (0% bo) | PASS |
| Lightning Bolts | Chill Capybara | 1 | 99% | 98% | **0%** | 4.1 | 1.3 (0% bo) | PASS |
| Lightning Bolts | Neutral Pivot | 1 | 100% | 98% | **0%** | 4.2 | 2 (0% bo) | PASS |
| Board Marks | Monkey | 1 | 96% | 94% | **1%** | 3.3 | 1.3 (0% bo) | PASS |
| Board Marks | Neutral Pivot | 1 | 99% | 98% | **0%** | 3.7 | 2.1 (0% bo) | PASS |
| Piñata & Sticky | Corgi | 1 | 90% | 88% | **2%** | 3 | 1.3 (0% bo) | PASS |
| Piñata & Sticky | Neutral Pivot | 1 | 93% | 87% | **2%** | 2.8 | 1.9 (0% bo) | PASS |
| Deck-Craft & Foils | Corgi | 1 | 88% | 88% | **2%** | 3.1 | 1.3 (0% bo) | PASS |
| Deck-Craft & Foils | Neutral Pivot | 1 | 95% | 95% | **0%** | 3.4 | 1.8 (0% bo) | PASS |
| Orchard Harvest | Plump Pig | 1 | 90% | 83% | **1%** | 2.7 | 1.3 (0% bo) | PASS |
| Orchard Harvest | Neutral Pivot | 1 | 57% | 50% | **19%** | 1.7 | 1.7 (0% bo) | TUNE |
| Echo & Replays | Axolotl | 1 | 83% | 88% | **2%** | 3 | 1.3 (0% bo) | TUNE |
| Echo & Replays | Neutral Pivot | 1 | 73% | 79% | **3%** | 2.6 | 2.1 (0% bo) | PASS |
| Precision Crit | March Hare | 1 | 95% | 92% | **0%** | 3.4 | 1.2 (0% bo) | PASS |
| Precision Crit | Neutral Pivot | 1 | 99% | 98% | **0%** | 3.7 | 2 (0% bo) | PASS |
| Spot Power & Anvil | Cairn Turtle | 1 | 73% | 75% | **5%** | 2.4 | 1.3 (0% bo) | TUNE |
| Spot Power & Anvil | Neutral Pivot | 1 | 84% | 82% | **2%** | 2.6 | 2.2 (0% bo) | PASS |
| Links & Pinball Bounce | Orange Tabby | 1 | 83% | 68% | **5%** | 2.1 | 1.3 (0% bo) | TUNE |
| Links & Pinball Bounce | Neutral Pivot | 1 | 100% | 100% | **0%** | 4.6 | 2.2 (0% bo) | PASS |
| Economy & Coin Converters | Plump Pig | 1 | 96% | 96% | **0%** | 4.2 | 1.3 (0% bo) | PASS |
| Economy & Coin Converters | Neutral Pivot | 1 | 98% | 97% | **0%** | 4 | 2 (0% bo) | PASS |
| Compact Board & Shield Fortress | Corgi | 1 | 76% | 67% | **7%** | 2.1 | 1.3 (0% bo) | TUNE |
| Compact Board & Shield Fortress | Neutral Pivot | 1 | 96% | 94% | **1%** | 3.3 | 2 (0% bo) | PASS |

### T3/T4 Craft Sight Rates (5 Shops, 1 rr/shop)

| Craft | Tier | Sight % (1rr) | Avg Seen/Run | Verdict |
|---|---:|---:|---:|---|
| 2 Trait Wilds (`craft-wild-2`) | T3 | **19%** | 0.21 | PASS |
| Prism Stamp ×3 (`craft-prism-3`) | T3 | **20%** | 0.22 | PASS |
| Mirror Stamp ×3 (`craft-mirror-3`) | T3 | **21%** | 0.25 | PASS |
| Time Crystal ×3 (`craft-time-3`) | T3 | **24%** | 0.27 | PASS |
| Retrigger Pack (`craft-retrigger`) | T4 | **37%** | 0.44 | PASS |
| Echo Well (`craft-echo-well`) | T3 | **24%** | 0.28 | PASS |

## Gate C — 14-Archetype Paired Ceiling vs Natural-Shop Matrix

| Diff / Pace | Archetype | Power | Ceil % | Native % | Pivot % | Gap | Unanch % | F1→F6 Slope | F6 DPM (p10/p50/p90) | Boss Sets | Clock % | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---|
| standard/slow | Lasers & Rainbows | **1.56×** | 83% | 75% | 42% | +8pt | 8% | 106→25912 (244.4×) | 41183/183432/360065 | 5.4 | 46% | **RUNAWAY_OP** |
| standard/slow | Explosions & Blast | **1.48×** | 83% | 58% | 50% | +25pt | — | 165→21372 (129.5×) | 66485/138902/178893 | 7.1 | 40% | **RUNAWAY_OP** |
| standard/slow | Fire & Oil Wildfire | **1.66×** | 92% | 92% | 42% | 0pt | 50% | 78→38209 (489.9×) | 104189/185688/526280 | 4.6 | 55% | **RUNAWAY_OP** |
| standard/slow | Lightning Bolts | **1.33×** | 42% | 83% | 33% | -41pt | 0% | 83→32878 (396.1×) | 185804/240049/389008 | 5.8 | 47% | **SCALING_STARVED** |
| standard/slow | Board Marks | **1.70×** | 100% | 83% | 58% | +17pt | — | 132→31132 (235.8×) | 42852/207604/313108 | 4.6 | 50% | **RUNAWAY_OP** |
| standard/slow | Piñata & Sticky | **1.49×** | 67% | 75% | 58% | -8pt | — | 109→36873 (338.3×) | 81638/216876/563670 | 4.4 | 52% | **RUNAWAY_OP** |
| standard/slow | Deck-Craft & Foils | **1.40×** | 67% | 67% | 33% | 0pt | — | 159→26830 (168.7×) | 92941/162498/307634 | 7.6 | 45% | **OK** |
| standard/slow | Orchard Harvest | **1.27×** | 67% | 42% | 25% | +25pt | — | 75→25772 (343.6×) | 101318/162836/417774 | 7.1 | 50% | **SHOP_STARVED** |
| standard/slow | Echo & Replays | **1.60×** | 83% | 75% | 67% | +8pt | — | 116→25032 (215.8×) | 59246/169165/283675 | 6.1 | 50% | **RUNAWAY_OP** |
| standard/slow | Precision Crit | **1.48×** | 92% | 58% | 42% | +34pt | — | 67→26664 (398.0×) | 68224/143322/245001 | 6.7 | 46% | **RUNAWAY_OP** |
| standard/slow | Spot Power & Anvil | **1.37×** | 67% | 67% | 17% | 0pt | — | 63→17208 (273.1×) | 60079/127027/175483 | 8.9 | 45% | **OK** |
| standard/slow | Links & Pinball Bounce | **1.55×** | 92% | 58% | 17% | +34pt | — | 85→15161 (178.4×) | 55756/89602/156811 | 8.7 | 40% | **RUNAWAY_OP** |
| standard/slow | Economy & Coin Converters | **1.00×** | 42% | 25% | 17% | +17pt | — | 164→22356 (136.3×) | 27168/131763/251590 | 5.2 | 46% | **SCALING_STARVED** |
| standard/slow | Compact Board & Shield Fortress | **1.42×** | 92% | 33% | 42% | +59pt | — | 160→18826 (117.7×) | 63287/97526/207891 | 8.3 | 34% | **SHOP_STARVED** |
| standard/average | Lasers & Rainbows | **1.16×** | 92% | 75% | 25% | +17pt | 33% | 106→16960 (160.0×) | 51286/95495/338322 | 6.8 | 47% | **RUNAWAY_OP** |
| standard/average | Explosions & Blast | **1.04×** | 83% | 58% | 83% | +25pt | — | 163→31625 (194.0×) | 87404/214450/476280 | 5.8 | 50% | **SHOP_STARVED** |
| standard/average | Fire & Oil Wildfire | **1.12×** | 83% | 83% | 83% | 0pt | 50% | 75→33638 (448.5×) | 119119/191347/734175 | 5.7 | 57% | **RUNAWAY_OP** |
| standard/average | Lightning Bolts | **1.00×** | 67% | 75% | 25% | -8pt | 0% | 71→27990 (394.2×) | 95063/304147/669775 | 6.8 | 51% | **SCALING_STARVED** |
| standard/average | Board Marks | **1.13×** | 100% | 67% | 58% | +33pt | — | 126→34191 (271.4×) | 113816/212099/578130 | 5.7 | 55% | **SHOP_STARVED** |
| standard/average | Piñata & Sticky | **1.19×** | 100% | 75% | 58% | +25pt | — | 124→31104 (250.8×) | 87436/234967/550496 | 5.9 | 47% | **OK** |
| standard/average | Deck-Craft & Foils | **1.16×** | 100% | 75% | 42% | +25pt | — | 167→18498 (110.8×) | 39597/124622/312119 | 7.9 | 48% | **OK** |
| standard/average | Orchard Harvest | **1.07×** | 67% | 75% | 42% | -8pt | — | 79→39921 (505.3×) | 91515/360900/616770 | 5.3 | 47% | **SCALING_STARVED** |
| standard/average | Echo & Replays | **1.24×** | 100% | 92% | 75% | +8pt | — | 156→26456 (169.6×) | 121681/188681/379177 | 6.2 | 55% | **RUNAWAY_OP** |
| standard/average | Precision Crit | **1.10×** | 100% | 67% | 25% | +33pt | — | 69→21373 (309.8×) | 56653/106488/169392 | 8.2 | 45% | **SHOP_STARVED** |
| standard/average | Spot Power & Anvil | **1.08×** | 75% | 75% | 17% | 0pt | — | 67→17233 (257.2×) | 91588/170380/245846 | 8.5 | 47% | **OK** |
| standard/average | Links & Pinball Bounce | **1.20×** | 92% | 92% | 42% | 0pt | — | 83→21366 (257.4×) | 114298/156797/200385 | 7.4 | 48% | **OK** |
| standard/average | Economy & Coin Converters | **1.10×** | 83% | 75% | 67% | +8pt | — | 159→29721 (186.9×) | 66127/225034/826875 | 5.9 | 55% | **RUNAWAY_OP** |
| standard/average | Compact Board & Shield Fortress | **1.20×** | 100% | 75% | 50% | +25pt | — | 160→19478 (121.7×) | 76489/130514/190384 | 7.9 | 45% | **OK** |
| standard/fast | Lasers & Rainbows | **1.07×** | 92% | 100% | 83% | -8pt | 58% | 105→24830 (236.5×) | 107701/277772/857075 | 6.9 | 67% | **OK** |
| standard/fast | Explosions & Blast | **1.09×** | 100% | 100% | 92% | 0pt | — | 165→21481 (130.2×) | 116803/278990/420346 | 7.9 | 64% | **OK** |
| standard/fast | Fire & Oil Wildfire | **1.10×** | 100% | 100% | 92% | 0pt | 100% | 79→30337 (384.0×) | 140961/360786/656177 | 5.7 | 69% | **OK** |
| standard/fast | Lightning Bolts | **1.00×** | 75% | 100% | 75% | -25pt | 42% | 94→28146 (299.4×) | 205853/359937/966367 | 6.1 | 65% | **SCALING_STARVED** |
| standard/fast | Board Marks | **1.12×** | 100% | 100% | 92% | 0pt | — | 132→37311 (282.7×) | 170320/485716/727997 | 4.7 | 72% | **OK** |
| standard/fast | Piñata & Sticky | **1.10×** | 100% | 100% | 83% | 0pt | — | 128→38328 (299.4×) | 211441/387813/957065 | 5.9 | 67% | **OK** |
| standard/fast | Deck-Craft & Foils | **1.09×** | 100% | 100% | 92% | 0pt | — | 162→21709 (134.0×) | 121449/195968/523994 | 7.9 | 65% | **OK** |
| standard/fast | Orchard Harvest | **1.12×** | 100% | 100% | 92% | 0pt | — | 79→37658 (476.7×) | 179728/394913/867884 | 6.5 | 61% | **OK** |
| standard/fast | Echo & Replays | **1.09×** | 100% | 100% | 100% | 0pt | — | 125→21781 (174.3×) | 121605/224546/664738 | 7.2 | 69% | **OK** |
| standard/fast | Precision Crit | **1.06×** | 100% | 92% | 100% | +8pt | — | 63→21108 (335.1×) | 131285/230197/342612 | 8.1 | 64% | **OK** |
| standard/fast | Spot Power & Anvil | **1.05×** | 100% | 92% | 100% | +8pt | — | 69→17133 (248.3×) | 107041/242989/401979 | 9.7 | 60% | **OK** |
| standard/fast | Links & Pinball Bounce | **1.09×** | 100% | 100% | 83% | 0pt | — | 85→17861 (210.1×) | 91599/192354/480471 | 9.9 | 61% | **OK** |
| standard/fast | Economy & Coin Converters | **1.08×** | 100% | 100% | 100% | 0pt | — | 166→32632 (196.6×) | 217283/396993/933194 | 6.3 | 65% | **OK** |
| standard/fast | Compact Board & Shield Fortress | **1.10×** | 100% | 100% | 92% | 0pt | — | 162→17237 (106.4×) | 101788/167622/297831 | 9.2 | 60% | **OK** |
| challenging/slow | Lasers & Rainbows | **1.31×** | 67% | 58% | 17% | +9pt | 17% | 122→36156 (296.4×) | 79703/211112/399863 | 5.0 | 48% | **OK** |
| challenging/slow | Explosions & Blast | **1.32×** | 92% | 42% | 42% | +50pt | — | 191→25976 (136.0×) | 75460/162100/222634 | 6.3 | 43% | **OK** |
| challenging/slow | Fire & Oil Wildfire | **1.56×** | 92% | 92% | 17% | 0pt | 33% | 91→30906 (339.6×) | 104369/243556/413736 | 6.1 | 46% | **RUNAWAY_OP** |
| challenging/slow | Lightning Bolts | **1.00×** | 42% | 50% | 17% | -8pt | 0% | 74→38033 (514.0×) | 163394/272756/451282 | 5.3 | 50% | **OK** |
| challenging/slow | Board Marks | **1.60×** | 100% | 83% | 33% | +17pt | — | 126→25112 (199.3×) | 132374/176627/684784 | 6.5 | 50% | **RUNAWAY_OP** |
| challenging/slow | Piñata & Sticky | **1.25×** | 75% | 42% | 17% | +33pt | — | 138→32992 (239.1×) | 36293/193008/460781 | 5.1 | 45% | **OK** |
| challenging/slow | Deck-Craft & Foils | **1.28×** | 42% | 75% | 8% | -33pt | — | 154→26590 (172.7×) | 86481/154535/286001 | 6.6 | 47% | **OK** |
| challenging/slow | Orchard Harvest | **1.32×** | 83% | 50% | 17% | +33pt | — | 60→76130 (1268.8×) | 23527/328061/2057476 | 3.9 | 51% | **RUNAWAY_OP** |
| challenging/slow | Echo & Replays | **1.42×** | 75% | 67% | 33% | +8pt | — | 156→24611 (157.8×) | 53872/156768/330829 | 7.5 | 46% | **RUNAWAY_OP** |
| challenging/slow | Precision Crit | **1.38×** | 92% | 58% | 42% | +34pt | — | 60→22288 (371.5×) | 108435/156788/301168 | 8.3 | 41% | **OK** |
| challenging/slow | Spot Power & Anvil | **1.26×** | 50% | 75% | 8% | -25pt | — | 75→18906 (252.1×) | 42894/148058/209061 | 9.7 | 33% | **OK** |
| challenging/slow | Links & Pinball Bounce | **1.40×** | 100% | 33% | 0% | +67pt | — | 87→11500 (132.2×) | 22534/77843/229975 | 9.8 | 49% | **OK** |
| challenging/slow | Economy & Coin Converters | **1.31×** | 67% | 75% | 50% | -8pt | — | 158→46236 (292.6×) | 83871/298481/579003 | 5.5 | 50% | **OK** |
| challenging/slow | Compact Board & Shield Fortress | **1.44×** | 100% | 58% | 17% | +42pt | — | 165→24046 (145.7×) | 98837/154827/301413 | 8.2 | 37% | **RUNAWAY_OP** |
| challenging/average | Lasers & Rainbows | **1.15×** | 92% | 75% | 25% | +17pt | 33% | 127→32718 (257.6×) | 108635/220876/524138 | 6.9 | 52% | **OK** |
| challenging/average | Explosions & Blast | **1.00×** | 83% | 50% | 58% | +33pt | — | 183→26385 (144.2×) | 103447/153707/267334 | 6.6 | 42% | **OK** |
| challenging/average | Fire & Oil Wildfire | **1.22×** | 92% | 92% | 42% | 0pt | 50% | 76→47806 (629.0×) | 126305/283893/717778 | 5.7 | 58% | **OK** |
| challenging/average | Lightning Bolts | **1.12×** | 75% | 83% | 33% | -8pt | 0% | 67→43381 (647.5×) | 149474/459058/1198147 | 5.0 | 58% | **OK** |
| challenging/average | Board Marks | **1.13×** | 92% | 67% | 42% | +25pt | — | 129→31648 (245.3×) | 93066/188620/734580 | 6.6 | 49% | **OK** |
| challenging/average | Piñata & Sticky | **1.21×** | 92% | 75% | 75% | +17pt | — | 137→45928 (335.2×) | 138058/220003/648134 | 5.9 | 50% | **OK** |
| challenging/average | Deck-Craft & Foils | **1.06×** | 67% | 67% | 25% | 0pt | — | 158→21778 (137.8×) | 70035/165327/422426 | 7.9 | 47% | **OK** |
| challenging/average | Orchard Harvest | **1.00×** | 67% | 50% | 8% | +17pt | — | 63→83286 (1322.0×) | 269766/1833155/2215348 | 3.1 | 59% | **RUNAWAY_OP** |
| challenging/average | Echo & Replays | **1.17×** | 83% | 75% | 67% | +8pt | — | 139→32161 (231.4×) | 88370/248446/434605 | 6.4 | 54% | **OK** |
| challenging/average | Precision Crit | **1.11×** | 92% | 67% | 50% | +25pt | — | 62→22449 (362.1×) | 92836/181068/301681 | 8.6 | 49% | **OK** |
| challenging/average | Spot Power & Anvil | **1.03×** | 83% | 50% | 33% | +33pt | — | 74→16665 (225.2×) | 40808/141610/244256 | 11.1 | 37% | **OK** |
| challenging/average | Links & Pinball Bounce | **1.15×** | 83% | 83% | 0% | 0pt | — | 81→22885 (282.5×) | 123606/179094/457733 | 7.5 | 43% | **OK** |
| challenging/average | Economy & Coin Converters | **1.06×** | 67% | 75% | 33% | -8pt | — | 161→30776 (191.2×) | 43145/173319/553314 | 6.4 | 48% | **OK** |
| challenging/average | Compact Board & Shield Fortress | **1.11×** | 100% | 42% | 42% | +58pt | — | 166→22093 (133.1×) | 95730/179637/374431 | 8.5 | 49% | **SHOP_STARVED** |
| challenging/fast | Lasers & Rainbows | **1.03×** | 83% | 92% | 75% | -9pt | 58% | 129→30603 (237.2×) | 103271/297258/686767 | 8.5 | 64% | **OK** |
| challenging/fast | Explosions & Blast | **1.00×** | 75% | 92% | 75% | -17pt | — | 192→21554 (112.3×) | 167285/214476/393403 | 9.1 | 56% | **OK** |
| challenging/fast | Fire & Oil Wildfire | **1.11×** | 100% | 100% | 92% | 0pt | 75% | 79→25314 (320.4×) | 131100/280859/751678 | 7.9 | 62% | **OK** |
| challenging/fast | Lightning Bolts | **1.08×** | 92% | 100% | 33% | -8pt | 8% | 76→30672 (403.6×) | 167055/355688/664075 | 7.6 | 63% | **OK** |
| challenging/fast | Board Marks | **1.13×** | 100% | 100% | 100% | 0pt | — | 130→30185 (232.2×) | 163756/373644/626606 | 7.5 | 59% | **OK** |
| challenging/fast | Piñata & Sticky | **1.09×** | 100% | 92% | 100% | +8pt | — | 136→60522 (445.0×) | 315204/629828/1330064 | 5.1 | 64% | **OK** |
| challenging/fast | Deck-Craft & Foils | **1.10×** | 100% | 100% | 83% | 0pt | — | 160→23307 (145.7×) | 140879/269830/422116 | 10.3 | 61% | **OK** |
| challenging/fast | Orchard Harvest | **1.11×** | 100% | 100% | 83% | 0pt | — | 67→44244 (660.4×) | 265186/461812/1410108 | 5.3 | 68% | **OK** |
| challenging/fast | Echo & Replays | **1.10×** | 100% | 100% | 92% | 0pt | — | 182→30925 (169.9×) | 225900/411407/756927 | 6.7 | 67% | **OK** |
| challenging/fast | Precision Crit | **1.08×** | 100% | 92% | 92% | +8pt | — | 64→21713 (339.3×) | 98976/206750/412794 | 9.1 | 58% | **OK** |
| challenging/fast | Spot Power & Anvil | **1.06×** | 100% | 92% | 75% | +8pt | — | 73→16704 (228.8×) | 56854/193913/274704 | 10.6 | 52% | **OK** |
| challenging/fast | Links & Pinball Bounce | **1.09×** | 100% | 92% | 50% | +8pt | — | 84→23925 (284.8×) | 83035/222348/422431 | 8.9 | 62% | **OK** |
| challenging/fast | Economy & Coin Converters | **1.06×** | 100% | 83% | 83% | +17pt | — | 159→33853 (212.9×) | 195801/434230/1746143 | 6.5 | 66% | **OK** |
| challenging/fast | Compact Board & Shield Fortress | **1.12×** | 100% | 100% | 92% | 0pt | — | 166→29340 (176.8×) | 166359/250764/400003 | 7.6 | 61% | **OK** |
| big_brain/slow | Lasers & Rainbows | **1.13×** | 25% | 25% | 0% | 0pt | 25% | 231→28175 (122.0×) | 37889/121763/258256 | 4.7 | 32% | **OK** |
| big_brain/slow | Explosions & Blast | **1.18×** | 25% | 50% | 33% | -25pt | — | 334→57496 (172.1×) | 113945/201939/640988 | 3.8 | 45% | **RUNAWAY_OP** |
| big_brain/slow | Fire & Oil Wildfire | **1.41×** | 83% | 25% | 17% | +58pt | 33% | 137→29935 (218.5×) | 90528/153805/458807 | 7.2 | 41% | **RUNAWAY_OP** |
| big_brain/slow | Lightning Bolts | **1.19×** | 42% | 58% | 17% | -16pt | 0% | 140→36208 (258.6×) | 105083/235107/374751 | 7.9 | 48% | **OK** |
| big_brain/slow | Board Marks | **1.46×** | 92% | 33% | 8% | +59pt | — | 209→30764 (147.2×) | 59140/169385/269165 | 8.2 | 41% | **RUNAWAY_OP** |
| big_brain/slow | Piñata & Sticky | **1.23×** | 58% | 33% | 8% | +25pt | — | 271→42590 (157.2×) | 63650/267859/402967 | 6.6 | 37% | **OK** |
| big_brain/slow | Deck-Craft & Foils | **1.22×** | 58% | 25% | 0% | +33pt | — | 281→23448 (83.4×) | 89600/160490/234412 | 9.7 | 40% | **OK** |
| big_brain/slow | Orchard Harvest | **1.22×** | 58% | 33% | 0% | +25pt | — | 110→99846 (907.7×) | 21690/319550/675648 | 3.8 | 48% | **RUNAWAY_OP** |
| big_brain/slow | Echo & Replays | **1.52×** | 67% | 75% | 8% | -8pt | — | 247→43104 (174.5×) | 104613/220180/472483 | 7.2 | 45% | **RUNAWAY_OP** |
| big_brain/slow | Precision Crit | **1.31×** | 83% | 42% | 0% | +41pt | — | 101→30137 (298.4×) | 23261/137235/307339 | 7.2 | 29% | **OK** |
| big_brain/slow | Spot Power & Anvil | **1.00×** | 25% | 33% | 0% | -8pt | — | 123→21310 (173.3×) | 56993/101720/186762 | 11.3 | 32% | **OK** |
| big_brain/slow | Links & Pinball Bounce | **1.34×** | 58% | 42% | 25% | +16pt | — | 180→29067 (161.5×) | 94431/148187/312428 | 8.5 | 44% | **OK** |
| big_brain/slow | Economy & Coin Converters | **1.19×** | 42% | 58% | 25% | -16pt | — | 321→56334 (175.5×) | 130761/362541/447723 | 6.7 | 45% | **OK** |
| big_brain/slow | Compact Board & Shield Fortress | **1.47×** | 100% | 25% | 17% | +75pt | — | 331→25559 (77.2×) | 49778/136246/334841 | 8.0 | 36% | **RUNAWAY_OP** |
| big_brain/average | Lasers & Rainbows | **1.29×** | 67% | 33% | 8% | +34pt | 33% | 221→29934 (135.4×) | 56507/111993/652088 | 5.8 | 46% | **SHOP_STARVED** |
| big_brain/average | Explosions & Blast | **1.46×** | 58% | 83% | 33% | -25pt | — | 331→33571 (101.4×) | 62821/211017/421344 | 7.1 | 41% | **RUNAWAY_OP** |
| big_brain/average | Fire & Oil Wildfire | **1.57×** | 100% | 67% | 33% | +33pt | 17% | 145→50298 (346.9×) | 154890/274617/317807 | 5.6 | 54% | **RUNAWAY_OP** |
| big_brain/average | Lightning Bolts | **1.00×** | 50% | 25% | 8% | +25pt | 0% | 133→30796 (231.6×) | 156358/239185/312442 | 9.0 | 48% | **SHOP_STARVED** |
| big_brain/average | Board Marks | **1.53×** | 100% | 50% | 42% | +50pt | — | 229→43570 (190.3×) | 88551/226050/297135 | 6.5 | 44% | **RUNAWAY_OP** |
| big_brain/average | Piñata & Sticky | **1.26×** | 50% | 50% | 42% | 0pt | — | 268→31472 (117.4×) | 81293/188432/524128 | 8.3 | 39% | **OK** |
| big_brain/average | Deck-Craft & Foils | **1.50×** | 83% | 58% | 8% | +25pt | — | 298→24199 (81.2×) | 65827/183197/363080 | 10.0 | 40% | **RUNAWAY_OP** |
| big_brain/average | Orchard Harvest | **1.26×** | 58% | 50% | 17% | +8pt | — | 190→40830 (214.9×) | 226083/361084/1121694 | 6.4 | 42% | **OK** |
| big_brain/average | Echo & Replays | **1.53×** | 83% | 67% | 58% | +16pt | — | 259→31452 (121.4×) | 82980/247871/426694 | 8.7 | 49% | **RUNAWAY_OP** |
| big_brain/average | Precision Crit | **1.24×** | 100% | 17% | 33% | +83pt | — | 107→20094 (187.8×) | 53702/94790/271522 | 8.8 | 45% | **SHOP_STARVED** |
| big_brain/average | Spot Power & Anvil | **1.08×** | 17% | 42% | 0% | -25pt | — | 129→19809 (153.6×) | 30320/110304/309960 | 9.6 | 33% | **SCALING_STARVED** |
| big_brain/average | Links & Pinball Bounce | **1.56×** | 83% | 58% | 0% | +25pt | — | 163→24768 (151.9×) | 106712/164578/276449 | 9.1 | 44% | **RUNAWAY_OP** |
| big_brain/average | Economy & Coin Converters | **1.10×** | 58% | 25% | 25% | +33pt | — | 315→31853 (101.1×) | 40755/252142/475785 | 7.2 | 52% | **SHOP_STARVED** |
| big_brain/average | Compact Board & Shield Fortress | **1.46×** | 83% | 50% | 33% | +33pt | — | 332→23760 (71.6×) | 69442/148528/262326 | 9.5 | 43% | **RUNAWAY_OP** |
| big_brain/fast | Lasers & Rainbows | **1.00×** | 83% | 83% | 42% | 0pt | 50% | 233→24964 (107.1×) | 86091/260168/718666 | 10.4 | 58% | **OK** |
| big_brain/fast | Explosions & Blast | **1.04×** | 83% | 100% | 92% | -17pt | — | 342→29302 (85.7×) | 168955/268801/443707 | 11.2 | 57% | **OK** |
| big_brain/fast | Fire & Oil Wildfire | **1.09×** | 100% | 100% | 75% | 0pt | 83% | 138→29527 (214.0×) | 148708/242096/666792 | 9.1 | 60% | **OK** |
| big_brain/fast | Lightning Bolts | **1.04×** | 92% | 100% | 58% | -8pt | 33% | 131→31532 (240.7×) | 203381/338020/1109507 | 8.7 | 53% | **OK** |
| big_brain/fast | Board Marks | **1.07×** | 100% | 92% | 83% | +8pt | — | 206→56422 (273.9×) | 241457/453516/814351 | 6.9 | 64% | **OK** |
| big_brain/fast | Piñata & Sticky | **1.00×** | 100% | 67% | 83% | +33pt | — | 274→52468 (191.5×) | 124720/446120/1735893 | 5.6 | 59% | **OK** |
| big_brain/fast | Deck-Craft & Foils | **1.02×** | 100% | 75% | 83% | +25pt | — | 304→21323 (70.1×) | 135842/206839/453081 | 12.2 | 58% | **OK** |
| big_brain/fast | Orchard Harvest | **1.09×** | 100% | 92% | 92% | +8pt | — | 161→58009 (360.3×) | 343366/543180/5277558 | 5.4 | 60% | **OK** |
| big_brain/fast | Echo & Replays | **1.07×** | 100% | 92% | 92% | +8pt | — | 265→29438 (111.1×) | 137655/231349/534862 | 10.9 | 58% | **OK** |
| big_brain/fast | Precision Crit | **1.07×** | 100% | 92% | 75% | +8pt | — | 125→29256 (234.1×) | 121944/274949/595610 | 9.2 | 59% | **OK** |
| big_brain/fast | Spot Power & Anvil | **1.04×** | 92% | 92% | 67% | 0pt | — | 133→24031 (180.7×) | 139980/258668/390488 | 12.2 | 56% | **OK** |
| big_brain/fast | Links & Pinball Bounce | **1.07×** | 100% | 83% | 67% | +17pt | — | 170→25768 (151.6×) | 147570/311089/702256 | 10.9 | 54% | **OK** |
| big_brain/fast | Economy & Coin Converters | **1.06×** | 100% | 92% | 83% | +8pt | — | 316→51663 (163.5×) | 322630/460934/2330486 | 6.7 | 61% | **OK** |
| big_brain/fast | Compact Board & Shield Fortress | **1.09×** | 100% | 92% | 75% | +8pt | — | 338→22431 (66.4×) | 130626/248591/507913 | 12.0 | 57% | **OK** |

## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit

| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `bulwark-bash` + `aegis-nova` | Corgi | 1.02× | 1.00× | **1.05×** | 1.03× | 3.7 | OK |
| `living-mountain` + `omega-anvil` | Cairn Turtle | 0.97× | 1.02× | **1.01×** | 1.02× | 8.3 | OK |
| `midas-debt` + `golden-catalyst` | Axolotl | 1.02× | 0.99× | **1.02×** | 1.01× | 4.0 | OK |
| `flawless-crystal` + `silver-bullet` | Sly Fox | 1.00× | 1.01× | **1.02×** | 1.01× | 3.3 | RUNAWAY_PAIR |
| `midas-debt` + `powder-purse` | Axolotl | 1.02× | 1.01× | **1.03×** | 1.00× | 3.3 | RUNAWAY_PAIR |
| `high-tide` + `golden-catalyst` | Axolotl | 1.03× | 0.99× | **1.02×** | 1.00× | 4.7 | OK |
| `powder-purse` + `money-cannon` | Axolotl | 1.00× | 1.00× | **1.00×** | 1.00× | 7.3 | OK |
| `optic-focus` + `northern-lights` | Emperor Penguin | 1.01× | 1.01× | **1.02×** | 1.00× | 5.0 | OK |
| `bolt-surge` + `volt-purist` | Chill Capybara | 1.01× | 1.01× | **1.02×** | 1.00× | 4.3 | OK |
| `overheal-cannon` + `immortal-bloom` | Axolotl | 1.01× | 1.02× | **1.03×** | 1.00× | 5.3 | OK |
| `mark-dominion` + `chain-bounty` | Monkey | 1.03× | 1.01× | **1.04×** | 1.00× | 6.7 | OK |
| `candy-cannon` + `confetti-nova` | Corgi | 1.02× | 1.01× | **1.03×** | 1.00× | 4.0 | OK |
| `arc-conductor` + `storm-capacitor` | Chill Capybara | 0.98× | 0.99× | **0.97×** | 1.00× | 7.0 | OK |
| `midas-debt` + `money-cannon` | Plump Pig | 1.00× | 0.99× | **0.98×** | 0.99× | 3.3 | RUNAWAY_PAIR |
| `duplicator-mirror` + `golden-catalyst` | Axolotl | 0.99× | 1.01× | **0.99×** | 0.99× | 8.0 | OK |
| `glass-furnace` + `high-tide` | Axolotl | 1.00× | 1.04× | **1.00×** | 0.96× | 6.7 | OK |
| `pure-optics-rig` + `coin-beam` | Emperor Penguin | 1.05× | 1.03× | **1.04×** | 0.96× | 7.3 | OK |
| `gilded-ember` + `eternal-flame` | Ember Tiger | 0.99× | 1.03× | **0.85×** | 0.83× | 5.0 | OK |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **258s** (4.3m vs. v0.1.480 18.2m F5 loss!) · Sets: 33 · Peak Chain: **86110**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 3 | 14.1s | 77% | 238 | 640 | 290 |
| F2 | YES | 6 | 29.8s | 57% | 401 | 2400 | 490 |
| F3 | YES | 8 | 50.6s | 34% | 1179 | 9280 | 3939 |
| F4 | YES | 5 | 48.8s | 43% | 6283 | 30800 | 10219 |
| F5 | YES | 4 | 32.3s | 65% | 13902 | 54820 | 25167 |
| F6 | YES | 7 | 81.9s | 33% | 39537 | 275600 | 86110 |

## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **132s** · Sets: 23 · Peak Chain: **55150**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 1 | 2.2s | 96% | 378 | 290 | 378 |
| F2 | YES | 3 | 11.5s | 81% | 366 | 960 | 442 |
| F3 | YES | 4 | 30.5s | 56% | 988 | 3950 | 1301 |
| F4 | YES | 5 | 28.4s | 63% | 2321 | 11200 | 2841 |
| F5 | YES | 4 | 24.5s | 71% | 5674 | 21500 | 7163 |
| F6 | YES | 6 | 34.9s | 69% | 28938 | 148000 | 55150 |

## Wife PostHog Regression Probes (Cairn Turtle F6 · Sly Fox 3T · Orange Tabby 2-Heart)

| Probe | Hero | Seeds | Clears | Key Survival | Extra | Verdict |
|---|---|---|---:|---:|---|---|
| Cairn Turtle F6 (#68371/#91333 class · calibrated_human) | Cairn Turtle | 68371, 91333 (+4) | **5/6** (83%) | F5+ reach: 83% | s4=0: 1.8% · 1T/0H | **PASS** |
| Sly Fox 3T (#49104/#34904 class · calibrated_human) | Sly Fox | 49104, 34904 (+4) | **6/6** (100%) | F1–F4 3T survival: 100% | 0T/0H | **PASS** |
| Orange Tabby 2-Heart (#43864 class · <=2H Blood Shop) | Orange Tabby | 43864, 43865 (+4) | **4/6** (67%) | F3 survival: 100% | 2T/0H | **PASS** |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Aegis Ward | T2 | 1.93× | 1.33× | 1.31× | 1.01× | 0% | OK |
| Piñata | T2 | 1.92× | 1.95× | 2.08× | 1.07× | 0% | OK |
| Card Lasso | T2 | 1.88× | 1.63× | 2.00× | 1.23× | 0% | OK |
| Understudy | T3 | 1.87× | 1.21× | 1.51× | 1.25× | 0% | OK |
| Oil Canister | T1 | 1.82× | 1.60× | 1.69× | 1.05× | 0% | OK |
| Sniper Lens | T3 | 1.79× | 1.53× | 1.33× | 1.15× | 0% | OK |
| Proximity Mine | T2 | 1.77× | 1.59× | 1.68× | 1.05× | 0% | OK |
| Magnet | T1 | 1.72× | 1.56× | 1.49× | 1.04× | 0% | OK |
| Echo Stone | T3 | 1.72× | 1.34× | 1.71× | 1.28× | 0% | OK |
| Neat Freak | T1 | 1.70× | 1.29× | 1.42× | 1.11× | 0% | OK |
| Falling Tiles | T1 | 1.63× | 1.23× | 1.19× | 1.03× | 0% | OK |
| Rally Horn | T2 | 1.62× | 1.43× | 1.54× | 1.07× | 0% | OK |
| Bowling Ball | T2 | 1.62× | 1.65× | 1.36× | 1.21× | 0% | OK |
| Flint Spark | T1 | 1.59× | 1.50× | 1.73× | 1.16× | 0% | OK |
| Snowball | T1 | 1.59× | 1.38× | 1.56× | 1.13× | 0% | OK |
| Overvolt Coil | T3 | 1.58× | 1.46× | 1.47× | 1.01× | 0% | OK |
| Mirror Splitter | T1 | 1.55× | 1.63× | 1.46× | 1.11× | 0% | OK |
| Prismatic Ray | T2 | 1.55× | 1.53× | 1.44× | 1.06× | 0% | OK |
| Mirror Shard | T2 | 1.51× | 1.50× | 1.55× | 1.04× | 0% | OK |
| Bonsai Sapling | T2 | 1.50× | 1.10× | 1.21× | 1.10× | 0% | OK |
| Trash Compactor | T2 | 1.49× | 1.48× | 1.66× | 1.12× | 0% | OK |
| Twin Seed | T2 | 1.48× | 1.43× | 1.72× | 1.21× | 0% | OK |
| Greedy Chest | T2 | 1.46× | 2.18× | 2.08× | 1.05× | 0% | OK |
| Golden Goose | T2 | 1.39× | 1.49× | 1.48× | 1.01× | 0% | OK |
| War Drum | T1 | 1.35× | 1.81× | 1.66× | 1.09× | 0% | OK |
| Prism Compass | T3 | 1.35× | 2.59× | 3.10× | 1.20× | 0% | OK |
| Clone Mirror | T2 | 1.34× | 1.87× | 1.92× | 1.03× | 0% | OK |
| World Brush | T3 | 1.34× | 1.34× | 1.57× | 1.17× | 0% | OK |
| Paint Roller | T1 | 1.32× | 1.24× | 1.08× | 1.15× | 0% | OK |
| Link Stone | T1 | 1.24× | 1.63× | 1.59× | 1.03× | 0% | OK |
| Blast Powder | T1 | 1.21× | 1.69× | 1.71× | 1.01× | 0% | OK |
| Wild Card | T2 | 1.19× | 1.30× | 1.22× | 1.07× | 0% | OK |
| Chaos Shard | T2 | 1.17× | 1.16× | 1.39× | 1.20× | 0% | OK |
| Field Stone | T1 | 1.16× | 1.47× | 1.57× | 1.07× | 0% | OK |
| Crossbow Sight | T2 | 1.01× | 1.61× | 2.00× | 1.24× | 0% | OK |
| Keen Dagger | T1 | 1.00× | 1.24× | 1.15× | 1.08× | 0% | OK |

## Phase-1 Iconic Cross-Unions (30 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.05× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.29× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.29× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.46× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 1.13× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.37× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.37× | OK |
| Streamer Piñata | pinata + link-stone | 1.18× | OK |
| Sonic Boom | echo-stone + war-drum | 1.19× | OK |
| Mural Master | paint-roller + world-brush | 1.23× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.15× | OK |
| Bounty Corral | card-lasso + magnet | 1.23× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.17× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.40× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.27× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.22× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.26× | OK |
| Twin Joker | wild-card + understudy | 1.24× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.11× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.25× | OK |
| Woven Grid | neat-freak + link-stone | 1.10× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.20× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.25× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.02× | OK |
| Storm Magnet | magnet + overvolt-coil | 1.14× | OK |
| Confetti Keg | pinata + blast-powder | 1.22× | OK |
| Voltaic Tether | rally-horn + link-stone | 1.09× | OK |
| Pinball Tether | chaos-shard + link-stone | 1.23× | OK |
| Iron Press | trash-compactor + aegis-ward | 1.67× | OK |
| Fiesta Mural | pinata + world-brush | 1.25× | OK |

## Flagged Relics (0 / 127)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|

## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (300 trials · 25 findings)

| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon) | 100% | 6.0 | 73% | 33% | 592434 | 7.7 | OK |
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 3.7 | 76% | 67% | 434349 | 8.0 | Boss blowout (3.67 avg Sets < 4, 76% clock left) |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 6.7 | 74% | 50% | 295066 | 8.0 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 100% | 3.8 | 81% | 83% | 750115 | 8.0 | Boss blowout (3.83 avg Sets < 4, 81% clock left) |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 5.3 | 74% | 50% | 1045267 | 7.0 | OK |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 100% | 6.2 | 69% | 33% | 769840 | 8.0 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 4.3 | 82% | 67% | 758922 | 8.0 | Boss clock blowout (82% clock left in 4.33 Sets) |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas) | 100% | 2.8 | 82% | 100% | 1332400 | 8.0 | Boss blowout (2.83 avg Sets < 4, 82% clock left) |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 4.7 | 84% | 100% | 224261 | 7.2 | Boss clock blowout (84% clock left in 4.67 Sets) |
| Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless) | 100% | 4.2 | 91% | 100% | 628117 | 8.0 | Boss clock blowout (91% clock left in 4.17 Sets) |
| Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace) | 100% | 4.8 | 69% | 33% | 399029 | 8.0 | OK |
| Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin) | 100% | 6.5 | 62% | 17% | 514980 | 7.7 | OK |
| Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance) | 100% | 6.5 | 71% | 33% | 1263515 | 8.0 | OK |
| Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip) | 100% | 4.5 | 84% | 100% | 762411 | 8.0 | Boss clock blowout (84% clock left in 4.5 Sets) |
| Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst) | 100% | 6.7 | 68% | 33% | 1028187 | 8.0 | OK |
| Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Polar Opposites) | 100% | 6.0 | 72% | 33% | 312417 | 8.0 | OK |
| Mark Storm (Monkey + Magnet + Mark Spread + Mark Dominion + Chain Bounty) | 100% | 6.3 | 68% | 50% | 286237 | 8.0 | OK |
| Sticky Confetti Bomb (Corgi + Pinata + Double-Dip Sap + Candy Cannon + Confetti Nova) | 100% | 3.8 | 82% | 100% | 2947622 | 8.0 | Boss blowout (3.83 avg Sets < 4, 82% clock left) |
| Tiny Board Fortress (Panda + Aegis Ward + Pressure Cooker + Bulwark Bash + Aegis Nova) | 100% | 3.2 | 84% | 83% | 291834 | 7.8 | Boss blowout (3.17 avg Sets < 4, 84% clock left) |
| Pinball Tether (Platypus + Chaos Shard + Super Ball + Kinetic Coil + Web Conductor) | 100% | 6.8 | 60% | 17% | 416164 | 8.0 | OK |
| Storm Capacitor (Capybara + Overvolt + Static Mint + Arc Conductor + Storm Capacitor) | 100% | 5.7 | 75% | 50% | 570004 | 7.7 | OK |
