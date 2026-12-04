# NShapes PostHog Game Breakdown, Point Attribution & HP/Time Balance Report

Generated: `2026-12-04T16:44:05.817Z` · Current Era: **E34** (`>= v0.1.244`) · Scope: `era=all`, `includeDev=false`

## 1. Executive Balance Health & PostHog Audit Ledgers

- Balance Era Currency: Current era is E34 (v0.1.244+). Current-era clean sample has 0 Adventure fights (v0.1.237+) and 8 Starfall Summit fights (v0.1.244+); all-era prod clean has 136 Adventure + 54 Summit fights.
- Adventure Campaign (158 fights): 78.1% KO rate, 18.7% 1-star timeout rate, 1.9% abandon rate, median DPM 433 (1.98× of required DPM).
- Starfall Summit 1P Solo (21 fights): 95.2% KO rate, median DPM 602 (2.64× of required DPM), median 41.9% of slotted timer used.
- Starfall Summit 2P Co-Op Duo (15 paired encounters / 31 player rows): 100.0% KO rate (0 losses). 8/15 encounters show >=2.0× player carry skew.
- Adventure Pacing Friction Levels (6): 1-4 (TIMEOUT_WALL, KO 54%, DPM —); 1-5 (TIMEOUT_WALL, KO 55%, DPM —); 2-1 (TIMEOUT_WALL, KO 60%, DPM 0.90×); 2-5 (LETHAL_WALL, KO 50%, DPM 0.99×); 3-2 (TIMEOUT_WALL, KO 50%, DPM 1.70×); 3-3 (TIMEOUT_WALL, KO 33%, DPM 1.15×).
- Starfall Summit Over-Crushed Tiers (11): Act 1 · SKIRMISH (2P Duo) (4.03× req DPM, 26% clock); Act 1 · SKIRMISH (1P Solo) (3.34× req DPM, 37% clock); Act 1 · ELITE (2P Duo) (3.02× req DPM, 36% clock); Act 1 · ELITE (1P Solo) (2.64× req DPM, 44% clock); Act 1 · BOSS (2P Duo) (3.89× req DPM, 28% clock); Act 1 · BOSS (1P Solo) (1.86× req DPM, 55% clock); Act 2 · SKIRMISH (2P Duo) (3.04× req DPM, 39% clock); Act 2 · ELITE (1P Solo) (1.88× req DPM, 56% clock); Act 3 · SKIRMISH (2P Duo) (10.15× req DPM, 16% clock); Act 3 · ELITE (2P Duo) (4.75× req DPM, 24% clock); Act 3 · BOSS (2P Duo) (1.83× req DPM, 55% clock).
- [Adventure STALE_DATA] global: balance-analytics.json is stamped v0.1.221 (generated 2026-12-02T06:19:15.364Z) while current era E34 starts at v0.1.244. Re-run `npm run balance:atlas` to refresh simulation priors.
- [Adventure ABSOLUTE_COLLAPSE] Mending Charm: Weakest weapon (Mending Charm) dropped to raw ×0.92 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×1.41).
- [Adventure ABSOLUTE_COLLAPSE] Blind Genius: Weakest evolution (Blind Genius) dropped to raw ×0.48 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×1.01).
- [Adventure ABSOLUTE_COLLAPSE] evolutions: Median evolution raw lift collapsed to ×1.01 (< 1.05× floor; raw floor ×0.48, anchored median 2.12×).
- [Adventure BOT_FAVORED_TRAP] Chrono Shard: Live players underperform simulation by -63% vs peers (n=7, n_eff=7.0, sim=2.80×, live=1.15×)
- [Adventure BOT_FAVORED_TRAP] Blast Powder: Live players underperform simulation by -37% vs peers (n=62, n_eff=62.0, sim=2.22×, live=1.56×)
- [Summit ABSOLUTE_COLLAPSE] Second Chance: Weakest weapon (Second Chance) dropped to raw ×0.92 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×1.39).
- [Summit ABSOLUTE_COLLAPSE] Blind Genius: Weakest evolution (Blind Genius) dropped to raw ×0.48 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×1.01).
- [Summit ABSOLUTE_COLLAPSE] evolutions: Median evolution raw lift collapsed to ×1.01 (< 1.05× floor; raw floor ×0.48, anchored median 2.13×).

- **PostHog Inventory:** 220 raw events -> 217 unique fights (217 prod, 0 dev, 5 bug/empty excluded, 2 `fight_rated` folds, 6 distinct prod player codes).
- **Replay Fidelity:** 195 replayed (20 exact <=5%, 45 close <=20%, 130 drifted >20%, 17 telemetry-only).

### Audit Ledgers (`posthogRules.ts`)

| Scope | Raw | Kept | Drop Version | Drop Env | Drop Mode | Drop Practice | Drop Bug | Drop Short | Drop Coached | Active Floor |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Adventure (E34) | 220 | **0** | 158 | 0 | 59 | 0 | 0 | 0 | 0 | v0.1.237+ |
| Adventure (All Eras) | 220 | **136** | 0 | 0 | 59 | 0 | 0 | 3 | 19 | v0.1.119+ |
| Summit (E34) | 220 | **8** | 49 | 0 | 160 | 0 | 0 | 0 | 0 | v0.1.244+ |
| Summit (All Eras) | 220 | **54** | 0 | 0 | 160 | 0 | 3 | 0 | 0 | v0.1.119+ |

