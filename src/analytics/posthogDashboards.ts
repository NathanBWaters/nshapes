/**
 * Authoritative PostHog Dashboard & HogQL Insight specs (project 738615).
 * Built strictly on `app_opened` and `fight_ended` (+ optional `fight_rated`).
 */
import { CURRENT_BALANCE_ERA, CURRENT_BALANCE_ERA_ID, getMinValidVersion } from './balanceEras';
import { POSTHOG_PROJECT_ID } from './config';
import { buildHogqlBalanceHygieneWhere, buildHogqlVersionClause } from './posthogRules';

export interface PostHogTileSpec {
  id: string;
  name: string;
  description: string;
  category: 'overview' | 'funnel' | 'balance' | 'enjoyment';
  hogql: string;
  query: { kind: 'DataTableNode'; full: boolean; source: { kind: 'HogQLQuery'; query: string } };
}

export interface PostHogDashboardSpec {
  id: string;
  name: string;
  description: string;
  tags: string[];
  tiles: PostHogTileSpec[];
}

const ADV_VER = getMinValidVersion('all', undefined, 'adventure');
const SPIRE_VER = getMinValidVersion('all', undefined, 'spire');
const WEAPON_VER = getMinValidVersion('weapons', undefined, 'adventure');
const EVO_VER = getMinValidVersion('evolutions', undefined, 'adventure');
const FIGHTER_VER = getMinValidVersion('fighters', undefined, 'adventure');

const f64 = (prop: string) => `toFloat64OrZero(toString(properties.${prop}))`;
const i64 = (prop: string) => `toIntOrZero(toString(properties.${prop}))`;
const PROD_ONLY = `coalesce(toString(properties.env), '') = 'prod'`;
const NOT_PRACTICE = `lower(coalesce(toString(properties.practice), 'false')) NOT IN ('true', '1')`;
const NOT_BUG = `NOT has(JSONExtractArrayRaw(coalesce(toString(properties.fun_tags), '[]')), '"bug_in_game"')`;
const SAFE_LOG_DPM = `log(greatest(${f64('dpm')}, 1))`;
const DECIDED_DEN = `nullIf(countIf(properties.outcome IN ('won', 'survived', 'lost')), 0)`;
const FUN_PCT = `round(countIf(properties.fun_rating = 'up') / nullIf(countIf(properties.fun_rating IN ('up', 'down')), 0) * 100, 1) AS fun_pct`;
const DECIDED_OUTCOME_PCTS = [
  `round(countIf(properties.outcome = 'won') / ${DECIDED_DEN} * 100, 1) AS ko_pct`,
  `round(countIf(properties.outcome = 'survived') / ${DECIDED_DEN} * 100, 1) AS timeout_1star_pct`,
  `round(countIf(properties.outcome IN ('won', 'survived')) / ${DECIDED_DEN} * 100, 1) AS clear_pct`,
].join(',\n  ');

const cleanModeWhere = (mode: 'adventure' | 'spire', ver: string) => [
  `event = 'fight_ended'`, PROD_ONLY, `coalesce(toString(properties.mode), 'adventure') = '${mode}'`,
  NOT_PRACTICE, `coalesce(toString(properties.outcome), '') != 'practice'`, NOT_BUG, buildHogqlVersionClause(ver),
].join('\n  AND ');

const ADV_FUNNEL_WHERE = cleanModeWhere('adventure', ADV_VER);
const ADV_WEAPON_BAL = buildHogqlBalanceHygieneWhere({ mode: 'adventure', minVersion: WEAPON_VER, decidedOnly: true });
const ADV_WEAPON_OFFER = buildHogqlBalanceHygieneWhere({ mode: 'adventure', minVersion: WEAPON_VER, decidedOnly: false });
const ADV_FIGHTER_BAL = buildHogqlBalanceHygieneWhere({ mode: 'adventure', minVersion: FIGHTER_VER, decidedOnly: true });
const ADV_EVO_BAL = buildHogqlBalanceHygieneWhere({ mode: 'adventure', minVersion: EVO_VER, decidedOnly: true });

