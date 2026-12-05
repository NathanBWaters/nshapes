# NShapes PostHog Game Breakdown, Point Attribution & HP/Time Balance Report

Generated: `2026-12-05T00:32:02.757Z` · Current Era: **E36** (`>= v0.1.261`) · Scope: `era=all`, `includeDev=false`

## 1. Executive Balance Health & PostHog Audit Ledgers

- Balance Era Currency: Current era is E36 (v0.1.261+). Current-era clean sample has 0 Adventure fights (v0.1.261+) and 0 Starfall Summit fights (v0.1.261+); all-era prod clean has 139 Adventure + 54 Summit fights.
- Adventure Campaign (161 fights): 78.5% KO rate, 18.4% 1-star timeout rate, 1.9% abandon rate, median DPM 439 (2.00× of required DPM).
- Starfall Summit 1P Solo (21 fights): 95.2% KO rate, median DPM 602 (2.80× of required DPM), median 39.8% of slotted timer used.
- Starfall Summit 2P Co-Op Duo (15 paired encounters / 31 player rows): 100.0% KO rate (0 losses). 8/15 encounters show >=2.0× player carry skew.
- Adventure Pacing Friction Levels (6): 1-4 (TIMEOUT_WALL, KO 54%, DPM —); 1-5 (TIMEOUT_WALL, KO 55%, DPM —); 2-1 (TIMEOUT_WALL, KO 60%, DPM 0.90×); 2-5 (LETHAL_WALL, KO 50%, DPM 0.99×); 3-2 (TIMEOUT_WALL, KO 50%, DPM 1.70×); 3-3 (TIMEOUT_WALL, KO 33%, DPM 1.15×).
- Starfall Summit Over-Crushed Tiers (9): Act 1 · SKIRMISH (2P Duo) (4.26× req DPM, 24% clock); Act 1 · SKIRMISH (1P Solo) (3.53× req DPM, 35% clock); Act 1 · ELITE (2P Duo) (3.07× req DPM, 35% clock); Act 1 · ELITE (1P Solo) (2.69× req DPM, 43% clock); Act 1 · BOSS (2P Duo) (3.95× req DPM, 28% clock); Act 1 · BOSS (1P Solo) (1.89× req DPM, 54% clock); Act 2 · SKIRMISH (2P Duo) (2.86× req DPM, 41% clock); Act 3 · SKIRMISH (2P Duo) (8.46× req DPM, 19% clock); Act 3 · ELITE (2P Duo) (3.65× req DPM, 31% clock).
- 4-Pillar Build Power (target 10/20/20/50%): Passives 17.5%, Base Weapons 36.9%, Base Evolutions 6.4%, Long-Term Scaling 39.2%.
- In-Battle Scaling Curve (48 replayed fights): median Q4/Q1 1.06×, Peak/Set1 2.10×, Mult 1.00× -> 1.56× (1.06×/Set).
- [Adventure ABSOLUTE_COLLAPSE] Grace Conduit: Weakest weapon (Grace Conduit) dropped to raw ×0.92 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×2.15).
- [Adventure ABSOLUTE_COLLAPSE] Blind Genius: Weakest evolution (Blind Genius) dropped to raw ×0.82 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×1.36).
- [Adventure BOT_FAVORED_TRAP] Chrono Shard: Live players underperform simulation by -92% vs peers (n=7, n_eff=7.0, sim=26.11×, live=1.15×)
- [Adventure HUMAN_DROUGHT_GAP] Tar Pit: Rises +16% vs peers under calibrated human Lognormal droughts & cognitive load (gauntlet=1.09× → human=1.31×)
- [Adventure BOT_BLIND_SLEEPER] Magnet: Live players outperform simulation by +59% vs peers (n=10, n_eff=10.0, sim=1.88×, live=1.70×)
- [Adventure BOT_BLIND_SLEEPER] Flint Spark: Live players outperform simulation by +62% vs peers (n=31, n_eff=31.0, sim=1.86×, live=1.71×)
- [Summit ABSOLUTE_COLLAPSE] Grace Conduit: Weakest weapon (Grace Conduit) dropped to raw ×0.92 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×2.17).
- [Summit ABSOLUTE_COLLAPSE] Blind Genius: Weakest evolution (Blind Genius) dropped to raw ×0.82 (< 0.95× — actively hurts output and inflates 1.00×-anchored peers; raw median ×1.33).
- [Summit BOT_FAVORED_TRAP] Chrono Shard: Live players underperform simulation by -90% vs peers (n=12, n_eff=12.0, sim=26.11×, live=1.21×)
- [Summit BOT_FAVORED_TRAP] Cursed Idol: Live players underperform simulation by -71% vs peers (n=5, n_eff=5.0, sim=9.03×, live=1.19×)

- **PostHog Inventory:** 223 raw events -> 220 unique fights (220 prod, 0 dev, 5 bug/empty excluded, 2 `fight_rated` folds, 6 distinct prod player codes).
- **Replay Fidelity:** 195 replayed (15 exact <=5%, 33 close <=20%, 147 drifted >20%, 20 telemetry-only).

### Audit Ledgers (`posthogRules.ts`)

