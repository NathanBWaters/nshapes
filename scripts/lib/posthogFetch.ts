/**
 * Lightweight PostHog HogQL balance fight fetcher + shared CLI helpers.
 * Uses keyset pagination on `(timestamp, uuid)` and HogQL-safe casts (`toIntOrZero`/`toIntOrNull`).
 */
import * as fs from 'fs';
import * as path from 'path';
import { POSTHOG_PROJECT_ID } from '../../src/analytics/config';
import { CURRENT_BALANCE_ERA, getEraById, getMinValidVersion, type FightModeFilter } from '../../src/analytics/balanceEras';
import { buildHogqlVersionClause } from '../../src/analytics/posthogRules';
import { loadLocalEnv } from './loadEnv';

export { loadLocalEnv } from './loadEnv';

export interface FetchBalanceEventsOptions {
  apiKey?: string;
  minVersion?: string;
  includeDev?: boolean;
  mode?: FightModeFilter | 'all';
  maxRows?: number;
  apiHost?: string;
  projectId?: number;
  pageSize?: number;
  /** How far back to look. */
  days?: number;
}

const DEFAULT_API_HOST = 'https://us.posthog.com';
const strCol = (p: string, a = p) => `toString(properties.${p}) AS ${a}`;
const castCol = (fn: string) => (p: string) => `${fn}(toString(properties.${p})) AS ${p}`;
const boolCol = (p: string) => `lower(coalesce(toString(properties.${p}), 'false')) IN ('true', '1') AS ${p}`;
const jsonCol = (p: string) => `coalesce(toString(properties.${p}), '[]') AS ${p}`;
const jsonObjCol = (p: string) => `coalesce(toString(properties.${p}), '{}') AS ${p}`;

const STR_PROPS = [
  'fight_id', 'app_version', 'balance_era', 'env', 'platform', 'player_code', 'journey_stage', 'level_id', 'level_name',
  'fighter', 'foe', 'outcome', 'end_reason', 'fun_rating', 'lab_run_id', 'lab_difficulty', 'lab_biome', 'lab_active_traits',
  'lab_primary_archetype', 'lab_chest_picked_item',
];
const INT0_PROPS = [
  'level_order', 'world', 'stars', 'sets', 'mistakes', 'hints_used', 'coins', 'lab_floor', 'lab_floor_attempt', 'lab_relic_count', 'lab_unlocked_items',
  'lab_coop_party_size', 'lab_longest_chain_steps', 'lab_crits', 'lab_heals', 'lab_luck', 'lab_board_size', 'lab_shop_buys', 'lab_shop_rerolls',
  'lab_shop_whiff_shops', 'lab_retries_used', 'lab_coins_earned_total',
];
const INTN_PROPS = ['hearts_left', 'max_hearts', 'seed'];
const FLT0_PROPS = ['duration_ms', 'damage', 'dpm', 'biggest_hit', 'biggest_hit_share', 'max_drought_ms'];
const FLTN_PROPS = [
  'foe_hp_left', 'foe_max_hp', 'foe_hp_pct_left', 'median_find_ms',
  'lab_shop_arch_offer_rate', 'lab_coop_dmg_share', 'lab_clock_left_share', 'lab_clock_ms',
];
const BOOL_PROPS = ['boss', 'practice', 'close_call', 'died_with_hints', 'lab_is_coop', 'lab_is_elite', 'lab_is_endless', 'lab_is_first_run', 'lab_chest_skipped'];
const ARRAY_PROPS = [
  'weapons', 'evolutions', 'lab_relics', 'lab_evolved_weapons', 'lab_top_chain_sources', 'fun_tags',
  'lab_evolved_branch_list', 'lab_unions_forged', 'lab_active_dares', 'lab_unlocked_item_ids',
  'lab_shop_offered_items', 'lab_shop_offered_affordable', 'lab_shop_bought_items',
  'lab_shop_skipped_items', 'lab_shop_skipped_affordable', 'lab_shop_locked_items',
  'lab_chest_offered_items',
];
const OBJECT_PROPS = [
  'lab_shop_offers', 'lab_shop_funnel', 'lab_shop_log', 'lab_post_shop_log',
  'lab_evolved_branches', 'lab_source_damage', 'lab_archetype_shares', 'lab_deck_mods', 'lab_coop_context',
];

export const BALANCE_SELECT_COLUMNS = [
  'toString(uuid) AS uuid', 'event', 'distinct_id', 'toString(timestamp) AS timestamp',
  strCol('$session_id', 'session_id'),
  `coalesce(toString(properties.mode), 'adventure') AS mode`,
  ...STR_PROPS.map(p => strCol(p)),
  ...INT0_PROPS.map(castCol('toIntOrZero')),
  ...INTN_PROPS.map(castCol('toIntOrNull')),
  ...FLT0_PROPS.map(castCol('toFloat64OrZero')),
  ...FLTN_PROPS.map(castCol('toFloat64OrNull')),
  ...BOOL_PROPS.map(boolCol),
  ...ARRAY_PROPS.map(jsonCol),
  ...OBJECT_PROPS.map(jsonObjCol),
].join(',\n  ');

