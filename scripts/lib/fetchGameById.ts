/**
 * Summit Peak Game & Full-Run Resolver + Deterministic Replay Inspector (`scripts/lib/fetchGameById.ts`).
 *
 * Resolves any PostHog Summit Peak `fight_id`, PostHog event `uuid`, `lab_run_id`, or URL containing
 * `?fightId=` / `?gameId=` / `?runId=` into either:
 *  - A single-floor `LabGameInspection` (with preceding Shop, post-fight Shop, and optional replay)
 *  - A full end-to-end `LabRunDossier` covering every floor, retry, Treasure Chest, Shop roll,
 *    affordability check, purchase, lock, reroll, heal, fusion, evolution, and abandon-in-shop event!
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
import {
  buildLabRunReplayInputFromEvents,
  replayLabRun,
  type LabRunReplayResult,
} from '../../src/lab/runReplay';
import type { LabShopVisitLog } from '../../src/lab/types';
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
const asObj = (v: unknown): Record<string, unknown> | null => {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v === 'string' && v.trim().startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(v);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch { return null; }
  }
  return null;
};
const asStrRecord = (v: unknown): Record<string, string> => {
  const obj = asObj(v);
  if (!obj) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(obj)) {
    if (typeof val === 'string') out[k] = val;
  }
  return out;
};
const asNumRecord = (v: unknown): Record<string, number> | null => {
  const obj = asObj(v);
  if (!obj || Object.keys(obj).length === 0) return null;
  const out: Record<string, number> = {};
  for (const [k, val] of Object.entries(obj)) {
    const n = asNum(val);
    if (n !== null) out[k] = n;
  }
  return Object.keys(out).length > 0 ? out : null;
};
export const parseShopVisitLog = (v: unknown): LabShopVisitLog | null => {
  const obj = asObj(v);
  if (!obj || typeof obj.forFloor !== 'number' || !Array.isArray(obj.rolls)) return null;
  return obj as unknown as LabShopVisitLog;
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
  floorAttempt: number;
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
  coins: number | null;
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
  evolvedBranches: Record<string, string>;
  unionsForged: string[];
  relics: string[];
  activeDares: string[];
  unlockedItemIds: string[];
  isFirstRun: boolean;
  topChainSources: string[];
  shopLog: LabShopVisitLog | null;
  postShopLog: LabShopVisitLog | null;
  shopOffersLegacy: { lastShop: string[]; lastChest: string[]; offeredRunItems: string[] } | null;
  shopFunnel: Record<string, number> | null;
  funRating: string | null;
  funTags: string[];
  hasRecording: boolean;
  recording: LabFightRecording | null;
  replay: LabReplayResult | null;
  rawProperties: Record<string, unknown>;
}

export interface LabRunDossier {
  runId: string;
  hero: string;
  difficulty: string;
  seed: number | null;
  appVersion: string | null;
  isCoop: boolean;
  coopPartySize: number;
  highestFloor: number;
  finalOutcome: string;
  totalRetries: number;
  abandonedInShop: boolean;
  unlockedItemIds: string[];
  isFirstRun: boolean;
  floors: LabGameInspection[];
  shopVisits: LabShopVisitLog[];
  runReplay: LabRunReplayResult | null;
}

export interface InspectLabGameOptions {
  /** Set false to skip running deterministic `replayLabFight` (faster when inspecting whole runs). */
  runReplay?: boolean;
  /** Set true to deterministically replay the entire run from Floor 1 seed (`replayLabRun`). */
  replayFromScratch?: boolean;
}

/**
 * Extract a structured Summit Peak game summary from a PostHog `fight_ended` event object,
 * and run pure-Node deterministic `replayLabFight` automatically whenever `lab_fight_recording` is present.
 */
export function inspectLabGameEvent(
  event: {
    uuid?: unknown;
    timestamp?: unknown;
    properties?: Record<string, unknown>;
  },
  opts: InspectLabGameOptions = {}
): LabGameInspection {
  const p = event.properties ?? {};
  const fightId = asStr(p.fight_id) ?? asStr(event.uuid) ?? 'unknown';
  const rawRec = p.lab_fight_recording ?? p.recording;
  const recording = rawRec ? deserializeLabRecording(rawRec) : null;
  const replay = recording && opts.runReplay !== false ? replayLabFight(recording) : null;
  const activeTraitsRaw = asStr(p.lab_active_traits);
  const rawShopOffers = asObj(p.lab_shop_offers);
  const shopOffersLegacy = rawShopOffers
    ? {
        lastShop: asStrArray(rawShopOffers.lastShop),
        lastChest: asStrArray(rawShopOffers.lastChest),
        offeredRunItems: asStrArray(rawShopOffers.offeredRunItems),
      }
    : null;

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
    floorAttempt: Math.max(1, Math.round(asNum(p.lab_floor_attempt) ?? 1)),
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
    coins: asNum(p.coins),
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
    evolvedBranches: asStrRecord(p.lab_evolved_branches),
    unionsForged: asStrArray(p.lab_unions_forged),
    relics: asStrArray(p.lab_relics),
    activeDares: asStrArray(p.lab_active_dares),
    unlockedItemIds: asStrArray(p.lab_unlocked_item_ids),
    isFirstRun: asBool(p.lab_is_first_run),
    topChainSources: asStrArray(p.lab_top_chain_sources),
    shopLog: parseShopVisitLog(p.lab_shop_log),
    postShopLog: parseShopVisitLog(p.lab_post_shop_log),
    shopOffersLegacy,
    shopFunnel: asNumRecord(p.lab_shop_funnel),
    funRating: asStr(p.fun_rating),
    funTags: asStrArray(p.fun_tags),
    hasRecording: Boolean(recording),
    recording,
    replay,
    rawProperties: p,
  };
}

