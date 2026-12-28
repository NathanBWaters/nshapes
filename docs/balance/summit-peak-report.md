# Summit Peak 5-Pillar Balance Report (deep)

Generated: 2026-12-28T19:29:59.134Z · Total Simulated Climbs: **5408**

## Executive Health Scorecard: **61 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration Accuracy | 15 / 15 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 15 / 20 |
| 3. 5-Persona × 3-Difficulty Multi-Path & 15-Hero Parity | 0 / 20 |
| 4. 36-Weapon & 72-Evo Branch Craft | 12 / 15 |
| 5. Relic Honesty & Counterfactual Lift (102 Relics) | 15 / 15 |
| 6. Floor Curve, Red-Team & Nathan Probe | 4 / 15 |

### Tuning Outliers to Address Next
- Red-Team pacing alert [bolt-storm-capy]: Boss blowout (3.5 avg Sets < 4, 80% clock left)
- Red-Team pacing alert [corgi-golden-holo]: Boss blowout (3.5 avg Sets < 4, 80% clock left)
- Combo Hunter blowout [Axolotl + greedy-chest + money-cannon/duplicator-mirror/heavy-purse]: Floor-6 Boss <=2-Set blowout (2 matches, 88% clock left!)
- Combo Hunter blowout [Emperor Penguin + blast-powder + executioners-crown/shading-sage/midas-debt]: Floor-6 Boss <=2-Set blowout (2 matches, 90% clock left!)
- Combo Hunter blowout [Emperor Penguin + proximity-mine + executioners-crown/shading-sage/trait-sculptor]: Floor-6 Boss <=2-Set blowout (2 matches, 77% clock left!)
- Combo Hunter blowout [Emperor Penguin + proximity-mine + executioners-crown/shading-sage/pinball-bombs]: Floor-6 Boss <=2-Set blowout (2 matches, 85% clock left!)
- Combo Hunter blowout [Corgi + mirror-splitter + golden-catalyst/bone-dice/miracle-fertilizer]: Floor-6 Boss <=2-Set blowout (2 matches, 95% clock left!)
- Experience Pacing: Standard F3 too easy (46% clock left vs 15–42% target, 15% blowouts, 6.4 avg Sets).
- Experience Pacing: Standard F4 too easy (47% clock left vs 15–42% target, 16% blowouts, 6.2 avg Sets).
- Experience Pacing: Standard F5 too easy (43% clock left vs 15–42% target, 17% blowouts, 7.6 avg Sets).
- Experience Pacing: Standard F6 too easy (46% clock left vs 15–42% target, 32% blowouts, 9.0 avg Sets).
- Synergy Epistasis runaway: midas-debt + money-cannon on Plump Pig (pairLift=0.6×, epistasis=0.94×, F6=2 Sets).
- Pillar 2 Hero share 37.5% outside 20–35% target band.
- Pillar 3 Hero power spread 2.06× (>1.45× target; top=Emperor Penguin, bottom=Corgi).

## Pillar 1 — PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 4.2% / 25% cap · Observed Mistake Rate: 7.2% · Hint Rate: 6.2%)