| Scope | Raw | Kept | Drop Version | Drop Env | Drop Mode | Drop Practice | Drop Bug | Drop Short | Drop Coached | Active Floor |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Adventure (E36) | 223 | **0** | 161 | 0 | 59 | 0 | 0 | 0 | 0 | v0.1.261+ |
| Adventure (All Eras) | 223 | **139** | 0 | 0 | 59 | 0 | 0 | 3 | 19 | v0.1.119+ |
| Summit (E36) | 223 | **0** | 57 | 0 | 163 | 0 | 0 | 0 | 0 | v0.1.261+ |
| Summit (All Eras) | 223 | **54** | 0 | 0 | 163 | 0 | 3 | 0 | 0 | v0.1.119+ |

## 2. Game Breakdown by Mode & Balance Era

| Mode | Fights | Decided | KO % | 1★ Timeout % | Clear % | Abandon % | Players | Med Dur | Med Foe HP | Med DPM | DPM / Req | Med Time Used | Fun % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Adventure Campaign | 161 | 158 | 78.5% | 18.4% | 96.8% | 1.9% | 6 | 46.5s | 340 | 439 | 2.00× | 55.3% | 77.8% (27) |
| Starfall Summit (1P Solo) | 21 | 21 | 95.2% | 0.0% | 95.2% | 0.0% | 2 | 46.5s | 510 | 602 | 2.80× | 39.8% | 75.0% (8) |
| Starfall Summit (2P Co-Op Duo) | 31 | 31 | 100.0% | 0.0% | 100.0% | 0.0% | 2 | 33.8s | 1,208 | 689 | 3.34× | 33.3% | 85.7% (14) |
| Free Play | 2 | 0 | — | — | — | 100.0% | 1 | 32.2s | 0 | 3 | — | — | — (0) |

### By Balance Era

| Era | Versions | Modes | Fights | Won (KO) | Survived (1★) | Lost | Left | KO % | Med DPM | Window |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| E35 | 0.1.257, 0.1.259 | adventure | 3 | 3 | 0 | 0 | 0 | 100.0% | 2,128 | 2026-12-04 .. 2026-12-04 |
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

## 3. Honest 4-Pillar Point Attribution (Passives / Base Weapons / Base Evolutions / Long-Term Scaling)

> Target build budget: **~10% Passives · ~20% Base Weapons · ~20% Base Evolutions · ~50% Long-Term Scaling**. Every damage point consumes board-state provenance (`cardPowerItems`, `slotBonusItems`, `collateralItems`, `scalingTier`, `causedByEvoId`) so Turn-1 baseline stays separate from compounded fight-long & cross-floor scaling.

### A. 4-Pillar Build Budget vs. 10 / 20 / 20 / 50% Targets (Exact + Close Cohort: 48 fights, 24,411 replayed dmg)

| Slice | Fights | Replayed Dmg | Passives (% Build, tgt 10%) | Base Weapons (% Build, tgt 20%) | Base Evos (% Build, tgt 20%) | Long-Term Scaling (% Build, tgt 50%) | Scaling (% Tot) | Core Match (% Tot) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| All Replayed Fights | 48 | 24,411 | **17.5%** | **36.9%** | **6.4%** | **39.2%** | 30.4% | 22.4% |
| Adventure | 28 | 9,405 | **23.6%** | **23.6%** | **8.2%** | **44.6%** | 34.2% | 23.4% |
| Summit 1P | 10 | 6,896 | **21.0%** | **36.8%** | **0.0%** | **42.2%** | 33.6% | 20.3% |
| Summit 2P Co-Op | 10 | 8,110 | **7.1%** | **52.5%** | **9.9%** | **30.4%** | 23.4% | 23.2% |
| Adventure World 1 | 25 | 3,796 | **27.7%** | **61.0%** | **0.0%** | **11.3%** | 7.0% | 37.9% |
| Adventure World 2 | 2 | 2,326 | **10.4%** | **11.5%** | **25.3%** | **52.8%** | 50.2% | 4.9% |
| Adventure World 3 | 1 | 3,283 | **31.1%** | **0.4%** | **1.1%** | **67.4%** | 54.2% | 19.6% |
| Summit Act 1 | 14 | 3,282 | **20.1%** | **48.2%** | **1.3%** | **30.5%** | 21.9% | 28.1% |
| Summit Act 2 | 4 | 4,863 | **20.5%** | **34.4%** | **0.0%** | **45.1%** | 36.9% | 18.1% |
| Summit Act 3 | 2 | 6,861 | **5.8%** | **51.7%** | **10.9%** | **31.6%** | 24.8% | 21.6% |
| Orange Tabby | 24 | 8,945 | **18.8%** | **31.7%** | **8.4%** | **41.0%** | 32.0% | 22.0% |
| Emperor Penguin | 6 | 7,515 | **6.2%** | **52.8%** | **10.1%** | **30.9%** | 24.0% | 22.3% |
| Corgi | 2 | 3,313 | **31.1%** | **0.4%** | **1.1%** | **67.4%** | 53.7% | 20.3% |
| Axolotl | 6 | 2,360 | **15.6%** | **48.4%** | **0.0%** | **36.0%** | 28.4% | 21.1% |
| Sly Fox | 9 | 2,248 | **31.8%** | **48.7%** | **0.0%** | **19.5%** | 14.0% | 28.0% |
| Panda | 1 | 30 | **0.0%** | **0.0%** | **0.0%** | **0.0%** | 0.0% | 100.0% |

### B. Long-Term Scaling Origin Breakdown (Which System Drove Scaling?)