const simpsonBalanceSql = (opts: {
  cteName: string;
  where: string;
  extraWhere?: string;
  selectHead: string;
  extraCols: string;
  arrayJoin?: string;
  groupBy: string;
  having?: string;
  orderBy: string;
}) => `
WITH ${opts.cteName} AS (
  SELECT
    toString(properties.level_id) AS lvl,
    countIf(properties.outcome = 'won') / nullIf(count(), 0) AS lvl_ko_rate,
    avgIf(${SAFE_LOG_DPM}, ${f64('dpm')} > 0) AS lvl_log_dpm
  FROM events
  WHERE ${opts.where}${opts.extraWhere ? `\n    AND ${opts.extraWhere}` : ''}
  GROUP BY lvl
)
SELECT
  ${opts.selectHead},
  uniqExact(distinct_id) AS players,
  round(countIf(properties.outcome = 'won') / nullIf(count(), 0) * 100, 1) AS raw_ko_pct,
  round(countIf(properties.outcome = 'survived') / nullIf(count(), 0) * 100, 1) AS timeout_1star_pct,
  round(countIf(properties.outcome IN ('won', 'survived')) / nullIf(count(), 0) * 100, 1) AS raw_clear_pct,
  round(avg(if(properties.outcome = 'won', 1.0, 0.0) - lb.lvl_ko_rate) * 100, 1) AS adj_ko_delta_pct,
  round(avgIf(${SAFE_LOG_DPM} - lb.lvl_log_dpm, ${f64('dpm')} > 0), 3) AS adj_log_dpm_delta,
  round(avg(${f64('dpm')}), 0) AS avg_dpm,
  ${opts.extraCols},
  ${FUN_PCT}
FROM events
LEFT JOIN ${opts.cteName} lb ON toString(properties.level_id) = lb.lvl${opts.arrayJoin ? `\n${opts.arrayJoin}` : ''}
WHERE ${opts.where}${opts.extraWhere ? `\n  AND ${opts.extraWhere}` : ''}
GROUP BY ${opts.groupBy}${opts.having ? `\nHAVING ${opts.having}` : ''}
ORDER BY ${opts.orderBy}`;

const tile = (
  id: string, name: string, category: PostHogTileSpec['category'], description: string, hogql: string
): PostHogTileSpec => {
  const query = hogql.trim();
  return { id, name, category, description, hogql: query, query: { kind: 'DataTableNode', full: true, source: { kind: 'HogQLQuery', query } } };
};