## 2. Game Breakdown by Mode & Balance Era

| Mode | Fights | Decided | KO % | 1★ Timeout % | Clear % | Abandon % | Players | Med Dur | Med Foe HP | Med DPM | DPM / Req | Med Time Used | Fun % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Adventure Campaign | 158 | 155 | 78.1% | 18.7% | 96.8% | 1.9% | 6 | 46.3s | 330 | 433 | 1.98× | 55.9% | 76.9% (26) |
| Starfall Summit (1P Solo) | 21 | 21 | 95.2% | 0.0% | 95.2% | 0.0% | 2 | 46.5s | 510 | 602 | 2.64× | 41.9% | 75.0% (8) |
| Starfall Summit (2P Co-Op Duo) | 31 | 31 | 100.0% | 0.0% | 100.0% | 0.0% | 2 | 33.8s | 1,208 | 689 | 3.18× | 29.9% | 85.7% (14) |
| Free Play | 2 | 0 | — | — | — | 100.0% | 1 | 32.2s | 0 | 3 | — | — | — (0) |

### By Balance Era

| Era | Versions | Modes | Fights | Won (KO) | Survived (1★) | Lost | Left | KO % | Med DPM | Window |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| E34 | 0.1.247 | spire | 8 | 8 | 0 | 0 | 0 | 100.0% | 613 | 2026-12-04 .. 2026-12-04 |
| E33 | 0.1.240, 0.1.243 | spire | 31 | 31 | 0 | 0 | 0 | 100.0% | 689 | 2026-12-04 .. 2026-12-04 |
| E32 | 0.1.235 | adventure | 6 | 6 | 0 | 0 | 0 | 100.0% | 1,435 | 2026-12-03 .. 2026-12-03 |
| E30 | 0.1.229 | adventure | 2 | 2 | 0 | 0 | 0 | 100.0% | 1,207 | 2026-12-03 .. 2026-12-03 |
| E26 | 0.1.223 | adventure | 1 | 1 | 0 | 0 | 0 | 100.0% | 1,015 | 2026-12-02 .. 2026-12-02 |
| E24 | 0.1.219, 0.1.220 | adventure | 8 | 3 | 5 | 0 | 0 | 37.5% | 824 | 2026-12-02 .. 2026-12-02 |
| E21 | 0.1.208, 0.1.211 | adventure | 12 | 11 | 1 | 0 | 0 | 91.7% | 7,161 | 2026-12-01 .. 2026-12-01 |
| E20 | 0.1.204 | adventure | 1 | 1 | 0 | 0 | 0 | 100.0% | 2,196 | 2026-11-30 .. 2026-11-30 |
| E19 | 0.1.202, 0.1.203 | adventure | 10 | 9 | 0 | 0 | 1 | 100.0% | 2,719 | 2026-11-29 .. 2026-11-30 |
| E18 | 0.1.199, 0.1.201 | adventure, spire | 13 | 10 | 0 | 2 | 1 | 83.3% | 499 | 2026-11-29 .. 2026-11-29 |
| E16 | 0.1.194, 0.1.196 | adventure | 12 | 7 | 5 | 0 | 0 | 58.3% | 125 | 2026-11-28 .. 2026-11-29 |
| E17 | 0.1.197 | adventure | 10 | 9 | 1 | 0 | 0 | 90.0% | 345 | 2026-11-29 .. 2026-11-29 |
| E14 | 0.1.190, 0.1.191, 0.1.192 | adventure, free_play | 13 | 11 | 0 | 0 | 2 | 100.0% | 480 | 2026-11-28 .. 2026-11-28 |
| E13 | 0.1.178, 0.1.186, 0.1.187 | adventure | 8 | 7 | 1 | 0 | 0 | 87.5% | 874 | 2026-11-27 .. 2026-11-27 |
| E9 | 0.1.172, 0.1.173 | adventure | 4 | 4 | 0 | 0 | 0 | 100.0% | 655 | 2026-11-24 .. 2026-11-26 |
| E7 | 0.1.161 | adventure | 7 | 4 | 3 | 0 | 0 | 57.1% | 210 | 2026-11-21 .. 2026-11-21 |
| E4 | 0.1.151, 0.1.152, 0.1.153 | adventure, spire | 27 | 22 | 1 | 4 | 0 | 81.5% | 503 | 2026-11-20 .. 2026-11-21 |
| E2 | 0.1.126, 0.1.127, 0.1.129, 0.1.135, 0.1.136 | adventure | 24 | 20 | 3 | 0 | 1 | 87.0% | 120 | 2026-11-16 .. 2026-11-18 |
| E1 | 0.1.124 | adventure | 11 | 4 | 7 | 0 | 0 | 36.4% | 182 | 2026-11-16 .. 2026-11-16 |
| E0 | 0.1.119 | adventure | 4 | 2 | 2 | 0 | 0 | 50.0% | 50 | 2026-11-15 .. 2026-11-15 |

## 3. Point Attribution: Passives vs. Weapons vs. Evolutions

> Each owner pillar combines **flat damage + log-proportional multiplier lift + post-match follow-up damage** into one unified figure. `Core Match & Encounter` holds bare 6-pt Set cards, encounter mechanics (Foe Weakness, Shading Surge, Set-Parry, Purity, Traps), Workshop upgrades, and indirectly-painted Card/Holo/Slot power.