| Scaling Origin | Replayed Dmg | Share of Scaling Pillar |
|---|---:|---:|
| Evolutions Scaling | 1,283.0 | **17.3%** |
| Weapons Growth & Scaling | 2,619.2 | **35.3%** |
| Scaling Passives & Skills | 3,316.5 | **44.7%** |
| Board & Other Scaling | 207.6 | **2.8%** |

### C. Legacy Unified 3-Pillar Owner Totals (Base + Scaling Combined)

| Slice | Fights | Replayed Dmg | Passives (% Build) | Weapons (% Build) | Evos (% Build) | Passives (% Tot) | Weapons (% Tot) | Evos (% Tot) | Core Match (% Tot) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| All Replayed Fights | 48 | 24,411 | **32.7%** | **52.8%** | **14.5%** | 25.1% | 40.5% | 11.1% | 23.3% |
| Adventure | 28 | 9,405 | **42.9%** | **32.7%** | **24.4%** | 31.9% | 24.3% | 18.2% | 25.6% |
| Summit 1P | 10 | 6,896 | **41.0%** | **59.0%** | **0.0%** | 32.7% | 47.0% | 0.0% | 20.3% |
| Summit 2P Co-Op | 10 | 8,110 | **13.8%** | **70.0%** | **16.2%** | 10.6% | 53.7% | 12.4% | 23.2% |
| Adventure World 1 | 25 | 3,796 | **32.1%** | **67.9%** | **0.0%** | 19.9% | 42.1% | 0.0% | 37.9% |
| Adventure World 2 | 2 | 2,326 | **21.1%** | **28.2%** | **50.7%** | 20.1% | 26.8% | 48.2% | 4.9% |
| Adventure World 3 | 1 | 3,283 | **73.1%** | **2.7%** | **24.2%** | 54.1% | 2.0% | 17.9% | 25.9% |
| Summit Act 1 | 14 | 3,282 | **32.4%** | **65.0%** | **2.7%** | 23.2% | 46.6% | 1.9% | 28.2% |
| Summit Act 2 | 4 | 4,863 | **41.8%** | **58.2%** | **0.0%** | 34.2% | 47.7% | 0.0% | 18.1% |
| Summit Act 3 | 2 | 6,861 | **12.8%** | **69.7%** | **17.5%** | 10.1% | 54.6% | 13.7% | 21.6% |
| Orange Tabby | 24 | 8,945 | **35.5%** | **47.6%** | **17.0%** | 27.6% | 37.1% | 13.2% | 22.1% |
| Emperor Penguin | 6 | 7,515 | **13.0%** | **70.9%** | **16.1%** | 10.1% | 55.1% | 12.5% | 22.3% |
| Corgi | 2 | 3,313 | **73.1%** | **2.7%** | **24.2%** | 53.6% | 2.0% | 17.8% | 26.6% |
| Axolotl | 6 | 2,360 | **27.4%** | **72.6%** | **0.0%** | 21.6% | 57.2% | 0.0% | 21.1% |
| Sly Fox | 9 | 2,248 | **37.1%** | **62.9%** | **0.0%** | 26.7% | 45.3% | 0.0% | 28.0% |
| Panda | 1 | 30 | **0.0%** | **0.0%** | **0.0%** | 0.0% | 0.0% | 0.0% | 100.0% |

### D. Core Match & Encounter Baseline Breakdown

| Baseline Bucket | Replayed Dmg | Share of Total Dmg |
|---|---:|---:|
| Base Set Cards | 1,812.1 | 7.4% |
| Encounter Mechanics (Weakness / Parry / Surge / Purity / Traps) | 2,825.0 | 11.6% |
| Card / Holo / Board-Slot Power | 697.5 | 2.9% |
| Other Baseline | 354.6 | 1.5% |

### C. Top Unified Contributors by Pillar (Flat + Multiplier + Post-Match Combined)

#### Passives & Skill Tree

| Rank | Source | Fights | Unified Dmg | Share of Replayed Dmg | Avg Dmg / Fight |
|---:|---|---:|---:|---:|---:|
| 1 | Nine Scars | 9 | 812.1 | 3.3% | 90.2 |
| 2 | Hot Streak / Next-Set | 14 | 693.0 | 2.8% | 49.5 |
| 3 | Grand Estate | 1 | 612.0 | 2.5% | 612.0 |
| 4 | Scrappy | 20 | 585.9 | 2.4% | 29.3 |
| 5 | Rebound | 5 | 450.0 | 1.8% | 90.0 |
| 6 | Best Friend | 1 | 414.0 | 1.7% | 414.0 |
| 7 | Stampede | 1 | 271.4 | 1.1% | 271.4 |
| 8 | Frozen Prism | 2 | 250.1 | 1.0% | 125.1 |
| 9 | Combo | 8 | 217.3 | 0.9% | 27.2 |
| 10 | Hiss | 5 | 190.0 | 0.8% | 38.0 |
| 11 | Abyssal Undertow | 6 | 166.2 | 0.7% | 27.7 |
| 12 | Glacial Epoch | 5 | 164.4 | 0.7% | 32.9 |
| 13 | Cold Snap | 1 | 155.0 | 0.6% | 155.0 |
| 14 | Second Helping | 1 | 134.0 | 0.5% | 134.0 |
| 15 | Top Dog | 1 | 117.0 | 0.5% | 117.0 |

#### Weapons

