# NShapes Comprehensive Balance Pipeline Report

- **App Version:** `v0.1.383` · **Mode:** `standard` · **Generated:** `2026-12-13T06:09:11.413Z` · **Runtime:** `130.005s`
- **Registry:** 56 weapons · 168 evolutions (135 `{evo}`-scaled; 147 permanent, 21 one-shot) · 15 fighters
- **Comprehensive Balance Health Score:** **64.8 / 100** (+36.0 vs baseline)

## Executive Health Scorecard

| Pillar | Score | Key Live Metric |
|---|---:|---|
| Zero-Cap Hygiene | 10.0 / 10 | Soft-capped weapon tracks: **0** · Explicit evo caps: **0** |
| Weapon Effort-Tier Order | 10.2 / 15 | Human Gauntlet T1=0.969 / T2=1.008 / T3=1.089 (monotonic=YES) · Lv1 max=4.79× · Weak=11 |
| Evolution Triggerability | 12.5 / 20 | Untriggerable=**0** · Genuinely Weak=**5** · Dead One-Shots=**0** · Bot-Blind Illusions=33 |
| Evolution Parity & Runaways | 18.4 / 20 | Runaway OP=**3** · Weapons w/ >2.5× Intra-Spread=**2** (max 3.05×) · Perm=1.34× vs 1-Shot=1.40× |
| Endless & Red-Team Stability | 13.6 / 20 | Rate-1× Spread=**42844.5×** · Rate-1× 10⁹ Cap Clips=**0** · Hard Red-Team Violations=**0** |
| 15-Fighter Parity | 0.0 / 15 | Human Gauntlet spread=**1.84×** · Summit spread=**5.69×** |

## Before vs. After Movers (vs. Baseline)

| Metric | Before | After | Delta |
|---|---:|---:|---:|
| Health Score | 28.8 | **64.8** | +36.0 |
| Soft-Capped Weapon Tracks | 28 | **0** | -28 |
| Untriggerable Evolutions | 3 | **0** | -3 |
| Runaway OP Evolutions | 34 | **3** | -31 |
| Max Intra-Weapon Evo Spread | 19.48× | **3.05×** | -16.43× |
| Weapon Early Lv1 Max | 9.77× | **4.79×** | -4.98× |
| Rate-1× Endgame Build Spread | 1609406.3× | **42844.5×** | — |
| Rate-1× 10⁹ Cap Clips | 0 | **0** | 0 |
| 15-Fighter Human Spread | 1.35× | **1.84×** | 0.49× |

## 1. Weapons (56) — Top 12 & Bottom 12 (Multi-Lens)

