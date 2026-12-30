# Summit Peak 7-Pillar Balance Report (standard)

Generated: 2026-12-30T21:53:40.031Z · Seed Offset: 0 · Total Simulated Climbs: **6622**

## Executive Health Scorecard: **22 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration & Habit Realism | 0 / 10 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 8 / 15 |
| 3. Difficulty × Pace Curve & Multi-Path Parity | 12 / 15 |
| 4. 15-Hero Parity | 0 / 15 |
| 5. 14-Archetype Parity & Shop Reachability (Gates B + C) | 0 / 20 |
| 6. 36-Weapon, 72-Evo Branch & Union Craft | 2 / 15 |
| 7. Relic Honesty (124), Pacing & Red-Team | 0 / 10 |

### Hard Failures
- **FAIL:** Red-Team severe blowout [pure-laser-penguin]: Boss blowout (2.25 avg Sets < 4, 88% clock left)
- **FAIL:** Red-Team severe blowout [pig-coin-looper]: Boss blowout (2 avg Sets < 4, 91% clock left)
- **FAIL:** Pillar 1 calibration drift 28.4% > 10% cap ([calibrated_human] 2T median 3000ms drifted 28.4% from target 4188ms (limit 10%).; [calibrated_human] 4T median 6500ms drifted 23% from target 8438ms (limit 10%).; [slow_accurate] 3T median 8000ms drifted 24% from target 6450ms (limit 10%).)
- **FAIL:** Hero Parity (calibrated_human Std): spread 33.3pp > 22pp (Cairn Turtle 100% vs Bandit Raccoon 67%).

### Tuning Outliers to Address Next
- Red-Team pacing alert [axolotl-econ-echo-blast]: Boss blowout (3 avg Sets < 4, 91% clock left)
- Red-Team pacing alert [crit-overdrive]: Boss clock blowout (84% clock left in 4.5 Sets)
- Red-Team pacing alert [links-coins-bombs]: Boss blowout (3.5 avg Sets < 4, 83% clock left)
- Red-Team pacing alert [bolt-storm-capy]: Boss blowout (3.5 avg Sets < 4, 88% clock left)
- Red-Team pacing alert [monkey-mirror-marks]: Boss clock blowout (83% clock left in 4.75 Sets)
- Red-Team pacing alert [tiny-board-fortress]: Boss blowout (3.75 avg Sets < 4, 82% clock left)
- Red-Team pacing alert [pinball-tether-platypus]: Boss clock blowout (80% clock left in 4 Sets)
- Red-Team pacing alert [storm-capacitor-capy]: Boss blowout (3 avg Sets < 4, 91% clock left)
- Combo Hunter blowout [Plump Pig + sniper-lens + laser-mint/immortal-bloom/pure-optics-rig]: Floor-6 Boss <=2-Set blowout (2 matches, 90% clock left!)
- Combo Hunter blowout [Plump Pig + sniper-lens + laser-mint/immortal-bloom/black-market]: Floor-6 Boss <=2-Set blowout (2 matches, 94% clock left!)
- Combo Hunter blowout [Plump Pig + flint-spark + laser-mint/immortal-bloom/black-market]: Floor-6 Boss <=2-Set blowout (2 matches, 86% clock left!)
- Combo Hunter blowout [Plump Pig + rally-horn + laser-mint/immortal-bloom/bolt-surge]: Floor-6 Boss <=2-Set blowout (2 matches, 100% clock left!)
- Combo Hunter blowout [Plump Pig + flint-spark + laser-mint/immortal-bloom/kinetic-coil]: Floor-6 Boss <=2-Set blowout (2 matches, 95% clock left!)
- Gate C SCALING_STARVED [orchard]: Ceiling 63%, Pivot 25%, Slope 1098.81×.
- Gate C SCALING_STARVED [echo]: Ceiling 63%, Pivot 38%, Slope 348.18×.
- Gate C SCALING_STARVED [compact_shields]: Ceiling 63%, Pivot 13%, Slope 192.57×.
- Gate C RUNAWAY_OP [lasers]: power=1.37×, Boss=5.5 Sets, Blowout=59%.
- Gate C RUNAWAY_OP [explosions]: power=1.24×, Boss=6 Sets, Blowout=30%.
- Gate C RUNAWAY_OP [bolts]: power=1.16×, Boss=6.4 Sets, Blowout=50%.
- Gate C RUNAWAY_OP [pinata_sticky]: power=1.24×, Boss=5.7 Sets, Blowout=32%.
- Gate C RUNAWAY_OP [deck_craft]: power=1.10×, Boss=12.4 Sets, Blowout=27%.
- Gate C RUNAWAY_OP [links_bounce]: power=1.27×, Boss=6.9 Sets, Blowout=30%.
- Gate C RUNAWAY_OP [economy_coins]: power=1.23×, Boss=6.2 Sets, Blowout=34%.
- Experience Pacing: Standard F3 too easy (57% clock left vs 15–42% target, 33% blowouts, 5.8 avg Sets).
- Experience Pacing: Standard F4 too easy (60% clock left vs 15–42% target, 29% blowouts, 5.4 avg Sets).
- Experience Pacing: Standard F5 too easy (63% clock left vs 15–42% target, 33% blowouts, 6.1 avg Sets).
- Synergy Epistasis runaway: pure-optics-rig + coin-beam on Emperor Penguin (pairLift=1.02×, epistasis=1.04×, F6=2.5 Sets).
- Synergy Epistasis runaway: midas-debt + golden-catalyst on Axolotl (pairLift=1.08×, epistasis=1×, F6=2 Sets).
- Synergy Epistasis runaway: midas-debt + money-cannon on Plump Pig (pairLift=0.91×, epistasis=1×, F6=3 Sets).
- Synergy Epistasis runaway: midas-debt + powder-purse on Axolotl (pairLift=1.05×, epistasis=0.98×, F6=2 Sets).
- Nathan seed=99740 Standard Axolotl anti-blowout probe failed (cleared=true, F6=3 Sets, 62% clock left).
- Pillar 2 Hero share 43% outside 20–35% target band.
- Pillar 2 Relics+Deck share 24.6% outside 25–40% target band.
- Pillar 4 Honest Hero Parity spread 33.3pp (top=Cairn Turtle 100%, bottom=Bandit Raccoon 67%).
- Nathan seed=66294 Big Brain Penguin did not clear F6 within 10m (cleared F2 in 129s).
- Regression probe [sly_fox_3t] REGRESSION: 2/6 clears (33%) · F1–F4 3T survival=50% · losses=4 timeout / 0 heart.