| Rank | Source | Fights | Unified Dmg | Share of Replayed Dmg | Avg Dmg / Fight |
|---:|---|---:|---:|---:|---:|
| 1 | Blast Powder | 26 | 3,284.9 | 13.5% | 126.3 |
| 2 | Rainbow Charm | 11 | 985.0 | 4.0% | 89.5 |
| 3 | Echo Stone | 15 | 946.7 | 3.9% | 63.1 |
| 4 | Catalyst Prism | 6 | 737.3 | 3.0% | 122.9 |
| 5 | Understudy | 4 | 687.5 | 2.8% | 171.9 |
| 6 | Piñata | 8 | 659.8 | 2.7% | 82.5 |
| 7 | Rally Horn | 10 | 314.5 | 1.3% | 31.4 |
| 8 | Revenge Linker | 2 | 306.5 | 1.3% | 153.3 |
| 9 | Thorn Bush | 3 | 232.2 | 1.0% | 77.4 |
| 10 | Chain Reaction | 4 | 225.0 | 0.9% | 56.3 |
| 11 | Flint Spark | 3 | 210.9 | 0.9% | 70.3 |
| 12 | Temporal Rift | 2 | 188.0 | 0.8% | 94.0 |
| 13 | Tar Pit | 1 | 187.7 | 0.8% | 187.7 |
| 14 | Wild Card | 2 | 181.5 | 0.7% | 90.8 |
| 15 | Devil's Bargain | 1 | 173.5 | 0.7% | 173.5 |

#### Evolutions

| Rank | Source | Fights | Unified Dmg | Share of Replayed Dmg | Avg Dmg / Fight |
|---:|---|---:|---:|---:|---:|
| 1 | Marked Column | 2 | 945.1 | 3.9% | 472.6 |
| 2 | Full Mire Wade | 1 | 651.0 | 2.7% | 651.0 |
| 3 | 1-2-3 Sprout | 1 | 523.8 | 2.1% | 523.8 |
| 4 | Encore Mask | 1 | 298.8 | 1.2% | 298.8 |
| 5 | Pristine Edge | 1 | 128.5 | 0.5% | 128.5 |
| 6 | Living Loom | 1 | 65.3 | 0.3% | 65.3 |
| 7 | Overstuffed Soul | 1 | 60.5 | 0.2% | 60.5 |

### D. 100%-Coverage Telemetry Attribution (Set Hit vs. Triggered Cascades)

| Group | Fights | Total Dmg | Set Hit % | Triggered % | Avg Big Hit % | Avg Peak Base | Avg Synergy | Avg Evos | Avg Dmg / Set |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Adventure Campaign | 161 | 146,996 | 69.9% | 30.1% | 26.3% | 85.0 | 279.4 | 0.90 | 96.4 |
| Starfall Summit (1P) | 21 | 16,111 | 60.7% | 39.3% | 31.7% | 71.9 | 291.3 | 1.76 | 65.8 |
| Starfall Summit (2P Co-Op) | 31 | 29,183 | 68.9% | 31.1% | 38.2% | 58.4 | 406.4 | 2.23 | 115.3 |
| Adventure World 1 | 98 | 18,191 | 80.9% | 19.1% | 25.8% | 39.4 | 46.5 | 0.14 | 25.7 |
| Adventure World 2 | 41 | 80,571 | 65.6% | 34.4% | 29.0% | 132.9 | 259.8 | 1.56 | 170.0 |
| Adventure World 3 | 20 | 43,959 | 72.1% | 27.9% | 21.4% | 105.6 | 734.0 | 3.15 | 133.6 |
| Adventure World 4 | 2 | 4,275 | 81.5% | 18.5% | 43.4% | 146.0 | 403.5 | 2.00 | 285.0 |
| Summit Act 1 | 28 | 11,773 | 57.6% | 42.4% | 43.7% | 50.8 | 163.6 | 1.46 | 59.5 |
| Summit Act 2 | 16 | 16,309 | 71.0% | 29.0% | 22.7% | 71.6 | 564.4 | 2.63 | 74.5 |
| Summit Act 3 | 8 | 17,212 | 67.0% | 33.0% | 32.8% | 83.3 | 744.9 | 2.88 | 212.5 |
| Axolotl | 36 | 37,474 | 58.0% | 42.0% | 29.5% | 54.0 | 486.7 | 1.69 | 68.3 |
| Cinder Drake | 3 | 3,312 | 52.3% | 47.7% | 31.1% | 95.3 | 683.7 | 3.33 | 80.8 |
| Corgi | 22 | 53,599 | 76.6% | 23.4% | 20.2% | 127.8 | 354.4 | 1.91 | 244.7 |
| Emperor Penguin | 26 | 37,637 | 72.1% | 27.9% | 44.6% | 106.2 | 359.0 | 1.81 | 252.6 |
| Orange Tabby | 81 | 28,197 | 73.2% | 26.8% | 25.0% | 49.5 | 173.5 | 0.77 | 41.5 |
| Panda | 13 | 12,363 | 80.5% | 19.5% | 24.2% | 82.8 | 335.3 | 1.39 | 123.6 |
| Sly Fox | 34 | 19,714 | 52.6% | 47.4% | 29.0% | 55.6 | 65.6 | 0.32 | 68.5 |

## 4. In-Battle Scaling Curves & Across-Summit Ascension

### A. In-Battle Scaling Trajectory (Set 1 -> Set N)