### A. Unified 3-Pillar Build Impact (Exact + Close Cohort: 65 fights, 42,280 replayed dmg)

| Slice | Fights | Replayed Dmg | Passives (% Build) | Weapons (% Build) | Evos (% Build) | Passives (% Tot) | Weapons (% Tot) | Evos (% Tot) | Core Match (% Tot) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| All Replayed Fights | 65 | 42,280 | **35.5%** | **60.8%** | **3.7%** | 20.5% | 35.1% | 2.1% | 42.2% |
| Adventure | 37 | 19,046 | **49.4%** | **47.3%** | **3.4%** | 27.7% | 26.5% | 1.9% | 43.9% |
| Summit 1P | 13 | 10,151 | **36.2%** | **62.9%** | **0.9%** | 24.2% | 42.0% | 0.6% | 33.3% |
| Summit 2P Co-Op | 15 | 13,083 | **13.7%** | **79.3%** | **7.0%** | 7.3% | 42.3% | 3.7% | 46.6% |
| Adventure World 1 | 27 | 4,492 | **32.3%** | **67.7%** | **0.0%** | 19.3% | 40.4% | 0.0% | 40.3% |
| Adventure World 3 | 10 | 14,554 | **55.1%** | **40.4%** | **4.5%** | 30.3% | 22.2% | 2.5% | 45.0% |
| Summit Act 1 | 17 | 4,721 | **25.7%** | **72.0%** | **2.3%** | 15.8% | 44.4% | 1.4% | 38.4% |
| Summit Act 2 | 8 | 10,410 | **30.3%** | **68.7%** | **1.0%** | 20.4% | 46.2% | 0.6% | 32.8% |
| Summit Act 3 | 3 | 8,103 | **14.1%** | **75.2%** | **10.7%** | 6.7% | 35.8% | 5.1% | 52.5% |
| Axolotl | 16 | 14,378 | **53.9%** | **41.9%** | **4.2%** | 30.7% | 23.9% | 2.4% | 43.1% |
| Emperor Penguin | 9 | 12,380 | **13.3%** | **79.9%** | **6.8%** | 7.3% | 43.7% | 3.7% | 45.2% |
| Orange Tabby | 27 | 12,081 | **37.0%** | **62.5%** | **0.5%** | 22.6% | 38.2% | 0.3% | 38.9% |
| Sly Fox | 9 | 2,039 | **36.4%** | **63.6%** | **0.0%** | 23.4% | 40.8% | 0.0% | 35.8% |
| Cinder Drake | 2 | 1,342 | **21.5%** | **70.9%** | **7.6%** | 12.7% | 42.0% | 4.5% | 40.8% |
| Corgi | 1 | 30 | **0.0%** | **0.0%** | **0.0%** | 0.0% | 0.0% | 0.0% | 100.0% |
| Panda | 1 | 30 | **0.0%** | **0.0%** | **0.0%** | 0.0% | 0.0% | 0.0% | 100.0% |

### B. Core Match & Encounter Baseline Breakdown

| Baseline Bucket | Replayed Dmg | Share of Total Dmg |
|---|---:|---:|
| Base Set Cards | 3,039.1 | 7.2% |
| Encounter Mechanics (Weakness / Parry / Surge / Purity / Traps) | 10,080.1 | 23.8% |
| Card / Holo / Board-Slot Power | 3,268.9 | 7.7% |
| Workshop Upgrades | 290.9 | 0.7% |
| Other Baseline | 1,154.9 | 2.7% |

### C. Top Unified Contributors by Pillar (Flat + Multiplier + Post-Match Combined)

#### Passives & Skill Tree

| Rank | Source | Fights | Unified Dmg | Share of Replayed Dmg | Avg Dmg / Fight |
|---:|---|---:|---:|---:|---:|
| 1 | Big Scoop | 14 | 1,377.4 | 3.3% | 98.4 |
| 2 | Scrappy | 23 | 987.7 | 2.3% | 42.9 |
| 3 | Feeding Frenzy | 5 | 924.7 | 2.2% | 184.9 |
| 4 | Hot Streak / Next-Set | 20 | 829.5 | 2.0% | 41.5 |
| 5 | Gulp | 5 | 796.5 | 1.9% | 159.3 |
| 6 | Rebound | 6 | 493.0 | 1.2% | 82.2 |
| 7 | Tidal Counter | 16 | 400.0 | 0.9% | 25.0 |
| 8 | Full Belly | 11 | 393.1 | 0.9% | 35.7 |
| 9 | Combo | 9 | 298.3 | 0.7% | 33.1 |
| 10 | Blood Rage | 6 | 204.8 | 0.5% | 34.1 |
| 11 | Cold Snap | 2 | 203.0 | 0.5% | 101.5 |
| 12 | Hiss | 7 | 196.5 | 0.5% | 28.1 |
| 13 | Cornered | 1 | 193.5 | 0.5% | 193.5 |
| 14 | Calm Reflex | 12 | 163.9 | 0.4% | 13.7 |
| 15 | Ninth Life Fury | 6 | 143.9 | 0.3% | 24.0 |

#### Weapons

