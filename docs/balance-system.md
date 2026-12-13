# The balance system

How Adventure Mode is measured and tuned. The feel we are aiming at is in
[balance-philosophy.md](./balance-philosophy.md); this page is the machinery.

Everything is simulated: headless bots play real fights through the real
reducer on fixed seeds, so every number is exact and repeatable.

## The ten tools

| Tool | Command | What it answers | Where it lives |
|---|---|---|---|
| **Marathon "State of Balance" benchmark (~90–115 min)** | `npm run balance:marathon` (or `balance:marathon:deep`, `balance:marathon:smoke`) | Pure-measurement deep multi-core audit (~1.4M fights, 24,750+ complete organic Summit climbs, checkpointed & resumable): all 1,540 weapon pairs × 2 arenas, evolutionary 4- & 6-weapon belt × all-168-evo search across 15 fighters, 8 human player archetypes × all 56 weapons & 168 evolutions, 8 real enemy/hazard/dimension/endless buckets, organic Starfall Summit draft climbs, and all 61 Campaign levels × 6 player styles. | `src/adventure/balance/marathon.ts`, `scripts/balance-marathon.ts`, `docs/balance-marathon-report.md` |
| **Comprehensive multi-lens balance pipeline (~2–3 min)** | `npm run balance:comprehensive -- [--mode quick\|standard\|deep] [--write] [--live] [--baseline <path>]` | **Run whenever weapons or evolutions change non-trivially:** parallel multi-core sweep across all 56 weapons, 168 evolutions (incl. shared `{evo}` counter & Oracle bot-blindness separation), 15 fighters, 6-tier Human Gauntlet, Red-Team 15 shells + 3 Overlords + Summit A18 KO-vs-survival, Combo Hunter, Synergy Epistasis, Endless `1×–6×` sweep, and 0–100 Health Score with Before/After Movers. | `src/adventure/balance/comprehensive.ts`, `scripts/balance-comprehensive.ts`, `docs/balance-comprehensive-report.md` |
| **Fast CI balance canary** (always on in `test:fast`) | `npx jest __tests__/balanceCanary.test.ts` | ~4s CI gate catching DPS collapses, 1★ timeout walls, unwinnable `Wager +2`, Workshop/coin/tree legality bugs, and runaway 6-fighter spread across 6 landmark checkpoints (`1-5`, `2-6`, `3-2`, `3-3`, `4-6`, `5-5`). | `__tests__/balanceCanary.test.ts` |
| **The lab** (always on) | `npx jest __tests__/adventureBalanceLab.test.ts` | Is any weapon overpowered, underpowered, a passenger, or not worth a slot? | `src/adventure/balance/lab.ts`, `targets.ts`, `report.ts` |
| **The report** | `npm run balance:report` | The same, plus every evolution, written to [balance-report.md](./balance-report.md) with a list of what moved since last time | `docs/balance-report.md`, `docs/balance-snapshot.json` |
| **Level 4-cohort balance** | `npm run balance:levels` | Does every level hit its Sakurai peaks-and-valleys targets across 4 realistic max-weapon cohorts (`C1` Typical untuned max-belt, `C2` Synergy coin-legal + Starfall `Wager +2`, `C3` slower 5.0s human, `C4` all-6-fighters floor/ceiling)? | `__tests__/adventureBalance.test.ts`, `src/adventure/engine/botBuilds.ts` |
| **The Ghost-Quantile HP & timer solver** | `npm run balance:tune` or `npx tsx src/adventure/balance/tuner.ts [--only 3-2,3-3] [--write]` | 4-stage solver: Stage 0 board-size/timer hygiene, Stage 1 O(1) unconstrained Ghost Probe (`foe.hp = 999,999`) closed-form lognormal jump, Stage 2 CRN safeguarded Log-Secant / Illinois root-finding (`<= 4` evals) + `LETHALITY_WALL` detection, Stage 3 4-cohort audit + monotonic curve projection. | `src/adventure/balance/tuner.ts` |
| **The balance atlas** | `npm run balance:atlas` | How do all 2,016 weapon pairs, 192 evolutions, 6 fighters, Pressure+Surge hazards, Snowball curves, Ridge Shapley weights, 8D `MAP-Elites` niches, and 59 campaign levels interact? | `src/adventure/balance/analytics.ts`, `docs/balance-analytics.json`, `docs/balance-atlas.html` |
| **Human bot calibrator** | `npm run balance:calibrate-bot -- --live --write` | Fits a realistic human `BotProfile` (`calibrated_human`) from era-independent clean `prod` PostHog runs (`baseReactionSec + secondsPerAttribute × traits`, 4T/5T missing-sample guard, Lognormal drought `findTimeSigma`, total slip/near-miss/hint/parry rates, and within-player Empirical-Bayes cognitive load clamped strictly `>= 1.00×` per weapon & role), written to [calibrated-bot.json](./calibrated-bot.json). | `src/adventure/balance/botCalibrator.ts`, `scripts/balance-calibrate-bot.ts`, `docs/calibrated-bot.json` |
| **6-tier enemy gauntlet** | `npm run balance:gauntlet -- --write` | Counterfactual `with ÷ without` clear scores (`S_e`) for all 64 weapons, 6 fighters (scaled trees → `160★`), and 192 evolutions across 6 real escalating enemy tiers (`1-10`, `2-5`/`2-6`, Spire A2 Boss `Charging Boar A0`, `4-6`/`4-10`, Spire A3 Boss `A0`/`A18`, `5-5 Hydra`) under BOTH Uniform `BOTS.average` and Lognormal `calibrated_human`, written to [balance-gauntlet.json](./balance-gauntlet.json). | `src/adventure/balance/gauntlet.ts`, `scripts/balance-gauntlet.ts`, `docs/balance-gauntlet.json` |
| **Power rankings (`1.00×+` + Raw Absolute Lift) & Balance Eras** | `npm run balance:power` / `npm run balance:era:record` | Ranks every weapon, evolution, and fighter as a `1.00×+` multiplier over the weakest in its category alongside un-normalized **Raw Floor / Raw Median** lift (`ABSOLUTE_COLLAPSE` warning if floor `< 0.95×` or median `< 1.05×`), blending simulation priors with era-valid PostHog KO telemetry (`--live`, `--solo-tester`) and exposing real-enemy gauntlet lenses (`--lens gauntlet\|gauntletHuman\|gauntletSpire`), written to [power-rankings.md](./power-rankings.md). | `src/adventure/balance/powerRank.ts`, `scripts/balance-power-rank.ts`, `src/analytics/balanceEras.json`, `scripts/balance-eras.ts` |