| Cohort | Fights | Med Q4/Q1 | Peak/Set 1 | Start → Peak ×Mult | Growth / Set | Set 1 Dmg | Set 4 Dmg | Set 8 Dmg | Set 12 Dmg |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| All Replayed Fights | 48 | **1.06×** | 2.10× | 1.0× → 1.6× | 1.06× | 22.5 (1.0×) | 22 (1.1×) | 35.5 (1.2×) | 936 (9.9×) |
| Adventure | 28 | **1.00×** | 1.29× | 1.0× → 1.3× | 1.00× | 18 (1.0×) | 18 (1.0×) | 29.5 (1.1×) | 936 (9.9×) |
| Summit 1P | 10 | **1.74×** | 3.26× | 1.1× → 2.1× | 1.09× | 61.5 (1.1×) | 70 (1.7×) | 151 (1.8×) | — |
| Summit 2P Co-Op | 10 | **2.51×** | 2.25× | 1.3× → 1.9× | 1.22× | 29.5 (1.3×) | 22.5 (1.2×) | 129 (2.1×) | — |
| Adventure World 1 | 25 | **1.00×** | 1.28× | 1.0× → 1.3× | 1.00× | 18 (1.0×) | 17.5 (1.0×) | 27 (1.0×) | — |
| Adventure World 2 | 2 | **24.28×** | 26.35× | 1.1× → 8.8× | 1.57× | 20 (1.1×) | 129 (2.3×) | 142 (2.6×) | — |
| Adventure World 3 | 1 | **10.53×** | 16.42× | 1.3× → 9.9× | 1.27× | 57 (1.3×) | 107 (1.6×) | 216 (2.8×) | 936 (9.9×) |
| Summit Act 1 | 14 | **2.14×** | 2.31× | 1.1× → 1.8× | 1.13× | 30.5 (1.1×) | 35 (1.2×) | 74.5 (1.7×) | — |
| Summit Act 2 | 4 | **1.74×** | 5.26× | 1.1× → 3.3× | 1.15× | 79.5 (1.1×) | 232 (2.7×) | 183.5 (2.3×) | — |
| Summit Act 3 | 2 | **—** | 2.46× | 5.6× → 10.9× | 1.95× | 830 (5.6×) | — | — | — |

### B. Across-Summit Floor-by-Floor Ascension Curve (Floor 1 -> 22)

| Floor | Tier | Target 1P HP | Obs HP | Timer | Fights | Req DPM | Player DPM | Dmg / Set | Peak Hit (P50 / P90) | Med Sets | Time % | Q4/Q1 |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| F1 | F1 · A1 Skirmish | **120** | 115 | 86s | 3 | 80.2 | 268 | 22.5 | 99 / 101 | 6.0 | 34% | 1.32× |
| F2 | F2 · A1 Skirmish | **180** | 156 | 89s | 7 | 105.2 | 294 | 24.1 | 72 / 72 | 7.0 | 39% | 1.26× |
| F3 | F3 · A1 Skirmish | **269** | 266 | 92s | 6 | 133 | 538 | 34.8 | 158 / 251 | 11.0 | 39% | 1.35× |
| F4 | F4 · A1 Skirmish | **402** | 382 | 95s | 2 | 124.6 | 793 | 83 | 137 / 163 | 3.0 | 17% | — |
| F5 | F5 · A1 Elite | **842** | 357 | 120s | 3 | 210 | 623 | 40.5 | 131 / 373 | 10.0 | 40% | 0.98× |
| F6 | F6 · A1 Skirmish | **900** | 732 | 101s | 2 | 183 | 561 | 66.3 | 105 / 140 | 7.0 | 35% | 1.68× |
| F7 | F7 · A1 Boss | **2.4K** | 690 | 130s | 3 | 318.5 | 602 | 43.3 | 104 / 1.5K | 13.0 | 54% | 2.78× |
| F8 | F8 · A2 Skirmish | **3.2K** | 483 | 94s | 4 | 308 | 856 | 46.3 | 122 / 181 | 11.5 | 47% | 2.46× |
| F9 | F9 · A2 Skirmish | **4.8K** | 658 | 94s | 3 | 420 | 462 | 45.5 | 134 / 134 | 15.0 | 94% | 1.74× |
| F10 | F10 · A2 Skirmish | **7.2K** | 972 | 94s | 2 | 494.2 | 1.5K | 111.4 | 220 / 245 | 10.5 | 45% | 0.83× |
| F11 | F11 · A2 Skirmish | **10.7K** | 1.5K | 94s | 2 | 391.5 | 863 | 121.1 | 256 / 390 | 10.0 | 55% | 0.64× |
| F12 | F12 · A2 Elite | **23.3K** | 1.2K | 118s | 2 | 657.8 | 970 | 57.9 | 228 / 271 | 22.0 | 74% | 4.29× |
| F13 | F13 · A2 Skirmish | **24K** | 2.1K | 94s | 2 | 535.7 | 673 | 78.8 | 187 / 242 | 14.5 | 81% | 0.86× |
| F14 | F14 · A2 Boss | **75K** | 2K | 128s | 1 | 960.9 | 827 | 84 | 249 / 249 | 22.0 | 105% | 2.56× |
| F15 | F15 · A3 Skirmish | **55K** | 2.9K | 90s | 2 | 689.1 | 1.1K | 135.6 | 289 / 427 | 13.5 | 73% | 5.07× |
| F16 | F16 · A3 Skirmish | **82.6K** | 2K | 90s | 2 | 653.3 | 5.5K | 666 | 877 / 1.2K | 3.0 | 19% | — |
| F17 | F17 · A3 Skirmish | **124K** | — | 90s | 0 | — | — | — | — | — | — | — |
| F18 | F18 · A3 Skirmish | **186K** | 3.2K | 90s | 2 | 963.3 | 3.3K | 175.5 | 356 / 501 | 11.5 | 33% | 0.57× |
| F19 | F19 · A3 Elite | **420K** | — | 100s | 0 | — | — | — | — | — | — | — |
| F20 | F20 · A3 Skirmish | **420K** | 4K | 90s | 2 | 1.2K | 5.6K | 816.2 | 1.1K / 1.7K | 6.0 | 31% | 15.66× |
| F21 | F21 · A3 Boss | **1.8M** | — | 110s | 0 | — | — | — | — | — | — | — |
| F22 | F22 · A4 Endless Skirmish | **3.9M** | 5.2K | 110s | 2 | 1.4K | 2K | 155.8 | 424 / 447 | 20.0 | 69% | 8.52× |