| Rank | Source | Fights | Unified Dmg | Share of Replayed Dmg | Avg Dmg / Fight |
|---:|---|---:|---:|---:|---:|
| 1 | Blast Powder | 29 | 3,560.3 | 8.4% | 122.8 |
| 2 | Echo Stone | 26 | 2,938.5 | 7.0% | 113.0 |
| 3 | Rainbow Charm | 13 | 1,971.9 | 4.7% | 151.7 |
| 4 | Understudy | 8 | 1,391.6 | 3.3% | 174.0 |
| 5 | Rally Horn | 14 | 687.1 | 1.6% | 49.1 |
| 6 | Piñata | 10 | 607.7 | 1.4% | 60.8 |
| 7 | Catalyst Prism | 10 | 531.6 | 1.3% | 53.2 |
| 8 | Chain Reaction | 5 | 385.0 | 0.9% | 77.0 |
| 9 | Encore Mask | 3 | 357.6 | 0.8% | 119.2 |
| 10 | Amplifier Coil | 9 | 353.0 | 0.8% | 39.2 |
| 11 | Flint Spark | 3 | 307.3 | 0.7% | 102.4 |
| 12 | Revenge Linker | 7 | 218.2 | 0.5% | 31.2 |
| 13 | Prismatic Ray | 3 | 207.7 | 0.5% | 69.3 |
| 14 | Mirror Shard | 3 | 192.1 | 0.5% | 64.0 |
| 15 | Temporal Rift | 2 | 189.6 | 0.4% | 94.8 |

#### Evolutions

| Rank | Source | Fights | Unified Dmg | Share of Replayed Dmg | Avg Dmg / Fight |
|---:|---|---:|---:|---:|---:|
| 1 | Marked Column | 1 | 412.0 | 1.0% | 412.0 |
| 2 | Holo Encore | 1 | 141.2 | 0.3% | 141.2 |
| 3 | Quick Curtain | 2 | 120.0 | 0.3% | 60.0 |
| 4 | Echo Bank | 2 | 59.6 | 0.1% | 29.8 |
| 5 | Number Lock | 1 | 50.2 | 0.1% | 50.2 |
| 6 | Four-Way Prism | 2 | 50.0 | 0.1% | 25.0 |
| 7 | Full Mire Wade | 1 | 27.0 | 0.1% | 27.0 |
| 8 | Number Cascade | 3 | 22.3 | 0.1% | 7.4 |
| 9 | Overstuffed Soul | 1 | 18.0 | 0.0% | 18.0 |
| 10 | Wildfire Echo | 1 | 5.6 | 0.0% | 5.6 |

### D. 100%-Coverage Telemetry Attribution (Set Hit vs. Triggered Cascades)

| Group | Fights | Total Dmg | Set Hit % | Triggered % | Avg Big Hit % | Avg Peak Base | Avg Synergy | Avg Evos | Avg Dmg / Set |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Adventure Campaign | 158 | 140,858 | 69.5% | 30.5% | 26.2% | 83.6 | 263.7 | 0.88 | 94.6 |
| Starfall Summit (1P) | 21 | 16,111 | 60.7% | 39.3% | 31.7% | 71.9 | 291.3 | 1.76 | 65.8 |
| Starfall Summit (2P Co-Op) | 31 | 29,183 | 68.9% | 31.1% | 38.2% | 58.4 | 406.4 | 2.23 | 115.3 |
| Adventure World 1 | 98 | 18,191 | 80.9% | 19.1% | 25.8% | 39.4 | 46.5 | 0.14 | 25.7 |
| Adventure World 2 | 41 | 80,571 | 65.6% | 34.4% | 29.0% | 132.9 | 259.8 | 1.56 | 170.0 |
| Adventure World 3 | 19 | 42,096 | 72.0% | 28.0% | 21.9% | 107.2 | 703.1 | 3.21 | 136.7 |
| Summit Act 1 | 28 | 11,773 | 57.6% | 42.4% | 43.7% | 50.8 | 163.6 | 1.46 | 59.5 |
| Summit Act 2 | 16 | 16,309 | 71.0% | 29.0% | 22.7% | 71.6 | 564.4 | 2.63 | 74.5 |
| Summit Act 3 | 8 | 17,212 | 67.0% | 33.0% | 32.8% | 83.3 | 744.9 | 2.88 | 212.5 |
| Axolotl | 36 | 37,474 | 58.0% | 42.0% | 29.5% | 54.0 | 486.7 | 1.69 | 68.3 |
| Cinder Drake | 3 | 3,312 | 52.3% | 47.7% | 31.1% | 95.3 | 683.7 | 3.33 | 80.8 |
| Corgi | 22 | 53,599 | 76.6% | 23.4% | 20.2% | 127.8 | 354.4 | 1.91 | 244.7 |
| Emperor Penguin | 26 | 37,637 | 72.1% | 27.9% | 44.6% | 106.2 | 359.0 | 1.81 | 252.6 |
| Orange Tabby | 81 | 28,197 | 73.2% | 26.8% | 25.0% | 49.5 | 173.5 | 0.77 | 41.5 |
| Panda | 10 | 6,225 | 81.5% | 18.5% | 21.7% | 68.1 | 195.1 | 1.20 | 97.3 |
| Sly Fox | 34 | 19,714 | 52.6% | 47.4% | 29.0% | 55.6 | 65.6 | 0.32 | 68.5 |