| Weapon | Tier | Role | Unified | IB-3T | IB-5T | Early Lv1 | Camp 3T | Late 5T (A/E) | Human Gauntlet | Spire | Mult@240s |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Wild Card (`wild-card`) | T1 | board | **1.86×** | 2.49× | 3.19× | 2.22× | 2.55× | 3.08× / 4.12× | 1.225 | 1.707 | 1.00× |
| Temporal Rift (`temporal-rift`) | T2 | tempo | **1.81×** | 1.69× | 5.65× | 1.42× | 1.23× | 2.84× / 3.98× | 1.062 | 1.207 | 2.16× |
| Long Fuse (`long-fuse`) | T3 | gambles | **1.79×** | 1.68× | 3.19× | 3.28× | 2.85× | 7.10× / 18.14× | 1.382 | 2.219 | 3.58× |
| Fog Lantern (`fog-lantern`) | T3 | gambles | **1.64×** | 1.67× | 4.24× | 1.33× | 2.52× | 7.50× / 8.92× | 1.007 | 1.054 | 2.73× |
| Glass Sword (`glass-sword`) | T3 | tricks | **1.63×** | 2.17× | 3.35× | 4.17× | 2.89× | 5.86× / 8.84× | 0.987 | 0.896 | 3.16× |
| Cursed Idol (`cursed-idol`) | T3 | gambles | **1.60×** | 1.28× | 4.67× | 1.05× | 1.44× | 7.74× / 7.86× | 1.046 | 1.230 | 1.97× |
| Seeker Lens (`seeker-lens`) | T2 | insight | **1.58×** | 1.74× | 3.01× | 2.04× | 2.46× | 5.21× / 11.65× | 1.095 | 1.066 | 1.64× |
| Bounty Poster (`bounty-poster`) | T2 | tricks | **1.50×** | 1.86× | 2.14× | 2.35× | 2.11× | 2.69× / 3.77× | 1.124 | 1.114 | 1.91× |
| Chrono Shard (`chrono-shard`) | T1 | tempo | **1.49×** | 1.77× | 3.30× | 1.57× | 1.44× | 1.86× / 1.98× | 0.923 | 0.866 | 1.00× |
| Catalyst Prism (`catalyst-prism`) | T2 | tempo | **1.49×** | 1.89× | 2.01× | 3.70× | 3.00× | 4.90× / 8.08× | 1.138 | 1.141 | 1.88× |
| Rust (`rust`) | T3 | gambles | **1.49×** | 1.80× | 2.39× | 2.30× | 3.75× | 5.81× / 10.79× | 1.067 | 1.048 | 2.99× |
| Snowball (`snowball`) | T2 | tricks | **1.49×** | 2.07× | 2.62× | 4.54× | 3.27× | 5.01× / 12.38× | 0.947 | 0.882 | 1.52× |
| Soul Harvest (`soul-harvest`) | T1 | survival | **1.04×** | 1.06× | 1.13× | 1.12× | 1.14× | 1.47× / 1.60× | 0.988 | 1.084 | 1.00× |
| Blast Powder (`blast-powder`) | T1 | damage | **1.03×** | 1.02× | 1.16× | 1.68× | 1.61× | 3.53× / 4.04× | 0.974 | 0.846 | 1.00× |
| Fortune's Favor (`fortunes-favor`) | T1 | insight | **1.01×** | 1.04× | 1.04× | 1.09× | 0.99× | 0.94× / 0.98× | 0.980 | 1.067 | 1.00× |
| Growth Seed (`growth-seed`) | T1 | board | **1.00×** | 1.11× | 1.05× | 1.38× | 1.62× | 2.14× / 2.73× | 0.927 | 0.966 | 1.00× |
| Fortune's Blessing (`fortunes-blessing`) | T1 | insight | **0.99×** | 0.98× | 1.06× | 1.07× | 1.09× | 0.95× / 1.01× | 0.955 | 0.973 | 1.00× |
| Chaos Shard (`chaos-shard`) | T1 | damage | **0.98×** | 0.98× | 1.04× | 1.21× | 1.16× | 2.26× / 2.35× | 0.956 | 1.165 | 1.00× |
| Life Link (`life-link`) | T1 | survival | **0.93×** | 1.18× | 0.94× | 1.65× | 1.67× | 1.72× / 2.31× | 0.825 | 0.528 | 1.00× |
| Field Stone (`field-stone`) | T1 | board | **0.88×** | 0.86× | 0.91× | 0.80× | 0.92× | 1.19× / 1.16× | 0.867 | 0.975 | 1.00× |
| Link Stone (`connector`) | T1 | chains | **0.86×** | 1.14× | 0.83× | 1.34× | 1.20× | 1.57× / 2.11× | 0.758 | 1.082 | 1.00× |
| Prismatic Ray (`prismatic-ray`) | T1 | damage | **0.84×** | 1.10× | 1.16× | 1.20× | 1.24× | 2.34× / 2.63× | 0.625 | 0.294 | 1.00× |
| Life Vessel (`life-vessel`) | T1 | survival | **0.82×** | 1.01× | 1.01× | 1.09× | 1.12× | 1.05× / 1.09× | 0.664 | 0.365 | 1.00× |
| Clarity Lens (`clarity-lens`) | T1 | board | **0.75×** | 0.98× | 0.45× | 0.49× | 0.90× | 0.36× / 0.21× | 0.840 | 0.836 | 1.00× |