/**
 * Assemble a chronological end-to-end `LabRunDossier` from all `fight_ended` events sharing one `lab_run_id`.
 * Deduplicates by `fight_id`, orders floors ascending (with retries in timestamp order), and merges both
 * pre-floor `lab_shop_log` and final-floor `lab_post_shop_log` (including abandon-in-shop visits!).
 */
export function inspectLabRunEvents(
  events: readonly { uuid?: unknown; timestamp?: unknown; properties?: Record<string, unknown> }[],
  opts: InspectLabGameOptions = { runReplay: false }
): LabRunDossier {
  const dedup = new Map<string, LabGameInspection>();
  for (const ev of events) {
    const d = inspectLabGameEvent(ev, opts);
    const key = d.fightId || d.uuid || `${d.floor}-${d.timestamp ?? dedup.size}`;
    const prev = dedup.get(key);
    if (!prev || (!prev.hasRecording && d.hasRecording) || (!prev.postShopLog && d.postShopLog)) {
      dedup.set(key, d);
    }
  }
  const floors = [...dedup.values()].sort((a, b) => {
    if (a.floor !== b.floor) return a.floor - b.floor;
    if (a.floorAttempt !== b.floorAttempt) return a.floorAttempt - b.floorAttempt;
    return (a.timestamp ?? '').localeCompare(b.timestamp ?? '');
  });

  const first = floors[0];
  const last = floors[floors.length - 1];
  const seenShopForFloor = new Set<number>();
  const shopVisits: LabShopVisitLog[] = [];

  for (const f of floors) {
    if (f.shopLog && !seenShopForFloor.has(f.shopLog.forFloor)) {
      seenShopForFloor.add(f.shopLog.forFloor);
      shopVisits.push(f.shopLog);
    }
  }
  for (const f of floors) {
    if (f.postShopLog && !seenShopForFloor.has(f.postShopLog.forFloor)) {
      seenShopForFloor.add(f.postShopLog.forFloor);
      shopVisits.push(f.postShopLog);
    }
  }
  shopVisits.sort((a, b) => a.forFloor - b.forFloor);

  const lastPostShop = last?.postShopLog ?? null;
  const abandonedInShop = Boolean(
    last &&
      last.outcome === 'won' &&
      lastPostShop &&
      lastPostShop.leftInShop &&
      !floors.some(f => f.floor === lastPostShop.forFloor)
  );
  const maxRetries = floors.reduce(
    (m, f) => Math.max(m, asNum(f.rawProperties.lab_retries_used) ?? 0),
    0
  );

  const replayInput = opts.replayFromScratch ? buildLabRunReplayInputFromEvents(events) : null;
  const runReplay = replayInput ? replayLabRun(replayInput) : null;

  return {
    runId: first?.runId ?? last?.runId ?? 'unknown',
    hero: first?.hero ?? 'unknown',
    difficulty: first?.difficulty ?? 'standard',
    seed: first?.seed ?? null,
    appVersion: last?.appVersion ?? first?.appVersion ?? null,
    isCoop: Boolean(first?.isCoop),
    coopPartySize: first?.coopPartySize ?? 1,
    highestFloor: floors.reduce((m, f) => Math.max(m, f.floor), 0),
    finalOutcome: abandonedInShop
      ? `left_in_shop_before_f${lastPostShop!.forFloor}`
      : (last?.outcome ?? 'unknown'),
    totalRetries: maxRetries,
    abandonedInShop,
    unlockedItemIds: first?.unlockedItemIds ?? [],
    isFirstRun: Boolean(first?.isFirstRun),
    floors,
    shopVisits,
    runReplay,
  };
}

export interface FetchGameByIdOptions {
  posthogApiKey?: string;
  posthogHost?: string;
  posthogProjectId?: number;
  fetchImpl?: typeof fetch;
  runReplay?: boolean;
  replayFromScratch?: boolean;
}

export interface FetchedLabGameResult {
  source: 'posthog';
  id: string;
  kind: ClassifiedLabGameId['kind'];
  inspection: LabGameInspection;
}