## 4. Enemy HP & Time Slotted vs. Player Damage

### A. Adventure Campaign by World

| World | Fights | KO % | 1★ Timeout % | Loss % | Med Foe HP | Med Dur | Med Time Used | Req DPM | Player DPM | DPM / Req | Med Player Dmg | Dmg/HP | Dmg/Set | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Adventure World 1 | 98 | 77% | 21% | 2% | 165 | 37.9s | — | — | 168 | — | 159 | 1.01× | 18.4 | **COMFORTABLE** |
| Adventure World 2 | 41 | 83% | 10% | 8% | 1,650 | 47.0s | 53% | 1,165 | 1,827 | 1.96× | 1,674 | 1.04× | 145.8 | **CRUSHED** |
| Adventure World 3 | 19 | 74% | 26% | 0% | 1,450 | 64.3s | 62% | 806 | 1,450 | 2.00× | 1,325 | 1.07× | 81.1 | **COMFORTABLE** |

### B. Adventure Campaign by Level

| Level | Fights | KO % | 1★ TO % | Foe HP | Budget (Time/Moves) | Med Dur | Time Used | Req DPM | Player DPM | DPM / Req | Player Dmg | Sets Needed | Verdict |
|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1-1 · First Light | 15 | 100% | 0% | 15 | Untimed | 22.8s | — | — | 40 | — | 15 | 5.0 | **COMFORTABLE** |
| 1-2 · Red Clover | 10 | 90% | 10% | 69 | 8 moves | 17.9s | — | — | 135 | — | 47 | 5.7 | **COMFORTABLE** |
| 1-3 · All Kinds | 12 | 92% | 8% | 85 | 8 moves | 20.3s | — | — | 156 | — | 70 | 5.0 | **COMFORTABLE** |
| 1-4 · Boom Practice | 13 | 54% | 46% | 203 | 9 moves | 53.0s | — | — | 226 | — | 135 | 10.0 | **TIMEOUT_WALL** |
| 1-5 · Counting Acorns | 11 | 55% | 45% | 210 | 9 moves | 58.5s | — | — | 164 | — | 170 | 7.8 | **TIMEOUT_WALL** |
| 1-5F · Fox Den | 7 | 71% | 29% | 165 | 12 moves | 59.8s | — | — | 209 | — | 167 | 10.7 | **COMFORTABLE** |
| 1-6 · Rainbow Hunt | 7 | 71% | 29% | 310 | 10 moves | 61.0s | — | — | 350 | — | 356 | 8.6 | **COMFORTABLE** |
| 1-7 · Star Power | 6 | 67% | 33% | 294 | 10 moves | 45.8s | — | — | 344 | — | 294 | 8.0 | **COMFORTABLE** |
| 1-8 · Shiny Loot | 4 | 75% | 25% | 254 | 10 moves | 63.0s | — | — | 251 | — | 209 | 7.9 | **COMFORTABLE** |
| 1-9 · Fuse Meadow | 8 | 71% | 0% | 340 | 10 moves | 37.9s | — | — | 296 | — | 188 | 7.6 | **COMFORTABLE** |
| 1-10 · Shell Shock | 5 | 100% | 0% | 347 | 12 moves | 23.8s | — | — | 680 | — | 352 | 10.4 | **COMFORTABLE** |
| 2-1 · Ticking Clock | 5 | 60% | 40% | 820 | 80s | 87.0s | 109% | 615 | 642 | 0.90× | 850 | 14.7 | **TIMEOUT_WALL** |
| 2-2 · Evolution Rising | 4 | 100% | 0% | 1,250 | 88s | 56.0s | 64% | 852 | 2,106 | 2.00× | 1,326 | 10.4 | **CRUSHED** |
| 2-3 · Tangled Thicket | 3 | 100% | 0% | 1,300 | 95s | 71.5s | 75% | 821 | 1,455 | 1.35× | 1,380 | 6.9 | **COMFORTABLE** |
| 2-4 · A Little Help | 5 | 100% | 0% | 1,420 | 80s | 40.8s | 51% | 1,065 | 2,131 | 2.12× | 1,447 | 9.6 | **CRUSHED** |
| 2-5 · Power Up | 6 | 50% | 0% | 2,283 | 88s | 63.9s | 73% | 1,557 | 1,001 | 0.99× | 1,506 | 19.6 | **LETHAL_WALL** |
| 2-5C · Corgi's Yard | 1 | 100% | 0% | 1,425 | 85s | 29.0s | 34% | 1,006 | 3,463 | 3.44× | 1,674 | 8.5 | **LOW_SAMPLE (CRUSHED)** |
| 2-6 · Junk Drawer | 3 | 100% | 0% | 2,325 | 80s | 37.0s | 46% | 1,744 | 4,189 | 2.40× | 2,578 | 9.0 | **CRUSHED** |
| 2-7 · Lights Out | 2 | 100% | 0% | 2,025 | 90s | 68.1s | 76% | 1,350 | 1,896 | 1.41× | 2,102 | 12.1 | **COMFORTABLE** |
| 2-8 · Near Miss | 2 | 100% | 0% | 1,750 | 98s | 53.0s | 54% | 1,071 | 1,989 | 1.86× | 1,763 | 10.4 | **CRUSHED** |
| 2-8B · Panda's Grove | 2 | 100% | 0% | 1,650 | 85s | 55.5s | 65% | 1,165 | 4,475 | 3.84× | 2,772 | 7.8 | **CRUSHED** |
| 2-9 · Prism Rush | 3 | 67% | 33% | 2,100 | 90s | 48.0s | 53% | 1,400 | 2,743 | 1.96× | 2,184 | 11.5 | **COMFORTABLE** |
| 2-9P · Ice Floe | 3 | 67% | 33% | 2,325 | 85s | 27.3s | 32% | 1,641 | 6,597 | 4.02× | 2,996 | 3.1 | **COMFORTABLE** |
| 2-10 · The Web | 2 | 100% | 0% | 3,525 | 95s | 22.9s | 24% | 2,226 | 10,472 | 4.70× | 3,991 | 4.9 | **CRUSHED** |
| 3-1 · Fourth Dimension | 2 | 100% | 0% | 5,250 | 95s | 61.4s | 65% | 3,316 | 6,839 | 2.06× | 5,543 | 12.8 | **CRUSHED** |
| 3-2 · Sabotage! | 6 | 50% | 50% | 1,604 | 110s | 76.6s | 70% | 875 | 1,490 | 1.70× | 1,622 | 17.9 | **TIMEOUT_WALL** |
| 3-3 · Marching Ants | 3 | 33% | 67% | 893 | 100s | 85.5s | 86% | 536 | 618 | 1.15× | 880 | 18.3 | **TIMEOUT_WALL** |
| 3-4 · Market Day | 1 | 100% | 0% | 374 | 105s | 65.3s | 62% | 214 | 1,015 | 4.75× | 1,104 | 6.1 | **LOW_SAMPLE (CRUSHED)** |
| 3-5 · Dam Breaker | 1 | 100% | 0% | 983 | 95s | 84.5s | 89% | 621 | 757 | 1.22× | 1,066 | 18.4 | **LOW_SAMPLE (COMFORTABLE)** |
| 3-5P · Axolotl's Lagoon | 1 | 100% | 0% | 1,050 | 100s | 48.0s | 48% | 630 | 1,656 | 2.63× | 1,325 | 14.3 | **LOW_SAMPLE (CRUSHED)** |
| 3-6 · Fortune's Wheel | 1 | 100% | 0% | 4,100 | 95s | 49.0s | 52% | 2,589 | 5,176 | 2.00× | 4,227 | 14.5 | **LOW_SAMPLE (CRUSHED)** |
| 3-7 · Mole Hole | 1 | 100% | 0% | 926 | 100s | 42.8s | 43% | 556 | 1,420 | 2.56× | 1,012 | 11.9 | **LOW_SAMPLE (CRUSHED)** |
| 3-8 · Color Me Gone | 1 | 100% | 0% | 1,028 | 95s | 64.3s | 68% | 649 | 984 | 1.52× | 1,054 | 11.7 | **LOW_SAMPLE (COMFORTABLE)** |
| 3-8E · The Deep | 1 | 100% | 0% | 1,450 | 108s | 80.5s | 75% | 806 | 1,450 | 1.80× | 1,946 | 17.9 | **LOW_SAMPLE (CRUSHED)** |
| 3-9 · Sticky Talons | 1 | 100% | 0% | 705 | 105s | 47.5s | 45% | 403 | 1,542 | 3.83× | 1,221 | 2.3 | **LOW_SAMPLE (CRUSHED)** |