## 2. Evolutions (168) — Outliers, Dead Triggers & Intra-Weapon Parity

### Top 15 Evolutions (3T-Synergy & Human Gauntlet)
| Evolution | Life | Cond | 3T-Solo | 3T-Syn | Oracle | 5T-Avg | Human G. | Spire | MaxEvo | Triage |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| Blind Genius (`seeker-lens:eureka-flash`) | Perm | resource_action | 3.82× | **3.42×** | 6.55× | 3.43× | 2.593 | 1.452 | 7 | STRONG_OP |
| Golden Touch (`fortunes-favor:golden-touch`) | Perm | synergy_delta | 2.88× | **2.90×** | 6.93× | 3.24× | 1.324 | 1.001 | 3 | STRONG_OP |
| Paid Explosives (`fortunes-favor:gold-rush-blast`) | Perm | synergy_delta | 2.57× | **2.79×** | 4.75× | 2.86× | 1.260 | 1.010 | 16 | OK |
| Twin Echoes (`twin-seed:mirrored-echo`) | Perm | trick_payout | 1.35× | **2.69×** | 3.68× | 1.89× | 1.032 | 1.151 | 8 | OK |
| Pristine Edge (`life-vessel:vital-bastion`) | Perm | board_state | 1.36× | **2.64×** | 6.10× | 2.45× | 1.006 | 1.005 | 6 | OK |
| Patient Dew (`time-drop:golden-hour`) | Perm | patient_sets | 2.49× | **2.61×** | 1.00× | 2.65× | 1.265 | 1.158 | 0 | OK |
| Hoarder's Glare (`seeker-lens:hoarders-glare`) | Perm | resource_action | 2.10× | **2.50×** | 2.57× | 2.52× | 1.119 | 1.001 | 7 | OK |
| Bounty Atlas (`fortunes-blessing:gilded-oracle`) | Perm | synergy_delta | 2.67× | **2.41×** | 7.01× | 3.65× | 1.958 | 1.621 | 14 | STRONG_OP |
| Feedback Loop (`chain-reaction:feedback-loop`) | Perm | weapon_proc | 1.44× | **2.40×** | 7.47× | 3.09× | 1.003 | 0.897 | 7 | STRONG_OP |
| Gilded Jackpot (`pinata:gilded-jackpot`) | Perm | special_cards_matched | 1.90× | **2.31×** | 5.33× | 1.95× | 1.263 | 1.029 | 9 | OK |
| Tighter Rope (`tightrope:high-wire-act`) | Perm | trick_payout | 2.02× | **2.20×** | 6.60× | 2.52× | 2.303 | 1.843 | 9 | STRONG_OP |
| Hired Gun (`bounty-poster:dead-or-alive`) | Perm | trick_payout | 1.89× | **2.29×** | 9.59× | 2.04× | 1.271 | 1.086 | 8 | OK |
| Marked Column (`blast-powder:cluster-charge`) | Perm | weapon_proc | 1.00× | **2.28×** | 6.34× | 1.00× | 0.920 | 1.136 | 9 | BOT_OR_5T_BLIND_ILLUSION |
| Sticky Web (`web-weaver:silk-snare`) | Perm | resource_action | 2.23× | **2.14×** | 6.18× | 2.64× | 1.154 | 0.986 | 15 | OK |
| Power Grid (`amplifier-coil:power-grid`) | Perm | resource_action | 1.00× | **2.13×** | 5.27× | 1.00× | 1.000 | 1.000 | 18 | BOT_OR_5T_BLIND_ILLUSION |