## Pillar 1 — Multi-Persona PostHog Human Calibration Drift Check

Status: **DRIFT** (Max Drift: 28.4% / 10% cap · CalHuman Mistake Rate: 5.5% · Hint Rate: 4.8%)

| Human Persona | 2T Sim / Target (Drift) | 3T Sim / Target (Drift) | 4T Sim / Target (Drift) | Max Drift | Verdict |
|---|---|---|---|---:|---|
| `calibrated_human` | 3000ms / 4188ms (28.4%) | 5250ms / 5500ms (4.5%) | 6500ms / 8438ms (23%) | **28.4%** | DRIFT |
| `zero_reroll_casual` | 4150ms / 4188ms (0.9%) | 5623ms / 5500ms (2.2%) | 8051ms / 8438ms (4.6%) | **4.6%** | PASS |
| `slow_accurate` | 4500ms / 4900ms (8.2%) | 8000ms / 6450ms (24%) | 10250ms / 9700ms (5.7%) | **24%** | DRIFT |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **45** · Single Relic Dominance: **prism-shard (3.6%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **43%** | 20% – 35% | 10.5% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **32.4%** | 30% – 45% | 37.3% | PASS |
| Relics, Deck & Board Forge | **24.6%** | 25% – 40% | 30% (Base 22.3%) | OUTSIDE |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 6pt** (Cap <= 12pt) · Chal 7pt · BB 17pt · BlindSoup Std: **11%** (<25% cap) · ZeroReroll Unspent Coins: **20.2%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 45 | **76%** | 75–94% | 5.3 | 39057 | 35.5s | 5.5% | 1.0 | 3.2 | 0.8 | PASS |
| standard | Dual2Bot | 45 | **82%** | 75–94% | 5.4 | 29738 | 36.4s | 5% | 1.0 | 3.0 | 1.0 | PASS |
| standard | LooperBot | 45 | **80%** | 75–94% | 5.4 | 38084 | 35.8s | 6.4% | 1.1 | 3.2 | 1.0 | PASS |
| standard | VeteranEconBot | 45 | **98%** | 88–100% | 5.9 | 36841 | 23.3s | 5.4% | 0.0 | 3.4 | 1.2 | PASS |
| standard | ZeroRerollHumanBot | 45 | **67%** | 60–85% | 5.1 | 31173 | 39s | 20.2% | 1.2 | 2.3 | 0.8 | PASS |
| standard | BlindSoupBot | 45 | **11%** | 0–18% | 2.9 | 27312 | 51.5s | 45.2% | 2.5 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 30 | **70%** | 55–74% | 5.1 | 67430 | 34.6s | 5.7% | 1.0 | 2.3 | 1.0 | PASS |
| challenging | Dual2Bot | 30 | **67%** | 55–74% | 5.1 | 50396 | 37.3s | 5.9% | 1.0 | 2.6 | 0.9 | PASS |
| challenging | LooperBot | 30 | **63%** | 55–74% | 5.1 | 40889 | 37.6s | 5.6% | 1.0 | 2.7 | 1.1 | PASS |
| challenging | VeteranEconBot | 30 | **93%** | 70–92% | 5.9 | 56429 | 24.6s | 3.6% | 0.0 | 3.4 | 1.1 | TUNE |
| challenging | ZeroRerollHumanBot | 30 | **50%** | 35–60% | 4.7 | 33256 | 40.3s | 19.7% | 1.2 | 1.9 | 1.0 | PASS |
| challenging | BlindSoupBot | 30 | **0%** | 0–8% | 2.3 | 9109 | 55.7s | 55% | 2.2 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 30 | **70%** | 40–62% | 5.4 | 75804 | 47.6s | 5.5% | 1.9 | 3.4 | 1.2 | TUNE |
| big_brain | Dual2Bot | 30 | **57%** | 40–62% | 5.1 | 50694 | 49.8s | 4.4% | 2.0 | 3.2 | 1.1 | PASS |
| big_brain | LooperBot | 30 | **53%** | 40–62% | 5.0 | 60778 | 50.2s | 5.8% | 1.8 | 3.0 | 0.9 | PASS |
| big_brain | VeteranEconBot | 30 | **97%** | 55–82% | 6.0 | 52928 | 33.3s | 2.3% | 0.0 | 2.9 | 1.2 | TUNE |
| big_brain | ZeroRerollHumanBot | 30 | **47%** | 20–45% | 4.8 | 37402 | 52.8s | 17.3% | 2.4 | 2.4 | 1.1 | TUNE |
| big_brain | BlindSoupBot | 30 | **7%** | 0–4% | 2.7 | 22016 | 57.6s | 49.2% | 2.6 | 0.0 | 0.0 | TUNE |

## Honest 15-Hero Parity Matrix (REAL Clear % · Independent Seeds: 24 Std / 12 Chal / 12 BB per Hero)

Calibrated Human Std Spread: **33.3pp** (Cairn Turtle **100%** vs Bandit Raccoon **67%**) · Chal Spread: **50pp** · BB Spread: **66.7pp** · Orange Tabby Sane (<=3H) **71%** vs Aggressive (<=7H) **88%** · Gate: **FAIL**

| Rank | Hero | CalHuman Std (Wilson 95% CI) | Slow Std | ZeroRR Std | Chal % | BB % | F1–F6 Deaths (Std) | Timeout/Heart | Hints@Loss | Status |
|---:|---|---|---:|---:|---:|---:|---|---|---:|---|
| 1 | Cairn Turtle | **100%** [86–100%] | 58% | 83% | 67% | 100% | F1:0 F2:0 F3:0 F4:0 F5:0 F6:0 | 0T / 0H (0% T) | 0.0 | **OK** |
| 2 | Axolotl | **88%** [69–96%] | 83% | 58% | 83% | 83% | F1:0 F2:0 F3:0 F4:1 F5:1 F6:1 | 3T / 0H (100% T) | 3.0 | **OK** |
| 3 | Crafty Platypus | **92%** [74–98%] | 58% | 83% | 67% | 83% | F1:0 F2:0 F3:0 F4:0 F5:2 F6:0 | 2T / 0H (100% T) | 2.5 | **OK** |
| 4 | Chill Capybara | **92%** [74–98%] | 50% | 67% | 92% | 75% | F1:0 F2:0 F3:0 F4:2 F5:0 F6:0 | 2T / 0H (100% T) | 3.0 | **OK** |
| 5 | Plump Pig | **92%** [74–98%] | 50% | 75% | 92% | 58% | F1:0 F2:0 F3:1 F4:0 F5:1 F6:0 | 2T / 0H (100% T) | 2.0 | **OK** |
| 6 | Emperor Penguin | **75%** [55–88%] | 67% | 100% | 75% | 83% | F1:0 F2:0 F3:1 F4:2 F5:3 F6:0 | 6T / 0H (100% T) | 1.7 | **OK** |
| 7 | Panda | **83%** [64–93%] | 42% | 50% | 75% | 92% | F1:0 F2:0 F3:0 F4:1 F5:2 F6:1 | 4T / 0H (100% T) | 2.0 | **OK** |
| 8 | Sly Fox | **88%** [69–96%] | 33% | 42% | 67% | 67% | F1:0 F2:0 F3:0 F4:2 F5:0 F6:1 | 3T / 0H (100% T) | 1.3 | **WEAK** |
| 9 | Sleepy Sloth | **79%** [60–91%] | 33% | 83% | 50% | 58% | F1:0 F2:0 F3:4 F4:1 F5:0 F6:0 | 5T / 0H (100% T) | 2.6 | **WEAK** |
| 10 | Ember Tiger | **79%** [60–91%] | 50% | 33% | 58% | 67% | F1:0 F2:0 F3:0 F4:1 F5:1 F6:3 | 5T / 0H (100% T) | 1.8 | **WEAK** |
| 11 | March Hare | **75%** [55–88%] | 33% | 67% | 67% | 42% | F1:0 F2:0 F3:0 F4:3 F5:2 F6:1 | 6T / 0H (100% T) | 1.8 | **WEAK** |
| 12 | Corgi | **67%** [47–82%] | 42% | 92% | 58% | 33% | F1:0 F2:0 F3:0 F4:0 F5:5 F6:3 | 8T / 0H (100% T) | 1.6 | **OK** |
| 13 | Orange Tabby | **71%** [51–85%] | 8% | 83% | 58% | 50% | F1:0 F2:0 F3:0 F4:0 F5:2 F6:5 | 7T / 0H (100% T) | 1.7 | **WEAK** |
| 14 | Monkey | **71%** [51–85%] | 33% | 67% | 42% | 58% | F1:0 F2:0 F3:0 F4:0 F5:4 F6:3 | 7T / 0H (100% T) | 2.1 | **WEAK** |
| 15 | Bandit Raccoon | **67%** [47–82%] | 0% | 42% | 50% | 67% | F1:0 F2:0 F3:3 F4:2 F5:2 F6:1 | 8T / 0H (100% T) | 1.9 | **WEAK** |

## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)

| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| standard | F1 | 96% | 3.2 (1) | 18s | 241 | **72%** | 47% | 2% | OK | 316 |
| standard | F2 | 100% | 3.4 (1) | 17s | 448 | **76%** | 31% | 4% | TUNE | 585 |
| standard | F3 | 98% | 5.8 (2) | 35.4s | 1008 | **57%** | 33% | 16% | TUNE | 1841 |
| standard | F4 | 92% | 5.4 (1) | 40.3s | 3077 | **60%** | 29% | 6% | TUNE | 5155 |
| standard | F5 | 97% | 6.1 (1) | 39.9s | 6085 | **63%** | 33% | 6% | TUNE | 10886 |
| standard | F6 | 94% | 8.1 (2) | 69.8s | 35627 | **52%** | 20% | 23% | OK | 84298 |
| challenging | F1 | 97% | 3.8 (1) | 21.1s | 223 | **65%** | 31% | 3% | OK | 294 |
| challenging | F2 | 100% | 3.7 (1) | 19.9s | 466 | **70%** | 23% | 7% | OK | 661 |
| challenging | F3 | 92% | 5.8 (2) | 38.3s | 1227 | **57%** | 29% | 15% | TUNE | 2137 |
| challenging | F4 | 91% | 6.3 (1) | 41.2s | 3646 | **58%** | 26% | 15% | TUNE | 5547 |
| challenging | F5 | 96% | 6.6 (1) | 43.3s | 7338 | **60%** | 43% | 17% | TUNE | 10962 |
| challenging | F6 | 86% | 7.6 (2) | 62.1s | 52869 | **60%** | 33% | 18% | TUNE | 125501 |
| big_brain | F1 | 100% | 3.3 (1) | 23.2s | 405 | **64%** | 30% | 3% | OK | 524 |
| big_brain | F2 | 97% | 4.1 (2) | 31.2s | 739 | **60%** | 21% | 17% | OK | 1070 |
| big_brain | F3 | 99% | 5.1 (2) | 39.5s | 2540 | **56%** | 22% | 6% | OK | 5847 |
| big_brain | F4 | 90% | 5.5 (1) | 57.8s | 8201 | **47%** | 18% | 30% | OK | 14833 |
| big_brain | F5 | 92% | 6.5 (1) | 60.7s | 14907 | **48%** | 14% | 32% | OK | 29684 |
| big_brain | F6 | 76% | 9.0 (1) | 94s | 62660 | **47%** | 20% | 39% | OK | 131984 |

## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)

| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| standard | Calibrated Human (Median) | 360 | **81%** | 5.6 | **47%** | 10.8 | 47.9s | 15% | 29% |
| standard | Veteran Expert (Nathan Pace) | 30 | **97%** | 6.0 | **73%** | 6.6 | 22.7s | 56% | 3% |
| standard | Slow & Careful (Casual) | 180 | **43%** | 4.5 | **36%** | 9.4 | 62.1s | 7% | 46% |
| standard | Fast & Sloppy (High Mistakes) | 30 | **93%** | 5.9 | **67%** | 7.8 | 25.9s | 47% | 10% |
| standard | Zero-Reroll Casual | 180 | **68%** | 5.2 | **55%** | 8.4 | 38.8s | 24% | 17% |
| challenging | Calibrated Human (Median) | 180 | **67%** | 5.3 | **45%** | 10.1 | 51.5s | 13% | 35% |
| challenging | Veteran Expert (Nathan Pace) | 30 | **100%** | 6.0 | **71%** | 7.3 | 24.3s | 52% | 3% |
| challenging | Slow & Careful (Casual) | 90 | **31%** | 4.0 | **34%** | 8.4 | 60.3s | 5% | 53% |
| challenging | Fast & Sloppy (High Mistakes) | 30 | **97%** | 5.9 | **71%** | 7.6 | 24.4s | 52% | 4% |
| challenging | Zero-Reroll Casual | 90 | **57%** | 4.9 | **48%** | 8.9 | 44.2s | 16% | 24% |
| big_brain | Calibrated Human (Median) | 180 | **68%** | 5.4 | **46%** | 12.8 | 58.3s | 13% | 34% |
| big_brain | Veteran Expert (Nathan Pace) | 30 | **90%** | 5.9 | **65%** | 8.7 | 32.4s | 36% | 6% |
| big_brain | Slow & Careful (Casual) | 90 | **28%** | 3.8 | **36%** | 8.6 | 69.5s | 8% | 47% |
| big_brain | Fast & Sloppy (High Mistakes) | 30 | **77%** | 5.6 | **62%** | 9.6 | 34.2s | 39% | 17% |
| big_brain | Zero-Reroll Casual | 90 | **47%** | 4.6 | **50%** | 7.8 | 48.3s | 20% | 25% |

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
| Board Marks | Monkey | 1 | 96% | 93% | **0%** | 3.2 | 1.3 (0% bo) | PASS |
| Board Marks | Neutral Pivot | 1 | 98% | 96% | **1%** | 3.7 | 2.1 (0% bo) | PASS |
| Piñata & Sticky | Corgi | 1 | 92% | 86% | **1%** | 3 | 1.3 (0% bo) | PASS |
| Piñata & Sticky | Neutral Pivot | 1 | 94% | 91% | **2%** | 3.1 | 2 (0% bo) | PASS |
| Deck-Craft & Foils | Corgi | 1 | 91% | 87% | **2%** | 3.1 | 1.3 (0% bo) | PASS |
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
| Economy & Coin Converters | Plump Pig | 1 | 98% | 97% | **0%** | 4.5 | 1.3 (0% bo) | PASS |
| Economy & Coin Converters | Neutral Pivot | 1 | 94% | 95% | **0%** | 4 | 2 (0% bo) | PASS |
| Compact Board & Shield Fortress | Corgi | 1 | 79% | 68% | **6%** | 2.2 | 1.3 (0% bo) | TUNE |
| Compact Board & Shield Fortress | Neutral Pivot | 1 | 97% | 95% | **1%** | 3.4 | 2 (0% bo) | PASS |

### T3/T4 Craft Sight Rates (5 Shops, 1 rr/shop)

| Craft | Tier | Sight % (1rr) | Avg Seen/Run | Verdict |
|---|---:|---:|---:|---|
| 2 Trait Wilds (`craft-wild-2`) | T3 | **19%** | 0.21 | PASS |
| Prism Stamp ×3 (`craft-prism-3`) | T3 | **22%** | 0.24 | PASS |
| Mirror Stamp ×3 (`craft-mirror-3`) | T3 | **19%** | 0.22 | PASS |
| Time Crystal ×3 (`craft-time-3`) | T3 | **24%** | 0.27 | PASS |
| Retrigger Pack (`craft-retrigger`) | T4 | **36%** | 0.42 | PASS |
| Echo Well (`craft-echo-well`) | T3 | **24%** | 0.28 | PASS |

## Gate C — 14-Archetype Paired Ceiling vs Natural-Shop Matrix

| Diff / Pace | Archetype | Power | Ceil % | Native % | Pivot % | Gap | Unanch % | F1→F6 Slope | F6 DPM (p10/p50/p90) | Boss Sets | Clock % | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---|
| standard/average | Lasers & Rainbows | **1.37×** | 100% | 100% | 75% | 0pt | 63% | 129→50860 (394.3×) | 79846/395127/531207 | 5.5 | 70% | **RUNAWAY_OP** |
| standard/average | Explosions & Blast | **1.24×** | 100% | 100% | 88% | 0pt | — | 202→32124 (159.0×) | 121293/212309/656254 | 6.0 | 60% | **RUNAWAY_OP** |
| standard/average | Fire & Oil Wildfire | **1.17×** | 100% | 75% | 63% | +25pt | 50% | 80→37517 (469.0×) | 24942/307692/474357 | 5.2 | 50% | **OK** |
| standard/average | Lightning Bolts | **1.16×** | 88% | 88% | 50% | 0pt | 13% | 83→36130 (435.3×) | 140160/371890/625752 | 6.4 | 67% | **RUNAWAY_OP** |
| standard/average | Board Marks | **1.24×** | 100% | 88% | 50% | +12pt | — | 131→39931 (304.8×) | 172666/360155/770333 | 5.2 | 51% | **OK** |
| standard/average | Piñata & Sticky | **1.24×** | 100% | 88% | 63% | +12pt | — | 137→31594 (230.6×) | 98229/264875/1053796 | 5.7 | 58% | **RUNAWAY_OP** |
| standard/average | Deck-Craft & Foils | **1.10×** | 88% | 75% | 25% | +13pt | — | 141→13774 (97.7×) | 103350/142186/288290 | 12.4 | 56% | **RUNAWAY_OP** |
| standard/average | Orchard Harvest | **1.07×** | 63% | 88% | 25% | -25pt | — | 69→75818 (1098.8×) | 116020/556684/1956170 | 6.1 | 54% | **SCALING_STARVED** |
| standard/average | Echo & Replays | **1.13×** | 63% | 100% | 38% | -37pt | — | 98→34122 (348.2×) | 175312/371211/723075 | 5.2 | 60% | **SCALING_STARVED** |
| standard/average | Precision Crit | **1.18×** | 100% | 88% | 13% | +12pt | — | 46→20510 (445.9×) | 103897/178283/289260 | 9.1 | 54% | **OK** |
| standard/average | Spot Power & Anvil | **1.18×** | 88% | 100% | 50% | -12pt | — | 73→16666 (228.3×) | 105915/123095/187826 | 11.4 | 50% | **OK** |
| standard/average | Links & Pinball Bounce | **1.27×** | 100% | 88% | 13% | +12pt | — | 83→33468 (403.2×) | 73177/233905/360522 | 6.9 | 56% | **RUNAWAY_OP** |
| standard/average | Economy & Coin Converters | **1.23×** | 100% | 100% | 50% | 0pt | — | 150→36189 (241.3×) | 103088/245098/662952 | 6.2 | 54% | **RUNAWAY_OP** |
| standard/average | Compact Board & Shield Fortress | **1.00×** | 63% | 50% | 13% | +13pt | — | 101→19450 (192.6×) | 81111/124694/236326 | 7.8 | 52% | **SCALING_STARVED** |
| standard/slow | Lasers & Rainbows | **1.68×** | 100% | 100% | 38% | 0pt | 63% | 119→61806 (519.4×) | 135141/423052/891207 | 3.8 | 75% | **RUNAWAY_OP** |
| standard/slow | Explosions & Blast | **1.36×** | 100% | 63% | 88% | +37pt | — | 193→28386 (147.1×) | 122144/164176/443490 | 6.0 | 53% | **OK** |
| standard/slow | Fire & Oil Wildfire | **1.05×** | 100% | 13% | 50% | +87pt | 50% | 81→19905 (245.7×) | 95884/157534/203027 | 9.4 | 37% | **SHOP_STARVED** |
| standard/slow | Lightning Bolts | **1.00×** | 88% | 13% | 50% | +75pt | 25% | 76→31399 (413.1×) | 108741/250376/255063 | 6.6 | 50% | **SCALING_STARVED** |
| standard/slow | Board Marks | **1.37×** | 100% | 63% | 50% | +37pt | — | 123→19486 (158.4×) | 55762/120839/244651 | 10.0 | 46% | **OK** |
| standard/slow | Piñata & Sticky | **1.51×** | 88% | 100% | 50% | -12pt | — | 136→30144 (221.7×) | 130768/200988/345518 | 6.8 | 57% | **RUNAWAY_OP** |
| standard/slow | Deck-Craft & Foils | **1.23×** | 25% | 100% | 0% | -75pt | — | 143→26775 (187.2×) | 77788/165100/208496 | 8.0 | 54% | **SCALING_STARVED** |
| standard/slow | Orchard Harvest | **1.38×** | 100% | 63% | 13% | +37pt | — | 51→31980 (627.1×) | 199202/209707/987833 | 5.2 | 53% | **OK** |
| standard/slow | Echo & Replays | **1.19×** | 50% | 75% | 38% | -25pt | — | 96→27006 (281.3×) | 83268/202518/340673 | 6.7 | 56% | **SCALING_STARVED** |
| standard/slow | Precision Crit | **1.43×** | 100% | 88% | 13% | +12pt | — | 45→20936 (465.2×) | 94507/121579/248177 | 9.1 | 43% | **RUNAWAY_OP** |
| standard/slow | Spot Power & Anvil | **1.42×** | 75% | 100% | 13% | -25pt | — | 83→23796 (286.7×) | 52262/141696/282299 | 8.1 | 52% | **RUNAWAY_OP** |
| standard/slow | Links & Pinball Bounce | **1.56×** | 100% | 88% | 50% | +12pt | — | 81→33507 (413.7×) | 119591/277400/659926 | 6.1 | 61% | **RUNAWAY_OP** |
| standard/slow | Economy & Coin Converters | **1.37×** | 75% | 88% | 0% | -13pt | — | 156→45031 (288.7×) | 24612/293086/675304 | 3.7 | 58% | **RUNAWAY_OP** |
| standard/slow | Compact Board & Shield Fortress | **1.31×** | 75% | 63% | 13% | +12pt | — | 103→16070 (156.0×) | 33725/99146/333641 | 8.7 | 48% | **OK** |
| standard/fast | Lasers & Rainbows | **1.14×** | 100% | 100% | 100% | 0pt | 88% | 100→102549 (1025.5×) | 410902/1165159/2666910 | 3.0 | 85% | **RUNAWAY_OP** |
| standard/fast | Explosions & Blast | **1.06×** | 100% | 100% | 100% | 0pt | — | 202→23346 (115.6×) | 116332/235007/628270 | 8.9 | 69% | **OK** |
| standard/fast | Fire & Oil Wildfire | **1.06×** | 100% | 100% | 100% | 0pt | 100% | 79→35395 (448.0×) | 154911/429430/1117929 | 6.2 | 70% | **OK** |
| standard/fast | Lightning Bolts | **1.00×** | 100% | 88% | 88% | +12pt | 38% | 66→44308 (671.3×) | 267314/564321/1104135 | 5.3 | 73% | **OK** |
| standard/fast | Board Marks | **1.02×** | 100% | 88% | 100% | +12pt | — | 116→27535 (237.4×) | 166324/287043/423495 | 7.9 | 66% | **OK** |
| standard/fast | Piñata & Sticky | **1.08×** | 100% | 100% | 100% | 0pt | — | 133→40717 (306.1×) | 177869/456663/834430 | 6.4 | 73% | **OK** |
| standard/fast | Deck-Craft & Foils | **1.02×** | 88% | 100% | 63% | -12pt | — | 148→23686 (160.0×) | 110383/313091/523871 | 9.1 | 66% | **OK** |
| standard/fast | Orchard Harvest | **1.04×** | 100% | 88% | 88% | +12pt | — | 58→45455 (783.7×) | 186211/582999/1882620 | 5.8 | 65% | **OK** |
| standard/fast | Echo & Replays | **1.04×** | 100% | 100% | 88% | 0pt | — | 142→37146 (261.6×) | 232843/363085/720524 | 6.5 | 69% | **OK** |
| standard/fast | Precision Crit | **1.02×** | 100% | 100% | 88% | 0pt | — | 55→15885 (288.8×) | 86309/163681/322911 | 10.9 | 63% | **OK** |
| standard/fast | Spot Power & Anvil | **1.03×** | 100% | 100% | 75% | 0pt | — | 79→24692 (312.6×) | 99836/223494/439230 | 8.5 | 63% | **OK** |
| standard/fast | Links & Pinball Bounce | **1.09×** | 100% | 100% | 88% | 0pt | — | 83→26057 (313.9×) | 164525/318182/565262 | 7.3 | 70% | **OK** |
| standard/fast | Economy & Coin Converters | **1.06×** | 100% | 100% | 100% | 0pt | — | 153→45763 (299.1×) | 271361/559738/1517337 | 5.4 | 72% | **OK** |
| standard/fast | Compact Board & Shield Fortress | **1.00×** | 100% | 88% | 63% | +12pt | — | 97→17370 (179.1×) | 90145/186866/310853 | 11.8 | 56% | **OK** |
| challenging/average | Lasers & Rainbows | **1.51×** | 100% | 88% | 63% | +12pt | 38% | 120→43596 (363.3×) | 127555/256735/645514 | 5.5 | 68% | **RUNAWAY_OP** |
| challenging/average | Explosions & Blast | **1.36×** | 88% | 75% | 25% | +13pt | — | 175→46924 (268.1×) | 81467/257266/760511 | 5.6 | 53% | **OK** |
| challenging/average | Fire & Oil Wildfire | **1.17×** | 88% | 50% | 50% | +38pt | 63% | 82→39109 (476.9×) | 116302/308108/1175065 | 5.8 | 53% | **OK** |
| challenging/average | Lightning Bolts | **1.00×** | 75% | 38% | 25% | +37pt | 0% | 80→30180 (377.3×) | 145786/369630/476734 | 7.6 | 52% | **SHOP_STARVED** |
| challenging/average | Board Marks | **1.48×** | 100% | 100% | 38% | 0pt | — | 131→45067 (344.0×) | 133741/366405/660660 | 8.6 | 52% | **RUNAWAY_OP** |
| challenging/average | Piñata & Sticky | **1.35×** | 88% | 75% | 63% | +13pt | — | 133→35971 (270.5×) | 115948/319685/809305 | 6.2 | 51% | **OK** |
| challenging/average | Deck-Craft & Foils | **1.18×** | 75% | 63% | 13% | +12pt | — | 137→41014 (299.4×) | 65014/290842/458511 | 8.0 | 51% | **OK** |
| challenging/average | Orchard Harvest | **1.31×** | 88% | 75% | 13% | +13pt | — | 55→84149 (1530.0×) | 191095/643331/1751146 | 3.9 | 58% | **RUNAWAY_OP** |
| challenging/average | Echo & Replays | **1.21×** | 63% | 88% | 25% | -25pt | — | 92→46942 (510.2×) | 15974/399591/721987 | 5.3 | 56% | **OK** |
| challenging/average | Precision Crit | **1.25×** | 75% | 88% | 0% | -13pt | — | 49→28009 (571.6×) | 107823/202167/491669 | 10.9 | 49% | **OK** |
| challenging/average | Spot Power & Anvil | **1.37×** | 75% | 100% | 25% | -25pt | — | 75→24175 (322.3×) | 85396/281416/333008 | 8.9 | 51% | **OK** |
| challenging/average | Links & Pinball Bounce | **1.50×** | 100% | 100% | 13% | 0pt | — | 82→31502 (384.2×) | 133399/202125/691083 | 8.4 | 54% | **RUNAWAY_OP** |
| challenging/average | Economy & Coin Converters | **1.37×** | 88% | 88% | 50% | 0pt | — | 137→68639 (501.0×) | 211432/477990/1076023 | 4.9 | 51% | **OK** |
| challenging/average | Compact Board & Shield Fortress | **1.22×** | 50% | 75% | 25% | -25pt | — | 105→25145 (239.5×) | 73854/171496/240268 | 8.6 | 46% | **OK** |
| big_brain/average | Lasers & Rainbows | **1.48×** | 100% | 75% | 75% | +25pt | 25% | 233→73053 (313.5×) | 265841/565152/916296 | 4.3 | 62% | **RUNAWAY_OP** |
| big_brain/average | Explosions & Blast | **1.36×** | 100% | 63% | 63% | +37pt | — | 357→49079 (137.5×) | 121818/248984/391260 | 7.1 | 50% | **OK** |
| big_brain/average | Fire & Oil Wildfire | **1.22×** | 100% | 38% | 13% | +62pt | 13% | 136→100175 (736.6×) | 140174/317005/348692 | 4.5 | 41% | **OK** |
| big_brain/average | Lightning Bolts | **1.21×** | 75% | 63% | 0% | +12pt | 0% | 156→75527 (484.1×) | 362051/643715/655789 | 5.2 | 59% | **OK** |
| big_brain/average | Board Marks | **1.42×** | 88% | 75% | 13% | +13pt | — | 224→33644 (150.2×) | 79670/261211/533483 | 8.4 | 40% | **RUNAWAY_OP** |
| big_brain/average | Piñata & Sticky | **1.12×** | 50% | 38% | 63% | +12pt | — | 266→47592 (178.9×) | 125191/237497/761762 | 5.1 | 55% | **OK** |
| big_brain/average | Deck-Craft & Foils | **1.09×** | 50% | 38% | 0% | +12pt | — | 271→23404 (86.4×) | 67790/160661/255678 | 10.0 | 53% | **OK** |
| big_brain/average | Orchard Harvest | **1.26×** | 75% | 63% | 38% | +12pt | — | 132→89225 (676.0×) | 212190/962249/1288371 | 5.0 | 57% | **OK** |
| big_brain/average | Echo & Replays | **1.00×** | 25% | 63% | 38% | -38pt | — | 136→58357 (429.1×) | 168819/373729/500712 | 7.8 | 44% | **SCALING_STARVED** |
| big_brain/average | Precision Crit | **1.15×** | 75% | 38% | 0% | +37pt | — | 89→39915 (448.5×) | 67205/265449/475055 | 7.0 | 48% | **OK** |
| big_brain/average | Spot Power & Anvil | **1.12×** | 38% | 75% | 0% | -37pt | — | 137→41172 (300.5×) | 76754/281655/814054 | 7.8 | 50% | **OK** |
| big_brain/average | Links & Pinball Bounce | **1.42×** | 100% | 50% | 13% | +50pt | — | 165→27800 (168.5×) | 96037/170960/346688 | 8.4 | 53% | **RUNAWAY_OP** |
| big_brain/average | Economy & Coin Converters | **1.26×** | 88% | 50% | 25% | +38pt | — | 307→93889 (305.8×) | 100361/578436/1391237 | 5.7 | 49% | **OK** |
| big_brain/average | Compact Board & Shield Fortress | **1.07×** | 25% | 50% | 13% | -25pt | — | 191→35298 (184.8×) | 94885/204450/297138 | 9.0 | 45% | **SCALING_STARVED** |

## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit

| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `arc-conductor` + `storm-capacitor` | Chill Capybara | 0.96× | 0.99× | **1.02×** | 1.07× | 6.0 | OK |
| `pure-optics-rig` + `coin-beam` | Emperor Penguin | 1.02× | 0.96× | **1.02×** | 1.04× | 2.5 | RUNAWAY_PAIR |
| `powder-purse` + `money-cannon` | Axolotl | 0.98× | 0.97× | **0.98×** | 1.03× | 3.5 | OK |
| `duplicator-mirror` + `golden-catalyst` | Axolotl | 1.01× | 0.99× | **1.03×** | 1.03× | 5.0 | OK |
| `bolt-surge` + `volt-purist` | Chill Capybara | 1.00× | 1.02× | **1.05×** | 1.03× | 4.0 | OK |
| `flawless-crystal` + `silver-bullet` | Sly Fox | 1.01× | 1.01× | **1.04×** | 1.02× | 6.0 | OK |
| `overheal-cannon` + `immortal-bloom` | Axolotl | 1.00× | 1.01× | **1.02×** | 1.01× | 5.0 | OK |
| `midas-debt` + `golden-catalyst` | Axolotl | 1.08× | 1.00× | **1.08×** | 1.00× | 2.0 | RUNAWAY_PAIR |
| `midas-debt` + `money-cannon` | Plump Pig | 0.96× | 0.95× | **0.91×** | 1.00× | 3.0 | RUNAWAY_PAIR |
| `high-tide` + `golden-catalyst` | Axolotl | 1.02× | 1.00× | **1.01×** | 0.99× | 5.5 | OK |
| `optic-focus` + `northern-lights` | Emperor Penguin | 1.01× | 0.99× | **0.99×** | 0.99× | 5.0 | OK |
| `living-mountain` + `omega-anvil` | Cairn Turtle | 1.03× | 1.04× | **1.06×** | 0.99× | 4.5 | OK |
| `midas-debt` + `powder-purse` | Axolotl | 1.05× | 1.02× | **1.05×** | 0.98× | 2.0 | RUNAWAY_PAIR |
| `bulwark-bash` + `aegis-nova` | Corgi | 1.05× | 1.01× | **1.04×** | 0.98× | 3.5 | OK |
| `glass-furnace` + `high-tide` | Axolotl | 1.04× | 1.02× | **1.03×** | 0.97× | 5.0 | OK |
| `gilded-ember` + `eternal-flame` | Ember Tiger | 0.98× | 1.03× | **0.97×** | 0.96× | 11.5 | OK |
| `mark-dominion` + `chain-bounty` | Monkey | 1.02× | 1.03× | **1.00×** | 0.95× | 7.0 | OK |
| `candy-cannon` + `confetti-nova` | Corgi | 1.07× | 1.03× | **1.04×** | 0.94× | 7.5 | OK |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **REGRESSION** · Cleared Main Climb: **NO** (F2/6) · Total Combat: **129s** (2.1m vs. v0.1.480 18.2m F5 loss!) · Sets: 20 · Peak Chain: **454**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 3 | 14.1s | 77% | 238 | 650 | 290 |
| F2 | YES | 5 | 28.2s | 60% | 398 | 1980 | 454 |
| F3 | NO | 12 | 87.1s | 0% | 135 | 9170 | 262 |

## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)

Verdict: **REGRESSION** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **121s** · Sets: 19 · Peak Chain: **110901**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 2 | 6.1s | 89% | 255 | 380 | 319 |
| F2 | YES | 3 | 12.9s | 79% | 342 | 900 | 440 |
| F3 | YES | 5 | 33.4s | 55% | 803 | 3900 | 1209 |
| F4 | YES | 3 | 19.3s | 77% | 3835 | 11500 | 3901 |
| F5 | YES | 3 | 21.5s | 77% | 8055 | 23500 | 10832 |
| F6 | YES | 3 | 27.4s | 62% | 68405 | 180000 | 110901 |

## Wife PostHog Regression Probes (Cairn Turtle F6 · Sly Fox 3T · Orange Tabby 2-Heart)

| Probe | Hero | Seeds | Clears | Key Survival | Extra | Verdict |
|---|---|---|---:|---:|---|---|
| Cairn Turtle F6 (#68371/#91333 class · calibrated_human) | Cairn Turtle | 68371, 91333 (+4) | **6/6** (100%) | F5+ reach: 100% | s4=0: 1% · 0T/0H | **PASS** |
| Sly Fox 3T (#49104/#34904 class · calibrated_human) | Sly Fox | 49104, 34904 (+4) | **2/6** (33%) | F1–F4 3T survival: 50% | 4T/0H | **REGRESSION** |
| Orange Tabby 2-Heart (#43864 class · <=2H Blood Shop) | Orange Tabby | 43864, 43865 (+4) | **4/6** (67%) | F3 survival: 83% | 2T/0H | **PASS** |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Bonsai Sapling | T2 | 2.75× | 1.11× | 1.17× | 1.06× | 50% | RUNAWAY_OP |
| Bowling Ball | T2 | 2.53× | 1.95× | 1.66× | 1.17× | 25% | RUNAWAY_OP |
| Neat Freak | T1 | 2.51× | 1.29× | 1.39× | 1.08× | 25% | RUNAWAY_OP |
| Card Lasso | T2 | 2.46× | 1.67× | 1.67× | 1.00× | 0% | RUNAWAY_OP |
| Sniper Lens | T3 | 2.29× | 2.17× | 1.59× | 1.37× | 25% | DEAD_EVO_BRANCH |
| Prism Compass | T3 | 2.09× | 2.18× | 1.67× | 1.30× | 0% | OK |
| Piñata | T2 | 2.06× | 1.63× | 1.97× | 1.21× | 0% | OK |
| Aegis Ward | T2 | 1.93× | 1.17× | 1.41× | 1.21× | 0% | OK |
| Proximity Mine | T2 | 1.90× | 1.56× | 1.68× | 1.07× | 0% | OK |
| Paint Roller | T1 | 1.85× | 1.80× | 1.08× | 1.66× | 0% | DEAD_EVO_BRANCH |
| Mirror Shard | T2 | 1.83× | 1.71× | 1.74× | 1.02× | 0% | OK |
| World Brush | T3 | 1.79× | 1.22× | 1.51× | 1.24× | 0% | OK |
| Falling Tiles | T1 | 1.75× | 1.37× | 1.39× | 1.02× | 0% | OK |
| Field Stone | T1 | 1.75× | 2.20× | 1.22× | 1.81× | 0% | DEAD_EVO_BRANCH |
| Understudy | T3 | 1.67× | 1.29× | 1.58× | 1.22× | 0% | OK |
| Greedy Chest | T2 | 1.61× | 2.41× | 1.96× | 1.23× | 0% | OK |
| Magnet | T1 | 1.60× | 1.90× | 1.74× | 1.09× | 0% | OK |
| Prismatic Ray | T2 | 1.60× | 1.66× | 1.80× | 1.08× | 0% | OK |
| Link Stone | T1 | 1.56× | 1.68× | 1.72× | 1.03× | 0% | OK |
| Golden Goose | T2 | 1.56× | 1.84× | 1.50× | 1.22× | 0% | OK |
| Trash Compactor | T2 | 1.53× | 1.91× | 1.15× | 1.66× | 0% | DEAD_EVO_BRANCH |
| Oil Canister | T1 | 1.45× | 1.50× | 1.84× | 1.23× | 0% | OK |
| Snowball | T1 | 1.44× | 1.66× | 1.81× | 1.09× | 0% | OK |
| Twin Seed | T2 | 1.44× | 1.86× | 2.14× | 1.15× | 0% | OK |
| Mirror Splitter | T1 | 1.43× | 1.75× | 1.42× | 1.24× | 0% | OK |
| War Drum | T1 | 1.42× | 1.50× | 1.40× | 1.07× | 0% | OK |
| Blast Powder | T1 | 1.39× | 1.68× | 1.75× | 1.04× | 0% | OK |
| Clone Mirror | T2 | 1.33× | 2.72× | 2.80× | 1.03× | 0% | OK |
| Overvolt Coil | T3 | 1.32× | 2.02× | 2.00× | 1.01× | 0% | OK |
| Crossbow Sight | T2 | 1.23× | 2.00× | 2.56× | 1.28× | 0% | OK |
| Wild Card | T2 | 1.20× | 1.10× | 1.08× | 1.02× | 0% | OK |
| Keen Dagger | T1 | 1.19× | 1.64× | 1.40× | 1.17× | 0% | OK |
| Echo Stone | T3 | 1.18× | 1.81× | 1.77× | 1.02× | 0% | OK |
| Chaos Shard | T2 | 1.14× | 1.26× | 2.05× | 1.63× | 0% | DEAD_EVO_BRANCH |
| Rally Horn | T2 | 1.01× | 2.36× | 1.68× | 1.41× | 0% | DEAD_EVO_BRANCH |
| Flint Spark | T1 | 1.00× | 2.37× | 2.10× | 1.12× | 0% | OK |

## Phase-1 Iconic Cross-Unions (30 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.19× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.54× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.27× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.29× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 0.99× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.20× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.48× | OK |
| Streamer Piñata | pinata + link-stone | 1.16× | OK |
| Sonic Boom | echo-stone + war-drum | 1.20× | OK |
| Mural Master | paint-roller + world-brush | 1.37× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.19× | OK |
| Bounty Corral | card-lasso + magnet | 1.26× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.42× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.30× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.15× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.26× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.23× | OK |
| Twin Joker | wild-card + understudy | 1.15× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.24× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.46× | OK |
| Woven Grid | neat-freak + link-stone | 1.35× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.23× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.61× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.19× | OK |
| Storm Magnet | magnet + overvolt-coil | 1.05× | OK |
| Confetti Keg | pinata + blast-powder | 1.22× | OK |
| Voltaic Tether | rally-horn + link-stone | 1.02× | OK |
| Pinball Tether | chaos-shard + link-stone | 1.19× | OK |
| Iron Press | trash-compactor + aegis-ward | 1.34× | OK |
| Fiesta Mural | pinata + world-brush | 1.10× | OK |

## Flagged Relics (5 / 124)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|
| Unique Purist (`unique-purist`) | T3 | 1.51× | 1.57× | 3.13× | 0 | UNIVERSAL_SOUP_OP |
| Glass Furnace (`glass-furnace`) | T4 | 1.28× | 1.59× | 1.84× | 0 | UNIVERSAL_SOUP_OP |
| Tardigrade Ward (`tardigrade-shell`) | T2 | 1.03× | 1.05× | 1.03× | 0 | DEAD_ITEM |
| Hot Spot (`hot-spot`) | T2 | 1.02× | 1.78× | 1.16× | 87 | UNIVERSAL_SOUP_OP |
| Midas Debt (`midas-debt`) | T3 | 0.70× | 0.53× | 0.71× | 0 | TRAP |

## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (80 trials · 21 findings)

| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon) | 100% | 3.0 | 91% | 100% | 454946 | 8.0 | Boss blowout (3 avg Sets < 4, 91% clock left) |
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 4.5 | 84% | 100% | 550504 | 8.0 | Boss clock blowout (84% clock left in 4.5 Sets) |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 7.5 | 60% | 25% | 405812 | 8.0 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 100% | 6.8 | 78% | 50% | 336307 | 7.5 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 2.3 | 88% | 100% | 880994 | 8.0 | Boss blowout (2.25 avg Sets < 4, 88% clock left) |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 100% | 5.3 | 83% | 75% | 1527480 | 8.0 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 3.5 | 83% | 75% | 867237 | 8.0 | Boss blowout (3.5 avg Sets < 4, 83% clock left) |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas) | 75% | 2.0 | 91% | 100% | 11494109 | 7.3 | Boss blowout (2 avg Sets < 4, 91% clock left) |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 3.5 | 88% | 100% | 6862424 | 7.3 | Boss blowout (3.5 avg Sets < 4, 88% clock left) |
| Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless) | 100% | 8.5 | 75% | 50% | 469336 | 7.5 | OK |
| Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace) | 100% | 8.3 | 60% | 0% | 716434 | 7.5 | OK |
| Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin) | 100% | 9.3 | 63% | 0% | 237678 | 7.8 | OK |
| Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance) | 100% | 5.5 | 82% | 75% | 625854 | 8.0 | OK |
| Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip) | 100% | 6.0 | 73% | 25% | 883290 | 8.0 | OK |
| Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst) | 100% | 6.3 | 73% | 50% | 875790 | 8.0 | OK |
| Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Glass Lance) | 100% | 4.8 | 83% | 75% | 258339 | 8.0 | Boss clock blowout (83% clock left in 4.75 Sets) |
| Mark Storm (Monkey + Magnet + Mark Spread + Mark Dominion + Chain Bounty) | 100% | 8.3 | 64% | 25% | 565768 | 7.5 | OK |
| Sticky Confetti Bomb (Corgi + Pinata + Double-Dip Sap + Candy Cannon + Confetti Nova) | 100% | 6.8 | 80% | 100% | 1009274 | 8.0 | OK |
| Tiny Board Fortress (Panda + Aegis Ward + Pressure Cooker + Bulwark Bash + Aegis Nova) | 100% | 3.8 | 82% | 75% | 399440 | 8.0 | Boss blowout (3.75 avg Sets < 4, 82% clock left) |
| Pinball Tether (Platypus + Chaos Shard + Super Ball + Kinetic Coil + Web Conductor) | 100% | 4.0 | 80% | 75% | 554610 | 8.0 | Boss clock blowout (80% clock left in 4 Sets) |
| Storm Capacitor (Capybara + Overvolt + Static Mint + Arc Conductor + Storm Capacitor) | 100% | 3.0 | 91% | 100% | 6679168 | 7.3 | Boss blowout (3 avg Sets < 4, 91% clock left) |