### C. Starfall Summit by Act, Node Kind & Party Mode

| Tier | Fights | KO % | Foe HP | Slotted Timer | Med Dur | Time Used | Req DPM | Player DPM | DPM / Req | Player Dmg | Dmg / HP | Dmg / Set | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Act 1 · SKIRMISH (2P Duo) | 11 | 100% | 165 | 81s | 21.0s | 26% | 61 | 316 | 4.03× | 111 | 0.62× | 31.9 | **CRUSHED** |
| Act 1 · SKIRMISH (1P Solo) | 7 | 100% | 156 | 84s | 30.3s | 37% | 111 | 504 | 3.34× | 227 | 1.18× | 40.5 | **CRUSHED** |
| Act 1 · ELITE (2P Duo) | 2 | 100% | 732 | 118s | 42.4s | 36% | 186 | 561 | 3.02× | 387 | 0.53× | 66.3 | **CRUSHED** |
| Act 1 · ELITE (1P Solo) | 3 | 100% | 266 | 118s | 51.8s | 44% | 135 | 480 | 2.64× | 414 | 1.18× | 31.8 | **CRUSHED** |
| Act 1 · BOSS (2P Duo) | 2 | 100% | 1,208 | 128s | 36.0s | 28% | 283 | 1,102 | 3.89× | 646 | 0.53× | 103.8 | **CRUSHED** |
| Act 1 · BOSS (1P Solo) | 3 | 100% | 690 | 128s | 70.8s | 55% | 323 | 602 | 1.86× | 710 | 1.03× | 43.3 | **CRUSHED** |
| Act 2 · SKIRMISH (2P Duo) | 2 | 100% | 796 | 100s | 38.6s | 39% | 239 | 726 | 3.04× | 465 | 0.58× | 74.6 | **CRUSHED** |
| Act 2 · SKIRMISH (1P Solo) | 4 | 100% | 584 | 100s | 72.6s | 73% | 350 | 691 | 1.49× | 606 | 1.07× | 48.7 | **COMFORTABLE** |
| Act 2 · ELITE (2P Duo) | 4 | 100% | 1,824 | 128s | 80.9s | 63% | 427 | 679 | 1.48× | 981 | 0.51× | 78.8 | **COMFORTABLE** |
| Act 2 · ELITE (1P Solo) | 3 | 100% | 1,064 | 128s | 71.8s | 56% | 499 | 1,062 | 1.88× | 1,109 | 1.04× | 64.4 | **CRUSHED** |
| Act 2 · BOSS (2P Duo) | 2 | 100% | 2,940 | 138s | 93.3s | 68% | 639 | 1,109 | 1.74× | 1,672 | 0.57× | 135.6 | **COMFORTABLE** |
| Act 2 · BOSS (1P Solo) | 1 | 0% | 2,050 | 138s | 134.0s | 97% | 891 | 827 | 0.93× | 1,847 | 0.90× | 84.0 | **LOW_SAMPLE (LETHAL_WALL)** |
| Act 3 · SKIRMISH (2P Duo) | 2 | 100% | 1,960 | 108s | 16.8s | 16% | 544 | 5,524 | 10.15× | 1,518 | 0.78× | 666.0 | **CRUSHED** |
| Act 3 · ELITE (2P Duo) | 4 | 100% | 3,621 | 130s | 30.6s | 24% | 836 | 3,712 | 4.75× | 1,861 | 0.55× | 206.8 | **CRUSHED** |
| Act 3 · BOSS (2P Duo) | 2 | 100% | 5,163 | 140s | 76.3s | 55% | 1,106 | 2,029 | 1.83× | 2,594 | 0.50× | 155.8 | **CRUSHED** |

