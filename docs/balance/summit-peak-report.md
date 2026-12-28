# Summit Peak 5-Pillar Balance Report (deep)

Generated: 2026-12-28T21:55:19.782Z · Total Simulated Climbs: **5408**

## Executive Health Scorecard: **58 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration Accuracy | 15 / 15 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 15 / 20 |
| 3. 5-Persona × 3-Difficulty Multi-Path & 15-Hero Parity | 0 / 20 |
| 4. 36-Weapon & 72-Evo Branch Craft | 9 / 15 |
| 5. Relic Honesty & Counterfactual Lift (102 Relics) | 15 / 15 |
| 6. Floor Curve, Red-Team & Nathan Probe | 4 / 15 |

### Tuning Outliers to Address Next
- Red-Team pacing alert [crit-overdrive]: Boss blowout (3.5 avg Sets < 4, 80% clock left)
- Red-Team pacing alert [pig-coin-looper]: Boss blowout (3 avg Sets < 4, 79% clock left)
- Combo Hunter blowout [Emperor Penguin + bowling-ball + immortal-bloom/living-mountain/treasure-map]: Floor-6 Boss <=2-Set blowout (2 matches, 94% clock left!)
- Combo Hunter blowout [Emperor Penguin + falling-tiles + chroma-supernova/heavy-purse/treasure-map]: Floor-6 Boss <=2-Set blowout (2 matches, 87% clock left!)
- Combo Hunter blowout [Emperor Penguin + falling-tiles + chroma-supernova/heavy-purse/five-star-genius]: Floor-6 Boss <=2-Set blowout (2 matches, 89% clock left!)
- Combo Hunter blowout [Emperor Penguin + overvolt-coil + chroma-supernova/heavy-purse/piggy-bank]: Floor-6 Boss <=2-Set blowout (2 matches, 70% clock left!)
- Combo Hunter blowout [Emperor Penguin + falling-tiles + chroma-supernova/heavy-purse/thunderhead]: Floor-6 Boss <=2-Set blowout (2 matches, 80% clock left!)
- Experience Pacing: Standard F3 too easy (50% clock left vs 15–42% target, 20% blowouts, 6.2 avg Sets).
- Experience Pacing: Standard F4 too easy (47% clock left vs 15–42% target, 21% blowouts, 6.5 avg Sets).
- Experience Pacing: Standard F6 too easy (45% clock left vs 15–42% target, 24% blowouts, 9.2 avg Sets).
- Synergy Epistasis runaway: optic-focus + northern-lights on Emperor Penguin (pairLift=1.05×, epistasis=0.96×, F6=3.3 Sets).
- Pillar 2 Hero share 39.6% outside 20–35% target band.
- Pillar 3 Hero power spread 2.20× (>1.45× target; top=Ember Tiger, bottom=Chill Capybara).

## Pillar 1 — PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 3% / 25% cap · Observed Mistake Rate: 6.7% · Hint Rate: 6.3%)

