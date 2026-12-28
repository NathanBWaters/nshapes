# Summit Peak 5-Pillar Balance Report (deep)

Generated: 2026-12-28T18:11:36.945Z · Total Simulated Climbs: **4617**

## Executive Health Scorecard: **88 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration Accuracy | 15 / 15 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 10 / 20 |
| 3. 5-Persona × 3-Difficulty Multi-Path & 15-Hero Parity | 18 / 20 |
| 4. 36-Weapon & 72-Evo Branch Craft | 15 / 15 |
| 5. Relic Honesty & Counterfactual Lift (102 Relics) | 15 / 15 |
| 6. Floor Curve, Red-Team & Nathan Probe | 15 / 15 |

### Tuning Outliers to Address Next
- Pillar 2 Hero share 39.7% outside 20–35% target band.
- Pillar 2 Weapons share 26.7% outside 30–45% target band.
- Pillar 3 Hero power spread 1.57× (>1.45× target; top=Chill Capybara, bottom=Plump Pig).

## Pillar 1 — PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 2.8% / 25% cap · Observed Mistake Rate: 6.9% · Hint Rate: 3.9%)

| Traits | Samples | PostHog Truth (ms) | Sim Median (ms) | Drift % | Verdict |
|---|---:|---:|---:|---:|---|
| 2T | 4044 | 4188ms | 4150ms | 0.9% | PASS |
| 3T | 4593 | 5500ms | 5348ms | 2.8% | PASS |
| 4T | 1052 | 8438ms | 8283ms | 1.8% | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **120** · Single Relic Dominance: **prism-shard (4.8%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **39.7%** | 20% – 35% | 8.7% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **26.7%** | 30% – 45% | 35.4% | OUTSIDE |
| Relics, Deck & Board Forge | **33.6%** | 25% – 40% | 30.2% (Base 25.8%) | PASS |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 3pt** (Cap <= 12pt) · Chal 8pt · BB 8pt · BlindSoup Std: **8%** (<25% cap) · ZeroReroll Unspent Coins: **14%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 90 | **82%** | 58–82% | 5.6 | 33488 | 36s | 4.2% | 0.2 | 2.8 | 0.4 | PASS |
| standard | Dual2Bot | 90 | **81%** | 58–82% | 5.5 | 34387 | 35.6s | 3.5% | 0.1 | 2.5 | 0.2 | PASS |
| standard | LooperBot | 90 | **79%** | 55–80% | 5.5 | 35734 | 36.1s | 3.9% | 0.2 | 2.5 | 0.3 | PASS |
| standard | ZeroRerollHumanBot | 90 | **52%** | 50–75% | 4.6 | 24393 | 48.7s | 14% | 1.1 | 1.7 | 0.4 | PASS |
| standard | BlindSoupBot | 90 | **8%** | 0–25% | 2.2 | 15015 | 70.9s | 42.2% | 2.3 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 75 | **64%** | 38–62% | 4.9 | 76996 | 45.5s | 6.4% | 0.5 | 2.8 | 0.3 | TUNE |
| challenging | Dual2Bot | 75 | **61%** | 38–62% | 4.9 | 82909 | 45.3s | 7.3% | 0.4 | 2.7 | 0.2 | PASS |
| challenging | LooperBot | 75 | **69%** | 35–60% | 5.0 | 86506 | 44.1s | 7.3% | 0.4 | 3.1 | 0.3 | TUNE |
| challenging | ZeroRerollHumanBot | 75 | **33%** | 22–45% | 3.5 | 38215 | 63.4s | 27.1% | 1.6 | 1.4 | 0.3 | PASS |
| challenging | BlindSoupBot | 75 | **0%** | 0–10% | 0.9 | 6151 | 85.7s | 58.9% | 1.9 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 75 | **59%** | 35–58% | 4.8 | 66202 | 54.7s | 4.7% | 1.3 | 2.3 | 0.2 | TUNE |
| big_brain | Dual2Bot | 75 | **67%** | 35–58% | 4.9 | 76136 | 54.8s | 4.7% | 1.3 | 2.3 | 0.2 | TUNE |
| big_brain | LooperBot | 75 | **60%** | 35–58% | 4.7 | 64621 | 54.9s | 4.9% | 1.2 | 2.3 | 0.1 | TUNE |
| big_brain | ZeroRerollHumanBot | 75 | **29%** | 18–40% | 3.2 | 49171 | 74.1s | 21.5% | 2.2 | 1.1 | 0.2 | PASS |
| big_brain | BlindSoupBot | 75 | **1%** | 0–5% | 1.1 | 33000 | 94.7s | 49.2% | 2.5 | 0.0 | 0.0 | PASS |

## 15-Hero Power Rankings (1.00× Weakest-Anchored, Focused Paths A/B/C)

| Rank | Hero | Archetype | Power | Std % | Chal % | BB % | Avg Floor | F6 Dmg/Set | Avg Fight | Status |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | Chill Capybara | Shape Anchor | **1.57×** | 100% | 100% | 100% | 6.0 | 75788 | 23.2s | STRONG_OP |
| 2 | Axolotl | Echo Healer | **1.53×** | 100% | 100% | 100% | 6.0 | 42412 | 26.1s | STRONG_OP |
| 3 | Sly Fox | Fast ×2 Gear | **1.51×** | 100% | 80% | 67% | 6.0 | 34023 | 24.2s | STRONG_OP |
| 4 | Orange Tabby | Heart Shop | **1.48×** | 100% | 80% | 100% | 6.0 | 14298 | 31.7s | STRONG_OP |
| 5 | Emperor Penguin | Color Anchor | **1.46×** | 100% | 100% | 87% | 6.0 | 31306 | 28.4s | STRONG_OP |
| 6 | Ember Tiger | Color Anchor | **1.42×** | 89% | 53% | 60% | 5.7 | 28072 | 26.2s | OK |
| 7 | Corgi | Deck Fetch | **1.37×** | 83% | 93% | 33% | 5.3 | 119142 | 34s | OK |
| 8 | Sleepy Sloth | Half Clock | **1.33×** | 83% | 93% | 93% | 5.8 | 15489 | 48.5s | OK |
| 9 | Crafty Platypus | 0 Base · ×3 Gear | **1.31×** | 78% | 20% | 27% | 5.5 | 16198 | 33.7s | OK |
| 10 | Cairn Turtle | Middle Spot | **1.28×** | 78% | 60% | 80% | 5.7 | 11116 | 42.2s | OK |
| 11 | March Hare | Every 3rd ×3 | **1.28×** | 78% | 33% | 27% | 5.5 | 28779 | 45.7s | OK |
| 12 | Monkey | Left ↔ Right | **1.19×** | 67% | 20% | 27% | 5.4 | 10831 | 48.3s | OK |
| 13 | Bandit Raccoon | 9 Weapons | **1.08×** | 56% | 47% | 40% | 4.8 | 19867 | 43.2s | OK |
| 14 | Panda | 3-Slot ×2 | **1.05×** | 50% | 47% | 53% | 4.7 | 14764 | 44.5s | OK |
| 15 | Plump Pig | Coin Saver | **1.00×** | 50% | 47% | 33% | 4.3 | 48357 | 42.5s | OK |

## Floor 1–6 Pacing Curve Across All 3 Difficulties

| Difficulty | Floor | Clear % | Avg Sets | Avg Dur | Avg Dmg/Set | Clock Left | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|
| standard | F1 | 100% | 5.3 | 21.8s | 102 | 76% | 157 |
| standard | F2 | 99% | 7.6 | 29.4s | 255 | 70% | 395 |
| standard | F3 | 96% | 8.8 | 37.1s | 662 | 62% | 1357 |
| standard | F4 | 97% | 7.9 | 38.3s | 2599 | 61% | 4658 |
| standard | F5 | 92% | 9.4 | 45.8s | 7030 | 57% | 11441 |
| standard | F6 | 95% | 8.0 | 45.1s | 34511 | 65% | 63353 |
| challenging | F1 | 100% | 9.0 | 36.4s | 112 | 60% | 186 |
| challenging | F2 | 96% | 10.6 | 43.3s | 303 | 56% | 533 |
| challenging | F3 | 92% | 11.4 | 48.7s | 963 | 52% | 2080 |
| challenging | F4 | 92% | 9.8 | 47.7s | 4153 | 52% | 7512 |
| challenging | F5 | 85% | 11.1 | 54.5s | 14579 | 50% | 21393 |
| challenging | F6 | 95% | 7.3 | 40.2s | 82088 | 70% | 144027 |
| big_brain | F1 | 100% | 7.8 | 40.5s | 184 | 61% | 308 |
| big_brain | F2 | 93% | 10.8 | 54.9s | 448 | 50% | 780 |
| big_brain | F3 | 91% | 10.8 | 60.1s | 1784 | 48% | 5511 |
| big_brain | F4 | 89% | 8.0 | 58s | 8914 | 49% | 16936 |
| big_brain | F5 | 86% | 9.3 | 66.7s | 20495 | 46% | 35196 |
| big_brain | F6 | 95% | 7.0 | 51.1s | 69122 | 64% | 104085 |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **172s** (2.9m vs. v0.1.480 18.2m F5 loss!) · Sets: 30 · Peak Chain: **128819**

| Floor | Won | Sets | Dur (s) | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|
| F1 | YES | 5 | 20.2s | 232 | 1100 | 320 |
| F2 | YES | 9 | 51.1s | 453 | 3980 | 718 |
| F3 | YES | 3 | 13.4s | 4962 | 14490 | 6791 |
| F4 | YES | 3 | 21.4s | 17052 | 51100 | 38783 |
| F5 | YES | 8 | 54.7s | 14183 | 113400 | 30756 |
| F6 | YES | 2 | 11.5s | 115323 | 229600 | 128819 |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Bonsai Sapling | T2 | 1.61× | 1.03× | 1.05× | 1.02× | 50% | OK |
| Prism Compass | T3 | 1.60× | 1.21× | 1.13× | 1.07× | 33% | OK |
| Snowball | T1 | 1.58× | 1.04× | 1.11× | 1.07× | 33% | OK |
| Mirror Splitter | T1 | 1.53× | 1.11× | 1.12× | 1.01× | 33% | OK |
| Bowling Ball | T2 | 1.51× | 1.15× | 1.09× | 1.05× | 33% | OK |
| Proximity Mine | T2 | 1.51× | 1.14× | 1.21× | 1.06× | 33% | OK |
| Rally Horn | T2 | 1.48× | 1.07× | 1.07× | 1.00× | 50% | OK |
| War Drum | T1 | 1.47× | 1.15× | 1.18× | 1.03× | 33% | OK |
| Mirror Shard | T2 | 1.46× | 1.07× | 1.08× | 1.01× | 0% | OK |
| Oil Canister | T1 | 1.42× | 1.32× | 1.29× | 1.02× | 0% | OK |
| Prismatic Ray | T2 | 1.41× | 1.11× | 1.19× | 1.07× | 33% | OK |
| Aegis Ward | T2 | 1.40× | 1.07× | 1.19× | 1.12× | 50% | OK |
| World Brush | T3 | 1.40× | 1.10× | 1.06× | 1.04× | 17% | OK |
| Card Lasso | T2 | 1.39× | 1.10× | 1.19× | 1.08× | 0% | OK |
| Understudy | T3 | 1.38× | 1.13× | 1.11× | 1.02× | 0% | OK |
| Sniper Lens | T3 | 1.36× | 1.24× | 1.25× | 1.01× | 0% | OK |
| Wild Card | T2 | 1.35× | 1.07× | 1.06× | 1.01× | 33% | OK |
| Field Stone | T1 | 1.31× | 1.09× | 1.26× | 1.15× | 33% | OK |
| Flint Spark | T1 | 1.29× | 1.18× | 1.27× | 1.08× | 0% | OK |
| Chaos Shard | T2 | 1.29× | 1.19× | 1.18× | 1.01× | 0% | OK |
| Trash Compactor | T2 | 1.23× | 1.15× | 1.30× | 1.13× | 0% | OK |
| Neat Freak | T1 | 1.22× | 1.22× | 1.09× | 1.13× | 0% | OK |
| Twin Seed | T2 | 1.22× | 1.20× | 1.14× | 1.05× | 0% | OK |
| Overvolt Coil | T3 | 1.21× | 1.10× | 1.11× | 1.01× | 0% | OK |
| Piñata | T2 | 1.20× | 1.12× | 1.23× | 1.10× | 0% | OK |
| Blast Powder | T1 | 1.19× | 1.24× | 1.08× | 1.16× | 0% | OK |
| Magnet | T1 | 1.18× | 1.26× | 1.23× | 1.02× | 0% | OK |
| Clone Mirror | T2 | 1.18× | 1.15× | 1.33× | 1.15× | 0% | OK |
| Echo Stone | T3 | 1.18× | 1.17× | 1.36× | 1.16× | 0% | OK |
| Falling Tiles | T1 | 1.16× | 1.11× | 1.22× | 1.09× | 0% | OK |
| Paint Roller | T1 | 1.13× | 1.18× | 1.28× | 1.08× | 0% | OK |
| Keen Dagger | T1 | 1.13× | 1.05× | 1.21× | 1.15× | 0% | OK |
| Greedy Chest | T2 | 1.13× | 1.18× | 1.09× | 1.09× | 0% | OK |
| Crossbow Sight | T2 | 1.12× | 1.12× | 1.32× | 1.18× | 0% | OK |
| Link Stone | T1 | 1.06× | 1.16× | 1.34× | 1.16× | 0% | OK |
| Golden Goose | T2 | 1.00× | 1.11× | 1.05× | 1.05× | 0% | OK |

## Phase-1 Iconic Cross-Unions (24 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.17× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.60× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.46× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.52× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 1.26× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.57× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.31× | OK |
| Streamer Piñata | pinata + link-stone | 1.28× | OK |
| Sonic Boom | echo-stone + war-drum | 1.33× | OK |
| Mural Master | paint-roller + world-brush | 1.51× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.23× | OK |
| Bounty Corral | card-lasso + magnet | 1.14× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.21× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.29× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.15× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.35× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.28× | OK |
| Twin Joker | wild-card + understudy | 1.14× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.14× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.47× | OK |
| Woven Grid | neat-freak + link-stone | 1.20× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.14× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.26× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.20× | OK |

## Flagged Relics (1 / 102)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|
| Flawless Crystal (`flawless-crystal`) | T2 | 1.02× | 1.88× | 1.15× | 0 | UNIVERSAL_SOUP_OP |

## Red-Team Combo Checks & Evolutionary Combo Hunter (400 trials · 0 findings)

| Combo | Clear % | Boss Matches | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---|
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 4.5 | 514464 | 8.0 | OK |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 2.1 | 544200 | 8.0 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 100% | 6.4 | 468782 | 7.5 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 3.9 | 623613 | 7.8 | OK |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 88% | 9.9 | 400332 | 7.6 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 8.0 | 274483 | 7.8 | OK |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Laser Mint) | 88% | 5.9 | 1156628 | 7.4 | OK |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 2.1 | 309281 | 7.0 | OK |
