# Summit Peak 5-Pillar Balance Report (deep)

Generated: 2026-12-28T10:27:43.925Z · Total Simulated Climbs: **4617**

## Executive Health Scorecard: **100 / 100**

| Pillar | Score |
|---|---:|
| 1. PostHog Human Calibration Accuracy | 15 / 15 |
| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | 20 / 20 |
| 3. 5-Persona × 3-Difficulty Multi-Path & 15-Hero Parity | 20 / 20 |
| 4. 36-Weapon & 72-Evo Branch Craft | 15 / 15 |
| 5. Relic Honesty & Counterfactual Lift (102 Relics) | 15 / 15 |
| 6. Floor Curve, Red-Team & Nathan Probe | 15 / 15 |

## Pillar 1 — PostHog Human Calibration Drift Check

Status: **PASS** (Max Drift: 4.7% / 25% cap · Observed Mistake Rate: 6.9% · Hint Rate: 4.0%)

| Traits | Samples | PostHog Truth (ms) | Sim Median (ms) | Drift % | Verdict |
|---|---:|---:|---:|---:|---|
| 2T | 3835 | 4188ms | 4150ms | 0.9% | PASS |
| 3T | 4765 | 5500ms | 5251ms | 4.5% | PASS |
| 4T | 1038 | 8438ms | 8039ms | 4.7% | PASS |

## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)

Ablation Pairs: **120** · Single Relic Dominance: **money-cannon (4.3%)** (Cap <= 45%)

| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |
|---|---:|---|---:|---|
| Hero Passive & Rule-Breaker | **26.5%** | 20% – 35% | 7.2% | PASS |
| Weapons, Evos, Unions & Procs | **39.1%** | 30% – 45% | 39% | PASS |
| Relics, Deck & Board Forge | **34.4%** | 25% – 40% | 25.8% (Base 28%) | PASS |

## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet

Multi-Path Spread (A/B/C): **Std 0pt** (Cap <= 12pt) · Chal 3pt · BB 6pt · BlindSoup Std: **16%** (<25% cap) · ZeroReroll Unspent Coins: **3.7%** (<25% target)

| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| standard | Pure1Bot | 90 | **88%** | 58–82% | 5.8 | 30720 | 33.2s | 2% | 0.2 | 1.4 | 0.4 | TUNE |
| standard | Dual2Bot | 90 | **88%** | 58–82% | 5.8 | 33577 | 33.9s | 2.5% | 0.1 | 1.4 | 0.3 | TUNE |
| standard | LooperBot | 90 | **88%** | 55–80% | 5.7 | 27437 | 34.4s | 2.4% | 0.1 | 1.1 | 0.3 | TUNE |
| standard | ZeroRerollHumanBot | 90 | **62%** | 50–75% | 5.1 | 25000 | 47s | 3.7% | 1.1 | 7.3 | 0.6 | PASS |
| standard | BlindSoupBot | 90 | **16%** | 0–25% | 2.6 | 13829 | 67.9s | 46.8% | 2.3 | 0.0 | 0.0 | PASS |
| challenging | Pure1Bot | 75 | **79%** | 38–62% | 5.4 | 91715 | 38.8s | 5.2% | 0.4 | 2.1 | 0.5 | TUNE |
| challenging | Dual2Bot | 75 | **76%** | 38–62% | 5.2 | 112720 | 40.4s | 6.7% | 0.4 | 1.8 | 0.4 | TUNE |
| challenging | LooperBot | 75 | **76%** | 35–60% | 5.3 | 84966 | 38.5s | 7.1% | 0.4 | 1.8 | 0.5 | TUNE |
| challenging | ZeroRerollHumanBot | 75 | **32%** | 22–45% | 3.4 | 45507 | 62.1s | 22.3% | 1.5 | 6.0 | 0.3 | PASS |
| challenging | BlindSoupBot | 75 | **5%** | 0–10% | 1.4 | 19342 | 79.3s | 61.7% | 1.9 | 0.0 | 0.0 | PASS |
| big_brain | Pure1Bot | 75 | **75%** | 35–58% | 5.3 | 74927 | 47.5s | 3.6% | 1.4 | 1.1 | 0.3 | TUNE |
| big_brain | Dual2Bot | 75 | **72%** | 35–58% | 5.3 | 91339 | 48.4s | 2.8% | 1.1 | 1.5 | 0.3 | TUNE |
| big_brain | LooperBot | 75 | **69%** | 35–58% | 5.2 | 102832 | 49.8s | 3.3% | 1.1 | 1.4 | 0.2 | TUNE |
| big_brain | ZeroRerollHumanBot | 75 | **32%** | 18–40% | 3.4 | 56806 | 68.7s | 11.8% | 2.3 | 2.7 | 0.2 | PASS |
| big_brain | BlindSoupBot | 75 | **5%** | 0–5% | 1.2 | 33877 | 88.6s | 53.8% | 2.4 | 0.0 | 0.0 | PASS |

