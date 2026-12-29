# Summit Peak 5-Pillar Balance Report (deep)

Generated: 2026-12-29T00:56:48.563Z · Total Simulated Climbs: **5408**

## Executive Health Scorecard: **56 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration Accuracy | 15 / 15 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 15 / 20 |
| 3. 5-Persona × 3-Difficulty Multi-Path & 15-Hero Parity | 0 / 20 |
| 4. 36-Weapon & 72-Evo Branch Craft | 11 / 15 |
| 5. Relic Honesty & Counterfactual Lift (102 Relics) | 15 / 15 |
| 6. Floor Curve, Red-Team & Nathan Probe | 0 / 15 |

### Tuning Outliers to Address Next
- Red-Team pacing alert [pure-laser-penguin]: Boss blowout (3.17 avg Sets < 4, 75% clock left)
- Red-Team pacing alert [pig-coin-looper]: Boss blowout (2.67 avg Sets < 4, 78% clock left)
- Combo Hunter blowout [Sly Fox + falling-tiles + piggy-nest/nine-lives/dread-banner]: Floor-6 Boss <=2-Set blowout (2 matches, 70% clock left!)
- Combo Hunter blowout [Emperor Penguin + falling-tiles + chroma-supernova/heavy-purse/laser-mint]: Floor-6 Boss <=2-Set blowout (2 matches, 84% clock left!)
- Combo Hunter blowout [Plump Pig + prism-compass + optic-focus/inferno-core/treasure-map]: Floor-6 Boss <=2-Set blowout (2 matches, 79% clock left!)
- Combo Hunter blowout [Emperor Penguin + link-stone + golden-catalyst/nine-lives/dread-banner]: Floor-6 Boss <=2-Set blowout (2 matches, 95% clock left!)
- Combo Hunter blowout [Emperor Penguin + link-stone + golden-catalyst/nine-lives/trait-sculptor]: Floor-6 Boss <=2-Set blowout (2 matches, 90% clock left!)
- Experience Pacing: Standard F3 too easy (49% clock left vs 15–42% target, 15% blowouts, 6.1 avg Sets).
- Experience Pacing: Standard F4 too easy (45% clock left vs 15–42% target, 17% blowouts, 6.3 avg Sets).
- Experience Pacing: Standard F6 too easy (44% clock left vs 15–42% target, 28% blowouts, 9.1 avg Sets).
- Nathan seed=99740 Standard Axolotl anti-blowout probe failed (cleared=false, F6=0 Sets, 0% clock left).
- Pillar 2 Hero share 40.3% outside 20–35% target band.
- Pillar 3 Hero power spread 2.34× (>1.45× target; top=Ember Tiger, bottom=March Hare).
- Nathan seed=66294 Big Brain Penguin did not clear F6 within 10m (cleared F5 in 295s).

## Pillar 1 — PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 4.8% / 25% cap · Observed Mistake Rate: 6.7% · Hint Rate: 6.3%)