### D. Starfall Summit 2P Co-Op Duo Split & Carry Skew

| Floor | Foe | Foe HP (1.75×) | Timer | Combined Dmg | Comb Dmg/HP | Carry Skew | Lead Player (Fighter / Dmg / Share) | Partner (Fighter / Dmg / Share) |
|---|---|---:|---:|---:|---:|---:|---|---|
| A1-F2 skirmish | Junk Rat | 165 | 81s | 188 | 1.14× | **1.44×** | NSH-9B4E659E (Emperor Penguin: 111, 59%) | NSH-246F99B0 (Orange Tabby: 77, 41%) |
| A1-F2 skirmish | Bumble Bomber | 165 | 81s | 206 | 1.25× | **1.02×** | NSH-246F99B0 (Orange Tabby: 104, 50%) | NSH-9B4E659E (Emperor Penguin: 102, 50%) |
| A1-F2 skirmish | Greedy Squirrel | 165 | 81s | 174 | 1.05× | **1.45×** | NSH-9B4E659E (Emperor Penguin: 103, 59%) | NSH-246F99B0 (Axolotl: 71, 41%) |
| A1-F3 skirmish | Bumble Bomber | 273 | 84s | 407 | 1.49× | **2.39×** | NSH-246F99B0 (Axolotl: 287, 71%) | NSH-9B4E659E (Emperor Penguin: 120, 29%) |
| A1-F4 skirmish | Whisker Trickster | 382 | 87s | 405 | 1.06× | **1.77×** | NSH-9B4E659E (Emperor Penguin: 259, 64%) | NSH-246F99B0 (Axolotl: 146, 36%) |
| A1-F6 elite | Burrowing Mole | 732 | 118s | 774 | 1.06× | **2.11×** | NSH-9B4E659E (Emperor Penguin: 525, 68%) | NSH-246F99B0 (Axolotl: 249, 32%) |
| A1-F8 boss | Trap Weaver | 1,208 | 128s | 1,291 | 1.07× | **1.98×** | NSH-9B4E659E (Emperor Penguin: 858, 66%) | NSH-246F99B0 (Axolotl: 433, 34%) |
| A2-F9 skirmish | Pickpocket Hyena | 796 | 100s | 930 | 1.17× | **1.01×** | NSH-246F99B0 (Axolotl: 467, 50%) | NSH-9B4E659E (Emperor Penguin: 463, 50%) |
| A2-F11 elite | Venomous Cobra | 1,540 | 128s | 1,844 | 1.20× | **4.75×** | NSH-9B4E659E (Emperor Penguin: 1,523, 83%) | NSH-246F99B0 (Axolotl: 321, 17%) |
| A2-F13 elite | Nightmare Squid | 2,107 | 128s | 2,130 | 1.01× | **3.85×** | NSH-9B4E659E (Emperor Penguin: 1,691, 79%) | NSH-246F99B0 (Axolotl: 439, 21%) |
| A2-F15 boss | Charging Boar | 2,940 | 138s | 3,344 | 1.14× | **6.42×** | NSH-9B4E659E (Emperor Penguin: 2,893, 87%) | NSH-246F99B0 (Axolotl: 451, 13%) |
| A3-F16 skirmish | Merciless Porcupine | 1,960 | 108s | 3,035 | 1.55× | **3.09×** | NSH-9B4E659E (Emperor Penguin: 2,293, 76%) | NSH-246F99B0 (Axolotl: 742, 24%) |
| A3-F18 elite | Hoarding Beaver | 3,211 | 130s | 3,413 | 1.06× | **3.80×** | NSH-9B4E659E (Emperor Penguin: 2,702, 79%) | NSH-246F99B0 (Axolotl: 711, 21%) |
| A3-F20 elite | Raging Bear | 4,030 | 130s | 5,577 | 1.38× | **4.47×** | NSH-9B4E659E (Emperor Penguin: 4,557, 82%) | NSH-246F99B0 (Axolotl: 1,020, 18%) |
| A3-F22 boss | Kraken's Grasp | 5,163 | 140s | 5,187 | 1.00× | **1.37×** | NSH-9B4E659E (Emperor Penguin: 2,997, 58%) | NSH-246F99B0 (Axolotl: 2,190, 42%) |