| Traits | Samples | PostHog Truth (ms) | Sim Median (ms) | Drift % | Verdict |
|---|---:|---:|---:|---:|---|
| 2T | 2285 | 4188ms | 4150ms | 0.9% | PASS |
| 3T | 2668 | 5500ms | 5474ms | 0.5% | PASS |
| 4T | 679 | 8438ms | 8082ms | 4.2% | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **120** · Single Relic Dominance: **prism-shard (6.5%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **37.5%** | 20% – 35% | 3.5% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **32.4%** | 30% – 45% | 38.9% | PASS |
| Relics, Deck & Board Forge | **30.1%** | 25% – 40% | 27.6% (Base 30%) | PASS |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 3pt** (Cap <= 12pt) · Chal 11pt · BB 3pt · BlindSoup Std: **0%** (<25% cap) · ZeroReroll Unspent Coins: **15.8%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 90 | **38%** | 62–86% | 4.4 | 19996 | 34.1s | 4.1% | 0.7 | 2.0 | 0.2 | TUNE |
| standard | Dual2Bot | 90 | **36%** | 62–86% | 4.3 | 25607 | 33.7s | 4.7% | 0.6 | 1.8 | 0.2 | TUNE |
| standard | LooperBot | 90 | **39%** | 60–85% | 4.4 | 24921 | 33.4s | 4.5% | 0.6 | 2.1 | 0.2 | TUNE |
| standard | VeteranEconBot | 90 | **69%** | 75–96% | 5.3 | 22246 | 27.1s | 2.7% | 0.2 | 2.4 | 0.2 | TUNE |
| standard | ZeroRerollHumanBot | 90 | **14%** | 48–78% | 3.4 | 18390 | 36.5s | 15.8% | 1.1 | 1.3 | 0.4 | TUNE |
| standard | BlindSoupBot | 90 | **0%** | 0–25% | 1.2 | 14173 | 42.6s | 54.8% | 1.5 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 75 | **36%** | 40–65% | 4.0 | 25225 | 35.8s | 6.4% | 0.9 | 2.0 | 0.2 | TUNE |
| challenging | Dual2Bot | 75 | **28%** | 40–65% | 3.8 | 23877 | 36.1s | 6.4% | 1.0 | 1.6 | 0.1 | TUNE |
| challenging | LooperBot | 75 | **25%** | 38–65% | 3.7 | 27950 | 35s | 7.1% | 0.9 | 1.5 | 0.2 | TUNE |
| challenging | VeteranEconBot | 75 | **59%** | 50–80% | 5.1 | 26691 | 29.5s | 4.8% | 0.3 | 2.4 | 0.2 | PASS |
| challenging | ZeroRerollHumanBot | 75 | **13%** | 20–45% | 2.9 | 22261 | 38.7s | 20.5% | 1.3 | 1.0 | 0.3 | TUNE |
| challenging | BlindSoupBot | 75 | **0%** | 0–10% | 0.7 | 0 | 44.4s | 62.5% | 1.1 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 75 | **36%** | 35–60% | 3.9 | 18366 | 43.5s | 11.4% | 1.4 | 1.9 | 0.2 | PASS |
| big_brain | Dual2Bot | 75 | **39%** | 35–60% | 3.9 | 22518 | 42.6s | 11% | 1.4 | 1.6 | 0.1 | PASS |
| big_brain | LooperBot | 75 | **37%** | 35–60% | 3.8 | 20731 | 43.3s | 11.5% | 1.5 | 1.7 | 0.1 | PASS |
| big_brain | VeteranEconBot | 75 | **83%** | 42–72% | 5.7 | 21799 | 35.2s | 2.5% | 0.8 | 2.6 | 0.2 | TUNE |
| big_brain | ZeroRerollHumanBot | 75 | **9%** | 15–40% | 2.5 | 19480 | 49.2s | 19.7% | 1.9 | 1.0 | 0.2 | TUNE |
| big_brain | BlindSoupBot | 75 | **0%** | 0–5% | 0.9 | 0 | 55.2s | 56.4% | 1.8 | 0.0 | 0.0 | PASS |

## 15-Hero Power Rankings (1.00× Weakest-Anchored, Focused Paths A/B/C)

| Rank | Hero | Archetype | Power | Std % | Chal % | BB % | Avg Floor | F6 Dmg/Set | Avg Fight | Status |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | Emperor Penguin | Color Anchor | **2.06×** | 78% | 27% | 60% | 5.7 | 38135 | 27.9s | STRONG_OP |
| 2 | Ember Tiger | Color Anchor | **1.95×** | 67% | 87% | 73% | 5.3 | 29637 | 28.4s | STRONG_OP |
| 3 | Orange Tabby | Heart Shop | **1.80×** | 56% | 27% | 47% | 5.0 | 25141 | 28.1s | STRONG_OP |
| 4 | Panda | 3-Slot ×1.75 | **1.63×** | 44% | 40% | 67% | 4.7 | 11556 | 33.4s | STRONG_OP |
| 5 | Sly Fox | Fast ×2 Gear | **1.62×** | 44% | 40% | 33% | 4.6 | 34389 | 25.8s | STRONG_OP |
| 6 | Sleepy Sloth | Slow Clock | **1.55×** | 44% | 27% | 47% | 4.8 | 14144 | 49.7s | STRONG_OP |
| 7 | Cairn Turtle | Middle Spot | **1.53×** | 28% | 27% | 27% | 4.9 | 10030 | 37.7s | STRONG_OP |
| 8 | Bandit Raccoon | 9 Weapons | **1.52×** | 39% | 27% | 13% | 4.3 | 23142 | 32.3s | STRONG_OP |
| 9 | Crafty Platypus | 0 Base · ×3 Gear | **1.48×** | 28% | 13% | 53% | 4.4 | 12549 | 31.9s | STRONG_OP |
| 10 | Chill Capybara | Shape Anchor | **1.38×** | 39% | 33% | 7% | 3.8 | 36921 | 36.4s | WEAK |
| 11 | Monkey | Left ↔ Right | **1.35×** | 22% | 0% | 7% | 4.4 | 8078 | 33.6s | WEAK |
| 12 | Axolotl | Echo Healer | **1.33×** | 28% | 40% | 40% | 3.8 | 30336 | 35.2s | WEAK |
| 13 | March Hare | Every 3rd ×3 | **1.18×** | 17% | 7% | 33% | 3.7 | 16141 | 37.7s | WEAK |
| 14 | Plump Pig | Coin Saver | **1.07×** | 17% | 33% | 40% | 3.1 | 30168 | 37.3s | WEAK |
| 15 | Corgi | Deck Fetch | **1.00×** | 11% | 20% | 13% | 2.8 | 49552 | 32.7s | WEAK |

## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)

| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| standard | F1 | 100% | 3.9 (1) | 18.7s | 111 | **61%** | 20% | 10% | TUNE | 157 |
| standard | F2 | 98% | 5.4 (2) | 24.2s | 248 | **56%** | 3% | 13% | TUNE | 379 |
| standard | F3 | 87% | 6.4 (2) | 34.3s | 689 | **46%** | 15% | 31% | TUNE | 1275 |
| standard | F4 | 74% | 6.2 (1) | 39.1s | 1748 | **47%** | 16% | 26% | TUNE | 3073 |
| standard | F5 | 84% | 7.6 (1) | 43.2s | 3537 | **43%** | 17% | 31% | TUNE | 6220 |
| standard | F6 | 71% | 9.0 (2) | 59.3s | 23532 | **46%** | 32% | 30% | TUNE | 50380 |
| challenging | F1 | 97% | 4.6 (2) | 23.1s | 115 | **52%** | 11% | 19% | OK | 169 |
| challenging | F2 | 95% | 6.1 (2) | 27.9s | 276 | **51%** | 3% | 21% | TUNE | 420 |
| challenging | F3 | 79% | 6.8 (2) | 35.8s | 784 | **47%** | 8% | 25% | TUNE | 1494 |
| challenging | F4 | 67% | 7.0 (1) | 43.1s | 1760 | **42%** | 14% | 28% | OK | 3211 |
| challenging | F5 | 77% | 7.8 (1) | 46s | 4489 | **46%** | 16% | 29% | TUNE | 7606 |
| challenging | F6 | 79% | 8.4 (2) | 60.7s | 25630 | **43%** | 25% | 40% | TUNE | 62171 |
| big_brain | F1 | 92% | 4.5 (2) | 29.4s | 195 | **57%** | 16% | 17% | TUNE | 283 |
| big_brain | F2 | 93% | 6.2 (1) | 36.9s | 500 | **49%** | 4% | 20% | TUNE | 796 |
| big_brain | F3 | 81% | 6.1 (2) | 45.4s | 1754 | **46%** | 8% | 23% | TUNE | 3993 |
| big_brain | F4 | 84% | 5.3 (2) | 43.3s | 4690 | **49%** | 13% | 15% | TUNE | 8435 |
| big_brain | F5 | 73% | 6.8 (1) | 60.2s | 8328 | **39%** | 11% | 43% | OK | 15685 |
| big_brain | F6 | 88% | 8.2 (2) | 60.6s | 20563 | **48%** | 26% | 23% | TUNE | 41529 |

## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)

| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| standard | Calibrated Human (Median) | 45 | **29%** | 4.0 | **43%** | 9.0 | 36.5s | 8% | 30% |
| standard | Veteran Expert (Nathan Pace) | 45 | **76%** | 5.6 | **54%** | 9.3 | 27.1s | 23% | 14% |
| standard | Slow & Careful (Casual) | 45 | **9%** | 3.0 | **36%** | 6.8 | 39.3s | 8% | 46% |
| standard | Fast & Sloppy (High Mistakes) | 45 | **60%** | 5.3 | **52%** | 9.6 | 29s | 23% | 23% |
| standard | Zero-Reroll Casual | 45 | **18%** | 3.6 | **42%** | 8.9 | 37.1s | 13% | 33% |
| challenging | Calibrated Human (Median) | 45 | **16%** | 2.8 | **39%** | 9.0 | 38.6s | 9% | 34% |
| challenging | Veteran Expert (Nathan Pace) | 45 | **62%** | 5.0 | **53%** | 8.9 | 30.2s | 24% | 16% |
| challenging | Slow & Careful (Casual) | 45 | **13%** | 2.1 | **38%** | 9.2 | 40s | 6% | 41% |
| challenging | Fast & Sloppy (High Mistakes) | 45 | **40%** | 4.6 | **53%** | 9.1 | 29.9s | 19% | 24% |
| challenging | Zero-Reroll Casual | 45 | **9%** | 2.6 | **42%** | 7.5 | 38.8s | 15% | 33% |

## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit

| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `duplicator-mirror` + `golden-catalyst` | Axolotl | 0.55× | 1.02× | **1.02×** | 1.82× | 6.7 | OK |
| `high-tide` + `golden-catalyst` | Axolotl | 1.00× | 0.85× | **1.01×** | 1.19× | 6.7 | OK |
| `powder-purse` + `money-cannon` | Axolotl | 0.83× | 1.02× | **1.01×** | 1.19× | 7.3 | OK |
| `bolt-surge` + `volt-purist` | Chill Capybara | 0.93× | 0.84× | **0.87×** | 1.11× | 3.5 | OK |
| `living-mountain` + `omega-anvil` | Cairn Turtle | 0.99× | 1.14× | **1.18×** | 1.05× | 9.7 | OK |
| `overheal-cannon` + `immortal-bloom` | Axolotl | 1.01× | 1.03× | **1.05×** | 1.01× | 6.0 | OK |
| `glass-furnace` + `high-tide` | Axolotl | 1.01× | 1.02× | **1.02×** | 0.99× | 9.0 | OK |
| `midas-debt` + `powder-purse` | Axolotl | 1.04× | 1.03× | **1.03×** | 0.96× | 6.3 | OK |
| `pure-optics-rig` + `coin-beam` | Emperor Penguin | 1.04× | 1.23× | **1.23×** | 0.96× | 7.0 | OK |
| `midas-debt` + `money-cannon` | Plump Pig | 0.81× | 0.79× | **0.60×** | 0.94× | 2.0 | RUNAWAY_PAIR |
| `optic-focus` + `northern-lights` | Emperor Penguin | 1.13× | 1.11× | **1.17×** | 0.93× | 5.3 | OK |
| `flawless-crystal` + `silver-bullet` | Sly Fox | 0.99× | 1.02× | **0.89×** | 0.88× | 4.5 | OK |
| `midas-debt` + `golden-catalyst` | Axolotl | 1.16× | 1.18× | **1.17×** | 0.85× | 4.7 | OK |
| `gilded-ember` + `eternal-flame` | Ember Tiger | 1.22× | 1.49× | **1.45×** | 0.80× | 10.0 | OK |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **270s** (4.5m vs. v0.1.480 18.2m F5 loss!) · Sets: 35 · Peak Chain: **20032**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 3 | 12.5s | 80% | 231 | 620 | 368 |
| F2 | YES | 7 | 43.3s | 35% | 350 | 2380 | 420 |
| F3 | YES | 4 | 38.5s | 46% | 2340 | 8750 | 4068 |
| F4 | YES | 3 | 20.9s | 55% | 7470 | 22000 | 8479 |
| F5 | YES | 8 | 57.9s | 29% | 6013 | 48000 | 10243 |
| F6 | YES | 10 | 97.2s | 4% | 13103 | 130000 | 20032 |

## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **177s** · Sets: 40 · Peak Chain: **36725**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 5 | 18.6s | 60% | 67 | 310 | 99 |
| F2 | YES | 4 | 17.3s | 71% | 279 | 1080 | 347 |
| F3 | YES | 7 | 37.5s | 38% | 516 | 3500 | 970 |
| F4 | YES | 11 | 45.5s | 35% | 804 | 8800 | 1138 |
| F5 | YES | 8 | 36.7s | 52% | 2509 | 20000 | 3382 |
| F6 | YES | 5 | 21.1s | 88% | 27853 | 130000 | 36725 |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Proximity Mine | T2 | 1.63× | 1.06× | 1.18× | 1.11× | 0% | OK |
| Bowling Ball | T2 | 1.60× | 1.09× | 1.06× | 1.03× | 17% | OK |
| Bonsai Sapling | T2 | 1.56× | 1.04× | 1.10× | 1.05× | 17% | OK |
| Mirror Splitter | T1 | 1.50× | 1.11× | 1.17× | 1.05× | 0% | OK |
| Aegis Ward | T2 | 1.49× | 0.99× | 1.12× | 1.13× | 17% | OK |
| Prism Compass | T3 | 1.47× | 1.36× | 1.25× | 1.09× | 0% | OK |
| Card Lasso | T2 | 1.46× | 1.00× | 1.09× | 1.09× | 0% | OK |
| Mirror Shard | T2 | 1.45× | 1.00× | 1.06× | 1.07× | 0% | OK |
| Oil Canister | T1 | 1.39× | 1.33× | 1.32× | 1.01× | 0% | OK |
| Falling Tiles | T1 | 1.38× | 1.00× | 1.11× | 1.11× | 0% | OK |
| Prismatic Ray | T2 | 1.38× | 1.21× | 1.21× | 1.00× | 0% | OK |
| Chaos Shard | T2 | 1.38× | 1.02× | 1.07× | 1.04× | 0% | OK |
| Greedy Chest | T2 | 1.38× | 1.03× | 1.00× | 1.02× | 0% | OK |
| Piñata | T2 | 1.37× | 1.00× | 1.20× | 1.21× | 0% | OK |
| World Brush | T3 | 1.36× | 1.07× | 1.10× | 1.03× | 0% | OK |
| Magnet | T1 | 1.35× | 1.19× | 1.18× | 1.01× | 0% | OK |
| Rally Horn | T2 | 1.32× | 1.19× | 1.11× | 1.07× | 17% | OK |
| Twin Seed | T2 | 1.32× | 1.00× | 1.01× | 1.02× | 0% | DEAD_EVO_BRANCH |
| Neat Freak | T1 | 1.31× | 1.07× | 1.04× | 1.03× | 0% | OK |
| Sniper Lens | T3 | 1.31× | 1.09× | 1.22× | 1.12× | 0% | OK |
| Field Stone | T1 | 1.30× | 0.95× | 1.25× | 1.32× | 0% | OK |
| Snowball | T1 | 1.30× | 1.00× | 1.38× | 1.38× | 17% | DEAD_EVO_BRANCH |
| Trash Compactor | T2 | 1.30× | 1.03× | 1.36× | 1.32× | 0% | OK |
| War Drum | T1 | 1.29× | 1.16× | 1.16× | 1.00× | 0% | OK |
| Wild Card | T2 | 1.28× | 0.97× | 1.04× | 1.08× | 0% | OK |
| Clone Mirror | T2 | 1.26× | 1.14× | 1.34× | 1.17× | 0% | OK |
| Blast Powder | T1 | 1.22× | 1.06× | 1.00× | 1.06× | 0% | OK |
| Understudy | T3 | 1.22× | 1.25× | 1.25× | 1.00× | 0% | OK |
| Flint Spark | T1 | 1.21× | 1.10× | 1.30× | 1.18× | 0% | OK |
| Keen Dagger | T1 | 1.18× | 0.99× | 1.02× | 1.03× | 0% | OK |
| Overvolt Coil | T3 | 1.18× | 1.05× | 1.05× | 1.00× | 0% | OK |
| Crossbow Sight | T2 | 1.10× | 0.98× | 1.31× | 1.34× | 0% | OK |
| Paint Roller | T1 | 1.09× | 1.02× | 1.19× | 1.16× | 0% | OK |
| Echo Stone | T3 | 1.05× | 1.04× | 1.45× | 1.40× | 0% | DEAD_EVO_BRANCH |
| Golden Goose | T2 | 1.03× | 1.12× | 1.00× | 1.12× | 0% | OK |
| Link Stone | T1 | 1.00× | 1.10× | 1.38× | 1.25× | 0% | OK |

## Phase-1 Iconic Cross-Unions (24 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.01× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.27× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.46× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.47× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 1.09× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.60× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.25× | OK |
| Streamer Piñata | pinata + link-stone | 1.31× | OK |
| Sonic Boom | echo-stone + war-drum | 1.25× | OK |
| Mural Master | paint-roller + world-brush | 1.39× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.31× | OK |
| Bounty Corral | card-lasso + magnet | 1.06× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.26× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.46× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.21× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.21× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.12× | OK |
| Twin Joker | wild-card + understudy | 1.06× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.03× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.45× | OK |
| Woven Grid | neat-freak + link-stone | 1.02× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.25× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.21× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.07× | OK |

## Flagged Relics (0 / 102)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|

## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (300 trials · 22 findings)

| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon) | 100% | 5.2 | 61% | 67% | 349571 | 8.0 | OK |
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 4.2 | 75% | 100% | 278827 | 8.0 | OK |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 5.3 | 79% | 83% | 276182 | 8.0 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 67% | 5.3 | 63% | 75% | 433642 | 7.0 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 5.2 | 62% | 50% | 252587 | 8.0 | OK |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 83% | 9.6 | 45% | 0% | 232201 | 7.5 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 83% | 9.8 | 50% | 20% | 309627 | 7.5 | OK |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas) | 67% | 4.3 | 77% | 75% | 953706 | 6.7 | OK |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 3.5 | 80% | 100% | 252862 | 7.2 | Boss blowout (3.5 avg Sets < 4, 80% clock left) |
| Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless) | 100% | 5.5 | 76% | 83% | 237577 | 8.0 | OK |
| Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace) | 83% | 9.4 | 54% | 20% | 425926 | 7.5 | OK |
| Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin) | 67% | 9.0 | 48% | 0% | 312369 | 6.5 | OK |
| Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance) | 83% | 8.0 | 59% | 40% | 194647 | 7.5 | OK |
| Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip) | 67% | 4.3 | 59% | 75% | 696119 | 6.7 | OK |
| Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst) | 100% | 3.5 | 80% | 83% | 664187 | 8.0 | Boss blowout (3.5 avg Sets < 4, 80% clock left) |
| Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Polar Opposites) | 83% | 7.4 | 57% | 40% | 359833 | 7.2 | OK |