### Flagged Untriggerable / Weak / Net-Negative Evolutions (5)
| Evolution | Triage | Cond | 3T-Syn | Oracle | 5T-Avg | Human G. | Ign(Orc) | Trigs(Hum) |
|---|---|---|---:|---:|---:|---:|---:|---:|
| Skipped-Parry Grudge (`devils-bargain:blood-tithe`) | `GENUINELY_WEAK` | resource_action | 1.00× | 1.00× | 1.00× | 0.994 | 0% | 1.00 |
| Blue Douse (`long-fuse:playing-with-fire`) | `GENUINELY_WEAK` | color_set | 1.05× | 0.87× | 0.84× | 1.010 | 100% | 0.33 |
| Decoy Trap (`decoy:red-herring`) | `GENUINELY_WEAK` | trick_payout | 1.00× | 1.02× | 0.96× | 1.000 | 83% | 0.00 |
| Anchor Time (`chrono-shard:time-sight`) | `GENUINELY_WEAK` | quick_sets | 1.00× | 1.07× | 1.00× | 1.006 | 100% | 4.00 |
| Steam Shatter (`ice-block:cryo-prism`) | `GENUINELY_WEAK` | trick_payout | 0.99× | 1.07× | 1.02× | 1.000 | 100% | 0.00 |

### Top 10 Intra-Weapon Evolution Spreads
| Weapon | 3T-Syn Spread | Best Evolution | Worst Evolution |
|---|---:|---|---|
| Twin Seed (`twin-seed`) | **3.05×** | Twin Echoes (2.69×) | Circle Twins (0.88×) |
| Life Vessel (`life-vessel`) | **2.64×** | Pristine Edge (2.64×) | Crack the Vessel (1.00×) |
| Time Drop (`time-drop`) | **2.47×** | Patient Dew (2.61×) | Shading Dew (1.06×) |
| Fortune's Blessing (`fortunes-blessing`) | **2.38×** | Bounty Atlas (2.41×) | Mint Circles (1.01×) |
| Fortune's Favor (`fortunes-favor`) | **2.28×** | Golden Touch (2.90×) | Golden Numbers (1.27×) |
| Piñata (`pinata`) | **2.21×** | Gilded Jackpot (2.31×) | Candy Barrage (1.04×) |
| Tightrope (`tightrope`) | **2.21×** | Tighter Rope (2.20×) | Row Tightrope (0.99×) |
| Chain Reaction (`chain-reaction`) | **2.18×** | Feedback Loop (2.40×) | Bolt Chain (1.10×) |
| Crystal Orb (`crystal-orb`) | **2.17×** | Astral Cash-In (2.00×) | Compact Vision (0.92×) |
| Web Spinner (`web-weaver`) | **2.15×** | Sticky Web (2.14×) | Triangle Web (0.99×) |

## 3. Starfall Summit Endless Scaling-Rate Sweep & 3-Axis Breakdown

| Build Shell | `1.0×` (Adventure) | `1.8×` (Summit A2/3) | `3.0×` (Endless A4) | `6.0×` (Endless A6) |
|---|---:|---:|---:|---:|
| Tier1-Utility (Tabby) | 341,739 (1.5×) | 368,354 (1.8×) | 409,817 (2.4×) | 524,745 (4.0×) |
| Penguin-Prism-Battery | 1,552,455 (2.5×) | 2,982,086 (3.6×) | 4,572,714 (5.7×) | 9,661,907 (14.1×) |
| Understudy-Shaded (Fox) | 2,952,833 (3.9×) | 11,273,514 (8.7×) | 70,411,114 (25.7×) | 2,115,520,663 (291.6×) |
| Compact-Nuke (Raccoon) | 14,641,625,145 (3.4×) | 21,864,947,601 (5.2×) | 34,681,808,291 (8.4×) | 81,236,587,174 (20.3×) |
| Monkey-Holo-Encore | 9,185,602 (4.9×) | 25,275,813 (7.8×) | 69,625,988 (14.5×) | 305,753,412 (44.7×) |
| Wild-Anchor-Nova (Peng) | 2,782,474,476 (3.4×) | 4,016,980,071 (5.1×) | 6,062,366,889 (8.0×) | 12,608,120,772 (17.4×) |

## 4. 15 Fighters (Fresh Real-Enemy Gauntlet)

