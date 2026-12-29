/**
 * Summit Peak Game ID Resolver & Deterministic Replay Inspector (`scripts/lib/fetchGameById.ts`).
 *
 * Resolves any PostHog Summit Peak `fight_id`, PostHog event `uuid`, `lab_run_id`, or URL containing
 * `?fightId=` / `?gameId=` into a structured game dossier, and automatically executes pure-Node
 * deterministic replay (`replayLabFight`) whenever `lab_fight_recording` is attached.
 *
 * Security guardrail: reads `POSTHOG_PERSONAL_API_KEY` from environment / `.env.local` via `loadLocalEnv()`
 * and NEVER prints, logs, or returns API keys or credentials.
 */
import { POSTHOG_PROJECT_ID } from '../../src/analytics/config';
import {
  deserializeLabRecording,
  replayLabFight,
  type LabFightRecording,
  type LabReplayResult,
} from '../../src/lab/replay';
import { loadLocalEnv, runHogql } from './posthogFetch';

const DEFAULT_POSTHOG_HOST = 'https://us.posthog.com';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LAB_FIGHT_ID_RE = /^lab-[a-zA-Z0-9_-]+-f\d+-\d+$/;
const LAB_RUN_ID_RE = /^lab-[a-zA-Z0-9_-]+$/;
const NUMERIC_FIGHT_ID_RE = /^\d{10,16}-\d{1,12}$/;

export type ClassifiedLabGameId =
  | { kind: 'fight_id'; id: string }
  | { kind: 'posthog_uuid'; id: string }
  | { kind: 'lab_run_id'; id: string };

/** Classify a pasted Summit Peak Game ID (`fight_id`, `lab_run_id`, PostHog UUID, or share URL). */
export function classifyLabGameId(rawInput: string): ClassifiedLabGameId | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const unprefixed = trimmed.replace(/^(?:game|fight|run|id)\s*:\s*/i, '').replace(/^#/, '').trim();
  if (!unprefixed) return null;

  try {
    const sp = new URL(trimmed).searchParams;
    const fightParam = (sp.get('fightId') ?? sp.get('gameId'))?.trim();
    if (fightParam) return classifyLabGameId(fightParam);
    const runParam = sp.get('runId')?.trim();
    if (runParam && LAB_RUN_ID_RE.test(runParam)) return { kind: 'lab_run_id', id: runParam };
  } catch { /* not a URL */ }

  if (UUID_RE.test(unprefixed)) return { kind: 'posthog_uuid', id: unprefixed.toLowerCase() };
  if (LAB_FIGHT_ID_RE.test(unprefixed) || NUMERIC_FIGHT_ID_RE.test(unprefixed)) {
    return { kind: 'fight_id', id: unprefixed };
  }
  if (LAB_RUN_ID_RE.test(unprefixed)) return { kind: 'lab_run_id', id: unprefixed };
  // Generic fallback for custom fight_id strings (e.g. `peak-ABCD-f3-17967...` or test IDs)
  if (/^[A-Za-z0-9][A-Za-z0-9_-]{4,120}$/.test(unprefixed)) {
    return { kind: 'fight_id', id: unprefixed };
  }
  return null;
}

const asStr = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const asNum = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const asBool = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' && /^(?:true|1)$/i.test(v.trim()));
const asStrArray = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  if (typeof v === 'string' && v.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(v);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch { return []; }
  }
  return [];
};

export interface LabGameInspection {
  uuid: string | null;
  timestamp: string | null;
  fightId: string;
  runId: string | null;
  appVersion: string | null;
  mode: string;
  hero: string;
  difficulty: string;
  floor: number;
  foe: string;
  outcome: string;
  endReason: string | null;
  seed: number | null;
  durationMs: number;
  damage: number;
  dpm: number;
  biggestHit: number;
  sets: number;
  mistakes: number;
  hintsUsed: number;
  heartsLeft: number | null;
  maxHearts: number | null;
  foeHpLeft: number | null;
  foeMaxHp: number | null;
  boardSize: number | null;
  activeTraits: string[];
  isCoop: boolean;
  coopPartySize: number;
  weapons: string[];
  evolvedWeapons: string[];
  relics: string[];
  topChainSources: string[];
  funRating: string | null;
  funTags: string[];
  hasRecording: boolean;
  recording: LabFightRecording | null;
  replay: LabReplayResult | null;
  rawProperties: Record<string, unknown>;
}

/**
 * Extract a structured Summit Peak game summary from a PostHog `fight_ended` event object,
 * and run pure-Node deterministic `replayLabFight` automatically whenever `lab_fight_recording` is present.
 */
