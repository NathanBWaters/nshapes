/**
 * Lightweight PostHog HogQL balance & calibration event fetcher + shared CLI helpers.
 * Uses keyset pagination on `(timestamp, uuid)` and HogQL-safe casts (`toIntOrZero`/`toIntOrNull`).
 */
import * as fs from 'fs';
import * as path from 'path';
import { POSTHOG_PROJECT_ID } from '../../src/analytics/config';
import { CURRENT_BALANCE_ERA, getEraById, getMinValidVersion, type FightModeFilter } from '../../src/analytics/balanceEras';
import { buildHogqlVersionClause } from '../../src/analytics/posthogRules';
import { loadLocalEnv } from './loadEnv';

export { loadLocalEnv } from './loadEnv';

interface BaseFetchOptions {
  apiKey?: string;
  minVersion?: string;
  includeDev?: boolean;
  mode?: FightModeFilter | 'all';
  maxRows?: number;
  apiHost?: string;
  projectId?: number;
  pageSize?: number;
}

export interface FetchBalanceEventsOptions extends BaseFetchOptions {
  includeRecording?: boolean;
  includeSave?: boolean;
}
export type FetchCalibrationEventsOptions = BaseFetchOptions;

const DEFAULT_API_HOST = 'https://us.posthog.com';
const strCol = (p: string, a = p) => `toString(properties.${p}) AS ${a}`;
const castCol = (fn: string) => (p: string) => `${fn}(toString(properties.${p})) AS ${p}`;
const boolCol = (p: string) => `lower(coalesce(toString(properties.${p}), 'false')) IN ('true', '1') AS ${p}`;
const jsonCol = (fallback: '[]' | '{}') => (p: string) => `coalesce(toString(properties.${p}), '${fallback}') AS ${p}`;

const STR_PROPS = [
  'fight_id', 'app_version', 'balance_era', 'env', 'platform', 'player_code',
  'journey_stage', 'level_id', 'level_name', 'difficulty', 'spire_node_kind',
  'spire_scaling_passive', 'fighter', 'foe', 'outcome', 'end_reason', 'fun_rating',
];
const INT0_PROPS = ['level_order', 'world', 'spire_extra_evo_duration_ms', 'spire_extra_evo_charge_bonus', 'stars', 'sets', 'mistakes', 'helped_sets', 'hints_used', 'evolutions'];
const INTN_PROPS = ['spire_act', 'spire_floor', 'spire_ascension', 'spire_starting_hearts', 'spire_starting_hints', 'spire_board_size', 'spire_timer_sec', 'parries', 'perfect_parries', 'hearts_left', 'max_hearts'];
const FLT0_PROPS = ['duration_ms', 'damage', 'dpm', 'biggest_hit', 'triggered_damage', 'triggered_damage_share', 'biggest_hit_share', 'max_drought_ms'];
const FLTN_PROPS = ['peak_base_damage', 'synergy_score_total', 'foe_hp_left', 'foe_max_hp', 'foe_hp_pct_left', 'median_find_ms'];
const BOOL_PROPS = ['boss', 'practice', 'close_call', 'died_with_hints'];
const ARRAY_PROPS = ['weapons', 'weapons_offered', 'weapons_picked', 'weapons_bought', 'evolutions_forged', 'fun_tags'];
const OBJECT_PROPS = ['equipped_evolutions', 'weapon_evos_triggered', 'spire_weapon_levels', 'spire_summit_scaling'];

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
  ...ARRAY_PROPS.map(jsonCol('[]')),
  ...OBJECT_PROPS.map(jsonCol('{}')),
  `toIntOrZero(coalesce(toString(properties.cauldronWager), toString(properties.cauldron_wager), '0')) AS cauldronWager`,
  `lower(coalesce(toString(properties.tailwindActive), toString(properties.tailwind_active), 'false')) IN ('true', '1') AS tailwindActive`,
].join(',\n  ');