## 5. Enemy HP & Time Slotted vs. Player Damage

### A. Adventure Campaign by World

| World | Fights | KO % | 1★ Timeout % | Loss % | Med Foe HP | Med Dur | Med Time Used | Req DPM | Player DPM | DPM / Req | Med Player Dmg | Dmg/HP | Dmg/Set | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Adventure World 1 | 98 | 77% | 21% | 2% | 165 | 37.9s | — | — | 168 | — | 159 | 1.01× | 18.4 | **COMFORTABLE** |
| Adventure World 2 | 41 | 83% | 10% | 8% | 1,650 | 47.0s | 53% | 1,165 | 1,827 | 1.96× | 1,674 | 1.04× | 145.8 | **CRUSHED** |
| Adventure World 3 | 20 | 75% | 25% | 0% | 1,527 | 64.8s | 65% | 800 | 1,435 | 1.90× | 1,446 | 1.06× | 84.5 | **COMFORTABLE** |
| Adventure World 4 | 2 | 100% | 0% | 0% | 1,414 | 46.3s | 49% | 893 | 2,874 | 3.17× | 2,138 | 1.51× | 386.3 | **CRUSHED** |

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
| 3-10 · Stampede | 1 | 100% | 0% | 1,788 | 135s | 122.8s | 91% | 795 | 911 | 1.15× | 1,863 | 20.2 | **LOW_SAMPLE (TIGHT)** |
| 4-1 · Ride the Wave | 1 | 100% | 0% | 1,314 | 95s | 52.5s | 55% | 830 | 2,128 | 2.56× | 1,862 | 7.8 | **LOW_SAMPLE (CRUSHED)** |
| 4-2 · Buzzing | 1 | 100% | 0% | 1,514 | 95s | 40.0s | 42% | 956 | 3,620 | 3.79× | 2,413 | 2.5 | **LOW_SAMPLE (CRUSHED)** |

### C. Starfall Summit by Act, Node Kind & Party Mode

| Tier | Fights | KO % | Foe HP | Slotted Timer | Med Dur | Time Used | Req DPM | Player DPM | DPM / Req | Player Dmg | Dmg / HP | Dmg / Set | Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Act 1 · SKIRMISH (2P Duo) | 11 | 100% | 165 | 86s | 21.0s | 24% | 58 | 316 | 4.26× | 111 | 0.62× | 31.9 | **CRUSHED** |
| Act 1 · SKIRMISH (1P Solo) | 7 | 100% | 156 | 89s | 30.3s | 35% | 105 | 504 | 3.53× | 227 | 1.18× | 40.5 | **CRUSHED** |
| Act 1 · ELITE (2P Duo) | 2 | 100% | 732 | 120s | 42.4s | 35% | 183 | 561 | 3.07× | 387 | 0.53× | 66.3 | **CRUSHED** |
| Act 1 · ELITE (1P Solo) | 3 | 100% | 266 | 120s | 51.8s | 43% | 133 | 480 | 2.69× | 414 | 1.18× | 31.8 | **CRUSHED** |
| Act 1 · BOSS (2P Duo) | 2 | 100% | 1,208 | 130s | 36.0s | 28% | 279 | 1,102 | 3.95× | 646 | 0.53× | 103.8 | **CRUSHED** |
| Act 1 · BOSS (1P Solo) | 3 | 100% | 690 | 130s | 70.8s | 54% | 318 | 602 | 1.89× | 710 | 1.03× | 43.3 | **CRUSHED** |
| Act 2 · SKIRMISH (2P Duo) | 2 | 100% | 796 | 94s | 38.6s | 41% | 254 | 726 | 2.86× | 465 | 0.58× | 74.6 | **CRUSHED** |
| Act 2 · SKIRMISH (1P Solo) | 4 | 100% | 584 | 94s | 72.6s | 77% | 373 | 691 | 1.40× | 606 | 1.07× | 48.7 | **COMFORTABLE** |
| Act 2 · ELITE (2P Duo) | 4 | 100% | 1,824 | 118s | 80.9s | 69% | 464 | 679 | 1.37× | 981 | 0.51× | 78.8 | **COMFORTABLE** |
| Act 2 · ELITE (1P Solo) | 3 | 100% | 1,064 | 118s | 71.8s | 61% | 541 | 1,062 | 1.74× | 1,109 | 1.04× | 64.4 | **COMFORTABLE** |
| Act 2 · BOSS (2P Duo) | 2 | 100% | 2,940 | 128s | 93.3s | 73% | 689 | 1,109 | 1.61× | 1,672 | 0.57× | 135.6 | **COMFORTABLE** |
| Act 2 · BOSS (1P Solo) | 1 | 0% | 2,050 | 128s | 134.0s | 105% | 961 | 827 | 0.86× | 1,847 | 0.90× | 84.0 | **LOW_SAMPLE (LETHAL_WALL)** |
| Act 3 · SKIRMISH (2P Duo) | 2 | 100% | 1,960 | 90s | 16.8s | 19% | 653 | 5,524 | 8.46× | 1,518 | 0.78× | 666.0 | **CRUSHED** |
| Act 3 · ELITE (2P Duo) | 4 | 100% | 3,621 | 100s | 30.6s | 31% | 1,086 | 3,712 | 3.65× | 1,861 | 0.55× | 206.8 | **CRUSHED** |
| Act 3 · BOSS (2P Duo) | 2 | 100% | 5,163 | 110s | 76.3s | 69% | 1,408 | 2,029 | 1.44× | 2,594 | 0.50× | 155.8 | **COMFORTABLE** |

