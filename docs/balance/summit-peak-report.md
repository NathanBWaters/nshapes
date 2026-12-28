# Summit Peak 5-Pillar Balance Report (deep)

Generated: 2026-12-28T16:21:09.977Z · Total Simulated Climbs: **4617**

## Executive Health Scorecard: **90 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration Accuracy | 15 / 15 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 10 / 20 |
| 3. 5-Persona × 3-Difficulty Multi-Path & 15-Hero Parity | 20 / 20 |
| 4. 36-Weapon & 72-Evo Branch Craft | 15 / 15 |
| 5. Relic Honesty & Counterfactual Lift (102 Relics) | 15 / 15 |
| 6. Floor Curve, Red-Team & Nathan Probe | 15 / 15 |

### Tuning Outliers to Address Next
- Pillar 2 Hero share 37.3% outside 20–35% target band.
- Pillar 2 Weapons share 27.7% outside 30–45% target band.
- Pillar 3 Hero power spread 1.48× (>1.45× target; top=Chill Capybara, bottom=Plump Pig).

## Pillar 1 — PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 3.4% / 25% cap · Observed Mistake Rate: 7.0% · Hint Rate: 3.8%)

| Traits | Samples | PostHog Truth (ms) | Sim Median (ms) | Drift % | Verdict |
|---|---:|---:|---:|---:|---|
| 2T | 4075 | 4188ms | 4150ms | 0.9% | PASS |
| 3T | 4573 | 5500ms | 5315ms | 3.4% | PASS |
| 4T | 982 | 8438ms | 8248ms | 2.3% | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **120** · Single Relic Dominance: **money-cannon (5.2%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **37.3%** | 20% – 35% | 8.6% | OUTSIDE |
| Weapons, Evos, Unions & Procs | **27.7%** | 30% – 45% | 35% | OUTSIDE |
| Relics, Deck & Board Forge | **35%** | 25% – 40% | 31.2% (Base 25.2%) | PASS |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 4pt** (Cap <= 12pt) · Chal 5pt · BB 7pt · BlindSoup Std: **8%** (<25% cap) · ZeroReroll Unspent Coins: **13.6%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 90 | **84%** | 58–82% | 5.6 | 35693 | 34.7s | 4.3% | 0.2 | 2.7 | 0.4 | TUNE |
| standard | Dual2Bot | 90 | **82%** | 58–82% | 5.5 | 36584 | 34.5s | 3.8% | 0.1 | 2.6 | 0.3 | PASS |
| standard | LooperBot | 90 | **80%** | 55–80% | 5.5 | 40595 | 35.1s | 4% | 0.1 | 2.6 | 0.3 | PASS |
| standard | ZeroRerollHumanBot | 90 | **54%** | 50–75% | 4.7 | 23894 | 48.2s | 13.6% | 1.0 | 1.7 | 0.4 | PASS |
| standard | BlindSoupBot | 90 | **8%** | 0–25% | 2.2 | 15015 | 70.9s | 42.2% | 2.3 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 75 | **63%** | 38–62% | 4.9 | 77198 | 45.3s | 5.7% | 0.5 | 2.6 | 0.3 | TUNE |
| challenging | Dual2Bot | 75 | **64%** | 38–62% | 5.0 | 92144 | 44.7s | 7.7% | 0.4 | 2.8 | 0.3 | TUNE |
| challenging | LooperBot | 75 | **68%** | 35–60% | 5.0 | 89796 | 44.4s | 7.4% | 0.4 | 3.0 | 0.3 | TUNE |
| challenging | ZeroRerollHumanBot | 75 | **32%** | 22–45% | 3.4 | 34156 | 63.3s | 27.2% | 1.5 | 1.4 | 0.2 | PASS |
| challenging | BlindSoupBot | 75 | **0%** | 0–10% | 0.9 | 6151 | 85.7s | 58.9% | 1.9 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 75 | **60%** | 35–58% | 4.8 | 65904 | 54.7s | 4.7% | 1.3 | 2.3 | 0.2 | TUNE |
| big_brain | Dual2Bot | 75 | **67%** | 35–58% | 5.0 | 80616 | 53.8s | 4.9% | 1.3 | 2.3 | 0.1 | TUNE |
| big_brain | LooperBot | 75 | **63%** | 35–58% | 4.8 | 73963 | 52.8s | 5.3% | 1.1 | 2.2 | 0.1 | TUNE |
| big_brain | ZeroRerollHumanBot | 75 | **28%** | 18–40% | 3.1 | 51465 | 74.1s | 21.9% | 2.1 | 1.1 | 0.2 | PASS |
| big_brain | BlindSoupBot | 75 | **1%** | 0–5% | 1.1 | 33000 | 94.7s | 49.2% | 2.5 | 0.0 | 0.0 | PASS |

## 15-Hero Power Rankings (1.00× Weakest-Anchored, Focused Paths A/B/C)

| Rank | Hero | Archetype | Power | Std % | Chal % | BB % | Avg Floor | F6 Dmg/Set | Avg Fight | Status |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | Chill Capybara | Shape Anchor | **1.48×** | 100% | 100% | 100% | 6.0 | 75342 | 23.5s | STRONG_OP |
| 2 | Axolotl | Echo Healer | **1.44×** | 100% | 100% | 87% | 6.0 | 40799 | 26.1s | OK |
| 3 | Sly Fox | Fast ×2 Gear | **1.41×** | 100% | 80% | 53% | 6.0 | 33960 | 24.4s | OK |
| 4 | Emperor Penguin | Color Anchor | **1.37×** | 100% | 100% | 100% | 6.0 | 29123 | 28.3s | OK |
| 5 | Orange Tabby | Heart Shop | **1.36×** | 94% | 87% | 100% | 5.9 | 17742 | 31.2s | OK |
| 6 | Ember Tiger | Color Anchor | **1.34×** | 89% | 47% | 60% | 5.7 | 31270 | 26s | OK |
| 7 | Corgi | Deck Fetch | **1.30×** | 83% | 93% | 60% | 5.3 | 141260 | 33.5s | OK |
| 8 | Sleepy Sloth | Half Clock | **1.25×** | 83% | 93% | 93% | 5.8 | 15740 | 48s | OK |
| 9 | Crafty Platypus | 0 Base · ×3 Gear | **1.22×** | 78% | 20% | 27% | 5.5 | 15659 | 34s | OK |
| 10 | Cairn Turtle | Middle Spot | **1.21×** | 78% | 60% | 87% | 5.7 | 12628 | 40.4s | OK |
| 11 | March Hare | Every 3rd ×3 | **1.18×** | 78% | 47% | 27% | 5.4 | 27527 | 45.7s | OK |
| 12 | Monkey | Left ↔ Right | **1.16×** | 72% | 20% | 33% | 5.4 | 13617 | 45.2s | OK |
| 13 | Panda | 3-Slot ×2 | **1.07×** | 67% | 40% | 53% | 4.9 | 12889 | 40s | OK |
| 14 | Bandit Raccoon | 9 Weapons | **1.06×** | 61% | 47% | 33% | 4.9 | 41024 | 39.6s | OK |
| 15 | Plump Pig | Coin Saver | **1.00×** | 50% | 40% | 33% | 4.5 | 60373 | 38.6s | OK |

## Floor 1–6 Pacing Curve Across All 3 Difficulties

| Difficulty | Floor | Clear % | Avg Sets | Avg Dur | Avg Dmg/Set | Clock Left | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|
| standard | F1 | 100% | 5.3 | 21.8s | 102 | 76% | 157 |
| standard | F2 | 99% | 7.7 | 29.6s | 253 | 70% | 398 |
| standard | F3 | 96% | 8.7 | 36.2s | 659 | 63% | 1358 |
| standard | F4 | 98% | 7.7 | 36.3s | 2677 | 64% | 4722 |
| standard | F5 | 92% | 9.0 | 44.4s | 7299 | 58% | 11907 |
| standard | F6 | 96% | 7.7 | 42.2s | 37582 | 67% | 66847 |
| challenging | F1 | 100% | 9.0 | 36.4s | 112 | 60% | 186 |
| challenging | F2 | 96% | 10.5 | 42.7s | 305 | 57% | 539 |
| challenging | F3 | 92% | 11.4 | 49s | 972 | 52% | 2077 |
| challenging | F4 | 92% | 9.7 | 47.2s | 4257 | 53% | 7561 |
| challenging | F5 | 85% | 11.0 | 54.5s | 14497 | 51% | 20976 |
| challenging | F6 | 95% | 7.4 | 39.7s | 86320 | 72% | 152718 |
| big_brain | F1 | 100% | 7.8 | 40.5s | 184 | 61% | 308 |
| big_brain | F2 | 93% | 10.8 | 55s | 448 | 50% | 780 |
| big_brain | F3 | 92% | 10.6 | 58.2s | 1815 | 51% | 5521 |
| big_brain | F4 | 91% | 7.7 | 55.3s | 9599 | 53% | 17608 |
| big_brain | F5 | 86% | 9.0 | 66s | 21488 | 47% | 35568 |
| big_brain | F6 | 95% | 6.9 | 49.6s | 73646 | 66% | 105803 |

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
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 2.4 | 484970 | 8.0 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 100% | 6.1 | 233872 | 7.5 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 4.0 | 500986 | 7.8 | OK |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 88% | 8.0 | 283055 | 7.5 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 7.4 | 274483 | 8.0 | OK |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Laser Mint) | 88% | 4.0 | 1886996 | 7.4 | OK |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 2.0 | 329579 | 7.0 | OK |