export interface FetchedLabRunResult {
  source: 'posthog';
  runId: string;
  dossier: LabRunDossier;
}

const sanitizeSqlToken = (id: string): string => id.replace(/[^a-zA-Z0-9_-]/g, '');

const resolvePostHogCredentials = (options: FetchGameByIdOptions, targetLabel: string) => {
  loadLocalEnv();
  const apiKey = options.posthogApiKey?.trim() || process.env.POSTHOG_PERSONAL_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error(
      `Missing POSTHOG_PERSONAL_API_KEY in environment / .env.local. Set a PostHog Personal API Key (scope: query:read) to inspect "${targetLabel}".`
    );
  }
  const host = (options.posthogHost ?? process.env.POSTHOG_API_HOST ?? DEFAULT_POSTHOG_HOST).replace(/\/+$/, '');
  const projectId = options.posthogProjectId ?? POSTHOG_PROJECT_ID;
  return { apiKey, host, projectId };
};

const parseRawProps = (val: unknown): Record<string, unknown> =>
  typeof val === 'string'
    ? (JSON.parse(val) as Record<string, unknown>)
    : ((val ?? {}) as Record<string, unknown>);

/** Query PostHog HogQL for a Summit Peak `fight_ended` event by `fight_id`, `uuid`, or `lab_run_id`. */
export async function fetchLabGameFromPostHog(
  id: string,
  kind: ClassifiedLabGameId['kind'],
  options: FetchGameByIdOptions = {}
): Promise<FetchedLabGameResult> {
  const { apiKey, host, projectId } = resolvePostHogCredentials(options, id);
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

  const inspection = inspectLabGameEvent(
    {
      uuid: String(row[0] ?? ''),
      timestamp: String(row[1] ?? ''),
      properties: parseRawProps(row[2]),
    },
    { runReplay: options.runReplay }
  );

  return { source: 'posthog', id, kind, inspection };
}

/** Query PostHog HogQL for EVERY `fight_ended` event belonging to a full Summit Peak run (`lab_run_id`). */
export async function fetchLabRunFromPostHog(
  runId: string,
  options: FetchGameByIdOptions = {}
): Promise<FetchedLabRunResult> {
  const { apiKey, host, projectId } = resolvePostHogCredentials(options, runId);
  const safeRunId = sanitizeSqlToken(runId);

  const sql = `SELECT toString(uuid) AS uuid, toString(timestamp) AS ts, properties FROM events WHERE event = 'fight_ended' AND toString(properties.lab_run_id) = '${safeRunId}' ORDER BY toIntOrZero(toString(properties.lab_floor)) ASC, timestamp ASC LIMIT 50`;

  let results: unknown[][];
  try {
    ({ results } = await runHogql(host, projectId, apiKey, sql, options.fetchImpl ?? globalThis.fetch));
  } catch (err) {
    throw new Error(`PostHog run lookup failed for "${runId}": ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!results || results.length === 0) {
    throw new Error(`Run ID "${runId}" was not found in PostHog yet.`);
  }

  const events = results
    .filter(r => r.length >= 3)
    .map(r => ({
      uuid: String(r[0] ?? ''),
      timestamp: String(r[1] ?? ''),
      properties: parseRawProps(r[2]),
    }));

  const dossier = inspectLabRunEvents(events, {
    runReplay: options.runReplay ?? false,
    replayFromScratch: options.replayFromScratch ?? false,
  });
  return { source: 'posthog', runId: dossier.runId || runId, dossier };
}

/** Resolve any pasted Summit Peak Game ID, Run ID, PostHog UUID, or share URL from PostHog. */
export async function fetchGameById(
  rawInput: string,
  options: FetchGameByIdOptions = {}
): Promise<FetchedLabGameResult> {
  const classified = classifyLabGameId(rawInput);
  if (!classified) {
    throw new Error(`Unrecognized Game ID "${rawInput}". Paste a Summit Peak fight_id, lab_run_id, PostHog UUID, or share URL.`);
  }
  return fetchLabGameFromPostHog(classified.id, classified.kind, options);
}

/** Resolve a full end-to-end Summit Peak run from a `lab_run_id`, OR from any `fight_id`/`uuid` inside that run. */
export async function fetchRunById(
  rawInput: string,
  options: FetchGameByIdOptions = {}
): Promise<FetchedLabRunResult> {
  const classified = classifyLabGameId(rawInput);
  if (!classified) {
    throw new Error(`Unrecognized Run/Game ID "${rawInput}".`);
  }
  if (classified.kind === 'lab_run_id') {
    return fetchLabRunFromPostHog(classified.id, options);
  }
  const single = await fetchLabGameFromPostHog(classified.id, classified.kind, { ...options, runReplay: false });
  if (!single.inspection.runId) {
    throw new Error(`Fight "${classified.id}" has no lab_run_id attached; cannot expand to a full run.`);
  }
  return fetchLabRunFromPostHog(single.inspection.runId, options);
}