`__tests__/adventureBuilds.test.ts` adds the build-level checks: no fighter,
recipe pairing or random endgame build runs away from the field, and every
evolution adds damage over its two weapons.

**The workflow after changing a weapon, evolution, fighter, or combat rule:**

1. For any non-trivial weapon/evolution/stat change, run `npm run balance:comprehensive -- --write --live` (2–3 min fast audit) — and for deep pre-release / major overhaul "State of Balance" snapshots across all 1,540 weapon pairs, 8 player archetypes, evolutionary 4/6-weapon belt × 168-evo search, 8 enemy buckets, organic Summit draft climbs, and all 61 Campaign levels, run `npm run balance:marathon` (~90–115 min, resumable with `--resume`). Zero artificial weapon/evo soft caps; balance via trigger cadence, escalation steps, and honest `5%` intervals.
2. `npx jest __tests__/adventureBalanceLab.test.ts` (about two minutes). Fix what it flags.
2. `npm run balance:report` and read the Movers table: did anything move that you did not mean to move?
3. `npm run balance:levels`. If levels drifted, `npm run balance:tune`, then run it again.
4. `npm run balance:era:record -- --summary "What changed"` (verified automatically by `npm run validate:balance-eras` in guardrails and CI so stale pre-change PostHog telemetry is excluded automatically from live rankings and dashboards).
5. `npm run balance:gauntlet -- --write` (optional when enemy/weapon balance shifted significantly — refreshes the 6-tier live-enemy gauntlet in ~75s using [calibrated-bot.json](./calibrated-bot.json)).
6. `npm run balance:power -- --write` to refresh [power-rankings.md](./power-rankings.md) and [power-rankings.json](./power-rankings.json) (add `--live` — auto-loads `.env.local` — and `--solo-tester` when evaluating small single-tester playtest samples, or `--lens gauntletHuman` to inspect real-enemy human rankings).
7. Commit the report, snapshot, era manifest, gauntlet (if refreshed), and power rankings with the change, so the next person's Movers table and PostHog validity window start from yours.