const ARRAY_COLUMNS = new Set(ARRAY_PROPS);
const OBJECT_COLUMNS = new Set(OBJECT_PROPS);
const BOOLEAN_COLUMNS = new Set([...BOOL_PROPS, 'tailwindActive']);
const NULLABLE_STRING_COLUMNS = new Set(['fun_rating', 'end_reason', 'difficulty', 'spire_node_kind', 'spire_scaling_passive']);
const escapeSql = (s: string): string => s.replace(/\\/g, '\\\\').replace(/'/g, "''");

const tryJson = (raw: string, fallback: unknown): unknown => {
  try { return JSON.parse(raw); } catch { return fallback; }
};

export const parseRowToEvent = (columns: string[], row: unknown[]): Record<string, unknown> => {
  const flat: Record<string, unknown> = {};
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    let val = row[i];
    if (ARRAY_COLUMNS.has(col) && typeof val === 'string') val = tryJson(val, []);
    else if (OBJECT_COLUMNS.has(col)) {
      const parsed = typeof val === 'string' ? tryJson(val, {}) : val;
      val = parsed && typeof parsed === 'object' ? parsed : {};
    } else if (BOOLEAN_COLUMNS.has(col)) {
      val = val === true || val === 1 || (typeof val === 'string' && /^(?:true|1)$/i.test(val));
    } else if (col === 'recording' || col === 'save') {
      val = typeof val === 'string' && val.trim().startsWith('{') ? tryJson(val, null) : (val === '' || val === 'null' ? null : val);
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
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`PostHog HogQL query failed (${res.status}): ${text.slice(0, 400)}`);
  const parsed = JSON.parse(text) as { columns?: string[]; results?: unknown[][] };
  return { columns: parsed.columns ?? [], results: parsed.results ?? [] };
}

function resolvePostHogCtx(opts: BaseFetchOptions, defaultMax: number, defaultPage: number) {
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

export async function fetchBalanceEventsFromPostHog(opts: FetchBalanceEventsOptions = {}): Promise<Record<string, unknown>[]> {
  const heavy = Boolean(opts.includeRecording || opts.includeSave);
  const ctx = resolvePostHogCtx(opts, 10_000, heavy ? 35 : 500);
  const pageSize = heavy ? Math.min(ctx.pageSize, 35) : ctx.pageSize;
  const minVersion = opts.minVersion ?? getMinValidVersion('all', undefined, ctx.mode === 'all' ? undefined : ctx.mode);
  const whereParts = [`event IN ('fight_ended', 'fight_rated')`, buildHogqlVersionClause(minVersion)];
  if (!opts.includeDev) whereParts.push(`coalesce(toString(properties.env), '') = 'prod'`);
  if (ctx.mode !== 'all') whereParts.push(`(event = 'fight_rated' OR coalesce(toString(properties.mode), 'adventure') = '${ctx.mode}')`);
  const extra = [opts.includeRecording && 'toString(properties.recording) AS recording', opts.includeSave && 'toString(properties.save) AS save'].filter(Boolean) as string[];
  const selectColumns = extra.length ? `${BALANCE_SELECT_COLUMNS},\n  ${extra.join(',\n  ')}` : BALANCE_SELECT_COLUMNS;
  return fetchPaginatedHogqlEvents({ ...ctx, pageSize, selectColumns, whereParts });
}

export async function fetchHumanCalibrationEventsFromPostHog(opts: FetchCalibrationEventsOptions = {}): Promise<Record<string, unknown>[]> {
  const ctx = resolvePostHogCtx(opts, 500, 200);
  const whereParts = [`event = 'fight_ended'`];
  if (!opts.includeDev) whereParts.push(`coalesce(toString(properties.env), '') = 'prod'`);
  if (opts.minVersion) whereParts.push(buildHogqlVersionClause(opts.minVersion));
  if (ctx.mode !== 'all') whereParts.push(`coalesce(toString(properties.mode), 'adventure') = '${ctx.mode}'`);
  return fetchPaginatedHogqlEvents({ ...ctx, selectColumns: `${BALANCE_SELECT_COLUMNS},\n  toString(properties.recording) AS recording`, whereParts });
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