### D. Starfall Summit 2P Co-Op Duo Split & Carry Skew

| Floor | Foe | Foe HP (1.75×) | Timer | Combined Dmg | Comb Dmg/HP | Carry Skew | Lead Player (Fighter / Dmg / Share) | Partner (Fighter / Dmg / Share) |
|---|---|---:|---:|---:|---:|---:|---|---|
| A1-F2 skirmish | Junk Rat | 165 | 86s | 188 | 1.14× | **1.44×** | NSH-9B4E659E (Emperor Penguin: 111, 59%) | NSH-246F99B0 (Orange Tabby: 77, 41%) |
| A1-F2 skirmish | Bumble Bomber | 165 | 86s | 206 | 1.25× | **1.02×** | NSH-246F99B0 (Orange Tabby: 104, 50%) | NSH-9B4E659E (Emperor Penguin: 102, 50%) |
| A1-F2 skirmish | Greedy Squirrel | 165 | 86s | 174 | 1.05× | **1.45×** | NSH-9B4E659E (Emperor Penguin: 103, 59%) | NSH-246F99B0 (Axolotl: 71, 41%) |
| A1-F3 skirmish | Bumble Bomber | 273 | 89s | 407 | 1.49× | **2.39×** | NSH-246F99B0 (Axolotl: 287, 71%) | NSH-9B4E659E (Emperor Penguin: 120, 29%) |
| A1-F4 skirmish | Whisker Trickster | 382 | 92s | 405 | 1.06× | **1.77×** | NSH-9B4E659E (Emperor Penguin: 259, 64%) | NSH-246F99B0 (Axolotl: 146, 36%) |
| A1-F6 elite | Burrowing Mole | 732 | 120s | 774 | 1.06× | **2.11×** | NSH-9B4E659E (Emperor Penguin: 525, 68%) | NSH-246F99B0 (Axolotl: 249, 32%) |
| A1-F8 boss | Trap Weaver | 1,208 | 130s | 1,291 | 1.07× | **1.98×** | NSH-9B4E659E (Emperor Penguin: 858, 66%) | NSH-246F99B0 (Axolotl: 433, 34%) |
| A2-F9 skirmish | Pickpocket Hyena | 796 | 94s | 930 | 1.17× | **1.01×** | NSH-246F99B0 (Axolotl: 467, 50%) | NSH-9B4E659E (Emperor Penguin: 463, 50%) |
| A2-F11 elite | Venomous Cobra | 1,540 | 118s | 1,844 | 1.20× | **4.75×** | NSH-9B4E659E (Emperor Penguin: 1,523, 83%) | NSH-246F99B0 (Axolotl: 321, 17%) |
| A2-F13 elite | Nightmare Squid | 2,107 | 118s | 2,130 | 1.01× | **3.85×** | NSH-9B4E659E (Emperor Penguin: 1,691, 79%) | NSH-246F99B0 (Axolotl: 439, 21%) |
| A2-F15 boss | Charging Boar | 2,940 | 128s | 3,344 | 1.14× | **6.42×** | NSH-9B4E659E (Emperor Penguin: 2,893, 87%) | NSH-246F99B0 (Axolotl: 451, 13%) |
| A3-F16 skirmish | Merciless Porcupine | 1,960 | 90s | 3,035 | 1.55× | **3.09×** | NSH-9B4E659E (Emperor Penguin: 2,293, 76%) | NSH-246F99B0 (Axolotl: 742, 24%) |
| A3-F18 elite | Hoarding Beaver | 3,211 | 100s | 3,413 | 1.06× | **3.80×** | NSH-9B4E659E (Emperor Penguin: 2,702, 79%) | NSH-246F99B0 (Axolotl: 711, 21%) |
| A3-F20 elite | Raging Bear | 4,030 | 100s | 5,577 | 1.38× | **4.47×** | NSH-9B4E659E (Emperor Penguin: 4,557, 82%) | NSH-246F99B0 (Axolotl: 1,020, 18%) |
| A3-F22 boss | Kraken's Grasp | 5,163 | 110s | 5,187 | 1.00× | **1.37×** | NSH-9B4E659E (Emperor Penguin: 2,997, 58%) | NSH-246F99B0 (Axolotl: 2,190, 42%) |