const ARRAY_COLUMNS = new Set(ARRAY_PROPS);
const OBJECT_COLUMNS = new Set(OBJECT_PROPS);
const BOOLEAN_COLUMNS = new Set(BOOL_PROPS);
const NULLABLE_STRING_COLUMNS = new Set(['fun_rating', 'end_reason', 'lab_chest_picked_item']);
const escapeSql = (s: string): string => s.replace(/\\/g, '\\\\').replace(/'/g, "''");

const tryJson = (raw: string, fallback: unknown): unknown => {
  try { return JSON.parse(raw); } catch { return fallback; }
};

export const parseRowToEvent = (columns: string[], row: unknown[]): Record<string, unknown> => {
  const flat: Record<string, unknown> = {};
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    let val = row[i];
    if (ARRAY_COLUMNS.has(col)) {
      if (typeof val === 'string') {
        const parsed = tryJson(val, []);
        val = Array.isArray(parsed) ? parsed : [];
      } else if (!Array.isArray(val)) {
        val = [];
      }
    } else if (OBJECT_COLUMNS.has(col)) {
      if (typeof val === 'string') {
        const parsed = tryJson(val, {});
        val = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } else if (!val || typeof val !== 'object' || Array.isArray(val)) {
        val = {};
      }
    } else if (BOOLEAN_COLUMNS.has(col)) {
      val = val === true || val === 1 || (typeof val === 'string' && /^(?:true|1)$/i.test(val));
    } else if (NULLABLE_STRING_COLUMNS.has(col) && (val === '' || val === 'null')) val = null;
    flat[col] = val;
  }
  const { uuid, event, distinct_id, timestamp, session_id, ...rest } = flat;
  return { uuid, event, distinct_id, timestamp, properties: { ...rest, $session_id: session_id || undefined } };
};