| Fighter | Human Clear | Human Mult | Avg Mult | Spire Mult | Human Win% | Human Surv% |
|---|---:|---:|---:|---:|---:|---:|
| Sleepy Sloth | 0.867 | **1.84×** | 1.97× | 5.69× | 82% | 82% |
| Orange Tabby | 0.794 | **1.69×** | 1.64× | 3.54× | 82% | 88% |
| Corgi | 0.779 | **1.66×** | 1.75× | 4.09× | 75% | 92% |
| Bandit Raccoon | 0.695 | **1.48×** | 1.00× | 1.59× | 68% | 79% |
| Monkey | 0.656 | **1.39×** | 1.63× | 2.62× | 74% | 78% |
| Panda | 0.619 | **1.32×** | 1.59× | 2.32× | 79% | 85% |
| March Hare | 0.578 | **1.23×** | 1.46× | 1.98× | 65% | 71% |
| Plump Pig | 0.577 | **1.23×** | 1.82× | 2.49× | 67% | 74% |
| Crafty Platypus | 0.573 | **1.22×** | 1.83× | 2.67× | 72% | 75% |
| Axolotl | 0.569 | **1.21×** | 1.56× | 2.00× | 72% | 78% |
| Cairn Turtle | 0.537 | **1.14×** | 1.56× | 1.79× | 72% | 72% |
| Emperor Penguin | 0.520 | **1.11×** | 1.63× | 1.92× | 68% | 71% |
| Ember Tiger | 0.518 | **1.10×** | 1.60× | 1.71× | 69% | 85% |
| Sly Fox | 0.475 | **1.01×** | 1.15× | 1.00× | 64% | 71% |
| Chill Capybara | 0.470 | **1.00×** | 1.61× | 1.54× | 67% | 71% |

## 5. Red-Team, Automated Combo Hunter & Top Synergy Epistasis

- Red-Team 15-shell audit (W2–W5 + 3 Overlords, Starfall Wager +2): **PASSED** (73 notices: `{"base_damage_share":73}`)

| Fighter (5-5 Wager +2 Search) | Belt | Avg Sets | Min Sets | Win% | Blowout |
|---|---|---:|---:|---:|---|
| Bandit Raccoon | `cursed-idol, pinata, fortunes-blessing, rust` | 13.8 | 9 | 100% | no |
| Emperor Penguin | `catalyst-prism, wild-card, rainbow-charm, glass-sword` | 8.0 | 7 | 100% | no |
| Monkey | `fog-lantern, growth-seed, wild-card, catalyst-prism` | 7.8 | 7 | 100% | no |
| Sly Fox | `cascade-core, amplifier-coil, flint-spark, encore-mask` | 14.6 | 10 | 100% | no |
| Plump Pig | `catalyst-prism, wild-card, fog-lantern, war-drum` | 7.2 | 6 | 100% | no |
| Orange Tabby | `life-link, soul-harvest, mending-charm, blast-powder` | 9.8 | 8 | 100% | no |

| Top Synergy Pair (Evos ON) | Pair Lift | Epistasis | Max Mult | Max `{evo}` |
|---|---:|---:|---:|---:|
| `catalyst-prism` + `wild-card` | **164.62×** | 6.12× | 9.22× | 25 |
| `wild-card` + `fog-lantern` | **33.55×** | 1.12× | 10.40× | 6 |
| `fog-lantern` + `rust` | **16.05×** | 0.46× | 5.58× | 5 |
| `wild-card` + `ice-block` | **12.59×** | 1.00× | 4.08× | 5 |
| `life-vessel` + `life-link` | **10.65×** | 1.14× | 2.71× | 5 |
| `revenge-linker` + `thorn-bush` | **8.84×** | 1.23× | 2.66× | 5 |
| `mending-charm` + `life-link` | **8.29×** | 2.37× | 4.75× | 3 |
| `fog-lantern` + `ice-block` | **8.25×** | 0.60× | 4.05× | 6 |
| `life-link` + `devils-bargain` | **6.99×** | 0.62× | 1.50× | 1 |
| `life-link` + `revenge-linker` | **6.93×** | 0.86× | 1.65× | 4 |

## 6. Live PostHog Divergence Alerts