## 15-Hero Power Rankings (1.00× Weakest-Anchored, Focused Paths A/B/C)

| Rank | Hero | Archetype | Power | Std % | Chal % | BB % | Avg Floor | F6 Dmg/Set | Avg Fight | Status |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | Axolotl | Echo Healer | **1.31×** | 100% | 80% | 100% | 6.0 | 38231 | 21.6s | OK |
| 2 | Emperor Penguin | Color Anchor | **1.26×** | 100% | 100% | 93% | 6.0 | 26225 | 25.6s | OK |
| 3 | Chill Capybara | Shape Anchor | **1.25×** | 94% | 100% | 100% | 5.9 | 37947 | 27.1s | OK |
| 4 | Sly Fox | Fast ×2 Gear | **1.24×** | 94% | 80% | 73% | 5.9 | 25965 | 24.6s | OK |
| 5 | Ember Tiger | Color Anchor | **1.23×** | 94% | 93% | 87% | 5.9 | 28077 | 27.2s | OK |
| 6 | Panda | 3-Slot ×2 | **1.22×** | 94% | 73% | 47% | 5.9 | 16564 | 31.6s | OK |
| 7 | Plump Pig | Coin Saver | **1.22×** | 94% | 87% | 60% | 5.9 | 53979 | 37.8s | OK |
| 8 | Orange Tabby | Heart Shop | **1.22×** | 94% | 67% | 60% | 5.9 | 14981 | 30.2s | OK |
| 9 | Sleepy Sloth | Half Clock | **1.20×** | 100% | 100% | 100% | 6.0 | 22981 | 44.6s | OK |
| 10 | Corgi | Deck Fetch | **1.15×** | 83% | 87% | 93% | 5.4 | 96728 | 30.6s | OK |
| 11 | March Hare | Every 3rd ×3 | **1.12×** | 89% | 60% | 53% | 5.4 | 15330 | 41.8s | OK |
| 12 | Cairn Turtle | Middle Spot | **1.09×** | 78% | 60% | 60% | 5.7 | 13092 | 43.6s | OK |
| 13 | Bandit Raccoon | 9 Weapons | **1.09×** | 78% | 87% | 53% | 5.5 | 28882 | 41.5s | OK |
| 14 | Crafty Platypus | 0 Base · ×3 Gear | **1.02×** | 61% | 27% | 53% | 5.3 | 12850 | 37.3s | OK |
| 15 | Monkey | Left ↔ Right | **1.00×** | 61% | 53% | 47% | 5.4 | 28064 | 44.1s | OK |

## Floor 1–6 Pacing Curve Across All 3 Difficulties

| Difficulty | Floor | Clear % | Avg Sets | Avg Dur | Avg Dmg/Set | Clock Left | Avg Big Chain |
|---|---:|---:|---:|---:|---:|---:|---:|
| standard | F1 | 100% | 5.8 | 23.6s | 89 | 74% | 136 |
| standard | F2 | 99% | 6.7 | 25.5s | 280 | 75% | 444 |
| standard | F3 | 100% | 6.8 | 29.3s | 886 | 73% | 1677 |
| standard | F4 | 99% | 7.3 | 36s | 2743 | 66% | 4913 |
| standard | F5 | 95% | 9.0 | 43.9s | 7280 | 60% | 12303 |
| standard | F6 | 95% | 8.6 | 46.1s | 30616 | 65% | 61512 |
| challenging | F1 | 97% | 10.0 | 40.2s | 99 | 55% | 168 |
| challenging | F2 | 99% | 9.3 | 37.9s | 384 | 62% | 615 |
| challenging | F3 | 99% | 8.1 | 33.9s | 1493 | 67% | 2981 |
| challenging | F4 | 93% | 8.8 | 42.7s | 5462 | 59% | 9850 |
| challenging | F5 | 90% | 8.8 | 41.1s | 19851 | 63% | 27968 |
| challenging | F6 | 97% | 7.6 | 39.8s | 96142 | 71% | 160473 |
| big_brain | F1 | 100% | 8.1 | 42.1s | 169 | 60% | 282 |
| big_brain | F2 | 97% | 9.1 | 45.9s | 572 | 58% | 969 |
| big_brain | F3 | 98% | 8.3 | 46.4s | 2515 | 61% | 6736 |
| big_brain | F4 | 93% | 7.0 | 51s | 11707 | 57% | 19404 |
| big_brain | F5 | 86% | 8.3 | 60.6s | 36862 | 51% | 52948 |
| big_brain | F6 | 95% | 6.6 | 46.3s | 89536 | 69% | 122819 |

## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe

Verdict: **PASS** · Cleared Main Climb: **YES** (F6/6) · Total Combat: **268s** (4.5m vs. v0.1.480 18.2m F5 loss!) · Sets: 38 · Peak Chain: **37896**

| Floor | Won | Sets | Dur (s) | Avg Dmg/Set | Foe Health | Peak Chain |
|---:|:---:|---:|---:|---:|---:|---:|
| F1 | YES | 7 | 30.9s | 158 | 1100 | 224 |
| F2 | YES | 3 | 18.3s | 1353 | 3980 | 1438 |
| F3 | YES | 3 | 28.8s | 5160 | 14490 | 8946 |
| F4 | YES | 3 | 20.6s | 17252 | 51100 | 25820 |
| F5 | YES | 9 | 60.4s | 12652 | 113400 | 31616 |
| F6 | YES | 13 | 108.9s | 17724 | 229600 | 37896 |

## Pillar 4 — 36 Weapons & 72 Evolution Branches

| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Snowball | T1 | 1.60× | 1.00× | 1.08× | 1.08× | 33% | OK |
| Bonsai Sapling | T2 | 1.55× | 1.07× | 1.08× | 1.01× | 50% | OK |
| War Drum | T1 | 1.48× | 1.13× | 1.14× | 1.00× | 33% | OK |
| Rally Horn | T2 | 1.48× | 1.03× | 1.03× | 1.00× | 50% | OK |
| World Brush | T3 | 1.42× | 1.05× | 1.03× | 1.02× | 17% | OK |
| Mirror Shard | T2 | 1.41× | 1.07× | 1.05× | 1.02× | 0% | OK |
| Bowling Ball | T2 | 1.38× | 1.20× | 1.10× | 1.09× | 17% | OK |
| Sniper Lens | T3 | 1.38× | 1.20× | 1.12× | 1.07× | 17% | OK |
| Mirror Splitter | T1 | 1.36× | 1.05× | 1.11× | 1.06× | 17% | OK |
| Proximity Mine | T2 | 1.35× | 1.07× | 1.34× | 1.26× | 0% | OK |
| Understudy | T3 | 1.35× | 1.05× | 1.09× | 1.04× | 0% | OK |
| Oil Canister | T1 | 1.34× | 1.29× | 1.22× | 1.06× | 0% | OK |
| Aegis Ward | T2 | 1.30× | 1.01× | 1.07× | 1.06× | 17% | OK |
| Prism Compass | T3 | 1.30× | 1.46× | 1.15× | 1.26× | 0% | OK |
| Card Lasso | T2 | 1.27× | 1.06× | 1.19× | 1.12× | 0% | OK |
| Wild Card | T2 | 1.24× | 1.02× | 0.91× | 1.12× | 17% | OK |
| Flint Spark | T1 | 1.22× | 1.18× | 1.17× | 1.01× | 0% | OK |
| Field Stone | T1 | 1.22× | 1.05× | 1.37× | 1.30× | 33% | OK |
| Prismatic Ray | T2 | 1.22× | 1.14× | 1.20× | 1.05× | 17% | OK |
| Piñata | T2 | 1.22× | 0.96× | 1.16× | 1.22× | 0% | OK |
| Echo Stone | T3 | 1.20× | 1.05× | 1.32× | 1.26× | 0% | OK |
| Trash Compactor | T2 | 1.18× | 1.11× | 1.33× | 1.20× | 0% | OK |
| Magnet | T1 | 1.17× | 1.05× | 1.13× | 1.08× | 0% | OK |
| Chaos Shard | T2 | 1.17× | 1.08× | 1.08× | 1.00× | 0% | OK |
| Crossbow Sight | T2 | 1.16× | 0.95× | 1.13× | 1.19× | 0% | OK |
| Twin Seed | T2 | 1.16× | 1.12× | 1.08× | 1.04× | 0% | OK |
| Falling Tiles | T1 | 1.15× | 1.00× | 1.04× | 1.04× | 0% | OK |
| Blast Powder | T1 | 1.14× | 1.19× | 1.00× | 1.19× | 0% | OK |
| Neat Freak | T1 | 1.11× | 1.26× | 1.12× | 1.12× | 0% | OK |
| Greedy Chest | T2 | 1.10× | 1.18× | 1.00× | 1.17× | 0% | OK |
| Keen Dagger | T1 | 1.09× | 1.02× | 1.07× | 1.05× | 0% | OK |
| Clone Mirror | T2 | 1.07× | 1.15× | 1.45× | 1.25× | 0% | OK |
| Paint Roller | T1 | 1.05× | 1.08× | 1.24× | 1.14× | 0% | OK |
| Overvolt Coil | T3 | 1.03× | 1.10× | 1.06× | 1.04× | 0% | OK |
| Golden Goose | T2 | 1.01× | 1.02× | 1.00× | 1.02× | 0% | OK |
| Link Stone | T1 | 1.00× | 1.07× | 1.19× | 1.11× | 0% | OK |

