# Summit Peak 7-Pillar Balance Report (standard)

Generated: 2026-12-30T03:37:52.638Z · Seed Offset: 0 · Total Simulated Climbs: **6658**

## Executive Health Scorecard: **66 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration & Habit Realism | 10 / 10 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 11 / 15 |
| 3. Difficulty × Pace Curve & Multi-Path Parity | 15 / 15 |
| 4. 15-Hero Parity | 4 / 15 |
| 5. 14-Archetype Parity & Shop Reachability (Gates B + C) | 12 / 20 |
| 6. 36-Weapon, 72-Evo Branch & Union Craft | 12 / 15 |
| 7. Relic Honesty (127), Pacing & Red-Team | 2 / 10 |

### Hard Failures
- **FAIL:** Hero Parity (calibrated_human Std): spread 33.3pp > 22pp (Corgi 96% vs Panda 63%).

### Tuning Outliers to Address Next
- Red-Team pacing alert [crit-overdrive]: Boss blowout (3.25 avg Sets < 4, 87% clock left)
- Red-Team pacing alert [pure-laser-penguin]: Boss blowout (3.5 avg Sets < 4, 85% clock left)
- Red-Team pacing alert [links-coins-bombs]: Boss clock blowout (80% clock left in 4.5 Sets)
- Red-Team pacing alert [pig-coin-looper]: Boss blowout (2.5 avg Sets < 4, 83% clock left)
- Red-Team pacing alert [tiny-board-fortress]: Boss blowout (3 avg Sets < 4, 81% clock left)
- Combo Hunter blowout [Plump Pig + flint-spark + rainbow-mint/immortal-bloom/black-market]: Floor-6 Boss <=2-Set blowout (2 matches, 86% clock left!)
- Combo Hunter blowout [Plump Pig + sniper-lens + rainbow-mint/immortal-bloom/gilded-deck]: Floor-6 Boss <=2-Set blowout (2 matches, 81% clock left!)
- Combo Hunter blowout [Plump Pig + blast-powder + rainbow-mint/immortal-bloom/dread-banner]: Floor-6 Boss <=2-Set blowout (2 matches, 92% clock left!)
- Combo Hunter blowout [Plump Pig + sniper-lens + rainbow-mint/immortal-bloom/golden-catalyst]: Floor-6 Boss <=2-Set blowout (2 matches, 95% clock left!)
- Combo Hunter blowout [Plump Pig + sniper-lens + rainbow-mint/immortal-bloom/bulwark-bash]: Floor-6 Boss <=2-Set blowout (2 matches, 89% clock left!)
- Gate C RUNAWAY_OP [lasers]: power=1.15×, Boss=5.5 Sets, Blowout=42%.
- Gate C RUNAWAY_OP [fire]: power=1.14×, Boss=4.5 Sets, Blowout=46%.
- Gate C RUNAWAY_OP [marks]: power=1.15×, Boss=5.2 Sets, Blowout=38%.
- Gate C RUNAWAY_OP [compact_shields]: power=1.02×, Boss=6.6 Sets, Blowout=27%.
- Experience Pacing: Standard F3 too easy (62% clock left vs 15–42% target, 31% blowouts, 4.7 avg Sets).
- Experience Pacing: Standard F4 too easy (52% clock left vs 15–42% target, 24% blowouts, 5.2 avg Sets).
- Experience Pacing: Standard F5 too easy (59% clock left vs 15–42% target, 33% blowouts, 6.4 avg Sets).
- Synergy Epistasis runaway: midas-debt + powder-purse on Axolotl (pairLift=1.05×, epistasis=1.03×, F6=2.5 Sets).
- Synergy Epistasis runaway: candy-cannon + confetti-nova on Corgi (pairLift=1.07×, epistasis=1.02×, F6=3 Sets).
- Synergy Epistasis runaway: midas-debt + money-cannon on Plump Pig (pairLift=1.05×, epistasis=0.96×, F6=3 Sets).
- Pillar 2 Hero share 42.6% outside 20–35% target band.
- Pillar 4 Honest Hero Parity spread 33.3pp (top=Corgi 96%, bottom=Panda 63%).

## Pillar 1 — Multi-Persona PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 6.3% / 10% cap · CalHuman Mistake Rate: 7.4% · Hint Rate: 4.1%)