## 6. Across-the-Board Meta Balance (Sim + Gauntlet + Live Blended)

### Adventure Campaign (Live Blended --solo-tester + Composite)

- **Weapons Span:** 1.00× .. 22.84× (60 items) · Top 5: Chrono Shard 22.84×, Tightrope 22.81×, Fog Lantern 18.86×, Seeker Lens 11.49×, Wild Card 11.02× · Bottom 5: Fortune Token 1.27×, Cascade Core 1.25×, Second Chance 1.20×, Mending Charm 1.03×, Grace Conduit 1.00×
- **Evolutions Span:** 1.00× .. 108.45× (180 items) · Top 5: Golden Touch 108.45×, Silent Chamber 107.47×, Sticky Web 53.81×, Coin Detonator 41.26×, Shading Dew 41.25× · Bottom 5: Resonance Wave 1.12×, Twin Links 1.10×, Dull the Beam 1.08×, Blue Douse 1.06×, Blind Genius 1.00×
- **Fighters Span:** 1.00× .. 4.92× (14 fighters): Prism Frog 4.92× · Emperor Penguin 3.17× (live 11f, KO 82%) · Cinder Drake 2.69× (live 3f, KO 100%) · Snap Viper 2.51× · Bandit Raccoon 2.28× · Storm Jellyfish 2.26× · March Hare 1.95× · Axolotl 1.90× (live 15f, KO 73%) · Mimic Octopus 1.58× · Panda 1.49× (live 10f, KO 100%) · Sly Fox 1.30× (live 32f, KO 75%) · Corgi 1.28× (live 20f, KO 100%) · Orange Tabby 1.24× (live 48f, KO 60%) · Cairn Turtle 1.00×

### Adventure Calibrated Human Gauntlet (Real Enemies)

- **Weapons Span:** 1.00× .. 1.67× (60 items) · Top 5: Time Drop 1.67×, Encore Mask 1.62×, Wild Card 1.54×, Piñata 1.54×, Clarity Lens 1.53× · Bottom 5: Decoy 1.07×, Flint Spark 1.07×, Collector's Album 1.07×, Cascade Core 1.02×, Amplifier Coil 1.00×
- **Evolutions Span:** 1.00× .. 4.03× (180 items) · Top 5: Golden Touch 4.03×, Supernova Core 3.91×, Sticky Web 3.71×, Immortal Bloom 3.54×, No Safety Net 3.40× · Bottom 5: Ground the Circuit 1.11×, Heart Sacrifice Beam 1.08×, Resonance Wave 1.08×, Shading Mirage 1.06×, Triangle Prism Beam 1.00×
- **Fighters Span:** 1.00× .. 1.46× (14 fighters): Cinder Drake 1.46× (live 3f, KO 100%) · March Hare 1.43× · Prism Frog 1.42× · Bandit Raccoon 1.38× · Emperor Penguin 1.37× (live 11f, KO 82%) · Snap Viper 1.37× · Storm Jellyfish 1.31× · Corgi 1.25× (live 20f, KO 100%) · Axolotl 1.24× (live 15f, KO 73%) · Panda 1.18× (live 10f, KO 100%) · Sly Fox 1.12× (live 32f, KO 75%) · Orange Tabby 1.04× (live 48f, KO 60%) · Mimic Octopus 1.02× · Cairn Turtle 1.00×

### Starfall Summit (Live Blended --solo-tester + Gauntlet)

- **Weapons Span:** 1.00× .. 3.55× (60 items) · Top 5: Wild Card 3.55×, Time Drop 3.37×, Chrono Shard 2.97×, Piñata 2.26×, Echo Chamber 2.20× · Bottom 5: Chain Reaction 1.06×, Prismatic Ray 1.05×, Decoy 1.03×, Chaos Shard 1.03×, Growth Seed 1.00×
- **Evolutions Span:** 1.00× .. 3.38× (180 items) · Top 5: Supernova Core 3.38×, Golden Touch 3.35×, Sticky Web 3.31×, Hired Gun 3.12×, Patient Dew 3.01× · Bottom 5: Lucky Circles 1.04×, Ground the Circuit 1.04×, Powder Keg 1.02×, Circle Pinball 1.02×, Triangle Prism Beam 1.00×
- **Fighters Span:** 1.00× .. 2.85× (14 fighters): Emperor Penguin 2.85× (live 15f, KO 100%) · Prism Frog 2.52× · Cinder Drake 2.45× · March Hare 2.27× · Bandit Raccoon 2.13× · Snap Viper 2.12× · Storm Jellyfish 1.96× · Axolotl 1.75× (live 21f, KO 100%) · Orange Tabby 1.55× (live 18f, KO 94%) · Corgi 1.54× · Sly Fox 1.36× · Panda 1.36× · Mimic Octopus 1.29× · Cairn Turtle 1.00×

## 6. Tooling Quick-Reference

- **Regenerate Interactive PostHog Breakdown & HTML Explorer:** `npm run balance:posthog`
- **Current-Era Only Check:** `npm run balance:posthog -- --era current`
- **Power Rankings (Adventure / Spire Live Blended):** `npm run balance:power -- --live --era all --solo-tester --top 10 --bottom 5`
- **Refresh Stale Sim Priors:** `npm run balance:atlas && npm run balance:gauntlet -- --write`
- **Sync PostHog Cloud Dashboards:** `npm run analytics:export && npm run analytics:posthog:sync`
