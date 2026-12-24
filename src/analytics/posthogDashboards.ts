/**
 * Authoritative PostHog Dashboard & HogQL Insight specs (project 738615).
 * Built strictly on `app_opened` and `fight_ended` (+ optional `fight_rated`).
 */
import { CURRENT_BALANCE_ERA, CURRENT_BALANCE_ERA_ID, getMinValidVersion } from './balanceEras';
import { POSTHOG_PROJECT_ID } from './config';
import { buildHogqlBalanceHygieneWhere } from './posthogRules';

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

const ALL_VER = getMinValidVersion('all', undefined, 'lab');
const WEAPON_VER = getMinValidVersion('weapons', undefined, 'lab');
const ITEM_VER = getMinValidVersion('relics', undefined, 'lab');
const EVO_VER = getMinValidVersion('evolutions', undefined, 'lab');
const FIGHTER_VER = getMinValidVersion('fighters', undefined, 'lab');

const f64 = (prop: string) => `toFloat64OrZero(toString(properties.${prop}))`;
const i64 = (prop: string) => `toIntOrZero(toString(properties.${prop}))`;
const list = (prop: string) => `JSONExtractArrayRaw(coalesce(toString(properties.${prop}), '[]'))`;
const DIFFICULTY = `coalesce(toString(properties.lab_difficulty), 'standard')`;
const PROD_ONLY = `coalesce(toString(properties.env), '') = 'prod'`;
const PLAYED = `event = 'fight_ended' AND ${PROD_ONLY} AND lower(coalesce(toString(properties.practice), 'false')) NOT IN ('true', '1')`;
const LAST_30 = `timestamp >= now() - INTERVAL 30 DAY`;
const SAFE_LOG_DPM = `log(greatest(${f64('dpm')}, 1))`;
const WIN_PCT = `round(countIf(properties.outcome = 'won') / nullIf(countIf(properties.outcome IN ('won', 'lost')), 0) * 100, 1) AS win_pct`;
const LEFT_PCT = `round(countIf(properties.outcome = 'left') / count() * 100, 1) AS left_pct`;
const FUN_PCT = `round(countIf(properties.fun_rating = 'up') / nullIf(countIf(properties.fun_rating IN ('up', 'down')), 0) * 100, 1) AS fun_pct`;

const CLIMB = buildHogqlBalanceHygieneWhere({ minVersion: ALL_VER, minSets: 0, minDurationMs: 0 });
const decided = (minVersion: string) => buildHogqlBalanceHygieneWhere({ minVersion, decidedOnly: true });

/** Win rate of a choice against the average on the same floor and difficulty, so late-climb items are not flattered or punished. */
const balanceSql = (opts: { where: string; idExpr: string; id: string; arrayJoin?: string }) => `
WITH base AS (
  SELECT toString(properties.level_id) AS lvl, ${DIFFICULTY} AS diff,
    countIf(properties.outcome = 'won') / nullIf(count(), 0) AS win_rate, avgIf(${SAFE_LOG_DPM}, ${f64('dpm')} > 0) AS log_dpm
  FROM events WHERE ${opts.where} GROUP BY lvl, diff
)
SELECT ${opts.idExpr} AS ${opts.id}, count() AS fights, uniqExact(distinct_id) AS players, ${WIN_PCT},
  round(avg(if(properties.outcome = 'won', 1.0, 0.0) - base.win_rate) * 100, 1) AS adj_win_delta_pct,
  round(avgIf(${SAFE_LOG_DPM} - base.log_dpm, ${f64('dpm')} > 0), 3) AS adj_log_dpm_delta,
  round(avg(${f64('dpm')}), 0) AS avg_dpm, ${FUN_PCT}
FROM events
LEFT JOIN base ON toString(properties.level_id) = base.lvl AND ${DIFFICULTY} = base.diff${opts.arrayJoin ? `\nARRAY JOIN ${opts.arrayJoin} AS raw_id` : ''}
WHERE ${opts.where}
GROUP BY ${opts.id} HAVING fights >= 5 ORDER BY adj_win_delta_pct DESC`;
const RAW_ID = `trim(BOTH '"' FROM raw_id)`;