export const POSTHOG_DASHBOARDS: PostHogDashboardSpec[] = [
  {
    id: 'nshapes-executive-pulse',
    name: 'NShapes · 1. Executive Pulse & Retention',
    description: 'Daily active players (prod), single-event fight volume, win/fun/abandon rates, session depth, D1/D7 retention cohorts, and player journey stages.',
    tags: ['nshapes', 'game-analytics', 'executive'],
    tiles: [
      tile('exec-daily-pulse', 'Daily Active Players, Fights & Fun Rate (30d)', 'overview',
        'Top-line prod DAU, fight_ended count, decided KO win rate (2★+), 1★ timeout survival rate, clear rate, abandon rate, and thumbs-up enjoyment rate.', `
SELECT toDate(timestamp) AS day, uniqExact(distinct_id) AS dau, count() AS fights,
  ${DECIDED_OUTCOME_PCTS},
  round(countIf(properties.outcome = 'left') / count() * 100, 1) AS abandon_pct,
  ${FUN_PCT}
FROM events WHERE event = 'fight_ended' AND ${PROD_ONLY} AND timestamp >= now() - INTERVAL 30 DAY
GROUP BY day ORDER BY day DESC`),
      tile('exec-cohort-retention', 'Install Cohort D1 / D3 / D7 / D14 Retention', 'overview',
        'Classic day-offset prod retention grouped by each player’s first_seen_date person property.', `
SELECT toDate(person.properties.first_seen_date) AS cohort_date, uniqExact(distinct_id) AS cohort_size,
  ${[1, 3, 7, 14].map(d => `round(uniqExactIf(distinct_id, ${i64('days_since_install')} = ${d}) / nullIf(uniqExact(distinct_id), 0) * 100, 1) AS d${d}_pct`).join(',\n  ')}
FROM events WHERE event IN ('app_opened', 'fight_ended') AND ${PROD_ONLY} AND person.properties.first_seen_date IS NOT NULL AND timestamp >= now() - INTERVAL 45 DAY
GROUP BY cohort_date ORDER BY cohort_date DESC`),
      tile('exec-journey-stages', 'Player Lifecycle Journey Breakdown', 'overview',
        'Current distribution of prod players across NShapes progression stages (onboarding -> veteran / free_play_explorer).', `
SELECT coalesce(toString(person.properties.journey_stage), 'unknown') AS journey_stage,
  uniqExact(distinct_id) AS players, count() AS fights, ${FUN_PCT}
FROM events WHERE event = 'fight_ended' AND ${PROD_ONLY} AND timestamp >= now() - INTERVAL 30 DAY
GROUP BY journey_stage ORDER BY players DESC`),
      tile('exec-mode-mix', 'Mode Split (Adventure vs Starfall Summit vs Free Play vs Classic)', 'overview',
        'Prod volume, session duration, and fun sentiment by game mode.', `
SELECT coalesce(toString(properties.mode), 'adventure') AS mode,
  uniqExact(distinct_id) AS players, count() AS fights, round(avg(${f64('duration_ms')}) / 1000, 1) AS avg_sec, ${FUN_PCT}
FROM events WHERE event = 'fight_ended' AND ${PROD_ONLY} AND timestamp >= now() - INTERVAL 30 DAY
GROUP BY mode ORDER BY fights DESC`),
      tile('exec-session-depth', 'Fights Per Session & Rage-Quit Rate', 'overview',
        'Tracks prod session engagement depth and first-session vs returning-session stamina.', `
SELECT coalesce(toString(properties.platform), 'unknown') AS platform,
  uniqExact(toString(properties.$session_id)) AS sessions,
  round(count() / nullIf(uniqExact(toString(properties.$session_id)), 0), 2) AS avg_fights_per_session,
  round(countIf(properties.outcome = 'left') / count() * 100, 1) AS abandon_pct,
  round(median(${f64('median_find_ms')}) / 1000, 2) AS median_find_sec
FROM events WHERE event = 'fight_ended' AND ${PROD_ONLY} AND timestamp >= now() - INTERVAL 30 DAY
GROUP BY platform ORDER BY sessions DESC`),
    ],
  },
  {
    id: 'nshapes-campaign-funnel',
    name: 'NShapes · 2. Campaign Funnel & Churn Walls',
    description: `Level-by-level progression funnel, attempts per clear, difficulty spikes, unused-hint deaths, and churn walls scoped to Balance Era ${CURRENT_BALANCE_ERA_ID} (v${ADV_VER}+).`,
    tags: ['nshapes', 'game-analytics', 'funnel', 'levels', CURRENT_BALANCE_ERA_ID],
    tiles: [
      tile('funnel-level-progression', `Adventure Campaign Progression Funnel (v${ADV_VER}+)`, 'funnel',
        `Prod players reached vs cleared vs KO, 2★+ KO rate, 1★ timeout rate, abandon rate, and enjoyment per campaign level since ${CURRENT_BALANCE_ERA_ID} (v${ADV_VER}+).`, `
SELECT ${i64('level_order')} AS level_order, toString(properties.level_id) AS level_id, any(toString(properties.level_name)) AS level_name,
  uniqExact(distinct_id) AS players_reached, uniqExactIf(distinct_id, properties.outcome = 'won') AS players_ko,
  uniqExactIf(distinct_id, properties.outcome IN ('won', 'survived')) AS players_cleared, count() AS attempts,
  ${DECIDED_OUTCOME_PCTS}, round(countIf(properties.outcome = 'left') / count() * 100, 1) AS abandon_pct, ${FUN_PCT}
FROM events WHERE ${ADV_FUNNEL_WHERE}
GROUP BY level_order, level_id ORDER BY level_order ASC, level_id ASC`),
      tile('funnel-churn-walls', `Top Churn Walls & Unused-Hint Deaths (v${ADV_VER}+)`, 'funnel',
        `Levels ranked by failure + abandon + unused hints rate in ${CURRENT_BALANCE_ERA_ID} (prod, non-practice, non-bug-tagged).`, `
SELECT toString(properties.level_id) AS level_id, any(toString(properties.level_name)) AS level_name,
  count() AS attempts, countIf(properties.outcome = 'lost') AS losses, countIf(properties.outcome = 'left') AS abandons,
  round(countIf(properties.died_with_hints = true) / nullIf(countIf(properties.outcome = 'lost'), 0) * 100, 1) AS died_with_hints_pct,
  round(avg(${f64('foe_hp_pct_left')}) * 100, 1) AS avg_foe_hp_left_pct,
  round(median(${f64('max_drought_ms')}) / 1000, 1) AS median_drought_sec
FROM events WHERE ${ADV_FUNNEL_WHERE}
GROUP BY level_id HAVING attempts >= 5 ORDER BY abandons DESC, losses DESC`),
      tile('funnel-attempt-curve', `Win Rate by Attempt Number (v${ADV_VER}+)`, 'funnel',
        'Distinguishes fair learnable challenges (win% rises by attempt 2-3) from flat RNG walls in the active balance era.', `
SELECT least(${i64('attempt')}, 5) AS attempt_bucket, count() AS fights, ${DECIDED_OUTCOME_PCTS}, ${FUN_PCT}
FROM events WHERE ${ADV_FUNNEL_WHERE}
GROUP BY attempt_bucket ORDER BY attempt_bucket ASC`),
      tile('funnel-pacing-and-drought', `Find-Time Pacing & Board Drought by World (v${ADV_VER}+)`, 'funnel',
        'Measures cognitive load (time between Sets) across Adventure worlds in the current balance era.', `
SELECT ${i64('world')} AS world, count() AS fights,
  round(median(${f64('median_find_ms')}) / 1000, 2) AS median_find_sec,
  round(quantileExact(0.9)(${f64('max_drought_ms')}) / 1000, 1) AS p90_drought_sec,
  round(avg(${f64('mistakes')}), 2) AS avg_mistakes
FROM events WHERE ${ADV_FUNNEL_WHERE} AND properties.world IS NOT NULL
GROUP BY world ORDER BY world ASC`),
    ],
  },
  {
    id: 'nshapes-meta-balance',
    name: 'NShapes · 3. Weapon, Fighter & Evolution Balance',
    description: `Simpson’s-Paradox-adjusted weapon, fighter, and per-weapon evolution (within evolution-triggered cohort) balance strictly gated to ${CURRENT_BALANCE_ERA_ID} (v${ADV_VER}+, prod, clean hygiene).`,
    tags: ['nshapes', 'game-analytics', 'balance', 'meta', CURRENT_BALANCE_ERA_ID],
    tiles: [
      tile('balance-weapon-simpson', `Weapon Balance · Level-Adjusted KO Delta & 1★ Timeout Rate (v${WEAPON_VER}+)`, 'balance',
        `Adventure prod balance (v${WEAPON_VER}+, >=3 sets, >=10s, non-practice, non-tutorial, <=50% coached) controlling for each level’s baseline 2★+ KO rate (separate from 1★ timeouts).`,
        simpsonBalanceSql({
          cteName: 'level_baselines', where: ADV_WEAPON_BAL,
          selectHead: `trim(BOTH '"' FROM raw_weapon_id) AS weapon_id, count() AS fights_held`,
          extraCols: `round(avg(${f64('peak_base_damage')}), 1) AS avg_peak_base, round(avg(${f64('synergy_score_total')}), 1) AS avg_synergy`,
          arrayJoin: `ARRAY JOIN JSONExtractArrayRaw(coalesce(toString(properties.weapons), '[]')) AS raw_weapon_id`,
          groupBy: 'weapon_id', having: 'fights_held >= 5', orderBy: 'adj_ko_delta_pct DESC',
        })),
      tile('balance-offer-pick-rate', `Weapon Offer-vs-Pick Rate (v${WEAPON_VER}+)`, 'balance',
        `True player desire in ${CURRENT_BALANCE_ERA_ID}: how often offered weapons are picked on level-up (prod, Adventure).`, `
WITH offers AS (
  SELECT trim(BOTH '"' FROM w) AS weapon_id, count() AS offered FROM events
  ARRAY JOIN JSONExtractArrayRaw(coalesce(toString(properties.weapons_offered), '[]')) AS w
  WHERE ${ADV_WEAPON_OFFER} GROUP BY weapon_id
),
chosen AS (
  SELECT trim(BOTH '"' FROM w) AS weapon_id, count() AS chosen_cnt FROM events
  ARRAY JOIN arrayConcat(JSONExtractArrayRaw(coalesce(toString(properties.weapons_picked), '[]')), JSONExtractArrayRaw(coalesce(toString(properties.weapons_bought), '[]'))) AS w
  WHERE ${ADV_WEAPON_OFFER} GROUP BY weapon_id
)
SELECT o.weapon_id AS weapon_id, o.offered AS times_offered, coalesce(c.chosen_cnt, 0) AS times_chosen,
  round(coalesce(c.chosen_cnt, 0) / nullIf(o.offered, 0) * 100, 1) AS pick_rate_pct
FROM offers o LEFT JOIN chosen c ON o.weapon_id = c.weapon_id
WHERE o.offered >= 5 ORDER BY pick_rate_pct DESC`),
      tile('balance-fighter-parity', `Fighter Parity · Level-Adjusted KO Delta & 1★ Timeout Rate (v${FIGHTER_VER}+)`, 'balance',
        `Simpson’s-Paradox-adjusted Fighter comparison (prod, Adventure, v${FIGHTER_VER}+): 2★+ KO delta, 1★ timeout rate, DPM, mistakes, unique players, and enjoyment.`,
        simpsonBalanceSql({
          cteName: 'level_baselines', where: ADV_FIGHTER_BAL, extraWhere: 'properties.fighter IS NOT NULL',
          selectHead: `toString(properties.fighter) AS fighter, count() AS fights`,
          extraCols: `round(avg(${f64('mistakes')}), 2) AS avg_mistakes`,
          groupBy: 'fighter', orderBy: 'adj_ko_delta_pct DESC',
        })),
      tile('balance-evolutions', `Evolutions · Per-Weapon Timed Evolution KO Impact (v${EVO_VER}+)`, 'balance',
        `Survivorship-controlled per-weapon evolution impact (Evo A / B / C benchmarked strictly against fights that triggered >=1 evolution using true 2★+ KO rate) in ${CURRENT_BALANCE_ERA_ID} (v${EVO_VER}+).`,
        simpsonBalanceSql({
          cteName: 'evo_level_baselines', where: ADV_EVO_BAL, extraWhere: `${i64('evolutions')} > 0`,
          selectHead: `arrayElement(splitByChar(':', trim(BOTH '"' FROM raw_evo_id)), 1) AS weapon_id, trim(BOTH '"' FROM raw_evo_id) AS evolution_id, count() AS times_triggered`,
          extraCols: `round(avg(${f64('peak_base_damage')}), 1) AS avg_peak_base`,
          arrayJoin: `ARRAY JOIN JSONExtractArrayRaw(coalesce(toString(properties.evolutions_forged), '[]')) AS raw_evo_id`,
          groupBy: 'weapon_id, evolution_id', orderBy: 'weapon_id ASC, adj_ko_delta_pct DESC',
        })),
      tile('balance-point-attribution', 'Point Attribution · Set Hit vs Triggered Cascades & Synergy', 'balance',
        'Decomposes prod player damage into Set Hit vs Triggered/Cascade share, Biggest Hit concentration, Peak Base Damage, Synergy Score, and Forged Evolutions across modes and fighters.', `
SELECT coalesce(toString(properties.mode), 'adventure') AS mode,
  toIntOrZero(coalesce(toString(properties.spire_act), toString(properties.world), '0')) AS world_or_act,
  coalesce(toString(properties.fighter), 'Unknown') AS fighter, count() AS fights,
  round(sum(${f64('damage')}), 0) AS total_dmg,
  round(sum(greatest(0, ${f64('damage')} - ${f64('triggered_damage')})), 0) AS set_hit_dmg,
  round(sum(${f64('triggered_damage')}), 0) AS triggered_dmg,
  round(sum(greatest(0, ${f64('damage')} - ${f64('triggered_damage')})) / nullIf(sum(${f64('damage')}), 0) * 100, 1) AS set_hit_pct,
  round(sum(${f64('triggered_damage')}) / nullIf(sum(${f64('damage')}), 0) * 100, 1) AS triggered_pct,
  round(avg(${f64('biggest_hit_share')}) * 100, 1) AS avg_biggest_hit_pct,
  round(avgIf(${f64('peak_base_damage')}, ${f64('peak_base_damage')} > 0), 1) AS avg_peak_base,
  round(avgIf(${f64('synergy_score_total')}, properties.synergy_score_total IS NOT NULL), 1) AS avg_synergy,
  round(avg(${f64('evolutions')}), 2) AS avg_evos_forged,
  round(sum(${f64('damage')}) / nullIf(sum(${f64('sets')}), 0), 1) AS avg_dmg_per_set
FROM events WHERE event = 'fight_ended' AND ${PROD_ONLY} AND ${NOT_PRACTICE} AND coalesce(toString(properties.outcome), '') != 'practice' AND ${NOT_BUG}
GROUP BY mode, world_or_act, fighter ORDER BY mode ASC, world_or_act ASC, total_dmg DESC`),
      tile('balance-hp-time-vs-damage-adv', `Adventure · Enemy HP & Duration vs Player Damage (v${ADV_VER}+)`, 'balance',
        `Compares Adventure foe max HP and fight duration against actual player damage, DPM, remaining HP %, and KO/timeout rates in ${CURRENT_BALANCE_ERA_ID} (v${ADV_VER}+).`, `
SELECT ${i64('level_order')} AS level_order, toString(properties.level_id) AS level_id, any(toString(properties.level_name)) AS level_name,
  count() AS fights, round(countIf(properties.outcome = 'won') / ${DECIDED_DEN} * 100, 1) AS ko_pct,
  round(countIf(properties.outcome = 'survived') / ${DECIDED_DEN} * 100, 1) AS timeout_1star_pct,
  round(countIf(properties.outcome = 'lost') / ${DECIDED_DEN} * 100, 1) AS loss_pct,
  round(median(${f64('foe_max_hp')}), 0) AS med_foe_hp, round(median(${f64('duration_ms')}) / 1000, 1) AS med_dur_sec,
  round(median(${f64('damage')}), 0) AS med_player_dmg,
  round(median(${f64('damage')}) / nullIf(median(${f64('foe_max_hp')}), 0) * 100, 1) AS med_dmg_to_hp_pct,
  round(avg(${f64('foe_hp_pct_left')}) * 100, 1) AS avg_foe_hp_left_pct,
  round(median(${f64('dpm')}), 0) AS med_dpm, round(sum(${f64('damage')}) / nullIf(sum(${f64('sets')}), 0), 1) AS avg_dmg_per_set
FROM events WHERE ${ADV_FUNNEL_WHERE}
GROUP BY level_order, level_id ORDER BY level_order ASC, level_id ASC`),
      tile('balance-hp-time-vs-damage-spire', `Starfall Summit · Enemy HP & Duration vs Player Damage (v${SPIRE_VER}+)`, 'balance',
        `Compares Starfall Summit foe HP and fight duration against actual player damage, DPM, and KO rates per Act and node kind in ${CURRENT_BALANCE_ERA_ID} (v${SPIRE_VER}+).`, `
SELECT ${i64('spire_act')} AS spire_act, coalesce(toString(properties.spire_node_kind), 'skirmish') AS spire_node_kind,
  count() AS fights, round(countIf(properties.outcome = 'won') / ${DECIDED_DEN} * 100, 1) AS ko_pct,
  round(median(${f64('foe_max_hp')}), 0) AS med_foe_hp, round(median(${f64('duration_ms')}) / 1000, 1) AS med_dur_sec,
  round(median(${f64('damage')}), 0) AS med_player_dmg,
  round(median(${f64('damage')}) / nullIf(median(${f64('foe_max_hp')}), 0) * 100, 1) AS med_dmg_to_hp_pct,
  round(median(${f64('dpm')}), 0) AS med_dpm, round(sum(${f64('damage')}) / nullIf(sum(${f64('sets')}), 0), 1) AS avg_dmg_per_set,
  round(avg(${f64('evolutions')}), 2) AS avg_evos_forged
FROM events WHERE ${cleanModeWhere('spire', SPIRE_VER)}
GROUP BY spire_act, spire_node_kind ORDER BY spire_act ASC, spire_node_kind ASC`),
    ],
  },
  {
    id: 'nshapes-player-enjoyment',
    name: 'NShapes · 4. Player Enjoyment & Sentiment (👍 / 👎)',
    description: 'What actually makes NShapes fun vs frustrating (prod): outcome vs enjoyment gap, close-call thrill, board droughts, and 1-tap feedback reason tags.',
    tags: ['nshapes', 'game-analytics', 'enjoyment', 'sentiment'],
    tiles: [
      tile('fun-sentiment-drivers', 'Fun Drivers: Close Calls vs Droughts vs Outcomes', 'enjoyment',
        'Healthy games keep close calls thrilling (>80% fun) while board droughts (>18s) hurt sentiment (prod, non-practice).', `
SELECT multiIf(
    properties.outcome = 'left', 'Abandoned (Left)',
    properties.outcome = 'lost', 'Defeat',
    properties.outcome = 'survived', '1-Star Timeout (Survived)',
    lower(coalesce(toString(properties.close_call), 'false')) IN ('true', '1'), 'Close Call KO (<=1 heart)',
    ${f64('max_drought_ms')} > 18000, 'Slow KO (>18s drought)', 'Clean KO Victory'
  ) AS experience_bucket, countIf(properties.fun_rating IN ('up', 'down')) AS rated_fights,
  countIf(properties.fun_rating = 'up') AS thumbs_up, ${FUN_PCT}
FROM events WHERE event = 'fight_ended' AND ${PROD_ONLY} AND ${NOT_PRACTICE} AND timestamp >= now() - INTERVAL 30 DAY
GROUP BY experience_bucket ORDER BY fun_pct DESC`),
      tile('fun-reason-tags', 'Player Feedback Reason Tags Leaderboard', 'enjoyment',
        'Breakdown of prod 1-tap feedback chips selected alongside 👍 and 👎 votes (including too_easy & bug_in_game).', `
SELECT trim(BOTH '"' FROM tag) AS fun_tag, any(toString(properties.fun_rating)) AS polarity, count() AS count,
  round(avg(${f64('dpm')}), 0) AS avg_dpm, round(avg(${f64('max_drought_ms')}) / 1000, 1) AS avg_drought_sec
FROM events ARRAY JOIN JSONExtractArrayRaw(coalesce(toString(properties.fun_tags), '[]')) AS tag
WHERE event IN ('fight_ended', 'fight_rated') AND ${PROD_ONLY} GROUP BY fun_tag ORDER BY count DESC`),
      tile('fun-by-foe', `Enemy Design Scorecard (v${ADV_VER}+)`, 'enjoyment',
        `Highlights enemies in ${CURRENT_BALANCE_ERA_ID} that players find unfairly annoying even if win rates look acceptable.`, `
SELECT toString(properties.foe) AS foe, count() AS fights, ${DECIDED_OUTCOME_PCTS}, ${FUN_PCT},
  round(avg(${f64('mistakes')}), 2) AS avg_mistakes
FROM events WHERE ${ADV_FUNNEL_WHERE} AND properties.foe IS NOT NULL
GROUP BY foe HAVING fights >= 5 ORDER BY fun_pct ASC`),
      tile('fun-replay-behavior', 'Replay Curiosity & Post-Loss Learning', 'enjoyment',
        'Tracks how often prod players inspect FightReplay after losses vs wins.', `
SELECT toString(properties.outcome) AS outcome, count() AS fights,
  countIf(properties.replay_opened = true) AS replay_opened,
  round(countIf(properties.replay_opened = true) / count() * 100, 1) AS replay_open_pct, ${FUN_PCT}
FROM events WHERE event = 'fight_ended' AND ${PROD_ONLY} GROUP BY outcome ORDER BY fights DESC`),
    ],
  },
];

export const buildPostHogExportBundle = () => ({
  projectId: POSTHOG_PROJECT_ID,
  generatedAt: new Date().toISOString(),
  balanceEra: {
    currentEraId: CURRENT_BALANCE_ERA_ID,
    currentEraMinVersion: CURRENT_BALANCE_ERA.minVersion,
    adventureMinVersion: ADV_VER,
    spireMinVersion: SPIRE_VER,
    weaponsMinVersion: WEAPON_VER,
    evolutionsMinVersion: EVO_VER,
    fightersMinVersion: FIGHTER_VER,
  },
  eventSchema: { coreEvents: ['app_opened', 'fight_ended'], rareRetrospectiveEvent: 'fight_rated', oneEventPerGameRule: true },
  dashboards: POSTHOG_DASHBOARDS,
});