## 5. Across-the-Board Meta Balance (Sim + Gauntlet + Live Blended)

### Adventure Campaign (Live Blended --solo-tester + Composite)

- **Weapons Span:** 1.00× .. 4.10× (64 items) · Top 5: Neural Network 4.10×, Seeker Lens 3.38×, Chrono Shard 2.57×, Tightrope 2.36×, Fog Lantern 2.35× · Bottom 5: Wisdom Chain 1.10×, Grace Conduit 1.09×, Second Chance 1.08×, Scholar's Tome 1.08×, Mending Charm 1.00×
- **Evolutions Span:** 1.00× .. 5.53× (192 items) · Top 5: Gilded Liquidation 5.53×, Sticky Web 4.82×, Shading Network 3.74×, Mimic Compact 3.55×, Paid Explosives 3.28× · Bottom 5: Resonance Wave 1.90×, Holo Siphon 1.90×, Avalanche Crash 1.74×, Twin Links 1.42×, Blind Genius 1.00×
- **Fighters Span:** 1.00× .. 1.52× (6 fighters): Panda 1.52× (live 7f, KO 100%) · Emperor Penguin 1.30× (live 11f, KO 82%) · Corgi 1.12× (live 20f, KO 100%) · Axolotl 1.10× (live 15f, KO 73%) · Orange Tabby 1.04× (live 48f, KO 60%) · Sly Fox 1.00× (live 32f, KO 75%)

### Adventure Calibrated Human Gauntlet (Real Enemies)

- **Weapons Span:** 1.00× .. 1.47× (64 items) · Top 5: Mystic Sight 1.47×, Oracle Eye 1.44×, Tightrope 1.37×, Link Stone 1.37×, Catalyst Prism 1.35× · Bottom 5: Rainbow Charm 1.03×, Cascade Core 1.01×, Mending Charm 1.01×, Amplifier Coil 1.01×, Chaos Conduit 1.00×
- **Evolutions Span:** 1.00× .. 2.19× (192 items) · Top 5: Patience Laser 2.19×, Stormglass Echo 2.04×, Hired Gun 1.98×, No Safety Net 1.97×, Prune & Harvest 1.95× · Bottom 5: Banish the Commons 1.17×, Four-Way Prism 1.07×, Amber Expansion 1.05×, Shading Mirage 1.02×, Avalanche Crash 1.00×
- **Fighters Span:** 1.00× .. 1.39× (6 fighters): Panda 1.39× (live 7f, KO 100%) · Corgi 1.20× (live 20f, KO 100%) · Emperor Penguin 1.15× (live 11f, KO 82%) · Axolotl 1.13× (live 15f, KO 73%) · Sly Fox 1.11× (live 32f, KO 75%) · Orange Tabby 1.00× (live 48f, KO 60%)

### Starfall Summit (Live Blended --solo-tester + Gauntlet)

- **Weapons Span:** 1.00× .. 1.63× (64 items) · Top 5: Wild Card 1.63×, Time Drop 1.60×, Chrono Shard 1.48×, Mystic Sight 1.44×, Oracle Eye 1.41× · Bottom 5: Fortune's Blessing 1.06×, Fortune Token 1.04×, Growth Seed 1.01×, Chaos Shard 1.01×, Second Chance 1.00×
- **Evolutions Span:** 1.00× .. 1.98× (192 items) · Top 5: Patience Laser 1.98×, Hired Gun 1.84×, Stormglass Echo 1.84×, Warpath Crescendo 1.77×, All-Same Lens 1.74× · Bottom 5: Parry Rewind 1.16×, Blind Genius 1.14×, Monochrome Collapse 1.12×, Parry Refraction 1.10×, Avalanche Crash 1.00×
- **Fighters Span:** 1.00× .. 1.26× (6 fighters): Emperor Penguin 1.26× (live 15f, KO 100%) · Panda 1.09× · Sly Fox 1.03× · Axolotl 1.01× (live 21f, KO 100%) · Corgi 1.00× · Orange Tabby 1.00× (live 18f, KO 94%)

## 6. Tooling Quick-Reference

- **Regenerate Interactive PostHog Breakdown & HTML Explorer:** `npm run balance:posthog`
- **Current-Era Only Check:** `npm run balance:posthog -- --era current`
- **Power Rankings (Adventure / Spire Live Blended):** `npm run balance:power -- --live --era all --solo-tester --top 10 --bottom 5`
- **Refresh Stale Sim Priors:** `npm run balance:atlas && npm run balance:gauntlet -- --write`
- **Sync PostHog Cloud Dashboards:** `npm run analytics:export && npm run analytics:posthog:sync`