| Traits | Samples | PostHog Truth (ms) | Sim Median (ms) | Drift % | Verdict |
|---|---:|---:|---:|---:|---|
| 2T | 2329 | 4188ms | 4150ms | 0.9% | PASS |
| 3T | 2730 | 5500ms | 5349ms | 2.7% | PASS |
| 4T | 665 | 8438ms | 8182ms | 3% | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **120** · Single Relic Dominance: **prism-shard (4.9%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **39.6%** | 20% – 35% | 2.1% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **32.6%** | 30% – 45% | 43.7% | PASS |
| Relics, Deck & Board Forge | **27.8%** | 25% – 40% | 25.6% (Base 28.6%) | PASS |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 2pt** (Cap <= 12pt) · Chal 6pt · BB 1pt · BlindSoup Std: **2%** (<25% cap) · ZeroReroll Unspent Coins: **15.9%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 90 | **33%** | 62–86% | 4.3 | 19357 | 33.4s | 4.9% | 0.7 | 1.9 | 0.3 | TUNE |
| standard | Dual2Bot | 90 | **31%** | 62–86% | 4.3 | 15986 | 33.4s | 4.3% | 0.5 | 1.8 | 0.2 | TUNE |
| standard | LooperBot | 90 | **32%** | 60–85% | 4.4 | 17040 | 34.1s | 3.9% | 0.6 | 2.0 | 0.2 | TUNE |
| standard | VeteranEconBot | 90 | **67%** | 75–96% | 5.3 | 21255 | 27.3s | 3.2% | 0.1 | 2.3 | 0.2 | TUNE |
| standard | ZeroRerollHumanBot | 90 | **17%** | 48–78% | 3.5 | 12628 | 36.9s | 15.9% | 1.3 | 1.3 | 0.4 | TUNE |
| standard | BlindSoupBot | 90 | **2%** | 0–25% | 1.3 | 11247 | 41.8s | 52.4% | 1.5 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 75 | **23%** | 40–65% | 3.6 | 32674 | 35.3s | 10.6% | 0.8 | 1.9 | 0.2 | TUNE |
| challenging | Dual2Bot | 75 | **20%** | 40–65% | 3.6 | 29941 | 36.3s | 10.1% | 1.0 | 1.9 | 0.1 | TUNE |
| challenging | LooperBot | 75 | **17%** | 38–65% | 3.5 | 34825 | 35.6s | 10.7% | 0.9 | 2.0 | 0.1 | TUNE |
| challenging | VeteranEconBot | 75 | **59%** | 50–80% | 5.0 | 26037 | 29.3s | 3.8% | 0.3 | 2.8 | 0.3 | PASS |
| challenging | ZeroRerollHumanBot | 75 | **12%** | 20–45% | 2.8 | 14717 | 39.3s | 22% | 1.4 | 1.3 | 0.2 | TUNE |
| challenging | BlindSoupBot | 75 | **0%** | 0–10% | 0.8 | 0 | 43.9s | 60.7% | 1.1 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 75 | **29%** | 35–60% | 3.5 | 20856 | 43.4s | 12% | 1.4 | 1.8 | 0.1 | TUNE |
| big_brain | Dual2Bot | 75 | **28%** | 35–60% | 3.6 | 18560 | 43.5s | 11% | 1.4 | 1.6 | 0.1 | TUNE |
| big_brain | LooperBot | 75 | **28%** | 35–60% | 3.5 | 22463 | 43.7s | 10.8% | 1.4 | 1.7 | 0.1 | TUNE |
| big_brain | VeteranEconBot | 75 | **69%** | 42–72% | 5.3 | 18854 | 35.8s | 2.6% | 0.8 | 2.5 | 0.2 | PASS |
| big_brain | ZeroRerollHumanBot | 75 | **12%** | 15–40% | 2.6 | 19145 | 46.9s | 17.6% | 1.7 | 0.9 | 0.2 | TUNE |
| big_brain | BlindSoupBot | 75 | **0%** | 0–5% | 1.0 | 0 | 54.1s | 52.5% | 1.9 | 0.0 | 0.0 | PASS |

## 15-Hero Power Rankings (1.00× Weakest-Anchored, Focused Paths A/B/C)

| Rank | Hero | Archetype | Power | Std % | Chal % | BB % | Avg Floor | F6 Dmg/Set | Avg Fight | Status |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | Ember Tiger | Orange Sets | **2.20×** | 78% | 67% | 47% | 5.5 | 32594 | 26.5s | STRONG_OP |
| 2 | Sly Fox | Be quick | **1.99×** | 56% | 13% | 33% | 5.3 | 16093 | 24.1s | STRONG_OP |
| 3 | Orange Tabby | Pay with hearts | **1.80×** | 44% | 20% | 40% | 5.1 | 11960 | 33s | STRONG_OP |
| 4 | Panda | Only 3 weapons | **1.71×** | 44% | 33% | 73% | 4.7 | 11064 | 32s | STRONG_OP |
| 5 | Emperor Penguin | Rainbows | **1.67×** | 50% | 40% | 60% | 4.4 | 28063 | 26.2s | STRONG_OP |
| 6 | Bandit Raccoon | 9 weapons | **1.67×** | 39% | 40% | 13% | 4.6 | 16638 | 32.7s | STRONG_OP |
| 7 | Sleepy Sloth | Take your time | **1.65×** | 50% | 13% | 40% | 4.7 | 12385 | 47.5s | STRONG_OP |
| 8 | Cairn Turtle | Middle spot | **1.48×** | 22% | 7% | 40% | 4.5 | 9598 | 37.6s | STRONG_OP |
| 9 | Axolotl | Echoes heal | **1.43×** | 28% | 20% | 7% | 3.9 | 20109 | 35.1s | WEAK |
| 10 | Crafty Platypus | Weapons ×3 | **1.42×** | 17% | 7% | 33% | 4.2 | 22396 | 30s | WEAK |
| 11 | Corgi | Golden ball | **1.39×** | 28% | 40% | 0% | 3.9 | 16829 | 35.2s | WEAK |
| 12 | Monkey | Left and right | **1.23×** | 0% | 0% | 0% | 4.1 | 6133 | 34.9s | WEAK |
| 13 | March Hare | Every 3rd Set | **1.19×** | 11% | 0% | 20% | 3.5 | 16806 | 38.5s | WEAK |
| 14 | Plump Pig | Save your coins | **1.14×** | 11% | 0% | 20% | 3.2 | 23632 | 32.1s | WEAK |
| 15 | Chill Capybara | Bolt Sets | **1.00×** | 6% | 0% | 0% | 2.9 | 14355 | 43.9s | WEAK |

## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)

| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| standard | F1 | 99% | 3.8 (1) | 18.2s | 118 | **63%** | 25% | 10% | TUNE | 167 |
| standard | F2 | 100% | 5.2 (2) | 22.8s | 266 | **57%** | 5% | 13% | TUNE | 403 |
| standard | F3 | 86% | 6.2 (2) | 33s | 703 | **50%** | 20% | 27% | TUNE | 1270 |
| standard | F4 | 79% | 6.5 (1) | 37.7s | 1723 | **47%** | 21% | 30% | TUNE | 2981 |
| standard | F5 | 74% | 8.2 (2) | 46.1s | 3002 | **43%** | 9% | 22% | TUNE | 5426 |
| standard | F6 | 65% | 9.2 (2) | 64.2s | 17483 | **45%** | 24% | 26% | TUNE | 41133 |
| challenging | F1 | 93% | 4.6 (2) | 23.3s | 118 | **55%** | 14% | 17% | TUNE | 173 |
| challenging | F2 | 96% | 5.8 (2) | 26.5s | 289 | **53%** | 2% | 18% | TUNE | 452 |
| challenging | F3 | 79% | 6.9 (2) | 36.2s | 794 | **47%** | 13% | 22% | TUNE | 1469 |
| challenging | F4 | 71% | 7.4 (1) | 44.2s | 1771 | **39%** | 12% | 35% | OK | 3205 |
| challenging | F5 | 64% | 9.1 (1) | 48.5s | 4735 | **51%** | 25% | 24% | TUNE | 7491 |
| challenging | F6 | 63% | 8.7 (2) | 61.6s | 32518 | **52%** | 40% | 29% | TUNE | 59979 |
| big_brain | F1 | 91% | 4.3 (2) | 28.5s | 204 | **60%** | 21% | 13% | TUNE | 295 |
| big_brain | F2 | 90% | 5.8 (2) | 35.5s | 511 | **52%** | 5% | 12% | TUNE | 844 |
| big_brain | F3 | 80% | 6.3 (2) | 47.3s | 1721 | **47%** | 12% | 26% | TUNE | 3954 |
| big_brain | F4 | 79% | 5.6 (2) | 48s | 4550 | **46%** | 16% | 23% | TUNE | 8173 |
| big_brain | F5 | 66% | 6.7 (3) | 61.8s | 7310 | **41%** | 6% | 34% | TUNE | 14338 |
| big_brain | F6 | 83% | 8.7 (2) | 63.1s | 20573 | **49%** | 27% | 30% | TUNE | 40553 |

## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)

| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| standard | Calibrated Human (Median) | 45 | **11%** | 3.8 | **39%** | 11.0 | 37.9s | 10% | 42% |
| standard | Veteran Expert (Nathan Pace) | 45 | **73%** | 5.5 | **54%** | 10.2 | 27.8s | 20% | 16% |
| standard | Slow & Careful (Casual) | 45 | **4%** | 3.0 | **37%** | 7.0 | 37.9s | 9% | 44% |
| standard | Fast & Sloppy (High Mistakes) | 45 | **49%** | 5.1 | **51%** | 10.4 | 27.9s | 21% | 23% |
| standard | Zero-Reroll Casual | 45 | **22%** | 3.8 | **38%** | 8.0 | 38s | 11% | 41% |
| challenging | Calibrated Human (Median) | 45 | **20%** | 2.8 | **44%** | 6.8 | 39s | 17% | 34% |
| challenging | Veteran Expert (Nathan Pace) | 45 | **71%** | 5.4 | **55%** | 8.7 | 28.9s | 26% | 13% |
| challenging | Slow & Careful (Casual) | 45 | **9%** | 2.3 | **36%** | 5.8 | 41.9s | 5% | 51% |
| challenging | Fast & Sloppy (High Mistakes) | 45 | **31%** | 4.4 | **46%** | 11.3 | 31.4s | 16% | 28% |
| challenging | Zero-Reroll Casual | 45 | **11%** | 2.5 | **45%** | 9.6 | 38.9s | 17% | 38% |

## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit

| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `overheal-cannon` + `immortal-bloom` | Axolotl | 0.63× | 1.01× | **0.90×** | 1.41× | 8.5 | OK |
| `high-tide` + `golden-catalyst` | Axolotl | 0.98× | 1.13× | **1.17×** | 1.06× | 7.7 | OK |
| `duplicator-mirror` + `golden-catalyst` | Axolotl | 0.83× | 1.16× | **1.01×** | 1.05× | 10.0 | OK |
| `powder-purse` + `money-cannon` | Axolotl | 0.85× | 0.82× | **0.70×** | 1.00× | 13.0 | OK |
| `pure-optics-rig` + `coin-beam` | Emperor Penguin | 1.00× | 1.01× | **1.00×** | 0.99× | 7.3 | OK |
| `flawless-crystal` + `silver-bullet` | Sly Fox | 1.25× | 1.02× | **1.26×** | 0.99× | 5.7 | OK |
| `optic-focus` + `northern-lights` | Emperor Penguin | 1.05× | 1.04× | **1.05×** | 0.96× | 3.3 | RUNAWAY_PAIR |
| `midas-debt` + `golden-catalyst` | Axolotl | 1.21× | 1.46× | **1.49×** | 0.84× | 9.0 | OK |
| `living-mountain` + `omega-anvil` | Cairn Turtle | 1.23× | 1.25× | **1.20×** | 0.78× | 13.0 | OK |
| `glass-furnace` + `high-tide` | Axolotl | 0.96× | 1.27× | **0.93×** | 0.76× | 14.0 | OK |
| `gilded-ember` + `eternal-flame` | Ember Tiger | 1.16× | 1.11× | **0.96×** | 0.75× | 11.5 | OK |
| `midas-debt` + `powder-purse` | Axolotl | 1.48× | 1.44× | **1.46×** | 0.69× | 8.0 | OK |
| `bolt-surge` + `volt-purist` | Chill Capybara | 1.89× | 1.56× | **1.92×** | 0.65× | 4.7 | OK |
| `midas-debt` + `money-cannon` | Plump Pig | 1.35× | 1.35× | **1.04×** | 0.57× | 7.0 | OK |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **219s** (3.6m vs. v0.1.480 18.2m F5 loss!) · Sets: 29 · Peak Chain: **39423**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 3 | 12.5s | 80% | 231 | 620 | 368 |
| F2 | YES | 7 | 43.3s | 35% | 350 | 2380 | 420 |
| F3 | YES | 4 | 38.5s | 46% | 2340 | 8750 | 4068 |
| F4 | YES | 3 | 20.9s | 55% | 7470 | 22000 | 8479 |
| F5 | YES | 5 | 42.8s | 47% | 9769 | 48000 | 19916 |
| F6 | YES | 7 | 61.2s | 39% | 18892 | 130000 | 39423 |

## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **189s** · Sets: 45 · Peak Chain: **35356**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 2 | 5.5s | 88% | 168 | 310 | 180 |
| F2 | YES | 5 | 22.6s | 56% | 224 | 1080 | 366 |
| F3 | YES | 7 | 34.3s | 39% | 543 | 3500 | 918 |
| F4 | YES | 9 | 37.1s | 0% | 1021 | 8800 | 1823 |
| F5 | YES | 12 | 48.3s | 27% | 1726 | 20000 | 3549 |
| F6 | YES | 10 | 40.9s | 32% | 13011 | 130000 | 35356 |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Bowling Ball | T2 | 2.29× | 1.03× | 1.10× | 1.07× | 17% | OK |
| Proximity Mine | T2 | 2.25× | 1.10× | 1.24× | 1.12× | 0% | OK |
| Mirror Splitter | T1 | 2.17× | 1.11× | 1.15× | 1.03× | 0% | OK |
| Card Lasso | T2 | 2.14× | 1.11× | 1.22× | 1.10× | 0% | OK |
| Prism Compass | T3 | 2.10× | 1.45× | 1.24× | 1.17× | 0% | OK |
| Oil Canister | T1 | 2.08× | 1.18× | 1.37× | 1.16× | 0% | OK |
| Bonsai Sapling | T2 | 2.04× | 1.05× | 1.18× | 1.12× | 17% | OK |
| Magnet | T1 | 2.03× | 1.05× | 1.11× | 1.06× | 0% | OK |
| Piñata | T2 | 2.02× | 0.98× | 1.23× | 1.25× | 0% | OK |
| Prismatic Ray | T2 | 1.98× | 1.21× | 1.21× | 1.00× | 0% | OK |
| War Drum | T1 | 1.93× | 1.20× | 1.09× | 1.10× | 0% | OK |
| World Brush | T3 | 1.91× | 1.09× | 1.00× | 1.09× | 0% | OK |
| Mirror Shard | T2 | 1.90× | 1.09× | 1.15× | 1.06× | 0% | OK |
| Paint Roller | T1 | 1.88× | 1.06× | 1.16× | 1.09× | 17% | OK |
| Trash Compactor | T2 | 1.88× | 1.02× | 1.34× | 1.31× | 0% | OK |
| Understudy | T3 | 1.87× | 1.14× | 1.14× | 1.00× | 0% | OK |
| Flint Spark | T1 | 1.86× | 1.22× | 1.14× | 1.08× | 0% | OK |
| Snowball | T1 | 1.84× | 1.14× | 1.29× | 1.13× | 0% | OK |
| Greedy Chest | T2 | 1.83× | 1.13× | 1.02× | 1.11× | 0% | OK |
| Neat Freak | T1 | 1.82× | 1.07× | 1.09× | 1.01× | 0% | OK |
| Falling Tiles | T1 | 1.80× | 1.01× | 1.21× | 1.19× | 0% | OK |
| Sniper Lens | T3 | 1.78× | 1.10× | 1.19× | 1.09× | 0% | OK |
| Field Stone | T1 | 1.77× | 0.95× | 1.32× | 1.39× | 0% | DEAD_EVO_BRANCH |
| Blast Powder | T1 | 1.76× | 1.11× | 1.06× | 1.05× | 0% | OK |
| Chaos Shard | T2 | 1.73× | 1.13× | 1.22× | 1.08× | 0% | OK |
| Wild Card | T2 | 1.73× | 0.97× | 1.07× | 1.10× | 0% | OK |
| Twin Seed | T2 | 1.72× | 1.02× | 1.09× | 1.07× | 0% | OK |
| Clone Mirror | T2 | 1.69× | 1.04× | 1.31× | 1.27× | 0% | OK |
| Aegis Ward | T2 | 1.66× | 1.18× | 1.19× | 1.01× | 0% | OK |
| Keen Dagger | T1 | 1.54× | 1.05× | 1.07× | 1.01× | 0% | OK |
| Crossbow Sight | T2 | 1.48× | 1.00× | 1.36× | 1.35× | 0% | OK |
| Echo Stone | T3 | 1.48× | 1.11× | 1.28× | 1.15× | 0% | OK |
| Golden Goose | T2 | 1.40× | 1.08× | 1.00× | 1.08× | 0% | OK |
| Overvolt Coil | T3 | 1.34× | 1.16× | 1.22× | 1.06× | 0% | OK |
| Link Stone | T1 | 1.31× | 1.10× | 1.34× | 1.22× | 0% | OK |
| Rally Horn | T2 | 1.00× | 1.45× | 1.33× | 1.10× | 0% | OK |

## Phase-1 Iconic Cross-Unions (24 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.00× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.26× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.37× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.46× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 1.08× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.59× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.24× | OK |
| Streamer Piñata | pinata + link-stone | 1.16× | OK |
| Sonic Boom | echo-stone + war-drum | 1.11× | OK |
| Mural Master | paint-roller + world-brush | 1.27× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.39× | OK |
| Bounty Corral | card-lasso + magnet | 1.12× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.16× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.46× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.17× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.20× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.10× | OK |
| Twin Joker | wild-card + understudy | 1.05× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.10× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.36× | OK |
| Woven Grid | neat-freak + link-stone | 1.16× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.21× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.26× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.01× | OK |

## Flagged Relics (0 / 102)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|

## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (300 trials · 33 findings)

| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon) | 100% | 9.0 | 49% | 33% | 667911 | 8.0 | OK |
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 3.5 | 80% | 83% | 334390 | 8.0 | Boss blowout (3.5 avg Sets < 4, 80% clock left) |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 6.7 | 65% | 50% | 396538 | 7.8 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 83% | 6.4 | 62% | 40% | 335413 | 7.3 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 5.3 | 61% | 50% | 656708 | 7.7 | OK |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 100% | 10.2 | 36% | 17% | 257324 | 7.8 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 8.3 | 45% | 17% | 268870 | 7.7 | OK |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas) | 67% | 3.0 | 79% | 100% | 750826 | 6.0 | Boss blowout (3 avg Sets < 4, 79% clock left) |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 4.5 | 77% | 100% | 555085 | 7.2 | OK |
| Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless) | 100% | 6.2 | 78% | 83% | 273781 | 7.8 | OK |
| Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace) | 100% | 9.8 | 46% | 17% | 389815 | 8.0 | OK |
| Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin) | 67% | 8.5 | 51% | 0% | 231797 | 6.0 | OK |
| Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance) | 100% | 8.2 | 54% | 17% | 257388 | 7.7 | OK |
| Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip) | 83% | 10.4 | 45% | 0% | 533704 | 7.2 | OK |
| Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst) | 83% | 6.8 | 61% | 40% | 665716 | 7.0 | OK |
| Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Polar Opposites) | 83% | 9.6 | 49% | 0% | 289917 | 6.8 | OK |