const tile = (
  id: string, name: string, category: PostHogTileSpec['category'], description: string, hogql: string
): PostHogTileSpec => {
  const query = hogql.trim();
  return { id, name, category, description, hogql: query, query: { kind: 'DataTableNode', full: true, source: { kind: 'HogQLQuery', query } } };
};

export const POSTHOG_DASHBOARDS: PostHogDashboardSpec[] = [
  {
    id: 'trioevo-executive-pulse',
    name: 'TrioEvo · 1. Executive Pulse & Retention',
    description: 'Daily players, floors played, win, fun and leave rates, retention by install day, and session depth.',
    tags: ['trioevo', 'game-analytics', 'executive'],
    tiles: [
      tile('exec-daily-pulse', 'Daily Players, Floors & Fun Rate (30d)', 'overview', 'Players per day, floors finished, win rate, leave rate and thumbs-up rate.', `
SELECT toDate(timestamp) AS day, uniqExact(distinct_id) AS dau, count() AS fights, ${WIN_PCT}, ${LEFT_PCT}, ${FUN_PCT}
FROM events WHERE ${PLAYED} AND ${LAST_30}
GROUP BY day ORDER BY day DESC`),
      tile('exec-cohort-retention', 'Install Cohort D1 / D3 / D7 / D14 Retention', 'overview', 'Who came back, grouped by the day they first opened the game.', `
SELECT toDate(person.properties.first_seen_date) AS cohort_date, uniqExact(distinct_id) AS cohort_size,
  ${[1, 3, 7, 14].map(d => `round(uniqExactIf(distinct_id, ${i64('days_since_install')} = ${d}) / nullIf(uniqExact(distinct_id), 0) * 100, 1) AS d${d}_pct`).join(',\n  ')}
FROM events WHERE event IN ('app_opened', 'fight_ended') AND ${PROD_ONLY} AND person.properties.first_seen_date IS NOT NULL AND timestamp >= now() - INTERVAL 45 DAY
GROUP BY cohort_date ORDER BY cohort_date DESC`),
      tile('exec-demo', 'Demo: Finished vs Left', 'overview', 'What new players do with the demo they land in from START HERE.', `
SELECT toString(properties.outcome) AS outcome, uniqExact(distinct_id) AS players, round(avg(${f64('duration_ms')}) / 1000, 1) AS avg_sec, round(avg(${f64('mistakes')}), 2) AS avg_mistakes
FROM events WHERE event = 'fight_ended' AND ${PROD_ONLY} AND properties.level_id = 'lab-demo' AND ${LAST_30}
GROUP BY outcome ORDER BY players DESC`),
      tile('exec-session-depth', 'Floors Per Session', 'overview', 'How long people keep playing, by platform.', `
SELECT coalesce(toString(properties.platform), 'unknown') AS platform, uniqExact(toString(properties.$session_id)) AS sessions,
  round(count() / nullIf(uniqExact(toString(properties.$session_id)), 0), 2) AS avg_fights_per_session, ${LEFT_PCT},
  round(median(${f64('median_find_ms')}) / 1000, 2) AS median_find_sec
FROM events WHERE ${PLAYED} AND ${LAST_30}
GROUP BY platform ORDER BY sessions DESC`),
    ],
  },
  {
    id: 'trioevo-campaign-funnel',
    name: 'TrioEvo · 2. The Climb & Churn Walls',
    description: `Floor by floor: who reaches it, who beats it and who stops there, since ${CURRENT_BALANCE_ERA_ID} (v${ALL_VER}+).`,
    tags: ['trioevo', 'game-analytics', 'funnel', 'levels', CURRENT_BALANCE_ERA_ID],
    tiles: [
      tile('funnel-climb', `The Climb, Floor by Floor (v${ALL_VER}+)`, 'funnel', 'Climbs that reached each floor and beat it, for each difficulty.', `
SELECT ${DIFFICULTY} AS difficulty, ${i64('level_order')} AS floor, uniqExact(distinct_id) AS players,
  uniqExact(toString(properties.lab_run_id)) AS climbs_reached, uniqExactIf(toString(properties.lab_run_id), properties.outcome = 'won') AS climbs_beat,
  count() AS attempts, ${WIN_PCT}, ${LEFT_PCT}, ${FUN_PCT}
FROM events WHERE ${CLIMB}
GROUP BY difficulty, floor ORDER BY difficulty ASC, floor ASC`),
      tile('funnel-churn-walls', `Churn Walls & Unused Hints (v${ALL_VER}+)`, 'funnel', 'Floors where people lose, leave, or go down with hints still in hand.', `
SELECT ${DIFFICULTY} AS difficulty, ${i64('level_order')} AS floor, count() AS attempts,
  countIf(properties.outcome = 'lost') AS losses, countIf(properties.outcome = 'left') AS abandons,
  round(countIf(properties.died_with_hints = true) / nullIf(countIf(properties.outcome = 'lost'), 0) * 100, 1) AS died_with_hints_pct,
  round(avg(${f64('foe_hp_pct_left')}) * 100, 1) AS avg_foe_hp_left_pct, round(median(${f64('max_drought_ms')}) / 1000, 1) AS median_drought_sec
FROM events WHERE ${CLIMB}
GROUP BY difficulty, floor HAVING attempts >= 5 ORDER BY losses + abandons DESC`),
      tile('funnel-pacing-and-drought', `Find Time & Board Drought by Floor (v${ALL_VER}+)`, 'funnel', 'How long a Set takes to spot as the climb goes on.', `
SELECT ${i64('level_order')} AS floor, count() AS fights, round(median(${f64('median_find_ms')}) / 1000, 2) AS median_find_sec,
  round(quantileExact(0.9)(${f64('max_drought_ms')}) / 1000, 1) AS p90_drought_sec, round(avg(${f64('mistakes')}), 2) AS avg_mistakes
FROM events WHERE ${CLIMB}
GROUP BY floor ORDER BY floor ASC`),
    ],
  },
  {
    id: 'trioevo-meta-balance',
    name: 'TrioEvo · 3. Weapon, Item, Hero & Evolution Balance',
    description: `Win rate against the average on the same floor and difficulty, since ${CURRENT_BALANCE_ERA_ID}.`,
    tags: ['trioevo', 'game-analytics', 'balance', 'meta', CURRENT_BALANCE_ERA_ID],
    tiles: [
      tile('balance-weapons', `Weapons (v${WEAPON_VER}+)`, 'balance', 'Fights with the weapon in the build, against the floor average.',
        balanceSql({ where: decided(WEAPON_VER), idExpr: RAW_ID, id: 'weapon_id', arrayJoin: list('weapons') })),
      tile('balance-items', `Items (v${ITEM_VER}+)`, 'balance', 'Fights with the item in the build, against the floor average.',
        balanceSql({ where: decided(ITEM_VER), idExpr: RAW_ID, id: 'item_id', arrayJoin: `arrayDistinct(${list('lab_relics')})` })),
      tile('balance-evolutions', `Evolutions (v${EVO_VER}+)`, 'balance', 'Fights with the weapon evolved, against the floor average.',
        balanceSql({ where: decided(EVO_VER), idExpr: RAW_ID, id: 'evolved_weapon_id', arrayJoin: list('lab_evolved_weapons') })),
      tile('balance-fighter-parity', `Heroes (v${FIGHTER_VER}+)`, 'balance', 'Every hero against the floor average.',
        balanceSql({ where: decided(FIGHTER_VER), idExpr: 'toString(properties.fighter)', id: 'fighter' })),
      tile('balance-hp-time-vs-damage', `Foe HP & Fight Length vs Damage (v${ALL_VER}+)`, 'balance', 'Are the foes on each floor the right size for the builds that reach them?', `
SELECT ${DIFFICULTY} AS difficulty, ${i64('level_order')} AS floor, count() AS fights, ${WIN_PCT},
  round(median(${f64('foe_max_hp')}), 0) AS med_foe_hp, round(median(${f64('duration_ms')}) / 1000, 1) AS med_dur_sec,
  round(median(${f64('damage')}), 0) AS med_player_dmg, round(avg(${f64('foe_hp_pct_left')}) * 100, 1) AS avg_foe_hp_left_pct,
  round(median(${f64('dpm')}), 0) AS med_dpm, round(avg(${f64('biggest_hit_share')}) * 100, 1) AS avg_biggest_hit_pct
FROM events WHERE ${CLIMB}
GROUP BY difficulty, floor ORDER BY difficulty ASC, floor ASC`),
    ],
  },
  {
    id: 'trioevo-player-enjoyment',
    name: 'TrioEvo · 4. Player Enjoyment & Sentiment (👍 / 👎)',
    description: 'What makes a floor fun or frustrating: how it ended, close calls, board droughts, and the reasons players tap.',
    tags: ['trioevo', 'game-analytics', 'enjoyment', 'sentiment'],
    tiles: [
      tile('fun-sentiment-drivers', 'Fun by How the Floor Went', 'enjoyment', 'Close calls should be thrilling; long droughts should not happen.', `
SELECT multiIf(
    properties.outcome = 'left', 'Left', properties.outcome = 'lost', 'Defeat',
    lower(coalesce(toString(properties.close_call), 'false')) IN ('true', '1'), 'Close call win',
    ${f64('max_drought_ms')} > 18000, 'Slow win (>18s drought)', 'Clean win'
  ) AS experience, countIf(properties.fun_rating IN ('up', 'down')) AS rated_fights, countIf(properties.fun_rating = 'up') AS thumbs_up, ${FUN_PCT}
FROM events WHERE ${PLAYED} AND ${LAST_30}
GROUP BY experience ORDER BY fun_pct DESC`),
      tile('fun-reason-tags', 'Reasons Players Tap', 'enjoyment', 'The tags chosen with 👍 and 👎.', `
SELECT trim(BOTH '"' FROM tag) AS fun_tag, any(toString(properties.fun_rating)) AS polarity, count() AS count
FROM events ARRAY JOIN ${list('fun_tags')} AS tag
WHERE event IN ('fight_ended', 'fight_rated') AND ${PROD_ONLY} GROUP BY fun_tag ORDER BY count DESC`),
      tile('fun-by-foe', `Foes (v${ALL_VER}+)`, 'enjoyment', 'Foes people find annoying even when they win.', `
SELECT toString(properties.foe) AS foe, count() AS fights, ${WIN_PCT}, ${FUN_PCT}, round(avg(${f64('mistakes')}), 2) AS avg_mistakes
FROM events WHERE ${CLIMB} AND properties.foe IS NOT NULL
GROUP BY foe HAVING fights >= 5 ORDER BY fun_pct ASC`),
    ],
  },
];

export const buildPostHogExportBundle = () => ({
  projectId: POSTHOG_PROJECT_ID,
  generatedAt: new Date().toISOString(),
  balanceEra: {
    currentEraId: CURRENT_BALANCE_ERA_ID, currentEraMinVersion: CURRENT_BALANCE_ERA.minVersion,
    minVersion: ALL_VER, weaponsMinVersion: WEAPON_VER, itemsMinVersion: ITEM_VER, evolutionsMinVersion: EVO_VER, fightersMinVersion: FIGHTER_VER,
  },
  eventSchema: { coreEvents: ['app_opened', 'fight_ended'], rareRetrospectiveEvent: 'fight_rated', oneEventPerGameRule: true },
  dashboards: POSTHOG_DASHBOARDS,
});