## What the lab measures

Every measurement is a **counterfactual**: the same bot plays the same seeds
with the thing and without it, and the number is the ratio of total damage.
Level-up picks and shops are skipped, so only what was brought in counts, and
offers are rolled on their own random stream so they never change the fight.

**Three stages** (a foe that can't fall and never hits back):

| Stage | Board | Gear |
|---|---|---|
| Early | 3 traits, 2 minutes, 3 hearts | level 1, untuned (the day you find it) |
| Mid | 4 traits, 2½ minutes, 4 hearts | level 3 |
| Late | 5 traits, 3 minutes, 5 hearts | level 5, fully tuned |

**Three skill tiers:** the novice, average and expert bots (`engine/bot.ts`),
which differ in speed, mistakes and how boldly they guess.

**Per weapon:**

| Measure | What it is | Why |
|---|---|---|
| Alone | The weapon as the only charm vs no charm, at each stage, and late game for each tier | The cleanest read of what it does |
| In a build | Five random charms with it vs the same four without it, over several builds | What the slot is really worth next to other weapons |
| Passenger | Share of fights that play out exactly the same with and without it | A weapon can be strong on average and still do nothing most fights |
| Swing | Spread of its effect from fight to fight | High swing is exciting in a gamble and a problem in a staple |
| Leans | What it adds for an expert ÷ what it adds for a novice | Shows comfort picks and skill picks; not a failure either way |

**Per recipe:** its pair with evolutions on vs the same pair with them off
(the lift), and how often it starts per fight.

**Across the Armory:** the viable pool (share of weapons that earn their slot
in a real build), the top picks (weapons that add at least 65% of what the
strongest adds), and the mean level-1 weapon.

`lab.ts` also has `synergy(a, b)`: what two weapons add together ÷ what they
add apart. Use it when a pair looks suspicious.

## What counts as a problem

All bands are in `src/adventure/balance/targets.ts`. Change a design goal
there, not in a test.

| Verdict | Rule |
|---|---|
| **Overpowered** | Alone, late game, above its shelf's ceiling for **any** tier; or above ×2.0 alone at level 1; or above ×2.6 in a real build |
| **Underpowered** | Alone, late game, below its shelf's floor for **every** tier |
| **Passenger** | Changes nothing in more than 60% of fights at every stage |
| **Not worth a slot** | Adds less than 2% in a real build |
| **Weak / empty / runaway recipe** | Total lift outside [×1.04, ×2.6], or bespoke rule lift over blank shell outside [×1.04, ×1.85] |
| **Rare recipe** | Starts fewer than 0.15 times a fight |
| **Dead rule** | Any authored weapon or evolution rule with 0 effective firings across lab simulations |

Plus three Armory-wide goals: viable pool ≥ 80%, at least 4 top picks, mean
level-1 weapon ≥ ×1.08 early.

Two weapons only work beside something else (Understudy, Encore Mask). They
are judged in a build, never alone (`PARTNER_WEAPONS`).

## Where the ideas come from

| Idea | Borrowed from | How it is used here |
|---|---|---|
| Measure the difference a thing makes, not raw win rate | 17lands' "improvement when drawn" for Magic drafts: games where a card showed up vs games where it sat in the deck ([definitions](https://mtgazone.com/17lands-in-defense-of-the-data/)) | Every lab number is with ÷ without on the same seeds |
| Restricted play | Jaffe et al., AIIDE 2012: balance as the win rate of an agent barred from something ([paper](https://ojs.aaai.org/index.php/AIIDE/article/view/12513)) | "In a build" plays the same build with one weapon removed |
| Several audiences, asymmetric rule | Riot's champion balance framework: overpowered if above the band for any skill bracket, underpowered only if below for all ([framework](https://www.leagueoflegends.com/en-us/news/dev/dev-champion-balance-framework/)) | Three bot tiers; the overpowered and underpowered rules above |
| A diversity KPI next to power | Riot's "viable pool" share per audience ([update](https://www.leagueoflegends.com/en-us/news/dev/dev-balance-framework-update/)) | Viable pool and top picks |
| Use and strength together | Slay the Spire's metrics server tracked pick rate beside win presence ([write-up](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder)); Clash Royale separates "overpowered" from "sleepers" ([interview](https://www.gamedeveloper.com/design/-i-clash-royale-i-s-card-balancing-guru-leans-less-on-metrics-more-on-design-intuition)) | The passenger share: how often a weapon does anything at all |
| Tune by search toward stated targets | Simulation-based autobalancing + CRN stochastic root-finding ([paper](https://arxiv.org/abs/2006.04419)) | The Ghost-Quantile + CRN Log-Secant solver targets 4 realistic max-weapon cohorts (`C1`–`C4`) with Sakurai peaks-and-valleys pacing |
| Fun first | Mark Rosewater: make the fun part the correct way to win | The trick weapons pay for doing the interesting thing; the lab only checks they pay enough and not too much |

Live player telemetry from PostHog (pick rate, Simpson-adjusted win/DPM deltas, and `👍`/`👎` fun ratings) is gated by `src/analytics/balanceEras.json` and `src/analytics/posthogRules.ts` so pre-balance-patch runs are excluded automatically, then shrunk toward the simulation prior inside `npm run balance:power` ([power-rankings.md](./power-rankings.md)). See [analytics.md](./analytics.md) for the PostHog analysis rules and `npm run balance:era:record` workflow.

## Limits worth knowing

- **The foe in the lab never hits back.** Weapons that wake up on a lost heart (Life Link, Revenge Linker) and survival/tempo weapons read low on dummy benches. Use `npm run balance:gauntlet` and `npm run balance:power -- --lens gauntletHuman` (or `--lens gauntletSpire`) to measure real finite-HP enemy clear scores across all 6 tiers (including Starfall Summit A0 & A18).
- **Uniform bots don't experience human droughts or crowded-board search inflation.** Default `BOTS` (`novice`/`average`/`expert`) use Uniform `[0.6, 1.4]` think multipliers (`max 1.4×`). Real players follow Lognormal search times (`σ ≈ 0.75`, p95 `~3.4×` median), `>12`-card board scan scaling (`(selectable / 12)^0.35`), and non-negative weapon cognitive load (`>= 1.00×` floor); `CALIBRATED_HUMAN_CLEAN` (`4.0s` 3T median) and `HUMAN_5S_MEDIAN` (`5.0s` 3T median) drive campaign tuning (`C1`–`C4`), while `npm run balance:calibrate-bot -- --live --write` fits `calibrated_human` from clean `prod` PostHog runs and `balance:power` flags large Uniform-vs-Human shifts as `HUMAN_DROUGHT_GAP`.
- **Samples are small in the always-on run** (8 seeds, 4 builds). A number right at a band's edge can flip; the full report (14 seeds, 6 builds) is the one to trust.
- **Damage is the yardstick on dummy benches.** Coins, XP and hints only count through the damage they lead to in that fight; the 6-tier enemy gauntlet smooths win rate, HP dealt, time left, and hearts left into `S_e = 0.50·min(1.5, dmg/hp) + 0.30·win + 0.20·(timeShare + heartsShare)/2`.