| Human Persona | 2T Sim / Target (Drift) | 3T Sim / Target (Drift) | 4T Sim / Target (Drift) | Max Drift | Verdict |
|---|---|---|---|---:|---|
| `calibrated_human` | 4150ms / 4188ms (0.9%) | 5459ms / 5500ms (0.7%) | 8084ms / 8438ms (4.2%) | **4.2%** | PASS |
| `zero_reroll_casual` | 4269ms / 4188ms (1.9%) | 5656ms / 5500ms (2.8%) | 7903ms / 8438ms (6.3%) | **6.3%** | PASS |
| `slow_accurate` | 4680ms / 4900ms (4.5%) | 6344ms / 6450ms (1.6%) | 9408ms / 9700ms (3%) | **4.5%** | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **45** · Single Relic Dominance: **prism-shard (3.4%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **42.6%** | 20% – 35% | 7% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **32.3%** | 30% – 45% | 41.5% | PASS |
| Relics, Deck & Board Forge | **25.1%** | 25% – 40% | 22.7% (Base 28.7%) | PASS |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 9pt** (Cap <= 12pt) · Chal 7pt · BB 20pt · BlindSoup Std: **7%** (<25% cap) · ZeroReroll Unspent Coins: **15.8%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 45 | **73%** | 75–94% | 5.4 | 24149 | 34.6s | 3.6% | 1.1 | 2.8 | 1.0 | TUNE |
| standard | Dual2Bot | 45 | **67%** | 75–94% | 5.3 | 22961 | 35.1s | 3.4% | 0.8 | 2.8 | 1.0 | TUNE |
| standard | LooperBot | 45 | **76%** | 75–94% | 5.5 | 23393 | 35.8s | 3% | 1.0 | 3.1 | 0.8 | PASS |
| standard | VeteranEconBot | 45 | **100%** | 88–100% | 6.0 | 86996 | 22s | 2.2% | 0.0 | 3.2 | 0.8 | PASS |
| standard | ZeroRerollHumanBot | 45 | **69%** | 60–85% | 5.2 | 22352 | 38.2s | 15.8% | 1.2 | 2.4 | 0.9 | PASS |
| standard | BlindSoupBot | 45 | **7%** | 0–18% | 3.0 | 10297 | 45.4s | 42.5% | 2.3 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 30 | **80%** | 55–74% | 5.6 | 44727 | 38s | 2.1% | 1.0 | 3.4 | 0.9 | TUNE |
| challenging | Dual2Bot | 30 | **77%** | 55–74% | 5.6 | 28621 | 40.6s | 2.5% | 1.2 | 3.5 | 1.0 | TUNE |
| challenging | LooperBot | 30 | **73%** | 55–74% | 5.5 | 30312 | 38.7s | 2.5% | 0.8 | 3.5 | 0.7 | PASS |
| challenging | VeteranEconBot | 30 | **100%** | 70–92% | 6.0 | 36588 | 22.1s | 2.2% | 0.0 | 3.8 | 1.0 | TUNE |
| challenging | ZeroRerollHumanBot | 30 | **67%** | 35–60% | 5.3 | 23523 | 42s | 14.1% | 1.4 | 2.7 | 1.2 | TUNE |
| challenging | BlindSoupBot | 30 | **17%** | 0–8% | 3.0 | 21781 | 44s | 36.2% | 2.4 | 0.0 | 0.0 | TUNE |
| big_brain | Pure1Bot | 30 | **60%** | 40–62% | 5.3 | 40018 | 46.1s | 2.4% | 2.1 | 2.8 | 0.8 | PASS |
| big_brain | Dual2Bot | 30 | **63%** | 40–62% | 5.4 | 34372 | 46.9s | 2.4% | 1.9 | 2.9 | 0.7 | TUNE |
| big_brain | LooperBot | 30 | **43%** | 40–62% | 5.1 | 27465 | 47.9s | 3.5% | 1.9 | 2.8 | 0.8 | PASS |
| big_brain | VeteranEconBot | 30 | **93%** | 55–82% | 5.9 | 44304 | 29.4s | 2.1% | 0.0 | 2.7 | 0.9 | TUNE |
| big_brain | ZeroRerollHumanBot | 30 | **50%** | 20–45% | 4.9 | 36144 | 48.1s | 6.5% | 2.1 | 2.6 | 0.9 | TUNE |
| big_brain | BlindSoupBot | 30 | **10%** | 0–4% | 3.2 | 17577 | 55.1s | 38.2% | 2.8 | 0.0 | 0.0 | TUNE |

## Honest 15-Hero Parity Matrix (REAL Clear % · Independent Seeds: 24 Std / 12 Chal / 12 BB per Hero)

Calibrated Human Std Spread: **33.3pp** (Corgi **96%** vs Panda **63%**) · Chal Spread: **33.3pp** · BB Spread: **50pp** · Orange Tabby Sane (<=3H) **92%** vs Aggressive (<=7H) **96%** · Gate: **FAIL**

| Rank | Hero | CalHuman Std (Wilson 95% CI) | Slow Std | ZeroRR Std | Chal % | BB % | F1–F6 Deaths (Std) | Timeout/Heart | Hints@Loss | Status |
|---:|---|---|---:|---:|---:|---:|---|---|---:|---|
| 1 | March Hare | **92%** [74–98%] | 92% | 92% | 67% | 83% | F1:0 F2:0 F3:1 F4:0 F5:0 F6:1 | 1T / 1H (50% T) | 2.5 | **OK** |
| 2 | Corgi | **96%** [80–99%] | 83% | 67% | 83% | 58% | F1:0 F2:0 F3:0 F4:1 F5:0 F6:0 | 1T / 0H (100% T) | 5.0 | **OK** |
| 3 | Orange Tabby | **92%** [74–98%] | 92% | 75% | 75% | 58% | F1:0 F2:0 F3:0 F4:0 F5:0 F6:2 | 2T / 0H (100% T) | 0.5 | **OK** |
| 4 | Cairn Turtle | **83%** [64–93%] | 75% | 100% | 75% | 42% | F1:1 F2:0 F3:1 F4:1 F5:0 F6:1 | 3T / 1H (75% T) | 2.0 | **OK** |
| 5 | Crafty Platypus | **83%** [64–93%] | 67% | 92% | 75% | 58% | F1:0 F2:0 F3:0 F4:0 F5:1 F6:3 | 4T / 0H (100% T) | 1.8 | **OK** |
| 6 | Bandit Raccoon | **96%** [80–99%] | 58% | 58% | 83% | 58% | F1:0 F2:0 F3:0 F4:0 F5:1 F6:0 | 1T / 0H (100% T) | 1.0 | **OK** |
| 7 | Sleepy Sloth | **92%** [74–98%] | 75% | 75% | 67% | 50% | F1:0 F2:0 F3:2 F4:0 F5:0 F6:0 | 2T / 0H (100% T) | 3.0 | **OK** |
| 8 | Monkey | **83%** [64–93%] | 67% | 67% | 83% | 67% | F1:0 F2:0 F3:0 F4:0 F5:2 F6:2 | 4T / 0H (100% T) | 2.5 | **OK** |
| 9 | Axolotl | **88%** [69–96%] | 67% | 83% | 58% | 50% | F1:0 F2:0 F3:0 F4:0 F5:0 F6:3 | 3T / 0H (100% T) | 1.0 | **OK** |
| 10 | Emperor Penguin | **63%** [43–79%] | 92% | 83% | 75% | 67% | F1:0 F2:0 F3:1 F4:2 F5:5 F6:1 | 9T / 0H (100% T) | 2.3 | **OK** |
| 11 | Chill Capybara | **79%** [60–91%] | 83% | 75% | 58% | 33% | F1:1 F2:1 F3:1 F4:2 F5:0 F6:0 | 5T / 0H (100% T) | 2.6 | **OK** |
| 12 | Ember Tiger | **71%** [51–85%] | 100% | 67% | 50% | 58% | F1:1 F2:1 F3:0 F4:2 F5:0 F6:3 | 7T / 0H (100% T) | 2.1 | **OK** |
| 13 | Plump Pig | **83%** [64–93%] | 58% | 33% | 67% | 67% | F1:0 F2:0 F3:1 F4:3 F5:0 F6:0 | 3T / 1H (75% T) | 2.5 | **WEAK** |
| 14 | Panda | **63%** [43–79%] | 75% | 75% | 67% | 42% | F1:0 F2:0 F3:3 F4:0 F5:2 F6:4 | 8T / 1H (89% T) | 1.3 | **OK** |
| 15 | Sly Fox | **75%** [55–88%] | 33% | 83% | 58% | 50% | F1:0 F2:0 F3:2 F4:2 F5:1 F6:1 | 6T / 0H (100% T) | 2.3 | **WEAK** |

## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)

| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| standard | F1 | 100% | 2.8 (1) | 16.5s | 198 | **71%** | 51% | 7% | OK | 241 |
| standard | F2 | 98% | 3.5 (1) | 20.4s | 419 | **71%** | 28% | 8% | TUNE | 552 |
| standard | F3 | 98% | 4.7 (2) | 29.2s | 981 | **62%** | 31% | 6% | TUNE | 1698 |
| standard | F4 | 94% | 5.2 (1) | 40.4s | 2556 | **52%** | 24% | 15% | OK | 4081 |
| standard | F5 | 89% | 6.4 (1) | 43.3s | 4598 | **59%** | 33% | 17% | TUNE | 7187 |
| standard | F6 | 89% | 8.0 (2) | 68.4s | 23500 | **49%** | 13% | 22% | OK | 55696 |
| challenging | F1 | 100% | 3.2 (1) | 17.2s | 187 | **69%** | 43% | 0% | OK | 246 |
| challenging | F2 | 100% | 4.1 (2) | 21.4s | 398 | **68%** | 14% | 6% | OK | 548 |
| challenging | F3 | 97% | 5.5 (2) | 35.2s | 933 | **52%** | 16% | 13% | OK | 1627 |
| challenging | F4 | 99% | 6.2 (2) | 40.7s | 2532 | **49%** | 12% | 15% | OK | 4185 |
| challenging | F5 | 91% | 7.1 (2) | 53.6s | 4681 | **46%** | 24% | 28% | OK | 8284 |
| challenging | F6 | 88% | 8.3 (2) | 71.4s | 34532 | **48%** | 14% | 23% | OK | 95862 |
| big_brain | F1 | 100% | 3.2 (1) | 23.7s | 350 | **63%** | 33% | 7% | OK | 450 |
| big_brain | F2 | 100% | 4.4 (2) | 30.9s | 752 | **58%** | 13% | 17% | OK | 1080 |
| big_brain | F3 | 100% | 4.4 (2) | 36.6s | 2493 | **55%** | 31% | 18% | OK | 5092 |
| big_brain | F4 | 90% | 4.8 (2) | 47.7s | 7431 | **53%** | 27% | 15% | OK | 11954 |
| big_brain | F5 | 90% | 6.0 (2) | 61.5s | 11014 | **42%** | 10% | 30% | OK | 19137 |
| big_brain | F6 | 68% | 9.9 (3) | 91.2s | 33957 | **40%** | 12% | 42% | OK | 64749 |

## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)

| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| standard | Calibrated Human (Median) | 360 | **83%** | 5.6 | **56%** | 7.2 | 33.9s | 26% | 16% |
| standard | Veteran Expert (Nathan Pace) | 30 | **97%** | 6.0 | **71%** | 7.4 | 22.8s | 55% | 2% |
| standard | Slow & Careful (Casual) | 180 | **74%** | 5.4 | **53%** | 6.3 | 36.8s | 22% | 17% |
| standard | Fast & Sloppy (High Mistakes) | 30 | **93%** | 5.9 | **67%** | 8.0 | 24.4s | 42% | 4% |
| standard | Zero-Reroll Casual | 180 | **75%** | 5.4 | **54%** | 7.8 | 35.9s | 20% | 15% |
| challenging | Calibrated Human (Median) | 180 | **69%** | 5.3 | **52%** | 7.1 | 37.5s | 21% | 20% |
| challenging | Veteran Expert (Nathan Pace) | 30 | **100%** | 6.0 | **70%** | 6.9 | 22.7s | 53% | 7% |
| challenging | Slow & Careful (Casual) | 90 | **60%** | 5.0 | **47%** | 7.3 | 41.3s | 16% | 27% |
| challenging | Fast & Sloppy (High Mistakes) | 30 | **93%** | 5.9 | **66%** | 8.6 | 26s | 42% | 12% |
| challenging | Zero-Reroll Casual | 90 | **57%** | 4.9 | **47%** | 8.5 | 41.9s | 13% | 23% |
| big_brain | Calibrated Human (Median) | 180 | **56%** | 5.1 | **50%** | 7.9 | 45.8s | 18% | 22% |
| big_brain | Veteran Expert (Nathan Pace) | 30 | **90%** | 5.9 | **63%** | 10.3 | 33.1s | 36% | 6% |
| big_brain | Slow & Careful (Casual) | 90 | **39%** | 4.5 | **44%** | 7.8 | 49.9s | 14% | 29% |
| big_brain | Fast & Sloppy (High Mistakes) | 30 | **80%** | 5.7 | **63%** | 10.3 | 32.4s | 35% | 13% |
| big_brain | Zero-Reroll Casual | 90 | **49%** | 4.7 | **47%** | 8.7 | 47.9s | 14% | 28% |

## Gate B — Monte-Carlo Shop Reachability (300 climbs/cell · Verdict: **PASS**)

Shop-2 Blackout: **0%** (avg **1.3** non-sig relics) · Full-Belt Buy & Fuse: Panda **50%**, 6-Slot **31%** · Non-Coin Coin-Relic Share: **23%**

| Archetype | Cohort | RR | P(>=1 by S3) | P(>=2 in 5S) | Whiff % | Avg Seen | S2 Non-Sig | Verdict |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Lasers & Rainbows | Emperor Penguin | 1 | 99% | 98% | **0%** | 3.8 | 1.2 (0% bo) | PASS |
| Lasers & Rainbows | Neutral Pivot | 1 | 98% | 96% | **0%** | 3.5 | 2.1 (0% bo) | PASS |
| Explosions & Blast | Panda | 1 | 97% | 92% | **1%** | 3.1 | 1.6 (0% bo) | PASS |
| Explosions & Blast | Neutral Pivot | 1 | 94% | 89% | **1%** | 2.9 | 2.1 (0% bo) | PASS |
| Fire & Oil Wildfire | Ember Tiger | 1 | 94% | 90% | **0%** | 2.9 | 1.3 (0% bo) | PASS |
| Fire & Oil Wildfire | Neutral Pivot | 1 | 96% | 94% | **1%** | 3.1 | 2 (0% bo) | PASS |
| Lightning Bolts | Chill Capybara | 1 | 98% | 98% | **0%** | 4.1 | 1.3 (0% bo) | PASS |
| Lightning Bolts | Neutral Pivot | 1 | 100% | 99% | **0%** | 4.3 | 2.1 (0% bo) | PASS |
| Board Marks | Monkey | 1 | 95% | 90% | **0%** | 3.1 | 1.3 (0% bo) | PASS |
| Board Marks | Neutral Pivot | 1 | 98% | 96% | **1%** | 3.6 | 2.2 (0% bo) | PASS |
| Piñata & Sticky | Corgi | 1 | 87% | 84% | **3%** | 2.9 | 1.3 (0% bo) | PASS |
| Piñata & Sticky | Neutral Pivot | 1 | 91% | 90% | **1%** | 3 | 2 (0% bo) | PASS |
| Deck-Craft & Foils | Corgi | 1 | 89% | 90% | **1%** | 3.2 | 1.2 (0% bo) | PASS |
| Deck-Craft & Foils | Neutral Pivot | 1 | 96% | 93% | **0%** | 3.6 | 1.8 (0% bo) | PASS |
| Orchard Harvest | Plump Pig | 1 | 63% | 58% | **13%** | 1.8 | 1.3 (0% bo) | TUNE |
| Orchard Harvest | Neutral Pivot | 1 | 57% | 51% | **15%** | 1.7 | 1.7 (0% bo) | TUNE |
| Echo & Replays | Axolotl | 1 | 85% | 90% | **1%** | 3.1 | 1.3 (0% bo) | PASS |
| Echo & Replays | Neutral Pivot | 1 | 79% | 81% | **2%** | 2.6 | 2.1 (0% bo) | PASS |
| Precision Crit | March Hare | 1 | 96% | 95% | **0%** | 3.6 | 1.3 (0% bo) | PASS |
| Precision Crit | Neutral Pivot | 1 | 100% | 98% | **0%** | 3.8 | 2.1 (0% bo) | PASS |
| Spot Power & Anvil | Cairn Turtle | 1 | 78% | 76% | **5%** | 2.4 | 1.3 (0% bo) | TUNE |
| Spot Power & Anvil | Neutral Pivot | 1 | 82% | 81% | **4%** | 2.6 | 2.2 (0% bo) | PASS |
| Links & Pinball Bounce | Orange Tabby | 1 | 83% | 66% | **4%** | 2.1 | 1.2 (0% bo) | TUNE |
| Links & Pinball Bounce | Neutral Pivot | 1 | 100% | 100% | **0%** | 4.5 | 2.2 (0% bo) | PASS |
| Economy & Coin Converters | Plump Pig | 1 | 98% | 98% | **0%** | 4.4 | 1.3 (0% bo) | PASS |
| Economy & Coin Converters | Neutral Pivot | 1 | 96% | 97% | **1%** | 4.1 | 2 (0% bo) | PASS |
| Compact Board & Shield Fortress | Corgi | 1 | 76% | 67% | **7%** | 2.1 | 1.3 (0% bo) | TUNE |
| Compact Board & Shield Fortress | Neutral Pivot | 1 | 97% | 95% | **0%** | 3.5 | 2 (0% bo) | PASS |

### T3/T4 Craft Sight Rates (5 Shops, 1 rr/shop)

| Craft | Tier | Sight % (1rr) | Avg Seen/Run | Verdict |
|---|---:|---:|---:|---|
| 2 Trait Wilds (`craft-wild-2`) | T3 | **19%** | 0.20 | PASS |
| Prism Stamp ×3 (`craft-prism-3`) | T3 | **22%** | 0.25 | PASS |
| Mirror Stamp ×3 (`craft-mirror-3`) | T3 | **20%** | 0.23 | PASS |
| Time Crystal ×3 (`craft-time-3`) | T3 | **23%** | 0.27 | PASS |
| Retrigger Pack (`craft-retrigger`) | T4 | **35%** | 0.42 | PASS |
| Echo Well (`craft-echo-well`) | T3 | **25%** | 0.28 | PASS |

## Gate C — 14-Archetype Paired Ceiling vs Natural-Shop Matrix

| Diff / Pace | Archetype | Power | Ceil % | Native % | Pivot % | Gap | Unanch % | F1→F6 Slope | F6 DPM (p10/p50/p90) | Boss Sets | Clock % | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---|
| standard/average | Lasers & Rainbows | **1.15×** | 88% | 100% | 50% | -12pt | 38% | 105→27016 (257.3×) | 112690/208571/429060 | 5.5 | 60% | **RUNAWAY_OP** |
| standard/average | Explosions & Blast | **1.09×** | 100% | 88% | 63% | +12pt | — | 170→21501 (126.5×) | 110772/132250/198982 | 6.5 | 47% | **OK** |
| standard/average | Fire & Oil Wildfire | **1.14×** | 88% | 100% | 50% | -12pt | 63% | 78→39474 (506.1×) | 176594/322747/742688 | 4.5 | 64% | **RUNAWAY_OP** |
| standard/average | Lightning Bolts | **1.08×** | 75% | 100% | 13% | -25pt | 0% | 80→28538 (356.7×) | 147725/284556/666166 | 6.6 | 58% | **OK** |
| standard/average | Board Marks | **1.15×** | 100% | 88% | 63% | +12pt | — | 132→35619 (269.8×) | 101056/279053/738440 | 5.2 | 56% | **RUNAWAY_OP** |
| standard/average | Piñata & Sticky | **1.16×** | 100% | 88% | 63% | +12pt | — | 114→26395 (231.5×) | 118681/220126/613062 | 5.8 | 54% | **OK** |
| standard/average | Deck-Craft & Foils | **1.10×** | 88% | 88% | 25% | 0pt | — | 154→17764 (115.3×) | 50461/124321/222703 | 10.0 | 53% | **OK** |
| standard/average | Orchard Harvest | **1.10×** | 100% | 75% | 38% | +25pt | — | 98→37167 (379.3×) | 105915/231361/610523 | 5.7 | 52% | **OK** |
| standard/average | Echo & Replays | **1.16×** | 100% | 88% | 88% | +12pt | — | 148→22075 (149.2×) | 91226/184568/305157 | 6.7 | 55% | **OK** |
| standard/average | Precision Crit | **1.15×** | 100% | 100% | 63% | 0pt | — | 59→15859 (268.8×) | 37861/105763/255786 | 8.5 | 51% | **OK** |
| standard/average | Spot Power & Anvil | **1.00×** | 88% | 75% | 50% | +13pt | — | 68→26701 (392.7×) | 80477/226031/420984 | 6.6 | 53% | **OK** |
| standard/average | Links & Pinball Bounce | **1.13×** | 100% | 88% | 25% | +12pt | — | 76→21761 (286.3×) | 55167/179473/268975 | 7.3 | 53% | **OK** |
| standard/average | Economy & Coin Converters | **1.12×** | 88% | 100% | 63% | -12pt | — | 155→43001 (277.4×) | 75863/273027/741799 | 6.2 | 50% | **OK** |
| standard/average | Compact Board & Shield Fortress | **1.02×** | 75% | 75% | 63% | 0pt | — | 157→23769 (151.4×) | 101610/198387/310875 | 6.6 | 50% | **RUNAWAY_OP** |
| standard/slow | Lasers & Rainbows | **1.29×** | 88% | 100% | 38% | -12pt | 63% | 106→16464 (155.3×) | 80056/116657/303037 | 7.2 | 50% | **OK** |
| standard/slow | Explosions & Blast | **1.13×** | 75% | 75% | 75% | 0pt | — | 158→28096 (177.8×) | 89269/173173/269729 | 6.2 | 38% | **OK** |
| standard/slow | Fire & Oil Wildfire | **1.24×** | 88% | 88% | 63% | 0pt | 63% | 78→32525 (417.0×) | 75682/201174/768664 | 5.2 | 55% | **OK** |
| standard/slow | Lightning Bolts | **1.09×** | 88% | 50% | 13% | +38pt | 0% | 84→19453 (231.6×) | 46099/202897/230889 | 7.2 | 39% | **SHOP_STARVED** |
| standard/slow | Board Marks | **1.18×** | 100% | 50% | 50% | +50pt | — | 119→39199 (329.4×) | 71491/235171/423111 | 4.3 | 48% | **SHOP_STARVED** |
| standard/slow | Piñata & Sticky | **1.29×** | 88% | 100% | 50% | -12pt | — | 106→26522 (250.2×) | 117668/164587/287793 | 6.8 | 56% | **OK** |
| standard/slow | Deck-Craft & Foils | **1.23×** | 100% | 75% | 13% | +25pt | — | 160→19260 (120.4×) | 22637/117416/286442 | 6.0 | 49% | **OK** |
| standard/slow | Orchard Harvest | **1.02×** | 75% | 63% | 25% | +12pt | — | 52→53480 (1028.5×) | 116769/187889/710820 | 4.1 | 49% | **OK** |
| standard/slow | Echo & Replays | **1.20×** | 88% | 75% | 75% | +13pt | — | 139→21175 (152.3×) | 75269/135272/212858 | 6.8 | 50% | **OK** |
| standard/slow | Precision Crit | **1.17×** | 100% | 75% | 25% | +25pt | — | 65→23715 (364.9×) | 61490/111779/301659 | 6.8 | 42% | **OK** |
| standard/slow | Spot Power & Anvil | **1.20×** | 75% | 100% | 13% | -25pt | — | 73→21020 (287.9×) | 103977/140621/184227 | 8.4 | 41% | **OK** |
| standard/slow | Links & Pinball Bounce | **1.26×** | 100% | 75% | 13% | +25pt | — | 83→18697 (225.3×) | 53347/113125/147910 | 8.3 | 48% | **OK** |
| standard/slow | Economy & Coin Converters | **1.00×** | 63% | 63% | 38% | 0pt | — | 161→29637 (184.1×) | 38520/176355/461345 | 6.9 | 47% | **OK** |
| standard/slow | Compact Board & Shield Fortress | **1.27×** | 88% | 88% | 63% | 0pt | — | 163→21210 (130.1×) | 52131/140673/235049 | 7.0 | 53% | **OK** |
| standard/fast | Lasers & Rainbows | **1.08×** | 100% | 100% | 88% | 0pt | 88% | 104→18672 (179.5×) | 86965/167542/389809 | 9.6 | 66% | **OK** |
| standard/fast | Explosions & Blast | **1.07×** | 100% | 100% | 100% | 0pt | — | 156→17806 (114.1×) | 91002/202295/297998 | 9.2 | 58% | **OK** |
| standard/fast | Fire & Oil Wildfire | **1.10×** | 100% | 100% | 100% | 0pt | 100% | 77→38604 (501.4×) | 201630/304339/1506594 | 5.3 | 70% | **OK** |
| standard/fast | Lightning Bolts | **1.00×** | 88% | 88% | 100% | 0pt | 50% | 68→37703 (554.5×) | 184825/588153/1720454 | 6.4 | 67% | **OK** |
| standard/fast | Board Marks | **1.11×** | 100% | 100% | 100% | 0pt | — | 120→29059 (242.2×) | 165412/311422/522577 | 6.3 | 68% | **OK** |
| standard/fast | Piñata & Sticky | **1.10×** | 100% | 100% | 88% | 0pt | — | 124→31926 (257.5×) | 195817/357627/625911 | 5.8 | 69% | **OK** |
| standard/fast | Deck-Craft & Foils | **1.09×** | 100% | 100% | 88% | 0pt | — | 153→20606 (134.7×) | 111456/243615/415928 | 8.1 | 67% | **OK** |
| standard/fast | Orchard Harvest | **1.11×** | 100% | 100% | 75% | 0pt | — | 79→39250 (496.8×) | 220396/552065/956914 | 4.7 | 68% | **OK** |
| standard/fast | Echo & Replays | **1.09×** | 100% | 100% | 100% | 0pt | — | 147→19974 (135.9×) | 126955/236704/545169 | 7.6 | 72% | **OK** |
| standard/fast | Precision Crit | **1.08×** | 100% | 100% | 100% | 0pt | — | 64→23850 (372.7×) | 96097/239912/373151 | 8.2 | 66% | **OK** |
| standard/fast | Spot Power & Anvil | **1.05×** | 100% | 100% | 63% | 0pt | — | 69→16502 (239.2×) | 71540/166123/232513 | 10.4 | 57% | **OK** |
| standard/fast | Links & Pinball Bounce | **1.10×** | 100% | 100% | 88% | 0pt | — | 77→21019 (273.0×) | 111685/222354/448814 | 8.9 | 65% | **OK** |
| standard/fast | Economy & Coin Converters | **1.09×** | 100% | 100% | 100% | 0pt | — | 160→30440 (190.3×) | 153762/371688/992535 | 5.5 | 69% | **OK** |
| standard/fast | Compact Board & Shield Fortress | **1.10×** | 100% | 100% | 100% | 0pt | — | 158→19907 (126.0×) | 114215/203916/536693 | 8.7 | 66% | **OK** |
| challenging/average | Lasers & Rainbows | **1.62×** | 75% | 75% | 38% | 0pt | 25% | 100→26873 (268.7×) | 137434/241998/349922 | 7.0 | 62% | **RUNAWAY_OP** |
| challenging/average | Explosions & Blast | **1.38×** | 63% | 50% | 38% | +13pt | — | 186→26139 (140.5×) | 68050/167979/286778 | 8.1 | 41% | **OK** |
| challenging/average | Fire & Oil Wildfire | **1.66×** | 88% | 88% | 63% | 0pt | 50% | 91→44072 (484.3×) | 219507/265027/674686 | 4.7 | 58% | **RUNAWAY_OP** |
| challenging/average | Lightning Bolts | **1.00×** | 25% | 38% | 25% | -13pt | 0% | 73→37828 (518.2×) | 201607/337294/512878 | 5.4 | 47% | **SCALING_STARVED** |
| challenging/average | Board Marks | **1.81×** | 100% | 88% | 38% | +12pt | — | 134→31504 (235.1×) | 128512/256455/528409 | 6.2 | 49% | **RUNAWAY_OP** |
| challenging/average | Piñata & Sticky | **1.80×** | 100% | 88% | 63% | +12pt | — | 134→40069 (299.0×) | 105194/263026/718575 | 5.3 | 53% | **RUNAWAY_OP** |
| challenging/average | Deck-Craft & Foils | **1.58×** | 75% | 75% | 13% | 0pt | — | 153→27811 (181.8×) | 142713/253342/656838 | 6.9 | 55% | **RUNAWAY_OP** |
| challenging/average | Orchard Harvest | **1.62×** | 88% | 75% | 25% | +13pt | — | 63→50996 (809.5×) | 275980/320123/664581 | 4.9 | 50% | **RUNAWAY_OP** |
| challenging/average | Echo & Replays | **1.81×** | 100% | 88% | 75% | +12pt | — | 129→22669 (175.7×) | 136641/177907/332380 | 6.8 | 52% | **RUNAWAY_OP** |
| challenging/average | Precision Crit | **1.74×** | 88% | 100% | 75% | -12pt | — | 66→23334 (353.6×) | 94849/132697/248102 | 8.8 | 44% | **RUNAWAY_OP** |
| challenging/average | Spot Power & Anvil | **1.36×** | 38% | 63% | 0% | -25pt | — | 68→16057 (236.1×) | 48318/82631/144005 | 10.8 | 40% | **SCALING_STARVED** |
| challenging/average | Links & Pinball Bounce | **1.79×** | 100% | 88% | 0% | +12pt | — | 84→19745 (235.1×) | 49055/161388/244157 | 9.4 | 44% | **RUNAWAY_OP** |
| challenging/average | Economy & Coin Converters | **1.63×** | 88% | 75% | 50% | +13pt | — | 142→44493 (313.3×) | 41500/347883/631976 | 5.2 | 52% | **RUNAWAY_OP** |
| challenging/average | Compact Board & Shield Fortress | **1.63×** | 63% | 75% | 63% | -12pt | — | 179→23015 (128.6×) | 71404/173067/275100 | 8.1 | 51% | **RUNAWAY_OP** |
| big_brain/average | Lasers & Rainbows | **1.30×** | 63% | 38% | 25% | +25pt | 13% | 233→20932 (89.8×) | 43995/131030/306813 | 9.2 | 41% | **OK** |
| big_brain/average | Explosions & Blast | **1.31×** | 50% | 63% | 38% | -13pt | — | 343→29709 (86.6×) | 92951/202677/527831 | 7.1 | 46% | **OK** |
| big_brain/average | Fire & Oil Wildfire | **1.36×** | 88% | 50% | 38% | +38pt | 25% | 137→41958 (306.3×) | 0/211756/994656 | 5.4 | 54% | **OK** |
| big_brain/average | Lightning Bolts | **1.00×** | 25% | 50% | 13% | -25pt | 13% | 157→35646 (227.0×) | 197096/278103/382374 | 7.8 | 38% | **SCALING_STARVED** |
| big_brain/average | Board Marks | **1.55×** | 100% | 63% | 50% | +37pt | — | 212→58538 (276.1×) | 128150/231005/348117 | 6.3 | 52% | **RUNAWAY_OP** |
| big_brain/average | Piñata & Sticky | **1.50×** | 88% | 63% | 38% | +25pt | — | 269→36530 (135.8×) | 90239/254694/795379 | 6.4 | 47% | **RUNAWAY_OP** |
| big_brain/average | Deck-Craft & Foils | **1.44×** | 75% | 63% | 13% | +12pt | — | 289→27316 (94.5×) | 77097/213931/475513 | 8.0 | 52% | **RUNAWAY_OP** |
| big_brain/average | Orchard Harvest | **1.34×** | 75% | 50% | 25% | +25pt | — | 132→45307 (343.2×) | 271462/292872/512392 | 6.7 | 43% | **OK** |
| big_brain/average | Echo & Replays | **1.55×** | 88% | 75% | 25% | +13pt | — | 230→22463 (97.7×) | 103599/151163/365294 | 10.3 | 48% | **RUNAWAY_OP** |
| big_brain/average | Precision Crit | **1.08×** | 75% | 0% | 38% | +75pt | — | 116→22862 (197.1×) | 42142/171618/234462 | 7.7 | 45% | **SHOP_STARVED** |
| big_brain/average | Spot Power & Anvil | **1.37×** | 75% | 38% | 13% | +37pt | — | 136→19974 (146.9×) | 83832/124536/213462 | 14.8 | 39% | **OK** |
| big_brain/average | Links & Pinball Bounce | **1.51×** | 88% | 63% | 13% | +25pt | — | 165→34886 (211.4×) | 65439/160321/422139 | 9.7 | 52% | **RUNAWAY_OP** |
| big_brain/average | Economy & Coin Converters | **1.35×** | 63% | 63% | 25% | 0pt | — | 301→46464 (154.4×) | 61007/222708/707090 | 7.9 | 43% | **OK** |
| big_brain/average | Compact Board & Shield Fortress | **1.57×** | 88% | 75% | 38% | +13pt | — | 338→29515 (87.3×) | 100264/163669/392666 | 10.0 | 43% | **RUNAWAY_OP** |

## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit

| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `living-mountain` + `omega-anvil` | Cairn Turtle | 0.99× | 1.04× | **1.08×** | 1.05× | 5.5 | OK |
| `midas-debt` + `powder-purse` | Axolotl | 1.02× | 1.00× | **1.05×** | 1.03× | 2.5 | RUNAWAY_PAIR |
| `bolt-surge` + `volt-purist` | Chill Capybara | 0.98× | 1.00× | **1.01×** | 1.03× | 4.0 | OK |
| `high-tide` + `golden-catalyst` | Axolotl | 0.99× | 0.99× | **1.00×** | 1.02× | 6.5 | OK |
| `mark-dominion` + `chain-bounty` | Monkey | 1.02× | 1.01× | **1.05×** | 1.02× | 7.5 | OK |
| `candy-cannon` + `confetti-nova` | Corgi | 1.01× | 1.04× | **1.07×** | 1.02× | 3.0 | RUNAWAY_PAIR |
| `optic-focus` + `northern-lights` | Emperor Penguin | 1.03× | 1.01× | **1.05×** | 1.01× | 5.0 | OK |
| `flawless-crystal` + `silver-bullet` | Sly Fox | 1.00× | 1.02× | **1.03×** | 1.01× | 3.5 | OK |
| `midas-debt` + `golden-catalyst` | Axolotl | 0.99× | 1.01× | **1.00×** | 1.00× | 5.5 | OK |
| `gilded-ember` + `eternal-flame` | Ember Tiger | 1.00× | 1.05× | **1.05×** | 1.00× | 4.5 | OK |
| `bulwark-bash` + `aegis-nova` | Corgi | 1.04× | 1.00× | **1.04×** | 1.00× | 5.0 | OK |
| `pure-optics-rig` + `coin-beam` | Emperor Penguin | 1.05× | 1.01× | **1.05×** | 0.99× | 5.0 | OK |
| `powder-purse` + `money-cannon` | Axolotl | 1.01× | 0.99× | **0.98×** | 0.98× | 9.5 | OK |
| `duplicator-mirror` + `golden-catalyst` | Axolotl | 1.01× | 1.02× | **1.01×** | 0.98× | 8.0 | OK |
| `overheal-cannon` + `immortal-bloom` | Axolotl | 1.03× | 1.03× | **1.03×** | 0.97× | 6.5 | OK |
| `midas-debt` + `money-cannon` | Plump Pig | 1.07× | 1.02× | **1.05×** | 0.96× | 3.0 | RUNAWAY_PAIR |
| `glass-furnace` + `high-tide` | Axolotl | 1.00× | 1.04× | **1.00×** | 0.96× | 7.5 | OK |
| `arc-conductor` + `storm-capacitor` | Chill Capybara | 1.03× | 1.04× | **1.03×** | 0.96× | 7.0 | OK |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **209s** (3.5m vs. v0.1.480 18.2m F5 loss!) · Sets: 29 · Peak Chain: **140952**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 3 | 14.1s | 77% | 238 | 640 | 290 |
| F2 | YES | 5 | 30.8s | 56% | 488 | 2400 | 620 |
| F3 | YES | 7 | 52.3s | 32% | 1190 | 8230 | 4038 |
| F4 | YES | 3 | 12.6s | 85% | 9777 | 28600 | 12529 |
| F5 | YES | 8 | 72.3s | 22% | 6893 | 54820 | 12707 |
| F6 | YES | 3 | 26.8s | 78% | 97565 | 275600 | 140952 |

## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **118s** · Sets: 22 · Peak Chain: **63367**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 1 | 2.2s | 96% | 378 | 290 | 378 |
| F2 | YES | 3 | 11.5s | 81% | 366 | 960 | 442 |
| F3 | YES | 4 | 30.5s | 56% | 988 | 3500 | 1301 |
| F4 | YES | 5 | 28.4s | 63% | 2107 | 10400 | 2841 |
| F5 | YES | 5 | 23.9s | 72% | 4316 | 21500 | 5409 |
| F6 | YES | 4 | 21.1s | 93% | 37441 | 148000 | 63367 |

## Wife PostHog Regression Probes (Cairn Turtle F6 · Sly Fox 3T · Orange Tabby 2-Heart)

| Probe | Hero | Seeds | Clears | Key Survival | Extra | Verdict |
|---|---|---|---:|---:|---|---|
| Cairn Turtle F6 (#68371/#91333 class · calibrated_human) | Cairn Turtle | 68371, 91333 (+4) | **5/6** (83%) | F5+ reach: 100% | s4=0: 2% · 1T/0H | **PASS** |
| Sly Fox 3T (#49104/#34904 class · calibrated_human) | Sly Fox | 49104, 34904 (+4) | **3/6** (50%) | F1–F4 3T survival: 67% | 3T/0H | **PASS** |
| Orange Tabby 2-Heart (#43864 class · <=2H Blood Shop) | Orange Tabby | 43864, 43865 (+4) | **5/6** (83%) | F3 survival: 83% | 1T/0H | **PASS** |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Card Lasso | T2 | 1.84× | 1.66× | 1.82× | 1.10× | 0% | OK |
| Prism Compass | T3 | 1.80× | 1.90× | 1.85× | 1.02× | 0% | OK |
| Understudy | T3 | 1.76× | 1.32× | 1.73× | 1.32× | 0% | OK |
| Piñata | T2 | 1.72× | 1.84× | 1.96× | 1.06× | 0% | OK |
| Neat Freak | T1 | 1.69× | 1.12× | 1.37× | 1.22× | 0% | OK |
| Aegis Ward | T2 | 1.67× | 1.50× | 1.49× | 1.01× | 0% | OK |
| Proximity Mine | T2 | 1.66× | 1.82× | 1.82× | 1.00× | 0% | OK |
| Oil Canister | T1 | 1.64× | 1.60× | 1.63× | 1.02× | 0% | OK |
| Falling Tiles | T1 | 1.62× | 1.25× | 1.35× | 1.08× | 0% | OK |
| Bonsai Sapling | T2 | 1.60× | 1.33× | 1.19× | 1.12× | 0% | OK |
| Field Stone | T1 | 1.59× | 1.41× | 1.30× | 1.09× | 0% | OK |
| Mirror Shard | T2 | 1.59× | 1.37× | 1.57× | 1.15× | 0% | OK |
| Bowling Ball | T2 | 1.59× | 1.72× | 1.42× | 1.21× | 0% | OK |
| Prismatic Ray | T2 | 1.56× | 1.47× | 1.43× | 1.03× | 0% | OK |
| World Brush | T3 | 1.51× | 1.23× | 1.43× | 1.16× | 0% | OK |
| Sniper Lens | T3 | 1.50× | 1.85× | 1.24× | 1.49× | 0% | DEAD_EVO_BRANCH |
| Magnet | T1 | 1.46× | 1.64× | 1.51× | 1.08× | 0% | OK |
| Greedy Chest | T2 | 1.43× | 2.43× | 2.14× | 1.13× | 0% | OK |
| Twin Seed | T2 | 1.42× | 1.25× | 1.41× | 1.12× | 0% | OK |
| Trash Compactor | T2 | 1.41× | 1.51× | 1.68× | 1.11× | 0% | OK |
| Echo Stone | T3 | 1.41× | 1.35× | 1.52× | 1.12× | 0% | OK |
| Paint Roller | T1 | 1.40× | 1.75× | 1.48× | 1.18× | 0% | OK |
| Snowball | T1 | 1.40× | 1.45× | 1.52× | 1.06× | 0% | OK |
| Overvolt Coil | T3 | 1.38× | 1.41× | 1.49× | 1.06× | 0% | OK |
| Flint Spark | T1 | 1.37× | 1.51× | 1.69× | 1.12× | 0% | OK |
| Mirror Splitter | T1 | 1.37× | 1.56× | 1.34× | 1.17× | 0% | OK |
| Link Stone | T1 | 1.32× | 1.53× | 1.79× | 1.17× | 0% | OK |
| War Drum | T1 | 1.32× | 1.67× | 1.61× | 1.04× | 0% | OK |
| Rally Horn | T2 | 1.31× | 1.08× | 1.28× | 1.19× | 0% | OK |
| Golden Goose | T2 | 1.31× | 1.47× | 1.50× | 1.02× | 0% | OK |
| Blast Powder | T1 | 1.26× | 1.45× | 1.47× | 1.02× | 0% | OK |
| Chaos Shard | T2 | 1.22× | 1.11× | 1.33× | 1.20× | 0% | OK |
| Clone Mirror | T2 | 1.16× | 2.67× | 2.81× | 1.05× | 0% | OK |
| Wild Card | T2 | 1.10× | 1.62× | 1.28× | 1.26× | 0% | OK |
| Keen Dagger | T1 | 1.04× | 1.16× | 1.01× | 1.15× | 0% | DEAD_EVO_BRANCH |
| Crossbow Sight | T2 | 1.00× | 1.34× | 1.98× | 1.47× | 0% | DEAD_EVO_BRANCH |

## Phase-1 Iconic Cross-Unions (30 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.06× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.37× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.26× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.33× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 0.99× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.41× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.42× | OK |
| Streamer Piñata | pinata + link-stone | 1.21× | OK |
| Sonic Boom | echo-stone + war-drum | 1.21× | OK |
| Mural Master | paint-roller + world-brush | 1.41× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.25× | OK |
| Bounty Corral | card-lasso + magnet | 1.19× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.42× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.28× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.18× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.22× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.09× | OK |
| Twin Joker | wild-card + understudy | 1.23× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.16× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.44× | OK |
| Woven Grid | neat-freak + link-stone | 1.15× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.20× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.25× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.04× | OK |
| Storm Magnet | magnet + overvolt-coil | 1.05× | OK |
| Confetti Keg | pinata + blast-powder | 1.41× | OK |
| Voltaic Tether | rally-horn + link-stone | 1.05× | OK |
| Pinball Tether | chaos-shard + link-stone | 1.28× | OK |
| Iron Press | trash-compactor + aegis-ward | 1.64× | OK |
| Fiesta Mural | pinata + world-brush | 1.06× | OK |

## Flagged Relics (0 / 127)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|

## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (80 trials · 7 findings)

| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon) | 100% | 5.0 | 76% | 75% | 315876 | 8.0 | OK |
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 3.3 | 87% | 100% | 541587 | 8.0 | Boss blowout (3.25 avg Sets < 4, 87% clock left) |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 5.5 | 69% | 25% | 297427 | 8.0 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 100% | 5.3 | 73% | 50% | 408604 | 7.3 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 3.5 | 85% | 100% | 826851 | 7.5 | Boss blowout (3.5 avg Sets < 4, 85% clock left) |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 100% | 5.5 | 74% | 75% | 487081 | 8.0 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 4.5 | 80% | 75% | 994649 | 8.0 | Boss clock blowout (80% clock left in 4.5 Sets) |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas) | 100% | 2.5 | 83% | 100% | 5421719 | 8.0 | Boss blowout (2.5 avg Sets < 4, 83% clock left) |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 6.3 | 78% | 50% | 362985 | 7.3 | OK |
| Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless) | 100% | 5.3 | 73% | 50% | 750169 | 8.0 | OK |
| Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace) | 100% | 6.3 | 62% | 25% | 282274 | 7.5 | OK |
| Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin) | 100% | 6.8 | 62% | 25% | 170103 | 7.5 | OK |
| Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance) | 100% | 5.0 | 75% | 50% | 2875640 | 8.0 | OK |
| Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip) | 100% | 5.0 | 85% | 75% | 770014 | 8.0 | OK |
| Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst) | 100% | 5.8 | 64% | 25% | 1548480 | 8.0 | OK |
| Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Polar Opposites) | 100% | 7.8 | 72% | 25% | 284862 | 8.0 | OK |
| Mark Storm (Monkey + Magnet + Mark Spread + Mark Dominion + Chain Bounty) | 100% | 5.8 | 70% | 25% | 340083 | 8.0 | OK |
| Sticky Confetti Bomb (Corgi + Pinata + Double-Dip Sap + Candy Cannon + Confetti Nova) | 100% | 6.3 | 81% | 75% | 566179 | 8.0 | OK |
| Tiny Board Fortress (Panda + Aegis Ward + Pressure Cooker + Bulwark Bash + Aegis Nova) | 100% | 3.0 | 81% | 100% | 280756 | 8.0 | Boss blowout (3 avg Sets < 4, 81% clock left) |
| Pinball Tether (Platypus + Chaos Shard + Super Ball + Kinetic Coil + Web Conductor) | 100% | 6.0 | 63% | 25% | 1078759 | 7.8 | OK |
| Storm Capacitor (Capybara + Overvolt + Static Mint + Arc Conductor + Storm Capacitor) | 100% | 6.3 | 74% | 75% | 3720426 | 7.8 | OK |