| Traits | Samples | PostHog Truth (ms) | Sim Median (ms) | Drift % | Verdict |
|---|---:|---:|---:|---:|---|
| 2T | 2252 | 4188ms | 4150ms | 0.9% | PASS |
| 3T | 2661 | 5500ms | 5305ms | 3.5% | PASS |
| 4T | 650 | 8438ms | 8035ms | 4.8% | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **120** · Single Relic Dominance: **prism-shard (6.2%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **40.3%** | 20% – 35% | 2.6% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **31.1%** | 30% – 45% | 44.2% | PASS |
| Relics, Deck & Board Forge | **28.6%** | 25% – 40% | 26.6% (Base 26.6%) | PASS |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 9pt** (Cap <= 12pt) · Chal 2pt · BB 7pt · BlindSoup Std: **0%** (<25% cap) · ZeroReroll Unspent Coins: **17.3%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 90 | **36%** | 62–86% | 4.3 | 18465 | 33.7s | 5.4% | 0.6 | 2.0 | 0.3 | TUNE |
| standard | Dual2Bot | 90 | **27%** | 62–86% | 4.1 | 22693 | 34s | 5.1% | 0.8 | 2.0 | 0.2 | TUNE |
| standard | LooperBot | 90 | **32%** | 60–85% | 4.1 | 21801 | 33.4s | 5.1% | 0.6 | 1.9 | 0.2 | TUNE |
| standard | VeteranEconBot | 90 | **61%** | 75–96% | 5.2 | 19020 | 28s | 3.2% | 0.1 | 2.4 | 0.2 | TUNE |
| standard | ZeroRerollHumanBot | 90 | **17%** | 48–78% | 3.2 | 16180 | 35.7s | 17.3% | 1.1 | 1.3 | 0.4 | TUNE |
| standard | BlindSoupBot | 90 | **0%** | 0–25% | 1.2 | 0 | 41s | 52% | 1.5 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 75 | **20%** | 40–65% | 3.6 | 26732 | 37.6s | 8.1% | 1.0 | 2.1 | 0.2 | TUNE |
| challenging | Dual2Bot | 75 | **21%** | 40–65% | 3.7 | 20391 | 38s | 7.7% | 1.1 | 2.0 | 0.1 | TUNE |
| challenging | LooperBot | 75 | **19%** | 38–65% | 3.6 | 27535 | 37.7s | 7.9% | 1.1 | 1.9 | 0.1 | TUNE |
| challenging | VeteranEconBot | 75 | **55%** | 50–80% | 5.1 | 22774 | 31.7s | 3.6% | 0.7 | 2.6 | 0.3 | PASS |
| challenging | ZeroRerollHumanBot | 75 | **8%** | 20–45% | 2.8 | 17866 | 40.4s | 18.9% | 1.5 | 1.1 | 0.3 | TUNE |
| challenging | BlindSoupBot | 75 | **1%** | 0–10% | 0.9 | 23988 | 43.8s | 59.3% | 1.2 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 75 | **31%** | 35–60% | 3.6 | 17508 | 44.3s | 11.7% | 1.4 | 1.8 | 0.1 | TUNE |
| big_brain | Dual2Bot | 75 | **24%** | 35–60% | 3.5 | 18879 | 44.5s | 11.6% | 1.5 | 1.8 | 0.2 | TUNE |
| big_brain | LooperBot | 75 | **27%** | 35–60% | 3.5 | 20127 | 43.3s | 11.1% | 1.5 | 1.7 | 0.1 | TUNE |
| big_brain | VeteranEconBot | 75 | **63%** | 42–72% | 5.1 | 19645 | 35.4s | 3% | 1.0 | 2.4 | 0.2 | PASS |
| big_brain | ZeroRerollHumanBot | 75 | **13%** | 15–40% | 2.6 | 18708 | 47.9s | 18.7% | 1.8 | 1.0 | 0.1 | TUNE |
| big_brain | BlindSoupBot | 75 | **1%** | 0–5% | 1.0 | 14578 | 55.3s | 52.5% | 1.9 | 0.0 | 0.0 | PASS |

## 15-Hero Power Rankings (1.00× Weakest-Anchored, Focused Paths A/B/C)

| Rank | Hero | Archetype | Power | Std % | Chal % | BB % | Avg Floor | F6 Dmg/Set | Avg Fight | Status |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | Ember Tiger | Orange Sets | **2.34×** | 78% | 60% | 33% | 5.8 | 34463 | 26.9s | STRONG_OP |
| 2 | Emperor Penguin | Rainbows | **2.13×** | 72% | 27% | 53% | 5.2 | 31387 | 28.4s | STRONG_OP |
| 3 | Orange Tabby | Pay with hearts | **1.84×** | 44% | 47% | 40% | 4.9 | 13762 | 33.1s | STRONG_OP |
| 4 | Panda | Only 3 weapons | **1.83×** | 44% | 13% | 67% | 4.8 | 12134 | 31.4s | STRONG_OP |
| 5 | Cairn Turtle | Middle spot | **1.76×** | 33% | 33% | 20% | 5.0 | 10302 | 39.1s | STRONG_OP |
| 6 | Crafty Platypus | Weapons ×3 | **1.64×** | 28% | 7% | 47% | 4.6 | 10595 | 30.6s | STRONG_OP |
| 7 | Sleepy Sloth | Take your time | **1.64×** | 50% | 13% | 33% | 4.3 | 16077 | 48.1s | STRONG_OP |
| 8 | Plump Pig | Save your coins | **1.59×** | 44% | 20% | 20% | 3.9 | 51648 | 30.2s | STRONG_OP |
| 9 | Sly Fox | Be quick | **1.55×** | 17% | 20% | 13% | 4.3 | 18548 | 25.1s | STRONG_OP |
| 10 | Bandit Raccoon | 9 weapons | **1.44×** | 17% | 13% | 0% | 4.0 | 11315 | 34.3s | WEAK |
| 11 | Monkey | Left and right | **1.31×** | 0% | 7% | 0% | 4.1 | 4242 | 34.4s | WEAK |
| 12 | Axolotl | Echoes heal | **1.16×** | 6% | 27% | 13% | 3.2 | 44029 | 34.3s | WEAK |
| 13 | Chill Capybara | Bolt Sets | **1.15×** | 17% | 0% | 0% | 3.1 | 24262 | 44.2s | WEAK |
| 14 | Corgi | Golden ball | **1.10×** | 11% | 13% | 20% | 2.9 | 15345 | 35.3s | WEAK |
| 15 | March Hare | Every 3rd Set | **1.00×** | 11% | 0% | 47% | 2.7 | 13377 | 35.8s | WEAK |

## Floor 1–6 Experience Pacing Curve (Target: ~20% [15–40%] Clock Left on F3–F6 Wins, <=15% Blowouts)

| Difficulty | Floor | Clear % | Avg Sets (Min) | Avg Dur | Avg Dmg/Set | Win Clock Left | Blowout % | Nail-Biter % | Band | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| standard | F1 | 98% | 3.8 (1) | 18.4s | 119 | **63%** | 25% | 10% | TUNE | 164 |
| standard | F2 | 98% | 5.3 (2) | 23.2s | 263 | **57%** | 5% | 15% | TUNE | 397 |
| standard | F3 | 84% | 6.1 (3) | 33.3s | 684 | **49%** | 15% | 28% | TUNE | 1256 |
| standard | F4 | 79% | 6.3 (1) | 37.7s | 1711 | **45%** | 17% | 27% | TUNE | 2794 |
| standard | F5 | 75% | 8.2 (2) | 46.5s | 2956 | **40%** | 8% | 31% | OK | 5507 |
| standard | F6 | 65% | 9.1 (2) | 63.8s | 20857 | **44%** | 28% | 38% | TUNE | 46813 |
| challenging | F1 | 96% | 4.6 (2) | 22.6s | 118 | **54%** | 13% | 18% | TUNE | 172 |
| challenging | F2 | 97% | 6.0 (3) | 26.5s | 279 | **52%** | 0% | 20% | TUNE | 435 |
| challenging | F3 | 76% | 7.2 (3) | 39.2s | 714 | **45%** | 8% | 20% | TUNE | 1355 |
| challenging | F4 | 70% | 7.9 (2) | 46.8s | 1550 | **35%** | 8% | 46% | OK | 2793 |
| challenging | F5 | 67% | 9.4 (2) | 53s | 3385 | **40%** | 16% | 38% | OK | 6245 |
| challenging | F6 | 61% | 10.3 (2) | 70.8s | 24764 | **42%** | 27% | 44% | TUNE | 55855 |
| big_brain | F1 | 91% | 4.4 (2) | 28.6s | 204 | **60%** | 22% | 15% | TUNE | 293 |
| big_brain | F2 | 91% | 5.9 (2) | 36.1s | 494 | **51%** | 3% | 13% | TUNE | 816 |
| big_brain | F3 | 81% | 6.2 (2) | 45.1s | 1736 | **47%** | 15% | 25% | TUNE | 3834 |
| big_brain | F4 | 76% | 5.8 (2) | 52s | 4272 | **39%** | 11% | 37% | OK | 7962 |
| big_brain | F5 | 72% | 6.8 (1) | 59.2s | 8074 | **41%** | 11% | 41% | TUNE | 15665 |
| big_brain | F6 | 73% | 8.7 (2) | 67.3s | 18743 | **48%** | 23% | 31% | TUNE | 40542 |

## Pillar 5 — Orthogonal Player Skill Archetypes (Restored from Adventure Marathon M3)

| Difficulty | Player Archetype | Runs | Clear % | Avg Floor | Win Clock Left | F6 Sets | Avg Fight | Blowout % | Nail-Biter % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| standard | Calibrated Human (Median) | 45 | **18%** | 4.1 | **43%** | 8.0 | 37.4s | 14% | 34% |
| standard | Veteran Expert (Nathan Pace) | 45 | **78%** | 5.6 | **51%** | 9.7 | 27.7s | 21% | 20% |
| standard | Slow & Careful (Casual) | 45 | **16%** | 3.3 | **38%** | 10.4 | 39.2s | 6% | 39% |
| standard | Fast & Sloppy (High Mistakes) | 45 | **60%** | 5.2 | **52%** | 10.7 | 26.9s | 25% | 24% |
| standard | Zero-Reroll Casual | 45 | **13%** | 3.6 | **40%** | 7.2 | 37.5s | 14% | 40% |
| challenging | Calibrated Human (Median) | 45 | **18%** | 2.9 | **43%** | 5.5 | 39s | 13% | 32% |
| challenging | Veteran Expert (Nathan Pace) | 45 | **58%** | 5.1 | **51%** | 9.1 | 30.8s | 22% | 20% |
| challenging | Slow & Careful (Casual) | 45 | **11%** | 2.3 | **43%** | 7.2 | 40.1s | 10% | 28% |
| challenging | Fast & Sloppy (High Mistakes) | 45 | **44%** | 4.6 | **52%** | 9.1 | 29.7s | 27% | 27% |
| challenging | Zero-Reroll Casual | 45 | **2%** | 2.4 | **37%** | 8.0 | 42s | 7% | 44% |

## Pillar 6 — Cross-Lane Synergy Pair Epistasis Audit

| Relic Pair | Hero | Lift A | Lift B | Pair Lift | Epistasis | F6 Sets | Status |
|---|---|---:|---:|---:|---:|---:|---|
| `overheal-cannon` + `immortal-bloom` | Axolotl | 0.88× | 0.61× | **1.01×** | 1.88× | 11.0 | OK |
| `duplicator-mirror` + `golden-catalyst` | Axolotl | 0.78× | 0.88× | **1.21×** | 1.76× | 13.5 | OK |
| `flawless-crystal` + `silver-bullet` | Sly Fox | 1.01× | 0.84× | **1.00×** | 1.18× | 10.3 | OK |
| `living-mountain` + `omega-anvil` | Cairn Turtle | 0.95× | 1.04× | **1.17×** | 1.18× | 13.3 | OK |
| `pure-optics-rig` + `coin-beam` | Emperor Penguin | 0.97× | 1.00× | **1.03×** | 1.06× | 4.3 | OK |
| `optic-focus` + `northern-lights` | Emperor Penguin | 1.05× | 1.05× | **1.03×** | 0.93× | 5.3 | OK |
| `midas-debt` + `golden-catalyst` | Axolotl | 1.31× | 1.31× | **1.52×** | 0.89× | 8.3 | OK |
| `glass-furnace` + `high-tide` | Axolotl | 1.31× | 1.36× | **1.59×** | 0.89× | 9.3 | OK |
| `gilded-ember` + `eternal-flame` | Ember Tiger | 1.15× | 1.13× | **1.13×** | 0.87× | 9.0 | OK |
| `powder-purse` + `money-cannon` | Axolotl | 0.92× | 0.98× | **0.71×** | 0.79× | 0.0 | OK |
| `bolt-surge` + `volt-purist` | Chill Capybara | 1.35× | 1.39× | **1.37×** | 0.73× | 4.3 | OK |
| `high-tide` + `golden-catalyst` | Axolotl | 1.01× | 1.00× | **0.70×** | 0.69× | 7.0 | OK |
| `midas-debt` + `powder-purse` | Axolotl | 1.53× | 1.29× | **1.30×** | 0.66× | 9.0 | OK |
| `midas-debt` + `money-cannon` | Plump Pig | 1.21× | 1.24× | **0.98×** | 0.65× | 6.5 | OK |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **REGRESSION** · Cleared Main Climb: **NO** (F5/6) · Total Combat: **295s** (4.9m vs. v0.1.480 18.2m F5 loss!) · Sets: 33 · Peak Chain: **26179**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 3 | 12.5s | 80% | 212 | 620 | 290 |
| F2 | YES | 8 | 49.7s | 26% | 305 | 2380 | 368 |
| F3 | YES | 5 | 38.8s | 45% | 1837 | 8750 | 3071 |
| F4 | YES | 3 | 38.8s | 47% | 7412 | 22000 | 11834 |
| F5 | YES | 6 | 45.4s | 44% | 8035 | 48000 | 17654 |
| F6 | NO | 8 | 109.9s | 0% | 13709 | 126100 | 26179 |

## Nathan `seed=99740` Standard Axolotl Anti-Blowout Probe (`VeteranEconBot`)

Verdict: **REGRESSION** · Cleared Main Climb: **NO** (F3/6) · Total Combat: **156s** · Sets: 33 · Peak Chain: **1239**

| Floor | Won | Sets | Dur (s) | Clock Left | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|---:|
| F1 | YES | 4 | 11.7s | 75% | 80 | 310 | 174 |
| F2 | YES | 6 | 30.8s | 41% | 189 | 1080 | 381 |
| F3 | YES | 10 | 54.4s | 3% | 350 | 3500 | 560 |
| F4 | NO | 13 | 58.6s | 0% | 657 | 8800 | 1239 |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Proximity Mine | T2 | 2.08× | 1.07× | 1.23× | 1.15× | 0% | OK |
| Bowling Ball | T2 | 2.06× | 1.09× | 1.07× | 1.02× | 0% | OK |
| Card Lasso | T2 | 1.97× | 1.06× | 1.19× | 1.12× | 0% | OK |
| Mirror Splitter | T1 | 1.94× | 1.15× | 1.18× | 1.03× | 0% | OK |
| Prism Compass | T3 | 1.94× | 1.42× | 1.18× | 1.21× | 0% | OK |
| Oil Canister | T1 | 1.93× | 1.19× | 1.31× | 1.10× | 0% | OK |
| Bonsai Sapling | T2 | 1.90× | 1.01× | 1.17× | 1.16× | 17% | OK |
| Piñata | T2 | 1.85× | 0.99× | 1.18× | 1.19× | 0% | OK |
| Mirror Shard | T2 | 1.82× | 1.17× | 1.14× | 1.02× | 17% | OK |
| War Drum | T1 | 1.79× | 1.21× | 1.10× | 1.09× | 0% | OK |
| Flint Spark | T1 | 1.75× | 1.25× | 1.15× | 1.08× | 0% | OK |
| Prismatic Ray | T2 | 1.74× | 1.28× | 1.23× | 1.04× | 0% | OK |
| Paint Roller | T1 | 1.73× | 1.06× | 1.15× | 1.09× | 17% | OK |
| Magnet | T1 | 1.72× | 1.18× | 1.22× | 1.03× | 0% | OK |
| Field Stone | T1 | 1.71× | 0.95× | 1.19× | 1.26× | 0% | OK |
| World Brush | T3 | 1.70× | 1.08× | 1.05× | 1.02× | 0% | OK |
| Snowball | T1 | 1.68× | 1.12× | 1.27× | 1.14× | 0% | OK |
| Greedy Chest | T2 | 1.68× | 1.15× | 1.01× | 1.14× | 0% | OK |
| Trash Compactor | T2 | 1.68× | 1.06× | 1.42× | 1.33× | 0% | OK |
| Twin Seed | T2 | 1.68× | 0.99× | 1.04× | 1.06× | 0% | OK |
| Falling Tiles | T1 | 1.67× | 1.01× | 1.11× | 1.10× | 0% | OK |
| Understudy | T3 | 1.65× | 1.18× | 1.20× | 1.02× | 0% | OK |
| Neat Freak | T1 | 1.64× | 1.06× | 1.13× | 1.06× | 0% | OK |
| Blast Powder | T1 | 1.61× | 1.04× | 1.06× | 1.02× | 0% | OK |
| Wild Card | T2 | 1.58× | 0.97× | 1.06× | 1.08× | 0% | OK |
| Chaos Shard | T2 | 1.57× | 1.11× | 1.24× | 1.12× | 0% | OK |
| Aegis Ward | T2 | 1.54× | 1.12× | 1.15× | 1.03× | 0% | OK |
| Clone Mirror | T2 | 1.47× | 1.13× | 1.40× | 1.24× | 0% | OK |
| Keen Dagger | T1 | 1.43× | 1.03× | 1.04× | 1.01× | 0% | OK |
| Sniper Lens | T3 | 1.41× | 1.27× | 1.38× | 1.08× | 0% | OK |
| Crossbow Sight | T2 | 1.37× | 1.00× | 1.35× | 1.36× | 0% | DEAD_EVO_BRANCH |
| Echo Stone | T3 | 1.37× | 1.13× | 1.27× | 1.12× | 0% | OK |
| Overvolt Coil | T3 | 1.32× | 1.07× | 1.11× | 1.03× | 0% | OK |
| Golden Goose | T2 | 1.31× | 1.07× | 1.00× | 1.07× | 0% | OK |
| Link Stone | T1 | 1.22× | 1.10× | 1.35× | 1.23× | 0% | OK |
| Rally Horn | T2 | 1.00× | 1.36× | 1.35× | 1.01× | 0% | OK |

## Phase-1 Iconic Cross-Unions (24 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.00× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.26× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.35× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.44× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 1.03× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.59× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.24× | OK |
| Streamer Piñata | pinata + link-stone | 1.22× | OK |
| Sonic Boom | echo-stone + war-drum | 1.13× | OK |
| Mural Master | paint-roller + world-brush | 1.26× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.41× | OK |
| Bounty Corral | card-lasso + magnet | 1.08× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.32× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.48× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.17× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.19× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.11× | OK |
| Twin Joker | wild-card + understudy | 1.06× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.08× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.42× | OK |
| Woven Grid | neat-freak + link-stone | 1.16× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.24× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.24× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.01× | OK |

## Flagged Relics (0 / 102)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|

## Red-Team Combo Checks (All 15 Heroes) & Evolutionary Combo Hunter (300 trials · 36 findings)

| Combo | Clear % | Boss Sets | Boss Clock Left | Blowout % | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| Axolotl Econ-Echo-Blast (Nathan 99740 Shell: High Tide + Catalyst + Purse + Midas + Cannon) | 67% | 6.3 | 60% | 75% | 354938 | 6.7 | OK |
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 5.2 | 66% | 67% | 595084 | 8.0 | OK |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 7.5 | 58% | 33% | 308065 | 7.7 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 83% | 6.6 | 55% | 40% | 657997 | 7.2 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 3.2 | 75% | 100% | 675454 | 8.0 | Boss blowout (3.17 avg Sets < 4, 75% clock left) |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 83% | 8.4 | 52% | 20% | 319142 | 7.3 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 10.0 | 44% | 33% | 292851 | 7.3 | OK |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Midas) | 50% | 2.7 | 78% | 100% | 807344 | 5.2 | Boss blowout (2.67 avg Sets < 4, 78% clock left) |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 4.5 | 75% | 83% | 524091 | 7.2 | OK |
| Fox Blitz (Fox + War Drum + Speed Sparks + Echo + Flawless) | 100% | 8.2 | 59% | 33% | 344713 | 8.0 | OK |
| Panda 3-Slot Blast (Panda + Blast Powder + Iron Bamboo + Glass Furnace) | 100% | 7.8 | 50% | 50% | 287378 | 7.7 | OK |
| Platypus Gear ×3 (Platypus + Chaos Shard + Super Ball + Bouncer Pin) | 83% | 7.0 | 53% | 20% | 328212 | 7.5 | OK |
| Sloth Patient Crit (Sloth + Sniper Lens + Executioner + Glass Lance) | 100% | 9.5 | 49% | 17% | 285812 | 7.5 | OK |
| Raccoon 9-Slot Syndicate (Raccoon + Black Market + Jackpot Crown + Coupon Clip) | 67% | 12.0 | 39% | 0% | 383311 | 6.3 | OK |
| Corgi Golden Holo (Corgi + Pinata + Holo Fuse + Golden Catalyst) | 100% | 4.7 | 74% | 83% | 669344 | 8.0 | OK |
| Monkey Wing Mirror (Monkey + Crossbow Sight + Top Banana + Polar Opposites) | 100% | 12.3 | 39% | 17% | 292853 | 6.5 | OK |