export function inspectLabGameEvent(event: {
  uuid?: unknown;
  timestamp?: unknown;
  properties?: Record<string, unknown>;
}): LabGameInspection {
  const p = event.properties ?? {};
  const fightId = asStr(p.fight_id) ?? asStr(event.uuid) ?? 'unknown';
  const rawRec = p.lab_fight_recording ?? p.recording;
  const recording = rawRec ? deserializeLabRecording(rawRec) : null;
  const replay = recording ? replayLabFight(recording) : null;
  const activeTraitsRaw = asStr(p.lab_active_traits);

  return {
    uuid: asStr(event.uuid),
    timestamp: asStr(event.timestamp),
    fightId,
    runId: asStr(p.lab_run_id),
    appVersion: asStr(p.app_version),
    mode: asStr(p.mode) ?? 'lab',
    hero: asStr(p.fighter) ?? 'unknown',
    difficulty: asStr(p.lab_difficulty) ?? 'standard',
    floor: asNum(p.lab_floor) ?? asNum(p.level_order) ?? 1,
    foe: asStr(p.foe) ?? asStr(p.level_name) ?? 'unknown',
    outcome: asStr(p.outcome) ?? 'unknown',
    endReason: asStr(p.end_reason),
    seed: asNum(p.seed),
    durationMs: asNum(p.duration_ms) ?? 0,
    damage: asNum(p.damage) ?? 0,
    dpm: asNum(p.dpm) ?? 0,
    biggestHit: asNum(p.biggest_hit) ?? asNum(p.lab_biggest_chain_damage) ?? 0,
    sets: asNum(p.sets) ?? 0,
    mistakes: asNum(p.mistakes) ?? 0,
    hintsUsed: asNum(p.hints_used) ?? 0,
    heartsLeft: asNum(p.hearts_left),
    maxHearts: asNum(p.max_hearts),
    foeHpLeft: asNum(p.foe_hp_left),
    foeMaxHp: asNum(p.foe_max_hp),
    boardSize: asNum(p.lab_board_size),
    activeTraits: activeTraitsRaw ? activeTraitsRaw.split(',').map(s => s.trim()).filter(Boolean) : [],
    isCoop: asBool(p.lab_is_coop),
    coopPartySize: asNum(p.lab_coop_party_size) ?? 1,
    weapons: asStrArray(p.weapons),
    evolvedWeapons: asStrArray(p.lab_evolved_weapons ?? p.evolutions),
    relics: asStrArray(p.lab_relics),
    topChainSources: asStrArray(p.lab_top_chain_sources),
    funRating: asStr(p.fun_rating),
    funTags: asStrArray(p.fun_tags),
    hasRecording: Boolean(recording),
    recording,
    replay,
    rawProperties: p,
  };
}

export interface FetchGameByIdOptions {
  posthogApiKey?: string;
  posthogHost?: string;
  posthogProjectId?: number;
  fetchImpl?: typeof fetch;
}

export interface FetchedLabGameResult {
  source: 'posthog';
  id: string;
  kind: ClassifiedLabGameId['kind'];
  inspection: LabGameInspection;
}

const sanitizeSqlToken = (id: string): string => id.replace(/[^a-zA-Z0-9_-]/g, '');

/** Query PostHog HogQL for a Summit Peak `fight_ended` event by `fight_id`, `uuid`, or `lab_run_id`. */
export async function fetchLabGameFromPostHog(
  id: string,
  kind: ClassifiedLabGameId['kind'],
  options: FetchGameByIdOptions = {}
): Promise<FetchedLabGameResult> {
  loadLocalEnv();
  const apiKey = options.posthogApiKey?.trim() || process.env.POSTHOG_PERSONAL_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error(
      `Missing POSTHOG_PERSONAL_API_KEY in environment / .env.local. Set a PostHog Personal API Key (scope: query:read) to inspect Game ID "${id}".`
    );
  }
  const host = (options.posthogHost ?? process.env.POSTHOG_API_HOST ?? DEFAULT_POSTHOG_HOST).replace(/\/+$/, '');
  const projectId = options.posthogProjectId ?? POSTHOG_PROJECT_ID;
  const safeId = sanitizeSqlToken(id);

  const where =
    kind === 'posthog_uuid'
      ? `toString(uuid) = '${safeId}'`
      : kind === 'lab_run_id'
        ? `toString(properties.lab_run_id) = '${safeId}'`
        : `toString(properties.fight_id) = '${safeId}'`;

  const sql = `SELECT toString(uuid) AS uuid, toString(timestamp) AS ts, properties FROM events WHERE event = 'fight_ended' AND ${where} ORDER BY length(coalesce(toString(properties.lab_fight_recording), '')) DESC, timestamp DESC LIMIT 1`;

  let results: unknown[][];
  try {
    ({ results } = await runHogql(host, projectId, apiKey, sql, options.fetchImpl ?? globalThis.fetch));
  } catch (err) {
    throw new Error(`PostHog lookup failed for "${id}": ${err instanceof Error ? err.message : String(err)}`);
  }

  const row = results[0];
  if (!row || row.length < 3) {
    throw new Error(
      `Game ID "${id}" was not found in PostHog yet. (If the fight just finished, wait a few seconds for event ingestion and retry.)`
    );
  }

  const rawProps =
    typeof row[2] === 'string'
      ? (JSON.parse(row[2]) as Record<string, unknown>)
      : ((row[2] ?? {}) as Record<string, unknown>);

  const inspection = inspectLabGameEvent({
    uuid: String(row[0] ?? ''),
    timestamp: String(row[1] ?? ''),
    properties: rawProps,
  });

  return { source: 'posthog', id, kind, inspection };
}

/** Resolve any pasted Summit Peak Game ID, Run ID, PostHog UUID, or share URL from PostHog. */
export async function fetchGameById(
  rawInput: string,
  options: FetchGameByIdOptions = {}
): Promise<FetchedLabGameResult> {
  const classified = classifyLabGameId(rawInput);
  if (!classified) {
    throw new Error(
      `Unrecognized Summit Peak Game ID "${rawInput}". Expected a fight_id (e.g. lab-90993-panda_three_slot-f4-...), lab_run_id, or PostHog UUID.`
    );
  }
  return fetchLabGameFromPostHog(classified.id, classified.kind, options);
}
