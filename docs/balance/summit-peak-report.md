# Summit Peak 7-Pillar Balance Report (standard)

Generated: 2026-12-30T16:56:11.164Z · Seed Offset: 0 · Total Simulated Climbs: **6622**

## Executive Health Scorecard: **59 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration & Habit Realism | 10 / 10 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 8 / 15 |
| 3. Difficulty × Pace Curve & Multi-Path Parity | 15 / 15 |
| 4. 15-Hero Parity | 10 / 15 |
| 5. 14-Archetype Parity & Shop Reachability (Gates B + C) | 6 / 20 |
| 6. 36-Weapon, 72-Evo Branch & Union Craft | 6 / 15 |
| 7. Relic Honesty (124), Pacing & Red-Team | 4 / 10 |

### Hard Failures
- **FAIL:** Hero Parity (calibrated_human Std): spread 29.1pp > 22pp (Sleepy Sloth 96% vs Sly Fox 67%).

### Tuning Outliers to Address Next
- Red-Team pacing alert [axolotl-econ-echo-blast]: Boss clock blowout (84% clock left in 4.75 Sets)
- Red-Team pacing alert [crit-overdrive]: Boss clock blowout (84% clock left in 4.25 Sets)
- Red-Team pacing alert [overheal-fortress]: Boss clock blowout (84% clock left in 4.25 Sets)
- Red-Team pacing alert [pure-laser-penguin]: Boss blowout (3.25 avg Sets < 4, 84% clock left)
- Red-Team pacing alert [pig-coin-looper]: Boss blowout (3 avg Sets < 4, 83% clock left)
- Red-Team pacing alert [fox-blitz-echo]: Boss blowout (3.75 avg Sets < 4, 85% clock left)
- Red-Team pacing alert [raccoon-9slot-luck]: Boss clock blowout (85% clock left in 4 Sets)
- Red-Team pacing alert [tiny-board-fortress]: Boss blowout (2.75 avg Sets < 4, 83% clock left)
- Combo Hunter blowout [Plump Pig + sniper-lens + laser-mint/chain-reaction/kinetic-coil]: Floor-6 Boss <=2-Set blowout (2 matches, 94% clock left!)
- Combo Hunter blowout [Sly Fox + greedy-chest + top-banana/blood-pact/omega-anvil]: Floor-6 Boss <=2-Set blowout (2 matches, 92% clock left!)
- Combo Hunter blowout [Plump Pig + bowling-ball + laser-mint/chain-reaction/static-mint]: Floor-6 Boss <=2-Set blowout (2 matches, 89% clock left!)
- Combo Hunter blowout [Plump Pig + sniper-lens + laser-mint/chain-reaction/miracle-fertilizer]: Floor-6 Boss <=2-Set blowout (2 matches, 97% clock left!)
- Combo Hunter blowout [Axolotl + greedy-chest + web-conductor/chameleon-crown/heavy-purse]: Floor-6 Boss <=2-Set blowout (2 matches, 79% clock left!)
- Gate C SCALING_STARVED [economy_coins]: Ceiling 63%, Pivot 63%, Slope 186.35×.
- Gate C SCALING_STARVED [compact_shields]: Ceiling 63%, Pivot 50%, Slope 104.39×.
- Gate C SHOP_STARVED [orchard]: Ceiling 75% vs Pivot 25% (gap +25pt).
- Gate C RUNAWAY_OP [lasers]: power=1.29×, Boss=5.7 Sets, Blowout=47%.
- Gate C RUNAWAY_OP [fire]: power=1.30×, Boss=6.2 Sets, Blowout=26%.
- Gate C RUNAWAY_OP [bolts]: power=1.23×, Boss=5.4 Sets, Blowout=28%.
- Gate C RUNAWAY_OP [echo]: power=1.33×, Boss=6.4 Sets, Blowout=27%.
- Experience Pacing: Standard F3 too easy (59% clock left vs 15–42% target, 28% blowouts, 4.7 avg Sets).
- Synergy Epistasis runaway: midas-debt + money-cannon on Plump Pig (pairLift=1.07×, epistasis=1.11×, F6=3 Sets).
- Pillar 2 Hero share 40.8% outside 20–35% target band.
- Pillar 2 Relics+Deck share 24.6% outside 25–40% target band.
- Pillar 4 Honest Hero Parity spread 29.1pp (top=Sleepy Sloth 96%, bottom=Sly Fox 67%).

## Pillar 1 — Multi-Persona PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 5.6% / 10% cap · CalHuman Mistake Rate: 7.6% · Hint Rate: 3.8%)