export async function runHogql(
  apiHost: string, projectId: number, apiKey: string, query: string, fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ columns: string[]; results: unknown[][] }> {
  const res = await fetchImpl(`${apiHost.replace(/\/+$/, '')}/api/projects/${projectId}/query/`, {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`PostHog HogQL query failed (${res.status}): ${text.slice(0, 400)}`);
  const parsed = JSON.parse(text) as { columns?: string[]; results?: unknown[][] };
  return { columns: parsed.columns ?? [], results: parsed.results ?? [] };
}

function resolvePostHogCtx(opts: FetchBalanceEventsOptions, defaultMax: number, defaultPage: number) {
  loadLocalEnv();
  const apiKey = opts.apiKey?.trim() || process.env.POSTHOG_PERSONAL_API_KEY?.trim() || '';
  if (!apiKey) throw new Error('Missing POSTHOG_PERSONAL_API_KEY. Save a Personal API Key (phx_..., scope: query:read) in .env.local or pass via environment.');
  const maxRows = Math.max(1, opts.maxRows ?? defaultMax);
  return {
    apiKey,
    apiHost: opts.apiHost || process.env.POSTHOG_API_HOST || DEFAULT_API_HOST,
    projectId: opts.projectId ?? POSTHOG_PROJECT_ID,
    maxRows,
    pageSize: Math.max(1, Math.min(opts.pageSize ?? defaultPage, maxRows)),
    mode: opts.mode ?? 'all',
  };
}

async function fetchPaginatedHogqlEvents(params: {
  apiKey: string; apiHost: string; projectId: number; selectColumns: string; whereParts: string[]; maxRows: number; pageSize: number;
}): Promise<Record<string, unknown>[]> {
  const { apiKey, apiHost, projectId, selectColumns, whereParts, maxRows, pageSize } = params;
  const collected: Record<string, unknown>[] = [];
  let cursorTs: string | null = null, cursorUuid: string | null = null;

  while (collected.length < maxRows) {
    const limit = Math.min(pageSize, maxRows - collected.length);
    const pageWhere = cursorTs && cursorUuid
      ? [...whereParts, `(toString(timestamp) < '${escapeSql(cursorTs)}' OR (toString(timestamp) = '${escapeSql(cursorTs)}' AND toString(uuid) < '${escapeSql(cursorUuid)}'))`]
      : whereParts;
    const sql = `SELECT\n  ${selectColumns}\nFROM events\nWHERE ${pageWhere.join('\n  AND ')}\nORDER BY timestamp DESC, uuid DESC\nLIMIT ${limit}`;
    const { columns, results } = await runHogql(apiHost, projectId, apiKey, sql);
    if (!results.length) break;

    const tsIdx = columns.indexOf('timestamp'), uuidIdx = columns.indexOf('uuid');
    for (const row of results) collected.push(parseRowToEvent(columns, row));
    const last = results[results.length - 1];
    const nextTs = tsIdx >= 0 && last[tsIdx] != null ? String(last[tsIdx]) : null;
    const nextUuid = uuidIdx >= 0 && last[uuidIdx] != null ? String(last[uuidIdx]) : null;
    if (results.length < limit || !nextTs || !nextUuid || (nextTs === cursorTs && nextUuid === cursorUuid)) break;
    cursorTs = nextTs;
    cursorUuid = nextUuid;
  }
  return collected;
}

const DAY_MS = 86_400_000;
const WINDOW_DAYS = 2;

/**
 * `[from, to)` pairs, newest first, that cover the last `days` days. A query without dates makes PostHog read every
 * event there ever was, which it gives up on (504); two days at a time come back in seconds.
 */
export const queryWindows = (days: number, now = Date.now()): { from: string; to: string }[] => {
  const end = Math.ceil(now / DAY_MS) * DAY_MS;
  const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  const out: { from: string; to: string }[] = [];
  for (let back = 0; back < days; back += WINDOW_DAYS) {
    out.push({
      from: stamp(end - Math.min(days, back + WINDOW_DAYS) * DAY_MS),
      to: stamp(end - back * DAY_MS),
    });
  }
  return out;
};

export async function fetchBalanceEventsFromPostHog(opts: FetchBalanceEventsOptions = {}): Promise<Record<string, unknown>[]> {
  const ctx = resolvePostHogCtx(opts, 10_000, 500);
  const minVersion = opts.minVersion ?? getMinValidVersion('all', undefined, ctx.mode === 'all' ? undefined : ctx.mode);
  const whereParts = [`event IN ('fight_ended', 'fight_rated')`, buildHogqlVersionClause(minVersion)];
  if (!opts.includeDev) whereParts.push(`coalesce(toString(properties.env), '') = 'prod'`);
  if (ctx.mode !== 'all') whereParts.push(`(event = 'fight_rated' OR coalesce(toString(properties.mode), 'adventure') = '${ctx.mode}')`);
  const windows = queryWindows(opts.days ?? 45);
  const found: Record<string, unknown>[][] = windows.map(() => []);
  let next = 0;
  await Promise.all(
    [0, 1, 2].map(async () => {
      while (next < windows.length) {
        const at = next++;
        const { from, to } = windows[at];
        // `events.` matters: the select list has its own `timestamp`, which is text.
        const dates = [`events.timestamp >= toDateTime('${from}')`, `events.timestamp < toDateTime('${to}')`];
        found[at] = await fetchPaginatedHogqlEvents({ ...ctx, selectColumns: BALANCE_SELECT_COLUMNS, whereParts: [...dates, ...whereParts] });
      }
    })
  );
  return found.flat().slice(0, ctx.maxRows);
}

// ─── Shared CLI utilities for PostHog, Balance & Analytics scripts ──────────

export function parseCliFlags(argv: readonly string[]): Record<string, string | boolean> {
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h') { flags.help = true; continue; }
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2), eq = key.indexOf('=');
    if (eq >= 0) { flags[key.slice(0, eq)] = key.slice(eq + 1); continue; }
    const next = argv[i + 1];
    if (next && !next.startsWith('-')) { flags[key] = next; i += 1; } else flags[key] = true;
  }
  return flags;
}

export function resolveEraMinVersion(era: string | undefined, mode?: FightModeFilter | 'all'): string {
  if (era === 'all') return '0.1.119';
  if (!era || era === 'current') return getMinValidVersion('all', undefined, mode === 'all' ? undefined : mode);
  return getEraById(era)?.minVersion ?? CURRENT_BALANCE_ERA.minVersion;
}

/** Parses PostHog JSON arrays, `{ results|events|rows }`, HogQL `{ columns, results: [[...]] }`, or NDJSON. */
export function parsePostHogFile(filePath: string): Record<string, unknown>[] {
  const raw = fs.readFileSync(path.resolve(filePath), 'utf8').trim();
  if (!raw) return [];
  const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter(isObj);
    if (isObj(parsed)) {
      if (Array.isArray(parsed.columns) && Array.isArray(parsed.results) && Array.isArray(parsed.results[0])) {
        const cols = parsed.columns as string[];
        return (parsed.results as unknown[][]).map(row =>
          Object.fromEntries(cols.map((c, i) => [c, typeof row[i] === 'string' && /^[[{]/.test(row[i] as string) ? tryJson(row[i] as string, row[i]) : row[i]])),
        );
      }
      const list = parsed.results ?? parsed.events ?? parsed.rows;
      return Array.isArray(list) ? list.filter(isObj) : [parsed];
    }
  } catch { /* fallback to NDJSON */ }
  return raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => JSON.parse(l) as unknown).filter(isObj);
}

export function mdTable(headers: readonly string[], align: readonly ('l' | 'r')[], rows: readonly (readonly (string | number)[])[]): string[] {
  return [
    `| ${headers.join(' | ')} |`,
    `|${align.map(a => (a === 'r' ? '---:' : '---')).join('|')}|`,
    ...rows.map(r => `| ${r.join(' | ')} |`),
  ];
}
