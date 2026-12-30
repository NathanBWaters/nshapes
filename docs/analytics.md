# TrioEvo Game Analytics (PostHog)

> **Design goal:** Maximum product, balance, and player-enjoyment signal with **strictly minimal event volume**.

TrioEvo targets PostHog project `738615` (`https://us.i.posthog.com`) through a lightweight, offline-resilient MMKV client (`src/analytics/posthog.ts`) and pure analytical engine (`src/analytics/dashboardEngine.ts`).

---

## 1. One wide event per floor

| Event | When it is sent | Why |
|---|---|---|
| `app_opened` | Launch, or a new session after 30 idle minutes | Sessions, retention, journey stage |
| `fight_ended` | **Once** per finished floor of Summit Peak (`mode: 'lab'`) | Outcome, pace, clock left (`lab_clock_left_share`, `lab_clock_ms`), build, choices, difficulty, rating |
| `fight_rated` *(rare)* | Only when a floor is rated after its event has already left the phone | Joins the floor through `fight_id` |

There are no per-move events, and there should not be any.

A finished floor is **staged** first (`capture` in `src/analytics/posthog.ts`). A 👍 or 👎 changes the staged event in place through `rateFight` (`src/analytics/fightEvent.ts`). The next floor, leaving, or the app going to the background sends it, once. The event itself is built in `src/lab/analytics.ts`: that file is the schema.

Events with mode `adventure`, `spire`, `free_play` or `classic` come from modes that no longer exist. The reading code still understands them, so old data stays readable.

## 2. Who a player is

* **`installId`**: a random id made on first launch. No name, email or device id.
* **`playerCode`** (`TRIO-XXXXXXXX`): a short code made from it that a player can read out in a bug report.
* **`$session_id`**: ends after 30 minutes without a move.
* **`journey_stage`**: `new_player` → `onboarding` (first floor) → `early_adventure` (2+) → `mid_adventure` (8+) → `late_adventure` (20+) → `veteran` (40+ floors). The names are older than Summit Peak and stay, so a player's history is one line.
* **Opting out** (Settings) stops everything at once and throws away what was waiting. Automated browsers (`navigator.webdriver`) never send anything.

## 3. Fun

👍 or 👎 with one-tap reasons. After 👍: great build, close call, juicy combos, fair challenge. After 👎: too punishing, too easy, bad board RNG, too slow, confusing, bug in game.

---

## 4. Balance Eras, Analysis Rules & PostHog Dashboards

> **Canonical PostHog Analysis & Version-Invalidation Spec:** See [docs/posthog-analysis-rules.md](./posthog-analysis-rules.md).

### Version-Era Tracking (`src/analytics/balanceEras.json` + `src/analytics/posthogRules.ts`)
Because balance updates invalidate older telemetry, every event stamps `app_version` and `balance_era` (`CURRENT_BALANCE_ERA_ID`), and `src/analytics/balanceEras.json` tracks all historical Balance Eras (`E0`–`E9`, current floor **`v0.1.166+`**) with hybrid engine-file + per-item canonical mechanical fingerprints.

* `npm run balance:era:status` — inspect current era, active version floors, and working-tree drift.
* `npm run balance:era:record -- --summary "<change>" [--bump | --version X.Y.Z]` — record a new Balance Era (auto-detects global, mode, category, or exact changed item IDs).
* `npm run validate:balance-eras` — fast guardrail (in `verify:guardrails`, `.githooks/pre-push`, and CI) ensuring mechanical balance changes never ship without updating the era manifest.
* `npm run balance:summit-peak` — what the bot says about heroes, weapons and items.

### Pure Analytical Engine (`src/analytics/dashboardEngine.ts`)
Computes:
1. **Cohort Retention:** D0, D1, D3, D7, D14, D30 retention and Wilson 95% confidence intervals (`wilsonCI`) on player enjoyment.
2. **Campaign Funnel & Churn Walls:** Player reach %, clear %, attempts per clear, abandon rate, `died_with_hints` %, and composite `churnWallScore`.
3. **Mode-Isolated Simpson's-Paradox-Adjusted Balance:** Avoids late-game selection bias and cross-mode leakage by comparing each weapon, fighter, and evolution's win rate against the **expected win rate at the exact mode & level/act stratum where it was played** (`adjustedWinDelta`), paired with offer-vs-pick rate, player fun rate, legacy weapon ID normalization, and Balance Era + `Prod Clean` hygiene audit counters.
4. **Enjoyment Drivers:** Win-vs-loss fun gap, close-call vs stomp fun rate, fast-board (`<6s` median) vs drought (`>=12s`) fun rate, and feedback tag distributions.

### Interactive Dev Studio (`/dev/analytics`)
Open `/dev/analytics` (or `/dev/analytics?source=simulated`) in Expo Web / dev builds to inspect live local telemetry, a deterministic 60-player cohort (`generateSimulatedCohort`), or pasted PostHog JSON / NDJSON / HogQL `{ columns, results }` exports across **Overview**, **Funnel**, **Balance**, **Enjoyment**, and **PostHog** tabs, with interactive **Balance Era (`E8 v0.1.164+`)**, **Mode**, and **Prod Clean** hygiene filters.

### Syncing Official Dashboards to PostHog (`project/738615`)

4 dashboards (17 HogQL insights) are defined in `src/analytics/posthogDashboards.ts`, with numeric-semver Balance Era floors, `env = 'prod'` hygiene, Simpson-adjusted fighter/evolution queries, and within-evolution-cohort baselines auto-injected from `balanceEras.ts` + `posthogRules.ts`:
1. `TrioEvo · 1. Executive Pulse & Retention`
2. `TrioEvo · 2. Campaign Funnel & Churn Walls`
3. `TrioEvo · 3. Weapon, Fighter & Evolution Balance`
4. `TrioEvo · 4. Player Enjoyment & Sentiment (👍 / 👎)`

Commands (all PostHog CLI commands auto-load `POSTHOG_PERSONAL_API_KEY` from `.env.local` / `.env` and use keyset pagination on `(timestamp, uuid)` + HogQL-safe `toIntOrZero` casts):

```bash
# Regenerate docs/posthog-dashboards.json (with active Balance Era version floors)
npm run analytics:export

# Upsert all 4 dashboards & 18 HogQL tiles in PostHog project 738615 (requires dashboard:write + insight:write)
npm run analytics:posthog:sync

# Pull lightweight paginated balance events (excludes heavy replay/save blobs; supports --era current|all|<id>)
npm run analytics:posthog:pull-balance -- --era all

# Pull raw fight_ended events (including full replay payloads, up to 1,000 rows)
npm run analytics:posthog:pull
```