## Phase-1 Iconic Cross-Unions (24 Evaluated)

| Union | Pair | Lift vs Base | Status |
|---|---|---:|---|
| Gilded Dragon | golden-goose + greedy-chest | 1.09× | OK |
| Nova Cannon | blast-powder + prismatic-ray | 1.54× | OK |
| Accordion Grid | field-stone + trash-compactor | 1.46× | OK |
| Twin Kaleidoscope | clone-mirror + twin-seed | 1.44× | OK |
| Arc Pinball | overvolt-coil + chaos-shard | 1.04× | OK |
| Avalanche Peak | falling-tiles + snowball | 1.57× | OK |
| Solar Refinery | mirror-splitter + oil-canister | 1.20× | OK |
| Streamer Piñata | pinata + link-stone | 1.26× | OK |
| Sonic Boom | echo-stone + war-drum | 1.40× | OK |
| Mural Master | paint-roller + world-brush | 1.49× | OK |
| Scorched Alley | bowling-ball + flint-spark | 1.22× | OK |
| Bounty Corral | card-lasso + magnet | 1.03× | OK |
| Deadeye Scope | sniper-lens + crossbow-sight | 1.15× | OK |
| Ironwood Grove | bonsai-sapling + mirror-shard | 1.29× | OK |
| Chain Crater | proximity-mine + blast-powder | 1.20× | OK |
| Storm Beam | rally-horn + prismatic-ray | 1.17× | OK |
| Dragon Forge | greedy-chest + flint-spark | 1.27× | OK |
| Twin Joker | wild-card + understudy | 1.32× | OK |
| Mirage Chorus | echo-stone + clone-mirror | 1.22× | OK |
| Bulwark Anvil | aegis-ward + mirror-shard | 1.50× | OK |
| Woven Grid | neat-freak + link-stone | 1.15× | OK |
| Zenith Prism | prism-compass + prismatic-ray | 1.19× | OK |
| Frostbite Shiv | keen-dagger + snowball | 1.30× | OK |
| Gilded Canvas | golden-goose + paint-roller | 1.18× | OK |

## Flagged Relics (0 / 102)

| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |
|---|---:|---:|---:|---:|---:|---|

## Red-Team Combo Checks & Evolutionary Combo Hunter (400 trials · 0 findings)

| Combo | Clear % | Boss Matches | Max Chain DMG | Avg Floor | Verdict |
|---|---:|---:|---:|---:|---|
| Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner) | 100% | 4.5 | 453897 | 8.0 | OK |
| Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide) | 100% | 3.5 | 471025 | 8.0 | OK |
| Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal) | 88% | 4.3 | 397008 | 7.6 | OK |
| Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics) | 100% | 3.6 | 415821 | 8.0 | OK |
| Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil) | 88% | 11.0 | 4308278 | 7.5 | OK |
| Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom) | 100% | 6.3 | 255037 | 8.0 | OK |
| Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Laser Mint) | 100% | 3.0 | 1092606 | 8.0 | OK |
| Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist) | 100% | 2.3 | 1036327 | 7.3 | OK |