| Human Persona | 2T Sim / Target (Drift) | 3T Sim / Target (Drift) | 4T Sim / Target (Drift) | Max Drift | Verdict |
|---|---|---|---|---:|---|
| `calibrated_human` | 4150ms / 4188ms (0.9%) | 5530ms / 5500ms (0.5%) | 8026ms / 8438ms (4.9%) | **4.9%** | PASS |
| `zero_reroll_casual` | 4150ms / 4188ms (0.9%) | 5729ms / 5500ms (4.2%) | 8073ms / 8438ms (4.3%) | **4.3%** | PASS |
| `slow_accurate` | 4627ms / 4900ms (5.6%) | 6246ms / 6450ms (3.2%) | 9405ms / 9700ms (3%) | **5.6%** | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **45** · Single Relic Dominance: **money-cannon (1.4%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **40.8%** | 20% – 35% | 1.7% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **34.6%** | 30% – 45% | 83.4% | PASS |
| Relics, Deck & Board Forge | **24.6%** | 25% – 40% | 7.1% (Base 7.8%) | OUTSIDE |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 7pt** (Cap <= 12pt) · Chal 13pt · BB 13pt · BlindSoup Std: **11%** (<25% cap) · ZeroReroll Unspent Coins: **15.2%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 45 | **73%** | 75–94% | 5.4 | 511577 | 34.1s | 4.6% | 1.0 | 2.9 | 1.0 | TUNE |
| standard | Dual2Bot | 45 | **71%** | 75–94% | 5.3 | 24189 | 35.4s | 2.6% | 0.9 | 2.8 | 1.1 | TUNE |
| standard | LooperBot | 45 | **78%** | 75–94% | 5.4 | 30857 | 35.6s | 3.5% | 0.9 | 3.4 | 1.1 | PASS |
| standard | VeteranEconBot | 45 | **98%** | 88–100% | 5.9 | 29203 | 21.6s | 3% | 0.0 | 3.1 | 1.1 | PASS |
| standard | ZeroRerollHumanBot | 45 | **64%** | 60–85% | 5.3 | 21257 | 38.8s | 15.2% | 1.4 | 2.5 | 1.2 | PASS |
| standard | BlindSoupBot | 45 | **11%** | 0–18% | 3.4 | 11531 | 47.4s | 37% | 2.4 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 30 | **70%** | 55–74% | 5.4 | 35451 | 36.1s | 2.7% | 1.0 | 3.3 | 0.9 | PASS |
| challenging | Dual2Bot | 30 | **83%** | 55–74% | 5.5 | 38573 | 35.4s | 3.8% | 0.9 | 3.0 | 1.0 | TUNE |
| challenging | LooperBot | 30 | **70%** | 55–74% | 5.1 | 43511 | 32.1s | 3.6% | 0.8 | 3.0 | 0.9 | PASS |
| challenging | VeteranEconBot | 30 | **100%** | 70–92% | 6.0 | 35289 | 22.7s | 3.4% | 0.0 | 3.6 | 1.1 | TUNE |
| challenging | ZeroRerollHumanBot | 30 | **67%** | 35–60% | 5.1 | 26158 | 37.6s | 11.7% | 1.1 | 2.3 | 1.0 | TUNE |
| challenging | BlindSoupBot | 30 | **17%** | 0–8% | 3.3 | 17923 | 47.4s | 40.3% | 2.5 | 0.0 | 0.0 | TUNE |
| big_brain | Pure1Bot | 30 | **53%** | 40–62% | 5.2 | 28576 | 46.9s | 3.1% | 1.8 | 2.6 | 0.6 | PASS |
| big_brain | Dual2Bot | 30 | **47%** | 40–62% | 5.1 | 29151 | 47.4s | 3.4% | 2.1 | 2.6 | 0.7 | PASS |
| big_brain | LooperBot | 30 | **60%** | 40–62% | 5.4 | 28708 | 47.9s | 2.4% | 1.9 | 2.8 | 0.6 | PASS |
| big_brain | VeteranEconBot | 30 | **100%** | 55–82% | 6.0 | 47711 | 29.2s | 2.3% | 0.1 | 3.0 | 1.0 | TUNE |
| big_brain | ZeroRerollHumanBot | 30 | **50%** | 20–45% | 5.2 | 40991 | 50.4s | 10.6% | 2.3 | 2.8 | 0.9 | TUNE |
| big_brain | BlindSoupBot | 30 | **10%** | 0–4% | 3.1 | 20410 | 55.1s | 38.4% | 2.8 | 0.0 | 0.0 | TUNE |

## Honest 15-Hero Parity Matrix (REAL Clear % · Independent Seeds: 24 Std / 12 Chal / 12 BB per Hero)

Calibrated Human Std Spread: **29.1pp** (Sleepy Sloth **96%** vs Sly Fox **67%**) · Chal Spread: **41.7pp** · BB Spread: **50pp** · Orange Tabby Sane (<=3H) **88%** vs Aggressive (<=7H) **100%** · Gate: **FAIL**

| Rank | Hero | CalHuman Std (Wilson 95% CI) | Slow Std | ZeroRR Std | Chal % | BB % | F1–F6 Deaths (Std) | Timeout/Heart | Hints@Loss | Status |
|---:|---|---|---:|---:|---:|---:|---|---|---:|---|
| 1 | Sleepy Sloth | **96%** [80–99%] | 92% | 100% | 83% | 75% | F1:0 F2:0 F3:0 F4:0 F5:0 F6:1 | 1T / 0H (100% T) | 0.0 | **OK** |
| 2 | Emperor Penguin | **96%** [80–99%] | 83% | 100% | 67% | 83% | F1:0 F2:0 F3:0 F4:0 F5:1 F6:0 | 1T / 0H (100% T) | 3.0 | **OK** |
| 3 | Corgi | **92%** [74–98%] | 83% | 83% | 83% | 58% | F1:0 F2:0 F3:0 F4:0 F5:0 F6:2 | 2T / 0H (100% T) | 3.0 | **OK** |
| 4 | Orange Tabby | **88%** [69–96%] | 83% | 75% | 83% | 75% | F1:0 F2:0 F3:0 F4:0 F5:1 F6:2 | 3T / 0H (100% T) | 2.0 | **OK** |
| 5 | Crafty Platypus | **79%** [60–91%] | 83% | 67% | 92% | 83% | F1:0 F2:0 F3:1 F4:1 F5:1 F6:2 | 5T / 0H (100% T) | 2.4 | **OK** |
| 6 | Cairn Turtle | **88%** [69–96%] | 100% | 92% | 58% | 50% | F1:1 F2:0 F3:1 F4:0 F5:0 F6:1 | 2T / 1H (67% T) | 2.3 | **OK** |
| 7 | Chill Capybara | **83%** [64–93%] | 67% | 75% | 92% | 42% | F1:1 F2:1 F3:0 F4:1 F5:1 F6:0 | 4T / 0H (100% T) | 2.0 | **OK** |
| 8 | Ember Tiger | **88%** [69–96%] | 67% | 92% | 50% | 67% | F1:1 F2:0 F3:0 F4:0 F5:1 F6:1 | 3T / 0H (100% T) | 2.3 | **OK** |
| 9 | Axolotl | **88%** [69–96%] | 58% | 75% | 67% | 50% | F1:0 F2:0 F3:0 F4:0 F5:2 F6:1 | 3T / 0H (100% T) | 2.0 | **OK** |
| 10 | Panda | **75%** [55–88%] | 83% | 58% | 83% | 50% | F1:0 F2:0 F3:1 F4:0 F5:3 F6:2 | 5T / 1H (83% T) | 2.0 | **OK** |
| 11 | Plump Pig | **83%** [64–93%] | 50% | 58% | 67% | 83% | F1:0 F2:0 F3:2 F4:1 F5:1 F6:0 | 4T / 0H (100% T) | 2.0 | **OK** |
| 12 | Bandit Raccoon | **88%** [69–96%] | 50% | 42% | 75% | 75% | F1:0 F2:0 F3:0 F4:1 F5:0 F6:2 | 2T / 1H (67% T) | 3.0 | **OK** |
| 13 | Monkey | **71%** [51–85%] | 58% | 67% | 83% | 67% | F1:0 F2:0 F3:1 F4:0 F5:4 F6:2 | 7T / 0H (100% T) | 2.3 | **OK** |
| 14 | March Hare | **71%** [51–85%] | 75% | 92% | 67% | 33% | F1:1 F2:0 F3:2 F4:1 F5:2 F6:1 | 7T / 0H (100% T) | 2.1 | **OK** |
| 15 | Sly Fox | **67%** [47–82%] | 42% | 92% | 67% | 33% | F1:0 F2:0 F3:1 F4:2 F5:2 F6:3 | 8T / 0H (100% T) | 1.9 | **OK** |

## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)

| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| standard | F1 | 100% | 2.5 (1) | 14.1s | 216 | **74%** | 60% | 4% | OK | 259 |
| standard | F2 | 99% | 3.4 (1) | 18.8s | 436 | **72%** | 30% | 6% | TUNE | 556 |
| standard | F3 | 98% | 4.7 (2) | 30s | 958 | **59%** | 28% | 11% | TUNE | 1557 |
| standard | F4 | 90% | 5.6 (2) | 43.3s | 2359 | **51%** | 21% | 20% | OK | 3781 |
| standard | F5 | 94% | 6.7 (1) | 46.2s | 4401 | **51%** | 18% | 22% | OK | 7502 |
| standard | F6 | 91% | 7.6 (2) | 64.9s | 186002 | **51%** | 13% | 29% | OK | 1969834 |
| challenging | F1 | 100% | 3.1 (1) | 16.6s | 192 | **70%** | 50% | 0% | OK | 249 |
| challenging | F2 | 100% | 3.8 (2) | 20.3s | 439 | **69%** | 14% | 3% | OK | 629 |
| challenging | F3 | 93% | 5.0 (2) | 33.5s | 1054 | **57%** | 26% | 10% | TUNE | 1939 |
| challenging | F4 | 93% | 6.2 (2) | 40.3s | 2511 | **54%** | 21% | 23% | OK | 4403 |
| challenging | F5 | 92% | 6.5 (1) | 45.4s | 5426 | **54%** | 28% | 19% | OK | 9830 |
| challenging | F6 | 93% | 7.3 (2) | 57.9s | 39041 | **56%** | 31% | 19% | OK | 96029 |
| big_brain | F1 | 100% | 3.1 (1) | 22.5s | 360 | **64%** | 40% | 7% | OK | 461 |
| big_brain | F2 | 100% | 4.3 (2) | 29.4s | 752 | **60%** | 13% | 12% | OK | 1071 |
| big_brain | F3 | 97% | 4.9 (2) | 40.4s | 2191 | **53%** | 28% | 21% | OK | 4708 |
| big_brain | F4 | 92% | 4.8 (2) | 50.4s | 7075 | **49%** | 10% | 16% | OK | 11324 |
| big_brain | F5 | 95% | 5.9 (2) | 54.9s | 11952 | **47%** | 17% | 29% | OK | 18943 |
| big_brain | F6 | 63% | 9.6 (5) | 95.4s | 28812 | **38%** | 0% | 42% | OK | 60252 |

## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)

| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| standard | Calibrated Human (Median) | 360 | **83%** | 5.6 | **56%** | 7.3 | 33.7s | 24% | 16% |
| standard | Veteran Expert (Nathan Pace) | 30 | **100%** | 6.0 | **74%** | 6.3 | 19.7s | 64% | 2% |
| standard | Slow & Careful (Casual) | 180 | **72%** | 5.3 | **52%** | 6.9 | 36.8s | 20% | 20% |
| standard | Fast & Sloppy (High Mistakes) | 30 | **100%** | 6.0 | **72%** | 7.7 | 20.7s | 54% | 7% |
| standard | Zero-Reroll Casual | 180 | **78%** | 5.5 | **54%** | 8.3 | 35.9s | 22% | 18% |
| challenging | Calibrated Human (Median) | 180 | **74%** | 5.3 | **52%** | 7.2 | 36.9s | 20% | 20% |
| challenging | Veteran Expert (Nathan Pace) | 30 | **100%** | 6.0 | **68%** | 7.7 | 23.3s | 48% | 5% |
| challenging | Slow & Careful (Casual) | 90 | **62%** | 4.9 | **48%** | 7.3 | 39.5s | 18% | 27% |
| challenging | Fast & Sloppy (High Mistakes) | 30 | **97%** | 6.0 | **66%** | 8.3 | 25.6s | 36% | 6% |
| challenging | Zero-Reroll Casual | 90 | **66%** | 5.2 | **46%** | 9.5 | 41.5s | 12% | 24% |
| big_brain | Calibrated Human (Median) | 180 | **62%** | 5.2 | **50%** | 8.3 | 44.3s | 20% | 22% |
| big_brain | Veteran Expert (Nathan Pace) | 30 | **87%** | 5.8 | **63%** | 10.0 | 31.9s | 36% | 7% |
| big_brain | Slow & Careful (Casual) | 90 | **51%** | 4.8 | **46%** | 7.9 | 47.6s | 13% | 30% |
| big_brain | Fast & Sloppy (High Mistakes) | 30 | **73%** | 5.6 | **62%** | 10.9 | 32s | 33% | 12% |
| big_brain | Zero-Reroll Casual | 90 | **46%** | 4.8 | **46%** | 8.8 | 48.4s | 16% | 28% |

## Gate B — Monte-Carlo Shop Reachability (300 climbs/cell · Verdict: **PASS**)

Shop-2 Blackout: **0%** (avg **1.3** non-sig relics) · Full-Belt Buy & Fuse: Panda **50%**, 6-Slot **31%** · Non-Coin Coin-Relic Share: **24%**

| Archetype | Cohort | RR | P(>=1 by S3) | P(>=2 in 5S) | Whiff % | Avg Seen | S2 Non-Sig | Verdict |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Lasers & Rainbows | Emperor Penguin | 1 | 99% | 98% | **0%** | 3.9 | 1.3 (0% bo) | PASS |
| Lasers & Rainbows | Neutral Pivot | 1 | 97% | 92% | **1%** | 3.4 | 2.1 (0% bo) | PASS |
| Explosions & Blast | Panda | 1 | 98% | 94% | **0%** | 3.2 | 1.6 (0% bo) | PASS |
| Explosions & Blast | Neutral Pivot | 1 | 92% | 88% | **3%** | 2.9 | 2.1 (0% bo) | PASS |
| Fire & Oil Wildfire | Ember Tiger | 1 | 94% | 92% | **1%** | 3 | 1.3 (0% bo) | PASS |
| Fire & Oil Wildfire | Neutral Pivot | 1 | 97% | 92% | **1%** | 3.1 | 2 (0% bo) | PASS |
| Lightning Bolts | Chill Capybara | 1 | 99% | 98% | **0%** | 4.1 | 1.3 (0% bo) | PASS |
| Lightning Bolts | Neutral Pivot | 1 | 100% | 99% | **0%** | 4.4 | 2.1 (0% bo) | PASS |
| Board Marks | Monkey | 1 | 96% | 92% | **0%** | 3.1 | 1.3 (0% bo) | PASS |
| Board Marks | Neutral Pivot | 1 | 98% | 96% | **1%** | 3.7 | 2.1 (0% bo) | PASS |
| Piñata & Sticky | Corgi | 1 | 89% | 87% | **2%** | 2.9 | 1.3 (0% bo) | PASS |
| Piñata & Sticky | Neutral Pivot | 1 | 91% | 90% | **1%** | 3 | 2 (0% bo) | PASS |
| Deck-Craft & Foils | Corgi | 1 | 92% | 89% | **2%** | 3.1 | 1.3 (0% bo) | PASS |
| Deck-Craft & Foils | Neutral Pivot | 1 | 97% | 96% | **0%** | 3.8 | 1.8 (0% bo) | PASS |
| Orchard Harvest | Plump Pig | 1 | 62% | 62% | **12%** | 2 | 1.3 (0% bo) | TUNE |
| Orchard Harvest | Neutral Pivot | 1 | 58% | 50% | **16%** | 1.6 | 1.7 (0% bo) | TUNE |
| Echo & Replays | Axolotl | 1 | 83% | 89% | **2%** | 3.1 | 1.3 (0% bo) | TUNE |
| Echo & Replays | Neutral Pivot | 1 | 75% | 77% | **5%** | 2.5 | 2.1 (0% bo) | PASS |
| Precision Crit | March Hare | 1 | 95% | 95% | **0%** | 3.6 | 1.3 (0% bo) | PASS |
| Precision Crit | Neutral Pivot | 1 | 100% | 98% | **0%** | 3.8 | 2 (0% bo) | PASS |
| Spot Power & Anvil | Cairn Turtle | 1 | 79% | 77% | **5%** | 2.4 | 1.3 (0% bo) | TUNE |
| Spot Power & Anvil | Neutral Pivot | 1 | 81% | 81% | **3%** | 2.5 | 2.2 (0% bo) | PASS |
| Links & Pinball Bounce | Orange Tabby | 1 | 87% | 69% | **4%** | 2.2 | 1.2 (0% bo) | TUNE |
| Links & Pinball Bounce | Neutral Pivot | 1 | 100% | 100% | **0%** | 4.6 | 2.2 (0% bo) | PASS |
| Economy & Coin Converters | Plump Pig | 1 | 96% | 97% | **0%** | 4.3 | 1.3 (0% bo) | PASS |
| Economy & Coin Converters | Neutral Pivot | 1 | 94% | 96% | **0%** | 4 | 2 (0% bo) | PASS |
| Compact Board & Shield Fortress | Corgi | 1 | 77% | 66% | **6%** | 2.1 | 1.3 (0% bo) | TUNE |
| Compact Board & Shield Fortress | Neutral Pivot | 1 | 97% | 95% | **1%** | 3.4 | 2 (0% bo) | PASS |

### T3/T4 Craft Sight Rates (5 Shops, 1 rr/shop)

| Craft | Tier | Sight % (1rr) | Avg Seen/Run | Verdict |
|---|---:|---:|---:|---|
| 2 Trait Wilds (`craft-wild-2`) | T3 | **19%** | 0.21 | PASS |
| Prism Stamp ×3 (`craft-prism-3`) | T3 | **22%** | 0.24 | PASS |
| Mirror Stamp ×3 (`craft-mirror-3`) | T3 | **19%** | 0.21 | PASS |
| Time Crystal ×3 (`craft-time-3`) | T3 | **24%** | 0.27 | PASS |
| Retrigger Pack (`craft-retrigger`) | T4 | **36%** | 0.43 | PASS |
| Echo Well (`craft-echo-well`) | T3 | **24%** | 0.28 | PASS |

## Gate C — 14-Archetype Paired Ceiling vs Natural-Shop Matrix

| Diff / Pace | Archetype | Power | Ceil % | Native % | Pivot % | Gap | Unanch % | F1→F6 Slope | F6 DPM (p10/p50/p90) | Boss Sets | Clock % | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---|
| standard/average | Lasers & Rainbows | **1.29×** | 75% | 100% | 38% | -25pt | 63% | 106→29964 (282.7×) | 82163/217829/468155 | 5.7 | 64% | **RUNAWAY_OP** |
| standard/average | Explosions & Blast | **1.27×** | 88% | 88% | 75% | 0pt | — | 168→28630 (170.4×) | 105078/188947/273129 | 5.5 | 49% | **OK** |
| standard/average | Fire & Oil Wildfire | **1.30×** | 100% | 75% | 88% | +25pt | 75% | 78→24505 (314.2×) | 66573/139365/307606 | 6.2 | 51% | **RUNAWAY_OP** |
| standard/average | Lightning Bolts | **1.23×** | 88% | 88% | 25% | 0pt | 0% | 80→38094 (476.2×) | 159312/389427/1584599 | 5.4 | 62% | **RUNAWAY_OP** |
| standard/average | Board Marks | **1.32×** | 100% | 88% | 50% | +12pt | — | 134→32668 (243.8×) | 70341/199995/413981 | 5.9 | 53% | **OK** |
| standard/average | Piñata & Sticky | **1.30×** | 100% | 75% | 50% | +25pt | — | 113→27272 (241.3×) | 126815/197667/321080 | 6.5 | 52% | **OK** |
| standard/average | Deck-Craft & Foils | **1.28×** | 100% | 75% | 50% | +25pt | — | 160→17137 (107.1×) | 70727/154511/230859 | 7.5 | 51% | **OK** |
| standard/average | Orchard Harvest | **1.03×** | 75% | 50% | 25% | +25pt | — | 98→33063 (337.4×) | 72989/214237/293471 | 4.5 | 53% | **SHOP_STARVED** |
| standard/average | Echo & Replays | **1.33×** | 88% | 100% | 75% | -12pt | — | 147→28516 (194.0×) | 96900/196035/478384 | 6.4 | 59% | **RUNAWAY_OP** |
| standard/average | Precision Crit | **1.16×** | 88% | 75% | 50% | +13pt | — | 73→20340 (278.6×) | 72035/143447/237693 | 7.0 | 53% | **OK** |
| standard/average | Spot Power & Anvil | **1.18×** | 75% | 88% | 38% | -13pt | — | 68→16131 (237.2×) | 88596/126897/224465 | 9.7 | 44% | **OK** |
| standard/average | Links & Pinball Bounce | **1.20×** | 88% | 75% | 13% | +13pt | — | 81→17378 (214.5×) | 77647/124626/401372 | 7.6 | 53% | **OK** |
| standard/average | Economy & Coin Converters | **1.00×** | 63% | 50% | 63% | +13pt | — | 157→29257 (186.3×) | 170384/227524/558326 | 5.3 | 57% | **SCALING_STARVED** |
| standard/average | Compact Board & Shield Fortress | **1.07×** | 63% | 50% | 50% | +13pt | — | 157→16390 (104.4×) | 54877/118503/228269 | 7.9 | 46% | **SCALING_STARVED** |
| standard/slow | Lasers & Rainbows | **1.20×** | 75% | 88% | 13% | -13pt | 50% | 106→20796 (196.2×) | 28502/201392/299048 | 5.6 | 60% | **OK** |
| standard/slow | Explosions & Blast | **1.07×** | 75% | 75% | 25% | 0pt | — | 156→22292 (142.9×) | 74748/133357/241010 | 6.3 | 39% | **OK** |
| standard/slow | Fire & Oil Wildfire | **1.16×** | 88% | 88% | 63% | 0pt | 13% | 78→37116 (475.9×) | 137194/248880/358039 | 5.1 | 58% | **OK** |
| standard/slow | Lightning Bolts | **1.04×** | 75% | 63% | 13% | +12pt | 0% | 84→27689 (329.6×) | 114060/195360/254719 | 6.7 | 41% | **OK** |
| standard/slow | Board Marks | **1.22×** | 100% | 75% | 75% | +25pt | — | 126→22548 (178.9×) | 85731/145319/223232 | 6.3 | 44% | **OK** |
| standard/slow | Piñata & Sticky | **1.21×** | 100% | 63% | 50% | +37pt | — | 124→33760 (272.3×) | 55613/207717/339919 | 5.0 | 52% | **OK** |
| standard/slow | Deck-Craft & Foils | **1.25×** | 88% | 100% | 0% | -12pt | — | 160→21479 (134.2×) | 35060/133022/344778 | 7.5 | 49% | **OK** |
| standard/slow | Orchard Harvest | **1.16×** | 88% | 75% | 25% | +13pt | — | 52→36022 (692.7×) | 115193/244203/432189 | 4.8 | 48% | **OK** |
| standard/slow | Echo & Replays | **1.23×** | 88% | 100% | 50% | -12pt | — | 139→22391 (161.1×) | 108915/171888/199842 | 6.7 | 51% | **OK** |
| standard/slow | Precision Crit | **1.16×** | 88% | 75% | 38% | +13pt | — | 66→17328 (262.6×) | 44723/90583/141039 | 9.1 | 45% | **OK** |
| standard/slow | Spot Power & Anvil | **1.10×** | 50% | 88% | 13% | -38pt | — | 73→16172 (221.5×) | 63611/132629/244600 | 8.5 | 43% | **SCALING_STARVED** |
| standard/slow | Links & Pinball Bounce | **1.19×** | 88% | 75% | 13% | +13pt | — | 83→26844 (323.4×) | 71212/150506/195956 | 6.0 | 56% | **OK** |
| standard/slow | Economy & Coin Converters | **1.00×** | 50% | 88% | 25% | -38pt | — | 160→29799 (186.2×) | 95998/182681/287774 | 6.1 | 47% | **SCALING_STARVED** |
| standard/slow | Compact Board & Shield Fortress | **1.20×** | 75% | 88% | 50% | -13pt | — | 163→25063 (153.8×) | 92445/155032/211280 | 6.1 | 52% | **OK** |
| standard/fast | Lasers & Rainbows | **1.04×** | 100% | 100% | 88% | 0pt | 75% | 104→23943 (230.2×) | 81864/219369/1234043 | 6.7 | 70% | **OK** |
| standard/fast | Explosions & Blast | **1.02×** | 100% | 100% | 88% | 0pt | — | 155→23838 (153.8×) | 106536/165140/548922 | 7.1 | 63% | **OK** |
| standard/fast | Fire & Oil Wildfire | **1.03×** | 100% | 100% | 100% | 0pt | 100% | 74→30955 (418.3×) | 135194/319171/944519 | 6.1 | 67% | **OK** |
| standard/fast | Lightning Bolts | **1.00×** | 100% | 100% | 88% | 0pt | 63% | 68→25934 (381.4×) | 162101/320851/687251 | 7.0 | 62% | **OK** |
| standard/fast | Board Marks | **1.05×** | 100% | 100% | 75% | 0pt | — | 123→24186 (196.6×) | 138394/277221/429721 | 6.5 | 67% | **OK** |
| standard/fast | Piñata & Sticky | **1.05×** | 100% | 100% | 88% | 0pt | — | 115→31113 (270.6×) | 157637/325109/1060538 | 5.8 | 65% | **OK** |
| standard/fast | Deck-Craft & Foils | **1.03×** | 100% | 100% | 88% | 0pt | — | 153→15089 (98.6×) | 96179/199991/327971 | 11.1 | 64% | **OK** |
| standard/fast | Orchard Harvest | **1.04×** | 100% | 100% | 75% | 0pt | — | 79→33072 (418.6×) | 170266/467710/768927 | 5.4 | 66% | **OK** |
| standard/fast | Echo & Replays | **1.01×** | 100% | 88% | 100% | +12pt | — | 147→25810 (175.6×) | 155578/296372/526733 | 6.3 | 74% | **OK** |
| standard/fast | Precision Crit | **1.03×** | 100% | 100% | 100% | 0pt | — | 66→19624 (297.3×) | 122910/235517/379830 | 8.6 | 67% | **OK** |
| standard/fast | Spot Power & Anvil | **1.00×** | 100% | 100% | 88% | 0pt | — | 69→14424 (209.0×) | 88621/180815/388984 | 10.5 | 60% | **OK** |
| standard/fast | Links & Pinball Bounce | **1.04×** | 100% | 100% | 75% | 0pt | — | 77→23578 (306.2×) | 112964/225022/308004 | 8.6 | 64% | **OK** |
| standard/fast | Economy & Coin Converters | **1.01×** | 100% | 100% | 88% | 0pt | — | 159→35331 (222.2×) | 159632/348173/1059786 | 7.1 | 68% | **OK** |
| standard/fast | Compact Board & Shield Fortress | **1.04×** | 100% | 100% | 100% | 0pt | — | 158→17894 (113.3×) | 94556/172004/250804 | 9.4 | 61% | **OK** |
| challenging/average | Lasers & Rainbows | **1.19×** | 88% | 63% | 25% | +25pt | 38% | 128→50294 (392.9×) | 67947/172942/584688 | 6.4 | 51% | **OK** |
| challenging/average | Explosions & Blast | **1.07×** | 75% | 50% | 50% | +25pt | — | 186→19393 (104.3×) | 73724/144714/309091 | 9.3 | 37% | **OK** |
| challenging/average | Fire & Oil Wildfire | **1.24×** | 88% | 88% | 50% | 0pt | 25% | 92→47964 (521.4×) | 193203/368678/1066548 | 4.8 | 58% | **OK** |
| challenging/average | Lightning Bolts | **1.09×** | 63% | 88% | 13% | -25pt | 0% | 73→41539 (569.0×) | 137645/364095/599951 | 5.6 | 49% | **OK** |
| challenging/average | Board Marks | **1.30×** | 100% | 88% | 63% | +12pt | — | 138→37172 (269.4×) | 189546/347496/663967 | 5.7 | 51% | **OK** |
| challenging/average | Piñata & Sticky | **1.19×** | 88% | 63% | 13% | +25pt | — | 133→38753 (291.4×) | 35995/289458/388176 | 6.3 | 52% | **OK** |
| challenging/average | Deck-Craft & Foils | **1.17×** | 88% | 75% | 13% | +13pt | — | 153→22818 (149.1×) | 68313/149222/413852 | 9.6 | 41% | **OK** |
| challenging/average | Orchard Harvest | **1.00×** | 38% | 75% | 25% | -37pt | — | 63→40395 (641.2×) | 133859/280243/366617 | 6.8 | 40% | **SCALING_STARVED** |
| challenging/average | Echo & Replays | **1.23×** | 75% | 100% | 75% | -25pt | — | 129→31134 (241.3×) | 108358/219827/707114 | 6.6 | 53% | **OK** |
| challenging/average | Precision Crit | **1.13×** | 88% | 63% | 38% | +25pt | — | 82→22475 (274.1×) | 89812/118461/248787 | 10.4 | 46% | **OK** |
| challenging/average | Spot Power & Anvil | **1.15×** | 63% | 88% | 13% | -25pt | — | 68→22487 (330.7×) | 41314/128524/192913 | 9.1 | 45% | **OK** |
| challenging/average | Links & Pinball Bounce | **1.20×** | 88% | 63% | 38% | +25pt | — | 84→17611 (209.7×) | 91436/132580/260610 | 9.3 | 44% | **OK** |
| challenging/average | Economy & Coin Converters | **1.04×** | 50% | 63% | 63% | -13pt | — | 142→22566 (158.9×) | 60824/218861/480593 | 7.7 | 49% | **OK** |
| challenging/average | Compact Board & Shield Fortress | **1.10×** | 63% | 50% | 25% | +13pt | — | 163→17017 (104.4×) | 39302/94272/233573 | 7.0 | 46% | **OK** |
| big_brain/average | Lasers & Rainbows | **1.34×** | 88% | 38% | 38% | +50pt | 13% | 233→21656 (92.9×) | 64721/152371/381008 | 7.8 | 51% | **OK** |
| big_brain/average | Explosions & Blast | **1.21×** | 50% | 50% | 50% | 0pt | — | 355→33968 (95.7×) | 70488/187426/538195 | 7.6 | 42% | **OK** |
| big_brain/average | Fire & Oil Wildfire | **1.31×** | 100% | 50% | 25% | +50pt | 13% | 137→38644 (282.1×) | 144619/210533/326560 | 7.5 | 45% | **OK** |
| big_brain/average | Lightning Bolts | **1.18×** | 63% | 50% | 0% | +13pt | 0% | 156→47217 (302.7×) | 122585/482347/482855 | 7.0 | 47% | **OK** |
| big_brain/average | Board Marks | **1.41×** | 100% | 63% | 38% | +37pt | — | 235→27797 (118.3×) | 98057/191988/388778 | 10.8 | 44% | **RUNAWAY_OP** |
| big_brain/average | Piñata & Sticky | **1.38×** | 75% | 63% | 50% | +12pt | — | 266→62256 (234.1×) | 118053/414734/692428 | 4.8 | 54% | **OK** |
| big_brain/average | Deck-Craft & Foils | **1.26×** | 75% | 38% | 13% | +37pt | — | 289→24752 (85.7×) | 100099/129377/237963 | 9.0 | 45% | **OK** |
| big_brain/average | Orchard Harvest | **1.00×** | 38% | 50% | 38% | -12pt | — | 132→44051 (333.7×) | 212140/320228/455457 | 8.3 | 44% | **OK** |
| big_brain/average | Echo & Replays | **1.44×** | 75% | 63% | 75% | +12pt | — | 230→35173 (152.9×) | 180605/242445/476463 | 7.4 | 54% | **RUNAWAY_OP** |
| big_brain/average | Precision Crit | **1.41×** | 100% | 63% | 0% | +37pt | — | 129→29612 (229.6×) | 63350/186166/251236 | 9.6 | 47% | **RUNAWAY_OP** |
| big_brain/average | Spot Power & Anvil | **1.13×** | 38% | 50% | 25% | -12pt | — | 136→22605 (166.2×) | 91117/169240/289540 | 11.3 | 36% | **OK** |
| big_brain/average | Links & Pinball Bounce | **1.44×** | 88% | 63% | 13% | +25pt | — | 165→27882 (169.0×) | 76103/179601/293309 | 9.5 | 49% | **RUNAWAY_OP** |
| big_brain/average | Economy & Coin Converters | **1.25×** | 25% | 88% | 38% | -63pt | — | 300→39593 (132.0×) | 197025/236996/672223 | 7.3 | 43% | **SCALING_STARVED** |
| big_brain/average | Compact Board & Shield Fortress | **1.26×** | 50% | 63% | 25% | -13pt | — | 338→25982 (76.9×) | 57440/134696/226008 | 9.0 | 39% | **OK** |

## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit

| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `midas-debt` + `money-cannon` | Plump Pig | 1.04× | 0.93× | **1.07×** | 1.11× | 3.0 | RUNAWAY_PAIR |
| `bolt-surge` + `volt-purist` | Chill Capybara | 0.98× | 1.01× | **1.03×** | 1.04× | 5.0 | OK |
| `optic-focus` + `northern-lights` | Emperor Penguin | 1.02× | 0.98× | **1.03×** | 1.03× | 5.0 | OK |
| `gilded-ember` + `eternal-flame` | Ember Tiger | 0.99× | 0.99× | **1.01×** | 1.03× | 5.0 | OK |
| `midas-debt` + `golden-catalyst` | Axolotl | 0.98× | 0.99× | **0.98×** | 1.01× | 6.5 | OK |
| `powder-purse` + `money-cannon` | Axolotl | 1.00× | 1.02× | **1.03×** | 1.01× | 6.0 | OK |
| `living-mountain` + `omega-anvil` | Cairn Turtle | 1.00× | 1.03× | **1.04×** | 1.01× | 6.0 | OK |
| `overheal-cannon` + `immortal-bloom` | Axolotl | 1.01× | 1.00× | **1.02×** | 1.01× | 6.0 | OK |
| `mark-dominion` + `chain-bounty` | Monkey | 1.02× | 0.99× | **1.02×** | 1.01× | 7.0 | OK |
| `candy-cannon` + `confetti-nova` | Corgi | 1.00× | 1.00× | **1.01×** | 1.01× | 4.5 | OK |
| `bulwark-bash` + `aegis-nova` | Corgi | 1.01× | 1.00× | **1.02×** | 1.01× | 5.0 | OK |
| `midas-debt` + `powder-purse` | Axolotl | 1.01× | 1.00× | **1.01×** | 1.00× | 5.5 | OK |
| `high-tide` + `golden-catalyst` | Axolotl | 1.01× | 1.00× | **1.01×** | 1.00× | 6.5 | OK |
| `glass-furnace` + `high-tide` | Axolotl | 1.00× | 1.02× | **1.01×** | 0.99× | 8.0 | OK |
| `duplicator-mirror` + `golden-catalyst` | Axolotl | 1.01× | 1.00× | **1.00×** | 0.99× | 10.0 | OK |
| `flawless-crystal` + `silver-bullet` | Sly Fox | 1.00× | 1.00× | **0.99×** | 0.99× | 4.5 | OK |
| `arc-conductor` + `storm-capacitor` | Chill Capybara | 1.01× | 1.05× | **1.04×** | 0.98× | 7.5 | OK |
| `pure-optics-rig` + `coin-beam` | Emperor Penguin | 1.05× | 1.01× | **1.02×** | 0.96× | 7.0 | OK |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **265s** (4.4m vs. v0.1.480 18.2m F5 loss!) · Sets: 32 · Peak Chain: **74668**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 3 | 14.1s | 77% | 238 | 640 | 290 |
| F2 | YES | 5 | 30.8s | 56% | 488 | 2400 | 620 |
| F3 | YES | 4 | 15.6s | 80% | 2084 | 8230 | 3884 |
| F4 | YES | 4 | 50.7s | 40% | 7299 | 28600 | 7772 |
| F5 | YES | 7 | 76.5s | 18% | 7834 | 54820 | 12010 |
| F6 | YES | 9 | 77.3s | 37% | 30638 | 275600 | 74668 |

## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **156s** · Sets: 26 · Peak Chain: **40920**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 1 | 2.2s | 96% | 378 | 290 | 378 |
| F2 | YES | 3 | 11.6s | 81% | 337 | 960 | 470 |
| F3 | YES | 4 | 27.8s | 60% | 895 | 3500 | 1477 |
| F4 | YES | 5 | 30.3s | 69% | 2100 | 10400 | 2327 |
| F5 | YES | 8 | 42.5s | 64% | 2726 | 21500 | 4460 |
| F6 | YES | 5 | 41.3s | 58% | 29716 | 148000 | 40920 |

## Wife PostHog Regression Probes (Cairn Turtle F6 · Sly Fox 3T · Orange Tabby 2-Heart)

| Probe | Hero | Seeds | Clears | Key Survival | Extra | Verdict |
|---|---|---|---:|---:|---|---|
| Cairn Turtle F6 (#68371/#91333 class · calibrated_human) | Cairn Turtle | 68371, 91333 (+4) | **6/6** (100%) | F5+ reach: 100% | s4=0: 0.4% · 0T/0H | **PASS** |
| Sly Fox 3T (#49104/#34904 class · calibrated_human) | Sly Fox | 49104, 34904 (+4) | **3/6** (50%) | F1–F4 3T survival: 83% | 3T/0H | **PASS** |
| Orange Tabby 2-Heart (#43864 class · <=2H Blood Shop) | Orange Tabby | 43864, 43865 (+4) | **5/6** (83%) | F3 survival: 100% | 1T/0H | **PASS** |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Card Lasso | T2 | 2.59× | 1.62× | 1.76× | 1.09× | 0% | RUNAWAY_OP |
| Sniper Lens | T3 | 2.43× | 1.34× | 1.02× | 1.31× | 0% | RUNAWAY_OP |
| Understudy | T3 | 2.37× | 1.30× | 1.81× | 1.39× | 0% | RUNAWAY_OP |
| Aegis Ward | T2 | 2.24× | 1.51× | 1.47× | 1.02× | 0% | OK |
| Piñata | T2 | 2.23× | 1.67× | 2.20× | 1.32× | 0% | OK |
| Proximity Mine | T2 | 2.22× | 1.62× | 1.82× | 1.13× | 0% | OK |
| Prism Compass | T3 | 2.22× | 1.78× | 2.25× | 1.27× | 0% | OK |
| Overvolt Coil | T3 | 2.10× | 1.27× | 1.42× | 1.12× | 0% | OK |
| Field Stone | T1 | 2.09× | 1.57× | 1.26× | 1.24× | 0% | OK |
| Oil Canister | T1 | 2.09× | 2.00× | 1.93× | 1.03× | 0% | OK |
| Bowling Ball | T2 | 2.09× | 1.94× | 1.45× | 1.33× | 0% | OK |
| Prismatic Ray | T2 | 2.04× | 1.66× | 1.49× | 1.11× | 0% | OK |
| Mirror Shard | T2 | 2.01× | 1.58× | 1.61× | 1.02× | 0% | OK |
| Neat Freak | T1 | 1.96× | 1.48× | 1.58× | 1.06× | 0% | OK |
| Magnet | T1 | 1.95× | 1.63× | 1.46× | 1.12× | 0% | OK |
| World Brush | T3 | 1.92× | 1.36× | 1.51× | 1.11× | 0% | OK |
| Falling Tiles | T1 | 1.91× | 1.29× | 1.45× | 1.12× | 0% | OK |
| Greedy Chest | T2 | 1.91× | 2.27× | 2.06× | 1.10× | 0% | OK |
| Bonsai Sapling | T2 | 1.91× | 1.54× | 1.60× | 1.04× | 0% | OK |
| Golden Goose | T2 | 1.88× | 1.35× | 1.46× | 1.08× | 0% | OK |
| Paint Roller | T1 | 1.87× | 1.80× | 1.29× | 1.40× | 0% | DEAD_EVO_BRANCH |
| Echo Stone | T3 | 1.87× | 1.41× | 1.83× | 1.30× | 0% | OK |
| Link Stone | T1 | 1.86× | 1.49× | 1.61× | 1.08× | 0% | OK |
| Trash Compactor | T2 | 1.85× | 1.57× | 1.67× | 1.07× | 0% | OK |
| Mirror Splitter | T1 | 1.83× | 1.71× | 1.38× | 1.24× | 0% | OK |
| Flint Spark | T1 | 1.82× | 1.80× | 1.36× | 1.32× | 0% | OK |
| War Drum | T1 | 1.75× | 1.64× | 1.70× | 1.04× | 0% | OK |
| Snowball | T1 | 1.74× | 1.53× | 1.53× | 1.00× | 0% | OK |
| Twin Seed | T2 | 1.74× | 1.59× | 1.72× | 1.08× | 0% | OK |
| Rally Horn | T2 | 1.62× | 1.49× | 1.53× | 1.03× | 0% | OK |
| Clone Mirror | T2 | 1.56× | 2.62× | 2.69× | 1.03× | 0% | OK |
| Blast Powder | T1 | 1.55× | 1.78× | 1.73× | 1.03× | 0% | OK |
| Wild Card | T2 | 1.45× | 1.59× | 1.14× | 1.40× | 0% | DEAD_EVO_BRANCH |
| Keen Dagger | T1 | 1.42× | 1.07× | 1.07× | 1.00× | 0% | OK |
| Chaos Shard | T2 | 1.39× | 1.66× | 1.99× | 1.20× | 0% | OK |
| Crossbow Sight | T2 | 1.00× | 1.99× | 3.05× | 1.53× | 0% | DEAD_EVO_BRANCH |

## Phase-1 Iconic Cross-Unions (30 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.06× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.37× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.28× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.18× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 0.98× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.43× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.42× | OK |
| Streamer Piñata | pinata + link-stone | 1.26× | OK |
| Sonic Boom | echo-stone + war-drum | 1.10× | OK |
| Mural Master | paint-roller + world-brush | 1.41× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.26× | OK |
| Bounty Corral | card-lasso + magnet | 1.16× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.16× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.28× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.17× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.12× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.19× | OK |
| Twin Joker | wild-card + understudy | 1.21× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.18× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.20× | OK |
| Woven Grid | neat-freak + link-stone | 1.16× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.22× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.36× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.02× | OK |
| Storm Magnet | magnet + overvolt-coil | 1.02× | OK |
| Confetti Keg | pinata + blast-powder | 1.23× | OK |
| Voltaic Tether | rally-horn + link-stone | 1.05× | OK |
| Pinball Tether | chaos-shard + link-stone | 1.28× | OK |
| Iron Press | trash-compactor + aegis-ward | 1.64× | OK |
| Fiesta Mural | pinata + world-brush | 1.21× | OK |

## Flagged Relics (0 / 124)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|

## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (80 trials · 12 findings)

| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon) | 100% | 4.8 | 84% | 75% | 731059 | 8.0 | Boss clock blowout (84% clock left in 4.75 Sets) |
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 4.3 | 84% | 75% | 736026 | 8.0 | Boss clock blowout (84% clock left in 4.25 Sets) |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 4.3 | 84% | 100% | 349277 | 8.0 | Boss clock blowout (84% clock left in 4.25 Sets) |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 100% | 5.0 | 75% | 50% | 221606 | 7.3 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 3.3 | 84% | 100% | 284981 | 7.5 | Boss blowout (3.25 avg Sets < 4, 84% clock left) |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 100% | 6.3 | 71% | 50% | 363672 | 8.0 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 5.0 | 77% | 50% | 874718 | 8.0 | OK |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas) | 100% | 3.0 | 83% | 100% | 2091482 | 8.0 | Boss blowout (3 avg Sets < 4, 83% clock left) |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 6.3 | 79% | 50% | 694712 | 7.3 | OK |
| Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless) | 100% | 3.8 | 85% | 75% | 448971 | 8.0 | Boss blowout (3.75 avg Sets < 4, 85% clock left) |
| Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace) | 100% | 5.5 | 68% | 25% | 548340 | 8.0 | OK |
| Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin) | 100% | 6.0 | 66% | 50% | 336990 | 8.0 | OK |
| Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance) | 100% | 7.0 | 80% | 75% | 292723 | 8.0 | OK |
| Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip) | 100% | 4.0 | 85% | 75% | 574860 | 8.0 | Boss clock blowout (85% clock left in 4 Sets) |
| Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst) | 100% | 5.3 | 78% | 50% | 759820 | 8.0 | OK |
| Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Glass Lance) | 100% | 5.0 | 73% | 75% | 318836 | 8.0 | OK |
| Mark Storm (Monkey + Magnet + Mark Spread + Mark Dominion + Chain Bounty) | 100% | 7.0 | 68% | 75% | 254932 | 7.5 | OK |
| Sticky Confetti Bomb (Corgi + Pinata + Double-Dip Sap + Candy Cannon + Confetti Nova) | 100% | 9.0 | 71% | 50% | 773467 | 8.0 | OK |
| Tiny Board Fortress (Panda + Aegis Ward + Pressure Cooker + Bulwark Bash + Aegis Nova) | 100% | 2.8 | 83% | 100% | 559869 | 8.0 | Boss blowout (2.75 avg Sets < 4, 83% clock left) |
| Pinball Tether (Platypus + Chaos Shard + Super Ball + Kinetic Coil + Web Conductor) | 75% | 6.3 | 66% | 33% | 257121 | 7.3 | OK |
| Storm Capacitor (Capybara + Overvolt + Static Mint + Arc Conductor + Storm Capacitor) | 100% | 6.0 | 80% | 75% | 318379 | 7.8 | OK |