- **[adventure / ABSOLUTE_COLLAPSE]** `weapons:mending-charm` — Weakest weapon (Mending Charm) dropped to raw ×0.88 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×1.75).
- **[adventure / ABSOLUTE_COLLAPSE]** `evolutions:echo-stone:resonance-wave` — Weakest evolution (Resonance Wave) dropped to raw ×0.90 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×1.19).
- **[adventure / BOT_BLIND_SLEEPER]** `weapons:catalyst-prism` — Live players outperform simulation by +43% vs peers (n=9, n_eff=9.0, sim=2.35×, live=2.70×)
- **[adventure / BOT_FAVORED_TRAP]** `weapons:chrono-shard` — Live players underperform simulation by -64% vs peers (n=7, n_eff=7.0, sim=3.41×, live=1.00×)
- **[adventure / BOT_FAVORED_TRAP]** `weapons:time-drop` — Live players underperform simulation by -34% vs peers (n=6, n_eff=6.0, sim=2.70×, live=1.44×)
- **[adventure / BOT_BLIND_SLEEPER]** `weapons:understudy` — Live players outperform simulation by +74% vs peers (n=5, n_eff=5.0, sim=1.54×, live=2.15×)
- **[adventure / BOT_BLIND_SLEEPER]** `weapons:prismatic-ray` — Live players outperform simulation by +76% vs peers (n=52, n_eff=52.0, sim=1.40×, live=1.98×)
- **[adventure / BOT_BLIND_SLEEPER]** `weapons:magnet` — Live players outperform simulation by +31% vs peers (n=20, n_eff=20.0, sim=1.60×, live=1.69×)
- **[adventure / BOT_BLIND_SLEEPER]** `weapons:connector` — Live players outperform simulation by +34% vs peers (n=13, n_eff=13.0, sim=1.55×, live=1.68×)
- **[adventure / FUN_POWER_GAP]** `weapons:rally-horn` — Crowd pleaser (89% 👍 across 9 ratings) despite low power (1.46×)
- **[adventure / BOT_BLIND_SLEEPER]** `weapons:soul-harvest` — Live players outperform simulation by +61% vs peers (n=8, n_eff=8.0, sim=1.32×, live=1.72×)
- **[adventure / FUN_POWER_GAP]** `weapons:chaos-shard` — Crowd pleaser (100% 👍 across 6 ratings) despite low power (1.38×)
- **[adventure / BOT_BLIND_SLEEPER]** `weapons:field-stone` — Live players outperform simulation by +95% vs peers (n=52, n_eff=52.0, sim=1.14×, live=1.80×)
- **[adventure / FUN_POWER_GAP]** `weapons:growth-seed` — Crowd pleaser (100% 👍 across 5 ratings) despite low power (1.30×)
- **[adventure / BOT_FAVORED_TRAP]** `evolutions:mending-charm:phoenix-pyre` — Live players underperform simulation by -26% vs peers (n=9, n_eff=9.0, sim=1.50×, live=1.22×)
- **[adventure / BOT_BLIND_SLEEPER]** `evolutions:magnet:lodestone-pull` — Live players outperform simulation by +38% vs peers (n=10, n_eff=10.0, sim=1.14×, live=1.72×)
- **[adventure / BOT_BLIND_SLEEPER]** `evolutions:soul-harvest:reapers-toll` — Live players outperform simulation by +78% vs peers (n=5, n_eff=5.0, sim=1.04×, live=2.03×)
- **[adventure / BOT_BLIND_SLEEPER]** `evolutions:encore-mask:curtain-of-gold` — Live players outperform simulation by +47% vs peers (n=13, n_eff=13.0, sim=1.08×, live=1.73×)
- **[adventure / BOT_BLIND_SLEEPER]** `evolutions:rainbow-charm:prismatic-apotheosis` — Live players outperform simulation by +63% vs peers (n=6, n_eff=6.0, sim=1.03×, live=1.85×)
- **[adventure / BOT_BLIND_SLEEPER]** `fighters:Panda` — Live players outperform simulation by +46% vs peers (n=10, n_eff=10.0, sim=2.90×, live=1.38×)
